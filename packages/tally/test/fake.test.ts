import { afterAll, describe, expect, test } from "bun:test";

import { FakeTally } from "../src/fake.ts";
import { importRequest } from "../src/requests.ts";
import { importResult } from "../src/parse.ts";

const fake = new FakeTally();
fake.addGstDemo();
afterAll(() => fake.stop());

const send = (message: string) =>
  importResult(fake.respond(importRequest("Vouchers", fake.companyName, message)));

const stockSale = (flag: string, number: string): string =>
  '<VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>20250501</DATE>' +
  `<VOUCHERTYPENAME>Sales</VOUCHERTYPENAME><VOUCHERNUMBER>${number}</VOUCHERNUMBER>` +
  "<ISINVOICE>Yes</ISINVOICE>" +
  `<ALLINVENTORYENTRIES.LIST><STOCKITEMNAME>Widget</STOCKITEMNAME>${flag}` +
  "<RATE>100.00/Nos</RATE><AMOUNT>200.00</AMOUNT><ACTUALQTY> 2 Nos</ACTUALQTY>" +
  "<ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>Sales</LEDGERNAME><AMOUNT>200.00</AMOUNT>" +
  "</ACCOUNTINGALLOCATIONS.LIST></ALLINVENTORYENTRIES.LIST>" +
  "<LEDGERENTRIES.LIST><LEDGERNAME>Local Buyer</LEDGERNAME><AMOUNT>-200.00</AMOUNT>" +
  "</LEDGERENTRIES.LIST></VOUCHER>";

describe("the fake copies Tally's traps", () => {
  test("a sale without ISDEEMEDPOSITIVE adds to stock, and a used number is uncertain", () => {
    expect(send(stockSale("<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>", "1")).created).toBe(1);
    expect(send(stockSale("", "1")).created).toBe(1);
    // Ten held, two sold, two wrongly added.
    const stock = fake.respond(
      "<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST><TYPE>Collection</TYPE></HEADER>" +
        "<BODY><DESC><STATICVARIABLES/><TDL><TDLMESSAGE><COLLECTION><TYPE>StockItem</TYPE>" +
        "</COLLECTION></TDLMESSAGE></TDL></DESC></BODY></ENVELOPE>",
    );
    expect(stock).toContain("<CLOSINGBALANCE> 10 Nos</CLOSINGBALANCE>");
    expect(fake.vouchers.map((v) => v.invoice?.uncertain)).toEqual([false, true]);
  });

  test("an invoice without stock needs its view named", () => {
    const result = send(
      '<VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>20250501</DATE><ISINVOICE>Yes</ISINVOICE>' +
        "<LEDGERENTRIES.LIST><LEDGERNAME>Local Buyer</LEDGERNAME><AMOUNT>-1.00</AMOUNT>" +
        "</LEDGERENTRIES.LIST><LEDGERENTRIES.LIST><LEDGERNAME>Sales</LEDGERNAME>" +
        "<AMOUNT>1.00</AMOUNT></LEDGERENTRIES.LIST></VOUCHER>",
    );
    expect(result.exceptions).toBe(1);
  });
});
