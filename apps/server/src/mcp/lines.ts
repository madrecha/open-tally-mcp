/** Reading ledger lines, bills and text that will be written to Tally. */
import { type BillReference, type BillType, type VoucherLine, type VoucherType } from "@otm/shared";

import { ToolError } from "./errors.ts";
import { Args } from "./input.ts";

export const BILL_TYPES: Record<BillType, readonly string[]> = {
  new: ["newref"],
  against: ["againstref", "agstref", "agst"],
  advance: [],
  on_account: ["onaccount"],
};
const SETTLING: ReadonlySet<string> = new Set(["payment", "receipt", "credit_note", "debit_note"]);

/** Said for our own checks, so that a model does not report that Tally refused. */
export const STOPPED = "NOT SAVED. Open Tally MCP stopped this, and nothing was sent to Tally.";

/** Text that will be written to Tally. A hidden value sent back would overwrite the real one. */
export function written(args: Args, key: string): string | undefined {
  const value = args.text(key);
  if (value?.includes("[hidden")) {
    throw new ToolError(
      `"${key}" holds "[hidden]", which would replace the real value in Tally. Leave the field ` +
        "out to keep what is there.",
    );
  }
  return value;
}

export interface LineInput {
  ledger: string;
  side: "debit" | "credit";
  amountPaise: number;
  bill?: { name: string | undefined; type: BillType | undefined } | undefined;
}

export function readLine(item: unknown, index: number): LineInput {
  const where = `line ${index + 1}`;
  const args = new Args(item, ["ledger", "debit", "credit", "bill", "bill_type"], where);
  const ledger = args.text("ledger");
  const debit = args.amount("debit", true);
  const credit = args.amount("credit", true);
  // Some models send the unused side as 0.
  const value = debit || credit;
  if (ledger === undefined || !value || (debit && credit)) {
    throw new ToolError(
      `${where} needs "ledger" and either "debit" or "credit" (not both), for example ` +
        '{"ledger": "Rent", "debit": 1500}.',
    );
  }
  const name = written(args, "bill");
  const type = args.choice("bill_type", BILL_TYPES);
  return {
    ledger,
    side: debit ? "debit" : "credit",
    amountPaise: value,
    bill: name === undefined && type === undefined ? undefined : { name, type },
  };
}

export function billFor(
  bill: NonNullable<LineInput["bill"]>,
  amountPaise: number,
  voucherType: VoucherType,
): BillReference {
  // Money received or paid, and a note, usually settle an existing bill; anything else raises one.
  const type = bill.type ?? (SETTLING.has(voucherType) ? "against" : "new");
  if (bill.name === undefined && type !== "on_account") {
    throw new ToolError('Give "bill": the bill number or name.');
  }
  return { type, amountPaise, ...(bill.name === undefined ? {} : { name: bill.name }) };
}

/** Keeps an existing bill allocation on a line whose amount may have changed. */
export function keptBills(line: VoucherLine, old: VoucherLine): BillReference[] | undefined {
  if (!old.bills || old.bills.length === 0) return undefined;
  if (old.amountPaise === line.amountPaise) return old.bills;
  const [only, second] = old.bills;
  if (only && !second) return [{ ...only, amountPaise: line.amountPaise }];
  throw new ToolError(
    `The line for "${line.ledger}" is split over ${old.bills.length} bills, so its amount cannot ` +
      "be changed here. Ask the user to edit it in Tally.",
  );
}
