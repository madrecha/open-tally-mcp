# Changes and drafts

The mode is shown by `tally_status`.

- **Read Only**: nothing can be changed.
- **Write after Approval**: a change is saved as a draft. It is **not in Tally** until the user
  approves it on the web page. Give the user the link.
- **Direct Write**: a change is posted at once. Check the details with the user first.

Changing an entry:

1. Find it with `search_vouchers` and copy its `id`.
2. Call `save_voucher` with the `id` and only the fields to change, for example
   `{"id": "2026-04-01:0000a1b2", "amount": 1600}`.
3. To change an entry with more than two lines, send all the `lines` as they should be.

- Delete with `delete_entry`, only when the user clearly asks.
- Check a draft with `get_draft`.
- Never send the same change twice. If the result is UNKNOWN, search first and tell the user.
- Never send back a value shown as `[hidden]`. Leave that field out.
- Invoices: see GST invoices. Stock items are changed with `save_master` and
  `"kind": "stock_item"`.
