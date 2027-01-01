# TallyMCP (tallymcp.pro)

Links: [website](https://www.tallymcp.pro/) · [repo `Shivvam/tallyprimemcp`](https://github.com/Shivvam/tallyprimemcp) · [tools](https://www.tallymcp.pro/tools) · [privacy](https://www.tallymcp.pro/privacy) · checked 1 January 2027

## Overview

TallyMCP is a free, open-source (dual MIT / Apache-2.0) local app written in Rust by Shivvam, distributed through its own site as Windows MSI/portable EXE, macOS/Linux archives and a Claude Desktop `.mcpb`. It connects AI clients to TallyPrime over the local HTTP/XML gateway and advertises a wide range of read, audit, GST, bank-statement, document-extraction, export and drafting tools (35 in the README/registry, 14 visible by default; the website's tools page still says 26), grouped into toggleable toolsets. Its default `approve` mode stages voucher drafts in local files and requires a human click in a local browser approval page before commit; an optional `auto_under_limit` mode can post under configured rupee caps without a click. The project also sells optional setup/support services.

**Important verification note:** the public source at `master` (latest commit 25 December 2026) implements the core reads and the draft-voucher/approval/commit flow, but many of the newer advertised tools — audit checks, books health, receivables ageing, exports, document extraction, GSTR-2B explanations, bank voucher drafting, table import, invoice/master drafting and report packs — are **placeholders returning empty or hard-coded sample results** in the code checked. The latest release tag v1.0.1 (18 October 2026) predates much of the expanded tool list. Treat the broader tool claims as unverified until tested in your build; see Sources.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community project with optional paid setup/support services |
| Licence / price | Dual MIT OR Apache-2.0, free (checked 1 Jan 2027). Optional services (checked 1 Jan 2027): remote setup 1 PC ₹4,999 / AED 950 / OMR 95; LAN/firm up to 5 PCs ₹12,999 / AED 2,200 / OMR 220; custom reports from ₹30,000 / AED 5,500 / OMR 550 |
| Hosting / architecture | Native Rust binary on your PC, local loopback to Tally port 9000; stdio by default, Streamable HTTP opt-in; loopback companion UI on 127.0.0.1:9190 for approvals/settings |
| AI clients | Claude Desktop (`.mcpb`), Claude Code, ChatGPT/Codex, Cursor, Windsurf, Antigravity, Gemini CLI, and explicitly Ollama/LM Studio local models |
| Tools | 35 canonical tools in README/`meta.json` and 6 toolsets (14 visible by default). Website homepage says 35 while `/tools` says 26 (19 read-only + 7 draft); release tag code differs from master |
| Writes | Create-only drafts by default in `approve` mode; human approves in a separate local page; `tally_commit_draft` requires an approved draft. Optional `auto_under_limit` with per-voucher/daily rupee limits |
| Privacy | Local, zero binary telemetry, no cloud relay. Website counts anonymous download/link clicks. Optional BYOK document extraction can send files to Anthropic/OpenAI/Gemini, or use local Ollama |
| Best for | Windows/desktop users who want one small binary, broad read-only and audit aspirations, explicit local-model support, and outside-MCP approval — but who verify which tools actually work |

### Toolset mix (README / `tools/meta.json`)

- **core — 14** (the README says 14 tools are listed by default): status, companies, active company, ledgers, trial balance, Day Book, run-report packs, environment, diagnostics, audit-trail/books-health/export checks, toolsets and result paging.
- **audit — 8:** draft preview/commit, internal audit pipeline, CFO snapshot, Sections 269SS/269T/40A(3) and PF-ESI checks.
- **books — 6:** GSTR-2B mismatch explanation, receivables ageing, stock/voucher/ledger/compliance checks.
- **drafting — 4:** draft voucher, bank vouchers, invoice and master.
- **docs — 2:** document extraction and table-to-vouchers drafting.
- **insights — 1:** discard draft. Note: `src/mcp/server.rs` assigns some tools differently (for example draft tools and internal audit sit in core there), another sign of version skew.

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear/not stated/in source appears placeholder

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ⚠️ | Core reads implemented: status, companies, active company, ledgers, trial balance, Day Book, run-report packs. No explicit P&L or balance-sheet tool in the 35-tool list; several health/ageing tools are placeholders in master source. |
| Voucher write | ✅ | Core flow works in source: `tally_draft_voucher` stages Journal/Payment/Receipt/Sales/Purchase drafts with zero-balance validation; approve in local UI, then `tally_commit_draft`. Create-only. Advertised bank/invoice/table bulk draft tools are placeholders in master. |
| Master write | ⚠️ | `tally_draft_master` advertised for ledger, party, stock item, group with fuzzy duplicate protection; in master source it returns a draft ID without saving the draft, so commit would not find it. Create-only, no alter/delete. |
| Edit existing entries | ❌ | Explicitly create-only; no edit/alter of Tally entries. Undo is by a new reversing entry. |
| Delete or cancel entries | ❌ | No delete/cancel Tally tool. Draft discard (`tally_discard_draft`) only. |
| Approval before posting | ✅ | Default `approve` mode: drafts stay pending locally until human approval in loopback UI; no MCP tool approves; commit requires an approved state/content hash. Optional `auto_under_limit` can auto-approve drafts within `max_voucher_amount` and `max_daily_total` caps. |
| Out-of-band approval outside AI chat | ✅ | Separate local `127.0.0.1:9190/approve` browser page with content hash; security docs mention one-time HMAC approval token and DNS-rebinding checks. |
| Batch / bulk workflow | ⚠️ | `tally_draft_bank_vouchers` and `tally_draft_vouchers_from_table` advertise bulk drafting; master source returns zero staged/placeholder responses. Core flow is one draft at a time. |
| Duplicate protection / idempotency | ✅ | Draft must balance to zero (decimal arithmetic); write-ahead journal and idempotent commit prevent re-posting a committed draft; validator has idempotency fingerprinting; master fuzzy Jaro-Winkler duplicate check advertised but stub. |
| GST sales/purchase vouchers | ⚠️ | `tally_draft_invoice` advertises Sales/Purchase/Credit Note/Debit Note with automatic CGST/SGST/IGST splits; master handler only creates a fake draft ID without saving; generic `tally_draft_voucher` can stage a voucher type with manually supplied entries. |
| GST returns / reconciliation | ⚠️ | `tally_explain_gstr2b_mismatches` advertises matched/partial/only-in-books/only-on-portal ITC explanations, but master returns empty lists. No GSTR-1/3B/9 generation or filing. |
| GST/TDS validation before posting | ⚠️ | Core validates debits=credits and unknown ledgers return `needs_decision`; GSTIN/books/compliance checks are advertised but return placeholders/empty in master. |
| TDS computation / reports | ⚠️ | `tally_compliance_check` advertises TDS deductions/short-deduction checks; master returns empty mismatches. Audit tools for 269SS/269T/40A(3)/PF-ESI are also placeholder empty arrays in master. |
| Inventory / stock support | ⚠️ | `tally_stock_check` and stock-item draft master advertised; master stock check returns empty findings and draft master does not stage. No core stock summary tool in the 35 list. |
| Bank reconciliation / statement import | ⚠️ | `tally_draft_bank_vouchers` advertises CSV/XLSX/PDF statement drafting to Receipt/Payment/Contra with duplicate and closing-balance checks; master returns 0 staged. No BRS tool in the canonical list. |
| Document / OCR capture | ⚠️ | `tally_extract_document` advertised with BYOK providers (Anthropic, OpenAI, Gemini or Ollama) for PDF/image invoice extraction; master returns hard-coded sample `Acme Supplier` data. Cloud BYOK would send the document to that provider if implemented. |
| Audit / compliance checks | ⚠️ | Large advertised suite: internal audit S0-S9 (including Benford/cash/negative stock), CFO snapshot, audit trail, books health, stock/voucher/ledger checks, 269SS/269T/40A(3)/PF-ESI. In master these mostly return empty, fixed or hard-coded numbers (e.g. CFO snapshot fixed ₹ values). |
| Exports | ⚠️ | `tally_export_report` advertised ledgers/vouchers/outstandings/TB to CSV/XLSX; master returns `rows_exported: 0` and a placeholder path. No verified file export. |
| Offline / local cache | ⚠️ | No offline books copy; reads live Tally. Local staging/audit/result chunks are stored on disk (`get_result` pages large results); tool packs are local JSON. |
| Multi-company | ✅ | `tally_list_companies`, `tally_set_active_company`, per-company parameter; recent commit enforces per-company daily total in `auto_under_limit`. |
| Multi-user / roles | ❌ | No user accounts or roles; single local user; no role-based toolsets (toolsets are toggled by the model/user via `tally_toolsets`). |
| Remote / phone / cloud access | ⚠️ | Opt-in Streamable HTTP transport and configurable LAN Tally host; no vendor cloud/relay and no phone UI. Approval UI is loopback-only. |
| Built-in skills / prompts | ⚠️ | Bundled workflow prompts/resources (site says 6; source lists workflows such as monthly close, overdue chase, GSTR-2B triage, bank statement vouchers, bill purchase voucher, books health, internal audit, MSME 43BH). No SEP-2640/portable `SKILL.md` stated. |
| Local-model support | ✅ | Explicit Ollama and LM Studio documentation and offline profile; supported model examples include Llama 3.1 8B/70B, Qwen 2.5 Coder 32B, DeepSeek Coder V2; BYOK Ollama option. No accuracy test with local models stated. |
| Privacy / no vendor cloud | ✅ | Local loopback, zero binary telemetry, no relay; API keys in OS credential store (per changelog); local drafts/audit logs; optional BYOK extraction can call a cloud AI provider if chosen; website measures anonymous download/GitHub/blog clicks only. |
| Easy install for non-technical user | ✅ | Windows MSI per-user (no admin) or portable EXE, `.mcpb` for Claude Desktop, `tally-mcp setup` client configuration and `doctor` checks; macOS/Linux archives. Companion local UI for approvals/settings. Still terminal-based for some clients; unsigned/security checks not stated. |
| Connection diagnostics | ✅ | `tally_status`, `tally_diagnose_connection`, circuit breaker, `tally-mcp doctor` (5 checks with fix hints), error shape `{ok:0, err, fix}`. |
| Per-client rules / company notes | ❌ | No company notes or saved per-client rules documented. |
| Change log / post-write check | ⚠️ | Rotating tamper-evident JSONL audit log and write-ahead journal with crash reconciliation are implemented; commit is idempotent. No comparison read-back from Tally after posting is documented. |

## Strengths

- Small native Rust binary (site claims 1.4 MB, under 15 ms cold start, ~21 MB idle RAM, zero runtime dependencies; not independently verified) and per-user Windows installer with no admin requirement; cross-platform downloads.
- Strong default approval pattern: drafts stored locally with content hashes, separate loopback browser approval page, no MCP tool can approve, optional hard rupee caps (per voucher and daily, per company recently).
- Explicit support for local models (Ollama/LM Studio) and offline operation, with local BYOK extraction option too.
- Clear agent ergonomics: `{ok, err, fix}` errors, `detail=summary`, pagination via `tally_get_result`, toolset toggles, built-in workflow prompts, status-first guidance.
- Useful housekeeping: `tally-mcp cleanup` inventory/scrub, backups, uninstall command, OS credential store for API keys, OS-level data paths.
- Broad advertised feature set for CAs (statutory audit checks, GST 2B explanation, bank statements, exports, books health, GSTR summaries) and an independent tools registry with schema/examples.
- Permissive dual licence (MIT or Apache-2.0) and optional fixed-fee setup services for non-technical firms.
- Website offers an interactive 30-second simulator, all installer SHA-256 checksums, a client config generator and cross-client setup guides; useful for evaluating setup experience and downloads.
- Companion local UI provides approval, safety configuration and a `/approve` route with strict Host/Origin checks; safety settings live in a local config file. Docs cover Tally versions (README says tested on 7.2; site marketing claims wider 3.x–6.x compatibility, unverified here).

## Limitations and risks

### Privacy and cloud

- The native binary is local with zero telemetry and no cloud relay; it talks to Tally on loopback and to the chosen AI host. The privacy policy says the website counts anonymous `/api/download/*` hits, outbound GitHub clicks, blog clicks and inquiry submissions (with transient IPs for rate limiting); that is website analytics, not book telemetry.
- **Cloud AI host:** any cloud model/connector receives what it reads. The project also explicitly supports Ollama/LM Studio so a fully local path is possible when the client and model run locally.
- **BYOK document extraction is a potential cloud path.** If a user configures Anthropic/OpenAI/Gemini keys for `tally_extract_document`, invoice PDFs/images would go to that provider (Ollama/127.0.0.1 is also supported). The feature is a placeholder in the current master source, but when implemented the configured provider would see client documents. API keys are stored in the OS credential store per changelog.
- Local drafts, import journal, tool results, audit logs and export files remain on the PC; encryption is not stated for these files. `cleanup` and uninstall commands exist; the local companion UI binds loopback with host/CSRF/token protections per security docs.
- LAN Tally host and opt-in Streamable HTTP widen reach if configured; no per-user accounts or roles, so anyone using the session shares the same capabilities. `tally_toolsets` lets the AI change which tools are enabled.

### Other limits and reliability caveats

- **Advertised vs implemented mismatch (checked 1 Jan 2027).** In public `master`, core reads and voucher draft/approve/commit are implemented, while many advertised tools return empty/hard-coded data or do nothing (audit tools, GSTR-2B explanation, books health, ageing, exports, bank statement drafts, table import, document extraction, draft invoice/master). Some of those responses look successful (`"ok": 1`) with empty or fixed figures, which is dangerous if trusted. v1.0.1 release tag code is older/smaller than the readme; the `/tools` page says 26 tools while homepage/readme say 35. Verify every tool against a test company before relying on it.
- **Auto-under-limit bypasses human approval by design** if enabled: drafts under `max_voucher_amount` and cumulative `max_daily_total` can be auto-approved. Defaults in source are ₹1,00,000 per voucher and ₹5,00,000 daily; a model could post within those caps without a click.
- Create-only: no edit, cancel or delete in Tally; undo only via reversing entry. No batch verification; no post-write read-back. Terms such as "audit" and "Form 3CD" are analytical flags, not legal determinations; website disclaimer says so.
- No explicit P&L/balance-sheet/stock summary tools in the current 35-tool list, no TDS return computation, no GSTR-1/3B generation/filing, no offline books cache, no roles/multi-user, no documented code-signing/independent security audit. `tally_toolsets` toggling means the model can enable audit/drafting tools itself.
- Test counts vary: changelog says 19 offline tests for v1.0.0; site claims 47 passing tests. No live Tally test report or small-model accuracy results published. Single maintainer, 1 GitHub star at check, young project (created October 2026).
- Documentation and code disagree in several places: README/meta list 35 tools, `/tools` lists 26, v1.0.1 release notes/changelog stop at 1.0.0, and master has Dec 2026 commits after the Oct 2026 release. Read `CHANGELOG` and `src/mcp/server.rs` at the commit you build to know what is real.
- The approval UI and test tool paths are built as a local web server on 9190 even when unused; it is loopback/CSRF/token-protected according to docs, but users should still avoid running on shared Windows accounts. `tally_toolsets` lets the AI toggle toolsets; safety settings themselves cannot be changed through an MCP tool.

## Model focus and small/local-model fit

- **More local-model-friendly than most competitors:** explicit Ollama/LM Studio docs, offline profile, model suggestions (Llama 3.1, Qwen 2.5 Coder, DeepSeek Coder V2) and a BYOK local option. Also supports many cloud clients.
- **Small-model ergonomics:** default core set of 14 tools (not all 35 at once), short-result guidance (`detail=summary`, `limit=25`, `get_result` paging), server-side balance validation and deterministic XML builder, status-first instruction, error codes with fix hints, workflow prompts and Jaro-Winkler master duplicate protection.
- **Small-model risks:** toolsets let the agent enable many more tools; 35 tool definitions and 6 prompts can overwhelm weaker context windows; approval token flow adds multi-step choreography (draft → share approval URL → user clicks → commit with token) that a small model can mishandle; source currently returns plausible-looking empty results for stubbed audit/GST tools, which a small model may report as real findings. `auto_under_limit` means posted writes can happen without a human click. Small models may also struggle with YYYYMMDD dates and the voucher `entries` schema.
- No measurement of accuracy with 8B/larger local models is published; claims are architectural.
- **Fit:** best for technically comfortable users who want a small cross-platform binary, outside-MCP approval, Ollama/LM Studio operation and are willing to test which advertised tools actually work. Small local models can work reasonably with the 14-tool core, status/error hints and short-result paging; advanced audit/GST tools should not be trusted until implemented and verified.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** every one of its 12 tools is implemented and exercised; it does not advertise placeholder audit/GST features; local-only default with no BYOK cloud document path; approval inbox with before/after edits, approval PIN, per-company Read Only / Write after Approval / Direct Write modes, re-check before posting, read-back and full change log; duplicate compare; company notes accepted by the user; no AI-togglable toolsets or auto-post caps; single Windows EXE with tray icon/web page; small-model-friendly 12 tools and explicit debit/credit; Beta 1 checked on real Tally. TallyMCP's own readme has inconsistent tool counts and stub handlers, so trust in results is lower today.
- **Where this tool is ahead / what we can learn:** native cross-platform Rust binary with MSI/portable/`.mcpb` and tiny footprint; explicit local-model docs and Ollama/LM Studio support; toolset toggles for power users; `{ok, err, fix}` error design and result pagination; local approval outside MCP with content hashes and optional hard rupee caps; OS credential store; cleanup/uninstall hygiene; large aspirational audit/GST/export/document feature set and optional fixed-fee setup services; permissive dual licence. Learnings: document local model support explicitly; consider an opt-in advanced toolset rather than more default tools; per-voucher/daily write caps; a cleanup/inventory command; and cross-platform packaging eventually. Don't copy unverified feature claims or model-toggleable safety settings; verify real behaviour and live-Tally tests first.

**Bottom line:** TallyMCP has the best packaging and local-model story in the group on paper — tiny cross-platform Rust binary, MSI/`.mcpb`, explicit Ollama/LM Studio docs, toolset toggles, outside-MCP approval with rupee caps and strong error ergonomics. But its advertised breadth is far ahead of its verified implementation as of 1 January 2027, and its own pages disagree on tool counts. Until those tools are implemented and tested on live Tally, treat it as a good local core (reads + voucher draft/approve/commit) with promising extras, not a finished audit/GST platform.

## Sources

- [tallymcp.pro homepage](https://www.tallymcp.pro/), [tools page](https://www.tallymcp.pro/tools), [docs](https://www.tallymcp.pro/docs), [Ollama/LM Studio guide](https://www.tallymcp.pro/docs/ollama), checked 1 Jan 2027
- [Privacy policy](https://www.tallymcp.pro/privacy), [security model](https://www.tallymcp.pro/security), [services and prices](https://www.tallymcp.pro/services), checked 1 Jan 2027
- [GitHub repo and README](https://github.com/Shivvam/tallyprimemcp), [readme.md](https://github.com/Shivvam/tallyprimemcp/blob/master/readme.md), [tools/meta.json](https://github.com/Shivvam/tallyprimemcp/blob/master/tools/meta.json), [CHANGELOG](https://github.com/Shivvam/tallyprimemcp/blob/master/CHANGELOG.md), [SECURITY](https://github.com/Shivvam/tallyprimemcp/blob/master/SECURITY.md), checked 1 Jan 2027
- Source inspection of `master` at commit `d50e5ee` (25 Dec 2026): `src/mcp/server.rs`, `src/config.rs`, `src/ui/server.rs`, `src/byok/mod.rs`; release v1.0.1 tag code and release metadata (18 Oct 2026), checked 1 Jan 2027
- GitHub repository metadata (1 star, created 15 Oct 2026, MIT/Apache licence files, GitHub API licence `NOASSERTION`), checked 1 Jan 2027
