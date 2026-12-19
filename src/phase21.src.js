/* ---------- Phase 21 (Dec 19) ----------
   1. Kit stock: a kit box (MS-KIT-ULT / MS-KIT-STD, split off a Trickler bundle) is in stock only when a pre-packed
      kit is on the shelf, or every part is a tracked item with enough on the shelf. Before, the bundle's own
      Squarespace count (Tricklers) or an empty pre-packed kit made it read "In stock" (order 4240).
   2. Every Squarespace item is in the station catalog: store variants missing from CAT are added when stock loads,
      named from Squarespace, so they scan, show and count like the rest.
   3. Order panel (Pack tab and the Orders side panel): items, then the box and shipping, then order info at the bottom.
   4. Rates: 3 picks (Cheapest, Best value, Fastest); "Show all N rates" opens the rest. ---------- */

// ----- 2. every store item in the catalog -----
function catAddAll(list){
  let n=0;
  for(const x of list||[]){
    const vid=x.variantId; if(!vid || CAT.v[vid]) continue;
    let sku=String(x.sku||"").trim(); if(!sku) sku="SQV-"+vid.slice(0,8).toUpperCase();
    CAT.v[vid]=[sku,null];
    if(!CAT.i[sku]){ const d=String(x.descriptor||x.name||sku).trim(); const m=d.match(/^(.*?)\s*[\[(]([^\])]*)[\])]\s*$/);
      CAT.i[sku]={n:m?m[1]:d, o:m?m[2]:"", old:null, gtin:null, mpn:null, sq:true}; }
    codeIndex.set(norm(sku), sku); n++;
  }
  return n;
}
window.catAddAll=catAddAll;
loadStock=async function(){
  if(!PIN) return;
  try{ const r=await apiJ("/api/stock/all"); if(catAddAll(r.inventory||[]) && typeof loadTaught==="function") loadTaught(); STK.clear();
    for(const x of r.inventory||[]){ const v={qty:x.qty, unlimited:!!x.unlimited, vid:x.variantId, name:x.descriptor||"", sku:x.sku||""}; const a=CAT.v[x.variantId]; if(a){ STK.set(a[0],v); if(a[1]) STK.set(norm(a[1]),v); } if(x.sku) STK.set(norm(x.sku),v); }
    stkAt=Date.now(); renderQueue(); if(order) renderOrder(); if(typeof BT!=="undefined" && mode==="batch") renderBoard();
  }catch(e){}
};

