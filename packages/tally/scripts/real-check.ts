/**
 * Checks this package against a real Tally. It writes, so it refuses to run unless asked for:
 *
 *   OTM_REAL_TALLY=1 bun packages/tally/scripts/real-check.ts
 *
 * Run it from the repository root. `.local/test-company.txt` (git-ignored) must hold the exact name
 * of a disposable copy of a company, which must be the only one open. Everything created starts with OTM-TEST and is removed.
 * Prints only pass or fail and counts, never names or figures from the company.
 *
 * Safe to interrupt: everything is written down in `.local/real-check-state.json` before it is
 * created, and every run starts by removing what an earlier one left. `--clean` does only that.
 */
import type { Ledger, Voucher, VoucherLine } from "@otm/shared";

import { collectionItems } from "../src/parse.ts";
import { reportRequest, collectionRequest, importRequest } from "../src/requests.ts";
import { TallyClient, TallyError, tdlString } from "../src/index.ts";
import { child, childText, parseXml } from "../src/xml.ts";
import { signedPaise } from "../src/values.ts";

const nameFile = Bun.file(process.env.OTM_COMPANY_FILE ?? ".local/test-company.txt");
const company = (await nameFile.exists()) ? (await nameFile.text()).trim() : "";
if (process.env.OTM_REAL_TALLY !== "1" || !company) {
  console.error("Refused: set OTM_REAL_TALLY=1 and provide .local/test-company.txt.");
  process.exit(2);
}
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
async function fails(label: string, code: string, run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
    check(label, false);
  } catch (error) {
    check(label, error instanceof TallyError && error.code === code);
    if (!(error instanceof TallyError)) throw error;
  }
}

const P = "OTM-TEST";
const special = `${P} & <a> "q" 's' हिंदी`;
const names = {
  expense: `${P} Expense`,
  other: `${P} Other`,
  bank: `${P} Bank`,
  cash: `${P} Cash`,
  party: `${P} Party`,
};
const run = Date.now().toString(36);
const id = (n: string): string => `${P}-${run}-${n}`;
const day1 = "2025-12-01";
const day2 = "2025-12-02";
const day31 = "2025-12-31";
const narration = `${P} "quoted" & <tagged>\nsecond line हिंदी`;

const stateFile = process.env.OTM_STATE_FILE ?? ".local/real-check-state.json";
interface State {
  vouchers: { requestId: string; date: string }[];
  ledgers: string[];
}
const state: State = (await Bun.file(stateFile).exists())
  ? await Bun.file(stateFile).json()
  : { vouchers: [], ledgers: [] };
const save = () => Bun.write(stateFile, JSON.stringify(state));

/** Writes down what is about to be created. */
async function noteVoucher(requestId: string, date: string): Promise<void> {
  state.vouchers.push({ requestId, date });
  await save();
}
async function noteLedger(name: string): Promise<void> {
  state.ledgers.push(name);
  await save();
}

async function cleanUp(): Promise<void> {
  let removedVouchers = 0;
  let removedLedgers = 0;
  for (const { requestId, date } of state.vouchers.toReversed()) {
    const v = await client.getVoucher(company!, { requestId, date });
    if (!v) {
      // Tally may have kept it as a failed import, which holds on to its ledgers.
      await client.transport.send(
        importRequest(
          "Vouchers",
          company!,
          `<VOUCHER REMOTEID="otm-${requestId}" VCHTYPE="Journal" ACTION="Delete">` +
            `<DATE>${date.replaceAll("-", "")}</DATE>` +
            "<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME></VOUCHER>",
        ),
        { write: true },
      );
      continue;
    }
    await client.deleteVoucher(company!, v.tallyId, { date: v.date });
    removedVouchers++;
  }
  const { vouchers } = await client.searchVouchers(company!, {
    from: "2025-04-01",
    to: day31,
    text: P,
    limit: 500,
    allMatches: true,
  });
  // Entries that settle a bill go before the one that raised it.
  for (const v of vouchers.toReversed()) {
    if (v.lines.every((l) => l.ledger.startsWith(P))) {
      await client.deleteVoucher(company!, v.tallyId, { date: v.date });
      removedVouchers++;
    }
  }
  for (const ledger of await client.ledgers(company!)) {
    if (ledger.name.startsWith(P) || state.ledgers.includes(ledger.name)) {
      await client.deleteLedger(company!, ledger.name);
      removedLedgers++;
    }
  }
  state.vouchers = [];
  state.ledgers = [];
  await save();
  console.log(`      removed ${removedVouchers} vouchers and ${removedLedgers} ledgers`);
}

