import {
  checkBalance,
  type Draft,
  formatMoney,
  isInvoice,
  ledgerPostings,
  type LogEntry,
  type Mode,
  type Operation,
  partySide,
  type Voucher,
  type VoucherType,
} from "@otm/shared";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-04-01" as "1 Apr 2027". Read as text, so no time zone can move the day. */
export function formatDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  const name = MONTHS[Number(month) - 1];
  return name === undefined ? iso : `${Number(day)} ${name} ${year}`;
}

export function formatDateTime(timestamp: string): string {
  const at = new Date(timestamp);
  const two = (n: number) => String(n).padStart(2, "0");
  const day = `${at.getDate()} ${MONTHS[at.getMonth()]} ${at.getFullYear()}`;
  return `${day}, ${two(at.getHours())}:${two(at.getMinutes())}`;
}

export const VOUCHER_TYPE_LABELS: Record<VoucherType, string> = {
  journal: "Journal",
  payment: "Payment",
  receipt: "Receipt",
  contra: "Contra",
  sales: "Sales",
  purchase: "Purchase",
  credit_note: "Credit note",
  debit_note: "Debit note",
};

/** What `reference` and `referenceDate` mean for each kind of invoice. */
export function referenceLabels(type: string): { number: string; date: string } {
  if (type === "purchase") {
    return { number: "Supplier invoice number", date: "Supplier invoice date" };
  }
  if (type === "credit_note" || type === "debit_note") {
    return { number: "Original invoice number", date: "Original invoice date" };
  }
  return { number: "Reference", date: "Reference date" };
}

export const SUPPLY_TYPE_LABELS = { goods: "Goods", services: "Services" } as const;

export const TAXABILITY_LABELS = {
  taxable: "Taxable",
  exempt: "Exempt",
  nil_rated: "Nil rated",
  non_gst: "Non-GST",
} as const;

/** The invoice total for an invoice, else the total of the debit side. In paise. */
export function voucherAmount(voucher: Voucher): number {
  const { type, party } = voucher;
  if (isInvoice(type) && party) {
    const side = partySide(type);
    const wanted = party.ledger.toLowerCase();
    return voucher.lines
      .filter((line) => line.ledger.toLowerCase() === wanted)
      .reduce((sum, line) => sum + (line.side === side ? 1 : -1) * line.amountPaise, 0);
  }
  return checkBalance(ledgerPostings(voucher)).debitPaise;
}

/** Who and what an entry is about: the party and items of an invoice, else its ledgers. */
export function voucherSubject(voucher: Voucher): string {
  const items = (voucher.items ?? []).map((item) => item.item);
  if (voucher.party) {
    const rest = items.length
      ? items
      : ledgerPostings(voucher)
          .map((line) => line.ledger)
          .slice(1);
    return `${voucher.party.ledger}: ${[...new Set(rest)].join(", ")}`;
  }
  return ledgerPostings(voucher)
    .map((line) => line.ledger)
    .join(", ");
}

export const OPERATION_LABELS: Record<Operation, string> = {
  create: "New",
  alter: "Change",
  delete: "Delete",
};

export const STATUS_LABELS: Record<Draft["status"], string> = {
  draft: "Waiting for approval",
  approved: "Approved, about to be saved",
  posting: "Being saved in Tally",
  posted: "Saved in Tally",
  rejected: "Rejected",
  failed: "Not saved",
  unknown: "Not finished",
};

export const MODE_LABELS: Record<Mode, string> = {
  read_only: "Read Only",
  approval: "Write after Approval",
  direct: "Direct Write",
};

export const MODE_EXPLANATIONS: Record<Mode, string> = {
  read_only: "AI apps can read your books. They cannot add, change or delete anything.",
  approval: "AI apps prepare entries. Nothing changes in Tally until you approve it here.",
  direct: "AI apps add, change and delete entries in Tally at once, without asking you.",
};

export const BILL_TYPE_LABELS = {
  new: "New bill",
  against: "Against bill",
  advance: "Advance",
  on_account: "On account",
} as const;

export const TRANSACTION_TYPE_LABELS = {
  cheque: "Cheque",
  neft: "NEFT",
  rtgs: "RTGS",
  imps: "IMPS",
  upi: "UPI",
  card: "Card",
  other: "Other",
} as const;

export const REGISTRATION_LABELS = {
  regular: "Regular",
  composition: "Composition",
  unregistered: "Unregistered",
  consumer: "Consumer",
  unknown: "Not known",
} as const;

/** "New Payment", "Delete ledger". */
export function draftTitle(draft: Draft): string {
  const operation = OPERATION_LABELS[draft.operation];
  if (draft.target === "ledger") return `${operation} ledger`;
  if (draft.target === "stock_item") return `${operation} stock item`;
  const voucher = draft.after ?? draft.before;
  return voucher ? `${operation} ${VOUCHER_TYPE_LABELS[voucher.type]}` : `${operation} entry`;
}

/** One line that identifies the entry: date, total and ledgers, or the ledger's name. */
export function describeDraft(draft: Draft): string {
  if (draft.target !== "voucher") return (draft.after ?? draft.before)?.name ?? "";
  const voucher = draft.after ?? draft.before;
  if (!voucher) return "";
  const total = formatMoney(voucherAmount(voucher));
  return `${formatDate(voucher.date)} · ₹${total} · ${voucherSubject(voucher)}`;
}

export const notInTally = (draft: Draft): boolean =>
  draft.status === "unknown" && draft.tallyResult?.notInTally === true;

/** Tally saved it, but not quite as it was asked. */
export const savedDifferently = (draft: Draft): boolean =>
  draft.status === "posted" && draft.tallyResult?.ok === false;

export function statusLabel(draft: Draft): string {
  if (notInTally(draft)) return "Not in Tally";
  return savedDifferently(draft) ? "Saved, check in Tally" : STATUS_LABELS[draft.status];
}

/** The colour of the status: a warning where the status alone would look like success. */
export const statusTone = (draft: Draft): string =>
  savedDifferently(draft) ? "unknown" : draft.status;

export const LOG_OUTCOME_LABELS: Record<LogEntry["outcome"], string> = {
  posted: "Saved in Tally",
  failed: "Not saved",
  unknown: "Not finished",
  rejected: "Rejected",
};
export const logOutcomeLabel = (entry: LogEntry): string =>
  entry.savedDifferently ? "Saved, check in Tally" : LOG_OUTCOME_LABELS[entry.outcome];
export const logOutcomeTone = (entry: LogEntry): string =>
  entry.savedDifferently ? "unknown" : entry.outcome;
/** Who allowed it, or turned it down. */
export function logDecision(entry: LogEntry): string {
  if (entry.outcome === "rejected") return "Rejected in the web page";
  if (entry.approvedBy) return `Approved by ${entry.approvedBy}`;
  return entry.outcome === "posted" ? "Posted without approval" : "Without approval";
}
