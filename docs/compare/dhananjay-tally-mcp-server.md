# Dhananjay Tally Prime MCP Server

Links: [repo](https://github.com/dhananjay1405/tally-mcp-server) · [download page files](https://excelkida.com/resource/tally-mcp-server-v7.17.zip) (zip / `.mcpb`) · [docs](https://github.com/dhananjay1405/tally-mcp-server/tree/main/docs) · checked 1 January 2027

## Overview

A free, open-source MCP server (MIT) written in Node.js by CA Dhananjay Gokhale. It connects AI apps to TallyPrime through Tally's built-in XML gateway (usually `localhost:9000`). It exposes **24 tools** in version 7.17 (29 December 2026): reports, ad-hoc collection queries, an in-memory SQL layer over cached results, ledger master create/update, master deletion and direct creation of Journal, Receipt, Payment and Contra vouchers. It can run locally inside Claude Desktop through a one-click `.mcpb` extension, or as a self-hosted remote web server for browser/mobile AI clients.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community project, studied by the Open Tally MCP team for its design |
| Licence / price | MIT, free (checked 1 Jan 2027) |
| Hosting / architecture | Local Node.js process next to Tally; optional self-hosted remote MCP web server (HTTPS/OAuth) |
| AI clients | Claude Desktop (one-click `.mcpb`), ChatGPT Desktop, local stdio clients; README lists Claude, ChatGPT, Gemini, Grok, Mistral, Sarvam and LM Studio locally/remote as applicable |
| Tools | 24 in version 7.17 (README text says 23; its list and `manifest.json` contain 24) |
| Writes | Direct writes on tool call. Writes are allowed by default unless `BLOCK_WRITE=1` hides write tools (Claude Desktop has a graphical toggle). No drafts or approval queue |
| Privacy | Local by default; no vendor cloud or relay. Optional remote mode exposes the server on your own HTTPS domain. `HIDE_PII=true` hides fields marked personal |
| Best for | Users/analysts who want wide report coverage plus free-form collection querying and SQL, and multi-client reach including a remote setup |

### Tools by purpose (v7.17)

- **Discovery and query:** `metadata-collection`, `metadata-fields`, `query-option-values`, `query-collection`, `query-database`, `list-master`.
- **Reports:** `chart-of-accounts`, `trial-balance`, `profit-loss`, `balance-sheet`, `stock-summary`, `ledger-balance`, `stock-item-balance`, `bills-outstanding`, `ledger-account`, `stock-item-account`.
- **Writes:** `ledger-create-update`, `delete-master`, `voucher-journal`, `voucher-receipt`, `voucher-payment`, `voucher-contra`.
- **Session:** `set-company`, `set-period`.

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear/not stated

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Trial balance, P&L, balance sheet, stock summary, chart of accounts, ledger balance, stock item balance, bills outstanding, ledger account, stock item account. |
| Voucher write | ✅ | Journal, Receipt, Payment, Contra only; one or many per call, including bank allocation details (cheque/UPI/ECS etc.). No Sales, Purchase, Credit Note or Debit Note tools. Allowed by default unless blocked. |
| Master write | ✅ | `ledger-create-update` (create/alter ledger with address and GST registration details); `delete-master` covers group, ledger, voucher type, unit, godown, stock group/item, cost category/centre, attendance type, company, currency, GSTIN and GST classification. No stock-item create/update tool is documented. |
| Edit existing entries | ⚠️ | Ledger update is explicit; the manifest says `voucher-journal` creates or updates journal vouchers. No general documented edit workflow for Receipt/Payment/Contra vouchers. |
| Delete or cancel entries | ❌ | No voucher cancel or delete tool. `delete-master` deletes masters (not vouchers) and can delete a company entry too, so use with care. |
| Approval before posting | ❌ | A write posts when the tool is called. `BLOCK_WRITE=1` removes write tools entirely (all-or-nothing), not a review queue. |
| Out-of-band approval outside AI chat | ❌ | No approval window or token. |
| Batch / bulk workflow | ✅ | Master/voucher tools accept arrays, so several records can be sent in one call. No batch review or batch file workflow. |
| Duplicate protection / idempotency | ❌ | Not stated; no `dry_run` or idempotency key documented. |
| GST sales/purchase vouchers | ❌ | No GST invoice voucher tools. Voucher GST details can be read via `query-collection`; ledger master accepts GST registration fields. |
| GST returns / reconciliation | ❌ | No GSTR-1/3B/2B preparation or reconciliation. |
| GST/TDS validation before posting | ⚠️ | Input checks: voucher lines balance, receipt/payment bank allocation sums match, cash/bank ledgers under allowed groups, voucher type parent, company is open. No GST or TDS validation. |
| TDS computation / reports | ❌ | Not stated. |
| Inventory / stock support | ⚠️ | Stock summary, stock item balance and stock item account reports; stock item list and delete. No documented stock-item create/update and no inventory lines in voucher writes. |
| Bank reconciliation / statement import | ❌ | No bank statement import or reconciliation report. Receipt/payment vouchers do support bank allocation details. |
| Document / OCR capture | ❌ | No invoice/bill extraction. |
| Audit / compliance checks | ❌ | Not stated. |
| Exports | ⚠️ | `query-database` can return results as JSON, CSV, Markdown table or TSV in the tool reply; no saved-file or Excel/PDF report export is documented. |
| Offline / local cache | ⚠️ | Report outputs are cached in an in-memory PGlite (embedded PostgreSQL) table for SQL for about 15 minutes, then dropped. Books are read live from Tally; no persistent offline copy. |
| Multi-company | ✅ | Optional `targetCompany` on most tools, `set-company`; company must already be open in Tally (validated since v7.17). |
| Multi-user / roles | ❌ | No accounts or roles. Remote mode has a single OAuth front-end password. |
| Remote / phone / cloud access | ⚠️ | Optional self-hosted Remote MCP server (Linux/Windows Server, Nginx or IIS, HTTPS certificate, OAuth login, SSH tunnel for Linux) for browser/mobile cloud AI clients; also a ChatGPT remote-tunnel guide. Not vendor-hosted. |
| Built-in skills / prompts | ❌ | Sample prompts in the README only; no MCP prompts or skill files. |
| Local-model support | ✅ | LM Studio is marked as supported locally in the README's platform table; other stdio clients can launch the Node process. No dedicated local-model guide. |
| Privacy / no vendor cloud | ✅ | Local mode talks only to Tally (localhost or a configured LAN host); no vendor cloud/relay and no telemetry found in docs/source. Optional `HIDE_PII`. Remote mode changes this risk profile (see below). |
| Easy install for non-technical user | ⚠️ | One-click `.mcpb` for Claude Desktop or zip + JSON config; needs Node.js and Tally gateway setup. Remote setup is technical and explicitly called complicated. |
| Connection diagnostics | ❌ | `set-company` now errors if a company is not open; no dedicated health-check/doctor tool. |
| Per-client rules / company notes | ❌ | Session `set-company`/`set-period` only; no saved rules or company notes. |
| Change log / post-write check | ⚠️ | Returns Tally import success/failure counts and fixed lost-connection false-success reporting in v7.17. No change log or automatic comparison read-back is documented. |

## Strengths

- Broad report and query coverage, including stock item account, stock summary, bills outstanding and chart of accounts.
- `query-collection` plus `query-database` allow analysts to pull a cached table and run SQL on it, useful for ratios, trends and custom summaries without new server tools.
- Metadata discovery tools (`metadata-collection`, `metadata-fields`, `query-option-values`, `list-master`) help an AI check valid collections, fields and master names before writing.
- Bank allocation fields in Receipt/Payment vouchers are detailed (cheque, UPI, ECS, card and reference details).
- Multiple AI clients supported; local LM Studio is listed, and the same server can be exposed to browser/mobile AI clients through your own remote deployment.
- Practical privacy switch (`HIDE_PII=true`) removes personal fields from the field list and refuses requests for them.
- One-click `.mcpb` for Claude Desktop; active changelog and developer response to bug reports.
- Versioned releases with a detailed changelog: v7.17 fixed boolean/logical parsing, optional/cancelled vouchers, Contra voucher type, company validation, unreadable control characters, lost-connection errors and PII hiding.
- Flexible voucher structures: optional vouchers, voucher numbers/narrations, Receipt/Payment bank allocations with instrument dates and UPI VPA, and Contra constrained to exactly two cash/bank lines.

## Limitations and risks

### Privacy and cloud

- The **normal local setup is local**: Node runs on your PC, reaches Tally on localhost (or a LAN host set by `TALLY_HOST`), and has no vendor cloud, relay or telemetry. An AI app using a cloud model still sends what it reads to that AI provider; with a local model such as LM Studio the path can stay on the PC.
- **Remote mode is a self-hosted exposure of Tally data.** The README's cloud setup puts the Node server behind Nginx/IIS with a domain, SSL and OAuth, with an SSH tunnel to Tally on Windows. Your books then travel over the network to whichever browser/mobile AI client you connect. The OAuth front end uses one shared `PASSWORD` (README says default is `password` — must be changed). There is no per-user account, role or change log in this server, so anyone with the password can use every enabled tool.
- The ChatGPT remote-tunnel guide uses OpenAI's tunnel client, which relays the local stdio server through cloud infrastructure. That is a cloud relay outside the vendor, and the AI provider receives whatever it calls for.
- `HIDE_PII=true` is an opt-in field filter, not full anonymisation; amounts, names of parties/ledgers and narrations can still reach the AI.

### Other limits

- **Writing is direct and irreversible from the AI side.** There is no draft, preview, approval window, `dry_run`, idempotency key or undo tool. The README's own warning on `ledger-create-update` is to back up the company first because it can modify existing ledgers. `delete-master` can delete a wide range of masters, including a company entry; there is no approval gate.
- `BLOCK_WRITE=1` is all-or-nothing (and the README says it is not applicable to Claude Desktop, which relies on its own tool switch). There is no per-company write mode.
- No GST sales/purchase, credit/debit notes, inventory lines or stock-item creation; stock is read-only plus deletion.
- No TDS, bank reconciliation, statement import, document extraction, audit checks or saved exports.
- Ad-hoc analysis depends on the model understanding SQL, table IDs and multiple steps (for example, chart of accounts before trial balance, then `query-database`). Small or weak models may struggle without guidance.
- README says "23 MCP tools", but its own list and `manifest.json` have 24; README platform/test claims are not all backed by a committed test suite. Educational Tally is discouraged because it truncates date ranges.
- Remote mode has a maintenance and security burden: domain, SSL, Nginx/IIS, OAuth refresh handling, an SSH tunnel that does not auto-reconnect by default, one Tally instance that must stay open with the company loaded, and a shared password. It is not a supported managed cloud service.
- Earlier versions had escaping and TDL expression bugs that could crash `tally.exe` (fixed in v7.9–v7.12); the project is careful now, but write tools still send XML straight into real books with no read-back comparison after write.

## Model focus and small/local-model fit

- It is **not Claude-only**: it works across Claude Desktop, ChatGPT, Cursor-style stdio clients and lists LM Studio locally, plus cloud clients via the optional remote server.
- The design is **wide and flexible rather than narrow**: 24 tools, field-metadata discovery, collection queries and raw SQL. A capable cloud model can do powerful analysis; a small local model must plan multiple calls, handle table IDs and write SQL.
- Amount conventions require care: raw tool output and voucher inputs use **negative = debit, positive = credit** (README notes this; tool descriptions tell the model to display Dr/Cr). Small models often confuse signs; Tally's debit/credit rules are exposed rather than hidden.
- No built-in prompts or skill files guide a small model through the recommended sequence. Sample prompts exist for humans.
- LM Studio is supported on paper, so a fully local setup is possible, but the task asks more of the model than Open Tally MCP's 12 short-result tools.
- **Fit:** best for a capable analyst model or a user willing to prompt SQL/chart-of-accounts steps; use `BLOCK_WRITE=1` for read-only work unless the user is ready to back up and watch every master/voucher write.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** local-only by default with no internet-facing server, a real approval workflow with drafts, before/after edits, approval PIN, re-check before posting, read-back and change log, per-company Read Only / Write after Approval / Direct Write modes, explicit debit/credit fields and server-side totals, small-model-friendly 12-tool set, company notes, and a single Windows app with tray icon and web page. It also restricts scope sharply: no arbitrary SQL, no free-form master deletion, no company-delete tool.
- **Where this tool is ahead / what we can learn:** more read depth (chart of accounts, stock item account, item balance, detailed bank allocations), an optional SQL/analytics layer on cached results, metadata discovery before writes, an explicit local-model client listing (LM Studio), optional self-hosted remote access for browser/mobile AI apps, one-click `.mcpb`, and a permissive MIT licence. Learnings for Open Tally: richer ledger/item statements can be added carefully; an advanced, opt-in analytical mode might be useful for power users; bank-allocation fields are worth supporting when receipt/payment writes are expanded; and published client-compatibility guidance helps adoption. Open Tally's AGPL-3.0 licence is more restrictive than MIT for embedding.

**Bottom line:** Dhananjay's server is a capable, maintained, broad read-and-query tool with useful metadata/SQL depth and multi-client reach, but it is a direct-write tool with no approval workflow. Open Tally MCP is narrower, safer for accountants and built for small/local models; Dhananjay's query depth and client reach are the main ideas to learn from.

## Sources

- [GitHub repo and README](https://github.com/dhananjay1405/tally-mcp-server) (version 7.17, 29 Dec 2026), [CHANGELOG](https://github.com/dhananjay1405/tally-mcp-server/blob/main/docs/CHANGELOG.md), [manifest.json](https://github.com/dhananjay1405/tally-mcp-server/blob/main/manifest.json), checked 1 Jan 2027
- [Remote setup Linux](https://github.com/dhananjay1405/tally-mcp-server/blob/main/docs/server-setup-linux.md), [Remote setup Windows Server](https://github.com/dhananjay1405/tally-mcp-server/blob/main/docs/server-setup-windows.md), [ChatGPT remote tunnel](https://github.com/dhananjay1405/tally-mcp-server/blob/main/docs/chatgpt-remote-tunnel.md), checked 1 Jan 2027
- GitHub repository metadata (152 stars, MIT, latest push 29 Dec 2026) via GitHub API, checked 1 Jan 2027
