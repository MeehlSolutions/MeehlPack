# Phase 30: holds, pick list in shelf order, shelf labels (Patrick, Dec 20: "Build in 3,5,6,7"). Landed cost and the
# sales-based reorder suggestion are in the phase 29 files. Idempotent. Run after splice29.
import json, sys
p = sys.argv[1]; s = open(p).read()
def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60]) + " (found " + str(src.count(old)) + ")"
    return src.replace(old, new)
# goes above splice29's audit lines, so splice29 still finds its own block when it runs again
s = rep(s, '  "/api/x/inv2/cfg": "Changed item settings",', '  "/api/x/inv2/hold": "Stock hold",\n  "/api/x/inv2/cfg": "Changed item settings",', what="audit")
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
blk = open("src/phase30.src.js").read().rstrip()
ca, cb = "/* ---------- Phase 30 (Dec 20)", "/* ---------- Phase 30 end ---------- */"
if ca in h:
    x = h.index(ca); y = h.index(cb) + len(cb); h = h[:x] + blk + h[y:]
else:
    k = h.index("/* ---------- start ---------- */"); h = h[:k] + blk + "\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase30")
