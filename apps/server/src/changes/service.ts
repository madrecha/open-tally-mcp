/**
 * The life of a change: check, draft, approve, check again, post, read back, log.
 *
 * Everything that talks to Tally about a change runs in one queue, so two approvals, or an edit and
 * an approval, never overlap. Status changes are also guarded in the database.
 */
import {
  ledgerPostings,
  LedgerSchema,
  quoted,
  resolveMode,
  TEXT_MAX_LENGTH,
  StockItemSchema,
  VoucherSchema,
  type Draft,
  type Entry,
  type DraftStatus,
  DUPLICATE_FIELD,
  type ComparedVoucher,
  type DuplicateMatch,
  type DuplicatesResponse,
  type Ledger,
  type Settings,
  type StockItem,
  type TallyResult,
  type ValidationMessage,
  type Voucher,
  withNarrationSuffix,
} from "@otm/shared";
import { TallyError, type VoucherDetail } from "@otm/tally";

import type { TallyConnection } from "../tally.ts";
import type { DraftStore, StoredDraft } from "../store/drafts.ts";
import type { LogStore } from "../store/log.ts";
import type { OwnLedgers } from "../store/own.ts";
import {
  hasErrors,
  inspect,
  ledgerChanges,
  matchingVouchers,
  signature,
  type Inspection,
} from "./inspect.ts";
import { GST_UNCERTAIN, NUMBER_UNCHECKED, renameBill } from "./invoice.ts";
import { findInTally, type Finding } from "./outcome.ts";
import { loose } from "./shared.ts";
import { stockChanges } from "./stock.ts";
import type { ChangeOrigin, ChangeOutcome, ChangeRequest, ChangeService } from "./types.ts";

/** A refusal of something the user asked for on the web page. */
export class ChangeError extends Error {
  constructor(
    readonly status: 404 | 409 | 422 | 503,
    message: string,
    readonly details: string[] = [],
  ) {
    super(message);
    this.name = "ChangeError";
  }
}

export interface ChangeDependencies {
  drafts: DraftStore;
  log: LogStore;
  own: OwnLedgers;
  settings(): Settings;
  tally(): TallyConnection;
  /** The page where the user approves this draft. */
  draftUrl(id: string): string;
  /** For the local log file: never business data. */
  note?(message: string): void;
}

export const APPROVER = "User in the web page";

const READ_ONLY = "The mode is Read Only, so nothing is changed in Tally.";
/** While an update is about to stop the program. */
export const UPDATING =
  "Open Tally MCP is being updated, so nothing was sent to Tally. Try again in a minute.";
export const CLOSING =
  "Open Tally MCP is closing, so nothing was sent to Tally. Try again in a minute.";
const NOT_THERE =
  "Checked Tally: this change is not there, so nothing was saved. You can approve it again or " +
  "reject it.";
const UNKNOWN =
  "Tally stopped answering while this was being posted, so it may or may not be there. " +
  "Do not send it again. It will be looked up in Tally before anything else is done.";
const STALE = "This draft has changed since you opened it. Reload the page and check it again.";
const CHANGED_SINCE =
  "The entry was changed in Tally after this draft was made. Nothing was posted. " +
  "Look at the entry and ask for the change again.";

/**
 * Tally goes on computing after a client gives up, so after one of these nothing more is asked of
 * it straight away: another request would only queue behind the first.
 */
const STILL_WORKING: readonly string[] = ["timeout", "busy", "incomplete"];
const stillWorking = (failure: unknown): boolean =>
  failure instanceof TallyError && STILL_WORKING.includes(failure.code);

/** How long a posted request still counts when looking for a repeat. */
const RECENT_MS = 24 * 60 * 60_000;

/** Comparing is something the user waits for, so it gives up sooner than other reads. */
const COMPARE_DEADLINE_MS = 20_000;
const COMPARE_LIMIT = 10;
const SLOW = "Tally was slow, so not every matching entry may be shown.";

const IN_THE_BOOKS: readonly DraftStatus[] = ["posted", "unknown"];
const OPEN_OR_POSTED: readonly DraftStatus[] = ["draft", "approved", "posting", ...IN_THE_BOOKS];

/** Automatic look-ups pause this long after one took too long, doubling up to the maximum. */
const QUIET_MS = 5 * 60_000;
const MAX_QUIET_MS = 60 * 60_000;

/** The mode was changed while a change was being prepared, and nothing was sent. */
class ModeChanged extends Error {
  constructor(readonly mode: "read_only" | "approval") {
    super("The mode was changed.");
  }
}

export class Changes implements ChangeService {
  #tail: Promise<unknown> = Promise.resolve();
  #quietUntil = 0;
  #quietFor = QUIET_MS;
  /** Why new changes are refused, or `null` while they are accepted. */
  #held: string | null = null;

  constructor(private readonly deps: ChangeDependencies) {}

