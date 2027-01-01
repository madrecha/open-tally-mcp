import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { Draft, Ledger, Voucher } from "@otm/shared";
import { TallyClient, TallyError } from "@otm/tally";

import { harness, imports, voucher, type Harness } from "../testing.ts";
import { ChangeError } from "./service.ts";
import type { ChangeOutcome, ChangeRequest } from "./types.ts";

let h: Harness;
beforeEach(() => {
  h = harness();
});
afterEach(async () => {
  await h.stop();
});

const origin = { client: "Test app" };

const create = (change = {}): ChangeRequest => ({
  target: "voucher",
  operation: "create",
  company: h.company,
  after: voucher(change),
});

const submit = (request: ChangeRequest): Promise<ChangeOutcome> =>
  h.core.changes.submit(request, origin);

function draftOf(outcome: ChangeOutcome): Draft {
  if (outcome.status === "refused") throw new Error(outcome.messages.map((m) => m.message).join());
  return outcome.draft;
}

const pending = async (request: ChangeRequest = create()): Promise<Draft> =>
  draftOf(await submit(request));

const direct = (): void => void h.core.settings.update({ mode: "direct" });
const logged = () => h.core.log.list({ limit: 50, offset: 0 }).entries;
const approve = (draft: Draft) => h.core.changes.approve(draft.id, draft.revision);

const pairOf = (amount: number) => [
  { ledger: "Rent", debit: amount },
  { ledger: "Cash", credit: amount },
];

/** An entry made by hand in Tally. */
const handmade = () =>
  h.fake.addVoucher({
    date: "2026-04-02",
    type: "Payment",
    lines: [
      { ledger: "Rent", amount: -700_00 },
      { ledger: "Cash", amount: 700_00 },
    ],
  });

