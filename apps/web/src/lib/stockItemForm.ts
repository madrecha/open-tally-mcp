import {
  paiseToDecimal,
  type StockItem,
  type StockItemInput,
  StockItemInputSchema,
  type SupplyType,
  type Taxability,
} from "@otm/shared";

import { isIsoDate } from "./dates.ts";
import type { FormResult } from "./voucherForm.ts";

export interface StockItemForm {
  name: string;
  group: string;
  unit: string;
  supplyType: SupplyType | "";
  hsn: string;
  hsnDescription: string;
  taxability: Taxability | "";
  gstRate: string;
  gstFrom: string;
  openingQuantity: string;
  openingRate: string;
  openingValue: string;
}

export function toStockItemForm(item: StockItem): StockItemForm {
  return {
    name: item.name,
    group: item.group ?? "",
    unit: item.unit ?? "",
    supplyType: item.supplyType ?? "",
    hsn: item.hsn ?? "",
    hsnDescription: item.hsnDescription ?? "",
    taxability: item.taxability ?? "",
    gstRate: item.gstRate ?? "",
    gstFrom: item.gstFrom ?? "",
    openingQuantity: item.opening?.quantity ?? "",
    openingRate: item.opening?.rate ?? "",
    openingValue: item.opening ? paiseToDecimal(item.opening.valuePaise) : "",
  };
}

const optional = (text: string): string | undefined => text.trim() || undefined;

export function toStockItemInput(form: StockItemForm): FormResult<StockItemInput> {
  const errors: string[] = [];
  if (!form.name.trim()) errors.push("Enter the item name.");
  if (form.gstFrom && !isIsoDate(form.gstFrom)) errors.push("The date is not a valid date.");
  const quantity = form.openingQuantity.trim();
  const value = form.openingValue.trim();
  const opening = !!(quantity || value || form.openingRate.trim());
  if (opening && !(quantity && value)) {
    errors.push("For opening stock, enter both the quantity and the value.");
  }
  if (errors.length > 0) return { ok: false, errors };

  const input: StockItemInput = {
    name: form.name.trim(),
    group: optional(form.group),
    unit: optional(form.unit),
    supplyType: form.supplyType || undefined,
    hsn: optional(form.hsn),
    hsnDescription: optional(form.hsnDescription),
    taxability: form.taxability || undefined,
    gstRate: optional(form.gstRate),
    gstFrom: optional(form.gstFrom),
    opening: opening ? { quantity, rate: optional(form.openingRate), value } : undefined,
  };
  const parsed = StockItemInputSchema.safeParse(input);
  if (parsed.success) return { ok: true, input };
  return { ok: false, errors: [...new Set(parsed.error.issues.map((issue) => issue.message))] };
}
