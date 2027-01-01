/** Tally's collection replies turned into our types. */
import {
  GstinSchema,
  INVOICE_TYPES,
  ledgerPostings,
  normalizeDecimal,
  VoucherSchema,
  type VoucherItem,
  type VoucherType,
  type BankDetails,
  type BillReference,
  type BillType,
  type RegistrationType,
} from "@otm/shared";

import { TallyError } from "./errors.ts";
import { quantityOf, rateOf } from "./gst.ts";
import type {
  GroupInfo,
  LedgerInfo,
  ReportLine,
  StockLine,
  VoucherDetail,
  VoucherSummary,
} from "./types.ts";
import { addDays, isoDate, signedPaise, toAmount } from "./values.ts";
import { child, childText, children, parseXml, type XmlNode } from "./xml.ts";

/** The objects of one kind in a collection reply. */
export function collectionItems(xml: string, tag: string): XmlNode[] {
  const envelope = child(parseXml(xml), "ENVELOPE");
  const collection = child(child(child(envelope, "BODY"), "DATA"), "COLLECTION");
  if (!collection) {
    throw new TallyError("tally_exception", "Tally sent a reply without the expected data.");
  }
  return children(collection, tag);
}

export interface ImportResult {
  created: number;
  altered: number;
  deleted: number;
  errors: number;
  exceptions: number;
  lastId: number;
  message: string;
}

export function importResult(xml: string): ImportResult {
  const body = child(child(parseXml(xml), "ENVELOPE"), "BODY");
  const result = child(child(body, "DATA"), "IMPORTRESULT");
  if (!result) {
    throw new TallyError("tally_exception", "Tally did not say what happened to the change.", true);
  }
  const count = (name: string): number => Number(childText(result, name) || 0);
  return {
    created: count("CREATED"),
    altered: count("ALTERED"),
    deleted: count("DELETED"),
    errors: count("ERRORS"),
    exceptions: count("EXCEPTIONS"),
    lastId: count("LASTVCHID"),
    message: childText(child(body, "DATA"), "LINEERROR") || childText(result, "LINEERROR"),
  };
}

const masterName = (node: XmlNode): string => node.attrs.NAME ?? childText(node, "NAME");

const REGISTRATION_NAMES: Record<string, RegistrationType> = {
  Regular: "regular",
  Composition: "composition",
  "Unregistered/Consumer": "unregistered",
  Unregistered: "unregistered",
  Consumer: "consumer",
  Unknown: "unknown",
};

export const registrationTypeOf = (name: string): RegistrationType | undefined =>
  REGISTRATION_NAMES[name];

/** Tally marks a top-level parent as "Primary". */
const parentName = (node: XmlNode): string => {
  const parent = childText(node, "PARENT");
  return parent === "Primary" ? "" : parent;
};

export function ledgerInfo(node: XmlNode): LedgerInfo {
  const name = masterName(node);
  const names = children(child(node, "LANGUAGENAME.LIST"), "NAME.LIST").flatMap((list) =>
    children(list, "NAME").map((n) => n.text),
  );
  return {
    name,
    aliases: names.filter((n) => n !== name && n !== ""),
    group: parentName(node),
    tallyId: childText(node, "GUID"),
    masterId: Number(childText(node, "MASTERID")),
    alterId: Number(childText(node, "ALTERID")),
    opening: toAmount(signedPaise(childText(node, "OPENINGBALANCE"))),
    closing: toAmount(signedPaise(childText(node, "CLOSINGBALANCE"))),
  };
}

export function groupInfo(node: XmlNode): GroupInfo {
  return {
    name: masterName(node),
    parent: parentName(node),
    tallyId: childText(node, "GUID"),
    isRevenue: childText(node, "ISREVENUE") === "Yes",
    isDebitNature: childText(node, "ISDEEMEDPOSITIVE") === "Yes",
  };
}

/**
 * What an entry is for. On an invoice that is what the party owes or is owed: a round-off or
 * discount that takes something off is a debit too, so the debit total of a sale can be more.
 */
