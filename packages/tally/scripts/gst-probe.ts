/**
 * Shows how a real Tally takes stock items and GST invoices. It writes, so it has the same gate as
 * real-check.ts. Run from the repository root; from WSL, bundle first and use Windows Bun:
 *
 *   bun build --target=bun packages/tally/scripts/gst-probe.ts --outfile=.local/gst-probe.js
 *   OTM_REAL_TALLY=1 WSLENV=OTM_REAL_TALLY bun.exe .local/gst-probe.js
 *
 * `.local/test-company.txt` must name the only company open, a disposable copy with GST and
 * inventory on. Everything created starts with OTM-TEST (units: OTMTEST, as Tally refuses a
 * hyphen there), is written down in `.local/gst-probe-state.json` first, and is removed.
 * `--clean` only removes. Prints pass or fail, never names or figures from the company.
 */
import { collectionItems, voucherDetail } from "../src/parse.ts";
import { collectionRequest, importRequest, type CollectionSpec } from "../src/requests.ts";
import { TallyClient, tdlString } from "../src/index.ts";
import { child, childText, children, decodeXml, escapeXml, type XmlNode } from "../src/xml.ts";

const nameFile = Bun.file(process.env.OTM_COMPANY_FILE ?? ".local/test-company.txt");
const company = (await nameFile.exists()) ? (await nameFile.text()).trim() : "";
if (process.env.OTM_REAL_TALLY !== "1" || !company) {
  console.error("Refused: set OTM_REAL_TALLY=1 and provide .local/test-company.txt.");
  process.exit(2);
}
// A request Tally cannot parse opens a box and is never answered, so give up rather than hang.
const client = new TallyClient({
  port: Number(process.env.TALLY_PORT ?? 9000),
  timeoutMs: 45_000,
});
const { companies } = await client.status();
if (companies.length !== 1 || companies[0]?.name !== company) {
  console.error("Refused: the named company must be the only one open in Tally.");
  process.exit(2);
}

let failures = 0;
// Tally remembers a deleted REMOTEID, so each run uses its own.
const RUN = Date.now().toString(36);
const remoteIdOf = (key: string) => `otm-OTM-TEST-${RUN}-${key}`;
function check(label: string, ok: boolean): void {
  if (!ok) failures++;
  console.log(`${ok ? "pass" : "FAIL"}  ${label}`);
}

// --- requests --------------------------------------------------------------

// Tally computes everything in the period whatever the filter, so the period is one month.
// Education mode takes voucher dates on the 1st, 2nd and 31st only.
const MONTH = { from: "2025-12-01", to: "2025-12-31" };
const DAY = "2025-12-01";
// Both ledger lists: invoices are written with LEDGERENTRIES, while the package reads ALLLEDGERENTRIES,
// which also holds the sales or purchase ledger of stock lines.
const VOUCHER_FETCH = "*,ALLLEDGERENTRIES.*,LEDGERENTRIES.*,ALLINVENTORYENTRIES.*";

/** Every text placed in `filter` must go through `tdlString`: a bad formula stops Tally. */
async function read(type: string, fetch: string, filter?: string): Promise<string> {
  return client.transport.send(
    collectionRequest({
      // Kinds the package does not read yet.
      type: type as CollectionSpec["type"],
      fetch,
      company,
      ...(type === "Voucher" ? MONTH : {}),
      ...(filter === undefined ? {} : { filter }),
    }),
  );
}

// Counts, not a success flag: a failed import is CREATED 0 with EXCEPTIONS, often with no reason.
async function send(id: "All Masters" | "Vouchers", message: string) {
  const out = await client.transport.send(importRequest(id, company, message), { write: true });
  const count = (tag: string) => Number(new RegExp(`<${tag}>\\s*(\\d+)`).exec(out)?.[1] ?? 0);
  return {
    created: count("CREATED"),
    altered: count("ALTERED"),
    deleted: count("DELETED"),
    ok: count("ERRORS") + count("EXCEPTIONS") === 0,
  };
}

const dates = (date: string) => date.replaceAll("-", "");
const tag = (name: string, value: string) => `<${name}>${escapeXml(value)}</${name}>`;
const nameList = (...names: string[]) =>
  `<NAME.LIST>${names.map((n) => tag("NAME", n)).join("")}</NAME.LIST>`;

