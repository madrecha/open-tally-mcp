# Progress and handover

Updated 1 January 2027. Decisions and measurements are in `DESIGN.md`; working rules are in `../AGENTS.md`.
This file only tracks where the work stands.

## Handover: read this first

State at the last update of this file; `git log` shows what came after.

**Done and on GitHub** (Beta 1 was built from `d2affde`)
- All work of the first night, the Connect and updates screens, the installer, the logo and the icon near the clock.
- First try-out of everything together on 1 January 2027: the installed EXE, OpenCode with DeepSeek Flash 4.1 and the
  real Tally, in the test company. Every figure checked matched. Faults found were fixed. See `connect-notes.md`.
- Security review, report only, then fixes: the program on the port must show that it is ours before anything is sent
  to it; new token and no old sign-ins at each start; invisible characters removed; mode checked again just before a
  write; hidden details cannot be found by searching; longer PIN locks. Trial on Windows passed, see `releasing.md`.
- Rejected entries are in the Log. The server marks entries Tally saved differently.
- User guide: `user-guide.md`. GitHub build steps moved off Node 20.

**Decided by the owner**
- Beta 1 (`0.1.0`) goes out fast: unsigned, by hand, to a few testers. Do only what it needs; the rest waits.
- The approval PIN does not protect company notes. A forgotten PIN is reset with Windows sign-in.
- Rejected entries appear in the Log, marked Rejected.

**Beta 1 (`0.1.0`): passed the owner's checks.** On 1 January 2027 the owner reported that all the hand checks passed,
and that it also works on another PC with a licensed TallyPrime.

