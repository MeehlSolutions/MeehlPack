/* ---------- Phase 6: Barcodes tab, Shipped tab ---------- */
// ===== Barcodes =====
const BC={q:"", f:"need", sel:new Set(), busy:false, ask:"", scanned:"", flash:""};
function bcCatalog(){
  const out=[], seen=new Set();
  for(const [vid,a] of Object.entries(CAT.v)){ const sku=a[0]; if(PRE_RX.test(sku)) continue; seen.add(vid);
    out.push({vid, sku, n:itemName(sku), o:itemOpt(sku), gtin:(CAT.i[sku]||{}).gtin||""}); }
  const sv=new Set(); for(const v of STK.values()){ if(!v.vid || seen.has(v.vid) || sv.has(v.vid)) continue; sv.add(v.vid);
    const m=/^(.*?)\s*\[(.*)\]\s*$/.exec(v.name||""); out.push({vid:v.vid, sku:v.sku||"", n:(m?m[1]:v.name)||v.sku||"Unnamed item", o:m?m[2]:"", gtin:"", store:true}); }
  return out;
}
function bcState(it){
  const r=MC.bcReg[it.vid]||{}; const upc=r.upc||it.gtin||"";
  if(it.sku && MC.bcFits(it.sku)) return {k:"sku", txt:it.sku, upc, code:r.code||""};
  if(r.code) return {k:"meehl", txt:r.code, upc, code:r.code};
  if(upc && MC.bcFits(upc)) return {k:"upc", txt:upc, upc, code:""};
  return {k:"need", txt:"", upc, code:""};
}
function bcLabelItem(it){ return {vid:it.vid, sku:it.sku||bcState(it).txt||it.vid.slice(0,8), n:it.n, o:it.o}; }
async function bcGenerate(list){
  if(BC.busy || !list.length) return; BC.busy=true; renderBoard();
  try{ const r=await apiJ("/api/barcodes",{action:"generate", items:list.map(it=>({vid:it.vid, sku:it.sku}))});
    MC.setBarcodes(r.map); BC.sel=new Set((r.made||[]).map(x=>x.vid));
    for(const x of r.made||[]){ const a=CAT.v[x.vid]; if(a) codeIndex.set(norm(x.code), a[0]); }
    MC.toast((r.made||[]).length+" code"+((r.made||[]).length===1?"":"s")+" made. They're ticked: press Print to label them.","ok"); beep(true);
  }catch(e){ MC.toast(errMsg(e),"bad"); beep(false); }
  BC.busy=false; BC.ask=""; renderBoard();
}
async function bcSaveUpc(it, upc){
  try{ const r=await apiJ("/api/barcodes",{action:"upc", vid:it.vid, sku:it.sku, upc});
    MC.setBarcodes(r.map); const a=CAT.v[it.vid]; const d=String(upc||"").replace(/\D/g,""); if(a && d) codeIndex.set(norm(d), a[0]);
    MC.toast(d?"UPC saved for "+it.n:"UPC removed","ok"); BC.scanned=""; renderBoard(); return true;
  }catch(e){ MC.toast(errMsg(e),"bad"); beep(false); return false; }
}
function bcPreview(it){
  const m=modal("Label preview", 420); const big=MC.labelPreview(bcLabelItem(it)); big.style.width="3.4in"; big.style.height=(3.4/2.25*MC.cfg.labH)+"in";
  const st=bcState(it); m.box.append(big, el("p","hint", st.k==="need" ? "No barcode on this label yet: the SKU is too long and there's no Meehl code or UPC. Press Generate." : "Barcode on the label: "+st.txt+(st.k==="sku"?" (the SKU)":st.k==="meehl"?" (Meehl code)":" (UPC)")+". The QR always holds the SKU."));
  m.box.append(rowOf(cancelBtn(m.close)));
}
function bcCsv(list){
  const q=v=>'"'+String(v==null?"":v).replace(/"/g,'""')+'"';
  const rows=[["Name","Option","SKU","Label barcode","Meehl code","UPC","Squarespace variant id"].map(q).join(",")];
  for(const it of list){ const s=bcState(it); rows.push([it.n,it.o,it.sku,s.txt,s.code,s.upc,it.vid].map(q).join(",")); }
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([rows.join("\r\n")],{type:"text/csv"})); a.download="meehl-barcodes-"+todayYmd()+".csv"; document.body.append(a); a.click(); a.remove();
}
function renderBarcodes(v){
  const all=bcCatalog(); const st=new Map(all.map(it=>[it.vid, bcState(it)]));
  const cnt={need:0, meehl:0, upc:0, sku:0, store:0}; for(const it of all){ cnt[st.get(it.vid).k]++; if(it.store) cnt.store++; }
  const c=el("div","card");
  const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no","Barcodes"), el("div","who","Every item label gets a real barcode: the SKU when it's short enough, else a Meehl code (MS + number), else the maker's UPC. The QR always holds the SKU. Codes work on every station's scanner right away."));
  const ex=el("button","btn ghost sm","Export CSV"); ex.type="button"; ex.onclick=()=>bcCsv(all);
  head.append(hl, ex); c.append(head);
  const chips=el("div","qchips"); [["need","Needs a code",cnt.need],["all","All",all.length],["meehl","Meehl codes",cnt.meehl],["upc","UPC",cnt.upc],["sku","SKU barcode",cnt.sku],["store","New in store",cnt.store]].forEach(([k,t,n])=>{
    const b=el("button","qchip"+(BC.f===k?" on":"")); b.type="button"; b.append(document.createTextNode(t)); const i=el("i",null,String(n)); b.append(i); b.onclick=()=>{ BC.f=k; renderBoard(); }; chips.append(b); });
  c.append(chips);
  const q=el("input","txt"); q.id="bcQ"; q.placeholder="Search name or SKU, or scan an item"; q.value=BC.q; q.style.cssText="width:100%;margin-top:10px;font:500 15px var(--f-body)";
  q.oninput=()=>{ BC.q=q.value; const pos=q.selectionStart; renderBoard(); const n=$("bcQ"); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(e){} } };
  c.append(q);
  if(BC.scanned){ const nb=el("div","note-box"); nb.append(document.createTextNode("Scanned "+BC.scanned+", which isn't on any product yet. Press “Use "+BC.scanned+"” on the product it belongs to, to save it as that product's UPC. ")); const x=el("button","btn ghost sm","Dismiss"); x.type="button"; x.onclick=()=>{ BC.scanned=""; renderBoard(); }; nb.append(x); c.append(nb); }
  const words=norm(BC.q).split(/\s+/).filter(Boolean);
  const list=all.filter(it=>{ const s=st.get(it.vid);
    if(!(BC.f==="all" || (BC.f==="store"?it.store:s.k===BC.f))) return false;
    const hay=norm(it.n+" "+it.o+" "+it.sku+" "+s.txt+" "+s.upc); return words.every(w=>hay.includes(w)); })
    .sort((a,b)=>(a.n+a.o).localeCompare(b.n+b.o));
  const need=all.filter(it=>st.get(it.vid).k==="need");
  const bar=el("div","bt-quick");
  if(need.length){ const g=el("button","btn"+(BC.ask==="all"?" buy":""), BC.busy?"Making codes…":BC.ask==="all"?"Yes, make "+need.length+" code"+(need.length===1?"":"s"):"Generate codes for all "+need.length+" that need one"); g.type="button"; g.disabled=BC.busy;
    g.onclick=()=>{ if(BC.ask!=="all"){ BC.ask="all"; renderBoard(); return; } bcGenerate(need); }; bar.append(g); }
  const selList=all.filter(it=>BC.sel.has(it.vid));
  const pr=el("button","btn ghost","Print 1 label each for ticked ("+selList.length+")"); pr.type="button"; pr.disabled=!selList.length;
  pr.onclick=()=>{ const n=selList.length; MC.printItems(selList.map(it=>[bcLabelItem(it),1])); MC.toast("Printing "+n+" label"+(n===1?"":"s"),"ok"); };
  const tk=el("button","btn ghost sm",list.length&&list.every(it=>BC.sel.has(it.vid))?"Untick all":"Tick all shown"); tk.type="button";
  tk.onclick=()=>{ const on=list.every(it=>BC.sel.has(it.vid)); list.forEach(it=>on?BC.sel.delete(it.vid):BC.sel.add(it.vid)); renderBoard(); };
  bar.append(pr, tk); c.append(bar);
  if(!list.length){ c.append(el("p","hint", BC.f==="need" ? "Every product has a barcode on its label. 🎉" : "Nothing matches.")); v.append(c); return; }
  const t=el("div","bt-table bc-t");
  const h=el("div","bt-row bt-h"); ["","Item","Label barcode","Maker UPC",""].forEach(x=>h.append(el("span",null,x))); t.append(h);
  for(const it of list.slice(0,300)){
    const s=st.get(it.vid); const r=el("div","bt-row"+(BC.sel.has(it.vid)?" on":"")+(BC.flash===it.vid?" flashrow":"")); r.dataset.vid=it.vid; r.style.cursor="default";
    const cb=el("input"); cb.type="checkbox"; cb.checked=BC.sel.has(it.vid); cb.setAttribute("aria-label","Tick "+it.n); cb.onchange=()=>{ cb.checked?BC.sel.add(it.vid):BC.sel.delete(it.vid); renderBoard(); };
    const nm=el("div"); nm.append(el("div",null,it.n)); if(it.o) nm.append(el("div","bt-sub",it.o)); nm.append(el("div","bt-sub mono",it.sku||"(no SKU in Squarespace)")); if(it.store) nm.append(el("span","tag warn","New in store"));
    const bc=el("div"); const tg={sku:["tag ok","SKU barcode"], meehl:["tag ok","Meehl code"], upc:["tag ok","UPC"], need:["tag bad","Needs a code"]}[s.k];
    if(s.txt) bc.append(el("div","mono",s.txt)); bc.append(el("span",tg[0],tg[1]));
    const up=el("div"); const ui=el("input","bt-oz"); ui.style.width="150px"; ui.style.textAlign="left"; ui.inputMode="numeric"; ui.placeholder="UPC / EAN"; ui.value=(MC.bcReg[it.vid]||{}).upc||""; ui.setAttribute("aria-label","UPC for "+it.n);
    if(!ui.value && it.gtin) ui.placeholder=it.gtin+" (catalog)";
    ui.onchange=()=>bcSaveUpc(it, ui.value.trim());
    ui.onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); ui.blur(); } };
    up.append(ui);
    if(BC.scanned){ const us=el("button","btn ghost sm","Use "+BC.scanned); us.type="button"; us.onclick=()=>bcSaveUpc(it, BC.scanned); up.append(us); }
    const ac=el("div","bt-pk"); ac.style.flexWrap="wrap";
    if(s.k==="need" || (s.k==="upc" && !s.code)){ const g=el("button","btn sm"+(s.k==="need"?"":" ghost"), s.k==="need"?"Generate":"Make Meehl code"); g.type="button"; g.disabled=BC.busy; g.onclick=()=>bcGenerate([it]); ac.append(g); }
    const pv=el("button","btn ghost sm","Preview"); pv.type="button"; pv.onclick=()=>bcPreview(it);
    const n=el("input","bt-oz"); n.type="number"; n.min="1"; n.max="200"; n.value="1"; n.style.width="56px"; n.setAttribute("aria-label","Labels to print");
    const p1=el("button","btn ghost sm","Print"); p1.type="button"; p1.onclick=()=>{ const k=Math.max(1,Math.min(200,parseInt(n.value,10)||1)); MC.printItems([[bcLabelItem(it),k]]); };
    ac.append(pv, n, p1);
    if(s.code && s.k==="meehl"){ const rm=el("button","btn ghost sm",BC.ask==="rm:"+it.vid?"Tap again to remove":"Remove code"); rm.type="button"; rm.title="Take the Meehl code off this product (labels already printed stop scanning)";
      rm.onclick=async()=>{ if(BC.ask!=="rm:"+it.vid){ BC.ask="rm:"+it.vid; renderBoard(); return; } try{ const r=await apiJ("/api/barcodes",{action:"remove", vid:it.vid}); MC.setBarcodes(r.map); codeIndex.delete(norm(s.code)); }catch(e){ MC.toast(errMsg(e),"bad"); } BC.ask=""; renderBoard(); }; ac.append(rm); }
    r.append(cb, nm, bc, up, ac); t.append(r);
  }
  c.append(t);
  if(list.length>300) c.append(el("p","hint","Showing 300 of "+list.length+". Search to narrow it down."));
  v.append(c);
  if(BC.flash){ const fr=v.querySelector(".flashrow"); if(fr) fr.scrollIntoView({block:"center"}); BC.flash=""; }
}

