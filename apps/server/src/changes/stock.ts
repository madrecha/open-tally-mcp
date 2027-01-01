/** Checks a change to a stock item, and works out what to send for it. */
import { quoted, StockItemSchema, type StockItem, type ValidationMessage } from "@otm/shared";
import { similarity, type StockItemDetail } from "@otm/tally";

import type { InspectContext, Inspection } from "./inspect.ts";
import {
  comparedAs,
  error,
  loose,
  lookalikes,
  matchName,
  suggestion,
  unknownName,
  warning,
} from "./shared.ts";
import type { ChangeRequest } from "./types.ts";

type Request = Extract<ChangeRequest, { target: "stock_item" }>;

export async function inspectStockItem(
  { client, settings, own }: InspectContext,
  request: Request,
  refuse: (...messages: ValidationMessage[]) => Inspection,
  ownOnly: string,
): Promise<Inspection> {
  const { company } = request;
  let input: StockItem | null = null;
  if (request.operation !== "delete") {
    const parsed = StockItemSchema.safeParse(request.after);
    if (!parsed.success) {
      return refuse(...parsed.error.issues.map((i) => error(i.message, i.path.join("."))));
    }
    input = parsed.data;
  }
  const items = await client.stockItems(company);
  const names = items.map((i) => i.name);
  const as = comparedAs(settings);
  const messages: ValidationMessage[] = [];

  let current: StockItemDetail | null = null;
  if (request.operation !== "create") {
    current = await client.getStockItem(company, request.targetId);
    if (!current) {
      return refuse(
        error(
          `No stock item ${quoted(request.targetId)}.${suggestion(request.targetId, names, as)}`,
        ),
      );
    }
    if (settings.editScope === "own" && !own.has(company, current.tallyId)) {
      return refuse(error(ownOnly));
    }
    if (request.operation === "delete" && current.closingValuePaise !== 0) {
      messages.push(warning("This item holds stock. Tally keeps items that have entries."));
    }
  }

  let after: StockItem | null = null;
  if (input) {
    // A change keeps the fields it does not mention.
    after = current ? { ...current.item, ...input } : { ...input };
    // Only a taxable item has a rate, so the old one goes when the item stops being taxable.
    if (input.gstRate === undefined && input.taxability && input.taxability !== "taxable") {
      delete after.gstRate;
    }
    const merged = StockItemSchema.safeParse(after);
    if (!merged.success) {
      return refuse(...merged.error.issues.map((i) => error(i.message, i.path.join("."))));
    }
    after = merged.data;

    const clash = matchName(items, input.name);
    const twin =
      input.name === current?.item.name
        ? undefined
        : lookalikes(items, input.name).find((i) => i.tallyId !== current?.tallyId);
    const taken = clash && clash.tallyId !== current?.tallyId ? clash : undefined;
    const same =
      taken && [taken.name, ...taken.aliases].some((n) => loose(n) === loose(input.name));
    if (taken && (same || !twin)) {
      messages.push(error(`The stock item ${quoted(taken.name)} already exists.`, "name"));
    } else if (twin) {
      messages.push(
        error(
          `The stock item ${quoted(twin.name)} already exists and looks the same as this name. ` +
            "Use it, or choose a name that reads differently.",
          "name",
        ),
      );
    } else if (!current) {
      const alike = names.find((n) => similarity(input.name, as(n)) > 0.85);
      if (alike) messages.push(warning(`There is a similar stock item ${quoted(alike)}.`));
    }

    if (after.group !== undefined && after.group !== current?.item.group) {
      const groups = await client.stockGroups(company);
      const group = matchName(groups, after.group);
      if (group) after = { ...after, group: group.name };
      else messages.push(error(unknownName("stock group", groups, after.group, as), "group"));
    }
    if (after.unit !== undefined && after.unit !== current?.item.unit) {
      const units = await client.units(company);
      const unit = matchName(units, after.unit);
      if (!unit) {
        messages.push(error(unknownName("unit", units, after.unit, as), "unit"));
      } else if (unit.compound) {
        messages.push(
          error(`${quoted(unit.name)} is a compound unit, which cannot be used here.`, "unit"),
        );
      } else {
        after = { ...after, unit: unit.name };
      }
    }
    if (after.opening && after.unit === undefined) {
      messages.push(error("Opening stock needs a unit. Give the unit of the item.", "unit"));
    }
  }
  return {
    messages,
    before: current?.item ?? null,
    after,
    targetId: current?.name ?? null,
    alterId: current?.alterId ?? null,
    entryDate: null,
    tallyKey: current?.tallyId ?? null,
    duplicate: false,
    locked: [],
  };
}

const GST = ["taxability", "gstRate"] as const;
const HSN = ["hsn", "hsnDescription"] as const;
const PLAIN = ["group", "unit", "supplyType", "opening"] as const;

/**
 * What to send to Tally to turn `before` into `after`. Unchanged details are left out, so Tally
 * keeps them. Tally replaces each dated GST record as a whole, so its fields go together.
 */
export function stockChanges(before: StockItem, after: StockItem): StockItem {
  const differs = (key: keyof StockItem): boolean =>
    JSON.stringify(before[key]) !== JSON.stringify(after[key]);
  const keys: (keyof StockItem)[] = ["name"];
  const gst = GST.some(differs);
  const hsn = HSN.some(differs);
  if (gst) keys.push(...GST);
  if (hsn) keys.push(...HSN);
  if (gst || hsn || differs("gstFrom")) keys.push("gstFrom");
  keys.push(...PLAIN.filter(differs));
  return StockItemSchema.parse(
    Object.fromEntries(keys.filter((k) => after[k] !== undefined).map((k) => [k, after[k]])),
  );
}

/** Whether every detail that was sent is now what Tally holds. */
export function stockMatches(found: StockItem, sent: StockItem): boolean {
  return Object.entries(sent).every(([key, value]) => {
    const actual: unknown = found[key as keyof StockItem];
    if (key === "name" || key === "group" || key === "unit") {
      return loose(String(actual)) === loose(String(value));
    }
    // Tally keeps the date only on the record, and it may not be read back.
    if (key === "gstFrom") return actual === undefined || actual === value;
    // A rate of zero may be left out.
    if (value === "0") return actual === "0" || actual === undefined;
    return JSON.stringify(actual) === JSON.stringify(value);
  });
}
