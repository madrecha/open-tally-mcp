/**
 * Checks stock items and GST invoices against a real Tally, through the client. It writes, so it
 * has the same gate as real-check.ts. Run from the repository root; from WSL, bundle first:
 *
 *   bun build --target=bun packages/tally/scripts/real-invoices.ts --outfile=.local/real-invoices.js
 *   OTM_REAL_TALLY=1 WSLENV=OTM_REAL_TALLY bun.exe .local/real-invoices.js
 *
 * `.local/test-company.txt` must name the only company open, a disposable copy with GST and
 * inventory on. Everything created starts with OTM-TEST (the unit: OTMTEST, as Tally refuses a
 * hyphen there), is written down in `.local/real-invoices-state.json` first, and is removed.
 * `--clean` only removes. Prints pass or fail, never names or figures from the company.
 */
import type { StockItem, Voucher, VoucherItem, VoucherParty, VoucherType } from "@otm/shared";

import { collectionItems } from "../src/parse.ts";
import { collectionRequest, importRequest, type CollectionSpec } from "../src/requests.ts";
import { TallyClient, TallyError, tdlString, type VoucherWriteResult } from "../src/index.ts";
import { childText, escapeXml } from "../src/xml.ts";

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
function check(label: string, ok: boolean): void {
  if (!ok) failures++;
  console.log(`${ok ? "pass" : "FAIL"}  ${label}`);
}
const hidden = (error: unknown): string =>
  (error instanceof Error ? error.message : String(error)).replaceAll(company, "<company>");
/** Runs one check that may throw. A timeout ends the run: Tally may be showing a box. */
/** True when all hold; names those that do not. */
function all(conditions: Record<string, boolean>): boolean {
  const failed = Object.keys(conditions).filter((name) => !conditions[name]);
  if (failed.length > 0) console.log(`      not: ${failed.join(", ")}`);
  return failed.length === 0;
}
async function attempt(label: string, run: () => Promise<boolean>): Promise<boolean> {
  try {
    const ok = await run();
    check(label, ok);
    return ok;
  } catch (error) {
    check(`${label}: ${hidden(error)}`, false);
    if (error instanceof TallyError && ["timeout", "not_running"].includes(error.code)) throw error;
    return false;
  }
}

const P = "OTM-TEST";
const UNIT = "OTMTESTNos";
const GROUP = `${P} Group`;
const ITEM = `${P} Item "A" & <1>`;
const OTHER = `${P} Item B`;
const DAY = "2025-12-01";
const NEXT_DAY = "2025-12-02";
const RUN = Date.now().toString(36);
const ODD = `& <tag> "quoted"; 'single'`;

// --- state -----------------------------------------------------------------

type Kind = "LEDGER" | "STOCKITEM" | "STOCKGROUP" | "UNIT";
interface State {
  requests: { requestId: string; type: string }[];
  masters: { kind: Kind; name: string }[];
}
const STATE = ".local/real-invoices-state.json";
const state: State = (await Bun.file(STATE).exists())
  ? await Bun.file(STATE).json()
  : { requests: [], masters: [] };
const save = () => Bun.write(STATE, JSON.stringify(state));

async function note(kind: Kind, name: string): Promise<void> {
  if (!name.startsWith(kind === "UNIT" ? "OTMTEST" : P)) throw new Error("Not a test name.");
  if (state.masters.some((m) => m.kind === kind && m.name === name)) return;
  state.masters.push({ kind, name });
  await save();
}

// --- raw requests, for what the client does not write ----------------------

const tag = (name: string, value: string) => `<${name}>${escapeXml(value)}</${name}>`;

async function send(id: "All Masters" | "Vouchers", message: string): Promise<boolean> {
  await client.requireCompany(company);
  const out = await client.transport.send(importRequest(id, company, message), { write: true });
  const count = (name: string) => Number(new RegExp(`<${name}>\\s*(\\d+)`).exec(out)?.[1] ?? 0);
  return count("ERRORS") + count("EXCEPTIONS") === 0;
}

