import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Voucher } from "@otm/shared";

import { addMonths } from "../src/chunks.ts";
import { FakeTally } from "../src/fake.ts";
import { TallyClient, TallyError, type TallyErrorCode } from "../src/index.ts";

let fake: FakeTally;
let client: TallyClient;
let port: number;
const C = "Demo Traders Pvt Ltd";

beforeEach(() => {
  fake = new FakeTally();
  port = fake.start();
  client = new TallyClient({ port, timeoutMs: 2000 });
});
afterEach(() => fake.stop());

async function failure(promise: Promise<unknown>): Promise<TallyError> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof TallyError) return error;
    throw error;
  }
  throw new Error("expected a TallyError");
}
const code = async (promise: Promise<unknown>): Promise<TallyErrorCode> =>
  (await failure(promise)).code;

const pay = (date: string, amount = 100_00) =>
  fake.addVoucher({
    date,
    lines: [
      { ledger: "Rent", amount: -amount },
      { ledger: "Cash", amount },
    ],
  });

/** The periods of the voucher requests sent, as `[from, to]`. */
const periods = (): [string, string][] =>
  fake.requests
    .filter((r) => r.includes("<TYPE>Voucher</TYPE>"))
    .map((r) => [
      /<SVFROMDATE TYPE="Date">(\d{8})/.exec(r)![1]!,
      /<SVTODATE TYPE="Date">(\d{8})/.exec(r)![1]!,
    ]);

const months = ([from, to]: [string, string]): number =>
  (Number(to.slice(0, 4)) - Number(from.slice(0, 4))) * 12 +
  Number(to.slice(4, 6)) -
  Number(from.slice(4, 6));

const sale: Voucher = {
  type: "journal",
  date: "2025-04-10",
  narration: "Goods",
  lines: [
    {
      ledger: "Asha Stores",
      side: "debit",
      amountPaise: 1000_00,
      bills: [{ type: "new", name: "INV-1", amountPaise: 1000_00 }],
    },
    { ledger: "Sales", side: "credit", amountPaise: 1000_00 },
  ],
};

