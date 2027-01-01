/**
 * Checks the GST amounts of an invoice against what Tally holds about its ledgers and items. The
 * amounts are given by the AI or the user: by the owner's decision this only warns, never refuses
 * and never fills in. It is needed because Tally accepts wrong tax, even IGST within a state, and
 * marks an entry with wrong amounts GST-uncertain without saying so. Where
 * something is unknown it says that it could not check; no warning never means more than that.
 * Cess is not checked, and reverse charge and exports are not handled.
 */
import { percentOfPaise } from "./decimal.ts";
import type { ValidationMessage } from "./draft.ts";
import type { RegistrationType } from "./ledger.ts";
import { formatMoney, type Paise } from "./money.ts";
import type { Taxability } from "./stock.ts";
import { isInvoice, itemSide, ledgerPostings, type Voucher } from "./voucher.ts";

/** Which tax a duty ledger collects. Union territory tax counts as `sgst`. */
export type DutyHead = "cgst" | "sgst" | "igst" | "cess" | "other";

export interface GstRateFact {
  taxability?: Taxability | undefined;
  /** Total percent. */
  gstRate?: string | undefined;
}

export interface GstLedgerFact extends GstRateFact {
  /** Set for a duty ledger. */
  dutyHead?: DutyHead | undefined;
}

export interface GstFacts {
  companyState?: string | undefined;
  companyRegistrationType?: RegistrationType | undefined;
  /** As Tally holds it for the party ledger; what the voucher says comes first. */
  partyState?: string | undefined;
  partyRegistrationType?: RegistrationType | undefined;
  placeOfSupply?: string | undefined;
  /** By ledger name, for every ledger of the voucher. A missing one counts as unknown. */
  ledgers: Readonly<Record<string, GstLedgerFact>>;
  /** By stock item name. Used only where the ledger of the stock line has no GST details. */
  items: Readonly<Record<string, GstRateFact>>;
}

/** Tally rounds tax per ledger or per line, so this much is not a difference. */
const TAX_TOLERANCE: Paise = 100;
/** A line this small with no GST details is taken to be the round-off. */
const ROUND_OFF: Paise = 100;
/** The longest invoice number GST allows. */
const MAX_NUMBER = 16;
/** Seen in Tally when the tax does not match the taxable value. */
const UNCERTAIN = "Tally may then mark this entry GST-uncertain and leave it out of GST returns.";

const loose = (name: string): string => name.trim().toLowerCase();

const sameState = (state: string): string =>
  state
    .toLowerCase()
    .replaceAll("&", "and")
    .replace(/[^a-z]/g, "");

const stateOf = (...values: (string | undefined)[]): string | undefined =>
  values.find((value) => value !== undefined && sameState(value) !== "");

function lookup<T>(record: Readonly<Record<string, T>>, name: string): T | undefined {
  const wanted = loose(name);
  return Object.entries(record).find(([key]) => loose(key) === wanted)?.[1];
}

/** The percent that applies, or `null` when it is not known. */
function rateOf(fact: GstRateFact | undefined): string | null {
  if (!fact) return null;
  const { taxability, gstRate } = fact;
  if (taxability !== undefined && taxability !== "taxable") return "0";
  return gstRate ?? null;
}

const known = (fact: GstRateFact | undefined): boolean =>
  fact?.taxability !== undefined || fact?.gstRate !== undefined;

const warning = (message: string, field: string): ValidationMessage => ({
  level: "warning",
  message,
  field,
});

const rupees = (paise: Paise): string => `₹${formatMoney(paise)}`;

