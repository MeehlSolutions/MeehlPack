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
if 'p.startsWith("/api/x/fw/")' not in s: rep('    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);\n', '    if (p.startsWith("/api/x/fw/")) return await fw38(req, env, url, w, b);\n    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);\n')
if "/api/x/fw/save" not in s: rep('"/api/x/po/send", "/api/x/po/delivery"]);', '"/api/x/po/send", "/api/x/po/delivery", "/api/x/fw/save", "/api/x/fw/delete", "/api/x/fw/test", "/api/x/fw/send", "/api/x/fw/pause", "/api/x/fw/resume", "/api/x/fw/person"]);')
rep('const GATE_ADMIN = new Set([', 'const GATE_ADMIN = new Set(["/api/x/fw/cfg", ')
if '"/api/x/fw/save": "Saved' not in s: rep('  "/api/x/claim": "Carrier claim",', '  "/api/x/fw/save": "Saved a firmware update", "/api/x/fw/delete": "Deleted a firmware draft", "/api/x/fw/test": "Test firmware email", "/api/x/fw/send": "Sent a firmware update", "/api/x/fw/pause": "Paused firmware emails", "/api/x/fw/resume": "Resumed firmware emails", "/api/x/fw/person": "Changed who gets firmware emails", "/api/x/fw/cfg": "Firmware email limit",\n  "/api/x/claim": "Carrier claim",')
# documentation updates (Dec 25): same handler, own routes, so the roles and the activity log name them
rep('    if (p.startsWith("/api/x/fw/")) return await fw38(req, env, url, w, b);\n', '    if (p.startsWith("/api/x/fw/") || p.startsWith("/api/x/doc/")) return await fw38(req, env, url, w, b);\n')
rep('"/api/x/fw/resume", "/api/x/fw/person"]);', '"/api/x/fw/resume", "/api/x/fw/person", "/api/x/doc/save", "/api/x/doc/delete", "/api/x/doc/test", "/api/x/doc/send", "/api/x/doc/pause", "/api/x/doc/resume"]);')
rep('  "/api/x/fw/save": "Saved a firmware update",', '  "/api/x/doc/save": "Saved a documentation update", "/api/x/doc/delete": "Deleted a documentation draft", "/api/x/doc/test": "Test documentation email", "/api/x/doc/send": "Sent a documentation update", "/api/x/doc/pause": "Paused documentation emails", "/api/x/doc/resume": "Resumed documentation emails",\n  "/api/x/fw/save": "Saved a firmware update",')
rep('"/api/x/fw/person": "Changed who gets firmware emails", "/api/x/fw/cfg": "Firmware email limit"', '"/api/x/fw/person": "Changed who gets Trickler update emails", "/api/x/fw/cfg": "Trickler update email limit"')
rep('" pre-order and firmware emails sent today)', '" pre-order and Trickler update emails sent today)')
# storage, the 2-minute cron, and which months of the customer index changed
rep('    if (op === "aistore") return aiDO(this.st, req);\n', '    if (op === "aistore") return aiDO(this.st, req);\n    if (op === "fwstore") return fwDO(this.st, req);\n')
rep('ctx.waitUntil(backorderSweep(env, false)', 'ctx.waitUntil(fwTick(env, 2).catch(e => console.log("fw err", e && e.message))); ctx.waitUntil(backorderSweep(env, false)')
rep('await env.PACK_KV.put(key, out.join("\\n")); months.add(m);', 'await env.PACK_KV.put(key, out.join("\\n")); months.add(m); (meta.ms = meta.ms || {})[m] = Date.now();')
# pre-order emails and firmware emails share one daily allowance at the email service
i = s.index('    if ((day.n || 0) + todo.length > cfg.daily) return') if "const fwT = await fwTake" not in s else -1
if i >= 0:
    j = s.index("\n", i); s = s[:i] + """    const set = Object.assign({ from: "Meehl Solutions <orders@meehlsolutions.com>" }, (await kvGet(env, "set:mail", null)) || {}), fwD = dayKey();
    const fwT = await fwTake(env, todo.length, day.n || 0, cfg.daily);
    if (fwT.error) return json({ error: "count", message: "Couldn't check how many emails went out today, so nothing was sent. Try again in a minute." }, 503);
    if (fwT.full) return json({ error: "daily_limit", message: "That would pass today's limit of " + cfg.daily + " emails (" + fwT.used + " pre-order and firmware emails sent today). Resend's free plan allows 100 a day. Send the rest tomorrow, or raise the limit in Pre-order settings if you upgraded Resend." }, 429);""" + s[j:]
    k = s.index('    const set = Object.assign({ from:', s.index("if (fwT.full)")); s = s[:k] + s[s.index("\n", k) + 1:]
OLD = '    if (!r.ok) return json({ error: "send_failed", message: "Resend refused it: " + (rb.message || rb.name || r.status) }, 502);\n    const ids = (rb.data'
rep(OLD, "    if (!r.ok && r.status < 500) await fwGive(env, todo.length, fwD); // refused for sure: give its share of the day back\n" + OLD)
open(p, "w").write(s); print("spliced phase38")
