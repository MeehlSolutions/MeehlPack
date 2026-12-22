/* ---------- Phase 30 (Dec 20): holds, pick list in shelf order, shelf labels ----------
   Patrick: "Build in 3,5,6,7" (landed cost and the sales-based reorder suggestion live with purchase orders and
   To order in phase 29; this block is the two new Inventory views and the shelf pieces).
   - Holds: set units aside for one order or customer (a dealer order). They come off Available here and on Squarespace,
     and that order is first in line for the shelf. A hold ends when the order's label is bought, on its end date, or
     when a Lead releases it.
   - Pick list: every part the ready orders need, added up, in shelf order, printable.
   - Shelf labels: print a label for an item's shelf spot (one, or everything shown). Shelf shows on the Pack screen.
     Stock status "No shelf location" finds what still needs a spot. */
const i30Loc=skus=>{ for(const s of skus||[]){ const c=I29.cfg[norm(s)]; if(c&&c.loc) return c.loc; } return ""; };
const i30Cmp=(a,b)=>(a?0:1)-(b?0:1)||String(a).localeCompare(String(b),undefined,{numeric:true,sensitivity:"base"});
const i30For=h=>[h.order?"#"+h.order:"", h.who||""].filter(Boolean).join(" · ");
// ----- rows: held tag, Hold…, shelf label -----
const _ivRow30=ivRow;
ivRow=function(r){
  const row=_ivRow30.apply(this, arguments); const it=row.querySelector(".iv-it");
  if(it && (r.holds||[]).length){ let t=it.querySelector(".i29-tags"); if(!t){ t=el("div","qtags i29-tags"); it.append(t); }
    const n=r.holds.reduce((a,h)=>a+h.qty,0); const s=el("span","tag i30-held",n+" held for "+r.holds.map(i30For).join(", ")); s.title=r.held?r.held+" of these are off Available. The rest are already counted as waiting to ship.":"That order is waiting to ship, so these are already counted as waiting. The hold puts it first in line."; t.append(s); }
  const a=row.querySelector(".iv-act");
  if(a && !IV.count && r.kind==="store" && r.tracked && !r.combo && i29Lead()){ const b=xBtn("Hold…",()=>i30Hold(r)); b.title="Set units aside for one order or customer"; a.append(b); }
  return row;
};
function i30Hold(r){
  const {box,close}=modal("Hold stock · "+r.name, 520);
  box.append(el("p","hint",(r.opt?r.opt+" · ":"")+(r.sku||"")+" · "+ivNum(r.qty)+" on hand, "+ivNum(r.avail!=null?r.avail:r.qty)+" available"));
  const grid=el("div","i29-grid"); const f={};
  const fld=(k,label,ph,type)=>{ const w=el("label","i29-f"); w.append(el("span",null,label)); const i=el("input","txt"); i.type=type||"text"; if(ph) i.placeholder=ph; if(type==="number"){ i.min="1"; i.step="1"; i.inputMode="numeric"; } w.append(i); f[k]=i; grid.append(w); };
  fld("qty","How many","e.g. 10","number"); fld("order","Order number","if there is one"); fld("who","Held for","dealer or customer"); fld("until","Hold until (optional)","","date"); fld("note","Note","");
  box.append(grid, el("p","hint","Held units can't go to another order or be sold on the website. The hold ends when that order's label is bought, on the date above, or when you release it under Inventory > Holds."));
  const go=el("button","btn","Hold"); go.type="button";
  go.onclick=async()=>{ go.disabled=true;
    try{ const res=await apiJ("/api/x/inv2/hold",{vid:r.vid, sku:r.sku, sq:r.sqSku||r.sku, name:r.name+(r.opt?" · "+r.opt:""), qty:f.qty.value, order:f.order.value, who:f.who.value, until:f.until.value, note:f.note.value});
      I29.holds=res.holds||I29.holds; A29.at=0; close(); MC.toast("Holding "+res.hold.qty+" · "+r.name,"ok"); renderBoard(); }
    catch(e){ go.disabled=false; MC.toast(errMsg(e),"bad"); } };
  box.append(rowOf(go, cancelBtn(close))); setTimeout(()=>f.qty.focus(),50);
}
function i30Holds(card){
  const hs=I29.holds||[];
  if(!hs.length){ card.append(el("p","hint","Nothing is held. To hold stock, open Stocked parts and use Hold… on the item.")); return; }
  const rows=ivRows(); const tb=el("div","i29-t"); tb.append(i29Tr(["Item","Held","For","On hand","Until","Made",""],true));
  hs.forEach(h=>{ const r=rows.find(x=>x.vid===h.vid);
    const rel=i29Lead()?xBtn("Release",async()=>{ if(!confirm("Release the hold of "+h.qty+" · "+h.name+"?")) return; try{ const res=await apiJ("/api/x/inv2/hold",{action:"release", id:h.id}); I29.holds=res.holds||[]; A29.at=0; MC.toast("Released","ok"); renderBoard(); }catch(e){ MC.toast(errMsg(e),"bad"); } }):"";
    const row=i29Tr([h.name||h.sku, String(h.qty), i30For(h)+(h.queued?" (waiting to ship)":"")+(h.note?" · "+h.note:""), r?ivNum(r.qty):"–", h.until?new Date(h.until+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric"}):"until shipped or released", i29Ymd(h.t)+(h.by?" · "+h.by:""), rel]);
    if(r && r.qty<h.qty) row.classList.add("i30-warn"), row.title="Only "+r.qty+" on hand: this hold is bigger than the shelf.";
    tb.append(row); });
  card.append(tb);
}
// ----- pick list: parts for every order that can ship now, in shelf order -----
function i30PickRows(){
  const m=new Map(); let orders=0;
  for(const x of Q.list||[]){ let st=null; try{ st=orderStock(x); }catch(e){} if(st==="back") continue;
    let rs=[]; try{ rs=applyPrepacks(buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})))); }catch(e){}
    rs=rs.filter(r=>!r.np && !r.unknown && (r.any||[]).length); if(!rs.length) continue; orders++;
    for(const r of rs){ const sku=r.any[0], k=norm(sku); const it=(typeof CAT!=="undefined" && CAT.i && CAT.i[sku])||null;
      const e=m.get(k)||{sku, name:it?it.n+(it.o?" · "+it.o:""):(r.label||sku), loc:i30Loc(r.any), qty:0, orders:[]}; e.qty+=r.need; e.orders.push("#"+x.number+(r.need>1?" ×"+r.need:"")); m.set(k,e); } }
  return {orders, rows:[...m.values()].sort((a,b)=>i30Cmp(a.loc,b.loc)||a.name.localeCompare(b.name))};
}
function i30Pick(card){
  if(typeof Q==="undefined" || !Q.list){ card.append(el("p","hint","Orders are still loading.")); return; }
  const p=i30PickRows(); const noLoc=p.rows.filter(r=>!r.loc).length;
  const t=el("div","iv-tiles"); const tl=(n,s)=>{ const d=el("div","iv-tile static"); d.append(el("b",null,String(n)), el("span",null,s)); t.append(d); };
  tl(p.orders,"orders ready to ship"); tl(p.rows.reduce((a,r)=>a+r.qty,0),"units to pull"); tl(p.rows.length,"different items"); if(noLoc) tl(noLoc,"without a shelf location"); card.append(t);
  if(!p.rows.length){ card.append(el("p","hint","No orders are ready to ship right now.")); return; }
  card.append(rowOf(xBtn("Print pick list",()=>i30PickPrint(p),""), xBtn("Download CSV",()=>ivDownload("pick-list-"+new Date().toISOString().slice(0,10)+".csv",[["Shelf","SKU","Item","Qty","Orders"]].concat(p.rows.map(r=>[r.loc,r.sku,r.name,r.qty,r.orders.join(" ")]))))));
  if(noLoc) card.append(el("p","hint","Items without a shelf location are at the end. Give them one in the item's Settings (Stock status > No shelf location lists them)."));
  const tb=el("div","i29-t i30-pick"); tb.append(i29Tr(["Item","Shelf","Qty","SKU","Orders"],true));
  p.rows.forEach(r=>tb.append(i29Tr([r.name, r.loc||"–", String(r.qty), r.sku, r.orders.join(", ")])));
  card.append(tb);
}
function i30PickPrint(p){
  const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const html="<!doctype html><title>Pick list</title><style>body{font:12px system-ui;margin:16px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:5px 6px;text-align:left;vertical-align:top}td.q{font-weight:700;font-size:15px;text-align:center}td.b{width:26px}</style><h2>Pick list · "+esc(new Date().toLocaleString())+" · "+p.orders+" orders</h2><table><tr><th></th><th>Shelf</th><th>Qty</th><th>Item</th><th>SKU</th><th>Orders</th></tr>"+p.rows.map(r=>"<tr><td class=b></td><td>"+esc(r.loc)+"</td><td class=q>"+esc(r.qty)+"</td><td>"+esc(r.name)+"</td><td>"+esc(r.sku)+"</td><td>"+esc(r.orders.join(", "))+"</td></tr>").join("")+"</table><script>print()<\/script>";
  const w=window.open("","_blank"); if(w){ w.document.write(html); w.document.close(); } else MC.toast("The browser blocked the print window. Use Download CSV.","bad");
}
// ----- shelf labels -----
const i30LabelOf=r=>({vid:r.vid, sku:r.sku||r.sqSku||"", n:r.name, o:"SHELF "+r.cfg.loc+(r.opt?" · "+r.opt:"")});
function i30PrintShelf(rows){ rows=rows.filter(r=>r.cfg&&r.cfg.loc&&(r.sku||r.sqSku)); if(!rows.length){ MC.toast("None of these have a shelf location yet","bad"); return; }
  if(rows.length>1 && !confirm("Print "+rows.length+" shelf label"+(rows.length===1?"":"s")+" (in shelf order)?")) return;
  rows=rows.slice().sort((a,b)=>i30Cmp(a.cfg.loc,b.cfg.loc)); MC.printItems(rows.map(r=>[i30LabelOf(r),1])); MC.toast("Printing "+rows.length+" shelf label"+(rows.length===1?"":"s"),"ok"); }
