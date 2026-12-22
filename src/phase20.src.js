/* ---------- Phase 20 (Dec 19): Inventory > All items ----------
   Every item the shop holds in one list: every Squarespace variant (tracked counts and Unlimited), the station's
   pre-packed kits and packing supplies. Shows store stock, units sold but still on the shelf (waiting to ship),
   on-shelf count, value at cost and the last change. Adjust one item (add / remove / set shelf count / start
   tracking / make Unlimited) with a reason, or switch to Count mode and type (or scan) shelf counts for many.
   Every change goes to one history (server KV "invlog", /api/x/inv/*). ---------- */
const IV={sec:store.get("ivSec")||"stock", data:null, err:"", busy:false, q:store.get("ivQ")||"", f:store.get("ivF")||"all", sort:store.get("ivSort")||"tracked", count:false, counted:{}, flash:"", lim:250, at:0};
const IV_ADD=["received","found","returned","other"], IV_REM=["damaged","kit","sample","lost","personal","other"];
const ivReasonTxt=k=>((IV.data&&IV.data.reasons)||{})[k]||({sale:"Sold",station:"Station"})[k]||k||"";
const ivKey=()=>(window.crypto&&crypto.randomUUID)?crypto.randomUUID():"iv"+Date.now().toString(36)+Math.random().toString(36).slice(2,12);
const ivNum=v=>(Math.round((+v||0)*100)/100).toLocaleString();
async function ivLoad(force){
  if(IV.busy) return; if(!force && IV.data && Date.now()-IV.at<60000) return;
  IV.busy=true; if(BT.view==="inv") renderBoard();
  try{ IV.data=await apiJ("/api/x/inv/all"); IV.err=""; IV.at=Date.now(); }catch(e){ IV.err=errMsg(e); }
  IV.busy=false; if(BT.view==="inv") renderBoard();
}
// units sold and not shipped yet, by station SKU (ShipStation SKUs can be old SQ codes)
// pick and pack listings: made of parts that also sell alone (Trickler options, Henderson tray + bracket, bridge packs)
// on-hand counts (Patrick, Dec 19): the count is what's on the shelf and the label takes it out, so a count is set as
// counted; Available = on hand minus waiting to ship (below 0 = backordered). Shipping can take a count below 0.
const ivOH=()=>!!(IV.data&&IV.data.onhand), ivFloor=v=>ivOH()?v:Math.max(0,v);
const ivPick=sku=>{ const k=norm(sku); return !/^MS-TRK-PRE/.test(k) && CAT.k && (CAT.k[sku]||CAT.k[k]) || null; };
/* the first Trickler products in ShipStation, not in the catalog (same three as the server) */
const IV_OLD3={SQ5865384:"MS-TRK",SQ3967115:"MS-KIT-ULT",SQ5678124:"MS-KIT-STD"};
function ivPendBy(){ const m=new Map(); const add=(k,q)=>m.set(k,(m.get(k)||0)+q);
  for(const [raw,q] of Object.entries((IV.data&&IV.data.pending)||{})){ const k=IV_OLD3[norm(raw)]||resolve(raw)||norm(raw);
    // a pick and pack listing waiting to ship holds its parts; a Trickler listing holds the Trickler, FX-123, cover
    // and the pre-built kit (never the kit's loose parts)
    const rec=ivPick(k);
    if(rec && /^MS-TRK-/.test(k)){ rec.filter(p=>p.sku && /^(MS-TRK|AND-FX123|MS-TRK-COVER-BLK)$/.test(norm(p.sku))).forEach(p=>add(norm(p.sku),q*(p.q||1))); if(/^MS-TRK-STD/.test(k)) add("MS-PK-STD",q); if(/^MS-TRK-ULT/.test(k)) add("MS-PK-ULT",q); continue; }
    if(rec){ rec.filter(p=>p.sku).forEach(p=>add(norm(p.sku),q*(p.q||1))); continue; }
    if(k==="MS-KIT-STD"||k==="MS-KIT-ULT"){ add(k.replace("KIT","PK"),q); continue; }
    add(k,q); }
  return m; }
function ivRows(){
  const d=IV.data; if(!d) return [];
  if(typeof catAddAll==="function") catAddAll(d.inventory);
  const pend=ivPendBy(), last=d.last||{}, costs=d.costs||{}, rows=[];
  const cost=(...k)=>{ for(const x of k){ if(x && costs[norm(x)]!=null) return +costs[norm(x)]; } return null; };
  for(const x of d.inventory||[]){
    const a=CAT.v[x.variantId]; const sku=a?a[0]:(x.sku||"");
    if(ivPick(sku)) continue; // a pick and pack listing (made of parts that sell alone), not something on the shelf
    const nm=a&&CAT.i[sku]?itemName(sku):(x.descriptor||x.sku||"(no name)");
    const p=(pend.get(sku)||0)+(x.sku && norm(x.sku)!==norm(sku)?(pend.get(norm(x.sku))||0):0);
    const tracked=!x.unlimited;
    rows.push({key:"s:"+x.variantId, kind:"store", vid:x.variantId, sku, sqSku:x.sku||"", name:nm, opt:a?itemOpt(sku):"", inCat:!!a, tracked, qty:tracked?(x.qty||0):null,
      pend:p, shelf:tracked?(ivOH()?(x.qty||0):(x.qty||0)+p):null, avail:tracked?(x.qty||0)-(ivOH()?p:0):null, cost:cost(sku,x.sku), last:last[x.variantId]||null, back:BACK_PREFIX.some(b=>norm(sku).startsWith(b)), combo:!!ivPick(sku)});
  }
  const defs=(d.prepack&&Array.isArray(d.prepack.defs))?d.prepack.defs:(typeof DEF_PACKS!=="undefined"?DEF_PACKS:[]);
  for(const k of defs){ const q=(d.prepack.counts||{})[k.sku]||0; rows.push({key:"p:"+k.sku, kind:"pp", id:k.sku, sku:k.sku, name:k.name, opt:"Pre-packed kit (kept by the station)", tracked:true, qty:q, pend:ivOH()?(pend.get(norm(k.sku))||0):0, shelf:q, avail:ivOH()?q-(pend.get(norm(k.sku))||0):undefined, cost:ivCanCost()?prCostOf(k.sku).c:null, last:last[k.sku]||null, inCat:true}); }
  for(const s of d.supplies||[]){ const nt=!!s.nt; // nt: comes with the product, not counted (phase 36)
    rows.push({key:"u:"+s.id, kind:"sup", id:s.id, sku:"", name:s.name, nt, opt:"Packing supply"+(nt?" · comes with the product, not counted":s.low?" · low at "+s.low:""), tracked:!nt, qty:nt?null:+s.count||0, pend:0, shelf:nt?null:+s.count||0, low:nt?0:+s.low||0, cost:null, last:last[s.id]||null, inCat:true}); }
  return rows;
}
const ivLowAt=()=>typeof LOWSTOCK!=="undefined"?LOWSTOCK:2;
// an item's own reorder point (phase 29 settings) replaces the shop-wide low level
const ivIsLow=r=>r.tracked && (r.kind!=="pp" || (r.cfg&&r.cfg.rp!=null)) && (r.kind==="sup"?(r.low>0 && r.qty<=r.low):(r.avail!=null?r.avail:r.qty)<=(r.rpEff!=null?r.rpEff:r.cfg&&r.cfg.rp!=null?r.cfg.rp:ivLowAt()));
const ivToday=t=>t && new Date(t).toDateString()===new Date().toDateString();
const IV_FILTERS=[["all","All"],["low","Low"],["out","Out"],["waiting","Waiting to ship"],["kits","Pre-packed kits"],["back","Backorder"],["changed","Changed today"],["nocat","Not in catalog"]];
// three separate lists (Patrick, Dec 19): stocked parts, custom order (not counted, still received and shipped), shipping supplies
const IV_SECS0=[["stock","Stocked parts"],["custom","Order-in parts"],["sup","Shipping supplies"]];
// Pricing & margin is a fourth view for Leads and Admins (Patrick, Dec 19: "show margin ... for admin or lead users")
const ivCanCost=()=>typeof isAtLeast==="function"?isAtLeast("lead"):true;
let IV_SECS=IV_SECS0;
const ivSecsNow=()=>{ IV_SECS=ivCanCost()?IV_SECS0.concat([["price","Pricing & margin"]]):IV_SECS0; if(!IV_SECS.some(x=>x[0]===IV.sec)) IV.sec="stock"; return IV_SECS; };
const ivSecOf=r=>r.kind==="sup"?"sup":r.oi?"custom":(r.kind==="pp"||r.tracked||r.combo)?"stock":"custom"; // order-in parts (phase 28) list with Custom order
function ivFilterOk(r,f){
  if(f==="kits") return r.kind==="pp";
  if(f==="back") return !!r.back;
  if(f==="low") return ivIsLow(r);
  if(f==="out") return r.tracked && r.kind!=="pp" && r.qty<=0;
  if(f==="waiting") return r.pend>0;
  if(f==="changed") return !!(r.last && ivToday(r.last.t));
  if(f==="nocat") return r.kind==="store" && !r.inCat;
  return true;
}
function ivMatch(r,q){ if(!q) return true; const hay=norm(r.name+" "+r.opt+" "+r.sku+" "+(r.sqSku||"")); const rs=resolve(q); if(rs && (norm(r.sku)===norm(rs))) return true; return norm(q).split(/\s+/).every(w=>hay.includes(w)); }
function ivSorted(rows){
  const by={
    tracked:(a,b)=>(b.tracked-a.tracked)||(a.kind==="store"?0:1)-(b.kind==="store"?0:1)||a.name.localeCompare(b.name)||a.opt.localeCompare(b.opt),
    name:(a,b)=>a.name.localeCompare(b.name)||a.opt.localeCompare(b.opt),
    sku:(a,b)=>(a.sku||"~").localeCompare(b.sku||"~"),
    low:(a,b)=>(a.tracked?a.qty:1e9)-(b.tracked?b.qty:1e9)||a.name.localeCompare(b.name),
    high:(a,b)=>(b.tracked?b.qty:-1)-(a.tracked?a.qty:-1)||a.name.localeCompare(b.name),
    value:(a,b)=>((b.shelf||0)*(b.cost||0))-((a.shelf||0)*(a.cost||0)),
    changed:(a,b)=>((b.last&&b.last.t)||0)-((a.last&&a.last.t)||0)
  }[IV.sort]||((a,b)=>0);
  return rows.slice().sort(by);
}
function ivLastTxt(l){
  if(!l) return "";
  const ch=l.op==="inc"?"+"+ivNum(l.qty):l.op==="dec"?"−"+ivNum(l.qty):l.op==="set"?"set "+ivNum(l.qty):l.op==="unlimited"?"Unlimited":"";
  return new Date(l.t).toLocaleDateString(undefined,{month:"numeric",day:"numeric"})+" · "+ch+(l.reason?" · "+ivReasonTxt(l.reason):"")+(l.who?" · "+l.who:"");
}