async function writes(c: string): Promise<void> {
  const make = async (ledger: Ledger) => {
    // A refused duplicate is an existing ledger, so only new test names are written down.
    if (ledger.name.startsWith(P)) await noteLedger(ledger.name);
    return client.createLedger(c, ledger);
  };
  await make({ name: names.expense, group: "Indirect Expenses" });
  await make({ name: names.other, group: "Indirect Expenses" });
  await make({ name: names.bank, group: "Bank Accounts" });
  await make({ name: names.cash, group: "Cash-in-Hand" });
  await make({ name: names.party, group: "Sundry Debtors", billWise: true, creditDays: 30 });

  const details: Ledger = {
    name: special,
    group: "Sundry Creditors",
    address: `${P} line one & <two>\n${P} line two`,
    state: "Maharashtra",
    country: "India",
    pincode: "400001",
    gstin: "27ABCDE1234F1Z5",
    registrationType: "regular",
    billWise: true,
    creditDays: 15,
    contactName: `${P} Person & <co>`,
    phone: "020 0000 0000",
    mobile: "+91 90000 00002",
    fax: "020 0000 0001",
    email: "otm-test@example.com",
    emailCc: "a@example.com, b@example.com",
    website: "https://example.com/?a=1&b=2",
    openingBalance: { amountPaise: 1234, side: "credit" },
  };
  await make(details);
  const read = await client.getLedger(c, special);
  for (const key of Object.keys(details) as (keyof Ledger)[]) {
    check(`ledger ${key} reads back`, Bun.deepEquals(read?.ledger[key], details[key]));
  }
  const filtered = await client.transport.send(
    collectionRequest({
      type: "Ledger",
      fetch: "NAME",
      company: c,
      filter: `$Name = ${tdlString(special)}`,
    }),
  );
  check(
    "a name with quotes works in a TDL filter",
    collectionItems(filtered, "LEDGER").length === 1,
  );
  await fails("creating an existing ledger is refused", "already_exists", () =>
    client.createLedger(c, { name: names.cash.toLowerCase(), group: "Cash-in-Hand" }),
  );
  await fails("altering a missing ledger is refused", "not_found", () =>
    client.alterLedger(c, `${P} Missing`, { name: `${P} Missing`, group: "Cash-in-Hand" }),
  );
  const cleared = await client.alterLedger(c, special, {
    name: special,
    group: "Sundry Creditors",
    email: "",
  });
  const after = await client.getLedger(c, special);
  check("an empty contact field clears it", after?.ledger.email === undefined);
  check("a contact field not sent is kept", after?.ledger.mobile === details.mobile);
  await noteLedger(`${P} Renamed`);
  const renamed = await client.alterLedger(
    c,
    special,
    { name: `${P} Renamed`, group: "Sundry Creditors" },
    { expectedAlterId: cleared.alterId },
  );
  check("rename keeps the ledger", renamed.masterId === read?.masterId);
  await client.deleteLedger(c, renamed.name, { expectedAlterId: renamed.alterId });
  check("ledger deleted", (await client.getLedger(c, renamed.name)) === null);

  const pair = (debit: string, credit: string, amountPaise: number): VoucherLine[] => [
    { ledger: debit, side: "debit", amountPaise },
    { ledger: credit, side: "credit", amountPaise },
  ];
  const bank = {
    transactionType: "neft",
    instrumentNumber: "000123",
    instrumentDate: day1,
    bankName: `${P} Bank Name`,
  } as const;
  const bill = `${P}-B1`;
  const journal: Voucher = {
    type: "journal",
    date: day1,
    narration,
    voucherNumber: `${P}-J1`,
    reference: `${P}-REF`,
    lines: pair(names.party, names.other, 10000),
  };
  journal.lines[0]!.bills = [{ type: "new", name: bill, amountPaise: 10000, dueDate: day31 }];
  const receipt: Voucher = {
    type: "receipt",
    date: day2,
    narration,
    lines: pair(names.bank, names.party, 4000),
  };
  receipt.lines[0]!.bank = bank;
  receipt.lines[1]!.bills = [{ type: "against", name: bill, amountPaise: 4000 }];
  const payment: Voucher = {
    type: "payment",
    date: day31,
    narration,
    lines: pair(names.expense, names.bank, 2500),
  };
  payment.lines[1]!.bank = { transactionType: "cheque", instrumentNumber: "000124" };
  const contra: Voucher = {
    type: "contra",
    date: day31,
    narration,
    lines: pair(names.cash, names.bank, 1000),
  };

  for (const voucher of [journal, receipt, payment, contra]) {
    const t = voucher.type;
    await noteVoucher(id(t), voucher.date);
    const created = await client.createVoucher(c, voucher, { requestId: id(t) });
    check(`${t} created and read back`, !created.alreadyPosted && created.masterId > 0);
    check(`${t} can be edited here`, created.saved.voucher !== null);
    if (!created.saved.voucher) console.log(`      ${created.saved.unsupported.join(", ")}`);
    check(`${t} narration survives`, created.saved.narration === narration);
    const again = await client.createVoucher(c, voucher, { requestId: id(t) });
    check(
      `${t} repeat does not post twice`,
      again.alreadyPosted && again.tallyId === created.tallyId,
    );
    const found = await client.getVoucher(c, { requestId: id(t), date: voucher.date });
    check(`${t} found by request id`, found?.tallyId === created.tallyId);

    const next: Voucher = { ...voucher, narration: `${P} altered` };
    const altered = await client.alterVoucher(c, created.tallyId, next, {
      expectedAlterId: created.alterId,
      date: voucher.date,
    });
    check(
      `${t} altered in place`,
      altered.masterId === created.masterId &&
        altered.alterId > created.alterId &&
        altered.saved.narration === `${P} altered` &&
        altered.voucherNumber === created.voucherNumber,
    );
    check(`${t} keeps its request id`, altered.saved.remoteId === `otm-${id(t)}`);
    await fails(`${t} stale alter refused`, "changed", () =>
      client.alterVoucher(c, created.tallyId, next, { expectedAlterId: created.alterId }),
    );
  }

  const saved = await client.getVoucher(c, { requestId: id("journal"), date: day1 });
  check(
    "bill reference and due date read back",
    Bun.deepEquals(saved?.lines.find((l) => l.bills)?.bills, journal.lines[0]!.bills),
  );
  const paid = await client.getVoucher(c, { requestId: id("receipt"), date: day2 });
  check("bank details read back", Bun.deepEquals(paid?.lines.find((l) => l.bank)?.bank, bank));

  const moved = { ...journal, date: day2, narration: `${P} moved` };
  const movedResult = await client.alterVoucher(c, saved!.tallyId, moved);
  check("alter can change the date", movedResult.saved.date === day2);
  await client.alterVoucher(c, saved!.tallyId, journal);

  await fails("unknown ledger refused with a suggestion", "not_found", () =>
    client.createVoucher(
      c,
      { ...contra, lines: pair(`${P} Csh`, names.bank, 100) },
      { requestId: id("missing") },
    ),
  );
  await fails("Education mode date refused", "invalid", () =>
    client.createVoucher(c, { ...contra, date: "2025-12-15" }, { requestId: id("date") }),
  );
  await fails("a ledger with entries cannot be deleted", "rejected", () =>
    client.deleteLedger(c, names.bank),
  );

  const statement = await client.ledgerStatement(c, {
    ledger: names.bank,
    from: day2,
    to: day31,
  });
  check(
    "statement of the test bank ledger",
    statement.entries.length === 3 &&
      statement.opening.amountPaise === 0 &&
      statement.closing.amountPaise === 500 &&
      statement.closing.side === "debit" &&
      statement.matchesTally === true,
  );
  const late = await client.ledgerStatement(c, { ledger: names.bank, from: day31, to: day31 });
  check(
    "statement opening balance",
    late.opening.amountPaise === 4000 && late.opening.side === "debit",
  );

  const due = await client.outstanding(c, "receivable", day31);
  const mine = due.bills.filter((b) => b.party === names.party);
  check(
    "outstanding bill after part payment",
    mine.length === 1 && mine[0]!.amountPaise === 6000 && mine[0]!.dueDate === day31,
  );
  const early = await client.outstanding(c, "receivable", day1);
  check(
    "outstanding as of an earlier date",
    early.bills.find((b) => b.party === names.party)?.amountPaise === 10000,
  );

  const search = await client.searchVouchers(c, {
    from: day2,
    to: day31,
    ledger: names.bank,
    voucherType: "Payment",
  });
  check("search by ledger and type", search.total === 1 && search.totalPaise === 2500);
  const match = await client.findMaster(c, "otm test bnk", { kinds: ["ledger"] });
  check("fuzzy search finds the bank ledger first", match[0]?.name === names.bank);

  const gone = await client.getVoucher(c, { requestId: id("contra"), date: day31 });
  await client.deleteVoucher(c, gone!.tallyId, { expectedAlterId: gone!.alterId, date: day31 });
  check(
    "voucher deleted",
    (await client.getVoucher(c, { tallyId: gone!.tallyId, date: day31 })) === null,
  );
}

