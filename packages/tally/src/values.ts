/** Turning Tally's text values into ours. Tally writes debit amounts as negative numbers. */
import { paiseToDecimal, parseMoney, type Paise, type Side } from "@otm/shared";

import { TallyError } from "./errors.ts";

export interface Amount {
  side: Side;
  amountPaise: Paise;
}

/** Tally amount text as signed paise: positive is credit, negative is debit. Empty is zero. */
export function signedPaise(text: string): Paise {
  // A foreign currency amount reads "$ 10 @ ₹ 80/$ = -₹ 800.00"; the last part is in rupees.
  const rupees = text.slice(text.lastIndexOf("=") + 1).replace(/[^0-9.-]/g, "");
  if (rupees === "") return 0;
  const result = parseMoney(rupees);
  if (!result.ok) {
    throw new TallyError("tally_exception", "Tally sent an amount that could not be read.");
  }
  return result.paise;
}

export function toAmount(signed: Paise): Amount {
  return { side: signed < 0 ? "debit" : "credit", amountPaise: Math.abs(signed) };
}

export function tallyAmount(side: Side, amountPaise: Paise): string {
  return paiseToDecimal(side === "debit" ? -amountPaise : amountPaise);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "2027-04-01" to "20270401". */
export function compactDate(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(Date.parse(iso))) {
    throw new TallyError("invalid", "Write the date as YYYY-MM-DD, for example 2027-04-01.");
  }
  return iso.replaceAll("-", "");
}

/** Reads "20270401" or "1-Apr-27" as "2027-04-01". Anything else gives an empty string. */
export function isoDate(text: string): string {
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  if (compact) return `${compact[1]}-${compact[2]}-${compact[3]}`;
  const named = /^(\d{1,2})-([A-Za-z]{3})-(\d{2}|\d{4})$/.exec(text);
  if (!named) return "";
  const month = MONTHS.indexOf(named[2] ?? "") + 1;
  if (month === 0) return "";
  const year = (named[3] ?? "").length === 2 ? `20${named[3]}` : (named[3] ?? "");
  return `${year}-${String(month).padStart(2, "0")}-${(named[1] ?? "").padStart(2, "0")}`;
}

/** "2027-04-01" to "1-Apr-2027", the form Tally takes for a due date. */
export function namedDate(iso: string): string {
  const [year, month, day] = iso.split("-");
  return `${Number(day)}-${MONTHS[Number(month) - 1]}-${year}`;
}

/** Today where the PC is: the UTC date is yesterday in India until 05:30. */
export function localToday(now = new Date()): string {
  const two = (n: number): string => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000);
}