async function master(kind: Kind, name: string, body: string): Promise<boolean> {
  await note(kind, name);
  const own = kind === "UNIT" ? tag("NAME", name) : "";
  const names = kind === "UNIT" ? "" : `<NAME.LIST>${tag("NAME", name)}</NAME.LIST>`;
  return send(
    "All Masters",
    `<${kind} NAME="${escapeXml(name)}" ACTION="Create">${own}${names}${body}</${kind}>`,
  );
}

/** A delete always carries a NAME.LIST: one without has stopped Tally. */
const deleteMaster = (kind: Kind, name: string) =>
  send(
    "All Masters",
    `<${kind} NAME="${escapeXml(name)}" ACTION="Delete">${kind === "UNIT" ? tag("NAME", name) : ""}` +
      `<NAME.LIST>${tag("NAME", name)}</NAME.LIST></${kind}>`,
  );

async function testNames(type: CollectionSpec["type"], kind: Kind): Promise<string[]> {
  const filter = `$Name Starting With ${tdlString(P)} OR $Name Starting With ${tdlString("OTMTEST")}`;
  const xml = await client.transport.send(
    collectionRequest({ type, company, fetch: "NAME", filter }),
  );
  return collectionItems(xml, kind)
    .map((n) => n.attrs.NAME ?? childText(n, "NAME"))
    .filter((name) => name.startsWith(P) || name.startsWith("OTMTEST"));
}

async function testVouchers() {
  const { vouchers } = await client.searchVouchers(company, {
    from: "2025-12-01",
    to: "2025-12-31",
    text: P,
    limit: 500,
    allMatches: true,
  });
  return vouchers.filter((v) => v.lines.every((l) => l.ledger.startsWith(P)));
}

async function clean(): Promise<void> {
  // Vouchers first: what they use cannot be deleted.
  for (const { requestId, type } of state.requests.toReversed()) {
    const found = await client.getVoucher(company, { requestId, date: DAY });
    if (found) await client.deleteVoucher(company, found.tallyId, { date: found.date });
    else {
      // A failed import is kept in Import Exceptions and holds on to its masters.
      await send(
        "Vouchers",
        `<VOUCHER REMOTEID="otm-${requestId}" VCHTYPE="${type}" ACTION="Delete">` +
          `<DATE>${DAY.replaceAll("-", "")}</DATE>${tag("VOUCHERTYPENAME", type)}</VOUCHER>`,
      );
    }
  }
  for (const v of await testVouchers()) {
    await client.deleteVoucher(company, v.tallyId, { date: v.date });
  }
  state.requests = [];
  await save();
  const kinds = [
    ["LEDGER", "Ledger"],
    ["STOCKITEM", "StockItem"],
    ["STOCKGROUP", "StockGroup"],
    ["UNIT", "Unit"],
  ] as const;
  const still: State["masters"] = [];
  for (const [kind, type] of kinds) {
    const noted = state.masters.filter((m) => m.kind === kind).map((m) => m.name);
    const held = await testNames(type, kind);
    for (const name of new Set([...noted, ...held])) await deleteMaster(kind, name);
    for (const name of await testNames(type, kind)) still.push({ kind, name });
  }
  state.masters = still;
  await save();
  check("no test vouchers left", (await testVouchers()).length === 0);
  check(`no test masters left (${still.length} remain)`, still.length === 0);
}

// --- masters ---------------------------------------------------------------

// The first two digits of a GSTIN, to make one up that matches the party's state.
const STATE_CODES: Record<string, string> = Object.fromEntries(
  (
    "Jammu & Kashmir:01,Himachal Pradesh:02,Punjab:03,Chandigarh:04,Uttarakhand:05,Haryana:06," +
    "Delhi:07,Rajasthan:08,Uttar Pradesh:09,Bihar:10,Assam:18,West Bengal:19,Jharkhand:20," +
    "Odisha:21,Chhattisgarh:22,Madhya Pradesh:23,Gujarat:24,Maharashtra:27,Karnataka:29,Goa:30," +
    "Kerala:32,Tamil Nadu:33,Telangana:36,Andhra Pradesh:37"
  )
    .split(",")
    .map((pair) => pair.split(":")),
);

