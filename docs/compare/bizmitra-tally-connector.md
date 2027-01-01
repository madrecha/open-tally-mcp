# Bizmitra Tally Connector (for developers)

Links: [Tally Connector pricing](https://bizmitra.io/in/tally-connector/pricing) · [MCP server example](https://docs.bizmitra.io/developer/examples/mcp-server) · [developer docs](https://docs.bizmitra.io/) · checked 1 January 2027

## Overview

Bizmitra's Tally Connector (by Drushtant Infoweb Pvt Ltd, the BizMitra ERP company) is a paid REST/JSON API plus a Windows Connector App for **software developers** integrating their own product with customers' TallyPrime. It is not an MCP-native product and not a consumer AI app. Bizmitra publishes a detailed example showing how a developer can build an MCP server on top of its REST API: read vouchers and reports, and optionally post invoices after human confirmation. The Connector App runs on the customer's Windows network, reaches out to Bizmitra over HTTPS only (no port forwarding), and executes work against local Tally.

## At a glance

| Item | Detail |
|---|---|
| Type | Paid cloud API/sync connector for SaaS and software developers; MCP only via a developer-built server |
| Licence / price | Billed quarterly in advance per active production Tally company, prices exclude taxes, checked 1 Jan 2027: Starter **₹1,000/company/month** (two-way masters and vouchers, bill-wise allocations, party details, health, audit logs); Reports **₹2,500/company/month** (adds Trial Balance, P&L, Balance Sheet, Cash/Bank Book, Stock Summary; ledger statement and receivables/payables reports marked "upcoming"); Advanced **₹3,500/company/month** (adds GST GSTR-1/GSTR-3B return views, TDS reports; payroll and cost-centre capabilities "as released"/upcoming). White Label ₹25,000/application/year extra. Free sandbox; volume/enterprise quote |
| Hosting / architecture | Bizmitra cloud REST API (`/api/v1`) + Windows Connector App on customer network making outbound HTTPS only. Vouchers/masters and reports are pulled into Bizmitra; example notes the Connector App pulls enabled reports on its own schedule so report tools read from Bizmitra, with `freshness.data_as_of` |
| AI clients | Any MCP client if the developer builds and hosts the server. Example uses MCP SDK v2, stdio for Claude Desktop/Claude Code, and shows a remote Streamable HTTP pattern for the Claude API; not Claude-only |
| Tools | Not fixed by Bizmitra. The example server has 5 read tools (`tally_connection_status`, `tally_list_vouchers`, `tally_get_voucher`, `tally_find_ledger`, `tally_stock_summary`) and 1 gated write (`tally_create_invoice`, enabled only with `BIZMITRA_ENABLE_WRITES=true`) |
| Writes | Two-way sync on Starter: master pull/push, voucher pull for standard voucher types, voucher push for sales, purchase, credit/debit note, receipt, payment, contra and journal; bill-wise allocations; Sales Order live both ways, Purchase Order push upcoming. In the MCP example, writes are off by default; no built-in draft/approval queue |
| Privacy | Cloud/API layer: customer Tally data is pulled to and processed by Bizmitra's hosted service; the developer's MCP server is another processor. Connector App makes outbound connections only, but data still leaves the customer's network to Bizmitra cloud |
| Best for | Software vendors/developers who want a ready Tally sync API and are willing to build their own product/MCP layer and approval flow |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Starter: masters and standard vouchers; Reports plan adds Trial Balance, P&L, Balance Sheet, Cash/Bank Book, Stock Summary; ledger statement and receivables/payables reports marked upcoming; Advanced adds GST/TDS reports |
| Voucher write | ✅ | Push sales, purchase, credit/debit note, receipt, payment, contra, journal; bill-wise allocations and party details; MCP example gates invoice write behind an env flag |
| Master write | ✅ | Masters pull and push on Starter (standard masters); API capability list includes `pull.master`/`push.*` |
| Delete/edit | ⚠️ | Voucher push/pull and "masters pull and push" shown; delete operations are not listed on the pricing page and Tally has no undo. Verify alter/delete support in API docs |
| Approval before posting | ⚠️ | No built-in draft/approval queue documented in the Connector/API. MCP guide says the developer must require human confirmation before real writes and gates the example write tool off by default |
| Batch/approval workflow | ⚠️ | Jobs and transactions, monitoring and audit logs, async pull/push and health checks; no human approval workflow supplied for developers to use |
| GST support | ⚠️ | Advanced plan includes GST **report views** (GSTR-1 and GSTR-3B return view); no GST return preparation, filing, reconciliation or validation documented; GST report pulls |
| TDS | ✅ / ⚠️ | Advanced includes TDS reports (read); no TDS computation, returns or validation documented |
| Inventory/stock | ✅ | Stock Summary on Reports plan; stock masters/vouchers via Starter sync; no stock-item-specific write safety described |
| Bank reconciliation/statement import | ⚠️ | Cash Book/Bank Book reports on Reports plan; no bank statement import or bank reconciliation documented |
| Document/OCR capture | ❌ | Not a feature of the Connector/API |
| Audit/compliance checks | ⚠️ | Connector health, monitoring and sync audit logs; no accounting validation or statutory compliance checks beyond report views |
| Exports | ⚠️ | JSON API pulls and pulled reports; no user-facing report export UI |
| Offline/local cache | ❌ | Needs Bizmitra cloud connectivity; Connector App outbound HTTPS; reports are pulled to cloud and not a local cache |
| Multi-company | ✅ | Applications can have many customer companies, billed per active production company. The MCP example deliberately scopes one server instance to one company via env, not agent-supplied IDs |
| Multi-user/roles | ⚠️ | Developer portal accounts, app API keys and capabilities; no end-user accounting roles in the Tally Connector documented |
| Remote/phone/cloud access | ✅ | Cloud API; developer can deploy the MCP server remotely (Streamable HTTP + own auth) or locally via stdio |
| Skills/prompts | ❌ | No accounting skill files/prompts supplied; the MCP example gives guidance on writing good tool descriptions |
| Local-model support | ⚠️ | Not stated. The example runs over stdio with any MCP client, so a developer could pair it with a local client/model, but Bizmitra cloud is still required; no local model documentation |
| Privacy/no vendor cloud | ❌ | Cloud REST API and sync layer; Tally data is pulled/stored/processed by Bizmitra and by the developer's MCP server |
| Easy install for non-technical user | ❌ | Developer product: build, deploy, secure and authorise an MCP server; Connector App pairing is guided but the result is not an accountant-ready app |

## Strengths

- **Ready Tally API for developers:** normalised JSON over `/api/v1`, pairing, company health, sandbox, webhooks, audit logs and capability-based plans; avoids developer work on Tally XML/TDL and port forwarding.
- **Broad two-way voucher support** on the entry plan: standard voucher types including sales, purchase, credit/debit notes, receipts, payments, contra and journals, plus bill-wise allocations and party details.
- **Clear, capability-based pricing** per active production company, with a free sandbox and upcoming features marked honestly (not counted until released).
- **Excellent MCP example documentation:** one tool per question, reads/writes separated, trigger conditions in tool descriptions, company scoped server-side (never from a tool argument), trimmed results (drop GUIDs/alter IDs), health tool so "offline" isn't shown as zero, non-agent acknowledgement, idempotent `transaction_id` owned by server, resolve master names first, verify after write, and serialise calls because Tally is single-threaded.
- **Explicit security warnings** about public remote MCP being "a public door to the customer's books" and never letting the API key cross to the agent side.

## Limitations and risks

### Privacy and cloud risk

- **Cloud/API layer:** unlike a local MCP server, every voucher, master and report the app needs goes through Bizmitra's hosted API and is pulled/stored there. The vendor says the Connector App makes outbound HTTPS only and never opens an inbound port, which is good network hygiene, but it does not change the fact that books leave the customer's network to a vendor cloud and to the developer's own MCP server.
- **Two vendors in the path:** customer data is visible to Bizmitra (and its subprocessors) and to the application developer hosting the MCP server. Data-processing, retention, deletion and breach terms are in commercial agreements; review them before connecting real companies.
- **MCP server is yours:** if the developer hosts the MCP server remotely, they must add their own authentication and authorisation; the guide explicitly says the example is a reference, not a managed product, and remote MCP is a public door.
- **No local-only option:** Bizmitra cloud is required; Tally must be running on Windows with the Connector App online. If Bizmitra is down or the Connector is offline, sync stops.
- **No built-in accountant approval:** the API can push real vouchers; Tally has no undo. The MCP guide recommends human confirmation, health checks, duplicate prevention and read-back, but these are responsibilities of the developer's app, not enforced by the Connector.
- **GST/TDS only as report views on Advanced:** do not assume GST filing, reconciliation or validation.

### Other limitations

- **Not MCP-native:** you must write, deploy and maintain the MCP server, tools, prompts, auth and approval UI. The example is small (5 reads + 1 gated invoice write), not a product for accountants.
- **Some listed features are upcoming:** ledger statements, receivables/payables reports, payroll/PF reports, cost centres, advanced reports and Purchase Order push are marked upcoming, not included.
- **Plan gating:** reports need ₹2,500/company/month and GST/TDS report views need ₹3,500/company/month, on top of your own app costs; white label adds ₹25,000/application/year and still needs per-company subscriptions.
- **No OCR/document capture, bank statement import/reconciliation, GST sales/purchase automation, accounting validation, or skill library.**
- **MCP example limitations:** tools require exact names (though `tally_find_ledger` does substring matching); dates YYYY-MM-DD; company per server instance; no pagination beyond `limit` 25/100 and `total`; no approval queue.

## Model focus and small/local-model fit

Bizmitra is a developer integration, not an AI client product, so model focus is chosen by the developer. Its MCP guide is unusually aligned with small-model reality: "one tool per question, not one tool per endpoint", explicit trigger descriptions, narrow results, health checks and name resolution because "Tally matches names exactly". It points Claude Code/Claude Desktop at a stdio server by default and shows the Claude API remote pattern (sample model `claude-opus-5`), but the server works with any MCP client. It does not mention local models or Ollama/LM Studio; because the data path still uses Bizmitra cloud, a local model would only replace the AI client, not keep data fully local. For small models, the guide is helpful, but the developer still has to design pagination, totals and approval.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** fully local Windows app beside Tally with no vendor cloud, no REST relay, no outbound sync of books and no need to expose Tally. It is complete for accountants out of the box (12 tools, skills, approval drafts with before/after, PIN, duplicate check, re-check, read-back, log) rather than an API plus a developer example. It is free/AGPL, not priced per company/month, and handles multiple companies with per-company modes. It covers GST? Not yet (Beta 1); Bizmitra only gives GST report views on Advanced, so both have gaps there.
- **Where Bizmitra is ahead / what we can learn:** its two-way sync covers more voucher types than Open Tally MCP Beta 1, including GST-relevant sales, purchase, credit/debit notes, sales orders and (soon) purchase orders, and it exposes masters push/pull and stock summary. Its MCP guide's write-safety practices are excellent and worth learning from: health-gate before writes, server-owned idempotency `transaction_id`, explicit human confirmation, verify after write, serialise requests because Tally is single-threaded, return `freshness.data_as_of`, drop GUIDs, and never let the agent choose `company_id`. Open Tally MCP already does many of these (re-check, read-back, duplicate check, server totals, local); it could add explicit freshness timestamps, a health/status explanation tool (it has `tally_status`) and stronger per-company server-side scoping for future remote use. Bizmitra could learn from Open Tally MCP's built-in approval queue, PIN and local-only privacy.

## Bottom line

Bizmitra is a well-documented Tally sync API for software developers, with honest capability pricing and one of the best MCP security/write-safety guides found. It is not an accountant-facing product: books sync through Bizmitra's cloud, approval and hosting are the developer's job, and GST/TDS are report views on the top plan. Open Tally MCP is the complete local alternative for accountants; Bizmitra is worth studying for its write-safety and developer guidance.

## What is verified, claimed or not documented

| Item | Status |
|---|---|
| Plan prices (₹1,000/₹2,500/₹3,500 per active company/month), quarterly billing, white-label ₹25,000/application/year, free sandbox, upcoming labels | Verified on pricing page, 1 Jan 2027 |
| Starter includes two-way masters/vouchers incl. sales, purchase, credit/debit note, receipt, payment, contra, journal; Reports/Advanced gating | Verified on capability matrix |
| Connector App makes outbound HTTPS only; Tally does not need a public endpoint; REST API `/api/v1` | Verified in developer docs |
| MCP example (5 read tools + gated invoice write, env flags, scoping rules, write-safety guidance) | Verified in docs; it is an example, not a managed product |
| Data storage, retention, encryption, certifications, subprocessors for the Bizmitra cloud | Not published on pages checked; review contract/security docs |
| Alter/delete voucher support and any approval/audit workflow in the API | Not documented on pricing/examples; verify in API reference before promising |
| Validation rules Tally applies on push (GST, duplicates, numbering, read-back) | Not described; Tally has no undo—test on a copy |

## What a developer must build and check

- Write the MCP server, host it securely (or run stdio locally), add authentication/authorisation, scope one company per instance, and never let `company_id` come from the AI/model.
- Build a human confirmation step and before/after display before calling write tools; add server-owned idempotency (`transaction_id`), health checks, master name resolution, read-back/verification and retry handling.
- Keep reads first and writes off until proven; serialise requests to Tally, restrict date ranges and pagination, and cache slow-changing masters.
- Add `freshness.data_as_of` to report answers and test against Tally totals; distinguish "Connector offline" from "zero data".
- Pick the right plan: Reports (₹2,500) for financial statements/stock, Advanced (₹3,500) for GST/TDS report views; remember ledger statements/receivables reports/payroll/cost centres are marked upcoming.
- Get customer consent and a data-processing agreement covering Bizmitra cloud, your own server and any AI provider; document retention/deletion.

## Sources

- [Bizmitra Tally Connector pricing](https://bizmitra.io/in/tally-connector/pricing) (plans, capabilities, upcoming features, billing, white label, FAQ)
- [Bizmitra Docs — Build an MCP Server for TallyPrime using the Bizmitra REST API](https://docs.bizmitra.io/developer/examples/mcp-server) (architecture, example tools, company scoping, write rules, pacing, FAQ)
- [Bizmitra developer docs](https://docs.bizmitra.io/) (Connector App, API overview)
- All pages checked 1 January 2027. Prices and roadmap labels can change.
