/**
 * Indexed — pipeline sync between the "Pipeline - Live Tracker" Google Sheet and the Indexed CRM.
 *
 * Install (once): Extensions → Apps Script → replace everything with this file → Save →
 * reload the sheet → menu "Indexed sync" → "Set up (run once)" → allow access.
 *
 * Tabs
 *   Pipeline [Input]               where deals are entered (one row per deal, Deal ID Indexed-001, …)
 *   Pipeline [as per CRM]          read-only copy of the CRM pipeline, rewritten on every refresh
 *   Invoice tracker [as per FP&A]  closed-won deals only: is each one in the FP&A invoice tracker (AR pipeline)? Read-only.
 *   Delta                every difference between input and CRM, with a reason and an action
 *   Sync                 pick a direction, tick Run
 *
 * FP&A is never written from here. Only Karan reviews and pushes changes into the FP&A tool.
 *
 * All comparing and CRM writing happens in the CRM's Supabase function crm-sheet-sync; this script only
 * reads and writes the sheet. The token below is the sheet's credential for that function: keep the script
 * private to sheet editors. Rotate it by asking for a new one (see the CRM README).
 */
const SYNC_URL = 'https://ycucwzfnoilnuxpqhbsu.supabase.co/functions/v1/crm-sheet-sync';
const SYNC_TOKEN = '__SHEET_SYNC_TOKEN__';

const T = { input: 'Pipeline [Input]', crm: 'Pipeline [as per CRM]', fpa: 'Invoice tracker [as per FP&A]', delta: 'Delta', sync: 'Sync', lists: 'Lists' };

// Input columns are found by header text, so columns can be moved or added freely.
const IN = {
  id: 'Deal ID', client: 'Client', deal: 'Deal', type: 'Type', newExisting: 'New / existing', stage: 'Stage', channel: 'Channel',
  sourcer: 'Sourcer', owner: 'Owner', mrr: 'MRR ($)', oneTime: 'One-time fee ($)', term: 'Term (months)', start: 'Revenue start',
  close: 'Expected close', nextStep: 'Next step', nextStepDate: 'Next step date', lossReason: 'Loss reason', inFpa: 'In FP&A', notes: 'Notes',
};
const DATE_KEYS = ['start', 'close', 'nextStepDate'];
const ACTIONS = ['Add to CRM', 'Update CRM from sheet', 'Update sheet from CRM', 'Add to sheet', 'Delete from CRM', 'Remove from sheet', 'Ignore'];
const DIRECTIONS = [
  'Refresh tabs only (changes nothing)',
  'Update input sheet from CRM + FP&A',
  'Update CRM from input sheet + FP&A',
  'Update FP&A from CRM + input sheet',
];
const DELTA_HEAD = ['Deal ID', 'Client', 'Deal', 'Status', 'Differences (sheet · CRM)', 'Difference reason', 'Action', 'Result'];
const MONEY = '$#,##0;($#,##0);"-"', DATE = 'dd-mmm-yy';

// ── menu & triggers ──────────────────────────────────────────────────────────
function onOpen() {
  SpreadsheetApp.getUi().createMenu('Indexed sync')
    .addItem('Refresh CRM, FP&A and Delta tabs', 'menuRefresh')
    .addSeparator()
    .addItem('Update CRM from input sheet (all differences)', 'menuUpdateCrm')
    .addItem('Update input sheet from CRM (all differences)', 'menuUpdateSheet')
    .addItem('Run actions picked in Delta', 'menuRunDelta')
    .addSeparator()
    .addItem('Give Deal IDs to new rows', 'menuAssignIds')
    .addItem('Set up (run once)', 'setup')
    .addToUi();
}
function setup() {
  const ss = SpreadsheetApp.getActive();
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'onEditInstalled').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('onEditInstalled').forSpreadsheet(ss).onEdit().create();
  const res = refreshAll();
  SpreadsheetApp.getUi().alert('Indexed sync is set up.\n\n' + summary(res) + '\n\nPick an Action in the Delta tab, or a direction in the Sync tab, and it runs straight away.');
}
function menuRefresh() { report(refreshAll(), 'Refreshed'); }
function menuUpdateCrm() { runDirection(DIRECTIONS[2]); }
function menuUpdateSheet() { runDirection(DIRECTIONS[1]); }
function menuRunDelta() { runDeltaRows(null); }
function menuAssignIds() { const n = assignIds(); toast(n ? n + ' Deal ID(s) given' : 'Every row already has a Deal ID'); }

