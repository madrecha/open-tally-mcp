# MCP for Tally (MarketPing)

Links: [mcpfortally.com](https://mcpfortally.com/) · [Pricing](https://mcpfortally.com/pricing) · [llms.txt](https://mcpfortally.com/llms.txt) · [Learn](https://mcpfortally.com/learn) · checked 1 January 2027

## Overview

MCP for Tally is a paid desktop app for Windows 10/11 and macOS, sold by MarketPing (Thane, Maharashtra, India) and not affiliated with Tally Solutions. It acts as an MCP server for TallyPrime: AI apps such as Claude, ChatGPT, Gemini, Cursor, VS Code, Claude Code, Gemini CLI, Codex CLI, Grok or a local model in Ollama/LM Studio read TallyPrime live through Tally's XML server on port 9000 (on the same PC or a private network). The app keeps no vendor cloud copy of the books, can run offline for the year after activation, and offers optional encrypted relay connections for phones, browsers and other office computers.

Writing to Tally is off by default. The owner can choose one of four levels: only read; enter optional vouchers only; enter all vouchers; or enter, change, cancel and delete. Entries are previewed and need the user's "yes"; staff and remote users can be placed under an admin lock and approval by email. The app also exports Tally data in seven formats and keeps a local activity log for 30 days.

## At a glance

| Item | Detail |
|---|---|
| Type | Paid local/desktop app (proprietary, closed source) by MarketPing, independent of Tally |
| Licence / price (checked 1 Jan 2027) | India: Solo ₹1,499/year or ₹3,999 once for life (1 computer, no phone/web); Business ₹3,499/year (3 computers, 3 phone/web people); Firm ₹7,999/year (10 computers, 10 phone/web people); "nothing added at checkout". Outside India: Solo US$29/year or US$79 lifetime; Business US$69/year; Firm US$149/year. 7-day free trial, no card; 30-day full refund. Yearly plans work 7 extra days after expiry then pause. Business/Firm are yearly only. Higher US$179/US$399 figures mentioned in some earlier summaries were not on the live site at check |
| Hosting / architecture | Desktop app beside TallyPrime (XML port 9000); no upload, sync or vendor cloud copy. Activation, licence refresh, daily update check and optional usage counts contact mcpfortally.com. Optional relay (sealed/encrypted per vendor) only for Office link and phone/web access on Business/Firm |
| AI clients | Claude Desktop, ChatGPT desktop, Cursor, VS Code, Windsurf, Claude Code, Gemini CLI, Codex CLI, Grok, Gemini web/phone, ChatGPT web/phone, Ollama via AnythingLLM, LM Studio, any stdio or local Streamable HTTP MCP app; one-click setup for most |
| Tools | 17 read tools named on the public site (companies, trial balance, P&L, balance sheet, ledger statement, vouchers, outstanding bills, stock summary/item statement, ledger/master lookup, chart of accounts, run_sql, generic collection query/describe, export); marketing copy also says "more than twenty read tools". Two write tools are off by default (site describes entry types, not tool names) |
| Writes | Off by default (only read). Optional vouchers (do not count until a person makes them regular in Tally), all vouchers, or enter/change/cancel/delete. Preview then "yes"; supporting sales/purchase invoices, credit/debit notes, sales/purchase orders, receipts, payments, journals, contra, new ledgers and stock items |
| Privacy | Local connector with no vendor cloud copy by default; optional relay for remote use (vendor says sealed, cannot read, keeps none); vendor account/billing/licence metadata and daily usage counts (counts can be switched off); a cloud AI app still sends what it reads to that AI provider. Local model keeps everything on the PC |
| Best for | Accountants, owners and CA firms who want a non-technical one-app install, broad AI app support, seven export formats and optional remote access, and who accept a low annual fee for a closed-source app |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ✅ | 17 read tools named: `list_companies`, `use_company`, `trial_balance`, `profit_and_loss`, `balance_sheet`, `ledger_statement`, `vouchers`, `outstanding_bills`, `stock_summary`, `stock_item_statement`, `get_ledger`, `list_masters`, `chart_of_accounts`, `run_sql`, `query_collection`, `describe_collection`, `export_table`. Generic Tally collection queries fill gaps |
| Voucher write | ✅ | Optional, off by default. Preview and "yes"; sales and purchase invoices, credit/debit notes, sales/purchase orders, receipts, payments, journals, contra. Optional-voucher mode keeps entries out of accounts/GST until a person makes them regular in Tally |
| Master write | ✅ | New ledgers and stock items, with batches, cost centres, bank details and TDS where the company uses them |
| Delete/edit | ✅ | Only at the fourth setting ("enter, change, cancel and delete"); shows before and after, asks yes each time. Changes/deletes from phones or other computers always wait for approval. A deleted voucher cannot be restored — backup advised |
| Approval before posting | ✅ | Preview + "yes" for the local user; optional-voucher mode; admin lock and email approval for staff/remote users (no / above amount, default ₹25,000 / every entry). Note: the owner's own entries at the Tally PC count after the chat "yes" — there is no separate web approval page for them |
| Batch/approval workflow | ✅ | Many entries from one person (for example a bank statement) can be allowed together or reviewed one by one; admin approval by email from phone (1 hour / today / always / no); changes/deletes always wait; "Ask admin" flow |
| GST sales/purchase entry | ✅ | Sales invoices, purchase bills, credit/debit notes with GST ledgers; setup lets you check GST ledgers for invoices. Not a GST return tool |
| GST returns/reconciliation | ❌ | No GSTR-1/3B/2B preparation, filing or reconciliation tools. Blog explains Tally's GSTR-1 uncertain transactions only |
| GST/accounting validation | ✅ | Checks debits equal credits to the paisa, every ledger and voucher type exists, bill reference exists, looks for duplicates before preview, refuses what Tally would take wrongly. Not full GST return validation |
| TDS | ✅ | Entry support includes TDS where the company uses it. No TDS compliance review or return preparation |
| Inventory/stock | ✅ | Stock summary, stock item statement, stock items, inventory lines on invoices and stock master creation. No stock journal transfer tool stated on the public pages |
| Bank reconciliation/statement import | ✅ | Bank statement PDF or Excel can be named in chat; each line comes back with a ledger suggested from past entries, the user checks and says yes. No automatic bank reconciliation matching feature is advertised |
| Document/OCR capture | ⚠️ | Bank statement PDF/Excel to entries through the AI app; no invoice/bill photo OCR feature advertised. The file is read by the AI app/model, so it goes to that AI provider |
| Audit/compliance checks | ❌ | No audit, TDS or GST compliance checklist. Activity log is a 30-day local record, not a compliance audit log |
| Exports | ✅ | Seven formats: Excel `.xlsx`, CSV (UTF-8 with BOM), JSON, XML, SQLite, Markdown, print-ready HTML (save as PDF). Through the app Export tab or `export_table`; datasets include ledgers, groups, stock items, trial balance, P&L, balance sheet, stock summary, receivables, payables, day book and voucher lines |
| Offline/local cache | ✅ | Runs offline for the year after activation (offline activation code available). Optional local copy of books ("Faster answers") on the same PC answers while Tally is closed, states freshness and checks against Tally's trial balance. It is local, not a cloud cache |
| Multi-company | ✅ | Reads every company open in Tally; phone/web/other-computer users can be limited to chosen companies; Firm handles many client companies |
| Multi-user/roles | ⚠️ | Per-person controls for phone/web access (companies, entry types, amount limits, last date, approval), admin lock, staff Ask admin, multiple keys on Firm. No named role templates or full per-company role matrix |
| Remote/phone/cloud access | ✅ | Business/Firm: phone/web use via Claude, ChatGPT, Gemini or Grok through the encrypted relay; Office link joins other computers from anywhere by one-time link + approval; Mac reads Tally on a Windows PC/VM; Tally on a cloud Windows server supported. Solo has no relay/phone/web |
| Skills/prompts | ❌ | Setup guides, videos, FAQ and sample questions exist, but no installable skills or prompt packs |
| Local-model support | ✅ | Ollama through AnythingLLM and LM Studio, one-click add; guide recommends a tool-capable model such as `qwen3:8b`, 16 GB RAM, 16,000+ token context for tool use; notes small models call tools less reliably and 8B+ does better; everything can stay offline |
| Privacy/no vendor cloud | ✅ | No upload, sync or cloud copy; local-only by default; optional relay for remote use is encrypted (vendor says it cannot read and keeps none); vendor keeps account/billing/licence metadata, computer names and daily usage counts (counts can be turned off); local models keep the full path local. Cloud AI apps still send them what they read |
| Easy install for non-technical user | ✅ | One desktop app with its own runtime (Microsoft Store or installer), one-click config for major AI apps with backup, guided three-step home screen, 7-day no-card trial. Still needs Tally's XML server enabled on port 9000 and a licensed TallyPrime |

## Strengths

- **Strong local privacy by default.** Books stay in Tally; the app keeps no cloud copy; it works offline after activation. Optional relay is clearly separated and only for Office link/phone-web on higher plans. Local models (Ollama/LM Studio) are genuinely supported with a guide and model sizing advice.
- **Broad AI client support.** Not Claude-only: Claude, ChatGPT, Gemini, Cursor, VS Code, Windsurf, Claude Code, Gemini CLI, Codex CLI, Grok, Ollama and LM Studio, plus any stdio/Streamable HTTP MCP app. One-click config with settings backup is friendly to non-technical users.
- **Already covers more Tally workflows than Open Tally MCP v1.** Sales/purchase invoices, credit/debit notes, orders, bank statement entries, stock items, TDS fields, seven export formats, and optional vouchers that do not affect accounts until a person makes them regular in Tally.
- **Useful safety layers.** Read-only default; optional-voucher mode; preview and yes; server-side-looking checks (debits/credits, ledgers, voucher types, bill references, duplicates); admin lock and approval by email for staff/remote; "not sure" handling that does not resend an uncertain entry; 30-day local activity log.
- **Friendly commercial terms.** 7-day free trial without a card, 30-day no-reason refund, lifetime Solo option, clear pricing page, extensive public FAQ and setup guides.

## Limitations and risks

### Privacy and cloud risk

- **No vendor cloud copy by default, but not "no external data" in every mode.** On the Tally PC the app reads locally and hands requested rows to the chosen AI app. If that AI app uses a cloud model (Claude, ChatGPT, Gemini, etc.), the rows go to that provider under its terms. With Ollama/LM Studio, data stays on the PC.
- **Optional relay and cloud management.** Office link and phone/web access pass requests/answers through MarketPing's relay. The vendor says it is sealed end to end, cannot read and keeps none. That is a vendor claim, not independently verified. Turning on "cloud management" stores the people added and their daily counts. The licence service sees email, billing details, licence key, computer names and daily usage counts; counts can be turned off. The app contacts the vendor for activation/licence refresh, daily update checks and (unless disabled) usage counts. Offline activation is available but still requires a code from the vendor.
- **Admin approval email can include books data.** An optional tick can show the party and amount of a big entry in the approval email; the vendor says these are wiped after the answer. Leave it off for strict confidentiality. The Learn page also describes an optional feature that opens a voucher in Tally and sends a picture of the Tally window to the AI app; "anything in the picture goes to your AI" and it can show more than the voucher — a real leak path if enabled.
- **If the vendor is offline or breached.** Local operation continues offline for the year, so an outage is mostly a licence/update/relay problem rather than loss of access. Vendor breach exposure is limited to account/billing metadata unless cloud management or the optional approval email is used, per the vendor's description. Data retention for the account metadata is not stated publicly.
- **Compared with Open Tally MCP.** Open Tally MCP has no relay at all, no vendor account in the data path, no telemetry, no update/usage pings (only GitHub updates), and no optional window screenshots or approval emails containing party/amount. Open Tally MCP's data path is Tally → local app → chosen AI app, and fully local with a local model. MCP for Tally matches that in default local mode but has extra remote/relay and account features that broaden the risk surface.

### Other limitations and risks

- **Closed-source paid app.** It is proprietary and requires a paid licence after 7 days. The code and server-side claims (relay encryption, no cloud copy) cannot be audited by users. Open Tally MCP is AGPL-3.0 open source.
- **Tally must be open unless the local copy is enabled.** Live reads require TallyPrime open with companies loaded and XML port 9000 on. The "Faster answers" copy is optional and local; entries wait if Tally is closed. Tally.ERP 9 is not supported.
- **Writes at the local PC still depend on chat "yes".** For the owner at the Tally PC, there is no independent server-side approval page; the AI app shows a preview and the user says yes. Approvals, admin lock and optional-voucher checks are the mitigations for staff and remote users. A prompt-injected or careless AI conversation could still attempt a write if the owner has enabled that level and says yes.
- **Tool count mismatch.** The site names 17 read tools but marketing says "more than twenty read tools"; the two write tool names are not published. The generic `query_collection`/`describe_collection` and `run_sql` tools expose arbitrary Tally fields/results and let the model write SQL, which is powerful but raises prompt-injection and data-minimisation concerns and is harder for small models than fixed report tools.
- **No skills/prompts, no named role matrix.** It has per-person permissions and admin locks, but not a full role system with per-company roles like some hosted rivals. No reusable skill files or prompt packs.
- **Price details can confuse.** Indian prices include "nothing added at checkout"; international prices are US$ with "no Indian tax"; higher US$179/399 figures from some earlier summaries were not listed at check. 7-day trial is on one computer. Business/Firm are yearly only; Solo lacks phone/web/Office link.
- **Client-side limits.** Using ChatGPT web/phone custom MCP requires plan/admin support; Gemini custom apps are limited to personal Google accounts in the US at check; Grok connectors depend on xAI. These are external app limits, not MarketPing's, but affect what users can actually connect.

## Model focus and small/local-model fit

MCP for Tally is one of the few competitors that explicitly supports local models and gives practical guidance: use Ollama through AnythingLLM or LM Studio, pick a tool-capable local model (not a `-cloud` Ollama model), `qwen3:8b` is a starting point, 16 GB RAM is comfortable, raise the context window to 16,000+ tokens if the model ignores tools, and ask one question at a time. It admits small models call tools less reliably and that 8B+ parameters do noticeably better. That is honest and aligns with Open Tally MCP's findings.

Its interface is not as deliberately small as Open Tally MCP: 17 named read tools (marketing says more than 20) plus write tools, including `run_sql`, generic collection queries and metadata tools. SQL generation and arbitrary collection queries tend to favour larger cloud models; small local models may pick wrong tools or write poor SQL, though the fixed report tools (`trial_balance`, `profit_and_loss`, `outstanding_bills`) are simple. It is not Claude-only and works with many clients, including local ones. Open Tally MCP differs with 12 fixed tools, no SQL surface, server-calculated totals, short paginated results, fuzzy master search with "did you mean", explicit debit/credit and skills/company notes. MCP for Tally is nevertheless the closest competitor on local-model support and gives more client setup options.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** Free and open source (AGPL-3.0) versus a paid closed app; no relay, no cloud management, no usage-count/update telemetry and no vendor account in the data path; 12-tool design with no SQL/generic collection surface, server totals and short results; built-in draft approval page with before/after edits, re-check against Tally just before posting, read-back after posting, duplicate handling, approval PIN, edit scope, logs kept 180 days (configurable) and AI-suggested company notes that need acceptance. The local setup is one EXE on Windows with web setup/approvals and a tray icon; no licence activation server and no annual fee.
- **Where this tool is ahead / what we can learn:** It already has GST sales/purchase and credit/debit notes, orders, stock items, bank statement PDF/Excel to entries, TDS fields, seven export formats (Excel, CSV, JSON, XML, SQLite, Markdown, HTML), optional vouchers that sit harmlessly in Tally until a person regularises them, batch approval by email, admin lock for shared PCs, local cache ("Faster answers") that works with Tally closed and shows freshness, Mac support, remote/phone/Office link, one-click setup for many AI apps, offline activation, and explicit local-model documentation. Learnings for Open Tally MCP: treat optional vouchers as a strong accountant-friendly draft mode; add report/export formats; prioritise GST sales/purchase, credit/debit notes and stock items (Beta 2); publish local-model setup guidance and model sizing; show data freshness/checked-against-Tally for any cache; consider a documented local cache and remote architecture only if privacy stays transparent; copy the clear no-card trial/refund and broad client guides.

## Practical checklist before relying on it

- Confirm the current plan, price and whether you need phone/web or Office link (Solo excludes them). Check the trial works on your TallyPrime version and XML port 9000 setup.
- Keep the app at "Only read" until you have checked reports against Tally; if enabling entries, start with optional vouchers so nothing counts until a person makes it regular in Tally.
- Decide whether the owner's own entries should require a separate approval step; the built-in approval email/admin lock is aimed at staff, phones and other computers, not the local owner's chat "yes".
- If using phone/web or Office link, read the relay and cloud-management terms; leave off the optional party/amount approval email and the optional voucher screenshot feature unless needed.
- Check local-model performance on your own PC: pick a local (non `-cloud`) tool-capable model, give at least 16k context, ask one question at a time, and compare totals with Tally.
- Verify export files open correctly (especially ₹/date formatting in Excel/CSV) and check whether `run_sql`/collection queries expose fields you would rather hide.
- Review the 30-day local activity log and backup arrangement, and remember a deleted voucher cannot be restored in Tally.
- Ask the vendor in writing about metadata retention, trial phone/web availability and the exact current tool list/count.

**Bottom line:** MCP for Tally is the closest commercial competitor on local privacy, offline operation and local-model support, and it is ahead of Open Tally MCP on exports, GST/inventory/TDS entry breadth and remote access. Open Tally MCP's counter is open source, no relay or vendor account, a stricter draft/approval workflow and a much smaller tool surface for small models.

## Sources

- [MCP for Tally home and feature pages](https://mcpfortally.com/) — overview, tools, exports, privacy, local models, AI clients, FAQ; checked 1 January 2027.
- [MCP for Tally pricing](https://mcpfortally.com/pricing) — India and US pricing, plans, trial, refund, renewal; checked 1 January 2027.
- [MCP for Tally llms.txt](https://mcpfortally.com/llms.txt) and [llms-full.txt](https://mcpfortally.com/llms-full.txt) — tool names, setup guides, entry levels, approvals, data handling and local model advice; checked 1 January 2027.
- [MCP for Tally Learn page](https://mcpfortally.com/learn) — entries, admin lock, approvals, optional vouchers, voucher screenshot feature, local cache; checked 1 January 2027.
- [MCP for Tally entries guide](https://mcpfortally.com/docs/entries) — write behaviour, four levels, approval rules, entry types, TDS/batches/cost centres; checked 1 January 2027.
- [MCP for Tally blog: bank statement PDF/Excel to entries](https://mcpfortally.com/blog/bank-statement-pdf-excel-to-tally) and [optional vouchers](https://mcpfortally.com/blog/accountant-check-ai-entries-optional-vouchers); checked 1 January 2027.
- [MCP for Tally terms](https://mcpfortally.com/terms) and [privacy](https://mcpfortally.com/privacy) linked from the site; checked 1 January 2027.

Uncertain or unverified: exact write tool names; whether "17 read tools" or "more than twenty" is current; US$179/399 figures in the brief were not found on live pages; independent verification of relay encryption/no-retention claims; retention period for licence/account metadata; whether phone/web access works during the free trial (some pages say Gemini/Grok available in trial, pricing says trial is on one computer).
