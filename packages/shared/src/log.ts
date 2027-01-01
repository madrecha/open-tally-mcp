import { z } from "zod";

import { OperationSchema, TargetSchema } from "./draft.ts";
import { EntrySchema } from "./entry.ts";
import { ModeSchema } from "./settings.ts";

export const LogEntrySchema = z.object({
  id: z.string().min(1),
  at: z.iso.datetime(),
  company: z.string(),
  operation: OperationSchema,
  target: TargetSchema,
  draftId: z.string().nullable(),
  originClient: z.string(),
  /** The mode in force when the change was made. */
  mode: ModeSchema,
  /** Who approved it in the web page; `null` in Direct Write. */
  approvedBy: z.string().nullable(),
  /** `rejected`: the user turned it down, and it is not in Tally. */
  outcome: z.enum(["posted", "failed", "unknown", "rejected"]),
  message: z.string(),
  /** Posted, but Tally saved it differently from what was asked: the user should check it. */
  savedDifferently: z.boolean(),
  /** `target` says which kind these are: a stock item can look like a ledger. */
  before: EntrySchema.nullable(),
  after: EntrySchema.nullable(),
});
export type LogEntry = z.infer<typeof LogEntrySchema>;