describe("drafts and approval", () => {
  test("nothing reaches Tally until approved, then it is posted, read back and logged", async () => {
    const outcome = await submit(create());
    expect(outcome.status).toBe("draft");
    if (outcome.status !== "draft") return;
    expect(outcome.url).toBe(`http://127.0.0.1:47800/approvals?draft=${outcome.draft.id}`);
    expect(imports(h.fake)).toBe(0);

    const posted = await approve(outcome.draft);
    expect(posted.status).toBe("posted");
    expect(posted.tallyResult?.tallyId).toBeDefined();
    expect(h.fake.vouchers).toHaveLength(1);
    expect(h.fake.vouchers[0]?.remoteId).toBe(`otm-${outcome.draft.id}`);
    expect(logged()).toMatchObject([
      { outcome: "posted", approvedBy: "User in the web page", mode: "approval" },
    ]);
  });

  test("while an update is starting, nothing new is sent, and what was accepted still is", async () => {
    const draft = await pending();
    const second = await pending(create({ narration: "Second", date: "2026-04-03" }));
    const accepted = approve(draft);
    const release = h.core.changes.hold();
    await expect(approve(second)).rejects.toMatchObject({ status: 503 });
    expect((await submit(create())).status).toBe("refused");
    await h.core.changes.idle();
    expect((await accepted).status).toBe("posted");
    expect(imports(h.fake)).toBe(1);
    release();
    expect((await approve(second)).status).toBe("posted");
  });

  test("a double click, two tabs, or many approvals post once", async () => {
    const draft = await pending();
    const results = await Promise.allSettled([approve(draft), approve(draft), approve(draft)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(h.fake.vouchers).toHaveLength(1);
    expect(imports(h.fake)).toBe(1);
  });

  test("approve and reject at once never both happen", async () => {
    const first = await pending();
    const approved = approve(first).catch((e: unknown) => e);
    const rejected = await h.core.changes.reject(first.id);
    await approved;
    expect(rejected.status).toBe("rejected");
    expect(h.core.changes.getDraft(first.id)?.status).toBe("rejected");
    expect(imports(h.fake)).toBe(0);
    await expect(approve(first)).rejects.toBeInstanceOf(ChangeError);
  });

  test("an edit raises the revision, and approving the old one does nothing", async () => {
    const draft = await pending();
    const edited = await h.core.changes.edit(draft.id, {
      target: "voucher",
      revision: 1,
      after: voucher({ narration: "Corrected" }),
    });
    expect(edited.revision).toBe(2);
    await expect(approve(draft)).rejects.toMatchObject({ status: 409 });
    expect(imports(h.fake)).toBe(0);
    await approve(edited);
    expect(h.fake.vouchers[0]?.narration).toBe("Corrected");
  });

  test("a bad request is refused with how to fix it", async () => {
    const outcome = await submit(
      create({
        lines: [
          { ledger: "HDFC", debit: "10" },
          { ledger: "Cash", credit: "10" },
        ],
      }),
    );
    expect(outcome).toMatchObject({ status: "refused" });
    if (outcome.status !== "refused") return;
    expect(outcome.messages[0]?.message).toContain('Did you mean "HDFC Bank A/c"?');
  });

  test("unbalanced entries, early dates and a closed company are refused", async () => {
    const unbalanced = create();
    if (unbalanced.target === "voucher" && unbalanced.operation === "create") {
      unbalanced.after.lines[0]!.amountPaise = 1;
    }
    expect((await submit(unbalanced)).status).toBe("refused");
    expect((await submit(create({ date: "2001-04-01" }))).status).toBe("refused");
    h.fake.companyOpen = false;
    expect((await submit(create())).status).toBe("refused");
    expect(imports(h.fake)).toBe(0);
  });

  test("a likely duplicate is a warning, not a refusal", async () => {
    handmade();
    const draft = await pending(
      create({
        date: "2026-04-02",
        lines: [
          { ledger: "Rent", debit: "700" },
          { ledger: "Cash", credit: "700" },
        ],
      }),
    );
    expect(draft.validationMessages).toMatchObject([{ level: "warning" }]);
    expect((await approve(draft)).status).toBe("posted");
  });

  const sameAsHandmade = () =>
    create({
      date: "2026-04-02",
      lines: [
        { ledger: "Rent", debit: "700" },
        { ledger: "Cash", credit: "700" },
      ],
    });

  test("a duplicate that appeared after the draft was shown asks the user again", async () => {
    const draft = await pending(sameAsHandmade());
    expect(draft.validationMessages).toEqual([]);
    handmade();
    await expect(approve(draft)).rejects.toMatchObject({ status: 409 });
    expect(imports(h.fake)).toBe(0);
    const again = h.core.changes.getDraft(draft.id) as Draft;
    expect(again).toMatchObject({ status: "draft", revision: 2 });
    expect(again.validationMessages[0]?.message).toContain("duplicate");
    await expect(approve(draft)).rejects.toMatchObject({ status: 409 });
    // Seen now, so it does not block again.
    expect((await approve(again)).status).toBe("posted");
  });

  test("one more copy than was warned about asks again", async () => {
    handmade();
    const draft = await pending(sameAsHandmade());
    handmade();
    await expect(approve(draft)).rejects.toMatchObject({ status: 409 });
    expect((await approve(h.core.changes.getDraft(draft.id) as Draft)).status).toBe("posted");
  });

  test("a suspected duplicate can be read for comparing, from Tally and from our requests", async () => {
    const entry = handmade();
    const first = await pending(create({ date: "2026-04-02", narration: "First" }));
    const second = await pending(create({ date: "2026-04-02" }));
    const compare = (id: string) => h.core.changes.duplicatesOf(id);

    expect(first.validationMessages).toEqual([]);
    expect((await compare(second.id)).matches).toMatchObject([
      { source: "draft", draftId: first.id, status: "draft", voucher: { narration: "First" } },
    ]);

    const handmadeCopy = await pending(create({ date: "2026-04-02", lines: pairOf(700) }));
    expect(handmadeCopy.validationMessages).toMatchObject([{ field: "duplicate" }]);
    const found = await compare(handmadeCopy.id);
    expect(found.matches).toMatchObject([
      { source: "tally", voucher: { type: "payment", date: "2026-04-02" } },
    ]);
    expect(found.problem).toBeUndefined();

    h.fake.vouchers.splice(h.fake.vouchers.indexOf(entry), 1);
    expect((await compare(handmadeCopy.id)).matches).toEqual([]);
    h.fake.companyOpen = false;
    expect((await compare(second.id)).problem).toContain("No company is open");
    expect((await compare(second.id)).matches).toHaveLength(1);
  });

  test("a request already posted is shown once, as the entry in Tally", async () => {
    const first = await approve(await pending());
    const second = await pending();
    const { matches } = await h.core.changes.duplicatesOf(second.id);
    expect(matches).toMatchObject([{ source: "tally", draftId: first.id }]);
    expect(matches).toHaveLength(1);
  });

  test("our own draft posted since counts, even once it is gone from Tally", async () => {
    const first = await pending();
    const second = await pending(create({ narration: "Again" }));
    // The later one already names the first as waiting; posting the first changes that.
    expect((await approve(first)).status).toBe("posted");
    h.fake.vouchers.length = 0;
    await expect(approve(second)).rejects.toMatchObject({ status: 409 });
    expect((await approve(h.core.changes.getDraft(second.id) as Draft)).status).toBe("posted");
  });

  test("another draft that is only waiting does not hold up the first", async () => {
    const first = await pending();
    await pending(create({ narration: "Again" }));
    expect((await approve(first)).status).toBe("posted");
  });

  test("Tally being closed at approval leaves the draft waiting", async () => {
    const draft = await pending();
    h.fake.companyOpen = false;
    await expect(approve(draft)).rejects.toMatchObject({ status: 503 });
    expect(h.core.changes.getDraft(draft.id)?.status).toBe("draft");
    h.fake.companyOpen = true;
    expect((await approve(draft)).status).toBe("posted");
  });

  test("an entry Tally refuses ends as failed", async () => {
    direct();
    h.fake.faults.push({
      on: "import",
      ignore: true,
      reply:
        "<ENVELOPE><BODY><DATA><LINEERROR>No.</LINEERROR><IMPORTRESULT><ERRORS>1</ERRORS>" +
        "</IMPORTRESULT></DATA></BODY></ENVELOPE>",
    });
    const outcome = await submit(create());
    expect(outcome).toMatchObject({ status: "failed", message: "Tally refused: No." });
    expect(logged()).toMatchObject([{ outcome: "failed" }]);
  });
});

describe("modes and scope", () => {
  test("Direct Write posts at once and logs no approver", async () => {
    direct();
    expect((await submit(create())).status).toBe("posted");
    expect(logged()).toMatchObject([{ approvedBy: null, mode: "direct" }]);
  });

  const messagesOf = (outcome: ChangeOutcome): string =>
    draftOf(outcome)
      .validationMessages.map((m) => m.message)
      .join(" ");

  test("Direct Write keeps a likely second copy as a draft, naming the first", async () => {
    direct();
    const first = await submit(create());
    const second = await submit(create({ narration: "Sent again" }));
    expect(second.status).toBe("draft");
    expect(messagesOf(second)).toContain(draftOf(first).id);
    expect(h.fake.vouchers).toHaveLength(1);
    // The user can still say it is a real second entry.
    expect((await approve(draftOf(second))).status).toBe("posted");
    expect(h.fake.vouchers).toHaveLength(2);
  });

  test("Direct Write holds back a copy of an entry made in Tally", async () => {
    handmade();
    direct();
    const outcome = await submit(
      create({
        date: "2026-04-02",
        lines: [
          { ledger: "rent", debit: "700" },
          { ledger: "Cash", credit: "700" },
        ],
      }),
    );
    expect(outcome.status).toBe("draft");
    expect(messagesOf(outcome)).toContain("Tally already has");
    expect(imports(h.fake)).toBe(0);
  });

  test("two identical creates at the same moment post once", async () => {
    direct();
    const outcomes = await Promise.all([submit(create()), submit(create())]);
    expect(outcomes.map((o) => o.status).toSorted()).toEqual(["draft", "posted"]);
    expect(imports(h.fake)).toBe(1);
  });

  test("a waiting draft counts, a rejected one does not", async () => {
    const waiting = await pending();
    direct();
    const second = await submit(create());
    expect(second.status).toBe("draft");
    await h.core.changes.reject(waiting.id);
    await h.core.changes.reject(draftOf(second).id);
    expect((await submit(create())).status).toBe("posted");
  });

  test("in approval mode the second copy is only warned about", async () => {
    const first = await pending();
    const second = await submit(create());
    expect(second.status).toBe("draft");
    expect(messagesOf(second)).toContain(first.id);
    expect((await submit(create({ date: "2026-04-02" }))).status).toBe("draft");
  });

  test("asking again to delete an entry gives the waiting draft, until it is resolved", async () => {
    const entry = handmade();
    const request: ChangeRequest = {
      target: "voucher",
      operation: "delete",
      company: h.company,
      targetId: h.fake.guid(entry.masterId),
      date: "2026-04-02",
    };
    const first = await pending(request);
    const again = await pending(request);
    expect(again.id).toBe(first.id);
    await h.core.changes.reject(first.id);
    expect((await pending(request)).id).not.toBe(first.id);
  });

  test("a deletion of a ledger is not repeated either", async () => {
    const request: ChangeRequest = {
      target: "ledger",
      operation: "delete",
      company: h.company,
      targetId: "Capital",
    };
    expect((await pending(request)).id).toBe((await pending(request)).id);
  });

  test("Direct Write does not answer a deletion with an older waiting draft", async () => {
    const entry = handmade();
    const request: ChangeRequest = {
      target: "voucher",
      operation: "delete",
      company: h.company,
      targetId: h.fake.guid(entry.masterId),
      date: "2026-04-02",
    };
    const waiting = await pending(request);
    direct();
    const posted = await submit(request);
    expect(posted.status).toBe("posted");
    expect(draftOf(posted).id).not.toBe(waiting.id);
    const repeat = await submit(request);
    expect(repeat.status).toBe("refused");
    expect(imports(h.fake)).toBe(1);
  });

  test("the narration suffix is put on new and changed entries, once, and posted", async () => {
    const suffix = (narrationSuffix: string) => h.core.settings.update({ narrationSuffix });
    const before = await pending(create({ narration: "Earlier" }));
    suffix("STAFF-04");
    const draft = await pending(create({ narration: "April rent", date: "2026-04-02" }));
    expect(draft.after).toMatchObject({ narration: "April rent\nSTAFF-04" });
    // A draft that was already waiting is not rewritten.
    expect(h.core.changes.getDraft(before.id)?.after).toMatchObject({ narration: "Earlier" });

    await approve(draft);
    expect(h.core.changes.getDraft(draft.id)?.status).toBe("posted");
    expect(logged()[0]?.after).toMatchObject({ narration: "April rent\nSTAFF-04" });

    const targetId = h.core.changes.getDraft(draft.id)?.tallyResult?.tallyId ?? "";
    const altered = await pending({
      target: "voucher",
      operation: "alter",
      company: h.company,
      targetId,
      date: "2026-04-02",
      after: voucher({ narration: "April rent\nSTAFF-04", date: "2026-04-02" }),
    });
    expect(altered.after).toMatchObject({ narration: "April rent\nSTAFF-04" });
  });

  test("an entry without narration gets the suffix alone, and too long a one is refused", async () => {
    h.core.settings.update({ narrationSuffix: "Ram" });
    expect((await pending(create({ narration: "" }))).after).toMatchObject({ narration: "Ram" });
    const long = await submit(create({ narration: "x".repeat(998) }));
    expect(long.status).toBe("refused");
    const ledger = await pending({
      target: "ledger",
      operation: "create",
      company: h.company,
      after: { name: "Office Tea", group: "Indirect Expenses" },
    });
    expect(ledger.after).not.toHaveProperty("narration");
  });

  test("Read Only refuses, and a later switch stops a waiting draft", async () => {
    const draft = await pending();
    h.core.settings.update({ mode: "read_only" });
    expect((await submit(create())).status).toBe("refused");
    await expect(approve(draft)).rejects.toMatchObject({ status: 409 });
    expect(imports(h.fake)).toBe(0);
  });

  test("a switch to Read Only while posting is being prepared stops it", async () => {
    const draft = await pending();
    h.fake.faults.push({ on: "export", delayMs: 100 });
    const approval = approve(draft);
    await Bun.sleep(20);
    h.core.settings.update({ mode: "read_only" });
    expect((await approval).status).toBe("failed");
    expect(imports(h.fake)).toBe(0);
  });

  test("a mode per company applies only to that company", async () => {
    h.core.settings.update({
      perCompanyModesEnabled: true,
      companyModes: { [h.company]: "direct" },
    });
    expect((await submit(create())).status).toBe("posted");
  });

  test('"only its own entries" refuses handmade ones and allows its own', async () => {
    const entry = handmade();
    direct();
    h.core.settings.update({ editScope: "own" });
    const refused = await submit({
      target: "voucher",
      operation: "delete",
      company: h.company,
      targetId: h.fake.guid(entry.masterId),
    });
    expect(refused.status).toBe("refused");

    const own = draftOf(await submit(create()));
    const removed = await submit({
      target: "voucher",
      operation: "delete",
      company: h.company,
      targetId: own.tallyResult?.tallyId ?? "",
    });
    expect(removed.status).toBe("posted");
    expect(h.fake.vouchers).toEqual([entry]);
  });

  test('asking again while Tally is closed says "unknown", not "refused"', async () => {
    const draft = await pending();
    direct();
    h.core.drafts.move(draft.id, "draft", "approved");
    h.core.drafts.move(draft.id, "approved", "posting");
    h.core.changes.recover();
    h.fake.companyOpen = false;
    expect((await submit(create())).status).toBe("unknown");
  });

  test("an entry with details that would be lost is refused", async () => {
    const entry = handmade();
    entry.extra =
      "<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>X</STOCKITEMNAME></ALLINVENTORYENTRIES.LIST>";
    const outcome = await submit({
      target: "voucher",
      operation: "alter",
      company: h.company,
      targetId: h.fake.guid(entry.masterId),
      after: voucher({ date: "2026-04-02" }),
    });
    expect(outcome.status).toBe("refused");
  });
});

describe("lines with GST rate details", () => {
  const rated = () => {
    const entry = handmade();
    entry.lines[0]!.extra =
      "<RATEDETAILS.LIST><GSTRATEDUTYHEAD>CGST</GSTRATEDUTYHEAD><GSTRATE> 9</GSTRATE>" +
      "</RATEDETAILS.LIST>";
    return entry;
  };
  const alter = (masterId: number, change = {}): ChangeRequest => ({
    target: "voucher",
    operation: "alter",
    company: h.company,
    targetId: h.fake.guid(masterId),
    after: voucher({
      date: "2026-04-02",
      lines: [
        { ledger: "Rent", debit: "700" },
        { ledger: "Cash", credit: "700" },
      ],
      ...change,
    }),
  });
  const changedLine = {
    lines: [
      { ledger: "Rent", debit: "800" },
      { ledger: "Cash", credit: "800" },
    ],
  };

  test("a change to that line is refused when asked for, naming the ledger", async () => {
    const outcome = await submit(alter(rated().masterId, changedLine));
    expect(outcome.status).toBe("refused");
    if (outcome.status !== "refused") return;
    expect(outcome.messages[0]?.message).toContain('"Rent" line has GST rate details');
    expect(outcome.messages[0]?.message).toContain("narration");
  });

  test("other changes are allowed, the draft names the line, and an edit is checked", async () => {
    const entry = rated();
    const draft = await pending(alter(entry.masterId, { narration: "Corrected" }));
    expect(draft.lockedLedgers).toEqual([{ ledger: "Rent", reason: "GST rate details", line: 0 }]);
    const edit = h.core.changes.edit(draft.id, {
      target: "voucher",
      revision: 1,
      after: voucher({ date: "2026-04-02", ...changedLine }),
    });
    await expect(edit).rejects.toMatchObject({ status: 422 });
    expect((await approve(draft)).status).toBe("posted");
    expect(entry.narration).toBe("Corrected");
    expect(entry.lines[0]?.extra).toContain("<GSTRATE> 9</GSTRATE>");
  });

  test("details Tally did not keep are reported, not passed as a clean success", async () => {
    const draft = await pending(alter(rated().masterId, { narration: "x" }));
    const { transport } = h.core.tally();
    const send = transport.send.bind(transport);
    transport.send = (xml, options) =>
      send(options?.write ? xml.replace("> 9</GSTRATE>", ">5</GSTRATE>") : xml, options);
    const done = await approve(draft);
    expect(done.status).toBe("posted");
    expect(done.tallyResult).toMatchObject({ ok: false });
    expect(done.tallyResult?.message).toContain("Check it in Tally");
    expect(logged()[0]?.message).toContain("Check it in Tally");
    expect(logged()[0]).toMatchObject({ outcome: "posted", savedDifferently: true });
  });
});

describe("lines with bank details", () => {
  const paid = (bank: Record<string, string>) =>
    h.fake.addVoucher({
      date: "2026-04-02",
      type: "Payment",
      lines: [
        { ledger: "Rent", amount: -700_00 },
        { ledger: "Cash", amount: 700_00, bank: { TRANSACTIONTYPE: "Cheque", ...bank } },
      ],
    });
  const alter = async (bank: Record<string, string>, change: (old: Voucher) => object) => {
    const entry = paid(bank);
    const reader = new TallyClient(h.core.tally().transport);
    const found = await reader.getVoucher(h.company, { tallyId: h.fake.guid(entry.masterId) });
    return submit({
      target: "voucher",
      operation: "alter",
      company: h.company,
      targetId: found!.tallyId,
      after: { ...found!.voucher!, ...change(found!.voucher!) },
    });
  };
  const rename = (from: string, to: string) => (old: Voucher) => ({
    lines: old.lines.map((l) => (l.ledger === from ? { ...l, ledger: to } : l)),
  });
  const refusal = (outcome: ChangeOutcome) =>
    outcome.status === "refused" ? outcome.messages.map((m) => [m.field, m.message]) : [];

  test("a line with a payee name cannot be changed", async () => {
    const outcome = await alter({ PAYMENTFAVOURING: "Some Landlord" }, rename("Cash", "Capital"));
    expect(refusal(outcome)).toEqual([
      ["lines", expect.stringContaining('"Cash" line has a payee name, which would be lost')],
    ]);
  });

  test("the ledger named as bank party has to stay", async () => {
    const bank = { BANKPARTYNAME: "Rent", CHEQUECROSSCOMMENT: "A/c Payee" };
    const outcome = await alter(bank, rename("Rent", "Capital"));
    expect(refusal(outcome)).toEqual([
      ["lines", expect.stringContaining('names "Rent" as its party')],
    ]);
  });

  test("the date of an entry with a locked bank line cannot change", async () => {
    const outcome = await alter({ CHEQUECROSSCOMMENT: "A/c Payee" }, () => ({
      date: "2026-04-01",
    }));
    expect(refusal(outcome)).toEqual([
      ["date", expect.stringContaining("so the date cannot be changed here")],
    ]);
    expect(imports(h.fake)).toBe(0);
  });
});

test("a ledger Tally saved differently is reported as there, to be checked", async () => {
  const draft = await pending({
    target: "ledger",
    operation: "create",
    company: h.company,
    after: { name: "New Party", group: "Sundry Debtors", state: "Goa" },
  });
  const { transport } = h.core.tally();
  const send = transport.send.bind(transport);
  transport.send = (xml, options) =>
    send(options?.write ? xml.replace(">Goa<", ">Delhi<") : xml, options);
  const done = await approve(draft);
  expect(done.status).toBe("posted");
  expect(done.tallyResult).toMatchObject({ ok: false });
  expect(done.tallyResult?.message).toContain("differently");
});

describe("changed in Tally since the draft", () => {
  test.each(["alter", "delete"] as const)("%s stops and says so", async (operation) => {
    const entry = handmade();
    const targetId = h.fake.guid(entry.masterId);
    const base = { target: "voucher", company: h.company, targetId } as const;
    const draft = await pending(
      operation === "delete"
        ? { ...base, operation }
        : { ...base, operation, after: voucher({ date: "2026-04-02" }) },
    );
    h.fake.touch(entry);
    const done = await approve(draft);
    expect(done.status).toBe("failed");
    expect(done.tallyResult?.message).toContain("changed in Tally");
    expect(imports(h.fake)).toBe(0);
  });
});

describe("lost replies", () => {
  beforeEach(async () => {
    await h.stop();
    h = harness({ tallyTimeoutMs: 150 });
  });

  const loseReply = (): void => void h.fake.faults.push({ on: "import", delayMs: 300 });

  test("a create whose reply was garbled is looked up at once and not sent again", async () => {
    direct();
    h.fake.faults.push({ on: "import", reply: "" });
    const outcome = await submit(create());
    expect(outcome.status).toBe("posted");
    expect(h.fake.vouchers).toHaveLength(1);
    expect(imports(h.fake)).toBe(1);
  });

  test("after a timeout Tally is left alone, then asked, and nothing is sent again", async () => {
    direct();
    loseReply();
    const outcome = await submit(create());
    expect(outcome.status).toBe("unknown");
    // Nothing followed the write that timed out.
    expect(h.fake.requests.at(-1)).toContain("<TALLYREQUEST>Import</TALLYREQUEST>");

    // The fake finishes its late reply.
    await Bun.sleep(200);
    await h.core.changes.resolveUnknown();
    expect(h.core.changes.getDraft(draftOf(outcome).id)?.status).toBe("posted");
    expect(imports(h.fake)).toBe(1);
  });

  test("a look-up that takes too long pauses the automatic ones", async () => {
    direct();
    loseReply();
    await submit(create());
    await Bun.sleep(200);
    const { client } = h.core.tally();
    let lookUps = 0;
    client.getVoucher = () => {
      lookUps++;
      return Promise.reject(new TallyError("timeout", "Tally did not answer in time."));
    };
    await h.core.changes.resolveUnknown();
    await h.core.changes.resolveUnknown();
    expect(lookUps).toBe(1);
  });

  /** The reply is lost and Tally cannot be looked at either. */
  function loseReplyAndLookup(carriedOut: boolean): void {
    const original = h.fake.respond.bind(h.fake);
    h.fake.respond = (xml) => {
      if (!xml.includes("<TALLYREQUEST>Import</TALLYREQUEST>")) return original(xml);
      h.fake.respond = original;
      if (carriedOut) original(xml);
      // Tally then closes the company, so the lookup cannot answer.
      h.fake.companyOpen = false;
      return "";
    };
  }

  test.each([true, false])("unknown, carried out: %p", async (carriedOut) => {
    const draft = await pending();
    loseReplyAndLookup(carriedOut);
    expect((await approve(draft)).status).toBe("unknown");
    expect(logged()).toMatchObject([{ outcome: "unknown" }]);
    await expect(approve(draft)).rejects.toMatchObject({ status: 503 });

    h.fake.companyOpen = true;
    if (!carriedOut) {
      await h.core.changes.resolveUnknown();
      expect(h.core.changes.getDraft(draft.id)?.tallyResult?.notInTally).toBe(true);
      const sent = h.fake.requests.length;
      // Not searched for again and again.
      await h.core.changes.resolveUnknown();
      expect(h.fake.requests.length).toBe(sent);
    }
    expect((await approve(draft)).status).toBe("posted");
    expect(h.fake.vouchers).toHaveLength(1);
    expect(imports(h.fake)).toBe(carriedOut ? 1 : 2);
    expect(logged()).toMatchObject([{ outcome: "posted" }]);
  });

  const approver = (id: string) => h.core.drafts.get(id)?.approvedBy;

  test("a retry the user approves after Direct Write names them as the approver", async () => {
    direct();
    loseReplyAndLookup(false);
    const draft = draftOf(await submit(create()));
    expect(logged()).toMatchObject([{ outcome: "unknown", approvedBy: null }]);
    h.fake.companyOpen = true;
    expect((await approve(draft)).status).toBe("posted");
    expect(imports(h.fake)).toBe(2);
    expect(approver(draft.id)).toBe("User in the web page");
    expect(logged()).toMatchObject([
      { outcome: "posted", approvedBy: "User in the web page", mode: "direct" },
    ]);
  });

  test.each(["looked up", "asked again", "approved when already there"])(
    "a Direct Write entry that was there all along has no approver: %s",
    async (how) => {
      direct();
      loseReplyAndLookup(true);
      const draft = draftOf(await submit(create()));
      h.fake.companyOpen = true;
      if (how === "looked up") await h.core.changes.resolveUnknown();
      else if (how === "asked again") await submit(create());
      else await approve(draft);
      expect(h.core.changes.getDraft(draft.id)?.status).toBe("posted");
      expect(imports(h.fake)).toBe(1);
      expect(approver(draft.id)).toBeNull();
      expect(logged()).toMatchObject([{ outcome: "posted", approvedBy: null, mode: "direct" }]);
    },
  );

  test("asking again in Direct Write does not make a second entry", async () => {
    direct();
    loseReplyAndLookup(true);
    const first = await submit(create());
    expect(first.status).toBe("unknown");
    h.fake.companyOpen = true;
    const second = await submit(create());
    expect(second.status).toBe("posted");
    expect(draftOf(second).id).toBe(draftOf(first).id);
    expect(h.fake.vouchers).toHaveLength(1);
    expect(imports(h.fake)).toBe(1);
  });

  test.each([
    ["alter", true],
    ["alter", false],
    ["delete", true],
    ["delete", false],
  ] as const)("voucher %s, carried out: %p", async (operation, carriedOut) => {
    const entry = handmade();
    const targetId = h.fake.guid(entry.masterId);
    const base = { target: "voucher", company: h.company, targetId } as const;
    const draft = await pending(
      operation === "delete"
        ? { ...base, operation }
        : { ...base, operation, after: voucher({ date: "2026-04-02", narration: "New" }) },
    );
    loseReplyAndLookup(carriedOut);
    expect((await approve(draft)).status).toBe("unknown");
    h.fake.companyOpen = true;
    await h.core.changes.resolveUnknown();
    expect(h.core.changes.getDraft(draft.id)?.status).toBe(carriedOut ? "posted" : "unknown");
    if (!carriedOut) expect((await approve(draft)).status).toBe("posted");
    expect(imports(h.fake)).toBe(carriedOut ? 1 : 2);
    expect(h.fake.vouchers).toHaveLength(operation === "delete" ? 0 : 1);
  });

  const party: Ledger = { name: "New Party", group: "Sundry Debtors", state: "Goa" };

  test.each([
    ["create", true],
    ["create", false],
    ["alter", true],
    ["alter", false],
    ["delete", true],
    ["delete", false],
  ] as const)("ledger %s, carried out: %p", async (operation, carriedOut) => {
    if (operation !== "create") h.fake.addLedger("Old Party", "Sundry Debtors");
    const base = { target: "ledger", company: h.company } as const;
    const draft = await pending(
      operation === "create"
        ? { ...base, operation, after: party }
        : operation === "alter"
          ? { ...base, operation, targetId: "Old Party", after: party }
          : { ...base, operation, targetId: "Old Party" },
    );
    loseReplyAndLookup(carriedOut);
    expect((await approve(draft)).status).toBe("unknown");
    h.fake.companyOpen = true;
    await h.core.changes.resolveUnknown();
    expect(h.core.changes.getDraft(draft.id)?.status).toBe(carriedOut ? "posted" : "unknown");
    if (!carriedOut) expect((await approve(draft)).status).toBe("posted");
    expect(imports(h.fake)).toBe(carriedOut ? 1 : 2);
    const names = h.fake.ledgers.map((l) => l.name);
    expect(names.includes("New Party")).toBe(operation !== "delete");
    expect(names.includes("Old Party")).toBe(false);
  });

  test("an unknown draft can be rejected only when it is not in Tally", async () => {
    const draft = await pending();
    loseReplyAndLookup(false);
    await approve(draft);
    h.fake.companyOpen = true;
    expect((await h.core.changes.reject(draft.id)).status).toBe("failed");
    expect(h.fake.vouchers).toHaveLength(0);
  });
});

describe("restart", () => {
  test("a draft left posting becomes unknown, and is looked up before any retry", async () => {
    const draft = await pending();
    h.core.drafts.move(draft.id, "draft", "approved");
    h.core.drafts.move(draft.id, "approved", "posting");
    const core = h.restart();
    core.changes.recover();
    expect(core.changes.getDraft(draft.id)?.status).toBe("unknown");

    // It had arrived before the crash.
    await core.tally().client.createVoucher(h.company, voucher(), { requestId: draft.id });
    const done = await core.changes.approve(draft.id, 1);
    expect(done.status).toBe("posted");
    expect(h.fake.vouchers).toHaveLength(1);
    expect(imports(h.fake)).toBe(1);
  });

  test("a draft approved but never sent fails, and waiting drafts stay", async () => {
    const waiting = await pending();
    const approved = await pending(create({ narration: "Other" }));
    h.core.drafts.move(approved.id, "draft", "approved");
    const core = h.restart();
    core.changes.recover();
    expect(core.changes.getDraft(approved.id)?.status).toBe("failed");
    expect(core.changes.getDraft(waiting.id)?.status).toBe("draft");
    expect(imports(h.fake)).toBe(0);
  });
});

describe("ledgers", () => {
  test("a change sends only what differs and remembers ledgers made here", async () => {
    direct();
    const base = { target: "ledger", company: h.company } as const;
    const after: Ledger = { name: "New Party", group: "sundry debtors", state: "Goa" };
    const made = await submit({ ...base, operation: "create", after });
    expect(made.status).toBe("posted");
    expect(draftOf(made).after).toMatchObject({ group: "Sundry Debtors" });

    h.core.settings.update({ editScope: "own" });
    const changed = await submit({
      ...base,
      operation: "alter",
      targetId: "New Party",
      after: { name: "New Party", group: "Sundry Debtors", creditDays: 30 },
    });
    expect(changed.status).toBe("posted");
    expect(draftOf(changed).after).toMatchObject({ state: "Goa", creditDays: 30 });
    const sent = h.fake.requests.findLast((r) => r.includes('ACTION="Alter"')) ?? "";
    expect(sent).not.toContain("LEDMAILINGDETAILS");

    const other = await submit({ ...base, operation: "delete", targetId: "Asha Stores" });
    expect(other.status).toBe("refused");
  });

  test("contact details are changed and cleared only where asked", async () => {
    direct();
    const base = { target: "ledger", company: h.company } as const;
    const party = { name: "New Party", group: "Sundry Debtors" };
    const made = await submit({
      ...base,
      operation: "create",
      after: { ...party, mobile: "+91 90000 00002", email: "a@example.com", fax: "" },
    });
    expect(made.status).toBe("posted");
    expect(draftOf(made).after).not.toHaveProperty("fax");

    const changed = await submit({
      ...base,
      operation: "alter",
      targetId: "New Party",
      after: { ...party, email: "", website: "" },
    });
    expect(changed.status).toBe("posted");
    expect(draftOf(changed).after).toMatchObject({ mobile: "+91 90000 00002", email: "" });
    expect(draftOf(changed).after).not.toHaveProperty("website");
    const sent = h.fake.requests.findLast((r) => r.includes('ACTION="Alter"')) ?? "";
    expect(sent).toContain("<EMAIL></EMAIL>");
    expect(sent).not.toContain("LEDGERMOBILE>");
    expect(sent).not.toContain("WEBSITE>");
  });

  test("an entry is written to a ledger under its real name, emoji and all", async () => {
    const name = "Puja \u2764\uFE0F Fund";
    h.fake.addLedger(name, "Indirect Expenses");
    const draft = await pending(
      create({
        lines: [
          { ledger: name, debit: "5" },
          { ledger: "Cash", credit: "5" },
        ],
      }),
    );
    expect((await approve(draft)).status).toBe("posted");
    expect(h.fake.vouchers[0]?.lines.map((l) => l.ledger)).toContain(name);
  });

  const entry = (ledger: string) =>
    create({
      lines: [
        { ledger, debit: "5" },
        { ledger: "Cash", credit: "5" },
      ],
    });

  test("a name that only looks like an existing one is not created or renamed to", async () => {
    h.fake.addLedger("Puja \u2764\uFE0F Fund", "Indirect Expenses");
    h.fake.addLedger("Other", "Indirect Expenses");
    const base = { target: "ledger", company: h.company } as const;
    const after = { name: "puja \u2764 fund", group: "Indirect Expenses" };
    for (const request of [
      { ...base, operation: "create", after },
      { ...base, operation: "alter", targetId: "Other", after },
    ] as const) {
      const outcome = await submit(request);
      expect(outcome).toMatchObject({ status: "refused" });
      if (outcome.status !== "refused") continue;
      expect(outcome.messages[0]?.message).toContain("looks the same as this name");
    }
    expect(imports(h.fake)).toBe(0);
  });

  test("an entry never goes to one of two lookalikes by chance", async () => {
    const [first, second] = ["Tea\u{E0069} Stall", "Tea\u{E0067} Stall"];
    h.fake.addLedger(first, "Indirect Expenses");
    expect(draftOf(await submit(entry("Tea Stall"))).after).toMatchObject({
      lines: [{ ledger: first }, {}],
    });
    h.fake.addLedger(second, "Indirect Expenses");
    const outcome = await submit(entry("Tea Stall"));
    expect(outcome).toMatchObject({ status: "refused" });
    if (outcome.status !== "refused") return;
    expect(outcome.messages[0]?.message).toContain("More than one ledger looks like");
    expect(draftOf(await submit(entry(second))).after).toMatchObject({
      lines: [{ ledger: second }, {}],
    });
    // One of a pair can still be changed under its own name.
    const changed = await submit({
      target: "ledger",
      operation: "alter",
      company: h.company,
      targetId: second,
      after: { name: second, group: "Indirect Expenses", creditDays: 30 },
    });
    expect(changed.status).toBe("draft");
  });

  test("an existing name is not created again", async () => {
    const outcome = await submit({
      target: "ledger",
      operation: "create",
      company: h.company,
      after: { name: "cash", group: "Cash-in-Hand" },
    });
    expect(outcome.status).toBe("refused");
  });
});

test("names from Tally in a message are cleaned, quoted and kept short", async () => {
  const long = `Supplies\u{E0041}\n${"x".repeat(150)}`;
  h.fake.addLedger(long, "Indirect Expenses");
  const outcome = await h.core.changes.submit(
    {
      target: "ledger",
      operation: "create",
      company: h.company,
      after: { name: long, group: "Indirect Expenses" },
    },
    { client: "Test app" },
  );
  if (outcome.status !== "refused") throw new Error("not refused");
  expect(outcome.messages[0]?.message).toBe(
    `The ledger "Supplies ${"x".repeat(91)}…" already exists.`,
  );
});

describe("the mode is switched while Tally is still being asked", () => {
  const set = (mode: "read_only" | "approval" | "direct") => void h.core.settings.update({ mode });

  /** Switches just after the last look in Tally, which is right before the write. */
  function switchBeforeWrite(mode: "read_only" | "approval"): void {
    const respond = h.fake.respond.bind(h.fake);
    h.fake.respond = (xml) => {
      // Only the look for an earlier copy of this very request names it this way.
      if (xml.includes("$RemoteGUID = ")) set(mode);
      return respond(xml);
    };
  }

  test("to Read Only: nothing is sent", async () => {
    set("direct");
    switchBeforeWrite("read_only");
    const outcome = await submit(create());
    expect(outcome.status).toBe("failed");
    expect(imports(h.fake)).toBe(0);
    expect(logged()[0]).toMatchObject({
      outcome: "failed",
      message: expect.stringContaining("Read Only"),
    });
  });

  test("from Direct Write to approval: an entry nobody approved waits", async () => {
    set("direct");
    // A slow Tally, and the switch while the checks before posting are still running.
    for (let i = 0; i < 20; i++) h.fake.faults.push({ on: "export", delayMs: 20 });
    const running = submit(create());
    while (h.core.drafts.withStatus("posting").length === 0) await Bun.sleep(5);
    set("approval");
    const outcome = await running;
    expect(outcome.status).toBe("draft");
    expect(draftOf(outcome)).toMatchObject({ status: "draft" });
    expect(imports(h.fake)).toBe(0);
    expect(logged()).toEqual([]);
    h.fake.faults.length = 0;
    expect((await approve(draftOf(outcome))).status).toBe("posted");
    expect(imports(h.fake)).toBe(1);
  });

  test("an entry the user approved is not sent once the mode is Read Only", async () => {
    const first = await pending();
    switchBeforeWrite("read_only");
    expect((await approve(first)).status).toBe("failed");
    expect(imports(h.fake)).toBe(0);
  });

  test("approved by the user while in Direct Write, then switched to approval", async () => {
    const draft = await pending();
    set("direct");
    switchBeforeWrite("approval");
    expect((await approve(draft)).status).toBe("posted");
    expect(imports(h.fake)).toBe(1);
  });
});

test("a rejected entry is in the log, with who asked and why, and nothing is sent", async () => {
  const first = await pending();
  const second = await pending(create({ date: "2026-04-03" }));
  await h.core.changes.reject(first.id, "Wrong ledger");
  await h.core.changes.reject(second.id);
  expect(imports(h.fake)).toBe(0);

  const entries = h.core.log.list({ limit: 50, offset: 0, outcome: "rejected" }).entries;
  expect(entries.find((e) => e.draftId === first.id)).toMatchObject({
    outcome: "rejected",
    message: "Nothing was sent to Tally. Rejected: Wrong ledger",
    originClient: "Test app",
    approvedBy: null,
    operation: "create",
    savedDifferently: false,
    after: first.after,
  });
  expect(entries.find((e) => e.draftId === second.id)?.message).toBe(
    "Nothing was sent to Tally. Rejected by the user.",
  );

  // Kept and deleted like any other record.
  h.core.log.cleanUp(30, Date.now() + 29 * 24 * 60 * 60 * 1000);
  expect(logged()).toHaveLength(2);
  const [one] = logged();
  h.core.log.delete({ ids: [one!.id] });
  expect(h.core.changes.getDraft(one!.draftId!)).toBeNull();
  h.core.log.cleanUp(30, Date.now() + 31 * 24 * 60 * 60 * 1000);
  expect(logged()).toEqual([]);
});
