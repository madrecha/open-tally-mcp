# TallyIra / Docs by Ira (Tally Solutions)

Links: [Docs by Ira article](https://tallysolutions.com/tally/docs-by-ira-ai-invoice-processing) · [TallyIra](https://tallysolutions.com/tally-ira/) · [TallyPrime](https://tallysolutions.com/tally-prime) · [Release notes 7.1](https://help.tallysolutions.com/release-notes-tallyprime-7-1/) · checked 1 January 2027

## Overview

TallyIra is Tally Solutions' AI programme inside TallyPrime; Docs by Ira is its first feature. It is **not an MCP server** and does not connect an external AI assistant. Instead, it reads invoices and supported digital PDF bank statements that the user scans or uploads (in TallyPrime or through the TallyIra mobile app), extracts party, invoice, GST, line-item and bank transaction details, and prepares **draft vouchers** inside TallyPrime for review and approval. A person must approve every entry before it is posted.

It requires a licensed TallyPrime in India on Release 7.1 or above with an active Tally Software Services (TSS) subscription. It is a separately purchased add-on with page quotas: every eligible serial number gets 100 free pages once, then users buy recharge packs. Tally's own AI terms and press reporting show the extraction is handled by cloud large language models (Google LLM is named in Tally's AI terms; press reports name Gemini and Qwen).

## At a glance

