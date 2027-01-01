/**
 * The XML of a GST invoice. Ledger lines go in LEDGERENTRIES and stock lines in
 * ALLINVENTORYENTRIES, each with its sales or purchase ledger; Tally refuses ALLLEDGERENTRIES here.
 */
import { paiseToDecimal, parseMoney, type VoucherItem, type VoucherParty } from "@otm/shared";

import { tallyAmount } from "./values.ts";
import { escapeXml } from "./xml.ts";

const tag = (name: string, value: string): string => `<${name}>${escapeXml(value)}</${name}>`;

/** A rate as Tally writes one, with two decimals. */
const rateText = (rate: string): string => {
  const parsed = parseMoney(rate);
  return parsed.ok ? paiseToDecimal(parsed.paise) : rate;
};

export function stockEntryXml(item: VoucherItem): string {
  const amount = tag("AMOUNT", tallyAmount(item.side, item.amountPaise));
  // Stock moves by this flag, not by the amount's sign: a sale sent without it adds to stock.
  const flag = tag("ISDEEMEDPOSITIVE", item.side === "debit" ? "Yes" : "No");
  const quantity = ` ${item.quantity} ${item.unit}`;
  const description = item.description
    ? '<BASICUSERDESCRIPTION.LIST TYPE="String">' +
      item.description
        .split(/\r?\n/)
        .map((line) => tag("BASICUSERDESCRIPTION", line))
        .join("") +
      "</BASICUSERDESCRIPTION.LIST>"
    : "";
  return (
    "<ALLINVENTORYENTRIES.LIST>" +
    description +
    tag("STOCKITEMNAME", item.item) +
    flag +
    tag("RATE", `${rateText(item.rate)}/${item.unit}`) +
    (item.discountPercent && item.discountPercent !== "0"
      ? tag("DISCOUNT", ` ${item.discountPercent}`)
      : "") +
    amount +
    tag("ACTUALQTY", quantity) +
    tag("BILLEDQTY", quantity) +
    `<ACCOUNTINGALLOCATIONS.LIST>${tag("LEDGERNAME", item.ledger)}${flag}${amount}` +
    "</ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>"
  );
}

/** What the voucher says about its party. An empty value clears what Tally holds. */
export function partyXml(
  party: Partial<Omit<VoucherParty, "registrationType">> & {
    country?: string;
    registrationType?: VoucherParty["registrationType"] | "";
  },
): string {
  const registration = {
    regular: "Regular",
    composition: "Composition",
    unregistered: "Unregistered/Consumer",
    consumer: "Unregistered/Consumer",
    unknown: "Unknown",
  } as const;
  const fields: [string, string | undefined][] = [
    ["STATENAME", party.state],
    ["COUNTRYOFRESIDENCE", party.country],
    ["GSTREGISTRATIONTYPE", party.registrationType && registration[party.registrationType]],
    ["PARTYGSTIN", party.gstin],
    ["PLACEOFSUPPLY", party.placeOfSupply],
  ];
  return fields.map(([name, value]) => (value === undefined ? "" : tag(name, value))).join("");
}
