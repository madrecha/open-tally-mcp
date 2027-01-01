# Open Tally MCP: design

Status: **approved** (1 January 2027)

Open Tally MCP lets AI apps read TallyPrime and prepare or post entries. It runs in the background on
Windows, with a web page for setup, approvals and logs.

Not affiliated with or endorsed by Tally Solutions.

## 1. Goals

1. An accountant with no technical knowledge can install it and connect an AI app without help.
2. Small and local models give correct answers.
3. Nothing changes in Tally without being checked and logged.
4. Updates are small, signed and automatic.

Not in v1: web/mobile AI apps, internet access, multi-user logins, macOS/Linux, Tally.ERP 9.

## 2. Decisions

| Topic | Decision |
|---|---|
| Audience | Accountants and CAs, not tech savvy |
| Licence | AGPL-3.0, Madrecha Solutions Private Limited |
| Contributions | Detailed issues preferred over pull requests; the Jamku Development Team makes the changes. Code accepted under AGPL-3.0 only |
| Stack | Bun, TypeScript, Hono, Drizzle + SQLite, Vue + Quasar (same as Pulse) |
| Database | SQLite through `bun:sqlite`; tables and migrations with Drizzle 1.0 release candidate (`1.0.0-rc.6`), direct SQL where speed matters |
| Code quality | `bun fmt`, `bun lint`, `bun check`, `bun test`; ESLint Vue plugin and vue-tsc for `.vue` files only |
| Build | Bun AOT (built on Windows); the normal Bun build is kept working as a fallback and both are tested |
| Packaging | One EXE, per-user install, no admin rights, starts at login |
| Updates | Velopack deltas on GitHub Releases |
| Signing | Existing GlobalSign EV certificate on a USB token |
| MCP | v2 SDK only; the older handshake is still accepted so current apps connect |
| Tally | TallyPrime on the same PC; another address is an advanced setting |
| Interface to Tally | XML over HTTP (port 9000 by default). No ODBC |

## 3. How it fits together

```
AI app --stdio--> open-tally-mcp.exe mcp --+
                                          +--> background process --XML--> TallyPrime
Browser (setup, approvals, logs) ---------+          |
                                                  SQLite
```

One EXE has these roles: the background process, and a thin `mcp` bridge for apps that start a command.
AI apps connect through the bridge: the access token is new at each start, so an address and token saved in an app's
settings would stop working, and the bridge reads the current token itself.
Only the background process talks to Tally. It sends requests one at a time, so Tally is not overloaded.

On Windows the installed app also shows an icon near the clock (asked for by the owner), drawn by a third role,
`tray`, in a process of its own: a fault there cannot stop a post, and the app works fully without it.

A fourth role, `confirm-windows`, runs only when a forgotten approval PIN is to be reset. It asks Yes or No, then has
Windows confirm the user, prints the answer and ends. The background process starts it and reads its output.

## 4. Modes

| Mode | Create / edit / delete |
|---|---|
| Read Only | Refused, and write tools are not listed |
| Write after Approval (default) | Saved as a draft until approved in the web page |
| Direct Write | Posted at once after the same checks |

- One global mode by default. Power users can switch on per-company modes.
- Deletes follow the mode.
- Any entry can be edited, not only those made by this app. A setting can restrict this to its own entries.
- Switching to Direct Write shows a clear warning.

## 5. Life of a change

1. The AI calls a write tool with plain values.
2. We check it: company open, ledgers exist, debits equal credits, date in range, GST valid, not a duplicate.
3. Problems go back with the fix, for example "No ledger 'HDFC'. Did you mean 'HDFC Bank A/c'?".
4. A draft is stored. In approval mode the AI gets a draft number and link.
5. The user approves, edits or rejects it. Edits and deletes show before and after.
6. Before posting we check again. If the entry changed in Tally since the draft, we stop and say so.
7. We post, read the entry back, and record the result.

If Tally stops answering during a post, we look for the entry before any retry, so it is never posted twice.

**Log:** every add, edit and delete is logged in every mode, with before/after copies, the AI app and the
approver. Entries are cleaned up after 180 days by default (30, 90, 180 or never) and can be deleted by hand.

## 6. Tools: few, and hard to misuse

Twelve tools, against 24 in the project we studied:

| Tool | Purpose |
|---|---|
| `tally_status` | Connection, open companies, mode, and the accepted notes for each open company |
| `find_master` | Fuzzy search for ledgers, groups, stock items, voucher types |
| `get_report` | Trial balance, P&L, balance sheet, stock summary |
| `get_ledger_statement` | Transactions of one ledger |
| `get_outstanding` | Receivables and payables with ageing |
| `search_vouchers` | Find entries by date, party, amount, text |
| `get_voucher` | One entry in full |
| `save_voucher` | Create or edit a voucher |
| `save_master` | Create or edit a ledger or stock item |
| `delete_entry` | Delete a voucher or master |
| `get_draft` | Is a draft approved, rejected or posted? |
| `suggest_company_note` | Suggest a note about how a company keeps its books |

Rules:
- One question should normally need one call. No SQL and no temporary table names.
- `debit` and `credit` are always named. No negative-number convention.
- Periods accept "this FY" or "last quarter" as well as dates. Totals are calculated by us, not the model.
- Long results are shortened with totals and a clear way to get more.

## 7. Skills

