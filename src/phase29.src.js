/* ---------- Phase 29 (Dec 20): item settings, purchase orders, allocation, reports, snapshots, serials ----------
   Patrick: "Add all of that in please can you figure out how to fix all the issues you found as well?"
   - Item settings (Leads/Admins): reorder point and quantity, vendor, lead days, shelf location, safety buffer held
     back from Squarespace, count every N days. The reorder point replaces the shop-wide low level for that item.
   - Inventory > To order: items at or under their reorder point (counting what's on order) or backordered, grouped by
     vendor, with one tap to make a purchase order.
   - Inventory > Purchase orders: incoming units and dates, receive against the PO (stock goes up, history says
     Received · PO n). Incoming shows on each item and fills the date on backorder emails.
   - Allocation: the oldest order gets the shelf first. A newer order that the shelf can't also cover is Backordered,
     even when each order alone would fit. The Backorders tab lists orders the customer was told are backordered and
     that can ship now, with a "shipping now" email.
   - Inventory > Reports: movement in/out, days of cover, sell-through, dead stock, snapshots (year-end count and
     value), a printable count sheet, serial lookup.
   - Trickler serial numbers on the Pack screen. Cycle counts: Stock status "Due to count" (fast movers weekly, the
     next tier monthly, the rest quarterly, or the item's own setting). */
