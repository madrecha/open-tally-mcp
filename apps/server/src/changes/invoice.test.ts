/** GST invoices and stock items through the MCP tools, the change service and the fake Tally. */
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { VoucherInputSchema, type Draft, type VoucherInput } from "@otm/shared";
import { TallyClient } from "@otm/tally";
import { fakeGstDetails } from "@otm/tally/fake";
import { Hono } from "hono";

import { createMcpRoutes } from "../mcp/index.ts";
import { harness, imports, type Harness } from "../testing.ts";

const TODAY = "2027-01-01";

let h: Harness;
let server: ReturnType<typeof Bun.serve>;
let client: Client;

beforeEach(async () => {
  h = harness();
  h.fake.addGstDemo();
  // TallyPrime's usual numbering, so that an invoice needs no number here.
  h.fake.numbering.Sales = h.fake.numbering["Credit Note"] = "Automatic (Manual Override)";
  const app = new Hono().route("/mcp", createMcpRoutes(h.core.context, { today: () => TODAY }));
  server = Bun.serve({ hostname: "127.0.0.1", port: 0, fetch: app.fetch });
  client = new Client({ name: "test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${server.port}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${h.core.auth.mcpToken}` } },
    }),
  );
});

afterEach(async () => {
  await client.close();
  await server.stop(true);
  await h.stop();
});

async function call(name: string, args: Record<string, unknown> = {}) {
  const result = await client.callTool({ name, arguments: args });
  const text = result.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  return { text, error: result.isError === true };
}
async function ok(name: string, args: Record<string, unknown> = {}): Promise<string> {
  const result = await call(name, args);
  expect(result.text).not.toContain("Something went wrong");
  expect(result).toMatchObject({ error: false });
  return result.text;
}
async function fails(name: string, args: Record<string, unknown> = {}): Promise<string> {
  const result = await call(name, args);
  expect(result.error).toBe(true);
  return result.text;
}

const direct = (): void => void h.core.settings.update({ mode: "direct" });
const drafts = (): Draft[] => h.core.drafts.list({ limit: 50, offset: 0 }).drafts;
const newest = (): Draft => drafts()[0]!;
const logged = () => h.core.log.list({ limit: 50, offset: 0 }).entries;

const widget = (change: Record<string, unknown> = {}) => ({
  item: "Widget",
  quantity: 2,
  rate: 100,
  amount: 200,
  ...change,
});
const halves = (each: number) => [
  { ledger: "CGST", amount: each },
  { ledger: "SGST", amount: each },
];
const sale = (change: Record<string, unknown> = {}) => ({
  type: "sales",
  date: "1 Apr 2026",
  party: "Local Buyer",
  ledger: "Sales",
  items: [widget()],
  taxes: halves(18),
  ...change,
});

/** The stored form, as the web page sends an edit. */
const pageSale = (change: Partial<VoucherInput> = {}) =>
  VoucherInputSchema.parse({
    type: "sales",
    date: "2026-04-01",
    party: { ledger: "Local Buyer" },
    lines: [
      { ledger: "Local Buyer", debit: "236" },
      { ledger: "CGST", credit: "18" },
      { ledger: "SGST", credit: "18" },
    ],
    items: [
      {
        item: "Widget",
        unit: "Nos",
        ledger: "Sales",
        side: "credit",
        quantity: "2",
        rate: "100",
        amount: "200",
      },
    ],
    ...change,
  });

