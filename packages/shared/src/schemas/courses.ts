import { z } from 'zod';
import { CEFR_LEVELS, COURSE_STATUSES, LESSON_STATUSES, ROOM_TYPES } from '../enums';
import { idSchema, isoDate, money, optionalText, requiredText, timeOfDay } from './common';

const courseFields = z.object({
  code: requiredText(20).transform((s) => s.toUpperCase()),
  name: requiredText(120),
  level: z.enum(CEFR_LEVELS).optional(),
  description: optionalText(),
  startDate: isoDate,
  endDate: isoDate,
  price: money.optional(),
  maxStudents: z.coerce.number().int().min(1).max(500).optional(),
  status: z.enum(COURSE_STATUSES).default('DRAFT'),
  teacherIds: z.array(idSchema).default([]),
  leadTeacherId: idSchema.optional(),
});

const datesInOrder = (d: { startDate?: string; endDate?: string }) =>
  !d.startDate || !d.endDate || d.endDate >= d.startDate;
const leadIsTeacher = (d: { teacherIds?: string[]; leadTeacherId?: string }) =>
  !d.leadTeacherId || !d.teacherIds || d.teacherIds.includes(d.leadTeacherId);

export const courseCreateSchema = courseFields
  .refine(datesInOrder, { message: 'End date must be on or after start date', path: ['endDate'] })
  .refine(leadIsTeacher, { message: 'Lead teacher must be one of the course teachers', path: ['leadTeacherId'] });
export type CourseCreateInput = z.infer<typeof courseCreateSchema>;

export const courseUpdateSchema = courseFields
  .partial()
  .refine(datesInOrder, { message: 'End date must be on or after start date', path: ['endDate'] })
  .refine(leadIsTeacher, { message: 'Lead teacher must be one of the course teachers', path: ['leadTeacherId'] });
export type CourseUpdateInput = z.infer<typeof courseUpdateSchema>;

export const enrolSchema = z.object({ studentId: idSchema });

export const roomSchema = z.object({
  name: requiredText(60),
  capacity: z.coerce.number().int().min(1).max(1000).optional(),
  type: z.enum(ROOM_TYPES).default('CLASSROOM'),
  notes: optionalText(500),
});
export type RoomInput = z.infer<typeof roomSchema>;

const endAfterStart = (d: { startTime?: string; endTime?: string }) =>
  !d.startTime || !d.endTime || d.endTime > d.startTime;

export const slotSchema = z
  .object({
    dayOfWeek: z.coerce.number().int().min(1).max(7), // 1 = Monday … 7 = Sunday (ISO)
    startTime: timeOfDay,
    endTime: timeOfDay,
    roomId: idSchema.nullish(),
    teacherId: idSchema.nullish(),
  })
  .refine(endAfterStart, { message: 'End time must be after start time', path: ['endTime'] });
export type SlotInput = z.infer<typeof slotSchema>;

export const lessonCreateSchema = z
  .object({
    date: isoDate,
    startTime: timeOfDay,
    endTime: timeOfDay,
    roomId: idSchema.nullish(),
    teacherId: idSchema.nullish(),
    topic: optionalText(200),
  })
  .refine(endAfterStart, { message: 'End time must be after start time', path: ['endTime'] });
export type LessonCreateInput = z.infer<typeof lessonCreateSchema>;

export const lessonUpdateSchema = z
  .object({
    date: isoDate,
    startTime: timeOfDay,
    endTime: timeOfDay,
    roomId: idSchema.nullable(),
    teacherId: idSchema.nullable(),
    topic: optionalText(200),
    status: z.enum(LESSON_STATUSES),
    cancelReason: optionalText(200),
  })
  .partial()
  .refine(endAfterStart, { message: 'End time must be after start time', path: ['endTime'] });
export type LessonUpdateInput = z.infer<typeof lessonUpdateSchema>;

export const holidaySchema = z
  .object({
    title: requiredText(120),
    startDate: isoDate,
    endDate: isoDate.optional(),
    courseId: idSchema.nullish(),
  })
  .refine((d) => !d.endDate || d.endDate >= d.startDate, {
    message: 'End date must be on or after start date',
    path: ['endDate'],
  });
export type HolidayInput = z.infer<typeof holidaySchema>;
