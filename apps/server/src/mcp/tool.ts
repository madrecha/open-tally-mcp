import type { JSONObject, ToolAnnotations } from "@modelcontextprotocol/server";

import type { Call } from "./call.ts";
import type { Args } from "./input.ts";

export interface Tool {
  name: string;
  title: string;
  description: string;
  /** Creates, edits or deletes in Tally: not offered when everything is Read Only. */
  write: boolean;
  annotations: ToolAnnotations;
  /** JSON Schema of each field. Kept flat and plain, for small models. */
  properties: Record<string, JSONObject>;
  required: string[];
  run(args: Args, call: Call): Promise<string>;
}

export const textField = (description: string): JSONObject => ({
  type: "string",
  description,
});

export const choiceField = (values: string[], description?: string): JSONObject => ({
  type: "string",
  enum: values,
  ...(description === undefined ? {} : { description }),
});

export const pageField = { type: "integer", description: "Page number, when there are more." };
export const companyField = textField("Company name. Leave out if only one company is open.");
export const periodFields = {
  period: textField(
    '"this FY" (default), "last FY", "last month", "last quarter", "April 2026", or ' +
      '"1 Apr 2026 to 30 Jun 2026".',
  ),
  from: textField("Start date, instead of period."),
  to: textField("End date, instead of period."),
};

export const readOnly: ToolAnnotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