(function(){ const st=document.createElement("style"); st.textContent=".iv-secs{display:flex;gap:6px;margin:4px 0 14px;border-bottom:1px solid var(--line,#e3e6ea);flex-wrap:wrap}.iv-sec{background:none;border:0;border-bottom:3px solid transparent;padding:8px 12px;font:inherit;font-weight:600;cursor:pointer;color:inherit;opacity:.7}.iv-sec.on{border-bottom-color:currentColor;opacity:1}.iv-sec i{font-style:normal;font-weight:500;margin-left:6px;opacity:.6;font-size:.9em}"; document.head.append(st); })();
function renderInv(v){
  ivSecsNow();
  const c=el("div","card iv-card");
  const head=el("div","order-head"); const hl=el("div");
  const SEC_TXT={stock:ivOH()?"Parts we keep on the shelf and count: what's on hand, units waiting to ship (still on the shelf) and what's available to sell (on hand minus waiting; below 0 is backordered). Stock comes off when the label is bought. Squarespace shows Unlimited unless Squarespace tracks stock is ticked; a ticked item sells out at 0.":"Parts we keep on the shelf and count: stock, units sold but not shipped yet (still on the shelf), and what's on the shelf. Website listings made from parts (Trickler + kit + FX-123 + cover) aren't listed here: selling one takes its parts out. Counts live in the station's stock library; the website only gets a copy (Trickler items, kits and kit parts always show Unlimited there).",
    custom:"Parts we order in for customers when they sell. Squarespace always shows them Unlimited. One marked Order-in part keeps a count when some are here; one that isn't counted can still be received and shipped as usual. Untick Order-in part or use Start tracking to make it a stocked part.",
    price:"Every website listing with its price, cost and margin after the card fee. Costs came from your pricing sheet once; change them here from now on (tap a cost). Listings made from parts add up their parts unless you give them their own cost. Only Leads and Admins see this.",
    sup:"Boxes, tape, labels and other packing supplies. Boxes come off by one per label."};
  hl.append(el("div","order-no sm","Inventory · "+(IV_SECS.find(x=>x[0]===IV.sec)||IV_SECS[0])[1].toLowerCase()), el("div","who",SEC_TXT[IV.sec]||""));
  const acts=el("div","row"); acts.style.cssText="flex-wrap:wrap;gap:8px;align-items:center";
  acts.append(xBtn(IV.busy||(IV.sec==="price"&&PR.busy)?"Loading…":"Refresh",()=>{ ivLoad(true); if(IV.sec==="price") prLoad(true); })); if(IV.sec==="price") acts.append(xBtn("Download CSV",()=>prCsv())); else { if(IV.sec!=="custom") acts.append(xBtn(IV.count?"Done counting":"Count mode",()=>{ IV.count=!IV.count; if(!IV.count && Object.keys(IV.counted).length && !confirm("Leave Count mode without saving "+Object.keys(IV.counted).length+" count(s)?")){ IV.count=true; return; } if(!IV.count) IV.counted={}; renderBoard(); }, IV.count?"":"ghost"),
); acts.append(xBtn("History",()=>ivHistory()), xBtn("Download CSV",()=>ivCsv())); if(ivOH() && ivCanCost() && IV.sec!=="sup") acts.append(xBtn(IV.push?"Updating…":"Update Squarespace",()=>ivPush())); }
  head.append(hl, acts); c.append(head);
  { const sw=el("div","iv-secs"); const allR=IV.data?ivRows():[];
    IV_SECS.forEach(([k,t])=>{ const b=el("button","iv-sec"+(IV.sec===k?" on":""),t); b.type="button"; if(IV.data && k!=="price") b.append(el("i",null,String(allR.filter(r=>ivSecOf(r)===k).length)));
      b.onclick=()=>{ if(IV.count && Object.keys(IV.counted).length && !confirm("Leave Count mode without saving "+Object.keys(IV.counted).length+" count(s)?")) return; IV.count=false; IV.counted={}; IV.sec=k; store.set("ivSec",k); IV.f="all"; store.set("ivF","all"); IV.lim=250; renderBoard(); }; sw.append(b); });
    c.append(sw); }
  if(IV.err) c.append(el("div","err",IV.err));
  const d=IV.data;
  if(!d){ c.append(el("p","hint",IV.busy?"Loading every item… (a few seconds)":"Not loaded yet.")); v.append(c); if(!IV.busy && !IV.err) ivLoad(); return; }
  if(d.invErr) c.append(el("div","err","Store stock: "+d.invErr));
  if(IV.sec==="price"){ renderPricing(c); v.append(c); return; }
  if(d.pendErr) c.append(el("p","hint","Couldn't read orders waiting to ship from ShipStation, so “waiting” shows 0. "+d.pendErr));
  const all=ivRows().filter(r=>ivSecOf(r)===IV.sec); if(IV.sec==="custom") IV.count=false;
  // summary tiles
  const tr=all.filter(r=>r.tracked), shelfUnits=tr.filter(r=>r.kind==="store").reduce((a,r)=>a+Math.max(0,r.shelf),0);
  const val=tr.reduce((a,r)=>a+(r.cost&&r.shelf>0?r.cost*r.shelf:0),0), noCost=tr.filter(r=>r.kind==="store" && r.shelf>0 && r.cost==null).length;
  const tiles=el("div","iv-tiles");
  const tile=(n,t,f,cls)=>{ const b=el("button","iv-tile"+(cls?" "+cls:"")+(IV.f===f?" on":"")); b.type="button"; b.append(el("b",null,String(n)), el("span",null,t)); b.onclick=()=>{ IV.f=IV.f===f?"all":f; store.set("ivF",IV.f); IV.lim=250; renderBoard(); }; tiles.append(b); };
  tile(all.length,IV.sec==="sup"?"supplies":"items","all");
  if(IV.sec==="stock") tile(ivNum(shelfUnits),"units on shelf","all");
  if(IV.sec!=="custom"){ tile(all.filter(ivIsLow).length,"low"+(IV.sec==="stock"?" (≤"+ivLowAt()+")":""),"low",all.some(ivIsLow)?"warn":"");
    const out=all.filter(r=>ivFilterOk(r,"out")).length; tile(out,"out","out",out?"bad":""); }
  if(IV.sec!=="sup") tile(all.filter(r=>r.pend>0).reduce((a,r)=>a+r.pend,0),"units waiting to ship","waiting");
  if(val>0){ const t=el("div","iv-tile static"); t.append(el("b",null,money2(val)), el("span",null,"on shelf at cost"+(noCost?" ("+noCost+" without a cost)":""))); t.title="Shelf units × cost (Leads and Admins set costs in Pricing & margin or by tapping a cost)"; tiles.append(t); }
  c.append(tiles);
  // search, filters, sort
  const bar=el("div","iv-bar");
  const q=el("input","txt iv-q"); q.id="ivQ"; q.placeholder="Search or scan: name, SKU, option"; q.value=IV.q; q.autocomplete="off"; q.spellcheck=false;
  let tq; q.oninput=()=>{ clearTimeout(tq); tq=setTimeout(()=>{ IV.q=q.value; store.set("ivQ",IV.q); IV.lim=250; const p=q.selectionStart; renderBoard(); const n=$("ivQ"); if(n){ n.focus(); try{ n.setSelectionRange(p,p); }catch(e){} } },180); };
  const so=el("select","bt-sel"); so.setAttribute("aria-label","Sort");
  [["tracked","Tracked first"],["name","Name"],["sku","SKU"],["low","Fewest first"],["high","Most first"],["value","Value"],["changed","Recently changed"]].forEach(([k,t])=>{ const o=el("option",null,"Sort: "+t); o.value=k; o.selected=IV.sort===k; so.append(o); });
  so.onchange=()=>{ IV.sort=so.value; store.set("ivSort",IV.sort); renderBoard(); };
  bar.append(q, so); c.append(bar);
  const chips=el("div","qchips iv-chips");
  IV_FILTERS.forEach(([k,t])=>{ const n=all.filter(r=>ivFilterOk(r,k)).length; if(k!=="all" && !n && IV.f!==k) return; const b=el("button","qchip"+(IV.f===k?" on":""),t); b.type="button"; b.append(el("i",null,String(n))); b.onclick=()=>{ IV.f=k; store.set("ivF",k); IV.lim=250; renderBoard(); }; chips.append(b); });
  c.append(chips);
  if(IV.count) c.append(el("div","note-box",ivOH()?"Count mode: type what's physically on the shelf (or scan items: each scan adds 1). On hand becomes what you counted. Nothing changes until you press Save.":"Count mode: type what's physically on the shelf (or scan items: each scan adds 1). Store stock becomes the count minus units waiting to ship, because those are sold but still on the shelf. Nothing changes until you press Save."));
  const rows=ivSorted(all.filter(r=>ivFilterOk(r,IV.f) && ivMatch(r,IV.q)));
  const t=el("div","iv-t"); const h=el("div","iv-r iv-h");
  (IV.sec==="sup"?["Item","","On hand","","","","Last change",IV.count?"Counted":""]:IV.sec==="custom"?["Item","SKU",ivOH()?"On hand":"Stock","Waiting","",ivCanCost()?"Cost":"","Last change",""]:["Item","SKU",ivOH()?"On hand":"Stock","Waiting",ivOH()?"Available":"On shelf",ivCanCost()?"Cost · value":"","Last change",IV.count?"Counted":""]).forEach(x=>h.append(el("div",null,x))); t.append(h);
  rows.slice(0,IV.lim).forEach(r=>t.append(ivRow(r)));
  if(!rows.length) t.append(el("p","hint",IV.q?"Nothing matches “"+IV.q+"”.":"Nothing here."));
  c.append(t);
  if(rows.length>IV.lim){ const m=xBtn("Show all "+rows.length+" ("+(rows.length-IV.lim)+" more)",()=>{ IV.lim=1e9; renderBoard(); }); m.style.marginTop="10px"; c.append(m); }
  c.append(el("p","hint","Showing "+Math.min(rows.length,IV.lim)+" of "+rows.length+(IV.at?" · loaded "+new Date(IV.at).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"}):"")));
  if(IV.count){ const n=Object.keys(IV.counted).length; const sb=el("div","iv-save");
    sb.append(el("b",null,n?n+" count"+(n===1?"":"s")+" typed":"Type counts to save"), xBtn("Save counts",()=>ivSaveCounts(),""), xBtn("Clear",()=>{ IV.counted={}; renderBoard(); }));
    sb.querySelectorAll("button")[0].disabled=!n; c.append(sb); }
  v.append(c);
}
function ivRow(r){
  const row=el("div","iv-r"+(IV.flash===r.key?" flashrow":"")+(ivFilterOk(r,"out")?" out":ivIsLow(r)?" low":"")); row.dataset.k=r.key;
  const it=el("div","iv-it"); it.append(el("b",null,r.name)); if(r.opt) it.append(el("span","bt-sub",r.opt));
  const tags=el("span","qtags");
  if(r.kind==="pp") tags.append(el("span","tag","Kit")); if(r.kind==="sup") tags.append(el("span","tag","Supply"));
  if(r.kind==="store" && !r.inCat) tags.append(el("span","tag warn","Not in station catalog"));
  if(r.combo) tags.append(el("span","tag","From parts"));
  if(tags.childNodes.length) it.append(tags);
  row.append(it, el("div","iv-sku mono",r.sku||(r.kind==="sup"?"—":"")));
  const stCell=el("div","iv-n");
  if(!r.tracked) stCell.append(el("span","tag"+(r.back?" warn":""),r.back?"Backorder":"Not counted")); else stCell.append(el("b",null,ivNum(r.qty)));
  const nc=(t,l)=>{ const x=el("div","iv-n",t); x.dataset.l=l; return x; }; stCell.dataset.l=ivOH()?"On hand":"Store";
  row.append(stCell, nc(r.pend?String(r.pend):"","Waiting"), (ivOH()&&(r.kind==="store"||r.kind==="pp")?ivAvailCell(r):nc(r.tracked?ivNum(r.shelf):"","On shelf")),
    ivValCell(r), el("div","iv-last bt-sub",ivLastTxt(r.last)));
  const a=el("div","iv-act");
  if(r.combo){ a.append(el("span","bt-sub","Count its parts")); row.append(a); return row; }
  if(r.nt){ row.append(a); return row; } // turned back on in Packaging > Boxes (Count stock)
  if(IV.count){
    if(r.tracked){ const i=el("input","qin iv-cnt"); i.type="number"; i.min="0"; i.step=r.kind==="sup"?"any":"1"; i.inputMode="decimal"; i.placeholder=ivNum(r.shelf); i.value=IV.counted[r.key]!=null?IV.counted[r.key]:""; i.dataset.k=r.key; i.setAttribute("aria-label","Counted on shelf: "+r.name);
      i.oninput=()=>{ if(i.value==="") delete IV.counted[r.key]; else IV.counted[r.key]=i.value; const sb=document.querySelector(".iv-save b"); const n=Object.keys(IV.counted).length; if(sb){ sb.textContent=n?n+" count"+(n===1?"":"s")+" typed":"Type counts to save"; sb.nextSibling.disabled=!n; } diff(); };
      i.onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); const all=[...document.querySelectorAll(".iv-cnt")]; const n=all[all.indexOf(i)+1]; if(n) n.focus(); } };
      const df=el("span","bt-sub iv-diff"); const diff=()=>{ const v=IV.counted[r.key]; if(v==null||v===""){ df.textContent=""; return; } const d=+v-r.shelf; df.textContent=d===0?"no change":(d>0?"+":"")+ivNum(d); df.className="bt-sub iv-diff "+(d===0?"":d>0?"up":"down"); }; diff();
      a.append(i, df);
    }
  } else {
    if(r.tracked){ a.append(xBtn("−",()=>ivAdjust(r,"rem")), xBtn("+",()=>ivAdjust(r,"add"))); a.querySelectorAll("button").forEach((b,i)=>{ b.title=i?"Add stock":"Remove stock"; b.classList.add("iv-pm"); }); }
    a.append(xBtn(r.tracked?"Adjust…":"Start tracking…",()=>ivAdjust(r,r.tracked?"set":"track")));
  }
  row.append(a);
  return row;
}

