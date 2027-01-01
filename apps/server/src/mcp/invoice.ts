/**
 * Invoices as a model gives them: the party, stock lines or a value, and the tax as amounts. The
 * sides and the party total are worked out here. Tax is never worked out or changed here; the
 * change service warns about it.
 */
import {
  itemSide,
  normalizeDecimal,
  partySide,
  type InvoiceType,
  type Side,
  type Voucher,
  type VoucherItem,
  type VoucherLine,
} from "@otm/shared";
import type { LedgerInfo, StockItemInfo } from "@otm/tally";

import { findNamed, type Call } from "./call.ts";
import { ToolError } from "./errors.ts";
import { Args } from "./input.ts";
import { billFor, keptBills, readLine, STOPPED, written, type LineInput } from "./lines.ts";
import { amount, rupees } from "./text.ts";

export const INVOICE_CHOICES: Record<InvoiceType, readonly string[]> = {
  sales: ["sale", "salesinvoice", "salesvoucher"],
  purchase: ["purchases", "purchaseinvoice", "purchasevoucher", "bill"],
  credit_note: ["creditnote", "salesreturn"],
  debit_note: ["debitnote", "purchasereturn"],
};

export interface InvoiceInput {
  party: string | undefined;
  items: ItemInput[] | undefined;
  ledger: string | undefined;
  taxes: TaxInput[] | undefined;
  /** The value before tax, on an invoice without stock. */
  amountPaise: number | undefined;
  totalPaise: number | undefined;
  lines: LineInput[] | undefined;
  placeOfSupply: string | undefined;
}

interface ItemInput {
  item: string;
  quantity: string;
  unit: string | undefined;
  rate: string;
  amountPaise: number;
  discountPercent: string | undefined;
  ledger: string | undefined;
  description: string | undefined;
}

interface TaxInput {
  ledger: string;
  amountPaise: number;
  side: Side | undefined;
}

const EXAMPLE = '{"item": "Widget", "quantity": 2, "rate": 100, "amount": 200}';

function decimal(args: Args, key: string, where: string): string | undefined {
  const value = args.text(key);
  if (value === undefined) return undefined;
  const plain = normalizeDecimal(value);
  if (plain === null) {
    throw new ToolError(
      `${where}: "${key}" must be a plain number such as 2 or 12.5, without a unit or sign.`,
    );
  }
  return plain;
}

function readItem(value: unknown, index: number): ItemInput {
  const where = `item ${index + 1}`;
  const args = new Args(
    value,
    ["item", "quantity", "unit", "rate", "amount", "discount_percent", "ledger", "description"],
    where,
  );
  const item = args.text("item");
  const quantity = decimal(args, "quantity", where);
  const rate = decimal(args, "rate", where);
  const amountPaise = args.amount("amount");
  if (
    item === undefined ||
    !quantity ||
    !rate ||
    quantity === "0" ||
    rate === "0" ||
    !amountPaise
  ) {
    throw new ToolError(
      `${where} needs "item", "quantity", "rate" and "amount", all above zero, for example ${EXAMPLE}.`,
    );
  }
  const discount = decimal(args, "discount_percent", where);
  if (discount !== undefined && Number(discount) >= 100) {
    throw new ToolError(`${where}: "discount_percent" is at least 0 and under 100.`);
  }
  return {
    item,
    quantity,
    rate,
    amountPaise,
    unit: args.text("unit"),
    discountPercent: discount === "0" ? undefined : discount,
    ledger: args.text("ledger"),
    description: written(args, "description"),
  };
}

function readTax(value: unknown, index: number): TaxInput {
  const where = `tax ${index + 1}`;
  const args = new Args(value, ["ledger", "amount", "side"], where);
  const ledger = args.text("ledger");
  const amountPaise = args.amount("amount");
  if (ledger === undefined || !amountPaise) {
    throw new ToolError(
      `${where} needs "ledger" and "amount", for example {"ledger": "CGST", "amount": 18}.`,
    );
  }
  return { ledger, amountPaise, side: args.choice("side", { debit: ["dr"], credit: ["cr"] }) };
}

/** The fields of `save_voucher` that only an invoice has. */
export function readInvoiceInput(args: Args): Omit<InvoiceInput, "lines" | "amountPaise"> {
  return {
    party: args.text("party"),
    items: args.list("items")?.map(readItem),
    ledger: args.text("ledger"),
    taxes: args.list("taxes")?.map(readTax),
    totalPaise: args.amount("total"),
    placeOfSupply: written(args, "place_of_supply"),
  };
}

