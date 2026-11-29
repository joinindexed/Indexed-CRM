// Indexed CRM ↔ "Pipeline - Live Tracker" Google Sheet.
//
// The sheet's Apps Script (sheets/pipeline-sync.gs) calls this with a shared token. All comparing and CRM writing
// happens here, so the sheet script stays thin and the rules live in one place.
//
//   POST { action: "compare", rows: [sheet rows], stageLabels?: [...] }
//     → { goalYear, crm: [CRM deals as sheet rows], fpa: [per-deal FP&A check], delta: [...], nextId, fpaSyncedAt }
//   POST { action: "claim_ids", n }  → { ids: ["Indexed-020", ...] }   (shared counter with the CRM app; never reused)
//   POST { action: "apply", by: "<who>", ops: [{ op: "upsert", row, reason } | { op: "delete", id, reason }] }
//     → { results: [{ id, ok, msg }] }
//
// FP&A is READ-ONLY here (public.fpa_booked, the hourly copy). Nothing in this function writes to FP&A:
// only Karan pushes changes into the FP&A tool.
//
// Auth: header x-sync-token is checked by public.crm_sheet_token_ok(), which compares its SHA-256 with the one hash
// stored in crm_private.sheet_link. To rotate: store a new hash there and update the token in the sheet's script.
// Deploy with verify_jwt = false (the sheet has no Supabase login; the token is its credential).

const SB_URL = Deno.env.get("SUPABASE_URL")!;
const SB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { "Content-Type": "application/json" } });
const H = { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json" };

// ── parsing ──────────────────────────────────────────────────────────────────
type Row = Record<string, unknown>;
const pad = (n: number) => String(n).padStart(2, "0");
const norm = (s: unknown) => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const str = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => {
  if (v === null || v === undefined || v === "") return 0;
  if (typeof v === "number") return isFinite(v) ? v : 0;
  const s = String(v).replace(/[$,\s]/g, "");
  if (s === "" || s === "-") return 0;
  const n = Number(s.replace(/^\((.*)\)$/, "-$1"));
  return isFinite(n) ? n : 0;
};
const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
function isoDate(v: unknown): string {
  if (v === null || v === undefined || v === "") return "";
  if (typeof v === "number") return new Date(Date.UTC(1899, 11, 30) + v * 86400000).toISOString().slice(0, 10);
  const s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[-\s/]([A-Za-z]{3})[a-z]*[-\s/](\d{2,4})$/);
  if (m && MON[m[2].toLowerCase()]) { let y = +m[3]; if (y < 100) y += 2000; return `${y}-${pad(MON[m[2].toLowerCase()])}-${pad(+m[1])}`; }
  return "";
}
const stageNum = (v: unknown) => { const m = String(v ?? "").match(/^\s*(\d)/); return m ? +m[1] : 0; };
const bool = (v: unknown) => v === true || String(v).trim().toUpperCase() === "TRUE";
const refNum = (id: unknown) => { const m = String(id ?? "").match(/^Indexed-(\d+)$/i); return m ? +m[1] : 0; };
export const fmtRef = (n: number) => `Indexed-${String(n).padStart(3, "0")}`;

// The fields both sides hold. [key, label]
const FIELDS: [string, string][] = [
  ["client", "Client"], ["name", "Deal"], ["type", "Type"], ["stage", "Stage"], ["channel", "Channel"], ["sourcer", "Sourcer"],
  ["owner", "Owner"], ["mrr", "MRR"], ["oneTime", "One-time fee"], ["termMonths", "Term"], ["startDate", "Revenue start"],
  ["closeDate", "Expected close"], ["nextStep", "Next step"], ["nextStepDate", "Next step date"], ["lossReason", "Loss reason"],
  ["inFpa", "In FP&A"], ["notes", "Notes"],
];

type Deal = {
  ref: string; client: string; name: string; type: string; stage: number; channel: string; sourcer: string; owner: string;
  mrr: number; oneTime: number; termMonths: number; startDate: string; closeDate: string; nextStep: string;
  nextStepDate: string; lossReason: string; inFpa: boolean; notes: string; row?: number;
};

