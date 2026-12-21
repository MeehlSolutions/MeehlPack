/* ---------- Phase 8: send email from the station (Resend), Backorders tab ---------- */
let MAILON=null;   // null = not checked yet
function mailCheck(){
  if(MAILON!==null || !PIN) return Promise.resolve(!!MAILON);
  return fetch(API+"/api/ping",{headers:{"x-pack-pin":PIN}}).then(r=>r.json()).then(b=>{ MAILON=!!(b&&b.mail); return MAILON; }).catch(()=>false);
}
const EMAIL_RX=/^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/;
function mailKey(){ return "m-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,10); }
// one send = one call; the key stops a double click from sending twice
function mailSend(o){ return apiJ("/api/mail", Object.assign({who:MC.cfg.who||"", key:o.key||mailKey()}, o)); }
function gmailUrl(to, su, body){ return "https://mail.google.com/mail/?view=cm&fs=1&to="+encodeURIComponent(to||"")+"&su="+encodeURIComponent(su||"")+"&body="+encodeURIComponent(body||""); }

// Editable email with Send now (when Resend is set up) and Open in Gmail
function composeMail(o){
  const m=modal(o.title||"Email customer", 640); const key=mailKey();
  const to=el("input","txt"); to.value=o.to||""; to.placeholder="customer@email.com"; to.style.font="500 15px var(--f-body)";
  const su=el("input","txt"); su.value=o.subject||""; su.style.font="500 15px var(--f-body)";
  const ta=el("textarea","bt-ta"); ta.value=o.text||""; ta.style.minHeight="240px"; ta.style.font="14px/1.45 var(--f-body)";
  const err=el("div","err"); err.hidden=true;
  const lbl=t=>{ const x=el("label","lbl",t); x.style.margin="4px 0 0"; return x; };
  const ok=()=>{ if(!EMAIL_RX.test(to.value.trim())){ err.textContent="Add the customer's email address."; err.hidden=false; return false; } if(!su.value.trim()||!ta.value.trim()){ err.textContent="Subject and message can't be empty."; err.hidden=false; return false; } err.hidden=true; return true; };
  const send=el("button","btn","Send now"); send.type="button"; send.style.display="none";
  send.onclick=async()=>{ if(!ok()) return; send.disabled=true; send.textContent="Sending…";
    try{ await mailSend(Object.assign({}, o.extra||{}, {to:to.value.trim(), subject:su.value.trim(), text:ta.value, order:o.order||"", kind:o.kind||"", key}));
      m.close(); MC.toast("Email sent to "+to.value.trim(),"ok"); beep(true); if(o.onSent) o.onSent();
    }catch(e){ send.disabled=false; send.textContent="Send now"; err.textContent=errMsg(e); err.hidden=false; beep(false); } };
  const gm=el("button","btn ghost","Open in Gmail"); gm.type="button";
  gm.onclick=()=>{ if(!ok()) return; window.open(gmailUrl(to.value.trim(), su.value.trim(), ta.value),"_blank"); m.close(); MC.toast("Gmail opened. Check it and press Send.","ok"); if(o.onGmail) o.onGmail(); };
  const hint=el("p","hint", o.note||"");
  m.box.append(lbl("To"), to, lbl("Subject"), su, lbl("Message"), ta, err, rowOf(send, gm, cancelBtn(m.close)), hint);
  mailCheck().then(on=>{ send.style.display=on?"":"none"; if(!on){ gm.className="btn"; hint.textContent=(o.note?o.note+" ":"")+"Direct sending isn't set up yet (Orders > More > Email settings…), so this opens Gmail."; }
    else hint.textContent=(o.note?o.note+" ":"")+"Send now emails it right away from the shop address. Nothing is sent until you press it."; });
  setTimeout(()=>to.value?ta.focus():to.focus(),50);
  return m;
}

// Email settings: from, reply-to, bcc + recent sends
async function openMailSettings(){
  const m=modal("Email settings", 600);
  let cur={}; try{ cur=(await apiJ("/api/setting?k=mail")).value||{}; }catch(e){}
  const on=await mailCheck();
  const st=el("div","note-box"+(on?" ok":"")); st.textContent=on?"Direct sending is on (Resend key found).":"Direct sending is off: add the RESEND_API_KEY secret in Cloudflare (Worker meehl-pack > Settings > Variables and Secrets), after verifying meehlsolutions.com in Resend. Until then, emails open in Gmail.";
  const inp=(v,ph)=>{ const i=el("input","txt"); i.value=v||""; i.placeholder=ph; i.style.font="500 15px var(--f-body)"; return i; };
  const fr=inp(cur.from,"Meehl Solutions <orders@meehlsolutions.com>"), rt=inp(cur.reply_to,"Where customer replies go, e.g. your Gmail"), bc=inp(cur.bcc,"Optional: get a copy of every email");
  const lbl=t=>{ const x=el("label","lbl",t); x.style.margin="6px 0 0"; return x; };
  const err=el("div","err"); err.hidden=true;
  const save=el("button","btn","Save"); save.type="button";
  save.onclick=()=>{ const v={from:fr.value.trim(), reply_to:rt.value.trim(), bcc:bc.value.trim()};
    const addr=s=>{ const a=/<([^>]+)>/.exec(s); return (a?a[1]:s).trim(); };
    if(v.from && !EMAIL_RX.test(addr(v.from))){ err.textContent="From must be an address on your verified domain, like Meehl Solutions <orders@meehlsolutions.com>."; err.hidden=false; return; }
    for(const k of ["reply_to","bcc"]) if(v[k] && !EMAIL_RX.test(v[k])){ err.textContent=(k==="bcc"?"BCC":"Reply-to")+" doesn't look like an email address."; err.hidden=false; return; }
    if(!v.from) delete v.from;
    apiJ("/api/setting?k=mail",{value:v}).then(()=>{ m.close(); MC.toast("Email settings saved","ok"); }).catch(e=>{ err.textContent=errMsg(e); err.hidden=false; }); };
  const log=el("div"); log.append(el("div","qhead","Recently sent"));
  m.box.append(st, lbl("From"), fr, el("p","hint","Must be on the domain you verified in Resend."), lbl("Reply-to"), rt, lbl("BCC (optional)"), bc, err, rowOf(save, cancelBtn(m.close)), log);
  apiJ("/api/mail").then(r=>{ const l=(r.log||[]).slice(0,25); if(!l.length){ log.append(el("p","hint","Nothing sent yet.")); return; }
    l.forEach(x=>{ const d=el("div","bt-sub"); d.style.padding="3px 0"; d.textContent=new Date(x.t).toLocaleString([], {month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"})+" · "+(x.order?"#"+x.order+" · ":"")+x.to+" · "+x.subject+(x.who?" · by "+x.who:""); log.append(d); }); }).catch(()=>{});
}

// ===== Backorders tab =====
const BO={f:"all", q:""};
function boFirst(name){ const f=String(name||"").trim().split(/\s+/)[0]||""; return f? f.charAt(0).toUpperCase()+f.slice(1).toLowerCase() : ""; }
function boText(first, number, items, eta){
  const one=items.length===1;
  const list = one ? "the "+items[0]+" on your order" : "these items on your order:\n"+items.map(x=>"  • "+x).join("\n")+"\n\nThey";
  const lines=["Hi"+(first?" "+first:"")+",", "",
    "Thank you for your order #"+number+" with Meehl Solutions. We wanted to let you know that "+list+(one?" is":" are")+" currently on backorder, and we're waiting for "+(one?"it":"them")+" to arrive from our supplier."];
  if(eta) lines.push("", "We expect "+(one?"it":"them")+" to arrive around "+fmtEta(eta)+".");
  lines.push("", "We'll ship your order as soon as possible once "+(one?"it arrives":"they arrive")+", and you'll get your tracking number by email when it ships.",
    "", "If you have any questions, just reply to this email.", "", "Thank you for your patience!", "Meehl Solutions");
  return lines.join("\n");
}
function boItems(x){
  let rows=[]; try{ rows=applyPrepacks(buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})))); }catch(e){}
  const bk=rows.filter(r=>!r.np && !r.pack && (r.any||[]).some(k=>stockKind(k)==="back")); return (bk.length||!boMarked(x)?bk:rows.filter(r=>!r.np)).map(r=>({key:r.any[0]||r.key, name:rowName(r)+(r.need>1?" (× "+r.need+")":"")}));
}
function boRows(){
  const out=[];
  for(const x of Q.list){ const nt=NOTICES[String(x.number)]||[]; const back=boMarked(x)||(STK.size?orderStock(x)==="back":false);
    if(!back && !nt.length) continue;
    const last=nt.length?nt[nt.length-1]:null; const eta=last&&last.eta||"";
    const days=Math.floor((Date.now()-new Date(x.order_date||x.created))/86400000);
    const etaPast=!!eta && new Date(eta+"T23:59:59")<new Date();
    out.push({x, items:boItems(x), nt, last, eta, etaPast, days, back}); }
  return out.sort((a,b)=>b.days-a.days);
}
function boEmail(r){
  const x=r.x; const items=r.items.length?r.items:(x.items||[]).map(i=>({key:i.sku, name:itemName(resolve(i.sku)||i.sku)||i.name}));
  const m=modal("Backorder email · #"+x.number, 640);
  const eta=el("input","txt"); eta.type="date"; eta.value=r.eta||""; eta.style.cssText="font:500 15px var(--f-body);max-width:220px";
  const sel=new Set(items.map(i=>i.key)); const box=el("div","bo-items");
  items.forEach(i=>{ const l=el("label"); const c=el("input"); c.type="checkbox"; c.checked=true; c.onchange=()=>{ c.checked?sel.add(i.key):sel.delete(i.key); }; l.append(c, el("span",null,i.name)); box.append(l); });
  const lbl=t=>{ const q=el("label","lbl",t); q.style.margin="4px 0 0"; return q; };
  const nx=el("button","btn","Next: check the email"); nx.type="button";
  nx.onclick=()=>{ const pick=items.filter(i=>sel.has(i.key)); if(!pick.length){ MC.toast("Tick at least one item","bad"); return; } m.close();
    const extra={eta:eta.value, items:pick.map(i=>i.key).join(", ")};
    composeMail({title:"Backorder email · #"+x.number, to:(x.ship_to&&x.ship_to.email)||"", subject:"Your Meehl Solutions order #"+x.number+": backorder update",
      text:boText(boFirst(x.ship_to&&x.ship_to.name), x.number, pick.map(i=>i.name), eta.value), order:String(x.number), kind:"backorder", extra,
      onSent:()=>loadNotices(),
      onGmail:()=>apiJ("/api/notice",Object.assign({order:String(x.number), who:MC.cfg.who||""}, extra)).then(loadNotices).catch(()=>{}) }); };
  m.box.append(lbl("Items on backorder"), box, lbl("Expected arrival (optional)"), eta, rowOf(nx, cancelBtn(m.close)));
}
function renderBackorders(v){
  const c=el("div","card");
  const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no","Backorders"), el("div","who","Open orders waiting on a backorder item, and whether the customer has been told. “Sent” = emailed from the station; “Gmail” = opened in Gmail (we can't see if it was sent)."));
  const rf=el("button","btn ghost sm","Refresh"); rf.type="button"; rf.onclick=()=>{ loadNotices(); loadQueue().then(()=>renderBoard()); };
  const ms=el("button","btn ghost sm","Email settings…"); ms.type="button"; ms.onclick=openMailSettings;
  const hr=el("div","row"); hr.append(ms, rf); head.append(hl, hr); c.append(head);
  if(!Q.list.length){ c.append(el("p","hint", Q.loading?"Loading orders…":Q.err?Q.err:"No open orders loaded yet.")); if(!Q.loading && !Q.err) loadQueue().then(()=>{ if(BT.view==="backorders") renderBoard(); }); v.append(c); return; }
  if(!STK.size) c.append(el("p","hint","Store stock is still loading, so only orders already emailed show. They'll fill in shortly."));
  const all=boRows();
  const F=[["all","All",()=>true],["not","Not emailed",r=>!r.nt.length],["past","ETA passed",r=>r.etaPast],["mailed","Emailed",r=>r.nt.length>0]];
  const chips=el("div","qchips"); F.forEach(([k,t,fn])=>{ const b=el("button","qchip"+(BO.f===k?" on":"")); b.type="button"; b.append(document.createTextNode(t)); b.append(el("i",null,String(all.filter(fn).length))); b.onclick=()=>{ BO.f=k; renderBoard(); }; chips.append(b); });
  c.append(chips);
  const q=el("input","txt"); q.id="boQ"; q.placeholder="Search name, order # or item"; q.value=BO.q; q.style.cssText="width:100%;margin-top:10px;font:500 15px var(--f-body)";
  q.oninput=()=>{ BO.q=q.value; const pos=q.selectionStart; renderBoard(); const n=$("boQ"); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(e){} } };
  c.append(q);
  const fn=(F.find(f=>f[0]===BO.f)||F[0])[2]; const words=norm(BO.q).split(/\s+/).filter(Boolean);
  const list=all.filter(fn).filter(r=>{ const hay=norm(r.x.number+" "+((r.x.ship_to&&r.x.ship_to.name)||"")+" "+r.items.map(i=>i.name+" "+i.key).join(" ")); return words.every(w=>hay.includes(w)); });
  if(!list.length){ c.append(el("p","hint", all.length?"Nothing matches.":"No open orders are waiting on backorder items. 🎉")); v.append(c); return; }
  const t=el("div","bt-table bo-t"); const h=el("div","bt-row bt-h"); ["Order","Customer","Backorder items","Waiting","Customer told","ETA",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
  for(const r of list){ const x=r.x; const row=el("div","bt-row"); row.style.cursor="default";
    const o=el("div"); o.append(el("b",null,"#"+x.number)); if(boMarked(x)){ const d=el("div"); d.append(el("span","tag bad","Marked")); o.append(d); } else if(!r.back) o.append(el("div","bt-sub","no backorder item now"));
    const cu=el("div"); cu.append(el("div",null,(x.ship_to&&x.ship_to.name)||""), el("div","bt-sub",(x.ship_to&&x.ship_to.email)||"no email"));
    const it=el("div"); (r.items.length?r.items:[{name:"–"}]).forEach(i=>it.append(el("div",null,i.name)));
    const tl=el("div");
    if(r.last){ const l=r.last; tl.append(el("span","tag "+(l.sent?"ok":"warn"), l.sent?"Sent":"Gmail"), document.createTextNode(" "+new Date(l.t).toLocaleDateString(undefined,{month:"numeric",day:"numeric"})));
      tl.append(el("div","bt-sub",(r.nt.length>1?r.nt.length+" emails":"1 email")+(l.who?" · by "+l.who:""))); }
    else tl.append(el("span","tag bad","Not emailed"));
    const et=el("div"); if(r.eta){ et.append(el("span",r.etaPast?"tag bad":null, fmtEta(r.eta,true))); if(r.etaPast) et.append(el("div","bt-sub","passed: send an update")); } else et.append(el("span","bt-sub","–"));
    const acts=el("div","bt-pk"); acts.style.flexWrap="wrap";
    const em=el("button","btn sm"+(r.nt.length&&!r.etaPast?" ghost":""), r.nt.length?"Email update":"Email customer"); em.type="button"; em.onclick=()=>boEmail(r);
    const op=el("button","btn ghost sm","Open order"); op.type="button"; op.onclick=()=>{ if(typeof openDrawer==="function"){ BT.view="list"; renderBoard(); openDrawer(x); } else spOpen(x.number); };
    acts.append(em, op);
    if(boMarked(x)){ const um=el("button","btn ghost sm","Unmark"); um.type="button"; um.title="Remove the backorder mark (e.g. the part arrived)"; um.onclick=()=>boSetMark([x], false); acts.append(um); }
    row.append(o, cu, it, el("span","bt-age"+(r.days>14?" late":""), r.days+" days"), tl, et, acts); t.append(row); }
  c.append(t); v.append(c);
}

// ===== wiring =====
loadNotices=function(){ if(!PIN) return Promise.resolve(); return apiJ("/api/notice").then(r=>{ NOTICES=r.notices||{}; renderQueue(); if(order) renderOrder(); if(mode==="batch" && BT.view==="backorders") renderBoard(); }).catch(()=>{}); };
const _renderBoard8=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const tbo=$("tabBackorders"); if(tbo) tbo.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="backorders"));
  if(BT.view==="backorders"){
    ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); });
    v.textContent=""; return renderBackorders(v);
  }
  _renderBoard8();
  if(BT.view==="list"){ const qs=v.querySelector(".g-more")||v.querySelector(".bt-quick"); if(qs && !qs.querySelector(".mail-set")){
    const b=el("button","btn ghost sm mail-set","Email settings…"); b.type="button"; b.onclick=openMailSettings; qs.append(b);
    const bo=el("button","btn ghost sm","Backorders"); bo.type="button"; bo.onclick=()=>{ BT.view="backorders"; renderBoard(); }; qs.append(bo); } }
};
const _boardScan8=boardScan;
boardScan=function(code){
  if(BT.view==="backorders"){ BO.q=String(code).trim(); renderBoard(); feedback("idle","Filtered by "+BO.q, code); return; }
  return _boardScan8(code);
};
(function(){
  const after=$("tabShipped")||$("tabSell")||$("tabBatch"); if(!after || $("tabBackorders")) return;
  const b=el("button",null,"Backorders"); b.id="tabBackorders"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="Orders waiting on backorder items, and when each customer was emailed";
  b.onclick=()=>{ BT.view="backorders"; loadNotices(); setMode("batch"); setTimeout(()=>{ const q=$("boQ"); if(q) q.focus(); },50); };
  after.after(b);
  const tb=$("tabBatch"); const old=tb.onclick; tb.onclick=()=>{ if(BT.view==="backorders") BT.view="list"; old(); };
  ["tabShipped","tabBarcodes"].forEach(id=>{ const e=$(id); if(!e) return; const o=e.onclick; e.onclick=()=>{ o(); const t=$("tabBackorders"); if(t) t.setAttribute("aria-pressed","false"); }; });
})();
const _setMode8=setMode;
setMode=function(m){ if(m!=="batch"){ const e=$("tabBackorders"); if(e) e.setAttribute("aria-pressed","false"); } return _setMode8(m); };
(function(){ const s=document.createElement("style"); s.textContent=
  ".bo-t .bt-row{grid-template-columns:80px minmax(140px,1fr) minmax(200px,1.5fr) 80px minmax(130px,.9fr) 100px minmax(200px,1fr)}"+
  "@media (max-width:900px){.bo-t .bt-row{grid-template-columns:1fr 1fr}}";
  document.head.append(s); })();
