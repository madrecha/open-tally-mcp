# Global accounting MCP servers (QuickBooks, Xero, Zoho Books)

Links checked 1 January 2027: [QuickBooks Online MCP repo](https://github.com/intuit/quickbooks-online-mcp-server) · [Intuit AI integrations](https://quickbooks.intuit.com/ai-integrations) · [QuickBooks in Claude help](https://quickbooks.intuit.com/learn-support/en-us/help-article/accounting-bookkeeping/use-quickbooks-connector-claude/L3YBlo6Ht_US_en_US) · [Xero Remote MCP overview](https://developer.xero.com/documentation/guides/remote-mcp/overview) · [Xero Remote MCP FAQ](https://developer.xero.com/faq/remote-mcp) · [Zoho Books MCP help](https://www.zoho.com/us/books/help/mcp/zoho-books-mcp.html)

## Overview

QuickBooks Online, Xero and Zoho Books are cloud accounting products that now ship official MCP servers. They show how the larger market handles AI access to accounting data: OAuth consent, scoped tools, read/write coverage, some approval features, and cloud-hosted data. Tally is different because TallyPrime runs on a Windows PC with no hosted cloud API. Comparing them shows where Open Tally MCP's local privacy, approval workflow and small-model design stand out, and which patterns are worth borrowing.

## QuickBooks Online (Intuit)

Intuit offers two paths. **Official hosted MCP** powers its QuickBooks connections in Claude, ChatGPT, Gemini for Workspace, Microsoft Copilot and Perplexity. The new **Intuit QuickBooks** Claude plugin (December 2026, replacing the retiring connector in January 2027) combines an MCP connector with QuickBooks skills, and Intuit says it brings 500+ QuickBooks capabilities into Claude. It is **US customers only**, available on all Claude plans on web/desktop and in ChatGPT for US QuickBooks Online customers; QuickBooks Desktop is not supported. Intuit says Claude can read and update the general ledger, categorise transactions, reconcile accounts, manage bills and pull reports; by default nothing is saved until the user approves, though some settings let Claude make changes without asking.

The **open-source official server** at `intuit/quickbooks-online-mcp-server` is a local stdio server (Apache License 2.0 in the LICENSE file, though the README badge says MIT). It has **145 tools, 29 entity types and 11 reports**, uses OAuth 2.0 with an Intuit developer app and a one-time browser handshake (production requires a public HTTPS callback; sandbox allows localhost), and runs one company per configuration (`QUICKBOOKS_REALM_ID`). Writes, updates and deletes are **on by default**; `QUICKBOOKS_DISABLE_WRITE`, `_UPDATE` and `_DELETE` suppress those tool categories, and reads stay available. Recent commits add a two-step confirmation code for transaction deletes (first call changes nothing and returns a 10-minute code; name-list deletes simply deactivate), but creates and updates still go straight through with no approval queue or audit log. The repo's README/changelog/manifest disagree slightly on 143/144/145 tools; a third-party code count found 71 reads, 25 creates, 2 sends, 26 updates and 20 deletes. Refresh tokens rotate and are written back to `.env` (or `QUICKBOOKS_TOKEN_STORE_PATH`).

### QuickBooks ticks and crosses

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | 11 reports (Balance Sheet, P&L, Cash Flow, Trial Balance, General Ledger, aged receivables/payables, etc.) and read/search tools across 29 entities |
| Voucher write | ✅ | Invoices, bills, journal entries, payments, deposits, transfers, purchases, sales receipts, refunds, etc.; on by default on the local server |
| Master write | ✅ | Customers, vendors, employees, items, accounts, classes, departments, terms, purchase orders, etc.; some entities read-only (tax codes/rates/agency) |
| Delete/edit | ✅ | Update and delete/void tools for most entities; transaction deletes now need a confirmation code; Account/Class/Department have no delete |
| Approval before posting | ⚠️ | **Official hosted plugin:** default approval before saving/changing, with settings that can skip asking. **Local open-source server:** no approval for creates/updates; only delete confirmation codes |
| Batch/approval workflow | ❌ | No batch draft/approval queue in the open-source server; hosted approval is per-change chat confirmation, not an accountant workflow with before/after or PIN |
| GST support | ⚠️ | US QuickBooks sales-tax fields; Tax Code/Rate/Agency are read-only. No India GST returns, reconciliation or validation |
| TDS | ❌ | Not applicable/not documented |
| Inventory/stock | ✅ | Item and inventory entities are readable/writable; no India-specific stock valuation/GST stock report |
| Bank reconciliation/statement import | ❌ | Not in the MCP tools; third-party review notes the server cannot reach QuickBooks' bank-feed review queue and has no statement import |
| Document/OCR capture | ❌ | Not documented for MCP |
| Audit/compliance checks | ❌ | Local server has no approval log or accounting checks; official hosted plugin reports not verified |
| Exports | ⚠️ | Reports are returned to the AI as data; no file export tool documented |
| Offline/local cache | ❌ | Local stdio server calls Intuit's cloud API; no offline mode or cache |
| Multi-company | ⚠️ | One realm/company per server configuration; run multiple instances for more companies; no consolidated view |
| Multi-user/roles | ⚠️ | Intuit account/company permissions and OAuth apply; local server has no roles; one OAuth connection per config |
| Remote/phone/cloud access | ⚠️ | Open-source server is local stdio only; official hosted connections are cloud and US-only |
| Skills/prompts | ⚠️ | Official Claude plugin includes QuickBooks skills; open-source server has tool descriptions only |
| Local-model support | ❌ | Not documented; any MCP client might call the local server, but data still goes to Intuit's cloud and no local model setup is supported |
| Privacy/no vendor cloud | ❌ | QuickBooks Online books live in Intuit's cloud; local server holds tokens/App credentials (writes rotated refresh token to disk) and sends requests to Intuit; AI provider receives results |
| Easy install for non-technical user | ❌ | Open-source server needs a developer app, browser OAuth, HTTPS callback for production, Node/env setup; official plugin is easy in Claude but US-only and needs a QuickBooks subscription |

### QuickBooks privacy and risks

QuickBooks Online is a multi-tenant cloud product; the local MCP server does not move books out of Intuit, it only connects an AI to Intuit's API. Tokens and client secrets sit on the developer's machine/`.env`; anyone with that file can reach the company until tokens are revoked. The open-source server writes and deletes by default—set all three `DISABLE_*` flags for read-only. Official hosted access adds Intuit's and the AI provider's terms. No India GST/TDS, bank statement import, OCR or accountant approval queue is built into the local server.

## Xero Remote MCP

Xero's official Developer **Remote MCP** is generally available since October 2026 at `https://api.xero.com/mcp/v1`, launched with **39 tools** (the local open-source Xero server has 51; Xero's connector in Claude is read-only with about 20 tools per third-party review). It uses Xero's existing **OAuth 2.0 flow with PKCE**, so the user consents per organisation and calls use the same permissions and rate limits as the Xero API (1,000 calls/day per organisation on free-plan apps, 5,000 on paid). It is included for commercial apps on the Core plan or above (Starter apps can try a demo organisation). Tools cover invoices, credit notes, quotes, items, contacts, bank transactions, payments, manual journals, tracking categories, accounts, tax rates, organisation details, profit and loss, balance sheet, trial balance, aged receivables/payables and `get_connected_tenants`; about 21 tools write, including `authorise_invoice`, `void_invoice`, `create_payment` and `create_manual_journal`. Xero's FAQ is explicit: **the V1 tools do not ask the user to confirm before changing data**; Xero tells agent builders to add their own confirmation before writing, especially before voiding or authorising invoices. Tool calls count as API calls; API calls are logged in the developer portal, not the MCP tool prompts/results per third-party review. Xero does not say `create_payment` moves funds.

