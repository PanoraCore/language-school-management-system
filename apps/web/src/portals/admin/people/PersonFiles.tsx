import { useRef, useState } from 'react';
import { FaCamera, FaTrash, FaUpload } from 'react-icons/fa';
import { api, errorMessage } from '../../../api/client';
import { toFormData, useInvalidate } from '../../../api/hooks';
import type { PersonDocument } from '../../../api/types';
import { EmptyState } from '../../../components/ui/basic';
import { FileLink } from '../../../components/ui/files';
import { ConfirmDialog } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { formatDate } from '../../../lib/format';

/** Document list + upload for a student or staff member (`base` is e.g. /admin/students/:id). */
export function PersonDocuments({ base, documents }: { base: string; documents: PersonDocument[] }) {
  const notify = useToast();
  const invalidate = useInvalidate();
  const [label, setLabel] = useState('');
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState<PersonDocument | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const upload = async (file: File) => {
    setBusy(true);
    try {
      await api.post(`${base}/documents`, toFormData({ label }, [file], 'file'));
      setLabel('');
      await invalidate([base]);
      notify('Document uploaded');
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleting) return;
    try {
      await api.delete(`${base}/documents/${deleting.id}`);
      await invalidate([base]);
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
    setDeleting(null);
  };

  return (
    <div className="stack">
      <div className="row">
        <input className="input" style={{ maxWidth: 260 }} placeholder="Label (e.g. Passport copy)" aria-label="Document label" value={label} onChange={(e) => setLabel(e.target.value)} />
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => input.current?.click()}>
          <FaUpload /> {busy ? 'Uploading…' : 'Upload document'}
        </button>
        <input ref={input} type="file" hidden aria-label="Choose document" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
      </div>
      {documents.length === 0 ? (
        <EmptyState>No documents uploaded</EmptyState>
      ) : (
        <div className="list">
          {documents.map((d) => (
            <div key={d.id} className="list-row" style={{ gridTemplateColumns: 'minmax(0,1fr) auto auto' }}>
              <span>
                <strong>{d.label || d.file.originalName}</strong>
                <FileLink file={d.file} />
              </span>
              <span className="small muted">{formatDate(d.createdAt)}</span>
              <button type="button" className="icon-btn danger" aria-label={`Delete ${d.file.originalName}`} onClick={() => setDeleting(d)}>
                <FaTrash />
              </button>
            </div>
          ))}
        </div>
      )}
      {deleting && <ConfirmDialog message={`Delete ${deleting.file.originalName}?`} onCancel={() => setDeleting(null)} onConfirm={remove} />}
    </div>
  );
}

export function ProfilePhotoButton({ base, onDone }: { base: string; onDone?: () => void }) {
  const notify = useToast();
  const invalidate = useInvalidate();
  const input = useRef<HTMLInputElement>(null);
  const upload = async (file: File) => {
    try {
      await api.post(`${base}/image`, toFormData({}, [file], 'file'));
      await invalidate([base]);
      notify('Photo updated');
      onDone?.();
    } catch (err) {
      notify(errorMessage(err), 'error');
    }
  };
  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()}>
        <FaCamera /> Photo
      </button>
      <input ref={input} type="file" accept="image/*" hidden aria-label="Choose photo" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
    </>
  );
}

export interface PendingDocument {
  file: File;
  label: string;
}

/**
 * Documents chosen on an add/edit form. Nothing is uploaded until the person has been saved —
 * then call uploadPendingDocuments with their id.
 */
export function PendingDocumentsPicker({ docs, onChange }: { docs: PendingDocument[]; onChange: (docs: PendingDocument[]) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="stack" style={{ gap: 8 }}>
      {docs.map((d, i) => (
        <div key={`${d.file.name}-${i}`} className="row" style={{ flexWrap: 'nowrap' }}>
          <span className="chip" style={{ flexShrink: 0 }}>
            {d.file.name}
          </span>
          <input
            className="input"
            placeholder="Label (e.g. Passport copy, Contract)"
            aria-label={`Label for ${d.file.name}`}
            value={d.label}
            onChange={(e) => onChange(docs.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))}
          />
          <button type="button" className="icon-btn danger" aria-label={`Remove ${d.file.name}`} onClick={() => onChange(docs.filter((_, j) => j !== i))}>
            <FaTrash />
          </button>
        </div>
      ))}
      <div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()}>
          <FaUpload /> Add documents
        </button>
        <input
          ref={input}
          type="file"
          multiple
          hidden
          aria-label="Choose documents"
          onChange={(e) => {
            onChange([...docs, ...Array.from(e.target.files ?? []).map((file) => ({ file, label: '' }))]);
            e.target.value = '';
          }}
        />
      </div>
      <span className="field-hint">PDF, Word, Excel, images or text, up to 10 MB each. They're uploaded when you save.</span>
    </div>
  );
}

/** Uploads pending documents one by one; returns the names of any that failed. */
export async function uploadPendingDocuments(base: string, docs: PendingDocument[]): Promise<string[]> {
  const failed: string[] = [];
  for (const d of docs) {
    try {
      await api.post(`${base}/documents`, toFormData({ label: d.label }, [d.file], 'file'));
    } catch (err) {
      failed.push(`${d.file.name} (${errorMessage(err)})`);
    }
  }
  return failed;
}
