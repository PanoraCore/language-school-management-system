import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FaArrowLeft, FaBullhorn, FaPaperPlane, FaPlus, FaUsers } from 'react-icons/fa';
import { api, errorMessage } from '../../api/client';
import { toFormData, useGet, useInvalidate } from '../../api/hooks';
import type { Contact, Conversation, Message } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Avatar, EmptyState, ErrorState, Field, PageHeader, Spinner } from '../../components/ui/basic';
import { useDebounced } from '../../components/ui/DataTable';
import { FileLink, FilePicker } from '../../components/ui/files';
import { Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/Toast';
import { enumLabel, formatDateTime, formatTime, fullName, todayIso } from '../../lib/format';

export function conversationTitle(c: Conversation, meId: string) {
  if (c.type === 'COURSE') return c.title ?? c.course?.name ?? 'Course';
  if (c.type === 'GROUP') return c.title ?? 'Group';
  return fullName(c.participants.find((p) => p.user.id !== meId)?.user);
}

function ConversationIcon({ c, meId }: { c: Conversation; meId: string }) {
  if (c.type === 'DIRECT') return <Avatar user={c.participants.find((p) => p.user.id !== meId)?.user} size={36} />;
  return (
    <span className="avatar" style={{ width: 36, height: 36 }}>
      {c.type === 'COURSE' ? <FaBullhorn /> : <FaUsers />}
    </span>
  );
}

const shortTime = (iso: string) =>
  iso.slice(0, 10) === todayIso() ? formatTime(iso) : formatDateTime(iso).replace(/, \d\d:\d\d$/, '');

export function MessagesPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const selectedId = params.get('c');
  const [composing, setComposing] = useState(false);
  const conversations = useGet<Conversation[]>('/messages/conversations');
  const selected = conversations.data?.find((c) => c.id === selectedId) ?? null;

  if (!user) return null;
  return (
    <>
      <PageHeader
        title="Messages"
        subtitle="Talk to teachers, students and the office"
        actions={
          <button type="button" className="btn" onClick={() => setComposing(true)}>
            <FaPlus /> New message
          </button>
        }
      />
      <div className={`card messenger ${selectedId ? 'thread-open' : ''}`}>
        <div className="conv-list" aria-label="Conversations">
          {conversations.isLoading && <Spinner />}
          {conversations.error ? <ErrorState error={conversations.error} /> : null}
          {conversations.data?.length === 0 && <EmptyState>No conversations yet</EmptyState>}
          {conversations.data?.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`conv ${c.id === selectedId ? 'active' : ''} ${c.unread ? 'unread' : ''}`}
              onClick={() => setParams({ c: c.id })}
            >
              <ConversationIcon c={c} meId={user.id} />
              <span className="conv-body">
                <span className="row-between">
                  <strong style={{ fontSize: 13 }}>{conversationTitle(c, user.id)}</strong>
                  <span className="small faint">{c.lastMessage ? shortTime(c.lastMessage.createdAt) : ''}</span>
                </span>
                <span className="row-between" style={{ flexWrap: 'nowrap' }}>
                  <span className="preview">
                    {c.lastMessage ? `${c.lastMessage.sender.id === user.id ? 'You: ' : ''}${c.lastMessage.body}` : 'No messages yet'}
                  </span>
                  {!!c.unread && <span className="nav-badge">{c.unread}</span>}
                </span>
              </span>
            </button>
          ))}
        </div>
        {selected ? (
          <Thread key={selected.id} conversation={selected} onBack={() => setParams({})} />
        ) : (
          <div className="thread">
            <EmptyState>Select a conversation, or start a new one.</EmptyState>
          </div>
        )}
      </div>
      {composing && (
        <NewConversation
          onClose={() => setComposing(false)}
          onCreated={(id) => {
            setComposing(false);
            setParams({ c: id });
          }}
        />
      )}
    </>
  );
}

