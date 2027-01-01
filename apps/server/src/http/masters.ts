/**
 * Names for the pickers. The list is read from Tally once and kept for a short while, so that
 * typing does not send Tally a request for every letter.
 */
import { similarity, type TallyClient } from "@otm/tally";

const KEEP_MS = 30_000;

export interface Master {
  name: string;
  /** Group of a ledger or item, parent of a group. Empty for none. */
  parent: string;
  aliases: string[];
  /** Of a stock item; empty for none. */
  unit?: string;
}

export type MasterList = "ledger" | "group" | "stockItem" | "stockGroup" | "unit";

export class MasterCache {
  #lists = new Map<string, { at: number; list: Promise<Master[]> }>();

  constructor(private readonly client: () => TallyClient) {}

  async search(kind: MasterList, company: string, query: string, limit: number): Promise<Master[]> {
    const all = await this.#list(kind, company);
    const wanted = query.trim();
    if (wanted === "") return all.slice(0, limit);
    return all
      .map((master) => ({
        master,
        score: Math.max(...[master.name, ...master.aliases].map((n) => similarity(wanted, n))),
      }))
      .filter((m) => m.score > 0.3)
      .toSorted((a, b) => b.score - a.score || a.master.name.localeCompare(b.master.name))
      .slice(0, limit)
      .map((m) => m.master);
  }

  #list(kind: MasterList, company: string): Promise<Master[]> {
    const client = this.client();
    const key = `${client.transport.url}\n${kind}\n${company}`;
    const kept = this.#lists.get(key);
    if (kept && Date.now() - kept.at < KEEP_MS) return kept.list;
    const list = this.#read(client, kind, company);
    this.#lists.set(key, { at: Date.now(), list });
    // A failure is not kept.
    list.catch(() => this.#lists.delete(key));
    return list;
  }

  async #read(client: TallyClient, kind: MasterList, company: string): Promise<Master[]> {
    return (await READERS[kind](client, company)).toSorted((a, b) => a.name.localeCompare(b.name));
  }
}

const parented = (g: { name: string; parent: string }): Master => ({
  name: g.name,
  parent: g.parent,
  aliases: [],
});

const READERS: Record<MasterList, (client: TallyClient, company: string) => Promise<Master[]>> = {
  ledger: async (client, company) =>
    (await client.ledgers(company)).map((l) => ({
      name: l.name,
      parent: l.group,
      aliases: l.aliases,
    })),
  group: async (client, company) => (await client.groups(company)).map(parented),
  stockItem: async (client, company) =>
    (await client.stockItems(company)).map((i) => ({
      name: i.name,
      parent: i.group,
      unit: i.unit,
      aliases: i.aliases,
    })),
  stockGroup: async (client, company) => (await client.stockGroups(company)).map(parented),
  // Compound units cannot be used on an entry here.
  unit: async (client, company) =>
    (await client.units(company))
      .filter((u) => !u.compound)
      .map((u) => ({ name: u.name, parent: "", aliases: u.formalName ? [u.formalName] : [] })),
};
