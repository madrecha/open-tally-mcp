/**
 * What the scripts that write to a real Tally share: the gate, the checks, the test masters and
 * their removal. `.local/test-company.txt` must name the only company open, a disposable copy with
 * GST and inventory on. Everything created starts with OTM-TEST (the unit: OTMTEST, as Tally
 * refuses a hyphen there), is written down in the state file first, and is removed.
 */
import { collectionItems } from "../src/parse.ts";
import { collectionRequest, importRequest, type CollectionSpec } from "../src/requests.ts";
import { TallyClient, TallyError, tdlString } from "../src/index.ts";
import { childText, escapeXml } from "../src/xml.ts";

export const P = "OTM-TEST";
export const UNIT = "OTMTESTNos";
export const GROUP = `${P} Group`;
export const DAY = "2025-12-01";

type Kind = "LEDGER" | "STOCKITEM" | "STOCKGROUP" | "UNIT";
interface State {
  requests: { requestId: string; type: string }[];
  masters: { kind: Kind; name: string }[];
}
// The first two digits of a GSTIN, to make one up that matches the party's state.
export const STATE_CODES: Record<string, string> = Object.fromEntries(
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
export function gstin(at: string): string {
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
export const SERVICE_GST =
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

/** True when all hold; names those that do not. */
export function all(conditions: Record<string, boolean>): boolean {
  const failed = Object.keys(conditions).filter((name) => !conditions[name]);
  if (failed.length > 0) console.log(`      not: ${failed.join(", ")}`);
  return failed.length === 0;
}
/** Refuses unless the gate holds, then gives what a script needs. */
export async function openKit(stateFile: string) {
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
  async function attempt(label: string, run: () => Promise<boolean>): Promise<boolean> {
    try {
      const ok = await run();
      check(label, ok);
      return ok;
    } catch (error) {
      check(`${label}: ${hidden(error)}`, false);
      if (error instanceof TallyError && ["timeout", "not_running"].includes(error.code))
        throw error;
      return false;
    }
  }

  // --- state -----------------------------------------------------------------

  const state: State = (await Bun.file(stateFile).exists())
    ? await Bun.file(stateFile).json()
    : { requests: [], masters: [] };
  const save = () => Bun.write(stateFile, JSON.stringify(state));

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

  return {
    company,
    client,
    state,
    save,
    note,
    send,
    check,
    hidden,
    attempt,
    clean,
    setUp,
    failures: () => failures,
  };
}
