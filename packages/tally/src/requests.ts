/** The XML requests. Every value placed in them is escaped here. */
import { compactDate } from "./values.ts";
import { escapeXml } from "./xml.ts";

export interface Scope {
  company?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
}

function variables(scope: Scope): string {
  const { company, from, to } = scope;
  return (
    "<STATICVARIABLES><SVEXPORTFORMAT>$$SysName:XML</SVEXPORTFORMAT>" +
    (company === undefined ? "" : `<SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY>`) +
    (from === undefined ? "" : `<SVFROMDATE TYPE="Date">${compactDate(from)}</SVFROMDATE>`) +
    (to === undefined ? "" : `<SVTODATE TYPE="Date">${compactDate(to)}</SVTODATE>`) +
    "</STATICVARIABLES>"
  );
}

function exportEnvelope(type: "Collection" | "Data", id: string, desc: string): string {
  return (
    "<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Export</TALLYREQUEST>" +
    `<TYPE>${type}</TYPE><ID>${escapeXml(id)}</ID></HEADER><BODY><DESC>${desc}</DESC></BODY></ENVELOPE>`
  );
}

export interface CollectionSpec extends Scope {
  type:
    | "Company"
    | "Ledger"
    | "Group"
    | "VoucherType"
    | "Voucher"
    | "Bill"
    | "StockItem"
    | "StockGroup"
    | "Unit"
    | "TaxUnit";
  fetch: string;
  /** TDL formula. Build any text in it with `tdlString`: a malformed one leaves Tally hanging. */
  filter?: string;
}

export function collectionRequest(spec: CollectionSpec): string {
  const filtered = spec.filter !== undefined;
  return exportEnvelope(
    "Collection",
    "OtmCollection",
    variables(spec) +
      '<TDL><TDLMESSAGE><COLLECTION NAME="OtmCollection" ISMODIFY="No">' +
      `<TYPE>${spec.type}</TYPE><FETCH>${spec.fetch}</FETCH>` +
      (filtered ? "<FILTER>OtmFilter</FILTER>" : "") +
      "</COLLECTION>" +
      (spec.filter === undefined
        ? ""
        : `<SYSTEM TYPE="Formulae" NAME="OtmFilter">${escapeXml(spec.filter)}</SYSTEM>`) +
      "</TDLMESSAGE></TDL>",
  );
}

/** One of Tally's own reports, such as "Balance Sheet". */
export function reportRequest(report: string, scope: Scope): string {
  return exportEnvelope("Data", report, variables(scope));
}

/** Asks which period Tally really applied, and whether it is in Education mode. */
export function periodRequest(scope: Scope): string {
  const fields = [
    ["From", '$$PyrlYYYYMMDDFormat:##SVFromDate:""', "FROMDATE"],
    ["To", '$$PyrlYYYYMMDDFormat:##SVToDate:""', "TODATE"],
    ["Edu", "$$LicenseInfo:IsEducationalMode", "EDUCATION"],
  ] as const;
  const definitions = fields
    .map(
      ([name, set, tag]) =>
        `<FIELD NAME="Otm${name}"><SET>${escapeXml(set)}</SET><XMLTAG>${tag}</XMLTAG></FIELD>`,
    )
    .join("");
  return exportEnvelope(
    "Data",
    "OtmPeriod",
    variables(scope) +
      '<TDL><TDLMESSAGE><REPORT NAME="OtmPeriod"><FORMS>OtmForm</FORMS></REPORT>' +
      '<FORM NAME="OtmForm"><PARTS>OtmPart</PARTS><XMLTAG>DATA</XMLTAG></FORM>' +
      '<PART NAME="OtmPart"><LINES>OtmLine</LINES><REPEAT>OtmLine : OtmCompany</REPEAT>' +
      "<SCROLLED>Vertical</SCROLLED></PART>" +
      '<LINE NAME="OtmLine"><FIELDS>OtmFrom,OtmTo,OtmEdu</FIELDS><XMLTAG>ROW</XMLTAG></LINE>' +
      definitions +
      '<COLLECTION NAME="OtmCompany"><TYPE>Company</TYPE><FILTER>OtmCurrent</FILTER></COLLECTION>' +
      '<SYSTEM TYPE="Formulae" NAME="OtmCurrent">$Name = ##SVCurrentCompany</SYSTEM>' +
      "</TDLMESSAGE></TDL>",
  );
}

