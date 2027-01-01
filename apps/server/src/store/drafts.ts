/** Drafts in SQLite. Every status change names the status it expects, so it happens only once. */
import type { Database, SQLQueryBindings } from "bun:sqlite";

import {
  canTransition,
  DraftSchema,
  type Draft,
  type DraftListQuery,
  type DraftStatus,
  type Ledger,
  type LockedLedger,
  type Mode,
  type TallyResult,
  type ValidationMessage,
  type Voucher,
} from "@otm/shared";

/** A draft with what the server keeps beside the shared form. */
export interface StoredDraft {
  draft: Draft;
  alterId: number | null;
  entryDate: string | null;
  tallyKey: string | null;
  mode: Mode;
  approvedBy: string | null;
}

export interface NewDraft {
  company: string;
  target: "voucher" | "ledger";
  operation: Draft["operation"];
  targetId: string | null;
  originClient: string;
  messages: ValidationMessage[];
  before: Voucher | Ledger | null;
  after: Voucher | Ledger | null;
  alterId: number | null;
  entryDate: string | null;
  tallyKey: string | null;
  mode: Mode;
  locked: LockedLedger[];
}

export interface StatusChange {
  result?: TallyResult;
  approvedBy?: string;
  mode?: Mode;
}

interface Row {
  id: string;
  company: string;
  target: string;
  operation: string;
  target_id: string | null;
  status: string;
  revision: number;
  origin_client: string;
  created_at: string;
  updated_at: string;
  validation_messages: string;
  tally_result: string | null;
  before: string | null;
  after: string | null;
  alter_id: number | null;
  entry_date: string | null;
  tally_key: string | null;
  mode: Mode;
  approved_by: string | null;
  locked_ledgers: string | null;
}

const FINISHED = "status IN ('posted', 'rejected', 'failed')";

const json = (value: unknown): string | null => (value === null ? null : JSON.stringify(value));
const parsed = (value: string | null): unknown => (value === null ? null : JSON.parse(value));

function fromRow(row: Row): StoredDraft {
  return {
    draft: DraftSchema.parse({
      id: row.id,
      company: row.company,
      target: row.target,
      operation: row.operation,
      targetId: row.target_id,
      status: row.status,
      revision: row.revision,
      originClient: row.origin_client,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      validationMessages: parsed(row.validation_messages),
      tallyResult: parsed(row.tally_result),
      before: parsed(row.before),
      after: parsed(row.after),
      ...(row.locked_ledgers === null ? {} : { lockedLedgers: parsed(row.locked_ledgers) }),
    }),
    alterId: row.alter_id,
    entryDate: row.entry_date,
    tallyKey: row.tally_key,
    mode: row.mode,
    approvedBy: row.approved_by,
  };
}

export class DraftStore {
  constructor(private readonly db: Database) {}

  /** The new draft's id is also the request id kept in Tally. */
  insert(draft: NewDraft): StoredDraft {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    this.db
      .query(
        "INSERT INTO drafts (id, company, target, operation, target_id, status, revision, " +
          "origin_client, created_at, updated_at, validation_messages, before, after, alter_id, " +
          "entry_date, tally_key, mode, locked_ledgers) " +
          "VALUES (?, ?, ?, ?, ?, 'draft', 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        id,
        draft.company,
        draft.target,
        draft.operation,
        draft.targetId,
        draft.originClient,
        now,
        now,
        JSON.stringify(draft.messages),
        json(draft.before),
        json(draft.after),
        draft.alterId,
        draft.entryDate,
        draft.tallyKey,
        draft.mode,
        draft.locked.length > 0 ? JSON.stringify(draft.locked) : null,
      );
    return this.require(id);
  }

  get(id: string): StoredDraft | null {
    const row = this.db.query<Row, [string]>("SELECT * FROM drafts WHERE id = ?").get(id);
    return row ? fromRow(row) : null;
  }

  require(id: string): StoredDraft {
    const found = this.get(id);
    if (!found) throw new Error(`Draft ${id} is missing.`);
    return found;
  }

  list(query: DraftListQuery): { drafts: Draft[]; total: number } {
    const where: string[] = [];
    const values: SQLQueryBindings[] = [];
    const statuses = [...(query.statuses ?? []), ...(query.status ? [query.status] : [])];
    if (statuses.length > 0) {
      where.push(`status IN (${statuses.map(() => "?").join(", ")})`);
      values.push(...statuses);
    }
    if (query.company !== undefined) {
      where.push("company = ?");
      values.push(query.company);
    }
    const filter = where.length > 0 ? ` WHERE ${where.join(" AND ")}` : "";
    const total = this.db
      .query<{ n: number }, SQLQueryBindings[]>(`SELECT COUNT(*) AS n FROM drafts${filter}`)
      .get(...values);
    const rows = this.db
      .query<Row, SQLQueryBindings[]>(
        `SELECT * FROM drafts${filter} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`,
      )
      .all(...values, query.limit, query.offset);
    return { drafts: rows.map((r) => fromRow(r).draft), total: total?.n ?? 0 };
  }

