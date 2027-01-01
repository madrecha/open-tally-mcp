/** Made-up books for development and tests. No real business or person. */
import {
  type Draft,
  DraftSchema,
  type LogEntry,
  LogEntrySchema,
  type Note,
  NoteSchema,
  type StockItem,
  StockItemSchema,
  type Voucher,
  VoucherSchema,
} from "@otm/shared";

export const DEMO_COMPANY = "Sample Traders Private Limited";
export const OTHER_COMPANY = "Demo Stationery Mart";

const at = (minutes: number) => new Date(Date.UTC(2027, 0, 1, 4, minutes)).toISOString();

const payment: Voucher = VoucherSchema.parse({
  type: "payment",
  date: "2027-01-01",
  narration: "Electricity bill for December, shop premises",
  reference: "EB-DEC",
  lines: [
    { ledger: "Electricity Expenses", side: "debit", amountPaise: 1245050 },
    {
      ledger: "Example Bank Current A/c",
      side: "credit",
      amountPaise: 1245050,
      bank: { transactionType: "neft", instrumentNumber: "NEFT0001", instrumentDate: "2027-01-01" },
    },
  ],
});

const receipt: Voucher = VoucherSchema.parse({
  type: "receipt",
  date: "2027-01-02",
  narration: "Received against bill INV-104",
  lines: [
    { ledger: "Cash", side: "debit", amountPaise: 12500000 },
    {
      ledger: "Blue Kite Distributors",
      side: "credit",
      amountPaise: 12500000,
      bills: [{ type: "against", name: "INV-104", amountPaise: 12500000 }],
    },
  ],
});

const fuelBefore: Voucher = VoucherSchema.parse({
  type: "journal",
  date: "2027-01-01",
  voucherNumber: "17",
  narration: "Petrol for delivery van",
  lines: [
    { ledger: "Office Expenses", side: "debit", amountPaise: 320000 },
    { ledger: "Driver Advance", side: "credit", amountPaise: 320000 },
  ],
});
const fuelAfter: Voucher = VoucherSchema.parse({
  ...fuelBefore,
  narration: "Petrol for delivery van, receipt attached",
  lines: [
    { ledger: "Vehicle Expenses", side: "debit", amountPaise: 345000 },
    { ledger: "Driver Advance", side: "credit", amountPaise: 345000 },
  ],
});

const contra: Voucher = VoucherSchema.parse({
  type: "contra",
  date: "2027-01-02",
  narration: "Cash deposited into bank",
  lines: [
    { ledger: "Example Bank Current A/c", side: "debit", amountPaise: 5000000 },
    { ledger: "Cash", side: "credit", amountPaise: 5000000 },
  ],
});

/* GST invoices of every kind. The GSTINs are made up. */
const ASHA = {
  ledger: "Asha Stores",
  state: "Maharashtra",
  gstin: "27ABCDE1234F1Z5",
  registrationType: "regular",
  placeOfSupply: "Maharashtra",
};
const LOTUS = {
  ledger: "Lotus Wholesale",
  state: "Karnataka",
  gstin: "29ABCDE1234F1Z5",
  registrationType: "regular",
  placeOfSupply: "Karnataka",
};
const debit = (ledger: string, amountPaise: number) => ({ ledger, side: "debit", amountPaise });
const credit = (ledger: string, amountPaise: number) => ({ ledger, side: "credit", amountPaise });
const line = (
  item: string,
  quantity: string,
  rate: string,
  amountPaise: number,
  ledger: string,
  side: "debit" | "credit",
  more: { unit?: string; discountPercent?: string; description?: string } = {},
) => ({ item, unit: "Nos", quantity, rate, amountPaise, ledger, side, ...more });
const againstBill = (name: string, amountPaise: number) => [{ type: "against", name, amountPaise }];

