/* ---------- Phase 28 (Dec 20): signature, insurance, split ----------
   Patrick: "We need to add features to shipping like signature, order splitting to split ship and insurance".
   Pack screen: each order picks its own signature (Auto = the signature rules) and whether it's insured. Insurance is off
   unless the package is marked "Insure for…" (Patrick, Dec 21); the mark is saved on the server. Also:
   "Split order" moves some items into a new ShipStation shipment so they ship in their own box, now or later. */
var PROT28={};
// the order just read from the server wins, even when it says "no mark"; the orders list can be older
const insMarkOf = sid => SH && SH.sid===sid && SH.info && SH.info.ins_mark!=null ? +SH.info.ins_mark||0 : +((Q.list.find(x=>x.shipment_id===sid)||{}).ins_mark) || 0;
// an insurance pick counts from this page only until the saved mark is readable everywhere (2 min), or while it couldn't be
// saved; after that the server's mark decides, so a change made on another computer isn't undone here
const insOwn = p => !!p && p.ins!=null && (p.unsaved || Date.now()-p.t<120000);
const prot28 = sid => { const p=PROT28[sid]||{}, m=insMarkOf(sid); return Object.assign({sig:p.sig||"auto"}, insOwn(p)?{ins:p.ins, insAmt:p.insAmt}:{ins:m?"amount":"none", insAmt:m||""}); };
const prot28Set = p => !!p && (p.sig!=="auto" || p.ins==="amount");
const _apiJ28=apiJ;
apiJ=function(path, body){
  if(body && (path==="/api/ship/rates" || path==="/api/ship/batchrate") && !body.protect){ const p=PROT28[body.shipment_id];
    // orders sharing the box: a mark on any of them counts
    const r=path==="/api/ship/batchrate" && BT.rows && BT.rows.find(y=>y.x.shipment_id===body.shipment_id); const also=r ? r.also.map(y=>y.shipment_id) : (path==="/api/ship/rates" && order && order.also) || [];
    if(p || also.length) body=Object.assign({}, body, {protect:Object.assign({also}, p?{sig:p.sig}:{}, insOwn(p)?{ins:p.ins, insAmt:+p.insAmt||0}:{})}); }
  return _apiJ28(path, body);
};
function orderValue28(){ if(SH&&SH.info&&SH.info.box_value!==undefined) return SH.info.box_value||0; const it=(SH&&SH.info&&SH.info.items)||[]; return Math.round(it.reduce((a,i)=>a+(i.price>0?i.price*(i.qty||1):0),0)*100)/100; }
function protBlock28(){
  const p=prot28(SH.sid); const wrap=el("div","prot28"); wrap.style.marginTop="12px";
  wrap.append(el("label","lbl","Signature and insurance"));
  const row=el("div","row"); row.style.flexWrap="wrap"; row.style.alignItems="center";
  const sg=el("select","bt-sel"); sg.setAttribute("aria-label","Signature");
  [["auto","Signature: Auto (rules)"],["none","No signature"],["delivery","Delivery confirmation"],["signature","Signature required"],["adult","Adult signature"]].forEach(([a,b])=>sg.append(new Option(b,a))); sg.value=p.sig;
  const ins=el("select","bt-sel"); ins.setAttribute("aria-label","Insurance");
  [["none","No insurance"],["amount","Insure for…"]].forEach(([a,b])=>ins.append(new Option(b,a))); ins.value=p.ins;
  const amt=el("input","qin"); amt.type="number"; amt.min="1"; amt.step="1"; amt.style.width="110px"; amt.setAttribute("aria-label","Insured value in dollars"); amt.placeholder="$";
  amt.value=p.insAmt!==""?p.insAmt:(orderValue28()||""); amt.hidden=p.ins!=="amount";
  const save=()=>{ const was=prot28(SH.sid), P=PROT28[SH.sid]=Object.assign(PROT28[SH.sid]||{}, {sig:sg.value});
    const na=ins.value==="amount"?(+amt.value||""):""; if(ins.value!==was.ins || na!==was.insAmt) Object.assign(P,{ins:ins.value, insAmt:na, t:Date.now(), unsaved:false}); 
    const sid=SH.sid, a=ins.value==="amount"?+amt.value||0:0;
    if(a!==insMarkOf(sid)){ if(SH.info) SH.info.ins_mark=a; const q=Q.list.find(x=>x.shipment_id===sid); if(q) q.ins_mark=a;
      apiJ("/api/ship/insmark",{shipment_id:sid, amount:a}).catch(e=>{ P.unsaved=true; MC.toast("The insurance mark wasn't saved: "+errMsg(e)+". It still counts on this screen.","bad"); }); }
    shipTouch(); };
  sg.onchange=save; ins.onchange=()=>{ if(ins.value==="amount" && !(+amt.value>0)) amt.value=orderValue28()||""; save(); }; amt.onchange=save;
  row.append(sg, ins, amt);
  if(typeof openProtect==="function"){ const r=el("button","btn ghost sm","Rules…"); r.type="button"; r.title="The signature rules that Auto follows"; r.onclick=openProtect; row.append(r); }
  wrap.append(row);
  const pr=SH.protect; const bits=[];
  if(pr && SH.rates){
    if(pr.signature) bits.push((pr.signature==="adult"?"Adult signature":"Signature")+(pr.sig_mode==="rule"?" (rule)":pr.sig_mode==="order"?" (set on the order)":""));
    else if(pr.delivery) bits.push("Delivery confirmation");
    if(pr.insured) bits.push("Insured for "+money2(pr.insured));
    wrap.append(el("p","hint", bits.length ? "On this label: "+bits.join(" · ")+". The prices below include it." : "On this label: no signature, no insurance."));
  } else if(prot28Set(p)) wrap.append(el("p","hint","Your choice is used when you get rates."));
  if(p.ins==="amount" && !(+p.insAmt>0)) wrap.append(el("div","err","Type the amount to insure. Without one this package ships uninsured."));
  return wrap;
}
const _renderShip28=renderShip;
renderShip=function(){
  _renderShip28.apply(this, arguments);
  const c=document.querySelector("#shipView .card.ship"); if(!c || !SH || SH.label || SH.status!=="pending") return;
  const old=c.querySelector(".note-box.ok"); if(old && /included in the prices/.test(old.textContent)) old.remove();   // the block below says it
  const rb=[...c.querySelectorAll("button")].find(b=>/^Get rates/.test(b.textContent.trim()));
  if(rb) c.insertBefore(protBlock28(), rb);
  // split: any pending order with two or more units
  const it=(SH.info&&SH.info.items)||[]; const units=it.reduce((a,i)=>a+(i.qty||1),0);
  if(units>=2){ const sp=el("button","btn ghost sm","Split order…"); sp.type="button"; sp.title="Move some items into their own shipment (ship them later, or in another box)"; sp.style.marginTop="10px"; sp.onclick=()=>openSplit28(SH.sid);
    const head=c.querySelector(".order-head"); if(head && head.nextSibling) c.insertBefore(sp, head.nextSibling); else c.append(sp); }
};
async function openSplit28(sid){
  const {box,close}=modal("Split order", 620);
  const body=el("div"); body.append(el("p","hint","Loading the order…")); box.append(body);
  let d; try{ d=await apiJ("/api/ship/split?id="+encodeURIComponent(sid)); }catch(e){ body.textContent=""; body.append(el("div","err",errMsg(e)), rowOf(cancelBtn(close))); return; }
  body.textContent="";
  if(d.status!=="pending"){ body.append(el("div","err","This order already has a label, so it can't be split."), rowOf(cancelBtn(close))); return; }
  body.append(el("p","hint","Pick what goes in the new box. It becomes its own shipment of order #"+(d.number||"")+" with its own label; the rest stays here. Squarespace gets a tracking number for each box. Each box gets its own signature and insurance choice when you ship it."));
  const mv={}; const list=el("div"); list.style.cssText="display:grid;gap:6px;margin-top:8px";
  const sum=el("p","hint"); const go=el("button","btn","Split order"); go.type="button";
  const total=d.items.reduce((a,i)=>a+i.qty,0);
  const upd=()=>{ const m=Object.values(mv).reduce((a,q)=>a+q,0); sum.textContent="Stays on this order: "+(total-m)+" · New box: "+m; go.disabled=!(m>0 && m<total); };
  d.items.forEach(i=>{
    const r=el("div","bt-low"); r.style.gridTemplateColumns="1fr auto";
    const l=el("div"); const nm=el("div",null,i.name+(i.options.length?" ("+i.options.join(", ")+")":"")); nm.style.fontWeight="600"; l.append(nm, el("div","bt-sub",[i.sku, "on order: "+i.qty, i.bundle?"part of "+i.bundle:""].filter(Boolean).join(" · ")));
    let ctl;
    if(i.qty===1){ ctl=el("label","bt-chk"); const cb=el("input"); cb.type="checkbox"; cb.setAttribute("aria-label","Move "+i.name); cb.onchange=()=>{ mv[i.item_id]=cb.checked?1:0; upd(); }; ctl.append(cb, el("span",null,"Move")); }
    else { ctl=el("div","row"); ctl.style.alignItems="center"; const q=el("input","qin"); q.type="number"; q.min="0"; q.max=String(i.qty); q.value="0"; q.setAttribute("aria-label","How many "+i.name+" to move");
      q.oninput=()=>{ mv[i.item_id]=Math.max(0,Math.min(i.qty,Math.floor(+q.value||0))); upd(); }; ctl.append(el("span","bt-sub","Move"), q); }
    r.append(l, ctl); list.append(r);
  });
  const err=el("div"); body.append(list, sum, err);
  go.onclick=async()=>{ go.disabled=true; go.textContent="Splitting…"; err.textContent="";
    try{
      const items=Object.entries(mv).filter(([,q])=>q>0).map(([item_id,qty])=>({item_id,qty}));
      const r=await apiJ("/api/ship/split",{shipment_id:sid, items, order:d.number});
      close(); MC.toast("Order #"+(r.number||d.number)+" is split"+(r.boxes&&r.boxes.length>1?" into "+r.boxes.length+" shipments":"")+". Pack each box on its own.","ok");
      delete PROT28[sid];
      if(order && order.sid===sid){ $("orderInput").value=r.number||d.number; pendingSid=sid; loadOrder(); }
      setTimeout(()=>{ if(typeof loadQueue==="function") loadQueue(); }, 1500);
    }catch(e){ go.disabled=false; go.textContent="Split order"; err.append(el("div","err",errMsg(e))); }
  };
  upd(); body.append(rowOf(go, cancelBtn(close)));
}
/* ---------- Phase 28 end ---------- */
