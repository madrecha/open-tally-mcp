/** Stock items. Same input / stored split as vouchers: see `voucher.ts`. */
import { z } from "zod";

import {
  DecimalInputSchema,
  DecimalSchema,
  PositiveDecimalInputSchema,
  PositiveDecimalSchema,
} from "./decimal.ts";
import { parseMoney } from "./money.ts";

export const SupplyTypeSchema = z.enum(["goods", "services"]);
export type SupplyType = z.infer<typeof SupplyTypeSchema>;

export const TaxabilitySchema = z.enum(["taxable", "exempt", "nil_rated", "non_gst"]);
export type Taxability = z.infer<typeof TaxabilitySchema>;

const name = z.string().trim().min(1).max(200);
const text = z.string().trim().max(1000);

const MAX_RATE = 100;
const RATE_TOO_HIGH = "A GST rate is between 0 and 100 percent.";

const commonShape = {
  name,
  /** A stock group, which is not a ledger group. Absent: none. */
  group: name.optional(),
  /** An existing unit; units are not created here. */
  unit: name.optional(),
  supplyType: SupplyTypeSchema.optional(),
  hsn: z
    .string()
    .trim()
    .regex(/^\d{2,8}$/, "An HSN or SAC code is 2 to 8 digits.")
    .optional(),
  hsnDescription: text.optional(),
  taxability: TaxabilitySchema.optional(),
  /** The date from which a changed rate or HSN applies. */
  gstFrom: z.iso.date("Write the date as YYYY-MM-DD, for example 2027-04-01.").optional(),
};

/** `gstRate` is the total percent; CGST and SGST are half of it each. */
const gstRate = DecimalSchema.refine((v) => Number(v) <= MAX_RATE, RATE_TOO_HIGH);
const gstRateInput = DecimalInputSchema.refine((v) => Number(v) <= MAX_RATE, RATE_TOO_HIGH);

export const OpeningStockSchema = z.strictObject({
  quantity: PositiveDecimalSchema,
  rate: PositiveDecimalSchema.optional(),
  valuePaise: z.int().nonnegative(),
});
export type OpeningStock = z.infer<typeof OpeningStockSchema>;

function checkRate(
  item: { taxability?: Taxability | undefined; gstRate?: string | undefined },
  ctx: z.RefinementCtx,
): void {
  const { taxability, gstRate: rate } = item;
  if (taxability === undefined || taxability === "taxable") return;
  if (rate !== undefined && rate !== "0") {
    ctx.addIssue({
      code: "custom",
      message: "Only a taxable item has a GST rate. Leave the rate out, or make the item taxable.",
      path: ["gstRate"],
    });
  }
}

/**
 * The GST and HSN details in force, as `LedgerSchema` holds one address. Tally keeps dated records;
 * the Tally client keeps the others.
 */
export const StockItemSchema = z
  .strictObject({
    ...commonShape,
    gstRate: gstRate.optional(),
    opening: OpeningStockSchema.optional(),
  })
  .superRefine(checkRate);
export type StockItem = z.infer<typeof StockItemSchema>;

const OpeningStockInputSchema = z
  .strictObject({
    quantity: PositiveDecimalInputSchema,
    rate: PositiveDecimalInputSchema.optional(),
    /** Rupees. */
    value: z.union([z.string(), z.number()]),
  })
  .transform(({ value, ...opening }, ctx): OpeningStock => {
    const result = parseMoney(value);
    if (!result.ok || result.paise < 0) {
      ctx.addIssue({
        code: "custom",
        message: result.ok ? "The opening value cannot be below zero." : result.error,
        path: ["value"],
      });
      return z.NEVER;
    }
    return { ...opening, valuePaise: result.paise };
  });

export const StockItemInputSchema = z
  .strictObject({
    ...commonShape,
    gstRate: gstRateInput.optional(),
    opening: OpeningStockInputSchema.optional(),
  })
  .superRefine(checkRate);
export type StockItemInput = z.input<typeof StockItemInputSchema>;