export const readInvoiceLines = (args: Args): LineInput[] | undefined =>
  args.list("lines")?.map(readLine);

export interface Built {
  lines: VoucherLine[];
  items: VoucherItem[] | undefined;
  party: Voucher["party"];
}

const net = (side: Side, list: ReadonlyArray<{ side: Side; amountPaise: number }>): number =>
  list.reduce((sum, l) => sum + (l.side === side ? l.amountPaise : -l.amountPaise), 0);

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

export interface BuildContext {
  call: Call;
  ledgers: LedgerInfo[];
  /** Tally's spelling of the ledger a model means. */
  exact(name: string): string;
  /** The same for a name already taken from Tally. */
  held(name: string): string;
  company: string;
}

async function buildItems(
  context: BuildContext,
  type: InvoiceType,
  inputs: ItemInput[],
  ledger: string | undefined,
  before: readonly VoucherItem[],
): Promise<VoucherItem[]> {
  const { call, company, exact } = context;
  const stock: StockItemInfo[] = await call.tally.stockItems(company);
  const units = await call.tally.units(company);
  const side = itemSide(type);
  const oldLedgers = new Set(before.map((i) => i.ledger));
  return inputs.map((input) => {
    const found = findNamed(call, stock, input.item, "stock item");
    const old = before.find((i) => same(i.item, found.name));
    const wanted = input.ledger ?? ledger;
    const itemLedger =
      wanted === undefined
        ? (old?.ledger ?? (oldLedgers.size === 1 ? [...oldLedgers][0] : undefined))
        : exact(wanted);
    if (itemLedger === undefined) {
      const kind = side === "credit" && type === "sales" ? "sales" : "sales or purchase";
      throw new ToolError(`Give "ledger": the ${kind} ledger of the items.`);
    }
    const unit =
      input.unit === undefined
        ? found.unit
        : findNamed(
            call,
            units.map((u) => ({ name: u.name, aliases: u.formalName ? [u.formalName] : [] })),
            input.unit,
            "unit",
          ).name;
    if (!unit) {
      throw new ToolError(
        `${call.shown.text(found.name)} has no unit in Tally. Give "unit", for example "Nos".`,
      );
    }
    const description = input.description ?? old?.description;
    return {
      item: found.name,
      unit,
      ledger: itemLedger,
      side,
      quantity: input.quantity,
      rate: input.rate,
      amountPaise: input.amountPaise,
      ...(input.discountPercent === undefined ? {} : { discountPercent: input.discountPercent }),
      ...(description === undefined ? {} : { description }),
    };
  });
}