// ===== Shipped =====
const SP={days:1, data:null, err:"", q:"", ask:"", busy:"", track:{}, loading:false};
function spLoad(){
  if(SP.loading) return; SP.loading=true; SP.err="";
  apiJ("/api/ship/shipped?days="+SP.days).then(r=>{ SP.data=r; }).catch(e=>{ SP.err=errMsg(e); }).finally(()=>{ SP.loading=false; if(mode==="batch" && BT.view==="shipped") renderBoard(); });
}
async function spReprint(x){
  SP.busy="p:"+x.label_id; renderBoard();
  try{ await MC.printShipPdf(await (await authBlob("/api/ship/label?id="+encodeURIComponent(x.label_id))).arrayBuffer()); MC.toast("Label sent to the printer","ok"); }
  catch(e){ MC.toast("Couldn't get the label: "+errMsg(e),"bad"); }
  SP.busy=""; renderBoard();
}
async function spVoid(x){
  if(SP.ask!=="v:"+x.label_id){ SP.ask="v:"+x.label_id; renderBoard(); return; }
  SP.ask=""; SP.busy="v:"+x.label_id; renderBoard();
  try{ const r=await apiJ("/api/ship/void",{label_id:x.label_id}); if(r.ok){ x.voided=true; x.status="voided"; MC.toast("Label voided. The carrier refunds it in a few days.","ok"); } else MC.toast("Not voided: "+(r.message||"the carrier refused (it may already be scanned)."),"bad"); }
  catch(e){ MC.toast(errMsg(e),"bad"); }
  SP.busy=""; renderBoard();
}
async function spTrack(x){
  SP.track[x.label_id]={loading:true}; renderBoard();
  try{ SP.track[x.label_id]=await apiJ("/api/ship/track?id="+encodeURIComponent(x.label_id)); }catch(e){ SP.track[x.label_id]={err:errMsg(e)}; }
  renderBoard();
}
function spOpen(num){ setMode("pick"); $("orderInput").value=String(num); loadOrder(); }
async function spReship(x){
  const m=modal("Reship order #"+x.order, 620);
  m.box.append(el("p","hint","Makes a new order (R"+x.order+"-…) in ShipStation with the same address and the items you pick, at $0. Then buy its label on the Pack screen as usual: the price shows before anything is bought."));
  const body=el("div"); body.append(el("p","hint","Loading the order…")); m.box.append(body);
  let s; try{ s=(await apiJ("/api/ship/get?id="+encodeURIComponent(x.shipment_id))).shipment; }catch(e){ body.textContent=""; body.append(el("div","err",errMsg(e))); m.box.append(rowOf(cancelBtn(m.close))); return; }
  body.textContent="";
  const a=s.ship_to||{}; body.append(el("div","bt-sub",[a.name,a.line1,a.line2,[a.city,a.state,a.zip].filter(Boolean).join(" "),a.country].filter(Boolean).join(", ")));
  const qs=[];
  for(const it of s.items||[]){ const row=el("div","bt-pkg"); const q=el("input","bt-oz"); q.type="number"; q.min="0"; q.max=String(it.qty||1); q.value=String(it.qty||1); q.style.width="64px"; q.setAttribute("aria-label","Quantity of "+it.sku);
    const sku=resolve(it.sku)||it.sku; row.append(q, el("span",null,(sku&&CAT.i[sku]?itemName(sku):it.name)+" · "), el("span","bt-sub mono",it.sku)); body.append(row); qs.push([it,q]); }
  const why=el("select","bt-sel"); ["Lost in transit","Arrived damaged","Wrong item sent","Missing item","Other"].forEach(t=>why.append(new Option(t,t)));
  const note=el("input","txt"); note.placeholder="Note (optional)"; note.style.font="500 14px var(--f-body)";
  const sc=el("label","bt-chk"); const scb=el("input"); scb.type="checkbox"; scb.checked=true; sc.append(scb, el("span",null,"Take the reshipped items out of store stock (tracked items only)"));
  if(typeof ONHAND27!=="undefined" && ONHAND27){ scb.checked=false; sc.style.display="none"; } // on-hand counts: the reship's label takes the stock out
  body.append(lblEl("Reason"), why, note, sc);
  const out=el("div"); body.append(out);
  const go=el("button","btn","Create reship order"); go.type="button";
  go.onclick=async()=>{
    const items=qs.map(([it,q])=>({sku:it.sku, qty:Math.max(0,parseInt(q.value,10)||0)})).filter(i=>i.qty>0);
    if(!items.length){ out.textContent=""; out.append(el("div","err","Pick at least one item.")); return; }
    go.disabled=true; go.textContent="Creating…";
    try{
      const r=await apiJ("/api/ship/reship",{shipment_id:x.shipment_id, items, reason:why.value+(note.value.trim()?": "+note.value.trim():""), who:MC.cfg.who||""});
      let stockMsg="";
      if(scb.checked){ const by=new Map(); for(const i of items){ const sku=resolve(i.sku)||i.sku; const st=stockOf(sku); const vid=vidOf(sku); if(vid && st && !st.unlimited && !st.pack) by.set(vid,(by.get(vid)||0)+i.qty); }
        if(by.size){ try{ await apiJ("/api/stock/adjust",{dec:[...by.entries()].map(([variantId,quantity])=>({variantId,quantity})), key:"reship-"+r.number}); stockMsg=" Stock updated."; loadStock(); }catch(e){ stockMsg=" Stock NOT changed ("+errMsg(e)+")."; } } }
      out.textContent=""; const ok=el("div","note-box ok"); ok.append(document.createTextNode("Reship order "+r.number+" created."+stockMsg+" "));
      const op=el("button","btn sm","Open it on the Pack screen"); op.type="button"; op.onclick=()=>{ m.close(); spOpen(r.number); }; ok.append(op); out.append(ok);
      go.remove(); if(typeof loadQueue==="function") setTimeout(loadQueue,1500); beep(true);
    }catch(e){ go.disabled=false; go.textContent="Create reship order"; out.textContent=""; out.append(el("div","err",errMsg(e))); beep(false); }
  };
  m.box.append(rowOf(go, cancelBtn(m.close)));
}
function spEmail(x){
  const first=(x.name||"").split(" ")[0]||"there";
  const sub="Your Meehl Solutions order #"+x.order+" has shipped";
  const body="Hi "+first+",\n\nYour order #"+x.order+" is on its way. Tracking number: "+x.tracking+" ("+svcTxt(x.service)+").\n\nThanks,\nMeehl Solutions";
  composeMail({title:"Tracking email · #"+x.order, to:x.email||"", subject:sub, text:body, order:String(x.order||""), kind:"shipped"});
}
function renderShipped(v){
  const c=el("div","card");
  const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no","Shipped"), el("div","who","Every label bought in ShipStation (this station or not). Reprint, track, void, or reship."));
  const rf=el("button","btn ghost sm",SP.loading?"Loading…":"Refresh"); rf.type="button"; rf.onclick=()=>{ SP.data=null; spLoad(); renderBoard(); };
  head.append(hl, rf); c.append(head);
  const chips=el("div","qchips"); [[1,"Today"],[3,"Last 3 days"],[7,"7 days"],[30,"30 days"],[60,"60 days"]].forEach(([d,t])=>{ const b=el("button","qchip"+(SP.days===d?" on":""),t); b.type="button"; b.onclick=()=>{ SP.days=d; SP.data=null; spLoad(); renderBoard(); }; chips.append(b); });
  c.append(chips);
  const q=el("input","txt"); q.id="spQ"; q.placeholder="Filter: name, order #, tracking (older orders: Customer lookup, F10)"; q.value=SP.q; q.style.cssText="width:100%;margin-top:10px;font:500 15px var(--f-body)";
  q.oninput=()=>{ SP.q=q.value; const pos=q.selectionStart; renderBoard(); const n=$("spQ"); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(e){} } };
  c.append(q);
  if(SP.err){ c.append(el("div","err",SP.err)); v.append(c); return; }
  if(!SP.data){ c.append(el("p","hint","Loading labels…")); v.append(c); if(!SP.loading) spLoad(); return; }
  const L=SP.data.labels||[]; const live=L.filter(x=>!x.voided);
  const tiles=el("div","eod-tiles"); [["Labels",String(live.length)],["Postage",money2(live.reduce((a,x)=>a+(+x.cost||0),0))],["Voided",String(L.length-live.length)],["Orders",String(new Set(live.map(x=>x.order).filter(Boolean)).size)]].forEach(([k,n])=>{ const t=el("div","eod-tile"); t.append(el("div","k",k), el("div","v",n)); tiles.append(t); });
  c.append(tiles);
  const words=norm(SP.q).split(/\s+/).filter(Boolean);
  const list=L.filter(x=>{ const hay=norm([x.order,x.name,x.tracking,x.email,x.service,x.who,(x.merged||[]).join(" ")].join(" ")); return words.every(w=>hay.includes(w)); });
  if(!list.length){ c.append(el("p","hint",L.length?"Nothing matches.":"No labels "+(SP.days===1?"today":"in this range")+" yet.")); v.append(c); return; }
  for(const x of list){
    const r=el("div","sp-row"+(x.voided?" void":""));
    const top=el("div","sp-top");
    const d=new Date(x.created);
    top.append(el("span","bt-sub",(SP.days>1?d.toLocaleDateString(undefined,{month:"numeric",day:"numeric"})+" ":"")+d.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})),
      el("b",null,x.order?"#"+x.order:"(no order #)"), el("span",null,x.name||""), el("span","bt-sub",svcTxt(x.service)), el("span","mono",x.tracking||""), el("b",null,money2(x.cost)));
    const tags=el("span","qtags");
    if(x.voided) tags.append(el("span","tag bad","Voided"));
    if(x.is_return) tags.append(el("span","tag warn","Return label"));
    if(x.ship_date && x.ship_date>todayYmd()) tags.append(el("span","tag warn","Ships "+fmtDay(x.ship_date)));
    if((x.merged||[]).length) tags.append(el("span","tag","+ #"+x.merged.join(", #")));
    if(/^R/.test(String(x.order))) tags.append(el("span","tag warn","Reship"));
    if(x.who) tags.append(el("span","tag","by "+x.who));
    top.append(tags); r.append(top);
    const acts=el("div","bt-pk"); acts.style.flexWrap="wrap";
    const mk=(t,fn,cls)=>{ const b=el("button","btn sm "+(cls||"ghost"),t); b.type="button"; b.onclick=fn; acts.append(b); return b; };
    if(!x.voided){
      mk(SP.busy==="p:"+x.label_id?"Getting label…":"Reprint",()=>spReprint(x)).disabled=!!SP.busy;
      mk("Track",()=>spTrack(x));
      if(x.email && x.order && !x.is_return) mk("Email tracking",()=>spEmail(x));
    }
    if(x.order) mk("Open order",()=>spOpen(x.order));
    if(x.shipment_id && !x.is_return) mk("Reship…",()=>spReship(x));
    if(typeof spExtraActs==="function") spExtraActs(x, mk);
    if(!x.voided){ const vb=mk(SP.busy==="v:"+x.label_id?"Voiding…":SP.ask==="v:"+x.label_id?"Tap again to void "+money2(x.cost):"Void", ()=>spVoid(x), SP.ask==="v:"+x.label_id?"buy":"ghost"); vb.disabled=!!SP.busy; vb.title="Cancel this label for a refund (only if it hasn't been scanned by the carrier)"; }
    r.append(acts);
    const tr=SP.track[x.label_id];
    if(tr){ const tb=el("div","bt-sub"); tb.style.marginTop="6px";
      if(tr.loading) tb.textContent="Checking tracking…"; else if(tr.err) tb.textContent="Tracking: "+tr.err;
      else { tb.append(el("b",null,(tr.status||"No status yet")+(tr.eta?" · ETA "+new Date(tr.eta).toLocaleDateString(undefined,{weekday:"short",month:"short",day:"numeric"}):""))); (tr.events||[]).slice(0,4).forEach(e=>tb.append(el("div",null,new Date(e.at).toLocaleString([], {month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"})+" · "+e.desc+(e.where?" · "+e.where:"")))); }
      r.append(tb); }
    c.append(r);
  }
  if(SP.data.more) c.append(el("p","hint","Showing the newest 800 labels. Pick a shorter range or use Customer lookup."));
  v.append(c);
}

// ===== wiring: header tabs, views, scanning =====
const SIDE6=["barcodes","shipped"];
const _renderBoard6=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const tb=$("tabBarcodes"), ts=$("tabShipped");
  if(tb) tb.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="barcodes"));
  if(ts) ts.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="shipped"));
  if(SIDE6.includes(BT.view)){
    ["tabBatch","tabPickup","tabSell"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); });
    v.textContent=""; return BT.view==="barcodes" ? renderBarcodes(v) : renderShipped(v);
  }
  _renderBoard6();
};
const _boardScan6=boardScan;
boardScan=function(code){
  if(BT.view==="barcodes"){
    const sku=resolve(code); const it=bcCatalog().find(x=>(sku && x.sku===sku) || norm(x.sku)===norm(code) || (MC.bcReg[x.vid]||{}).upc===String(code).replace(/\D/g,""));
    if(it){ BC.q=""; BC.f="all"; BC.flash=it.vid; renderBoard(); feedback("ok",it.n+(it.o?" · "+it.o:"")+": "+(bcState(it).txt||"needs a code"), code); beep(true); return; }
    const d=String(code).replace(/\D/g,"");
    if(/^\d{8}$|^\d{12,14}$/.test(d)){ BC.scanned=d; BC.f="all"; renderBoard(); feedback("warn","New barcode "+d+". Find the product and press “Use "+d+"”.", code); beep(true); return; }
    feedback("bad","Unknown barcode", code); beep(false); return;
  }
  if(BT.view==="shipped"){ SP.q=String(code).trim(); renderBoard(); feedback("idle","Filtered by "+SP.q, code); return; }
  return _boardScan6(code);
};
(function(){
  const after=$("tabSell")||$("tabPickup")||$("tabBatch"); if(!after || $("tabShipped")) return;
  const mkTab=(id,txt,title,view,focus)=>{ const b=el("button",null,txt); b.id=id; b.type="button"; b.setAttribute("aria-pressed","false"); b.title=title;
    b.onclick=()=>{ BT.view=view; if(view==="shipped"){ SP.data=null; } else MC.loadBarcodes().then(()=>{ if(BT.view==="barcodes") renderBoard(); }); setMode("batch"); setTimeout(()=>{ const q=$(focus); if(q) q.focus(); },50); }; return b; };
  const s=mkTab("tabShipped","Shipped","Labels bought today and earlier: reprint, track, void, reship","shipped","spQ");
  const b=mkTab("tabBarcodes","Barcodes","Barcodes for every product label","barcodes","bcQ");
  after.after(s); s.after(b);
  const tb=$("tabBatch"); const old=tb.onclick; tb.onclick=()=>{ if(SIDE6.includes(BT.view)) BT.view="list"; old(); };
})();
const _setMode6=setMode;
setMode=function(m){ if(m!=="batch"){ ["tabShipped","tabBarcodes"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); }); } return _setMode6(m); };
(function(){ const s=document.createElement("style"); s.textContent=
  ".bc-t .bt-row{grid-template-columns:34px minmax(200px,1.6fr) minmax(150px,1fr) minmax(170px,1fr) minmax(240px,1.4fr)}"+
  ".mono{font-family:var(--f-mono)} .flashrow{animation:flash 1.2s;outline:2px solid var(--brand)}"+
  ".sp-row{border-top:1px solid var(--line);padding:10px 0;display:grid;gap:6px}.sp-row.void .sp-top>*:not(.qtags){opacity:.55;text-decoration:line-through}"+
  ".sp-top{display:grid;grid-template-columns:90px 90px minmax(120px,1fr) minmax(140px,1fr) minmax(170px,1.2fr) 80px;gap:10px;align-items:center;font-size:14px}.sp-top .qtags{grid-column:2/-1}"+
  "@media (max-width:900px){.sp-top,.bc-t .bt-row{grid-template-columns:1fr 1fr}}";
  document.head.append(s); })();
MC.loadBarcodes(); setTimeout(()=>MC.loadBarcodes(), 4000);
