# Phase 34: international orders show at a glance whether the shipping invoice is paid. Unpaid = gray row with
# slashes, paid = green left edge. Look only: an unpaid invoice never stops a label. ShipStation keeps held orders out of
# its pending list and refuses labels for them, so held international orders are added to the list (tools/server34.js)
# and "Ship it anyway" takes the order off hold. Status comes from invState (src/phase3.src.js).
# Covers the Orders grid, the older Orders list and the waiting-orders list on Pack. Idempotent. Run after splice33.
import json, sys
p = sys.argv[1]; s = open(p).read()
def srep(old, new, what):
    global s
    if new in s: return
    assert s.count(old) == 1, "anchor: " + what + " (found " + str(s.count(old)) + ")"
    s = s.replace(old, new)
srv = open("tools/server34.js").read().strip()
a, b = "// ===== Phase 34: held international", "// ===== Phase 34 end ====="
if a in s:
    k = s.index(a); e = s.index(b, k) + len(b); s = s[:k] + srv + s[e:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
srep("      return json({ shipments: await queuePaid33(env, raw33, out) });",
     "      await heldIntl34(env, raw33, out);\n      return json({ shipments: await queuePaid33(env, raw33, out) });", "queue")
srep('    if (p === "/api/ship/split") return', '    if (p === "/api/ship/release" && req.method === "POST") return await release34(env, req);\n    if (p === "/api/ship/split") return', "release route")
srep('"/api/ship/buy": "Bought label",', '"/api/ship/buy": "Bought label", "/api/ship/release": "Took order off hold",', "activity log")

i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
def rep(old, new, what):
    global h
    if new in h: return
    assert h.count(old) == 1, "anchor: " + what + " (found " + str(h.count(old)) + ")"
    h = h.replace(old, new)
rep('''el("div","g-row"+(on?" on":"")+(x.hold?" held":"")+(''', '''el("div","g-row"+(on?" on":"")+(x.hold?" held":"")+invCls(x)+(''', "grid row")
rep('''el("div","bt-row"+(on?" on":"")+(x.hold?" held":""))''', '''el("div","bt-row"+(on?" on":"")+(x.hold?" held":"")+invCls(x))''', "list row")
rep('''(order&&order.sid===x.shipment_id?" on":"")+(x.hold?" held":""));''', '''(order&&order.sid===x.shipment_id?" on":"")+(x.hold?" held":"")+invCls(x));''', "queue row")
fn = '''function invCls(x){ return !x.international ? "" : invState(x).k==="paid" ? " inv-paid" : " inv-unpaid"; }
(function(){ const s=document.createElement("style"); s.textContent=
  ".inv-unpaid.inv-unpaid.inv-unpaid{--slash:rgba(70,80,92,.30);background-image:repeating-linear-gradient(-45deg,transparent 0 9px,var(--slash) 9px 12px);opacity:1}"+
  ".inv-unpaid.inv-unpaid:not(.on){background-color:#cfd4da}"+
  ".inv-paid.inv-paid{box-shadow:inset 5px 0 0 var(--ok)}"+
  "@media (prefers-color-scheme: dark){:root:not([data-theme=light]) .inv-unpaid.inv-unpaid.inv-unpaid{--slash:rgba(160,172,186,.22)}:root:not([data-theme=light]) .inv-unpaid.inv-unpaid:not(.on){background-color:#363d45}}"+
  ":root[data-theme=dark] .inv-unpaid.inv-unpaid.inv-unpaid{--slash:rgba(160,172,186,.22)}:root[data-theme=dark] .inv-unpaid.inv-unpaid:not(.on){background-color:#363d45}"; document.head.append(s); })();
'''
rep("function invTag(x){", fn + "function invTag(x){", "invTag")
# Pack screen: a held international order can be shipped; an unpaid one that isn't held
# is no longer locked (the order card already says the invoice isn't paid)
rep('  if(SH.status!=="pending" && !SH.label){\n', '''  if(SH.status==="on_hold" && !SH.label && info && info.international){
    const iv=invState(info), w=el("div","err"); w.append(el("div",null,"International: "+iv.long+". This order is on hold in ShipStation, and shipping it takes it off hold."));
    const b=el("button","btn ghost sm",SH.busy==="release"?"Taking it off hold…":"Ship it anyway"); b.type="button"; b.style.marginTop="8px"; b.disabled=!!SH.busy; b.onclick=shipRelease; w.append(b); c.append(w);
    if(SH.err) c.append(el("div","err",SH.err));
    return;
  }
  if(SH.status!=="pending" && !SH.label){
''', "held order")
rep("async function shipVoid(){", '''async function shipRelease(){
  if(!SH || SH.busy) return; const me=SH; me.busy="release"; me.err=""; renderShip();
  try{ await apiJ("/api/ship/release",{shipment_id:me.sid}); me.status="pending"; if(me.info){ me.info.status="pending"; me.info.hold=null; }
    const x=Q.list.find(y=>y.shipment_id===me.sid); if(x){ x.status="pending"; x.hold=null; renderQueue(); } }
  catch(e){ me.err=errMsg(e); }
  me.busy=""; if(SH===me) renderShip();
}
async function shipVoid(){''', "release")
k0 = h.index("// unpaid international orders: block Get rates / Buy") if "// unpaid international orders: block Get rates / Buy" in h else -1
if k0 >= 0:
    k1 = h.index("\n};\n", k0) + 4
    h = h[:k0] + h[k1:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced phase34")