  #queue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.#tail.then(work);
    this.#tail = run.catch(() => undefined);
    return run;
  }

  /** Resolves once nothing is being posted. */
  async idle(): Promise<void> {
    await this.#tail;
  }

  /**
   * Refuses new submits and approvals, so that the program can stop without cutting a post off.
   * Those already waiting still run: `idle` resolves after them. Returns how to accept again.
   */
  hold(reason: string = UPDATING): () => void {
    this.#held = reason;
    return () => {
      this.#held = null;
    };
  }

  getDraft(id: string): Draft | null {
    return this.deps.drafts.get(id)?.draft ?? null;
  }

  submit(request: ChangeRequest, origin: ChangeOrigin): Promise<ChangeOutcome> {
    if (this.#held !== null) return Promise.resolve(refused(this.#held));
    return this.#queue(() => this.#submit(request, origin));
  }

  async #submit(asked: ChangeRequest, origin: ChangeOrigin): Promise<ChangeOutcome> {
    const settings = this.deps.settings();
    const mode = resolveMode(settings, asked.company);
    if (mode === "read_only") return refused(READ_ONLY);
    // Added here and nowhere later, so the user approves the narration that is posted, and their
    // own edit of it is left as they wrote it.
    const request = signed(asked, settings.narrationSuffix);
    if (request === null) return refused(TOO_LONG);

    let inspection: Inspection;
    try {
      // An AI that asks again after a lost reply must get the first attempt, not a second entry.
      const earlier = await this.#settleRepeat(request);
      if (earlier) return earlier;
      inspection = await this.#inspect(request);
    } catch (failure) {
      if (failure instanceof TallyError) return refused(failure.message);
      throw failure;
    }
    if (hasErrors(inspection.messages)) {
      return { status: "refused", messages: inspection.messages };
    }

    const waiting = this.#sameDeletion(request, inspection);
    if (waiting) return { status: "draft", draft: waiting, url: this.deps.draftUrl(waiting.id) };

    const twin = this.#earlierTwin(request.company, inspection, OPEN_OR_POSTED);
    if (twin) inspection.messages.push(twin);
    // A warning after posting would be too late, so a likely second copy waits for the user.
    const suspect = request.operation === "create" && (inspection.duplicate || twin !== null);

    const stored = this.deps.drafts.insert({
      ...inspection,
      company: request.company,
      target: request.target,
      operation: request.operation,
      originClient: origin.client,
      mode,
      locked: inspection.locked,
    });
    const { id } = stored.draft;
    // Direct Write is read again: the user may have switched it off while Tally was being asked.
    if (suspect || resolveMode(this.deps.settings(), request.company) !== "direct") {
      return { status: "draft", draft: stored.draft, url: this.deps.draftUrl(id) };
    }
    this.deps.drafts.move(id, "draft", "approved");
    return this.#post(id);
  }

  /**
   * Asking again to delete an entry that already waits for the user gives that draft, so that the
   * request can be repeated safely. Not one made before the entry last changed in Tally.
   */
  #sameDeletion(request: ChangeRequest, inspection: Inspection): Draft | null {
    const { company, target, operation } = request;
    const { tallyKey, alterId } = inspection;
    if (operation !== "delete" || tallyKey === null) return null;
    if (resolveMode(this.deps.settings(), company) === "direct") return null;
    const waiting = this.deps.drafts.waitingDelete(company, target, tallyKey);
    return waiting?.alterId === alterId ? waiting.draft : null;
  }

  /** Recent and waiting requests of our own to create an entry like this one. */
  #twins(
    company: string,
    entry: Voucher,
    statuses: readonly DraftStatus[],
    self?: string,
    asOf: number = Date.now(),
  ): Draft[] {
    const since = new Date(asOf - RECENT_MS).toISOString();
    const wanted = signature(ledgerPostings(entry));
    return this.deps.drafts
      .recentCreates(company, entry.date, since)
      .map(({ draft }) => draft)
      .filter(
        (draft) =>
          draft.id !== self &&
          statuses.includes(draft.status) &&
          draft.target === "voucher" &&
          draft.after !== null &&
          signature(ledgerPostings(draft.after)) === wanted,
      );
  }

  /** A recent or waiting request of our own for the same entry, which Tally may not show yet. */
  #earlierTwin(
    company: string,
    inspection: Inspection,
    statuses: readonly DraftStatus[],
    self?: string,
  ): ValidationMessage | null {
    const { after } = inspection;
    if (after === null || !("lines" in after) || inspection.targetId !== null) return null;
    const [draft] = this.#twins(company, after, statuses, self);
    if (!draft) return null;
    const state =
      draft.status === "posted"
        ? `already posted${draft.tallyResult?.voucherNumber ? ` as number ${quoted(draft.tallyResult.voucherNumber)}` : ""}`
        : draft.status === "unknown"
          ? "not yet confirmed"
          : "waiting for approval";
    return {
      level: "warning",
      field: DUPLICATE_FIELD,
      message:
        `This may be a duplicate of an earlier request from ${draft.originClient} with the same ` +
        `date, ledgers and amounts (draft ${draft.id}, ${state}).`,
    };
  }

  /**
   * The entries that look like this draft, read as they are now, for the user to compare. Only
   * reads, so it does not wait behind a post.
   */
  async duplicatesOf(id: string): Promise<DuplicatesResponse> {
    const stored = this.#require(id);
    const { draft } = stored;
    if (draft.target !== "voucher" || draft.after === null) return { matches: [], more: 0 };
    const entry = draft.after;
    const { company } = draft;
    const own = draft.operation === "create";
    const twins = own
      ? this.#twins(company, entry, OPEN_OR_POSTED, id, Date.parse(draft.createdAt))
      : [];

    const inTally: DuplicateMatch[] = [];
    const posted = new Set<string>();
    let more = 0;
    let problem: string | undefined;
    try {
      const client = this.deps.tally().client;
      const budget = { deadlineMs: COMPARE_DEADLINE_MS };
      const itself = stored.tallyKey ?? draft.tallyResult?.tallyId;
      const found = await matchingVouchers(client, company, entry, itself ?? undefined, budget);
      if (!found.complete) problem = SLOW;
      more = Math.max(0, found.matches.length - COMPARE_LIMIT);
      for (const { tallyId, date } of found.matches.slice(0, COMPARE_LIMIT)) {
        const voucher = await client.getVoucher(company, { tallyId, date }, budget);
        // Deleted since the search, or this draft's own entry after a lost reply.
        if (!voucher || voucher.remoteId === `otm-${id}`) continue;
        const by = twins.find((t) => t.tallyResult?.tallyId === tallyId);
        if (by) posted.add(by.id);
        inTally.push({
          source: "tally",
          voucher: compared(voucher),
          ...(by ? { draftId: by.id, originClient: by.originClient } : {}),
        });
      }
    } catch (failure) {
      if (!(failure instanceof TallyError)) throw failure;
      problem = failure.message;
    }
    const requests = twins.flatMap((twin): DuplicateMatch[] =>
      posted.has(twin.id) || twin.target !== "voucher" || twin.after === null
        ? []
        : [
            {
              source: "draft",
              draftId: twin.id,
              originClient: twin.originClient,
              status: twin.status,
              voucher: twin.after,
            },
          ],
    );
    return {
      matches: [...inTally, ...requests],
      more,
      ...(problem === undefined ? {} : { problem }),
    };
  }

  #inspect(request: ChangeRequest, options?: { refusalsOnly: boolean }): Promise<Inspection> {
    const { own } = this.deps;
    return inspect(
      { client: this.deps.tally().client, settings: this.deps.settings(), own },
      request,
      options,
    );
  }

  /** Looks up unfinished attempts like this one. Returns an outcome if this must not be sent. */
  async #settleRepeat(request: ChangeRequest): Promise<ChangeOutcome | null> {
    for (const stored of this.deps.drafts.withStatus("unknown")) {
      if (!sameRequest(stored.draft, request)) continue;
      let settled: Finding;
      try {
        settled = await this.#settle(stored);
      } catch (failure) {
        if (!(failure instanceof TallyError)) throw failure;
        // Not "refused": the first attempt may well be in Tally.
        return { status: "unknown", draft: stored.draft, message: UNKNOWN };
      }
      const { draft } = this.deps.drafts.require(stored.draft.id);
      if (settled.state === "applied") {
        return {
          status: "posted",
          draft,
          result: draft.tallyResult ?? { ok: true, message: settled.message },
        };
      }
      if (settled.state === "absent") {
        if (resolveMode(this.deps.settings(), draft.company) === "direct") {
          return this.#post(draft.id);
        }
        return { status: "unknown", draft, message: NOT_THERE };
      }
      return { status: "failed", draft, message: settled.message };
    }
    return null;
  }

  /**
   * Looks in Tally and records what was found. Throws `TallyError` if Tally cannot be asked.
   * `caveat` is what Tally reported about this very write, for example that it saved it
   * differently: anything found then is what was posted, and the user must be told to check it.
   */
  async #settle(stored: StoredDraft, caveat?: string): Promise<Finding> {
    const finding = await findInTally(this.deps.tally().client, stored);
    const { id } = stored.draft;
    if (caveat !== undefined && finding.state !== "absent") {
      this.#finish(id, "unknown", "posted", result(false, caveat, finding));
    } else if (finding.state === "applied") {
      this.#finish(id, "unknown", "posted", result(!finding.check, finding.message, finding));
    } else if (finding.state === "conflict") {
      this.#finish(id, "unknown", "failed", result(false, finding.message));
    } else if (!stored.draft.tallyResult?.notInTally) {
      this.deps.drafts.setResult(id, notThere());
      this.deps.log.record(this.deps.drafts.require(id), "unknown", NOT_THERE);
    }
    return finding;
  }

  #finish(
    id: string,
    from: DraftStatus,
    to: "posted" | "failed" | "unknown",
    outcome: TallyResult,
  ): Draft {
    const { drafts, log, own } = this.deps;
    if (drafts.move(id, from, to, { result: outcome })) {
      const stored = drafts.require(id);
      log.record(stored, to, outcome.message);
      const { draft } = stored;
      if (to === "posted" && draft.target !== "voucher" && draft.operation === "create") {
        if (outcome.tallyId) own.add(draft.company, outcome.tallyId);
      }
      this.deps.note?.(`Draft ${id}: ${draft.operation} ${draft.target} ${to}.`);
    }
    return drafts.require(id).draft;
  }

  /** Sends an approved draft, or one found to be absent after a lost reply. */
  async #post(id: string, byUser = false): Promise<ChangeOutcome> {
    const { drafts } = this.deps;
    let stored = drafts.require(id);
    const from = stored.draft.status;
    const settings = this.deps.settings();
    const mode = resolveMode(settings, stored.draft.company);
    if (from !== "approved" && from !== "unknown") throw new ChangeError(409, STALE);
    if (mode === "read_only") {
      if (from === "unknown") return { status: "unknown", draft: stored.draft, message: READ_ONLY };
      const draft = this.#finish(id, from, "failed", result(false, READ_ONLY));
      return { status: "failed", draft, message: READ_ONLY };
    }
    // A retry the user approves is their decision, even if the first send was by Direct Write.
    const approval = byUser && from === "unknown" ? { approvedBy: APPROVER, mode } : {};
    if (!drafts.move(id, from, "posting", approval)) throw new ChangeError(409, STALE);
    stored = drafts.require(id);

    const connection = this.deps.tally();
    const sent = connection.transport.writes;
    try {
      const inspection = await this.#inspect(requestOf(stored), { refusalsOnly: true });
      const problem = hasErrors(inspection.messages)
        ? inspection.messages
            .filter((m) => m.level === "error")
            .map((m) => m.message)
            .join(" ")
        : inspection.alterId !== stored.alterId
          ? CHANGED_SINCE
          : null;
      if (problem !== null) {
        const draft = this.#finish(id, "posting", "failed", result(false, problem));
        return { status: "failed", draft, message: problem };
      }
      // Tally can take a while to answer, and the user may change the mode meanwhile.
      const approved = byUser || stored.approvedBy !== null;
      connection.transport.writeGuard = () => {
        const now = resolveMode(this.deps.settings(), stored.draft.company);
        if (now === "read_only") throw new ModeChanged(now);
        if (now === "approval" && !approved) throw new ModeChanged(now);
      };
      const written = await this.#write(connection, stored);
      const draft = this.#finish(id, "posting", "posted", written);
      return { status: "posted", draft, result: written };
    } catch (failure) {
      if (failure instanceof ModeChanged) return this.#stopped(id, failure.mode, from);
      return this.#afterFailure(id, failure, connection.transport.writes > sent, from);
    } finally {
      connection.transport.writeGuard = null;
    }
  }

  /** The mode no longer allows sending this. Nothing was sent. */
  #stopped(
    id: string,
    mode: "read_only" | "approval",
    from: "approved" | "unknown",
  ): ChangeOutcome {
    if (from === "unknown") {
      const draft = this.#finish(id, "posting", "unknown", notThere());
      return { status: "unknown", draft, message: mode === "read_only" ? READ_ONLY : NOT_THERE };
    }
    if (mode === "read_only") {
      const draft = this.#finish(id, "posting", "failed", result(false, READ_ONLY));
      return { status: "failed", draft, message: READ_ONLY };
    }
    // Direct Write was switched off: the change now waits for the user like any other.
    this.deps.drafts.move(id, "posting", "draft", { mode });
    const { draft } = this.deps.drafts.require(id);
    return { status: "draft", draft, url: this.deps.draftUrl(id) };
  }

  async #afterFailure(
    id: string,
    failure: unknown,
    sent: boolean,
    from: "approved" | "unknown",
  ): Promise<ChangeOutcome> {
    const message = failure instanceof TallyError ? failure.message : "Something went wrong here.";
    if (!(failure instanceof TallyError)) {
      this.deps.note?.(
        `Draft ${id}: unexpected ${failure instanceof Error ? failure.name : "error"}.`,
      );
    }
    // Only these replies prove that Tally did not take the change. Anything else after a send,
    // including a failed read-back, leaves it open.
    const refusedByTally =
      failure instanceof TallyError && (failure.code === "rejected" || failure.code === "changed");
    // A retry that could not even start stays open, so it can be tried again.
    if (!sent && from === "unknown") {
      const draft = this.#finish(id, "posting", "unknown", notThere());
      return { status: "unknown", draft, message: `${message} ${NOT_THERE}` };
    }
    if (!sent || refusedByTally) {
      const note = sent ? message : `Nothing was sent to Tally. ${message}`;
      const draft = this.#finish(id, "posting", "failed", result(false, note));
      return { status: "failed", draft, message: note };
    }
    // Tally took the write and then something did not check out.
    const caveat =
      failure instanceof TallyError && failure.code === "tally_exception"
        ? failure.message
        : undefined;
    const unknown = this.#finish(id, "posting", "unknown", result(false, UNKNOWN));
    // Looked up later, once Tally answers again.
    if (stillWorking(failure)) return { status: "unknown", draft: unknown, message: UNKNOWN };
    try {
      const finding = await this.#settle(this.deps.drafts.require(id), caveat);
      const { draft } = this.deps.drafts.require(id);
      if (draft.status === "posted" && draft.tallyResult) {
        return { status: "posted", draft, result: draft.tallyResult };
      }
      if (finding.state === "conflict") {
        return { status: "failed", draft, message: finding.message };
      }
      return { status: "unknown", draft, message: NOT_THERE };
    } catch (lookup) {
      if (!(lookup instanceof TallyError)) throw lookup;
      return { status: "unknown", draft: unknown, message: UNKNOWN };
    }
  }

  async #write(connection: TallyConnection, stored: StoredDraft): Promise<TallyResult> {
    const { client } = connection;
    const { draft, alterId, entryDate } = stored;
    const { company, id } = draft;
    const options = {
      ...(alterId === null ? {} : { expectedAlterId: alterId }),
      ...(entryDate === null ? {} : { date: entryDate }),
    };
    const targetId = draft.targetId ?? "";
    if (draft.target === "voucher") {
      if (draft.operation === "delete") {
        const done = await client.deleteVoucher(company, targetId, options);
        return result(true, done.message, done);
      }
      const after = VoucherSchema.parse(draft.after);
      const done =
        draft.operation === "create"
          ? await client.createVoucher(company, after, { requestId: id })
          : await client.alterVoucher(company, targetId, after, options);
      // Shown as "Saved, check in Tally": a plain "Saved" would hide that it is left out of returns.
      return done.saved.gstUncertain
        ? result(false, `${done.message} ${GST_UNCERTAIN}`, done)
        : result(true, done.message, done);
    }
    if (draft.target === "stock_item") {
      if (draft.operation === "delete") {
        const done = await client.deleteStockItem(company, targetId, options);
        return result(true, done.message, done);
      }
      const done =
        draft.operation === "create"
          ? await client.createStockItem(company, StockItemSchema.parse(draft.after))
          : await client.alterStockItem(
              company,
              targetId,
              stockChanges(StockItemSchema.parse(draft.before), StockItemSchema.parse(draft.after)),
              options,
            );
      return result(true, done.message, done);
    }
    if (draft.operation === "delete") {
      const done = await client.deleteLedger(company, targetId, options);
      return result(true, done.message, done);
    }
    const done =
      draft.operation === "create"
        ? await client.createLedger(company, ledgerOf(draft.after))
        : await client.alterLedger(
            company,
            targetId,
            ledgerChanges(ledgerOf(draft.before), ledgerOf(draft.after)),
            options,
          );
    return result(true, done.message, done);
  }

  #require(id: string): StoredDraft {
    const stored = this.deps.drafts.get(id);
    if (!stored) throw new ChangeError(404, "That draft does not exist any more.");
    return stored;
  }

  #requireAsSeen(id: string, revision: number): StoredDraft {
    const stored = this.#require(id);
    const { status } = stored.draft;
    if (stored.draft.revision !== revision) throw new ChangeError(409, STALE);
    if (status !== "draft" && status !== "unknown") {
      throw new ChangeError(409, `This draft is already ${status}.`);
    }
    return stored;
  }

  /** The user's approval of the revision they saw. */
  approve(id: string, revision: number): Promise<Draft> {
    if (this.#held !== null) return Promise.reject(new ChangeError(503, this.#held));
    return this.#queue(async () => {
      const stored = this.#requireAsSeen(id, revision);
      const { draft } = stored;
      if (resolveMode(this.deps.settings(), draft.company) === "read_only") {
        throw new ChangeError(409, READ_ONLY);
      }
      if (draft.status === "unknown") {
        const finding = await this.#ask(() => this.#settle(stored));
        if (finding.state !== "absent") return this.#require(id).draft;
      } else {
        // While it is still a draft, a closed Tally leaves it waiting instead of failing it.
        const inspection = await this.#ask(() => this.#inspect(requestOf(stored)));
        if (inspection.alterId !== stored.alterId) {
          if (
            this.deps.drafts.move(id, "draft", "failed", { result: result(false, CHANGED_SINCE) })
          ) {
            this.deps.log.record(this.#require(id), "failed", CHANGED_SINCE);
          }
          return this.#require(id).draft;
        }
        if (hasErrors(inspection.messages)) {
          this.deps.drafts.setMessages(id, inspection.messages);
          throw refusal(inspection.messages);
        }
        this.#showNewDuplicates(stored, inspection);
        const approval = {
          approvedBy: APPROVER,
          mode: resolveMode(this.deps.settings(), draft.company),
        };
        // The user may have rejected it while Tally was being asked.
        if (!this.deps.drafts.move(id, "draft", "approved", approval, revision)) {
          throw new ChangeError(409, STALE);
        }
      }
      await this.#post(id, true);
      return this.#require(id).draft;
    });
  }

  /**
   * A warning the user has not seen, because the other entry appeared after the draft was shown,
   * sends the draft back to them as a new revision. A warning already shown does not.
   */
  #showNewDuplicates(stored: StoredDraft, inspection: Inspection): void {
    const { draft } = stored;
    if (draft.operation !== "create" || draft.after === null) return;
    // Drafts still waiting are not in the books, so only ones that are, or may be, count.
    const twin = this.#earlierTwin(draft.company, inspection, IN_THE_BOOKS, draft.id);
    const messages = twin ? [...inspection.messages, twin] : inspection.messages;
    const shown = new Set(draft.validationMessages.map((m) => m.message));
    const unseen = messages.filter((m) => m.level === "warning" && !shown.has(m.message));
    // A search that was too slow this time is no reason to ask for the approval again.
    const news = unseen.filter((m) => m.field !== NUMBER_UNCHECKED);
    if (draft.target !== "voucher" || news.length === 0) return;
    if (!this.deps.drafts.edit(draft.id, draft.revision, draft.after, messages)) {
      throw new ChangeError(409, STALE);
    }
    throw new ChangeError(
      409,
      news.some((m) => m.field === DUPLICATE_FIELD)
        ? "This may now be a duplicate. Nothing was posted. Read the warning, then approve again " +
            "if it is a separate entry."
        : "There is a new warning. Nothing was posted. Read it, then approve again.",
      news.map((m) => m.message),
    );
  }

  async #ask<T>(question: () => Promise<T>): Promise<T> {
    try {
      return await question();
    } catch (failure) {
      if (failure instanceof TallyError) throw new ChangeError(503, failure.message);
      throw failure;
    }
  }

  async reject(id: string, reason?: string): Promise<Draft> {
    const message = reason ? `Rejected: ${reason}` : "Rejected by the user.";
    const now = this.#require(id).draft.status;
    // Takes effect at once, even while another draft is being posted.
    if (now === "draft") {
      if (this.deps.drafts.move(id, "draft", "rejected", { result: result(false, message) })) {
        const logged = `Nothing was sent to Tally. ${message}`;
        this.deps.log.record(this.#require(id), "rejected", logged);
      }
      return this.#require(id).draft;
    }
    if (now !== "unknown") throw new ChangeError(409, `This draft is already ${now}.`);
    return this.#queue(async () => {
      const stored = this.#require(id);
      if (stored.draft.status !== "unknown") {
        throw new ChangeError(409, `This draft is already ${stored.draft.status}.`);
      }
      const finding = await this.#ask(() => this.#settle(stored));
      if (finding.state !== "absent") {
        throw new ChangeError(
          409,
          finding.state === "applied"
            ? "It cannot be rejected: it is already in Tally."
            : finding.message,
        );
      }
      const draft = this.#finish(
        id,
        "unknown",
        "failed",
        result(false, `${message} It is not in Tally.`),
      );
      // Logged as the user's decision, not as a failure.
      const logged = `Tally does not have this entry. ${message}`;
      this.deps.log.record(this.#require(id), "rejected", logged);
      return draft;
    });
  }

  edit(id: string, request: DraftEditRequestParsed): Promise<Draft> {
    return this.#queue(async () => {
      const stored = this.#requireAsSeen(id, request.revision);
      const { draft } = stored;
      if (draft.status !== "draft") throw new ChangeError(409, `This draft is ${draft.status}.`);
      if (draft.operation === "delete") {
        throw new ChangeError(422, "A delete has nothing to edit. Approve or reject it.");
      }
      if (draft.target !== request.target) {
        throw new ChangeError(422, "An edit cannot turn a draft into another kind of entry.");
      }
      if (resolveMode(this.deps.settings(), draft.company) === "read_only") {
        throw new ChangeError(409, READ_ONLY);
      }
      const after =
        draft.target === "voucher" && request.target === "voucher" && draft.operation === "create"
          ? renameBill(VoucherSchema.parse(draft.after), request.after)
          : request.after;
      const inspection = await this.#ask(() => this.#inspect(requestOf(stored, after)));
      if (inspection.alterId !== stored.alterId) throw new ChangeError(409, CHANGED_SINCE);
      if (hasErrors(inspection.messages) || inspection.after === null) {
        throw refusal(inspection.messages);
      }
      const dropped = droppedFields(draft, request.after, inspection.after);
      if (dropped.length > 0) {
        throw refusal(
          dropped.map((what) => ({
            level: "error" as const,
            message:
              `The ${what} cannot be removed here: ` +
              (draft.target === "stock_item"
                ? "Tally would keep it. "
                : "it would be taken from the party's ledger again. ") +
              "Keep it, or change it in Tally.",
          })),
        );
      }
      const twin = this.#earlierTwin(draft.company, inspection, OPEN_OR_POSTED, id);
      const messages = twin ? [...inspection.messages, twin] : inspection.messages;
      if (!this.deps.drafts.edit(id, request.revision, inspection.after, messages)) {
        throw new ChangeError(409, STALE);
      }
      return this.#require(id).draft;
    });
  }

  /** Run at start, before anything is served: what was in flight when the app stopped. */
  recover(): void {
    const { drafts, log } = this.deps;
    for (const { draft } of drafts.withStatus("posting")) {
      this.#finish(draft.id, "posting", "unknown", result(false, UNKNOWN));
    }
    for (const { draft } of drafts.withStatus("approved")) {
      const message = "The app stopped before posting this. Nothing was sent to Tally.";
      if (drafts.move(draft.id, "approved", "failed", { result: result(false, message) })) {
        log.record(drafts.require(draft.id), "failed", message);
      }
    }
  }

  /**
   * Looks up every unknown draft, or one, without anyone asking. Each look-up starts with a small
   * status request, so nothing larger is sent while Tally is not answering.
   */
  resolveUnknown(id?: string): Promise<void> {
    return this.#queue(async () => {
      for (const stored of this.deps.drafts.withStatus("unknown")) {
        if (id !== undefined && stored.draft.id !== id) continue;
        // Already looked up and absent: searching all the books again and again would only
        // slow Tally. It is checked once more when the user approves or rejects it.
        if (stored.draft.tallyResult?.notInTally) continue;
        if (Date.now() < this.#quietUntil) return;
        try {
          await this.deps.tally().client.status();
        } catch (failure) {
          if (!(failure instanceof TallyError)) throw failure;
          return;
        }
        try {
          await this.#settle(stored);
          this.#quietFor = QUIET_MS;
        } catch (failure) {
          if (!(failure instanceof TallyError)) throw failure;
          if (stillWorking(failure)) {
            this.#quietUntil = Date.now() + this.#quietFor;
            this.#quietFor = Math.min(this.#quietFor * 2, MAX_QUIET_MS);
          }
          return;
        }
      }
    });
  }
}

