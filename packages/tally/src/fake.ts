/**
 * A stand-in for TallyPrime for tests, with synthetic data. It copies what was observed in the
 * real one, traps included (see docs/tally-notes.md), and understands only what this package sends.
 */
import { dueDate } from "./parse.ts";
import { tdlString } from "./xml.ts";
import { compactDate, isoDate, signedPaise } from "./values.ts";
import {
  child,
  childText,
  children,
  decodeXml,
  escapeXml,
  parseXml,
  rawChildren,
  rawElements,
  type XmlNode,
} from "./xml.ts";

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
  /** Set for an invoice. `lines` then holds every posting, as Tally's AllLedgerEntries do. */
  invoice?: FakeInvoice;
}

export interface FakeInvoice {
  /** `LEDGERENTRIES.LIST` elements as XML. */
  ledgers: string[];
  /** `ALLINVENTORYENTRIES.LIST` elements as XML. */
  items: string[];
  /** Other header elements as XML, by name. Tally keeps those an alter leaves out. */
  header: Record<string, string>;
  /** Tally stores this with the voucher: correcting a master later does not clear it. */
  uncertain: boolean;
}

export interface FakeStockItem {
  masterId: number;
  alterId: number;
  name: string;
  aliases: string[];
  /** Elements by name, as XML, such as PARENT, BASEUNITS and GSTDETAILS.LIST. */
  fields: Record<string, string>;
}

export interface FakeUnit {
  name: string;
  decimalPlaces: number;
  uqc: string;
  compound?: boolean;
}

export interface FakeGstSettings {
  on: boolean;
  inventory: boolean;
  integrated: boolean;
  batches: boolean;
  godowns: boolean;
  billWise: boolean;
  state: string;
  gstin: string;
  registrationType: string;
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
  ["Purchase Accounts", "", true, true],
  ["Duties & Taxes", "Current Liabilities", false, false],
];

