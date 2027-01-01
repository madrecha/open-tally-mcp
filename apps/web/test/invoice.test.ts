import { describe, expect, test } from "bun:test";
import { type Draft, type Voucher, VoucherInputSchema } from "@otm/shared";

import { demoInvoiceDrafts } from "../mock/data.ts";
import { diffVoucher } from "../src/lib/diff.ts";
import { describeDraft, voucherAmount } from "../src/lib/format.ts";
import { lineLocks } from "../src/lib/locked.ts";
import { searchMasters } from "../src/lib/masters.ts";
import { toStockItemForm, toStockItemInput } from "../src/lib/stockItemForm.ts";
import {
  amountMismatch,
  blankItem,
  invoiceTotals,
  toVoucherForm,
  toVoucherInput,
  type VoucherForm,
  workOutAmount,
} from "../src/lib/voucherForm.ts";
import { useDraftsStore } from "../src/stores/drafts.ts";
import { freshApp } from "./setup.ts";

const drafts = demoInvoiceDrafts();
const draft = (id: string): Draft => drafts.find((item) => item.id === id)!;
function voucher(id: string): Voucher {
  const found = draft(id);
  if (found.target !== "voucher" || !found.after) throw new Error("not a voucher");
  return found.after;
}
const INVOICES = ["d8", "d10", "d11", "d12", "d13"];

function saved(form: VoucherForm): Voucher {
  const result = toVoucherInput(form);
  if (!result.ok) throw new Error(result.errors.join(" "));
  return VoucherInputSchema.parse(result.input);
}

describe("invoice form", () => {
  test("every kind of invoice comes back from the editor as it went in", () => {
    for (const id of INVOICES) expect(saved(toVoucherForm(voucher(id)))).toEqual(voucher(id));
  });

  test("the party's amount and its one bill follow the other lines", () => {
    const form = toVoucherForm(voucher("d12"));
    const item = form.items[0]!;
    item.quantity = "3";
    workOutAmount(item);
    expect(item.amount).toBe("570.00");
    const after = saved(form);
    const party = after.lines[0]!;
    // 570.00 and 68.40 of tax.
    expect(party).toMatchObject({ side: "credit", amountPaise: 63840 });
    expect(party.bills?.[0]?.amountPaise).toBe(63840);
    expect(after.items?.[0]?.side).toBe("debit");
  });

  test("the sides come from the type, and a minus sign takes away from the total", () => {
    const form = toVoucherForm(voucher("d8"));
    form.lines.find((line) => line.ledger === "Round Off")!.amount = "-0.94";
    const after = saved(form);
    expect(after.lines.map((line) => line.side)).toEqual(["debit", "credit", "credit", "debit"]);
    expect(voucherAmount(after)).toBe(318500);
    expect(invoiceTotals(form).totalPaise).toBe(318500);
    form.type = "purchase";
    expect(saved(form).lines.map((line) => line.side)).toEqual([
      "credit",
      "debit",
      "debit",
      "credit",
    ]);
  });

  test("a typed amount is kept, and said to disagree", () => {
    const item = { ...blankItem("GST Sales"), quantity: "3", rate: "33.333", amount: "90" };
    expect(amountMismatch(item)).toEqual({
      message: "Quantity × rate is ₹100.00, not ₹90.00.",
      amount: "100.00",
    });
    item.discountPercent = "10";
    expect(amountMismatch(item)).toBeNull();
    workOutAmount(item);
    expect(item.amount).toBe("90.00");
    // Nothing is worked out from a half typed number.
    item.rate = "33.";
    workOutAmount(item);
    expect(item.amount).toBe("90.00");
  });

  test("says what is missing", () => {
    const form = toVoucherForm(voucher("d8"));
    form.items.push(blankItem("GST Sales"));
    const result = toVoucherInput(form);
    expect(result.ok ? [] : result.errors).toContain("Item 3: enter the quantity.");
    expect(result.ok ? [] : result.errors).toContain("Item 3: enter the unit.");
  });

  test("a fixed line of an invoice is still found beside the party's", () => {
    const before = voucher("d8");
    const form = toVoucherForm(before);
    const locked = [{ ledger: "Output SGST", line: 2 }];
    expect(lineLocks(form.lines, before, locked).map((lock) => lock?.intact ?? null)).toEqual([
      null,
      true,
      null,
    ]);
  });
});

describe("showing invoices and stock items", () => {
  test("marks changed, added and removed items and party details", () => {
    const found = draft("d9");
    if (found.target !== "voucher" || !found.before || !found.after) throw new Error("no change");
    const diff = diffVoucher(found.before, found.after);
    expect(diff.header).toEqual(["narration", "placeOfSupply"]);
    expect(diff.items.after.map((item) => item.mark)).toEqual(["changed", "added"]);
    expect(diff.items.after[0]?.fields).toEqual(["quantity", "amount"]);
    expect(diff.items.before.map((item) => item.mark)).toEqual(["changed", "removed"]);
    expect(diff.itemLedgers.after).toEqual(["changed"]);
  });

  test("names the party, the items and the invoice total", () => {
    expect(describeDraft(draft("d8"))).toBe("2 Jan 2027 · ₹3,186.00 · Asha Stores: Widget, Gadget");
  });

  test("a stock item comes back from the editor as it went in", () => {
    const found = draft("d14");
    if (found.target !== "stock_item" || !found.after) throw new Error("not an item");
    const result = toStockItemInput(toStockItemForm(found.after));
    expect(result.ok && result.input).toMatchObject({ name: "Widget", gstRate: "18" });
  });

  test("invoices and stock items can be edited and saved", async () => {
    freshApp().state.drafts.push(...demoInvoiceDrafts());
    const store = useDraftsStore();
    await store.refresh();
    for (const id of ["d8", "d14"]) {
      store.startEdit(id);
      const edit = store.editing[id]!;
      if (edit.target === "voucher") edit.form.narration = "Corrected";
      else if (edit.target === "stock_item") edit.form.hsn = "8471";
      expect(await store.saveEdit(id)).toBe(true);
      expect(store.find(id)?.revision).toBe(2);
    }
  });

  test("the pickers read items, stock groups and units", async () => {
    freshApp();
    expect(await searchMasters("stock item", "Demo", "gad")).toEqual([
      { name: "Gadget", under: "Hardware", unit: "Box" },
    ]);
    expect((await searchMasters("unit", "Demo", "no"))?.[0]?.name).toBe("Nos");
    expect((await searchMasters("stock group", "Demo", ""))?.[0]?.name).toBe("Hardware");
  });
});
