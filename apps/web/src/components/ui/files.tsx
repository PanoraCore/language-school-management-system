import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { FaFileAlt, FaPaperclip, FaTimes } from 'react-icons/fa';
import { api, errorMessage } from '../../api/client';
import { fileSize } from '../../lib/format';
import { useToast } from '../Toast';

interface SignedLink {
  url: string;
  expiresAt: number;
}

/**
 * Signed, short-lived URL for a stored file (images, downloads). Links last 10 minutes,
 * so they're cached for 8.
 */
export function useFileUrl(fileId: string | null | undefined) {
  const { data } = useQuery({
    queryKey: ['file-link', fileId],
    queryFn: () => api.get<SignedLink>(`/files/${fileId}/link`).then((r) => r.data),
    enabled: !!fileId,
    staleTime: 8 * 60_000,
    gcTime: 9 * 60_000,
    retry: false,
  });
  return data?.url ?? null;
}

/** A link that fetches a fresh signed URL and opens the file in a new tab. */
export function FileLink({ file }: { file: { id: string; originalName: string; size?: number } }) {
  const notify = useToast();
  const open = async () => {
    try {
      const { data } = await api.get<SignedLink>(`/files/${file.id}/link`);
      window.open(data.url, '_blank', 'noopener');
    } catch (err) {
      notify(errorMessage(err, 'Could not open the file'), 'error');
    }
  };
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={open} title={`Open ${file.originalName}`}>
      <FaFileAlt /> <span style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis' }}>{file.originalName}</span>
      {file.size !== undefined && <span className="faint small">{fileSize(file.size)}</span>}
    </button>
  );
}

/** File chooser that keeps a list of selected files with remove buttons. */
export function FilePicker({
  files,
  onChange,
  multiple = true,
  accept,
  label = 'Attach files',
}: {
  files: File[];
  onChange: (files: File[]) => void;
  multiple?: boolean;
  accept?: string;
  label?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [key, setKey] = useState(0);
  return (
    <div className="stack" style={{ gap: 8 }}>
      <div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => input.current?.click()}>
          <FaPaperclip /> {label}
        </button>
        <input
          key={key}
          ref={input}
          type="file"
          hidden
          multiple={multiple}
          accept={accept}
          aria-label={label}
          onChange={(e) => {
            const chosen = Array.from(e.target.files ?? []);
            onChange(multiple ? [...files, ...chosen] : chosen.slice(0, 1));
            setKey((k) => k + 1);
          }}
        />
      </div>
      {files.length > 0 && (
        <div className="chip-list">
          {files.map((f, i) => (
            <span className="chip" key={`${f.name}-${i}`}>
              {f.name} <span className="faint">{fileSize(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => onChange(files.filter((_, j) => j !== i))}>
                <FaTimes />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