One set of guidance files in the repository, delivered three ways:
- installed as a skill by the Connect button, where the app supports skills;
- read from the MCP server as skills (SEP-2640), where the app supports that;
- sent as MCP server instructions and prompts everywhere else.

Topics: finding ledgers, choosing a voucher type, GST entries, reading reports, handling drafts.

### Company notes

Short instructions about one company, for example "Petrol goes to Vehicle Expenses". They are stored in SQLite and
given to the AI, so every chat starts with them.

- The user adds, edits and deletes notes on the Companies page. These apply at once.
- A note from an AI is only a suggestion until the user accepts it, in every mode. Otherwise text hidden in a Tally
  entry could plant an instruction that affects every later chat.
- Accepted notes guide the AI. They never change the mode, skip a check or approve a draft.
- Notes are kept short and few, so they do not crowd out smaller models. They say which AI app suggested them.

### Database

- Migrations are generated by `drizzle-kit`, kept in the repository and never edited after release.
- They are built into the EXE and run at start, before anything else uses the database. The file is backed up first.
- If a migration fails, or the file comes from a newer version, the app stops and explains. It never starts with an
  empty database instead.
- Direct SQL always uses bound parameters.

## 8. Accuracy testing

- A simulated Tally with recorded responses, so tests run in CI without Tally.
- A fixed set of accountant questions and entries with known answers, run on small cloud, local and open models.
- Results are published in the repository. Tool or skill changes that reduce accuracy are not released.

## 9. Setup

1. Run the installer. The web page opens.
2. It finds Tally, or shows pictures of the exact setting to change.
3. It lists installed AI apps, each with a **Connect** button. The settings file is backed up first, and
   Disconnect restores our part only. Other apps get copy-paste steps.
4. **Test it** confirms the whole chain.

First apps: Claude Desktop, Claude Code, OpenCode, Pi (through its MCP adapter extension). Others follow.

Pages: Home, Approvals, Companies, Log, Connect, Settings, What can I ask? (ready requests to copy).

## 10. Security and privacy

- Listens on this PC only (`127.0.0.1`), and checks Host and Origin so websites cannot reach it.
- The web page and MCP use separate credentials. No MCP tool can approve a draft.
- Limit: an AI app that can run any command as the same Windows user could still misuse the web page or call
  Tally directly. An optional approval PIN reduces the first risk. The documentation will say this plainly.
- A forgotten PIN can be reset (decided by the owner): a Yes or No box on the PC, then Windows Hello or the Windows
  password, through `confirm-windows`. Only the PIN is removed, Direct Write goes back to Write after Approval, and the
  web page says that it happened.
- Text from Tally, such as narrations, is treated as data, never as instructions.
- An option hides PAN, GSTIN, bank, phone and address details from the AI (off by default, explained at setup).
- No telemetry. The app contacts only Tally and GitHub (for updates).

## 11. Release process

The USB token cannot be used from GitHub's servers, so:

1. GitHub Actions tests and builds an unsigned release.
2. On the signing PC, one command downloads that build, signs it, creates the installer and patch, checks
   the signatures, and uploads a draft GitHub release.
3. A person publishes it.

Patches are created after signing, because signing changes the EXE.

## 12. Stages

| Release | Contents |
|---|---|
| Beta 1 | Reports, vouchers (journal, payment, receipt, contra), ledgers, edit/delete, modes, approvals, log, company notes, Connect, skills, updates |
| Beta 2 | GST sales and purchase, stock items and inventory lines, skills over MCP (SEP-2640) |
| v1.0 | Accuracy targets met, documentation complete |

## 13. Evidence and open risks

Checked on 1 January 2027:
- Bun 1.5.0 EXE with Velopack 1.3.39, SQLite and a web server runs on Windows.
- Two test EXEs with the same Bun version: about 65 MB compressed, with a 74 KB patch (zstd, unsigned).
- TallyPrime in Education mode answered a read-only company request.

- XML against ODBC, 1,142 ledgers with three fields: about 60 ms against 140 ms once warm. ODBC was dropped: it
  was slower here, Bun has no built-in support for it, and it is one more thing for users to enable.
- AOT against the normal build of a sample app on Windows: ready in about 36 ms against 85 ms, 85 MB memory
  against 134 MB, 46 MB compressed against 77 MB, with a 41 KB patch for a small change (zstd, unsigned).
- Drizzle `1.0.0-rc.6` (20 November 2026) can take migrations from memory for `bun:sqlite`, which suits a single EXE.
  Seen in its code; still to be tested in the normal and AOT builds.
- Zod's compile feature, measured on our own checks in an AOT EXE: 1.6 to 2.7 times faster for drafts and vouchers,
  which is 1 to 3 microseconds each, against about 60 milliseconds for a Tally request. Not used: it generates code
  while running. Reconsider only if a measurement shows validation is slow.
- Tally listens on all network addresses, so other computers on the network may reach it. Setup should warn about this.

Still to prove, in this order:
1. Create, edit and delete a voucher, then read it back, in a dummy company.
2. A full signed Velopack update from GitHub, including while an AI app has the `mcp` bridge open.
3. Which target apps support the v2 protocol, skills and local HTTP.
4. Education mode limits voucher dates, so final write tests need a licensed TallyPrime.

## 14. Credits

[tally-mcp-server](https://github.com/dhananjay1405/tally-mcp-server) by Dhananjay Gokhale (MIT) was studied
for this design. Any code or templates reused will keep its copyright notice.
