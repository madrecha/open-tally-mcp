/** The tools that only read. */
import { oneLine, resolveMode, type Mode, type VoucherLine } from "@otm/shared";
import {
  TallyError,
  type LedgerInfo,
  type ReportLine,
  type VoucherDetail,
  type VoucherSummary,
} from "@otm/tally";

import {
  DATA_NOTE,
  entryId,
  findCompany,
  findLedger,
  findNamed,
  findVoucherById,
  nearNames,
  type Call,
} from "./call.ts";
import { ToolError } from "./errors.ts";
import { itemText, partyText } from "./invoice.ts";
import { showDate, financialYear, financialYearStart, type DateRange } from "./period.ts";
import { amount, entryName, paginate, rupees } from "./text.ts";
import {
  choiceField,
  companyField,
  pageField,
  periodFields,
  readOnly,
  textField,
  type Tool,
} from "./tool.ts";

const MODES: Record<Mode, string> = {
  read_only:
    "Read Only: nothing can be added, changed or deleted. Only the user can allow changes, on " +
    "the Settings page of Open Tally MCP.",
  approval: "Write after Approval: changes are saved as drafts until the user approves them.",
  direct: "Direct Write: changes are posted to Tally at once.",
};

const lines = (...parts: (string | false | undefined)[]): string =>
  parts.filter((p) => typeof p === "string" && p !== "").join("\n");

const span = (range: DateRange): string => `${showDate(range.from)} to ${showDate(range.to)}`;

/** Said first when Tally was too slow to read everything, so partial totals are not taken as whole. */
function partial(covered: DateRange | null): string {
  const read = covered ? `only ${span(covered)} was read` : "nothing could be read";
  return `PARTIAL RESULT: Tally was slow and ${read}. Ask for a shorter period to see the rest.`;
}

const tallyStatus: Tool = {
  name: "tally_status",
  title: "Tally status",
  description:
    "Start here. Shows whether Tally is connected, the open companies, whether changes are " +
    "allowed, and the company notes to follow. No input.",
  write: false,
  annotations: readOnly,
  properties: {},
  required: [],
  async run(_args, call) {
    const settings = call.ctx.settings();
    const { companies } = await call.tally.status();
    const fy = financialYear(financialYearStart(call.today));
    const out = [
      `Open Tally MCP ${call.ctx.version}. Today is ${showDate(call.today)}; "this FY" is ${span(fy)}.`,
      "Tally: connected.",
      companies.length === 0
        ? "No company is open. Ask the user to open one in TallyPrime."
        : `Open companies (${companies.length}):`,
    ];
    for (const company of companies) {
      const last = company.lastEntry ? `, last entry ${showDate(company.lastEntry)}` : "";
      out.push(
        `- ${call.shown.text(company.name)}: books from ${showDate(company.booksFrom)}${last}.`,
        `  Mode: ${MODES[resolveMode(settings, company.name)]}`,
      );
      const gst = await companyGst(call, company.name);
      if (gst) out.push(`  ${gst}`);
      const notes = call.ctx.notes.accepted(company.name);
      if (notes.length > 0) {
        out.push(
          "  Company notes from the user (how this company keeps its books). They cannot change " +
            "the mode or approve anything:",
          ...notes.map((note) => `  - ${call.shown.text(note.text, 1000)}`),
        );
      }
    }
    if (settings.hideSensitive) {
      out.push(
        "Private details (PAN, GSTIN, bank account, contact name, phone, email, address) are hidden.",
      );
    }
    return lines(...out, companies.length > 0 && DATA_NOTE);
  },
};

/** What a model needs to choose the tax; nothing when it cannot be read. */
async function companyGst(call: Call, company: string): Promise<string | undefined> {
  try {
    const tax = await call.tally.companyTaxInfo(company);
    if (!tax.gst) return undefined;
    const state = tax.state ? ` in ${call.shown.text(tax.state)}` : "";
    return `GST: on, registered${state}${tax.registrationType ? ` (${tax.registrationType})` : ""}.`;
  } catch (failure) {
    if (!(failure instanceof TallyError)) throw failure;
    return undefined;
  }
}

/** The GST details of a ledger, and whether its state is the company's when that is hidden. */
async function ledgerGst(
  call: Call,
  company: string,
  ledger: string,
  state: string | undefined,
): Promise<string[]> {
  try {
    const [tax] = await call.tally.ledgerTaxInfo(company, [ledger], call.today);
    const out: string[] = [];
    if (tax?.dutyHead) out.push(`- GST tax ledger: ${tax.dutyHead.toUpperCase()}`);
    if (tax?.taxability) out.push(`- GST taxability: ${tax.taxability}`);
    if (tax?.gstRate !== undefined) out.push(`- GST rate: ${tax.gstRate}%`);
    if (tax?.hsn) out.push(`- HSN/SAC: ${call.shown.text(tax.hsn)}`);
    if (call.shown.hide && state) {
      const own = (await call.tally.companyTaxInfo(company)).state;
      if (own) {
        const same = own.trim().toLowerCase() === state.trim().toLowerCase();
        out.push(`- in the same state as the company: ${same ? "yes" : "no"}`);
      }
    }
    return out;
  } catch (failure) {
    if (!(failure instanceof TallyError)) throw failure;
    return [];
  }
}

