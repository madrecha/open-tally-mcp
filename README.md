# Open Tally MCP

Open Tally MCP lets AI apps read TallyPrime, and prepare entries for you to check before they go
into Tally.

Brought to you with ❤️ by the team behind [Jamku PMS](https://madrecha.com/jamku) and
[Jamku Portal](https://portal.jamku.app/).

**This is a beta. Download the installer from the [releases page](https://github.com/madrecha/open-tally-mcp/releases).**
It is not signed, so Windows shows a warning. It has been tried with TallyPrime, licensed and in
Education mode, and one AI app (OpenCode). GST invoices and stock items have been tried in Education
mode only. Use it with a copy of your company, not your live books.

## For accountants

The [user guide](docs/user-guide.md) explains how it works, step by step, and what has not been tried
yet.

### What it does

- Runs on the Windows computer where TallyPrime is, with a web page for setup, approvals and the log.
- Lets you ask an AI app for reports, ledger statements, outstanding amounts and entries.
- Lets the AI app prepare journal, payment, receipt and contra entries, GST sales, purchases, credit
  notes and debit notes, ledgers and stock items, including changes and deletions, which are checked
  before anything happens.
- Keeps a log of what was added, changed or deleted.
- Keeps short notes about how each company does its books, such as "Petrol goes to Vehicle Expenses".
  A note suggested by an AI is not used until you accept it.

GST amounts are given by you or the AI app and checked against the rates in Tally. Reverse charge,
exports, SEZ, e-invoices, e-way bills, batches and multiple godowns are not handled.

### The three modes

| Mode                                     | What happens when the AI wants to create, change or delete something                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Read Only                                | It is refused.                                                                                    |
| Write after Approval (the usual setting) | It is saved as a draft. Nothing goes into Tally until you approve it.                             |
| Direct Write                             | It is posted at once, after the same checks. A new entry that looks like a duplicate still waits. |

### AI apps

There is a Connect button for Claude Desktop, Claude Code, OpenCode and Pi, and copy-paste steps for
some others. Only OpenCode has been tried.

### Privacy

- The program accepts connections from your own computer only.
- No usage tracking. The program itself contacts only Tally and GitHub (for updates).
- An option hides PAN, GSTIN, bank, phone, email and address details from the AI. It is off unless
  you turn it on.

Your AI app is a separate program. If it uses a model on the internet, whatever it reads from Tally
is sent to that provider. Check their terms before using it with client data.

There are limits to what the program can protect against. See [SECURITY.md](SECURITY.md).

### Where things stand

This is a beta, and there is no date for a final version. Changes are listed in [CHANGELOG.md](CHANGELOG.md).

## Help

[SUPPORT.md](SUPPORT.md) says where to ask. Never post real company data there.

## Not affiliated with Tally

This project is not affiliated with Tally Solutions and is not endorsed by them. "Tally" and
"TallyPrime" belong to their owner.

## For developers

The stack is Bun, TypeScript, Hono, SQLite with Drizzle, and Vue with Quasar. The full plan is in [docs/DESIGN.md](docs/DESIGN.md) and current progress in
[docs/PROGRESS.md](docs/PROGRESS.md).

You need [Bun](https://bun.com) 1.5.

```sh
bun install
bun run dev        # server and web page
bun fmt
bun lint
bun check
bun test
bun run build:exe  # on Windows only
```

- [CONTRIBUTING.md](CONTRIBUTING.md): how to suggest a change (please open an issue, not a pull request) and
  how to set up the code.
- [AGENTS.md](AGENTS.md): code rules, for people and AI agents.
- [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md): how we treat each other.
- [SECURITY.md](SECURITY.md): how to report a security problem.

## Credits

[tally-mcp-server](https://github.com/dhananjay1405/tally-mcp-server) by Dhananjay Gokhale (MIT) was
studied for the design. Any code or templates reused will keep its copyright notice.

## Licence

Copyright (C) Madrecha Solutions Private Limited.

Licensed under the [GNU Affero General Public License, version 3](LICENSE).
