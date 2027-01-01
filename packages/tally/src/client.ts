/**
 * Writing. Tally's import is forgiving in dangerous ways, so every write checks first and reads
 * back afterwards. See docs/tally-notes.md for what was observed.
 */
import {
  isInvoice,
  ledgerPostings,
  LedgerSchema,
  quoted,
  StockItemSchema,
  VoucherSchema,
  type Ledger,
  type RegistrationType,
  type StockItem,
  type Voucher,
  type VoucherItem,
  type VoucherLine,
  type VoucherParty,
  type VoucherType,
  CONTACT_FIELDS,
  type ContactField,
} from "@otm/shared";

import { TallyError, type NeedsCheck } from "./errors.ts";
import {
  datedRecords as rawRecords,
  gstOfMaster,
  masterName,
  recordOn,
  stockItemOf,
  today,
} from "./gst.ts";
import { partyXml, stockEntryXml } from "./invoice-xml.ts";
import { rank } from "./fuzzy.ts";
import { lockedMessage, matchItems, matchLines } from "./locked.ts";
import {
  AS_PER_MASTERS,
  collectionItems,
  importResult,
  registrationTypeOf,
  type ImportResult,
} from "./parse.ts";
import { findLedger, remoteIdFor, TallyReader } from "./reader.ts";
import { collectionRequest, importRequest } from "./requests.ts";
import { stockItemXml } from "./stock-xml.ts";
import type {
  LedgerInfo,
  LedgerWriteResult,
  StockItemDetail,
  StockItemInfo,
  StockItemWriteResult,
  VoucherDetail,
  VoucherWriteResult,
  WriteResult,
} from "./types.ts";
import { compactDate, namedDate, signedPaise, tallyAmount, toAmount } from "./values.ts";
import {
  child,
  children,
  childText,
  decodeXml,
  escapeXml,
  rawChildren,
  rawElements,
  type XmlNode,
} from "./xml.ts";

const TYPE_NAMES: Record<VoucherType, string> = {
  journal: "Journal",
  payment: "Payment",
  receipt: "Receipt",
  contra: "Contra",
  sales: "Sales",
  purchase: "Purchase",
  credit_note: "Credit Note",
  debit_note: "Debit Note",
};

const INVOICE_VIEW = "Invoice Voucher View";
const ACCOUNTING_VIEW = "Accounting Voucher View";
const viewOf = (type: VoucherType): string => (isInvoice(type) ? INVOICE_VIEW : ACCOUNTING_VIEW);

const STOCK_ITEM_DETAIL_FIELDS =
  "NAME,PARENT,BASEUNITS,ADDITIONALUNITS,GUID,MASTERID,ALTERID,CLOSINGBALANCE,CLOSINGRATE," +
  "CLOSINGVALUE,OPENINGBALANCE,OPENINGRATE,OPENINGVALUE,GSTAPPLICABLE,GSTTYPEOFSUPPLY," +
  "ISBATCHWISEON,GSTDETAILS.*,HSNDETAILS.*,LANGUAGENAME.LIST";
/** What an invoice says about its party, besides the ledger. */
const PARTY_DETAILS = [
  ["state", "the party's state"],
  ["gstin", "the party's GSTIN"],
  ["registrationType", "the party's GST registration"],
  ["placeOfSupply", "the place of supply"],
] as const;
const PARTY_FIELDS =
  "NAME,ISSEZPARTY,GSTDETAILS.*,LEDMAILINGDETAILS.*,LEDGSTREGDETAILS.*,COUNTRYOFRESIDENCE";

const BILL_TYPES = {
  new: "New Ref",
  against: "Agst Ref",
  advance: "Advance",
  on_account: "On Account",
} as const;

const REGISTRATION: Record<RegistrationType, string> = {
  regular: "Regular",
  composition: "Composition",
  unregistered: "Unregistered/Consumer",
  consumer: "Unregistered/Consumer",
  unknown: "Unknown",
};

const tag = (name: string, value: string): string => `<${name}>${escapeXml(value)}</${name}>`;

export interface ChangeOptions {
  /** The `alterId` seen when the change was prepared. A different one now stops the change. */
  expectedAlterId?: number;
  /** The entry's date as last seen. Makes finding it much faster. */
  date?: string;
}

export interface LedgerDetail extends LedgerInfo {
  ledger: Ledger;
  /** Fields Tally holds a value for that `ledger` leaves out, in plain words. */
  unsupported: string[];
}

export class TallyClient extends TallyReader {
  // ---- vouchers ----