/** Installable onEdit (created by setup): Delta actions, the Sync tab's Run box, and IDs for new input rows. */
function onEditInstalled(e) {
  const sh = e.range.getSheet(), name = sh.getName(), row = e.range.getRow(), col = e.range.getColumn();
  try {
    if (name === T.delta && row > 1 && col === 7 && e.range.getNumRows() === 1 && e.value) runDeltaRows([row]);
    else if (name === T.sync && e.range.getA1Notation() === 'B4' && e.value === 'TRUE') {
      sh.getRange('B4').setValue(false);
      runDirection(sh.getRange('B3').getValue());
    } else if (name === T.input && row > 1) {
      const h = headerMap(sh);
      if (col !== h.id + 1) assignIds();
    }
  } catch (err) { toast('Sync error: ' + err.message, 10); setSyncStatus('Error: ' + err.message); }
}

// ── the main jobs ────────────────────────────────────────────────────────────
function refreshAll(keep) {
  const lock = LockService.getDocumentLock(); lock.waitLock(30000);
  try {
    assignIds();
    const res = compare();
    syncLists(res);
    writeCrmTab(res);
    writeFpaTab(res);
    writeDeltaTab(res, keep || {});
    setSyncStatus(summary(res), res);
    return res;
  } finally { lock.releaseLock(); }
}

function runDirection(dir) {
  dir = String(dir || DIRECTIONS[0]);
  if (dir === DIRECTIONS[0]) return report(refreshAll(), 'Refreshed');
  if (dir === DIRECTIONS[3]) {
    const res = refreshAll();
    const missing = res.fpa.filter(f => f.check).length;
    const msg = 'FP&A is not changed from this sheet: only Karan reviews and pushes changes into the FP&A tool. ' +
      'The "' + T.fpa + '" tab lists what FP&A is missing (' + missing + ' deal(s) flagged) for Karan to review.';
    setSyncStatus(msg, res); toast(msg, 10); return;
  }
  const res = compare();
  const input = readInput();
  const reasons = deltaReasons();
  if (dir === DIRECTIONS[2]) {                                   // CRM ← input
    const ops = res.delta.filter(d => d.status === 'Only in sheet' || d.status === 'Different').map(d => ({
      op: 'upsert', row: input.byId[d.id], reason: reasons[d.id] || 'Bulk: update CRM from input sheet',
    })).filter(o => o.row);
    const out = ops.length ? call({ action: 'apply', by: who(), ops: ops }).results : [];
    const after = refreshAll();
    return report(after, resultLine(out, 'CRM'));
  }
  if (dir === DIRECTIONS[1]) {                                   // input ← CRM
    const sh = sheet(T.input), h = headerMap(sh); let n = 0;
    res.delta.forEach(d => {
      const c = res.crm.find(x => x.id === d.id); if (!c) return;
      if (d.status === 'Different') { writeInputRow(sh, h, input.rowOf[d.id], c); n++; }
      if (d.status === 'Only in CRM') { writeInputRow(sh, h, nextInputRow(sh, h), c); n++; }
    });
    const after = refreshAll();
    return report(after, n + ' row(s) in the input sheet updated from the CRM');
  }
}

