// ===== Phase 29: safe shared counts, auto sync, item settings, purchase orders, snapshots, serials =====
// Patrick (Dec 20): "Add all of that in please can you figure out how to fix all the issues you found as well?"
// 1. Pre-built kit counts, supplies and the inventory history lived in single KV values that every save read, changed
//    and wrote back. KV reads can be up to a minute stale, so two saves close together could lose one. They now live in
//    the stock library (one Durable Object: every change applies in order). A save merges what it changed (count
//    deltas, new history lines) into the current value instead of overwriting it. KV keeps a copy.
// 2. Ticked items (Squarespace tracks stock) are sent to Squarespace on a schedule, so shipping can't leave them stale.
// 3. Item settings (KV "itemcfg"): reorder point, reorder qty, vendor, lead days, shelf location, safety buffer, count
//    every N days. Purchase orders (doc "purch"): incoming units, receive against the PO, expected dates.
// 4. Year-end snapshots (doc "snap"), Trickler serial numbers (doc "serials").
const DOC29 = new Set(["prepack", "supplies", "invlog", "purch", "serials", "snap", "itemcfg", "holds", "counted"]);
const BASE29 = new WeakMap();
const jk29 = x => JSON.stringify(x);
// merge "next" (a caller's edited copy of "base") into "cur" (what is stored now)
function merge29(k, cur, base, next) {
  if (cur == null || base == null) return next;
  const addLog = (c, b, n, cap) => { const seen = new Set((b || []).map(jk29)); const have = new Set((c || []).map(jk29)); const out = (c || []).slice(); for (const e of n || []) { const j = jk29(e); if (!seen.has(j) && !have.has(j)) out.push(e); } return cap ? out.slice(-cap) : out; };
  if (k === "invlog") return addLog(cur, base, next, 5000);
  if (k === "prepack") {
    const out = Object.assign({}, cur, { counts: Object.assign({}, cur.counts || {}) });
    const nc = next.counts || {}, bc = base.counts || {};
    for (const s of new Set([...Object.keys(nc), ...Object.keys(bc)])) {
      if (!(s in nc)) { delete out.counts[s]; continue; } // a kit taken off the list
      const d = (nc[s] || 0) - (bc[s] || 0); if (d) out.counts[s] = (out.counts[s] || 0) + d;
    }
    if (jk29(next.defs) !== jk29(base.defs)) out.defs = next.defs;
    out.log = addLog(cur.log, base.log, next.log, 600);
    out.used = Object.assign({}, cur.used || {}, next.used || {});
    for (const f of Object.keys(next)) if (!["counts", "defs", "log", "used"].includes(f) && jk29(next[f]) !== jk29(base[f])) out[f] = next[f];
    for (const f of Object.keys(base)) if (!(f in next)) delete out[f];
    return out;
  }
  if (k === "supplies") {
    const bi = {}, ci = {}; for (const x of base.items || []) bi[x.id] = x; for (const x of cur.items || []) ci[x.id] = x;
    const items = (next.items || []).map(n => { const b = bi[n.id], c = ci[n.id]; const it = Object.assign({}, n); if (b && c) it.count = Math.round(((+c.count || 0) + (+n.count || 0) - (+b.count || 0)) * 100) / 100; return it; });
    const out = Object.assign({}, cur, next, { items, log: addLog(cur.log, base.log, next.log, 600) });
    if (next.items == null) out.items = cur.items;
    return out;
  }
  if (k === "purch" || k === "serials" || k === "snap" || k === "itemcfg" || k === "holds" || k === "counted") {
    // maps keyed by id: take the ids this save changed or added; keep everyone else's
    const out = Object.assign({}, cur);
    for (const id of Object.keys(next)) if (jk29(next[id]) !== jk29(base[id])) out[id] = next[id];
    for (const id of Object.keys(base)) if (!(id in next)) delete out[id];
    return out;
  }
  return next;
}
// Durable Object side (StockLib hands "doc*" ops here)
async function docOp29(st, op, b, J) {
  const key = "doc:" + String(b.k || "");
  if (!DOC29.has(String(b.k || ""))) return J({ error: "bad_doc" }, 400);
  if (op === "doc-get") { const v = await st.get(key); return J(v === undefined ? { has: false } : { has: true, v }); }
  if (op === "doc-seed") { const v = await st.get(key); if (v !== undefined) return J({ has: true, v }); await st.put(key, b.v); return J({ has: true, v: b.v, seeded: true }); }
  if (op === "doc-put") { const cur = await st.get(key); const v = b.base === undefined ? b.v : merge29(b.k, cur === undefined ? null : cur, b.base, b.v); await st.put(key, v); return J({ ok: true, v }); }
  if (op === "doc-log") { // append history lines; a key already there is a retried save
    const cur = (await st.get(key)) || []; const es = Array.isArray(b.entries) ? b.entries : [];
    if (es.length && es[0].key && cur.some(e => e.key === es[0].key)) return J({ ok: true, already: true });
    const v = cur.concat(es).slice(-5000); await st.put(key, v); return J({ ok: true, n: v.length, v });
  }
  return J({ error: "not_found" }, 404);
}
const _kvGet29 = kvGet, _kvPut29 = kvPut;
kvGet = async function (env, key, def) {
  if (!env.STOCKLIB || !DOC29.has(key)) return _kvGet29(env, key, def);
  let r = await libCall(env, "doc-get", { k: key });
  if (r.status !== 200) return _kvGet29(env, key, def);
  if (!r.body.has) { const kv = await _kvGet29(env, key, null); if (kv == null) return def; r = await libCall(env, "doc-seed", { k: key, v: kv }); }
  const v = r.body.v; if (v == null || typeof v !== "object") return v == null ? def : v;
  if (key !== "invlog") BASE29.set(v, JSON.parse(JSON.stringify(v))); // history is only appended (doc-log)
  return v;
};
kvPut = async function (env, key, val, ttlDays) {
  if (!env.STOCKLIB || !DOC29.has(key)) return _kvPut29(env, key, val, ttlDays);
  const base = val && typeof val === "object" ? BASE29.get(val) : undefined;
  const r = await libCall(env, "doc-put", { k: key, v: val, base });
  if (r.status !== 200) return _kvPut29(env, key, val, ttlDays);
  const v = r.body.v; if (v && typeof v === "object" && key !== "invlog") BASE29.set(val, JSON.parse(JSON.stringify(v)));
  try { await _kvPut29(env, key, v, ttlDays); } catch (e) {} // copy kept in KV
};
const _invLogAdd29 = invLogAdd;
invLogAdd = async function (env, entries) {
  if (!entries || !entries.length) return;
  if (!env.STOCKLIB) return _invLogAdd29(env, entries);
  await kvGet(env, "invlog", []); // seeds the library from KV the first time
  const r = await libCall(env, "doc-log", { k: "invlog", entries });
  if (r.status !== 200) return _invLogAdd29(env, entries);
  if (Array.isArray(r.body.v)) try { await _kvPut29(env, "invlog", r.body.v); } catch (e) {} // copy kept in KV
  await counted31(env, entries.filter(e => (e.vid || e.id) && e.key !== "onhand1").map(e => ({ k: e.vid || e.id, f: e.t, c: e.op === "set" ? e.t : 0 })));
};