function totalOf(typeName: string, party: string, lines: VoucherSummary["lines"]): number {
  const type = SHARED_TYPES[typeName];
  if (type !== undefined && INVOICES.includes(type) && party !== "") {
    const net = lines
      .filter((l) => l.ledger === party)
      .reduce((sum, l) => sum + (l.side === "debit" ? l.amountPaise : -l.amountPaise), 0);
    if (net !== 0) return Math.abs(net);
  }
  return lines.reduce((sum, l) => (l.side === "debit" ? sum + l.amountPaise : sum), 0);
}

/** The reply to `voucherReportRequest`. */
export function reportVouchers(xml: string): VoucherSummary[] {
  const data = child(parseXml(xml), "DATA");
  return children(data, "V").map((node) => {
    const lines = children(node, "E").map((entry) => ({
      ledger: childText(entry, "L"),
      ...toAmount(signedPaise(childText(entry, "X"))),
    }));
    return {
      tallyId: childText(node, "G"),
      masterId: Number(childText(node, "M")),
      alterId: Number(childText(node, "A")),
      date: isoDate(childText(node, "D")),
      voucherTypeName: childText(node, "T"),
      voucherNumber: childText(node, "N"),
      party: childText(node, "P"),
      narration: childText(node, "R"),
      reference: childText(node, "F"),
      cancelled: childText(node, "C") === "Yes",
      optional: childText(node, "O") === "Yes",
      totalPaise: totalOf(childText(node, "T"), childText(node, "P"), lines),
      lines,
    };
  });
}

/** Lines of Tally's built-in Stock Summary reply. A positive value is stock held. */
export function stockLines(xml: string): StockLine[] {
  const nodes = child(parseXml(xml), "ENVELOPE")?.children ?? [];
  const lines: StockLine[] = [];
  let name = "";
  for (const node of nodes) {
    if (node.name === "DSPACCNAME") name = childText(node, "DSPDISPNAME");
    if (node.name !== "DSPSTKINFO") continue;
    const closing = child(node, "DSPSTKCL");
    lines.push({
      name,
      quantity: childText(closing, "DSPCLQTY").trim(),
      rate: childText(closing, "DSPCLRATE").trim(),
      // Stock is a debit balance, which Tally writes as negative.
      valuePaise: 0 - signedPaise(childText(closing, "DSPCLAMTA")),
    });
  }
  return lines;
}

/** Lines of Tally's built-in Balance Sheet and Profit and Loss replies. */
export function reportLines(xml: string): ReportLine[] {
  const nodes = child(parseXml(xml), "ENVELOPE")?.children ?? [];
  const lines: ReportLine[] = [];
  let name = "";
  for (const node of nodes) {
    if (node.name === "DSPACCNAME") name = childText(node, "DSPDISPNAME");
    else if (node.name === "BSNAME") {
      name = childText(child(node, "DSPACCNAME"), "DSPDISPNAME");
    } else if (node.name === "PLAMT" || node.name === "BSAMT") {
      const main = childText(node, "BSMAINAMT");
      const sub = childText(node, node.name === "PLAMT" ? "PLSUBAMT" : "BSSUBAMT");
      if (main === "" && sub === "") continue;
      lines.push({
        name,
        level: main === "" ? "sub" : "main",
        amount: toAmount(signedPaise(main === "" ? sub : main)),
      });
    }
  }
  return lines;
}

const hasContent = (node: XmlNode): boolean => node.children.length > 0;

function entryNodes(voucher: XmlNode): XmlNode[] {
  const all = children(voucher, "ALLLEDGERENTRIES.LIST").filter(hasContent);
  return all.length > 0 ? all : children(voucher, "LEDGERENTRIES.LIST").filter(hasContent);
}

function entrySide(entry: XmlNode): { side: "debit" | "credit"; amountPaise: number } {
  const signed = signedPaise(childText(entry, "AMOUNT"));
  if (signed !== 0) return toAmount(signed);
  return {
    side: childText(entry, "ISDEEMEDPOSITIVE") === "Yes" ? "debit" : "credit",
    amountPaise: 0,
  };
}

