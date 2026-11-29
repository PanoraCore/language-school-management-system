import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import { toFormData, useGet, useInvalidate } from '../../api/hooks';
import type { StudentAssignment } from '../../api/types';
import { Breadcrumb } from '../../components/layout/Breadcrumb';
import { Badge, Card, Field, PageHeader, QueryState } from '../../components/ui/basic';
import { FileLink, FilePicker } from '../../components/ui/files';
import { useToast } from '../../components/Toast';
import { formatDateTime, fullName } from '../../lib/format';
import { homeworkState } from './StudentPortal';

/**
 * Submit or resubmit homework. Warns before the deadline passes, flags late work,
 * and blocks submission when late work isn't accepted or the teacher has already marked it.
 */
export function SubmissionForm({
  assignment,
  onSubmitted,
  now = new Date(),
}: {
  assignment: StudentAssignment;
  onSubmitted?: () => void;
  now?: Date;
}) {
  const notify = useToast();
  const [text, setText] = useState(assignment.submission?.text ?? '');
  const [files, setFiles] = useState<File[]>([]);
  const [busy, setBusy] = useState(false);
  const late = new Date(assignment.dueAt) < now;
  const locked = assignment.submission?.status === 'RETURNED';
  const closed = late && !assignment.allowLate;

  if (locked) return <p className="muted">Your teacher has marked this homework, so it can no longer be changed.</p>;
  if (closed && !assignment.submission) {
    return (
      <div className="alert danger" role="alert">
        The deadline has passed and this homework doesn't accept late submissions.
      </div>
    );
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post(`/student/assignments/${assignment.id}/submission`, toFormData({ text }, files));
      setFiles([]);
      notify(assignment.submission ? 'Submission updated' : 'Homework submitted');
      onSubmitted?.();
    } catch (err) {
      notify(errorMessage(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="stack" onSubmit={submit}>
      {late && (
        <div className="alert warning" role="alert">
          The deadline was {formatDateTime(assignment.dueAt)}. You can still submit, but it will be marked as late.
        </div>
      )}
      <Field label="Your answer" htmlFor="sub-text">
        <textarea id="sub-text" className="textarea" style={{ minHeight: 160 }} value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
      <FilePicker files={files} onChange={setFiles} label="Attach your work" />
      {assignment.submission && files.length > 0 && <p className="small muted">New files will replace the ones you submitted before.</p>}
      <div>
        <button type="submit" className="btn" disabled={busy || closed || (!text.trim() && files.length === 0 && !assignment.submission?.files.length)}>
          {busy ? 'Submitting…' : assignment.submission ? 'Update submission' : late ? 'Submit late' : 'Submit'}
        </button>
      </div>
    </form>
  );
}

export function HomeworkDetailPage() {
  const { id } = useParams();
  const url = `/student/assignments/${id}`;
  const assignment = useGet<StudentAssignment>(url);
  const invalidate = useInvalidate();
  return (
    <QueryState query={assignment}>
      {(a) => {
        const state = homeworkState(a);
        const s = a.submission;
        return (
          <>
            <Breadcrumb items={[{ label: 'Homework', to: '/student/homework' }, { label: a.title }]} />
            <PageHeader
              title={a.title}
              subtitle={`${a.course.code} · due ${formatDateTime(a.dueAt)}${a.maxScore ? ` · marked out of ${a.maxScore}` : ''}`}
              actions={<Badge tone={state.tone}>{state.label}</Badge>}
            />
            <div className="grid grid-2">
              <Card title="Instructions">
                <p style={{ whiteSpace: 'pre-wrap' }}>{a.instructions}</p>
                {a.files.length > 0 && (
                  <div className="chip-list" style={{ marginTop: 12 }}>
                    {a.files.map((f) => (
                      <FileLink key={f.file.id} file={f.file} />
                    ))}
                  </div>
                )}
              </Card>
              <div className="stack">
                {s?.status === 'RETURNED' && (
                  <Card title="Feedback">
                    {s.score !== null && (
                      <p style={{ fontSize: 20, color: 'var(--navy)' }}>
                        <strong>{s.score}</strong>
                        {a.maxScore && ` / ${a.maxScore}`}
                      </p>
                    )}
                    <p style={{ whiteSpace: 'pre-wrap' }}>{s.feedback ?? 'No written feedback.'}</p>
                    {s.gradedBy && <p className="small muted">— {fullName(s.gradedBy)}</p>}
                  </Card>
                )}
                <Card title={s ? 'Your submission' : 'Submit your work'}>
                  {s && (
                    <div className="stack" style={{ marginBottom: 14 }}>
                      <span className="small muted">
                        Submitted {formatDateTime(s.submittedAt)} {s.isLate && <Badge tone="warning">Late</Badge>}
                      </span>
                      {s.files.length > 0 && (
                        <div className="chip-list">
                          {s.files.map((f) => (
                            <FileLink key={f.file.id} file={f.file} />
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  <SubmissionForm assignment={a} onSubmitted={() => invalidate([url, '/student/assignments', '/student/dashboard'])} />
                </Card>
              </div>
            </div>
          </>
        );
      }}
    </QueryState>
  );
}
