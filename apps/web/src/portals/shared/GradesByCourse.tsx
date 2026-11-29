import type { StudentCourseGrades } from '../../api/types';
import { Badge, Card, EmptyState } from '../../components/ui/basic';
import { enumLabel, formatDate, percent } from '../../lib/format';

/** One card per course: assessments with the student's score, and the weighted course average. */
export function GradesByCourse({ courses, showUnpublished }: { courses: StudentCourseGrades[]; showUnpublished?: boolean }) {
  if (courses.length === 0) return <EmptyState>No courses yet</EmptyState>;
  return (
    <div className="stack">
      {courses.map((c) => (
        <Card
          key={c.course.id}
          title={
            <span>
              {c.course.code} · {c.course.name}
            </span>
          }
          actions={
            <span className="row">
              <span className="small muted">Course average</span>
              <Badge tone={c.average === null ? 'neutral' : c.average >= 70 ? 'success' : c.average >= 50 ? 'warning' : 'danger'}>
                {percent(c.average)}
              </Badge>
            </span>
          }
        >
          {c.assessments.length === 0 ? (
            <EmptyState>No results {showUnpublished ? 'yet' : 'published yet'}</EmptyState>
          ) : (
            <div className="table-wrap">
              <table className="table">
                <thead>
                  <tr>
                    <th>Assessment</th>
                    <th>Date</th>
                    <th className="num">Weight</th>
                    <th className="num">Score</th>
                    <th>Level</th>
                    <th>Comment</th>
                  </tr>
                </thead>
                <tbody>
                  {c.assessments.map((a) => (
                    <tr key={a.id}>
                      <td>
                        <strong>{a.title}</strong> <span className="small muted">{enumLabel(a.type)}</span>
                        {showUnpublished && !a.resultsPublished && (
                          <>
                            {' '}
                            <Badge tone="warning">Not published</Badge>
                          </>
                        )}
                      </td>
                      <td className="nowrap">{formatDate(a.date)}</td>
                      <td className="num">{a.weight}%</td>
                      <td className="num nowrap">
                        {a.grade ? (
                          <>
                            <strong>{a.grade.score}</strong> / {a.maxScore}{' '}
                            <span className="small muted">({Math.round((a.grade.score / a.maxScore) * 100)}%)</span>
                          </>
                        ) : (
                          <span className="faint">—</span>
                        )}
                      </td>
                      <td>{a.grade?.cefrLevel ? <Badge tone="navy">{a.grade.cefrLevel}</Badge> : ''}</td>
                      <td className="muted">{a.grade?.comment ?? ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ))}
    </div>
  );
}
