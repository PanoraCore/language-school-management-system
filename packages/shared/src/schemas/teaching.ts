import { z } from 'zod';
import { ASSESSMENT_TYPES, ATTENDANCE_STATUSES, CEFR_LEVELS } from '../enums';
import { idSchema, isoDate, isoDateTime, optionalText, queryBool, requiredText } from './common';

export const attendanceMarkSchema = z.object({
  records: z
    .array(
      z.object({
        studentId: idSchema,
        status: z.enum(ATTENDANCE_STATUSES),
        minutesLate: z.coerce.number().int().min(1).max(600).optional(),
        note: optionalText(300),
      }),
    )
    .min(1),
  completeLesson: z.boolean().default(true),
});
export type AttendanceMarkInput = z.infer<typeof attendanceMarkSchema>;

export const assessmentSchema = z.object({
  title: requiredText(120),
  type: z.enum(ASSESSMENT_TYPES),
  date: isoDate,
  maxScore: z.coerce.number().positive().max(10_000),
  weight: z.coerce.number().min(0).max(100),
  description: optionalText(1000),
  resultsPublished: z.boolean().default(false),
});
export type AssessmentInput = z.infer<typeof assessmentSchema>;
export const assessmentUpdateSchema = assessmentSchema.partial();

export const gradesSchema = z.object({
  grades: z
    .array(
      z.object({
        studentId: idSchema,
        score: z.coerce.number().min(0),
        cefrLevel: z.enum(CEFR_LEVELS).optional(),
        comment: optionalText(1000),
      }),
    )
    .min(1),
});
export type GradesInput = z.infer<typeof gradesSchema>;

/** Validates one grade row against its assessment's max score (used by forms and the API). */
export const gradeWithinMax = (score: number, maxScore: number) => score >= 0 && score <= maxScore;

export const assignmentSchema = z.object({
  title: requiredText(150),
  instructions: requiredText(10_000),
  dueAt: isoDateTime,
  maxScore: z.coerce.number().positive().max(10_000).optional(),
  allowLate: queryBool.default(true), // multipart forms send 'true'/'false' strings
  publish: queryBool.default(true),
});
export type AssignmentInput = z.infer<typeof assignmentSchema>;
export const assignmentUpdateSchema = assignmentSchema.partial();

export const submissionSchema = z.object({ text: optionalText(20_000) });
export type SubmissionInput = z.infer<typeof submissionSchema>;

export const submissionGradeSchema = z.object({
  score: z.coerce.number().min(0).optional(),
  feedback: optionalText(5000),
});
export type SubmissionGradeInput = z.infer<typeof submissionGradeSchema>;

export const resourceSchema = z.object({
  title: requiredText(150),
  description: optionalText(1000),
  url: z.url().optional(),
  visibleFrom: isoDate.optional(),
});
export type ResourceInput = z.infer<typeof resourceSchema>;
