# Data model

One JSON document (`db`). Each collection maps 1:1 to a table when the shared backend lands.

## settings
`goalYear`, `goal`, `stages[{id,name,prob}]`, `dealTypes`, `channels`, `sourcers`, `lossReasons`, `staleDays`, `renewalRadarDays`, `bonus{person, annualVariable, retention{weight,floor,cap,openingDate}, newBusiness{basis,creditSourcer,slabs[{from,to,rate}]}}`

## accounts
`id, name, entity (BH|BC), status (Active|Prospect|Churned), icp, industry, mrr, contractEnd, autoRenew, renewTermMonths, noticeDays, owner, website, fpaClient, notes, contracts[]`

`autoRenew`, `renewTermMonths`, `noticeDays`: the contract renews by itself unless notice is given. This is for visibility only: the Command Centre's Needs attention list and the renewal radar show the notice-by date, and nothing counts as contracted until a renewal is signed.

`contracts[]`: `{id, title, url, entity, monthlyFee, start, end, signed, note}`. Links to the signed agreements in Drive. A contract with no end date, or an end date that hasn't passed, counts as current. The account page warns when current contracts' monthly fees don't add up to the account's MRR.

`mrr` is the account's current MRR. It drives retention: a churned account counts as 0.

## contacts
`id, accountId, name, role, email, decisionMaker`

## deals
`id, ref (Indexed-001…, shared with the Google Sheet), accountId, name, type (New|Renewal|Upsell|Project), channel, sourcer, owner, stage (1–7), mrr, oneTime, termMonths, startDate, closeDate, nextStep, nextStepDate, lossReason, inFpa, wonAt, forecastOverride?, notes`

Derived values:
- `tcv = mrr × termMonths + oneTime`
- `inYear(Y)`: revenue scheduled in calendar year Y, built from `startDate` and the term
- `weighted = inYear × stage probability`

## activities
`id, accountId, dealId?, type (Call|Email|Meeting|Note|Proposal), date, by, note`

## openingBook
`[{accountId, mrr}]`: the MRR snapshot at the retention plan start (1 Dec 2026, $41,041).

## fpa
`{syncedAt, source, rows[{accountId, month 'YYYY-MM', amount}]}`: booked invoices from the FP&A AR pipeline.

## inputs
`channels[{key,name,metrics[],source,automated}]`, `weeks[{id, weekOf, channel, values[4], by}]`

## audit
`[{at, by, entity, id, action, detail}]`, newest first, capped at 2,000 entries.
