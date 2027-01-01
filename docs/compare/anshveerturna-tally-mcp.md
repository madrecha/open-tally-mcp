# anshveerturna/tally-mcp

Links: [repo](https://github.com/anshveerturna/tally-mcp) · checked 1 January 2027

## Overview

A community TallyPrime MCP server written in TypeScript and presented as a "complete, native-level
control" ERP integration covering every functional module, from masters and vouchers to GST, TDS,
payroll, manufacturing, security and raw TDL queries. It talks to Tally's XML server on port 9000
over stdio or an Express HTTP transport (port 4000). It is a feature-breadth showcase rather than a
polished accounting product: the README claims 169+ tools, and a source check on 1 January 2027
found 209 tool registrations in 5,160 lines of tool code, with no licence file, no tests and no
access-control or approval workflow.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community project (early/individual repository) |
| Licence / price | README ends with "MIT", but GitHub finds no `LICENSE` file in the repository; legally the default is all rights reserved unless a licence file is added. Free to download. |
| Hosting / architecture | Local process; default HTTP Streamable transport on port 4000 with no authentication found in `src/index.ts`; optional stdio mode. Serial queue to Tally XML port 9000. No cloud service. |
| AI clients | Claude Desktop/CLI by stdio; any MCP StreamableHTTP client at `/mcp`; Docker option |
| Tools | README: 169+ across 16 modules. Source check: 209 `server.tool` registrations across 16 modules (masters 28, vouchers 16, orders 10, financial reports 15, inventory reports 10, outstanding 8, GST 18, TDS/TCS 12, payroll 20, manufacturing 14, banking 10, budgets 8, security 8, company 8, bulk 12, TDL query 12). |
| Writes | Create/alter/delete masters and vouchers, bulk operations. No read-only mode, preview, confirmation, approval or per-user restrictions found. HTTP mode has no auth middleware found. |
| Privacy | Local process by default, no vendor cloud or telemetry described. However, HTTP mode listens on port 4000 without authentication in the checked source, so exposing it would expose Tally data and writes. |
| Best for | Experimenters/evaluators who want a broad menu of Tally operations and can test each against a copy of their books; not a production recommendation. |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ✅ | Claimed across financial, inventory and outstanding modules; master queries; TDL query engine; caches master names for 5 minutes. Breadth is claimed in README and present as tool registration, but live correctness is not independently verified here. |
| Voucher write | ✅ | Sales, purchase, receipt, payment, journal, contra, credit/debit notes; orders, delivery/receipt notes, rejections; bulk voucher operations. |
| Master write | ✅ | Ledgers, groups, stock items/groups, units, godowns, cost centres, currencies, voucher types; bulk create/update/delete. |
| Delete/edit | ✅ | Alter/delete masters and vouchers, bulk delete. No undo or before/after record. |
| Approval before posting | ❌ | No preview-then-confirm or approval gate found in the README or source. |
| Batch/approval workflow | ⚠️ | Bulk create/update/delete tools exist, but no human batch-approval workflow or write log. |
| GST support | ⚠️ | Claims 18 GST tools: GSTR-1/2A/2B/3B, HSN, e-invoice, e-way bill, ITC, reconciliation; GSTIN/PAN/date validators. These are claims from module names/README; depth and correctness are not publicly demonstrated and no tests were found. |
| TDS | ⚠️ | Claims 12 TDS/TCS tools: computation, Forms 26Q/27Q/16, challans, PAN verification. Claimed only; not verified. |
| Inventory/stock | ✅ | 10 inventory report tools plus stock masters, orders, manufacturing/BOM/job costing claims. |
| Bank reconciliation/statement import | ⚠️ | Claims 10 banking tools including bank reconciliation, cheque register, PDC, cash position. No statement-import workflow described; claim not verified. |
| Document/OCR capture | ❌ | Not mentioned. |
| Audit/compliance checks | ⚠️ | Claims security module with users, audit trail, altered/deleted voucher logs, exceptions; that reads Tally-side logs rather than a compliance rules engine. No statutory checks described. |
| Exports | ❌ | No report export tools or file output described. |
| Offline/local cache | ⚠️ | In-memory master cache with 300 s TTL only; no durable offline data. |
| Multi-company | ✅ | `TALLY_COMPANY` optional setting and company tools; README says auto/forced company; not a full per-company mode system. |
| Multi-user/roles | ❌ | Security module reads users/audit trail from Tally, but the MCP server itself has no logins/roles. |
| Remote/phone/cloud access | ⚠️ | StreamableHTTP on port 4000, documented for remote/web clients, but no authentication found in entry point. Exposing it is a serious privacy/security risk. |
| Skills/prompts | ❌ | None described. |
| Local-model support | ❌ | Not mentioned; 100+ tools and raw TDL/SQL-like queries suit large models with big context. |
| Privacy/no vendor cloud | ⚠️ | Local by default with no vendor cloud; but unauthenticated HTTP mode and raw TDL/raw XML tool make exposure dangerous. |
| Easy install for non-technical user | ❌ | Node.js 20+, clone/npm build, edit JSON config or Docker; no installer or setup page. |

## Strengths

- Extremely wide surface: 16 modules spanning accounting, inventory, GST, TDS, payroll,
  manufacturing, budgets, security and a TDL query engine.
- Documented technical care for Tally's quirks: UTF-16LE handling for Indian languages, serial
  request queue, `EXCEPTION`/`LINEERROR` parsing, dated value parsers, Zod validation for GSTIN,
  PAN and dates.
- Optional persistent TDL file with pre-built collections for simpler/faster exports.
- Stdio and HTTP transports, plus a Dockerfile.

## Limitations and risks

- **Quality is unproven.** No test directory, CI badge or test instructions were found; the README
  is a feature list, not evidence of live verification. Treat all 200+ tools as unaudited claims.
- **Licence is ambiguous.** The README says "License: MIT" at the end, but no `LICENSE` file is
  detected by GitHub; users cannot safely rely on MIT terms until it is added.
- **No safety layer.** No read-only default, preview/confirm, approval queue, audit log or
  permissions were found. Writes, deletes and bulk deletes are directly callable by the model.
- **HTTP mode risk.** The Express server on port 4000 has no authentication middleware in the
  checked source and uses stateless transport; if exposed beyond localhost, anyone who can reach it
  can read and mutate books. Running the server at all still sends read data to whichever cloud AI
  client is connected.
- **Raw TDL/XML escape hatch.** The TDL query engine allows custom queries/functions/raw XML,
  which is powerful but hard to constrain and risky for Tally stability and data safety.
- **Huge tool count** is likely to overwhelm small/local models and inflate latency/cost.

### Privacy and cloud

The project runs locally and does not describe a vendor cloud, telemetry or remote storage, so in
stdio mode books stay on the PC and work offline beside Tally. However, the default HTTP mode
binds port 4000 with no authentication in the checked source: anyone who can reach that port can
read and mutate books through the exposed tools, and there is no audit log or retention control.
Even with local deployment, a connected cloud AI app receives whatever it reads; a local model is
possible only through a generic stdio MCP client and is not documented or tested.

## Model focus and small/local-model fit

Built for capable cloud models that can select among 169+ (actually 209) tools and handle long
schemas and raw XML/TDL. No local-model guidance, prompts, or compact result design is described.
The README explicitly targets Claude Desktop/CLI and general MCP clients, but nothing suggests
testing with small models. Its scale is the opposite of Open Tally MCP's 12-tool, server-computed
design.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** a licence file (AGPL-3.0), enforced read-only default and
  approval workflow, web page with drafts and PIN, no unauthenticated network listener, a small
  tool surface suited to local models, local-only privacy, a packaged Windows EXE, and verified
  behaviour on real TallyPrime. Open Tally MCP deliberately does not expose raw TDL or arbitrary
  XML.
- **Where this tool is ahead / what we can learn:** breadth of modules (GST returns, TDS/TCS
  forms, payroll, manufacturing, budgets, security logs, TDL queries, UTF-16LE Indian-language
  handling, serial queue). These are useful roadmap signals, but only after Open Tally MCP's
  safety and accuracy model; some overlap with Beta 2 GST plans and later reporting work.

## Sources

- Repository README: <https://github.com/anshveerturna/tally-mcp> (checked 1 Jan 2027)
- Source inspection of a shallow clone on 1 Jan 2027: `src/server.ts`, `src/index.ts`,
  `src/tools/*.ts` (16 files, 209 `server.tool` registrations, no test files found)
- GitHub repository metadata (TypeScript, 0 stars, created 3 Mar 2026, last push 7 Mar 2026, no
  licence detected)
