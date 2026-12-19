# Phase 25: pricing & margin (costs editable in Inventory, pricing sheet copied in once, margins for Leads/Admins).
# Idempotent: replaces its own block each build.
import json, re, sys
p = sys.argv[1]; s = open(p).read()
seed = json.load(open("tools/price_seed.json"))
srv = open("tools/server25.js").read().strip()
srv = re.sub(r"/\*PRICE_SEED\*/.*?/\*END_PRICE_SEED\*/", lambda m: json.dumps(seed, sort_keys=True, separators=(",", ":")), srv)
a, b = "// ===== Phase 25: pricing & margin =====", "// ===== Phase 25 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
anchor = '    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);'
hook = '    if (p === "/api/x/inv/price") return await priceApi(req, env, b);\n'
if hook not in s:
    assert s.count(anchor) == 1, "route anchor missing"; s = s.replace(anchor, hook + anchor)
old = "supplies: sup.items || [], costs: costs.items || {}, last,"
new = 'supplies: sup.items || [], costs: roleAtLeast(w, "lead") ? (costs.items || {}) : {}, last,'
if new not in s:
    assert s.count(old) == 1, "inv costs anchor missing"; s = s.replace(old, new)
aud = '"/api/x/inv/price": "Changed a product cost",'
if aud not in s:
    k = s.index("const AUDIT_PATHS = {") + len("const AUDIT_PATHS = {"); s = s[:k] + "\n  " + aud + s[k:]
for dup in ['    if (p === "/api/x/inv/shipfix") return await shipfix23(req, env, url, w, b);\n', '    if (p === "/api/x/pl" || p.startsWith("/api/x/pl/")) return await pl22(req, env, url, w, b);\n']:
    while s.count(dup) > 1:
        k = s.rindex(dup); s = s[:k] + s[k + len(dup):]
open(p, "w").write(s); print("spliced phase25", len(seed), "pricing sheet rows")