const I29={cfg:{}, po:[], log:null, at:0, busy:false, err:"", snaps:null, per:+store.get("i29Per")||90};
async function i29Load(force){
  if(I29.busy || (!force && Date.now()-I29.at<120000)) return; I29.busy=true;
  try{ const [c,p,l,h]=await Promise.all([apiJ("/api/x/inv2/cfg"), apiJ("/api/x/inv2/po"), apiJ("/api/x/inv/log?n=5000"), apiJ("/api/x/inv2/hold").catch(()=>({holds:[]}))]);
    I29.cfg=c.cfg||{}; I29.counted=c.counted||{}; I29.unmatched=c.unmatched||[]; I29.skufix=c.skufix||null; I29.po=p.po||[]; I29.log=l.log||[]; I29.holds=h.holds||[];
    let t0=Date.now(); for(const e of I29.log){ if(e.t && e.t<t0) t0=e.t; } I29.t0=t0; I29.span=Math.max(1, Math.min(90, (Date.now()-t0)/i29Day)); /* days of history */ I29.at=Date.now(); I29.err=""; A29.at=0; }
  catch(e){ I29.err=errMsg(e); }
  I29.busy=false; if(typeof BT!=="undefined" && BT.view==="inv") renderBoard();
}
const _ivLoad29=ivLoad;
ivLoad=async function(force){ const r=_ivLoad29.apply(this, arguments); i29Load(force); return r; };
const i29Lead=()=>typeof isAtLeast==="function"?isAtLeast("lead"):true;
const i29Day=864e5;
const i29Ymd=t=>new Date(t).toLocaleDateString(undefined,{month:"numeric",day:"numeric",year:"2-digit"});
const i29Open=p=>p.st==="open"||p.st==="partial";
// reorder suggestion from what the item really ships: recent sales weigh more than older ones, the lead time says how
// far ahead to look, and half the lead-time demand is kept as a cushion. A fixed reorder point on the item wins.
function i29Sug(r){
  const m=r.mv||{}, span=Math.max(7, I29.span||1), d30=(m.out30||0)/Math.min(30,span), d90=(m.out90||0)/Math.min(90,span);
  const rate=span>=45?d30*.6+d90*.4:d90; if(!(rate>0)) return null;
  const lead=(r.cfg&&r.cfg.lead)||21, safety=Math.ceil(rate*lead*.5), rp=Math.ceil(rate*lead)+safety;
  const have=(r.avail!=null?r.avail:r.qty)+(r.inc||0), days=have>0?Math.floor(have/rate):0;
  return {rate, wk:Math.round(rate*70)/10, trend:span>=45&&d90>0?d30/d90:null, lead, safety, rp, upTo:Math.ceil(rate*(lead+30))+safety, have, days, orderIn:Math.floor(days-lead-safety/rate), span:Math.round(I29.span||1)};
}
const i29Trend=s=>s&&s.trend!=null?(s.trend>=1.25?" · selling faster":s.trend<=.75?" · slowing down":""):"";
// units on order (sent POs not fully received) and the earliest expected date, by SKU
function i29Incoming(){ const m={}; for(const p of I29.po||[]){ if(!i29Open(p)) continue; for(const l of p.lines||[]){ const left=Math.max(0,l.qty-(l.got||0)); if(!left) continue; const x=m[l.sku]||(m[l.sku]={qty:0, eta:"", po:[]}); x.qty+=left; if(p.eta && (!x.eta || p.eta<x.eta)) x.eta=p.eta; x.po.push(p.n); } } return m; }
// history in the chosen period: in / out / adjusted, last count, by row key
function i29Moves(days){
  const since=Date.now()-days*i29Day, out={};
  for(const e of I29.log||[]){
    const k=e.kind==="store"?"s:"+e.vid:e.kind==="pp"?"p:"+e.id:e.kind==="sup"?"u:"+e.id:""; if(!k || k==="s:undefined") continue;
    const m=out[k]||(out[k]={inn:0, out:0, adj:0, out30:0, out90:0, lastCount:0, lastOut:0});
    if(e.op==="set" && e.key!=="onhand1"){ if(e.t>m.lastCount) m.lastCount=e.t; } // a shelf count, or the count that started it
    if(e.t && (!m.first || e.t<m.first)) m.first=e.t;
    const isOut=e.op==="dec" && /^(shipped|sale|web|kit)$/.test(e.reason||"");
    if(isOut){ if(e.t>m.lastOut) m.lastOut=e.t; if(e.t>=Date.now()-30*i29Day) m.out30+=+e.qty||0; if(e.t>=Date.now()-90*i29Day) m.out90+=+e.qty||0; }
    if(e.t<since) continue;
    if(isOut) m.out+=+e.qty||0;
    else if(e.op==="inc" && /^(received|found|returned|webback)$/.test(e.reason||"")) m.inn+=+e.qty||0;
    else if(e.op==="inc") m.adj+=+e.qty||0; else if(e.op==="dec") m.adj-=+e.qty||0;
    else if(e.op==="set" && e.before!=null && e.after!=null) m.adj+=(+e.after)-(+e.before);
  }
  return out;
}
const _ivRows29=ivRows;
ivRows=function(){
  const rows=_ivRows29.apply(this, arguments); const inc=i29Incoming(), mv=I29.log?i29Moves(I29.per):{};
  // cycle-count tiers: fastest 20% weekly, next 30% monthly, the rest quarterly (an item's own setting wins)
  const counted=rows.filter(r=>r.tracked && !r.combo && r.kind!=="sup").sort((a,b)=>((mv[b.key]||{}).out90||0)-((mv[a.key]||{}).out90||0));
  const tier={}; counted.forEach((r,i)=>{ tier[r.key]=i<Math.ceil(counted.length*.2)?7:i<Math.ceil(counted.length*.5)?30:90; });
  const hb={}; for(const h of I29.holds||[]){ if(h.eff) hb[h.vid]=(hb[h.vid]||0)+h.eff; }
  for(const r of rows){
    r.holds=r.vid?(I29.holds||[]).filter(h=>h.vid===r.vid):[]; r.held=(r.vid&&hb[r.vid])||0; if(r.held && r.avail!=null) r.avail-=r.held; // held units aren't available to other orders
    const k=norm(r.sku||""); r.cfg=(k && I29.cfg[k])||null; const x=k&&inc[k]; r.inc=x?x.qty:0; r.eta=x?x.eta:""; r.poN=x?x.po:[];
    const m=mv[r.key]||{}; r.mv=m; r.every=r.cfg&&r.cfg.every?r.cfg.every:tier[r.key]||0;
    r.sug=(r.tracked && !r.combo && r.kind==="store" && !r.oi && I29.log)?i29Sug(r):null; r.rpEff=r.cfg&&r.cfg.rp!=null?r.cfg.rp:r.sug?r.sug.rp:null;
    // due = longer than its schedule since the last shelf count. An item never counted on the shelf yet is measured from
    // when the station first saw it (or from the start of the history), so a new system doesn't flag everything at once.
    const cs=(I29.counted||{})[r.vid||r.id]||{}; r.lastCount=Math.max(m.lastCount||0, cs.c||0); // the saved dates outlive the 5,000-line history
    r.countBase=r.lastCount||Math.min(cs.f||Infinity, m.first||Infinity, I29.t0||Infinity)||Date.now(); if(!isFinite(r.countBase)) r.countBase=Date.now();
    r.due=!!(r.tracked && !r.combo && r.kind!=="sup" && r.every && I29.log && Date.now()-r.countBase>r.every*i29Day);
  }
  return rows;
};
// Stock status: Due to count
IV_ST.push(["due","Due to count"]);
const _ivExtraOk29=ivExtraOk;
ivExtraOk=function(r){ if(IV.fst!=="due") return _ivExtraOk29.apply(this, arguments); IV.fst="any"; try{ return _ivExtraOk29.apply(this, arguments) && r.due; } finally{ IV.fst="due"; } };
// ----- row: location, incoming, due to count, Settings… -----
const _ivRow29=ivRow;
ivRow=function(r){
  const row=_ivRow29.apply(this, arguments); const it=row.querySelector(".iv-it");
  if(it && (r.cfg&&r.cfg.loc || r.inc || r.due)){ const t=el("div","qtags i29-tags");
    if(r.cfg&&r.cfg.loc) t.append(el("span","tag","Shelf "+r.cfg.loc));
    if(r.inc){ const s=el("span","tag ok","+"+r.inc+" on order"+(r.eta?" · ETA "+new Date(r.eta+"T12:00:00").toLocaleDateString(undefined,{month:"numeric",day:"numeric"}):"")); s.title="PO "+r.poN.join(", "); t.append(s); }
    if(r.due){ const d=el("span","tag warn","Count due"); d.title=(r.lastCount?"Last counted "+i29Ymd(r.lastCount):"Not counted on the shelf yet")+" · this item is counted every "+r.every+" days"+(r.cfg&&r.cfg.every?" (its own setting)":" (by how fast it sells)")+". A shelf count clears it."; t.append(d); }
    it.append(t); }
  const a=row.querySelector(".iv-act");
  if(a && !IV.count && r.kind!=="sup" && !r.combo && i29Lead()){ const b=xBtn("Settings…",()=>i29Settings(r)); b.title="Reorder point, vendor, lead time, shelf, safety buffer, count schedule"; a.append(b); }
  return row;
};
function i29Settings(r){
  const {box,close}=modal("Item settings · "+r.name, 560); const c=r.cfg||{};
  const sg=r.sug||i29Sug(r), sug=sg?sg.rp:null;
  box.append(el("p","hint",(r.opt?r.opt+" · ":"")+(r.sku||"")+(sg?" · ships about "+sg.wk+" a week"+i29Trend(sg)+(sg.span<30?" (from "+sg.span+" day"+(sg.span===1?"":"s")+" of history)":""):" · nothing shipped yet in the station's history")));
  const f={}; const grid=el("div","i29-grid");
  const fld=(k,label,hint,type,val)=>{ const w=el("label","i29-f"); w.append(el("span",null,label)); const i=el("input","txt"); i.type=type||"number"; if(i.type==="number"){ i.min="0"; i.step="1"; i.inputMode="numeric"; } i.value=val==null?"":val; if(hint) i.placeholder=hint; w.append(i); f[k]=i; grid.append(w); };
  fld("rp","Reorder point",sug!=null?"blank = follow sales (now "+sug+")":"blank = follow sales","number",c.rp);
  fld("rq","Reorder quantity","how many to order","number",c.rq);
  fld("vendor","Vendor","e.g. Berger, Blue Collar","text",c.vendor);
  fld("lead","Lead days","days to arrive","number",c.lead);
  fld("loc","Shelf location","e.g. A3","text",c.loc);
  if(r.kind==="store") fld("buf","Safety buffer","held back from Squarespace","number",c.buf);
  fld("every","Count every (days)",r.every?"now "+r.every+" (by sales)":"","number",c.every);
  box.append(grid, el("p","hint","Reorder point: leave it blank and the station works it out from what the item ships each week and its lead days, and moves it as sales change. Type a number to fix it. When available plus on order drops to the point, the item shows Low and goes on To order. Safety buffer only matters when Squarespace tracks stock: the site shows that many fewer."));
  const go=el("button","btn","Save"); go.type="button";
  go.onclick=async()=>{ go.disabled=true; const cfg={}; for(const [k,i] of Object.entries(f)) cfg[k]=i.value.trim();
    try{ const res=await apiJ("/api/x/inv2/cfg",{sku:r.sku, sq:r.sqSku||"", name:r.name, cfg}); I29.cfg=res.cfg||I29.cfg; close(); MC.toast("Saved settings for "+r.name,"ok"); renderBoard(); }
    catch(e){ go.disabled=false; MC.toast(errMsg(e),"bad"); } };
  box.append(rowOf(go, cancelBtn(close)));
}
// ----- new Inventory views -----
IV_SECS0.push(["reorder","To order"],["po","Purchase orders"],["hold","Holds"],["pick","Pick list"],["rep","Reports"]);
const I29_SECS=new Set(["reorder","po","rep","hold","pick"]);
const _ivSecOf29=r=>r; // rows never belong to the new views
const _renderInv29=renderInv;
renderInv=function(v){
  _renderInv29.apply(this, arguments);
  if(!I29_SECS.has(IV.sec)) return;
  const card=v.querySelector(".iv-card"); if(!card) return; const secs=card.querySelector(".iv-secs"); if(!secs) return;
  while(secs.nextSibling) secs.nextSibling.remove();
  const who=card.querySelector(".order-head .who"); const acts=card.querySelector(".order-head .row");
  if(acts){ acts.textContent=""; acts.append(xBtn(I29.busy||IV.busy?"Loading…":"Refresh",()=>{ ivLoad(true); i29Load(true); })); }
  if(!IV.data){ card.append(el("p","hint","Loading…")); return; }
  if(I29.err) card.append(el("div","err",I29.err));
  if(!I29.log){ card.append(el("p","hint","Loading orders, history and purchase orders…")); i29Load(); return; }
  if(IV.sec==="reorder"){ if(who) who.textContent="Items at or under their reorder point (counting what's already on order), and backordered items with nothing on order. Grouped by vendor; make a purchase order in one tap."; i29Reorder(card); }
  if(IV.sec==="po"){ if(who) who.textContent="What's on order, from whom and when it's due. Receive against a PO when the box arrives: stock goes up and the history says which PO."; i29Pos(card); }
  if(IV.sec==="hold"){ if(who) who.textContent="Units set aside for one order or customer. Nobody else's order and not the website can take them. A hold ends when that order's label is bought, on its end date, or when you release it."; i30Holds(card); }
  if(IV.sec==="pick"){ if(who) who.textContent="Everything needed for the orders that can ship now, added up and in shelf order, so one walk through the shelves pulls it all."; i30Pick(card); }
  if(IV.sec==="rep"){ if(who) who.textContent="How stock moved, what's not selling, how long it lasts, year-end snapshots and the count sheet."; i29Reports(card); }
};
// To order
function i29Want(r){ const have=(r.avail!=null?r.avail:r.qty)+(r.inc||0), c=r.cfg||{}, s=r.sug;
  if(c.rp!=null){ if(have<=c.rp) return {why:"At or under your reorder point "+c.rp, qty:Math.max(c.rq||0, s?s.upTo-have:0, c.rp*2-have, 1)}; }
  else if(s && have<=s.rp) return {why:(have<=0?"Out now":"About "+s.days+" days left")+", "+s.lead+" day lead"+i29Trend(s), qty:Math.max(c.rq||0, s.upTo-have, 1)};
  if(have<0) return {why:"Backordered", qty:c.rq?Math.max(c.rq,-have):-have};
  return null; }
