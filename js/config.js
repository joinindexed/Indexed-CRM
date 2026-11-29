/* Indexed CRM — backend config.
 * Same Supabase project as the Indexed FP&A portal, so people sign in with their FP&A login.
 * The anon key is public by design (it is already in the FP&A portal's public index.html); access is enforced
 * by row-level security in supabase/crm.sql. Never put the service_role key here.
 * Set both to "" to run in local (this-browser) mode.
 */
window.CRM_CONFIG = {
  supabaseUrl: "https://njtrqjcrqjzmspowkzax.supabase.co",
  anonKey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im5qdHJxamNycWp6bXNwb3dremF4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzk1NDE1ODIsImV4cCI6MjA5NTExNzU4Mn0.GcXzmobxg5XxuJ7DVDGMqMJfuRQzvuZa91TjxxWKMrM"
};
