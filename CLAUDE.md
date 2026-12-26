# Working on the Indexed CRM

## Keep Ria's pipeline handbook and skill in step with every change
`handbook/pipeline-handbook.md` is the operations handbook for the pipeline sheet and the CRM. It is the single source for:
- the Word handbook, `handbook/dist/Indexed Pipeline - Handbook.docx` (Drive copy: file id `1aG68PKSwXh85d-mXxNJk6fg9X-uXMkp_`), and
- the Claude skill `indexed-pipeline-ops` (`handbook/skill/`, zipped to `handbook/dist/indexed-pipeline-ops.zip`; Drive copy: file id `1O8OZ1PPDvwsLSnsDbLP-lfNdsqYZI1Og`).

**Whenever a change affects how someone maintains the pipeline**, update the handbook in the same change. That includes:
sheet columns, tabs, menus, validation or formatting (`sheets/pipeline-sync.gs`); sync behaviour (`supabase/functions/crm-sheet-sync`);
stages, deal types, channels, people or the goal year; CRM screens, fields, roles or permissions (`js/`); definitions in the Glossary;
and any new rule agreed with Karan (e.g. when to add a deal, who pushes, FP&A handling).

Then:
1. Bump the version line at the end of the handbook (date + nothing else).
2. Run `node handbook/build.js` and commit the rebuilt files in `handbook/`.
3. Replace both Drive copies (the Drive connector can't overwrite a file: upload new copies to the same folder, trash the old ones, share with ria@joinindexed.com as viewer, and update the ids here), then tell Karan the handbook changed and Ria re-uploads the skill zip (the skill also reads the latest handbook from GitHub when it can).

Write the handbook for a non-technical reader: plain steps, exact column, stage and menu names, no code or table names.
Never put tokens, passwords, keys or client revenue figures in it: the repository is public.

## Other standing rules
- Never write to the FP&A tool. Only Karan reviews and pushes changes into FP&A.
- Never commit the sheet sync token or any filled-in FP&A link SQL.
- main is protected: changes go in through a pull request unless pushed by an admin.