/** `DraftEditRequest` after parsing: rupee amounts have become paise. */
export type DraftEditRequestParsed = { revision: number } & (
  | { target: "voucher"; after: Voucher }
  | { target: "ledger"; after: Ledger }
  | { target: "stock_item"; after: StockItem }
);

const refused = (message: string): ChangeOutcome => ({
  status: "refused",
  messages: [{ level: "error", message }],
});

const refusal = (messages: readonly ValidationMessage[]): ChangeError => {
  const errors = messages.filter((m) => m.level === "error").map((m) => m.message);
  return new ChangeError(422, errors[0] ?? "Check the entry.", errors);
};

function result(
  ok: boolean,
  message: string,
  ids: { tallyId?: string | undefined; voucherNumber?: string | undefined } = {},
): TallyResult {
  return {
    ok,
    message,
    ...(ids.tallyId ? { tallyId: ids.tallyId } : {}),
    ...(ids.voucherNumber ? { voucherNumber: ids.voucherNumber } : {}),
  };
}

const notThere = (): TallyResult => ({ ok: false, message: NOT_THERE, notInTally: true });

const TOO_LONG =
  "The narration is too long once the name or team ID from the settings is added to it. " +
  `Keep both within ${TEXT_MAX_LENGTH} characters together.`;

/** The request with the user's narration suffix, or `null` if that makes it too long. */
function signed(request: ChangeRequest, suffix: string): ChangeRequest | null {
  if (request.target !== "voucher" || request.operation === "delete") return request;
  const narration = withNarrationSuffix(request.after.narration, suffix);
  if (narration === undefined || narration === request.after.narration) return request;
  if (narration.length > TEXT_MAX_LENGTH) return null;
  return { ...request, after: { ...request.after, narration } };
}