function i29Reorder(card){
  const rows=ivRows().filter(r=>r.kind==="store" && r.tracked && !r.combo && !r.oi); const list=[];
  for(const r of rows){ const w=i29Want(r); if(w) list.push(Object.assign({r},w)); }
  const noRp=rows.filter(r=>!(r.cfg&&r.cfg.rp!=null) && r.sug).length, soon=rows.filter(r=>r.sug && !i29Want(r) && r.sug.orderIn<=14).length;
  const t=el("div","iv-tiles"); const tl=(n,s)=>{ const d=el("div","iv-tile static"); d.append(el("b",null,String(n)), el("span",null,s)); t.append(d); };
  tl(list.length,"items to order"); tl(soon,"more to order within 2 weeks"); tl(noRp,"items following sales"); card.append(t);
  if((I29.span||0)<30) card.append(el("p","hint","Suggestions use "+Math.round(I29.span||1)+" day"+(Math.round(I29.span||1)===1?"":"s")+" of shipping history so far. They get steadier as the history grows; a fixed reorder point in an item's Settings always wins."));
  if(!list.length) card.append(el("p","hint","Nothing to order right now."));
  const by={}; list.forEach(x=>{ const v=(x.r.cfg&&x.r.cfg.vendor)||"No vendor set"; (by[v]=by[v]||[]).push(x); });
  for(const [v,xs] of Object.entries(by).sort((a,b)=>a[0].localeCompare(b[0]))){
    const g=el("div","i29-group"); const h=el("div","order-head"); h.append(el("b",null,v+" · "+xs.length));
    if(i29Lead()) h.append(xBtn("Make purchase order",()=>i29PoEdit({vendor:v==="No vendor set"?"":v, eta:i29EtaFor(xs), lines:xs.map(x=>({sku:x.r.sku, vid:x.r.vid, name:x.r.name+(x.r.opt?" · "+x.r.opt:""), qty:x.qty, cost:x.r.cost}))}),""));
    g.append(h); const tb=el("div","i29-t");
    tb.append(i29Tr(["Item","Available","On order","Reorder at","Sells / week","Order",""],true));
    xs.forEach(x=>tb.append(i29Tr([x.r.name+(x.r.opt?" · "+x.r.opt:""), ivNum(x.r.avail!=null?x.r.avail:x.r.qty), x.r.inc?String(x.r.inc):"", x.r.rpEff!=null?x.r.rpEff+(x.r.cfg&&x.r.cfg.rp!=null?" (fixed)":""):"–", x.r.sug?String(x.r.sug.wk):"–", String(x.qty), x.why])));
    g.append(tb); card.append(g); }
  // coming up: not at the point yet, but the order has to go out within two weeks to arrive in time
  const up=rows.filter(r=>r.sug && !i29Want(r) && r.sug.orderIn<=14).sort((a,b)=>a.sug.orderIn-b.sug.orderIn);
  if(up.length){ const g=el("div","i29-group i29-soon"); g.append(el("b",null,"Order within 2 weeks · "+up.length));
    const tb=el("div","i29-t"); tb.append(i29Tr(["Item","Available","Sells / week","Runs out in","Order by","Vendor"],true));
    up.slice(0,60).forEach(r=>tb.append(i29Tr([r.name+(r.opt?" · "+r.opt:""), ivNum(r.avail!=null?r.avail:r.qty), String(r.sug.wk), r.sug.days+" days", new Date(Date.now()+Math.max(0,r.sug.orderIn)*i29Day).toLocaleDateString(undefined,{month:"short",day:"numeric"}), (r.cfg&&r.cfg.vendor)||""])));
    g.append(tb); card.append(g); }
}
function i29EtaFor(xs){ const d=Math.max(...xs.map(x=>(x.r.cfg&&x.r.cfg.lead)||0)); if(!d) return ""; return new Date(Date.now()+d*i29Day).toISOString().slice(0,10); }
function i29Tr(cells, head){ const d=el("div","i29-r"+(head?" i29-h":"")); d.style.setProperty("--n",String(Math.max(1,cells.length-1))); cells.forEach(c=>d.append(c instanceof Node?c:el("div",null,c==null?"":String(c)))); return d; }
// Purchase orders
const I29_PST={draft:"Draft", open:"On order", partial:"Partly received", received:"Received", cancelled:"Cancelled"};
function i29Pos(card){
  const showAll=!!I29.poAll; const list=(I29.po||[]).filter(p=>showAll || p.st==="draft"||i29Open(p));
  const top=el("div","row"); top.style.cssText="gap:8px;flex-wrap:wrap;margin:6px 0 10px";
  if(i29Lead()) top.append(xBtn("New purchase order",()=>i29PoEdit({}),""));
  top.append(xBtn(showAll?"Show open only":"Show all ("+(I29.po||[]).length+")",()=>{ I29.poAll=!showAll; renderBoard(); }));
  card.append(top);
  if(!list.length){ card.append(el("p","hint","No open purchase orders.")); return; }
  for(const p of list){
    const g=el("div","i29-group"); const h=el("div","order-head"); const hl=el("div");
    hl.append(el("b",null,"PO "+p.n+(p.vendor?" · "+p.vendor:"")), el("div","bt-sub",[I29_PST[p.st]||p.st, p.eta?"ETA "+new Date(p.eta+"T12:00:00").toLocaleDateString():"", "made "+i29Ymd(p.made)+(p.by?" by "+p.by:""), p.note||""].filter(Boolean).join(" · ")));
    const ac=el("div","row"); ac.style.cssText="gap:6px;flex-wrap:wrap";
    if(i29Lead()){
      if(i29Open(p)) ac.append(xBtn("Receive…",()=>i29Receive(p),""));
      if(p.st==="draft") ac.append(xBtn("Mark sent",()=>i29PoSave(Object.assign({}, p, {sent:true}))));
      if(p.st!=="received" && p.st!=="cancelled") ac.append(xBtn("Edit",()=>i29PoEdit(p)), xBtn("Cancel PO",()=>{ if(confirm("Cancel PO "+p.n+"?")) i29PoAct(p,"cancel"); }));
      if(p.st==="draft"||p.st==="cancelled") ac.append(xBtn("Delete",()=>{ if(confirm("Delete PO "+p.n+"?")) i29PoAct(p,"delete"); }));
    }
    ac.append(xBtn("CSV",()=>ivDownload("PO-"+p.n+".csv",[["PO",p.n],["Vendor",p.vendor||""],["ETA",p.eta||""],["Freight",(p.extra||{}).freight||0],["Duty and fees",(p.extra||{}).duty||0],["Other",(p.extra||{}).other||0],[],["SKU","Item","Ordered","Received","Unit cost","Landed unit cost"]].concat((p.lines||[]).map(l=>[l.sku,l.name,l.qty,l.got||0,l.cost==null?"":l.cost,l.landed==null?"":l.landed])))));
    h.append(hl, ac); g.append(h);
    const tb=el("div","i29-t"); const ex=i29Extra(p); tb.append(i29Tr(["SKU","Item","Ordered","Received","Left","Cost"].concat(ex?["Landed"]:[]),true));
    (p.lines||[]).forEach(l=>tb.append(i29Tr([l.sku,l.name,String(l.qty),String(l.got||0),String(Math.max(0,l.qty-(l.got||0))),l.cost==null?"":money2(l.cost)].concat(ex?[l.landed==null?"":money2(l.landed)]:[]))));
    const tot=(p.lines||[]).reduce((a,l)=>a+(l.cost||0)*l.qty,0); if(tot||ex) g.append(tb, el("p","bt-sub","Total at cost "+money2(tot)+(ex?" · freight, duty and other "+money2(ex)+" · landed "+money2(tot+ex):""))); else g.append(tb);
    card.append(g); }
}
const i29Extra=p=>{ const x=(p&&p.extra)||{}; return (+x.freight||0)+(+x.duty||0)+(+x.other||0); };
// the same spread the server does, to show landed cost while typing
function i29Land(lines, extra, split){ const byVal=split!=="qty" && lines.some(l=>l.cost>0); const wt=l=>byVal?(l.cost||0)*l.qty:l.qty; const W=lines.reduce((a,l)=>a+wt(l),0);
  return lines.map(l=>(l.cost==null&&!extra)?null:Math.round(((l.cost||0)+(extra&&W>0&&l.qty>0?extra*wt(l)/W/l.qty:0))*100)/100); }