/** A made-up GSTIN with a correct check digit. */
function gstin(at: string): string {
  const stem = `${STATE_CODES[at]}AAAPA1234A1Z`;
  const chars = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let sum = 0;
  [...stem].forEach((c, i) => {
    const product = chars.indexOf(c) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  });
  return stem + chars[(36 - (sum % 36)) % 36];
}

const rateRow = (head: string, rate: number) =>
  `<RATEDETAILS.LIST><GSTRATEDUTYHEAD>${head}</GSTRATEDUTYHEAD>` +
  "<GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE>" +
  `<GSTRATE> ${rate}</GSTRATE></RATEDETAILS.LIST>`;
const SERVICE_GST =
  "<GSTAPPLICABLE>&#4; Applicable</GSTAPPLICABLE><GSTTYPEOFSUPPLY>Services</GSTTYPEOFSUPPLY>" +
  "<GSTDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><TAXABILITY>Taxable</TAXABILITY>" +
  "<SRCOFGSTDETAILS>Specify Details Here</SRCOFGSTDETAILS><STATEWISEDETAILS.LIST>" +
  "<STATENAME>&#4; Any</STATENAME>" +
  rateRow("CGST", 9) +
  rateRow("SGST/UTGST", 9) +
  rateRow("IGST", 18) +
  "<RATEDETAILS.LIST><GSTRATEDUTYHEAD>Cess</GSTRATEDUTYHEAD>" +
  "<GSTRATEVALUATIONTYPE>&#4; Not Applicable</GSTRATEVALUATIONTYPE></RATEDETAILS.LIST>" +
  "</STATEWISEDETAILS.LIST></GSTDETAILS.LIST>" +
  "<HSNDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><HSNCODE>998311</HSNCODE>" +
  "<SRCOFHSNDETAILS>Specify Details Here</SRCOFHSNDETAILS></HSNDETAILS.LIST>";

async function setUp(home: string, other: string): Promise<void> {
  check(
    "unit made",
    await master(
      "UNIT",
      UNIT,
      "<ISSIMPLEUNIT>Yes</ISSIMPLEUNIT><DECIMALPLACES>2</DECIMALPLACES>" +
        "<REPORTINGUQCDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
        "<REPORTINGUQCNAME>NOS-NUMBERS</REPORTINGUQCNAME></REPORTINGUQCDETAILS.LIST>",
    ),
  );
  check("stock group made", await master("STOCKGROUP", GROUP, "<PARENT/>"));
  const ledger = (name: string, parent: string, extra = "") =>
    master("LEDGER", `${P} ${name}`, tag("PARENT", parent) + extra);
  await ledger("Sales", "Sales Accounts");
  await ledger("Purchase", "Purchase Accounts");
  await ledger("Sales Service", "Sales Accounts", SERVICE_GST);
  await ledger("Purchase Service", "Purchase Accounts", SERVICE_GST);
  await ledger("Round Off", "Indirect Expenses");
  for (const [name, head] of [
    ["CGST", "CGST"],
    ["SGST", "SGST/UTGST"],
    ["IGST", "IGST"],
  ] as const) {
    await ledger(
      name,
      "Duties & Taxes",
      `<TAXTYPE>GST</TAXTYPE><GSTDUTYHEAD>${head}</GSTDUTYHEAD>`,
    );
  }
  for (const [name, parent, at] of [
    ["Local Buyer", "Sundry Debtors", home],
    ["Far Buyer", "Sundry Debtors", other],
    ["North Buyer", "Sundry Debtors", "Jammu & Kashmir"],
    ["Local Seller", "Sundry Creditors", home],
    ["Far Seller", "Sundry Creditors", other],
  ] as const) {
    await ledger(
      name,
      parent,
      "<ISBILLWISEON>Yes</ISBILLWISEON><LEDMAILINGDETAILS.LIST>" +
        `<APPLICABLEFROM>20250401</APPLICABLEFROM>${tag("STATE", at)}<COUNTRY>India</COUNTRY>` +
        "</LEDMAILINGDETAILS.LIST><LEDGSTREGDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
        `<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>${tag("GSTIN", gstin(at))}` +
        "</LEDGSTREGDETAILS.LIST>",
    );
  }
}

