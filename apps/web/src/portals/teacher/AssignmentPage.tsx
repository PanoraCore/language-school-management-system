import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { FaTrash } from 'react-icons/fa';
import { errorMessage } from '../../api/client';
import { useGet, useSend } from '../../api/hooks';
import type { AssignmentWithSubmissions, Submission } from '../../api/types';
import { Breadcrumb } from '../../components/layout/Breadcrumb';
import { Badge, Card, EmptyState, Field, PageHeader, PersonName, QueryState, StatusBadge } from '../../components/ui/basic';
import { FileLink } from '../../components/ui/files';
import { ConfirmDialog, Modal } from '../../components/ui/Modal';
import { useToast } from '../../components/Toast';
import { formatDateTime, fullName } from '../../lib/format';

export function AssignmentPage() {
  const { id } = useParams();
  const base = `/teacher/assignments/${id}`;
  const assignment = useGet<AssignmentWithSubmissions>(base);
  const navigate = useNavigate();
  const notify = useToast();
  const [marking, setMarking] = useState<Submission | null>(null);
  const [deleting, setDeleting] = useState(false);
  const publish = useSend<{ publish: boolean }>('patch', base, { invalidate: [base, '/teacher/courses'] });
  const remove = useSend('delete', base, {
    invalidate: ['/teacher/courses'],
    onSuccess: () => navigate(-1),
  });

  return (
    <QueryState query={assignment}>
      {(a) => (
        <>
          <Breadcrumb
            items={[
              { label: 'My Courses', to: '/teacher/courses' },
              { label: a.course.code, to: `/teacher/courses/${a.course.id}?tab=homework` },
              { label: a.title },
            ]}
          />
          <PageHeader
            title={a.title}
            subtitle={`Due ${formatDateTime(a.dueAt)}${a.maxScore ? ` · marked out of ${a.maxScore}` : ''}${a.allowLate ? '' : ' · no late work'}`}
            actions={
              <>
                {a.publishedAt ? (
                  <Badge tone="success">Published</Badge>
                ) : (
                  <button type="button" className="btn btn-sm" onClick={() => publish.mutate({ publish: true }, { onError: (e) => notify(errorMessage(e), 'error') })}>
                    Publish to students
                  </button>
                )}
                {a.submissions.length === 0 && (
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => setDeleting(true)}>
                    <FaTrash /> Delete
                  </button>
                )}
              </>
            }
          />
          <div className="grid grid-dashboard">
            <Card title={`Submissions (${a.submissions.length})`}>
              {a.submissions.length === 0 ? (
                <EmptyState>No submissions yet</EmptyState>
              ) : (
                <div className="list">
                  {a.submissions.map((s) => (
                    <div key={s.id} className="list-row">
                      {s.student && <PersonName user={s.student} />}
                      <span className="small muted">
                        {formatDateTime(s.submittedAt)} {s.isLate && <Badge tone="warning">Late</Badge>}
                      </span>
                      <span className="nowrap">
                        {s.status === 'RETURNED' ? (
                          <>
                            <StatusBadge value="RETURNED" label="Marked" /> {s.score !== null && <strong>{s.score}</strong>}
                            {s.score !== null && a.maxScore && <span className="muted"> / {a.maxScore}</span>}
                          </>
                        ) : (
                          <StatusBadge value="SUBMITTED" label="To mark" />
                        )}
                      </span>
                      <button type="button" className="btn btn-sm" onClick={() => setMarking(s)}>
                        {s.status === 'RETURNED' ? 'View' : 'Mark'}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <div className="stack">
              <Card title="Instructions">
                <p style={{ whiteSpace: 'pre-wrap' }}>{a.instructions}</p>
                {a.files.length > 0 && (
                  <div className="chip-list" style={{ marginTop: 10 }}>
                    {a.files.map((f) => (
                      <FileLink key={f.file.id} file={f.file} />
                    ))}
                  </div>
                )}
              </Card>
              <Card title={`Not submitted (${a.notSubmitted.length})`}>
                {a.notSubmitted.length === 0 ? (
                  <p className="muted">Everyone has submitted 🎉</p>
                ) : (
                  <ul style={{ listStyle: 'none' }} className="stack">
                    {a.notSubmitted.map((s) => (
                      <li key={s.id}>{fullName(s)}</li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </div>
          {marking && <MarkSubmission submission={marking} maxScore={a.maxScore} base={base} onClose={() => setMarking(null)} />}
          {deleting && (
            <ConfirmDialog
              message="Delete this homework?"
              onCancel={() => setDeleting(false)}
              onConfirm={() => remove.mutate(undefined, { onError: (e) => notify(errorMessage(e), 'error') })}
            />
          )}
        </>
      )}
    </QueryState>
  );
}

function MarkSubmission({ submission, maxScore, base, onClose }: { submission: Submission; maxScore: number | null; base: string; onClose: () => void }) {
  const notify = useToast();
  const [score, setScore] = useState(submission.score !== null ? String(submission.score) : '');
  const [feedback, setFeedback] = useState(submission.feedback ?? '');
  const tooHigh = maxScore !== null && score !== '' && Number(score) > maxScore;
  const save = useSend<{ score?: number; feedback?: string }>('patch', `/teacher/submissions/${submission.id}`, {
    invalidate: [base, '/teacher/dashboard', '/teacher/courses'],
    onSuccess: () => {
      notify('Marked and returned to the student');
      onClose();
    },
  });
  return (
    <Modal
      title={`${fullName(submission.student)} — submission`}
      onClose={onClose}
      wide
      footer={
        <button
          type="button"
          className="btn"
          disabled={tooHigh || save.isPending}
          onClick={() => save.mutate({ score: score === '' ? undefined : Number(score), feedback }, { onError: (e) => notify(errorMessage(e), 'error') })}
        >
          {submission.status === 'RETURNED' ? 'Update mark' : 'Return to student'}
        </button>
      }
    >
      <div className="stack">
        <div className="small muted">
          Submitted {formatDateTime(submission.submittedAt)} {submission.isLate && <Badge tone="warning">Late</Badge>}
        </div>
        {submission.text && (
          <div className="card" style={{ padding: 14, whiteSpace: 'pre-wrap', background: 'var(--surface-muted)' }}>
            {submission.text}
          </div>
        )}
        {submission.files.length > 0 && (
          <div className="chip-list">
            {submission.files.map((f) => (
              <FileLink key={f.file.id} file={f.file} />
            ))}
          </div>
        )}
        <div className="form-grid">
          {maxScore !== null && (
            <Field label={`Score (out of ${maxScore})`} htmlFor="mk-score" error={tooHigh ? `Maximum is ${maxScore}` : undefined}>
              <input id="mk-score" type="number" min={0} max={maxScore} className="input" value={score} onChange={(e) => setScore(e.target.value)} />
            </Field>
          )}
          <Field label="Feedback" htmlFor="mk-feedback" className="full">
            <textarea id="mk-feedback" className="textarea" value={feedback} onChange={(e) => setFeedback(e.target.value)} />
          </Field>
        </div>
      </div>
    </Modal>
  );
}