export function checkGst(voucher: Voucher, facts: GstFacts): ValidationMessage[] {
  const { type, party } = voucher;
  if (!isInvoice(type) || !party) return [];

  const valueSide = itemSide(type);
  const signed = (side: string, paise: Paise): Paise => (side === valueSide ? paise : -paise);
  const tax = { cgst: 0, sgst: 0, igst: 0, cess: 0 };
  /** Taxable value by percent. */
  const values = new Map<string, Paise>();
  const unknown = new Set<string>();
  const addValue = (rate: string | null, name: string, paise: Paise): void => {
    if (rate === null) unknown.add(name);
    else values.set(rate, (values.get(rate) ?? 0) + paise);
  };

  for (const posting of ledgerPostings({ lines: voucher.lines })) {
    if (loose(posting.ledger) === loose(party.ledger)) continue;
    const fact = lookup(facts.ledgers, posting.ledger);
    const amount = signed(posting.side, posting.amountPaise);
    const head = fact?.dutyHead;
    if (head !== undefined) {
      if (head !== "other") tax[head] += amount;
    } else if (known(fact) || posting.amountPaise > ROUND_OFF) {
      addValue(rateOf(fact), posting.ledger, amount);
    }
  }
  for (const item of voucher.items ?? []) {
    // Seen in Tally: the GST details of the sales or purchase ledger win over those of the item.
    const ofLedger = lookup(facts.ledgers, item.ledger);
    const fact = known(ofLedger) ? ofLedger : lookup(facts.items, item.item);
    addValue(rateOf(fact), item.item, signed(item.side, item.amountPaise));
  }

  const messages: ValidationMessage[] = [];
  // Tally marks only these uncertain: on a purchase the number is our own, not the supplier's.
  const numbered = type === "sales" || type === "credit_note";
  if (numbered && (voucher.voucherNumber?.length ?? 0) > MAX_NUMBER) {
    messages.push(
      warning(
        `The voucher number has more than ${MAX_NUMBER} characters, the most GST allows. ${UNCERTAIN}`,
        "voucherNumber",
      ),
    );
  }
  const central = tax.cgst !== 0 || tax.sgst !== 0;
  const total = tax.cgst + tax.sgst + tax.igst;

  const sale = type === "sales" || type === "credit_note";
  const seller = sale
    ? facts.companyRegistrationType
    : (party.registrationType ?? facts.partyRegistrationType);
  if (seller === "composition" || seller === "unregistered" || seller === "consumer") {
    if (total !== 0) {
      const who = sale ? "This company" : "The supplier";
      const kind = seller === "composition" ? "under composition" : "not registered for GST";
      messages.push(warning(`${who} is ${kind}, so GST is not normally charged.`, "lines"));
    }
    return messages;
  }

  const theirs = stateOf(party.state, facts.partyState);
  const supply = stateOf(party.placeOfSupply, facts.placeOfSupply);
  const from = sale ? stateOf(facts.companyState) : theirs;
  const to = supply ?? (sale ? theirs : stateOf(facts.companyState));
  if (from === undefined || to === undefined) {
    const missing = stateOf(facts.companyState) === undefined ? "company" : "party";
    messages.push(
      warning(
        `Whether this should be IGST, or CGST and SGST, could not be checked: the state of the ` +
          `${missing} is not known.`,
        "party",
      ),
    );
  } else if (sameState(from) === sameState(to)) {
    if (tax.igst !== 0) {
      messages.push(
        warning("This is a supply within one state, which takes CGST and SGST, not IGST.", "lines"),
      );
    }
  } else if (central) {
    messages.push(
      warning("This is a supply between states, which takes IGST, not CGST and SGST.", "lines"),
    );
  }
  if (tax.cgst !== tax.sgst) {
    messages.push(
      warning(
        `CGST (${rupees(tax.cgst)}) and SGST (${rupees(tax.sgst)}) are usually equal.`,
        "lines",
      ),
    );
  }

  if (unknown.size > 0) {
    const names = [...unknown].map((name) => `"${name}"`).join(", ");
    messages.push(
      warning(`The GST amount could not be checked: Tally has no GST rate for ${names}.`, "lines"),
    );
    return messages;
  }
  let expected = 0;
  for (const [rate, value] of values) {
    const due = percentOfPaise(value, rate);
    if (due === null) {
      messages.push(warning("The GST amount could not be checked.", "lines"));
      return messages;
    }
    expected += due;
  }
  if (total === 0 && expected !== 0) {
    messages.push(
      warning(
        `No GST is entered, although about ${rupees(expected)} is due at the rates in Tally. ${UNCERTAIN}`,
        "lines",
      ),
    );
  } else if (expected === 0 && total !== 0) {
    messages.push(
      warning(
        `GST of ${rupees(total)} is entered, although nothing here is taxable according to Tally.`,
        "lines",
      ),
    );
  } else if (Math.abs(total - expected) > TAX_TOLERANCE) {
    messages.push(
      warning(
        `The GST entered is ${rupees(total)}, but the rates in Tally give ${rupees(expected)}. ${UNCERTAIN}`,
        "lines",
      ),
    );
  }
  return messages;
}