export function voucherSummary(node: XmlNode): VoucherSummary {
  const lines = entryNodes(node).map((entry) => ({
    ledger: childText(entry, "LEDGERNAME"),
    ...entrySide(entry),
  }));
  return {
    tallyId: childText(node, "GUID"),
    masterId: Number(childText(node, "MASTERID")),
    alterId: Number(childText(node, "ALTERID")),
    date: isoDate(childText(node, "DATE")),
    voucherTypeName: childText(node, "VOUCHERTYPENAME"),
    voucherNumber: childText(node, "VOUCHERNUMBER"),
    party: childText(node, "PARTYLEDGERNAME"),
    narration: childText(node, "NARRATION"),
    reference: childText(node, "REFERENCE"),
    cancelled: childText(node, "ISCANCELLED") === "Yes",
    optional: childText(node, "ISOPTIONAL") === "Yes",
    totalPaise: totalOf(
      childText(node, "VOUCHERTYPENAME"),
      childText(node, "PARTYLEDGERNAME"),
      lines,
    ),
    lines,
  };
}

/** Bank transaction types the shared form has no word for, shown to be kept when sent back. */
const KEPT_BANK_TYPES = new Set([
  "Cheque/DD",
  "Inter Bank Transfer",
  "e-Fund Transfer",
  "Same Bank Transfer",
  "ECS",
  "ATM",
]);

function bankDetails(
  node: XmlNode,
  problems: Set<string>,
  lineOnly: Set<string> = problems,
): BankDetails {
  const type = childText(node, "TRANSACTIONTYPE");
  const mode = childText(node, "TRANSFERMODE").toLowerCase();
  let transactionType: BankDetails["transactionType"] = "other";
  if (type === "Cheque") transactionType = "cheque";
  else if (type === "UPI") transactionType = "upi";
  else if (type === "Card") transactionType = "card";
  else if (
    type === "Inter Bank Transfer" &&
    (mode === "neft" || mode === "rtgs" || mode === "imps")
  ) {
    transactionType = mode;
  } else if (type !== "Others") {
    // "Inter Bank Transfer" was only tried without a mode, not with one we do not know.
    const kept = KEPT_BANK_TYPES.has(type) && (type !== "Inter Bank Transfer" || mode === "");
    (kept ? lineOnly : problems).add(`a bank transaction of type "${type}"`);
  }
  const details: BankDetails = { transactionType };
  const number = childText(node, "INSTRUMENTNUMBER");
  const date = isoDate(childText(node, "INSTRUMENTDATE"));
  const bank = childText(node, "BANKNAME");
  if (number !== "") details.instrumentNumber = number;
  if (date !== "") details.instrumentDate = date;
  if (bank !== "") details.bankName = bank;
  return details;
}

const BILL_TYPES: Record<string, BillType> = {
  "New Ref": "new",
  "Agst Ref": "against",
  Advance: "advance",
  "On Account": "on_account",
};

/** A bill's due date is stored as a date ("31-Dec-27") or as a period ("30 Days"). */
export function dueDate(period: string, billDate: string): string {
  const days = /^(\d+)\s*Days?$/i.exec(period);
  if (days && billDate !== "") return addDays(billDate, Number(days[1]));
  return isoDate(period);
}

function billReference(node: XmlNode, date: string, problems: Set<string>): BillReference {
  const type = BILL_TYPES[childText(node, "BILLTYPE")];
  if (!type) problems.add("a bill reference of an unknown kind");
  const bill: BillReference = {
    type: type ?? "on_account",
    amountPaise: Math.abs(signedPaise(childText(node, "AMOUNT"))),
  };
  const name = childText(node, "NAME");
  if (name !== "") bill.name = name;
  const period = childText(node, "BILLCREDITPERIOD");
  if (period !== "") {
    const due = dueDate(period, date);
    if (due === "") problems.add("a bill credit period");
    else bill.dueDate = due;
  }
  return bill;
}

/**
 * The only lists a voucher may hold and still be altered here. Anything else with something in it
 * would be lost, whether or not this package knows what it is.
 */
