/**
 * The tools that change something. They only ask: the change service checks again, and keeps a
 * draft or posts according to the mode. Nothing here can approve a draft or change a setting.
 */
import {
  isInvoice,
  LedgerSchema,
  NOTE_MAX_LENGTH,
  oneLine,
  resolveMode,
  VoucherSchema,
  VoucherTypeSchema,
  StockItemSchema,
  type StockItem,
  type Draft,
  type Ledger,
  type ValidationMessage,
  type Voucher,
  type VoucherLine,
  type VoucherType,
  CONTACT_FIELDS,
  type ContactField,
} from "@otm/shared";
import { TallyError, type GroupInfo, type LedgerInfo } from "@otm/tally";

import { entryId, findCompany, findNamed, findVoucherById, nearNames, type Call } from "./call.ts";
import type { ChangeOutcome, ChangeRequest } from "../changes/types.ts";
import { ToolError } from "./errors.ts";
import { Args } from "./input.ts";
import { showDate } from "./period.ts";
import { amount, entryName, redactMessage, rupees } from "./text.ts";
import { buildInvoice, INVOICE_CHOICES, itemText, partyText, readInvoiceInput } from "./invoice.ts";
import { BILL_TYPES, billFor, keptBills, readLine, STOPPED, written } from "./lines.ts";
import { choiceField, companyField, readOnly, textField, type Tool } from "./tool.ts";

const VOUCHER_TYPES: Record<VoucherType, readonly string[]> = {
  ...INVOICE_CHOICES,
  journal: ["journalvoucher"],
  payment: ["paymentvoucher"],
  receipt: ["receiptvoucher"],
  contra: ["contravoucher"],
};
const METHODS = {
  cheque: ["check", "chq"],
  neft: [],
  rtgs: [],
  imps: [],
  upi: ["gpay", "phonepe", "paytm"],
  card: ["debitcard", "creditcard"],
  other: ["others", "efundtransfer", "banktransfer"],
};
const BANK_GROUPS = ["Bank Accounts", "Bank OD A/c", "Bank OCC A/c"];
const CASH_GROUPS = ["Cash-in-Hand", ...BANK_GROUPS];
const PARTY_GROUPS = ["Sundry Debtors", "Sundry Creditors"];

const write = { readOnlyHint: false, openWorldHint: false };

async function writableCompany(call: Call, name: string | undefined): Promise<string> {
  const company = (await findCompany(call, name)).name;
  if (resolveMode(call.ctx.settings(), company) === "read_only") {
    throw new ToolError(
      `Nothing was changed: ${call.shown.text(company)} is in Read Only mode. Only the user can ` +
        "allow changes, on the Settings page of Open Tally MCP.",
    );
  }
  return company;
}

const messages = (call: Call, list: readonly ValidationMessage[], level: string): string[] =>
  list
    .filter((m) => m.level === level)
    .map((m) => `- ${call.shown.hide ? redactMessage(m.message) : m.message}`);

/**
 * What is true in Tally, by operation. "Not in Tally" would be wrong for a change or a deletion:
 * the entry itself is there.
 */
function wording({ operation, target }: Pick<Draft, "operation" | "target">) {
  const what = target === "voucher" ? "entry" : target === "ledger" ? "ledger" : "stock item";
  return {
    create: {
      pending: `The ${what} is NOT in Tally yet.`,
      notDone: `The ${what} was not added to Tally.`,
      done: `The ${what} is ADDED to Tally.`,
      unknown: `whether the ${what} was added to Tally`,
    },
    alter: {
      pending: `The ${what} is NOT CHANGED yet.`,
      notDone: `The ${what} in Tally was not changed.`,
      done: `The ${what} is CHANGED in Tally.`,
      unknown: `whether the ${what} was changed in Tally`,
    },
    delete: {
      pending: `The ${what} is NOT DELETED yet.`,
      notDone: `The ${what} was not deleted; it is still in Tally.`,
      done: `The ${what} is DELETED from Tally.`,
      unknown: `whether the ${what} was deleted from Tally`,
    },
  }[operation];
}

/** For a change whose reply was lost. It is never for the AI to send again. */
function unsure(draft: Draft): string {
  const words = wording(draft);
  return draft.tallyResult?.notInTally === true
    ? `Tally was searched and the change is not there. ${words.notDone} The user can finish it ` +
        "on the web page. Do NOT send it again."
    : `UNKNOWN ${words.unknown}. Do NOT send it again. Check with search_vouchers or ` +
        "find_master, and tell the user.";
}

/** What the AI is told after asking for a change. It must never read as done when it is not. */
async function submit(
  call: Call,
  request: ChangeRequest,
  summarise: (draft: Draft) => string[],
): Promise<string> {
  const outcome: ChangeOutcome = await call.ctx.changes.submit(request, call.origin);
  if (outcome.status === "refused") {
    throw new ToolError(
      [
        `${STOPPED} Fix these and call again:`,
        ...messages(call, outcome.messages, "error"),
        ...messages(call, outcome.messages, "warning"),
      ].join("\n"),
    );
  }
  const warnings = messages(call, outcome.draft.validationMessages, "warning");
  const tail = [
    ...(warnings.length > 0 ? ["Warnings:", ...warnings] : []),
    ...summarise(outcome.draft),
  ];
  if (outcome.status === "draft") {
    return [
      `DRAFT SAVED. ${wording(outcome.draft).pending}`,
      `The user must approve it at: ${outcome.url}`,
      `Draft id: ${outcome.draft.id} (check later with get_draft).`,
      "Tell the user it is waiting for their approval. Do not send this change again.",
      ...tail,
    ].join("\n");
  }
  if (outcome.status === "posted") {
    const { voucherNumber, message } = outcome.result;
    return [
      `POSTED. ${wording(outcome.draft).done} ${call.shown.clean(message)}`,
      voucherNumber ? `Voucher number: ${call.shown.text(voucherNumber, 100)}` : "",
      `Record id: ${outcome.draft.id}`,
      ...tail,
    ]
      .filter(Boolean)
      .join("\n");
  }
  const reason = call.shown.hide ? redactMessage(outcome.message) : outcome.message;
  throw new ToolError(
    outcome.status === "failed"
      ? `FAILED. ${wording(outcome.draft).notDone} ${reason} (draft id ${outcome.draft.id})`
      : `${unsure(outcome.draft)} ${reason} (draft id ${outcome.draft.id})`,
  );
}

