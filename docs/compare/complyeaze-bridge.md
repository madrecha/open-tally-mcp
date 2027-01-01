# ComplyEaze Bridge

Links: [website](https://bridge.complyeaze.com/) · [FAQ](https://bridge.complyeaze.com/faq.html) · [repo](https://github.com/ComplyEaze/bridge) · [security & privacy](https://github.com/ComplyEaze/bridge/blob/master/docs/security-and-privacy.md) · checked 1 January 2027

## Overview

ComplyEaze Bridge is a free, open-source Claude Desktop extension (Apache-2.0) built for Indian CA firms, chartered accountants and accountants with TallyPrime books. It is a Rust/Tauri app packaged as `.mcpb` for Windows x64 and Apple Silicon Macs. It reads the books open on the same computer through Tally's local gateway, prepares Journal, Payment, Receipt and Contra vouchers (or a batch of 2–50) and can post them after your approval in a separate Bridge window. Posting is off by default. It also parses bank statement PDFs from four Indian banks into an import file, and offers limited one-at-a-time GST Sales/Credit/Debit/Purchase posting when enabled. Release checked: `mcp-v0.9.0` (5 December 2026).

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source extension for Claude Desktop, from SPMS Comply Eaze Solutions LLP (not Tally-affiliated) |
| Licence / price | Apache-2.0 (historical v0.1.0 was MIT). Free; no account, subscription or licence key set (checked 1 Jan 2027) |
| Hosting / architecture | Local Rust/Tauri process; talks only to Tally on localhost (or forwarded port on Mac); no vendor cloud |
| AI clients | Claude Desktop only (not Claude in a browser); Windows x64 and Apple Silicon Mac (Intel Macs unsupported) |
| Tools | 42 in release 0.9.0; 35 visible by default, 7 appear only when posting/audit/ledger-creation settings are on |
| Writes | Read-only and file-preparing by default. Posting is a separate setting, off by default; each post waits for approval in a separate window. No Bridge tool can approve |
| Privacy | Local; no feature sends books to ComplyEaze, no analytics/telemetry/auto-update found. What Claude reads goes to Anthropic. Optional limited response redaction; local files are not encrypted |
| Best for | CA firms already using Claude Desktop who want a carefully documented, consent-driven Tally reader with an out-of-band approval window and bank-statement-to-import-file assistance |

### What is stored on the PC

- Receipt log: every tool call, success or refusal — tool, time, company identifier, counts, fingerprints and last 32 Tally requests; designed to hold no figures, names, narrations or amounts.
- Saved voucher copies (import journal/imports folder), evidence/proof of Tally reads, every row of a bank statement parsed, and a small OS-account review record. These hold dates, amounts and narrations; none are encrypted or auto-deleted.

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear/not stated

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Trial balance, P&L, balance sheet (partly: stock books only when Tally's closing stock closes gaps), cash flow (Tally's own, only when net ties to TB), ledger movement, outstandings/ageing, vouchers with search and totals, sales/purchase registers, GST totals per counter ledger, Tally GSTR-1 status/uncertain vouchers, month-wise sales/purchase register, negative ledgers/stock, stock summary/by godown/by batch. |
| Voucher write | ✅ | With posting on: one Journal, Payment, Receipt or Contra, or a saved batch of 2–50 accounting vouchers; one GST Sales invoice, sales Credit/Debit Note or GST Purchase at a time. Posting off by default hides write tools. |
| Master write | ⚠️ | Second setting (off by default, works only with posting on): `prepare_ledger_creates` (1 or 2–10 ledgers) and `prepare_stock_item` (one copied from an existing item), then approved posting. No edit/alter of masters; not yet tried in Claude Desktop per README. |
| Edit existing entries | ❌ | A post never alters or deletes a voucher; amendments only apply to files Bridge built earlier and are imported by you. No alter tool. |
| Delete or cancel entries | ❌ | No undo/delete of posted vouchers; correct manually in Tally. |
| Approval before posting | ✅ | Posting off in a new install (write tools omitted from Claude's list). Each post/batch requires approval in a separate ComplyEaze Bridge window; Terms acceptance required; no tool can approve. |
| Out-of-band approval outside AI chat | ✅ | Separate desktop approval window showing the draft/summary; batches approved once as a summary; on Windows it takes keyboard focus. |
| Batch / bulk workflow | ✅ | Save a batch of 2–50 Journal or Payment/Receipt/Contra vouchers, approve once, post, then read back. Bank statements parsed into import files; GST invoices/notes not batched. |
| Duplicate protection / idempotency | ✅ | Import journal and imports folder used to refuse sending a batch twice; `voucher_presence` checks proposed vouchers already in the book; `validate_masters` checks ledger names first. |
| GST sales/purchase vouchers | ⚠️ | With posting on: one GST Sales invoice (intra-state only), one sales Credit/Debit Note against it for a customer with no GSTIN in force, or one GST Purchase from a Regular supplier in the company's own state. No other GST/tax entries. |
| GST returns / reconciliation | ❌ | No returns or GSTR-2B matching; reads GSTR-1 status, GST registers and per-ledger totals as books data, not return figures. |
| GST/TDS validation before posting | ⚠️ | Validates ledger names, voucher balance and stock/ledger limits; `build_import_xml` checks batches against the book. No TDS checks; limited GST checks and refusal rules. |
| TDS computation / reports | ❌ | Not stated; audit test covers only cash share of receipts/payments against s.44AB(a). |
| Inventory / stock support | ⚠️ | Stock summary (small books only), stock by godown/batch, negative stock; can create one copied stock item (setting off). Limited to books of about 874 stock items or fewer per FAQ; no item invoice posting through Bridge. |
| Bank reconciliation / statement import | ✅ | `parse_bank_statement` (password-protected SBI, HDFC, Union Bank of India, Bank of Baroda PDFs) and `parse_bank_statement_csv` (one bank layout) propose Payment/Receipt/Contra vouchers; `statement_tie_out` checks bank ledger balances; import file made for Tally. Whole PDF-to-batch path not yet tested end to end against TallyPrime per FAQ. |
| Document / OCR capture | ⚠️ | Bank statement PDF parsing only (local PDF library). No general invoice/bill OCR or document-to-voucher workflow. |
| Audit / compliance checks | ⚠️ | `audit_test_run` (off by default, own setting): one test, cash share of receipts/payments vs s.44AB(a) limit; FAQ says it is in the download, not yet run against live TallyPrime, and flags nothing. |
| Exports | ⚠️ | Writes voucher import files and verification proof files on the PC; `read_evidence`/`egress_log` logs. No Excel/PDF report export. |
| Offline / local cache | ❌ | Reads live Tally; local files are receipts, evidence, import journal and saved voucher copies, not an offline books database. |
| Multi-company | ✅ | Starts with `list_companies`; checks loaded companies; works with the companies open in Tally. |
| Multi-user / roles | ❌ | Single local user; no accounts or roles. |
| Remote / phone / cloud access | ❌ | Local only; explicitly no Tally Cloud Access or remote Tally host. On Mac, Tally runs in a Windows VM and the port is forwarded locally. |
| Built-in skills / prompts | ❌ | No skills/prompts; tools plus detailed guides/docs. |
| Local-model support | ❌ | Claude Desktop only; requires the Claude app and Anthropic cloud service. |
| Privacy / no vendor cloud | ✅ | Local-only; security docs say the only network client is Tally transport with loopback restriction; FAQ says no analytics, usage tracking, crash reporting or auto-update found. Caveats: Claude sends reads to Anthropic; redaction limited; local files unencrypted and retained. |
| Easy install for non-technical user | ⚠️ | Download one `.mcpb` and add in Claude Desktop settings; needs Windows x64 + Visual C++ Redistributable or Apple Silicon + Mac port-forward step, Tally gateway, tick Terms, restart. Not code-signed (publisher warning). No self-update. |
| Connection diagnostics | ✅ | `tally_status`, `voucher_read_cost` (predict slow reads), `doctor`-style docs; clear Terms/post errors. |
| Per-client rules / company notes | ❌ | Does not store ledger rules or company notes; receives exact company/dates mostly from Claude. |
| Change log / post-write check | ✅ | Receipt log for every call (tool, company, counts, fingerprints, last 32 requests; designed to hold no figures/names) plus saved proof and read-back after posting; `verify_import` for files imported manually. |

## Strengths

- **Approval is genuinely outside the MCP tool surface.** No Bridge tool can approve; the separate window shows the summary/draft; batch posts wait there; approving a post also triggers a read-back. On Windows the window even grabs the keyboard so a stray typed `y` cannot approve.
- **Transparent documentation.** The README, FAQ and security page clearly list what has and has not been run on real TallyPrime, known limits, redaction gaps, data flows, retention, terms and liability. This is unusually honest for the category.
- **CA-firm oriented tooling:** `validate_masters`, `voucher_presence`, `verify_import`, `statement_tie_out`, `voucher_read_cost`, GST registers/status, negative ledger/stock checks, cash-flow tie-out and evidence fingerprints.
- **Bank statement parsing** from password-protected PDFs of four major banks and one CSV layout, with suspense handling, running-balance checks, page continuity and a tie-out check. It creates an import file, never silently posts.
- **Local privacy by design:** Tally-only loopback transport; no vendor cloud, telemetry or auto-update found; `egress_log` shows Bridge's own receipts; `local_data_report` says what is stored.
- **Clear posting defaults:** posting off; write tools hidden from Claude until enabled; separate second switch for master creation; Terms of Use must be accepted.
- Cross-platform desktop packaging includes Apple Silicon Macs (with local VM port forwarding for Tally), not just Windows.

## Limitations and risks

### Privacy and cloud

- Bridge itself is local: the vendor says no feature sends books to ComplyEaze, and the FAQ reports no analytics, usage tracking, crash reporting or auto-update check found by source reading/checks (no independent audit; no network capture of the running extension done). However, **Claude Desktop sends whatever Claude reads to Anthropic** as part of the chat: company/party/ledger names, amounts, dates, narrations, references, GSTINs and PAN, bank/IFSC, contact details when ledger details are read, plus local file paths.
- The optional **Response redaction** setting is off by default and limited: `mask_parties` shortens names/addresses (first two + last two characters; four characters or fewer become `…`) and `drop_narration` removes narrations. It never hides amounts, company names, PAN, GSTIN, IFSC, MSME/Udyam numbers, contact details or references; a shortened name may still be identifiable beside GSTIN/PAN; text in narrations/references is not masked (and `mask_parties` leaves statement party names in generated narrations). It is one value, not both.
- Local data is **not encrypted**: receipts (no book figures by design), saved voucher copies (dates, amounts, narrations), bank statement rows, proof/evidence files and review records; Bridge does not trim/delete them, and removing the extension may leave them. Don't delete the import journal/imports folder because they block duplicate batch sends. Model/human should archive/delete per firm policy.
- Tally gateway caution: in one test a second computer on the same network could reach Tally's status port; firewall must block it. Bridge only connects to loopback itself, but the gateway can be LAN-visible.
- Terms of Use put client-authority, confidentiality and DPDP Act 2023 responsibilities on the practice; amounts and ledger details go to Anthropic under your account. The extension also does not update itself, so users must watch releases and recheck posting/Terms settings after updates.
- On Windows the approval window takes keyboard focus; the FAQ warns that a typed `y` approved the window in one test, so stop typing in Tally until you answer with the mouse. Another Tally connector in the same Claude Desktop can write without Bridge's window (limit 4 in the README).

### Other limits

- **Claude Desktop only**, Windows x64 and Apple Silicon only; no Intel Mac, no other MCP clients, no local models, no remote Tally host, no phone/web access.
- Release testing is thin: FAQ says published 0.8.0/0.9.0 files have not been run against TallyPrime; 0.7.0 Windows had one read-only run, 0.6.0 posted one Contra; source builds posted a Credit Note/Debit Note/GST Purchase to a synthetic company. Mac published files of 0.7.0–0.9.0 not run against Tally. Treat as beta and test on a test company.
- No undo, edit or delete of posted vouchers; corrections are manual in Tally. A company/ledger renamed just after the last check could receive a post; the approval window only covers Bridge (other Tally connectors can still write).
- Large books can be slow or fail reads; several currencies refused; stock/large stock books limits; Education mode refuses many reads; company voucher mark above 30,000 refuses sales invoices/notes/purchases (above 25,000 only one invoice was tested).
- Limited GST: no returns, no GSTR-2B, only one invoice/note/purchase at a time, intra-state only for sales/purchase, no supplier GSTIN customer notes; no TDS; only one tax-audit test, off by default and not yet run live.
- Not code-signed (publisher warning); no self-update; installing over older versions can retain settings (check posting/Terms after update); no per-user accounts/roles; receipt log has no viewer/export.
- Some figures and reports are deliberately refused or partial (P&L/balance sheet with stock gaps, multiple currencies, stock count limits, large books); a date range can be called complete when Tally's own selection leaves a voucher out, and Claude may misread a figure. The Terms put checking on the user.
- A company renamed or opened under the target name just after the last check, or a ledger renamed/replaced at that moment, could receive a post; there is no undo. Test on a test company, keep backups, and don't let screen-control software click the approval window.

## Model focus and small/local-model fit

- **Claude-only by design.** The extension only runs inside Claude Desktop and relies on Claude to translate plain words (including Hindi written in Latin letters) into exact company names, dates, ledgers and tool calls. With any other AI client or local model it cannot be used.
- It exposes **42 tools (35 by default)** — a large surface even for a strong model; the README itself explains that Claude must pick the right tool and that Bridge does not check Claude's reasoning. FAQ warns Claude can pick the wrong company, period or ledger or misread figures.
- Bridge does a lot of server-side structure (parsed reports, totals, fingerprints, previews/tie-outs), which helps accuracy, but it **requires exact dates and companies** for most questions and refuses some books rather than answering in part. It is not designed as a small/local-model product.
- No explicit small-model testing or local-model path; contrast Open Tally MCP's 12 tools, short/paginated results, "this FY" period phrases, fuzzy search and local-model option.
- **Fit:** best for a CA firm that has standardised on Claude Desktop (Pro/Team/Enterprise for higher limits) and wants a readable, cautious Tally assistant with an external approval window. Not suitable if the firm needs local models, other MCP clients, GST returns, TDS, bank reconciliation beyond import-file proposal, or guaranteed heavy-book performance.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** local-only with a route to fully local operation via a local model; not tied to Claude Desktop; 12 focused tools rather than 42; Windows EXE with tray/web page for setup, approvals, companies and log; per-company Read Only / Write after Approval / Direct Write modes; approval PIN plus edit scope; company notes; unified approval inbox with before/after edits, re-check and read-back. Open Tally also does not require accepting a Terms click to start tools or rely on Claude alone to remember dates/company.
- **Where this tool is ahead / what we can learn:** its out-of-band approval window **outside MCP** (no tool can approve, keyboard-focus warning) is a strong pattern worth studying for Open Tally's own approval inbox; batch approval (2–50) and import-file workflow; bank statement PDF parser with running-balance and tie-out checks; master name pre-validation and duplicate-presence checks; `verify_import` proof; receipt log that stores no figures; `local_data_report`/`egress_log` transparency; and unusually thorough disclosure of what is tested and what is not. Open Tally lacks bank statement import, batch approvals, GST documents (Beta 2) and rich audit/GST registers. Bridge's honesty about partial support and its out-of-band window are good benchmarks. On privacy, both are local-first, but Bridge is Claude-only so books necessarily go to Anthropic; Open Tally can stay local end to end.

**Bottom line:** ComplyEaze Bridge is the most transparent and approval-conscious product in this comparison, with an enviable outside-MCP approval window, batch approval and bank-statement workflow. Its hard limits are Claude-only operation, limited GST, partial books support, untested latest releases and a large 42-tool surface. Open Tally MCP should borrow its external approval-window discipline, batch/verify ideas and honesty; it already beats Bridge on local-model freedom, tool focus, platform openness and per-company workflow.

## Sources

- [ComplyEaze Bridge README](https://github.com/ComplyEaze/bridge) (release `mcp-v0.9.0`, 5 Dec 2026), [FAQ](https://bridge.complyeaze.com/faq.html), [security and privacy](https://github.com/ComplyEaze/bridge/blob/master/docs/security-and-privacy.md), checked 1 Jan 2027
- [Download page](https://bridge.complyeaze.com/download.html), [install guide](https://github.com/ComplyEaze/bridge/blob/master/docs/agent/INSTALL.md), checked 1 Jan 2027
- GitHub repository metadata (Apache-2.0, 40 stars, latest push 31 Dec 2026, created 12 Jul 2026) via GitHub API, checked 1 Jan 2027
