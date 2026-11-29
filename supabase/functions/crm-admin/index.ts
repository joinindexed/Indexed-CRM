// Indexed CRM: team admin. Lets a super admin manage CRM logins from Settings → Team without the SQL editor.
//
// Creating and deleting logins needs the service key, which must never reach the browser, so it runs here.
// Every call must carry the caller's own CRM session token; the caller must be an `admin` in crm_roles.
//
// Actions (POST JSON { action, ... }):
//   list                                   → { members: [{ id, email, role, created_at, last_sign_in_at }] }
//   add            { email, role }         → { id, password? }   creates the login (or reuses it) and sets the role
//   set_role       { user_id, role }       → { ok }
//   reset_password { user_id }             → { password }
//   remove         { user_id }             → { ok }              removes the CRM role and deletes the login
//
// Deploy: supabase functions deploy crm-admin   (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set by Supabase)
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const ROLES = ["admin", "sales", "ops"];
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

// 16 characters, no look-alikes (0/O, 1/l/I).
function newPassword() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  const { data: who } = await sb.auth.getUser(jwt);
  const me = who?.user;
  if (!me) return json({ error: "Sign in again." }, 401);
  const { data: myRole } = await sb.from("crm_roles").select("role").eq("user_id", me.id).maybeSingle();
  if (myRole?.role !== "admin") return json({ error: "Only a super admin can manage the team." }, 403);

  let body: Record<string, string>;
  try { body = await req.json(); } catch { return json({ error: "Bad request" }, 400); }
  const { action } = body;
  const notSelf = (id: string) => id && id !== me.id;

  try {
    if (action === "list") {
      const { data: users, error } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (error) throw error;
      const { data: roles } = await sb.from("crm_roles").select("user_id, role");
      const roleOf = new Map((roles || []).map((r) => [r.user_id, r.role]));
      const members = users.users.map((u) => ({
        id: u.id, email: u.email, role: roleOf.get(u.id) || null,
        created_at: u.created_at, last_sign_in_at: u.last_sign_in_at || null, you: u.id === me.id,
      })).sort((a, b) => (a.email || "").localeCompare(b.email || ""));
      return json({ members });
    }

    if (action === "add") {
      const email = String(body.email || "").trim().toLowerCase();
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: "Enter a valid email." }, 400);
      if (!ROLES.includes(body.role)) return json({ error: "Pick a role." }, 400);
      const password = newPassword();
      let id: string, created = true;
      const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
      if (error) {
        // Login already exists: just (re)grant the role, keep their password.
        const { data: list } = await sb.auth.admin.listUsers({ page: 1, perPage: 1000 });
        const existing = list?.users.find((u) => (u.email || "").toLowerCase() === email);
        if (!existing) throw error;
        id = existing.id; created = false;
      } else id = data.user.id;
      const { error: rErr } = await sb.from("crm_roles").upsert({ user_id: id, email, role: body.role }, { onConflict: "user_id" });
      if (rErr) throw rErr;
      return json({ id, password: created ? password : null });
    }

    if (action === "set_role") {
      if (!notSelf(body.user_id)) return json({ error: "You can't change your own role." }, 400);
      if (!ROLES.includes(body.role)) return json({ error: "Pick a role." }, 400);
      const { data: u, error } = await sb.auth.admin.getUserById(body.user_id);
      if (error || !u.user) return json({ error: "No such login." }, 404);
      const { error: rErr } = await sb.from("crm_roles").upsert({ user_id: u.user.id, email: u.user.email, role: body.role }, { onConflict: "user_id" });
      if (rErr) throw rErr;
      return json({ ok: true });
    }

    if (action === "reset_password") {
      const password = newPassword();
      const { error } = await sb.auth.admin.updateUserById(body.user_id, { password });
      if (error) throw error;
      return json({ password });
    }

    if (action === "remove") {
      if (!notSelf(body.user_id)) return json({ error: "You can't remove yourself." }, 400);
      await sb.from("crm_roles").delete().eq("user_id", body.user_id);
      const { error } = await sb.auth.admin.deleteUser(body.user_id);
      if (error) throw error;
      return json({ ok: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message || String(e) }, 500);
  }
});
