import { Link, useParams } from 'react-router-dom';
import { FaEnvelope } from 'react-icons/fa';
import { useGet } from '../../api/hooks';
import type { CourseRef, PublicUser, StudentAttendance, StudentCourseGrades, StudentProfile } from '../../api/types';
import { Breadcrumb } from '../../components/layout/Breadcrumb';
import { Avatar, Badge, PageHeader, QueryState } from '../../components/ui/basic';
import { fullName } from '../../lib/format';
import { AttendanceSummary } from '../shared/AttendanceSummary';
import { GradesByCourse } from '../shared/GradesByCourse';

interface TeacherStudentView {
  student: PublicUser & { studentProfile: Pick<StudentProfile, 'studentNumber' | 'cefrLevel' | 'nationality' | 'firstLanguage'> | null };
  enrolments: { course: CourseRef }[];
  attendance: StudentAttendance;
  grades: StudentCourseGrades[];
}

/** What a teacher can see about a student on their courses (only their own courses' data). */
export function TeacherStudentPage() {
  const { studentId } = useParams();
  const view = useGet<TeacherStudentView>(`/teacher/students/${studentId}`);
  return (
    <QueryState query={view}>
      {(v) => (
        <>
          <Breadcrumb items={[{ label: 'My Courses', to: '/teacher/courses' }, { label: fullName(v.student) }]} />
          <PageHeader
            title={
              <span className="row">
                <Avatar user={v.student} size={44} /> {fullName(v.student)}
              </span>
            }
            subtitle={
              <span className="row">
                {v.student.studentProfile?.studentNumber} {v.student.studentProfile?.cefrLevel && <Badge tone="navy">{v.student.studentProfile.cefrLevel}</Badge>}
                {v.student.studentProfile?.nationality} · {v.enrolments.map((e) => e.course.code).join(', ')}
              </span>
            }
            actions={
              <Link to="/teacher/messages" className="btn btn-secondary btn-sm">
                <FaEnvelope /> Message
              </Link>
            }
          />
          <div className="stack">
            <AttendanceSummary data={v.attendance} recent={15} />
            <h2 className="card-title">Grades</h2>
            <GradesByCourse courses={v.grades} showUnpublished />
          </div>
        </>
      )}
    </QueryState>
  );
}