// ----- auto sync: ticked items go to Squarespace every 20 minutes (cron runs every 2) -----
// Patrick, Dec 20: "FX123 boxes are the boxes they come in so we don't need to worry about them" when ordering boxes.
// Dec 21: "we need to be able to like not track stock so we don't get an error for it... the box needs to be there, and
// included in recipes". So the row stays and is marked nt (not tracked) once; Packaging > Boxes > Count stock changes it.
const OWNBOX30 = /^fx-?123 box$/i;
async function supOwnBox36(env) {
  if (!env.PACK_KV || (await kvGet(env, "sup:ownbox2", null))) return null;
  const st = await kvGet(env, "supplies", null); let n = 0;
  if (st && Array.isArray(st.items)) { for (const it of st.items) if (!it.nt && (OWNBOX30.test(String(it.box || "")) || OWNBOX30.test(String(it.name || "")))) { it.nt = true; n++; } if (n) await kvPut(env, "supplies", st); }
  await kvPut(env, "sup:ownbox2", { t: Date.now(), n }); return n;
}
// One time (Dec 21): a supplies editor save from a page with an old or empty list put counts back or dropped rows
// (Patrick: "Where did all of the boxes that I had already counted in inventory go?"). The history still has every
// count. For each supply counted since Dec 20: the last count, plus what labels and receipts changed after it, is what
// the count should be. A row that is gone comes back; a count that differs is put right. Box presets with no row come
// back at 0. Nothing else is touched. KV supfix1 holds the report.
async function supFix33(env) {
  if (!env.PACK_KV || (await kvGet(env, "supfix1", null))) return null;
  const st = await kvGet(env, "supplies", null); if (!st || !Array.isArray(st.items)) { await kvPut(env, "supfix1", { t: Date.now(), n: 0, none: true }); return 0; }
  st.log = st.log || []; const T0 = Date.parse("2026-12-20T08:00:00Z"), t = Date.now(), r2 = v => Math.round(v * 100) / 100;
  const sid = n => String(n || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40);
  const presets = await kvGet(env, "presets", null); const boxOf = {}; for (const p of Array.isArray(presets) ? presets : []) if (p && p.name && !OWNBOX30.test(p.name)) boxOf[sid(p.name)] = p.name;
  const last = {}; for (const e of await kvGet(env, "invlog", [])) if (e.kind === "sup" && e.id && e.op === "set" && e.t >= T0 && e.after != null) last[e.id] = e;
  const byId = {}; for (const it of st.items) byId[it.id] = it; const done = [], entries = [];
  const full = st.log.length >= 600 ? st.log[0].t : 0; // the supplies log only goes back this far
  for (const [id, S] of Object.entries(last)) {
    if (OWNBOX30.test(String(S.name || ""))) continue;
    const want = Math.max(0, r2(S.after + st.log.filter(l => l.id === id && l.t > S.t && !/^(removed|restored)/.test(l.what || "")).reduce((a, l) => a + (+l.d || 0), 0)));
    const it = byId[id];
    if (!it) { const box = boxOf[id] || ""; const n = { id, name: clip(S.name || box || id, 60), count: want, low: box ? 10 : 0, box, perLabel: 0, lead: box ? 14 : 7, unit: box ? "boxes" : "", cost: 0 }; st.items.push(n); byId[id] = n;
      done.push({ id, name: n.name, before: null, after: want }); st.log.push({ t, id, d: want, what: "restored", who: "Station" }); }
    else if (r2(it.count) !== want && !(full && full > S.t)) { const before = it.count; it.count = want; done.push({ id, name: it.name, before, after: want }); st.log.push({ t, id, d: r2(want - before), what: "restored", who: "Station" }); }
    else continue;
    const d = done[done.length - 1];
    entries.push({ t, key: "supfix1-" + id, who: "Station", kind: "sup", id, name: clip(d.name, 120), op: "set", qty: want, before: d.before, after: want, reason: "count", src: "supfix", note: "Put back from the count on " + dayKey(new Date(S.t)) + (d.before == null ? " (the row had been dropped by a supplies save)" : " (a supplies save had changed it)") });
  }
  for (const [id, name] of Object.entries(boxOf)) if (!byId[id] && !st.items.some(x => x.box && sid(x.box) === id)) { st.items.push({ id, name, count: 0, low: 10, box: name, perLabel: 0, lead: 14, unit: "boxes", cost: 0 }); done.push({ id, name, before: null, after: 0, nocount: true }); }
  if (done.length) { st.log = st.log.slice(-600); await kvPut(env, "supplies", st); if (entries.length) await invLogAdd(env, entries); }
  await kvPut(env, "supfix1", { t, n: done.length, items: done.slice(0, 200) });
  return done.length;
}
// One time (Dec 21): receipts from Dec 20 on that never reached the count. The Receive page left a not-counted item
// alone unless "Switch to count" was ticked, and a PO receipt skipped not-counted lines. Each missed receipt is added
// once (the stock library remembers the key), and the history says where it came from.
async function recvFix31(env) {
  if (!env.PACK_KV || !(await onhand27(env)) || (await kvGet(env, "recvfix1", null))) return null;
  const inv = (await libCall(env, "get", {})).body.inventory || []; const byVid = {}; for (const x of inv) byVid[x.variantId] = x;
  const log = await kvGet(env, "invlog", []); const T0 = Date.parse("2026-12-20T08:00:00Z"); const skipped = [];
  // each receipt: stock first, then its own history line. Both remember the key, so a run that stops half way picks up
  // where it left off and still writes the line for a receipt whose stock already went in.
  const add = async (key, vid, q, sku, name, note, t) => {
    const x = byVid[vid]; if (!x || x.combo || !(q > 0)) return;
    // a shelf count after the receipt already saw those units on the shelf
    if (log.some(e => e.vid === vid && e.op === "set" && e.t > t)) { skipped.push({ sku: clip(sku || x.sku, 60), qty: q, why: "counted after it was received" }); return; }
    if (log.some(e => e.key === key)) return; // done on an earlier run
    const r = await libCall(env, "adjust", { key, start: true, inc: [{ variantId: vid, quantity: q }] }); if (r.status !== 200) return;
    const b0 = x.isUnlimited ? 0 : x.quantity; if (!r.body.already) { x.isUnlimited = false; x.quantity = b0 + q; }
    const cur = x.isUnlimited ? q : x.quantity;
    await invLogAdd(env, [{ t: Date.now(), key, who: "Station", kind: "store", vid, sku: clip(sku || x.sku, 60), name: clip(name || x.descriptor, 120), op: "inc", qty: q, before: cur - q, after: cur, reason: "received", note, src: "recvfix" }]);
  };
  for (let i = 0; i < 4; i++) for (const e of await kvGet(env, "recv:" + dayKey(new Date(Date.now() - i * 86400000)), [])) {
    if (e.t < T0 || !(e.s === "unlimited" || e.s === "saved") || !e.vid) continue;
    await add("recvfix1-" + e.t + "-" + e.vid, e.vid, Math.round(+e.q || 0), e.sku, [e.n, e.o].filter(Boolean).join(" · "), "Received " + dayKey(new Date(e.t)) + (e.who ? " by " + e.who : "") + (e.ref ? " (" + e.ref + ")" : "") + ", added to the count now. A shelf count confirms it.", e.t);
  }
  for (const p of Object.values(await kvGet(env, "purch", {}))) for (const r of p.rec || []) for (const g of r.lines || []) {
    const l = (p.lines || []).find(x => x.sku === g.sku); if (!l || !l.vid || r.t < T0) continue;
    if (log.some(e => e.key === r.key && e.vid === l.vid)) continue; // that receipt did reach the count
    await add("recvfix1-" + r.key + "-" + l.vid, l.vid, Math.round(+g.qty || 0), l.sku, l.name, "Received on PO " + p.n + " " + dayKey(new Date(r.t)) + ", added to the count now. A shelf count confirms it.", r.t);
  }
  // the report is read back from the history, so it covers every run
  const done = (await kvGet(env, "invlog", [])).filter(e => e.src === "recvfix");
  if (done.length) await pushAfter27(env, [...new Set(done.map(d => d.vid))]);
  await kvPut(env, "recvfix1", { t: Date.now(), n: done.length, units: done.reduce((a, d) => a + d.qty, 0), items: done.slice(0, 200).map(d => ({ sku: d.sku, name: d.name, qty: d.qty, after: d.after })), skipped: skipped.slice(0, 100) });
  return done.length;
}
// when each item was last counted on the shelf and first seen (doc "counted": { vid or id: { c, f } }). Kept apart from
// the history, which only holds the last 5,000 changes.
async function counted31(env, marks) { // marks: [{ k, c?, f? }]
  try { if (!marks.length || !env.STOCKLIB) return; const all = await kvGet(env, "counted", {}); let ch = false;
    for (const m of marks) { if (!m.k) continue; const o = Object.assign({}, all[m.k] || {}); if (m.c && !(o.c >= m.c)) { o.c = m.c; ch = true; } if (m.f && !(o.f <= m.f)) { o.f = m.f; ch = true; } all[m.k] = o; }
    if (ch) await kvPut(env, "counted", all); } catch (e) { console.log("counted31", e && e.message); }
}
async function autoPush29(env) {
  try { await recvFix31(env); } catch (e) { console.log("recvFix31", e && e.message); }
  try { await skuFix32(env); } catch (e) { console.log("skuFix32", e && e.message); }
  try { await supFix33(env); } catch (e) { console.log("supFix33", e && e.message); }
  try { await supOwnBox36(env); } catch (e) { console.log("supOwnBox36", e && e.message); }
  if (!env.PACK_KV || !env.SQUARESPACE_API_KEY || !(await onhand27(env))) return { skip: true };
  const last = await kvGet(env, "push29", null); if (last && Date.now() - last.at < 20 * 60e3) return { skip: true };
  const ov = await sqOv28(env); const vids = Object.keys(ov).filter(v => ov[v] === true);
  await kvPut(env, "push29", { at: Date.now() });
  if (!vids.length) return { none: true };
  const r = await libPush27(env, vids); await kvPut(env, "push29", { at: Date.now(), pushed: r.pushed, errs: r.errs, changes: (r.changes || []).slice(0, 50) });
  return { pushed: r.pushed, errs: r.errs };
}