// --- stock items -----------------------------------------------------------

const item: StockItem = {
  name: ITEM,
  group: GROUP,
  unit: UNIT,
  supplyType: "goods",
  hsn: "847130",
  hsnDescription: `${P} goods & <more>`,
  taxability: "taxable",
  gstRate: "18",
  opening: { quantity: "10", rate: "100", valuePaise: 1000_00 },
};

async function stockItems(): Promise<void> {
  await note("STOCKITEM", ITEM);
  await attempt("stock item created and read back", async () => {
    await client.createStockItem(company, item);
    const got = await client.getStockItem(company, ITEM);
    return (
      !!got &&
      got.cessValuationSet === true &&
      got.unsupported.length === 0 &&
      got.item.gstRate === "18" &&
      got.item.opening?.valuePaise === 1000_00 &&
      got.closingQuantity.startsWith("10")
    );
  });
  await attempt("unit, UQC and group read back", async () => {
    const unit = (await client.units(company)).find((u) => u.name === UNIT);
    const group = (await client.stockGroups(company)).some((g) => g.name === GROUP);
    return group && unit?.uqc === "NOS-NUMBERS" && unit.decimalPlaces === 2 && !unit.compound;
  });
  await attempt("stock item found by search", async () => {
    const found = await client.findMaster(company, "OTM-TEST Item", { kinds: ["stockItem"] });
    return found.some((m) => m.name === ITEM);
  });
  const renamed = `${ITEM} new`;
  await note("STOCKITEM", renamed);
  await attempt("rate from a later date keeps the older one; rename", async () => {
    const changes = { name: renamed, gstRate: "5", gstFrom: "2025-12-31" };
    await client.alterStockItem(company, ITEM, changes);
    const old = await client.getStockItem(company, renamed, NEXT_DAY);
    const now = await client.getStockItem(company, renamed, "2025-12-31");
    return (
      old?.item.gstRate === "18" &&
      now?.item.gstRate === "5" &&
      now.item.hsn === "847130" &&
      now.cessValuationSet === true &&
      now.item.opening?.valuePaise === 1000_00
    );
  });
  await attempt("HSN changed, rates kept", async () => {
    await client.alterStockItem(company, renamed, { name: renamed, hsn: "847141" });
    const old = await client.getStockItem(company, renamed, NEXT_DAY);
    const now = await client.getStockItem(company, renamed, "2025-12-31");
    return old?.item.gstRate === "18" && now?.item.gstRate === "5" && now.item.hsn === "847141";
  });
  await attempt("stock item deleted", async () => {
    await client.deleteStockItem(company, renamed);
    return (await client.getStockItem(company, renamed)) === null;
  });
  for (const taxability of ["exempt", "nil_rated", "non_gst"] as const) {
    const name = `${P} ${taxability}`;
    await note("STOCKITEM", name);
    await attempt(`a ${taxability} item reads back as such`, async () => {
      await client.createStockItem(company, { name, unit: UNIT, supplyType: "goods", taxability });
      const got = await client.getStockItem(company, name);
      await client.deleteStockItem(company, name);
      return got?.item.taxability === taxability && got.unsupported.length === 0;
    });
  }
  await note("STOCKITEM", ITEM);
  await note("STOCKITEM", OTHER);
  await attempt("items for the invoices made", async () => {
    await client.createStockItem(company, item);
    await client.createStockItem(company, { ...item, name: OTHER, hsn: "100630" });
    return true;
  });
}

// --- invoices --------------------------------------------------------------

const TALLY_TYPES = {
  sales: "Sales",
  purchase: "Purchase",
  credit_note: "Credit Note",
  debit_note: "Debit Note",
} as const;
type Type = keyof typeof TALLY_TYPES;
const TYPES = Object.keys(TALLY_TYPES) as Type[];
let count = 0;