const VOUCHER_TYPES: [name: string, parent: string, numbering: string][] = [
  ["Contra", "Contra", "Automatic"],
  ["Journal", "Journal", "Manual"],
  ["Memorandum", "Memorandum", "Automatic"],
  ["Payment", "Payment", "Automatic"],
  ["Receipt", "Receipt", "Automatic"],
  ["Sales", "Sales", "Manual"],
  ["Purchase", "Purchase", "Manual"],
  ["Credit Note", "Credit Note", "Manual"],
  ["Debit Note", "Debit Note", "Manual"],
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

/** How Tally writes "no value"; the control reference is part of the text. */
const NOT_APPLICABLE = "&#4; Not Applicable";

/** A GST record as Tally holds it, CGST and SGST being half the rate each. */
export function fakeGstDetails(
  rate: number,
  options: { from?: string; taxability?: string; cess?: boolean } = {},
): string {
  const { from = "20250401", taxability = "Taxable", cess = true } = options;
  const row = (head: string, value: number): string =>
    `<RATEDETAILS.LIST>${el("GSTRATEDUTYHEAD", head)}` +
    "<GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE>" +
    `<GSTRATE> ${value}</GSTRATE></RATEDETAILS.LIST>`;
  return (
    `<GSTDETAILS.LIST>${el("APPLICABLEFROM", from)}${el("TAXABILITY", taxability)}` +
    "<SRCOFGSTDETAILS>Specify Details Here</SRCOFGSTDETAILS><STATEWISEDETAILS.LIST>" +
    `<STATENAME>&#4; Any</STATENAME>${row("CGST", rate / 2)}${row("SGST/UTGST", rate / 2)}` +
    row("IGST", rate) +
    (cess
      ? "<RATEDETAILS.LIST><GSTRATEDUTYHEAD>Cess</GSTRATEDUTYHEAD>" +
        `<GSTRATEVALUATIONTYPE>${NOT_APPLICABLE}</GSTRATEVALUATIONTYPE></RATEDETAILS.LIST>`
      : "") +
    "</STATEWISEDETAILS.LIST></GSTDETAILS.LIST>"
  );
}

export function fakeHsnDetails(code: string, from = "20250401", description = ""): string {
  return (
    `<HSNDETAILS.LIST>${el("APPLICABLEFROM", from)}${el("HSNCODE", code)}` +
    `${description ? el("HSN", description) : ""}` +
    "<SRCOFHSNDETAILS>Specify Details Here</SRCOFHSNDETAILS></HSNDETAILS.LIST>"
  );
}

const hasCess = (gstDetails: string): boolean =>
  rawElements(gstDetails, "RATEDETAILS.LIST").some((row) => {
    if (!/<GSTRATEDUTYHEAD>Cess</.test(row)) return false;
    const type = /<GSTRATEVALUATIONTYPE>([^<]*)</.exec(row)?.[1]?.trim() ?? "";
    // The words without the control reference are not accepted.
    return type !== "" && type !== "Not Applicable";
  });

const textOf = (xml: string, name: string): string => {
  const found = new RegExp(`<${name.replaceAll(".", "\\.")}(?: [^<>]*)?>([^<]*)<`).exec(xml)?.[1];
  return found === undefined ? "" : decodeXml(found.replace(/^&#4; /, ""));
};

const without = (xml: string, name: string): string => {
  let out = xml;
  for (const found of rawElements(xml, name)) out = out.replace(found, "");
  return out;
};

const inner = (element: string): string =>
  element.slice(element.indexOf(">") + 1, element.lastIndexOf("</"));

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
  gst: FakeGstSettings = {
    on: true,
    inventory: true,
    integrated: false,
    batches: false,
    godowns: false,
    billWise: true,
    state: "Karnataka",
    gstin: "29AAAPA1234A1Z5",
    registrationType: "Regular",
  };
  stockItems: FakeStockItem[] = [];
  /** How each voucher type is numbered, by name; a test may change it. */
  numbering: Record<string, string> = Object.fromEntries(
    VOUCHER_TYPES.map(([name, , method]) => [name, method]),
  );
  stockGroups: { masterId: number; name: string; parent: string }[] = [];
  units: FakeUnit[] = [];
  /** Identifiers of deleted vouchers, which Tally remembers. */
  #deleted = new Set<string>();
  /** Closing stock of the Stock Summary report, set directly; `value` in paise. */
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

  addStockGroup(name: string, parent = ""): void {
    this.stockGroups.push({ masterId: ++this.#masterId, name, parent });
  }

  addUnit(name: string, options: Partial<Omit<FakeUnit, "name">> = {}): FakeUnit {
    const unit = { name, decimalPlaces: 2, uqc: "NOS-NUMBERS", ...options };
    this.units.push(unit);
    return unit;
  }

  /** `fields` are XML elements by name; see `fakeGstDetails`. */
  addStockItem(name: string, fields: Record<string, string> = {}): FakeStockItem {
    const item = {
      masterId: ++this.#masterId,
      alterId: ++this.#alterId,
      name,
      aliases: [],
      fields,
    };
    this.stockItems.push(item);
    return item;
  }

  /**
   * Made-up GST masters for invoice tests, not there by default. Units "Nos" and "Kg", stock group
   * "Electronics", items "Widget" (18%, opening 10 at 100.00) and "Gadget" (5%), ledgers
   * "Sales", "Purchase" (no GST details), "Consulting Income" and "Repair Charges" (18%),
   * "CGST", "SGST", "IGST", "Round Off", customers "Local Buyer" (Karnataka) and "Far Buyer"
   * (Maharashtra), suppliers "Local Seller" and "Far Seller".
   */
  addGstDemo(): void {
    this.addUnit("Nos");
    this.addUnit("Kg", { uqc: "KGS-KILOGRAMS", decimalPlaces: 3 });
    this.addStockGroup("Electronics");
    const item = (name: string, rate: number, hsn: string, extra: Record<string, string>) =>
      this.addStockItem(name, {
        PARENT: el("PARENT", "Electronics"),
        BASEUNITS: el("BASEUNITS", "Nos"),
        GSTAPPLICABLE: "<GSTAPPLICABLE>&#4; Applicable</GSTAPPLICABLE>",
        GSTTYPEOFSUPPLY: el("GSTTYPEOFSUPPLY", "Goods"),
        "GSTDETAILS.LIST": fakeGstDetails(rate),
        "HSNDETAILS.LIST": fakeHsnDetails(hsn),
        ...extra,
      });
    item("Widget", 18, "847130", {
      OPENINGBALANCE: el("OPENINGBALANCE", " 10 Nos"),
      OPENINGRATE: el("OPENINGRATE", "100.00/Nos"),
      OPENINGVALUE: el("OPENINGVALUE", "-1000.00"),
    });
    item("Gadget", 5, "100630", {});

    const ledger = (name: string, group: string, fields: Record<string, string> = {}): void => {
      const existing = this.ledgers.find((l) => l.name === name);
      Object.assign((existing ?? this.addLedger(name, group)).fields, fields);
    };
    ledger("Sales", "Sales Accounts");
    ledger("Purchase", "Purchase Accounts");
    for (const name of ["Consulting Income", "Repair Charges"]) {
      ledger(name, "Sales Accounts", {
        "GSTDETAILS.LIST": fakeGstDetails(18),
        "HSNDETAILS.LIST": fakeHsnDetails("998311"),
      });
    }
    ledger("Round Off", "Indirect Expenses");
    for (const [name, head] of [
      ["CGST", "CGST"],
      ["SGST", "SGST/UTGST"],
      ["IGST", "IGST"],
    ] as const) {
      ledger(name, "Duties & Taxes", {
        TAXTYPE: el("TAXTYPE", "GST"),
        GSTDUTYHEAD: el("GSTDUTYHEAD", head),
      });
    }
    for (const [name, group, state, gstin] of [
      ["Local Buyer", "Sundry Debtors", "Karnataka", "29AAAPA1111A1Z1"],
      ["Far Buyer", "Sundry Debtors", "Maharashtra", "27AAAPA2222A1Z2"],
      ["Local Seller", "Sundry Creditors", "Karnataka", "29AAAPA3333A1Z3"],
      ["Far Seller", "Sundry Creditors", "Maharashtra", "27AAAPA4444A1Z4"],
    ] as const) {
      ledger(name, group, {
        ISBILLWISEON: el("ISBILLWISEON", "Yes"),
        "LEDMAILINGDETAILS.LIST":
          "<LEDMAILINGDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
          `${el("STATE", state)}<COUNTRY>India</COUNTRY></LEDMAILINGDETAILS.LIST>`,
        "LEDGSTREGDETAILS.LIST":
          "<LEDGSTREGDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
          `<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>${el("GSTIN", gstin)}` +
          "</LEDGSTREGDETAILS.LIST>",
      });
    }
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
      return this.#import(child(child(body, "DATA"), "TALLYMESSAGE"), xml);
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
        `${el("ENDINGAT", last ? compactDate(last) : "")}` +
        `${this.#companyFlags()}</COMPANY>`;
    } else if (type === "TaxUnit") {
      items = this.gst.on
        ? `<TAXUNIT NAME="Demo Registration" TAXTYPE="GST">${el("GSTREGNUMBER", this.gst.gstin)}` +
          `${el("STATENAME", this.gst.state)}<GSTREGISTRATIONDETAILS.LIST>` +
          `<FROMDATE>${compactDate(this.booksFrom)}</FROMDATE>` +
          `${el("STATE", this.gst.state)}${el("REGISTRATIONTYPE", this.gst.registrationType)}` +
          "</GSTREGISTRATIONDETAILS.LIST></TAXUNIT>"
        : "";
    } else if (type === "StockItem") {
      items = this.stockItems
        .filter((i) => this.#picked(i, filter))
        .map((i) => this.#stockItemXml(i, period))
        .join("");
    } else if (type === "StockGroup") {
      items = this.stockGroups
        .map(
          (g) =>
            `<STOCKGROUP NAME="${escapeXml(g.name)}">${el("PARENT", g.parent)}` +
            `${el("GUID", this.guid(g.masterId))}</STOCKGROUP>`,
        )
        .join("");
    } else if (type === "Unit") {
      items = this.units
        .map(
          (u) =>
            `<UNIT NAME="${escapeXml(u.name)}">${el("NAME", u.name)}` +
            `${el("ISSIMPLEUNIT", u.compound ? "No" : "Yes")}` +
            `${el("DECIMALPLACES", u.decimalPlaces)}` +
            (u.uqc
              ? "<REPORTINGUQCDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
                `${el("REPORTINGUQCNAME", u.uqc)}</REPORTINGUQCDETAILS.LIST>`
              : "") +
            "</UNIT>",
        )
        .join("");
    } else if (type === "Ledger") {
      items = this.ledgers
        .filter((l) => this.#picked(l, filter))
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
        ([name, parent]) =>
          `<VOUCHERTYPE NAME="${name}">${el("PARENT", parent)}` +
          `${el("NUMBERINGMETHOD", this.numbering[name]!)}</VOUCHERTYPE>`,
      ).join("");
    } else if (type === "Voucher") {
      items = this.vouchers
        .filter((v) => v.date >= period.from && v.date <= period.to && this.#matches(v, filter))
        .map((v) => this.#voucherXml(v))
        .join("");
    } else if (type === "Bill") {
      items = this.#bills(period.to, filter);
    }
    return (
      "<ENVELOPE><BODY><DESC><CMPINFO><LEDGER>0</LEDGER></CMPINFO></DESC>" +
      `<DATA><COLLECTION>${items}</COLLECTION></DATA></BODY></ENVELOPE>`
    );
  }

  /** A master filtered by `$MasterID = n`, possibly several joined with OR. */
  #picked(master: { masterId: number }, filter: string): boolean {
    const wanted = [...filter.matchAll(/\$MasterID = (\d+)/g)].map((m) => Number(m[1]));
    return wanted.length === 0 || wanted.includes(master.masterId);
  }

  #companyFlags(): string {
    const { on, inventory, integrated, batches, godowns, billWise, state } = this.gst;
    const flag = (name: string, value: boolean): string => el(name, value ? "Yes" : "No");
    return (
      flag("ISGSTON", on) +
      flag("ISINVENTORYON", inventory) +
      flag("ISINTEGRATED", integrated) +
      flag("ISBATCHWISEON", batches) +
      flag("ISMULTIGODOWNON", godowns) +
      flag("ISBILLWISEON", billWise) +
      el("STATENAME", state)
    );
  }

  /** Quantity held and its value after the opening stock and every entry up to `asOf`. */
  #closing(item: FakeStockItem, asOf: string): { quantity: number; value: number } {
    const number = (xml: string | undefined, name: string): number =>
      Number.parseFloat(textOf(xml ?? "", name)) || 0;
    let quantity = number(item.fields.OPENINGBALANCE, "OPENINGBALANCE");
    // A fake: the value is the quantity at the opening rate, not Tally's costing.
    const rate = number(item.fields.OPENINGRATE, "OPENINGRATE");
    for (const v of this.vouchers) {
      if (v.date > asOf) continue;
      for (const line of v.invoice?.items ?? []) {
        if (textOf(line, "STOCKITEMNAME") !== item.name) continue;
        // Stock moves by this flag, not by the sign of the amount; without it, stock comes in.
        const inward = textOf(line, "ISDEEMEDPOSITIVE") !== "No";
        quantity += (inward ? 1 : -1) * number(line, "ACTUALQTY");
      }
    }
    return { quantity, value: Math.round(quantity * rate * 100) };
  }

  #stockItemXml(item: FakeStockItem, period: Range): string {
    const unit = textOf(item.fields.BASEUNITS ?? "", "BASEUNITS");
    const { quantity, value } = this.#closing(item, period.to);
    const closing =
      quantity === 0
        ? ""
        : el("CLOSINGBALANCE", ` ${quantity} ${unit}`) +
          el("CLOSINGRATE", `${(value / 100 / quantity).toFixed(2)}/${unit}`) +
          el("CLOSINGVALUE", amountText(-value));
    const names = [item.name, ...item.aliases].map((n) => el("NAME", n)).join("");
    return (
      `<STOCKITEM NAME="${escapeXml(item.name)}">${el("GUID", this.guid(item.masterId))}` +
      `${el("MASTERID", ` ${item.masterId}`)}${el("ALTERID", ` ${item.alterId}`)}` +
      `${Object.values(item.fields).join("")}${closing}` +
      `<LANGUAGENAME.LIST><NAME.LIST>${names}</NAME.LIST></LANGUAGENAME.LIST></STOCKITEM>`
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
        const header = v.invoice?.header.PARTYLEDGERNAME;
        const party = header && textOf(header, "PARTYLEDGERNAME");
        return (
          `<V>${el("D", compactDate(v.date))}${el("G", this.guid(v.masterId))}` +
          `${el("M", v.masterId)}${el("A", v.alterId)}${el("T", v.type)}${el("N", v.number)}` +
          `${el("P", party ?? v.lines[0]?.ledger ?? "")}${el("R", v.narration)}${el("F", v.reference)}` +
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

  /** An invoice holds both ledger lists, and the stock lines. */
  #invoiceXml(v: FakeVoucher, invoice: FakeInvoice): string {
    const all = invoice.ledgers.map((block) =>
      block.replaceAll("LEDGERENTRIES.LIST", "ALLLEDGERENTRIES.LIST"),
    );
    const byLedger = new Map<string, string[]>();
    for (const item of invoice.items) {
      const ledger = textOf(rawElements(item, "ACCOUNTINGALLOCATIONS.LIST")[0] ?? "", "LEDGERNAME");
      byLedger.set(ledger, [...(byLedger.get(ledger) ?? []), item]);
    }
    for (const [ledger, items] of byLedger) {
      const total = items.reduce((sum, i) => sum + signedPaise(textOf(i, "AMOUNT")), 0);
      const stock = items.map((i) =>
        without(i, "ACCOUNTINGALLOCATIONS.LIST").replaceAll(
          "ALLINVENTORYENTRIES.LIST",
          "INVENTORYALLOCATIONS.LIST",
        ),
      );
      all.push(
        `<ALLLEDGERENTRIES.LIST>${el("LEDGERNAME", ledger)}` +
          `${el("ISDEEMEDPOSITIVE", total < 0 ? "Yes" : "No")}${el("AMOUNT", amountText(total))}` +
          `${stock.join("")}</ALLLEDGERENTRIES.LIST>`,
      );
    }
    return (
      `<VOUCHER REMOTEID="${escapeXml(v.remoteId || this.guid(v.masterId))}">` +
      `${el("DATE", compactDate(v.date))}` +
      `${el("EFFECTIVEDATE", compactDate(v.effectiveDate ?? v.date))}${el("GUID", this.guid(v.masterId))}` +
      `${el("MASTERID", ` ${v.masterId}`)}${el("ALTERID", ` ${v.alterId}`)}` +
      `${el("VOUCHERTYPENAME", v.type)}${el("VOUCHERNUMBER", v.number)}` +
      `${el("NARRATION", v.narration)}${el("REFERENCE", v.reference)}` +
      `${el("REMOTEGUID", v.remoteId)}` +
      "<ISCANCELLED>No</ISCANCELLED><ISOPTIONAL>No</ISOPTIONAL>" +
      el("VCHGSTSTATUSISUNCERTAIN", invoice.uncertain ? "Yes" : "No") +
      el("VCHGSTSTATUSISINCLUDED", invoice.uncertain ? "No" : "Yes") +
      `${Object.values(invoice.header).join("")}${v.extra ?? ""}` +
      `${invoice.items.join("")}${invoice.ledgers.join("")}${all.join("")}</VOUCHER>`
    );
  }

  #voucherXml(v: FakeVoucher): string {
    if (v.invoice) return this.#invoiceXml(v, v.invoice);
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

  #bills(asOf: string, filter: string): string {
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
      .filter(
        (b) =>
          filter === "" ||
          filter === `$Name = ${tdlString(b.name)} AND $Parent = ${tdlString(b.party)}`,
      )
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

  #import(message: XmlNode | undefined, xml: string): string {
    const result = { CREATED: 0, ALTERED: 0, DELETED: 0, ERRORS: 0, EXCEPTIONS: 0, LASTVCHID: 0 };
    let error = "";
    const node = message?.children[0];
    const raw = rawElements(xml, node?.name ?? "NONE")[0] ?? "";
    if (node?.name === "VOUCHER") error = this.#importVoucher(node, raw, result);
    else if (node?.name === "STOCKITEM") error = this.#importStockItem(node, raw, result);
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

  #importVoucher(node: XmlNode, raw: string, result: Record<string, number>): string {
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
      if (existing) {
        this.vouchers.splice(this.vouchers.indexOf(existing), 1);
        if (existing.remoteId) this.#deleted.add(existing.remoteId);
      } else if (failed >= 0) this.exceptions.splice(failed, 1);
      else {
        result.ERRORS = 1;
        return "Voucher does not exist!";
      }
      result.DELETED = 1;
      result.LASTVCHID = existing?.masterId ?? 0;
      return "";
    }

    const isInvoice =
      childText(node, "ISINVOICE") === "Yes" ||
      !!existing?.invoice ||
      !!child(node, "LEDGERENTRIES.LIST");
    if (isInvoice) return this.#importInvoice(node, raw, existing, result);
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
    const automatic = this.numbering[type] === "Automatic";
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

  #importInvoice(
    node: XmlNode,
    raw: string,
    existing: FakeVoucher | undefined,
    result: Record<string, number>,
  ): string {
    const remoteId = node.attrs.REMOTEID ?? "";
    const date = isoDate(childText(node, "DATE"));
    const badDate = this.educationMode && !allowedDay(date);
    const parts = rawChildren(raw);
    const sentLedgers = parts.filter((p) => p.name === "LEDGERENTRIES.LIST").map((p) => p.xml);
    let sentItems = parts.filter((p) => p.name === "ALLINVENTORYENTRIES.LIST").map((p) => p.xml);
    const ledgers = sentLedgers.length > 0 ? sentLedgers : (existing?.invoice?.ledgers ?? []);
    const items = sentItems.length > 0 ? sentItems : (existing?.invoice?.items ?? []);

    const fail = (reason: string): string => {
      // A failed new voucher is kept as an exception; a failed alter is only refused.
      if (existing) result.ERRORS = 1;
      else {
        result.EXCEPTIONS = 1;
        this.exceptions.push({ remoteId, name: "" });
      }
      return reason;
    };
    const named = (name: string): boolean => this.ledgers.some((l) => l.name === name);
    const postings = new Map<string, number>();
    const post = (entry: string, amount: number): void => {
      const name = textOf(entry, "LEDGERNAME");
      postings.set(name, (postings.get(name) ?? 0) + amount);
    };
    // Tally gives no reason for these.
    if (child(node, "ALLLEDGERENTRIES.LIST")) return fail("");
    const view =
      node.attrs.OBJVIEW ?? (childText(node, "PERSISTEDVIEW") || (existing ? "kept" : ""));
    if (items.length === 0 && view === "") return fail("");
    for (const item of items) {
      const name = textOf(item, "STOCKITEMNAME");
      if (!this.stockItems.some((i) => i.name === name)) {
        return fail(`Stock Item '${name}' does not exist!`);
      }
      const allocations = rawElements(item, "ACCOUNTINGALLOCATIONS.LIST");
      if (allocations.length === 0) return fail("");
      for (const entry of allocations) post(entry, signedPaise(textOf(entry, "AMOUNT")));
    }
    for (const entry of ledgers) post(entry, signedPaise(textOf(entry, "AMOUNT")));
    const missing = [...postings.keys()].find((name) => !named(name));
    if (missing !== undefined) return fail(`Ledger '${missing}' does not exist!`);
    if ([...postings.values()].reduce((sum, a) => sum + a, 0) !== 0) {
      return fail("Voucher totals do not match!");
    }
    if (badDate && !existing) return fail("Voucher date is missing");

    sentItems = sentItems.map((item) => this.#completeItem(item));
    const type = childText(node, "VOUCHERTYPENAME") || existing?.type || "";
    const automatic = (this.numbering[type] ?? "").startsWith("Automatic");
    const number =
      childText(node, "VOUCHERNUMBER") ||
      existing?.number ||
      (automatic ? String(this.vouchers.filter((v) => v.type === type).length + 1) : "");
    const header: Record<string, string> = { ...existing?.invoice?.header };
    const own = new Set([
      "DATE",
      "EFFECTIVEDATE",
      "VOUCHERTYPENAME",
      "VOUCHERNUMBER",
      "NARRATION",
      "REFERENCE",
      "LEDGERENTRIES.LIST",
      "ALLINVENTORYENTRIES.LIST",
    ]);
    const sent = new Map<string, string>();
    for (const part of parts) {
      if (!own.has(part.name)) sent.set(part.name, (sent.get(part.name) ?? "") + part.xml);
    }
    Object.assign(header, Object.fromEntries(sent));
    header.ISINVOICE ??= "<ISINVOICE>Yes</ISINVOICE>";
    header.PERSISTEDVIEW ??= "<PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>";

    // The mark is worked out again only for lines that are new or changed.
    const asBefore =
      !!existing?.invoice &&
      sentLedgers.every((line) => existing.invoice?.ledgers.includes(line)) &&
      sentItems.every((line) => existing.invoice?.items.includes(line));
    const kept = asBefore ? existing?.invoice?.uncertain : undefined;
    const duplicate = this.vouchers.some(
      (v) => v !== existing && v.type === type && number !== "" && v.number === number,
    );
    // As the real one: a sale or credit note with no number at all is marked uncertain.
    const unnumbered = number === "" && (type === "Sales" || type === "Credit Note");
    const uncertain = kept ?? (duplicate || unnumbered || this.#uncertain(ledgers, items));
    const invoice: FakeInvoice = {
      ledgers: sentLedgers.length > 0 ? sentLedgers : ledgers,
      items: sentItems.length > 0 ? sentItems : items,
      header,
      uncertain,
    };
    const lines: FakeLine[] = [...postings].map(([ledger, amount]) => ({
      ledger,
      amount,
      bills: invoice.ledgers
        .filter((entry) => textOf(entry, "LEDGERNAME") === ledger)
        .flatMap((entry) => rawElements(entry, "BILLALLOCATIONS.LIST"))
        .map((bill) => ({
          type: textOf(bill, "BILLTYPE"),
          name: textOf(bill, "NAME"),
          amount: signedPaise(textOf(bill, "AMOUNT")),
          period: textOf(bill, "BILLCREDITPERIOD"),
        })),
    }));
    const optional = (name: "NARRATION" | "REFERENCE", old: string | undefined): string =>
      child(node, name) ? childText(node, name) : (old ?? "");
    const fields = {
      type,
      number,
      narration: optional("NARRATION", existing?.narration),
      reference: optional("REFERENCE", existing?.reference),
      lines,
      invoice,
    };
    const effective = isoDate(childText(node, "EFFECTIVEDATE"));
    if (existing) {
      existing.effectiveDate = effective || (existing.effectiveDate ?? existing.date);
      Object.assign(existing, fields, badDate || !date ? {} : { date });
      this.touch(existing);
      result.ALTERED = 1;
      result.LASTVCHID = existing.masterId;
      return "";
    }
    const tagged = node.attrs.TAGNAME === "Master ID";
    const added = this.addVoucher({
      ...fields,
      date,
      ...(effective ? { effectiveDate: effective } : {}),
      remoteId: tagged ? "" : remoteId,
    });
    const failed = this.exceptions.findIndex((e) => remoteId !== "" && e.remoteId === remoteId);
    // A deleted identifier is created again, but reported as altered.
    if (failed >= 0) this.exceptions.splice(failed, 1);
    result[failed >= 0 || this.#deleted.has(remoteId) ? "ALTERED" : "CREATED"] = 1;
    result.LASTVCHID = added.masterId;
    return "";
  }

  /** What Tally fills in on a stock line, and the quantity it drops for an unknown unit. */
  #completeItem(line: string): string {
    let out = line;
    const quantity = textOf(line, "ACTUALQTY").trim();
    const unit = quantity.slice(quantity.indexOf(" ") + 1);
    if (quantity && !this.units.some((u) => u.name.toLowerCase() === unit.toLowerCase())) {
      out = without(without(out, "ACTUALQTY"), "BILLEDQTY");
    }
    if (rawElements(out, "BATCHALLOCATIONS.LIST").length > 0) return out;
    const extra =
      (textOf(out, "DISCOUNT") ? "" : "<DISCOUNT> 0</DISCOUNT>") +
      "<BATCHALLOCATIONS.LIST><GODOWNNAME>Main Location</GODOWNNAME>" +
      "<BATCHNAME>Primary Batch</BATCHNAME>" +
      "<ORDERNO>&#4; Not Applicable</ORDERNO></BATCHALLOCATIONS.LIST>";
    return `<ALLINVENTORYENTRIES.LIST>${inner(out)}${extra}</ALLINVENTORYENTRIES.LIST>`;
  }

  #uncertain(ledgers: string[], items: string[]): boolean {
    const details = (name: string): string =>
      this.ledgers.find((l) => l.name === name)?.fields["GSTDETAILS.LIST"] ?? "";
    const lacksCess = (gst: string): boolean => gst !== "" && !hasCess(gst);
    const badItem = items.some((line) => {
      const item = this.stockItems.find((i) => i.name === textOf(line, "STOCKITEMNAME"));
      const ledger = textOf(rawElements(line, "ACCOUNTINGALLOCATIONS.LIST")[0] ?? "", "LEDGERNAME");
      const unitName = textOf(item?.fields.BASEUNITS ?? "", "BASEUNITS");
      const unit = this.units.find((u) => u.name === unitName);
      return lacksCess(details(ledger) || (item?.fields["GSTDETAILS.LIST"] ?? "")) || !unit?.uqc;
    });
    return badItem || ledgers.some((entry) => lacksCess(details(textOf(entry, "LEDGERNAME"))));
  }

  #importStockItem(node: XmlNode, raw: string, result: Record<string, number>): string {
    const action = node.attrs.ACTION ?? "Create";
    const current = node.attrs.NAME ?? "";
    const loose = (name: string): string => name.toLowerCase();
    const existing = this.stockItems.find((i) => loose(i.name) === loose(current));
    if (action === "Delete") {
      // The real Tally stopped on an empty master delete.
      if (!child(node, "NAME.LIST")) throw new Error("Memory Access Violation");
      const failed = this.exceptions.findIndex((e) => e.name === current);
      const used = this.vouchers.some((v) =>
        v.invoice?.items.some((line) => textOf(line, "STOCKITEMNAME") === existing?.name),
      );
      if (failed >= 0) this.exceptions.splice(failed, 1);
      else if (!existing) {
        result.ERRORS = 1;
        return "Item does not exist!";
      } else if (used) {
        result.ERRORS = 1;
        return "Cannot be deleted!";
      } else this.stockItems.splice(this.stockItems.indexOf(existing), 1);
      result.DELETED = 1;
      return "";
    }
    const names = children(child(node, "NAME.LIST"), "NAME").map((n) => n.text);
    const sent = new Map<string, string>();
    for (const part of rawChildren(raw)) {
      if (part.name === "NAME.LIST") continue;
      sent.set(part.name, (sent.get(part.name) ?? "") + part.xml);
    }
    const group = childText(node, "PARENT");
    const unit = childText(node, "BASEUNITS");
    const badGroup = group !== "" && !this.stockGroups.some((g) => loose(g.name) === loose(group));
    const badUnit = unit !== "" && !this.units.some((u) => loose(u.name) === loose(unit));
    if (badGroup || badUnit) {
      result.EXCEPTIONS = 1;
      this.exceptions.push({ remoteId: "", name: names[0] ?? current });
      return badGroup ? `Stock Group '${group}' does not exist!` : `Unit '${unit}' does not exist!`;
    }
    // Create on an existing name alters it, and Alter on a missing one creates it.
    const item = existing ?? this.addStockItem(current);
    result[existing ? "ALTERED" : "CREATED"] = 1;
    if (existing) item.alterId = ++this.#alterId;
    const name = names[0] ?? item.name;
    if (names.length > 0) item.aliases = names.slice(1);
    for (const v of this.vouchers) {
      if (!v.invoice) continue;
      v.invoice.items = v.invoice.items.map((line) =>
        textOf(line, "STOCKITEMNAME") === item.name
          ? line.replace(/<STOCKITEMNAME>[^<]*<\/STOCKITEMNAME>/, () => el("STOCKITEMNAME", name))
          : line,
      );
    }
    item.name = name;
    // Top-level fields merge; each dated list is replaced as a whole.
    Object.assign(item.fields, Object.fromEntries(sent));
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