/** Run the Action picked on Delta rows (all rows with an action when rows is null). */
function runDeltaRows(rows) {
  const dsh = sheet(T.delta);
  const last = dsh.getLastRow(); if (last < 2) return;
  const all = dsh.getRange(2, 1, last - 1, DELTA_HEAD.length).getValues();
  const picked = all.map((r, i) => ({ row: i + 2, id: String(r[0]), status: String(r[3]), reason: String(r[5] || ''), action: String(r[6] || '') }))
    .filter(x => x.action && (!rows || rows.includes(x.row)));
  if (!picked.length) return toast('Pick an Action first');
  const res = compare(), input = readInput(), ish = sheet(T.input), h = headerMap(ish);
  const ops = [], local = {}, removeRows = [];
  picked.forEach(p => {
    const c = res.crm.find(x => x.id === p.id), s = input.byId[p.id];
    switch (p.action) {
      case 'Add to CRM': case 'Update CRM from sheet':
        if (!s) local[p.id] = 'Not in the input sheet'; else ops.push({ op: 'upsert', row: s, reason: p.reason }); break;
      case 'Delete from CRM':
        if (!c) local[p.id] = 'Not in the CRM'; else ops.push({ op: 'delete', id: p.id, reason: p.reason }); break;
      case 'Update sheet from CRM': case 'Add to sheet':
        if (!c) { local[p.id] = 'Not in the CRM'; break; }
        writeInputRow(ish, h, s ? input.rowOf[p.id] : nextInputRow(ish, h), c); local[p.id] = 'Input sheet updated from CRM'; break;
      case 'Remove from sheet':
        if (!s) local[p.id] = 'Not in the input sheet'; else { removeRows.push(input.rowOf[p.id]); local[p.id] = 'Removed from input sheet'; } break;
      case 'Ignore': local[p.id] = 'Ignored' + (p.reason ? '' : ' (add a reason)'); break;
    }
  });
  removeRows.sort((a, b) => b - a).forEach(r => ish.deleteRow(r));
  const out = ops.length ? call({ action: 'apply', by: who(), ops: ops }).results : [];
  out.forEach(r => { local[r.id] = (r.ok ? '' : 'Not done: ') + r.msg; });
  // Keep reason, action ("Ignore" only) and result on rows that still differ after the refresh.
  const keep = {};
  picked.forEach(p => { keep[p.id] = { reason: p.reason, action: p.action === 'Ignore' ? 'Ignore' : '', result: local[p.id] || '' }; });
  const after = refreshAll(keep);
  report(after, Object.keys(local).map(k => k + ': ' + local[k]).join('\n'));
}

// ── talking to the CRM ───────────────────────────────────────────────────────
function call(payload) {
  const r = UrlFetchApp.fetch(SYNC_URL, {
    method: 'post', contentType: 'application/json', headers: { 'x-sync-token': SYNC_TOKEN },
    payload: JSON.stringify(payload), muteHttpExceptions: true,
  });
  let body = {}; try { body = JSON.parse(r.getContentText() || '{}'); } catch (e) {}
  if (r.getResponseCode() !== 200) throw new Error(body.error || ('HTTP ' + r.getResponseCode()));
  return body;
}
function compare() {
  return call({ action: 'compare', rows: readInput().rows, stageLabels: listCol(1) });
}
function who() { try { return Session.getActiveUser().getEmail() || 'sheet'; } catch (e) { return 'sheet'; } }

// ── input sheet ──────────────────────────────────────────────────────────────
function sheet(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('Missing tab "' + name + '"');
  return sh;
}
function headerMap(sh) {
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
  const h = {};
  Object.keys(IN).forEach(k => { h[k] = head.indexOf(IN[k]); });
  if (h.id < 0 || h.client < 0) throw new Error('"' + sh.getName() + '" needs "Deal ID" and "Client" headers in row 1');
  return h;
}
function readInput() {
  const sh = sheet(T.input), h = headerMap(sh), tz = Session.getScriptTimeZone();
  const last = sh.getLastRow();
  const vals = last > 1 ? sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues() : [];
  const rows = [], byId = {}, rowOf = {};
  vals.forEach((r, i) => {
    const o = { row: i + 2 };
    Object.keys(IN).forEach(k => {
      let v = h[k] >= 0 ? r[h[k]] : '';
      if (v instanceof Date) v = Utilities.formatDate(v, tz, 'yyyy-MM-dd');
      o[k] = v;
    });
    if (!o.id && !o.client && !o.deal) return;
    rows.push(o);
    if (o.id) { byId[o.id] = o; rowOf[o.id] = i + 2; }
  });
  return { rows: rows, byId: byId, rowOf: rowOf };
}
function nextInputRow(sh, h) {
  const ids = sh.getRange(2, h.client + 1, Math.max(1, sh.getLastRow() - 1), 1).getValues();
  let last = 1; ids.forEach((r, i) => { if (String(r[0]).trim()) last = i + 2; });
  return last + 1;
}
/** Write a CRM deal into an input row. Only typed-in columns; formula columns (Win %, New / existing, values) are left alone. */
function writeInputRow(sh, h, row, c) {
  addClientToLists(c.client);
  const val = {
    id: c.id, client: c.client, deal: c.deal, type: c.type, stage: c.stage, channel: c.channel,
    sourcer: c.sourcer, owner: c.owner, mrr: c.mrr || '', oneTime: c.oneTime || '', term: c.term, start: c.start, close: c.close,
    nextStep: c.nextStep, nextStepDate: c.nextStepDate, lossReason: c.lossReason, inFpa: !!c.inFpa, notes: c.notes,
  };
  Object.keys(val).forEach(k => {
    if (h[k] < 0) return;
    let v = val[k];
    if (DATE_KEYS.includes(k)) v = v ? isoToDate(v) : '';
    sh.getRange(row, h[k] + 1).setValue(v);
  });
}
function addClientToLists(name) {
  const ls = SpreadsheetApp.getActive().getSheetByName(T.lists); if (!ls || !name) return;
  const col = ls.getRange(2, 12, Math.max(1, ls.getLastRow() - 1), 1).getValues().map(r => String(r[0]));
  if (col.some(v => v.toLowerCase() === String(name).toLowerCase())) return;
  ls.getRange(col.filter(Boolean).length + 2, 12).setValue(name);
}
function isoToDate(s) { const p = String(s).split('-').map(Number); return new Date(p[0], p[1] - 1, p[2]); }

