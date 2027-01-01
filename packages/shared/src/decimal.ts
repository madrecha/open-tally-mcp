/**
 * Quantities, rates and percentages are decimal strings, worked out with whole numbers (BigInt),
 * never floating point. A rate can have more than two decimals.
 */
import { z } from "zod";

import type { Paise } from "./money.ts";

const MAX_WHOLE_DIGITS = 12;
export const MAX_DECIMAL_PLACES = 6;
// Plain digits, or Indian or international grouping before the point.
const DECIMAL = /^(\d+|\d{1,2}(,\d{2})*,\d{3}|\d{1,3}(,\d{3})+)(\.\d+)?$/;

/**
 * The same number written one way: "1,200.500" is "1200.5" and "007" is "7". `null` when it is not
 * a plain number of zero or more, or is too long.
 */
export function normalizeDecimal(input: string | number): string | null {
  const text = String(input).trim();
  if (!DECIMAL.test(text)) return null;
  const [whole = "", fraction = ""] = text.replaceAll(",", "").split(".");
  const head = whole.replace(/^0+(?=\d)/, "");
  const tail = fraction.replace(/0+$/, "");
  if (head.length > MAX_WHOLE_DIGITS || tail.length > MAX_DECIMAL_PLACES) return null;
  return tail === "" ? head : `${head}.${tail}`;
}

const BAD_NUMBER =
  `Write a plain number such as 12 or 12.5, without a minus sign and with at most ` +
  `${MAX_DECIMAL_PLACES} decimal places.`;

function canonical(value: string | number, ctx: z.RefinementCtx): string {
  const result = normalizeDecimal(value);
  if (result !== null) return result;
  ctx.addIssue({ code: "custom", message: BAD_NUMBER });
  return z.NEVER;
}

/** Stored form: zero or more, kept in the canonical writing so that equal numbers are equal. */
export const DecimalSchema = z.string().transform(canonical);

/** Stored form, above zero: quantities and rates. */
export const PositiveDecimalSchema = DecimalSchema.refine(
  (value) => value !== "0",
  "It must be more than zero.",
);

/** Outside input may also give a number. */
export const DecimalInputSchema = z.union([z.string(), z.number()]).transform(canonical);
export const PositiveDecimalInputSchema = DecimalInputSchema.refine(
  (value) => value !== "0",
  "It must be more than zero.",
);

interface Scaled {
  /** The number times ten to the power `places`. */
  units: bigint;
  places: number;
}

function scaled(input: string | number): Scaled | null {
  const text = normalizeDecimal(input);
  if (text === null) return null;
  const [whole = "", fraction = ""] = text.split(".");
  return { units: BigInt(whole + fraction), places: fraction.length };
}

const tens = (power: number): bigint => 10n ** BigInt(power);

/** Half goes up. Both are zero or more. */
const divide = (value: bigint, by: bigint): bigint => (value * 2n + by) / (by * 2n);

const safe = (value: bigint): Paise | null =>
  value <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(value) : null;

/** Quantity and discount as one exact fraction: `units / by` of the rate is charged. */
function charged(quantity: string, discountPercent: string): { units: bigint; by: bigint } | null {
  const q = scaled(quantity);
  const d = scaled(discountPercent);
  if (!q || !d) return null;
  const left = 100n * tens(d.places) - d.units;
  if (left < 0n) return null;
  return { units: q.units * left, by: tens(q.places + d.places + 2) };
}

/**
 * Quantity × rate less the discount, in paise, half a paisa going up. `null` when a value is not a
 * valid number, the discount is over 100 or the result is too large.
 */
export function expectedAmountPaise(
  quantity: string,
  rate: string,
  discountPercent = "0",
): Paise | null {
  const share = charged(quantity, discountPercent);
  const r = scaled(rate);
  if (!share || !r) return null;
  return safe(divide(share.units * r.units * 100n, share.by * tens(r.places)));
}

/**
 * Whether `amountPaise` can be quantity × rate less discount. A rate is taken as rounded at its
 * last decimal (at least the second, which is what Tally keeps), so it may be out by half of that
 * for every unit; one paisa more is allowed for rounding the amount.
 * Tally accepts any amount beside a quantity and rate, so a mistake is caught only by this.
 */
export function amountAgrees(
  quantity: string,
  rate: string,
  discountPercent: string | undefined,
  amountPaise: Paise,
): boolean {
  const share = charged(quantity, discountPercent ?? "0");
  const r = scaled(rate);
  if (!share || !r || !Number.isSafeInteger(amountPaise)) return false;
  const places = Math.max(r.places, 2);
  const units = r.units * tens(places - r.places);
  // Everything times `by`, which makes it all whole numbers.
  const by = share.by * tens(places) * 2n;
  const difference = BigInt(amountPaise) * by - share.units * units * 200n;
  const allowed = share.units * 100n + by;
  return (difference < 0n ? -difference : difference) <= allowed;
}

/**
 * `percent` of an amount, in paise, half a paisa going away from zero. `null` when the percentage
 * is not a valid number or the result is too large.
 */
export function percentOfPaise(paise: Paise, percent: string): Paise | null {
  const p = scaled(percent);
  if (!p || !Number.isSafeInteger(paise)) return null;
  const size = safe(divide(BigInt(Math.abs(paise)) * p.units, 100n * tens(p.places)));
  if (size === null) return null;
  return paise < 0 && size !== 0 ? -size : size;
}
