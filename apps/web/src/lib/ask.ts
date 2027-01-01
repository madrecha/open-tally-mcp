/**
 * Ready questions, and a fill-in form for the common ones. Plain text for the user to copy into
 * their AI app: nothing here is sent anywhere. Keep them to what `skills/open-tally` can do.
 */

export interface Example {
  text: string;
  /** Adds an entry, which Tally only gets as the mode allows. */
  entry?: true;
}

export const EXAMPLES: readonly { title: string; examples: readonly Example[] }[] = [
  {
    title: "Reports",
    examples: [
      { text: "Show me the trial balance for this month." },
      { text: "Show the profit and loss for this financial year." },
      { text: "Show the balance sheet as on 31 March 2026." },
      { text: "Show the stock summary for this financial year." },
    ],
  },
  {
    title: "Money to receive and to pay",
    examples: [
      { text: "Who owes us money, and how many days overdue is each bill?" },
      { text: "What do we have to pay our suppliers, and how old are the bills?" },
      { text: "Show what Asha Stores owes us, bill by bill." },
    ],
  },
  {
    title: "Finding things",
    examples: [
      { text: "What is the balance of Cash today?" },
      { text: "Show the ledger statement of HDFC Bank for April 2026." },
      { text: "Show the last 5 payments." },
      { text: "Find the entries that mention “rent” in the last quarter." },
      { text: "Is there a ledger for office tea?" },
      { text: "What GST rate and HSN does the stock item Widget have?" },
    ],
  },
  {
    title: "Entries",
    examples: [
      { text: "Pay 1,500 for April rent in cash, dated 1 April 2026.", entry: true },
      { text: "We received 12,000 from Asha Stores in HDFC Bank on 2 April 2026.", entry: true },
      { text: "We deposited 20,000 cash into HDFC Bank on 1 April 2026.", entry: true },
      {
        text: "Pass a journal dated 31 March 2026: debit Depreciation and credit Furniture, 5,000.",
        entry: true,
      },
    ],
  },
  {
    title: "GST invoices and stock items",
    examples: [
      {
        text:
          "Make a sales invoice to Asha Stores dated 1 April 2026: 10 Nos of Widget at 200 each, " +
          "CGST 180 and SGST 180.",
        entry: true,
      },
      {
        text:
          "Enter the purchase invoice SP-118 of 2 April 2026 from Gupta Traders: 5 Nos of Widget " +
          "at 150 each, IGST 135.",
        entry: true,
      },
      {
        text:
          "Asha Stores returned 2 Nos of Widget from invoice 41. Make a credit note at 200 each " +
          "with CGST 36 and SGST 36.",
        entry: true,
      },
      { text: "Add the stock item Widget in Nos, HSN 8471, GST 18%.", entry: true },
    ],
  },
  {
    title: "Teaching it how your books are kept",
    examples: [
      { text: "Remember for this company: petrol is booked to Vehicle Expenses." },
      { text: "What notes do you have about how this company keeps its books?" },
    ],
  },
];

export type FieldKind = "company" | "ledger" | "period" | "date" | "amount" | "text";

export interface Field {
  key: string;
  label: string;
  kind: FieldKind;
  placeholder?: string;
  optional?: true;
}

export type Values = Partial<Record<string, string>>;

export interface Task {
  id: string;
  title: string;
  entry?: true;
  fields: readonly Field[];
  /** The request, from values already trimmed. A value left out is an empty string. */
  write(value: (key: string) => string): string;
}

const COMPANY: Field = {
  key: "company",
  label: "Company (only if more than one is open)",
  kind: "company",
  optional: true,
};
const PERIOD: Field = {
  key: "period",
  label: "Period",
  kind: "period",
  placeholder: "this financial year",
  optional: true,
};
const DATE: Field = { key: "date", label: "Date", kind: "date", placeholder: "1 April 2026" };
const AMOUNT: Field = { key: "amount", label: "Amount in rupees", kind: "amount" };
const NARRATION: Field = {
  key: "narration",
  label: "Narration",
  kind: "text",
  placeholder: "April rent",
  optional: true,
};
const ledger = (key: string, label: string): Field => ({ key, label, kind: "ledger" });
const GOODS: Field = {
  key: "goods",
  label: "Items or service, with quantity and rate",
  kind: "text",
  placeholder: "10 Nos of Widget at 200 each",
};
// The app does not work out tax, so the request carries the amounts.
const TAX: Field = {
  key: "tax",
  label: "GST amounts",
  kind: "text",
  placeholder: "CGST 180 and SGST 180",
  optional: true,
};
const taxed = (tax: string): string => (tax ? ` GST: ${tax}.` : "");

const over = (period: string): string => ` for ${period || "this financial year"}`;
const noted = (narration: string): string => (narration ? ` Narration: ${narration}.` : "");

const report = (id: string, title: string, name: string): Task => ({
  id,
  title,
  fields: [PERIOD, COMPANY],
  write: (v) => `Show the ${name}${over(v("period"))}.`,
});

