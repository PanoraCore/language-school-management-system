import { z } from 'zod';
import { CEFR_LEVELS, EMPLOYEE_ROLES, PERMISSIONS } from '../enums';
import { emailSchema, isoDate, optionalEmail, optionalText, requiredText } from './common';
import { passwordSchema } from './auth';

/** On edit forms a blank password box means 'keep the current password'. */
const optionalNewPassword = z.union([z.literal('').transform(() => undefined), passwordSchema]).optional();

const baseUser = {
  firstName: requiredText(80),
  lastName: requiredText(80),
  email: emailSchema,
  phone: optionalText(40),
};

const studentProfileFields = {
  dateOfBirth: isoDate.optional(),
  nationality: optionalText(80),
  firstLanguage: optionalText(80),
  cefrLevel: z.enum(CEFR_LEVELS).optional(),
  street: optionalText(200),
  city: optionalText(100),
  postcode: optionalText(20),
  country: optionalText(100),
  emergencyName: optionalText(120),
  emergencyRelationship: optionalText(60),
  emergencyPhone: optionalText(40),
  emergencyEmail: optionalEmail,
  medicalConditions: optionalText(),
  allergies: optionalText(),
  medications: optionalText(),
  medicalNotes: optionalText(),
  photoConsent: z.boolean().optional(),
  mediaConsent: z.boolean().optional(),
  dataProcessingConsent: z.boolean().optional(),
};

export const studentCreateSchema = z.object({
  ...baseUser,
  password: passwordSchema,
  ...studentProfileFields,
});
export type StudentCreateInput = z.infer<typeof studentCreateSchema>;

export const studentUpdateSchema = z
  .object({ ...baseUser, ...studentProfileFields, isActive: z.boolean() })
  .partial()
  .extend({ password: optionalNewPassword });
export type StudentUpdateInput = z.infer<typeof studentUpdateSchema>;

const employeeProfileFields = {
  jobTitle: optionalText(100),
  department: optionalText(100),
  specialization: optionalText(150),
  startDate: isoDate.optional(),
  permissions: z.array(z.enum(PERMISSIONS)).default([]),
};

export const employeeCreateSchema = z.object({
  ...baseUser,
  role: z.enum(EMPLOYEE_ROLES),
  password: passwordSchema,
  ...employeeProfileFields,
});
export type EmployeeCreateInput = z.infer<typeof employeeCreateSchema>;

export const employeeUpdateSchema = z
  .object({
    ...baseUser,
    role: z.enum(EMPLOYEE_ROLES),
    ...employeeProfileFields,
    permissions: z.array(z.enum(PERMISSIONS)),
    isActive: z.boolean(),
  })
  .partial()
  .extend({ password: optionalNewPassword });
export type EmployeeUpdateInput = z.infer<typeof employeeUpdateSchema>;

export const documentLabelSchema = z.object({ label: optionalText(120) });

export const profileUpdateSchema = z.object({ phone: optionalText(40) });