function voucherSummary(call: Call, voucher: Voucher, companyState?: string): string[] {
  const { shown } = call;
  return [
    `${voucher.type.replace("_", " ")} voucher dated ${showDate(voucher.date)}`,
    ...partyText(call, voucher, companyState),
    ...(voucher.referenceDate ? [`reference date: ${showDate(voucher.referenceDate)}`] : []),
    ...itemText(call, voucher.items),
    ...voucher.lines.flatMap((line) => [
      `- ${line.side} ${shown.text(line.ledger)}: ${rupees(line.amountPaise)}`,
      ...(line.bills ?? []).map(
        (b) => `    bill ${shown.text(b.name ?? "")} (${b.type}): ${rupees(b.amountPaise)}`,
      ),
    ]),
    ...(voucher.narration ? [`narration: ${shown.text(voucher.narration, 1000)}`] : []),
  ];
}

/** The company's GST state, to say whether a supply is within it; nothing if it cannot be read. */
async function companyState(call: Call, company: string): Promise<string | undefined> {
  if (!call.shown.hide) return undefined;
  try {
    return (await call.tally.companyTaxInfo(company)).state || undefined;
  } catch (failure) {
    if (!(failure instanceof TallyError)) throw failure;
    return undefined;
  }
}

interface Books {
  ledgers: LedgerInfo[];
  /** Whether the ledger's group is one of `roots` or lies under one. */
  under(ledger: string, roots: readonly string[]): boolean;
}

async function readBooks(call: Call, company: string): Promise<Books> {
  const ledgers = await call.tally.ledgers(company);
  const groups: GroupInfo[] = await call.tally.groups(company);
  const parents = new Map(groups.map((g) => [g.name, g.parent]));
  const groupOf = new Map(ledgers.map((l) => [l.name, l.group]));
  return {
    ledgers,
    under(ledger, roots) {
      let group = groupOf.get(ledger) ?? "";
      for (let depth = 0; group !== "" && depth < 50; depth++) {
        if (roots.includes(group)) return true;
        group = parents.get(group) ?? "";
      }
      return false;
    },
  };
}

/** Which way the money must go for each voucher type. Catches a swapped debit and credit. */
function checkDirection(books: Books, type: VoucherType, lines: VoucherLine[]): void {
  const money = (line: VoucherLine) => books.under(line.ledger, CASH_GROUPS);
  const refuse = (why: string): never => {
    throw new ToolError(`${STOPPED} ${why}`);
  };
  const swapped = " Did you swap debit and credit, or choose the wrong voucher type?";
  if (type === "payment" && !lines.some((l) => l.side === "credit" && money(l))) {
    refuse(
      "In a payment, money goes out of a cash or bank ledger, so that ledger must be the credit." +
        swapped,
    );
  }
  if (type === "receipt" && !lines.some((l) => l.side === "debit" && money(l))) {
    refuse(
      "In a receipt, money comes into a cash or bank ledger, so that ledger must be the debit." +
        swapped,
    );
  }
  if (type === "contra" && !lines.every(money)) {
    refuse(
      "A contra only moves money between cash and bank ledgers. Use a payment, receipt or journal.",
    );
  }
}

