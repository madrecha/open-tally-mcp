# Other community Tally MCP projects

Links: see each project below · checked 1 January 2027

## How to read this file

Dozens of free community MCP servers for TallyPrime appeared in 2026. This file covers the
substantive ones not given their own comparison page (see the [index](README.md) for PNPC,
anshveerturna, MarketingBNG, TallyGuard and tally-compliance-mcp, and for the leading projects),
then lists the long tail of tiny or experimental repositories.

All facts come from each project's README and GitHub metadata checked on 1 January 2027. Many are
early prototypes, mock-tested only, or have no licence file — popularity stars do not imply
quality or safety. "No licence file" means default copyright applies even if a README badge says
MIT. Privacy notes are about where the books go; with any MCP server connected to a cloud AI app,
whatever it reads is also sent to that AI provider. With a local model the path can stay on the PC.

## Summary capability matrix (16 substantive projects)

Legend: ✅ yes · ❌ no · ⚠️ partial/limited/unclear

| Project | Reads/reports | Voucher write | Master write | Edit/delete | Preview/approval | GST/TDS | Stock/bank | OCR/exports |
|---|---|---|---|---|---|---|---|---|
| smeetsomaiya/tallyprime-mcp-server | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ stock reads | ❌ |
| ShrutiSaagar/tally-prime-mcp | ✅ | ✅ | ✅ | ⚠️ voucher alter/cancel | ❌ | ⚠️ GST fields | ⚠️ stock reports | ❌ |
| vaijaaaaa/Tally-MCP-Server | ✅ | ✅ | ✅ create | ❌ | ❌ | ❌ | ⚠️ stock reports | ❌ SQL cache |
| gargcamanish-tech/tally-prime-mcp | ✅ | ✅ | ✅ | ✅ | ⚠️ dry-run/confirm flags | ⚠️ tax lines only | ⚠️ stock vch, no bank | ⚠️ auto backup |
| morton07ai-lab/tally-read-mcp | ✅ 39 tools | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ bills/stock reads | ⚠️ SQL cache |
| arihantdaga/account-ai-for-tally | ✅ | ✅ | ✅ | ⚠️ cancel/delete masters | ❌ | ❌ | ⚠️ stock/outstanding | ❌ SQL cache |
| taxor-ai/tally-mcp | ⚠️ limited | ✅ | ⚠️ ledger | ❌ | ❌ | ❌ | ❌ | ❌ |
| suhrith13/tallyprime-claude-connector | ✅ | ✅ off by default | ❌ | ❌ | ✅ preview + confirm | ⚠️ GST summary | ⚠️ stock/ageing | ❌ |
| rishiksaib/india-stack-mcp | ✅ | ✅ | ⚠️ ledger create | ⚠️ delete voucher | ✅ dry-run + dialog | ⚠️ GST only | ❌ | ✅ JSON/audit |
| jazz009-gif/tally-mcp | ✅ | ✅ | ❌ | ❌ | ❌ | ⚠️ GST summary | ❌ | ❌ skills |
| yousufkidiya17/tally-mcp | ✅ 70 tools | ✅ | ✅ | ⚠️ delete, alter masters | ✅ token-enforced | ⚠️ GST returns | ✅ bank/stock | ⚠️ PDF invoice |
| kunallu/tally-prime-mcp | ✅ | ✅ | ⚠️ ledger create | ❌ | ✅ two-stage token | ⚠️ VAT/TDS view | ⚠️ stock | ⚠️ JSON/SQLite |
| dave8172/tally-aiagent | ⚠️ masters/reads | ✅ create only | ⚠️ stock item create | ❌ | ✅ prepare/read-back | ⚠️ GST sale fields | ⚠️ stock item | ❌ |
| catirths-collab/mytaxledger-tally-mcp | ⚠️ inherited | ✅ | ✅ | ⚠️ inherited | ⚠️ only new 4 tools | ⚠️ setup/posting | ❌ | ❌ |
| alok8532/ai-accounting-automation | ⚠️ receivables | ⚠️ retainers only | ⚠️ in retainer flow | ❌ | ⚠️ approvalCode | ❌ | ❌ | ⚠️ email drafts |
| cavishal04/tallyprime-mcp | ⚠️ 13, unverified | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ stock reads | ❌ |

## Facts at a glance (16 substantive projects)

