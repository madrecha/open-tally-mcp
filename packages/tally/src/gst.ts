/**
 * The dated GST and HSN records of a stock item or ledger, and the units and items that stock lines
 * use. Records are read from the XML as Tally wrote it, because parsing drops the control
 * references that are part of some values.
 */
import {
  normalizeDecimal,
  StockItemSchema,
  TaxabilitySchema,
  type DutyHead,
  type StockItem,
  type Taxability,
} from "@otm/shared";

import type { StockGroupInfo, StockItemInfo, UnitInfo } from "./types.ts";
import { isoDate, signedPaise } from "./values.ts";
import { child, childText, children, parseXml, rawElements, type XmlNode } from "./xml.ts";

export const TAXABILITY_NAMES: Record<Taxability, string> = {
  taxable: "Taxable",
  exempt: "Exempt",
  nil_rated: "Nil Rated",
  non_gst: "Non-GST",
};

const NONE = "Not Applicable";
/** Tally's "no value" reads back as the words. */
const valueOf = (text: string): string => (text === NONE || text === "Primary" ? "" : text);

export const masterName = (node: XmlNode): string => node.attrs.NAME ?? childText(node, "NAME");

function aliasesOf(node: XmlNode, name: string): string[] {
  return children(child(node, "LANGUAGENAME.LIST"), "NAME.LIST")
    .flatMap((list) => children(list, "NAME").map((n) => n.text))
    .filter((n) => n !== name && n !== "");
}

/** " 2.500 Nos" as the number and the unit. `null` for anything else, such as a compound unit. */
export function quantityOf(text: string): { quantity: string; unit: string } | null {
  const match = /^\s*-?\s*([\d.,]+)\s+(\S(?:.*\S)?)\s*$/.exec(text);
  const quantity = normalizeDecimal(match?.[1] ?? "");
  const unit = match?.[2] ?? "";
  // "2 Box 3 Nos" and "2 Nos = 0.5 Box".
  if (quantity === null || unit === "" || /[=\d]/.test(unit)) return null;
  return { quantity, unit };
}

/** "100.00/Nos" as the number and the unit. */
export function rateOf(text: string): { rate: string; unit: string } | null {
  const slash = text.indexOf("/");
  const rate = normalizeDecimal(text.slice(0, slash < 0 ? undefined : slash));
  if (rate === null) return null;
  return { rate, unit: slash < 0 ? "" : text.slice(slash + 1).trim() };
}

export function stockItemInfo(node: XmlNode): StockItemInfo {
  const name = masterName(node);
  return {
    name,
    aliases: aliasesOf(node, name),
    group: valueOf(childText(node, "PARENT")),
    unit: valueOf(childText(node, "BASEUNITS")),
    tallyId: childText(node, "GUID"),
    masterId: Number(childText(node, "MASTERID")),
    alterId: Number(childText(node, "ALTERID")),
    closingQuantity: childText(node, "CLOSINGBALANCE").trim(),
    closingRate: childText(node, "CLOSINGRATE").trim(),
    // Stock is a debit balance, which Tally writes as negative.
    closingValuePaise: 0 - signedPaise(childText(node, "CLOSINGVALUE")),
  };
}

export function stockGroupInfo(node: XmlNode): StockGroupInfo {
  return {
    name: masterName(node),
    parent: valueOf(childText(node, "PARENT")),
    tallyId: childText(node, "GUID"),
  };
}

export function unitInfo(node: XmlNode): UnitInfo {
  const uqc = children(node, "REPORTINGUQCDETAILS.LIST").findLast((r) => r.children.length > 0);
  return {
    name: masterName(node),
    formalName: childText(node, "ORIGINALNAME"),
    compound: childText(node, "ISSIMPLEUNIT") === "No",
    decimalPlaces: Number(childText(node, "DECIMALPLACES") || 0),
    uqc: valueOf(childText(uqc, "REPORTINGUQCNAME")),
  };
}

export interface DatedRecord {
  /** `APPLICABLEFROM` as `yyyymmdd`. */
  from: string;
  xml: string;
  node: XmlNode;
}

/** The dated records of one list, oldest first. */
export function datedRecords(masterXml: string, list: string): DatedRecord[] {
  return rawElements(masterXml, list)
    .map((xml) => {
      const node = parseXml(xml).children[0]!;
      return { from: childText(node, "APPLICABLEFROM"), xml, node };
    })
    .filter((r) => r.from !== "")
    .toSorted((a, b) => a.from.localeCompare(b.from));
}

/** The record that applies on `date` (`yyyymmdd`): the newest one not dated later. */
export const recordOn = (records: DatedRecord[], date: string): DatedRecord | undefined =>
  records.findLast((r) => r.from <= date);

export const today = (): string => new Date().toISOString().slice(0, 10).replaceAll("-", "");

/** Whether the record has rates of its own that one number cannot express. */
export function complexRates(record: XmlNode): string | null {
  const states = children(record, "STATEWISEDETAILS.LIST").filter((s) => s.children.length > 0);
  if (states.length > 1) return "GST rates that differ by state";
  const state = states[0];
  if (state && !["Any", ""].includes(childText(state, "STATENAME"))) {
    return "GST rates that differ by state";
  }
  if (children(state, "GSTSLABRATES.LIST").some((s) => s.children.length > 0)) {
    return "GST slab rates";
  }
  return null;
}

