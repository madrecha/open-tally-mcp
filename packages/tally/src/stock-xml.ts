/** The XML of a stock item. An alter sends every dated GST and HSN record back, changed or not. */
import { normalizeDecimal, paiseToDecimal, type StockItem, type Taxability } from "@otm/shared";

import { TallyError } from "./errors.ts";
import {
  complexRates,
  datedRecords,
  gstOfMaster,
  recordOn,
  TAXABILITY_NAMES,
  today,
  type DatedRecord,
} from "./gst.ts";
import { compactDate } from "./values.ts";
import { escapeXml, rawChildren } from "./xml.ts";

const tag = (name: string, value: string): string => `<${name}>${escapeXml(value)}</${name}>`;

/**
 * Tally's "no value", written as it writes it. The control reference is part of the value, so it
 * must not go through `escapeXml`, which would turn it into text that Tally does not accept.
 */
const NOT_APPLICABLE = "&#4; Not Applicable";

/** Half of a percentage, exactly. */
function half(rate: string): string {
  const [whole = "", fraction = ""] = rate.split(".");
  const digits = String(BigInt(whole + fraction) * 5n).padStart(fraction.length + 2, "0");
  const at = digits.length - fraction.length - 1;
  return normalizeDecimal(`${digits.slice(0, at)}.${digits.slice(at)}`) ?? "0";
}

function rateRows(rate: string): string {
  const row = (head: string, value: string): string =>
    `<RATEDETAILS.LIST>${tag("GSTRATEDUTYHEAD", head)}` +
    "<GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE>" +
    `<GSTRATE> ${value}</GSTRATE></RATEDETAILS.LIST>`;
  return (
    row("CGST", half(rate)) +
    row("SGST/UTGST", half(rate)) +
    row("IGST", rate) +
    // Without a Cess row that has a valuation type, Tally marks the invoice GST-uncertain for good.
    "<RATEDETAILS.LIST><GSTRATEDUTYHEAD>Cess</GSTRATEDUTYHEAD>" +
    `<GSTRATEVALUATIONTYPE>${NOT_APPLICABLE}</GSTRATEVALUATIONTYPE></RATEDETAILS.LIST>`
  );
}

/** What the record held besides `replaced`, as Tally wrote it. */
const rest = (record: DatedRecord | undefined, replaced: string[]): string =>
  record
    ? rawChildren(record.xml)
        .filter((c) => !replaced.includes(c.name))
        .map((c) => c.xml)
        .join("")
    : "";

/** Every record in date order, with the one dated `from` replaced by `added`. */
const withRecord = (records: DatedRecord[], from: string, added: string): string =>
  [...records.filter((r) => r.from !== from), { from, xml: added }]
    .toSorted((a, b) => a.from.localeCompare(b.from))
    .map((r) => r.xml)
    .join("");

/** The date a change applies from: as asked, else that of the record in force, else `fallback`. */
const changeDate = (item: StockItem, records: DatedRecord[], fallback: string): string =>
  item.gstFrom ? compactDate(item.gstFrom) : (recordOn(records, today())?.from ?? fallback);

/** The `GSTDETAILS.LIST` elements to send, or "" when the rate and taxability stay as they are. */
function gstLists(item: StockItem, raw: string, booksFrom: string): string {
  if (item.taxability === undefined && item.gstRate === undefined) return "";
  const records = datedRecords(raw, "GSTDETAILS.LIST");
  const from = changeDate(item, records, booksFrom);
  const now = gstOfMaster(raw, from);
  const taxability: Taxability = item.taxability ?? "taxable";
  const rate = taxability === "taxable" ? (item.gstRate ?? now.gstRate) : "0";
  if (rate === undefined) {
    throw new TallyError("invalid", "Give the GST rate of a taxable item.");
  }
  const same =
    now.taxability === taxability &&
    (taxability !== "taxable" || now.gstRate === rate) &&
    now.cessValuationSet === true;
  if (same) return "";
  const base = records.find((r) => r.from === from) ?? recordOn(records, from);
  const complex = base && complexRates(base.node);
  if (complex) {
    throw new TallyError("unsupported", `This item has ${complex}. Change its GST in Tally.`);
  }
  const added =
    `<GSTDETAILS.LIST>${tag("APPLICABLEFROM", from)}` +
    tag("TAXABILITY", TAXABILITY_NAMES[taxability]) +
    "<SRCOFGSTDETAILS>Specify Details Here</SRCOFGSTDETAILS>" +
    rest(base, ["APPLICABLEFROM", "TAXABILITY", "SRCOFGSTDETAILS", "STATEWISEDETAILS.LIST"]) +
    `<STATEWISEDETAILS.LIST><STATENAME>&#4; Any</STATENAME>${rateRows(rate)}` +
    "</STATEWISEDETAILS.LIST></GSTDETAILS.LIST>";
  return withRecord(records, from, added);
}