async function timed<T>(label: string, run: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const result = await run();
  console.log(`      ${label}: ${Math.round(performance.now() - start)} ms`);
  return result;
}

/** Advance and on account amounts, dated ledger details, a stray copy, lookup without a date. */
async function more(c: string): Promise<void> {
  const party = `${P} Party Two`;
  await noteLedger(party);
  await client.createLedger(c, { name: party, group: "Sundry Debtors", billWise: true });
  const lines: VoucherLine[] = [
    { ledger: names.cash, side: "debit", amountPaise: 300 },
    {
      ledger: party,
      side: "credit",
      amountPaise: 300,
      bills: [
        { type: "advance", name: `${P}-A1`, amountPaise: 100 },
        { type: "on_account", amountPaise: 200 },
      ],
    },
  ];
  const advance: Voucher = { type: "receipt", date: day2, narration: `${P} advance`, lines };
  await noteVoucher(id("advance"), day2);
  const made = await client.createVoucher(c, advance, { requestId: id("advance") });
  check("advance and on account saved", made.saved.voucher !== null);
  check(
    "advance and on account read back",
    Bun.deepEquals(made.saved.lines.find((l) => l.bills)?.bills, lines[1]!.bills),
  );
  if (!made.saved.voucher) console.log(`      ${made.saved.unsupported.join(", ")}`);
  const again = await client.alterVoucher(c, made.tallyId, { ...advance, narration: `${P} x` });
  check("advance receipt altered", again.saved.narration === `${P} x`);
  const due = await client.outstanding(c, "receivable", day31);
  const bills = due.bills.filter((b) => b.party === party);
  console.log(
    `      outstanding for that party: ${bills.length} bills ` +
      `${bills.map((b) => `${b.amountPaise} ${b.side}`).join(", ")}, unbilled ` +
      `${due.unbilled.find((u) => u.party === party)?.amountPaise ?? 0}`,
  );

  // Without a date the whole of the books is searched, in pieces.
  const found = await timed("lookup without a date", () =>
    client.getVoucher(c, { tallyId: made.tallyId }),
  );
  check("found without a date", found?.tallyId === made.tallyId);
  const missing = await timed("lookup of a request never sent", () =>
    client.getVoucher(c, { requestId: id("never-sent") }),
  );
  check("a request never sent is not found", missing === null);

  // A wrong current date makes Tally add a second entry, which must be removed.
  const real = client.transport.send;
  client.transport.send = (xml, options) =>
    real(
      xml.includes('ACTION="Alter"')
        ? xml.replace(/DATE="\d{8}" TAGNAME/, 'DATE="20251201" TAGNAME')
        : xml,
      options,
    );
  await fails("an entry that moved while saving is refused", "changed", () =>
    client.alterVoucher(c, made.tallyId, { ...advance, narration: `${P} stray` }),
  );
  client.transport.send = real;
  const copies = await client.searchVouchers(c, {
    from: day1,
    to: day31,
    ledger: party,
    allMatches: true,
  });
  check("no second copy is left", copies.total === 1);

  const dated = `${P} Dated`;
  const alias = `${P} Alias`;
  await noteLedger(dated);
  const record = (from: string, state: string) =>
    `<LEDMAILINGDETAILS.LIST><APPLICABLEFROM>${from}</APPLICABLEFROM><STATE>${state}</STATE>` +
    "<PINCODE>400001</PINCODE></LEDMAILINGDETAILS.LIST>";
  await client.transport.send(
    importRequest(
      "All Masters",
      c,
      `<LEDGER NAME="${dated}" ACTION="Create"><NAME.LIST><NAME>${dated}</NAME>` +
        `<NAME>${alias}</NAME></NAME.LIST><PARENT>Sundry Creditors</PARENT>` +
        record("20040401", "Gujarat") +
        record("20250401", "Maharashtra") +
        "<LEDGSTREGDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
        "<GSTREGISTRATIONTYPE>Composition</GSTREGISTRATIONTYPE></LEDGSTREGDETAILS.LIST></LEDGER>",
    ),
    { write: true },
  );
  check(
    "the latest record is read",
    (await client.getLedger(c, dated))?.ledger.state === "Maharashtra",
  );
  await client.alterLedger(c, dated, {
    name: dated,
    group: "Sundry Creditors",
    pincode: "411001",
    gstin: "27ABCDE1234F1Z5",
  });
  const after = await client.getLedger(c, dated);
  check(
    "the record in force is changed and keeps its other fields",
    after?.ledger.state === "Maharashtra" && after.ledger.pincode === "411001",
  );
  check(
    "a composition ledger stays composition",
    after?.ledger.registrationType === "composition" && after.ledger.gstin !== undefined,
  );
  check("the alias stays", after?.aliases.includes(alias) === true);
  const raw = await client.transport.send(
    collectionRequest({
      type: "Ledger",
      company: c,
      fetch: "NAME,LEDMAILINGDETAILS.*",
      filter: `$Name = ${tdlString(dated)}`,
    }),
  );
  check("the older record stays", raw.includes(">Gujarat<"));
}