// --- state -----------------------------------------------------------------

type Kind = "LEDGER" | "STOCKITEM" | "STOCKGROUP" | "UNIT";
interface State {
  vouchers: { remoteId: string; type: string }[];
  masters: { kind: Kind; name: string }[];
}
const stateFile = Bun.file(".local/gst-probe-state.json");
const state: State = (await stateFile.exists())
  ? await stateFile.json()
  : { vouchers: [], masters: [] };
const save = () => Bun.write(".local/gst-probe-state.json", JSON.stringify(state));

// Units alone drop the hyphen: Tally answers BAD UNIT NAME to OTM-TEST.
const ours = (kind: Kind, name: string) =>
  name.startsWith("OTM-TEST") || (kind === "UNIT" && name.startsWith("OTMTEST"));

async function master(kind: Kind, name: string, body: string, action = "Create") {
  // Noted before it is sent, so that an interrupted run can still remove it.
  if (!ours(kind, name)) throw new Error("A test master must carry the test prefix.");
  if (!state.masters.some((m) => m.kind === kind && m.name === name)) {
    state.masters.push({ kind, name });
    await save();
  }
  const own = kind === "UNIT" ? tag("NAME", name) : "";
  return send(
    "All Masters",
    `<${kind} NAME="${escapeXml(name)}" ACTION="${action}">${own}${body}</${kind}>`,
  );
}

/** A delete always carries a NAME.LIST: one without has stopped Tally. */
function deleteMaster(kind: Kind, name: string) {
  const own = kind === "UNIT" ? tag("NAME", name) : "";
  return send(
    "All Masters",
    `<${kind} NAME="${escapeXml(name)}" ACTION="Delete">${own}${nameList(name)}</${kind}>`,
  );
}

async function fetchVoucher(remoteId: string) {
  const xml = await read("Voucher", VOUCHER_FETCH, `$RemoteGUID = ${tdlString(remoteId)}`);
  const found = collectionItems(xml, "VOUCHER");
  return {
    node: found[0],
    count: found.length,
    raw: /<VOUCHER [\s\S]*<\/VOUCHER>/.exec(xml)?.[0] ?? "",
  };
}

const address = (node: XmlNode, type: string, action: "Alter" | "Delete") =>
  `<VOUCHER DATE="${childText(node, "DATE")}" TAGNAME="Master ID" ` +
  `TAGVALUE="${childText(node, "MASTERID").trim()}" VCHTYPE="${type}" ACTION="${action}">`;

async function clean(): Promise<void> {
  // Vouchers first: a ledger, item or unit in use cannot be deleted. The masters then go in the
  // order of who uses whom.
  for (const entry of state.vouchers.toReversed()) {
    const { node } = await fetchVoucher(entry.remoteId);
    if (node) {
      const type = childText(node, "VOUCHERTYPENAME");
      await send(
        "Vouchers",
        `${address(node, type, "Delete")}${tag("VOUCHERTYPENAME", type)}</VOUCHER>`,
      );
    } else {
      // A failed import is kept in Import Exceptions; this removes it.
      await send(
        "Vouchers",
        `<VOUCHER REMOTEID="${entry.remoteId}" VCHTYPE="${entry.type}" ACTION="Delete">` +
          `<DATE>${dates(DAY)}</DATE>${tag("VOUCHERTYPENAME", entry.type)}</VOUCHER>`,
      );
    }
    if ((await fetchVoucher(entry.remoteId)).count === 0) {
      state.vouchers.splice(state.vouchers.indexOf(entry), 1);
      await save();
    }
  }
  const prefix =
    `$Name Starting With ${tdlString("OTM-TEST")} OR ` +
    `$Name Starting With ${tdlString("OTMTEST")}`;
  const kinds = [
    ["LEDGER", "Ledger"],
    ["STOCKITEM", "StockItem"],
    ["STOCKGROUP", "StockGroup"],
    ["UNIT", "Unit"],
  ] as const;
  // Noted names too: a refused master is not in any collection but can be deleted by name.
  for (const [kind] of kinds) {
    for (const m of state.masters.filter((x) => x.kind === kind)) await deleteMaster(kind, m.name);
  }
  // Keep noting what is still there. Tally once refused to delete a unit that nothing used.
  const still: State["masters"] = [];
  for (const [kind, type] of kinds) {
    for (const node of collectionItems(await read(type, "NAME", prefix), kind)) {
      still.push({ kind, name: node.attrs.NAME ?? childText(node, "NAME") });
    }
  }
  state.masters = still;
  await save();
  check("no test vouchers left", state.vouchers.length === 0);
  check("no test masters left", still.length === 0);
}

