# Phase 22: profit & loss. Idempotent: replaces its own blocks each build.
# Adds the Squarespace sales ledger (server22.js), its route and cron step, and rebuilds the station
# script block of PAGE from src/*.src.js with phase22 last.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server22.js").read().strip().replace("/*BUYS_SEED*/", open("tools/buys-seed.js").read().strip())
a, b = "// ===== Phase 22: profit & loss =====", "// ===== Phase 22 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
anchor = '    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);'
line = '    if (p === "/api/x/pl" || p.startsWith("/api/x/pl/")) return await pl22(req, env, url, w, b);\n'
hook = line + anchor
if line not in s:
    assert s.count(anchor) == 1, "route anchor missing"; s = s.replace(anchor, hook)
cron_old = "ctx.waitUntil(backorderSweep(env, false)"
cron_new = 'ctx.waitUntil(salStep(env, 4).then(r => console.log("sales", JSON.stringify(r))).catch(e => console.log("sales err", e && e.message))); ' + cron_old
if "ctx.waitUntil(salStep(env, 4)" not in s:
    assert s.count(cron_old) == 1, "cron anchor missing"; s = s.replace(cron_old, cron_new)
for aud in ['"/api/x/pl/opex": "Changed overhead costs",', '"/api/x/pl/buys": "Changed dealer invoices",']:
  if aud not in s:
    k = s.index("const AUDIT_PATHS = {") + len("const AUDIT_PATHS = {"); s = s[:k] + "\n  " + aud + s[k:]
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
x = h.index("/* ---------- Orders board: tick many orders"); y = h.index("/* ---------- start ---------- */")
order = ["batch", "phase2", "phase3", "phase4", "phase5", "phase6", "phase7", "phase8", "phase9", "phase10", "phase11", "phase12", "phase13", "phase14", "phase17", "phase20", "phase38", "phase15", "phase16", "phase21", "phase22"]
h = h[:x] + "\n".join(open("src/%s.src.js" % f).read() for f in order) + "\n" + h[y:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase22")
