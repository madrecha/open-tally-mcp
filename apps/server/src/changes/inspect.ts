/**
 * Checks a requested change against what Tally holds now. Used when the draft is made, when it is
 * edited and again just before posting. Failures to reach Tally are thrown as `TallyError`.
 */
import {
  checkBalance,
  formatMoney,
  isInvoice,
  ledgerPostings,
  LedgerSchema,
  oneLine,
  quoted,
  stripHidden,
  VoucherSchema,
  type Entry,
  type Ledger,
  type LockedLedger,
  type Settings,
  type ValidationMessage,
  type Voucher,
  type VoucherLine,
  CONTACT_FIELDS,
  DUPLICATE_FIELD,
} from "@otm/shared";
import {
  lockedMessage,
  matchLines,
  similarity,
  TallyError,
  type LedgerInfo,
  type ReadOptions,
  type TallyClient,
  type VoucherDetail,
  type VoucherSummary,
} from "@otm/tally";

import { redact } from "../mcp/text.ts";
import type { OwnLedgers } from "../store/own.ts";
import type { ChangeRequest } from "./types.ts";

export interface Inspection {
  messages: ValidationMessage[];
  before: Entry | null;
  after: Entry | null;
  targetId: string | null;
  alterId: number | null;
  entryDate: string | null;
  tallyKey: string | null;
  /** Tally already holds an entry with this date, ledgers and amounts. */
  duplicate: boolean;
  /** Lines that must stay exactly as they are. */
  locked: LockedLedger[];
}

export interface InspectContext {
  client: TallyClient;
  settings: Settings;
  own: OwnLedgers;
}

export const hasErrors = (messages: readonly ValidationMessage[]): boolean =>
  messages.some((m) => m.level === "error");

const error = (message: string, field?: string): ValidationMessage => ({
  level: "error",
  message,
  ...(field === undefined ? {} : { field }),
});
const warning = (message: string, field?: string): ValidationMessage => ({
  level: "warning",
  message,
  ...(field === undefined ? {} : { field }),
});

const refuse = (...messages: ValidationMessage[]): Inspection => ({
  messages,
  before: null,
  after: null,
  targetId: null,
  alterId: null,
  entryDate: null,
  tallyKey: null,
  duplicate: false,
  locked: [],
});

const schemaErrors = (
  issues: readonly { message: string; path: readonly PropertyKey[] }[],
): Inspection => refuse(...issues.map((i) => error(i.message, i.path.join("."))));

const OWN_ONLY =
  "The settings allow changing only entries made by this app, and this one was not. " +
  "Change it in Tally.";

export async function inspect(
  context: InspectContext,
  request: ChangeRequest,
): Promise<Inspection> {
  await context.client.requireCompany(request.company);
  switch (request.target) {
    case "voucher":
      return inspectVoucher(context, request);
    case "ledger":
      return inspectLedger(context, request);
    case "stock_item":
      return refuse(error("Stock items cannot be changed here yet."));
  }
}

