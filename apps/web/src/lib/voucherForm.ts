/**
 * The editable form of a voucher. Amounts stay as typed text and are added up in whole paise.
 *
 * An accounting voucher is typed as debit and credit lines. On an invoice the user chooses no side:
 * `lines` leave out the party's line, each has one `amount` (a minus sign takes away from the
 * total, as a round-off may), and the party's amount follows from the others and the items.
 */
import {
  amountAgrees,
  type BankDetails,
  type BillType,
  expectedAmountPaise,
  formatMoney,
  isInvoice,
  itemSide,
  paiseToDecimal,
  parseMoney,
  partySide,
  type RegistrationType,
  type Voucher,
  type VoucherInput,
  VoucherInputSchema,
  type VoucherItem,
  type VoucherLine,
  type VoucherType,
} from "@otm/shared";

import { isIsoDate } from "./dates.ts";

export interface BillForm {
  type: BillType;
  name: string;
  dueDate: string;
  amount: string;
}

export interface BankForm {
  transactionType: BankDetails["transactionType"];
  instrumentNumber: string;
  instrumentDate: string;
  bankName: string;
}

export interface LineForm {
  key: number;
  ledger: string;
  debit: string;
  credit: string;
  /** Invoices only. */
  amount: string;
  bank: BankForm | null;
  bills: BillForm[];
}

export interface PartyForm {
  ledger: string;
  /** The ledger the GSTIN, state and place of supply below belong to. */
  was: string;
  state: string;
  gstin: string;
  registrationType: RegistrationType | "";
  placeOfSupply: string;
  bills: BillForm[];
  bank: BankForm | null;
  /** The place of the party's line among the lines, kept so that it does not move. */
  at: number;
}

export interface ItemForm {
  key: number;
  item: string;
  quantity: string;
  unit: string;
  rate: string;
  discountPercent: string;
  amount: string;
  ledger: string;
  description: string;
}

export interface VoucherForm {
  type: VoucherType;
  date: string;
  narration: string;
  voucherNumber: string;
  reference: string;
  referenceDate: string;
  /** Set for an invoice only. */
  party: PartyForm | null;
  items: ItemForm[];
  lines: LineForm[];
}

let nextKey = 1;

export function blankLine(): LineForm {
  return {
    key: nextKey++,
    ledger: "",
    debit: "",
    credit: "",
    amount: "",
    bank: null,
    bills: [],
  };
}

export function blankItem(ledger = ""): ItemForm {
  return {
    key: nextKey++,
    item: "",
    quantity: "",
    unit: "",
    rate: "",
    discountPercent: "",
    amount: "",
    ledger,
    description: "",
  };
}

function extras(line: VoucherLine): Pick<LineForm, "bank" | "bills"> {
  return {
    bank: line.bank
      ? {
          transactionType: line.bank.transactionType,
          instrumentNumber: line.bank.instrumentNumber ?? "",
          instrumentDate: line.bank.instrumentDate ?? "",
          bankName: line.bank.bankName ?? "",
        }
      : null,
    bills: (line.bills ?? []).map((bill) => ({
      type: bill.type,
      name: bill.name ?? "",
      dueDate: bill.dueDate ?? "",
      amount: paiseToDecimal(bill.amountPaise),
    })),
  };
}

/** The place of the party's line in an invoice, or -1. */
export function partyLineAt(voucher: Voucher): number {
  const { type, party } = voucher;
  if (!isInvoice(type) || !party) return -1;
  const wanted = party.ledger.toLowerCase();
  const side = partySide(type);
  return voucher.lines.findIndex(
    (line) => line.side === side && line.ledger.toLowerCase() === wanted,
  );
}

export function toLineForm(line: VoucherLine, type: VoucherType): LineForm {
  const text = paiseToDecimal(line.amountPaise);
  const form = { ...blankLine(), ledger: line.ledger, ...extras(line) };
  if (isInvoice(type)) form.amount = line.side === itemSide(type) ? text : `-${text}`;
  else if (line.side === "debit") form.debit = text;
  else form.credit = text;
  return form;
}

function toItemForm(item: VoucherItem): ItemForm {
  return {
    key: nextKey++,
    item: item.item,
    quantity: item.quantity,
    unit: item.unit,
    rate: item.rate,
    discountPercent: item.discountPercent ?? "",
    amount: paiseToDecimal(item.amountPaise),
    ledger: item.ledger,
    description: item.description ?? "",
  };
}

export function toVoucherForm(voucher: Voucher): VoucherForm {
  const at = partyLineAt(voucher);
  const own = voucher.lines[at];
  const party = voucher.party;
  return {
    type: voucher.type,
    date: voucher.date,
    narration: voucher.narration ?? "",
    voucherNumber: voucher.voucherNumber ?? "",
    reference: voucher.reference ?? "",
    referenceDate: voucher.referenceDate ?? "",
    party:
      party && own
        ? {
            ledger: party.ledger,
            was: party.ledger,
            state: party.state ?? "",
            gstin: party.gstin ?? "",
            registrationType: party.registrationType ?? "",
            placeOfSupply: party.placeOfSupply ?? "",
            ...extras(own),
            at,
          }
        : null,
    items: (voucher.items ?? []).map(toItemForm),
    lines: voucher.lines.flatMap((line, i) => (i === at ? [] : [toLineForm(line, voucher.type)])),
  };
}