const SAFE_LISTS = new Set([
  "ALLLEDGERENTRIES.LIST",
  "LEDGERENTRIES.LIST",
  "BANKALLOCATIONS.LIST",
  "BILLALLOCATIONS.LIST",
]);
/**
 * Header lists of an invoice made on Tally's screens. An alter never sends them, and Tally keeps
 * what an alter leaves out.
 */
const INVOICE_HEADER_LISTS = new Set([
  "ADDRESS.LIST",
  "BASICBUYERADDRESS.LIST",
  "BASICORDERTERMS.LIST",
  "INVOICEDELNOTES.LIST",
  "INVOICEORDERLIST.LIST",
]);
/** Tally's own bookkeeping, present on every voucher. */
const SYSTEM_LISTS = new Set(["OLDAUDITENTRYIDS.LIST", "PFTDLVERSIONINFO.LIST"]);

/** Plain names for the lists we do know about. */
const LIST_NAMES: Record<string, string> = {
  "ALLINVENTORYENTRIES.LIST": "stock items",
  "INVENTORYENTRIES.LIST": "stock items",
  "INVENTORYALLOCATIONS.LIST": "stock items",
  "CATEGORYALLOCATIONS.LIST": "cost centres",
  "RATEDETAILS.LIST": "GST rate details",
  "TAXOBJECTALLOCATIONS.LIST": "tax details",
  "CASHDENOMINATION.LIST": "cash denominations",
  "EWAYBILLDETAILS.LIST": "an e-way bill",
};

const UNSUPPORTED_FLAGS: Record<string, string> = {
  ISINVOICE: "an invoice",
  ISOPTIONAL: "an optional entry",
  ISCANCELLED: "a cancelled entry",
  ISPOSTDATED: "a post-dated entry",
};

const UNSUPPORTED_VALUES: Record<string, string> = {
  BANKERSDATE: "a bank reconciliation date",
  REFERENCEDATE: "a reference date",
};

/** Kept when their line is sent back unchanged. */
const KEPT_VALUES: Record<string, string> = {
  CHEQUECROSSCOMMENT: "a cheque crossing note",
  CASHDENOMINATION: "cash denominations",
};

/** On an invoice these follow from the masters, unless somebody typed them in. */
const INFERRED = new Set(["GSTRATEINFERAPPLICABILITY", "GSTHSNINFERAPPLICABILITY"]);
export const AS_PER_MASTERS = "As per Masters/Company";

/** Reverse charge, export and SEZ supplies, and e-invoices, are not handled. */
function outOfScope(node: XmlNode): string | null {
  const { name, text } = node;
  if (name === "ISREVERSECHARGEAPPLICABLE" && text === "Yes") return "reverse charge";
  if (name === "GSTOVRDNISREVCHARGEAPPL" && (text === "Yes" || text === "Applicable")) {
    return "reverse charge";
  }
  if (name === "COUNTRYOFRESIDENCE" && text !== "India") return "an export or import";
  if (name === "GSTREGISTRATIONTYPE" && /SEZ|Export|Overseas/i.test(text)) {
    return "an export or SEZ supply";
  }
  if (name === "GSTOVRDNSTOREDNATURE" && /SEZ|Export|Import|Overseas|Reverse/i.test(text)) {
    return "an export, SEZ or reverse charge supply";
  }
  if (name === "IRN") return "an e-invoice";
  return null;
}

interface Scan {
  /** Ledger names of the voucher, in small letters. */
  ledgers: Set<string>;
  problems: Set<string>;
  /** The ledger lines that can be sent back as they are, with what locks them. */
  locked: Map<XmlNode, Set<string>>;
  invoice: boolean;
  /** Top-level lists read elsewhere. */
  skip: Set<string>;
}

/**
 * Adds to `problems` what stops the voucher being altered. Inside a ledger line, what was shown to
 * survive being sent back unchanged goes to that line's set in `locked` instead.
 */
