/** Same input / stored split as vouchers: see `voucher.ts`. */
import { z } from "zod";

import { parseMoney, SideSchema } from "./money.ts";

export const RegistrationTypeSchema = z.enum([
  "regular",
  "composition",
  "unregistered",
  "consumer",
  "unknown",
]);
export type RegistrationType = z.infer<typeof RegistrationTypeSchema>;

const name = z.string().trim().min(1).max(200);
const text = z.string().trim().max(1000);

export const GstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
    "A GSTIN has 15 characters, for example 27ABCDE1234F1Z5.",
  );

export const OpeningBalanceSchema = z.strictObject({
  amountPaise: z.int().nonnegative(),
  side: SideSchema,
});
export type OpeningBalance = z.infer<typeof OpeningBalanceSchema>;

/** The fields of Tally's "Contact Details". Free text there; an empty value clears the field. */
export const CONTACT_FIELDS = [
  "contactName",
  "phone",
  "mobile",
  "fax",
  "email",
  "emailCc",
  "website",
] as const;
export type ContactField = (typeof CONTACT_FIELDS)[number];

const commonShape = {
  name,
  group: name,
  address: text.optional(),
  state: text.optional(),
  country: text.optional(),
  pincode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9 -]{3,10}$/, "Check the pincode.")
    .optional(),
  gstin: GstinSchema.optional(),
  registrationType: RegistrationTypeSchema.optional(),
  billWise: z.boolean().optional(),
  creditDays: z.int().min(0).max(3650).optional(),
  contactName: text.optional(),
  phone: text.optional(),
  mobile: text.optional(),
  fax: text.optional(),
  email: text.optional(),
  emailCc: text.optional(),
  website: text.optional(),
};

export const LedgerSchema = z.strictObject({
  ...commonShape,
  openingBalance: OpeningBalanceSchema.optional(),
});
export type Ledger = z.infer<typeof LedgerSchema>;

const OpeningBalanceInputSchema = z
  .strictObject({ amount: z.union([z.string(), z.number()]), side: SideSchema })
  .transform(({ amount, side }, ctx): OpeningBalance => {
    const result = parseMoney(amount);
    if (!result.ok || result.paise < 0) {
      ctx.addIssue({
        code: "custom",
        message: result.ok
          ? "Give the opening balance without a minus sign, and choose debit or credit."
          : result.error,
        path: ["amount"],
      });
      return z.NEVER;
    }
    return { amountPaise: result.paise, side };
  });

export const LedgerInputSchema = z.strictObject({
  ...commonShape,
  openingBalance: OpeningBalanceInputSchema.optional(),
});
export type LedgerInput = z.input<typeof LedgerInputSchema>;
