import { z } from 'zod';
import { PLACEMENT_STATUSES } from '../enums';
import { idSchema, isoDate, money, optionalEmail, optionalText, requiredText } from './common';

export const accommodationSchema = z.object({
  propertyName: requiredText(150),
  street: optionalText(200),
  city: optionalText(100),
  postcode: optionalText(20),
  country: optionalText(100),
  roomType: optionalText(60),
  capacity: z.coerce.number().int().min(1).max(100).default(1),
  pricePerWeek: money.optional(),
  availableFrom: isoDate.optional(),
  amenities: optionalText(1000),
  description: optionalText(2000),
  landlordName: optionalText(120),
  landlordPhone: optionalText(40),
  landlordEmail: optionalEmail,
});
export type AccommodationInput = z.infer<typeof accommodationSchema>;
export const accommodationUpdateSchema = accommodationSchema.partial();

export const placementSchema = z
  .object({
    studentId: idSchema,
    startDate: isoDate,
    endDate: isoDate,
    status: z.enum(PLACEMENT_STATUSES).default('BOOKED'),
    notes: optionalText(500),
  })
  .refine((d) => d.endDate >= d.startDate, { message: 'End date must be on or after start date', path: ['endDate'] });
export type PlacementInput = z.infer<typeof placementSchema>;

export const placementUpdateSchema = z.object({
  startDate: isoDate.optional(),
  endDate: isoDate.optional(),
  status: z.enum(PLACEMENT_STATUSES).optional(),
  notes: optionalText(500),
});