async function i29PoAct(p, action){ try{ await apiJ("/api/x/inv2/po",{action, id:p.id}); }catch(e){ MC.toast(errMsg(e),"bad"); } await i29Load(true); }
async function i29PoSave(p){ try{ const r=await apiJ("/api/x/inv2/po",Object.assign({action:"save"}, p)); MC.toast("Saved PO "+r.po.n,"ok"); }catch(e){ MC.toast(errMsg(e),"bad"); return false; } await i29Load(true); return true; }
function i29PoEdit(p){
  const {box,close}=modal(p.id?"Purchase order "+p.n:"New purchase order", 720);
  const ven=el("input","txt"); ven.placeholder="Vendor"; ven.value=p.vendor||"";
  const eta=el("input","txt"); eta.type="date"; eta.value=p.eta||"";
  const note=el("input","txt"); note.placeholder="Note (order #, terms…)"; note.value=p.note||"";
  const lines=(p.lines||[]).map(l=>Object.assign({}, l));
  const rowsAll=ivRows().filter(r=>r.kind==="store" && !r.combo);
  const dl=el("datalist"); dl.id="i29Skus"; rowsAll.slice(0,1500).forEach(r=>{ const o=el("option"); o.value=r.sku; o.textContent=r.name+(r.opt?" · "+r.opt:""); dl.append(o); });
  const list=el("div","i29-t");
  const ex0=p.extra||{}; const xin=(ph,v)=>{ const i=el("input","txt i29-x"); i.type="number"; i.min="0"; i.step="0.01"; i.placeholder=ph; i.value=v?v:""; i.setAttribute("aria-label",ph); return i; };
  const fr=xin("Freight $",ex0.freight), du=xin("Duty and fees $",ex0.duty), ot=xin("Other $",ex0.other);
  const sp=el("select","bt-sel"); [["value","Spread by line value"],["qty","Spread by units"]].forEach(([k,t])=>{ const o=el("option",null,t); o.value=k; o.selected=(p.split||"value")===k; sp.append(o); }); sp.setAttribute("aria-label","How to spread the extra cost");
  const extra=()=>(+fr.value||0)+(+du.value||0)+(+ot.value||0);
  const landed=()=>{ const ls=i29Land(lines, extra(), sp.value); list.querySelectorAll(".i29-land").forEach((d,i)=>{ d.textContent=ls[i]==null?"":money2(ls[i]); }); };
  const draw=()=>{ list.textContent=""; list.append(i29Tr(["SKU","Item","Qty","Unit cost","Landed",""],true));
    lines.forEach((l,i)=>{ const q=el("input","qin"); q.type="number"; q.min="1"; q.value=l.qty; q.oninput=()=>{ l.qty=+q.value||0; landed(); };
      const c=el("input","qin"); c.type="number"; c.min="0"; c.step="0.01"; c.value=l.cost==null?"":l.cost; c.oninput=()=>{ l.cost=c.value===""?null:+c.value; landed(); };
      list.append(i29Tr([l.sku, l.name||"", q, c, el("div","i29-land"), xBtn("✕",()=>{ lines.splice(i,1); draw(); })])); }); landed(); };
  [fr,du,ot].forEach(i=>{ i.oninput=landed; }); sp.onchange=landed;
  const add=el("input","txt"); add.placeholder="Add item: type or scan SKU, Enter"; add.setAttribute("list","i29Skus");
  add.onkeydown=e=>{ if(e.key!=="Enter") return; e.preventDefault(); const raw=add.value.trim(); if(!raw) return; const k=norm(resolve(raw)||raw);
    const r=rowsAll.find(x=>norm(x.sku)===k||norm(x.sqSku||"")===k); if(!r){ MC.toast("No item with SKU "+raw,"bad"); return; }
    const ex=lines.find(l=>l.sku===norm(r.sku)); if(ex) ex.qty+=1; else lines.push({sku:norm(r.sku), vid:r.vid, name:r.name+(r.opt?" · "+r.opt:""), qty:1, cost:r.cost});
    if(!ven.value && r.cfg&&r.cfg.vendor) ven.value=r.cfg.vendor; add.value=""; draw(); };
  draw();
  box.append(rowOf(ven, eta), note, dl, list, add, el("label","lbl","Freight, duty and other costs on this order"), rowOf(fr, du, ot, sp), el("p","hint","These are spread over the items so each one shows its landed cost: what a unit really cost to get on the shelf. When the order is received, that cost goes to Pricing & margin."));
  const save=el("button","btn","Save draft"); save.type="button"; const send=el("button","btn buy","Save as sent"); send.type="button";
  const go=async sent=>{ if(!lines.length){ MC.toast("Add at least one item","bad"); return; } save.disabled=send.disabled=true;
    const ok=await i29PoSave({id:p.id, vendor:ven.value, eta:eta.value, note:note.value, sent:sent||!!p.sent, lines, extra:{freight:+fr.value||0, duty:+du.value||0, other:+ot.value||0}, split:sp.value}); if(ok){ close(); IV.sec="po"; store.set("ivSec","po"); renderBoard(); } else save.disabled=send.disabled=false; };
  save.onclick=()=>go(false); send.onclick=()=>go(true);
  box.append(el("p","hint","Sent POs count as on order: their units show as incoming and fill the date on backorder emails."), rowOf(send, save, cancelBtn(close)));
  setTimeout(()=>add.focus(),50);
}
function i29Receive(p){
  const {box,close}=modal("Receive · PO "+p.n+(p.vendor?" · "+p.vendor:""), 640);
  const left=(p.lines||[]).filter(l=>l.qty>(l.got||0)); const ins={};
  const tb=el("div","i29-t"); tb.append(i29Tr(["Item","Left","Arrived"],true));
  left.forEach(l=>{ const i=el("input","qin"); i.type="number"; i.min="0"; i.value=String(l.qty-(l.got||0)); ins[l.sku]=i; tb.append(i29Tr([l.name||l.sku, String(l.qty-(l.got||0)), i])); });
  box.append(el("p","hint","Type what came in the box. Stock goes up now (and Squarespace for ticked items); the rest stays on order."), tb);
  const hasCost=left.some(l=>l.landed!=null); const cc=el("input"); cc.type="checkbox"; cc.checked=true; cc.id="i29CostBox";
  if(hasCost){ const lb=el("label","i29-chk"); lb.append(cc, document.createTextNode(" Update costs in Pricing & margin from this order's landed cost (averaged with what's already on the shelf)")); box.append(lb); }
  const go=el("button","btn buy","Receive"); go.type="button"; const key=ivKey();
  go.onclick=async()=>{ const lines=Object.entries(ins).map(([sku,i])=>({sku, qty:+i.value||0})).filter(l=>l.qty>0); if(!lines.length){ MC.toast("Nothing typed","bad"); return; }
    go.disabled=true; try{ const r=await apiJ("/api/x/inv2/po",{action:"receive", id:p.id, key, lines, cost:hasCost?cc.checked:false});
      MC.toast("Received "+lines.reduce((a,l)=>a+l.qty,0)+" unit(s) on PO "+p.n+(r.notCounted?" · "+r.notCounted+" line(s) aren't counted items":"")+((r.costed||[]).length?" · "+r.costed.length+" cost"+(r.costed.length===1?"":"s")+" updated":""),"ok"); if((r.costed||[]).length && typeof PR!=="undefined" && PR) PR.data=null; close(); await ivLoad(true); await i29Load(true); }
    catch(e){ go.disabled=false; MC.toast(errMsg(e),"bad"); } };
  box.append(rowOf(go, cancelBtn(close)));
}
// Reports
function i29Reports(card){
  const per=I29.per; const sel=el("select","bt-sel"); [[30,"Last 30 days"],[90,"Last 90 days"],[365,"Last 365 days"]].forEach(([d,t])=>{ const o=el("option",null,t); o.value=d; o.selected=per===d; sel.append(o); });
  sel.onchange=()=>{ I29.per=+sel.value; store.set("i29Per",I29.per); renderBoard(); };
  card.append(rowOf(sel));
  /* shipped lines the station could not match to an item: nothing came off for these */
  if((I29.unmatched||[]).length){ card.append(el("h3",null,"Shipped but not matched to an item ("+I29.unmatched.length+")"));
    card.append(el("p","hint","These shipped in the last 30 days under a code the station doesn't know, so nothing came off a count. Tell Claude the code and which item it is."));
    card.append(i29Tr(["Code","Name","Qty","Order","Shipped"],true));
    I29.unmatched.slice().reverse().slice(0,50).forEach(u=>card.append(i29Tr([u.sku,u.name||"",String(u.qty||1),"#"+(u.number||""),new Date(u.t).toLocaleDateString()]))); }
  if(I29.skufix && I29.skufix.n){ card.append(el("p","hint","Fixed Dec 20: "+I29.skufix.units+" shipped units that had not come off (items shipped under an old code) were taken off. See History for each one.")); }
  const rows=ivRows().filter(r=>r.tracked && !r.combo && r.kind!=="sup");
  let inn=0, out=0, adj=0, val=0; rows.forEach(r=>{ inn+=r.mv.inn||0; out+=r.mv.out||0; adj+=r.mv.adj||0; if(r.cost&&r.qty>0) val+=r.cost*r.qty; });
  const t=el("div","iv-tiles"); const tl=(n,s)=>{ const d=el("div","iv-tile static"); d.append(el("b",null,n), el("span",null,s)); t.append(d); };
  tl(ivNum(inn),"units in"); tl(ivNum(out),"units out (shipped)"); tl((adj>0?"+":"")+ivNum(adj),"count fixes and adjustments"); if(val) tl(money2(val),"on hand at cost now");
  card.append(t);
  if((I29.log||[]).length>=5000) card.append(el("p","hint","History keeps the last 5,000 changes, so the oldest part of a long period may be cut off."));
  // movement
  const mvRows=rows.filter(r=>r.mv.inn||r.mv.out||r.mv.adj).map(r=>{ const daily=(r.mv.out30||0)/30; return {r, cover:daily>0?Math.round(Math.max(0,r.qty)/daily):null, st:(r.mv.out+Math.max(0,r.qty))>0?r.mv.out/(r.mv.out+Math.max(0,r.qty)):null}; }).sort((a,b)=>b.r.mv.out-a.r.mv.out);
  const g1=el("div","i29-group"); g1.append(el("b",null,"Movement ("+mvRows.length+" items)"));
  const t1=el("div","i29-t"); t1.append(i29Tr(["Item","In","Out","Adjusted","On hand","Days of cover","Sell-through"],true));
  mvRows.slice(0,150).forEach(x=>t1.append(i29Tr([x.r.name+(x.r.opt?" · "+x.r.opt:""), String(x.r.mv.inn||0), String(x.r.mv.out||0), String(x.r.mv.adj||0), ivNum(x.r.qty), x.cover==null?"–":x.cover>365?"365+":String(x.cover), x.st==null?"–":Math.round(x.st*100)+"%"])));
  g1.append(t1, rowOf(xBtn("Download CSV",()=>ivDownload("stock-movement-"+per+"d.csv",[["Item","Option","SKU","In","Out","Adjusted","On hand","Days of cover","Sell-through %"]].concat(mvRows.map(x=>[x.r.name,x.r.opt,x.r.sku,x.r.mv.inn||0,x.r.mv.out||0,x.r.mv.adj||0,x.r.qty,x.cover==null?"":x.cover,x.st==null?"":Math.round(x.st*100)]))))));
  card.append(g1);
  // dead stock
  const dead=rows.filter(r=>r.qty>0 && !(r.mv.out>0)).sort((a,b)=>((b.cost||0)*b.qty)-((a.cost||0)*a.qty));
  const g2=el("div","i29-group"); g2.append(el("b",null,"Not selling: on the shelf, nothing shipped in "+per+" days ("+dead.length+")"));
  const t2=el("div","i29-t"); t2.append(i29Tr(["Item","On hand","Value at cost","Last shipped"],true));
  dead.slice(0,100).forEach(r=>t2.append(i29Tr([r.name+(r.opt?" · "+r.opt:""), ivNum(r.qty), r.cost?money2(r.cost*r.qty):"–", r.mv.lastOut?i29Ymd(r.mv.lastOut):"not in history"])));
  g2.append(t2); card.append(g2);
  // snapshots + count sheet
  const g3=el("div","i29-group"); const h3=el("div","order-head"); h3.append(el("b",null,"Snapshots (year-end count and value)"));
  const ha=el("div","row"); ha.style.cssText="gap:6px;flex-wrap:wrap";
  if(i29Lead()) ha.append(xBtn("Take snapshot now",()=>i29Snap(),""));
  ha.append(xBtn("Print count sheet",()=>i29CountSheet()));
  h3.append(ha); g3.append(h3);
  g3.append(el("p","hint","A snapshot saves every counted item's on hand and cost with the date, for the books (take one after the Dec 31 count). The count sheet lists items by shelf location with a blank to write the count."));
  const sl=el("div","i29-t"); g3.append(sl);
  if(I29.snaps==null){ sl.append(el("p","hint","Loading…")); apiJ("/api/x/inv2/snap").then(r=>{ I29.snaps=r.snaps||[]; renderBoard(); }).catch(e=>{ I29.snaps=[]; MC.toast(errMsg(e),"bad"); }); }
  else if(!I29.snaps.length) sl.append(el("p","hint","No snapshots yet."));
  else { sl.append(i29Tr(["Taken","Label","Items","Units","Value at cost",""],true));
    I29.snaps.forEach(s=>sl.append(i29Tr([new Date(s.t).toLocaleString(), s.label, String(s.n), ivNum(s.units), money2(s.value), xBtn("CSV",()=>i29SnapCsv(s.id))]))); }
  card.append(g3);
  // serial lookup
  const g4=el("div","i29-group"); g4.append(el("b",null,"Trickler serial lookup"));
  const q=el("input","txt"); q.placeholder="Serial or part of it, Enter"; const out4=el("div","i29-t");
  q.onkeydown=async e=>{ if(e.key!=="Enter") return; out4.textContent="";
    try{ const r=await apiJ("/api/x/inv2/serial?q="+encodeURIComponent(q.value.trim())); if(!(r.serials||[]).length) out4.append(el("p","hint","No match."));
      else { out4.append(i29Tr(["Serial","Order","Item","Packed"],true)); r.serials.slice(0,50).forEach(x=>out4.append(i29Tr([x.serial,"#"+x.order,x.name||x.sku||"",i29Ymd(x.t)+(x.who?" · "+x.who:"")]))); } }
    catch(err){ out4.append(el("div","err",errMsg(err))); } };
  g4.append(q, out4); card.append(g4);
}
async function i29Snap(){
  const def="Inventory "+new Date().toLocaleDateString(); const label=prompt("Snapshot name", (new Date().getMonth()===11&&new Date().getDate()>=28)||(new Date().getMonth()===0&&new Date().getDate()<=3)?"Year-end "+(new Date().getMonth()===11?new Date().getFullYear():new Date().getFullYear()-1):def); if(label==null) return;
  const rows=ivRows().filter(r=>r.tracked && !r.combo).map(r=>({sku:r.sku||r.name, name:r.name+(r.opt?" · "+r.opt:""), kind:r.kind, qty:r.qty, cost:r.cost}));
  try{ const r=await apiJ("/api/x/inv2/snap",{label, rows}); MC.toast("Snapshot saved: "+ivNum(r.snap.units)+" units, "+money2(r.snap.value),"ok"); I29.snaps=null; renderBoard(); }catch(e){ MC.toast(errMsg(e),"bad"); }
}
async function i29SnapCsv(id){ try{ const r=await apiJ("/api/x/inv2/snap?id="+encodeURIComponent(id)); const s=r.snap; if(!s) return;
  ivDownload("snapshot-"+new Date(s.t).toISOString().slice(0,10)+".csv",[[s.label,new Date(s.t).toLocaleString(),"by "+(s.who||"")],[],["SKU","Item","Type","On hand","Unit cost","Value"]].concat(s.rows.map(x=>[x.sku,x.name,x.kind,x.qty,x.cost==null?"":x.cost,x.cost!=null&&x.qty>0?Math.round(x.cost*x.qty*100)/100:""])).concat([[],["Total","","",s.units,"",s.value]])); }catch(e){ MC.toast(errMsg(e),"bad"); } }