// --- company ---------------------------------------------------------------

// The first two digits of a GSTIN, needed to make one up that matches the party's state.
const STATE_CODES: Record<string, string> = {
  "Jammu & Kashmir": "01",
  "Himachal Pradesh": "02",
  Punjab: "03",
  Chandigarh: "04",
  Uttarakhand: "05",
  Haryana: "06",
  Delhi: "07",
  Rajasthan: "08",
  "Uttar Pradesh": "09",
  Bihar: "10",
  Sikkim: "11",
  Assam: "18",
  "West Bengal": "19",
  Jharkhand: "20",
  Odisha: "21",
  Chhattisgarh: "22",
  "Madhya Pradesh": "23",
  Gujarat: "24",
  Maharashtra: "27",
  Karnataka: "29",
  Goa: "30",
  Kerala: "32",
  "Tamil Nadu": "33",
  Telangana: "36",
  "Andhra Pradesh": "37",
};

/** A made-up GSTIN with a correct check digit. */
function gstin(state: string): string {
  const stem = `${STATE_CODES[state]}AAAPA1234A1Z`;
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  [...stem].forEach((c, i) => {
    const product = chars.indexOf(c) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  });
  return stem + chars[(36 - (sum % 36)) % 36];
}

// --- probe -----------------------------------------------------------------

type Type = "Sales" | "Purchase" | "Credit Note" | "Debit Note";
/**
 * GSTR-1 reports "Cess Valuation Type is invalid or not specified" unless the master that gives a
 * line its GST rate has a Cess row with a valuation type. This is what Tally itself writes; the
 * `&#4;` is part of the value, so it must not go through `escapeXml`, which would turn it into
 * text. The words without it are not accepted.
 */
const NOT_APPLICABLE = "&#4; Not Applicable";
const UNIT = "OTMTESTNos";
const GROUP = "OTM-TEST Group";
const ITEM = "OTM-TEST Item A";
const OTHER_ITEM = "OTM-TEST Item B";

interface Line {
  ledger: string;
  debit: boolean;
  paise: number;
}
interface Invoice {
  key: string;
  type: Type;
  far: boolean;
  stock: boolean;
}

const money = (paise: number) => (paise / 100).toFixed(2);
const flagged = (debit: boolean) => `<ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>`;
const amount = (debit: boolean, paise: number) =>
  `<AMOUNT>${money(debit ? -paise : paise)}</AMOUNT>`;

// One stock line. Its ledger goes in ACCOUNTINGALLOCATIONS, without which the import fails.
// ISDEEMEDPOSITIVE is always sent: stock moves by this flag and not by the amount's sign, and a
// sale without it adds to stock. Batches are left for Tally to fill in.
function stockEntry(
  item: string,
  qty: number,
  ratePaise: number,
  ledger: string,
  debit: boolean,
): string {
  const value = amount(debit, qty * ratePaise);
  const count = `<ACTUALQTY> ${qty} ${UNIT}</ACTUALQTY><BILLEDQTY> ${qty} ${UNIT}</BILLEDQTY>`;
  return (
    `<ALLINVENTORYENTRIES.LIST>${tag("STOCKITEMNAME", item)}${flagged(debit)}` +
    `<RATE>${money(ratePaise)}/${UNIT}</RATE>${value}${count}` +
    `<ACCOUNTINGALLOCATIONS.LIST>${tag("LEDGERNAME", ledger)}${flagged(debit)}${value}` +
    "</ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>"
  );
}