function findUnsupported(node: XmlNode, scan: Scan, line?: Set<string>, top = true): void {
  const { ledgers, problems, locked, invoice } = scan;
  const keep = line ?? problems;
  for (const c of node.children) {
    if (hasContent(c)) {
      if (SYSTEM_LISTS.has(c.name)) continue;
      if (top && (scan.skip.has(c.name) || (invoice && INVOICE_HEADER_LISTS.has(c.name)))) continue;
      const rates = c.name === "RATEDETAILS.LIST" && node.name.endsWith("LEDGERENTRIES.LIST");
      if (rates) {
        // On an invoice Tally fills these in again from the masters.
        if (!invoice) keep.add("GST rate details");
      } else if (invoice && c.name === "RATEOFINVOICETAX.LIST") {
        keep.add("a tax rate set on the line");
      } else if (!SAFE_LISTS.has(c.name)) {
        const known = LIST_NAMES[c.name];
        if (c.name.includes("UDF")) problems.add("custom fields");
        else problems.add(known ?? `details this app does not know (${c.name})`);
      }
      findUnsupported(c, scan, locked.get(c) ?? line, false);
      continue;
    }
    if (c.text === "") continue;
    const flag = UNSUPPORTED_FLAGS[c.name];
    if (flag && c.text === "Yes" && !(invoice && c.name === "ISINVOICE")) problems.add(flag);
    const value = UNSUPPORTED_VALUES[c.name];
    if (value && !(invoice && c.name === "REFERENCEDATE")) problems.add(value);
    const kept = KEPT_VALUES[c.name];
    if (kept) keep.add(kept);
    if (invoice) {
      const scope = outOfScope(c);
      if (scope) problems.add(scope);
      if (INFERRED.has(c.name) && c.text !== AS_PER_MASTERS) keep.add("GST details typed by hand");
    }
    if (c.name === "VATEXPAMOUNT" && signedPaise(c.text) !== 0) keep.add("VAT details");
    if (c.name === "AMOUNT" && c.text.includes("@")) problems.add("a foreign currency amount");
    if (c.name === "PAYMENTFAVOURING" && !ledgers.has(c.text.toLowerCase())) {
      keep.add("a payee name");
    }
    // Tally would not import a test entry whose bank party was a ledger outside the voucher.
    if (c.name === "BANKPARTYNAME" && !ledgers.has(c.text.toLowerCase())) {
      problems.add("a payee name");
    }
  }
}

/** What a stock line may hold. Batches and godowns are only Tally's own defaults. */
const ITEM_LISTS = new Set([
  "BATCHALLOCATIONS.LIST",
  "ACCOUNTINGALLOCATIONS.LIST",
  "RATEDETAILS.LIST",
  "BASICUSERDESCRIPTION.LIST",
  "OLDAUDITENTRYIDS.LIST",
]);
const ALLOCATION_LISTS = new Set(["RATEDETAILS.LIST", "OLDAUDITENTRYIDS.LIST"]);
const BATCH_DEFAULTS: [field: string, value: string, what: string][] = [
  ["GODOWNNAME", "Main Location", "godowns"],
  ["BATCHNAME", "Primary Batch", "batches"],
  ["ORDERNO", "Not Applicable", "an order link"],
  ["TRACKINGNUMBER", "Not Applicable", "a delivery or receipt note link"],
  ["INDENTNO", "Not Applicable", "an order link"],
];

function checkLists(node: XmlNode, safe: Set<string>, problems: Set<string>): void {
  for (const c of node.children) {
    if (!hasContent(c) || safe.has(c.name)) continue;
    if (c.name.includes("UDF")) problems.add("custom fields");
    else problems.add(LIST_NAMES[c.name] ?? `details this app does not know (${c.name})`);
  }
}

