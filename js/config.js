/* Indexed CRM — backend config: the CRM's OWN Supabase project (not FP&A).
 * Fill these from Supabase > Project Settings > API: "Project URL" and the "anon public" key.
 * The anon key is public by design; access is enforced by row-level security in supabase/crm.sql.
 * NEVER put a service_role key here.
 * Leave both empty to run in local (this-browser) mode.
 */
window.CRM_CONFIG = {
  supabaseUrl: "https://ycucwzfnoilnuxpqhbsu.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InljdWN3emZub2lsbnV4cHFoYnN1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NDg2NjEsImV4cCI6MjExMTUyNDY2MX0.JWue9lOpSE-m74mluB5XSEMfRWgWIOx0ViYz9AVtO7U"
};
