/** Everything that only reads from Tally. */
import { quoted } from "@otm/shared";
import { addMonths, Budget, monthStart, readInChunks } from "./chunks.ts";
import { TallyError } from "./errors.ts";
import { rank } from "./fuzzy.ts";
import {
  datedRecords,
  dutyHeadOf,
  gstOfMaster,
  masterName,
  recordOn,
  stockGroupInfo,
  stockItemInfo,
  today,
  unitInfo,
} from "./gst.ts";
import {
  collectionItems,
  dueDate,
  groupInfo,
  ledgerInfo,
  reportLines,
  registrationTypeOf,
  reportVouchers,
  stockLines,
  voucherDetail,
} from "./parse.ts";
import {
  collectionRequest,
  periodRequest,
  reportRequest,
  voucherReportRequest,
  type CollectionSpec,
} from "./requests.ts";
import { TallyTransport, type TransportOptions } from "./transport.ts";
import type {
  AgeBucket,
  CompanyInfo,
  CompanyTaxInfo,
  Completeness,
  GroupInfo,
  LedgerBalance,
  LedgerInfo,
  LedgerStatement,
  LedgerTaxInfo,
  MasterKind,
  MasterMatch,
  Outstanding,
  OutstandingBill,
  ReadOptions,
  Report,
  StatementEntry,
  StockGroupInfo,
  StockItemInfo,
  StockSummary,
  TallyStatus,
  TrialBalance,
  UnitInfo,
  VoucherDetail,
  VoucherSearch,
  VoucherSearchResult,
  VoucherSummary,
  VoucherTypeInfo,
} from "./types.ts";
import { compactDate, daysBetween, isoDate, signedPaise, toAmount } from "./values.ts";
import {
  children,
  childText,
  descendants,
  parseXml,
  rawElements,
  tdlString,
  type XmlNode,
} from "./xml.ts";

export interface Period {
  from: string;
  to: string;
}

/** Later than any entry, and a day Education mode accepts. */
const END_OF_TIME = "2099-12-31";
// An invoice holds its ledger lines in LEDGERENTRIES and, with the item ledgers, in ALLLEDGERENTRIES.
const FULL_FIELDS = "*,ALLLEDGERENTRIES.*,LEDGERENTRIES.*,ALLINVENTORYENTRIES.*";
const STOCK_ITEM_FIELDS =
  "NAME,PARENT,BASEUNITS,GUID,MASTERID,ALTERID,CLOSINGBALANCE,CLOSINGRATE,CLOSINGVALUE," +
  "LANGUAGENAME.LIST";
const LEDGER_TAX_FIELDS =
  "NAME,TAXTYPE,GSTDUTYHEAD,GSTDETAILS.*,HSNDETAILS.*,LEDMAILINGDETAILS.*,LEDGSTREGDETAILS.*";
const LEDGER_FIELDS = "NAME,PARENT,GUID,MASTERID,ALTERID,OPENINGBALANCE,CLOSINGBALANCE";
const TALLY_ID = /^[0-9a-fA-F-]{8,80}$/;
export const REQUEST_ID = /^[A-Za-z0-9-]{8,64}$/;

/** The identifier stored in Tally with an entry made from the request `requestId`. */
export function remoteIdFor(requestId: string): string {
  if (!REQUEST_ID.test(requestId)) {
    throw new TallyError("invalid", "A request id is 8 to 64 letters, digits or hyphens.");
  }
  return `otm-${requestId}`;
}

/**
 * How to find one voucher. `date` is where to look first: Tally takes seconds to search all years
 * of a large company and milliseconds to search one month.
 */
export type VoucherRef = ({ tallyId: string } | { requestId: string }) & { date?: string };

export class TallyReader {
  readonly transport: TallyTransport;

  constructor(options: TransportOptions | TallyTransport = {}) {
    this.transport = options instanceof TallyTransport ? options : new TallyTransport(options);
  }

