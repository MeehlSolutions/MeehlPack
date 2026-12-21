# Phase 27: on-hand stock (Patrick, Dec 19: "Keep count of everything we have on hand, update Squarespace if we ask it
# to. When we ship something it removes it from stock."). The count is the shelf, labels take stock out for every
# order, orders coming in change nothing, Update Squarespace sends Available (on hand minus waiting to ship).
# Also keeps one copy of each cron step (rebuilds had stacked several). Idempotent. Run after splice26.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server27.js").read().strip()
# old Squarespace SKU -> station SKU, from the page's catalog (shipment lines can still carry the old one)
import re
_i = s.index("const PAGE = ") + len("const PAGE = "); _h = json.loads(s[_i:s.index("\n", _i)].rstrip().rstrip(";"))
_cat = json.loads([x for x in _h.split("\n") if x.startswith("const CAT = ")][0][len("const CAT = "):].rstrip().rstrip(";"))
OLD = {str(v["old"]).strip().upper(): k.upper() for k, v in _cat["i"].items() if v.get("old") and str(v["old"]).strip().upper() != k.upper()}
assert OLD.get("SQ8490773") == "AND-FX123", OLD.get("SQ8490773")
# ShipStation's first Trickler products, not in the catalog: the Trickler and the two kit boxes
for _o, _n in (("SQ5865384", "MS-TRK"), ("SQ3967115", "MS-KIT-ULT"), ("SQ5678124", "MS-KIT-STD")): OLD.setdefault(_o, _n)
srv = re.sub(r"/\*OLD27\*/.*?/\*END_OLD27\*/", lambda m: json.dumps(OLD, sort_keys=True), srv)
b = "// ===== Phase 27 end ====="
for a in ("// ===== Phase 27: on-hand stock =====", "// ===== Phase 27: backorders count against stock ====="):
    if a in s:
        i = s.index(a); j = s.index(b, i) + len(b); s = s[:i] + srv + s[j:]; break
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]

def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60]) + " (found " + str(src.count(old)) + ")"
    return src.replace(old, new)

# the pages learn whether counts are on hand
s = rep(s, "kv: !!env.PACK_KV, qz: !!env.QZ_CERT", "kv: !!env.PACK_KV, onhand: !!(await onhand27(env)), qz: !!env.QZ_CERT", what="ping")
s = rep(s, "    cursor = p.nextPageCursor;\n  }\n  return json({ inventory: out });", "    cursor = p.nextPageCursor;\n  }\n  return json({ inventory: out, onhand: !!(await onhand27(env)) });", what="stock all")
s = rep(s, "return json({ inventory, invErr, pending: pend, pendErr,", "return json({ inventory, invErr, onhand: !!(await onhand27(env)), pending: pend, pendErr,", what="inv all")
# Inventory adjust: shipping can leave a count below 0, so a removal shows the real number; Squarespace gets the new
# Available for the items saved
s = rep(s, "      const t = Date.now(); const entries = []; const seen = new Set();\n      const sqb = {",
        "      const t = Date.now(); const entries = []; const seen = new Set(); const oh27v = await onhand27(env);\n      const sqb = {", what="adjust start")
s = rep(s, 'e.before == null ? null : Math.max(0, e.before + (lop === "inc" ? qty : -qty));',
        'e.before == null ? null : Math.max(oh27v ? -1e9 : 0, e.before + (lop === "inc" ? qty : -qty));', what="adjust after")
s = rep(s, "      await invLogAdd(env, entries);\n      return json({ ok: true, key, entries });",
        "      await invLogAdd(env, entries);\n      const pushed27 = await pushAfter27(env, entries.filter(e => e.kind === \"store\" && e.vid).map(e => e.vid));\n      return json({ ok: true, key, entries, pushed: pushed27 });", what="adjust push")
# Receive page and other stock changes: same push for the items changed
s = rep(s, "  if (r.status === 204 || r.ok) { await invLogExt(env, req, b, inc, set, dec); return json({ ok: true, key }); }",
        "  if (r.status === 204 || r.ok) { await invLogExt(env, req, b, inc, set, dec); const pushed27 = await pushAfter27(env, [...inc, ...set, ...dec].map(o => o.variantId)); return json({ ok: true, key, pushed: pushed27 }); }", what="stockAdjust push")
# labels bought after the switch: the label takes the stock out (ship27)
s = rep(s, "  const at = opts.at || Date.now(), created = Date.parse(s.created_at || \"\") || 0;\n  const map = await invMap23(env);",
        "  const at = opts.at || Date.now(), created = Date.parse(s.created_at || \"\") || 0;\n  { const oh27 = await onhand27(env); if (oh27 && at >= oh27) return await ship27(env, s, opts, res, oh27); }\n  const map = await invMap23(env);", what="shipStock23 hand-off")
