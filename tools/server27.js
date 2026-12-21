// ===== Phase 27: on-hand stock =====
// Patrick (Dec 19): "It should do 2 things. Keep count of everything we have on hand, update Squarespace if we ask it
// to. When we ship something it removes it from stock." The simple on-hand model he chose:
// - The count is what is on the shelf. Receive adds; a count sets the number counted (no "minus waiting to ship").
// - Orders coming in change nothing. The label takes the stock out, for every order from every store: a pick and pack
//   listing takes its parts; a Standard/Ultimate Trickler listing or kit listing takes one pre-built kit.
// - Waiting to ship is read live from ShipStation. Available = on hand minus waiting (below 0 = backordered).
// - Squarespace gets Available when someone presses Update Squarespace, and for the items a receive or count touched.
// - One-time switch (KV lib:onhand1): on hand = the old count + what was already taken out for orders not shipped yet
//   - parts shipped since Dec 18 that never came off (website orders placed before the stock library). Cover = 0.
const ONHAND27_FROM = Date.parse("2026-12-18T08:00:00Z"), COVER27 = "MS-TRK-COVER-BLK", COVER27_AT = Date.parse("2026-12-19T20:06:07Z"), PR10_AT27 = Date.parse("2026-12-19T18:58:00Z");
INV_REASONS.onhand = "Switched to on-hand count";
let oh27Cache = { at: 0, t: 0 };
// when the on-hand count started (ms), or 0 while the old way still runs
// env STOCK_ONHAND=off keeps the old way (tests of the stock library's first version use it)
async function onhand27(env) {
  if (!env.PACK_KV || env.STOCK_ONHAND === "off" || !(await libOn(env))) return 0;
  if (Date.now() - oh27Cache.at < 20000) return oh27Cache.t;
  let t = oh27Cache.t; try { const m = await kvGet(env, "lib:onhand1", null); t = (m && m.t) || 0; } catch (e) {}
  oh27Cache = { at: Date.now(), t }; return t;
}
// Old Squarespace SKUs (SQ1234567) still come through on ShipStation lines: a scale split out of a Trickler order ships
// as SQ8490773, and the count is kept under AND-FX123. Every SKU is read as its station SKU, so a shipped item always
// finds its count (Patrick, Dec 20: "I am shipping scales and when I ship them the inventory is not updating").
const OLD27 = /*OLD27*/{}/*END_OLD27*/; // old SKU -> station SKU
const c27 = s => { const u = n23(s); return OLD27[u] || u; };
// the library's items by station SKU (and by the SKU as Squarespace has it)
const idx27 = inv => { const m = {}; for (const x of inv) if (x.sku) { m[n23(x.sku)] = x; m[c27(x.sku)] = x; } return m; };
// shipment lines that hold stock: no discount lines; a split part is skipped when its listing is on the same shipment
function lines27(s) {
  const its = (s.items || []).filter(i => i && i.sku && (+i.quantity || 0) > 0 && !(i.unit_price < 0));
  const skus = new Set(its.map(i => c27(i.sku)));
  return its.filter(i => !(i.bundle_sku && c27(i.bundle_sku) !== c27(i.sku) && skus.has(c27(i.bundle_sku)))).map(i => ({ u: c27(i.sku), q: +i.quantity || 1, name: i.name || "" }));
}
// a Standard/Ultimate Trickler listing or kit listing takes one pre-built kit (never the kit's loose parts)
const kit27 = u => /^MS-TRK-STD/.test(u) || u === "MS-KIT-STD" ? "MS-PK-STD" : /^MS-TRK-ULT/.test(u) || u === "MS-KIT-ULT" ? "MS-PK-ULT" : "";
// [part SKU, units, from a pick and pack listing]; the kit listings hold no counted parts of their own
const parts27 = (u, q) => LIB_K[u] ? LIB_K[u].map(([p, m]) => [p, m * q, true]) : u === "MS-KIT-STD" || u === "MS-KIT-ULT" ? [] : [[u, q, false]];
async function ssList27(env, q, pages) {
  const out = [];
  for (let page = 1; page <= (pages || 20); page++) {
    const r = await ss(env, "/shipments?" + q + "&page_size=100&page=" + page);
    out.push(...(r.shipments || []));
    if (!r.pages || page >= r.pages) break;
  }
  return out;
}
// units waiting to ship by part SKU (pick and pack listings count as their parts), cached 2 minutes
async function pendAll27(env, fresh) {
  if (!fresh) { const c = await kvGet(env, "pend27", null); if (c && Date.now() - c.at < 120e3) return c; }
  const by = {}, byNum = {}; let n = 0;
  for (const s of await ssList27(env, "shipment_status=pending", 20)) { n++; const num = String(s.shipment_number || ""); for (const l of lines27(s)) for (const [p, m] of parts27(l.u, l.q)) { by[p] = (by[p] || 0) + m; if (num) { const o = byNum[num] || (byNum[num] = {}); o[p] = (o[p] || 0) + m; } } }
  const out = { at: Date.now(), by, n, byNum }; /* byNum: per order, for holds */ await kvPut(env, "pend27", out, 1); return out;
}
// Squarespace gets Available (on hand minus waiting); vids = only these items and the listings made from them
async function libPush27(env, vids) {
  const inv = (await libCall(env, "get", {})).body.inventory || [];
  const pend = (await pendAll27(env)).by;
  const ov = typeof sqOv28 === "function" ? await sqOv28(env) : null, on28 = x => !ov || sqOn28(ov, x); // Squarespace tracking boxes (phase 28)
  const cfg29 = {}; if (typeof x29 === "function") for (const [k, c] of Object.entries(await kvGet(env, "itemcfg", {}))) { cfg29[k] = c; if (c && c.sq) cfg29[n23(c.sq)] = c; } // by station SKU and Squarespace SKU
  const bySku = idx27(inv), byVid = {}; for (const x of inv) byVid[x.variantId] = x;
  const held = typeof held29 === "function" ? await held29(env) : {}; // units set aside for an order that isn't waiting to ship yet
  const avail = x => {
    const u = c27(x.sku), k = LIB_K[u];
    if (k) { const tr = k.map(([p, m]) => [bySku[p], m]).filter(([p]) => p && !p.isUnlimited && on28(p)); return tr.length ? Math.min(...tr.map(([p, m]) => Math.floor((p.quantity - (pend[c27(p.sku)] || 0) - (held[p.variantId] || 0)) / m))) : null; }
    return x.isUnlimited ? null : x.quantity - (pend[u] || 0) - (held[x.variantId] || 0);
  };
  let real = [];
  if (vids) {
    const want = new Set(vids.filter(v => byVid[v])); const skus = new Set([...want].map(v => n23(byVid[v].sku)));
    for (const [c, k] of Object.entries(LIB_K)) if (bySku[c] && k.some(([p]) => skus.has(p))) want.add(bySku[c].variantId);
    const ids = [...want];
    for (let i = 0; i < ids.length; i += 50) { const r = await sqReal(env, "/" + ids.slice(i, i + 50).join(",")); if (!r.ok) throw new Error("Squarespace inventory " + r.status); real.push(...((r.body && r.body.inventory) || [])); }
  } else real = await libRealAll(env);
  const fin = [], unl = [], changes = [];
  for (const it of real) {
    const x = byVid[it.variantId]; if (!x) continue;
    const a = avail(x); let want;
    if (a === null || (ov ? !LIB_K[c27(x.sku)] && !on28(x) : libAlwaysUnl(it.sku))) want = null; // a listing made from parts follows its ticked parts
    else if (a <= 0 && libBack(env, it.sku) && !(ov && ov[x.variantId] === true)) want = null; // a ticked box sells out at 0
    else want = Math.max(0, a - (+((cfg29[n23(it.sku)] || {}).buf) || 0)); // safety buffer held back from the site (phase 29)
    const have = it.isUnlimited ? null : (it.quantity ?? 0);
    if (want === have) continue;
    changes.push({ sku: it.sku || "", name: clip(it.descriptor || x.descriptor || "", 80), from: have, to: want });
    if (want === null) unl.push(it.variantId); else fin.push({ variantId: it.variantId, quantity: want });
  }
  const ops = [...fin.map(x => ["f", x]), ...unl.map(x => ["u", x])]; let pushed = 0, errs = 0;
  for (let i = 0; i < ops.length; i += 50) {
    const part = ops.slice(i, i + 50), body = {};
    const f = part.filter(x => x[0] === "f").map(x => x[1]), u = part.filter(x => x[0] === "u").map(x => x[1]);
    if (f.length) body.setFiniteOperations = f; if (u.length) body.setUnlimitedOperations = u;
    const r = await sqReal(env, "/adjustments", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify(body) });
    if (r.status === 204 || r.ok) pushed += part.length; else { errs++; console.log("push27 refused", r.status, String(r.text || "").slice(0, 200)); }
  }
  return { at: Date.now(), checked: real.length, pushed, errs, changes: changes.slice(0, 300) };
}
async function push27Api(req, env, w) {
  if (req.method === "GET") return json({ onhand: !!(await onhand27(env)), last: await kvGet(env, "push27", null) });
  if ((ROLE_N[w.role] || 0) < 2) return json({ error: "role", message: "A Lead or Admin has to update Squarespace." }, 403);
  if (!(await onhand27(env))) return json({ error: "not_on", message: "The station isn't keeping the stock yet, so there is nothing to send." }, 409);
  const r = await libPush27(env, null); r.who = w.name; await kvPut(env, "push27", r);
  return json(Object.assign({ ok: true }, r));
}
// after a receive or count: Squarespace gets the new Available for those items (a failure never undoes the save)
async function pushAfter27(env, vids) {
  try { if (!vids.length || !(await onhand27(env))) return null; return await libPush27(env, vids); }
  catch (e) { console.log("push27 after save", e && e.message); return { error: String(e.message || e) }; }
}
// pre-built kits off the station's kit count when the order ships (may go below 0: built but not checked in)
async function kitTake27(env, kits, key, number, who) {
  if (!env.PACK_KV || (await kvGet(env, "kit27:" + key, null))) return;
  const st = await kvGet(env, "prepack", { defs: null, counts: {}, log: [], used: {} }); st.counts = st.counts || {}; st.log = st.log || [];
  const t = Date.now(), entries = [];
  for (const [k, n] of Object.entries(kits)) {
    if (!n) continue; const before = st.counts[k] || 0; st.counts[k] = before - n;
    st.log.push({ t, sku: k, d: -n, what: "shipped #" + number, who: who || "Station" });
    entries.push({ t, key, who: who || "Station", kind: "pp", id: k, op: "dec", qty: n, before, after: before - n, reason: "shipped", note: "Order " + number, src: "ship" });
  }
  st.log = st.log.slice(-600); await kvPut(env, "prepack", st); await kvPut(env, "kit27:" + key, { t }, 60); await invLogAdd(env, entries);
}
// the label takes the stock out (labels bought after the switch; shipStock23 hands them here)
async function ship27(env, s, opts, res, oh) {
  const sid = s.shipment_id, at = opts.at || Date.now(), num = String(s.shipment_number || "");
  const inv = (await libCall(env, "get", {})).body.inventory || [];
  const bySku = idx27(inv);
  const log = await kvGet(env, "invlog", []);
  // a station page still open from before the switch takes stock when it makes a manual order or a reship: honor those
  const early = {};
  if (s.store_id !== SQ_STORE23(env)) {
    for (const e of log) if (e.key === "reship-" + num && e.op === "dec" && e.vid && e.t >= oh) early["v:" + e.vid] = (early["v:" + e.vid] || 0) + (+e.qty || 0);
    for (const [k, v] of Object.entries(await preDone23(env, s, oh))) { const u = c27(k); early["s:" + u] = (early["s:" + u] || 0) + v; }
  }
  const want = {}, kits = {};
  for (const l of lines27(s)) {
    let q = l.q; const own = bySku[l.u];
    const d1 = Math.min(q, early["s:" + l.u] || 0); if (d1) { early["s:" + l.u] -= d1; q -= d1; }
    const d2 = own ? Math.min(q, early["v:" + own.variantId] || 0) : 0; if (d2) { early["v:" + own.variantId] -= d2; q -= d2; }
    if (d1 + d2) res.lines.push({ sku: l.u, name: l.name, qty: d1 + d2, take: 0, why: "Taken out when the order was made" });
    if (!q) continue;
    const k = kit27(l.u);
    if (k) { kits[k] = (kits[k] || 0) + q; res.lines.push({ sku: k, from: l.u, name: "Pre-built kit", qty: q, take: q, kit: true, why: "Shipped (pre-built kit)" }); }
    const ps = parts27(l.u, q);
    if (!ps.length && !k) res.lines.push({ sku: l.u, name: l.name, qty: q, take: 0, why: "Not a store item" });
    for (const [p, n] of ps) {
      const x = bySku[p], base = { sku: p, from: l.u, name: (x && x.descriptor) || l.name, qty: n };
      if (!x) { res.lines.push(Object.assign(base, { take: 0, why: "Not a store item" })); continue; }
      if (x.isUnlimited) { res.lines.push(Object.assign(base, { vid: x.variantId, take: 0, why: "Not counted" })); continue; }
      if (log.some(e => e.vid === x.variantId && e.op === "set" && e.t >= at && e.key !== "onhand1")) { res.lines.push(Object.assign(base, { vid: x.variantId, take: 0, why: "Counted after it shipped" })); continue; }
      const before = x.quantity - (want[x.variantId] || 0);
      res.lines.push(Object.assign(base, { vid: x.variantId, take: n, before, why: "Shipped" }));
      want[x.variantId] = (want[x.variantId] || 0) + n;
    }
  }
  res.at = at;
  if (!opts.apply) return res;
  const ops = Object.entries(want).map(([variantId, quantity]) => ({ variantId, quantity }));
  if (ops.length) {
    const r = await libCall(env, "adjust", { key: "ship-" + sid, dec: ops });
    if (r.status !== 200) { res.error = "Stock library said " + r.status + ": " + JSON.stringify(r.body).slice(0, 160); return res; }
    const t = Date.now(), who = clip(opts.who || "", 40);
    await invLogAdd(env, res.lines.filter(l => l.take && l.vid).map(l => ({ t, key: "ship-" + sid, who, kind: "store", vid: l.vid, sku: l.sku, name: clip(l.name, 80), op: "dec", qty: l.take,
      before: l.before, after: l.before - l.take, reason: "shipped", src: "ship", note: "Order " + res.number + (l.from && l.from !== l.sku ? " (" + l.from + ")" : "") })));
    res.applied = true;
  }
  if (Object.keys(kits).length) { await kitTake27(env, kits, "shipkit-" + sid, res.number, clip(opts.who || "", 40)); res.applied = true; }
  // a shipped line with a code the station can't match to an item is written down, so a mismatch never hides again.
  // One record per shipment (a retry writes the same record), saved before the shipment is marked done.
  const un27 = res.lines.filter(l => l.why === "Not a store item" && l.sku && !/^[0-9A-F]{24}$/.test(l.sku) && l.sku !== "CUSTOM");
  if (un27.length) await kvPut(env, "unm:" + sid, { t: at, number: num, lines: un27.map(l => ({ sku: clip(l.sku, 60), name: clip(l.name, 100), qty: l.qty })) }, 30);
  await kvPut(env, "shipdec:" + sid, { t: Date.now(), number: res.number, lines: res.lines, onhand: true });
  if (typeof holdShip29 === "function") await holdShip29(env, num); // units held for this order have shipped
  res.done = !!res.applied;
  return res;
}
// One time (Dec 21): labels since the switch whose item shipped under an old SKU were written down as "Not a store
// item" and nothing came off. Each such line comes off once now (the stock library remembers the key) unless the item
// was counted after it shipped. Runs in steps from the cron; KV skufix1 holds the report when it is done.
async function skuFix32(env) {
  if (!env.PACK_KV || !(await onhand27(env)) || (await kvGet(env, "skufix1", null))) return null;
  const st = await kvGet(env, "skufix1p", { cursor: "", n: 0, units: 0, items: [], skipped: [] });
  const bySku = idx27((await libCall(env, "get", {})).body.inventory || []), log = await kvGet(env, "invlog", []);
  const r = await env.PACK_KV.list(Object.assign({ prefix: "shipdec:se-", limit: 120 }, st.cursor ? { cursor: st.cursor } : {}));
  const touched = new Set();
  for (const k of r.keys || []) {
    const d = await kvGet(env, k.name, null), sid = k.name.slice(8); if (!d || !d.onhand || !Array.isArray(d.lines)) continue;
    const ops = [], ent = []; let ch = false;
    for (const l of d.lines) {
      if (l.take || l.why !== "Not a store item" || !(l.qty > 0)) continue;
      const x = bySku[c27(l.sku)]; if (!x || x.combo || c27(l.sku) === n23(l.sku)) continue;
      if (x.isUnlimited) continue; // not counted: nothing to take from
      if (log.some(e => e.vid === x.variantId && e.op === "set" && e.t >= d.t && e.key !== "onhand1")) { l.why = "Counted after it shipped"; l.vid = x.variantId; ch = true; st.skipped.push({ sku: c27(l.sku), qty: l.qty, number: d.number }); continue; }
      const before = x.quantity; x.quantity -= l.qty;
      ops.push({ variantId: x.variantId, quantity: l.qty });
      ent.push({ t: Date.now(), key: "skufix1-" + sid, who: "Station", kind: "store", vid: x.variantId, sku: c27(l.sku), name: clip(x.descriptor || l.name, 80), op: "dec", qty: l.qty, before, after: before - l.qty, reason: "shipped", src: "skufix",
        note: "Order " + d.number + " shipped " + dayKey(new Date(d.t)) + " as " + n23(l.sku) + ", taken off the count now" });
      Object.assign(l, { vid: x.variantId, take: l.qty, before, why: "Shipped", from: n23(l.sku), sku: c27(l.sku) }); ch = true;
    }
    if (ops.length) {
      const a = await libCall(env, "adjust", { key: "skufix1-" + sid, dec: ops }); if (a.status !== 200) throw new Error("stock library " + a.status);
      if (a.body && a.body.already) { for (const e of ent) { const x = bySku[e.sku]; if (x) x.quantity += e.qty; } } // an earlier run took it
      if (!log.some(e => e.key === "skufix1-" + sid)) await invLogAdd(env, ent);
      for (const e of ent) { st.n++; st.units += e.qty; touched.add(e.vid); if (st.items.length < 300) st.items.push({ sku: e.sku, qty: e.qty, number: d.number }); }
    }
    if (ch) await kvPut(env, k.name, d);
  }
  if (touched.size) { try { await pushAfter27(env, [...touched]); } catch (e) {} }
  if (r.list_complete === false && r.cursor) { st.cursor = r.cursor; await kvPut(env, "skufix1p", st); return { more: true, n: st.n }; }
  await kvPut(env, "skufix1", { t: Date.now(), n: st.n, units: st.units, items: st.items, skipped: st.skipped.slice(0, 100) });
  return { n: st.n, units: st.units };
}
// shipped lines of the last 30 days that matched no item (newest first)
async function unmatched27(env) {
  if (!env.PACK_KV) return [];
  const r = await env.PACK_KV.list({ prefix: "unm:", limit: 200 }); const out = [];
  for (const k of r.keys || []) { const d = await kvGet(env, k.name, null); if (d) for (const l of d.lines || []) out.push({ t: d.t, number: d.number, sku: l.sku, name: l.name, qty: l.qty }); }
  return out.sort((a, z) => z.t - a.t);
}
// backorder listings (Botnia, BACKORDER_PREFIXES) that sold out on the site go back to Unlimited, as before: they're
// ordered in when they sell. This is the only thing the cron still changes on Squarespace.
async function backSweep27(env, real) {
  const ov = typeof sqOv28 === "function" ? await sqOv28(env) : {};
  const zero = real.filter(it => libBack(env, it.sku) && !it.isUnlimited && (it.quantity ?? 0) <= 0 && ov[it.variantId] !== true).map(it => it.variantId).slice(0, 50);
  if (!zero.length) return null;
  const r = await sqReal(env, "/adjustments", { method: "POST", headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() }, body: JSON.stringify({ setUnlimitedOperations: zero }) });
  return { setUnlimited: zero.length, ok: r.status === 204 || !!r.ok };
}
// ----- one-time switch to on-hand counts -----
// Old meaning: shelf minus sold-not-shipped (web orders came off when they came in; a count subtracted orders waiting).
// New meaning: shelf. So each count gets back what it had already taken out for orders still waiting to ship (they
// come off at the label now), and loses parts that shipped since Dec 18 without ever coming off (website orders placed
// before the stock library: Squarespace counted each listing by itself, so pick and pack parts and parts it didn't
// count never moved). A count after an order came in decides for that order: a gross count (everything on the shelf)
// already holds it; a count that subtracted waiting orders had taken it out.
async function plan27(env, importAt, t0) {
  const inv = (await libCall(env, "get", {})).body.inventory || [];
  const bySku = idx27(inv);
  const log = await kvGet(env, "invlog", []);
  const unc = new Set(log.filter(e => e.key === "trackfix1" && e.sku).map(e => n23(e.sku))); // not counted when the library started
  const setsBy = {}; for (const e of log) if (e.op === "set" && e.vid && e.kind === "store" && e.src !== "lib" && e.key !== "onhand1") (setsBy[e.vid] = setsBy[e.vid] || []).push(e);
  for (const v of Object.keys(setsBy)) setsBy[v].sort((a, b) => a.t - b.t);
  // did this count already leave out units of orders waiting to ship? Inventory subtracted waiting orders (their pick and
  // pack parts only after PR 10); Receive subtracted the item's own orders only
  const subtracted = (e, combo) => e.src === "inventory" ? (!combo || e.t >= PR10_AT27) : (e.src === "count" || e.src === "recv" || e.src === "station") ? !combo : true;
  const SQ = SQ_STORE23(env);
  const add = {}, take = {}, notes = {};
  const note = (vid, k, num, n) => { const o = notes[vid] = notes[vid] || { back: [], gone: [] }; if (o[k].length < 25) o[k].push("#" + num + (n > 1 ? " x" + n : "")); };
  // units of a part that an order not shipped yet already took out of the count
  const outFor = (x, n, combo, created, took0) => {
    const sets = (setsBy[x.variantId] || []).filter(e => e.t > created), last = sets[sets.length - 1];
    if (!last) return took0;
    if (gross23(last)) return 0;
    return subtracted(last, combo) ? n : 0;
  };
  const back = (num, created, parts) => {
    for (const [p, n, combo, took0] of parts) {
      const x = bySku[p]; if (!x || x.isUnlimited || x.combo) continue;
      const a = Math.min(n, outFor(x, n, combo, created, took0)); if (a > 0) { add[x.variantId] = (add[x.variantId] || 0) + a; note(x.variantId, "back", num, a); }
    }
  };
  // ShipStation: orders waiting to ship, and labels since Dec 18 (when each was bought)
  const labelAt = {};
  for (let t = ONHAND27_FROM + 12 * 3600e3; dayKey(new Date(t)) <= dayKey(); t += 864e5)
    for (const l of await dayLabels23(env, dayKey(new Date(t)))) { const c = Date.parse(l.created_at) || 0; if (l.shipment_id && (!labelAt[l.shipment_id] || c < labelAt[l.shipment_id])) labelAt[l.shipment_id] = c; }
  const pend = await ssList27(env, "shipment_status=pending", 20);
  const shipped = await ssList27(env, "shipment_status=label_purchased&modified_at_start=" + encodeURIComponent(new Date(ONHAND27_FROM - 864e5).toISOString()), 20);
  const numShip = {}; // order number -> earliest label time
  for (const s of shipped) { const a = labelAt[s.shipment_id]; if (a && s.shipment_number) numShip[s.shipment_number] = Math.min(numShip[s.shipment_number] || Infinity, a); }
  const waitingSet = [], shippedSet = [];
  for (const s of pend) waitingSet.push(s);
  for (const s of shipped) { const a = labelAt[s.shipment_id]; if (!a) continue; if (a >= t0) waitingSet.push(s); else if (a >= ONHAND27_FROM) shippedSet.push([s, a]); }
  let waiting = 0, gone = 0;
  // orders not shipped yet (website orders since the library started are done from Squarespace below)
  for (const s of waitingSet) {
    const created = Date.parse(s.created_at || s.order_date || "") || 0; if (created >= t0) continue;
    const num = String(s.shipment_number || ""), web = s.store_id === SQ;
    if (web && created >= importAt) continue;
    const parts = [];
    if (web) { for (const l of lines27(s)) for (const [p, n, combo] of parts27(l.u, l.q)) parts.push([p, n, combo, combo || unc.has(p) ? 0 : n]); }
    else {
      // other stores: the station took stock only for Sell records and reships
      const pre = await preDone23(env, s), rs = {};
      for (const e of log) if (e.key === "reship-" + num && e.op === "dec" && e.vid) rs[e.vid] = (rs[e.vid] || 0) + (+e.qty || 0);
      for (const l of lines27(s)) {
        const own = bySku[l.u]; let took = Math.min(l.q, pre[l.u] || 0); if (took) pre[l.u] -= took;
        if (own && rs[own.variantId]) { const d = Math.min(l.q - took, rs[own.variantId]); rs[own.variantId] -= d; took += d; }
        for (const [p, n, combo] of parts27(l.u, l.q)) parts.push([p, n, combo, l.q ? Math.round(n * took / l.q) : 0]);
      }
    }
    back(num, created, parts); waiting++;
  }
  // website orders since the library started: taken out when they came in, unless shipped before the switch
  const kits = {};
  const orders = await libOrders(env, importAt - 10 * 60e3, Date.now());
  for (const o of orders) {
    const created = Date.parse(o.createdOn || "") || 0; if (created < importAt || created >= t0) continue;
    const led = await kvGet(env, "libord:" + o.id, null); if (!led || !led.took || led.back) continue;
    const num = String(o.orderNumber || ""), sa = numShip[num];
    if (sa && sa < t0) continue; // shipped before the switch: the count already had it out
    if (o.fulfillmentStatus === "FULFILLED" && !(sa >= t0)) continue; // handed over without a label
    const parts = [];
    for (const l of o.lineItems || []) { const u = n23(l.sku), q = +l.quantity || 0; if (!u || !q) continue; for (const [p, n, combo] of parts27(u, q)) parts.push([p, n, combo, n]); }
    back(num, created, parts); waiting++;
    const pk = num ? await kvGet(env, "pkord:" + num, null) : null;
    if (pk && pk.kits) for (const [k, n] of Object.entries(pk.kits)) kits[k] = (kits[k] || 0) + (+n || 0);
  }
  // shipped since Dec 18 and never taken out: website orders placed before the library, their pick and pack parts and
  // parts the library didn't count; a count after the label, or one that had left the order out, already covers it
  for (const [s, at] of shippedSet) {
    const created = Date.parse(s.created_at || s.order_date || "") || 0;
    if (s.store_id !== SQ || created >= importAt) continue;
    const num = String(s.shipment_number || ""); let dec = null;
    for (const l of lines27(s)) for (const [p, n, combo] of parts27(l.u, l.q)) {
      if (!combo && !unc.has(p)) continue;
      const x = bySku[p]; if (!x || x.isUnlimited || x.combo) continue;
      if (!combo) { if (dec === null) dec = await kvGet(env, "shipdec:" + s.shipment_id, null); if (dec && (dec.lines || []).some(z => n23(z.sku) === p && z.take > 0)) continue; }
      const sets = (setsBy[x.variantId] || []).filter(e => e.t > created);
      if (sets.some(e => e.t >= at)) continue;
      const last = sets[sets.length - 1];
      if (last && !gross23(last) && subtracted(last, combo)) continue;
      take[x.variantId] = (take[x.variantId] || 0) + n; note(x.variantId, "gone", num, n);
    }
    gone++;
  }
  const changes = [];
  const cov = bySku[COVER27];
  const coverSet = cov && !log.some(e => e.vid === cov.variantId && e.t > COVER27_AT && (e.op === "inc" || e.op === "set") && e.src !== "lib");
  const byVid = {}; for (const x of inv) byVid[x.variantId] = x;
  for (const vid of new Set([...Object.keys(add), ...Object.keys(take), ...(coverSet ? [cov.variantId] : [])])) {
    const x = byVid[vid]; const a = add[vid] || 0, g = take[vid] || 0, o = notes[vid] || { back: [], gone: [] };
    const parts = [];
    if (a) parts.push("+" + a + " for orders not shipped yet (" + o.back.join(", ") + "): they come off when they ship now");
    if (g) parts.push("-" + g + " shipped since Dec 18 but never taken out (" + o.gone.join(", ") + ")");
    if (coverSet && vid === cov.variantId) {
      changes.push({ vid, sku: x.sku, name: x.descriptor || "", set: 0, before: x.quantity, after: 0, note: "On hand 0: Patrick shipped the last cover Dec 19 at 12:06 PM. Cover orders still waiting show as backordered." });
      continue;
    }
    if (a === g) continue;
    changes.push({ vid, sku: x.sku, name: x.descriptor || "", d: a - g, before: x.quantity, after: x.quantity + a - g, note: "On hand = shelf now. " + parts.join("; ") });
  }
  return { t0, at: Date.now(), changes, kits, waiting, shipped: gone };
}
async function libConvert27(env, importAt) {
  let mark = await kvGet(env, "lib:onhand1", null);
  if (mark && mark.done) return null;
  if (!env.SHIPSTATION_API_KEY || !importAt || env.STOCK_ONHAND === "off") return null;
  // from this moment orders no longer come off when they come in and labels take the stock out
  if (!mark) { mark = { t: Date.now() }; await kvPut(env, "lib:onhand1", mark); oh27Cache = { at: Date.now(), t: mark.t }; }
  let plan = await kvGet(env, "lib:onhand1plan", null);
  if (!plan || plan.t0 !== mark.t) { plan = await plan27(env, importAt, mark.t); await kvPut(env, "lib:onhand1plan", plan, 90); }
  const inc = [], dec = [], set = [];
  for (const c of plan.changes) { if (c.set != null) set.push({ variantId: c.vid, quantity: c.set }); else if (c.d > 0) inc.push({ variantId: c.vid, quantity: c.d }); else if (c.d < 0) dec.push({ variantId: c.vid, quantity: -c.d }); }
  if (inc.length || dec.length || set.length) {
    const r = await libCall(env, "adjust", { key: "onhand1", inc, dec, set });
    if (r.status !== 200) throw new Error("library refused the on-hand switch " + JSON.stringify(r.body));
  }
  // kits taken out when website orders came in go back on the shelf: they come off when those orders ship
  const kk = Object.entries(plan.kits || {}).filter(([, n]) => n > 0);
  if (kk.length) {
    const st = await kvGet(env, "prepack", { defs: null, counts: {}, log: [], used: {} }); st.counts = st.counts || {}; st.log = st.log || [];
    if (!st.onhand1) {
      const t = Date.now(), entries = [];
      for (const [k, n] of kk) { const before = st.counts[k] || 0; st.counts[k] = before + n; st.log.push({ t, sku: k, d: n, what: "On-hand switch: kits for orders not shipped yet", who: "Station" });
        entries.push({ t, key: "onhand1-pp", who: "Station", kind: "pp", id: k, op: "inc", qty: n, before, after: before + n, reason: "onhand", note: "Taken out when the website orders came in; they come off when those orders ship now", src: "lib" }); }
      st.onhand1 = { t }; st.log = st.log.slice(-600); await kvPut(env, "prepack", st); await invLogAdd(env, entries);
    }
  }
  const t = Date.now();
  await invLogAdd(env, plan.changes.map(c => ({ t, key: "onhand1", who: "Station", kind: "store", vid: c.vid, sku: c.sku, name: clip(c.name, 80), op: c.set != null ? "set" : c.d > 0 ? "inc" : "dec",
    qty: c.set != null ? c.set : Math.abs(c.d), before: c.before, after: c.after, reason: "onhand", note: clip(c.note, 400), src: "lib" })));
  mark = { t: mark.t, done: Date.now(), changes: plan.changes.length, waiting: plan.waiting, shipped: plan.shipped, kits: plan.kits };
  await kvPut(env, "lib:onhand1", mark); oh27Cache.at = 0; libCache.at = 0;
  try { await env.PACK_KV.delete("pend27"); } catch (e) {}
  return mark;
}
// ===== Phase 27 end =====
