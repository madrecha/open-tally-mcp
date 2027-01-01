/** Results of this package. Entry types that are written come from `@otm/shared`. */
import type {
  BankDetails,
  BillReference,
  DutyHead,
  Paise,
  RegistrationType,
  Side,
  StockItem,
  Taxability,
  TallyResult,
  Voucher,
} from "@otm/shared";

import type { Amount } from "./values.ts";

export interface CompanyInfo {
  name: string;
  guid: string;
  booksFrom: string;
  /** Date of the newest entry; empty for a company without entries. */
  lastEntry: string;
}

export interface TallyStatus {
  companies: CompanyInfo[];
}

export interface LedgerInfo {
  name: string;
  aliases: string[];
  group: string;
  tallyId: string;
  masterId: number;
  alterId: number;
  /** At the start and end of the period Tally is showing. */
  opening: Amount;
  closing: Amount;
}

export interface GroupInfo {
  name: string;
  /** Empty for a primary group. */
  parent: string;
  tallyId: string;
  isRevenue: boolean;
  isDebitNature: boolean;
}

export interface VoucherTypeInfo {
  name: string;
  parent: string;
  automaticNumbering: boolean;
}

/** `stockItem` is searched only when asked for. */
export type MasterKind = "ledger" | "group" | "voucherType" | "stockItem";

export interface MasterMatch {
  kind: MasterKind;
  name: string;
  /** Group of a ledger, parent of a group or voucher type. */
  parent: string;
  /** 1 is an exact match. */
  score: number;
}

export interface TrialBalanceRow {
  ledger: string;
  group: string;
  opening: Amount;
  closing: Amount;
}

export interface TrialBalance {
  from: string;
  to: string;
  rows: TrialBalanceRow[];
  totalDebitPaise: Paise;
  totalCreditPaise: Paise;
  /**
   * Debits less credits. Not zero when opening balances do not tally, or when stock is kept in
   * inventory rather than in a ledger.
   */
  differencePaise: Paise;
}

export interface ReportLine {
  name: string;
  /** `main` lines add up to the report; `sub` lines are the parts of the main line above. */
  level: "main" | "sub";
  amount: Amount;
}

export interface Report {
  from: string;
  to: string;
  lines: ReportLine[];
}

export interface VoucherLineDetail {
  ledger: string;
  side: Side;
  amountPaise: Paise;
  bank?: BankDetails;
  bills?: BillReference[];
}

export interface VoucherSummary {
  tallyId: string;
  masterId: number;
  /** Goes up every time the entry is changed. */
  alterId: number;
  date: string;
  voucherTypeName: string;
  voucherNumber: string;
  party: string;
  narration: string;
  reference: string;
  cancelled: boolean;
  optional: boolean;
  /** On an invoice what the party owes or is owed, otherwise the debit total. */
  totalPaise: Paise;
  lines: { ledger: string; side: Side; amountPaise: Paise }[];
}

export interface LockedLine {
  /** Place in `lines`, from 0. */
  line: number;
  ledger: string;
  /** In plain words, for example "GST rate details" or "a payee name". */
  reasons: string[];
  /** Another ledger of the voucher that the line names, so it has to stay on the voucher. */
  needsLedger?: string;
}

export interface VoucherDetail extends Omit<VoucherSummary, "lines"> {
  /** Set when an app gave the entry its own identifier; `otm-…` for entries made here. */
  remoteId: string;
  lines: VoucherLineDetail[];
  /**
   * The entry in the shared form, or `null` when that form cannot hold all of it. For an invoice
   * with stock, `lines` here still has every ledger posting, while `voucher.lines` leaves out the
   * item ledgers, which are in `voucher.items`.
   */
  voucher: Voucher | null;
  /**
   * On an invoice, Tally's own mark that GST details are missing or do not match, so that it is left
   * out of GST returns. Tally stores it with the entry: correcting the masters later does not clear it.
   */
  gstUncertain?: boolean;
  /** Why it cannot. An entry with anything here must not be altered. */
  unsupported: string[];
  /**
   * Lines holding details that only Tally can write. An alter keeps them only if the line is left
   * as it is (same ledger, side, amount, bank and bill details; and the same date if it has bank
   * or bill details), and is refused otherwise.
   */
  lockedLines: LockedLine[];
  /** The ledgers of `lockedLines`. */
  lockedLedgers: string[];
}

/** A ledger's balances for a period, without its transactions. */
export interface LedgerBalance {
  ledger: string;
  from: string;
  to: string;
  opening: Amount;
  closing: Amount;
}

export interface VoucherSearch {
  from: string;
  to: string;
  voucherType?: string;
  /** Ledger name, exact apart from capitals. */
  ledger?: string;
  minPaise?: Paise;
  maxPaise?: Paise;
  /** Looked for in narration, number, reference and ledger names. */
  text?: string;
  /** What `text` is compared with, for each value. By default the value as Tally holds it. */
  view?: (value: string) => string;
  /** Default 50. Reading stops once `offset + limit` matches are found. */
  limit?: number;
  offset?: number;
  /**
   * `newestFirst` reads and returns the latest entries first, so that a search Tally was too slow
   * to finish still holds the latest ones. Default `oldestFirst`.
   */
  order?: "oldestFirst" | "newestFirst";
  /** Read the whole period even after the page is full, so `total` covers all of it. */
  allMatches?: boolean;
}

/** How a long read is bounded. It stops between chunks, never in the middle of one. */
export interface ReadOptions {
  /** How long the whole operation may take. Default 45 seconds. */
  deadlineMs?: number;
  signal?: AbortSignal;
}

export type StoppedBy = "limit" | "deadline" | "aborted";

