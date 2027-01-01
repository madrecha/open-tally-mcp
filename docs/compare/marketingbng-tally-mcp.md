# MarketingBNG/Tally-MCP

Links: [repo](https://github.com/MarketingBNG/Tally-MCP) · checked 1 January 2027

## Overview

A free MIT-licensed MCP server for Claude Desktop (and Claude Code) that reads TallyPrime on the
same machine, normalises its data, and — after preview and confirmation — creates and maintains
masters and vouchers. It includes audit-style tools (tie-out, materiality, voucher tests), four
method-only prompts, two resources, and an optional scheduled daily Excel export (one workbook per
company) meant to be dropped in a Google Drive folder. The project is unusually candid about its
limits and TallyPrime's quirks.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community project |
| Licence / price | MIT (`LICENSE`), free |
| Hosting / architecture | Local Node.js 20+ process beside TallyPrime; stdio MCP; no database (stateless). Optional Windows scheduled export writes `.xlsx` files to a local folder; if that folder is a Google Drive Desktop sync folder, the books are uploaded to Google Drive. |
| AI clients | Claude Desktop and Claude Code; "Claude does the reasoning." Other MCP clients not documented as tested. |
| Tools | README status text says "20 tools" (elsewhere "23 tools"). The current tool tables list 22 read/data tools plus 13 write/confirm/log tools (35 distinct `tally_*` names). The count in the README is internally inconsistent. Four prompts, two resources. |
| Writes | Preview-then-confirm: write tools check the live books and return a `confirmToken`; `tally_confirm_write` sends the change once, never retried, then reads books back. Writes can be blocked per tool (e.g. block `tally_confirm_write` to make writes impossible while keeping previews). No web approval screen or PIN. |
| Privacy | Local connector, no telemetry, no cloud API called from code. Clear privacy risk if the optional daily workbook folder is synced to Google Drive. |
| Best for | Accountants/auditors working in Claude Desktop/Code who value honest provenance, audit procedures and a preview-confirm write path, and who want an optional spreadsheet snapshot for offline/Drive use. |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ✅ | Masters (ledgers, groups, voucher types, stock items), vouchers/search, ledger/pair statements, statements (trial balance, balance sheet, P&L, cash flow, fund flow), inventory movements, closing stock, outstanding, GST summary/transactions, party matching, built-in report views. Provenance envelope on every reply. |
| Voucher write | ✅ | Any voucher type in accounting or item-invoice form, bill allocations, cost-centre splits, stock journals. GST/TDS tax computation not included: post tax ledgers as ordinary lines. |
| Master write | ✅ | Ledgers, groups, cost centres, units, stock groups, godowns, stock items, voucher types, budgets. |
| Delete/edit | ✅ | Alter/cancel/delete voucher and ledger/master tools, with re-check before sending; write log records how to undo. |
| Approval before posting | ✅ | Tool-level preview returns exact XML plus a confirmation token; `tally_confirm_write` must be called with it. Requires the user to approve in the chat/client. |
| Batch/approval workflow | ⚠️ | Preview/confirm tokens and write log, but no draft queue, batch approval UI, edit-before-approve screen, per-user roles or PIN; each write is confirmed individually by the model. |
| GST support | ⚠️ | Reads GST summary/transactions and sales/purchase registers; item invoices support GST tax ledgers as ordinary lines, but no GST calculation, GSTR-1/3B build, GSTR-2B reconciliation or validation. |
| TDS | ❌ | Explicitly not supported; no TDS computation/returns. |
| Inventory/stock | ✅ | Stock items/groups/godowns/units, inventory movements, closing stock by item/godown, stock journal creation, item invoices. |
| Bank reconciliation/statement import | ⚠️ | Lists bank instruments with cheque/UTR and reconciled status; does not produce a reconciliation statement, and the `reconciled: true` path was unproven on live data at last check. No bank statement file import; party bill matching is available. |
| Document/OCR capture | ❌ | None. |
| Audit/compliance checks | ⚠️ | Tie-out, materiality, duplicates, Benford, sampling, round numbers, cut-off, weekend/late-entry and related-party candidates for review; calls them candidates, not findings. No statutory GST/TDS compliance checks. |
| Exports | ✅ | Optional scheduled Excel workbook per company (one tab per part of the books, manifest tab) via `Run-Export.bat`; writes locally. Not an in-chat report export tool. |
| Offline/local cache | ⚠️ | Three tools read the exported workbook with Tally closed. The MCP process itself is stateless and has no database. |
| Multi-company | ⚠️ | Tally serves one loaded company at a time; tools accept `company` only to verify it is the loaded one; daily export writes one workbook per company. |
| Multi-user/roles | ❌ | Single-user local connector; no roles or auth. |
| Remote/phone/cloud access | ⚠️ | Connector is local only. Exported workbook can be put in Google Drive so Claude's Drive connector reads it remotely — a deliberate cloud data copy, not remote Tally access. |
| Skills/prompts | ✅ | Four MCP prompts (`audit_company`, `investigate_transactions`, `analyze_period`, `compare_periods`) with method/quirks but no thresholds; two resources (`tally://connection`, `tally://company`). |
| Local-model support | ❌ | Built around Claude Desktop/Code; README explicitly says Claude does the reasoning and cites ~12,000 tokens of tool definitions per conversation. No Ollama/LM Studio support stated. |
| Privacy/no vendor cloud | ✅ local; ⚠️ with Drive | Local-only connector, no vendor cloud, no telemetry. Daily workbook synced by Google Drive Desktop puts client books in Google Drive (no Google API used by the code itself). |
| Easy install for non-technical user | ❌ | Requires Node.js 20+, `npm install`/`npm run build`, editing MCP config JSON; Windows scheduled task setup for export. No one-click installer. |

## Strengths

- Genuinely careful read/write separation: read tools send only export requests and a test asserts
  they cannot reach import code; writes live in their own folders.
- Preview/confirm write flow with re-check before sending, single send with no retry, read-back
  verification and a local write log containing exact XML and undo guidance.
- Strong honesty about data-source limits and TallyPrime bugs: partial end-date handling, rounded
  closing-stock rates, bill ageing by age not overdue, documented TallyPrime create-overwrites,
  alter-creates-missing-voucher, double-post-on-retry hazards.
- Provenance envelope, tie-out, materiality and audit procedure tools are directly useful to
  auditors, without pretending candidates are findings.
- Self-contained: no cloud dependency, offline workbook option, good fixture hygiene (synthetic test
  data enforced).

## Limitations and risks

- **Privacy risk if Drive export is used.** The daily spreadsheet's purpose is a folder Google Drive
  syncs; once enabled, full company workbooks sit in Google Drive and are readable via Claude's
  Drive connector. The README warns clearly; users must decide deliberately. Retention/deletion is
  whatever Drive Desktop and the user do; stale cloud copies can persist if Drive is paused.
- **Tool count confusion.** README claims 20 tools in several places, 23 in another, and lists 35
  distinct names — documentation drift makes it hard to know the tested surface.
- **No approval UI or roles.** Confirmation is a token + model instruction; a misled model can call
  preview then confirm without a separate human-only channel. Blocking tools in Claude settings is
  the main control.
- **Unproven live paths.** Bank reconciliation `reconciled: true`, ageing against real bills,
  several report views, and multi-currency labels were unproven or limited at last check.
- **Claude-centric, large-model design.** Four prompts and ~12k tokens of tool definitions assume
  a capable cloud model; not aimed at local/small models.
- Installation is developer-grade (Node build, JSON config), not an accountant-friendly installer.

### Privacy and cloud

The connector itself is local and stateless: reads send only export requests, writes are isolated
and logged locally, no Google API is called and no vendor cloud receives data. The deliberate
privacy risk is the optional daily spreadsheet. Its whole point is a folder Google Drive Desktop
syncs, so client books (one workbook per company) are then stored in Google Drive and can be read
via Claude's Drive connector. A breach or mis-share of that Drive exposes the books; retention
and deletion are whatever Drive and the user do, and a paused/signed-out Drive can leave a stale
cloud copy that looks current. Drive sync is off by default, and with it unused the path stays
local. With a cloud AI app, answers still go to that provider; no local-model route is documented.

## Model focus and small/local-model fit

Explicitly Claude-first: "Claude does the reasoning", the server fetches/filters/normalises and
supplies methodology prompts, and there is no accounting judgement engine beyond deterministic
checks. The large tool list (~35 names) and provenance payloads consume context. This is a good
fit for large cloud models and auditors, not for small/local models; no local-model support is
advertised. Open Tally MCP's 12-tool, short-result, server-totalled design is deliberately more
local-model friendly.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** a real human approval workflow outside the model (web page,
  drafts, edit before approve, reject, PIN, per-company modes, before/after log), a Windows EXE with
  setup UI for non-technical accountants, no Google Drive/cloud copy unless the user chooses a cloud
  AI app, GST-aware voucher checks in planned Beta 2, and a much smaller tool set. Open Tally MCP
  also does not ask the model to hold/echo confirmation tokens.
- **Where this tool is ahead / what we can learn:** preview/confirm tokens with expiry and
  single-use semantics, exact Tally-quirk documentation, audit procedure tools (tie-out,
  materiality, sampling/Benford candidates), provenance envelopes on every answer, hidden-detail
  governance and strong fixture hygiene. The daily offline Excel workbook is a useful "answer
  without Tally open" idea, though Open Tally MCP deliberately avoids copying books to cloud drives.

## Sources

- Repository README and linked docs (`docs/known-limitations.md`, `docs/project-status.md`,
  `docs/performance.md`): <https://github.com/MarketingBNG/Tally-MCP> (checked 1 Jan 2027)
- LICENSE (MIT), tool tables and writing section in README
- GitHub repository metadata (TypeScript, MIT, last push 24 Dec 2026)