const saveVoucher: Tool = {
  name: "save_voucher",
  title: "Add or change an entry",
  description:
    "Add or change (by id) an entry. Money paid: credit cash or bank. Example: " +
    '{"type": "payment", "date": "1 Apr 2026", "debit_ledger": "Rent", "credit_ledger": "Cash", ' +
    '"amount": 1500}. Sales, purchase, credit note and debit note are invoices: give "party", ' +
    '"ledger" (sales or purchase), "items" (or "amount" before tax, without stock) and "taxes" ' +
    'with the amounts. Example: {"type": "sales", "date": "1 Apr 2026", "party": "Asha Stores", ' +
    '"ledger": "Sales", "items": [{"item": "Widget", "quantity": 2, "rate": 100, "amount": 200}], ' +
    '"taxes": [{"ledger": "CGST", "amount": 18}, {"ledger": "SGST", "amount": 18}]}. To change, ' +
    'give "id" and only the fields to change.',
  write: true,
  annotations: { ...write, destructiveHint: true, idempotentHint: false },
  properties: {
    id: textField("Only to change an existing entry."),
    type: choiceField([
      "payment",
      "receipt",
      "journal",
      "contra",
      "sales",
      "purchase",
      "credit_note",
      "debit_note",
    ]),
    date: textField('For example "2026-04-01" or "1 Apr 2026".'),
    debit_ledger: textField("Exact ledger name to debit."),
    credit_ledger: textField("Exact ledger name to credit."),
    amount: textField("Rupees. Two-ledger form, or an invoice without stock: value before tax."),
    party: textField("Invoice: customer or supplier ledger."),
    ledger: textField("Invoice: sales or purchase ledger."),
    items: {
      type: "array",
      description: "Invoice with stock. Replaces all items when changing an entry.",
      items: {
        type: "object",
        properties: {
          item: textField("Exact stock item name."),
          quantity: textField("Number only."),
          unit: textField("The item's unit if left out."),
          rate: textField("Per unit, before tax."),
          amount: textField("Quantity x rate less discount, before tax."),
          discount_percent: textField("If any."),
          ledger: textField("Only if this item has another sales or purchase ledger."),
          description: textField("If any."),
        },
        required: ["item", "quantity", "rate", "amount"],
      },
    },
    taxes: {
      type: "array",
      description:
        "Invoice: CGST and SGST (within the state) or IGST (outside), and round-off, as amounts.",
      items: {
        type: "object",
        properties: {
          ledger: textField("Tax or round-off ledger."),
          amount: textField("Rupees."),
          side: choiceField(["debit", "credit"], "Only for a round-off going the other way."),
        },
        required: ["ledger", "amount"],
      },
    },
    total: textField("Invoice total, only to check it."),
    place_of_supply: textField("State, only if not the party's."),
    reference_date: textField("Date of the supplier's or original invoice."),
    lines: {
      type: "array",
      description:
        "Only for more than two ledgers, instead of debit_ledger, credit_ledger and amount. " +
        "Replaces all lines when changing an entry.",
      items: {
        type: "object",
        properties: {
          ledger: textField("Exact ledger name."),
          debit: textField("Rupees, if debited."),
          credit: textField("Rupees, if credited."),
          bill: textField("Bill number, for a party."),
          bill_type: choiceField(["new", "against", "advance", "on_account"]),
        },
        required: ["ledger"],
      },
    },
    narration: textField("What the entry is for."),
    bill: textField(
      "Bill number of the party in this entry. Left out on a sale or purchase: a new bill under the invoice number.",
    ),
    bill_type: choiceField(["new", "against", "advance", "on_account"]),
    payment_method: choiceField(Object.keys(METHODS), "How the bank paid or received."),
    instrument_number: textField("Cheque or transaction number."),
    instrument_date: textField("Cheque date."),
    voucher_number: textField(
      "Only if the user gives one, or Tally does not number this type itself.",
    ),
    reference: textField("Purchase: supplier's invoice number. Note: original invoice number."),
    company: companyField,
  },
  required: [],
  async run(args, call) {
    const id = args.text("id");
    const type = args.choice("type", VOUCHER_TYPES);
    const date = args.date("date", call.today);
    const debitName = args.text("debit_ledger");
    const creditName = args.text("credit_ledger");
    const total = args.amount("amount");
    const inputs = args.list("lines")?.map(readLine);
    let narration = written(args, "narration");
    const number = written(args, "voucher_number");
    const reference = written(args, "reference");
    const method = args.choice("payment_method", METHODS);
    const instrumentNumber = written(args, "instrument_number");
    const instrumentDate = args.date("instrument_date", call.today);
    const billName = written(args, "bill");
    const billType = args.choice("bill_type", BILL_TYPES);
    const invoice = readInvoiceInput(args);
    const referenceDate = args.date("reference_date", call.today);
    const pair = debitName !== undefined || creditName !== undefined;
    const simple = pair || total !== undefined;

    if (inputs && pair) {
      throw new ToolError('Give either "lines", or "debit_ledger", "credit_ledger" and "amount".');
    }
    const invoiceFields = Object.entries(invoice).filter(([, value]) => value !== undefined);
    if (id === undefined && type !== undefined && isInvoice(type)) {
      const missing = [date === undefined && '"date"', invoice.party === undefined && '"party"'];
      const absent = missing.filter(Boolean);
      if (absent.length > 0) throw new ToolError(`A new invoice also needs ${absent.join(", ")}.`);
    } else if (id === undefined) {
      const missing = [
        type === undefined && '"type"',
        date === undefined && '"date"',
        !inputs && debitName === undefined && '"debit_ledger"',
        !inputs && creditName === undefined && '"credit_ledger"',
        !inputs && total === undefined && '"amount"',
      ].filter(Boolean);
      if (missing.length > 0) throw new ToolError(`A new entry also needs ${missing.join(", ")}.`);
    }

    const company = await writableCompany(call, args.text("company"));
    const current = id === undefined ? undefined : await findVoucherById(call, company, id);
    const before = current?.voucher;
    if (current && !before) {
      throw new ToolError(
        `This entry cannot be edited here without losing ${current.unsupported.join(", ")}. ` +
          "Ask the user to change it in Tally.",
      );
    }
    const kind = before?.type ?? type;
    if (kind !== undefined && !isInvoice(kind)) {
      if (invoiceFields.length > 0 || referenceDate !== undefined) {
        const names = [
          "party",
          "items",
          "ledger",
          "taxes",
          "total",
          "place_of_supply",
          "reference_date",
        ];
        throw new ToolError(
          `${names.join(", ")} are only for sales, purchase, credit and debit notes.`,
        );
      }
      if (inputs && total !== undefined) {
        throw new ToolError(
          'Give either "lines", or "debit_ledger", "credit_ledger" and "amount".',
        );
      }
    } else if (pair) {
      throw new ToolError(
        'An invoice takes "party", "ledger", "items" or "amount", and "taxes", not "debit_ledger" ' +
          'and "credit_ledger".',
      );
    }
    if (kind === undefined || (type !== undefined && type !== kind)) {
      throw new ToolError(
        `The type of an entry cannot be changed; this one is a ${kind}. Delete it and add a new one.`,
      );
    }

    // Narration is shown to the AI on one line. Sent back as it was shown, its lines are kept.
    if (before?.narration !== undefined && narration === oneLine(before.narration).trim()) {
      narration = before.narration;
    }

    const books = await readBooks(call, company);
    /** The ledger the AI means. */
    const exact = (name: string): string => findNamed(call, books.ledgers, name, "ledger").name;
    /** A name already taken from Tally, which need not be what the AI is shown. */
    const held = (name: string): string =>
      (
        books.ledgers.find((l) => l.name === name) ??
        books.ledgers.find((l) => l.name.trim().toLowerCase() === name.trim().toLowerCase())
      )?.name ?? name;
    const removedBills: string[] = [];
    let lines: VoucherLine[] = before?.lines ?? [];
    let items = before?.items;
    let party = before?.party;

    if (isInvoice(kind)) {
      const built = await buildInvoice(
        { call, company, ledgers: books.ledgers, exact, held },
        kind,
        { ...invoice, lines: inputs, amountPaise: total },
        before ?? undefined,
      );
      ({ lines, items, party } = built);
    } else if (inputs) {
      const unused = [...(before?.lines ?? [])];
      lines = inputs.map((input) => {
        const line: VoucherLine = {
          ledger: exact(input.ledger),
          side: input.side,
          amountPaise: input.amountPaise,
        };
        const at = unused.findIndex((o) => held(o.ledger) === line.ledger && o.side === line.side);
        const old = at < 0 ? undefined : unused.splice(at, 1)[0];
        if (old?.bank) line.bank = old.bank;
        const bills = input.bill
          ? [billFor(input.bill, line.amountPaise, kind)]
          : old && keptBills(line, old);
        if (bills) line.bills = bills;
        return line;
      });
      for (const old of unused) removedBills.push(...(old.bills ?? []).map((b) => b.name ?? ""));
    } else if (simple && !before) {
      lines = [
        { ledger: exact(debitName ?? ""), side: "debit", amountPaise: total ?? 0 },
        { ledger: exact(creditName ?? ""), side: "credit", amountPaise: total ?? 0 },
      ];
    } else if (simple) {
      const sides = lines.map((l) => l.side).toSorted();
      if (sides.join() !== "credit,debit") {
        throw new ToolError(
          'This entry has more than two lines. Give "lines" with all of them as they should be.',
        );
      }
      lines = lines.map((old) => {
        const name = old.side === "debit" ? debitName : creditName;
        const moved = name !== undefined && exact(name) !== held(old.ledger);
        const line: VoucherLine = {
          ...old,
          ledger: moved ? exact(name) : old.ledger,
          amountPaise: total ?? old.amountPaise,
        };
        delete line.bills;
        const bills = moved ? undefined : keptBills(line, old);
        if (bills) line.bills = bills;
        else if (moved) removedBills.push(...(old.bills ?? []).map((b) => b.name ?? ""));
        return line;
      });
    }

    if (billName !== undefined || billType !== undefined) {
      const parties = lines.filter((l) =>
        party === undefined
          ? books.under(held(l.ledger), PARTY_GROUPS)
          : held(l.ledger) === held(party.ledger),
      );
      const [partyLine, second] = parties;
      if (!partyLine || second) {
        throw new ToolError(
          '"bill" needs exactly one customer or supplier ledger in the entry. Otherwise put ' +
            '"bill" inside each of "lines".',
        );
      }
      partyLine.bills = [billFor({ name: billName, type: billType }, partyLine.amountPaise, kind)];
    }

    if (method !== undefined || instrumentNumber !== undefined || instrumentDate !== undefined) {
      const banks = lines.filter((l) => books.under(held(l.ledger), BANK_GROUPS));
      const bank = banks.find((l) => l.side === "credit") ?? banks[0];
      if (!bank) throw new ToolError("Payment details need a bank ledger in the entry.");
      const transactionType = method ?? bank.bank?.transactionType;
      if (transactionType === undefined) {
        throw new ToolError(`Give "payment_method": ${Object.keys(METHODS).join(", ")}.`);
      }
      bank.bank = {
        ...bank.bank,
        transactionType,
        ...(instrumentNumber === undefined ? {} : { instrumentNumber }),
        ...(instrumentDate === undefined ? {} : { instrumentDate }),
      };
    }

    if (!isInvoice(kind) && (inputs || simple)) {
      checkDirection(
        books,
        kind,
        lines.map((l) => ({ ...l, ledger: held(l.ledger) })),
      );
    }

    const parsed = VoucherSchema.safeParse({
      ...before,
      type: VoucherTypeSchema.parse(kind),
      date: date ?? before?.date,
      lines,
      ...(items === undefined ? {} : { items }),
      ...(party === undefined ? {} : { party }),
      ...(referenceDate === undefined ? {} : { referenceDate }),
      ...(narration === undefined ? {} : { narration }),
      ...(number === undefined ? {} : { voucherNumber: number }),
      ...(reference === undefined ? {} : { reference }),
    });
    if (!parsed.success) {
      throw new ToolError(`${STOPPED} ${parsed.error.issues.map((i) => i.message).join(" ")}`);
    }
    const after = parsed.data;
    if (before && Bun.deepEquals(VoucherSchema.parse(before), after)) {
      throw new ToolError(
        "Nothing would change. Give the fields to change, with their new values.",
      );
    }
    const state = isInvoice(after.type) ? await companyState(call, company) : undefined;
    // What the draft holds, which may have the user's name or team ID added to the narration.
    const summary = (draft: Draft): string[] => [
      ...voucherSummary(
        call,
        draft.target === "voucher" && draft.after !== null ? draft.after : after,
        state,
      ),
      ...(removedBills.length > 0
        ? [
            `Note: this removes the bill allocation ${removedBills.map((b) => call.shown.text(b)).join(", ")}.`,
          ]
        : []),
    ];
    return submit(
      call,
      current
        ? {
            target: "voucher",
            operation: "alter",
            company,
            targetId: current.tallyId,
            date: current.date,
            after,
          }
        : { target: "voucher", operation: "create", company, after },
      summary,
    );
  },
};