function i29CountSheet(){
  const rows=ivRows().filter(r=>r.tracked && !r.combo && r.kind!=="sup").sort((a,b)=>((a.cfg&&a.cfg.loc)||"~").localeCompare((b.cfg&&b.cfg.loc)||"~")||a.name.localeCompare(b.name));
  const esc=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
  const html="<!doctype html><title>Count sheet</title><style>body{font:12px system-ui;margin:16px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:4px 6px;text-align:left}td.c{width:80px}</style><h2>Count sheet · "+esc(new Date().toLocaleDateString())+"</h2><table><tr><th>Shelf</th><th>SKU</th><th>Item</th><th>System</th><th>Counted</th></tr>"+rows.map(r=>"<tr><td>"+esc(r.cfg&&r.cfg.loc||"")+"</td><td>"+esc(r.sku)+"</td><td>"+esc(r.name+(r.opt?" · "+r.opt:""))+"</td><td>"+esc(r.qty)+"</td><td class=c></td></tr>").join("")+"</table><script>print()<\/script>";
  const w=window.open("","_blank"); if(w){ w.document.write(html); w.document.close(); }
  else ivDownload("count-sheet.csv",[["Shelf","SKU","Item","System","Counted"]].concat(rows.map(r=>[(r.cfg&&r.cfg.loc)||"",r.sku,r.name+(r.opt?" · "+r.opt:""),r.qty,""])));
}
// ----- allocation: the oldest order gets the shelf first -----
const A29={at:0, list:null, short:new Set(), rows:new Map()};
const a29Id=x=>String((x&&(x.shipment_id||x.sid))||(x&&x.number)||""); // one package of a split order is its own line in the queue
const a29RowKey=r=>(r.any||[]).map(norm).join("|")||String(r.key||"");
function a29(){
  if(typeof ONHAND27==="undefined" || !ONHAND27 || typeof STK==="undefined" || !STK.size) return A29;
  if(A29.list===Q.list && Date.now()-A29.at<1500) return A29;
  const left={}, short=new Set(), rows=new Map();
  const ts=x=>Date.parse(x.order_date||x.created||"")||0;
  // an order with stock held for it goes first; units held for an order that isn't in the queue yet are off the shelf
  const hn=new Set((I29.holds||[]).filter(h=>h.order).map(h=>String(h.order))), hs={}; for(const h of I29.holds||[]){ if(!h.eff) continue; for(const k of [h.sku,h.sq]) if(k) hs[norm(k)]=(hs[norm(k)]||0)+h.eff; }
  const list=(Q.list||[]).slice().sort((a,b)=>(hn.has(String(b.number))?1:0)-(hn.has(String(a.number))?1:0)||ts(a)-ts(b)||String(a.number).localeCompare(String(b.number)));
  for(const x of list){
    let rs=[]; try{ rs=applyPrepacks(buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})))); }catch(e){}
    for(const r of rs){ if(r.np || r.pack || r.unknown) continue; if(typeof kitOfRow==="function" && kitOfRow(r)) continue;
      const k=(r.any||[]).find(s=>{ const st=stockOf(s); return st && !st.unlimited && !st.pack && typeof st.qty==="number"; }); if(!k) continue;
      const kk=norm(k); if(!(kk in left)) left[kk]=stockOf(k).qty-(hs[kk]||0);
      if(left[kk]<r.need){ short.add(a29Id(x)); if(!rows.has(a29Id(x))) rows.set(a29Id(x), new Set()); rows.get(a29Id(x)).add(a29RowKey(r)); }
      left[kk]-=r.need; } }
  A29.at=Date.now(); A29.list=Q.list; A29.short=short; A29.rows=rows; return A29;
}
const _orderStock29=orderStock;
orderStock=function(x){ const k=_orderStock29.apply(this, arguments); if(k!=="ready") return k; try{ if(a29().short.has(a29Id(x))) return "back"; }catch(e){} return k; };
let A29CUR=null;
if(typeof rowBack21==="function"){ const _rb29=rowBack21; rowBack21=function(r){ if(_rb29.apply(this, arguments)) return true; const s=A29CUR&&a29().rows.get(a29Id(A29CUR)); return !!(s && s.has(a29RowKey(r))); }; }
if(typeof boItems==="function"){ const _bi29=boItems; boItems=function(x){ A29CUR=x; try{ return _bi29.apply(this, arguments); } finally{ A29CUR=null; } }; }
const _stockBadge29=stockBadge;
stockBadge=function(skus, row){
  const t=_stockBadge29.apply(this, arguments);
  try{ if(t && order && order.number && /^On shelf · /.test(t.textContent||"")){ const s=a29().rows.get(a29Id(order));
    if(s && s.has(a29RowKey({any:skus}))){ const b=el("span","tag warn stk","Backordered · older orders take what's on the shelf"); b.title="Orders placed earlier need these first. It ships when more are checked in."; return b; } } }catch(e){}
  try{ if(t && /^(Backordered|Order-in part)/.test(t.textContent||"")){ const inc=i29Incoming(); const x=(skus||[]).map(s=>inc[norm(s)]).find(Boolean); if(x) t.textContent+=" · "+x.qty+" on order"+(x.eta?" (ETA "+new Date(x.eta+"T12:00:00").toLocaleDateString(undefined,{month:"numeric",day:"numeric"})+")":""); } }catch(e){}
  return t;
};
// backorder email: the expected date comes from the purchase order when there is one
if(typeof openBackorder==="function"){ const _ob29=openBackorder; openBackorder=function(){ const r=_ob29.apply(this, arguments);
  try{ const inc=i29Incoming(); const etas=(order&&order.rows||[]).flatMap(rw=>(rw.any||[]).map(s=>inc[norm(s)]&&inc[norm(s)].eta)).filter(Boolean).sort();
    const ms=document.querySelectorAll(".mc-modal-open"); const i=ms.length&&ms[ms.length-1].querySelector('input[type="date"]'); if(i && !i.value && etas[0]){ i.value=etas[0]; i.dispatchEvent(new Event("input")); i.dispatchEvent(new Event("change")); } }catch(e){}
  return r; }; }