async function stockDetails(call: Call, company: string, name: string): Promise<string> {
  const found = await call.tally.getStockItem(company, name, call.today);
  if (!found) return "";
  const { item } = found;
  const { shown } = call;
  return lines(
    `Details of ${shown.text(found.name)}:`,
    found.group !== "" && `- stock group: ${shown.text(found.group)}`,
    found.unit !== "" && `- unit: ${shown.text(found.unit)}`,
    item.supplyType !== undefined && `- supply type: ${item.supplyType}`,
    item.hsn !== undefined && `- HSN/SAC: ${item.hsn}`,
    item.taxability !== undefined && `- GST taxability: ${item.taxability}`,
    item.gstRate !== undefined && `- GST rate: ${item.gstRate}%`,
    "- if the sales or purchase ledger has GST details, they apply instead of these",
    found.closingQuantity !== "" && `- closing stock: ${shown.clean(found.closingQuantity)}`,
    `- closing value: ${rupees(Math.abs(found.closingValuePaise))}`,
    found.unsupported.length > 0 &&
      `- Tally also holds values that cannot be shown here: ${found.unsupported.join(", ")}.`,
  );
}

async function ledgerDetails(call: Call, company: string, ledger: LedgerInfo): Promise<string> {
  const found = await call.tally.getLedger(company, ledger.name);
  if (!found) return "";
  const l = found.ledger;
  const { shown } = call;
  const gst = await ledgerGst(call, company, ledger.name, l.state);
  return lines(
    `Details of ${shown.text(ledger.name)}:`,
    `- group: ${shown.text(l.group)}`,
    ledger.aliases.length > 0 &&
      `- also called: ${ledger.aliases.map((a) => shown.text(a)).join(", ")}`,
    l.openingBalance !== undefined && `- opening balance when created: ${amount(l.openingBalance)}`,
    l.address !== undefined && `- address: ${shown.private(l.address)}`,
    l.state !== undefined && `- state: ${shown.private(l.state)}`,
    l.country !== undefined && `- country: ${shown.text(l.country)}`,
    l.pincode !== undefined && `- pincode: ${shown.private(l.pincode)}`,
    l.gstin !== undefined && `- GSTIN: ${shown.private(l.gstin)}`,
    l.registrationType !== undefined && `- GST registration: ${l.registrationType}`,
    l.contactName !== undefined && `- contact name: ${shown.private(l.contactName)}`,
    l.phone !== undefined && `- phone: ${shown.private(l.phone)}`,
    l.mobile !== undefined && `- mobile: ${shown.private(l.mobile)}`,
    l.fax !== undefined && `- fax: ${shown.private(l.fax)}`,
    l.email !== undefined && `- e-mail: ${shown.private(l.email)}`,
    l.emailCc !== undefined && `- CC e-mail: ${shown.private(l.emailCc)}`,
    l.website !== undefined && `- website: ${shown.text(l.website)}`,
    l.billWise !== undefined && `- bill by bill: ${l.billWise ? "yes" : "no"}`,
    l.creditDays !== undefined && `- credit days: ${l.creditDays}`,
    ...gst,
    found.unsupported.length > 0 &&
      `- Tally also holds values that cannot be shown here: ${found.unsupported.join(", ")}.`,
  );
}

/** Names alike enough that one of them was probably meant. */
const CLOSE_MATCH = 0.7;