// Phase 37: a kit added takes one 8x8x6 box off (it's boxed when it goes on the shelf). A count that only fixes a mistake
// shouldn't, so there's a tick, shown while the kit count is going up.
function kitBoxTick(sku, up){
  if(!/^MS-PK-(STD|ULT)$/.test(String(sku||"").toUpperCase())) return null;
  const lb=el("label"); lb.style.cssText="display:flex;gap:8px;align-items:center"; const c=el("input"); c.type="checkbox"; c.checked=true; c.className="kb37"; const t=el("span"); lb.append(c,t);
  const draw=()=>{ const n=up(); lb.style.display=n>0?"flex":"none"; t.textContent="Newly packed kits: take "+n+" 8x8x6 box"+(n===1?"":"es")+" off"; }; draw();
  return {el:lb, draw, on:()=>up()>0 && c.checked, set:v=>{ c.checked=v; }};
}
// ----- one item: add / remove / set count / start tracking / make Unlimited -----
function ivAdjust(r, start){
  const {box,close}=modal("Adjust: "+r.name+(r.opt&&r.kind==="store"?" · "+r.opt:""), 560);
  const info=el("div","iv-info");
  const stat=(t,v)=>{ const s=el("div"); s.append(el("span","bt-sub",t), el("b",null,v)); info.append(s); };
  if(r.kind==="store" && ivOH()){ stat("On hand", r.tracked?ivNum(r.qty):"Unlimited"); stat("Waiting to ship", String(r.pend||0)); if(r.tracked) stat("Available", ivNum(r.avail)); }
  else if(r.kind==="store"){ stat("Store stock", r.tracked?ivNum(r.qty):"Unlimited"); stat("Waiting to ship", String(r.pend||0)); if(r.tracked) stat("On shelf", ivNum(r.shelf)); }
  else if(r.kind==="pp" && ivOH()){ stat("Kits on shelf", ivNum(r.qty)); stat("Waiting to ship", String(r.pend||0)); stat(r.avail<0?"Backordered":"Available", ivNum(r.avail<0?-r.avail:r.avail)); } // a kit order waiting to ship holds a pre-built kit
  else stat(r.kind==="pp"?"Kits on shelf":"On hand", ivNum(r.qty));
  if(r.sku) stat("SKU", r.sku);
  box.append(info);
  const modes=r.tracked?[["add","Add"],["rem","Remove"],["set","Set shelf count"]].concat(r.kind==="store"?[["unl","Make Unlimited"]]:[]):(r.kind==="store" && ivOH() && !r.combo?[["add","Add (received)"],["track","Set shelf count"]]:[["track","Start tracking"]]); // on-hand: anything added is counted
  let m=modes.some(x=>x[0]===start)?start:modes[0][0];
  const seg=el("div","qchips"); box.append(seg);
  const body=el("div","iv-form"); box.append(body);
  const msg=el("div","iv-prev"); const go=el("button","btn","Save"); go.type="button"; let keySig="", saveKey="", kb=null;
  function draw(){
    seg.textContent=""; modes.forEach(([k,t])=>{ const b=el("button","qchip"+(m===k?" on":""),t); b.type="button"; b.onclick=()=>{ m=k; draw(); }; seg.append(b); });
    body.textContent="";
    if(m==="unl"){ body.append(el("p","hint","The stock library stops counting this item and the website takes any amount (backorder). Use this for items you order in when they sell; the "+r.qty+" in stock now won't be counted any more.")); msg.textContent="Store stock: "+ivNum(r.qty)+" → Unlimited"; go.textContent="Make Unlimited"; go.disabled=false; return; }
    const qlab=m==="add"?"How many to add":m==="rem"?"How many to remove":m==="set"||m==="track"?"Counted on the shelf now":"";
    const qi=el("input","txt"); qi.type="number"; qi.min="0"; qi.step=r.kind==="sup"?"any":"1"; qi.inputMode="decimal"; qi.id="ivQty"; qi.value=m==="add"||m==="rem"?"1":"";
    const rs=el("select","bt-sel"); rs.id="ivWhy";
    const list=m==="add"?IV_ADD:m==="rem"?IV_REM:m==="track"?["track"]:["count","found","lost","damaged","other"];
    list.forEach(k=>{ const o=el("option",null,ivReasonTxt(k)); o.value=k; rs.append(o); });
    const nt=el("input","txt"); nt.id="ivNote"; nt.placeholder="Note (optional; PO #, who, why)"; nt.maxLength=200;
    body.append(lblEl(qlab), qi, lblEl("Reason"), rs, lblEl("Note"), nt);
    if((m==="track"||m==="add") && !r.tracked && ivOH()) body.append(el("p","hint","The station starts counting this item from now on. Whether Squarespace shows a number or Unlimited is separate: that's the \"Squarespace tracks stock\" box, and it stays Unlimited unless you tick it."));
    else if(m==="track" && !r.back) body.append(el("p","hint","The stock library counts this item from now on and the website sells out at 0. Leave it Unlimited if you order it in after each sale."));
    kb=r.kind==="pp"&&(m==="add"||m==="set")?kitBoxTick(r.id,()=>m==="add"?(+qi.value||0):qi.value===""?0:(+qi.value||0)-r.qty):null;
    if(kb){ body.append(kb.el); rs.onchange=()=>kb.set(!/^(found|returned)$/.test(rs.value)); }
    const prev=()=>{ if(kb) kb.draw();
      const n=+qi.value; const ok=qi.value!=="" && n>=0 && (r.kind==="sup"||Number.isInteger(n)) && (m==="set"||m==="track"||n>0);
      go.disabled=!ok; go.textContent="Save";
      if(!ok){ msg.textContent=qi.value===""?"":"Type a whole number."; return; }
      if(r.kind!=="store"){ const nv=m==="add"?r.qty+n:m==="rem"?Math.max(0,r.qty-n):n; msg.textContent=(r.kind==="pp"?"Kits":"On hand")+": "+ivNum(r.qty)+" → "+ivNum(nv); return; }
      if(m==="add"||m==="rem"){ const nv=r.qty+(m==="add"?n:-n); msg.textContent=(ivOH()?"On hand: ":"Store stock: ")+(r.tracked?ivNum(r.qty):"not counted")+" → "+ivNum(ivFloor(nv))+(nv<0?(ivOH()?" (below 0)":" (can't go below 0)"):""); go.disabled=nv<0 && !ivOH(); return; }
      if(ivOH()){ msg.textContent="On hand: "+(r.tracked?ivNum(r.qty):"Unlimited")+" → "+n+(r.pend?" · available "+(n-r.pend)+" after "+r.pend+" waiting to ship":""); return; }
      const st=Math.max(0,n-(r.pend||0));
      msg.textContent="Store stock: "+(r.tracked?ivNum(r.qty):"Unlimited")+" → "+st+(r.pend?" ("+n+" on the shelf minus "+r.pend+" waiting to ship)":"");
    };
    qi.oninput=prev; qi.onkeydown=e=>{ if(e.key==="Enter" && !go.disabled){ e.preventDefault(); go.click(); } }; prev();
    setTimeout(()=>{ qi.focus(); qi.select(); },30);
  }
  go.onclick=async()=>{
    let line, reason;
    if(m==="unl"){ line={op:"unlimited"}; reason="unlimited"; }
    else { const n=+$("ivQty").value; reason=$("ivWhy").value;
      if(m==="add") line={op:"inc",qty:n}; else if(m==="rem") line={op:"dec",qty:n};
      else line={op:"set",qty:r.kind==="store"&&!ivOH()?Math.max(0,n-(r.pend||0)):n}; }
    const note=m==="unl"?"":$("ivNote").value.trim();
    if(reason==="other" && !note){ MC.toast("Add a short note when the reason is Other","bad"); $("ivNote").focus(); return; }
    Object.assign(line,{kind:r.kind, vid:r.vid, id:r.id, sku:r.sku, name:r.name+(r.opt&&r.kind==="store"?" · "+r.opt:""), before:r.tracked?r.qty:null}); if(kb) line.box=kb.on();
    const sig=JSON.stringify([reason,note,line]); if(sig!==keySig){ keySig=sig; saveKey=ivKey(); }
    go.disabled=true; go.textContent="Saving…";
    try{ const res=await apiJ("/api/x/inv/adjust",{key:saveKey, reason, note, lines:[line]}); ivApplied(res.entries||[]); close(); MC.toast("Saved: "+r.name+" "+ivLastTxt(res.entries&&res.entries[0]).split(" · ")[1],"ok"); }
    catch(e){ MC.toast(errMsg(e),"bad"); go.disabled=false; go.textContent="Save"; }
  };
  draw();
  const hist=el("div","iv-hist"); hist.append(el("p","hint","Loading history…"));
  box.append(msg, rowOf(go, cancelBtn(close), xBtn("Full history",()=>{ close(); ivHistory(r); })), hist);
  apiJ("/api/x/inv/log?n=8&k="+encodeURIComponent(r.vid||r.id||r.sku)).then(x=>{ hist.textContent=""; if(!(x.log||[]).length){ hist.append(el("p","hint","No changes recorded yet.")); return; } hist.append(el("div","bt-sub","Recent changes")); x.log.forEach(e=>hist.append(el("div","bt-sub",ivLastTxt(e)+(e.before!=null&&e.after!=null?" ("+ivNum(e.before)+" → "+ivNum(e.after)+")":"")+(e.note?" · “"+e.note+"”":"")))); }).catch(()=>{ hist.textContent=""; });
}
// patch the loaded list (and the station's stock map) without waiting for a reload
function ivApplied(entries){
  const d=IV.data; if(!d) return;
  for(const e of entries){
    d.last=d.last||{}; d.last[e.vid||e.id]={t:e.t, who:e.who, op:e.op, qty:e.qty, reason:e.reason};
    if(e.kind==="store"){ const x=(d.inventory||[]).find(i=>i.variantId===e.vid); if(!x) continue;
      if(e.op==="unlimited"){ x.unlimited=true; x.qty=null; } else { const cur=x.unlimited?0:(x.qty||0); x.unlimited=false; x.qty=e.op==="set"?e.qty:ivFloor(cur+(e.op==="inc"?e.qty:-e.qty)); }
      const s=CAT.v[e.vid]; const st=(s&&STK.get(s[0]))||[...STK.values()].find(v=>v.vid===e.vid); if(st){ st.unlimited=x.unlimited; st.qty=x.qty; }
    } else if(e.kind==="pp"){ d.prepack.counts[e.id]=e.after; if(typeof PP!=="undefined") PP.counts[e.id]=e.after; }
    else { const s=(d.supplies||[]).find(i=>i.id===e.id); if(s) s.count=e.after; if(typeof SUP!=="undefined" && SUP.items){ const t=SUP.items.find(i=>i.id===e.id); if(t) t.count=e.after; } }
  }
  if(BT.view==="inv") renderBoard(); if(typeof renderQueue==="function") renderQueue();
}
// ----- Count mode save -----
async function ivSaveCounts(){
  const rows=new Map(ivRows().map(r=>[r.key,r]));
  const lines=[], same=[]; // same: counted and it matched, so nothing changes but the item was counted
  const sameSave=()=>{ if(same.length && typeof I29!=="undefined") apiJ("/api/x/inv2/counted",{keys:same}).then(r=>{ I29.counted=r.counted||I29.counted; renderBoard(); }).catch(()=>{}); };
  for(const [k,v] of Object.entries(IV.counted)){ const r=rows.get(k); if(!r||!r.tracked||v==="") continue; const n=+v;
    if(!(n>=0) || (r.kind!=="sup" && !Number.isInteger(n))){ MC.toast("“"+r.name+"”: type a whole number","bad"); return; }
    const want=r.kind==="store"&&!ivOH()?Math.max(0,n-(r.pend||0)):n; if(want===r.qty){ if(r.vid||r.id) same.push(r.vid||r.id); continue; }
    lines.push({kind:r.kind, vid:r.vid, id:r.id, sku:r.sku, name:r.name+(r.opt&&r.kind==="store"?" · "+r.opt:""), op:"set", qty:want, before:r.qty, _r:r, _n:n}); }
  sameSave();
  if(!lines.length){ IV.counted={}; MC.toast("All counts match, nothing to change","ok"); renderBoard(); return; }
  const {box,close}=modal("Save "+lines.length+" count"+(lines.length===1?"":"s"), 640);
  const l=el("div","iv-hist"); lines.forEach(x=>l.append(el("div",null,x.name+": "+ivNum(x.before)+" → "+ivNum(x.qty)+(x._r.pend&&!ivOH()?" (counted "+x._n+", "+x._r.pend+" waiting to ship)":""))));
  const rs=el("select","bt-sel"); ["count","found","lost","damaged","other"].forEach(k=>{ const o=el("option",null,ivReasonTxt(k)); o.value=k; rs.append(o); });
  const nt=el("input","txt"); nt.placeholder="Note (optional, e.g. year-end count)"; nt.maxLength=200;
  const kits=lines.filter(x=>x.kind==="pp" && /^MS-PK-(STD|ULT)$/.test(x.id) && x.qty>x.before), kb=kits.length?kitBoxTick(kits[0].id,()=>kits.reduce((a,x)=>a+x.qty-x.before,0)):null;
  const go=el("button","btn buy","Save "+lines.length); go.type="button"; if(kb) l.append(kb.el);
  box.append(l, lblEl("Reason"), rs, lblEl("Note"), nt, rowOf(go, cancelBtn(close)));
  let done=0, keys=[], fixed=null;
  go.onclick=async()=>{
    if(rs.value==="other" && !nt.value.trim()){ MC.toast("Add a short note when the reason is Other","bad"); return; }
    if(!fixed){ fixed={reason:rs.value, note:nt.value.trim()}; rs.disabled=true; nt.disabled=true; if(kb){ kits.forEach(x=>x.box=kb.on()); kb.el.querySelector("input").disabled=true; } }
    go.disabled=true; go.textContent="Saving…";
    try{ for(let i=done;i<lines.length;i+=50){ const part=lines.slice(i,i+50).map(({_r,_n,...x})=>x); const b=i/50; keys[b]=keys[b]||ivKey();
        const res=await apiJ("/api/x/inv/adjust",{key:keys[b], reason:fixed.reason, note:fixed.note, lines:part}); ivApplied(res.entries||[]); done+=part.length;
        lines.slice(i,i+50).forEach(x=>delete IV.counted[x._r.key]); }
      close(); IV.count=false; IV.counted={}; MC.toast("Saved "+done+" count"+(done===1?"":"s"),"ok"); renderBoard();
    }catch(e){ MC.toast((done?"Saved "+done+", then: ":"")+errMsg(e),"bad"); go.disabled=false; go.textContent="Try again"; renderBoard(); }
  };
}
// ----- history -----
async function ivHistory(r){
  const {box,close}=modal(r?"History: "+r.name:"Inventory history", 900);
  const q=el("input","txt"); q.placeholder="Filter: item, SKU, person, reason"; const list=el("div","iv-hlist"); const dl=xBtn("Download CSV",()=>{});
  box.append(rowOf(q, dl, cancelBtn(close)), list); list.append(el("p","hint","Loading…"));
  let log=[];
  try{ log=(await apiJ("/api/x/inv/log?n=1000"+(r?"&k="+encodeURIComponent(r.vid||r.id||r.sku):""))).log||[]; }catch(e){ list.textContent=""; list.append(el("div","err",errMsg(e))); return; }
  const nm=e=>e.name||(e.vid&&CAT.v[e.vid]?itemName(CAT.v[e.vid][0])+(itemOpt(CAT.v[e.vid][0])?" · "+itemOpt(CAT.v[e.vid][0]):""):"")||e.sku||e.id||e.vid;
  const chg=e=>e.op==="inc"?"+"+ivNum(e.qty):e.op==="dec"?"−"+ivNum(e.qty):e.op==="set"?"set to "+ivNum(e.qty):"Unlimited";
  const shown=()=>{ const f=norm(q.value); return log.filter(e=>!f || norm([nm(e),e.sku,e.who,ivReasonTxt(e.reason),e.note].join(" ")).includes(f)); };
  const draw=()=>{ list.textContent=""; const L=shown();
    if(!L.length){ list.append(el("p","hint",log.length?"Nothing matches.":"No changes recorded yet. Changes from this page, Receive, Count, Sell and returns show here from now on.")); return; }
    const h=el("div","iv-hr iv-h"); ["When","Who","Item","Change","Before → after","Reason","Note"].forEach(x=>h.append(el("div",null,x))); list.append(h);
    L.slice(0,400).forEach(e=>{ const r2=el("div","iv-hr"); r2.append(el("div",null,new Date(e.t).toLocaleString([], {month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"})), el("div",null,e.who||""), el("div",null,nm(e)), el("b",null,chg(e)),
      el("div",null,e.before!=null||e.after!=null?(e.before!=null?ivNum(e.before):"?")+" → "+(e.after!=null?ivNum(e.after):e.op==="unlimited"?"Unlimited":"?"):""), el("div",null,ivReasonTxt(e.reason)+(e.src&&e.src!=="inventory"?" ("+e.src+")":"")), el("div","bt-sub",e.note||"")); list.append(r2); });
  };
  q.oninput=draw; draw();
  dl.onclick=()=>ivDownload("inventory-history-"+new Date().toISOString().slice(0,10)+".csv", [["When","Who","Item","SKU","Change","Qty","Before","After","Reason","Source","Note"]].concat(shown().map(e=>[new Date(e.t).toLocaleString(),e.who,nm(e),e.sku||"",e.op,e.qty==null?"":e.qty,e.before==null?"":e.before,e.after==null?"":e.after,ivReasonTxt(e.reason),e.src||"",e.note||""])));
}
function ivDownload(name, rows){
  const csv=rows.map(r=>r.map(x=>{ const s=String(x==null?"":x); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; }).join(",")).join("\n");
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"})); a.download=name; document.body.append(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000);
}
function ivCsv(){
  const rows=ivSorted(ivRows().filter(r=>ivSecOf(r)===IV.sec && ivFilterOk(r,IV.f) && ivMatch(r,IV.q)));
  ivDownload("inventory-"+new Date().toISOString().slice(0,10)+".csv", [["Item","Option","SKU","Squarespace SKU","Type","Store stock","Waiting to ship","On shelf","Unit cost","Value","Last change"]].concat(rows.map(r=>[r.name,r.opt,r.sku,r.sqSku||"",r.kind==="store"?"Store":r.kind==="pp"?"Kit":"Supply",r.tracked?r.qty:r.nt?"Not counted":"Unlimited",r.pend||0,r.tracked?r.shelf:"",r.cost==null?"":r.cost,r.cost!=null&&r.tracked?Math.round(r.cost*r.shelf*100)/100:"",ivLastTxt(r.last)])));
}

// ===== Pricing & margin (Leads and Admins; Patrick, Dec 19: "I want this to be my pricing sheet as well") =====
const PR={data:null, busy:false, err:"", at:0, f:store.get("prF")||"all", sort:store.get("prSort")||"margin", q:""};
async function prLoad(force){
  if(PR.busy || !ivCanCost()) return; if(!force && PR.data && Date.now()-PR.at<120000) return;
  PR.busy=true; if(BT.view==="inv") renderBoard();
  try{ PR.data=await apiJ("/api/x/inv/price", force?{action:"refresh"}:undefined); PR.err=""; PR.at=Date.now(); }catch(e){ PR.err=errMsg(e); }
  PR.busy=false; if(BT.view==="inv") renderBoard();
}
const prCosts=()=>(PR.data&&PR.data.costs)||(IV.data&&IV.data.costs)||{};
const prMoney=v=>v<0?"−"+money2(-v):money2(v);
const prPct=v=>v==null||!isFinite(v)?"":(Math.round(v*1000)/10).toFixed(1)+"%";
function prPartCost(p){ const C=prCosts(); const alts=p.any||[p.sku]; for(const a of alts){ const k=norm(a); if(C[k]!=null) return +C[k]; const sub=ppDefs().find(d=>d.sku===k); if(sub){ const x=prCostOf(k); if(x.c!=null) return x.c; } } return null; }
// own cost, else what its parts add up to (pre-built kits, pick and pack listings)
function prCostOf(sku){
  const C=prCosts(), k=norm(sku);
  if(C[k]!=null) return {c:+C[k], own:true, parts:null};
  let parts=null;
  const kit=typeof ppDefs==="function"?ppDefs().find(d=>d.sku===k):null;
  if(kit) parts=kit.parts.map(p=>({label:p.label||itemName(p.sku), q:p.q||1, p}));
  else { const rec=ivPick(k);
    if(rec && /^MS-TRK-/.test(k)){ parts=rec.filter(p=>p.sku && /^(MS-TRK|AND-FX123|MS-TRK-COVER-BLK)$/.test(norm(p.sku))).map(p=>({label:itemName(p.sku), q:p.q||1, p}));
      if(/^MS-TRK-STD/.test(k)) parts.push({label:"Standard Kit (pre-built)", q:1, p:{sku:"MS-PK-STD"}}); if(/^MS-TRK-ULT/.test(k)) parts.push({label:"Ultimate Kit (pre-built)", q:1, p:{sku:"MS-PK-ULT"}}); }
    else if(rec) parts=rec.filter(p=>p.sku).map(p=>({label:itemName(p.sku)+(itemOpt(p.sku)?" ("+itemOpt(p.sku)+")":""), q:p.q||1, p})); }
  if(!parts) return {c:null, own:false, parts:null};
  let sum=0, miss=[]; for(const x of parts){ x.c=prPartCost(x.p); if(x.c==null) miss.push(x.label); else sum+=x.c*x.q; }
  return {c:miss.length?null:Math.round(sum*100)/100, own:false, parts, miss};
}
function prRows(){
  const d=PR.data, inv=(IV.data&&IV.data.inventory)||[]; if(!d) return [];
  const fee=d.fee||{pct:2.9,fixed:.3}, seen=new Set(), rows=[];
  for(const x of inv){
    const a=CAT.v[x.variantId]; const sku=norm(a?a[0]:(x.sku||"")); if(!sku || seen.has(sku) || /^MS-TRK-PRE/.test(sku)) continue; seen.add(sku);
    const live=(d.prices||{})[sku]; const price=live&&live.p>0?live.p:((d.sheet||{})[sku]!=null?+(d.sheet||{})[sku]:null);
    const co=prCostOf(sku); if(!(price>0) && co.c==null) continue; // free items
    const feeAmt=price>0?Math.round((price*(+fee.pct||0)/100+(+fee.fixed||0))*100)/100:null;
    const profit=price>0&&co.c!=null?price-co.c-feeAmt:null;
    rows.push({sku, vid:x.variantId, name:a&&CAT.i[a[0]]?itemName(a[0]):(x.descriptor||sku), opt:a?itemOpt(a[0]):"", price, psrc:live&&live.p>0?"live":price!=null?"sheet":"", sale:live&&live.sale?live.base:null,
      cost:co.c, own:co.own, parts:co.parts, miss:co.miss||[], meta:(d.meta||{})[sku]||{}, fee:feeAmt, profit, margin:profit!=null?profit/price:null, cash:price>0&&co.c!=null?(price-co.c)/price:null});
  }
  return rows;
}
const PR_FILTERS=[["all","All"],["below","Below target"],["loss","Losing money"],["nocost","Missing a cost"],["parts","Made from parts"]];
function prFilterOk(r,f){ const t=((PR.data&&PR.data.target)||15)/100;
  if(f==="below") return r.margin!=null && r.margin<t; if(f==="loss") return r.profit!=null && r.profit<0; if(f==="nocost") return r.cost==null; if(f==="parts") return !!r.parts && !r.own; return true; }
function prSorted(rows){ const by={margin:(a,b)=>(a.margin==null?9:a.margin)-(b.margin==null?9:b.margin), mhigh:(a,b)=>(b.margin==null?-9:b.margin)-(a.margin==null?-9:a.margin), profit:(a,b)=>(b.profit||0)-(a.profit||0), name:(a,b)=>a.name.localeCompare(b.name)||a.opt.localeCompare(b.opt), sup:(a,b)=>(a.meta.sup||"~").localeCompare(b.meta.sup||"~")||a.name.localeCompare(b.name)}[PR.sort]||(()=>0); return rows.slice().sort(by); }
function renderPricing(c){
  if(!PR.data){ c.append(el(PR.err?"div":"p",PR.err?"err":"hint",PR.err||"Loading prices and costs…")); if(!PR.busy && !PR.err) prLoad(); return; }
  const d=PR.data, t=(d.target||15)/100;
  if(PR.err) c.append(el("div","err",PR.err));
  if(d.seeded) c.append(el("div","note-box","Copied "+d.seeded.n+" costs from your pricing sheet ("+d.seedAt+", landed cost column). Change them here from now on."));
  if(d.priceErr) c.append(el("p","hint","Live website prices couldn't be read ("+d.priceErr+"). Prices marked “sheet” come from your pricing sheet."));
  const all=prRows(), costed=all.filter(r=>r.margin!=null);
  const avg=costed.length?costed.reduce((a,r)=>a+r.margin,0)/costed.length:null;
  const tiles=el("div","iv-tiles");
  const tile=(n,txt,f,cls)=>{ const b=el("button","iv-tile"+(cls?" "+cls:"")+(PR.f===f?" on":"")); b.type="button"; b.append(el("b",null,String(n)), el("span",null,txt)); b.onclick=()=>{ PR.f=PR.f===f?"all":f; store.set("prF",PR.f); renderBoard(); }; tiles.append(b); };
  tile(costed.length,"products costed","all"); { const x=el("div","iv-tile static"); x.append(el("b",null,prPct(avg)), el("span",null,"average margin after card fee")); tiles.append(x); }
  const below=all.filter(r=>prFilterOk(r,"below")).length, loss=all.filter(r=>prFilterOk(r,"loss")).length, nc=all.filter(r=>prFilterOk(r,"nocost")).length;
  tile(below,"below "+Math.round(t*100)+"% target","below",below?"warn":""); tile(loss,"losing money","loss",loss?"bad":""); tile(nc,"missing a cost","nocost",nc?"warn":"");
  c.append(tiles);
  const bar=el("div","iv-bar"); const q=el("input","txt iv-q"); q.placeholder="Search: name, SKU, supplier"; q.value=PR.q; q.autocomplete="off";
  let tq; q.oninput=()=>{ clearTimeout(tq); tq=setTimeout(()=>{ PR.q=q.value; const p=q.selectionStart; renderBoard(); const n=document.querySelector(".pr-q"); if(n){ n.focus(); try{ n.setSelectionRange(p,p); }catch(e){} } },180); }; q.classList.add("pr-q");
  const so=el("select","bt-sel"); [["margin","Lowest margin first"],["mhigh","Highest margin first"],["profit","Most profit"],["name","Name"],["sup","Supplier"]].forEach(([k,x])=>{ const o=el("option",null,"Sort: "+x); o.value=k; o.selected=PR.sort===k; so.append(o); });
  so.onchange=()=>{ PR.sort=so.value; store.set("prSort",PR.sort); renderBoard(); }; bar.append(q, so); c.append(bar);
  const chips=el("div","qchips iv-chips"); PR_FILTERS.forEach(([k,x])=>{ const n=all.filter(r=>prFilterOk(r,k)).length; const b=el("button","qchip"+(PR.f===k?" on":""),x); b.type="button"; b.append(el("i",null,String(n))); b.onclick=()=>{ PR.f=k; store.set("prF",k); renderBoard(); }; chips.append(b); }); c.append(chips);
  const words=norm(PR.q).split(/\s+/).filter(Boolean);
  const rows=prSorted(all.filter(r=>prFilterOk(r,PR.f) && words.every(w=>norm(r.name+" "+r.opt+" "+r.sku+" "+(r.meta.sup||"")).includes(w))));
  const tb=el("div","pr-t"); const h=el("div","pr-r iv-h"); ["Item","Price","Cost","Card fee","Profit","Margin","Cash margin"].forEach(x=>h.append(el("div",null,x))); tb.append(h);
  for(const r of rows){
    const row=el("div","pr-r"+(r.profit!=null&&r.profit<0?" loss":r.margin!=null&&r.margin<t?" below":""));
    const it=el("div","iv-it"); it.append(el("b",null,r.name)); it.append(el("span","bt-sub",[r.opt,r.sku].filter(Boolean).join(" · ")));
    const tags=el("span","qtags"); if(r.meta.sup) tags.append(el("span","tag",r.meta.sup)); if(r.parts&&!r.own) tags.append(el("span","tag","From parts")); if(r.sale) tags.append(el("span","tag","On sale (reg "+money2(r.sale)+")")); if(r.psrc==="sheet") tags.append(el("span","tag warn","Sheet price")); if(tags.childNodes.length) it.append(tags);
    const nc2=(x,l,cls)=>{ const e=el("div","iv-n"+(cls?" "+cls:""),x); e.dataset.l=l; return e; };
    const cb=el("button","iv-cost",r.cost!=null?money2(r.cost):(r.miss.length?"Missing: "+r.miss.join(", "):"Add cost")); cb.type="button"; cb.onclick=()=>prEdit(r); const cc=el("div","iv-n"); cc.dataset.l="Cost"; cc.append(cb);
    row.append(it, nc2(r.price!=null?money2(r.price):"","Price"), cc, nc2(r.fee!=null?money2(r.fee):"","Card fee"), nc2(r.profit!=null?prMoney(r.profit):"","Profit",r.profit<0?"neg":""), nc2(prPct(r.margin),"Margin",r.margin!=null&&r.margin<t?"neg":""), nc2(prPct(r.cash),"Cash margin"));
    tb.append(row);
  }
  if(!rows.length) tb.append(el("p","hint","Nothing here."));
  c.append(tb, el("p","hint","Margin = (price − cost − card fee "+(d.fee?d.fee.pct+"% + "+money2(d.fee.fixed):"")+") ÷ price. Cash margin leaves out the card fee. Cost is landed: what you pay plus tariff, payment fee and freight in."+(d.priceAt?" Prices read "+new Date(d.priceAt).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+".":"")));
}
function prEditSku(sku,name,opt){ const r=(PR.data?prRows():[]).find(x=>x.sku===norm(sku)); if(r) return prEdit(r); const co=prCostOf(sku); prEdit({sku:norm(sku), name, opt, price:null, cost:co.c, own:co.own, parts:co.parts, miss:co.miss||[], meta:((PR.data&&PR.data.meta)||{})[norm(sku)]||{}}); }
function prEdit(r){
  const {box,close}=modal("Cost: "+r.name+(r.opt?" · "+r.opt:""), 520);
  const info=el("div","iv-info"); const stat=(x,v)=>{ const s=el("div"); s.append(el("span","bt-sub",x), el("b",null,v)); info.append(s); };
  stat("SKU", r.sku); if(r.price!=null) stat("Price", money2(r.price)); stat("Cost now", r.cost!=null?money2(r.cost):"none"); box.append(info);
  const m=r.meta||{}; if(m.src||m.who) box.append(el("p","hint","Last set by "+(m.who||m.src)+(m.t?" on "+new Date(m.t).toLocaleDateString():"")+(m.src&&m.src!==m.who?" ("+m.src+")":"")+(m.note?": “"+m.note+"”":"")));
  if(r.parts){ const pl=el("div","iv-hist"); pl.append(el("div","bt-sub",r.own?"Its parts add up to (not used while it has its own cost):":"Made from parts:")); r.parts.forEach(x=>pl.append(el("div","bt-sub",(x.q>1?x.q+"× ":"")+x.label+": "+(x.c!=null?money2(x.c*x.q):"no cost yet")))); box.append(pl); }
  const ci=el("input","txt"); ci.type="number"; ci.min="0"; ci.step="0.01"; ci.inputMode="decimal"; ci.value=r.own&&r.cost!=null?r.cost:(!r.parts&&r.cost!=null?r.cost:""); ci.placeholder=r.parts?"Leave empty to add up the parts":"Landed cost in $";
  const si=el("input","txt"); si.value=m.sup||""; si.placeholder="Supplier"; si.maxLength=60;
  const ni=el("input","txt"); ni.value=""; ni.placeholder="Note (invoice #, price list, why)"; ni.maxLength=200;
  const pv=el("div","iv-prev"); const fee=(PR.data&&PR.data.fee)||{pct:2.9,fixed:.3};
  const prev=()=>{ const n=ci.value===""?null:+ci.value; if(r.price==null||n==null||!(n>=0)){ pv.textContent=""; return; } const f=r.price*fee.pct/100+fee.fixed, pf=r.price-n-f; pv.textContent="Profit "+prMoney(pf)+" · margin "+prPct(pf/r.price)+" after card fee"; };
  ci.oninput=prev; prev();
  box.append(el("div","iv-form"), lblEl("Cost (landed, per unit)"), ci, lblEl("Supplier"), si, lblEl("Note"), ni, pv);
  const go=el("button","btn","Save"); go.type="button";
  go.onclick=async()=>{ const raw=ci.value.trim(); if(raw!=="" && !(+raw>=0)){ MC.toast("Type a cost in dollars, like 25.39","bad"); return; }
    if(raw==="" && !r.parts && r.cost!=null && !confirm("Clear the cost for "+r.name+"?")) return;
    go.disabled=true; go.textContent="Saving…";
    try{ const res=await apiJ("/api/x/inv/price",{sku:r.sku, cost:raw===""?null:+raw, sup:si.value, note:ni.value});
      for(const C of [PR.data&&PR.data.costs, IV.data&&IV.data.costs]) if(C){ if(res.cost==null) delete C[r.sku]; else C[r.sku]=res.cost; }
      if(PR.data){ PR.data.meta=PR.data.meta||{}; PR.data.meta[r.sku]=res.meta; }
      close(); MC.toast("Cost saved: "+r.name+(res.cost!=null?" "+money2(res.cost):" (from parts)"),"ok"); renderBoard(); }
    catch(e){ MC.toast(errMsg(e),"bad"); go.disabled=false; go.textContent="Save"; } };
  ci.onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); go.click(); } };
  box.append(rowOf(go, cancelBtn(close))); setTimeout(()=>{ ci.focus(); ci.select(); },30);
}
// Stocked parts / Custom order: cost per unit (tap to change) and value on the shelf, for Leads and Admins
function ivValCell(r){
  const x=el("div","iv-n"); x.dataset.l="Cost · value"; if(!ivCanCost() || r.kind==="sup") return x;
  const cst=r.cost;
  if(r.tracked && cst!=null && r.shelf>0) x.append(el("b",null,money2(cst*r.shelf)));
  const b=el("button","iv-cost",cst!=null?money2(cst)+" ea":"Add cost"); b.type="button"; b.onclick=()=>prEditSku(r.sku,r.name,r.opt); x.append(b);
  return x;
}
function prCsv(){
  const t=((PR.data&&PR.data.target)||15)/100; const rows=prSorted(prRows().filter(r=>prFilterOk(r,PR.f)));
  ivDownload("pricing-"+new Date().toISOString().slice(0,10)+".csv", [["SKU","Item","Option","Supplier","Price","Price from","Cost","Cost from","Card fee","Profit","Margin %","Cash margin %","Below target"]].concat(rows.map(r=>[r.sku,r.name,r.opt,r.meta.sup||"",r.price==null?"":r.price.toFixed(2),r.psrc,r.cost==null?"":r.cost.toFixed(2),r.own?(r.meta.src||"Station"):r.parts?"Parts":"",r.fee==null?"":r.fee.toFixed(2),r.profit==null?"":r.profit.toFixed(2),r.margin==null?"":(r.margin*100).toFixed(1),r.cash==null?"":(r.cash*100).toFixed(1),r.margin!=null&&r.margin<t?"yes":""])));
}
(function(){ const s=document.createElement("style"); s.textContent=
  ".pr-t{display:grid;margin-top:6px}.pr-r{display:grid;grid-template-columns:minmax(220px,2.4fr) 92px 110px 84px 92px 80px 92px;gap:10px;align-items:center;padding:8px 4px;border-top:1px solid var(--line);font-size:14px}"+
  ".pr-r.iv-h{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;border-top:0;position:sticky;top:0;background:var(--surface);z-index:1}.pr-r.iv-h>div:nth-child(n+2){text-align:right}"+
  ".pr-r.below{background:rgba(178,107,0,.06)}.pr-r.loss{background:rgba(200,40,40,.07)}.pr-r .neg{color:var(--bad);font-weight:600}"+
  ".iv-cost{background:none;border:0;padding:2px 0;font:inherit;font-size:12px;color:var(--brand);cursor:pointer;text-decoration:underline dotted;display:block;margin-left:auto;text-align:right}.pr-r .iv-cost{font-size:14px}"+
  "@media (max-width:900px){.pr-r{grid-template-columns:1fr 1fr 1fr;gap:4px 10px}.pr-r.iv-h{display:none}.pr-r>.iv-it{grid-column:1/-1}.pr-r>.iv-n{text-align:left}.pr-r>.iv-n::before{content:attr(data-l);display:block;font-size:11px;color:var(--muted)}.iv-cost{margin-left:0;text-align:left}}";
  document.head.append(s); })();

