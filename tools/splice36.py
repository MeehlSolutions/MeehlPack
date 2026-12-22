# Phase 36: a supply marked nt (not tracked) isn't counted. Patrick (Dec 21) on the FX-123 box, which comes with the scale:
# "the box needs to be there, and included in recipes... it shouldn't be displaying an error because we don't actually
# order that box in." Labels don't take it off, it is never low, and counts can't be typed in for it. A save from a page
# that doesn't know nt keeps the saved mark. The one-time mark on the FX-123 box is supOwnBox36 in server29.js, the page
# part is in phases 4, 10, 20 and 30. Idempotent. Run after splice32 (supplies save) and splice23 (label buy).
import sys
p = sys.argv[1]; s = open(p).read()
def rep(old, new):
    global s
    if new in s: return
    assert s.count(old) == 1, "anchor missing: " + old[:80]
    s = s.replace(old, new)
rep("        const cur = byId32[n.id], c0 = ", "        if (x.nt == null ? (byId32[n.id] ? byId32[n.id].nt : OWNBOX30.test(n.name)) : x.nt) n.nt = true;\n        const cur = byId32[n.id], c0 = ")
rep('if (!it) return json({ error: "bad_id" }, 400);\n      const n = +b.n;', 'if (!it) return json({ error: "bad_id" }, 400);\n      if (it.nt) return json({ error: "not_tracked", message: it.name + " isn\'t counted. Tick Count stock in Packaging > Boxes to count it." }, 400);\n      const n = +b.n;')
rep('message: "That supply item isn\'t set up any more." }, 400);\n', 'message: "That supply item isn\'t set up any more." }, 400);\n          if (it.nt) return json({ error: "not_tracked", message: it.name + " isn\'t counted. Tick Count stock in Packaging > Boxes to count it." }, 400);\n')
rep("    if (d) { it.count = Math.max(0,", "    if (d && it.nt) cost += -d * (+it.cost || 0); // its cost still counts, its stock doesn't\n    else if (d) { it.count = Math.max(0,")
rep("low: st.items.filter(it => it.low && it.count <= it.low)", "low: st.items.filter(it => !it.nt && it.low && it.count <= it.low)")
rep("if (c0 != null && isFinite(c0) && r2(n.count - c0))", "if (!n.nt && c0 != null && isFinite(c0) && r2(n.count - c0))") # an old page can't change an uncounted box
open(p, "w").write(s); print("spliced phase36")