  /**
   * The voucher as `createVoucher`, or with `tallyId` as `alterVoucher`, would write it: Tally's
   * spelling of every name, party details filled in. Refuses whatever they would refuse, and writes
   * nothing, so that it can be shown for approval.
   */
  async previewVoucher(
    company: string,
    input: Voucher,
    tallyId?: string,
    options: ChangeOptions = {},
  ): Promise<Voucher> {
    const voucher = VoucherSchema.parse(input);
    if (tallyId !== undefined) {
      return (await this.#planAlter(company, tallyId, voucher, options)).next;
    }
    await this.requireCompany(company);
    return (await this.#planCreate(company, voucher)).next;
  }

  /** Everything `createVoucher` checks and works out before writing. */
  async #planCreate(company: string, voucher: Voucher): Promise<{ next: Voucher; header: string }> {
    await this.requireDates(company, { from: voucher.date, to: voucher.date });
    return this.#prepare(company, voucher);
  }

  /**
   * Posts a voucher. `requestId` is kept in Tally, so calling again with the same one and the same
   * date never posts twice; after a lost reply, `getVoucher(company, { requestId, date })` tells
   * whether it arrived.
   */
  async createVoucher(
    company: string,
    input: Voucher,
    options: { requestId: string },
  ): Promise<VoucherWriteResult> {
    const voucher = VoucherSchema.parse(input);
    const remoteId = remoteIdFor(options.requestId);
    // Looks only in the voucher's own month, so that posting stays quick.
    const month = { from: `${voucher.date.slice(0, 7)}-01`, to: nextMonth(voucher.date) };
    const find = () => this.findIn(company, month, `$RemoteGUID = "${remoteId}"`);
    await this.requireCompany(company);
    const existing = await find();
    if (existing) return written(existing, "This entry was already posted.", true);

    const { next, header } = await this.#planCreate(company, voucher);
    const type = TYPE_NAMES[voucher.type];
    const result = await this.#import(
      "Vouchers",
      company,
      `<VOUCHER VCHTYPE="${type}" ACTION="Create" REMOTEID="${remoteId}" ` +
        `OBJVIEW="${viewOf(voucher.type)}">` +
        voucherBody(next, header) +
        "</VOUCHER>",
    );
    if (result.exceptions > 0) {
      // Tally keeps a failed voucher in its "import exceptions" list. Take it out again.
      await this.#import(
        "Vouchers",
        company,
        `<VOUCHER REMOTEID="${remoteId}" VCHTYPE="${type}" ACTION="Delete">` +
          `${tag("DATE", compactDate(voucher.date))}${tag("VOUCHERTYPENAME", type)}</VOUCHER>`,
      );
    }
    // "Altered" here means a failed attempt with this id was sitting in the exceptions list, or a
    // voucher with it was deleted earlier: Tally then creates it but reports ALTERED 1, CREATED 0.
    if (result.errors + result.exceptions > 0 || result.created + result.altered !== 1) {
      throw rejected(result);
    }
    const saved = await find();
    if (!saved) throw unconfirmed();
    confirm(saved, next);
    return written(saved, "Posted to Tally.", false);
  }

  /** Replaces a voucher. Refuses one holding anything the shared voucher form cannot keep. */
  async alterVoucher(
    company: string,
    tallyId: string,
    input: Voucher,
    options: ChangeOptions = {},
  ): Promise<VoucherWriteResult> {
    const voucher = VoucherSchema.parse(input);
    const plan = await this.#planAlter(company, tallyId, voucher, options);
    const { current, next, header, kept, keptStock, removed, byGuid } = plan;
    const result = await this.#import(
      "Vouchers",
      company,
      `<VOUCHER ${byMasterId(current)} ACTION="Alter" OBJVIEW="${viewOf(next.type)}">` +
        voucherBody(next, header, kept, keptStock) +
        (removed ? "<REFERENCEDATE></REFERENCEDATE>" : "") +
        "</VOUCHER>",
    );
    if (result.created > 0) {
      // Tally did not find the entry and made a second one. Remove it.
      await this.#removeStray(company, {
        date: next.date,
        masterId: result.lastId,
        voucherTypeName: current.voucherTypeName,
      });
      throw new TallyError(
        "changed",
        "The entry was changed in Tally while saving. Nothing was altered.",
      );
    }
    if (result.errors + result.exceptions > 0 || result.altered !== 1) throw rejected(result);
    const saved = await this.getVoucher(company, { tallyId, date: next.date });
    if (!saved) throw unconfirmed();
    confirm(saved, next, current.voucher ?? undefined);
    const now = await this.findWithXml(company, monthOf(next.date), byGuid);
    confirmKept([...kept.values(), ...keptStock.values()], now?.xml ?? "", saved);
    return written(saved, "Changed in Tally.", false);
  }

  /** Everything `alterVoucher` checks and works out before writing. */
  async #planAlter(company: string, tallyId: string, voucher: Voucher, options: ChangeOptions) {
    const current = await this.#current(company, tallyId, options);
    if (!current.voucher) {
      throw new TallyError(
        "unsupported",
        `This entry cannot be edited here without losing ${current.unsupported.join(", ")}. ` +
          "Change it in Tally.",
      );
    }
    if (current.voucher.type !== voucher.type) {
      throw new TallyError("unsupported", "The voucher type of an entry cannot be changed.");
    }
    // Tally keeps the stock lines when an alter sends none, so they cannot all be taken out.
    if (!current.voucher.items !== !voucher.items) {
      throw new TallyError(
        "unsupported",
        "An invoice cannot be changed between one with stock items and one without. Delete it " +
          "and enter it again.",
      );
    }
    await this.requireDates(company, { from: voucher.date, to: voucher.date });
    const prepared = await this.#prepare(company, voucher, current);
    const { header } = prepared;
    const next: Voucher = {
      ...prepared.next,
      voucherNumber: voucher.voucherNumber || current.voucherNumber,
    };
    const byGuid = `$Guid = "${current.tallyId}"`;
    const original = await this.findWithXml(company, monthOf(current.date), byGuid);
    if (!original || original.detail.alterId !== current.alterId) {
      throw new TallyError("changed", "This entry was changed in Tally in the meantime.");
    }
    const blocks = blocksOf(original.xml, current.voucher);
    const partyChanged =
      !!next.party && loose(next.party.ledger) !== loose(current.voucher.party?.ledger ?? "");
    if (partyChanged && hasPartyDetails(original.xml)) {
      throw new TallyError(
        "unsupported",
        "This invoice holds the address of its party, which would stay behind. Change the " +
          "party in Tally, or delete the invoice and enter it again.",
      );
    }
    const kept = keptLines(original.detail, blocks.ledgers, next);
    const keptStock = keptItems(current.voucher.items, blocks.items, next.items);
    // A changed party must not keep what was said about the old one.
    const removed = current.voucher.referenceDate && !next.referenceDate;
    return { current, next, header, kept, keptStock, removed, byGuid };
  }

  async deleteVoucher(
    company: string,
    tallyId: string,
    options: ChangeOptions = {},
  ): Promise<WriteResult & { deleted: VoucherDetail }> {
    const current = await this.#current(company, tallyId, options);
    const result = await this.#import(
      "Vouchers",
      company,
      `<VOUCHER ${byMasterId(current)} ACTION="Delete"></VOUCHER>`,
    );
    if (result.errors + result.exceptions > 0 || result.deleted !== 1) throw rejected(result);
    const month = { from: `${current.date.slice(0, 7)}-01`, to: nextMonth(current.date) };
    if (await this.findIn(company, month, `$Guid = "${current.tallyId}"`)) throw unconfirmed();
    return {
      ok: true,
      message: "Deleted from Tally.",
      tallyId,
      masterId: current.masterId,
      alterId: current.alterId,
      voucherNumber: current.voucherNumber,
      alreadyPosted: false,
      deleted: current,
    };
  }

  /** Removes the second entry an alter made, or says what is left in Tally. */
  async #removeStray(company: string, stray: NeedsCheck): Promise<void> {
    let reason: string;
    try {
      const removed = await this.#import(
        "Vouchers",
        company,
        `<VOUCHER ${byMasterId(stray)} ACTION="Delete"></VOUCHER>`,
      );
      if (removed.deleted === 1 && removed.errors + removed.exceptions === 0) return;
      reason = removed.message;
    } catch (error) {
      reason = error instanceof Error ? error.message : String(error);
    }
    throw new TallyError(
      "changed",
      "The entry was changed in Tally while saving. The original was not altered, but a second " +
        `${stray.voucherTypeName} entry dated ${stray.date} (Tally number ${stray.masterId}) was ` +
        `made and could not be removed. Check it in Tally and delete it. ${reason}`.trim(),
      true,
      stray,
    );
  }

  async #current(company: string, tallyId: string, options: ChangeOptions): Promise<VoucherDetail> {
    const current = await this.getVoucher(company, {
      tallyId,
      ...(options.date === undefined ? {} : { date: options.date }),
    });
    if (!current) throw new TallyError("not_found", "That entry is no longer in Tally.");
    checkUnchanged(current.alterId, options);
    return current;
  }

  /** Replaces each ledger name with Tally's own spelling, or explains which one is missing. */
  #checkLedgers(
    ledgers: LedgerInfo[],
    lines: VoucherLine[],
    present: readonly { ledger: string }[] = [],
  ): VoucherLine[] {
    return lines.map((line) => {
      // The shared form trims names, so keep the exact ledger the entry already uses.
      const kept = present.find(
        (p) => p.ledger.trim().toLowerCase() === line.ledger.trim().toLowerCase(),
      );
      const found = findLedger(ledgers, kept?.ledger ?? line.ledger);
      if (!found) throw this.unknownLedger(line.ledger, ledgers);
      return { ...line, ledger: found.name };
    });
  }

  /**
   * The voucher as it is to be sent, with Tally's own spelling of every name, and for an invoice
   * what is said about its party. Refuses what Tally would take silently and record wrongly.
   */
  async #prepare(
    company: string,
    voucher: Voucher,
    current?: VoucherDetail,
  ): Promise<{ next: Voucher; header: string }> {
    const present = current?.lines ?? [];
    // Read once for all that follows: a large company has many ledgers.
    const all = await this.ledgers(company);
    const lines = this.#checkLedgers(all, voucher.lines, present);
    if (!isInvoice(voucher.type) || !voucher.party) {
      return { next: { ...voucher, lines }, header: "" };
    }
    let items = voucher.items;
    if (items) {
      const ledgers = this.#checkLedgers(
        all,
        items.map((i) => ({ ledger: i.ledger, side: i.side, amountPaise: i.amountPaise })),
        present,
      );
      items = items.map((item, at) => ({ ...item, ledger: ledgers[at]!.ledger }));
      items = await this.#checkItems(company, voucher.date, items, current?.voucher?.items);
    }
    const wanted = voucher.party.ledger;
    // Tally has one value for a consumer and an unregistered party, and reads back the latter.
    const registered = voucher.party.registrationType;
    const own = lines.find((l) => loose(l.ledger) === loose(wanted));
    const party: VoucherParty = {
      ...voucher.party,
      ledger: own?.ledger ?? wanted,
      ...(registered === "consumer" ? { registrationType: "unregistered" as const } : {}),
    };
    const next: Voucher = { ...voucher, lines, party, ...(items ? { items } : {}) };

    const used = ledgerPostings(next).map((p) => p.ledger);
    // The masters as they were on the voucher's date: a back-dated entry takes the old ones.
    const facts = await this.#partyFacts(company, voucher.date, party.ledger, used, all);
    const before = current?.voucher?.party;
    if (before && loose(before.ledger) === loose(party.ledger)) {
      // Tally keeps what an alter leaves out, so what was taken out is sent empty.
      const cleared = Object.fromEntries(
        PARTY_DETAILS.filter(([field]) => before[field] && !party[field]).map(([field]) => [
          field,
          "",
        ]),
      );
      return { next, header: partyXml({ ...party, ...cleared }) };
    }
    const sale = voucher.type === "sales" || voucher.type === "credit_note";
    const state = party.state ?? facts.state;
    const supply =
      party.placeOfSupply ?? (sale ? state : (await this.companyTaxInfo(company)).state);
    const filled = {
      ...party,
      ...(state ? { state } : {}),
      ...(!party.gstin && facts.gstin ? { gstin: facts.gstin } : {}),
      ...(!party.registrationType && facts.registrationType
        ? { registrationType: facts.registrationType }
        : {}),
      ...(supply ? { placeOfSupply: supply } : {}),
    };
    const country = facts.country || (state ? "India" : "");
    // On an alter to another party, empty values clear what was said about the old one.
    const header = before
      ? partyXml({
          state: "",
          gstin: "",
          placeOfSupply: "",
          registrationType: "",
          ...filled,
          country,
        }) +
        ["PARTYNAME", "PARTYMAILINGNAME", "BASICBASEPARTYNAME", "BASICBUYERNAME"]
          .map((name) => tag(name, party.ledger))
          .join("")
      : partyXml({ ...filled, ...(country ? { country } : {}) });
    return { next: { ...next, party: filled }, header };
  }

  /** What the party ledger says, refusing supplies this app does not handle. */
  async #partyFacts(
    company: string,
    voucherDate: string,
    party: string,
    used: string[],
    ledgers: LedgerInfo[],
  ): Promise<{
    state?: string;
    country?: string;
    gstin?: string;
    registrationType?: RegistrationType;
  }> {
    const ids = [party, ...used].flatMap((name) => findLedger(ledgers, name)?.masterId ?? []);
    const { nodes, raw } = await this.masters(
      company,
      "Ledger",
      "LEDGER",
      PARTY_FIELDS,
      [...new Set(ids)].map((id) => `$MasterID = ${id}`).join(" OR "),
    );
    const date = compactDate(voucherDate);
    let found: XmlNode | undefined;
    let xml = "";
    nodes.forEach((node, at) => {
      if (gstOfMaster(raw[at] ?? "", date).reverseCharge) {
        throw new TallyError(
          "unsupported",
          `The ledger ${quoted(masterName(node))} is under reverse charge, which is not ` +
            "supported yet. Enter this invoice in Tally.",
        );
      }
      if (masterName(node) === party) {
        found = node;
        xml = raw[at] ?? "";
      }
    });
    const mailing = recordOn(rawRecords(xml, "LEDMAILINGDETAILS.LIST"), date)?.node;
    const registration = recordOn(rawRecords(xml, "LEDGSTREGDETAILS.LIST"), date)?.node;
    const type = childText(registration, "GSTREGISTRATIONTYPE");
    const country = childText(mailing, "COUNTRY") || childText(found, "COUNTRYOFRESIDENCE");
    if (country !== "" && country !== "India") {
      throw new TallyError(
        "unsupported",
        `${quoted(party)} is outside India. Exports and imports are not supported yet.`,
      );
    }
    if (childText(found, "ISSEZPARTY") === "Yes" || /SEZ/i.test(type)) {
      throw new TallyError(
        "unsupported",
        `${quoted(party)} is in a special economic zone, which is not supported yet.`,
      );
    }
    const state = childText(mailing, "STATE");
    const gstin = childText(registration, "GSTIN");
    const registrationType = registrationTypeOf(type);
    return {
      ...(state ? { state } : {}),
      ...(country ? { country } : {}),
      ...(gstin ? { gstin } : {}),
      ...(registrationType ? { registrationType } : {}),
    };
  }

  /** New and changed stock lines only: the others go back to Tally as it wrote them. */
  async #checkItems(
    company: string,
    date: string,
    items: VoucherItem[],
    before: readonly VoucherItem[] | undefined,
  ): Promise<VoucherItem[]> {
    const kept = matchItems(before ?? [], items);
    if (kept.size === items.length) return items;
    const about = await this.companyTaxInfo(company);
    const refuse = (message: string): TallyError => new TallyError("unsupported", message);
    if (!about.inventory) throw refuse("Inventory is not turned on for this company in Tally.");
    if (about.godowns) {
      throw refuse("This company uses more than one godown, which is not supported yet.");
    }
    const all = await this.stockItems(company);
    const units = await this.units(company);
    const found = items.map((item, at) => {
      if (kept.has(at)) return undefined;
      const known = findStockItem(all, item.item);
      if (!known) throw unknownStockItem(item.item, all);
      return known;
    });
    const ids = found.flatMap((item) => item?.masterId ?? []);
    const { nodes, raw } = await this.masters(
      company,
      "StockItem",
      "STOCKITEM",
      STOCK_ITEM_DETAIL_FIELDS,
      [...new Set(ids)].map((id) => `$MasterID = ${id}`).join(" OR "),
    );
    return items.map((item, at) => {
      const known = found[at];
      if (!known) return item;
      const name = quoted(known.name);
      const index = nodes.findIndex((n) => masterName(n) === known.name);
      if (childText(nodes[index], "ISBATCHWISEON") === "Yes") {
        throw refuse(`${name} is kept in batches, which are not supported yet.`);
      }
      if (gstOfMaster(raw[index] ?? "", compactDate(date)).reverseCharge) {
        throw refuse(`${name} is under reverse charge, which is not supported yet.`);
      }
      // Tally silently drops the quantity in a unit it does not know.
      const unit = units.find((u) => loose(u.name) === loose(item.unit));
      if (!unit) throw new TallyError("not_found", `There is no unit ${quoted(item.unit)}.`);
      if (unit.compound) throw refuse("Compound units are not supported yet.");
      if (loose(unit.name) !== loose(known.unit)) {
        throw new TallyError(
          "invalid",
          known.unit === ""
            ? `${name} has no unit in Tally. Set one there first.`
            : `${name} is counted in ${known.unit}, not ${unit.name}.`,
        );
      }
      // Tally rounds these without a word, which the amount would then not match.
      if (places(item.quantity) > unit.decimalPlaces) {
        throw new TallyError(
          "invalid",
          `${unit.name} takes at most ${unit.decimalPlaces} decimal places in a quantity.`,
        );
      }
      if (places(item.rate) > 2 || places(item.discountPercent ?? "0") > 2) {
        throw new TallyError("invalid", "Give a rate and a discount with at most 2 decimals.");
      }
      return { ...item, item: known.name, unit: unit.name };
    });
  }

  // ---- stock items ----

  /** An item in the shared form, with the GST details in force on `asOf` (default: today). */
  async getStockItem(
    company: string,
    name: string,
    asOf?: string,
  ): Promise<StockItemDetail | null> {
    const info = findStockItem(await this.stockItems(company), name);
    if (!info) return null;
    const found = await this.#stockItemNode(company, info.masterId);
    if (!found) return null;
    const date = asOf === undefined ? today() : compactDate(asOf);
    return { ...info, ...stockItemOf(found.node, found.raw, date) };
  }

  async #stockItemNode(
    company: string,
    masterId: number,
  ): Promise<{ node: XmlNode; raw: string } | null> {
    const { nodes, raw } = await this.masters(
      company,
      "StockItem",
      "STOCKITEM",
      STOCK_ITEM_DETAIL_FIELDS,
      `$MasterID = ${masterId}`,
    );
    return nodes[0] ? { node: nodes[0], raw: raw[0] ?? "" } : null;
  }

  async createStockItem(company: string, input: StockItem): Promise<StockItemWriteResult> {
    const parsed = StockItemSchema.parse(input);
    const booksFrom = (await this.requireCompany(company)).booksFrom;
    const items = await this.stockItems(company);
    // Tally would silently change an existing item of the same name.
    const existing = findStockItem(items, parsed.name);
    if (existing) {
      throw new TallyError(
        "already_exists",
        `The stock item ${quoted(existing.name)} already exists.`,
      );
    }
    const item = await this.#checkStockMasters(company, parsed);
    const result = await this.#import(
      "All Masters",
      company,
      stockItemXml({ action: "Create", name: item.name, item, booksFrom }),
    );
    // Tally keeps a failed master in its import exceptions.
    if (result.exceptions > 0) await this.#removeStockItem(company, item.name);
    if (result.errors + result.exceptions > 0 || result.created !== 1) throw rejected(result);
    return this.#savedStockItem(company, item, "Stock item created in Tally.");
  }

  /** `changes` as for `alterLedger`: what is left out is kept. `name` is the present one. */
  async alterStockItem(
    company: string,
    name: string,
    changes: StockItem,
    options: ChangeOptions = {},
  ): Promise<StockItemWriteResult> {
    const parsed = StockItemSchema.parse(changes);
    const booksFrom = (await this.requireCompany(company)).booksFrom;
    const items = await this.stockItems(company);
    // Altering an item that is not there would create it.
    const current = findStockItem(items, name);
    if (!current) throw unknownStockItem(name, items);
    checkUnchanged(current.alterId, options);
    const clash = findStockItem(items, parsed.name);
    if (clash && clash.masterId !== current.masterId) {
      throw new TallyError(
        "already_exists",
        `The stock item ${quoted(clash.name)} already exists.`,
      );
    }
    const item = await this.#checkStockMasters(company, parsed);
    const found = await this.#stockItemNode(company, current.masterId);
    if (!found) throw new TallyError("changed", "This item was changed in Tally in the meantime.");
    const held = stockItemOf(found.node, found.raw, today());
    if (item.opening && held.unsupported.includes("batches")) {
      throw new TallyError("unsupported", "Change the opening stock of a batch item in Tally.");
    }
    const result = await this.#import(
      "All Masters",
      company,
      stockItemXml({
        action: "Alter",
        name: current.name,
        item,
        booksFrom,
        existing: found.raw,
        current: held.item,
        aliases: current.aliases,
      }),
    );
    if (result.errors + result.exceptions > 0 || result.altered !== 1) throw rejected(result);
    return this.#savedStockItem(company, item, "Stock item changed in Tally.");
  }

  async deleteStockItem(
    company: string,
    name: string,
    options: ChangeOptions = {},
  ): Promise<WriteResult> {
    const items = await this.stockItems(company);
    const current = findStockItem(items, name);
    if (!current) throw unknownStockItem(name, items);
    checkUnchanged(current.alterId, options);
    const result = await this.#removeStockItem(company, current.name);
    if (result.errors + result.exceptions > 0 || result.deleted !== 1) {
      throw new TallyError(
        "rejected",
        `Tally would not delete ${quoted(current.name)}: ${result.message || "no reason given"} ` +
          "An item used in entries cannot be deleted.",
      );
    }
    if (findStockItem(await this.stockItems(company), current.name)) throw unconfirmed();
    const { tallyId, masterId, alterId } = current;
    return {
      ok: true,
      message: "Stock item deleted from Tally.",
      tallyId,
      masterId,
      alterId,
      alreadyPosted: false,
    };
  }

  /** A master Delete without its NAME.LIST stopped Tally in testing. Never send one without. */
  #removeStockItem(company: string, name: string): Promise<ImportResult> {
    return this.#import(
      "All Masters",
      company,
      `<STOCKITEM NAME="${escapeXml(name)}" ACTION="Delete">` +
        `<NAME.LIST>${tag("NAME", name)}</NAME.LIST></STOCKITEM>`,
    );
  }

  /** The group and unit named must exist: Tally's answer to a missing one is an exception. */
  async #checkStockMasters(company: string, item: StockItem): Promise<StockItem> {
    let { group, unit } = item;
    if (group !== undefined) {
      const found = (await this.stockGroups(company)).find((g) => loose(g.name) === loose(group!));
      if (!found) throw new TallyError("not_found", `There is no stock group ${quoted(group)}.`);
      group = found.name;
    }
    if (unit !== undefined) {
      const found = (await this.units(company)).find((u) => loose(u.name) === loose(unit!));
      if (!found) throw new TallyError("not_found", `There is no unit ${quoted(unit)}.`);
      if (found.compound) throw new TallyError("unsupported", "Compound units are not supported.");
      unit = found.name;
    }
    return { ...item, ...(group ? { group } : {}), ...(unit ? { unit } : {}) };
  }

  async #savedStockItem(
    company: string,
    sent: StockItem,
    message: string,
  ): Promise<StockItemWriteResult> {
    const from = sent.gstFrom;
    const saved = await this.getStockItem(
      company,
      sent.name,
      from && compactDate(from) > today() ? from : undefined,
    );
    if (!saved) throw unconfirmed();
    confirmStockItem(saved, sent);
    const { tallyId, masterId, alterId } = saved;
    return {
      ok: true,
      message,
      name: saved.name,
      tallyId,
      masterId,
      alterId,
      alreadyPosted: false,
    };
  }

  // ---- ledgers ----

  /** A ledger in the shared form, or `null`. Also answers "did my create arrive?". */
  async getLedger(company: string, name: string): Promise<LedgerDetail | null> {
    const info = findLedger(await this.ledgers(company), name);
    if (!info) return null;
    const node = await this.#ledgerNode(company, info.masterId);
    const mailing = inForce(children(node, "LEDMAILINGDETAILS.LIST"));
    const gst = inForce(children(node, "LEDGSTREGDETAILS.LIST"));
    const gstType = childText(gst, "GSTREGISTRATIONTYPE");
    const opening = signedPaise(childText(node, "OPENINGBALANCE"));
    const creditPeriod = childText(node, "BILLCREDITPERIOD");
    const days = /^(\d+)\s*Days?$/i.exec(creditPeriod)?.[1];
    const registrationType = Object.entries(REGISTRATION).find(([, v]) => v === gstType)?.[0];
    const optional = {
      address: children(child(mailing, "ADDRESS.LIST"), "ADDRESS")
        .map((a) => a.text)
        .join("\n"),
      state: childText(mailing, "STATE"),
      country: childText(mailing, "COUNTRY"),
      pincode: childText(mailing, "PINCODE"),
      gstin: childText(gst, "GSTIN"),
      registrationType,
      ...Object.fromEntries(CONTACT_FIELDS.map((f) => [f, childText(node, CONTACT_TAGS[f])])),
    };
    const raw = {
      name: info.name,
      group: info.group || "Primary",
      billWise: childText(node, "ISBILLWISEON") === "Yes",
      ...(days === undefined ? {} : { creditDays: Number(days) }),
      ...(opening === 0 ? {} : { openingBalance: toAmount(opening) }),
      ...Object.fromEntries(Object.entries(optional).filter(([, v]) => v)),
    };
    const unsupported = new Set<string>();
    if (creditPeriod !== "" && days === undefined) unsupported.add("creditDays");
    if (gstType !== "" && registrationType === undefined) unsupported.add("registrationType");
    // Old entries in Tally can hold a GSTIN or pincode our rules would refuse; leave those out.
    let parsed = LedgerSchema.safeParse(raw);
    if (!parsed.success) {
      const bad = new Set(parsed.error.issues.map((i) => String(i.path[0])));
      for (const field of bad) unsupported.add(field);
      parsed = LedgerSchema.safeParse(
        Object.fromEntries(Object.entries(raw).filter(([k]) => !bad.has(k))),
      );
    }
    if (!parsed.success) {
      throw new TallyError("unsupported", "This ledger holds values that cannot be read here.");
    }
    return { ...info, ledger: parsed.data, unsupported: [...unsupported].map(fieldLabel) };
  }

  /** The mailing and GST records of a ledger, every dated one. */
  async #ledgerNode(company: string, masterId: number): Promise<XmlNode | undefined> {
    const xml = await this.transport.send(
      collectionRequest({
        type: "Ledger",
        company,
        fetch:
          "NAME,ISBILLWISEON,BILLCREDITPERIOD,OPENINGBALANCE,LEDMAILINGDETAILS.*," +
          `LEDGSTREGDETAILS.*,${Object.values(CONTACT_TAGS).join(",")}`,
        filter: `$MasterID = ${masterId}`,
      }),
    );
    return collectionItems(xml, "LEDGER")[0];
  }

  async createLedger(company: string, input: Ledger): Promise<LedgerWriteResult> {
    const ledger = LedgerSchema.parse(input);
    const booksFrom = (await this.requireCompany(company)).booksFrom;
    // Tally would silently change an existing ledger of the same name.
    const existing = findLedger(await this.ledgers(company), ledger.name);
    if (existing) {
      throw new TallyError("already_exists", `The ledger ${quoted(existing.name)} already exists.`);
    }
    await this.#requireGroup(company, ledger.group);
    const result = await this.#import(
      "All Masters",
      company,
      ledgerXml("Create", ledger.name, ledger, booksFrom),
    );
    if (result.exceptions > 0) await this.#removeLedger(company, ledger.name);
    if (result.errors + result.exceptions > 0 || result.created !== 1) throw rejected(result);
    return this.#savedLedger(company, ledger, "Ledger created in Tally.");
  }

  /** Changes the fields given; others stay. A different `name` renames the ledger. */
  async alterLedger(
    company: string,
    name: string,
    input: Ledger,
    options: ChangeOptions = {},
  ): Promise<LedgerWriteResult> {
    const ledger = LedgerSchema.parse(input);
    const booksFrom = (await this.requireCompany(company)).booksFrom;
    const ledgers = await this.ledgers(company);
    // Altering a ledger that is not there would create it.
    const current = findLedger(ledgers, name);
    if (!current) throw this.unknownLedger(name, ledgers);
    checkUnchanged(current.alterId, options);
    const clash = findLedger(ledgers, ledger.name);
    if (clash && clash.masterId !== current.masterId) {
      throw new TallyError("already_exists", `The ledger ${quoted(clash.name)} already exists.`);
    }
    await this.#requireGroup(company, ledger.group);
    // Tally replaces a whole list of dated records with what is sent, so send back what is there.
    const node = await this.#ledgerNode(company, current.masterId);
    const result = await this.#import(
      "All Masters",
      company,
      ledgerXml("Alter", current.name, ledger, booksFrom, node, current.aliases),
    );
    if (result.errors + result.exceptions > 0 || result.altered !== 1) throw rejected(result);
    return this.#savedLedger(company, ledger, "Ledger changed in Tally.");
  }

  async deleteLedger(
    company: string,
    name: string,
    options: ChangeOptions = {},
  ): Promise<WriteResult> {
    const ledgers = await this.ledgers(company);
    const current = findLedger(ledgers, name);
    if (!current) throw this.unknownLedger(name, ledgers);
    checkUnchanged(current.alterId, options);
    const result = await this.#removeLedger(company, current.name);
    if (result.errors + result.exceptions > 0 || result.deleted !== 1) {
      throw new TallyError(
        "rejected",
        `Tally would not delete ${quoted(current.name)}: ${result.message || "no reason given"} ` +
          "A ledger with entries cannot be deleted.",
      );
    }
    if (findLedger(await this.ledgers(company), current.name)) throw unconfirmed();
    return {
      ok: true,
      message: "Ledger deleted from Tally.",
      tallyId: current.tallyId,
      masterId: current.masterId,
      alterId: current.alterId,
      alreadyPosted: false,
    };
  }

  /** A master Delete without its NAME.LIST crashed Tally in testing. Never send one without. */
  #removeLedger(company: string, name: string): Promise<ImportResult> {
    return this.#import(
      "All Masters",
      company,
      `<LEDGER NAME="${escapeXml(name)}" ACTION="Delete">` +
        `<NAME.LIST>${tag("NAME", name)}</NAME.LIST></LEDGER>`,
    );
  }

  async #requireGroup(company: string, group: string): Promise<void> {
    const groups = await this.groups(company);
    if (groups.some((g) => g.name.toLowerCase() === group.toLowerCase())) return;
    throw new TallyError("not_found", `There is no group "${group}".`);
  }

  async #savedLedger(company: string, sent: Ledger, message: string): Promise<LedgerWriteResult> {
    const saved = await this.getLedger(company, sent.name);
    if (!saved) throw unconfirmed();
    confirmLedger(saved.ledger, sent);
    const { tallyId, masterId, alterId } = saved;
    return {
      ok: true,
      message,
      name: saved.name,
      tallyId,
      masterId,
      alterId,
      alreadyPosted: false,
    };
  }

  async #import(
    id: "All Masters" | "Vouchers",
    company: string,
    message: string,
  ): Promise<ImportResult> {
    // Checked right before sending: Tally may post to another company if this one was closed.
    await this.requireCompany(company);
    const xml = await this.transport.send(importRequest(id, company, message), { write: true });
    return importResult(xml);
  }
}

