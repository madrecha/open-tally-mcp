/** Made-up books for development and tests. No real business or person. */
import {
  type Draft,
  DraftSchema,
  type LogEntry,
  LogEntrySchema,
  type Note,
  NoteSchema,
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
