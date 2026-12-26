# Working on the Indexed CRM

## Keep Ria's pipeline handbook and skill in step with every change
`handbook/pipeline-handbook.md` is the operations handbook for the pipeline sheet and the CRM. It is the single source for:
- the Word handbook, `handbook/dist/Indexed Pipeline - Handbook.docx` (also kept in Google Drive), and
- the Claude skill `indexed-pipeline-ops` (`handbook/skill/`, zipped to `handbook/dist/indexed-pipeline-ops.zip`).

**Whenever a change affects how someone maintains the pipeline**, update the handbook in the same change. That includes:
sheet columns, tabs, menus, validation or formatting (`sheets/pipeline-sync.gs`); sync behaviour (`supabase/functions/crm-sheet-sync`);
stages, deal types, channels, people or the goal year; CRM screens, fields, roles or permissions (`js/`); definitions in the Glossary;
and any new rule agreed with Karan (e.g. when to add a deal, who pushes, FP&A handling).

Then:
1. Bump the version line at the end of the handbook (date + nothing else).
2. Run `node handbook/build.js` and commit the rebuilt files in `handbook/`.
3. Tell Karan the handbook changed, so the Drive copy is replaced and Ria re-uploads the skill zip (the skill also reads the latest handbook from GitHub when it can).

Write the handbook for a non-technical reader: plain steps, exact column, stage and menu names, no code or table names.
Never put tokens, passwords, keys or client revenue figures in it: the repository is public.

## Other standing rules
- Never write to the FP&A tool. Only Karan reviews and pushes changes into FP&A.
- Never commit the sheet sync token or any filled-in FP&A link SQL.
- main is protected: changes go in through a pull request unless pushed by an admin.