function ledgerSummary(call: Call, ledger: Ledger): string[] {
  const { shown } = call;
  const out = [`ledger ${shown.text(ledger.name)} under ${shown.text(ledger.group)}`];
  if (ledger.openingBalance) out.push(`opening balance ${amount(ledger.openingBalance)}`);
  if (ledger.gstin !== undefined) out.push(`GSTIN ${shown.private(ledger.gstin)}`);
  if (ledger.address !== undefined) out.push(`address ${shown.private(ledger.address)}`);
  for (const field of CONTACT_FIELDS) {
    const value = ledger[field];
    if (value === undefined) continue;
    const label = CONTACT[field].label;
    if (value === "") out.push(`${label} removed`);
    else out.push(`${label} ${field === "website" ? shown.text(value) : shown.private(value)}`);
  }
  return out;
}

const CONTACT: Record<ContactField, { arg: string; label: string }> = {
  contactName: { arg: "contact_name", label: "contact name" },
  phone: { arg: "phone", label: "phone" },
  mobile: { arg: "mobile", label: "mobile" },
  fax: { arg: "fax", label: "fax" },
  email: { arg: "email", label: "e-mail" },
  emailCc: { arg: "email_cc", label: "CC e-mail" },
  website: { arg: "website", label: "website" },
};

