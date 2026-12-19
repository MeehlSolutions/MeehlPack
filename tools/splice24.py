# Phase 24: stock library. Idempotent: replaces its own block each build.
# Renames the Squarespace inventory call to sqReal, adds server24.js (library sq(), Durable Object StockLib, cron),
# fills the Trickler combo recipes from the page's CAT, adds the route, the cron step and the backorder-sweep skip.
import json, re, sys
p = sys.argv[1]; s = open(p).read()
old_sq = "async function sq(env, path, init = {}) {\n  const r = await fetch(SQ + path"
if old_sq in s: s = s.replace(old_sq, "async function sqReal(env, path, init = {}) {\n  const r = await fetch(SQ + path")
assert "async function sqReal(env, path, init = {})" in s, "sq anchor missing"
# Trickler recipes from the station catalog
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
line = [x for x in h.split("\n") if x.startswith("const CAT = ")][0]
cat = json.loads(line[len("const CAT = "):].rstrip().rstrip(";"))
SHARED = ["MS-TRK", "AND-FX123", "MS-TRK-COVER-BLK"]
K, UNL = {}, set()
# Pick and pack listings (Patrick, Dec 19): every listing made of parts that also sell alone has no count of its own;
# an order takes each part off. Trickler listings take the Trickler, FX-123 and cover (the Standard/Ultimate kit is
# pre-built and comes off as a pre-packed kit, never as loose parts). Pre-order listings (-PRE) are reservations.
for sku, parts in cat["k"].items():
    u = sku.upper()
    if u.startswith("MS-TRK-PRE"): continue
    if u.startswith("MS-TRK-"):
        K[u] = [[x["sku"].upper(), int(x.get("q", 1))] for x in parts if x.get("sku") and x["sku"].upper() in SHARED]
        for x in parts:
            for y in ([x["sku"]] if x.get("sku") else x.get("any", [])): UNL.add(y.upper())
    else:
        K[u] = [[x["sku"].upper(), int(x.get("q", 1))] for x in parts if x.get("sku")]
    if not K[u]: del K[u]
assert "MS-TRK-ULT-FX123-CVR" in K and len(K["MS-TRK-ULT-FX123-CVR"]) == 3, K.get("MS-TRK-ULT-FX123-CVR")
assert K.get("MS-CATCH-HEND-KIT") == [["MS-CATCH-HEND", 1], ["MS-BRKT-HEND-BIN", 1]], K.get("MS-CATCH-HEND-KIT")
# no "Trickler + dust cover bundle" pre-packed kit: the cover is sold by itself (Patrick, Dec 19)
bundle = '  {sku:"MS-PK-TRK-CVR", name:"Trickler + dust cover bundle", parts:[{sku:"MS-TRK",q:1},{sku:"MS-TRK-COVER-BLK",q:1}]},\n'
if bundle in h:
    h = h.replace(bundle, ""); s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
assert "MS-PK-TRK-CVR" not in h
srv = open("tools/server24.js").read().strip()
srv = re.sub(r"/\*LIB_K\*/.*?/\*END_LIB_K\*/", lambda m: json.dumps(K, sort_keys=True), srv)
srv = re.sub(r"/\*LIB_UNL\*/.*?/\*END_LIB_UNL\*/", lambda m: json.dumps(sorted(UNL)), srv)
a, b = "// ===== Phase 24: stock library =====", "// ===== Phase 24 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
anchor = '    if (p.startsWith("/api/x/inv/")) return await inv20(req, env, url, b);'
hook = '    if (p === "/api/x/lib") return await libApi(req, env, w, b);\n'
if hook not in s:
    assert s.count(anchor) == 1, "route anchor missing"; s = s.replace(anchor, hook + anchor)
cron_old = "ctx.waitUntil(shipCron23(env).then("
cron_new = 'ctx.waitUntil(libCron(env).catch(e => ({ err: String(e && e.message) })).then(r => console.log("stocklib", JSON.stringify(r))).then(() => shipCron23(env)).then('
if cron_new not in s:
    assert s.count(cron_old) == 1, "cron anchor missing"; s = s.replace(cron_old, cron_new)
sw_old = 'async function backorderSweep(env, dry) {\n'
sw_new = sw_old + '  if (await libOn(env)) return { skip: "stock library (the mirror handles backorders)" };\n'
if sw_new not in s:
    assert s.count(sw_old) == 1, "sweep anchor missing"; s = s.replace(sw_old, sw_new)
use_old = '      const order = clip(b.order, 20); if (!order) return json({ error: "bad_body" }, 400);\n'
use_new = use_old + '      if (await libKitTaken(env, order)) { st.used[order] = st.used[order] || Date.now(); await kvPut(env, "prepack", st); return json({ ok: true, counts: st.counts, already: true, lib: true }); }\n'
if "await libKitTaken(env, order)" not in s:  # phase 27 puts a line in between later
    assert s.count(use_old) == 1, "prepack use anchor missing"; s = s.replace(use_old, use_new)
msg_old = 'const msg = r.status === 409 ? "Squarespace refused the change'
msg_new = 'const msg = r.body && /^(PART_ALWAYS_COUNTED|STOCK_IS_COMBO)$/.test(r.body.subtype || "") ? r.body.message : r.status === 409 ? "Squarespace refused the change'
if msg_new not in s:
    assert s.count(msg_old) == 1, "inv msg anchor missing"; s = s.replace(msg_old, msg_new)
aud = '"/api/x/lib": "Switched the stock library",'
if aud not in s:
    k = s.index("const AUDIT_PATHS = {") + len("const AUDIT_PATHS = {"); s = s[:k] + "\n  " + aud + s[k:]
open(p, "w").write(s); print("spliced phase24", len(K), "pick and pack listings,", len(UNL), "always-unlimited parts")
