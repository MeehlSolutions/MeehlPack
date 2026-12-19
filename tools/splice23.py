# Phase 23: shipping always takes stock out. Idempotent: replaces its own blocks each build.
# Adds server23.js, its route, the buy hook, the cron step, rebuilds RECV_PAGE from src/receive.src.html
# (keeping the built CAT line) and rebuilds the station script block of PAGE with phase23 last.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server23.js").read().strip()
a, b = "// ===== Phase 23: shipping takes stock out =====", "// ===== Phase 23 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
anchor = '    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);'
hook = '    if (p === "/api/x/inv/shipfix") return await shipfix23(req, env, url, w, b);\n'
if hook + anchor not in s:
    assert s.count(anchor) == 1, "route anchor missing"; s = s.replace(anchor, hook + anchor)
buy_anchor = "      const su = await useSupplies(env, Array.isArray(b.boxes)"
buy_hook = ('      let stock23 = null; try { const who23 = (whoOf(req) || {}).name || ""; stock23 = await shipStock23(env, s, { apply: true, who: who23 }); '
            'for (const m of merged) if (m.ok) { try { await shipStock23(env, await ssSend(env, "GET", "/shipments/" + m.sid), { apply: true, who: who23 }); } catch (e) {} } } '
            'catch (e) { console.log("stock23", e && e.message); }\n')
if buy_hook not in s:
    assert s.count(buy_anchor) == 1, "buy anchor missing"; s = s.replace(buy_anchor, buy_hook + buy_anchor)
ret_old = "return json({ ok: true, label_id: lab.label_id, tracking: lab.tracking_number, cost, service: lab.service_code, carrier: lab.carrier_code, merged,"
ret_new = "return json({ ok: true, stock: stock23 && stock23.lines ? stock23.lines.filter(l => l.take > 0).map(l => ({ sku: l.sku, qty: l.take })) : [], label_id: lab.label_id, tracking: lab.tracking_number, cost, service: lab.service_code, carrier: lab.carrier_code, merged,"
if ret_new not in s:
    assert s.count(ret_old) == 1, "buy return missing"; s = s.replace(ret_old, ret_new)
cron_old = "ctx.waitUntil(backorderSweep(env, false)"
cron_new = 'ctx.waitUntil(shipCron23(env).then(r => console.log("shipstock", JSON.stringify(r))).catch(e => console.log("shipstock err", e && e.message))); ' + cron_old
if cron_new not in s:
    assert s.count(cron_old) == 1, "cron anchor missing"; s = s.replace(cron_old, cron_new)
aud = '"/api/x/inv/shipfix": "Took shipped stock out",'
if aud not in s:
    k = s.index("const AUDIT_PATHS = {") + len("const AUDIT_PATHS = {"); s = s[:k] + "\n  " + aud + s[k:]
# receive page from source, keeping the CAT built into the live page
i = s.index("const RECV_PAGE = ") + len("const RECV_PAGE = "); j = s.index("\n", i)
old = json.loads(s[i:j].rstrip().rstrip(";"))
cat = [x for x in old.split("\n") if x.startswith("const CAT = ")]
src = open("src/receive.src.html").read().split("\n")
src = [cat[0] if (x.startswith("const CAT = ") and cat) else x for x in src]
s = s[:i] + json.dumps("\n".join(src), ensure_ascii=False) + ";" + s[j:]
# station script block
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
x = h.index("/* ---------- Orders board: tick many orders"); y = h.index("/* ---------- start ---------- */")
order = ["batch", "phase2", "phase3", "phase4", "phase5", "phase6", "phase7", "phase8", "phase9", "phase10", "phase11", "phase12", "phase13", "phase14", "phase17", "phase20", "phase15", "phase16", "phase21", "phase22", "phase23"]
h = h[:x] + "\n".join(open("src/%s.src.js" % f).read() for f in order) + "\n" + h[y:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase23")
