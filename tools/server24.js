// ===== Phase 24: stock library =====
// The station keeps the master stock count itself (Durable Object "StockLib"), not Squarespace (Patrick, Dec 19).
// - Every stock read/write the station makes goes through sq(); while the library is on, sq() answers the inventory
//   calls from the library, so Receive, Count, All items, Sell, kits and shipping all use the library unchanged.
// - Same meaning as Squarespace's count: units on the shelf minus units sold and not shipped yet. New web orders come
//   off when they come in (cron reads Squarespace orders, ledger KV "libord:<id>"); canceled ones go back.
// - Pick and pack listings (any listing made of parts that also sell alone: Trickler options, Henderson tray with
//   bracket, bridge 2/3-packs) hold no count of their own; their stock is the lowest the parts allow and a sale takes
//   the parts out. Trickler listings take the Trickler, FX-123 and cover; their Standard/Ultimate kit is pre-built and
//   comes off as a pre-packed kit. Counts may go negative (sold and owed).
// - Squarespace only gets a copy: every Trickler variant, kit and kit part always shows Unlimited on the site;
//   everything else gets its library count, pick and pack listings the number the parts allow (backorder prefixes
//   go Unlimited at 0, like the old sweep).
// - First run copies today's Squarespace numbers in once (Trickler combos drop their own counts).
// Kill switch: KV "lib:off" (Admin: POST /api/x/lib {action:"off"|"on"}) puts every call back on Squarespace.
INV_REASONS.web = "Web order"; INV_REASONS.webback = "Web order canceled";
const LIB_K = /*LIB_K*/{}/*END_LIB_K*/; // pick and pack SKU -> [[part SKU, qty]]
const LIB_UNL = new Set(/*LIB_UNL*/[]/*END_LIB_UNL*/); // SKUs that always show Unlimited on the site
const libAlwaysUnl = sku => { const u = String(sku || "").toUpperCase(); return LIB_UNL.has(u) || /^MS-TRK(-|$)/.test(u) || /^MS-(KIT|PK)-/.test(u); };
const libBack = (env, sku) => String(env.BACKORDER_PREFIXES || "BOT-").split(",").map(s => s.trim().toUpperCase()).filter(Boolean).some(p => String(sku || "").toUpperCase().startsWith(p));

function libView(m, ids) {
  // Squarespace-shaped rows: { variantId, sku, descriptor, isUnlimited, quantity }
  const bySku = {}; for (const [v, it] of Object.entries(m.items)) if (it.s) bySku[it.s.toUpperCase()] = v;
  const one = v => {
    const it = m.items[v]; if (!it) return null;
    const k = LIB_K[String(it.s || "").toUpperCase()];
    if (k) {
      const tr = k.map(([s, q]) => ({ p: m.items[bySku[s]], q })).filter(x => x.p && x.p.t);
      if (!tr.length) return { variantId: v, sku: it.s, descriptor: it.d || "", isUnlimited: true, quantity: 0, combo: true };
      return { variantId: v, sku: it.s, descriptor: it.d || "", isUnlimited: false, quantity: Math.min(...tr.map(x => Math.floor(x.p.q / x.q))), combo: true };
    }
    return { variantId: v, sku: it.s, descriptor: it.d || "", isUnlimited: !it.t, quantity: it.t ? it.q : 0 };
  };
  return (ids || Object.keys(m.items)).map(one).filter(Boolean);
}

