/** What the checks of vouchers, ledgers and stock items share. */
import { quoted, stripHidden, type Settings, type ValidationMessage } from "@otm/shared";
import { similarity } from "@otm/tally";

import { redact } from "../mcp/text.ts";

export const error = (message: string, field?: string): ValidationMessage => ({
  level: "error",
  message,
  ...(field === undefined ? {} : { field }),
});
export const warning = (message: string, field?: string): ValidationMessage => ({
  level: "warning",
  message,
  ...(field === undefined ? {} : { field }),
});

export const loose = (name: string): string => name.trim().toLowerCase();

/** A name as a person or an AI reads it, without characters that cannot be seen. */
const look = (name: string): string => loose(stripHidden(name));

export interface Named {
  name: string;
  aliases?: readonly string[];
}

/** Masters whose name or alias reads the same as `name`. */
export const lookalikes = <T extends Named>(items: readonly T[], name: string): T[] => {
  const wanted = look(name);
  const named = items.filter((i) => look(i.name) === wanted);
  return named.length > 0 ? named : items.filter((i) => i.aliases?.some((a) => look(a) === wanted));
};

/**
 * The master meant by `name`: exact, then ignoring outer spaces, then an alias, then the only one
 * that reads the same.
 */
export function matchName<T extends Named>(items: readonly T[], name: string): T | undefined {
  const exact = items.find((i) => i.name.toLowerCase() === name.toLowerCase());
  if (exact) return exact;
  const near = items.filter((i) => loose(i.name) === loose(name));
  if (near.length === 1) return near[0];
  const alias = items.find((i) => i.aliases?.some((a) => loose(a) === loose(name)));
  if (alias) return alias;
  const alike = lookalikes(items, name);
  return alike.length === 1 ? alike[0] : undefined;
}

/**
 * What a name is compared as when looking for ones like it. With private details hidden, these
 * hints reach the AI, so a hidden number must not be able to change which names they hold.
 */
export const comparedAs = (settings: Settings): ((name: string) => string) =>
  settings.hideSensitive ? redact : (name) => name;

export function suggestion(
  name: string,
  names: readonly string[],
  as: (name: string) => string,
): string {
  const near = names
    .map((candidate) => ({ candidate, score: similarity(name, as(candidate)) }))
    .filter((c) => c.score > 0.3)
    .toSorted((a, b) => b.score - a.score)
    .slice(0, 3)
    .map((c) => quoted(c.candidate));
  return near.length > 0 ? ` Did you mean ${near.join(" or ")}?` : "";
}

/** Why `name` was not matched, in plain words. */
export function unknownName(
  kind: string,
  items: readonly Named[],
  name: string,
  as: (name: string) => string,
): string {
  return lookalikes(items, name).length > 1
    ? `More than one ${kind} looks like ${quoted(name)}. Give one of them another name in Tally.`
    : `No ${kind} ${quoted(name)}.${suggestion(
        name,
        items.map((i) => i.name),
        as,
      )}`;
}