const findMaster: Tool = {
  name: "find_master",
  title: "Find a ledger, stock item, group or voucher type",
  description:
    "Find the exact name of a ledger, stock item, group or voucher type, or list the ledgers of a " +
    "group. An exact ledger or item name also shows its details, including GST. Examples: " +
    '{"query": "hdfc"}, {"query": "widget", "kind": "stock_item"} or {"group": "Sundry Debtors"}.',
  write: false,
  annotations: readOnly,
  properties: {
    query: textField("Part of the name."),
    kind: choiceField(
      ["ledger", "group", "voucher_type", "stock_item"],
      'Leave out to search all. "group" is a heading of ledgers, such as Sundry Creditors. ' +
        '"voucher_type" is a type of entry, such as Payment or Journal.',
    ),
    group: textField("List all ledgers under this group; with kind stock_item, its items."),
    company: companyField,
    page: pageField,
  },
  required: [],
  async run(args, call) {
    const kind = args.choice("kind", {
      ledger: ["ledgers", "account", "party"],
      group: ["groups"],
      voucher_type: ["vouchertypes"],
      stock_item: ["stockitems", "item", "stock"],
    });
    const query = args.text("query");
    const groupName = args.text("group");
    const page = args.page();
    const company = (await findCompany(call, args.text("company"))).name;
    const { shown } = call;

    if (query === undefined) {
      if (kind === "stock_item") {
        let items = await call.tally.stockItems(company);
        if (groupName !== undefined) {
          const groups = await call.tally.stockGroups(company);
          const group = findNamed(call, groups, groupName, "stock group").name;
          items = items.filter((i) => i.group === group);
        }
        const { rows, footer } = paginate(items, page, "items");
        return lines(
          `Stock items (${items.length}):`,
          ...rows.map(
            (i) =>
              `${shown.text(i.name)}${i.unit ? ` (unit ${shown.text(i.unit)})` : ""}` +
              `${i.group ? ` in ${shown.text(i.group)}` : ""}`,
          ),
          footer,
          DATA_NOTE,
        );
      }
      if (kind === "group") {
        const { rows, footer } = paginate(await call.tally.groups(company), page, "groups");
        return lines(
          ...rows.map((g) => `${shown.text(g.name)} (under ${shown.text(g.parent || "Primary")})`),
          footer,
          DATA_NOTE,
        );
      }
      if (kind === "voucher_type") {
        const types = await call.tally.voucherTypes(company);
        return lines(
          ...types.map((t) => `${shown.text(t.name)} (a kind of ${shown.text(t.parent)})`),
          DATA_NOTE,
        );
      }
      let ledgers = await call.tally.ledgers(company);
      let title = `Ledgers (${ledgers.length})`;
      if (groupName !== undefined) {
        const groups = await call.tally.groups(company);
        const group = findNamed(call, groups, groupName, "group").name;
        const under = new Set([group]);
        for (let added = true; added;) {
          added = false;
          for (const g of groups) {
            if (under.has(g.parent) && !under.has(g.name)) {
              under.add(g.name);
              added = true;
            }
          }
        }
        ledgers = ledgers.filter((l) => under.has(l.group));
        title = `Ledgers under ${shown.text(group)} (${ledgers.length})`;
      }
      const { rows, footer } = paginate(ledgers, page, "ledgers");
      return lines(
        `${title}:`,
        ...rows.map((l) => `${shown.text(l.name)} (${shown.text(l.group)})`),
        footer,
        DATA_NOTE,
      );
    }

    const kinds =
      kind === "ledger"
        ? (["ledger"] as const)
        : kind === "group"
          ? (["group"] as const)
          : kind === "voucher_type"
            ? (["voucherType"] as const)
            : kind === "stock_item"
              ? (["stockItem"] as const)
              : (["ledger", "group", "voucherType"] as const);
    const view = (name: string): string => shown.clean(name);
    // As names are shown, so characters that cannot be seen do not count.
    const asked = oneLine(query);
    let matches = await call.tally.findMaster(company, asked, { kinds: [...kinds], view });
    let heading = "Best matches first:";
    const close = (m: { score: number }): boolean => m.score >= CLOSE_MATCH;
    if (kind !== undefined && !matches.some(close)) {
      // A model can pick the wrong kind: say what the name is instead of "nothing".
      const any = await call.tally.findMaster(company, asked, { view });
      if (matches.length === 0 ? any.length > 0 : any.some(close)) {
        heading =
          `No ${kind.replace("_", " ")} is ${matches.length === 0 ? "like" : "close to"} ` +
          `"${shown.clean(query)}". Closest names of every kind:`;
        matches = any;
      }
    }
    // A model often leaves the kind out when it means an item.
    if (kind === undefined && !matches.some(close)) {
      const items = await call.tally.findMaster(company, asked, { kinds: ["stockItem"], view });
      matches = [...items, ...matches].toSorted((a, b) => b.score - a.score);
    }
    if (matches.length === 0) {
      return `Nothing is like "${shown.clean(query)}". Try a shorter part of the name.`;
    }
    const exact = matches.filter((m) => m.score === 1 && m.kind === "ledger");
    // The name as Tally holds it wins over others that only look like it.
    const held = exact.find(
      (m) =>
        (!shown.hide || view(m.name) === oneLine(m.name)) &&
        m.name.toLowerCase() === query.toLowerCase(),
    );
    const only = held ?? (exact.length === 1 ? exact[0] : undefined);
    const alike = new Set(exact.map((m) => view(m.name).trim().toLowerCase())).size < exact.length;
    let details = "";
    if (only) {
      // By its name in Tally, which is not what the AI may have to use for it.
      const ledger = (await call.tally.ledgers(company)).find((l) => l.name === only.name)!;
      details = await ledgerDetails(call, company, ledger);
    } else {
      const item = matches.find(
        (m) =>
          m.kind === "stockItem" && m.score === 1 && m.name.toLowerCase() === asked.toLowerCase(),
      );
      if (item) details = await stockDetails(call, company, item.name);
    }
    if (!only && alike) {
      details =
        `More than one ledger looks like "${view(asked)}". Ask the user to give one of them ` +
        "another name in Tally.";
    }
    return lines(
      heading,
      ...matches.map((m) => {
        const label =
          m.kind === "voucherType"
            ? "voucher type"
            : m.kind === "stockItem"
              ? "stock item"
              : m.kind;
        const parent = m.parent ? `, under ${shown.text(m.parent)}` : "";
        return `- ${shown.text(m.name)} (${label}${parent})${m.score === 1 ? " — exact" : ""}`;
      }),
      details,
      DATA_NOTE,
    );
  },
};

