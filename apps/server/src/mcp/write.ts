/**
 * The tools that change something. They only ask: the change service checks again, and keeps a
 * draft or posts according to the mode. Nothing here can approve a draft or change a setting.
 */
import {
  LedgerSchema,
  NOTE_MAX_LENGTH,
  oneLine,
  resolveMode,
  VoucherSchema,
  VoucherTypeSchema,
  type AccountingVoucherType,
  type BillReference,
  type BillType,
  type Draft,
  type Ledger,
  type ValidationMessage,
  type Voucher,
  type VoucherLine,
  type VoucherType,
  CONTACT_FIELDS,
  type ContactField,
} from "@otm/shared";
import type { GroupInfo, LedgerInfo } from "@otm/tally";

import { entryId, findCompany, findNamed, findVoucherById, nearNames, type Call } from "./call.ts";
import type { ChangeOutcome, ChangeRequest } from "../changes/types.ts";
import { ToolError } from "./errors.ts";
import { Args } from "./input.ts";
import { showDate } from "./period.ts";
import { amount, entryName, redactMessage, rupees } from "./text.ts";
import { choiceField, companyField, readOnly, textField, type Tool } from "./tool.ts";

/** What `save_voucher` offers. It does not take GST invoices yet. */
const VOUCHER_TYPES: Record<AccountingVoucherType, readonly string[]> = {
  journal: ["journalvoucher"],
  payment: ["paymentvoucher"],
  receipt: ["receiptvoucher"],
  contra: ["contravoucher"],
};
const BILL_TYPES: Record<BillType, readonly string[]> = {
  new: ["newref"],
  against: ["againstref", "agstref", "agst"],
  advance: [],
  on_account: ["onaccount"],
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

/** Said for our own checks, so that a model does not report that Tally refused. */
const STOPPED = "NOT SAVED. Open Tally MCP stopped this, and nothing was sent to Tally.";

/** Text that will be written to Tally. A hidden value sent back would overwrite the real one. */
function written(args: Args, key: string): string | undefined {
  const value = args.text(key);
  if (value?.includes("[hidden")) {
    throw new ToolError(
      `"${key}" holds "[hidden]", which would replace the real value in Tally. Leave the field ` +
        "out to keep what is there.",
    );
  }
  return value;
}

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

function voucherSummary(call: Call, voucher: Voucher): string[] {
  const { shown } = call;
  return [
    `${voucher.type} voucher dated ${showDate(voucher.date)}`,
    ...(voucher.party ? [`party: ${shown.text(voucher.party.ledger)}`] : []),
    ...(voucher.items ?? []).map(
      (i) =>
        `- item ${shown.text(i.item)}: ${i.quantity} ${shown.text(i.unit)} at ${i.rate}` +
        `${i.discountPercent ? ` less ${i.discountPercent}%` : ""}, ${i.side} ` +
        `${shown.text(i.ledger)} ${rupees(i.amountPaise)}`,
    ),
    ...voucher.lines.flatMap((line) => [
      `- ${line.side} ${shown.text(line.ledger)}: ${rupees(line.amountPaise)}`,
      ...(line.bills ?? []).map(
        (b) => `    bill ${shown.text(b.name ?? "")} (${b.type}): ${rupees(b.amountPaise)}`,
      ),
    ]),
    ...(voucher.narration ? [`narration: ${shown.text(voucher.narration, 1000)}`] : []),
  ];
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

interface LineInput {
  ledger: string;
  side: "debit" | "credit";
  amountPaise: number;
  bill?: { name: string | undefined; type: BillType | undefined } | undefined;
}

function readLine(item: unknown, index: number): LineInput {
  const where = `line ${index + 1}`;
  const args = new Args(item, ["ledger", "debit", "credit", "bill", "bill_type"], where);
  const ledger = args.text("ledger");
  const debit = args.amount("debit", true);
  const credit = args.amount("credit", true);
  // Some models send the unused side as 0.
  const value = debit || credit;
  if (ledger === undefined || !value || (debit && credit)) {
    throw new ToolError(
      `${where} needs "ledger" and either "debit" or "credit" (not both), for example ` +
        '{"ledger": "Rent", "debit": 1500}.',
    );
  }
  const name = written(args, "bill");
  const type = args.choice("bill_type", BILL_TYPES);
  return {
    ledger,
    side: debit ? "debit" : "credit",
    amountPaise: value,
    bill: name === undefined && type === undefined ? undefined : { name, type },
  };
}

function billFor(
  bill: NonNullable<LineInput["bill"]>,
  amountPaise: number,
  voucherType: VoucherType,
): BillReference {
  // Money received or paid usually settles an existing bill; anything else usually raises one.
  const type =
    bill.type ?? (voucherType === "payment" || voucherType === "receipt" ? "against" : "new");
  if (bill.name === undefined && type !== "on_account") {
    throw new ToolError('Give "bill": the bill number or name.');
  }
  return { type, amountPaise, ...(bill.name === undefined ? {} : { name: bill.name }) };
}

/** Keeps an existing bill allocation on a line whose amount may have changed. */
function keptBills(line: VoucherLine, old: VoucherLine): BillReference[] | undefined {
  if (!old.bills || old.bills.length === 0) return undefined;
  if (old.amountPaise === line.amountPaise) return old.bills;
  const [only, second] = old.bills;
  if (only && !second) return [{ ...only, amountPaise: line.amountPaise }];
  throw new ToolError(
    `The line for "${line.ledger}" is split over ${old.bills.length} bills, so its amount cannot ` +
      "be changed here. Ask the user to edit it in Tally.",
  );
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
    "Add a journal, payment, receipt or contra, or change one by giving its id. Money paid: " +
    'credit cash or bank. Example: {"type": "payment", "date": "1 Apr 2026", "debit_ledger": ' +
    '"Rent", "credit_ledger": "Cash", "amount": 1500, "narration": "April rent"}. To change, give ' +
    '"id" and only the fields to change.',
  write: true,
  annotations: { ...write, destructiveHint: true, idempotentHint: false },
  properties: {
    id: textField("Only to change an existing entry."),
    type: choiceField(["payment", "receipt", "journal", "contra"]),
    date: textField('For example "2026-04-01" or "1 Apr 2026".'),
    debit_ledger: textField("Exact ledger name to debit."),
    credit_ledger: textField("Exact ledger name to credit."),
    amount: textField("Rupees, for the simple two-ledger form."),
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
    bill: textField("Bill number of the party in this entry."),
    bill_type: choiceField(["new", "against", "advance", "on_account"]),
    payment_method: choiceField(Object.keys(METHODS), "How the bank paid or received."),
    instrument_number: textField("Cheque or transaction number."),
    instrument_date: textField("Cheque date."),
    voucher_number: textField("Only if the user gives one."),
    reference: textField("Reference, if any."),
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
    const simple = debitName !== undefined || creditName !== undefined || total !== undefined;

    if (inputs && simple) {
      throw new ToolError('Give either "lines", or "debit_ledger", "credit_ledger" and "amount".');
    }
    if (id === undefined) {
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

    if (inputs) {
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
      const parties = lines.filter((l) => books.under(held(l.ledger), PARTY_GROUPS));
      const [party, second] = parties;
      if (!party || second) {
        throw new ToolError(
          '"bill" needs exactly one customer or supplier ledger in the entry. Otherwise put ' +
            '"bill" inside each of "lines".',
        );
      }
      party.bills = [billFor({ name: billName, type: billType }, party.amountPaise, kind)];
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

    if (inputs || simple) {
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
    // What the draft holds, which may have the user's name or team ID added to the narration.
    const summary = (draft: Draft): string[] => [
      ...voucherSummary(
        call,
        draft.target === "voucher" && draft.after !== null ? draft.after : after,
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

const saveMaster: Tool = {
  name: "save_master",
  title: "Add or change a ledger",
  description:
    'Create or change a ledger. Example: {"action": "create", "name": "Office Tea", "group": ' +
    '"Indirect Expenses"}. To change, use "action": "change", the present name, and only the ' +
    "fields to change. Create a ledger only when the user asks for one: if an entry needs a " +
    "ledger that does not exist, ask the user first. Stock items are not available yet.",
  write: true,
  annotations: { ...write, destructiveHint: true, idempotentHint: false },
  properties: {
    action: choiceField(["create", "change"]),
    name: textField("Ledger name."),
    group: textField("Group, for example Sundry Debtors. Needed to create."),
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
    company: companyField,
  },
  required: ["action", "name"],
  async run(args, call) {
    const kind = args.choice("kind", { ledger: ["account"], stock_item: ["stockitem", "item"] });
    if (kind === "stock_item") {
      return "Stock items are not available yet. Nothing was changed.";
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
  title: "Delete an entry or ledger",
  description:
    'Delete one voucher by "id", or one unused ledger by "name". Only when the user clearly asks. ' +
    'Example: {"id": "2026-04-01:0000a1b2"}.',
  write: true,
  annotations: { ...write, destructiveHint: true, idempotentHint: true },
  properties: {
    id: textField("Voucher id from search_vouchers."),
    name: textField("Ledger name."),
    kind: choiceField(["voucher", "ledger"]),
    company: companyField,
  },
  required: [],
  async run(args, call) {
    const id = args.text("id");
    const name = args.text("name");
    const kind =
      args.choice("kind", { voucher: ["entry"], ledger: ["master"] }) ??
      (name === undefined ? "voucher" : "ledger");
    const target = kind === "voucher" ? id : name;
    if (target === undefined || (id !== undefined && name !== undefined)) {
      throw new ToolError('Give "id" to delete a voucher, or "name" to delete a ledger.');
    }
    const company = await writableCompany(call, args.text("company"));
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
    return [
      `Draft ${draft.id} (${draft.operation} ${draft.target.replace("_", " ")}, ${call.shown.text(draft.company)}): ` +
        status(draft),
      link ? `Approve at: ${link}` : "",
      note ? `Tally: ${clean(call.shown.clean(note))}` : "",
      ...problems.map((p) => `- ${clean(p)}`),
      ...(entry === null
        ? []
        : "lines" in entry
          ? voucherSummary(call, entry)
          : draft.target === "ledger"
            ? ledgerSummary(call, entry as Ledger)
            : [`stock item ${call.shown.text(entry.name)}`]),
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
