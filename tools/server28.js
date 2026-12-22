// ===== Phase 28: per-order signature + insurance, split an order =====
// Patrick, Dec 20 2026: "We need to add features to shipping like signature, order splitting to split ship and insurance".
// - Pack screen: each order can override the Insurance and signature rules (Auto = the rules, or pick one).
// - Split: move some items of an order into a new ShipStation shipment (POST /v2/shipments/{id}/split). Each shipment then
//   gets its own label; ShipStation keeps both linked to the store order, so Squarespace still gets each tracking number.
const SIG28 = { none: "none", delivery: "delivery", signature: "signature", adult: "adult_signature" };
// ov: { sig: "auto"|"none"|"delivery"|"signature"|"adult", ins: "none"|"amount", insAmt: number, also: [shipment ids sharing the box] }
// Insurance (Patrick, Dec 21 2026: "insurance should not be the default. We should only be insuring packages that are marked"):
// only a shipment somebody marked is insured. The mark is saved (KV ins:m:<shipment>, one key each so saves can't overwrite each other), so it holds after a refresh, on another
// computer and in batch. Anything else rates with insurance off, including amounts the old value rule left on the order.
async function insMarkOf28(env, id) { return +((await kvGet(env, "ins:m:" + id, null)) || {}).a || 0; }
// every mark, for the orders list: {shipment id: amount}
async function insMarks28(env) {
  const out = {}; if (!env.PACK_KV) return out; let cursor;
  do { const r = await env.PACK_KV.list({ prefix: "ins:m:", cursor }); for (const k of r.keys) { const id = k.name.slice(6); out[id] = (k.metadata && +k.metadata.a) || await insMarkOf28(env, id); } cursor = r.list_complete === false ? r.cursor : null; } while (cursor);
  return out;
}
async function insMark28(env, req) {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
  const b = await req.json().catch(() => ({})); if (!/^se-\d+$/.test(b.shipment_id || "")) return json({ error: "bad_id" }, 400);
  const amt = Math.min(50000, Math.max(0, Math.round((+b.amount || 0) * 100) / 100)), k = "ins:m:" + b.shipment_id;
  if (amt > 0) await env.PACK_KV.put(k, JSON.stringify({ a: amt, t: Date.now(), who: (whoOf(req) || {}).name || "" }), { expirationTtl: 180 * 86400, metadata: { a: amt } });
  else await env.PACK_KV.delete(k);
  return json({ ok: true, amount: amt });
}
async function applyProtect28(env, s, upd, ov) {
  const pr = (await kvGet(env, "set:protect", null)) || {};
  ov = ov && typeof ov === "object" ? ov : {};
  const v = orderValue(s); const out = { value: v };
  const sig = +pr.sigOver, adult = +pr.adultOver;
  const prov = ["carrier", "shipsurance", "third_party"].includes(pr.provider) ? pr.provider : "carrier";
  const n = Math.max(1, (upd.packages || []).length);
  const setIns = total => { upd.insurance_provider = prov; const each = Math.round(total / n * 100) / 100; upd.packages = (upd.packages || []).map(p => Object.assign({}, p, { insured_value: { currency: "usd", amount: each } })); out.insured = Math.round(each * n * 100) / 100; };
  let insAmt = ov.ins === "amount" ? +ov.insAmt || 0 : ov.ins === "none" ? 0 : await insMarkOf28(env, s.shipment_id);
  for (const id of (Array.isArray(ov.also) ? ov.also : []).slice(0, 8)) if (id !== s.shipment_id) insAmt += await insMarkOf28(env, id);   // orders sharing this box
  insAmt = Math.min(50000, Math.round(Math.max(0, insAmt) * 100) / 100);
  if (insAmt > 0) { setIns(insAmt); out.ins_mode = "marked"; }
  else { upd.insurance_provider = "none"; upd.packages = (upd.packages || []).map(p => Object.assign({}, p, { insured_value: { currency: "usd", amount: 0 } })); out.ins_mode = "off"; }
  const sm = Object.prototype.hasOwnProperty.call(SIG28, ov.sig) ? ov.sig : "auto";
  if (sm !== "auto") { upd.confirmation = SIG28[sm]; out.sig_mode = "manual"; }
  else if (adult > 0 && v >= adult) { upd.confirmation = "adult_signature"; out.sig_mode = "rule"; }
  else if (sig > 0 && v >= sig) { upd.confirmation = "signature"; out.sig_mode = "rule"; }
  else if (upd.confirmation && upd.confirmation !== "none") out.sig_mode = "order";
  const c = upd.confirmation || "none";
  if (c === "adult_signature") out.signature = "adult"; else if (c === "signature" || c === "direct_signature") out.signature = "signature"; else if (c === "delivery") out.delivery = true;
  return out;
}
const splitItems28 = s => (s.items || []).filter(i => i.item_id && !(i.unit_price < 0) && i.external_order_item_id !== "Discount" && (i.sku || i.name))
  .map(i => ({ item_id: String(i.item_id), sku: i.sku || "", name: clip(i.name || "Item", 120), qty: i.quantity || 1, price: amt(i.unit_price), bundle: i.bundle_sku || "", options: (i.options || []).map(o => o.value).filter(Boolean) }));
