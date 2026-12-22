# Phase 33: an order that ships in several boxes: every box shows the order's total shipping paid, and the label-cost
# warning compares it with all of the order's labels together. Idempotent. Run after splice32.
# (src/phase9.src.js, the analytics half, goes into the page through splice20-23.)
import json, sys
p = sys.argv[1]; s = open(p).read()
def rep(src, old, new, n=1, what=""):
    if new in src: return src
    assert src.count(old) == n, "anchor missing: " + (what or old[:60]) + " (found " + str(src.count(old)) + ")"
    return src.replace(old, new)
srv = open("tools/server33.js").read().strip()
a, b = "// ===== Phase 33: shipping paid counts", "// ===== Phase 33 end ====="
if a in s:
    i = s.index(a); j = s.index(b, i) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
# label guardrail (server13.js guardBuy)
g0 = "async function guardBuy("; i = s.index(g0); j = s.index("\nconst amt0 = ", i); g = s[i:j]
old = [l for l in g.split("\n") if "if (!intl && !free && g.over > 0 &&" in l]
new33 = '  if (!intl && !free && g.over > 0) { const n33 = await guardNote33(env, s, amt, g); if (n33) notes.push(n33); }'
assert len(old) == 1 or new33 in g, "guardBuy anchor"
if old: g = g.replace(old[0], new33)
drop = "  const prod = (s.items || []).reduce((a, it) => a + (it.unit_price < 0 ? 0 : amt0(it.unit_price) * (it.quantity || 1)), 0);\n"
g = g.replace(drop, "").replace("const paid = money(s.shipping_paid); const cc", "const cc")
assert "paid.toFixed" not in g and "prod" not in g, "guardBuy leftovers"
s = s[:i] + g + s[j:]
# what the screens show
s = rep(s, "      const out = [];\n      for (let page = 1; page <= 6; page++) {\n        const r = await ssSend(env, \"GET\", \"/shipments?shipment_status=pending",
        "      const out = [], raw33 = [];\n      for (let page = 1; page <= 6; page++) {\n        const r = await ssSend(env, \"GET\", \"/shipments?shipment_status=pending", what="queue start")
s = rep(s, "          out.push(sum);\n", "          out.push(sum); raw33.push(s);\n", what="queue push")
s = rep(s, "return json({ shipments: out });", "return json({ shipments: await queuePaid33(env, raw33, out) });", what="queue return")
s = s.replace('Object.assign(shipSummary(s33), await paid33(env, s33)) });', 'Object.assign(shipSummary(s33), await paid33(env, s33), { ins_mark: ((await insMarks28(env))[id] || {}).a || 0 }) });')
s = rep(s, 'return json({ shipment: shipSummary(await ssSend(env, "GET", "/shipments/" + id)) });',
        'const s33 = await ssSend(env, "GET", "/shipments/" + id); return json({ shipment: Object.assign(shipSummary(s33), await paid33(env, s33), { ins_mark: ((await insMarks28(env))[id] || {}).a || 0 }) });', what="ship get")
n1 = '(await paid33(env, s)).shipping_paid'
s = rep(s, 'requested: s.requested_shipment_service || "", shipping_paid: money(s.shipping_paid), rates: poBox', 'requested: s.requested_shipment_service || "", shipping_paid: ' + n1 + ', rates: poBox', what="rates")
s = rep(s, 'requested: s.requested_shipment_service || "", shipping_paid: money(s.shipping_paid), po_box: poBox', 'requested: s.requested_shipment_service || "", shipping_paid: ' + n1 + ', po_box: poBox', what="batchrate")
# payment details popup: the order's money, not this box's
s = rep(s, "    } catch (e) { out.ssErr = String(e.message || e).slice(0, 200); }\n",
        "      const o33 = money33(await boxes33(env, s)); Object.assign(out.ss, { amount_paid: o33.amount, shipping_paid: o33.paid, tax_paid: o33.tax, items_total: r33(o33.items) }); /* phase 33 */\n    } catch (e) { out.ssErr = String(e.message || e).slice(0, 200); }\n", what="pay19")
# analytics: money of the boxes with no label in the range
s = rep(s, "return { labels: out, ships: used, pkg,", "return { labels: out, ships: used, rest: restOfOrders33(ship, used), pkg,", what="anaData")

# station page
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
h = rep(h, 'info.shipping_paid?"paid "+money2(info.shipping_paid):""', 'info.shipping_paid?"paid "+money2(info.shipping_paid)+(info.paid_boxes>1?" for all "+info.paid_boxes+" boxes":""):""', what="pack screen paid")
h = rep(h, '" and the customer paid "+money2(SH.paid)+" for shipping."', '" and the customer paid "+money2(SH.paid)+" for shipping"+(SH.info&&SH.info.paid_boxes>1?" on all "+SH.info.paid_boxes+" boxes":"")+"."', what="pack screen warning")
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase33")