  async status(): Promise<TallyStatus> {
    const xml = await this.transport.send(
      collectionRequest({ type: "Company", fetch: "NAME,GUID,BOOKSFROM,ENDINGAT" }),
    );
    return {
      companies: collectionItems(xml, "COMPANY").map((node) => ({
        name: node.attrs.NAME ?? childText(node, "NAME"),
        guid: childText(node, "GUID"),
        booksFrom: isoDate(childText(node, "BOOKSFROM")),
        lastEntry: isoDate(childText(node, "ENDINGAT")),
      })),
    };
  }

  /** Throws unless this company is open in Tally. */
  async requireCompany(company: string): Promise<TallyStatus["companies"][number]> {
    const { companies } = await this.status();
    const found = companies.find((c) => c.name === company);
    if (found) return found;
    if (companies.length === 0) {
      throw new TallyError("no_company_open", "No company is open in Tally. Open one and retry.");
    }
    throw new TallyError("company_not_open", `The company "${company}" is not open in Tally.`);
  }

  /**
   * Throws if Tally will not use these dates. Education mode silently ignores any day other than
   * the 1st, 2nd and 31st.
   */
  async requireDates(company: string, period: Period): Promise<void> {
    const xml = await this.transport.send(periodRequest({ company, ...period }));
    const row = descendants(parseXml(xml), "ROW")[0];
    if (!row) throw new TallyError("tally_exception", "Tally did not report its period.");
    const applied =
      childText(row, "FROMDATE") === compactDate(period.from) &&
      childText(row, "TODATE") === compactDate(period.to);
    if (applied) return;
    throw new TallyError(
      "invalid",
      childText(row, "EDUCATION") === "Yes"
        ? "This Tally is in Education mode, which accepts only the 1st, 2nd and 31st of a month."
        : `Tally would not use the dates ${period.from} to ${period.to}.`,
    );
  }

  /** Ledgers with balances for `period`; without one, for the period Tally is showing. */
  async ledgers(company: string, period?: Period): Promise<LedgerInfo[]> {
    await this.requireCompany(company);
    const xml = await this.transport.send(
      collectionRequest({ type: "Ledger", fetch: LEDGER_FIELDS, company, ...period }),
    );
    return collectionItems(xml, "LEDGER").map(ledgerInfo);
  }

  async groups(company: string): Promise<GroupInfo[]> {
    await this.requireCompany(company);
    const xml = await this.transport.send(
      collectionRequest({
        type: "Group",
        fetch: "NAME,PARENT,GUID,ISREVENUE,ISDEEMEDPOSITIVE",
        company,
      }),
    );
    return collectionItems(xml, "GROUP").map(groupInfo);
  }

  // ---- stock and GST facts ----

  async stockItems(company: string): Promise<StockItemInfo[]> {
    await this.requireCompany(company);
    const { nodes } = await this.masters(company, "StockItem", "STOCKITEM", STOCK_ITEM_FIELDS);
    return nodes.map(stockItemInfo);
  }

  async stockGroups(company: string): Promise<StockGroupInfo[]> {
    await this.requireCompany(company);
    const { nodes } = await this.masters(company, "StockGroup", "STOCKGROUP", "NAME,PARENT,GUID");
    return nodes.map(stockGroupInfo);
  }

  async units(company: string): Promise<UnitInfo[]> {
    await this.requireCompany(company);
    const { nodes } = await this.masters(
      company,
      "Unit",
      "UNIT",
      "NAME,ORIGINALNAME,ISSIMPLEUNIT,DECIMALPLACES,REPORTINGUQCDETAILS.*",
    );
    return nodes.map(unitInfo);
  }

