/**
 * Two shapes for a voucher:
 * - `VoucherInputSchema` reads outside input (rupees, `debit` or `credit` on each line) and
 *   returns a `Voucher`.
 * - `VoucherSchema` is the stored form (whole paise). Never feed one into the other's schema.
 *
 * GST invoices (sales, purchase, credit and debit note) add `party`, `referenceDate` and `items`,
 * all optional so that entries stored before them still parse. `lines` hold the party, tax and
 * round-off ledgers and, without stock, the income or expense ledgers. An item carries its own
 * sales or purchase ledger, so that ledger is not also a line: use `ledgerPostings` wherever every
 * ledger of the voucher counts. On a purchase `reference` is the supplier's invoice number and
 * `referenceDate` its date; on a credit or debit note they are the original invoice's.
 */
import { z } from "zod";

import {
  DecimalInputSchema,
  DecimalSchema,
  PositiveDecimalInputSchema,
  PositiveDecimalSchema,
} from "./decimal.ts";
import { GstinSchema, RegistrationTypeSchema } from "./ledger.ts";
import { AmountInputSchema, formatMoney, type Paise, type Side, SideSchema } from "./money.ts";

export const ACCOUNTING_VOUCHER_TYPES = ["journal", "payment", "receipt", "contra"] as const;
export const INVOICE_TYPES = ["sales", "purchase", "credit_note", "debit_note"] as const;
export type AccountingVoucherType = (typeof ACCOUNTING_VOUCHER_TYPES)[number];
export type InvoiceType = (typeof INVOICE_TYPES)[number];

export const VoucherTypeSchema = z.enum([...ACCOUNTING_VOUCHER_TYPES, ...INVOICE_TYPES]);
export type VoucherType = z.infer<typeof VoucherTypeSchema>;

const INVOICES: ReadonlySet<string> = new Set(INVOICE_TYPES);

/** Whether the type is a GST invoice: it names a party and may hold tax and stock lines. */
export function isInvoice(type: VoucherType): type is InvoiceType {
  return INVOICES.has(type);
}

/** The side of the sales or purchase ledger of an item; the party is on the other one. */
export function itemSide(type: InvoiceType): Side {
  return type === "sales" || type === "debit_note" ? "credit" : "debit";
}

export function partySide(type: InvoiceType): Side {
  return itemSide(type) === "credit" ? "debit" : "credit";
}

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

export const VoucherPartySchema = z.strictObject({
  ledger: name,
  state: text.optional(),
  gstin: GstinSchema.optional(),
  registrationType: RegistrationTypeSchema.optional(),
  /** A state name. */
  placeOfSupply: text.optional(),
});
export type VoucherParty = z.infer<typeof VoucherPartySchema>;

const DISCOUNT_TOO_HIGH = "A discount is at least 0 and under 100 percent.";

const itemShape = {
  item: name,
  // Tally silently drops the quantity for a unit it does not have, keeping the amount. Check the
  // unit before sending, and read quantity and unit back after writing.
  unit: name,
  ledger: name,
  // Explicit because stock moves by Tally's ISDEEMEDPOSITIVE flag, not by the sign of the amount:
  // sent without the flag, a sale adds to stock. Whoever writes the XML must always send it.
  side: SideSchema,
  description: text.optional(),
};

/** A stock line. `amountPaise` is after the discount. */
export const VoucherItemSchema = z.strictObject({
  ...itemShape,
  quantity: PositiveDecimalSchema,
  rate: PositiveDecimalSchema,
  discountPercent: DecimalSchema.refine((v) => Number(v) < 100, DISCOUNT_TOO_HIGH).optional(),
  amountPaise: z.int().positive(),
});
export type VoucherItem = z.infer<typeof VoucherItemSchema>;

/** One ledger and what is debited or credited to it. */
export interface Posting {
  ledger: string;
  side: Side;
  amountPaise: Paise;
}

/**
 * Every ledger posting of a voucher: its lines, then the ledgers of its items, added up per ledger
 * and side as Tally reports them. Totals, balance and duplicates are worked out from these.
 */
