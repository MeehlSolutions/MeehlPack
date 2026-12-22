# Phase 37: a kit added to inventory takes its 8x8x6 box off; its label doesn't. See server37.js. The Inventory part is in
# phase20.src.js; the kit dialog on the Stock tab (built into the page) is changed here. Idempotent. Run after splice36.
import json, sys
p = sys.argv[1]; s = open(p).read()
def rep(src, old, new):
    if new in src: return src
    assert src.count(old) == 1, "anchor missing (%d): %s" % (src.count(old), old[:80])
    return src.replace(old, new)
srv = open("tools/server37.js").read().strip(); a, b = "// ===== Phase 37: kit boxes", "// ===== Phase 37 end ====="
if a in s:
    i = s.index(a); j = s.index(b, i) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
# Inventory, Receive and Claude all save kits here. box: true/false from the page; left out, only received kits take one
s = rep(s, "      const ops = {}; for (const [k, v] of Object.entries(sqb)) if (v.length) ops[k] = v;\n",
    "      for (const e of entries.filter(x => x.kind === \"pp\" && KITS37.test(x.id))) { // phase 37\n"
    "        const l = lines.find(x => x.kind === \"pp\" && String(x.id || \"\").toUpperCase() === e.id), up = e.after - e.before;\n"
    "        if (!(up > 0) || !(l.box != null ? l.box === true : l.op === \"inc\" && reason === \"received\")) continue;\n"
    "        if (!sup) sup = await kvGet(env, \"supplies\", { items: [], log: [] }); const bx = kitBoxTake37(sup, up, e.id, w.name, t, key); if (bx) entries.push(bx);\n"
    "      }\n"
    "      const ops = {}; for (const [k, v] of Object.entries(sqb)) if (v.length) ops[k] = v;\n")
# Stock tab kit dialog
s = rep(s, "    const add = (k, d, what, extra) => { st.counts[k]", "    let made37 = 0; const add = (k, d, what, extra) => { st.counts[k]")
s = rep(s, "add(sku, n, b.action, b.parts ? { parts: clip(b.parts, 300) } : null);", "add(sku, n, b.action, b.parts ? { parts: clip(b.parts, 300) } : null); made37 = n;")
s = rep(s, "      add(sku, n - (st.counts[sku] || 0), \"count\");", "      if (b.box === true) made37 = n - (st.counts[sku] || 0);\n      add(sku, n - (st.counts[sku] || 0), \"count\");")
s = rep(s, "    await kvPut(env, \"prepack\", st);\n    return json({ ok: true, defs: st.defs, counts: st.counts });", "    await kvPut(env, \"prepack\", st);\n    if (made37 > 0) await kitBoxAdd37(env, made37, sku, who);\n    return json({ ok: true, defs: st.defs, counts: st.counts });")
# labels: a box holding a pre-built kit came off when the kit was added
s = rep(s, "merged.push({ sid, number: o.shipment_number, ok: true });", "merged.push({ sid, number: o.shipment_number, ok: true, kits: kitQty37(o) });")
s = rep(s, "async function useSupplies(env, boxes, order, use) {", "async function useSupplies(env, boxes, order, use, kits37 = 0) {")
s = rep(s, "    if (d && it.nt) cost +=", "    if (it.id === KITBOX37 && it.box && kits37 > 0) { const k = Math.min(kits37, (boxes || []).filter(bx => String(bx).toLowerCase() === it.box.toLowerCase()).length); d += k; cost += k * (+it.cost || 0); } // phase 37: cost yes, count no\n    if (d && it.nt) cost +=")
s = rep(s, "s.shipment_number, b.use).catch(() => ({ low: [], cost: 0 }));", "s.shipment_number, b.use, kitQty37(s) + merged.reduce((a, m) => a + (m.ok && m.kits || 0), 0)).catch(() => ({ low: [], cost: 0 }));")
s = rep(s, "  try { await supOwnBox36(env); }", "  try { await kitRecipes37(env); } catch (e) { console.log(\"kitRecipes37\", e && e.message); }\n  try { await supOwnBox36(env); }")
# page
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i); h = json.loads(s[i:j].rstrip().rstrip(";"))
h = rep(h, "Adds them to the kit count. Part stock in Squarespace is not touched.", "Adds them to the kit count and takes one 8x8x6 box off for each. Part stock in Squarespace is not touched.")
h = rep(h, "Adds them to the kit count and takes the parts out of Squarespace stock (only parts whose stock is tracked).", "Adds them to the kit count, takes one 8x8x6 box off for each, and takes the parts out of Squarespace stock (only parts whose stock is tracked).")
h = rep(h, "  if(kind!==\"set\" && kind!==\"print\") box.append(lab);\n", "  if(kind!==\"set\" && kind!==\"print\") box.append(lab);\n  const kb=kind===\"set\"?kitBoxTick(d.sku, ()=>(+n.value||0)-cur):null; if(kb){ box.append(kb.el); n.addEventListener(\"input\",kb.draw); }\n")
h = rep(h, "await apiJ(\"/api/prepack\",{action:kind, sku:d.sku, n:q, who:MC.cfg.who||\"\"});", "await apiJ(\"/api/prepack\",{action:kind, sku:d.sku, n:q, who:MC.cfg.who||\"\", ...(kb?{box:kb.on()}:{})});\n      SUP.items=null;")
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase37")