describe("long periods", () => {
  beforeEach(() => {
    fake.booksFrom = "2020-04-01";
    pay("2020-04-01");
    pay("2022-06-15");
    pay("2025-04-10");
  });

  test("are read in pieces of at most a year", async () => {
    const result = await client.searchVouchers(C, { from: "1990-01-01", to: "2099-12-31" });
    expect([result.total, result.complete]).toEqual([3, true]);
    expect(periods().length).toBeGreaterThan(5);
    expect(periods()[0]).toEqual(["20200401", "20200501"]);
    // The years after the newest entry cost Tally nothing and go in one request.
    for (const period of periods().slice(0, -1)) expect(months(period)).toBeLessThanOrEqual(12);
  });

  test("stop once the page is full, and say so", async () => {
    const search = { from: "2020-04-01", to: "2025-12-31", limit: 1 };
    const first = await client.searchVouchers(C, search);
    expect([first.vouchers.length, first.complete, first.stoppedBy]).toEqual([1, false, "limit"]);
    expect(first.covered).toEqual({ from: "2020-04-01", to: "2020-04-30" });
    const all = await client.searchVouchers(C, { ...search, allMatches: true });
    expect([all.vouchers.length, all.total, all.complete]).toEqual([1, 3, true]);
  });

  test("read the latest first when asked, and stop on them", async () => {
    const search = {
      from: "2020-04-01",
      to: "2025-12-31",
      limit: 1,
      order: "newestFirst",
    } as const;
    const first = await client.searchVouchers(C, search);
    expect([first.vouchers[0]?.date, first.stoppedBy]).toEqual(["2025-04-10", "limit"]);
    const all = await client.searchVouchers(C, { ...search, limit: 10, allMatches: true });
    expect(all.vouchers.map((v) => v.date)).toEqual(["2025-04-10", "2022-06-15", "2020-04-01"]);
  });

  test("stop at the deadline or when aborted", async () => {
    const period = { from: "2020-04-01", to: "2025-12-31" };
    const late = await client.searchVouchers(C, period, { deadlineMs: 0 });
    expect([late.complete, late.covered, late.stoppedBy]).toEqual([false, null, "deadline"]);
    const controller = new AbortController();
    const send = client.transport.send.bind(client.transport);
    client.transport.send = (xml, options) => {
      if (xml.includes("OtmVouchers")) controller.abort();
      return send(xml, options);
    };
    const stopped = await client.searchVouchers(C, period, { signal: controller.signal });
    expect([stopped.total, stopped.stoppedBy]).toEqual([1, "aborted"]);
  });

  test("give a balance without reading any voucher", async () => {
    const query = { ledger: "rent", from: "2025-04-01", to: "2025-12-31" };
    const full = await client.ledgerStatement(C, query);
    fake.requests.length = 0;
    const balance = await client.ledgerBalance(C, query);
    expect([balance.ledger, balance.opening, balance.closing]).toEqual([
      "Rent",
      full.opening,
      full.closing,
    ]);
    expect(fake.requests.filter((r) => /OtmVouchers|<TYPE>Voucher<\/TYPE>/.test(r))).toEqual([]);
    expect(await code(client.ledgerBalance(C, { ...query, ledger: "Nobody" }))).toBe("not_found");
    fake.educationMode = true;
    expect(await code(client.ledgerBalance(C, { ...query, to: "2025-12-15" }))).toBe("invalid");
  });

  test("never make up a statement from part of the books", async () => {
    const query = { ledger: "Rent", from: "2025-04-01", to: "2025-12-31" };
    expect(await code(client.ledgerStatement(C, query, { deadlineMs: 0 }))).toBe("incomplete");
    const full = await client.ledgerStatement(C, query);
    expect([full.opening.amountPaise, full.entries.length, full.complete]).toEqual([
      200_00,
      1,
      true,
    ]);
    const early = await client.ledgerStatement(C, { ...query, from: "2020-04-01", limit: 1 });
    expect([early.complete, early.closing.amountPaise, early.matchesTally]).toEqual([
      false,
      100_00,
      null,
    ]);
  });

  test("an entry is found without its date, newest first", async () => {
    const old = fake.vouchers[1]!;
    const found = await client.getVoucher(C, { tallyId: fake.guid(old.masterId) });
    expect(found?.date).toBe("2022-06-15");
    expect(await client.getVoucher(C, { tallyId: fake.guid(1) })).toBeNull();
    for (const [from, to] of periods()) {
      // Only the newest request is open-ended, so an entry dated after it is not missed.
      if (to !== "20991231") expect(months([from, to])).toBeLessThanOrEqual(24);
      else expect(from >= "20250101").toBe(true);
    }
    const id = { tallyId: fake.guid(old.masterId) };
    expect(await code(client.getVoucher(C, id, { deadlineMs: 0 }))).toBe("incomplete");
  });

  test("month arithmetic", () => {
    expect([addMonths("2025-11-15", 3), addMonths("2025-01-01", -1)]).toEqual([
      "2026-02-01",
      "2024-12-01",
    ]);
  });
});

describe("a busy Tally", () => {
  test("is left alone until a light request answers", async () => {
    const quick = new TallyClient({
      port,
      timeoutMs: 100,
      probeTimeoutMs: 100,
      probeCooldownMs: 300,
    });
    fake.faults.push({ delayMs: 300 }, { delayMs: 300 });
    expect(await code(quick.status())).toBe("timeout");
    // The probe times out too, and nothing else is sent meanwhile.
    expect(await code(quick.status())).toBe("busy");
    const sent = fake.requests.length;
    expect(await code(quick.status())).toBe("busy");
    expect(fake.requests.length).toBe(sent);
    await Bun.sleep(350);
    expect((await quick.status()).companies).toHaveLength(1);
  });

  test("an exception answering a write may have changed Tally", async () => {
    const reply = "<ENVELOPE><EXCEPTION>Memory Access Violation</EXCEPTION></ENVELOPE>";
    fake.faults.push({ on: "import", reply });
    const failed = await failure(client.createVoucher(C, sale, { requestId: "request-0009" }));
    expect([failed.code, failed.mayHaveReachedTally]).toEqual(["tally_exception", true]);
    fake.faults.push({ on: "export", reply });
    expect((await failure(client.status())).mayHaveReachedTally).toBe(false);
  });
});

