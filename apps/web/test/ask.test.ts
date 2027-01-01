import { describe, expect, test } from "bun:test";

import { build, EXAMPLES, TASKS } from "../src/lib/ask.ts";

const task = (id: string) => TASKS.find((item) => item.id === id)!;

describe("writing a request", () => {
  test("fills a payment from the blanks, with the company first", () => {
    const values = {
      to: "Rent",
      from: "Cash",
      amount: "1,500",
      date: " 1 April  2026 ",
      narration: "April rent",
      company: "Demo Traders",
    };
    expect(build(task("payment"), values)).toEqual({
      text:
        "In the company Demo Traders: Record a payment of ₹1,500 on 1 April 2026: debit Rent, " +
        "credit Cash. Narration: April rent.",
      missing: [],
    });
  });

  test("shows the gaps and names them", () => {
    const { text, missing } = build(task("party-outstanding"), { party: "  " });
    expect(text).toContain("[party]");
    expect(missing).toEqual(["Party"]);
  });

  test("optional blanks have a sensible reading when empty", () => {
    expect(build(task("profit-and-loss"), {}).text).toBe(
      "Show the profit and loss for this financial year.",
    );
    expect(build(task("balance"), { ledger: "Cash" }).text).toBe(
      "What is the balance of Cash as on today?",
    );
  });

  test("every task writes something without its blanks, and ids are unique", () => {
    expect(new Set(TASKS.map((item) => item.id)).size).toBe(TASKS.length);
    for (const item of TASKS) {
      expect(build(item, {}).text).not.toContain("undefined");
    }
  });

  test("examples that add an entry are marked", () => {
    const entries = EXAMPLES.find((group) => group.title === "Entries")!;
    expect(entries.examples.every((example) => example.entry)).toBe(true);
  });
});
