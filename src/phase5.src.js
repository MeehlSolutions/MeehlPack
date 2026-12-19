/* ---------- Phase 5: Sell tab: cash sales (walk-in) and manual orders, both take items out of Squarespace stock ---------- */
const SL={kind:"cash", lines:[], q:"", pay:"Cash", customer:"", note:"", ship:"", stock:true, to:{country:"US"}, busy:false, err:"", done:null, list:null, undoAsk:null};
function sellCatalog(){
  const out=[], seen=new Set(); const pk=new Set(ppDefs().map(d=>d.sku));
  for(const sku of Object.keys(CAT.i)){ if(pk.has(sku) || PRE_RX.test(sku)) continue; seen.add(norm(sku)); out.push({sku, name:itemName(sku)+(itemOpt(sku)?" · "+itemOpt(sku):"")}); }
  for(const v of STK.values()){ if(!v.sku || seen.has(norm(v.sku))) continue; seen.add(norm(v.sku)); out.push({sku:v.sku, name:v.name||v.sku}); }
  return out;
}
const PRE_RX=/^MS-TRK-PRE/i;
function vidOf(sku){ const v=Object.keys(CAT.v).find(k=>CAT.v[k][0]===sku); if(v) return v; const s=STK.get(sku)||STK.get(norm(sku)); return s&&s.vid||null; }
function stockTxt(sku){ const s=stockOf(sku); if(!s) return {t:"stock unknown",c:"tag"}; if(s.unlimited) return {t:"not tracked",c:"tag"}; return {t:s.qty+" in stock", c:s.qty>0?"tag ok":"tag bad"}; }
function sellAdd(sku, name){ const l=SL.lines.find(x=>x.sku===sku); if(l) l.qty++; else SL.lines.push({sku, name:name||itemName(sku), qty:1, price:""}); SL.q=""; SL.done=null; beep(true); renderBoard(); }
const _boardScan5=boardScan;
boardScan=function(code){
  if(BT.view!=="sell") return _boardScan5(code);
  const sku=resolve(code) || (STK.get(norm(code))&&STK.get(norm(code)).sku);
  if(sku){ sellAdd(sku); feedback("ok","Added "+itemName(sku), code); return; }
  beep(false); feedback("bad","Unknown barcode. Search by name instead.", code);
};
async function sellStock(dir){ // dir -1 = take out, +1 = put back
  const by=new Map(), skipped=[];
  for(const l of SL.lines){ const s=stockOf(l.sku); const vid=vidOf(l.sku);
    if(!SL.stock || !vid || !s || s.unlimited || s.pack){ l.stock=false; if(SL.stock) skipped.push(l.name); continue; }
    l.stock=true; by.set(vid,(by.get(vid)||0)+l.qty); }
  if(!by.size) return {key:"", skipped};
  const ops=[...by.entries()].map(([variantId,quantity])=>({variantId,quantity}));
  const key="sale-"+(crypto.randomUUID?crypto.randomUUID():Date.now());
  await apiJ("/api/stock/adjust", dir<0?{dec:ops, key}:{inc:ops, key});
  return {key, skipped};
}
async function sellSubmit(){
  if(SL.busy) return; SL.err="";
  if(!SL.lines.length){ SL.err="Add at least one item."; return renderBoard(); }
  if(SL.kind==="manual"){ const t=SL.to; const miss=["name","line1","city","zip"].filter(k=>!String(t[k]||"").trim()); if((t.country||"US")==="US" && !String(t.state||"").trim()) miss.push("state");
    if(miss.length){ SL.err="Fill in the address: "+miss.join(", ")+"."; return renderBoard(); } }
  SL.busy=true; renderBoard();
  let order="", stockKey="", stockErr="", skipped=[];
  try{
    if(SL.kind==="manual"){ const r=await apiJ("/api/ship/manual",{to:SL.to, items:SL.lines.map(l=>({sku:l.sku, name:l.name, qty:l.qty, price:+l.price||0})), note:SL.note, ship:+SL.ship||0, who:MC.cfg.who||""}); order=r.number; SL.made=r; }
    // on-hand counts: a manual order's stock comes off when its label is bought, a counter sale's right now
    if(!(SL.kind==="manual" && typeof ONHAND27!=="undefined" && ONHAND27)) try{ const s=await sellStock(-1); stockKey=s.key; skipped=s.skipped; }catch(e){ stockErr=errMsg(e); }
    const rec=(await apiJ("/api/sales",{action:"add", kind:SL.kind, lines:SL.lines, pay:SL.kind==="cash"?SL.pay:"", customer:SL.kind==="cash"?SL.customer:SL.to.name, note:SL.note, order, ship:SL.kind==="manual"?+SL.ship||0:0, stockKey, stockErr, who:MC.cfg.who||""})).rec;
    SL.done={rec, skipped, stockErr}; SL.list=null;
    if(typeof chime==="function") chime();
    MC.toast(SL.kind==="cash"?"Sale recorded · "+money2(rec.total):"Order "+order+" created in ShipStation", "ok");
    if(stockErr) MC.toast("Stock NOT changed in Squarespace: "+stockErr,"bad");
    SL.lines=[]; SL.customer=""; SL.note=""; SL.ship=""; SL.to={country:"US"};
    if(SL.kind==="manual") setTimeout(loadQueue, 2500);
    if(SL.kind==="cash" && SL.receipt) printReceipt(rec).catch(e=>MC.toast(errMsg(e),"bad"));
  }catch(e){ SL.err=errMsg(e); beep(false); }
  SL.busy=false; renderBoard(); MC.renderStats("stats");
}
async function sellUndo(rec){
  if(SL.undoAsk!==rec.id){ SL.undoAsk=rec.id; renderBoard(); setTimeout(()=>{ if(SL.undoAsk===rec.id){ SL.undoAsk=null; renderBoard(); } },5000); return; }
  SL.undoAsk=null; SL.busy=true; renderBoard();
  try{
    const back=rec.lines.filter(l=>l.stock); if(back.length && rec.stockKey){ const keep=SL.lines, keepStock=SL.stock; SL.lines=back.map(l=>Object.assign({},l)); SL.stock=true; try{ await sellStock(+1); } finally { SL.lines=keep; SL.stock=keepStock; } }
    await apiJ("/api/sales",{action:"undo", id:rec.id, who:MC.cfg.who||""}); SL.list=null;
    MC.toast("Sale undone"+(back.length?", stock put back":""),"ok"); loadStock();
  }catch(e){ SL.err=errMsg(e); }
  SL.busy=false; renderBoard();
}
async function printReceipt(rec){
  const L=await pdfLib(); const doc=await L.PDFDocument.create(); const S=await sheet(doc,"RECEIPT "+rec.id); const {F,M,W}=S; S.newPage();
  let logo=null; try{ logo=await doc.embedPng(Uint8Array.from(atob(LOGO_PNG),c=>c.charCodeAt(0))); }catch(e){}
  if(logo){ const lw=110, lh=lw*logo.height/logo.width; S.page.drawImage(logo,{x:M, y:S.y-lh, width:lw, height:lh}); S.page.drawText("RECEIPT",{x:W-M-F.b.widthOfTextAtSize("RECEIPT",11), y:S.y-14, size:11, font:F.b}); S.y-=lh+6; }
  else S.text("MEEHL SOLUTIONS", F.b, 20);
  S.rule(1.5); S.text(new Date(rec.t).toLocaleString("en-US",{month:"long",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}), F.r, 11);
  if(rec.customer) S.text(rec.customer, F.b, 12);
  S.y-=2; S.rule(1);
  for(const l of rec.lines){ const nl=wrapTxt(F.b, l.name, 11, W-2*M-90); S.need(nl.length*14+12); const top=S.y;
    S.page.drawText(String(l.qty),{x:M, y:top-13, size:12, font:F.b}); let y=top; nl.forEach(t=>{ S.page.drawText(t,{x:M+24,y:y-12,size:11,font:F.b}); y-=14; });
    const amt=money2(l.qty*l.price); S.page.drawText(amt,{x:W-M-F.b.widthOfTextAtSize(amt,11), y:top-12, size:11, font:F.b});
    S.page.drawText(safeTxt(F.m,l.sku||""),{x:M+24,y:y-8,size:7,font:F.m}); S.y=y-12; S.rule(0.4); }
  S.y-=4; const tot="TOTAL "+money2(rec.total); S.page.drawText(tot,{x:W-M-F.b.widthOfTextAtSize(tot,16), y:S.y-16, size:16, font:F.b}); S.y-=24;
  if(rec.pay) S.text("Paid by "+rec.pay, F.r, 11);
  S.need(40); S.y-=8; S.text("Thank you!", F.b, 13); S.text("meehlsolutions.com", F.r, 10); S.footer();
  const bytes=await doc.save(); await MC.printShipPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength));
}
function renderSell(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const l=el("div"); l.append(el("div","order-no","Sell"), el("div","who","Walk-in cash sales and manual orders. Both take the items out of Squarespace stock (tracked items only)."));
  const bk=el("button","btn ghost sm","Back to orders"); bk.type="button"; bk.onclick=()=>{ BT.view="list"; renderBoard(); }; head.append(l,bk); c.append(head);
  const seg=el("div","seg"); seg.style.marginTop="10px"; [["cash","Cash sale (walk-in)"],["manual","Manual order (we ship it)"]].forEach(([k,t])=>{ const b=el("button",null,t); b.type="button"; b.setAttribute("aria-pressed",String(SL.kind===k)); b.onclick=()=>{ SL.kind=k; SL.err=""; SL.done=null; renderBoard(); }; seg.append(b); }); c.append(seg);
  // search
  const sr=el("div"); sr.style.cssText="position:relative;margin-top:12px";
  const q=el("input","txt"); q.id="sellQ"; q.placeholder="Scan an item, or type a product name or SKU"; q.value=SL.q; q.autocomplete="off"; q.style.cssText="width:100%;font:500 17px var(--f-body)";
  const sug=el("div","sell-sug");
  const draw=()=>{ sug.textContent=""; const t=norm(q.value); if(t.length<2) return; const words=q.value.toLowerCase().split(/\s+/).filter(Boolean);
    const hits=sellCatalog().filter(x=>norm(x.sku).includes(t) || words.every(w=>x.name.toLowerCase().includes(w))).slice(0,8);
    hits.forEach((h,i)=>{ const b=el("button","sell-hit"); b.type="button"; const st=stockTxt(h.sku); b.append(el("span",null,h.name), el("span","bt-sub",h.sku), el("span",st.c,st.t)); b.onclick=()=>sellAdd(h.sku,h.name); if(i===0) b.dataset.first="1"; sug.append(b); });
    if(!hits.length) sug.append(el("div","hint","No product matches.")); };
  q.oninput=()=>{ SL.q=q.value; draw(); };
  q.onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); e.stopPropagation(); const sku=resolve(q.value.trim()); if(sku) return sellAdd(sku); const f=sug.querySelector("[data-first]"); if(f) f.click(); } };
  sr.append(q,sug); c.append(sr); draw();
  // lines
  if(SL.lines.length){ const t=el("div","bt-table"); t.style.marginTop="10px";
    const h=el("div","bt-row bt-h"); h.style.gridTemplateColumns="minmax(200px,2fr) 110px 80px 100px 90px 40px"; ["Item","Stock","Qty","Price each","Line",""].forEach(x=>h.append(el("span",null,x))); t.append(h);
    SL.lines.forEach((ln,i)=>{ const r=el("div","bt-row"); r.style.cssText="grid-template-columns:minmax(200px,2fr) 110px 80px 100px 90px 40px;cursor:default;align-items:center";
      const nm=el("div"); nm.append(el("div",null,ln.name), el("div","bt-sub",ln.sku)); const st=stockTxt(ln.sku);
      const qn=el("input","bt-oz"); qn.type="number"; qn.min="1"; qn.value=ln.qty; qn.onchange=()=>{ ln.qty=Math.max(1,parseInt(qn.value,10)||1); renderBoard(); };
      const pr=el("input","bt-oz"); pr.type="number"; pr.min="0"; pr.step="0.01"; pr.placeholder="0.00"; pr.value=ln.price; pr.onchange=()=>{ ln.price=pr.value; renderBoard(); };
      const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.setAttribute("aria-label","Remove "+ln.name); rm.onclick=()=>{ SL.lines.splice(i,1); renderBoard(); };
      r.append(nm, el("span",st.c,st.t), qn, pr, el("b",null,money2(ln.qty*(+ln.price||0))), rm); t.append(r); });
    c.append(t); }
  else c.append(el("p","hint","No items yet. Scan a barcode or search above."));
  // details
  const f=el("div"); f.style.cssText="display:grid;gap:8px;margin-top:12px";
  const inp=(ph,val,on,w)=>{ const x=el("input","txt"); x.placeholder=ph; x.value=val||""; x.oninput=()=>on(x.value); x.style.font="500 15px var(--f-body)"; if(w) x.style.maxWidth=w; return x; };
  if(SL.kind==="cash"){
    const pay=el("select","bt-sel"); ["Cash","Card","Check","Venmo / Zelle / PayPal","Other"].forEach(p=>pay.append(new Option(p,p))); pay.value=SL.pay; pay.onchange=()=>{ SL.pay=pay.value; };
    const r1=rowOf(pay, inp("Customer name (optional)",SL.customer,v=>SL.customer=v)); f.append(lblEl("Payment"), r1, inp("Note (optional)",SL.note,v=>SL.note=v));
  } else {
    const t=SL.to; const g=(k,ph,w)=>inp(ph,t[k],v=>t[k]=v,w);
    f.append(lblEl("Ship to"), rowOf(g("name","Full name"), g("company","Company (optional)")), rowOf(g("line1","Street address"), g("line2","Apt, suite (optional)")),
      rowOf(g("city","City"), g("state","State","110px"), g("zip","ZIP","130px"), g("country","Country","90px")), rowOf(g("phone","Phone"), g("email","Email (for tracking)")),
      lblEl("Shipping charged ($, optional)"), inp("0.00",SL.ship,v=>SL.ship=v,"160px"), inp("Note for the packer / packing slip (optional)",SL.note,v=>SL.note=v));
  }
  if(SL.kind==="manual" && typeof ONHAND27!=="undefined" && ONHAND27) f.append(el("p","hint","Stock comes off when the label is bought."));
  else { const sk=el("label","bt-chk"); const sc=el("input"); sc.type="checkbox"; sc.checked=SL.stock; sc.onchange=()=>{ SL.stock=sc.checked; }; sk.append(sc, el("span",null,typeof ONHAND27!=="undefined" && ONHAND27?"Take these items out of stock":"Take these items out of Squarespace stock")); f.append(sk); }
  if(SL.kind==="cash"){ const rp=el("label","bt-chk"); const rc=el("input"); rc.type="checkbox"; rc.checked=!!SL.receipt; rc.onchange=()=>{ SL.receipt=rc.checked; store.set("sellReceipt",rc.checked?"1":"0"); }; rp.append(rc, el("span",null,"Print a receipt on the 4×6 printer")); f.append(rp); }
  c.append(f);
  if(SL.err) c.append(el("div","err",SL.err));
  const total=SL.lines.reduce((a,l)=>a+l.qty*(+l.price||0),0)+(SL.kind==="manual"?(+SL.ship||0):0);
  const go=el("button","btn buy", SL.busy?"Saving…": SL.kind==="cash"?"Record sale · "+money2(total):"Create order in ShipStation · "+money2(total)); go.type="button"; go.disabled=SL.busy||!SL.lines.length; if(go.disabled) go.classList.add("off"); go.onclick=sellSubmit; c.append(go);
  if(SL.kind==="manual") c.append(el("p","hint","It shows up in the orders list within a minute; pack and ship it like any other order. ShipStation may split a multi-item manual order into one order per item; the station's \"Same address\" combine puts them back in one box."));
  if(SL.done){ const d=el("div","note-box ok"); const r=SL.done.rec;
    d.append(el("div",null,(r.kind==="cash"?"Sale recorded: ":"Order "+r.order+" created: ")+r.lines.map(l=>l.qty+"× "+l.name).join(", ")+" · "+money2(r.total)));
    if(SL.done.skipped.length) d.append(el("div","bt-sub","Stock not changed (not tracked in Squarespace): "+SL.done.skipped.join(", ")));
    if(SL.done.stockErr) d.append(el("div","err sm","Squarespace stock was NOT changed: "+SL.done.stockErr));
    const acts=rowOf(); if(r.kind==="cash"){ const p=el("button","btn ghost sm","Print receipt"); p.type="button"; p.onclick=()=>printReceipt(r).catch(e=>MC.toast(errMsg(e),"bad")); acts.append(p); }
    if(r.kind==="manual"){ const o=el("button","btn ghost sm","Open it on the Pack screen"); o.type="button"; o.onclick=()=>{ setMode("pick"); $("orderInput").value=r.order; loadOrder(); }; acts.append(o); }
    d.append(acts); c.append(d); }
  // today's list
  const s=el("div","card"); v.append(s); s.append(el("div","order-no sm","Today's sales and manual orders"));
  if(SL.list==null){ s.append(el("p","hint","Loading…")); apiJ("/api/sales").then(r=>{ SL.list=r.sales||[]; renderBoard(); }).catch(e=>{ SL.list=[]; SL.err=errMsg(e); renderBoard(); }); return; }
  if(!SL.list.length){ s.append(el("p","hint","None yet today.")); return; }
  const live=SL.list.filter(x=>!x.undone); s.append(el("p","hint",live.filter(x=>x.kind==="cash").length+" cash sales · "+money2(live.filter(x=>x.kind==="cash").reduce((a,x)=>a+x.total,0))+" · "+live.filter(x=>x.kind==="manual").length+" manual orders"));
  [...SL.list].reverse().forEach(x=>{ const r=el("div","bt-lab"+(x.undone?" void":"")); r.style.gridTemplateColumns="70px 90px minmax(200px,2fr) 90px auto";
    r.append(el("span","bt-sub",new Date(x.t).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})), el("b",null,x.kind==="cash"?(x.pay||"Cash"):"Order "+x.order),
      el("span",null,(x.customer?x.customer+": ":"")+x.lines.map(l=>l.qty+"× "+l.name).join(", ")+(x.stockErr?" · stock not changed":"")+(x.who?" · "+x.who:"")), el("span",null,money2(x.total)));
    const a=el("span"); if(x.kind==="cash" && !x.undone){ const u=el("button","btn ghost sm",SL.undoAsk===x.id?"Tap again to undo":"Undo"); u.type="button"; u.disabled=SL.busy; u.onclick=()=>sellUndo(x); a.append(u); }
    r.append(a); s.append(r); });
}
// view, header tab, styles
const _renderBoard5=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const ts=$("tabSell"); if(ts){ ts.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="sell")); }
  if(BT.view==="sell"){ $("tabBatch").setAttribute("aria-pressed","false"); if($("tabPickup")) $("tabPickup").setAttribute("aria-pressed","false"); v.textContent=""; return renderSell(v); }
  _renderBoard5();
};
(function(){ const after=$("tabPickup")||$("tabBatch"); if(!after || $("tabSell")) return;
  const b=el("button",null,"Sell"); b.id="tabSell"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="Cash sale or manual order";
  b.onclick=()=>{ BT.view="sell"; SL.list=null; setMode("batch"); setTimeout(()=>{ const q=$("sellQ"); if(q) q.focus(); },50); };
  after.after(b);
  const tb=$("tabBatch"); const old=tb.onclick; tb.onclick=()=>{ if(BT.view==="sell") BT.view="list"; old(); };
})();
const _setMode5=setMode;
setMode=function(m){ if(m!=="batch" && $("tabSell")) $("tabSell").setAttribute("aria-pressed","false"); return _setMode5(m); };
SL.receipt=store.get("sellReceipt")==="1";
(function(){ const s=document.createElement("style"); s.textContent=".sell-sug{display:grid;gap:4px;margin-top:6px}.sell-hit{all:unset;box-sizing:border-box;cursor:pointer;display:grid;grid-template-columns:1fr auto auto;gap:10px;align-items:center;padding:9px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface)}.sell-hit:hover,.sell-hit:focus-visible{border-color:var(--brand);outline:none}"; document.head.append(s); })();
