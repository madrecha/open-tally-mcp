# Open Tally MCP: user guide

> **Version 0.3.0, a beta.** Download it from the [releases page](https://github.com/madrecha/open-tally-mcp/releases).
> It has been tried with TallyPrime, licensed and in Education mode, and with one AI app (OpenCode). GST invoices and
> stock items have been tried in Education mode only, and not yet from an AI app. Parts
> marked *(not tried yet)* have not been tried on a real PC. Use it with a copy of your company, not your live books, and keep your own Tally backup.

All names and figures here are made up.

## What it does

Open Tally MCP runs on your Windows computer beside TallyPrime. An AI app (a chat program that can use tools) can then:

- read trial balance, profit and loss, balance sheet and stock summary, ledger statements, amounts to be received
  or paid with their age, and entries;
- prepare journal, payment, receipt and contra entries, GST sales, purchases, credit notes and debit notes, ledgers and
  stock items, and changes and deletions of these, for you to approve.

It does **not** yet:

- work out GST for you: you or the AI app give the amounts, and the program checks them;
- make e-invoices or e-way bills, or enter reverse charge, export or SEZ invoices;
- enter stock in batches, in compound units, or in a company with more than one godown;
- work with Tally.ERP 9, on a Mac, or from a phone or a website;
- back up your Tally data. Keep your own Tally backups.

## What you need

1. Windows, with TallyPrime on the same computer, open, with your company open.
2. Tally's HTTP server switched on, on port 9000. In Tally, press **F1** (Help), then **Settings**, then
   **Connectivity**. Set **TallyPrime acts as** to **Both**, with port **9000**. Restart Tally.
3. An AI app.

When the program has found Tally, the top of its page says **Tally connected**, and **Home** shows **Tally:
Connected** and the **Open company**. If not, it says **Tally not connected** and Home shows the steps above.

Tally may accept connections from other computers on your office network, not only from yours. This is so with or
without Open Tally MCP.

If Tally is in **Education mode**, it takes entries dated only the 1st, 2nd or 31st of a month.

## Install

1. Download `OpenTallyMCP-Setup.exe` from the [releases page](https://github.com/madrecha/open-tally-mcp/releases) and run it. It installs for your Windows user only; no administrator password is needed.
2. The Open Tally MCP page opens in your browser. If it does not, start **Open Tally MCP** from the Start menu.

The installer is not signed. Windows may say "Windows protected your PC" and show an unknown publisher. Go on
(**More info**, then **Run anyway**) only if you downloaded it from the page above. Later
versions are meant to be signed by **Madrecha Solutions Private Limited**.

The page opens only through the program. If it says **Please open this page again from the app**, close the tab and
start **Open Tally MCP** from the Start menu, or click its icon near the clock.

**Each time the program starts, the page is signed out**, for example after an update, after **Quit**, or when you
restart the computer. This is for safety. Open the page again in the same way. Save what you are typing before you
restart the program.

## The icon near the clock

The program keeps running in the background, with a small icon (a T-shaped account) near the Windows clock.

Windows often hides new icons behind the **^** arrow. To keep it in view, click **^** and drag the icon down beside
the clock.

- **Red dot:** an entry waits for your approval, or an entry was not finished. The icon itself shows no number.
- **Hold the mouse over it** to read how many, and whether **Tally is not connected**.
- **A notification** appears once when Tally is closed or can no longer be reached. Click it to open **Home**. It
  does not appear for entries waiting for approval. The program looks every half minute, after Tally has answered at
  least once. It does not appear while Windows keeps notifications quiet.
- **Click** it to open the page: **Approvals** if an entry is waiting or not finished, otherwise **Home**.
- **Right-click** for **Open**, **Entries waiting (2)**, **1 entry was not finished** (each only when there are
  any), **Check for updates** and **Quit**.

On the web page, the number beside **Approvals** in the menu counts waiting entries and entries not finished together.

## Connect your AI app

Open **Connect** in the menu.

1. Under **AI apps found on this computer**, press **Connect** beside your app. This works for Claude Desktop, Claude
   Code, OpenCode and Pi. *(Only OpenCode has been tried.)* A backup of the app's settings file is saved first, and
   the page shows where.
2. Restart the AI app.
3. Press **Test it**. This checks that the program starts and can read Tally. It cannot check that your AI app has
   picked it up, so also ask the app: "What is the Tally status?"

If a card says **Needs repair**, press **Repair**.

**Any other app:** open **Or set it up by hand** on a card, or look under **Other AI apps**. Follow the steps, press
**Copy**, and paste the text into the settings file named there. There are steps for Cursor, VS Code, Codex and
ChatGPT desktop, Gemini CLI, LM Studio and Cline. *(None of these has been tried.)*

## Where your data goes

**Whatever the AI app reads from Tally is sent to the AI provider you chose**, unless its model runs on your own
computer. That includes party names, amounts and narrations. Choose a provider you are allowed to use for your
clients' data, and check its terms first.

To hide PAN, GSTIN, bank, contact name, phone, email and address details from AI apps, turn on **Settings > Privacy > Hide sensitive
details from AI apps**. It is off until you turn it on. It does not hide names or amounts. Some GST questions may
then not be answered.

Open Tally MCP itself has no usage tracking. It talks to Tally and, for updates, to GitHub.

An AI app that can run any command on your computer could get around the program's protections. Do not rely on them
against such an app.

## What can I ask?

The **What can I ask?** page (Alt+7) has ready requests in plain words, and a short form that writes one from your
blanks. Press **Copy**, paste it into your AI app and send it.

## The three modes

Change the mode on **Settings**, under **What may AI apps do?**

| Mode | What happens |
|---|---|
| **Read Only** | AI apps can read. They cannot add, change or delete anything. |
| **Write after Approval** (recommended, and the setting at the start) | AI apps prepare entries. Nothing changes in Tally until you approve. |
| **Direct Write** | Entries are added, changed and **deleted** in Tally at once, without asking you. |

- Turning on Direct Write asks you to confirm: **Turn on Direct Write**.
- Even in Direct Write, a new entry that looks like a duplicate waits for your approval.
- For a different mode in each company, turn on **Choose the mode separately for each company**, then set it on
  **Companies**.
- **Only entries made through this app** (same page) stops AI apps from changing or deleting what you entered in Tally
  yourself.

## GST invoices and stock items

Ask for a sale, purchase, credit note or debit note in plain words, giving the party, the items or the service, the
amounts and the tax. The party, the ledgers, the stock items and their units must already be in Tally. You can ask the
AI app to add a missing ledger or stock item first; add a missing unit in Tally.

The program works out the party's total. It does not work out GST: it compares the GST given with the rates in Tally.
For a party kept bill by bill, a new sale or purchase gets a new bill named after the invoice number (the supplier's
number on a purchase), unless another bill is given. You see it before you approve. It has no due date unless you add one.

A warning does not stop you, but read it before you approve:

| Warning | What to do |
|---|---|
| The GST differs from the rates in Tally, or it is IGST where CGST and SGST are due | Check the rate, the amounts and the place of supply. |
| The GST could not be checked | A rate or a state is missing in Tally. Check the tax yourself. |
| The entry would have no number | Your company numbers sales or credit notes by hand. Press **Edit** and type the number. |
| The amount will be On Account | The invoice number is not known, for example because Tally gives it on saving. To track the invoice as a bill, press **Edit** and add the number or a bill. |
| The party already has a bill of this name | The invoice may have been entered before. If it is a different one, press **Edit** and give another bill name; otherwise Tally adds it to the old bill. Bills already paid in full are not checked. |
| The voucher number is already used, or has more than 16 characters | Use another number. |
| A ledger or item has no Cess valuation type, or a unit has no UQC | Set it in Tally **before** you approve. |

Tally may otherwise mark the invoice as uncertain and leave it out of GST returns. Setting the missing detail afterwards
does not clear an invoice already entered.

An item line whose amount is not quantity x rate, less discount, is refused. Stock items can be added to an invoice only
if it already has some, and not all can be removed: delete such an invoice and enter it again.

## Your name or team ID on entries

In a team, you can mark the entries you prepare. Under **Settings > Add your name or team ID to narrations**, type
your name or ID, such as `STAFF-04`, and press **Save**. It is then added on a new line to the narration of every
entry an AI app adds or changes, and you see it before you approve. It is not added to deletions or ledgers, and
entries already waiting are not altered. Leave it empty to add nothing.

## Approving and rejecting

Open **Approvals**. The **Waiting** tab lists the entries.

1. Press **Open to check**. Read every line. Changes and deletions show before and after.
2. Press **Approve** (or **Approve deletion**), then confirm. Tally changes as soon as you confirm.
3. To correct it first, press **Edit**, then **Save changes**. Saving posts nothing; you still approve it.
4. To refuse it, press **Reject**, give a reason if you like, then **Reject entry**.

To approve several, open and check each, tick them, and press **Approve selected**.

If an entry looks like one already in Tally, or one asked for earlier, a warning says so. Press **Compare with the
other entry** to see both side by side. It is only a warning: a monthly rent, for example, can rightly look the same.

Just before posting, the program checks Tally again. If the entry was changed in Tally meanwhile, nothing is posted.
An entry with details the program cannot keep is not changed.

The **History** tab shows what you approved or rejected.

### Approval PIN

On **Settings > Approval PIN**, enter a PIN of 4 to 8 digits twice and press **Set PIN**. It is then asked to approve
entries, to delete log records, and to loosen a protection (for example, turning on Direct Write). Rejecting does not
ask for it. Five wrong tries lock it for 15 minutes. Each further five wrong tries double the wait, up to 24 hours.

**The PIN does not protect company notes.** Anyone who can use the page can add, change, accept or delete a note
without it. AI apps are given the accepted notes in every chat, so look through them on **Companies** from time to
time.

#### If you forget the PIN

1. On **Settings > Approval PIN**, press **Forgot the PIN?**, then **Ask Windows**.
2. A box asks **Reset the approval PIN of Open Tally MCP?** Read it and click **Yes**. **No** is selected at first, so
   pressing Enter or Space cancels. A Yes within the first second and a half does not count, in case you were typing.
3. Windows then asks who you are. Use Windows Hello (your face, fingerprint or Windows PIN). If Windows Hello is not set
   up, type the password of the Windows account you are signed in with. The password is checked by Windows. Open Tally
   MCP does not save it or send it anywhere.
4. The PIN is removed. Set a new one.

Only the PIN is removed. Nothing is approved or changed in Tally. If AI apps were allowed to use **Direct Write**, this is
changed back to **Write after Approval**; turn it on again if you want it.

A notice then stays at the top of the page until you press **OK, I have seen this**, and the date of the last reset
stays under **Approval PIN**. If you did not reset the PIN, look at the Log, change your Windows password and set a new
PIN.

- The boxes are on the computer where Open Tally MCP runs, and close after 2 minutes. A reset can be asked for 3 times in
  15 minutes. Wrong Windows passwords count with Windows too, which may lock your account for a while.
- Your Windows account needs a password or Windows Hello. Without either, Windows cannot confirm that it is you, and the
  PIN cannot be reset.

## Company notes

On **Companies**, add short rules about how you keep a company's books, such as "Petrol goes to Vehicle Expenses",
with **Add note**. An AI app can also suggest one; it is used only after you press **Accept**.

## The log and backups

**Log** lists the additions, changes and deletions that were saved in Tally or tried, and those you rejected. Each has
its result:

| Result | Meaning |
|---|---|
| **Saved in Tally** | It is in Tally. |
| **Saved, check in Tally** | It is in Tally, but Tally saved something differently from what was asked, or marks the invoice GST-uncertain. Look at it there. |
| **Not saved** | It is not in Tally. The record says why. |
| **Not finished** | It is not known whether it is in Tally. See [An entry is not finished](#an-entry-is-not-finished). |
| **Rejected** | You turned it down. It was not saved in Tally. The record shows your reason, if you gave one, and which AI app asked. |

Press **Details** to see before and after. You can filter by company, action, result and date, and search.

- Records are deleted after **180 days**, unless you choose 30 days, 90 days or **Always (never delete)**.
- You can delete records by hand under **Clean up the log**. This changes nothing in Tally and cannot be undone.

Backups the program makes:

- before it changes an AI app's settings file: a dated copy beside that file (the latest three are kept);
- before an update changes its own database: a copy in `%LOCALAPPDATA%\OpenTallyMCP` (at most three, removed after
  30 days, and by **Delete all** on the log).

Neither is a backup of your Tally data.

## Questions to try

- "What is the Tally status?"
- "Show the trial balance for this financial year."
- "Who owes us money for more than 90 days?"
- "Show the ledger of Sharma Traders for last quarter."
- "Find payments of 5,000 in April."
- "Record rent of 15,000 paid from Example Bank on 1 April."

Check figures that matter against Tally itself. An AI can misread a question or a result.

## Updates

Once installed, the program looks for a new version shortly after it starts and then once a day. *(Updating from
GitHub has not been tried yet.)* It installs only signed versions, and does not find unsigned betas such as 0.3.0. To get one, quit the program from its icon and run the new installer. *(Installing over an older version this way has not been tried yet.)*

On **Settings > Updates**:

- **Check for updates** looks now. **Install and restart** installs a version that was found. The page then signs
  out: open it again from the Start menu or the icon. After that it says which version you now have.
- **Install updates by itself** (on at the start) waits until nothing is being saved in Tally and no form is being
  filled in.
- **Start when I sign in to Windows** (on at the start).

**Check for updates** on the icon's menu opens this page and starts the check.

## Quit, and starting again

Right-click the icon and choose **Quit**. Anything being saved in Tally is finished first.

It starts again when you start it from the Start menu, when you next sign in to Windows (unless you turned that off),
or when a connected AI app next asks it for something.

## Uninstall

1. **First** open **Connect** and press **Disconnect** for each AI app. For apps you set up by hand, remove the
   `open-tally` lines yourself. Uninstalling does not do this, and the app would then report that the server does not
   start.
2. In Windows, open **Settings > Apps > Installed apps** and uninstall **Open Tally MCP**. *(Uninstalling from this
   screen has not been tried yet.)*

Your settings and log stay in `%LOCALAPPDATA%\OpenTallyMCP`. Delete that folder if you do not want them.

## When something goes wrong

### Tally is not connected

1. Check that TallyPrime is open, with a company open.
2. Look at the Tally window. Close any message or screen that is waiting for you.
3. Check the setting under [What you need](#what-you-need), then restart Tally.
4. If Tally uses another port or computer, change it under **Settings > Advanced: where Tally is**.
5. If Tally has stopped responding, restart it. Asking for many years at once can keep Tally busy for minutes.

### An entry is not finished

Shown as **Not finished**. On Approvals these are under **Not finished: check in Tally**. Tally stopped answering while
saving, so the entry may or may not be there. **Do not enter it again.**

1. Make sure Tally is open and answering.
2. On **Approvals**, open the entry and press **Check Tally and finish**. Tally is looked at first, so the entry is not
   saved twice.
3. If it says **Nothing was saved**, press **Approve again** or **Reject**.
4. If in doubt, look in the Day Book in Tally yourself. Use **Give up on this entry** only after looking.

The program also looks these up by itself once Tally answers.

## Keys

Press **?** or **F1** on the page for the full list.

| Key | What it does |
|---|---|
| Alt+G | Go to a page or action |
| Alt+1 to Alt+7 | Home, Approvals, Companies, Log, Connect, Settings, What can I ask? |
| Up, Down, Home, End | Move in a list of entries |
| Enter | Open the entry; in a form, next field |
| Space | Select the entry |
| Ctrl+A | Save or approve (approving asks once more) |
| Ctrl+Enter | Edit the open entry |
| Alt+A | Add a line while editing |
| Alt+D or Del | Reject, or delete a line, note or log record (asks first) |
| Esc | Back one step |

## Help

See [SUPPORT.md](../SUPPORT.md). Never post real company data, including in screenshots.

Open Tally MCP is not affiliated with or endorsed by Tally Solutions.
