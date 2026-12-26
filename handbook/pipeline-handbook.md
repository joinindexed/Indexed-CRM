# Indexed Pipeline
## How to keep the pipeline right
A handbook for operations · about 10 minutes to read

| Role | Who |
|---|---|
| **Responsible** (runs the pipeline day to day) | Ria, operations |
| **Oversight** | Karan |

> [!note] TL;DR
> Every live conversation with a client or lead is a row in the pipeline sheet, and that row is always true today: right stage, right numbers, a dated next step. The CRM reads from the sheet, so if the sheet is right, everything is right.

## Why this matters
The CRM answers one question every day: are we on track for $1M of 2027 revenue, and where does the rest come from? It can only answer that if the pipeline is accurate.

- **Leadership plans from it.** Hiring, cash and pricing decisions use the pipeline numbers.
- **Nothing slips.** A dated next step on every deal means no client is forgotten.
- **We learn what works.** Channel and sourcer on every deal show where good business comes from.

## Your routine at a glance
| When | What to do |
|---|---|
| After every client or lead conversation | Update that deal's row: stage, next step, next step date, notes. Same day. |
| When a new conversation starts | Add a new row (see section 3). |
| Every day, before you log off | The end-of-day check (section 9): confirm with Anirban and Anjan that today's conversations are in the sheet, fix anything flagged, then push to the CRM. About 15 minutes. |
| When a deal is signed or lost | Follow section 7 the same day. |

## 1. Your tools
| Tool | What it is | What you do there |
|---|---|---|
| **Pipeline sheet** ("Indexed Pipeline - Live Tracker") | Where deals are entered and edited | All deal changes. Work only in the **Pipeline [Input]** tab. |
| **CRM** (joinindexed.github.io/Indexed-CRM) | The dashboard and the record of every client | Check the numbers, update accounts, contracts and activity notes. |
| **FP&A tool** | Invoices and finance | Nothing. Only Karan adds anything to FP&A. |

- Sign in to the CRM with your Indexed email and the password Karan gave you. Change it under **Change password** at the bottom of the menu.
- You see every CRM screen except **Settings**, which is for admins only.
- In the sheet, the tabs **Pipeline [as per CRM]**, **Invoice tracker [as per FP&A]**, **Delta**, **Sync** and **Lists** are written by the sync. Don't type in them, except the Delta tab's **Difference reason** and **Action** columns.

## 2. The ABCD of the pipeline
- **A · Always one row per deal.** One sales motion per row. A renewal and an upsell for the same client are two rows.
- **B · Both sides stay in step.** Change deals in the sheet, then push to the CRM. Don't edit the same deal in the CRM directly, or the two will disagree.
- **C · Current, every day.** Update a row the same day something happens. Every open deal has a next step and a next step date in the future.
- **D · Don't delete, don't renumber.** A dead deal is set to **7 · Lost** with a reason. Never type or change a Deal ID.

## 3. When to add a deal
| Kind | Add it when… |
|---|---|
| **New** (a new client) | There's a real two-way conversation: a reply to outreach, an inbound enquiry, a referral intro, or a call booked. Emails or bids sent with no reply are top-of-funnel activity, not deals. |
| **Upsell** or **Project** (more work from a client) | It has been raised with the client, or the client asked for it. |
| **Renewal** | The renewal conversation starts, or the contract is about 90 days from its end (or from its notice deadline, if it auto-renews), whichever comes first. Not earlier. |

> [!note] Signed work is not pipeline
> A signed contract is *contracted* revenue. It lives in FP&A and on the client's account in the CRM. Don't create open deals for work that is already signed.