function Thread({ conversation, onBack }: { conversation: Conversation; onBack: () => void }) {
  const { user } = useAuth();
  const notify = useToast();
  const invalidate = useInvalidate();
  const url = `/messages/conversations/${conversation.id}/messages`;
  const thread = useGet<{ messages: Message[]; hasMore: boolean }>(url, { limit: 100 });
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const me = user!.id;
  const myParticipant = conversation.participants.find((p) => p.user.id === me);
  const canPost = conversation.type !== 'COURSE' || !!myParticipant?.isModerator;
  const count = thread.data?.messages.length ?? 0;

  // mark as read when opened and whenever new messages arrive
  useEffect(() => {
    if (!thread.data) return;
    api.post(`/messages/conversations/${conversation.id}/read`).then(() => invalidate(['/messages/unread-count', '/messages/conversations']));
    bottom.current?.scrollIntoView?.({ block: 'end' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversation.id, count]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    setSending(true);
    try {
      await api.post(url, toFormData({ body: body.trim() }, files));
      setBody('');
      setFiles([]);
      await invalidate(['/messages']);
    } catch (err) {
      notify(errorMessage(err, 'Message not sent'), 'error');
    } finally {
      setSending(false);
    }
  };

  const others = conversation.participants.filter((p) => p.user.id !== me);
  return (
    <div className="thread">
      <div className="thread-header row">
        <button type="button" className="icon-btn" aria-label="Back to conversations" onClick={onBack}>
          <FaArrowLeft />
        </button>
        <div>
          <strong>{conversationTitle(conversation, me)}</strong>
          <div className="small muted">
            {conversation.type === 'DIRECT'
              ? enumLabel(others[0]?.user.role ?? '')
              : `${conversation.participants.length} people${conversation.type === 'COURSE' ? ' · announcements from teachers' : ''}`}
          </div>
        </div>
      </div>
      <div className="thread-messages" aria-live="polite">
        {thread.isLoading && <Spinner />}
        {thread.data?.messages.map((m) => {
          const mine = m.sender.id === me;
          return (
            <div key={m.id} className={`bubble ${mine ? 'mine' : ''}`}>
              {!mine && conversation.type !== 'DIRECT' && <div className="small" style={{ fontWeight: 700 }}>{fullName(m.sender)}</div>}
              {m.body}
              {m.attachments.length > 0 && (
                <div className="chip-list" style={{ marginTop: 6 }}>
                  {m.attachments.map((a) => (
                    <FileLink key={a.file.id} file={a.file} />
                  ))}
                </div>
              )}
              <div className="bubble-meta">{formatDateTime(m.createdAt)}</div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {canPost ? (
        <form className="composer" onSubmit={send}>
          <div style={{ flex: 1 }} className="stack">
            <textarea
              className="textarea"
              placeholder="Write a message…"
              aria-label="Message"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void send(e);
                }
              }}
            />
            <FilePicker files={files} onChange={setFiles} label="Attach" />
          </div>
          <button type="submit" className="btn" disabled={sending || !body.trim()} aria-label="Send">
            <FaPaperPlane />
          </button>
        </form>
      ) : (
        <div className="composer small muted">Only the course teachers can post announcements here.</div>
      )}
    </div>
  );
}

function NewConversation({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const { user } = useAuth();
  const notify = useToast();
  const invalidate = useInvalidate();
  const isEmployee = user?.role !== 'STUDENT';
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<Contact[]>([]);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const debounced = useDebounced(search);
  const contacts = useGet<Contact[]>('/messages/contacts', { search: debounced });
  const isGroup = picked.length > 1;
  const pickedIds = useMemo(() => new Set(picked.map((p) => p.id)), [picked]);

  const toggle = (c: Contact) => {
    if (pickedIds.has(c.id)) setPicked(picked.filter((p) => p.id !== c.id));
    else setPicked(isEmployee ? [...picked, c] : [c]); // students can only start 1:1 chats
  };

  const create = async () => {
    setBusy(true);
    try {
      const { data } = await api.post<Conversation>('/messages/conversations', {
        type: isGroup ? 'GROUP' : 'DIRECT',
        participantIds: picked.map((p) => p.id),
        title: isGroup ? title : undefined,
        message: message.trim() || undefined,
      });
      await invalidate(['/messages']);
      onCreated(data.id);
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="New message"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy || picked.length === 0 || (isGroup && !title.trim())} onClick={create}>
            Start conversation
          </button>
        </>
      }
    >
      <div className="stack" style={{ gap: 12 }}>
        {picked.length > 0 && (
          <div className="chip-list">
            {picked.map((p) => (
              <span key={p.id} className="chip">
                {fullName(p)}
                <button type="button" aria-label={`Remove ${fullName(p)}`} onClick={() => toggle(p)}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        <input
          className="input"
          type="search"
          placeholder={isEmployee ? 'Search people…' : 'Search your teachers and the office…'}
          aria-label="Search people"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div style={{ maxHeight: 220, overflowY: 'auto' }} className="list">
          {contacts.data?.map((c) => (
            <label key={c.id} className="checkbox list-row" style={{ gridTemplateColumns: 'auto auto 1fr auto' }}>
              <input type={isEmployee ? 'checkbox' : 'radio'} name="contact" checked={pickedIds.has(c.id)} onChange={() => toggle(c)} />
              <Avatar user={c} size={26} />
              <span>
                <strong>{fullName(c)}</strong>
                <span className="small muted"> · {c.employeeProfile?.jobTitle ?? enumLabel(c.role)}</span>
              </span>
            </label>
          ))}
          {contacts.data?.length === 0 && <EmptyState>No one found</EmptyState>}
        </div>
        {isGroup && (
          <Field label="Group name" htmlFor="group-title" required>
            <input id="group-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
        )}
        <Field label="Message" htmlFor="first-message">
          <textarea id="first-message" className="textarea" value={message} onChange={(e) => setMessage(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}
