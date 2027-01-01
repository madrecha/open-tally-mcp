/**
 * Writing. Tally's import is forgiving in dangerous ways, so every write checks first and reads
 * back afterwards. See docs/tally-notes.md for what was observed.
 */
import {
  isInvoice,
  LedgerSchema,
  quoted,
  VoucherSchema,
  type Ledger,
  type RegistrationType,
  type StockItem,
  type Voucher,
  type VoucherLine,
  type VoucherType,
  CONTACT_FIELDS,
  type ContactField,
} from "@otm/shared";

import { notYet, TallyError, type NeedsCheck } from "./errors.ts";
import { lockedMessage, matchLines } from "./locked.ts";
import { collectionItems, importResult, type ImportResult } from "./parse.ts";
import { findLedger, remoteIdFor, TallyReader } from "./reader.ts";
import { collectionRequest, importRequest } from "./requests.ts";
import type {
  LedgerInfo,
  LedgerWriteResult,
  StockItemDetail,
  StockItemWriteResult,
  VoucherDetail,
  VoucherWriteResult,
  WriteResult,
} from "./types.ts";
import { compactDate, namedDate, signedPaise, tallyAmount, toAmount } from "./values.ts";
import { child, children, childText, decodeXml, escapeXml, type XmlNode } from "./xml.ts";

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

/**
 * Invoices need other forms than `voucherBody` writes. Refused until those are built.
 *
 * Without stock lines an invoice needs PERSISTEDVIEW "Invoice Voucher View" (or that OBJVIEW), or
 * the import fails and gives no reason. An alter must send unchanged lines back as exported: a
 * stock line rebuilt from its values loses its description and its batch's order number.
 */