// ----- 1. kit stock -----
function kitOfRow(r){ const K=window.KIT16||{}; const s=r && r.any && r.any[0]; return s && K[s] ? Object.assign({sku:s}, K[s]) : null; }
function kitStatus(d, need){
  need=Math.max(1, need||1);
  const pp=(d.also||[]).find(s=>typeof ppDef==="function" && ppDef(s)); const have=pp?(PP.counts[pp]||0):0;
  if(have>=need) return {k:"ready", txt:"Pre-packed kit on the shelf ("+have+")"};
  const parts=(CAT.k[d.from]||[]).filter(p=>p.sku!=="MS-TRK");
  const build=need-have, short=[]; // only the kits not already pre-packed have to be built from parts
  for(const p of parts){ const skus=p.any||[p.sku]; let tot=0, tracked=false, seen=new Set();
    for(const s of skus){ const st=STK.get(s)||STK.get(norm(s)); if(!st || st.unlimited || seen.has(st)) continue; seen.add(st); tracked=true; tot+=Math.max(0, st.qty||0); }
    if(!tracked || tot<build*(p.q||1)) short.push(p.label||itemName(skus[0])); }
  if(parts.length && !short.length) return {k:"ready", txt:(have?have+" pre-packed, build "+build+" more: every part is on the shelf":"No pre-packed kit, but every part is on the shelf: build one")};
  return {k:"back", txt:"Out of stock: "+(have?"only "+have+" pre-packed kit"+(have===1?"":"s"):"no pre-packed kit on the shelf"), why:short.length?"Parts not counted in stock: "+short.join(", "):""};
}
window.kitStatus=kitStatus;
const _stockKind21=stockKind;
stockKind=function(sku){ const s=stockOf(sku); if(s && s.pack) return s.qty>0?"ready":"back"; return _stockKind21(sku); };
function orderStock21(x){
  if(!STK.size) return null; let any=false, all=true, back=false;
  let rows; try{ rows=applyPrepacks(buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})))); }catch(e){ rows=[]; }
  for(const r of rows){ if(r.np) continue; any=true;
    if(r.pack) continue;
    let k; const kd=kitOfRow(r);
    if(kd) k=kitStatus(kd, r.need).k;
    else { const ks=(r.any||[]).map(stockKind); k=ks.includes("ready")?"ready":ks.includes("back")?"back":"untracked"; }
    if(k==="back") back=true; if(k!=="ready") all=false; }
  if(back) return "back"; if(any&&all) return "ready"; return "untracked";
}
orderStock=function(x){ return (typeof boMarked==="function" && boMarked(x)) ? "back" : orderStock21(x); };
function rowBack21(r){ const kd=kitOfRow(r); return kd ? kitStatus(kd, r.need).k==="back" : (r.any||[]).some(k=>stockKind(k)==="back"); }
if(typeof boItems==="function") boItems=function(x){
  let rows=[]; try{ rows=applyPrepacks(buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})))); }catch(e){}
  const bk=rows.filter(r=>!r.np && !r.pack && rowBack21(r)); return (bk.length||!boMarked(x)?bk:rows.filter(r=>!r.np)).map(r=>({key:r.any[0]||r.key, name:rowName(r)+(r.need>1?" (× "+r.need+")":"")}));
};
if(typeof openBackorder==="function"){ const _ob21=openBackorder; openBackorder=function(){
  // the dialog ticks rows with any "back" label: answer for kit rows by the kit as a whole
  const prev=stockKind, m=new Map();
  (order&&order.rows||[]).forEach(r=>{ const kd=kitOfRow(r); if(kd){ const k=kitStatus(kd, r.need).k; (r.any||[]).forEach(s=>m.set(s,k)); } });
  stockKind=s=>m.has(s)?m.get(s):prev(s);
  try{ return _ob21.apply(this,arguments); } finally{ stockKind=prev; }
}; }
const _stockBadge21=stockBadge;
stockBadge=function(skus, row){
  const kd=kitOfRow({any:skus});
  if(kd && STK.size){ const need=(row&&row.need) || (order&&order.rows||[]).filter(r=>r.any&&r.any[0]===kd.sku).reduce((a,r)=>a+(r.need||0),0)||1; const s=kitStatus(kd, need); const t=el("span","tag stk "+(s.k==="ready"?"ok":"warn"), s.txt); if(s.why) t.title=s.why; return t; }
  const s=skus && skus.length && stockOf(skus.find(k=>stockOf(k))); if(s && s.pack && !(s.qty>0)) return el("span","tag warn stk","No pre-packed kit on the shelf");
  return _stockBadge21(skus);
};