setTimeout(mailCheck, 1500);

// ===== Mark backordered (station flag, KV "bomarks") =====
let BOM={};
function loadBoMarks(){ if(!PIN) return Promise.resolve(); return apiJ("/api/bomark").then(r=>{ BOM=r.marks||{}; if(mode==="batch") renderBoard(); renderQueue(); }).catch(()=>{}); }
// Patrick, Dec 20: when an order ships as several packages (a Trickler order is split), only the package with the
// backordered part is held; a package that has everything ships. So a mark on one package of such an order is kept
// under that package (its shipment id), and an older mark on the whole order holds only the packages that are short.
const boSibs=x=>{ const n=String(x&&x.number); return !!(x&&x.shipment_id) && (Q.list||[]).filter(o=>String(o.number)===n).length>1; };
const boKey=x=>boSibs(x)?String(x.shipment_id):String(x&&x.number);
let BO_RAW=false; // true while asking what stock alone says
function boGet(x){
  if(!x || BO_RAW) return null; const own=x.shipment_id&&BOM[String(x.shipment_id)]; if(own) return own;
  const m=BOM[String(x.number)]; if(!m) return null;
  if(boSibs(x) && typeof STK!=="undefined" && STK.size){ BO_RAW=true; let st=null; try{ st=orderStock(x); }catch(e){} finally{ BO_RAW=false; } if(st!=="back") return null; } // holds only a package that is short itself
  return m;
}
function boMarked(x){ return !!boGet(x); }
const boOrd=()=>order?((Q.list||[]).find(o=>o.shipment_id && o.shipment_id===order.sid)||{number:order.number, shipment_id:order.sid}):null;
async function boSetMark(xs, on){
  // xs: orders (objects) or keys. Marking keeps the mark on the package; unmarking clears the package and the order.
  const keys=[]; const nums=[]; for(const x of xs){ if(x && typeof x==="object"){ nums.push(x.number); if(on) keys.push(boKey(x)); else { keys.push(String(x.number)); if(x.shipment_id) keys.push(String(x.shipment_id)); } } else { nums.push(x); keys.push(String(x)); } }
  try{ const r=await apiJ("/api/bomark",{orders:[...new Set(keys)], on, who:MC.cfg.who||""}); BOM=r.marks||{};
    MC.toast(on?(nums.length===1?"#"+nums[0]:nums.length+" orders")+" marked backordered. Email "+(nums.length===1?"the customer":"them")+" from the Backorders tab.":"Backorder mark removed","ok");
  }catch(e){ MC.toast(errMsg(e),"bad"); }
  if(mode==="batch") renderBoard(); renderQueue(); if(order) renderOrder();
}
// a marked order counts as a backorder everywhere: status filter, chips, batch (excluded), Backorders tab
const _orderStock8=orderStock;
orderStock=function(x){ return boMarked(x) ? "back" : _orderStock8(x); };
const _batchInfo8=batchInfo;
batchInfo=function(x){ if(boMarked(x) && !boOk(x) && (!x.status || x.status==="pending")) return {why:"Marked backordered", bo:true}; return _batchInfo8(x); };
const _gCell8=gCell;
gCell=function(k, x){ const td=_gCell8(k, x);
  if(k==="tags" && boMarked(x)){ const m=boGet(x); const t=td.querySelector(".qtags")||td; t.prepend(el("span","tag bad","Backordered"+(m.t?" "+new Date(m.t).toLocaleDateString(undefined,{month:"numeric",day:"numeric"}):""))); }
  return td; };
function boMarkBtn(sel, mk, draw){
  if(!sel.length) return;
  const allOn=sel.every(boMarked);
  mk(allOn?"Unmark backordered ("+sel.length+")":"Mark backordered ("+sel.filter(x=>!boMarked(x)).length+")", ()=>boSetMark(sel.filter(x=>allOn||!boMarked(x)), !allOn), "ghost");
}
const _backorderBtn8=backorderBtn;
backorderBtn=function(){ const w=_backorderBtn8(); if(!order || order.example) return w;
  const bx=boOrd(), bm=boGet(bx), on=!!bm; const b=el("button","btn sm "+(on?"ghost":"ghost"), on?"✓ Backordered · Unmark":"Mark backordered"); b.type="button"; b.style.marginLeft="8px";
  if(on){ const m=bm; b.title="Marked "+new Date(m.t).toLocaleString()+(m.who?" by "+m.who:""); }
  b.onclick=()=>boSetMark([bx], !on); w.insertBefore(b, w.children[1]||null); return w; };
setTimeout(loadBoMarks, 800);
