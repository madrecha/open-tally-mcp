/**
 * A stand-in for TallyPrime for tests, with synthetic data. It copies what was observed in the
 * real one, traps included (see docs/tally-notes.md), and understands only what this package sends.
 */
import { dueDate } from "./parse.ts";
import { compactDate, isoDate, signedPaise } from "./values.ts";
import { child, childText, children, escapeXml, parseXml, type XmlNode } from "./xml.ts";

export interface FakeLine {
  ledger: string;
  /** Signed paise: negative is debit. */
  amount: number;
  bank?: Record<string, string>;
  bills?: { type: string; name: string; amount: number; period: string }[];
  /** Other elements of the line, as XML, such as GST rate details. */
  extra?: string;
}

export interface FakeVoucher {
  masterId: number;
  alterId: number;
  remoteId: string;
  date: string;
  /** Tally keeps its own copy of the date; an alter that leaves it out does not move it. */
  effectiveDate?: string;
  type: string;
  number: string;
  narration: string;
  reference: string;
  lines: FakeLine[];
  /** Raw XML for fields the package does not write, such as stock lines. */
  extra?: string;
}

export interface FakeLedger {
  masterId: number;
  alterId: number;
  name: string;
  group: string;
  opening: number;
  /** Other elements, kept as received. */
  fields: Record<string, string>;
}

export interface Fault {
  /** Apply to this kind of request only; default any. */
  on?: "import" | "export";
  /** Reply late. The request is still carried out, so a short client timeout loses the reply. */
  delayMs?: number;
  /** Do not carry the request out. */
  ignore?: boolean;
  /** Send this instead of the normal reply. */
  reply?: string;
}

const LINE_FIELDS = new Set([
  "LEDGERNAME",
  "ISDEEMEDPOSITIVE",
  "AMOUNT",
  "BANKALLOCATIONS.LIST",
  "BILLALLOCATIONS.LIST",
]);
const COMPANY_GUID = "0f0f0f0f-0000-4000-8000-000000000001";

const GROUPS: [name: string, parent: string, revenue: boolean, debit: boolean][] = [
  ["Capital Account", "", false, false],
  ["Current Assets", "", false, true],
  ["Current Liabilities", "", false, false],
  ["Bank Accounts", "Current Assets", false, true],
  ["Cash-in-Hand", "Current Assets", false, true],
  ["Sundry Debtors", "Current Assets", false, true],
  ["Sundry Creditors", "Current Liabilities", false, false],
  ["Sales Accounts", "", true, false],
  ["Indirect Expenses", "", true, true],
  ["Indirect Incomes", "", true, false],
];

const VOUCHER_TYPES: [name: string, parent: string, numbering: string][] = [
  ["Contra", "Contra", "Automatic"],
  ["Journal", "Journal", "Manual"],
  ["Memorandum", "Memorandum", "Automatic"],
  ["Payment", "Payment", "Automatic"],
  ["Receipt", "Receipt", "Automatic"],
  ["Sales", "Sales", "Manual"],
];

const DEMO_LEDGERS: [name: string, group: string, opening: number][] = [
  ["Cash", "Cash-in-Hand", -5_000_00],
  ["HDFC Bank A/c", "Bank Accounts", -95_000_00],
  ["Capital", "Capital Account", 100_000_00],
  ["Asha Stores", "Sundry Debtors", 0],
  ["Bharat Supplies", "Sundry Creditors", 0],
  ["Rent", "Indirect Expenses", 0],
  ["Sales", "Sales Accounts", 0],
  ["वेतन खाता", "Indirect Expenses", 0],
];

const el = (name: string, value: string | number): string =>
  `<${name}>${escapeXml(String(value))}</${name}>`;

