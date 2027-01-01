/**
 * Lines of an existing voucher that must be sent back as they are (they hold GST or similar
 * details that this app cannot rewrite).
 */
import type { LockedLedger, Voucher } from "@otm/shared";

import { type LineForm, partyLineAt, toLineForm } from "./voucherForm.ts";

export const LOCKED_REASON =
  "It holds details, such as GST rates, that would be lost. Change it in Tally if it is wrong.";

export interface Lock {
  reason: string;
  /** The line as Tally has it. */
  original: LineForm;
  /** False when the proposed line differs, so it has to be put back before saving. */
  intact: boolean;
}

const name = (ledger: string): string => ledger.trim().toLowerCase();

const same = (a: LineForm, b: LineForm): boolean =>
  JSON.stringify([name(a.ledger), a.debit, a.credit, a.amount, a.bank, a.bills]) ===
  JSON.stringify([name(b.ledger), b.debit, b.credit, b.amount, b.bank, b.bills]);

const take = <T>(list: T[], test: (item: T) => boolean): T | null => {
  const index = list.findIndex(test);
  return index < 0 ? null : list.splice(index, 1)[0]!;
};

/** For each line of the form, its lock or `null`. */
export function lineLocks(
  lines: readonly LineForm[],
  before: Voucher | null,
  locked: readonly LockedLedger[] | undefined,
): (Lock | null)[] {
  if (!before || !locked?.length) return lines.map(() => null);
  /** The old lines that must stay, and the others. A lock names its line, or else its ledger. */
  const fixed: { line: LineForm; reason: string }[] = [];
  const other: LineForm[] = [];
  // The party's line of an invoice is not among the lines of the form.
  const party = partyLineAt(before);
  before.lines.forEach((old, at) => {
    if (at === party) return;
    const line = toLineForm(old, before.type);
    const lock = locked.find((item) =>
      item.line === undefined ? name(item.ledger) === name(line.ledger) : item.line === at,
    );
    if (lock) fixed.push({ line, reason: lock.reason ?? LOCKED_REASON });
    else other.push(line);
  });
  // Exact matches are claimed first, so that two lines of one ledger are not crossed over.
  const exact = lines.map((line) => take(fixed, (old) => same(old.line, line)));
  // A line that is an unchanged free line is not mistaken for a changed fixed one.
  const untouched = lines.map(
    (line, i) => !exact[i] && take(other, (old) => same(old, line)) !== null,
  );
  return lines.map((line, i) => {
    const found =
      exact[i] ??
      (untouched[i] ? null : take(fixed, (old) => name(old.line.ledger) === name(line.ledger)));
    if (!found) return null;
    return { reason: found.reason, original: found.line, intact: !!exact[i] };
  });
}
