// Copies FP&A booked revenue (AR pipeline, per client per invoice month, USD) into the CRM project's fpa_booked table.
// Runs hourly from .github/workflows/sync-fpa.yml. No dependencies (Node 20+ fetch).
//
// Env (GitHub repo > Settings > Secrets and variables > Actions):
//   FPA_SUPABASE_URL, FPA_SERVICE_KEY   FP&A project (read only: this script only GETs forecast_data)
//   CRM_SUPABASE_URL, CRM_SERVICE_KEY   CRM project (writes fpa_booked)
// Same basis as the FP&A dashboard's revenue forecast: invoice month (invoiceDate, else invoiceMonth) and usdValue.

const env = (k) => { const v = process.env[k]; if (!v) { console.error(`Missing ${k}`); process.exit(1); } return v.replace(/\/$/, ""); };
const FPA = env("FPA_SUPABASE_URL"), FPA_KEY = env("FPA_SERVICE_KEY"), CRM = env("CRM_SUPABASE_URL"), CRM_KEY = env("CRM_SERVICE_KEY");
const hdr = (key, extra) => ({ apikey: key, Authorization: `Bearer ${key}`, ...(extra || {}) });
const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function monthOf(r) {
  const d = /^(\d{4})-(\d{2})/.exec(String(r.invoiceDate || ""));
  if (d) return `${d[1]}-${d[2]}`;
  const m = /^([A-Za-z]{3})[a-z]*\s+(\d{4})$/.exec(String(r.invoiceMonth || "").trim());
  if (m && MONTHS[m[1].toLowerCase()]) return `${m[2]}-${String(MONTHS[m[1].toLowerCase()]).padStart(2, "0")}`;
  const iso = /^(\d{4})-(\d{2})/.exec(String(r.invoiceMonth || ""));
  return iso ? `${iso[1]}-${iso[2]}` : null;
}

export function aggregate(ar) {
  const m = new Map();
  for (const r of ar) {
    const month = monthOf(r); if (!month) continue;
    const client = String(r.client || "Unknown").trim(), entity = String(r.entity || "BH").toUpperCase();
    const k = `${client}||${entity}||${month}`;
    m.set(k, (m.get(k) || 0) + (Number(r.usdValue) || 0));
  }
  return [...m].map(([k, amount]) => { const [client, entity, month] = k.split("||"); return { client, entity, month, amount: Math.round(amount * 100) / 100 }; });
}

async function main() {
  const r = await fetch(`${FPA}/rest/v1/forecast_data?id=eq.1&select=ar_fcst`, { headers: hdr(FPA_KEY) });
  if (!r.ok) throw new Error(`FP&A read failed: HTTP ${r.status} ${await r.text()}`);
  const rows = await r.json();
  let ar = rows[0] && rows[0].ar_fcst;
  if (typeof ar === "string") ar = JSON.parse(ar);
  if (!Array.isArray(ar)) throw new Error("FP&A ar_fcst is not an array");
  const out = aggregate(ar), stamp = new Date().toISOString();
  out.forEach(x => x.synced_at = stamp);
  if (!out.length) throw new Error("FP&A returned no AR rows; refusing to wipe the CRM copy");

  const up = await fetch(`${CRM}/rest/v1/fpa_booked?on_conflict=client,entity,month`, {
    method: "POST", headers: hdr(CRM_KEY, { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates,return=minimal" }), body: JSON.stringify(out)
  });
  if (!up.ok) throw new Error(`CRM write failed: HTTP ${up.status} ${await up.text()}`);
  // Remove rows FP&A no longer has (deleted or moved months).
  const del = await fetch(`${CRM}/rest/v1/fpa_booked?synced_at=lt.${encodeURIComponent(stamp)}`, { method: "DELETE", headers: hdr(CRM_KEY, { Prefer: "return=minimal" }) });
  if (!del.ok) throw new Error(`CRM cleanup failed: HTTP ${del.status} ${await del.text()}`);
  const total = out.reduce((a, x) => a + x.amount, 0);
  console.log(`Synced ${out.length} client-months from ${ar.length} AR rows · total $${Math.round(total).toLocaleString("en-US")} · ${stamp}`);
}

if (import.meta.url === `file://${process.argv[1]}`) main().catch(e => { console.error(e.message); process.exit(1); });
