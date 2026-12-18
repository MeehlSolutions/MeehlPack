#!/usr/bin/env python3
"""Idempotently splice tools/server14.js and its hooks into dist/_worker.js (and the project-files copy)."""
import re, sys
W = sys.argv[1] if len(sys.argv) > 1 else 'dist/_worker.js'
s = open(W).read()
blk = open('tools/server14.js').read().rstrip('\n') + '\n'
blk = blk.replace('// ===== Phase 14 end =====', open('tools/server17.js').read().rstrip('\n') + '\n// ===== Phase 14 end =====')
a = s.find('// ===== Phase 14 start'); b = s.find('// ===== Phase 14 end =====')
if a >= 0:
    s = s[:a] + blk + s[b + len('// ===== Phase 14 end =====\n'):]
else:
    i = s.find('// ===== Phase 13 (Dec 2026)')
    assert i > 0
    s = s[:i] + blk + s[i:]

def rep(old, new, must=True):
    global s
    if new in s: return
    if old not in s:
        if must: raise SystemExit('anchor missing: ' + old[:80])
        return
    s = s.replace(old, new, 1)

# public routes before the PIN check
rep('  if (!url.pathname.startsWith("/api/") || req.method === "OPTIONS") return APP.route(req, env);',
    '  if (url.pathname.startsWith("/t/") || url.pathname.startsWith("/api/pub/")) { const pub = await poPublic(req, env, url, ctx); if (pub) return pub; }\n  if (!url.pathname.startsWith("/api/") || req.method === "OPTIONS") return APP.route(req, env);', must=False)
# x13 dispatch
rep('    if (p === "/api/x/me") {', '    if (p.startsWith("/api/x/po/")) return await po14(req, env, url, w, b);\n    if (p === "/api/x/me") {')
rep('    if (p.startsWith("/api/x/po/")) return await po14(req, env, url, w, b);', '    if (p.startsWith("/api/x/po/")) return await po14(req, env, url, w, b);\n    if (p === "/api/x/team" || p.startsWith("/api/x/team/")) return await team17(req, env, url, w, b);')
rep('"/api/x/po/fulfill": "Marked pre-orders fulfilled",', '"/api/x/po/fulfill": "Marked pre-orders fulfilled", "/api/x/team/off": "Time off", "/api/x/team/shift": "Schedule", "/api/x/team/swap": "Shift swap", "/api/x/team/closed": "Closed day", "/api/x/team/news": "Announcement", "/api/x/team/cfg": "Team settings", "/api/x/team/mypin": "Changed own PIN",')
rep('  if (!url.pathname.startsWith("/api/") || req.method === "OPTIONS") return APP.route(req, env);', '  if (!url.pathname.startsWith("/api/") || req.method === "OPTIONS") { if (req.method !== "OPTIONS") { const g = await siteGate(req, env, url); if (g) return g; } return APP.route(req, env); }')
# gates
rep('"/api/ship/customcat"]);', '"/api/ship/customcat", "/api/x/po/cfg", "/api/x/po/fulfill", "/api/x/po/fulfill-released"]);', must=False)
rep('"/api/x/claim", "/api/x/audit"]);', '"/api/x/claim", "/api/x/audit", "/api/x/po/batch", "/api/x/po/send", "/api/x/po/delivery"]);')
rep('"/api/bomark": "Backorder mark",', '"/api/bomark": "Backorder mark", "/api/x/po/send": "Pre-order emails", "/api/x/po/batch": "Pre-order batch", "/api/x/po/cfg": "Pre-order settings", "/api/x/po/fulfill": "Marked pre-orders fulfilled",')
# cron: keep the customer index + pre-order line fresh
rep('async scheduled(event, env, ctx) { ', 'async scheduled(event, env, ctx) { ctx.waitUntil(custStep(env).then(() => poBuild(env)).catch(e => console.log("po err", e && e.message))); ')
# Squarespace rows: real field names (region, phoneNumber) + zip; re-read once
old_sq = 'stt: clip(a.state, 20), cc: a.countryCode || "", st: String(o.fulfillmentStatus || "").toLowerCase(),'
new_sq = 'stt: clip(a.region || a.state, 20), z: clip(a.postalCode, 10), cc: a.countryCode || "", st: String(o.fulfillmentStatus || "").toLowerCase(),'
rep(old_sq, new_sq)
rep('return { src: "web", n: String(o.orderNumber || ""), d: String(o.createdOn || "").slice(0, 10),', 'return { src: "web", n: String(o.orderNumber || ""), d: o.createdOn ? dayKey(new Date(o.createdOn)) : "",')
rep('ph: clip(a.phone || b.phone, 25), ci: clip(a.city, 40),', 'ph: clip(a.phoneNumber || a.phone || b.phoneNumber || b.phone, 25), ci: clip(a.city, 40),')
rep('  const now = Date.now(); let changed = false;\n  // ShipStation: page through everything once',
    '  const now = Date.now(); let changed = false;\n  if (idx.sq && idx.sq.v !== 3 && !(idx.sq.err === "no_permission" && now - (idx.sq.at || 0) < 86400000)) { idx.sq = { cursor: null, done: false, count: 0, v: 3 }; changed = true; }\n  // ShipStation: page through everything once')
# old single-blob customer index -> sharded (Phase 14b)
rep('async function custStep(env) {\n  if (!env.PACK_KV) return { error: "kv_not_configured" };\n  const idx = await kvGet(env, "cust:idx", null)', 'async function custStepOld(env) {\n  if (!env.PACK_KV) return { error: "kv_not_configured" };\n  const idx = await kvGet(env, "cust:idx", null)')
rep('      const idx = await kvGet(env, "cust:idx", null); const rows = idx ? Object.values(idx.rows || {}) : [];', '      const { rows, meta: idx } = await custSearch(env, q);')
rep('return json({ q, results: out, more: rows.filter(hit).length > 60, index: idx ? custProgress(idx) : null });', 'return json({ q, results: out, more: rows.filter(hit).length > 60, index: idx ? custProgress2(idx) : null });')
open(W, 'w').write(s)
print('spliced', W)