### Xero Remote MCP ticks and crosses

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Invoices, credit notes, quotes, items, contacts, bank transactions, payments, journals, tracking, accounts, tax rates, org; P&L, balance sheet, trial balance, aged receivables and payables |
| Voucher write | ✅ | Create/update invoices, credit notes, bank transactions, manual journals, payments; authorise/void invoices |
| Master write | ✅ | Create/update contacts, items, quotes, tracking categories/options |
| Delete/edit | ✅ | Update tools and invoice void; no general delete tool listed |
| Approval before posting | ❌ | V1 tools do not elicit user confirmation; Xero puts confirmation on the agent builder. Only OAuth scopes (e.g. request `.read` only) restrict writes |
| Batch/approval workflow | ❌ | None documented |
| GST support | ⚠️ | Reads tax rates; no GST return/reconciliation/validation tools or India GST workflow |
| TDS | ❌ | Not documented |
| Inventory/stock | ⚠️ | Items can be created/updated; no stock-on-hand or inventory valuation report tool in the list |
| Bank reconciliation/statement import | ❌ | Bank transactions can be read/written, but no statement upload or reconciliation workflow tool |
| Document/OCR capture | ❌ | Not documented |
| Audit/compliance checks | ❌ | No accounting checks; only API-call logging in the developer portal (not MCP prompts/results per third-party review) |
| Exports | ❌ | Reports return to the AI; no file export tool |
| Offline/local cache | ❌ | Hosted on Xero infrastructure; live API calls only |
| Multi-company | ✅ | `get_connected_tenants` lists connected organisations; user consents per organisation; each call runs against one organisation |
| Multi-user/roles | ⚠️ | Xero user permissions and granular OAuth scopes apply; no gateway roles or approval workflow |
| Remote/phone/cloud access | ✅ | Hosted remote MCP works with Claude Desktop/Code, Cursor, VS Code and other MCP clients |
| Skills/prompts | ❌ | No skill files/prompts supplied |
| Local-model support | ❌ | Not documented; hosted Xero server, OAuth app and cloud accounting required; Xero advises a model with sufficient reasoning |
| Privacy/no vendor cloud | ❌ | Xero cloud books + Xero-hosted MCP server; the AI client/provider receives returned data; no local/offline option |
| Easy install for non-technical user | ❌ | Developer creates a Xero OAuth/PKCE app (Core plan for production), user consents, client must support OAuth; a read-only Claude connector exists but developers need setup for full tools |