async function inspectVoucher(
  { client, settings }: InspectContext,
  request: Extract<ChangeRequest, { target: "voucher" }>,
): Promise<Inspection> {
  const { company } = request;
  let after: Voucher | null = null;
  if (request.operation !== "delete") {
    const parsed = VoucherSchema.safeParse(request.after);
    if (!parsed.success) return schemaErrors(parsed.error.issues);
    after = parsed.data;
    // Not yet: the party and item ledgers and the items are not checked, and GST is not either.
    if (isInvoice(after.type)) {
      return refuse(error("GST invoices cannot be entered here yet.", "type"));
    }
  }

  let current = null;
  if (request.operation !== "create") {
    current = await client.getVoucher(company, {
      tallyId: request.targetId,
      ...(request.date === undefined ? {} : { date: request.date }),
    });
    if (!current) {
      return refuse(
        error("That entry is not in Tally. Search for it again to get its present identifier."),
      );
    }
    if (!current.voucher) {
      return refuse(
        error(
          `This entry cannot be changed here because it has ${oneLine(current.unsupported.join(", "))}. ` +
            "Change it in Tally.",
        ),
      );
    }
    if (settings.editScope === "own" && !current.remoteId.startsWith("otm-")) {
      return refuse(error(OWN_ONLY));
    }
    if (after && after.type !== current.voucher.type) {
      return refuse(
        error(
          `This is a ${current.voucher.type} voucher and its type cannot be changed. Delete it ` +
            "and create a new one.",
          "type",
        ),
      );
    }
  }

  const messages: ValidationMessage[] = [];
  let duplicate = false;
  if (after) {
    const number = current?.voucher?.voucherNumber;
    if (number !== undefined && after.voucherNumber === undefined) {
      after = { ...after, voucherNumber: number };
    }
    messages.push(...(await checkDate(client, company, after.date)));
    const checked = checkLines(
      await client.ledgers(company),
      after.lines,
      current?.lines ?? [],
      comparedAs(settings),
    );
    messages.push(...checked.messages);
    after = { ...after, lines: checked.lines };
    if (current) messages.push(...checkLocked(current, after));
    if (!hasErrors(messages)) {
      const found = await duplicates(client, company, after, current?.tallyId);
      duplicate = found.length > 0;
      messages.push(...found);
    }
  }
  return {
    messages,
    before: current?.voucher ?? null,
    after,
    targetId: current?.tallyId ?? null,
    alterId: current?.alterId ?? null,
    entryDate: current?.date ?? null,
    tallyKey: current?.tallyId ?? null,
    duplicate,
    locked: (current?.lockedLines ?? []).map(({ line, ledger, reasons }) => ({
      ledger: ledger.trim(),
      reason: reasons.join(", "),
      line,
    })),
  };
}

/**
 * Some lines can only be sent back as they are. The same rule as the Tally package applies when
 * posting, so the user hears of it before approving and not after.
 */
function checkLocked(current: VoucherDetail, after: Voucher): ValidationMessage[] {
  return matchLines(current, after).problems.map((problem) =>
    error(
      `${lockedMessage(problem)} You can still change the narration, reference and other lines.`,
      problem.problem === "date" ? "date" : "lines",
    ),
  );
}

async function checkDate(
  client: TallyClient,
  company: string,
  date: string,
): Promise<ValidationMessage[]> {
  const { booksFrom } = await client.requireCompany(company);
  if (date < booksFrom) {
    return [error(`The books of this company start on ${booksFrom}. Use a later date.`, "date")];
  }
  try {
    await client.requireDates(company, { from: date, to: date });
  } catch (failure) {
    if (failure instanceof TallyError && failure.code === "invalid") {
      return [error(failure.message, "date")];
    }
    throw failure;
  }
  return [];
}

export const loose = (name: string): string => name.trim().toLowerCase();

/** A name as a person or an AI reads it, without characters that cannot be seen. */
const look = (name: string): string => loose(stripHidden(name));

/** Ledgers whose name or alias reads the same as `name`. */
const lookalikes = (ledgers: readonly LedgerInfo[], name: string): LedgerInfo[] => {
  const wanted = look(name);
  const named = ledgers.filter((l) => look(l.name) === wanted);
  return named.length > 0
    ? named
    : ledgers.filter((l) => l.aliases.some((a) => look(a) === wanted));
};

/**
 * The ledger meant by `name`: exact, then ignoring outer spaces, then an alias, then the only one
 * that reads the same.
 */
function matchLedger(ledgers: readonly LedgerInfo[], name: string): LedgerInfo | undefined {
  const exact = ledgers.find((l) => l.name.toLowerCase() === name.toLowerCase());
  if (exact) return exact;
  const near = ledgers.filter((l) => loose(l.name) === loose(name));
  if (near.length === 1) return near[0];
  const alias = ledgers.find((l) => l.aliases.some((a) => loose(a) === loose(name)));
  if (alias) return alias;
  const alike = lookalikes(ledgers, name);
  return alike.length === 1 ? alike[0] : undefined;
}