const PRIVATE_FIELDS = [
  "address",
  "pincode",
  "gstin",
  ...CONTACT_FIELDS.filter((field) => field !== "website"),
];

/** Contact details to set, and those named in "clear" to empty. */
function contactChanges(args: Args): Partial<Record<ContactField, string>> {
  const out: Partial<Record<ContactField, string>> = {};
  for (const field of CONTACT_FIELDS) {
    const value = written(args, CONTACT[field].arg);
    if (value !== undefined) out[field] = value;
  }
  for (const item of args.list("clear") ?? []) {
    const field = CONTACT_FIELDS.find((f) => CONTACT[f].arg === item);
    if (!field) {
      const names = CONTACT_FIELDS.map((f) => CONTACT[f].arg).join(", ");
      throw new ToolError(`"clear" can only name: ${names}.`);
    }
    if (out[field] !== undefined) {
      throw new ToolError(`Give "${CONTACT[field].arg}" or clear it, not both.`);
    }
    out[field] = "";
  }
  return out;
}

function stockSummary(call: Call, item: StockItem): string[] {
  const { shown } = call;
  const out = [`stock item ${shown.text(item.name)}`];
  if (item.group !== undefined) out.push(`stock group ${shown.text(item.group)}`);
  if (item.unit !== undefined) out.push(`unit ${shown.text(item.unit)}`);
  if (item.supplyType !== undefined) out.push(`supply type ${item.supplyType}`);
  if (item.hsn !== undefined) out.push(`HSN/SAC ${item.hsn}`);
  if (item.taxability !== undefined) out.push(`taxability ${item.taxability}`);
  if (item.gstRate !== undefined) out.push(`GST rate ${item.gstRate}%`);
  if (item.gstFrom !== undefined) out.push(`GST details from ${showDate(item.gstFrom)}`);
  if (item.opening) {
    const { quantity, rate, valuePaise } = item.opening;
    out.push(`opening stock ${quantity}${rate ? ` at ${rate}` : ""}, value ${rupees(valuePaise)}`);
  }
  return out;
}

const STOCK_ARGS = [
  "unit",
  "supply_type",
  "hsn",
  "hsn_description",
  "gst_rate",
  "taxability",
  "gst_from",
  "opening_quantity",
  "opening_rate",
  "opening_value",
];
/** Fields of `save_master` that mean nothing for a stock item. */
const LEDGER_ARGS = [
  "opening_balance",
  "opening_side",
  "address",
  "state",
  "country",
  "pincode",
  "gstin",
  ...CONTACT_FIELDS.map((field) => CONTACT[field].arg),
  "clear",
  "registration_type",
  "bill_wise",
  "credit_days",
];

