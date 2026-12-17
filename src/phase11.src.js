/* ---------- Phase 11: one-off fix for labels bought as USPS Media Mail ---------- */
const MF={rows:null, busy:"", ask:"", err:""};
const isMedia = x => /media|library/i.test(String(x.service||""));
async function mfLoad(){
  MF.rows=null; MF.err=""; renderBoard();
  try{ const r=await apiJ("/api/ship/shipped?days=1");
    // an order that already has a newer, live label was shipped again: leave it off the list
    const live=new Set((r.labels||[]).filter(x=>!x.voided && !isMedia(x) && x.shipment_id).map(x=>x.shipment_id)); MF.redone=0;
    MF.rows=(r.labels||[]).filter(x=>isMedia(x) && !x.is_return && !(x.voided && live.has(x.shipment_id) && ++MF.redone)).map(x=>Object.assign(x,{scan:x.voided?"voided":"checking", on:false, voidOk:!!x.voided}));
  }catch(e){ MF.err=errMsg(e); MF.rows=[]; }
  renderBoard();
  await pool(MF.rows.filter(x=>!x.voidOk), 4, async x=>{ try{ const t=await apiJ("/api/ship/track?id="+encodeURIComponent(x.label_id));
      const real=(t.events||[]).filter(e=>!/label (was )?created|pre-?shipment|shipping label|awaiting item|shipment information|electronically/i.test(e.desc||""));
      x.scan=real.length?"scanned":"not"; x.scanTxt=real.length?(real[0].desc||t.status):(t.status||"Label created, not scanned");
    }catch(e){ x.scan="unknown"; x.scanTxt=errMsg(e); } x.on=x.scan==="not"; renderBoard(); });
}
function renderMediaFix(v){
  const c=el("div","card"); const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no","Fix Media Mail labels"), el("div","who","Labels bought today as USPS Media Mail (only allowed for books and media). Ones USPS hasn't scanned yet can be voided for a refund and shipped again with a proper service. Ones already scanned are on their way: they can't be voided."));
  const bk=el("button","btn ghost sm","Back to Shipped"); bk.type="button"; bk.onclick=()=>{ BT.view="shipped"; renderBoard(); }; head.append(hl, bk); c.append(head);
  if(MF.err) c.append(el("div","err",MF.err));
  if(!MF.rows){ c.append(el("p","hint","Loading…")); v.append(c); return; }
  if(MF.redone) c.append(el("p","hint",MF.redone+" voided label"+(MF.redone===1?" is":"s are")+" hidden because the order already has a new label."));
  if(!MF.rows.length){ c.append(el("p","hint","No Media Mail labels left. 🎉")); v.append(c); return; }
  const t=el("div","bt-table mf-t"); const h=el("div","bt-row bt-h"); ["","Order","Customer","Bought","Cost","USPS status"].forEach(s=>h.append(el("span",null,s))); t.append(h);
  for(const x of MF.rows){ const r=el("div","bt-row"+(x.on?" on":"")); r.style.cursor="default";
    const cb=el("input"); cb.type="checkbox"; cb.checked=!!x.on; cb.disabled=x.scan==="checking"||x.voidOk||!!MF.busy; cb.onchange=()=>{ x.on=cb.checked; renderBoard(); };
    const st=el("div"); st.append(el("span","tag "+(x.voidOk?"ok":x.scan==="not"?"ok":x.scan==="scanned"?"bad":"warn"), x.voidOk?"Voided":x.voidErr?"Not voided":x.scan==="not"?"Not scanned yet":x.scan==="scanned"?"Already scanned":x.scan==="checking"?"Checking…":"Unknown"));
    st.append(el("div","bt-sub",x.voidErr||x.scanTxt||""));
    r.append(cb, el("b",null,"#"+x.order), el("span",null,x.name||""), el("span","bt-sub",new Date(x.created).toLocaleString([], {month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"})+(x.who?" · "+x.who:"")), el("span",null,money2(x.cost)), st); t.append(r); }
  c.append(t);
  const sel=MF.rows.filter(x=>x.on && !x.voidOk); const voided=MF.rows.filter(x=>x.voidOk);
  const bar=el("div","bt-bar");
  bar.append(el("div","bt-count", MF.busy==="void"?"Voiding…":sel.length+" ticked · refund "+money2(sel.reduce((a,x)=>a+x.cost,0))+(voided.length?" · "+voided.length+" voided":"")));
  const vb=el("button","btn "+(MF.ask==="void"?"buy":"ghost"), MF.ask==="void"?"Tap again to void "+sel.length+" label"+(sel.length===1?"":"s"):"Void "+sel.length+" ticked"); vb.type="button"; vb.disabled=!sel.length||!!MF.busy;
  vb.onclick=async()=>{ if(MF.ask!=="void"){ MF.ask="void"; renderBoard(); return; } MF.ask=""; MF.busy="void"; renderBoard();
    for(const x of sel){ try{ const r=await apiJ("/api/ship/void",{label_id:x.label_id}); if(r.ok){ x.voidOk=true; x.on=false; } else x.voidErr="USPS refused: "+(r.message||"maybe already scanned"); }catch(e){ x.voidErr=errMsg(e); } renderBoard(); }
    MF.busy=""; renderBoard(); MC.toast("Done. Now press “Ship these again” to buy proper labels.","ok"); };
  const rs=el("button","btn", "Ship "+voided.length+" again in a batch"); rs.type="button"; rs.disabled=!voided.length||!!MF.busy;
  rs.onclick=async()=>{ MF.busy="load"; renderBoard(); const xs=[]; const prev=new Map();
    // one order can have several voided labels (bought twice): load each order once, using its newest label's boxes
    const seen=new Set();
    for(const x of voided.slice().sort((a,b)=>String(b.created).localeCompare(String(a.created)))){ if(!x.shipment_id || seen.has(x.shipment_id)) continue; seen.add(x.shipment_id);
      try{ const r=await apiJ("/api/ship/get?id="+encodeURIComponent(x.shipment_id)); if(r.shipment){ xs.push(r.shipment); prev.set(r.shipment.shipment_id, x.pk||[]); } }catch(e){} }
    MF.busy=""; if(!xs.length){ MC.toast("Couldn't load those orders from ShipStation","bad"); renderBoard(); return; }
    const notPending=xs.filter(s=>s.status && s.status!=="pending"); if(notPending.length) MC.toast(notPending.length+" order(s) aren't back in Awaiting Shipment yet. Give ShipStation a minute, then try again.","bad");
    // boxes the old labels used: same size and weight, so nobody has to re-weigh (set before rating starts)
    // these already had labels, so they were packed: a backorder mark or stock count doesn't keep them out
    BT.okBO=BT.okBO||new Set(); xs.forEach(s=>BT.okBO.add(s.shipment_id));
    openBatch(xs.filter(s=>!s.status || s.status==="pending"), rows=>{ for(const r of rows){ if(r.st!=="setup") continue;
      const pk=[r.x, ...r.also].flatMap(y=>prev.get(y.shipment_id)||[]); if(!pk.length || !pk.every(p=>p.oz>0)) continue;
      r.pk=pk.map(p=>{ const B=BOXES.find(b=>+b.l===+p.l && +b.w===+p.w && +b.h===+p.h)||BOXES[0]||{name:"Box"}; return {box:B.name, l:+p.l||+B.l, w:+p.w||+B.w, h:+p.h||+B.h, oz:Math.round(p.oz*10)/10}; }); r.st="new"; } }); };
  const rf=el("button","btn ghost","Check again"); rf.type="button"; rf.disabled=!!MF.busy; rf.onclick=mfLoad;
  bar.append(vb, rs, rf); v.append(c, bar);
}
const _renderBoard11=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  if(BT.view==="mediafix"){ v.textContent=""; return renderMediaFix(v); }
  _renderBoard11();
  if(BT.view==="shipped" && SP.data && (SP.data.labels||[]).some(x=>isMedia(x) && !x.voided)){
    const card=v.querySelector(".card"); if(card && !card.querySelector(".mf-note")){ const nb=el("div","note-box mf-note"); const n=(SP.data.labels||[]).filter(x=>isMedia(x)&&!x.voided).length;
      nb.append(document.createTextNode(n+" label"+(n===1?"":"s")+" here were bought as USPS Media Mail, which isn't allowed for these products. ")); const b=el("button","btn sm","Fix Media Mail labels"); b.type="button"; b.onclick=()=>{ BT.view="mediafix"; mfLoad(); }; nb.append(b);
      const hd=card.querySelector(".order-head"); if(hd) hd.after(nb); else card.prepend(nb); } }
};
(function(){ const s=document.createElement("style"); s.textContent=".mf-t .bt-row{grid-template-columns:34px 120px minmax(140px,1fr) 150px 80px minmax(200px,1.3fr);align-items:center}"; document.head.append(s); })();
