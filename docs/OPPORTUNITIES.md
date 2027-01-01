# What to build next: where accountants lose time

Status: **proposal for discussion**, 1 January 2027. Not part of the approved design yet.

This looks at the day-to-day work of accountants in CA firms and accountants in businesses and asks where
their time goes. It then suggests what to build, not to match every competitor feature for feature, but to
remove the work that repeats every day, week and month.

The comparison files in [compare/](compare/README.md) are the background. The approved direction stays in
[DESIGN.md](DESIGN.md): local-only Windows app beside TallyPrime, a small MCP tool surface, drafts approved by
a person, no vendor cloud and no telemetry. Nothing here needs a vendor cloud or a new write path around
approval. Adding pages or tools to the product is a design change, so the owner should agree before it is
built.

## The point

Accountants do not lose most of their time asking Tally questions. They lose it in four places:

| Work | Where the time goes | What would help |
|---|---|---|
| Preparing entries | Reading bills and statements, finding the right ledger, splitting GST, typing the same things again | Turning a pile of papers or a bank statement into checked drafts with few corrections |
| Checking and correcting | Reconciling the bank, finding duplicate payments, missing bill references, wrong GST/TDS, negative balances, suspense entries | Deterministic checks and a review workspace that point to the voucher |
| Producing outputs | Building Excel statements, ageing lists, working papers, audit samples and client reports | One-click Excel exports and saved report packs that come from Tally, not from a chat answer |
| Repeating decisions | Remembering each client's ledger names and conventions, re-entering monthly rent, salary, EMI, depreciation, GST/TDS payments | Per-company memory and recurring voucher templates |

The AI chat is good for questions and one-off drafting. The lasting value comes from the **web page
workflows around it**: an inbox for drafts, a bank desk, a review page and Excel outputs. Those work even
when the model is small, or when the accountant does not want to use chat for a task.

## What to build, in order

### 1. Excel report centre and "full detail to Excel"

**For:** both; strongest for CA firms and month-end reporting.

**What to build**

- A **Reports** page. Pick a company and period ("this month", "last quarter", "this FY", custom dates) and
  see server-calculated tables for trial balance, profit and loss, balance sheet, stock summary,
  receivables/payables ageing, ledger statement and day book.
- Export the table to Excel (`.xlsx`) and CSV, with Indian dates, amounts and totals. A "report pack" can put
  several reports into one workbook, for example a monthly pack: trial balance, P&L, balance sheet and
  outstanding.
- When an AI app asks for a long report or list, answer briefly in chat and save the full detail as an Excel
  file in a local Reports folder, with the path shown. The chat stays short and the accountant gets the file
  they actually work in.

**Why it saves time:** the output of most accounting work is an Excel sheet or a printed statement. Today the
AI returns text that has to be copied into Excel. Server-calculated tables and files also keep weak models out
of the arithmetic and out of long answers.

**Size and risk:** medium size, low risk. It is read-only and uses the existing Tally reads.

### 2. Memory that learns, and repeatable entries

**For:** both; per-company memory is especially valuable in a CA firm.

**What to build**

- When an accountant fixes a ledger, party or item in a draft, offer one click: "Remember for this company:
  bills from Sharma Traders go to Office Expenses". Save it as a structured company rule, visible and
  editable on **Companies**.
- Use the rule in later drafts and in `find_master` suggestions, and say where the suggestion came from
  ("your rule", "your last entry with this party", "AI suggestion"). Rules only suggest; they never post,
  approve or skip a check.
- A **copy last entry** action and **recurring templates**: rent, salary, bank charges, EMI, depreciation,
  GST/TDS payments and provisions. The accountant saves the lines once; each month creates a draft with the
  date and amount to fill in. A small reminder on Home can show which templates are due, without a calendar
  service.

**Why it saves time:** most entries repeat with the same parties, ledgers and tax treatment. Remembering a
correction stops the same mistake recurring every month and makes small and local models more accurate over
time.

**Size and risk:** small to medium, low risk. It uses the existing notes, drafts and approval flow. Rules must
be accepted by the user before they take effect, as company notes are today.

### 3. Approval impact summary

**For:** both; reviewers and juniors.

**What to build**

- On each draft show a short "effect of this entry" box: which ledgers and groups move, by how much; the
  net GST and TDS effect; the bank/cash movement; and the change to the party's balance.
- On an edit or delete, show the changed fields and the net effect, next to the existing before/after view.

**Why it saves time:** checking a draft currently means reading every ledger line and doing the effect in
your head. Showing the effect in plain words makes approval faster and catches a wrong ledger or party
before it reaches Tally.

**Size and risk:** small to medium, low risk. Calculate from the draft and current balances; if a balance
cannot be read quickly, show the change without guessing the closing balance.

### 4. Bank statement desk

**For:** both; bank reconciliation is a monthly job in every business and every client file.

**What to build**

- Import a CSV or Excel bank statement downloaded from net banking. Remember the bank ledger for that
  account, check the statement's running balance, and refuse or flag an overlapping or duplicate import.
- Match each statement line against vouchers on that bank ledger by amount, date window, cheque/UTR/reference
  and party. Show four groups: matched, probable match, only in statement, only in books. Show the difference
  between the statement balance and Tally's bank balance.
- For "only in statement" lines, propose a payment, receipt or contra draft using the learned rules and past
  entries. Send chosen drafts to the approval queue. Export a bank reconciliation working paper to Excel.
