# The Usual Accountant (RYON)

Links: [theusualaccountant.com](https://theusualaccountant.com/) · [FAQ](https://theusualaccountant.com/faq) · [GitHub](https://github.com/usualaccountant/tally-mcp) · [Privacy](https://theusualaccountant.com/policy/privacy) · [Security](https://theusualaccountant.com/policy/security) · checked 1 January 2027

## Overview

The Usual Accountant is a hosted MCP server with a Windows companion app, operated by RYON (a sole proprietorship in Hyderabad, India; GSTIN 36AVBPV6074H1Z7). The Windows app reads TallyPrime or Tally ERP 9 books and syncs a copy to an India-hosted, per-tenant SQLCipher-encrypted store. The hosted MCP endpoint (`https://api.theusualaccountant.com/mcp`) then serves that copy to any MCP-compatible AI assistant over OAuth 2.0 with Dynamic Client Registration (DCR — the AI client can register itself during sign-in).

The main use is read-only questions: ledgers, balances, outstanding, vouchers, GST/TDS review, bank reconciliation, inventory and monthly summaries; it keeps working from any device after a sync, even with Tally and the PC off. The site also advertises a **beta narration-writing** feature: the AI can propose a narration change, shows a preview, writes only after the user says yes, and keeps the old text so it can be undone. Amounts, ledgers, GST, stock and dates are never changed, and no voucher is created or deleted. The public README and parts of the FAQ still describe the product as strictly read-only, so the write messaging is inconsistent (see limitations).

## At a glance

| Item | Detail |
|---|---|
| Type | Paid hosted cloud service (commercial, proprietary) with a Windows companion app |
| Licence / price (checked 1 Jan 2027) | One monthly plan: ₹649/month inclusive of GST. Auto-renew via Razorpay (UPI/cards/net banking); no annual plan listed. 15-day trial code `TUA8310062026` advertised on the homepage/checkout at check, while the FAQ says "No. You sign up, pay, and start using the product" — confirm both at checkout |
| Hosting / architecture | Books synced by a Windows app to a vendor cloud store on servers in India; per-tenant SQLCipher database; hosted Streamable HTTP MCP endpoint; one active Windows PC per account |
| AI clients | ChatGPT, Claude, Cursor, Gemini, Zed, internal AI environments and any MCP client; OAuth 2.0 with Dynamic Client Registration; listed in the official MCP Registry as `io.github.usualaccountant/tally-mcp` |
| Tools | 21 tools in total per README. Nine names are public: `list_companies`, `get_ledger_statement`, `get_balance_table`, `get_closing_balance`, `get_party_summary`, `search_vouchers`, `get_inventory_position`, `run_sql`, `smart_sync`. Other tools cover GST/TDS and bank reconciliation queries, but the full list requires a signed-in account |
| Writes | No voucher create/delete and no amount/ledger/GST/stock/date changes. Beta: narration-only editing with preview, approval and undo. Public README/FAQ still say "read-only by design" |
| Privacy | Copies books to a vendor cloud in India; vendor holds the per-tenant encryption key (not end-to-end encrypted, no bring-your-own-key); audit logs 12–13 months; 30-day soft delete/deletion window; Clerk identity provider in the US; website help bot sends messages to Anthropic in the US; analytics/Ads tags on the website |
| Best for | Owners, finance teams and CA firms who want answers from any phone/browser without keeping the Tally PC on, and who accept a vendor cloud copy of the books for that convenience |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ✅ | Ledger statements, balance tables, closing balances, party summaries, vouchers, inventory position, GST/TDS and bank reconciliation queries, monthly summaries; `run_sql` over synced data |
| Voucher write | ❌ | No voucher creation, deletion or changes to amounts, ledgers, GST, stock or dates. Only narration text can be changed (beta) |
| Master write | ❌ | No ledger/stock master creation or editing |
| Delete/edit | ⚠️ | Narration edit only (beta), with preview, approval and old text kept for undo. No editing or deleting vouchers/amounts/masters |
| Approval before posting | ✅ | For narration beta: every change is previewed and written only after the user says yes. Not a general voucher approval workflow because vouchers cannot be written |
| Batch/approval workflow | ⚠️ | No batch approval or multi-step approval document flow stated. Sync operations have Smart/Full modes and status panels; AI clients can be revoked |
| GST sales/purchase entry | ❌ | Cannot create vouchers or invoices |
| GST returns/reconciliation | ⚠️ | "GST review" queries are advertised, not GSTR-1/3B/2B preparation, filing or reconciliation |
| GST/accounting validation | ❌ | No write path, so no pre-post GST/accounting validation. Queries read synced data |
| TDS | ✅ | TDS review queries advertised (specific tool names not public) |
| Inventory/stock | ✅ | `get_inventory_position` and stock summary are synced; stock queries available |
| Bank reconciliation/statement import | ⚠️ | Bank reconciliation query/review is advertised ("bank reconciliation" in help list); no bank statement file upload, PDF import or OCR is stated |
| Document/OCR capture | ❌ | No invoice/bill scanning or document capture |
| Audit/compliance checks | ⚠️ | Privileged-action audit log kept 12–13 months and downloadable; no statutory audit, GST or TDS compliance checklist stated |
| Exports | ❌ | No report export formats advertised. Account data/log export is available as a JSON download from Account closure |
| Offline/local cache | ❌ | Hosted cloud copy; needs internet and the vendor service. Works with Tally/PC off only because the copy is in the cloud, not locally |
| Multi-company | ✅ | Windows app detects every company open in Tally; user chooses which to sync; multi-company access included |
| Multi-user/roles | ⚠️ | Invites/workspace sharing and MFA mentioned; one active Windows PC per account; no per-company role matrix or permission levels documented |
| Remote/phone/cloud access | ✅ | Hosted endpoint works from phone, browser, laptop or any device, any time after sync; answers reflect last successful sync |
| Skills/prompts | ❌ | No installable skills or prompt packs stated |
| Local-model support | ❌ | Hosted cloud store and remote MCP; no local/offline model option advertised. Even a local MCP client would query the vendor's cloud copy |
| Privacy/no vendor cloud | ❌ | Books are copied to vendor cloud servers in India; vendor holds encryption keys; not E2EE; no BYOK; subprocessors include Clerk (US) and Anthropic (US, help bot); website analytics/ads |
| Easy install for non-technical user | ✅ | Per-user Windows installer (no admin rights, ~80 MB idle), pair the app, choose companies, sync, connect AI via OAuth. Tally must be open and have a stable internet connection during sync; first sync usually 1–10 minutes |

## Strengths

- **Answers away from the office.** Once synced, questions work from any phone or browser, even with Tally and the office PC off. Smart Sync pulls only changes; Full Sync rebuilds a company. This is a genuine convenience Open Tally MCP does not offer.
- **Strong access plumbing.** OAuth 2.0 with Dynamic Client Registration, revocable AI clients, MFA, short-lived sessions and a listing in the official MCP Registry. The hosted endpoint is easy to add in ChatGPT, Claude, Cursor or Gemini.
- **Serious published security detail.** Per-tenant SQLCipher databases, TLS 1.2/1.3, hashed tokens, workspace isolation tests, nightly encrypted backups, audit log, rate limits, documented retention and deletion windows. The security page also honestly lists what it does *not* do (no E2EE, no BYOK, no SOC 2/ISO 27001, single region).
- **Broad accountant query set.** 21 tools including `run_sql`, `smart_sync`, balance tables, voucher search, inventory position, party summary, plus GST/TDS/bank reconciliation review. Supports TallyPrime and Tally ERP 9, multi-company and CA firms.
- **Low-risk first write step.** Narration-only editing with preview, approval and undo is a small, reversible write that adds value without touching amounts, ledgers, GST or stock. Owners can inspect the change before it happens.
- **Clear single price.** ₹649/month inclusive of GST, self-serve cancellation, Razorpay payments, UPI support. Free calculators for EMI/TDS/TCS/GST are a useful lead magnet.

## Limitations and risks

### Privacy and cloud risk (important)

- **Full copy of the books sits on vendor servers.** Tally data — vouchers, ledgers, masters, GST details, trial balance, P&L, balance sheet, stock summary — is copied out of the PC to a vendor cloud in India. The vendor, not the accountant, runs the server holding it. The per-tenant SQLCipher encryption protects data at rest, but **the encryption key is held inside the vendor's infrastructure** so the service can answer queries. That means the vendor (and anyone who compromises its infrastructure or master key) can decrypt a workspace. This is explicitly not end-to-end encryption and bring-your-own-key is not offered.
- **Who can see what.** The vendor's policy says you and the AI clients you connect can see data; privileged actions (AI queries, log downloads) are audit-logged. There is no independent certification (no SOC 2 or ISO 27001 claimed). The production setup is a single virtual private server in India with Cloudflare in front; one region, no multi-region replication. If that server or master key is compromised, client books are exposed; if the vendor is offline, the MCP service stops and syncing pauses (Tally itself is untouched, but hosted questions fail).
- **Other parties and regions.** Sign-in is through Clerk (United States). The public website help bot sends typed messages to Anthropic in the United States. The website uses Microsoft Clarity and a Google Ads tag (the privacy policy says using the site agrees to these; the security page says Clarity loads only with analytics consent — check cookie settings). AI clients receive the slice of data needed for each question and process it under their own terms (for example Claude or ChatGPT in the cloud). Tally data itself is stated to stay in India, but account and identity metadata crosses borders.
- **Retention and deletion.** Workspace data is kept for 30 days after closing an account (soft delete, recoverable) and then hard-deleted; audit logs are kept 12–13 months; nightly backups are kept 30 days in a different-region object store. If a renewal payment fails, the FAQ says the workspace pauses and data is removed after seven days (softer/different from the 30-day closure window — check the exact state). Account sign-in, business profile and payment history remain after deletion.
- **Freshness and completeness are not live.** Answers are only as fresh as the last sync; stale numbers are a stated FAQ issue. The window during which Tally was open and the period set in Tally (Alt+F2) determines what gets synced: if the period is narrower than the history, vouchers or reports can be missing or disagree. The app picks up companies only when they are loaded in Tally. A sync also depends on a stable internet connection and can make Tally busy for a few minutes.
- **Compared with Open Tally MCP.** Open Tally MCP has no vendor cloud, no relay, no copy of the books outside the PC, no vendor-held keys, no telemetry, no analytics/identity subprocessors and no internet dependency for operation. Data stays in Tally and on the PC; a local model keeps the full path local. The Usual Accountant's convenience of asking when Tally is off is bought with exactly the risk Open Tally MCP avoids: a third-party copy of the books and a vendor that can read them.

### Other limitations and risks

- **Write scope is tiny and messaging is contradictory.** It cannot create vouchers, post entries, approve drafts, edit amounts or delete anything. The beta narration write is useful but narrow. Meanwhile GitHub README and FAQ say "read-only by design" and "the app never writes back to Tally", while the homepage advertises narration writing beta — this needs clarity before relying on the copy. The narration feature may be beta and change.
- **21 tools and raw SQL.** `run_sql` lets the assistant query synced tables directly; the schema is not public and small models may write incorrect SQL or pick the wrong tool. `smart_sync` lets the assistant trigger a sync action. The full list of 21 tools is not public without signing in, so an exact capability audit is impossible.
- **No local models, no offline mode.** A local AI app cannot keep the path local because the data sits in the vendor cloud. Hosted availability depends on the vendor staying online.
- **Pricing/trial inconsistency.** Homepage advertises a 15-day free trial with code `TUA8310062026`; FAQ says there is no free trial and you pay before starting. Verify at checkout; code/offer may end.
- **Operational constraints.** One active Windows PC per account; Windows only; Tally must be open during sync; first sync of a normal company takes 1–10 minutes; no admin rights needed; Tally should preferably run as administrator per FAQ. No role matrix or multi-step approval workflow documented.
- **No export or OCR.** Reports cannot be exported in Excel/CSV through the product as documented; only personal-data/log JSON download. No document capture.

## Model focus and small/local-model fit

The Usual Accountant is aimed at any MCP assistant, not Claude only: ChatGPT, Claude, Cursor, Gemini, Zed, internal AI and custom MCP clients all connect through the hosted endpoint. It does not support local models or offline use because the books live in the vendor cloud.

The tool surface is large (21 tools) and includes `run_sql` (the model composes SQL) and `smart_sync` (the model triggers an action), plus balance tables and voucher search. That design rewards capable cloud models with good reasoning and schema understanding; it does not show the deliberate small-model choices of Open Tally MCP (12 fixed tools, no SQL, server-calculated totals, short paginated results, fuzzy master search, explicit debit/credit, skills/prompt guidance). The site says tools return "correct debit and credit, with full detail down to each voucher", which is helpful, but raw SQL remains a small-model risk. For local privacy or small local models, Open Tally MCP is the safer fit.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** Books never leave the PC; no vendor cloud, no relay, no vendor-held encryption key, no telemetry, no account/billing/identity subprocessors; works offline and with local models end to end; free and open source (AGPL-3.0) versus ₹649/month proprietary; full accountant-safe write workflow (journal, payment, receipt, contra, ledgers) with drafts, before/after edits, re-check against Tally, read-back, duplicate checks, approval PIN, log and company notes; 12-tool small-model design with no SQL surface; live Tally figures rather than last-sync snapshots; no sync window/period gotchas; no contradiction about read-only vs write.
- **Where this tool is ahead / what we can learn:** Hosted always-available access from any device even when Tally/PC is off; OAuth 2.0 Dynamic Client Registration and official MCP registry listing; 21 tools covering `run_sql`, `smart_sync`, balance tables, party summary, inventory position, GST/TDS/bank reconciliation review; Smart/Full sync with progress/status pills; India-hosted per-tenant SQLCipher with a detailed, honest security/privacy/retention page and subprocessor disclosure; Tally ERP 9 support; narration-only beta write with undo; transparent single price, self-serve cancellation, help guides and free calculators. Learnings: publish a clear security/retention/deletion page; use explicit data-freshness labels; offer a low-risk narration edit; if a hosted/remote mode is ever considered, use OAuth and per-tenant isolation rather than shared keys; avoid marketing "read-only" when a write beta exists.

## Practical checklist before relying on it

- Confirm the trial code `TUA8310062026` at checkout and what it includes; the FAQ says there is no free trial, so get the commercial terms in writing.
- Decide whether a vendor cloud copy of client books is acceptable. If not, stop here: it is not a local product. Ask for the data-processing agreement, subprocessor list, security contact and incident history.
- Ask how backup encryption keys and the per-tenant master key are protected, who can access them, and how the workspace is restored after accidental deletion.
- Check sync freshness and scope before every review: ensure Tally is open, the period covers full history (Alt+F2), and Smart Sync reports success; understand that answers are stale until the next sync.
- Test whether narration writing beta is enabled for your account, and confirm that every change previews and keeps the old narration for undo. Do not assume voucher writes exist.
- Review tool access with your AI provider: run_sql can expose a lot of data, and any connected assistant sees whatever slice it requests under that provider's terms.
- Plan for account closure: export logs, cancel, and confirm deletion timelines (30-day restore window, 30-day backup retention, 12-13 month audit logs).

**Bottom line:** The Usual Accountant is a polished hosted service for asking questions from anywhere, with strong OAuth plumbing, published security detail and a low-risk narration beta. Its core trade-off is a vendor cloud copy of the books with vendor-held keys, which Open Tally MCP avoids entirely; Open Tally MCP should learn from its security documentation, sync UX and low-risk narration editing.

## Sources

- [The Usual Accountant home](https://theusualaccountant.com/) — overview, narration beta, how it works, pricing ₹649/month incl GST, trial code `TUA8310062026`, data control claims; checked 1 January 2027.
- [The Usual Accountant FAQ](https://theusualaccountant.com/faq) — sync behaviour, one PC per account, trial "No", data location/encryption, retention, renewal/cancellation, Tally open/period requirements, about 80 MB idle, 1–10 minute first sync; checked 1 January 2027.
- [The Usual Accountant help](https://theusualaccountant.com/help) and [Tally MCP page](https://theusualaccountant.com/tally-mcp-server) — sync status pills, queue timeout, named tools; checked 1 January 2027.
- [GitHub: usualaccountant/tally-mcp](https://github.com/usualaccountant/tally-mcp) — hosted endpoint, 21 tools, OAuth 2.0 DCR, India per-tenant SQLCipher, commercial/proprietary, read-only README; checked 1 January 2027.
- [Privacy policy](https://theusualaccountant.com/policy/privacy) and [Security page](https://theusualaccountant.com/policy/security) — data collected, India hosting, SQLCipher/master key, Clerk, Anthropic help bot, Clarity/Google Ads, retention, backups, single VPS, no BYOK/E2EE, no SOC 2/ISO, non-do list; checked 1 January 2027.
- [Official MCP Registry: io.github.usualaccountant/tally-mcp](https://registry.modelcontextprotocol.io/v0.1/servers?search=usualaccountant&version=latest) — listed at check; checked 1 January 2027.

Uncertain or unverified: full list and names of all 21 tools; exact narration-write tool and status; whether trial code works at checkout (FAQ contradicts homepage); whether bank reconciliation includes statement import; exact workspace deletion timing on failed renewal (7 vs 30 days); retention period for account/billing metadata; whether multi-user roles exist beyond workspace invites; encryption key management details beyond "held inside our infrastructure".