// Backorders tab: customers told "backordered" whose order can ship now
if(typeof renderBackorders==="function"){ const _rbo29=renderBackorders; renderBackorders=function(v){ const r=_rbo29.apply(this, arguments);
  try{ const ready=(Q.list||[]).filter(x=>(NOTICES[String(x.number)]||[]).length && orderStock(x)==="ready");
    if(ready.length){ const c=el("div","card"); c.append(el("div","order-no sm","Ready to ship now · "+ready.length), el("p","hint","These customers were told their order is backordered, and everything is on the shelf now (oldest orders first). Tell them it's on the way."));
      ready.forEach(x=>{ const d=el("div","order-head"); d.style.marginTop="8px"; d.append(el("div",null,"#"+x.number+" · "+((x.ship_to&&x.ship_to.name)||"")));
        const em=(x.ship_to&&x.ship_to.email)||x.email||""; if(em && typeof composeMail==="function") d.append(xBtn("Email: shipping now",()=>composeMail({title:"Shipping now · #"+x.number, to:em, subject:"Your Meehl Solutions order #"+x.number+" is shipping", text:"Hi "+(((x.ship_to&&x.ship_to.name)||"").split(" ")[0]||"there")+",\n\nGood news: the backordered item"+((x.items||[]).length>1?"s":"")+" on your order #"+x.number+" came in, and your order is shipping now. You'll get tracking as soon as the label is printed.\n\nThanks for your patience,\nMeehl Solutions", order:String(x.number), kind:"shipnow"}),""));
        c.append(d); });
      v.prepend(c); } }catch(e){}
  return r; }; }