describe("invoices", () => {
  test("the sides, the total and the party details are worked out, and it posts", async () => {
    const saved = await ok("save_voucher", sale({ voucher_number: "S-1" }));
    expect(saved).toContain("DRAFT SAVED");
    expect(saved).not.toContain("Warnings:");
    const draft = newest();
    if (draft.target !== "voucher") throw new Error("Not a voucher.");
    expect(draft.after?.lines[0]).toMatchObject({
      ledger: "Local Buyer",
      side: "debit",
      amountPaise: 236_00,
    });
    expect(draft.after?.party).toMatchObject({
      state: "Karnataka",
      gstin: "29AAAPA1111A1Z1",
      placeOfSupply: "Karnataka",
    });
    const posted = await h.core.changes.approve(draft.id, draft.revision);
    expect(posted.tallyResult).toMatchObject({ ok: true, message: "Posted to Tally." });
    expect(h.fake.vouchers).toHaveLength(1);
    expect(logged()).toMatchObject([{ outcome: "posted", savedDifferently: false }]);
  });

  test("an amount that does not match is refused with the expected one", async () => {
    const text = await fails("save_voucher", sale({ items: [widget({ amount: 250 })] }));
    expect(text).toContain("comes to ₹200.00, but the amount given is ₹250.00");
    expect(drafts()).toHaveLength(0);
  });

  test("a GST difference warns but the draft is saved", async () => {
    const text = await ok("save_voucher", sale({ taxes: halves(5) }));
    expect(text).toContain("DRAFT SAVED");
    expect(text).toContain("The GST entered is ₹10.00, but the rates in Tally give ₹36.00.");
    const other = await ok("save_voucher", sale({ taxes: [{ ledger: "IGST", amount: 36 }] }));
    expect(other).toContain("takes CGST and SGST, not IGST");
  });

  test("an unknown unit, item, item ledger or a wrong total is refused", async () => {
    expect(await fails("save_voucher", sale({ items: [widget({ unit: "Box" })] }))).toContain(
      'There is no unit "Box"',
    );
    expect(await fails("save_voucher", sale({ items: [widget({ item: "Sprocket" })] }))).toContain(
      'There is no stock item "Sprocket"',
    );
    expect(await fails("save_voucher", sale({ items: [widget({ unit: "Kg" })] }))).toContain(
      "is kept in",
    );
    expect(await fails("save_voucher", sale({ ledger: "Salez" }))).toContain(
      'There is no ledger "Salez"',
    );
    expect(await fails("save_voucher", sale({ total: 200 }))).toContain("come to ₹236.00");
    expect(
      await fails("save_voucher", sale({ items: [widget({ quantity: undefined })] })),
    ).toContain('needs "item", "quantity"');
    expect(drafts()).toHaveLength(0);
  });

  test("a web edit cannot slip an unknown item ledger past the checks", async () => {
    await ok("save_voucher", sale());
    const draft = newest();
    const bad = pageSale();
    bad.items![0]!.ledger = "No Such Sales";
    await expect(
      h.core.changes.edit(draft.id, { target: "voucher", revision: 1, after: bad }),
    ).rejects.toMatchObject({
      status: 422,
      message: expect.stringContaining('No ledger "No Such Sales"'),
    });
  });

  test("a locked period applies to an invoice as to any entry", async () => {
    const text = await fails("save_voucher", sale({ date: "1 Apr 2020" }));
    expect(text).toContain("books of this company start on");
  });

  test("the page cannot silently empty a party detail", async () => {
    await ok("save_voucher", sale());
    await expect(
      h.core.changes.edit(newest().id, { target: "voucher", revision: 1, after: pageSale() }),
    ).rejects.toMatchObject({ status: 422 });
  });

  test("private details stay hidden in drafts and reads", async () => {
    h.core.settings.update({ hideSensitive: true });
    const saved = await ok("save_voucher", sale());
    const read = await ok("get_draft", { id: newest().id });
    const found = await ok("find_master", { query: "Local Buyer" });
    for (const text of [saved, read]) {
      expect(text).toContain("party GSTIN: [hidden]");
      expect(text).toContain("within the company's state");
    }
    for (const text of [saved, read, found]) expect(text).not.toContain("29AAAPA1111A1Z1");
    expect(found).toContain("in the same state as the company: yes");
    direct();
    await ok("save_voucher", sale({ date: "2 Apr 2026" }));
    const search = await ok("search_vouchers", { ledger: "Local Buyer" });
    const id = /id (2026-04-02:\w{8})/.exec(search)![1]!;
    const entry = await ok("get_voucher", { id });
    expect(entry).toContain("party GSTIN: [hidden]");
    expect(entry).not.toContain("29AAAPA1111A1Z1");
  });

  test("a sale without stock, a purchase and a credit note against a bill", async () => {
    direct();
    await ok("save_voucher", {
      type: "sales",
      date: "1 Apr 2026",
      party: "Far Buyer",
      ledger: "Consulting Income",
      amount: 1000,
      taxes: [{ ledger: "IGST", amount: 180 }],
    });
    const purchase = await ok("save_voucher", {
      type: "purchase",
      date: "1 Apr 2026",
      party: "Local Seller",
      ledger: "Purchase",
      reference: "SP-1",
      reference_date: "31 Mar 2026",
      items: [widget()],
      taxes: halves(18),
    });
    expect(purchase).toContain("POSTED");
    const note = await ok("save_voucher", {
      type: "credit_note",
      date: "2 Apr 2026",
      party: "Local Buyer",
      ledger: "Sales",
      reference: "S-1",
      bill: "S-1",
      items: [widget()],
      taxes: halves(18),
    });
    expect(note).toContain('bill "S-1" (against)');
    expect(h.fake.vouchers).toHaveLength(3);
  });

  test("changing an invoice, then undoing it by deleting", async () => {
    direct();
    await ok("save_voucher", sale());
    const search = await ok("search_vouchers", { ledger: "Local Buyer" });
    const id = /id (2026-04-01:\w{8})/.exec(search)![1]!;
    const changed = await ok("save_voucher", {
      id,
      items: [widget({ quantity: 3, amount: 300 })],
      taxes: halves(27),
    });
    expect(changed).toContain("CHANGED in Tally");
    expect(changed).toContain("354.00");
    const removed = await ok("delete_entry", { id });
    expect(removed).toContain("DELETED");
    expect(h.fake.vouchers).toHaveLength(0);
    expect(
      logged()
        .map((e) => e.operation)
        .toSorted(),
    ).toEqual(["alter", "create", "delete"]);
    expect(logged().find((e) => e.operation === "delete")?.before).toMatchObject({
      type: "sales",
    });
  });

  test("an invoice changed in Tally since the draft is not posted over", async () => {
    direct();
    await ok("save_voucher", sale());
    const search = await ok("search_vouchers", { ledger: "Local Buyer" });
    const id = /id (2026-04-01:\w{8})/.exec(search)![1]!;
    h.core.settings.update({ mode: "approval" });
    await ok("save_voucher", { id, narration: "New note" });
    const draft = newest();
    h.fake.touch(h.fake.vouchers[0]!);
    const sent = imports(h.fake);
    const done = await h.core.changes.approve(draft.id, draft.revision);
    expect(done.status).toBe("failed");
    expect(done.tallyResult?.message).toContain("changed in Tally");
    expect(imports(h.fake)).toBe(sent);
  });

  test("where Tally numbers by hand, a sale without a number warns, and is then uncertain", async () => {
    h.fake.numbering.Sales = "Manual";
    const saved = await ok("save_voucher", sale());
    expect(saved).toContain("Add the invoice number (voucher_number)");
    const draft = newest();
    const done = await h.core.changes.approve(draft.id, draft.revision);
    expect(done.tallyResult?.message).toContain("GST-uncertain");
    expect(await ok("save_voucher", sale({ voucher_number: "S-2" }))).not.toContain(
      "does not number",
    );
    // Purchases have the supplier's number, so ours may be empty.
    const bought = sale({ type: "purchase", party: "Local Seller", ledger: "Purchase" });
    expect(await ok("save_voucher", bought)).not.toContain("does not number");
  });

  test("approving searches Tally for repeats once, not again just before posting", async () => {
    await ok("save_voucher", sale({ voucher_number: "S-1" }));
    const draft = newest();
    const searches = spyOn(TallyClient.prototype, "searchVouchers");
    const done = await h.core.changes.approve(draft.id, draft.revision);
    // One for the same entry and one for the same number.
    expect(searches).toHaveBeenCalledTimes(2);
    searches.mockRestore();
    expect(done.status).toBe("posted");
  });

  test("an entry Tally marks GST-uncertain is not shown as simply saved", async () => {
    direct();
    await ok("save_voucher", sale({ voucher_number: "S-9" }));
    expect(newest().tallyResult).toMatchObject({ ok: true });
    // Tally marks a number used twice.
    await ok(
      "save_voucher",
      sale({
        voucher_number: "S-9",
        items: [widget({ quantity: 3, amount: 300 })],
        taxes: halves(27),
      }),
    );
    const posted = drafts().find((d) => d.tallyResult?.ok === false)!;
    expect(posted.status).toBe("posted");
    expect(posted.tallyResult?.message).toContain("GST-uncertain");
  });

  test("a voucher number already used is warned about", async () => {
    direct();
    await ok("save_voucher", sale({ voucher_number: "S-9" }));
    h.core.settings.update({ mode: "approval" });
    const text = await ok("save_voucher", sale({ date: "2 Apr 2026", voucher_number: "S-9" }));
    expect(text).toContain('The voucher number "S-9" is already used');
  });
});

