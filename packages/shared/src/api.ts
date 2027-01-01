/**
 * HTTP API between the background process and the web page.
 *
 * Login: the app opens the browser at `/#code=<code>`, with a code that works once and expires
 * quickly. The page sends it to POST /api/session, which sets an HttpOnly, SameSite=Strict cookie.
 * Every /api route except /api/health and /api/session returns 401 without that cookie. MCP uses
 * its own token, which is never accepted on /api.
 *
 * When a PIN is set, anything that weakens protection or removes evidence needs it (HTTP 403
 * without it): approving, deleting log entries, shortening log retention, showing sensitive
 * details, allowing changes to any entry, a mode that allows more (for all or one company) and a
 * new Tally address.
 *
 * Editing and approving name the draft `revision` the user saw. If the draft has changed since,
 * the answer is HTTP 409 with `ApiError` and nothing happens.
 *
 * GET    /api/health              HealthResponse
 * GET    /api/session             SessionResponse
 * POST   /api/session             SessionRequest -> SessionResponse (and the cookie)
 * GET    /api/status              StatusResponse
 * GET    /api/companies           CompaniesResponse
 * GET    /api/ledgers             MasterSearchQuery -> LedgerListResponse
 * GET    /api/groups              MasterSearchQuery -> GroupListResponse
 * GET    /api/stock-items         MasterSearchQuery -> StockItemListResponse
 * GET    /api/stock-groups        MasterSearchQuery -> StockGroupListResponse
 * GET    /api/units               MasterSearchQuery -> UnitListResponse
 * GET    /api/drafts              DraftListQuery -> DraftListResponse
 * GET    /api/drafts/:id          DraftResponse
 * GET    /api/drafts/:id/duplicates -> DuplicatesResponse (entries that look like this one)
 * PUT    /api/drafts/:id          DraftEditRequest -> DraftResponse
 * POST   /api/drafts/:id/approve  ApproveRequest -> DraftResponse
 * POST   /api/drafts/:id/reject   RejectRequest -> DraftResponse
 * GET    /api/log                 LogListQuery -> LogListResponse
 * POST   /api/log/delete          LogDeleteRequest -> LogDeleteResponse
 * GET    /api/settings            Settings
 * PUT    /api/settings            SettingsUpdate -> Settings
 * PUT    /api/settings/pin        PinRequest -> Settings
 * POST   /api/settings/pin/reset  -> Settings, after Windows confirms the user; replies only then
 * POST   /api/settings/pin/reset/seen -> Settings
 * GET    /api/connect             ConnectClientsResponse
 * POST   /api/connect/:id         ConnectActionResponse
 * DELETE /api/connect/:id         ConnectActionResponse
 * POST   /api/connect/:id/test    -> ConnectTestResponse (200 also when the test fails)
 * GET    /api/notes               NoteListQuery -> NoteListResponse
 * POST   /api/notes               NoteCreateRequest -> NoteResponse (accepted at once)
 * PUT    /api/notes/:id           NoteUpdateRequest -> NoteResponse
 * POST   /api/notes/:id/accept    -> NoteResponse (a suggestion from an AI)
 * DELETE /api/notes/:id           NoteDeleteResponse (also rejects a suggestion)
 * GET    /api/update              UpdateStatus
 * PUT    /api/update              UpdatePreferences -> UpdateStatus
 * POST   /api/update/check        -> UpdateStatus (looks, and downloads with automatic updates on)
 * POST   /api/update/now          -> UpdateStatus (downloads if needed, installs, restarts)
 * POST   /api/update/editing      -> UpdateStatus (send every minute while a form has unsaved
 *                                 changes, so that an update does not restart the program then)
 */
import { z } from "zod";

import { DraftSchema, DraftStatusSchema, OperationSchema } from "./draft.ts";
import { LedgerInputSchema } from "./ledger.ts";
import { LogEntrySchema } from "./log.ts";
import { NoteSchema, NoteTextSchema } from "./note.ts";
import { ModeSchema, TallyAddressSchema } from "./settings.ts";
import { StockItemInputSchema } from "./stock.ts";
import {
  IsoDateSchema,
  VoucherInputSchema,
  VoucherItemSchema,
  VoucherLineSchema,
  VoucherPartySchema,
} from "./voucher.ts";

