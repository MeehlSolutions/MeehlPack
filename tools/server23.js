// ===== Phase 23: shipping takes stock out =====
// Every unit that ships must come off store stock exactly once. Squarespace takes it off at checkout when the item
// was counted then; the station takes it off when the label is bought in every other case:
// - orders from any other store (manual orders, reships, orders typed into ShipStation), unless the station already
//   took that stock out when the order was made (Sell > Manual order with the stock box ticked, or a reship);
// - orders whose item was set to a shelf count by /receive "Start tracking" (before Dec 19 that count did not
//   leave room for orders already sold) after the order came in, and not counted again since.
// A count that subtracts the orders waiting to ship (Count, All items, /receive since Dec 19) means nothing is owed.
// Done shipments are kept in KV "shipdec:<shipment_id>" so a label is never counted twice.
INV_REASONS.shipped = "Shipped (stock taken out)";
const SQ_STORE23 = env => env.SQ_STORE_ID || "se-3992297";
const n23 = s => String(s || "").trim().toUpperCase();
async function invMap23(env) {
  // SKU -> variant id for every store variant (Squarespace SKU and station SKU), cached 12 h
  let c = env.PACK_KV ? await kvGet(env, "shipinv:map", null) : null;
  if (c && Date.now() - c.at < 12 * 3600e3) return c.m;
  const m = {};
  for (const [vid, sku] of Object.entries(typeof VSKU !== "undefined" ? VSKU : {})) m[n23(sku)] = vid;
  let cursor = "";
  for (let page = 0; page < 40; page++) {
    const r = await sq(env, cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
    if (!r.ok) throw new Error("Couldn't read store items from Squarespace (" + r.status + "). Try again.");
    for (const it of (r.body && r.body.inventory) || []) if (it.sku) m[n23(it.sku)] = it.variantId;
    const p = r.body && r.body.pagination; if (!p || !p.hasNextPage || !p.nextPageCursor) break; cursor = p.nextPageCursor;
  }
  if (env.PACK_KV) await kvPut(env, "shipinv:map", { at: Date.now(), m });
  return m;
}
async function stockOf23(env, vids) {
  const out = {};
  for (let i = 0; i < vids.length; i += 50) {
    const r = await sq(env, "/" + vids.slice(i, i + 50).join(","));
    for (const it of (r.ok && r.body && r.body.inventory) || []) out[it.variantId] = { unlimited: !!it.isUnlimited, qty: it.isUnlimited ? null : (it.quantity ?? 0) };
  }
  return out;
}
// a count that set store stock to everything on the shelf, without leaving room for orders waiting to ship
const gross23 = e => e.op === "set" && e.src === "station" && /-\d+$/.test(e.key || "") && !/-c\d+$/.test(e.key || "");
async function preDone23(env, s) {
  // stock the station already took out when it made this order: SKU -> units
  const done = {}, num = String(s.shipment_number || "");
  if (!num || !env.PACK_KV) return done;
  const t = Date.parse(s.created_at || "") || Date.now();
  for (const d of [-1, 0, 1]) {
    for (const r of await kvGet(env, "sales:" + dayKey(new Date(t + d * 864e5)), [])) {
      if (String(r.order || "") !== num || !r.stockKey) continue;
      for (const l of r.lines || []) if (l.stock) done[n23(l.sku)] = (done[n23(l.sku)] || 0) + (+l.qty || 0);
    }
  }
  return done;
}
async function shipStock23(env, s, opts = {}) {
  // s: a ShipStation shipment with items. opts.apply: change stock; opts.at: when the label was bought (ms)
  const sid = s.shipment_id, res = { sid, number: s.shipment_number || "", name: (s.ship_to && s.ship_to.name) || "", lines: [], done: false };
  if (!env.SQUARESPACE_API_KEY || !env.PACK_KV) { res.error = "Store stock or station storage isn't connected."; return res; }
  const prev = await kvGet(env, "shipdec:" + sid, null);
  if (prev) { res.done = true; res.lines = prev.lines || []; res.at = prev.t; return res; }
  const at = opts.at || Date.now(), created = Date.parse(s.created_at || "") || 0;
  const map = await invMap23(env);
  // a part of a bundle is skipped only when its bundle item is on the same shipment (ShipStation's split parts ship alone)
  const all = (s.items || []).filter(i => i && i.sku && (+i.quantity || 0) > 0), skus = new Set(all.map(i => n23(i.sku)));
  const items = all.filter(i => !(i.bundle_sku && n23(i.bundle_sku) !== n23(i.sku) && skus.has(n23(i.bundle_sku))));
  const isSq = s.store_id === SQ_STORE23(env);
  const log = await kvGet(env, "invlog", []);
  // stock the station already took out for this order: Sell records by SKU, reship log entries by variant
  const webOwed = isSq ? await libWebOwed(env, s) : false, lib = await libOn(env);
  const pre = isSq ? {} : await preDone23(env, s), reship = {};
  if (!isSq) for (const e of log) if (e.key === "reship-" + s.shipment_number && e.op === "dec" && e.vid) reship[e.vid] = (reship[e.vid] || 0) + (+e.qty || 0);
  const want = [];
  for (const i of items) {
    const vid = map[n23(i.sku)]; const qty = +i.quantity || 0;
    if (!vid) { res.lines.push({ sku: i.sku, name: i.name || "", qty, take: 0, why: "Not a store item" }); continue; }
    // a count after the label already saw the box gone; otherwise the last count between the order and the label decides
    const after = log.some(e => e.vid === vid && e.op === "set" && e.t >= at);
    const sets = log.filter(e => e.vid === vid && e.op === "set" && e.t > created && e.t < at);
    const last = sets[sets.length - 1];
    let owe = 0, why = "";
    if (after) why = "Counted after it shipped";
    else if (last) { owe = gross23(last) ? qty : 0; why = owe ? "Shelf count on " + dayKey(new Date(last.t)) + " included this order" : "Counted since the order came in"; }
    else if (isSq && !webOwed) why = lib ? "Taken out when the web order came in" : "Taken out by Squarespace at checkout";
    else {
      const d1 = Math.min(qty, reship[vid] || 0); if (d1) reship[vid] -= d1;
      const d2 = Math.min(qty - d1, pre[n23(i.sku)] || 0); if (d2) pre[n23(i.sku)] -= d2;
      owe = qty - d1 - d2; why = owe ? "Not taken out when the order was made" : d1 ? "Taken out when the reship was made" : "Taken out when the order was made";
    }
    res.lines.push({ sku: i.sku, name: i.name || "", vid, qty, take: owe, why });
    if (owe) want.push({ vid, qty: owe });
  }
  if (want.length) {
    const st = await stockOf23(env, [...new Set(want.map(w => w.vid))]);
    const by = new Map();
    for (const l of res.lines) {
      if (!l.take) continue; const s2 = st[l.vid];
      if (!s2) { res.error = "Couldn't read store stock for " + l.sku + ". Nothing was changed; try again."; return res; }
      if (s2.unlimited) { l.take = 0; l.why = "Unlimited in the store (not counted)"; continue; }
      const left = s2.qty - (by.get(l.vid) || 0); const t = lib ? l.take : Math.max(0, Math.min(l.take, left)); // the library may go negative (shipped without a count)
      if (t < l.take) l.why += t ? " (only " + t + " left in the store)" : " (store already at 0)";
      l.take = t; l.before = s2.qty; if (t) by.set(l.vid, (by.get(l.vid) || 0) + t);
    }
    if (opts.apply && by.size) {
      const ops = [...by.entries()].map(([variantId, quantity]) => ({ variantId, quantity }));
      const r = await sq(env, "/adjustments", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": ("ship-" + sid).slice(0, 64), "x-order": res.number }, body: JSON.stringify({ decrementOperations: ops }) });
      if (!(r.status === 204 || r.ok)) { res.error = "Squarespace said " + r.status + ": " + r.text.slice(0, 160); return res; }
      const t = Date.now(), who = clip(opts.who || "", 40);
      await invLogAdd(env, res.lines.filter(l => l.take).map(l => ({ t, key: "ship-" + sid, who, kind: "store", vid: l.vid, sku: l.sku, name: clip(l.name, 80), op: "dec", qty: l.take, before: l.before, after: l.before - l.take, reason: "shipped", src: "ship", note: "Order " + res.number })));
      res.applied = true;
      if (isSq && webOwed && res.number) await kvPut(env, "libordn:" + res.number, { ship: sid, t }, 120);
    }
  }
  if (opts.apply) { await kvPut(env, "shipdec:" + sid, { t: Date.now(), number: res.number, lines: res.lines }); res.done = !!res.applied; }
  return res;
}
// orders merged into another order's box have no label of their own: keep them for the cron if their stock step failed
async function retryAdd23(env, sids) {
  if (!env.PACK_KV || !sids.length) return;
  const cur = await kvGet(env, "shipdec:retry", []); for (const x of sids) if (!cur.includes(x)) cur.push(x); await kvPut(env, "shipdec:retry", cur.slice(-200));
}
async function shipBuy23(env, s, merged, who) {
  // called after a label is bought: this shipment plus any merged into its box
  let main = null;
  try { main = await shipStock23(env, s, { apply: true, who }); } catch (e) { main = { error: String(e.message || e), lines: [] }; }
  const retry = [];
  if (main.error) retry.push(s.shipment_id);
  for (const m of merged || []) if (m.ok) {
    try { const r = await shipStock23(env, await ssSend(env, "GET", "/shipments/" + m.sid), { apply: true, who }); if (r.error) retry.push(m.sid); }
    catch (e) { retry.push(m.sid); }
  }
  await retryAdd23(env, retry).catch(() => {});
  return { stock: main.applied ? main.lines.filter(l => l.take > 0).map(l => ({ sku: l.sku, qty: l.take })) : [], stock_error: main.error || null };
}
// labels bought on one Pacific day, newest first, not voided
async function dayLabels23(env, day) {
  const t = Date.parse(day + "T12:00:00Z"); const a = new Date(t - 864e5).toISOString(), b = new Date(t + 864e5).toISOString();
  const out = [];
  for (let page = 1; page <= 5; page++) {
    const r = await ss(env, "/labels?page_size=100&page=" + page + "&created_at_start=" + encodeURIComponent(a) + "&created_at_end=" + encodeURIComponent(b));
    for (const l of r.labels || []) if (!l.voided && l.status !== "voided" && !l.is_return_label && dayKey(new Date(l.created_at)) === day) out.push(l);
    if (!r.pages || page >= r.pages) break;
  }
  return out;
}
async function shipScan23(env, day, opts) {
  const labels = await dayLabels23(env, day);
  const seen = new Set(), list = labels.filter(l => l.shipment_id && !seen.has(l.shipment_id) && seen.add(l.shipment_id));
  const from = Math.max(0, +opts.from || 0), lim = Math.min(25, +opts.limit || 25), rows = [];
  let i = from, fetched = 0;
  for (; i < list.length && fetched < lim; i++) {
    const l = list[i];
    const prev = await kvGet(env, "shipdec:" + l.shipment_id, null);
    if (prev) { rows.push({ sid: l.shipment_id, number: prev.number, done: true, lines: prev.lines || [], at: prev.t }); continue; }
    fetched++;
    try { const s = await ssSend(env, "GET", "/shipments/" + l.shipment_id); rows.push(await shipStock23(env, s, { apply: opts.apply, at: Date.parse(l.created_at) || Date.now(), who: opts.who })); }
    catch (e) { rows.push({ sid: l.shipment_id, error: String(e.message || e) }); }
  }
  return { day, total: list.length, next: i < list.length ? i : null, rows, fetched };
}
async function shipfix23(req, env, url, w, b) {
  if (!w) return json({ error: "bad_pin" }, 401);
  const day = /^\d{4}-\d{2}-\d{2}$/.test((b && b.day) || url.searchParams.get("day") || "") ? ((b && b.day) || url.searchParams.get("day")) : dayKey();
  if (req.method === "POST") {
    if ((ROLE_N[w.role] || 0) < 2) return json({ error: "role", message: "A Lead or Admin has to apply stock changes." }, 403);
    return json(await shipScan23(env, day, { apply: true, from: b && b.from, who: w.name }));
  }
  return json(await shipScan23(env, day, { apply: false, from: url.searchParams.get("from") }));
}
// cron: labels bought yesterday and today outside the station (ShipStation itself) get the same treatment.
// A few new shipments per run (Worker subrequest limits); when nothing is new it rests for 20 minutes.
async function shipCron23(env) {
  if (!env.PACK_KV || !env.SQUARESPACE_API_KEY || !env.SHIPSTATION_API_KEY) return { skip: true };
  const st = await kvGet(env, "shipdec:cron", { at: 0, idle: false });
  if (st.idle && Date.now() - st.at < 20 * 60e3) return { skip: true };
  let left = 8, applied = 0;
  const retry = await kvGet(env, "shipdec:retry", []), keep = [];
  for (const sid of retry) {
    if (left <= 0) { keep.push(sid); continue; }
    left--;
    try { const r = await shipStock23(env, await ssSend(env, "GET", "/shipments/" + sid), { apply: true, who: "Station (auto)" }); if (r.error) keep.push(sid); else if (r.applied) applied++; }
    catch (e) { keep.push(sid); }
  }
  if (retry.length) await kvPut(env, "shipdec:retry", keep);
  for (const day of [dayKey(new Date(Date.now() - 864e5)), dayKey()]) {
    if (left <= 0) break;
    const r = await shipScan23(env, day, { apply: true, from: 0, limit: left, who: "Station (auto)" });
    left -= r.fetched; applied += r.rows.filter(x => x.applied).length;
  }
  await kvPut(env, "shipdec:cron", { at: Date.now(), idle: left === 8 });
  return { applied, checked: 8 - left };
}
// ===== Phase 23 end =====
