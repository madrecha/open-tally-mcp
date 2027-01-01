import {
  CONTACT_FIELDS,
  type ContactField,
  type Ledger,
  type LedgerInput,
  LedgerInputSchema,
  paiseToDecimal,
  type RegistrationType,
  type Side,
} from "@otm/shared";

import type { FormResult } from "./voucherForm.ts";

export interface LedgerForm extends Record<ContactField, string> {
  name: string;
  group: string;
  address: string;
  state: string;
  country: string;
  pincode: string;
  gstin: string;
  registrationType: RegistrationType | "";
  billWise: boolean | null;
  creditDays: string;
  openingAmount: string;
  openingSide: Side;
}

export function toLedgerForm(ledger: Ledger): LedgerForm {
  return {
    name: ledger.name,
    group: ledger.group,
    address: ledger.address ?? "",
    state: ledger.state ?? "",
    country: ledger.country ?? "",
    pincode: ledger.pincode ?? "",
    gstin: ledger.gstin ?? "",
    contactName: ledger.contactName ?? "",
    phone: ledger.phone ?? "",
    mobile: ledger.mobile ?? "",
    fax: ledger.fax ?? "",
    email: ledger.email ?? "",
    emailCc: ledger.emailCc ?? "",
    website: ledger.website ?? "",
    registrationType: ledger.registrationType ?? "",
    billWise: ledger.billWise ?? null,
    creditDays: ledger.creditDays === undefined ? "" : String(ledger.creditDays),
    openingAmount: ledger.openingBalance ? paiseToDecimal(ledger.openingBalance.amountPaise) : "",
    openingSide: ledger.openingBalance?.side ?? "debit",
  };
}

const optional = (text: string): string | undefined => text.trim() || undefined;

/** `original` is the ledger being edited: a contact detail blanked since then is cleared. */
export function toLedgerInput(form: LedgerForm, original?: Ledger): FormResult<LedgerInput> {
  const errors: string[] = [];
  if (!form.name.trim()) errors.push("Enter the ledger name.");
  if (!form.group.trim()) errors.push("Enter the group.");
  const days = form.creditDays.trim();
  if (days && !/^\d{1,4}$/.test(days)) errors.push("Credit days must be a whole number.");
  if (errors.length > 0) return { ok: false, errors };

  const input: LedgerInput = {
    name: form.name.trim(),
    group: form.group.trim(),
    address: optional(form.address),
    state: optional(form.state),
    country: optional(form.country),
    pincode: optional(form.pincode),
    gstin: optional(form.gstin),
    registrationType: form.registrationType || undefined,
    billWise: form.billWise ?? undefined,
    creditDays: days ? Number(days) : undefined,
    openingBalance: form.openingAmount.trim()
      ? { amount: form.openingAmount.trim(), side: form.openingSide }
      : undefined,
  };
  for (const field of CONTACT_FIELDS) {
    const value = optional(form[field]) ?? (original?.[field] === undefined ? undefined : "");
    if (value !== undefined) input[field] = value;
  }
  const parsed = LedgerInputSchema.safeParse(input);
  if (parsed.success) return { ok: true, input };
  return { ok: false, errors: [...new Set(parsed.error.issues.map((issue) => issue.message))] };
}