s = rep(s, "async function preDone23(env, s) {", "async function preDone23(env, s, since) {", what="preDone23 since")
s = rep(s, "      if (String(r.order || \"\") !== num || !r.stockKey) continue;", "      if (String(r.order || \"\") !== num || !r.stockKey || (since && !(r.t >= since))) continue;", what="preDone23 filter")
# stock library cron: orders no longer come off when they come in, no background copy to Squarespace; the one-time
# switch runs right after the last intake
s = rep(s, "  try { out.intake = await libIntake(env, st.importAt); } catch (e) { out.intakeErr = String(e.message || e); }\n",
        "  if (!(await onhand27(env))) try { out.intake = await libIntake(env, st.importAt); } catch (e) { out.intakeErr = String(e.message || e); }\n"
        "  try { const cv = await libConvert27(env, st.importAt); if (cv) out.onhand = cv; } catch (e) { out.onhandErr = String(e.message || e); }\n", what="libCron intake")
s = rep(s, "  try { out.mirror = await libMirror(env, real); } catch (e) { out.mirrorErr = String(e.message || e); }",
        "  if (!(await onhand27(env))) try { out.mirror = await libMirror(env, real); } catch (e) { out.mirrorErr = String(e.message || e); }\n"
        "  else try { const bs = await backSweep27(env, real); if (bs) out.backSweep = bs; } catch (e) { out.backSweepErr = String(e.message || e); }", what="libCron mirror")
# the batch's "pre-packed kit used" call: the label already took the kit
s = rep(s, "      if (await libKitTaken(env, order)) {",
        "      if (await onhand27(env)) return json({ ok: true, counts: st.counts, already: true, onhand: true });\n      if (await libKitTaken(env, order)) {", what="prepack use")
# waiting to ship (Inventory's Waiting / Available, Receive): a part ShipStation split out of a listing on the same
# shipment is counted once, through its listing
s = rep(s, "        for (const i of s.items || []) { if (!i.sku || i.unit_price < 0) continue; qty[i.sku] = (qty[i.sku] || 0) + (i.quantity || 1); }",
        "        const its27 = (s.items || []).filter(i => i && i.sku && !(i.unit_price < 0)), bs27 = new Set(its27.map(i => n23(i.sku)));\n"
        "        for (const i of its27) { if (i.bundle_sku && n23(i.bundle_sku) !== n23(i.sku) && bs27.has(n23(i.bundle_sku))) continue; qty[i.sku] = (qty[i.sku] || 0) + (i.quantity || 1); }", what="pending split parts")
# Update Squarespace button
s = rep(s, "    if (p === \"/api/x/inv/price\") return await priceApi(req, env, b);",
        "    if (p === \"/api/x/inv/push\") return await push27Api(req, env, w);\n    if (p === \"/api/x/inv/price\") return await priceApi(req, env, b);", what="push route")
s = rep(s, "  \"/api/x/inv/adjust\": \"Adjusted inventory\",", "  \"/api/x/inv/push\": \"Updated Squarespace stock\",\n  \"/api/x/inv/adjust\": \"Adjusted inventory\",", what="audit path")
# scheduled(): rebuilds had stacked extra copies of the sales and shipped-stock steps (5 shipCron23 runs at once)
ship_alone = 'ctx.waitUntil(shipCron23(env).then(r => console.log("shipstock", JSON.stringify(r))).catch(e => console.log("shipstock err", e && e.message))); '
sal = 'ctx.waitUntil(salStep(env, 4).then(r => console.log("sales", JSON.stringify(r))).catch(e => console.log("sales err", e && e.message))); '
if "=> shipCron23(env))" in s: s = s.replace(ship_alone, "")
while s.count(sal) > 1:
    k = s.rindex(sal); s = s[:k] + s[k + len(sal):]

# station page: an order without enough on the shelf is Backordered (Patrick, Dec 20: "Short should not be a option it
# should just be back ordered"). Earlier builds added a separate "Short" tag to the queue and board; take it back out.
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
h = h.replace('if(os==="short") tags.append(el("span","tag bad","Short")); else if(os==="ready")', 'if(os==="ready")')
h = h.replace('td.append(os==="short"?el("span","tag bad","Short"):os==="ready"?', 'td.append(os==="ready"?')
h = h.replace("sort:x=>({short:0,ready:1,untracked:2,back:3}[orderStock(x)]??4)}", "sort:x=>({ready:0,untracked:1,back:2}[orderStock(x)]??3)}")
h = h.replace('else if(os==="back") tags.append(el("span","tag warn","Backorder?"));', 'else if(os==="back") tags.append(el("span","tag warn","Backorder"));')
assert '"Short")' not in h, "Short tag still in page"
h = rep(h, "const bd=stockBadge(r.any); if(bd)", "const bd=stockBadge(r.any, r); if(bd)", what="pick badge")
blk = open("src/phase27.src.js").read().rstrip()
ca, cb = "/* ---------- Phase 27 (Dec 19)", "/* ---------- Phase 27 end ---------- */"
if ca in h:
    x = h.index(ca); y = h.index(cb) + len(cb); h = h[:x] + blk + h[y:]
else:
    k = h.index("/* ---------- start ---------- */"); h = h[:k] + blk + "\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase27")