// ----- 3. order panel: items, box + shipping, order info at the bottom -----
function oiWrap(){
  const sv=$("shipView"); if(!sv) return null;
  let w=$("orderInfo"); if(!w){ w=el("section","oi-wrap"); w.id="orderInfo"; }
  if(sv.nextElementSibling!==w) sv.after(w);
  w.hidden=sv.hidden || !order || !!order.example;
  return w;
}
const OI_KEEP=/Customer note|Gift order|International|hold/i; // packing instructions stay with the items
function oiCard(w){ let c=w.querySelector(".oi-card"); if(!c){ c=el("div","card oi-card"); c.append(el("div","order-no sm","Order info")); w.append(c); } return c; }
function oiFromOrder(){
  const ov=$("orderView"), w=oiWrap(); if(!ov || !w) return;
  w.textContent="";
  const card=ov.querySelector(".card"); if(!card || !order || order.example){ w.hidden=true; return; }
  const c=oiCard(w);
  [...card.children].forEach(x=>{
    if(x.matches(".order-head,.picks,.boxcall,.bar,.err,.fb,.done-banner")) return;
    if(x.matches(".note-box") && OI_KEEP.test(x.textContent||"")) return;
    if(x.matches(".bo-btn,.note-box,.py-box,.row,.hist,.photos,.cn-box,.kv") || x.querySelector("button")) c.append(x);
  });
  const pk=card.querySelector(":scope > .picks"); if(pk){ let at=pk; card.querySelectorAll(":scope > .boxcall").forEach(bc=>{ if(at.nextElementSibling!==bc) at.after(bc); at=bc; }); }
  oiFromShip();
}
function oiFromShip(){
  const w=oiWrap(); if(!w || w.hidden) return;
  const card=document.querySelector("#shipView .card.ship"); const c=oiCard(w);
  c.querySelectorAll(".cn-box").forEach(n=>n.remove());
  let cn=card && card.querySelector(".cn-box");
  if(!cn && typeof cnBox==="function" && SH && SH.info && SH.info.ship_to && order && !order.example) cn=cnBox(SH.info.ship_to);
  if(cn) c.insertBefore(cn, c.children[1]||null);
  w.hidden=c.children.length<2;
}
const _renderOrder21=renderOrder;
renderOrder=function(){ const r=_renderOrder21.apply(this,arguments); try{ oiFromOrder(); }catch(e){ console.error("oi",e); } return r; };
// ----- 4. rates: three picks -----
function ratePicks(rates, auto){
  if(!rates || rates.length<=3) return null;
  const cheap=rates.slice().sort((a,b)=>a.amount-b.amount)[0];
  const withDays=rates.filter(r=>r.days>0);
  const fast=withDays.length?withDays.slice().sort((a,b)=>a.days-b.days||a.amount-b.amount)[0]:null;
  const out=new Map(), add=(r,t)=>{ if(r) out.set(r, out.has(r)?out.get(r)+" · "+t:t); };
  add(cheap,"Cheapest"); if(auto) add(auto,"Best value"); add(fast,"Fastest");
  // fill to 3 different rates: cheapest ones that beat the cheapest rate's days first, then the next cheapest
  const rest=rates.filter(r=>!out.has(r)).sort((a,b)=>{ const fa=a.days>0&&cheap.days>0&&a.days<cheap.days?0:1, fb=b.days>0&&cheap.days>0&&b.days<cheap.days?0:1; return fa-fb||a.amount-b.amount; });
  for(const r of rest){ if(out.size>=3) break; out.set(r, r.days>0&&cheap.days>0&&r.days<cheap.days?"Faster":"Also good"); }
  return out;
}
const _renderShip21=renderShip;
renderShip=function(){
  _renderShip21.apply(this,arguments);
  try{
    oiFromShip();
    if(!SH || !SH.rates || !SH.rates.length) return;
    if(SH._rr!==SH.rates){ SH._rr=SH.rates; SH.autoSel=SH.sel; SH.allRates=false; }
    const ul=document.querySelector("#shipView .rates"); if(!ul) return;
    const btns=[...ul.querySelectorAll(":scope > .rate")]; if(btns.length!==SH.rates.length) return;
    const picks=ratePicks(SH.rates, SH.rates.find(r=>r.rate_id===SH.autoSel)); if(!picks) return;
    btns.forEach((b,i)=>{ const r=SH.rates[i]; const lab=picks.get(r); const on=r.rate_id===SH.sel;
      if(lab){ const t=el("span","rp-tag",lab); b.firstChild && b.firstChild.prepend(t); b.classList.add("rp-pick"); }
      if(!lab && !on && !SH.allRates) b.hidden=true; });
    const more=SH.rates.length-[...picks.keys()].length;
    const tg=el("button","btn ghost sm rp-more", SH.allRates?"Show 3 picks":"Show all "+SH.rates.length+" rates ▾ ("+more+" more)"); tg.type="button";
    tg.onclick=()=>{ SH.allRates=!SH.allRates; renderShip(); }; ul.after(tg);
  }catch(e){ console.error("rates21",e); }
};
// keep the info section next to the ship section when the panel opens or closes, and hidden outside Pack
if(typeof openDrawer==="function"){ const _od21=openDrawer; openDrawer=function(){ const r=_od21.apply(this,arguments); oiWrap(); return r; }; }
if(typeof closeDrawer==="function"){ const _cd21=closeDrawer; closeDrawer=function(){ const r=_cd21.apply(this,arguments); oiWrap(); return r; }; }
{ const _sm21=setMode; setMode=function(){ const r=_sm21.apply(this,arguments); oiWrap(); return r; }; }
(function(){ const s=document.createElement("style"); s.textContent=
  ".oi-wrap[hidden]{display:none!important}.oi-wrap{display:block;margin-top:14px}.oi-card{display:grid;gap:8px}.oi-card>.order-no{margin-bottom:2px}.oi-card .py-box{margin-top:0}"+
  ".rp-tag{display:inline-block;font:700 11px/1 var(--f-ui,inherit);text-transform:uppercase;letter-spacing:.04em;color:var(--brand);background:color-mix(in srgb,var(--brand) 12%,transparent);border-radius:6px;padding:3px 6px;margin-right:8px;vertical-align:2px}"+
  ".rp-more{margin-top:8px;width:100%}.rate[hidden]{display:none!important}";
  document.head.append(s); })();
