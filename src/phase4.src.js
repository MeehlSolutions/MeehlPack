/* ---------- Phase 4: supplies, reorder tracker, kit planner, slip barcode, insurance/signature, tracking watch, customer lookup ---------- */
// ----- api hooks: send boxes with each label, show low-supply warnings, keep protection info -----
const _apiJ4=apiJ;
apiJ=async function(path, body){
  if(path==="/api/ship/buy" && body && !body.boxes && typeof SH!=="undefined" && SH && SH.box && body.shipment_id===SH.sid) body=Object.assign({}, body, {boxes:[SH.box.name]});
  const r=await _apiJ4(path, body);
  if(path==="/api/ship/buy" && r && r.low){ /* phase 33: no pop-up on every label; the warning icon in the header holds the list */ if(typeof warn33Low==="function") warn33Low(r.low); else if(r.low.length) MC.toast("Running low: "+r.low.map(x=>x.name+" ("+x.count+" left)").join(", "),"bad"); if(r.low.length) SUP.items=null; }
  if(path==="/api/ship/rates" && r && typeof SH!=="undefined" && SH) SH.protect=r.protect||null;
  return r;
};
const money0 = v => "$"+Math.round(+v||0).toLocaleString();

// ----- 7. supplies (boxes, tape, labels) -----
const SUP={items:null, log:[], err:""};
// Phase 36 (Patrick, Dec 21): a box that comes with the product (FX-123) keeps its size, weight and recipes but isn't counted: nt = not tracked
const supLow=it=>!!it && !it.nt && it.low>0 && it.count<=it.low;
function loadSupplies(){ return apiJ("/api/supplies").then(r=>{ SUP.items=r.items||[]; SUP.log=r.log||[]; if(mode==="stock") renderStock(); }).catch(e=>{ SUP.err=errMsg(e); SUP.items=[]; }); }
function supDefaults(){ return BOXES.filter(b=>!/^fx-?123 box$/i.test(b.name)).map(b=>({name:b.name, box:b.name, count:0, low:10, perLabel:0, lead:14, unit:"boxes"})).concat([{name:"Packing tape", box:"", count:0, low:6, perLabel:0.05, lead:7, unit:"rolls"},{name:"4×6 shipping labels", box:"", count:0, low:200, perLabel:1, lead:7, unit:"labels"}]); }
function suppliesCard(){
  const c=el("div","card"); const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no sm","Shipping supplies"), el("div","who","Boxes come off when a label is bought with that box. Tape and labels come off a set amount per label."));
  const ed=el("button","btn ghost sm",SUP.items&&SUP.items.length?"Edit list":"Set up"); ed.type="button"; ed.onclick=editSupplies; head.append(hl,ed); c.append(head);
  if(SUP.items==null){ c.append(el("p","hint","Loading…")); loadSupplies(); return c; }
  if(SUP.err) c.append(el("div","err",SUP.err));
  if(!SUP.items.length){ c.append(el("p","hint","Not set up yet. Press Set up, then type how many of each box you have.")); return c; }
  const t=el("div");
  SUP.items.forEach(it=>{ const r=el("div","bt-low"); r.style.gridTemplateColumns="70px 1fr auto"; const lowNow=supLow(it);
    const n=el("b",null,it.nt?"–":String(Math.round(it.count*10)/10)); if(lowNow) n.style.color="var(--bad)";
    const mid=el("div"); mid.append(el("div",null,it.name), el("div","bt-sub",(it.box?"Used when a label uses \""+it.box+"\"":it.perLabel?it.perLabel+" "+(it.unit||"")+" per label":"Manual only")+(it.nt?" · not counted":it.low?" · warn at "+it.low:"")+(lowNow?" · LOW":"")));
    const acts=el("div","row"); acts.style.flexWrap="wrap";
    const add=el("button","btn ghost sm","+ Received"); add.type="button"; add.onclick=()=>supQty(it,"adjust");
    const set=el("button","btn ghost sm","Count"); set.type="button"; set.onclick=()=>supQty(it,"set");
    if(!it.nt) acts.append(add,set); r.append(n,mid,acts); t.append(r); });
  c.append(t); return c;
}
function supQty(it, kind){
  const {box,close}=modal((kind==="set"?"Count ":"Received ")+it.name, 420);
  const n=el("input","qin"); n.type="number"; n.step="any"; n.min="0"; n.style.width="140px"; n.value=kind==="set"?it.count:"";
  const go=el("button","btn","Save"); go.type="button";
  go.onclick=()=>{ const q=+n.value; if(!(q>=0) || (kind!=="set" && !(q>0))) return MC.toast("Type a number","bad");
    apiJ("/api/supplies",{action:kind, id:it.id, n:q, why:"received", who:MC.cfg.who||""}).then(r=>{ SUP.items=r.items; close(); renderStock(); MC.toast("Saved","ok"); }).catch(e=>MC.toast(errMsg(e),"bad")); };
  box.append(el("p","hint",kind==="set"?"How many are on the shelf right now.":"How many just came in. They're added to the count."), n, rowOf(go,cancelBtn(close))); setTimeout(()=>n.focus(),50);
}
function editSupplies(){
  const list=(SUP.items&&SUP.items.length?SUP.items:supDefaults()).map(x=>Object.assign({},x,x.id?{count0:x.count}:{})); const gone=[]; /* phase 32: a save changes a count only when it was edited here, and removes only rows removed here */
  const {box,close}=modal("Shipping supplies", 820);
  const draw=()=>{ box.querySelectorAll(".sup-ed").forEach(x=>x.remove());
    const wrap=el("div","sup-ed"); wrap.style.cssText="display:grid;gap:8px";
    const hdr=el("div","bt-row bt-h"); hdr.style.gridTemplateColumns="1.4fr 1.3fr 80px 80px 90px 70px 40px"; ["Name","Box preset it matches","Count","Warn at","Per label","Lead days",""].forEach(h=>hdr.append(el("span",null,h))); wrap.append(hdr);
    list.forEach((it,i)=>{ const r=el("div","bt-row"); r.style.cssText="grid-template-columns:1.4fr 1.3fr 80px 80px 90px 70px 40px;cursor:default;align-items:center";
      const inp=(k,type,w)=>{ const x=el("input","bt-oz"); x.type=type||"number"; x.step="any"; x.value=it[k]??""; x.style.width=w||"100%"; x.oninput=()=>{ it[k]=type==="text"?x.value:+x.value; }; return x; };
      const nm=inp("name","text"); nm.style.textAlign="left";
      const bx=el("select","bt-sel sm"); bx.append(new Option("(none)","")); BOXES.forEach(b=>bx.append(new Option(b.name,b.name))); bx.value=it.box||""; bx.onchange=()=>{ it.box=bx.value; };
      const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.onclick=()=>{ if(it.id) gone.push(it.id); list.splice(i,1); draw(); };
      r.append(nm,bx,inp("count"),inp("low"),inp("perLabel"),inp("lead"),rm); wrap.append(r); });
    const add=el("button","btn ghost sm","Add a supply"); add.type="button"; add.onclick=()=>{ list.push({name:"",box:"",count:0,low:0,perLabel:0,lead:7,unit:""}); draw(); };
    wrap.append(add); box.insertBefore(wrap, box.lastElementChild); };
  const save=el("button","btn","Save"); save.type="button";
  save.onclick=()=>apiJ("/api/supplies",{action:"save", items:list.filter(x=>x.name), remove:gone, who:MC.cfg.who||""}).then(r=>{ SUP.items=r.items; if(typeof warn33Sup==="function") warn33Sup(); close(); renderStock(); MC.toast("Supplies saved","ok"); }).catch(e=>MC.toast(errMsg(e),"bad"));
  box.append(el("p","hint","Box rows come off by one each time a label is bought with that box preset. \"Per label\" takes that much off every label (tape ≈ 0.05 roll, 1 label). Lead days = how long a reorder takes to arrive."), rowOf(save,cancelBtn(close)));
  draw();
}