/** The party line last: the sum of everything else, on the other side. */
export async function buildInvoice(
  context: BuildContext,
  type: InvoiceType,
  input: InvoiceInput,
  before: Voucher | undefined,
): Promise<Built> {
  const { exact, held } = context;
  const words = type.replace("_", " ");
  const partyName = input.party === undefined ? before?.party?.ledger : exact(input.party);
  if (partyName === undefined) {
    throw new ToolError(`A ${words} needs "party": the customer or supplier ledger.`);
  }
  const moved = before?.party !== undefined && held(before.party.ledger) !== held(partyName);
  const party = {
    // What was filled in for another party does not belong to a new one.
    ...(before?.party && !moved ? before.party : {}),
    ledger: partyName,
    ...(input.placeOfSupply === undefined ? {} : { placeOfSupply: input.placeOfSupply }),
  };
  const oldParty = before?.lines.find((l) => same(l.ledger, before.party?.ledger ?? ""));
  const changes =
    input.items !== undefined ||
    input.taxes !== undefined ||
    input.ledger !== undefined ||
    input.amountPaise !== undefined;

  if (input.lines && changes && input.items === undefined) {
    throw new ToolError(
      'Give either "lines" with every ledger, or "ledger", "amount" and "taxes".',
    );
  }

  const items = input.items
    ? await buildItems(context, type, input.items, input.ledger, before?.items ?? [])
    : before?.items;

  let lines: VoucherLine[];
  if (input.lines) {
    const unused = [...(before?.lines ?? [])];
    lines = input.lines.map((l) => {
      const line: VoucherLine = {
        ledger: exact(l.ledger),
        side: l.side,
        amountPaise: l.amountPaise,
      };
      const at = unused.findIndex((o) => held(o.ledger) === line.ledger && o.side === line.side);
      const old = at < 0 ? undefined : unused.splice(at, 1)[0];
      // As on other entries, a bill already there stays unless another is given.
      const bills = l.bill
        ? [billFor(l.bill, line.amountPaise, type)]
        : old && keptBills(line, old);
      if (bills) line.bills = bills;
      return line;
    });
  } else if (before && !changes) {
    lines = before.lines.map((l) =>
      moved && l === oldParty ? { ...l, ledger: partyName, bills: [] } : l,
    );
  } else {
    const side = itemSide(type);
    const value: VoucherLine[] = [];
    if (!items) {
      if (input.amountPaise === undefined || input.ledger === undefined) {
        throw new ToolError(
          `Give "items", or for a ${words} without stock "ledger" and "amount" (before tax)` +
            `${before ? ', and "taxes" again' : ""}.`,
        );
      }
      value.push({ ledger: exact(input.ledger), side, amountPaise: input.amountPaise });
    } else if (input.amountPaise !== undefined) {
      throw new ToolError(
        '"amount" is only for an invoice without stock: each item has its own amount. Use "total" ' +
          "to check the total.",
      );
    }
    let taxes: VoucherLine[];
    if (input.taxes) {
      taxes = input.taxes.map((t) => ({
        ledger: exact(t.ledger),
        side: t.side ?? side,
        amountPaise: t.amountPaise,
      }));
    } else if (before && items) {
      // The tax of the entry stays; the change service warns if it no longer fits.
      taxes = before.lines.filter((l) => l !== oldParty);
    } else if (before) {
      throw new ToolError('Give "taxes" again, as a list; [] if there is no tax.');
    } else {
      taxes = [];
    }
    const total = net(side, [...(items ?? []), ...value, ...taxes]);
    if (total <= 0) {
      throw new ToolError(
        `${STOPPED} The amounts do not give a total above zero. Check the sides.`,
      );
    }
    const line: VoucherLine = { ledger: partyName, side: partySide(type), amountPaise: total };
    const bills = oldParty && !moved ? keptBills(line, oldParty) : undefined;
    if (bills) line.bills = bills;
    lines = [line, ...value, ...taxes];
  }

  lines = lines.map((l) => {
    if (l.bills?.length !== 0) return l;
    const { bills: _, ...rest } = l;
    return rest;
  });
  if (input.totalPaise !== undefined) {
    const own = lines.filter((l) => same(l.ledger, partyName));
    const total = net(partySide(type), own);
    if (total !== input.totalPaise) {
      throw new ToolError(
        `${STOPPED} The items, value and taxes come to ${rupees(total)}, but "total" is ` +
          `${rupees(input.totalPaise)}. Correct an amount, add the missing tax or round-off to ` +
          '"taxes", or leave "total" out.',
      );
    }
  }
  return { lines, items, party };
}

/** What is said about the party and stock lines of an invoice. */
export function partyText(call: Call, voucher: Pick<Voucher, "party">, companyState?: string) {
  const { party } = voucher;
  if (!party) return [];
  const { shown } = call;
  const out = [`party: ${shown.text(party.ledger)}`];
  if (party.gstin !== undefined) out.push(`party GSTIN: ${shown.private(party.gstin)}`);
  if (party.state !== undefined) out.push(`party state: ${shown.private(party.state)}`);
  if (party.registrationType !== undefined) {
    out.push(`party GST registration: ${party.registrationType}`);
  }
  if (party.placeOfSupply !== undefined) {
    out.push(`place of supply: ${shown.private(party.placeOfSupply)}`);
    // Enough to choose the tax when the state itself is hidden.
    if (shown.hide && companyState) {
      const within = same(party.placeOfSupply, companyState);
      out.push(`supply is ${within ? "within" : "outside"} the company's state`);
    }
  }
  return out;
}

export function itemText(call: Call, items: readonly VoucherItem[] | undefined): string[] {
  const { shown } = call;
  return (items ?? []).map(
    (i) =>
      `- item ${shown.text(i.item)}: ${i.quantity} ${shown.text(i.unit)} at ${i.rate}` +
      `${i.discountPercent ? ` less ${i.discountPercent}%` : ""} = ${amount(i)} to ` +
      `${shown.text(i.ledger)}` +
      (i.description ? ` (${shown.text(i.description, 200)})` : ""),
  );
}
