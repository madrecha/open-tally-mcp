# TallyPrime over XML: what was observed

Proved against a real TallyPrime in **Education mode**, on a disposable company, in January 2027. The app has since
worked with a licensed TallyPrime (owner's report), but the checks here have not been repeated one by one on it.
`packages/tally/scripts/real-check.ts` repeats the main checks; see `AGENTS.md` for the rules before running it.

## Do not send: these stopped Tally

| Request | What happened |
|---|---|
| Delete a ledger with nothing inside: `<LEDGER NAME="x" ACTION="Delete"></LEDGER>` | Tally raised an error and stopped. With a `<NAME.LIST><NAME>x</NAME></NAME.LIST>` child the delete works |
| Export one voucher as an object: `<TYPE>Object</TYPE><SUBTYPE>Voucher</SUBTYPE><ID TYPE="Name">ID: n</ID>` | Tally stopped answering until restarted |

A third, not refused by the transport: a collection export whose filter formula was malformed (an item name holding
`"` put into `$Name = "..."` without `tdlString`) got no reply, and Tally answered nothing afterwards. The window
still counted as responding and used no processor, as with a message box waiting (not confirmed). Seen once.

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

Other transaction types, custom fields, cost centres, stock lines and foreign currency were not tried and stay refused.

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

## GST and stock items (first round, unfinished)

Observed on a company with GST and inventory on, accounts **not** integrated with inventory. The probe stopped
before test vouchers were written, so nothing here covers writing an invoice.

- `Company` with FETCH gives `ISGSTON`, `ISINVENTORYON`, `ISINTEGRATED`, `ISBATCHWISEON`, `ISMULTIGODOWNON`,
  `ISBILLWISEON`, `STATENAME`.
- GST registrations are `TaxUnit` masters: the one with attribute `TAXTYPE="GST"` holds `GSTREGNUMBER`, `STATENAME`
  and dated `GSTREGISTRATIONDETAILS.LIST` (`FROMDATE`, `STATE`, `PLACEOFSUPPLY`, `REGISTRATIONTYPE`).
- A voucher type of one's own has an empty `RESERVEDNAME` and names its base in `PARENT`.
- A duty ledger has `TAXTYPE` `GST`, `GSTDUTYHEAD` (`CGST`, `SGST/UTGST`, `IGST`) and `RATEOFTAXCALCULATION`
  (may be `0`). Sales and purchase ledgers hold dated `GSTDETAILS.LIST` (`TAXABILITY`, `STATEWISEDETAILS.LIST` with
  `RATEDETAILS.LIST` per duty head) and dated `HSNDETAILS.LIST` (`HSNCODE`).
- Invoices already in those books have no stock lines. They have `ISINVOICE` `Yes`, `PERSISTEDVIEW`
  `Invoice Voucher View`, `LEDGERENTRIES.LIST` (with `RATEDETAILS.LIST` on the sales line), party GSTIN,
  `PLACEOFSUPPLY`, and `VCHGSTSTATUSISUNCERTAIN` and related flags that can be read.

Stock masters, tried on test items:

- A unit named `OTM-TEST` or `OTM-TESTNos` is refused with "BAD UNIT NAME". An item naming a missing unit or group
  fails with `EXCEPTIONS`; a delete by name with `NAME.LIST` removed those.
- An item can be created with no unit and no group.
- `ACTION="Create"` on an existing name (any capitals) **alters** it. `ACTION="Alter"` on a missing name **creates**.
- Alter merges top-level fields. `GSTDETAILS.LIST` and `HSNDETAILS.LIST` are **replaced as a whole**.
- A new `NAME.LIST` renames and keeps the MasterID; aliases not sent again are dropped.
- Sending only `OPENINGBALANCE` keeps the opening value and changes the rate to match.
- Opening stock reads back as `OPENINGBALANCE` ` 10 Mth`, `OPENINGRATE` `100.00/Mth`, `OPENINGVALUE` `-1000.00`,
  with a `BATCHALLOCATIONS.LIST` (`Main Location`, `Primary Batch`) added by Tally. `MASTERID` must be fetched by name.

The smallest item with GST details used here (synthetic):

```xml
<STOCKITEM NAME="OTM-TEST Item" ACTION="Create">
  <NAME.LIST><NAME>OTM-TEST Item</NAME></NAME.LIST>
  <PARENT>OTM-TEST Group</PARENT><BASEUNITS>Nos</BASEUNITS>
  <GSTAPPLICABLE>&#4; Applicable</GSTAPPLICABLE><GSTTYPEOFSUPPLY>Goods</GSTTYPEOFSUPPLY>
  <GSTDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><TAXABILITY>Taxable</TAXABILITY>
    <SRCOFGSTDETAILS>Specify Details Here</SRCOFGSTDETAILS>
    <STATEWISEDETAILS.LIST><STATENAME>&#4; Any</STATENAME>
      <RATEDETAILS.LIST><GSTRATEDUTYHEAD>IGST</GSTRATEDUTYHEAD>
        <GSTRATEVALUATIONTYPE>Based on Value</GSTRATEVALUATIONTYPE><GSTRATE> 18</GSTRATE></RATEDETAILS.LIST>
    </STATEWISEDETAILS.LIST></GSTDETAILS.LIST>
  <HSNDETAILS.LIST><APPLICABLEFROM>20250401</APPLICABLEFROM><HSNCODE>847130</HSNCODE>
    <SRCOFHSNDETAILS>Specify Details Here</SRCOFHSNDETAILS></HSNDETAILS.LIST>
</STOCKITEM>
```

(The test items also sent `CGST` and `SGST/UTGST` rate rows of half the rate each.)

## Still open

- Licensed TallyPrime: ordinary dates, and whether anything above differs.
- A company with no company open, several companies open, or a security password.
- Other releases of TallyPrime.
