# tallyprime-mcp (AnkushT27)

Links: [repo](https://github.com/AnkushT27/tallyprime-mcp) · [npm](https://www.npmjs.com/package/tallyprime-mcp) · [demo](https://tallyprime-mcp.pages.dev/demo.html) · checked 1 January 2027

## Overview

A free, open-source MCP server (MIT) in TypeScript/Node.js for TallyPrime. It is aimed at AI agents and accounting workflows: ledgers, vouchers, outstanding and ageing, financial reports, GST summary readiness, ledger/voucher creation with `dry_run` and idempotency, voucher alteration and cancellation, and six built-in accounting workflows distributed as MCP prompts, resources and SEP-2640 *Skills over MCP*. Version 0.3.0 is published on npm and as a Claude Desktop `.mcpb`; the project is new (created December 2026, 0 stars at check).

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community project, new in December 2026 |
| Licence / price | MIT, free (checked 1 Jan 2027) |
| Hosting / architecture | Local Node.js process beside Tally (stdio default) or opt-in Streamable HTTP bound to 127.0.0.1; optional tunnel for ChatGPT |
| AI clients | Any MCP client: Claude Desktop/Code, ChatGPT (web via tunnel), Cursor, Windsurf, VS Code, Codex; stdio or HTTP |
| Tools | 15 tools (health, discover setup, reads/reports, ledger/voucher writes, alter/cancel) |
| Writes | Read-only by default. `--allow-writes` / `TALLY_ALLOW_WRITES=true` unlocks writes; `dry_run` previews validation and exact XML |
| Privacy | Local; no cloud service, no Tally add-on/TDL. Optional tunnel/HTTP exposure for cloud clients is a privacy risk |
| Best for | Users who want a modern, well-tested open-source server with GST sales/purchase and inventory voucher support, guarded writes and skills, in Claude/Codex/Cursor workflows |

### What the six built-in workflows cover

- Daily cash and bank summary; overdue receivables follow-up with ageing and reminder drafts.
- Create a GST sales invoice with items, stock movement and bill reference.
- Monthly financial review (P&L, balance sheet, trial balance, working capital).
- GST summary and filing readiness; reconcile a party ledger.

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear/not stated

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Health, company list, setup discovery, ledger list/detail, voucher list, stock item list, outstanding receivables/payables, trial balance/P&L/balance sheet (Tally's own reports, optional exploded ledgers), bill ageing buckets, GST summary readiness. |
| Voucher write | ✅ | Create Sales, Purchase, Receipt, Payment, Journal, Contra, Credit Note, Debit Note with debit/credit lines, optional inventory lines and bill allocations. Writes off by default; `dry_run` available. |
| Master write | ⚠️ | `tally_create_ledger` with `allow_alter`; no stock-item, group, unit or other master create tool. Stock items can move via item invoices. |
| Edit existing entries | ✅ | `tally_alter_voucher` changes date/narration (lines kept) or replaces an accounting voucher's entries by Master ID/GUID. `tally_create_ledger` with `allow_alter` merges omitted fields. |
| Delete or cancel entries | ✅ | `tally_cancel_voucher` cancels by Master ID/GUID, keeps the voucher number and reverses effects; verified live against Tally. Cancel, don't delete, is deliberate. |
| Approval before posting | ⚠️ | Server is read-only until started with `--allow-writes`. Once enabled, writes post directly on tool call; `dry_run` is an optional model-chosen preview, not a mandatory human approval gate. |
| Out-of-band approval outside AI chat | ❌ | No separate approval window, token or PIN. |
| Batch / bulk workflow | ⚠️ | One voucher per `tally_create_voucher` call; the six workflow prompts can guide multiple calls, but no built-in batch review/approval queue. |
| Duplicate protection / idempotency | ✅ | `idempotency_key` stored in narration as `[ref:KEY]` and checked before import; retry returns duplicate and posts nothing. Ledger create refuses an existing ledger unless `allow_alter: true`. |
| GST sales/purchase vouchers | ✅ | Sales/Purchase item and accounting invoices with GST ledger entries; `inventory_entries` with HSN and GST rate; `gst_rate` cross-checks tax lines and warns on mismatch. Credit/Debit Notes supported. |
| GST returns / reconciliation | ⚠️ | `tally_get_gst_summary` checks GSTR-1/GSTR-3B readiness from books (outward/inward totals, rate-wise, missing GSTIN, odd tax breakups). GSTR-2B reconciliation is on the roadmap; no filing. |
| GST/TDS validation before posting | ✅ | GSTIN format check, item/godown/bill-wise validation, debit=credit in paise, max 2 decimals, ledger/parent existence with "did you mean" suggestions, GST rate vs tax lines warning. TDS ledgers are discovered only. |
| TDS computation / reports | ❌ | `tally_discover_setup` finds TDS ledgers; no TDS calculation, return or audit tool. |
| Inventory / stock support | ✅ | Stock item list with quantity/rate/value; item invoices with inventory entries move stock; no stock-item master create. |
| Bank reconciliation / statement import | ❌ | No statement import or reconciliation statement. Receipt/payment vouchers, bill allocations, bill ageing and party-ledger reconciliation workflow are supported. |
| Document / OCR capture | ❌ | No invoice/bill extraction. |
| Audit / compliance checks | ❌ | Not stated. |
| Exports | ❌ | Tools return structured text/JSON; no file/Excel/PDF export documented. |
| Offline / local cache | ❌ | Reads live Tally each time; in-process FIFO queue serialises calls. No offline copy. |
| Multi-company | ✅ | Optional `company` on every tool, `TALLY_COMPANY` default, `tally_list_companies`; clear `COMPANY_AMBIGUOUS`/`COMPANY_NOT_LOADED` errors. |
| Multi-user / roles | ❌ | No user accounts or roles. HTTP bearer token is a single shared token. |
| Remote / phone / cloud access | ⚠️ | Opt-in Streamable HTTP plus documented Cloudflare/OpenAI Secure MCP Tunnel setup for ChatGPT web; no phone UI or vendor cloud service. |
| Built-in skills / prompts | ✅ | Six workflows as MCP prompts, MCP resources, SEP-2640 skills over MCP and portable `SKILL.md` files; unit test keeps files in sync. |
| Local-model support | ⚠️ | Any stdio MCP client can connect, and results use explicit `{amount, type: "Dr"/"Cr"}`. No Ollama/LM Studio guide or test is stated. |
| Privacy / no vendor cloud | ✅ | Local default; no cloud service, relay or telemetry stated; data goes only to Tally and the chosen AI app. Optional tunnel sends data to the cloud AI provider; guidance recommends read-only and keeping server protected. |
| Easy install for non-technical user | ⚠️ | One-click `.mcpb` for Claude Desktop or `npx` one-line config; still needs Node.js 18+, Tally gateway settings and restarting the client. No web setup page or tray app. |
| Connection diagnostics | ✅ | `tally_health`, `tally_discover_setup`, clear error codes (`TALLY_UNREACHABLE`, `TALLY_TIMEOUT`, `COMPANY_NOT_LOADED`) and `/health` on HTTP. |
| Per-client rules / company notes | ⚠️ | `tally_discover_setup`/`tally://company/context` learns existing ledger conventions from Tally, but no saved notes or per-client rule memory. |
| Change log / post-write check | ⚠️ | Strict import-response checking (ERRORS, EXCEPTIONS, LINEERROR and created count); cancel verified live. No server-side change log or automatic comparison read-back stated. |

## Strengths

- Strong accounting correctness work: explicit debit/credit in the API, balances returned as `{amount, type: "Dr"/"Cr"}`, money checked in paise (avoiding floating-point rupee errors), calendar date validation, duplicate refusal and "did you mean" suggestions.
- Modern Tally gateway handling: FIFO serial request queue for Tally's single-threaded server, UTF-8/UTF-16 decoding for Indian scripts, illegal XML character cleanup, full XML escaping, correct detection of failed imports that Tally reports with `ERRORS: 0`.
- GST sales/purchase invoices with inventory lines and bill allocations (New Ref/Agst Ref/Advance/On Account, credit days), Credit/Debit Notes, voucher alter and cancel — all tested live against TallyPrime 7.2 in the project's E2E suite.
- `dry_run` plus `idempotency_key` are practical, low-friction safety tools for agents.
- Six ready-made workflows distributed four ways (SEP-2640 skills, prompts, resources, portable `SKILL.md`), so different AI clients can discover the same accounting procedure.
- Zero-config onboarding: `tally_discover_setup` learns ledger names, GST/TDS ledgers, units, godowns and voucher types; project works in Educational Mode with warnings about its date restrictions.
- Clear documentation of Tally gateway quirks and real testing; npm and one-click `.mcpb`, plus optional HTTP with bearer token, origin allow-list and request-size caps.
- Practical GST readiness checks: outward vs inward taxable values, CGST/SGST/IGST/Cess, rate-wise totals, indicative net payable, parties missing GSTIN and vouchers with missing/odd tax breakups.
- Informative Educational Mode handling: warns that vouchers only accept dates on the 1st, 2nd and 31st and report periods on other dates are silently ignored; licensed Tally accepts any date.
- Full environment-variable and CLI flag parity (`TALLY_COMPANY`, timeout, transport, port, path, auth token, origins, skills directory), useful for teams and test setups.

## Limitations and risks

### Privacy and cloud

- Local by default: runs on the same PC (or LAN) as Tally, no cloud service, relay or telemetry is stated. Books stay on the PC and Tally; a cloud AI provider still receives what the AI reads. Local models through a stdio MCP client could keep the whole path local, but local-model support is not documented.
- The optional HTTP transport and the ChatGPT guide are the privacy-sensitive part. Exposing the server through Cloudflare Tunnel or OpenAI Secure MCP Tunnel lets a cloud AI service reach Tally data (read-only is strongly advised). The ChatGPT connector UI currently supports OAuth or no auth, so the README recommends protecting the endpoint with the tunnel provider, a long random path, and keeping the server read-only.
- A bearer token is one shared secret with no user accounts, roles or per-company write limits. If write mode is enabled on an exposed endpoint, any caller with the token could post vouchers (subject to validation) — no out-of-band human approval exists.
- No telemetry was found in the documentation; the code is new and has not had an independent security audit.

### Other limits

- **Write safety depends on flags and model behaviour.** `--allow-writes` unlocks writes, and `dry_run` is optional. There is no draft inbox, approval window, PIN or per-company write permission. A model can call `tally_create_voucher` and post if it chooses not to dry-run.
- No stock-item master create/update, no delete/cancel ledger, no bank statement import/reconciliation, TDS, audit checks, document capture or exports.
- No offline cache; all reads hit live Tally. No batch endpoint.
- GSTR-2B reconciliation, e-invoice/e-way bill fields, cost centres and a Day Book are roadmap items, not present. GST summary is readiness help, not a return figure.
- Young project: 0 GitHub stars at check, created 17 December 2026, few public users; Tally.ERP 9 is untested; Educational Mode date quirks are documented.
- No desktop/web approval surface at all; the experience is MCP tools inside the AI client. Test E2E runs must use a sandbox company; the E2E suite posts and then cancels vouchers.
- GST summary is books-only readiness, not a return figure, and GSTR-2B, e-invoice/e-way bill fields and cost centres are future work. There is no TDS tool.

## Model focus and small/local-model fit

- Built for **agent-style use across MCP clients**, not Claude-only. It supports Claude, ChatGPT, Cursor, Windsurf, VS Code and Codex, with prompts/resources/skills so the model can discover procedures.
- **Small-model friendly elements:** read-only default, explicit debit/credit, server-calculated totals, clear error codes and "did you mean" suggestions, concise schema, `dry_run` to check before committing, six step-by-step workflow skills, and zero-config ledger discovery. `tally_discover_setup`/`tally://company/context` reduces guessing about ledger names.
- **Small-model risks:** 15 tools plus six workflows and HTTP options is a larger surface than Open Tally's 12; writes are not gated by a human approval inbox, so a model mistake after `--allow-writes` can post; `dry_run` relies on the model choosing it; inventory entries and bill allocations are nested structures that weaker models can get wrong.
- No local-model (Ollama/LM Studio) setup guide or test; local models would need an MCP host that launches stdio servers.
- **Fit:** good for Claude/ChatGPT/Cursor/Codex users who want modern GST/inventory writing and don't need an out-of-band human approval queue; read-only default makes it reasonable for cautious first use, but teams handling real client books should add their own review before enabling `--allow-writes`.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** default read-only/approval workflow with drafts reviewed outside the AI in the web page, approval PIN, before/after edits, re-check just before posting, read-back, duplicate compare, per-company modes, every change logged, company notes, single Windows EXE, and 12 deliberately short-result tools. Open Tally never lets the AI approve a write, whereas `tallyprime-mcp`'s safety after enabling writes relies on optional `dry_run` and model behaviour.
- **Where this tool is ahead / what we can learn:** it already supports GST sales/purchase and credit/debit notes, inventory lines, bill allocations, voucher alter and cancel, `dry_run`, idempotency keys, FIFO serialisation, strict import error parsing, SEP-2640 skills over MCP, HTTP hardening with bearer token/origin allow-list, zero-config discovery, and a live TallyPrime 7.2 E2E test suite. Open Tally's Beta 2 plan should match its GST/inventory voucher coverage and consider idempotency keys, `dry_run`, bill-allocation fields, FIFO request queueing and SEP-2640 skill packaging. Its Linux/Wine testing approach is also useful for CI.

**Bottom line:** Ankush's server is the strongest open-source contender on GST/inventory voucher mechanics and developer-grade reliability (idempotency, dry-run, alter/cancel, live tests, SEP-2640 skills), but it has no human approval inbox and is a one-person, brand-new project. Open Tally MCP wins on accountant safety and simplicity; this project shows what Beta 2 and future writes should support.

## Sources

- [GitHub repo and README](https://github.com/AnkushT27/tallyprime-mcp) (v0.3.0 README, latest push 24 Dec 2026), checked 1 Jan 2027
- [npm package](https://www.npmjs.com/package/tallyprime-mcp), [demo video](https://tallyprime-mcp.pages.dev/demo.html), license file, checked 1 Jan 2027
- GitHub repository metadata (MIT, 0 stars, created 17 Dec 2026) via GitHub API, checked 1 Jan 2027