## 4. Filling in a row
| Column | What to put |
|---|---|
| **Deal ID** | Leave blank. It fills itself (Indexed-001, Indexed-002, …). |
| **Client** | The client's name, spelled exactly as it is in the CRM's Accounts list. A new spelling creates a new account. |
| **Deal** | "Client — what", e.g. "Acme — 2027 renewal". |
| **Type** | New, Renewal, Upsell or Project (pick from the list). |
| **Stage** | Pick from the list (section 5). |
| **Channel** | Where the deal came from (pick from the list). Existing clients are "Existing account". |
| **Sourcer** | Who brought the deal in. |
| **Owner** | Who is running the deal. |
| **MRR ($)** | The monthly retainer proposed, in US dollars. |
| **One-time fee ($)** | Setup, audit or project fees, in US dollars. |
| **Term (months)** | Length of the contract proposed. |
| **Revenue start** | The month of the deal's **first invoice** if it's won. Realistic, and never in the past for an open deal. |
| **Expected close** | When we expect the signature. Before Revenue start. |
| **Next step** | A concrete action: "Send proposal", "Call with Jennifer re scope". |
| **Next step date** | When that will happen, ideally within two weeks. Required on every open deal. |
| **Loss reason** | Only for **7 · Lost**. Required there. |
| **In FP&A** | Leave it. Karan ticks it once a won deal is in FP&A. |
| **Notes** | Context: who, what was said, blockers. |
| **Reviewed** | Mark it once you've checked the row in the end-of-day check. |

- **Calculated columns, don't edit:** New / existing, Win %, Revenue end, Contract value, Value in 2027, Weighted value, Missing / check.
- **Amber cells** mean a required field is empty. **A red next step date** means it's overdue.
- **Missing / check** (column Y) lists what's wrong with a row. It should be blank on every row.
- Revenue end calculates itself from Revenue start and Term. Overwrite it only if the contract says otherwise.

> [!warn] Revenue start = the month of the first invoice
> Example: a renewal that runs 20 Jan to 19 Jul, with its first invoice in February, has Revenue start 1 Feb. Using 20 Jan would count January twice, because January is already invoiced under the old contract.

## 5. Stages
| Stage | Means | Win % |
|---|---|---|
| **1 · Lead Contacted** | Two-way contact established | 5% |
| **2 · Meeting Booked** | A meeting is in the calendar | 10% |
| **3 · Meeting Conducted** | Need and scope understood | 25% |
| **4 · Proposal sent** | Pricing sent in writing | 50% |
| **5 · Negotiating / Signing** | Verbal yes, terms being finalised | 75% |
| **6 · Won** | Contract signed by both sides | 100% |
| **7 · Lost** | Not going ahead. Needs a loss reason. | 0% |

- Move a deal forward only when the event has actually happened.
- The Win % feeds the weighted pipeline. Stage 5 counts as Commit, stage 4 as Best case, stages 1–3 as Pipeline.

## 6. Pushing your changes to the CRM
Do this every day, as the last step of the end-of-day check (section 9).

1. In the sheet, open the menu **Indexed sync → Refresh CRM, FP&A and Delta tabs**.
2. Open the **Delta** tab. Each row is one difference between the sheet and the CRM.
3. Check each difference is what you meant. Add a short **Difference reason**, e.g. "Proposal sent 12 Jan".
4. Push: **Indexed sync → Update CRM from input sheet (all differences)**. Or pick an **Action** on a single Delta row and it runs straight away.
5. Read the **Result** column. "Updated in CRM" means it worked. Anything else, fix the row and push again.

| Delta status | What it means | Usual action |
|---|---|---|
| **Only in sheet** | A new deal not yet in the CRM | Add to CRM |
| **Different** | The sheet and the CRM disagree | Update CRM from sheet (if your sheet is right) |
| **Only in CRM** | Someone added a deal in the CRM directly | Add to sheet, then tell Karan |

> [!warn] Never use "Delete from CRM" or "Remove from sheet" without asking Karan
> Deleting loses history. Dead deals become 7 · Lost instead. The only reason to delete is a genuine duplicate or a typing mistake.

- Don't use **Update FP&A** on the Sync tab. FP&A is never written from the sheet.
- If the menu says "Sync error", take a screenshot and send it to Karan.

## 7. Won, lost and renewals
### When a deal is won
1. Set the stage to **6 · Won**.
2. Update MRR, one-time fee, Term and Revenue start to match the **signed contract**.
3. Push to the CRM.
4. In the CRM, open the client's account and add the **contract link** (Contracts section), plus the contract end date and renewal terms.
5. Tell Karan, with the contract link, so he adds it to FP&A. He ticks **In FP&A** when it's done.

### When a deal is lost
1. Set the stage to **7 · Lost** and fill **Loss reason**.
2. Push to the CRM. Never delete the row.