/** A line with GST rate details is sent back as Tally wrote it; mailing names are kept. */
async function gstAndNames(c: string): Promise<void> {
  const requestId = id("gst");
  const rate = (head: string) =>
    `<RATEDETAILS.LIST><GSTRATEDUTYHEAD>${head}</GSTRATEDUTYHEAD>` +
    "<GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 9</GSTRATE>" +
    "</RATEDETAILS.LIST>";
  const entry = (ledger: string, debit: boolean, more = "") =>
    `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${ledger}</LEDGERNAME>` +
    `<ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>` +
    `<AMOUNT>${debit ? "-" : ""}100.00</AMOUNT>${more}</ALLLEDGERENTRIES.LIST>`;
  const gst =
    "<GSTOVRDNTAXABILITY>Taxable</GSTOVRDNTAXABILITY><GSTSOURCETYPE>Ledger</GSTSOURCETYPE>" +
    `<GSTLEDGERSOURCE>${names.expense}</GSTLEDGERSOURCE>` +
    "<GSTOVRDNTYPEOFSUPPLY>Services</GSTOVRDNTYPEOFSUPPLY>" +
    rate("CGST") +
    rate("SGST/UTGST");
  await noteVoucher(requestId, day1);
  await client.transport.send(
    importRequest(
      "Vouchers",
      c,
      `<VOUCHER VCHTYPE="Journal" ACTION="Create" REMOTEID="otm-${requestId}" ` +
        `OBJVIEW="Accounting Voucher View"><DATE>20251201</DATE>` +
        "<EFFECTIVEDATE>20251201</EFFECTIVEDATE><VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>" +
        `<NARRATION>${P} gst</NARRATION><PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>` +
        entry(names.expense, true, gst) +
        entry(names.cash, false) +
        "</VOUCHER>",
    ),
    { write: true },
  );
  const found = await client.getVoucher(c, { requestId, date: day1 });
  check("an entry with rate details can be edited", found?.voucher != null);
  check("its line is marked", Bun.deepEquals(found?.lockedLedgers, [names.expense]));
  const next = { ...found!.voucher!, narration: `${P} gst changed`, date: day2 };
  await client.alterVoucher(c, found!.tallyId, next);
  const raw = await client.transport.send(
    collectionRequest({
      type: "Voucher",
      company: c,
      from: day1,
      to: day31,
      fetch: "*,ALLLEDGERENTRIES.*",
      filter: `$RemoteGUID = "otm-${requestId}"`,
    }),
  );
  check(
    "rate details survive an alter",
    raw.includes(">SGST/UTGST<") &&
      (raw.match(/<GSTRATE> 9</g) ?? []).length === 2 &&
      raw.includes(">Services<"),
  );
  await fails("changing the amount on that line is refused", "unsupported", () =>
    client.alterVoucher(c, found!.tallyId, {
      ...next,
      lines: next.lines.map((l) => ({ ...l, amountPaise: 500 })),
    }),
  );
  await client.deleteVoucher(c, found!.tallyId, { date: day2 });

  for (const [from, mailingName, expected] of [
    [`${P} Named`, `${P} Own Mailing Name`, `${P} Own Mailing Name`],
    [`${P} Plain`, `${P} Plain`, `${P} Plain Renamed`],
  ] as const) {
    const to = `${from} Renamed`;
    await noteLedger(from);
    await noteLedger(to);
    await client.transport.send(
      importRequest(
        "All Masters",
        c,
        `<LEDGER NAME="${from}" ACTION="Create"><NAME.LIST><NAME>${from}</NAME></NAME.LIST>` +
          "<PARENT>Sundry Creditors</PARENT><LEDMAILINGDETAILS.LIST>" +
          `<APPLICABLEFROM>20250401</APPLICABLEFROM><MAILINGNAME>${mailingName}</MAILINGNAME>` +
          "<STATE>Gujarat</STATE></LEDMAILINGDETAILS.LIST></LEDGER>",
      ),
      { write: true },
    );
    await client.alterLedger(c, from, { name: to, group: "Sundry Creditors" });
    const xml = await client.transport.send(
      collectionRequest({
        type: "Ledger",
        company: c,
        fetch: "NAME,LEDMAILINGDETAILS.*",
        filter: `$Name = ${tdlString(to)}`,
      }),
    );
    check("mailing name after a rename", xml.includes(`>${expected}</MAILINGNAME>`));
    check("state stays after a rename", xml.includes(">Gujarat<"));
  }
}