// ----- item settings -----
const CFG29_F = { rp: [0, 100000], rq: [0, 100000], lead: [0, 365], buf: [0, 100000], every: [0, 365] };
function cfgClean29(c) {
  const o = {}; c = c || {};
  for (const [f, [lo, hi]] of Object.entries(CFG29_F)) if (c[f] !== "" && c[f] != null && Number.isFinite(+c[f])) o[f] = Math.max(lo, Math.min(hi, Math.round(+c[f])));
  if (c.vendor) o.vendor = clip(c.vendor, 60).trim(); if (c.loc) o.loc = clip(c.loc, 30).trim();
  if (c.sq) o.sq = clip(String(c.sq).toUpperCase(), 60).trim(); // the Squarespace SKU when it differs (old SQ codes)
  return o;
}
// ----- purchase orders: { id: {id, n, vendor, made, by, eta, note, status, lines:[{sku, vid, name, qty, got, cost}]} } -----
function poStatus29(p) { const ls = p.lines || []; if (p.status === "cancelled") return "cancelled"; if (!ls.length) return "draft"; const got = ls.reduce((a, l) => a + Math.min(l.got || 0, l.qty), 0), all = ls.reduce((a, l) => a + l.qty, 0); return got >= all ? "received" : got > 0 ? "partial" : (p.sent ? "open" : "draft"); }
// landed cost: freight, duty and other charges on a PO are spread over its lines (by line value, or by units when the
// lines have no cost), so each line carries what a unit really cost to get on the shelf
const money29 = v => v === "" || v == null || !Number.isFinite(+v) || +v < 0 ? 0 : Math.min(1e6, Math.round(+v * 100) / 100);
function land29(p) {
  const x = p.extra || {}; const extra = (x.freight || 0) + (x.duty || 0) + (x.other || 0); const ls = p.lines || [];
  const byVal = p.split !== "qty" && ls.some(l => l.cost > 0);
  const wt = l => byVal ? (l.cost || 0) * l.qty : l.qty; const W = ls.reduce((a, l) => a + wt(l), 0);
  for (const l of ls) {
    if (l.cost == null && !extra) { l.landed = null; continue; }
    l.landed = Math.round(((l.cost || 0) + (extra && W > 0 && l.qty > 0 ? extra * wt(l) / W / l.qty : 0)) * 10000) / 10000;
  }
  return p;
}
// holds: units set aside for one order or customer (doc "holds": { id: {id, vid, sku, sq, name, qty, order, who, until, note, by, t} })
const today29 = () => new Date(Date.now() - 8 * 3600e3).toISOString().slice(0, 10);
async function holds29(env, all, write) {
  all = all || await kvGet(env, "holds", {}); let gone = 0; const t = today29();
  for (const h of Object.values(all)) if (h.until && h.until < t) { delete all[h.id]; gone++; }
  if (gone && write !== false) await kvPut(env, "holds", all);
  const list = Object.values(all); if (!list.length) return [];
  // an order already waiting in ShipStation is counted as waiting to ship: its hold only puts it first in line
  let byNum = {}; try { byNum = (await pendAll27(env)).byNum || {}; } catch (e) {}
  return list.map(h => { const o = h.order && byNum[h.order]; const w = o ? (o[c27(h.sq || h.sku)] || o[c27(h.sku)] || 0) : 0; return Object.assign({}, h, { eff: Math.max(0, h.qty - w), queued: !!o }); }).sort((a, z) => a.t - z.t);
}
async function held29(env) { const m = {}; for (const h of await holds29(env, null, false)) if (h.eff) m[h.vid] = (m[h.vid] || 0) + h.eff; return m; }
// the label for a held order was bought: its holds are done
async function holdShip29(env, num) {
  try { if (!num) return; const all = await kvGet(env, "holds", {}); const ids = Object.values(all).filter(h => h.order && String(h.order) === String(num)).map(h => h.id); if (!ids.length) return;
    for (const id of ids) delete all[id]; await kvPut(env, "holds", all); } catch (e) { console.log("holdShip29", e && e.message); }
}
async function x29(req, env, url, w, b) {
  const op = url.pathname.slice("/api/x/inv2/".length); b = b || {};
  const lead = (ROLE_N[w.role] || 0) >= 2, need = () => json({ error: "role", message: "A Lead or Admin has to do that." }, 403);
  try {
    if (op === "cfg") {
      if (req.method === "GET") return json({ cfg: await kvGet(env, "itemcfg", {}), counted: await kvGet(env, "counted", {}), unmatched: await unmatched27(env), skufix: await kvGet(env, "skufix1", null) });
      if (!lead) return need();
      const sku = clip(String(b.sku || "").toUpperCase(), 60); if (!sku) return json({ error: "bad_sku" }, 400);
      const all = await kvGet(env, "itemcfg", {}); const c = cfgClean29(Object.assign({}, b.cfg, { sq: b.sq && String(b.sq).toUpperCase() !== sku ? b.sq : "" }));
      if (Object.keys(c).filter(k => k !== "sq").length) all[sku] = c; else delete all[sku];
      await kvPut(env, "itemcfg", all);
      await invLogAdd(env, [{ t: Date.now(), key: "cfg-" + crypto.randomUUID(), who: w.name, kind: "store", sku, name: clip(b.name, 120), op: "cfg", qty: null, reason: "cfg", note: Object.entries(c).map(([k, v]) => k + " " + v).join(", ") || "settings cleared", src: "inventory" }]);
      return json({ ok: true, cfg: all });
    }
    if (op === "po") {
      const all = await kvGet(env, "purch", {});
      if (req.method === "GET") { const list = Object.values(all).sort((a, z) => (z.made || 0) - (a.made || 0)); list.forEach(p => p.st = poStatus29(p)); return json({ po: list }); }
      if (!lead) return need();
      const act = String(b.action || "");
      if (act === "save") {
        const id = /^po-[a-z0-9-]{4,40}$/.test(b.id || "") ? b.id : "po-" + Date.now().toString(36);
        const old = all[id];
        const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 100).map(l => ({ sku: clip(String(l.sku || "").toUpperCase(), 60), vid: UUID.test(l.vid || "") ? l.vid : "", name: clip(l.name, 120), qty: Math.max(0, Math.min(100000, Math.round(+l.qty || 0))), got: 0, cost: l.cost === "" || l.cost == null || !Number.isFinite(+l.cost) ? null : Math.round(+l.cost * 100) / 100 })).filter(l => l.sku && l.qty > 0);
        if (old) for (const l of lines) { const o = (old.lines || []).find(x => x.sku === l.sku); if (o) l.got = Math.min(o.got || 0, l.qty); }
        const n = old ? old.n : Object.keys(all).length + 1;
        all[id] = { id, n, vendor: clip(b.vendor, 60).trim(), made: old ? old.made : Date.now(), by: old ? old.by : w.name, eta: /^\d{4}-\d{2}-\d{2}$/.test(b.eta || "") ? b.eta : "", note: clip(b.note, 300), sent: !!b.sent || !!(old && old.sent), status: "", lines, rec: old ? old.rec || [] : [],
          extra: b.extra ? { freight: money29(b.extra.freight), duty: money29(b.extra.duty), other: money29(b.extra.other) } : (old && old.extra) || { freight: 0, duty: 0, other: 0 }, split: (b.split || (old && old.split)) === "qty" ? "qty" : "value" };
        land29(all[id]);
        await kvPut(env, "purch", all); return json({ ok: true, po: all[id] });
      }
      const p = all[String(b.id || "")]; if (!p) return json({ error: "not_found", message: "That purchase order isn't there any more." }, 404);
      if (act === "cancel") { p.status = "cancelled"; await kvPut(env, "purch", all); return json({ ok: true, po: p }); }
      if (act === "delete") { if (poStatus29(p) !== "draft" && poStatus29(p) !== "cancelled") return json({ error: "has_receipts", message: "Only a draft or cancelled PO can be deleted." }, 409); delete all[p.id]; await kvPut(env, "purch", all); return json({ ok: true }); }
      if (act === "receive") {
        // lines: [{sku, qty}] -> stock goes up through the station's normal stock adjust (logged as Received, Squarespace updated)
        const key = /^[A-Za-z0-9-]{8,64}$/.test(b.key || "") ? b.key : crypto.randomUUID();
        if ((p.rec || []).some(r => r.key === key)) return json({ ok: true, already: true, po: p });
        const got = []; const inc = [];
        for (const r of (Array.isArray(b.lines) ? b.lines : []).slice(0, 100)) {
          const l = (p.lines || []).find(x => x.sku === String(r.sku || "").toUpperCase()); const q = Math.round(+r.qty || 0);
          if (!l || !(q > 0) || q > 100000) continue;
          got.push({ sku: l.sku, qty: q }); if (l.vid) inc.push({ variantId: l.vid, quantity: q, sku: l.sku, name: l.name });
        }
        if (!got.length) return json({ error: "nothing", message: "Type how many arrived." }, 400);
        land29(p);
        const inv = inc.length ? (await libCall(env, "get", { ids: inc.map(x => x.variantId) })).body.inventory || [] : [];
        const tracked = new Set(inv.filter(x => !x.combo).map(x => x.variantId)); // an item not counted yet starts its count with what arrived
        const ops = inc.filter(x => tracked.has(x.variantId)).map(x => ({ variantId: x.variantId, quantity: x.quantity }));
        if (ops.length) {
          const r = await sq(env, "/adjustments", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ incrementOperations: ops }) });
          if (!(r.status === 204 || r.ok)) return json({ error: "stock", message: "Stock didn't take the receipt (" + r.status + "). Nothing was saved." }, 502);
          const before = {}; for (const x of inv) before[x.variantId] = x.isUnlimited ? 0 : x.quantity;
          await invLogAdd(env, inc.filter(x => tracked.has(x.variantId)).map(x => ({ t: Date.now(), key, who: w.name, kind: "store", vid: x.variantId, sku: x.sku, name: clip(x.name, 120), op: "inc", qty: x.quantity, before: before[x.variantId], after: before[x.variantId] + x.quantity, reason: "received", note: "PO " + p.n + (p.vendor ? " · " + p.vendor : ""), src: "po" })));
          await pushAfter27(env, ops.map(o => o.variantId));
        }
        for (const g of got) { const l = p.lines.find(x => x.sku === g.sku); l.got = (l.got || 0) + g.qty; }
        // landed cost feeds Pricing & margin: a moving average of what's on the shelf and what just came in
        const costed = [];
        if (b.cost !== false) try {
          const c = (await kvGet(env, "costs", null)) || { items: {}, fee: { pct: 2.9, fixed: 0.3 } }; c.items = c.items || {}; const meta = await kvGet(env, "costmeta", {}); const oh = {}; for (const x of inv) oh[x.variantId] = x.isUnlimited ? 0 : x.quantity;
          for (const g of got) { const l = p.lines.find(x => x.sku === g.sku); if (!l || l.landed == null) continue;
            const old = c.items[l.sku], have = Math.max(0, +oh[l.vid] || 0);
            const nv = Math.round((old != null && have > 0 ? (have * old + g.qty * l.landed) / (have + g.qty) : l.landed) * 100) / 100;
            if (old == null || Math.abs(old - nv) > 0.004) { c.items[l.sku] = nv; costed.push({ sku: l.sku, before: old ?? null, after: nv, landed: l.landed });
              meta[l.sku] = Object.assign({}, meta[l.sku] || {}, { note: "Landed cost from PO " + p.n + " (" + l.landed.toFixed(2) + " a unit" + (old != null && have > 0 ? ", averaged with " + have + " on the shelf at " + (+old).toFixed(2) : "") + ")", src: "PO " + p.n, t: Date.now(), who: w.name }, p.vendor ? { sup: p.vendor } : {}); } }
          if (costed.length) { c.t = Date.now(); c.who = w.name; await kvPut(env, "costs", c); await kvPut(env, "costmeta", meta);
            await invLogAdd(env, [{ t: Date.now(), key: "cost-" + key, who: w.name, kind: "note", op: "note", qty: null, reason: "other", note: "PO " + p.n + " set " + costed.length + " cost" + (costed.length === 1 ? "" : "s") + " from landed cost: " + costed.slice(0, 8).map(x => x.sku + " " + x.after.toFixed(2)).join(", "), src: "po" }]); }
        } catch (e) { console.log("landed cost", e && e.message); }
        p.rec = (p.rec || []).concat([{ key, t: Date.now(), who: w.name, lines: got }]).slice(-200);
        await kvPut(env, "purch", all);
        return json({ ok: true, po: Object.assign({ st: poStatus29(p) }, p), counted: ops.length, notCounted: got.length - ops.length, costed });
      }
      return json({ error: "bad_action" }, 400);
    }
    if (op === "counted" && req.method === "POST") { // shelf counts that matched: nothing changed, but the item was counted
      const ks = (Array.isArray(b.keys) ? b.keys : []).slice(0, 2000).map(k => clip(String(k), 60)).filter(Boolean);
      await counted31(env, ks.map(k => ({ k, c: Date.now(), f: Date.now() }))); return json({ ok: true, n: ks.length, counted: await kvGet(env, "counted", {}) });
    }
    if (op === "recvfix" && req.method === "GET") return json({ fix: await kvGet(env, "recvfix1", null) });
    if (op === "supfix" && req.method === "GET") return json({ fix: await kvGet(env, "supfix1", null) });
    if (op === "skufix" && req.method === "GET") return json({ fix: await kvGet(env, "skufix1", null) });
    if (op === "hold") {
      const all = await kvGet(env, "holds", {});
      if (req.method === "GET") return json({ holds: await holds29(env, all) });
      if (!lead) return need();
      if (b.action === "release") {
        const h = all[String(b.id || "")];
        if (h) { delete all[h.id]; await kvPut(env, "holds", all);
          await invLogAdd(env, [{ t: Date.now(), key: "holdrel-" + h.id, who: w.name, kind: "store", vid: h.vid, sku: h.sku, name: h.name, op: "hold", qty: h.qty, reason: "other", note: "Released hold of " + h.qty + (h.order ? " for #" + h.order : "") + (h.who ? " · " + h.who : ""), src: "inventory" }]);
          await pushAfter27(env, [h.vid]); }
        return json({ ok: true, holds: await holds29(env, all) });
      }
      const vid = UUID.test(b.vid || "") ? b.vid : "", qty = Math.round(+b.qty || 0);
      if (!vid) return json({ error: "bad_item" }, 400);
      if (!(qty > 0 && qty <= 100000)) return json({ error: "bad_qty", message: "Type how many to hold." }, 400);
      const order = clip(String(b.order || "").trim().replace(/^#/, ""), 40), forWho = clip(String(b.who || ""), 60).trim();
      if (!order && !forWho) return json({ error: "who", message: "Say which order or customer it's held for." }, 400);
      const id = "h-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
      all[id] = { id, vid, sku: clip(String(b.sku || "").toUpperCase(), 60), sq: clip(String(b.sq || "").toUpperCase(), 60), name: clip(b.name, 120), qty, order, who: forWho, until: /^\d{4}-\d{2}-\d{2}$/.test(b.until || "") ? b.until : "", note: clip(b.note, 200), by: w.name, t: Date.now() };
      await kvPut(env, "holds", all);
      await invLogAdd(env, [{ t: Date.now(), key: "hold-" + id, who: w.name, kind: "store", vid, sku: all[id].sku, name: all[id].name, op: "hold", qty, reason: "other", note: "Held " + qty + (order ? " for #" + order : "") + (forWho ? " · " + forWho : "") + (all[id].until ? " until " + all[id].until : ""), src: "inventory" }]);
      await pushAfter27(env, [vid]);
      return json({ ok: true, hold: all[id], holds: await holds29(env, all) });
    }
    if (op === "snap") {
      const all = await kvGet(env, "snap", {});
      if (req.method === "GET") { const id = url.searchParams.get("id"); if (id) return json({ snap: all[id] || null }); return json({ snaps: Object.values(all).map(s => ({ id: s.id, t: s.t, who: s.who, label: s.label, units: s.units, value: s.value, n: (s.rows || []).length })).sort((a, z) => z.t - a.t) }); }
      if (!lead) return need();
      if (b.action === "delete") { delete all[String(b.id || "")]; await kvPut(env, "snap", all); return json({ ok: true }); }
      // the page sends the rows it shows (on hand, cost); the server stamps and keeps them
      const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, 3000).map(r => ({ sku: clip(r.sku, 60), name: clip(r.name, 120), kind: clip(r.kind, 8), qty: +r.qty || 0, cost: r.cost == null || !Number.isFinite(+r.cost) ? null : +r.cost }));
      const id = "snap-" + Date.now().toString(36);
      const units = rows.reduce((a, r) => a + Math.max(0, r.qty), 0), value = Math.round(rows.reduce((a, r) => a + (r.cost != null && r.qty > 0 ? r.cost * r.qty : 0), 0) * 100) / 100;
      all[id] = { id, t: Date.now(), who: w.name, label: clip(b.label, 80) || "Inventory snapshot", rows, units, value };
      const ids = Object.values(all).sort((a, z) => z.t - a.t).map(s => s.id); for (const old of ids.slice(24)) delete all[old]; // keep 24
      await kvPut(env, "snap", all); return json({ ok: true, snap: { id, t: all[id].t, units, value, n: rows.length } });
    }
    if (op === "serial") {
      const all = await kvGet(env, "serials", {});
      if (req.method === "GET") {
        const q = clip(String(url.searchParams.get("q") || "").trim().toUpperCase(), 40), order = clip(url.searchParams.get("order") || "", 40);
        const list = Object.entries(all).map(([s, v]) => Object.assign({ serial: s }, v));
        return json({ serials: (q ? list.filter(x => x.serial.includes(q)) : order ? list.filter(x => String(x.order) === order) : list.sort((a, z) => z.t - a.t).slice(0, 200)) });
      }
      const serial = clip(String(b.serial || "").trim().toUpperCase(), 40); if (!/^[A-Z0-9-]{3,40}$/.test(serial)) return json({ error: "bad_serial", message: "Serials are 3 to 40 letters, digits or dashes." }, 400);
      if (b.action === "remove") { if (!lead) return need(); delete all[serial]; await kvPut(env, "serials", all); return json({ ok: true }); }
      const order = clip(String(b.order || ""), 40); if (!order) return json({ error: "bad_order" }, 400);
      if (all[serial] && String(all[serial].order) !== order) return json({ error: "used", message: "Serial " + serial + " is already on order " + all[serial].order + "." }, 409);
      all[serial] = { order, sku: clip(b.sku, 60), t: Date.now(), who: w.name, name: clip(b.name, 80) };
      await kvPut(env, "serials", all); return json({ ok: true, serial, rec: all[serial] });
    }
    return json({ error: "not_found" }, 404);
  } catch (e) { return json({ error: "server_error", message: String(e.message || e) }, 500); }
}
// ===== Phase 29 end =====
