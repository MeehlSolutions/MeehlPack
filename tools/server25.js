// ===== Phase 25: pricing & margin =====
// Patrick (Dec 19): "put in cost in the inventory sheet ... I want this to be my pricing sheet as well ... show margin
// for admin or lead users". Costs stay in KV "costs".items (same place Reports > Profit uses); supplier and notes go
// in KV "costmeta". Prices come from the Squarespace products API (cached 30 min), else the pricing sheet's website
// price. The first open copies the pricing sheet (Meehl_Solutions_Pricing_Sheet, landed cost column) in once.
// Only Leads and Admins can see or change costs; packers get no costs in Inventory.
const PRICE_SEED = /*PRICE_SEED*/{}/*END_PRICE_SEED*/;
const PRICE_SEED_AT = "2026-12-19";
const SQ_PROD = "https://api.squarespace.com/1.1/commerce/products";
// Dec 20 2026, Patrick: "Update the cost on MDT stuff we added it's 30% off retail". One-time, marker KV costs:mdt1.
const COST_PATCH_MDT1 = {"MDT-WEIGHT-MLOK-QD-2PK":41.99,"MDT-WEIGHT-MLOK-2PK":41.99,"MDT-MAG-308-12-NB":55.99,"MDT-BAGRIDER-ELITE-FLAT":41.99,"MDT-BAGRIDER-ELITE-ANGLED":41.99,"MDT-SPARE-ROUND-MLOK":34.99,"MDT-CKYEPOD-G3-COMPACT":419.99};
async function costPatchMdt1(env) {
  if (await kvGet(env, "costs:mdt1", null)) return null;
  const c = (await kvGet(env, "costs", null)) || { items: {}, fee: { pct: 2.9, fixed: 0.3 } }; c.items = c.items || {};
  const meta = await kvGet(env, "costmeta", {}); const t = Date.now();
  for (const [sku, v] of Object.entries(COST_PATCH_MDT1)) { c.items[sku] = v; meta[sku] = Object.assign({}, meta[sku] || {}, { sup: "MDT", note: "30% off MDT retail", src: "Patrick Dec 20 2026", t, who: "Station" }); }
  c.t = t; await kvPut(env, "costs", c); await kvPut(env, "costmeta", meta);
  await invLogAdd(env, [{ t, key: "costmdt1", who: "Station", kind: "note", op: "note", qty: null, reason: "other", note: "Set costs for 7 new MDT items at 30% off MDT retail", src: "price" }]);
  await kvPut(env, "costs:mdt1", { t, n: Object.keys(COST_PATCH_MDT1).length });
  return true;
}
async function priceSeedOnce(env, who) {
  if (await kvGet(env, "costs:seed1", null)) return null;
  const c = (await kvGet(env, "costs", null)) || { items: {}, fee: { pct: 2.9, fixed: 0.3 } }; c.items = c.items || {};
  const meta = await kvGet(env, "costmeta", {}); const t = Date.now(); let n = 0, changed = 0;
  for (const [sku, s] of Object.entries(PRICE_SEED)) {
    if (s.c == null) continue; // a price only (listing made from parts)
    if (c.items[sku] != null && Math.abs(c.items[sku] - s.c) > 0.004) changed++;
    c.items[sku] = s.c; n++;
    meta[sku] = Object.assign({}, meta[sku] || {}, { sup: s.s, buy: s.b, note: s.n || "", src: "Pricing sheet " + PRICE_SEED_AT, t, who: "Pricing sheet" });
  }
  c.t = t; await kvPut(env, "costs", c); await kvPut(env, "costmeta", meta);
  const mark = { t, n, changed, by: who || "" }; await kvPut(env, "costs:seed1", mark);
  await invLogAdd(env, [{ t, key: "costseed1", who: "Station", kind: "note", op: "note", qty: null, reason: "other", note: "Copied " + n + " product costs from the pricing sheet (" + changed + " replaced an older cost)", src: "price" }]);
  return mark;
}
async function priceFetch(env) {
  const out = {}; let cursor = "";
  for (let page = 0; page < 30; page++) {
    const u = cursor ? SQ_PROD + "?cursor=" + encodeURIComponent(cursor) : SQ_PROD + "?type=PHYSICAL";
    const r = await fetch(u, { headers: { authorization: "Bearer " + env.SQUARESPACE_API_KEY, "user-agent": "MeehlPackStation/1.0" } });
    if (!r.ok) throw new Error(r.status === 401 || r.status === 403 ? "The Squarespace key can't read products (needs Products read access)" : "Squarespace products " + r.status);
    const j = await r.json();
    for (const p of j.products || []) for (const v of p.variants || []) {
      const sku = String(v.sku || "").toUpperCase(); if (!sku) continue;
      const pr = v.pricing || {}; const base = +((pr.basePrice || {}).value || 0), sale = +((pr.salePrice || {}).value || 0);
      out[sku] = { p: pr.onSale && sale > 0 ? sale : base, base, sale: pr.onSale ? sale : null, vid: v.id, name: p.name || "" };
    }
    const pg = j.pagination; if (!pg || !pg.hasNextPage || !pg.nextPageCursor) break; cursor = pg.nextPageCursor;
  }
  return out;
}
async function priceGet(env, force) {
  const cur = await kvGet(env, "prices", null);
  if (!force && cur && Date.now() - cur.t < 30 * 60e3) return cur;
  try { const items = await priceFetch(env); const v = { t: Date.now(), items, err: "" }; await kvPut(env, "prices", v); return v; }
  catch (e) { const v = { t: Date.now(), items: (cur && cur.items) || {}, err: String(e.message || e), stale: cur ? cur.t : 0 }; await kvPut(env, "prices", v); return v; }
}
async function priceApi(req, env, b) {
  const w = whoOf(req); if (!w) return json({ error: "bad_pin" }, 401);
  if (!roleAtLeast(w, "lead")) return json({ error: "role", message: "Costs and margins are for Leads and Admins." }, 403);
  if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
  try {
    if (req.method === "GET" || (b && b.action === "refresh")) {
      const seeded = await priceSeedOnce(env, w.name); await costPatchMdt1(env);
      const pr = env.SQUARESPACE_API_KEY ? await priceGet(env, !!(b && b.action === "refresh")) : { t: 0, items: {}, err: "Store isn't connected" };
      const c = (await kvGet(env, "costs", null)) || { items: {}, fee: { pct: 2.9, fixed: 0.3 } };
      const sheet = {}; for (const [k, s] of Object.entries(PRICE_SEED)) sheet[k] = s.p;
      return json({ costs: c.items || {}, fee: c.fee || { pct: 2.9, fixed: 0.3 }, meta: await kvGet(env, "costmeta", {}), prices: pr.items || {}, priceAt: pr.t, priceErr: pr.err || "", sheet, sheetAt: PRICE_SEED_AT, seeded, target: 15 });
    }
    // one item's cost (and supplier / note)
    const sku = clip(String(b.sku || ""), 60).toUpperCase().trim(); if (!sku) return json({ error: "bad_sku" }, 400);
    const clear = b.cost === null || b.cost === "";
    const n = clear ? null : Math.round(+b.cost * 100) / 100;
    if (!clear && !(n >= 0 && n < 100000)) return json({ error: "bad_cost", message: "Type a cost in dollars, like 25.39." }, 400);
    const c = (await kvGet(env, "costs", null)) || { items: {}, fee: { pct: 2.9, fixed: 0.3 } }; c.items = c.items || {};
    const before = c.items[sku] ?? null;
    if (clear) delete c.items[sku]; else c.items[sku] = n;
    c.t = Date.now(); c.who = w.name; await kvPut(env, "costs", c);
    const meta = await kvGet(env, "costmeta", {}); const m = Object.assign({}, meta[sku] || {});
    if (b.sup != null) m.sup = clip(String(b.sup), 60).trim();
    if (b.note != null) m.note = clip(String(b.note), 200).trim();
    m.t = c.t; m.who = w.name; m.src = "Station"; meta[sku] = m; await kvPut(env, "costmeta", meta);
    await invLogAdd(env, [{ t: c.t, key: "cost-" + crypto.randomUUID(), who: w.name, kind: "cost", id: sku, sku, op: "cost", qty: n, before, after: n, reason: "other", note: "Cost " + (before == null ? "set" : "changed") + (b.note ? ": " + clip(String(b.note), 120) : ""), src: "price" }]);
    return json({ ok: true, sku, cost: n, before, meta: m });
  } catch (e) { return json({ error: "server_error", message: String(e.message || e) }, 500); }
}
// ===== Phase 25 end =====