// ----- 8. reorder tracker -----
const RO={data:null, err:"", days:60, cfg:null, all:false};
function loadReorderCfg(){ apiJ("/api/setting?k=reorder").then(r=>{ RO.cfg=Object.assign({lead:21, cover:45}, r.value||{}); if(mode==="stock") renderStock(); }).catch(()=>{ RO.cfg={lead:21, cover:45}; }); }
function reorderRows(){
  const per={}; // part key -> units sold in window
  for(const [sku,q] of Object.entries(RO.data.units||{})){ let rows=[]; try{ rows=buildRows([{sku, qty:q, name:sku}]); }catch(e){}
    for(const r of rows){ if(r.np || r.unknown) continue; const k=r.any[0]; per[k]=(per[k]||0)+r.need; } }
  const lead=+RO.cfg.lead||21, cover=+RO.cfg.cover||45, out=[];
  for(const [sku,sold] of Object.entries(per)){ const s=stockOf(sku); const rate=sold/RO.data.days;
    const tracked=s && !s.unlimited && !s.pack; const on=tracked?s.qty:null;
    const daysLeft=tracked?(rate>0?on/rate:Infinity):null;
    const want=tracked?Math.max(0, Math.ceil(rate*(lead+cover)-on)):Math.ceil(rate*cover);
    const st=!tracked?"untracked": daysLeft<=lead?"now": daysLeft<=lead+14?"soon":"ok";
    out.push({sku, name:itemName(sku)+(itemOpt(sku)?" · "+itemOpt(sku):""), sold, perWk:rate*7, on, daysLeft, want, st}); }
  // supplies from their own usage log (last 30 days)
  for(const it of SUP.items||[]){ if(it.nt) continue; const used=-(SUP.log||[]).filter(l=>l.id===it.id && l.d<0 && Date.now()-l.t<30*864e5).reduce((a,l)=>a+l.d,0); if(!used) continue;
    const rate=used/30, dl=rate>0?it.count/rate:Infinity, ld=it.lead||7;
    out.push({sku:"supply", name:it.name+" (supply)", sold:used, perWk:rate*7, on:it.count, daysLeft:dl, want:Math.max(0,Math.ceil(rate*(ld+30)-it.count)), st:(dl<=ld || (it.low && it.count<=it.low))?"now":dl<=ld+14?"soon":"ok", supply:true}); }
  const ord={now:0, soon:1, ok:2, untracked:3}; return out.sort((a,b)=>ord[a.st]-ord[b.st] || (a.daysLeft??1e9)-(b.daysLeft??1e9) || b.perWk-a.perWk);
}
function reorderCard(){
  const c=el("div","card"); const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no sm","Reorder tracker"), el("div","who","How fast each part sells (last "+RO.days+" days of orders, kits split into parts) against what's on the shelf."));
  const set=el("button","btn ghost sm","Settings"); set.type="button"; set.onclick=reorderSettings;
  const rf=el("button","btn ghost sm","Refresh"); rf.type="button"; rf.onclick=()=>{ RO.data=null; RO.err=""; RO.fresh=true; renderStock(); };
  const hr=el("div","row"); hr.append(rf,set); head.append(hl,hr); c.append(head);
  if(!RO.cfg){ loadReorderCfg(); c.append(el("p","hint","Loading…")); return c; }
  if(!RO.data && !RO.err){ c.append(el("p","hint","Counting sales… (takes a few seconds)")); apiJ("/api/ship/velocity?days="+RO.days+(RO.fresh?"&fresh=1":"")).then(r=>{ RO.data=r; RO.fresh=false; if(mode==="stock") renderStock(); }).catch(e=>{ RO.err=errMsg(e); if(mode==="stock") renderStock(); }); return c; }
  if(RO.err){ c.append(el("div","err",RO.err)); return c; }
  const rows=reorderRows(); const show=RO.all?rows:rows.filter(r=>r.st!=="untracked");
  const t=el("div","bt-table"); t.style.marginTop="10px";
  const h=el("div","bt-row bt-h"); h.style.gridTemplateColumns="110px minmax(180px,2fr) 80px 80px 90px 90px"; ["Status","Item","Per week","On shelf","Days left","Order"].forEach(x=>h.append(el("span",null,x))); t.append(h);
  const lbl={now:["Order now","tag bad"], soon:["Soon","tag warn"], ok:["OK","tag ok"], untracked:["Not tracked","tag"]};
  show.slice(0,80).forEach(r=>{ const row=el("div","bt-row"); row.style.cssText="grid-template-columns:110px minmax(180px,2fr) 80px 80px 90px 90px;cursor:default";
    row.append(el("span",lbl[r.st][1],lbl[r.st][0]), (()=>{ const d=el("div"); d.append(el("div",null,r.name), el("div","bt-sub",r.supply?"":r.sku)); return d; })(),
      el("span",null,(Math.round(r.perWk*10)/10).toString()), el("span",null,r.on==null?"–":String(Math.round(r.on*10)/10)), el("span",null,r.daysLeft==null?"–":r.daysLeft===Infinity?"∞":String(Math.round(r.daysLeft))), el("b",null,r.want?String(r.want):"–"));
    t.append(row); });
  c.append(t);
  const tg=el("label","bt-chk"); const tc=el("input"); tc.type="checkbox"; tc.checked=RO.all; tc.onchange=()=>{ RO.all=tc.checked; renderStock(); }; tg.append(tc, el("span",null,"Show items whose stock isn't tracked (order quantity = "+(RO.cfg.cover||45)+" days of sales)"));
  const cp=el("button","btn ghost sm","Copy reorder list"); cp.type="button";
  cp.onclick=()=>{ const lines=rows.filter(r=>(r.st==="now"||r.st==="soon") && r.want>0).map(r=>r.want+"  "+r.name+(r.supply?"":"  ("+r.sku+")")); navigator.clipboard.writeText(lines.join("\n")||"Nothing to reorder").then(()=>MC.toast("Copied "+lines.length+" lines","ok")).catch(()=>MC.toast("Copy blocked by the browser","bad")); };
  c.append(rowOf(cp), tg, el("p","hint","Order = enough for "+(RO.cfg.lead||21)+" days of lead time plus "+(RO.cfg.cover||45)+" days of sales, minus what's on the shelf. Sales data from "+(RO.data.shipments||0)+" ShipStation orders; refreshed every 6 hours."));
  return c;
}
function reorderSettings(){
  const {box,close}=modal("Reorder settings", 460);
  const mk=(t,k)=>{ const i=el("input","qin"); i.type="number"; i.min="1"; i.value=RO.cfg[k]; i.style.width="120px"; box.append(lblEl(t), i); return i; };
  const ld=mk("Supplier lead time (days)","lead"), cv=mk("Order enough for (days of sales)","cover");
  const go=el("button","btn","Save"); go.type="button";
  go.onclick=()=>{ RO.cfg={lead:Math.max(1,+ld.value||21), cover:Math.max(7,+cv.value||45)}; apiJ("/api/setting?k=reorder",{value:RO.cfg}).catch(()=>{}); close(); renderStock(); };
  box.append(rowOf(go,cancelBtn(close)));
}