  async companyTaxInfo(company: string): Promise<CompanyTaxInfo> {
    await this.requireCompany(company);
    const fields =
      "NAME,ISGSTON,ISINVENTORYON,ISINTEGRATED,ISBATCHWISEON,ISMULTIGODOWNON,ISBILLWISEON,STATENAME";
    const { nodes } = await this.masters(company, "Company", "COMPANY", fields);
    const about = nodes.find((n) => masterName(n) === company);
    const flag = (name: string): boolean => childText(about, name) === "Yes";
    // A company has one GST registration master for each GSTIN; the first is taken.
    const taxUnits = await this.masters(company, "TaxUnit", "TAXUNIT", "*");
    const unit = taxUnits.nodes.find((n) => n.attrs.TAXTYPE === "GST");
    const registration = children(unit, "GSTREGISTRATIONDETAILS.LIST").findLast(
      (r) => r.children.length > 0,
    );
    const type = registrationTypeOf(childText(registration, "REGISTRATIONTYPE"));
    return {
      gst: flag("ISGSTON"),
      state: childText(unit, "STATENAME") || childText(about, "STATENAME"),
      gstin: childText(unit, "GSTREGNUMBER"),
      ...(type === undefined ? {} : { registrationType: type }),
      inventory: flag("ISINVENTORYON"),
      integrated: flag("ISINTEGRATED"),
      batches: flag("ISBATCHWISEON"),
      godowns: flag("ISMULTIGODOWNON"),
      billWise: flag("ISBILLWISEON"),
    };
  }

  /** Whether the company and this ledger are both set to keep balances bill by bill. */
  async isBillWise(company: string, masterId: number): Promise<boolean> {
    if (!(await this.companyTaxInfo(company)).billWise) return false;
    const { nodes } = await this.masters(
      company,
      "Ledger",
      "LEDGER",
      "NAME,ISBILLWISEON",
      `$MasterID = ${masterId}`,
    );
    return childText(nodes[0], "ISBILLWISEON") === "Yes";
  }

  /** Whether the party already has a bill of this name. */
  async hasBill(company: string, party: string, name: string): Promise<boolean> {
    await this.requireCompany(company);
    const xml = await this.transport.send(
      collectionRequest({
        type: "Bill",
        fetch: "NAME,PARENT",
        company,
        filter: `$Name = ${tdlString(name)} AND $Parent = ${tdlString(party)}`,
      }),
    );
    const same = (a: string, b: string): boolean =>
      a.trim().toLowerCase() === b.trim().toLowerCase();
    return collectionItems(xml, "BILL").some(
      (node) => same(masterName(node), name) && same(childText(node, "PARENT"), party),
    );
  }

  /** One answer for each name Tally has, with the details in force on `asOf` (default: today). */
  async ledgerTaxInfo(
    company: string,
    names: readonly string[],
    asOf?: string,
  ): Promise<LedgerTaxInfo[]> {
    const ledgers = await this.ledgers(company);
    const wanted = new Map<number, LedgerInfo>();
    for (const name of names) {
      const found = findLedger(ledgers, name);
      if (found) wanted.set(found.masterId, found);
    }
    if (wanted.size === 0) return [];
    const date = asOf === undefined ? today() : compactDate(asOf);
    const { nodes, raw } = await this.masters(
      company,
      "Ledger",
      "LEDGER",
      LEDGER_TAX_FIELDS,
      [...wanted.keys()].map((id) => `$MasterID = ${id}`).join(" OR "),
    );
    return nodes.map((node, at) => {
      const gst = gstOfMaster(raw[at] ?? "", date);
      const head = dutyHeadOf(childText(node, "TAXTYPE"), childText(node, "GSTDUTYHEAD"));
      const mailing = recordOn(datedRecords(raw[at] ?? "", "LEDMAILINGDETAILS.LIST"), date)?.node;
      const registration = recordOn(
        datedRecords(raw[at] ?? "", "LEDGSTREGDETAILS.LIST"),
        date,
      )?.node;
      const type = registrationTypeOf(childText(registration, "GSTREGISTRATIONTYPE"));
      const optional = {
        taxability: gst.taxability,
        gstRate: gst.gstRate,
        cessValuationSet: gst.cessValuationSet,
        hsn: gst.hsn,
        state: childText(mailing, "STATE"),
        gstin: childText(registration, "GSTIN"),
        registrationType: type,
      };
      return {
        ledger: masterName(node),
        ...(head === undefined ? {} : { dutyHead: head }),
        ...(Object.fromEntries(
          Object.entries(optional).filter(([, v]) => v !== undefined && v !== ""),
        ) as Omit<typeof optional, "state" | "gstin">),
      };
    });
  }