### Renewals and auto-renewals
- The CRM's **Renewal radar** (Command Centre) lists contracts ending in the next 90 days and flags **No renewal deal**. That's your cue to add a renewal row.
- **Needs attention** shows contracts about to auto-renew and their notice deadlines.
- If an auto-renewing contract's notice deadline passes with no notice from the client, the next term is signed. Log it as **6 · Won**, Revenue start = the first invoice of the new term, and tell Karan so it goes into FP&A.
- A client on a monthly rolling contract stays on its account. It doesn't need a deal until something changes.

## 8. Accounts, contracts and activity in the CRM
These live only in the CRM, not in the sheet. You can edit them directly.

- **Accounts:** status (Active, Prospect, Churned), MRR, entity (BH or BC), owner, contract end, auto-renewal, renewal term and notice period.
- **Contracts:** on the account page. Add the Drive link of every signed contract, with its fee, dates and whether it's signed.
- **Activity:** log calls, emails and meetings on the account page when there's something worth remembering.
- **New accounts** are created by the sync when a sheet row names a new client. Open the new account in the CRM and fill in its details.
- Every change is recorded in the audit trail, with who made it and when.

## 9. The end-of-day check
Every working day, before you log off. Put a recurring 15-minute block in your calendar for it (for example 6:00 to 6:15 pm), so it never gets skipped.

1. **Check in with Anirban and Anjan.** Ask what client or lead conversations they had today, and make sure each one is reflected in the sheet: stage, next step, next step date, notes. Add new deals that came up.
2. **Overdue next steps** (red dates): update the step and date, or ask the owner.
3. **Missing / check column:** fix every row until it's blank.
4. **No movement in 14 days:** ask the owner what's happening. The CRM lists these under **Needs attention**.
5. **Expected close in the past:** push the date out, or mark the deal Lost.
6. **Revenue start in the past** on an open deal: move it to a realistic month.
7. **Renewal radar:** add renewal rows for contracts flagged "No renewal deal".
8. Mark **Reviewed** on the rows you checked, then push to the CRM (section 6).

Use the **Open pipeline** filter view in the sheet (Data → Filter views) to see only live deals. The goal: when you log off, the pipeline is true as of today.

## 10. The numbers in the CRM
| Term | Means |
|---|---|
| **MRR** | Monthly retainer fees of all active clients today. Excludes one-time fees. |
| **ARR** | MRR × 12. |
| **Contracted revenue** | Revenue still to be billed under signed contracts: monthly fee × months left, plus unbilled one-time fees. |
| **GAAP revenue 2027** | Every 2027 invoice in FP&A, plus won deals not yet in FP&A. |
| **Gap to goal** | The 2027 goal minus GAAP revenue 2027. |
| **Open pipeline** | Deals in stages 1–5, valued at the revenue they'd add in 2027. |
| **Value in 2027** | What a deal adds in 2027: e.g. a $60K, 12-month deal starting in July adds $30K. |

- FP&A invoices are copied into the CRM every hour. You never enter them.
- A won deal counts as "won, not yet in FP&A" until Karan ticks **In FP&A**, so it's never counted twice.

## What's not yours
- **FP&A:** never add, change or ask for access. Tell Karan instead.
- **CRM Settings:** goal, stages and team logins are admin-only.
- **Deleting deals:** ask Karan first.

## Quick answers
**A client name is spelled differently in the sheet and the CRM.** Change the sheet to match the CRM's Accounts list exactly, then push. If a duplicate account was created, tell Karan.

**I made a mistake and already pushed it.** Fix the row in the sheet and push again. The audit trail keeps both versions.

**Someone changed a deal in the CRM directly.** The Delta tab shows it as "Different". Check with them which is right, then update the side that's wrong.

**A deal has two parts (a retainer and a one-off project).** Two rows: one Renewal or New, one Project.

**The client paused, but didn't cancel.** Keep the deal open with a next step to check in, and a note on what was agreed.

**A deal I need isn't in the dropdowns (a new channel or person).** Ask Karan. Stage, channel and person lists come from CRM Settings.

**I'm not sure what stage something is.** Pick the stage whose event has definitely happened. When in doubt, the lower one.

**Something in the CRM looks wrong.** Take a screenshot and send it to Karan.

## Using Claude with this handbook
You can ask Claude anything about the pipeline: "A client said yes on a call but hasn't signed. What do I change?" Claude answers from this handbook. If the answer isn't in here, ask Karan, and we'll add it.

*Version: 26 Dec 2026 (3). This handbook is updated every time the pipeline sheet or the CRM changes.*
