// Single source of truth for enum values shared by the API (Prisma enums) and the web app.
// Keep these in sync with apps/api/prisma/schema.prisma — enums.test.ts guards against drift.

export const ROLES = ['ADMIN', 'STAFF', 'TEACHER', 'STUDENT'] as const;
export type Role = (typeof ROLES)[number];
export const EMPLOYEE_ROLES = ['ADMIN', 'STAFF', 'TEACHER'] as const satisfies readonly Role[];
export const OFFICE_ROLES = ['ADMIN', 'STAFF'] as const satisfies readonly Role[];

export const PERMISSIONS = [
  'STUDENTS',
  'EMPLOYEES',
  'COURSES',
  'TIMETABLE',
  'FINANCE',
  'ACCOMMODATION',
  'MEETINGS_TASKS',
  'SCHOOL_SETTINGS',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const PERMISSION_LABELS: Record<Permission, string> = {
  STUDENTS: 'Students',
  EMPLOYEES: 'Staff',
  COURSES: 'Courses',
  TIMETABLE: 'Timetable & Calendar',
  FINANCE: 'Finance',
  ACCOMMODATION: 'Accommodation',
  MEETINGS_TASKS: 'Meetings, Tasks & Leave',
  SCHOOL_SETTINGS: 'School Settings',
};

export const CEFR_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];

export const COURSE_STATUSES = ['DRAFT', 'ACTIVE', 'COMPLETED', 'ARCHIVED'] as const;
export type CourseStatus = (typeof COURSE_STATUSES)[number];

export const ENROLMENT_STATUSES = ['ACTIVE', 'COMPLETED', 'WITHDRAWN'] as const;
export type EnrolmentStatus = (typeof ENROLMENT_STATUSES)[number];

export const ROOM_TYPES = ['CLASSROOM', 'LAB', 'MEETING_ROOM', 'HALL', 'OTHER'] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export const LESSON_STATUSES = ['SCHEDULED', 'CANCELLED', 'COMPLETED'] as const;
export type LessonStatus = (typeof LESSON_STATUSES)[number];

export const ATTENDANCE_STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'EXCUSED'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ASSESSMENT_TYPES = ['QUIZ', 'TEST', 'MIDTERM', 'FINAL_EXAM', 'ORAL', 'PROJECT', 'OTHER'] as const;
export type AssessmentType = (typeof ASSESSMENT_TYPES)[number];
/** Assessment types surfaced to students as "exam" important dates. */
export const EXAM_TYPES: readonly AssessmentType[] = ['MIDTERM', 'FINAL_EXAM', 'TEST'];

export const SUBMISSION_STATUSES = ['SUBMITTED', 'RETURNED'] as const;
export type SubmissionStatus = (typeof SUBMISSION_STATUSES)[number];

export const RESOURCE_TYPES = ['FILE', 'LINK'] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const MEETING_RESPONSES = ['PENDING', 'ACCEPTED', 'DECLINED'] as const;
export type MeetingResponse = (typeof MEETING_RESPONSES)[number];

export const TASK_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = ['BACKLOG', 'TODO', 'IN_PROGRESS', 'DONE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const LEAVE_TYPES = ['ANNUAL', 'SICK', 'MATERNITY', 'PATERNITY', 'UNPAID', 'OTHER'] as const;
export type LeaveType = (typeof LEAVE_TYPES)[number];

export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const EVENT_TYPES = ['EVENT', 'EXAM', 'DEADLINE', 'HOLIDAY', 'OTHER'] as const;
export type EventType = (typeof EVENT_TYPES)[number];

export const EVENT_AUDIENCES = ['ALL', 'EMPLOYEES', 'STUDENTS', 'COURSE'] as const;
export type EventAudience = (typeof EVENT_AUDIENCES)[number];

export const PLACEMENT_STATUSES = ['BOOKED', 'ACTIVE', 'ENDED', 'CANCELLED'] as const;
export type PlacementStatus = (typeof PLACEMENT_STATUSES)[number];

export const INVOICE_STATUSES = ['DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOID'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_METHODS = ['BANK_TRANSFER', 'CARD', 'CASH', 'DIRECT_DEBIT'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['COMPLETED', 'PENDING', 'FAILED', 'REFUNDED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const INCOME_CATEGORIES = ['TUITION', 'ACCOMMODATION', 'ADMIN_FEE', 'GRANT', 'OTHER'] as const;
export type IncomeCategory = (typeof INCOME_CATEGORIES)[number];

export const EXPENSE_CATEGORIES = [
  'RENT',
  'UTILITIES',
  'SALARIES',
  'SUPPLIES',
  'MARKETING',
  'IT',
  'INSURANCE',
  'OTHER',
] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export const CONVERSATION_TYPES = ['DIRECT', 'GROUP', 'COURSE'] as const;
export type ConversationType = (typeof CONVERSATION_TYPES)[number];

/** Human-readable label for an enum value: 'IN_PROGRESS' -> 'In Progress'. */
export function enumLabel(value: string): string {
  return value
    .toLowerCase()
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}