  /** The masters of one kind, each also as the XML Tally wrote. */
  protected async masters(
    company: string,
    type: CollectionSpec["type"],
    tag: string,
    fetch: string,
    filter?: string,
  ): Promise<{ nodes: XmlNode[]; raw: string[] }> {
    const xml = await this.transport.send(
      collectionRequest({ type, fetch, company, ...(filter === undefined ? {} : { filter }) }),
    );
    return {
      // CMPINFO holds counters with the same names, so only what is in the collection counts.
      nodes: collectionItems(xml, tag),
      raw: rawElements(xml.slice(xml.indexOf("<COLLECTION")), tag),
    };
  }

  async voucherTypes(company: string): Promise<VoucherTypeInfo[]> {
    await this.requireCompany(company);
    const xml = await this.transport.send(
      collectionRequest({ type: "VoucherType", fetch: "NAME,PARENT,NUMBERINGMETHOD", company }),
    );
    return collectionItems(xml, "VOUCHERTYPE").map((node) => ({
      name: node.attrs.NAME ?? "",
      parent: childText(node, "PARENT"),
      // "Automatic", "Automatic (Manual Override)" and "Multi-user Auto".
      automaticNumbering: /\bauto/i.test(childText(node, "NUMBERINGMETHOD")),
    }));
  }

  /** Best matches first. */
  async findMaster(
    company: string,
    query: string,
    /** `view`: what each name is compared as. The names returned are as Tally holds them. */
    options: { kinds?: MasterKind[]; limit?: number; view?: (name: string) => string } = {},
  ): Promise<MasterMatch[]> {
    const kinds = options.kinds ?? ["ledger", "group", "voucherType"];
    const all: { kind: MasterKind; name: string; parent: string; names: string[] }[] = [];
    if (kinds.includes("ledger")) {
      for (const l of await this.ledgers(company)) {
        all.push({ kind: "ledger", name: l.name, parent: l.group, names: [l.name, ...l.aliases] });
      }
    }
    if (kinds.includes("group")) {
      for (const g of await this.groups(company)) {
        all.push({ kind: "group", name: g.name, parent: g.parent, names: [g.name] });
      }
    }
    if (kinds.includes("voucherType")) {
      for (const v of await this.voucherTypes(company)) {
        all.push({ kind: "voucherType", name: v.name, parent: v.parent, names: [v.name] });
      }
    }
    if (kinds.includes("stockItem")) {
      for (const i of await this.stockItems(company)) {
        all.push({
          kind: "stockItem",
          name: i.name,
          parent: i.group,
          names: [i.name, ...i.aliases],
        });
      }
    }
    const view = options.view ?? ((name: string) => name);
    return rank(query, all, (m) => m.names.map(view), options.limit).map(({ item, score }) => ({
      kind: item.kind,
      name: item.name,
      parent: item.parent,
      score,
    }));
  }

  async trialBalance(company: string, period: Period): Promise<TrialBalance> {
    await this.requireCompany(company);
    await this.requireDates(company, period);
    const rows = (await this.ledgers(company, period))
      .map((l) => ({
        ledger: l.name,
        group: l.group,
        opening: l.opening,
        // The reserved Profit & Loss ledger's "closing" includes the profit itself, which the
        // income and expense ledgers already show.
        closing: l.group === "" ? l.opening : l.closing,
      }))
      .filter((r) => r.opening.amountPaise !== 0 || r.closing.amountPaise !== 0);
    let totalDebitPaise = 0;
    let totalCreditPaise = 0;
    for (const { closing } of rows) {
      if (closing.side === "debit") totalDebitPaise += closing.amountPaise;
      else totalCreditPaise += closing.amountPaise;
    }
    return {
      ...period,
      rows,
      totalDebitPaise,
      totalCreditPaise,
      differencePaise: totalDebitPaise - totalCreditPaise,
    };
  }

  /** Tally's own Profit and Loss report. */
  profitAndLoss(company: string, period: Period): Promise<Report> {
    return this.#report("Profit and Loss", company, period);
  }

