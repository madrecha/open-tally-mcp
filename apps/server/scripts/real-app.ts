/**
 * The whole app against a real Tally, through its public doors only: the MCP tools, and the HTTP
 * API for approving, editing and the lists. The app runs on a new temporary data folder, so the
 * user's own data and settings are never touched. Same gate and clean-up as the Tally package's
 * real-invoices.ts. Run from the repository root; from WSL, bundle first:
 *
 *   bun build --target=bun apps/server/scripts/real-app.ts --outfile=.local/real-app.js
 *   OTM_REAL_TALLY=1 WSLENV=OTM_REAL_TALLY bun.exe .local/real-app.js
 *
 * `--clean` only removes. Prints pass or fail, times and request counts. Replies of failed checks
 * go to `.local/real-app-failures.txt`, as they may name things in the company.
 */
import { appendFileSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { Draft, Voucher, VoucherInput } from "@otm/shared";
import { TallyError } from "@otm/tally";

import { gstin, openKit, P, STATE_CODES, UNIT } from "../../../packages/tally/scripts/real-kit.ts";
import { createApp } from "../src/app.ts";
import { newToken } from "../src/auth.ts";
import { createCore } from "../src/core.ts";
import { createMcpRoutes } from "../src/mcp/index.ts";

const kit = await openKit(".local/real-app-state.json");
const { company, check, attempt, hidden } = kit;
const FAILURES = ".local/real-app-failures.txt";

const ITEM = `${P} App Item`;
const OTHER = `${P} App Item B`;
const DATE = "1 Dec 2025";
// Education mode drops a reference date that is not the 1st, 2nd or 31st.
const EARLIER = "1 Nov 2025";
const RUN = Date.now().toString(36).slice(-4);

// --- the app ---------------------------------------------------------------

const dir = mkdtempSync(join(tmpdir(), "otm-real-app-"));
process.env.OTM_DATA_DIR = dir;
const server = Bun.serve({
  hostname: "127.0.0.1",
  port: 0,
  idleTimeout: 0,
  fetch: () => new Response(null, { status: 503 }),
});
const port = () => server.port ?? 0;
const core = createCore({ dataDir: dir, port, tallyTimeoutMs: 45_000 });
core.settings.update({
  tally: { host: "localhost", port: Number(process.env.TALLY_PORT ?? 9000) },
});
const app = createApp({
  core,
  port,
  webFiles: new Map(),
  mcp: createMcpRoutes(core.context),
  control: {
    token: newToken(),
    openPage: () => undefined,
    trayStatus: () => {
      throw new Error("There is no tray here.");
    },
    quit: () => undefined,
  },
});
server.reload({ fetch: app.fetch });
const base = `http://127.0.0.1:${port()}`;

// --- what the app asks Tally -----------------------------------------------

interface Sent {
  kind: string;
  ms: number;
  xml: string;
}
let sent: Sent[] = [];
/** Set when Tally stops answering: a box may be open, so nothing more is sent. */
let stopped = false;

const { transport } = core.tally();
const send = transport.send.bind(transport);
transport.send = async (xml, options) => {
  if (stopped) throw new TallyError("not_running", "Stopped: Tally did not answer.");
  const kind = xml.includes("<TALLYREQUEST>Import</TALLYREQUEST>")
    ? "Import"
    : (/<TYPE>(\w+)<\/TYPE><FETCH>/.exec(xml)?.[1] ?? /<ID>([^<]*)<\/ID>/.exec(xml)?.[1] ?? "?");
  const from = performance.now();
  try {
    return await send(xml, options);
  } catch (failure) {
    if (failure instanceof TallyError && ["timeout", "not_running"].includes(failure.code)) {
      stopped = true;
    }
    throw failure;
  } finally {
    sent.push({ kind, ms: performance.now() - from, xml });
  }
};

interface Timing {
  ms: number;
  sent: Sent[];
}
async function timed<T>(run: () => Promise<T>): Promise<[T, Timing]> {
  sent = [];
  const from = performance.now();
  const out = await run();
  return [out, { ms: performance.now() - from, sent }];
}

// --- the doors -------------------------------------------------------------

const ai = new Client({ name: "real-app", version: "1" });

interface Reply {
  text: string;
  error: boolean;
}
const replies: string[] = [];
async function tool(name: string, args: Record<string, unknown>): Promise<Reply> {
  const result = await ai.callTool({ name, arguments: args });
  const text = result.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  replies.push(text);
  if (stopped) throw new TallyError("timeout", "Tally did not answer.");
  return { text, error: result.isError === true };
}

/** Passes when every part is there; otherwise the text is kept for reading on this PC. */
function has(what: string, text: string, ...parts: string[]): boolean {
  const missing = parts.filter((part) => !text.includes(part));
  if (missing.length > 0) {
    appendFileSync(FAILURES, `--- ${what}: missing ${JSON.stringify(missing)}\n${text}\n`);
    console.log(`      ${what}: missing ${missing.map((m) => hidden(m)).join(" | ")}`);
  }
  return missing.length === 0;
}

let cookie = "";
async function api(method: string, path: string, body?: unknown): Promise<unknown> {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: {
      origin: base,
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  cookie ||= response.headers.get("set-cookie")?.split(";")[0] ?? "";
  const out: unknown = await response.json();
  if (!response.ok) {
    appendFileSync(FAILURES, `--- ${method} ${path}: ${response.status}\n${JSON.stringify(out)}\n`);
    throw new Error(`${method} ${path.split("?")[0]} answered ${response.status}.`);
  }
  return out;
}

const draftOf = async (id: string): Promise<Draft> =>
  ((await api("GET", `/api/drafts/${id}`)) as { draft: Draft }).draft;

const TALLY_TYPES: Record<string, string> = {
  payment: "Payment",
  sales: "Sales",
  purchase: "Purchase",
  credit_note: "Credit Note",
  debit_note: "Debit Note",
};

/** A saved draft, noted for clean-up before anything can post it. */
async function drafted(what: string, name: string, args: Record<string, unknown>) {
  const [reply, timing] = await timed(() => tool(name, args));
  const id = /Draft id: (\S+)/.exec(reply.text)?.[1];
  if (!has(what, reply.text, "DRAFT SAVED") || !id) {
    throw new Error(`${what}: no draft.`);
  }
  const draft = await draftOf(id);
  if (draft.target === "voucher" && draft.operation === "create") {
    const type = TALLY_TYPES[draft.after!.type]!;
    kit.state.requests.push({ requestId: id, type });
    await kit.save();
  }
  return { id, reply: reply.text, draft, timing };
}

async function approve(id: string) {
  const { revision } = await draftOf(id);
  const [out, timing] = await timed(() => api("POST", `/api/drafts/${id}/approve`, { revision }));
  if (stopped) throw new TallyError("timeout", "Tally did not answer.");
  const { draft } = out as { draft: Draft };
  const result = draft.tallyResult;
  if (draft.status !== "posted") {
    appendFileSync(FAILURES, `--- approve: ${draft.status}\n${result?.message}\n`);
  }
  return { draft, timing, message: result?.message ?? "" };
}

const entryOf = (draft: Draft): string =>
  `${(draft.after as Voucher).date}:${draft.tallyResult!.tallyId!.slice(-8)}`;

const inTally = async (draft: Draft) =>
  (await kit.client.getVoucher(company, {
    tallyId: draft.tallyResult!.tallyId!,
    date: (draft.after as Voucher).date,
  }))!;

// --- invoices as the skill shows them --------------------------------------

type Type = "sales" | "purchase" | "credit_note" | "debit_note";
const TYPES: Type[] = ["sales", "purchase", "credit_note", "debit_note"];
const valueSide = (type: Type) => (type === "sales" || type === "debit_note" ? "credit" : "debit");

const taxes = (far: boolean, total: number) =>
  far
    ? [{ ledger: `${P} IGST`, amount: total }]
    : [
        { ledger: `${P} CGST`, amount: total / 2 },
        { ledger: `${P} SGST`, amount: total / 2 },
      ];

const goodsItems = (quantity: number) => [
  { item: ITEM, quantity, rate: 100, amount: quantity * 100 },
  { item: OTHER, quantity: 3, rate: 33.33, amount: 89.99, discount_percent: 10 },
];

/** Rounded to the rupee, which goes the other way from the tax when it takes something off. */
const roundOff = (type: Type) => ({
  ledger: `${P} Round Off`,
  amount: 0.19,
  side: valueSide(type) === "credit" ? "debit" : "credit",
});

/** Voucher types that Tally does not number itself in this company. */
const byHand = new Set<Type>();
let numbered = 0;

function invoice(type: Type, goods: boolean, far: boolean): Record<string, unknown> {
  const sale = type === "sales" || type === "credit_note";
  const party = `${P} ${far ? "Far" : "Local"} ${sale ? "Buyer" : "Seller"}`;
  const ledger = `${P} ${sale ? "Sales" : "Purchase"}${goods ? "" : " Service"}`;
  // 289.99 of goods or 1000 of services, at 18%.
  const tax = taxes(far, goods ? 52.2 : 180);
  const note = type === "credit_note" || type === "debit_note";
  // Each purchase its own, as its bill is named after it.
  const supplier = note ? `${P}-${RUN}` : `${P}-${RUN}-B${++numbered}`;
  const reference = type === "sales" ? {} : { reference: supplier, reference_date: EARLIER };
  return {
    type,
    date: DATE,
    party,
    ledger,
    ...(goods
      ? { items: goodsItems(2), taxes: [...tax, roundOff(type)] }
      : { amount: 1000, taxes: tax }),
    ...reference,
    ...(note ? { bill: `${P}-${RUN}` } : {}),
    // Only where Tally numbers this type by hand does an invoice need one from us.
    ...(byHand.has(type) ? { voucher_number: `${P}${RUN}-${++numbered}` } : {}),
  };
}

// The goods come to 342.19, rounded down to 342.
const TOTALS = { goods: "₹342.00", services: "₹1,180.00" };

// --- the checks ------------------------------------------------------------

const drafting: { label: string; timing: Timing }[] = [];
const approving: { label: string; timing: Timing }[] = [];
/** Posted invoices by label, for the later checks. */
const posted = new Map<string, Draft>();

async function masters(home: string): Promise<void> {
  await attempt("find_master: a party with its GST details", async () => {
    const { text } = await tool("find_master", { query: `${P} Local Buyer` });
    return has("party", text, `${P} Local Buyer`, gstin(home));
  });
  await attempt("find_master: a tax ledger and a sales ledger", async () => {
    const tax = await tool("find_master", { query: `${P} CGST`, kind: "ledger" });
    const sales = await tool("find_master", { query: `${P} Sales Service` });
    return has("tax", tax.text, `${P} CGST`) && has("sales", sales.text, "18");
  });
  for (const [name, hsn] of [
    [ITEM, "847130"],
    [OTHER, "100630"],
  ] as const) {
    await kit.note("STOCKITEM", name);
    await attempt(`save_master: stock item ${name.endsWith("B") ? 2 : 1}`, async () => {
      const { id } = await drafted("stock item", "save_master", {
        action: "create",
        kind: "stock_item",
        name,
        unit: UNIT,
        hsn,
        gst_rate: 18,
      });
      const done = await approve(id);
      const held = await kit.client.getStockItem(company, name);
      return done.draft.status === "posted" && held?.item.gstRate === "18" && held.item.hsn === hsn;
    });
  }
  await attempt("find_master: a stock item", async () => {
    const { text } = await tool("find_master", { query: ITEM, kind: "stock_item" });
    return has("item", text, ITEM, "847130", "18");
  });
  await attempt("the list routes", async () => {
    const q = (path: string, query: string) =>
      api("GET", `/api/${path}?company=${encodeURIComponent(company)}&query=${query}`).then(
        (body) => JSON.stringify(body),
      );
    return (
      has("ledgers", await q("ledgers", `${P}%20Local`), `${P} Local Buyer`) &&
      has("groups", await q("groups", "Sundry"), "Sundry Debtors") &&
      has("items", await q("stock-items", P), ITEM, OTHER, UNIT) &&
      has("stock groups", await q("stock-groups", P), `${P} Group`) &&
      has("units", await q("units", "OTMTEST"), UNIT)
    );
  });
}

/** The new bill that a sale or purchase gets by itself, where its number is known. */
function billsOf(type: Type, args: Record<string, unknown>): string[] {
  const name = type === "sales" ? args.voucher_number : args.reference;
  return (type === "sales" || type === "purchase") && name
    ? [`bill "${name as string}" (new)`]
    : [];
}

async function newBills(): Promise<void> {
  for (const [kind, type, label] of [
    ["receivable", "sales", "sales, services, in-state"],
    ["payable", "purchase", "purchase, services, in-state"],
  ] as const) {
    const draft = posted.get(label);
    const after = draft?.after as Voucher | undefined;
    const name = type === "sales" ? after?.voucherNumber : after?.reference;
    if (!after || !name) continue;
    await attempt(`outstanding: the new bill of a ${type}`, async () => {
      const { text } = await tool("get_outstanding", { kind, party: after.party!.ledger });
      return has(`outstanding ${type}`, text, `bill "${name}"`, "₹1,180.00");
    });
  }
  await attempt("a supplier's number entered again warns", async () => {
    const { reference } = posted.get("purchase, services, in-state")!.after as Voucher;
    const args = { ...invoice("purchase", false, false), reference };
    const { text } = await tool("save_voucher", args);
    return has("bill used", text, `already has a bill "${reference}"`);
  });
}

async function invoices(): Promise<void> {
  for (const type of TYPES) {
    for (const [goods, far] of [
      [true, false],
      [false, false],
      [true, true],
      [false, true],
    ] as const) {
      const label = `${type}, ${goods ? "goods" : "services"}, ${far ? "inter" : "in"}-state`;
      await attempt(`${label}: drafted, approved, shown, certain, logged`, async () => {
        const args = invoice(type, goods, far);
        const made = await drafted(label, "save_voucher", args);
        drafting.push({ label, timing: made.timing });
        const done = await approve(made.id);
        approving.push({ label, timing: done.timing });
        if (done.draft.status !== "posted") return false;
        posted.set(label, done.draft);
        const { text } = await tool("get_voucher", { id: entryOf(done.draft) });
        const log = JSON.stringify(await api("GET", "/api/log?limit=200"));
        return (
          has(
            label,
            text,
            args.party as string,
            ...(far ? [`${P} IGST`] : [`${P} CGST`, `${P} SGST`]),
            ...(goods ? [ITEM, OTHER, "₹200.00", "₹89.99"] : ["₹1,000.00"]),
            `total ${goods ? TOTALS.goods : TOTALS.services}`,
            ...billsOf(type, args),
            `"${args.party as string}": ${goods ? "₹342.00" : "₹1,180.00"}`,
          ) &&
          !text.includes("GST-uncertain") &&
          !done.message.includes("GST-uncertain") &&
          log.includes(made.id)
        );
      });
    }
  }
}

const rupees = (paise: number): string => (paise / 100).toFixed(2);

/** A voucher as the web page sends an edited one back. */
const asInput = ({ lines, items, ...rest }: Voucher): VoucherInput => ({
  ...rest,
  lines: lines.map(({ ledger, side, amountPaise, bills }) => ({
    ledger,
    [side]: rupees(amountPaise),
    ...(bills
      ? { bills: bills.map(({ amountPaise: p, ...bill }) => ({ ...bill, amount: rupees(p) })) }
      : {}),
  })),
  ...(items
    ? { items: items.map(({ amountPaise, ...i }) => ({ ...i, amount: rupees(amountPaise) })) }
    : {}),
});

async function roundedTotal(): Promise<void> {
  const sale = posted.get("sales, goods, in-state");
  if (!sale) return check("no rounded sale to look for", false);
  await attempt(
    "a sale rounded down has the party's amount as total, and is found by it",
    async () => {
      const id = entryOf(sale);
      const shown = await tool("get_voucher", { id });
      const found = await tool("search_vouchers", {
        amount: 342,
        voucher_type: "Sales",
        period: "December 2025",
      });
      return has("rounded total", shown.text, "total ₹342.00") && has("by amount", found.text, id);
    },
  );
}

async function changes(): Promise<void> {
  const sale = posted.get("sales, goods, in-state");
  if (!sale) return check("changes: there is no sale to change", false);
  const id = entryOf(sale);
  await attempt("MCP change: a quantity and the taxes", async () => {
    // 3 x 100 + 89.99 = 389.99, 18% is 70.20.
    const made = await drafted("quantity", "save_voucher", {
      id,
      items: goodsItems(3),
      taxes: [...taxes(false, 70.2), roundOff("sales")],
    });
    const done = await approve(made.id);
    const { text } = await tool("get_voucher", { id });
    return (
      done.draft.status === "posted" &&
      has("quantity", text, `3 "${UNIT}"`, "₹35.10", `"${P} Local Buyer": ₹460.00`) &&
      !text.includes("GST-uncertain")
    );
  });
  await attempt("MCP change: narration only", async () => {
    const narration = `${P} narration & <only>`;
    const made = await drafted("narration", "save_voucher", { id, narration });
    const done = await approve(made.id);
    const now = await inTally(sale);
    return (
      done.draft.status === "posted" &&
      now.narration === narration &&
      now.voucher?.items?.[0]?.quantity === "3" &&
      now.totalPaise === 460_00
    );
  });
  await attempt("page edit (PUT): the GSTIN cleared", async () => {
    const made = await drafted("edit", "save_voucher", { id, narration: `${P} edited` });
    const after = made.draft.after as Voucher;
    const had = !!after.party?.gstin;
    const party = { ...after.party! };
    delete party.gstin;
    await api("PUT", `/api/drafts/${made.id}`, {
      target: "voucher",
      revision: made.draft.revision,
      after: { ...asInput(after), party },
    });
    const done = await approve(made.id);
    const now = await inTally(sale);
    return had && done.draft.status === "posted" && !!now.voucher && !now.voucher.party?.gstin;
  });
  await attempt("delete_entry: drafted, approved, gone", async () => {
    const made = await drafted("delete", "delete_entry", { id });
    const done = await approve(made.id);
    const { text, error } = await tool("get_voucher", { id });
    return done.draft.status === "posted" && error && has("deleted", text, "There is no entry");
  });
}

async function refusals(): Promise<void> {
  await attempt("a wrong item amount is refused with the expected figure", async () => {
    const args = invoice("sales", true, false);
    args.items = [{ item: ITEM, quantity: 2, rate: 100, amount: 250 }];
    const { text, error } = await tool("save_voucher", args);
    return error && has("amount", text, "₹200.00");
  });
  // Not the bill name of the notes: Tally would add the sale to that bill.
  const number = `${P}-${RUN}W`;
  await attempt("wrong tax warns, posts, and is said to be GST-uncertain", async () => {
    const args = invoice("sales", false, true);
    args.taxes = taxes(true, 280);
    args.voucher_number = number;
    const made = await drafted("wrong tax", "save_voucher", args);
    const done = await approve(made.id);
    const after = await tool("get_draft", { id: made.id });
    const { text } = await tool("get_voucher", { id: entryOf(done.draft) });
    return (
      has("draft warning", made.reply, "₹180.00", "GST-uncertain") &&
      done.draft.status === "posted" &&
      has("posted message", done.message, "GST-uncertain") &&
      has("get_draft", after.text, "POSTED", "GST-uncertain") &&
      has("get_voucher", text, "GST-uncertain")
    );
  });
  if (byHand.has("sales")) {
    await attempt("a sale without a number warns where Tally numbers by hand", async () => {
      const args = invoice("sales", false, false);
      delete args.voucher_number;
      const { text } = await tool("save_voucher", args);
      return has("no number", text, "Add the invoice number");
    });
  }
  await attempt("a number already used warns", async () => {
    const args = { ...invoice("sales", false, false), voucher_number: number };
    const { text } = await tool("save_voucher", args);
    return has("duplicate number", text, "already used");
  });
  await attempt("a number over 16 characters warns", async () => {
    const args = { ...invoice("sales", false, false), voucher_number: `${P}-LONG-NUMBER-1` };
    const { text } = await tool("save_voucher", args);
    return has("long number", text, "more than 16 characters");
  });
  await attempt("an unknown unit is refused", async () => {
    const args = invoice("sales", true, false);
    args.items = [{ item: ITEM, quantity: 2, rate: 100, amount: 200, unit: "OTMTESTBox" }];
    const { text, error } = await tool("save_voucher", args);
    return error && has("unit", text, "OTMTESTBox");
  });
}

async function alteredInTally(): Promise<void> {
  const sale = posted.get("sales, goods, inter-state");
  if (!sale) return check("no sale to alter in Tally", false);
  await attempt("altered in Tally before approval: not overwritten", async () => {
    const made = await drafted("conflict", "save_voucher", {
      id: entryOf(sale),
      narration: `${P} from the app`,
    });
    const now = await inTally(sale);
    const direct = `${P} typed in Tally`;
    await kit.client.alterVoucher(
      company,
      now.tallyId,
      { ...now.voucher!, narration: direct },
      { date: now.date },
    );
    const done = await approve(made.id);
    return (
      done.draft.status === "failed" &&
      has("conflict", done.message, "changed in Tally") &&
      (await inTally(sale)).narration === direct
    );
  });
}

async function privacy(home: string, other: string): Promise<void> {
  await attempt("with private details hidden, no GSTIN, state or place of supply", async () => {
    await api("PUT", "/api/settings", { hideSensitive: true });
    const before = replies.length;
    const sale = posted.get("sales, services, inter-state");
    await tool("find_master", { query: `${P} Far Buyer` });
    await tool("find_master", { query: `${P} Local Seller`, kind: "ledger" });
    await tool("find_master", { group: "Sundry Debtors", query: `${P}` });
    if (sale) {
      await tool("get_voucher", { id: entryOf(sale) });
      await tool("search_vouchers", { ledger: `${P} Far Buyer`, period: "December 2025" });
      await tool("get_draft", { id: sale.id });
    }
    const wrong = invoice("sales", false, true);
    wrong.taxes = taxes(false, 180);
    const made = await drafted("hidden", "save_voucher", wrong);
    await tool("get_draft", { id: made.id });
    await api("PUT", "/api/settings", { hideSensitive: false });
    const shown = replies.slice(before).join("\n").replaceAll(company, "<company>");
    const secrets = [gstin(home), gstin(other), home, other];
    const leaked = secrets.filter((secret) => shown.includes(secret));
    if (leaked.length > 0) appendFileSync(FAILURES, `--- leaked\n${shown}\n`);
    return !!sale && leaked.length === 0 && has("hidden", made.reply, "place of supply");
  });
}

// --- times -----------------------------------------------------------------

const middle = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1] ?? 0;
const seconds = (ms: number) => `${(ms / 1000).toFixed(2)}s`;

function breakdown({ ms, sent: list }: Timing): string {
  const kinds = new Map<string, { count: number; ms: number }>();
  for (const request of list) {
    const entry = kinds.get(request.kind) ?? { count: 0, ms: 0 };
    entry.count++;
    entry.ms += request.ms;
    kinds.set(request.kind, entry);
  }
  const repeats = list.length - new Set(list.map((r) => r.xml)).size;
  const parts = [...kinds].map(([kind, e]) => `${kind} ${e.count} (${seconds(e.ms)})`);
  return `${seconds(ms)}, ${list.length} requests (${repeats} repeats): ${parts.join(", ")}`;
}

function times(): void {
  for (const [what, all] of [
    ["drafting", drafting],
    ["approving", approving],
  ] as const) {
    const ms = all.map((a) => a.timing.ms);
    const counts = all.map((a) => a.timing.sent.length);
    console.log(
      `      ${what}: ${all.length} invoices, median ${seconds(middle(ms))}, longest ` +
        `${seconds(Math.max(...ms))}; requests ${Math.min(...counts)} to ${Math.max(...counts)}`,
    );
    for (const label of ["sales, goods, in-state", "purchase, services, inter-state"]) {
      const one = all.find((a) => a.label === label);
      if (one) console.log(`      ${what}, ${label}: ${breakdown(one.timing)}`);
    }
  }
}

// ---------------------------------------------------------------------------

async function run(): Promise<void> {
  const about = await kit.client.companyTaxInfo(company);
  check("GST and inventory are on", about.gst && about.inventory);
  if (!STATE_CODES[about.state]) throw new Error("The script does not know the company's state.");
  const home = about.state;
  const other = home === "Karnataka" ? "Maharashtra" : "Karnataka";
  await kit.setUp(home, other);
  await api("POST", "/api/session", { code: core.auth.createCode() });
  await ai.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${core.auth.mcpToken}` } },
    }),
  );
  await masters(home);
  const types = await kit.client.voucherTypes(company);
  for (const type of ["sales", "credit_note"] as const) {
    const name = TALLY_TYPES[type];
    if (types.find((t) => t.name === name)?.automaticNumbering === false) byHand.add(type);
  }
  console.log(`      invoice numbers typed by hand: ${[...byHand].join(", ") || "none"}`);
  await invoices();
  await newBills();
  await roundedTotal();
  await changes();
  await refusals();
  await alteredInTally();
  await privacy(home, other);
  times();
}

const began = performance.now();
writeFileSync(FAILURES, "");
try {
  await kit.clean();
  if (!process.argv.includes("--clean")) {
    try {
      await run();
    } finally {
      // After a timeout Tally may be showing a box: nothing more is sent to it.
      if (!stopped) await kit.clean();
    }
  }
} catch (failure) {
  check(hidden(failure), false);
}
await ai.close().catch(() => undefined);
await server.stop(true);
await core.close();
rmSync(dir, { recursive: true, force: true });
console.log(`      the whole run took ${seconds(performance.now() - began)}`);
const failed = kit.failures();
console.log(failed === 0 ? "All checks passed." : `${failed} checks failed.`);
process.exit(failed === 0 ? 0 : 1);
