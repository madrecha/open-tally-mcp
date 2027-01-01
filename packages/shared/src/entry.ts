/** What a draft or a log record holds: a voucher or one of the masters. */
import { z } from "zod";

import { LedgerSchema } from "./ledger.ts";
import { StockItemSchema } from "./stock.ts";
import { VoucherSchema } from "./voucher.ts";

/**
 * A ledger with only a name and group reads the same as such a stock item, so tell them apart by
 * the record's `target`, not by their fields. Only a voucher has `lines`.
 */
export const EntrySchema = z.union([VoucherSchema, LedgerSchema, StockItemSchema]);
export type Entry = z.infer<typeof EntrySchema>;
