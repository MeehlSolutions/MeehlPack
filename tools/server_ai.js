// ===== Claude access: AI keys =====
// Patrick (Dec 21): Claude and his other agents need to see everything in the station. Each one gets its own key
// (Staff & roles > Claude & tools), sent as "Authorization: Bearer mk_...". GET /api/x/ai lists what a key can use.
// A key reads only the lookups listed in AI_READ: some GET routes change data (/api/backorder?dry=0), so "it's a GET" is
// not enough. It changes things only through the named actions in AI_ACT (server_ai_do.js); the ones that spend money,
// reach customers or change settings wait for an Admin's OK. Staff, PINs and keys are on neither list.
const AI_READ = {
  "/api/x/ai": "This list, and the actions",
  "/api/x/ai/req": "Requests waiting for an OK, and recent changes. id = one request",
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
  "/api/x/fw/state": "Emails to Trickler owners: firmware updates, and documentation updates (kind doc). Drafts, sent, opt-outs, sending progress",
  "/api/x/fw/owners": "Trickler owners: received, on the way, to check, no email",
  "/api/x/fw/people": "Who got a firmware or documentation update. id = update",
  "/api/x/team": "Schedule and time off",
  "/api/x/pq/list": "Print queue",
};
// Keys, connector sign-ins, waiting requests and Claude's changes live in one Durable Object (the PrintQueue class, instance
// "claude"): KV can be a minute behind, and an approval must never run twice. Only storage is awaited inside an operation,
// so operations can't interleave. Keys and tokens are kept as hashes only.
//   k:<id> who may call (kind "key" or "conn")   h:<hash> key, code or token -> k id   r:<id> requests   c:<id> changes
//   i:<k>:<key> repeat protection   u:<k>:<hour> items changed this hour   off = everything turned off
const AI_DAY = 86400000, AI_WAIT = 3 * AI_DAY;
async function aiDO(st, req) {
  const b = await req.json().catch(() => ({})), now = Date.now();
  const vals = async p => [...(await st.list({ prefix: p })).values()];
  const J = o => new Response(JSON.stringify(o == null ? null : o), { headers: { "content-type": "application/json" } });
  if (!(await st.getAlarm())) await st.setAlarm(now + AI_DAY);
  if (b.op === "who") {
    const h = await st.get("h:" + b.h); if (!h || (h.exp && h.exp < now) || !(h.kind === "key" || (h.kind === "at" && b.mcp))) return J(null);
    const k = await st.get("k:" + h.id); if (!k) return J(null);
    if (k.off || (await st.get("off"))) return J({ off: true });
    if (!k.last || now - k.last > 60000) { k.last = now; await st.put("k:" + k.id, k); }
    return J({ id: k.id, name: k.name, mode: k.mode, kind: k.kind, uid: k.uid || "" });
  }
  if (b.op === "keys") return J({ off: !!(await st.get("off")), keys: (await vals("k:")).sort((x, y) => x.t - y.t) });
  if (b.op === "add") { await st.put("k:" + b.rec.id, b.rec); await st.put("h:" + b.h, { id: b.rec.id, kind: "key" }); return J({ ok: true }); }
  if (b.op === "set") {
    if (b.act === "alloff" || b.act === "allon") { await st.put("off", b.act === "alloff"); return J({ ok: true }); }
    const k = await st.get("k:" + b.id); if (!k) return J({ error: "not_found" });
    if (b.act === "remove") { await st.delete("k:" + k.id); for (const [x, h] of await st.list({ prefix: "h:" })) if (h.id === k.id) await st.delete(x); return J({ ok: true }); }
    if (b.act === "off") k.off = true; else if (b.act === "on") delete k.off; else if (b.act === "look" || b.act === "act") k.mode = b.act; else return J({ error: "bad_action" });
    await st.put("k:" + k.id, k); return J({ ok: true });
  }
  // connector sign-in: one-time codes, one-hour access tokens, refresh tokens that change on every use
  if (b.op === "code") { await st.put("h:" + b.h, { kind: "code", exp: now + 120000, client: b.client, redir: b.redir, chal: b.chal, rec: b.rec }); return J({ ok: true }); }
  if (b.op === "redeem") {
    const c = await st.get("h:" + b.h); if (!c || c.kind !== "code") return J(null);
    if (c.used) { await st.delete("k:" + c.rec.id); await st.delete("h:" + b.h); return J(null); } // a code used twice: close what it opened
    if (c.exp < now || c.client !== b.client || c.redir !== b.redir || c.chal !== b.chal) { await st.delete("h:" + b.h); return J(null); }
    c.used = true; c.exp = now + 600000; await st.put("h:" + b.h, c);
    await st.put("k:" + c.rec.id, Object.assign({ client: b.client }, c.rec, { t: now }));
    await st.put("h:" + b.at, { id: c.rec.id, kind: "at", exp: now + 3600000 }); await st.put("h:" + b.rt, { id: c.rec.id, kind: "rt", exp: now + 90 * AI_DAY });
    return J({ ok: true });
  }
  if (b.op === "refresh") {
    const r = await st.get("h:" + b.h); if (!r || r.kind !== "rt" || r.exp < now) return J(null);
    const k = await st.get("k:" + r.id); if (!k || k.client !== b.client) return J(null);
    if (r.used && now - r.used > 60000) { await st.delete("k:" + k.id); return J(null); } // an old refresh token came back: someone copied it
    if (!r.used) { r.used = now; await st.put("h:" + b.h, r); } // a lost answer may be asked again for a minute
    await st.put("h:" + b.at, { id: k.id, kind: "at", exp: now + 3600000 }); await st.put("h:" + b.rt, { id: k.id, kind: "rt", exp: now + 90 * AI_DAY });
    return J({ ok: true });
  }
  if (b.op === "idem") { const x = await st.get("i:" + b.k); if (x) return J(x); await st.put("i:" + b.k, { t: now, sig: b.sig }); return J(null); }
  if (b.op === "idemset") { if (b.res) await st.put("i:" + b.k, { t: now, sig: b.sig, res: b.res }); else await st.delete("i:" + b.k); return J({ ok: true }); }
  if (b.op === "use") { const x = "u:" + b.id + ":" + Math.floor(now / 3600000), n = ((await st.get(x)) || { n: 0 }).n + b.n; if (n <= b.max) await st.put(x, { t: now, n }); return J({ over: n > b.max }); }
  const live = r => { if (r && r.st === "wait" && r.exp < now) r.st = "expired"; if (r && r.st === "run" && now - r.at > 300000) r.st = "unsure"; return r; };
  if (b.op === "ask") {
    if ((await vals("r:")).filter(r => live(r).st === "wait" && r.by.id === b.rec.by.id).length >= 50) return J({ error: "too_many" });
    await st.put("r:" + b.rec.id, Object.assign(b.rec, { t: now, exp: now + AI_WAIT, st: "wait" })); return J({ ok: true });
  }
  if (b.op === "reqs") return J((await vals("r:")).map(live).filter(r => (!b.by || r.by.id === b.by) && (!b.id || r.id === b.id)).sort((x, y) => y.t - x.t).slice(0, b.n || 100));
  if (b.op === "claim") { // the only way from "wait" to anything else
    const r = live(await st.get("r:" + b.id)); if (!r || (b.by && r.by.id !== b.by)) return J({ error: "not_found" });
    if (r.st !== "wait") return J({ error: "done", st: r.st });
    r.st = b.to; r.at = now; r.ok = b.who; await st.put("r:" + r.id, r); return J({ req: r });
  }
  if (b.op === "finish") { const r = await st.get("r:" + b.id); if (r) { r.st = b.st; r.res = b.res; r.end = now; await st.put("r:" + r.id, r); } return J({ ok: true }); }
  if (b.op === "chg") { await st.put("c:" + b.rec.id, Object.assign(b.rec, { t: now })); return J({ ok: true }); }
  if (b.op === "chgs") return J((await vals("c:")).filter(c => !b.by || c.by.id === b.by).sort((x, y) => y.t - x.t).slice(0, b.n || 100));
  if (b.op === "undo") {
    const c = await st.get("c:" + b.id); if (!c || (b.by && c.by.id !== b.by)) return J({ error: "not_found" });
    if (!c.undo) return J({ error: "cant" }); if (c.undone) return J({ error: "already" });
    c.undone = { t: now, who: b.who }; await st.put("c:" + c.id, c); return J({ chg: c });
  }
  if (b.op === "unundo") { const c = await st.get("c:" + b.id); if (c) { delete c.undone; await st.put("c:" + c.id, c); } return J({ ok: true }); }
  return J({ error: "bad_op" });
}
async function aiClean(st) {
  const now = Date.now(), ids = new Set(); let left = 0;
  for (const [k] of await st.list({ prefix: "k:" })) { ids.add(k.slice(2)); left++; }
  const old = { "h:": x => (x.exp && x.exp < now) || (x.id && !ids.has(x.id)), "r:": x => now - x.t > 60 * AI_DAY, "c:": x => now - x.t > 120 * AI_DAY, "i:": x => now - x.t > 3 * AI_DAY, "u:": x => now - x.t > 7200000 };
  for (const [p, dead] of Object.entries(old)) for (const [k, x] of await st.list({ prefix: p })) if (dead(x)) await st.delete(k); else left++;
  if (left) await st.setAlarm(now + AI_DAY);
}
async function aiStore(env, body) { return (await env.PRINTQ.get(env.PRINTQ.idFromName("claude")).fetch("https://ai/aistore", { method: "POST", body: JSON.stringify(body) })).json(); }
function aiSecret(pre) { const a = new Uint8Array(32); crypto.getRandomValues(a); return pre + b64u(a); }
async function aiWho(req, env, mcp) {
  const m = (mcp ? /^Bearer (m[kt]_[A-Za-z0-9_-]{43})$/i : /^Bearer (mk_[A-Za-z0-9_-]{43})$/i).exec(req.headers.get("authorization") || ""); if (!m || !env.PRINTQ) return null;
  const k = await aiStore(env, { op: "who", h: await sha256hex(m[1]), mcp: !!mcp }); if (!k) return null; if (k.off) return { off: true };
  if (k.kind === "conn" && k.uid !== "owner") { const st = await staffGet(env); if (!st.people.some(p => p.id === k.uid && !p.off && p.role === "admin")) return null; } // the person who connected it left or isn't an Admin any more
  return { id: "ai:" + k.id, kid: k.id, name: k.name, role: "admin", ai: true, act: k.mode === "act" };
}
const AI_OFF = "Claude's access is turned off in the pack station. An Admin can turn it on again under Staff & roles > Claude & tools.";
const AI_POST = new Set(["/api/x/ai/do", "/api/x/ai/req", "/api/x/ai/undo"]);
function aiGate(req, url) {
  const w = whoOf(req); if (!w || !w.ai) return null;
  if (req.method === "GET" && Object.prototype.hasOwnProperty.call(AI_READ, url.pathname)) return null;
  if (req.method === "POST" && AI_POST.has(url.pathname)) return null;
  return json({ error: "ai_not_here", message: "A key can't do this directly. GET /api/x/ai lists what it can look up and the actions for POST /api/x/ai/do." }, 403);
}
// The release links in pre-order emails work without signing in, so their tokens never go to a key
async function aiRedact(req, url, res) {
  const w = whoOf(req); if (!w || !w.ai || !url.pathname.startsWith("/api/x/po/") || !(res.headers.get("content-type") || "").includes("json")) return res;
  return new Response(JSON.stringify(await res.json(), (k, v) => k === "tok" ? undefined : v), { status: res.status, headers: res.headers });
}
async function aiApi(req, env, w, b) {
  if (!w || w.ai || w.role !== "admin") return json({ error: "role", message: "Only an Admin can manage Claude's access." }, 403);
  if (!env.PRINTQ) return json({ error: "not_configured", message: "Claude access needs the PRINTQ binding." }, 501);
  const out = async key => { const s = await aiStore(env, { op: "keys" }); return json(Object.assign({ ok: true, off: s.off, keys: s.keys.map(k => ({ id: k.id, name: k.name, kind: k.kind, mode: k.mode, off: !!k.off, t: k.t, by: k.by, last: k.last || 0 })) }, key ? { key } : {})); };
  if (req.method === "GET") return out();
  if (req.method !== "POST") return json({ error: "method" }, 405);
  if (b.action === "add") {
    const name = clip(b.name, 40).trim(); if (!name) return json({ error: "bad_name", message: "Add a name, such as Claude." }, 400);
    if ((await aiStore(env, { op: "keys" })).keys.length >= 40) return json({ error: "too_many", message: "Remove a key first (40 at most)." }, 400);
    const key = aiSecret("mk_"); await aiStore(env, { op: "add", h: await sha256hex(key), rec: { id: crypto.randomUUID().slice(0, 8), kind: "key", name, mode: b.mode === "look" ? "look" : "act", t: Date.now(), by: w.name } });
    return out(key);
  }
  const r = await aiStore(env, { op: "set", id: clip(b.id, 20), act: String(b.action || "") });
  if (r.error) return json({ error: r.error, message: r.error === "not_found" ? "That key isn't there any more." : undefined }, r.error === "not_found" ? 404 : 400);
  return out();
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
function pinIp(req) { // IPv6: one home or office is a /64, so its first four groups, written out in full
  const ip = req.headers.get("cf-connecting-ip") || "x"; if (!ip.includes(":")) return ip;
  const [h, t] = ip.toLowerCase().split("%")[0].split("::"), a = h ? h.split(":") : [], z = t ? t.split(":") : [], g = t === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - z.length - (/\./.test(ip) ? 1 : 0))).fill("0"), ...z];
  return g.slice(0, 4).map(x => x.replace(/^0+(?=.)/, "")).join(":");
}
async function pinGuard(req, env, pin, fail, uid) {
  if (!env.PRINTQ) return 0;
  try { const r = await env.PRINTQ.get(env.PRINTQ.idFromName("pinguard")).fetch("https://pin/pinguard", { method: "POST", body: JSON.stringify({ key: uid ? "u:" + uid : pinIp(req), pin: clip(pin, 40), fail: !!fail }) }); return (await r.json()).until || 0; }
  catch (e) { console.log("pinguard", e && e.message); return 0; }
}
function pinLocked(until) { const m = Math.max(1, Math.ceil((until - Date.now()) / 60000)); return json({ error: "locked", message: "Too many wrong PINs. Try again in " + (m > 90 ? Math.ceil(m / 60) + " hours" : m + " minute" + (m === 1 ? "" : "s")) + "." }, 429); }
// Who is calling the API. Returns a refusal, or null to go on (WHO is set when the PIN or key is good).
async function identifyApi(req, env) {
  const pin = req.headers.get("x-pack-pin");
  if (!pin) { let a = null; try { a = await aiWho(req, env); } catch (e) { return json({ error: "try_again", message: "The station couldn't check the key. Try again." }, 503); } if (a && a.off) return json({ error: "ai_off", message: AI_OFF }, 403); if (a) WHO.set(req, a); return null; }
  let w; try { w = await whoForPin(env, pin); } catch (e) { return null; } // storage trouble isn't a wrong PIN
  const uid = await sessOk(env, req);
  if (w && uid === w.id) { WHO.set(req, w); return null; }
  const until = await pinGuard(req, env, pin, !w, uid); if (until) return pinLocked(until);
  if (w) WHO.set(req, w);
  return null;
}