/** Typed text as paise, or `null` when it is empty or not yet a valid amount above zero. */
export function amountPaise(text: string): number | null {
  if (text.trim() === "") return null;
  const result = parseMoney(text);
  return result.ok && result.paise > 0 ? result.paise : null;
}

/** What is wrong with one amount box, or `null`. An empty box is not an error here. */
export function amountError(text: string): string | null {
  if (text.trim() === "") return null;
  const result = parseMoney(text);
  if (!result.ok) return result.error;
  return result.paise > 0 ? null : "The amount must be more than zero.";
}

/** A typed invoice amount, which may take away from the total. `null` when not valid or zero. */
export function signedPaise(text: string): number | null {
  if (text.trim() === "") return null;
  const result = parseMoney(text);
  return result.ok && result.paise !== 0 ? result.paise : null;
}

export function signedError(text: string): string | null {
  if (text.trim() === "") return null;
  const result = parseMoney(text);
  if (!result.ok) return result.error;
  return result.paise === 0 ? "The amount cannot be zero." : null;
}

export interface InvoiceTotals {
  itemsPaise: number;
  otherPaise: number;
  /** What the party owes or is owed. */
  totalPaise: number;
}

export function invoiceTotals(form: VoucherForm): InvoiceTotals {
  const itemsPaise = form.items.reduce((sum, item) => sum + (amountPaise(item.amount) ?? 0), 0);
  const otherPaise = form.lines.reduce((sum, line) => sum + (signedPaise(line.amount) ?? 0), 0);
  return { itemsPaise, otherPaise, totalPaise: itemsPaise + otherPaise };
}

const expected = (item: ItemForm): number | null =>
  expectedAmountPaise(item.quantity, item.rate, item.discountPercent.trim() || "0");

/** Call after the quantity, rate or discount is typed. A typed amount is kept until then. */
export function workOutAmount(item: ItemForm): void {
  const paise = expected(item);
  if (paise !== null && paise > 0) item.amount = paiseToDecimal(paise);
}

/** What the amount of an item line should be, when what is typed cannot be that. */
export function amountMismatch(item: ItemForm): { message: string; amount: string } | null {
  const typed = amountPaise(item.amount);
  const paise = expected(item);
  if (typed === null || paise === null || paise === 0) return null;
  const { quantity, rate, discountPercent } = item;
  if (amountAgrees(quantity, rate, discountPercent.trim() || undefined, typed)) return null;
  return {
    message:
      `Quantity × rate${discountPercent.trim() ? " less discount" : ""} is ` +
      `₹${formatMoney(paise)}, not ₹${formatMoney(typed)}.`,
    amount: paiseToDecimal(paise),
  };
}

export interface Totals {
  debitPaise: number;
  creditPaise: number;
  /** Always zero or more. */
  differencePaise: number;
  /** The side that is short, when the two differ. */
  short: "debit" | "credit" | null;
}

export function totals(form: VoucherForm): Totals {
  let debitPaise = 0;
  let creditPaise = 0;
  for (const line of form.lines) {
    debitPaise += amountPaise(line.debit) ?? 0;
    creditPaise += amountPaise(line.credit) ?? 0;
  }
  const short = debitPaise === creditPaise ? null : debitPaise < creditPaise ? "debit" : "credit";
  return { debitPaise, creditPaise, differencePaise: Math.abs(debitPaise - creditPaise), short };
}

const optional = (text: string): string | undefined => text.trim() || undefined;

export type FormResult<T> = { ok: true; input: T } | { ok: false; errors: string[] };

type LineInput = VoucherInput["lines"][number];

const bankInput = (bank: BankForm | null): LineInput["bank"] =>
  bank
    ? {
        transactionType: bank.transactionType,
        instrumentNumber: optional(bank.instrumentNumber),
        instrumentDate: optional(bank.instrumentDate),
        bankName: optional(bank.bankName),
      }
    : undefined;

const billsInput = (bills: BillForm[]): LineInput["bills"] =>
  bills.length
    ? bills.map((bill) => ({
        type: bill.type,
        name: optional(bill.name),
        dueDate: optional(bill.dueDate),
        amount: bill.amount.trim(),
      }))
    : undefined;

function checkExtras(line: Pick<LineForm, "bank" | "bills">, at: string, errors: string[]): void {
  const dates = [line.bank?.instrumentDate, ...line.bills.map((bill) => bill.dueDate)];
  if (dates.some((date) => date && !isIsoDate(date))) {
    errors.push(`${at}: one of the dates is not a valid date.`);
  }
  for (const bill of line.bills) {
    if (amountPaise(bill.amount) === null) errors.push(`${at}: enter each bill amount.`);
    if (bill.type !== "on_account" && !bill.name.trim()) {
      errors.push(`${at}: give the bill number or name.`);
    }
  }
}

