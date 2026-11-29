import { z } from 'zod';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES, PAYMENT_METHODS, PAYMENT_STATUSES } from '../enums';
import { idSchema, isoDate, money, optionalText, requiredText } from './common';

export const invoiceLineSchema = z.object({
  description: requiredText(200),
  courseId: idSchema.nullish(),
  placementId: idSchema.nullish(),
  quantity: z.coerce.number().positive().max(10_000),
  unitPrice: money,
  vatRate: z.coerce.number().min(0).max(100).default(0),
});
export type InvoiceLineInput = z.infer<typeof invoiceLineSchema>;

export const invoiceCreateSchema = z.object({
  studentId: idSchema,
  issueDate: isoDate.optional(),
  dueDate: isoDate.optional(),
  notes: optionalText(1000),
  lines: z.array(invoiceLineSchema).min(1, 'Add at least one line'),
  issue: z.boolean().default(true), // false = save as DRAFT
});
export type InvoiceCreateInput = z.infer<typeof invoiceCreateSchema>;

export const invoiceUpdateSchema = z.object({
  issueDate: isoDate.optional(),
  dueDate: isoDate.optional(),
  notes: optionalText(1000),
  lines: z.array(invoiceLineSchema).min(1).optional(), // only allowed while DRAFT
  action: z.enum(['ISSUE', 'VOID']).optional(),
});
export type InvoiceUpdateInput = z.infer<typeof invoiceUpdateSchema>;

export const paymentSchema = z.object({
  studentId: idSchema.nullish(),
  invoiceId: idSchema.nullish(),
  amount: money.refine((n) => n > 0, 'Must be greater than 0'),
  date: isoDate,
  method: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
  status: z.enum(PAYMENT_STATUSES).default('COMPLETED'),
  notes: optionalText(1000),
});
export type PaymentInput = z.infer<typeof paymentSchema>;
export const paymentUpdateSchema = paymentSchema.partial();

export const incomeSchema = z.object({
  source: requiredText(150),
  category: z.enum(INCOME_CATEGORIES).default('OTHER'),
  amount: money.refine((n) => n > 0, 'Must be greater than 0'),
  date: isoDate,
  method: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
  description: optionalText(500),
  notes: optionalText(1000),
});
export type IncomeInput = z.infer<typeof incomeSchema>;
export const incomeUpdateSchema = incomeSchema.partial();

export const expenseSchema = z.object({
  supplier: requiredText(150),
  category: z.enum(EXPENSE_CATEGORIES).default('OTHER'),
  amount: money.refine((n) => n > 0, 'Must be greater than 0'),
  vatAmount: money.optional(),
  date: isoDate,
  method: z.enum(PAYMENT_METHODS).default('BANK_TRANSFER'),
  description: optionalText(500),
  notes: optionalText(1000),
});
export type ExpenseInput = z.infer<typeof expenseSchema>;
export const expenseUpdateSchema = expenseSchema.partial();
