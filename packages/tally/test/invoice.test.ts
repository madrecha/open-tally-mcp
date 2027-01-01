import { afterAll, beforeEach, describe, expect, test } from "bun:test";

import type { StockItem, Voucher, VoucherItem, VoucherType } from "@otm/shared";

import { TallyClient, TallyError } from "../src/index.ts";
import { FakeTally } from "../src/fake.ts";
import { localToday } from "../src/values.ts";

let fake = new FakeTally();
let client: TallyClient;
let C = "";
let request = 0;

beforeEach(async () => {
  await fake.stop();
  fake = new FakeTally();
  fake.addGstDemo();
  client = new TallyClient({ port: fake.start() });
  C = fake.companyName;
});
afterAll(() => fake.stop());

const failure = async (work: Promise<unknown>): Promise<TallyError> => {
  try {
    await work;
  } catch (error) {
    if (error instanceof TallyError) return error;
    throw error;
  }
  throw new Error("Expected a failure.");
};

const imports = (): number =>
  fake.requests.filter((r) => r.includes("<TALLYREQUEST>Import")).length;
const post = (voucher: Voucher) =>
  client.createVoucher(C, voucher, { requestId: `invoice-${++request}` });

const TYPES = ["sales", "purchase", "credit_note", "debit_note"] as const;
type Invoice = (typeof TYPES)[number];

const sides = (type: Invoice) =>
  type === "sales" || type === "debit_note"
    ? ({ value: "credit", party: "debit" } as const)
    : ({ value: "debit", party: "credit" } as const);
const partyOf = (type: Invoice, far: boolean): string => {
  const who = type === "sales" || type === "credit_note" ? "Buyer" : "Seller";
  return `${far ? "Far" : "Local"} ${who}`;
};

/** Goods 200.00 or services 100.00, at 18%, with IGST outside the state. */
function invoice(type: Invoice, stock: boolean, far: boolean, number: string): Voucher {
  const { value, party } = sides(type);
  const ledger = type === "sales" || type === "credit_note" ? "Sales" : "Purchase";
  const base = stock ? 200_00 : 100_00;
  const tax = far
    ? [{ ledger: "IGST", side: value, amountPaise: (base * 18) / 100 }]
    : ["CGST", "SGST"].map((name) => ({
        ledger: name,
        side: value,
        amountPaise: (base * 9) / 100,
      }));
  const total = base + (base * 18) / 100;
  const item: VoucherItem = {
    item: "Widget",
    quantity: "2",
    unit: "Nos",
    rate: "100",
    amountPaise: 200_00,
    ledger,
    side: value,
    description: "Blue, with box",
  };
  return {
    type: type as VoucherType,
    date: "2025-05-01",
    voucherNumber: number,
    narration: "Goods",
    party: { ledger: partyOf(type, far) },
    ...(type === "sales" ? {} : { reference: `R-${number}`, referenceDate: "2025-04-01" }),
    lines: [
      {
        ledger: partyOf(type, far),
        side: party,
        amountPaise: total,
        bills: [{ type: "new", name: number, amountPaise: total }],
      },
      ...(stock ? [] : [{ ledger: "Consulting Income", side: value, amountPaise: base }]),
      ...tax,
    ],
    ...(stock ? { items: [item] } : {}),
  };
}

const held = async () => (await client.getStockItem(C, "Widget"))!.closingQuantity;