/** Goods sold within the state, with a round-off. */
const sale: Voucher = VoucherSchema.parse({
  type: "sales",
  date: "2027-01-02",
  voucherNumber: "41",
  narration: "Counter sale, delivered by own van",
  party: ASHA,
  lines: [
    {
      ...debit("Asha Stores", 318600),
      bills: [{ type: "new", name: "41", dueDate: "2027-02-01", amountPaise: 318600 }],
    },
    credit("Output CGST", 24297),
    credit("Output SGST", 24297),
    credit("Round Off", 6),
  ],
  items: [
    line("Widget", "10", "200", 190000, "GST Sales", "credit", { discountPercent: "5" }),
    line("Gadget", "2.5", "320", 80000, "GST Sales", "credit", {
      unit: "Box",
      description: "Blue, with spare clips",
    }),
  ],
});
const saleAfter: Voucher = VoucherSchema.parse({
  ...sale,
  narration: "Counter sale, collected by the customer",
  party: { ...ASHA, placeOfSupply: "Goa" },
  lines: [
    {
      ...debit("Asha Stores", 377600),
      bills: [{ type: "new", name: "41", dueDate: "2027-02-01", amountPaise: 377600 }],
    },
    credit("Output IGST", 57600),
  ],
  items: [
    line("Widget", "12", "200", 228000, "GST Sales", "credit", { discountPercent: "5" }),
    line("Bracket", "4", "230", 92000, "GST Sales", "credit"),
  ],
});
/** A service bought from another state: no stock lines, and IGST that looks wrong. */
const purchase: Voucher = VoucherSchema.parse({
  type: "purchase",
  date: "2027-01-03",
  reference: "LW/557",
  referenceDate: "2026-12-29",
  narration: "Annual maintenance of billing machines",
  party: LOTUS,
  lines: [
    credit("Lotus Wholesale", 1150000),
    debit("Maintenance Charges", 1000000),
    debit("Input IGST", 150000),
  ],
});
const goodsPurchase: Voucher = VoucherSchema.parse({
  type: "purchase",
  date: "2027-01-03",
  reference: "SP-118",
  referenceDate: "2027-01-02",
  party: LOTUS,
  lines: [credit("Lotus Wholesale", 88500), debit("Input IGST", 13500)],
  items: [line("Widget", "5", "150", 75000, "GST Purchase", "debit")],
});
const creditNote: Voucher = VoucherSchema.parse({
  type: "credit_note",
  date: "2027-01-04",
  reference: "41",
  referenceDate: "2027-01-02",
  narration: "Two widgets returned, damaged",
  party: ASHA,
  lines: [
    { ...credit("Asha Stores", 44840), bills: againstBill("41", 44840) },
    debit("Output CGST", 3420),
    debit("Output SGST", 3420),
  ],
  items: [line("Widget", "2", "190", 38000, "GST Sales", "debit")],
});
const debitNote: Voucher = VoucherSchema.parse({
  type: "debit_note",
  date: "2027-01-04",
  reference: "SP-118",
  referenceDate: "2027-01-02",
  narration: "Returned one widget to the supplier",
  party: LOTUS,
  lines: [
    { ...debit("Lotus Wholesale", 17700), bills: againstBill("SP-118", 17700) },
    credit("Input IGST", 2700),
  ],
  items: [line("Widget", "1", "150", 15000, "GST Purchase", "credit")],
});
const widget: StockItem = StockItemSchema.parse({
  name: "Widget",
  group: "Hardware",
  unit: "Nos",
  supplyType: "goods",
  hsn: "84714190",
  taxability: "taxable",
  gstRate: "18",
  gstFrom: "2026-04-01",
  opening: { quantity: "25", rate: "150", valuePaise: 375000 },
});

const shared = {
  company: DEMO_COMPANY,
  revision: 1,
  originClient: "Claude Desktop",
  validationMessages: [],
  tallyResult: null,
  targetId: null,
};

export function demoDrafts(): Draft[] {
  return [
    {
      ...shared,
      id: "d1",
      target: "voucher",
      operation: "create",
      status: "draft",
      createdAt: at(1),
      updatedAt: at(1),
      before: null,
      after: payment,
    },
    {
      ...shared,
      id: "d2",
      target: "voucher",
      operation: "alter",
      targetId: "guid-17",
      status: "draft",
      createdAt: at(2),
      updatedAt: at(2),
      before: fuelBefore,
      after: fuelAfter,
    },
    {
      ...shared,
      id: "d3",
      target: "voucher",
      operation: "delete",
      targetId: "guid-22",
      status: "draft",
      originClient: "OpenCode",
      createdAt: at(3),
      updatedAt: at(3),
      before: contra,
      after: null,
    },
    {
      ...shared,
      id: "d4",
      target: "voucher",
      operation: "create",
      status: "draft",
      createdAt: at(4),
      updatedAt: at(4),
      validationMessages: [
        {
          level: "warning",
          field: "duplicate",
          message: "A receipt of this amount is already entered on this date.",
        },
      ],
      before: null,
      after: receipt,
    },
    {
      ...shared,
      id: "d5",
      target: "ledger",
      operation: "create",
      status: "draft",
      createdAt: at(5),
      updatedAt: at(5),
      before: null,
      after: {
        name: "Green Leaf Suppliers",
        group: "Sundry Creditors",
        state: "Maharashtra",
        country: "India",
        billWise: true,
        creditDays: 30,
      },
    },
    {
      ...shared,
      id: "d6",
      target: "voucher",
      operation: "create",
      status: "unknown",
      createdAt: at(0),
      updatedAt: at(6),
      tallyResult: { ok: false, message: "Tally stopped answering while saving." },
      before: null,
      after: contra,
    },
    {
      ...shared,
      id: "d7",
      target: "voucher",
      operation: "create",
      status: "failed",
      createdAt: at(0),
      updatedAt: at(1),
      tallyResult: { ok: false, message: "Tally has no ledger named “Electricty Expenses”." },
      before: null,
      after: payment,
    },
  ].map((draft) => DraftSchema.parse(draft));
}