/** One stock line, or `null` when the shared form cannot hold it; `problems` then says why. */
function stockItemLine(entry: XmlNode, problems: Set<string>): VoucherItem | null {
  checkLists(entry, ITEM_LISTS, problems);
  const batches = children(entry, "BATCHALLOCATIONS.LIST").filter(hasContent);
  if (batches.length > 1) problems.add("more than one batch or godown on a stock line");
  for (const batch of batches) {
    checkLists(batch, ALLOCATION_LISTS, problems);
    for (const [field, value, what] of BATCH_DEFAULTS) {
      if (![value, ""].includes(childText(batch, field))) problems.add(what);
    }
  }
  for (const c of entry.children) {
    const scope = outOfScope(c);
    if (scope) problems.add(scope);
  }
  const allocations = children(entry, "ACCOUNTINGALLOCATIONS.LIST").filter(hasContent);
  const allocation = allocations[0];
  if (allocation) checkLists(allocation, ALLOCATION_LISTS, problems);
  const amount = childText(entry, "AMOUNT");
  if (amount.includes("@")) problems.add("a foreign currency amount");
  if (
    allocations.length !== 1 ||
    signedPaise(childText(allocation, "AMOUNT")) !== signedPaise(amount)
  ) {
    problems.add("a stock line split across ledgers");
  }

  const actual = childText(entry, "ACTUALQTY");
  const quantity = quantityOf(actual);
  const billed = quantityOf(childText(entry, "BILLEDQTY") || actual);
  if (!quantity) {
    problems.add(actual.trim() === "" ? "a stock line without a quantity" : "a compound unit");
  } else if (billed?.quantity !== quantity.quantity || billed.unit !== quantity.unit) {
    problems.add("a billed quantity that differs from the actual quantity");
  }
  const rate = rateOf(childText(entry, "RATE"));
  if (!rate) problems.add("a stock line without a rate");
  else if (quantity && rate.unit !== "" && rate.unit !== quantity.unit) {
    problems.add("a rate in another unit");
  }
  if (!quantity || !rate || !allocation) return null;

  const discount = normalizeDecimal(childText(entry, "DISCOUNT")) ?? "0";
  const description = children(entry, "BASICUSERDESCRIPTION.LIST")
    .flatMap((list) => children(list, "BASICUSERDESCRIPTION").map((d) => d.text))
    .join("\n");
  return {
    item: childText(entry, "STOCKITEMNAME"),
    quantity: quantity.quantity,
    unit: quantity.unit,
    rate: rate.rate,
    ...(discount === "0" ? {} : { discountPercent: discount }),
    amountPaise: Math.abs(signedPaise(amount)),
    ledger: childText(allocation, "LEDGERNAME"),
    side: childText(entry, "ISDEEMEDPOSITIVE") === "Yes" ? "debit" : "credit",
    ...(description === "" ? {} : { description }),
  };
}

/** The party of an invoice, with what the voucher itself says about it. */
function invoiceParty(node: XmlNode): unknown {
  const gstin = GstinSchema.safeParse(childText(node, "PARTYGSTIN"));
  const type = registrationTypeOf(childText(node, "GSTREGISTRATIONTYPE"));
  const state = childText(node, "STATENAME");
  const place = childText(node, "PLACEOFSUPPLY");
  return {
    ledger: childText(node, "PARTYLEDGERNAME"),
    ...(state === "" ? {} : { state }),
    // One Tally holds that is not a GSTIN stays there, as an alter does not send it.
    ...(gstin.success ? { gstin: gstin.data } : {}),
    ...(type === undefined ? {} : { registrationType: type }),
    ...(place === "" ? {} : { placeOfSupply: place }),
  };
}

const SHARED_TYPES: Record<string, VoucherType> = {
  Journal: "journal",
  Payment: "payment",
  Receipt: "receipt",
  Contra: "contra",
  Sales: "sales",
  Purchase: "purchase",
  "Credit Note": "credit_note",
  "Debit Note": "debit_note",
};
const INVOICES: readonly string[] = INVOICE_TYPES;

