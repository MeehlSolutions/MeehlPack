/* ---------- Phase 7: ShipStation-style Orders grid, side panel, per-order pick lists and packing slips ---------- */
const GCOLS={
  num:    {t:"Order #",      w:96,  sort:x=>{ const n=parseInt(String(x.number).replace(/\D/g,""),10); return isNaN(n)?String(x.number):n; }},
  age:    {t:"Age",          w:70,  sort:x=>-ageH(x)},
  date:   {t:"Order date",   w:110, sort:x=>x.order_date||x.created||""},
  cust:   {t:"Customer",     w:170, sort:x=>norm(x.ship_to&&x.ship_to.name)},
  shipto: {t:"Ship to",      w:160, sort:x=>norm([x.ship_to&&x.ship_to.country, x.ship_to&&x.ship_to.state, x.ship_to&&x.ship_to.city].join(" "))},
  items:  {t:"Items",        w:300, sort:x=>norm(x.items.map(i=>gItemName(i)).join(" "))},
  skus:   {t:"SKUs",         w:180, sort:x=>norm(x.items.map(i=>i.sku).join(" "))},
  qty:    {t:"Qty",          w:56,  sort:x=>x.items.reduce((a,i)=>a+(i.qty||1),0)},
  service:{t:"Service paid", w:170, sort:x=>norm(x.requested)},
  paid:   {t:"Shipping $",   w:90,  sort:x=>+x.shipping_paid||0},
  total:  {t:"Order total",  w:96,  sort:x=>+x.total||0},
  stock:  {t:"Stock",        w:110, sort:x=>({ready:0,untracked:1,back:2}[orderStock(x)]??3)},
  tags:   {t:"Tags",         w:220, sort:x=>(x.hold?0:1)},
  box:    {t:"Box / batch",  w:200, sort:x=>batchInfo(x).pk?0:1},
  weight: {t:"Weight",       w:80,  sort:x=>gWeight(x)},
  notes:  {t:"Notes",        w:200, sort:x=>norm(x.notes)},
  email:  {t:"Email",        w:180, sort:x=>norm(x.ship_to&&x.ship_to.email)},
};
const GDEF=["num","age","cust","shipto","items","qty","service","stock","tags","box"];
const G={cols:null, sortK:store.get("gridSort")||"age", sortDir:+(store.get("gridDir")||1), age:store.get("gridAge")||"", open:null};
function gLoadCols(){ try{ const c=JSON.parse(store.get("gridCols")); if(Array.isArray(c) && c.length) return c.filter(x=>GCOLS[x.k]); }catch(e){} return GDEF.map(k=>({k, w:GCOLS[k].w})); }
function gSaveCols(){ store.set("gridCols", JSON.stringify(G.cols)); }
G.cols=gLoadCols();
function gItemName(i){ const k=itemSku(i); return CAT.i[k] ? itemName(k)+(itemOpt(k)?" · "+itemOpt(k):"") : (i.name||i.sku); }
function gWeight(x){ return (x.packages||[]).reduce((a,p)=>a+(+p.weight_oz||0),0); }
function gAgeOk(x){ const k=G.age; if(!k) return true; const h=ageH(x);
  if(k==="late") return typeof isLate==="function" ? isLate(x) : h>48;
  if(k==="today") return (x.order_date||x.created||"").slice(0,10)>=todayYmd() || h<24;
  if(k==="week") return h>=24*7; return true; }
