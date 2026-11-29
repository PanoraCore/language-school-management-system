import { z } from 'zod';
import {
  EVENT_AUDIENCES,
  EVENT_TYPES,
  LEAVE_TYPES,
  MEETING_RESPONSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../enums';
import { idSchema, isoDate, isoDateTime, optionalText, requiredText } from './common';

export const meetingSchema = z
  .object({
    title: requiredText(150),
    description: optionalText(2000),
    startAt: isoDateTime,
    endAt: isoDateTime,
    roomId: idSchema.nullish(),
    location: optionalText(150),
    attendeeIds: z.array(idSchema).min(1, 'Invite at least one person'),
  })
  .refine((d) => d.endAt > d.startAt, { message: 'End must be after start', path: ['endAt'] });
export type MeetingInput = z.infer<typeof meetingSchema>;

export const meetingResponseSchema = z.object({ response: z.enum(MEETING_RESPONSES) });

export const taskSchema = z.object({
  title: requiredText(150),
  description: optionalText(5000),
  priority: z.enum(TASK_PRIORITIES).default('MEDIUM'),
  status: z.enum(TASK_STATUSES).default('TODO'),
  dueDate: isoDate.optional(),
  category: optionalText(60),
  assigneeId: idSchema,
});
export type TaskInput = z.infer<typeof taskSchema>;
export const taskUpdateSchema = taskSchema.partial();
export const taskStatusSchema = z.object({ status: z.enum(TASK_STATUSES) });
export const taskCommentSchema = z.object({ body: requiredText(2000) });

export const leaveRequestSchema = z
  .object({
    type: z.enum(LEAVE_TYPES),
    startDate: isoDate,
    endDate: isoDate,
    reason: optionalText(1000),
    employeeId: idSchema.optional(), // office staff may record leave on behalf of someone
  })
  .refine((d) => d.endDate >= d.startDate, { message: 'End date must be on or after start date', path: ['endDate'] });
export type LeaveRequestInput = z.infer<typeof leaveRequestSchema>;

export const leaveReviewSchema = z.object({ status: z.enum(['APPROVED', 'REJECTED']) });

export const calendarEventSchema = z
  .object({
    title: requiredText(150),
    description: optionalText(2000),
    startAt: isoDateTime,
    endAt: isoDateTime.optional(),
    allDay: z.boolean().default(false),
    location: optionalText(150),
    color: z
      .string()
      .regex(/^#[0-9A-Fa-f]{6}$/)
      .default('#4A90D9'),
    type: z.enum(EVENT_TYPES).default('EVENT'),
    audience: z.enum(EVENT_AUDIENCES).default('ALL'),
    courseId: idSchema.nullish(),
  })
  .refine((d) => !d.endAt || d.endAt >= d.startAt, { message: 'End must be after start', path: ['endAt'] })
  .refine((d) => d.audience !== 'COURSE' || !!d.courseId, {
    message: 'Choose a course for a course event',
    path: ['courseId'],
  });
export type CalendarEventInput = z.infer<typeof calendarEventSchema>;
