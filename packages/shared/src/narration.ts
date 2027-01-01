/** The name or team ID a user may have added to the narration of every entry from an AI app. */

/**
 * The narration with `suffix` on a line of its own at the end. Nothing is added twice, so an entry
 * that is changed again, or read and sent back, keeps one copy.
 */
export function withNarrationSuffix(
  narration: string | undefined,
  suffix: string,
): string | undefined {
  const added = suffix.trim();
  if (added === "") return narration;
  const text = (narration ?? "").replace(/\r\n?/g, "\n").trim();
  if (text === "") return added;
  if (text === added || text.endsWith(`\n${added}`)) return text;
  return `${text}\n${added}`;
}
