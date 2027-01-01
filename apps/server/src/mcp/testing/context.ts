/** Test support: an `AppContext` over FakeTally, with stand-ins for drafts and notes. */
import { defaultSettings, type Draft, type Note, type Settings } from "@otm/shared";
import { TallyClient } from "@otm/tally";
import { FakeTally } from "@otm/tally/fake";

import type {
  AppContext,
  ChangeOrigin,
  ChangeOutcome,
  ChangeRequest,
} from "../../changes/types.ts";

export const TODAY = "2027-01-01";
export const TOKEN = "test-token-0123456789-0123456789-abcdef";

export interface TestContext {
  ctx: AppContext;
  fake: FakeTally;
  settings: Settings;
  submitted: { request: ChangeRequest; origin: ChangeOrigin }[];
  /** What the next submit answers; a draft when unset. */
  outcome: ChangeOutcome | null;
  drafts: Map<string, Draft>;
  notes: Note[];
  stop(): Promise<void>;
}

export function makeDraft(request: ChangeRequest, id: string): Draft {
  const at = "2027-01-01T00:00:00.000Z";
  const after = "after" in request ? request.after : null;
  return {
    id,
    company: request.company,
    operation: request.operation,
    targetId: "targetId" in request ? request.targetId : null,
    status: "draft",
    revision: 1,
    originClient: "test",
    createdAt: at,
    updatedAt: at,
    validationMessages: [],
    tallyResult: null,
    target: request.target,
    before: null,
    after,
  } as Draft;
}

export function testContext(): TestContext {
  const fake = new FakeTally();
  const port = fake.start();
  const test: TestContext = {
    fake,
    settings: defaultSettings(),
    submitted: [],
    outcome: null,
    drafts: new Map(),
    notes: [],
    stop: () => fake.stop(),
    ctx: {
      settings: () => test.settings,
      tally: () => new TallyClient({ port, timeoutMs: 5000 }),
      draftUrl: (id) => `http://127.0.0.1:47800/approvals?draft=${id}`,
      version: "0.0.1-test",
      verifyMcpToken: (token) => token === TOKEN,
      changes: {
        async submit(request, origin) {
          test.submitted.push({ request, origin });
          if (test.outcome) return test.outcome;
          const draft = makeDraft(request, `draft-${test.submitted.length}`);
          test.drafts.set(draft.id, draft);
          return { status: "draft", draft, url: test.ctx.draftUrl(draft.id) };
        },
        getDraft: (id) => test.drafts.get(id) ?? null,
      },
      notes: {
        accepted: (company) =>
          test.notes.filter((n) => n.company === company && n.status === "accepted"),
        suggest(company, text, origin) {
          if (text.length > 300) throw new Error("Keep a note under 300 characters.");
          const at = "2027-01-01T00:00:00.000Z";
          const note: Note = {
            id: `note-${test.notes.length + 1}`,
            company,
            text,
            status: "pending",
            suggestedBy: origin.client,
            createdAt: at,
            updatedAt: at,
          };
          test.notes.push(note);
          return note;
        },
      },
    },
  };
  return test;
}

/** A few entries in the financial year of `TODAY`. Negative is debit. */
export function addEntries(fake: FakeTally): void {
  fake.addVoucher({
    date: "2026-04-01",
    type: "Payment",
    number: "1",
    narration: "April rent",
    lines: [
      { ledger: "Rent", amount: -1_500_00 },
      { ledger: "Cash", amount: 1_500_00 },
    ],
  });
  fake.addVoucher({
    date: "2026-05-02",
    type: "Journal",
    number: "J-1",
    narration: "Credit sale",
    lines: [
      {
        ledger: "Asha Stores",
        amount: -2_000_00,
        bills: [{ type: "New Ref", name: "INV-1", amount: -2_000_00, period: "20260601" }],
      },
      { ledger: "Sales", amount: 2_000_00 },
    ],
  });
}