const _i29Settings30=i29Settings;
i29Settings=function(r){ const x=_i29Settings30.apply(this, arguments);
  try{ if(r.cfg&&r.cfg.loc&&(r.sku||r.sqSku)){ const ms=document.querySelectorAll(".mc-modal-open"); const m=ms.length&&ms[ms.length-1]; const g=m&&m.querySelector(".i29-grid"); if(g) g.after(rowOf(xBtn("Print shelf label · "+r.cfg.loc,()=>i30PrintShelf([r])))); } }catch(e){}
  return x; };
IV_ST.push(["noloc","No shelf location"]);
const _ivExtraOk30=ivExtraOk;
ivExtraOk=function(r){ if(IV.fst!=="noloc") return _ivExtraOk30.apply(this, arguments); IV.fst="any"; try{ return _ivExtraOk30.apply(this, arguments) && r.kind!=="sup" && !r.combo && !(r.cfg&&r.cfg.loc); } finally{ IV.fst="noloc"; } };
const _renderInv30=renderInv;
renderInv=function(v){
  _renderInv30.apply(this, arguments);
  try{ const fb=v.querySelector(".iv-card .iv-filt"); if(!fb || IV.count || !IV.data || I29_SECS.has(IV.sec) || IV.sec==="price" || IV.sec==="sup") return;
    const shown=(typeof ivFiltered28==="function"?ivFiltered28():[]).filter(r=>r.cfg&&r.cfg.loc);
    if(shown.length) fb.append(xBtn("Shelf labels for "+shown.length+" shown…",()=>i30PrintShelf(shown))); }catch(e){}
};
// Pack screen: where to find it
const _stockBadge30=stockBadge;
stockBadge=function(skus){ const t=_stockBadge30.apply(this, arguments);
  try{ const loc=i30Loc(skus); if(t && loc){ const s=el("span","tag i30-loc","Shelf "+loc); const w=el("span","i30-wrap"); w.append(t, s); return w; } }catch(e){}
  return t; };