| Project | Licence | Language | Stars | Tools | Hosting / privacy | Model focus / install |
|---|---|---|---|---|---|---|
| smeetsomaiya/tallyprime-mcp-server | MIT | JS/TS | 2 | 24 | Local/office network, no telemetry | Claude, ChatGPT, Codex; `.mcpb`/npx |
| ShrutiSaagar/tally-prime-mcp | MIT | TS | 1 | 27 | Local Node process | Claude/Cowork/ChatGPT/Cursor; manual build |
| vaijaaaaa/Tally-MCP-Server | No licence file | TS | 3 | 17 | Local, optional HTTP token, PGLite | Claude Desktop; `.dxt`/manual config |
| gargcamanish-tech/tally-prime-mcp | MIT | JS | 0 | 21 | Local, automatic local backups | Claude Desktop `.mcpb`; writes on by default |
| morton07ai-lab/tally-read-mcp | ISC (PNPC) | TS | 0 | 39 | Local, optional HTTP bearer token | ChatGPT/Claude MIS; manual build |
| arihantdaga/account-ai-for-tally | MIT | TS | 0 | not stated | Local binary + setup page, LAN Tally | Claude; Windows/macOS binary |
| taxor-ai/tally-mcp | README says MIT, no file | Go | 6 | 10 | Local, no cloud | Claude Desktop; `.mcpb`/binaries |
| suhrith13/tallyprime-claude-connector | MIT | TS | 1 | 12 | Local Windows, local audit log | Claude Desktop only; `.mcpb` |
| rishiksaib/india-stack-mcp | Apache-2.0 | TS | 2 | 28 (Tally 13) | Local Tally; optional Zoho cloud | Agents/any MCP client; source build |
| jazz009-gif/tally-mcp | MIT | TS | 0 | 8 | Local, no cloud | Claude Code/Codex/Cursor; plugin/skills |
| yousufkidiya17/tally-mcp | README badge MIT, no file | Python | 0 | 70 | Local stdio; local JSON cache | Any AI agent; manual Python setup |
| kunallu/tally-prime-mcp | MIT | Python stdlib | 0 | 24 | Local, local SQLite analytics | Antigravity/any stdio; zero deps |
| dave8172/tally-aiagent | MIT | Python | 2 | not stated (library + MCP) | Local library/CLI/MCP | Agent developers; pip install + wizard |
| catirths-collab/mytaxledger-tally-mcp | MIT | JS | 0 | inherited + 4 | Local `.mcpb`; mock-tested | Claude Desktop; experimental |
| alok8532/ai-accounting-automation | No licence file | JS | 0 | small set | Local Tally; optional Gmail drafts | Agent workflow; source/config |
| cavishal04/tallyprime-mcp | Apache-2.0 | Python | 1 | 13 | Local 127.0.0.1, read-only | Claude Desktop/Cursor; alpha, mock-only |

## Per-project notes

### smeetsomaiya/tallyprime-mcp-server

