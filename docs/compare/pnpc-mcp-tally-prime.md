# PNPC-MCP-Tally-Prime

Links: [repo](https://github.com/lokesh-sparrow/PNPC-MCP-Tally-Prime) · [tool playbook](https://lokesh-sparrow.github.io/PNPC-MCP-Tally-Prime/tool-playbook.html) · checked 1 January 2027

## Overview

A free, open-source MCP server from PNPC Global (Lokesh Sparrow) that lets AI apps read and change
TallyPrime through its XML/HTTP gateway. It is unusually broad for a community server: 105 tools
cover reports, ledger statements, bill ageing, bank reconciliation, India GST and UAE VAT workings,
a session SQL cache and detailed voucher/master writes. It runs as a Claude Desktop extension
(`.mcpb`), a local Node process (for example OpenCode Desktop), or as a remote HTTP server for
claude.ai, ChatGPT and Grok.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open source community project |
| Licence / price | ISC (`LICENSE`, PNPC Global, 2026); free |
| Hosting / architecture | Local stdio for Claude Desktop / OpenCode Desktop; optional remote HTTP server with bearer token and OAuth login flow. Talks to Tally's XML gateway. Session-only in-memory SQL cache (PGLite). |
| AI clients | Claude Desktop (one-click `.mcpb`), OpenCode Desktop, any buildable Node MCP client; remote clients claude.ai, ChatGPT (Developer Mode), Grok via HTTPS/OAuth |
| Tools | 105: reads, 30+ write tools, context switching, SQL cache, audit, preview/confirm/health |
| Writes | Vouchers, masters, edits, deletes, cancel, undo, bulk edit, bank dates, bill settlement. A fresh `.mcpb` install is **read-only by default**; manual/HTTP setups allow writes unless configured otherwise. Preview/confirm path available, not mandatory for every write tool. |
| Privacy | Local by default with no vendor relay in stdio mode. Remote mode deliberately exposes the Tally gateway and puts a cloud-facing server in front of it. No telemetry found in the README. |
| Best for | Power users and technically comfortable accountants who want the widest Tally tool coverage, including UAE VAT, GST workings, bank reconciliation and bulk fixes, and who accept a large tool surface. |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ✅ | Trial balance, P&L, balance sheet, stock summary, ledgers/vouchers, statement of account, cash/fund flow, ratios, registers, bill ageing, outstanding, reorder status, GST/VAT liability summaries, GST return working and UAE VAT return working. |
| Voucher write | ✅ | Create/update/delete/cancel vouchers; sales, purchase, credit/debit notes, orders, quotations, delivery/receipt notes, stock journals, material in/out, rejections, physical stock, job work, payments/receipts/journals/contra. Reads back after write. |
| Master write | ✅ | Ledgers (GSTIN/PAN, address, bill-wise, credit limits), groups, stock groups/items (HSN, GST details, reverse charge, ITC eligibility), units, currencies, godowns, cost centres/categories, voucher types, bill of materials. |
| Delete/edit | ✅ | Edit vouchers in place, delete vouchers/masters, cancel, undo changes that were made through the connector (`undo_changes`). `delete_master` has no undo. |
| Approval before posting | ⚠️ | `preview_write` + single-use `confirm_write` (15-minute token) is offered, and the bundled Claude skill uses it; but individual create/update/delete tools can write directly. No separate approval screen or PIN. |
| Batch/approval workflow | ⚠️ | `create_vouchers_batch`, `edit_vouchers`, `assign_cost_centres`, `set_cost_centres_on`, `match_bank_statement` (`apply`), `settle_bills`; preview/confirm is per preview, with no queue of drafts for a human to approve in a web page. |
| GST support | ✅ | India: `get_gst_return` works out GSTR-1/GSTR-3B from invoices, compares tax ledgers, HSN summary; GST fields on ledgers and stock items; GST liability summary. UAE VAT return and VAT fields also covered. No GSTR-2B reconciliation or e-invoice/e-way bill. |
| TDS | ❌ | No TDS/TCS tools or ledger fields found in the current README or source (only GST/VAT fields). |
| Inventory/stock | ✅ | Stock items, groups, units, godowns, stock summary, reorder status, stock journals, material in/out, rejections, physical stock, job-work orders, bill of materials, inventory line SQL cache. |
| Bank reconciliation/statement import | ✅ | `get_bank_reconciliation`, `set_bank_dates` (mark cleared up to 100), `match_bank_statement` (compare statement lines, optionally apply bank dates; never posts entries). |
| Document/OCR capture | ⚠️ | No built-in OCR found. A Claude skill (`skills/tally-doc-import`) turns a folder of paperwork into a reviewed batch of vouchers using preview/confirm. |
| Audit/compliance checks | ⚠️ | `check_books` flags possible duplicates, repeated/missing numbers, missing/wrong TRNs, negative cash/bank, wrong-side balances, suspense, On Account entries, missing narrations. No statutory GST/TDS compliance toolkit. |
| Exports | ❌ | Reports return JSON/rows; no general PDF/Excel export tool stated. Audit log is JSONL. |
| Offline/local cache | ⚠️ | In-memory PGLite SQL cache for ledgers, groups, stock items, vouchers, items and ledger lines; session-only, cleared on exit. No durable offline snapshot. |
| Multi-company | ✅ | `set_company` or per-call `company`; company must already be open in Tally. Cache is not tagged by company, so re-sync after switching. |
| Multi-user/roles | ❌ | Single-user connector; remote deployment has one bearer token and OAuth login, no per-user roles or permissions described. |
| Remote/phone/cloud access | ⚠️ | Supported only by running the optional HTTP server (with bearer token/OAuth, typically behind Cloudflare Tunnel) and exposing Tally to it. This puts books behind an internet-facing service. |
| Skills/prompts | ⚠️ | Tool playbook and a Claude skill for document import; no MCP prompts advertised. |
| Local-model support | ⚠️ | OpenCode Desktop is explicitly supported and offers free models; any MCP client can run the built server. No Ollama/LM Studio guide or small-model tuning. |
| Privacy/no vendor cloud | ✅ local; ⚠️ remote | Stdio mode stays on the PC apart from the chosen AI app. No vendor cloud or telemetry stated. Remote mode opens the Tally gateway and requires secure deployment. |
| Easy install for non-technical user | ⚠️ | Claude Desktop `.mcpb` is one-click and asks for gateway URL/read-only settings. Other clients need Node build/config; remote mode and OAuth need technical setup. |

## Strengths

- Very wide verified feature set in one server: bill ageing, bank reconciliation/matching, GST and
  UAE VAT workings, stock/inventory documents, orders, job work, bulk edits and undo.
- Writes read back what Tally stored and report actual values; pre-checks and voucher-numbering
  guards are documented.
- Read-only default in the Claude Desktop `.mcpb` install, with a disabled-tools list for extra
  control.
- Audit log records every tool call, read or write, in local JSONL; health check and `list_changes`
  help review activity.
- Good documentation of Tally gotchas (auto-numbering surprises, deletion quirks, item/party reuse
  issue, gateway collision between connectors).

## Limitations and risks

- **105 tools is a lot for a model to choose from.** Small/local models can struggle with tool
  selection and long schemas; it is better suited to large cloud models.
- **Write safety is not a human-approval workflow.** Preview/confirm is optional, has no web
  approval screen, no PIN, no per-company modes or user roles. Direct write tools remain callable.
  A mistaken model call can delete masters (the README warns `delete_master` has no undo).
- **Audit retention deletes old data.** The log hard-deletes entries older than 90 days (or when it
  passes 50 MB) at start/write.
- **Privacy risk if remote mode is used.** To reach claude.ai/ChatGPT/Grok, the server must be
  reachable over HTTPS (tunnel or open port) and Tally's gateway opened on the network. The README
  advises care; a misconfigured server or token leak exposes live books. With local models the
  stdio path stays on the PC; with cloud AI apps, whatever is read still goes to that provider.
- **No TDS support** despite the breadth, and no built-in statutory compliance checking.
- Remote deployment and manual configs allow writes by default unless read-only env vars are set.

### Privacy and cloud

In the normal Claude Desktop or OpenCode setup the server runs on the PC and contacts only the
Tally address set in its config; no vendor cloud or telemetry was found. Its audit log is a local
JSONL file, but entries older than 90 days (or beyond 50 MB) are permanently deleted, so it is not
an archival record. If remote HTTP/OAuth mode is enabled, the Tally gateway must be reachable by
the cloud-facing server (often via Cloudflare Tunnel), so a server bug, token leak or weak OAuth
setup exposes live books to the internet; the operator also runs an internet-facing service with
no uptime guarantee from a vendor. Even in local mode, a cloud AI app still receives every number
and name it asks for; a local model through a supported MCP client would keep the full path on
the PC, though PNPC gives no local-model guide. Not affiliated with Tally Solutions.

## Model focus and small/local-model fit

PNPC is built primarily around Claude Desktop and large cloud assistants: 105 tools, long
descriptions and a playbook of prompts, with Claude expected to pick tools and chain calls.
OpenCode Desktop free models are supported, which helps cost, but there is no explicit
small-model optimisation. Reports are largely computed by the server, dates accept several
formats, and the SQL cache offers flexibility, but the breadth, raw SQL escape hatch and optional
TDL-style flexibility work against small local models. Open Tally MCP's deliberate 12 tools, short
results and fixed workflow are the opposite trade-off.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** mandatory human approval as a first-class web workflow
  (drafts, edit before approve, reject, re-check just before posting, PIN, per-company modes, edit
  scope, full before/after log), far smaller/safer tool surface for local models, local-only design
  with no internet-facing mode, one EXE for setup/approval/log, and clearer separation of read vs
  write. Open Tally MCP does not expose a general SQL or raw-field escape hatch that lets an AI
  bypass checks.
- **Where this tool is ahead / what we can learn:** far broader coverage — bank reconciliation
  and statement matching, bill ageing as-of any date, GST return workings, UAE VAT, bulk voucher
  edits, cancel/undo, stock documents and orders, detailed Tally-quirk documentation. The optional
  `preview_write`/`confirm_write` pattern with a single-use, expiring token and a document-import
  skill is a good model for constrained write flows, and low-level ledger fields such as GSTIN/PAN
  on masters are worth considering after Beta 2.

## Sources

- Repository and README: <https://github.com/lokesh-sparrow/PNPC-MCP-Tally-Prime> (checked 1 Jan 2027)
- Tool playbook, HTTP deployment and OAuth docs linked from the README
- `LICENSE` (ISC), `src/tools.ts` inspected for GST/TDS field coverage (1 Jan 2027)
- GitHub repository metadata (language TypeScript, created Aug 2026, last push 31 Dec 2026)