  withStatus(status: DraftStatus): StoredDraft[] {
    return this.db
      .query<Row, [string]>("SELECT * FROM drafts WHERE status = ? ORDER BY created_at, rowid")
      .all(status)
      .map(fromRow);
  }

  /**
   * Voucher creates for this company and date that are still open, or were posted since `since`.
   * Rejected and failed ones never reached Tally.
   */
  recentCreates(company: string, date: string, since: string): StoredDraft[] {
    return this.db
      .query<Row, [string, string, string]>(
        "SELECT * FROM drafts WHERE company = ? AND target = 'voucher' AND operation = 'create' " +
          "AND json_extract(after, '$.date') = ? " +
          "AND (status IN ('draft', 'approved', 'posting', 'unknown') " +
          "OR (status = 'posted' AND updated_at >= ?)) ORDER BY created_at, rowid",
      )
      .all(company, date, since)
      .map(fromRow);
  }

  /** A deletion of this entry that still waits for the user. */
  waitingDelete(
    company: string,
    target: "voucher" | "ledger",
    tallyKey: string,
  ): StoredDraft | null {
    const row = this.db
      .query<Row, [string, string, string]>(
        "SELECT * FROM drafts WHERE status = 'draft' AND company = ? AND target = ? " +
          "AND operation = 'delete' AND tally_key = ? ORDER BY created_at DESC, rowid DESC LIMIT 1",
      )
      .get(company, target, tallyKey);
    return row ? fromRow(row) : null;
  }

  countPending(): number {
    return this.#count("draft");
  }

  countUnknown(): number {
    return this.#count("unknown");
  }

  #count(status: DraftStatus): number {
    const row = this.db
      .query<{ n: number }, [string]>("SELECT COUNT(*) AS n FROM drafts WHERE status = ?")
      .get(status);
    return row?.n ?? 0;
  }

  /** `false` when the draft is no longer in `from` (or at `revision`): someone else got there. */
  move(
    id: string,
    from: DraftStatus,
    to: DraftStatus,
    change: StatusChange = {},
    revision?: number,
  ): boolean {
    if (!canTransition(from, to)) throw new Error(`A draft cannot go from ${from} to ${to}.`);
    const { changes } = this.db
      .query(
        "UPDATE drafts SET status = ?1, updated_at = ?2, " +
          "tally_result = COALESCE(?3, tally_result), approved_by = COALESCE(?4, approved_by), " +
          "mode = COALESCE(?5, mode) " +
          "WHERE id = ?6 AND status = ?7 AND (?8 IS NULL OR revision = ?8)",
      )
      .run(
        to,
        new Date().toISOString(),
        change.result ? JSON.stringify(change.result) : null,
        change.approvedBy ?? null,
        change.mode ?? null,
        id,
        from,
        revision ?? null,
      );
    return changes === 1;
  }

  /** Notes what was last seen in Tally, without changing the status. */
  setResult(id: string, result: TallyResult): void {
    this.db
      .query("UPDATE drafts SET tally_result = ?, updated_at = ? WHERE id = ?")
      .run(JSON.stringify(result), new Date().toISOString(), id);
  }

  setMessages(id: string, messages: ValidationMessage[]): void {
    this.db
      .query("UPDATE drafts SET validation_messages = ? WHERE id = ? AND status = 'draft'")
      .run(JSON.stringify(messages), id);
  }

  /** Stores an edit and raises the revision, if the draft is still as the user saw it. */
  edit(
    id: string,
    revision: number,
    after: Voucher | Ledger,
    messages: ValidationMessage[],
  ): boolean {
    const { changes } = this.db
      .query(
        "UPDATE drafts SET after = ?, validation_messages = ?, revision = revision + 1, " +
          "updated_at = ? WHERE id = ? AND status = 'draft' AND revision = ?",
      )
      .run(JSON.stringify(after), JSON.stringify(messages), new Date().toISOString(), id, revision);
    return changes === 1;
  }

  /** Finished drafts hold copies of entries, so they are cleaned up with the log. */
  deleteFinishedBefore(at: string): void {
    this.db.query(`DELETE FROM drafts WHERE ${FINISHED} AND updated_at < ?`).run(at);
  }

  deleteFinished(ids: readonly string[]): void {
    const remove = this.db.query(`DELETE FROM drafts WHERE ${FINISHED} AND id = ?`);
    for (const id of ids) remove.run(id);
  }

  deleteAllFinished(): void {
    this.db.query(`DELETE FROM drafts WHERE ${FINISHED}`).run();
  }
}