export class StockLib {
  constructor(state) { this.st = state.storage; this.m = null; this.keys = null; }
  async load() {
    if (!this.m) this.m = (await this.st.get("m")) || { items: {}, importAt: 0 };
    if (!this.keys) this.keys = (await this.st.get("keys")) || {};
    return this.m;
  }
  async fetch(req) {
    const op = new URL(req.url).pathname.slice(1);
    const b = req.method === "POST" ? await req.json().catch(() => ({})) : {};
    const J = (o, s) => new Response(JSON.stringify(o), { status: s || 200, headers: { "content-type": "application/json" } });
    const m = await this.load();
    if (op === "state") return J({ importAt: m.importAt, n: Object.keys(m.items).length });
    if (op === "get") return J({ importAt: m.importAt, inventory: libView(m, Array.isArray(b.ids) ? b.ids : null) });
    if (op === "import") {
      if (m.importAt) return J({ already: true, importAt: m.importAt });
      const items = {}; let combos = 0;
      for (const it of b.inv || []) {
        if (!it || !it.variantId) continue;
        const combo = !!LIB_K[String(it.sku || "").toUpperCase()]; if (combo) combos++;
        const part = LIB_UNL.has(String(it.sku || "").toUpperCase()); // Trickler, FX-123, cover, kit parts: always counted
        items[it.variantId] = combo || (it.isUnlimited && !part) ? { s: it.sku || "", d: it.descriptor || "", t: false, q: 0 } : { s: it.sku || "", d: it.descriptor || "", t: true, q: it.isUnlimited ? 0 : (it.quantity || 0) };
      }
      m.items = items; m.importAt = Date.now(); await this.st.put("m", m);
      return J({ ok: true, importAt: m.importAt, n: Object.keys(items).length, combos });
    }
    if (op === "meta") {
      // catalog names from Squarespace; new variants join as not counted
      let added = 0;
      for (const it of b.inv || []) {
        if (!it || !it.variantId) continue; const x = m.items[it.variantId];
        if (!x) { m.items[it.variantId] = { s: it.sku || "", d: it.descriptor || "", t: false, q: 0 }; added++; }
        else { x.s = it.sku || x.s; x.d = it.descriptor || x.d; }
      }
      await this.st.put("m", m); return J({ ok: true, added });
    }
    if (op === "adjust") {
      const key = String(b.key || "");
      if (key && this.keys[key]) return J({ ok: true, already: true });
      const bySku = {}; for (const [v, it] of Object.entries(m.items)) if (it.s) bySku[it.s.toUpperCase()] = v;
      const comboOf = v => m.items[v] && LIB_K[String(m.items[v].s || "").toUpperCase()];
      const next = JSON.parse(JSON.stringify(m.items));
      const bad = (subtype, v) => J({ error: "conflict", subtype, variantId: v, sku: (m.items[v] || {}).s || "" }, 409);
      const parts = (v, n) => { const k = comboOf(v); return k ? k.map(([s, q]) => [bySku[s], q * n]).filter(x => x[0]) : [[v, n]]; };
      for (const o of b.inc || []) { if (!m.items[o.variantId]) return bad("NOT_FOUND", o.variantId); for (const [v, n] of parts(o.variantId, o.quantity)) if (next[v]) {
        // Patrick, Dec 20: "When we receive a part Meehl.work should always move that qty to counted". Stock added to an
        // item the station wasn't counting starts its count. Unlimited is only about what Squarespace shows.
        // Only when the caller says so (b.start: on-hand counts, where every add is stock really arriving). In the old
        // model an add can be the undo of a sale that took nothing, and that must stay a no-op.
        if (!next[v].t) { if (!b.start) continue; next[v].t = true; next[v].q = 0; } next[v].q += n; } }
      for (const o of b.dec || []) { if (!m.items[o.variantId]) return bad("NOT_FOUND", o.variantId); for (const [v, n] of parts(o.variantId, o.quantity)) if (next[v] && next[v].t) next[v].q -= n; }
      for (const o of b.set || []) { if (!m.items[o.variantId]) return bad("NOT_FOUND", o.variantId); if (comboOf(o.variantId)) return bad("STOCK_IS_COMBO", o.variantId); next[o.variantId].t = true; next[o.variantId].q = o.quantity; }
      for (const v of b.unl || []) { if (!m.items[v]) return bad("NOT_FOUND", v); if (comboOf(v)) return bad("STOCK_IS_COMBO", v); if (LIB_UNL.has(String(m.items[v].s || "").toUpperCase())) return bad("PART_ALWAYS_COUNTED", v); next[v].t = false; next[v].q = 0; }
      // pre-packed kits the combos use (kits are kept by the station in KV "prepack"; the Worker applies them)
      const kits = {}; const kitOf = v => { const u = String((m.items[v] || {}).s || "").toUpperCase(); return comboOf(v) && /^MS-TRK-STD/.test(u) ? "MS-PK-STD" : comboOf(v) && /^MS-TRK-ULT/.test(u) ? "MS-PK-ULT" : ""; };
      for (const o of b.dec || []) { const k = kitOf(o.variantId); if (k) kits[k] = (kits[k] || 0) + o.quantity; }
      for (const o of b.inc || []) { const k = kitOf(o.variantId); if (k) kits[k] = (kits[k] || 0) - o.quantity; }
      m.items = next; await this.st.put("m", m);
      if (key) {
        this.keys[key] = Date.now(); const ks = Object.entries(this.keys);
        if (ks.length > 1500) this.keys = Object.fromEntries(ks.sort((a, c) => c[1] - a[1]).slice(0, 1000));
        await this.st.put("keys", this.keys);
      }
      return J({ ok: true, kits });
    }
    if (op.startsWith("doc-") && typeof docOp29 === "function") { // shared docs (phase 29): one change at a time
      const run = (this.q29 || Promise.resolve()).then(() => docOp29(this.st, op, b, J)); this.q29 = run.catch(() => {}); return run; }
    return J({ error: "not_found" }, 404);
  }
}