// ----- 9. kit planner: what you can build and what open orders need -----
function kitPlan(d){
  let can=Infinity, limit="";
  for(const p of d.parts){ const opts=p.any||[p.sku]; let best=null;
    for(const s of opts){ const x=stockOf(s); if(x && !x.unlimited && !x.pack){ best=(best??0)+x.qty; } }
    if(best!=null){ const n=Math.floor(best/p.q); if(n<can){ can=n; limit=partTxt(p); } } }
  let need=0;
  for(const x of Q.list){ if(x.hold) continue; let rows=[]; try{ rows=buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name}))); }catch(e){}
    let fit=Infinity; for(const p of d.parts){ const r=rows.find(y=>y.key===partKey(p) && !y.np); fit=Math.min(fit, r?Math.floor(r.need/p.q):0); } if(fit>0 && fit<Infinity) need+=fit; }
  return {can, limit, need, short:Math.max(0, need-(PP.counts[d.sku]||0))};
}
const _prepackCard4=prepackCard;
prepackCard=function(){
  const c=_prepackCard4();
  const lis=[...c.querySelectorAll("ul.picks > li")];
  ppDefs().forEach((d,i)=>{ const li=lis[i]; if(!li) return; const k=kitPlan(d); const mid=li.children[1];
    const line=el("div","bt-sub"); line.style.marginTop="4px";
    line.textContent="Open orders need "+k.need+" · on shelf "+(PP.counts[d.sku]||0)+" · "+(k.can===Infinity?"parts not tracked, build as needed":"can build "+k.can+" from tracked parts"+(k.limit?" (limited by "+k.limit+")":""));
    mid.append(line);
    if(k.short>0){ const w=el("div","tag warn","Build "+k.short+" more for open orders"); w.style.marginTop="4px"; mid.append(w);
      const acts=li.querySelector(".acts"); if(acts){ const b=el("button","btn sm","Build "+k.short); b.type="button"; b.onclick=()=>{ ppDialog(d,"build"); setTimeout(()=>{ const ov=[...document.querySelectorAll(".mc-modal-open")].pop(); const n=ov&&ov.querySelector("input.qin"); if(n){ n.value=String(Math.min(k.short, k.can===Infinity?k.short:k.can)||k.short); } },30); }; acts.prepend(b); } } });
  return c;
};
const _renderStock4=renderStock;
renderStock=function(){ _renderStock4(); const v=$("stockView"); if(!v) return; v.append(suppliesCard()); v.append(reorderCard()); };

