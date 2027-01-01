/**
 * Lines holding details this package cannot express. They can only be sent back to Tally as it
 * wrote them, so an alter must leave them as they are.
 */
import {
  quoted,
  VoucherItemSchema,
  VoucherLineSchema,
  type Voucher,
  type VoucherItem,
} from "@otm/shared";

import type { LockedLine, VoucherDetail } from "./types.ts";

const loose = (name: string): string => name.trim().toLowerCase();

export interface LineMatch {
  /** For each line of the new voucher that can be sent back as it was: its old place. */
  kept: Map<number, number>;
  /** Locked lines that cannot be: an alter with any of these is refused. */
  problems: (LockedLine & { problem: "changed" | "date" | "party" })[];
}

export function matchLines(current: VoucherDetail, next: Voucher): LineMatch {
  const sameDate = current.date === next.date;
  const kept = new Map<number, number>();
  const problems: LineMatch["problems"] = [];
  current.lines.forEach((line, at) => {
    // Compared in the shared form, which trims text.
    const parsed = VoucherLineSchema.safeParse(line);
    const old = parsed.success ? parsed.data : line;
    const match = next.lines.findIndex(
      (l, i) =>
        !kept.has(i) &&
        loose(l.ledger) === loose(old.ledger) &&
        Bun.deepEquals({ ...l, ledger: old.ledger }, old, true),
    );
    // Bank and bill details carry dates of their own, which must be rebuilt when the entry moves.
    const movable = sameDate || (!line.bank && !line.bills);
    const locked = current.lockedLines.find((l) => l.line === at);
    const needed = locked?.needsLedger;
    const stays = !needed || next.lines.some((l) => loose(l.ledger) === loose(needed));
    if (match >= 0 && movable && stays) {
      kept.set(match, at);
      return;
    }
    if (!locked) return;
    const problem = match < 0 ? "changed" : movable ? "party" : "date";
    problems.push({ ...locked, problem });
  });
  return { kept, problems };
}

/** The message for the first line that stops an alter. */
export function lockedMessage(problem: LineMatch["problems"][number]): string {
  const what = `The ${quoted(problem.ledger)} line has ${problem.reasons.join(", ")}`;
  if (problem.problem === "party") {
    return (
      `${what} and names ${quoted(problem.needsLedger ?? "")} as its party, so that ledger must ` +
      "stay on the entry. Keep it, or make this change in Tally."
    );
  }
  return problem.problem === "date"
    ? `${what} together with bank or bill details, so the date cannot be changed here. ` +
        "Keep the date, or move the entry in Tally."
    : `${what}, which would be lost. Leave that line as it is (ledger, side, amount, bank and ` +
        "bill details), or make this change in Tally.";
}

/** A stock line in one writing, so that equal lines are equal. */
function plainItem(item: VoucherItem): VoucherItem {
  const parsed = VoucherItemSchema.safeParse(item);
  const { description, discountPercent, ...rest } = parsed.success ? parsed.data : item;
  return {
    ...rest,
    item: loose(rest.item),
    unit: loose(rest.unit),
    ledger: loose(rest.ledger),
    ...(description ? { description } : {}),
    ...(discountPercent && discountPercent !== "0" ? { discountPercent } : {}),
  };
}

/**
 * For each stock line of `next` that is unchanged: its place in `before`. Those are sent back to
 * Tally as it wrote them, and need no new checks.
 */
export function matchItems(
  before: readonly VoucherItem[],
  next: readonly VoucherItem[],
): Map<number, number> {
  const kept = new Map<number, number>();
  const old = before.map(plainItem);
  const used = new Set<number>();
  next.map(plainItem).forEach((item, to) => {
    const from = old.findIndex((o, i) => !used.has(i) && Bun.deepEquals(item, o, true));
    if (from < 0) return;
    used.add(from);
    kept.set(to, from);
  });
  return kept;
}