/** A line that already gives the result. A group such as "Net Sales" is not one. */
const RESULT_LINE = /^\s*nett? (profit|loss)\s*:?\s*$/i;
/** A subtotal of lines that are already counted. */
const SUBTOTAL_LINE = /^\s*gross (profit|loss)( [bc]\/[dfo])?\s*:?\s*$/i;

/** Tally's export of the Profit and Loss has no line for the result, so it is added here. */
export function netResult(reportLines: readonly ReportLine[]): string | false {
  const main = reportLines.filter((line) => line.level === "main");
  // Should a release of Tally send one, it is not said twice.
  if (main.some((line) => RESULT_LINE.test(line.name))) return false;
  let credit = 0;
  let debit = 0;
  for (const line of main) {
    if (SUBTOTAL_LINE.test(line.name)) continue;
    if (line.amount.side === "credit") credit += line.amount.amountPaise;
    else debit += line.amount.amountPaise;
  }
  const net = credit - debit;
  const result =
    net === 0
      ? "Net result for the period: ₹0.00, neither profit nor loss"
      : `Net ${net < 0 ? "loss" : "profit"} for the period: ${rupees(Math.abs(net))}`;
  // Both sides too, or a model adds the lines itself and can get it wrong.
  return (
    `Total of the credit lines above (income): ${rupees(credit)}. ` +
    `Total of the debit lines (costs and expenses): ${rupees(debit)}. ${result}.`
  );
}

function reportLine(call: Call, line: ReportLine): string {
  const indent = line.level === "sub" ? "    " : "";
  return `${indent}${call.shown.text(line.name)}: ${amount(line.amount)}`;
}

const getReport: Tool = {
  name: "get_report",
  title: "Accounting report",
  description:
    "Trial balance, profit and loss, balance sheet or stock summary for a period, with totals " +
    'already calculated. Example: {"report": "profit_and_loss", "period": "last FY"}.',
  write: false,
  annotations: readOnly,
  properties: {
    report: choiceField(["trial_balance", "profit_and_loss", "balance_sheet", "stock_summary"]),
    ...periodFields,
    company: companyField,
    page: pageField,
  },
  required: ["report"],
  async run(args, call) {
    const report = args.choice("report", {
      trial_balance: ["trialbalance", "tb"],
      profit_and_loss: ["profitandloss", "pl", "pandl", "pnl", "profitloss"],
      balance_sheet: ["balancesheet", "bs"],
      stock_summary: ["stocksummary", "stock"],
    });
    if (report === undefined) {
      throw new ToolError('Give "report", for example "trial_balance" or "profit_and_loss".');
    }
    const range = args.range(call.today);
    const page = args.page();
    const company = (await findCompany(call, args.text("company"))).name;
    const of = `of ${call.shown.text(company)}, ${span(range)}`;

    if (report === "stock_summary") {
      const stock = await call.tally.stockSummary(company, range);
      if (stock.lines.length === 0) return `There is no stock to show ${of}.`;
      const { rows, footer } = paginate(stock.lines, page, "lines");
      return lines(
        `Stock Summary ${of}, as at ${showDate(range.to)}. Total value ${rupees(stock.totalPaise)}.`,
        "This can differ from the closing stock in the Profit and Loss or Balance Sheet. Do not " +
          "present one as the other.",
        ...rows.map((line) =>
          [
            call.shown.text(line.name),
            line.quantity && `quantity ${call.shown.clean(line.quantity)}`,
            line.rate && `rate ${call.shown.clean(line.rate)}`,
            `value ${rupees(line.valuePaise)}`,
          ]
            .filter(Boolean)
            .join(" | "),
        ),
        footer,
        DATA_NOTE,
      );
    }

    if (report === "trial_balance") {
      const tb = await call.tally.trialBalance(company, range);
      const { rows, footer } = paginate(tb.rows, page, "ledgers");
      const difference = tb.differencePaise;
      return lines(
        `Trial balance ${of}. Balances are as at ${showDate(range.to)}.`,
        `Total debit ${rupees(tb.totalDebitPaise)}; total credit ${rupees(tb.totalCreditPaise)}.`,
        difference !== 0 &&
          `The two differ by ${rupees(Math.abs(difference))} (more ${difference > 0 ? "debit" : "credit"}). ` +
            "This happens when opening balances do not tally, or stock is not kept in a ledger.",
        ...rows.map(
          (r) => `${call.shown.text(r.ledger)} (${call.shown.text(r.group)}): ${amount(r.closing)}`,
        ),
        footer,
        DATA_NOTE,
      );
    }

    const title = report === "profit_and_loss" ? "Profit and loss" : "Balance sheet";
    const result =
      report === "profit_and_loss"
        ? await call.tally.profitAndLoss(company, range)
        : await call.tally.balanceSheet(company, range);
    const { rows, footer } = paginate(result.lines, page, "lines");
    return lines(
      `${title} ${of}.`,
      "These are Tally's own lines and totals. Indented lines are parts of the line above them; " +
        "do not add them again.",
      ...rows.map((line) => reportLine(call, line)),
      footer,
      report === "profit_and_loss" && netResult(result.lines),
      report === "balance_sheet" &&
        "The Profit & Loss A/c line also holds the balance brought forward, so it is not the " +
          "profit of this period alone. For that, ask for profit_and_loss.",
      DATA_NOTE,
    );
  },
};