A friendly, well-written 24-tool server by Smeet Somaiya (MIT; TypeScript; 2 stars; last push 1 Jan
2027). Installs as a one-click Claude Desktop `.mcpb`, a Claude Code plugin, or via `npx` for
ChatGPT Desktop/Codex; Tally may be on the same PC or another PC on the office LAN. Almost every
tool is read-only (companies, ledgers/vouchers, reports, outstanding, payslip); the single write
tool is `create_company`. **Privacy:** local process, contacts only the configured Tally URL, no
telemetry; Tally answers go to the chosen AI app. **Model focus:** Claude/ChatGPT/Codex cloud
assistants; 24 tools is moderate, no local-model/small-model guide. **Open Tally comparison:**
Open Tally MCP has voucher preparation/approval, GST plans, local-model design and a single
Windows EXE with approval web page; this project is simpler (read-mostly) and easier for
ChatGPT/Codex users via npm/npx. **Sources:** [repo](https://github.com/smeetsomaiya/tallyprime-mcp-server)
README, checked 1 Jan 2027.

### ShrutiSaagar/tally-prime-mcp

A 27-tool TypeScript server (MIT; 1 star; last push 4 Dec 2026) for Claude Cowork, Claude Desktop,
Claude in Chrome, ChatGPT Desktop, Perplexity Desktop, Cursor and other MCP clients. It has
masters (create/alter ledgers, groups, stock items, units, godowns, cost centres), vouchers
(create/alter/cancel, item invoices), 13 reports and a `tally_raw_request` escape hatch.
**Privacy:** local Node process; no telemetry described; `tally_raw_request` can send arbitrary XML
to Tally. **Model focus:** broad multi-client support for large agents; 27 tools and raw XML are
not small-model friendly. Signed amounts (negative debit) require model care. **Open Tally
comparison:** Open Tally MCP is safer by default (read-only default, drafts, human approval, PIN,
local EXE, GST-aware checks planned) and avoids raw XML; this project has more reports/master
tools and multi-client reach, but direct writes with no approval or audit. **Sources:**
[repo](https://github.com/ShrutiSaagar/tally-prime-mcp) README, checked 1 Jan 2027.

### vaijaaaaa/Tally-MCP-Server

A 17-tool TypeScript server (3 stars; last push 6 Aug 2026) that PNPC credits as an early
inspiration. Reads ledgers, stock, groups, voucher types, cost centres, day book, P&L, balance
sheet, trial balance, stock summary, bills; creates ledgers, groups, stock items and vouchers;
adds a PGLite SQL cache (`sync_to_sql`, `query_sql`). Local stdio plus optional HTTP with a bearer
token; `.dxt` extension packaging. **Licence:** no licence file detected; treat as all rights
reserved despite being public. **Privacy:** local by default; HTTP mode is an exposure risk if
misconfigured. **Model focus:** Claude Desktop docs and manual config; SQL cache and 17 tools suit
large models; no local-model notes. **Open Tally comparison:** Open Tally MCP adds approval,
delete/edit workflow, GST plans, a GUI and clear licensing; this project has a useful SQL cache
and remote token mode, but no edit/delete, no approval and no licence clarity. **Sources:**
[repo](https://github.com/vaijaaaaa/Tally-MCP-Server) README, checked 1 Jan 2027.

### gargcamanish-tech/tally-prime-mcp

A 21-tool Claude Desktop extension (MIT; JavaScript; 0 stars; last push 8 Oct 2026) that reads,
creates, alters and deletes vouchers, invoices, stock journals, ledgers, stock items and other
masters. Its standout feature is an automatic backup of the company data folder to
`Desktop\Tally Backups` before every write (verified copy; 30 kept), with two-step confirmation for
opening balance/stock changes and `confirm: true` for deletes plus `dry_run`. Tested on live
TallyPrime 6.1 with 36 e2e checks. **Privacy:** local, backups on local disk, no cloud. **Risks:**
read-only mode is off by default in the extension settings; there is an `import_raw_xml` tool; GST
amounts are not computed on import and must be supplied as ledger lines. **Model focus:** Claude
Desktop; relies on Claude to calculate GST and review proposals; no local-model support. **Open
Tally comparison:** Open Tally MCP is safer by default (read-only/write-after-approval, web
approval queue, PIN, local model fit, packaged EXE); this project's automatic company-folder backup
and live TallyPrime 6.1 testing are worth learning, but raw XML and default writes offset the
backup. **Sources:** [repo](https://github.com/gargcamanish-tech/tally-prime-mcp) README, checked
1 Jan 2027.

### morton07ai-lab/tally-read-mcp

A strictly read-only 39-tool TypeScript server (ISC licence based on PNPC's readers; 0 stars; last
push 20 Dec 2026). It exposes 32 reader/cache tools, six MIS readers and company discovery;
multi-company request-scoped reads; in-memory SQL cache with read-only `query_sql`; stdio and
Streamable HTTP with bearer token (remote for ChatGPT behind HTTPS proxy; no OAuth). A gateway
rejects Import/Execute/Action/Function and mutation payloads before network transmission.
**Privacy:** local; remote HTTP requires token and tunnel/proxy; caches vanish on restart.
**Model focus:** explicit ChatGPT MIS workflow and Claude setup prompt; 39 tools plus SQL is for
capable cloud models, not small local models. **Open Tally comparison:** Open Tally MCP handles
writes safely with approval and a friendly GUI; this project is stronger for strict read-only MIS
analysis, multi-company ML-style SQL drill-down and remote ChatGPT access, and its pre-send write
guard is a good pattern. **Sources:**
[repo](https://github.com/morton07ai-lab/tally-read-mcp) README, checked 1 Jan 2027.

### arihantdaga/account-ai-for-tally

A single-binary TypeScript/Node 22 server (MIT; 0 stars; last push 7 Dec 2026) for Windows and
macOS, with a local setup panel at `127.0.0.1:4321` that tests Tally and adds itself to Claude
Desktop/Code. Reports (trial balance, P&L, balance sheet, chart of accounts, stock, outstanding,
ledger/stock statements), SQL over cached reports (`query-database`), master create/update/delete
and opening balances, voucher create/cancel. On the office LAN it can reach Tally on another PC.
**Privacy:** local only, talks directly to Tally, keeps no external state; report cache is
in-memory SQLite. **Model focus:** Claude-first button setup, but useful for any MCP client via
`--mcp`; no local-model guide or small-model tuning mentioned. **Open Tally comparison:** closest
in packaging spirit to Open Tally MCP (single binary + local setup page); Open Tally MCP adds
approval/drafts/PIN, read-only default, GST plans and detailed log. This project has
cross-platform binaries (macOS) and LAN Tally connection, which Open Tally MCP v1 lacks, but no
approval workflow is described. **Sources:**
[repo](https://github.com/arihantdaga/account-ai-for-tally) README, checked 1 Jan 2027.

### taxor-ai/tally-mcp

A compact Go server packaged as a Claude Desktop `.mcpb` extension (README says MIT but no licence
file detected; 6 stars; last push 22 Jun 2026; macOS/Linux/Windows binaries). Ten tools: companies,
ledgers/details, debtors/creditors, sales/journal vouchers, create ledger/sales voucher/journal
voucher. **Privacy:** local, no separate cloud service, no vendor cloud. **Concerns:** docs talk
about "XML-RPC" and port 9900 (Tally's XML/HTTP gateway is normally port 9000) — likely
outdated/inaccurate; direct writes with no approval or read-only mode. **Model focus:** Claude
Desktop only; 10 tools is small enough for modest models, but no local-model documentation.
**Open Tally comparison:** Open Tally MCP has broader verified features, approval workflow, local
model design and clear licence; this project is a small Go cross-platform binary worth studying
for compact packaging, but its protocol details and licence need verification. **Sources:**
[repo](https://github.com/taxor-ai/tally-mcp) README and repo contents, checked 1 Jan 2027.

### suhrith13/tallyprime-claude-connector

A polished Windows-only Claude Desktop `.mcpb` connector (MIT; 1 star; last push 13 Nov 2026; 12
tools), written with strong accounting validation and honest documentation. Reports, bill-wise
outstanding with ageing, GST summary, ledger/day book/stock; voucher writing is **off by default**
and exposes a preview tool that checks ledgers, Dr=Cr, GST head pairing, GST rate from ledger name,
voucher type, date and Educational Mode restrictions; duplicate guard (15 min), timeout-safe
messaging and local audit log. Writes are accounting vouchers only (no masters, edit/delete,
inventory invoices). Tested on real TallyPrime 7.2 Educational Mode; licensed mode not yet tested.
**Privacy:** local only; developer receives nothing; audit log on PC. **Model focus:** Claude
Desktop only; 12 tools, deterministic validation and clear prompts make it moderately
small-model-friendly, though no local-model support. **Open Tally comparison:** Open Tally MCP
matches its 12-tool discipline but adds a web approval queue/PIN, draft edit/reject, master
writes, GST sales/purchase planned, and local-model tuning. This project is ahead in some voucher
validation (CGST/SGST pairing, GST-rate-in-name check, Educational Mode date checks, duplicate
guard) and candid changelog; these are good checks to borrow. **Sources:**
[repo](https://github.com/suhrith13/tallyprime-claude-connector) README, checked 1 Jan 2027.

### rishiksaib/india-stack-mcp

An Apache-2.0 TypeScript monorepo (2 stars; last push 1 Nov 2026) with three connectors: Tally (13
tools, beta, verified 30/30 live checks on TallyPrime 7.2), Zoho Books (11 tools, cloud OAuth) and
GST (4 tools: GSTIN validation, e-invoice JSON build, GSTR-2B reconciliation; no IRP/GSP
integration). Writes are dry-run first (`dry_run: false` to commit), with idempotency keys,
destructive delete confirmation dialog, balance checks and a redacted hash-chained audit log.
**Privacy:** Tally data stays local; the optional Zoho Books connector sends data to Zoho cloud
with OAuth credentials. **Model focus:** aimed at "frontier agents" and any MCP client; 28 tools
and JSON/audit rigor suit large models; no local-model notes. **Open Tally comparison:** Open Tally
MCP is simpler for accountants and has human approval UI/PIN; this project is ahead on
idempotency keys, hash-chained redacted audit log, GSTIN/e-invoice/GSTR-2B tooling and
multi-connector scope. **Sources:** [repo](https://github.com/rishiksaib/india-stack-mcp) README,
checked 1 Jan 2027.

### jazz009-gif/tally-mcp

An MIT TypeScript server (0 stars; last push 23 Dec 2026) with 8 tools (connection, companies,
ledgers, ledger summary, trial balance, P&L, GST summary, create voucher), plus four agent skills
(ledger query, GST reconciliation, invoice entry, daily reports) and a Claude Code plugin.
**Privacy:** localhost only, no cloud. **Model focus:** Claude Code, Codex, Cursor; skills encode
workflows and are a good pattern; 8 tools is approachable, though no local-model plumbing is
documented. **Open Tally comparison:** Open Tally MCP has approval, local EXE/GUI, broader writes
and local-model design; this project shows how lightweight agent skills can be packaged with a
server and has an open-core roadmap (Pro: TDS, e-invoice IRP, bank reconciliation, WhatsApp
digests). Direct writes with no approval are a concern. **Sources:**
[repo](https://github.com/jazz009-gif/tally-mcp) README, checked 1 Jan 2027.

### yousufkidiya17/tally-mcp

A 70-tool Python stdio server (README badge says MIT; no licence file detected; 0 stars; last push
16 Oct 2026). Covers groups, ledgers, voucher types, inventory, 9 voucher types, 19 reports
(including GSTR-1/3B/9, bank reconciliation, ageing, PDF invoice export). Writes are preview-first
with a short-lived single-use `confirm_token` bound to operation/company/payload; company pinning
is fail-closed; delete validation uses fresh exports; 4-hour local master cache. The README candidly
says a token proves the preview ran, not that a human reviewed it. **Privacy:** local stdio, local
JSON cache; warns Tally HTTP is unauthenticated; default port in docs is 9999 (unusual; Tally
usually 9000). **Model focus:** any AI agent, Hinglish/English responses; 70 tools and raw reports
favour large models. **Licence:** ambiguous (no file). **Open Tally comparison:** Open Tally MCP
has a real human approval queue/PIN, default read-only, packaged EXE and local-model design; this
project is ahead on enforced confirm tokens, company pinning, GST return outputs and breadth.
**Sources:** [repo](https://github.com/yousufkidiya17/tally-mcp) README, checked 1 Jan 2027.

### kunallu/tally-prime-mcp

A zero-dependency Python 3 stdio server (MIT; 0 stars; last push 28 Dec 2026; 24 tools) built for
full-year analysis: single-threaded mutex, timeout circuit breaker, explicit TDL date filters,
UTF-16LE Devanagari/Nepali support, local SQLite analytics views, and two-stage guarded writes
(`preview_id` SHA-256 with 10-minute TTL + `tally_confirm_import`), optional read-only block.
**Privacy:** local process with local SQLite cache/analytics; no cloud. **Model focus:** any MCP
client, mentions Antigravity; 24 tools and analytics views; no local-model guide, though
zero-dependency and compact results help. **Open Tally comparison:** Open Tally MCP offers the
accountant-friendly GUI, approval queue/PIN and GST plans; kunallu is stronger on zero-dependency
deployment, Indian-language names, libSQLite offline analytics and reliability guards. The
two-stage token and mutex/circuit-breaker engineering are good ideas; it needs Python and manual
MCP config and has no approval UI. **Sources:**
[repo](https://github.com/kunallu/tally-prime-mcp) README, checked 1 Jan 2027.

### dave8172/tally-aiagent

An MIT Python library plus optional MCP server (2 stars; last push 19 Dec 2026) built around one
sharp Tally failure mode: Tally silently creates a new master for an unrecognised name. It insists
names come from Tally, refuses ambiguous matches, uses a structural two-step prepare→post API,
reads every voucher back and compares it, and keeps money in exact decimals. Create-only (purchase,
journal, sales tested live, plus stock item create). **Privacy:** local; warns Tally HTTP is
unencrypted; no vendor cloud. **Model focus:** agent/developer library (MCP extra available), CLI
wizard; not a full accounting assistant, so no reports suite/local-model guide. **Open Tally
comparison:** Open Tally MCP already has fuzzy ledger suggestions, duplicate checks, read-back
and approval, plus full reporting/workflow/GUI. This project's stricter "never create a name from
the model" rule, read-back diff reporting, paisa-exact rounding and structural
prepare-vs-post separation are valuable correctness lessons for Open Tally MCP's write path.
**Sources:** [repo](https://github.com/dave8172/tally-aiagent) README, checked 1 Jan 2027.

### catirths-collab/mytaxledger-tally-mcp

An experimental MIT `.mcpb` extension (0 stars; last push 23 Dec 2026) derived from
dhananjay1405/tally-mcp-server 7.15.0. Adds four tools: `gst-setup`, `tds-setup`, `voucher-sales`,
`voucher-purchase`; the new voucher tools use preview plus a 10-minute single-use confirmation
UUID, but inherited write tools keep their old behaviour and do not use the preview gate. Mock
tested only, pending live TallyPrime verification. Explicitly not supported: company feature
activation, statutory rate selection, thresholds, inventory, HSN allocation, RCM, cess,
e-invoicing, filing, automated TDS. **Privacy:** local extension; standalone HTTP server excluded.
**Model focus:** Claude desktop extension; operator must supply rates, TDS base and ledgers; no
approval UI, no local-model notes. **Open Tally comparison:** Open Tally MCP has consistent
approval for every write, default safety and broader accounting; this project is a narrow early
experiment in GST/TDS ledger setup and voucher helpers. Its explicit scope statement is a good
example of honest limitation reporting. **Sources:**
[repo](https://github.com/catirths-collab/mytaxledger-tally-mcp) README, checked 1 Jan 2027.

### alok8532/ai-accounting-automation

A small JavaScript project (no licence file detected; 0 stars; last push 10 Nov 2026) with a local
read-only Tally MCP server (status, ledgers, receivables, ageing, vouchers) plus a narrow write
path: preview retainer invoices, return an `approvalCode`, and create them only with that code.
It also drafts payment-reminder emails locally or as Gmail drafts (never sends) and keeps an audit
log. Rules were tested against simulated Tally, not live books (README/docs). **Privacy:** local
Tally reads; optional Gmail integration creates drafts in Google's cloud via OAuth, so email
draft content is stored by Google. **Model focus:** agent automation workflow for receivables,
not general bookkeeping; tiny tool count, no local-model guide. **Open Tally comparison:** Open
Tally MCP has broad voucher/master workflows, human approval page/PIN and GST plans; this project
is niche and early but its approval-code pattern for a batch and "draft email only, never send"
discipline are sensible safety examples. **Sources:**
[repo](https://github.com/alok8532/ai-accounting-automation) source/package files and linked
`docs/ACCOUNTING_RULES.md`, checked 1 Jan 2027 (no root README).

### cavishal04/tallyprime-mcp

An Apache-2.0 Python read-only server (1 star; last push 2 Oct 2026; 13 tools) at v0.1.0 alpha.
Tools cover connection, companies, ledgers, vouchers, trial balance, P&L, balance sheet,
receivables, payables, stock items/summary. No write tools, no raw XML escape hatch, binds
127.0.0.1, input validation and basic redaction. **Important caveat:** XML shapes have **not** been
verified against a live TallyPrime; 98 unit tests use hand-built mock fixtures and integration
tests are skipped by default. **Privacy:** local, no cloud; README correctly notes AI client
privacy applies to returned data. **Model focus:** Claude Desktop/Cursor/any MCP stdio; clean
typed JSON but unproven; 13 tools. **Open Tally comparison:** Open Tally MCP is a working,
trialed product with writes/approval and local models; cavishal04 is a cleanly structured alpha
and its explicit testing honesty is commendable, but do not rely on it for live books yet.
**Sources:** [repo](https://github.com/cavishal04/tallyprime-mcp) README, checked 1 Jan 2027.

## Long tail: smaller, experimental or unverified repositories

Only facts verified from metadata/README/files on 1 January 2027 are listed; unknowns are marked.
All are free to view on GitHub, but stars and feature claims are not quality endorsements.

| Project | Verified description | Stars / language | Licence | Privacy / model notes |
|---|---|---|---|---|
| Ankit-Kumar77/tally-mcp-server | MCP server with discovery, masters, reports, PGlite query cache, create/update masters/vouchers, delete-master; `BLOCK_WRITE=1`; stdio + HTTP | 0 / JS | MIT | Local; direct writes unless blocked; no approval UI; model focus not stated |
| Riturajdeveloper/Tally-MCP-Server | v0.5.0 local Node 20 MCP for Windows; 54 tools, reports/charts/CSV, preview-first writes needing `confirm: true`, `BLOCK_WRITE=1` | 0 / TS | None detected | Local; no approval UI, model focus not stated; preview relies on model passing confirm |
| svk-vijaykumar/tally-mcp | Windows installer + uv; read-only by default, write-company allow-list, one in-place write tool via TDL bridge queue; audit JSONL; tested TallyPrime 7.2 | 0 / Python | None detected | Local; adds TDL to Tally; installer automates setup; strong write allow-list idea |
| rkparupudi/tallyprime-mcp | Read-only 5 tools (companies, ledgers, vouchers, outstanding ageing, trial balance); mock-tested, not yet verified on real Tally | 0 / Python | MIT | Local; read-only; no writes/approval; model focus Claude-like, not stated |
| nikunjbhartia/tallyprime-mcp | 22-tool Python agentic server; three-tier guardrails, read-only default, confirmation tokens via `confirm_action`, PDF payslip saving | 0 / Python | MIT | Local; token workflow depends on model obeying prompt; no live results in README; mentions OpenClaw WhatsApp |
| svharivinod/tallyprime-mcp | 17 tools: company, ledgers, vouchers, reports; writes ledgers and sales/purchase/payment/receipt/journal; local stdio and cloud mode via Cloudflare Tunnel for Claude.ai | 0 / Python | None detected (README says MIT) | **Privacy risk:** cloud mode exposes local Tally via Cloudflare Tunnel to a cloud-hosted server; no approval/read-only |
| goalkeeperindian/TallyPrime-MCP | Tiny proof-of-concept with one tool `get_companies`; hard-codes an ngrok URL (`scalded-linoleum-reflex.ngrok-free.dev`) | 0 / JS | None detected | **Privacy/security risk:** sends Tally XML requests to a third-party ngrok tunnel; not for real books |
| PRATHAM1ST/tally-mcp | Read-only 6-tool server with discovery/query/aggregate/report; stdio or authenticated local HTTP (port 9174); Windows scheduled task; mock-tested | 0 / JS | None detected | Local, no writes; docs mention Codex and **LM Studio** for local models — rare explicit local-model setup |
| abhi152003/tally-mcp | 12 tools for reads, stock GST/HSN, bank entries, voucher template, invoice extraction, and `post_voucher` raw XML envelope | 0 / TS | None detected | Local; raw XML posting without preview/approval is risky; no read-only mode described |
| JINA-CODE-SYSTEMS/tally-mcp-server ("Claudally") | AGPL-3.0 Tally MCP with Windows installer, remote server guides (Windows/Linux), Cloudflare Tunnel provisioning, security assessment, changelog; tool list in linked docs | 0 / TS | AGPL-3.0-or-later | Local or remote/cloud tunnel deployment; privacy depends on operator; commercial-looking, active 31 Dec 2026 |
| doshisahil/TallyMCP | .NET 8 C# server with 4 tools: `ImportVoucher`, `FetchCompanyList`, `FetchLedgerList`, `ExtractTextFromPdf`; prompt for bank statement extraction; self-contained binaries | 0 / C# | MIT | Local; imports vouchers from JSON, no approval flow; PDF processing; no cloud described |
| santoshhr76-del/TallyMCPServer | 17 tools (company, ledgers, vouchers, reports) designed for cloud MCP deployment: HTTP/SSE, Docker, Railway/Render/AWS guides, expose Tally port via tunnel | 0 / Python | None detected | **Privacy risk:** explicitly places cloud server in front of Tally via tunnel; books pass through cloud hosting |
| SobanAhmad-28/Tally-Mcp | "Tally Agent" 70-tool README closely resembling yousufkidiya17/tally-mcp (differs slightly); Python; last push 25 Nov 2026 | 0 / Python | None detected (README badge MIT) | Provenance unclear; treat as unverified copy/variant; same port 9999/70-tool claims |
| anup-debug/tallymcp | 5 tools (companies, ledgers, trial balance, list vouchers, create voucher); preview by default; posts only with `dry_run=false` and `TALLY_ALLOW_WRITES=1`; fake Tally tests only | 0 / Python | None detected | Local; writes double-gated by env + flag, but model can call with both; not live verified |
| kameshhunt-cloud/Tally-MCP | Empty repository (no files, size 0) | 0 / none | None | Nothing to run; unknown intent |
| kameshhunt-cloud/Tally-MCP---Read-and-Write ("ArthaAI") | Portfolio/demo Electron/HTML app and mock MCP server with 32 tool definitions; Gemma 4 via Gemini API; file import/PDF vision; **mock data, not real Tally XML** | 1 / HTML | None detected (README says MIT) | **Privacy:** uses Google Gemini API and an API key; no live Tally integration despite name |
| sagarsaurya01/shivaah-tally-mcp | One-line README: download installer from latest release; HTML repo | 0 / HTML | None detected | Contents/licence unknown; verify before use |
| Priyanshu-git78/Tally-MCP-and-Postgress-Connection | Python scripts and notebook syncing Tally API data to PostgreSQL/Supabase then exposing MCP for Claude/OpenAI; README is a repeated heading stub | 1 / Python | None detected | **Privacy risk:** copies books into Supabase/Postgres cloud; unverified, no docs |
| S1D3KICK181/tally-chrome-mcp | Monorepo with TallyPrime MCP (many tools: reports, vouchers, GST batches, distributed vouchers, undo, raw TDL read-only, protections for a voucher #134 and deleting/altering by Master ID); also says Chrome/CDP MCP in metadata | 0 / TS | None detected | Mock-tested business systems, not live books; raw XML imports refused; protections oddly specific to author's data; no approval UI; privacy local but check scope |
| naman485/ocr-tally-mcp | WhatsApp Aadhaar OCR → Tally ledger/voucher + cheque PDF pipeline; Meta WhatsApp Cloud API, AZAPI/Tesseract OCR, SQLite audit log, masked Aadhaar | 0 / Python | None detected | **Privacy/PII risk:** Aadhaar images/photos via WhatsApp/Meta cloud and AZAPI cloud OCR; public webhook; automatic voucher creation without human approval |
| Sh-lab7777/arthaai | Electron desktop app + Node MCP server, 32 tools, DuckDB in-memory analytics, read/write vouchers/masters; README badge says MIT | 0 / HTML | None detected (badge MIT) | Uses an LLM API key (Claude/OpenAI/Gemma), so cloud model; source/config setup; no approval workflow described |
| Wadhawnaiya/tally-mcp-ai-dhurandhar | 24-tool Claude Desktop `.mcpb` + Tally Auto Entry skill (document intake → preview → post), 1 CA-branded product; reports, ledgers, stock, SQL, ledger/voucher writes, remote HTTP mode with `PASSWORD` default "password", `BLOCK_WRITE=1` | 1 / Python | MIT | Local normally, no telemetry stated; **remote mode risk** (weak default password, internet exposure), direct writes no approval gate; PDFs/OCR via Claude skill; model focus Claude |

## Overall lessons for Open Tally MCP

- **Local privacy is a real differentiator.** Several projects copy books into Supabase, put a
  cloud server in front of Tally via tunnels, upload Excel to Google Drive, or send OCR images to
  cloud APIs. Open Tally MCP's local-only path (and local-model support) avoids those risks; when
  users connect a cloud AI app, that provider still sees the data.
- **Write safety is rare.** Most community servers allow direct writes by default with no human
  approval; the best have preview/confirm tokens, name-existence guards, read-back diffs, backups
  or company allow-lists. Open Tally MCP's draft/approval/PIN workflow is unusually complete, but
  the "names must come from Tally" rule, post-write diff read-back, automatic backups, and
  hash-chained/redacted audit logs are good ideas to borrow.
- **Small tool sets win for local models.** Most servers expose 20–200+ tools and raw SQL/TDL/XML.
  A few explicitly support local models (PRATHAM1ST mentions LM Studio); Open Tally MCP's 12
  tools and server-side totals remain a deliberate advantage.
- **Licence and verification gaps are common.** Many repos have no `LICENSE` file despite README
  claims, and many are mock-tested only. Docs should remain explicit about what has been tried on
  real TallyPrime, as Open Tally MCP does.
