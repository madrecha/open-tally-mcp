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

import type { VoucherWriteResult } from "../src/index.ts";
import { all, DAY, GROUP, openKit, P, STATE_CODES, UNIT } from "./real-kit.ts";

const { company, client, state, save, note, check, hidden, attempt, clean, setUp, failures } =
  await openKit(".local/real-invoices-state.json");
const ITEM = `${P} Item "A" & <1>`;
const OTHER = `${P} Item B`;
const NEXT_DAY = "2025-12-02";
const RUN = Date.now().toString(36);
const ODD = `& <tag> "quoted"; 'single'`;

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
const failed = failures();
console.log(failed === 0 ? "All checks passed." : `${failed} checks failed.`);
process.exit(failed === 0 ? 0 : 1);