### Xero privacy and risks

Xero Remote MCP is a first-party hosted server on Xero's infrastructure, with the good property that granular scopes allow a `.read`-only connection. But books are in Xero's cloud and the AI provider receives whatever the tools return. There is no local-only path, no built-in confirmation before voiding/authorising invoices or creating payments, and no approval queue. Tool-call logging is limited to regular API logs in the developer portal (third-party review). Treat write scopes carefully and prefer read-only scopes unless an agent has its own confirmation step.

## Zoho Books MCP

Zoho Books has an **official hosted MCP** through Zoho MCP. Zoho Books is available as a default connector in Claude; for other clients (ChatGPT, Cursor, VS Code, Windsurf, etc.) you configure an MCP server in the Zoho MCP console, add Zoho Books as a source and choose which tools to expose, then attach the client. There is no public standalone server repo. Zoho's help describes creating/sending invoices, recording expenses, reconciling bank transactions, adding/updating customers, vendors and items, payment reminders, financial reports and cross-app work with Zoho CRM. A linked Zoho tool manual lists about **1,132 Zoho Books tools** according to a third-party review checked November 2026; the official help page does not print a count. That breadth includes tools that create/send invoices and record payments, and third-party review notes a `force_pay_invoice` tool that **charges a saved payment method** (plus card-charging tools), making it the only one here that can move money through MCP. Zoho documents no per-action draft/approval step; its help says to get administrator approval before performing actions and to add/delete tools only when needed, and the admin approves the connection and tool selection in Zoho MCP. Zoho MCP keeps tool-call logs for **30 days** per third-party review of Zoho's docs. Daily calls count against the Zoho Books API quota (1,000/day on Free, 2,000 Standard, 5,000 Professional, 10,000 Premium+; 100 requests/minute per organisation). Zoho MCP itself is described as free "as of now" by a third-party guide. Data is in Zoho Books' cloud; Zoho's MCP pages did not state model-training use.

### Zoho Books MCP ticks and crosses