function gList(){
  const base=boardList().filter(gAgeOk).filter(x=>!(G.hideBO && orderStock(x)==="back")); const c=GCOLS[G.sortK]; if(!c) return base;
  const d=G.sortDir; return base.slice().sort((a,b)=>{ const A=c.sort(a), B=c.sort(b); return (A<B?-1:A>B?1:0)*d || ageH(b)-ageH(a); });
}
function gCell(k, x){
  const st=x.ship_to||{}; const td=el("div","g-c");
  if(k==="num"){ td.append(el("b",null,"#"+x.number)); }
  else if(k==="age"){ const late=typeof isLate==="function"?isLate(x):ageH(x)>48; td.append(el("span","bt-age"+(late?" late":""), ageTxt(x.order_date||x.created))); }
  else if(k==="date"){ td.textContent=new Date(x.order_date||x.created).toLocaleDateString(undefined,{month:"numeric",day:"numeric",year:"2-digit"}); }
  else if(k==="cust"){ td.append(el("div",null,st.name||"")); if(st.company) td.append(el("div","bt-sub",st.company)); }
  else if(k==="shipto"){ td.textContent=[st.city, st.state, st.country&&st.country!=="US"?st.country:""].filter(Boolean).join(", "); }
  else if(k==="items"){ if(x.items.length===1) td.textContent=gItemName(x.items[0]); else { td.append(el("div",null,x.items.length+" items")); td.append(el("div","bt-sub",x.items.map(i=>(i.qty>1?i.qty+"× ":"")+gItemName(i)).join(", "))); } td.title=x.items.map(i=>i.qty+" × "+gItemName(i)).join("\n"); }
  else if(k==="skus"){ td.className+=" mono"; td.textContent=x.items.map(i=>i.sku).join(", "); }
  else if(k==="qty"){ td.textContent=String(x.items.reduce((a,i)=>a+(i.qty||1),0)); td.style.textAlign="center"; }
  else if(k==="service"){ td.textContent=x.requested||""; }
  else if(k==="paid"){ td.textContent=x.shipping_paid?money2(x.shipping_paid):""; td.style.textAlign="right"; }
  else if(k==="total"){ td.textContent=x.total?money2(x.total):""; td.style.textAlign="right"; }
  else if(k==="stock"){ const os=orderStock(x); td.append(os==="ready"?el("span","tag ok","In stock"):os==="back"?el("span","tag warn","Backorder"):os==="untracked"?el("span","tag","Not tracked"):el("span","bt-sub","…")); }
  else if(k==="tags"){ const t=el("div","qtags"); if(x.hold) t.append(el("span","tag","On hold")); if(x.international) t.append(typeof invTag==="function"?invTag(x):el("span","tag warn","International"));
    if(x.notes) t.append(el("span","tag warn","📝 Note")); if(x.gift) t.append(el("span","tag warn","🎁 Gift")); if(x.ins_mark) t.append(el("span","tag ok","🛡 Insure "+money2(x.ins_mark)));
    if(typeof mates==="function"){ const m=mates(x); if(m.length) t.append(el("span","tag","Same address as "+m.map(y=>"#"+y.number).join(", "))); }
    if(typeof addrIssues==="function"){ const ai=addrIssues(x.ship_to, x.international); if(ai.length) t.append(el("span","tag "+(ai.some(a=>a.bad)?"bad":"warn"),"⚠ "+ai.map(a=>a.t).join("; "))); }
    if(typeof isLate==="function" && isLate(x)) t.append(el("span","tag bad","Late"));
    if(typeof custTagEls==="function") custTagEls(x).forEach(e=>t.append(e));
    td.append(t); }
  else if(k==="box"){ const info=batchInfo(x); td.append(el("span", info.pk?"bt-ok":"bt-sub", info.pk?"✓ "+pkTxt(info.pk):info.loose?"Pick box in batch":info.why)); }
  else if(k==="weight"){ const w=gWeight(x); td.textContent=w?MC.fmtOz(w):""; }
  else if(k==="notes"){ td.textContent=x.notes||""; td.className+=" bt-note"; }
  else if(k==="email"){ td.textContent=st.email||""; }
  return td;
}
function gTemplate(){ return "36px "+G.cols.map(c=>Math.max(40,c.w|0)+"px").join(" "); }

