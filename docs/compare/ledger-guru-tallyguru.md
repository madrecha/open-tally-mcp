# LedgerGuru (TallyGuru)

Links: [repo](https://github.com/mayagurutech/tallyguru) · [user guides](https://github.com/mayagurutech/tallyguru/tree/main/docs/guide) · [releases](https://github.com/mayagurutech/tallyguru/releases) · checked 1 January 2027

## Overview

LedgerGuru is a free, open-source MIT MCP server written in Go for Windows, by Mayank Agarwal (mayagurutech), aimed at accountants, CAs, auditors and business owners in India. It syncs TallyPrime month by month into a local SQLite database per company, keeps that copy up to date using AlterID incremental sync, and answers from the local database with short server-calculated tables while saving full detail to Excel. It offers reports (including Schedule III layouts, ratios, cash flow and owner MIS), GST/TDS summaries, a broad audit-check suite (14 rule categories listed in the guide), voucher entry for all voucher types, bulk import, bank-statement matching and reconciliation, per-client ledger rules, privacy masking, and an optional local browser control panel. Current release checked: v0.1.5 (19 December 2026).

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community project, early v0.1.x |
| Licence / price | MIT, free (checked 1 Jan 2027) |
| Hosting / architecture | Local Go program + local SQLite database per company on Windows; local browser control panel; reads Tally on localhost using month-by-month requests and AlterID incremental sync |
| AI clients | Any MCP-capable AI app: Claude Desktop (one-click Connect), Claude Code, Antigravity and others. Role selected in control panel |
| Tools | No single count published; tool list varies by role (Owner, Accountant, Auditor) and feature switches. Source exposes around 19 base tools plus switches (core, mapping, reports, voucher entry, masters, audit, bulk, bank, rules) |
| Writes | Previews always required. Owner and Auditor write off; Accountant can post after previews. Real-client posting requires typing `ALLOW WRITES` yourself per company; alter/cancel/delete, bulk import and bank statements are separate switches, off by default |
| Privacy | Local database and files; no cloud, no telemetry; only outside request is the update check to GitHub's public release page. Optional masking and privacy-code mode, both off by default |
| Best for | Windows accountants/CAs who want offline speed, audit checks with Excel working papers, bank reconciliation, bulk entry, per-client rules and role-based access, while accepting an unsigned early v0.1 product |

### Roles and switches at a glance

- **Owner:** core + reports; writes off. **Auditor:** core + mapping + reports + audit checks; writes off. **Accountant:** core + mapping + reports + voucher entry + masters; can write after previews.
- Separate switches, off by default, add to the AI's tool list when enabled: alter/cancel/delete vouchers, bulk import, bank statements and reconciliation, audit checks, masking/privacy mode, and per-company writes.
- TEST MCP dummy company is always writable; any other company needs the user to type `ALLOW WRITES` in chat once per company, and can be switched off later in the control panel.

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear/not stated

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Trial balance, ledgers, outstanding, P&L and balance sheet (Tally and Schedule III layouts), ratios, cash flow, owner MIS, GST/TDS summaries, ageing, Day Book, group ledgers; month-by-month sync checked against Tally's trial balance. |
| Voucher write | ✅ | Every voucher type (accounting and item invoices), payment, receipt, journal, contra, sales, purchase, credit/debit notes, stock journal. Previews required; Accountant role and per-company permission needed. Posts add "Posted via LedgerGuru" narration. |
| Master write | ✅ | Ledgers, groups, stock items, units and cost centres through drafts/masters. Create with previews; no master edit/delete workflow documented. |
| Edit existing entries | ✅ | Alter vouchers (preview shows now and after, one-time typed word); batch alter up to 50. Sales, purchase and note vouchers can be cancelled/deleted here but must be altered in Tally. Separate switch, off by default. |
| Delete or cancel entries | ✅ | Cancel or delete one or many (up to 50) after preview and typing the one-time words (e.g. `CANCEL-5524`); original kept in write log. Switch off by default. |
| Approval before posting | ✅ | Preview mandatory; only previewed drafts can post. Chat "post it" or control panel "Post group". Real client first posting requires the user to type `ALLOW WRITES`; roles gate write access; duplicate/GST/TDS checks on drafts. |
| Out-of-band approval outside AI chat | ⚠️ | Control panel can post a reviewed group; normal posting approval is in-chat via previews and typed confirmation words, not a separate approval window or PIN. |
| Batch / bulk workflow | ✅ | Bulk import 50 entries per chat call, or up to 2,000 entries via an AI-written JSON file path; control panel Post group; batch alter/cancel/delete up to 50; 1,000 vouchers posted in about 64 seconds in a test company. |
| Duplicate protection / idempotency | ✅ | Duplicates refused on same party + bill number + financial year; audit duplicate check (same type/party/amount within 7 days or same bill ref); previews required before posting. |
| GST sales/purchase vouchers | ✅ | Sales/purchase as accounting or item invoices, credit/debit notes; draft warnings for IGST vs CGST+SGST by party state, unusual rates, CGST≠SGST, blocked ITC. |
| GST returns / reconciliation | ❌ | GSTR-1, GSTR-3B, GSTR-2B and 26Q/26AS are not read by the tool; docs say download portal files and give them to the AI app alongside the tool's GST/TDS summaries. Not a return filing/reconciliation tool. |
| GST/TDS validation before posting | ✅ | Ledgers must exist with suggestions, debit=credit, date in books, duplicates refused, GST warnings, missing TDS line flagged, ITC on blocked-credit ledger flagged; audit checks GSTIN format/state/check digit and IGST vs state. |
| TDS computation / reports | ✅ | TDS summary by section from books; missing TDS line warning on drafts; "TDS not deducted" audit check. No TDS return preparation/filing. |
| Inventory / stock support | ✅ | Item invoices, stock journal, stock item/unit masters, negative stock audit; stock journal and item lines supported. |
| Bank reconciliation / statement import | ✅ | AI sends statement page by page; running-balance and page-continuity validation; amount+side matching within 3 days, cheque/ref tie-break; Matched/Probable/Not in books/Not in statement; BRS ties or shows difference; drafts payments/receipts for missing lines using past booking patterns and client rules. AI app reads the file, not the tool. |
| Document / OCR capture | ⚠️ | No built-in OCR/document reader. The AI app reads Excel/PDF/photo and sends rows or a JSON file path (tool never opens PDF/Excel/CSV/images). Scanned statements/photos use more AI tokens. |
| Audit / compliance checks | ✅ | 14 rule categories checked on every entry, not a sample: cash limits s.36(4) (40A(3) 1961), 269ST, 269SS/269T, MSME 45 days, TDS not deducted, related parties, negative cash/suspense, duplicates, round sums, Sunday entries, old debtors, GSTIN, IGST vs state, foreign parties. Excel workbook Summary/Issues/Working; facts only, judgment left to auditor. |
| Exports | ✅ | Excel files saved in `Documents\LedgerGuru\<company>` (full detail stays out of chat); control panel lists recent files; audit workbook with three sheets; real names kept even in privacy-code mode. |
| Offline / local cache | ✅ | Local SQLite database per company; Tally needed for sync, answers come from the local copy; month-by-month sync avoids hanging Tally; AlterID incremental sync; full re-check option; trial balance compared with Tally after sync. |
| Multi-company | ✅ | Separate local database per company; live companies and restored backups kept apart even with same name; multiple companies open in Tally handled; per-company authorisation, mapping, rules and write permission. |
| Multi-user / roles | ⚠️ | Owner / Accountant / Auditor roles chosen in the control panel restrict tools and writes, but no per-user logins or accounts; single Windows user/local app. |
| Remote / phone / cloud access | ❌ | Local Windows PC only; control panel is a local browser page; no cloud/phone/remote access. |
| Built-in skills / prompts | ❌ | Not stated; guidance is in tool descriptions and user guides, no portable skill files found in the repo. |
| Local-model support | ⚠️ | Works with any MCP-capable AI app and keeps results token-light, but no Ollama/LM Studio documentation or local-model tests are stated. |
| Privacy / no vendor cloud | ✅ | Local SQLite and files; no cloud, no telemetry; only outside request is update check to GitHub's public release page (no info about you). Optional masking/privacy mode. Caveats: AI provider gets what it reads; local books copy and Excel files are not stated encrypted (authorisation records and letter copies are encrypted). |
| Easy install for non-technical user | ✅ | Windows installer `TallyMCP-Setup.exe`, no admin rights; opens control panel; Connect Claude Desktop button; Start-menu control panel; `tallyguru doctor`. Unsigned currently (publisher warning); Windows only, no Mac/Linux. |
| Connection diagnostics | ✅ | Control panel connection section, `sync_status`, trial-balance-vs-Tally status and warning in answers, full re-check, `tallyguru doctor` (Tally, data folder, AI app connection). |
| Per-client rules / company notes | ✅ | Per-client ledger rules memory learned when you correct a suggested ledger; used before past entries then ledger names, each suggestion says source; editable in control panel; separate per-client mapping (TDS, GST, tax, related, MSME tags); mapping sends ledger names/groups only. |
| Change log / post-write check | ✅ | Write log keeps original voucher; posts add "Posted via LedgerGuru" narration; after posting, books sync and trial balance is checked again; authorisation record and audit Excel files. |

## Strengths

- **Strong accounting/reporting depth for an early project:** Schedule III balance sheet/P&L, ratios, cash flow, owner MIS, ageing, Day Book, Tally-matching trial balance check and rich audit checks with a three-sheet Excel working paper.
- **Offline-capable local database with incremental sync:** month-by-month reads avoid freezing Tally; AlterID sync reads only changes; answers are fast and token-light; trial balance compared to Tally after sync.
- **Bank reconciliation is a real workflow**, not just statement parsing: page balance continuity, matching, probable matches, missing on either side, BRS ties/unexplained difference, and drafts for missing lines learned from past entries.
- **Per-client memory and mapping:** ledger rules remembered from corrections, per-client TDS/GST/MSME/related-party tags, yearly authorisation records (self-cert/owner declaration/letter encrypted with Windows account key), DPDP-aware workflow, and company-specific write permission.
- **Bulk efficiency:** 1,000 vouchers in about a minute measured on a test company; JSON file path import up to 2,000 entries saves tokens; batch alter/cancel/delete up to 50.
- **Role-based toolsets** and feature switches limit what the AI sees; data-driven token counts (750–1,500 token tool definitions per role, ~460-token full audit answer) show deliberate small-context thinking.
- Practical operations: control panel, uninstall asks before deleting client data, per-company "Delete local data" typing company name, self-update from GitHub Releases with checksum, code-signing requested via SignPath, MIT licence, user guides.
- **Consent and evidence trail:** before first sync in a financial year the user records authorisation (self-certification of written client authority, or owner's declaration) by typing `I AGREE` in chat; optional signed letter/email kept encrypted; each company gets its own annual declaration record.
- **Mapping memory supports good books:** tags for TDS, GST, tax, related parties and MSME; suggestions come with reasons; mapping only sends ledger names and groups to the AI, never vouchers.
- **Year-end carry-forward features:** closing stock uses Tally's value, opening stock goes on stock items when inventory is kept (refusing Stock-in-Hand opening), P&L opening must be last year's accumulated profit, and warnings appear on P&L opening drafts.

## Limitations and risks

### Privacy and cloud

- **Local-only by design:** SQLite copies stay in `%USERPROFILE%\TallyGuru`, Excel files in `Documents\LedgerGuru`; no cloud or telemetry; the only outside network request is the update check reading GitHub's public release page (and download when you choose Update now, verified against published checksum). No vendor cloud, relay or phone home about books.
- **AI provider still sees what it reads.** Docs state data the AI reads is sent to your AI service provider. The design reduces exposure by sending short tables/totals and putting full detail in local Excel. Two optional controls are off by default: **masking** hides PAN, phone, bank account and Aadhaar numbers, and **privacy mode** shows party names to the AI as codes (P001...). While masking is on, the AI cannot use a ledger name containing such a number in an entry. Excel files keep real names because they stay on your PC.
- **Local copies are not encrypted** insofar as docs state only authorisation records and letter copies are encrypted (key tied to Windows account); the books copy, mapping, rules, drafts, write log and Excel files remain on disk. Per-company Delete local data and uninstall prompt exist; retention otherwise left to user.
- Mapping sends only ledger names and groups, never vouchers; AI-read portal files/statements (GSTR-1/3B/2B, 26Q/26AS, bank statements) are read by the AI app, so those documents go to the AI provider.
- No independent security audit stated; installer unsigned currently; DPDP compliance responsibility remains with the practice/user (authorisation declaration required per year, but tool cannot verify letters).

### Other limits

- **Early v0.1.x:** tested by the author on his own clients' data and a dummy company; only 0 GitHub stars at check; no independent validation. Back up Tally before enabling posting; audit findings are facts for judgment, not conclusions; not professional/tax advice.
- Approval is mostly **in-chat/typed**, not a separate approval window: the model could relay or generate typed words; control panel posting exists but no approval PIN/external window. Per-company `ALLOW WRITES` gating and previews reduce risk, but the AI can prepare everything; safety depends on the AI not being tricked and the typed word being user-sourced.
- No GST return preparation, portal reconciliation, GSTR-2B/26AS reading or filing; no TDS return/filing; no built-in OCR—AI handles documents, scanned files cost more tokens; no portable skills/prompts; no explicit local-model support documented; no multi-user login accounts (roles only).
- Master editing/deletion not supported; sales/purchase/note alterations must be done in Tally; bulk and bank features add to the tool list when enabled; Windows only; self-update network traffic and unsigned installer; some audit checks need manual tagging (MSME/related parties) or Tally edit log; PAN needed in Tally; audit sections include "(verify)" markers where section table not confirmed.
- No public benchmarks beyond author's pilot; feature breadth is high for a 0.1 product and should be tried on a test company first.
- Control panel is a browser page for local setup/review; it can also post a group, so if someone else can reach the PC while the panel is open, they have the same writing ability as the user. No separate login/roles are stated for the panel.
- Self-update is helpful but introduces a network download path; verify the update checksum and only update while the AI app is not using the tool (README says updates happen only while not in use when automatic; panel offers manual check/update).

## Model focus and small/local-model fit

- **Any MCP client**, not Claude-only, with Claude Desktop one-click connect plus Claude Code/Antigravity. It is consciously token-light: server does maths, sends short tables, full detail to Excel; role-based tool subsets cut tool-definition tokens to about 750–1,500 per role; measured ~460-token audit answer. This suits small-context models.
- **Small-model friction:** bank statements are read page by page by the AI; scanned/photo documents cost more tokens; bulk JSON file workflow needs a client that can write files (Claude Code/Antigravity); post/alter flows involve typed confirmation words and previews; 19+ tools across features and complex report/MIS options require careful instruction. No local-model (Ollama/LM Studio) documentation or accuracy tests; a local model via a generic MCP host might work but is unverified.
- Compared with Open Tally's 12 fixed short-result tools with local-model design, LedgerGuru is similarly token-conscious and local-cache fast, but has more features/tools and relies on the AI for file reading and chat confirmations; Open Tally's approval safety is stronger.
- **Fit:** good for Windows CA practices that want a local cache, audit working papers, bank reconciliation, bulk import and per-client rules, and that accept chat-typed confirmations and an unsigned 0.1 product. Less suitable if you need out-of-band approval, Mac/Linux, local-model docs or GST portal reconciliation.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** out-of-band approval in the web page with PIN and no tool able to approve, before/after draft review with re-check and read-back, per-company Read Only / Write after Approval / Direct Write modes (compared with LedgerGuru's chat-typed `ALLOW WRITES`/words), explicit debit/credit, 12 tools with simpler onboarding, company notes accepted by the user, Beta 1 tried on real Tally; both local-first and both Windows. Open Tally is simpler and has a stronger human approval gate.
- **Where this tool is ahead / what we can learn:** offline cached SQLite database and AlterID incremental sync; month-by-month reads checked against Tally TB; broad audit checks exported to a well-designed Excel workbook; real bank-statement reconciliation workflow (matching, probable, BRS tie, learned rules); bulk import up to 2,000 via JSON; per-client rules and mapping memory; roles that cut tool definitions; Schedule III/ratios/cash flow/MIS; yearly DPDP authorisation records encrypted with Windows key; local data deletion per company; self-update with checksum; very low token use. Open Tally lacks all of these except company notes. Learnings: consider role-based tool subsets and offline cache later, monthly-small requests, Excel audit/report exports, bank reconciliation, per-client rules memory, self-update and authorisation/consent flow. Avoid copying chat-only typed confirmations as the final approval gate; keep approvals out-of-band and logged.

**Bottom line:** LedgerGuru is the most feature-complete accountant toolkit in this group for Windows — offline incremental cache, audit checks with Excel, bank reconciliation, bulk entry, per-client mapping/rules and yearly consent records — with genuinely token-light design. Its weak point is the human approval mechanism (chat-typed words rather than an external window/PIN) and its early 0.1 status. Open Tally MCP is safer and simpler to approve; LedgerGuru is the best source of ideas for offline sync, audit outputs, bank reconciliation and per-client memory.

## Sources

- [LedgerGuru GitHub README](https://github.com/mayagurutech/tallyguru) (v0.1.x, release v0.1.5 dated 19 Dec 2026), checked 1 Jan 2027
- [User guide: first company](https://github.com/mayagurutech/tallyguru/blob/main/docs/guide/02-first-company.md), [reports](https://github.com/mayagurutech/tallyguru/blob/main/docs/guide/04-reports.md), [audit](https://github.com/mayagurutech/tallyguru/blob/main/docs/guide/05-audit.md), [entries](https://github.com/mayagurutech/tallyguru/blob/main/docs/guide/06-entries.md), [bulk/bank](https://github.com/mayagurutech/tallyguru/blob/main/docs/guide/07-bulk-and-bank.md), [privacy](https://github.com/mayagurutech/tallyguru/blob/main/docs/guide/08-privacy.md), checked 1 Jan 2027
- Source tree inspection (`internal/tools`, `internal/store/store.go`, `internal/mcp`) and GitHub repository/release metadata (MIT, 0 stars, created 19 Nov 2026, latest push 19 Dec 2026), checked 1 Jan 2027