| Capability | Support | Notes |
|---|---|---|
| Reads/reports | ✅ | Invoices, bills, expenses, customers, vendors, items, payments, reports (e.g. P&L); broad Books coverage |
| Voucher write | ✅ | Create/send invoices, record expenses, customer/vendor payments, reconcile bank transactions, bills/orders; huge tool set |
| Master write | ✅ | Add/update customers, vendors, items |
| Delete/edit | ✅ | Update and delete invoices, expenses, orders, contacts and payments (third-party review; tool manual has ~1,132 tools) |
| Approval before posting | ❌ | No per-action draft/approval documented; admin connection/tool approval only. Zoho's own note asks admins to approve actions but no transaction confirmation step is built in |
| Batch/approval workflow | ❌ | None documented; Zoho markets agents that act without human input (third-party review) |
| GST support | ⚠️ | Zoho Books India edition supports GST, but the MCP help/tools checked do not document GST returns, reconciliation or validation workflows |
| TDS | ❌ | Not documented for MCP |
| Inventory/stock | ⚠️ | Items can be created/updated and Zoho Books has inventory modules; stock reports/valuation tools not verified in the MCP tool list |
| Bank reconciliation/statement import | ✅ / ⚠️ | Official docs give "reconcile the bank transaction" as a prompt; bank reconciliation is supported; statement file import not documented |
| Document/OCR capture | ❌ | Not documented for MCP (Zoho Books product has document autoscan; not verified for MCP) |
| Audit/compliance checks | ⚠️ | 30-day tool-call logs; no accounting/compliance checks documented |
| Exports | ❌ | Reports/data returned to the AI; no file export tool documented |
| Offline/local cache | ❌ | Hosted Zoho MCP + Zoho Books cloud; no offline/local mode |
| Multi-company | ⚠️ | Each MCP server connects a Zoho Books organization/region; multi-organisation setup via separate server/connections is not detailed in help |
| Multi-user/roles | ✅ / ⚠️ | Admin approves connection and selects tools; Zoho Books users/roles and per-user Authorization on Demand recommended; no per-tool approval roles documented |
| Remote/phone/cloud access | ✅ | Hosted remote MCP works from ChatGPT, Claude, Cursor, VS Code, Windsurf and other clients |
| Skills/prompts | ❌ | No skill files/prompts supplied; prompt examples only |
| Local-model support | ❌ | Not documented; cloud-only and a ~1,132-tool server is impractical for small/local models |
| Privacy/no vendor cloud | ❌ | Books are in Zoho's cloud; MCP is hosted by Zoho; 30-day tool-call logs; AI provider receives results; payment tools can charge saved cards |
| Easy install for non-technical user | ⚠️ | Claude default connector is simple; other clients must configure Zoho MCP server and pick tools; requires a Zoho Books subscription/region and admin approval |

### Zoho Books privacy and risks

Zoho Books is cloud accounting; Zoho MCP adds a hosted gateway and 30-day tool-call logs. The biggest extra risk is money movement: charging a saved payment method is far beyond bookkeeping and should be removed from any tool list unless explicitly needed. Zoho's own advice to get admin approval is policy, not a per-voucher approval queue, and there is no documented confirmation before invoice send, payment or deletion. Tool count (~1,132) makes accidental tool choice and prompt injection more dangerous if all tools are enabled; restrict tools aggressively.

