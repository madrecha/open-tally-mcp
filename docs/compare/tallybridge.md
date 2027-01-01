# TallyBridge

Links: [repo](https://github.com/Vege-Direc/TallyBridge) · [MCP setup guide](https://github.com/Vege-Direc/TallyBridge/blob/main/docs/mcp-setup.md) · [BI guide](https://github.com/Vege-Direc/TallyBridge/blob/main/docs/bi-integration.md) · checked 1 January 2027

## Overview

TallyBridge is a free, open-source MIT Python package (3.11+) by Vege-Direc that syncs TallyPrime data into a local DuckDB database file and exposes it to Python, AI assistants over MCP, and BI tools. Once synced, TallyPrime can be closed and queries run offline against the local database. It offers **27 read-only MCP tools** (digest, ledgers, receivables/payables, reports, GST GSTR-1/GSTR-9 and ITC reconciliation, e-invoice/e-way status, stock, cost centres, SQL query, exports and diagnostics). Write-back (create ledger, create voucher, cancel voucher) exists only in the Python API (`TALLYBRIDGE_ALLOW_WRITES=true`), with MCP exposure planned. Repo created April 2026, latest push 1 May 2026, 0 stars at check.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community Python library/MCP server, early project |
| Licence / price | MIT, free (checked 1 Jan 2027) |
| Hosting / architecture | Local Python process + local `tallybridge.duckdb` file; Tally HTTP/XML or TallyPrime 7 JSON during sync; optional local HTTP API for BI; MCP stdio (HTTP documented) |
| AI clients | Any MCP client in principle (README names Claude, Cursor, "any AI"); stdio via `tallybridge-mcp`; HTTP transport documented |
| Tools | 27 read-only MCP tools; 3 write-back functions in Python API (not yet MCP tools) |
| Writes | Off by default (`TALLYBRIDGE_ALLOW_WRITES=false`). Python API only: create ledger, create voucher, cancel voucher by GUID; optional `validate_voucher`. No approval/draft workflow |
| Privacy | Local DuckDB and local files; no vendor cloud in the default flow. Optional BI HTTP API on 127.0.0.1 (CORS `*`, optional bearer key); a Supabase cloud module is only a future stub. Local data not stated encrypted |
| Best for | Analysts/BI users and AI workflows wanting fast offline querying of a local copy, GST return data, SQL access and exports; less suitable for safe end-user posting |

### The 27 MCP tools by area

- **Business/ledger:** `get_tally_digest`, `get_ledger_balance`, `get_party_outstanding`, `get_receivables`, `get_payables`, `get_sales_summary`, `get_balance_sheet`, `get_profit_loss`, `get_ledger_account`.
- **GST/compliance data:** `get_gst_summary`, `get_gstr1`, `get_gstr9`, `reconcile_itc` (GSTR-2A), `get_einvoice_status`, `get_eway_bill_status`.
- **Inventory/cost centres/search:** `get_low_stock`, `get_stock_aging`, `get_stock_item_account`, `get_cost_center_summary`, `search_tally`.
- **Data/BI/export/audit:** `query_tally_data` (read-only SQL), `export_data`, `get_audit_log`.
- **Setup/sync diagnostics:** `get_sync_status`, `get_sync_errors`, `tally_check_connection`, `tally_setup_guide`.

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear/not stated

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | 27 tools: business digest, ledger balance, receivables/payables, party outstanding, sales summary, balance sheet, P&L, ledger account, stock low/ageing/item account, cost-centre summary, GST summary, GSTR-1, GSTR-9, ITC reconciliation, e-invoice/e-way status, search, SQL query. No dedicated trial balance/Day Book MCP tool (SQL can query tables). |
| Voucher write | ⚠️ | `create_voucher` exists in Python API only (README says MCP exposure planned); `TALLYBRIDGE_ALLOW_WRITES=true` required. Supports generic vouchers and multi-currency fields; no MCP write tool, no drafts or approval. |
| Master write | ⚠️ | `create_ledger` in Python API only; duplicate handling options `@@DUPCOMBINE`, `@@DUPMODIFY`, `@@DUPIGNORE`. No stock-item/group/unit master creation documented. |
| Edit existing entries | ❌ | No voucher alter tool; only cancel voucher by GUID in Python API. |
| Delete or cancel entries | ⚠️ | Cancel voucher by GUID via Python API with writes enabled; no MCP exposure, no delete. |
| Approval before posting | ❌ | No preview/draft/approval workflow. Writes are gated only by `TALLYBRIDGE_ALLOW_WRITES` and optional `validate_voucher`. No out-of-band human approval. |
| Out-of-band approval outside AI chat | ❌ | No approval window, token or PIN. |
| Batch / bulk workflow | ❌ | No built-in batch review/post workflow; callers can loop in Python; sync uses batches (5,000 vouchers default) and export is chunked. |
| Duplicate protection / idempotency | ⚠️ | `import_dups` options for master imports; no voucher duplicate scan or idempotency key documented; write audit log exists. |
| GST sales/purchase vouchers | ⚠️ | Generic `create_voucher` can write a Sales/Purchase voucher with supplied ledger entries (negative=debit style XML/JSON) via Python API; no GST split, item lines or MCP write tool. |
| GST returns / reconciliation | ✅ | `get_gstr1`, `get_gstr9`, `reconcile_itc` (GSTR-2A vs purchases), `get_gst_summary`; Python API also has `fetch_gstr3b` (not listed among the 27 MCP tools). Read/report data only; no filing. README says GSTR-1/3B/9 and ITC reconciliation. |
| GST/TDS validation before posting | ⚠️ | `validate_voucher` pre-write check (balance/ledger style) in Python API; no GST/TDS validation documented. |
| TDS computation / reports | ❌ | Not stated. |
| Inventory / stock support | ✅ | Stock summary in Python API, low stock, stock aging, stock item account MCP tools, `v_stock_summary` BI view, `export_data`/SQL; no stock-item master write or inventory voucher fields documented. |
| Bank reconciliation / statement import | ❌ | No bank statement import or reconciliation. |
| Document / OCR capture | ❌ | No invoice/document extraction. |
| Audit / compliance checks | ❌ | No audit/cash-limit/duplicate/compliance checks; GST/ITC/e-invoice/e-way reports only. |
| Exports | ✅ | CSV, multi-sheet Excel (extra `[excel]`), JSON with audit logging; chunked CSV export for large data; BI views; CLI export. |
| Offline / local cache | ✅ | Local DuckDB file; AlterID-based incremental sync, content-hash drift detection, `sync --watch` interval (default 5 min). TallyPrime only needs to run during sync; queries work offline. |
| Multi-company | ⚠️ | One company selected via `TALLYBRIDGE_TALLY_COMPANY` or auto-detect and one DB path per config; multiple DB files are possible manually but no multi-company switching/UI is documented. |
| Multi-user / roles | ❌ | No accounts, roles or permissions. |
| Remote / phone / cloud access | ⚠️ | Optional local BI HTTP API (`tallybridge serve`, binds 127.0.0.1:8080 by default, CORS `*` default, bearer auth if `TALLYBRIDGE_MCP_API_KEY` is set, read-only SELECT query guard); MCP HTTP transport documented but CLI `tallybridge mcp --http` currently prints "MCP HTTP server not yet implemented" in source checked. No vendor cloud/phone UI. A Supabase cloud module is a future stub only. |
| Built-in skills / prompts | ❌ | No MCP prompts or skill files; `recipes/` has four example Python scripts (daily digest, overdue receivables, GST mismatch alert, anomaly detector). |
| Local-model support | ⚠️ | Any stdio MCP client can connect in principle; no Ollama/LM Studio guide or local-model test. SQL query tool and 27-tool list demand capable reasoning. Local DuckDB is fast and offline for local models. |
| Privacy / no vendor cloud | ✅ | Default flow is local files and local Tally; no vendor cloud, relay or telemetry stated. Caveats: local DuckDB/exports unencrypted (not stated); HTTP BI/MCP endpoints need authentication/CORS tightening; cloud module is only a future stub; AI provider still receives what it reads. |
| Easy install for non-technical user | ⚠️ | `pip install tallybridge`, then CLI wizard `tallybridge setup`, `sync`, `doctor`; Python 3.11+ and terminal required; manual JSON for Claude Desktop; no GUI installer/tray app; BI tools need separate drivers. |
| Connection diagnostics | ✅ | `tallybridge doctor`, `tally_check_connection`, `tally_setup_guide`, `get_sync_status`, `get_sync_errors`, CLI `status`, auto-detect Tally version. |
| Per-client rules / company notes | ❌ | No rules memory or company notes; configuration is one company/database file. |
| Change log / post-write check | ⚠️ | Write operations logged automatically and readable via `get_audit_log`; exports logged; no approval log, read-back verification or write-log UI documented. |

## Strengths

- **Offline-first local DuckDB cache** with AlterID incremental sync and content-hash drift detection; Tally can be closed after sync, making queries fast and repeatable. `sync --watch` supports periodic local refresh.
- **27 read-only MCP tools** covering business digest, party outstanding, BS/P&L/ledger, stock, cost centres, GST GSTR-1/GSTR-9 and ITC reconciliation (GSTR-2A), e-invoice IRN coverage and e-way bill status — the widest GST/return-adjacent read set among the local open-source tools reviewed.
- **Analyst/BI friendly:** custom read-only SQL tool, local HTTP SQL API, five pre-built DuckDB views for Power BI/Metabase/Superset/Excel, CSV/Excel/JSON exports with audit logging and chunked large exports.
- **Multi-edition compatibility:** TallyPrime 7.0+ JSON/JSONEx auto-detection, TallyPrime 4/1–3 XML, Tally.ERP 9 best-effort XML fallback; TallyPrime only needs to run during sync.
- **Python API** for programmatic summaries, validation and write-back (create ledger/voucher, cancel voucher) with `allow_writes` off by default and import duplicate controls.
- Setup wizard, doctor, sync status/errors and mock-server test suite; MIT; works on Windows/Linux/macOS where Python runs (no Tally needed for tests).
- Four ready Python recipes (daily digest, overdue receivables, GST mismatch alert, anomaly detector) show the query API in real workflows; optional extras keep install light (`[excel]`, `[serve]`).
- Export chunking and query TTL/slow-query logging help with large datasets; BI views give analytics tools a stable read-only interface.
- Local schema/version auto-detection covers TallyPrime 7 JSON, older XML and Tally.ERP 9 fallback, useful in mixed offices.

## Limitations and risks

### Privacy and cloud

- **No vendor cloud in the default path.** Sync reads Tally over localhost/configured host into a local DuckDB file; no SaaS, relay or telemetry is stated, and the optional Supabase cloud module is only a one-line future stub with no implementation. A user can pair it with a local model through an MCP host for an all-local path.
- **The local database and exports are a full copy of the books.** `tallybridge.duckdb`, CSV/Excel/JSON exports and audit logs stay on disk; encryption is not stated, and chunked exports can create large files. Access control is whatever OS file permissions you set.
- **Optional HTTP surfaces need care.** `tallybridge serve` runs a read-only SQL API on 127.0.0.1:8080 by default with CORS `*` (configurable via `TALLYBRIDGE_CORS_ORIGINS`) and bearer auth only if `TALLYBRIDGE_MCP_API_KEY` is configured; the `/query` endpoint runs SELECTs with dangerous DuckDB function patterns blocked, but it can read all cached tables. MCP HTTP transport documentation also warns to set an API key; source CLI `--http` says the MCP HTTP server is not yet implemented. Do not expose either endpoint to a network without authentication/firewall.
- Cloud AI clients receive whatever tools return (ledgers, vouchers via SQL/ledger account, GST, stock); `query_tally_data` and `export_data` can return broad raw data if the model asks. No redaction/masking feature is documented. Data retention/deletion is manual (delete DB/exports/logs).
- README claims "27 MCP tools" and HTTP transport/serve features; source checked shows the BI `serve` endpoint implemented, but the MCP CLI `--http` flag is a placeholder message, and `fetch_gstr3b` is only in the Python API, not in the MCP list. Plan based on what your version exposes.

### Other limits

- **Writes are developer-only and unguarded by human approval.** No MCP write tools yet; Python `create_voucher`/`create_ledger`/cancel voucher run directly once `TALLYBRIDGE_ALLOW_WRITES=true`, with optional validation and no preview, approval, PIN, change review or undo. Duplicate vouchers are not checked; master import duplicate mode is manual. Cancel is by GUID; no voucher edit.
- No TDS, bank reconciliation/statement import, document OCR, audit/compliance checks (beyond GST/e-invoice/e-way data), offline write queue, roles, multi-user, multi-company switching, skills/prompts or built-in masking.
- Exact debit/credit handling: voucher API examples use signed amounts (negative = debit); public MCP outputs/reports may carry Tally values; no explicit debit/credit public tool schema documented for writes (Python only).
- Early/stale risk: created 25 April 2026, latest push 1 May 2026, 0 stars at check; README is ahead of code in places; no live real-Tally test report in README (tests use a mock HTTP server); no security audit or code-signing (Python package).
- GST returns are data extraction/readiness helpers, not filing; ITC reconciliation is against GSTR-2A per README, not 2B; verify output figures against Tally/portal.
- No trial balance or Day Book MCP tool, no voucher search MCP tool; users need `query_tally_data`/SQL or Python for many ad-hoc questions. No skills/prompts, no masking, no user-friendly installer.
- No automatic update mechanism or data-retention policy documented; backups of `tallybridge.duckdb` and exports are the user's responsibility. The repo is early/stale (last push 1 May 2026, 0 stars) and its automated tests use a mock HTTP server rather than a live Tally report.
- `tallybridge sync --watch` keeps Tally open/refreshing every 5 minutes by default; offline use requires a previous completed sync and sync status/error checks.

## Model focus and small/local-model fit

- **Any MCP client in principle**, not Claude-only; offline local DuckDB makes queries fast. No explicit Ollama/LM Studio documentation; local models could connect via an MCP host.
- **Model-demanding aspects:** 27 tools plus a free-form SQL tool (`query_tally_data`); models must pick correct tables/columns or use the right report tool. No built-in prompts/skills to teach procedure. Results may be large; no `detail=summary`/pagination guidance documented; models with SQL skill (cloud or coder models) do best. No auto write tools in MCP yet, so a small model cannot accidentally post through MCP in this version; that safety is due to missing feature, not a designed approval gate.
- **Small-model-friendly aspects:** server-side digest/report tools, offline cache speed, explicit tool schemas with date parameters, read-only MCP surface. Not designed specifically for small local models like Open Tally.
- **Fit:** good for data analysts, Python developers and BI teams who want an offline local copy, SQL, GST return data and exports; the MCP side is read-only in the current version. Not a fit for accountants who need a guided, approval-safe voucher workflow or GST sales/purchase entry.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** designed approval workflow (drafts in web page, before/after, approval PIN, re-check, read-back, log, per-company modes), no model-accessible writes without approval, explicit debit/credit fields, 12 short-result tools, local-only default with no HTTP/BI surface, company notes, Windows app/tray; Open Tally also avoids exposing raw SQL/all-table access by default. TallyBridge's write path is Python-API-only and unapproved; its HTTP/BI surfaces need manual hardening.
- **Where this tool is ahead / what we can learn:** offline DuckDB cache with AlterID incremental sync (huge speed/availability benefit), custom SQL analytics and BI views, GSTR-1/GSTR-9/ITC/e-invoice/e-way read coverage, CSV/Excel/JSON export with audit log, multi-edition Tally support including TallyPrime 7 JSON and Tally.ERP 9 fallback, setup wizard/doctor, read-only HTTP API with SQL blocklist, and a clean Python API for automation. Open Tally lacks offline cache, GST reports/exports (Beta 2 partial) and BI integration. Learnings: consider an offline local cache later (carefully encrypted and access-controlled), export/report packs for accountants, GSTR/e-invoice read tools, diagnostic/setup CLI, and multi-version compatibility. Do not copy unauthenticated/local-open HTTP surfaces or unapproved write-back; if Open Tally adds exports, keep files local with clear retention.

**Bottom line:** TallyBridge is a solid offline-cache and analytics toolkit with unusually broad GST/e-invoice/BI read coverage, but it is an early library-first project: writes are Python-API-only and unapproved, MCP has no write tools, HTTP surfaces need hardening, and README claims run ahead of code. It is the best reference for offline sync and BI/export ideas; Open Tally MCP remains the safer accountant-facing write workflow.

## Sources

- [TallyBridge GitHub README](https://github.com/Vege-Direc/TallyBridge) (checked 1 Jan 2027; repo created 25 Apr 2026, latest push 1 May 2026)
- [MCP setup guide](https://github.com/Vege-Direc/TallyBridge/blob/main/docs/mcp-setup.md), [BI integration guide](https://github.com/Vege-Direc/TallyBridge/blob/main/docs/bi-integration.md), [Tally setup guide](https://github.com/Vege-Direc/TallyBridge/blob/main/docs/tally-setup.md), checked 1 Jan 2027
- Source inspection: `src/tallybridge/serve.py`, `cli.py`, `mcp/sdk_server.py`, `cloud/supabase.py`, `connection.py` (master, May 2026), checked 1 Jan 2027
- GitHub repository metadata (MIT, 0 stars, Python, latest push 1 May 2026, created 25 Apr 2026) via GitHub API, checked 1 Jan 2027