**Next: `0.2.0`, before Beta 2.** It holds fixes the owner will list. Beta 2 work waits until then.
- Done: ledger contact details (the seven fields of Tally's Contact Details), checked with our client on the real Tally
  in Education mode. Not yet tried from an AI app or by hand in the web page.
- Done: links to Jamku PMS and Jamku Portal on the web page and README.
- Done: Windows notification when Tally disconnects (issue #2). The owner chose a check every 30 seconds. The owner saw the popup from a trial script. Clicking it, and the
  installed app noticing a closed Tally, have not been tried.
- Done: issues #6, #7, #9, #12, #13, #14 and #15. Checked by tests and, for #6 and #7, in a headless browser on the
  mock server. Not tried on the real Tally, from an AI app, or in the installed app. Worth trying there: a balance
  for a period starting mid-month, a narration with the suffix, and **Compare** on a real duplicate.
- Open, raised with the owner: emptying address, state, country, pincode or GSTIN in the web page does not remove the
  value from Tally (already so in `0.1.0`). Test how Tally takes an empty value in the dated records before fixing.
- `0.2.0` is not released: `package.json` is still `0.1.0`.

**Beta 2:** GST sales and purchase, stock items, and our skill served through the MCP Skills extension (SEP-2640).

**Later:** signing and a GitHub release, more accuracy tests, other AI apps, Windows 10, Remote Desktop, company
accounts, other screen scalings, sign-in by Windows password for the PIN reset.

**Review and push**
- Test a clean clone: `bun install --frozen-lockfile`, then the four checks and `bun run build:web`, in parallel.
- Scan with `python3 -I .local/scan.py origin/main..main`. Known harmless matches are listed in
  `.local/scan-notes.txt`. No AI credit lines in commits.
- Push only the reviewed commit: `git push origin <commit>:main`. The owner has allowed regular pushes of reviewed work.
- Leftover test entries: bundle `.local/leftover-check.ts` and run it with Windows Bun, giving the company name from
  `.local/test-company.txt`. Ask Tally for one month at a time, never for all years.

**What the owner asked for**
- Ask questions with the question tool, and raise suggestions that may not be a good option.
- The owner restarts Tally when it stops answering; tell them what was sent. Testing on it is fine.
- Commit as work progresses. Rules live in `AGENTS.md`, not `CLAUDE.md`.
- The Renovate pull request on GitHub is untouched; the owner has not decided.

## How the work is run

The main session orchestrates. Sub-agents (Sonnet, medium effort) do the building, each with its own paths.
The orchestrator checks each report against the code and test results before starting the next wave.
Work is committed in small steps as it progresses. Sub-agents never push.

Public repository: `madrecha/open-tally-mcp`, created 1 January 2027. The owner allows pushing reviewed work regularly. Only the
orchestrator pushes, after scanning files and history for private data.

Before every push: scan files, history and commit messages for private data and AI credit lines.

## Done

- Requirements agreed with the owner, and design approved.
- Checked on the owner's Windows PC: Bun EXE with Velopack, SQLite and web server; AOT; XML against ODBC.
- Git repository created, with the design and contributor rules.

## Wave 1

Scaffold: reviewed on 1 January 2027. All four checks pass (49 tests). Two additions to the shared types were
made after review: a draft `revision`, so an approval applies only to what the user saw, and the web page login contract.

Public project files (README, security, contributing, conduct, support, changelog, issue forms): reviewed.

Tally client: reviewed. All checks pass (93 tests). Its author reports 70 checks passing on the real Tally in
Education mode, and no test ledgers remain. Findings are in `tally-notes.md`. To fix:
- A search over all years froze Tally for minutes. Read month by month, with a limit, and never send one huge request.
- Refuse to alter an entry holding any list we do not know, not only the ones we know are unsupported.
- After a write, compare bank, bill, narration and reference details too.
- Ledger address and GST details carry dates. Change the entry in force, and keep the registration type.
- If removing a stray duplicate fails, say so.
- Stock summary is missing.
- Drafts must store Tally's `alterId` and the entry date.

| Agent | Paths | Scope |
|---|---|---|
| Scaffold and shared types | root config, `packages/shared`, `apps/*`, `skills/README.md`, `scripts`, `.github` | Workspace, licence, schemas, minimal server and web app, normal and AOT EXE build, CI file |
| Tally client | `packages/tally`, `docs/tally-notes.md` | XML transport, reads, writes proven on the real Tally, fake Tally for tests. Only this agent may use the real Tally |

Review: run `bun fmt --check`, `bun lint`, `bun check`, `bun test`; read `docs/tally-notes.md`; confirm no
`OTM-TEST` entries remain in Tally; confirm no real party names or figures were committed.

## Wave 2: started 1 January 2027

| Agent | Paths | Scope |
|---|---|---|
| Tally client, second round | `packages/tally`, `docs/tally-notes.md` | Cause of the freeze, then the fixes above. Only this agent may use the real Tally |
| Server core | `apps/server` except `src/mcp`, `packages/shared`, `scripts/build-exe.ts` | Item 1 below |
| MCP | `apps/server/src/mcp`, `skills` | Item 2 below |
| Web page | `apps/web` | Item 3 below |

Status:
- Freeze: caused by our request. Tally reads the whole requested period whatever the filter says, and carries on after
  the client gives up. Details in `tally-notes.md`. Fixed: long periods are read in short pieces.
- Tally client: second round reviewed. Third round: mailing name, read-back for ledgers, advances shown apart from
  bills, and how many real entries can be edited.
- MCP tools, bridge and skills: reviewed and complete for wave 2. Still to do later: accuracy tests with real small
  models, and a check that closing an AI app does not also close the background program.
- Server core: reviewed and complete, including new-duplicate warnings at approval and backups that expire.
- Not yet tried together: the built EXE, an AI app and the real Tally. Do this when the Tally client work is finished.
- Web page: both rounds reviewed. The polish round (Lucide icons, design, keyboard, day-first dates) is in progress.

## Next

**Wave 2** (after wave 1 is reviewed)
1. Server core: SQLite with Drizzle migrations (tested from an older database, in both EXE builds), company notes, settings, change workflow (draft, approve, re-check, post, read back), log and
   retention, HTTP API, web page login, Host/Origin checks, approval PIN.
2. MCP: v2 server over HTTP, older handshake accepted, `mcp` stdio bridge, the twelve tools, skills.
3. Web page: Home, Approvals, Companies, Log, Settings.

Carry into wave 2:
- The EXE hides its console window. Prove the `mcp` stdio bridge works from the built EXE, normal and AOT.
- AOT places embedded files differently from the normal build. Test both.
- On start, a draft left in `posting` by a crash becomes `unknown`, and Tally is searched before any retry.
- Refuse to edit an entry that has details we cannot represent, so nothing is silently lost.
- CI has never run, and the web pages are placeholders not yet viewed in a browser.

**Web page polish** (requested by the owner; a new sub-agent, after the web page's second round is committed)
- Lucide icons in place of the present ones, bundled locally, only the icons used.
- A better looking and more consistent design: spacing, typography, hierarchy, denser tables, clearer states.
- Work without a mouse, in the manner of TallyPrime, because the users know Tally:
  - keys Tally users know where the browser allows it: `Alt+G` go to, `Ctrl+A` accept, `Esc` back, `Enter` next field
    or open, arrows to move in lists, `Alt+D` delete;
  - the key shown on or beside each button, and a list of all keys on `?` or `F1`;
  - never take over keys the browser needs (`Ctrl+T`, `Ctrl+W`, `F5`, `F12`), nor single letters while typing;
  - approving or deleting by key still shows the entry first and asks once; holding a key down never approves two.
- Screen readers, 200% zoom, dark mode and the strict content security policy keep working.

**Wave 3** (items 1 and 2 started on 1 January 2027, because they do not touch the remaining wave 2 work)
1. Connect buttons: Claude Desktop, Claude Code, OpenCode, Pi; settings backup; copy-paste steps for others.
2. Velopack installer and updates, start at login, release command for the signing PC. Test an update while the
   `mcp` bridge is open.
2. Accuracy tests with small cloud, local and open models.
4. User documentation, then a security review.

## Beta 2 (0.3.0): started 1 January 2027

GST sales, purchases, credit and debit notes, stock items, skills over MCP (#16) and the draft link fix (#11).
- Built and reviewed: shared contract, Tally client, server with MCP and skills, web page.
- Tried on the real Tally through the client: all four kinds and stock items, created, changed and deleted.
- Tried together: the whole app on the real Tally (`apps/server/scripts/real-app.ts`), and the web page with the real
  server and the fake Tally.
- Decided by the owner: a new sale or purchase to a bill-wise party gets a new bill named after its number. Where the
  number is not known before posting, it stays On Account with a warning. Tried on the real Tally: the bill shows in
  outstanding for a sale and a purchase.
- Not tried: licensed Tally, accounts integrated with inventory, changing invoices typed on Tally's screens, a real AI
  app or the built EXE with the new features. Refusals of SEZ, reverse charge, export, batches and godowns were tried
  only with the fake Tally.

## Needed from the owner

- Details of the signing tool and USB token from the colleague who releases Pulse.
- API keys or local models for the accuracy tests, when wave 3 starts.
