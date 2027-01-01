import { describe, expect, test } from "bun:test";

import { checkGst, type GstFacts } from "./gst.ts";
import { VoucherInputSchema } from "./voucher.ts";

const facts: GstFacts = {
  companyState: "Maharashtra",
  partyState: "Maharashtra",
  ledgers: {
    CGST: { dutyHead: "cgst" },
    SGST: { dutyHead: "sgst" },
    IGST: { dutyHead: "igst" },
    Sales: { taxability: "taxable", gstRate: "18" },
    "Goods Sales": {},
    Purchases: {},
  },
  items: {
    Widget: { taxability: "taxable", gstRate: "18" },
    Book: { taxability: "exempt" },
    Soap: { gstRate: "5" },
    Mystery: {},
  },
};

type Tax = Partial<Record<"CGST" | "SGST" | "IGST", string>>;

function sale(
  items: [string, string][],
  tax: Tax,
  extra: [string, string][] = [],
  ledger = "Goods Sales",
) {
  const value = [...items, ...extra].reduce((sum, [, amount]) => sum + Number(amount), 0);
  const total = value + Object.values(tax).reduce((sum, amount) => sum + Number(amount), 0);
  return VoucherInputSchema.parse({
    type: "sales",
    date: "2027-04-01",
    party: { ledger: "Asha" },
    lines: [
      { ledger: "Asha", debit: total.toFixed(2) },
      ...[...Object.entries(tax), ...extra].map(([ledger, credit]) => ({ ledger, credit })),
    ],
    items: items.map(([item, amount]) => ({
      item,
      quantity: 1,
      unit: "Nos",
      rate: amount,
      amount,
      ledger,
      side: "credit",
    })),
  });
}

const check = (voucher: ReturnType<typeof sale>, more: Partial<GstFacts> = {}) =>
  checkGst(voucher, { ...facts, ...more })
    .map((m) => {
      expect(m.level).toBe("warning");
      return m.message;
    })
    .join(" ");

const inState = { CGST: "9", SGST: "9" };

describe("GST check", () => {
  test("right amounts give no warning, with several rates and a round-off", () => {
    expect(check(sale([["Widget", "100"]], inState))).toBe("");
    const mixed = sale(
      [
        ["Widget", "100"],
        ["Soap", "200"],
        ["Book", "50"],
      ],
      { CGST: "14", SGST: "14" },
      [["Round Off", "0.40"]],
    );
    expect(check(mixed)).toBe("");
  });

  test("what makes Tally mark an entry GST-uncertain is said", () => {
    expect(check(sale([["Widget", "100"]], { CGST: "5", SGST: "5" }))).toContain("GST-uncertain");
    const right = sale([["Widget", "100"]], inState);
    expect(check({ ...right, voucherNumber: "1234567890123456" })).toBe("");
    expect(check({ ...right, voucherNumber: "12345678901234567" })).toContain("16 characters");
  });

  test("the GST rate of the sales ledger wins over that of the item", () => {
    const soap: [string, string][] = [["Soap", "100"]];
    expect(check(sale(soap, { CGST: "2.50", SGST: "2.50" }))).toBe("");
    expect(check(sale(soap, inState, [], "Sales"))).toBe("");
    expect(check(sale(soap, { CGST: "2.50", SGST: "2.50" }, [], "Sales"))).toContain("18.00");
  });

  test("the wrong tax for the states", () => {
    expect(check(sale([["Widget", "100"]], { IGST: "18" }))).toContain("within one state");
    const away = { partyState: "Gujarat" };
    expect(check(sale([["Widget", "100"]], inState), away)).toContain("between states");
    expect(check(sale([["Widget", "100"]], { IGST: "18" }), away)).toBe("");
    // The place of supply decides over the party's state.
    expect(
      check(sale([["Widget", "100"]], inState), { ...away, placeOfSupply: "maharashtra" }),
    ).toBe("");
  });

  test("unequal halves, a wrong total, missing tax and tax on exempt goods", () => {
    expect(check(sale([["Widget", "100"]], { CGST: "10", SGST: "8" }))).toContain("usually equal");
    expect(check(sale([["Widget", "100"]], { CGST: "14", SGST: "14" }))).toContain("give ₹18.00");
    expect(check(sale([["Widget", "100"]], { CGST: "9.50", SGST: "9.50" }))).toBe("");
    expect(check(sale([["Widget", "100"]], {}))).toContain("No GST is entered");
    expect(check(sale([["Book", "100"]], inState))).toContain("nothing here is taxable");
  });

  test("what is unknown is said, not passed", () => {
    expect(check(sale([["Mystery", "100"]], inState), { ledgers: {} })).toContain(
      "could not be checked",
    );
    // With no rate of its own an item takes its ledger's.
    expect(check(sale([["Mystery", "100"]], inState, [], "Sales"))).toBe("");
    expect(check(sale([["Widget", "100"]], inState, [["Freight", "40"]]))).toContain('"Freight"');
    const noState = { partyState: undefined };
    expect(check(sale([["Widget", "100"]], inState), noState)).toContain("state of the party");
    expect(check(sale([["Widget", "100"]], inState), { companyState: "" })).toContain(
      "state of the company",
    );
  });

  test("purchases look at the supplier", () => {
    const purchase = VoucherInputSchema.parse({
      type: "purchase",
      date: "2027-04-01",
      party: { ledger: "Ravi", state: "Gujarat" },
      lines: [
        { ledger: "Ravi", credit: "118" },
        { ledger: "Sales", debit: "100" },
        { ledger: "IGST", debit: "18" },
      ],
    });
    expect(check(purchase)).toBe("");
    expect(check(purchase, { partyRegistrationType: "unregistered" })).toContain("not registered");
  });

  test("only invoices are checked", () => {
    const journal = VoucherInputSchema.parse({
      type: "journal",
      date: "2027-04-01",
      lines: [
        { ledger: "IGST", debit: "1" },
        { ledger: "Cash", credit: "1" },
      ],
    });
    expect(checkGst(journal, facts)).toEqual([]);
  });
});
