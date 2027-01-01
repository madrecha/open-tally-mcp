# Open Tally MCP: Privacy Policy

Version 1.0
Last updated and effective: 1 January 2027

Published at <https://github.com/madrecha/open-tally-mcp/blob/main/PRIVACY.md>.

## In short

- Open Tally MCP runs on your own Windows computer beside TallyPrime. It has no user accounts, no
  usage tracking and no telemetry. We do not keep customers' data on Madrecha's servers, and we
  never receive your Tally data.
- Your Tally data, drafts, log, company notes and settings stay on your computer.
- The app does not use any AI internally. You bring your own AI app, and you may use any AI agent
  and any model. Whatever that AI app reads from Tally may be sent to the AI provider you chose,
  under its own terms.
- The app itself contacts only TallyPrime (on your computer by default), the AI app you connect (on
  your computer by default) and GitHub (for updates). We do not sell or share personal data for
  advertising, and there are no advertising or analytics trackers.
- The only personal data we receive is what you choose to send us by email or in a public GitHub
  issue. Privacy requests go to our Grievance Officer, Priya Madrecha, at
  <priya@madrecha.com>. We acknowledge your request and reply within 30 days.
- You can hide PAN, GSTIN, bank, phone, email and address details from AI apps in Settings (off by
  default). The log keeps records for 30, 90 or 180 days, or never (default 180 days), and you can
  delete records by hand.

## About this policy