export function fromSheet(r: Row): Deal {
  return {
    ref: str(r.id), client: str(r.client), name: str(r.deal), type: str(r.type), stage: stageNum(r.stage),
    channel: str(r.channel), sourcer: str(r.sourcer), owner: str(r.owner), mrr: num(r.mrr), oneTime: num(r.oneTime),
    termMonths: Math.max(1, num(r.term) || 1), startDate: isoDate(r.start), closeDate: isoDate(r.close),
    nextStep: str(r.nextStep), nextStepDate: isoDate(r.nextStepDate), lossReason: str(r.lossReason), inFpa: bool(r.inFpa),
    notes: str(r.notes), row: typeof r.row === "number" ? r.row : undefined,
  };
}
function fromCrm(d: Row, accounts: Row[]): Deal {
  const a = accounts.find((x) => x.id === d.accountId);
  return {
    ref: str(d.ref), client: str(a ? a.name : ""), name: str(d.name), type: str(d.type), stage: Number(d.stage) || 0,
    channel: str(d.channel), sourcer: str(d.sourcer), owner: str(d.owner), mrr: num(d.mrr), oneTime: num(d.oneTime),
    termMonths: Math.max(1, num(d.termMonths) || 1), startDate: isoDate(d.startDate), closeDate: isoDate(d.closeDate),
    nextStep: str(d.nextStep), nextStepDate: isoDate(d.nextStepDate), lossReason: str(d.lossReason), inFpa: !!d.inFpa, notes: str(d.notes),
  };
}
const same = (k: string, a: unknown, b: unknown) =>
  k === "client" ? norm(a) === norm(b) : (typeof a === "number" || typeof b === "number") ? Math.abs(num(a) - num(b)) < 0.005 : String(a ?? "") === String(b ?? "");

// ── revenue maths (same rules as js/calc.js) ─────────────────────────────────
function schedule(d: Deal) {
  const out: { month: string; amount: number }[] = [];
  if (!d.startDate) return out;
  const [y, m] = d.startDate.split("-").map(Number);
  for (let i = 0; i < d.termMonths; i++) {
    const dt = new Date(Date.UTC(y, m - 1 + i, 1));
    out.push({ month: dt.toISOString().slice(0, 7), amount: d.mrr + (i === 0 ? d.oneTime : 0) });
  }
  return out;
}
const tcv = (d: Deal) => d.mrr * Math.max(1, d.termMonths) + d.oneTime;
const inYear = (d: Deal, y: number) => schedule(d).filter((r) => r.month.startsWith(String(y))).reduce((a, r) => a + r.amount, 0);
const revEnd = (d: Deal) => {
  if (!d.startDate) return "";
  const [y, m] = d.startDate.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + d.termMonths, 0)).toISOString().slice(0, 10);
};

// ── CRM row I/O ──────────────────────────────────────────────────────────────
async function getDoc() {
  const r = await fetch(`${SB_URL}/rest/v1/crm_data?id=eq.1&select=data,updated_at`, { headers: H });
  if (!r.ok) throw new Error("CRM read failed: " + (await r.text()));
  const a = await r.json();
  return a[0] as { data: Row & { deals: Row[]; accounts: Row[]; audit: Row[]; settings: Row }; updated_at: string };
}
async function putDoc(data: unknown, seenAt: string) {
  const r = await fetch(`${SB_URL}/rest/v1/crm_data?id=eq.1&updated_at=eq.${encodeURIComponent(seenAt)}&select=updated_at`, {
    method: "PATCH", headers: { ...H, Prefer: "return=representation" }, body: JSON.stringify({ data, updated_by: "Google Sheet sync" }),
  });
  if (!r.ok) throw new Error("CRM write failed: " + (await r.text()));
  return (await r.json()).length > 0;
}
async function getFpa() {
  const r = await fetch(`${SB_URL}/rest/v1/fpa_booked?select=client,entity,month,amount,synced_at&order=client,month`, { headers: H });
  if (!r.ok) throw new Error("FP&A copy read failed: " + (await r.text()));
  return (await r.json()) as { client: string; entity: string; month: string; amount: number; synced_at: string }[];
}

async function rpc(fn: string, args: Row) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers: H, body: JSON.stringify(args) });
  if (!r.ok) throw new Error(`${fn} failed: ` + (await r.text()));
  return r.json();
}
async function tokenOk(token: string) {
  if (!token) return false;
  const r = await fetch(`${SB_URL}/rest/v1/rpc/crm_sheet_token_ok`, { method: "POST", headers: H, body: JSON.stringify({ token }) });
  return r.ok && (await r.json()) === true;
}

