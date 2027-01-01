# GST invoices

Use `save_voucher` with one of these types. Give the tax as amounts: the app never works it out.

| type          | What it is                            | `ledger`            | `reference`               |
| ------------- | ------------------------------------- | ------------------- | ------------------------- |
| `sales`       | Goods or services sold                | sales or income     | optional                  |
| `purchase`    | Bought from a supplier                | purchase or expense | supplier's invoice number |
| `credit_note` | Customer returns, or we reduce a sale | sales               | original invoice number   |
| `debit_note`  | We return to a supplier               | purchase            | original invoice number   |

Put that invoice's date in `reference_date`. For a note against an invoice, give `bill` with
its bill name.

A sale or purchase for a party kept bill by bill gets a new bill named after `voucher_number`, or on
a purchase `reference`. Give `bill` for another name, or `bill_type: "on_account"` for no bill.

## Steps

1. `find_master` for the party, each item (`kind: "stock_item"`), the sales or purchase ledger
   and the tax ledgers. Never invent one.
   If the user does not name the sales or purchase ledger, look in the groups `Sales Accounts`
   or `Purchase Accounts`, and ask if several fit.
2. Find the GST rate in the ledger's details. If the ledger has none, use the item's. The
   ledger's GST details win over the item's.
3. Item `amount` = quantity x rate, less `discount_percent`. This is before tax.
4. Place of supply is usually the customer's state on a sale, and our state on a purchase.
   - Supplier's state and place of supply are the same: **CGST and SGST**, each half the rate.
   - They differ: **IGST** at the full rate.
5. Tax = taxable value x rate, per rate, added up. Round to paise.
6. If the total is rounded to whole rupees, add the round-off ledger to `taxes`. Give `side`
   (`debit` or `credit`) only if it goes the other way from the tax.
7. The app works out the party total. Give `total` only to check it against the user's figure.

No GST is charged by an unregistered or composition seller: give no `taxes`.

## Examples

Sale within the state, 18%:

```json
{
  "type": "sales",
  "date": "1 Apr 2026",
  "party": "Asha Stores",
  "ledger": "Sales",
  "items": [{ "item": "Widget", "quantity": 2, "rate": 100, "amount": 200 }],
  "taxes": [
    { "ledger": "CGST", "amount": 18 },
    { "ledger": "SGST", "amount": 18 }
  ]
}
```

Purchase of a service from another state (no stock: give `amount` before tax):

```json
{
  "type": "purchase",
  "date": "1 Apr 2026",
  "party": "Delhi Consultants",
  "ledger": "Consulting Fees",
  "amount": 1000,
  "reference": "DC-7",
  "reference_date": "28 Mar 2026",
  "taxes": [{ "ledger": "IGST", "amount": 180 }]
}
```

## Changing an invoice

Send `id` and only what changes. `items` replaces all items and `taxes` all tax lines, so when
an amount changes send `taxes` again. Without stock, send `ledger`, `amount` and `taxes`.

## Stock items

Add or change one with `save_master`. The unit must already exist. Create one only when asked.

```json
{
  "action": "create",
  "kind": "stock_item",
  "name": "Widget",
  "unit": "Nos",
  "hsn": "8471",
  "gst_rate": 18
}
```

## Warnings

A warning does not stop the entry. Tell the user each one before they approve.

- GST differs from the rates in Tally, or IGST and CGST/SGST look the wrong way round: check
  the rate and states, and correct the tax unless the user says it is right.
- Could not be checked: a rate or state is missing in Tally.
- Cess valuation type or UQC missing: Tally will mark the invoice GST-uncertain, which leaves it
  out of returns. The user should set it in Tally first; correcting it later does not clear the
  entry.
- No invoice number: Tally does not number this type in this company. Ask the user for the next
  number, save again with `voucher_number`, and ask them to reject the first draft.
- Amount will be On Account: no number is known to name the bill after. On a purchase ask for the
  supplier's invoice number; on a sale give `bill` only if the user wants one.
- The party already has a bill of that name: the invoice may be entered already. Look with
  `search_vouchers` and tell the user.
- Voucher number already used: use another, or leave `voucher_number` out.
- Voucher number over 16 characters on a sale or credit note: GST allows 16. Use a shorter one.

Not possible here: e-invoice, e-way bill, reverse charge, export, SEZ, compound units, batches,
godowns. Say so.
