# Working on the Indexed CRM

## Keep Ria's pipeline handbook and skill in step with every change
`handbook/pipeline-handbook.md` is the operations handbook for the pipeline sheet and the CRM. It is the single source for:
- the shared **Google Doc** "Indexed Pipeline - Handbook" (id `19tsZgHQSWC7sKZzie4D-fz6SJFaiLgF0h9IMe689NHM`, https://docs.google.com/document/d/19tsZgHQSWC7sKZzie4D-fz6SJFaiLgF0h9IMe689NHM/edit, shared with Ria, Anjan and Anirban as editors), plus a Word build at `handbook/dist/Indexed Pipeline - Handbook.docx`, and
- the Claude skill `indexed-pipeline-ops` (`handbook/skill/`, zipped to `handbook/dist/indexed-pipeline-ops.zip`; Drive copy: file id `1O8OZ1PPDvwsLSnsDbLP-lfNdsqYZI1Og`).

**Whenever a change affects how someone maintains the pipeline**, update the handbook in the same change. That includes:
sheet columns, tabs, menus, validation or formatting (`sheets/pipeline-sync.gs`); sync behaviour (`supabase/functions/crm-sheet-sync`);
stages, deal types, channels, people or the goal year; CRM screens, fields, roles or permissions (`js/`); definitions in the Glossary;
and any new rule agreed with Karan (e.g. when to add a deal, who pushes, FP&A handling).

Then:
1. Bump the version line at the end of the handbook (date + nothing else).
2. Run `node handbook/build.js` and commit the rebuilt files in `handbook/`.
3. **Edit the Google Doc in place** with the Google Docs tools (replace text, insert rows, etc.). **Never delete, trash, replace or re-upload it**: it is shared and its link must not change (Karan's instruction). Before editing, read the Doc and copy into the markdown any edits people made there directly, so the source and the Doc stay identical. The skill zip on Drive (`1O8OZ1PPDvwsLSnsDbLP-lfNdsqYZI1Og`) can't be overwritten; the skill reads the latest handbook from GitHub, so only send Ria a new zip after a big change. Then tell Karan what changed.

Write the handbook for a non-technical reader: plain steps, exact column, stage and menu names, no code or table names.
Never put tokens, passwords, keys or client revenue figures in it: the repository is public.

## Other standing rules
- Never write to the FP&A tool. Only Karan reviews and pushes changes into FP&A.
- Never commit the sheet sync token or any filled-in FP&A link SQL.
- main is protected: changes go in through a pull request unless pushed by an admin.
