// ===== Claude access: AI keys =====
// Patrick (Dec 21): Claude and his other agents need to see everything in the station. Each one gets its own key
// (Staff & roles > Claude & tools), sent as "Authorization: Bearer mk_...". Only the key's hash is kept (KV "aikeys").
// A key can only read, and only the lookups listed in AI_READ: some GET routes change data (/api/backorder?dry=0),
// so "it's a GET" is not enough. Staff, PINs and keys are never on the list. GET /api/x/ai lists what a key can read.
const AI_READ = {
  "/api/x/ai": "This list",
  "/api/x/me": "Who this key is",
  "/api/x/inv/all": "Every counted item: on hand, waiting to ship, kits, supplies and boxes, costs, last change",
  "/api/x/inv/log": "Inventory history. k = variant id, SKU or supply id; n = how many (max 5000)",
  "/api/x/inv/push": "Last Squarespace stock update",
  "/api/x/inv/price": "Prices and margins",
  "/api/x/inv/orderin": "Order-in parts",
  "/api/x/inv/shipfix": "Shipped-stock check",
  "/api/x/inv2/cfg": "Item settings, count dates, shipped codes that match no item",
  "/api/x/inv2/po": "Purchase orders",
  "/api/x/inv2/recvfix": "Receiving repair report",
  "/api/x/inv2/supfix": "Supplies and box count repair report",
  "/api/x/inv2/skufix": "Old-SKU repair report",
  "/api/x/inv2/hold": "Stock holds",
  "/api/x/inv2/snap": "Inventory snapshots. id = one snapshot",
  "/api/x/inv2/serial": "Serial numbers",
  "/api/x/lib": "Stock library status",
  "/api/stock": "Counts for some items. ids = variant ids",
  "/api/stock/all": "Counts for all items",
  "/api/pending": "Units waiting to ship",
  "/api/supplies": "Shipping supplies and boxes, with their log",
  "/api/prepack": "Kits on the shelf, with their log",
  "/api/codes": "Barcodes to items",
  "/api/barcodes": "Barcode register",
  "/api/queue": "Orders waiting to ship",
  "/api/lookup": "Find an order. code = order or tracking number",
  "/api/history": "Packing and label history. order = order number",
  "/api/photo": "Pack photos of an order. order = order number",
  "/api/photo/img": "One pack photo. key = from /api/photo",
  "/api/bomark": "Orders marked backordered",
  "/api/notice": "Backorder notices sent",
  "/api/mail": "Emails sent. order = order number",
  "/api/sales": "Station sales. day = YYYY-MM-DD",
  "/api/log/receive": "Receiving log. days (max 60)",
  "/api/stats/today": "Today's totals",
  "/api/batches": "Batches",
  "/api/presets": "Box presets",
  "/api/profiles": "Ship profiles",
  "/api/setting": "Settings. k = rules, customs, lowstock, pickup, protect, reorder, mail or recipes",
  "/api/ss/pull": "Last ShipStation store pull",
  "/api/ship/get": "One order. id = shipment id (se-...)",
  "/api/ship/split": "Split preview. id = shipment id",
  "/api/ship/label": "Label PDF. id = label id",
  "/api/ship/labels/for": "Labels of an order. id = shipment id",
  "/api/ship/labels/today": "Labels bought today",
  "/api/ship/shipped": "Labels bought. days (max 60)",
  "/api/ship/eod": "End of day. day = YYYY-MM-DD",
  "/api/ship/manifest/pdf": "Manifest PDF. id",
  "/api/ship/report": "Labels by day. weeks (max 12)",
  "/api/ship/tracking": "Packages with a problem. days (max 45)",
  "/api/ship/track": "Tracking events. id = label id",
  "/api/ship/velocity": "Units sold by SKU. days (max 120)",
  "/api/ship/analytics": "Shipping analytics. from, to = YYYY-MM-DD",
  "/api/ship/customer": "Customer search. q = name, email, phone or order",
  "/api/ship/customcat": "Customs catalog",
  "/api/ship/customs": "Customs of an order. id = shipment id",
  "/api/ship/pickups": "Carrier pickups",
  "/api/x/pay": "What the customer paid. Same parameters as the order panel (n, sid)",
  "/api/x/pl": "Profit and loss. from, to = YYYY-MM-DD",
  "/api/x/pl/buys": "Purchases used in profit and loss",
  "/api/x/pl/opex": "Overhead used in profit and loss",
  "/api/x/costs": "Product costs",
  "/api/x/custnote": "Customer tags and notes",
  "/api/x/rma": "Returns",
  "/api/x/warranty": "Warranty orders",
  "/api/x/claim": "Carrier claims",
  "/api/x/guardcfg": "Label guardrails",
  "/api/x/guard/eod": "End-of-day label check. day = YYYY-MM-DD",
  "/api/x/audit": "Activity log. days (max 31)",
  "/api/x/po/cfg": "Pre-order settings",
  "/api/x/po/line": "Pre-order line",
  "/api/x/po/batches": "Pre-order invite batches. id = one batch",
  "/api/x/po/preview": "Preview of a pre-order email. n = pre-order number, kind",
  "/api/x/team": "Schedule and time off",
  "/api/x/pq/list": "Print queue",
};
async function aiWho(req, env) {
  const m = /^Bearer (mk_[A-Za-z0-9_-]{40,60})$/.exec(req.headers.get("authorization") || ""); if (!m) return null;
  const h = await sha256hex(m[1]); const st = await kvGet(env, "aikeys", null);
  const k = st && (st.keys || []).find(x => !x.off && ctEq(x.h || "", h)); if (!k) return null;
  // "last used", saved apart from the keys so a lookup never rewrites the key list; at most every 10 minutes
  try { const u = "aiuse:" + k.id, last = +(await kvGet(env, u, 0)) || 0; if (Date.now() - last > 600000) await kvPut(env, u, Date.now()); } catch (e) {}
  return { id: "ai:" + k.id, name: k.name, role: "admin", ai: true };
}
function aiGate(req, url) {
  const w = whoOf(req); if (!w || !w.ai) return null;
  if (req.method === "GET" && Object.prototype.hasOwnProperty.call(AI_READ, url.pathname)) return null;
  return json({ error: "ai_look_only", message: "This key can look things up but can't do this. GET /api/x/ai lists what it can read." }, 403);
}
async function aiApi(req, env, w, b) {
  if (!w || w.ai || w.role !== "admin") return json({ error: "role", message: "Only an Admin can manage Claude's access." }, 403);
  if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
  const st = (await kvGet(env, "aikeys", null)) || { keys: [] }; if (!Array.isArray(st.keys)) st.keys = [];
  const pub = async () => Promise.all(st.keys.map(async k => ({ id: k.id, name: k.name, off: !!k.off, t: k.t, by: k.by, last: +(await kvGet(env, "aiuse:" + k.id, 0)) || 0 })));
  if (req.method === "GET") return json({ keys: await pub() });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  let key;
  if (b.action === "add") {
    const name = clip(b.name, 40).trim(); if (!name) return json({ error: "bad_name", message: "Add a name, such as Claude." }, 400);
    if (st.keys.length >= 20) return json({ error: "too_many", message: "Remove a key first (20 at most)." }, 400);
    const a = new Uint8Array(32); crypto.getRandomValues(a); key = "mk_" + b64u(a);
    st.keys.push({ id: crypto.randomUUID().slice(0, 8), name, h: await sha256hex(key), t: Date.now(), by: w.name });
  } else {
    const k = st.keys.find(x => x.id === b.id); if (!k) return json({ error: "not_found", message: "That key isn't there any more." }, 404);
    if (b.action === "off") k.off = true; else if (b.action === "on") delete k.off;
    else if (b.action === "remove") st.keys = st.keys.filter(x => x !== k); else return json({ error: "bad_action" }, 400);
  }
  await kvPut(env, "aikeys", st);
  return json(Object.assign({ ok: true, keys: await pub() }, key ? { key } : {}));
}
// ----- PIN guessing limit -----
// The API took any number of wrong PINs (only the sign-in page counted them). Now 8 different wrong PINs lock the
// sender: 15 minutes, then 1 hour, then 6 hours (forgotten after 2 quiet days). The sender is the internet address, or
// on a signed-in device the person it was signed in by, so a stranger's guesses never lock the shop's own devices.
// The same old PIN sent again and again counts once, and a signed-in device sending its own person's PIN always works.
// Counted in a Durable Object (KV is too slow to stop many guesses at once): the PrintQueue class, instance "pinguard".
const PIN_TRIES = 8, PIN_LOCKS = [900000, 3600000, 21600000];
async function pinGuardDO(st, req) {
  const b = await req.json().catch(() => ({})), now = Date.now(), k = "p:" + b.key;
  const h = b.fail ? (await sha256hex("pinguard:" + b.key + ":" + b.pin)).slice(0, 16) : ""; // hashed first: only storage is awaited below, so guesses sent together can't slip past the count
  let r = await st.get(k); if (r && now - r.t > 2 * 86400000) r = null;
  if (b.fail && !(r && r.until > now)) {
    r = r || { h: [], n: 0, until: 0, t: now, w: now };
    if (now - r.w > 900000) { r.h = []; r.w = now; }
    if (!r.h.includes(h)) {
      r.h.push(h); r.t = now;
      if (r.h.length >= PIN_TRIES) { r.until = now + PIN_LOCKS[Math.min(r.n, PIN_LOCKS.length - 1)]; r.n++; r.h = []; r.w = now; }
      await st.put(k, r);
      if (!(await st.getAlarm())) await st.setAlarm(now + 2 * 86400000);
    }
  }
  return new Response(JSON.stringify({ until: r && r.until > now ? r.until : 0 }), { headers: { "content-type": "application/json" } });
}
async function pinGuardClean(st) {
  const now = Date.now(); let left = 0;
  for (const [k, r] of await st.list({ prefix: "p:" })) if (now - r.t > 2 * 86400000) await st.delete(k); else left++;
  if (left) await st.setAlarm(now + 86400000);
}
function pinIp(req) { const ip = req.headers.get("cf-connecting-ip") || "x"; return ip.includes(":") ? ip.split(":").slice(0, 4).join(":") : ip; } // IPv6: one home or office is a /64
async function pinGuard(req, env, pin, fail, uid) {
  if (!env.PRINTQ) return 0;
  try { const r = await env.PRINTQ.get(env.PRINTQ.idFromName("pinguard")).fetch("https://pin/pinguard", { method: "POST", body: JSON.stringify({ key: uid ? "u:" + uid : pinIp(req), pin: clip(pin, 40), fail: !!fail }) }); return (await r.json()).until || 0; }
  catch (e) { console.log("pinguard", e && e.message); return 0; }
}
function pinLocked(until) { const m = Math.max(1, Math.ceil((until - Date.now()) / 60000)); return json({ error: "locked", message: "Too many wrong PINs. Try again in " + (m > 90 ? Math.ceil(m / 60) + " hours" : m + " minute" + (m === 1 ? "" : "s")) + "." }, 429); }
// Who is calling the API. Returns a refusal, or null to go on (WHO is set when the PIN or key is good).
async function identifyApi(req, env) {
  const pin = req.headers.get("x-pack-pin");
  if (!pin) { const a = await aiWho(req, env); if (a) WHO.set(req, a); return null; }
  let w; try { w = await whoForPin(env, pin); } catch (e) { return null; } // storage trouble isn't a wrong PIN
  const uid = await sessOk(env, req);
  if (w && uid === w.id) { WHO.set(req, w); return null; }
  const until = await pinGuard(req, env, pin, !w, uid); if (until) return pinLocked(until);
  if (w) WHO.set(req, w);
  return null;
}
// ===== Claude access end =====