/** How an entry read from Tally is shown beside a draft. */
const compared = (v: VoucherDetail): ComparedVoucher => ({
  type: v.voucher?.type ?? v.voucherTypeName,
  date: v.date,
  ...(v.narration === "" ? {} : { narration: v.narration }),
  ...(v.voucherNumber === "" ? {} : { voucherNumber: v.voucherNumber }),
  ...(v.reference === "" ? {} : { reference: v.reference }),
  // An invoice with stock keeps its item ledgers in `items`, not among the lines.
  ...(v.voucher?.items ? { lines: v.voucher.lines, items: v.voucher.items } : { lines: v.lines }),
  ...(v.voucher?.party ? { party: v.voucher.party } : {}),
  ...(v.voucher?.referenceDate ? { referenceDate: v.voucher.referenceDate } : {}),
});

const ledgerOf = (value: Draft["after"]): Ledger => {
  if (value === null || !("group" in value) || value.group === undefined) {
    throw new Error("Not a ledger.");
  }
  return value as Ledger;
};

/** The request a draft stands for, optionally with an edited entry. */
function requestOf(stored: StoredDraft, edited?: Entry): ChangeRequest {
  const { draft, entryDate } = stored;
  const { company, operation } = draft;
  const targetId = draft.targetId ?? "";
  const date = entryDate === null ? {} : { date: entryDate };
  const after = edited ?? draft.after;
  if (draft.target === "voucher") {
    if (operation === "delete") {
      return { target: "voucher", operation, company, targetId, ...date };
    }
    const voucher = VoucherSchema.parse(after);
    return operation === "create"
      ? { target: "voucher", operation, company, after: voucher }
      : { target: "voucher", operation, company, targetId, ...date, after: voucher };
  }
  if (draft.target === "stock_item") {
    if (operation === "delete") return { target: "stock_item", operation, company, targetId };
    const item = StockItemSchema.parse(after);
    return operation === "create"
      ? { target: "stock_item", operation, company, after: item }
      : { target: "stock_item", operation, company, targetId, after: item };
  }
  if (operation === "delete") return { target: "ledger", operation, company, targetId };
  const ledger = LedgerSchema.parse(after);
  return operation === "create"
    ? { target: "ledger", operation, company, after: ledger }
    : { target: "ledger", operation, company, targetId, after: ledger };
}