export interface Completeness {
  /** `false`: the entries and totals cover only `covered`, and must be shown as partial. */
  complete: boolean;
  /** The dates actually read; `null` if none were. */
  covered: { from: string; to: string } | null;
  stoppedBy?: StoppedBy;
}

export interface VoucherSearchResult extends Completeness {
  vouchers: VoucherSummary[];
  /** Matches before `limit`. */
  total: number;
  totalPaise: Paise;
}

export interface StatementEntry {
  tallyId: string;
  date: string;
  voucherTypeName: string;
  voucherNumber: string;
  /** The other ledgers in the voucher. */
  against: string[];
  narration: string;
  side: Side;
  amountPaise: Paise;
  balance: Amount;
}

export interface LedgerStatement extends Completeness {
  ledger: string;
  from: string;
  to: string;
  opening: Amount;
  entries: StatementEntry[];
  totalDebitPaise: Paise;
  totalCreditPaise: Paise;
  /** At `covered.to` when the statement is partial. */
  closing: Amount;
  /** Whether Tally's own closing balance agrees; `null` when it cannot be checked. */
  matchesTally: boolean | null;
}

export type AgeBucket = "notDue" | "days1to30" | "days31to60" | "days61to90" | "over90";

export interface OutstandingBill {
  party: string;
  name: string;
  billDate: string;
  dueDate: string;
  overdueDays: number;
  bucket: AgeBucket;
  /** A side opposite to the report's nature is an advance or a credit note. */
  side: Side;
  amountPaise: Paise;
}

export interface Outstanding {
  kind: "receivable" | "payable";
  asOf: string;
  bills: OutstandingBill[];
  /**
   * Net of the bills, counted positive on the report's side. Bills are chosen by the party's group,
   * so an advance is counted against it; Tally's own reports file it under the other one.
   */
  totalPaise: Paise;
  /** Bills on the report's own side: to be received, or to be paid. Positive. */
  ownSidePaise: Paise;
  /**
   * Advances and credits: bills on the other side. Positive.
   * `totalPaise` is `ownSidePaise - oppositeSidePaise`. Neither includes `unbilled`.
   */
  oppositeSidePaise: Paise;
  buckets: Record<AgeBucket, Paise>;
  /** Party balances that are not held against any bill, on the same sign rule. */
  unbilled: { party: string; amountPaise: Paise }[];
}

/** A successful write, read back from Tally. */
export interface WriteResult extends TallyResult {
  ok: true;
  tallyId: string;
  masterId: number;
  alterId: number;
  /** A create found the same request already posted, so nothing was sent. */
  alreadyPosted: boolean;
}

export interface VoucherWriteResult extends WriteResult {
  voucherNumber: string;
  saved: VoucherDetail;
}

export interface LedgerWriteResult extends WriteResult {
  name: string;
}

export interface StockLine {
  name: string;
  /** As Tally writes it, with the unit; empty when Tally gives none. */
  quantity: string;
  rate: string;
  valuePaise: Paise;
}

export interface StockItemInfo {
  name: string;
  aliases: string[];
  /** Stock group; empty for none. */
  group: string;
  /** Empty for none. */
  unit: string;
  tallyId: string;
  masterId: number;
  alterId: number;
  /** As Tally writes them, with the unit; empty when Tally gives none. */
  closingQuantity: string;
  closingRate: string;
  closingValuePaise: Paise;
}

export interface StockItemDetail extends StockItemInfo {
  item: StockItem;
  /**
   * Whether the GST rate in force has a Cess row with a valuation type. Without one Tally marks the
   * invoice GST-uncertain for good, so warn before posting. Absent: it has no GST rate of its own.
   */
  cessValuationSet?: boolean;
  /** Fields Tally holds a value for that `item` leaves out, in plain words. */
  unsupported: string[];
}

export interface StockItemWriteResult extends WriteResult {
  name: string;
}

export interface StockGroupInfo {
  name: string;
  /** Empty for a primary group. */
  parent: string;
  tallyId: string;
}

export interface UnitInfo {
  name: string;
  formalName: string;
  /** Two units together, such as a box of ten. Not accepted on an entry here. */
  compound: boolean;
  decimalPlaces: number;
  /**
   * GST's code for the unit, such as "NOS-NUMBERS"; empty for none. Stock lines in a unit without
   * one make the invoice GST-uncertain.
   */
  uqc: string;
}

/**
 * What the company has turned on, and its GST registration.
 *
 * Whether an invoice is ready for returns depends on its masters: see `cessValuationSet` and `uqc`.
 */
export interface CompanyTaxInfo {
  gst: boolean;
  /** Empty when Tally holds none. */
  state: string;
  gstin: string;
  registrationType?: RegistrationType;
  inventory: boolean;
  /** Accounts integrated with inventory. */
  integrated: boolean;
  batches: boolean;
  godowns: boolean;
  billWise: boolean;
}

/** The GST details of one ledger, for checking the tax on an invoice. */
export interface LedgerTaxInfo {
  ledger: string;
  /** Set for a GST duty ledger. */
  dutyHead?: DutyHead;
  taxability?: Taxability;
  /** Total percent, from a sales or purchase ledger. */
  gstRate?: string;
  /**
   * Whether the GST rate in force has a Cess row with a valuation type. Without one Tally marks the
   * invoice GST-uncertain for good, so warn before posting. Absent: it has no GST rate of its own.
   */
  cessValuationSet?: boolean;
  hsn?: string;
  /** Of a party. */
  state?: string;
  gstin?: string;
  registrationType?: RegistrationType;
}

export interface StockSummary {
  from: string;
  to: string;
  /** Closing stock, one line per stock group or item at the top level. */
  lines: StockLine[];
  totalPaise: Paise;
}
