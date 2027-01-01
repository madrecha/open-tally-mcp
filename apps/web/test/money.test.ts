import { describe, expect, test } from "bun:test";

import { toLedgerForm, toLedgerInput } from "../src/lib/ledgerForm.ts";
import {
  amountError,
  amountPaise,
  totals,
  toVoucherForm,
  toVoucherInput,
} from "../src/lib/voucherForm.ts";
import { demoDrafts } from "../mock/data.ts";

function form(id = "d1") {
  const draft = demoDrafts().find((item) => item.id === id);
  if (draft?.target !== "voucher" || !draft.after) throw new Error("no voucher");
  return { form: toVoucherForm(draft.after), voucher: draft.after };
}

describe("money entry", () => {
  test("adds in whole paise", () => {
    const { form: entry } = form();
    const [first, second] = entry.lines;
    first!.debit = "0.10";
    second!.credit = "0.30";
    entry.lines.push({ ...first!, key: 99, debit: "0.20" });
    expect(totals(entry)).toEqual({
      debitPaise: 30,
      creditPaise: 30,
      differencePaise: 0,
      short: null,
    });
  });

  test("shows the difference and the short side", () => {
    const { form: entry } = form();
    entry.lines[0]!.debit = "1,000";
    expect(totals(entry)).toMatchObject({ differencePaise: 1145050, short: "debit" });
  });

  test("explains a bad amount and ignores it in totals", () => {
    expect(amountPaise("12.345")).toBeNull();
    expect(amountPaise("-5")).toBeNull();
    expect(amountPaise("")).toBeNull();
    expect(amountPaise("1,23,456.50")).toBe(12345650);
    expect(amountError("12.345")).toContain("2 decimal places");
    expect(amountError("0")).toContain("more than zero");
    expect(amountError("")).toBeNull();
  });

  test("an untouched form gives back the same voucher, with bank and bills", () => {
    for (const id of ["d1", "d4"]) {
      const { form: entry, voucher } = form(id);
      const result = toVoucherInput(entry);
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      expect(toVoucherForm(voucher).lines.length).toBe(result.input.lines.length);
      expect(JSON.stringify(result.input)).toContain(id === "d1" ? "NEFT0001" : "INV-104");
    }
  });

  test("lists what to fix, in words", () => {
    const { form: entry } = form();
    entry.date = "";
    entry.lines[0]!.ledger = " ";
    entry.lines[1]!.credit = "";
    const result = toVoucherInput(entry);
    expect(result).toEqual({
      ok: false,
      errors: [
        "Choose the date.",
        "Line 1: enter the ledger name.",
        "Line 2: enter either a debit or a credit amount.",
      ],
    });
  });

  test("refuses an unbalanced entry and bills that do not add up", () => {
    const { form: entry } = form();
    entry.lines[0]!.debit = "1";
    const unbalanced = toVoucherInput(entry);
    expect(unbalanced.ok ? "" : unbalanced.errors[0]).toContain("differ by");

    const bills = form("d4").form;
    bills.lines[1]!.bills[0]!.amount = "1";
    const wrong = toVoucherInput(bills);
    expect(wrong.ok ? "" : wrong.errors[0]).toContain("add up to");
  });

  test("ledger form keeps the values and checks them", () => {
    const draft = demoDrafts().find((item) => item.id === "d5");
    if (draft?.target !== "ledger" || !draft.after) throw new Error("no ledger");
    const entry = toLedgerForm(draft.after);
    expect(toLedgerInput(entry)).toMatchObject({ ok: true, input: { creditDays: 30 } });
    const held = { ...draft.after, email: "a@example.com" };
    const edited = toLedgerForm(held);
    edited.email = " ";
    edited.mobile = "+91 90000 00002";
    const result = toLedgerInput(edited, held);
    expect(result).toMatchObject({ ok: true, input: { email: "", mobile: "+91 90000 00002" } });
    expect(result.ok && "fax" in result.input).toBe(false);
    entry.gstin = "123";
    expect(toLedgerInput(entry).ok).toBe(false);
  });
});
