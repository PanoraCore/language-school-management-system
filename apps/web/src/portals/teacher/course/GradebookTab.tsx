import { useState } from 'react';
import { FaEye, FaEyeSlash, FaPen, FaPlus } from 'react-icons/fa';
import { ASSESSMENT_TYPES, type AssessmentInput, CEFR_LEVELS, type CefrLevel, gradeWithinMax } from '@lsms/shared';
import { errorMessage, fieldErrors } from '../../../api/client';
import { useGet, useSend } from '../../../api/hooks';
import type { Assessment, Gradebook } from '../../../api/types';
import { Badge, Card, EmptyState, Field, QueryState } from '../../../components/ui/basic';
import { Modal } from '../../../components/ui/Modal';
import { useToast } from '../../../components/Toast';
import { enumLabel, formatDate, fullName, percent, todayIso } from '../../../lib/format';

export function GradebookTab({ courseId }: { courseId: string }) {
  const book = useGet<Gradebook>(`/teacher/courses/${courseId}/gradebook`);
  const [creating, setCreating] = useState(false);
  const [grading, setGrading] = useState<Assessment | null>(null);
  const notify = useToast();
  const publish = useSend<{ id: string; resultsPublished: boolean }>('patch', (v) => `/teacher/assessments/${v.id}`, {
    invalidate: [`/teacher/courses/${courseId}`],
    body: (v) => ({ resultsPublished: v.resultsPublished }),
  });

  return (
    <Card
      title="Gradebook"
      actions={
        <button type="button" className="btn btn-sm" onClick={() => setCreating(true)}>
          <FaPlus /> Add assessment
        </button>
      }
    >
      <QueryState query={book}>
        {(g) =>
          g.assessments.length === 0 ? (
            <EmptyState>Add a test, quiz or exam to start recording grades.</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Student</th>
                    {g.assessments.map((a) => (
                      <th key={a.id} className="num">
                        <div>{a.title}</div>
                        <div className="small faint" style={{ fontWeight: 400 }}>
                          {formatDate(a.date)} · /{a.maxScore} · {a.weight}%
                        </div>
                        <div className="row" style={{ justifyContent: 'flex-end', gap: 2 }}>
                          <button type="button" className="icon-btn" aria-label={`Enter grades for ${a.title}`} onClick={() => setGrading(a)}>
                            <FaPen />
                          </button>
                          <button
                            type="button"
                            className="icon-btn"
                            aria-label={a.resultsPublished ? `Hide ${a.title} results from students` : `Publish ${a.title} results to students`}
                            title={a.resultsPublished ? 'Published — click to hide' : 'Hidden from students — click to publish'}
                            onClick={() =>
                              publish.mutate({ id: a.id, resultsPublished: !a.resultsPublished }, { onError: (e) => notify(errorMessage(e), 'error') })
                            }
                          >
                            {a.resultsPublished ? <FaEye color="var(--success)" /> : <FaEyeSlash />}
                          </button>
                        </div>
                      </th>
                    ))}
                    <th className="num">Average</th>
                  </tr>
                </thead>
                <tbody>
                  {g.students.map((s) => (
                    <tr key={s.student.id}>
                      <td>{fullName(s.student)}</td>
                      {g.assessments.map((a) => {
                        const grade = s.grades[a.id];
                        return (
                          <td key={a.id} className="num">
                            {grade ? (
                              <span title={grade.comment ?? undefined}>
                                {grade.score}
                                {grade.cefrLevel && <span className="small muted"> {grade.cefrLevel}</span>}
                              </span>
                            ) : (
                              <span className="faint">—</span>
                            )}
                          </td>
                        );
                      })}
                      <td className="num">
                        <strong>{percent(s.average)}</strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        }
      </QueryState>
      <p className="small muted" style={{ marginTop: 10 }}>
        <FaEyeSlash /> Results stay hidden from students until you publish them. The average is weighted by each assessment's weight.
      </p>
      {creating && <AssessmentForm courseId={courseId} onClose={() => setCreating(false)} />}
      {grading && book.data && <GradeEntry assessment={grading} gradebook={book.data} courseId={courseId} onClose={() => setGrading(null)} />}
    </Card>
  );
}

function AssessmentForm({ courseId, onClose }: { courseId: string; onClose: () => void }) {
  const notify = useToast();
  const [form, setForm] = useState<AssessmentInput>({ title: '', type: 'TEST', date: todayIso(), maxScore: 100, weight: 20, resultsPublished: false });
  const save = useSend<AssessmentInput>('post', `/teacher/courses/${courseId}/assessments`, {
    invalidate: [`/teacher/courses/${courseId}`],
    onSuccess: onClose,
  });
  return (
    <Modal
      title="Add assessment"
      onClose={onClose}
      footer={
        <button type="button" className="btn" disabled={!form.title || save.isPending} onClick={() => save.mutate(form, { onError: (e) => notify(errorMessage(e), 'error') })}>
          Save
        </button>
      }
    >
      <div className="form-grid">
        <Field label="Title" htmlFor="as-title" required className="full">
          <input id="as-title" className="input" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </Field>
        <Field label="Type" htmlFor="as-type" hint="Exams show up in students' important dates">
          <select id="as-type" className="select" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value as AssessmentInput['type'] })}>
            {ASSESSMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {enumLabel(t)}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date" htmlFor="as-date">
          <input id="as-date" type="date" className="input" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
        </Field>
        <Field label="Marked out of" htmlFor="as-max">
          <input id="as-max" type="number" min={1} className="input" value={form.maxScore} onChange={(e) => setForm({ ...form, maxScore: Number(e.target.value) })} />
        </Field>
        <Field label="Weight in course average (%)" htmlFor="as-weight">
          <input id="as-weight" type="number" min={0} max={100} className="input" value={form.weight} onChange={(e) => setForm({ ...form, weight: Number(e.target.value) })} />
        </Field>
      </div>
    </Modal>
  );
}

interface Row {
  score: string;
  cefrLevel: CefrLevel | '';
  comment: string;
}

/** Enter or edit every student's score for one assessment. Scores must be between 0 and the maximum. */
export function GradeEntry({
  assessment,
  gradebook,
  courseId,
  onClose,
}: {
  assessment: Assessment;
  gradebook: Gradebook;
  courseId: string;
  onClose: () => void;
}) {
  const notify = useToast();
  const [rows, setRows] = useState<Record<string, Row>>(() =>
    Object.fromEntries(
      gradebook.students.map((s) => {
        const g = s.grades[assessment.id];
        return [s.student.id, { score: g ? String(g.score) : '', cefrLevel: g?.cefrLevel ?? '', comment: g?.comment ?? '' }];
      }),
    ),
  );
  const [serverErrors, setServerErrors] = useState<Record<string, string>>({});
  const save = useSend<{ grades: { studentId: string; score: number; cefrLevel?: CefrLevel; comment?: string }[] }>(
    'put',
    `/teacher/assessments/${assessment.id}/grades`,
    {
      invalidate: [`/teacher/courses/${courseId}`],
      onSuccess: () => {
        notify('Grades saved');
        onClose();
      },
    },
  );

  const invalid = Object.entries(rows).filter(([, r]) => r.score !== '' && !gradeWithinMax(Number(r.score), assessment.maxScore));
  const entered = Object.entries(rows).filter(([, r]) => r.score !== '');
  const set = (id: string, patch: Partial<Row>) => setRows((rs) => ({ ...rs, [id]: { ...rs[id], ...patch } }));

  const submit = () =>
    save.mutate(
      {
        grades: entered.map(([studentId, r]) => ({
          studentId,
          score: Number(r.score),
          cefrLevel: r.cefrLevel || undefined,
          comment: r.comment || undefined,
        })),
      },
      {
        onError: (e) => {
          setServerErrors(fieldErrors(e));
          notify(errorMessage(e), 'error');
        },
      },
    );

  return (
    <Modal
      title={`${assessment.title} — grades`}
      onClose={onClose}
      wide
      footer={
        <>
          {!assessment.resultsPublished && <Badge tone="warning">Hidden from students until published</Badge>}
          <button type="button" className="btn" disabled={entered.length === 0 || invalid.length > 0 || save.isPending} onClick={submit}>
            Save grades
          </button>
        </>
      }
    >
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Student</th>
              <th style={{ width: 130 }}>Score / {assessment.maxScore}</th>
              <th style={{ width: 110 }}>Level</th>
              <th>Comment</th>
            </tr>
          </thead>
          <tbody>
            {gradebook.students.map((s) => {
              const r = rows[s.student.id];
              const bad = r.score !== '' && !gradeWithinMax(Number(r.score), assessment.maxScore);
              const err = bad ? `0–${assessment.maxScore}` : serverErrors[s.student.id];
              return (
                <tr key={s.student.id}>
                  <td>{fullName(s.student)}</td>
                  <td>
                    <input
                      className={`input ${err ? 'invalid' : ''}`}
                      type="number"
                      min={0}
                      max={assessment.maxScore}
                      step="0.5"
                      aria-label={`Score for ${fullName(s.student)}`}
                      aria-invalid={!!err}
                      value={r.score}
                      onChange={(e) => set(s.student.id, { score: e.target.value })}
                    />
                    {err && <span className="field-error">{err}</span>}
                  </td>
                  <td>
                    <select className="select" aria-label={`Level for ${fullName(s.student)}`} value={r.cefrLevel} onChange={(e) => set(s.student.id, { cefrLevel: e.target.value as CefrLevel | '' })}>
                      <option value="">—</option>
                      {CEFR_LEVELS.map((l) => (
                        <option key={l}>{l}</option>
                      ))}
                    </select>
                  </td>
                  <td>
                    <input className="input" aria-label={`Comment for ${fullName(s.student)}`} value={r.comment} onChange={(e) => set(s.student.id, { comment: e.target.value })} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {gradebook.students.length === 0 && <EmptyState>No students on this course</EmptyState>}
    </Modal>
  );
}
