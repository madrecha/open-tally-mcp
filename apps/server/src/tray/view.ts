/** What the icon near the clock shows: its picture, its hover text and its menu. No Windows here. */
import { z } from "zod";

import { PRODUCT_NAME } from "../update/build.ts";

/** What the background process tells the icon. Counts only: no party names and no amounts. */
export const TrayStatusSchema = z.object({
  /** Entries waiting for approval. */
  waiting: z.int().nonnegative(),
  /** Entries that may or may not be in Tally. */
  unfinished: z.int().nonnegative(),
  /** As seen at the last request; `unknown` before the first. */
  tally: z.enum(["connected", "not_connected", "unknown"]),
});
export type TrayStatus = z.infer<typeof TrayStatusSchema>;

export const PageSchema = z.enum(["home", "approvals", "updates"]);
export type Page = z.infer<typeof PageSchema>;

export const PAGE_PATHS: Record<Page, string> = {
  home: "/",
  approvals: "/approvals",
  updates: "/settings?section=updates",
};

export type Picture = "plain" | "waiting";

export interface Notice {
  title: string;
  text: string;
}

/**
 * What to say when the status goes from `before` to `now`: only that Tally has just been lost,
 * once for each time. Waiting entries are normal work and never a reason.
 */
export function noticeOf(before: TrayStatus | null, now: TrayStatus): Notice | null {
  if (before?.tally !== "connected" || now.tally !== "not_connected") return null;
  return {
    title: "Tally is not connected",
    text: "Open TallyPrime and check that your company is open.",
  };
}

export interface View {
  picture: Picture;
  tip: string;
}

export function viewOf({ waiting, unfinished, tally }: TrayStatus): View {
  const lines = [PRODUCT_NAME];
  if (waiting > 0) {
    lines.push(`${waiting} ${waiting === 1 ? "entry waits" : "entries wait"} for approval`);
  }
  if (unfinished > 0) {
    lines.push(`${unfinished} ${unfinished === 1 ? "entry is" : "entries are"} unfinished`);
  }
  if (tally === "not_connected") lines.push("Tally is not connected");
  return {
    picture: waiting > 0 || unfinished > 0 ? "waiting" : "plain",
    tip: lines.join("\n"),
  };
}

/** Where a click on the icon leads. */
export const clickPage = ({ waiting, unfinished }: TrayStatus): Page =>
  waiting > 0 || unfinished > 0 ? "approvals" : "home";

export type Choice = "open" | "waiting" | "unfinished" | "updates" | "quit";

export type MenuItem = { id: Choice; label: string; bold?: boolean } | "separator";

export function menuOf({ waiting, unfinished }: TrayStatus): MenuItem[] {
  // The same words as on the web page.
  const notFinished =
    unfinished === 1 ? "1 entry was not finished" : `${unfinished} entries were not finished`;
  return [
    { id: "open", label: "Open", bold: true },
    ...(waiting > 0 ? [{ id: "waiting", label: `Entries waiting (${waiting})` } as const] : []),
    ...(unfinished > 0 ? [{ id: "unfinished", label: notFinished } as const] : []),
    { id: "updates", label: "Check for updates" },
    "separator",
    { id: "quit", label: "Quit" },
  ];
}
