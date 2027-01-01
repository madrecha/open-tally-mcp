# Choosing a voucher

| What happened         | type      | debit                     | credit             |
| --------------------- | --------- | ------------------------- | ------------------ |
| Money paid out        | `payment` | expense or supplier       | cash or bank       |
| Money received        | `receipt` | cash or bank              | customer or income |
| Cash put in bank      | `contra`  | bank                      | cash               |
| Cash taken from bank  | `contra`  | cash                      | bank               |
| No cash or bank moves | `journal` | what is received or spent | who is owed        |

Sales and purchases that carry GST or stock items are not journals. Use `sales`, `purchase`,
`credit_note` (customer returns) or `debit_note` (return to a supplier): see GST invoices.

Example, rent paid in cash:

```json
{
  "type": "payment",
  "date": "1 Apr 2026",
  "debit_ledger": "Rent",
  "credit_ledger": "Cash",
  "amount": 1500,
  "narration": "April rent"
}
```

More than two ledgers: use `lines`. Debits must equal credits.

```json
{
  "type": "journal",
  "date": "31 Mar 2026",
  "lines": [
    { "ledger": "Rent", "debit": 1000 },
    { "ledger": "Electricity", "debit": 500 },
    { "ledger": "Outstanding Expenses", "credit": 1500 }
  ]
}
```

- Settling a bill: add `"bill": "INV-12", "bill_type": "against"`. A new bill: `"bill_type": "new"`.
- Through a bank: `payment_method` (cheque, neft, rtgs, imps, upi, card) and `instrument_number`.