// ----- 3. packing slip barcode handled in addPackingSlip (Code 128 of the order number) -----

// ----- 4. insurance + signature rules -----
let PROTECT=null;
function openProtect(){
  const go2=(p)=>{ const v=Object.assign({sigOver:1000, adultOver:0, provider:"carrier", on:false}, p||{});
    const {box,close}=modal("Insurance and signature", 520);
    box.append(el("p","hint","Signature rules are applied when you get rates, so the price you see already includes them. Order value = item prices on the order. Set 0 to turn a rule off. Insurance is never added by itself: mark a package with “Insure for…” on the Pack screen."));
    const mk=(t,k)=>{ const i=el("input","qin"); i.type="number"; i.min="0"; i.value=v[k]; i.style.width="140px"; box.append(lblEl(t), i); return i; };
    const sig=mk("Require a signature at or above ($)","sigOver"), ad=mk("Require an adult signature at or above ($)","adultOver");
    const pv=el("select","bt-sel"); [["carrier","Carrier insurance (UPS / FedEx declared value, USPS insurance)"],["shipsurance","ShipStation insurance (Shipsurance), if turned on in your account"]].forEach(([a,b])=>pv.append(new Option(b,a))); pv.value=v.provider; box.append(lblEl("Insurance from"), pv);
    const save=el("button","btn","Save"); save.type="button";
    save.onclick=()=>{ PROTECT={sigOver:Math.max(0,+sig.value||0), adultOver:Math.max(0,+ad.value||0), provider:pv.value};
      apiJ("/api/setting?k=protect",{value:PROTECT}).then(()=>{ close(); MC.toast("Saved. New rates use these rules.","ok"); }).catch(e=>MC.toast(errMsg(e),"bad")); };
    box.append(rowOf(save,cancelBtn(close))); };
  if(PROTECT) return go2(PROTECT);
  apiJ("/api/setting?k=protect").then(r=>{ PROTECT=r.value||null; go2(PROTECT); }).catch(()=>go2(null));
}
const protTxt = p => !p ? "" : [p.insured?"Insured for "+money2(p.insured):"", p.signature==="adult"?"Adult signature":p.signature?"Signature required":""].filter(Boolean).join(" · ");
const _renderShip5=renderShip;
renderShip=function(){ _renderShip5(); const c=document.querySelector("#shipView .card.ship"); if(!c || !SH || SH.label || !SH.rates || !SH.protect) return;
  const t=protTxt(SH.protect); if(!t) return; const rs=c.querySelector(".rates"); const n=el("div","note-box ok","🛡 "+t+" (included in the prices below)"); if(rs) c.insertBefore(n, rs); };