/** `message` is ready-made XML for one LEDGER, STOCKITEM or VOUCHER element. */
export function importRequest(
  id: "All Masters" | "Vouchers",
  company: string,
  message: string,
): string {
  return (
    "<ENVELOPE><HEADER><VERSION>1</VERSION><TALLYREQUEST>Import</TALLYREQUEST><TYPE>Data</TYPE>" +
    `<ID>${id}</ID></HEADER><BODY><DESC><STATICVARIABLES>` +
    `<SVCURRENTCOMPANY>${escapeXml(company)}</SVCURRENTCOMPANY></STATICVARIABLES></DESC>` +
    `<DATA><TALLYMESSAGE xmlns:UDF="TallyUDF">${message}</TALLYMESSAGE></DATA></BODY></ENVELOPE>`
  );
}

export const SUMMARY_FIELDS =
  "DATE,GUID,MASTERID,ALTERID,VOUCHERTYPENAME,VOUCHERNUMBER,PARTYLEDGERNAME,NARRATION,REFERENCE," +
  "ISCANCELLED,ISOPTIONAL,ALLLEDGERENTRIES.LEDGERNAME,ALLLEDGERENTRIES.AMOUNT";

const flag = (method: string): string => `if $${method} then "Yes" else "No"`;

const HEADER_FIELDS: [tag: string, set: string][] = [
  ["D", '$$PyrlYYYYMMDDFormat:$Date:""'],
  ["G", "$Guid"],
  ["M", "$MasterID"],
  ["A", "$AlterID"],
  ["T", "$VoucherTypeName"],
  ["N", "$VoucherNumber"],
  ["P", "$PartyLedgerName"],
  ["R", "$Narration"],
  ["F", "$Reference"],
  ["C", flag("IsCancelled")],
  ["O", flag("IsOptional")],
];
const ENTRY_FIELDS: [tag: string, set: string][] = [
  ["L", "$LedgerName"],
  [
    "X",
    "$$StringFindAndReplace:(if $$IsDebit:$Amount then -$$NumValue:$Amount " +
      'else $$NumValue:$Amount):"(-)":"-"',
  ],
];

const fieldXml = ([tag, set]: [string, string]): string =>
  `<FIELD NAME="OtmF${tag}"><SET>${escapeXml(set)}</SET><XMLTAG>${tag}</XMLTAG></FIELD>`;
const fieldNames = (fields: [string, string][]): string =>
  fields.map(([tag]) => `OtmF${tag}`).join(",");

/**
 * Voucher headers and ledger lines through a report of our own. The reply is about a seventh of
 * the size of the collection export, with the same values.
 */
export function voucherReportRequest(spec: Scope & { filter: string }): string {
  return exportEnvelope(
    "Data",
    "OtmVouchers",
    variables(spec) +
      '<TDL><TDLMESSAGE><REPORT NAME="OtmVouchers"><FORMS>OtmForm</FORMS></REPORT>' +
      '<FORM NAME="OtmForm"><PARTS>OtmPart</PARTS><XMLTAG>DATA</XMLTAG></FORM>' +
      '<PART NAME="OtmPart"><LINES>OtmVoucher</LINES><REPEAT>OtmVoucher : OtmCollection</REPEAT>' +
      "<SCROLLED>Vertical</SCROLLED></PART>" +
      `<LINE NAME="OtmVoucher"><FIELDS>${fieldNames(HEADER_FIELDS)}</FIELDS><XMLTAG>V</XMLTAG>` +
      "<EXPLODE>OtmEntries</EXPLODE></LINE>" +
      '<PART NAME="OtmEntries"><LINES>OtmEntry</LINES>' +
      "<REPEAT>OtmEntry : AllLedgerEntries</REPEAT><SCROLLED>Vertical</SCROLLED></PART>" +
      `<LINE NAME="OtmEntry"><FIELDS>${fieldNames(ENTRY_FIELDS)}</FIELDS><XMLTAG>E</XMLTAG></LINE>` +
      [...HEADER_FIELDS, ...ENTRY_FIELDS].map(fieldXml).join("") +
      '<COLLECTION NAME="OtmCollection"><TYPE>Voucher</TYPE>' +
      `<FETCH>${SUMMARY_FIELDS}</FETCH><FILTER>OtmFilter</FILTER></COLLECTION>` +
      `<SYSTEM TYPE="Formulae" NAME="OtmFilter">${escapeXml(spec.filter)}</SYSTEM>` +
      "</TDLMESSAGE></TDL>",
  );
}