/** The stock item fields given, in the shared form. */
function stockFields(args: Args, today: string): Partial<StockItem> {
  const taxability = args.choice("taxability", {
    taxable: [],
    exempt: ["exempted"],
    nil_rated: ["nil"],
    non_gst: ["nongst"],
  });
  const quantity = args.text("opening_quantity");
  const rate = args.text("opening_rate");
  const value = args.amount("opening_value", true);
  if ((quantity === undefined) !== (value === undefined) || (rate !== undefined && !quantity)) {
    throw new ToolError('Give "opening_quantity" and "opening_value" together.');
  }
  const out = {
    unit: args.text("unit"),
    supplyType: args.choice("supply_type", { goods: ["good"], services: ["service"] }),
    hsn: args.text("hsn"),
    hsnDescription: written(args, "hsn_description"),
    gstRate: args.text("gst_rate")?.replace(/\s*%$/, ""),
    taxability,
    gstFrom: args.date("gst_from", today),
    opening:
      quantity === undefined
        ? undefined
        : { quantity, ...(rate === undefined ? {} : { rate }), valuePaise: value ?? 0 },
  };
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined));
}

async function saveStockItem(args: Args, call: Call): Promise<string> {
  const wrong = LEDGER_ARGS.find((key) => args.has(key));
  if (wrong) throw new ToolError(`"${wrong}" is a ledger field; a stock item has no such detail.`);
  const action = args.choice("action", {
    create: ["new", "add"],
    change: ["edit", "alter", "update", "rename"],
  });
  if (action === undefined) throw new ToolError('Give "action": "create" or "change".');
  const name = args.need("name", '"Widget"');
  const newName = written(args, "new_name");
  const groupName = args.text("group");
  const changes = stockFields(args, call.today);
  const company = await writableCompany(call, args.text("company"));
  const items = await call.tally.stockItems(company);
  const group =
    groupName === undefined
      ? undefined
      : findNamed(call, await call.tally.stockGroups(company), groupName, "stock group").name;
  if (changes.unit !== undefined) {
    const units = await call.tally.units(company);
    changes.unit = findNamed(
      call,
      units.map((u) => ({ name: u.name, aliases: u.formalName ? [u.formalName] : [] })),
      changes.unit,
      "unit",
    ).name;
  }

  let base: Partial<StockItem> = {};
  let present: string | undefined;
  const similar: string[] = [];
  if (action === "create") {
    written(args, "name");
    if (newName !== undefined) throw new ToolError('"new_name" is only for "action": "change".');
    const same = items.find((i) => i.name.trim().toLowerCase() === name.toLowerCase());
    if (same) {
      throw new ToolError(
        `The stock item ${call.shown.text(same.name)} already exists. Use it, or "action": "change".`,
      );
    }
    similar.push(
      ...nearNames(
        call,
        name,
        items.map((i) => i.name),
      ),
    );
  } else {
    present = findNamed(call, items, name, "stock item").name;
    const found = await call.tally.getStockItem(company, present);
    if (!found) throw new ToolError(`There is no stock item "${name}".`);
    base = found.item;
  }

  const merged = {
    ...base,
    ...changes,
    name: newName ?? (action === "create" ? name : base.name),
    ...(group === undefined ? {} : { group }),
  };
  if (changes.taxability && changes.taxability !== "taxable" && changes.gstRate === undefined) {
    delete merged.gstRate;
  }
  const parsed = StockItemSchema.safeParse(merged);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
    throw new ToolError(`${STOPPED} ${problems.join(" ")}`);
  }
  const after = parsed.data;
  if (present !== undefined && Bun.deepEquals(StockItemSchema.parse(base), after)) {
    throw new ToolError("Nothing would change. Give the fields to change, with their new values.");
  }
  const summary = stockSummary(call, after);
  if (similar.length > 0) {
    summary.push(
      `Note: items with similar names exist: ${similar.map((n) => call.shown.text(n)).join(", ")}. ` +
        "Ask the user if one of them was meant.",
    );
  }
  return submit(
    call,
    present === undefined
      ? { target: "stock_item", operation: "create", company, after }
      : { target: "stock_item", operation: "alter", company, targetId: present, after },
    () => summary,
  );
}

