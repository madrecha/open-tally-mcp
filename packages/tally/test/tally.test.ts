import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Ledger, Voucher } from "@otm/shared";

import { FakeTally } from "../src/fake.ts";
import { TallyClient, TallyError, TallyTransport, type TallyErrorCode } from "../src/index.ts";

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

const rupees = (n: number): number => n * 100;

const sale: Voucher = {
  type: "journal",
  date: "2025-04-10",
  voucherNumber: "J-1",
  narration: `Goods "A" & <B>\nवेतन`,
  lines: [
    {
      ledger: "Asha Stores",
      side: "debit",
      amountPaise: rupees(1000),
      bills: [{ type: "new", name: "INV-1", amountPaise: rupees(1000), dueDate: "2025-05-10" }],
    },
    { ledger: "Sales", side: "credit", amountPaise: rupees(1000) },
  ],
};

const receipt: Voucher = {
  type: "receipt",
  date: "2025-05-01",
  lines: [
    {
      ledger: "HDFC Bank A/c",
      side: "debit",
      amountPaise: rupees(400),
      bank: { transactionType: "neft", instrumentNumber: "N1", instrumentDate: "2025-05-01" },
    },
    {
      ledger: "Asha Stores",
      side: "credit",
      amountPaise: rupees(400),
      bills: [{ type: "against", name: "INV-1", amountPaise: rupees(400) }],
    },
  ],
};

const post = (voucher: Voucher, requestId: string) =>
  client.createVoucher(C, voucher, { requestId });

describe("connection", () => {
  test("reports open companies", async () => {
    const { companies } = await client.status();
    expect(companies.map((c) => c.name)).toEqual([C]);
  });

  test("each problem has its own error", async () => {
    expect(await code(new TallyClient({ port: 1 }).status())).toBe("not_running");

    fake.faults.push({ reply: "hello" });
    expect(await code(client.status())).toBe("wrong_port");

    fake.faults.push({ reply: "<RESPONSE>Unknown Request, cannot be processed</RESPONSE>" });
    expect(await code(client.status())).toBe("tally_exception");

    fake.faults.push({ delayMs: 300 });
    const late = await failure(new TallyClient({ port, timeoutMs: 50 }).status());
    expect([late.code, late.mayHaveReachedTally]).toEqual(["timeout", false]);

    expect(await code(client.ledgers("Other Co"))).toBe("company_not_open");
    fake.companyOpen = false;
    expect(await code(client.ledgers(C))).toBe("no_company_open");
  });

  test("sends one request at a time", async () => {
    let active = 0;
    let most = 0;
    const server = Bun.serve({
      port: 0,
      async fetch() {
        most = Math.max(most, ++active);
        await Bun.sleep(20);
        active--;
        return new Response("<A></A>");
      },
    });
    const transport = new TallyTransport({ port: server.port ?? 0 });
    await Promise.all([1, 2, 3].map(() => transport.send("<X></X>")));
    await server.stop(true);
    expect(most).toBe(1);
  });
});

describe("requests that crashed Tally", () => {
  test("the transport refuses both", async () => {
    const emptyDelete = '<ENVELOPE><LEDGER NAME="A" ACTION="Delete"></LEDGER></ENVELOPE>';
    const selfClosed = '<ENVELOPE><LEDGER NAME="A" ACTION="Delete"/></ENVELOPE>';
    const objectExport = "<ENVELOPE><HEADER><TYPE>Object</TYPE></HEADER></ENVELOPE>";
    for (const xml of [emptyDelete, selfClosed, objectExport]) {
      expect(await code(client.transport.send(xml))).toBe("invalid");
    }
    expect(fake.requests).toEqual([]);
  });

  test("no operation of the library produces either", async () => {
    const created = await post(sale, "request-0001");
    await client.getVoucher(C, { tallyId: created.tallyId });
    await client.alterVoucher(C, created.tallyId, sale);
    await client.deleteVoucher(C, created.tallyId);
    await client.createLedger(C, { name: "A", group: "Cash-in-Hand" });
    await client.alterLedger(C, "A", { name: "B", group: "Cash-in-Hand" });
    await client.deleteLedger(C, "B");
    const deletes = fake.requests.filter((r) => /<LEDGER [^>]*ACTION="Delete"/.test(r));
    expect(deletes.length).toBeGreaterThan(0);
    expect(deletes.every((r) => r.includes("<NAME.LIST><NAME>B</NAME></NAME.LIST>"))).toBe(true);
    expect(fake.requests.some((r) => r.includes("<TYPE>Object</TYPE>"))).toBe(false);
  });
});

