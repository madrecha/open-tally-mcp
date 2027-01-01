import { z } from "zod";

import { LedgerSchema } from "./ledger.ts";
import { StockItemSchema } from "./stock.ts";
import { VoucherSchema } from "./voucher.ts";

export const OperationSchema = z.enum(["create", "alter", "delete"]);
export type Operation = z.infer<typeof OperationSchema>;

export const TargetSchema = z.enum(["voucher", "ledger", "stock_item"]);
export type Target = z.infer<typeof TargetSchema>;

export const DraftStatusSchema = z.enum([
  "draft",
  "approved",
  "posting",
  "posted",
  "rejected",
  "failed",
  "unknown",
]);
export type DraftStatus = z.infer<typeof DraftStatusSchema>;

/** `unknown`: Tally stopped answering during a post. Look for the entry before posting again. */
const TRANSITIONS: Readonly<Record<DraftStatus, readonly DraftStatus[]>> = {
  draft: ["approved", "rejected", "failed"],
  approved: ["posting", "rejected", "failed"],
  // Back to `draft` when Direct Write is switched off before anything was sent.
  posting: ["posted", "failed", "unknown", "draft"],
  unknown: ["posted", "failed", "posting"],
  posted: [],
  rejected: [],
  failed: [],
};

export function allowedTransitions(from: DraftStatus): readonly DraftStatus[] {
  return TRANSITIONS[from];
}

export function canTransition(from: DraftStatus, to: DraftStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** The `field` of a warning that another entry or request looks the same. */
export const DUPLICATE_FIELD = "duplicate";

export const ValidationMessageSchema = z.object({
  level: z.enum(["error", "warning"]),
  message: z.string(),
  field: z.string().optional(),
});
export type ValidationMessage = z.infer<typeof ValidationMessageSchema>;

export const TallyResultSchema = z.object({
  ok: z.boolean(),
  message: z.string(),
  /** Tally's identifier of the entry, when known. */
  tallyId: z.string().optional(),
  voucherNumber: z.string().optional(),
  /**
   * On an `unknown` draft: Tally has since been looked at and the change is not there, so nothing
   * was saved. Absent while that is still not known.
   */
  notInTally: z.boolean().optional(),
});
export type TallyResult = z.infer<typeof TallyResultSchema>;

/** A line that must be sent back exactly as it is. */
export const LockedLedgerSchema = z.object({
  ledger: z.string(),
  reason: z.string().optional(),
  /** Its place in `before.lines`, from 0: a ledger can be on more than one line. */
  line: z.int().nonnegative().optional(),
});
export type LockedLedger = z.infer<typeof LockedLedgerSchema>;

const draftShape = {
  id: z.string().min(1),
  company: z.string().min(1),
  operation: OperationSchema,
  /** Tally's identifier (or the ledger's or stock item's name) of the existing entry. `null` for a create. */
  targetId: z.string().nullable(),
  status: DraftStatusSchema,
  /** Starts at 1 and goes up each time the content is edited. Approval names the one it saw. */
  revision: z.int().min(1),
  originClient: z.string(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  validationMessages: z.array(ValidationMessageSchema),
  tallyResult: TallyResultSchema.nullable(),
  /** On a change to a voucher: lines the page should show as fixed. */
  lockedLedgers: z.array(LockedLedgerSchema).optional(),
};

/** A change waiting for, or gone through, approval. */
export const DraftSchema = z
  .discriminatedUnion("target", [
    z.object({
      ...draftShape,
      target: z.literal("voucher"),
      before: VoucherSchema.nullable(),
      after: VoucherSchema.nullable(),
    }),
    z.object({
      ...draftShape,
      target: z.literal("ledger"),
      before: LedgerSchema.nullable(),
      after: LedgerSchema.nullable(),
    }),
    z.object({
      ...draftShape,
      target: z.literal("stock_item"),
      before: StockItemSchema.nullable(),
      after: StockItemSchema.nullable(),
    }),
  ])
  .superRefine((draft, ctx) => {
    const needsBefore = draft.operation !== "create";
    const needsAfter = draft.operation !== "delete";
    if ((draft.before !== null) !== needsBefore) {
      const message = `"before" is wrong for ${draft.operation}.`;
      ctx.addIssue({ code: "custom", message, path: ["before"] });
    }
    if ((draft.after !== null) !== needsAfter) {
      const message = `"after" is wrong for ${draft.operation}.`;
      ctx.addIssue({ code: "custom", message, path: ["after"] });
    }
  });
export type Draft = z.infer<typeof DraftSchema>;
