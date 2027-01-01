/**
 * The checks of GST invoices beyond those of any voucher: the items, the party and the warnings
 * about GST. GST amounts are the user's or the AI's; they are only checked, never filled in or
 * refused.
 */
import {
  amountAgrees,
  checkGst,
  expectedAmountPaise,
  formatMoney,
  isInvoice,
  quoted,
  RegistrationTypeSchema,
  GstinSchema,
  type GstFacts,
  type InvoiceType,
  type ValidationMessage,
  type Voucher,
  type VoucherItem,
  type VoucherParty,
} from "@otm/shared";
import {
  matchItems,
  TallyError,
  type CompanyTaxInfo,
  type LedgerTaxInfo,
  type StockItemDetail,
  type TallyClient,
  type UnitInfo,
} from "@otm/tally";

import { error, loose, matchName, unknownName, warning } from "./shared.ts";

export const TALLY_TYPES: Record<InvoiceType, string> = {
  sales: "Sales",
  purchase: "Purchase",
  credit_note: "Credit Note",
  debit_note: "Debit Note",
};

/** Said after posting when Tally has marked the entry so. */
export const GST_UNCERTAIN =
  "Tally marks this entry GST-uncertain, so it will be left out of GST returns. Check the GST " +
  "details (including Cess) of the ledgers, items and units used, and correct the entry in Tally.";

const NUMBER_SEARCH_MS = 15_000;

function checkAmount(item: VoucherItem, index: number): ValidationMessage | null {
  const { quantity, rate, discountPercent, amountPaise } = item;
  if (amountAgrees(quantity, rate, discountPercent, amountPaise)) return null;
  const expected = expectedAmountPaise(quantity, rate, discountPercent);
  const less = discountPercent && discountPercent !== "0" ? ` less ${discountPercent}%` : "";
  return error(
    `Item ${quoted(item.item)}: ${quantity} at ${rate}${less} comes to ` +
      `${expected === null ? "a different amount" : `₹${formatMoney(expected)}`}, but the amount ` +
      `given is ₹${formatMoney(amountPaise)}. Correct the amount, quantity or rate.`,
    `items.${index}.amountPaise`,
  );
}

const places = (decimal: string): number => decimal.split(".")[1]?.length ?? 0;

/** Item, unit and amount of each stock line, with Tally's own spelling put in. */
export async function checkItems(
  client: TallyClient,
  company: string,
  items: readonly VoucherItem[],
  before: readonly VoucherItem[],
  as: (name: string) => string,
  date: string,
): Promise<{
  items: VoucherItem[];
  units: UnitInfo[];
  details: Map<string, StockItemDetail>;
  messages: ValidationMessage[];
}> {
  const about = await client.companyTaxInfo(company);
  const stock = await client.stockItems(company);
  const units = await client.units(company);
  const messages: ValidationMessage[] = [];
  /** By the item's name in Tally. */
  const details = new Map<string, StockItemDetail>();
  const checked: VoucherItem[] = [];
  for (const [index, item] of items.entries()) {
    const field = (name: string): string => `items.${index}.${name}`;
    const out = { ...item };
    const found = matchName(stock, item.item);
    if (found) out.item = found.name.trim();
    else messages.push(error(unknownName("stock item", stock, item.item, as), field("item")));
    // Lines the same in every value go back to Tally as they are, and are not checked again.
    const changed = (): boolean => !matchItems(before, [...checked, out]).has(checked.length);
    const unit = matchName(
      units.map((u) => ({ ...u, aliases: u.formalName ? [u.formalName] : [] })),
      item.unit,
    );
    if (!unit) {
      messages.push(error(unknownName("unit", units, item.unit, as), field("unit")));
    } else {
      out.unit = unit.name;
      if (unit.compound) {
        messages.push(
          error(
            `${quoted(unit.name)} is a compound unit, which cannot be entered here. Use a simple ` +
              "unit, or enter this in Tally.",
            field("unit"),
          ),
        );
      } else if (found?.unit && loose(found.unit) !== loose(unit.name)) {
        // Tally drops or misreads a quantity in a unit that is not the item's.
        messages.push(
          error(
            `${quoted(found.name)} is kept in ${quoted(found.unit)}, not ${quoted(unit.name)}. Give ` +
              `the quantity and rate in ${quoted(found.unit)}.`,
            field("unit"),
          ),
        );
      }
    }
    const isNew = changed();
    if (isNew) {
      const wrong = checkAmount(out, index);
      if (wrong) messages.push(wrong);
      // The Tally client refuses these when posting; said now, before anyone approves.
      if (!about.inventory || about.godowns) {
        messages.push(
          error(
            about.inventory
              ? "This company uses more than one godown, which is not supported yet. Enter this in Tally."
              : "Inventory is not turned on for this company in Tally.",
            "items",
          ),
        );
      }
      if (unit && !unit.compound && found) {
        if (!found.unit) {
          messages.push(
            error(
              `${quoted(found.name)} has no unit in Tally. Set one there first.`,
              field("unit"),
            ),
          );
        }
        if (places(out.quantity) > unit.decimalPlaces) {
          messages.push(
            error(
              `${unit.name} takes at most ${unit.decimalPlaces} decimal places in a quantity.`,
              field("quantity"),
            ),
          );
        }
      }
      if (places(out.rate) > 2 || places(out.discountPercent ?? "0") > 2) {
        messages.push(error("Give a rate and a discount with at most 2 decimals.", field("rate")));
      }
    }
    if (found) {
      const detail = details.get(out.item) ?? (await client.getStockItem(company, out.item, date));
      if (detail) details.set(out.item, detail);
      const no = detail?.unsupported.filter((u) => u === "batches" || u === "reverse charge");
      if (no && no.length > 0 && isNew) {
        messages.push(
          error(
            `${quoted(out.item)} uses ${no.join(" and ")}, which cannot be entered here. Enter ` +
              "this in Tally.",
            field("item"),
          ),
        );
      }
    }
    checked.push(out);
  }
  return { items: checked, units, details, messages };
}