describe("what cannot be kept", () => {
  test("a list this package has never heard of blocks an alter", async () => {
    const made = pay("2025-04-01");
    made.extra = "<SOMETHINGNEW.LIST><VALUE>1</VALUE></SOMETHINGNEW.LIST>";
    const found = await client.getVoucher(C, { tallyId: fake.guid(made.masterId) });
    expect(found?.voucher).toBeNull();
    expect(found?.unsupported).toEqual(["details this app does not know (SOMETHINGNEW.LIST)"]);
  });

  test("empty lists and Tally's own do not", async () => {
    const made = pay("2025-04-01");
    made.extra =
      "<SOMETHINGNEW.LIST>   </SOMETHINGNEW.LIST>" +
      '<OLDAUDITENTRYIDS.LIST TYPE="Number"><OLDAUDITENTRYIDS>-1</OLDAUDITENTRYIDS>' +
      "</OLDAUDITENTRYIDS.LIST>";
    const found = await client.getVoucher(C, { tallyId: fake.guid(made.masterId) });
    expect(found?.unsupported).toEqual([]);
  });
});

describe("GST rate details", () => {
  const RATES =
    "<GSTOVRDNTAXABILITY>Taxable</GSTOVRDNTAXABILITY><RATEDETAILS.LIST>" +
    "<GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATE> 9</GSTRATE></RATEDETAILS.LIST>";
  const entry = () => {
    const made = pay("2025-04-01");
    made.lines[0]!.extra = RATES;
    return made;
  };
  const read = async (masterId: number) =>
    (await client.getVoucher(C, { tallyId: fake.guid(masterId) }))!;

  test("are kept when their line is left alone", async () => {
    const made = entry();
    const found = await read(made.masterId);
    expect([found.lockedLedgers, found.unsupported]).toEqual([["Rent"], []]);
    const next = { ...found.voucher!, narration: "changed", date: "2025-04-02" };
    await client.alterVoucher(C, found.tallyId, next);
    expect(fake.vouchers[0]!.lines[0]!.extra).toContain("<GSTRATE> 9</GSTRATE>");
    expect(fake.vouchers[0]!.lines[0]!.extra).toContain("<GSTOVRDNTAXABILITY>Taxable");
  });

  test("stop a change to their line, sending nothing", async () => {
    const made = entry();
    const found = await read(made.masterId);
    const lines = found.voucher!.lines.map((l) => ({ ...l, amountPaise: 5 }));
    const failed = await failure(
      client.alterVoucher(C, found.tallyId, { ...found.voucher!, lines }),
    );
    expect([failed.code, failed.mayHaveReachedTally]).toEqual(["unsupported", false]);
    expect(fake.requests.some((r) => r.includes('ACTION="Alter"'))).toBe(false);
  });

  test("are checked after saving", async () => {
    const made = entry();
    const found = await read(made.masterId);
    const send = client.transport.send.bind(client.transport);
    client.transport.send = (xml, options) =>
      send(options?.write ? xml.replace("> 9</GSTRATE>", ">5</GSTRATE>") : xml, options);
    const next = { ...found.voucher!, narration: "x" };
    expect(await code(client.alterVoucher(C, found.tallyId, next))).toBe("tally_exception");
  });
});