(function(){ const st=document.createElement("style"); st.textContent=".i30-held{background:#fff3cd;color:#664d03}.i30-warn{color:#b42318}.i30-wrap{display:inline-flex;gap:6px;flex-wrap:wrap;align-items:center}.i30-loc{font-weight:700}.i29-chk{display:block;margin:10px 0;font-size:13.5px}.i29-x{max-width:150px}.i29-soon{opacity:.95}"; document.head.append(st); })();
/* ---------- Phase 30 end ---------- */

/* Phase 32 (Patrick, Dec 21: adding a box zeroed every box count): the supply editors open on a fresh copy of the
   saved list, never on what this page happened to have. The server also keeps saved counts unless one was edited. */
(function(){ const fresh=f=>function(){ const a=arguments, go=()=>f.apply(this,a); try{ return loadSupplies().then(go,go); }catch(e){ return go(); } };
  if(typeof editBoxes==="function") editBoxes=fresh(editBoxes);
  if(typeof editSuppliesPkg==="function") editSuppliesPkg=fresh(editSuppliesPkg);
  if(typeof editSupplies==="function") editSupplies=fresh(editSupplies); })();

/* Phase 33 (Patrick, Dec 21): on the Orders list, a click anywhere off the order panel closes it (Esc still works).
   Clicking another order row switches the panel to that order. Dialogs, the PIN screen and the bottom bars don't
   close it. The close waits until the click itself has been handled. */
