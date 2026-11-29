import { z } from 'zod';
import { idSchema, optionalText } from './common';

export const createConversationSchema = z
  .object({
    type: z.enum(['DIRECT', 'GROUP']),
    participantIds: z.array(idSchema).min(1, 'Choose at least one person').max(200),
    title: optionalText(100),
    message: z.string().trim().min(1).max(5000).optional(),
  })
  .refine((d) => d.type !== 'DIRECT' || d.participantIds.length === 1, {
    message: 'A direct message has exactly one other person',
    path: ['participantIds'],
  })
  .refine((d) => d.type !== 'GROUP' || !!d.title, { message: 'Group conversations need a title', path: ['title'] });
export type CreateConversationInput = z.infer<typeof createConversationSchema>;

export const sendMessageSchema = z.object({
  body: z.string().trim().min(1, 'Message cannot be empty').max(5000),
});
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

export const messagesQuerySchema = z.object({
  before: z.string().optional(), // message id cursor
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

/** Socket.IO event names shared by server and client. */
export const SOCKET_EVENTS = {
  messageNew: 'message:new',
  conversationNew: 'conversation:new',
  conversationRead: 'conversation:read',
  join: 'conversation:join',
} as const;