/** The voucher XML. Goods are a debit on purchases and credit notes. */
function invoice(spec: Invoice, states: { home: string; other: string }, number: string): string {
  const { type, far, stock } = spec;
  const debit = type === "Purchase" || type === "Credit Note";
  const sale = type === "Sales" || type === "Credit Note";
  const party = `OTM-TEST ${far ? "Far" : "Local"} ${sale ? "Buyer" : "Seller"}`;
  const partyState = far ? states.other : states.home;
  const ledger = sale ? "OTM-TEST Sales" : "OTM-TEST Purchase";
  // 2 x 100.00 at 18% and 3 x 33.33 at 5%, then rounded off to the rupee.
  const taxes: [string, number][] = far
    ? [["OTM-TEST IGST", 4100]]
    : [
        ["OTM-TEST CGST", 2050],
        ["OTM-TEST SGST", 2050],
      ];
  const lines: Line[] = [
    // Without stock the ledger gives the GST rate, so there is one ledger for each rate.
    ...(stock
      ? []
      : [
          { ledger: `${ledger} 18`, debit, paise: 20_000 },
          { ledger: `${ledger} 5`, debit, paise: 9999 },
        ]),
    ...taxes.map(([name, paise]) => ({ ledger: name, debit, paise })),
    { ledger: "OTM-TEST Round Off", debit, paise: 1 },
  ];
  const line = (l: Line) =>
    `<LEDGERENTRIES.LIST>${tag("LEDGERNAME", l.ledger)}${flagged(l.debit)}` +
    `${amount(l.debit, l.paise)}</LEDGERENTRIES.LIST>`;
  const bill =
    `<BILLALLOCATIONS.LIST>${tag("NAME", number)}<BILLTYPE>New Ref</BILLTYPE>` +
    `${amount(!debit, 34_100)}</BILLALLOCATIONS.LIST>`;
  // Place of supply decides CGST and SGST against IGST. A purchase is supplied to our own state.
  const header =
    `<STATENAME>${escapeXml(partyState)}</STATENAME><COUNTRYOFRESIDENCE>India</COUNTRYOFRESIDENCE>` +
    "<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>" +
    tag("PARTYGSTIN", gstin(partyState)) +
    tag("PLACEOFSUPPLY", sale ? partyState : states.home) +
    "<NARRATION>OTM-TEST start</NARRATION>" +
    (type === "Sales"
      ? ""
      : // The supplier's or original invoice. A number used twice is reported as uncertain.
        `${tag("REFERENCE", `${number}-R`)}<REFERENCEDATE>${dates(DAY)}</REFERENCEDATE>`);
  return (
    `<VOUCHER REMOTEID="${remoteIdOf(spec.key)}" VCHTYPE="${type}" ACTION="Create">` +
    `<DATE>${dates(DAY)}</DATE>${tag("VOUCHERTYPENAME", type)}${tag("VOUCHERNUMBER", number)}` +
    `${tag("PARTYLEDGERNAME", party)}<ISINVOICE>Yes</ISINVOICE>` +
    // Without stock lines Tally refuses the invoice unless the view is named.
    (stock ? "" : "<PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>") +
    header +
    (stock
      ? stockEntry(ITEM, 2, 10_000, ledger, debit) + stockEntry(OTHER_ITEM, 3, 3333, ledger, debit)
      : "") +
    `<LEDGERENTRIES.LIST>${tag("LEDGERNAME", party)}${flagged(!debit)}` +
    `<ISPARTYLEDGER>Yes</ISPARTYLEDGER>${amount(!debit, 34_100)}${bill}</LEDGERENTRIES.LIST>` +
    lines.map((l) => line(l)).join("") +
    "</VOUCHER>"
  );
}

async function post(key: string, type: Type, xml: string) {
  const remoteId = remoteIdOf(key);
  state.vouchers.push({ remoteId, type });
  await save();
  const result = await send("Vouchers", xml);
  return { remoteId, result, ...(await fetchVoucher(remoteId)) };
}

const certain = (node: XmlNode | undefined) =>
  childText(node, "VCHGSTSTATUSISUNCERTAIN") === "No" &&
  childText(node, "VCHGSTSTATUSISINCLUDED") === "Yes";

const filled = (node: XmlNode | undefined, name: string) =>
  children(node, name).filter((e) => e.children.length > 0);