/**
 * What a name is compared as when looking for ones like it. With private details hidden, these
 * hints reach the AI, so a hidden number must not be able to change which names they hold.
 */
const comparedAs = (settings: Settings): ((name: string) => string) =>
  settings.hideSensitive ? redact : (name) => name;

function suggestion(name: string, names: readonly string[], as: (name: string) => string): string {
  const near = names
    .map((candidate) => ({ candidate, score: similarity(name, as(candidate)) }))
    .filter((c) => c.score > 0.3)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((c) => quoted(c.candidate));
  return near.length > 0 ? ` Did you mean ${near.join(" or ")}?` : "";
}

function checkLines(
  ledgers: readonly LedgerInfo[],
  lines: readonly VoucherLine[],
  present: readonly { ledger: string }[],
  as: (name: string) => string,
): { lines: VoucherLine[]; messages: ValidationMessage[] } {
  const messages: ValidationMessage[] = [];
  const names = ledgers.map((l) => l.name);
  const checked = lines.map((line, index) => {
    // A ledger the entry already uses is kept as it is.
    const kept = present.find((p) => loose(p.ledger) === loose(line.ledger));
    const found = matchLedger(ledgers, kept?.ledger ?? line.ledger);
    if (found) return { ...line, ledger: found.name.trim() };
    const problem =
      lookalikes(ledgers, line.ledger).length > 1
        ? `More than one ledger looks like ${quoted(line.ledger)}. Give one of them another ` +
          "name in Tally."
        : `No ledger ${quoted(line.ledger)}.${suggestion(line.ledger, names, as)}`;
    messages.push(error(problem, `lines.${index}.ledger`));
    return line;
  });
  return { lines: checked, messages };
}

export const signature = (
  lines: readonly { ledger: string; side: string; amountPaise: number }[],
): string =>
  lines
    .map((l) => `${loose(l.ledger)}\n${l.side}\n${l.amountPaise}`)
    .toSorted()
    .join("\n\n");

/** Entries in Tally with the same date, ledgers and amounts. */
export async function matchingVouchers(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  ignore: string | undefined,
  options: ReadOptions = {},
): Promise<{ matches: VoucherSummary[]; complete: boolean }> {
  const { vouchers, complete } = await client.searchVouchers(
    company,
    { from: voucher.date, to: voucher.date, limit: 1000 },
    options,
  );
  const wanted = signature(ledgerPostings(voucher));
  const matches = vouchers.filter((v) => v.tallyId !== ignore && signature(v.lines) === wanted);
  return { matches, complete };
}

async function duplicates(
  client: TallyClient,
  company: string,
  voucher: Voucher,
  ignore: string | undefined,
): Promise<ValidationMessage[]> {
  const { matches } = await matchingVouchers(client, company, voucher, ignore);
  const [same] = matches;
  if (!same) return [];
  // The number is part of the text, so one more copy makes a new warning.
  const more = matches.length > 1 ? ` There are ${matches.length} such entries.` : "";
  const total = formatMoney(checkBalance(ledgerPostings(voucher)).debitPaise);
  return [
    warning(
      `This may be a duplicate: Tally already has a ${quoted(same.voucherTypeName)} entry ` +
        `${quoted(same.voucherNumber)} on ${same.date} with the same ledgers and ₹${total}.${more}`,
      DUPLICATE_FIELD,
    ),
  ];
}