describe("other details that stay with their line", () => {
  const entry = (bank: Record<string, string>, extra = "") => {
    const made = fake.addVoucher({
      date: "2025-04-01",
      type: "Payment",
      lines: [
        { ledger: "Rent", amount: -100, extra },
        { ledger: "HDFC Bank A/c", amount: 100, bank },
      ],
    });
    return client.getVoucher(C, { tallyId: fake.guid(made.masterId) }).then((v) => v!);
  };
  const cheque = {
    TRANSACTIONTYPE: "Cheque/DD",
    PAYMENTFAVOURING: "Some Landlord",
    CHEQUECROSSCOMMENT: "A/c Payee",
    CASHDENOMINATION: "0-1-0",
  };

  test("are kept, with the reason for each line", async () => {
    const found = await entry(cheque, "<VATEXPAMOUNT>-1.00</VATEXPAMOUNT>");
    expect(found.unsupported).toEqual([]);
    expect(found.lockedLines.map((l) => [l.line, l.ledger, l.reasons.toSorted()])).toEqual([
      [0, "Rent", ["VAT details"]],
      [
        1,
        "HDFC Bank A/c",
        [
          'a bank transaction of type "Cheque/DD"',
          "a cheque crossing note",
          "a payee name",
          "cash denominations",
        ],
      ],
    ]);
    await client.alterVoucher(C, found.tallyId, { ...found.voucher!, narration: "x" });
    expect(fake.vouchers[0]!.lines[1]!.bank).toMatchObject(cheque);
    expect(fake.vouchers[0]!.lines[0]!.extra).toContain("<VATEXPAMOUNT>-1.00");
  });

  test("refuse a change of date or of the line, sending nothing", async () => {
    const found = await entry(cheque);
    const moved = { ...found.voucher!, date: "2025-04-02" };
    const dated = await failure(client.alterVoucher(C, found.tallyId, moved));
    expect([dated.code, dated.message.includes("date cannot be changed")]).toEqual([
      "unsupported",
      true,
    ]);
    const lines = found.voucher!.lines.map(({ bank: _, ...l }) => l);
    const changed = client.alterVoucher(C, found.tallyId, { ...found.voucher!, lines });
    expect((await failure(changed)).message).toContain("a payee name");
    expect(fake.requests.some((r) => r.includes('ACTION="Alter"'))).toBe(false);
  });

  test("spaces around a bank party's name block the entry rather than lose details", async () => {
    const found = await entry({ ...cheque, BANKPARTYNAME: " Rent " });
    expect([found.voucher, found.unsupported]).toEqual([null, ["a payee name"]]);
  });

  test("a bank party has to stay on the entry", async () => {
    const found = await entry({ ...cheque, BANKPARTYNAME: "Rent" });
    const lines = found.voucher!.lines.map((l) =>
      l.ledger === "Rent" ? { ...l, ledger: "Sales" } : l,
    );
    const changed = client.alterVoucher(C, found.tallyId, { ...found.voucher!, lines });
    expect((await failure(changed)).message).toContain("its party");
    const outside = await entry({ ...cheque, BANKPARTYNAME: "Cash" });
    expect([outside.voucher, outside.unsupported]).toEqual([null, ["a payee name"]]);
  });

  test("a reconciliation date or an untried bank type still blocks the entry", async () => {
    const reconciled = await entry({ TRANSACTIONTYPE: "Cheque", BANKERSDATE: "20250402" });
    expect(reconciled.unsupported).toEqual(["a bank reconciliation date"]);
    const untried = await entry({ TRANSACTIONTYPE: "Something New" });
    expect(untried.unsupported).toEqual(['a bank transaction of type "Something New"']);
    expect([reconciled.voucher, untried.voucher]).toEqual([null, null]);
  });
});

describe("mailing name and reading a ledger back", () => {
  const set = (mailingName: string) => {
    const ledger = fake.addLedger("Old", "Sundry Creditors");
    ledger.fields["LEDMAILINGDETAILS.LIST"] =
      "<LEDMAILINGDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
      `<MAILINGNAME>${mailingName}</MAILINGNAME></LEDMAILINGDETAILS.LIST>`;
    return ledger;
  };
  const alter = (name: string, more: { pincode?: string } = {}) =>
    client.alterLedger(C, "Old", { name, group: "Sundry Creditors", ...more });

  test("a mailing name of its own stays", async () => {
    const ledger = set("Old and Sons");
    await alter("New", { pincode: "400001" });
    expect(ledger.fields["LEDMAILINGDETAILS.LIST"]).toContain("Old and Sons");
  });

  test("one that was the ledger name follows a rename, and only a rename", async () => {
    const ledger = set("Old");
    await alter("New");
    expect(ledger.fields["LEDMAILINGDETAILS.LIST"]).toContain("<MAILINGNAME>New</MAILINGNAME>");
  });

  test("a ledger saved differently is reported", async () => {
    const send = client.transport.send.bind(client.transport);
    client.transport.send = (xml, options) =>
      send(options?.write ? xml.replace(">400001<", ">400002<") : xml, options);
    const failed = await failure(
      client.createLedger(C, { name: "A", group: "Sundry Creditors", pincode: "400001" }),
    );
    expect([failed.code, failed.mayHaveReachedTally]).toEqual(["tally_exception", true]);
    expect(failed.message).toContain("pincode");
  });
});

