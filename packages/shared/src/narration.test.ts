import { describe, expect, test } from "bun:test";

import { withNarrationSuffix } from "./narration.ts";
import { SettingsSchema, SettingsUpdateSchema } from "./settings.ts";

describe("the narration suffix", () => {
  test("goes on a new line, or stands alone", () => {
    expect(withNarrationSuffix("April rent", "Ram")).toBe("April rent\nRam");
    expect(withNarrationSuffix("Rent\nFlat 2", " STAFF-04 ")).toBe("Rent\nFlat 2\nSTAFF-04");
    expect(withNarrationSuffix(undefined, "Ram")).toBe("Ram");
    expect(withNarrationSuffix("  ", "Ram")).toBe("Ram");
  });

  test("is not added twice, and an empty one changes nothing", () => {
    expect(withNarrationSuffix("April rent\nRam", "Ram")).toBe("April rent\nRam");
    expect(withNarrationSuffix("April rent\r\nRam", "Ram")).toBe("April rent\nRam");
    expect(withNarrationSuffix("Ram", "Ram")).toBe("Ram");
    // A name that only ends the sentence is not the mark.
    expect(withNarrationSuffix("Lunch with Ram", "Ram")).toBe("Lunch with Ram\nRam");
    expect(withNarrationSuffix("April rent", "")).toBe("April rent");
    expect(withNarrationSuffix(undefined, "")).toBeUndefined();
  });

  test("is one short line in the settings, empty by default", () => {
    expect(SettingsSchema.parse({}).narrationSuffix).toBe("");
    expect(SettingsUpdateSchema.parse({ narrationSuffix: "  Ram " }).narrationSuffix).toBe("Ram");
    expect(SettingsUpdateSchema.safeParse({ narrationSuffix: "a\nb" }).success).toBe(false);
    expect(SettingsUpdateSchema.safeParse({ narrationSuffix: "x".repeat(101) }).success).toBe(
      false,
    );
  });
});