const monthOf = (date: string): { from: string; to: string } => ({
  from: `${date.slice(0, 7)}-01`,
  to: nextMonth(date),
});

function nextMonth(date: string): string {
  const [year = 0, month = 0] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
}

function checkUnchanged(alterId: number, options: ChangeOptions): void {
  if (options.expectedAlterId !== undefined && options.expectedAlterId !== alterId) {
    throw new TallyError("changed", "This entry was changed in Tally in the meantime.");
  }
}

/** The date must be the entry's present one, or Tally makes a new entry instead. */
function byMasterId(v: { date: string; masterId: number; voucherTypeName: string }): string {
  return (
    `DATE="${compactDate(v.date)}" TAGNAME="Master ID" TAGVALUE="${v.masterId}" ` +
    `VCHTYPE="${escapeXml(v.voucherTypeName)}"`
  );
}

const ENTRY_XML = /<ALLLEDGERENTRIES\.LIST>[\s\S]*?<\/ALLLEDGERENTRIES\.LIST>/g;

interface Blocks {
  /** The ledger lines as Tally wrote them, in the order of `voucher.lines`. */
  ledgers: string[];
  /** The stock lines, in the order of `voucher.items`. */
  items: string[];
}

function blocksOf(xml: string, voucher: Voucher): Blocks {
  if (!isInvoice(voucher.type)) {
    const ledgers = (xml.match(ENTRY_XML) ?? []).filter((block) => block.includes("<LEDGERNAME"));
    return { ledgers, items: [] };
  }
  const entry = rawElements(xml.slice(xml.indexOf("<COLLECTION")), "VOUCHER")[0] ?? "";
  const parts = rawChildren(entry);
  const of = (name: string, holding: string): string[] =>
    parts.filter((p) => p.name === name && p.xml.includes(holding)).map((p) => p.xml);
  return {
    ledgers: of("LEDGERENTRIES.LIST", "<LEDGERNAME"),
    items: of("ALLINVENTORYENTRIES.LIST", "<STOCKITEMNAME"),
  };
}