describe("what the Tally client refuses is said when the draft is made", () => {
  const ledger = (name: string) => h.fake.ledgers.find((l) => l.name === name)!;

  test("a party in a special economic zone", async () => {
    ledger("Local Buyer").fields.ISSEZPARTY = "<ISSEZPARTY>Yes</ISSEZPARTY>";
    expect(await fails("save_voucher", sale())).toContain("special economic zone");
    expect(drafts()).toHaveLength(0);
  });

  test("a ledger under reverse charge", async () => {
    ledger("Consulting Income").fields["GSTDETAILS.LIST"] = fakeGstDetails(18).replace(
      "<SRCOFGSTDETAILS>",
      "<ISREVERSECHARGEAPPLICABLE>Yes</ISREVERSECHARGEAPPLICABLE><SRCOFGSTDETAILS>",
    );
    const text = await fails("save_voucher", {
      type: "sales",
      date: "1 Apr 2026",
      party: "Local Buyer",
      ledger: "Consulting Income",
      amount: 100,
    });
    expect(text).toContain("under reverse charge");
    expect(drafts()).toHaveLength(0);
  });
});

const entryIdOf = async (date = "2026-04-01"): Promise<string> => {
  const search = await ok("search_vouchers", { ledger: "Local Buyer" });
  return new RegExp(`id (${date}:\\w{8})`).exec(search)![1]!;
};