/** What only Tally can write on a bank line or a VAT line stays when the line is left alone. */
async function keptDetails(c: string): Promise<void> {
  const requestId = id("kept");
  const entry = (ledger: string, debit: boolean, more = "") =>
    `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${ledger}</LEDGERNAME>` +
    `<ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE>` +
    `<AMOUNT>${debit ? "-" : ""}100.00</AMOUNT>${more}</ALLLEDGERENTRIES.LIST>`;
  const bankLine =
    "<BANKALLOCATIONS.LIST><DATE>20251201</DATE><INSTRUMENTDATE>20251201</INSTRUMENTDATE>" +
    "<TRANSACTIONTYPE>Cheque/DD</TRANSACTIONTYPE><INSTRUMENTNUMBER>000999</INSTRUMENTNUMBER>" +
    `<PAYMENTFAVOURING>${P} Payee</PAYMENTFAVOURING>` +
    `<BANKPARTYNAME>${names.expense}</BANKPARTYNAME>` +
    "<CHEQUECROSSCOMMENT>A/c Payee</CHEQUECROSSCOMMENT>" +
    "<CASHDENOMINATION>0-1-0-0-0-0-0-0-0-0-0-0</CASHDENOMINATION>" +
    "<AMOUNT>100.00</AMOUNT></BANKALLOCATIONS.LIST>";
  await noteVoucher(requestId, day1);
  const reply = await client.transport.send(
    importRequest(
      "Vouchers",
      c,
      `<VOUCHER VCHTYPE="Payment" ACTION="Create" REMOTEID="otm-${requestId}" ` +
        `OBJVIEW="Accounting Voucher View"><DATE>20251201</DATE>` +
        "<EFFECTIVEDATE>20251201</EFFECTIVEDATE><VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>" +
        `<NARRATION>${P} kept</NARRATION><PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>` +
        entry(names.expense, true, "<VATEXPAMOUNT>-100.00</VATEXPAMOUNT>") +
        entry(names.bank, false, bankLine) +
        "</VOUCHER>",
    ),
    { write: true },
  );
  // Only test names can appear in this message.
  const refused = /<LINEERROR>([^<]*)/.exec(reply)?.[1];
  if (refused) console.log(`      ${refused}`);
  const found = await client.getVoucher(c, { requestId, date: day1 });
  check("an entry with kept details can be edited", found?.voucher != null);
  check(
    "both lines are marked with reasons",
    found?.lockedLines.length === 2 && found.lockedLines[1]!.reasons.length === 4,
  );
  if (found?.voucher == null) {
    console.log(`      ${found?.unsupported.join(", ")}`);
    return;
  }
  // Twice: a reconciliation date was lost on every other alter, so once proves little.
  for (const narration of [`${P} kept one`, `${P} kept two`]) {
    await client.alterVoucher(c, found.tallyId, { ...found.voucher, narration });
  }
  const after = await client.getVoucher(c, { requestId, date: day1 });
  check(
    "kept details survive two alters",
    after?.narration === `${P} kept two` &&
      Bun.deepEquals(after.lockedLines, found.lockedLines) &&
      after.unsupported.length === 0,
  );
  await fails("moving its date is refused", "unsupported", () =>
    client.alterVoucher(c, found.tallyId, { ...found.voucher!, date: day2 }),
  );
  await fails("changing the ledger its party names is refused", "unsupported", () =>
    client.alterVoucher(c, found.tallyId, {
      ...found.voucher!,
      lines: found.voucher!.lines.map((l) =>
        l.ledger === names.expense ? { ...l, ledger: names.other } : l,
      ),
    }),
  );
  await client.deleteVoucher(c, found.tallyId, { date: day1 });
}