This Privacy Policy ("Policy") explains how **Madrecha Solutions Private Limited** ("Madrecha",
"we", "us" or "our") handles personal data for **Open Tally MCP**, including its Windows installer,
background program, icon near the clock, local web page, `mcp` bridge and skills ("Open Tally
MCP" or the "app").

This Policy applies only to Open Tally MCP. It does not cover other Madrecha products, such as
Jamku Portal, Jamku PMS, Jamku Pulse or Jamku Customs, which have their own privacy policies.

It is written with the Digital Personal Data Protection Act, 2023 and the Digital Personal Data
Protection Rules, 2025 ("DPDP Act" and "DPDP Rules"), which apply in India. Open Tally MCP is free
software under the GNU Affero General Public License, version 3 (AGPL-3.0); that licence governs
the code.

Open Tally MCP is not affiliated with or endorsed by Tally Solutions. "Tally" and "TallyPrime"
belong to their owner.

## Who we are and how to contact us

Open Tally MCP is owned and operated by **Madrecha Solutions Private Limited**.

**Registered / office address:**
Madrecha Heights, Plot No. A-417, Road No. 28, L3, Ram Nagar, Wagle Estate, Thane West - 400604,
Maharashtra, India

**CIN:** U72300MH2015PTC268005

**Privacy contact and Grievance Officer:** Priya Madrecha
**Email:** <priya@madrecha.com>

We have appointed a Grievance Officer in accordance with the DPDP Act and the DPDP Rules. We will
acknowledge your request and reply within **30 days**, unless the law requires otherwise.

We have not appointed a Data Protection Officer. Privacy questions and complaints go to the
Grievance Officer.

**Product support:** Open Tally MCP support is provided only through GitHub Issues at
<https://github.com/madrecha/open-tally-mcp/issues>. Issues are public; do not post real company
data. We do not promise a response time for support.

**Security problems:** Do not open a public issue. Report security problems privately as described
in [SECURITY.md](SECURITY.md) at
<https://github.com/madrecha/open-tally-mcp/security/advisories/new>.

## What stays on your computer and what is sent to servers

Open Tally MCP is desktop software. It runs on your Windows computer beside TallyPrime. **It does
not keep customers' data on Madrecha's servers, and Madrecha does not receive your Tally data.**

| Data                                                                                                                                                                           | Where it is kept                                                        | Sent to Madrecha's servers?                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------ |
| Tally company data: ledgers, vouchers, masters, reports, stock items, party names, addresses, phone numbers, email addresses, PAN, GSTIN, bank details, amounts and narrations | In your TallyPrime company; read or changed by the app on your computer | No                                                                 |
| Drafts and changes prepared by your AI app, including before and after copies                                                                                                  | Local database in `%LOCALAPPDATA%\OpenTallyMCP`                         | No                                                                 |
| Log records: additions, edits, deletions, rejections, results, AI app name, approver and timestamps                                                                            | The same local database                                                 | No                                                                 |
| Company notes: short instructions about how a company keeps its books                                                                                                          | The same local database                                                 | No                                                                 |
| Settings: mode, per-company modes, log retention, privacy option, Tally address, PIN status, update and start-up preferences                                                   | The same local folder                                                   | No                                                                 |
| Approval PIN (stored hashed), sign-in codes, sessions (stored hashed) and MCP token                                                                                            | The same local folder                                                   | No                                                                 |
| AI app configuration entry, skills and backups of AI app settings files                                                                                                        | Your AI app's settings folder on your PC; backups beside that file      | No                                                                 |
| Local web page cookie and browser storage: theme, key hints, version last seen, linked draft                                                                                   | Your browser on your PC                                                 | No                                                                 |
| Support or privacy emails you send us                                                                                                                                          | Our mailbox and email service provider in India                         | Only what you choose to email us                                   |
| Public GitHub issue, pull request or repository interaction                                                                                                                    | GitHub, under GitHub's terms                                            | What you post publicly                                             |
| Update check and download request                                                                                                                                              | Sent to GitHub                                                          | No Tally data; GitHub receives your IP address and request details |

**What is sent to servers:** The app itself sends nothing to Madrecha. It connects to TallyPrime on
your computer (or another address you set), to the local port used by the AI app you connect, and
to GitHub to check for and download updates. GitHub receives standard request data such as your IP
address, app version and request headers. When you use an AI app, whatever it reads from Tally is
sent by that AI app to the model or provider you chose, as explained under "AI and your AI app"
below. That transfer is your choice and is not a transfer to Madrecha.

## Personal data we handle and why

The app has no sign-up and does not ask for an account. The table below is the itemised list of the
personal data the app handles and why. We use each kind only for the purpose shown in the same row.
We do not sell, rent or share personal data for advertising, and we do not use it for profiling or
marketing.

| Data type                          | Examples                                                                                                                                                                                             | Purpose                                                                                      | Required or optional                                                           |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| Tally and financial records        | Party, customer, supplier and employee names; addresses; phone numbers; email addresses; PAN; GSTIN; bank details; transactions; invoices and vouchers; ledgers; balances; narrations; stock details | Read reports, answer requests from your AI app, prepare drafts, and post changes you approve | Required for the features you use; stays in TallyPrime and your local database |
| Drafts and changes                 | Entries, edits and deletions prepared by your AI app; before and after copies; approver or rejection details                                                                                         | Let you review, approve, reject or post changes                                              | Created as you use the app; kept locally                                       |
| Log and audit records              | Before and after copies, time, AI app, approver, result, reason for rejection                                                                                                                        | Show what was added, changed, deleted or rejected, and who approved it                       | Kept locally; retention is set by you                                          |
| Company notes                      | Short instructions such as "Petrol goes to Vehicle Expenses"; suggestions from an AI app that you accept                                                                                             | Guide your AI app for that company                                                           | Optional; kept locally until you delete it                                     |
| Settings and preferences           | Mode, per-company modes, log retention, hide-sensitive setting, Tally address, PIN status, update settings, start at login                                                                           | Run the app as you have configured it                                                        | Required for settings; kept locally                                            |
| Security credentials               | Approval PIN hash, one-time sign-in codes, session hashes, MCP token                                                                                                                                 | Protect the local web page and changes to your settings or books                             | Automatic; the PIN is optional                                                 |
| AI app setup                       | Configuration entry, skill files and backup copies of the settings file                                                                                                                              | Connect or disconnect your AI app when you press Connect                                     | Only when you press Connect; kept locally                                      |
| Local web storage                  | Session cookie, theme, key hint preference, version note, linked draft                                                                                                                               | Keep the local page signed in and remember your preferences                                  | Automatic; kept locally                                                        |
| Support and privacy correspondence | Name, email address, message, attachments and any details you send us                                                                                                                                | Answer your request, handle a privacy request and meet legal obligations                     | Voluntary; only what you send us                                               |
| Update request data                | IP address, request headers and app version received by GitHub                                                                                                                                       | Deliver updates and security fixes                                                           | Automatic when checking for updates; sent to GitHub, not to us                 |

### Sensitive data

The app handles the financial data in your Tally books, which can include PAN, GSTIN, bank
details, balances, transactions and other financial records. This financial data stays on your
computer and in TallyPrime; we do not receive it.

We do not collect health data, biometric data or precise-location data. The app does not take
payments or store card details.

### What we do not collect

- We do not collect Tally usernames or passwords, Windows passwords, or any GST, income tax, TDS
  or other government-portal logins. The app does not connect to government portals, does not file
  returns and does not sign anything.
- We do not use any advertising, analytics, crash-reporting or telemetry service.
- We do not collect any optional data about you. There is no account, profile or marketing list.
- The app is not directed at children under 18, and we do not knowingly collect personal data from
  children. If a minor's personal data is in a company's books, the business or accountant using
  the app is responsible for it.

### Device permissions and local access

The app installs for your Windows user only and needs no administrator rights. It does not ask for
camera, microphone, location, contacts or other special device permissions. It reads and writes
its own folder `%LOCALAPPDATA%\OpenTallyMCP`, connects to TallyPrime over its local HTTP interface,
opens the local web page in your browser, and edits the settings file of an AI app only when you
press Connect.

## AI and your AI app

- **No AI inside the app.** Open Tally MCP does not use any AI internally. It does not include, run,
  choose or train an AI model and has no inference provider of its own. It provides tools over the
  Model Context Protocol (MCP) that let an AI app of your choice read TallyPrime and prepare
  changes.
- **You bring your own AI app.** You are free to bring any AI agent and any model. No AI app is
  connected unless you connect one. The Connect page can set up some common AI apps and gives
  copy-paste steps for others. You choose the AI app, its model and its provider.
- **What your AI app sends.** When your AI app uses the tools, whatever it reads from Tally,
  including reports, ledger statements, entries, party names, amounts, GSTIN, PAN, bank details and
  narrations, may be sent by that AI app to its model or AI provider. That transfer is between you
  and your AI provider. Check its terms before using it with client data.
- **No access to your conversations.** We do not receive, see or store your prompts, AI
  conversations or the data your AI app sends to its provider. We do not train any AI model on your
  data.
- **Your AI provider's terms.** The AI app or model provider you choose decides how long it keeps
  data and whether it uses data for anything else, including training. Madrecha does not control
  that. Check your provider's terms.
- **Hiding sensitive details.** The setting **Settings > Privacy > Hide sensitive details from AI
  apps** hides PAN, GSTIN, bank, phone, email and address details from AI apps. It is off by
  default. It does not hide names, amounts or narrations, and other text may still contain personal
  data. Some GST questions may then not be answered. When it is on, search and matching use only
  the data the AI app is shown.
- **Turning AI off.** No AI app is connected by default. You can disconnect an AI app on the Connect
  page, or quit the app, to stop its access. Read Only mode refuses all changes from AI apps. There
  is no separate organisation administrator; the person using the Windows account controls these
  settings.
- **Drafts.** Entries prepared by an AI app are shown as drafts for you to review, and the log
  records which AI app asked for a change.

## Sub-processors and third parties

We publish this list of the companies that may handle personal data for us. **We do not sell or
share personal data for advertising.**

| Company or service                                               | Purpose                                                                                                   | Data it receives                                                                                     | Location                                                                      |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| **GitHub, Inc.**                                                 | Hosts the source code, releases, update checks and downloads; hosts public issues and security advisories | IP address, app version and request details for update requests; content you choose to post publicly | United States, and other countries as described in GitHub's privacy statement |
| **Our email service provider**                                   | Hosts the mailbox for `priya@madrecha.com` and handles emails you send us                                 | Your email address, message, attachments and email metadata                                          | India                                                                         |
| **Your AI app and its provider** (chosen by you; not used by us) | Your own AI app reads data from Open Tally MCP through the tools you allow                                | Whatever the AI app reads from Tally and sends to its provider                                       | Wherever your chosen provider processes data                                  |

GitHub, Inc. is the only named sub-processor that receives data from the app itself (update
requests). Our email service provider in India processes emails you send us. We use no other
sub-processors, hosting providers, analytics or crash-reporting services. TallyPrime is your own
software on your computer and is not a sub-processor.

We will post any change to this list on this page and in `CHANGELOG.md` when it changes. We do not
promise a fixed number of days' advance notice. If you object to a change to this list, write to our
Grievance Officer. Past versions of this Policy, including this list, stay available in full in
this file's GitHub history:
<https://github.com/madrecha/open-tally-mcp/commits/main/PRIVACY.md>.

This list was last changed on 1 January 2027.

### Where data is kept and cross-border transfers

We do not transfer your Tally data to any country, because we never receive it. For the limited
data we handle:

- Update requests and public GitHub content are handled by GitHub, Inc. in the United States and
  possibly other countries; see GitHub's privacy statement.
- Emails you send to `priya@madrecha.com` are handled by our email service provider in India.
- If you connect an AI app whose provider or servers are outside India, whatever the AI app reads
  from Tally may be sent there by that AI app. That is your choice; check your AI provider's terms.

We do not make any other cross-border transfers.

## Cookies and tracking

We use no advertising, analytics, telemetry or third-party trackers in the app or its local pages.

The local web page uses one first-party session cookie, `otm_session`, which is HttpOnly,
SameSite=Strict and valid for at most 7 days. It keeps you signed in to the local page; sessions are
cleared when the app restarts. The page also stores a few preferences in your browser's local
storage (theme, key hint preference, the last update notice version seen, and a linked draft id).
These stay on your computer and are not sent to us. There are no tracking cookies.

GitHub pages (repository, issues, releases) are GitHub's site and may use GitHub's own cookies under
GitHub's terms; we add no trackers there.

## Retention, backups, deletion and export

### Data on your computer

You control all local data. These are the retention rules the app applies:

- **The log:** records are deleted after **180 days** by default. You can choose **30 days**,
  **90 days** or **never** in Settings. You can delete records by hand on the Log page. Deleting all
  log records also removes the app's database backup files. Log records include rejected entries.
- **Drafts:** finished drafts are cleaned up with the log retention period. Pending or not-finished
  drafts stay until you act on them, resolve them or delete them.
- **Company notes:** kept until you delete them.
- **Database backups:** before a database change, the app keeps at most 3 copies of its database;
  copies older than 30 days are removed when the app starts. These backups are removed by **Delete
  all** on the Log page.
- **AI app settings backups:** before changing an AI app's settings file, the app saves a dated
  copy beside that file; at most 3 are kept. Disconnect restores our part only.
- **Settings, PIN hash and sessions:** stay in `%LOCALAPPDATA%\OpenTallyMCP` until you change or
  delete them. Sessions are cleared when the app restarts.

The app does **not** back up your Tally data. Keep your own Tally backups.

### Delete your account and data

**Open Tally MCP has no user account**, so there is no account to close. You can delete all data
yourself at any time:

1. Open **Connect** and press **Disconnect** for each AI app you connected (uninstalling does not
   edit other apps' settings).
2. Quit Open Tally MCP, then uninstall it from Windows **Settings > Apps > Installed apps**.
3. Delete the folder `%LOCALAPPDATA%\OpenTallyMCP`. This removes the local database, log, notes,
   settings, PIN hash, sessions and database backups. Also delete any AI app settings backups you
   want removed.

Deletion happens at once when you delete the folder or records. We keep no copy on Madrecha's
servers. If you sent us data by email, write to the Grievance Officer from the same email address
to have it deleted; we will act on it and reply within 30 days.

### Retention after you stop using the app

We keep no customer data on our servers, so there is no account data for us to retain after you
stop using the app. The only things we may keep are emails you sent us, for as long as needed to
handle your request and meet legal obligations, and content you posted publicly on GitHub.
Email is kept only as long as needed for the request or legal obligation, and then deleted.

### Export your data

Your Tally data stays in TallyPrime and can be exported from Tally itself. The app's local database
is a standard SQLite file in `%LOCALAPPDATA%\OpenTallyMCP` that you can copy or back up yourself.
There is no lock-in.

## Your rights under the DPDP Act

For the Tally data and other data on your computer, you or your firm are the Data Fiduciary and
control it directly. We do not hold it.

For the limited personal data we hold (such as emails you send us), you have the rights given by
the DPDP Act as a Data Principal, including to:

- see the personal data we hold about you;
- ask us to correct inaccurate or incomplete data;
- ask us to erase data;
- withdraw any consent you gave (for example, consent to keep your support email); and
- raise a grievance with us.

To use a right, write to our Grievance Officer, Priya Madrecha, at <priya@madrecha.com> from the
same email address you used to contact us. We may ask for information to verify the request. We
will acknowledge your request and reply within 30 days. If you are not satisfied, you can approach
the Data Protection Board of India under the DPDP Act (from 13 May 2027).

If you are a client, customer, supplier or employee whose personal data is in a firm's Tally books,
we do not receive or hold that data. Please contact the firm or business that uses Open Tally MCP.
If you contact us directly, we will explain that we do not hold the data and point you to the
firm; we will help where we can with data that we do hold.

### Consent and notice

The app has no sign-up, no pre-ticked boxes and no hidden opt-out. We do not ask for your consent
to use the app; all Tally data stays on your computer. The table under "Personal data we handle and
why" is the itemised notice of the personal data we handle and the purpose of each. When you email
us, you choose to send us your details and we use them only to answer you and meet legal
obligations. You can withdraw that consent at any time by writing to the Grievance Officer; it is
as easy to withdraw as it is to give.

### Data breaches

We hold very little data. If we become aware of a personal data breach affecting personal data we
hold (such as emails you sent us), we will tell the affected people without delay and within
**72 hours** of becoming aware. We will say what happened, what data was involved and what we are
doing about it. From 13 May 2027, we will also notify the Data Protection Board of India as required
by the DPDP Rules. If we cannot reach you by email, we will post a notice on this page.

## Data processing and your role

Open Tally MCP runs on your computer. We do not process your Tally data on your behalf, do not
receive it and do not keep it on our servers, so a Data Processing Agreement (DPA) is not needed for
the app. You or your firm remain the Data Fiduciary for your Tally data and are responsible for
notices, permissions and consents for your clients' data, and for the terms of the AI app and
provider you choose.

If your firm needs a written data processing addendum, write to our Grievance Officer.

## Security

Our security page is [SECURITY.md](SECURITY.md) at
<https://github.com/madrecha/open-tally-mcp/blob/main/SECURITY.md>. It explains what the program
does to protect you and what it cannot protect against.

- The app accepts connections from your own computer only (`127.0.0.1`) and refuses requests made
  by other websites. There is no user account or password, so there is no account login, two-factor
  login or single sign-on; the local web page is opened with a one-time link and an optional
  approval PIN protects sensitive actions. The web page and AI apps use separate credentials that
  are replaced each time the app starts. No AI tool can approve an entry.
- Safety features include three modes (Read Only, Write after Approval and Direct Write), duplicate
  checks, re-checking before posting, reading entries back, and avoiding double posting. An optional
  approval PIN protects sensitive actions; it is stored hashed. Every add, edit and delete is
  logged locally and the log is available to every user.
- **Encryption in transit:** update checks, update downloads and GitHub pages use HTTPS/TLS. The
  local web page and the connection to the AI app stay on your computer over loopback. The app talks
  to TallyPrime over Tally's XML-over-HTTP interface. By default that is on the same computer
  (`127.0.0.1`); if you set Tally on another computer, that traffic is not encrypted by Open Tally
  MCP, so use a trusted network or a VPN. Your AI app's connection to its provider is handled by
  that app and provider.
- **Encryption at rest:** the app does not encrypt its local database, log, notes or backups.
  They rely on your Windows user account and file permissions. Use a strong Windows password, lock
  your computer and turn on BitLocker or another disk encryption. The approval PIN and sessions are
  stored hashed.
- Updates are installed only if the program files are signed by Madrecha Solutions Private
  Limited. There is no usage tracking, analytics or telemetry.
- We have no ISO/IEC 27001, ISO/IEC 27701, ISO/IEC 42001, SOC 2 or PCI DSS certification. No
  independent security audit or VAPT has been carried out. There is no public status page and no
  paid bug bounty.
- To report a vulnerability, follow [SECURITY.md](SECURITY.md) and use GitHub Security Advisories
  privately. Do not open a public issue or include real company data.
- We hold no customer data, so no Madrecha staff can read your Tally data. Only authorised people
  handle support and privacy emails, under confidentiality.

## Government and legal requests

We do not hold your Tally data. If we receive a lawful request from a government authority or a
court for data we hold (such as support emails), we will check that the request is valid, disclose
only what the law requires, and tell the affected person where the law allows. We do not sell or
voluntarily share personal data.

## Merger or sale

If Madrecha Solutions Private Limited is merged, acquired or sells Open Tally MCP, data we hold
(such as support emails) may pass to the new owner. The new owner must continue to follow this
Policy for data already collected, and we will post a notice on this page. Your Tally data is on
your computer and is not part of any such transfer.

## Changes to this policy

We may update this Policy when the app, the law or our practices change. When we do, we will post
the new version on this page and note the change in `CHANGELOG.md`. We do not have a mailing list
and do not email people individually about changes; the current version is always on this page.
Changes take effect when posted unless the new version says otherwise.

Past versions stay available in full in this file's GitHub history:
<https://github.com/madrecha/open-tally-mcp/commits/main/PRIVACY.md>.

| Version | Date           | Change         |
| ------- | -------------- | -------------- |
| 1.0     | 1 January 2027 | First version. |

## Governing law

This Policy is governed by the laws of India. Courts at Thane, Maharashtra have exclusive
jurisdiction, subject to applicable law.

## Contact us

For privacy questions, requests or complaints, write to our Grievance Officer:

**Priya Madrecha**
**Email:** <priya@madrecha.com>
**Address:** Madrecha Solutions Private Limited, Madrecha Heights, Plot No. A-417, Road No. 28,
L3, Ram Nagar, Wagle Estate, Thane West - 400604, Maharashtra, India
