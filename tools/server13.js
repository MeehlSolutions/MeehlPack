// ===== Phase 13 (Dec 2026): staff PINs + roles, audit log, label guardrails, customer tags, returns (RMA), warranty, claims, product costs, international quotes =====
const WHO = new WeakMap();      // request -> { id, name, role, owner? }
const AUDX = new WeakMap();     // request -> extra audit info (approver, guard notes)
let STAFF_CACHE = null, STAFF_AT = 0;
const ROLE_N = { packer: 1, lead: 2, admin: 3 };
const ROLE_TXT = { packer: "Packer", lead: "Lead", admin: "Admin" };
async function sha256hex(s) { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, "0")).join(""); }
function ctEq(a, b) { a = String(a); b = String(b); if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }
async function staffGet(env, fresh) {
  if (!fresh && STAFF_CACHE && Date.now() - STAFF_AT < 15000) return STAFF_CACHE;
  STAFF_CACHE = (await kvGet(env, "staff", null)) || { salt: "", people: [] }; if (!Array.isArray(STAFF_CACHE.people)) STAFF_CACHE.people = [];
  STAFF_AT = Date.now(); return STAFF_CACHE;
}
async function whoForPin(env, pin) {
  pin = String(pin || ""); if (!pin) return null;
  const want = String(env.PACK_PIN || "");
  if (want && ctEq(pin, want)) return { id: "owner", name: "Owner", role: "admin", owner: true };
  const st = await staffGet(env); if (!st.people.length || !st.salt) return null;
  const h = await sha256hex(st.salt + ":" + pin);
  const p = st.people.find(x => !x.off && ctEq(x.h || "", h));
  return p ? { id: p.id, name: p.name, role: ROLE_N[p.role] ? p.role : "packer", secs: Array.isArray(p.secs) ? p.secs : null } : null;
}
async function identify(req, env) { try { const w = await whoForPin(env, req.headers.get("x-pack-pin")); if (w) WHO.set(req, w); return w; } catch (e) { return null; } }
const whoOf = req => WHO.get(req) || null;
const roleAtLeast = (w, r) => !!w && (ROLE_N[w.role] || 0) >= ROLE_N[r];
const GATE_ADMIN = new Set(["/api/x/staff", "/api/x/guardcfg", "/api/x/costs", "/api/setting", "/api/presets", "/api/profiles", "/api/ship/customcat"]);
const GATE_LEAD = new Set(["/api/ship/void", "/api/ship/reship", "/api/ship/return/buy", "/api/ship/manual", "/api/ship/pickup", "/api/ship/pickup/cancel", "/api/x/warranty", "/api/x/claim", "/api/x/audit"]);
function roleGate(req, url) {
  const w = whoOf(req); if (!w || w.role === "admin") return null;
  const p = url.pathname, post = req.method === "POST";
  if (p === "/api/x/staff" || (post && GATE_ADMIN.has(p))) return json({ error: "role", message: "Only an Admin can change this. Ask an Admin to sign in (tap your name at the top)." }, 403);
  if ((post || p === "/api/x/audit") && GATE_LEAD.has(p) && !roleAtLeast(w, "lead")) return json({ error: "role", message: "This needs a Lead or Admin. Ask one to sign in (tap your name at the top)." }, 403);
  return null;
}
// ----- audit log: who did what (KV audit:<day>, 120 days) -----
const AUDIT_PATHS = {
  "/api/ship/buy": "Bought label", "/api/ship/void": "Voided label", "/api/ship/reship": "Created reship", "/api/ship/return/buy": "Bought return label", "/api/ship/manual": "Created manual order",
  "/api/ship/pickup": "Scheduled pickup", "/api/ship/pickup/cancel": "Cancelled pickup", "/api/mail": "Sent email", "/api/stock/adjust": "Changed stock", "/api/setting": "Changed settings",
  "/api/presets": "Changed box presets", "/api/profiles": "Changed ship profiles", "/api/ship/customcat": "Changed customs catalog", "/api/ship/customs": "Saved customs", "/api/sales": "Sale",
  "/api/x/staff": "Changed staff", "/api/x/guardcfg": "Changed guardrails", "/api/x/costs": "Changed product costs", "/api/x/rma": "Returns", "/api/x/warranty": "Warranty order",
  "/api/x/claim": "Carrier claim", "/api/x/custnote": "Customer note", "/api/x/intlnote": "International invoice note", "/api/bomark": "Backorder mark",
};
async function auditAfter(env, req, url, bodyTxt, res) {
  try {
    if (!env.PACK_KV || req.method !== "POST" || !AUDIT_PATHS[url.pathname]) return;
    const w = whoOf(req); if (!w) return;
    let b = {}; try { b = JSON.parse(bodyTxt || "{}"); } catch (e) {}
    let r = {}; try { if ((res.headers.get("content-type") || "").includes("json")) r = await res.clone().json(); } catch (e) {}
    const ok = res.status < 300;
    const ref = clip(b.order || r.number || b.shipment_id || b.label_id || b.id || b.to || url.searchParams.get("k") || b.action || "", 60);
    const e = { t: Date.now(), who: w.name, role: w.role, what: AUDIT_PATHS[url.pathname], ref, ok };
    if (r.cost != null) e.amt = r.cost; if (b.expected_amount != null) e.amt = +b.expected_amount;
    if (b.action) e.act = clip(b.action, 30);
    if (!ok) e.err = clip(r.error || r.message || res.status, 80);
    const x = AUDX.get(req); if (x) Object.assign(e, x);
    const k = "audit:" + dayKey(); const cur = await kvGet(env, k, []); cur.push(e); await kvPut(env, k, cur.slice(-3000), 120);
  } catch (e) { console.log("audit", e && e.message); }
}
async function mainFetch(req, env, ctx) {
  const url = new URL(req.url);
  if (!url.pathname.startsWith("/api/") || req.method === "OPTIONS") return APP.route(req, env);
  await identify(req, env);
  const deny = roleGate(req, url); if (deny) return withCors(deny, corsHeaders(req, env));
  let bodyTxt = "";
  if (req.method === "POST" && AUDIT_PATHS[url.pathname]) { try { bodyTxt = await req.clone().text(); } catch (e) {} }
  const res = url.pathname.startsWith("/api/x/") ? withCors(await x13(req, env, url), corsHeaders(req, env)) : await APP.route(req, env);
  if (bodyTxt || (req.method === "POST" && AUDIT_PATHS[url.pathname])) { const p = auditAfter(env, req, url, bodyTxt, res); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; }
  return res;
}
// ----- label guardrails (checked on every buy) -----
async function guardCfg(env) { return Object.assign({ over: 15, pct: 10, bigBuy: 100, block: [], idle: 15 }, (await kvGet(env, "set:guard", null)) || {}); }
async function guardBuy(env, req, s, rate, amt, b) {
  const g = await guardCfg(env); const w = whoOf(req);
  const svc = (String(rate.service_code || "") + " " + String(rate.service_type || "")).toLowerCase();
  for (const x of g.block || []) { const t = String(x || "").trim().toLowerCase(); if (t && svc.includes(t)) return json({ error: "guard_blocked", message: "\u201C" + (rate.service_type || rate.service_code) + "\u201D is on the blocked services list (Orders settings > Label guardrails). Pick another rate." }, 409); }
  const paid = money(s.shipping_paid); const cc = s.ship_to && s.ship_to.country_code; const intl = cc && cc !== "US";
  const num = String(s.shipment_number || ""); const free = /^[RW]/.test(num);
  const prod = (s.items || []).reduce((a, it) => a + (it.unit_price < 0 ? 0 : amt0(it.unit_price) * (it.quantity || 1)), 0);
  const notes = [];
  if (!intl && !free && g.over > 0 && amt - paid > g.over && amt > prod * (g.pct || 0) / 100) notes.push("This label is $" + amt.toFixed(2) + " and the customer paid $" + paid.toFixed(2) + " for shipping ($" + (amt - paid).toFixed(2) + " more).");
  if (notes.length && !b.guard_ok) return json({ error: "guard_confirm", message: notes.join(" "), notes }, 409);
  if (notes.length) AUDX.set(req, Object.assign(AUDX.get(req) || {}, { guard: clip(notes.join(" "), 160) }));
  if (g.bigBuy > 0 && amt > g.bigBuy && w && !roleAtLeast(w, "lead")) {
    const ap = await whoForPin(env, b.approve_pin);
    if (!roleAtLeast(ap, "lead")) return json({ error: "guard_approve", message: "Labels over $" + g.bigBuy + " need a Lead or Admin to approve. This one is $" + amt.toFixed(2) + ".", bad_pin: !!b.approve_pin }, 409);
    AUDX.set(req, Object.assign(AUDX.get(req) || {}, { approved: ap.name }));
  }
  return null;
}
const amt0 = v => typeof v === "number" ? v : typeof v === "string" ? (+v || 0) : money(v);
// ----- end-of-day label check: packed or voided orders with no live label -----
async function guardEod(env, day) {
  const days = [day]; for (let i = 1; i <= 3; i++) days.push(dayKey(new Date(Date.parse(day + "T20:00:00Z") - i * 86400000)));
  const labs = []; for (const d of days) labs.push(...(await kvGet(env, "labels:" + d, [])).map(x => Object.assign({ d }, x)));
  const liveBy = new Map(); for (const x of labs) if (!x.voided && !x.ret && x.order) liveBy.set(String(x.order), x);
  const issues = [];
  for (const x of labs.filter(x => x.d === day && x.voided && !x.ret && x.order)) if (!liveBy.has(String(x.order))) issues.push({ kind: "voided", order: x.order, sid: x.sid || "", name: x.name || "", text: "Label voided, no new label yet" });
  const packed = await kvGet(env, "pack:" + day, []);
  for (const x of packed) if (x.order && !liveBy.has(String(x.order)) && !issues.some(i => i.order === x.order)) issues.push({ kind: "packed", order: x.order, name: "", text: "Packed (scanned) but no label" + (x.who ? " · " + x.who : "") });
  const audit = (await kvGet(env, "audit:" + day, [])).filter(e => e.ok !== false && (e.guard || e.approved)).map(e => ({ t: e.t, who: e.who, ref: e.ref, amt: e.amt, guard: e.guard || "", approved: e.approved || "" }));
  return { day, issues, flagged: audit, labels: labs.filter(x => x.d === day && !x.voided).length };
}
// ----- free orders (warranty replacements) in the manual store -----
async function makeFreeOrder(env, o, items, prefix, notes) {
  const now = new Date(); const stamp = dayKey(now).slice(5).replace("-", "") + new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hour12: false }).format(now).replace(/:/g, "");
  const orig = clip(o.shipment_number || "", 20); const number = prefix + orig + "-" + stamp.slice(0, 4);
  const t = o.ship_to; const keep = ["name", "company_name", "phone", "email", "address_line1", "address_line2", "address_line3", "city_locality", "state_province", "postal_code", "country_code", "address_residential_indicator"];
  const ship_to = {}; for (const k of keep) if (t[k] != null && t[k] !== "") ship_to[k] = t[k]; if (!ship_to.phone) ship_to.phone = "0000000000";
  const sh = { create_sales_order: true, store_id: env.MANUAL_STORE_ID || "se-3992296", warehouse_id: env.WAREHOUSE_ID || "se-2637213", external_shipment_id: (prefix === "W" ? "WARRANTY-" : "FREE-") + (orig || "X") + "-" + stamp, shipment_number: number, ship_to, items, internal_notes: clip(notes, 500), packages: [{ package_code: "package", weight: { value: 1, unit: "pound" } }] };
  if (o.customs) sh.customs = o.customs;
  const r = await ssSend(env, "POST", "/shipments", { shipments: [sh] });
  const made = (r.shipments || []).map(x => ({ shipment_id: x.shipment_id, number: x.shipment_number || number, errors: (x.errors || []).map(e => e.message) }));
  const bad = made.filter(x => !x.shipment_id || x.errors.length);
  if (!made.length || bad.length === made.length) throw Object.assign(new Error((bad[0] && bad[0].errors.join("; ")) || (r.errors || []).map(e => e.message).join("; ") || "ShipStation didn't create the order."), { status: 502 });
  return { number, shipment_id: made[0].shipment_id };
}
const custKey = st => { st = st || {}; const e = String(st.email || "").trim().toLowerCase(); if (e) return e; const n = String(st.name || "").trim().toLowerCase().replace(/\s+/g, " "); return n ? n + "|" + String(st.zip || st.postal_code || "").slice(0, 5) : ""; };
const ID_RX = /^[A-Za-z0-9-]{1,40}$/;
async function listStore(env, key, mutate, cap) { const cur = (await kvGet(env, key, null)) || { next: 1001, list: [] }; if (!Array.isArray(cur.list)) cur.list = []; const out = await mutate(cur); cur.list = cur.list.slice(0, cap || 1000); await kvPut(env, key, cur); return out; }
function pushLog(rec, who, what) { (rec.log = rec.log || []).push({ t: Date.now(), who: clip(who, 40), what: clip(what, 300) }); rec.u = Date.now(); }
const cleanItems = a => (Array.isArray(a) ? a : []).slice(0, 30).map(i => ({ sku: clip(i && i.sku, 60), name: clip(i && i.name, 120), qty: Math.max(1, Math.min(999, parseInt(i && i.qty, 10) || 1)) })).filter(i => i.sku || i.name);
async function x13(req, env, url) {
  const p = url.pathname; const w = whoOf(req);
  if (!w) return json({ error: "bad_pin" }, 401);
  const post = req.method === "POST"; const b = post ? await req.json().catch(() => ({})) : {};
  const who = w.name;
  try {
    if (p === "/api/x/me") { const st = await staffGet(env); const g = await guardCfg(env); return json({ name: w.name, role: w.role, owner: !!w.owner, secs: w.secs || null, staff: st.people.filter(x => !x.off).length, bigBuy: g.bigBuy, idle: g.idle }); }
    if (p === "/api/x/staff") {
      const st = await staffGet(env, true);
      const pub = () => st.people.map(x => ({ id: x.id, name: x.name, role: x.role, off: !!x.off, t: x.t, secs: Array.isArray(x.secs) ? x.secs : null }));
      const SECS = ["ship", "inv", "cust", "rep"]; const secsOf = v => v === null ? null : Array.isArray(v) ? SECS.filter(s => v.includes(s)) : undefined;
      if (!post) return json({ people: pub() });
      if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
      if (!st.salt) st.salt = crypto.randomUUID();
      const name = clip(b.name, 40).trim(), role = ROLE_N[b.role] ? b.role : "packer", pin = String(b.pin || "").trim();
      const pinBad = async (selfId) => {
        if (!/^\d{4,8}$/.test(pin)) return "The PIN must be 4 to 8 digits.";
        if (env.PACK_PIN && ctEq(pin, String(env.PACK_PIN))) return "That PIN is the main station PIN. Pick another.";
        const h = await sha256hex(st.salt + ":" + pin); if (st.people.some(x => x.id !== selfId && ctEq(x.h || "", h))) return "Someone else already has that PIN."; return "";
      };
      if (b.action === "add") {
        if (!name) return json({ error: "bad_name", message: "Add a name." }, 400);
        const e = await pinBad(null); if (e) return json({ error: "bad_pin_choice", message: e }, 400);
        const id = "u" + Date.now().toString(36); st.people.push({ id, name, role, h: await sha256hex(st.salt + ":" + pin), t: Date.now() });
      } else if (b.action === "update") {
        const x = st.people.find(x => x.id === b.id); if (!x) return json({ error: "not_found" }, 404);
        if (name) x.name = name; if (ROLE_N[b.role]) x.role = b.role; if (b.off != null) x.off = !!b.off; { const s = secsOf(b.secs); if (s === null) delete x.secs; else if (s) x.secs = s; }
        if (pin) { const e = await pinBad(x.id); if (e) return json({ error: "bad_pin_choice", message: e }, 400); x.h = await sha256hex(st.salt + ":" + pin); }
      } else if (b.action === "remove") { st.people = st.people.filter(x => x.id !== b.id); }
      else return json({ error: "bad_action" }, 400);
      await kvPut(env, "staff", st); STAFF_CACHE = st; STAFF_AT = Date.now();
      return json({ ok: true, people: pub() });
    }
    if (p === "/api/x/audit") {
      const n = Math.max(1, Math.min(31, parseInt(url.searchParams.get("days") || "7", 10) || 7)); const out = [];
      for (let i = 0; i < n; i++) { const d = dayKey(new Date(Date.now() - i * 86400000)); out.push(...(await kvGet(env, "audit:" + d, [])).map(e => Object.assign({ d }, e))); }
      out.sort((a, c) => c.t - a.t); return json({ entries: out.slice(0, 3000) });
    }
    if (p === "/api/x/guardcfg") {
      if (!post) return json(await guardCfg(env));
      const old = await guardCfg(env);
      const g = { idle: b.idle != null ? Math.max(0, Math.min(480, parseInt(b.idle, 10) || 0)) : old.idle, over: b.over != null ? Math.max(0, Math.min(500, +b.over || 0)) : old.over, pct: b.pct != null ? Math.max(0, Math.min(100, +b.pct || 0)) : old.pct, bigBuy: b.bigBuy != null ? Math.max(0, Math.min(5000, +b.bigBuy || 0)) : old.bigBuy, block: Array.isArray(b.block) ? b.block.map(x => clip(x, 40).trim()).filter(Boolean).slice(0, 20) : old.block };
      await kvPut(env, "set:guard", g); return json({ ok: true, cfg: g });
    }
    if (p === "/api/x/guard/eod") { const d = url.searchParams.get("day") || dayKey(); if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return json({ error: "bad_day" }, 400); return json(await guardEod(env, d)); }
    if (p === "/api/x/custnote") {
      const all = await kvGet(env, "custnotes", {});
      if (!post) return json({ notes: all });
      const key = clip(String(b.key || "").toLowerCase(), 160); if (!key) return json({ error: "bad_key" }, 400);
      const tags = (Array.isArray(b.tags) ? b.tags : []).map(x => clip(x, 24).trim()).filter(Boolean).slice(0, 8), note = clip(b.note, 1000).trim();
      if (!tags.length && !note) delete all[key]; else all[key] = { tags, note, name: clip(b.name, 60), t: Date.now(), who };
      await kvPut(env, "custnotes", all); return json({ ok: true, notes: all });
    }
    if (p === "/api/x/costs") {
      const c = (await kvGet(env, "costs", null)) || { items: {}, fee: { pct: 2.9, fixed: 0.3 } };
      if (!post) return json(c);
      const items = {}; for (const [k, v] of Object.entries(b.items || {}).slice(0, 3000)) { const n = Math.round(+v * 100) / 100; if (k && n >= 0 && n < 100000) items[clip(k, 60).toUpperCase()] = n; }
      const out = { items, fee: { pct: Math.max(0, Math.min(20, +((b.fee || {}).pct) || 0)), fixed: Math.max(0, Math.min(5, +((b.fee || {}).fixed) || 0)) }, t: Date.now(), who };
      await kvPut(env, "costs", out); return json({ ok: true, costs: out });
    }
    if (p === "/api/x/rma") {
      if (!post) { const cur = (await kvGet(env, "rma", null)) || { next: 1001, list: [] }; return json({ list: cur.list || [] }); }
      const outR = await listStore(env, "rma", async cur => {
        if (b.action === "create") {
          const items = cleanItems(b.items); if (!items.length) return { error: "no_items", message: "Pick at least one item." };
          const rec = { id: "RMA-" + cur.next++, t: Date.now(), order: clip(b.order, 20), sid: /^se-\d+$/.test(b.sid || "") ? b.sid : "", name: clip(b.name, 60), email: clip(b.email, 120), items, reason: clip(b.reason, 60), note: clip(b.note, 600), status: "open" };
          pushLog(rec, who, "Created: " + rec.reason + (rec.note ? " (" + rec.note + ")" : "")); cur.list.unshift(rec); return { ok: true, rma: rec };
        }
        const rec = cur.list.find(x => x.id === b.id); if (!rec) return { error: "not_found", message: "RMA not found." };
        if (b.action === "label") { rec.ret = { label_id: clip(b.label_id, 30), tracking: clip(b.tracking, 60), cost: +b.cost || 0, carrier: clip(b.carrier, 30) }; if (rec.status === "open") rec.status = "label"; pushLog(rec, who, "Return label " + (rec.ret.tracking || "") + " $" + rec.ret.cost.toFixed(2)); }
        else if (b.action === "emailed") { rec.emailed = Date.now(); pushLog(rec, who, "Emailed the customer" + (b.how ? " (" + clip(b.how, 20) + ")" : "")); }
        else if (b.action === "receive") {
          const out = (Array.isArray(b.outcomes) ? b.outcomes : []).slice(0, 30).map(o => ({ sku: clip(o.sku, 60), qty: Math.max(0, parseInt(o.qty, 10) || 0), act: ["restock", "repair", "scrap"].includes(o.act) ? o.act : "restock", stock: !!o.stock })).filter(o => o.qty > 0);
          rec.received = { t: Date.now(), who, outcomes: out, note: clip(b.note, 400) }; rec.status = "received"; pushLog(rec, who, "Received: " + out.map(o => o.qty + "\u00D7 " + o.sku + " " + o.act).join(", "));
        }
        else if (b.action === "close") { rec.status = "closed"; rec.refund = clip(b.refund, 200); pushLog(rec, who, "Closed" + (rec.refund ? ": " + rec.refund : "")); }
        else if (b.action === "reopen") { rec.status = rec.received ? "received" : rec.ret ? "label" : "open"; pushLog(rec, who, "Reopened"); }
        else if (b.action === "note") { pushLog(rec, who, clip(b.note, 300)); }
        else return { error: "bad_action" };
        return { ok: true, rma: rec };
      }, 1000); return json(outR, outR.error ? 400 : 200);
    }
    if (p === "/api/x/warranty") {
      if (!post) { const cur = (await kvGet(env, "warranty", null)) || { list: [] }; return json({ list: cur.list || [] }); }
      if (!/^se-\d+$/.test(b.shipment_id || "")) return json({ error: "bad_id", message: "Pick the customer's original order." }, 400);
      const parts = cleanItems(b.parts); if (!parts.length) return json({ error: "no_items", message: "Add at least one replacement part." }, 400);
      const reason = clip(b.reason, 60) || "Other";
      const o = await ssSend(env, "GET", "/shipments/" + b.shipment_id); if (!o || !o.ship_to) return json({ error: "not_found", message: "Couldn't load the original order." }, 404);
      const costs = ((await kvGet(env, "costs", null)) || { items: {} }).items || {};
      const made = await makeFreeOrder(env, o, parts.map(i => ({ name: i.name || i.sku, sku: i.sku, quantity: i.qty, unit_price: 0 })), "W", "Warranty replacement for #" + (o.shipment_number || "") + ": " + reason + (b.note ? " (" + clip(b.note, 160) + ")" : "") + " by " + who);
      const rec = { id: "W" + Date.now().toString(36).toUpperCase(), t: Date.now(), order: clip(o.shipment_number, 20), name: clip(o.ship_to.name, 60), email: clip(o.ship_to.email, 120), product: clip(b.product, 60).toUpperCase(), serial: clip(b.serial, 40), reason, note: clip(b.note, 400), parts, cost: Math.round(parts.reduce((a, i) => a + (costs[String(i.sku).toUpperCase()] || 0) * i.qty, 0) * 100) / 100, newOrder: made.number, newSid: made.shipment_id, who };
      await listStore(env, "warranty", cur => { cur.list.unshift(rec); }, 2000);
      return json({ ok: true, rec });
    }
    if (p === "/api/x/claim") {
      if (!post) { const cur = (await kvGet(env, "claims", null)) || { list: [] }; return json({ list: cur.list || [] }); }
      const outC = await listStore(env, "claims", async cur => {
        if (b.action === "create") {
          const rec = { id: "CL-" + cur.next++, t: Date.now(), order: clip(b.order, 20), sid: /^se-\d+$/.test(b.sid || "") ? b.sid : "", label_id: clip(b.label_id, 30), tracking: clip(b.tracking, 60), carrier: clip(b.carrier, 30), service: clip(b.service, 60), shipped: clip(b.shipped, 20),
            name: clip(b.name, 60), email: clip(b.email, 120), kind: b.kind === "damaged" ? "damaged" : "lost", value: Math.round((+b.value || 0) * 100) / 100, postage: Math.round((+b.postage || 0) * 100) / 100, insured: clip(b.insured, 40), desc: clip(b.desc, 800), status: "open", reship: clip(b.reship, 30) };
          pushLog(rec, who, "Opened (" + rec.kind + ")" + (rec.reship ? ", reshipped as " + rec.reship : "")); cur.list.unshift(rec); return { ok: true, claim: rec };
        }
        const rec = cur.list.find(x => x.id === b.id); if (!rec) return { error: "not_found", message: "Claim not found." };
        if (b.action === "filed") { rec.status = "filed"; rec.claimNo = clip(b.claimNo, 60); rec.filed = Date.now(); pushLog(rec, who, "Filed with the carrier" + (rec.claimNo ? " #" + rec.claimNo : "")); }
        else if (b.action === "paid") { rec.status = "paid"; rec.paid = Math.round((+b.amount || 0) * 100) / 100; pushLog(rec, who, "Paid $" + rec.paid.toFixed(2)); }
        else if (b.action === "denied") { rec.status = "denied"; pushLog(rec, who, "Denied" + (b.note ? ": " + clip(b.note, 200) : "")); }
        else if (b.action === "reship") { rec.reship = clip(b.reship, 30); pushLog(rec, who, "Reshipped as " + rec.reship); }
        else if (b.action === "note") { pushLog(rec, who, clip(b.note, 300)); }
        else if (b.action === "reopen") { rec.status = rec.filed ? "filed" : "open"; pushLog(rec, who, "Reopened"); }
        else return { error: "bad_action" };
        return { ok: true, claim: rec };
      }, 1000); return json(outC, outC.error ? 400 : 200);
    }
    if (p === "/api/x/quote" && post) {
      // International quote: rate each box on its own (ShipStation keeps one package per shipment), customs from the saved form or the catalog
      if (!/^se-\d+$/.test(b.shipment_id || "")) return json({ error: "bad_id" }, 400);
      const pks = (Array.isArray(b.packages) ? b.packages : []).slice(0, 10);
      if (!pks.length || pks.some(x => !(+x.oz > 0 && +x.oz < 2400 && +x.l > 0 && +x.w > 0 && +x.h > 0))) return json({ error: "bad_packages", message: "Every box needs a size and a weight." }, 400);
      const s = await ssSend(env, "GET", "/shipments/" + b.shipment_id);
      if (s.shipment_status !== "pending") return json({ error: "not_pending", message: "This order already has a label." }, 409);
      const upd0 = Object.assign({}, s); for (const k of ["total_weight", "created_at", "modified_at", "_links"]) delete upd0[k];
      if (!(s.customs && (s.customs.customs_items || []).length)) {
        const inv = await kvGet(env, "cinv:" + b.shipment_id, null);
        const cat = await custCat(env); const lines = inv ? inv.items : custBuild(cat, s, null).items;
        if (lines.some(l => !(+l.value > 0))) return json({ error: "customs_zero", message: "Fill in customs values first (Export > Products or the order's Customs…)." }, 409);
        upd0.customs = { contents: "merchandise", non_delivery: "return_to_sender", customs_items: lines.map(l => ({ description: clip(l.desc, 100), quantity: l.qty, value: Math.round(+l.value * 100) / 100, value_currency: "usd", harmonized_tariff_code: l.hs || undefined, country_of_origin: l.origin || "US", sku: l.sku })) };
      }
      const out = [];
      for (const x of pks) {
        const tpl = Object.assign({}, (s.packages || [])[0] || {}); tpl.package_code = "package"; delete tpl.package_id; delete tpl.package_name; delete tpl.shipment_package_id; delete tpl.tracking_number;
        tpl.weight = { value: Math.round(+x.oz * 10) / 10, unit: "ounce" }; tpl.dimensions = { unit: "inch", length: +x.l, width: +x.w, height: +x.h };
        await ssSend(env, "PUT", "/shipments/" + b.shipment_id, Object.assign({}, upd0, { packages: [tpl] }));
        const r = await ssRates(env, { shipment_id: b.shipment_id }); const rr = (r.rate_response || r);
        const rates = (rr.rates || []).filter(y => y.rate_id && y.validation_status !== "invalid" && !NO_SVC.test(String(y.service_code || "") + " " + String(y.service_type || "")))
          .map(y => ({ carrier: y.carrier_friendly_name || y.carrier_code, carrier_id: y.carrier_id, service: y.service_type, service_code: y.service_code, days: y.delivery_days, amount: Math.round((money(y.shipping_amount) + money(y.insurance_amount) + money(y.confirmation_amount) + money(y.other_amount)) * 100) / 100 }))
          .sort((a, c) => a.amount - c.amount);
        out.push({ box: x, rates: rates.slice(0, 12), errors: (rr.errors || []).map(e => e.message).slice(0, 3) });
      }
      return json({ ok: true, number: s.shipment_number, boxes: out, note: s.internal_notes || "" });
    }
    if (p === "/api/x/intlnote" && post) {
      if (!/^se-\d+$/.test(b.shipment_id || "")) return json({ error: "bad_id" }, 400);
      const line = clip(b.line, 120).trim(); if (!/^INTL INVOICE (SENT|DRAFT|PAID)\b/.test(line)) return json({ error: "bad_line" }, 400);
      const s = await ssSend(env, "GET", "/shipments/" + b.shipment_id);
      const upd = Object.assign({}, s); for (const k of ["total_weight", "created_at", "modified_at", "_links"]) delete upd[k];
      upd.internal_notes = (s.internal_notes ? s.internal_notes + "\n" : "") + line;
      await ssSend(env, "PUT", "/shipments/" + b.shipment_id, upd);
      return json({ ok: true, internal: upd.internal_notes });
    }
    return json({ error: "not_found" }, 404);
  } catch (e) { return json({ error: "server_error", message: String(e.message || e).slice(0, 300) }, e.status && e.status >= 400 && e.status < 600 ? (e.status === 401 || e.status === 403 ? 502 : e.status) : 500); }
}
async function labelPdfB64(env, id) {
  const lab = await ssSend(env, "GET", "/labels/" + id);
  const href = lab.label_download && (lab.label_download.pdf || lab.label_download.href); if (!href) throw new Error("No PDF for that label");
  const u = new URL(href); if (!/(^|\.)shipstation\.com$|(^|\.)shipengine\.com$|(^|\.)amazonaws\.com$/.test(u.hostname)) throw new Error("Unexpected label host");
  const r = await fetch(href, { headers: /shipstation\.com$|shipengine\.com$/.test(u.hostname) ? { "api-key": env.SHIPSTATION_API_KEY } : {} });
  if (!r.ok) throw new Error("Label download failed (" + r.status + ")");
  const by = new Uint8Array(await r.arrayBuffer()); let s = ""; for (let i = 0; i < by.length; i += 0x8000) s += String.fromCharCode.apply(null, by.subarray(i, i + 0x8000));
  return btoa(s);
}
