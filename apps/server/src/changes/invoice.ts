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
  partySide,
  quoted,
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
  type LedgerInfo,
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
  "Tally marks this entry GST-uncertain, so it will be left out of GST returns. Check its tax " +
  "amounts and number, and the GST details (including Cess) of the ledgers, items and units used. " +
  "Then correct the entry in Tally.";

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

/**
 * What is said here about stock lines: names, that the unit is the item's, and quantity x rate.
 * All at once. Everything else is the Tally client's to refuse, in `previewVoucher`.
 */
export async function checkItems(
  client: TallyClient,
  company: string,
  items: readonly VoucherItem[],
  before: readonly VoucherItem[],
  as: (name: string) => string,
): Promise<{ items: VoucherItem[]; messages: ValidationMessage[] }> {
  const stock = await client.stockItems(company);
  const units = await client.units(company);
  const messages: ValidationMessage[] = [];
  const checked: VoucherItem[] = [];
  for (const [index, item] of items.entries()) {
    const field = (name: string): string => `items.${index}.${name}`;
    const out = { ...item };
    const found = matchName(stock, item.item);
    if (found) out.item = found.name.trim();
    else messages.push(error(unknownName("stock item", stock, item.item, as), field("item")));
    const unit = matchName(
      units.map((u) => ({ ...u, aliases: u.formalName ? [u.formalName] : [] })),
      item.unit,
    );
    if (!unit) {
      messages.push(error(unknownName("unit", units, item.unit, as), field("unit")));
    } else {
      out.unit = unit.name;
      if (found?.unit && !unit.compound && loose(found.unit) !== loose(unit.name)) {
        messages.push(
          error(
            `${quoted(found.name)} is kept in ${quoted(found.unit)}, not ${quoted(unit.name)}. Give ` +
              `the quantity and rate in ${quoted(found.unit)}.`,
            field("unit"),
          ),
        );
      }
    }
    // Lines the same in every value go back to Tally as they are, and are not checked again.
    if (!matchItems(before, [...checked, out]).has(checked.length)) {
      const wrong = checkAmount(out, index);
      if (wrong) messages.push(wrong);
    }
    checked.push(out);
  }
  return { items: checked, messages };
}

const BILL_NAME_MAX = 200;

/** What a new bill of this entry is called: our number on a sale, the supplier's on a purchase. */
function billNameOf(voucher: Voucher): string | undefined {
  const number =
    voucher.type === "sales"
      ? voucher.voucherNumber
      : voucher.type === "purchase"
        ? voucher.reference
        : undefined;
  return number?.trim() || undefined;
}

/**
 * A new sale or purchase for a party kept bill by bill gets a new bill, as on Tally's own screen.
 * Sent without one, Tally records it On Account, and it never shows as a bill that is due.
 */
export async function addBill(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  ledgers: readonly LedgerInfo[],
): Promise<{ voucher: Voucher; messages: ValidationMessage[] }> {
  const { type, party, lines } = voucher;
  const none = { voucher, messages: [] };
  if ((type !== "sales" && type !== "purchase") || !party) return none;
  const own = lines.filter(
    (l) => loose(l.ledger) === loose(party.ledger) && l.side === partySide(type),
  );
  const [line, second] = own;
  // Split over several lines, or with a bill already given: what was asked for stays.
  if (!line || second || line.bills?.length) return none;
  const ledger = matchName(ledgers, party.ledger);
  if (!ledger || !(await client.isBillWise(company, ledger.masterId))) return none;
  const name = billNameOf(voucher);
  if (name === undefined || name.length > BILL_NAME_MAX) {
    // A number that Tally gives is known only after posting.
    const give =
      type === "sales"
        ? "the invoice number is not known yet. To track it as a bill, give the number or a bill name."
        : "no supplier's invoice number is given. To track it as a bill, give it as the reference.";
    return {
      voucher,
      messages: [
        warning(`The amount will be On Account for ${quoted(party.ledger)}, as ${give}`, "lines"),
      ],
    };
  }
  const billed = {
    ...line,
    bills: [{ type: "new" as const, name, amountPaise: line.amountPaise }],
  };
  return {
    voucher: { ...voucher, lines: lines.map((l) => (l === line ? billed : l)) },
    messages: [],
  };
}

/**
 * Tally does not refuse a new bill whose name the party already has: it quietly adds the entry to the
 * old bill. On a purchase it is often the same supplier's invoice entered twice.
 */
export async function checkNewBills(
  client: TallyClient,
  company: string,
  voucher: Voucher,
): Promise<ValidationMessage[]> {
  if (voucher.type !== "sales" && voucher.type !== "purchase") return [];
  const messages: ValidationMessage[] = [];
  for (const { ledger, bills } of voucher.lines) {
    for (const { type, name } of bills ?? []) {
      if (type !== "new" || !name || !(await client.hasBill(company, ledger, name))) continue;
      messages.push(
        warning(
          `${quoted(ledger)} already has a bill ${quoted(name)}, so Tally would add this entry to ` +
            "it. Check that this invoice has not been entered before, or give another bill name.",
          "lines",
        ),
      );
    }
  }
  return messages;
}

/** When the user corrects the invoice number of a draft, a new bill named after it follows. */
export function renameBill(shown: Voucher, edited: Voucher): Voucher {
  const old = billNameOf(shown);
  const name = billNameOf(edited);
  if (!old || !name || name === old || name.length > BILL_NAME_MAX) return edited;
  return {
    ...edited,
    lines: edited.lines.map((l) =>
      l.bills && loose(l.ledger) === loose(edited.party?.ledger ?? "")
        ? {
            ...l,
            bills: l.bills.map((b) => (b.type === "new" && b.name === old ? { ...b, name } : b)),
          }
        : l,
    ),
  };
}