// ── compare ──────────────────────────────────────────────────────────────────
type FpaRow = Awaited<ReturnType<typeof getFpa>>[number];
export function compare(sheetRows: Row[], doc: Row & { deals: Row[]; accounts: Row[]; settings: Row }, fpa: FpaRow[], stageLabels: string[]) {
  const settings = doc.settings as { goalYear: number; stages: { id: number; name: string; prob: number }[] };
  const y = Number(settings.goalYear) || new Date().getUTCFullYear();
  const stages = settings.stages || [];
  // Stage names come from CRM Settings; the sheet's Lists tab is kept in line with them by the sheet script.
  const label = (n: number) => { const st = stages.find((s) => s.id === n); return st ? `${n} · ${st.name}` : (stageLabels.find((l) => stageNum(l) === n) || ""); };
  const prob = (n: number) => (stages.find((s) => s.id === n) || { prob: 0 }).prob;

  const sheet = sheetRows.map(fromSheet).filter((d) => d.ref || d.client || d.name);
  const crm = (doc.deals || []).map((d) => fromCrm(d, doc.accounts || []));
  const nextId = fmtRef(Math.max(0, ...sheet.map((d) => refNum(d.ref)), ...crm.map((d) => refNum(d.ref))) + 1);

  const asRow = (d: Deal) => ({
    id: d.ref, client: d.client, deal: d.name, type: d.type, newExisting: d.type === "New" ? "New" : "Existing", stage: label(d.stage),
    winPct: prob(d.stage), channel: d.channel, sourcer: d.sourcer, owner: d.owner, mrr: d.mrr, oneTime: d.oneTime, term: d.termMonths,
    start: d.startDate, end: revEnd(d), close: d.closeDate, contractValue: tcv(d), valueInYear: inYear(d, y), weighted: inYear(d, y) * prob(d.stage),
    nextStep: d.nextStep, nextStepDate: d.nextStepDate, lossReason: d.lossReason, inFpa: d.inFpa, notes: d.notes,
  });

  // Delta, keyed by Deal ID.
  const count = (list: Deal[]) => list.reduce((m, d) => (d.ref && m.set(d.ref, (m.get(d.ref) || 0) + 1), m), new Map<string, number>());
  const sCount = count(sheet), cCount = count(crm);
  const delta: Row[] = [];
  const show = (k: string, d: Deal) => k === "stage" ? label(d.stage) : k === "inFpa" ? (d.inFpa ? "Yes" : "No") : (d as unknown as Row)[k];
  crm.filter((d) => !d.ref).forEach((d) => delta.push({ id: "", client: d.client, deal: d.name, status: "No Deal ID (CRM)", differences: "This CRM deal has no Deal ID yet. Open it in the CRM and save it to give it one.", suggested: "" }));
  sheet.filter((d) => !d.ref).forEach((d) => delta.push({ id: "", client: d.client, deal: d.name, status: "No Deal ID", differences: "Row has no Deal ID. The sheet menu gives it one.", suggested: "", row: d.row }));
  [...new Set([...sCount.keys(), ...cCount.keys()])].sort((a, b) => refNum(a) - refNum(b) || a.localeCompare(b)).forEach((ref) => {
    const s = sheet.find((d) => d.ref === ref), c = crm.find((d) => d.ref === ref);
    if ((sCount.get(ref) || 0) > 1 || (cCount.get(ref) || 0) > 1) {
      delta.push({ id: ref, client: (s || c)!.client, deal: (s || c)!.name, status: "Duplicate ID", differences: `Used ${sCount.get(ref) || 0}× in the sheet and ${cCount.get(ref) || 0}× in the CRM. Give one of them a new ID.`, suggested: "" });
      return;
    }
    if (s && !c) return delta.push({ id: ref, client: s.client, deal: s.name, status: "Only in sheet", differences: "Not in the CRM", suggested: "Add to CRM", row: s.row });
    if (c && !s) return delta.push({ id: ref, client: c.client, deal: c.name, status: "Only in CRM", differences: "Not in the sheet", suggested: "Add to sheet" });
    const diffs = FIELDS.filter(([k]) => !same(k, (s as unknown as Row)[k], (c as unknown as Row)[k]))
      .map(([k, l]) => `${l}: sheet ${fmtVal(show(k, s!))} · CRM ${fmtVal(show(k, c!))}`);
    if (diffs.length) delta.push({ id: ref, client: s!.client, deal: s!.name, status: "Different", differences: diffs.join("\n"), suggested: "Update CRM from sheet", row: s!.row });
  });

  // FP&A check (read-only), closed-won deals only: is the deal's revenue in the FP&A AR pipeline?
  // FP&A tracks clients, not deals. Only Karan pushes anything into FP&A.
  const accounts = (doc.accounts || []) as Row[];
  const fpaClients = [...new Set(fpa.map((r) => r.client))];
  const fpaClientFor = (client: string) => {
    const a = accounts.find((x) => norm(x.name) === norm(client));
    if (a && a.fpaClient) return String(a.fpaClient);
    const n = norm(client);
    return fpaClients.find((f) => norm(f) === n) || fpaClients.find((f) => n.length > 3 && (norm(f).includes(n) || n.includes(norm(f)))) || "";
  };
  const fpaMonths = fpa.length ? fpa.map((r) => r.month).sort() : [];
  const horizon = fpaMonths.length ? `${fpaMonths[0]} to ${fpaMonths[fpaMonths.length - 1]}` : "";
  const byRef = new Map<string, Deal>();
  crm.forEach((d) => d.ref && byRef.set(d.ref, d));
  sheet.forEach((d) => byRef.set(d.ref || `row ${d.row}`, d));            // sheet wins where both exist
  const fpaRows = [...byRef.values()].filter((d) => d.stage === 6).map((d) => {
    const fc = fpaClientFor(d.client);
    const rows = fpa.filter((r) => r.client === fc);
    const months = schedule(d).map((x) => x.month);
    const covered = months.filter((m) => rows.some((r) => r.month === m && Number(r.amount) > 0));
    const fpaAmt = rows.filter((r) => months.includes(r.month)).reduce((a, r) => a + Number(r.amount), 0);
    const status = !d.startDate ? "No revenue start" : !fc ? "Client not in FP&A" : covered.length === months.length ? "Yes" : covered.length ? `Partly (${covered.length} of ${months.length} months)` : "No";
    const ticked = d.inFpa ? "Yes" : "No";
    const isIn = status === "Yes" ? "Yes" : status.startsWith("Partly") ? "Partly" : "No";
    return {
      id: d.ref, client: d.client, deal: d.name, stage: label(d.stage), type: d.type, start: d.startDate, end: revEnd(d),
      dealValue: tcv(d), fpaClient: fc, inFpa: status, fpaInWindow: fpaAmt, monthsCovered: `${covered.length}/${months.length}`,
      tickedInFpa: ticked, check: isIn !== "Yes" ? "Won but not fully in FP&A: for Karan to review" : "",
    };
  });
  return {
    goalYear: y, stages: stages.map((s) => ({ label: `${s.id} · ${s.name}`, prob: s.prob })), nextId, crm: crm.map(asRow).sort((a, b) => refNum(a.id) - refNum(b.id)), delta, fpa: fpaRows,
    fpaSyncedAt: fpa.reduce((m, r) => (r.synced_at > m ? r.synced_at : m), ""), fpaHorizon: horizon,
  };
}
function fmtVal(v: unknown) {
  if (v === "" || v === null || v === undefined) return "(blank)";
  if (typeof v === "number") return v.toLocaleString("en-US");
  const s = String(v); return s.length > 60 ? s.slice(0, 57) + "…" : s;
}

