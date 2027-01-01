# Reading reports

| Question                             | Tool                                |
| ------------------------------------ | ----------------------------------- |
| Profit or loss, income, expenses     | `get_report` with `profit_and_loss` |
| What we own and owe                  | `get_report` with `balance_sheet`   |
| All ledger balances                  | `get_report` with `trial_balance`   |
| Closing stock and its value          | `get_report` with `stock_summary`   |
| One ledger's balance or transactions | `get_ledger_statement`              |
| Who owes us, whom we owe             | `get_outstanding`                   |
| Find entries                         | `search_vouchers`                   |

- Periods: `this FY`, `last FY`, `this month`, `last month`, `this quarter`, `last quarter`,
  `April 2026`, `FY 2025-26`, `1 Apr 2026 to 30 Jun 2026`.
- Without a period you get this financial year. The result says which dates were used.
- If only a balance is asked ("cash as on 31 March"), give `summary_only: true` to
  `get_ledger_statement`. Leave it out when transactions or period totals are wanted.
- For "how much did we pay for X", call `search_vouchers` with `ledger`. It gives the totals.
- For recent entries ("the last 5 payments"), call `search_vouchers` with `order: "newest"`. It
  searches this financial year unless you give a period.
- On the balance sheet and profit and loss, indented lines are parts of the line above.
- The stock summary can differ from the closing stock in the profit and loss. Never present one
  as the other.
- If Tally is busy or a result is partial, do not repeat the call at once. Ask for a shorter
  period.
- If nothing is found, check the period before saying there is nothing.