  /** Tally's own Balance Sheet. */
  balanceSheet(company: string, period: Period): Promise<Report> {
    return this.#report("Balance Sheet", company, period);
  }

  /** Closing stock from Tally's own Stock Summary. */
  async stockSummary(company: string, period: Period): Promise<StockSummary> {
    await this.requireCompany(company);
    await this.requireDates(company, period);
    const xml = await this.transport.send(reportRequest("Stock Summary", { company, ...period }));
    const lines = stockLines(xml);
    const totalPaise = lines.reduce((sum, l) => sum + l.valuePaise, 0);
    return { from: period.from, to: period.to, lines, totalPaise };
  }

  async #report(name: string, company: string, period: Period): Promise<Report> {
    await this.requireCompany(company);
    await this.requireDates(company, period);
    const xml = await this.transport.send(reportRequest(name, { company, ...period }));
    return { ...period, lines: reportLines(xml) };
  }

  /**
   * Gives `take` the vouchers dated `from` to `to`, a chunk at a time in `order`, until it returns
   * `true` or the budget runs out.
   */
  async #vouchers(
    company: CompanyInfo,
    period: Period,
    budget: Budget,
    take: (vouchers: VoucherSummary[]) => boolean,
    extra?: string,
    order: "oldestFirst" | "newestFirst" = "oldestFirst",
  ): Promise<Completeness> {
    const books = monthStart(company.booksFrom);
    const from = period.from > books ? period.from : books;
    if (from > period.to) return { complete: true, covered: { ...period } };
    const date = '$$PyrlYYYYMMDDFormat:$Date:""';
    const result = await readInChunks(
      {
        from,
        to: period.to,
        lastEntry: company.lastEntry,
        order,
        firstMonths: 1,
        maxMonths: 12,
      },
      budget,
      async (chunk) => {
        const range =
          `${date} >= "${compactDate(chunk.from)}" AND ` + `${date} <= "${compactDate(chunk.to)}"`;
        const xml = await this.transport.send(
          voucherReportRequest({
            company: company.name,
            ...chunk.period,
            filter: extra === undefined ? range : `${range} AND ${extra}`,
          }),
        );
        const vouchers = reportVouchers(xml)
          .filter((v) => v.date >= chunk.from && v.date <= chunk.to)
          .toSorted((a, b) => a.date.localeCompare(b.date) || a.masterId - b.masterId);
        return take(order === "newestFirst" ? vouchers.toReversed() : vouchers);
      },
    );
    // Before the books began there is nothing to miss.
    if (result.covered?.from === from) result.covered.from = period.from;
    return result;
  }

  async searchVouchers(
    company: string,
    search: VoucherSearch,
    options: ReadOptions = {},
  ): Promise<VoucherSearchResult> {
    const budget = new Budget(options);
    const info = await this.requireCompany(company);
    const { voucherType, ledger, text, minPaise, maxPaise } = search;
    const wantedLedger = ledger === undefined ? undefined : loose(ledger);
    const wantedText = text?.toLowerCase();
    const view = search.view ?? ((value: string) => value);
    const offset = search.offset ?? 0;
    const limit = search.limit ?? 50;
    const found: VoucherSummary[] = [];
    let total = 0;
    let totalPaise = 0;
    const completeness = await this.#vouchers(
      info,
      { from: search.from, to: search.to },
      budget,
      (vouchers) => {
        for (const v of vouchers) {
          const wanted =
            (minPaise === undefined || v.totalPaise >= minPaise) &&
            (maxPaise === undefined || v.totalPaise <= maxPaise) &&
            (wantedLedger === undefined || v.lines.some((l) => loose(l.ledger) === wantedLedger)) &&
            (wantedText === undefined ||
              [v.narration, v.voucherNumber, v.reference, ...v.lines.map((l) => l.ledger)].some(
                (s) => view(s).toLowerCase().includes(wantedText),
              ));
          if (!wanted) continue;
          if (total >= offset && found.length < limit) found.push(v);
          total++;
          totalPaise += v.totalPaise;
        }
        return !search.allMatches && total >= offset + limit;
      },
      voucherType === undefined ? undefined : `$VoucherTypeName = ${tdlString(voucherType)}`,
      search.order,
    );
    return { vouchers: found, total, totalPaise, ...completeness };
  }

  /**
   * One voucher in full, or `null` if there is none. Throws `incomplete` if the deadline passed
   * before all the books were searched.
   */
  async getVoucher(
    company: string,
    ref: VoucherRef,
    options: ReadOptions = {},
  ): Promise<VoucherDetail | null> {
    const budget = new Budget(options);
    const info = await this.requireCompany(company);
    let filter: string;
    if ("tallyId" in ref) {
      if (!TALLY_ID.test(ref.tallyId)) {
        throw new TallyError("invalid", "That is not a Tally entry identifier.");
      }
      filter = `$Guid = "${ref.tallyId}"`;
    } else {
      filter = `$RemoteGUID = "${remoteIdFor(ref.requestId)}"`;
    }
    if (ref.date) {
      const month = { from: monthStart(ref.date), to: addMonths(ref.date, 1) };
      const found = await this.findIn(company, month, filter);
      if (found) return found;
    }
    // Find its date with a very small request, newest first, then read that month in full.
    const newest = info.lastEntry > info.booksFrom ? info.lastEntry : info.booksFrom;
    let date = "";
    const searched = await readInChunks(
      {
        from: info.booksFrom,
        to: newest,
        lastEntry: newest,
        order: "newestFirst",
        firstMonths: 3,
        maxMonths: 24,
      },
      budget,
      async (chunk) => {
        // The newest request has no end, in case an entry is dated later than Tally says.
        const open = chunk.to >= newest;
        const period = open ? { from: chunk.period.from, to: END_OF_TIME } : chunk.period;
        const xml = await this.transport.send(
          collectionRequest({ type: "Voucher", fetch: "DATE", company, ...period, filter }),
        );
        const node = collectionItems(xml, "VOUCHER")[0];
        date = node ? isoDate(childText(node, "DATE")) : "";
        return date !== "";
      },
    );
    if (date !== "") {
      return this.findIn(company, { from: monthStart(date), to: addMonths(date, 1) }, filter);
    }
    if (searched.complete) return null;
    throw new TallyError(
      "incomplete",
      "Not all of the books could be searched in time. Give the date of the entry.",
    );
  }

  protected async findIn(
    company: string,
    period: Period,
    filter: string,
  ): Promise<VoucherDetail | null> {
    return (await this.findWithXml(company, period, filter))?.detail ?? null;
  }

  /** As `findIn`, with the reply itself, so that lines can be sent back as Tally wrote them. */
  protected async findWithXml(
    company: string,
    period: Period,
    filter: string,
  ): Promise<{ detail: VoucherDetail; xml: string } | null> {
    const xml = await this.transport.send(
      collectionRequest({ type: "Voucher", fetch: FULL_FIELDS, company, ...period, filter }),
    );
    const found = collectionItems(xml, "VOUCHER");
    if (found.length > 1) {
      throw new TallyError("tally_exception", "Tally holds more than one entry with that id.");
    }
    return found[0] ? { detail: voucherDetail(found[0]), xml } : null;
  }

  /** Opening and closing balance as Tally holds them. Reads no vouchers, so it is fast. */
  async ledgerBalance(company: string, query: Period & { ledger: string }): Promise<LedgerBalance> {
    await this.requireCompany(company);
    await this.requireDates(company, query);
    const ledgers = await this.ledgers(company, { from: query.from, to: query.to });
    const ledger = findLedger(ledgers, query.ledger);
    if (!ledger) throw this.unknownLedger(query.ledger, ledgers);
    // Tally's closing of the reserved Profit & Loss ledger includes the profit itself.
    if (ledger.group === "") {
      throw new TallyError(
        "invalid",
        "The balance of the Profit & Loss A/c cannot be read on its own. Ask for its statement, " +
          "or for the profit and loss report.",
      );
    }
    const { name, opening, closing } = ledger;
    return { ledger: name, from: query.from, to: query.to, opening, closing };
  }

  async ledgerStatement(
    company: string,
    query: Period & { ledger: string; limit?: number },
    options: ReadOptions = {},
  ): Promise<LedgerStatement> {
    const budget = new Budget(options);
    const info = await this.requireCompany(company);
    const start = monthStart(query.from);
    const ledgers = await this.ledgers(company, { from: start, to: addMonths(query.to, 1) });
    const ledger = findLedger(ledgers, query.ledger);
    if (!ledger) throw this.unknownLedger(query.ledger, ledgers);

    const types = await this.voucherTypes(company);
    const offBooks = new Set(
      types
        .filter((t) => t.parent === "Memorandum" || t.parent === "Reversing Journal")
        .map((t) => t.name),
    );
    const signed = (l: { side: string; amountPaise: number }): number =>
      l.side === "debit" ? -l.amountPaise : l.amountPaise;
    let balance = signed(ledger.opening);
    let opening = balance;
    const entries: StatementEntry[] = [];
    let totalDebitPaise = 0;
    let totalCreditPaise = 0;
    const completeness = await this.#vouchers(
      info,
      { from: start, to: query.to },
      budget,
      (vouchers) => {
        for (const v of vouchers) {
          if (v.cancelled || v.optional || offBooks.has(v.voucherTypeName)) continue;
          const own = v.lines.filter((l) => l.ledger === ledger.name);
          if (own.length === 0) continue;
          const amount = own.reduce((sum, l) => sum + signed(l), 0);
          balance += amount;
          if (v.date < query.from) {
            opening = balance;
            continue;
          }
          if (amount < 0) totalDebitPaise -= amount;
          else totalCreditPaise += amount;
          const { side, amountPaise } = toAmount(amount);
          entries.push({
            tallyId: v.tallyId,
            date: v.date,
            voucherTypeName: v.voucherTypeName,
            voucherNumber: v.voucherNumber,
            against: v.lines.filter((l) => l.ledger !== ledger.name).map((l) => l.ledger),
            narration: v.narration,
            side,
            amountPaise,
            balance: toAmount(balance),
          });
        }
        return query.limit !== undefined && entries.length >= query.limit;
      },
    );
    // Stopped before the statement's own dates: nothing in it can be shown.
    if (!completeness.complete) {
      if ((completeness.covered?.to ?? "") < query.from) {
        throw new TallyError(
          "incomplete",
          "Tally took too long to reach the start of the statement. Ask for a shorter period.",
        );
      }
    }
    if (completeness.covered) completeness.covered.from = query.from;
    return {
      ledger: ledger.name,
      from: query.from,
      to: query.to,
      opening: toAmount(opening),
      entries,
      totalDebitPaise,
      totalCreditPaise,
      closing: toAmount(balance),
      matchesTally:
        ledger.group === "" || !completeness.complete
          ? null
          : await this.#agrees(company, ledger.name, { from: start, to: query.to }, balance),
      ...completeness,
    };
  }

  async #agrees(
    company: string,
    ledger: string,
    period: Period,
    balance: number,
  ): Promise<boolean | null> {
    try {
      await this.requireDates(company, period);
    } catch (error) {
      if (error instanceof TallyError && error.code === "invalid") return null;
      throw error;
    }
    const found = (await this.ledgers(company, period)).find((l) => l.name === ledger);
    if (!found) return null;
    const { side, amountPaise } = found.closing;
    return balance === (side === "debit" ? -amountPaise : amountPaise);
  }

  protected unknownLedger(name: string, ledgers: readonly LedgerInfo[]): TallyError {
    const near = rank(name, ledgers, (l) => [l.name, ...l.aliases], 3).map((r) =>
      quoted(r.item.name),
    );
    const hint = near.length > 0 ? ` Did you mean ${near.join(" or ")}?` : "";
    return new TallyError("not_found", `There is no ledger ${quoted(name)}.${hint}`);
  }

  async outstanding(
    company: string,
    kind: "receivable" | "payable",
    asOf: string,
  ): Promise<Outstanding> {
    const booksFrom = (await this.requireCompany(company)).booksFrom;
    const period = { from: monthStart(booksFrom), to: asOf };
    await this.requireDates(company, period);

    const parents = new Map((await this.groups(company)).map((g) => [g.name, g.parent]));
    const root = kind === "receivable" ? "Sundry Debtors" : "Sundry Creditors";
    const isUnder = (group: string): boolean => {
      for (let g = group, depth = 0; g !== "" && depth < 50; g = parents.get(g) ?? "", depth++) {
        if (g === root) return true;
      }
      return false;
    };
    const parties = new Map(
      (await this.ledgers(company, period)).filter((l) => isUnder(l.group)).map((l) => [l.name, l]),
    );
    const xml = await this.transport.send(
      collectionRequest({
        type: "Bill",
        fetch: "NAME,PARENT,BILLDATE,BILLCREDITPERIOD,CLOSINGBALANCE",
        company,
        ...period,
      }),
    );

    // Positive means owed to us for receivables, owed by us for payables.
    const sign = kind === "receivable" ? -1 : 1;
    const buckets: Record<AgeBucket, number> = {
      notDue: 0,
      days1to30: 0,
      days31to60: 0,
      days61to90: 0,
      over90: 0,
    };
    const billed = new Map<string, number>();
    const bills: OutstandingBill[] = [];
    let totalPaise = 0;
    let ownSidePaise = 0;
    let oppositeSidePaise = 0;
    for (const node of collectionItems(xml, "BILL")) {
      const party = childText(node, "PARENT");
      const closing = signedPaise(childText(node, "CLOSINGBALANCE"));
      const billDate = isoDate(childText(node, "BILLDATE"));
      if (!parties.has(party) || closing === 0 || billDate > asOf) continue;
      const due = dueDate(childText(node, "BILLCREDITPERIOD"), billDate) || billDate;
      const overdueDays = Math.max(0, daysBetween(due, asOf));
      const bucket = ageBucket(overdueDays);
      billed.set(party, (billed.get(party) ?? 0) + closing);
      totalPaise += sign * closing;
      if (sign * closing > 0) ownSidePaise += sign * closing;
      else oppositeSidePaise -= sign * closing;
      buckets[bucket] += sign * closing;
      bills.push({
        party,
        name: node.attrs.NAME ?? childText(node, "NAME"),
        billDate,
        dueDate: due,
        overdueDays,
        bucket,
        ...toAmount(closing),
      });
    }
    const unbilled: Outstanding["unbilled"] = [];
    for (const [party, ledger] of parties) {
      const { side, amountPaise } = ledger.closing;
      const rest = (side === "debit" ? -amountPaise : amountPaise) - (billed.get(party) ?? 0);
      if (rest !== 0) unbilled.push({ party, amountPaise: sign * rest });
    }
    bills.sort((a, b) => b.overdueDays - a.overdueDays || a.party.localeCompare(b.party));
    return {
      kind,
      asOf,
      bills,
      totalPaise,
      ownSidePaise,
      oppositeSidePaise,
      buckets,
      unbilled,
    };
  }
}

const loose = (name: string): string => name.trim().toLowerCase();

/**
 * A ledger by name or alias, ignoring capitals. Names that differ only in surrounding spaces are
 * real in old books, so an exact match wins and a loose one must be the only one.
 */
export function findLedger(ledgers: readonly LedgerInfo[], name: string): LedgerInfo | undefined {
  const exact = name.toLowerCase();
  const only = (found: LedgerInfo[]): LedgerInfo | undefined =>
    found.length === 1 ? found[0] : undefined;
  return (
    ledgers.find((l) => l.name.toLowerCase() === exact) ??
    ledgers.find((l) => l.name.toLowerCase() === loose(name)) ??
    only(ledgers.filter((l) => loose(l.name) === loose(name))) ??
    ledgers.find((l) => l.aliases.some((a) => loose(a) === loose(name)))
  );
}

function ageBucket(days: number): AgeBucket {
  if (days <= 0) return "notDue";
  if (days <= 30) return "days1to30";
  if (days <= 60) return "days31to60";
  if (days <= 90) return "days61to90";
  return "over90";
}