/** What is not handled: exports and SEZ. Read from the party ledger and what the voucher says. */
export async function checkParty(
  client: TallyClient,
  company: string,
  party: VoucherParty,
): Promise<ValidationMessage[]> {
  const found = await client.getLedger(company, party.ledger);
  const country = found?.ledger.country?.trim();
  const messages: ValidationMessage[] = [];
  const outside = /outside india|overseas/i.test(
    `${party.placeOfSupply ?? ""} ${party.state ?? ""}`,
  );
  if (outside || (country && loose(country) !== "india")) {
    messages.push(
      error("This looks like an export, which cannot be entered here. Enter it in Tally.", "party"),
    );
  }
  // A registration type we cannot read is one such as SEZ.
  if (found?.unsupported.includes("GST registration type")) {
    messages.push(
      error(
        `The GST registration type of ${quoted(party.ledger)} (for example SEZ) cannot be ` +
          "handled here. Enter the invoice in Tally.",
        "party",
      ),
    );
  }
  return messages;
}

const valid = <T>(schema: { safeParse(v: unknown): { success: boolean; data?: T } }, v: unknown) =>
  v === undefined || v === "" ? undefined : schema.safeParse(v).data;

/**
 * The party details Tally needs on the entry itself: without them an invoice to a registered party
 * counts as one to a consumer. What the voucher already says is kept.
 */
export async function fillParty(
  client: TallyClient,
  company: string,
  type: InvoiceType,
  party: VoucherParty,
): Promise<VoucherParty> {
  // As of today, as the Tally client fills them, so that what is approved is what is written.
  const [facts] = await client.ledgerTaxInfo(company, [party.ledger]);
  const own = await client.companyTaxInfo(company);
  const sale = type === "sales" || type === "credit_note";
  const state = party.state ?? (facts?.state || undefined);
  const gstin = party.gstin ?? valid(GstinSchema, facts?.gstin);
  const registrationType =
    party.registrationType ?? valid(RegistrationTypeSchema, facts?.registrationType);
  const placeOfSupply = party.placeOfSupply ?? ((sale ? state : own.state) || undefined);
  return {
    ledger: party.ledger,
    ...(state === undefined ? {} : { state }),
    ...(gstin === undefined ? {} : { gstin }),
    ...(registrationType === undefined ? {} : { registrationType }),
    ...(placeOfSupply === undefined ? {} : { placeOfSupply }),
  };
}

const NO_CESS = (kind: string, name: string): ValidationMessage =>
  warning(
    `The ${kind} ${quoted(name)} gives the GST rate but has no Cess valuation type, so Tally will ` +
      "mark this invoice GST-uncertain for good. Set it in the GST details in Tally first.",
    "lines",
  );

const hasGst = (fact: LedgerTaxInfo | undefined): boolean =>
  fact?.gstRate !== undefined || fact?.taxability !== undefined;

interface Read {
  company: CompanyTaxInfo;
  ledgers: LedgerTaxInfo[];
  items: Map<string, StockItemDetail>;
}