// ── apply (sheet → CRM) ──────────────────────────────────────────────────────
type Op = { op: "upsert"; row: Row; reason?: string } | { op: "delete"; id: string; reason?: string };
export function applyOps(data: Row & { deals: Row[]; accounts: Row[]; audit: Row[] }, ops: Op[], by: string, now: string) {
  const results: { id: string; ok: boolean; msg: string }[] = [];
  const audit = (id: string, action: string, detail: string) => {
    data.audit = data.audit || [];
    data.audit.unshift({ at: now, by: "Sheet sync", email: by, entity: "deals", id, action, detail });
    if (data.audit.length > 2000) data.audit.length = 2000;
  };
  const why = (r?: string) => (r ? ` · Reason: ${r}` : "");
  for (const op of ops) {
    if (op.op === "delete") {
      const i = data.deals.findIndex((d) => d.ref === op.id);
      if (i < 0) { results.push({ id: op.id, ok: false, msg: "Not in the CRM" }); continue; }
      const [gone] = data.deals.splice(i, 1);
      audit(op.id, "delete", `${gone.name}${why(op.reason)}`);
      results.push({ id: op.id, ok: true, msg: "Deleted from CRM" });
      continue;
    }
    const s = fromSheet(op.row);
    if (!/^Indexed-\d+$/i.test(s.ref)) { results.push({ id: s.ref, ok: false, msg: "Needs a Deal ID like Indexed-001" }); continue; }
    if (!s.client || !s.name) { results.push({ id: s.ref, ok: false, msg: "Client and Deal are required" }); continue; }
    if (s.stage < 1 || s.stage > 7) { results.push({ id: s.ref, ok: false, msg: "Stage must start with 1–7" }); continue; }
    if (s.stage === 7 && !s.lossReason) { results.push({ id: s.ref, ok: false, msg: "Lost deals need a loss reason" }); continue; }
    let acct = data.accounts.find((a) => norm(a.name) === norm(s.client));
    if (!acct) {
      const base = "a-" + norm(s.client).slice(0, 24); let id = base, n = 2;
      while (data.accounts.some((a) => a.id === id)) id = base + "-" + n++;
      acct = { id, name: s.client, entity: "BH", status: s.type === "New" ? "Prospect" : "Active", icp: "", industry: "", mrr: 0, contractEnd: "", owner: s.owner, website: "", notes: "Created by the Google Sheet sync" };
      data.accounts.push(acct);
      audit(String(acct.id), "create", `${s.client} (account created by sheet sync)`);
    }
    const i = data.deals.findIndex((d) => d.ref === s.ref);
    const before = i >= 0 ? data.deals[i] : null;
    const rec: Row = {
      ...(before || { id: s.ref }), ref: s.ref, accountId: acct.id, name: s.name, type: s.type, channel: s.channel, sourcer: s.sourcer,
      owner: s.owner, stage: s.stage, mrr: s.mrr, oneTime: s.oneTime, termMonths: s.termMonths, startDate: s.startDate, closeDate: s.closeDate,
      nextStep: s.nextStep, nextStepDate: s.nextStepDate, lossReason: s.lossReason, inFpa: s.inFpa, notes: s.notes,
    };
    if (s.stage === 6 && !rec.wonAt) rec.wonAt = now.slice(0, 10);
    if (s.stage !== 6) delete rec.wonAt;
    if (before) {
      const c = fromCrm(before, data.accounts), changes = FIELDS.filter(([k]) => !same(k, (s as unknown as Row)[k], (c as unknown as Row)[k])).map(([, l]) => l);
      data.deals[i] = rec;
      audit(s.ref, "update", `${s.name} · ${changes.length ? changes.join(", ") : "no field changes"}${why(op.reason)}`);
      results.push({ id: s.ref, ok: true, msg: changes.length ? "Updated in CRM: " + changes.join(", ") : "Already matched" });
    } else {
      data.deals.push(rec);
      audit(s.ref, "create", `${s.name}${why(op.reason)}`);
      results.push({ id: s.ref, ok: true, msg: "Added to CRM" });
    }
  }
  return results;
}

