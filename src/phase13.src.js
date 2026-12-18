/* ---------- Phase 13: staff PINs + roles, label guardrails, customer tags, returns (RMA), warranty, claims, profit per order, international quotes ---------- */
const ME={name:"", role:"admin", owner:true, staff:0, bigBuy:100, loaded:false};
// header sections each person sees (Packers: Ship + Inventory unless set per person)
const SEC_NAMES=[["ship","Ship"],["inv","Inventory"],["cust","Customers"],["rep","Reports"]];
const secsDefault = role => role==="packer" ? ["ship","inv"] : ["ship","inv","cust","rep"];
const ROLES=[["packer","Packer","Packs and buys labels. Labels over the approval limit need a Lead's PIN."],["lead","Lead","Also voids labels, reships, returns, warranty, claims and pickups."],["admin","Admin","Everything, including settings and staff."]];
const roleTxt = r => (ROLES.find(x=>x[0]===r)||[r,r])[1];
const roleN = r => ({packer:1, lead:2, admin:3})[r]||0;
const isAtLeast = r => roleN(ME.role)>=roleN(r);
const custKeyOf = st => { st=st||{}; const e=String(st.email||"").trim().toLowerCase(); if(e) return e; const n=String(st.name||"").trim().toLowerCase().replace(/\s+/g," "); return n ? n+"|"+String(st.zip||st.postal_code||"").slice(0,5) : ""; };
const fmtD = t => new Date(t).toLocaleDateString(undefined,{month:"numeric",day:"numeric"});
const fmtDT = t => new Date(t).toLocaleString(undefined,{month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"});
function xBtn(t, fn, cls){ const b=el("button","btn sm "+(cls||"ghost"),t); b.type="button"; b.onclick=fn; return b; }
function xIn(v, ph, w){ const i=el("input","txt"); i.value=v==null?"":String(v); if(ph) i.placeholder=ph; i.style.font="500 15px var(--f-body)"; if(w){ i.style.width=w; i.style.flex="0 0 "+w; } return i; }
function xSel(opts, v){ const s=el("select","bt-sel"); opts.forEach(o=>{ const [val,t]=Array.isArray(o)?o:[o,o]; s.append(new Option(t,val)); }); if(v!=null) s.value=v; return s; }
function xErr(box){ const e=el("div","err"); e.hidden=true; box.append(e); return m=>{ e.textContent=m||""; e.hidden=!m; }; }

// ===== who is signed in =====
async function meLoad(){
  try{ const r=await apiJ("/api/x/me"); if(ME.dev==null) ME.dev=MC.cfg.who||""; Object.assign(ME, r, {loaded:true}); MC.cfg.who = !ME.owner && ME.name ? ME.name : ME.dev; }catch(e){}
  meChip();
}
function meChip(){
  const hdr=document.querySelector(".hdr-r"); if(!hdr) return;
  let b=$("meChip"); if(!b){ b=el("button","gear"); b.id="meChip"; b.type="button"; b.title="Who's signed in. Tap to switch user."; b.onclick=meMenu; const g=$("gear"); g?hdr.insertBefore(b,g):hdr.append(b); }
  b.textContent=ME.loaded ? "👤 "+(ME.owner?(MC.cfg.who||"Owner"):ME.name)+(ME.staff?" · "+roleTxt(ME.role):"") : "👤";
}
function meMenu(){
  const m=modal("Signed in: "+(ME.owner?(MC.cfg.who||"Owner")+" (main PIN)":ME.name)+" · "+roleTxt(ME.role), 480);
  m.box.append(el("p","hint", ME.staff ? "Each person has their own PIN. What they can do depends on their role, and every label, void and setting change is logged by name." : "Everyone uses the main station PIN right now. Add people in Staff & roles to give each person their own PIN."));
  const row=(t,d,fn)=>{ const b=el("button","btn ghost"); b.type="button"; b.style.cssText="width:100%;justify-content:flex-start;text-align:left;display:grid;gap:2px"; b.append(el("b",null,t), el("span","bt-sub",d)); b.onclick=()=>{ m.close(); fn(); }; m.box.append(b); };
  row("Switch user","Sign out here and type another PIN.", switchUser);
  if(!ME.owner) row("Change my PIN","Pick a new 4 to 8 digit PIN.", changeMyPin);
  row("Sign out","Sign this device out. Anyone using it needs a PIN to get back in.", ()=>{ store.del("packPin"); PIN=""; location.href="/logout"; });
  if(isAtLeast("admin")) row("Staff & roles…","Add people, set PINs and roles.", openStaff);
  if(isAtLeast("lead")) row("Activity log…","Who bought, voided, changed or sent what.", openAudit);
  if(isAtLeast("admin")) row("Label guardrails…","Blocked services, over-paid check, approval limit.", openGuardCfg);
  m.box.append(rowOf(cancelBtn(m.close)));
}
// auto sign-out: staff PINs only, after ME.idle minutes with no clicks, keys or scans (Owner's main PIN stays signed in)
let idleAt=Date.now();
["pointerdown","keydown","touchstart","wheel"].forEach(ev=>document.addEventListener(ev,()=>{ idleAt=Date.now(); },{capture:true, passive:true}));
setInterval(()=>{ if(!PIN || ME.owner || !ME.loaded || !(ME.idle>0)) return; if(Date.now()-idleAt < ME.idle*60000) return;
  const was=ME.name; store.del("packPin"); PIN=""; Object.assign(ME,{name:"", role:"admin", owner:true, loaded:false}); meChip(); idleAt=Date.now();
  document.querySelectorAll(".mc-modal-open").forEach(n=>n.remove());
  askPin(was+" was signed out after "+(ME.idle||15)+" minutes with no activity. Type your PIN.").then(()=>meLoad());
}, 20000);
async function switchUser(){
  store.del("packPin"); PIN=""; Object.assign(ME,{name:"", role:"admin", owner:true, loaded:false}); meChip();
  const pm=$("pinMsg"); await askPin("Type your PIN."); if(pm) pm.textContent="Enter the pack-station PIN.";
  await meLoad(); MC.toast("Signed in as "+(ME.owner?"Owner":ME.name),"ok");
}

// ===== staff & roles (Admin) =====
async function openStaff(){
  const m=modal("Staff & roles", 1120); const body=el("div"); m.box.append(body); const err=xErr(m.box);
  let people=[];
  const load=async()=>{ try{ people=(await apiJ("/api/x/staff")).people||[]; err(""); }catch(e){ err(errMsg(e)); } draw(); };
  const save=async(o)=>{ try{ people=(await apiJ("/api/x/staff", o)).people||[]; err(""); draw(); MC.toast("Saved","ok"); meLoad(); return true; }catch(e){ err(errMsg(e)); return false; } };
  const draw=()=>{ body.textContent="";
    body.append(el("p","hint","Untick a section to hide it from that person's header. Packers see Ship and Inventory by default. The main station PIN still works and counts as Admin (Owner). Give each person their own 4 to 8 digit PIN. Roles: "+ROLES.map(r=>r[1]+" ("+r[2]+")").join(" ")));
    const t=el("div","bt-table x-st"); const h=el("div","bt-row bt-h"); ["Name","Role","Sections they see","Status","Change PIN",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
    if(!people.length) t.append(el("div","bt-row",el("span","bt-sub","No one added yet.")));
    for(const p of people){ const r=el("div","bt-row"); r.style.cursor="default";
      const rs=xSel(ROLES.map(x=>[x[0],x[1]]), p.role); rs.onchange=()=>save({action:"update", id:p.id, role:rs.value});
      const st=xBtn(p.off?"Turned off: turn on":"Active: turn off", ()=>save({action:"update", id:p.id, off:!p.off}));
      const pin=xIn("","New PIN","110px"); pin.inputMode="numeric"; const pb=xBtn("Set",async()=>{ if(await save({action:"update", id:p.id, pin:pin.value.trim()})) pin.value=""; });
      let ask=false; const rm=xBtn("Remove",()=>{ if(!ask){ ask=true; rm.textContent="Tap again to remove"; rm.className="btn sm buy"; return; } save({action:"remove", id:p.id}); });
      const sc=el("div","x-secs"); const cur=p.secs||secsDefault(p.role);
      SEC_NAMES.forEach(([k,t2])=>{ const lb=el("label"); const cb=el("input"); cb.type="checkbox"; cb.checked=cur.includes(k);
        cb.onchange=()=>{ const v=[...sc.querySelectorAll("input")].map((c,i)=>c.checked?SEC_NAMES[i][0]:null).filter(Boolean); if(!v.length){ cb.checked=true; return MC.toast("Leave at least one section","bad"); }
          const same=v.join()===secsDefault(p.role).join(); save({action:"update", id:p.id, secs:same?null:v}); };
        lb.append(cb, document.createTextNode(t2)); sc.append(lb); });
      sc.title=p.secs?"Custom for this person":"Default for a "+roleTxt(p.role);
      r.append(el("b",null,p.name), rs, sc, st, rowOf(pin,pb), rm); t.append(r); }
    body.append(t);
    body.append(el("div","qhead","Add a person"));
    const nm=xIn("","Name"), rl=xSel(ROLES.map(x=>[x[0],x[1]]),"packer"), pn=xIn("","PIN (4-8 digits)","150px"); pn.inputMode="numeric";
    const add=xBtn("Add",async()=>{ if(await save({action:"add", name:nm.value.trim(), role:rl.value, pin:pn.value.trim()})){ nm.value=""; pn.value=""; } },"");
    body.append(rowOf(nm, rl, pn, add));
    body.append(el("div","qhead","Auto sign-out"));
    const idl=xIn(ME.idle==null?15:ME.idle,"","80px"); idl.type="number"; idl.min="0";
    body.append(rowOf(el("span",null,"Sign people out after"), idl, el("span",null,"minutes with no activity (0 = never). The main PIN stays signed in."), xBtn("Save",async()=>{ try{ await apiJ("/api/x/guardcfg",{idle:+idl.value||0}); MC.toast("Saved","ok"); meLoad(); }catch(e){ err(errMsg(e)); } })));
  };
  m.box.append(rowOf(cancelBtn(m.close))); body.append(el("p","hint","Loading…")); load();
}
async function openAudit(){
  const m=modal("Activity log", 900); const body=el("div"); m.box.append(body); const err=xErr(m.box);
  const F={days:"7", who:"", q:""}; let E=[];
  const load=async()=>{ body.textContent=""; body.append(el("p","hint","Loading…")); try{ E=(await apiJ("/api/x/audit?days="+F.days)).entries||[]; err(""); }catch(e){ err(errMsg(e)); E=[]; } draw(); };
  const draw=()=>{ body.textContent="";
    const ds=xSel([["1","Today"],["7","7 days"],["31","31 days"]],F.days); ds.onchange=()=>{ F.days=ds.value; load(); };
    const ws=xSel([["","Everyone"],...[...new Set(E.map(e=>e.who))].map(w=>[w,w])],F.who); ws.onchange=()=>{ F.who=ws.value; draw(); };
    const q=xIn(F.q,"Filter: order #, action"); q.oninput=()=>{ F.q=q.value; const pos=q.selectionStart; draw(); const n=body.querySelector("input"); if(n){ n.focus(); try{ n.setSelectionRange(pos,pos); }catch(e){} } };
    body.append(rowOf(q, ds, ws));
    const words=norm(F.q).split(/\s+/).filter(Boolean);
    const L=E.filter(e=>(!F.who||e.who===F.who) && words.every(w=>norm([e.what,e.ref,e.act,e.guard,e.approved].join(" ")).includes(w)));
    const t=el("div","bt-table x-au"); const h=el("div","bt-row bt-h"); ["When","Who","What","Order / ref","Amount","Notes"].forEach(s=>h.append(el("span",null,s))); t.append(h);
    for(const e of L.slice(0,600)){ const r=el("div","bt-row"+(e.ok===false?" off":"")); r.style.cursor="default";
      r.append(el("span","bt-sub",fmtDT(e.t)), el("span",null,e.who+(e.role?" · "+roleTxt(e.role):"")), el("span",null,e.what+(e.act?" ("+e.act+")":"")), el("span","mono",e.ref||""), el("span",null,e.amt!=null?money2(e.amt):""),
        el("span","bt-sub",[e.ok===false?"Failed: "+(e.err||""):"", e.guard?"Over-paid check: "+e.guard:"", e.approved?"Approved by "+e.approved:""].filter(Boolean).join(" · "))); t.append(r); }
    if(!L.length) t.append(el("div","bt-row",el("span","bt-sub","Nothing logged in this range yet. Logging starts with this update.")));
    body.append(t);
  };
  m.box.append(rowOf(cancelBtn(m.close))); load();
}

// ===== A1 label guardrails =====
async function openGuardCfg(){
  const m=modal("Label guardrails", 600); const err=xErr(m.box);
  let g; try{ g=await apiJ("/api/x/guardcfg"); }catch(e){ err(errMsg(e)); m.box.append(rowOf(cancelBtn(m.close))); return; }
  const over=xIn(g.over,"","90px"), pct=xIn(g.pct,"","70px"), big=xIn(g.bigBuy,"","90px"), blk=xIn((g.block||[]).join(", "),"e.g. ground saver, priority mail express");
  [over,pct,big].forEach(i=>{ i.type="number"; i.min="0"; });
  m.box.append(el("p","hint","Checked on every label, on the order screen and in batches. Media Mail is never offered."),
    lblEl("Ask before buying when the label costs more than the customer paid by"), rowOf(el("span",null,"$"), over, el("span","bt-sub","and the label is over"), pct, el("span","bt-sub","% of the order's products (so free-shipping Tricklers don't nag)")),
    lblEl("Packers need a Lead or Admin PIN for labels over"), rowOf(el("span",null,"$"), big, el("span","bt-sub","(0 = no limit; only applies once people have their own PINs)")),
    lblEl("Blocked services (never buy; any part of the service name, comma separated)"), blk);
  const sv=xBtn("Save",async()=>{ try{ await apiJ("/api/x/guardcfg",{over:+over.value||0, pct:+pct.value||0, bigBuy:+big.value||0, block:blk.value.split(",").map(s=>s.trim()).filter(Boolean)}); MC.toast("Guardrails saved","ok"); m.close(); meLoad(); }catch(e){ err(errMsg(e)); } },"");
  m.box.append(rowOf(sv, cancelBtn(m.close)));
}
let gQ=Promise.resolve(), gSkipUntil=0, gApp={pin:"", until:0};
const gSerial = fn => { const p=gQ.then(fn); gQ=p.catch(()=>{}); return p; };
const gOrderTxt = sid => { const x=(Q.list||[]).find(o=>o.shipment_id===sid); return x ? "#"+x.number+" · "+((x.ship_to||{}).name||"") : ""; };
function gConfirm(msg, sid){ return gSerial(()=>new Promise(res=>{
  if(Date.now()<gSkipUntil) return res(true);
  const m=modal("Check this label first", 520); let done=false; const fin=v=>{ if(done) return; done=true; m.close(); res(v); };
  m.box.onclose=()=>fin(false);
  const o=gOrderTxt(sid); if(o) m.box.append(el("b",null,o));
  m.box.append(el("div","note-box",msg), el("p","hint","Usually this means a bigger box or a faster service than needed. Check the box size and service, or buy it if it's right."));
  const ck=el("label","bt-chk"); const cb=el("input"); cb.type="checkbox"; ck.append(cb, el("span",null,"Don't ask again for 10 minutes (whole batch)"));
  const y=xBtn("Buy anyway",()=>{ if(cb.checked) gSkipUntil=Date.now()+600000; fin(true); },"buy"), n=xBtn("Don't buy",()=>fin(false));
  m.box.append(ck, rowOf(y,n)); setTimeout(()=>n.focus(),30);
})); }
function gApprove(msg, bad){ return gSerial(()=>new Promise(res=>{
  if(gApp.pin && Date.now()<gApp.until && !bad) return res(gApp.pin);
  const m=modal("Needs a Lead or Admin", 460); let done=false; const fin=v=>{ if(done) return; done=true; m.close(); res(v); };
  m.box.onclose=()=>fin("");
  m.box.append(el("div","note-box",msg)); if(bad) m.box.append(el("div","err","That PIN isn't a Lead or Admin PIN."));
  const f=el("form"); const pin=el("input","txt"); pin.type="password"; pin.inputMode="numeric"; pin.autocomplete="off"; pin.placeholder="Lead or Admin PIN"; pin.setAttribute("aria-label","Lead or Admin PIN");
  f.append(pin); f.onsubmit=e=>{ e.preventDefault(); const v=pin.value.trim(); if(!v) return; gApp={pin:v, until:Date.now()+300000}; fin(v); };
  m.box.append(f, el("p","hint","Approval is remembered for 5 minutes on this screen."), rowOf(xBtn("Approve",()=>f.requestSubmit(),""), xBtn("Cancel",()=>fin(""))));
  setTimeout(()=>pin.focus(),30);
})); }
const _apiJ13=apiJ;
apiJ=async function(path, body){
  try{ return await _apiJ13(path, body); }
  catch(e){
    const code=e && e.body && e.body.error;
    if(path==="/api/ship/buy" && body && code==="guard_confirm"){
      if(await gConfirm(e.body.message, body.shipment_id)) return apiJ(path, Object.assign({}, body, {guard_ok:true}));
      e.userMsg="Not bought. "+e.body.message; throw e; }
    if(path==="/api/ship/buy" && body && code==="guard_approve"){
      if(body.approve_pin) gApp={pin:"",until:0};
      const pin=await gApprove(e.body.message, !!e.body.bad_pin);
      if(pin) return apiJ(path, Object.assign({}, body, {approve_pin:pin}));
      e.userMsg="Not bought: "+e.body.message; throw e; }
    if(code==="role") e.userMsg=e.body.message;
    throw e;
  } };
// end-of-day label check card
const GE={data:null, t:0, busy:false};
async function geLoad(force){ if(GE.busy || (!force && GE.data && Date.now()-GE.t<60000)) return; GE.busy=true; try{ GE.data=await apiJ("/api/x/guard/eod"); GE.t=Date.now(); }catch(e){ GE.data={err:errMsg(e), issues:[], flagged:[]}; } GE.busy=false; if(BT.view==="eod") renderBoard(); }
function geCard(){
  const c=el("div","card"); c.append(el("div","order-no sm","Label check"));
  if(!GE.data){ c.append(el("p","hint","Checking every packed or voided order has a live label…")); geLoad(); return c; }
  const D=GE.data; if(D.err) c.append(el("div","err",D.err));
  if(!D.issues.length) c.append(el("div","note-box ok","Every packed or voided order from today has a live label."));
  else { c.append(el("div","note-box",D.issues.length+" order"+(D.issues.length===1?" needs":"s need")+" a label before the truck comes:"));
    D.issues.forEach(i=>{ const r=el("div","bt-lab"); r.style.gridTemplateColumns="80px 1fr auto"; r.append(el("b",null,"#"+i.order), el("span",null,i.text+(i.name?" · "+i.name:"")), xBtn("Open",()=>{ setMode("pick"); $("orderInput").value=String(i.order); loadOrder(); })); c.append(r); }); }
  if((D.flagged||[]).length){ c.append(el("div","qhead","Labels bought past a guardrail today"));
    D.flagged.forEach(f=>c.append(el("div","bt-sub",new Date(f.t).toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+" · "+(f.ref||"")+" · "+(f.amt!=null?money2(f.amt):"")+" · "+f.who+(f.approved?" · approved by "+f.approved:"")+(f.guard?" · "+f.guard:"")))); }
  c.append(rowOf(xBtn("Check again",()=>{ GE.data=null; geLoad(true); renderBoard(); })));
  return c;
}
if(typeof renderEod==="function"){ const _renderEod13=renderEod; renderEod=async function(v){ const r=await _renderEod13(v); try{ if(BT.eod) v.append(geCard()); }catch(e){} return r; }; }

// ===== C5 customer tags + notes =====
const CN={notes:{}, loaded:false, busy:false};
const CN_TAGS=["VIP","Dealer","Problem","Wholesale","Check address","Tax exempt"];
async function cnLoad(force){ if(CN.busy || (CN.loaded && !force)) return; CN.busy=true; try{ CN.notes=(await apiJ("/api/x/custnote")).notes||{}; CN.loaded=true; }catch(e){} CN.busy=false; }
const cnOf = st => CN.notes[custKeyOf(st)] || null;
const cnTagCls = t => /problem|check/i.test(t)?"bad":/vip|dealer|wholesale/i.test(t)?"ok":"";
function custTagEls(x){ const n=cnOf(x.ship_to); if(!n) return []; const out=(n.tags||[]).map(t=>el("span","tag "+cnTagCls(t),t)); if(n.note) out.push(el("span","tag warn","👤 Note")); return out; }
function cnEdit(st, onSaved){
  const key=custKeyOf(st); if(!key) return MC.toast("This order has no customer name or email","bad");
  const cur=CN.notes[key]||{tags:[], note:""}; const tags=new Set(cur.tags||[]);
  const m=modal("Customer: "+(st.name||key), 560); const err=xErr(m.box);
  m.box.append(el("p","hint","Tags and notes show on every order from this customer (matched by "+(String(st.email||"").trim()?"email":"name and ZIP")+")."));
  const tw=el("div","qchips"); const all=[...new Set([...CN_TAGS, ...tags])];
  const drawTags=()=>{ tw.textContent=""; all.forEach(t=>{ const b=el("button","qchip"+(tags.has(t)?" on":""),t); b.type="button"; b.onclick=()=>{ tags.has(t)?tags.delete(t):tags.add(t); drawTags(); }; tw.append(b); }); };
  drawTags(); const nt=xIn("","Other tag"); const ab=xBtn("Add tag",()=>{ const t=nt.value.trim(); if(t){ all.push(t); tags.add(t); nt.value=""; drawTags(); } });
  const ta=el("textarea","bt-ta"); ta.value=cur.note||""; ta.style.minHeight="110px"; ta.style.font="14px/1.45 var(--f-body)"; ta.placeholder="e.g. Always ships UPS. Dealer pricing. Called about a damaged hopper 12/3.";
  m.box.append(lblEl("Tags"), tw, rowOf(nt,ab), lblEl("Note"), ta);
  if(cur.t) m.box.append(el("p","hint","Last changed "+fmtDT(cur.t)+(cur.who?" by "+cur.who:"")));
  const sv=xBtn("Save",async()=>{ try{ CN.notes=(await apiJ("/api/x/custnote",{key, name:st.name||"", tags:[...tags], note:ta.value})).notes||{}; m.close(); MC.toast("Saved","ok"); onSaved&&onSaved(); renderBoard(); if(typeof renderShip==="function" && SH) renderShip(); }catch(e){ err(errMsg(e)); } },"");
  m.box.append(rowOf(sv, cancelBtn(m.close)));
}
function cnBox(st){
  const n=cnOf(st); const w=el("div","cn-box");
  if(n){ (n.tags||[]).forEach(t=>w.append(el("span","tag "+cnTagCls(t),t))); if(n.note) w.append(el("div","cn-note",n.note)); }
  w.append(xBtn(n?"Edit customer note":"Customer tags & note…",()=>cnEdit(st)));
  if(n && (n.tags||[]).some(t=>/problem/i.test(t))) w.classList.add("bad");
  return w;
}
const _renderShip13=renderShip;
renderShip=function(){ _renderShip13(); try{
  if(!SH || !SH.info || !order || order.example) return;
  const card=document.querySelector("#shipView .card.ship"); if(!card) return;
  card.querySelectorAll(".cn-box").forEach(n=>n.remove());
  const bx=cnBox(SH.info.ship_to); const hd=card.querySelector(".order-head"); if(hd) hd.after(bx); else card.prepend(bx);
}catch(e){} };
function clPersonExtra(card, p, list){ const st=Object.assign({}, p); card.append(cnBox(st)); }
function clOrderExtra(w, x, p){
  if(!x.shipment_id) return;
  const o={shipment_id:x.shipment_id, order:x.number, name:(x.ship_to||{}).name||"", email:(x.ship_to||{}).email||"", items:(x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})), labels:x.labels||[]};
  w.append(xBtn("Return…",()=>rmaNew(o)), xBtn("Warranty…",()=>wtyNew(o)));
  const lab=(x.labels||[]).find(l=>!l.voided && !l.ret); if(lab) w.append(xBtn("Claim…",()=>clmNew(Object.assign({}, o, {label_id:lab.label_id, tracking:lab.tracking, carrier:lab.carrier||"", cost:lab.cost, service:lab.service||"", shipped:lab.t?new Date(lab.t).toISOString().slice(0,10):""}))));
}
function spExtraActs(x, mk){
  if(!x.shipment_id || x.is_return) return;
  const o={shipment_id:x.shipment_id, order:x.order, name:x.name||"", email:x.email||""};
  mk("Return…",()=>rmaNew(o)); mk("Warranty…",()=>wtyNew(o));
  if(!x.voided) mk("Claim…",()=>clmNew(Object.assign({}, o, {label_id:x.label_id, tracking:x.tracking, carrier:x.carrier||x.service||"", cost:x.cost, service:x.service||"", shipped:String(x.ship_date||x.created||"").slice(0,10)})));
}

// ===== service tab: Returns | Warranty | Claims | Customers =====
const SV={sub:store.get("svSub")||"rma", rma:null, wty:null, clm:null, f:"open", busy:false, err:""};
async function svLoad(force){
  if(SV.busy) return; SV.busy=true; SV.err="";
  try{ const [a,b,c]=await Promise.all([apiJ("/api/x/rma"), apiJ("/api/x/warranty"), apiJ("/api/x/claim"), cnLoad(force)]); SV.rma=a.list||[]; SV.wty=b.list||[]; SV.clm=c.list||[]; }catch(e){ SV.err=errMsg(e); }
  SV.busy=false; if(BT.view==="service") renderBoard();
}
const RMA_ST={open:["Open","warn"], label:["Label sent","warn"], received:["Received","ok"], closed:["Closed",""]};
const CLM_ST={open:["To file","warn"], filed:["Filed","warn"], paid:["Paid","ok"], denied:["Denied","bad"]};
function renderService(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const hl=el("div"); hl.append(el("div","order-no","Service"), el("div","who","Returns, warranty replacements, carrier claims and customer notes."));
  head.append(hl, xBtn(SV.busy?"Loading…":"Refresh",()=>svLoad(true))); c.append(head);
  const subs=el("div","g-subs"); [["rma","Returns (RMA)"],["wty","Warranty"],["clm","Claims"],["cust","Customers"]].forEach(([k,t])=>{
    const n=k==="rma"?(SV.rma||[]).filter(x=>x.status!=="closed").length:k==="clm"?(SV.clm||[]).filter(x=>x.status==="open"||x.status==="filed").length:0;
    const b=el("button","btn sm "+(SV.sub===k?"":"ghost"),t+(n?" ("+n+")":"")); b.type="button"; b.onclick=()=>{ SV.sub=k; store.set("svSub",k); renderBoard(); }; subs.append(b); }); c.append(subs);
  if(SV.err) c.append(el("div","err",SV.err));
  if(!SV.rma){ c.append(el("p","hint","Loading…")); svLoad(); return; }
  if(SV.sub==="rma") return svRma(c); if(SV.sub==="wty") return svWty(c); if(SV.sub==="clm") return svClm(c); return svCust(c);
}
function svFind(c, label, go){
  const q=xIn("","Order # or customer name"); q.style.maxWidth="320px"; const out=el("div");
  const run=async()=>{ const s=q.value.trim(); if(s.length<3) return MC.toast("Type at least 3 characters","bad"); out.textContent=""; out.append(el("p","hint","Searching…"));
    try{ const r=await apiJ("/api/ship/customer?q="+encodeURIComponent(s)); out.textContent=""; const R=(r.results||[]).filter(x=>x.shipment_id);
      if(!R.length) out.append(el("p","hint","No ShipStation orders found."));
      R.slice(0,12).forEach(x=>{ const row=el("div","bt-lab"); row.style.gridTemplateColumns="80px 90px minmax(160px,1fr) minmax(200px,1.5fr) auto";
        row.append(el("b",null,"#"+x.number), el("span","bt-sub",x.order_date||""), el("span",null,(x.ship_to||{}).name||""), el("span","bt-sub",(x.items||[]).map(i=>(i.qty>1?i.qty+"× ":"")+(i.name||i.sku)).join(", ")),
          xBtn(label,()=>go({shipment_id:x.shipment_id, order:x.number, name:(x.ship_to||{}).name||"", email:(x.ship_to||{}).email||"", items:(x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})), labels:x.labels||[]}),"")); out.append(row); });
    }catch(e){ out.textContent=""; out.append(el("div","err",errMsg(e))); } };
  q.onkeydown=e=>{ if(e.key==="Enter"){ e.preventDefault(); e.stopPropagation(); run(); } };
  c.append(rowOf(q, xBtn("Find order",run,"")), out);
}
async function svItems(o){ if(o.items && o.items.length) return o.items; const s=(await apiJ("/api/ship/get?id="+encodeURIComponent(o.shipment_id))).shipment; o.items=(s.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name})); o.email=o.email||((s.ship_to||{}).email)||""; o.ship_to=s.ship_to; return o.items; }
const skuName = (sku, fb) => { const r=resolve(sku); return r && CAT.i[r] ? itemName(r) : (fb||sku); };
function stTag(map, s){ const x=map[s]||[s,""]; return el("span","tag "+x[1], x[0]); }