test("the page can clear a party's GSTIN on an alter, which an AI's change keeps", async () => {
  direct();
  await ok("save_voucher", sale());
  h.core.settings.update({ mode: "approval" });
  const id = await entryIdOf();
  await ok("save_voucher", { id, narration: "Checked" });
  const draft = newest();
  if (draft.target !== "voucher") throw new Error("Not a voucher.");
  expect(draft.after?.party?.gstin).toBe("29AAAPA1111A1Z1");
  const { gstin: _, ...party } = draft.after!.party!;
  const edited = await h.core.changes.edit(draft.id, {
    target: "voucher",
    revision: 1,
    after: { ...draft.after!, party },
  });
  const done = await h.core.changes.approve(edited.id, edited.revision);
  expect(done.tallyResult).toMatchObject({ ok: true });
  expect(await ok("get_voucher", { id })).not.toContain("GSTIN");
});

describe("the new bill of a sale or purchase", () => {
  const billsOf = (draft: Draft) =>
    draft.target === "voucher" ? draft.after?.lines.flatMap((l) => l.bills ?? []) : undefined;
  const bill = (name: string) => [{ type: "new" as const, name, amountPaise: 236_00 }];
  const bought = (change = {}) =>
    sale({ type: "purchase", party: "Local Seller", ledger: "Purchase", ...change });

  test("is named after the invoice number, shown before approval and posted", async () => {
    const text = await ok("save_voucher", sale({ voucher_number: "S-1" }));
    expect(text).toContain('bill "S-1" (new): ₹236.00');
    expect(text).not.toContain("On Account");
    const done = await h.core.changes.approve(newest().id, newest().revision);
    expect(done.tallyResult).toMatchObject({ ok: true });
    expect(await ok("get_outstanding", { kind: "receivable" })).toContain('bill "S-1"');
  });

  test("is named after the supplier's number on a purchase, not ours", async () => {
    await ok("save_voucher", bought({ reference: "SP-1", voucher_number: "P-9" }));
    expect(billsOf(newest())).toEqual(bill("SP-1"));
    expect(await ok("save_voucher", bought({ voucher_number: "P-10" }))).toContain(
      'On Account for "Local Seller", as no supplier\'s invoice number',
    );
  });

  test("without a number it is On Account with a warning, until the page adds one", async () => {
    expect(await ok("save_voucher", sale())).toContain('On Account for "Local Buyer"');
    const draft = newest();
    if (draft.target !== "voucher") throw new Error("Not a voucher.");
    expect(billsOf(draft)).toEqual([]);
    const edit = (revision: number, after: NonNullable<typeof draft.after>) =>
      h.core.changes.edit(draft.id, { target: "voucher", revision, after });
    const added = await edit(1, { ...draft.after!, voucherNumber: "S-1" });
    expect(billsOf(added)).toEqual(bill("S-1"));
    expect(added.validationMessages.map((m) => m.message).join()).not.toContain("On Account");
    if (added.target !== "voucher") throw new Error("Not a voucher.");
    // The form sends the old bill back with the corrected number.
    const corrected = await edit(2, { ...added.after!, voucherNumber: "S-2" });
    expect(billsOf(corrected)).toEqual(bill("S-2"));
  });

  test("warns when the party already has a bill of that name, also if it came after the draft", async () => {
    await ok("save_voucher", bought({ reference: "SP-1" }));
    const first = newest();
    const other = { reference: "SP-1", date: "2 Apr 2026" };
    expect(await ok("save_voucher", bought(other))).not.toContain("already has a bill");
    const second = drafts().find((d) => d.id !== first.id)!;
    await h.core.changes.approve(first.id, first.revision);
    await expect(h.core.changes.approve(second.id, second.revision)).rejects.toMatchObject({
      status: 409,
      details: [expect.stringContaining('"Local Seller" already has a bill "SP-1"')],
    });
    // Another supplier may use the same number.
    expect(await ok("save_voucher", bought({ ...other, party: "Far Seller" }))).not.toContain(
      "already has a bill",
    );
    // Once read, it is the user's decision.
    const again = h.core.changes.getDraft(second.id)!;
    expect((await h.core.changes.approve(again.id, again.revision)).status).toBe("posted");
  });

  test("gives way to the bill or On Account that was asked for", async () => {
    await ok("save_voucher", sale({ voucher_number: "S-1", bill: "B-7" }));
    expect(billsOf(newest())).toEqual(bill("B-7"));
    const draft = newest();
    if (draft.target !== "voucher") throw new Error("Not a voucher.");
    const edited = await h.core.changes.edit(draft.id, {
      target: "voucher",
      revision: 1,
      after: { ...draft.after!, voucherNumber: "S-2" },
    });
    expect(billsOf(edited)).toEqual(bill("B-7"));
    await ok(
      "save_voucher",
      sale({ date: "2 Apr 2026", voucher_number: "S-3", bill_type: "on_account" }),
    );
    expect(drafts().flatMap((d) => billsOf(d) ?? [])).toContainEqual({
      type: "on_account",
      amountPaise: 236_00,
    });
  });

  test("is not added for a party or company not kept bill by bill, nor to a note or a change", async () => {
    direct();
    const plain = h.fake.ledgers.find((l) => l.name === "Local Buyer")!;
    const flag = plain.fields.ISBILLWISEON!;
    plain.fields.ISBILLWISEON = "<ISBILLWISEON>No</ISBILLWISEON>";
    await ok("save_voucher", sale({ voucher_number: "S-1" }));
    expect(billsOf(newest())).toEqual([]);
    plain.fields.ISBILLWISEON = flag;
    await ok("save_voucher", { id: await entryIdOf(), narration: "Again" });
    await ok("save_voucher", sale({ type: "credit_note", voucher_number: "C-1" }));
    h.fake.gst.billWise = false;
    await ok("save_voucher", sale({ date: "2 Apr 2026", voucher_number: "S-2" }));
    expect(drafts()).toHaveLength(4);
    expect(drafts().flatMap((d) => billsOf(d) ?? [])).toEqual([]);
  });
});