// ===== tab wiring: Inventory > All items =====
const IV_TABS=["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders","tabAnalytics","tabExport","tabService","tabPreorders","tabTeam"];
const _renderBoard20=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const tb=$("tabInv"); if(tb) tb.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="inv"));
  if(BT.view==="inv"){ IV_TABS.forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); }); document.body.classList.remove("tm-on");
    const ae=document.activeElement, keep=ae&&ae.classList&&ae.classList.contains("iv-cnt")?ae.dataset.k:null, sy=scrollY;
    v.textContent=""; renderInv(v);
    if(keep){ const n=v.querySelector('.iv-cnt[data-k="'+keep+'"]'); if(n){ n.focus(); scrollTo(0,sy); } }
    return; }
  _renderBoard20();
};
const _boardScan20=boardScan;
boardScan=function(code){
  if(BT.view!=="inv") return _boardScan20(code);
  const sku=resolve(code); const rows=ivRows();
  const r=rows.find(x=>(sku && norm(x.sku)===norm(sku)) || norm(x.sku)===norm(code) || norm(x.sqSku||"")===norm(code));
  if(!r){ IV.q=String(code).trim(); renderBoard(); beep(false); feedback("bad","No item with that code", code); return; }
  if(ivSecOf(r)!==IV.sec){ if(IV.count){ beep(false); feedback("bad",r.name+" is in "+(IV_SECS.find(x=>x[0]===ivSecOf(r))||[0,"another list"])[1]+", not this list", code); return; } IV.sec=ivSecOf(r); store.set("ivSec",IV.sec); IV.f="all"; store.set("ivF","all"); IV.lim=250; }
  if(IV.count && r.tracked){ const cur=IV.counted[r.key]; IV.counted[r.key]=String((cur==null||cur===""?0:+cur)+1); IV.q=""; IV.f="all"; IV.flash=r.key; renderBoard();
    const n=document.querySelector('.iv-cnt[data-k="'+r.key+'"]'); if(n) n.scrollIntoView({block:"center"}); beep(true); feedback("ok",r.name+(r.opt?" · "+r.opt:"")+": counted "+IV.counted[r.key], code); return; }
  IV.q=r.sku||r.name; IV.flash=r.key; store.set("ivQ",IV.q); renderBoard(); beep(true);
  feedback("ok",r.name+(r.opt?" · "+r.opt:"")+": "+(r.tracked?"store "+ivNum(r.qty)+(r.pend?", "+r.pend+" waiting":"")+", on shelf "+ivNum(r.shelf):"not counted (custom order)"), code);
};
(function(){
  const before=$("tabStock"); if(!before || $("tabInv")) return;
  const b=el("button",null,"All items"); b.id="tabInv"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="Every item in inventory: stock, on shelf, adjust, count, history";
  b.onclick=()=>{ BT.view="inv"; setMode("batch"); renderBoard(); ivLoad(); feedback("idle", IV.count?"Count mode: scan an item to add 1 to its count.":"Scan an item to find it."); setTimeout(()=>{ const q=$("ivQ"); if(q && !IV.count && innerWidth>700) q.focus(); },60); };
  before.before(b);
  IV_TABS.forEach(id=>{ const e=$(id); if(!e) return; const o2=e.onclick; e.onclick=(ev)=>{ if(BT.view==="inv") BT.view="list"; o2&&o2(ev); }; });
})();
const _setMode20=setMode;
setMode=function(m){ if(m!=="batch"){ const e=$("tabInv"); if(e) e.setAttribute("aria-pressed","false"); } return _setMode20(m); };
// the Stock tab links here too
if(typeof renderStock==="function"){ const _rs20=renderStock; renderStock=function(){ _rs20.apply(this,arguments); const v=$("stockView"); if(!v || v.querySelector(".iv-link")) return;
  const c=el("div","card iv-link"); const h=el("div","order-head"); const l=el("div"); l.append(el("div","order-no sm","All items"), el("div","who","Every item with store stock, on-shelf counts and history. Adjust or count from there."));
  h.append(l, xBtn("Open All items",()=>$("tabInv").click(),"")); c.append(h); v.prepend(c); }; }
