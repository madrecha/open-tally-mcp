import { describe, expect, test } from "bun:test";
import type { Ledger, Voucher } from "@otm/shared";

import { diffMaster, diffVoucher } from "../src/lib/diff.ts";

const base: Voucher = {
  type: "journal",
  date: "2027-01-01",
  narration: "Fuel",
  lines: [
    { ledger: "A", side: "debit", amountPaise: 100 },
    { ledger: "B", side: "credit", amountPaise: 100 },
  ],
};

describe("marking differences", () => {
  test("an identical entry has no marks, whatever the line order", () => {
    const result = diffVoucher(base, { ...base, lines: [...base.lines].reverse() });
    expect(result.header).toEqual([]);
    expect(result.after.map((line) => line.mark)).toEqual(["same", "same"]);
  });

  test("marks header fields and amounts", () => {
    const result = diffVoucher(base, {
      ...base,
      narration: "Petrol",
      lines: base.lines.map((line) => ({ ...line, amountPaise: 250 })),
    });
    expect(result.header).toEqual(["narration"]);
    expect(result.before[0]).toEqual({ mark: "changed", fields: ["amount"] });
  });

  test("a replaced ledger is a change, and extra lines are added or removed", () => {
    const after: Voucher = {
      ...base,
      lines: [
        { ledger: "C", side: "debit", amountPaise: 100 },
        { ledger: "B", side: "credit", amountPaise: 60 },
        { ledger: "D", side: "credit", amountPaise: 40 },
      ],
    };
    const result = diffVoucher(base, after);
    expect(result.after.map((line) => line.mark)).toEqual(["changed", "changed", "added"]);
    expect(result.after[0]?.fields).toEqual(["ledger"]);
    expect(diffVoucher(after, base).before.map((line) => line.mark)).toContain("removed");
  });

  test("notices bank and bill changes", () => {
    const after: Voucher = {
      ...base,
      lines: [
        base.lines[0]!,
        { ...base.lines[1]!, bank: { transactionType: "upi", instrumentNumber: "1" } },
      ],
    };
    expect(diffVoucher(base, after).after[1]?.fields).toEqual(["bank"]);
  });

  test("ledger fields, including ones that were cleared", () => {
    const before: Ledger = { name: "X", group: "G", state: "Goa" };
    expect(diffMaster(before, { name: "X", group: "H" }).sort()).toEqual(["group", "state"]);
  });
});
