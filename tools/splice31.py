# Phase 31: Refresh (orders list, Orders board, F9) also asks ShipStation to pull new orders from the stores
# (Patrick, Dec 20). Idempotent. Run after splice30.
import json, sys
p = sys.argv[1]; s = open(p).read()
def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60]) + " (found " + str(src.count(old)) + ")"
    return src.replace(old, new)
srv = open("tools/server31.js").read().strip()
a, b = "// ===== Phase 31: Refresh asks ShipStation", "// ===== Phase 31 end ====="
if a in s:
    i = s.index(a); j = s.index(b, i) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
s = rep(s, '    if (url.pathname === "/api/queue" || url.pathname.startsWith("/api/ship/")) return withCors(await shipping(req, env, url), cors);',
        '    if (url.pathname === "/api/ss/pull") return withCors(await ssPullRoute31(req, env), cors);\n    if (url.pathname === "/api/queue" || url.pathname.startsWith("/api/ship/")) return withCors(await shipping(req, env, url), cors);', what="route")
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
blk = open("src/phase31.src.js").read().rstrip()
ca, cb = "/* ---------- Phase 31 (Dec 20)", "/* ---------- Phase 31 end ---------- */"
if ca in h:
    x = h.index(ca); y = h.index(cb) + len(cb); h = h[:x] + blk + h[y:]
else:
    k = h.index("/* ---------- start ---------- */"); h = h[:k] + blk + "\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase31")