/** Cross-checks on the company's own data. */
async function reads(c: string): Promise<void> {
  const booksFrom = (await client.requireCompany(c)).booksFrom;
  const period = { from: "2025-04-01", to: day31 };
  check("books start before the test period", booksFrom <= period.from);

  const trial = await timed("trial balance", () => client.trialBalance(c, period));
  console.log(`      trial balance: ${trial.rows.length} ledgers`);
  check("trial balance debits equal credits", trial.differencePaise === 0);

  // Group totals against Tally's own Trial Balance.
  const groups = new Map((await client.groups(c)).map((g) => [g.name, g.parent]));
  const primary = (group: string): string => {
    let g = group;
    while (groups.get(g)) g = groups.get(g)!;
    return g;
  };
  const totals = new Map<string, number>();
  for (const r of trial.rows) {
    const key = r.group === "" ? r.ledger : primary(r.group);
    const signed = r.closing.side === "debit" ? -r.closing.amountPaise : r.closing.amountPaise;
    totals.set(key, (totals.get(key) ?? 0) + signed);
  }
  const xml = await client.transport.send(
    reportRequest("Trial Balance", { company: c, ...period }),
  );
  let label = "";
  let same = 0;
  let different = 0;
  for (const node of child(parseXml(xml), "ENVELOPE")?.children ?? []) {
    if (node.name === "DSPACCNAME") label = childText(node, "DSPDISPNAME");
    if (node.name !== "DSPACCINFO") continue;
    const dr = signedPaise(childText(child(node, "DSPCLDRAMT"), "DSPCLDRAMTA"));
    const cr = signedPaise(childText(child(node, "DSPCLCRAMT"), "DSPCLCRAMTA"));
    if ((totals.get(label) ?? 0) === dr + cr) same++;
    else different++;
  }
  console.log(`      Tally's own trial balance: ${same} lines agree, ${different} differ`);
  check("trial balance agrees with Tally's report", different === 0 && same > 0);

  const profit = await client.profitAndLoss(c, period);
  const sheet = await client.balanceSheet(c, period);
  check("profit and loss has lines", profit.lines.length > 0);
  const net = sheet.lines
    .filter((l) => l.level === "main")
    .reduce((s, l) => s + (l.amount.side === "debit" ? -1 : 1) * l.amount.amountPaise, 0);
  check("balance sheet balances", sheet.lines.length > 0 && net === 0);

  const busy = trial.rows.filter(
    (r) => r.group !== "" && r.opening.amountPaise !== r.closing.amountPaise,
  );
  const sample = busy.filter((_, i) => i % Math.ceil(busy.length / 5) === 0).slice(0, 5);
  let agree = 0;
  for (const row of sample) {
    const s = await client.ledgerStatement(c, { ledger: row.ledger, ...period });
    const closed =
      s.closing.amountPaise === row.closing.amountPaise && s.closing.side === row.closing.side;
    if (closed && s.matchesTally === true) agree++;
  }
  check(
    `ledger statements match ledger balances (${agree}/${sample.length})`,
    agree === sample.length,
  );

  for (const [from, to] of [
    [period.from, period.to],
    ["2025-04-01", "2025-05-31"],
  ] as const) {
    const stock = await timed("stock summary", () => client.stockSummary(c, { from, to }));
    const own = await client.transport.send(
      collectionRequest({
        type: "StockItem",
        fetch: "NAME,CLOSINGVALUE",
        company: c,
        from,
        to,
      }),
    );
    const items = collectionItems(own, "STOCKITEM").reduce(
      (sum, node) => sum - signedPaise(childText(node, "CLOSINGVALUE")),
      0,
    );
    console.log(`      stock summary: ${stock.lines.length} lines`);
    check("stock summary adds up to the items' closing values", stock.totalPaise === items);
    check("stock held is counted positive", stock.totalPaise >= 0);
  }

  // All of the books at once: balances and bills are kept by Tally, not added up from vouchers.
  await timed("ledger balances over all the books", () =>
    client.ledgers(c, { from: booksFrom, to: day31 }),
  );

  // Tally files a bill by its sign, whoever the party is: an advance from a customer is listed
  // under Bills Payable. So the two of ours together are compared, debit and credit apart.
  const bills: number[] = [];
  for (const kind of ["receivable", "payable"] as const) {
    const o = await timed(`outstanding ${kind}`, () => client.outstanding(c, kind, day31));
    console.log(
      `      ${kind}: ${o.bills.length} bills, ${o.unbilled.length} parties with unbilled amounts`,
    );
    check(
      `${kind} total is its own side less the other`,
      o.totalPaise === o.ownSidePaise - o.oppositeSidePaise,
    );
    bills.push(...o.bills.map((b) => (b.side === "debit" ? -b.amountPaise : b.amountPaise)));
  }
  const sum = (values: number[]): number => values.reduce((total, v) => total + v, 0);
  for (const [name, debit] of [
    ["Bills Receivable", true],
    ["Bills Payable", false],
  ] as const) {
    const own = await client.transport.send(reportRequest(name, { company: c, ...period }));
    const amounts = [...own.matchAll(/<BILLCL>([^<]*)<\/BILLCL>/g)].map((m) => signedPaise(m[1]!));
    const ours = bills.filter((v) => v < 0 === debit);
    check(
      `our bills agree with Tally's ${name}`,
      amounts.length === ours.length && sum(amounts) === sum(ours),
    );
  }
}

