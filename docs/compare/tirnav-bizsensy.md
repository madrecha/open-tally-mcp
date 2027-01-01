# Tally MCP Server by Tirnav Solutions (BizSensy)

Links: [Tirnav product page](https://www.tirnav.com/products/tally-mcp-server) · [BizSensy pricing](https://bizsensy.com/pricing/) · [BizSensy privacy](https://bizsensy.com/privacy/) · checked 1 January 2027

## Overview

Tally MCP Server is an independent hosted MCP product by Tirnav Solutions Private Limited, sold on its BizSensy platform (Tally online 24x7, e-commerce accounting and WhatsApp add-on). It connects TallyPrime Silver/Gold or Tally.ERP 9 to Claude, ChatGPT, Claude Code, Copilot or any MCP-compatible client. A small Windows app called Tally Sync runs on the Tally PC, makes only outbound HTTPS connections (no open ports or VPN), and keeps a synced copy of the chosen books on servers in India. The MCP server runs on a dedicated URL with OAuth 2.1 sign-in, hosted by Tirnav or on your own server; Enterprise offers on-premises or dedicated hosting.

Access is controlled by roles per company (Owner, Accountant, Viewer, AI only, Data entry, or custom), so both people and their AI assistants see only what the role allows. The MCP offers **18 read tools and 6 write tools**; writes need explicit permission and can be switched off server-wide or on a Tally Sync computer. A browser console shows the same data as the AI (ledgers, vouchers, stock, voucher detail with GST and payment status). Basic reports (ledger balances/statements, day book, voucher registers, trial balance) answer from the synced copy even when Tally is closed; P&L, balance sheet, outstanding bills, stock and all writes still read Tally live, so Tally and Tally Sync must be running for those.

## At a glance

| Item | Detail |
|---|---|
| Type | Paid hosted MCP + Tally console + optional e-commerce accounting; proprietary, independent of Tally |
| Licence / price (checked 1 Jan 2027) | Prices in INR before 18% GST, launch pricing until 31 March 2027. Core: ₹600/month or ₹5,999/year — 1 Tally licence (up to 25 companies), 2 users, 2 AI connections, operations, bank reconciliation and receipts against bills, console, roles, activity log. Core + E-commerce: ₹1,200/month or ₹11,999/year — 3 users, 5 AI connections, marketplace accounting. Business: ₹1,999/month or ₹19,990/year — 2 Tally licences, 10 users, 20 AI connections. Enterprise: quoted, on-prem/dedicated. Extra user ₹1,800/year, extra Tally licence ₹5,000/year, extra marketplace account ₹2,000/year, extra 5,000 orders ₹3,000/year, WhatsApp add-on ₹5,999/year (not in trial). 14-day free trial, no card (one Tally company with history, 2 users, 1 AI connection, marketplace sales up to 2 accounts) |
| Hosting / architecture | Synced copy on vendor servers in India; hosted MCP over HTTPS with OAuth 2.1 on your own domain (or own server); Windows Tally Sync app outbound-only; browser console; some reports read Tally live; Enterprise on-prem/dedicated |
| AI clients | Claude (claude.ai and Claude Desktop), ChatGPT, Claude Code, Microsoft Copilot, custom MCP clients; MCP over HTTPS with OAuth 2.1 |
| Tools | 18 read tools + 6 write tools (24). Reads: `trial-balance`, `profit-loss`, `balance-sheet`, `chart-of-accounts`, `ledger-balance`, `ledger-account`, `bills-outstanding`, `bills-aging`, `day-book`, `voucher-register`, `stock-summary`, `stock-item-balance`, `stock-item-account`, `list-master`, `query-database`, `metadata-collection`, `metadata-fields`, `query-option-values`. Writes: `ledger-create-update`, `inventory-master-create-update`, `purchase-invoice-import`, `inventory-invoice-import`, `stock-journal-import`, `delete-master` |
| Writes | Permission-based, off unless a role grants each write tool; server-wide and Tally Sync kill switches. Creates/updates ledgers and stock masters, imports service/expense and inventory purchase/sales invoices, stock journal transfers, delete master (not in any built-in role). No voucher edit/delete or generic journal/receipt/payment tools on the MCP list; console Operations covers sales orders, invoices, credit/debit notes, purchase bills |
| Privacy | Copies books to vendor cloud in India; workspace isolated at database level; data encrypted in transit and "protected at rest" (technical details not published); hash-chained append-only activity log without report contents or credentials; AI provider receives what role/connection allows when asked; website uses Google Analytics, Clarity and Meta Pixel |
| Best for | Growing businesses, CA firms and teams that want a hosted MCP with per-company roles, an audit log, a browser console and optional marketplace accounting, and accept a vendor cloud copy of books |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ✅ | 18 read tools cover trial balance, P&L, balance sheet, chart of accounts, ledger balances/statements, outstanding bills and ageing, day book, voucher register, stock summary/item balance/item account, master list, SQL over fetched results (`query-database`), collection metadata/fields/option values; browser console adds voucher detail with GST/payment status |
| Voucher write | ✅ | MCP imports purchase/expense invoices (`purchase-invoice-import`), stock purchase and sales invoices (`inventory-invoice-import`) and stock transfers (`stock-journal-import`); console Operations on Core covers sales orders, invoices, credit/debit notes, purchase bills. No generic journal/receipt/payment/contra MCP tool listed |
| Master write | ✅ | `ledger-create-update` and `inventory-master-create-update` (stock items, groups, units, godowns); `delete-master` exists but is in no built-in role |
| Delete/edit | ⚠️ | Masters can be updated; `delete-master` exists with special permission; no voucher edit/delete tools listed. Marketplace imports can be rolled back if wrong |
| Approval before posting | ⚠️ | Each MCP write needs its own permission in the person's role; writes can be disabled server-wide or on the Tally Sync computer. A per-entry preview/approval queue for MCP writes is not documented. Marketplace imports have dry-run, sample, approval and rollback |
| Batch/approval workflow | ⚠️ | Marketplace bulk imports have validation, sample-first, approval by someone with approval rights and rollback; roles and time-limited access exist. Approval workflow for MCP invoice imports is not documented |
| GST sales/purchase entry | ✅ | Marketplace reports become GST-ready sales/credit-note vouchers on Core + E-commerce; MCP can import purchase/expense and stock purchase/sales invoices; GST rates, place of supply, ledgers and TCS handled in marketplace flow |
| GST returns/reconciliation | ⚠️ | BizSensy pricing says "GST returns and 2B reconciliation are in pilot: ask us to switch them on." Not a shipped public feature at check |
| GST/accounting validation | ✅ | Marketplace imports check place of supply against PIN and tax, GST rate against tax, SKU mapping, missing ledgers; dry run on Tally, sample first, import can be rolled back. Validation detail for generic MCP invoice imports is not published |
| TDS | ⚠️ | TCS/TDS worked out in marketplace flows (Amazon/Flipkart; optional Flipkart TDS journal); no general TDS compliance check or TDS return feature for Tally books |
| Inventory/stock | ✅ | Stock summary, item balance/statement, inventory master create/update, stock journal transfers between godowns; marketplace FBA stock/transfers on e-commerce plan |
| Bank reconciliation/statement import | ✅ | Core includes "bank reconciliation and receipts against bills" (console per pricing page) and marketplace settlement reconciliation order-by-order against bank. No bank statement PDF/Excel import or OCR stated |
| Document/OCR capture | ❌ | No bill photo/OCR. Marketplace reports are uploaded as Excel/CSV seller reports, not documents read by AI |
| Audit/compliance checks | ⚠️ | Tamper-evident append-only hash-chained activity log of sign-ins, admin changes and every AI tool call (no report contents/credentials); GST checks in marketplace imports; GST returns/2B still pilot. No statutory audit/compliance suite |
| Exports | ⚠️ | Voucher register can filter, choose columns and export; Amazon monthly fee invoices can be downloaded for Excel. Exact formats and full report exports are not published |
| Offline/local cache | ⚠️ | Sync copy answers ledger balances/statements, day book, voucher registers and trial balance when Tally is closed; P&L, balance sheet, outstanding bills, stock and writes still need Tally running. Copy is in vendor cloud, not local/offline |
| Multi-company | ✅ | One Tally licence covers all its companies (up to 25); one workspace holds multiple companies; role per company per person; Business has 2 Tally licences; group/CA use supported |
| Multi-user/roles | ✅ | Built-in roles Owner, Accountant, Viewer, AI only, Data entry, or custom; a person can hold a different role in each company; their AI gets the same access; end dates, network rules, individual sign-in (email/Google), admin console network limits; server and Tally Sync write blocks |
| Remote/phone/cloud access | ✅ | Hosted MCP URL with OAuth 2.1 works from any device; browser console ("Tally books online 24x7") on phone/laptop; no VPN or inbound port |
| Skills/prompts | ❌ | No installable skills or prompt packs stated |
| Local-model support | ❌ | Hosted cloud MCP over HTTPS; no local model/offline option advertised. Copilot, Claude, ChatGPT and Claude Code are the named clients |
| Privacy/no vendor cloud | ❌ | Books are synced to vendor servers in India; vendor cloud copy; data "protected at rest" without published encryption/key details; website uses GA/Clarity/Meta Pixel; AI provider receives what it reads |
| Easy install for non-technical user | ✅ | Install Tally Sync, pair with one-time code, link companies, add MCP URL and sign in with OAuth; no VPN/port; 14-day no-card trial; phone support Mon–Sat 10–6; still requires Tally's XML server enabled and Tally open for live reports/writes |

## Strengths

- **Best-in-class role model in this comparison.** Roles per company (Owner, Accountant, Viewer, AI only, Data entry, custom) apply equally to people and their AI assistants; each write tool needs its own permission; end dates and network rules suit outside CAs and larger teams. Role filtering also reduces the tool list each assistant sees.
- **Tamper-evident audit trail.** Append-only, hash-chained log of sign-ins, admin changes and every AI tool call, deliberately without report contents or credentials. Useful for firms and clients who need to show who asked what.
- **Two independent write kill switches.** Changes can be disabled for the whole server or on a specific Tally Sync computer, on top of per-role write permissions. Console shows the same role-based data the AI sees, including voucher GST breakdown and payment status.
- **Useful tool breadth.** 18 read tools including trial balance, P&L, balance sheet, ledger statements, outstanding/ageing, registers, stock, SQL (`query-database`) and metadata tools; 6 write tools cover masters, invoices and stock journals. Browser console plus Operations/bank reconciliation in Core adds real day-to-day usefulness.
- **Strong marketplace accounting add-on.** Amazon/Flipkart/Snapdeal/Moglix/Tata 1mg/Shopify reports to GST-checked Tally vouchers with place-of-supply/GST/SKU checks, dry run, sample first, approval and rollback; settlement reconciliation with fees/TCS/TDS; FBA stock transfers and multi-GSTIN. This is a differentiated paid module.
- **Flexible hosting and commercial terms.** Hosted by Tirnav or on your own server/domain; Enterprise on-prem or dedicated; 14-day free trial with no card; clear annual/monthly pricing (yearly gives two months free); phone support; GST invoice; India hosting.

## Limitations and risks

### Privacy and cloud risk (important)

- **The vendor holds a synced copy of the books.** Tally Sync uploads masters, vouchers, stock, GST and bank details to servers in India. Tirnav/BizSensy staff with infrastructure access can reach that copy; data is "encrypted in transit and protected at rest" per the privacy policy, but no per-tenant SQLCipher, vendor-held-key, E2EE, BYOK or audit/certification detail is published. If the vendor's servers are breached or its database is misconfigured, client books are exposed. Workspace isolation is "at the database level", not a published external audit.
- **Not a local-only or offline product.** The copy sits in the vendor cloud; even "basic" synced reports need the vendor service and internet. P&L, balance sheet, outstanding bills, stock and all writes query Tally live, so the Tally PC must be on and connected for much of the useful work. If the vendor is offline, hosted MCP, console and synced reports stop (Tally itself is unchanged); if Tally is off, only the subset of synced reports answers.
- **AI providers and subprocessors.** When a person asks their AI assistant something, the assistant provider (Anthropic, OpenAI, Google, Microsoft or another) receives the data the role and connection allow, under its own terms. The privacy policy says BizSensy does not sell data or train AI on Tally data, and AI assistants cannot change books unless an admin allows it. The public website (not the app) uses Google Analytics via Tag Manager, Microsoft Clarity and Meta Pixel advertising; app retention says data kept while workspace active and deleted on request subject to legal records, with no precise deletion timeline for books/backups.
- **Retention, deletion and breach questions to ask.** How long are synced copies and backups kept after cancellation? Is the books database encrypted at rest, with what key management? Who can support access, and is it logged? What is the subprocessor list and locations? Are old Tally Sync computers/kiosk keys revoked promptly? The public pages do not answer all of these. Enterprise offers on-prem/dedicated hosting, which is the path for firms that cannot accept a vendor cloud copy.
- **Compared with Open Tally MCP.** Open Tally MCP has no vendor cloud copy, no sync, no vendor-held keys, no relay/telemetry, no advertising pixels and no outside AI provider unless the user picks one; books stay on the PC, and a local model keeps the full path local. Tirnav's cloud copy is the central privacy trade-off for its convenience, roles and console.

### Other limitations and risks

- **MCP write approval is not clearly documented.** Write tools require role permission and can be blocked server-wide or on the Sync PC, but there is no public description of a per-entry preview/draft queue, approver separation or read-back before an AI write. Marketplace imports are safer (dry run, approval, rollback); MCP writes are not described that way. `delete-master` is in no built-in role, which suggests a custom role could enable permanent deletion — risky without a documented undo.
- **Voucher coverage is uneven.** MCP write tools cover invoice imports and stock journals, not general journal, payment, receipt or contra vouchers, and no voucher edit/delete tool is listed. Core's Operations console advertises sales orders, invoices, credit/debit notes and purchase bills, but MCP and console capabilities should not be conflated.
- **24 tools and raw SQL.** 18 reads plus 6 writes, including `query-database` (SQL over fetched results) and collection metadata/option tools. Role filtering can trim what an assistant sees, but the full surface favours capable cloud models; small local models are not supported and SQL remains a correctness risk.
- **GST returns/TDS still partial.** GST returns and 2B reconciliation are only "in pilot" at check; TDS appears mainly in marketplace flows, not general Tally TDS checks. No OCR/document capture, no bank statement import, limited export formats, no local cache/offline mode, no skills/prompts.
- **Pricing/quota limits.** Core is 2 users and 2 AI connections for 1 Tally licence; extra users ₹1,800/year each and extra licences ₹5,000/year. Launch pricing is stated valid until 31 March 2027; prices are before 18% GST and can rise after launch. Monthly billing costs more than yearly; trial caps at 1 company, 2 users, 1 AI connection; WhatsApp add-on is paid and not in trial.
- **Platform complexity.** BizSensy is broader than Tally MCP (e-commerce, WhatsApp, Tally online). The MCP page is one product in a larger suite; feature pages and pricing pages sometimes differ (e.g. marketplace lists vary between Tirnav and BizSensy). Verify actual plan contents in the app.
- **Legacy/modern mix.** Tally.ERP 9 is supported alongside TallyPrime, which helps older firms but means Tally Sync has to handle older XML behaviour; no public statement on long-term support or Tally release compatibility beyond XML server.

## Model focus and small/local-model fit

Tirnav is built for cloud AI assistants and a browser console, not local models. It supports Claude, ChatGPT, Claude Code, Copilot and custom MCP clients over hosted HTTPS with OAuth 2.1. The MCP exposes 24 tools (18 read, 6 write) including raw SQL (`query-database`) and metadata introspection, with tools filtered by role and company. Role filtering is a good small-model idea: an assistant in a Viewer role sees only read tools for allowed companies, reducing choices. Still, a full Owner/Accountant role sees a large tool set and SQL, which favours larger models with strong tool selection and schema reasoning. No skills, prompt packs or local-model support exist, and all data goes through the vendor cloud.

Open Tally MCP's 12 fixed tools, no SQL, server-calculated totals, short paginated results, fuzzy master lookup and company notes are deliberately aimed at small and local models. Tirnav's role-based tool trimming is worth learning from, but its overall design is for cloud assistants and hosted analytics.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** No vendor cloud copy, no sync, no vendor-held keys, no relay or telemetry, no advertising trackers, no outside AI provider unless chosen; free and open source (AGPL-3.0) versus paid per-licence plans plus 18% GST; works offline and with local models end to end; 12-tool small-model design with no SQL surface; explicit write approval workflow for journal, payment, receipt, contra and ledgers (Read Only / Write after Approval / Direct Write, before/after edits, re-check against Tally, read-back, duplicate checks, approval PIN, log, edit scope, company notes); no per-entry write ambiguity — AI cannot approve its own draft. Works with TallyPrime live figures, no cloud sync staleness.
- **Where this tool is ahead / what we can learn:** Per-company roles (Owner, Accountant, Viewer, AI only, Data entry, custom) that apply to both people and AI, with role-filtered tools; end dates and network rules; OAuth 2.1 individual sign-in and hosted or own-server deployment; hash-chained append-only audit log without report contents; two independent write kill switches; browser console showing voucher detail/GST/payment status; Core bank reconciliation and receipts against bills; strong e-commerce module with validation, dry run, approval and rollback; Tally.ERP 9 support; Enterprise on-prem/dedicated option; 14-day no-card trial, monthly or yearly plans and phone support. Learnings for Open Tally MCP: role/allowed-tool scoping helps teams and small models; hash-chained logs and extra kill switches strengthen trust; dry-run/rollback for bulk imports is valuable; on-prem Enterprise demand validates local-first positioning; clear trial/refund and pricing communication helps buyers.

## Practical checklist before relying on it

- Decide whether a vendor cloud copy of books in India is acceptable; ask where backups are stored, how they are encrypted, whether books are encrypted at rest with per-workspace keys, and retention/deletion periods after cancellation.
- Confirm which reports answer from the synced copy and which need Tally open; test answers while Tally is closed and note the freshness indicator.
- Review roles and write permissions per company before connecting AI; start with Viewer or AI only, and confirm whether MCP write tools need per-entry approval or only role permission.
- Test `delete-master` and custom roles carefully; ensure no one who should not delete can gain that permission, and confirm backup/undo options.
- Ask whether GST returns and 2B reconciliation (stated "in pilot") are live for your account, and what TDS/GST validation applies to generic MCP invoice imports versus marketplace imports.
- Check trial limits (one company, 2 users, 1 AI connection), launch pricing validity until 31 March 2027 and GST (18% extra) before budgeting.
- Verify export formats, voucher detail/GST breakdown in the console, and how WhatsApp/website tracking data is handled.
- Ask about subprocessors, AI provider data handling, audit-log retention and support access logs.

**Bottom line:** Tirnav's Tally MCP Server has the strongest role and audit-log model among the hosted products, a useful console and a differentiated marketplace accounting module, at a comparatively low Core price. The trade-off is a vendor cloud copy of books and undocumented per-entry approval for MCP writes; Open Tally MCP wins on local privacy, free open source licensing, explicit draft approval and small-model simplicity, while Tirnav is ahead on roles, audit trail, console and business operations.

## Sources

- [Tirnav: Tally MCP Server product page](https://www.tirnav.com/products/tally-mcp-server) — overview, Tally Sync, roles, 18 read/6 write tool names, write permissions, activity log, hosting, trial, pricing summary and FAQ; checked 1 January 2027.
- [BizSensy pricing](https://bizsensy.com/pricing/) — Core/Core + E-commerce/Business/Enterprise prices, limits, trial, users, AI connections, bank reconciliation, operations, WhatsApp add-on, launch pricing until 31 March 2027; checked 1 January 2027.
- [BizSensy home and e-commerce pages](https://bizsensy.com/) — Tally online 24x7, marketplace accounting, validation, dry run, approval, rollback, settlement reconciliation, multi-GSTIN; checked 1 January 2027.
- [BizSensy privacy policy](https://bizsensy.com/privacy/) — data collected, sync, AI assistant access, subprocessors, website GA/Clarity/Meta Pixel, security claims, retention and deletion; last updated 17 December 2026; checked 1 January 2027.
- [BizSensy terms](https://bizsensy.com/terms/) and product FAQ — checked 1 January 2027.

Uncertain or unverified: per-entry approval workflow for MCP writes (only role permissions and kill switches are documented); encryption-at-rest details/key management for books; backup and deletion timelines; exact retention after cancellation; whether GST returns/2B pilot is generally available; whether MCP invoice imports require approval; whether sales orders/credit-debit notes are accessible via MCP or only console; exact export formats; actual future pricing after 31 March 2027.
