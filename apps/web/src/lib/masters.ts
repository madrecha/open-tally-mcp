/** Names from Tally, for the pickers. */
import {
  GroupListResponseSchema,
  LedgerListResponseSchema,
  StockItemListResponseSchema,
  UnitListResponseSchema,
} from "@otm/shared";

import { query, request } from "../api/client.ts";

export type MasterKind = "ledger" | "group" | "stock item" | "stock group" | "unit";

export interface Choice {
  name: string;
  /** The group of a ledger or stock item, or the parent of a group. Empty for none. */
  under: string;
  /** The unit of a stock item. */
  unit?: string | undefined;
}

async function ask(kind: MasterKind, params: string): Promise<Choice[]> {
  if (kind === "ledger") {
    const answer = await request("GET", `/api/ledgers${params}`, LedgerListResponseSchema);
    return answer.ledgers.map(({ name, group }) => ({ name, under: group }));
  }
  if (kind === "stock item") {
    const answer = await request("GET", `/api/stock-items${params}`, StockItemListResponseSchema);
    return answer.items.map(({ name, group, unit }) => ({ name, under: group ?? "", unit }));
  }
  if (kind === "unit") {
    const answer = await request("GET", `/api/units${params}`, UnitListResponseSchema);
    return answer.units.map(({ name }) => ({ name, under: "" }));
  }
  const path = kind === "group" ? "/api/groups" : "/api/stock-groups";
  const answer = await request("GET", `${path}${params}`, GroupListResponseSchema);
  return answer.groups.map(({ name, parent }) => ({ name, under: parent }));
}

/** `null` when Tally cannot be asked; the name can still be typed. */
export async function searchMasters(
  kind: MasterKind,
  company: string,
  text: string,
): Promise<Choice[] | null> {
  const params = query({ company, query: text.trim().slice(0, 200), limit: 20 });
  try {
    return await ask(kind, params);
  } catch {
    return null;
  }
}