window.addEventListener("beforeunload", e=>{ if(IV.count && Object.keys(IV.counted).length){ e.preventDefault(); e.returnValue=""; } });
(function(){ const s=document.createElement("style"); s.textContent=
  ".iv-tiles{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}.iv-tile{display:grid;gap:2px;text-align:left;padding:8px 12px;border:1px solid var(--line);border-radius:10px;background:var(--surface);min-width:110px;cursor:pointer;font:inherit;color:inherit}"+
  ".iv-tile b{font-size:20px}.iv-tile span{font-size:12px;color:var(--muted)}.iv-tile.on{border-color:var(--brand);box-shadow:inset 0 0 0 1px var(--brand)}.iv-tile.warn b{color:var(--warn,#b26b00)}.iv-tile.bad b{color:var(--bad)}.iv-tile.static{cursor:default}"+
  ".iv-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.iv-q{flex:1 1 280px;min-width:0}.iv-chips{margin:8px 0}"+
  ".iv-t{display:grid;margin-top:6px}.iv-r{display:grid;grid-template-columns:minmax(200px,2.2fr) minmax(110px,1.1fr) 92px 70px 74px 84px minmax(130px,1.2fr) minmax(170px,auto);gap:10px;align-items:center;padding:8px 4px;border-top:1px solid var(--line);font-size:14px}"+
  ".iv-r.iv-h{font-size:12px;color:var(--muted);text-transform:uppercase;letter-spacing:.04em;border-top:0;position:sticky;top:0;background:var(--surface);z-index:1}"+
  ".iv-it{display:grid;gap:2px;min-width:0}.iv-it b{font-weight:600}.iv-sku{font-size:12px;overflow-wrap:anywhere}.iv-n{text-align:right;font-variant-numeric:tabular-nums}.iv-r.iv-h>div:nth-child(n+3):nth-child(-n+6){text-align:right}"+
  ".iv-r.out .iv-n b{color:var(--bad)}.iv-r.low .iv-n b{color:var(--warn,#b26b00)}.iv-last{font-size:12px}"+
  ".iv-act{display:flex;gap:6px;justify-content:flex-end;align-items:center;flex-wrap:wrap}.iv-pm{min-width:38px;font-weight:700}.iv-cnt{width:86px}.iv-diff.up{color:var(--ok)}.iv-diff.down{color:var(--bad)}"+
  ".iv-save{position:sticky;bottom:calc(var(--dock-h,96px) + 8px);display:flex;gap:10px;align-items:center;justify-content:flex-end;flex-wrap:wrap;margin-top:12px;padding:10px 12px;background:var(--surface);border:1px solid var(--line);border-radius:12px;box-shadow:0 6px 18px rgba(0,0,0,.12);z-index:3}"+
  ".iv-info{display:flex;flex-wrap:wrap;gap:16px}.iv-info>div{display:grid}.iv-info b{font-size:18px}.iv-form{display:grid;gap:4px}.iv-prev{font-weight:600;min-height:1.3em}.iv-hist{display:grid;gap:4px;max-height:260px;overflow:auto}"+
  ".iv-hlist{display:grid;max-height:65vh;overflow:auto}.iv-hr{display:grid;grid-template-columns:110px 90px minmax(160px,1.6fr) 90px 110px 140px minmax(120px,1fr);gap:8px;padding:6px 2px;border-top:1px solid var(--line);font-size:13px}.iv-hr.iv-h{font-size:12px;color:var(--muted);border-top:0}"+
  "@media (max-width:900px){.iv-r{grid-template-columns:1fr auto auto;gap:4px 10px}.iv-r.iv-h{display:none}.iv-r>.iv-it{grid-column:1/-1}.iv-r>.iv-sku{grid-column:1/-1}"+
  ".iv-r>.iv-n:empty,.iv-r>.iv-last:empty{display:none}.iv-r>.iv-n::before{content:attr(data-l);display:block;font-size:11px;color:var(--muted);text-align:left}.iv-r>.iv-n{text-align:left}.iv-r>.iv-last,.iv-r>.iv-act{grid-column:1/-1}.iv-act{justify-content:flex-start}"+
  ".iv-hr{grid-template-columns:1fr 1fr}.iv-hr.iv-h{display:none}.iv-bar>*{flex:1 1 100%}.iv-save .btn{flex:0 0 auto}}";
  document.head.append(s); })();