export interface GstOfMaster {
  taxability?: Taxability;
  gstRate?: string;
  cessValuationSet?: boolean;
  reverseCharge: boolean;
  hsn?: string;
  hsnDescription?: string;
  /** `APPLICABLEFROM` of the GST record in force. */
  gstFrom?: string;
  unsupported: string[];
}

/** The GST details a stock item or ledger has of its own on `date`. */
export function gstOfMaster(masterXml: string, date: string): GstOfMaster {
  const out: GstOfMaster = { reverseCharge: false, unsupported: [] };
  const hsn = recordOn(datedRecords(masterXml, "HSNDETAILS.LIST"), date);
  const code = childText(hsn?.node, "HSNCODE");
  const description = childText(hsn?.node, "HSN");
  if (code !== "") out.hsn = code;
  if (description !== "") out.hsnDescription = description;

  const record = recordOn(datedRecords(masterXml, "GSTDETAILS.LIST"), date);
  if (!record) return out;
  out.reverseCharge = childText(record.node, "ISREVERSECHARGEAPPLICABLE") === "Yes";
  const word = valueOf(childText(record.node, "TAXABILITY"));
  const taxability = Object.entries(TAXABILITY_NAMES).find(([, name]) => name === word)?.[0];
  // Without a taxability the record only points elsewhere, such as to the stock group.
  if (word === "") return out;
  if (taxability) out.taxability = TaxabilitySchema.parse(taxability);
  else out.unsupported.push(`the taxability "${word}"`);
  out.gstFrom = record.from;

  const complex = complexRates(record.node);
  if (complex) out.unsupported.push(complex);
  const rows = rawElements(record.xml, "RATEDETAILS.LIST").map((xml) => {
    const node = parseXml(xml).children[0]!;
    return {
      head: childText(node, "GSTRATEDUTYHEAD"),
      rate: normalizeDecimal(childText(node, "GSTRATE")),
      valuation: /<GSTRATEVALUATIONTYPE[^>]*>([^<]*)</.exec(xml)?.[1]?.trim() ?? "",
    };
  });
  if (rows.length === 0) return out;
  const cess = rows.find((r) => r.head === "Cess");
  // The words without the control reference before them are not accepted by Tally.
  out.cessValuationSet = !!cess && cess.valuation !== "" && cess.valuation !== NONE;
  const igst = rows.find((r) => r.head === "IGST")?.rate;
  if (!complex && igst != null) out.gstRate = igst;
  return out;
}

export function dutyHeadOf(taxType: string, head: string): DutyHead | undefined {
  if (taxType !== "GST") return undefined;
  const heads: Record<string, DutyHead> = {
    CGST: "cgst",
    "Central Tax": "cgst",
    "SGST/UTGST": "sgst",
    "State Tax": "sgst",
    "UT Tax": "sgst",
    IGST: "igst",
    "Integrated Tax": "igst",
    Cess: "cess",
  };
  return heads[head] ?? "other";
}

/** A stock item in the shared form, and what of it that form leaves out. */
export function stockItemOf(
  node: XmlNode,
  raw: string,
  date: string,
): { item: StockItem; cessValuationSet?: boolean; unsupported: string[] } {
  const info = stockItemInfo(node);
  const gst = gstOfMaster(raw, date);
  const unsupported = new Set(gst.unsupported);
  const supply = childText(node, "GSTTYPEOFSUPPLY");
  const opening = quantityOf(childText(node, "OPENINGBALANCE"));
  const openingValue = childText(node, "OPENINGVALUE");
  const openingRate = rateOf(childText(node, "OPENINGRATE"));
  if (childText(node, "OPENINGBALANCE").trim() !== "" && !opening) {
    unsupported.add("opening stock in a compound or alternate unit");
  }
  if (valueOf(childText(node, "ADDITIONALUNITS")) !== "") unsupported.add("an alternate unit");
  if (childText(node, "ISBATCHWISEON") === "Yes") unsupported.add("batches");
  if (gst.reverseCharge) unsupported.add("reverse charge");

  const raw_ = {
    name: info.name,
    group: info.group,
    unit: info.unit,
    supplyType: supply === "Goods" ? "goods" : supply === "Services" ? "services" : undefined,
    hsn: gst.hsn,
    hsnDescription: gst.hsnDescription,
    taxability: gst.taxability,
    // Tally holds a zero rate for what is not taxable, which says nothing.
    gstRate: gst.taxability === "taxable" || !gst.taxability ? gst.gstRate : undefined,
    gstFrom: gst.gstFrom === undefined ? undefined : isoDate(gst.gstFrom),
    opening:
      opening && opening.quantity !== "0"
        ? {
            quantity: opening.quantity,
            ...(openingRate && openingRate.rate !== "0" ? { rate: openingRate.rate } : {}),
            valuePaise: Math.abs(signedPaise(openingValue)),
          }
        : undefined,
  };
  const filled = Object.fromEntries(Object.entries(raw_).filter(([, v]) => v !== "" && v != null));
  // Old books can hold values our rules would refuse; leave those out.
  let parsed = StockItemSchema.safeParse(filled);
  if (!parsed.success) {
    const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
    for (const field of bad) unsupported.add(field === "hsn" ? "the HSN code" : field);
    parsed = StockItemSchema.safeParse(
      Object.fromEntries(Object.entries(filled).filter(([k]) => !bad.has(k))),
    );
  }
  if (!parsed.success) unsupported.add("values outside the supported limits");
  return {
    item: parsed.success ? parsed.data : { name: info.name },
    ...(gst.cessValuationSet === undefined ? {} : { cessValuationSet: gst.cessValuationSet }),
    unsupported: [...unsupported],
  };
}
