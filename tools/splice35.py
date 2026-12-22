# Phase 35: Trickler listings can't be received or counted. The page part is in src/receive.src.html (built by splice23);
# this adds the same rule to /api/stock/adjust, so a page left open from before can't do it either. Orders, sales,
# returns and reships don't pass through here with src "recv"/"count" and are unchanged. Idempotent.
import sys
p = sys.argv[1]; s = open(p).read()
old = '  if (inc.length + set.length + dec.length > 50) return json({ error: "too_many", message: "50 lines max per push" }, 400);\n'
new = old + '''  if (b.src === "recv" || b.src === "count") { // phase 35
    // SKU from the station catalog, else from the stock library (variants the catalog doesn't have)
    const ids = [...inc, ...set].map(o => o.variantId), names = {};
    if (await libOn(env)) for (const x of (await libCall(env, "get", { ids })).body.inventory || []) names[x.variantId] = x.sku;
    const bad = ids.map(v => String(VSKU[v] || names[v] || "").toUpperCase()).filter(u => /^MS-TRK-(STD|ULT|FX123|CVR|PRE)(-|$)|^MS-KIT-(STD|ULT)$|^SQ3354348$/.test(u)); // same rule as isListing on the page
    if (bad.length) return json({ error: "listing", message: bad.join(", ") + (bad.length === 1 ? " is a store listing, not a part." : " are store listings, not parts.") + " Reload this page, then add the Trickler, the cover, the scale or the kit instead." }, 400);
  }
'''
if new not in s:
    assert s.count(old) == 1, "stockAdjust anchor"
    s = s.replace(old, new)
open(p, "w").write(s); print("spliced phase35")
