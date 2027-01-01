# UnifiedMCP (TallyPrime / Tally)

Links: [Tally integration page](https://unifiedmcp.com/integrations/tally) · [TallyPrime integration](https://unifiedmcp.com/integrations/tallyprime) · [pricing](https://unifiedmcp.com/pricing) · [TallyPrime setup blog](https://unifiedmcp.com/blog/connect-self-hosted-tallyprime) · [FAQ](https://unifiedmcp.com/faq) · checked 1 January 2027

## Overview

UnifiedMCP is a hosted, general-purpose MCP gateway from Unified API Inc. (Unified.to). It connects 3,019+ apps to ChatGPT, Claude, Gemini, Cursor and other MCP clients through OAuth and per-app MCP servers. Its TallyPrime connector (beta) exposes 81 read/write accounting tools; the `/integrations/tally` page currently describes the **Tally.so form builder**, not TallyPrime accounting, with 11 standard and 34 optional tools for forms, submissions, employees and groups. TallyPrime is a separate integration at `/integrations/tallyprime`.

## At a glance

| Item | Detail |
|---|---|
| Type | Paid hosted MCP gateway (free tier, transparent usage pricing); generic multi-app platform |
| Licence / price | Free: $0, 2 active connections, 300 MCP tool calls/day (9,000/month), then $0.004/call ($0.002 after 100k). Starter $250/month: up to 5 active connections, 9,000 calls/month, then pay-as-you-go. Pro $2,500/month: unlimited connections, 100k calls/month, then PAYG. Enterprise custom: unlimited calls, priority support. All plans include all 3,019+ connectors. Month-to-month; prices checked 1 Jan 2027 |
| Hosting / architecture | Hosted cloud gateway; TallyPrime must answer over **HTTPS from the internet** via a reverse proxy with a trusted certificate. The blog tells users to allow UnifiedMCP's IP `44.199.69.244` in their firewall and use a separate TallyPrime user |
| AI clients | ChatGPT (Business/Enterprise/Education with developer mode for TallyPrime), Claude (custom connector), Gemini, Cursor and other MCP clients; OAuth 2.0 with PKCE (S256), 1-hour access tokens, 30-day rotating refresh tokens |
| Tools | TallyPrime: **81** tools across accounts, bills, categories, contacts, credit memos, invoices, journals, organizations, purchase orders, sales orders, transactions, trial balances, vendor credits, collections, inventories, items, locations, employees, groups and payments. Tally.so page: 11 standard + 34 optional tools (different product) |
| Writes | Read and write. The approval screen lets the user choose "Read-only" to stop changes, and share or hide names/contact details. Create/update/remove tools exist for most TallyPrime objects; `remove_*` delete tools are exposed |
| Privacy | Hosted cloud gateway. Vendor claims SOC 2 Type II certification and "never stores your data"; privacy policy says logs record server/method/status/timing (not returned data), and account/connection data is kept while active. TallyPrime endpoint must be publicly reachable, which is a major exposure risk |
| Best for | Teams already using many SaaS tools who want one hosted MCP gateway, try TallyPrime cheaply on the free tier, and can securely expose their Tally server over HTTPS |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Reads accounts, contacts, invoices, bills, journals, transactions, payments, trial balances and more. No dedicated P&L or Balance Sheet tool is listed in the 81 tools |
| Voucher write | ✅ | Create/update/remove invoices, bills, journals, credit memos, vendor credits, purchase orders, sales orders and payments. Writes exposed by default; read-only option at connection approval |
| Master write | ✅ | Create/update/remove accounts, contacts, items, categories, locations, collections (some delete tools included) |
| Delete/edit | ✅ | `update_*` and `remove_*` tools for most objects; no built-in draft step |
| Approval before posting | ❌ | No per-entry draft/approval queue documented. Only connection-level OAuth approval and a read-only/tool allow-list option |
| Batch/approval workflow | ❌ | No batch draft or accounting approval workflow documented |
| GST support | ❌ | No GST return/reconciliation/validation tools documented; `tax_number` appears on contacts |
| TDS | ❌ | Not documented |
| Inventory/stock | ✅ | Items, locations, collections read/write; inventory read-only; no stock summary/valuation report tool listed |
| Bank reconciliation/statement import | ❌ | Not documented |
| Document/OCR capture | ❌ | Not documented |
| Audit/compliance checks | ❌ | Gateway logs tool calls/status/timing; no accounting or compliance checks |
| Exports | ❌ | Tool results return to the AI; no Tally report export documented |
| Offline/local cache | ❌ | Hosted gateway queries live Tally; Tally must stay open and reachable online |
| Multi-company | ✅ | One connection is configured with a TallyPrime Server URL and Company Name; more companies need more connections or gateways (Free 2 connections, Starter 5, Pro unlimited); no consolidated reporting |
| Multi-user/roles | ✅ | Workspace roles checked on every request, tool allow-lists, access policies, DLP rules, access requests; no seat counts shown on the pricing page |
| Remote/phone/cloud access | ✅ | Hosted MCP usable from ChatGPT/Claude/Gemini anywhere; Tally server must be internet-reachable over HTTPS |
| Skills/prompts | ❌ | No Tally-specific skill files/prompts documented; tool descriptions only |
| Local-model support | ❌ | Not stated; gateway is hosted and Tally must be internet-reachable. A local model could use the remote MCP only with internet access, not end-to-end local |
| Privacy/no vendor cloud | ❌ | Hosted vendor cloud receives Tally data and stores connection details; Tally endpoint is exposed to internet traffic from the gateway IP |
| Easy install for non-technical user | ❌ | Needs Tally server/reverse proxy + valid HTTPS certificate, firewall/IP allow-list, Tally user setup, OAuth connection and (for ChatGPT) a Business/Enterprise/Education plan with developer mode |

## Strengths

- **Huge catalogue with one bill:** 3,019+ integrations, a real free tier (300 calls/day) and cheap entry compared with $99–$250/month gateways.
- **Read/write TallyPrime coverage:** unlike many read-only connectors, 81 tools include create/update/delete for invoices, bills, journals, payments, accounts, items and contacts.
- **Governance features:** tool allow-lists, read-only selection, sensitive-field removal, access policies, DLP rules and access requests; tokens are scoped and short-lived.
- **Security claims:** SOC 2 Type II, OAuth 2.0 PKCE, encryption; logs do not record returned data per privacy policy.
- **Clear setup guide** that warns TallyPrime has no password and recommends HTTPS, IP allow-listing and a separate user.

## Limitations and risks

### Privacy and cloud risk

- **Hosted gateway sees the books:** every TallyPrime query goes through UnifiedMCP's cloud and then to the AI provider. The vendor says it never stores data, but connection credentials (Tally URL/company), query logs and account data are held by the vendor, and data is necessarily processed in transit. Review its privacy policy, SOC 2 report, subprocessors, retention and breach terms; if the vendor is down or its account is breached, access and metadata are at risk.
- **Public Tally endpoint is a serious exposure:** the blog requires TallyPrime to answer over HTTPS from the internet and tells users to allow IP `44.199.69.244`. The Tally HTTP port has **no password**; if the reverse proxy, IP allow-list or Tally user restriction is misconfigured, anyone who can reach it can read or import data. Tally is also single-threaded, so broad AI queries can slow it for staff.
- **No local option:** Tally must be online and reachable from the vendor cloud; there is no local-only mode. Even with a local model you would still expose Tally to the cloud gateway.
- **Sensitive data sharing:** names, phone numbers, emails and record names are hidden unless the user chooses to share them; if shared, they go to the vendor cloud and AI provider. Read-only selection is a choice at connection time, not an approval workflow for each entry.
- **Retention/rotation:** refresh tokens rotate and last 30 days; account and connection configuration remains while the account is active. Deletion terms are in the privacy policy, not summarised on the Tally page.

### Other limitations

- **Not Tally-specific:** generic accounting/e-commerce-shaped tools include HR employees/groups, commerce collections/locations and sales orders; this is a broad API wrapper, not an accountant's workflow. Exact Tally behaviour (e.g. GST, voucher numbering, inventory lines, validation) is unverified and not described.
- **No draft/approval/PIN:** create/update/remove tools can write straight to Tally once connected; there is no before/after view, duplicate check, read-back or approval queue.
- **Tool count is high for small models:** 81 tools is far more than Open Tally MCP's 12 and includes overlapping CRUD endpoints; large cloud models are assumed.
- **No GST/TDS/bank reconciliation/OCR/reports like P&L and BS** documented in the TallyPrime tool list.
- **Plan cost jumps steeply:** Free is good for trials, but 9,000 calls/month costs $250/month on Starter; heavy use needs Pro at $2,500/month. Pay-as-you-go is available.
- **ChatGPT requirement:** TallyPrime guide says ChatGPT Business, Enterprise or Education plan with Developer mode; Free/Plus may not work for custom MCP servers.
- **The assigned `/integrations/tally` URL is not TallyPrime:** do not mistake Tally.so forms (11+34 tools) for accounting coverage; TallyPrime is `/integrations/tallyprime` (beta).

## Model focus and small/local-model fit

UnifiedMCP is built for general cloud AI assistants (ChatGPT, Claude, Gemini) and large cloud models. TallyPrime exposes 81 tools with generic CRUD names and object IDs; the model must choose the right object and tool, often chain list/get calls and handle many fields. That is a much heavier reasoning and context load than Open Tally MCP's 12 accounting tools. There is no small-model design, no short/paginated-result convention, no server-side accounting calculation beyond what the API returns, and no local/offline model support. It works with multiple MCP clients, but only over the internet through the hosted gateway.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** it runs beside Tally on the PC, with no vendor cloud and no need to expose Tally to the internet—so no public HTTPS endpoint, firewall exception or cloud gateway. Its approval workflow (draft, before/after, approve/edit/reject, PIN, re-check, duplicate check, read-back, log) protects writes instead of exposing create/update/remove directly. It provides 12 deliberately chosen accountant tools, fuzzy master search, server-calculated totals, short paginated results, explicit debit/credit, period phrases and skill files for small/local models. It is free/AGPL and installs as one Windows EXE.
- **Where UnifiedMCP is ahead / what we can learn:** the free tier and huge connector catalogue are convenient for teams that already use many SaaS apps; tool allow-lists, read-only connection choice, sensitive-field removal and access policies are useful governance patterns. Its coverage of writes across invoices, bills, sales orders, purchase orders, credit notes, items and locations is broader than Open Tally MCP Beta 1 (which is limited to journals, payments, receipts, contras, ledgers and not yet GST sales/purchase or stock items). Open Tally MCP could learn from its per-connection tool filtering/DLP controls and from its honest setup guide warning about Tally's passwordless port. UnifiedMCP could learn from Open Tally MCP's approval queue, local install and small-model tool design.

## Bottom line

UnifiedMCP is a broad, cheap-to-try hosted gateway whose TallyPrime connector has surprising write breadth (81 tools), but it asks you to expose passwordless Tally over the public internet and offers no draft/approval workflow. It is convenient for teams already using many SaaS tools; for local privacy, accountant safety and small-model accuracy, Open Tally MCP is deliberately the opposite trade-off.

## What is verified, claimed or unclear

| Item | Status |
|---|---|
| Pricing (Free 300 calls/day, Starter $250/month, Pro $2,500/month, Enterprise custom), 3,019+ connectors, PAYG rates | Verified on pricing page, 1 Jan 2027 |
| TallyPrime connector beta with 81 read/write tools | Verified on TallyPrime integration page |
| `/integrations/tally` is Tally.so forms (11 standard + 34 optional tools), not TallyPrime accounting | Verified on the integration page titles/content |
| TallyPrime needs public HTTPS endpoint, reverse proxy, firewall allow `44.199.69.244`, separate Tally user; Tally port has no password | Verified in UnifiedMCP's own setup blog |
| SOC 2 Type II and "never stores your data"; logs record method/status/timing, not returned data | Vendor claims in FAQ/privacy policy; audit report not reviewed |
| Exact accounting behaviour (voucher numbering, GST treatment, validation, duplicate prevention, audit trail) for the 81 TallyPrime write tools | Not documented; verify on a trial company |
| Hosting region, retention, subprocessors, breach notification, AI-provider training terms | Not all published on pages checked; ask sales/support for DPA and details |

## Before exposing TallyPrime

- Do **not** port-forward Tally's port 9000 directly. Use a reverse proxy with a valid public certificate, allow only UnifiedMCP's stated IP(s), and monitor access logs.
- Give the connection a separate TallyPrime user with only the access it needs, and remove it when done. Keep only the intended company open.
- Choose **Read-only** at the OAuth approval screen if you only need reading; hide names/contact details unless needed; remove write tools if your client lets you restrict them.
- Remember Tally serves requests one at a time; broad AI queries/reports can slow staff working in Tally. Test report sizes and avoid whole-year scans.
- Trial on a copy first: create, update and remove a test entry and check numbering, GST fields, duplicates and whether a retry duplicates a voucher.
- Check client requirements: ChatGPT needs Business/Enterprise/Education with developer mode for TallyPrime; Claude uses a custom connector. Confirm that disconnecting revokes tokens and what account/connection data remains.

## Sources

- [UnifiedMCP — Tally (Tally.so forms)](https://unifiedmcp.com/integrations/tally) (11 standard + 34 optional tools, read/write forms/employees/groups; checked 1 Jan 2027)
- [UnifiedMCP — TallyPrime](https://unifiedmcp.com/integrations/tallyprime) (beta, 81 tools, read/write, objects; checked 1 Jan 2027)
- [UnifiedMCP pricing](https://unifiedmcp.com/pricing) (Free/Starter/Pro/Enterprise, call limits, 3,019+ connectors, PAYG rates)
- [UnifiedMCP blog — Connect self-hosted TallyPrime to ChatGPT and Claude](https://unifiedmcp.com/blog/connect-self-hosted-tallyprime) (HTTPS requirement, IP 44.199.69.244, Tally has no password, separate Tally user, ChatGPT plan, read-only option)
- [UnifiedMCP FAQ](https://unifiedmcp.com/faq) (SOC 2 Type II claim, "never stores your data", sensitive-data removal) and [privacy policy](https://unifiedmcp.com/privacy) (logs metadata, retention)
- [UnifiedMCP MCP servers page](https://unifiedmcp.com/mcp) (OAuth/PKCE, token lifetimes)
- All pages checked 1 January 2027. Prices and tool counts can change.