// ----- C2 returns -----
function svRma(c){
  c.append(el("p","hint","Start a return from a customer's order: pick the items, send a prepaid return label (emailed with the PDF attached), then receive it back and choose restock, repair or scrap."));
  const chips=el("div","qchips"); [["open","Not closed"],["label","Label sent"],["received","Received"],["closed","Closed"],["all","All"]].forEach(([k,t])=>{ const b=el("button","qchip"+(SV.f===k?" on":""),t); b.type="button"; b.onclick=()=>{ SV.f=k; renderBoard(); }; chips.append(b); });
  c.append(el("div","qhead","New return"));
  svFind(c, "Start return", rmaNew);
  c.append(el("div","qhead","Returns"), chips);
  const L=SV.rma.filter(x=>SV.f==="all"||x.status===SV.f||(SV.f==="open"&&x.status!=="closed"));
  if(!L.length){ c.append(el("p","hint","Nothing here.")); return; }
  const t=el("div","bt-table x-rma"); const h=el("div","bt-row bt-h"); ["RMA","Order","Customer","Items","Reason","Status",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
  L.forEach(x=>{ const r=el("div","bt-row"); r.onclick=()=>rmaOpen(x.id);
    r.append(el("b",null,x.id), el("span",null,"#"+x.order), el("span",null,x.name), el("span","bt-sub",x.items.map(i=>i.qty+"× "+skuName(i.sku,i.name)).join(", ")), el("span","bt-sub",x.reason), stTag(RMA_ST,x.status), el("span","bt-sub",fmtD(x.u||x.t))); t.append(r); });
  c.append(t);
}
async function rmaNew(o){
  const m=modal("New return · #"+o.order, 620); const err=xErr(m.box); const body=el("div"); m.box.append(body); body.append(el("p","hint","Loading the order…"));
  let items; try{ items=await svItems(o); }catch(e){ err(errMsg(e)); m.box.append(rowOf(cancelBtn(m.close))); return; }
  body.textContent=""; body.append(el("div","bt-sub",(o.name||"")+(o.email?" · "+o.email:"")), lblEl("Items coming back"));
  const qs=items.map(it=>{ const row=el("div","bt-pkg"); const q=el("input","bt-oz"); q.type="number"; q.min="0"; q.max=String(it.qty||1); q.value=String(it.qty||1); q.style.width="64px"; row.append(q, el("span",null,skuName(it.sku,it.name)), el("span","bt-sub mono"," "+it.sku)); body.append(row); return [it,q]; });
  const why=xSel(["Defective","Damaged in shipping","Wrong item sent","No longer needed","Warranty repair","Other"]); const note=xIn("","Note (optional)");
  body.append(lblEl("Reason"), why, note);
  const go=xBtn("Create return",async()=>{ const its=qs.map(([it,q])=>({sku:it.sku, name:it.name, qty:Math.max(0,parseInt(q.value,10)||0)})).filter(i=>i.qty>0); if(!its.length) return err("Pick at least one item.");
    go.disabled=true; try{ const r=await apiJ("/api/x/rma",{action:"create", order:o.order, sid:o.shipment_id, name:o.name, email:o.email, items:its, reason:why.value, note:note.value.trim()}); m.close(); await svLoad(); rmaOpen(r.rma.id, true); }catch(e){ go.disabled=false; err(errMsg(e)); } },"");
  m.box.append(rowOf(go, cancelBtn(m.close)));
}
async function rmaAct(id, o){ const r=await apiJ("/api/x/rma", Object.assign({id}, o)); const i=SV.rma.findIndex(x=>x.id===id); if(i>=0) SV.rma[i]=r.rma; if(BT.view==="service") renderBoard(); return r.rma; }
function rmaOpen(id, fresh){
  const x=(SV.rma||[]).find(r=>r.id===id); if(!x) return;
  const m=modal(x.id+" · #"+x.order+" · "+x.name, 720); const err=xErr(m.box); const body=el("div"); m.box.append(body);
  const draw=()=>{ const x=SV.rma.find(r=>r.id===id); body.textContent="";
    const top=el("div","qtags"); top.append(stTag(RMA_ST,x.status), el("span","tag",x.reason)); body.append(top);
    body.append(el("div","bt-sub",(x.email||"no email")+" · created "+fmtDT(x.t)));
    body.append(lblEl("Items"), el("div",null,x.items.map(i=>i.qty+"× "+skuName(i.sku,i.name)+" ("+i.sku+")").join(", ")));
    if(x.note) body.append(el("div","bt-note",x.note));
    if(x.ret) body.append(el("div","bt-sub","Return label: "+(x.ret.tracking||"")+" · "+money2(x.ret.cost)+(x.emailed?" · emailed "+fmtD(x.emailed):" · not emailed yet")));
    if(x.received) body.append(el("div","bt-sub","Received "+fmtDT(x.received.t)+": "+x.received.outcomes.map(o=>o.qty+"× "+o.sku+" "+o.act+(o.stock?" (back in stock)":"")).join(", ")));
    if(x.refund) body.append(el("div","bt-sub","Closed: "+x.refund));
    const acts=el("div","row"); acts.style.flexWrap="wrap";
    if(x.status!=="closed"){
      if(!x.ret) acts.append(xBtn("Buy return label…",async()=>{ try{ const s=(await apiJ("/api/ship/get?id="+encodeURIComponent(x.sid))).shipment;
          openReturn({sid:x.sid, number:x.order, ship_to:s.ship_to, email:x.email||((s.ship_to||{}).email)||"", onLabel:async b=>{ try{ await rmaAct(x.id,{action:"label", label_id:b.label_id, tracking:b.tracking, cost:b.cost, carrier:b.carrier}); draw(); }catch(e){ err(errMsg(e)); } },
            onEmailed:async how=>{ try{ await rmaAct(x.id,{action:"emailed", how}); draw(); }catch(e){} } }); }catch(e){ err(errMsg(e)); } },""));
      else if(!x.emailed) acts.append(xBtn("Email the label",()=>rmaEmail(x, draw),""));
      if(x.status!=="received") acts.append(xBtn("Receive it…",()=>rmaReceive(x, draw), x.ret?"":"ghost"));
      acts.append(xBtn("Close…",()=>{ const rf=prompt("Close this return. What was done? (e.g. Refunded $49.99 in Squarespace, Replaced, No refund)", ""); if(rf===null) return; rmaAct(x.id,{action:"close", refund:rf}).then(draw).catch(e=>err(errMsg(e))); }));
    } else acts.append(xBtn("Reopen",()=>rmaAct(x.id,{action:"reopen"}).then(draw).catch(e=>err(errMsg(e)))));
    const nt=xIn("","Add a note"); acts.append(nt, xBtn("Add",()=>{ if(!nt.value.trim()) return; rmaAct(x.id,{action:"note", note:nt.value.trim()}).then(draw).catch(e=>err(errMsg(e))); }));
    body.append(acts);
    body.append(el("div","qhead","History")); (x.log||[]).slice().reverse().forEach(l=>body.append(el("div","bt-sub",fmtDT(l.t)+" · "+l.who+" · "+l.what)));
  };
  draw(); m.box.append(rowOf(cancelBtn(m.close)));
  if(fresh) MC.toast(x.id+" created","ok");
}
function rmaEmail(x, after){
  const first=String(x.name||"").split(/\s+/)[0]||""; const nm=first?" "+first.charAt(0).toUpperCase()+first.slice(1).toLowerCase():"";
  composeMail({title:"Email the return label · "+x.id, to:x.email||"", subject:"Return label for your Meehl Solutions order #"+x.order+" ("+x.id+")", order:String(x.order), kind:"return", extra:{attach_label:x.ret.label_id},
    text:["Hi"+nm+",","","Here's your prepaid return label for order #"+x.order+" (return "+x.id+"). Print the attached label, tape it to the box, and drop it off with the carrier.","","Tracking number: "+(x.ret.tracking||""),"","Thank you,","Meehl Solutions"].join("\n"),
    note:"Send now attaches the label PDF.", onSent:()=>rmaAct(x.id,{action:"emailed", how:"sent"}).then(after).catch(()=>{}), onGmail:()=>rmaAct(x.id,{action:"emailed", how:"gmail"}).then(after).catch(()=>{}) });
}
function rmaReceive(x, after){
  const m=modal("Receive "+x.id, 640); const err=xErr(m.box);
  m.box.append(el("p","hint","Check what came back. Restock puts it back in store stock (tracked items), repair and scrap don't."));
  const rows=x.items.map(i=>{ const r=el("div","bt-pkg"); const q=el("input","bt-oz"); q.type="number"; q.min="0"; q.value=String(i.qty); q.style.width="64px"; const a=xSel([["restock","Restock"],["repair","Repair"],["scrap","Scrap"]],"restock");
    r.append(q, el("span",null,skuName(i.sku,i.name)), a); m.box.append(r); return [i,q,a]; });
  const ck=el("label","bt-chk"); const cb=el("input"); cb.type="checkbox"; cb.checked=true; ck.append(cb, el("span",null,"Add restocked items back to store stock"));
  const nt=xIn("","Condition notes (optional)"); m.box.append(ck, nt);
  const go=xBtn("Mark received",async()=>{ go.disabled=true;
    const outs=rows.map(([i,q,a])=>({sku:i.sku, qty:Math.max(0,parseInt(q.value,10)||0), act:a.value})).filter(o=>o.qty>0);
    let msg="";
    if(cb.checked){ const by=new Map(); for(const o of outs.filter(o=>o.act==="restock")){ const sku=resolve(o.sku)||o.sku; const st=stockOf(sku); const vid=vidOf(sku); if(vid && st && !st.unlimited && !st.pack){ by.set(vid,(by.get(vid)||0)+o.qty); o.stock=true; } }
      if(by.size){ try{ await apiJ("/api/stock/adjust",{inc:[...by.entries()].map(([variantId,quantity])=>({variantId,quantity})), key:"rma-"+x.id}); msg=" Stock updated."; loadStock(); }catch(e){ outs.forEach(o=>o.stock=false); msg=" Stock NOT changed ("+errMsg(e)+")."; } } }
    try{ await rmaAct(x.id,{action:"receive", outcomes:outs, note:nt.value.trim()}); m.close(); MC.toast(x.id+" received."+msg, msg.includes("NOT")?"bad":"ok"); after&&after(); }catch(e){ go.disabled=false; err(errMsg(e)); } },"");
  m.box.append(rowOf(go, cancelBtn(m.close)));
}

// ----- C3 warranty -----
const WTY_REASONS=["Motor or drive","Electronics or board","Glass hopper broken","Disk or trickle tube","Scale problem","Shipping damage","Missing part","User error","Other"];
function svWty(c){
  c.append(el("p","hint","A replacement makes a $0 order (W…) with the customer's address and the parts you pick. Buy its label on the Orders tab as usual. Part costs come from Analytics > Product costs."));
  c.append(el("div","qhead","New replacement")); svFind(c, "Replace parts", wtyNew);
  const L=SV.wty||[]; if(!L.length){ c.append(el("p","hint","No warranty replacements yet.")); return; }
  const by={}; L.forEach(x=>{ const k=(x.product||"(not set)")+"\u0001"+x.reason; const o=by[k]||(by[k]={product:x.product||"(not set)", reason:x.reason, n:0, cost:0}); o.n++; o.cost+=x.cost||0; });
  c.append(el("div","qhead","Failures by product (all time)"));
  const s=el("div","bt-table x-wsum"); const sh=el("div","bt-row bt-h"); ["Product","Reason","Replacements","Parts cost"].forEach(t=>sh.append(el("span",null,t))); s.append(sh);
  Object.values(by).sort((a,b)=>b.n-a.n).forEach(o=>{ const r=el("div","bt-row"); r.style.cursor="default"; r.append(el("span",null,o.product==="(not set)"?o.product:skuName(o.product)), el("span",null,o.reason), el("b",null,String(o.n)), el("span",null,money2(o.cost))); s.append(r); });
  c.append(s, el("div","qhead","Replacements"));
  const t=el("div","bt-table x-wty"); const h=el("div","bt-row bt-h"); ["Date","Order","Customer","Product","Reason","Parts","New order"].forEach(z=>h.append(el("span",null,z))); t.append(h);
  L.forEach(x=>{ const r=el("div","bt-row"); r.style.cursor="default";
    r.append(el("span","bt-sub",fmtD(x.t)), el("span",null,"#"+x.order), el("span",null,x.name), el("span",null,x.product?skuName(x.product):"")+"", el("span","bt-sub",x.reason+(x.serial?" · SN "+x.serial:"")+(x.note?" · "+x.note:"")), el("span","bt-sub",x.parts.map(p=>p.qty+"× "+skuName(p.sku,p.name)).join(", ")+(x.cost?" · "+money2(x.cost):"")), el("b",null,x.newOrder)); t.append(r); });
  c.append(t);
}
async function wtyNew(o){
  const m=modal("Warranty replacement · #"+o.order, 680); const err=xErr(m.box); const body=el("div"); m.box.append(body); body.append(el("p","hint","Loading the order…"));
  let items; try{ items=await svItems(o); }catch(e){ err(errMsg(e)); m.box.append(rowOf(cancelBtn(m.close))); return; }
  body.textContent=""; body.append(el("div","bt-sub",(o.name||"")+(o.email?" · "+o.email:"")));
  const prod=xSel([["","(pick the product that failed)"],...items.map(i=>[resolve(i.sku)||i.sku, skuName(i.sku,i.name)])]); if(items.length===1) prod.value=resolve(items[0].sku)||items[0].sku;
  const sn=xIn("","Serial number (optional)"); const why=xSel(WTY_REASONS); const note=xIn("","What happened (optional)");
  body.append(lblEl("Product"), prod, rowOf(sn), lblEl("Reason"), why, note, lblEl("Replacement parts"));
  const parts=[]; const pl=el("div"); body.append(pl);
  const drawParts=()=>{ pl.textContent=""; if(!parts.length) pl.append(el("p","hint","Add the parts to send.")); parts.forEach((p,i)=>{ const r=el("div","bt-pkg"); const q=el("input","bt-oz"); q.type="number"; q.min="1"; q.value=String(p.qty); q.style.width="64px"; q.onchange=()=>{ p.qty=Math.max(1,parseInt(q.value,10)||1); };
    r.append(q, el("span",null,skuName(p.sku,p.name)), el("span","bt-sub mono"," "+p.sku), xBtn("✕",()=>{ parts.splice(i,1); drawParts(); })); pl.append(r); }); };
  const opts=Object.keys(CAT.i||{}).sort().map(s=>[s, itemName(s)+" · "+s]);
  const pick=xSel([["","Add a part or product…"],...opts]); pick.onchange=()=>{ if(!pick.value) return; const ex=parts.find(p=>p.sku===pick.value); if(ex) ex.qty++; else parts.push({sku:pick.value, name:itemName(pick.value), qty:1}); pick.value=""; drawParts(); };
  const free=xIn("","Or type a part name / SKU not in the list"); const fa=xBtn("Add",()=>{ const t=free.value.trim(); if(!t) return; parts.push({sku:t.toUpperCase().replace(/\s+/g,"-").slice(0,40), name:t, qty:1}); free.value=""; drawParts(); });
  body.append(pick, rowOf(free, fa)); drawParts();
  const go=xBtn("Create $0 replacement order",async()=>{ if(!parts.length) return err("Add at least one part."); go.disabled=true; go.textContent="Creating…";
    try{ const r=await apiJ("/api/x/warranty",{shipment_id:o.shipment_id, product:prod.value, serial:sn.value.trim(), reason:why.value, note:note.value.trim(), parts});
      m.close(); MC.toast("Replacement order "+r.rec.newOrder+" created. Buy its label on the Orders tab.","ok"); svLoad(true); if(typeof loadQueue==="function") setTimeout(loadQueue,1500);
    }catch(e){ go.disabled=false; go.textContent="Create $0 replacement order"; err(errMsg(e)); } },"");
  m.box.append(rowOf(go, cancelBtn(m.close)));
}

// ----- C4 carrier claims -----
const CLAIM_LINKS=[[/ups/i,"https://www.ups.com/us/en/support/file-a-claim.page","UPS claims"],[/usps|stamps/i,"https://www.usps.com/help/claims.htm","USPS claims"],[/fedex/i,"https://www.fedex.com/en-us/customer-support/claims.html","FedEx claims"],[/dhl/i,"https://mydhl.express.dhl/us/en/help-and-support/claims.html","DHL claims"]];
function svClm(c){
  c.append(el("p","hint","For a lost or damaged package: open a claim from the Shipped tab or a customer's order, reship in the same step, then file it with the carrier and track it here."));
  const L=SV.clm||[]; if(!L.length){ c.append(el("p","hint","No claims yet. Start one from Shipped > Claim… on the label.")); return; }
  const open=L.filter(x=>x.status==="open"||x.status==="filed"); const paid=L.filter(x=>x.status==="paid").reduce((a,x)=>a+(x.paid||0),0);
  const tiles=el("div","eod-tiles"); [["Open claims",String(open.length)],["Value open",money2(open.reduce((a,x)=>a+x.value+x.postage,0))],["Paid back",money2(paid)]].forEach(([k,n])=>{ const t=el("div","eod-tile"); t.append(el("div","k",k), el("div","v",n)); tiles.append(t); }); c.append(tiles);
  const t=el("div","bt-table x-clm"); const h=el("div","bt-row bt-h"); ["Claim","Order","Customer","Kind","Value","Carrier","Status",""].forEach(z=>h.append(el("span",null,z))); t.append(h);
  L.forEach(x=>{ const r=el("div","bt-row"); r.onclick=()=>clmOpen(x.id);
    r.append(el("b",null,x.id), el("span",null,"#"+x.order), el("span",null,x.name), el("span",null,x.kind==="lost"?"Lost":"Damaged"), el("span",null,money2(x.value+x.postage)), el("span","bt-sub",svcTxt(x.carrier)+" "+(x.tracking||"")), stTag(CLM_ST,x.status), el("span","bt-sub",fmtD(x.u||x.t))); t.append(r); });
  c.append(t);
}
async function clmNew(o){
  const m=modal("Carrier claim · #"+o.order, 680); const err=xErr(m.box); const body=el("div"); m.box.append(body); body.append(el("p","hint","Loading the order…"));
  let s; try{ s=(await apiJ("/api/ship/get?id="+encodeURIComponent(o.shipment_id))).shipment; }catch(e){ err(errMsg(e)); m.box.append(rowOf(cancelBtn(m.close))); return; }
  body.textContent="";
  const val=(s.items||[]).reduce((a,i)=>a+(+i.price||0)*(i.qty||1),0);
  body.append(el("div","bt-sub",[(s.ship_to||{}).name, o.tracking?svcTxt(o.carrier)+" "+o.tracking:"", o.cost!=null?"label "+money2(o.cost):""].filter(Boolean).join(" · ")));
  const kind=xSel([["lost","Lost in transit"],["damaged","Arrived damaged"]]); const v=xIn(val.toFixed(2),"","110px"); const pg=xIn((+o.cost||0).toFixed(2),"","110px"); [v,pg].forEach(i=>{ i.type="number"; i.min="0"; i.step="0.01"; });
  const ds=el("textarea","bt-ta"); ds.style.minHeight="90px"; ds.style.font="14px/1.45 var(--f-body)"; ds.placeholder="What happened. For damage: what broke, how it was packed, photos taken.";
  body.append(lblEl("What happened"), kind, rowOf(el("span",null,"Item value $"), v, el("span",null,"Postage $"), pg), ds);
  const ck=el("label","bt-chk"); const cb=el("input"); cb.type="checkbox"; cb.checked=true; ck.append(cb, el("span",null,"Reship the order now (same items, $0, buy the label on Orders)"));
  const ph=xBtn("📷 Add a photo",()=>takePhoto(String(o.order)));
  body.append(ck, rowOf(ph, el("span","bt-sub","Photos are saved on the order (needed for damage claims).")));
  const go=xBtn("Open claim",async()=>{ go.disabled=true; go.textContent="Saving…";
    let reship="";
    if(cb.checked){ try{ const r=await apiJ("/api/ship/reship",{shipment_id:o.shipment_id, reason:(kind.value==="lost"?"Lost in transit":"Arrived damaged")+" (claim)", who:MC.cfg.who||""}); reship=r.number; }catch(e){ err("Reship failed: "+errMsg(e)+". The claim was not saved."); go.disabled=false; go.textContent="Open claim"; return; } }
    try{ const r=await apiJ("/api/x/claim",{action:"create", order:o.order, sid:o.shipment_id, label_id:o.label_id||"", tracking:o.tracking||"", carrier:o.carrier||"", service:o.service||"", shipped:o.shipped||"", name:(s.ship_to||{}).name||"", email:(s.ship_to||{}).email||"", kind:kind.value, value:+v.value||0, postage:+pg.value||0, desc:ds.value.trim(), reship});
      m.close(); MC.toast(r.claim.id+" opened"+(reship?", reship "+reship+" created":""),"ok"); await svLoad(true); clmOpen(r.claim.id); if(reship && typeof loadQueue==="function") setTimeout(loadQueue,1500);
    }catch(e){ go.disabled=false; go.textContent="Open claim"; err(errMsg(e)+(reship?" (reship "+reship+" was created)":"")); } },"");
  m.box.append(rowOf(go, cancelBtn(m.close)));
}
async function clmAct(id, o){ const r=await apiJ("/api/x/claim", Object.assign({id}, o)); const i=SV.clm.findIndex(x=>x.id===id); if(i>=0) SV.clm[i]=r.claim; if(BT.view==="service") renderBoard(); return r.claim; }
function clmText(x){ return ["Claim: "+x.id+" ("+(x.kind==="lost"?"lost in transit":"damaged")+")", "Order: #"+x.order, "Ship date: "+(x.shipped||""), "Carrier / service: "+svcTxt(x.carrier)+" "+svcTxt(x.service), "Tracking: "+(x.tracking||""),
  "Recipient: "+x.name, "Item value: "+money2(x.value), "Postage paid: "+money2(x.postage), "Total claimed: "+money2(x.value+x.postage), "Shipper: Meehl Solutions, Hillsboro OR", "", x.desc||""].join("\n"); }
function clmOpen(id){
  const x0=(SV.clm||[]).find(r=>r.id===id); if(!x0) return;
  const m=modal(x0.id+" · #"+x0.order+" · "+x0.name, 720); const err=xErr(m.box); const body=el("div"); m.box.append(body);
  const draw=()=>{ const x=SV.clm.find(r=>r.id===id); body.textContent="";
    const top=el("div","qtags"); top.append(stTag(CLM_ST,x.status), el("span","tag",x.kind==="lost"?"Lost":"Damaged"), el("span","tag","Claim "+money2(x.value+x.postage))); if(x.reship) top.append(el("span","tag ok","Reshipped "+x.reship)); body.append(top);
    const pre=el("pre","bo-prev"); pre.textContent=clmText(x); body.append(pre);
    const links=el("div","row"); links.style.flexWrap="wrap";
    links.append(xBtn("Copy claim details",()=>{ navigator.clipboard.writeText(clmText(x)).then(()=>MC.toast("Copied","ok")).catch(()=>MC.toast("Couldn't copy","bad")); }));
    const lk=CLAIM_LINKS.find(([re])=>re.test(x.carrier+" "+x.service)); if(lk){ const a=el("a","btn sm",lk[2]+" ↗"); a.href=lk[1]; a.target="_blank"; a.rel="noopener"; links.append(a); }
    const tu=x.tracking?trackUrl(x.carrier+" "+x.service, x.tracking):""; if(tu){ const a=el("a","btn sm ghost","Tracking ↗"); a.href=tu; a.target="_blank"; a.rel="noopener"; links.append(a); }
    links.append(xBtn("📷 Add a photo",()=>takePhoto(String(x.order))));
    body.append(links);
    const acts=el("div","row"); acts.style.flexWrap="wrap";
    if(x.status==="open"){ const cn=xIn("","Carrier claim #","170px"); acts.append(cn, xBtn("Mark filed",()=>clmAct(x.id,{action:"filed", claimNo:cn.value.trim()}).then(draw).catch(e=>err(errMsg(e))),"")); }
    if(x.status==="open"||x.status==="filed"){ const am=xIn("","Amount paid","120px"); am.type="number"; acts.append(am, xBtn("Mark paid",()=>clmAct(x.id,{action:"paid", amount:+am.value||0}).then(draw).catch(e=>err(errMsg(e)))), xBtn("Denied",()=>{ const n=prompt("Why was it denied? (optional)",""); if(n===null) return; clmAct(x.id,{action:"denied", note:n}).then(draw).catch(e=>err(errMsg(e))); })); }
    else acts.append(xBtn("Reopen",()=>clmAct(x.id,{action:"reopen"}).then(draw).catch(e=>err(errMsg(e)))));
    if(!x.reship && x.sid) acts.append(xBtn("Reship now",async()=>{ try{ const r=await apiJ("/api/ship/reship",{shipment_id:x.sid, reason:(x.kind==="lost"?"Lost in transit":"Arrived damaged")+" ("+x.id+")", who:MC.cfg.who||""}); await clmAct(x.id,{action:"reship", reship:r.number}); draw(); MC.toast("Reship "+r.number+" created","ok"); }catch(e){ err(errMsg(e)); } }));
    const nt=xIn("","Add a note"); acts.append(nt, xBtn("Add",()=>{ if(!nt.value.trim()) return; clmAct(x.id,{action:"note", note:nt.value.trim()}).then(draw).catch(e=>err(errMsg(e))); }));
    body.append(acts);
    if(x.claimNo) body.append(el("div","bt-sub","Carrier claim # "+x.claimNo+(x.paid!=null?" · paid "+money2(x.paid):"")));
    body.append(el("div","qhead","History")); (x.log||[]).slice().reverse().forEach(l=>body.append(el("div","bt-sub",fmtDT(l.t)+" · "+l.who+" · "+l.what)));
  };
  draw(); m.box.append(rowOf(cancelBtn(m.close)));
}

// ----- customers with tags/notes -----
function svCust(c){
  c.append(el("p","hint","Customers with tags or notes. Add them from an order (side panel) or Customer lookup (F10)."));
  const L=Object.entries(CN.notes||{}).sort((a,b)=>(b[1].t||0)-(a[1].t||0));
  if(!L.length){ c.append(el("p","hint","No customer notes yet.")); return; }
  const t=el("div","bt-table x-cn"); const h=el("div","bt-row bt-h"); ["Customer","Tags","Note","Changed",""].forEach(z=>h.append(el("span",null,z))); t.append(h);
  L.forEach(([k,n])=>{ const r=el("div","bt-row"); r.style.cursor="default"; const tg=el("div","qtags"); (n.tags||[]).forEach(x=>tg.append(el("span","tag "+cnTagCls(x),x)));
    const st=k.includes("@")?{email:k, name:n.name||k}:{name:n.name||k.split("|")[0], zip:k.split("|")[1]||""};
    r.append(el("span",null,(n.name||"")+(k.includes("@")?" · "+k:"")), tg, el("span","bt-sub",n.note||""), el("span","bt-sub",fmtD(n.t)+(n.who?" · "+n.who:"")), xBtn("Edit",()=>cnEdit(st))); t.append(r); });
  c.append(t);
}

// ===== E1 profit per order (Analytics) =====
const PF={costs:null, busy:false, tab:"orders"};
async function pfLoad(force){ if(PF.busy || (PF.costs && !force)) return; PF.busy=true; try{ PF.costs=await apiJ("/api/x/costs"); }catch(e){ PF.costs={items:{}, fee:{pct:2.9, fixed:.3}, err:errMsg(e)}; } PF.busy=false; if(BT.view==="analytics") renderBoard(); }
const pfCost = sku => { const C=(PF.costs&&PF.costs.items)||{}; const u=String(sku||"").toUpperCase(); const r=resolve(sku); return C[u]!=null?C[u]:r&&C[r.toUpperCase()]!=null?C[r.toUpperCase()]:null; };
function pfCompute(D){
  const ships=D.ships||{}; const PK=D.pkg||{}; const fee=(PF.costs&&PF.costs.fee)||{pct:2.9, fixed:.3};
  // group by ORDER: ShipStation splits bundles into one shipment per part, and the money sits on one of them (items show $0)
  const byN={}; for(const [sid,sh] of Object.entries(ships)){ const k=sh.n?"n:"+sh.n:"s:"+sid; (byN[k]||(byN[k]=[])).push(sid); }
  const by={};
  for(const x of D.labels||[]){ if(x.v || x.ret || !x.sid) continue; const sh=ships[x.sid]; if(!sh) continue; const k=sh.n?"n:"+sh.n:"s:"+x.sid;
    let o=by[k];
    if(!o){ const sids=byN[k]||[x.sid]; const ss=sids.map(i=>ships[i]).filter(Boolean);
      let it=[], s=0, p=0, a=0, tx=0, hasA=false; const seenA=new Set();
      for(const z of ss){ if(z.it) it=it.concat(z.it); s+=z.s||0;
        if(z.a!=null){ hasA=true; const key=z.a+"|"+(z.p||0)+"|"+(z.tx||0); if(z.a>0 && seenA.has(key)) continue; if(z.a>0) seenA.add(key); a+=z.a; tx+=z.tx||0; p+=z.p||0; } else p+=z.p||0; }
      const prod=hasA&&a>0?Math.max(s, Math.round((a-p-tx)*100)/100):s;
      o=by[k]={sid:x.sid, sids, n:sh.n, nm:sh.nm, d:x.d, intl:!!(sh.cc && sh.cc!=="US"), free:/^[RW]/.test(String(sh.n)), post:0, pkg:0, prod, ship:p, it:it.length?it:null, parts:ss.length}; }
    o.post+=(x.c||0)+(x.ins||0); o.pkg+=PK[x.id]||0; if(x.d<o.d) o.d=x.d; }
  const orders=[]; const prods={}; const months={}; const missing=new Map(); let noItems=0;
  for(const o of Object.values(by)){
    if(!o.it){ noItems++; }
    let cost=0, known=true;
    // bundle parts come in at $0: spread the order's product money over its parts by cost (or by units when no cost is set)
    const IT=o.it||[]; const itemSum=IT.reduce((t,[,q,pr])=>t+(pr||0)*q,0); const gap=o.prod-itemSum;
    const wts=IT.map(([sku,q])=>{ const c=pfCost(sku); return (c!=null&&c>0?c:0)*q; }); let wsum=wts.reduce((t,w)=>t+w,0);
    const wts2=wsum>0?wts:IT.map(([,q])=>q); if(!(wsum>0)) wsum=wts2.reduce((t,w)=>t+w,0);
    IT.forEach(([sku,q,pr],i)=>{ const c=pfCost(sku); if(c==null){ known=false; missing.set(sku,(missing.get(sku)||0)+q); } else cost+=c*q;
      const k=resolve(sku)||sku; const P=prods[k]||(prods[k]={sku:k, units:0, rev:0, cost:0, known:true}); P.units+=q; P.rev+=(pr||0)*q+(gap>0.01&&wsum>0?gap*wts2[i]/wsum:0); if(c==null) P.known=false; else P.cost+=c*q; });
    const post=o.intl?0:o.post;   // international shipping is invoiced separately: left out
    const rev=o.prod+(o.intl?0:o.ship); const fees=rev>0?rev*(fee.pct||0)/100+(fee.fixed||0):0;
    const profit=rev-cost-post-o.pkg-fees;
    const row=Object.assign(o,{cost, known:known&&!!o.it, rev, fees, postC:post, profit}); orders.push(row);
    const mk=String(o.d).slice(0,7); const M=months[mk]||(months[mk]={m:mk, n:0, rev:0, cost:0, post:0, pkg:0, fees:0, profit:0}); M.n++; M.rev+=rev; M.cost+=cost; M.post+=post; M.pkg+=o.pkg; M.fees+=fees; M.profit+=profit;
  }
  const T=orders.reduce((a,o)=>{ a.rev+=o.rev; a.cost+=o.cost; a.post+=o.postC; a.pkg+=o.pkg; a.fees+=o.fees; a.profit+=o.profit; return a; },{rev:0,cost:0,post:0,pkg:0,fees:0,profit:0});
  return {orders, prods:Object.values(prods), months:Object.values(months).sort((a,b)=>a.m<b.m?-1:1), T, missing:[...missing.entries()].sort((a,b)=>b[1]-a[1]), noItems};
}
function pfCard(){
  const c=el("div","card"); c.style.marginTop="14px";
  const head=el("div","order-head"); const hl=el("div"); hl.append(el("div","order-no sm","Profit per order"), el("div","who","Product sales + shipping charged, minus product cost, postage, packaging and card fees. Orders with a label in this range. International shipping is invoiced separately, so it's left out."));
  head.append(hl, rowOf(xBtn("Product costs…",openCosts), xBtn("Export CSV",()=>pfCsv(pfCompute(AN.data))))); c.append(head);
  if(!PF.costs){ c.append(el("p","hint","Loading costs…")); pfLoad(); return c; }
  const R=pfCompute(AN.data); const T=R.T;
  if(R.noItems) c.append(el("div","note-box","Item details are still being collected for "+R.noItems+" older orders (this runs in the background once). Their product cost counts as $0 until then."));
  if(R.missing.length) c.append(el("div","note-box",R.missing.length+" product"+(R.missing.length===1?" has":"s have")+" no cost yet, so profit is overstated: "+R.missing.slice(0,6).map(([s])=>skuName(s)).join(", ")+(R.missing.length>6?"…":"")+". Set them in Product costs."));
  const tiles=el("div","eod-tiles");
  tiles.append(anTile("Revenue", money2(T.rev), R.orders.length+" orders"), anTile("Product cost", money2(T.cost), T.rev?Math.round(T.cost/T.rev*100)+"% of revenue":""), anTile("Postage", money2(T.post), "domestic labels"),
    anTile("Packaging", money2(T.pkg), ""), anTile("Card fees", money2(T.fees), ((PF.costs.fee||{}).pct||0)+"% + "+money2((PF.costs.fee||{}).fixed||0)+" per order"),
    anTile("Profit", (T.profit<0?"−":"")+money2(Math.abs(T.profit)), T.rev?Math.round(T.profit/T.rev*1000)/10+"% margin":"", T.profit<0?"bad":""));
  c.append(tiles);
  const subs=el("div","g-subs"); [["orders","Orders"],["products","Products"],["months","Months"]].forEach(([k,t])=>{ const b=el("button","btn sm "+(PF.tab===k?"":"ghost"),t); b.type="button"; b.onclick=()=>{ PF.tab=k; renderBoard(); }; subs.append(b); }); c.append(subs);
  const pc=(p,r)=>r?Math.round(p/r*1000)/10+"%":"–";
  if(PF.tab==="orders"){ const t=el("div","bt-table x-pf"); const h=el("div","bt-row bt-h"); ["Order","Customer","Revenue","Product cost","Postage","Pkg + fees","Profit","Margin"].forEach(s=>h.append(el("span",null,s))); t.append(h);
    R.orders.sort((a,b)=>a.profit-b.profit).slice(0,300).forEach(o=>{ const r=el("div","bt-row"); r.style.cursor="default";
      r.append(el("b",null,"#"+o.n), el("span",null,(o.nm||"")+(o.intl?" · intl":"")+(o.free?" · $0 order":"")), el("span",null,money2(o.rev)), el("span",null,money2(o.cost)+(o.known?"":" ?")), el("span",null,money2(o.postC)), el("span",null,money2(o.pkg+o.fees)), el("b",o.profit<0?"neg":"pos",(o.profit<0?"−":"")+money2(Math.abs(o.profit))), el("span","bt-sub",pc(o.profit,o.rev))); t.append(r); });
    c.append(el("p","hint","Lowest profit first. \"?\" = some items have no cost set."), t); }
  else if(PF.tab==="products"){ const t=el("div","bt-table x-pf"); const h=el("div","bt-row bt-h"); ["Product","SKU","Units","Revenue","Product cost","Gross profit","Margin",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
    R.prods.sort((a,b)=>b.rev-a.rev).forEach(p=>{ const r=el("div","bt-row"); r.style.cursor="default"; const g=p.rev-p.cost;
      r.append(el("span",null,skuName(p.sku)), el("span","mono bt-sub",p.sku), el("span",null,String(p.units)), el("span",null,money2(p.rev)), el("span",null,p.known?money2(p.cost):"not set"), el("b",g<0?"neg":"pos",p.known?money2(g):"–"), el("span","bt-sub",p.known?pc(g,p.rev):"–"), el("span")); t.append(r); });
    c.append(el("p","hint","Gross profit = item revenue − product cost (before postage, packaging and fees)."), t); }
  else { const t=el("div","bt-table x-pf"); const h=el("div","bt-row bt-h"); ["Month","Orders","Revenue","Product cost","Postage","Pkg + fees","Profit","Margin"].forEach(s=>h.append(el("span",null,s))); t.append(h);
    R.months.forEach(M=>{ const r=el("div","bt-row"); r.style.cursor="default"; r.append(el("b",null,M.m), el("span",null,String(M.n)), el("span",null,money2(M.rev)), el("span",null,money2(M.cost)), el("span",null,money2(M.post)), el("span",null,money2(M.pkg+M.fees)), el("b",M.profit<0?"neg":"pos",(M.profit<0?"−":"")+money2(Math.abs(M.profit))), el("span","bt-sub",pc(M.profit,M.rev))); t.append(r); });
    c.append(t); }
  return c;
}
function pfCsv(R){ const q=v=>{ const s=String(v==null?"":v); return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s; };
  const rows=[["order","customer","date","international","revenue","product_cost","costs_complete","postage","packaging","card_fees","profit"]].concat(R.orders.map(o=>[o.n,o.nm,o.d,o.intl?"yes":"",o.rev.toFixed(2),o.cost.toFixed(2),o.known?"yes":"no",o.postC.toFixed(2),o.pkg.toFixed(2),o.fees.toFixed(2),o.profit.toFixed(2)]));
  const a=el("a"); a.href=URL.createObjectURL(new Blob([rows.map(r=>r.map(q).join(",")).join("\n")],{type:"text/csv"})); a.download="profit-per-order.csv"; a.click(); }
async function openCosts(){
  await pfLoad(); const C=Object.assign({}, (PF.costs&&PF.costs.items)||{}); const fee=Object.assign({pct:2.9, fixed:.3}, (PF.costs&&PF.costs.fee)||{});
  const m=modal("Product costs", 820); const err=xErr(m.box);
  m.box.append(el("p","hint","What one unit costs you (landed cost, from the pricing sheet). Used for profit per order and warranty part costs."));
  const fp=xIn(fee.pct,"","70px"), ff=xIn(fee.fixed,"","70px"); [fp,ff].forEach(i=>{ i.type="number"; i.step="0.01"; i.min="0"; });
  m.box.append(rowOf(el("span",null,"Card fee"), fp, el("span",null,"% +"), ff, el("span",null,"$ per order")));
  const q=xIn("","Filter products"); let only=false; const oc=el("label","bt-chk"); const ob=el("input"); ob.type="checkbox"; oc.append(ob, el("span",null,"Only missing")); ob.onchange=()=>{ only=ob.checked; draw(); };
  m.box.append(rowOf(q, oc)); const list=el("div","bt-table x-cost"); list.style.maxHeight="46vh"; list.style.overflow="auto"; m.box.append(list);
  const skus=[...new Set([...Object.keys(CAT.i||{}), ...Object.keys(C)])].sort();
  const draw=()=>{ list.textContent=""; const w=norm(q.value).split(/\s+/).filter(Boolean);
    skus.filter(s=>(!only||C[s]==null) && w.every(x=>norm(s+" "+(CAT.i[s]?itemName(s):"")).includes(x))).forEach(s=>{ const r=el("div","bt-row"); r.style.cursor="default"; const i=xIn(C[s]==null?"":C[s],"cost","100px"); i.type="number"; i.step="0.01"; i.min="0";
      i.onchange=()=>{ const v=i.value.trim(); if(v==="") delete C[s]; else C[s]=Math.round(+v*100)/100; }; r.append(el("span",null,CAT.i[s]?itemName(s):"(not in catalog)"), el("span","mono bt-sub",s), i); list.append(r); }); };
  q.oninput=draw; draw();
  const ta=el("textarea","bt-ta"); ta.style.minHeight="70px"; ta.placeholder="Paste lines of SKU, cost (from a spreadsheet) and press Apply";
  m.box.append(lblEl("Paste from a spreadsheet"), ta, rowOf(xBtn("Apply pasted",()=>{ let n=0; ta.value.split(/\n/).forEach(l=>{ const p=l.split(/[\t,;]/).map(x=>x.trim()); if(p.length>=2 && p[0] && !isNaN(+String(p[1]).replace(/[$,]/g,""))){ C[p[0].toUpperCase()]=Math.round(+String(p[1]).replace(/[$,]/g,"")*100)/100; n++; } }); ta.value=""; draw(); MC.toast(n+" costs applied (not saved yet)","ok"); })));
  const sv=xBtn("Save",async()=>{ try{ PF.costs=(await apiJ("/api/x/costs",{items:C, fee:{pct:+fp.value||0, fixed:+ff.value||0}})).costs; MC.toast("Costs saved","ok"); m.close(); renderBoard(); }catch(e){ err(errMsg(e)); } },"");
  m.box.append(rowOf(sv, cancelBtn(m.close)));
}
if(typeof renderAnalytics==="function"){ const _renderAnalytics13=renderAnalytics; renderAnalytics=function(v){ const r=_renderAnalytics13(v); try{ if(AN.data) v.append(pfCard()); }catch(e){ console.error(e); } return r; }; }

// ===== F2 international: quote + invoice status in the Export tab =====
const QMARK=()=>+(store.get("intlMarkup")||10);
function exRowActs(x, btn, tags){
  const w=el("div","qtags"); w.append(btn, xBtn("Quote…",()=>openQuote(x)));
  if(tags && typeof invTag==="function" && !tags.querySelector(".x-inv")){ const t=invTag(x); t.classList.add("x-inv"); tags.prepend(t); }
  return w;
}
async function openQuote(x){
  const st=x.ship_to||{}; const m=modal("Shipping quote · #"+x.number+" · "+(st.name||""), 820); const err=xErr(m.box);
  const P=profiles().map; const boxes=[];
  for(const it of x.items||[]){ const p=P.get(itemSku(it)); for(let i=0;i<(it.qty||1);i++){ if(p) p.forEach(b=>boxes.push({l:b.l,w:b.w,h:b.h,oz:b.oz,what:gItemName(it)})); else boxes.push({l:"",w:"",h:"",oz:"",what:gItemName(it)}); } }
  m.box.append(el("div","bt-sub",[st.city,st.state,st.country].filter(Boolean).join(", ")+" · "+(typeof invState==="function"?invState(x).long:"")));
  m.box.append(el("p","hint","Each box is rated on its own (the shop's rule: one package per item unless they fit one outer box). Nothing is bought."));
  const bl=el("div"); m.box.append(bl);
  const drawBoxes=()=>{ bl.textContent=""; boxes.forEach((b,i)=>{ const r=el("div","bt-pkg"); const f=k=>{ const n=el("input","bt-oz"); n.type="number"; n.min="0"; n.step="0.1"; n.value=b[k]; n.style.width="64px"; n.onchange=()=>{ b[k]=+n.value||""; }; return n; };
    r.append(el("span","bt-sub",(i+1)+". "+(b.what||"Box")), f("l"), el("span","x","×"), f("w"), el("span","x","×"), f("h"), el("span","bt-sub","in"), f("oz"), el("span","bt-sub","oz"), xBtn("✕",()=>{ boxes.splice(i,1); drawBoxes(); })); bl.append(r); });
    bl.append(rowOf(xBtn("+ Box",()=>{ boxes.push({l:"",w:"",h:"",oz:"",what:"Box"}); drawBoxes(); }), xBtn("One outer box for all",()=>{ const oz=boxes.reduce((a,b)=>a+(+b.oz||0),0)+16; boxes.splice(0,boxes.length,{l:"",w:"",h:"",oz:Math.round(oz),what:"Everything in one box"}); drawBoxes(); }))); };
  drawBoxes();
  const res=el("div"); m.box.append(res);
  const mk=xIn(QMARK(),"","70px"); mk.style.flex="0 0 80px"; mk.type="number"; mk.min="0"; mk.onchange=()=>{ store.set("intlMarkup",String(+mk.value||0)); show(); };
  let Rq=null, pickSvc="";
  const show=()=>{ res.textContent=""; if(!Rq) return;
    Rq.boxes.forEach((b,i)=>{ if(b.errors.length) res.append(el("div","err sm","Box "+(i+1)+": "+b.errors.join("; "))); });
    // services every box can use, summed
    const svc={}; Rq.boxes.forEach(b=>{ const seen=new Set(); b.rates.forEach(r=>{ const k=r.service_code; if(seen.has(k)) return; seen.add(k); const s=svc[k]||(svc[k]={k, name:(String(r.service||"").toLowerCase().startsWith(String(r.carrier||"").toLowerCase())?r.service:r.carrier+" "+r.service), n:0, amt:0, days:r.days}); s.n++; s.amt+=r.amount; s.days=Math.max(s.days||0,r.days||0)||s.days; }); });
    const all=Object.values(svc).filter(s=>s.n===Rq.boxes.length).sort((a,b)=>a.amt-b.amt);
    if(!all.length){ res.append(el("div","err","No single service can carry every box. Check box sizes, or quote them separately in ShipStation.")); return; }
    if(!pickSvc || !all.find(s=>s.k===pickSvc)) pickSvc=all[0].k;
    res.append(el("div","qhead","Pick the service"));
    const ul=el("div","rates"); all.slice(0,8).forEach(s=>{ const b=el("button","rate"+(s.k===pickSvc?" on":"")); b.type="button"; const l=el("div"); l.append(el("b",null,s.name), el("div","rsub",(s.days?s.days+" days · ":"")+Rq.boxes.length+" box"+(Rq.boxes.length===1?"":"es")));
      b.append(l, el("span","amt",money2(s.amt))); b.onclick=()=>{ pickSvc=s.k; show(); }; ul.append(b); }); res.append(ul);
    const s=all.find(z=>z.k===pickSvc); const q=Math.round(s.amt*(1+(+mk.value||0)/100)*100)/100;
    const line="International Shipping - Order #"+x.number+" ("+Rq.boxes.length+" package"+(Rq.boxes.length===1?"":"s")+")";
    const box=el("div","note-box ok"); box.append(el("b",null,"Quote: "+money2(q)), el("div",null,money2(s.amt)+" "+s.name+" + "+(+mk.value||0)+"% · invoice line: "+line)); res.append(box);
    const inv=xIn("","Squarespace invoice # (when sent)","220px");
    const today=()=>{ const d=new Date(); return (d.getMonth()+1)+"/"+d.getDate(); };
    const note=async(lineTxt)=>{ try{ await apiJ("/api/x/intlnote",{shipment_id:x.shipment_id, line:lineTxt}); x.internal=(x.internal?x.internal+"\n":"")+lineTxt; MC.toast("Saved on the order: "+lineTxt,"ok"); if(typeof loadQueue==="function") loadQueue(); renderBoard(); }catch(e){ err(errMsg(e)); } };
    const sq=el("a","btn sm","Open Squarespace invoicing ↗"); sq.href="https://meehlsolutions.squarespace.com/config/invoicing"; sq.target="_blank"; sq.rel="noopener";
    res.append(rowOf(xBtn("Copy invoice line + amount",()=>navigator.clipboard.writeText(line+"\t"+q.toFixed(2)).then(()=>MC.toast("Copied","ok")).catch(()=>MC.toast("Couldn't copy","bad"))), sq));
    res.append(el("div","qhead","Invoice status on the order"), rowOf(inv, xBtn("Mark invoice sent",()=>note("INTL INVOICE SENT "+today()+" $"+q.toFixed(2)+(inv.value.trim()?" #"+inv.value.trim().replace(/^#/,""):"")),""), xBtn("Mark draft (needs Patrick)",()=>note("INTL INVOICE DRAFT "+today()+" (needs Patrick)")), xBtn("Mark paid",()=>note("INTL INVOICE PAID "+today()))));
    res.append(el("p","hint","Status is written to the order's internal notes in ShipStation, the same notes the checkup task reads. Mark paid releases nothing by itself: take the order off hold in ShipStation when you ship."));
  };
  const go=xBtn("Get quote",async()=>{ if(!boxes.length) return err("Add a box."); if(boxes.some(b=>!(+b.l>0 && +b.w>0 && +b.h>0 && +b.oz>0))) return err("Every box needs a size and a weight.");
    err(""); go.disabled=true; go.textContent="Rating "+boxes.length+" box"+(boxes.length===1?"":"es")+"…";
    try{ Rq=await apiJ("/api/x/quote",{shipment_id:x.shipment_id, packages:boxes.map(b=>({l:+b.l,w:+b.w,h:+b.h,oz:+b.oz}))}); show(); }catch(e){ err(errMsg(e)); }
    go.disabled=false; go.textContent="Get quote again"; },"");
  m.box.append(rowOf(go, el("span","bt-sub","Markup"), mk, el("span","bt-sub","%")), res, rowOf(cancelBtn(m.close)));
}

// ===== tab wiring: Service =====
const _renderBoard13=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const ts=$("tabService"); if(ts) ts.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="service"));
  if(BT.view==="service"){ ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders","tabAnalytics","tabExport"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); }); v.textContent=""; return renderService(v); }
  _renderBoard13();
};
(function(){
  const after=$("tabExport")||$("tabAnalytics")||$("tabBatch"); if(!after || $("tabService")) return;
  const b=el("button",null,"Service"); b.id="tabService"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="Returns, warranty, carrier claims, customer notes";
  b.onclick=()=>{ BT.view="service"; setMode("batch"); svLoad(); renderBoard(); };
  after.after(b);
  ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders","tabAnalytics","tabExport"].forEach(id=>{ const e=$(id); if(!e) return; const o2=e.onclick; e.onclick=(ev)=>{ if(BT.view==="service") BT.view="list"; o2&&o2(ev); }; });
})();
const _setMode13=setMode;
setMode=function(m){ if(m!=="batch"){ const e=$("tabService"); if(e) e.setAttribute("aria-pressed","false"); } return _setMode13(m); };
// Orders settings: add guardrails / staff / activity
if(typeof openOrdersSettings==="function"){ const _oos13=openOrdersSettings; openOrdersSettings=function(btns){ const r=_oos13(btns); try{
  const boxes=document.querySelectorAll(".mc-modal-open .card"); const box=boxes[boxes.length-1]; if(!box) return r; const last=box.lastElementChild;
  const add=(t,d,fn,need)=>{ if(need && !isAtLeast(need)) return; const row=el("button","btn ghost"); row.type="button"; row.style.cssText="width:100%;justify-content:flex-start;text-align:left;display:grid;gap:2px;margin-top:6px"; row.append(el("b",null,t), el("span","bt-sub",d)); row.onclick=()=>{ box.parentNode.remove(); fn(); }; box.insertBefore(row,last); };
  add("Label guardrails","Blocked services, over-paid check, approval limit for big labels.", openGuardCfg, "admin");
  add("Staff & roles","Each person's PIN and what they can do.", openStaff, "admin");
  add("Activity log","Who bought, voided, changed or sent what.", openAudit, "lead");
  add("Product costs","Unit costs for profit per order and warranty parts.", openCosts, "admin");
}catch(e){} return r; }; }
(function(){ const s=document.createElement("style"); s.textContent=
  ".x-st .bt-row{grid-template-columns:minmax(110px,1fr) 110px minmax(230px,1.4fr) 160px minmax(170px,1fr) 140px;align-items:center}.x-secs{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:13px}.x-secs label{display:inline-flex;gap:4px;align-items:center;cursor:pointer}.x-secs input{width:16px;height:16px}"+
  ".x-au .bt-row{grid-template-columns:120px 140px 170px 110px 80px minmax(160px,1fr);align-items:center;font-size:13.5px}"+
  ".x-rma .bt-row{grid-template-columns:90px 70px minmax(120px,1fr) minmax(180px,1.6fr) 130px 100px 50px;align-items:center}"+
  ".x-wty .bt-row{grid-template-columns:50px 70px minmax(110px,1fr) minmax(130px,1fr) minmax(150px,1.2fr) minmax(170px,1.4fr) 110px;align-items:center}"+
  ".x-wsum .bt-row{grid-template-columns:minmax(160px,1.4fr) minmax(160px,1fr) 110px 100px;align-items:center}"+
  ".x-clm .bt-row{grid-template-columns:70px 70px minmax(110px,1fr) 80px 90px minmax(150px,1.2fr) 80px 50px;align-items:center}"+
  ".x-cn .bt-row{grid-template-columns:minmax(160px,1.2fr) minmax(140px,1fr) minmax(200px,2fr) 120px 70px;align-items:center}"+
  ".x-pf .bt-row{grid-template-columns:minmax(80px,.8fr) minmax(120px,1.3fr) repeat(6,minmax(70px,.8fr));align-items:center;font-size:13.5px}.x-pf .neg{color:var(--bad)}.x-pf .pos{color:var(--ok)}"+
  ".x-cost .bt-row{grid-template-columns:minmax(200px,1.6fr) minmax(140px,1fr) 110px;align-items:center;padding:6px 12px}"+
  ".cn-box{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0;padding:8px 10px;border:1px dashed var(--line);border-radius:10px}.cn-box.bad{border-color:var(--bad);background:var(--bad-bg)}.cn-note{flex-basis:100%;font-size:13.5px;white-space:pre-wrap}"+
  "#meChip{white-space:nowrap}"+
  "@media (max-width:900px){.x-st .bt-row,.x-au .bt-row,.x-rma .bt-row,.x-wty .bt-row,.x-wsum .bt-row,.x-clm .bt-row,.x-cn .bt-row,.x-pf .bt-row,.x-cost .bt-row{grid-template-columns:1fr 1fr}}";
  document.head.append(s); })();
setTimeout(()=>{ if(PIN){ meLoad(); cnLoad(); } else meChip(); }, 1200);

function changeMyPin(){
  const m=modal("Change my PIN", 440); const err=xErr(m.box);
  const f=(ph)=>{ const i=xIn("",ph); i.type="password"; i.inputMode="numeric"; i.autocomplete="off"; return i; };
  const o=f("Current PIN"), n1=f("New PIN (4 to 8 digits)"), n2=f("New PIN again");
  m.box.append(lblEl("Current PIN"), o, lblEl("New PIN"), n1, n2);
  m.box.append(rowOf(xBtn("Save new PIN",async()=>{ const a=n1.value.trim(); if(a!==n2.value.trim()) return err("The two new PINs don't match.");
    try{ await apiJ("/api/x/team/mypin",{old:o.value.trim(), pin:a}); PIN=a; store.set("packPin",a); m.close(); MC.toast("PIN changed. Use the new one from now on.","ok"); }catch(e){ err(errMsg(e)); } },"sm"), cancelBtn(m.close)));
  setTimeout(()=>o.focus(),50);
}
