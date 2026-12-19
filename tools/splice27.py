# Phase 27: backorders count against stock. Shelf counts may go below 0 when the stock library is on (count minus every
# unit waiting to ship), a one-time cover fix (shelf 0 minus covers waiting), stock tags say "Last one" / "Short N".
# Idempotent: replaces its own blocks each build. Run after splice25.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server27.js").read().strip()
a, b = "// ===== Phase 27: backorders count against stock =====", "// ===== Phase 27 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]

def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60])
    return src.replace(old, new)

# server: tell the pages whether counts may go negative
s = rep(s, "kv: !!env.PACK_KV, qz: !!env.QZ_CERT", "kv: !!env.PACK_KV, lib: await lib27(env), qz: !!env.QZ_CERT", what="ping")
s = rep(s, "return json({ inventory, invErr, pending: pend, pendErr,", "return json({ inventory, invErr, lib: await lib27(env), pending: pend, pendErr,", what="inv all")
# Inventory adjust: a store count may be set below 0 while the library keeps the stock
s = rep(s, "      const t = Date.now(); const entries = []; const seen = new Set();\n      const sqb = {",
        "      const t = Date.now(); const entries = []; const seen = new Set(); const neg27 = await lib27(env);\n      const sqb = {", what="adjust start")
s = rep(s, 'qty >= (lop === "set" ? 0 : 0.01) && qty <= 100000)) return json({ error: "bad_qty", message: "Quantities must be 0 to 100000." }, 400);',
        'qty >= (lop === "set" ? (kind === "store" && neg27 ? -100000 : 0) : 0.01) && qty <= 100000)) return json({ error: "bad_qty", message: "Quantities must be 0 to 100000." }, 400);', what="adjust qty check")
s = rep(s, 'e.before == null ? null : Math.max(0, e.before + (lop === "inc" ? qty : -qty));',
        'e.before == null ? null : Math.max(neg27 ? -1e9 : 0, e.before + (lop === "inc" ? qty : -qty));', what="adjust after")
# a label bought in the station also takes out what a pre-library website order never took; the cron goes back to Dec 18
bh = '      const stock23 = await shipBuy23(env, s, merged, (whoOf(req) || {}).name || "").catch(e => ({ stock: [], stock_error: String(e.message || e) }));\n'
s = rep(s, bh, bh + '      try { const p27 = await preFix27(env, s, Date.now(), true, (whoOf(req) || {}).name || ""); if (p27 && p27.applied) stock23.stock = (stock23.stock || []).concat(p27.lines.filter(l => l.take > 0).map(l => ({ sku: l.sku, qty: l.take }))); } catch (e) { console.log("preFix27", e && e.message); }\n', what="buy hook")
# scheduled(): rebuilds had stacked extra copies of the sales and shipped-stock steps (5 shipCron23 runs at once);
# keep one of each, then run the pre-library fix after the shipped-stock step (both write the stock history)
ship_alone = 'ctx.waitUntil(shipCron23(env).then(r => console.log("shipstock", JSON.stringify(r))).catch(e => console.log("shipstock err", e && e.message))); '
sal = 'ctx.waitUntil(salStep(env, 4).then(r => console.log("sales", JSON.stringify(r))).catch(e => console.log("sales err", e && e.message))); '
if "=> shipCron23(env))" in s: s = s.replace(ship_alone, "")
while s.count(sal) > 1:
    k = s.rindex(sal); s = s[:k] + s[k + len(sal):]
chain = '.then(() => shipCron23(env)).then(r => console.log("shipstock", JSON.stringify(r)))'
s = rep(s, chain, chain + '.then(() => shipCron27(env)).then(r => console.log("shipfix27", JSON.stringify(r)))', what="cron chain")
tf = "  try { const tf = await libTrackFix(env, st.importAt); if (tf) out.trackfix = tf; } catch (e) { out.trackfixErr = String(e.message || e); }\n"
s = rep(s, tf, tf + "  try { const cf = await libCoverFix27(env); if (cf) out.coverfix = cf; } catch (e) { out.coverfixErr = String(e.message || e); }\n", what="libCron trackfix")

# Receive page counts (stockAdjust) may set below 0 too
s = rep(s, "const inc = ops(b.inc, 1), set = ops(b.set, 0), dec = ops(b.dec, 1);",
        "const neg27 = await lib27(env); const inc = ops(b.inc, 1), set = ops(b.set, neg27 ? -100000 : 0), dec = ops(b.dec, 1);", what="stockAdjust")

# station page: queue and board say Short; stock tag wording
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
h = rep(h, 'if(os==="ready") tags.append(el("span","tag ok","In stock"));',
        'if(os==="short") tags.append(el("span","tag bad","Short")); else if(os==="ready") tags.append(el("span","tag ok","In stock"));', n=2, what="queue tags")
h = rep(h, 'td.append(os==="ready"?el("span","tag ok","In stock"):',
        'td.append(os==="short"?el("span","tag bad","Short"):os==="ready"?el("span","tag ok","In stock"):', what="board stock column")
h = rep(h, "stock:  {t:\"Stock\",        w:110, sort:x=>({ready:0,untracked:1,back:2}[orderStock(x)]??3)},",
        "stock:  {t:\"Stock\",        w:110, sort:x=>({short:0,ready:1,untracked:2,back:3}[orderStock(x)]??4)},", what="board stock sort")
blk = open("src/phase27.src.js").read().rstrip()
ca, cb = "/* ---------- Phase 27 (Dec 19)", "/* ---------- Phase 27 end ---------- */"
if ca in h:
    x = h.index(ca); y = h.index(cb) + len(cb); h = h[:x] + blk + h[y:]
else:
    k = h.index("/* ---------- start ---------- */"); h = h[:k] + blk + "\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase27")
