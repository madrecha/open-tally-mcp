# tally-compliance-mcp

Links: [repo](https://github.com/Rihu20/tally-compliance-mcp) · checked 1 January 2027

## Overview

A free MIT-licensed, deliberately read-only MCP server that runs pre-filing GST, TDS and
income-tax health checks on TallyPrime books from inside Claude (Claude Desktop, Claude Code or
another MCP client). It exposes 14 tools, three prompts and an Excel health report; each finding
carries severity, voucher details, rule, legal source and suggested fix. It never writes to Tally:
all requests pass through an import-request guard and the code disables write helpers. It is
focused on compliance checking rather than bookkeeping or reporting.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source specialist compliance checker (MIT) |
| Licence / price | MIT (`LICENSE`), © Himanshu Dhyani; free |
| Hosting / architecture | Local Python 3.10+ stdio MCP process next to Tally; reads Tally XML port 9000; no database/cloud service. Engine packages (`tallypy`, `gst-recon`, `gstr1-builder`, etc.) are installed from GitHub until published on PyPI. |
| AI clients | Claude Desktop, Claude Code, "any MCP client"; `.mcpb` extension builder included |
| Tools | 14: `tally_status`, `check_party_gstins`, `check_gst_tax_type`, `check_old_gst_rates`, `check_hsn`, `check_tds_missed`, `check_cash_payments`, `check_msme_43bh`, `check_duplicates`, `check_negative_balances`, `reconcile_2b`, `build_gstr1`, `upcoming_due_dates`, `health_report`; plus prompts `monthly_gst_review`, `tds_review`, `pre_audit_checklist` |
| Writes | None by design. A guard (`is_import_request`) refuses Import/TALLYMESSAGE/IMPORTDATA before sending; tested with captured HTTP bodies and source scan. |
| Privacy | Local-only; no vendor cloud, no telemetry described. Books are read locally; answers/excerpts go to whichever AI app is connected. Findings and Excel stay on the PC in the configured output folder. |
| Best for | CAs and accountants preparing GST/TDS/income-tax filings who want a read-only checklist and evidence pointers, plus Excel and GSTR-1 JSON output. |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ⚠️ | Reads company status, ledgers, vouchers, stock HSN data and books period for checks. Not a general financial-report server (no trial balance/P&L/balance sheet tools listed). |
| Voucher write | ❌ | Read-only by design; guard blocks all import requests. |
| Master write | ❌ | Explicitly disabled. |
| Delete/edit | ❌ | No write tools. |
| Approval before posting | ❌ | Not applicable: never posts; no write workflow. |
| Batch/approval workflow | ❌ | None; prompts chain checks for a period. |
| GST support | ✅ | GSTIN/PAN validity and state mismatch, IGST vs CGST+SGST errors, old 12%/28% rates after 22 Sep 2025, HSN presence/length, GSTR-2B JSON reconciliation, GSTR-1 JSON builder with error report, GST filing due dates. Tax rate/head inferred from ledger names and voucher totals (documented limit). Not posting or filing. |
| TDS | ✅ | Checks missed/short TDS by section (194C/J/I/H/Q/T/A) from mapped expense ledgers and FY-to-date thresholds; unmapped ledgers are listed, never guessed. Not a TDS return/computation statement generator. |
| Inventory/stock | ⚠️ | Reads stock items for HSN checks only; no stock summary or inventory management. |
| Bank reconciliation/statement import | ❌ | None. |
| Document/OCR capture | ❌ | No OCR; accepts an externally obtained GSTR-2B JSON file. |
| Audit/compliance checks | ✅ | Its core: 9 book checks, penalties/threshold checks (cash 40A(3)/269ST, MSME 43B(h)), duplicates, negative balances, 0–100 health score, Excel workbook one sheet per check; findings include legal source and suggested fix. |
| Exports | ✅ | Excel health report workbook (all findings), GSTR-1 JSON + error report, 2B reconciliation summary/Excel via gst-recon. |
| Offline/local cache | ⚠️ | Reads large books one month at a time with per-month caching in the running process; no durable offline copy. |
| Multi-company | ⚠️ | Config selects one company or uses first open company; no multi-company switching UI. |
| Multi-user/roles | ❌ | Single local user; no logins or roles. |
| Remote/phone/cloud access | ❌ | Local stdio only; no remote HTTP or hosted relay. |
| Skills/prompts | ✅ | Three MCP prompts chain tools into monthly GST, TDS and pre-audit reviews; no separate skill files. |
| Local-model support | ⚠️ | Any MCP client is claimed, but docs and examples target Claude Desktop/Code; no Ollama/LM Studio guide. 14 tools and capped replies are moderately manageable, but legal explanations rely on the model. |
| Privacy/no vendor cloud | ✅ | Local-only read-only process; no cloud backend. Note: dependencies installed from GitHub (supply-chain exposure), and a cloud AI app still receives what it reads. |
| Easy install for non-technical user | ❌ | Requires Python 3.10+, `pip install git+https://...`, YAML config with TDS/MSME mappings (recommended) and editing Claude Desktop config or building `.mcpb` with a script. |

## Strengths

- **Strong read-only guarantee**: guard rejects Import/TALLYMESSAGE/IMPORTDATA before the
  network; write helpers disabled; tests capture requests from all 14 tools and scan source for
  write builders. Confirmed in code (`src/tally_compliance_mcp/tally.py`, `server.py` has 14
  `@mcp.tool` registrations and 3 prompts).
- **Practical, accountant-oriented findings**: severity, voucher date/number/party/amount, rule,
  legal source, suggested fix, capped at 40 findings per reply and all listed in Excel.
- **Useful outputs**: Excel health workbook, GSTR-1 JSON, GSTR-2B reconciliation, due-date list.
- **Careful limits**: rate/tax head inferred from ledger names and voucher totals; unmapped TDS
  ledgers are listed not guessed; large books read month by month; Excel/health scoring.
- Works in English and Hinglish, with Hinglish example prompts and docs.

## Limitations and risks

- **Findings are pointers, not legal advice.** Rules/thresholds live in config or engine packages
  and may need professional verification and updates (rates after GST 2.0, thresholds).
- **GST/TDS accuracy depends on configuration.** Ledger→section TDS mapping, MSME parties, GSTIN,
  AATO and turnover must be entered correctly; tax head/rate inferred from ledger names can be
  wrong for unusual charts.
- **Not a full accounting client**: no reports suite, no inventory/stock reports, no bank
  reconciliation, no voucher posting, no filing integration.
- **Supply-chain/maintenance warning:** install pulls several companion packages directly from
  GitHub (as of check); pin/verify if used on client books. Uses MCP Python SDK 1.x (FastMCP);
  Windows antivirus can delay first call (prewarm option).
- **Privacy is good locally**, but any connected cloud AI app receives findings and voucher
  excerpts; Excel workbooks in the output folder are the user's responsibility to store/share.

### Privacy and cloud

The server runs on the PC, reads Tally locally and belongs to no vendor cloud; no telemetry is
described. Excel workbooks, GSTR-1 JSON and reconciliation outputs stay in the configured local
output folder, where retention and deletion are the user's responsibility. It is offline-capable
once packages are installed. Two caveats: companion packages are installed directly from GitHub
(a supply-chain exposure rather than a privacy one), and a cloud AI app receives the findings and
voucher details it asks for. No local-model setup is documented, so end-to-end local operation is
not offered out of the box.

## Model focus and small/local-model fit

Explicitly Claude-first ("inside Claude", Claude Desktop/Code examples), with 14 focused tools,
deterministic checks calculated on the server and capped result sizes — a reasonably
small-model-friendly shape, though explanations and chaining rely on the model and there is no
local-model support guide. Prompts supply workflows. Compared with Open Tally MCP, it is narrower
(compliance only) and read-only, but its few clear tools and bounded findings are a good example
of model-friendly scope for a specialist task.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** it covers day-to-day reading and voucher preparation/posting
  with human approval; helps non-technical accountants install on Windows; works with local models
  end-to-end; has a web UI, drafts and log; and avoids Python/GitHub dependency setup. Compliance
  checks can be added later without making the everyday tool set huge.
- **Where this tool is ahead / what we can learn:** a ready-made compliance lens (GSTIN/tax-type
  errors, old rates, HSN, TDS mapping, cash limits, MSME 43B(h), duplicates, negative balances,
  GSTR-2B reconciliation, GSTR-1 JSON, due dates, Excel health workbook with score and legal
  sources). Its read-only enforcement pattern and capped findings are excellent; compliance checks
  are explicitly not in Open Tally MCP v1 and could become a separate read-only skill or add-on.

## Sources

- Repository README and linked `VERIFY.md`: <https://github.com/Rihu20/tally-compliance-mcp>
  (checked 1 Jan 2027)
- Source inspection of a shallow clone on 1 Jan 2027: `src/tally_compliance_mcp/server.py`
  (14 tools, 3 prompts), `tally.py` (read-only guard), `tests/test_readonly.py`
- LICENSE (MIT); GitHub metadata (Python, last push 30 Nov 2026)
