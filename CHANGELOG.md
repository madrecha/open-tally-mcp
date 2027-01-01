# Changelog

Changes that matter to users are listed here.

## 0.2.0

Not released yet.

- Windows shows a notification when the connection to Tally is lost.
- The web page links to Jamku PMS and Jamku Portal, made by the same team.
- A ledger's contact details can be read, added, changed and removed: contact name, phone, mobile,
  fax, e-mail, CC and website. With private details hidden, AI apps see all but the website as hidden.
- A new **What can I ask?** page, with ready requests to copy into your AI app and a short form that
  writes one.
- A suspected duplicate can be compared side by side with the entry waiting for approval.
- You can set your name or team ID in Settings. It is added to the narration of entries AI apps
  prepare.
- AI apps can ask for just a ledger's balance, which is much faster than a full statement, and can
  list the newest entries first.
- Asking again to delete an entry no longer makes a second draft.
- The reading tools tell AI apps that they change nothing.

## 0.1.0

Beta 1, for invited testers. The installer is not signed, and there is no public download. It has been
tried with TallyPrime, licensed and in Education mode, and with one AI app (OpenCode).

- AI apps can read reports, ledger statements, outstanding amounts and entries from TallyPrime.
- AI apps can prepare journal, payment, receipt and contra entries and ledgers, including changes
  and deletions. Three modes: Read Only, Write after Approval and Direct Write.
- A web page for setup, approvals, the log, company notes and settings, with an optional approval
  PIN and an option to hide PAN, GSTIN, bank and contact details from AI apps.
- Connect buttons for Claude Desktop, Claude Code, OpenCode and Pi.
- On Windows: a per-user installer, an icon near the clock, and updates that are installed only if
  signed. Signing and updating from a real release have not been tried.
- A user guide for accountants.
- With private details hidden, AI apps can search and match names and text only as they are shown
  to them, so a hidden number cannot be worked out by trying digits.
- The log also lists entries you rejected, marked **Rejected**.
- An entry whose result is not known is called **Not finished** everywhere on the web page.
- The page says that a restart, such as for an update, signs it out, and warns before one if
  you have typed something that is not saved.
- If you approve a retry of an entry first sent by Direct Write, you are recorded as its approver.
- More kinds of invisible characters are removed from text, and repeated invisible joiners are cut
  to one. Names in Indian scripts stay as they are. An emoji in a name may be shown to AI apps in
  its plain form; the name in Tally is not changed.
- A forgotten approval PIN can be reset: answer Yes on the computer, then confirm with Windows Hello
  or your Windows password.