function accountingLines(form: VoucherForm, errors: string[]): LineInput[] {
  form.lines.forEach((line, index) => {
    const at = `Line ${index + 1}`;
    if (!line.ledger.trim()) errors.push(`${at}: enter the ledger name.`);
    const filled = [line.debit, line.credit].filter((text) => text.trim() !== "");
    if (filled.length !== 1) errors.push(`${at}: enter either a debit or a credit amount.`);
    for (const text of filled) {
      const error = amountError(text);
      if (error) errors.push(`${at}: ${error}`);
    }
    checkExtras(line, at, errors);
  });
  return form.lines.map((line) => ({
    ledger: line.ledger.trim(),
    ...(line.debit.trim() ? { debit: line.debit.trim() } : { credit: line.credit.trim() }),
    bank: bankInput(line.bank),
    bills: billsInput(line.bills),
  }));
}

/** A single bill is for the whole invoice, so it follows the total. */
export function partyBills(party: PartyForm, totalPaise: number): BillForm[] {
  const [only, ...more] = party.bills;
  if (!only || more.length) return party.bills;
  return [{ ...only, amount: totalPaise > 0 ? paiseToDecimal(totalPaise) : "" }];
}

function invoiceParts(
  form: VoucherForm,
  party: PartyForm,
  errors: string[],
): Pick<VoucherInput, "lines" | "items" | "party" | "referenceDate"> {
  if (!isInvoice(form.type)) return { lines: [] };
  const value = itemSide(form.type);
  const own = partySide(form.type);
  if (!party.ledger.trim()) errors.push("Enter the party: the customer or supplier.");
  if (form.referenceDate && !isIsoDate(form.referenceDate)) {
    errors.push("The reference date is not a valid date.");
  }
  form.items.forEach((item, index) => {
    const at = `Item ${index + 1}`;
    if (!item.item.trim()) errors.push(`${at}: enter the item name.`);
    if (!item.quantity.trim()) errors.push(`${at}: enter the quantity.`);
    if (!item.unit.trim()) errors.push(`${at}: enter the unit.`);
    if (!item.rate.trim()) errors.push(`${at}: enter the rate.`);
    if (!item.ledger.trim()) errors.push(`${at}: enter the ledger.`);
    const error = item.amount.trim() ? amountError(item.amount) : "enter the amount.";
    if (error) errors.push(`${at}: ${error}`);
  });
  form.lines.forEach((line, index) => {
    const at = `Ledger line ${index + 1}`;
    if (!line.ledger.trim()) errors.push(`${at}: enter the ledger name.`);
    const error = line.amount.trim() ? signedError(line.amount) : "enter the amount.";
    if (error) errors.push(`${at}: ${error}`);
    checkExtras(line, at, errors);
  });
  const { totalPaise } = invoiceTotals(form);
  if (totalPaise <= 0 && errors.length === 0) errors.push("The invoice total must be above zero.");
  const bills = partyBills(party, totalPaise);
  checkExtras({ bank: party.bank, bills: errors.length ? [] : bills }, "Party", errors);

  const lines: LineInput[] = form.lines.map((line) => {
    const paise = signedPaise(line.amount) ?? 0;
    return {
      ledger: line.ledger.trim(),
      [paise < 0 ? own : value]: paiseToDecimal(Math.abs(paise)),
      bank: bankInput(line.bank),
      bills: billsInput(line.bills),
    };
  });
  lines.splice(party.at, 0, {
    ledger: party.ledger.trim(),
    [own]: paiseToDecimal(Math.max(totalPaise, 0)),
    bank: bankInput(party.bank),
    bills: billsInput(bills),
  });
  return {
    lines,
    items: form.items.length
      ? form.items.map((item) => ({
          item: item.item.trim(),
          unit: item.unit.trim(),
          ledger: item.ledger.trim(),
          side: value,
          quantity: item.quantity.trim(),
          rate: item.rate.trim(),
          discountPercent: optional(item.discountPercent),
          amount: item.amount.trim(),
          description: optional(item.description),
        }))
      : undefined,
    party: {
      ledger: party.ledger.trim(),
      state: optional(party.state),
      gstin: optional(party.gstin),
      registrationType: party.registrationType || undefined,
      placeOfSupply: optional(party.placeOfSupply),
    },
    referenceDate: optional(form.referenceDate),
  };
}

export function toVoucherInput(form: VoucherForm): FormResult<VoucherInput> {
  const errors: string[] = [];
  if (!form.date) errors.push("Choose the date.");
  else if (!isIsoDate(form.date)) errors.push("The date is not a valid date.");
  const parts = form.party
    ? invoiceParts(form, form.party, errors)
    : { lines: accountingLines(form, errors) };
  if (errors.length > 0) return { ok: false, errors };

  const input: VoucherInput = {
    type: form.type,
    date: form.date,
    narration: optional(form.narration),
    voucherNumber: optional(form.voucherNumber),
    reference: optional(form.reference),
    ...parts,
  };
  const parsed = VoucherInputSchema.safeParse(input);
  if (parsed.success) return { ok: true, input };
  return { ok: false, errors: [...new Set(parsed.error.issues.map((issue) => issue.message))] };
}
