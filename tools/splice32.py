# Phase 32: a supplies list save can't wipe counts or rows.
# Patrick (Dec 21): "Where did all of the boxes that I had already counted in inventory go? They're all missing now."
# The three supply editors (Shipping supplies, Boxes, Supplies) posted their whole list from the page's own copy, and
# the server replaced the saved list with it: counts went back to whatever that page last loaded, and rows the page
# didn't have (its copy empty or old) were deleted. Now a save keeps the saved count unless the editor's count was
# changed in that editor (count0 = what the editor started with; the difference is applied and logged), and a row
# only leaves the list when the save names it in "remove". Idempotent. Run after splice31.
import sys
p = sys.argv[1]; s = open(p).read()
new = '''    if (b.action === "save") { /* phase 32 */
      const t32 = Date.now(), r2 = v => Math.round(v * 100) / 100, byId32 = {}; for (const it of st.items) byId32[it.id] = it;
      const rm32 = new Set((Array.isArray(b.remove) ? b.remove : []).slice(0, 200).map(x => String(x))), seen32 = new Set(), out32 = [];
      for (const x of (Array.isArray(b.items) ? b.items : []).slice(0, 120)) {
        const n = { id: clip(x.id || x.name, 40).toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: clip(x.name, 60), count: Math.max(0, r2(+x.count || 0)), low: Math.max(0, +x.low || 0), box: clip(x.box, 60), perLabel: Math.max(0, Math.min(50, +x.perLabel || 0)), lead: Math.max(0, Math.min(120, parseInt(x.lead, 10) || 0)), unit: clip(x.unit, 20), cost: Math.max(0, Math.round((+x.cost || 0) * 10000) / 10000) };
        if (!n.id || !n.name || seen32.has(n.id)) continue; seen32.add(n.id);
        const cur = byId32[n.id], c0 = x.count0 == null || x.count0 === "" ? null : +x.count0;
        if (cur) { let c = +cur.count || 0; if (c0 != null && isFinite(c0) && r2(n.count - c0)) { const d = r2(n.count - c0); c = Math.max(0, r2(c + d)); st.log.push({ t: t32, id: n.id, d, what: "edited", who }); } n.count = c; }
        else if (n.count) st.log.push({ t: t32, id: n.id, d: n.count, what: "added", who });
        out32.push(n);
      }
      for (const it of st.items) if (!seen32.has(it.id)) { if (rm32.has(it.id)) st.log.push({ t: t32, id: it.id, d: -(+it.count || 0), what: "removed " + clip(it.name, 30), who }); else out32.push(it); }
      st.items = out32.slice(0, 160);
    } else if'''
if "/* phase 32 */" not in s:
    a = '    if (b.action === "save") {\n      st.items = (Array.isArray(b.items) ? b.items : []).slice(0, 80).map(x => ({ id: clip(x.id || x.name, 40)'
    assert s.count(a) == 1, "supplies save anchor"
    i = s.index(a); j = s.index('    } else if (b.action === "adjust" || b.action === "set") {', i)
    s = s[:i] + new + s[j + len('    } else if'):]
open(p, "w").write(s)
print("splice32 ok")
