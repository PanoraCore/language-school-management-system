import { describe, expect, it } from 'vitest';
import * as shared from '@lsms/shared';
import * as db from '../generated/prisma/enums';

// Guards against the shared enum lists and the Prisma schema drifting apart.
const pairs: [string, readonly string[], Record<string, string>][] = [
  ['Role', shared.ROLES, db.Role],
  ['Permission', shared.PERMISSIONS, db.Permission],
  ['CefrLevel', shared.CEFR_LEVELS, db.CefrLevel],
  ['CourseStatus', shared.COURSE_STATUSES, db.CourseStatus],
  ['EnrolmentStatus', shared.ENROLMENT_STATUSES, db.EnrolmentStatus],
  ['RoomType', shared.ROOM_TYPES, db.RoomType],
  ['LessonStatus', shared.LESSON_STATUSES, db.LessonStatus],
  ['AttendanceStatus', shared.ATTENDANCE_STATUSES, db.AttendanceStatus],
  ['AssessmentType', shared.ASSESSMENT_TYPES, db.AssessmentType],
  ['SubmissionStatus', shared.SUBMISSION_STATUSES, db.SubmissionStatus],
  ['ResourceType', shared.RESOURCE_TYPES, db.ResourceType],
  ['MeetingResponse', shared.MEETING_RESPONSES, db.MeetingResponse],
  ['TaskPriority', shared.TASK_PRIORITIES, db.TaskPriority],
  ['TaskStatus', shared.TASK_STATUSES, db.TaskStatus],
  ['LeaveType', shared.LEAVE_TYPES, db.LeaveType],
  ['LeaveStatus', shared.LEAVE_STATUSES, db.LeaveStatus],
  ['EventType', shared.EVENT_TYPES, db.EventType],
  ['EventAudience', shared.EVENT_AUDIENCES, db.EventAudience],
  ['PlacementStatus', shared.PLACEMENT_STATUSES, db.PlacementStatus],
  ['InvoiceStatus', shared.INVOICE_STATUSES, db.InvoiceStatus],
  ['PaymentMethod', shared.PAYMENT_METHODS, db.PaymentMethod],
  ['PaymentStatus', shared.PAYMENT_STATUSES, db.PaymentStatus],
  ['IncomeCategory', shared.INCOME_CATEGORIES, db.IncomeCategory],
  ['ExpenseCategory', shared.EXPENSE_CATEGORIES, db.ExpenseCategory],
  ['ConversationType', shared.CONVERSATION_TYPES, db.ConversationType],
];

describe('shared enums match the Prisma schema', () => {
  it.each(pairs)('%s', (_name, sharedValues, prismaEnum) => {
    expect([...sharedValues].sort()).toEqual(Object.values(prismaEnum).sort());
  });
});
