# Finding ledgers

- `find_master` with part of the name: `{"query": "hdfc"}`.
- All customers: `{"group": "Sundry Debtors"}`. All suppliers: `{"group": "Sundry Creditors"}`.
- Banks: `{"group": "Bank Accounts"}`. Expenses: `{"group": "Indirect Expenses"}`.
- An exact name also shows the ledger's details.
- Copy the name exactly as shown, without the quotes.
- If two or more ledgers could be meant, ask the user which one.
- Create a ledger (`save_master`) only when the user wants a new one and none fits.
- Stock items: `{"query": "widget", "kind": "stock_item"}`. An exact name shows its unit, HSN
  and GST rate.
