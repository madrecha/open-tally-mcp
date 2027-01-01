# TallyMind

Links: [repo](https://github.com/Wadhawnaiya/TallyMind) (the README links to the same project via `Wadhawnaiya/tally-plugins`, which redirects to TallyMind) · [plugin bundle](https://github.com/Wadhawnaiya/TallyMind/blob/main/dist/tallymind-cowork-plugin-v0.2.0.zip) · checked 1 January 2027

## Overview

TallyMind is a free, open-source MIT Python MCP server that connects Claude Desktop or Claude Code to TallyPrime's HTTP/XML gateway. Its centrepiece is a Claude skill workflow that reads a folder of client paperwork (invoices, bills, bank statements, credit/debit notes, scans), extracts transactions, reuses existing ledgers by fuzzy matching, splits GST and drafts Tally vouchers. The intended workflow is preview-first: the model gets a `preview_id` and a separate `confirm_import` call posts it; a preview ID is single-use. However, a `raw_gateway_request` escape-hatch tool can POST arbitrary XML to Tally and is not covered by that gate. It provides 20 tools for books, reports, best-effort GSTR-1/3B summaries and diagnostics. Last code push was 15 July 2026.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community project by CA Shailesh Wadhawaniya, for Claude users |
| Licence / price | MIT, free (checked 1 Jan 2027) |
| Hosting / architecture | Local Python process (3.10+) on Windows beside Tally; communicates over Tally's HTTP/XML gateway (default localhost:9000, host/port configurable) |
| AI clients | Claude Desktop and/or Claude Code on the same PC (plus the full Claude plugin bundle for Cowork/Desktop/Code). Not documented for other MCP clients |
| Tools | 20 tools (connection/diagnostics, reads, GST summaries, preview/confirm writes, raw gateway escape hatch) |
| Writes | Regular writes go through preview → confirm with single-use `preview_id`. However, `raw_gateway_request` can POST arbitrary XML and bypass the gate, including import/create/delete XML |
| Privacy | Local process; README states no cloud relay, no third-party server, no telemetry. Data still goes to Claude/Anthropic, including documents read by Claude. Local state file is unencrypted |
| Best for | Windows accountants/CAs using Claude who want help turning a folder of client documents into review-ready Tally vouchers and querying the books conversationally |

### What the document-import skill does

- Reads a folder of mixed PDFs, scanned images/photos, CSV and XLSX (converted by a dependency-free script); flags files it cannot read as unprocessed rather than skipping silently.
- Classifies each document, extracts date/party/reference/amount/GST split, normalises dates to `YYYY-MM-DD`, and flags ambiguous day/month ordering.
- Looks up every party/tax/expense ledger with fuzzy matching, reuses Tally's exact spelling, and drafts only genuinely missing ledgers.
- Shows one batch review table with `preview_id` per item, then confirms approved items individually (ledgers before vouchers).

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear/not stated

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Companies, ledgers with fuzzy search, ledger detail, vouchers, balance sheet, P&L, trial balance, Day Book, stock summary, outstanding receivables/payables. GSTR-1/3B summaries are best-effort. |
| Voucher write | ✅ | Preview then confirm for Sales, Purchase, Receipt, Payment, Contra, Credit Note, Debit Note and Journal via the document-import skill or `preview_voucher`. Source emits accounting ledger entries only (`ALLLEDGERENTRIES.LIST`); no inventory lines or bill allocations. |
| Master write | ⚠️ | `preview_ledger_change` creates a ledger (name, parent, opening balance, bill-wise flag). No stock item, group, unit or other master tool. Source uses Tally `ACTION="Create"` with this limited field set. |
| Edit existing entries | ⚠️ | README says ledgers and vouchers can be created or altered, but the write templates use `ACTION="Create"` and expose no explicit alter/update or full-field merge workflow. |
| Delete or cancel entries | ❌ | No voucher cancel/delete or ledger delete tool. |
| Approval before posting | ⚠️ | Regular write tools are preview-first with a single-use `preview_id`. But `confirm_import` is a normal MCP tool the model calls after you say "confirm" in chat; there is no read-only toggle, external approval window or PIN. Worse, `raw_gateway_request` posts arbitrary XML directly, bypassing preview/confirm entirely. |
| Out-of-band approval outside AI chat | ❌ | Approval happens in the Claude conversation only. |
| Batch / bulk workflow | ✅ | The `tally-doc-import` skill builds one consolidated review table for a whole folder of documents; ledgers post before referencing vouchers; each item is confirmed individually and failures reported individually. No server-side batch endpoint. |
| Duplicate protection / idempotency | ⚠️ | Single-use preview IDs stop replay of a preview, and replaying an old ID fails. No duplicate-voucher scan, `dry_run` flag or idempotency key is documented. |
| GST sales/purchase vouchers | ✅ | Document mapping includes GST Sales, GST Purchase, Credit Note and Debit Note with CGST+SGST (intra-state) or IGST (inter-state) tax ledger legs. Accounting entries only, no item inventory lines. |
| GST returns / reconciliation | ⚠️ | `get_gstr1_summary` and `get_gstr3b_summary` are explicitly marked `best_effort` in output and need checking against Tally's GST screens. `find_gst_mismatches` deliberately shows return summary and Day Book side by side for a human CA rather than computing numeric mismatches. No GSTR-2B/9 or filing. |
| GST/TDS validation before posting | ⚠️ | Preview requires balanced entries summing to exactly zero (rounded to 2 decimals) and ISO dates; the skill teaches GST splitting and asks Claude to flag ambiguous dates/unresolved parties. No TDS validation or automatic GSTIN/tax-ledger validation is documented; GST summaries are best-effort. |
| TDS computation / reports | ❌ | Not in TallyMind. (The sibling tool below mentions TDS checks in its own skill.) |
| Inventory / stock support | ⚠️ | Stock summary is read-only. Voucher XML has no inventory entries, and there is no stock-item master tool, so item invoices do not move stock. |
| Bank reconciliation / statement import | ⚠️ | Bank statement lines (PDF/Excel/CSV) in the document folder are drafted as Receipt/Payment/Contra accounting vouchers. No BRS/reconciliation report; matches do not allocate to specific bills (manual bill matching in Tally is flagged). |
| Document / OCR capture | ✅ | `tally-doc-import` reads PDFs, scanned images/photos, CSV and Excel (via a dependency-free XLSX-to-CSV script). PDFs/images are read natively by Claude, so there is no local OCR; extracted dates, GST splits and parties are drafted into vouchers, with unresolved lines flagged. |
| Audit / compliance checks | ❌ | No audit checks, cash-limit or GSTIN checks in TallyMind. |
| Exports | ❌ | No report/file export is documented for TallyMind itself. |
| Offline / local cache | ❌ | Reads live Tally. `~/.tallymind/state.json` remembers host/port, company and pending previews; it is not an offline books cache. |
| Multi-company | ✅ | `list_companies`, `set_company`; operates on the loaded company; cannot see companies not open in Tally. |
| Multi-user / roles | ❌ | No accounts or roles. |
| Remote / phone / cloud access | ❌ | Claude Desktop/Code on the same Windows PC; `set_connection(host, port)` can point at Tally on another host, but there is no remote MCP server or phone/cloud UI. |
| Built-in skills / prompts | ✅ | Two Claude skills (`tally-mind`, `tally-doc-import`) with reference docs and a script, packaged as a plugin bundle zip; Claude Desktop/Cowork plugin install or Claude Code marketplace install. |
| Local-model support | ❌ | Requires Claude Desktop/Code; relies on Claude's native PDF/image reading and cloud reasoning. No local-model path. |
| Privacy / no vendor cloud | ✅ | README states small local program, no cloud relay, third-party server or telemetry. Caveats: Claude receives Tally data and the documents it reads (Anthropic cloud); state file with pending previews is plain JSON on disk; `set_connection` can point to another machine. |
| Easy install for non-technical user | ⚠️ | Windows PowerShell one-liner checks/installs Python via winget, pip-installs TallyMind, probes Tally, safely rewrites Claude configs with backup and runs a self-test; plugin bundle is a manual zip upload. The install script's own header says it could not be executed in the authoring sandbox and still needs a real Windows+Tally trial. No GUI/tray app. |
| Connection diagnostics | ✅ | `tally_doctor` gives plain-language reachability, company-loaded status and Educational-edition warning; `set_connection` configurable host/port. |
| Per-client rules / company notes | ⚠️ | Remembers last connection and company; skill reference docs hold conventions, but no editable saved rules or company notes. |
| Change log / post-write check | ⚠️ | `confirm_import` returns Tally's raw response and summary; README advises asking for Day Book/TB/outstanding to verify afterwards. No write log or automatic read-back. |

## Strengths

- **Document-to-voucher drafting** is the standout feature: mixed-format folders, extraction, classification, fuzzy reuse of existing ledger spellings, GST split, unresolved-item flagging and one consolidated review table.
- **Preview/confirm discipline for regular writes** with single-use preview IDs: replayed or invalid IDs fail closed instead of silently reposting; the regular write path requires a valid ID (but see the raw gateway escape hatch under limitations).
- **Fuzzy ledger matching** ("VRO" finds "VRO Technology") and reusing Tally's exact spelling avoids near-duplicate ledgers.
- **Honest GST reporting:** summaries are labelled `best_effort`; mismatch review shows inputs side by side instead of inventing mismatch counts.
- **Practical diagnostics and connection memory:** `tally_doctor` plus remembered host/port/company; configurable host/port addresses one of the common complaints about localhost-only servers.
- **Claude plugin packaging** with two procedure skills and reference docs, plus a bundled fictitious demo client (invoices, bills, bank statement) to try the workflow without real client data.
- Easier Windows setup than hand-editing JSON; script backs up existing Claude config and edits JSON properly; MIT licence; small Python codebase.
- Bundled demo client exercises sales invoices, purchase bills, credit/debit notes, cash receipt and bank statement, including one deliberately unresolved bank line, so the workflow can be tried on a test company.
- Plain-language `tally_doctor` and a remembered connection/company reduce the usual startup friction of localhost-only servers; state is shared across Claude Desktop/Code runs.
- Explicitly honest in the code comments that GSTR-1/GSTR-3B report names are not publicly documented and must be validated against live Tally; `find_gst_mismatches` avoids fabricating numeric precision.

### Sibling: Tally MCP by AI Dhurandhar

The same author publishes a sibling project, [`Wadhawnaiya/tally-mcp-ai-dhurandhar`](https://github.com/Wadhawnaiya/tally-mcp-ai-dhurandhar) (MIT, 1 star, last push 12 Dec 2026). It appears derived from Dhananjay Gokhale's `tally-mcp-server` design and exposes the same 24 tool names, a one-click `.mcpb` (v9.14), direct writes with a `BLOCK_WRITE=1` read-only switch and an optional remote web mode, plus a **Tally Auto Entry** skill for documents to vouchers. That skill reads scans and handwritten memos, drafts GST-split vouchers, checks debit/credit, GST maths, GSTIN checksum, duplicates and dates, flags TDS checks, and can produce a review CSV and Tally XML import file. Every report includes a branding/contact credit line. It has the same direct-write/no-approval-inbox risk profile as Dhananjay's server, unlike TallyMind's single-use preview gate; it is mentioned here for context, not as a separate comparison.

## Limitations and risks

### Privacy and cloud

- TallyMind's own code is local: the README states no cloud relay, third-party server or telemetry, and talks only to the Tally instance configured (default localhost). No telemetry was found in the documented architecture/code inspection.
- **It is still Claude-dependent.** Tally data read by the tools goes into the Claude conversation, so Anthropic receives company, party, ledger, amount, voucher and GST data; document import sends the client's invoices, bills, bank statements and scanned images to Claude as well. There is no local-model or air-gapped mode. This is the same cloud-AI exposure as any local MCP server paired with a cloud model, made larger by sending original documents.
- **Approval is in-chat and model-mediated.** Although preview IDs are single-use, the model calls `confirm_import`; there is no separate approval window, PIN, per-company write setting or log. A prompt injection or model mistake after the user says "post it" can confirm previews the user did not carefully inspect. Pending previews and connection/company settings are kept in plain JSON at `~/.tallymind/state.json`; source `pop_preview` removes entries only on confirm, with no expiry timestamp enforcement visible in `state.py` despite the README saying unconfirmed previews expire.
- **The raw gateway escape hatch breaks the "only confirm writes" claim.** `raw_gateway_request(xml)` calls `gateway.post_xml(xml)` directly, so the model can send any Tally XML envelope (including `TALLYMESSAGE` import, delete or voucher XML) without preview or single-use ID. The README calls `confirm_import` the only tool that writes; that is not true in the source checked. A read-only mode or disabling this tool is not documented.
- The tool can be pointed at Tally on another host (`set_connection`), which sends data over the LAN; no authentication is described on the MCP side (stdio local only, no HTTP server documented).

### Other limits

- **Accounting vouchers only:** source XML has no inventory entries or bill allocations, so item invoices/stock movement and bill-wise settlement are not handled; bank statement payments need manual bill matching in Tally.
- Writes use `ACTION="Create"` with limited ledger fields; README's "create or alter" claim is not backed by an explicit alter/merge workflow in the code checked. No delete/cancel tool.
- No stock-item/other master creation, TDS, audit checks, bank reconciliation statement, exports or offline cache.
- GST summaries and mismatch review are explicitly best-effort; no GSTR-2B/9 or filing. No GSTIN/tax-ledger pre-write validation; GST split correctness depends on the skill and Claude.
- Claude Desktop/Code only; Windows only (requires Silver/Gold; Educational edition warned against); needs Python 3.10+ and a Claude plugin install for the full workflow; install script was not run in its authoring environment; last update July 2026, older than several December 2026 competitors.
- README/repo naming is slightly confusing: README calls the package `tally-plugins` and points at `Wadhawnaiya/tally-plugins`, which GitHub redirects to `TallyMind`; `pyproject.toml` names the package `tallymind` v0.1.0 and the plugin zip is v0.2.0.
- It relies on Claude's reasoning for classification and arithmetic; the project's own docs say it produces a review-ready change, not a replacement for professional review.
- The XLSX-to-CSV script has no access to cell number formatting: dates/percentages can appear as raw underlying numbers (e.g. `45852` instead of a date), so the skill warns to cross-check suspicious integer columns against the source; legacy `.xls` is not supported.
- No preview expiry code, no read-only mode, no per-company write gating and no raw gateway response sanity check; the project last updated July 2026 and has no reported live-Tally end-to-end run in the README beyond its test suite.

## Model focus and small/local-model fit

- **Claude-only and cloud-model dependent.** It expects Claude Desktop/Code with vision for PDFs/scans, large context for whole document batches, and reasoning for classification, GST split, ledger mapping and extraction. There is no local-model support or local OCR.
- **Small-model-unfriendly aspects:** 20 tools plus a raw XML gateway escape hatch that can bypass the approval design; a signed-amount convention where **debit is negative and credit is positive** inside `entries` (Tally-style, opposite to explicit debit/credit APIs); the document workflow requires many sequential calls (list folder, read each file, classify, list ledgers fuzzy, preview ledger, preview voucher, present table, confirm each) and multi-document context. Weak models can lose track or confuse signs.
- **Small-model-friendly aspects:** single-use preview IDs, balanced-entry check, fuzzy ledger search, skill files that prescribe tool order and conventions, plain-language diagnostics, and GST summaries that label uncertainty instead of overstating. With a stronger Claude model the safety design works reasonably; a small local model would find the workflow too demanding even if it had a host.
- **Fit:** best for Claude Desktop/Code users with cloud vision models doing bulk client-paperwork entry on simple accounting vouchers; avoid if you need local operation, approval outside the AI, inventory lines, bill allocations or audited controls.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** approval is genuinely outside the model's reach (web page drafts, PIN, no tool can approve), every write has before/after edits, re-check before posting, read-back and change log; per-company Read Only / Write after Approval / Direct Write; explicit debit/credit fields with amounts as integer paise; 12 short-result tools; local-only option with any MCP client including local models, not Claude-only; no raw XML escape hatch; company notes accepted by the user; single Windows EXE with tray/web UI. Open Tally avoids sending original client documents to a cloud model because it has no document extraction in Beta 1.
- **Where this tool is ahead / what we can learn:** the document-folder-to-voucher workflow (read invoices/bills/bank statements, classify, GST split, fuzzy ledger reuse, unresolved flagging, consolidated review table) is functionality Open Tally lacks; fuzzy ledger matching; `tally_doctor`; single-use preview IDs; best-effort GST summary and GSTR-1/3B check; single-use previews labelled honestly; portable Claude plugin skills; one-command PowerShell setup that backs up configs and self-tests; demo folder for safe trial. Worth learning: single-use preview tokens (Open Tally's approval is already out-of-band, but token expiry/single-use is a good addition), fuzzy ledger search UX, safe installer config rewriting, and document workflow design later. What not to copy: in-chat confirm where the model can call the posting tool, signed negative=debit entry schema, and best-effort GST summaries without a verification path.

**Bottom line:** TallyMind brings the strongest document-folder-to-voucher workflow in this group, with nice touches (fuzzy ledger reuse, single-use preview IDs, diagnostics, honest GST caveats). Its gates are weaker than they look: confirmation happens in chat, `raw_gateway_request` bypasses preview entirely, and it is Claude-only and accounting-only. Open Tally MCP is safer, more local and broader in platform support; TallyMind is the clearest model for a later document-import feature.

## Sources

- [TallyMind GitHub repo and README](https://github.com/Wadhawnaiya/TallyMind), [tally-doc-import SKILL.md](https://github.com/Wadhawnaiya/TallyMind/blob/main/cowork-plugin/skills/tally-doc-import/SKILL.md), [source state/writes/reports](https://github.com/Wadhawnaiya/TallyMind/tree/main/src/tallymind), checked 1 Jan 2027
- [install.ps1](https://github.com/Wadhawnaiya/TallyMind/blob/main/install.ps1) (README links via `tally-plugins`, which redirects here), [plugin bundle listing](https://github.com/Wadhawnaiya/TallyMind/tree/main/dist), checked 1 Jan 2027
- [Sibling: tally-mcp-ai-dhurandhar](https://github.com/Wadhawnaiya/tally-mcp-ai-dhurandhar) README, checked 1 Jan 2027
- GitHub repository metadata (MIT, 7 stars, latest push 15 Jul 2026, created 13 Jul 2026) via GitHub API, checked 1 Jan 2027