// Available cell (on-hand counts): on hand minus waiting to ship; below 0 is backordered
function ivAvailCell(r){ const d=el("div","iv-n"); d.dataset.l="Available"; if(!r.tracked) return d;
  const a=r.avail; const b=el("b",null,ivNum(a)); if(a<0) b.style.color="var(--bad)"; d.append(b); if(a<0) d.append(el("span","bt-sub"," backordered")); else if(a===0 && r.pend) d.append(el("span","bt-sub"," none spare")); return d; }
// Update Squarespace (Lead/Admin): every listing gets Available (Trickler items, kits and kit parts stay Unlimited)
async function ivPush(){
  if(IV.push) return;
  const {box,close}=modal("Update Squarespace", 560);
  box.append(el("p",null,"Every item with Squarespace tracks stock ticked gets what's available: on hand minus orders waiting to ship, never below 0. Listings made from parts get what their ticked parts allow. Unticked items and order-in parts show Unlimited. Squarespace keeps taking orders off its own copy until the next update."));
  const out=el("div"); const go=el("button","btn buy","Update Squarespace now"); go.type="button";
  box.append(out, rowOf(go, cancelBtn(close)));
  go.onclick=async()=>{ IV.push=true; go.disabled=true; go.textContent="Updating…";
    try{ const r=await apiJ("/api/x/inv/push",{}); out.textContent="";
      out.append(el("div","note-box ok",r.pushed?"Updated "+r.pushed+" listing"+(r.pushed===1?"":"s")+" on Squarespace.":"Squarespace already matched, nothing to change."));
      if(r.errs) out.append(el("div","err",r.errs+" part(s) of the update were refused. Try again in a minute."));
      const l=el("div","iv-hist"); (r.changes||[]).slice(0,60).forEach(x=>l.append(el("div","bt-sub",(x.name||x.sku)+" ("+x.sku+"): "+(x.from==null?"Unlimited":x.from)+" → "+(x.to==null?"Unlimited":x.to)))); out.append(l);
      go.remove(); MC.toast("Squarespace updated","ok");
    }catch(e){ out.textContent=""; out.append(el("div","err",errMsg(e))); go.disabled=false; go.textContent="Try again"; }
    IV.push=false; };
}
