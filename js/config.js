/* Indexed CRM — backend config: the CRM's OWN Supabase project (not FP&A).
 * Fill these from Supabase > Project Settings > API: "Project URL" and the "anon public" key.
 * The anon key is public by design; access is enforced by row-level security in supabase/crm.sql.
 * NEVER put the service_role key here (it goes only in GitHub Actions secrets for the FP&A sync).
 * Leave both empty to run in local (this-browser) mode.
 */
window.CRM_CONFIG = {
  supabaseUrl: "",
  anonKey: ""
};