/** The client knows an export by the party's country; the voucher can say it too. */
export function checkExport(party: VoucherParty): ValidationMessage[] {
  const said = `${party.placeOfSupply ?? ""} ${party.state ?? ""}`;
  return /outside india|overseas/i.test(said)
    ? [
        error(
          "This looks like an export, which cannot be entered here. Enter it in Tally.",
          "party",
        ),
      ]
    : [];
}

/** Refusals of the entry itself. Anything else means that Tally could not be asked. */
const REFUSALS: readonly string[] = [
  "unsupported",
  "invalid",
  "not_found",
  "changed",
  "already_exists",
  "rejected",
];

/**
 * The invoice exactly as it would be written, so that what is approved is what is posted, or why
 * it cannot be.
 */
export async function preview(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  current: { tallyId: string; alterId: number; date: string } | null,
): Promise<{ voucher: Voucher; messages: ValidationMessage[] }> {
  try {
    const written = current
      ? await client.previewVoucher(company, voucher, current.tallyId, {
          expectedAlterId: current.alterId,
          date: current.date,
        })
      : await client.previewVoucher(company, voucher);
    return { voucher: written, messages: [] };
  } catch (failure) {
    if (!(failure instanceof TallyError) || !REFUSALS.includes(failure.code)) throw failure;
    return { voucher, messages: [error(failure.message)] };
  }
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

async function readFacts(client: TallyClient, company: string, voucher: Voucher): Promise<Read> {
  const names = [
    ...new Set([
      ...voucher.lines.map((l) => l.ledger),
      ...(voucher.items ?? []).map((i) => i.ledger),
    ]),
  ];
  const items = new Map<string, StockItemDetail>();
  for (const name of new Set((voucher.items ?? []).map((i) => i.item))) {
    const found = await client.getStockItem(company, name, voucher.date);
    if (found) items.set(name, found);
  }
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

/**
 * Where a voucher type is numbered by hand, Tally posts a sale or credit note sent without a number
 * with none at all, and marks it GST-uncertain: GST requires an invoice number.
 */
async function checkUnnumbered(
  client: TallyClient,
  company: string,
  voucher: Voucher,
): Promise<ValidationMessage[]> {
  if (voucher.type !== "sales" && voucher.type !== "credit_note") return [];
  if (voucher.voucherNumber?.trim()) return [];
  const name = TALLY_TYPES[voucher.type];
  const type = (await client.voucherTypes(company)).find((t) => t.name === name);
  if (!type || type.automaticNumbering) return [];
  return [
    warning(
      `Tally does not number ${name} entries by itself in this company, so this one would have ` +
        "no number and be marked GST-uncertain. Add the invoice number (voucher_number).",
      "voucherNumber",
    ),
  ];
}

/** Only ever warnings: a check that could not be made must not stop the entry. */
export async function checkTax(
  client: TallyClient,
  company: string,
  voucher: Voucher,
): Promise<ValidationMessage[]> {
  if (!isInvoice(voucher.type)) return [];
  try {
    const read = await readFacts(client, company, voucher);
    const units = voucher.items ? await client.units(company) : [];
    if (!read.company.gst) return [];
    const unnumbered = await checkUnnumbered(client, company, voucher);
    return [...unnumbered, ...gstWarnings(voucher, read, units)];
  } catch (failure) {
    if (!(failure instanceof TallyError) || CANNOT_GO_ON.includes(failure.code)) throw failure;
    return [warning(`The GST could not be checked. ${failure.message}`, "lines")];
  }
}

/** The `field` of the warning that a voucher number could not be looked for. */
export const NUMBER_UNCHECKED = "voucherNumberUnchecked";

/**
 * Tally accepts a number already used without a word, and GSTR-1 then rejects it. Only a warning:
 * a search that fails or stops early is said, and never stops the entry.
 */
export async function checkNumber(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  ignore: string | undefined,
): Promise<ValidationMessage[]> {
  const number = voucher.voucherNumber?.trim();
  if (!isInvoice(voucher.type) || !number) return [];
  const type = TALLY_TYPES[voucher.type];
  const unchecked = warning(
    `Whether the voucher number ${quoted(number)} is already used could not be fully checked, ` +
      "as Tally was slow or held too many entries. Check it in Tally.",
    NUMBER_UNCHECKED,
  );
  try {
    const { booksFrom } = await client.requireCompany(company);
    const [year = 0, month = 0] = voucher.date.split("-").map(Number);
    const start = month >= 4 ? year : year - 1;
    const from = `${start}-04-01`;
    const found = await client.searchVouchers(
      company,
      {
        from: from < booksFrom ? booksFrom : from,
        to: `${start + 1}-03-31`,
        voucherType: type,
        text: number,
        limit: 1000,
        order: "newestFirst",
      },
      { deadlineMs: NUMBER_SEARCH_MS },
    );
    const used = found.vouchers.find(
      (v) => v.voucherNumber.trim() === number && v.tallyId !== ignore,
    );
    if (used) {
      return [
        warning(
          `The voucher number ${quoted(number)} is already used by a ${type} entry dated ` +
            `${used.date}. Use another number, or leave it out.`,
          "voucherNumber",
        ),
      ];
    }
    return found.complete && found.total <= found.vouchers.length ? [] : [unchecked];
  } catch (failure) {
    if (!(failure instanceof TallyError)) throw failure;
    return [unchecked];
  }
}