## Side-by-side feature comparison

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Open Tally MCP | QuickBooks local server | QuickBooks official hosted | Xero Remote MCP | Zoho Books MCP |
|---|---|---|---|---|---|
| Books location | Local TallyPrime PC | Intuit cloud | Intuit cloud | Xero cloud | Zoho cloud |
| No vendor cloud / local-only path | ✅ (local model makes full path local) | ❌ (Intuit cloud) | ❌ | ❌ | ❌ |
| Tools count | 12 curated | 145 | 500+ capabilities in Claude plugin; MCP tool count not published | 39 | ~1,132 per third-party manual |
| Approval before posting | ✅ drafts, before/after, approve/edit/reject, PIN, re-check, read-back, duplicate check | ❌ (delete confirmation code only) | ⚠️ default approval in Claude; some settings can skip asking | ❌ V1 asks no confirmation; builder must add | ❌ no per-action approval documented |
| Read-only mode | ✅ per-company Read Only / Write after Approval / Direct Write; mode rechecked | ✅ three env flags must all be set | ⚠️ plan/permissions; not fully documented | ✅ request `.read` scopes only | ⚠️ choose tools/omit payment tools; no read-only switch documented |
| Edit/delete safety | ✅ drafts, before/after, edit scope own/any, delete workflow, log | ⚠️ delete code; updates direct | ⚠️ approval default but exceptions possible | ❌ void/authorise on agent confirmation only | ❌ no confirmation documented; delete tools exist |
| GST (India) | ⚠️ planned Beta 2; Beta 1 lacks GST sales/purchase | ❌ US tax only | ❌ US only | ⚠️ regional tax rates; no GST returns | ⚠️ Books India has GST; MCP GST workflows unverified |
| TDS | ❌ not in v1 | ❌ | ❌ | ❌ | ❌ |
| Inventory/stock | ⚠️ reads stock summary; stock item writes planned Beta 2 | ✅ items/inventory | ✅ (via QuickBooks features) | ⚠️ items only | ⚠️ items/inventory modules, MCP stock reports unverified |
| Bank reconciliation / statement import | ❌ not in v1 | ❌ | ❌ not documented | ❌ no statement/recon workflow | ✅ bank transaction reconciliation prompt; import not documented |
| Document/OCR capture | ❌ not in v1 | ❌ | ❌ | ❌ | ❌ not documented |
| Audit log of changes | ✅ log of every change, rejected entries marked | ❌ | ⚠️ not verified | ❌ API logs only (not MCP) | ⚠️ 30-day tool-call logs |
| Local model support | ✅ with local model end-to-end | ❌ cloud API still needed | ❌ | ❌ | ❌ |
| Easy install for non-technical user | ⚠️ one Windows EXE, but Beta 1 invited testers only/no public download | ❌ developer app + OAuth | ⚠️ easy in Claude, US-only, paid subscription | ❌ OAuth app + Core plan | ⚠️ Claude connector easy; other clients need setup |
| Price | Free/AGPL | Server free/Apache-2.0; QuickBooks subscription + Claude plan | Included with QuickBooks/Claude plan (US) | Included for commercial apps on Core+ (third-party review); API limits | Zoho Books subscription; Zoho MCP free "as of now" per third-party |

## How Open Tally MCP differs

- **Approval:** only Open Tally MCP has an accountant approval workflow built into the product: AI writes create drafts, the user sees before/after changes in a web page, can approve/edit/reject, uses a PIN, and the app re-checks Tally just before posting, checks duplicates, reads back after posting and logs everything. QuickBooks' official plugin defaults to approval in chat but can allow changes without asking; Xero explicitly has no confirmation in V1; Zoho Books documents no per-action approval and can charge saved cards; the open-source QuickBooks server writes by default. For Tally, the accountant is the approver, not the AI client.
- **Privacy/local:** TallyPrime is a local desktop ledger and Open Tally MCP keeps it that way: no vendor cloud, no relay, no telemetry, localhost-only ports, one Windows EXE, optional hiding of PAN/GSTIN/bank/phone/email/address. QuickBooks, Xero and Zoho are cloud accounting products—every MCP query necessarily goes to their cloud and on to the AI provider. The open-source QuickBooks server runs locally but is only a bridge to Intuit's cloud; its tokens live on disk. Open Tally MCP can be paired with a local model so the whole path stays on the PC; none of these global servers documents local-model support.
- **Small models:** global tools are built for capable cloud models. QuickBooks local exposes 145 tools, Xero 39, Zoho ~1,132 and the QuickBooks Claude plugin advertises 500+ capabilities; Xero even advises using a model with sufficient reasoning. Open Tally MCP deliberately has 12 tools, one question usually one call, short paginated results, server-calculated totals, fuzzy "did you mean" master lookup, explicit debit/credit and period phrases. That makes small/local models far more reliable.
- **Accounting and India context:** QuickBooks official hosting is US-only; Xero and Zoho are global cloud ledgers with their own tax models. Open Tally MCP is built for TallyPrime's Indian accounting practice (financial year April–March, Tally voucher types, ledger groups, debit/credit), though Beta 1 lacks GST sales/purchase, stock item writes, bank reconciliation, TDS and OCR—the same gaps where Zoho/Xero tools have some product features (Zoho bank reconciliation) and where Indian paid tools in the other comparison file are strong.

## What global tools teach us