const sideOf = (type: Type) =>
  type === "sales" || type === "debit_note"
    ? ({ value: "credit", party: "debit" } as const)
    : ({ value: "debit", party: "credit" } as const);

function invoice(type: Type, stock: boolean, far: boolean): Voucher {
  // GST allows 16 characters in an invoice number; a longer one is marked uncertain.
  const number = `${P}${RUN.slice(-4)}-${++count}`;
  const { value, party: partySide } = sideOf(type);
  const sale = type === "sales" || type === "credit_note";
  const party = `${P} ${far ? "Far" : "Local"} ${sale ? "Buyer" : "Seller"}`;
  const ledger = `${P} ${sale ? "Sales" : "Purchase"}`;
  // 2 x 100.00 and 3 x 33.33 less 10%, or a service of 290.00, at 18%, rounded to the rupee.
  const tax = far ? 52_20 : 26_10;
  const items: VoucherItem[] = [
    {
      item: ITEM,
      quantity: "2",
      unit: UNIT,
      rate: "100",
      amountPaise: 200_00,
      ledger,
      side: value,
      description: `${P} first line ${ODD}\nsecond line`,
    },
    {
      item: OTHER,
      quantity: "3",
      unit: UNIT,
      rate: "33.33",
      discountPercent: "10",
      amountPaise: 89_99,
      ledger,
      side: value,
    },
  ];
  const base = stock ? 289_99 : 290_00;
  const taxes = far ? ["IGST"] : ["CGST", "SGST"];
  const taxed = base + tax * taxes.length;
  const total = Math.round(taxed / 100) * 100;
  const round = total - taxed;
  return {
    type: type as VoucherType,
    date: DAY,
    voucherNumber: number,
    narration: `${P} ${ODD}`,
    party: { ledger: party },
    ...(type === "sales" ? {} : { reference: `${number}-R`, referenceDate: DAY }),
    lines: [
      {
        ledger: party,
        side: partySide,
        amountPaise: total,
        bills: [{ type: "new", name: number, amountPaise: total }],
      },
      ...(stock ? [] : [{ ledger: `${ledger} Service`, side: value, amountPaise: base }]),
      ...taxes.map((n) => ({ ledger: `${P} ${n}`, side: value, amountPaise: tax })),
      ...(round === 0
        ? []
        : [
            {
              ledger: `${P} Round Off`,
              side: round > 0 ? value : partySide,
              amountPaise: Math.abs(round),
            },
          ]),
    ],
    ...(stock ? { items } : {}),
  };
}

const held = async () =>
  Number.parseFloat((await client.getStockItem(company, ITEM))?.closingQuantity || "0");

async function create(voucher: Voucher): Promise<VoucherWriteResult> {
  const requestId = `${P}-${RUN}-${++count}`;
  state.requests.push({ requestId, type: TALLY_TYPES[voucher.type as Type] });
  await save();
  return client.createVoucher(company, voucher, { requestId });
}

const read = async (tallyId: string, date = DAY) =>
  (await client.getVoucher(company, { tallyId, date }))!;

/** `base` more (or less) of what is sold, with its 18% tax, on the party and its bill too. */
function more(voucher: Voucher, base = 100_00): Voucher["lines"] {
  const isTax = (ledger: string) => /(CGST|SGST|IGST)$/.test(ledger);
  const heads = voucher.lines.filter((l) => isTax(l.ledger)).length;
  const tax = Math.round((base * 18) / 100 / heads);
  return voucher.lines.map((l) => {
    const added = isTax(l.ledger)
      ? tax
      : l.ledger.endsWith(" Service")
        ? base
        : l.ledger === voucher.party!.ledger
          ? base + tax * heads
          : 0;
    const amountPaise = l.amountPaise + added;
    return l.ledger === voucher.party!.ledger
      ? { ...l, amountPaise, bills: [{ type: "new", name: voucher.voucherNumber!, amountPaise }] }
      : { ...l, amountPaise };
  });
}