describe("vouchers", () => {
  test("create, read, alter, delete", async () => {
    const created = await post(sale, "request-0001");
    expect(created.alreadyPosted).toBe(false);
    expect(created.saved.voucher).toEqual(sale);
    expect(created.saved.remoteId).toBe("otm-request-0001");

    const next = { ...sale, date: "2025-04-12", narration: "changed" };
    const altered = await client.alterVoucher(C, created.tallyId, next, {
      expectedAlterId: created.alterId,
    });
    expect(altered.masterId).toBe(created.masterId);
    expect(altered.alterId).toBeGreaterThan(created.alterId);
    expect(altered.saved.voucher).toEqual(next);
    expect(fake.vouchers).toHaveLength(1);

    const deleted = await client.deleteVoucher(C, created.tallyId);
    expect(deleted.deleted.narration).toBe("changed");
    expect(fake.vouchers).toHaveLength(0);
    expect(await client.getVoucher(C, { tallyId: created.tallyId })).toBeNull();
    expect(await code(client.deleteVoucher(C, created.tallyId))).toBe("not_found");
  });

  test("alters an entry made inside Tally without adding a second one", async () => {
    const made = fake.addVoucher({
      date: "2025-04-01",
      lines: [
        { ledger: "Rent", amount: -100 },
        { ledger: "Cash", amount: 100 },
      ],
    });
    const found = await client.getVoucher(C, { tallyId: fake.guid(made.masterId) });
    await client.alterVoucher(C, found!.tallyId, { ...found!.voucher!, narration: "x" });
    expect(fake.vouchers.map((v) => v.narration)).toEqual(["x"]);
  });

  test("never posts the same request twice", async () => {
    const first = await post(sale, "request-0001");
    const second = await post(sale, "request-0001");
    expect([second.alreadyPosted, second.tallyId]).toEqual([true, first.tallyId]);
    expect(fake.vouchers).toHaveLength(1);
  });

  test("a lost reply can be looked up", async () => {
    const quick = new TallyClient({ port, timeoutMs: 100 });
    fake.faults.push({ on: "import", delayMs: 400 });
    const lost = await failure(quick.createVoucher(C, sale, { requestId: "request-0002" }));
    expect([lost.code, lost.mayHaveReachedTally]).toEqual(["timeout", true]);
    const found = await client.getVoucher(C, { requestId: "request-0002", date: sale.date });
    expect(found?.voucher).toEqual(sale);
    expect((await post(sale, "request-0002")).alreadyPosted).toBe(true);
    expect(fake.vouchers).toHaveLength(1);
  });

  test("a request that never arrived is not found", async () => {
    const quick = new TallyClient({ port, timeoutMs: 100 });
    fake.faults.push({ on: "import", delayMs: 300, ignore: true });
    expect(await code(quick.createVoucher(C, sale, { requestId: "request-0003" }))).toBe("timeout");
    expect(await client.getVoucher(C, { requestId: "request-0003" })).toBeNull();
  });

  test("refuses a change made on stale information", async () => {
    const created = await post(sale, "request-0001");
    fake.touch(fake.vouchers[0]!);
    const options = { expectedAlterId: created.alterId };
    expect(await code(client.alterVoucher(C, created.tallyId, sale, options))).toBe("changed");
    expect(await code(client.deleteVoucher(C, created.tallyId, options))).toBe("changed");
  });

  test("removes the duplicate if the entry moved while saving", async () => {
    const created = await post(sale, "request-0001");
    const send = client.transport.send.bind(client.transport);
    client.transport.send = (xml, options) => {
      if (xml.includes('ACTION="Alter"')) fake.vouchers[0]!.date = "2025-04-11";
      return send(xml, options);
    };
    expect(await code(client.alterVoucher(C, created.tallyId, sale))).toBe("changed");
    expect(fake.vouchers.map((v) => v.date)).toEqual(["2025-04-11"]);
  });

  test("refuses to alter what it cannot keep", async () => {
    fake.addVoucher({
      date: "2025-04-01",
      type: "Sales",
      extra:
        "<ISINVOICE>Yes</ISINVOICE><ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>Paint" +
        "</STOCKITEMNAME></ALLINVENTORYENTRIES.LIST>",
      lines: [
        { ledger: "Asha Stores", amount: -100 },
        { ledger: "Sales", amount: 100 },
      ],
    });
    const id = fake.guid(fake.vouchers[0]!.masterId);
    const found = await client.getVoucher(C, { tallyId: id });
    expect(found?.voucher).toBeNull();
    expect(found?.unsupported).toEqual(
      expect.arrayContaining(["an invoice", "stock items", 'the voucher type "Sales"']),
    );
    const error = await failure(client.alterVoucher(C, id, sale));
    expect(error.code).toBe("unsupported");
    expect(error.message).toContain("stock items");
    await client.deleteVoucher(C, id);
    expect(fake.vouchers).toHaveLength(0);
  });

  test("names the missing ledger and suggests one, sending nothing", async () => {
    const wrong: Voucher = {
      ...sale,
      lines: [sale.lines[0]!, { ledger: "Sale", side: "credit", amountPaise: rupees(1000) }],
    };
    const error = await failure(post(wrong, "request-0001"));
    expect(error.message).toBe('There is no ledger "Sale". Did you mean "Sales"?');
    expect(fake.requests.some((r) => r.includes("<TALLYREQUEST>Import"))).toBe(false);
  });

  test("clears the import exception Tally keeps for a failed voucher", async () => {
    fake.faults.push({
      on: "import",
      ignore: true,
      reply:
        "<ENVELOPE><BODY><DATA><LINEERROR>Something odd</LINEERROR><IMPORTRESULT>" +
        "<EXCEPTIONS>1</EXCEPTIONS></IMPORTRESULT></DATA></BODY></ENVELOPE>",
    });
    const error = await failure(post(sale, "request-0001"));
    expect([error.code, error.message]).toEqual(["rejected", "Tally refused: Something odd"]);
    const imports = fake.requests.filter((r) => r.includes("<TALLYREQUEST>Import"));
    expect(imports.at(-1)).toContain(
      'REMOTEID="otm-request-0001" VCHTYPE="Journal" ACTION="Delete"',
    );
  });

  test("Education mode accepts only some days", async () => {
    fake.educationMode = true;
    expect(await code(post(sale, "request-0001"))).toBe("invalid");
    await post({ ...receipt, date: "2025-05-02" }, "request-0004");
    expect(fake.vouchers).toHaveLength(1);
  });

  test("rejects an unbalanced voucher and a bad identifier before asking Tally", async () => {
    const bad = { ...sale, lines: [sale.lines[0]!, { ...sale.lines[1]!, amountPaise: 1 }] };
    await expect(post(bad, "request-0001")).rejects.toThrow("differ by");
    expect(await code(client.getVoucher(C, { tallyId: '" OR 1' }))).toBe("invalid");
    expect(await code(post(sale, 'a"b'))).toBe("invalid");
  });
});

