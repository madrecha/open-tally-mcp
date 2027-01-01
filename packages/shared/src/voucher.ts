/**
 * Two shapes for a voucher:
 * - `VoucherInputSchema` reads outside input (rupees, `debit` or `credit` on each line) and
 *   returns a `Voucher`.
 * - `VoucherSchema` is the stored form (whole paise). Never feed one into the other's schema.
 *
 * Beta 2 adds GST and stock lines as new optional fields on the header or the lines.
 */
import { z } from "zod";

import { AmountInputSchema, formatMoney, type Paise, SideSchema } from "./money.ts";

export const VoucherTypeSchema = z.enum(["journal", "payment", "receipt", "contra"]);
export type VoucherType = z.infer<typeof VoucherTypeSchema>;

export const IsoDateSchema = z.iso.date("Write the date as YYYY-MM-DD, for example 2027-04-01.");

const name = z.string().trim().min(1).max(200);
export const TEXT_MAX_LENGTH = 1000;
const text = z.string().trim().max(TEXT_MAX_LENGTH);

export const BankDetailsSchema = z.strictObject({
  transactionType: z.enum(["cheque", "neft", "rtgs", "imps", "upi", "card", "other"]),
  instrumentNumber: text.optional(),
  instrumentDate: IsoDateSchema.optional(),
  bankName: text.optional(),
});
export type BankDetails = z.infer<typeof BankDetailsSchema>;

export const BillTypeSchema = z.enum(["new", "against", "advance", "on_account"]);
export type BillType = z.infer<typeof BillTypeSchema>;

const billShape = {
  type: BillTypeSchema,
  name: name.optional(),
  dueDate: IsoDateSchema.optional(),
};

function billNeedsName(bill: { type: BillType; name?: string | undefined }): boolean {
  return bill.type === "on_account" || bill.name !== undefined;
}
const BILL_NAME_MESSAGE = "Give the bill number or name.";

export const BillReferenceSchema = z
  .strictObject({ ...billShape, amountPaise: z.int().positive() })
  .refine(billNeedsName, { message: BILL_NAME_MESSAGE, path: ["name"] });
export type BillReference = z.infer<typeof BillReferenceSchema>;

export const VoucherLineSchema = z.strictObject({
  ledger: name,
  side: SideSchema,
  amountPaise: z.int().positive(),
  bank: BankDetailsSchema.optional(),
  bills: z.array(BillReferenceSchema).optional(),
});
export type VoucherLine = z.infer<typeof VoucherLineSchema>;

export interface BalanceResult {
  balanced: boolean;
  debitPaise: Paise;
  creditPaise: Paise;
  /** Set when not balanced. Says how to fix it. */
  message: string | null;
}

export function checkBalance(
  lines: ReadonlyArray<Pick<VoucherLine, "side" | "amountPaise">>,
): BalanceResult {
  let debitPaise = 0;
  let creditPaise = 0;
  for (const line of lines) {
    if (line.side === "debit") debitPaise += line.amountPaise;
    else creditPaise += line.amountPaise;
  }
  if (!Number.isSafeInteger(debitPaise) || !Number.isSafeInteger(creditPaise)) {
    return { balanced: false, debitPaise, creditPaise, message: "The total is too large." };
  }
  if (debitPaise === creditPaise) {
    return { balanced: true, debitPaise, creditPaise, message: null };
  }
  const difference = formatMoney(Math.abs(debitPaise - creditPaise));
  const short = debitPaise < creditPaise ? "debit" : "credit";
  const message =
    `Debits (₹${formatMoney(debitPaise)}) and credits (₹${formatMoney(creditPaise)}) differ by ` +
    `₹${difference}. Add ₹${difference} on the ${short} side, or correct an amount.`;
  return { balanced: false, debitPaise, creditPaise, message };
}

const headerShape = {
  type: VoucherTypeSchema,
  date: IsoDateSchema,
  narration: text.optional(),
  voucherNumber: text.optional(),
  reference: text.optional(),
};

function checkLines(lines: VoucherLine[], ctx: z.RefinementCtx): void {
  const balance = checkBalance(lines);
  if (balance.message !== null) {
    ctx.addIssue({ code: "custom", message: balance.message, path: ["lines"] });
  }
  lines.forEach((line, index) => {
    if (!line.bills || line.bills.length === 0) return;
    const total = line.bills.reduce((sum, bill) => sum + bill.amountPaise, 0);
    if (total !== line.amountPaise) {
      ctx.addIssue({
        code: "custom",
        message:
          `The bills for "${line.ledger}" add up to ₹${formatMoney(total)}, but the line is ` +
          `₹${formatMoney(line.amountPaise)}.`,
        path: ["lines", index, "bills"],
      });
    }
  });
}

const TWO_LINES = "A voucher needs at least two lines.";

export const VoucherSchema = z
  .strictObject({ ...headerShape, lines: z.array(VoucherLineSchema).min(2, TWO_LINES) })
  .superRefine((voucher, ctx) => checkLines(voucher.lines, ctx));
export type Voucher = z.infer<typeof VoucherSchema>;

const BillReferenceInputSchema = z
  .strictObject({ ...billShape, amount: AmountInputSchema })
  .refine(billNeedsName, { message: BILL_NAME_MESSAGE, path: ["name"] })
  .transform(({ amount, ...bill }): BillReference => ({ ...bill, amountPaise: amount }));

const VoucherLineInputSchema = z
  .strictObject({
    ledger: name,
    debit: AmountInputSchema.optional(),
    credit: AmountInputSchema.optional(),
    bank: BankDetailsSchema.optional(),
    bills: z.array(BillReferenceInputSchema).optional(),
  })
  .transform(({ debit, credit, ...line }, ctx): VoucherLine => {
    const amountPaise = debit ?? credit;
    if (amountPaise === undefined || (debit !== undefined && credit !== undefined)) {
      ctx.addIssue({
        code: "custom",
        message: `Line "${line.ledger}" needs either debit or credit, not both.`,
      });
      return z.NEVER;
    }
    return { ...line, side: debit !== undefined ? "debit" : "credit", amountPaise };
  });

export const VoucherInputSchema = z
  .strictObject({ ...headerShape, lines: z.array(VoucherLineInputSchema).min(2, TWO_LINES) })
  .superRefine((voucher, ctx) => checkLines(voucher.lines, ctx));
export type VoucherInput = z.input<typeof VoucherInputSchema>;