const saveMaster: Tool = {
  name: "save_master",
  title: "Add or change a ledger or stock item",
  description:
    'Create or change a ledger, or a stock item with "kind": "stock_item". Examples: ' +
    '{"action": "create", "name": "Office Tea", "group": "Indirect Expenses"} or {"action": ' +
    '"create", "kind": "stock_item", "name": "Widget", "unit": "Nos", "hsn": "847130", ' +
    '"gst_rate": 18}. To change, use "action": "change", the present name, and only the fields to ' +
    "change. Create one only when the user asks: if an entry needs one that does not exist, ask " +
    "the user first.",
  write: true,
  annotations: { ...write, destructiveHint: true, idempotentHint: false },
  properties: {
    action: choiceField(["create", "change"]),
    name: textField("Ledger or stock item name."),
    group: textField(
      "Ledger: group such as Sundry Debtors, needed to create. Stock item: stock group, if any.",
    ),
    new_name: textField("Only to rename."),
    opening_balance: textField("Rupees, without sign."),
    opening_side: choiceField(["debit", "credit"]),
    address: textField("Postal address."),
    state: textField("State."),
    country: textField("Country."),
    pincode: textField("PIN code."),
    gstin: textField("15 character GSTIN."),
    contact_name: textField("Contact person."),
    phone: textField("Phone number."),
    mobile: textField("Mobile number."),
    fax: textField("Fax number."),
    email: textField("E-mail address."),
    email_cc: textField("E-mail addresses to copy."),
    website: textField("Website."),
    clear: {
      type: "array",
      items: { type: "string", enum: CONTACT_FIELDS.map((field) => CONTACT[field].arg) },
      description: "Contact details to remove. Only when the user asks.",
    },
    registration_type: choiceField(["regular", "composition", "unregistered", "consumer"]),
    bill_wise: { type: "boolean", description: "Track bill by bill." },
    credit_days: { type: "integer", description: "Days of credit." },
    kind: choiceField(["ledger", "stock_item"]),
    unit: textField("Stock item: an existing unit, such as Nos."),
    supply_type: choiceField(["goods", "services"]),
    hsn: textField("Stock item: HSN or SAC code."),
    hsn_description: textField("Stock item: description of the HSN."),
    gst_rate: textField("Stock item: total GST percent, such as 18."),
    taxability: choiceField(["taxable", "exempt", "nil_rated", "non_gst"]),
    gst_from: textField("Date from which a changed GST rate or HSN applies."),
    opening_quantity: textField("Stock item: opening stock."),
    opening_rate: textField("Rate of the opening stock."),
    opening_value: textField("Rupees value of the opening stock."),
    company: companyField,
  },
  required: ["action", "name"],
  async run(args, call) {
    const kind = args.choice("kind", { ledger: ["account"], stock_item: ["stockitem", "item"] });
    if (kind === "stock_item") return saveStockItem(args, call);
    const stockOnly = STOCK_ARGS.find((key) => args.has(key));
    if (stockOnly) {
      throw new ToolError(`"${stockOnly}" is for stock items: give "kind": "stock_item".`);
    }
    const action = args.choice("action", {
      create: ["new", "add"],
      change: ["edit", "alter", "update", "rename"],
    });
    if (action === undefined) throw new ToolError('Give "action": "create" or "change".');
    const name = args.need("name", '"Office Tea"');
    const groupName = args.text("group");
    const newName = written(args, "new_name");
    const opening = args.amount("opening_balance", true);
    const side = args.choice("opening_side", { debit: ["dr"], credit: ["cr"] });
    if ((opening === undefined) !== (side === undefined)) {
      throw new ToolError('Give "opening_balance" and "opening_side" together.');
    }
    const registrationType = args.choice("registration_type", {
      regular: [],
      composition: [],
      unregistered: [],
      consumer: [],
    });
    const billWise = args.flag("bill_wise");
    const creditDays = args.has("credit_days")
      ? args.integer("credit_days", 0, 0, 3650)
      : undefined;
    const changes = Object.fromEntries(
      Object.entries({
        address: written(args, "address"),
        state: written(args, "state"),
        country: written(args, "country"),
        pincode: written(args, "pincode"),
        gstin: written(args, "gstin"),
        ...contactChanges(args),
        registrationType,
        billWise,
        creditDays,
        openingBalance:
          opening === undefined ? undefined : { amountPaise: opening, side: side ?? "debit" },
      }).filter(([, value]) => value !== undefined),
    );

    const company = await writableCompany(call, args.text("company"));
    const ledgers = await call.tally.ledgers(company);
    const groups = await call.tally.groups(company);
    const group =
      groupName === undefined ? undefined : findNamed(call, groups, groupName, "group").name;

    let base: Partial<Ledger> = {};
    let present: string | undefined;
    const similar: string[] = [];
    if (action === "create") {
      written(args, "name");
      if (newName !== undefined) throw new ToolError('"new_name" is only for "action": "change".');
      if (group === undefined) {
        throw new ToolError('A new ledger needs "group", for example "Indirect Expenses".');
      }
      const same = ledgers.find((l) => l.name.trim().toLowerCase() === name.toLowerCase());
      if (same) {
        throw new ToolError(
          `The ledger ${call.shown.text(same.name)} already exists. Use it, or "action": "change".`,
        );
      }
      similar.push(
        ...nearNames(
          call,
          name,
          ledgers.map((l) => l.name),
        ),
      );
    } else {
      present = findNamed(call, ledgers, name, "ledger").name;
      const found = await call.tally.getLedger(company, present);
      if (!found) throw new ToolError(`There is no ledger "${name}".`);
      base = found.ledger;
    }

    const parsed = LedgerSchema.safeParse({
      ...base,
      ...changes,
      name: newName ?? (action === "create" ? name : base.name),
      group: group ?? base.group,
    });
    if (!parsed.success) {
      const problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
      throw new ToolError(`${STOPPED} ${problems.join(" ")}`);
    }
    const after = parsed.data;
    // Nothing to remove where nothing is held.
    for (const field of CONTACT_FIELDS) {
      if (after[field] === "" && base[field] === undefined) delete after[field];
    }
    // With private details hidden, saying that a value is already there would confirm a guess.
    const guessable = call.shown.hide && PRIVATE_FIELDS.some((field) => field in changes);
    if (present !== undefined && !guessable && Bun.deepEquals(LedgerSchema.parse(base), after)) {
      throw new ToolError(
        "Nothing would change. Give the fields to change, with their new values.",
      );
    }
    const summary = ledgerSummary(call, after);
    if (similar.length > 0) {
      summary.push(
        `Note: ledgers with similar names exist: ${similar.map((n) => call.shown.text(n)).join(", ")}. ` +
          "Ask the user if one of them was meant.",
      );
    }
    return submit(
      call,
      present === undefined
        ? { target: "ledger", operation: "create", company, after }
        : { target: "ledger", operation: "alter", company, targetId: present, after },
      () => summary,
    );
  },
};