describe("ledgers", () => {
  const name = `Test & <Co> "North" 'x' वेतन`;
  const full: Ledger = {
    name,
    group: "Sundry Creditors",
    address: "Line 1 & 2\nLine 3",
    state: "Maharashtra",
    country: "India",
    pincode: "400001",
    gstin: "27ABCDE1234F1Z5",
    registrationType: "regular",
    billWise: true,
    creditDays: 30,
    openingBalance: { amountPaise: 1234, side: "credit" },
  };

  test("create, read, rename, delete", async () => {
    const created = await client.createLedger(C, full);
    expect((await client.getLedger(C, name))?.ledger).toEqual(full);

    const renamed = await client.alterLedger(C, name, { name: "New", group: "Sundry Creditors" });
    expect(renamed.masterId).toBe(created.masterId);
    expect((await client.getLedger(C, "New"))?.ledger.gstin).toBe(full.gstin);

    await client.deleteLedger(C, "new");
    expect(await client.getLedger(C, "New")).toBeNull();
  });

  test("contact details: kept when not sent, changed, and cleared by an empty value", async () => {
    const contact = {
      contactName: "A & <B>",
      phone: "020 0000 0000",
      mobile: "+91 90000 00002",
      fax: "020 0000 0001",
      email: "a@example.com",
      emailCc: "b@example.com, c@example.com",
      website: "https://example.com/?a=1&b=2",
    };
    const base = { name: "Contact Test", group: "Sundry Creditors" };
    const read = async () => (await client.getLedger(C, base.name))?.ledger;

    await client.createLedger(C, { ...base, ...contact });
    expect(await read()).toMatchObject(contact);

    await client.alterLedger(C, base.name, base);
    expect(await read()).toMatchObject(contact);

    await client.alterLedger(C, base.name, { ...base, mobile: "+91 90000 00003", email: "" });
    expect(await read()).toMatchObject({ mobile: "+91 90000 00003", phone: contact.phone });
    expect(await read()).not.toHaveProperty("email");
  });

  test("keeps apart names that differ only by a space", async () => {
    fake.addLedger("Rent ", "Indirect Expenses");
    const made = fake.addVoucher({
      date: "2025-04-01",
      lines: [
        { ledger: "Rent ", amount: -100 },
        { ledger: "Cash", amount: 100 },
      ],
    });
    const found = await client.getVoucher(C, { tallyId: fake.guid(made.masterId) });
    await client.alterVoucher(C, found!.tallyId, found!.voucher!);
    expect(fake.vouchers[0]!.lines[0]!.ledger).toBe("Rent ");
    const period = { from: "2025-04-01", to: "2025-04-30" };
    const spaced = await client.ledgerStatement(C, { ledger: "Rent ", ...period });
    const plain = await client.ledgerStatement(C, { ledger: "Rent", ...period });
    expect([spaced.entries.length, plain.entries.length]).toEqual([1, 0]);
  });

  test("guards against Tally creating or changing the wrong ledger", async () => {
    const cash = { name: "CASH", group: "Indirect Expenses" };
    expect(await code(client.createLedger(C, cash))).toBe("already_exists");
    expect(await code(client.alterLedger(C, "Nope", cash))).toBe("not_found");
    expect(await code(client.alterLedger(C, "Rent", cash))).toBe("already_exists");
    expect(await code(client.createLedger(C, { name: "A", group: "No" }))).toBe("not_found");
    expect(await code(client.deleteLedger(C, "Nope"))).toBe("not_found");
    expect(fake.ledgers.find((l) => l.name === "Cash")?.group).toBe("Cash-in-Hand");
    await post(sale, "request-0001");
    expect(await code(client.deleteLedger(C, "Sales"))).toBe("rejected");
  });
});