function renderGrid(v){
  v.classList.add("g-wrap"); const hadFocus=document.activeElement && document.activeElement.id==="gSearch";
  const c=el("div","card g-card"); v.append(c);
  if(!PIN){ const u=el("button","btn","Unlock with the PIN"); u.onclick=()=>askPin().then(()=>{ loadQueue(); loadStock(); loadProfiles(); }); c.append(u); return; }
  // ---- sub tabs: open orders | shipped batches ----
  G.sub=G.sub||"open";
  const subs=el("div","g-subs");
  [["open","Open orders"+(Q.list.length?" ("+Q.list.length+")":"")],["batches","Batches"+(BT.batches.length?" ("+BT.batches.length+")":"")]].forEach(([k,t])=>{ const b=el("button","btn sm "+(G.sub===k?"":"ghost"),t); b.type="button"; b.onclick=()=>{ G.sub=k; renderBoard(); }; subs.append(b); });
  c.append(subs);
  if(G.sub==="batches"){
    if(!BT.batches.length) c.append(el("p","hint","No batches yet. Batches you ship from Open orders show up here, with reprint, void and return labels."));
    else { const w=el("div"); w.style.cssText="display:grid;gap:10px;margin-top:10px"; BT.batches.forEach(b=>w.append(batchCard(b,false))); c.append(w); }
    return;
  }
  // ---- toolbar ----
  const tb=el("div","g-tools");
  const s=el("input","txt g-search"); s.placeholder="Search name, order #, SKU, product"; s.value=BT.q; s.id="gSearch";
  s.oninput=()=>{ BT.q=s.value; draw(); };
  const mkSel=(label, opts, val, on)=>{ const w=el("label","g-f"); w.append(el("span",null,label)); const sel=el("select","bt-sel sm"); opts.forEach(([v2,t])=>sel.append(new Option(t,v2))); sel.value=val; sel.onchange=()=>on(sel.value); w.append(sel); return w; };
  const stOpts=QKINDS.map(([k,t])=>[k, k==="all"?"All open":t]);
  const prods=new Map(); for(const x of Q.list) for(const i of x.items){ const k=itemSku(i); const e=prods.get(k)||{n:gItemName(i), c:0}; e.c++; prods.set(k,e); }
  const pOpts=[["","All products"]].concat([...prods].sort((a,b)=>b[1].c-a[1].c).map(([k,e])=>[k, e.n+" ("+e.c+")"]));
  tb.append(s,
    mkSel("Status", stOpts, Q.kind, v2=>{ Q.kind=v2; store.set("qKind",v2); renderQueue(); renderBoard(); }),
    mkSel("Product", pOpts, BT.sku, v2=>{ BT.sku=v2; draw(); }),
    mkSel("Age", [["","Any age"],["today","Today"],["late","Late (2+ business days)"],["week","Older than 7 days"]], G.age, v2=>{ G.age=v2; store.set("gridAge",v2); draw(); }));
  const only=el("label","bt-chk"); const oc=el("input"); oc.type="checkbox"; oc.checked=BT.only; oc.onchange=()=>{ BT.only=oc.checked; draw(); }; only.append(oc, el("span",null,"Batch-ready only"));
  const colsB=el("button","btn ghost sm","Columns"); colsB.type="button"; colsB.onclick=openColumns;
  const rf=el("button","btn ghost sm",Q.loading?"Loading…":"Refresh"); rf.type="button"; rf.onclick=()=>loadQueue();
  const hb=el("label","bt-chk"); const hc=el("input"); hc.type="checkbox"; hc.checked=!!G.hideBO; hc.onchange=()=>{ G.hideBO=hc.checked; store.set("gridHideBO",hc.checked?"1":""); draw(); }; hb.append(hc, el("span",null,"Hide backorders"));
  tb.append(only, hb, el("span","g-sp"), colsB, rf);
  c.append(tb);
  const more=el("div","bt-quick g-more"); more.append(el("span","bt-sub","More:"));
  const pf=el("button","btn ghost sm","Pre-boxed products…"); pf.type="button"; pf.onclick=openProfiles; more.append(pf);
  c.append(more);
  if(Q.err) c.append(el("div","err",Q.err));
  const perr=profiles().errs; if(perr.length) c.append(el("div","err","Pre-boxed list has lines I can't read: "+perr.join(" | ")));
  const count=el("div","g-count"); c.append(count);
  const scroller=el("div","g-scroll"); c.append(scroller);
  const bar=el("div","bt-bar g-bar"); v.append(bar);
  function header(list){
    const h=el("div","g-row g-h"); h.style.gridTemplateColumns=gTemplate();
    const ha=el("input"); ha.type="checkbox"; ha.setAttribute("aria-label","Tick all shown"); const selectable=list.filter(x=>!x.hold);
    ha.checked=selectable.length>0 && selectable.every(x=>BT.sel.has(x.shipment_id)); ha.onchange=()=>{ selectable.forEach(x=>boardToggle(x,ha.checked)); draw(); };
    const hc=el("div","g-c"); hc.append(ha); h.append(hc);
    G.cols.forEach((col,ci)=>{
      const d=GCOLS[col.k]; const cell=el("div","g-c g-hc"+(G.sortK===col.k?" on":""));
      const b=el("button",null,d.t+(G.sortK===col.k?(G.sortDir>0?" ▲":" ▼"):"")); b.type="button"; b.title="Sort by "+d.t;
      b.onclick=()=>{ if(G.sortK===col.k) G.sortDir=-G.sortDir; else { G.sortK=col.k; G.sortDir=1; } store.set("gridSort",G.sortK); store.set("gridDir",String(G.sortDir)); draw(); };
      const rz=el("span","g-rz"); rz.title="Drag to resize";
      rz.onmousedown=e=>{ e.preventDefault(); const x0=e.clientX, w0=col.w; const mv=ev=>{ col.w=Math.max(40, w0+ev.clientX-x0); scroller.querySelectorAll(".g-row").forEach(r=>r.style.gridTemplateColumns=gTemplate()); };
        const up=()=>{ document.removeEventListener("mousemove",mv); document.removeEventListener("mouseup",up); gSaveCols(); }; document.addEventListener("mousemove",mv); document.addEventListener("mouseup",up); };
      cell.append(b, rz); h.append(cell);
    });
    return h;
  }
  function draw(){
    scroller.textContent="";
    const list=gList();
    count.textContent=list.length+" of "+Q.list.length+" open orders"+(BT.sel.size?" · "+BT.sel.size+" ticked":"");
    scroller.append(header(list));
    if(Q.loading && !Q.list.length) scroller.append(el("p","hint","Loading orders…"));
    else if(!list.length) scroller.append(el("p","hint","No orders match."));
    list.forEach((x,idx)=>{
      const on=BT.sel.has(x.shipment_id);
      const r=el("div","g-row"+(on?" on":"")+(x.hold?" held":"")+(G.open===x.shipment_id?" open":"")); r.style.gridTemplateColumns=gTemplate(); r.dataset.sid=x.shipment_id;
      const cb=el("input"); cb.type="checkbox"; cb.checked=on; cb.disabled=!!x.hold; cb.setAttribute("aria-label","Tick order "+x.number);
      cb.onclick=e=>{ e.stopPropagation(); if(e.shiftKey && BT.lastIdx!=null){ const [a,b]=[Math.min(BT.lastIdx,idx),Math.max(BT.lastIdx,idx)]; for(let i=a;i<=b;i++) boardToggle(list[i], cb.checked); } else boardToggle(x, cb.checked); BT.lastIdx=idx; draw(); };
      const cc=el("div","g-c"); cc.append(cb); cc.onclick=e=>{ if(e.target!==cb && !x.hold){ cb.checked=!cb.checked; cb.onclick(e); } e.stopPropagation(); }; r.append(cc);
      G.cols.forEach(col=>r.append(gCell(col.k, x)));
      r.onclick=()=>openDrawer(x);
      r.title="Click to open and pack #"+x.number;
      scroller.append(r);
    });
    drawBar();
  }
  function drawBar(){
    bar.textContent="";
    const sel=selOrders(); const rdy=sel.filter(btCan);
    bar.append(el("div","bt-count", sel.length? sel.length+" ticked · "+rdy.length+" can batch" : "Tick orders for pick lists, packing slips or a batch. Click a row to pack it."));
    const mk=(t,fn,cls,dis)=>{ const b=el("button","btn "+(cls||"ghost"),t); b.type="button"; b.disabled=!!dis; if(dis) b.classList.add("off"); b.onclick=fn; bar.append(b); return b; };
    mk("Pick lists, 1 per order ("+sel.length+")", ()=>printPickEach(sel), "ghost", !sel.length);
    mk("Combined pick list", ()=>openPick(sel), "ghost", !sel.length);
    mk("Packing slips ("+sel.length+")", ()=>printSlips(sel), "ghost", !sel.length);
    mk("Ship batch ("+rdy.length+")", ()=>openBatch(sel), "", !rdy.length);
    if(typeof boMarkBtn==="function") boMarkBtn(sel, mk, draw);
    if(sel.length) mk("Clear", ()=>{ BT.sel.clear(); draw(); }, "ghost sm");
  }
  draw();
  if(hadFocus){ s.focus(); try{ s.setSelectionRange(s.value.length,s.value.length); }catch(e){} }
  else if(document.activeElement===document.body) setTimeout(()=>$("scanInput").focus(),0);
}
function openColumns(){
  const m=modal("Columns", 520);
  m.box.append(el("p","hint","Tick the columns to show and use the arrows to order them. Drag a header's right edge on the grid to resize. Saved on this computer."));
  let order=G.cols.map(c=>c.k).concat(Object.keys(GCOLS).filter(k=>!G.cols.some(c=>c.k===k)));
  const on=new Set(G.cols.map(c=>c.k)); const widths=Object.fromEntries(G.cols.map(c=>[c.k,c.w]));
  const list=el("div","g-colist"); m.box.append(list);
  const draw=()=>{ list.textContent=""; order.forEach((k,i)=>{ const r=el("div","g-colrow"); const cb=el("input"); cb.type="checkbox"; cb.checked=on.has(k); cb.id="gc_"+k; cb.onchange=()=>{ cb.checked?on.add(k):on.delete(k); };
    const lb=el("label",null,GCOLS[k].t); lb.htmlFor=cb.id;
    const up=el("button","btn ghost sm","↑"); up.type="button"; up.disabled=i===0; up.setAttribute("aria-label","Move "+GCOLS[k].t+" up"); up.onclick=()=>{ [order[i-1],order[i]]=[order[i],order[i-1]]; draw(); };
    const dn=el("button","btn ghost sm","↓"); dn.type="button"; dn.disabled=i===order.length-1; dn.setAttribute("aria-label","Move "+GCOLS[k].t+" down"); dn.onclick=()=>{ [order[i+1],order[i]]=[order[i],order[i+1]]; draw(); };
    r.append(cb, lb, up, dn); list.append(r); }); };
  draw();
  const save=el("button","btn","Save"); save.type="button"; save.onclick=()=>{ const cols=order.filter(k=>on.has(k)).map(k=>({k, w:widths[k]||GCOLS[k].w})); if(!cols.length) return MC.toast("Pick at least one column","bad"); G.cols=cols; gSaveCols(); m.close(); renderBoard(); };
  const rs=el("button","btn ghost","Reset to default"); rs.type="button"; rs.onclick=()=>{ G.cols=GDEF.map(k=>({k, w:GCOLS[k].w})); gSaveCols(); m.close(); renderBoard(); };
  m.box.append(rowOf(save, rs, cancelBtn(m.close)));
}
async function pdfPrint(doc){ const bytes=await doc.save(); await MC.printShipPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength)); }
async function printPickEach(orders){
  if(!orders.length) return;
  try{ const L=await pdfLib(); const doc=await L.PDFDocument.create();
    for(const x of orders){ const lines=x.items.map(i=>({sku:i.sku, qty:i.qty, name:i.name}));
      const rows=(typeof applyPrepacks==="function"?applyPrepacks(buildRows(lines)):buildRows(lines));
      rows.sort((a,b)=>(a.np-b.np)||(a.unknown?1:0)-(b.unknown?1:0)||rowName(a).localeCompare(rowName(b)));
      await printPickList({orders:[x], rows, at:new Date()}, doc); }
    await pdfPrint(doc); MC.toast("Printing "+orders.length+" pick list"+(orders.length===1?"":"s"),"ok");
  }catch(e){ MC.toast("Pick lists didn't print: "+errMsg(e),"bad"); }
}
async function printSlips(orders){
  if(!orders.length) return;
  try{ const L=await pdfLib(); const doc=await L.PDFDocument.create(); for(const x of orders) await addPackingSlip(doc, x); await pdfPrint(doc);
    MC.toast("Printing "+orders.length+" packing slip"+(orders.length===1?"":"s"),"ok"); }
  catch(e){ MC.toast("Packing slips didn't print: "+errMsg(e),"bad"); }
}

