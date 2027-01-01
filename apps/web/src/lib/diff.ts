/** Marks what differs between the entry in Tally now and the proposed one. */
import {
  ledgerPostings,
  type Posting,
  type Voucher,
  type VoucherItem,
  type VoucherLine,
} from "@otm/shared";

export type Mark = "same" | "changed" | "added" | "removed";

export type LineField = "ledger" | "amount" | "bank" | "bills";

export interface FieldMark<F extends string> {
  mark: Mark;
  fields: F[];
}
export type LineMark = FieldMark<LineField>;

export type ItemField =
  "item" | "quantity" | "unit" | "rate" | "discount" | "amount" | "ledger" | "description";
export type ItemMark = FieldMark<ItemField>;

const TEXT_FIELDS = [
  "type",
  "date",
  "voucherNumber",
  "reference",
  "referenceDate",
  "narration",
] as const;
const PARTY_FIELDS = ["gstin", "state", "registrationType", "placeOfSupply"] as const;
export type HeaderField = (typeof TEXT_FIELDS)[number] | "party" | (typeof PARTY_FIELDS)[number];

export interface VoucherDiff {
  header: HeaderField[];
  before: LineMark[];
  after: LineMark[];
  items: { before: ItemMark[]; after: ItemMark[] };
  /** For the ledgers of the item lines, added up as `ledgerPostings` lists them. */
  itemLedgers: { before: Mark[]; after: Mark[] };
}

/** Stable text for comparing small plain objects, whatever order their keys are in. */
function fingerprint(value: unknown): string {
  return JSON.stringify(value ?? null, (_key, item: unknown) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
}

function lineFields(before: VoucherLine, after: VoucherLine): LineField[] {
  const fields: LineField[] = [];
  if (before.ledger !== after.ledger) fields.push("ledger");
  if (before.side !== after.side || before.amountPaise !== after.amountPaise) fields.push("amount");
  if (fingerprint(before.bank) !== fingerprint(after.bank)) fields.push("bank");
  if (fingerprint(before.bills ?? []) !== fingerprint(after.bills ?? [])) fields.push("bills");
  return fields;
}

function itemFields(before: VoucherItem, after: VoucherItem): ItemField[] {
  const fields: ItemField[] = [];
  for (const key of ["item", "quantity", "unit", "rate", "ledger", "description"] as const) {
    if ((before[key] ?? "") !== (after[key] ?? "")) fields.push(key);
  }
  if ((before.discountPercent ?? "0") !== (after.discountPercent ?? "0")) fields.push("discount");
  if (before.side !== after.side || before.amountPaise !== after.amountPaise) fields.push("amount");
  return fields;
}

/** Pairs old with new lines, trying each test in turn, so that the closest pairs are made first. */
function pair<T, F extends string>(
  before: readonly T[],
  after: readonly T[],
  differences: (a: T, b: T) => F[],
  passes: ((a: T, b: T) => boolean)[],
): { before: FieldMark<F>[]; after: FieldMark<F>[] } {
  const beforeMarks: FieldMark<F>[] = before.map(() => ({ mark: "removed", fields: [] }));
  const afterMarks: FieldMark<F>[] = after.map(() => ({ mark: "added", fields: [] }));
  const used = new Set<number>();
  const paired = new Set<number>();
  for (const matches of passes) {
    after.forEach((line, index) => {
      if (paired.has(index)) return;
      const found = before.findIndex((old, i) => !used.has(i) && matches(old, line));
      const old = before[found];
      if (!old) return;
      used.add(found);
      paired.add(index);
      const fields = differences(old, line);
      const mark: Mark = fields.length === 0 ? "same" : "changed";
      beforeMarks[found] = { mark, fields };
      afterMarks[index] = { mark, fields };
    });
  }
  return { before: beforeMarks, after: afterMarks };
}

const itemPostings = (voucher: Voucher): Posting[] =>
  ledgerPostings({ lines: [], items: voucher.items });

function postingMarks(own: Posting[], other: Posting[], missing: Mark): Mark[] {
  return own.map((posting) => {
    const match = other.find((o) => o.ledger === posting.ledger && o.side === posting.side);
    if (!match) return missing;
    return match.amountPaise === posting.amountPaise ? "same" : "changed";
  });
}

export function diffVoucher(before: Voucher, after: Voucher): VoucherDiff {
  const lines = pair(before.lines, after.lines, lineFields, [
    (a, b) => lineFields(a, b).length === 0,
    (a, b) => a.ledger === b.ledger && a.side === b.side,
    (a, b) => a.ledger === b.ledger,
    // A line whose ledger was replaced: same side, same amount.
    (a, b) => a.side === b.side && a.amountPaise === b.amountPaise,
  ]);
  const items = pair(before.items ?? [], after.items ?? [], itemFields, [
    (a, b) => itemFields(a, b).length === 0,
    (a, b) => a.item === b.item && a.ledger === b.ledger,
    (a, b) => a.item === b.item,
    // A line whose item was replaced.
    (a, b) => a.quantity === b.quantity && a.amountPaise === b.amountPaise,
  ]);
  const old = itemPostings(before);
  const now = itemPostings(after);

  const header: HeaderField[] = TEXT_FIELDS.filter(
    (field) => (before[field] ?? "") !== (after[field] ?? ""),
  );
  if ((before.party?.ledger ?? "") !== (after.party?.ledger ?? "")) header.push("party");
  for (const field of PARTY_FIELDS) {
    if ((before.party?.[field] ?? "") !== (after.party?.[field] ?? "")) header.push(field);
  }
  return {
    header,
    before: lines.before,
    after: lines.after,
    items,
    itemLedgers: {
      before: postingMarks(old, now, "removed"),
      after: postingMarks(now, old, "added"),
    },
  };
}

/** The fields of a ledger or stock item that differ, including ones that were cleared. */
export function diffMaster<T extends object>(before: T, after: T): (keyof T)[] {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)] as (keyof T)[]);
  return [...keys].filter((key) => fingerprint(before[key]) !== fingerprint(after[key]));
}