| Item | Detail |
|---|---|
| Type | Official Tally Solutions AI add-on inside TallyPrime, with a companion mobile app; not MCP |
| Licence / price | Requires TallyPrime licence (Silver ₹22,500 + GST one-time per Tally's site), active TSS (separately priced) and Release 7.1+ in India. 100 free pages once per eligible serial (help page says use within two months). Live TallyIra page on 1 Jan 2027 shows a limited offer: Regular 500 pages/year at ₹500 + 18% GST (listed ₹1,000, "₹1 per page") or Unlimited/year at ₹9,999 + 18% GST (listed ₹19,998). Earlier/third-party packs from ₹200 + GST/year for 200 pages, and ₹3,000 + GST for 3,000 pages, were not shown on the live page at check; confirm in the Tally portal |
| Hosting / architecture | Cloud AI processing for documents, integrated with desktop TallyPrime and the TallyIra mobile app; details of data location and retention are not fully public. Not local-only |
| AI clients | No external AI client. Used inside TallyPrime and the TallyIra Android/iOS app. The user cannot choose a model or provider |
| Tools | No MCP tools. Workflows: invoice/bill extraction, PDF bank statement import, review/approve drafts, master mapping/creation, duplicate detection, exception flags |
| Writes | Draft vouchers only: Sales, Purchase, Credit Note, Debit Note, Delivery Note, Receipt Note, Sales Order, Purchase Order and Journal. Nothing posts automatically; user reviews and approves |
| Privacy | Documents are processed by a cloud AI service under Tally's AI terms. Tally says documents are used only for the work, never shared and never used to train models. Residency, retention and sub-processors are not specified on the public MCP-free pages checked |
| Best for | TallyPrime users in India who want fast invoice and PDF bank-statement data entry inside TallyPrime, and who accept cloud AI processing plus per-page costs |

## Feature comparison (ticks and crosses)

Legend: ✅ yes · ❌ no · ⚠️ partial/unclear

| Capability | Support | Notes |
|---|---|---|
| Reads and reports | ❌ | Not a question-answering or report tool. It extracts documents and bank statement transactions only; reports stay in TallyPrime |
| Voucher write | ✅ | Creates draft Sales, Purchase, Credit Note, Debit Note, Delivery Note, Receipt Note, Sales Order, Purchase Order and Journal vouchers. User reviews and approves before posting |
| Master write | ✅ | Maps parties/items to existing masters and creates new masters when required as part of draft entries; remembers corrected mappings and detects duplicate invoices (vendor claim) |
| Delete/edit | ⚠️ | Users can review, verify and update extracted transactions before posting; drafts can be edited in TallyPrime. No AI delete, bulk edit or alteration of existing posted vouchers is stated |
| Approval before posting | ✅ | "Nothing gets posted automatically." Only draft vouchers are created. FAQ: users must review and approve entries before anything is posted |
| Batch/approval workflow | ✅ | Bulk invoice upload and bulk draft creation (desktop ZIP up to 15 MB; mobile up to 10 files per upload, same voucher type). It is a single-user Tally review flow; no multi-person approval chain is stated |
| GST sales/purchase entry | ✅ | Extracts GST, party, invoice number/date, amount and line items and prepares GST invoice/purchase/credit/debit note drafts. Complex GST cases are not described |
| GST returns/reconciliation | ❌ | Docs by Ira does not prepare or reconcile GSTR-1/3B/2B/9. TallyPrime itself has GST reporting/filing features |
| GST/accounting validation | ⚠️ | Highlights exceptions such as missing GST numbers, mismatched values, incomplete details and duplicate invoices. Not a full GST validation or accounting audit engine |
| TDS | ⚠️ | Not stated as a Docs by Ira capability; TallyPrime's own TDS features are separate |
| Inventory/stock | ✅ | Extracts line items, maps inventory items, creates new stock masters when required and prepares stock-related invoice/note/order drafts. No stock reports or stock summary |
| Bank reconciliation/statement import | ✅ | Imports supported digital PDF savings/current bank statements (including password-protected) from TallyPrime or the app; extracts transactions for review, then creates receipt/payment/contra vouchers in bulk or uses TallyPrime's existing bank reconciliation. Excludes scanned/photographed/print-to-PDF/loan/credit-card statements |
| Document/OCR capture | ✅ | Reads printed and digital transaction invoices/documents in PDF, JPEG, JPG and ZIP. One document per file; handwritten documents unsupported. Invoices up to 3 MB desktop (5 MB mobile), ZIP up to 15 MB, bank statement up to 20 MB |
| Audit/compliance checks | ⚠️ | Duplicate detection and exception highlighting only. TallyPrime's Edit Log/user controls are separate; no audit or compliance review workflow is stated |
| Exports | ❌ | No report/file export formats are advertised; output is draft vouchers inside TallyPrime |
| Offline/local cache | ❌ | Requires registration/OTP, active TSS and internet access to the cloud AI service. No offline processing or local cache mode is advertised |
| Multi-company | ⚠️ | Runs inside TallyPrime, which supports multiple companies; quota is tied to the TallyPrime serial number. No per-company allowance or controls are stated |
| Multi-user/roles | ⚠️ | Not stated for Docs by Ira. TallyPrime's own user rights may apply; registration uses the licence administrator/Tally.NET OTP and mobile number |
| Remote/phone/cloud access | ⚠️ | TallyIra mobile app captures/uploads documents and bank statements from a phone; processing and accounting are completed in TallyPrime on desktop. Not a remote query/report tool |
| Skills/prompts | ❌ | No skills or custom prompts |
| Local-model support | ❌ | No local model support. Uses vendor-controlled cloud AI; Tally's AI terms name commercial LLMs such as Google LLM, and press reports name Gemini and Qwen |
| Privacy/no vendor cloud | ❌ | Documents are sent to a vendor cloud AI service. Tally says they are not shared or used to train models, but this is not a local-only design |
| Easy install for non-technical user | ✅ | Register the TallyPrime serial with OTP, update the licence in TallyPrime (F1 → Manage Licence → Update), confirm the plug-in under F1 → Plug-ins, optionally install the mobile app. Prerequisites (licence, TSS, 7.1+, India) are the main hurdle |

## Strengths

- **Deep document capture inside Tally.** Reads PDFs, scans and phone photos of invoices, including bulk uploads and ZIP folders, and extracts party, invoice number/date, amount, GST and line items.
- **PDF bank statement import.** Handles digital savings/current statements, including password-protected files, without Excel conversion or bank configuration. Extracted transactions can become multiple receipt/payment/contra vouchers or feed TallyPrime's bank reconciliation.
- **Human control is built in.** Only drafts are created; nothing posts without review. Users can correct extracted data and mapping before approval.
- **Learning and exception handling.** Maps to existing masters, creates missing masters, remembers corrections and flags missing GST numbers, mismatches and duplicates. Bulk processing and mobile capture suit month-end invoice piles.
- **Official Tally integration.** No MCP setup, no separate AI app to connect; works through TallyPrime menus and the TallyIra mobile app. Official support and compatibility come from the Tally install base.

## Limitations and risks

### Privacy and cloud risk (important)

- **Docs by Ira is a cloud AI service.** Tally's "Terms of use for AI Powered features" (updated 9 December 2026) say inputs may include documents, invoices, receipts, bills, vouchers and queries, that they are processed by AI modules within the platform, and that the platform is "powered by commercial large language models such as those operated by Google LLM", with Google's usage policies applying. Press reports (Livemint and Economic Times, October 2026) name Google's Gemini and China's Qwen as the models used. The November 2026 TallyIra page says nothing about local-only processing.
- **Conflicting public statement.** A November 2026 DQ India interview quotes Tally's MD saying Docs by Ira processing takes place on customers' systems. That conflicts with Tally's AI terms, the mobile-app upload flow and press reporting. The detailed architecture is not public, so treat documents as leaving the PC for cloud AI unless Tally confirms otherwise in writing.
- **What leaves the practice:** invoice images/PDFs and bank statements contain party names, GSTINs, PAN, addresses, line items, amounts, bank account and transaction details — some of the most sensitive client data an accountant holds. Those documents and extracted fields are processed by Tally and its AI providers. Tally says documents are "never shared" and "never used to train models for anyone else's benefit", which is a data-use promise, not proof that documents are never stored or processed outside India. Residency, retention, deletion, staff access and sub-processor terms are not specified on the pages checked.
- **Vendor dependence and outage risk.** Page quota is checked against the Tally portal/serial; registration needs OTP and Tally.NET administrator credentials. If the cloud AI service is unavailable, document capture stops; TallyPrime bookkeeping continues. If Tally's cloud or AI provider is breached, uploaded invoices and statements are at risk. Ask Tally for a data-processing agreement, retention/deletion periods and India hosting details before sending client books.
- **Contrast with Open Tally MCP.** Open Tally MCP has no vendor cloud, no relay and no telemetry; books stay on the PC, and a local model keeps the whole path on the PC. Open Tally MCP does not yet do document OCR, so an accountant choosing Docs by Ira trades local privacy for capture convenience. A practice with strict client-confidentiality rules should compare the two honestly rather than assume "AI in Tally" is local.

### Other limitations

- **Not a conversational AI or MCP server.** It cannot answer "who owes me over 90 days", produce reports, reconcile GSTR-2B or work inside Claude/ChatGPT/OpenCode. It only converts uploads to draft vouchers.
- **Format and document limits.** One document per file; bulk files must share a voucher type; mobile app accepts up to 10 files; handwritten documents are unsupported; bank statement import is limited to digital PDF savings/current accounts (no scanned statements, photos, print-to-PDF, loan or credit-card statements).
- **Add-on cost on top of Tally and TSS.** A valid TallyPrime licence, active TSS and Release 7.1+ are required. Page packs recur yearly and the 100 free pages are one-time (help says use within two months). The live page changed to 500-page and Unlimited packs at limited-time 50% discount; earlier ₹200/200-page packs cited in press/third-party summaries were not on the live page at check. Price and pack sizes can change; check the Tally portal.
- **Eligibility is India-only and phased.** Tally says available only for Indian licences and eligible serial numbers based on activation criteria/phased rollout; Educational mode cannot use it.
- **No TDS, GST returns, audit or multi-person approval.** TallyPrime itself handles compliance; Docs by Ira adds document drafts only. It should not be described as a compliance checker.

## Model focus and small/local-model fit

Docs by Ira is not a model-choice product. The user does not connect an AI app or pick a model; Tally's cloud AI (Google LLM per its terms; Gemini/Qwen per press reports) performs extraction and mapping behind the scenes. That can be accurate for OCR-style extraction, but it is opaque to the practitioner: there is no way to run it with a local model or choose a provider, and no small-model tuning, tool descriptions or prompt control is exposed.

Open Tally MCP takes the opposite approach: the practitioner chooses the AI app and model, including a local model, and gets a deliberately small 12-tool interface with server-calculated totals and short paginated results suited to small models. Docs by Ira's value is specialised document extraction rather than general tool calling, so the two are complementary rather than direct substitutes. For a firm that insists on end-to-end local processing, Docs by Ira fails the test; for a firm that just wants invoice OCR inside Tally and accepts cloud AI, it is a focused tool.

## How Open Tally MCP compares

- **Where Open Tally MCP is better:** Local-only architecture with no vendor cloud, relay or telemetry; free and open source (AGPL-3.0) versus a paid add-on; works with the AI app/model of choice, including local models; general read/analysis across reports, ledger statements, outstanding and voucher search, not just document upload; accountant-safe write workflow for journal, payment, receipt and contra entries and ledgers (Read Only / Write after Approval / Direct Write, before/after draft review, re-check, read-back, duplicate checks, approval PIN, log, company notes); transparent public documentation and no TSS/serial eligibility gate. No per-page fees.
- **Where this tool is ahead / what we can learn:** Document OCR and mobile capture, bulk upload with exception flags, bank statement PDF import, automatic mapping/master creation with correction memory, duplicate-invoice detection, and ready draft types for sales, purchase, credit/debit notes, orders, delivery/receipt notes and journal. Official Tally distribution and partner support are strong. Learnings: document capture is a clear paid demand; Open Tally MCP should treat OCR/bank-statement import as a future feature, while Beta 2 already plans GST sales/purchase, stock items/inventory lines and skills (credit/debit notes remain later). The exception-highlighting and "remember my mapping correction" ideas can improve draft review. Keep the local alternative visible for confidentiality-sensitive practices.

## Practical checklist before relying on it

- Confirm the licence is eligible: valid TallyPrime licence in India, Release 7.1 or above, active TSS. Check current pack sizes and prices in the Tally portal or TallyPrime, not just marketing pages.
- Confirm where invoices and bank statements are processed and stored, which model/provider is used, whether any data leaves India, retention/deletion periods and subprocessor terms. Get Tally's written answer on the conflict between its AI terms and the "customer systems" interview quote.
- Check the 100 free page expiry (help says two months) and whether unused paid pages carry forward within the one-year validity.
- Test supported formats and failure cases: password-protected PDF statements, bulk ZIPs, mobile uploads, missing GSTINs, handwritten bills (unsupported), duplicate invoices and wrong party/item mapping.
- Review how new masters are created and whether a bulk import can create many unwanted ledgers or stock items; check whether a batch can be rejected or rolled back.
- Verify which voucher types and GST scenarios work in your practice; do not assume TDS, exports, GSTR work or multi-company allocation are included.
- Decide whether cloud AI processing is acceptable for client data; if not, use Open Tally MCP with a local model and manual document entry until a local OCR option exists.

**Bottom line:** Docs by Ira is a focused, useful document-to-draft-voucher add-on with strong bank statement and bulk capture, but it is a paid cloud AI service needing TallyPrime, TSS and India eligibility. It is complementary to Open Tally MCP, not an MCP competitor; the main gap for Open Tally MCP to learn from is document/bank-statement capture with human review.

## Sources

- [Tally Solutions: Docs by Ira — AI-Powered Invoice Processor](https://tallysolutions.com/tally/docs-by-ira-ai-invoice-processing) — features, supported formats, workflows, privacy and FAQ; updated 4 November 2026; checked 1 January 2027.
- [TallyIra product page](https://tallysolutions.com/tally-ira/) — eligibility, 100 free pages, live recharge packs, voucher types, formats, limits and FAQ; checked 1 January 2027.
- [TallyPrime product page](https://tallysolutions.com/tally-prime) — licence pricing (Silver ₹22,500 + GST one-time) and Docs by Ira summary; checked 1 January 2027.
- [TallyHelp: Get Started with Docs by Ira](https://help.tallysolutions.com/get-started-docs-by-ira) — prerequisites, registration, OTP, licence update, 100 free pages within two months; updated 9 December 2026; checked 1 January 2027.
- [TallyHelp: Docs by Ira FAQ](https://help.tallysolutions.com/docs-by-ira-faq) — eligibility, TSS requirement, formats and review; checked 1 January 2027 (older FAQ says Release 7.0, current product/get-started pages say 7.1+).
- [TallyHelp: Release Notes 7.1](https://help.tallysolutions.com/release-notes-tallyprime-7-1/) — release date 20 May 2026, includes Docs by Ira.
- [Tally Solutions: Terms of Use for AI-Powered Features](https://tallysolutions.com/terms-of-use-for-ai-powered-features) — cloud AI processing and Google LLM reference; last updated 9 December 2026; checked 1 January 2027.
- [TallyHelp: Docs by Ira Quick Tips](https://help.tallysolutions.com/docs-by-ira-quick-tips) — quota and plan notes; checked 1 January 2027.
- Press reports on Gemini/Qwen: [Livemint, 16 October 2026](https://www.livemint.com/companies/news/tally-solutions-to-rebuild-40-year-old-accounting-software-for-ai-era-will-customers-embrace-the-change-md-reveals-11792155314710.html) and [Economic Times, 15 October 2026](https://economictimes.indiatimes.com/ai/ai-insights/at-40-tally-solutions-is-ready-to-junk-its-old-code-for-an-ai-first-future/articleshow/134967537.cms); conflicting processing-location quote: [DQ India, 20 November 2026](https://www.dqindia.com/business-solutions/tally-ai-adoption-global-expansion-tejas-goenka-12826370); checked 1 January 2027.
- Earlier recharge pricing (₹200/200 pages; ₹3,000/3,000 pages) from third-party summaries such as tallyandgst.in and aiaccountant.com checked for context; not shown on Tally's live page at check.

Uncertain or unverified: exact cloud architecture, hosting region, retention and deletion of uploaded documents; whether documents are stored after processing; full voucher/GST rules; TDS handling; multi-company page quota; current pack validity and future pricing; why DQ interview conflicts with Tally's AI terms.