/** Header values naming the party's address, which an alter does not send. */
const hasPartyDetails = (xml: string): boolean =>
  /<(BASICBUYERADDRESS|ADDRESS|CONSIGNEEMAILINGNAME)[ >]/.test(
    xml.slice(xml.indexOf("<COLLECTION")),
  );

/**
 * The lines of `next` that are unchanged, as Tally wrote them, by their place in `next`. Sending
 * those back keeps what this package cannot express. Throws if a locked line would not be among
 * them.
 */
function keptLines(detail: VoucherDetail, blocks: string[], next: Voucher): Map<number, string> {
  const { kept, problems } = matchLines(detail, next);
  const sent = new Map<number, string>();
  const count = detail.voucher?.lines.length ?? detail.lines.length;
  const complete = blocks.length === count;
  if (complete) {
    const ledgers = new Set(ledgerPostings(next).map((l) => l.ledger.toLowerCase()));
    for (const [to, from] of kept) {
      const block = blocks[from];
      if (block === undefined) continue;
      // A line naming a party that has left the voucher is rebuilt instead.
      const party = /<BANKPARTYNAME>([^<]+)</.exec(block)?.[1];
      if (!party || ledgers.has(decodeXml(party).toLowerCase())) sent.set(to, block);
    }
  }
  // Without the XML of the lines, nothing locked can be kept.
  const [first] = complete
    ? problems
    : detail.lockedLines.map((l) => ({ ...l, problem: "changed" as const }));
  if (first) throw new TallyError("unsupported", lockedMessage(first));
  // Should the two checks above ever disagree, refuse rather than rebuild a locked line.
  const sentFrom = new Set([...sent.keys()].map((to) => kept.get(to)));
  const lost = detail.lockedLines.find((l) => !sentFrom.has(l.line));
  if (lost) {
    throw new TallyError("unsupported", lockedMessage({ ...lost, problem: "changed" }));
  }
  return sent;
}