/** Rows with a client or deal but no Deal ID get the next IDs from the shared counter. */
function assignIds() {
  const sh = sheet(T.input), h = headerMap(sh), last = sh.getLastRow();
  if (last < 2) return 0;
  const vals = sh.getRange(2, 1, last - 1, sh.getLastColumn()).getValues();
  const need = [];
  vals.forEach((r, i) => { if (!String(r[h.id]).trim() && (String(r[h.client]).trim() || (h.deal >= 0 && String(r[h.deal]).trim()))) need.push(i + 2); });
  if (!need.length) return 0;
  const ids = call({ action: 'claim_ids', n: need.length }).ids;
  need.forEach((row, i) => sh.getRange(row, h.id + 1).setValue(ids[i]));
  return need.length;
}

// ── Lists: stage names and goal year follow CRM Settings ─────────────────────
function listCol(col) {
  const sh = SpreadsheetApp.getActive().getSheetByName(T.lists); if (!sh) return [];
  return sh.getRange(2, col, 20, 1).getValues().map(r => String(r[0])).filter(Boolean);
}
function syncLists(res) {
  const ls = SpreadsheetApp.getActive().getSheetByName(T.lists); if (!ls || !res.stages || !res.stages.length) return;
  const old = listCol(1);
  ls.getRange(2, 1, 20, 2).clearContent();
  ls.getRange(2, 1, res.stages.length, 2).setValues(res.stages.map(s => [s.label, s.prob]));
  ls.getRange(2, 2, res.stages.length, 1).setNumberFormat('0%');
  ls.getRange('N2').setValue(res.goalYear);
  // Relabel the input sheet's stages by number if CRM Settings renamed them.
  const changed = res.stages.some(s => !old.includes(s.label));
  if (!changed) return;
  const sh = sheet(T.input), h = headerMap(sh), last = sh.getLastRow();
  if (last < 2 || h.stage < 0) return;
  const rng = sh.getRange(2, h.stage + 1, last - 1, 1);
  rng.setValues(rng.getValues().map(r => {
    const m = String(r[0]).match(/^\s*(\d)/); if (!m) return [r[0]];
    const s = res.stages.find(x => x.label.indexOf(m[1] + ' ') === 0); return [s ? s.label : r[0]];
  }));
}

// ── output tabs ──────────────────────────────────────────────────────────────
function tab(name, head) {
  const ss = SpreadsheetApp.getActive();
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear(); sh.clearConditionalFormatRules();
  sh.getDataRange().clearDataValidations();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#0A0A0A').setFontColor('#FFFFFF').setWrap(true);
  sh.setFrozenRows(1);
  // Filter buttons on every header, so any column can be sorted or filtered from the sheet.
  if (!sh.getFilter()) sh.getRange(1, 1, sh.getMaxRows(), head.length).createFilter();
  return sh;
}
function put(sh, rows, width) { if (rows.length) sh.getRange(2, 1, rows.length, width).setValues(rows); }