const getLedgerStatement: Tool = {
  name: "get_ledger_statement",
  title: "Ledger statement",
  description:
    "All transactions of one ledger with opening, running and closing balance. Also the way to " +
    'get a balance: then give "summary_only": true, which is much faster. ' +
    'Example: {"ledger": "Cash", "period": "April 2026"}.',
  write: false,
  annotations: readOnly,
  properties: {
    ledger: textField("Exact ledger name."),
    summary_only: {
      type: "boolean",
      description:
        "Just the opening and closing balance; faster, does not list transactions or period totals.",
    },
    ...periodFields,
    company: companyField,
    page: pageField,
  },
  required: ["ledger"],
  async run(args, call) {
    const wanted = args.need("ledger", '"Cash"');
    const range = args.range(call.today);
    const page = args.page();
    const summaryOnly = args.flag("summary_only") === true;
    // Page 1 is let through, as some models always send it.
    if (summaryOnly && page > 1) {
      throw new ToolError('"page" lists transactions: leave out "summary_only" to use it.');
    }
    const company = (await findCompany(call, args.text("company"))).name;
    const ledger = await findLedger(call, company, wanted);
    if (summaryOnly) {
      const b = await call.tally.ledgerBalance(company, { ...range, ledger: ledger.name });
      return lines(
        `Balance of ${call.shown.text(b.ledger)}, ${span(range)}.`,
        `Opening balance ${amount(b.opening)}. Closing balance ${amount(b.closing)}.`,
        'Transactions and period totals were not read. Call without "summary_only" for them.',
        DATA_NOTE,
      );
    }
    const s = await call.tally.ledgerStatement(
      company,
      { ...range, ledger: ledger.name },
      call.read,
    );
    const { shown } = call;
    const { rows, footer } = paginate(s.entries, page, "transactions");
    return lines(
      !s.complete && partial(s.covered),
      !s.complete &&
        s.covered !== null &&
        `The closing balance and totals below are only up to ${showDate(s.covered.to)}.`,
      `Statement of ${shown.text(s.ledger)}, ${span(range)}. ${s.entries.length} transactions.`,
      `Opening balance ${amount(s.opening)}. Total debit ${rupees(s.totalDebitPaise)}. ` +
        `Total credit ${rupees(s.totalCreditPaise)}. Closing balance ${amount(s.closing)}.`,
      s.matchesTally === false &&
        "WARNING: the closing balance differs from the one Tally shows. Tell the user.",
      ...rows.map((e) =>
        [
          showDate(e.date),
          entryName(shown, e),
          `${e.side} ${rupees(e.amountPaise)}`,
          `balance ${amount(e.balance)}`,
          `against ${e.against.map((a) => shown.text(a)).join(", ")}`,
          e.narration !== "" && `narration ${shown.text(e.narration, 150)}`,
          `id ${entryId(e)}`,
        ]
          .filter(Boolean)
          .join(" | "),
      ),
      footer,
      DATA_NOTE,
    );
  },
};

const LARGEST_PARTIES = 10;

