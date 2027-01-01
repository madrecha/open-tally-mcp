/** Looking in Tally to find out whether a change whose reply was lost arrived. */
import {
  LedgerSchema,
  ledgerPostings,
  StockItemSchema,
  VoucherSchema,
  type Ledger,
  type Voucher,
} from "@otm/shared";
import type { TallyClient } from "@otm/tally";

import type { StoredDraft } from "../store/drafts.ts";
import { GST_UNCERTAIN } from "./invoice.ts";
import { ledgerChanges, signature } from "./inspect.ts";
import { loose } from "./shared.ts";
import { stockChanges, stockMatches } from "./stock.ts";

/**
 * `absent`: Tally is as before, so the change can be sent again. `conflict`: Tally holds something
 * else, so nothing more may be sent.
 */
export type Finding =
  | {
      state: "applied";
      message: string;
      tallyId?: string;
      voucherNumber?: string;
      /** It is in Tally, but the user has to look at it there. */
      check?: boolean;
    }
  | { state: "absent" }
  | { state: "conflict"; message: string; tallyId?: string };

const CHANGED =
  "Tally holds something different: the entry was changed there in the meantime. Check it in Tally.";

export async function findInTally(client: TallyClient, stored: StoredDraft): Promise<Finding> {
  const { draft } = stored;
  // A missing company would look like a missing entry.
  await client.requireCompany(draft.company);
  switch (draft.target) {
    case "voucher":
      return findVoucher(client, stored);
    case "ledger":
      return findLedger(client, stored);
    case "stock_item":
      return findStockItem(client, stored);
  }
}

function voucherMatches(found: Voucher | null, wanted: Voucher): boolean {
  if (!found) return false;
  const key = (v: Voucher): string =>
    [
      v.date,
      v.narration ?? "",
      v.reference ?? "",
      signature(ledgerPostings(v)),
      // Not the rate: Tally keeps it to two decimals.
      (v.items ?? [])
        .map((i) => `${loose(i.item)} ${i.quantity} ${loose(i.unit)} ${i.amountPaise}`)
        .toSorted()
        .join("\n"),
    ].join("\n\n");
  return key(found) === key(wanted);
}

async function findVoucher(client: TallyClient, stored: StoredDraft): Promise<Finding> {
  const { draft, alterId, entryDate } = stored;
  if (draft.target !== "voucher") throw new Error("Not a voucher.");
  const after = draft.after === null ? null : VoucherSchema.parse(draft.after);

  if (draft.operation === "create") {
    if (!after) return { state: "absent" };
    const found = await client.getVoucher(draft.company, { requestId: draft.id, date: after.date });
    if (!found) return { state: "absent" };
    const exact = voucherMatches(found.voucher, after);
    return {
      state: "applied",
      check: !exact || found.gstUncertain === true,
      message:
        (exact
          ? "Posted to Tally."
          : "It is in Tally, but not exactly as asked. Check it in Tally.") +
        (found.gstUncertain ? ` ${GST_UNCERTAIN}` : ""),
      tallyId: found.tallyId,
      voucherNumber: found.voucherNumber,
    };
  }

  // Always with a date, which keeps the search small. An alter that arrived is at its new date.
  const date = after?.date ?? entryDate;
  const found = await client.getVoucher(draft.company, {
    tallyId: draft.targetId ?? "",
    ...(date === null ? {} : { date }),
  });
  if (draft.operation === "delete") {
    if (!found) return { state: "applied", message: "Deleted from Tally." };
    return found.alterId === alterId
      ? { state: "absent" }
      : { state: "conflict", message: CHANGED };
  }
  if (!found) {
    return { state: "conflict", message: "The entry is no longer in Tally. Check it in Tally." };
  }
  if (found.alterId === alterId) return { state: "absent" };
  if (after && voucherMatches(found.voucher, after)) {
    return {
      state: "applied",
      check: found.gstUncertain === true,
      message: found.gstUncertain ? `Changed in Tally. ${GST_UNCERTAIN}` : "Changed in Tally.",
      tallyId: found.tallyId,
      voucherNumber: found.voucherNumber,
    };
  }
  return { state: "conflict", message: CHANGED };
}

const registration = (value: unknown): unknown => (value === "consumer" ? "unregistered" : value);

