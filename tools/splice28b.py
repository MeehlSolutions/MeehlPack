# Phase 28b (named b: phase 28 on main is signature + split): "Squarespace tracks stock" box per item, order-in parts, Inventory filters (Patrick, Dec 20).
# Idempotent: replaces its own blocks each build. Run after splice28.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server28b.js").read().strip()
a, b = "// ===== Phase 28b: Squarespace tracking per item =====", "// ===== Phase 28b end ====="
if a in s:
    i = s.index(a); j = s.index(b, i) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]

def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60]) + " (found " + str(src.count(old)) + ")"
    return src.replace(old, new)

# (leaves splice27's own line as it is, so splice27 stays idempotent on a built worker)
s = rep(s, "last, reasons: INV_REASONS, t: Date.now() });", "last, reasons: INV_REASONS, sqtrack: await sqMap28(env, inventory), t: Date.now() });", what="inv all")
s = rep(s, '    if (p === "/api/x/inv/push") return await push27Api(req, env, w);',
        '    if (p === "/api/x/inv/sqtrack") return await sqtrack28(req, env, w, b);\n    if (p === "/api/x/inv/orderin") return await orderin28(req, env, w, b);\n    if (p === "/api/x/inv/push") return await push27Api(req, env, w);', what="routes")
s = rep(s, '  "/api/x/inv/push": "Updated Squarespace stock",',
        '  "/api/x/inv/sqtrack": "Changed Squarespace tracking",\n  "/api/x/inv/orderin": "Marked order-in parts",\n  "/api/x/inv/push": "Updated Squarespace stock",', what="audit")

# dayKey() read the wall clock while everything else uses Date.now(); one clock everywhere (tests fake Date.now)
s = rep(s, "const dayKey = (d = new Date()) =>", "const dayKey = (d = new Date(Date.now())) =>", what="dayKey")

# station page: phase 28 block goes after phase 27 (before the start block)
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
blk = open("src/phase28b.src.js").read().rstrip()
ca, cb = "/* ---------- Phase 28b (Dec 20)", "/* ---------- Phase 28b end ---------- */"
if ca in h:
    x = h.index(ca); y = h.index(cb) + len(cb); h = h[:x] + blk + h[y:]
else:
    k = h.index("/* ---------- start ---------- */"); h = h[:k] + blk + "\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase28b")
