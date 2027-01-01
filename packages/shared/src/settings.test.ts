import { describe, expect, test } from "bun:test";

import { defaultSettings, resolveMode, SettingsSchema, SettingsUpdateSchema } from "./index.ts";

describe("settings", () => {
  test("defaults", () => {
    expect(defaultSettings()).toEqual({
      mode: "approval",
      perCompanyModesEnabled: false,
      companyModes: {},
      editScope: "any",
      logRetentionDays: 180,
      hideSensitive: false,
      narrationSuffix: "",
      tally: { host: "localhost", port: 9000 },
      approvalPinEnabled: false,
    });
  });

  test("keeps 'never clean up' and rejects other periods", () => {
    expect(SettingsSchema.parse({ logRetentionDays: null }).logRetentionDays).toBeNull();
    expect(SettingsSchema.safeParse({ logRetentionDays: 60 }).success).toBe(false);
  });

  test("an update adds no defaults and cannot set the PIN flag", () => {
    expect(SettingsUpdateSchema.parse({ hideSensitive: true })).toEqual({ hideSensitive: true });
    expect(SettingsUpdateSchema.safeParse({ approvalPinEnabled: false }).success).toBe(false);
  });

  test("company override applies only when switched on", () => {
    const off = SettingsSchema.parse({ companyModes: { Acme: "direct" } });
    expect(resolveMode(off, "Acme")).toBe("approval");
    const on = { ...off, perCompanyModesEnabled: true };
    expect(resolveMode(on, "Acme")).toBe("direct");
    expect(resolveMode(on, "Other")).toBe("approval");
    expect(resolveMode(on, "constructor")).toBe("approval");
  });
});