- **Default approval is becoming normal:** QuickBooks' official Claude plugin defaults to saving nothing until the user approves, matching Open Tally MCP's Write after Approval default. The difference is Open Tally MCP makes the approval auditable outside the chat, with before/after, PIN, recheck, duplicate check and read-back.
- **Read-only must be easy and granular:** Xero's `.read` scopes at the OAuth layer and QuickBooks' environment flags are good patterns. QuickBooks requires all three flags to be truly read-only; a single "Read Only" company mode (Open Tally MCP) is simpler for accountants. Open Tally MCP could consider per-tool/per-company scopes if it adds multi-user or remote access.
- **Two-step confirmation for destructive actions:** QuickBooks' local server requires a one-time confirmation code (10-minute expiry, refused if the record changed) for transaction deletes. Open Tally MCP's approval queue covers this, but a confirmation-code pattern is useful for Direct Write mode or future remote scenarios.
- **Keep tool counts small:** the contrast between 12 curated tools and 145/39/1,132 tools validates Open Tally MCP's design. Zoho's 1,132 tools plus card-charging tools show the risk of exposing everything; tool allow-lists and read-only choices are not enough without per-action guardrails.
- **Freshness and identity:** Xero's `get_connected_tenants` and per-organisation consent, Zoho's region/org selection, and QuickBooks' single-realm scoping are good clarity patterns. Open Tally MCP's `tally_status` (open companies, date, mode, company notes) plays a similar grounding role for one desktop.
- **What not to copy:** cloud-only data flows, sending books to a vendor, enabling writes by default for small models, and huge generic CRUD surfaces. Open Tally MCP's local-only design and approval-first workflow remain its differentiators; the global tools' best lessons are readable tool scopes, confirmation codes, default human approval and skills bundled with the connector (QuickBooks in Claude), which Open Tally MCP already approaches through its skill files.

## Sources

- [Intuit quickbooks-online-mcp-server GitHub](https://github.com/intuit/quickbooks-online-mcp-server) and [README](https://raw.githubusercontent.com/intuit/quickbooks-online-mcp-server/main/README.md), [LICENSE](https://raw.githubusercontent.com/intuit/quickbooks-online-mcp-server/main/LICENSE) (145 tools, 29 entities, 11 reports, OAuth, env flags, delete confirmation codes; LICENSE Apache-2.0)
- [Intuit AI integrations](https://quickbooks.intuit.com/ai-integrations), [QuickBooks in Claude help](https://quickbooks.intuit.com/learn-support/en-us/help-article/accounting-bookkeeping/use-quickbooks-connector-claude/L3YBlo6Ht_US_en_US), [QuickBooks product update](https://quickbooks.intuit.com/r/product-update/quickbooks-free-in-claude), [Claude changelog](https://claude.com/changelog/intuit-quickbooks-in-claude), [Claude Help Center](https://support.claude.com/en/articles/18795823-use-intuit-quickbooks-in-claude) (US-only, default approval, settings exceptions, 500+ capabilities, QuickBooks Online only)
- [Xero Developer Remote MCP overview](https://developer.xero.com/documentation/guides/remote-mcp/overview), [Xero Remote MCP FAQ](https://developer.xero.com/faq/remote-mcp) (OAuth PKCE, 39 tools, scopes, no confirmation in V1), [Xero blog on GA](https://devblog.xero.com/the-xero-remote-mcp-is-now-generally-available-06008f6ab2a7), [Xero changelog](https://developer.xero.com/changelog) (GA Oct 2026)
- [Zoho Books MCP help](https://www.zoho.com/us/books/help/mcp/zoho-books-mcp.html) (hosted via Zoho MCP, Claude connector, examples, admin/tool note)
- Third-party reviews/counts: [financemcps.com accounting](https://financemcps.com/accounting), [Zoho Books MCP](https://financemcps.com/zoho-books-mcp), [Xero MCP](https://financemcps.com/xero-mcp), [QuickBooks MCP](https://financemcps.com/quickbooks-mcp) (checked Nov 2026); [addness Xero summary](https://hp.addness.com/blog/xero-mcp-server); [CALX Zoho MCP guide](http://calx-ae.com/financial-services/zoho-mcp); [DataNow Guru Zoho API limits](https://datanow.guru/blog/connect-zoho-books-to-claude); [DialMCP QuickBooks tool count](https://dialmcp.com/blog/quickbooks-mcp)
- All pages checked 1 January 2027. Tool counts, prices and regional availability can change.