export const ApiErrorSchema = z.object({
  error: z.object({ message: z.string(), details: z.array(z.string()).optional() }),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const HealthResponseSchema = z.object({ ok: z.literal(true), version: z.string() });
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const SessionRequestSchema = z.strictObject({
  /** The one-time code from the address the app opened. */
  code: z
    .string()
    .regex(/^[A-Za-z0-9_-]{32,128}$/, "This sign-in link is not valid. Open the page again."),
});
export type SessionRequest = z.infer<typeof SessionRequestSchema>;

export const SessionResponseSchema = z.object({ signedIn: z.boolean() });
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

/** That a forgotten approval PIN was reset after Windows confirmed the user. */
export const PinResetRecordSchema = z.object({
  at: z.iso.datetime(),
  directWriteTurnedOff: z.boolean(),
  /** The notice on the web page was read. */
  seen: z.boolean(),
});
export type PinResetRecord = z.infer<typeof PinResetRecordSchema>;

export const StatusResponseSchema = z.object({
  version: z.string(),
  tally: TallyAddressSchema.extend({ connected: z.boolean(), message: z.string() }),
  openCompanies: z.array(z.string()),
  mode: ModeSchema,
  pendingDrafts: z.int().nonnegative(),
  /** `null` when unknown, for example with no company open. The server always sends it. */
  educationMode: z.boolean().nullable().optional(),
  /** Drafts whose outcome is `unknown`. The server always sends it. */
  needsCheck: z.int().nonnegative().optional(),
  /** The last PIN reset; `null` if there never was one. The server always sends it. */
  pinReset: PinResetRecordSchema.nullable().optional(),
});
export type StatusResponse = z.infer<typeof StatusResponseSchema>;

export const CompanySchema = z.object({
  name: z.string(),
  open: z.boolean(),
  effectiveMode: ModeSchema,
  overrideMode: ModeSchema.nullable(),
});
export type Company = z.infer<typeof CompanySchema>;

export const CompaniesResponseSchema = z.object({ companies: z.array(CompanySchema) });
export type CompaniesResponse = z.infer<typeof CompaniesResponseSchema>;

const limit = z.coerce.number().int().min(1).max(200).default(50);
const offset = z.coerce.number().int().min(0).default(0);

export const DraftListQuerySchema = z.object({
  status: DraftStatusSchema.optional(),
  /** Several statuses, separated by commas: `posted,rejected,failed`. */
  statuses: z
    .string()
    .transform((value) => value.split(","))
    .pipe(z.array(DraftStatusSchema))
    .optional(),
  company: z.string().optional(),
  limit,
  offset,
});
export type DraftListQuery = z.infer<typeof DraftListQuerySchema>;

export const DraftListResponseSchema = z.object({
  drafts: z.array(DraftSchema),
  total: z.int().nonnegative(),
});
export type DraftListResponse = z.infer<typeof DraftListResponseSchema>;

export const DraftResponseSchema = z.object({ draft: DraftSchema });
export type DraftResponse = z.infer<typeof DraftResponseSchema>;

/** An entry that looks like a draft, for showing beside it. Lines are as Tally or we hold them. */
export const ComparedVoucherSchema = z.object({
  /** One of our voucher types, or the name of the voucher type in Tally. */
  type: z.string(),
  date: IsoDateSchema,
  narration: z.string().optional(),
  voucherNumber: z.string().optional(),
  reference: z.string().optional(),
  party: VoucherPartySchema.optional(),
  referenceDate: IsoDateSchema.optional(),
  lines: z.array(VoucherLineSchema),
  items: z.array(VoucherItemSchema).optional(),
});
export type ComparedVoucher = z.infer<typeof ComparedVoucherSchema>;

export const DuplicateMatchSchema = z.discriminatedUnion("source", [
  z.object({
    source: z.literal("tally"),
    voucher: ComparedVoucherSchema,
    /** Our request that posted this entry, if one of the recent ones did. */
    draftId: z.string().optional(),
    originClient: z.string().optional(),
  }),
  z.object({
    source: z.literal("draft"),
    voucher: ComparedVoucherSchema,
    draftId: z.string(),
    originClient: z.string(),
    status: DraftStatusSchema,
  }),
]);
export type DuplicateMatch = z.infer<typeof DuplicateMatchSchema>;

export const DuplicatesResponseSchema = z.object({
  matches: z.array(DuplicateMatchSchema),
  /** Matches in Tally that are not listed, when there are very many. */
  more: z.int().nonnegative(),
  /** Why Tally could not be looked at; `matches` then holds only our own requests. */
  problem: z.string().optional(),
});
export type DuplicatesResponse = z.infer<typeof DuplicatesResponseSchema>;

/** The draft revision the user was looking at. */
const revision = z.int().min(1);

/** The user's corrected entry. Parsing turns rupee amounts into paise. */
export const DraftEditRequestSchema = z.discriminatedUnion("target", [
  z.object({ target: z.literal("voucher"), revision, after: VoucherInputSchema }),
  z.object({ target: z.literal("ledger"), revision, after: LedgerInputSchema }),
  z.object({ target: z.literal("stock_item"), revision, after: StockItemInputSchema }),
]);
export type DraftEditRequest = z.input<typeof DraftEditRequestSchema>;

const pin = z.string().regex(/^\d{4,8}$/, "The PIN is 4 to 8 digits.");

export const ApproveRequestSchema = z.object({ revision, pin: pin.optional() });
export type ApproveRequest = z.infer<typeof ApproveRequestSchema>;

export const RejectRequestSchema = z.object({ reason: z.string().trim().max(500).optional() });
export type RejectRequest = z.infer<typeof RejectRequestSchema>;

export const LogListQuerySchema = z.object({
  company: z.string().optional(),
  /** First and last day, both included, in this PC's time. */
  from: IsoDateSchema.optional(),
  to: IsoDateSchema.optional(),
  operation: OperationSchema.optional(),
  outcome: LogEntrySchema.shape.outcome.optional(),
  limit,
  offset,
});
export type LogListQuery = z.infer<typeof LogListQuerySchema>;

export const LogListResponseSchema = z.object({
  entries: z.array(LogEntrySchema),
  total: z.int().nonnegative(),
});
export type LogListResponse = z.infer<typeof LogListResponseSchema>;

/** Delete chosen entries, everything older than a time, or everything. Exactly one. */
export const LogDeleteRequestSchema = z.union([
  z.strictObject({ ids: z.array(z.string()).min(1), pin: pin.optional() }),
  z.strictObject({ before: z.iso.datetime(), pin: pin.optional() }),
  z.strictObject({ all: z.literal(true), pin: pin.optional() }),
]);
export type LogDeleteRequest = z.infer<typeof LogDeleteRequestSchema>;

export const LogDeleteResponseSchema = z.object({
  deleted: z.int().nonnegative(),
  /** Set when something could not be removed, for the user to read. */
  message: z.string().optional(),
});
export type LogDeleteResponse = z.infer<typeof LogDeleteResponseSchema>;

/** Set, change or (with `newPin: null`) remove the approval PIN. */
export const PinRequestSchema = z.object({ currentPin: pin.optional(), newPin: pin.nullable() });
export type PinRequest = z.infer<typeof PinRequestSchema>;

export const ConnectClientSchema = z.object({
  id: z.string(),
  name: z.string(),
  installed: z.boolean(),
  connected: z.boolean(),
  /** `false`: show `steps` for the user to follow by hand. */
  canAutoConnect: z.boolean(),
  steps: z.array(z.string()),
  /** Connected, but to an old location of the program: offer to connect again. */
  needsRepair: z.boolean().optional(),
  /** The AI app must be restarted, or reloaded, before it sees a change. */
  restartNeeded: z.boolean().optional(),
  /** How to restart it, in plain words. */
  restartHint: z.string().optional(),
  /** Something the user should know, such as a settings file that cannot be read. */
  problem: z.string().optional(),
  /** Text to copy into the app's settings by hand, several lines. */
  snippet: z.string().optional(),
});
export type ConnectClient = z.infer<typeof ConnectClientSchema>;

export const ConnectClientsResponseSchema = z.object({ clients: z.array(ConnectClientSchema) });
export type ConnectClientsResponse = z.infer<typeof ConnectClientsResponseSchema>;

export const ConnectActionResponseSchema = z.object({
  client: ConnectClientSchema,
  message: z.string(),
  backupPath: z.string().nullable(),
});
export type ConnectActionResponse = z.infer<typeof ConnectActionResponseSchema>;

/** "Test it": whether an AI app's way to Tally works. `message` says what is wrong and what to do. */
export const ConnectTestResponseSchema = z.object({ ok: z.boolean(), message: z.string() });
export type ConnectTestResponse = z.infer<typeof ConnectTestResponseSchema>;

/** Without `company`, the notes of every company. */
export const NoteListQuerySchema = z.object({ company: z.string().optional() });
export type NoteListQuery = z.infer<typeof NoteListQuerySchema>;

export const NoteListResponseSchema = z.object({ notes: z.array(NoteSchema) });
export type NoteListResponse = z.infer<typeof NoteListResponseSchema>;

export const NoteResponseSchema = z.object({ note: NoteSchema });
export type NoteResponse = z.infer<typeof NoteResponseSchema>;

export const NoteCreateRequestSchema = z.strictObject({
  company: z.string().min(1).max(200),
  text: NoteTextSchema,
});
export type NoteCreateRequest = z.infer<typeof NoteCreateRequestSchema>;

export const NoteUpdateRequestSchema = z.strictObject({ text: NoteTextSchema });
export type NoteUpdateRequest = z.infer<typeof NoteUpdateRequestSchema>;

export const NoteDeleteResponseSchema = z.object({ deleted: z.literal(true) });
export type NoteDeleteResponse = z.infer<typeof NoteDeleteResponseSchema>;

/** For the pickers while editing an entry. An empty `query` lists from the start of the alphabet. */
export const MasterSearchQuerySchema = z.object({
  company: z.string().min(1).max(200),
  query: z.string().max(200).default(""),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type MasterSearchQuery = z.infer<typeof MasterSearchQuerySchema>;

/** Best matches first. */
export const LedgerListResponseSchema = z.object({
  ledgers: z.array(z.object({ name: z.string(), group: z.string() })),
});
export type LedgerListResponse = z.infer<typeof LedgerListResponseSchema>;

export const GroupListResponseSchema = z.object({
  groups: z.array(z.object({ name: z.string(), parent: z.string() })),
});
export type GroupListResponse = z.infer<typeof GroupListResponseSchema>;

/** Best matches first. `group` and `unit` are absent when the item has none. */
export const StockItemListResponseSchema = z.object({
  items: z.array(
    z.object({ name: z.string(), group: z.string().optional(), unit: z.string().optional() }),
  ),
});
export type StockItemListResponse = z.infer<typeof StockItemListResponseSchema>;

/** `parent` is empty for a primary stock group. */
export const StockGroupListResponseSchema = GroupListResponseSchema;
export type StockGroupListResponse = GroupListResponse;

export const UnitListResponseSchema = z.object({
  units: z.array(z.object({ name: z.string() })),
});
export type UnitListResponse = z.infer<typeof UnitListResponseSchema>;

export const UpdateStateSchema = z.enum([
  "not_checked",
  "checking",
  "up_to_date",
  /** Automatic updates are off and there is a newer version. */
  "available",
  "downloading",
  /** Downloaded and checked. Installed when nothing is being posted or edited. */
  "ready",
  /** The program is about to stop and start again. */
  "installing",
  "failed",
]);
export type UpdateState = z.infer<typeof UpdateStateSchema>;

export const UpdateStatusSchema = z.object({
  /** `false` from source or for a copy that was not installed. */
  supported: z.boolean(),
  state: UpdateStateSchema,
  currentVersion: z.string(),
  newVersion: z.string().nullable(),
  /** Of the new version when there is one, else of this one. */
  releaseNotesUrl: z.string(),
  /** Plain English, ready to show. */
  message: z.string(),
  checkedAt: z.iso.datetime().nullable(),
  autoUpdate: z.boolean(),
  startAtLogin: z.boolean(),
});
export type UpdateStatus = z.infer<typeof UpdateStatusSchema>;

export const UpdatePreferencesSchema = z.strictObject({
  autoUpdate: z.boolean().optional(),
  startAtLogin: z.boolean().optional(),
});
export type UpdatePreferences = z.infer<typeof UpdatePreferencesSchema>;
