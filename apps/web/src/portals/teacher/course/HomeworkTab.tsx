import { useState } from 'react';
import { Link } from 'react-router-dom';
import { FaPlus } from 'react-icons/fa';
import { api, errorMessage, fieldErrors } from '../../../api/client';
import { toFormData, useGet, useInvalidate } from '../../../api/hooks';
import type { Assignment } from '../../../api/types';
import { Badge, Card, EmptyState, Field, QueryState } from '../../../components/ui/basic';
import { FilePicker } from '../../../components/ui/files';
import { Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { addDays, formatDateTime, todayIso } from '../../../lib/format';

export function HomeworkTab({ courseId }: { courseId: string }) {
  const assignments = useGet<Assignment[]>(`/teacher/courses/${courseId}/assignments`);
  const [creating, setCreating] = useState(false);
  return (
    <Card
      title="Homework"
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setCreating(true)}>
          <FaPlus /> Set homework
        </button>
      }
    >
      <QueryState query={assignments}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState>No homework set yet</EmptyState>
          ) : (
            <div className="list">
              {list.map((a) => {
                const toMark = a.submissions?.length ?? 0;
                return (
                  <Link key={a.id} to={`/teacher/assignments/${a.id}`} className="list-row" style={{ color: 'inherit' }}>
                    <strong>{a.title}</strong>
                    <span className="muted">Due {formatDateTime(a.dueAt)}</span>
                    <span className="row" style={{ gap: 4 }}>
                      {!a.publishedAt && <Badge tone="warning">Draft</Badge>}
                      <Badge>{a._count?.submissions ?? 0} submitted</Badge>
                      {toMark > 0 && <Badge tone="info">{toMark} to mark</Badge>}
                    </span>
                    <span className="small">Open →</span>
                  </Link>
                );
              })}
            </div>
          )
        }
      </QueryState>
      {creating && <AssignmentForm courseId={courseId} onClose={() => setCreating(false)} />}
    </Card>
  );
}

/** Set homework: instructions, due date, optional attachments; publish now or save as a draft. */
export function AssignmentForm({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const notify = useToast();
  const invalidate = useInvalidate();
  const [form, setForm] = useState({
    title: '',
    instructions: '',
    due: `${addDays(todayIso(), 7)}T17:00`,
    maxScore: '',
    allowLate: true,
    publish: true,
  });
  const [files, setFiles] = useState<File[]>([]);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setBusy(true);
    setErrors({});
    try {
      await api.post(
        `/teacher/courses/${courseId}/assignments`,
        toFormData(
          {
            title: form.title,
            instructions: form.instructions,
            dueAt: new Date(form.due).toISOString(),
            maxScore: form.maxScore,
            allowLate: form.allowLate,
            publish: form.publish,
          },
          files,
        ),
      );
      await invalidate([`/teacher/courses/${courseId}`, '/teacher/dashboard']);
      notify(form.publish ? 'Homework set — students can see it now' : 'Saved as a draft');
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Set homework"
      onClose={onClose}
      wide
      footer={
        <button type="button" className="btn" disabled={busy || !form.title.trim() || !form.instructions.trim()} onClick={submit}>
          {form.publish ? 'Publish' : 'Save draft'}
        </button>
      }
    >
      <div className="form-grid">
        <Field label="Title" htmlFor="hw-title" required error={errors.title} className="full">
          <input id="hw-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Instructions" htmlFor="hw-instr" required error={errors.instructions} className="full">
          <textarea id="hw-instr" className="textarea" style={{ minHeight: 120 }} value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
        </Field>
        <Field label="Due" htmlFor="hw-due" error={errors.dueAt}>
          <input id="hw-due" type="datetime-local" className="input" value={form.due} onChange={(e) => setForm({ ...form, due: e.target.value })} />
        </Field>
        <Field label="Marked out of" htmlFor="hw-max" hint="Leave blank for feedback only" error={errors.maxScore}>
          <input id="hw-max" type="number" min={1} className="input" value={form.maxScore} onChange={(e) => setForm({ ...form, maxScore: e.target.value })} />
        </Field>
        <div className="full row" style={{ gap: 20 }}>
          <label className="checkbox">
            <input type="checkbox" checked={form.allowLate} onChange={(e) => setForm({ ...form, allowLate: e.target.checked })} /> Accept late submissions
          </label>
          <label className="checkbox">
            <input type="checkbox" checked={form.publish} onChange={(e) => setForm({ ...form, publish: e.target.checked })} /> Publish to students now
          </label>
        </div>
        <div className="full">
          <FilePicker files={files} onChange={setFiles} label="Attach worksheets" />
        </div>
      </div>
    </Modal>
  );
}