function writeCrmTab(res) {
  const y = res.goalYear;
  const head = ['Deal ID', 'Client', 'Deal', 'Type', 'New / existing', 'Stage', 'Win %', 'Channel', 'Sourcer', 'Owner', 'MRR ($)', 'One-time fee ($)',
    'Term (months)', 'Revenue start', 'Revenue end', 'Expected close', 'Contract value ($)', 'Value in ' + y + ' ($)', 'Weighted value ($)',
    'Next step', 'Next step date', 'Loss reason', 'In FP&A', 'Notes'];
  const sh = tab(T.crm, head);
  const d = (s) => s ? isoToDate(s) : '';
  put(sh, res.crm.map(c => [c.id, c.client, c.deal, c.type, c.newExisting, c.stage, c.winPct, c.channel, c.sourcer, c.owner, c.mrr, c.oneTime,
    c.term, d(c.start), d(c.end), d(c.close), c.contractValue, c.valueInYear, c.weighted, c.nextStep, d(c.nextStepDate), c.lossReason,
    c.inFpa ? 'Yes' : 'No', c.notes]), head.length);
  const n = Math.max(1, res.crm.length);
  sh.getRange(2, 7, n, 1).setNumberFormat('0%');
  [11, 12, 17, 18, 19].forEach(col => sh.getRange(2, col, n, 1).setNumberFormat(MONEY));
  [14, 15, 16, 21].forEach(col => sh.getRange(2, col, n, 1).setNumberFormat(DATE));
  sh.setFrozenColumns(2);
  if (!res.crm.length) sh.getRange(2, 1).setValue('The CRM pipeline is empty.');
}

function writeFpaTab(res) {
  const notes = keepColumn(T.fpa, 'Note for Karan');
  const head = ['Deal ID', 'Client', 'Deal', 'Stage', 'Type', 'Revenue start', 'Revenue end', 'Deal value ($)', 'Client in FP&A as',
    'In FP&A invoice tracker?', 'FP&A amount in deal months ($)', 'Months covered', '"In FP&A" ticked?', 'Check', 'Note for Karan'];
  const sh = tab(T.fpa, head);
  const d = (s) => s ? isoToDate(s) : '';
  put(sh, res.fpa.map(f => [f.id, f.client, f.deal, f.stage, f.type, d(f.start), d(f.end), f.dealValue, f.fpaClient || '—', f.inFpa,
    f.fpaInWindow, f.monthsCovered, f.tickedInFpa, f.check, notes[f.id] || '']), head.length);
  const n = Math.max(1, res.fpa.length);
  [8, 11].forEach(col => sh.getRange(2, col, n, 1).setNumberFormat(MONEY));
  [6, 7].forEach(col => sh.getRange(2, col, n, 1).setNumberFormat(DATE));
  sh.setFrozenColumns(2);
  const r = sh.getRange(2, 10, n, 1);
  sh.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo('Yes').setFontColor('#1E7F4F').setRanges([r]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenTextStartsWith('Partly').setFontColor('#B26A00').setRanges([r]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied('=$N2<>""').setBold(true).setFontColor('#CC0000').setRanges([sh.getRange(2, 14, n, 1)]).build(),
  ]);
  if (!res.fpa.length) sh.getRange(2, 1).setValue('No closed-won deals yet. Only Won deals (stage 6) appear here.');
  sh.getRange(1, 10).setNote('Closed-won deals only. Read-only check against the FP&A AR pipeline (copied into the CRM every hour). FP&A tracks clients, not deals, ' +
    'so a deal counts as in FP&A when its client has invoices in every month of the deal. FP&A covers ' + (res.fpaHorizon || '—') +
    '. Nothing here writes to FP&A: only Karan pushes changes into the FP&A tool.');
}