/**
 * Waiting invoices and stock items, one of each kind. Not among `demoDrafts`, so that a test of
 * the waiting list is not about them.
 */
export function demoInvoiceDrafts(): Draft[] {
  const waiting = (
    id: string,
    after: unknown,
    more: Record<string, unknown> = {},
  ): Record<string, unknown> => ({
    ...shared,
    id,
    target: "voucher",
    operation: "create",
    status: "draft",
    createdAt: at(Number(id.slice(1))),
    updatedAt: at(Number(id.slice(1))),
    before: null,
    after,
    ...more,
  });
  const warning = (message: string) => ({ level: "warning", message });
  return [
    waiting("d8", sale),
    waiting("d9", saleAfter, { operation: "alter", targetId: "guid-41", before: sale }),
    waiting("d10", purchase, {
      validationMessages: [
        warning(
          "The GST entered is ₹1,500.00, but the rates in Tally give ₹1,800.00. Tally may then mark this entry GST-uncertain and leave it out of GST returns.",
        ),
      ],
    }),
    waiting("d11", goodsPurchase),
    waiting("d12", creditNote),
    waiting("d13", debitNote),
    waiting("d14", widget, { target: "stock_item" }),
    waiting(
      "d15",
      { ...widget, gstRate: "12", gstFrom: "2027-01-01" },
      {
        target: "stock_item",
        operation: "alter",
        targetId: "Widget",
        before: widget,
      },
    ),
  ].map((draft) => DraftSchema.parse(draft));
}

export function demoLog(): LogEntry[] {
  const entry = {
    company: DEMO_COMPANY,
    target: "voucher",
    originClient: "Claude Desktop",
    mode: "approval",
    approvedBy: "Web page",
    outcome: "posted",
    savedDifferently: false,
    draftId: null,
  };
  return [
    {
      ...entry,
      id: "l1",
      at: at(20),
      operation: "create",
      message: "Saved as Payment number 12.",
      before: null,
      after: payment,
    },
    {
      ...entry,
      id: "l2",
      at: at(15),
      operation: "alter",
      message: "Journal number 17 was changed.",
      before: fuelBefore,
      after: fuelAfter,
    },
    {
      ...entry,
      id: "l3",
      at: at(10),
      operation: "delete",
      mode: "direct",
      approvedBy: null,
      originClient: "OpenCode",
      message: "Contra was deleted.",
      before: contra,
      after: null,
    },
    {
      ...entry,
      id: "l4",
      at: at(5),
      operation: "create",
      outcome: "failed",
      message: "Tally has no ledger named “Electricty Expenses”.",
      before: null,
      after: payment,
    },
  ].map((item) => LogEntrySchema.parse(item));
}

export function demoNotes(): Note[] {
  return [
    {
      id: "n1",
      company: DEMO_COMPANY,
      text: "Petrol and diesel go to Vehicle Expenses.",
      status: "accepted",
      suggestedBy: null,
      createdAt: at(0),
      updatedAt: at(0),
    },
    {
      id: "n2",
      company: DEMO_COMPANY,
      text: "Rent is paid on the 1st from Example Bank Current A/c.",
      status: "pending",
      suggestedBy: "Claude Desktop",
      createdAt: at(1),
      updatedAt: at(1),
    },
  ].map((note) => NoteSchema.parse(note));
}
