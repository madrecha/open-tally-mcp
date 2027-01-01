import { describe, expect, test } from "bun:test";

import {
  amountAgrees,
  DecimalInputSchema,
  expectedAmountPaise,
  normalizeDecimal,
  percentOfPaise,
  PositiveDecimalSchema,
} from "./decimal.ts";

describe("decimals", () => {
  test("one way of writing each number", () => {
    expect(normalizeDecimal("1,23,456.500")).toBe("123456.5");
    expect(normalizeDecimal("007.0")).toBe("7");
    expect(normalizeDecimal(0.5)).toBe("0.5");
    for (const bad of ["-1", "1.", ".5", "1e3", "", "1.2345678", "1234567890123"]) {
      expect(normalizeDecimal(bad)).toBeNull();
    }
    expect(DecimalInputSchema.parse(12)).toBe("12");
    expect(PositiveDecimalSchema.safeParse("0.00").success).toBe(false);
  });

  test("quantity x rate less discount, exactly", () => {
    expect(expectedAmountPaise("2", "100")).toBe(20000);
    expect(expectedAmountPaise("3", "33.335")).toBe(10001); // 100.005 goes up
    expect(expectedAmountPaise("0.1", "0.2")).toBe(2);
    expect(expectedAmountPaise("2", "100", "10")).toBe(18000);
    expect(expectedAmountPaise("1", "100", "12.5")).toBe(8750);
    expect(expectedAmountPaise("1", "100", "101")).toBeNull();
    expect(expectedAmountPaise("x", "1")).toBeNull();
    expect(expectedAmountPaise("999999999999", "999999999999")).toBeNull();
  });

  test("agreement allows what the precision of the rate explains", () => {
    expect(amountAgrees("2", "100", undefined, 20000)).toBe(true);
    expect(amountAgrees("2", "100", undefined, 20002)).toBe(true); // 2 x half a paisa, plus one
    expect(amountAgrees("2", "100", undefined, 20003)).toBe(false);
    // Rs 100 for 3: the rate 33.33 can be out by half a paisa a unit.
    expect(amountAgrees("3", "33.33", undefined, 10000)).toBe(true);
    expect(amountAgrees("1000", "33.33", undefined, 3333333)).toBe(true);
    expect(amountAgrees("1000", "33.333333", undefined, 3333333)).toBe(true);
    expect(amountAgrees("1000", "33.333333", undefined, 3333000)).toBe(false);
    expect(amountAgrees("2", "100", "10", 18000)).toBe(true);
    expect(amountAgrees("2", "100", "10", 20000)).toBe(false);
  });

  test("a percentage of an amount", () => {
    expect(percentOfPaise(20000, "9")).toBe(1800);
    expect(percentOfPaise(10005, "9")).toBe(900);
    expect(percentOfPaise(50, "1")).toBe(1); // half a paisa goes up
    expect(percentOfPaise(-50, "1")).toBe(-1);
    expect(percentOfPaise(100000, "0.25")).toBe(250);
    expect(percentOfPaise(100, "x")).toBeNull();
  });
});
