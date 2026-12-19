# Phase 26: manual orders open by any name (MANUAL-FOX-DASHER-OF) and ship even when their parts aren't in the catalog;
# a failed lookup clears the last order (its payment panel stayed up).
# Idempotent: replaces its own blocks each build. Run last.
import json, sys
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server26.js").read().strip()
a, b = "// ===== Phase 26: manual orders =====", "// ===== Phase 26 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]

def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60])
    return src.replace(old, new)

# server: lookup tries the picked shipment / the order name before labels, and the order name again when no label matched
# (before the numbered-order branch too, so a picked numbered order also opens its exact shipment)
anchor = "    // Order number (or packing-slip barcode)\n    // also manual orders"
hook = '    { const r26 = await lookup26(env, code, url.searchParams.get("sid") || "", false); if (r26) return r26; }\n'
s = s.replace(hook + "    // Shipping-label barcode -> label -> shipment(s)", "    // Shipping-label barcode -> label -> shipment(s)")  # older build put it after the numbered branch
s = rep(s, anchor, hook + anchor, what="lookup order anchor")
nf = '    return json({ error: "not_found", kind: "label", code }, 404);'
s = rep(s, nf, '    { const r26 = await lookup26(env, code, "", true); if (r26) return r26; }\n' + nf, what="lookup not_found")

# open orders list: a manual order whose lines have no SKU still shows (it was dropped as "no items")
s = rep(s, '    items: (s.items || []).filter(i => i.sku && !(i.unit_price < 0)).map(i => ({ sku: i.sku, name: i.name, qty: i.quantity, price: amt(i.unit_price) })),',
        '    items: (s.items || []).filter(i => (i.sku || i.name) && !(i.unit_price < 0)).map(i => ({ sku: i.sku || "", name: i.name || "Item", qty: i.quantity, price: amt(i.unit_price) })),', what="shipSummary items")

# insurance / signature rules value the whole order, lines with no SKU included
s = rep(s, "const orderValue = s => Math.round((s.items || []).filter(i => i.sku && !(i.unit_price < 0))",
        "const orderValue = s => Math.round((s.items || []).filter(i => (i.sku || i.name) && !(i.unit_price < 0))", what="orderValue")

# station page
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
h = rep(h, 'r=await fetch(API+"/api/lookup?code="+encodeURIComponent(code), {headers:{"x-pack-pin":PIN}});',
        'r=await fetch(API+"/api/lookup?code="+encodeURIComponent(code)+(pendingSid?"&sid="+encodeURIComponent(pendingSid):""), {headers:{"x-pack-pin":PIN}});', what="api fetch")
h = rep(h, '"No ShipStation label matches that barcode. Was the label bought in ShipStation? You can also type the order number."',
        '"Nothing in ShipStation matches "+(body.code||code)+": no order with that number and no label with that barcode. Check it, or pick the order from the list."', what="not found text")
h = rep(h, '}catch(e){ st.textContent=""; showErr(', '}catch(e){ pendingSid=null; st.textContent=""; showErr(', what="loadOrder catch")
h = rep(h, 'function showErr(msg){ const v=$("orderView"); v.textContent=""; v.append(el("div","err",msg)); SH=null; renderShip(); }',
        'function showErr(msg){ const v=$("orderView"); v.textContent=""; v.append(el("div","err",msg)); order=null; SH=null; const oi=$("orderInfo"); if(oi){ oi.textContent=""; oi.hidden=true; } renderShip(); }', what="showErr")
# items with no SKU stay on the pick list as "check by eye" rows instead of vanishing
h = rep(h, 'filter(it=>it.sku && it.ext!=="Discount" && !(it.price<0))\n    .map(it=>({sku:it.sku, name:it.name+',
        'filter(it=>(it.sku||it.name) && it.ext!=="Discount" && !(it.price<0))\n    .map(it=>({sku:it.sku||"", name:(it.name||"Item")+', what="openShipment lines")
# an order with nothing to scan still gets its box and shipping section
h = rep(h, 'if(!order.rows.length){ showErr("Shipment #"+order.number+" has no items to pick."); order=null; return; }',
        'if(!order.rows.length){ feedback("warn","#"+order.number+" has no items listed. Pack it by eye, then pick a box and ship it."); return; }', what="afterLoad")
# moving on to the next order while the label PDF is still printing no longer throws
h = rep(h, '''  SH.busy="print"; renderShip();
  try{
    if(!PIN) await askPin();
    let r=await fetch(MC.API+"/api/ship/label?id="''', '''  const sh=SH; sh.busy="print"; renderShip();
  try{
    if(!PIN) await askPin();
    let r=await fetch(MC.API+"/api/ship/label?id="''', what="shipPrint start")
h = rep(h, 'await MC.printShipPdf(await r.arrayBuffer()); SH.printed=true;\n  }catch(e){ SH.err=errMsg(e); }\n  SH.busy=""; renderShip();\n}',
        'await MC.printShipPdf(await r.arrayBuffer()); sh.printed=true;\n  }catch(e){ sh.err=errMsg(e); }\n  sh.busy=""; renderShip();\n}', what="shipPrint end")
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase26")