export const TASKS: readonly Task[] = [
  report("profit-and-loss", "Show profit and loss", "profit and loss"),
  report("trial-balance", "Show the trial balance", "trial balance"),
  report("balance-sheet", "Show the balance sheet", "balance sheet"),
  {
    id: "party-outstanding",
    title: "Show outstanding of a party",
    fields: [ledger("party", "Party"), COMPANY],
    write: (v) =>
      `Show the outstanding bills of ${v("party")}, with how many days each one is overdue.`,
  },
  {
    id: "receivables",
    title: "Show all money to be received",
    fields: [COMPANY],
    write: () => "Who owes us money, and how many days overdue is each bill?",
  },
  {
    id: "payables",
    title: "Show all money to be paid",
    fields: [COMPANY],
    write: () => "What do we have to pay our suppliers, and how old are the bills?",
  },
  {
    id: "balance",
    title: "Find the balance of a ledger",
    fields: [
      ledger("ledger", "Ledger"),
      { ...DATE, label: "As on", placeholder: "today", optional: true },
      COMPANY,
    ],
    write: (v) => `What is the balance of ${v("ledger")} as on ${v("date") || "today"}?`,
  },
  {
    id: "statement",
    title: "Show a ledger statement",
    fields: [ledger("ledger", "Ledger"), PERIOD, COMPANY],
    write: (v) => `Show the ledger statement of ${v("ledger")}${over(v("period"))}.`,
  },
  {
    id: "find-entries",
    title: "Find entries",
    fields: [
      { key: "words", label: "Words to look for", kind: "text", placeholder: "rent" },
      PERIOD,
      COMPANY,
    ],
    write: (v) => `Find the entries that mention “${v("words")}”${over(v("period"))}.`,
  },
  {
    id: "payment",
    title: "Record a payment",
    entry: true,
    fields: [
      ledger("to", "Paid for, or to whom"),
      ledger("from", "Paid from (cash or bank)"),
      AMOUNT,
      DATE,
      NARRATION,
      COMPANY,
    ],
    write: (v) =>
      `Record a payment of ₹${v("amount")} on ${v("date")}: debit ${v("to")}, credit ` +
      `${v("from")}.${noted(v("narration"))}`,
  },
  {
    id: "receipt",
    title: "Record a receipt",
    entry: true,
    fields: [
      ledger("from", "Received from"),
      ledger("into", "Received in (cash or bank)"),
      AMOUNT,
      DATE,
      NARRATION,
      COMPANY,
    ],
    write: (v) =>
      `Record a receipt of ₹${v("amount")} on ${v("date")}: debit ${v("into")}, credit ` +
      `${v("from")}.${noted(v("narration"))}`,
  },
  {
    id: "contra",
    title: "Move money between cash and bank",
    entry: true,
    fields: [
      ledger("from", "From (cash or bank)"),
      ledger("into", "To (cash or bank)"),
      AMOUNT,
      DATE,
      NARRATION,
      COMPANY,
    ],
    write: (v) =>
      `Record a contra of ₹${v("amount")} on ${v("date")}: debit ${v("into")}, credit ` +
      `${v("from")}.${noted(v("narration"))}`,
  },
  {
    id: "sales",
    title: "Make a sales invoice",
    entry: true,
    fields: [ledger("party", "Customer"), DATE, GOODS, TAX, COMPANY],
    write: (v) =>
      `Make a sales invoice to ${v("party")} dated ${v("date")}: ${v("goods")}.${taxed(v("tax"))}`,
  },
  {
    id: "purchase",
    title: "Enter a purchase invoice",
    entry: true,
    fields: [
      ledger("party", "Supplier"),
      { key: "number", label: "Supplier invoice number", kind: "text", placeholder: "SP-118" },
      { ...DATE, label: "Invoice date" },
      GOODS,
      TAX,
      COMPANY,
    ],
    write: (v) =>
      `Enter the purchase invoice ${v("number")} of ${v("date")} from ${v("party")}: ` +
      `${v("goods")}.${taxed(v("tax"))}`,
  },
  {
    id: "journal",
    title: "Record a journal",
    entry: true,
    fields: [
      ledger("debit", "Debit"),
      ledger("credit", "Credit"),
      AMOUNT,
      DATE,
      NARRATION,
      COMPANY,
    ],
    write: (v) =>
      `Pass a journal of ₹${v("amount")} on ${v("date")}: debit ${v("debit")}, credit ` +
      `${v("credit")}.${noted(v("narration"))}`,
  },
];

/** The request for `task`, with a gap such as `[party]` for each blank still to be filled. */
export function build(task: Task, values: Values): { text: string; missing: string[] } {
  const missing: string[] = [];
  const clean = new Map<string, string>();
  for (const field of task.fields) {
    const value = (values[field.key] ?? "").replace(/\s+/g, " ").trim();
    if (value === "" && !field.optional) {
      missing.push(field.label);
      clean.set(field.key, `[${field.label.toLowerCase()}]`);
    } else clean.set(field.key, value);
  }
  const text = task.write((key) => clean.get(key) ?? "");
  const company = clean.get("company");
  return { text: company ? `In the company ${company}: ${text}` : text, missing };
}
