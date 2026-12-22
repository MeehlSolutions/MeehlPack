/* ---------- Orders board: tick many orders, multi-order pick list, batch shipping ---------- */
// Ship profiles: store SKUs that ship pre-boxed. One line each: SKU = box name @ ounces (+ more boxes).
const DEF_PROFILES = [
  "# Pre-boxed products: one line per store SKU.",
  "# SKU = box name @ weight in oz (add + for each extra box)",
  "MS-TRK = Trickler box @ 80",
  "MS-TRK-CVR = Trickler box @ 80",
  "MS-TRK-STD = Trickler box @ 80 + Kit / small box @ 56",
  "MS-TRK-STD-CVR = Trickler box @ 80 + Kit / small box @ 56",
  "MS-TRK-ULT = Trickler box @ 80 + Kit / small box @ 56",
  "MS-TRK-ULT-CVR = Trickler box @ 80 + Kit / small box @ 56",
  "AND-FX123 = FX-123 box @ 160",
  "MS-KIT-ULT = Kit / small box @ 56",
  "MS-KIT-STD = Kit / small box @ 56",
  "MS-TRK-FX123 = Trickler box @ 80 + FX-123 box @ 160",
  "MS-TRK-FX123-CVR = Trickler box @ 80 + FX-123 box @ 160",
  "MS-TRK-STD-FX123 = Trickler box @ 80 + Kit / small box @ 56 + FX-123 box @ 160",
  "MS-TRK-STD-FX123-CVR = Trickler box @ 80 + Kit / small box @ 56 + FX-123 box @ 160",
  "MS-TRK-ULT-FX123 = Trickler box @ 80 + Kit / small box @ 56 + FX-123 box @ 160",
  "MS-TRK-ULT-FX123-CVR = Trickler box @ 80 + Kit / small box @ 56 + FX-123 box @ 160",
].join("\n");
let PROFILE_TEXT = store.get("shipProfiles") || DEF_PROFILES;
let PROFILES = null;
function parseProfiles(txt){
  const map=new Map(), errs=[];
  for(const raw of String(txt||"").split(/\r?\n/)){
    const line=raw.replace(/#.*/,"").trim(); if(!line) continue;
    const m=line.match(/^([^=]+)=(.+)$/); if(!m){ errs.push(raw.trim()); continue; }
    const sku=norm(m[1]); const pk=[]; let bad="";
    for(const part of m[2].split("+")){
      const q=part.match(/^\s*(?:(\d+)\s*[x×]\s+)?(.+?)\s*@\s*([\d.]+)\s*(oz|lb|lbs)?\s*$/i);
      if(!q){ bad=raw.trim(); break; }
      // the box presets on this PC first; the built-in sizes if a preset was renamed or deleted
      const box=BOXES.find(b=>norm(b.name)===norm(q[2])) || DEF_BOXES.find(b=>norm(b.name)===norm(q[2]));
      if(!box){ bad=raw.trim()+"  (no box preset called \""+q[2].trim()+"\")"; break; }
      const oz=+q[3]*(q[4]&&/^lb/i.test(q[4])?16:1);
      for(let i=0;i<(+q[1]||1);i++) pk.push({box:box.name, l:+box.l, w:+box.w, h:+box.h, oz});
    }
    if(bad) errs.push(bad); else if(pk.length) map.set(sku,pk);
  }
  return {map, errs};
}
function profiles(){ if(!PROFILES) PROFILES=parseProfiles(PROFILE_TEXT); return PROFILES; }
function loadProfiles(){ if(!PIN) return; apiJ("/api/profiles").then(r=>{ if(r.text){ PROFILE_TEXT=r.text; store.set("shipProfiles",r.text); PROFILES=null; if(mode==="batch") renderBoard(); } }).catch(()=>{}); }
const itemSku = it => resolve(it.sku) || norm(it.sku);


// Can this order go in a batch? -> {pk:[boxes]} or {why}
// orders someone confirmed are packed and on the shelf, even though they show as backordered
const boOk = x => !!(BT.okBO && BT.okBO.has(x.shipment_id));
function batchInfo(x){
  if(x.status && x.status!=="pending") return {why:"Already has a label"};
  if(x.hold) return {why:"On hold"};
  if(x.international) return {why:"International: ship it on its own"};
  if(!STK.size) return {why:"Checking stock…", wait:true};
  if(orderStock(x)==="back" && !boOk(x)) return {why:"Has a backorder item", bo:true};
  if(typeof addrIssues==="function"){ const bad=addrIssues(x.ship_to, x.international).filter(a=>a.bad); if(bad.length) return {why:"Address problem: "+bad.map(a=>a.t).join("; "), addr:true}; }
  const P=profiles().map, pk=[];
  for(const it of x.items||[]){
    const p=P.get(itemSku(it));
    if(!p) return {why:"Boxed at packing: "+(CAT.i[itemSku(it)]?itemName(itemSku(it)):it.name), loose:true};
    for(let i=0;i<(it.qty||1);i++) pk.push(...p.map(b=>({...b})));
  }
  if(!pk.length) return {why:"No items"};
  if(pk.length>10) return {why:"More than 10 boxes: ship it on its own"};
  return {pk};
}
// boxes from the packing setup, ignoring stock and address checks (null when an item has no pre-boxed entry)
function btBoxes(x){ const P=profiles().map, pk=[];
  for(const it of x.items||[]){ const p=P.get(itemSku(it)); if(!p) return null; for(let i=0;i<(it.qty||1);i++) pk.push(...p.map(b=>({...b}))); }
  return pk.length && pk.length<=10 ? pk : null; }
// What a ticked order becomes in a batch: {pk, setup, warn} or {why}. Any order can go in, except ones that already
// have a label, are on hold, or are international (customs). Backorders and address warnings ship with a warning.
function btRowInfo(x){
  if(x.status && x.status!=="pending") return {why:"Already has a label"};
  if(x.hold) return {why:"On hold"};
  if(x.international) return {why:"International: ship it on its own"};
  let i=batchInfo(x), warn="";
  if(!i.pk && (i.bo || i.addr)){ warn=i.addr?"":i.why; const b=btBoxes(x); i=b?{pk:b}:{loose:true}; }
  if(!i.pk && i.loose){ const B=BOXES.find(b=>b.name===store.get("btLastBox"))||BOXES[0]||{name:"Box",l:12,w:9,h:6}; return {pk:[{box:B.name,l:+B.l,w:+B.w,h:+B.h,oz:0}], setup:true, warn}; }
  return i.pk ? {pk:i.pk, warn} : {why:i.why, bo:i.bo};
}
const btCan = x => !!btRowInfo(x).pk;
const btNewRow = (x,i) => ({x, pk:i.pk, also:[], st:i.setup?"setup":"new", rate:null, rates:null, err:"", on:true, warn:i.warn||""});
const pkTxt = pk => { const by=new Map(); pk.forEach(b=>by.set(b.box,(by.get(b.box)||0)+1)); return [...by].map(([n,c])=>(c>1?c+" × ":"")+n).join(" + ")+" · "+MC.fmtOz(pk.reduce((a,b)=>a+b.oz,0)); };
const ageH = x => (Date.now()-new Date(x.order_date||x.created))/3600000;

const BT={sel:new Set(), q:"", only:false, sku:"", lastIdx:null, view:"list", rows:null, skip:[], busy:"", err:"", slips:store.get("btSlips")!=="0", pick:null, done:null, batches:[], voidAsk:null};

function boardList(){
  const f=norm(BT.q);
  return Q.list.filter(x=>qKindOk(x)
    && (!f || norm(x.number).includes(f) || norm(x.ship_to&&x.ship_to.name).includes(f) || x.items.some(i=>norm(i.sku).includes(f)||norm(i.name).includes(f)))
    && (!BT.sku || x.items.some(i=>itemSku(i)===BT.sku))
    && (!BT.only || batchInfo(x).pk));
}
function boardToggle(x, on){ if(x.hold) return; if(on===undefined) on=!BT.sel.has(x.shipment_id); on?BT.sel.add(x.shipment_id):BT.sel.delete(x.shipment_id); }
function selOrders(){ return Q.list.filter(x=>BT.sel.has(x.shipment_id)); }

function renderBoard(){
  const v=$("batchView"); if(!v) return; v.textContent="";
  if(BT.view==="pick") return renderPick(v);
  if(BT.view==="batch") return renderBatch(v);
  if(BT.view==="list" && typeof renderGrid==="function" && store.get("gridOld")!=="1") return renderGrid(v);
  const c=el("div","card bt"); v.append(c);
  const head=el("div","order-head");
  const l=el("div"); l.append(el("div","order-no sm","Open orders "), el("div","who","Tick orders, then make one pick list or ship them all as a batch. Scanning an order # ticks it. Pre-orders are left out."));
  const rf=el("button","btn ghost sm","Refresh"); rf.type="button"; rf.onclick=()=>loadQueue();
  head.append(l, rf); c.append(head);
  if(!PIN){ const u=el("button","btn","Unlock with the PIN"); u.onclick=()=>askPin().then(()=>{ loadQueue(); loadStock(); loadProfiles(); }); c.append(u); return; }
  // toolbar
  const tb=el("div","bt-tools");
  const s=el("input","txt"); s.placeholder="Search: name, #, SKU, product"; s.value=BT.q; s.style.font="500 15px var(--f-body)";
  s.oninput=()=>{ BT.q=s.value; drawRows(); };
  const prods=new Map(); for(const x of Q.list) for(const i of x.items){ const k=itemSku(i); const e=prods.get(k)||{n:CAT.i[k]?itemName(k)+(itemOpt(k)?" · "+itemOpt(k):""):i.name, c:0}; e.c++; prods.set(k,e); }
  const ps=el("select","bt-sel"); ps.append(new Option("All products","")); [...prods].sort((a,b)=>b[1].c-a[1].c).forEach(([k,e])=>ps.append(new Option(e.n+" ("+e.c+")",k))); ps.value=BT.sku;
  ps.onchange=()=>{ BT.sku=ps.value; drawRows(); };
  const only=el("label","bt-chk"); const oc=el("input"); oc.type="checkbox"; oc.checked=BT.only; oc.onchange=()=>{ BT.only=oc.checked; drawRows(); }; only.append(oc, el("span",null,"Batch-ready only"));
  tb.append(s, ps, only); c.append(tb);
  const chips=el("div","qchips"); c.append(chips);
  for(const [k,t] of QKINDS){ const b=el("button","qchip"+(Q.kind===k?" on":""),t); b.type="button"; b.onclick=()=>{ Q.kind=k; store.set("qKind",k); renderQueue(); renderBoard(); }; chips.append(b); }
  const qs=el("div","bt-quick"); c.append(qs);
  const ready=()=>boardList().filter(x=>batchInfo(x).pk);
  const sa=el("button","btn ghost sm","Tick all batch-ready shown"); sa.type="button"; sa.onclick=()=>{ ready().forEach(x=>BT.sel.add(x.shipment_id)); drawRows(); };
  const sv=el("button","btn ghost sm","Tick all shown"); sv.type="button"; sv.onclick=()=>{ boardList().forEach(x=>boardToggle(x,true)); drawRows(); };
  const cl=el("button","btn ghost sm","Clear ticks"); cl.type="button"; cl.onclick=()=>{ BT.sel.clear(); drawRows(); };
  const pf=el("button","btn ghost sm","Pre-boxed products…"); pf.type="button"; pf.onclick=openProfiles;
  qs.append(sa, sv, cl, pf);
  if(Q.err) c.append(el("div","err",Q.err));
  const perr=profiles().errs; if(perr.length) c.append(el("div","err","Pre-boxed list has lines I can't read: "+perr.join(" | ")));
  const tbl=el("div","bt-table"); c.append(tbl);
  const bar=el("div","bt-bar"); v.append(bar);
  if(BT.batches.length) v.append(recentBatches());
  function drawRows(){
    tbl.textContent="";
    const list=boardList();
    const hdr=el("div","bt-row bt-h"); const ha=el("input"); ha.type="checkbox"; ha.setAttribute("aria-label","Tick all shown");
    const selectable=list.filter(x=>!x.hold); ha.checked=selectable.length>0 && selectable.every(x=>BT.sel.has(x.shipment_id));
    ha.onchange=()=>{ selectable.forEach(x=>boardToggle(x,ha.checked)); drawRows(); };
    hdr.append(ha, el("span",null,"Order"), el("span",null,"Customer"), el("span",null,"Items"), el("span",null,"Boxes / batch"), el("span",null,"Paid for"));
    tbl.append(hdr);
    if(Q.loading && !Q.list.length) tbl.append(el("p","hint","Loading orders…"));
    else if(!list.length) tbl.append(el("p","hint","No orders match."));
    list.forEach((x,idx)=>{
      const info=batchInfo(x); const on=BT.sel.has(x.shipment_id);
      const r=el("div","bt-row"+(on?" on":"")+(x.hold?" held":""));
      const cb=el("input"); cb.type="checkbox"; cb.checked=on; cb.disabled=!!x.hold; cb.setAttribute("aria-label","Tick order "+x.number);
      cb.onclick=e=>{ if(e.shiftKey && BT.lastIdx!=null){ const [a,b]=[Math.min(BT.lastIdx,idx),Math.max(BT.lastIdx,idx)]; for(let i=a;i<=b;i++) boardToggle(list[i], cb.checked); } else boardToggle(x, cb.checked); BT.lastIdx=idx; drawRows(); };
      const no=el("div"); const late=typeof isLate==="function"?isLate(x):ageH(x)>48; no.append(el("b",null,"#"+x.number), el("div","bt-age"+(late?" late":""), ageTxt(x.order_date||x.created)+(late?" · late":"")));
      const who=el("div"); who.append(el("div",null,(x.ship_to&&x.ship_to.name)||""), el("div","bt-sub",[x.ship_to&&x.ship_to.city, x.ship_to&&x.ship_to.state, x.international&&x.ship_to?x.ship_to.country:""].filter(Boolean).join(", ")));
      const items=el("div"); x.items.forEach(i=>items.append(el("div",null,i.qty+" × "+(CAT.i[itemSku(i)]?itemName(itemSku(i))+(itemOpt(itemSku(i))?" · "+itemOpt(itemSku(i)):""):i.name))));
      const tags=el("div","qtags"); const os=orderStock(x); if(os==="ready") tags.append(el("span","tag ok","In stock")); else if(os==="back") tags.append(el("span","tag warn","Backorder")); if(x.hold) tags.append(el("span","tag","On hold")); if(x.international) tags.append(typeof invTag==="function"?invTag(x):el("span","tag warn","International"));
      if(x.notes) tags.append(el("span","tag warn","📝 Note")); if(x.gift) tags.append(el("span","tag warn","🎁 Gift")); if(x.ins_mark) tags.append(el("span","tag ok","🛡 Insure "+money2(x.ins_mark)));
      if(typeof mates==="function"){ const m=mates(x); if(m.length) tags.append(el("span","tag","Same address as "+m.map(y=>"#"+y.number).join(", "))); }
      if(typeof addrIssues==="function"){ const ai=addrIssues(x.ship_to, x.international); if(ai.length) tags.append(el("span","tag "+(ai.some(a=>a.bad)?"bad":"warn"),"⚠ "+ai.map(a=>a.t).join("; "))); }
      items.append(tags);
      if(x.notes) items.append(el("div","bt-note","“"+x.notes+"”"));
      const bx=el("div", info.pk?"bt-ok":"bt-sub", info.pk?"✓ "+pkTxt(info.pk):info.why);
      const paid=el("div","bt-sub",(x.requested||"")+(x.shipping_paid?" · "+money2(x.shipping_paid):""));
      r.append(cb,no,who,items,bx,paid);
      r.onclick=e=>{ if(e.target===cb || x.hold) return; cb.checked=!cb.checked; cb.onclick(e); };
      tbl.append(r);
    });
    drawBar();
  }
  function drawBar(){
    bar.textContent="";
    const sel=selOrders(); const rdy=sel.filter(btCan);
    bar.append(el("div","bt-count", sel.length? sel.length+" ticked · "+rdy.length+" batch-ready" : "Nothing ticked"));
    const pl=el("button","btn ghost","Pick list ("+sel.length+")"); pl.type="button"; pl.disabled=!sel.length; pl.onclick=()=>openPick(sel);
    const sb=el("button","btn","Ship batch ("+rdy.length+")"); sb.type="button"; sb.disabled=!rdy.length; sb.onclick=()=>openBatch(sel);
    if(!sel.length) pl.classList.add("off"); if(!rdy.length) sb.classList.add("off");
    bar.append(pl, sb);
  }
  drawRows();
  if(document.activeElement===document.body) setTimeout(()=>$("scanInput").focus(),0);
}

function openProfiles(){
  const ov=el("div","mc-modal-open"); ov.style.cssText="position:fixed;inset:0;z-index:50;background:rgba(10,14,18,.6);display:grid;place-items:center;padding:16px";
  const box=el("div","card"); box.style.cssText+="width:min(760px,100%);display:grid;gap:10px;max-height:92vh;overflow:auto"; ov.append(box); document.body.append(ov);
  const close=()=>ov.remove(); ov.onclick=e=>{ if(e.target===ov) close(); };
  const ta=el("textarea","bt-ta"); ta.value=PROFILE_TEXT; ta.spellcheck=false;
  const out=el("div","hint"); const err=el("div","err"); err.hidden=true;
  const check=()=>{ const p=parseProfiles(ta.value); out.textContent=p.map.size+" products read."; err.hidden=!p.errs.length; err.textContent=p.errs.length?"Can't read: "+p.errs.join(" | "):""; return p; };
  ta.oninput=check;
  const save=el("button","btn","Save"); save.type="button";
  save.onclick=()=>{ const p=check(); if(p.errs.length) return; PROFILE_TEXT=ta.value; store.set("shipProfiles",ta.value); PROFILES=null; apiJ("/api/profiles",{text:ta.value}).catch(()=>{}); close(); renderBoard(); MC.toast("Pre-boxed products saved","ok"); };
  const reset=el("button","btn ghost","Reset to defaults"); reset.type="button"; reset.onclick=()=>{ ta.value=DEF_PROFILES; check(); };
  const cancel=el("button","btn ghost","Cancel"); cancel.type="button"; cancel.onclick=close;
  const r=el("div","row"); r.style.flexWrap="wrap"; r.append(save, reset, cancel);
  box.append(el("div","order-no sm","Pre-boxed products"),
    el("p","hint","Orders where every item is on this list can ship in a batch with no weighing. One line per store SKU: SKU = box name @ ounces. Use + when it ships as more than one box. Box names come from the box presets in Ship it ("+BOXES.map(b=>b.name).join(", ")+")."),
    ta, out, err, r);
  check(); setTimeout(()=>ta.focus(),50);
}

/* ----- multi-order pick list ----- */
function openPick(orders){
  // Standard and Ultimate kits are pre-packed: pick one kit box (plus the Trickler, scale, cover) instead of the loose parts.
  const lines=[]; orders.forEach(x=>x.items.forEach(i=>lines.push({sku:i.sku, qty:i.qty, name:i.name})));
  const rows=(typeof applyPrepacks==="function"?applyPrepacks(buildRows(lines)):buildRows(lines));
  rows.forEach(r=>{ r.got=0; });
  rows.sort((a,b)=>(a.np-b.np)||(a.unknown?1:0)-(b.unknown?1:0)||rowName(a).localeCompare(rowName(b)));
  BT.pick={orders:orders.slice(), rows, at:new Date()}; BT.view="pick"; renderBoard();
  feedback("idle","Scan each item as you pick it.");
}
function pickScan(code){
  const P=BT.pick; const sku=resolve(code);
  if(!sku){ beep(false); return feedback("bad","Not in the catalog", code); }
  const r=P.rows.find(r=>r.any.includes(sku) && r.got<r.need) || P.rows.find(r=>r.any.includes(sku));
  if(!r){ beep(false); return feedback("bad","Not on this pick list: "+itemName(sku), sku); }
  if(r.got>=r.need){ beep(false); return feedback("warn","Already have all "+r.need+" of "+itemName(sku), sku); }
  r.got++; r.flash=true; beep(true); feedback("ok", itemName(sku)+": "+r.got+" of "+r.need, sku); renderBoard();
}
function renderPick(v){
  const P=BT.pick; const c=el("div","card"); v.append(c);
  const units=P.rows.filter(r=>!r.np).reduce((a,r)=>a+r.need,0), got=P.rows.filter(r=>!r.np).reduce((a,r)=>a+Math.min(r.got,r.need),0);
  const head=el("div","order-head"); const l=el("div"); l.append(el("div","order-no","Pick list"), el("div","who",P.orders.length+" orders · "+units+" items to pick"));
  head.append(l, el("div","prog",got+" / "+units+" picked")); c.append(head);
  const r1=el("div","row"); r1.style.flexWrap="wrap"; r1.style.margin="10px 0";
  const pr=el("button","btn","Print 4×6 pick list"); pr.type="button"; pr.onclick=()=>printPickList(P).catch(e=>MC.toast("Print failed: "+errMsg(e),"bad"));
  const bk=el("button","btn ghost","Back to orders"); bk.type="button"; bk.onclick=()=>{ BT.view="list"; renderBoard(); };
  const rdy=P.orders.filter(btCan);
  const sb=el("button","btn ghost","Ship these as a batch ("+rdy.length+")"); sb.type="button"; sb.disabled=!rdy.length; if(!rdy.length) sb.classList.add("off"); sb.onclick=()=>openBatch(P.orders);
  r1.append(pr, sb, bk); c.append(r1);
  const list=el("div","plist"); c.append(list);
  for(const r of P.rows){
    const done=!r.np && r.got>=r.need;
    const row=el("div","pick bt-pick"+(done?" done":"")+(r.flash?" flash":"")); r.flash=false;
    const q=el("div","bt-qty", r.np?"–":String(r.need));
    const mid=el("div"); mid.append(el("div","nm",rowName(r)));
    if(r.any.length) mid.append(el("div","sku",r.any.join(" or ")));
    if(r.np) mid.append(el("div","op","Built to order: ships from the vendor"));
    if(r.unknown) mid.append(el("div","op","Not in the catalog: check by eye"));
    if(r.pack) mid.append(el("div","op","Pre-packed kit"+(r.contains?": "+r.contains:"")));
    const sb2=stockBadge(r.any, r); if(sb2) mid.append(sb2);
    const right=el("div","bt-pk");
    if(!r.np){ right.append(el("div","prog",Math.min(r.got,r.need)+" / "+r.need));
      const plus=el("button","btn ghost sm","+1"); plus.type="button"; plus.onclick=()=>{ if(r.got<r.need){ r.got++; renderBoard(); } };
      const minus=el("button","btn ghost sm","−1"); minus.type="button"; minus.onclick=()=>{ if(r.got>0){ r.got--; renderBoard(); } };
      right.append(plus, minus); }
    row.append(q, mid, right); list.append(row);
  }
  c.append(el("div","qhead","Sort to orders"));
  const so=el("div","bt-sort"); c.append(so);
  for(const x of P.orders){ const b=el("div","bt-ord"); b.append(el("b",null,"#"+x.number+"  "+((x.ship_to&&x.ship_to.name)||"")));
    x.items.forEach(i=>{ const k=itemSku(i); b.append(el("div",null,i.qty+" × "+(CAT.i[k]?itemName(k)+(itemOpt(k)?" · "+itemOpt(k):""):i.name))); }); so.append(b); }
}

/* ----- PDF helpers (pdf-lib, loaded on first use) ----- */
let pdfLibP=null;
function pdfLib(){ if(window.PDFLib) return Promise.resolve(window.PDFLib);
  if(!pdfLibP) pdfLibP=new Promise((res,rej)=>{ const s=el("script"); s.src="https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js"; s.onload=()=>res(window.PDFLib); s.onerror=()=>{ pdfLibP=null; rej(new Error("couldn't load the PDF library (internet?)")); }; document.head.append(s); });
  return pdfLibP; }
function safeTxt(font, s){ let o=""; for(const ch of String(s==null?"":s).replace(/[\u2018\u2019]/g,"'").replace(/[\u201c\u201d]/g,'"').replace(/[\u2013\u2014\u2212]/g,"-").replace(/\u2026/g,"...")){ try{ font.widthOfTextAtSize(ch,10); o+=ch; }catch(e){ o+="?"; } } return o; }
function wrapTxt(font, s, size, maxW){ const words=safeTxt(font,s).split(/\s+/).filter(Boolean); const out=[]; let cur="";
  for(const w of words){ const t=cur?cur+" "+w:w; if(font.widthOfTextAtSize(t,size)<=maxW) cur=t; else { if(cur) out.push(cur); cur=w; while(font.widthOfTextAtSize(cur,size)>maxW && cur.length>4){ let k=cur.length-1; while(k>1 && font.widthOfTextAtSize(cur.slice(0,k),size)>maxW) k--; out.push(cur.slice(0,k)); cur=cur.slice(k); } } }
  if(cur) out.push(cur); return out.length?out:[""]; }
// A 4x6 page writer with automatic page breaks
async function sheet(doc, title){
  const L=await pdfLib(); const W=288, H=432, M=14;
  const F={b:await doc.embedFont(L.StandardFonts.HelveticaBold), r:await doc.embedFont(L.StandardFonts.Helvetica), m:await doc.embedFont(L.StandardFonts.Courier)};
  const S={doc, F, W, H, M, page:null, y:0, pages:[], title};
  S.newPage=(cont)=>{ S.page=doc.addPage([W,H]); S.pages.push(S.page); S.y=H-M; if(cont && title){ S.text(title+" (continued)", F.b, 10); S.y-=4; } };
  S.need=h=>{ if(!S.page || S.y-h<M+12) S.newPage(true); };
  S.text=(t, font, size, x, color)=>{ S.page.drawText(safeTxt(font,t), {x:x==null?M:x, y:S.y-size, size, font, color: color||L.rgb(0,0,0)}); S.y-=size*1.22; };
  S.rule=(w)=>{ S.page.drawLine({start:{x:M,y:S.y-2}, end:{x:W-M,y:S.y-2}, thickness:w||0.8, color:L.rgb(0,0,0)}); S.y-=6; };
  S.footer=()=>{ S.pages.forEach((p,i)=>{ if(S.pages.length>1) p.drawText(safeTxt(F.r,"Page "+(i+1)+" of "+S.pages.length), {x:W-M-60, y:6, size:8, font:F.r}); }); };
  return S;
}
async function printPickList(P, doc0){
  const L=await pdfLib(); const doc=doc0||await L.PDFDocument.create(); const S=await sheet(doc,"PICK LIST"); const {F,M,W}=S;
  const units=P.rows.filter(r=>!r.np).reduce((a,r)=>a+r.need,0);
  S.newPage(); S.text("PICK LIST", F.b, 22); S.text(P.orders.length+" orders  -  "+units+" items  -  "+P.at.toLocaleString("en-US",{month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"}), F.r, 10); S.rule(1.5);
  for(const r of P.rows){
    const nameL=wrapTxt(F.b, rowName(r), 13, W-2*M-70); const skuL=r.any.length?wrapTxt(F.m, r.any.join(" or "), 9, W-2*M-70):[];
    const note=r.np?"Built to order - ships from vendor":r.unknown?"Not in catalog - check by eye":r.pack?"Pre-packed kit":"";
    const h=Math.max(36, nameL.length*16+skuL.length*11+(note?12:0)+6);
    S.need(h); const top=S.y;
    S.page.drawText(safeTxt(F.b, r.np?"-":String(r.need)), {x:M, y:top-28, size:28, font:F.b});
    S.page.drawRectangle({x:W-M-16, y:top-20, width:16, height:16, borderWidth:1.5, borderColor:L.rgb(0,0,0)});
    let y=top; const x=M+52;
    nameL.forEach(t=>{ S.page.drawText(t,{x, y:y-13, size:13, font:F.b}); y-=16; });
    skuL.forEach(t=>{ S.page.drawText(t,{x, y:y-9, size:9, font:F.m}); y-=11; });
    if(note){ S.page.drawText(safeTxt(F.r,note),{x, y:y-9, size:9, font:F.r}); y-=12; }
    S.y=top-h; S.rule(0.5);
  }
  S.need(40); S.y-=6; S.text("SORT TO ORDERS", F.b, 16); S.rule(1.5);
  for(const x of P.orders){
    const lines=[]; x.items.forEach(i=>{ const k=itemSku(i); wrapTxt(F.r, i.qty+" x "+(CAT.i[k]?itemName(k)+(itemOpt(k)?" - "+itemOpt(k):""):i.name), 11, W-2*M-10).forEach((t,j)=>lines.push((j?"     ":"")+t)); });
    S.need(18+lines.length*13+8);
    S.text("#"+x.number+"   "+((x.ship_to&&x.ship_to.name)||""), F.b, 13);
    lines.forEach(t=>S.text(t, F.r, 11, M+6)); S.y-=2; S.rule(0.5);
  }
  S.footer();
  if(doc0) return;
  const bytes=await doc.save(); await MC.printShipPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength));
}
const LOGO_PNG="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";
const logoCache=new WeakMap();
async function addPackingSlip(doc, o){
  const L=await pdfLib(); const S=await sheet(doc,"PACKING SLIP #"+o.number); const {F,M,W}=S;
  S.newPage();
  let logo=logoCache.get(doc); if(!logo){ try{ logo=await doc.embedPng(Uint8Array.from(atob(LOGO_PNG),c=>c.charCodeAt(0))); logoCache.set(doc,logo); }catch(e){ logo=null; } }
  if(logo){ const lw=110, lh=lw*logo.height/logo.width; S.page.drawImage(logo,{x:M, y:S.y-lh, width:lw, height:lh});
    S.page.drawText("PACKING SLIP",{x:W-M-F.b.widthOfTextAtSize("PACKING SLIP",11), y:S.y-14, size:11, font:F.b}); S.y-=lh+6; }
  else { S.text("MEEHL SOLUTIONS", F.b, 20); S.text("Packing slip", F.r, 11); }
  S.rule(1.5);
  S.text("Order #"+o.number, F.b, 22);
  if(MC.code128Bits){ const bits=MC.code128Bits(String(o.number)); if(bits){ const mw=Math.min(1.3,(W-2*M-150)/bits.length), bw=bits.length*mw, x0=W-M-bw, y0=S.y+1; for(let i=0;i<bits.length;i++) if(bits[i]==="1") S.page.drawRectangle({x:x0+i*mw, y:y0, width:mw, height:28, color:L.rgb(0,0,0)}); } }
  if(o.order_date) S.text("Ordered "+new Date(o.order_date).toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric"}), F.r, 10);
  S.y-=4; S.text("SHIP TO", F.b, 9);
  const st=o.ship_to||{}; [st.name, st.company, st.line1, st.line2, [st.city, st.state].filter(Boolean).join(", ")+" "+(st.zip||""), st.country&&st.country!=="US"?st.country:""].filter(s=>s&&String(s).trim()).forEach(t=>S.text(t, F.r, 11));
  S.y-=4; S.rule(1.5); S.text("QTY   ITEM", F.b, 9);
  for(const i of o.items||[]){
    const k=itemSku(i); const nm=CAT.i[k]?itemName(k)+(itemOpt(k)?" - "+itemOpt(k):""):i.name;
    const nl=wrapTxt(F.b, nm, 12, W-2*M-40); S.need(nl.length*15+14); const top=S.y;
    S.page.drawText(String(i.qty), {x:M, y:top-14, size:14, font:F.b});
    let y=top; nl.forEach(t=>{ S.page.drawText(t,{x:M+34, y:y-12, size:12, font:F.b}); y-=15; });
    S.page.drawText(safeTxt(F.m, i.sku||""),{x:M+34, y:y-9, size:8, font:F.m}); y-=12;
    S.y=y-2; S.rule(0.4);
  }
  if(o.gift_msg){ const gl=wrapTxt(F.r, o.gift_msg, 11, W-2*M); S.need(20+gl.length*14); S.y-=6; S.text("GIFT MESSAGE", F.b, 9); gl.forEach(t=>S.text(t, F.r, 11)); }
  S.need(40); S.y-=8; S.text("Thank you for your order!", F.b, 13); S.text("meehlsolutions.com", F.r, 10);
  S.footer();
}

/* ----- batch shipping ----- */
function openBatch(orders, pre){
  const rows=[], skip=[];
  for(const x of orders){ const i=btRowInfo(x);
    if(!i.pk){ skip.push({x, why:i.why, bo:i.bo}); continue; }
    const k=typeof addrKey==="function"?addrKey(x):""; const host=k && k!=="|" && rows.find(r=>addrKey(r.x)===k);
    // same address: one label for both, but only when it all fits one box (ShipStation keeps just one box per label here)
    if(host && host.pk.length+i.pk.length===1){ host.also.push(x); host.pk=host.pk.concat(i.pk); continue; }
    rows.push(btNewRow(x,i)); }
  if(typeof pre==="function") pre(rows);
  BT.rows=rows; BT.skip=skip; BT.err=""; BT.done=null; BT.view="batch"; renderBoard();
  feedback("idle", rows.some(r=>r.st==="setup")?"Pick a box and type the weight for orders marked “Set box”, then press Buy.":"Check the boxes and prices, then press Buy.");
  batchRates();
}
// add backordered orders the packer says are on the shelf; boxes and rates already on screen stay
function btShipBO(xs){ BT.okBO=BT.okBO||new Set(); xs.forEach(x=>BT.okBO.add(x.shipment_id));
  const keep=new Map(BT.rows.map(r=>[r.x.shipment_id, r]));
  const all=[...BT.rows.flatMap(r=>[r.x, ...r.also]), ...BT.skip.map(k=>k.x)];
  const seen=new Set(); openBatch(all.filter(x=>!seen.has(x.shipment_id) && seen.add(x.shipment_id)), rows=>{ for(const r of rows){ const o=keep.get(r.x.shipment_id); if(o && o.also.length===r.also.length){ Object.assign(r,{pk:o.pk, st:o.st==="rated"?"rated":r.st, rate:o.rate, rates:o.rates, on:o.on}); } } }); }
async function pool(items, n, fn){ let i=0; await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{ while(i<items.length){ const it=items[i++]; await fn(it); } })); }
async function rateRow(r){
  r.st="rating"; r.err=""; r.rate=null; renderBoard();
  try{ const res=await apiJ("/api/ship/batchrate",{shipment_id:r.x.shipment_id, packages:r.pk.map(b=>({oz:b.oz,l:b.l,w:b.w,h:b.h}))});
    r.rates=res.rates||[]; r.protect=res.protect||null; r.rate=r.rates[0]||null; r.st=r.rate?"rated":"error";
    if(!r.rate) r.err="No rates came back."+(res.errors&&res.errors.length?" "+res.errors.join(" "):"");
  }catch(e){ r.st="error"; r.err=errMsg(e); }
  renderBoard();
}
const pkReady = r => r.pk.length>0 && r.pk.every(b=>b.oz>0);
function pkChanged(r){ if(pkReady(r)){ r.st="new"; r.rate=null; if(!BT.busy) rateRow(r); else renderBoard(); } else { r.st="setup"; r.rate=null; renderBoard(); } }
async function batchRates(){
  if(BT.busy) return; BT.busy="rates"; renderBoard();
  await pool(BT.rows.filter(r=>r.on && r.st!=="bought" && pkReady(r)), 3, rateRow);
  BT.busy=""; renderBoard(); beep(BT.rows.some(r=>r.rate));
}
async function batchBuy(){
  if(BT.busy) return; const todo=BT.rows.filter(r=>r.on && r.st==="rated" && r.rate); if(!todo.length) return;
  BT.busy="buy"; BT.err=""; renderBoard();
  for(const r of todo){
    r.st="buying"; renderBoard();
    try{ const b=await apiJ("/api/ship/buy",{shipment_id:r.x.shipment_id, rate_id:r.rate.rate_id, expected_amount:r.rate.amount, who:MC.cfg.who||"", also:r.also.map(y=>y.shipment_id), force:r.force||[], boxes:r.pk.map(b=>b.box)});
      r.label=b; r.st="bought";
      const bad=(b.merged||[]).filter(m=>!m.ok); if(bad.length) r.err="Label bought, but couldn't mark "+bad.map(m=>"#"+(m.number||m.sid)).join(", ")+" shipped: do it in ShipStation."; }
    catch(e){ r.st="error"; r.err=errMsg(e)+((e.body&&e.body.error==="price_changed")?" Press Get rates again.":""); }
    renderBoard();
  }
  const bought=BT.rows.filter(r=>r.st==="bought" && r.label && !r.saved);
  BT.busy=""; renderBoard(); MC.renderStats("stats");
  if(bought.length){
    const rec={id:"B"+Date.now().toString(36).toUpperCase(), t:Date.now(), who:MC.cfg.who||"", slips:BT.slips,
      orders:bought.map(r=>({number:r.x.number+(r.also.length?" + "+r.also.map(y=>"#"+y.number).join(" + "):""), sid:r.x.shipment_id, label_id:r.label.label_id, tracking:r.label.tracking, cost:r.label.cost, service:r.label.service, ship_to:r.x.ship_to, items:r.x.items.concat(...r.also.map(y=>y.items)), order_date:r.x.order_date, gift_msg:[r.x, ...r.also].map(y=>y.gift_msg).filter(Boolean).join(" / ")}))};
    bought.forEach(r=>r.saved=true);
    BT.done=rec; BT.batches=[rec, ...BT.batches.filter(b=>b.id!==rec.id)].slice(0,40);
    apiJ("/api/batches", rec).catch(()=>{});
    const gone=new Set(bought.flatMap(r=>[r.x.shipment_id, ...r.also.map(y=>y.shipment_id)]));
    Q.list=Q.list.filter(x=>!gone.has(x.shipment_id)); gone.forEach(id=>BT.sel.delete(id)); renderQueue(); setTimeout(loadQueue,4000);
    // pre-packed kits used by these orders
    if(typeof applyPrepacks==="function") for(const r of bought){ const uses={}; for(const row of applyPrepacks(buildRows([r.x, ...r.also].flatMap(y=>y.items.map(i=>({sku:i.sku, qty:i.qty, name:i.name})))))) if(row.pack) uses[row.any[0]]=(uses[row.any[0]]||0)+row.need;
      if(Object.keys(uses).length) apiJ("/api/prepack",{action:"use", order:String(r.x.number), uses, who:MC.cfg.who||""}).then(z=>{ if(z.counts) PP.counts=z.counts; }).catch(()=>{}); }
    for(const r of bought) for(const y of [r.x, ...r.also]) apiJ("/api/log/pack",{order:y.number, who:MC.cfg.who||"", units:y.items.reduce((a,i)=>a+i.qty,0)}).catch(()=>{});
    setTimeout(()=>MC.renderStats("stats"),1500);
    if(typeof chime==="function") chime();
    feedback("ok", bought.length+" label"+(bought.length===1?"":"s")+" bought · "+money2(bought.reduce((a,r)=>a+(+r.label.cost||0),0)));
    await printBatch(rec);
  }
}
async function printBatch(rec, onlyIds){
  BT.busy="print"; BT.err=""; renderBoard();
  try{
    const L=await pdfLib(); const doc=await L.PDFDocument.create(); let n=0, miss=[];
    for(const o of rec.orders){
      if(o.voided || (onlyIds && !onlyIds.includes(o.label_id))) continue;
      let r=await fetch(MC.API+"/api/ship/label?id="+encodeURIComponent(o.label_id),{headers:{"x-pack-pin":PIN}});
      if(!r.ok){ await new Promise(s=>setTimeout(s,1500)); r=await fetch(MC.API+"/api/ship/label?id="+encodeURIComponent(o.label_id),{headers:{"x-pack-pin":PIN}}); }
      if(!r.ok){ miss.push("#"+o.number); continue; }
      try{ const src=await L.PDFDocument.load(await r.arrayBuffer()); const pages=await doc.copyPages(src, src.getPageIndices()); pages.forEach(p=>doc.addPage(p)); n++; }
      catch(e){ miss.push("#"+o.number); continue; }
      if(rec.slips) await addPackingSlip(doc, o);
    }
    if(!n) throw new Error("Couldn't download any label PDFs. Try Reprint.");
    const bytes=await doc.save();
    BT.pdf && URL.revokeObjectURL(BT.pdf); BT.pdf=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"}));
    await MC.printShipPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength));
    if(miss.length) BT.err="These labels didn't download, reprint them: "+miss.join(", ");
  }catch(e){ BT.err=errMsg(e); }
  BT.busy=""; renderBoard();
}
async function batchVoid(rec, o){
  const key=rec.id+o.label_id;
  if(BT.voidAsk!==key){ BT.voidAsk=key; renderBoard(); setTimeout(()=>{ if(BT.voidAsk===key){ BT.voidAsk=null; renderBoard(); } },5000); return; }
  BT.voidAsk=null; BT.busy="void"; renderBoard();
  try{ const r=await apiJ("/api/ship/void",{label_id:o.label_id});
    if(r.ok){ o.voided=true; apiJ("/api/batches", rec).catch(()=>{}); feedback("warn","Label voided for #"+o.number+". The order goes back to Awaiting shipment.", o.tracking); setTimeout(loadQueue,3000); }
    else BT.err="Void refused for #"+o.number+": "+(r.message||"unknown reason");
  }catch(e){ BT.err=errMsg(e); }
  BT.busy=""; renderBoard();
}
function renderBatch(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const l=el("div"); l.append(el("div","order-no","Batch ship"), el("div","who","Cheapest rate for each order. Pre-boxed products fill in their box and weight; for anything else pick the box and type the weight (or use the scale). Nothing is bought until you press Buy."));
  c.append(head); head.append(l);
  const active=BT.rows.filter(r=>r.on && r.st!=="bought");
  const rated=active.filter(r=>r.st==="rated" && r.rate); const total=rated.reduce((a,r)=>a+r.rate.amount,0);
  const need=BT.rows.filter(r=>r.on && r.st==="setup");
  { const ap=el("div","bt-apply"); const bs=el("select","bt-sel sm"); BOXES.forEach(B=>bs.append(new Option(B.name+" ("+dimTxt(B)+")",B.name))); bs.value=store.get("btLastBox")||(BOXES[0]&&BOXES[0].name)||"";
    const oz=el("input","bt-oz"); oz.type="number"; oz.min="0.1"; oz.step="0.1"; oz.placeholder="oz"; oz.setAttribute("aria-label","Weight in ounces for all");
    const sc=MC.scale.dev?el("button","btn ghost sm","⚖ Scale"):null; if(sc){ sc.type="button"; sc.onclick=()=>{ if(MC.scale.oz>0) oz.value=String(Math.round(MC.scale.oz*10)/10); }; }
    const go=el("button","btn sm",need.length?"Apply to "+need.length+" order"+(need.length===1?"":"s")+" that need a box":"Apply to all ticked orders"); go.type="button"; go.disabled=!!BT.busy;
    const apply=all=>{ const n=+oz.value; const B=BOXES.find(b=>b.name===bs.value); if(!B) return; if(!(n>0)){ MC.toast("Type the weight first","bad"); oz.focus(); return; } store.set("btLastBox",B.name);
      const list=(!all && need.length)?need:BT.rows.filter(r=>r.on && r.st!=="bought"); list.forEach(r=>{ r.pk=[{box:B.name,l:+B.l,w:+B.w,h:+B.h,oz:n}]; r.st="new"; r.rate=null; }); batchRates(); };
    go.onclick=()=>apply(false);
    const all=need.length?el("button","btn ghost sm","Apply to all ticked orders"):null; if(all){ all.type="button"; all.disabled=!!BT.busy; all.onclick=()=>apply(true); }
    ap.append(el("b",null,"Same box for many:"), bs, oz, el("span","bt-sub","oz"), ...(sc?[sc]:[]), go, ...(all?[all]:[]));
    if(need.length) ap.append(el("span","tag warn",need.length+" need a box and weight"));
    c.append(ap); }
  const t=el("div","bt-table bt-b"); c.append(t);
  const hdr=el("div","bt-row bt-h"); hdr.append(el("span"),el("span",null,"Order"),el("span",null,"Boxes"),el("span",null,"Rate (cheapest within your rules)"),el("span",null,"Price"),el("span",null,"")); t.append(hdr);
  for(const r of BT.rows){
    const row=el("div","bt-row"+(r.st==="bought"?" bought":"")+(r.on?"":" off"));
    const cb=el("input"); cb.type="checkbox"; cb.checked=r.on; cb.disabled=r.st==="bought"||!!BT.busy; cb.setAttribute("aria-label","Include #"+r.x.number);
    cb.onchange=()=>{ r.on=cb.checked; renderBoard(); };
    const no=el("div"); no.append(el("b",null,"#"+r.x.number+(r.also.length?" + "+r.also.map(y=>"#"+y.number).join(" + "):"")), el("div","bt-sub",(r.x.ship_to&&r.x.ship_to.name)||""));
    if(r.also.length) no.append(el("div","bt-sub","Same address: shipped together"));
    if(r.warn) no.append(el("div","tag warn","⚠ "+r.warn));
    if(typeof addrIssues==="function"){ const ai=addrIssues(r.x.ship_to,false); if(ai.length) no.append(el("div","tag warn","⚠ "+ai.map(a=>a.t).join("; "))); }
    const bx=el("div","bt-boxes");
    r.pk.forEach((b,i)=>{ const line=el("div","bt-pkg");
      const sel=el("select","bt-sel sm"); BOXES.forEach(B=>sel.append(new Option(B.name+" ("+dimTxt(B)+")",B.name))); sel.value=b.box; sel.disabled=r.st==="bought"||!!BT.busy;
      sel.onchange=()=>{ const B=BOXES.find(B=>B.name===sel.value); Object.assign(b,{box:B.name,l:+B.l,w:+B.w,h:+B.h}); store.set("btLastBox",B.name); pkChanged(r); };
      const oz=el("input","bt-oz"+(b.oz>0?"":" need")); oz.type="number"; oz.min="0.1"; oz.step="0.1"; oz.value=b.oz>0?String(b.oz):""; oz.placeholder="oz"; oz.disabled=sel.disabled; oz.setAttribute("aria-label","Weight in ounces");
      oz.onchange=()=>{ const n=+oz.value; if(n>0){ b.oz=n; pkChanged(r); } };
      line.append(sel, oz, el("span","bt-sub","oz"));
      if(!sel.disabled && MC.scale.dev){ const sc=el("button","btn ghost sm","⚖"); sc.type="button"; sc.title="Use the scale's weight"; sc.onclick=()=>{ if(MC.scale.oz>0){ b.oz=Math.round(MC.scale.oz*10)/10; pkChanged(r); } else MC.toast("Put the box on the scale","bad"); }; line.append(sc); }
      if(!sel.disabled && r.pk.length>1){ const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.title="Remove this box"; rm.onclick=()=>{ r.pk.splice(i,1); pkChanged(r); }; line.append(rm); }
      bx.append(line); });
    if(r.st!=="bought" && !BT.busy && r.pk.length<10){ const ad=el("button","btn ghost sm","+ Box"); ad.type="button"; ad.title="This order ships in more than one box"; ad.onclick=()=>{ const B=BOXES.find(b=>b.name===(r.pk[r.pk.length-1]||{}).box)||BOXES[0]; r.pk.push({box:B.name,l:+B.l,w:+B.w,h:+B.h,oz:0}); pkChanged(r); }; bx.append(ad); }
    const rt=el("div");
    if(r.st==="setup") rt.append(el("span","tag warn","Set box"), el("div","bt-sub","Pick the box and type the weight. Rates come right after."));
    else if(r.st==="rating") rt.append(el("span","bt-sub","Getting rates…"));
    else if(r.st==="buying") rt.append(el("span","bt-sub","Buying…"));
    else if(r.st==="bought") rt.append(el("div","bt-ok","✓ Label bought"), el("div","bt-sub",(r.label.tracking||"")+" · "+svcTxt(r.label.service)));
    else if(r.rate){ rt.append(el("div",null,rlabel(r.rate))); { const ar=arriveTxt(r.rate); if(ar) rt.append(el("div","bt-arrive",ar)); } rt.append(el("div","bt-sub",(r.rate.days?r.rate.days+" day"+(r.rate.days===1?"":"s"):"")+(r.x.requested?" · customer picked "+r.x.requested:"")));
      if(r.rates&&r.rates.length>1){ const s2=el("select","bt-sel sm"); r.rates.forEach(x=>{ const ar=arriveTxt(x,true); s2.append(new Option(money2(x.amount)+" "+rlabel(x)+(ar?" · "+ar:""),x.rate_id)); }); s2.value=r.rate.rate_id; s2.disabled=!!BT.busy; s2.onchange=()=>{ r.rate=r.rates.find(x=>x.rate_id===s2.value); renderBoard(); }; rt.append(s2); } }
    else if(r.st==="new") rt.append(el("span","bt-sub","Changed: get rates again"));
    if(r.err) rt.append(el("div","err sm",r.err));
    const pr=el("div","bt-price", r.st==="bought"?money2(r.label.cost):r.rate?money2(r.rate.amount):"–");
    const ac=el("div");
    if(r.st!=="bought" && !BT.busy && (r.st==="error"||r.st==="new") && pkReady(r)){ const b=el("button","btn ghost sm","Rate"); b.type="button"; b.onclick=()=>rateRow(r); ac.append(b); }
    row.append(cb,no,bx,rt,pr,ac); t.append(row);
  }
  if(BT.skip.length){ c.append(el("div","qhead","Not in this batch ("+BT.skip.length+")")); const s=el("div","bt-skip");
    BT.skip.forEach(k=>{ const d=el("div",null,"#"+k.x.number+" "+((k.x.ship_to&&k.x.ship_to.name)||"")+": "+k.why+" ");
      if(k.bo && !BT.busy){ const ob=el("button","btn sm ghost","It's packed: ship it"); ob.type="button"; ob.title="The items are on the shelf: add this order to the batch anyway"; ob.onclick=()=>btShipBO([k.x]); d.append(ob); }
      s.append(d); });
    const bos=BT.skip.filter(k=>k.bo); if(bos.length>1 && !BT.busy){ const ab=el("button","btn sm ghost","All "+bos.length+" are packed: ship them"); ab.type="button"; ab.onclick=()=>btShipBO(bos.map(k=>k.x)); s.append(ab); }
    c.append(s); }
  if(BT.err) c.append(el("div","err",BT.err));
  const bar=el("div","bt-bar"); v.append(bar);
  bar.append(el("div","bt-count", BT.busy==="rates"?"Getting rates…":BT.busy==="buy"?"Buying labels… keep this page open":BT.busy==="print"?"Printing…":rated.length+" ready · total "+money2(total)));
  const sl=el("label","bt-chk"); const sc=el("input"); sc.type="checkbox"; sc.checked=BT.slips; sc.onchange=()=>{ BT.slips=sc.checked; store.set("btSlips",sc.checked?"1":"0"); }; sl.append(sc, el("span",null,"Packing slips")); bar.append(sl);
  const ra=el("button","btn ghost","Get rates again"); ra.type="button"; ra.disabled=!!BT.busy||!active.length; ra.onclick=()=>{ active.forEach(r=>{ if(r.st!=="buying" && pkReady(r)) r.st="new"; }); batchRates(); }; bar.append(ra);
  const buy=el("button","btn buy", BT.busy==="buy"?"Buying…":"Buy "+rated.length+" label"+(rated.length===1?"":"s")+" for "+money2(total)); buy.type="button";
  buy.disabled=!!BT.busy || !rated.length || active.some(r=>r.st==="rating"); if(buy.disabled) buy.classList.add("off"); buy.onclick=batchBuy; bar.append(buy);
  const bk=el("button","btn ghost","Back to orders"); bk.type="button"; bk.disabled=BT.busy==="buy"; bk.onclick=()=>{ BT.view="list"; renderBoard(); }; bar.append(bk);
  if(BT.done) v.append(batchCard(BT.done, true));
}
function batchCard(rec, fresh){
  const c=el("div","card"+(fresh?" bt-done":"")); const live=rec.orders.filter(o=>!o.voided);
  const head=el("div","order-head"); const l=el("div");
  l.append(el("div","order-no sm",(fresh?"Batch bought · ":"Batch · ")+new Date(rec.t).toLocaleString("en-US",{month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"})),
    el("div","who",live.length+" labels · "+money2(live.reduce((a,o)=>a+(+o.cost||0),0))+(rec.who?" · by "+rec.who:"")+(rec.slips?" · with packing slips":"")));
  head.append(l); c.append(head);
  const r=el("div","row"); r.style.flexWrap="wrap"; r.style.margin="8px 0";
  const rp=el("button","btn","Reprint all"); rp.type="button"; rp.disabled=!!BT.busy; rp.onclick=()=>printBatch(rec);
  const pk=el("button","btn ghost","Pick list"); pk.type="button"; pk.onclick=()=>openPick(live.map(o=>({number:o.number, shipment_id:o.sid, ship_to:o.ship_to, items:o.items||[]})));
  r.append(rp, pk);
  if(fresh && BT.pdf){ const a=el("a","btn ghost","Open PDF"); a.href=BT.pdf; a.target="_blank"; r.append(a); }
  c.append(r);
  for(const o of rec.orders){ const row=el("div","bt-lab"+(o.voided?" void":""));
    row.append(el("b",null,"#"+o.number), el("span",null,(o.ship_to&&o.ship_to.name)||""), el("span","bt-sub",(o.tracking||"")+" · "+svcTxt(o.service)), el("span",null,o.voided?"voided":money2(o.cost)));
    const acts=el("span");
    if(!o.voided){ const one=el("button","btn ghost sm","Reprint"); one.type="button"; one.disabled=!!BT.busy; one.onclick=()=>printBatch(rec,[o.label_id]);
      const vd=el("button","btn ghost sm",BT.voidAsk===rec.id+o.label_id?"Tap again to void":"Void"); vd.type="button"; vd.disabled=!!BT.busy; vd.onclick=()=>batchVoid(rec,o); acts.append(one, vd);
      if(typeof openReturn==="function"){ const rt=el("button","btn ghost sm","Return label"); rt.type="button"; rt.onclick=()=>openReturn({sid:o.sid, number:String(o.number).split(" ")[0], ship_to:o.ship_to}); acts.append(rt); } }
    row.append(acts); c.append(row); }
  return c;
}
function recentBatches(){
  const w=el("div"); w.style.cssText="display:grid;gap:10px;margin-top:14px";
  w.append(el("div","qhead","Recent batches"));
  BT.batches.slice(0,5).forEach(b=>w.append(batchCard(b,false)));
  return w;
}
function loadBatches(){ if(!PIN) return; apiJ("/api/batches").then(r=>{ BT.batches=r.batches||[]; if(mode==="batch" && BT.view==="list") renderBoard(); }).catch(()=>{}); }

/* ----- scans and mode switch ----- */
function boardScan(code){
  if(BT.view==="pick" && BT.pick) return pickScan(code);
  const c=String(code).trim().replace(/^#/,"");
  const x=Q.list.find(x=>String(x.number)===c);
  if(x && BT.view==="list"){ if(x.hold){ beep(false); return feedback("warn","#"+x.number+" is on hold"); } boardToggle(x); beep(true); feedback("ok",(BT.sel.has(x.shipment_id)?"Ticked ":"Unticked ")+"#"+x.number); return renderBoard(); }
  beep(false); feedback("bad", BT.view==="list"?"No open order with that number":"Scan items on the Pick list screen", code);
}
const _setModeBase=setMode;
setMode=function(m){
  const on=m==="batch"; document.body.classList.toggle("wide", on); $("tabBatch").setAttribute("aria-pressed", on); $("batchView").hidden=!on;
  if(!on) return _setModeBase(m);
  mode="batch"; ["tabPick","tabId","tabStock"].forEach(id=>$(id).setAttribute("aria-pressed","false"));
  ["orderCard","orderView","idView","stockView","shipView"].forEach(id=>{ if($(id)) $(id).hidden=true; });
  if(!Q.list.length) loadQueue(); loadBatches(); renderBoard();
  feedback("idle", BT.view==="pick"?"Scan each item as you pick it.":"Tick orders, or scan an order # to tick it.");
};
$("tabBatch").onclick=()=>setMode("batch");
// keep the board fresh when the queue reloads
const _renderQueueBase=renderQueue;
renderQueue=function(){ _renderQueueBase(); if(mode==="batch" && BT.view==="list" && !document.querySelector(".bt-tools input:focus")) renderBoard(); };
loadProfiles(); loadBatches();