async function readFacts(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  items: Map<string, StockItemDetail>,
): Promise<Read> {
  const names = [
    ...new Set([
      ...voucher.lines.map((l) => l.ledger),
      ...(voucher.items ?? []).map((i) => i.ledger),
    ]),
  ];
  return {
    company: await client.companyTaxInfo(company),
    ledgers: await client.ledgerTaxInfo(company, names, voucher.date),
    items,
  };
}

function gstWarnings(voucher: Voucher, read: Read, units: readonly UnitInfo[]) {
  const ledger = (name: string): LedgerTaxInfo | undefined =>
    read.ledgers.find((l) => loose(l.ledger) === loose(name));
  const party = voucher.party && ledger(voucher.party.ledger);
  const facts: GstFacts = {
    ...(read.company.state ? { companyState: read.company.state } : {}),
    ...(read.company.registrationType
      ? { companyRegistrationType: read.company.registrationType }
      : {}),
    ...(party?.state ? { partyState: party.state } : {}),
    ...(party?.registrationType ? { partyRegistrationType: party.registrationType } : {}),
    ledgers: Object.fromEntries(read.ledgers.map((l) => [l.ledger, l])),
    items: Object.fromEntries(
      [...read.items].map(([name, { item }]) => [
        name,
        {
          ...(item.taxability ? { taxability: item.taxability } : {}),
          ...(item.gstRate === undefined ? {} : { gstRate: item.gstRate }),
        },
      ]),
    ),
  };
  const messages = checkGst(voucher, facts);
  for (const item of voucher.items ?? []) {
    // The ledger's GST details win over the item's, as in Tally.
    const own = ledger(item.ledger);
    if (hasGst(own)) {
      if (own?.cessValuationSet === false) messages.push(NO_CESS("ledger", item.ledger));
    } else if (read.items.get(item.item)?.cessValuationSet === false) {
      messages.push(NO_CESS("item", item.item));
    }
    const unit = units.find((u) => loose(u.name) === loose(item.unit));
    if (unit && unit.uqc === "") {
      messages.push(
        warning(
          `The unit ${quoted(unit.name)} has no UQC (reporting unit) in Tally, so this invoice ` +
            "will be GST-uncertain. Set it on the unit first.",
          "items",
        ),
      );
    }
  }
  for (const line of voucher.lines) {
    if (loose(line.ledger) === loose(voucher.party?.ledger ?? "")) continue;
    const fact = ledger(line.ledger);
    if (!fact?.dutyHead && fact?.cessValuationSet === false) {
      messages.push(NO_CESS("ledger", line.ledger));
    }
  }
  return [...new Map(messages.map((m) => [m.message, m])).values()];
}

/** Failures that mean Tally cannot be asked more now. */
const CANNOT_GO_ON: readonly string[] = [
  "timeout",
  "busy",
  "incomplete",
  "not_running",
  "wrong_port",
  "connection_lost",
  "no_company_open",
  "company_not_open",
];

/** Only ever warnings: a check that could not be made must not stop the entry. */
export async function checkTax(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  units: readonly UnitInfo[],
  items: Map<string, StockItemDetail>,
): Promise<ValidationMessage[]> {
  if (!isInvoice(voucher.type)) return [];
  try {
    const read = await readFacts(client, company, voucher, items);
    return read.company.gst ? gstWarnings(voucher, read, units) : [];
  } catch (failure) {
    if (!(failure instanceof TallyError) || CANNOT_GO_ON.includes(failure.code)) throw failure;
    return [warning(`The GST could not be checked. ${failure.message}`, "lines")];
  }
}

/** Tally accepts a number already used without a word, and GSTR-1 then rejects it. */
export async function checkNumber(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  ignore: string | undefined,
): Promise<ValidationMessage[]> {
  const number = voucher.voucherNumber?.trim();
  if (!isInvoice(voucher.type) || !number) return [];
  const { booksFrom } = await client.requireCompany(company);
  const [year = 0, month = 0] = voucher.date.split("-").map(Number);
  const start = month >= 4 ? year : year - 1;
  const from = `${start}-04-01`;
  const { vouchers } = await client.searchVouchers(
    company,
    {
      from: from < booksFrom ? booksFrom : from,
      to: `${start + 1}-03-31`,
      voucherType: TALLY_TYPES[voucher.type],
      text: number,
      limit: 1000,
    },
    { deadlineMs: NUMBER_SEARCH_MS },
  );
  const used = vouchers.find((v) => v.voucherNumber.trim() === number && v.tallyId !== ignore);
  if (!used) return [];
  return [
    warning(
      `The voucher number ${quoted(number)} is already used by a ${TALLY_TYPES[voucher.type]} ` +
        `entry dated ${used.date}. Use another number, or leave it out.`,
      "voucherNumber",
    ),
  ];
}