describe("reports", () => {
  beforeEach(async () => {
    await post(sale, "request-0001");
    await post(receipt, "request-0002");
  });

  test("trial balance debits equal credits", async () => {
    const tb = await client.trialBalance(C, { from: "2025-04-01", to: "2025-05-31" });
    expect(tb.totalDebitPaise).toBe(tb.totalCreditPaise);
    expect(tb.rows.find((r) => r.ledger === "Asha Stores")?.closing).toEqual({
      side: "debit",
      amountPaise: rupees(600),
    });
  });

  test("statement runs a balance and agrees with the ledger", async () => {
    const statement = await client.ledgerStatement(C, {
      ledger: "asha stores",
      from: "2025-04-15",
      to: "2025-05-31",
    });
    expect(statement.opening).toEqual({ side: "debit", amountPaise: rupees(1000) });
    expect(statement.entries.map((e) => [e.against, e.balance.amountPaise])).toEqual([
      [["HDFC Bank A/c"], rupees(600)],
    ]);
    expect(statement.closing.amountPaise).toBe(rupees(600));
    expect(statement.matchesTally).toBe(true);
  });

  test("outstanding bills are aged", async () => {
    const report = await client.outstanding(C, "receivable", "2025-06-30");
    expect(report.bills).toMatchObject([
      { name: "INV-1", amountPaise: rupees(600), overdueDays: 51, bucket: "days31to60" },
    ]);
    expect(report.totalPaise).toBe(rupees(600));
    expect(report.buckets.days31to60).toBe(rupees(600));
    expect(report.unbilled).toEqual([]);
    expect((await client.outstanding(C, "payable", "2025-06-30")).bills).toEqual([]);
  });

  test("search by date, ledger, amount, type and text", async () => {
    const range = { from: "2025-04-01", to: "2025-05-31" };
    const total = async (extra: object) =>
      (await client.searchVouchers(C, { ...range, ...extra })).total;
    expect(await total({})).toBe(2);
    expect(await total({ voucherType: "Receipt" })).toBe(1);
    expect(await total({ ledger: "sales" })).toBe(1);
    expect(await total({ minPaise: rupees(500) })).toBe(1);
    expect(await total({ text: "वेतन" })).toBe(1);
    expect(await total({ to: "2025-04-30" })).toBe(1);
    const page = await client.searchVouchers(C, { ...range, limit: 1, offset: 1 });
    expect([page.vouchers.length, page.total, page.totalPaise]).toEqual([1, 2, rupees(1400)]);
  });

  test("profit and loss and balance sheet come from Tally's reports", async () => {
    const period = { from: "2025-04-01", to: "2025-05-31" };
    const profit = await client.profitAndLoss(C, period);
    expect(profit.lines).toContainEqual({
      name: "Sales Accounts",
      level: "main",
      amount: { side: "credit", amountPaise: rupees(1000) },
    });
    const sheet = await client.balanceSheet(C, period);
    const net = sheet.lines.reduce(
      (s, l) => s + (l.amount.side === "debit" ? -1 : 1) * l.amount.amountPaise,
      0,
    );
    expect(net).toBe(0);
  });

  test("masters are ranked by likeness", async () => {
    const [best] = await client.findMaster(C, "hdfc bank");
    expect(best?.name).toBe("HDFC Bank A/c");
    const groups = await client.findMaster(C, "sundry debtor", { kinds: ["group"] });
    expect(groups[0]?.name).toBe("Sundry Debtors");
  });
});