function hsnLists(item: StockItem, raw: string, booksFrom: string): string {
  if (item.hsn === undefined && item.hsnDescription === undefined) return "";
  const records = datedRecords(raw, "HSNDETAILS.LIST");
  const from = changeDate(item, records, booksFrom);
  const now = gstOfMaster(raw, from);
  const code = item.hsn ?? now.hsn ?? "";
  const description = item.hsnDescription ?? now.hsnDescription ?? "";
  if (code === (now.hsn ?? "") && description === (now.hsnDescription ?? "")) return "";
  const base = records.find((r) => r.from === from) ?? recordOn(records, from);
  const added =
    `<HSNDETAILS.LIST>${tag("APPLICABLEFROM", from)}${tag("HSNCODE", code)}` +
    `${tag("HSN", description)}<SRCOFHSNDETAILS>Specify Details Here</SRCOFHSNDETAILS>` +
    rest(base, ["APPLICABLEFROM", "HSNCODE", "HSN", "SRCOFHSNDETAILS"]) +
    "</HSNDETAILS.LIST>";
  return withRecord(records, from, added);
}

export interface StockItemXml {
  action: "Create" | "Alter";
  /** The present name. */
  name: string;
  item: StockItem;
  booksFrom: string;
  /** The item as Tally wrote it; empty for a create. */
  existing?: string;
  current?: StockItem;
  aliases?: readonly string[];
}

export function stockItemXml(spec: StockItemXml): string {
  const { action, name, item, existing = "", current, aliases = [] } = spec;
  const booksFrom = compactDate(spec.booksFrom);
  const names = [item.name, ...aliases.filter((a) => a !== item.name)];
  const gst = gstLists(item, existing, booksFrom);
  let xml =
    `<STOCKITEM NAME="${escapeXml(name)}" ACTION="${action}">` +
    `<NAME.LIST>${names.map((n) => tag("NAME", n)).join("")}</NAME.LIST>`;
  if (item.group !== undefined) xml += tag("PARENT", item.group);
  if (item.unit !== undefined) xml += tag("BASEUNITS", item.unit);
  if (gst !== "") xml += "<GSTAPPLICABLE>&#4; Applicable</GSTAPPLICABLE>";
  if (item.supplyType !== undefined) {
    xml += tag("GSTTYPEOFSUPPLY", item.supplyType === "goods" ? "Goods" : "Services");
  }
  xml += gst + hsnLists(item, existing, booksFrom);
  const opening = item.opening;
  if (opening && !Bun.deepEquals(opening, current?.opening)) {
    const unit = item.unit ?? current?.unit;
    if (!unit) throw new TallyError("invalid", "Opening stock needs the item to have a unit.");
    xml += tag("OPENINGBALANCE", ` ${opening.quantity} ${unit}`);
    if (opening.rate !== undefined) xml += tag("OPENINGRATE", `${opening.rate}/${unit}`);
    // Stock held is a debit, which Tally writes as negative.
    xml += tag("OPENINGVALUE", paiseToDecimal(-opening.valuePaise));
  }
  return `${xml}</STOCKITEM>`;
}