const lost = (error: unknown): boolean =>
  error instanceof TallyError && ["timeout", "connection_lost", "not_running"].includes(error.code);
const describe = (error: unknown): string =>
  error instanceof TallyError
    ? `${error.code}: ${error.message.replace(/"[^"]*"/g, '"…"')}`
    : String(error);
const notAnswering = () => {
  console.log(
    "STOPPED: Tally is not answering. Look at the Tally window, restart it if needed, then run " +
      "this again with --clean to remove the test entries.",
  );
  process.exit(3);
};

// Ctrl+C finishes the request in hand, then cleans up.
let interrupted = false;
process.on("SIGINT", () => (interrupted = true));
process.on("SIGTERM", () => (interrupted = true));
const send = client.transport.send.bind(client.transport);
let cleaning = false;
client.transport.send = (xml, options) => {
  if (interrupted && !cleaning) return Promise.reject(new Error("interrupted"));
  return send(xml, options);
};

try {
  cleaning = true;
  await cleanUp();
  cleaning = false;
  if (!process.argv.includes("--clean")) {
    if (!process.argv.includes("--reads")) await writes(company);
    if (!process.argv.includes("--reads")) await more(company);
    if (!process.argv.includes("--reads")) await gstAndNames(company);
    if (!process.argv.includes("--reads")) await keptDetails(company);
    await reads(company);
  }
} catch (error) {
  failures++;
  console.log(`FAIL  stopped: ${describe(error)}`);
  if (process.env.OTM_DEBUG && error instanceof Error) {
    console.log(error.stack?.split("\n").slice(1, 6).join("\n"));
  }
}

cleaning = true;
try {
  // After a lost reply, carry on only if Tally still answers.
  await send(collectionRequest({ type: "Company", fetch: "NAME" }), { timeoutMs: 15_000 });
  await cleanUp();
  const left = (await client.ledgers(company)).filter((l) => l.name.startsWith(P)).length;
  const vouchers = await client.searchVouchers(company, {
    from: "2025-04-01",
    to: day31,
    text: P,
    allMatches: true,
  });
  check("the fresh search covered the whole period", vouchers.complete);
  console.log(`      fresh search: ${vouchers.total} vouchers, ${left} ledgers with ${P}`);
  check("nothing with the OTM-TEST prefix remains", left === 0 && vouchers.total === 0);
} catch (error) {
  if (lost(error)) notAnswering();
  failures++;
  console.log(`FAIL  clean-up: ${describe(error)}`);
}
console.log(failures === 0 ? "All checks passed." : `${failures} check(s) failed.`);
process.exit(failures === 0 ? 0 : 1);
