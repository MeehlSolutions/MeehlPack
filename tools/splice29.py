# Phase 29: shared counts in the stock library, auto sync of ticked items, item settings, purchase orders, allocation,
# snapshots, reports, serials, cycle counts (Patrick, Dec 20). Idempotent. Run after splice28.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server29.js").read().strip()
a, b = "// ===== Phase 29: safe shared counts", "// ===== Phase 29 end ====="
if a in s:
    i = s.index(a); j = s.index(b, i) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]

def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60]) + " (found " + str(src.count(old)) + ")"
    return src.replace(old, new)

s = rep(s, '    if (p === "/api/x/inv/sqtrack") return await sqtrack28(req, env, w, b);',
        '    if (p.startsWith("/api/x/inv2/")) return await x29(req, env, url, w, b);\n    if (p === "/api/x/inv/sqtrack") return await sqtrack28(req, env, w, b);', what="route")
s = rep(s, '  "/api/x/inv/sqtrack": "Changed Squarespace tracking",',
        '  "/api/x/inv2/cfg": "Changed item settings",\n  "/api/x/inv2/po": "Purchase order",\n  "/api/x/inv2/snap": "Inventory snapshot",\n  "/api/x/inv2/serial": "Serial number",\n  "/api/x/inv/sqtrack": "Changed Squarespace tracking",', what="audit")
s = rep(s, "  async scheduled(event, env, ctx) { ",
        "  async scheduled(event, env, ctx) { ctx.waitUntil(autoPush29(env).then(r => console.log(\"autopush\", JSON.stringify(r))).catch(e => console.log(\"autopush err\", e && e.message))); ", what="cron")

# Inventory adjust: a pre-built kit removal can take the kit count below 0 too, like parts (on-hand counts)
s = rep(s, 'const nv = lop === "set" ? q : Math.max(0, cur + (lop === "inc" ? q : -q));', 'const nv = lop === "set" ? q : Math.max(oh27v ? -1e9 : 0, cur + (lop === "inc" ? q : -q));', what="kit adjust floor")

# a count on the Receive page (changed or matching) marks the item as counted
s = rep(s, 'const k = "recv:" + dayKey(); const cur = await kvGet(env, k, []); await kvPut(env, k, cur.concat(ents), 60);',
        'const k = "recv:" + dayKey(); const cur = await kvGet(env, k, []); await kvPut(env, k, cur.concat(ents), 60);\n    await counted31(env, ents.filter(x => /^count/.test(x.s || "") && x.vid).map(x => ({ k: x.vid, c: x.t, f: x.t })));', what="receive log counts")

i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
blk = open("src/phase29.src.js").read().rstrip()
ca, cb = "/* ---------- Phase 29 (Dec 20)", "/* ---------- Phase 29 end ---------- */"
if ca in h:
    x = h.index(ca); y = h.index(cb) + len(cb); h = h[:x] + blk + h[y:]
else:
    k = h.index("/* ---------- start ---------- */"); h = h[:k] + blk + "\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase29")