test("an invoice changed through lines keeps its bill references", async () => {
  direct();
  await ok("save_voucher", sale({ bill: "S-1" }));
  const id = await entryIdOf();
  const changed = await ok("save_voucher", {
    id,
    narration: "Again",
    lines: [
      { ledger: "Local Buyer", debit: 236 },
      { ledger: "CGST", credit: 18 },
      { ledger: "SGST", credit: 18 },
    ],
  });
  expect(changed).toContain('bill "S-1" (new)');
});

test("a number search that stops early is said, and the draft is still saved", async () => {
  const real = TallyClient.prototype.searchVouchers;
  const search = spyOn(TallyClient.prototype, "searchVouchers").mockImplementation(async function (
    this: TallyClient,
    company,
    query,
    options,
  ) {
    const found = await real.call(this, company, query, options);
    return query.text === undefined
      ? found
      : { ...found, complete: false, stoppedBy: "deadline" as const };
  });
  try {
    const text = await ok("save_voucher", sale({ voucher_number: "S-1" }));
    expect(text).toContain("DRAFT SAVED");
    expect(text).toContain("could not be fully checked");
    const done = await h.core.changes.approve(newest().id, newest().revision);
    expect(done.status).toBe("posted");
  } finally {
    search.mockRestore();
  }
});

