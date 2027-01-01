# TallyGuard MCP

Links: [repo](https://github.com/vedakoshiya/tallyguard-mcp) · checked 1 January 2027

## Overview

TallyGuard MCP is a Python (3.11+) MIT-licensed governance prototype for connecting AI assistants to
TallyPrime / Tally ERP 9. Its design is strong on paper: paiśa-exact decimal reads, draft-only
writes, out-of-band human approval, prompt-injection wrapping of Tally text, an append-only
hash-chained audit log, OAuth/PKCE-style scopes and an outbound-only Windows bridge to avoid
inbound ports. However, the repository is an early prototype: many components are implemented and
unit-tested against a simulated Tally, but the runnable MCP server entry point and cloud relay are
missing, and several README-listed read tools are not present in the code.

## At a glance

| Item | Detail |
|---|---|
| Type | Free open-source community prototype (MIT) |
| Licence / price | MIT (`LICENSE`), free |
| Hosting / architecture | Design has an MCP server, local Windows bridge agent and a cloud relay/approval service backed by PostgreSQL. In the code, server handlers call Tally directly over HTTP; the relay module is empty and the bridge only sends heartbeats to a placeholder `relay.tallyguard.local`. Intended deployment would route through a TallyGuard cloud relay. |
| AI clients | Claude Desktop (README stdio config), other MCP clients intended; stdio or Streamable HTTP planned |
| Tools | README lists 11 read tools and 6 draft-only write tools. Source contains 6 read handlers and 6 draft handlers; `search_vouchers`, `get_gst_summary`, trial balance, P&L and balance sheet handlers were not found. No MCP tool registration/entry point found. |
| Writes | Draft-only by design. Four draft tools (receipt, sales, payment, journal) plus status/cancel; posting is intended to happen only from the separate approval API/service, which calls a voucher poster. |
| Privacy | Intended cloud relay and approval portal route book data through vendor cloud; not implemented. Current code runs locally and talks to Tally directly; README says outbound-only TLS from bridge, but no relay client/WebSocket in repo. |
| Best for | Reading as a design reference for safe write governance; not yet a usable product for accountants. |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ⚠️ | Implemented handlers for company info, ledgers, party ledger, receivables/payables ageing, stock summary (6). README lists 11 read tools; search vouchers, GST summary, trial balance, P&L and balance sheet are absent from `read_tools.py`. Tested against simulated fixtures, not a real Tally. |
| Voucher write | ⚠️ | Drafts for receipt, sales, payment and journal vouchers are implemented. Final posting exists only through the approval service + `VoucherPoster`; no runnable MCP server wiring. |
| Master write | ❌ | No master write tools described or implemented. |
| Delete/edit | ❌ | No delete/alter tools; cancel draft only. |
| Approval before posting | ⚠️ | Draft lifecycle, payload-hash verification, human-only `approve:vouchers` scope, ApprovalService and FastAPI approval router/HTML page exist with tests. No running app/main, no authentication endpoints; tests use simulated tokens/bridge. |
| Batch/approval workflow | ❌ | No batch creation tools or batch approval queue; draft limits exist via rate limiter/daily quota. |
| GST support | ❌ | README lists a GST summary tool, but no handler found; no GST sales/purchase computation, returns or reconciliation. |
| TDS | ❌ | Not mentioned. |
| Inventory/stock | ⚠️ | Read-only stock summary implemented; no stock masters or inventory vouchers. |
| Bank reconciliation/statement import | ❌ | Not implemented. |
| Document/OCR capture | ❌ | Not implemented. |
| Audit/compliance checks | ❌ | No accounting compliance checks. |
| Exports | ❌ | No report exports. |
| Offline/local cache | ❌ | No offline cache; exact decimal math only. |
| Multi-company | ⚠️ | Company name is a constructor/config value; no multi-company switching tools. |
| Multi-user/roles | ⚠️ | Scopes for `read:reports`, `read:ledgers`, `read:vouchers`, `draft:vouchers`, `admin:users`, human-only `approve:vouchers`, tenant isolation and ledger allow-lists are implemented as token helpers/validators. No user login/authorization server is implemented. |
| Remote/phone/cloud access | ⚠️ | Intended via cloud relay and approval portal; missing from repository. Local HTTP approval router factory exists. |
| Skills/prompts | ❌ | Prompts/resources package folders are empty. |
| Local-model support | ❌ | Not mentioned; design targets Claude Desktop/autonomous agents. |
| Privacy/no vendor cloud | ❌ as designed; ⚠️ current | No working cloud service exists, so current local code keeps data local. The architecture explicitly includes a cloud relay and cloud approval portal, which would place book data in vendor infrastructure and create breach/retention/offline risks if built. |
| Easy install for non-technical user | ❌ | Python venv + `pip install -e .[dev]`; declared CLI entry points `server.main:run` and `bridge.main:run` target missing files; README quickstart module is absent. |

## Implemented vs specified (verified 1 January 2027)

**Implemented and covered by unit tests (against simulated Tally/fixtures):**

- Decimal-only money parsing and rounding (`bridge/tally_adapter/decimal_math.py`), with tests
  asserting exact paisa reconciliation.
- Template allow-list for Tally reads; raw XML rejected at the adapter (`bridge/templates/allowlist.py`).
- Defused XML parsing with untrusted-text wrapping wired into narration, name, remark and address
  fields (`bridge/tally_adapter/xml_parser.py`, `server/sanitize/untrusted_text.py`).
- Six read handlers, draft handlers with payload hashing, anomaly rules (threshold, new party,
  backdating, duplicates), draft lifecycle, rate limiter, ledger allow-list, HMAC-SHA256 hash-chain
  audit logger, token helpers with PKCE verification, role scopes, approval service + FastAPI router
  and an HTML approval page.
- Voucher poster producing Tally import XML with XML escaping and recipient/beneficiary fields.
- 76 tests claimed passing in the project plan; red-team injection and 100-task eval files exist.

**Missing or incomplete:**

- No `server/main.py`, `bridge/main.py`, `server/relay/*` implementation, `bridge/relay_client.py`
  or WebSocket relay client. `server/relay/__init__.py` is empty; `bridge/service.py` only emits
  heartbeats/reconnect state and expects a `relay.tallyguard.local` placeholder URL.
- No MCP server bootstrap registering the handlers as MCP tools, prompts or resources.
- No OAuth authorization server/endpoints; token creation is only a helper function.
- No Postgres wiring/API app; migration file exists but no DB session code.
- Several README tools absent from code (see table), and no live Tally or live agent test results.
- README says Claude Desktop command runs `python -m server.main`; that module does not exist.

## Strengths

- Excellent security thinking: zero direct writes from AI, payload-hash binding between draft and
  approval, human-only approve scope, second-approver rule for high-risk drafts, ledger allow-lists
  and anomaly flags.
- Prompt-injection defence is concrete: control-character stripping, instruction-pattern detection,
  length caps and structured `untrusted_text` output, wired into parsed Tally text.
- Exact decimal arithmetic and reconciliation tests show care with money.
- Hash-chained HMAC audit trail with tamper verification.
- Honest design for Windows bridge/service and runbooks (on paper).

## Limitations and risks

- **Not runnable as advertised.** Missing entry points and relay make the quickstart unusable;
  treat the README as a specification/roadmap, not a product description.
- **Cloud/relay privacy risk in the design.** If completed as specified, a vendor-hosted relay,
  PostgreSQL and approval portal would carry Tally data and draft payloads off the PC. That brings
  breach, retention/deletion, availability and data-residency questions that do not exist in a
  local-only app. Current code avoids this only because the cloud pieces are absent.
- **Default company name in source** is a sample company (`Surat Textile Traders Pvt Ltd`); not a
  real customer, but shows fixture-oriented defaults.
- **No live verification.** Everything is tested against mocks/fixtures; Tally XML shapes may not
  match production. The README's "100% agent accuracy" comes from a fixture benchmark, not general
  real-world accuracy.
- **Approval UI/web server unwired**, so out-of-band approval cannot actually be operated without
  additional code.

### Privacy and cloud

The intended architecture puts a cloud relay, PostgreSQL database and web approval portal between
Tally and the AI: even though the bridge connects outbound (no inbound ports), book data and draft
payloads would pass through and be stored in vendor cloud infrastructure. That creates breach,
retention/deletion, downtime and data-residency risks absent from a local-only design. Today the
relay is empty and the code talks to Tally directly, so current use stays local — but the README
presents the cloud design as complete. No telemetry is described. With a cloud AI client, queries
and answers still go to that provider; no local-model guide exists.

## Model focus and small/local-model fit

Designed for Claude Desktop and autonomous agents, with an explicit governance layer around the
model. Tool count is small (in the intended surface), and read results are structured, but the
design is cloud-agent oriented and includes scopes/OAuth/tenant machinery rather than small-model
ergonomics. No local-model support is mentioned. Open Tally MCP achieves a similar goal (human
approval plus auditability) with a running local web workflow and a transparent local-only path.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** it is an actual working local product with a web approval
  page, PIN, per-company modes, draft edit/reject, re-check before posting, read-back, 12 tools and
  local-only architecture; no cloud relay or cloud database is planned. Open Tally MCP wraps
  untrusted Tally text through approvals/notes (company notes require user acceptance) and does not
  depend on a cloud approval portal.
- **Where this tool is ahead / what we can learn:** prompt-injection wrapping of all Tally free
  text as structured untrusted data is a concrete hardening idea; hash-binding payload to approval
  and human-only approval scope with second-approver for high-risk drafts are worth studying;
  anomaly flags (new party, backdating, duplicate, threshold), per-user ledger allow-lists, HMAC
  hash-chained audit logs and tamper verification are stronger audit primitives than a plain log.
  Its exact-paisa decimal tests mirror good practice. Open Tally MCP should note these as design
  inputs, not cloud deployment models.

## Sources

- Repository README and docs (`docs/SPECIFICATION.md`, `docs/DEVELOPMENT_PLAN.md`,
  `docs/IMPLEMENTATION.md`): <https://github.com/vedakoshiya/tallyguard-mcp> (checked 1 Jan 2027)
- Repository tree and source inspection of a shallow clone on 1 Jan 2027: `server/`, `bridge/`,
  `pyproject.toml`, `tests/` (no `server/main.py`, `bridge/main.py` or relay implementation)
- LICENSE (MIT); GitHub metadata (Python, 1 star, last push 22 Nov 2026)