async function split28(env, req, url) {
  if (req.method === "GET") {
    const id = url.searchParams.get("id") || "";
    if (!/^se-\d+$/.test(id)) return json({ error: "bad_id" }, 400);
    const s = await ssSend(env, "GET", "/shipments/" + id);
    return json({ shipment_id: id, number: s.shipment_number || "", status: s.shipment_status, hold: s.hold_until_date || null, items: splitItems28(s) });
  }
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const b = await req.json().catch(() => ({}));
  if (!/^se-\d+$/.test(b.shipment_id || "")) return json({ error: "bad_id" }, 400);
  const s = await ssSend(env, "GET", "/shipments/" + b.shipment_id);
  if (s.shipment_status !== "pending") return json({ error: "not_pending", message: "This shipment is " + String(s.shipment_status || "").replace(/_/g, " ") + ". Only an order with no label yet can be split." }, 409);
  const have = new Map(splitItems28(s).map(i => [i.item_id, i]));
  const boxes = (Array.isArray(b.boxes) ? b.boxes : [b.items]).filter(Array.isArray).slice(0, 10);
  const used = new Map(); const shipments = [];
  for (const box of boxes) {
    const items = [];
    for (const x of box.slice(0, 200)) {
      const id = String(x && x.item_id || ""), q = Math.floor(+(x && (x.qty != null ? x.qty : x.quantity)) || 0);
      if (!q) continue;
      const it = have.get(id); if (!it || q < 0) return json({ error: "bad_item", message: "One of those items isn't on this order any more. Open the order again." }, 409);
      used.set(id, (used.get(id) || 0) + q);
      if (used.get(id) > it.qty) return json({ error: "too_many", message: "Only " + it.qty + " of " + (it.sku || it.name) + " are on this order." }, 409);
      items.push({ item_id: id, quantity: q });
    }
    if (items.length) shipments.push({ items });
  }
  if (!shipments.length) return json({ error: "nothing", message: "Pick at least one item to move to the new box." }, 400);
  const total = [...have.values()].reduce((a, i) => a + i.qty, 0), moved = [...used.values()].reduce((a, q) => a + q, 0);
  if (moved >= total) return json({ error: "all_moved", message: "Leave at least one item on the original order." }, 400);
  const r = await ssSend(env, "POST", "/shipments/" + b.shipment_id + "/split", { shipments });
  // the new shipments: from the answer when it lists them, else every live shipment with the same order number
  let created = [];
  const list = Array.isArray(r) ? r : (r && (r.shipments || r.split_shipments || r.new_shipments)) || [];
  for (const x of list) { const id = typeof x === "string" ? x : x && x.shipment_id; if (/^se-\d+$/.test(id || "") && id !== b.shipment_id) created.push(id); }
  let all = [];
  if (s.shipment_number) { try { all = (await byNumber26(env, s.shipment_number)).map(x => ({ id: x.shipment_id, status: x.shipment_status, units: (x.items || []).filter(i => !(i.unit_price < 0)).reduce((a, i) => a + (i.quantity || 1), 0) })); } catch (e) {} }
  if (!created.length) created = all.filter(x => x.id !== b.shipment_id && x.status === "pending").map(x => x.id);
  return json({ ok: true, number: s.shipment_number || "", shipment_id: b.shipment_id, created, boxes: all, moved });
}
// ===== Phase 28 end =====