document.addEventListener("click", e=>{ try{
  if(typeof G==="undefined" || !G.open || typeof closeDrawer!=="function") return;
  const t=e.target; if(!t || !t.closest || !document.contains(t)) return;
  if(t.closest(".g-drawer,.g-row,.mc-modal-open,.pinov,.dock,.nav15,[role=dialog]")) return;
  const sid=G.open; setTimeout(()=>{ if(G.open===sid && !document.querySelector(".mc-modal-open")) closeDrawer(); },0);
}catch(err){} }, true);

/* Phase 33 (Patrick, Dec 21): "it's really annoying that there's a pop up every single time you ship something...
   it should just have a little warning indicator [left of Print station] that you can click on that has a pop up that
   shows all the things you should be worried about." Low supplies no longer pop up after each label: a small ⚠ badge
   in the header shows how many, and a click lists them. A label that fails to buy still shows right away. */
const WARN33={low:[]};
function warn33Paint(){ try{
  let b=document.getElementById("warnBadge"); const n=WARN33.low.length;
  if(!n){ if(b) b.remove(); return; }
  if(!b){ b=el("button"); b.id="warnBadge"; b.type="button"; b.onclick=warn33Open;
    b.style.cssText="font:700 12px Inter,system-ui,sans-serif;padding:5px 9px;border-radius:999px;white-space:nowrap;cursor:pointer;border:0;background:#b7791f;color:#fff"; }
  const host=document.querySelector(".hdr-r")||document.querySelector("header .top-in")||document.body;
  if(b.parentNode!==host || host.firstChild!==b) host.prepend(b); /* leftmost: just left of Print station */
  b.textContent="⚠ "+n; b.title=n+" supply item"+(n===1?"":"s")+" running low. Click to see the list."; b.setAttribute("aria-label",b.title);
}catch(e){} }
function warn33Low(list){ WARN33.low=(Array.isArray(list)?list:[]).map(x=>({name:String(x.name||""), count:Math.round((+x.count||0)*10)/10})); warn33Paint(); }
function warn33Sup(){ if(typeof SUP!=="undefined" && Array.isArray(SUP.items)) warn33Low(SUP.items.filter(it=>it.low && it.count<=it.low)); }
function warn33Open(){
  const m=modal("Things to look at", 520); const box=m.box, close=m.close;
  box.append(el("p","hint","Supplies at or below their warning level. Counts come down with each label."));
  if(!WARN33.low.length) box.append(el("p",null,"Nothing right now."));
  WARN33.low.forEach(x=>{ const r=el("div","bt-row"); r.style.cssText="grid-template-columns:1fr auto;cursor:default"; r.append(el("b",null,x.name), el("span",null,x.count+" left")); box.append(r); });
  const go=el("button","btn","Open Inventory"); go.type="button"; go.onclick=()=>{ close(); try{ setMode("batch"); BT.view="inv"; IV.sec="sup"; renderBoard(); }catch(e){} };
  box.append(rowOf(go, cancelBtn(close)));
}
if(typeof loadSupplies==="function"){ const _ls33=loadSupplies; loadSupplies=function(){ const p=_ls33.apply(this,arguments); try{ if(p && p.then) p.then(warn33Sup,()=>{}); }catch(e){} return p; }; }
setTimeout(()=>{ try{ if(typeof PIN!=="undefined" && PIN && typeof SUP!=="undefined" && !SUP.items) loadSupplies(); else warn33Sup(); }catch(e){} }, 4000);
