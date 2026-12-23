# Phase 38: firmware update emails to Trickler owners (Patrick, Dec 23). Server in server38.js; the tab is src/phase38.src.js,
# which splice20, 22 and 23 put in the page before phase15 builds the nav. Idempotent. Run after splice37, before splice_ai.
import sys
p = sys.argv[1]; s = open(p).read()
def rep(old, new):
    global s
    if new in s: return
    assert s.count(old) == 1, "anchor missing (%d): %s" % (s.count(old), old[:80])
    s = s.replace(old, new)
srv = open("tools/server38.js").read().strip(); a, b = "// ===== Phase 38: firmware updates =====", "// ===== Phase 38 end ====="
if a in s:
    i = s.index(a); j = s.index(b, i) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
# routes: links in the emails work without signing in; the rest is inside x13
rep('  if (url.pathname.startsWith("/t/") || url.pathname.startsWith("/api/pub/")) { const pub = await poPublic(req, env, url, ctx); if (pub) return pub; }',
    '  if (url.pathname.startsWith("/t/f")) { const pub = await fwPublic(req, env, url, ctx); if (pub) return pub; }\n  if (url.pathname.startsWith("/t/") || url.pathname.startsWith("/api/pub/")) { const pub = await poPublic(req, env, url, ctx); if (pub) return pub; }')
rep('    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);\n', '    if (p.startsWith("/api/x/fw/")) return await fw38(req, env, url, w, b);\n    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);\n')
rep('"/api/x/po/send", "/api/x/po/delivery"]);', '"/api/x/po/send", "/api/x/po/delivery", "/api/x/fw/save", "/api/x/fw/delete", "/api/x/fw/test", "/api/x/fw/send", "/api/x/fw/pause", "/api/x/fw/resume", "/api/x/fw/person"]);')
rep('const GATE_ADMIN = new Set([', 'const GATE_ADMIN = new Set(["/api/x/fw/cfg", ')
rep('  "/api/x/claim": "Carrier claim",', '  "/api/x/fw/save": "Saved a firmware update", "/api/x/fw/delete": "Deleted a firmware draft", "/api/x/fw/test": "Test firmware email", "/api/x/fw/send": "Sent a firmware update", "/api/x/fw/pause": "Paused firmware emails", "/api/x/fw/resume": "Resumed firmware emails", "/api/x/fw/person": "Changed who gets firmware emails", "/api/x/fw/cfg": "Firmware email limit",\n  "/api/x/claim": "Carrier claim",')
# storage, the 2-minute cron, and which months of the customer index changed
rep('    if (op === "aistore") return aiDO(this.st, req);\n', '    if (op === "aistore") return aiDO(this.st, req);\n    if (op === "fwstore") return fwDO(this.st, req);\n')
rep('ctx.waitUntil(backorderSweep(env, false)', 'ctx.waitUntil(fwTick(env, 2).catch(e => console.log("fw err", e && e.message))); ctx.waitUntil(backorderSweep(env, false)')
rep('await env.PACK_KV.put(key, out.join("\\n")); months.add(m);', 'await env.PACK_KV.put(key, out.join("\\n")); months.add(m); (meta.ms = meta.ms || {})[m] = Date.now();')
# pre-order emails and firmware emails share one daily allowance at the email service
rep('    if ((day.n || 0) + todo.length > cfg.daily) return', '    const fwN = await fwToday(env);\n    if ((day.n || 0) + fwN + todo.length > cfg.daily) return')
rep('" pre-order emails (" + (day.n || 0) + " sent today)', '" emails (" + ((day.n || 0) + fwN) + " pre-order and firmware emails sent today)')
open(p, "w").write(s); print("spliced phase38")
