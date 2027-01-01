# TallyPrime over XML: what was observed

Proved against a real TallyPrime in **Education mode**, on a disposable company, in January 2027. The app has since
worked with a licensed TallyPrime (owner's report), but the checks here have not been repeated one by one on it.
`packages/tally/scripts/real-check.ts` repeats the main checks; see `AGENTS.md` for the rules before running it.

## Do not send: these stopped Tally

| Request | What happened |
|---|---|
| Delete a ledger with nothing inside: `<LEDGER NAME="x" ACTION="Delete"></LEDGER>` | Tally raised an error and stopped. With a `<NAME.LIST><NAME>x</NAME></NAME.LIST>` child the delete works |
| Export one voucher as an object: `<TYPE>Object</TYPE><SUBTYPE>Voucher</SUBTYPE><ID TYPE="Name">ID: n</ID>` | Tally stopped answering until restarted |

A third, not refused by the transport: a request with a malformed filter formula, here an item name holding `"` put
into the formula without `tdlString` (`$Name = "OTM-TEST & <q> "x" Item"`). Tally opens a box, "Cannot understand. Bad
formula!", with an OK button, and answers **nothing** until someone presses it. Seen once; build every text in a
formula with `tdlString`.

The transport refuses the first two, and tests check that no operation produces them. Each was seen once; neither was repeated.

## Transport

- Send UTF-16LE with `Content-Type: text/xml;charset=utf-16`; replies come back the same way. Indian-language text
  survives.
- A request Tally cannot read gets `<RESPONSE>Unknown Request, cannot be processed</RESPONSE>`. Unescaped `<`, `>`
  or an unquoted attribute is enough.
- Replies contain control references such as `&#4;` (`&#4; Not Applicable`), so a strict XML parser fails.
- Raw line breaks in a text value are dropped. `&#13;&#10;` is kept.
- TDL has no escape inside a quoted string. Join quotes and line breaks with `$$StrByCharCode:34` and `:10`.
- TYPE `Collection` exports with `FETCH` and a `SYSTEM` formula filter are enough for every read.

## Dates and periods

- Education mode accepts only the **1st, 2nd and 31st**. Other dates in `SVFROMDATE` / `SVTODATE` are **silently
  ignored**, so a report may cover a period you did not ask for. The `OtmPeriod` request reads back
  `##SVFromDate`, `##SVToDate` and `$$LicenseInfo:IsEducationalMode`.
- `$$Date:"…"` comparisons in filters did not work. `$$PyrlYYYYMMDDFormat:$Date:"" >= "20250915"` does.
- The voucher collection is limited to the period. Always set it, and keep it short (see below).
- The company's `ENDINGAT` is the date of its newest entry.

## What a request costs: why Tally can freeze

Measured on one PC (16 logical processors, 14 GB of RAM, about 1 GB free) with the same voucher collection request,
changing one thing at a time, and sampling Tally's processor time, memory and free RAM. Figures are for that company
and PC; the ratios are what matters.

| Change | Effect |
|---|---|
| Period of 1, 3, 6, 12, 24 months | 0.1, 1, 1.6, 4, 11 s. Cost per entry rises as the period grows: slightly worse than linear |
| Reply size | About 7 KB per voucher with ledger lines, 3 KB with header fields only, 2 KB even for `MASTERID` alone. 24 months gave 75 MB |
| Header fields instead of ledger lines, 12 months | Under half the time and reply |
| TDL date filter instead of none, 12 months | About a quarter slower |
| **One month by filter, inside a period of all years** | **12 s against 0.1 s when the period itself is one month** |
| A `$Guid` that does not exist, 12 months / all years | 0.8 s / 7 s. A lookup by id over all years scans everything |
| Client gives up after 1 s of a 4 s request | Tally **keeps computing to the end**, using the same processor time |

Proven:
- `SVFROMDATE` / `SVTODATE` bound the work. A filter does not: Tally computes the fetched fields for everything in the
  period and then filters.
- Disconnecting does not cancel. The window stops responding during long requests, and later requests wait.
- Tally's memory grows with the largest reply (about 4 times its size at first) and is mostly kept afterwards, then
  reused.
- A read of all years with ledger lines is therefore minutes of work and hundreds of megabytes. That was the freeze:
  our request, not a fault in Tally.

Likely, not proven:
- Low RAM makes a large request worse through paging. It is not needed to explain the freeze: the same request took the
  same time at different amounts of free RAM.

### What fills the reply

The collection export writes many elements nobody asked for. A report of our own (`REPORT`, `FORM`, `PART`, `LINE`,
`FIELD` over the same collection, with ledger lines as an exploded part repeating over `AllLedgerEntries`) gave
**identical values for every field of every voucher**, over one month and over six:

| | Collection export | Own report |
|---|---|---|
| Reply size | 7 times larger | 1 |
| Time, one month | about the same | about the same |
| Time, six months | 1.4 times longer | 1 |

So searches and statements use the report, and one voucher is read with the full collection export. A `PART` needs
`REPEAT` and `SCROLLED`, or the reply is empty.

### How the package keeps requests small

- A long period is read in pieces of whole months: one month first, then sized from the last piece's time to take
  about 2 seconds, never more than 12 months, with a 200 ms gap between pieces. The time after the newest entry is one
  piece.
- Reading stops between pieces when enough has been found, the deadline passes or the caller aborts, and the result
  says which dates it covers.
- A lookup without a date asks only for `DATE`, newest months first, then reads that month in full. Over all the books
  an entry that does not exist took 9 to 16 seconds, with Tally responding between pieces.
- After a timeout nothing but a very small request is sent until Tally answers.
- Ledger balances, trial balance and bills over all the books answered in under 0.2 s, so they are not split: Tally
  keeps balances and does not add them up from vouchers.

## Identifiers

| Identifier | Use |
|---|---|
| `GUID` | Stable id of a voucher or ledger. Used as `tallyId` |
| `MasterID` | Stable number; the only reliable way found to address an entry made inside Tally |
| `AlterID` | Goes up on every change to that entry, so it detects "changed since read". Posting a voucher does not change its ledgers' AlterID |
| `REMOTEID` | Ours to choose on import. Kept, read back as `$RemoteGUID`, and survives later alters |

- `ACTION="Create"` with a `REMOTEID` that already exists **alters** that voucher and reports `ALTERED`. This makes a
  retry after a lost reply safe, provided the voucher is looked up first.
- For an entry without a remote id, the exported `REMOTEID` attribute is its GUID, but importing with it does **not**
  find the entry: a second voucher is created.

## Alter and delete

Address a voucher as
`<VOUCHER DATE="yyyymmdd" TAGNAME="Master ID" TAGVALUE="n" VCHTYPE="Journal" ACTION="Alter">`.

- `DATE` must be the entry's **present** date. With a wrong date or unknown number, **Alter creates a new voucher**
  (`CREATED` 1). Delete just answers "Voucher does not exist!". So read first, and treat `CREATED` as a failure and
  remove the extra entry.
- An alter replaces the ledger lines and their allocations. Anything not sent is lost, so entries holding stock,
  cost centres, GST detail, reconciliation dates and the like must not be altered this way.
- `EFFECTIVEDATE` does not follow `DATE`; send both.
- In Education mode an alter to a disallowed date reports `ALTERED`, changes the rest and keeps the old date. Always
  read back.
- A refused alter (unbalanced, unknown ledger) reports `ERRORS` and leaves the entry unchanged.

## Keeping what the package cannot express

A ledger line on a GST voucher carries override fields (`GSTOVRDN…`, `GSTSOURCETYPE` and the like) and
`RATEDETAILS.LIST`. Tried on test entries:

- Rebuilding the line from ledger, side and amount **drops all of them**. Tally does not fill them in again.
- Sending the line's own `<ALLLEDGERENTRIES.LIST>` back exactly as exported keeps every value, with nothing added,
  also when the narration or date of the voucher changes.

So an alter sends unchanged lines back as Tally wrote them (a line with bank or bill details only while the date
stays), reads the voucher again and checks the values are still there. A change to a line holding such details is
refused before anything is sent. GST values are never worked out here.

The same was tried for other details, on test entries altered up to three times:

| Detail | Result |
|---|---|
| GST rate details, VAT amount (`VATEXPAMOUNT`) | Kept |
| Payee in `PAYMENTFAVOURING` (free text), cheque crossing note, cash denominations | Kept |
| Transaction types `Cheque/DD`, `Inter Bank Transfer` without a mode, `e-Fund Transfer`, `Same Bank Transfer`, `ECS`, `ATM` | Kept |
| `BANKPARTYNAME` naming a ledger on the voucher | Kept. A line is rebuilt, or refused if it is locked, when that ledger leaves the voucher |
| `BANKPARTYNAME` naming a ledger that is not on the voucher | **Create fails** with an exception and no reason. Such entries stay refused |
| **Bank reconciliation date (`BANKERSDATE`)** | **Lost on every other alter**, although the same line was sent each time. Entries with one stay refused, even for a narration change |

Other transaction types, custom fields, cost centres and foreign currency were not tried and stay refused. Stock lines
are covered under "GST and stock items".

## Still to do

- Try all of the above on a licensed TallyPrime, and on entries made by hand in Tally's screens: every test entry
  here was made by import.
- Reconciliation dates: find out why alternate alters lose them. Until then keep refusing.
- A lookup without a date for an entry that does not exist takes 10 to 25 s over all the books. It is Tally's own
  scanning time across some 14 requests (up to 1.6 s each) plus the gaps between them; run-to-run differences are
  Tally's speed. Callers should pass the date.
- `apps/server` repeats the locked-line rule with a GST-only message. `matchLines` and `lockedMessage` from
  `@otm/tally`, and `lockedLines[].reasons`, replace it.

To continue: run `packages/tally/scripts/real-check.ts` (see `AGENTS.md`); it removes what it creates, and `--clean`
removes what an interrupted run left.

## Ledgers

- `ACTION="Create"` for an existing name (any capitals) **alters** it. `ACTION="Alter"` for a missing name **creates**
  it. Check existence first.
- Alter merges top-level fields: those not sent stay. A new `NAME.LIST` renames and keeps the MasterID; aliases are
  further names in that list, so send them again.
- **A list of dated records is replaced as a whole.** Sending one `LEDMAILINGDETAILS.LIST` with only a pincode removes
  every other dated record and the state of that one. Read all of them, change the one in force and send all back.
- Deleting a ledger with entries answers "Cannot be deleted!".
- Contact details are plain top-level tags, not a dated list: `LEDGERCONTACT`, `LEDGERPHONE`, `LEDGERMOBILE`,
  `LEDGERFAX`, `EMAIL`, `EMAILCC`, `WEBSITE`. One not sent is kept, one sent empty is cleared, and a `+91` prefix is
  neither added nor removed. `CONTACTDETAILS.LIST` is something else and stays empty.
- The mailing name is separate from the ledger name. It is changed only when the ledger had none, or when it was the
  old name and the ledger is renamed.
- Address, state, country, pincode (`LEDMAILINGDETAILS.LIST`), GSTIN and registration type (`LEDGSTREGDETAILS.LIST`),
  bill-wise, credit days and opening balance all read back as written.
- Old books can hold ledger names that differ only by surrounding spaces. Do not trim names read from Tally.

## Import replies and exceptions

`CREATED`, `ALTERED`, `DELETED`, `ERRORS`, `EXCEPTIONS`, `LASTVCHID`, and `LINEERROR` with the reason.

- `EXCEPTIONS` means Tally **kept the failed voucher or master** in its Import Exceptions list. It is outside the books
  and was not found in any collection.
- A voucher exception can be removed with `ACTION="Delete"` and its `REMOTEID`; a ledger exception with a ledger
  delete by name.
- Posting a valid voucher with the same `REMOTEID` turns the exception into a real voucher (`ALTERED` 1).

## Vouchers

- Journal, payment, receipt and contra were created, read back, altered and deleted.
- Bank allocations: `Cheque`, `Inter Bank Transfer` with `TRANSFERMODE` NEFT, RTGS or IMPS, `UPI`, `Card`, `Others`
  and `e-Fund Transfer` were all kept.
- Bill allocations: `New Ref` and `Agst Ref` with a due date in `BILLCREDITPERIOD` work, and show in the `Bill`
  collection. `Advance` works too and is a bill of its own. `On Account` is kept on the line but is not a bill.
- A voucher type set to manual numbering keeps the number sent; automatic types assign their own, and an alter keeps it.
- `ALLLEDGERENTRIES` covers invoice vouchers too, including the accounting side of stock lines.

## Reports

- Ledger `OpeningBalance` and `ClosingBalance` follow the period. Debit is negative.
- The reserved Profit & Loss ledger's closing balance includes the profit, so a trial balance must use its opening.
- Tally's built-in `Trial Balance`, `Balance Sheet`, `Profit and Loss`, `Bills Payable` and `Bills Receivable` can be
  exported with TYPE `Data`. Our group totals and bill totals agreed with them.
- `Bills Receivable` and `Bills Payable` file a bill by its sign, not by the party's group: an advance from a customer
  is listed under payable.
- The exported `Profit and Loss` has no line for the net profit or loss; it is the sum of its main lines (credit less
  debit), which matched the revenue ledgers of the trial balance. No "Gross Profit" line counted into that sum was
  seen, but only one company, without stock kept in the accounts, has been tried.
- `Stock Summary` exports as `DSPACCNAME` / `DSPSTKINFO` pairs with quantity, rate and value (negative is stock held).
  Its total equals the stock items' `CLOSINGVALUE`. In this company quantity and rate were empty.
- That company does not integrate accounts with inventory, and the closing stock in its Profit and Loss is a different
  figure from the Stock Summary. Do not present one as the other.

## GST and stock items

Observed on a company with GST and inventory on, accounts **not** integrated with inventory, no batches or extra
godowns, in Education mode. `packages/tally/scripts/gst-probe.ts` repeats the main points. Every voucher here was made
by import: how entries made on Tally's screens behave under these alters was not tried.

### Company and ledgers

- `Company` with FETCH gives `ISGSTON`, `ISINVENTORYON`, `ISINTEGRATED`, `ISBATCHWISEON`, `ISMULTIGODOWNON`,
  `ISBILLWISEON`, `STATENAME`.
- GST registrations are `TaxUnit` masters: the one with attribute `TAXTYPE="GST"` holds `GSTREGNUMBER`, `STATENAME`
  and dated `GSTREGISTRATIONDETAILS.LIST` (`FROMDATE`, `STATE`, `PLACEOFSUPPLY`, `REGISTRATIONTYPE`).
- A voucher type of one's own has an empty `RESERVEDNAME` and names its base in `PARENT`.
- A duty ledger has `TAXTYPE` `GST`, `GSTDUTYHEAD` (`CGST`, `SGST/UTGST`, `IGST`) and `RATEOFTAXCALCULATION`
  (may be `0`). Sales and purchase ledgers can hold dated `GSTDETAILS.LIST` (`TAXABILITY`, `STATEWISEDETAILS.LIST`
  with `RATEDETAILS.LIST` per duty head) and `HSNDETAILS.LIST` (`HSNCODE`). Tax amounts can be checked from these.

### Stock masters

- A unit named `OTM-TEST` or `OTM-TESTNos` is refused with "BAD UNIT NAME" (probably the hyphen); `OTMTESTNos` works.
- An item naming a missing unit or group fails with `EXCEPTIONS`; a delete by name with `NAME.LIST` removes those.
  An item with no unit and no group is accepted.
- `ACTION="Create"` on an existing name (any capitals) **alters** it. `ACTION="Alter"` on a missing name **creates**.
- Alter merges top-level fields. `GSTDETAILS.LIST` and `HSNDETAILS.LIST` are **replaced as a whole**.
- A new `NAME.LIST` renames, keeps the MasterID, and entries follow. Aliases not sent again are dropped.
- Sending only `OPENINGBALANCE` keeps the opening value and changes the rate to match.
- Opening stock reads back as `OPENINGBALANCE` ` 10 Nos`, `OPENINGRATE` `100.00/Nos`, `OPENINGVALUE` `-1000.00`.
  `CLOSINGBALANCE`, `CLOSINGRATE` and `CLOSINGVALUE` followed purchases, sales and both kinds of note. `MASTERID`
  must be fetched by name.
- An item, unit or stock group in use answers "Cannot be deleted!".
- Once, a test unit answered "Cannot be deleted!" although no item or voucher used it, through several tries and
  without a restart; it went after another probe run had used and removed it. Cause not found.

```xml
<STOCKITEM NAME="OTM-TEST Item" ACTION="Create">
  <NAME.LIST><NAME>OTM-TEST Item</NAME></NAME.LIST>
  <PARENT>OTM-TEST Group</PARENT><BASEUNITS>Nos</BASEUNITS>
  <GSTAPPLICABLE>&#4; Applicable</GSTAPPLICABLE><GSTTYPEOFSUPPLY>Goods</GSTTYPEOFSUPPLY>
  <GSTDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><TAXABILITY>Taxable</TAXABILITY>
    <SRCOFGSTDETAILS>Specify Details Here</SRCOFGSTDETAILS>
    <STATEWISEDETAILS.LIST><STATENAME>&#4; Any</STATENAME>
      <!-- also CGST and SGST/UTGST, each half the rate -->
      <RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD>
        <GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 18</GSTRATE></RATEDETAILS.LIST>
      <!-- needed, or invoices are GST-uncertain -->
      <RATEDETAILS.LIST><GSTRATEDUTYHEAD>Cess</GSTRATEDUTYHEAD>
        <GSTRATEVALUATIONTYPE>&#4; Not Applicable</GSTRATEVALUATIONTYPE></RATEDETAILS.LIST>
    </STATEWISEDETAILS.LIST></GSTDETAILS.LIST>
  <HSNDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><HSNCODE>847130</HSNCODE>
    <SRCOFHSNDETAILS>Specify Details Here</SRCOFHSNDETAILS></HSNDETAILS.LIST>
  <OPENINGBALANCE> 10 Nos</OPENINGBALANCE><OPENINGRATE>100.00/Nos</OPENINGRATE>
  <OPENINGVALUE>-1000.00</OPENINGVALUE>
</STOCKITEM>
```

A sales or purchase ledger takes the same `GSTAPPLICABLE`, `GSTTYPEOFSUPPLY`, `GSTDETAILS.LIST` and
`HSNDETAILS.LIST`. The item's unit needs a UQC: see below.

### Invoices: smallest accepted forms

Signs are as everywhere: a debit is negative with `ISDEEMEDPOSITIVE` `Yes`. Ledger lines go in
`LEDGERENTRIES.LIST`; `ALLLEDGERENTRIES.LIST` is refused for an invoice. A stock line holds its sales or purchase
ledger in `ACCOUNTINGALLOCATIONS.LIST`, which is required; Tally adds `BATCHALLOCATIONS.LIST` (`Main Location`,
`Primary Batch`) itself. With stock lines `ISINVOICE` is enough. **Without them `PERSISTEDVIEW` (or
`OBJVIEW="Invoice Voucher View"`) is also needed**, or the import fails with no reason.

Sales with stock, in the state (`SGST` like `CGST`; out of state one `IGST` line instead):

```xml
<VOUCHER REMOTEID="otm-example-0001" VCHTYPE="Sales" ACTION="Create">
  <DATE>20251201</DATE><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
  <PARTYLEDGERNAME>Asha Traders</PARTYLEDGERNAME><ISINVOICE>Yes</ISINVOICE>
  <ALLINVENTORYENTRIES.LIST>
    <STOCKITEMNAME>Widget</STOCKITEMNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
    <RATE>100.00/Nos</RATE><AMOUNT>200.00</AMOUNT>
    <ACTUALQTY> 2 Nos</ACTUALQTY><BILLEDQTY> 2 Nos</BILLEDQTY>
    <ACCOUNTINGALLOCATIONS.LIST><LEDGERNAME>Sales</LEDGERNAME>
      <ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>200.00</AMOUNT></ACCOUNTINGALLOCATIONS.LIST>
  </ALLINVENTORYENTRIES.LIST>
  <LEDGERENTRIES.LIST><LEDGERNAME>Asha Traders</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
    <ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>-236.00</AMOUNT>
    <BILLALLOCATIONS.LIST><NAME>S-1</NAME><BILLTYPE>New Ref</BILLTYPE><AMOUNT>-236.00</AMOUNT></BILLALLOCATIONS.LIST>
  </LEDGERENTRIES.LIST>
  <LEDGERENTRIES.LIST><LEDGERNAME>CGST</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
    <AMOUNT>18.00</AMOUNT></LEDGERENTRIES.LIST>
  <LEDGERENTRIES.LIST><LEDGERNAME>SGST</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
    <AMOUNT>18.00</AMOUNT></LEDGERENTRIES.LIST>
</VOUCHER>
```

Sales without stock (services), out of state:

```xml
<VOUCHER REMOTEID="otm-example-0002" VCHTYPE="Sales" ACTION="Create">
  <DATE>20251201</DATE><VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
  <PARTYLEDGERNAME>Asha Traders</PARTYLEDGERNAME><ISINVOICE>Yes</ISINVOICE>
  <PERSISTEDVIEW>Invoice Voucher View</PERSISTEDVIEW>
  <LEDGERENTRIES.LIST><LEDGERNAME>Asha Traders</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>
    <ISPARTYLEDGER>Yes</ISPARTYLEDGER><AMOUNT>-118.00</AMOUNT></LEDGERENTRIES.LIST>
  <LEDGERENTRIES.LIST><LEDGERNAME>Consulting Income</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
    <AMOUNT>100.00</AMOUNT></LEDGERENTRIES.LIST>
  <LEDGERENTRIES.LIST><LEDGERNAME>IGST</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>
    <AMOUNT>18.00</AMOUNT></LEDGERENTRIES.LIST>
</VOUCHER>
```

The other kinds have the same shape, with and without stock lines. What changes:

| Kind | Goods, income or expense, and tax | Party | Extra header tried |
|---|---|---|---|
| Sales | credit (`No`, positive) | debit | |
| Purchase | debit (`Yes`, negative) | credit | `REFERENCE`, `REFERENCEDATE`: supplier's invoice number and date |
| Credit Note | debit | credit | `REFERENCE`, `REFERENCEDATE`: original invoice |
| Debit Note | credit | debit | `REFERENCE`, `REFERENCEDATE`: original invoice |

Purchase with stock: `VCHTYPE`/`VOUCHERTYPENAME` `Purchase`, the stock line and its allocation `Yes` with
`<AMOUNT>-200.00</AMOUNT>`, tax lines `Yes` and negative, the supplier `No` and `236.00`. A credit note is the same
with `Credit Note`, the sales ledger and the customer; a debit note is the sales example with `Debit Note`, the
purchase ledger and the supplier. Without stock, drop the stock line, add the ledger as a ledger line and add
`PERSISTEDVIEW`.

- A round-off is an ordinary ledger line, on whichever side makes the voucher balance.
- A discount is `<DISCOUNT> 10</DISCOUNT>` on the stock line, with the amount already reduced.
- Header fields kept and read back: `STATENAME`, `COUNTRYOFRESIDENCE`, `GSTREGISTRATIONTYPE`, `PARTYGSTIN`,
  `PLACEOFSUPPLY`, `NARRATION`, `GSTNATUREOFRETURN`, buyer and consignee names and address, dispatch and order details.
- Tally fills in its own GSTIN and registration, and on stock lines the taxability, HSN and `RATEDETAILS.LIST` from
  the item. It gave a number to a voucher sent without one, although the type numbers manually.
- The link from a note to its invoice that Tally acts on is the bill: `BILLTYPE` `Agst Ref` with the invoice's bill
  name reduced its outstanding. Notes made on Tally's screens in these books had no reference or bill at all.

### What Tally accepts without a word: check before sending, and read back

| Sent | Result |
|---|---|
| Stock line without `ISDEEMEDPOSITIVE` | **A sale adds to stock.** Closing stock follows this flag, not the amount's sign |
| A unit that does not exist in the quantity | **Quantity silently dropped**; the amount stays |
| No quantity, or no rate | Accepted |
| Quantity x rate different from amount | Accepted as sent. Rate is kept to 2 decimals |
| Wrong tax amounts | Accepted, but the entry is marked GST-uncertain (tried on a sale) |
| IGST for a sale in the state | Accepted |
| A voucher number already used | Accepted |
| More stock sold than held | Accepted; closing stock goes negative |
| Same `REMOTEID` as a **deleted** voucher | Creates it, but reports `ALTERED` 1, `CREATED` 0 |

Refused with `EXCEPTIONS` (often with no reason): unbalanced entry, unknown item ("does not exist!"), stock line
without a ledger, `ALLLEDGERENTRIES.LIST` on an invoice.

### GST-uncertain: what causes it and what clears it

Tally stores `VCHGSTSTATUSISUNCERTAIN` and `VCHGSTSTATUSISINCLUDED` with the voucher when it is imported. With the
masters below, all four kinds, with and without stock, in-state and inter-state, read `No` and `Yes`. The voucher XML
needs nothing extra.

| Cause | Fix | Checked |
|---|---|---|
| The master giving the line its rate has no Cess row with a valuation type. GSTR-1: "Cess Valuation Type is invalid or not specified" | A `Cess` row with `GSTRATEVALUATIONTYPE` `&#4; Not Applicable` in its `GSTDETAILS.LIST` | `Based on Value` also works; the words `Not Applicable` without `&#4;` do not. No State Cess row is needed. Rows sent only on the voucher line have no effect |
| Stock line in a unit with no UQC (reporting unit) | `REPORTINGUQCDETAILS.LIST` on the unit | Seen over XML; the reason was not read on screen |
| A voucher number used twice. GSTR-1: "Duplicate Voucher No./Document No." | A number not used before | GSTR-1 lists both, but over XML only the later one reads uncertain |
| A voucher number of more than 16 characters (GST's limit for an invoice number) on a sale or credit note | A shorter number | Purchases and debit notes with such a number read certain |
| No voucher number at all on a sale or credit note, where the voucher type is numbered by hand | A number; or automatic numbering | Purchases and debit notes without one read certain |
| Tax that does not match the taxable value | The right amounts | A sale, and a purchase or debit note altered without its tax |

- **Which master:** stock lines take their GST from the sales or purchase ledger if it has GST details of its own,
  and otherwise from the item (`GSTSOURCETYPE` on the line says which). A ledger line takes it from its ledger.
- `&#4;` is part of the value. Write it as a fixed piece of XML: `escapeXml` would turn it into text. Read back, our
  parser shows `Not Applicable`.
- **Correcting a master does not change invoices already imported.** Neither does an alter of the header, or sending
  the lines back as exported. Sending the lines **without** their GST details (`RATEDETAILS.LIST` and the
  `GSTOVRDN…`, `GSTSOURCETYPE`, `HSN…` fields) made Tally fill them again and cleared the flag. That also drops any
  override someone made on a line.
- To warn before posting, read the master that will be used: in `GSTDETAILS.LIST` in force on the date, the `Cess`
  row of `STATEWISEDETAILS.LIST` needs a `GSTRATEVALUATIONTYPE`; for stock, the unit needs a `REPORTINGUQCNAME` in
  `REPORTINGUQCDETAILS.LIST`. After posting, read the two flags.

A unit with its UQC (`Nos` is an example; the test unit is `OTMTESTNos`):

```xml
<UNIT NAME="Nos" ACTION="Create"><NAME>Nos</NAME><ISSIMPLEUNIT>Yes</ISSIMPLEUNIT>
  <DECIMALPLACES>2</DECIMALPLACES>
  <REPORTINGUQCDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM>
    <REPORTINGUQCNAME>NOS-NUMBERS</REPORTINGUQCNAME></REPORTINGUQCDETAILS.LIST>
</UNIT>
```

### Read back

- `AllLedgerEntries` (and so the report search and statements) includes the sales or purchase ledger of stock lines,
  summed into one line per ledger.
- A voucher export with `*` holds both `LEDGERENTRIES.LIST` and, when fetched, `ALLLEDGERENTRIES.LIST`, plus
  `ALLINVENTORYENTRIES.LIST`. `voucherDetail` reads the ledger lines and bills correctly.

### Through the client

`packages/tally/scripts/real-invoices.ts` repeats these: stock items, all four kinds with and without stock lines,
in and out of the state, created, altered and deleted.

- `Exempt`, `Nil Rated` and `Non-GST` are accepted as `TAXABILITY` and read back.
- A new `GSTDETAILS.LIST` dated later, sent together with the older one as exported, leaves both in force from their
  own dates.
- On an alter, a party field sent **empty** (`STATENAME`, `PARTYGSTIN`, `GSTREGISTRATIONTYPE`, `PLACEOFSUPPLY`) is
  cleared, and so is an empty `REFERENCEDATE`. One not sent is kept.
- Changing the party with `PARTYLEDGERNAME`, the party fields and the ledger lines works on an invoice made by import,
  which holds no buyer address.
- A changed stock line or ledger line rebuilt without GST details is filled in again by Tally.
- Stock lines hold `GSTRATEINFERAPPLICABILITY` and `GSTHSNINFERAPPLICABILITY` elements that are **empty** in places.
  Only a value other than `As per Masters/Company` means somebody typed the GST details.

### The whole app

`apps/server/scripts/real-app.ts` drives the app through MCP and the page's API: stock items, the sixteen kinds of
invoice, changes, refusals, an edit made in Tally in between, and hidden details.

- A voucher type numbered by hand gives a voucher sent without a number none. The app warns for sales and credit
  notes, which Tally then marks uncertain.
- A bill-wise party's invoice sent without a bill allocation is recorded On Account. The app therefore
  adds a new bill, named after the invoice number, to a new sale or purchase.
- `New Ref` with a name the party already has is saved as `Agst Ref`, adding to the old bill. `Agst Ref` with a name it
  does not have is saved as `New Ref`. Another party's bill of the same name does not matter. A bill
  paid in full is joined too, but the `Bill` collection no longer lists it, so the app can warn only of open ones.
- In Education mode a `REFERENCEDATE` other than the 1st, 2nd or 31st is dropped without an error.
- The debits of a sale with a round-off taking something off add up to more than the customer owes (342.19 for an
  invoice of 342.00), so an invoice's total is taken from the party's line.
- The slow reads are the searches of the year's vouchers (the same number used before) and the full ledger list. In a
  company that answers a ledger list in 0.07s, an invoice with stock and its own number takes about 3s to draft and 3.5s to approve.
  Approving makes the checks once more, then looks only for reasons to refuse, posts and reads back.

### Alter and delete

- Alter **merges** header fields: those not sent stay. An alter with only a header field (or only a new `DATE` and
  `EFFECTIVEDATE`) kept every stock and ledger line.
- Sending `ALLINVENTORYENTRIES.LIST` replaces the stock lines. Rebuilt from item, quantity, rate, discount and amount,
  a line lost its description (`BASICUSERDESCRIPTION.LIST`) and its batch's order number. Billed quantity differing
  from actual is another thing to carry.
- Sending `LEDGERENTRIES.LIST` and `ALLINVENTORYENTRIES.LIST` back exactly as exported (without
  `ALLLEDGERENTRIES.LIST`) kept everything over three alters, for all four kinds with and without stock.
- Delete by Master ID works as for other vouchers.

### Probably different where accounts are integrated with inventory (not tried)

Stock value then reaches the profit and loss and balance sheet, so stock lines change reports beyond the ledger lines,
and the ledger in `ACCOUNTINGALLOCATIONS.LIST` may have to have "inventory values are affected" set.

## Still open

- Licensed TallyPrime: ordinary dates, and whether anything above differs.
- Stock behaviour where accounts are integrated with inventory.
- A company with no company open, several companies open, or a security password.
- Other releases of TallyPrime.