async function invoices(): Promise<void> {
  for (const type of TYPES) {
    for (const [stock, far] of [
      [true, false],
      [false, false],
      [true, true],
      [false, true],
    ] as const) {
      const label = `${type}, ${stock ? "goods" : "services"}, ${far ? "inter" : "in"}-state`;
      const voucher = invoice(type, stock, far);
      const before = await held();
      const out = sideOf(type).value === "credit" ? -1 : 1;
      const moved = before + (stock ? out * 2 : 0);
      let tallyId = "";
      const made = await attempt(`${label}: created, certain, stock right`, async () => {
        const result = await create(voucher);
        tallyId = result.tallyId;
        const { saved } = result;
        if (saved.unsupported.length > 0) console.log(`      ${saved.unsupported.join(", ")}`);
        return all({
          certain: saved.gstUncertain === false,
          narration: saved.voucher?.narration === voucher.narration,
          stock: (await held()) === moved,
        });
      });
      if (!made) continue;
      await attempt(`${label}: narration altered, lines kept`, async () => {
        const now = (await read(tallyId)).voucher!;
        const next = { ...now, narration: `${P} changed ${ODD}` };
        const result = await client.alterVoucher(company, tallyId, next, { date: DAY });
        return all({
          certain: result.saved.gstUncertain === false,
          stock: (await held()) === moved,
        });
      });
      await attempt(`${label}: one quantity (or amount) and the date altered`, async () => {
        const now = (await read(tallyId)).voucher!;
        const items = now.items?.map((i, at) =>
          at === 0 ? { ...i, quantity: "3", amountPaise: 300_00 } : i,
        );
        const next = { ...now, date: NEXT_DAY, lines: more(now), ...(items ? { items } : {}) };
        const result = await client.alterVoucher(company, tallyId, next, { date: DAY });
        return all({
          certain: result.saved.gstUncertain === false,
          stock: (await held()) === moved + (stock ? out : 0),
          items: Bun.deepEquals(result.saved.voucher?.items, items),
        });
      });
      await attempt(`${label}: deleted, stock back`, async () => {
        await client.deleteVoucher(company, tallyId, { date: NEXT_DAY });
        return (await held()) === before;
      });
    }
  }
}

const PARTY_DETAILS = ["state", "gstin", "registrationType", "placeOfSupply"] as const;