const lines = (value: unknown): string =>
  String(value ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");

/** Whether every detail that was sent is now what Tally holds. */
function ledgerMatches(found: Ledger, sent: Ledger): boolean {
  const same = (key: string, value: unknown): boolean => {
    const actual: unknown = found[key as keyof Ledger];
    if (key === "name" || key === "group") return loose(String(actual)) === loose(String(value));
    // Compared as the Tally package compares: it keeps lines, not their outer spaces, and has
    // one kind for both "unregistered" and "consumer".
    if (key === "registrationType") return registration(actual) === registration(value);
    if (typeof value === "string") return lines(actual) === lines(value);
    // Tally leaves out a "no" and a zero.
    if (value === false) return actual === false || actual === undefined;
    return JSON.stringify(actual) === JSON.stringify(value);
  };
  return Object.entries(sent).every(([key, value]) => same(key, value));
}

async function findLedger(client: TallyClient, stored: StoredDraft): Promise<Finding> {
  const { draft, alterId, tallyKey } = stored;
  if (draft.target !== "ledger") throw new Error("Not a ledger.");

  if (draft.operation === "delete") {
    const found = await client.getLedger(draft.company, draft.targetId ?? "");
    if (!found || found.tallyId !== tallyKey) {
      return { state: "applied", message: "Ledger deleted from Tally." };
    }
    return found.alterId === alterId
      ? { state: "absent" }
      : { state: "conflict", message: CHANGED };
  }

  const after = LedgerSchema.parse(draft.after);
  const found = await client.getLedger(draft.company, after.name);
  if (draft.operation === "create") {
    if (!found || loose(found.name) !== loose(after.name)) return { state: "absent" };
    return ledgerMatches(found.ledger, after)
      ? { state: "applied", message: "Ledger created in Tally.", tallyId: found.tallyId }
      : {
          state: "conflict",
          message: "Tally has a ledger of this name with other details. Check it in Tally.",
          tallyId: found.tallyId,
        };
  }

  const before = LedgerSchema.parse(draft.before);
  if (found && found.tallyId === tallyKey) {
    if (found.alterId === alterId) return { state: "absent" };
    if (ledgerMatches(found.ledger, ledgerChanges(before, after))) {
      return { state: "applied", message: "Ledger changed in Tally.", tallyId: found.tallyId };
    }
    return { state: "conflict", message: CHANGED };
  }
  // Not there under the new name: a rename that did not happen leaves the old one.
  const old = await client.getLedger(draft.company, draft.targetId ?? "");
  if (old && old.tallyId === tallyKey && old.alterId === alterId) return { state: "absent" };
  return { state: "conflict", message: CHANGED };
}

async function findStockItem(client: TallyClient, stored: StoredDraft): Promise<Finding> {
  const { draft, alterId, tallyKey } = stored;
  if (draft.target !== "stock_item") throw new Error("Not a stock item.");
  const { company } = draft;

  if (draft.operation === "delete") {
    const found = await client.getStockItem(company, draft.targetId ?? "");
    if (!found || found.tallyId !== tallyKey) {
      return { state: "applied", message: "Stock item deleted from Tally." };
    }
    return found.alterId === alterId
      ? { state: "absent" }
      : { state: "conflict", message: CHANGED };
  }

  const after = StockItemSchema.parse(draft.after);
  const found = await client.getStockItem(company, after.name);
  if (draft.operation === "create") {
    if (!found || loose(found.name) !== loose(after.name)) return { state: "absent" };
    return stockMatches(found.item, after)
      ? { state: "applied", message: "Stock item created in Tally.", tallyId: found.tallyId }
      : {
          state: "conflict",
          message: "Tally has a stock item of this name with other details. Check it in Tally.",
          tallyId: found.tallyId,
        };
  }

  const before = StockItemSchema.parse(draft.before);
  if (found && found.tallyId === tallyKey) {
    if (found.alterId === alterId) return { state: "absent" };
    if (stockMatches(found.item, stockChanges(before, after))) {
      return { state: "applied", message: "Stock item changed in Tally.", tallyId: found.tallyId };
    }
    return { state: "conflict", message: CHANGED };
  }
  // Not there under the new name: a rename that did not happen leaves the old one.
  const old = await client.getStockItem(company, draft.targetId ?? "");
  if (old && old.tallyId === tallyKey && old.alterId === alterId) return { state: "absent" };
  return { state: "conflict", message: CHANGED };
}