const TYPED_GST = /<(GSTRATEINFERAPPLICABILITY|GSTHSNINFERAPPLICABILITY)[^>]*>([^<]*)</g;

/** As `keptLines`, for stock lines. One with GST details typed by hand must stay as it is. */
function keptItems(
  before: readonly VoucherItem[] | undefined,
  blocks: string[],
  next: readonly VoucherItem[] | undefined,
): Map<number, string> {
  const sent = new Map<number, string>();
  if (!before || !next) return sent;
  const complete = blocks.length === before.length;
  if (complete) {
    for (const [to, from] of matchItems(before, next)) sent.set(to, blocks[from]!);
  }
  const used = new Set(sent.values());
  const lost = blocks.find(
    (block) =>
      !used.has(block) &&
      // Tally also writes these empty, which is not typing.
      [...block.matchAll(TYPED_GST)].some((m) => !["", AS_PER_MASTERS].includes(m[2]!.trim())),
  );
  if (lost) {
    const name = decodeXml(/<STOCKITEMNAME>([^<]*)</.exec(lost)?.[1] ?? "");
    throw new TallyError(
      "unsupported",
      `The ${quoted(name)} stock line has GST details typed by hand, which would be lost. Leave ` +
        "that line as it is, or make this change in Tally.",
    );
  }
  return sent;
}

