import { Route, Routes } from 'react-router-dom';
import { Layout } from '../components/layout/Layout';
import { ChangePasswordPage } from '../features/auth/ChangePasswordForm';
import { LoginPage } from '../features/auth/LoginPage';
import { MyLeavePage } from '../features/leave/MyLeavePage';
import { MessagesPage } from '../features/messages/MessagesPage';
import { ProfilePage } from '../features/profile/ProfilePage';
import { TasksPage } from '../features/tasks/TasksPage';
import { MyTimetablePage } from '../features/timetable/MyTimetablePage';
import { AccommodationDetailPage, AccommodationFormPage, AccommodationListPage } from '../portals/admin/accommodation/AccommodationPages';
import { CourseDetailPage } from '../portals/admin/courses/CourseDetail';
import { CourseFormPage } from '../portals/admin/courses/CourseForm';
import { CoursesListPage } from '../portals/admin/courses/CoursesList';
import { AdminDashboardPage } from '../portals/admin/Dashboard';
import { FinanceOverviewPage } from '../portals/admin/finance/FinanceOverview';
import { InvoicesPage } from '../portals/admin/finance/InvoicesPage';
import { ExpensesPage, IncomePage, PaymentsPage } from '../portals/admin/finance/LedgerPages';
import { CalendarPage } from '../portals/admin/organisation/CalendarPage';
import { SchoolDetailsPage } from '../portals/admin/organisation/SchoolDetailsPage';
import { TimetablePage } from '../portals/admin/organisation/TimetablePage';
import { StaffDetailPage } from '../portals/admin/staff/StaffDetail';
import { StaffFormPage } from '../portals/admin/staff/StaffForm';
import { StaffListPage } from '../portals/admin/staff/StaffList';
import { StudentDetailPage } from '../portals/admin/students/StudentDetail';
import { StudentFormPage } from '../portals/admin/students/StudentForm';
import { StudentsListPage } from '../portals/admin/students/StudentsList';
import { LeaveAdminPage } from '../portals/admin/work/LeaveAdminPage';
import { MeetingsPage } from '../portals/admin/work/MeetingsPage';
import { HomeworkDetailPage } from '../portals/student/HomeworkDetailPage';
import {
  ImportantDatesPage,
  StudentAttendancePage,
  StudentCoursePage,
  StudentCoursesPage,
  StudentDashboardPage,
  StudentGradesPage,
  StudentHomeworkPage,
} from '../portals/student/StudentPortal';
import { AssignmentPage } from '../portals/teacher/AssignmentPage';
import { CourseWorkspacePage } from '../portals/teacher/course/CourseWorkspace';
import { RegisterPage } from '../portals/teacher/RegisterPage';
import { TeacherCoursesPage } from '../portals/teacher/TeacherCourses';
import { TeacherDashboardPage } from '../portals/teacher/TeacherDashboard';
import { TeacherStudentPage } from '../portals/teacher/TeacherStudentPage';
import { NotFound, RequireAuth, RequirePermission, RequireRole, RoleHome } from './guards';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth />}>
        <Route path="/" element={<RoleHome />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />

        {/* ── Admin & office staff ── */}
        <Route element={<RequireRole roles={['ADMIN', 'STAFF']} />}>
          <Route path="/admin" element={<Layout />}>
            <Route index element={<AdminDashboardPage />} />
            <Route path="school" element={<SchoolDetailsPage />} />
            <Route path="timetable" element={<TimetablePage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="courses" element={<CoursesListPage />} />
            <Route path="courses/new" element={<RequirePermission permission="COURSES"><CourseFormPage /></RequirePermission>} />
            <Route path="courses/:id" element={<CourseDetailPage />} />
            <Route path="courses/:id/edit" element={<RequirePermission permission="COURSES"><CourseFormPage /></RequirePermission>} />

            <Route path="staff" element={<RequirePermission permission="EMPLOYEES"><StaffListPage /></RequirePermission>} />
            <Route path="staff/new" element={<RequirePermission permission="EMPLOYEES"><StaffFormPage /></RequirePermission>} />
            <Route path="staff/:id" element={<RequirePermission permission="EMPLOYEES"><StaffDetailPage /></RequirePermission>} />
            <Route path="staff/:id/edit" element={<RequirePermission permission="EMPLOYEES"><StaffFormPage /></RequirePermission>} />
            <Route path="leave" element={<RequirePermission permission="MEETINGS_TASKS"><LeaveAdminPage /></RequirePermission>} />

            <Route path="students" element={<RequirePermission permission="STUDENTS"><StudentsListPage /></RequirePermission>} />
            <Route path="students/new" element={<RequirePermission permission="STUDENTS"><StudentFormPage /></RequirePermission>} />
            <Route path="students/:id" element={<RequirePermission permission="STUDENTS"><StudentDetailPage /></RequirePermission>} />
            <Route path="students/:id/edit" element={<RequirePermission permission="STUDENTS"><StudentFormPage /></RequirePermission>} />

            <Route path="finance" element={<RequirePermission permission="FINANCE"><FinanceOverviewPage /></RequirePermission>} />
            <Route path="finance/invoices" element={<RequirePermission permission="FINANCE"><InvoicesPage /></RequirePermission>} />
            <Route path="finance/payments" element={<RequirePermission permission="FINANCE"><PaymentsPage /></RequirePermission>} />
            <Route path="finance/income" element={<RequirePermission permission="FINANCE"><IncomePage /></RequirePermission>} />
            <Route path="finance/expenses" element={<RequirePermission permission="FINANCE"><ExpensesPage /></RequirePermission>} />

            <Route path="accommodation" element={<RequirePermission permission="ACCOMMODATION"><AccommodationListPage /></RequirePermission>} />
            <Route path="accommodation/new" element={<RequirePermission permission="ACCOMMODATION"><AccommodationFormPage /></RequirePermission>} />
            <Route path="accommodation/:id" element={<RequirePermission permission="ACCOMMODATION"><AccommodationDetailPage /></RequirePermission>} />
            <Route path="accommodation/:id/edit" element={<RequirePermission permission="ACCOMMODATION"><AccommodationFormPage /></RequirePermission>} />

            <Route path="tasks" element={<TasksPage />} />
            <Route path="meetings" element={<MeetingsPage />} />
            <Route path="my-leave" element={<MyLeavePage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
        </Route>

        {/* ── Teachers ── */}
        <Route element={<RequireRole roles={['TEACHER']} />}>
          <Route path="/teacher" element={<Layout />}>
            <Route index element={<TeacherDashboardPage />} />
            <Route path="courses" element={<TeacherCoursesPage />} />
            <Route path="courses/:courseId" element={<CourseWorkspacePage />} />
            <Route path="lessons/:lessonId" element={<RegisterPage />} />
            <Route path="assignments/:id" element={<AssignmentPage />} />
            <Route path="students/:studentId" element={<TeacherStudentPage />} />
            <Route path="timetable" element={<MyTimetablePage endpoint="/teacher/timetable" lessonLink={(id) => `/teacher/lessons/${id}`} />} />
            <Route path="tasks" element={<TasksPage />} />
            <Route path="leave" element={<MyLeavePage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
        </Route>

        {/* ── Students ── */}
        <Route element={<RequireRole roles={['STUDENT']} />}>
          <Route path="/student" element={<Layout />}>
            <Route index element={<StudentDashboardPage />} />
            <Route path="courses" element={<StudentCoursesPage />} />
            <Route path="courses/:courseId" element={<StudentCoursePage />} />
            <Route path="homework" element={<StudentHomeworkPage />} />
            <Route path="homework/:id" element={<HomeworkDetailPage />} />
            <Route path="grades" element={<StudentGradesPage />} />
            <Route path="attendance" element={<StudentAttendancePage />} />
            <Route path="timetable" element={<MyTimetablePage endpoint="/student/timetable" />} />
            <Route path="dates" element={<ImportantDatesPage />} />
            <Route path="messages" element={<MessagesPage />} />
            <Route path="profile" element={<ProfilePage />} />
          </Route>
        </Route>
      </Route>
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
