// ===== Phase 28b: Squarespace tracking per item =====
// Patrick (Dec 20): "Meehl.work inventory tracks everything. Squarespace inventory only tracks what's selected.
// Squarespace will not support back orders." Each item has a "Squarespace tracks stock" box. Ticked: the website gets
// Available (on hand minus waiting to ship, never below 0, so it sells out at 0). Unticked: the website shows Unlimited
// and keeps taking orders; the station still counts it and shows backorders. Patrick: "the default should be
// unlimited", so an item nobody ticked shows Unlimited. Listings made from parts follow their parts (only ticked parts
// limit them; none ticked = Unlimited). KV "sqtrack1" = { v: { variantId: true|false } }.
// Patrick (Dec 20): "We need to be able to mark not stocked items. We may have situations we order them in and we can
// get inventory but they are always going to be a order in part for customers." An order-in part (KV "orderin1" =
// { v: { variantId: true } }) is listed with Order-in parts, can hold a count when some are here (marking one starts
// its count at 0), and always shows Unlimited on Squarespace.
INV_REASONS.sqtrack = "Squarespace tracking"; INV_REASONS.orderin = "Order-in part";
async function oiMap28(env) { const m = env.PACK_KV ? await kvGet(env, "orderin1", null) : null; return (m && m.v) || {}; }
// the tracking boxes, with order-in parts forced off (Squarespace never counts them)
async function sqOv28(env) { const m = env.PACK_KV ? await kvGet(env, "sqtrack1", null) : null; const ov = Object.assign({}, (m && m.v) || {}); for (const v of Object.keys(await oiMap28(env))) ov[v] = false; return ov; }
function sqOn28(ov, x) { return !!(x && ov[x.variantId] === true); }
// variantId -> ticked, for the Inventory list
async function sqMap28(env, inventory) {
  const ov = await sqOv28(env), oi = await oiMap28(env), out = {};
  for (const x of inventory || []) if (x && x.variantId) out[x.variantId] = { on: sqOn28(ov, x), set: Object.prototype.hasOwnProperty.call(ov, x.variantId), oi: !!oi[x.variantId] };
  return out;
}
// POST /api/x/inv/sqtrack {vids:[...], on} (Lead+): saves the boxes, logs them, then updates those listings on Squarespace
async function sqtrack28(req, env, w, b) {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if ((ROLE_N[w.role] || 0) < 2) return json({ error: "role", message: "A Lead or Admin has to change what Squarespace tracks." }, 403);
  if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
  b = b || {};
  const vids = [...new Set((Array.isArray(b.vids) ? b.vids : [b.vid]).map(String))].filter(v => UUID.test(v));
  if (!vids.length) return json({ error: "bad_variant" }, 400);
  if (vids.length > 200) return json({ error: "too_many", message: "200 items max at once." }, 400);
  const on = !!b.on;
  if (on) { const oi = await oiMap28(env); if (vids.some(v => oi[v])) return json({ error: "order_in", message: "Order-in parts always show Unlimited on Squarespace. Mark it stocked first." }, 409); }
  const inv = (await libCall(env, "get", { ids: vids })).body.inventory || [];
  const byVid = {}; for (const x of inv) byVid[x.variantId] = x;
  const m = (await kvGet(env, "sqtrack1", null)) || { v: {} }; m.v = m.v || {};
  const t = Date.now(), key = "sqt-" + crypto.randomUUID(), entries = [];
  for (const v of vids) {
    const x = byVid[v]; if (!x) continue;
    const before = sqOn28(m.v, x); m.v[v] = on; if (before === on) continue;
    entries.push({ t, key, who: w.name, kind: "store", vid: v, sku: clip(x.sku || "", 60), name: clip(x.descriptor || "", 120), op: "sqtrack", qty: null, before: null, after: null,
      reason: "sqtrack", note: on ? "Squarespace tracks stock" : "Squarespace shows Unlimited", src: "inventory" });
  }
  m.t = t; await kvPut(env, "sqtrack1", m);
  if (entries.length) await invLogAdd(env, entries);
  const push = await pushAfter27(env, vids.filter(v => byVid[v]));
  return json({ ok: true, on, changed: entries.length, push, sqtrack: await sqMap28(env, inv) });
}
// POST /api/x/inv/orderin {vids:[...], on} (Lead+): mark order-in parts (on) or stocked parts (off). GET: the marked ones.
async function orderin28(req, env, w, b) {
  if (req.method === "GET") { const oi = await oiMap28(env), ids = Object.keys(oi); const inv = ids.length ? (await libCall(env, "get", { ids })).body.inventory || [] : []; return json({ orderin: inv.map(x => ({ vid: x.variantId, sku: x.sku || "" })) }); }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if ((ROLE_N[w.role] || 0) < 2) return json({ error: "role", message: "A Lead or Admin has to mark order-in parts." }, 403);
  if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
  b = b || {};
  const vids = [...new Set((Array.isArray(b.vids) ? b.vids : [b.vid]).map(String))].filter(v => UUID.test(v));
  if (!vids.length) return json({ error: "bad_variant" }, 400);
  if (vids.length > 200) return json({ error: "too_many", message: "200 items max at once." }, 400);
  const on = !!b.on;
  const inv = (await libCall(env, "get", { ids: vids })).body.inventory || [];
  const byVid = {}; for (const x of inv) if (!x.combo) byVid[x.variantId] = x;
  const m = (await kvGet(env, "orderin1", null)) || { v: {} }; m.v = m.v || {};
  const t = Date.now(), key = "oin-" + crypto.randomUUID(), entries = [], start = [];
  for (const v of vids) {
    const x = byVid[v]; if (!x || !!m.v[v] === on) continue;
    if (on) { m.v[v] = true; if (x.isUnlimited) start.push({ variantId: v, quantity: 0 }); } else delete m.v[v];
    entries.push({ t, key, who: w.name, kind: "store", vid: v, sku: clip(x.sku || "", 60), name: clip(x.descriptor || "", 120), op: "orderin", qty: null, before: null, after: null,
      reason: "orderin", note: on ? "Marked order-in part" + (x.isUnlimited ? " (count starts at 0)" : "") : "Marked stocked part", src: "inventory" });
  }
  // an order-in part the station didn't count yet starts at 0, so what comes in can be received and shipped
  if (start.length) { const r = await libCall(env, "adjust", { key, set: start }); if (r.status !== 200) return json({ error: "library", message: "The stock library said " + r.status }, 502); }
  m.t = t; await kvPut(env, "orderin1", m);
  if (entries.length) await invLogAdd(env, entries);
  const push = await pushAfter27(env, vids.filter(v => byVid[v]));
  const inv2 = (await libCall(env, "get", { ids: vids })).body.inventory || [];
  return json({ ok: true, on, changed: entries.length, push, sqtrack: await sqMap28(env, inv2), inventory: inv2 });
}
// ===== Phase 28b end =====