/** Every value in a line sent back must still be there. */
function confirmKept(kept: string[], xml: string, saved: VoucherDetail): void {
  // Tally gives these anew on every save.
  const own = new Set(["BATCHID", "BILLID"]);
  const values = (block: string): string[] =>
    [...block.matchAll(/<([A-Z0-9.]+)[^<>/]*>([^<]*[^<\s][^<]*)</g)]
      .filter((m) => !own.has(m[1]!))
      .map((m) => `${m[1]}=${m[2]!.trim()}`);
  const collection = xml.slice(xml.indexOf("<COLLECTION"));
  const held = ["ALLLEDGERENTRIES.LIST", "LEDGERENTRIES.LIST", "ALLINVENTORYENTRIES.LIST"].flatMap(
    (name) => rawElements(collection, name).map((block) => new Set(values(block))),
  );
  for (const block of kept) {
    const wanted = values(block);
    const at = held.findIndex((line) => wanted.every((v) => line.has(v)));
    if (at < 0) {
      throw new TallyError(
        "tally_exception",
        "Tally saved the entry, but some details of a line that was not being changed differ. " +
          "Check it in Tally.",
        true,
        { voucherTypeName: saved.voucherTypeName, date: saved.date, masterId: saved.masterId },
      );
    }
    held.splice(at, 1);
  }
}

/** `header` is what an invoice says about its party. */
function voucherBody(
  voucher: Voucher,
  header: string,
  kept: Map<number, string> = new Map(),
  keptStock: Map<number, string> = new Map(),
): string {
  const date = compactDate(voucher.date);
  const type = TYPE_NAMES[voucher.type];
  const invoice = isInvoice(voucher.type);
  const party = loose(voucher.party?.ledger ?? "");
  const list = invoice ? "LEDGERENTRIES.LIST" : "ALLLEDGERENTRIES.LIST";
  const lines = voucher.lines.map((line, at) => {
    const original = kept.get(at);
    if (original !== undefined) return original;
    const amount = tallyAmount(line.side, line.amountPaise);
    let bank = "";
    if (line.bank) {
      const { transactionType, instrumentNumber, instrumentDate, bankName } = line.bank;
      const transfer =
        transactionType === "neft" || transactionType === "rtgs" || transactionType === "imps";
      const kind = transfer
        ? "Inter Bank Transfer"
        : { cheque: "Cheque", upi: "UPI", card: "Card", other: "Others" }[transactionType];
      bank =
        "<BANKALLOCATIONS.LIST>" +
        tag("DATE", date) +
        tag("INSTRUMENTDATE", instrumentDate ? compactDate(instrumentDate) : date) +
        tag("TRANSACTIONTYPE", kind) +
        (transfer ? tag("TRANSFERMODE", transactionType.toUpperCase()) : "") +
        tag("INSTRUMENTNUMBER", instrumentNumber ?? "") +
        tag("BANKNAME", bankName ?? "") +
        tag("AMOUNT", amount) +
        "</BANKALLOCATIONS.LIST>";
    }
    const bills = (line.bills ?? []).map(
      (bill) =>
        "<BILLALLOCATIONS.LIST>" +
        (bill.name === undefined ? "" : tag("NAME", bill.name)) +
        tag("BILLTYPE", BILL_TYPES[bill.type]) +
        (bill.dueDate ? tag("BILLCREDITPERIOD", namedDate(bill.dueDate)) : "") +
        tag("AMOUNT", tallyAmount(line.side, bill.amountPaise)) +
        "</BILLALLOCATIONS.LIST>",
    );
    return (
      `<${list}>` +
      tag("LEDGERNAME", line.ledger) +
      tag("ISDEEMEDPOSITIVE", line.side === "debit" ? "Yes" : "No") +
      (invoice && loose(line.ledger) === party ? tag("ISPARTYLEDGER", "Yes") : "") +
      tag("AMOUNT", amount) +
      bank +
      bills.join("") +
      `</${list}>`
    );
  });
  // Tally's invoice view takes the first ledger line for the party.
  const ofParty = (at: number): number => (loose(voucher.lines[at]!.ledger) === party ? 0 : 1);
  const ordered = invoice
    ? [...lines.keys()].toSorted((a, b) => ofParty(a) - ofParty(b)).map((at) => lines[at]!)
    : lines;
  const stock = (voucher.items ?? []).map((item, at) => keptStock.get(at) ?? stockEntryXml(item));
  return (
    tag("DATE", date) +
    // Otherwise Tally keeps the old effective date when an alter moves the entry.
    tag("EFFECTIVEDATE", date) +
    tag("VOUCHERTYPENAME", type) +
    (voucher.voucherNumber ? tag("VOUCHERNUMBER", voucher.voucherNumber) : "") +
    // Sent even when empty, so an alter can clear them.
    tag("NARRATION", voucher.narration ?? "") +
    tag("REFERENCE", voucher.reference ?? "") +
    (voucher.referenceDate ? tag("REFERENCEDATE", compactDate(voucher.referenceDate)) : "") +
    // An invoice without stock lines is refused, with no reason, unless its view is named.
    tag("PERSISTEDVIEW", viewOf(voucher.type)) +
    (invoice
      ? tag("ISINVOICE", "Yes") + tag("PARTYLEDGERNAME", voucher.party?.ledger ?? "") + header
      : "") +
    stock.join("") +
    ordered.join("")
  );
}

