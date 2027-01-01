import { z } from "zod";

export const ModeSchema = z.enum(["read_only", "approval", "direct"]);
export type Mode = z.infer<typeof ModeSchema>;

/** Whether the AI may change any entry, or only entries made by this app. */
export const EditScopeSchema = z.enum(["any", "own"]);
export type EditScope = z.infer<typeof EditScopeSchema>;

/** `null` means the log is never cleaned up. */
export const LogRetentionSchema = z.union([z.literal(30), z.literal(90), z.literal(180), z.null()]);
export type LogRetention = z.infer<typeof LogRetentionSchema>;

export const TallyAddressSchema = z.object({
  host: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9.-]+$/, "Enter a computer name or IP address, without http:// or a port."),
  port: z.int().min(1).max(65535),
});
export type TallyAddress = z.infer<typeof TallyAddressSchema>;

const NarrationSuffixSchema = z
  .string()
  .trim()
  .max(100, "Keep the name or team ID within 100 characters.")
  .regex(/^[^\p{Cc}\u2028\u2029]*$/u, "Write the name or team ID on one line.");

const CompanyModesSchema = z.record(z.string(), ModeSchema);

export const SettingsSchema = z.object({
  mode: ModeSchema.default("approval"),
  perCompanyModesEnabled: z.boolean().default(false),
  /** Overrides by exact company name. Used only when `perCompanyModesEnabled` is on. */
  companyModes: CompanyModesSchema.default({}),
  editScope: EditScopeSchema.default("any"),
  logRetentionDays: LogRetentionSchema.default(180),
  hideSensitive: z.boolean().default(false),
  /** Added on a new line to the narration of every voucher an AI app prepares. */
  narrationSuffix: NarrationSuffixSchema.default(""),
  tally: TallyAddressSchema.default({ host: "localhost", port: 9000 }),
  /** Only whether a PIN is set. The PIN and its hash are never part of the settings. */
  approvalPinEnabled: z.boolean().default(false),
});
export type Settings = z.infer<typeof SettingsSchema>;

/** A partial change. No defaults here, so a missing field stays untouched. */
export const SettingsUpdateSchema = z.strictObject({
  mode: ModeSchema.optional(),
  perCompanyModesEnabled: z.boolean().optional(),
  companyModes: CompanyModesSchema.optional(),
  editScope: EditScopeSchema.optional(),
  logRetentionDays: LogRetentionSchema.optional(),
  hideSensitive: z.boolean().optional(),
  narrationSuffix: NarrationSuffixSchema.optional(),
  tally: TallyAddressSchema.optional(),
  /**
   * Not a setting. The approval PIN, needed when one is set and the change turns on Direct Write
   * or moves the Tally address.
   */
  pin: z
    .string()
    .regex(/^\d{4,8}$/, "The PIN is 4 to 8 digits.")
    .optional(),
});
export type SettingsUpdate = z.infer<typeof SettingsUpdateSchema>;

export function defaultSettings(): Settings {
  return SettingsSchema.parse({});
}

/** The mode that applies to one company. */
export function resolveMode(
  settings: Pick<Settings, "mode" | "perCompanyModesEnabled" | "companyModes">,
  company: string,
): Mode {
  if (settings.perCompanyModesEnabled && Object.hasOwn(settings.companyModes, company)) {
    return settings.companyModes[company] ?? settings.mode;
  }
  return settings.mode;
}