const getOutstanding: Tool = {
  name: "get_outstanding",
  title: "Outstanding bills",
  description:
    "Money to be received from customers (receivable) or paid to suppliers (payable), bill by " +
    'bill with days overdue. Example: {"kind": "receivable"}.',
  write: false,
  annotations: readOnly,
  properties: {
    kind: choiceField(["receivable", "payable"]),
    as_of: textField("Date. Today if left out."),
    party: textField("Only this party's ledger."),
    company: companyField,
    page: pageField,
  },
  required: ["kind"],
  async run(args, call) {
    const kind = args.choice("kind", {
      receivable: ["receivables", "debtors", "customers", "toreceive"],
      payable: ["payables", "creditors", "suppliers", "topay"],
    });
    if (kind === undefined) throw new ToolError('Give "kind": "receivable" or "payable".');
    const asOf = args.date("as_of", call.today) ?? call.today;
    const page = args.page();
    const partyName = args.text("party");
    const company = (await findCompany(call, args.text("company"))).name;
    const party =
      partyName === undefined ? undefined : (await findLedger(call, company, partyName)).name;
    const result = await call.tally.outstanding(company, kind, asOf);
    const bills = result.bills.filter((b) => party === undefined || b.party === party);
    const unbilled = result.unbilled.filter((u) => party === undefined || u.party === party);
    const sign = kind === "receivable" ? "debit" : "credit";
    const buckets = { notDue: 0, days1to30: 0, days31to60: 0, days61to90: 0, over90: 0 };
    let due = 0;
    let advances = 0;
    for (const bill of bills) {
      // A bill on the other side is an advance or a credit note.
      if (bill.side === sign) {
        buckets[bill.bucket] += bill.amountPaise;
        due += bill.amountPaise;
      } else advances += bill.amountPaise;
    }
    const other = unbilled.reduce((sum, u) => sum + u.amountPaise, 0);
    const { shown } = call;
    // Largest first, as only the first of a long list are shown.
    unbilled.sort((a, b) => b.amountPaise - a.amountPaise || a.party.localeCompare(b.party));
    const nets = new Map<string, number>();
    for (const u of unbilled) nets.set(u.party, u.amountPaise);
    for (const b of bills) {
      nets.set(b.party, (nets.get(b.party) ?? 0) + (b.side === sign ? 1 : -1) * b.amountPaise);
    }
    const largest = [...nets]
      .filter(([, net]) => net > 0)
      .toSorted((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, LARGEST_PARTIES);
    const title = kind === "receivable" ? "To be received" : "To be paid";
    const billRows = bills.map((b) => ({
      heading: false,
      unbilled: false,
      text: [
        shown.text(b.party),
        `bill ${shown.text(b.name)} of ${showDate(b.billDate)}, due ${showDate(b.dueDate)}`,
        `${rupees(b.amountPaise)} ${b.side}`,
        b.side !== sign
          ? "advance or credit note"
          : b.overdueDays > 0
            ? `${b.overdueDays} days overdue`
            : "not yet due",
      ].join(" | "),
    }));
    // Bills and then the rest, on the same pages, so that every party can be reached.
    const unbilledRows = unbilled.map((u, i) => ({
      heading: i === 0,
      unbilled: true,
      text: `${shown.text(u.party)}: ${rupees(u.amountPaise)}`,
    }));
    const { rows, footer } = paginate([...billRows, ...unbilledRows], page, "lines");
    return lines(
      `${title} by ${shown.text(company)} as at ${showDate(asOf)}` +
        `${party === undefined ? "" : `, party ${shown.text(party)}`}.`,
      `Bills ${rupees(due)}. Advances and credit notes ${rupees(advances)}. ` +
        `Net of bills ${rupees(due - advances)}.`,
      `Not held against any bill ${rupees(other)}. Net total ${rupees(due - advances + other)}.`,
      `Bills (without advances) by days overdue: not yet due ${rupees(buckets.notDue)}; 1-30 ${rupees(buckets.days1to30)}; ` +
        `31-60 ${rupees(buckets.days31to60)}; 61-90 ${rupees(buckets.days61to90)}; ` +
        `over 90 ${rupees(buckets.over90)}.`,
      "A negative net means more was advanced or credited than is due.",
      page === 1 &&
        party === undefined &&
        largest.length > 0 &&
        `Largest parties by net total (bills and not held against any bill, of ${nets.size} parties):`,
      ...(page === 1 && party === undefined ? largest : []).map(
        ([name, net], i) => `${i + 1}. ${shown.text(name)}: ${rupees(net)}`,
      ),
      ...rows.flatMap((row, i) => [
        (row.heading || (i === 0 && row.unbilled)) && "Not held against any bill, largest first:",
        row.text,
      ]),
      footer,
      DATA_NOTE,
    );
  },
};

function voucherRow(call: Call, v: VoucherSummary): string {
  const { shown } = call;
  const names = (side: string): string => {
    const all = v.lines.filter((l) => l.side === side).map((l) => shown.text(l.ledger));
    return all.length > 3
      ? `${all.slice(0, 3).join(", ")} +${all.length - 3} more`
      : all.join(", ");
  };
  return [
    `id ${entryId(v)}`,
    showDate(v.date),
    entryName(shown, v),
    rupees(v.totalPaise),
    `debit ${names("debit")} / credit ${names("credit")}`,
    v.narration !== "" && `narration ${shown.text(v.narration, 150)}`,
    v.cancelled && "CANCELLED (not in totals)",
    v.optional && "OPTIONAL (not in totals)",
  ]
    .filter(Boolean)
    .join(" | ");
}

async function findVoucherType(call: Call, company: string, name: string): Promise<string> {
  const types = await call.tally.voucherTypes(company);
  const wanted = name.replace(/\s*(vouchers?|entry|entries)$/i, "") || name;
  return findNamed(call, types, wanted, "voucher type").name;
}

/** Said when the words searched for are not part of any ledger's name. */
async function noLedgerNamed(call: Call, company: string, text: string): Promise<string | false> {
  const ledgers = await call.tally.ledgers(company);
  const wanted = text.toLowerCase();
  const names = ledgers.flatMap((l) => [l.name, ...l.aliases]);
  if (names.some((n) => call.shown.clean(n).toLowerCase().includes(wanted))) return false;
  const near = nearNames(
    call,
    text,
    ledgers.map((l) => l.name),
  ).map((n) => call.shown.text(n));
  return (
    `No ledger name contains "${call.shown.clean(text)}". ` +
    (near.length > 0
      ? `If a party was meant, it may be ${near.join(" or ")}: search with "ledger".`
      : "If a party was meant, it is not in the books: tell the user instead of searching again.")
  );
}

const searchVouchers: Tool = {
  name: "search_vouchers",
  title: "Search entries",
  description:
    "Find vouchers (entries) by period, ledger or party, type, amount or words, with totals. " +
    "Without a period it searches this financial year. Ask for several years only if the user " +
    'wants them: that is slow for Tally. For the latest entries give "order": "newest". ' +
    'Example: {"ledger": "Rent", "period": "last quarter"}.',
  write: false,
  annotations: readOnly,
  properties: {
    ...periodFields,
    ledger: textField("Ledger or party name."),
    voucher_type: textField(
      "For example Payment, Receipt, Journal, Contra, Sales, Purchase, Credit Note.",
    ),
    text: textField(
      'Words in the narration, number, reference or ledger names. For one party, use "ledger".',
    ),
    amount: textField("Exact voucher total in rupees."),
    min_amount: textField("Smallest total."),
    max_amount: textField("Largest total."),
    order: choiceField(["oldest", "newest"], '"oldest" first if left out.'),
    company: companyField,
    page: pageField,
  },
  required: [],
  async run(args, call) {
    const range = args.range(call.today);
    const page = args.page();
    const exact = args.amount("amount", true);
    const min = args.amount("min_amount", true) ?? exact;
    const max = args.amount("max_amount", true) ?? exact;
    const text = args.text("text");
    const ledgerName = args.text("ledger");
    const typeName = args.text("voucher_type");
    const order =
      args.choice("order", {
        oldest: ["old", "asc", "oldestfirst"],
        newest: ["new", "latest", "recent", "desc", "newestfirst"],
      }) ?? "oldest";
    const company = await findCompany(call, args.text("company"));
    const name = company.name;
    const ledger =
      ledgerName === undefined ? undefined : (await findLedger(call, name, ledgerName)).name;
    const voucherType =
      typeName === undefined ? undefined : await findVoucherType(call, name, typeName);
    const query = {
      ...range,
      ...(ledger === undefined ? {} : { ledger }),
      ...(voucherType === undefined ? {} : { voucherType }),
      ...(text === undefined ? {} : { text, view: (v: string) => call.shown.clean(v) }),
      ...(min === undefined ? {} : { minPaise: min }),
      ...(max === undefined ? {} : { maxPaise: max }),
      limit: Number.MAX_SAFE_INTEGER,
      allMatches: true,
      order: order === "newest" ? ("newestFirst" as const) : ("oldestFirst" as const),
    };
    const found = await call.tally.searchVouchers(name, query, call.read);
    const { shown } = call;
    // Often a party that is not in the books: say so, or the same search is tried again.
    const noLedger =
      text !== undefined && ledger === undefined && (found.total === 0 || !found.complete)
        ? await noLedgerNamed(call, name, text)
        : false;
    if (found.total === 0) {
      return lines(
        !found.complete && partial(found.covered),
        `No entries found in ${shown.text(name)}, ${span(range)}, with these filters.`,
        noLedger,
        company.lastEntry !== "" &&
          `The newest entry in this company is dated ${showDate(company.lastEntry)}.`,
      );
    }
    let total = 0;
    let debit = 0;
    let credit = 0;
    for (const v of found.vouchers) {
      if (v.cancelled || v.optional) continue;
      total += v.totalPaise;
      for (const line of v.lines) {
        if (line.ledger !== ledger) continue;
        if (line.side === "debit") debit += line.amountPaise;
        else credit += line.amountPaise;
      }
    }
    const { rows, footer } = paginate(found.vouchers, page, "entries");
    return lines(
      !found.complete && partial(found.covered),
      noLedger,
      found.complete
        ? `${found.total} entries in ${shown.text(name)}, ${span(range)}, ${order} first. ` +
            `Their totals add up to ${rupees(total)}.`
        : `${found.total} entries found so far in ${shown.text(name)}, ${order} first. They add up ` +
            `to ${rupees(total)}, which is NOT the total for ${span(range)}.`,
      ledger !== undefined &&
        `On ${shown.text(ledger)} in these entries: debit ${rupees(debit)}, credit ${rupees(credit)}.`,
      ...rows.map((v) => voucherRow(call, v)),
      footer,
      DATA_NOTE,
    );
  },
};

function lineDetail(call: Call, line: VoucherLine | VoucherDetail["lines"][number]): string[] {
  const { shown } = call;
  const out = [`- ${line.side} ${shown.text(line.ledger)}: ${rupees(line.amountPaise)}`];
  if (line.bank) {
    const b = line.bank;
    out.push(
      [
        `    paid by ${b.transactionType}`,
        b.instrumentNumber && `number ${shown.text(b.instrumentNumber)}`,
        b.instrumentDate && `dated ${showDate(b.instrumentDate)}`,
        b.bankName && `bank ${shown.text(b.bankName)}`,
      ]
        .filter(Boolean)
        .join(", "),
    );
  }
  for (const bill of line.bills ?? []) {
    out.push(
      `    bill ${shown.text(bill.name ?? "")} (${bill.type}): ${rupees(bill.amountPaise)}` +
        (bill.dueDate ? `, due ${showDate(bill.dueDate)}` : ""),
    );
  }
  return out;
}

export function describeVoucher(call: Call, v: VoucherDetail, state?: string): string {
  const { shown } = call;
  return lines(
    `id ${entryId(v)}`,
    `voucher ${entryName(shown, v)} dated ${showDate(v.date)}`,
    v.cancelled && "This entry is CANCELLED.",
    v.optional && "This entry is OPTIONAL: it is not in the books yet.",
    ...(v.voucher?.party
      ? partyText(call, v.voucher, state)
      : [v.party !== "" && `party: ${shown.text(v.party)}`]),
    ...v.lines.flatMap((line) => lineDetail(call, line)),
    v.voucher?.items && "Items (their value is in the ledger lines above):",
    ...itemText(call, v.voucher?.items),
    `total ${rupees(v.totalPaise)}`,
    v.voucher?.referenceDate && `reference date: ${showDate(v.voucher.referenceDate)}`,
    v.gstUncertain &&
      "Tally marks this entry GST-uncertain: it is left out of GST returns until corrected in Tally.",
    v.narration !== "" && `narration: ${shown.text(v.narration, 1000)}`,
    v.reference !== "" && `reference: ${shown.text(v.reference)}`,
    v.voucher
      ? undefined
      : `It cannot be edited here (it has ${v.unsupported.join(", ") || "details this app cannot keep"}); edit it in Tally.`,
  );
}

const getVoucher: Tool = {
  name: "get_voucher",
  title: "Show one entry",
  description:
    'One voucher in full. Give the id from a search, like {"id": "2026-04-01:0000a1b2"}, or ' +
    '{"voucher_number": "12", "voucher_type": "Payment"}.',
  write: false,
  annotations: readOnly,
  properties: {
    id: textField("Entry id from search_vouchers or get_ledger_statement."),
    voucher_number: textField("Voucher number, if there is no id."),
    voucher_type: textField("Payment, Receipt, Journal, Sales, ..."),
    period: periodFields.period,
    company: companyField,
  },
  required: [],
  async run(args, call) {
    const id = args.text("id");
    const number = args.text("voucher_number");
    const typeName = args.text("voucher_type");
    const range = args.has("period") ? args.range(call.today) : undefined;
    if (id === undefined && number === undefined) {
      throw new ToolError('Give "id" from search_vouchers, or "voucher_number".');
    }
    const company = (await findCompany(call, args.text("company"))).name;
    const describe = async (entry: string): Promise<string> => {
      const found = await findVoucherById(call, company, entry);
      let state: string | undefined;
      if (call.shown.hide && found.voucher?.party) {
        state = (await call.tally.companyTaxInfo(company)).state || undefined;
      }
      return lines(describeVoucher(call, found, state), DATA_NOTE);
    };
    if (id !== undefined) return describe(id);
    const period = range ?? financialYear(financialYearStart(call.today));
    const voucherType =
      typeName === undefined ? undefined : await findVoucherType(call, company, typeName);
    const found = await call.tally.searchVouchers(
      company,
      {
        ...period,
        ...(voucherType === undefined ? {} : { voucherType }),
        text: number ?? "",
        view: (v) => call.shown.clean(v),
        limit: Number.MAX_SAFE_INTEGER,
        allMatches: true,
      },
      call.read,
    );
    const matches = found.vouchers.filter((v) => call.shown.clean(v.voucherNumber) === number);
    const [only, second] = matches;
    if (!found.complete && (!only || !second)) {
      // Another entry with this number could be in the part not read.
      return lines(
        partial(found.covered),
        ...matches.map((v) => voucherRow(call, v)),
        matches.length > 0 && DATA_NOTE,
      );
    }
    if (!only) {
      throw new ToolError(
        `No voucher number "${number}" from ${span(period)}. Give "period", or use search_vouchers.`,
      );
    }
    if (second) {
      return lines(
        `Several vouchers have number "${number}". Call get_voucher again with one id:`,
        ...matches.slice(0, 20).map((v) => voucherRow(call, v)),
        DATA_NOTE,
      );
    }
    return describe(entryId(only));
  },
};

export const READ_TOOLS: Tool[] = [
  tallyStatus,
  findMaster,
  getReport,
  getLedgerStatement,
  getOutstanding,
  searchVouchers,
  getVoucher,
];