function ledgerXml(
  action: "Create" | "Alter",
  currentName: string,
  ledger: Ledger,
  booksFrom: string,
  existing?: XmlNode,
  aliases: readonly string[] = [],
): string {
  const { address, state, country, pincode, gstin, registrationType } = ledger;
  const names = [ledger.name, ...aliases.filter((a) => a !== ledger.name)];
  let xml =
    `<LEDGER NAME="${escapeXml(currentName)}" ACTION="${action}">` +
    `<NAME.LIST>${names.map((n) => tag("NAME", n)).join("")}</NAME.LIST>` +
    // "Primary" is how Tally's own top-level ledger reads back; it is not a group to set.
    tag("PARENT", ledger.group);
  if (ledger.openingBalance) {
    const { side, amountPaise } = ledger.openingBalance;
    xml += tag("OPENINGBALANCE", tallyAmount(side, amountPaise));
  }
  if (ledger.billWise !== undefined) xml += tag("ISBILLWISEON", ledger.billWise ? "Yes" : "No");
  if (ledger.creditDays !== undefined) {
    xml += tag("BILLCREDITPERIOD", `${ledger.creditDays} Days`);
  }
  // Plain fields. Tally keeps one that is not sent, and clears one sent empty.
  for (const field of CONTACT_FIELDS) {
    const value = ledger[field];
    if (value !== undefined) xml += tag(CONTACT_TAGS[field], value);
  }
  const mailing = inForce(children(existing, "LEDMAILINGDETAILS.LIST").filter(hasValue));
  const mailingName = childText(mailing, "MAILINGNAME");
  // A mailing name of its own is left alone. One that was just the ledger's name follows a rename.
  const renames = ledger.name !== currentName && mailingName === currentName;
  if (renames || [address, state, country, pincode].some((v) => v !== undefined)) {
    const changes: Record<string, string> = {
      ...(renames || mailingName === "" ? { MAILINGNAME: tag("MAILINGNAME", ledger.name) } : {}),
      ...(address === undefined
        ? {}
        : {
            "ADDRESS.LIST": `<ADDRESS.LIST TYPE="String">${address
              .split(/\r?\n/)
              .map((line) => tag("ADDRESS", line))
              .join("")}</ADDRESS.LIST>`,
          }),
      ...(state === undefined ? {} : { STATE: tag("STATE", state) }),
      ...(country === undefined ? {} : { COUNTRY: tag("COUNTRY", country) }),
      ...(pincode === undefined ? {} : { PINCODE: tag("PINCODE", pincode) }),
    };
    xml += datedRecords("LEDMAILINGDETAILS.LIST", existing, booksFrom, changes);
  }
  if (gstin !== undefined || registrationType !== undefined) {
    const changes: Record<string, string> = {
      ...(registrationType === undefined
        ? {}
        : { GSTREGISTRATIONTYPE: tag("GSTREGISTRATIONTYPE", REGISTRATION[registrationType]) }),
      ...(gstin === undefined ? {} : { GSTIN: tag("GSTIN", gstin) }),
    };
    // A new record needs a type; an existing one keeps its own.
    xml += datedRecords("LEDGSTREGDETAILS.LIST", existing, booksFrom, changes, {
      GSTREGISTRATIONTYPE: tag("GSTREGISTRATIONTYPE", REGISTRATION.regular),
    });
  }
  return `${xml}</LEDGER>`;
}

/** The record that applies today: the newest one not dated later, else the first. */
function inForce(records: XmlNode[]): XmlNode | undefined {
  const date = today();
  const sorted = records.toSorted((a, b) =>
    childText(a, "APPLICABLEFROM").localeCompare(childText(b, "APPLICABLEFROM")),
  );
  return sorted.findLast((r) => childText(r, "APPLICABLEFROM") <= date) ?? sorted[0];
}

/** Every dated record of one kind, with `changes` made to the one in force. */
function datedRecords(
  listName: string,
  existing: XmlNode | undefined,
  booksFrom: string,
  changes: Record<string, string>,
  defaults: Record<string, string> = {},
): string {
  const records = children(existing, listName).filter(hasValue);
  const current = inForce(records);
  const build = (record: XmlNode | undefined): string => {
    const own = (record?.children ?? []).filter(hasValue);
    const has = new Set(own.map((c) => c.name));
    const changed = record === current ? changes : {};
    const added = Object.entries(record === current ? { ...defaults, ...changes } : {})
      .filter(([name]) => !has.has(name))
      .map(([, value]) => value);
    const kept = own.map((c) => changed[c.name] ?? render(c));
    const from = record ? "" : tag("APPLICABLEFROM", compactDate(booksFrom));
    return `<${listName}>${from}${kept.join("")}${added.join("")}</${listName}>`;
  };
  return current ? records.map(build).join("") : build(undefined);
}

function hasValue(node: XmlNode): boolean {
  return node.children.length > 0 ? node.children.some(hasValue) : node.text.trim() !== "";
}

function render(node: XmlNode): string {
  const attrs = Object.entries(node.attrs)
    .map(([name, value]) => ` ${name}="${escapeXml(value)}"`)
    .join("");
  const inner =
    node.children.length > 0
      ? node.children.filter(hasValue).map(render).join("")
      : escapeXml(node.text);
  return `<${node.name}${attrs}>${inner}</${node.name}>`;
}

const CONTACT_TAGS: Record<ContactField, string> = {
  contactName: "LEDGERCONTACT",
  phone: "LEDGERPHONE",
  mobile: "LEDGERMOBILE",
  fax: "LEDGERFAX",
  email: "EMAIL",
  emailCc: "EMAILCC",
  website: "WEBSITE",
};

const FIELD_LABELS: Record<string, string> = {
  contactName: "contact name",
  phone: "phone number",
  mobile: "mobile number",
  fax: "fax number",
  email: "e-mail",
  emailCc: "CC e-mail",
  website: "website",
  gstin: "GSTIN",
  pincode: "pincode",
  registrationType: "GST registration type",
  creditDays: "credit period",
};
const fieldLabel = (field: string): string => FIELD_LABELS[field] ?? field;

function written(
  saved: VoucherDetail,
  message: string,
  alreadyPosted: boolean,
): VoucherWriteResult {
  const { tallyId, masterId, alterId, voucherNumber } = saved;
  return { ok: true, message, tallyId, masterId, alterId, voucherNumber, alreadyPosted, saved };
}

function rejected(result: ImportResult): TallyError {
  return new TallyError(
    "rejected",
    result.message
      ? `Tally refused: ${result.message}`
      : "Tally refused the entry without a reason.",
  );
}

function unconfirmed(): TallyError {
  return new TallyError(
    "tally_exception",
    "Tally accepted the change, but it could not be confirmed. Check the entry in Tally.",
    true,
  );
}