const deleteEntry: Tool = {
  name: "delete_entry",
  title: "Delete an entry, ledger or stock item",
  description:
    'Delete one voucher by "id", or one unused ledger or stock item ("kind": "stock_item") by ' +
    '"name". Only when the user clearly asks. Example: {"id": "2026-04-01:0000a1b2"}.',
  write: true,
  annotations: { ...write, destructiveHint: true, idempotentHint: true },
  properties: {
    id: textField("Voucher id from search_vouchers."),
    name: textField("Ledger or stock item name."),
    kind: choiceField(["voucher", "ledger", "stock_item"]),
    company: companyField,
  },
  required: [],
  async run(args, call) {
    const id = args.text("id");
    const name = args.text("name");
    const kind =
      args.choice("kind", {
        voucher: ["entry"],
        ledger: ["master"],
        stock_item: ["stockitem", "item"],
      }) ?? (name === undefined ? "voucher" : "ledger");
    const target = kind === "voucher" ? id : name;
    if (target === undefined || (id !== undefined && name !== undefined)) {
      throw new ToolError(
        'Give "id" to delete a voucher, or "name" to delete a ledger or stock item.',
      );
    }
    const company = await writableCompany(call, args.text("company"));
    if (kind === "stock_item") {
      const item = findNamed(call, await call.tally.stockItems(company), target, "stock item");
      return submit(
        call,
        { target: "stock_item", operation: "delete", company, targetId: item.name },
        () => [`Delete stock item ${call.shown.text(item.name)}.`],
      );
    }
    if (kind === "ledger") {
      const ledger = findNamed(call, await call.tally.ledgers(company), target, "ledger");
      return submit(
        call,
        { target: "ledger", operation: "delete", company, targetId: ledger.name },
        () => [`Delete ledger ${call.shown.text(ledger.name)}.`],
      );
    }
    const current = await findVoucherById(call, company, target);
    return submit(
      call,
      {
        target: "voucher",
        operation: "delete",
        company,
        targetId: current.tallyId,
        date: current.date,
      },
      () => [
        `Delete voucher ${entryName(call.shown, current)} dated ${showDate(current.date)}, ` +
          `${rupees(current.totalPaise)} (id ${entryId(current)}).`,
      ],
    );
  },
};

function status(draft: Draft): string {
  const words = wording(draft);
  switch (draft.status) {
    case "draft":
      return `WAITING for the user to approve it. ${words.pending}`;
    case "approved":
      return `Approved, not yet sent. ${words.pending}`;
    case "posting":
      return "Being sent to Tally now. Check again shortly.";
    case "posted":
      return `POSTED. ${words.done}`;
    case "rejected":
      return `REJECTED by the user. ${words.notDone}`;
    case "failed":
      return `FAILED. ${words.notDone}`;
    case "unknown":
      return unsure(draft);
  }
}

const getDraft: Tool = {
  name: "get_draft",
  title: "Status of a draft",
  description: 'Whether a draft is waiting, posted or rejected. Example: {"id": "<draft id>"}.',
  write: false,
  annotations: readOnly,
  properties: { id: textField("Draft id from the save or delete reply.") },
  required: ["id"],
  async run(args, call) {
    const id = args.need("id", "the draft id from the save reply");
    const draft = call.ctx.changes.getDraft(id);
    if (!draft) {
      throw new ToolError(`There is no draft "${id}". Copy the id from the save or delete reply.`);
    }
    // Built each time from the id: a link remembered in memory was lost when the program restarted.
    const link = draft.status === "draft" ? call.ctx.draftUrl(draft.id) : undefined;
    const note = draft.tallyResult?.message;
    const problems = draft.validationMessages.map((m) => m.message);
    const clean = (text: string) => (call.shown.hide ? redactMessage(text) : text);
    const entry = draft.after ?? draft.before;
    const state =
      entry && "party" in entry && entry.party
        ? await companyState(call, draft.company)
        : undefined;
    return [
      `Draft ${draft.id} (${draft.operation} ${draft.target.replace("_", " ")}, ${call.shown.text(draft.company)}): ` +
        status(draft),
      link ? `Approve at: ${link}` : "",
      note ? `Tally: ${clean(call.shown.clean(note))}` : "",
      ...problems.map((p) => `- ${clean(p)}`),
      ...(entry === null
        ? []
        : "lines" in entry
          ? voucherSummary(call, entry, state)
          : draft.target === "ledger"
            ? ledgerSummary(call, entry as Ledger)
            : stockSummary(call, entry as StockItem)),
    ]
      .filter(Boolean)
      .join("\n");
  },
};

const suggestCompanyNote: Tool = {
  name: "suggest_company_note",
  title: "Suggest a company note",
  description:
    "Suggest a short note about how this company keeps its books, when the user tells you a rule. " +
    'The user must accept it. Example: {"note": "Petrol is booked to Vehicle Expenses."}',
  write: false,
  annotations: { ...write, destructiveHint: false, idempotentHint: false },
  properties: {
    note: textField(`One rule, under ${NOTE_MAX_LENGTH} characters.`),
    company: companyField,
  },
  required: ["note"],
  async run(args, call) {
    args.need("note", '"Petrol is booked to Vehicle Expenses."');
    const note = written(args, "note") ?? "";
    const company = (await findCompany(call, args.text("company"))).name;
    try {
      call.ctx.notes.suggest(company, note, call.origin);
    } catch (error) {
      throw new ToolError(error instanceof Error ? error.message : "The note was not accepted.");
    }
    return (
      "Note suggested. It is NOT in use yet: the user must accept it on the Companies page of " +
      "Open Tally MCP."
    );
  },
};

export const WRITE_TOOLS: Tool[] = [saveVoucher, saveMaster, deleteEntry];
export const OTHER_TOOLS: Tool[] = [getDraft, suggestCompanyNote];
