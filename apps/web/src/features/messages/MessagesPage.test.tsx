import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { describe, expect, it, vi } from 'vitest';
import type { Conversation, Message } from '../../api/types';
import { server } from '../../test/server';
import { API, makeAuthUser, renderWithProviders, userRef } from '../../test/utils';
import { conversationTitle, MessagesPage } from './MessagesPage';

const me = makeAuthUser('STUDENT', { id: 'me' });
const teacher = userRef('t1', 'Sarah', 'Johnson', 'TEACHER');
const meRef = userRef('me', 'Ana', 'Tester');

const direct: Conversation = {
  id: 'dm1',
  type: 'DIRECT',
  title: null,
  courseId: null,
  lastMessageAt: '2026-10-01T10:00:00Z',
  participants: [
    { isModerator: false, user: meRef },
    { isModerator: false, user: teacher },
  ],
  course: null,
  lastMessage: { id: 'm2', conversationId: 'dm1', senderId: 't1', body: 'See you Monday', createdAt: '2026-10-01T10:00:00Z', sender: teacher, attachments: [] },
  unread: 2,
};
const courseConv: Conversation = {
  id: 'cc1',
  type: 'COURSE',
  title: 'GE-B1 · General English',
  courseId: 'c1',
  lastMessageAt: '2026-09-30T10:00:00Z',
  participants: [
    { isModerator: true, user: teacher },
    { isModerator: false, user: meRef },
  ],
  course: { id: 'c1', code: 'GE-B1', name: 'General English' },
  lastMessage: null,
  unread: 0,
};
const messages: Message[] = [
  { id: 'm1', conversationId: 'dm1', senderId: 'me', body: 'Hi Sarah', createdAt: '2026-10-01T09:00:00Z', sender: meRef, attachments: [] },
  { id: 'm2', conversationId: 'dm1', senderId: 't1', body: 'See you Monday', createdAt: '2026-10-01T10:00:00Z', sender: teacher, attachments: [] },
];

function mockMessaging(onRead = vi.fn(), onSend = vi.fn()) {
  server.use(
    http.get(`${API}/messages/conversations`, () => HttpResponse.json([direct, courseConv])),
    http.get(`${API}/messages/conversations/:id/messages`, ({ params }) =>
      HttpResponse.json({ messages: params.id === 'dm1' ? messages : [], hasMore: false }),
    ),
    http.post(`${API}/messages/conversations/:id/read`, ({ params }) => {
      onRead(params.id);
      return new HttpResponse(null, { status: 204 });
    }),
    http.post(`${API}/messages/conversations/:id/messages`, async ({ request }) => {
      onSend((await request.formData()).get('body'));
      return HttpResponse.json(messages[0], { status: 201 });
    }),
  );
  return { onRead, onSend };
}

describe('MessagesPage', () => {
  it('lists conversations with unread counts and titles', async () => {
    mockMessaging();
    renderWithProviders(<MessagesPage />, { user: me, path: '/student/messages' });
    const list = await screen.findByLabelText('Conversations');
    expect(await within(list).findByText('Sarah Johnson')).toBeInTheDocument();
    expect(within(list).getByText('GE-B1 · General English')).toBeInTheDocument();
    expect(within(list).getByText('2')).toBeInTheDocument();
  });

  it('opens a thread, marks it read and sends a message', async () => {
    const { onRead, onSend } = mockMessaging();
    renderWithProviders(<MessagesPage />, { user: me, path: '/student/messages' });
    await userEvent.click(await screen.findByText('Sarah Johnson'));
    expect(await screen.findByText('Hi Sarah')).toBeInTheDocument();
    await waitFor(() => expect(onRead).toHaveBeenCalledWith('dm1'));

    await userEvent.type(screen.getByLabelText('Message'), 'Thank you!');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onSend).toHaveBeenCalledWith('Thank you!'));
  });

  it("doesn't let students post in course announcement channels", async () => {
    mockMessaging();
    renderWithProviders(<MessagesPage />, { user: me, path: '/student/messages?c=cc1' });
    expect(await screen.findByText('Only the course teachers can post announcements here.')).toBeInTheDocument();
    expect(screen.queryByLabelText('Message')).not.toBeInTheDocument();
  });

  it('names conversations from the viewer’s point of view', () => {
    expect(conversationTitle(direct, 'me')).toBe('Sarah Johnson');
    expect(conversationTitle(direct, 't1')).toBe('Ana Tester');
    expect(conversationTitle(courseConv, 'me')).toBe('GE-B1 · General English');
  });
});