const STOCK_FIELDS = [
  ["group", "stock group"],
  ["unit", "unit"],
  ["supplyType", "type of supply"],
  ["hsn", "HSN code"],
  ["hsnDescription", "HSN description"],
  ["taxability", "taxability"],
  ["gstRate", "GST rate"],
  ["opening", "opening stock"],
] as const;

const PARTY_FIELDS = [
  ["state", "party's state"],
  ["gstin", "party's GSTIN"],
  ["registrationType", "party's GST registration type"],
  ["placeOfSupply", "place of supply"],
] as const;

/**
 * The page sends the whole entry and leaves out what the user emptied. What would be kept or filled
 * in again all the same is named here, so that it never happens silently. Ledgers differ: they
 * always have kept what is left out.
 */
function droppedFields(draft: Draft, edited: Entry, result: Entry): string[] {
  if (draft.target === "stock_item") {
    const held = draft.before;
    const now = edited as StockItem;
    if (!held) return [];
    const nonTaxable = now.taxability !== undefined && now.taxability !== "taxable";
    return STOCK_FIELDS.filter(
      ([key]) =>
        held[key] !== undefined && now[key] === undefined && !(key === "gstRate" && nonTaxable),
    ).map(([, what]) => what);
  }
  if (draft.target !== "voucher") return [];
  const now = (edited as Voucher).party;
  if (!now) return [];
  const same = (party: Voucher["party"] | undefined): boolean =>
    party !== undefined && loose(party.ledger) === loose(now.ledger);
  // On a change to the same party Tally clears what is left out, so that is the user's choice.
  if (same(draft.before?.party)) return [];
  // A new entry or party is filled in from the ledger again, if the ledger has it.
  const shown = draft.after?.party;
  const filled = (result as Voucher).party;
  if (!same(shown)) return [];
  return PARTY_FIELDS.filter(
    ([key]) => now[key] === undefined && shown?.[key] !== undefined && filled?.[key] !== undefined,
  ).map(([, what]) => what);
}

