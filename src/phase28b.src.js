/* ---------- Phase 28b (Dec 20): Squarespace tracking box + Inventory filters ----------
   Patrick: "Meehl.work inventory tracks everything. Squarespace inventory only tracks what's selected. Squarespace will
   not support back orders." Each counted item has a "Squarespace tracks stock" box (Leads and Admins change it).
   Ticked: the website gets Available and sells out at 0. Unticked: the website shows Unlimited and keeps selling; the
   station still counts it and shows backorders. Unticked is the default. Filters: Squarespace tracking, stock status
   and brand. Orders flip on their own: short on the shelf = Backorder, back to In stock once enough is checked in
   (stock reloads every minute; a backorder mark clears itself when its parts are checked in after the mark). */
Object.assign(IV,{fsq:store.get("ivFsq")||"any", fst:store.get("ivFst")||"any", fbr:store.get("ivFbr")||""});
const ivBrandOf=r=>r.kind==="sup"?"":String(r.sku||r.sqSku||"").toUpperCase().split("-")[0]||"";
const _ivRows28=ivRows;
ivRows=function(){
  const rows=_ivRows28.apply(this, arguments), m=(IV.data&&IV.data.sqtrack)||{};
  for(const r of rows){ r.brand=ivBrandOf(r); if(r.kind==="store"){ const s=m[r.vid]; r.sq=s?!!s.on:null; r.sqSet=!!(s&&s.set); r.oi=!!(s&&s.oi); if(r.oi) r.sq=false; } }
  return rows;
};
const IV_ST=[["any","Any stock"],["orderin","Order-in parts"],["instock","In stock"],["low","Low"],["out","Out (0 or less)"],["backordered","Backordered"],["waiting","Waiting to ship"],["notcounted","Not counted"]];
const IV_SQ=[["any","Squarespace: any"],["on","Squarespace tracks stock"],["off","Squarespace Unlimited"]];
function ivExtraOk(r){
  if(IV.fsq!=="any"){ if(r.kind!=="store") return false; const on=r.tracked && r.sq===true; if(IV.fsq==="on"?!on:on) return false; }
  if(IV.fbr && r.brand!==IV.fbr) return false;
  const s=IV.fst;
  if(s==="instock") return r.tracked && (r.avail!=null?r.avail:r.qty)>0;
  if(s==="low") return ivIsLow(r);
  if(s==="out") return r.tracked && r.kind!=="pp" && r.qty<=0;
  if(s==="backordered") return r.tracked && r.avail!=null && r.avail<0;
  if(s==="waiting") return r.pend>0;
  if(s==="notcounted") return !r.tracked;
  if(s==="orderin") return !!r.oi;
  return true;
}
const _ivFilterOk28=ivFilterOk;
ivFilterOk=function(r,f){ return _ivFilterOk28.apply(this, arguments) && ivExtraOk(r); };
const ivFiltered28=()=>ivSorted(ivRows().filter(r=>ivSecOf(r)===IV.sec && ivFilterOk(r,IV.f) && ivMatch(r,IV.q)));
// save one or many boxes
async function ivSqSet(vids, on){
  if(!vids.length) return;
  try{ const r=await apiJ("/api/x/inv/sqtrack",{vids, on});
    IV.data.sqtrack=Object.assign(IV.data.sqtrack||{}, r.sqtrack||{});
    const ch=(r.push&&r.push.changes)||[];
    MC.toast((on?"Squarespace tracks ":"Squarespace shows Unlimited for ")+vids.length+" item"+(vids.length===1?"":"s")+(ch.length?" · "+ch.length+" listing"+(ch.length===1?"":"s")+" updated":""),"ok");
    if(r.push&&r.push.error) MC.toast("Saved, but Squarespace didn't take the update yet: "+r.push.error+". Press Update Squarespace to retry.","bad");
  }catch(e){ MC.toast(errMsg(e),"bad"); }
  renderBoard();
}
const _ivRow28=ivRow;
ivRow=function(r){
  const row=_ivRow28.apply(this, arguments);
  if(r.kind!=="store" || r.combo) return row;
  const it=row.querySelector(".iv-it"); if(!it) return row;
  const box=(txt,on,tip,go)=>{ const lb=el("label","iv-sq"); const cb=document.createElement("input"); cb.type="checkbox"; cb.checked=on;
    cb.disabled=!ivCanCost() || IV.count; lb.title=tip+(ivCanCost()?"":" A Lead or Admin can change this.");
    cb.onchange=()=>{ cb.disabled=true; go(cb.checked); }; lb.append(cb, document.createTextNode(" "+txt)); return lb; };
  const bx=el("div","iv-sqs");
  if(r.tracked && !r.oi) bx.append(box("Squarespace tracks stock", r.sq===true, r.sq?"The website shows what's available and sells out at 0.":"The website shows Unlimited and keeps taking orders; the station still counts it.", on=>ivSqSet([r.vid], on)));
  bx.append(box("Order-in part", r.oi, r.oi?"Ordered in for customers: Squarespace shows Unlimited. It keeps a count when some are here.":"Tick if this part is ordered in for customers instead of kept in stock. Squarespace then shows it Unlimited.", on=>ivOiSet([r.vid], on)));
  it.append(bx);
  return row;
};
async function ivOiSet(vids, on){
  if(!vids.length) return;
  try{ const r=await apiJ("/api/x/inv/orderin",{vids, on});
    MC.toast((on?"Marked ":"Marked stocked: ")+vids.length+" item"+(vids.length===1?"":"s")+(on?" as order-in":""),"ok");
    if(r.push&&r.push.error) MC.toast("Saved, but Squarespace didn't take the update yet: "+r.push.error+". Press Update Squarespace to retry.","bad");
    OI28.at=0;
  }catch(e){ MC.toast(errMsg(e),"bad"); }
  await ivLoad(true);
}
// pack screen and queue: an order-in part that isn't here yet says Order in, not Backordered
const OI28={at:0, skus:new Set()};
async function oi28Check(){ if(!PIN || Date.now()-OI28.at<300000) return; OI28.at=Date.now(); try{ const b=await apiJ("/api/x/inv/orderin"); OI28.skus=new Set((b.orderin||[]).map(x=>norm(x.sku)).filter(Boolean)); }catch(e){ OI28.at=0; } }
const _loadStock28=loadStock;
loadStock=async function(){ oi28Check(); return _loadStock28.apply(this, arguments); };
const _stockBadge28=stockBadge;
stockBadge=function(skus, row){
  const t=_stockBadge28.apply(this, arguments);
  if(t && /^Backordered/.test(t.textContent||"") && (skus||[]).some(k=>OI28.skus.has(norm(k)))){ t.textContent=t.textContent.replace(/^Backordered/,"Order-in part"); t.title="Ordered in for this customer; it isn't all here yet."; }
  return t;
};
const _ivLastTxt28=ivLastTxt;
ivLastTxt=function(l){ if(l && l.op==="sqtrack") return new Date(l.t).toLocaleDateString(undefined,{month:"numeric",day:"numeric"})+" · "+(l.note||"Squarespace tracking")+(l.who?" · "+l.who:""); return _ivLastTxt28.apply(this, arguments); };
const _renderInv28=renderInv;
renderInv=function(v){
  _renderInv28.apply(this, arguments);
  if(!IV.data || IV.sec==="price") return;
  const bar=v.querySelector(".iv-card .iv-bar"); if(!bar) return;
  const sel=(opts,val,lab,set)=>{ const s=el("select","bt-sel"+(val&&val!=="any"?" iv-fon":"")); s.setAttribute("aria-label",lab); opts.forEach(([k,t])=>{ const o=el("option",null,t); o.value=k; o.selected=val===k; s.append(o); }); s.onchange=()=>{ set(s.value); IV.lim=250; renderBoard(); }; return s; };
  const inSec=ivRows().filter(r=>ivSecOf(r)===IV.sec);
  const fb=el("div","iv-filt");
  fb.append(sel(IV_ST,IV.fst,"Stock status",x=>{ IV.fst=x; store.set("ivFst",x); }));
  if(IV.sec!=="sup") fb.append(sel(IV_SQ,IV.fsq,"Squarespace tracking",x=>{ IV.fsq=x; store.set("ivFsq",x); }));
  // brands: SKU prefix, named by the first word most of its items share
  const g={}; inSec.forEach(r=>{ if(!r.brand) return; const w=String(r.name||"").split(/\s+/)[0]||r.brand; (g[r.brand]=g[r.brand]||{n:0,w:{}}).n++; g[r.brand].w[w]=(g[r.brand].w[w]||0)+1; });
  const brands=Object.entries(g).map(([k,x])=>{ const w=Object.entries(x.w).sort((a,b)=>b[1]-a[1])[0][0]; return [k, (w.toUpperCase()===k?k:w+" ("+k+")")+" · "+x.n]; }).sort((a,b)=>a[1].localeCompare(b[1]));
  if(IV.fbr && !g[IV.fbr]) brands.unshift([IV.fbr, IV.fbr+" · 0"]);
  if(brands.length>1) fb.append(sel([["","All brands"]].concat(brands),IV.fbr,"Brand",x=>{ IV.fbr=x; store.set("ivFbr",x); }));
  const any=IV.fst!=="any"||IV.fsq!=="any"||IV.fbr||IV.f!=="all"||IV.q;
  if(any) fb.append(xBtn("Clear filters",()=>{ IV.fst="any"; IV.fsq="any"; IV.fbr=""; IV.f="all"; IV.q=""; ["ivFst","ivFsq"].forEach(k=>store.set(k,"any")); store.set("ivFbr",""); store.set("ivF","all"); store.set("ivQ",""); IV.lim=250; renderBoard(); }));
  // set the box for everything shown (Leads and Admins)
  if(ivCanCost() && IV.sec==="stock" && !IV.count){
    const shown=ivFiltered28().filter(r=>r.kind==="store" && r.tracked && !r.combo);
    if(shown.length) fb.append(xBtn("Squarespace for "+shown.length+" shown…",()=>{
      const {box,close}=modal("Squarespace tracking", 520);
      const on=shown.filter(r=>r.sq===true).length;
      box.append(el("p",null,shown.length+" item"+(shown.length===1?"":"s")+" shown ("+on+" tracked on Squarespace now). Ticked items show what's available and sell out at 0. Unticked items show Unlimited and keep taking orders."));
      const b1=el("button","btn","Track all "+shown.length+" on Squarespace"); b1.type="button"; b1.onclick=()=>{ close(); ivSqSet(shown.map(r=>r.vid), true); };
      const b2=el("button","btn ghost","Make all "+shown.length+" Unlimited"); b2.type="button"; b2.onclick=()=>{ close(); ivSqSet(shown.map(r=>r.vid), false); };
      box.append(rowOf(b1, b2, cancelBtn(close)));
    }));
  }
  bar.after(fb);
};
const _ivCsv28=ivCsv;
ivCsv=function(){
  const rows=ivFiltered28();
  ivDownload("inventory-"+new Date().toISOString().slice(0,10)+".csv", [["Item","Option","SKU","Squarespace SKU","Brand","Type","On hand","Waiting to ship","Available","Squarespace","Unit cost","Value","Last change"]].concat(rows.map(r=>[r.name,r.opt,r.sku,r.sqSku||"",r.brand||"",r.kind==="store"?"Store":r.kind==="pp"?"Kit":"Supply",r.tracked?r.qty:"Not counted",r.pend||0,r.tracked&&r.avail!=null?r.avail:"",r.kind!=="store"?"":(r.tracked&&r.sq)?"Tracks stock":"Unlimited",r.cost==null?"":r.cost,r.cost!=null&&r.tracked?Math.round(r.cost*r.shelf*100)/100:"",ivLastTxt(r.last)])));
};
(function(){ const st=document.createElement("style"); st.textContent=".iv-filt{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:8px 0 0}.iv-filt .bt-sel{padding:7px 8px;font-size:13px}.iv-filt .iv-fon{border-color:var(--brand);box-shadow:inset 0 0 0 1px var(--brand)}.iv-sqs{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:3px}.iv-sq{display:flex;gap:6px;align-items:center;font-size:12px;color:var(--muted);margin-top:3px;cursor:pointer;width:max-content}.iv-sq input{width:16px;height:16px;accent-color:var(--ok)}"; document.head.append(st); })();
// a backorder mark clears itself once the order is covered and one of its parts was checked in after the mark
let boAuto28At=0;
async function boAuto28(){
  if(typeof BOM==="undefined" || !STK.size || Date.now()-boAuto28At<55000) return; const marks=Object.entries(BOM||{}); if(!marks.length) return;
  boAuto28At=Date.now(); let log; try{ log=(await apiJ("/api/x/inv/log?n=1000")).log||[]; }catch(e){ return; }
  const inAt={}; for(const e of log){ if(e.kind!=="store" || !(e.op==="inc" || e.op==="set")) continue;
    const ks=[e.sku, e.vid&&CAT.v[e.vid]&&CAT.v[e.vid][0]].filter(Boolean).map(norm); ks.forEach(k=>{ inAt[k]=Math.max(inAt[k]||0, e.t||0); }); }
  const clear=[];
  for(const [n,m] of marks){ const x=(Q.list||[]).find(o=>String(o.shipment_id)===n)||(Q.list||[]).find(o=>String(o.number)===n); if(!x) continue;
    // a mark on a whole order that ships as several packages clears when every package still here is covered
    const sib=String(x.shipment_id)!==n?(Q.list||[]).filter(o=>String(o.number)===n):[x];
    if(sib.length>1){ const keep2=BOM; let all=true; BOM={}; try{ all=sib.every(o=>orderStock(o)==="ready"); }catch(e){ all=false; } finally{ BOM=keep2; } if(!all) continue; }
    const keep=BOM; let st; BOM={}; try{ st=orderStock(x); }catch(e){ st=null; } finally{ BOM=keep; }
    if(st!=="ready") continue;
    let rows=[]; try{ rows=applyPrepacks(buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})))); }catch(e){}
    const ks=new Set(); rows.forEach(r=>(r.any||[]).forEach(k=>ks.add(norm(k)))); (x.items||[]).forEach(i=>i.sku&&ks.add(norm(resolve(i.sku)||i.sku)));
    if([...ks].some(k=>(inAt[k]||0)>(m.t||0))) clear.push(n); }
  if(clear.length) boSetMark(clear, false);
}
const _loadStock28b=loadStock;
loadStock=async function(){ const r=await _loadStock28b.apply(this, arguments); boAuto28().catch(()=>{}); return r; };
// check-ins on another device show here within a minute
setInterval(()=>{ if(document.visibilityState==="visible" && PIN) loadStock(); }, 60000);
document.addEventListener("visibilitychange",()=>{ if(document.visibilityState==="visible" && PIN) loadStock(); });
/* ---------- Phase 28b end ---------- */
