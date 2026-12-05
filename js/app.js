/* Indexed CRM — UI */
(function () {
  const C = window.CRM, S = window.Store;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const f = C.fmt, fk = (n) => C.fmt(n, { compact: true });
  const db = () => S.db;
  const acct = (id) => db().accounts.find(a => a.id === id) || { name: "—", id };
  const today = () => C.today();
  const fdate = (s) => s ? new Date(s + "T00:00:00Z").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "2-digit", timeZone: "UTC" }) : "—";

  const ui = { pipeView: "table", pipeFilter: { q: "", type: "", channel: "", sourcer: "", status: "open" }, sort: { key: "inYear", dir: -1 }, acctQ: "", acctFilter: { status: "", icp: "", owner: "", entity: "" } };

  /* ---------- helpers ---------- */
  function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 2200); }
  function stat(label, value, sub, hero) { return `<div class="stat"><div class="label">${esc(label)}</div><div class="value ${hero ? "hero" : ""}">${value}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</div>`; }
  function stageTag(d) {
    const s = C.stage(db(), d.stage);
    const cls = d.stage === 6 ? "good" : d.stage === 7 ? "poor" : d.stage >= 4 ? "teal" : "mute";
    return `<span class="tag"><span class="dot ${cls}"></span>${d.stage} · ${esc(s.name)}</span>`;
  }
  function typeTag(t) { return `<span class="tag">${esc(t)}</span>`; }
  function opts(list, sel, blank) { return (blank != null ? `<option value="">${esc(blank)}</option>` : "") + list.map(o => { const v = typeof o === "object" ? o.v : o, l = typeof o === "object" ? o.l : o; return `<option value="${esc(v)}" ${String(v) === String(sel ?? "") ? "selected" : ""}>${esc(l)}</option>`; }).join(""); }
  function nextStepCell(d) {
    if (!C.isOpen(d)) return `<span class="dim">—</span>`;
    if (!d.nextStep) return `<span class="tag"><span class="dot warn"></span>No next step</span>`;
    const late = d.nextStepDate && d.nextStepDate < today();
    return `<div style="max-width:260px">${esc(d.nextStep)}</div><div class="note">${late ? `<span style="color:var(--poor)">Overdue · ${fdate(d.nextStepDate)}</span>` : fdate(d.nextStepDate)}</div>`;
  }

  /* ---------- router ---------- */
  const routes = {
    "": viewCommand, "pipeline": viewPipeline, "accounts": viewAccounts, "account": viewAccount,
    "scorecard": viewScorecard, "inputs": viewInputs, "glossary": viewGlossary, "analytics": viewAnalytics, "setup": viewSettings
  };
  function render() {
    const h = location.hash.replace(/^#\/?/, "");
    let path = h, arg;
    if (h.startsWith("account-")) { path = "account"; arg = h.slice(8); }
    if (path === "settings") path = "setup";
    if (!S.canSee(path)) { path = ""; if (h) history.replaceState(null, "", "#"); }
    const view = routes[path] || viewCommand;
    $$(".nav a").forEach(a => a.classList.toggle("active", a.dataset.r === (path === "account" ? "accounts" : path)));
    $("#main").innerHTML = view(arg);
    bind[path === "" ? "command" : path] && bind[path === "" ? "command" : path](arg);
    window.scrollTo(0, 0);
  }

  /* ---------- 1. Command Centre ---------- */
  function viewCommand() {
    const d = db(), g = C.goal(d), y = d.settings.goalYear;
    const fc = C.forecastByCat(d), radar = C.renewalRadar(d), stale = C.staleDeals(d), autos = C.autoRenewals(d);
    const w = (x) => Math.max(0, Math.min(100, x / g.goal * 100));
    const bBooked = w(g.booked.fpa), bPend = w(g.booked.wonPending);
    const plans = S.canSee("scorecard") ? C.plans(d) : [];
    const covCls = g.coverageRaw >= 2 ? "good" : g.coverageRaw >= 1 ? "warn" : "poor";
    return `
    <div class="page-head"><div><div class="eyebrow">Command Centre</div><h1>${y} revenue goal</h1><p>GAAP revenue ${y} = revenue recognised in ${y}, from FP&A invoices by service month (copied ${fdate(d.fpa.syncedAt)}). Pipeline is valued on ${y} revenue only. Definitions: <a href="#glossary">Glossary</a>.</p></div>
      <div><button class="btn" data-act="new-deal">Add deal →</button></div></div>

    ${S.needsSeed ? `<div class="warnbox" style="margin-bottom:16px;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><span>The shared CRM is empty. ${S.isAdmin() ? "Import the starting-data file in Settings, or start from a blank template." : "An admin needs to load the starting data."}</span>${S.isAdmin() ? `<span style="display:flex;gap:8px"><a class="btn ghost sm" href="#setup">Import in Settings →</a><button class="btn sm" data-act="seed">Start blank</button></span>` : ""}</div>` : ""}
    <div class="panel accent goal">
      <div class="goal-top">
        <div><div class="eyebrow">GAAP revenue ${y}</div><div class="goal-num num"><span class="teal">${fk(g.booked.total)}</span> <span class="of">/ ${fk(g.goal)}</span></div></div>
        <div style="text-align:right"><div class="eyebrow">To go</div><div class="goal-num num" style="font-size:40px">${fk(g.gap)}</div></div>
      </div>
      <div class="bar"><span class="b-booked" style="width:${bBooked}%"></span><span class="b-pending" style="left:${bBooked}%;width:${bPend}%"></span></div>
      <div class="legend"><span><i style="background:var(--teal)"></i>In FP&A ${f(g.booked.fpa)}</span><span><i style="background:var(--teal);opacity:.55"></i>Won, not yet in FP&A ${f(g.booked.wonPending)}</span><span class="dim">Open pipeline ${f(g.pipeline.raw)} (${y} value, not yet won)</span><span class="spacer"></span><span>${C.pct(g.pct)} of goal</span></div>
    </div>

    <div class="section"><div class="eyebrow">Key numbers</div>
      <div class="grid g4">
        ${(() => { const paying = d.accounts.filter(a => a.status === "Active" && (+a.mrr || 0) > 0), mrr = paying.reduce((s, a) => s + (+a.mrr || 0), 0), cr = C.contractedRemaining(d);
          return stat("GAAP revenue " + y, f(g.booked.total), `Recognised in ${y} · ${C.pct(g.pct)} of ${fk(g.goal)}`, true)
            + stat("Gap to goal " + y, f(g.gap), `${fk(g.goal)} goal minus GAAP revenue ${y}`)
            + stat("MRR today", f(mrr), `${paying.length} paying clients`, true)
            + stat("ARR (MRR × 12)", f(mrr * 12), "Today's MRR over a year, if nothing changes")
            + stat("Contracted revenue", f(cr.total), `Still to bill on signed contracts · ${cr.clients} active clients`)
            + stat("Open renewal pipeline", f(g.pipeline.renewal.raw), `${g.pipeline.renewal.n} open deal${g.pipeline.renewal.n === 1 ? "" : "s"} · ${y} value`)
            + stat("Open upsell / expansion pipeline", f(g.pipeline.expansion.raw), `${g.pipeline.expansion.n} open deal${g.pipeline.expansion.n === 1 ? "" : "s"} · ${y} value`)
            + stat("Open new business pipeline", f(g.pipeline.newbiz.raw), `${g.pipeline.newbiz.n} open deal${g.pipeline.newbiz.n === 1 ? "" : "s"} · ${y} value`); })()}
      </div></div>

    <div class="section grid ${plans.length ? "g2" : ""}">
      <div class="panel"><div class="eyebrow">Forecast categories · ${y} revenue</div>
        ${["Commit", "Best case", "Pipeline"].map(k => `<div class="list-row"><div><b>${k}</b> <span class="note">${k === "Commit" ? "Stage 5" : k === "Best case" ? "Stage 4" : "Stages 1–3"}</span></div><div class="num" style="min-width:200px"><div class="hbar ${k === "Commit" ? "" : "white"}"><span style="width:${Math.min(100, fc[k] / Math.max(1, g.gap) * 100)}%"></span></div><div style="text-align:right;font-weight:700">${f(fc[k])}</div></div></div>`).join("")}
      </div>
      ${plans.length ? `<div class="panel"><div class="eyebrow">Bonus ${esc(String(plans[0].year))} · earned so far</div>
        ${plans.map(p => { const r = C.planBonus(d, p); return `<div class="list-row"><div><b>${esc(p.person)}</b><div class="note">${r.ret.enabled ? `Retention ${C.pct(r.ret.ratio)}${r.ret.target ? " → " + f(r.ret.payout) : ""} · ` : ""}Growth ${f(r.growth)} of ${f(r.growthTarget)} target</div></div><div class="num" style="font-weight:800;font-size:18px">${f(r.total)}</div></div>`; }).join("")}
        <div style="margin-top:8px"><a href="#scorecard">Open scorecard →</a></div>
      </div>` : ""}
    </div>

    <div class="section grid g2">
      <div class="panel"><div class="eyebrow">Renewal radar · next ${d.settings.renewalRadarDays} days</div>
        ${radar.length ? radar.map(r => `<div class="list-row"><div><a href="#account-${r.account.id}"><b>${esc(r.account.name)}</b></a><div class="note">${f(r.account.mrr)}/mo · ${r.ar ? (r.ar.renewed ? "current term ends " : "ends ") + fdate(r.ar.periodEnd) + (r.ar.monthly ? " · then rolls monthly" : " · auto-renews " + r.ar.term + " mo") : "ends " + fdate(r.account.contractEnd)}</div></div><div style="text-align:right">${r.deal ? stageTag(r.deal) : `<span class="tag"><span class="dot poor"></span>No renewal deal</span>`}<div class="note" style="color:${r.days < 0 ? "var(--poor)" : r.days < 30 ? "var(--warn)" : "var(--text-2)"}">${r.days < 0 ? Math.abs(r.days) + " days past end" : r.days + " days left"}</div></div></div>`).join("") : `<div class="empty">No contracts ending in the window.</div>`}
      </div>
      <div class="panel"><div class="eyebrow">Needs attention · ${stale.length} deals${autos.length ? " · " + autos.length + " auto-renewal" + (autos.length > 1 ? "s" : "") : ""}</div>
        ${autos.map(r => `<div class="list-row"><div><a href="#account-${r.account.id}"><b>${esc(r.account.name)}</b></a> <span class="tag"><span class="dot warn"></span>${r.monthly ? "Goes month-to-month" : "Auto-renews"}</span><div class="note">${esc(C.renewalText(r, fdate))}. <b style="color:${r.daysToNotice < 0 ? "var(--text-2)" : r.daysToNotice <= 7 ? "var(--poor)" : "var(--warn)"}">${r.daysToNotice < 0 ? "Notice window passed" : r.daysToNotice + " days to the notice date"}</b>. Not counted as contracted until signed.</div></div><div class="num">${f(r.account.mrr)}/mo</div></div>`).join("")}
        ${stale.length ? stale.slice(0, 8).map(dl => `<div class="list-row click" data-deal="${dl.id}" style="cursor:pointer"><div><b>${esc(dl.name)}</b><div class="note">${esc(dl.owner || "")} · ${dl.nextStep ? "Next step overdue " + fdate(dl.nextStepDate) : "No next step set"}</div></div><div class="num">${fk(C.inYear(dl, y))}</div></div>`).join("") : (autos.length ? "" : `<div class="empty">Every open deal has a current next step.</div>`)}
      </div>
    </div>

    <div class="section"><div class="page-head" style="margin-bottom:12px"><div><div class="eyebrow">Live pipeline</div><h2 style="margin:0">Open deals by ${y} value</h2></div><a href="#pipeline">Full pipeline →</a></div>
      ${pipelineTable(d.deals.filter(C.isOpen).sort((a, b) => C.inYear(b, y) - C.inYear(a, y)).slice(0, 12), true)}
    </div>`;
  }

  function pipelineTable(rows, compact) {
    const y = db().settings.goalYear;
    if (!rows.length) return `<div class="panel empty">No deals match.</div>`;
    const tot = rows.reduce((a, d) => a + C.inYear(d, y), 0), totW = rows.reduce((a, d) => a + C.inYear(d, y) * C.stage(db(), d.stage).prob, 0);
    const th = (k, l, r) => `<th class="${r ? "r" : ""}" data-sort="${k}">${l}${ui.sort.key === k ? (ui.sort.dir > 0 ? " ↑" : " ↓") : ""}</th>`;
    return `<div class="table-wrap"><table class="pipe"><thead><tr>
      ${th("ref", "Deal ID")}${th("account", "Client")}${th("type", "Type")}${th("existing", "New / existing")}${th("channel", "Channel")}${th("sourcer", "Sourcer")}${th("owner", "Owner")}${th("stage", "Stage")}
      ${th("mrr", "MRR", 1)}${th("tcv", "Contract value", 1)}${th("inYear", y + " value", 1)}${compact ? "" : th("weighted", "Weighted", 1)}${compact ? "" : th("close", "Close")}${compact ? "" : th("next", "Next step")}
    </tr></thead><tbody>${rows.map(d => {
      const a = acct(d.accountId), iy = C.inYear(d, y);
      return `<tr class="click" data-deal="${d.id}">
        <td class="num note">${esc(d.ref || "—")}</td>
        <td class="client"><b>${esc(a.name)}</b><div class="note">${esc(d.name.replace(a.name, "").replace(/^\s*[—-]\s*/, "") || d.name)}</div></td>
        <td>${typeTag(d.type)}</td><td>${d.type === "New" ? "New" : "Existing"}</td><td>${esc(d.channel)}</td><td>${esc(d.sourcer)}</td><td>${esc(d.owner || "")}</td><td>${stageTag(d)}</td>
        <td class="r num">${d.mrr ? f(d.mrr) : (d.oneTime ? `<span class="note">one-time</span>` : "—")}</td><td class="r num">${f(C.tcv(d))}</td>
        <td class="r num"><b>${f(iy)}</b></td>${compact ? "" : `<td class="r num">${f(iy * C.stage(db(), d.stage).prob)}</td>`}
        ${compact ? "" : `<td>${fdate(d.closeDate)}</td><td class="next">${nextStepCell(d)}</td>`}
      </tr>`;
    }).join("")}</tbody><tfoot><tr><td colspan="10">${rows.length} deals</td><td class="r num">${f(tot)}</td>${compact ? "" : `<td class="r num">${f(totW)}</td><td></td><td></td>`}</tr></tfoot></table></div>`;
  }

  /* ---------- 2. Pipeline ---------- */
  function filteredDeals() {
    const d = db(), p = ui.pipeFilter, y = d.settings.goalYear, q = p.q.toLowerCase();
    let rows = d.deals.filter(dl =>
      (!p.type || dl.type === p.type) && (!p.channel || dl.channel === p.channel) && (!p.sourcer || dl.sourcer === p.sourcer) &&
      (p.status === "all" || (p.status === "open" ? C.isOpen(dl) : p.status === "won" ? dl.stage === 6 : dl.stage === 7)) &&
      (!q || (dl.name + " " + acct(dl.accountId).name + " " + (dl.notes || "")).toLowerCase().includes(q)));
    const key = {
      ref: dl => { const m = String(dl.ref || "").match(/(\d+)$/); return m ? +m[1] : ""; }, owner: dl => dl.owner || "", next: dl => C.isOpen(dl) ? (dl.nextStepDate || "") : "",
      account: dl => acct(dl.accountId).name, type: dl => dl.type, existing: dl => dl.type === "New" ? 0 : 1, channel: dl => dl.channel, sourcer: dl => dl.sourcer,
      stage: dl => dl.stage, mrr: dl => +dl.mrr || 0, tcv: C.tcv, inYear: dl => C.inYear(dl, y), weighted: dl => C.inYear(dl, y) * C.stage(d, dl.stage).prob, close: dl => dl.closeDate || ""
    }[ui.sort.key] || (dl => C.inYear(dl, y));
    const blank = (v) => v === "" || v == null;
    rows.sort((a, b) => { const x = key(a), z = key(b); if (blank(x) !== blank(z)) return blank(x) ? 1 : -1; return (x > z ? 1 : x < z ? -1 : 0) * ui.sort.dir; });
    return rows;
  }
  const SORTS = [["inYear", "2027 value"], ["weighted", "Weighted"], ["tcv", "Contract value"], ["mrr", "MRR"], ["stage", "Stage"], ["close", "Expected close"],
    ["next", "Next step date"], ["account", "Client"], ["ref", "Deal ID"], ["type", "Type"], ["existing", "New / existing"], ["channel", "Channel"], ["sourcer", "Sourcer"], ["owner", "Owner"]];
  // Money and stage: largest first. Text, IDs and dates: A→Z / earliest first.
  const defaultDir = (k) => ["inYear", "weighted", "tcv", "mrr", "stage"].includes(k) ? -1 : 1;
  function viewPipeline() {
    const s = db().settings, p = ui.pipeFilter;
    return `<div class="page-head"><div><div class="eyebrow">Pipeline</div><h1>Every deal, one table</h1><p>Renewals and upsells of the book, plus new business. Drag cards in board view to change stage.</p></div>
      <div style="display:flex;gap:10px"><div class="seg"><button data-view="table" class="${ui.pipeView === "table" ? "on" : ""}">Table</button><button data-view="board" class="${ui.pipeView === "board" ? "on" : ""}">Board</button></div>${(window.CRM_CONFIG || {}).pipelineSheetUrl ? `<a class="btn ghost" href="${esc(window.CRM_CONFIG.pipelineSheetUrl)}" target="_blank" rel="noopener">Pipeline tracker ↗</a>` : ""}<button class="btn" data-act="new-deal">Add deal →</button></div></div>
      <div class="toolbar">
        <input id="pq" placeholder="Search deals" value="${esc(p.q)}">
        <select id="pstatus">${opts([{ v: "open", l: "Open" }, { v: "won", l: "Won" }, { v: "lost", l: "Lost" }, { v: "all", l: "All" }], p.status)}</select>
        <select id="ptype">${opts(s.dealTypes, p.type, "All types")}</select>
        <select id="pchannel">${opts(s.channels, p.channel, "All channels")}</select>
        <select id="psourcer">${opts(s.sourcers, p.sourcer, "All sourcers")}</select>
        <select id="psort" title="Sort by">${opts(SORTS.map(x => ({ v: x[0], l: "Sort: " + (x[0] === "inYear" ? s.goalYear + " value" : x[1]) })), ui.sort.key)}</select>
        <button class="btn ghost sm" data-act="sort-dir" title="Change direction">${ui.sort.dir > 0 ? "↑ Ascending" : "↓ Descending"}</button>
        <span class="spacer"></span><button class="btn ghost sm" data-act="export-csv">Export CSV</button>
      </div>
      <div id="pipe-body">${ui.pipeView === "table" ? pipelineTable(filteredDeals()) : board()}</div>`;
  }
  function board() {
    const d = db(), y = d.settings.goalYear, rows = filteredDeals().filter(x => ui.pipeFilter.status !== "open" || true);
    const all = ui.pipeFilter.status === "open" ? d.deals.filter(dl => rows.includes(dl) || ((dl.stage === 6 || dl.stage === 7) && matchesNonStatus(dl))) : rows;
    return `<div class="kanban">${d.settings.stages.map(st => {
      const cards = all.filter(x => x.stage === st.id), tot = cards.reduce((a, x) => a + C.inYear(x, y), 0);
      return `<div class="col" data-stage="${st.id}"><div class="col-h"><div><div class="eyebrow" style="margin:0">${st.id} · ${esc(st.name)}</div><div class="note">${C.pct(st.prob)} · ${cards.length}</div></div><b class="num">${fk(tot)}</b></div>
        ${cards.map(x => `<div class="card" draggable="true" data-deal="${x.id}"><div class="t">${esc(acct(x.accountId).name)}</div><div class="note">${esc(x.type)} · ${esc(x.sourcer)}</div><div style="display:flex;justify-content:space-between;margin-top:6px"><span class="num"><b>${fk(C.inYear(x, y))}</b></span><span class="note">${x.nextStepDate && x.nextStepDate < today() && C.isOpen(x) ? `<span style="color:var(--poor)">overdue</span>` : fdate(x.closeDate)}</span></div></div>`).join("")}
      </div>`;
    }).join("")}</div>`;
  }
  function matchesNonStatus(dl) { const p = ui.pipeFilter, q = p.q.toLowerCase(); return (!p.type || dl.type === p.type) && (!p.channel || dl.channel === p.channel) && (!p.sourcer || dl.sourcer === p.sourcer) && (!q || (dl.name + acct(dl.accountId).name).toLowerCase().includes(q)); }

  /* ---------- 3. Accounts ---------- */
  function viewAccounts() {
    const d = db(), y = d.settings.goalYear, booked = C.byAccountBooked(d), q = ui.acctQ.toLowerCase(), af = ui.acctFilter;
    const statusOk = (a) => !af.status || (af.status === "paying" ? a.status === "Active" && (+a.mrr || 0) > 0 : a.status === af.status);
    const rows = d.accounts.filter(a => (!q || a.name.toLowerCase().includes(q)) && statusOk(a) && (!af.icp || (af.icp === "yes") === !!a.icp) &&
      (!af.owner || (a.owner || "") === af.owner) && (!af.entity || a.entity === af.entity)).sort((a, b) => (b.mrr || 0) - (a.mrr || 0) || a.name.localeCompare(b.name));
    const owners = [...new Set([...d.settings.sourcers, ...d.accounts.map(a => a.owner).filter(Boolean)])];
    const shownMrr = rows.filter(a => a.status === "Active").reduce((s, a) => s + (+a.mrr || 0), 0), filtered = af.status || af.icp || af.owner || af.entity || q;
    const order = { Active: 0, Prospect: 1, Churned: 2 };
    rows.sort((a, b) => order[a.status] - order[b.status]);
    const activeMrr = d.accounts.filter(a => a.status === "Active").reduce((s, a) => s + (+a.mrr || 0), 0);
    return `<div class="page-head"><div><div class="eyebrow">Accounts</div><h1>Clients and prospects</h1><p>Active MRR <b class="teal num">${f(activeMrr)}</b> across ${d.accounts.filter(a => a.status === "Active").length} clients.</p></div><button class="btn" data-act="new-account">Add account →</button></div>
      <div class="toolbar"><input id="aq" placeholder="Search accounts" value="${esc(ui.acctQ)}">
        <select id="af-status">${opts([{ v: "paying", l: "Paying customers" }, { v: "Active", l: "Active" }, { v: "Churned", l: "Churned" }, { v: "Prospect", l: "Prospects" }], af.status, "All statuses")}</select>
        <select id="af-icp">${opts([{ v: "yes", l: "ICP" }, { v: "no", l: "Non-ICP" }], af.icp, "ICP and non-ICP")}</select>
        <select id="af-owner">${opts(owners, af.owner, "All owners")}</select>
        <select id="af-entity">${opts([{ v: "BH", l: "Braveheart (BH)" }, { v: "BC", l: "Bravecore (BC)" }], af.entity, "All entities")}</select>
        ${filtered ? `<button class="btn ghost sm" data-act="acct-clear">Clear</button>` : ""}
        <span class="spacer"></span><span class="note">${rows.length} of ${d.accounts.length} accounts${filtered ? " · active MRR shown " + f(shownMrr) : ""}</span></div>
      ${rows.length ? "" : `<div class="panel empty">No accounts match these filters.</div>`}
      <div class="table-wrap" style="${rows.length ? "" : "display:none"}"><table><thead><tr><th>Account</th><th>Status</th><th>Entity</th><th>ICP</th><th>Owner</th><th class="r">MRR</th><th class="r">GAAP revenue ${y}</th><th>Contract end</th><th>Contracts</th><th class="r">Open deals</th><th class="r">Open ${y} value</th></tr></thead><tbody>
      ${rows.map(a => {
        const open = d.deals.filter(x => x.accountId === a.id && C.isOpen(x)), ov = open.reduce((s, x) => s + C.inYear(x, y), 0);
        const days = a.contractEnd ? C.daysBetween(today(), a.contractEnd) : null;
        return `<tr class="click" data-account="${a.id}"><td><b>${esc(a.name)}</b><div class="note">${esc(a.industry || "")}</div></td>
          <td><span class="tag"><span class="dot ${a.status === "Active" ? "good" : a.status === "Prospect" ? "teal" : "poor"}"></span>${a.status}</span></td><td>${a.entity}</td><td>${a.icp ? "Yes" : "—"}</td><td>${esc(a.owner || "")}</td>
          <td class="r num">${a.mrr ? f(a.mrr) : "—"}</td><td class="r num">${booked[a.id] ? f(booked[a.id]) : "—"}</td>
          <td>${fdate(a.contractEnd)}${a.autoRenew ? `<div class="note">${(+a.renewTermMonths || 1) === 1 ? "rolls monthly" : "auto-renews " + a.renewTermMonths + " mo"} · ${a.noticeDays ?? 0}d notice</div>` : ""}${a.status === "Active" && days != null && days <= 90 ? `<div class="note" style="color:${days < 30 ? "var(--warn)" : "var(--text-2)"}">${days < 0 ? "lapsed" : days + " days"}</div>` : ""}</td>
          <td>${contractCell(a)}</td>
          <td class="r num">${open.length || "—"}</td><td class="r num">${ov ? f(ov) : "—"}</td></tr>`;
      }).join("")}</tbody></table></div>`;
  }
  /* ---------- contracts ---------- */
  const contractsOf = (a) => (a.contracts || []).slice().sort((x, y) => (y.start || "").localeCompare(x.start || ""));
  const cStatus = (c) => c.start && c.start > today() ? "Upcoming" : c.end && c.end < today() ? "Ended" : "Current";
  const isCurrent = (c) => cStatus(c) === "Current";
  function contractCell(a) {
    const cs = contractsOf(a); if (!cs.length) return `<span class="dim">—</span>`;
    const cur = cs.find(isCurrent) || cs.find(c => cStatus(c) === "Upcoming") || cs[0];
    return `<a href="${esc(cur.url)}" target="_blank" rel="noopener" data-stop="1" title="${esc(cur.title)}">Open ↗</a>${cs.length > 1 ? ` <span class="note">+${cs.length - 1}</span>` : ""}`;
  }
  function contractsList(a) {
    const cs = contractsOf(a);
    if (!cs.length) return `<div class="empty">No contract linked yet. Add the link to the signed agreement in Drive.</div>`;
    const fee = cs.filter(isCurrent).reduce((s, c) => s + (+c.monthlyFee || 0), 0);
    const mismatch = a.status === "Active" && fee && Math.abs(fee - (+a.mrr || 0)) > 1;
    return `${mismatch ? `<div class="warnbox" style="margin:10px 0">Current contracts add up to ${f(fee)}/month; the account's MRR is ${f(a.mrr)}. Check which is right.</div>` : ""}
      <div class="table-wrap" style="border:none;background:none"><table><thead><tr><th>Contract</th><th>Entity</th><th class="r">Monthly fee</th><th class="r">One-time</th><th>Start</th><th>End</th><th>Status</th><th class="r">Still to bill</th><th>Note</th><th></th></tr></thead><tbody>
      ${cs.map(c => `<tr><td><a href="${esc(c.url)}" target="_blank" rel="noopener"><b>${esc(c.title || "Contract")}</b> ↗</a></td><td>${esc(c.entity || "—")}</td>
        <td class="r num">${c.monthlyFee ? f(c.monthlyFee) : "—"}</td><td class="r num">${c.oneTime ? f(c.oneTime) : "—"}</td><td>${fdate(c.start)}</td><td>${fdate(c.end)}</td>
        <td><span class="tag"><span class="dot ${isCurrent(c) ? "good" : cStatus(c) === "Upcoming" ? "teal" : "mute"}"></span>${cStatus(c)}</span>${c.signed === false ? ` <span class="tag"><span class="dot warn"></span>Unsigned</span>` : ""}</td>
        <td class="r num">${(() => { if (a.status !== "Active" || cStatus(c) === "Ended") return "—"; const r = C.contractRemaining(c, a.contractEnd); return r ? f(r.value) : `<span class="note">needs dates</span>`; })()}</td>
        <td class="note" style="max-width:320px">${esc(c.note || "")}</td><td><button class="btn ghost sm" data-act="edit-contract" data-account="${a.id}" data-id="${c.id}">Edit</button></td></tr>`).join("")}
      </tbody></table></div>`;
  }
  function contractForm(accountId, c) {
    const a = db().accounts.find(x => x.id === accountId); if (!a) return;
    const isNew = !c; c = c || { id: S.uid("k"), title: "", url: "", entity: a.entity || "BH", monthlyFee: a.mrr || 0, start: "", end: a.contractEnd || "", signed: true, note: "" };
    const save = (list) => { S.upsert("accounts", { ...a, contracts: list }, a.name + " · contracts"); };
    modal({ eyebrow: a.name, h: isNew ? "Add contract link" : "Edit contract" }, `<div class="form">
      <label class="f full">Link (Google Drive or any URL)<input id="m-url" value="${esc(c.url)}" placeholder="https://drive.google.com/file/d/…"></label>
      <label class="f full">Title<input id="m-title" value="${esc(c.title)}" placeholder="e.g. FY 2027 Service Agreement (signed)"></label>
      <label class="f">Entity<select id="m-entity">${opts([{ v: "BH", l: "Braveheart (BH)" }, { v: "BC", l: "Bravecore (BC)" }], c.entity)}</select></label>
      <label class="f">Monthly fee (USD)<input id="m-fee" type="number" value="${c.monthlyFee || 0}"></label>
      <label class="f">One-time fee (USD)<input id="m-one" type="number" value="${c.oneTime || 0}"></label>
      <label class="f">Start<input id="m-start" type="date" value="${c.start || ""}"></label>
      <label class="f">End<input id="m-end" type="date" value="${c.end || ""}"></label>
      <label class="f full" style="flex-direction:row;align-items:center;gap:8px"><input id="m-signed" type="checkbox" ${c.signed !== false ? "checked" : ""}> Signed</label>
      <label class="f full">Note<input id="m-note" value="${esc(c.note || "")}" placeholder="What it covers"></label></div>`,
      (bg) => {
        const url = val(bg, "m-url"); if (!/^https?:\/\//i.test(url)) { say("Paste the full link, starting with https://"); return false; }
        const rec = { ...c, url, title: val(bg, "m-title") || "Contract", entity: val(bg, "m-entity"), monthlyFee: +val(bg, "m-fee") || 0, oneTime: +val(bg, "m-one") || 0, start: val(bg, "m-start"), end: val(bg, "m-end"), signed: val(bg, "m-signed"), note: val(bg, "m-note") };
        const list = (a.contracts || []).filter(x => x.id !== c.id).concat(rec);
        save(list); toast(isNew ? "Contract linked" : "Contract updated");
      }, isNew ? null : () => save((a.contracts || []).filter(x => x.id !== c.id)));
  }

  function viewAccount(id) {
    const d = db(), a = d.accounts.find(x => x.id === id), y = d.settings.goalYear;
    if (!a) return `<div class="empty">Account not found. <a href="#accounts">Back</a></div>`;
    const deals = d.deals.filter(x => x.accountId === id), contacts = d.contacts.filter(c => c.accountId === id);
    const acts = d.activities.filter(x => x.accountId === id).sort((p, q) => q.date.localeCompare(p.date));
    const fpaRows = d.fpa.rows.filter(r => r.accountId === id && r.month.startsWith(String(y)));
    const open = deals.filter(C.isOpen);
    return `<div class="page-head"><div><div class="eyebrow"><a href="#accounts" class="dim">Accounts</a> / ${esc(a.status)}</div><h1>${esc(a.name)}</h1><p>${esc(a.industry || "")} ${a.website ? `· <a href="https://${esc(a.website)}" target="_blank">${esc(a.website)} ↗</a>` : ""}</p></div>
      <div style="display:flex;gap:10px"><button class="btn ghost" data-act="edit-account" data-id="${a.id}">Edit</button><button class="btn" data-act="new-deal" data-account="${a.id}">Add deal →</button></div></div>
      <div class="grid g4">${stat("MRR", a.mrr ? f(a.mrr) : "—", a.entity === "BC" ? "Bravecore" : "Braveheart", true)}${stat("GAAP revenue " + y, f(fpaRows.reduce((s, r) => s + r.amount, 0)), fpaRows.length + " invoices in FP&A")}${stat("Contract end", fdate(a.contractEnd), a.contractEnd ? C.daysBetween(today(), a.contractEnd) + " days" : "")}${stat("Open pipeline " + y, f(open.reduce((s, x) => s + C.inYear(x, y), 0)), open.length + " open deals")}</div>
      <div class="section grid g2">
        <div class="panel"><div class="eyebrow">Details</div><div class="kv"><div>Owner</div><div>${esc(a.owner || "—")}</div><div>ICP fit</div><div>${a.icp ? "Yes" : "No"}</div><div>Entity</div><div>${a.entity}</div><div>Renewal</div><div>${(() => { const r = C.autoRenewal(a); return r ? esc(C.renewalText(r, fdate)) + ". Renewals aren't counted as contracted until signed." : "Fixed term: ends on the contract end date (no auto-renewal)"; })()}</div><div>Notes</div><div>${esc(a.notes || "—")}</div></div></div>
        <div class="panel"><div style="display:flex;justify-content:space-between"><div class="eyebrow">Contacts</div><button class="btn ghost sm" data-act="new-contact" data-account="${a.id}">Add</button></div>
          ${contacts.length ? contacts.map(c => `<div class="list-row"><div><b>${esc(c.name)}</b> ${c.decisionMaker ? `<span class="tag">Decision maker</span>` : ""}<div class="note">${esc(c.role || "")} ${c.email ? "· " + esc(c.email) : ""}</div></div><button class="btn ghost sm" data-act="edit-contact" data-id="${c.id}">Edit</button></div>`).join("") : `<div class="empty">No contacts yet.</div>`}
        </div>
      </div>
      <div class="section panel"><div style="display:flex;justify-content:space-between;align-items:center"><div class="eyebrow" style="margin:0">Contracts</div><button class="btn ghost sm" data-act="new-contract" data-account="${a.id}">Add contract link</button></div>
        ${contractsList(a)}</div>
      <div class="section"><div class="eyebrow">Deals</div>${pipelineTable(deals)}</div>
      <div class="section grid g2">
        <div class="panel"><div style="display:flex;justify-content:space-between"><div class="eyebrow">Activity</div><button class="btn ghost sm" data-act="new-activity" data-account="${a.id}">Log activity</button></div>
          ${acts.length ? acts.map(x => `<div class="list-row" style="align-items:flex-start"><div><span class="tag">${esc(x.type)}</span> <span class="note">${fdate(x.date)} · ${esc(x.by)}</span><div style="margin-top:4px">${esc(x.note)}</div></div></div>`).join("") : `<div class="empty">No activity logged.</div>`}
        </div>
        <div class="panel"><div class="eyebrow">FP&A · ${y} invoices</div>
          ${fpaRows.length ? fpaRows.map(r => `<div class="list-row"><span>${r.month}</span><span class="num">${f(r.amount)}</span></div>`).join("") : `<div class="empty">No ${y} invoices in FP&A.</div>`}
        </div>
      </div>`;
  }

  /* ---------- 4. Scorecard ---------- */
  function viewScorecard() {
    const d = db(), plans = C.plans(d);
    if (!plans.length) return `<div class="page-head"><div><div class="eyebrow">Scorecard</div><h1>Bonus tracker</h1></div></div><div class="panel empty">${S.isAdmin() ? `No bonus plans yet. Add one in <a href="#setup">Settings</a>.` : "You don't have a bonus plan in the CRM yet."}</div>`;
    const p = plans.find(x => String(x.id) === String(ui.plan)) || plans[0]; ui.plan = p.id;
    const r = C.planBonus(d, p), y = p.year, ret = r.ret, nb = r.nb, ex = r.ex, cb = r.cb;
    const dealLink = (dl) => `<a href="#" data-deal="${dl.id}" class="dl">${esc(dl.ref || "")}</a> ${esc(acct(dl.accountId).name)}`;
    const commissioned = [...nb.deals.map(x => ({ ...x, kind: "New business" })), ...ex.deals.map(x => ({ ...x, kind: "Expansion" }))];
    const unpaid = (id) => C.clawbacks(d).filter(c => c.dealId === id);
    return `<div class="page-head"><div><div class="eyebrow">Scorecard · ${esc(p.person)} · ${y}</div><h1>Annual performance bonus</h1><p>Calendar ${y}, paid January ${+y + 1}. All figures in USD. Live estimate until the year closes.</p></div>
        <div style="display:flex;gap:10px">${plans.length > 1 ? `<div class="seg">${plans.map(x => `<button data-plan="${x.id}" class="${x.id === p.id ? "on" : ""}">${esc(x.person)}</button>`).join("")}</div>` : ""}${S.isAdmin() ? `<a class="btn ghost" href="#setup">Edit plans →</a>` : ""}</div></div>
      <div class="grid g4">
        ${stat("Bonus earned so far", f(r.total), `Target ${f(r.target)}${r.ret.enabled ? " · retention capped, growth uncapped" : " · uncapped"}`, true)}
        ${ret.enabled ? (ret.target ? stat("Retention", f(ret.payout), `${C.pct(ret.ratio)} retained · ${ret.ratio < ret.floor ? "below the " + C.pct(ret.floor) + " floor" : "pays " + C.pct(ret.factor)} of ${f(ret.target)}`) : stat("Retention", C.pct(ret.ratio), `${f(ret.retained)} of ${f(ret.opening)} opening MRR retained · no dollar target set`)) : ""}
        ${stat("Growth", f(r.growth), `Target ${f(r.growthTarget)} · ${r.growthTarget ? C.pct(r.growth / r.growthTarget) : "—"}`)}
        ${nb.enabled ? stat("New business", f(nb.total), `${f(nb.signed)} contract value · ${nb.deals.length} deal${nb.deals.length === 1 ? "" : "s"}`) : ""}
        ${ex.enabled ? stat("Expansion", f(ex.total), `${C.pct(ex.rate)} of ${f(ex.value)} · ${ex.deals.length} deal${ex.deals.length === 1 ? "" : "s"}`) : ""}
        ${stat("Clawback", cb.total ? "−" + f(cb.total) : f(0), cb.rows.length ? `${cb.rows.length} early exit${cb.rows.length === 1 ? "" : "s"}` : "No early exits")}
      </div>
      ${ret.enabled ? `<div class="section panel"><div class="eyebrow">Client renewals and retention · opening book ${esc(ret.lines.length ? (p.retention.openingMonth || "") : "")}</div>
        <div class="table-wrap" style="border:none;background:none"><table><thead><tr><th>Client</th><th class="r">Opening MRR</th><th class="r">Current MRR</th><th class="r">Counted</th><th>Status</th></tr></thead><tbody>
        ${ret.lines.map(l => `<tr><td><b>${esc(l.account.name)}</b></td><td class="r num">${f(l.opening)}</td><td class="r num">${f(l.current)}</td><td class="r num">${f(l.counted)}</td><td>${l.current === 0 ? `<span class="tag"><span class="dot poor"></span>Lost</span>` : l.current < l.opening ? `<span class="tag"><span class="dot warn"></span>Down ${f(l.opening - l.current)}</span>` : l.current > l.opening ? `<span class="tag"><span class="dot good"></span>Up ${f(l.current - l.opening)} (paid as expansion)</span>` : `<span class="tag"><span class="dot good"></span>Retained</span>`}</td></tr>`).join("")}
        </tbody><tfoot><tr><td>Total</td><td class="r num">${f(ret.opening)}</td><td class="r num">${f(ret.lines.reduce((a, l) => a + l.current, 0))}</td><td class="r num">${f(ret.retained)}</td><td>${C.pct(ret.ratio)} retained</td></tr></tfoot></table></div>
        <p class="note">Each client counts at the lower of opening and current MRR, so an increase at one client can't make up for a loss at another (increases are paid under expansion). Below ${C.pct(ret.floor)} pays nil; from ${C.pct(ret.floor)} up, payout % = retention %, capped at ${C.pct(p.retention.cap ?? 1)} of ${f(ret.target)}. Current MRR is each account's MRR today; the final figure uses December ${y} recurring SEO invoices (projects excluded).</p></div>` : ""}
      <div class="section grid g2">
        ${nb.enabled ? `<div class="panel"><div class="eyebrow">New business · sourced by ${esc(p.newBusiness.sourcer)}</div>
          <table><thead><tr><th>Band</th><th class="r">Rate</th><th class="r">In band</th><th class="r">Commission</th></tr></thead><tbody>
          ${nb.bands.map(x => `<tr><td>${fk(x.from)} – ${x.to == null ? "above" : fk(x.to)}</td><td class="r">${C.pct(x.rate)}</td><td class="r num">${f(x.inSlab)}</td><td class="r num">${f(x.commission)}</td></tr>`).join("")}
          </tbody><tfoot><tr><td colspan="3">New business commission</td><td class="r num">${f(nb.total)}</td></tr></tfoot></table>
          <div class="eyebrow" style="margin-top:14px">Deals counted</div>
          ${nb.deals.length ? nb.deals.map(x => `<div class="list-row"><div>${dealLink(x.deal)}<div class="note">Won ${fdate(C.wonDate(x.deal))} · contract value ${f(x.value)} · ${C.pct(x.rate)} band${x.straddles ? " (crosses into the next band)" : ""}</div></div><span class="num">${f(x.commission)}</span></div>`).join("") : `<div class="empty">No new-client deals won in ${y} with ${esc(p.newBusiness.sourcer)} as sourcer yet.</div>`}
          <p class="note">New clients only (deal type New), won in ${y}, with ${esc(p.newBusiness.sourcer)} recorded as sourcer. Contract value = MRR × term + one-time fee. Each band's rate applies only to the value inside it.</p></div>` : ""}
        ${ex.enabled ? `<div class="panel"><div class="eyebrow">Expansion · ${C.pct(ex.rate)} flat, uncapped</div>
          ${ex.deals.length ? ex.deals.map(x => `<div class="list-row"><div>${dealLink(x.deal)} <span class="note">${esc(x.deal.type)}</span><div class="note">Won ${fdate(C.wonDate(x.deal))} · ${esc(x.how)} = ${f(x.value)}</div></div><span class="num">${f(x.commission)}</span></div>`).join("") : `<div class="empty">No signed expansion in ${y} yet.</div>`}
          <p class="note">Anything new sold to an existing client, signed (stage 6) in ${y}, whoever sourced it: a new service at its contract value, or a price increase valued at (new MRR − Previous MRR) × term. Same-price renewals and extra billing under an existing contract don't count. Set "Previous MRR" on the deal for price increases.</p></div>` : ""}
      </div>
      <div class="section panel"><div class="eyebrow">Invoices paid · clawback</div>
        ${commissioned.length ? `<div class="table-wrap" style="border:none;background:none"><table><thead><tr><th>Deal</th><th>Component</th><th class="r">Rate</th><th>All invoices paid?</th><th class="r">Unbilled / unpaid</th><th class="r">Clawback</th><th></th></tr></thead><tbody>
          ${commissioned.map(x => { const u = unpaid(x.deal.id), amt = u.reduce((a, c) => a + (+c.unbilled || 0), 0); return `<tr><td>${dealLink(x.deal)}</td><td>${x.kind}</td><td class="r">${C.pct(x.rate)}</td><td>${u.length ? `<span class="tag"><span class="dot poor"></span>No · exited ${fdate(u[0].exitDate)}</span>${u[0].note ? `<div class="note">${esc(u[0].note)}</div>` : ""}` : `<span class="tag"><span class="dot good"></span>Yes</span>`}</td><td class="r num">${amt ? f(amt) : "—"}</td><td class="r num">${amt ? "−" + f(amt * x.rate) : "—"}</td><td>${S.isAdmin() ? (u.length ? `<button class="btn ghost sm" data-act="cb-del" data-id="${u[0].id}">Remove</button>` : `<button class="btn ghost sm" data-act="cb-add" data-deal="${x.deal.id}">Record exit</button>`) : ""}</td></tr>`; }).join("")}
          </tbody><tfoot><tr><td colspan="5">Clawback ${y}</td><td class="r num">${cb.total ? "−" + f(cb.total) : "—"}</td><td></td></tr></tfoot></table></div>` : `<div class="empty">No commissioned deals yet.</div>`}
        <p class="note">If a client exits before the end of its contract, FP&A records the unbilled / unpaid value (e.g. 12-month contract at $10,000, 10 months paid → $20,000). The commission on it is deducted at the rate paid on that deal. Only admins record exits.</p>
      </div>`;
  }

  /* ---------- 5. Inputs ---------- */
  function viewInputs() {
    const d = db(), ch = d.inputs.channels, wk = d.inputs.weeks.slice().sort((a, b) => b.weekOf.localeCompare(a.weekOf));
    const mix = C.sourceMix(d), y = d.settings.goalYear, maxMix = Math.max(1, ...Object.values(mix).map(m => m.open + m.won));
    return `<div class="page-head"><div><div class="eyebrow">Inputs</div><h1>Top of funnel</h1><p>Placeholders until the sources are defined. Each channel gets automated once its data source is agreed.</p></div><button class="btn" data-act="new-week">Log a week →</button></div>
      <div class="grid g4">${ch.map(c => `<div class="panel tight"><div class="eyebrow">${esc(c.name)}</div><div class="note">${c.metrics.join(" · ")}</div><div style="margin-top:8px"><span class="tag"><span class="dot ${c.automated ? "good" : "warn"}"></span>${c.automated ? "Automated" : "Source: " + esc(c.source)}</span></div></div>`).join("")}</div>
      <div class="section panel"><div class="eyebrow">Pipeline by channel · ${y} value</div>
        ${Object.keys(mix).length ? Object.entries(mix).sort((a, b) => (b[1].open + b[1].won) - (a[1].open + a[1].won)).map(([k, m]) => `<div class="list-row"><div style="width:180px"><b>${esc(k)}</b><div class="note">${m.n} deals</div></div><div style="flex:1"><div class="hbar"><span style="width:${(m.open + m.won) / maxMix * 100}%"></span></div></div><div class="num" style="width:130px;text-align:right">${f(m.open + m.won)}</div></div>`).join("") : `<div class="empty">No deals.</div>`}
      </div>
      <div class="section"><div class="eyebrow">Weekly log</div>
        ${wk.length ? `<div class="table-wrap"><table><thead><tr><th>Week of</th><th>Channel</th>${["m1", "m2", "m3", "m4"].map((m, i) => `<th class="r">Metric ${i + 1}</th>`).join("")}<th>By</th><th></th></tr></thead><tbody>${wk.map(w => { const c = ch.find(x => x.key === w.channel) || { name: w.channel, metrics: [] }; return `<tr><td>${fdate(w.weekOf)}</td><td>${esc(c.name)}</td>${[0, 1, 2, 3].map(i => `<td class="r num">${w.values[i] != null && w.values[i] !== "" ? esc(w.values[i]) + `<div class="note">${esc(c.metrics[i] || "")}</div>` : ""}</td>`).join("")}<td>${esc(w.by)}</td><td><button class="btn ghost sm" data-act="del-week" data-id="${w.id}">Delete</button></td></tr>`; }).join("")}</tbody></table></div>` : `<div class="panel empty">Nothing logged yet. Use "Log a week" for manual entries until each source is automated.</div>`}
      </div>`;
  }

  /* ---------- 6. Settings ---------- */
  function viewSettings() {
    const d = db(), s = d.settings, b = s.bonus;
    const booked = C.booked(d);
    return `<div class="page-head"><div><div class="eyebrow">Settings</div><h1>Targets, plan and data</h1></div><button class="btn" data-act="save-settings">Save settings →</button></div>
      <div class="grid g2">
        <div class="panel"><div class="eyebrow">Goal</div><div class="form">
          <label class="f">Goal year<input id="s-year" type="number" value="${s.goalYear}"></label>
          <label class="f">Revenue goal (USD)<input id="s-goal" type="number" value="${s.goal}"></label>
          <label class="f">Stale after (days)<input id="s-stale" type="number" value="${s.staleDays}"></label>
          <label class="f">Renewal radar (days)<input id="s-radar" type="number" value="${s.renewalRadarDays}"></label>
        </div></div>
        <div class="panel"><div class="eyebrow">Stages & probabilities</div><div class="form">
          ${s.stages.map(st => `<label class="f">${st.id} · name<input data-stname="${st.id}" value="${esc(st.name)}"></label><label class="f">Probability %<input data-stprob="${st.id}" type="number" value="${Math.round(st.prob * 100)}" ${st.id >= 6 ? "disabled" : ""}></label>`).join("")}
        </div></div>
      </div>
      <div class="section grid g2">
        <div class="panel"><div class="eyebrow">Lists</div><div class="form">
          <label class="f full">Channels (comma separated)<input id="l-ch" value="${esc(s.channels.join(", "))}"></label>
          <label class="f full">Sourcers<input id="l-so" value="${esc(s.sourcers.join(", "))}"></label>
          <label class="f full">Loss reasons<input id="l-lr" value="${esc(s.lossReasons.join(", "))}"></label>
        </div></div>
      </div>
      <div class="section"><div class="eyebrow">Bonus plans · USD · each person sees only their own</div><div class="grid g2">
        ${C.plans(d).map(p => `<div class="panel" data-planform="${p.id}"><div class="eyebrow">${esc(p.person)} · ${esc(p.email || "no email")}</div><div class="form">
          <label class="f">Person<input data-k="person" value="${esc(p.person)}"></label>
          <label class="f">Sign-in email<input data-k="email" value="${esc(p.email || "")}"></label>
          <label class="f">Bonus year<input data-k="year" type="number" value="${p.year}"></label>
          <label class="f">Growth target (USD)<input data-k="growthTarget" type="number" value="${+p.growthTarget || 0}"></label>
          <label class="f" style="flex-direction:row;align-items:center;gap:8px;padding-top:18px"><input data-k="ret.enabled" type="checkbox" ${p.retention && p.retention.enabled ? "checked" : ""}> Retention component</label>
          <label class="f">Retention target (USD, capped)<input data-k="ret.target" type="number" value="${(p.retention && p.retention.target) || 0}"></label>
          <label class="f">Retention floor %<input data-k="ret.floor" type="number" value="${Math.round(((p.retention && p.retention.floor) ?? 0.6) * 100)}"></label>
          <label class="f">Opening book month<input data-k="ret.openingMonth" type="month" value="${(p.retention && p.retention.openingMonth) || ""}"></label>
          <label class="f" style="flex-direction:row;align-items:center;gap:8px;padding-top:18px"><input data-k="nb.enabled" type="checkbox" ${p.newBusiness && p.newBusiness.enabled ? "checked" : ""}> New business component</label>
          <label class="f">Credited sourcer<select data-k="nb.sourcer">${opts(s.sourcers, (p.newBusiness && p.newBusiness.sourcer) || "")}</select></label>
          ${((p.newBusiness && p.newBusiness.slabs) || []).map((sl, i) => `<label class="f">Band ${i + 1}: from – to (USD) · rate %<input data-slab="${i}" value="${sl.from}–${sl.to == null ? "" : sl.to} @ ${+(sl.rate * 100).toFixed(2)}"></label>`).join("")}
          <label class="f" style="flex-direction:row;align-items:center;gap:8px;padding-top:18px"><input data-k="ex.enabled" type="checkbox" ${p.expansion && p.expansion.enabled ? "checked" : ""}> Expansion component</label>
          <label class="f">Expansion rate %<input data-k="ex.rate" type="number" step="0.5" value="${+(((p.expansion && p.expansion.rate) || 0) * 100).toFixed(2)}"></label>
          <label class="f full">Opening book (client: MRR, one per line)<textarea data-k="ret.book" rows="5">${esc(((p.retention && p.retention.book) || []).map(x => (d.accounts.find(a => a.id === x.accountId) || { name: x.accountId }).name + ": " + x.mrr).join("\n"))}</textarea></label>
        </div></div>`).join("") || `<div class="panel empty">No bonus plans.</div>`}
      </div></div>
      <div class="section grid g2">
        <div class="panel accent"><div class="eyebrow">FP&A link · ${S.fpaLive ? "hourly copy" : "snapshot"}</div>
          <p style="margin:0 0 8px">GAAP revenue ${s.goalYear}: <b class="teal num">${f(booked.fpa)}</b> from ${d.fpa.rows.length} FP&A rows · ${S.fpaLive ? "copied " : "synced "}${fdate(d.fpa.syncedAt)}</p>
          <p class="note">${S.mode === "cloud" ? "GAAP revenue = every FP&A AR pipeline row (signed retainers and projects, Draft or invoiced) whose service month is in " + s.goalYear + ", in USD. Retainers are billed in the month of service, so invoice month = service month = P&L month. Copied from FP&A every hour. Last copy: " + (d.fpa.syncedAtFull ? esc(new Date(d.fpa.syncedAtFull).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })) : "none") + "." + (S.fpaError ? " " + esc(S.fpaError) : "") : esc(d.fpa.source || "")} Won deals count as "won, not yet in FP&A" until you tick "In FP&A" on the deal, so revenue is never counted twice.</p>
          ${S.mode === "cloud" ? `<button class="btn ghost sm" data-act="fpa-refresh">Reload FP&A copy</button>` : ""}
          ${(() => { const um = {}; d.fpa.rows.filter(r => !r.accountId).forEach(r => um[r.client] = (um[r.client] || 0) + r.amount); const ks = Object.keys(um); return ks.length ? `<div class="eyebrow" style="margin-top:14px">FP&A clients not matched to an account (still counted in GAAP revenue)</div>${ks.map(k => `<div class="list-row"><div><b>${esc(k)}</b><div class="note">${f(um[k])}</div></div><div style="display:flex;gap:6px" class="need-admin"><select style="width:200px">${opts(d.accounts.map(a => ({ v: a.id, l: a.name })), "", "Map to account…")}</select><button class="btn ghost sm" data-act="map-fpa" data-client="${esc(k)}">Map</button></div></div>`).join("")}` : ""; })()}
          ${S.mode === "local" ? `<textarea id="fpa-json" style="margin-top:10px" placeholder='[{"accountId":"a-client","month":"2027-02","amount":5000}]'></textarea><div style="margin-top:8px"><button class="btn ghost sm" data-act="fpa-import">Replace FP&A snapshot</button></div>` : ""}
        </div>
        <div class="panel"><div class="eyebrow">Data</div>
          <p class="note">Storage: <b>${esc(S.backend.name)}</b>. ${S.mode === "cloud" ? "Everyone with a CRM role sees the same data. Signed in as " + esc(S.email) + " (" + esc(S.roleLabel()) + "). Last saved by " + esc(S.lastBy || "—") + "." : "Data stays in this browser. Configure Supabase in js/config.js to share it."}</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn ghost sm" data-act="export-json">Export JSON</button><label class="btn ghost sm need-admin" style="cursor:pointer">Import JSON<input type="file" id="imp" accept=".json" style="display:none"></label><button class="btn danger sm need-admin" data-act="reset">Reset to blank</button></div>
        </div>
      </div>
      ${S.mode === "cloud" ? `<div class="section panel" id="team"><div class="eyebrow">Team · who can sign in</div><div class="empty">Loading…</div></div>` : ""}
      <div class="section"><div class="eyebrow">Audit trail · last 50 changes</div>
        ${d.audit.length ? `<div class="table-wrap"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>Detail</th></tr></thead><tbody>${d.audit.slice(0, 50).map(x => `<tr><td class="num">${new Date(x.at).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" })}</td><td>${esc(x.by)}</td><td>${esc(x.entity)} · ${esc(x.action)}</td><td class="note">${esc(x.detail)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="panel empty">No changes yet.</div>`}
      </div>`;
  }

  /* ---------- Team (super admins) ---------- */
  const ROLE_OPTS = [
    { v: "admin", l: "Super admin", d: "Everything, including Settings and the Scorecard" },
    { v: "sales", l: "Sales", d: "Everything except Settings" },
    { v: "ops", l: "Operations", d: "Command Centre, Pipeline, Accounts, Inputs" }
  ];
  const team = { members: null, error: "" };
  async function loadTeam() {
    try { team.members = (await S.team("list")).members; team.error = ""; } catch (e) { team.error = e.message; }
    renderTeam();
  }
  function renderTeam() {
    const el = $("#team"); if (!el) return;
    const fmtWhen = (t) => t ? new Date(t).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "Never";
    const rows = (team.members || []).map(m => `<tr>
        <td><b>${esc(m.email)}</b>${m.you ? ` <span class="tag">You</span>` : ""}</td>
        <td>${m.you ? esc((ROLE_OPTS.find(r => r.v === m.role) || { l: m.role }).l) : `<select data-team-role="${m.id}" data-email="${esc(m.email)}" style="width:150px">${opts(ROLE_OPTS, m.role || "", m.role ? null : "No access")}</select>`}</td>
        <td class="note">${fmtWhen(m.last_sign_in_at)}</td>
        <td class="r">${m.you ? "" : `<button class="btn ghost sm" data-act="team-reset" data-id="${m.id}" data-email="${esc(m.email)}">Reset password</button> <button class="btn danger sm" data-act="team-remove" data-id="${m.id}" data-email="${esc(m.email)}">Remove</button>`}</td>
      </tr>`).join("");
    el.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><div class="eyebrow" style="margin:0">Team · who can sign in</div><button class="btn sm" data-act="team-add">Add person →</button></div>
      <p class="note">${ROLE_OPTS.map(r => `<b>${r.l}</b>: ${r.d}.`).join(" ")}</p>
      ${team.error ? `<div class="warnbox">${esc(team.error)}</div>` : !team.members ? `<div class="empty">Loading…</div>` : `<div class="table-wrap" style="border:none;background:none"><table><thead><tr><th>Email</th><th>Role</th><th>Last sign-in</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`}`;
    $$("[data-team-role]", el).forEach(sel => sel.onchange = async () => {
      const label = (ROLE_OPTS.find(r => r.v === sel.value) || {}).l;
      try { await S.team("set_role", { user_id: sel.dataset.teamRole, role: sel.value }); S.log("team", sel.dataset.teamRole, "update", `${sel.dataset.email} → ${label}`); toast(`${sel.dataset.email} is now ${label}`); }
      catch (e) { toast(e.message); }
      loadTeam();
    });
  }
  function credentials(email, password, intro) {
    const site = location.origin + location.pathname;
    const text = `Indexed CRM\n${site}\nEmail: ${email}\nTemporary password: ${password}\n\nAfter you sign in, use "Change password" at the bottom of the menu to set your own.`;
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal"><div class="eyebrow">Team</div><h2>${esc(intro)}</h2><p class="note">Send this to ${esc(email)}. The password is shown only once.</p><textarea style="min-height:150px;font-size:13px" readonly>${esc(text)}</textarea><div class="modal-foot"><span></span><div style="display:flex;gap:8px"><button class="btn ghost" data-x="close">Done</button><button class="btn" data-x="copy">Copy →</button></div></div></div>`;
    document.body.appendChild(bg); $("[data-x=close]", bg).onclick = () => bg.remove();
    $("[data-x=copy]", bg).onclick = () => { const ta = $("textarea", bg); ta.select(); (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Copied"), () => { try { document.execCommand("copy"); toast("Copied"); } catch (e) { toast("Select all and copy"); } }); };
  }
  function teamAdd() {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<form class="modal"><div class="eyebrow">Team</div><h2>Add person</h2><div class="form" style="grid-template-columns:1fr">
        <label class="f">Email<input id="t-email" type="email" required placeholder="name@joinindexed.com"></label>
        <label class="f">Role<select id="t-role">${opts(ROLE_OPTS, "ops")}</select></label>
        <p class="note" style="margin:0">${ROLE_OPTS.map(r => `<b>${r.l}</b>: ${r.d}.`).join("<br>")}</p></div>
      <div class="merr warnbox" style="display:none;margin-top:14px"></div>
      <div class="modal-foot"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-x="cancel">Cancel</button><button class="btn" data-x="go">Create login →</button></div></div></form>`;
    document.body.appendChild(bg); $("#t-email", bg).focus();
    $("[data-x=cancel]", bg).onclick = () => bg.remove();
    $("form", bg).onsubmit = async (e) => {
      e.preventDefault(); const go = $("[data-x=go]", bg); go.disabled = true; go.textContent = "Creating…";
      const email = $("#t-email", bg).value.trim(), role = $("#t-role", bg).value, label = (ROLE_OPTS.find(r => r.v === role) || {}).l;
      try {
        const r = await S.team("add", { email, role });
        S.log("team", r.id, "create", `${email} added as ${label}`);
        bg.remove(); loadTeam();
        if (r.password) credentials(email, r.password, `${email} can sign in`); else toast(`${email} already had a login; role set to ${label}`);
      } catch (err) { say(err.message); go.disabled = false; go.textContent = "Create login →"; }
    };
  }
  function changePassword() {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<form class="modal" style="max-width:420px"><div class="eyebrow">${esc(S.email)}</div><h2>Change password</h2><div class="form" style="grid-template-columns:1fr">
        <label class="f">New password<input id="p-1" type="password" autocomplete="new-password" minlength="8" required></label>
        <label class="f">Repeat it<input id="p-2" type="password" autocomplete="new-password" minlength="8" required></label></div>
      <div class="merr warnbox" style="display:none;margin-top:14px"></div>
      <div class="modal-foot"><span></span><div style="display:flex;gap:8px"><button type="button" class="btn ghost" data-x="cancel">Cancel</button><button class="btn" data-x="go">Save →</button></div></div></form>`;
    document.body.appendChild(bg); $("#p-1", bg).focus();
    $("[data-x=cancel]", bg).onclick = () => bg.remove();
    $("form", bg).onsubmit = async (e) => {
      e.preventDefault();
      const a = $("#p-1", bg).value, b = $("#p-2", bg).value;
      if (a.length < 8) return say("Use at least 8 characters.");
      if (a !== b) return say("The two passwords don't match.");
      try { await S.changePassword(a); bg.remove(); toast("Password changed"); } catch (err) { say(err.message); }
    };
  }

  /* ---------- Analytics (own tab, everyone) ---------- */
  function viewAnalytics() {
    const d = db(), from = today().slice(0, 7);
    const gaap = C.gaapByMonth(d), con = C.contractedByMonth(d);
    const lastMonth = [...Object.values(gaap), ...Object.values(con)].flatMap(x => Object.keys(x.months)).sort().slice(-1)[0] || from;
    const years = []; for (let yy = +from.slice(0, 4); yy <= +lastMonth.slice(0, 4); yy++) years.push(String(yy));
    if (!years.includes(ui.anYear)) ui.anYear = years.includes(String(d.settings.goalYear)) ? String(d.settings.goalYear) : years[years.length - 1];
    const y = ui.anYear, start = from > y + "-01" ? from : y + "-01", months = C.monthList(start, y + "-12");
    const mLabel = (m) => new Date(m + "-01T00:00:00Z").toLocaleDateString("en-GB", { month: "short", year: "2-digit", timeZone: "UTC" });
    const rowTot = (x) => months.reduce((a, m) => a + (x.months[m] || 0), 0);
    const colTot = (sched, m) => Object.values(sched).reduce((a, x) => a + (x.months[m] || 0), 0);
    const yrTot = (sched, yy) => Object.values(sched).reduce((a, x) => a + Object.entries(x.months).filter(([m]) => m.startsWith(yy)).reduce((s, [, v]) => s + v, 0), 0);
    const money = (v) => v ? f(v) : `<span class="dim">—</span>`;
    const matrix = (sched, title, sub) => {
      const keys = Object.keys(sched).filter(k => rowTot(sched[k])).sort((a, b) => rowTot(sched[b]) - rowTot(sched[a]));
      return `<div class="section"><div class="eyebrow">${title}</div><p class="note" style="margin:-4px 0 10px">${sub}</p>
        <div class="table-wrap"><table class="matrix"><thead><tr><th>Client</th>${months.map(m => `<th class="r">${mLabel(m)}</th>`).join("")}<th class="r">Total ${y}</th></tr></thead><tbody>
        ${keys.length ? keys.map(k => `<tr><td><b>${esc(sched[k].name)}</b></td>${months.map(m => `<td class="r num">${money(sched[k].months[m] || 0)}</td>`).join("")}<td class="r num"><b>${f(rowTot(sched[k]))}</b></td></tr>`).join("") : `<tr><td colspan="${months.length + 2}" class="empty">Nothing in ${y}.</td></tr>`}
        </tbody><tfoot><tr><td>Total</td>${months.map(m => `<td class="r num">${f(colTot(sched, m))}</td>`).join("")}<td class="r num">${f(months.reduce((a, m) => a + colTot(sched, m), 0))}</td></tr></tfoot></table></div></div>`;
    };
    const gTot = months.map(m => colTot(gaap, m)), cTot = months.map(m => colTot(con, m));
    const gYear = gTot.reduce((a, v) => a + v, 0), conYear = cTot.reduce((a, v) => a + v, 0);
    const diffs = [];
    new Set([...Object.keys(gaap), ...Object.keys(con)]).forEach(k => months.forEach(m => {
      const g = (gaap[k] && gaap[k].months[m]) || 0, c = (con[k] && con[k].months[m]) || 0;
      if (Math.abs(g - c) >= 1) diffs.push({ name: (gaap[k] || con[k]).name, m, g, c,
        why: !c ? "Invoiced in FP&A, but no matching contract month in the CRM (e.g. an older contract not linked on the account)"
          : !g ? "Contract in the CRM, but not invoiced in FP&A for this month (check FP&A, or the contract dates)"
          : "Both have it, amounts differ (e.g. a one-time fee split into instalments, or a different fee in FP&A)" });
    }));
    diffs.sort((a, b) => a.m.localeCompare(b.m) || a.name.localeCompare(b.name));
    const bridge = [
      [`Contracted revenue ${y} (${mLabel(start)} – ${mLabel(y + "-12")})`, conYear, true],
      [`Differences in ${y} (listed on the right)`, gYear - conYear],
      [`= GAAP revenue ${y} (${mLabel(start)} – ${mLabel(y + "-12")})`, gYear, true],
    ];
    const allCon = Object.values(con).reduce((a, x) => a + Object.values(x.months).reduce((s, v) => s + v, 0), 0);
    return `<div class="page-head"><div><div class="eyebrow">Analytics</div><h1>GAAP revenue vs contracted revenue · ${y}</h1><p>Month by month, from ${mLabel(start)} to ${mLabel(y + "-12")}. GAAP revenue comes from FP&A invoices; contracted revenue from the signed contracts on each account in the CRM. Definitions: <a href="#glossary">Glossary</a>.</p></div>
        <div class="seg">${years.map(yy => `<button data-an-year="${yy}" class="${yy === y ? "on" : ""}">${yy}</button>`).join("")}</div></div>
      ${matrix(gaap, `GAAP revenue by month · ${y}`, "Every FP&A invoice in these months (signed retainers and projects), plus Won deals not yet in FP&A.")}
      ${matrix(con, `Contracted revenue by month · ${y}`, "Monthly fee on each billing date until the contract end, plus one-time fees in the month the contract starts, for every active client's signed contract.")}
      <div class="section"><div class="eyebrow">Reconciliation · ${y}</div>
        <div class="table-wrap"><table class="matrix"><thead><tr><th></th>${months.map(m => `<th class="r">${mLabel(m)}</th>`).join("")}<th class="r">Total ${y}</th></tr></thead><tbody>
          <tr><td><b>GAAP revenue</b></td>${gTot.map(v => `<td class="r num">${f(v)}</td>`).join("")}<td class="r num"><b>${f(gYear)}</b></td></tr>
          <tr><td><b>Contracted revenue</b></td>${cTot.map(v => `<td class="r num">${f(v)}</td>`).join("")}<td class="r num"><b>${f(conYear)}</b></td></tr>
          <tr><td><b>Difference</b> <span class="note">GAAP − contracted</span></td>${months.map((m, i) => { const v = gTot[i] - cTot[i]; return `<td class="r num" style="color:${Math.abs(v) < 1 ? "var(--text-3)" : v < 0 ? "var(--poor)" : "var(--warn)"}">${Math.abs(v) < 1 ? "—" : f(v)}</td>`; }).join("")}<td class="r num"><b>${f(gYear - conYear)}</b></td></tr>
        </tbody></table></div>
        <div class="section grid g2">
          <div class="panel"><div class="eyebrow">Bridge · ${y}</div>${bridge.map(([l, v, strong]) => `<div class="list-row"><span>${strong ? `<b>${esc(l)}</b>` : esc(l)}</span><span class="num">${strong ? `<b>${f(v)}</b>` : f(v)}</span></div>`).join("")}
            <p class="note" style="margin-top:8px">Contracted revenue on the Command Centre (${f(allCon)}) is every month still to bill, across all years: ${years.map(yy => `${yy} ${f(yrTot(con, yy))}`).join(" + ")}.</p>
            <p class="note">Differences under $1 (FP&A stores some fees with cents, e.g. $16,666.67) are treated as rounding.</p></div>
          <div class="panel"><div class="eyebrow">Where they differ · ${diffs.length}</div>
            ${diffs.length ? diffs.map(x => `<div class="list-row" style="align-items:flex-start"><div><b>${esc(x.name)}</b> <span class="note">${mLabel(x.m)}</span><div class="note">${esc(x.why)}</div></div><div class="num" style="text-align:right;white-space:nowrap">GAAP ${f(x.g)}<div class="note">Contracted ${f(x.c)}</div><b style="color:${x.g - x.c < 0 ? "var(--poor)" : "var(--warn)"}">${f(x.g - x.c)}</b></div></div>`).join("") : `<div class="empty">GAAP and contracted revenue match in every month of ${y}.</div>`}
          </div>
        </div>
      </div>`;
  }

  /* ---------- Glossary (own tab, everyone) ---------- */
  function viewGlossary() {
    const y = db().settings.goalYear;
    return `<div class="page-head"><div><div class="eyebrow">Glossary</div><h1>How the numbers are defined</h1><p>What each figure in the CRM means and where it comes from.</p></div></div>
      <div class="panel">${glossary(y)}</div>`;
  }
  function glossary(y) {
    const terms = [
      ["MRR", ["Monthly retainer fees of all active clients today.", "One-time and project fees are not included.", "Churned clients count as zero."]],
      ["ARR", ["MRR × 12: what today's MRR adds up to over a year if nothing changes."]],
      ["Contracted revenue", ["Revenue still to be billed under the signed contracts of active clients.", "Monthly fee × months left on the contract (from this month to the contract end), plus one-time fees not yet billed.", "Example: a 24-month contract at $10K a month, signed 2 months ago, has $220K of contracted revenue left."]],
      [`GAAP revenue ${y}`, [`Revenue recognised in ${y}: every ${y} invoice in FP&A (signed retainers and projects), plus Won deals not yet in FP&A.`]],
      [`Gap to goal ${y}`, [`The ${y} revenue goal minus GAAP revenue ${y}.`]],
      ["Open pipeline", [`Deals not yet won or lost (stages 1–5), valued at the revenue they would add in ${y}.`, "Renewal: an existing client renewing. Upsell / expansion: more work from an existing client (upsells and projects). New business: a new client."]],
    ];
    return `<div style="display:grid;grid-template-columns:minmax(160px,220px) 1fr;gap:16px 24px;font-size:14px;line-height:1.55">${terms.map(([t, ds]) => `<div><b>${esc(t)}</b></div><ul style="margin:0;padding-left:18px">${ds.map(x => `<li>${esc(x)}</li>`).join("")}</ul>`).join("")}</div>`;
  }

  /* In-page replacements for alert/confirm (blocked in sandboxed frames). */
  function say(msg) { const m = document.querySelector(".modal .merr"); if (m) { m.textContent = msg; m.style.display = "block"; } else toast(msg); }
  function ask(msg, yes) {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal" style="max-width:440px"><h3>${esc(msg)}</h3><div class="modal-foot"><span></span><div style="display:flex;gap:8px"><button class="btn ghost" data-x="no">Cancel</button><button class="btn danger" data-x="yes">Confirm</button></div></div></div>`;
    document.body.appendChild(bg); $("[data-x=no]", bg).onclick = () => bg.remove(); $("[data-x=yes]", bg).onclick = () => { bg.remove(); yes(); };
  }
  function showText(title, text) {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal"><div class="eyebrow">Export</div><h2>${esc(title)}</h2><textarea style="min-height:320px;font-size:12px" readonly>${esc(text)}</textarea><div class="modal-foot"><span class="note">Copy, then paste into a file or sheet.</span><div style="display:flex;gap:8px"><button class="btn ghost" data-x="close">Close</button><button class="btn" data-x="copy">Copy →</button></div></div></div>`;
    document.body.appendChild(bg); $("[data-x=close]", bg).onclick = () => bg.remove();
    $("[data-x=copy]", bg).onclick = () => { const ta = $("textarea", bg); ta.select(); (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => toast("Copied"), () => { try { document.execCommand("copy"); toast("Copied"); } catch (e) { toast("Select all and copy"); } }); };
  }

  /* ---------- modals ---------- */
  function modal(title, body, onSave, onDelete) {
    const bg = document.createElement("div"); bg.className = "modal-bg";
    bg.innerHTML = `<div class="modal"><div class="eyebrow">${esc(title.eyebrow || "")}</div><h2>${esc(title.h || title)}</h2>${body}<div class="merr warnbox" style="display:none;margin-top:14px"></div><div class="modal-foot"><div>${onDelete && S.canEdit() ? `<button class="btn danger" data-m="del">Delete</button>` : ""}</div><div style="display:flex;gap:8px"><button class="btn ghost" data-m="cancel">Cancel</button>${S.canEdit() ? `<button class="btn" data-m="save">Save →</button>` : `<span class="note" style="align-self:center">View only</span>`}</div></div></div>`;
    document.body.appendChild(bg);
    const close = () => bg.remove();
    bg.addEventListener("click", e => { if (e.target === bg) close(); });
    $("[data-m=cancel]", bg).onclick = close;
    if ($("[data-m=save]", bg)) $("[data-m=save]", bg).onclick = () => { if (onSave(bg) !== false) { close(); render(); } };
    if (onDelete && $("[data-m=del]", bg)) $("[data-m=del]", bg).onclick = () => ask("Delete this record?", () => { onDelete(); close(); render(); });
    const first = $("input,select", bg); first && first.focus();
    return bg;
  }
  const val = (bg, id) => { const el = $("#" + id, bg); return el ? (el.type === "checkbox" ? el.checked : el.value.trim()) : ""; };

  function dealForm(deal, presetAccount) {
    const d = db(), s = d.settings, isNew = !deal;
    deal = deal || { id: S.uid("d"), accountId: presetAccount || "", name: "", type: "New", channel: "", sourcer: S.user, owner: S.user, stage: 1, mrr: 0, oneTime: 0, termMonths: 12, startDate: "", closeDate: "", nextStep: "", nextStepDate: "", inFpa: false, notes: "" };
    const acctOpts = d.accounts.slice().sort((a, b) => a.name.localeCompare(b.name)).map(a => ({ v: a.id, l: a.name }));
    const body = `<div class="form">
      <label class="f">Account<select id="m-acct">${opts(acctOpts, deal.accountId, "Select…")}<option value="__new">+ New account…</option></select></label>
      <label class="f">New account name<input id="m-newacct" placeholder="Only if creating a new account"></label>
      <label class="f full">Deal name<input id="m-name" value="${esc(deal.name)}" placeholder="e.g. Acme — 2027 renewal"></label>
      <label class="f">Type<select id="m-type">${opts(s.dealTypes, deal.type)}</select></label>
      <label class="f">Stage<select id="m-stage">${opts(s.stages.map(x => ({ v: x.id, l: x.id + " · " + x.name + " (" + Math.round(x.prob * 100) + "%)" })), deal.stage)}</select></label>
      <label class="f">Channel (lead source)<select id="m-channel">${opts(s.channels, deal.channel, "Select…")}</select></label>
      <label class="f">Sourcer<select id="m-sourcer">${opts(s.sourcers, deal.sourcer)}</select></label>
      <label class="f">Monthly value (USD)<input id="m-mrr" type="number" value="${deal.mrr || 0}"></label>
      <label class="f">One-time fee (USD)<input id="m-one" type="number" value="${deal.oneTime || 0}"></label>
      <label class="f">Term (months)<input id="m-term" type="number" min="1" value="${deal.termMonths || 1}"></label>
      <label class="f">Previous MRR (USD)<input id="m-prev" type="number" value="${deal.prevMrr || ""}" placeholder="Renewals / price increases only"></label>
      <label class="f">Revenue start date<input id="m-start" type="date" value="${deal.startDate || ""}"></label>
      <label class="f">Expected close<input id="m-close" type="date" value="${deal.closeDate || ""}"></label>
      <label class="f">Owner<select id="m-owner">${opts(s.sourcers, deal.owner)}</select></label>
      <label class="f full">Next step<input id="m-next" value="${esc(deal.nextStep || "")}"></label>
      <label class="f">Next step date<input id="m-nextd" type="date" value="${deal.nextStepDate || ""}"></label>
      <label class="f">Loss reason (if lost)<select id="m-loss">${opts(s.lossReasons, deal.lossReason, "—")}</select></label>
      <label class="f full" style="flex-direction:row;align-items:center;gap:8px"><input id="m-fpa" type="checkbox" ${deal.inFpa ? "checked" : ""}> Already in FP&A (avoids double counting once won)</label>
      <label class="f full">Notes<textarea id="m-notes">${esc(deal.notes || "")}</textarea></label>
      <div class="full panel tight" id="m-preview"></div>
    </div>`;
    const bg = modal({ eyebrow: isNew ? "New deal · ID given on save" : (deal.ref || "Edit deal") + " · edit deal", h: isNew ? "Add deal" : deal.name }, body, (bg) => {
      let accountId = val(bg, "m-acct");
      if (accountId === "__new" || (!accountId && val(bg, "m-newacct"))) {
        const nm = val(bg, "m-newacct"); if (!nm) { say("Enter the new account name."); return false; }
        const a = { id: S.uid("a"), name: nm, entity: "BH", status: val(bg, "m-type") === "New" ? "Prospect" : "Active", icp: false, industry: "", mrr: 0, contractEnd: "", owner: val(bg, "m-owner"), website: "", notes: "" };
        S.upsert("accounts", a); accountId = a.id;
      }
      if (!accountId) { say("Pick an account."); return false; }
      const stage = Number(val(bg, "m-stage"));
      if (stage === 7 && !val(bg, "m-loss")) { say("Lost deals need a loss reason."); return false; }
      const rec = { ...deal, accountId, name: val(bg, "m-name") || (acct(accountId).name + " — " + val(bg, "m-type")), type: val(bg, "m-type"), stage, channel: val(bg, "m-channel"), sourcer: val(bg, "m-sourcer"), owner: val(bg, "m-owner"),
        mrr: +val(bg, "m-mrr") || 0, oneTime: +val(bg, "m-one") || 0, termMonths: Math.max(1, +val(bg, "m-term") || 1), prevMrr: +val(bg, "m-prev") || 0, startDate: val(bg, "m-start"), closeDate: val(bg, "m-close"),
        nextStep: val(bg, "m-next"), nextStepDate: val(bg, "m-nextd"), lossReason: val(bg, "m-loss"), inFpa: val(bg, "m-fpa"), notes: val(bg, "m-notes") };
      if (stage === 6 && deal.stage !== 6) rec.wonAt = today();
      S.upsert("deals", rec); S.ensureRef(rec.id); toast("Deal saved");
    }, isNew ? null : () => S.remove("deals", deal.id));
    const prev = () => {
      const tmp = { mrr: +val(bg, "m-mrr") || 0, oneTime: +val(bg, "m-one") || 0, termMonths: +val(bg, "m-term") || 1, startDate: val(bg, "m-start") };
      const y = s.goalYear, st = C.stage(d, val(bg, "m-stage"));
      $("#m-preview", bg).innerHTML = tmp.startDate ? `Contract value <b class="num">${f(C.tcv(tmp))}</b> · lands in ${y}: <b class="teal num">${f(C.inYear(tmp, y))}</b> · weighted at ${C.pct(st.prob)}: <b class="num">${f(C.inYear(tmp, y) * st.prob)}</b>` : `<span class="note">Set a revenue start date to see how much lands in ${y}.</span>`;
    };
    $$("input,select", bg).forEach(el => el.addEventListener("input", prev)); prev();
  }

  function accountForm(a) {
    const isNew = !a;
    a = a || { id: S.uid("a"), name: "", entity: "BH", status: "Prospect", icp: false, industry: "", mrr: 0, contractEnd: "", owner: S.user, website: "", fpaClient: "", notes: "" };
    modal({ eyebrow: isNew ? "New account" : "Edit account", h: isNew ? "Add account" : a.name }, `<div class="form">
      <label class="f full">Name<input id="m-name" value="${esc(a.name)}"></label>
      <label class="f">Status<select id="m-status">${opts(["Active", "Prospect", "Churned"], a.status)}</select></label>
      <label class="f">Entity<select id="m-entity">${opts([{ v: "BH", l: "Braveheart (BH)" }, { v: "BC", l: "Bravecore (BC)" }], a.entity)}</select></label>
      <label class="f">Current MRR (USD)<input id="m-mrr" type="number" value="${a.mrr || 0}"></label>
      <label class="f">Contract end<input id="m-end" type="date" value="${a.contractEnd || ""}"></label>
      <label class="f">Industry<input id="m-ind" value="${esc(a.industry || "")}"></label>
      <label class="f">Owner<select id="m-owner">${opts(db().settings.sourcers, a.owner)}</select></label>
      <label class="f">Website<input id="m-web" value="${esc(a.website || "")}"></label>
      <label class="f">Name in FP&A / Xero<input id="m-fpa" value="${esc(a.fpaClient || "")}" placeholder="e.g. Acme Holdings LLC"></label>
      <label class="f" style="flex-direction:row;align-items:center;gap:8px;padding-top:18px"><input id="m-icp" type="checkbox" ${a.icp ? "checked" : ""}> ICP fit</label>
      <label class="f" style="flex-direction:row;align-items:center;gap:8px;padding-top:18px"><input id="m-auto" type="checkbox" ${a.autoRenew ? "checked" : ""}> Auto-renews or rolls monthly unless notice</label>
      <label class="f">Renews for (months, 1 = rolls monthly)<input id="m-term" type="number" min="1" value="${a.renewTermMonths || 6}"></label>
      <label class="f">Notice period (days)<input id="m-notice" type="number" min="0" value="${a.noticeDays ?? 30}"></label>
      <label class="f full">Notes<textarea id="m-notes">${esc(a.notes || "")}</textarea></label></div>`,
      (bg) => { const nm = val(bg, "m-name"); if (!nm) { say("Name required"); return false; }
        S.upsert("accounts", { ...a, name: nm, status: val(bg, "m-status"), entity: val(bg, "m-entity"), mrr: +val(bg, "m-mrr") || 0, contractEnd: val(bg, "m-end"), industry: val(bg, "m-ind"), owner: val(bg, "m-owner"), website: val(bg, "m-web"), fpaClient: val(bg, "m-fpa"), icp: val(bg, "m-icp"), autoRenew: val(bg, "m-auto"), renewTermMonths: Math.max(1, +val(bg, "m-term") || 1), noticeDays: Math.max(0, +val(bg, "m-notice") || 0), notes: val(bg, "m-notes") }); toast("Account saved"); },
      isNew ? null : () => { if (db().deals.some(x => x.accountId === a.id)) { say("Delete or move this account's deals first."); return; } S.remove("accounts", a.id); location.hash = "#accounts"; });
  }

  function contactForm(c, accountId) {
    const isNew = !c; c = c || { id: S.uid("c"), accountId, name: "", role: "", email: "", decisionMaker: false };
    modal(isNew ? "Add contact" : "Edit contact", `<div class="form"><label class="f">Name<input id="m-name" value="${esc(c.name)}"></label><label class="f">Role<input id="m-role" value="${esc(c.role)}"></label><label class="f">Email<input id="m-email" value="${esc(c.email)}"></label><label class="f" style="flex-direction:row;align-items:center;gap:8px;padding-top:18px"><input id="m-dm" type="checkbox" ${c.decisionMaker ? "checked" : ""}> Decision maker</label></div>`,
      (bg) => { if (!val(bg, "m-name")) return false; S.upsert("contacts", { ...c, name: val(bg, "m-name"), role: val(bg, "m-role"), email: val(bg, "m-email"), decisionMaker: val(bg, "m-dm") }); },
      isNew ? null : () => S.remove("contacts", c.id));
  }

  function activityForm(accountId) {
    const deals = db().deals.filter(x => x.accountId === accountId);
    modal("Log activity", `<div class="form"><label class="f">Type<select id="m-type">${opts(["Call", "Email", "Meeting", "Note", "Proposal"], "Call")}</select></label><label class="f">Date<input id="m-date" type="date" value="${today()}"></label><label class="f full">Deal (optional)<select id="m-deal">${opts(deals.map(x => ({ v: x.id, l: x.name })), "", "—")}</select></label><label class="f full">Note<textarea id="m-note"></textarea></label></div>`,
      (bg) => { if (!val(bg, "m-note")) return false; S.upsert("activities", { id: S.uid("act"), accountId, dealId: val(bg, "m-deal"), type: val(bg, "m-type"), date: val(bg, "m-date"), by: S.user, note: val(bg, "m-note") }, "Activity · " + acct(accountId).name); });
  }

  function weekForm() {
    const ch = db().inputs.channels;
    const bg = modal("Log a week", `<div class="form"><label class="f">Week of (Monday)<input id="m-week" type="date" value="${today()}"></label><label class="f">Channel<select id="m-ch">${opts(ch.map(c => ({ v: c.key, l: c.name })), ch[0].key)}</select></label><div id="m-metrics" class="full form" style="grid-template-columns:repeat(4,1fr)"></div></div>`,
      (bg) => { const values = [0, 1, 2, 3].map(i => { const e = $("#m-v" + i, bg); return e ? e.value : ""; }); if (!S.setPath("inputs.weeks", [...db().inputs.weeks, { id: S.uid("w"), weekOf: val(bg, "m-week"), channel: val(bg, "m-ch"), values, by: S.user }], "Week of " + val(bg, "m-week") + " logged")) return false; });
    const draw = () => { const c = ch.find(x => x.key === val(bg, "m-ch")); $("#m-metrics", bg).innerHTML = c.metrics.map((m, i) => `<label class="f">${esc(m)}<input id="m-v${i}" type="number"></label>`).join(""); };
    $("#m-ch", bg).addEventListener("change", draw); draw();
  }

  /* ---------- bindings ---------- */
  const bind = {
    command() { bindRows(); },
    pipeline() {
      bindRows();
      const p = ui.pipeFilter, rer = () => { $("#pipe-body").innerHTML = ui.pipeView === "table" ? pipelineTable(filteredDeals()) : board(); bindRows(); bindBoard(); };
      $("#pq").addEventListener("input", e => { p.q = e.target.value; rer(); });
      [["pstatus", "status"], ["ptype", "type"], ["pchannel", "channel"], ["psourcer", "sourcer"]].forEach(([id, k]) => $("#" + id).addEventListener("change", e => { p[k] = e.target.value; rer(); }));
      $("#psort").addEventListener("change", e => { ui.sort = { key: e.target.value, dir: defaultDir(e.target.value) }; render(); });
      $$("[data-view]").forEach(b => b.onclick = () => { ui.pipeView = b.dataset.view; render(); });
      bindBoard();
    },
    accounts() {
      [["af-status", "status"], ["af-icp", "icp"], ["af-owner", "owner"], ["af-entity", "entity"]].forEach(([id, k]) => $("#" + id).addEventListener("change", e => { ui.acctFilter[k] = e.target.value; render(); }));
      $$("[data-stop]").forEach(l => l.addEventListener("click", e => e.stopPropagation()));
      $$("tr[data-account]").forEach(r => r.onclick = () => location.hash = "#account-" + r.dataset.account); const q = $("#aq"); q.addEventListener("input", e => { ui.acctQ = e.target.value; const pos = e.target.selectionStart; render(); const n = $("#aq"); n.focus(); n.setSelectionRange(pos, pos); }); },
    account() { bindRows(); },
    scorecard() { $$("[data-plan]").forEach(b => b.onclick = () => { ui.plan = b.dataset.plan; render(); }); $$("a.dl").forEach(a => a.onclick = (e) => { e.preventDefault(); const dl = db().deals.find(x => x.id === a.dataset.deal); if (dl) dealForm(dl); }); }, inputs() {}, glossary() {}, analytics() { $$("[data-an-year]").forEach(b => b.onclick = () => { ui.anYear = b.dataset.anYear; render(); }); },
    setup() {
      if (S.mode === "cloud" && S.isAdmin()) { renderTeam(); loadTeam(); }
      const imp = $("#imp"); imp && imp.addEventListener("change", e => { const file = e.target.files[0]; if (!file) return; file.text().then(t => { try { S.import(t); toast("Imported"); render(); } catch (err) { say(err.message); } }); });
    }
  };
  function bindRows() {
    $$("[data-deal]").forEach(r => { if (r.classList.contains("card")) return; r.onclick = () => dealForm(db().deals.find(x => x.id === r.dataset.deal)); });
    $$("th[data-sort]").forEach(th => th.onclick = (e) => { e.stopPropagation(); const k = th.dataset.sort; ui.sort = { key: k, dir: ui.sort.key === k ? -ui.sort.dir : defaultDir(k) }; render(); });
  }
  function bindBoard() {
    $$(".card").forEach(c => {
      c.addEventListener("dragstart", e => e.dataTransfer.setData("text/plain", c.dataset.deal));
      c.addEventListener("click", () => dealForm(db().deals.find(x => x.id === c.dataset.deal)));
    });
    $$(".col").forEach(col => {
      col.addEventListener("dragover", e => { e.preventDefault(); col.classList.add("drop"); });
      col.addEventListener("dragleave", () => col.classList.remove("drop"));
      col.addEventListener("drop", e => {
        e.preventDefault(); col.classList.remove("drop");
        const dl = db().deals.find(x => x.id === e.dataTransfer.getData("text/plain")); const st = Number(col.dataset.stage);
        if (!dl || dl.stage === st) return;
        if (st === 7) { dealForm({ ...dl, stage: 7 }); return; }
        const rec = { ...dl, stage: st }; if (st === 6) rec.wonAt = today();
        S.upsert("deals", rec); toast(`Moved to ${C.stage(db(), st).name}`); render();
      });
    });
  }

  /* global actions */
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-act]"); if (!t) return;
    const a = t.dataset.act, d = db();
    if (a === "new-deal") dealForm(null, t.dataset.account);
    if (a === "new-account") accountForm();
    if (a === "edit-account") accountForm(d.accounts.find(x => x.id === t.dataset.id));
    if (a === "new-contact") contactForm(null, t.dataset.account);
    if (a === "edit-contact") contactForm(d.contacts.find(x => x.id === t.dataset.id));
    if (a === "new-activity") activityForm(t.dataset.account);
    if (a === "new-week") weekForm();
    if (a === "del-week") { S.setPath("inputs.weeks", d.inputs.weeks.filter(w => w.id !== t.dataset.id), "Week entry deleted"); render(); }
    if (a === "export-json") download("indexed-crm-" + today() + ".json", S.export(), "application/json");
    if (a === "export-csv") exportCsv();
    if (a === "reset" || a === "seed") ask(a === "seed" ? "Start the shared CRM from a blank template?" : "Reset everything to a blank template? Export first if you need a backup.", () => { S.reset(); render(); toast("Template loaded"); });
    if (a === "fpa-refresh") { S.refreshFpa().then(() => toast(S.fpaLive ? "FP&A refreshed" : "FP&A refresh failed")); }
    if (a === "map-fpa") { const sel = t.parentElement.querySelector("select"); const ac = d.accounts.find(x => x.id === sel.value); if (!ac) return; S.upsert("accounts", { ...ac, fpaClient: t.dataset.client }); S.refreshFpa(); }
    if (a === "sign-out") S.signOut();
    if (a === "fpa-import") { try { const rows = JSON.parse($("#fpa-json").value); if (!Array.isArray(rows)) throw new Error("Expected an array"); S.setPath("fpa", { syncedAt: today(), source: "Pasted snapshot", rows }, rows.length + " FP&A rows pasted", true); render(); toast("FP&A snapshot replaced"); } catch (err) { say("Invalid JSON: " + err.message); } }
    if (a === "save-settings") saveSettings();
    if (a === "cb-add") recordExit(t.dataset.deal);
    if (a === "cb-del") ask("Remove this clawback entry?", () => { const b = JSON.parse(JSON.stringify(db().settings.bonus)); b.clawbacks = (b.clawbacks || []).filter(c => c.id !== t.dataset.id); saveBonusObj(b, "Clawback removed"); });
    if (a === "acct-clear") { ui.acctFilter = { status: "", icp: "", owner: "", entity: "" }; ui.acctQ = ""; render(); }
    if (a === "new-contract") contractForm(t.dataset.account);
    if (a === "edit-contract") { const ac = d.accounts.find(x => x.id === t.dataset.account); contractForm(t.dataset.account, ((ac && ac.contracts) || []).find(x => x.id === t.dataset.id)); }
    if (a === "sort-dir") { ui.sort = { key: ui.sort.key, dir: -ui.sort.dir }; render(); }
    if (a === "team-add") teamAdd();
    if (a === "team-reset") ask(`Give ${t.dataset.email} a new temporary password? Their current one stops working.`, async () => {
      try { const r = await S.team("reset_password", { user_id: t.dataset.id }); S.log("team", t.dataset.id, "update", `${t.dataset.email} password reset`); credentials(t.dataset.email, r.password, `New password for ${t.dataset.email}`); } catch (e) { toast(e.message); }
    });
    if (a === "team-remove") ask(`Remove ${t.dataset.email}? Their login is deleted and they lose access straight away. Their past edits stay in the audit trail.`, async () => {
      try { await S.team("remove", { user_id: t.dataset.id }); S.log("team", t.dataset.id, "delete", `${t.dataset.email} removed`); toast(`${t.dataset.email} removed`); loadTeam(); } catch (e) { toast(e.message); }
    });
    if (a === "change-password") changePassword();
  });

  function saveBonusObj(b, msg) {
    const s = JSON.parse(JSON.stringify(db().settings)); s.bonus = b;
    S.setPath("settings", s, msg, true); S.saveBonus(b); toast(msg); render();
  }
  function recordExit(dealId) {
    if (!S.isAdmin()) { toast("Only admins can record an exit"); return; }
    const dl = db().deals.find(x => x.id === dealId); if (!dl) return;
    modal({ eyebrow: (dl.ref || "") + " · clawback", h: "Record early exit: " + acct(dl.accountId).name }, `<div class="form">
      <label class="f">Exit date<input id="m-exit" type="date" value="${today()}"></label>
      <label class="f">Unbilled / unpaid value (USD)<input id="m-unb" type="number" min="0" placeholder="e.g. 20000"></label>
      <label class="f full">Note<input id="m-note" placeholder="e.g. 10 of 12 months paid at $10,000"></label>
      <p class="note full">Contract value ${f(C.tcv(dl))}. Enter only the part not billed or not paid.</p></div>`, (bg) => {
      const unbilled = +val(bg, "m-unb") || 0, exitDate = val(bg, "m-exit");
      if (!unbilled || !exitDate) { say("Enter the exit date and the unbilled / unpaid value."); return false; }
      const b = JSON.parse(JSON.stringify(db().settings.bonus));
      b.clawbacks = [...(b.clawbacks || []), { id: S.uid("cb"), dealId, unbilled, exitDate, year: [exitDate.slice(0, 4), C.wonDate(dl).slice(0, 4)].sort().pop(), note: val(bg, "m-note"), by: S.user, at: new Date().toISOString() }];
      saveBonusObj(b, "Exit recorded");
    });
  }
  function saveSettings() {
    if (!S.isAdmin()) { toast("Only admins can change settings"); return; }
    const s = JSON.parse(JSON.stringify(db().settings)), b = s.bonus, n = (id) => Number($("#" + id).value);
    let bad = "";
    (b.plans || []).forEach(p => {
      const el = $(`[data-planform="${p.id}"]`); if (!el) return;
      const g = (k) => { const x = $(`[data-k="${k}"]`, el); return x.type === "checkbox" ? x.checked : x.value.trim(); };
      p.person = g("person") || p.person; p.email = g("email"); p.year = +g("year") || p.year; p.growthTarget = +g("growthTarget") || 0;
      p.retention = { ...(p.retention || {}), enabled: g("ret.enabled"), target: +g("ret.target") || 0, floor: (+g("ret.floor") || 0) / 100, cap: 1, openingMonth: g("ret.openingMonth") };
      p.retention.book = g("ret.book").split("\n").map(l => l.trim()).filter(Boolean).map(l => {
        const i = l.lastIndexOf(":"), nm = l.slice(0, i).trim(), mrr = Number(l.slice(i + 1).replace(/[$,\s]/g, ""));
        const a = db().accounts.find(x => x.name.toLowerCase() === nm.toLowerCase() || x.id === nm);
        if (!a || isNaN(mrr)) { bad = bad || `Opening book line not recognised: "${l}" (use the account name exactly, then ": MRR")`; return null; }
        return { accountId: a.id, mrr };
      }).filter(Boolean);
      p.newBusiness = { ...(p.newBusiness || {}), enabled: g("nb.enabled"), sourcer: g("nb.sourcer") };
      p.newBusiness.slabs = (p.newBusiness.slabs || []).map((sl, i) => { const m = $(`[data-slab="${i}"]`, el).value.match(/^\s*([\d,]+)\s*[–-]\s*([\d,]*)\s*@\s*([\d.]+)/); if (!m) { bad = bad || "Band format: from–to @ rate, e.g. 0–500000 @ 5"; return sl; } return { from: Number(m[1].replace(/,/g, "")), to: m[2] ? Number(m[2].replace(/,/g, "")) : null, rate: Number(m[3]) / 100 }; });
      p.expansion = { enabled: g("ex.enabled"), rate: (+g("ex.rate") || 0) / 100 };
    });
    if (bad) { toast(bad); return; }
    s.goalYear = n("s-year"); s.goal = n("s-goal"); s.staleDays = n("s-stale"); s.renewalRadarDays = n("s-radar");
    s.stages.forEach(st => { st.name = $(`[data-stname="${st.id}"]`).value; if (st.id < 6) st.prob = Number($(`[data-stprob="${st.id}"]`).value) / 100; });
    const list = (id) => $("#" + id).value.split(",").map(x => x.trim()).filter(Boolean);
    s.channels = list("l-ch"); s.sourcers = list("l-so"); s.lossReasons = list("l-lr");
    const yearChanged = s.goalYear !== db().settings.goalYear;
    S.setPath("settings", s, "Settings saved", true); S.saveBonus(b); toast("Settings saved"); if (yearChanged) S.refreshFpa(); render();
  }
  function download(name, text) { showText(name, text); }
  function exportCsv() {
    const y = db().settings.goalYear, cols = ["Deal ID", "Client", "Deal", "Type", "New/Existing", "Channel", "Sourcer", "Owner", "Stage", "Probability", "MRR", "One-time", "Term", "Start", "Close", "Contract value", y + " value", "Weighted", "Next step", "Next step date"];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = filteredDeals().map(d => { const st = C.stage(db(), d.stage), iy = C.inYear(d, y); return [d.ref || "", acct(d.accountId).name, d.name, d.type, d.type === "New" ? "New" : "Existing", d.channel, d.sourcer, d.owner, st.name, st.prob, d.mrr, d.oneTime, d.termMonths, d.startDate, d.closeDate, C.tcv(d), iy, iy * st.prob, d.nextStep, d.nextStepDate].map(q).join(","); });
    download("indexed-pipeline-" + today() + ".csv", [cols.map(q).join(","), ...rows].join("\n"), "text/csv");
  }

  /* boot */
  window.CRMToast = toast;
  function applyRole() {
    document.body.classList.toggle("ro", !S.canEdit());
    document.body.classList.toggle("not-admin", !S.isAdmin());
    $$(".nav a").forEach(a => { a.style.display = S.canSee(a.dataset.r) ? "" : "none"; });
  }
  function syncLabel() {
    const el = $("#sync"); if (!el) return;
    const m = { local: ["mute", "This browser only"], synced: ["good", "Synced" + (S.statusAt ? " · " + S.statusAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "")], saving: ["warn", "Saving…"], error: ["poor", S.error || "Not saved"], empty: ["warn", "Shared CRM empty"] }[S.status] || ["mute", S.status];
    el.innerHTML = `<span class="dot ${m[0]}"></span> ${esc(m[1])}`;
    if (S.error && S.status !== "error") { toast(S.error); S.error = ""; }
  }
  function sidebarUser() {
    const box = $("#who-box");
    if (S.mode === "cloud") box.innerHTML = `<div>${esc(S.email)}</div><div class="dim">${esc(S.roleLabel())}</div><div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button class="btn ghost sm" data-act="change-password">Change password</button><button class="btn ghost sm" data-act="sign-out">Sign out</button></div>`;
    else { box.innerHTML = `Editing as<select id="who">${opts(S.db.settings.sourcers, S.user)}</select>`; $("#who").onchange = (e) => { S.setUser(e.target.value); toast("Editing as " + e.target.value); }; }
  }
  function start() {
    $("#auth").style.display = "none"; $("#auth").innerHTML = ""; $(".shell").style.display = "";
    applyRole(); sidebarUser(); syncLabel();
    S.onStatus(syncLabel);
    S.onChange(() => { if (!document.querySelector(".modal-bg:not(#auth)")) render(); });
    window.addEventListener("hashchange", render);
    render();
  }
  function authScreen(msg) {
    const a = $("#auth"); $(".shell").style.display = "none"; a.style.display = "flex";
    a.innerHTML = `<form class="modal" style="max-width:420px" id="auth-form"><div class="logo" style="padding:0 0 4px">INDEXED</div><div class="logo-sub" style="padding:0 0 20px">Revenue CRM</div>
      <h2>Sign in</h2><p class="note" style="margin-top:-6px">Use your Indexed CRM login. Ask Karan if you need one.</p>
      <div class="form" style="grid-template-columns:1fr"><label class="f">Email<input id="a-email" type="email" autocomplete="username" required></label><label class="f">Password<input id="a-pass" type="password" autocomplete="current-password" required></label></div>
      <div class="merr warnbox" style="display:${msg ? "block" : "none"};margin-top:14px">${esc(msg || "")}</div>
      <div class="modal-foot"><button type="button" class="btn ghost" id="a-local">Offline demo</button><button class="btn" id="a-go">Sign in →</button></div></form>`;
    $("#a-local").onclick = () => { S.initLocal(); start(); };
    $("#auth-form").onsubmit = async (e) => {
      e.preventDefault(); const btn = $("#a-go"); btn.textContent = "Signing in…"; btn.disabled = true;
      try { await S.Auth.signIn($("#a-email").value.trim(), $("#a-pass").value); await cloudStart(); }
      catch (err) { authScreen(err.message); }
    };
  }
  async function cloudStart() {
    const r = await S.initCloud();
    if (r === "ok") return start();
    if (r === "norole") return authScreen("Signed in as " + S.email + ", but you don't have CRM access yet. Ask an admin to add you to crm_roles.");
    if (r === "setup") return authScreen("The CRM database isn't set up yet. An admin runs supabase/crm.sql once in the CRM's Supabase project (see README).");
    authScreen("Couldn't reach Supabase (" + (S.error || "network") + "). Try again, or use the offline demo.");
  }
  (async () => {
    if (!S.hasCloud) { S.initLocal(); return start(); }
    $(".shell").style.display = "none";
    const u = await S.Auth.restore().catch(() => null);
    if (u) await cloudStart(); else authScreen();
  })();
})();
