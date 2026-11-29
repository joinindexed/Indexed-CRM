# Indexed CRM

A lean revenue CRM for Indexed. It answers one question every day: **are we on track for $1M of 2027 revenue, and where does the rest come from?**

Built to the *Indexed — Brand & Design System* (v1.0, June 2026): dark canvas `#0A0A0A`, Barlow, one teal accent `#57D7E2`, eyebrow labels, stat boxes.

## Screens

| Screen | What it does |
|---|---|
| **Command Centre** | 2027 goal bar (contracted revenue from FP&A, won deals not yet in FP&A, weighted pipeline). Anjan's three numbers: contracted, renewal value of the book, upsell/projects. Also new-business pipeline, gap, coverage, projection, forecast categories, renewal radar, stale deals and the top open deals |
| **Pipeline** | Every deal in a table or kanban board. Filter, sort, drag to change stage, CSV export |
| **Accounts** | Clients and prospects with MRR, booked revenue, contract end and open pipeline. Each account page shows contacts, deals, activity log and FP&A invoices |
| **Scorecard** | Anirban's variable pay. Admins and sales only. Retention is measured on the 1 Dec 2026 opening book: 60% floor, pro-rata, capped at 100% of the 50% weight. New business uses progressive 5/7/10% slabs on contract value signed |
| **Inputs** | Placeholders for the top-of-funnel channels: cold email, LinkedIn, Upwork, paid ads, content, referrals, Anjan's network. Includes a weekly manual log and pipeline by channel |
| **Settings** | Admins only. Goal, stages and probabilities, bonus plan, lists, FP&A snapshot, export/import, audit trail |

## Key rules

- **Pipeline is valued on goal-year revenue, not deal value.** Each deal has a monthly value, a one-time fee, a term and a revenue start date. Example: a $60K, 12-month deal starting in July counts as $30K toward 2027.
- **Three streams.** Renewal means the existing client at current terms. Upsell/Project is expansion on an existing client. New is a new logo.
- **Contracted revenue (the goal bar).** Every FP&A AR pipeline row (signed retainers and projects, Draft or invoiced) whose service month falls in the goal year, in USD. Indexed bills retainers in the month of service, so invoice month = service month = P&L month. This is deliberately called "contracted", not "booked": in FP&A, "booked" means invoiced only.
- **No double counting.** Contracted revenue comes from the FP&A AR pipeline. A won deal counts as "won, not yet in FP&A" until you tick *In FP&A* on it.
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
- **Roles** live in `public.crm_roles`:

  | Role | Who | Sees and edits |
  |---|---|---|
  | `admin` | Super admin (Karan, Anjan) | Everything, including Settings, the Scorecard, import and reset |
  | `sales` | Sales leader / salesperson (Anirban) | Everything except Settings |
  | `ops` | Operations (data entry) | Command Centre, Pipeline, Accounts, Inputs. No Settings, no Scorecard |

  Hidden screens are backed by the database, not just the menu:
  - The bonus plan lives in its own table, `public.crm_bonus`. Only `admin` and `sales` can read it, and only `admin` can change it. It is never stored in the shared document.
  - A trigger on `crm_data` refuses any change to settings from anyone who isn't `admin`.

- **Team.** Super admins manage logins in **Settings → Team**, with no SQL needed:
  - **Add person:** enter an email and pick a role. The CRM creates the login and shows a temporary password once, ready to copy and send.
  - **Change a role:** use the dropdown next to the person.
  - **Reset password:** issues a new temporary password.
  - **Remove:** deletes the login, so access ends straight away. Past edits stay in the audit trail.
  - Anyone can set their own password with **Change password** at the bottom of the menu.
  - Creating logins needs the service key, so it runs in the Edge Function `supabase/functions/crm-admin`. That function only acts for callers who are `admin`. Nobody can change or remove themselves, so you can't lock yourself out.

- **FP&A booked revenue is copied in every hour, inside Supabase.** A `pg_cron` job in the CRM project (`crm-sync-fpa`, at :17) calls one read-only FP&A function, `crm_export_booked(token)`, and refreshes the `fpa_booked` table.
  - The CRM holds only FP&A's public anon key plus a shared token, never an FP&A service key.
  - FP&A stores just the token's hash. To cut the link, drop that one function in FP&A.
  - Each run is logged in `crm_private.sync_log`.
- **Updates from other people** appear within about 20 seconds.
- **Google Sheet sync.** The "Pipeline - Live Tracker" sheet is the pipeline input, kept in step with the CRM:

  | Tab | What it is |
  |---|---|
  | Pipeline [Input] | Where deals are entered. Deal IDs are `Indexed-001`, `Indexed-002`, … |
  | Pipeline [as per CRM] | Read-only copy of the CRM pipeline |
  | Invoice tracker [as per FP&A] | Closed-won deals only: is each one in the FP&A invoice tracker? Read-only |
  | Delta | Every difference between input and CRM, with a reason and an action that runs as soon as it's picked |
  | Sync | Pick a direction and tick Run |

  - The sheet script (`sheets/pipeline-sync.gs`) calls the Edge Function `crm-sheet-sync`, which does all the comparing and CRM writing.
  - The script's token is the sheet's credential. Only its SHA-256 hash is stored, in `crm_private.sheet_link`.
  - **FP&A is never written** by the sheet or the CRM. Only Karan reviews and pushes changes into the FP&A tool.
  - Deal IDs come from one counter (`crm_private.ref_counter`, via `crm_claim_refs`) shared by the sheet and the CRM app, so the two never hand out the same ID.
  - Stage names and the goal year come from CRM Settings. Each refresh copies them into the sheet's Lists tab and relabels input rows by stage number.

## Go live (one time)

### 1. Create the CRM's Supabase project

1. Project `indexed-crm` (ref `ycucwzfnoilnuxpqhbsu`, Mumbai) already exists in the Indexed organisation.
2. **SQL Editor** → paste `supabase/crm.sql` → **Run**.
3. **Authentication → Sign In / Providers → Email** → turn **off** "Allow new users to sign up".
4. Sign in as a super admin and add everyone else under **Settings → Team** (see *Team* above).
   The first super admin is added once in the SQL Editor:
   ```sql
   insert into public.crm_roles (user_id, email, role)
   select id, email, 'admin' from auth.users where email = 'karan@joinindexed.com'
   on conflict (user_id) do update set role = excluded.role;
   ```
5. Deploy the team Edge Function: `supabase functions deploy crm-admin` (already deployed to `indexed-crm`).
6. `js/config.js` already points at the CRM project: `ycucwzfnoilnuxpqhbsu`, Mumbai.

### 2. Connect the hourly FP&A copy

1. Generate a random token, for example with `openssl rand -hex 32`.
2. Put it into `supabase/fpa-link-fpa-side.sql` and run that file in the **FP&A** project.
3. Put the same token, plus FP&A's anon key, into `supabase/fpa-link-crm-side.sql` and run that file in the **CRM** project. It schedules the hourly job and runs the first copy straight away.

Never commit the filled-in copies: they contain the token.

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

1. ~~Shared backend~~ and ~~FP&A link~~: done (separate Supabase project, hourly FP&A copy via pg_cron).
2. **MCP server.** Tools like `get_goal`, `list_deals`, `upsert_deal`, `log_activity`, running on Railway with the service key next to `indexed-fpa-mcp`, so Claude and the Indexed brain can read and write.
3. **Inputs automation.** Automate each channel once its source is defined: outbound inboxes, LinkedIn, the Upwork tracker, ads, content analytics.
4. **Weekly digest to Slack.** Goal progress, movement, overdue next steps.
