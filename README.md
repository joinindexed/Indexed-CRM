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

## How it's built

- **Front end:** a static site on GitHub Pages, with no build step.
- **Backend:** the CRM's **own Supabase project**, separate from FP&A.
  - CRM logins exist only in that project. Nobody gets an FP&A account or FP&A access through the CRM.
- **Shared row:** all CRM data lives in one row, `public.crm_data`.
  - Saves only go through if the row hasn't changed since you loaded it.
  - If two people save at the same moment, the second save re-reads the row, replays its own changes on top, and saves again. Nobody's edit is lost.
- **Roles** live in `public.crm_roles` and are enforced by row-level security:

  | Role | Can do |
  |---|---|
  | `admin` | Everything, including settings, import and reset |
  | `editor` | Deals, accounts, contacts, activity, inputs |
  | `viewer` | Read only |

- **FP&A booked revenue is copied in every hour.** A GitHub Action (`.github/workflows/sync-fpa.yml` → `scripts/sync-fpa.mjs`) reads the FP&A AR pipeline and writes per-client, per-month totals into the CRM's `fpa_booked` table.
  - The FP&A service key exists only as a GitHub secret.
  - CRM users see those totals and nothing else from FP&A.
  - Clients are matched to CRM accounts by each account's "Name in FP&A / Xero" field.
- **Updates from other people** appear within about 20 seconds.

## Go live (one time)

### 1. Create the CRM's Supabase project

1. supabase.com → **New project**. Name it `indexed-crm`, use the same organisation as FP&A, and pick region **Mumbai (ap-south-1)**. The free tier is enough.
2. **SQL Editor** → paste `supabase/crm.sql` → **Run**.
3. **Authentication → Sign In / Providers → Email** → turn **off** "Allow new users to sign up".
4. **Authentication → Users → Add user → Create new user**. Do this for each person, with "Auto Confirm User" ticked.
5. Give each person a role in the SQL Editor:
   ```sql
   insert into public.crm_roles (user_id, email, role)
   select id, email, 'admin' from auth.users where email = 'karan@joinindexed.com'
   on conflict (user_id) do update set role = excluded.role;
   ```
   Use `'editor'` or `'viewer'` for others.
6. **Project Settings → API**. Copy the **Project URL** and the **anon public** key into `js/config.js`, then commit and push.

### 2. Connect the hourly FP&A copy

Go to GitHub repo → **Settings → Secrets and variables → Actions → New repository secret**, and add these four:

| Secret | Where it comes from |
|---|---|
| `FPA_SUPABASE_URL` | FP&A project → Project Settings → API → Project URL |
| `FPA_SERVICE_KEY` | FP&A project → Project Settings → API → `service_role` key |
| `CRM_SUPABASE_URL` | CRM project → Project URL |
| `CRM_SERVICE_KEY` | CRM project → `service_role` key |

Then go to **Actions → Sync FP&A booked revenue → Run workflow** to do the first copy. After that it runs every hour at :17.

The script only *reads* FP&A. Service keys go **only** in these secrets, never in `js/config.js`.

### 3. Turn on GitHub Pages

Go to repo → **Settings → Pages → Deploy from a branch → `main` / `(root)` → Save**. The site is then at https://joinindexed.github.io/Indexed-CRM/.

### 4. Load the data

Sign in as an admin, go to **Settings → Import JSON**, and pick `data/starting-data.json`. That file isn't in git.

## Local development

```bash
python3 -m http.server 8080        # open http://localhost:8080 (signs in against the CRM project)
node build.js                      # dist/index.html: single-file production build
node build.js --demo               # dist/demo.html: offline demo with the starting data inlined
```

"Offline demo" on the sign-in screen runs without a backend. Data then stays in that browser only.

## Roadmap

1. ~~Shared backend~~ and ~~FP&A link~~: done (separate Supabase project with an hourly FP&A copy).
2. **MCP server.** Tools like `get_goal`, `list_deals`, `upsert_deal`, `log_activity`, running on Railway with the service key next to `indexed-fpa-mcp`, so Claude and the Indexed brain can read and write.
3. **Inputs automation.** Automate each channel once its source is defined: outbound inboxes, LinkedIn, the Upwork tracker, ads, content analytics.
4. **Weekly digest to Slack.** Goal progress, movement, overdue next steps.