let libCache = { at: 0, on: false };
async function libCall(env, op, body) {
  const stub = env.STOCKLIB.get(env.STOCKLIB.idFromName("main"));
  const r = await stub.fetch("https://lib/" + op, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
async function libOn(env) {
  if (!env.STOCKLIB) return false;
  if (Date.now() - libCache.at < 20000) return libCache.on;
  let on = false;
  try { if (!(await kvGet(env, "lib:off", null))) { const st = await kvGet(env, "lib:state", null); on = !!(st && st.importAt); } } catch (e) { on = false; }
  libCache = { at: Date.now(), on }; return on;
}
// a sale of a Trickler kit combo also takes one pre-packed kit (counts may go negative = owed); a put-back returns it
async function libKitApply(env, kits, key, order, who) {
  if (!kits || !env.PACK_KV) return;
  const ks = Object.entries(kits).filter(([, n]) => n); if (!ks.length) return;
  const st = await kvGet(env, "prepack", { defs: null, counts: {}, log: [], used: {} }); st.counts = st.counts || {}; st.log = st.log || []; st.used = st.used || {};
  const t = Date.now(), entries = [];
  for (const [k, n] of ks) {
    const before = st.counts[k] || 0; st.counts[k] = before - n;
    st.log.push({ t, sku: k, d: -n, what: (n > 0 ? "sold" : "put back") + (order ? " #" + order : ""), who: who || "Station" });
    entries.push({ t, key: "pk-" + key, who: who || "Station", kind: "pp", id: k, op: n > 0 ? "dec" : "inc", qty: Math.abs(n), before, after: before - n, reason: n > 0 ? "web" : "webback", note: order ? "#" + order : "", src: "lib" });
  }
  if (order) { st.used[String(order)] = t; await kvPut(env, "pkord:" + order, { t, kits }, 120); }
  st.log = st.log.slice(-600); await kvPut(env, "prepack", st); await invLogAdd(env, entries);
}
// Squarespace-shaped answers for the inventory calls (the rest of the station can't tell the difference)
async function libSq(env, path, init) {
  const R = (status, body) => ({ status, ok: status >= 200 && status < 300, body, text: body == null ? "" : JSON.stringify(body) });
  const method = (init && init.method) || "GET";
  if (method === "POST" && path === "/adjustments") {
    let b = {}; try { b = JSON.parse(init.body || "{}"); } catch (e) { return R(400, { message: "bad body" }); }
    const hdr = (init.headers || {}); const key = hdr["idempotency-key"] || hdr["Idempotency-Key"] || "";
    const r = await libCall(env, "adjust", { key, start: typeof onhand27 === "function" && !!(await onhand27(env)), inc: b.incrementOperations || [], dec: b.decrementOperations || [], set: b.setFiniteOperations || [], unl: b.setUnlimitedOperations || [] });
    if (r.status === 200) { if (!r.body.already) await libKitApply(env, r.body.kits, key || crypto.randomUUID(), String(hdr["x-order"] || ""), ""); return R(204, null); }
    if (r.body.subtype === "PART_ALWAYS_COUNTED") return R(409, { subtype: "PART_ALWAYS_COUNTED", message: (r.body.sku || "This item") + " is a Trickler part the shop counts (Trickler, FX-123, cover, kit parts). It always stays counted; set its shelf count instead." });
    return R(r.status, { subtype: r.body.subtype || null, message: r.body.subtype === "STOCK_IS_COMBO" ? (r.body.sku || "This item") + " is a pick and pack listing: its stock comes from its parts (" + ((LIB_K[String(r.body.sku || "").toUpperCase()] || []).map(x => x[0]).join(", ") || "its parts") + "). Change the parts instead." : (r.body.error || "library error") });
  }
  if (method === "GET") {
    const ids = path && path.startsWith("/") ? path.slice(1).split(",").filter(Boolean) : null;
    const r = await libCall(env, "get", { ids });
    if (r.status !== 200) return R(500, { message: "library error" });
    return R(200, { inventory: r.body.inventory, pagination: { hasNextPage: false, nextPageCursor: null } });
  }
  return R(400, { message: "not supported by the stock library" });
}
async function sq(env, path, init = {}) {
  if (await libOn(env)) return libSq(env, path, init);
  return sqReal(env, path, init);
}

async function libRealAll(env) {
  const out = []; let cursor = "";
  for (let page = 0; page < 40; page++) {
    const r = await sqReal(env, cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
    if (!r.ok) throw new Error("Squarespace inventory " + r.status);
    out.push(...((r.body && r.body.inventory) || []));
    const p = r.body && r.body.pagination; if (!p || !p.hasNextPage || !p.nextPageCursor) break; cursor = p.nextPageCursor;
  }
  return out;
}
async function libOrders(env, from, to) {
  const out = []; let url = SQ_ORD + "?modifiedAfter=" + encodeURIComponent(new Date(from).toISOString()) + "&modifiedBefore=" + encodeURIComponent(new Date(to).toISOString());
  for (let page = 0; page < 20; page++) {
    const r = await fetch(url, { headers: { authorization: "Bearer " + env.SQUARESPACE_API_KEY, "user-agent": "MeehlPackStation/1.0" } });
    if (!r.ok) throw new Error("Squarespace orders " + r.status);
    const j = await r.json(); out.push(...(j.result || []));
    const p = j.pagination; if (!p || !p.hasNextPage || !p.nextPageCursor) break;
    url = SQ_ORD + "?cursor=" + encodeURIComponent(p.nextPageCursor);
  }
  return out;
}
// new web orders come off the library once; canceled ones go back once
async function libIntake(env, importAt) {
  const now = Date.now(); const cur = (await kvGet(env, "lib:ordcur", null)) || importAt - 10 * 60e3;
  const orders = await libOrders(env, Math.min(cur, now - 60e3), now);
  let took = 0, back = 0; const entries = [];
  for (const o of orders) {
    const created = Date.parse(o.createdOn || "") || 0; if (created < importAt) continue;
    const led = await kvGet(env, "libord:" + o.id, null);
    const byNum = !led && o.orderNumber ? await kvGet(env, "libordn:" + o.orderNumber, null) : null;
    const lines = (o.lineItems || []).filter(l => l.variantId && (+l.quantity || 0) > 0);
    const agg = {}; for (const l of lines) agg[l.variantId] = (agg[l.variantId] || 0) + (+l.quantity || 0);
    const ops = Object.entries(agg).map(([variantId, quantity]) => ({ variantId, quantity }));
    const log = (op, key, reason) => lines.forEach(l => entries.push({ t: now, key, who: "Website", kind: "store", op, qty: +l.quantity || 0, reason, note: "#" + o.orderNumber, vid: l.variantId, sku: l.sku || "", name: l.productName || "", src: "web" }));
    if (o.fulfillmentStatus === "CANCELED") {
      if (led && led.took && !led.back) {
        const r = await libCall(env, "adjust", { key: "webback-" + o.id, inc: ops.slice(0, 50) });
        if (r.status === 200) { if (!r.body.already) await libKitApply(env, r.body.kits, "webback-" + o.id, o.orderNumber, "Website"); led.back = now; await kvPut(env, "libord:" + o.id, led, 120); log("inc", "webback-" + o.id, "webback"); back++; }
      } else if (!led) await kvPut(env, "libord:" + o.id, { t: now, n: o.orderNumber, took: false, cancel: true }, 120);
      continue;
    }
    if (led) continue;
    if (byNum) { await kvPut(env, "libord:" + o.id, { t: now, n: o.orderNumber, took: false, ship: true }, 120); continue; } // shipping already took it out
    if (ops.length) {
      const r = await libCall(env, "adjust", { key: "web-" + o.id, dec: ops.slice(0, 50) });
      if (r.status !== 200) { console.log("lib intake refused", o.orderNumber, JSON.stringify(r.body)); continue; }
      if (!r.body.already) await libKitApply(env, r.body.kits, "web-" + o.id, o.orderNumber, "Website");
      log("dec", "web-" + o.id, "web");
    }
    await kvPut(env, "libord:" + o.id, { t: now, n: o.orderNumber, took: true }, 120);
    if (o.orderNumber) await kvPut(env, "libordn:" + o.orderNumber, { id: o.id, t: now }, 120);
    took++;
  }
  if (entries.length) { const all = await kvGet(env, "invlog", []); all.push(...entries); await kvPut(env, "invlog", all.slice(-5000)); }
  await kvPut(env, "lib:ordcur", now - 3 * 60e3);
  return { orders: orders.length, took, back };
}
// what the website should show for each variant
async function libMirror(env, real) {
  const view = {}; for (const x of (await libCall(env, "get", {})).body.inventory || []) view[x.variantId] = x;
  const fin = [], unl = [];
  for (const it of real) {
    const v = view[it.variantId]; if (!v) continue;
    let want;
    if (libAlwaysUnl(it.sku) || v.isUnlimited) want = null;
    else if (v.quantity <= 0 && libBack(env, it.sku)) want = null;
    else want = Math.max(0, v.quantity);
    const have = it.isUnlimited ? null : (it.quantity ?? 0);
    if (want === have) continue;
    if (want === null) unl.push(it.variantId); else fin.push({ variantId: it.variantId, quantity: want });
  }
  let pushed = 0, errs = 0;
  for (let i = 0; i < fin.length + unl.length; i += 50) {
    const all = [...fin.map(x => ["f", x]), ...unl.map(x => ["u", x])].slice(i, i + 50); const body = {};
    const f = all.filter(x => x[0] === "f").map(x => x[1]), u = all.filter(x => x[0] === "u").map(x => x[1]);
    if (f.length) body.setFiniteOperations = f; if (u.length) body.setUnlimitedOperations = u;
    const r = await sqReal(env, "/adjustments", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(body) });
    if (r.status === 204 || r.ok) pushed += all.length; else { errs++; console.log("lib mirror refused", r.status, r.text.slice(0, 200)); }
  }
  return { pushed, errs };
}
// one-time (Patrick, Dec 19): the kit boxes counted on the Standard/Ultimate Trickler listings (22 / 8 in Squarespace
// right before the library started) go back as pre-packed kits, since those listings are now made from parts
async function libKitFix(env) {
  if (await kvGet(env, "lib:kitfix1", null)) return null;
  const st = await kvGet(env, "prepack", { defs: null, counts: {}, log: [], used: {} });
  if (st.kitfix1) { await kvPut(env, "lib:kitfix1", st.kitfix1); return null; } // counts already added (the marker write failed last time)
  st.counts = st.counts || {}; st.log = st.log || []; const t = Date.now(), add = { "MS-PK-STD": 22, "MS-PK-ULT": 8 }, entries = [];
  for (const [k, n] of Object.entries(add)) {
    const before = st.counts[k] || 0; st.counts[k] = before + n;
    st.log.push({ t, sku: k, d: n, what: "Kit boxes moved from the Trickler kit listing", who: "Station" });
    entries.push({ t, key: "kitfix1-" + k, who: "Station", kind: "pp", id: k, op: "inc", qty: n, before, after: before + n, reason: "found", note: "Kit boxes counted on the Trickler kit listing before the stock library", src: "lib" });
  }
  st.kitfix1 = { t, add }; await kvPut(env, "prepack", st); // marker saved with the counts, so a retry never adds twice
  await invLogAdd(env, entries); await kvPut(env, "lib:kitfix1", { t, add });
  return add;
}
// one-time (Patrick, Dec 19): there is no "Trickler + dust cover bundle"; the cover sells by itself. Drop that
// pre-packed kit; any bundles counted go back to the shelf as Tricklers and covers.
async function libBundleFix(env) {
  if (await kvGet(env, "lib:bundlefix1", null)) return null;
  const st = await kvGet(env, "prepack", { defs: null, counts: {}, log: [], used: {} }); st.counts = st.counts || {}; st.log = st.log || [];
  const K = "MS-PK-TRK-CVR", n = st.bundlefix1 ? 0 : Math.max(0, Math.floor(+st.counts[K] || 0)), t = Date.now();
  if (!st.bundlefix1) {
    let back = null;
    if (n > 0) {
      const all = (await libCall(env, "get", {})).body.inventory || []; const vid = s => (all.find(x => String(x.sku || "").toUpperCase() === s) || {}).variantId;
      const inc = ["MS-TRK", "MS-TRK-COVER-BLK"].map(s => vid(s)).filter(Boolean).map(variantId => ({ variantId, quantity: n }));
      if (inc.length) { const r = await libCall(env, "adjust", { key: "bundlefix1", inc }); if (r.status !== 200) throw new Error("library refused the bundle put-back"); back = n; }
    }
    if (Array.isArray(st.defs)) st.defs = st.defs.filter(d => d && d.sku !== K);
    const had = st.counts[K]; delete st.counts[K];
    if (had) st.log.push({ t, sku: K, d: -had, what: "Bundle removed (cover sells by itself); " + (back ? back + " Tricklers + covers back on the shelf" : "count dropped"), who: "Station" });
    st.bundlefix1 = { t, n, back }; await kvPut(env, "prepack", st);
    if (had) await invLogAdd(env, [{ t, key: "bundlefix1", who: "Station", kind: "pp", id: K, op: "set", qty: 0, before: had, after: 0, reason: "other", note: "No Trickler + cover bundle: " + (back ? back + " Tricklers and " + back + " covers put back on the shelf" : "count dropped"), src: "lib" }]);
  }
  await kvPut(env, "lib:bundlefix1", st.bundlefix1);
  return st.bundlefix1;
}
// one-time (Patrick, Dec 19: order #4260 showed the cover as "Stock not tracked"): the cover was a pre-order on
// Squarespace (Unlimited) when the library started, so it came in not counted and every receive / sale of it was
// dropped. Trickler parts (Trickler, FX-123, cover, kit parts) are always counted now. Each one that isn't gets counted
// from what the history shows since the library started: received and counted in, minus sold (its own listing and its
// share of Trickler listings), plus the cover half of any "Trickler + cover bundle" kits taken apart.
async function libTrackFix(env, importAt) {
  if (await kvGet(env, "lib:trackfix1", null)) return null;
  const all = (await libCall(env, "get", {})).body.inventory || [];
  const bySku = {}; for (const x of all) if (x.sku) bySku[String(x.sku).toUpperCase()] = x;
  const vidSku = {}; for (const x of all) vidSku[x.variantId] = String(x.sku || "").toUpperCase();
  const todo = [...LIB_UNL].map(s => bySku[s]).filter(x => x && x.isUnlimited);
  const out = {};
  if (todo.length) {
    const log = (await kvGet(env, "invlog", [])).filter(e => e.kind === "store" && e.t >= importAt && e.vid).sort((a, b) => a.t - b.t);
    const pp = await kvGet(env, "prepack", {}); const bundle = (pp.bundlefix1 && pp.bundlefix1.n) || 0;
    const set = [];
    for (const x of todo) {
      const sku = String(x.sku).toUpperCase(); let q = 0, rin = 0, sold = 0;
      for (const e of log) {
        const es = String(e.sku || vidSku[e.vid] || "").toUpperCase();
        const mult = e.vid === x.variantId ? 1 : ((LIB_K[es] || []).find(p => p[0] === sku) || [0, 0])[1];
        if (!mult) continue;
        const n = (+e.qty || 0) * mult;
        if (e.op === "inc") { q += n; rin += n; } else if (e.op === "dec") { q -= n; sold += n; } else if (e.op === "set" && mult === 1) { q = +e.qty || 0; rin = q; sold = 0; }
      }
      const b = sku === "MS-TRK-COVER-BLK" ? bundle : 0; q += b;
      set.push({ variantId: x.variantId, quantity: q }); out[sku] = { q, in: rin, sold, bundle: b };
    }
    const r = await libCall(env, "adjust", { key: "trackfix1", set });
    if (r.status !== 200) throw new Error("library refused the track fix " + JSON.stringify(r.body));
    const t = Date.now();
    await invLogAdd(env, Object.entries(out).map(([sku, o]) => ({ t, key: "trackfix1", who: "Station", kind: "store", vid: bySku[sku].variantId, sku, op: "set", qty: o.q, after: o.q, before: null, reason: "track",
      note: "Now always counted (was not counted since the library started). From history: " + o.in + " in" + (o.bundle ? " + " + o.bundle + " from bundles" : "") + ", " + o.sold + " sold = " + o.q + ". Count the shelf to confirm.", src: "lib" })));
  }
  const mark = { t: Date.now(), parts: out }; await kvPut(env, "lib:trackfix1", mark); libCache.at = 0;
  return mark;
}
async function libCron(env) {
  if (!env.STOCKLIB || !env.SQUARESPACE_API_KEY || !env.PACK_KV) return { skip: "not configured" };
  if (await kvGet(env, "lib:off", null)) return { skip: "off" };
  const real = await libRealAll(env);
  let st = (await libCall(env, "state", {})).body; const out = {};
  if (!st.importAt) {
    const r = (await libCall(env, "import", { inv: real })).body; st = { importAt: r.importAt };
    out.imported = r.n; await invLogAdd(env, [{ t: Date.now(), key: "lib-import", who: "Station", kind: "note", op: "note", qty: null, reason: "other", note: "Stock library started: copied " + r.n + " store items from Squarespace (Trickler combos now come from their parts)", src: "lib" }]);
  } else await libCall(env, "meta", { inv: real.map(x => ({ variantId: x.variantId, sku: x.sku, descriptor: x.descriptor })) });
  const ls = await kvGet(env, "lib:state", null);
  if (!ls || ls.importAt !== st.importAt) { await kvPut(env, "lib:state", { importAt: st.importAt }); libCache.at = 0; }
  try { const kf = await libKitFix(env); if (kf) out.kitfix = kf; } catch (e) { out.kitfixErr = String(e.message || e); }
  try { const bf = await libBundleFix(env); if (bf) out.bundlefix = bf; } catch (e) { out.bundlefixErr = String(e.message || e); }
  try { const tf = await libTrackFix(env, st.importAt); if (tf) out.trackfix = tf; } catch (e) { out.trackfixErr = String(e.message || e); }
  try { out.intake = await libIntake(env, st.importAt); } catch (e) { out.intakeErr = String(e.message || e); }
  try { out.mirror = await libMirror(env, real); } catch (e) { out.mirrorErr = String(e.message || e); }
  await kvPut(env, "lib:cron", { at: Date.now(), ...out });
  return out;
}
// shipping a web order the library hasn't seen yet: shipping takes it out and the intake skips it later
async function libWebOwed(env, s) {
  if (!(await libOn(env))) return false;
  const st = await kvGet(env, "lib:state", null); const created = Date.parse(s.created_at || s.order_date || "") || 0;
  if (!st || !st.importAt || created < st.importAt) return false;
  return !(await kvGet(env, "libordn:" + String(s.shipment_number || ""), null));
}
// the batch's "pre-packed kit used" call at the label: skip it when the order already took its kit
async function libKitTaken(env, order) {
  if (!(await libOn(env))) return false;
  if (await kvGet(env, "pkord:" + order, null)) return true;
  const st = await kvGet(env, "lib:state", null); const m = /^M(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(order));
  if (!st || !m) return false;
  const y = new Date().getUTCFullYear(); let t = Date.parse(y + "-" + m[1] + "-" + m[2] + "T" + m[3] + ":" + m[4] + ":" + m[5] + "-08:00");
  if (t > Date.now() + 864e5) t = Date.parse((y - 1) + "-" + m[1] + "-" + m[2] + "T" + m[3] + ":" + m[4] + ":" + m[5] + "-08:00");
  return t >= st.importAt;
}
async function libApi(req, env, w, b) {
  if (req.method === "GET") return json({ on: await libOn(env), bound: !!env.STOCKLIB, off: !!(await kvGet(env, "lib:off", null)), state: await kvGet(env, "lib:state", null), cron: await kvGet(env, "lib:cron", null), trackfix: await kvGet(env, "lib:trackfix1", null) });
  if ((ROLE_N[w.role] || 0) < 3) return json({ error: "role", message: "Only an Admin can switch the stock library." }, 403);
  if (b.action === "off") await kvPut(env, "lib:off", { t: Date.now(), who: w.name });
  else if (b.action === "on") { if (env.PACK_KV) await env.PACK_KV.delete("lib:off"); }
  else return json({ error: "bad_action" }, 400);
  libCache.at = 0; return json({ ok: true });
}
// ===== Phase 24 end =====