/** Totals alone do not tell two stock invoices apart. */
const stockSignature = (v: Voucher): string =>
  (v.items ?? [])
    .map((i) => `${loose(i.item)} ${i.quantity} ${i.amountPaise}`)
    .toSorted()
    .join("\n");

/** Whether `request` asks again for what an unfinished draft already holds. */
function sameRequest(draft: Draft, request: ChangeRequest): boolean {
  if (
    draft.company !== request.company ||
    draft.target !== request.target ||
    draft.operation !== request.operation
  ) {
    return false;
  }
  if (request.operation !== "create" && draft.targetId) {
    if (loose(draft.targetId) !== loose(request.targetId)) return false;
  }
  if (request.operation === "delete" || draft.after === null) return true;
  if (draft.target === "voucher" && request.target === "voucher") {
    const a = draft.after;
    const b = request.after;
    return (
      a.date === b.date &&
      (a.narration ?? "") === (b.narration ?? "") &&
      (a.reference ?? "") === (b.reference ?? "") &&
      signature(ledgerPostings(a)) === signature(ledgerPostings(b)) &&
      stockSignature(a) === stockSignature(b)
    );
  }
  if (draft.target !== "voucher" && request.target !== "voucher") {
    return loose(draft.after.name) === loose(request.after.name);
  }
  return false;
}
