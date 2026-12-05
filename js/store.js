/* Indexed CRM — storage.
 *
 * Two backends behind one interface:
 *  - "cloud": the CRM's own Supabase project (separate from FP&A; FP&A booked revenue arrives via an hourly copy). One shared row public.crm_data (id = 1) holds the whole
 *    document. Every save is a PATCH conditional on the updated_at we last read, so two people saving at once can't
 *    overwrite each other: the loser re-reads the row, replays its own pending changes on top, and saves again.
 *  - "local": this browser only (no config, or offline demo).
 *
 * Changes go through ops (upsert / remove / setPath / audit) so they can be replayed after a clash.
 */
(function (root) {
  const LKEY = "indexed-crm-v1", SKEY = "crm_session";
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const cfg = root.CRM_CONFIG || {};
  const hasCloud = !!(cfg.supabaseUrl && cfg.anonKey);

  /* ---------- auth (Supabase GoTrue over fetch) ---------- */
  const Auth = {
    token: null, refresh: null, user: null, expiresAt: 0,
    hdr(extra) { return Object.assign({ apikey: cfg.anonKey, Authorization: "Bearer " + (this.token || cfg.anonKey) }, extra || {}); },
    save() { try { localStorage.setItem(SKEY, JSON.stringify({ token: this.token, refresh: this.refresh, expiresAt: this.expiresAt })); } catch (e) {} },
    clear() { this.token = this.refresh = this.user = null; try { localStorage.removeItem(SKEY); } catch (e) {} },
    set(d) { this.token = d.access_token; this.refresh = d.refresh_token; this.expiresAt = Date.now() + ((d.expires_in || 3600) - 60) * 1000; if (d.user) this.user = { id: d.user.id, email: d.user.email }; this.save(); },
    async signIn(email, password) {
      const r = await fetch(cfg.supabaseUrl + "/auth/v1/token?grant_type=password", { method: "POST", headers: { apikey: cfg.anonKey, "Content-Type": "application/json" }, body: JSON.stringify({ email, password }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.access_token) throw new Error(d.error_description || d.msg || "Sign-in failed");
      this.set(d); return this.user;
    },
    async doRefresh() {
      if (!this.refresh) return false;
      const r = await fetch(cfg.supabaseUrl + "/auth/v1/token?grant_type=refresh_token", { method: "POST", headers: { apikey: cfg.anonKey, "Content-Type": "application/json" }, body: JSON.stringify({ refresh_token: this.refresh }) });
      const d = await r.json().catch(() => null);
      if (r.ok && d && d.access_token) { this.set(d); return true; }
      this.clear(); return false;
    },
    async restore() {
      let s = null; try { s = JSON.parse(localStorage.getItem(SKEY) || "null"); } catch (e) {}
      if (!s || !s.refresh) return null;
      this.token = s.token; this.refresh = s.refresh; this.expiresAt = s.expiresAt || 0;
      if (Date.now() > this.expiresAt && !(await this.doRefresh())) return null;
      const r = await this.fetch(cfg.supabaseUrl + "/auth/v1/user");       // who the user is comes from the server
      if (!r.ok) { this.clear(); return null; }
      const u = await r.json(); this.user = { id: u.id, email: u.email }; return this.user;
    },
    async fetch(url, opts) {
      opts = opts || {};
      if (this.refresh && Date.now() > this.expiresAt) await this.doRefresh();
      let r = await fetch(url, Object.assign({}, opts, { headers: this.hdr(opts.headers) }));
      if (r.status === 401 && this.refresh && (await this.doRefresh())) r = await fetch(url, Object.assign({}, opts, { headers: this.hdr(opts.headers) }));
      return r;
    },
    async signOut() { try { await this.fetch(cfg.supabaseUrl + "/auth/v1/logout", { method: "POST" }); } catch (e) {} this.clear(); }
  };

  /* ---------- cloud row ---------- */
  const Cloud = {
    async get(cols) {
      const r = await Auth.fetch(`${cfg.supabaseUrl}/rest/v1/crm_data?id=eq.1&select=${cols || "data,updated_at,updated_by"}`);
      if (r.status === 404) throw new Error("setup");                      // table not created yet
      if (!r.ok) throw new Error("HTTP " + r.status);
      const a = await r.json(); if (!a.length) throw new Error("norow");
      return a[0];
    },
    async put(data, seenAt) {
      const r = await Auth.fetch(`${cfg.supabaseUrl}/rest/v1/crm_data?id=eq.1&updated_at=eq.${encodeURIComponent(seenAt)}&select=updated_at,updated_by`,
        { method: "PATCH", headers: { "Content-Type": "application/json", Prefer: "return=representation" }, body: JSON.stringify({ data }) });
      if (r.status === 401 || r.status === 403) return { status: "denied" };
      if (!r.ok) return { status: "error", msg: "HTTP " + r.status };
      const a = await r.json();
      return a.length ? { status: "ok", row: a[0] } : { status: "clash" };
    },
    async role(userId) {
      const r = await Auth.fetch(`${cfg.supabaseUrl}/rest/v1/crm_roles?user_id=eq.${encodeURIComponent(userId)}&select=role`);
      if (!r.ok) return null; const a = await r.json(); return (a[0] && a[0].role) || null;
    },
    /* Bonus plans: row 0 = shared clawback list; rows 1+ = one plan each. The database only returns the rows this
     * user may read (admins: all; everyone else: their own plan). */
    async bonus() {
      const r = await Auth.fetch(`${cfg.supabaseUrl}/rest/v1/crm_bonus?select=id,email,data&order=id`);
      if (!r.ok) return null; const a = await r.json();
      const shared = a.find(x => x.id === 0);
      return { plans: a.filter(x => x.id > 0 && x.data && x.data.person).map(x => ({ ...x.data, id: x.id, email: x.email || x.data.email || "" })),
        clawbacks: (shared && shared.data && shared.data.clawbacks) || [] };
    },
    async putBonus(b) {
      const rows = [{ id: 0, email: null, data: { clawbacks: b.clawbacks || [] } }, ...(b.plans || []).map(p => ({ id: p.id, email: p.email || null, data: p }))];
      const r = await Auth.fetch(`${cfg.supabaseUrl}/rest/v1/crm_bonus?on_conflict=id`, { method: "POST", headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify(rows) });
      return r.ok;
    },
    /* Team admin (super admins only): Edge Function crm-admin holds the service key, never the browser. */
    async team(action, payload) {
      const r = await Auth.fetch(`${cfg.supabaseUrl}/functions/v1/crm-admin`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(Object.assign({ action }, payload || {})) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || d.message || "HTTP " + r.status);
      return d;
    },
    async claimRefs(n) {
      const r = await Auth.fetch(`${cfg.supabaseUrl}/rest/v1/rpc/crm_claim_refs`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ n }) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    },
    async changePassword(password) {
      const r = await Auth.fetch(`${cfg.supabaseUrl}/auth/v1/user`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.msg || d.error_description || d.message || "HTTP " + r.status);
      return true;
    },
    async booked(year) {
      const r = await Auth.fetch(`${cfg.supabaseUrl}/rest/v1/fpa_booked?select=client,entity,month,amount,synced_at&order=client,month`);
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }
  };

  /* ---------- ops ---------- */
  function applyOp(db, op) {
    if (op.kind === "upsert") { const l = db[op.coll], i = l.findIndex(x => x.id === op.rec.id); if (i >= 0) l[i] = clone(op.rec); else l.push(clone(op.rec)); }
    else if (op.kind === "remove") db[op.coll] = db[op.coll].filter(x => x.id !== op.id);
    else if (op.kind === "setPath") { const ks = op.path.split("."); let o = db; ks.slice(0, -1).forEach(k => o = o[k]); o[ks[ks.length - 1]] = clone(op.value); }
    else if (op.kind === "audit") { db.audit = db.audit || []; db.audit.unshift(op.entry); if (db.audit.length > 2000) db.audit.length = 2000; }
    else if (op.kind === "replace") { Object.keys(db).forEach(k => delete db[k]); Object.assign(db, clone(op.db)); }
    return db;
  }
  const isEmptyDoc = (d) => !d || !d.settings || !Array.isArray(d.deals);

  /* Roles. admin = super admin (everything). sales = everything except Settings. ops = everything except Settings
   * (everyone sees the Scorecard, but only their own bonus plan). Bonus plans are kept out of the shared row (table
   * crm_bonus: admins read all, everyone else only their own), and the database refuses settings changes from anyone but an admin. */
  const ROLE_LABEL = { admin: "Super admin", sales: "Sales", ops: "Operations" };
  /* Scorecard is admin-only for now (Karan to say when Anirban and Ria should see their own). To open it up, add
   * "sales" / "ops" here and restore the own-plan read policy on crm_bonus (see supabase/crm.sql). */
  const SCREENS = { scorecard: ["admin"], setup: ["admin"] };

  const Store = {
    mode: hasCloud ? "cloud" : "local",
    hasCloud, Auth,
    db: null, role: "admin", user: "Karan", email: "",
    status: "idle", statusAt: null, lastBy: "", error: "",
    needsSeed: false, fpaLive: false, fpaError: "",
    _base: null, _seenAt: null, _ops: [], _timer: null, _poll: null, _saving: null,
    listeners: [], statusListeners: [],

    get backend() { return { name: this.mode === "cloud" ? "Indexed Supabase (shared)" : "This browser only" }; },
    canEdit() { return ["admin", "sales", "ops"].includes(this.role); },
    isAdmin() { return this.role === "admin"; },
    canSee(screen) { return !SCREENS[screen] || SCREENS[screen].includes(this.role); },
    roleLabel() { return ROLE_LABEL[this.role] || this.role; },
    bonus: null,
    /* Cloud docs never carry the bonus plan; put back the one this user may see (a blank plan for ops). */
    _hydrate(data) {
      const d = clone(data);
      if (this.mode === "cloud" && d && d.settings) d.settings.bonus = clone(this.bonus || root.SEED.settings.bonus);
      return d;
    },
    _strip(data) {
      if (this.mode === "cloud" && data && data.settings) { const { bonus, ...rest } = data.settings; data.settings = rest; }
      return data;
    },
    async saveBonus(b) {
      if (this.mode !== "cloud") return true;
      if (!this.isAdmin()) return false;
      this.bonus = clone(b);
      const ok = await Cloud.putBonus(b);
      if (!ok) this._setStatus("error", "Bonus plan not saved");
      return ok;
    },
    onChange(f) { this.listeners.push(f); },
    onStatus(f) { this.statusListeners.push(f); },
    _emit() { this.listeners.forEach(f => f(this.db)); },
    _setStatus(s, err) { this.status = s; this.error = err || ""; if (s === "synced") this.statusAt = new Date(); this.statusListeners.forEach(f => f(s)); },
    uid(p) { return (p || "x") + "-" + Math.random().toString(36).slice(2, 9); },

    /* Local mode boot. */
    initLocal() {
      this.mode = "local"; this.role = "admin";
      try { const s = localStorage.getItem(LKEY); this.db = s ? JSON.parse(s) : clone(root.SEED); } catch (e) { this.db = clone(root.SEED); }
      try { this.user = localStorage.getItem(LKEY + ":user") || "Karan"; } catch (e) {}
      this._setStatus("local");
      return this.db;
    },
    /* Cloud boot after sign-in. Returns "ok" | "norole" | "setup" | "error". */
    async initCloud() {
      this.mode = "cloud"; this.email = Auth.user.email;
      this.user = this.nameFor(this.email);
      try {
        this.role = await Cloud.role(Auth.user.id);
        if (!this.role) return "norole";
        this.bonus = await Cloud.bonus();
        const row = await Cloud.get();
        this._seenAt = row.updated_at; this.lastBy = row.updated_by;
        this.needsSeed = isEmptyDoc(row.data);
        this._base = this.needsSeed ? clone(root.SEED) : row.data;
        this.db = this._hydrate(this._base);
        this._setStatus(this.needsSeed ? "empty" : "synced");
        this.refreshFpa();
        this._poll = setInterval(() => this.pull(), 20000);
        document.addEventListener("visibilitychange", () => { if (!document.hidden) this.pull(); });
        return "ok";
      } catch (e) { this.error = e.message; return e.message === "setup" || e.message === "norow" ? "setup" : "error"; }
    },
    nameFor(email) {
      const local = (email || "").split("@")[0];
      const hit = (this.db && this.db.settings ? this.db.settings.sourcers : root.SEED.settings.sourcers).find(s => s.toLowerCase() === local.toLowerCase());
      return hit || (local ? local[0].toUpperCase() + local.slice(1) : "Unknown");
    },
    setUser(u) { this.user = u; try { localStorage.setItem(LKEY + ":user", u); } catch (e) {} },

    /* ---------- live FP&A ---------- */
    async refreshFpa() {
      if (this.mode !== "cloud" || !this.db) return;
      try {
        const rows = await Cloud.booked(this.db.settings.goalYear);
        const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
        const accts = this.db.accounts.map(a => ({ id: a.id, keys: [a.fpaClient, a.name].filter(Boolean).map(norm) }));
        const last = rows.reduce((m, r) => r.synced_at > m ? r.synced_at : m, "");
        this.db.fpa = {
          live: true, syncedAt: last ? last.slice(0, 10) : "", syncedAtFull: last, source: "Indexed FP&A AR pipeline, copied hourly",
          rows: rows.map(r => { const k = norm(r.client), a = accts.find(x => x.keys.includes(k)); return { accountId: a ? a.id : null, client: r.client, entity: r.entity, month: r.month, amount: Number(r.amount) || 0 }; })
        };
        this.fpaLive = rows.length > 0; this.fpaError = rows.length ? "" : "No FP&A data yet. The hourly sync (Supabase pg_cron job crm-sync-fpa) has not run; check crm_private.sync_log.";
      } catch (e) { this.fpaLive = false; this.fpaError = e.message; }
      this._emit();
    },

    /* ---------- changes ---------- */
    _guard(admin) {
      if (admin ? !this.isAdmin() : !this.canEdit()) { this._setStatus(this.status, admin ? "Only admins can change this." : "View-only access."); return false; }
      return true;
    },
    _do(op) { applyOp(this.db, op); this._ops.push(op); this.persist(); },
    log(entity, id, action, detail) {
      this._do({ kind: "audit", entry: { at: new Date().toISOString(), by: this.user, email: this.email, entity, id, action, detail: detail || "" } });
    },
    upsert(coll, rec, label) {
      if (!this._guard()) return false;
      const before = this.db[coll].find(r => r.id === rec.id);
      this._do({ kind: "upsert", coll, rec: clone(rec) });
      if (before) {
        const show = (v) => Array.isArray(v) ? v.length + " item(s)" : (v && typeof v === "object") ? "…" : (v ?? "—");
        const changes = Object.keys(rec).filter(k => JSON.stringify(before[k]) !== JSON.stringify(rec[k])).map(k => `${k}: ${show(before[k])} → ${show(rec[k])}`);
        if (changes.length) this.log(coll, rec.id, "update", (label || rec.name || rec.id) + " · " + changes.join("; "));
      } else this.log(coll, rec.id, "create", label || rec.name || rec.id);
      return true;
    },
    remove(coll, id) {
      if (!this._guard()) return false;
      const r = this.db[coll].find(x => x.id === id);
      this._do({ kind: "remove", coll, id }); this.log(coll, id, "delete", r ? (r.name || id) : id); return true;
    },
    setPath(path, value, label, adminOnly) {
      if (!this._guard(adminOnly)) return false;
      this._do({ kind: "setPath", path, value }); if (label) this.log(path.split(".")[0], "-", "update", label); return true;
    },
    reset() { if (!this._guard(true)) return; this._do({ kind: "replace", db: root.SEED }); this.saveBonus(root.SEED.settings.bonus); this.log("system", "-", "reset", "Reset to starting data"); this.needsSeed = false; this.refreshFpa(); },
    seed() { return this.reset(); },
    export() { return JSON.stringify(this.db, null, 2); },
    import(json) { if (!this._guard(true)) return; const d = JSON.parse(json); if (isEmptyDoc(d)) throw new Error("Not an Indexed CRM export"); if (d.settings.bonus && d.settings.bonus.retention) this.saveBonus(d.settings.bonus); else d.settings.bonus = clone(this.db.settings.bonus); this._do({ kind: "replace", db: d }); this.log("system", "-", "import", "Data imported"); this.needsSeed = false; this.refreshFpa(); },

    /* ---------- save / sync ---------- */
    persist() {
      if (this.mode === "local") { try { localStorage.setItem(LKEY, JSON.stringify(this.db)); } catch (e) {} return; }
      this._setStatus("saving");
      clearTimeout(this._timer); this._timer = setTimeout(() => this.flush(), 500);
    },
    async flush() {
      if (this.mode !== "cloud" || !this._ops.length) return;
      if (this._saving) { await this._saving; return this.flush(); }
      this._saving = (async () => {
        for (let attempt = 0; attempt < 4 && this._ops.length; attempt++) {
          const sending = this._ops.length, data = this._strip(clone(this.db));
          if (data.fpa && data.fpa.live) data.fpa = { live: false, syncedAt: data.fpa.syncedAt, source: "Snapshot of live FP&A", rows: data.fpa.rows.filter(r => r.accountId).map(({ accountId, month, amount }) => ({ accountId, month, amount })) };
          let res;
          try { res = await Cloud.put(data, this._seenAt); } catch (e) { res = { status: "error", msg: "Offline" }; }
          if (res.status === "ok") {
            this._seenAt = res.row.updated_at; this.lastBy = res.row.updated_by;
            this._base = data; this._ops = this._ops.slice(sending);
            if (!this._ops.length) this._setStatus("synced");
            continue;
          }
          if (res.status === "clash") {                                     // someone saved first: rebase and retry
            const row = await Cloud.get();
            const fpa = this.db.fpa;
            this._seenAt = row.updated_at; this.lastBy = row.updated_by; this._base = row.data;
            this.db = this._ops.reduce((d, op) => applyOp(d, op), this._hydrate(isEmptyDoc(row.data) ? root.SEED : row.data));
            if (fpa && fpa.live) this.db.fpa = fpa;
            this._emit(); continue;
          }
          this._setStatus("error", res.status === "denied" ? "Your role can't save changes." : (res.msg || "Save failed") + " — retrying");
          if (res.status !== "denied") setTimeout(() => this.flush(), 5000);
          return;
        }
      })();
      await this._saving; this._saving = null;
    },
    /* Pick up other people's changes. */
    async pull() {
      if (this.mode !== "cloud" || this._ops.length || this._saving) return;
      try {
        const head = await Cloud.get("updated_at,updated_by");
        if (head.updated_at === this._seenAt) return;
        const row = await Cloud.get();
        const fpa = this.db.fpa;
        this._seenAt = row.updated_at; this.lastBy = row.updated_by; this._base = row.data;
        this.needsSeed = isEmptyDoc(row.data);
        { const b = await Cloud.bonus(); if (b) this.bonus = b; }
        this.db = this._hydrate(this.needsSeed ? root.SEED : row.data);
        if (fpa && fpa.live) this.db.fpa = fpa;
        this._setStatus(this.needsSeed ? "empty" : "synced");
        this._emit();
        if (row.updated_by && row.updated_by !== this.email && root.CRMToast) root.CRMToast("Updated by " + row.updated_by);
      } catch (e) { /* stay quiet; next poll retries */ }
    },
    team(action, payload) { if (!this.isAdmin() || this.mode !== "cloud") return Promise.reject(new Error("Only a super admin can manage the team.")); return Cloud.team(action, payload); },
    changePassword(pw) { return Cloud.changePassword(pw); },
    /* Deal IDs (Indexed-001, …) come from one counter shared with the Google Sheet sync, so they never collide. */
    async claimRef() {
      if (this.mode === "cloud") return (await Cloud.claimRefs(1))[0];
      const n = Math.max(0, ...this.db.deals.map(d => { const m = String(d.ref || "").match(/^Indexed-(\d+)$/); return m ? +m[1] : 0; }));
      return "Indexed-" + String(n + 1).padStart(3, "0");
    },
    /* Give a saved deal its ID if it has none yet. */
    ensureRef(dealId) {
      const d = this.db.deals.find(x => x.id === dealId);
      if (!d || d.ref || !this.canEdit()) return;
      this.claimRef().then(ref => { const cur = this.db.deals.find(x => x.id === dealId); if (cur && !cur.ref) { this._do({ kind: "upsert", coll: "deals", rec: { ...cur, ref } }); this._emit(); } })
        .catch(e => this._setStatus(this.status, "Couldn't get a Deal ID: " + e.message));
    },
    async signOut() { clearInterval(this._poll); await this.flush(); await Auth.signOut(); location.reload(); }
  };

  root.Store = Store;
  root.__crmApplyOp = applyOp;
})(window);
