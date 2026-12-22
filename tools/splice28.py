# Phase 28: per-order signature + insurance on the Pack screen, and Split order (ShipStation shipment split).
# Idempotent: replaces its own blocks each build. Run after splice27.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server28.js").read().strip()
a, b = "// ===== Phase 28: per-order signature", "// ===== Phase 28 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]

def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60])
    return src.replace(old, new)

# rates + batch rates: the order's own choice wins over the rules
old = "const protect = await applyProtect(env, s, upd);"
new = "const protect = await applyProtect28(env, s, upd, b.protect);"
if old in s:
    assert s.count(old) == 2, "anchor missing: applyProtect calls"
    s = s.replace(old, new)
assert s.count(new) == 2, "applyProtect28 calls"
# audit log names the split
if '"/api/ship/split": "Split order"' not in s:   # splice34 may have put its own line in between
    s = rep(s, '"/api/ship/buy": "Bought label", ', '"/api/ship/buy": "Bought label", "/api/ship/split": "Split order", ', what="audit paths")
# split endpoint
s = rep(s, '    if (p === "/api/ship/rates" && req.method === "POST") {',
        '    if (p === "/api/ship/split") return await split28(env, req, url);\n    if (p === "/api/ship/rates" && req.method === "POST") {', what="split route")

# mark a package for insurance
if '/api/ship/insmark") return' not in s:
    s = rep(s, '    if (p === "/api/ship/split") return', '    if (p === "/api/ship/insmark") return await insMark28(env, req);\n    if (p === "/api/ship/split") return', what="insmark route")
s = rep(s, '"/api/ship/split": "Split order", ', '"/api/ship/split": "Split order", "/api/ship/insmark": "Marked for insurance", ', what="insmark audit")

# station page
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
blk = open("src/phase28.src.js").read().rstrip()
ca, cb = "/* ---------- Phase 28 (Dec 20)", "/* ---------- Phase 28 end ---------- */"
if ca in h:
    x = h.index(ca); y = h.index(cb) + len(cb); h = h[:x] + blk + h[y:]
else:
    k = h.index("/* ---------- start ---------- */"); h = h[:k] + blk + "\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase28")
