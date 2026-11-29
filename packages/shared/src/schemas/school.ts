import { z } from 'zod';
import { optionalEmail, optionalText } from './common';

export const schoolSchema = z
  .object({
    legalName: optionalText(200),
    tradingName: optionalText(200),
    email: optionalEmail,
    phone: optionalText(40),
    website: optionalText(200),
    street: optionalText(200),
    city: optionalText(100),
    postcode: optionalText(20),
    country: optionalText(100),
    companiesHouseNo: optionalText(20),
    vatRegistered: z.boolean(),
    vatNumber: optionalText(30),
    vatRate: z.coerce.number().min(0).max(100),
    charityNo: optionalText(30),
    bankName: optionalText(100),
    bankAccountName: optionalText(100),
    bankAccountNumber: optionalText(20),
    bankSortCode: optionalText(10),
    bankIban: optionalText(40),
    bankSwiftBic: optionalText(15),
    invoicePrefix: z.string().trim().max(10),
    paymentTermsDays: z.coerce.number().int().min(0).max(365),
    lateInterest: z.coerce.number().min(0).max(100),
    invoiceFooterNote: optionalText(500),
  })
  .partial();
export type SchoolInput = z.infer<typeof schoolSchema>;
