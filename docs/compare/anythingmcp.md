# AnythingMCP (TallyPrime connector)

Links: [TallyPrime connector](https://anythingmcp.com/marketplace/tallyprime) · [pricing](https://anythingmcp.com/pricing) · [Community edition](https://anythingmcp.com/community) · [GitHub](https://github.com/HelpCode-ai/anythingmcp) · checked 1 January 2027

## Overview

AnythingMCP (by helpcode.ai GmbH) is an open-source MCP gateway, sold as self-hosted Community/Enterprise and as an EU-hosted Cloud service. It bundles hundreds of connectors behind one MCP endpoint, with dashboards, credentials, roles and audit logs. Its TallyPrime connector version 1 is **read-only**: 17 tools read companies, ledgers, groups, voucher types, stock items, Trial Balance, Balance Sheet, Profit and Loss, Day Book, ledger statements and outstanding receivables/payables over Tally's XML/HTTP interface.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source self-hosted gateway + paid EU cloud; generic multi-connector platform |
| Licence / price | Community: AGPL-3.0, free for any use (including commercial) up to **3 active users**, unlimited connectors and MCP servers. Enterprise: more users, SSO, SCIM, File Search beyond trial, support on request. Cloud: Starter €19/month incl. VAT (5 connectors, 3 MCP servers, 1 user, 1 File Search folder/500 docs); Team €49/month incl. VAT (15 connectors, 10 MCP servers, up to 3 users, custom roles); Enterprise quote. 7-day free trial, no card. Prices checked 1 Jan 2027 |
| Hosting / architecture | Self-hosted on your Docker/Postgres (data stays in your network per vendor) or AnythingMCP Cloud on EU infrastructure (Frankfurt per Community page; pricing says DE/IT/FR region choice). Cloud cannot reach a private LAN Tally address directly: use self-hosted gateway on the same network or a secure tunnel/VPN |
| AI clients | Claude, ChatGPT, Copilot, Cursor, Gemini, Meta Muse and other MCP clients; gateway exposes MCP, REST and GraphQL |
| Tools | TallyPrime: **17** read-only tools. Catalog count is inconsistent across vendor pages: README says 696 catalog connectors, other repo/docs pages say 732, 995 or 1,023 adapters. Treat "696" as the README figure on 1 Jan 2027 |
| Writes | None for TallyPrime v1: "no voucher or master is created or changed." Other connectors and the generic gateway can be write-capable |
| Privacy | Self-host keeps credentials and audit logs in your own Postgres and data on your network (vendor claim); Cloud is hosted by the vendor in the EU. The AI app/provider still receives tool results |
| Best for | Teams wanting one self-hosted, auditable MCP gateway across many systems, with a read-only Tally connector and existing IT/Docker skills |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | 17 read tools: companies, ledgers, groups, voucher types, stock items, Trial Balance, Balance Sheet, P&L, Day Book, Day Book by type, ledger vouchers, bills receivable/payable, ledger/group outstandings |
| Voucher write | ❌ | Version 1 is read-only; no voucher created or changed |
| Master write | ❌ | Read-only |
| Delete/edit | ❌ | Read-only |
| Approval before posting | ❌ | No Tally writes, so no draft/approval queue; gateway has per-tool permissions and audit log |
| Batch/approval workflow | ❌ | No accountant approval workflow; every gateway tool call is audited |
| GST support | ❌ | No GST return/reconciliation/validation tool; tax ledgers may appear inside ledgers/Trial Balance |
| TDS | ❌ | Not documented |
| Inventory/stock | ✅ | `tallyprime_list_stock_items` returns stock group, unit, opening/closing quantity and value for the current period; read-only |
| Bank reconciliation/statement import | ❌ | Not documented |
| Document/OCR capture | ❌ | Not documented |
| Audit/compliance checks | ❌ | No accounting/compliance checks; gateway audit log records who called what, arguments and response |
| Exports | ⚠️ | Tool results return JSON to the AI; a dedicated Tally report export is not documented |
| Offline/local cache | ❌ | Live XML/HTTP reads; Tally must be running with the company loaded; no cache documented |
| Multi-company | ✅ | `tallyprime_list_companies` lists open companies; most tools require the exact company name; no consolidated multi-company report |
| Multi-user/roles | ✅ | RBAC, per-tool permissions and audit log; Community up to 3 active users, Cloud Starter 1 user, Team up to 3, more via Enterprise |
| Remote/phone/cloud access | ✅ | Cloud-hosted gateway, or self-hosted exposed as needed. Cloud needs a tunnel/VPN because it cannot reach LAN addresses such as 192.168.x.x |
| Skills/prompts | ⚠️ | Gateway advertises memory/skills/knowledge-graph features; no Tally-specific accounting skill files are documented; tool descriptions and setup guide only |
| Local-model support | ⚠️ | Not stated for Tally. A self-hosted gateway plus a local MCP client/local model could in principle stay on network, but this is not documented or tested by the vendor |
| Privacy/no vendor cloud | ✅ / ⚠️ | ✅ self-hosted Community/Enterprise on your own server; ❌/⚠️ AnythingMCP Cloud sends credentials and Tally request/response data through the vendor's hosted service |
| Easy install for non-technical user | ❌ | Self-host needs Docker + Postgres and setup script; Cloud is a 2-minute connector install, but Tally on a LAN still needs self-host or a secure tunnel; not an accountant's desktop EXE |

### The 17 TallyPrime tools

`tallyprime_list_companies`, `tallyprime_list_ledgers`, `tallyprime_list_ledgers_in_group`, `tallyprime_get_ledger`, `tallyprime_list_groups`, `tallyprime_list_voucher_types`, `tallyprime_list_stock_items`, `tallyprime_get_trial_balance`, `tallyprime_get_balance_sheet`, `tallyprime_get_profit_and_loss`, `tallyprime_get_day_book`, `tallyprime_get_day_book_by_type`, `tallyprime_get_ledger_vouchers`, `tallyprime_get_bills_receivable`, `tallyprime_get_bills_payable`, `tallyprime_get_ledger_outstandings`, `tallyprime_get_group_outstandings`.

## Strengths

- **Real open-source option:** AGPL-3.0, readable/forkable, free up to 3 active users including commercial use, with unlimited connectors and MCP servers. Credentials encrypted with AES-256-GCM in your own Postgres.
- **Governance built in:** RBAC, per-tool permissions, full audit log in your database, SSO/SCIM on Enterprise, DPA on paid Cloud plans.
- **Breadth without per-connector development:** one gateway for hundreds of connectors and custom REST/SOAP/GraphQL/SQL sources.
- **Safe Tally default:** read-only v1 cannot accidentally post entries; no write tools to disable.
- **Good read coverage for a generic connector:** companies, ledgers, groups, voucher types, stock item balances, TB, BS, P&L, Day Book, party statements and outstanding receivables/payables.
- **EU hosting and clear Cloud limits** (Starter €19, Team €49) with a 7-day trial.

## Limitations and risks

### Privacy and cloud risk

- **AnythingMCP Cloud is a hosted gateway:** Tally requests/responses pass through the vendor's EU cloud (credentials encrypted in its Postgres; DPA on paid plans). The vendor's privacy/compliance details and retention policies should be reviewed before real books. The AI client/provider also sees returned data.
- **Cloud cannot reach a LAN Tally:** the connector page says AnythingMCP Cloud cannot reach 192.168.x.x/10.x.x.x addresses; you must self-host on the same network or publish Tally via a secure tunnel/VPN. Publishing Tally is risky: the Tally port has **no password**, and anyone who can reach it can read or import data. Never open it to the internet without access control in front.
- **Self-host privacy is real only if you operate it:** data stays on your servers, but you own Docker/Postgres security, backups, updates, exposed endpoints, user accounts and network access. Vendor "your data never reaches our servers" is a claim about the software, not an audit.
- **Local-only end state:** self-hosted gateway plus local AI model could keep data on network, but the vendor does not document/test a local-model Tally setup, and most users will connect a cloud AI app, which receives the answers.
- **Connector counts vary widely** (696/732/995/1023), and the vendor states new connectors ship weekly; verify the Tally connector's actual tool list on your install.

### Other limitations

- **Read-only:** no voucher creation, no drafts, no approvals, no master edits; Open Tally MCP and several paid tools can prepare or post entries.
- **Generic accounting model:** Tally XML output is translated to tool rows; there is no fuzzy ledger lookup with "did you mean", no debit/credit assistant workflow, no server-curated one-call questions, no duplicate check or read-back.
- **Model must do the work:** exact company name, exact ledger/group/voucher-type names and YYYYMMDD dates are required; the model must first call `list_companies` and then copy spellings exactly. Long reports can take seconds and return large amounts of data; the guide advises keeping periods to a month.
- **No GST/TDS/bank/OCR/compliance features** for Tally.
- **Not non-technical:** self-host requires Docker, Postgres and networking; Cloud setup still needs a reachable Tally and an MCP API key.

## Model focus and small/local-model fit

AnythingMCP is a general MCP gateway, aimed at Claude, ChatGPT, Copilot, Cursor, Gemini and other clients rather than a single assistant. Its Tally connector has 17 tools (moderate compared with Open Tally MCP's 12, small compared with 100+ tool gateways), but the design is technical: the model must choose among list/get/report tools, pass exact names and dates, and handle long report payloads. There is no explicit support for small/local models, no accounting skill files and no short-result/pagination conventions documented on the Tally page. It could work with a local model if self-hosted with a local MCP client, but that is not a documented feature.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** it is accountant-specific and local: reads Tally directly, no Docker/Postgres gateway, no vendor cloud, no LAN/tunnel exposure needed. It can prepare and post entries through a real approval workflow (draft, before/after, approve/edit/reject, PIN, duplicate check, read-back, change log), and has 12 curated tools with fuzzy master search, server-calculated totals, short paginated results, explicit debit/credit, period phrases and skill prompts for small/local models. It installs as one Windows EXE and includes a web page for approvals and logs.
- **Where AnythingMCP is ahead / what we can learn:** it is genuinely open source under AGPL-3.0 with a self-host path, has strong gateway-wide RBAC/per-tool permissions/audit logs, and covers hundreds of systems in one place. Its Tally connector's read coverage (e.g. group outstandings, day book by type, stock item opening/closing values) is broader in some report directions than Open Tally MCP's current 12 tools. Open Tally MCP could learn from its per-tool permission model and audit log queryability for future multi-user/roles work, and from its explicit "Tally must be open/loaded" setup honesty. AnythingMCP could learn from Open Tally MCP's accounting UX, approval queue and local single-EXE install.

## Bottom line

AnythingMCP is the strongest open-source, self-hostable gateway option in this comparison, with sensible Tally read-only defaults and real governance. But its Tally connector cannot prepare or post entries, expects exact names/dates, and needs Docker/Postgres and care around Tally's passwordless port. It suits technical teams that want one gateway across many apps; Open Tally MCP remains the simpler, local, approval-first choice for accountants working in TallyPrime.

## What is verified, claimed or not published

| Item | Status |
|---|---|
| 17 read-only Tally tools, `TALLY_URL`, exact company/ledger names, YYYYMMDD dates, Tally must be open/loaded | Verified on marketplace page and GitHub connector docs |
| Community free up to 3 active users, AGPL-3.0, unlimited connectors, Cloud €19/€49 plans, 7-day trial | Verified on pricing/community pages, 1 Jan 2027 |
| Cloud cannot reach private LAN addresses; needs self-host on same network or secure tunnel/VPN; Tally port has no password | Verified on TallyPrime connector page |
| Encrypted credentials, full audit log, RBAC, per-tool permissions, data never reaches vendor servers (self-host) | Vendor documentation/repo; not independently tested |
| 696 connectors | README figure; other vendor pages say 732, 995 or 1,023 adapters. Treat as changing |
| Hosted Cloud retention/subprocessors/security certifications | Not reviewed beyond DPA/EU-hosting claims; ask for details |
| Local-model support with Tally | Not documented or tested |

## Before choosing self-host or Cloud

- **Tally on an office LAN:** plan for self-hosted AnythingMCP on the same network (allow the Tally host in `SSRF_ALLOWED_HOSTS`) or a properly secured VPN/tunnel. Do not open port 9000 to the internet.
- **Self-host:** you own Docker, Postgres, backups, TLS, updates and user accounts. Schedule updates and test restores; audit log lives in your database, so set retention/access rules.
- **Cloud:** EU-hosted with DPA on paid plans and 7-day trial. Check connector/MCP-server/user limits (Starter 5/3/1, Team 15/10/3) and remember Cloud still cannot reach a LAN Tally without a tunnel/self-host.
- **Local-model end-to-end:** possible in principle with self-hosted gateway + local MCP client/model, but not documented. Verify before promising it to a client; a cloud AI app will still receive returned data.
- **Before real books:** load only the company you need; test reports on one month first because long ranges can be slow and large; confirm exact names and date formats; check which update/version and connector count you actually installed.

## Sources

- [AnythingMCP — TallyPrime connector](https://anythingmcp.com/marketplace/tallyprime) (17 tools, read-only, setup, `TALLY_URL`, network warning, Tally port has no password)
- [AnythingMCP TallyPrime connector docs on GitHub](https://github.com/HelpCode-ai/anythingmcp/blob/main/docs/catalog/connectors/tallyprime.md) (full tool list)
- [AnythingMCP pricing](https://anythingmcp.com/pricing) (Cloud Starter €19, Team €49, Enterprise, 7-day trial, EU hosting, VAT incl.)
- [AnythingMCP Community edition](https://anythingmcp.com/community) (AGPL-3.0, free up to 3 active users, unlimited connectors, audit log, RBAC, Docker/Postgres, encryption)
- [AnythingMCP FAQ](https://anythingmcp.com/faq) and [GitHub README](https://github.com/HelpCode-ai/anythingmcp) (licence, 696 catalog connectors vs other counts; checked 1 Jan 2027)
- All pages checked 1 January 2027. Prices and connector counts can change.
