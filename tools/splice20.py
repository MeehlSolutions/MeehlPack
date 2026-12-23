# Phase 20: Inventory > All items. Idempotent: replaces its own blocks each build.
# Rebuilds the station script block of PAGE from the repo's src/*.src.js (phase20 goes after phase17, before phase15 builds the nav).
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server20.js").read().strip()
a, b = "// ===== Phase 20: inventory =====", "// ===== Phase 20 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
# route hook: inside x13 (which already identified the person and read the body)
anchor = '    if (p === "/api/x/team" || p.startsWith("/api/x/team/")) return await team17(req, env, url, w, b);'
hook = '    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);\n' + anchor
if hook not in s:
    assert s.count(anchor) == 1, "route anchor missing"; s = s.replace(anchor, hook)
# audit log entry
aud = '"/api/x/inv/adjust": "Adjusted inventory",'
if aud not in s:
    k = s.index("const AUDIT_PATHS = {") + len("const AUDIT_PATHS = {"); s = s[:k] + "\n  " + aud + s[k:]
# log stock changes made through /api/stock/adjust (Receive, Count, Sell, returns)
old = '  if (r.status === 204 || r.ok) return json({ ok: true, key });\n  const sub = r.body'
new = '  if (r.status === 204 || r.ok) { await invLogExt(env, req, b, inc, set, dec); return json({ ok: true, key }); }\n  const sub = r.body'
if "await invLogExt(env, req, b, inc, set, dec);" not in s:  # phase 27 extends this line later
    assert s.count(old) == 1, "stockAdjust anchor missing"; s = s.replace(old, new)
# station page: rebuild the script block from src
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
x = h.index("/* ---------- Orders board: tick many orders"); y = h.index("/* ---------- start ---------- */")
order = ["batch", "phase2", "phase3", "phase4", "phase5", "phase6", "phase7", "phase8", "phase9", "phase10", "phase11", "phase12", "phase13", "phase14", "phase17", "phase20", "phase38", "phase15", "phase16", "phase21"]
h = h[:x] + "\n".join(open("src/%s.src.js" % f).read() for f in order) + "\n" + h[y:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase20")
