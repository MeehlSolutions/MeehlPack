// ===== Phase 22: profit & loss =====
// Squarespace sales ledger for the P&L view (Analytics > Profit & loss).
// KV sal:st      sync state {v, o:{cur,done,since,icur,at,err,n}, t:{...}}
// KV sal:m:YYYY-MM  {orderId: row}  compact Squarespace orders (row = salRow), by Pacific order date
// KV sal:tx      {orderId: [paid, fee, refunded, net, provider]}  from the Transactions API (real card fees)
// KV pl:opex     {items:[{id,name,amt,per:"month"|"year"|"once",date,from,to,cat}], venmo:{pct,fixed}}
const SAL_V = 1;
const SQ_TX = "https://api.squarespace.com/1.0/commerce/transactions";
const mv22 = v => v && v.value != null ? Math.round((+v.value || 0) * 100) / 100 : 0;
const INTL_RX22 = /international\s+shipping[^#]*#\s*(\d{3,7})/i;
function salRow(o) {
  const a = o.shippingAddress || o.billingAddress || {};
  const L = (o.lineItems || []).map(i => [clip(i.sku || "", 50), i.quantity || 1, mv22(i.unitPricePaid), String(i.lineItemType || "").slice(0, 4), clip(i.productName, 90)]);
  let intl = ""; for (const l of L) { if (l[3] !== "SERV") continue; const m = INTL_RX22.exec(l[4] || ""); if (m) { intl = m[1]; break; } }
  return { id: o.id, n: String(o.orderNumber || ""), d: o.createdOn ? dayKey(new Date(o.createdOn)) : "", em: clip(o.customerEmail, 80),
    nm: clip([a.firstName, a.lastName].filter(Boolean).join(" "), 50), cc: a.countryCode || "", st: String(o.fulfillmentStatus || "").toLowerCase(), ps: String(o.paymentState || "").toLowerCase(),
    sub: mv22(o.subtotal), ship: mv22(o.shippingTotal), disc: mv22(o.discountTotal), tax: mv22(o.taxTotal), ref: mv22(o.refundedTotal), tot: mv22(o.grandTotal),
    tm: o.testmode ? 1 : 0, L, intl, codes: (o.discountLines || []).map(x => clip(x.promoCode || x.name, 30)).filter(Boolean).slice(0, 3) };
}
function salTx(d) {
  // fee = processing fees net of fee refunds; fallback: paid - refunded - net payment
  let paid = 0, refd = 0, fee = 0, hasFee = false, prov = "";
  for (const p of d.payments || []) {
    paid += mv22(p.amount); refd += mv22(p.refundedAmount); prov = prov || String(p.provider || "").slice(0, 12);
    for (const f of p.processingFees || []) { hasFee = true; fee += f.netAmount ? mv22(f.netAmount) : mv22(f.amount) - mv22(f.refundedAmount); }
  }
  const net = mv22(d.totalNetPayment);
  if (!hasFee) fee = paid - refd - net;
  const r = x => Math.round(x * 100) / 100;
  return [r(paid), r(Math.max(0, fee)), r(refd), r(net), prov];
}
async function sqGet22(env, u) {
  const r = await fetch(u, { headers: { authorization: "Bearer " + env.SQUARESPACE_API_KEY, "user-agent": "MeehlPackStation/1.0" } });
  const t = await r.text(); let b = null; try { b = JSON.parse(t); } catch (e) {} return { status: r.status, ok: r.ok, b };
}
// one sync lane (orders or transactions): full pass by cursor, then modified-window updates
async function salLane(env, L, base, listKey, onRows, pages) {
  const now = Date.now();
  if (L.err === "no_permission" && now - (L.at || 0) < 6 * 3600000) return 0;
  let calls = 0;
  if (!L.done) {
    if (!L.started) L.started = new Date(now - 600000).toISOString();
    for (let i = 0; i < pages; i++) {
      const r = await sqGet22(env, base + (L.cur ? "?cursor=" + encodeURIComponent(L.cur) : "")); calls++;
      if (r.status === 401 || r.status === 403) { L.err = "no_permission"; L.at = now; return calls; }
      if (!r.ok) { L.err = "HTTP " + r.status; return calls; }
      L.err = null; const list = (r.b && r.b[listKey]) || []; await onRows(list); L.n = (L.n || 0) + list.length;
      const pg = r.b && r.b.pagination;
      if (!pg || !pg.hasNextPage || !pg.nextPageCursor) { L.done = true; L.cur = null; L.since = L.started; break; }
      L.cur = pg.nextPageCursor;
    }
  } else if (L.icur || now - (L.at || 0) > 240000) {
    if (!L.icur) { L.iend = new Date(now).toISOString(); }
    for (let i = 0; i < pages; i++) {
      const u = L.icur ? base + "?cursor=" + encodeURIComponent(L.icur) : base + "?modifiedAfter=" + encodeURIComponent(L.since) + "&modifiedBefore=" + encodeURIComponent(L.iend);
      const r = await sqGet22(env, u); calls++;
      if (r.status === 401 || r.status === 403) { L.err = "no_permission"; L.at = now; return calls; }
      if (!r.ok) { L.err = "HTTP " + r.status; L.icur = null; return calls; }
      L.err = null; await onRows((r.b && r.b[listKey]) || []);
      const pg = r.b && r.b.pagination;
      if (!pg || !pg.hasNextPage || !pg.nextPageCursor) { L.icur = null; L.since = new Date(Date.parse(L.iend) - 120000).toISOString(); L.at = now; break; }
      L.icur = pg.nextPageCursor;
    }
  }
  return calls;
}
async function salStep(env, pages) {
  if (!env.PACK_KV || !env.SQUARESPACE_API_KEY) return { error: "not_configured" };
  let st = await kvGet(env, "sal:st", null);
  if (!st || st.v !== SAL_V) st = { v: SAL_V, o: { done: false }, t: { done: false } };
  const months = {}; const touched = new Set();
  const mget = async k => months[k] || (months[k] = await kvGet(env, "sal:m:" + k, {}));
  let tx = null; let txCh = false;
  const n = pages || 4; let calls = 0;
  try {
    calls += await salLane(env, st.o, SQ_ORD, "result", async list => {
      for (const o of list) { if (!o || !o.id) continue; const r = salRow(o); const mk = (r.d || "none").slice(0, 7); const m = await mget(mk); m[o.id] = r; touched.add(mk); }
    }, n);
    calls += await salLane(env, st.t, SQ_TX, "documents", async list => {
      if (!tx) tx = await kvGet(env, "sal:tx", {});
      for (const d of list) { if (!d || !d.salesOrderId || d.voided) continue; tx[d.salesOrderId] = salTx(d); txCh = true; }
    }, n);
  } catch (e) { st.err = String(e.message || e).slice(0, 200); }
  for (const mk of touched) await kvPut(env, "sal:m:" + mk, months[mk]);
  if (txCh) await kvPut(env, "sal:tx", tx);
  st.at2 = Date.now(); await kvPut(env, "sal:st", st);
  return salProg(st, calls);
}
function salProg(st, calls) { return { orders: { done: !!st.o.done, n: st.o.n || 0, err: st.o.err || null }, tx: { done: !!st.t.done, n: st.t.n || 0, err: st.t.err || null }, at: st.at2 || null, calls: calls || 0 }; }
async function salMonths(env) { return (await env.PACK_KV.list({ prefix: "sal:m:" })).keys.map(k => k.name.slice(6)).filter(k => /^\d{4}-\d{2}$/.test(k)).sort(); }
// everything the P&L needs for orders placed from..to (order basis: labels and international shipping invoices follow their order)
async function plData(env, from, to) {
  const months = await salMonths(env); const all = {}; const nums = new Map();
  for (const mk of months) { const m = await kvGet(env, "sal:m:" + mk, {}); for (const [id, r] of Object.entries(m)) { if (r.tm) continue; all[id] = r; if (r.n) nums.set(r.n, id); } }
  const orders = Object.values(all).filter(r => r.d >= from && r.d <= to && !r.intl);
  const inSet = new Set(orders.map(r => r.n));
  // international shipping invoices: matched to an order in range, or dated in range with an order we can't find
  const inv = Object.values(all).filter(r => r.intl && (inSet.has(r.intl) || (r.d >= from && r.d <= to && !nums.has(r.intl))));
  const txAll = await kvGet(env, "sal:tx", {}); const tx = {};
  for (const r of orders.concat(inv)) if (txAll[r.id]) tx[r.id] = txAll[r.id];
  // labels: from the start month to now
  const ship = await kvGet(env, "ana:ship", {}); const pkAll = await kvGet(env, "ana:pkg", {});
  const lk = (await env.PACK_KV.list({ prefix: "ana:m:" })).keys.map(k => k.name.slice(6)).filter(k => k >= from.slice(0, 7)).sort();
  const labels = []; const ships = {};
  for (const k of lk) {
    const m = await kvGet(env, "ana:m:" + k, {});
    for (const [id, x] of Object.entries(m)) {
      const sh = x.sid ? ship[x.sid] : null; const n = sh ? String(sh.n || "") : "";
      const mine = n && inSet.has(n); const other = x.d >= from && x.d <= to && !(n && nums.has(n));
      if (!mine && !other) continue;
      labels.push({ id, d: x.d, c: x.c || 0, ins: x.ins || 0, v: x.v ? 1 : 0, ret: x.ret ? 1 : 0, sid: x.sid || "", svc: x.svc || "", car: x.car || "", pk: pkAll[id] || 0 });
      if (x.sid && sh) ships[x.sid] = { n, p: sh.p || 0, a: sh.a || 0, tx: sh.tx || 0, s: sh.s || 0, cc: sh.cc || "", nm: sh.nm || "", it: sh.it || null };
    }
  }
  const st = await kvGet(env, "sal:st", null); const ana = await kvGet(env, "ana:st", null);
  return { orders, inv, tx, labels, ships, opex: (await kvGet(env, "pl:opex", null)) || PL_OPEX_SEED, buys: (await kvGet(env, "pl:buys", null)) || PL_BUYS_SEED, state: st ? salProg(st) : null, ana: ana ? { ldone: ana.ldone, sdone: ana.sdone } : null, from, to };
}
// Starting overhead (until someone saves the Overhead tab): real monthly totals from QuickBooks (P&L by month,
// Jan 1 - Dec 18 2026, read Dec 18). Left out on purpose: QuickBooks COGS (stock purchases), Shipping & postage and
// Commissions & fees, because the station already counts product cost, labels and card fees.
const PL_OPEX_SEED = { src: "QuickBooks Dec 18 2026", items: [
  { id: "qb-pay", name: "Payroll (wages + payroll taxes)", amt: 5200, per: "month", src: "QuickBooks", by: { "2026-06": 2027.09, "2026-07": 4370.06, "2026-08": 4846.71, "2026-09": 4692.62, "2026-10": 4672.36, "2026-11": 6238.58, "2026-12": 3363.84 } },
  { id: "qb-rent", name: "Rent", amt: 2079.95, per: "month", from: "2026-10", src: "QuickBooks", by: { "2026-10": 2079.95, "2026-11": 2079.95, "2026-12": 2079.95 } },
  { id: "qb-util", name: "Utilities + internet", amt: 105, per: "month", src: "QuickBooks", by: { "2026-08": 186.15, "2026-09": 105, "2026-10": 105, "2026-11": 412.44, "2026-12": 105 } },
  { id: "qb-ins", name: "Business insurance", amt: 5879.2, per: "year", from: "2026-08", cat: "insurance" },
  { id: "qb-ads", name: "Advertising & marketing", amt: 0, per: "month", src: "QuickBooks", by: { "2026-06": 490, "2026-07": -7808.54, "2026-08": 430.98, "2026-09": 400.98, "2026-10": 138, "2026-11": 5526.51, "2026-12": 4642.69 } },
  { id: "qb-soft", name: "Software & subscriptions", amt: 0, per: "month", src: "QuickBooks", by: { "2026-10": 759.6, "2026-11": 1605.72, "2026-12": 459.72 } },
  { id: "qb-bank", name: "Bank fees", amt: 0, per: "month", src: "QuickBooks", by: { "2026-01": 7.62, "2026-03": 4.86, "2026-04": 230, "2026-05": 126.14, "2026-06": 256.49, "2026-07": 35.8, "2026-08": 23.83, "2026-09": 195.87, "2026-11": 173, "2026-12": 121.55 } },
  { id: "qb-legal", name: "Legal & accounting", amt: 0, per: "month", src: "QuickBooks", by: { "2026-05": 44, "2026-06": 80.64, "2026-07": 73, "2026-09": 146 } },
  { id: "qb-office", name: "Office, tools, supplies & repairs", amt: 0, per: "month", src: "QuickBooks", by: { "2026-05": 219.96, "2026-06": 165, "2026-07": 1519.88, "2026-08": 816.01, "2026-09": 1416.95, "2026-11": 11386.56, "2026-12": 520.99 } },
  { id: "qb-travel", name: "Travel, meals & vehicle", amt: 0, per: "month", src: "QuickBooks", by: { "2026-06": 778.92, "2026-08": 6209.66, "2026-09": 3951.21, "2026-10": 4210.76, "2026-11": 5200.45, "2026-12": 831.14 } }
], venmo: { pct: 0, fixed: 0 } };
/*BUYS_SEED*/
async function pl22(req, env, url, w, b) {
  if (!(w.role === "admin" || w.owner)) return json({ error: "role", message: "Profit & loss is for Admins. Ask an Admin to sign in." }, 403);
  if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
  const p = url.pathname;
  if (p === "/api/x/pl/step") return json(await salStep(env, 8));
  if (p === "/api/x/pl/buys") {
    if (req.method !== "POST") return json((await kvGet(env, "pl:buys", null)) || PL_BUYS_SEED);
    const num = v => v === "" || v == null || !isFinite(+v) ? null : Math.round(+v * 100) / 100;
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 3000).map((x, i) => ({ id: clip(x.id, 24) || "b" + Date.now().toString(36) + i, v: clip(x.v, 60), d: /^\d{4}-\d{2}-\d{2}$/.test(x.d || "") ? x.d : "", n: clip(x.n, 60), a: num(x.a), c: clip(x.c || "USD", 4).toUpperCase(), u: num(x.u),
      s: ["paid", "open", "proforma", "refunded"].includes(x.s) ? x.s : "open", k: ["stock", "parts", "packaging", "other"].includes(x.k) ? x.k : "stock", it: clip(x.it, 120), no: clip(x.no, 200), g: clip(x.g, 24) })).filter(x => x.v && x.d);
    const o = { src: clip(b.src, 40) || "Station", items, t: Date.now(), who: w.name }; await kvPut(env, "pl:buys", o); return json({ ok: true, buys: o });
  }
  if (p === "/api/x/pl/opex") {
    if (req.method !== "POST") return json((await kvGet(env, "pl:opex", null)) || PL_OPEX_SEED);
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 200).map(x => ({ id: clip(x.id, 20) || "e" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name: clip(x.name, 80), amt: Math.round((+x.amt || 0) * 100) / 100,
      per: ["month", "year", "once"].includes(x.per) ? x.per : "month", date: /^\d{4}-\d{2}-\d{2}$/.test(x.date || "") ? x.date : "", from: /^\d{4}-\d{2}$/.test(x.from || "") ? x.from : "", to: /^\d{4}-\d{2}$/.test(x.to || "") ? x.to : "", cat: clip(x.cat, 30), below: x.below ? 1 : 0, src: clip(x.src, 20),
      by: x.by && typeof x.by === "object" ? Object.fromEntries(Object.entries(x.by).filter(([k, v]) => /^\d{4}-\d{2}$/.test(k) && isFinite(+v)).slice(0, 60).map(([k, v]) => [k, Math.round(+v * 100) / 100])) : undefined }))
      .filter(x => x.name && (x.amt || (x.by && Object.keys(x.by).length)));
    const venmo = { pct: Math.max(0, Math.min(20, +(b.venmo && b.venmo.pct) || 0)), fixed: Math.max(0, Math.min(5, +(b.venmo && b.venmo.fixed) || 0)) };
    const o = { items, venmo, t: Date.now(), who: w.name }; await kvPut(env, "pl:opex", o); return json({ ok: true, opex: o });
  }
  if (p === "/api/x/pl") {
    const ymd = s => /^\d{4}-\d{2}-\d{2}$/.test(s || "") ? s : "";
    const from = ymd(url.searchParams.get("from")) || dayKey(new Date(Date.now() - 29 * 86400000)), to = ymd(url.searchParams.get("to")) || dayKey();
    return json(await plData(env, from, to));
  }
  return json({ error: "not_found" }, 404);
}
// ===== Phase 22 end =====
