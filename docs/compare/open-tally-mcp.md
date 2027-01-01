# Open Tally MCP (our project)

Links: [GitHub](https://github.com/madrecha/open-tally-mcp) · [design](../DESIGN.md) · [progress](../PROGRESS.md) · checked 1 January 2027

## Overview

Open Tally MCP lets AI apps read TallyPrime and prepare entries for an accountant to check before
they go into Tally. It runs on the Windows PC where TallyPrime runs, as one EXE with four roles:
the background process, a thin `mcp` stdio bridge, a tray icon, and a PIN-reset helper. A local web
page handles setup, approvals, companies, log and settings. It talks to TallyPrime only through
Tally's built-in XML/HTTP gateway.

It is AGPL-3.0 software from Madrecha Solutions Private Limited and is not affiliated with Tally
Solutions.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open source (AGPL-3.0), local Windows app |
| Price | Free |
| Hosting / architecture | Local; one EXE; background process + `mcp` stdio bridge + local web page; SQLite |
| AI clients | Any MCP app through the `mcp` bridge; Connect buttons for Claude Desktop, Claude Code, OpenCode and Pi; copy-paste steps for other apps. Works with local models through an MCP client. |
| Tools | 12 deliberately chosen tools: status, find master, report, ledger statement, outstanding, search vouchers, get voucher, save voucher, save master, delete entry, get draft, suggest company note |
| Writes | Drafts by default (Write after Approval); Direct Write is opt-in; Read Only hides write tools |
| Privacy | No vendor cloud, no relay, no telemetry. Binds to `127.0.0.1`; contacts only Tally and GitHub for updates. An option hides PAN, GSTIN, bank, phone, e-mail and address details from AI apps. |
| Best for | Accountants and CAs who want AI help without giving up control of the books or sending data to a vendor cloud |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial, limited, or not yet available

| Capability | Support | Notes |
|---|---|---|
| Read trial balance, P&L, balance sheet | ✅ | `get_report`, totals calculated by the server |
| Read stock summary | ✅ | `get_report` with `stock_summary` |
| Ledger statement and ledger balance | ✅ | `get_ledger_statement`; balance-only mode added in 0.2.0 |
| Receivables/payables with ageing | ✅ | `get_outstanding` |
| Search vouchers and open one voucher | ✅ | `search_vouchers`, `get_voucher`; newest-first search in 0.2.0 |
| Create/edit journal, payment, receipt, contra | ✅ | `save_voucher`; plain debit/credit |
| Create/edit/delete ledgers | ✅ | `save_master`, `delete_entry`; contact details and opening balance fields |
| GST sales and purchase vouchers | ❌ | Planned for Beta 2 |
| Stock item create/edit and inventory lines | ❌ | Planned for Beta 2; stock items currently refused in `save_master` |
| Credit/debit notes | ❌ | Not yet; standard voucher types only today |
| Draft before posting | ✅ | Default Write after Approval mode; draft number and link returned to AI |
| Human approval web page | ✅ | Approve, edit then approve, reject; before/after view; batch selection |
| Re-check before posting | ✅ | Stops if the entry changed in Tally after the draft |
| Read back after writing | ✅ | Compares saved entry with what was intended; flags differences |
| Duplicate warning | ✅ | New duplicates wait even in Direct Write; side-by-side compare in 0.2.0 |
| Log with before/after | ✅ | Every add, edit and delete; approver and AI app recorded; rejected entries listed |
| Approval PIN | ✅ | Optional 4–8 digit PIN; lockout after wrong tries; Windows-verified reset |
| Approval by AI | ❌ | No MCP tool can approve a draft |
| GST return views / GSTR-2B reconciliation | ❌ | Not yet |
| TDS checks / reports | ❌ | Not yet |
| Bank reconciliation / bank statement import | ❌ | Not yet |
| Document/invoice OCR capture | ❌ | The connected AI app can read documents; server has no OCR |
| Audit/compliance checks | ❌ | Not yet |
| Excel/CSV export of reports | ❌ | Text results only today |
| Offline cache / works with Tally closed | ❌ | Reads live Tally; long periods are read in short pieces |
| Multi-company | ✅ | Open companies listed; per-company modes and notes |
| Skills / prompts | ✅ | Topic files in `skills/open-tally/`; MCP prompts; SEP-2640 skills planned for Beta 2 |
| Company notes | ✅ | Accepted notes guide AI; AI-suggested note needs user acceptance |
| Local/small-model design | ✅ | Few tools, short results, server-side totals, fuzzy master search, clear fixes |
| Local model support | ✅ | Via an MCP client that runs a local model; no cloud dependency in the server |
| No vendor cloud / no telemetry | ✅ | Local-only server; updates check only GitHub |
| Easy install for non-technical user | ✅ | Per-user Windows installer, starts at login, tray icon, setup web page; Beta 1 installer is unsigned |
| Multi-user / roles | ❌ | Not in v1 |
| Phone/web/remote AI access | ❌ | Not in v1; the server binds to localhost only |
| macOS / Linux / Tally.ERP 9 | ❌ | Windows and TallyPrime only in v1 |

## Strengths

- **Privacy by architecture:** no vendor cloud, no relay, no telemetry. The books remain in Tally on
  the user's PC. With a local AI model, nothing leaves the PC.
- **Approval is real:** drafts are stored outside Tally, checked again just before posting, read
  back after posting, and logged with before/after copies.
- **Hard to misuse by design:** 12 tools, explicit debit/credit, server-side totals, fuzzy ledger
  matching, duplicate warnings, no SQL, no raw XML/TDL tool, and no MCP approval tool.
- **Fits a non-technical accountant:** one EXE, per-user install, web page, tray icon, Connect
  buttons, plain-English errors, company notes, and an optional approval PIN.
- **Small/local model friendly:** results are paginated and short, errors say what to fix, and the
  skill files explain how to use the tools. DeepSeek Flash 4.1 was tried with it locally.
- **No Node.js/Python runtime required:** Bun AOT build is packaged as one Windows EXE with signed
  update design (signing and release process still to complete).

## Limitations and gaps

- Beta 1 is unsigned and has no public download yet.
- GST invoices, stock item changes and inventory lines are not in Beta 1; they are the Beta 2 plan.
- No bank reconciliation, document capture, TDS/GST return views, audit checks or exports yet.
- No offline cache; large multi-year questions are split into smaller Tally reads.
- Only Windows/TallyPrime is supported in v1.
- If the user connects a cloud AI app (for example ChatGPT or Claude in the cloud), whatever the AI
  reads still goes to that AI provider. The server itself keeps the data local; a local model keeps
  the whole chain local.

## Model focus and small/local-model fit

Open Tally MCP is explicitly designed around small and local models (DESIGN goal 2). It exposes
few tools, asks for plain values, returns totals and short pages rather than raw data, accepts
periods such as "this FY", and gives fix-oriented errors. This contrasts with projects that expose
50–169 tools or rely on a large cloud model to reason over raw Tally exports.

## How Open Tally MCP compares

- **Better than cloud-hosted products:** no book copy in a vendor cloud, no per-device licence
  server, no internet dependency for reads/writes, no telemetry.
- **Better than most open-source servers on write safety:** separate approval page, approval PIN,
  re-check before post, read-back, duplicate compare, and a complete log. Many open-source servers
  post directly or only offer a preview token inside the AI chat.
- **Better for accountants who are not developers:** one signed-installer path, tray app, setup
  page, company notes and plain-English guidance instead of JSON configs and Python/Node setup.
- **What we can learn:** competitors already have GST/TDS checks, bank statement drafting, batch
  approval, exports, discovery diagnostics, offline cache and CA-firm roles. The market comparison
  documents in this folder record those gaps so we can prioritise Beta 2 and later releases.

## Sources

- [Open Tally MCP design](../DESIGN.md)
- [Open Tally MCP user guide](../user-guide.md)
- [Changelog](../../CHANGELOG.md)
- [Progress](../PROGRESS.md)