describe("stock items", () => {
  const create = {
    action: "create",
    kind: "stock_item",
    name: "Sprocket",
    group: "Electronics",
    unit: "Nos",
    hsn: "847130",
    gst_rate: 18,
  };

  test("create, read, change and delete, each checked and logged", async () => {
    direct();
    expect(await ok("save_master", create)).toContain("ADDED to Tally");
    const found = await ok("find_master", { query: "Sprocket", kind: "stock_item" });
    expect(found).toContain("GST rate: 18%");
    expect(found).toContain("HSN/SAC: 847130");
    expect(
      await ok("save_master", {
        action: "change",
        kind: "stock_item",
        name: "Sprocket",
        gst_rate: 5,
      }),
    ).toContain("CHANGED in Tally");
    expect(await ok("find_master", { query: "Sprocket" })).toContain("GST rate: 5%");
    expect(await ok("delete_entry", { kind: "stock_item", name: "Sprocket" })).toContain("DELETED");
    expect(logged()).toHaveLength(3);
    expect(logged().every((e) => e.target === "stock_item" && e.outcome === "posted")).toBe(true);
  });

  test("an unknown unit or group, or a second item of the name, is refused", async () => {
    expect(await fails("save_master", { ...create, unit: "Box" })).toContain('no unit "Box"');
    expect(await fails("save_master", { ...create, group: "Nothing" })).toContain(
      'no stock group "Nothing"',
    );
    expect(await fails("save_master", { ...create, name: "widget" })).toContain("already exists");
    expect(drafts()).toHaveLength(0);
  });

  test("the own-entries setting covers stock items, and its own may be changed", async () => {
    direct();
    h.core.settings.update({ editScope: "own" });
    const change = { action: "change", kind: "stock_item", gst_rate: 5 };
    expect(await fails("save_master", { ...change, name: "Widget" })).toContain(
      "only entries made by this app",
    );
    await ok("save_master", create);
    expect(await ok("save_master", { ...change, name: "Sprocket" })).toContain("CHANGED");
  });

  test("the page cannot silently empty a detail Tally holds", async () => {
    await ok("save_master", {
      action: "change",
      kind: "stock_item",
      name: "Widget",
      gst_rate: 5,
    });
    const draft = newest();
    await expect(
      h.core.changes.edit(draft.id, {
        target: "stock_item",
        revision: 1,
        after: { name: "Widget", unit: "Nos", taxability: "taxable", gstRate: "5" },
      }),
    ).rejects.toMatchObject({ status: 422 });
  });

  test("changed in Tally since the draft: nothing is sent", async () => {
    await ok("save_master", {
      action: "change",
      kind: "stock_item",
      name: "Widget",
      gst_rate: 5,
    });
    const draft = newest();
    h.fake.stockItems.find((i) => i.name === "Widget")!.alterId += 1000;
    const done = await h.core.changes.approve(draft.id, draft.revision);
    expect(done.status).toBe("failed");
    expect(imports(h.fake)).toBe(0);
  });
});