// batch screen: packing slips without labels
const _renderBoard7=renderBoard;
renderBoard=function(){ _renderBoard7(); if(mode==="batch" && BT.view==="batch" && BT.rows && BT.rows.length){ const v=$("batchView"); const bar=v && v.querySelector(".bt-bar");
  if(bar && !bar.querySelector(".g-slips")){ const b=el("button","btn ghost g-slips","Packing slips only ("+BT.rows.filter(r=>r.on!==false).length+")"); b.type="button"; b.title="Print packing slips for these orders without buying labels"; b.onclick=()=>printSlips([].concat(...BT.rows.filter(r=>r.on!==false).map(r=>[r.x].concat(r.also||[])))); bar.prepend(b); } } };
// ---- side panel: pack one order without leaving the grid ----
let DRAWER=null;
function openDrawer(x){
  if(!DRAWER){
    const d=el("aside","g-drawer"); d.setAttribute("aria-label","Order panel");
    const h=el("div","g-dh"); const t=el("div","order-no sm"); t.id="gdTitle";
    const acts=el("div","bt-pk");
    const slip=el("button","btn ghost sm","Packing slip"); slip.type="button"; slip.onclick=()=>{ const o=Q.list.find(y=>y.shipment_id===G.open); if(o) printSlips([o]); };
    const pk=el("button","btn ghost sm","Pick list"); pk.type="button"; pk.onclick=()=>{ const o=Q.list.find(y=>y.shipment_id===G.open); if(o) printPickEach([o]); };
    const full=el("button","btn ghost sm","Open in Pack tab"); full.type="button"; full.title="open-pack"; full.onclick=()=>{ const sid=G.open; closeDrawer(true); setMode("pick"); };
    const cl=el("button","btn ghost sm","✕ Close (Esc)"); cl.type="button"; cl.onclick=()=>closeDrawer();
    acts.append(slip, pk, full, cl); h.append(t, acts); d.append(h);
    const body=el("div","g-db"); d.append(body);
    document.body.append(d); DRAWER={d, body, home:$("orderView").parentNode, next:$("orderView").nextSibling};
  }
  const ov=$("orderView"), sv=$("shipView");
  DRAWER.body.append(ov, sv); ov.hidden=false; sv.hidden=false;
  DRAWER.d.classList.add("show"); document.body.classList.add("drawer-on");
  G.open=x.shipment_id; $("gdTitle").textContent="#"+x.number+"  "+((x.ship_to&&x.ship_to.name)||"");
  pendingSid=x.shipment_id; $("orderInput").value=x.number; G.inLoad=true; try{ loadOrder(); } finally { G.inLoad=false; }
  document.querySelectorAll(".g-row.open").forEach(r=>r.classList.remove("open"));
  const row=document.querySelector('.g-row[data-sid="'+x.shipment_id+'"]'); if(row) row.classList.add("open");
  setTimeout(()=>$("scanInput").focus(),50);
}
function closeDrawer(keepOrder){
  if(!DRAWER || !G.open) return;
  const ov=$("orderView"), sv=$("shipView"); const wc=$("workCol"); const ref=$("idView");
  wc.insertBefore(ov, ref); wc.insertBefore(sv, ref.nextSibling);
  ov.hidden=sv.hidden=(mode!=="pick" && !keepOrder);
  DRAWER.d.classList.remove("show"); document.body.classList.remove("drawer-on"); G.open=null;
  if(!keepOrder){ order=null; SH=null; renderOrder(); renderShip(); }
  if(mode==="batch") renderBoard();
}
// scans go to the open order while the panel is up
const _boardScan7=boardScan;
boardScan=function(code){
  if(G.open && BT.view==="list"){ const c=String(code).trim().replace(/^#/,""); const other=Q.list.find(y=>String(y.number)===c && y.shipment_id!==G.open);
    if(other) return openDrawer(other);
    mode="pick"; try{ handleScan(code); } finally { mode="batch"; } return; }
  return _boardScan7(code);
};
// "Next label" in the panel opens the next order in the grid
const _nextOrder7=nextOrder;
nextOrder=function(){
  if(!G.open) return _nextOrder7();
  const list=gList().filter(y=>!y.hold); const i=list.findIndex(y=>y.shipment_id===G.open);
  const nx=list.slice(i+1).find(y=>y.status==="pending"||!y.status) ; if(nx){ loadQueue(); openDrawer(nx); } else { closeDrawer(); loadQueue(); }
};
document.addEventListener("keydown", e=>{ if(e.key==="Escape" && G.open && !document.querySelector(".mc-modal-open")){ e.preventDefault(); e.stopImmediatePropagation(); closeDrawer(); } }, true);
const _setMode7=setMode;
setMode=function(m){ if(G.inLoad && m==="pick") return; if(G.open) closeDrawer(m==="pick"); return _setMode7(m); };
(function(){ const s=document.createElement("style"); s.textContent=
  "#batchView.g-wrap{min-width:0;max-width:100%}.g-card{padding:12px;min-width:0;max-width:100%;overflow:hidden}.g-bar{flex-wrap:wrap}.g-tools{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.g-search{flex:1 1 220px;min-width:200px;font:500 15px var(--f-body)!important;padding:9px 12px!important}"+
  ".g-f{display:inline-flex;flex-direction:column;gap:2px;font:600 10.5px var(--f-body);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}.g-f select{min-width:140px;max-width:260px;text-transform:none;letter-spacing:0}.g-sp{flex:1}"+
  ".g-more{margin:8px 0 4px;align-items:center}.g-count{font:600 12.5px var(--f-body);color:var(--muted);margin:6px 2px}"+
  ".g-scroll{overflow:auto;max-height:calc(100vh - 330px);border:1px solid var(--line);border-radius:10px}"+
  ".g-row{display:grid;align-items:center;border-top:1px solid var(--line);font-size:13.5px;cursor:pointer;min-width:max-content}"+
  ".g-row:hover{background:var(--surface-2)}.g-row.on{background:var(--ok-bg)}.g-row.open{outline:2px solid var(--brand);outline-offset:-2px}.g-row.held{opacity:.55}"+
  ".g-c{padding:7px 8px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.g-c .bt-sub{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.g-c .qtags{flex-wrap:nowrap}"+
  ".g-c input[type=checkbox]{width:18px;height:18px;accent-color:var(--ok)}"+
  ".g-h{position:sticky;top:0;z-index:2;background:var(--surface-2);border-top:0;cursor:default}.g-hc{position:relative;padding:0}"+
  ".g-hc button{all:unset;cursor:pointer;display:block;padding:9px 8px;font:700 11px var(--f-body);letter-spacing:.06em;text-transform:uppercase;color:var(--muted);width:100%;box-sizing:border-box}.g-hc.on button{color:var(--ink)}"+
  ".g-rz{position:absolute;right:0;top:4px;bottom:4px;width:7px;cursor:col-resize;border-right:2px solid var(--line)}.g-rz:hover{border-color:var(--brand)}"+
  ".g-bar{bottom:120px}.g-colist{display:grid;gap:4px;max-height:55vh;overflow:auto}.g-colrow{display:grid;grid-template-columns:24px 1fr auto auto;gap:8px;align-items:center;padding:4px 0;border-top:1px solid var(--line)}"+
  ".g-drawer{position:fixed;top:64px;right:0;bottom:118px;width:min(620px,48vw);z-index:8;background:var(--bg);border-left:1px solid var(--line);box-shadow:-10px 0 30px rgba(0,0,0,.15);transform:translateX(105%);transition:transform .18s;display:flex;flex-direction:column}"+
  ".g-drawer.show{transform:none}.g-dh{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:10px 12px;background:var(--surface);border-bottom:1px solid var(--line);flex-wrap:wrap}"+
  ".g-db{overflow:auto;padding:12px;display:grid;gap:12px;align-content:start}"+
  "body.drawer-on #batchView .g-card,body.drawer-on #batchView .g-bar{margin-right:min(620px,48vw)}"+
  "@media (prefers-reduced-motion:reduce){.g-drawer{transition:none}}";
  document.head.append(s); })();

G.hideBO=store.get("gridHideBO")==="1";
(function(){ const st=document.createElement("style"); st.textContent="body.wide main{max-width:none!important;padding-left:18px;padding-right:18px} body.wide .top-in, body.wide .dock-in{max-width:none} .g-subs{display:flex;gap:8px;margin-bottom:10px}"; document.head.append(st); })();