const amountText = (signed: number): string => {
  const digits = String(Math.abs(signed)).padStart(3, "0");
  return `${signed < 0 ? "-" : ""}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};

const allowedDay = (date: string): boolean => [1, 2, 31].includes(Number(date.slice(8)));

function render(node: XmlNode): string {
  const inner = node.children.length ? node.children.map(render).join("") : escapeXml(node.text);
  return `<${node.name}>${inner}</${node.name}>`;
}

interface Range {
  from: string;
  to: string;
}

export class FakeTally {
  companyName = "Demo Traders Pvt Ltd";
  companyOpen = true;
  educationMode = false;
  booksFrom = "2025-04-01";
  ledgers: FakeLedger[] = [];
  vouchers: FakeVoucher[] = [];
  /** Failed imports, which Tally keeps apart from the books. */
  exceptions: { remoteId: string; name: string }[] = [];
  faults: Fault[] = [];
  /** Closing stock; `value` in paise. */
  stock: { name: string; quantity: string; rate: string; value: number }[] = [];
  requests: string[] = [];
  #masterId = 100;
  #alterId = 1000;
  #server: ReturnType<typeof Bun.serve> | undefined;

  constructor() {
    for (const [name, group, opening] of DEMO_LEDGERS) this.addLedger(name, group, opening);
  }

  addLedger(name: string, group: string, opening = 0): FakeLedger {
    const ledger = {
      masterId: ++this.#masterId,
      alterId: ++this.#alterId,
      name,
      group,
      opening,
      fields: {},
    };
    this.ledgers.push(ledger);
    return ledger;
  }

  addVoucher(voucher: Partial<FakeVoucher> & Pick<FakeVoucher, "date" | "lines">): FakeVoucher {
    const full: FakeVoucher = {
      masterId: ++this.#masterId,
      alterId: ++this.#alterId,
      remoteId: "",
      type: "Journal",
      number: "",
      narration: "",
      reference: "",
      ...voucher,
    };
    this.vouchers.push(full);
    return full;
  }

  /** Changes a voucher's version as a person working in Tally would. */
  touch(voucher: FakeVoucher): void {
    voucher.alterId = ++this.#alterId;
  }

  guid(masterId: number): string {
    return `${COMPANY_GUID}-${masterId.toString(16).padStart(8, "0")}`;
  }

  /** Starts listening, by default on a free port, and returns the port. */
  start(port = 0): number {
    this.#server = Bun.serve({
      hostname: "127.0.0.1",
      port,
      fetch: (request) => this.#handle(request),
    });
    return this.#server.port ?? 0;
  }

  async stop(): Promise<void> {
    await this.#server?.stop(true);
  }

  async #handle(request: Request): Promise<Response> {
    const xml = Buffer.from(await request.arrayBuffer()).toString("utf16le");
    this.requests.push(xml);
    const isImport = xml.includes("<TALLYREQUEST>Import</TALLYREQUEST>");
    const at = this.faults.findIndex((f) => !f.on || (f.on === "import") === isImport);
    const fault = at < 0 ? undefined : this.faults.splice(at, 1)[0];
    let body = fault?.ignore ? "" : this.respond(xml);
    if (fault?.delayMs) await Bun.sleep(fault.delayMs);
    if (fault?.reply !== undefined) body = fault.reply;
    return new Response(Buffer.from(body, "utf16le"), {
      headers: { "Content-Type": "text/xml; charset=utf-16" },
    });
  }

  respond(xml: string): string {
    const envelope = child(parseXml(xml), "ENVELOPE");
    const header = child(envelope, "HEADER");
    const body = child(envelope, "BODY");
    const variables = child(child(body, "DESC"), "STATICVARIABLES");
    const company = childText(variables, "SVCURRENTCOMPANY");
    if (company && (company !== this.companyName || !this.companyOpen)) {
      return "<RESPONSE>Could not set the current company</RESPONSE>";
    }
    if (childText(header, "TALLYREQUEST") === "Import") {
      return this.#import(child(child(body, "DATA"), "TALLYMESSAGE"));
    }
    const period = this.#period(variables);
    const id = childText(header, "ID");
    const tdlMessage = child(child(child(body, "DESC"), "TDL"), "TDLMESSAGE");
    if (id === "OtmVouchers") return this.#voucherReport(childText(tdlMessage, "SYSTEM"), period);
    if (id === "Stock Summary") return this.#stockSummary();
    if (childText(header, "TYPE") === "Collection") {
      const tdl = child(child(child(body, "DESC"), "TDL"), "TDLMESSAGE");
      const type = childText(child(tdl, "COLLECTION"), "TYPE");
      return this.#collection(type, childText(tdl, "SYSTEM"), period);
    }
    if (id === "OtmPeriod") {
      return (
        `<DATA><ROW>${el("FROMDATE", compactDate(period.from))}` +
        `${el("TODATE", compactDate(period.to))}` +
        `${el("EDUCATION", this.educationMode ? "Yes" : "No")}</ROW></DATA>`
      );
    }
    if (id === "Balance Sheet") return this.#report("BS", false, period.to);
    if (id === "Profit and Loss") return this.#report("PL", true, period.to);
    return "<RESPONSE>Unknown Request, cannot be processed</RESPONSE>";
  }

  #lastEntry(): string {
    return this.vouchers.reduce((max, v) => (v.date > max ? v.date : max), "");
  }

  #period(variables: XmlNode | undefined): Range {
    const read = (name: string, fallback: string): string => {
      const date = isoDate(childText(variables, name));
      // Education mode silently ignores other days.
      const usable = date !== "" && (!this.educationMode || allowedDay(date));
      return usable ? date : fallback;
    };
    return {
      from: read("SVFROMDATE", this.booksFrom),
      to: read("SVTODATE", this.#lastEntry() || this.booksFrom),
    };
  }

  /** Signed balance of a ledger after all entries before `date`, or including that day. */
  balance(ledger: FakeLedger, date: string, including: boolean): number {
    let total = ledger.opening;
    for (const v of this.vouchers) {
      if (v.type === "Memorandum" || v.date > date || (!including && v.date === date)) continue;
      for (const line of v.lines) if (line.ledger === ledger.name) total += line.amount;
    }
    return total;
  }

  #collection(type: string, filter: string, period: Range): string {
    let items = "";
    if (type === "Company" && this.companyOpen) {
      const last = this.#lastEntry();
      items =
        `<COMPANY NAME="${escapeXml(this.companyName)}">${el("GUID", COMPANY_GUID)}` +
        `${el("BOOKSFROM", compactDate(this.booksFrom))}` +
        `${el("ENDINGAT", last ? compactDate(last) : "")}</COMPANY>`;
    } else if (type === "Ledger") {
      const masterId = /\$MasterID = (\d+)/.exec(filter)?.[1];
      items = this.ledgers
        .filter((l) => masterId === undefined || l.masterId === Number(masterId))
        .map((l) => this.#ledgerXml(l, period))
        .join("");
    } else if (type === "Group") {
      items = GROUPS.map(
        ([name, parent, revenue, debit], i) =>
          `<GROUP NAME="${escapeXml(name)}">${el("PARENT", parent)}${el("GUID", this.guid(i + 1))}` +
          `${el("ISREVENUE", revenue ? "Yes" : "No")}` +
          `${el("ISDEEMEDPOSITIVE", debit ? "Yes" : "No")}</GROUP>`,
      ).join("");
    } else if (type === "VoucherType") {
      items = VOUCHER_TYPES.map(
        ([name, parent, numbering]) =>
          `<VOUCHERTYPE NAME="${name}">${el("PARENT", parent)}` +
          `${el("NUMBERINGMETHOD", numbering)}</VOUCHERTYPE>`,
      ).join("");
    } else if (type === "Voucher") {
      items = this.vouchers
        .filter((v) => v.date >= period.from && v.date <= period.to && this.#matches(v, filter))
        .map((v) => this.#voucherXml(v))
        .join("");
    } else if (type === "Bill") {
      items = this.#bills(period.to);
    }
    return (
      "<ENVELOPE><BODY><DESC><CMPINFO><LEDGER>0</LEDGER></CMPINFO></DESC>" +
      `<DATA><COLLECTION>${items}</COLLECTION></DATA></BODY></ENVELOPE>`
    );
  }

  #matches(v: FakeVoucher, filter: string): boolean {
    const quoted = (field: string): string | undefined =>
      new RegExp(`\\$${field} = "([^"]*)"`).exec(filter)?.[1];
    const guid = quoted("Guid");
    const remote = quoted("RemoteGUID");
    const type = quoted("VoucherTypeName");
    const from = />= "(\d{8})"/.exec(filter)?.[1];
    const to = /<= "(\d{8})"/.exec(filter)?.[1];
    const date = compactDate(v.date);
    return (
      (guid === undefined || this.guid(v.masterId) === guid) &&
      (remote === undefined || v.remoteId === remote) &&
      (type === undefined || v.type === type) &&
      (from === undefined || date >= from) &&
      (to === undefined || date <= to)
    );
  }

  #voucherReport(filter: string, period: Range): string {
    const rows = this.vouchers
      .filter((v) => v.date >= period.from && v.date <= period.to && this.#matches(v, filter))
      .map((v) => {
        const lines = v.lines
          .map((l) => `<E>${el("L", l.ledger)}${el("X", amountText(l.amount))}</E>`)
          .join("");
        return (
          `<V>${el("D", compactDate(v.date))}${el("G", this.guid(v.masterId))}` +
          `${el("M", v.masterId)}${el("A", v.alterId)}${el("T", v.type)}${el("N", v.number)}` +
          `${el("P", v.lines[0]?.ledger ?? "")}${el("R", v.narration)}${el("F", v.reference)}` +
          `<C>No</C><O>No</O>${lines}</V>`
        );
      });
    return `<DATA>${rows.join("")}</DATA>`;
  }

  #stockSummary(): string {
    const lines = this.stock.map(
      (item) =>
        `<DSPACCNAME>${el("DSPDISPNAME", item.name)}</DSPACCNAME><DSPSTKINFO><DSPSTKCL>` +
        `${el("DSPCLQTY", item.quantity)}${el("DSPCLRATE", item.rate)}` +
        `${el("DSPCLAMTA", item.value === 0 ? "" : amountText(-item.value))}` +
        "</DSPSTKCL></DSPSTKINFO>",
    );
    return `<ENVELOPE>${lines.join("")}</ENVELOPE>`;
  }

  #ledgerXml(l: FakeLedger, period: Range): string {
    return (
      `<LEDGER NAME="${escapeXml(l.name)}">${el("PARENT", l.group)}` +
      `${el("GUID", this.guid(l.masterId))}` +
      `${el("MASTERID", l.masterId)}${el("ALTERID", l.alterId)}` +
      `${el("OPENINGBALANCE", amountText(this.balance(l, period.from, false)))}` +
      `${el("CLOSINGBALANCE", amountText(this.balance(l, period.to, true)))}` +
      Object.values(l.fields).join("") +
      `<LANGUAGENAME.LIST><NAME.LIST>${el("NAME", l.name)}</NAME.LIST></LANGUAGENAME.LIST></LEDGER>`
    );
  }

  #voucherXml(v: FakeVoucher): string {
    const lines = v.lines.map((line) => {
      const bank = line.bank
        ? Object.entries(line.bank)
            .map(([k, value]) => el(k, value))
            .join("")
        : "   ";
      const bills = (line.bills ?? [])
        .map(
          (b) =>
            `<BILLALLOCATIONS.LIST>${el("NAME", b.name)}${el("BILLTYPE", b.type)}` +
            `${el("BILLCREDITPERIOD", b.period)}${el("AMOUNT", amountText(b.amount))}` +
            "</BILLALLOCATIONS.LIST>",
        )
        .join("");
      return (
        `<ALLLEDGERENTRIES.LIST>${el("LEDGERNAME", line.ledger)}` +
        `${el("ISDEEMEDPOSITIVE", line.amount < 0 ? "Yes" : "No")}` +
        `${el("AMOUNT", amountText(line.amount))}` +
        `<BANKALLOCATIONS.LIST>${bank}</BANKALLOCATIONS.LIST>${bills}${line.extra ?? ""}` +
        "</ALLLEDGERENTRIES.LIST>"
      );
    });
    return (
      `<VOUCHER REMOTEID="${escapeXml(v.remoteId || this.guid(v.masterId))}">` +
      `${el("DATE", compactDate(v.date))}` +
      `${el("EFFECTIVEDATE", compactDate(v.effectiveDate ?? v.date))}${el("GUID", this.guid(v.masterId))}` +
      `${el("MASTERID", ` ${v.masterId}`)}${el("ALTERID", ` ${v.alterId}`)}` +
      `${el("VOUCHERTYPENAME", v.type)}${el("VOUCHERNUMBER", v.number)}` +
      `${el("PARTYLEDGERNAME", v.lines[0]?.ledger ?? "")}${el("NARRATION", v.narration)}` +
      `${el("REFERENCE", v.reference)}${el("REMOTEGUID", v.remoteId)}` +
      "<ISCANCELLED>No</ISCANCELLED><ISOPTIONAL>No</ISOPTIONAL>" +
      `${v.extra ?? ""}${lines.join("")}</VOUCHER>`
    );
  }

  #bills(asOf: string): string {
    const bills = new Map<
      string,
      { party: string; name: string; date: string; due: string; amount: number }
    >();
    for (const v of this.vouchers.toSorted((a, b) => a.date.localeCompare(b.date))) {
      if (v.date > asOf) continue;
      for (const line of v.lines) {
        for (const bill of line.bills ?? []) {
          const key = `${line.ledger}\n${bill.name}`;
          const existing = bills.get(key);
          if (existing) existing.amount += bill.amount;
          else {
            bills.set(key, {
              party: line.ledger,
              name: bill.name,
              date: v.date,
              due: dueDate(bill.period, v.date),
              amount: bill.amount,
            });
          }
        }
      }
    }
    return [...bills.values()]
      .filter((b) => b.amount !== 0)
      .map(
        (b) =>
          `<BILL NAME="${escapeXml(b.name)}">${el("PARENT", b.party)}` +
          `${el("BILLDATE", compactDate(b.date))}` +
          `${el("BILLCREDITPERIOD", b.due ? compactDate(b.due) : "")}` +
          `${el("CLOSINGBALANCE", amountText(b.amount))}</BILL>`,
      )
      .join("");
  }

  #report(prefix: "BS" | "PL", revenue: boolean, asOf: string): string {
    const primary = (group: string): string => {
      const parent = GROUPS.find(([name]) => name === group)?.[1];
      return parent ? primary(parent) : group;
    };
    const totals = new Map<string, number>();
    let profit = 0;
    for (const ledger of this.ledgers) {
      const group = primary(ledger.group);
      const isRevenue = GROUPS.find(([name]) => name === group)?.[2] ?? false;
      const amount = this.balance(ledger, asOf, true);
      if (isRevenue) profit += amount;
      if (isRevenue === revenue) totals.set(group, (totals.get(group) ?? 0) + amount);
    }
    // The real Profit and Loss has no line for its result; the Balance Sheet carries it.
    if (!revenue) totals.set("Profit & Loss A/c", profit);
    const tag = `${prefix}AMT`;
    const lines = [...totals].map(([name, amount]) => {
      const account = `<DSPACCNAME>${el("DSPDISPNAME", name)}</DSPACCNAME>`;
      const label = prefix === "BS" ? `<BSNAME>${account}</BSNAME>` : account;
      const main = el("BSMAINAMT", amount === 0 ? "" : amountText(amount));
      const line = `${label}<${tag}><${prefix}SUBAMT></${prefix}SUBAMT>${main}</${tag}>`;
      if (!revenue) return line;
      // The parts of a Profit and Loss line follow it, with the amount in the other column.
      const parts = this.ledgers
        .filter((ledger) => primary(ledger.group) === name)
        .map((ledger) => {
          const part = this.balance(ledger, asOf, true);
          if (part === 0) return "";
          return (
            `<DSPACCNAME>${el("DSPDISPNAME", ledger.name)}</DSPACCNAME>` +
            `<${tag}>${el(`${prefix}SUBAMT`, amountText(part))}<BSMAINAMT></BSMAINAMT></${tag}>`
          );
        });
      return line + parts.join("");
    });
    return `<ENVELOPE>${lines.join("")}</ENVELOPE>`;
  }

  // ---- import ----

  #import(message: XmlNode | undefined): string {
    const result = { CREATED: 0, ALTERED: 0, DELETED: 0, ERRORS: 0, EXCEPTIONS: 0, LASTVCHID: 0 };
    let error = "";
    const node = message?.children[0];
    if (node?.name === "VOUCHER") error = this.#importVoucher(node, result);
    else if (node?.name === "LEDGER") error = this.#importLedger(node, result);
    const counts = Object.entries(result)
      .map(([k, v]) => el(k, v))
      .join("");
    return (
      "<ENVELOPE><BODY><DATA>" +
      (error ? el("LINEERROR", error) : "") +
      `<IMPORTRESULT>${counts}</IMPORTRESULT></DATA></BODY></ENVELOPE>`
    );
  }

  #importVoucher(node: XmlNode, result: Record<string, number>): string {
    const action = node.attrs.ACTION ?? "Create";
    const tagged = node.attrs.TAGNAME === "Master ID";
    const remoteId = node.attrs.REMOTEID ?? "";
    let existing: FakeVoucher | undefined;
    if (tagged) {
      existing = this.vouchers.find(
        (v) =>
          v.masterId === Number(node.attrs.TAGVALUE) && compactDate(v.date) === node.attrs.DATE,
      );
    } else if (remoteId) {
      // An entry made inside Tally is not found by its GUID, except to delete it.
      existing = this.vouchers.find(
        (v) =>
          v.remoteId === remoteId ||
          (action === "Delete" && !v.remoteId && this.guid(v.masterId) === remoteId),
      );
    }

    if (action === "Delete") {
      const failed = this.exceptions.findIndex((e) => remoteId !== "" && e.remoteId === remoteId);
      if (existing) this.vouchers.splice(this.vouchers.indexOf(existing), 1);
      else if (failed >= 0) this.exceptions.splice(failed, 1);
      else {
        result.ERRORS = 1;
        return "Voucher does not exist!";
      }
      result.DELETED = 1;
      result.LASTVCHID = existing?.masterId ?? 0;
      return "";
    }

    const lines = children(node, "ALLLEDGERENTRIES.LIST").map((entry): FakeLine => {
      const bank = child(entry, "BANKALLOCATIONS.LIST");
      const extra = entry.children
        .filter((c) => !LINE_FIELDS.has(c.name))
        .map(render)
        .join("");
      return {
        ...(extra ? { extra } : {}),
        ledger: childText(entry, "LEDGERNAME"),
        amount: signedPaise(childText(entry, "AMOUNT")),
        ...(bank ? { bank: Object.fromEntries(bank.children.map((c) => [c.name, c.text])) } : {}),
        bills: children(entry, "BILLALLOCATIONS.LIST").map((b) => ({
          type: childText(b, "BILLTYPE"),
          name: childText(b, "NAME"),
          amount: signedPaise(childText(b, "AMOUNT")),
          period: childText(b, "BILLCREDITPERIOD"),
        })),
      };
    });
    const missing = lines.find((l) => !this.ledgers.some((x) => x.name === l.ledger));
    const unbalanced = lines.reduce((sum, l) => sum + l.amount, 0) !== 0;
    const date = isoDate(childText(node, "DATE"));
    const badDate = this.educationMode && !allowedDay(date);
    let problem = "";
    if (missing) problem = `Ledger '${missing.ledger}' does not exist!`;
    else if (unbalanced) problem = "Voucher totals do not match!";
    if (problem || (badDate && !existing)) {
      // A failed new voucher is kept as an exception; a failed alter is only refused.
      if (existing) result.ERRORS = 1;
      else {
        result.EXCEPTIONS = 1;
        this.exceptions.push({ remoteId, name: "" });
      }
      return problem || "Voucher date is missing";
    }

    const type = childText(node, "VOUCHERTYPENAME");
    const fields = {
      type,
      narration: childText(node, "NARRATION"),
      reference: childText(node, "REFERENCE"),
      lines,
    };
    const effective = isoDate(childText(node, "EFFECTIVEDATE"));
    if (existing) {
      existing.effectiveDate = effective || (existing.effectiveDate ?? existing.date);
      // Education mode reports success but keeps the old date.
      Object.assign(existing, fields, badDate ? {} : { date });
      existing.number = childText(node, "VOUCHERNUMBER") || existing.number;
      this.touch(existing);
      result.ALTERED = 1;
      result.LASTVCHID = existing.masterId;
      return "";
    }
    const automatic = VOUCHER_TYPES.find(([name]) => name === type)?.[2] === "Automatic";
    const added = this.addVoucher({
      ...fields,
      date,
      ...(effective ? { effectiveDate: effective } : {}),
      remoteId: tagged ? "" : remoteId,
      number: automatic
        ? String(this.vouchers.filter((v) => v.type === type).length + 1)
        : childText(node, "VOUCHERNUMBER"),
    });
    const failed = this.exceptions.findIndex((e) => remoteId !== "" && e.remoteId === remoteId);
    if (failed >= 0) {
      this.exceptions.splice(failed, 1);
      result.ALTERED = 1;
    } else result.CREATED = 1;
    result.LASTVCHID = added.masterId;
    return "";
  }

  #importLedger(node: XmlNode, result: Record<string, number>): string {
    const action = node.attrs.ACTION ?? "Create";
    const current = node.attrs.NAME ?? "";
    const existing = this.ledgers.find((l) => l.name.toLowerCase() === current.toLowerCase());
    if (action === "Delete") {
      // The real Tally crashed on a Delete without a NAME.LIST.
      if (!child(node, "NAME.LIST")) throw new Error("Memory Access Violation");
      const failed = this.exceptions.findIndex((e) => e.name === current);
      if (failed >= 0) this.exceptions.splice(failed, 1);
      else if (!existing) {
        result.ERRORS = 1;
        return "Item does not exist!";
      } else if (this.vouchers.some((v) => v.lines.some((l) => l.ledger === existing.name))) {
        result.ERRORS = 1;
        return "Cannot be deleted!";
      } else this.ledgers.splice(this.ledgers.indexOf(existing), 1);
      result.DELETED = 1;
      return "";
    }
    const name = childText(child(node, "NAME.LIST"), "NAME") || current;
    const group = childText(node, "PARENT") || existing?.group || "";
    if (!GROUPS.some(([g]) => g.toLowerCase() === group.toLowerCase())) {
      result.EXCEPTIONS = 1;
      this.exceptions.push({ remoteId: "", name });
      return `Group '${group}' does not exist!`;
    }
    // Create on an existing name alters it, and Alter on a missing one creates it.
    const ledger = existing ?? this.addLedger(name, group);
    result[existing ? "ALTERED" : "CREATED"] = 1;
    if (existing) ledger.alterId = ++this.#alterId;
    for (const v of this.vouchers) {
      for (const line of v.lines) if (line.ledger === ledger.name) line.ledger = name;
    }
    ledger.name = name;
    ledger.group = group;
    const opening = childText(node, "OPENINGBALANCE");
    if (opening) ledger.opening = signedPaise(opening);
    // As in Tally, a list of dated records replaces the whole list.
    const sent = new Map<string, string>();
    for (const c of node.children) {
      if (["NAME.LIST", "PARENT", "OPENINGBALANCE"].includes(c.name)) continue;
      sent.set(c.name, (sent.get(c.name) ?? "") + render(c));
    }
    for (const [key, value] of sent) ledger.fields[key] = value;
    return "";
  }
}