- Start with CSV/Excel, which banks provide and which can be parsed locally. A PDF statement can be read by
  the user's AI app if they choose, or by a later local parser. Do not send statements to a vendor cloud.
- In the first version, do not change Tally's own bank-reconciliation marks. Drafting missing entries and
  showing the working paper cover most of the pain without touching an area our Tally client has not proven.

**Why it saves time:** matching dozens of lines by hand, hunting for the one missing entry and building the
BRS in Excel takes hours every month. It also catches missed entries before the books are closed.

**Size and risk:** large, medium risk. Matching suggestions need a clear "probable" label, never a silent
match, and posting still goes through normal approval.

### 5. "Check my books" review page and working paper

**For:** CA firms (review and audit), and businesses (month-end and pre-filing hygiene).

**What to build**

- Run a set of deterministic checks over a chosen period in the background, with no AI needed. Start with
  safe, high-signal checks:
  - repeated vouchers (same date, party, amount or reference);
  - bill-wise parties with unallocated bills or old advances;
  - negative cash, bank or stock balances;
  - balances left in suspense, dummy or round-off ledgers;
  - party GSTIN missing or not matching the state and the CGST/SGST/IGST split;
  - missing HSN, missing tax ledger, or a tax rate that differs from the item or ledger rate;
  - expenses in mapped TDS ledgers with no TDS line;
  - cash payments above configured limits;
  - post-dated or out-of-period vouchers, and missing narration or reference.
- Each finding shows the voucher, a plain-English "what to check", and a suggested fix. The accountant can
  turn it into a correction draft, or dismiss it with a reason. A dismissed finding stays dismissed for that
  period.
- Export an Excel working paper with Summary, Findings and Working sheets, and keep a dated record of each
  run. Later, a single read-only MCP tool can return the summary to an AI app without adding a large tool
  surface.

**Why it saves time:** ledger scrutiny, duplicate hunting and pre-filing checks are a large part of a CA
firm's review work and the main way mistakes become notices. A local scan is fast, repeatable and can be
explained to a client.

**Size and risk:** medium to large, medium risk. These are **points to check, not legal advice**: keep rules
versioned, thresholds configurable, show the source of any mapping, and label warnings clearly so false
positives do not waste time. Never fix anything automatically; correction goes through drafts and approval.

### 6. Document inbox: bills and invoices to batch drafts

**For:** both; large volume data entry for CA firms and purchase teams in businesses.

**What to build**

- A workflow where the connected AI app (or a local model) reads a folder of bills, invoices and statements
  and sends the extracted rows as a batch. The Open Tally MCP server itself does not upload documents.
- A **Draft inbox** page showing the batch as one table: date, party, type, amount, tax, ledger and flags for
  missing GSTIN, duplicate invoice, uncertain date, missing party/item or missing stock item. The accountant
  fixes rows inline, creates missing masters through the normal draft flow, and approves a group.
- Remember corrections from the table using the rules in item 2. Show which file each row came from.
- Make the privacy choice visible: documents go to whichever AI provider the user connected, unless a local
  model is used. A local OCR model can come later if it is good enough offline.

**Why it saves time:** turning a month's pile of invoices into Tally entries is one of the largest manual
jobs in a practice and in accounts payable. Our advantage is the approval workflow and local data, not
building a cloud OCR service.

**Size and risk:** large, medium risk. Depends on the quality of the connected model for document reading;
the review table and server checks must stay useful even when extraction is imperfect.

### 7. Follow-up helpers (later)

**For:** business accountants (collections) and CA firms (client document requests).

**What to build**

- From the ageing report or check findings, select parties and create copy-ready reminder messages and a
  party ledger statement, and record "reminded on". Do not send email or WhatsApp from the app.
- For a CA firm, produce a per-client list of missing documents or open points from the last review, ready to
  copy into email or chat.

This saves the composing time without adding messaging vendors, accounts or another cloud path.

## What not to build now

These are common in competitor products, but they do not fit our strengths or the day-to-day time saving
goal:

- **GST return filing, portal logins, e-invoice and e-way bill generation.** Exporting GSTR-1 JSON or
  comparing an uploaded GSTR-2B JSON inside the checks pack may become useful later, but we are not a filing
  portal.
- **Hosted sync, phone or WhatsApp access.** That needs a vendor cloud copy of the books and accounts, which
  gives up our main promise.
- **General BI dashboards and forecasting.** Reports, ageing and checks cover the daily questions without
  building another analytics suite.
- **Built-in cloud OCR.** Let the user's AI app read documents, or wait for a local model; the server should
  not upload client papers.
- **Multi-user logins and role accounts.** v1 is one local user with team IDs on narrations. Revisit only
  when a real firm workflow needs it.
- **Raw SQL, TDL or a large tool list.** That hurts small models and safety. Prefer extending the existing
  tools or doing the work in the web page.

## Suggested sequence

1. **First, the quick wins:** Excel report centre, memory and recurring templates, approval impact summary.
   They make every existing workflow better and do not need new Tally write behaviour.
2. **Then the monthly grind:** bank statement desk, then the checks review page. Both use the local server
   and existing approval flow; build one at a time and try them on a copy of real books.
3. **Then volume work:** the document inbox batch workflow, with follow-up helpers later if users ask.

## How we will know it worked

- Reports are exported regularly, without a support question.
- Fewer drafts are edited before approval, because the first suggestion is right.
- A bank statement is imported to a clean list in minutes, with the remaining unmatched lines reviewed.
- Checks find real mistakes that accountants fix before filing or closing.
- The AI chat gets shorter while the Excel files get more complete.