describe("invoices", () => {
  for (const type of TYPES) {
    for (const [stock, far] of [
      [true, false],
      [false, false],
      [true, true],
      [false, true],
    ] as const) {
      const name = `${type}, ${stock ? "goods" : "services"}, ${far ? "inter" : "in"}-state`;
      test(`${name}: create, read, alter, delete`, async () => {
        const voucher = invoice(type, stock, far, "INV-1");
        const made = await post(voucher);
        const saved = made.saved;
        expect(saved.unsupported).toEqual([]);
        expect(saved.gstUncertain).toBe(false);
        expect(saved.voucher).toMatchObject({
          type,
          party: {
            ledger: partyOf(type, far),
            state: far ? "Maharashtra" : "Karnataka",
            registrationType: "regular",
          },
        });
        expect(saved.voucher!.lines).toHaveLength(voucher.lines.length);
        expect(saved.voucher!.items).toEqual(voucher.items);
        // Every posting, the item ledger among them.
        expect(saved.lines).toHaveLength(voucher.lines.length + (stock ? 1 : 0));
        // Sold and returned-to-supplier goods go out; bought and returned-by-customer come in.
        const moved = stock ? (sides(type).value === "credit" ? 8 : 12) : 10;
        expect(await held()).toBe(`${moved} Nos`);

        const changed = { ...saved.voucher!, narration: "Changed" };
        const altered = await client.alterVoucher(C, made.tallyId, changed);
        expect(altered.saved.voucher).toEqual(changed);
        expect(await held()).toBe(`${moved} Nos`);

        await client.deleteVoucher(C, made.tallyId);
        expect(fake.vouchers).toHaveLength(0);
        expect(await held()).toBe("10 Nos");
      });
    }
  }

  test("a changed quantity is written, and unchanged lines go back as Tally wrote them", async () => {
    const made = await post(invoice("sales", true, false, "INV-1"));
    const voucher = made.saved.voucher!;
    const next: Voucher = {
      ...voucher,
      items: [{ ...voucher.items![0]!, quantity: "3", amountPaise: 300_00 }],
      lines: voucher.lines.map((l) =>
        l.ledger === "Local Buyer"
          ? {
              ...l,
              amountPaise: 336_00,
              bills: [{ type: "new", name: "INV-1", amountPaise: 336_00 }],
            }
          : l.ledger === "CGST" || l.ledger === "SGST"
            ? { ...l, amountPaise: 18_00 }
            : l,
      ),
    };
    const altered = await client.alterVoucher(C, made.tallyId, next);
    expect(altered.saved.voucher!.items![0]!.quantity).toBe("3");
    expect(await held()).toBe("7 Nos");
  });

  test("empty GST markers in a stock line are not something typed by hand", async () => {
    const made = await post(invoice("sales", true, false, "INV-1"));
    const stored = fake.vouchers[0]!.invoice!;
    stored.items = stored.items.map((line) =>
      line.replace("<RATE>", "<GSTRATEINFERAPPLICABILITY></GSTRATEINFERAPPLICABILITY><RATE>"),
    );
    const voucher = made.saved.voucher!;
    const changed = { ...voucher, items: [{ ...voucher.items![0]!, description: "Red" }] };
    await client.alterVoucher(C, made.tallyId, changed);
  });

  test("keeps a line with a hand-typed GST rate, and refuses to change it", async () => {
    const made = await post(invoice("sales", true, false, "INV-1"));
    const stored = fake.vouchers[0]!.invoice!;
    stored.items = stored.items.map((line) =>
      line.replace(
        "<RATE>",
        "<GSTRATEINFERAPPLICABILITY>Use override</GSTRATEINFERAPPLICABILITY><RATE>",
      ),
    );
    const voucher = (await client.getVoucher(C, { tallyId: made.tallyId }))!.voucher!;
    await client.alterVoucher(C, made.tallyId, { ...voucher, narration: "x" });
    expect(fake.vouchers[0]!.invoice!.items[0]).toContain("Use override");
    const changed = { ...voucher, items: [{ ...voucher.items![0]!, description: "Red" }] };
    const error = await failure(client.alterVoucher(C, made.tallyId, changed));
    expect(error.message).toContain("typed by hand");
  });

  test("refuses, before sending, what Tally would take and record wrongly", async () => {
    const good = invoice("sales", true, false, "INV-1");
    const with_ = (change: Partial<VoucherItem>): Voucher => ({
      ...good,
      items: [{ ...good.items![0]!, ...change }],
    });
    const cases: [Voucher, string][] = [
      [with_({ item: "Widgit" }), 'Did you mean "Widget"'],
      [with_({ unit: "Box" }), "no unit"],
      [with_({ unit: "Kg" }), "counted in Nos"],
      [with_({ quantity: "1.005" }), "decimal places"],
      [with_({ rate: "99.999" }), "at most 2 decimals"],
      [with_({ ledger: "Sale" }), "no ledger"],
    ];
    for (const [voucher, words] of cases) {
      expect((await failure(post(voucher))).message).toContain(words);
    }
    fake.gst.godowns = true;
    expect((await failure(post(good))).message).toContain("godown");
    fake.gst.godowns = false;
    fake.stockItems[0]!.fields.ISBATCHWISEON = "<ISBATCHWISEON>Yes</ISBATCHWISEON>";
    expect((await failure(post(good))).message).toContain("batches");
    delete fake.stockItems[0]!.fields.ISBATCHWISEON;
    const buyer = fake.ledgers.find((l) => l.name === "Local Buyer")!;
    buyer.fields["LEDMAILINGDETAILS.LIST"] =
      "<LEDMAILINGDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>" +
      "<COUNTRY>Nepal</COUNTRY></LEDMAILINGDETAILS.LIST>";
    expect((await failure(post(good))).message).toContain("outside India");
    expect(imports()).toBe(0);
  });

  test("does not alter what the shared form cannot hold", async () => {
    const made = await post(invoice("sales", true, false, "INV-1"));
    const stored = fake.vouchers[0]!.invoice!;
    const original = stored.items[0]!;
    for (const [from, to, what] of [
      ["Primary Batch", "Lot 7", "batches"],
      ["Main Location", "Shop", "godowns"],
      ["<ACTUALQTY> 2 Nos", "<ACTUALQTY> 2 Box 3 Nos", "a compound unit"],
    ] as const) {
      stored.items = [original.replace(from, to)];
      const found = (await client.getVoucher(C, { tallyId: made.tallyId }))!;
      expect(found.voucher).toBeNull();
      expect(found.unsupported).toContain(what);
    }
    stored.items = [original];
    stored.header.ISREVERSECHARGEAPPLICABLE =
      "<ISREVERSECHARGEAPPLICABLE>Yes</ISREVERSECHARGEAPPLICABLE>";
    const found = (await client.getVoucher(C, { tallyId: made.tallyId }))!;
    expect(found.unsupported).toContain("reverse charge");
  });

  test("the total is what the party owes, also when a round-off takes something off", async () => {
    const sale = invoice("sales", true, false, "T-1");
    const lines: Voucher["lines"] = sale.lines.map((l) =>
      l.side === "debit" ? { ...l, amountPaise: 235_50, bills: [] } : l,
    );
    lines.push({ ledger: "Round Off", side: "debit", amountPaise: 50 });
    const { saved } = await post({ ...sale, lines });
    expect(saved.totalPaise).toBe(235_50);
    const period = { from: sale.date, to: sale.date };
    const { vouchers } = await client.searchVouchers(C, {
      ...period,
      minPaise: 235_50,
      maxPaise: 235_50,
    });
    expect(vouchers.map((v) => v.voucherNumber)).toEqual(["T-1"]);
  });

  test("every automatic numbering method counts as one", async () => {
    fake.numbering.Sales = "Multi-user Auto";
    fake.numbering.Purchase = "Manual";
    const types = await client.voucherTypes(C);
    const auto = (name: string) => types.find((t) => t.name === name)?.automaticNumbering;
    expect([auto("Sales"), auto("Purchase")]).toEqual([true, false]);
  });

  test("a back-dated invoice takes the party's details of its own date", async () => {
    const buyer = fake.ledgers.find((l) => l.name === "Local Buyer")!;
    buyer.fields["LEDMAILINGDETAILS.LIST"] +=
      "<LEDMAILINGDETAILS.LIST><APPLICABLEFROM>20250601</APPLICABLEFROM>" +
      "<STATE>Goa</STATE><COUNTRY>India</COUNTRY></LEDMAILINGDETAILS.LIST>";
    const made = await post(invoice("sales", true, false, "INV-1"));
    expect(made.saved.voucher!.party!.state).toBe("Karnataka");
  });

  test("a party detail left out of an alter is cleared", async () => {
    const made = await post(invoice("sales", true, false, "INV-1"));
    const voucher = made.saved.voucher!;
    expect(voucher.party!.gstin).toBeDefined();
    const { ledger, state } = voucher.party!;
    const next = { ...voucher, party: { ledger, state: state! } };
    const altered = await client.alterVoucher(C, made.tallyId, next);
    expect(altered.saved.voucher!.party).toEqual(next.party);
  });

  test("a consumer reads back as unregistered, which is not a difference", async () => {
    const voucher = invoice("sales", true, false, "INV-1");
    voucher.party!.registrationType = "consumer";
    const made = await post(voucher);
    expect(made.saved.voucher!.party!.registrationType).toBe("unregistered");
    const next = { ...made.saved.voucher!, party: { ...voucher.party! } };
    await client.alterVoucher(C, made.tallyId, next);
  });

  test("previews exactly what will be written, refusing the same things, without writing", async () => {
    const voucher = invoice("sales", true, false, "INV-1");
    voucher.party!.registrationType = "consumer";
    const preview = await client.previewVoucher(C, voucher);
    expect(preview.party).toMatchObject({
      state: "Karnataka",
      placeOfSupply: "Karnataka",
      registrationType: "unregistered",
    });
    expect(imports()).toBe(0);
    const made = await post(voucher);
    expect(made.saved.voucher).toEqual(preview);

    const before = imports();
    const noStock = invoice("sales", false, false, "INV-1");
    const error = await failure(client.previewVoucher(C, noStock, made.tallyId));
    expect(error.code).toBe("unsupported");
    const next = { ...preview, narration: "x" };
    expect(await client.previewVoucher(C, next, made.tallyId)).toEqual(next);
    expect(imports()).toBe(before);
  });

  test("refuses a special economic zone party, and changing a party whose address is held", async () => {
    const made = await post(invoice("sales", true, false, "INV-1"));
    fake.vouchers[0]!.invoice!.header["BASICBUYERADDRESS.LIST"] =
      "<BASICBUYERADDRESS.LIST><BASICBUYERADDRESS>1 Road</BASICBUYERADDRESS></BASICBUYERADDRESS.LIST>";
    const voucher = made.saved.voucher!;
    const other = {
      ...voucher,
      party: { ledger: "Far Buyer" },
      lines: voucher.lines.map((l) =>
        l.ledger === "Local Buyer" ? { ...l, ledger: "Far Buyer" } : l,
      ),
    };
    expect((await failure(client.alterVoucher(C, made.tallyId, other))).message).toContain(
      "address of its party",
    );
    fake.ledgers.find((l) => l.name === "Local Buyer")!.fields.ISSEZPARTY =
      "<ISSEZPARTY>Yes</ISSEZPARTY>";
    expect((await failure(post(invoice("sales", true, false, "INV-2")))).message).toContain(
      "special economic zone",
    );
  });

  test("today is the date where the PC is, just after midnight too", () => {
    expect(localToday(new Date(2027, 0, 1, 0, 30))).toBe("2027-01-01");
  });

  test("marks a number used twice as uncertain", async () => {
    await post(invoice("sales", true, false, "INV-1"));
    const again = await post(invoice("sales", true, false, "INV-1"));
    expect(again.saved.gstUncertain).toBe(true);
  });
});