async function inspectLedger(
  { client, settings, own }: InspectContext,
  request: Extract<ChangeRequest, { target: "ledger" }>,
): Promise<Inspection> {
  const { company } = request;
  let input: Ledger | null = null;
  if (request.operation !== "delete") {
    const parsed = LedgerSchema.safeParse(request.after);
    if (!parsed.success) return schemaErrors(parsed.error.issues);
    input = parsed.data;
  }
  const ledgers = await client.ledgers(company);
  const names = ledgers.map((l) => l.name);
  const messages: ValidationMessage[] = [];
  const as = comparedAs(settings);

  let current = null;
  if (request.operation !== "create") {
    current = await client.getLedger(company, request.targetId);
    if (!current) {
      return refuse(
        error(`No ledger ${quoted(request.targetId)}.${suggestion(request.targetId, names, as)}`),
      );
    }
    if (settings.editScope === "own" && !own.has(company, current.tallyId)) {
      return refuse(error(OWN_ONLY));
    }
    if (request.operation === "delete" && current.closing.amountPaise !== 0) {
      messages.push(warning("This ledger has a balance. Tally keeps ledgers that have entries."));
    }
  }

  let after: Ledger | null = null;
  if (input) {
    // A change keeps the fields it does not mention.
    after = current ? { ...current.ledger, ...input } : { ...input };
    // Clearing a contact detail that Tally does not hold is no change.
    for (const field of CONTACT_FIELDS) {
      if (after[field] === "" && current?.ledger[field] === undefined) delete after[field];
    }
    const clash = matchLedger(ledgers, input.name);
    // A new name must not read the same as another ledger's. A name left as it is may.
    const twin =
      input.name === current?.ledger.name
        ? undefined
        : lookalikes(ledgers, input.name).find((l) => l.tallyId !== current?.tallyId);
    const taken = clash && clash.tallyId !== current?.tallyId ? clash : undefined;
    // The same name or alias as Tally holds it, not merely one that reads the same.
    const same =
      taken && [taken.name, ...taken.aliases].some((n) => loose(n) === loose(input.name));
    if (taken && (same || !twin)) {
      messages.push(error(`The ledger ${quoted(taken.name)} already exists.`, "name"));
    } else if (twin) {
      messages.push(
        error(
          `The ledger ${quoted(twin.name)} already exists and looks the same as this name. Use ` +
            "it, or choose a name that reads differently.",
          "name",
        ),
      );
    } else if (!current) {
      const alike = names.find((n) => similarity(input.name, as(n)) > 0.85);
      if (alike) messages.push(warning(`There is a similar ledger ${quoted(alike)}.`));
    }
    const groups = await client.groups(company);
    const group = groups.find((g) => loose(g.name) === loose(input.group));
    if (group) after = { ...after, group: group.name };
    else if (!current || loose(current.ledger.group) !== loose(input.group)) {
      const known = groups.map((g) => g.name);
      messages.push(
        error(
          `There is no group ${quoted(input.group)}.${suggestion(input.group, known, as)}`,
          "group",
        ),
      );
    }
  }
  return {
    messages,
    before: current?.ledger ?? null,
    after,
    targetId: current?.name ?? null,
    alterId: current?.alterId ?? null,
    entryDate: null,
    tallyKey: current?.tallyId ?? null,
    duplicate: false,
    locked: [],
  };
}

const MAILING = ["address", "state", "country", "pincode"] as const;
const GST = ["gstin", "registrationType"] as const;
const PLAIN = ["billWise", "creditDays", "openingBalance", ...CONTACT_FIELDS] as const;

/**
 * What to send to Tally to turn `before` into `after`. Unchanged details are left out, so Tally
 * keeps them as they are. Address and GST details are each sent together.
 */
export function ledgerChanges(before: Ledger, after: Ledger): Ledger {
  const differs = (key: keyof Ledger): boolean =>
    JSON.stringify(before[key]) !== JSON.stringify(after[key]);
  const keys: (keyof Ledger)[] = ["name", "group"];
  if (MAILING.some(differs)) keys.push(...MAILING);
  if (GST.some(differs)) keys.push(...GST);
  keys.push(...PLAIN.filter(differs));
  return LedgerSchema.parse(
    Object.fromEntries(keys.filter((k) => after[k] !== undefined).map((k) => [k, after[k]])),
  );
}