/** Compares the fields sent with what Tally now holds. */
function confirmLedger(saved: Ledger, sent: Ledger): void {
  const text = (value: string | undefined): string =>
    (value ?? "")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n");
  const differs: string[] = [];
  if (text(saved.name) !== text(sent.name)) differs.push("name");
  if (saved.group.toLowerCase() !== sent.group.toLowerCase()) differs.push("group");
  for (const field of [
    "address",
    "state",
    "country",
    "pincode",
    "gstin",
    ...CONTACT_FIELDS,
  ] as const) {
    if (sent[field] !== undefined && text(saved[field]) !== text(sent[field])) differs.push(field);
  }
  const type = sent.registrationType;
  if (type && REGISTRATION[saved.registrationType ?? "unknown"] !== REGISTRATION[type]) {
    differs.push("registrationType");
  }
  if (sent.billWise !== undefined && saved.billWise !== sent.billWise) differs.push("bill-wise");
  if (sent.creditDays !== undefined && saved.creditDays !== sent.creditDays) {
    differs.push("creditDays");
  }
  const opening = sent.openingBalance;
  if (
    opening &&
    ((saved.openingBalance?.amountPaise ?? 0) !== opening.amountPaise ||
      (opening.amountPaise !== 0 && saved.openingBalance?.side !== opening.side))
  ) {
    differs.push("opening balance");
  }
  if (differs.length === 0) return;
  throw new TallyError(
    "tally_exception",
    `Tally saved the ledger ${quoted(sent.name)} differently from what was asked ` +
      `(${differs.map(fieldLabel).join(", ")}). Check it in Tally.`,
    true,
  );
}

/**
 * Compares what Tally now holds with what was asked for. Only what was sent is compared: Tally
 * fills in some things itself.
 */
function confirm(saved: VoucherDetail, wanted: Voucher, before?: Voucher): void {
  const differs: string[] = [];
  const text = (value: string | undefined): string => (value ?? "").replaceAll("\r", "").trim();
  if (saved.date !== wanted.date) differs.push("the date");
  if (text(saved.narration) !== text(wanted.narration)) differs.push("the narration");
  if (text(saved.reference) !== text(wanted.reference)) differs.push("the reference");
  if (wanted.voucherNumber && text(saved.voucherNumber) !== text(wanted.voucherNumber)) {
    // Tally numbers the entry itself when the voucher type is set to automatic.
    differs.push("the voucher number");
  }

  if (isInvoice(wanted.type)) confirmInvoice(saved, wanted, differs, before);

  const left = [...saved.lines];
  // The item ledgers of stock lines are postings too.
  const postings: VoucherLine[] = [
    ...wanted.lines,
    ...ledgerPostings({ lines: [], items: wanted.items }),
  ];
  for (const line of postings) {
    const same = left.filter(
      (l) => l.ledger === line.ledger && l.side === line.side && l.amountPaise === line.amountPaise,
    );
    if (same.length === 0) {
      differs.push("the ledger lines");
      break;
    }
    const bank = line.bank;
    const bankMatches = (l: VoucherLine | VoucherDetail["lines"][number]): boolean =>
      !bank ||
      (l.bank?.transactionType === bank.transactionType &&
        text(l.bank.instrumentNumber) === text(bank.instrumentNumber) &&
        // A line sent back as it was may have no instrument date at all.
        (l.bank.instrumentDate ?? wanted.date) === (bank.instrumentDate ?? wanted.date) &&
        text(l.bank.bankName) === text(bank.bankName));
    const bills = line.bills;
    const billKey = (b: NonNullable<VoucherLine["bills"]>[number], due: boolean): string =>
      `${b.type}\n${text(b.name)}\n${b.amountPaise}\n${due ? (b.dueDate ?? "") : ""}`;
    const billsMatch = (l: VoucherDetail["lines"][number]): boolean => {
      if (!bills || bills.length === 0) return true;
      const held = l.bills ?? [];
      if (held.length !== bills.length) return false;
      const unused = [...held];
      return bills.every((b) => {
        const at = unused.findIndex(
          (h) =>
            billKey(h, b.dueDate !== undefined) === billKey(b, b.dueDate !== undefined) ||
            // Tally keeps no name for an "on account" amount.
            (b.type === "on_account" && h.type === b.type && h.amountPaise === b.amountPaise),
        );
        if (at < 0) return false;
        unused.splice(at, 1);
        return true;
      });
    };
    const found = same.find((l) => bankMatches(l) && billsMatch(l));
    if (!found) differs.push(same.some(bankMatches) ? "the bill details" : "the bank details");
    left.splice(left.indexOf(found ?? same[0]!), 1);
  }
  if (left.length > 0 && !differs.includes("the ledger lines")) differs.push("the ledger lines");
  if (differs.length === 0) return;
  throw new TallyError(
    "tally_exception",
    `Tally saved the entry differently from what was asked (${[...new Set(differs)].join(", ")}). ` +
      "Check it in Tally.",
    true,
    { voucherTypeName: saved.voucherTypeName, date: saved.date, masterId: saved.masterId },
  );
}

/** What an invoice holds besides its ledger lines. */
function confirmInvoice(
  saved: VoucherDetail,
  wanted: Voucher,
  differs: string[],
  before: Voucher | undefined,
): void {
  const held = saved.voucher;
  if (!held) {
    differs.push(...saved.unsupported);
    return;
  }
  const items = wanted.items ?? [];
  const same = matchItems(held.items ?? [], items).size;
  if (same !== items.length || (held.items?.length ?? 0) !== items.length) {
    differs.push("the stock lines");
  }
  if (loose(held.party?.ledger ?? "") !== loose(wanted.party?.ledger ?? "")) {
    differs.push("the party");
  }
  // Tally has one value for both, and reads it back as "unregistered".
  const plain = (value: string | undefined): string =>
    loose(value === "consumer" ? "unregistered" : (value ?? ""));
  for (const [field, what] of PARTY_DETAILS) {
    const sent = wanted.party?.[field];
    // Also what an alter took out must be gone. A new entry may have values Tally filled in.
    const taken = !!before?.party?.[field];
    if ((sent || taken) && plain(held.party?.[field]) !== plain(sent)) differs.push(what);
  }
  if ((held.referenceDate ?? "") !== (wanted.referenceDate ?? "")) {
    differs.push("the reference date");
  }
}

function confirmStockItem(saved: StockItemDetail, sent: StockItem): void {
  const held = saved.item;
  const differs: string[] = [];
  if (held.name !== sent.name) differs.push("name");
  for (const [field, what] of [
    ["group", "stock group"],
    ["unit", "unit"],
    ["supplyType", "type of supply"],
    ["hsn", "HSN code"],
    ["hsnDescription", "HSN description"],
    ["taxability", "taxability"],
    ["gstRate", "GST rate"],
  ] as const) {
    // A zero rate of what is not taxable is not held as a rate.
    if (field === "gstRate" && (sent.taxability ?? "taxable") !== "taxable") continue;
    if (sent[field] && loose(held[field] ?? "") !== loose(sent[field])) differs.push(what);
  }
  const opening = sent.opening;
  if (
    opening &&
    (held.opening?.quantity !== opening.quantity ||
      held.opening.valuePaise !== opening.valuePaise ||
      (opening.rate !== undefined && held.opening.rate !== opening.rate))
  ) {
    differs.push("opening stock");
  }
  if (differs.length === 0) return;
  throw new TallyError(
    "tally_exception",
    `Tally saved the stock item ${quoted(sent.name)} differently from what was asked ` +
      `(${differs.join(", ")}). Check it in Tally.`,
    true,
  );
}

const loose = (name: string): string => name.trim().toLowerCase();

const places = (decimal: string): number => decimal.split(".")[1]?.length ?? 0;

/** A stock item by name or alias, ignoring capitals. */
function findStockItem(items: readonly StockItemInfo[], name: string): StockItemInfo | undefined {
  return (
    items.find((i) => loose(i.name) === loose(name)) ??
    items.find((i) => i.aliases.some((a) => loose(a) === loose(name)))
  );
}

function unknownStockItem(name: string, items: readonly StockItemInfo[]): TallyError {
  const near = rank(name, items, (i) => [i.name, ...i.aliases], 3).map((r) => quoted(r.item.name));
  const hint = near.length > 0 ? ` Did you mean ${near.join(" or ")}?` : "";
  return new TallyError("not_found", `There is no stock item ${quoted(name)}.${hint}`);
}