// ── handler ──────────────────────────────────────────────────────────────────
Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if (!(await tokenOk(req.headers.get("x-sync-token") || ""))) return json({ error: "Wrong or missing sync token" }, 401);
  let body: Row;
  try { body = await req.json(); } catch { return json({ error: "Bad JSON" }, 400); }
  try {
    if (body.action === "compare") {
      const [doc, fpa] = await Promise.all([getDoc(), getFpa()]);
      const out = compare((body.rows as Row[]) || [], doc.data, fpa, (body.stageLabels as string[]) || []);
      await rpc("crm_bump_refs", { seen: refNum(out.nextId) - 1 });       // IDs typed into the sheet are never handed out again
      return json(out);
    }
    if (body.action === "claim_ids") {
      const n = Math.min(500, Math.max(1, Number(body.n) || 1));
      return json({ ids: await rpc("crm_claim_refs", { n }) });
    }
    if (body.action === "apply") {
      const ops = (body.ops as Op[]) || [];
      for (let attempt = 0; attempt < 5; attempt++) {
        const doc = await getDoc();
        const data = structuredClone(doc.data);
        data.deals = data.deals || []; data.accounts = data.accounts || [];
        const results = applyOps(data, ops, str(body.by), new Date().toISOString());
        if (!results.some((r) => r.ok)) return json({ results });
        if (await putDoc(data, doc.updated_at)) return json({ results });
        await new Promise((r) => setTimeout(r, 300 + Math.random() * 500));   // someone saved first: re-read and retry
      }
      return json({ error: "The CRM was busy; try again" }, 409);
    }
    return json({ error: "Unknown action" }, 400);
  } catch (e) {
    return json({ error: (e as Error).message || String(e) }, 500);
  }
});
