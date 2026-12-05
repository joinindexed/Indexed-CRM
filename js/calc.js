/* Indexed CRM — pure calculation layer (no DOM). Unit-testable in Node. */
(function (root) {
  const C = {};

  const ym = (d) => d ? d.slice(0, 7) : "";
  const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d || 1)); };
  C.daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
  C.today = () => new Date().toISOString().slice(0, 10);

  C.stage = (db, id) => db.settings.stages.find(s => s.id === Number(id)) || { name: "?", prob: 0 };
  C.isOpen = (d) => d.stage !== 6 && d.stage !== 7;
  C.isWon = (d) => d.stage === 6;

  /* Monthly schedule of a deal: [{month:'YYYY-MM', amount}] */
  C.schedule = (d) => {
    const out = [];
    if (!d.startDate) return out;
    const s = parse(d.startDate);
    const term = Math.max(1, Number(d.termMonths) || 1);
    for (let i = 0; i < term; i++) {
      const dt = new Date(Date.UTC(s.getUTCFullYear(), s.getUTCMonth() + i, 1));
      const m = dt.toISOString().slice(0, 7);
      out.push({ month: m, amount: (Number(d.mrr) || 0) + (i === 0 ? (Number(d.oneTime) || 0) : 0) });
    }
    return out;
  };

  /* Revenue a deal contributes inside a calendar year. */
  C.inYear = (d, year) => C.schedule(d).filter(r => r.month.startsWith(String(year))).reduce((a, r) => a + r.amount, 0);
  /* Total contract value. */
  C.tcv = (d) => (Number(d.mrr) || 0) * Math.max(1, Number(d.termMonths) || 1) + (Number(d.oneTime) || 0);

  C.forecastCat = (d) => {
    if (d.forecastOverride) return d.forecastOverride;
    if (d.stage === 6) return "Closed";
    if (d.stage === 7) return "Lost";
    if (d.stage >= 5) return "Commit";
    if (d.stage === 4) return "Best case";
    return "Pipeline";
  };

  C.booked = (db) => {
    const y = String(db.settings.goalYear);
    const fpa = db.fpa.rows.filter(r => r.month.startsWith(y)).reduce((a, r) => a + r.amount, 0);
    const wonPending = db.deals.filter(d => C.isWon(d) && !d.inFpa).reduce((a, d) => a + C.inYear(d, y), 0);
    return { fpa, wonPending, total: fpa + wonPending };
  };

  C.byAccountBooked = (db) => {
    const y = String(db.settings.goalYear), m = {};
    db.fpa.rows.filter(r => r.month.startsWith(y)).forEach(r => { m[r.accountId] = (m[r.accountId] || 0) + r.amount; });
    return m;
  };

  /* Open pipeline split into Anjan's three streams, valued on goal-year revenue. */
  C.pipeline = (db) => {
    const y = db.settings.goalYear;
    const buckets = { renewal: { raw: 0, weighted: 0, n: 0 }, expansion: { raw: 0, weighted: 0, n: 0 }, newbiz: { raw: 0, weighted: 0, n: 0 } };
    db.deals.filter(C.isOpen).forEach(d => {
      const v = C.inYear(d, y), p = C.stage(db, d.stage).prob;
      const k = d.type === "Renewal" ? "renewal" : (d.type === "New" ? "newbiz" : "expansion");
      buckets[k].raw += v; buckets[k].weighted += v * p; buckets[k].n++;
    });
    const raw = buckets.renewal.raw + buckets.expansion.raw + buckets.newbiz.raw;
    const weighted = buckets.renewal.weighted + buckets.expansion.weighted + buckets.newbiz.weighted;
    return { ...buckets, raw, weighted };
  };

  C.forecastByCat = (db) => {
    const y = db.settings.goalYear, o = { Commit: 0, "Best case": 0, Pipeline: 0 };
    db.deals.filter(C.isOpen).forEach(d => { const c = C.forecastCat(d); if (o[c] !== undefined) o[c] += C.inYear(d, y); });
    return o;
  };

  C.goal = (db) => {
    const b = C.booked(db), p = C.pipeline(db), g = db.settings.goal;
    const gap = Math.max(0, g - b.total);
    return {
      goal: g, booked: b, pipeline: p, gap,
      pct: Math.min(1, b.total / g),
      coverageRaw: gap ? p.raw / gap : Infinity,
      coverageWeighted: gap ? p.weighted / gap : Infinity,
      projected: b.total + p.weighted,
      shortfall: Math.max(0, g - b.total - p.weighted),
      shortfallRaw: Math.max(0, g - b.total - p.raw)
    };
  };

  /* Auto-renewals: active accounts whose contract renews by itself unless notice is given. Visibility only:
   * nothing is added to contracted revenue until a renewal is signed. */
  C.addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  /* Same day n months later, clamped to the month's last day (31 Dec + 6 → 30 Jun). Month-end dates stay month-end. */
  C.addMonths = (iso, n) => {
    const [y, m, d] = iso.split("-").map(Number), last = (yy, mm) => new Date(Date.UTC(yy, mm + 1, 0)).getUTCDate();
    const isEnd = d === last(y, m - 1), t = new Date(Date.UTC(y, m - 1 + n, 1)), ty = t.getUTCFullYear(), tm = t.getUTCMonth();
    return new Date(Date.UTC(ty, tm, isEnd ? last(ty, tm) : Math.min(d, last(ty, tm)))).toISOString().slice(0, 10);
  };
  /* Contracted revenue = what is still to be billed on active clients' signed contracts, from the CRM only.
   * A contract bills its monthly fee on its start day each month while that date is on or before its end
   * (the account's contract end is used when the contract has none, e.g. a rolling contract). Months from the
   * start of the current month onward count as remaining, plus a one-time fee whose contract starts this month or later. */
  C.contractInvoices = (c, fallbackEnd) => {
    const end = c.end || fallbackEnd; if (!c.start || !end) return null;
    const out = []; for (let k = 0, dt = c.start; dt <= end && k < 240; k++, dt = C.addMonths(c.start, k)) out.push(dt);
    return out;
  };
  C.contractRemaining = (c, fallbackEnd, today) => {
    today = today || C.today(); const from = today.slice(0, 7) + "-01";
    const inv = C.contractInvoices(c, fallbackEnd); if (!inv) return null;
    const months = inv.filter(d => d >= from).length, one = c.start >= from ? (+c.oneTime || 0) : 0;
    return { months, value: months * (+c.monthlyFee || 0) + one };
  };
  C.contractedRemaining = (db, today) => {
    today = today || C.today(); let total = 0; const rows = [];
    db.accounts.filter(a => a.status === "Active").forEach(a => (a.contracts || []).forEach(c => {
      if (c.end && c.end < today.slice(0, 7) + "-01") return;
      const r = C.contractRemaining(c, a.contractEnd, today);
      if (!r) { rows.push({ account: a, contract: c, months: 0, value: 0, noDates: true }); return; }
      total += r.value; rows.push({ account: a, contract: c, ...r });
    }));
    return { total, rows, clients: new Set(rows.filter(r => r.value > 0).map(r => r.account.id)).size };
  };

  /* Analytics: GAAP revenue (FP&A invoices) and contracted revenue (CRM contracts) by client by month, from this month on. */
  C.monthList = (from, to) => { const out = []; let [y, m] = from.split("-").map(Number); while (`${y}-${String(m).padStart(2, "0")}` <= to && out.length < 120) { out.push(`${y}-${String(m).padStart(2, "0")}`); m++; if (m > 12) { m = 1; y++; } } return out; };
  C.contractedByMonth = (db, today) => {
    today = today || C.today(); const from = today.slice(0, 7), sched = {};
    const add = (k, name, mo, v) => { if (!v || mo < from) return; sched[k] = sched[k] || { name, months: {} }; sched[k].months[mo] = (sched[k].months[mo] || 0) + v; };
    db.accounts.filter(a => a.status === "Active").forEach(a => (a.contracts || []).forEach(c => {
      if (c.end && c.end < from + "-01") return;
      const inv = C.contractInvoices(c, a.contractEnd); if (!inv) return;
      inv.forEach(dt => add(a.id, a.name, dt.slice(0, 7), +c.monthlyFee || 0));
      add(a.id, a.name, c.start.slice(0, 7), +c.oneTime || 0);
    }));
    return sched;
  };
  C.gaapByMonth = (db, today) => {
    today = today || C.today(); const from = today.slice(0, 7), sched = {};
    db.fpa.rows.filter(r => r.month >= from).forEach(r => {
      const a = r.accountId && db.accounts.find(x => x.id === r.accountId), k = a ? a.id : "fpa:" + r.client;
      sched[k] = sched[k] || { name: a ? a.name : r.client, months: {} };
      sched[k].months[r.month] = (sched[k].months[r.month] || 0) + r.amount;
    });
    db.deals.filter(d => C.isWon(d) && !d.inFpa).forEach(d => C.schedule(d).filter(r => r.month >= from).forEach(r => {
      const a = db.accounts.find(x => x.id === d.accountId), k = a ? a.id : d.accountId;
      sched[k] = sched[k] || { name: a ? a.name : "—", months: {} };
      sched[k].months[r.month] = (sched[k].months[r.month] || 0) + r.amount;
    }));
    return sched;
  };

  /* Renewal position of an auto-renewing / rolling contract. contractEnd is the end of the initial (or current fixed) term;
   * once it passes, the contract keeps renewing in renewTermMonths steps (1 = rolls monthly). */
  C.autoRenewal = (a, today) => {
    if (!a || !a.autoRenew || !a.contractEnd) return null;
    today = today || C.today();
    const notice = Math.max(0, Number(a.noticeDays) || 0), term = Math.max(1, Number(a.renewTermMonths) || 1);
    let periodEnd = a.contractEnd, renewed = 0;
    while (periodEnd < today && renewed < 600) { periodEnd = C.addMonths(periodEnd, term); renewed++; }
    const noticeBy = C.addDays(periodEnd, -notice);
    return { account: a, term, notice, monthly: term === 1, renewed: renewed > 0, initialEnd: a.contractEnd, periodEnd,
      noticeBy, renewsTo: C.addMonths(periodEnd, term), daysToNotice: C.daysBetween(today, noticeBy), daysToEnd: C.daysBetween(today, periodEnd) };
  };
  C.renewalText = (r, fd) => {
    if (!r) return "";
    if (r.monthly && r.renewed) return `Rolls monthly since ${fd(r.initialEnd)}; ${r.notice} days' notice to end. Current month ends ${fd(r.periodEnd)}`;
    if (r.monthly) return `Initial term ends ${fd(r.periodEnd)}, then rolls monthly unless notice by ${fd(r.noticeBy)} (${r.notice} days)`;
    return `${r.renewed ? "Auto-renewed; current term ends " + fd(r.periodEnd) + ", then renews" : "Ends " + fd(r.periodEnd) + ", then auto-renews"} ${r.term} months to ${fd(r.renewsTo)} unless notice by ${fd(r.noticeBy)} (${r.notice} days)`;
  };
  /* Needs attention: fixed terms that are about to auto-renew, and initial terms about to turn into monthly rolling.
   * Contracts already rolling month to month aren't listed every month. Visibility only: nothing counts as contracted until signed. */
  C.autoRenewals = (db, today) => db.accounts.filter(a => a.status === "Active").map(a => C.autoRenewal(a, today))
    .filter(r => r && !(r.monthly && r.renewed) && r.daysToEnd >= 0 && r.daysToEnd <= db.settings.renewalRadarDays).sort((x, y) => x.daysToNotice - y.daysToNotice);

  /* Renewal radar: active accounts whose contract ends within N days; flags if no open renewal deal. */
  C.renewalRadar = (db, today) => {
    today = today || C.today();
    const N = db.settings.renewalRadarDays;
    return db.accounts.filter(a => a.status === "Active" && a.contractEnd)
      .map(a => {
        const ar = C.autoRenewal(a, today), days = ar ? ar.daysToEnd : C.daysBetween(today, a.contractEnd);
        const deal = db.deals.find(d => d.accountId === a.id && d.type === "Renewal" && C.isOpen(d));
        return { account: a, days, deal, ar };
      })
      .filter(r => r.days <= N && !(r.ar && r.ar.monthly && r.ar.renewed))
      .sort((x, y) => x.days - y.days);
  };

  C.staleDeals = (db, today) => {
    today = today || C.today();
    return db.deals.filter(C.isOpen).filter(d => {
      if (!d.nextStep || !d.nextStepDate) return d.stage >= 2;
      return d.nextStepDate < today;
    });
  };

  /* Retention (net revenue retention on the opening book). */
  C.retention = (db) => {
    const r = db.settings.bonus.retention;
    const opening = db.openingBook.reduce((a, x) => a + x.mrr, 0);
    const lines = db.openingBook.map(x => {
      const a = db.accounts.find(z => z.id === x.accountId) || { name: x.accountId, status: "?", mrr: 0 };
      const current = a.status === "Active" ? (Number(a.mrr) || 0) : 0;
      return { account: a, opening: x.mrr, current };
    });
    const current = lines.reduce((a, l) => a + l.current, 0);
    const ratio = opening ? current / opening : 0;
    const variable = Number(db.settings.bonus.annualVariable) || 0;
    const factor = ratio < r.floor ? 0 : Math.min(ratio, r.cap);
    return { opening, current, ratio, factor, lines, payout: variable * r.weight * factor, max: variable * r.weight, floor: r.floor };
  };

  /* Progressive commission. */
  C.slabCommission = (amount, slabs) => {
    let total = 0; const rows = [];
    slabs.forEach(s => {
      const top = s.to == null ? Infinity : s.to;
      const inSlab = Math.max(0, Math.min(amount, top) - s.from);
      rows.push({ ...s, inSlab, commission: inSlab * s.rate });
      total += inSlab * s.rate;
    });
    return { total, rows };
  };

  C.newBusiness = (db) => {
    const nb = db.settings.bonus.newBusiness, y = String(db.settings.goalYear);
    const credit = (d) => nb.creditSourcer === "all" || d.sourcer === nb.creditSourcer;
    const eligible = (d) => d.type !== "Renewal" && credit(d);
    const value = (d) => nb.basis === "signed" ? C.tcv(d) : C.inYear(d, y);
    // Plan window: from the plan start (1 Dec 2026) to the end of the goal year.
    const from = db.settings.bonus.retention.openingDate || (y + "-01-01"), to = y + "-12-31";
    const won = db.deals.filter(d => { const w = d.wonAt || d.closeDate || ""; return C.isWon(d) && eligible(d) && w >= from && w <= to; });
    const signed = won.reduce((a, d) => a + value(d), 0);
    const open = db.deals.filter(d => C.isOpen(d) && eligible(d));
    const weightedOpen = open.reduce((a, d) => a + value(d) * C.stage(db, d.stage).prob, 0);
    return { signed, won, weightedOpen, actual: C.slabCommission(signed, nb.slabs), onTrack: C.slabCommission(signed + weightedOpen, nb.slabs) };
  };

  C.sourceMix = (db) => {
    const y = db.settings.goalYear, m = {};
    db.deals.filter(d => d.stage !== 7).forEach(d => {
      const k = d.channel || "Unknown";
      m[k] = m[k] || { open: 0, won: 0, n: 0 };
      if (C.isWon(d)) m[k].won += C.inYear(d, y); else m[k].open += C.inYear(d, y);
      m[k].n++;
    });
    return m;
  };

  C.winRate = (db) => {
    const closed = db.deals.filter(d => d.stage === 6 || d.stage === 7);
    const won = closed.filter(C.isWon).length;
    return { closed: closed.length, won, rate: closed.length ? won / closed.length : null };
  };

  C.fmt = (n, opts) => {
    if (n == null || isNaN(n)) return "—";
    const abs = Math.abs(n);
    if (opts && opts.compact) {
      if (abs >= 1e6) return "$" + (n / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
      if (abs >= 1e3) return "$" + (n / 1e3).toFixed(abs >= 1e5 ? 0 : 1).replace(/\.0$/, "") + "K";
    }
    return (n < 0 ? "-$" : "$") + Math.round(abs).toLocaleString("en-US");
  };
  C.pct = (x, dp) => x == null || !isFinite(x) ? "—" : (x * 100).toFixed(dp == null ? 0 : dp) + "%";

  root.CRM = C;
  if (typeof module !== "undefined") module.exports = C;
})(typeof window !== "undefined" ? window : globalThis);