export function voucherDetail(node: XmlNode): VoucherDetail {
  const summary = voucherSummary(node);
  const problems = new Set<string>();
  const type = SHARED_TYPES[summary.voucherTypeName];
  const invoice = type !== undefined && INVOICES.includes(type);
  // On an invoice LEDGERENTRIES are the party, tax and other lines; ALLLEDGERENTRIES repeats them
  // and adds the sales or purchase ledger of the stock lines.
  const own = invoice ? children(node, "LEDGERENTRIES.LIST").filter(hasContent) : [];
  const entries = own.length > 0 ? own : entryNodes(node);
  const stock = invoice ? children(node, "ALLINVENTORYENTRIES.LIST").filter(hasContent) : [];
  // Only these lines can be sent back as they are.
  const locked = new Map(
    (invoice ? own : children(node, "ALLLEDGERENTRIES.LIST")).map((entry) => [
      entry,
      new Set<string>(),
    ]),
  );
  const lines = entries.map((entry) => {
    const line: VoucherDetail["lines"][number] = {
      ledger: childText(entry, "LEDGERNAME"),
      ...entrySide(entry),
    };
    const bank = children(entry, "BANKALLOCATIONS.LIST").filter(hasContent);
    if (bank.length > 1) problems.add("more than one bank transaction on a line");
    if (bank[0]) line.bank = bankDetails(bank[0], problems, locked.get(entry));
    const bills = children(entry, "BILLALLOCATIONS.LIST").filter(hasContent);
    if (bills.length > 0) line.bills = bills.map((b) => billReference(b, summary.date, problems));
    return line;
  });
  const items = stock.flatMap((entry) => stockItemLine(entry, problems) ?? []);

  const ledgerNames = [...lines.map((l) => l.ledger), ...items.map((i) => i.ledger)];
  findUnsupported(node, {
    ledgers: new Set(ledgerNames.map((name) => name.toLowerCase())),
    problems,
    locked,
    invoice,
    skip: new Set([
      ...(own.length > 0 ? ["ALLLEDGERENTRIES.LIST"] : []),
      ...(invoice ? ["ALLINVENTORYENTRIES.LIST"] : []),
    ]),
  });
  if (!type) problems.add(`the voucher type "${summary.voucherTypeName}"`);
  if (invoice && childText(node, "ISINVOICE") !== "Yes") {
    problems.add("an entry not made as an invoice");
  }
  const effective = isoDate(childText(node, "EFFECTIVEDATE"));
  if (effective !== "" && effective !== summary.date) problems.add("a different effective date");

  const referenceDate = isoDate(childText(node, "REFERENCEDATE"));
  const parsed = VoucherSchema.safeParse({
    type,
    date: summary.date,
    lines,
    ...(invoice ? { party: invoiceParty(node) } : {}),
    ...(items.length > 0 ? { items } : {}),
    ...(invoice && referenceDate !== "" ? { referenceDate } : {}),
    ...(summary.narration === "" ? {} : { narration: summary.narration }),
    ...(summary.voucherNumber === "" ? {} : { voucherNumber: summary.voucherNumber }),
    ...(summary.reference === "" ? {} : { reference: summary.reference }),
  });
  if (!parsed.success && problems.size === 0) problems.add("values outside the supported limits");

  const remote = childText(node, "REMOTEGUID");
  const lockedLines = entries.flatMap((entry, at) => {
    const reasons = [...(locked.get(entry) ?? [])];
    if (reasons.length === 0) return [];
    const ledger = lines[at]!.ledger;
    const party = childText(child(entry, "BANKALLOCATIONS.LIST"), "BANKPARTYNAME");
    const needsLedger = party !== "" && party.toLowerCase() !== ledger.toLowerCase();
    return [{ line: at, ledger, reasons, ...(needsLedger ? { needsLedger: party } : {}) }];
  });
  return {
    ...summary,
    lockedLines,
    lockedLedgers: lockedLines.map((l) => l.ledger),
    remoteId: remote,
    // The lines first, so that their places match those of `voucher.lines`.
    lines: [...lines, ...ledgerPostings({ lines: [], items })],
    voucher: parsed.success && problems.size === 0 ? parsed.data : null,
    ...(invoice ? { gstUncertain: childText(node, "VCHGSTSTATUSISUNCERTAIN") === "Yes" } : {}),
    unsupported: [...problems],
  };
}
