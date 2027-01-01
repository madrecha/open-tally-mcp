import { describe, expect, test } from "bun:test";

import {
  DraftSchema,
  isInvoice,
  ledgerPostings,
  LogEntrySchema,
  StockItemInputSchema,
  StockItemSchema,
  VoucherInputSchema,
  VoucherSchema,
} from "./index.ts";

const item = {
  item: "Widget",
  quantity: "2",
  unit: "Nos",
  rate: "100.00",
  amount: "200",
  ledger: "Sales",
  side: "credit",
};
const invoice = {
  type: "sales",
  date: "2027-04-01",
  party: { ledger: "Asha" },
  lines: [{ ledger: "Asha", debit: "200" }],
  items: [item],
};

const issues = (input: unknown): string =>
  VoucherInputSchema.safeParse(input)
    .error?.issues.map((i) => i.message)
    .join(" ") ?? "";

describe("invoice", () => {
  test("items count in the balance, and one line is enough", () => {
    const voucher = VoucherInputSchema.parse(invoice);
    expect(voucher.items?.[0]).toMatchObject({ rate: "100", amountPaise: 20000 });
    expect(VoucherSchema.parse(voucher)).toEqual(voucher);
    expect(ledgerPostings(voucher)).toEqual([
      { ledger: "Asha", side: "debit", amountPaise: 20000 },
      { ledger: "Sales", side: "credit", amountPaise: 20000 },
    ]);
    const two = { ...invoice, lines: [{ ledger: "Asha", debit: "400" }], items: [item, item] };
    expect(ledgerPostings(VoucherInputSchema.parse(two))).toHaveLength(2);
    expect(issues({ ...invoice, items: [{ ...item, amount: "199" }] })).toContain("differ by");
    expect(issues({ ...invoice, items: [] })).toContain("Leave the stock lines out");
    expect(issues({ ...invoice, items: undefined })).toContain("at least two lines");
  });

  test("the party and the sides follow the type", () => {
    expect(isInvoice("credit_note")).toBe(true);
    expect(isInvoice("journal")).toBe(false);
    expect(issues({ ...invoice, party: undefined })).toContain("needs the party");
    expect(issues({ ...invoice, party: { ledger: "Ravi" } })).toContain("Add a line for the party");
    expect(issues({ ...invoice, type: "purchase" })).toContain('the party "Asha" is the credit');
    expect(issues({ ...invoice, items: [{ ...item, side: "debit" }] })).toContain(
      "the ledger of an item is the credit",
    );
  });

  test("other vouchers refuse the invoice fields", () => {
    const text = issues({ ...invoice, type: "journal", referenceDate: "2027-04-01" });
    for (const what of ["party details", "a reference date", "stock lines"]) {
      expect(text).toContain(`A journal voucher cannot have ${what}.`);
    }
  });
});

describe("stock item", () => {
  test("input and stored forms", () => {
    const parsed = StockItemInputSchema.parse({
      name: "Widget",
      unit: "Nos",
      gstRate: 18,
      opening: { quantity: "10", rate: "100.00", value: "1,000" },
    });
    expect(parsed.opening).toEqual({ quantity: "10", rate: "100", valuePaise: 100000 });
    expect(StockItemSchema.parse(parsed)).toEqual(parsed);
    expect(
      StockItemSchema.safeParse({ name: "A", taxability: "exempt", gstRate: "5" }).success,
    ).toBe(false);
    expect(StockItemSchema.safeParse({ name: "A", gstRate: "101" }).success).toBe(false);
  });

  test("drafts and the log hold them", () => {
    const common = {
      id: "d1",
      company: "Test Co",
      operation: "create",
      target: "stock_item",
      before: null,
      after: { name: "Widget", unit: "Nos" },
    };
    const draft = DraftSchema.parse({
      ...common,
      targetId: null,
      status: "draft",
      revision: 1,
      originClient: "test",
      createdAt: "2027-01-01T10:00:00Z",
      updatedAt: "2027-01-01T10:00:00Z",
      validationMessages: [],
      tallyResult: null,
    });
    expect(draft.after).toEqual(common.after);
    const entry = LogEntrySchema.parse({
      ...common,
      at: "2027-01-01T10:00:00Z",
      draftId: "d1",
      originClient: "test",
      mode: "approval",
      approvedBy: null,
      outcome: "posted",
      message: "",
      savedDifferently: false,
    });
    expect(entry.after).toEqual(common.after);
  });
});
