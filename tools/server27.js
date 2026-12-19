// ===== Phase 27: backorders count against stock =====
// Patrick (Dec 19): "Back ordered should count against stock." With the stock library a count can go below 0 (orders
// owed with nothing on the shelf), so a shelf count sets stock to the count minus every unit waiting to ship, even
// when that is negative. Before, Inventory and Receive stopped at 0, so owed orders vanished from the count.
// One-time cover fix: Patrick shipped the last cover at 12:06 PM PT Dec 19 (shelf 0) with cover orders still waiting;
// orders placed before the library started, while the cover was not counted, were never taken out.
const COVER27 = "MS-TRK-COVER-BLK", COVER27_AT = Date.parse("2026-12-19T20:06:07Z");
async function lib27(env) { try { return !!(await libOn(env)); } catch (e) { return false; } }
// units of one part waiting to ship (ShipStation pending, held and backordered orders included), counting the
// pick and pack listings that hold it; a split part is skipped when its listing is on the same shipment
async function pendPart27(env, part) {
  const P = String(part).toUpperCase(); let n = 0; const orders = [];
  for (let page = 1; page <= 20; page++) {
    const r = await ss(env, "/shipments?shipment_status=pending&page_size=100&page=" + page);
    for (const s of r.shipments || []) {
      const its = (s.items || []).filter(i => i && i.sku && (+i.quantity || 0) > 0 && !(i.unit_price < 0));
      const skus = new Set(its.map(i => String(i.sku).toUpperCase()));
      let got = 0;
      for (const i of its) {
        const u = String(i.sku).toUpperCase(), q = +i.quantity || 1, bs = String(i.bundle_sku || "").toUpperCase();
        if (bs && bs !== u && skus.has(bs)) continue;
        if (u === P) got += q;
        else { const k = LIB_K[u]; const p = k && k.find(x => x[0] === P); if (p) got += q * p[1]; }
      }
      if (got) { n += got; orders.push(String(s.shipment_number || s.shipment_id)); }
    }
    if (!r.pages || page >= r.pages) break;
  }
  return { n, orders };
}
async function libCoverFix27(env) {
  if (await kvGet(env, "lib:coverfix27", null)) return null;
  if (!env.SHIPSTATION_API_KEY) return null;
  const inv = (await libCall(env, "get", {})).body.inventory || [];
  const x = inv.find(i => String(i.sku || "").toUpperCase() === COVER27);
  const done = async (o) => { const mark = Object.assign({ t: Date.now() }, o); await kvPut(env, "lib:coverfix27", mark); return mark; };
  if (!x) return await done({ skip: "no cover in the library" });
  // anything received or counted since Patrick's message means the shelf is no longer known to be 0: leave it to a count
  const log = await kvGet(env, "invlog", []);
  const later = log.filter(e => e.vid === x.variantId && e.t > COVER27_AT && (e.op === "inc" || e.op === "set"));
  if (later.length) return await done({ skip: "cover received or counted since", q: x.quantity });
  const p = await pendPart27(env, COVER27);
  const q = -p.n;
  const r = await libCall(env, "adjust", { key: "coverfix27", set: [{ variantId: x.variantId, quantity: q }] });
  if (r.status !== 200) throw new Error("library refused the cover fix " + JSON.stringify(r.body));
  libCache.at = 0;
  await invLogAdd(env, [{ t: Date.now(), key: "coverfix27", who: "Station", kind: "store", vid: x.variantId, sku: COVER27, name: "Trickler Cover - Black", op: "set", qty: q, after: q,
    before: x.isUnlimited ? null : x.quantity, reason: "count", src: "lib",
    note: "Shelf 0 (Patrick shipped the last one, Dec 19 12:06 PM) minus " + p.n + " waiting to ship" + (p.orders.length ? " (#" + p.orders.slice(0, 12).join(", #") + ")" : "") + " = " + q + ". Backorders count against stock." }]);
  return await done({ q, before: x.quantity, waiting: p.n, orders: p.orders });
}
// Orders placed on the website before the stock library started (Dec 19 2026) were never taken out of the library:
// the station assumed Squarespace took them at checkout, but Squarespace only counts each listing by itself, so a
// Trickler option listing, a Henderson tray with bracket or a bridge pack never touched its parts, and Unlimited
// parts (the cover) came off nothing. Patrick (Dec 19): "When I'm shipping items it's not removing them from stock...
// go back and look at what I shipped and correct the inventory count." At the label (and for labels since Dec 18,
// from the cron) such an order takes its parts out once: pick and pack listings take their parts, and parts the
// library did not count when it started take themselves. A count since the order came in already covers it.
const SHIPFIX27_FROM = Date.parse("2026-12-18T08:00:00Z");
async function preFix27(env, s, at, apply, who) {
  const sid = s && s.shipment_id; if (!sid || !env.PACK_KV) return null;
  const prev = await kvGet(env, "shipdec27:" + sid, null); if (prev) return Object.assign({ sid, done: true }, prev);
  const st = await kvGet(env, "lib:state", null); const created = Date.parse(s.created_at || s.order_date || "") || 0;
  const skip = async why => { if (apply) await kvPut(env, "shipdec27:" + sid, { t: Date.now(), number: s.shipment_number || "", skip: why, lines: [] }); return null; };
  if (s.store_id !== SQ_STORE23(env)) return await skip("not a website order");
  if (!(await lib27(env)) || !st || !st.importAt) return null;
  if (created >= st.importAt) return await skip("taken out when the order came in");
  const inv = (await libCall(env, "get", {})).body.inventory || [];
  const bySku = {}; for (const x of inv) if (x.sku) bySku[String(x.sku).toUpperCase()] = x;
  const log = await kvGet(env, "invlog", []);
  const unc = new Set(log.filter(e => e.key === "trackfix1" && e.sku).map(e => String(e.sku).toUpperCase()));
  const its = (s.items || []).filter(i => i && i.sku && (+i.quantity || 0) > 0 && !(i.unit_price < 0));
  const skus = new Set(its.map(i => String(i.sku).toUpperCase()));
  const lines = [], want = {};
  for (const i of its) {
    const u = String(i.sku).toUpperCase(), q = +i.quantity || 1, bs = String(i.bundle_sku || "").toUpperCase();
    if (bs && bs !== u && skus.has(bs)) continue;
    const k = LIB_K[u];
    const parts = k ? k.map(([p, m]) => [p, m * q, true]) : unc.has(u) ? [[u, q, false]] : [];
    for (const [pt, n, combo] of parts) {
      const x = bySku[pt];
      if (!x || x.isUnlimited || x.combo) { lines.push({ sku: pt, from: u, qty: n, take: 0, why: "Not counted" }); continue; }
      const sets = log.filter(e => e.vid === x.variantId && e.op === "set" && e.t > created);
      const last = sets[sets.length - 1];
      if (last && (last.key === "coverfix27" || last.src === "inventory" || (!combo && !gross23(last) && last.key !== "trackfix1"))) {
        lines.push({ sku: pt, from: u, qty: n, take: 0, why: last.t >= at ? "Counted after it shipped" : "Counted since the order came in" }); continue; }
      const before = x.quantity - (want[x.variantId] || 0);
      lines.push({ sku: pt, from: u, vid: x.variantId, name: x.descriptor || "", qty: n, take: n, before, why: "Ordered before the stock library started, never taken out" });
      want[x.variantId] = (want[x.variantId] || 0) + n;
    }
  }
  const res = { sid, number: s.shipment_number || "", name: (s.ship_to && s.ship_to.name) || "", lines, at };
  if (!apply) return res;
  const ops = Object.entries(want).map(([variantId, quantity]) => ({ variantId, quantity }));
  if (ops.length) {
    const r = await sq(env, "/adjustments", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": ("ship27-" + sid).slice(0, 64) }, body: JSON.stringify({ decrementOperations: ops }) });
    if (!(r.status === 204 || r.ok)) { res.error = "Stock library said " + r.status + ": " + String(r.text || "").slice(0, 160); return res; }
    const t = Date.now();
    await invLogAdd(env, lines.filter(l => l.take).map(l => ({ t, key: "ship27-" + sid, who: clip(who || "Station", 40), kind: "store", vid: l.vid, sku: l.sku, name: clip(l.name, 80), op: "dec", qty: l.take,
      before: l.before, after: l.before - l.take, reason: "shipped", src: "ship", note: "Order " + res.number + (l.from !== l.sku ? " (" + l.from + ")" : "") + ": ordered before the stock library started, never taken out" })));
    res.applied = true;
  }
  await kvPut(env, "shipdec27:" + sid, { t: Date.now(), number: res.number, lines, applied: !!res.applied });
  return res;
}
// cron: labels since Dec 18 (bought in the station or in ShipStation), a few shipments per run
async function shipCron27(env) {
  if (!env.PACK_KV || !env.SHIPSTATION_API_KEY || !(await lib27(env))) return { skip: true };
  const st = await kvGet(env, "shipfix27:cron", { done: {}, at: 0, idle: false, took: 0 }); st.done = st.done || {};
  if (st.idle && Date.now() - st.at < 20 * 60e3) return { skip: true };
  let left = 6, applied = 0;
  const today = dayKey(), days = [];
  for (let t = SHIPFIX27_FROM + 12 * 3600e3; dayKey(new Date(t)) <= today; t += 864e5) days.push(dayKey(new Date(t)));
  for (const day of days) {
    if (left <= 0) break;
    if (st.done[day]) continue;
    const labels = await dayLabels23(env, day); let all = true;
    const seen = new Set();
    for (const l of labels) {
      if (!l.shipment_id || seen.has(l.shipment_id)) continue; seen.add(l.shipment_id);
      if (await kvGet(env, "shipdec27:" + l.shipment_id, null)) continue;
      if (left <= 0) { all = false; break; }
      left--;
      try { const r = await preFix27(env, await ssSend(env, "GET", "/shipments/" + l.shipment_id), Date.parse(l.created_at) || Date.now(), true, "Station (auto)"); if (r && r.error) all = false; else if (r && r.applied) { applied++; st.took++; } }
      catch (e) { all = false; }
    }
    // a day is finished once every label on it is checked and the day is over
    if (all && day < dayKey(new Date(Date.now() - 864e5))) st.done[day] = true;
  }
  st.at = Date.now(); st.idle = left === 6; await kvPut(env, "shipfix27:cron", st);
  return { applied, checked: 6 - left };
}
// ===== Phase 27 end =====