describe("stock items", () => {
  const cable: StockItem = {
    name: 'OTM "Cable" & <2m>',
    group: "Electronics",
    unit: "Nos",
    supplyType: "goods",
    hsn: "8544",
    taxability: "taxable",
    gstRate: "5",
    opening: { quantity: "4", rate: "25", valuePaise: 100_00 },
  };

  test("create, read, alter and delete, keeping older rates", async () => {
    const made = await client.createStockItem(C, cable);
    expect(made.name).toBe(cable.name);
    let detail = (await client.getStockItem(C, cable.name))!;
    expect(detail.item).toMatchObject({ ...cable, gstFrom: "2025-04-01" });
    expect(detail.cessValuationSet).toBe(true);
    expect((await client.findMaster(C, "cable", { kinds: ["stockItem"] }))[0]!.name).toBe(
      cable.name,
    );

    await client.alterStockItem(C, cable.name, {
      name: "Cable",
      gstRate: "18",
      gstFrom: "2025-07-01",
    });
    detail = (await client.getStockItem(C, "Cable"))!;
    expect(detail.item).toMatchObject({ gstRate: "18", hsn: "8544", gstFrom: "2025-07-01" });
    expect((await client.getStockItem(C, "Cable", "2025-06-30"))!.item.gstRate).toBe("5");

    await client.deleteStockItem(C, "Cable");
    expect(await client.getStockItem(C, "Cable")).toBeNull();
  });

  test("an alter adds the missing Cess row that would make invoices uncertain", async () => {
    await client.createStockItem(C, cable);
    const stored = fake.stockItems.at(-1)!;
    stored.fields["GSTDETAILS.LIST"] = stored.fields["GSTDETAILS.LIST"]!.replace("&#4; Not", "Not");
    expect((await client.getStockItem(C, cable.name))!.cessValuationSet).toBe(false);
    await client.alterStockItem(C, cable.name, { name: cable.name, gstRate: "5" });
    expect((await client.getStockItem(C, cable.name))!.cessValuationSet).toBe(true);
  });

  test("refuses a name in use, a missing unit or group, and deleting what is used", async () => {
    expect((await failure(client.createStockItem(C, { name: "widget" }))).code).toBe(
      "already_exists",
    );
    expect((await failure(client.createStockItem(C, { name: "X", unit: "Box" }))).code).toBe(
      "not_found",
    );
    expect((await failure(client.createStockItem(C, { name: "X", group: "Y" }))).code).toBe(
      "not_found",
    );
    expect((await failure(client.alterStockItem(C, "X", { name: "X" }))).code).toBe("not_found");
    expect(imports()).toBe(0);
    await post(invoice("sales", true, false, "INV-1"));
    expect((await failure(client.deleteStockItem(C, "Widget"))).message).toContain("used in");
  });

  test("reads units, groups and the GST details of the company and ledgers", async () => {
    expect((await client.units(C))[0]).toMatchObject({ name: "Nos", uqc: "NOS-NUMBERS" });
    expect(await client.stockGroups(C)).toHaveLength(1);
    expect(await client.companyTaxInfo(C)).toMatchObject({
      gst: true,
      state: "Karnataka",
      registrationType: "regular",
      integrated: false,
    });
    const facts = await client.ledgerTaxInfo(C, ["CGST", "Consulting Income", "Far Buyer"]);
    expect(facts).toContainEqual({ ledger: "CGST", dutyHead: "cgst" });
    expect(facts).toContainEqual({
      ledger: "Consulting Income",
      taxability: "taxable",
      gstRate: "18",
      cessValuationSet: true,
      hsn: "998311",
    });
    expect(facts.find((f) => f.ledger === "Far Buyer")!.state).toBe("Maharashtra");
  });
});