test("outstanding keeps advances apart", async () => {
  fake.addVoucher({
    date: "2025-04-01",
    lines: [
      {
        ledger: "Asha Stores",
        amount: -500,
        bills: [{ type: "New Ref", name: "B1", amount: -500, period: "" }],
      },
      { ledger: "Sales", amount: 500 },
    ],
  });
  fake.addVoucher({
    date: "2025-04-02",
    lines: [
      { ledger: "Cash", amount: -200 },
      {
        ledger: "Asha Stores",
        amount: 200,
        bills: [{ type: "Advance", name: "A1", amount: 200, period: "" }],
      },
    ],
  });
  const due = await client.outstanding(C, "receivable", "2025-04-30");
  expect([due.ownSidePaise, due.oppositeSidePaise, due.totalPaise]).toEqual([500, 200, 300]);
});

describe("checking what was saved", () => {
  const cases: [string, (xml: string) => string][] = [
    ["the narration", (x) => x.replace("<NARRATION>Goods", "<NARRATION>Other")],
    ["the reference", (x) => x.replace("<REFERENCE>", "<REFERENCE>x")],
    ["the bill details", (x) => x.replace("<NAME>INV-1", "<NAME>INV-2")],
  ];
  for (const [what, spoil] of cases) {
    test(`notices ${what}`, async () => {
      const send = client.transport.send.bind(client.transport);
      client.transport.send = (xml, options) => send(options?.write ? spoil(xml) : xml, options);
      const failed = await failure(client.createVoucher(C, sale, { requestId: "request-0010" }));
      expect(failed.message).toContain(what);
      expect(failed.needsCheck?.date).toBe("2025-04-10");
    });
  }

  test("notices bank details and a voucher number", async () => {
    const receipt: Voucher = {
      type: "journal",
      date: "2025-04-12",
      voucherNumber: "J-7",
      lines: [
        {
          ledger: "HDFC Bank A/c",
          side: "debit",
          amountPaise: 100,
          bank: { transactionType: "cheque", instrumentNumber: "000001" },
        },
        { ledger: "Cash", side: "credit", amountPaise: 100 },
      ],
    };
    const send = client.transport.send.bind(client.transport);
    client.transport.send = (xml, options) =>
      send(options?.write ? xml.replace(">000001<", ">000002<").replace(">J-7<", ">J-8<") : xml, {
        ...options,
      });
    const failed = await failure(client.createVoucher(C, receipt, { requestId: "request-0011" }));
    expect(failed.message).toContain("the bank details");
    expect(failed.message).toContain("the voucher number");
  });

  test("advance and on account amounts are accepted", async () => {
    const receipt: Voucher = {
      type: "receipt",
      date: "2025-04-12",
      lines: [
        { ledger: "Cash", side: "debit", amountPaise: 300 },
        {
          ledger: "Asha Stores",
          side: "credit",
          amountPaise: 300,
          bills: [
            { type: "advance", name: "ADV-1", amountPaise: 100 },
            { type: "on_account", amountPaise: 200 },
          ],
        },
      ],
    };
    const made = await client.createVoucher(C, receipt, { requestId: "request-0012" });
    expect(made.saved.voucher?.lines[1]?.bills).toEqual(receipt.lines[1]!.bills);
  });

  test("says what is left if the second copy cannot be removed", async () => {
    const created = await client.createVoucher(C, sale, { requestId: "request-0013" });
    const send = client.transport.send.bind(client.transport);
    client.transport.send = (xml, options) => {
      if (xml.includes('ACTION="Alter"')) fake.vouchers[0]!.date = "2025-04-11";
      if (xml.includes('ACTION="Delete"')) fake.faults.push({ on: "import", ignore: true });
      return send(xml, options);
    };
    const failed = await failure(client.alterVoucher(C, created.tallyId, sale));
    expect([failed.code, failed.mayHaveReachedTally]).toEqual(["changed", true]);
    expect(failed.message).not.toContain("Nothing was altered");
    expect(failed.needsCheck?.masterId).toBe(fake.vouchers[1]!.masterId);
    expect(failed.message).toContain("2025-04-10");
  });
});