function writeDeltaTab(res, keep) {
  const old = keepDelta();
  const sh = tab(T.delta, DELTA_HEAD);
  const rows = res.delta.map(x => {
    const k = keep[x.id] || old[x.id + '|' + x.status] || {};
    return [x.id, x.client, x.deal, x.status, x.differences, k.reason || '', k.action || '', k.result || ''];
  });
  put(sh, rows, DELTA_HEAD.length);
  const n = Math.max(1, rows.length);
  sh.getRange(2, 7, n, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(ACTIONS, true).setAllowInvalid(false).build());
  sh.getRange(2, 5, n, 1).setWrap(true);
  sh.setColumnWidth(3, 260); sh.setColumnWidth(5, 380); sh.setColumnWidth(6, 260); sh.setColumnWidth(7, 170); sh.setColumnWidth(8, 260);
  sh.getRange(2, 6, n, 1).setBackground('#FFF8E1');
  sh.getRange(2, 7, n, 1).setBackground('#E0F7FA');
  if (!rows.length) sh.getRange(2, 1).setValue('No differences: the input sheet and the CRM match.');
  sh.getRange(1, 6).setNote('Why the sheet and the CRM differ (e.g. "client confirmed new price on call"). Saved in the CRM audit trail with the change.');
  sh.getRange(1, 7).setNote('Pick an action and it runs straight away. Add to CRM / Update CRM from sheet: the input row goes into the CRM. ' +
    'Update sheet from CRM / Add to sheet: the CRM deal is written into the input sheet. Delete from CRM / Remove from sheet: removes it there. Ignore: leaves both as they are.');
}
function keepColumn(name, header) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name); const out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  const v = sh.getDataRange().getValues(), c = v[0].indexOf(header);
  if (c < 0) return out;
  v.slice(1).forEach(r => { if (r[0] && r[c]) out[r[0]] = r[c]; });
  return out;
}
function keepDelta() {
  const sh = SpreadsheetApp.getActive().getSheetByName(T.delta); const out = {};
  if (!sh || sh.getLastRow() < 2) return out;
  sh.getRange(2, 1, sh.getLastRow() - 1, DELTA_HEAD.length).getValues().forEach(r => {
    if (r[0]) out[r[0] + '|' + r[3]] = { reason: r[5], action: r[6] === 'Ignore' ? 'Ignore' : '', result: r[7] };
  });
  return out;
}
function deltaReasons() {
  const k = keepDelta(), out = {};
  Object.keys(k).forEach(key => { if (k[key].reason) out[key.split('|')[0]] = k[key].reason; });
  return out;
}

// ── Sync tab ─────────────────────────────────────────────────────────────────
function ensureSyncTab() {
  const ss = SpreadsheetApp.getActive();
  let sh = ss.getSheetByName(T.sync);
  if (sh && sh.getRange('A1').getValue()) return sh;
  sh = sh || ss.insertSheet(T.sync);
  sh.getRange('A1').setValue('Pipeline sync').setFontWeight('bold').setFontSize(14);
  sh.getRange('A3:A4').setValues([['What to do'], ['Run (tick)']]).setFontWeight('bold');
  sh.getRange('B3').setValue(DIRECTIONS[0]).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(DIRECTIONS, true).build());
  sh.getRange('B4').insertCheckboxes().setValue(false);
  sh.getRange('A6:A14').setValues([['Last run'], ['Result'], [''], ['Deals in input sheet'], ['Deals in CRM'], ['Open differences'], ['FP&A flags'], ['FP&A copied at'], ['FP&A covers']]).setFontWeight('bold');
  sh.setColumnWidth(1, 190); sh.setColumnWidth(2, 520);
  return sh;
}
function setSyncStatus(msg, res) {
  const sh = ensureSyncTab();
  sh.getRange('B6').setValue(new Date()).setNumberFormat('dd-mmm-yy hh:mm');
  sh.getRange('B7').setValue(msg).setWrap(true);
  if (res) {
    sh.getRange('B9:B14').setValues([[readInput().rows.length], [res.crm.length], [res.delta.length],
      [res.fpa.filter(f => f.check).length], [res.fpaSyncedAt ? new Date(res.fpaSyncedAt) : '—'], [res.fpaHorizon || '—']]);
    sh.getRange('B13').setNumberFormat('dd-mmm-yy hh:mm');
  }
}
function summary(res) {
  const by = {}; res.delta.forEach(d => { by[d.status] = (by[d.status] || 0) + 1; });
  const parts = Object.keys(by).map(k => by[k] + ' ' + k.toLowerCase());
  return 'CRM: ' + res.crm.length + ' deals. Differences: ' + (parts.length ? parts.join(', ') : 'none') + '.';
}
function resultLine(out, where) {
  const ok = out.filter(r => r.ok).length, bad = out.filter(r => !r.ok);
  return ok + ' deal(s) written to the ' + where + (bad.length ? '. Not done: ' + bad.map(r => r.id + ' (' + r.msg + ')').join('; ') : '');
}
function report(res, msg) { setSyncStatus(msg + '\n' + summary(res), res); toast(msg, 8); }
function toast(msg, secs) { SpreadsheetApp.getActive().toast(String(msg).slice(0, 300), 'Indexed sync', secs || 5); }