// ----- Trickler serial numbers on the Pack screen -----
const SER29={order:"", list:[]};
function ser29Units(){ let n=0; for(const r of (order&&order.rows)||[]){ if((r.any||[]).some(s=>/^MS-TRK$/.test(norm(s)))) n+=r.need||1; } return n; }
const _renderOrder29=renderOrder;
renderOrder=function(){ const r=_renderOrder29.apply(this, arguments);
  try{ const v=$("orderView"); const n=ser29Units(); if(!v || !n || !order || order.example || !order.number || order.number==="—") return r;
    const num=String(order.number); if(SER29.order!==num){ SER29.order=num; SER29.list=[]; apiJ("/api/x/inv2/serial?order="+encodeURIComponent(num)).then(x=>{ SER29.list=(x.serials||[]).map(s=>s.serial); if(String(order&&order.number)===num) renderOrder(); }).catch(()=>{}); }
    const c=el("div","card i29-ser"); c.append(el("label","lbl","Trickler serial number"+(n>1?"s ("+n+")":"")));
    for(let i=0;i<n;i++){ const inp=el("input","txt"); inp.placeholder="Scan or type serial"; inp.value=SER29.list[i]||""; inp.autocomplete="off"; inp.spellcheck=false; inp.style.cssText="font-size:15px;margin-top:6px;width:100%";
      inp.onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); e.stopPropagation(); inp.blur(); } };
      inp.onchange=async()=>{ const s=inp.value.trim().toUpperCase(); if(!s) return; try{ await apiJ("/api/x/inv2/serial",{serial:s, order:num, sku:"MS-TRK", name:"Meehl Trickler"}); SER29.list[i]=s; MC.toast("Serial "+s+" saved on #"+num,"ok"); }catch(e){ MC.toast(errMsg(e),"bad"); } };
      c.append(inp); }
    v.append(c); }catch(e){}
  return r; };
(function(){ const st=document.createElement("style"); st.textContent=".i29-group{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-top:12px}.i29-t{display:grid;margin-top:6px;overflow-x:auto}.i29-r{display:grid;grid-template-columns:minmax(160px,2fr) repeat(var(--n,5),minmax(70px,1fr));gap:8px;align-items:center;padding:6px 2px;border-top:1px solid var(--line);font-size:13.5px}.i29-r.i29-h{border-top:0;font:700 11px var(--f-body);letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}.i29-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:8px 0}.i29-f{display:grid;gap:4px;font-size:12px;color:var(--muted)}.i29-f .txt{font-size:15px;padding:8px}.i29-tags{margin-top:3px}.i29-ser{margin-top:10px}@media (max-width:700px){.i29-r{grid-template-columns:1fr 1fr 1fr}.i29-r>:first-child{grid-column:1/-1}}"; document.head.append(st); })();
/* ---------- Phase 29 end ---------- */