describe("dated ledger details", () => {
  const record = (list: string, inner: string) => `<${list}>${inner}</${list}>`;
  const mailing = (from: string, state: string) =>
    record(
      "LEDMAILINGDETAILS.LIST",
      `<APPLICABLEFROM>${from}</APPLICABLEFROM><STATE>${state}</STATE><PINCODE>400001</PINCODE>`,
    );

  beforeEach(() => {
    const ledger = fake.addLedger("Dated", "Sundry Creditors");
    ledger.fields["LEDMAILINGDETAILS.LIST"] =
      mailing("20200401", "Gujarat") +
      mailing("20240401", "Maharashtra") +
      mailing("20990401", "Goa");
    ledger.fields["LEDGSTREGDETAILS.LIST"] = record(
      "LEDGSTREGDETAILS.LIST",
      "<APPLICABLEFROM>20200401</APPLICABLEFROM>" +
        "<GSTREGISTRATIONTYPE>Composition</GSTREGISTRATIONTYPE>",
    );
  });

  test("the one in force is read and changed; the others and other fields stay", async () => {
    expect((await client.getLedger(C, "Dated"))?.ledger.state).toBe("Maharashtra");
    await client.alterLedger(C, "Dated", {
      name: "Dated",
      group: "Sundry Creditors",
      pincode: "411001",
      gstin: "27ABCDE1234F1Z5",
    });
    const fields = fake.ledgers.find((l) => l.name === "Dated")!.fields;
    expect(fields["LEDMAILINGDETAILS.LIST"]).toContain("<STATE>Gujarat</STATE><PINCODE>400001");
    expect(fields["LEDMAILINGDETAILS.LIST"]).toContain("<STATE>Maharashtra</STATE><PINCODE>411001");
    expect(fields["LEDMAILINGDETAILS.LIST"]).toContain("<STATE>Goa</STATE><PINCODE>400001");
    const now = (await client.getLedger(C, "Dated"))!.ledger;
    expect([now.registrationType, now.gstin]).toEqual(["composition", "27ABCDE1234F1Z5"]);
  });

  test("values the shared form cannot hold are named", async () => {
    const ledger = fake.ledgers.find((l) => l.name === "Dated")!;
    ledger.fields["LEDGSTREGDETAILS.LIST"] = record(
      "LEDGSTREGDETAILS.LIST",
      "<APPLICABLEFROM>20200401</APPLICABLEFROM><GSTIN>BAD</GSTIN>",
    );
    ledger.fields.BILLCREDITPERIOD = "<BILLCREDITPERIOD>1 Months</BILLCREDITPERIOD>";
    const read = await client.getLedger(C, "Dated");
    expect(read?.unsupported.toSorted()).toEqual(["GSTIN", "credit period"]);
  });
});

test("stock summary adds up Tally's lines", async () => {
  pay("2025-05-31");
  fake.stock = [
    { name: "Paints", quantity: "10 Nos", rate: "5.00", value: 5000 },
    { name: "Empty", quantity: "", rate: "", value: 0 },
  ];
  const summary = await client.stockSummary(C, { from: "2025-04-01", to: "2025-05-31" });
  expect(summary.totalPaise).toBe(5000);
  expect(summary.lines[0]).toEqual({
    name: "Paints",
    quantity: "10 Nos",
    rate: "5.00",
    valuePaise: 5000,
  });
});