const _renderBatch5=renderBatch;
renderBatch=function(v){ _renderBatch5(v); const rowsEl=[...v.querySelectorAll(".bt-b > .bt-row:not(.bt-h)")];
  BT.rows.forEach((r,i)=>{ const t=protTxt(r.protect); if(t && rowsEl[i] && rowsEl[i].children[3]) rowsEl[i].children[3].append(el("div","tag ok","🛡 "+t)); }); };

// ----- 5. tracking watch -----
const TW={data:null, err:"", det:{}};
const trackUrl = (c,t) => /usps|stamps/i.test(c)?"https://tools.usps.com/go/TrackConfirmAction?tLabels="+t : /ups/i.test(c)?"https://www.ups.com/track?tracknum="+t : /fedex/i.test(c)?"https://www.fedex.com/fedextrack/?trknbr="+t : /dhl/i.test(c)?"https://www.dhl.com/us-en/home/tracking.html?tracking-id="+t : "";
function renderTrack(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const l=el("div"); l.append(el("div","order-no","Tracking watch"), el("div","who","Labels from the last 30 days that aren't delivered and look wrong: a carrier problem, no scan after 3 days, or still moving after 7–8 days."));
  const hr=el("div","row"); const rf=el("button","btn ghost sm","Refresh"); rf.type="button"; rf.onclick=()=>{ TW.data=null; TW.err=""; renderBoard(); };
  const bk=el("button","btn ghost sm","Back to orders"); bk.type="button"; bk.onclick=()=>{ BT.view="list"; renderBoard(); }; hr.append(rf,bk); head.append(l,hr); c.append(head);
  if(!TW.data && !TW.err){ c.append(el("p","hint","Checking every label… (takes a few seconds)")); apiJ("/api/ship/tracking?days=30").then(r=>{ TW.data=r; renderBoard(); }).catch(e=>{ TW.err=errMsg(e); renderBoard(); }); return; }
  if(TW.err){ c.append(el("div","err",TW.err)); return; }
  const D=TW.data; const tiles=el("div","eod-tiles");
  [["Labels (30 days)",D.total],["Delivered",D.delivered],["Moving normally",D.moving],["Need a look",D.flagged.length]].forEach(([k,n],i)=>{ const t=el("div","eod-tile"+(i===3&&n?" bad":"")); t.append(el("div","k",k), el("div","v",String(n))); tiles.append(t); });
  c.append(tiles);
  const groups=[["problem","Carrier problem (exception, failed delivery, returning)"],["no_scan","No carrier scan yet (3+ days)"],["slow","Slow (still in transit after 7–8 days)"]];
  for(const [k,t] of groups){ const list=D.flagged.filter(x=>x.flag===k); if(!list.length) continue; c.append(el("div","qhead",t+" ("+list.length+")"));
    list.forEach(x=>{ const r=el("div","bt-lab"); r.style.gridTemplateColumns="80px minmax(120px,1fr) minmax(200px,1.4fr) 80px auto";
      const tr=el("div"); const u=trackUrl(x.carrier||"", x.tracking); if(u){ const a=el("a",null,x.tracking); a.href=u; a.target="_blank"; a.rel="noopener"; tr.append(a); } else tr.append(el("span",null,x.tracking||""));
      tr.append(el("div","bt-sub",String(x.status).replace(/_/g," ")+" · "+svcTxt(x.service||"")));
      const acts=el("span","row"); acts.style.flexWrap="wrap";
      const dt=el("button","btn ghost sm","Details"); dt.type="button"; dt.onclick=()=>{ TW.det[x.label_id]=TW.det[x.label_id]||"loading"; renderBoard(); apiJ("/api/ship/track?id="+encodeURIComponent(x.label_id)).then(d=>{ TW.det[x.label_id]=d; renderBoard(); }).catch(e=>{ TW.det[x.label_id]={status:errMsg(e), events:[]}; renderBoard(); }); };
      acts.append(dt);
      if(x.email){ const em=el("button","btn ghost sm","Email customer"); em.type="button"; em.onclick=()=>{ const sub="Your Meehl Solutions order #"+x.order; const body="Hi "+((x.name||"").split(" ")[0]||"there")+",\n\nWe're keeping an eye on your order #"+x.order+". The carrier's tracking shows a delay"+(x.flag==="problem"?" or a delivery problem":"")+": "+(u||x.tracking)+"\n\nWe're on it and will follow up. If you have any questions, just reply to this email.\n\nThanks,\nMeehl Solutions"; composeMail({title:"Tracking update · #"+x.order, to:x.email, subject:sub, text:body, order:String(x.order||""), kind:"tracking"}); }; acts.append(em); }
      r.append(el("b",null,x.order?"#"+x.order:"–"), el("span",null,x.name||""), tr, el("span","bt-age"+(x.age>10?" late":""),Math.round(x.age)+" days"), acts); c.append(r);
      const d=TW.det[x.label_id]; if(d){ const box=el("div","bt-skip"); box.style.margin="0 0 8px 90px";
        if(d==="loading") box.append(el("div",null,"Loading…")); else { box.append(el("div",null,[d.status,d.detail,d.eta?"ETA "+new Date(d.eta).toLocaleDateString():""].filter(Boolean).join(" · "))); (d.events||[]).forEach(e=>box.append(el("div",null,new Date(e.at).toLocaleString(undefined,{month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"})+"  "+(e.desc||"")+(e.where?" · "+e.where:"")))); }
        c.append(box); } }); }
  if(!D.flagged.length) c.append(el("div","note-box ok","Nothing stuck. Every undelivered package is moving normally."));
  c.append(el("p","hint","\"Email customer\" opens a Gmail draft. Nothing is sent until you press Send there."));
}

// ----- 6. customer lookup -----
const CL={q:"", data:null, err:"", busy:false, idx:null, indexing:false, refreshed:0};
async function custBuild(){ if(CL.indexing) return; CL.indexing=true;
  try{ for(let i=0;i<200;i++){ const r=await apiJ("/api/ship/custindex"); CL.idx=r; if(BT.view==="customer") renderBoard(); if(r.done || r.error || BT.view!=="customer") break; } }catch(e){ CL.idx=Object.assign({}, CL.idx||{}, {err:errMsg(e)}); }
  CL.indexing=false; CL.refreshed=Date.now(); if(BT.view==="customer") renderBoard(); }
function custIdxTxt(){ const x=CL.idx; if(!x) return "Checking the customer index…"; if(x.err||x.error) return "Index problem: "+(x.err||x.error);
  if(!x.done){ const p=x.ss&&x.ss.pages?Math.min(99,Math.round((x.ss.page||0)/x.ss.pages*100)):0; return "Building the all-time index the first time ("+x.rows.toLocaleString()+" orders so far"+(p?", ShipStation "+p+"%":"")+"). You can search now; results fill in as it builds."; }
  return "Searching all "+x.rows.toLocaleString()+" orders, all time"+(x.sq&&x.sq.err==="no_permission"?" (ShipStation only: website orders need Orders permission on the Squarespace API key)":x.sq&&x.sq.count?" (ShipStation + "+x.sq.count.toLocaleString()+" website orders)":"")+"."; }
function renderCustomer(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const l=el("div"); l.append(el("div","order-no","Customer lookup"), el("div","who","Search a name, email, phone or order number. F10 opens this screen."));
  if(!CL.indexing && (!CL.idx || !CL.idx.done || Date.now()-CL.refreshed>120000)) setTimeout(custBuild,0);
  const bk=el("button","btn ghost sm","Back to orders"); bk.type="button"; bk.onclick=()=>{ BT.view="list"; renderBoard(); }; head.append(l,bk); c.append(head);
  const row=el("div","row"); row.style.marginTop="10px"; const inp=el("input","txt"); inp.id="clQ"; inp.placeholder="e.g. Smith, john@…, 503 555…, 4203"; inp.value=CL.q; inp.style.font="500 17px var(--f-body)";
  const go=el("button","btn",CL.busy?"Searching…":"Search"); go.type="button"; go.disabled=CL.busy;
  const run=()=>{ const q=inp.value.trim(); if(q.length<3) return MC.toast("Type at least 3 characters","bad"); CL.q=q; CL.busy=true; CL.err=""; renderBoard();
    apiJ("/api/ship/customer?q="+encodeURIComponent(q)).then(r=>{ CL.data=r; }).catch(e=>{ CL.err=errMsg(e); }).finally(()=>{ CL.busy=false; renderBoard(); }); };
  go.onclick=run; inp.onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); e.stopPropagation(); run(); } };
  row.append(inp,go); c.append(row); c.append(el("p","hint",custIdxTxt())); setTimeout(()=>{ if(document.activeElement!==inp && !CL.busy) inp.focus(); },30);
  if(CL.err) c.append(el("div","err",CL.err));
  if(!CL.data) return;
  const R=CL.data.results||[]; if(CL.data.more) c.append(el("p","hint","Showing the newest 60 matches. Add more words to narrow it."));
  if(!R.length){ c.append(el("p","hint","No orders found for \""+CL.data.q+"\".")); return; }
  const people=new Map(); R.forEach(x=>{ const k=(x.ship_to&&(x.ship_to.email||x.ship_to.name)||"?").toLowerCase(); (people.get(k)||people.set(k,[]).get(k)).push(x); });
  for(const [k,list] of people){ const p=list[0].ship_to||{}; const card=el("div","card"); card.style.marginTop="12px";
    const h=el("div","order-head"); const hl=el("div"); hl.append(el("div","order-no sm",p.name||"(no name)"), el("div","who",[p.email, list[0].phone, [p.city,p.state,p.country!=="US"?p.country:""].filter(Boolean).join(", ")].filter(Boolean).join(" · ")));
    h.append(hl, el("span","tag",list.length+" order"+(list.length===1?"":"s"))); card.append(h);
    if(typeof clPersonExtra==="function") clPersonExtra(card, p, list);
    list.forEach(x=>{ const r=el("div","bt-lab"); r.style.gridTemplateColumns="80px 90px minmax(160px,1.5fr) minmax(160px,1.2fr) auto";
      const it=el("div"); it.append(el("div",null,(x.items||[]).map(i=>(i.qty>1?i.qty+"× ":"")+(CAT.i[resolve(i.sku)||""]?itemName(resolve(i.sku)):i.name)).join(", ")));
      if(x.notes) it.append(el("div","bt-note","Note: "+x.notes));
      const sh=el("div"); const live=(x.labels||[]).filter(l=>!l.voided);
      if(live.length) live.forEach(lb=>{ const u=trackUrl(lb.carrier||"",lb.tracking); const a=el(u?"a":"span",null,lb.tracking||""); if(u){ a.href=u; a.target="_blank"; a.rel="noopener"; } const d=el("div"); d.append(a, el("span","bt-sub"," · "+money2(lb.cost)+" · "+new Date(lb.t).toLocaleDateString()+(lb.ret?" · return":""))); sh.append(d); });
      else if(x.src!=="web") sh.append(el("span","bt-sub",String(x.status||"").replace(/_/g," ")));
      if((x.notices||[]).length) sh.append(el("div","bt-sub","Backorder email "+x.notices.map(n=>new Date(n.t).toLocaleDateString()+(n.eta?" (ETA "+n.eta+")":"")).join(", ")));
      if(x.photos) sh.append(el("div","bt-sub","📷 "+x.photos+" photo"+(x.photos===1?"":"s")));
      if(x.src==="web") sh.append(el("span","tag","Website order · "+(x.status||"")+(x.total!=null?" · "+money2(x.total):"")));
      else if(x.web) sh.append(el("div","bt-sub","Website: "+x.web));
      const op=el("button","btn ghost sm","Open"); op.type="button"; op.onclick=()=>{ setMode("pick"); $("orderInput").value=String(x.number); loadOrder(); }; if(!x.shipment_id){ op.disabled=true; op.title="Not in ShipStation"; }
      const opw=el("div","qtags"); opw.append(op); if(typeof clOrderExtra==="function") clOrderExtra(opw, x, p);
      r.append(el("b",null,"#"+x.number), el("span","bt-sub",new Date(String(x.order_date||x.created).length===10?x.order_date+"T12:00:00":(x.order_date||x.created)).toLocaleDateString()), it, sh, opw); card.append(r); });
    c.append(card); }
}

// ----- views + quick buttons + keys -----
const _renderBoard4=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  if(BT.view==="track"){ v.textContent=""; return renderTrack(v); }
  if(BT.view==="customer"){ v.textContent=""; return renderCustomer(v); }
  _renderBoard4();
  if(BT.view==="list"){ const qs=v.querySelector(".bt-quick"); if(qs){ const mk=(t,fn)=>{ const b=el("button","btn ghost sm",t); b.type="button"; b.onclick=fn; qs.append(b); };
    mk("Tracking watch", ()=>{ BT.view="track"; renderBoard(); }); mk("Customer lookup (F10)", ()=>{ BT.view="customer"; renderBoard(); }); mk("Insurance / signature…", openProtect); } }
};
document.addEventListener("keydown", e=>{ if(e.key==="F10"){ e.preventDefault(); BT.view="customer"; if(mode!=="batch") setMode("batch"); else renderBoard(); } });
(function(){ const s=document.createElement("style"); s.textContent=".bt-lab a{color:var(--brand);font-weight:600}"; document.head.append(s); })();
