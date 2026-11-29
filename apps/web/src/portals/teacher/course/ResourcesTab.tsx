import { useState } from 'react';
import { FaExternalLinkAlt, FaPlus, FaTrash } from 'react-icons/fa';
import { api, errorMessage } from '../../../api/client';
import { toFormData, useGet, useInvalidate, useSend } from '../../../api/hooks';
import type { Resource } from '../../../api/types';
import { Badge, Card, EmptyState, Field, QueryState, Tabs } from '../../../components/ui/basic';
import { FileLink, FilePicker } from '../../../components/ui/files';
import { ConfirmDialog, Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { formatDate, todayIso } from '../../../lib/format';

/** Learning materials for a course — files (slides, audio, worksheets) or links. */
export function ResourcesTab({ courseId }: { courseId: string }) {
  const resources = useGet<Resource[]>(`/teacher/courses/${courseId}/resources`);
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Resource | null>(null);
  const notify = useToast();
  const remove = useSend<string>('delete', (id) => `/teacher/resources/${id}`, { invalidate: [`/teacher/courses/${courseId}`] });
  return (
    <Card
      title="Learning materials"
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setAdding(true)}>
          <FaPlus /> Add material
        </button>
      }
    >
      <QueryState query={resources}>
        {(list) =>
          list.length === 0 ? (
            <EmptyState>No materials shared yet</EmptyState>
          ) : (
            <div className="list">
              {list.map((r) => (
                <div key={r.id} className="list-row">
                  <span>
                    <strong style={{ display: 'block' }}>{r.title}</strong>
                    {r.description && <span className="small muted">{r.description}</span>}
                  </span>
                  <span>
                    {r.file ? (
                      <FileLink file={r.file} />
                    ) : (
                      <a href={r.url ?? '#'} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-sm">
                        <FaExternalLinkAlt /> Open link
                      </a>
                    )}
                  </span>
                  <span className="small muted nowrap">
                    {r.visibleFrom && r.visibleFrom.slice(0, 10) > todayIso() ? (
                      <Badge tone="warning">Visible from {formatDate(r.visibleFrom)}</Badge>
                    ) : (
                      `Shared ${formatDate(r.createdAt)}`
                    )}
                  </span>
                  <button type="button" className="icon-btn danger" aria-label={`Delete ${r.title}`} onClick={() => setDeleting(r)}>
                    <FaTrash />
                  </button>
                </div>
              ))}
            </div>
          )
        }
      </QueryState>
      {adding && <ResourceForm courseId={courseId} onClose={() => setAdding(false)} />}
      {deleting && (
        <ConfirmDialog
          message={`Remove "${deleting.title}" for all students?`}
          onCancel={() => setDeleting(null)}
          onConfirm={() => remove.mutate(deleting.id, { onSuccess: () => setDeleting(null), onError: (e) => notify(errorMessage(e), 'error') })}
        />
      )}
    </Card>
  );
}

function ResourceForm({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const notify = useToast();
  const invalidate = useInvalidate();
  const [kind, setKind] = useState<'file' | 'link'>('file');
  const [form, setForm] = useState({ title: '', description: '', url: '', visibleFrom: '' });
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const valid = form.title.trim() && (kind === 'file' ? files.length === 1 : /^https?:\/\//.test(form.url));

  const submit = async () => {
    setBusy(true);
    try {
      const url = `/teacher/courses/${courseId}/resources`;
      const fields = { title: form.title, description: form.description, visibleFrom: form.visibleFrom };
      if (kind === 'file') await api.post(url, toFormData(fields, files, 'file'));
      else await api.post(url, { ...fields, url: form.url, visibleFrom: form.visibleFrom || undefined });
      await invalidate([`/teacher/courses/${courseId}`]);
      notify('Material shared with the class');
      onClose();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title="Add material"
      onClose={onClose}
      footer={
        <button type="button" className="btn" disabled={!valid || busy} onClick={submit}>
          Share
        </button>
      }
    >
      <Tabs<'file' | 'link'>
        active={kind}
        onChange={setKind}
        tabs={[
          { id: 'file', label: 'Upload a file' },
          { id: 'link', label: 'Add a link' },
        ]}
      />
      <div className="form-grid">
        <Field label="Title" htmlFor="res-title" required className="full">
          <input id="res-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        {kind === 'file' ? (
          <div className="full">
            <FilePicker files={files} onChange={setFiles} multiple={false} label="Choose file" />
            <p className="field-hint" style={{ marginTop: 6 }}>
              PDF, Word, PowerPoint, Excel, images, audio (MP3/WAV) or video (MP4)
            </p>
          </div>
        ) : (
          <Field label="Link" htmlFor="res-url" required className="full" hint="Starts with https://">
            <input id="res-url" type="url" className="input" value={form.url} onChange={(e) => setForm({ ...form, url: e.target.value })} />
          </Field>
        )}
        <Field label="Description" htmlFor="res-desc" className="full">
          <input id="res-desc" className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </Field>
        <Field label="Show to students from" htmlFor="res-visible" hint="Leave blank to share now">
          <input id="res-visible" type="date" className="input" value={form.visibleFrom} onChange={(e) => setForm({ ...form, visibleFrom: e.target.value })} />
        </Field>
      </div>
    </Modal>
  );
}