async function alterations(): Promise<void> {
  const voucher = invoice("credit_note", true, false);
  voucher.party = { ledger: `${P} North Buyer` };
  let tallyId = "";
  await attempt("a state with & in it reads back", async () => {
    const result = await create({
      ...voucher,
      lines: voucher.lines.map((l, at) => (at === 0 ? { ...l, ledger: `${P} North Buyer` } : l)),
    });
    tallyId = result.tallyId;
    return result.saved.voucher?.party?.state === "Jammu & Kashmir";
  });
  await attempt("changed to another party", async () => {
    const now = (await read(tallyId)).voucher!;
    const party = `${P} Local Buyer`;
    const lines = now.lines.map((l) =>
      l.ledger === now.party!.ledger ? { ...l, ledger: party } : l,
    );
    const next = { ...now, party: { ledger: party }, lines };
    const saved = (await client.alterVoucher(company, tallyId, next, { date: DAY })).saved;
    return (
      saved.voucher?.party?.ledger === party &&
      saved.party === party &&
      saved.voucher.party.state !== "Jammu & Kashmir" &&
      !!saved.voucher.party.gstin
    );
  });
  for (const field of PARTY_DETAILS) {
    await attempt(`party ${field} cleared`, async () => {
      const now = (await read(tallyId)).voucher!;
      if (!now.party?.[field]) console.log(`      (there was no ${field} to clear)`);
      const party: VoucherParty = { ...now.party! };
      delete party[field];
      const next = { ...now, party };
      const saved = (await client.alterVoucher(company, tallyId, next, { date: DAY })).saved;
      return saved.voucher !== null && saved.voucher.party?.[field] === undefined;
    });
  }
  await attempt("item description, discount and reference date removed", async () => {
    const now = (await read(tallyId)).voucher!;
    const [first, second] = now.items!;
    const { description: _, ...plain } = first!;
    const { discountPercent: __, ...full } = second!;
    const items = [plain, { ...full, amountPaise: 99_99 }];
    const { referenceDate: ___, ...rest } = now;
    const next = { ...rest, items, lines: more(now, 10_00) };
    const saved = (await client.alterVoucher(company, tallyId, next, { date: DAY })).saved;
    return (
      Bun.deepEquals(saved.voucher?.items, items) && saved.voucher?.referenceDate === undefined
    );
  });
  await attempt("a stock line removed and one added", async () => {
    const now = (await read(tallyId)).voucher!;
    const items = [now.items![0]!];
    const next = { ...now, items, lines: more(now, -now.items![1]!.amountPaise) };
    const saved = (await client.alterVoucher(company, tallyId, next, { date: DAY })).saved;
    return saved.voucher?.items?.length === 1;
  });
  // What Tally makes of an invoice GST would not accept, to know what to warn about.
  await attempt("a long voucher number is marked uncertain", async () => {
    const long = invoice("sales", true, false);
    long.voucherNumber = `${P}-${RUN}-long-number`;
    long.lines[0]!.bills![0]!.name = long.voucherNumber;
    return (await create(long)).saved.gstUncertain === true;
  });
  await attempt("wrong tax is marked uncertain", async () => {
    const wrong = invoice("sales", false, true);
    wrong.lines = wrong.lines.map((l) =>
      l.ledger === wrong.party!.ledger
        ? {
            ...l,
            amountPaise: l.amountPaise + 100_00,
            bills: [
              { type: "new", name: wrong.voucherNumber!, amountPaise: l.amountPaise + 100_00 },
            ],
          }
        : l.ledger.endsWith("IGST")
          ? { ...l, amountPaise: l.amountPaise + 100_00 }
          : l,
    );
    return (await create(wrong)).saved.gstUncertain === true;
  });
  await attempt("a consumer is posted and reads back without complaint", async () => {
    const consumer = invoice("sales", true, false);
    consumer.party!.registrationType = "consumer";
    const saved = (await create(consumer)).saved;
    return saved.voucher?.party?.registrationType === "unregistered";
  });
}

async function run(): Promise<void> {
  const about = await client.companyTaxInfo(company);
  check("GST and inventory are on", about.gst && about.inventory);
  check(
    "no godowns; state, registration and GSTIN read",
    !about.godowns && !!about.state && about.registrationType !== undefined && about.gstin !== "",
  );
  console.log(`      accounts integrated with inventory: ${about.integrated ? "yes" : "no"}`);
  if (!STATE_CODES[about.state]) throw new Error("The script does not know the company's state.");
  await setUp(about.state, about.state === "Karnataka" ? "Maharashtra" : "Karnataka");
  await attempt("ledger GST details read back", async () => {
    const names = ["CGST", "Sales Service", "Far Buyer"].map((n) => `${P} ${n}`);
    const facts = await client.ledgerTaxInfo(company, names, DAY);
    const of = (name: string) => facts.find((f) => f.ledger === `${P} ${name}`);
    return (
      of("CGST")?.dutyHead === "cgst" &&
      of("Sales Service")?.gstRate === "18" &&
      of("Sales Service")?.cessValuationSet === true &&
      !!of("Far Buyer")?.state &&
      !!of("Far Buyer")?.gstin
    );
  });
  await stockItems();
  await invoices();
  await alterations();
}

try {
  if (process.argv.includes("--clean")) await clean();
  else {
    // Start from nothing, and remove everything even if a check throws.
    await clean();
    try {
      await run();
    } finally {
      await clean();
    }
  }
} catch (error) {
  check(hidden(error), false);
}
console.log(failures === 0 ? "All checks passed." : `${failures} checks failed.`);
process.exit(failures === 0 ? 0 : 1);
