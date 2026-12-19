// ===== Phase 20: inventory =====
// One list of everything the shop holds: every Squarespace variant (tracked or Unlimited), the station's pre-packed kits
// and packing supplies, with units waiting to ship. Adjustments carry a reason and land in one history (KV "invlog").
// Stock changes made elsewhere (Receive, Count, Sell, returns) through /api/stock/adjust are logged here too.
const INV_REASONS = { received: "Received", found: "Found", returned: "Customer return", count: "Count correction", damaged: "Damaged / scrap",
  kit: "Used in a kit", sample: "Sample / giveaway", lost: "Lost / missing", personal: "Shop use", other: "Other", track: "Started tracking", unlimited: "Set to Unlimited (backorder)" };
async function invLogAdd(env, entries) {
  if (!env.PACK_KV || !entries.length) return;
  const log = await kvGet(env, "invlog", []);
  if (entries[0].key && log.some(e => e.key === entries[0].key)) return; // same push retried
  log.push(...entries); await kvPut(env, "invlog", log.slice(-5000));
}
// called by /api/stock/adjust after Squarespace accepted the change
async function invLogExt(env, req, b, inc, set, dec) {
  try {
    const w = whoOf(req); const t = Date.now(); const key = clip(b.key, 64); const src = clip(b.src || "", 30);
    const sku = v => (typeof VSKU !== "undefined" && VSKU[v]) || "";
    const why = /^rma-/i.test(key) ? "returned" : src === "count" ? "count" : src === "sale" ? "sale" : src === "return" ? "returned" : "";
    const out = [];
    for (const o of inc) out.push({ t, key, who: w ? w.name : "", kind: "store", vid: o.variantId, sku: sku(o.variantId), op: "inc", qty: o.quantity, reason: why || "received", src: src || "station" });
    for (const o of dec) out.push({ t, key, who: w ? w.name : "", kind: "store", vid: o.variantId, sku: sku(o.variantId), op: "dec", qty: o.quantity, reason: why || "sale", src: src || "station" });
    for (const o of set) out.push({ t, key, who: w ? w.name : "", kind: "store", vid: o.variantId, sku: sku(o.variantId), op: "set", qty: o.quantity, after: o.quantity, reason: why || "count", src: src || "station" });
    await invLogAdd(env, out);
  } catch (e) { console.log("invlog", e && e.message); }
}
async function inv20(req, env, url, body) {
  const w = whoOf(req); if (!w) return json({ error: "bad_pin" }, 401);
  const op = url.pathname.slice("/api/x/inv/".length);
  try {
    if (op === "all" && req.method === "GET") {
      let inventory = [], invErr = "";
      if (!env.SQUARESPACE_API_KEY) invErr = "Store stock isn't connected (SQUARESPACE_API_KEY is missing).";
      else { const r = await stockAll(req, env); const body = await r.json(); if (r.ok) inventory = body.inventory || []; else invErr = body.message || body.error || ("Squarespace " + r.status); }
      let pend = {}, pendErr = "";
      if (env.SHIPSTATION_API_KEY && url.searchParams.get("pending") !== "0") { try { const r = await pending(req, env); const body = await r.json(); if (r.ok) pend = body.qty || {}; else pendErr = body.message || body.error || ""; } catch (e) { pendErr = String(e.message || e); } }
      const pp = await kvGet(env, "prepack", { defs: null, counts: {} });
      const sup = await kvGet(env, "supplies", { items: null });
      const costs = (await kvGet(env, "costs", null)) || { items: {} };
      const last = {};
      for (const e of await kvGet(env, "invlog", [])) { const k = e.vid || e.id || e.sku; if (k) last[k] = { t: e.t, who: e.who, op: e.op, qty: e.qty, reason: e.reason }; }
      return json({ inventory, invErr, pending: pend, pendErr, prepack: { defs: Array.isArray(pp.defs) ? pp.defs : null, counts: pp.counts || {} }, supplies: sup.items || [], costs: costs.items || {}, last, reasons: INV_REASONS, t: Date.now() });
    }
    if (op === "log" && req.method === "GET") {
      const k = clip(url.searchParams.get("k") || "", 64); const n = Math.min(1000, Math.max(1, parseInt(url.searchParams.get("n"), 10) || 300));
      let log = await kvGet(env, "invlog", []);
      if (k) log = log.filter(e => e.vid === k || e.id === k || (e.sku && e.sku.toUpperCase() === k.toUpperCase()));
      return json({ log: log.slice(-n).reverse(), reasons: INV_REASONS });
    }
    if (op === "adjust" && req.method === "POST") {
      const b = body || {};
      const reason = INV_REASONS[b.reason] ? b.reason : ""; if (!reason) return json({ error: "bad_reason", message: "Pick a reason for the change." }, 400);
      const note = clip(b.note, 200).trim(); if (reason === "other" && !note) return json({ error: "bad_note", message: "Add a short note when the reason is Other." }, 400);
      const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 51);
      if (!lines.length) return json({ error: "no_lines" }, 400);
      if (lines.length > 50) return json({ error: "too_many", message: "50 items max per save." }, 400);
      const key = /^[A-Za-z0-9-]{8,64}$/.test(b.key || "") ? b.key : crypto.randomUUID();
      // same save sent again (lost response): report the first result, change nothing
      const prior = (await kvGet(env, "invlog", [])).filter(e => e.key === key);
      if (prior.length) return json({ ok: true, key, entries: prior, already: true });
      if (!env.PACK_KV && lines.some(l => l && (l.kind === "pp" || l.kind === "sup"))) return json({ error: "kv_not_configured", message: "Kits and supplies need the PACK_KV storage." }, 501);
      const t = Date.now(); const entries = []; const seen = new Set();
      const sqb = { incrementOperations: [], decrementOperations: [], setFiniteOperations: [], setUnlimitedOperations: [] };
      let pp = null, sup = null;
      for (const l of lines) {
        const kind = l.kind === "pp" || l.kind === "sup" ? l.kind : "store";
        const lop = ["inc", "dec", "set", "unlimited"].includes(l.op) ? l.op : ""; const qty = Number(l.qty);
        if (!lop) return json({ error: "bad_op" }, 400);
        if (lop !== "unlimited" && !(Number.isFinite(qty) && qty >= (lop === "set" ? 0 : 0.01) && qty <= 100000)) return json({ error: "bad_qty", message: "Quantities must be 0 to 100000." }, 400);
        const id = kind === "store" ? String(l.vid || "") : clip(kind === "pp" ? String(l.id || "").toUpperCase() : l.id, 40);
        if (kind === "store" && !UUID.test(id)) return json({ error: "bad_variant" }, 400);
        if (!id) return json({ error: "bad_id" }, 400);
        if (seen.has(kind + id)) return json({ error: "duplicate", message: "The same item is in the list twice." }, 400); seen.add(kind + id);
        const before = l.before == null || l.before === "" ? null : Number(l.before);
        const e = { t, key, who: w.name, kind, op: lop, qty: lop === "unlimited" ? null : qty, reason: lop === "unlimited" ? "unlimited" : reason, note, sku: clip(l.sku, 60), name: clip(l.name, 120), src: "inventory" };
        if (kind === "store") {
          if (lop !== "unlimited" && !Number.isInteger(qty)) return json({ error: "bad_qty", message: "Store stock takes whole numbers." }, 400);
          e.vid = id; e.before = Number.isFinite(before) ? before : null;
          if (lop === "inc") sqb.incrementOperations.push({ variantId: id, quantity: qty });
          if (lop === "dec") sqb.decrementOperations.push({ variantId: id, quantity: qty });
          if (lop === "set") sqb.setFiniteOperations.push({ variantId: id, quantity: qty });
          if (lop === "unlimited") sqb.setUnlimitedOperations.push(id);
          e.after = lop === "set" ? qty : lop === "unlimited" ? null : e.before == null ? null : Math.max(0, e.before + (lop === "inc" ? qty : -qty));
          if (lop === "set" && b.reason === "track") e.reason = "track";
        } else if (kind === "pp") {
          if (lop === "unlimited") return json({ error: "bad_op" }, 400);
          if (!pp) pp = await kvGet(env, "prepack", { defs: null, counts: {}, log: [], used: {} }); pp.counts = pp.counts || {}; pp.log = pp.log || [];
          if (Array.isArray(pp.defs) ? !pp.defs.some(d => d.sku === id) : !/^[A-Z0-9-]{2,40}$/.test(id)) return json({ error: "bad_id", message: "That kit isn't set up any more." }, 400);
          const cur = pp.counts[id] || 0; const q = Math.round(qty); const nv = lop === "set" ? q : Math.max(0, cur + (lop === "inc" ? q : -q));
          pp.counts[id] = nv; pp.log.push({ t, sku: id, d: nv - cur, what: lop === "set" ? "count" : INV_REASONS[reason], who: w.name });
          e.id = id; e.before = cur; e.after = nv;
        } else {
          if (lop === "unlimited") return json({ error: "bad_op" }, 400);
          if (!sup) sup = await kvGet(env, "supplies", { items: [], log: [] }); sup.items = sup.items || []; sup.log = sup.log || [];
          const it = sup.items.find(x => x.id === id); if (!it) return json({ error: "bad_id", message: "That supply item isn't set up any more." }, 400);
          const cur = it.count || 0; const nv = Math.max(0, Math.round((lop === "set" ? qty : cur + (lop === "inc" ? qty : -qty)) * 100) / 100);
          it.count = nv; sup.log.push({ t, id, d: Math.round((nv - cur) * 100) / 100, what: lop === "set" ? "count" : INV_REASONS[reason], who: w.name });
          e.id = id; e.before = cur; e.after = nv;
        }
        entries.push(e);
      }
      const ops = {}; for (const [k, v] of Object.entries(sqb)) if (v.length) ops[k] = v;
      if (Object.keys(ops).length) {
        if (!env.SQUARESPACE_API_KEY) return json({ error: "stock_not_configured", message: "Store stock isn't connected (SQUARESPACE_API_KEY is missing)." }, 501);
        const r = await sq(env, "/adjustments", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify(ops) });
        if (!(r.status === 204 || r.ok)) {
          const msg = r.status === 409 ? "Squarespace refused the change (usually a removal bigger than what's in stock, or the item changed meanwhile). Refresh and try again." : r.status === 401 || r.status === 403 ? "The Squarespace key was refused." : "Squarespace error " + r.status + ": " + r.text.slice(0, 200);
          return json({ error: r.status === 409 ? "conflict" : "squarespace_error", status: r.status, message: msg }, 502);
        }
      }
      if (pp) { pp.log = pp.log.slice(-600); await kvPut(env, "prepack", pp); }
      if (sup) { sup.log = sup.log.slice(-600); await kvPut(env, "supplies", sup); }
      await invLogAdd(env, entries);
      return json({ ok: true, key, entries });
    }
    return json({ error: "not_found" }, 404);
  } catch (e) { return json({ error: "server_error", message: String(e.message || e) }, 500); }
}
// ===== Phase 20 end =====