async function stockHeld(): Promise<number> {
  const xml = await read("StockItem", "NAME,CLOSINGBALANCE", `$Name = ${tdlString(ITEM)}`);
  return Number.parseFloat(
    childText(collectionItems(xml, "STOCKITEM")[0], "CLOSINGBALANCE") || "0",
  );
}

async function probe(): Promise<void> {
  const about = collectionItems(
    await read("Company", "NAME,ISGSTON,ISINVENTORYON,ISINTEGRATED,STATENAME"),
    "COMPANY",
  )[0];
  check("GST is on", childText(about, "ISGSTON") === "Yes");
  check("inventory is on", childText(about, "ISINVENTORYON") === "Yes");
  console.log(
    `      accounts integrated with inventory: ${childText(about, "ISINTEGRATED") || "?"}`,
  );
  const units = await read("TaxUnit", "*");
  const registered = collectionItems(units, "TAXUNIT").find((u) => u.attrs.TAXTYPE === "GST");
  const home = decodeXml(childText(registered, "STATENAME") || childText(about, "STATENAME"));
  check("the company's GST registration and state can be read", !!registered && home !== "");
  if (!STATE_CODES[home]) throw new Error("The probe does not know the company's state.");
  const states = { home, other: home === "Karnataka" ? "Maharashtra" : "Karnataka" };

  // The UQC (GST's code for the unit) is left out at first, to show what that does. The empty
  // list also clears it on a unit an interrupted run left behind.
  const unit = (uqc: string) =>
    master(
      "UNIT",
      UNIT,
      "<ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>2</DECIMALPLACES>" +
        `<REPORTINGUQCDETAILS.LIST>${uqc}</REPORTINGUQCDETAILS.LIST>`,
    );
  const made_ = await unit("");
  check("a unit can be created", made_.created + made_.altered === 1);
  await master("STOCKGROUP", GROUP, `${nameList(GROUP)}<PARENT/>`);
  // Dated GST rates as Tally holds them: CGST and SGST are half the IGST rate each. A list of dated
  // records is replaced as a whole on alter. No State Cess row is needed.
  const rates = (rate: number, cess = true) =>
    "<GSTDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><TAXABILITY>Taxable</TAXABILITY>" +
    "<SRCOFGSTDETAILS>Specify Details Here</SRCOFGSTDETAILS><STATEWISEDETAILS.LIST>" +
    "<STATENAME>&#4; Any</STATENAME>" +
    (
      [
        ["CGST", rate / 2],
        ["SGST/UTGST", rate / 2],
        ["IGST", rate],
      ] as const
    )
      .map(
        ([head, r]) =>
          `<RATEDETAILS.LIST><GSTRATEDUTYHEAD>${head}</GSTRATEDUTYHEAD>` +
          "<GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE>" +
          `<GSTRATE> ${r}</GSTRATE></RATEDETAILS.LIST>`,
      )
      .join("") +
    (cess
      ? "<RATEDETAILS.LIST><GSTRATEDUTYHEAD>Cess</GSTRATEDUTYHEAD>" +
        `<GSTRATEVALUATIONTYPE>${NOT_APPLICABLE}</GSTRATEVALUATIONTYPE></RATEDETAILS.LIST>`
      : "") +
    "</STATEWISEDETAILS.LIST></GSTDETAILS.LIST>";
  /** What makes a master give a certain line: dated rates with the Cess row, and HSN. */
  const gstOf = (supply: string, rate: number, hsn: string, cess = true) =>
    `<GSTAPPLICABLE>&#4; Applicable</GSTAPPLICABLE><GSTTYPEOFSUPPLY>${supply}</GSTTYPEOFSUPPLY>` +
    `${rates(rate, cess)}<HSNDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>` +
    `<HSNCODE>${hsn}</HSNCODE><SRCOFHSNDETAILS>Specify Details Here</SRCOFHSNDETAILS>` +
    "</HSNDETAILS.LIST>";
  const item = (name: string, rate: number, hsn: string, opening: string) =>
    master(
      "STOCKITEM",
      name,
      `${nameList(name)}<PARENT>${GROUP}</PARENT><BASEUNITS>${UNIT}</BASEUNITS>` +
        gstOf("Goods", rate, hsn) +
        opening,
    );
  await item(
    ITEM,
    18,
    "847130",
    `<OPENINGBALANCE> 10 ${UNIT}</OPENINGBALANCE><OPENINGRATE>100.00/${UNIT}</OPENINGRATE>` +
      "<OPENINGVALUE>-1000.00</OPENINGVALUE>",
  );
  await item(OTHER_ITEM, 5, "100630", "");
  check("opening stock reads back", (await stockHeld()) === 10);

  // Stock lines take their GST from the sales or purchase ledger if it has details of its own, and
  // only otherwise from the item. So the master to correct is whichever of the two is used.
  const ledger = (name: string, parent: string, extra = "") =>
    master("LEDGER", name, `${nameList(name)}${tag("PARENT", parent)}${extra}`);
  await ledger("OTM-TEST Sales", "Sales Accounts");
  await ledger("OTM-TEST Purchase", "Purchase Accounts");
  // The two above have no GST details, so stock lines take them from the item, which lets one
  // invoice carry two rates.
  for (const [side, parent] of [
    ["Sales", "Sales Accounts"],
    ["Purchase", "Purchase Accounts"],
  ] as const) {
    await ledger(`OTM-TEST ${side} 18`, parent, gstOf("Services", 18, "998311"));
    await ledger(`OTM-TEST ${side} 5`, parent, gstOf("Services", 5, "996311"));
  }
  await ledger("OTM-TEST Round Off", "Indirect Expenses");
  // Tax ledgers need only their duty head; the amounts are the caller's.
  for (const [name, head] of [
    ["CGST", "CGST"],
    ["SGST", "SGST/UTGST"],
    ["IGST", "IGST"],
  ]) {
    await ledger(
      `OTM-TEST ${name}`,
      "Duties & Taxes",
      `<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>${head}</GSTDUTYHEAD>`,
    );
  }
  for (const [name, parent, at] of [
    ["Local Buyer", "Sundry Debtors", states.home],
    ["Far Buyer", "Sundry Debtors", states.other],
    ["Local Seller", "Sundry Creditors", states.home],
    ["Far Seller", "Sundry Creditors", states.other],
  ] as const) {
    await ledger(
      `OTM-TEST ${name}`,
      parent,
      "<ISBILLWISEON>Yes</ISBILLWISEON><LEDMAILINGDETAILS.LIST>" +
        `<APPLICABLEFROM>20250401</APPLICABLEFROM>${tag("STATE", at)}<COUNTRY>India</COUNTRY>` +
        "</LEDMAILINGDETAILS.LIST><LEDGSTREGDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
        `<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>${tag("GSTIN", gstin(at))}` +
        "</LEDGSTREGDETAILS.LIST>",
    );
  }

  // A unit without a UQC leaves stock lines uncertain. The flag is stored with the voucher, so
  // correcting the master changes nothing until the voucher is sent again without GST details.
  const early: Invoice = { key: "nouqc", type: "Sales", far: false, stock: true };
  const before_ = await post("nouqc", "Sales", invoice(early, states, "OTM-TEST-U"));
  check("stock in a unit without a UQC is GST-uncertain", !certain(before_.node));
  await unit(
    "<APPLICABLEFROM>20250401</APPLICABLEFROM><REPORTINGUQCNAME>NOS-NUMBERS</REPORTINGUQCNAME>",
  );
  check(
    "correcting the unit leaves the imported invoice uncertain",
    !certain((await fetchVoucher(before_.remoteId)).node),
  );
  await send("Vouchers", invoice(early, states, "OTM-TEST-U"));
  check("sending it again then clears it", certain((await fetchVoucher(before_.remoteId)).node));

  // Every kind, with and without stock lines, in the state and outside it.
  // certain() is the flag pair Tally stores: not uncertain, and included in the return.
  let n = 0;
  const types: Type[] = ["Sales", "Purchase", "Credit Note", "Debit Note"];
  const kinds = types.flatMap((type) =>
    [
      { stock: true, far: false },
      { stock: false, far: false },
      { stock: true, far: true },
      { stock: false, far: true },
    ].map((k) => ({ type, ...k })),
  );
  for (const kind of kinds) {
    n++;
    const spec: Invoice = { ...kind, key: `p${n}` };
    const label =
      `${kind.type}, ${kind.stock ? "stock" : "no stock"}, ` + `${kind.far ? "inter" : "in"}-state`;
    const made = await post(spec.key, kind.type, invoice(spec, states, `OTM-TEST-P${n}`));
    const node = made.node;
    check(
      `${label}: accepted as an invoice`,
      made.result.created === 1 &&
        childText(node, "ISINVOICE") === "Yes" &&
        childText(node, "PERSISTEDVIEW") === "Invoice Voucher View",
    );
    if (!node) continue;
    check(`${label}: not GST-uncertain`, certain(node));
    check(
      `${label}: stock lines and batches filled in`,
      filled(node, "ALLINVENTORYENTRIES.LIST").length === (kind.stock ? 2 : 0) &&
        filled(node, "ALLINVENTORYENTRIES.LIST").every(
          (e) => !!child(child(e, "BATCHALLOCATIONS.LIST"), "GODOWNNAME"),
        ),
    );
    const read_ = voucherDetail(node);
    check(
      `${label}: ledger lines include the sales or purchase ledger, and balance`,
      read_.totalPaise === 34_100 &&
        read_.lines.some((l) => /^OTM-TEST (Sales|Purchase)( \d+)?$/.test(l.ledger)) &&
        read_.lines.reduce((s, l) => s + (l.side === "debit" ? 1 : -1) * l.amountPaise, 0) === 0,
    );
    check(
      `${label}: the bill reads back`,
      read_.lines.some((l) => l.bills?.length === 1),
    );
  }
  // Controls, so that a pass above means something.
  // The same invoice from a ledger whose rates lack the Cess row, and a number used twice.
  await ledger("OTM-TEST Sales No Cess", "Sales Accounts", gstOf("Goods", 18, "847130", false));
  const oneLine = (key: string, number: string) =>
    invoice({ key, type: "Sales", far: false, stock: true }, states, number);
  const noCess = await post(
    "nocess",
    "Sales",
    oneLine("nocess", "OTM-TEST-NC").replaceAll(">OTM-TEST Sales<", ">OTM-TEST Sales No Cess<"),
  );
  check("a rate without a Cess valuation type is GST-uncertain", !certain(noCess.node));
  const twice = await post("twice", "Sales", oneLine("twice", "OTM-TEST-P1"));
  check("a voucher number used twice is GST-uncertain", !certain(twice.node));
  // GSTR-1 lists both as duplicates, but the flag on the first one does not change.
  check(
    "the flag of the one that had the number first does not change",
    certain((await fetchVoucher(remoteIdOf("p1"))).node),
  );

  // Alter: sent back as exported, three times, then only a header field, then rebuilt.
  const spec: Invoice = { key: "alter", type: "Sales", far: false, stock: true };
  const described = invoice(spec, states, "OTM-TEST-A1").replace(
    "</STOCKITEMNAME>",
    '</STOCKITEMNAME><BASICUSERDESCRIPTION.LIST TYPE="String">' +
      "<BASICUSERDESCRIPTION>OTM-TEST desc</BASICUSERDESCRIPTION></BASICUSERDESCRIPTION.LIST>",
  );
  let now = await post("alter", "Sales", described);
  const remoteId = now.remoteId;
  // BATCHID is Tally's own and changes on every save, so it is left out of the comparison.
  const shape = (node: XmlNode | undefined) =>
    JSON.stringify(
      ["ALLINVENTORYENTRIES.LIST", "LEDGERENTRIES.LIST"].map((name) => filled(node, name)),
    ).replace(/"name":"BATCHID"[^}]*/g, "");
  const first = shape(now.node);
  const open = address(now.node!, "Sales", "Alter");
  // Three times, because some details are lost only on every other alter. ALLLEDGERENTRIES is removed:
  // it repeats LEDGERENTRIES, and Tally refuses it on an invoice.
  for (let i = 1; i <= 3; i++) {
    const inner = now.raw
      .slice(now.raw.indexOf(">") + 1, now.raw.lastIndexOf("</VOUCHER>"))
      .replace(/<ALLLEDGERENTRIES\.LIST>[\s\S]*?<\/ALLLEDGERENTRIES\.LIST>/g, "")
      .replace(/(<NARRATION[^>]*>)[^<]*/, `$1OTM-TEST alter ${i}`);
    await send("Vouchers", `${open}${inner}</VOUCHER>`);
    now = { ...now, ...(await fetchVoucher(remoteId)) };
  }
  check(
    "three alters sending lines back as exported keep them",
    now.count === 1 &&
      shape(now.node) === first &&
      childText(now.node, "NARRATION") === "OTM-TEST alter 3",
  );
  await send(
    "Vouchers",
    `${open}<VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><NARRATION>OTM-TEST header</NARRATION></VOUCHER>`,
  );
  now = { ...now, ...(await fetchVoucher(remoteId)) };
  check(
    "an alter with only a header field keeps all lines",
    shape(now.node) === first && childText(now.node, "NARRATION") === "OTM-TEST header",
  );
  // Rebuilt from our own fields: whatever they cannot express is gone afterwards.
  await send("Vouchers", invoice(spec, states, "OTM-TEST-A1").replace(/^<VOUCHER [^>]*>/, open));
  now = { ...now, ...(await fetchVoucher(remoteId)) };
  check(
    "a rebuilt stock line loses its description",
    now.count === 1 && !/OTM-TEST desc/.test(now.raw),
  );

  // Delete, then send the same REMOTEID again.
  await send(
    "Vouchers",
    `${address(now.node!, "Sales", "Delete")}<VOUCHERTYPENAME>Sales</VOUCHERTYPENAME></VOUCHER>`,
  );
  check("the altered invoice is deleted", (await fetchVoucher(remoteId)).count === 0);
  const again = await send("Vouchers", invoice(spec, states, "OTM-TEST-A1"));
  check(
    "a deleted REMOTEID sent again is reported as altered, and exists",
    again.altered === 1 && again.created === 0 && (await fetchVoucher(remoteId)).count === 1,
  );

  // What Tally takes without complaint.
  const plain = (key: string) =>
    invoice({ key, type: "Sales", far: false, stock: true }, states, `OTM-TEST-${key}`);
  const before = await stockHeld();
  const unitless = await post(
    "unit",
    "Sales",
    plain("unit").replaceAll(` ${UNIT}</`, " OTMTESTX</"),
  );
  check(
    "an unknown unit is accepted and the quantity silently dropped",
    unitless.result.created === 1 &&
      childText(filled(unitless.node, "ALLINVENTORYENTRIES.LIST")[0], "ACTUALQTY") === "",
  );
  const unsided = await post(
    "side",
    "Sales",
    plain("side").replace(/<ISDEEMEDPOSITIVE>\w+<\/ISDEEMEDPOSITIVE>/g, ""),
  );
  check(
    "a sale without ISDEEMEDPOSITIVE adds to stock",
    unsided.result.created === 1 && (await stockHeld()) === before + 2,
  );
  const unmatched = await post(
    "qty",
    "Sales",
    plain("qty").replace(`<RATE>100.00/`, "<RATE>70.00/"),
  );
  check("quantity x rate is not checked against the amount", unmatched.result.created === 1);
  // Tally keeps a refused import in its Import Exceptions; clean() removes it by REMOTEID.
  const refused = await post(
    "noalloc",
    "Sales",
    plain("noalloc").replace(
      /<ACCOUNTINGALLOCATIONS\.LIST>.*?<\/ACCOUNTINGALLOCATIONS\.LIST>/g,
      "",
    ),
  );
  check("a stock line without a ledger is refused", refused.result.created === 0);

  const inUse = await deleteMaster("STOCKITEM", ITEM);
  check("a stock item with entries cannot be deleted", inUse.deleted === 0 && !inUse.ok);
}

if (process.argv.includes("--clean")) {
  await clean();
} else {
  // Start from nothing, and remove everything even if a check throws.
  if (state.vouchers.length + state.masters.length > 0) await clean();
  try {
    await probe();
  } finally {
    await clean();
  }
}
console.log(failures === 0 ? "All checks passed." : `${failures} checks failed.`);
process.exit(failures === 0 ? 0 : 1);
