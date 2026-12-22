// ===== Phase 33: shipping paid counts for the whole order =====
// Patrick, Dec 21 2026: on an order that ships in several boxes, ShipStation puts the shipping the customer paid on one
// box and $0 on the rest, so the "label costs more than they paid" warning fired on the other boxes. Every box now shows
// the order's total, and the warning compares that total with the labels for all of the order's boxes together.
const r33 = v => Math.round(v * 100) / 100;
const zip33 = s => String((s.ship_to && s.ship_to.postal_code) || "").slice(0, 5).toUpperCase();
// two shipments with the same order number: really the same order?
const same33 = (a, b) => (a.external_shipment_id && a.external_shipment_id === b.external_shipment_id) || ((a.store_id || "") === (b.store_id || "") && zip33(a) === zip33(b));
// every live box of this order, this one first
async function boxes33(env, s) {
  let list = []; if (s.shipment_number) { try { list = await byNumber26(env, s.shipment_number); } catch (e) { list = []; } }
  return [s].concat(list.filter(x => x.shipment_id !== s.shipment_id && same33(s, x)));
}
// Add up the order's money. Two boxes carrying the exact same amounts are copies of one payment, so they count once.
function money33(list) {
  const o = { paid: 0, amount: 0, tax: 0, items: 0, boxes: list.length }; const seen = new Set();
  for (const s of list) {
    o.items += (s.items || []).reduce((a, i) => a + (i.unit_price < 0 ? 0 : amt0(i.unit_price) * (i.quantity || 1)), 0);
    const a = money(s.amount_paid), p = money(s.shipping_paid), t = money(s.tax_paid); if (!a && !p && !t) continue;
    const k = a + "|" + p + "|" + t; if (a > 0 && seen.has(k)) continue; seen.add(k);
    o.amount += a; o.paid += p; o.tax += t;
  }
  o.paid = r33(o.paid); o.amount = r33(o.amount); o.tax = r33(o.tax);
  o.prod = r33(Math.max(o.items, o.amount - o.paid - o.tax));   // bundle parts are priced $0: use what was paid
  return o;
}
// Labels already bought for the order's other boxes
async function labels33(env, others) {
  const log = await kvGet(env, "labels:" + dayKey(), []); let n = 0, cost = 0;
  await Promise.all(others.map(async x => {
    let mine = [];
    if (x.shipment_status === "label_purchased") { try { const r = await ssSend(env, "GET", "/labels?shipment_id=" + x.shipment_id + "&label_status=completed&page_size=10");
      mine = (r.labels || []).filter(l => !l.voided && l.status !== "voided" && !l.is_return_label).map(l => money(l.shipment_cost) + money(l.insurance_cost)); } catch (e) {} }
    if (!mine.length) mine = log.filter(e => e.sid === x.shipment_id && !e.voided && !e.ret).map(e => +e.cost || 0);   // bought a moment ago
    n += mine.length; cost += mine.reduce((a, c) => a + c, 0);
  }));
  return { n, cost: r33(cost) };
}
// The guardrail's sentence for this label, or "" when it's fine
async function guardNote33(env, s, amt, g) {
  const list = await boxes33(env, s); const o = money33(list); const prev = await labels33(env, list.slice(1));
  const spent = r33(amt + prev.cost), over = r33(spent - o.paid);
  if (!(over > g.over && spent > o.prod * (g.pct || 0) / 100)) return "";
  const d = v => "$" + v.toFixed(2);
  if (list.length < 2) return "This label is " + d(amt) + " and the customer paid " + d(o.paid) + " for shipping (" + d(over) + " more).";
  return "This label is " + d(amt) + (prev.n ? ", which makes " + d(spent) + " with the other " + (prev.n === 1 ? "label" : prev.n + " labels") + " on order #" + s.shipment_number : "") + ". The customer paid " + d(o.paid) + " for shipping on the whole order, all " + list.length + " boxes (" + d(over) + " more).";
}
// Shipping paid to show on one box's screen. Only a box that carries $0 or holds a bundle part needs the lookup.
async function paid33(env, s) {
  if (money(s.shipping_paid) > 0 && !(s.items || []).some(i => i.bundle_sku)) return { shipping_paid: money(s.shipping_paid) };
  const list = await boxes33(env, s); return { shipping_paid: money33(list).paid, paid_boxes: list.length > 1 ? list.length : undefined, box_value: await boxValue33(env, s, list) };
}
// What the products in this box are worth, for the insurance amount. Bundle parts are priced $0, so what the customer paid
// for the bundle is shared over its parts by product cost. null when a part has no cost set: the packer types the amount.
async function boxValue33(env, s, list) {
  const lines = x => (x.items || []).filter(i => (i.sku || i.name) && !(i.unit_price < 0)); const val = i => amt0(i.unit_price) * (i.quantity || 1);
  const own = lines(s).reduce((a, i) => a + val(i), 0), zero = lines(s).filter(i => !amt0(i.unit_price) && i.bundle_sku);
  if (!zero.length) return r33(own);
  const o = money33(list), gap = o.prod - o.items; if (!(gap > 0)) return r33(own);
  const C = ((await kvGet(env, "costs", null)) || {}).items || {}, cost = i => { const u = String(i.sku || "").toUpperCase(), c = C[c27(u)] != null ? C[c27(u)] : C[u]; return c == null ? NaN : (+c || 0) * (i.quantity || 1);   /* $0 is a set cost, missing is not */ };
  const all = list.flatMap(x => lines(x)).filter(i => !amt0(i.unit_price) && i.bundle_sku).reduce((a, i) => a + cost(i), 0), mine = zero.reduce((a, i) => a + cost(i), 0);
  return all > 0 ? r33(own + gap * mine / all) : null;
}
// Orders list: raw = the pending shipments, rows = their summaries (same order). A box whose paid sibling already
// shipped isn't in the pending list, so that amount comes from the shipping history the cron keeps (ana:ship).
async function queuePaid33(env, raw, rows) {
  const by = new Map(); raw.forEach((s, i) => { const k = String(s.shipment_number || ""); if (!k) return; const g = (by.get(k) || []).find(x => same33(x[0].s, s)); if (g) g.push({ s, r: rows[i] }); else by.set(k, (by.get(k) || []).concat([[{ s, r: rows[i] }]])); });
  let hist = null;
  for (const [n, groups] of by) for (const g of groups) {
    const list = g.map(x => x.s); let paid = money33(list).paid, boxes = list.length;
    if (!paid && list.some(s => (s.items || []).some(i => i.bundle_sku))) {
      if (!hist) { hist = new Map(); for (const [sid, x] of Object.entries(await kvGet(env, "ana:ship", {}))) if (x && x.n) { const a = hist.get(x.n) || []; a.push([sid, x]); hist.set(x.n, a); } }
      const ids = new Set(list.map(s => s.shipment_id)), nm = clip(list[0].ship_to && list[0].ship_to.name, 40);
      const old = (hist.get(n) || []).filter(([sid, x]) => !ids.has(sid) && x.nm === nm).map(([, x]) => ({ amount_paid: { amount: x.a || 0 }, shipping_paid: { amount: x.p || 0 }, tax_paid: { amount: x.tx || 0 } }));
      if (old.length) { paid = money33(old).paid; boxes += old.length; }
    }
    if (boxes > 1) for (const x of g) { x.r.shipping_paid = paid; x.r.paid_boxes = boxes; }
  }
  const marks = await insMarks28(env); for (const x of rows) if (marks[x.shipment_id]) x.ins_mark = marks[x.shipment_id];
  return rows;
}
// Shipping analytics: the paid shipping of an order can sit on a box with no label in the range. Money of those boxes, by shipment id.
function restOfOrders33(ship, used) {
  const ns = new Set(Object.values(used).filter(Boolean).map(x => x.n).filter(Boolean)); const rest = {};
  for (const [sid, x] of Object.entries(ship)) if (x && ns.has(x.n) && !(sid in used) && ((x.p || 0) > 0 || (x.a || 0) > 0)) rest[sid] = { n: x.n, p: x.p || 0, a: x.a || 0, tx: x.tx || 0, nm: x.nm || "" };
  return rest;
}
// ===== Phase 33 end =====
