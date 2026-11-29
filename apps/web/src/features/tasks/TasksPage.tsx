import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { FaCommentAlt, FaEdit, FaPlus, FaTrash } from 'react-icons/fa';
import { TASK_PRIORITIES, TASK_STATUSES, type TaskInput, taskSchema, type TaskStatus } from '@lsms/shared';
import { api, errorMessage } from '../../api/client';
import { useGet, useInvalidate, useSend } from '../../api/hooks';
import type { LookupEmployee, Paginated, Task } from '../../api/types';
import { useAuth } from '../../auth/AuthContext';
import { Breadcrumb } from '../../components/layout/Breadcrumb';
import { Badge, Card, Field, PageHeader, PersonName, StatusBadge } from '../../components/ui/basic';
import { type Column, DataTable, Pagination, SearchInput, useListState } from '../../components/ui/DataTable';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/Toast';
import { enumLabel, formatDate, formatDateTime, fullName, todayIso } from '../../lib/format';

/**
 * Task list. Managers (MEETINGS_TASKS) see and assign everyone's tasks; everyone else
 * sees tasks assigned to them and can move them along.
 */
export function TasksPage() {
  const { can } = useAuth();
  const manager = can('MEETINGS_TASKS');
  const [scope, setScope] = useState<'mine' | 'all'>(manager ? 'all' : 'mine');
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [showDone, setShowDone] = useState(false);
  const list = useListState({ sort: 'dueDate', order: 'asc' });
  const base = scope === 'all' ? '/admin/tasks' : '/me/tasks';
  const tasks = useGet<Paginated<Task>>(base, { ...list.params, status: status || undefined, open: !showDone && !status });
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);
  const notify = useToast();
  const setTaskStatus = useSend<{ id: string; status: TaskStatus }>('patch', (v) => `/me/tasks/${v.id}/status`, {
    invalidate: ['/admin/tasks', '/me/tasks', '/admin/dashboard', '/teacher/dashboard'],
    body: (v) => ({ status: v.status }),
  });
  const remove = useSend<string>('delete', (id) => `/admin/tasks/${id}`, { invalidate: ['/admin/tasks', '/me/tasks'] });

  const columns: Column<Task>[] = [
    {
      key: 'title',
      header: 'Task',
      sortKey: 'title',
      render: (t) => (
        <button type="button" className="btn btn-ghost btn-sm" style={{ padding: 0 }} onClick={() => setViewing(t.id)}>
          <span style={{ textAlign: 'left' }}>
            <strong style={{ display: 'block' }}>{t.title}</strong>
            {t.category && <span className="small muted">{t.category}</span>}
          </span>
        </button>
      ),
    },
    { key: 'assignee', header: 'Assigned to', render: (t) => <PersonName user={t.assignee} /> },
    {
      key: 'due',
      header: 'Due',
      sortKey: 'dueDate',
      render: (t) => (
        <span className={t.dueDate && t.dueDate.slice(0, 10) < todayIso() && t.status !== 'DONE' ? 'field-error' : ''}>
          {formatDate(t.dueDate)}
        </span>
      ),
    },
    { key: 'priority', header: 'Priority', sortKey: 'priority', render: (t) => <StatusBadge value={t.priority} /> },
    {
      key: 'status',
      header: 'Status',
      sortKey: 'status',
      render: (t) => (
        <select
          className="select"
          style={{ minWidth: 130 }}
          aria-label={`Status of ${t.title}`}
          value={t.status}
          onChange={(e) =>
            setTaskStatus.mutate(
              { id: t.id, status: e.target.value as TaskStatus },
              { onError: (err) => notify(errorMessage(err), 'error') },
            )
          }
        >
          {TASK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {enumLabel(s)}
            </option>
          ))}
        </select>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      className: 'actions',
      render: (t) => (
        <>
          {!!t._count?.comments && (
            <Badge>
              <FaCommentAlt /> {t._count.comments}
            </Badge>
          )}
          {manager && (
            <>
              <button type="button" className="icon-btn" aria-label={`Edit ${t.title}`} onClick={() => setEditing(t)}>
                <FaEdit />
              </button>
              <button type="button" className="icon-btn danger" aria-label={`Delete ${t.title}`} onClick={() => setDeleting(t)}>
                <FaTrash />
              </button>
            </>
          )}
        </>
      ),
    },
  ];

  return (
    <>
      <Breadcrumb items={[{ label: 'Work' }, { label: 'Tasks' }]} />
      <PageHeader
        title="Tasks"
        subtitle={manager ? 'Assign and follow up work across the team' : 'Work assigned to you'}
        actions={
          manager && (
            <button type="button" className="btn" onClick={() => setEditing('new')}>
              <FaPlus /> New task
            </button>
          )
        }
      />
      <Card>
        <div className="row-between" style={{ marginBottom: 14 }}>
          <div className="row">
            <SearchInput value={list.search} onChange={list.setSearch} placeholder="Search tasks…" />
            <select className="select" style={{ width: 160 }} aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value as TaskStatus | '')}>
              <option value="">Open tasks</option>
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {enumLabel(s)}
                </option>
              ))}
            </select>
            {!status && (
              <label className="checkbox">
                <input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Include done
              </label>
            )}
          </div>
          {manager && (
            <div className="row">
              <button type="button" className={`btn btn-sm ${scope === 'all' ? '' : 'btn-secondary'}`} onClick={() => setScope('all')}>
                Everyone
              </button>
              <button type="button" className={`btn btn-sm ${scope === 'mine' ? '' : 'btn-secondary'}`} onClick={() => setScope('mine')}>
                Assigned to me
              </button>
            </div>
          )}
        </div>
        <DataTable
          rows={tasks.data?.items}
          columns={manager ? columns : columns.filter((c) => c.key !== 'assignee')}
          rowKey={(t) => t.id}
          sort={list.sort}
          onSort={list.setSort}
          loading={tasks.isLoading}
          error={tasks.error}
          empty="No tasks here — nice work!"
        />
        {tasks.data && <Pagination page={list.page} pageSize={list.pageSize} total={tasks.data.total} onPage={list.setPage} />}
      </Card>
      {editing && <TaskForm task={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {viewing && <TaskDetail id={viewing} onClose={() => setViewing(null)} />}
      {deleting && (
        <ConfirmDialog
          message={`Delete "${deleting.title}"?`}
          busy={remove.isPending}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null), onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
    </>
  );
}

function TaskForm({ task, onClose }: { task: Task | null; onClose: () => void }) {
  const notify = useToast();
  const employees = useGet<LookupEmployee[]>('/admin/lookup/employees');
  const save = useSend<TaskInput>(task ? 'patch' : 'post', task ? `/admin/tasks/${task.id}` : '/admin/tasks', {
    invalidate: ['/admin/tasks', '/me/tasks', '/admin/dashboard'],
    onSuccess: () => {
      notify(task ? 'Task updated' : 'Task created');
      onClose();
    },
  });
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<TaskInput>({
    resolver: zodResolver(taskSchema) as never,
    defaultValues: task
      ? {
          title: task.title,
          description: task.description ?? '',
          priority: task.priority,
          status: task.status,
          dueDate: task.dueDate?.slice(0, 10) ?? '',
          category: task.category ?? '',
          assigneeId: task.assignee.id,
        }
      : { priority: 'MEDIUM', status: 'TODO' },
  });
  const submit = handleSubmit((v) => save.mutate({ ...v, dueDate: v.dueDate || undefined }, { onError: (e) => notify(errorMessage(e), 'error') }));

  return (
    <Modal
      title={task ? 'Edit task' : 'New task'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" form="task-form" className="btn" disabled={save.isPending}>
            Save
          </button>
        </>
      }
    >
      <form id="task-form" className="form-grid" onSubmit={submit} noValidate>
        <Field label="Title" htmlFor="t-title" required error={errors.title?.message} className="full">
          <input id="t-title" className="input" {...register('title')} />
        </Field>
        <Field label="Assign to" htmlFor="t-assignee" required error={errors.assigneeId && 'Choose someone'}>
          <select id="t-assignee" className="select" {...register('assigneeId')}>
            <option value="">Choose…</option>
            {employees.data?.map((e) => (
              <option key={e.id} value={e.id}>
                {fullName(e)} — {e.employeeProfile?.jobTitle ?? enumLabel(e.role)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due date" htmlFor="t-due">
          <input id="t-due" type="date" className="input" {...register('dueDate')} />
        </Field>
        <Field label="Priority" htmlFor="t-priority">
          <select id="t-priority" className="select" {...register('priority')}>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {enumLabel(p)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Status" htmlFor="t-status">
          <select id="t-status" className="select" {...register('status')}>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {enumLabel(s)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Category" htmlFor="t-cat" hint="e.g. Finance, Teaching">
          <input id="t-cat" className="input" {...register('category')} />
        </Field>
        <Field label="Details" htmlFor="t-desc" className="full">
          <textarea id="t-desc" className="textarea" {...register('description')} />
        </Field>
      </form>
    </Modal>
  );
}

function TaskDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const task = useGet<Task>(`/me/tasks/${id}`);
  const invalidate = useInvalidate();
  const notify = useToast();
  const [comment, setComment] = useState('');
  const addComment = async () => {
    try {
      await api.post(`/me/tasks/${id}/comments`, { body: comment });
      setComment('');
      await invalidate([`/me/tasks`, '/admin/tasks']);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };
  const t = task.data;
  return (
    <Modal title={t?.title ?? 'Task'} onClose={onClose} wide>
      {t && (
        <div className="stack">
          <div className="row">
            <StatusBadge value={t.status} />
            <StatusBadge value={t.priority} label={`${enumLabel(t.priority)} priority`} />
            {t.dueDate && <Badge>Due {formatDate(t.dueDate)}</Badge>}
          </div>
          <dl className="dl">
            <dt>Assigned to</dt>
            <dd>{fullName(t.assignee)}</dd>
            <dt>Created by</dt>
            <dd>
              {fullName(t.createdBy)} on {formatDate(t.createdAt)}
            </dd>
          </dl>
          {t.description && <p style={{ whiteSpace: 'pre-wrap' }}>{t.description}</p>}
          <div>
            <h3 className="card-title" style={{ marginBottom: 8 }}>
              Comments
            </h3>
            <div className="list">
              {t.comments?.map((c) => (
                <div key={c.id} className="list-row" style={{ gridTemplateColumns: '1fr' }}>
                  <div>
                    <strong>{fullName(c.author)}</strong> <span className="small faint">{formatDateTime(c.createdAt)}</span>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap' }}>{c.body}</div>
                </div>
              ))}
              {t.comments?.length === 0 && <span className="muted small">No comments yet</span>}
            </div>
            <div className="row" style={{ marginTop: 10, alignItems: 'flex-end' }}>
              <textarea className="textarea" style={{ flex: 1, minHeight: 50 }} aria-label="Add a comment" value={comment} onChange={(e) => setComment(e.target.value)} />
              <button type="button" className="btn" disabled={!comment.trim()} onClick={addComment}>
                Comment
              </button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
