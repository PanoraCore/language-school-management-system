import { param } from '../../lib/http';
import { Router } from 'express';
import { z } from 'zod';
import { createConversationSchema, messagesQuerySchema, sendMessageSchema, SOCKET_EVENTS } from '@lsms/shared';
import { parse } from '../../lib/errors';
import { discardUploads, requestFiles, uploader } from '../../lib/files';
import { authOf } from '../../middleware/auth';
import { emitToUsers } from '../../realtime/socket';
import * as messaging from './service';

export const messagingRouter = Router();

messagingRouter.get('/contacts', async (req, res) => {
  const { search } = parse(z.object({ search: z.string().max(100).optional() }), req.query);
  res.json(await messaging.listContacts(authOf(req), search));
});

messagingRouter.get('/unread-count', async (req, res) => {
  res.json({ unread: await messaging.unreadTotal(authOf(req).sub) });
});

messagingRouter.get('/conversations', async (req, res) => {
  res.json(await messaging.listConversations(authOf(req).sub));
});

messagingRouter.post('/conversations', async (req, res) => {
  const actor = authOf(req);
  const result = await messaging.createConversation(actor, parse(createConversationSchema, req.body));
  const participantIds = result.conversation.participants.map((p) => p.user.id);
  emitToUsers(
    participantIds.filter((id) => id !== actor.sub),
    SOCKET_EVENTS.conversationNew,
    { conversationId: result.conversation.id },
  );
  if (result.message) {
    const { recipientIds, ...message } = result.message;
    emitToUsers(recipientIds, SOCKET_EVENTS.messageNew, { conversationId: result.conversation.id, message });
  }
  res.status(201).json(result.conversation);
});

messagingRouter.get('/conversations/:id', async (req, res) => {
  res.json(await messaging.getConversation(authOf(req).sub, param(req, 'id')));
});

messagingRouter.get('/conversations/:id/messages', async (req, res) => {
  const q = parse(messagesQuerySchema, req.query);
  res.json(await messaging.listMessages(authOf(req).sub, param(req, 'id'), q));
});

messagingRouter.post('/conversations/:id/messages', uploader('document').array('files', 5), async (req, res) => {
  const files = requestFiles(req);
  try {
    const { body } = parse(sendMessageSchema, req.body);
    const { recipientIds, ...message } = await messaging.sendMessage(authOf(req), param(req, 'id'), body, files);
    emitToUsers(recipientIds, SOCKET_EVENTS.messageNew, { conversationId: param(req, 'id'), message });
    res.status(201).json(message);
  } catch (err) {
    await discardUploads(files);
    throw err;
  }
});

messagingRouter.post('/conversations/:id/read', async (req, res) => {
  const userId = authOf(req).sub;
  await messaging.markRead(userId, param(req, 'id'));
  emitToUsers([userId], SOCKET_EVENTS.conversationRead, { conversationId: param(req, 'id') });
  res.status(204).end();
});
