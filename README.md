# Indexed CRM

A lean revenue CRM for Indexed. It answers one question every day: **are we on track for $1M of 2027 revenue, and where does the rest come from?**

Built to the *Indexed — Brand & Design System* (v1.0, June 2026): dark canvas `#0A0A0A`, Barlow, one teal accent `#57D7E2`, eyebrow labels, stat boxes.

## Screens

| Screen | What it does |
|---|---|
| **Command Centre** | 2027 goal bar (booked from FP&A, won deals not yet in FP&A, weighted pipeline). Anjan's three numbers: booked, renewal value of the book, upsell/projects. Also new-business pipeline, gap, coverage, projection, forecast categories, renewal radar, stale deals and the top open deals |
| **Pipeline** | Every deal in a table or kanban board. Filter, sort, drag to change stage, CSV export |
| **Accounts** | Clients and prospects with MRR, booked revenue, contract end and open pipeline. Each account page shows contacts, deals, activity log and FP&A invoices |
| **Scorecard** | Anirban's variable pay. Retention is measured on the 1 Dec 2026 opening book: 60% floor, pro-rata, capped at 100% of the 50% weight. New business uses progressive 5/7/10% slabs on contract value signed |
| **Inputs** | Placeholders for the top-of-funnel channels: cold email, LinkedIn, Upwork, paid ads, content, referrals, Anjan's network. Includes a weekly manual log and pipeline by channel |
| **Settings** | Goal, stages and probabilities, bonus plan, lists, FP&A snapshot, export/import, audit trail |

## Key rules

- **Pipeline is valued on goal-year revenue, not deal value.** Each deal has a monthly value, a one-time fee, a term and a revenue start date. Example: a $60K, 12-month deal starting in July counts as $30K toward 2027.
- **Three streams.** Renewal means the existing client at current terms. Upsell/Project is expansion on an existing client. New is a new logo.
- **No double counting.** Booked revenue comes from the FP&A AR pipeline. A won deal counts as "won, not yet in FP&A" until you tick *In FP&A* on it.
- **Stages.** 1 Identified 5% · 2 Contacted 10% · 3 Discovery 25% · 4 Proposal 50% · 5 Verbal 75% · 6 Won · 7 Lost (needs a loss reason). Forecast categories: stage 5 is Commit, stage 4 is Best case, stages 1–3 are Pipeline.
- **Every open deal needs a next step and date.** Deals without one show up under "Needs attention".
- **Every change goes into the audit trail.** Each entry records who made the change, when, and the field-level before and after.

## How it's built (same stack as FP&A)

- **Front end:** a static site served from GitHub Pages, with no build step and no framework.
- **Backend:** the **Indexed Supabase project** that FP&A already uses. People sign in with their **FP&A email and password**.
- **Shared row:** all CRM data sits in one row, `public.crm_data` (id = 1), the same pattern as FP&A's `forecast_data`.
  - Saves only go through if the row hasn't changed since you loaded it (checked on `updated_at`).
  - If two people save at once, the second save re-reads the row, re-applies its own changes on top, and saves again. Nobody's edit is lost.
- **Roles** (`public.crm_roles`):

  | Role | Can do |
  |---|---|
  | `admin` | Everything, including settings, import and reset |
  | `editor` | Deals, accounts, contacts, activity, inputs |
  | `viewer` | Read only |

  Row-level security enforces these on the server, not just in the browser.
- **Live FP&A link:** booked revenue is read from `forecast_data.ar_fcst` through the `crm_fpa_booked(year)` function, every time the CRM loads.
  - CRM users see per-client booked totals without getting access to FP&A's cash, P&L or AP.
  - Clients are matched to CRM accounts by the "Name in FP&A / Xero" field.
- **Polling:** other people's changes appear within about 20 seconds.

## Go live (one time)

### 1. Put it on GitHub

Create an empty repo at https://github.com/new. Owner: **joinindexed**. Name: **indexed-crm**. Leave README, .gitignore and licence unticked. Then, in this folder:

```bash
git remote add origin https://github.com/joinindexed/indexed-crm.git
git branch -M main
git push -u origin main
```

If you have the GitHub CLI, this one command does the same thing: `gh repo create joinindexed/indexed-crm --public --source=. --push`

Then turn on Pages: repo → **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**. The site goes live at **https://joinindexed.github.io/indexed-crm/** within a minute or two.

The repo holds **no client data**:

- `data/starting-data.json` is git-ignored.
- The Supabase anon key in `js/config.js` is the same public key FP&A ships. Access is controlled by row-level security, so the repo can be public, like FP&A's.

### 2. Set up Supabase

1. Supabase dashboard (the FP&A project) → **SQL Editor** → paste `supabase/crm.sql` → **Run**. It is safe to run again.
2. Give people access:
   ```sql
   insert into public.crm_roles (user_id, email, role)
   select id, email, 'admin' from auth.users where email = 'karan@joinindexed.com'
   on conflict (user_id) do update set role = excluded.role;
   ```
   Run it again with `'editor'` for Anjan and Anirban. Anyone without an FP&A login: **Authentication → Users → Invite** first.

### 3. Load the data

1. Open the site and sign in as an admin. It will say the shared CRM is empty.
2. Go to **Settings → Import JSON** and pick `data/starting-data.json`.

That file holds the 29 Nov snapshot: 14 accounts, 19 deals, Anirban's plan and the opening book. After the import, booked revenue switches to the live FP&A read.

## Local development

```bash
python3 -m http.server 8080        # open http://localhost:8080 (signs in against Supabase)
node build.js                      # dist/index.html: single-file production build
node build.js --demo               # dist/demo.html: offline demo with the starting data inlined
```

"Offline demo" on the sign-in screen runs without a backend. Data then stays in that browser only.

## Roadmap

1. ~~Shared backend~~ and ~~live FP&A link~~: done (Supabase).
2. **MCP server.** Tools like `get_goal`, `list_deals`, `upsert_deal`, `log_activity`, running on Railway with the service key next to `indexed-fpa-mcp`, so Claude and the Indexed brain can read and write.
3. **Inputs automation.** Automate each channel once its source is defined: outbound inboxes, LinkedIn, the Upwork tracker, ads, content analytics.
4. **Weekly digest to Slack.** Goal progress, movement, overdue next steps.