export function ledgerPostings(voucher: {
  lines: ReadonlyArray<Posting>;
  items?: ReadonlyArray<Posting> | undefined;
}): Posting[] {
  const out: Posting[] = voucher.lines.map(({ ledger, side, amountPaise }) => ({
    ledger,
    side,
    amountPaise,
  }));
  const ofItems = new Map<string, Posting>();
  for (const { ledger, side, amountPaise } of voucher.items ?? []) {
    const key = `${side}\n${ledger.trim().toLowerCase()}`;
    const held = ofItems.get(key);
    if (held) held.amountPaise += amountPaise;
    else ofItems.set(key, { ledger, side, amountPaise });
  }
  return [...out, ...ofItems.values()];
}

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
  // Tally accepts a number already used without a word.
  voucherNumber: text.optional(),
  reference: text.optional(),
  /** Invoices only. */
  party: VoucherPartySchema.optional(),
  /** Invoices only. */
  referenceDate: IsoDateSchema.optional(),
};

const TWO_LINES = "A voucher needs at least two lines.";

const TYPE_WORDS: Record<VoucherType, string> = {
  journal: "journal",
  payment: "payment",
  receipt: "receipt",
  contra: "contra",
  sales: "sales",
  purchase: "purchase",
  credit_note: "credit note",
  debit_note: "debit note",
};

const INVOICE_FIELDS = [
  ["party", "party details"],
  ["referenceDate", "a reference date"],
  ["items", "stock lines"],
] as const;

interface Checked {
  type: VoucherType;
  party?: VoucherParty | undefined;
  referenceDate?: string | undefined;
  lines: VoucherLine[];
  items?: VoucherItem[] | undefined;
}

function checkInvoice(voucher: Checked, ctx: z.RefinementCtx): void {
  const { type, party, lines } = voucher;
  const issue = (message: string, path: (string | number)[]): void => {
    ctx.addIssue({ code: "custom", message, path });
  };
  const words = TYPE_WORDS[type];
  if (!isInvoice(type)) {
    for (const [field, what] of INVOICE_FIELDS) {
      if (voucher[field] !== undefined) issue(`A ${words} voucher cannot have ${what}.`, [field]);
    }
    return;
  }
  if (!party) {
    issue(`A ${words} needs the party: the customer or supplier.`, ["party"]);
  } else {
    const wanted = party.ledger.toLowerCase();
    const own = lines.filter((line) => line.ledger.toLowerCase() === wanted);
    const side = partySide(type);
    if (own.length === 0) {
      issue(`Add a line for the party "${party.ledger}".`, ["party", "ledger"]);
    } else if (!own.some((line) => line.side === side)) {
      issue(`In a ${words} the party "${party.ledger}" is the ${side}.`, ["party", "ledger"]);
    }
  }
  const side = itemSide(type);
  voucher.items?.forEach((item, index) => {
    if (item.side !== side) {
      issue(`In a ${words} the ledger of an item is the ${side}.`, ["items", index, "side"]);
    }
  });
}

function checkLines(voucher: Checked, ctx: z.RefinementCtx): void {
  const { lines } = voucher;
  checkInvoice(voucher, ctx);
  if (lines.length < 2 && !voucher.items) {
    ctx.addIssue({ code: "custom", message: TWO_LINES, path: ["lines"] });
    return;
  }
  const balance = checkBalance(ledgerPostings(voucher));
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

const NO_ITEMS = "Leave the stock lines out when there are none.";

export const VoucherSchema = z
  .strictObject({
    ...headerShape,
    lines: z.array(VoucherLineSchema).min(1, TWO_LINES),
    items: z.array(VoucherItemSchema).min(1, NO_ITEMS).optional(),
  })
  .superRefine(checkLines);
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

const VoucherItemInputSchema = z
  .strictObject({
    ...itemShape,
    quantity: PositiveDecimalInputSchema,
    rate: PositiveDecimalInputSchema,
    discountPercent: DecimalInputSchema.refine(
      (v) => Number(v) < 100,
      DISCOUNT_TOO_HIGH,
    ).optional(),
    /** Rupees, after the discount. */
    amount: AmountInputSchema,
  })
  .transform(({ amount, ...item }): VoucherItem => ({ ...item, amountPaise: amount }));

export const VoucherInputSchema = z
  .strictObject({
    ...headerShape,
    lines: z.array(VoucherLineInputSchema).min(1, TWO_LINES),
    items: z.array(VoucherItemInputSchema).min(1, NO_ITEMS).optional(),
  })
  .superRefine(checkLines);
export type VoucherInput = z.input<typeof VoucherInputSchema>;