function refuseInvoice(voucher: Voucher): void {
  if (isInvoice(voucher.type)) throw notYet("Saving GST invoices");
}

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
    refuseInvoice(voucher);
    const remoteId = remoteIdFor(options.requestId);
    await this.requireDates(company, { from: voucher.date, to: voucher.date });
    // Looks only in the voucher's own month, so that posting stays quick.
    const month = { from: `${voucher.date.slice(0, 7)}-01`, to: nextMonth(voucher.date) };
    const find = () => this.findIn(company, month, `$RemoteGUID = "${remoteId}"`);
    await this.requireCompany(company);
    const existing = await find();
    if (existing) return written(existing, "This entry was already posted.", true);

    const lines = await this.#checkLedgers(company, voucher.lines);
    const type = TYPE_NAMES[voucher.type];
    const result = await this.#import(
      "Vouchers",
      company,
      `<VOUCHER VCHTYPE="${type}" ACTION="Create" REMOTEID="${remoteId}" ` +
        'OBJVIEW="Accounting Voucher View">' +
        voucherBody({ ...voucher, lines }) +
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
    confirm(saved, { ...voucher, lines });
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
    refuseInvoice(voucher);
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
    await this.requireDates(company, { from: voucher.date, to: voucher.date });
    const lines = await this.#checkLedgers(company, voucher.lines, current.lines);
    const next: Voucher = {
      ...voucher,
      lines,
      voucherNumber: voucher.voucherNumber || current.voucherNumber,
    };
    const byGuid = `$Guid = "${current.tallyId}"`;
    const original = await this.findWithXml(company, monthOf(current.date), byGuid);
    if (!original || original.detail.alterId !== current.alterId) {
      throw new TallyError("changed", "This entry was changed in Tally in the meantime.");
    }
    const kept = keptLines(original, next);
    const result = await this.#import(
      "Vouchers",
      company,
      `<VOUCHER ${byMasterId(current)} ACTION="Alter" OBJVIEW="Accounting Voucher View">` +
        voucherBody(next, kept) +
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
    confirm(saved, next);
    const now = await this.findWithXml(company, monthOf(next.date), byGuid);
    confirmKept(kept, now?.xml ?? "", saved);
    return written(saved, "Changed in Tally.", false);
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
  async #checkLedgers(
    company: string,
    lines: VoucherLine[],
    present: readonly { ledger: string }[] = [],
  ): Promise<VoucherLine[]> {
    const ledgers = await this.ledgers(company);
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

  // ---- stock items: not built yet ----

  /** An item in the shared form, with the GST details in force on `asOf` (default: today). */
  getStockItem(_company: string, _name: string, _asOf?: string): Promise<StockItemDetail | null> {
    return Promise.reject(notYet("Reading stock items"));
  }

  // Check existence first, both ways: Create on an existing name alters that item, and Alter on a
  // missing one creates it. An alter replaces GSTDETAILS.LIST and HSNDETAILS.LIST as a whole, so
  // read every dated record and send all of them back.
  createStockItem(_company: string, _item: StockItem): Promise<StockItemWriteResult> {
    return Promise.reject(notYet("Creating stock items"));
  }

  /** `changes` as for `alterLedger`: what is left out is kept. `name` is the present one. */
  alterStockItem(
    _company: string,
    _name: string,
    _changes: StockItem,
    _options: ChangeOptions = {},
  ): Promise<StockItemWriteResult> {
    return Promise.reject(notYet("Changing stock items"));
  }

  // Send NAME.LIST inside the delete: an empty delete of a master is what stopped Tally.
  deleteStockItem(
    _company: string,
    _name: string,
    _options: ChangeOptions = {},
  ): Promise<WriteResult> {
    return Promise.reject(notYet("Deleting stock items"));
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

/**
 * The lines of `next` that are unchanged, as Tally wrote them, by their place in `next`. Sending
 * those back keeps what this package cannot express. Throws if a locked line would not be among
 * them.
 */
function keptLines(
  original: { detail: VoucherDetail; xml: string },
  next: Voucher,
): Map<number, string> {
  const { detail, xml } = original;
  const blocks = (xml.match(ENTRY_XML) ?? []).filter((block) => block.includes("<LEDGERNAME"));
  const { kept, problems } = matchLines(detail, next);
  const sent = new Map<number, string>();
  if (blocks.length === detail.lines.length) {
    const ledgers = new Set(next.lines.map((l) => l.ledger.toLowerCase()));
    for (const [to, from] of kept) {
      // A line naming a party that has left the voucher is rebuilt instead.
      const party = /<BANKPARTYNAME>([^<]+)</.exec(blocks[from]!)?.[1];
      if (!party || ledgers.has(decodeXml(party).toLowerCase())) sent.set(to, blocks[from]!);
    }
  }
  // Without the XML of the lines, nothing locked can be kept.
  const [first] =
    blocks.length === detail.lines.length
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

/** Every value in a line sent back must still be there. */
function confirmKept(kept: Map<number, string>, xml: string, saved: VoucherDetail): void {
  const values = (block: string): string[] =>
    [...block.matchAll(/<([A-Z0-9.]+)[^<>/]*>([^<]*[^<\s][^<]*)</g)].map(
      (m) => `${m[1]}=${m[2]!.trim()}`,
    );
  const held = (xml.match(ENTRY_XML) ?? []).map((block) => new Set(values(block)));
  for (const block of kept.values()) {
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

function voucherBody(voucher: Voucher, kept: Map<number, string> = new Map()): string {
  const date = compactDate(voucher.date);
  const type = TYPE_NAMES[voucher.type];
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
      "<ALLLEDGERENTRIES.LIST>" +
      tag("LEDGERNAME", line.ledger) +
      tag("ISDEEMEDPOSITIVE", line.side === "debit" ? "Yes" : "No") +
      tag("AMOUNT", amount) +
      bank +
      bills.join("") +
      "</ALLLEDGERENTRIES.LIST>"
    );
  });
  return (
    tag("DATE", date) +
    // Otherwise Tally keeps the old effective date when an alter moves the entry.
    tag("EFFECTIVEDATE", date) +
    tag("VOUCHERTYPENAME", type) +
    (voucher.voucherNumber ? tag("VOUCHERNUMBER", voucher.voucherNumber) : "") +
    // Sent even when empty, so an alter can clear them.
    tag("NARRATION", voucher.narration ?? "") +
    tag("REFERENCE", voucher.reference ?? "") +
    tag("PERSISTEDVIEW", "Accounting Voucher View") +
    lines.join("")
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
  const today = compactDate(new Date().toISOString().slice(0, 10));
  const sorted = records.toSorted((a, b) =>
    childText(a, "APPLICABLEFROM").localeCompare(childText(b, "APPLICABLEFROM")),
  );
  return sorted.findLast((r) => childText(r, "APPLICABLEFROM") <= today) ?? sorted[0];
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
function confirm(saved: VoucherDetail, wanted: Voucher): void {
  const differs: string[] = [];
  const text = (value: string | undefined): string => (value ?? "").replaceAll("\r", "").trim();
  if (saved.date !== wanted.date) differs.push("the date");
  if (text(saved.narration) !== text(wanted.narration)) differs.push("the narration");
  if (text(saved.reference) !== text(wanted.reference)) differs.push("the reference");
  if (wanted.voucherNumber && text(saved.voucherNumber) !== text(wanted.voucherNumber)) {
    // Tally numbers the entry itself when the voucher type is set to automatic.
    differs.push("the voucher number");
  }

  const left = [...saved.lines];
  for (const line of wanted.lines) {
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
