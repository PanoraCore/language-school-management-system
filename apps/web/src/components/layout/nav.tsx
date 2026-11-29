import type { ReactNode } from 'react';
import {
  FaBed,
  FaBook,
  FaBuilding,
  FaCalendarAlt,
  FaChartLine,
  FaClipboardCheck,
  FaClipboardList,
  FaComments,
  FaGraduationCap,
  FaMoneyBillWave,
  FaPlaneDeparture,
  FaRegCalendarCheck,
  FaStar,
  FaTasks,
  FaTh,
  FaUserCircle,
  FaUserGraduate,
  FaUserTie,
} from 'react-icons/fa';
import type { Permission, Role } from '@lsms/shared';

export interface NavChild {
  label: string;
  path: string;
  permission?: Permission;
}

export interface NavItem {
  label: string;
  icon: ReactNode;
  path?: string;
  /** Visible if the user has ANY of these (office staff only; ADMIN sees everything). */
  permissions?: Permission[];
  children?: NavChild[];
  badge?: 'unread';
}

const adminNav: NavItem[] = [
  { label: 'Dashboard', icon: <FaTh />, path: '/admin' },
  {
    label: 'Organisation',
    icon: <FaBuilding />,
    children: [
      { label: 'School Details', path: '/admin/school' },
      { label: 'Timetable', path: '/admin/timetable' },
      { label: 'Course List', path: '/admin/courses' },
      { label: 'Add Course', path: '/admin/courses/new', permission: 'COURSES' },
      { label: 'Calendar', path: '/admin/calendar' },
    ],
  },
  {
    label: 'Staff',
    icon: <FaUserTie />,
    permissions: ['EMPLOYEES', 'MEETINGS_TASKS'],
    children: [
      { label: 'Staff List', path: '/admin/staff', permission: 'EMPLOYEES' },
      { label: 'Add New Staff', path: '/admin/staff/new', permission: 'EMPLOYEES' },
      { label: 'Staff Leave', path: '/admin/leave', permission: 'MEETINGS_TASKS' },
    ],
  },
  {
    label: 'Student',
    icon: <FaUserGraduate />,
    permissions: ['STUDENTS'],
    children: [
      { label: 'Students List', path: '/admin/students' },
      { label: 'Add New Student', path: '/admin/students/new' },
    ],
  },
  {
    label: 'Finance',
    icon: <FaMoneyBillWave />,
    permissions: ['FINANCE'],
    children: [
      { label: 'Overview', path: '/admin/finance' },
      { label: 'Invoices', path: '/admin/finance/invoices' },
      { label: 'Payments', path: '/admin/finance/payments' },
      { label: 'Income', path: '/admin/finance/income' },
      { label: 'Expenses', path: '/admin/finance/expenses' },
    ],
  },
  {
    label: 'Accommodation',
    icon: <FaBed />,
    permissions: ['ACCOMMODATION'],
    children: [
      { label: 'Accommodations List', path: '/admin/accommodation' },
      { label: 'Add Accommodation', path: '/admin/accommodation/new' },
    ],
  },
  {
    label: 'Work',
    icon: <FaTasks />,
    children: [
      { label: 'Tasks', path: '/admin/tasks' },
      { label: 'Meetings', path: '/admin/meetings' },
      { label: 'My Leave', path: '/admin/my-leave' },
    ],
  },
  { label: 'Messages', icon: <FaComments />, path: '/admin/messages', badge: 'unread' },
];

const teacherNav: NavItem[] = [
  { label: 'Dashboard', icon: <FaTh />, path: '/teacher' },
  { label: 'My Courses', icon: <FaBook />, path: '/teacher/courses' },
  { label: 'Timetable', icon: <FaCalendarAlt />, path: '/teacher/timetable' },
  { label: 'Tasks', icon: <FaTasks />, path: '/teacher/tasks' },
  { label: 'Leave', icon: <FaPlaneDeparture />, path: '/teacher/leave' },
  { label: 'Messages', icon: <FaComments />, path: '/teacher/messages', badge: 'unread' },
  { label: 'Profile', icon: <FaUserCircle />, path: '/teacher/profile' },
];

const studentNav: NavItem[] = [
  { label: 'Dashboard', icon: <FaTh />, path: '/student' },
  { label: 'My Courses', icon: <FaBook />, path: '/student/courses' },
  { label: 'Homework', icon: <FaClipboardList />, path: '/student/homework' },
  { label: 'Grades', icon: <FaGraduationCap />, path: '/student/grades' },
  { label: 'Attendance', icon: <FaClipboardCheck />, path: '/student/attendance' },
  { label: 'Timetable', icon: <FaCalendarAlt />, path: '/student/timetable' },
  { label: 'Important Dates', icon: <FaRegCalendarCheck />, path: '/student/dates' },
  { label: 'Messages', icon: <FaComments />, path: '/student/messages', badge: 'unread' },
  { label: 'Profile', icon: <FaUserCircle />, path: '/student/profile' },
];

export function navFor(role: Role): NavItem[] {
  if (role === 'TEACHER') return teacherNav;
  if (role === 'STUDENT') return studentNav;
  return adminNav;
}

/** Removes items and children the user has no permission for. */
export function filterNav(items: NavItem[], can: (p: Permission) => boolean): NavItem[] {
  return items
    .filter((item) => !item.permissions || item.permissions.some(can))
    .map((item) => (item.children ? { ...item, children: item.children.filter((c) => !c.permission || can(c.permission)) } : item))
    .filter((item) => !item.children || item.children.length > 0);
}

export const portalName = (role: Role) =>
  role === 'TEACHER' ? 'Teacher portal' : role === 'STUDENT' ? 'Student portal' : 'Admin portal';

export const LogoMark = () => <FaStar aria-hidden />;
export const ChartIcon = FaChartLine;
