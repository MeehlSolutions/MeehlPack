/* ---------- Phase 3: ship date, combine orders in a batch, carrier pickups ---------- */
// ----- ship date -----
const SHIPDATE={d:null};   // null = use the default from Shipping rules
const ymd = d => { const z=new Date(d); return z.getFullYear()+"-"+String(z.getMonth()+1).padStart(2,"0")+"-"+String(z.getDate()).padStart(2,"0"); };
// "today" is the shop's day (Pacific), same as the server
const todayYmd = () => new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
const plusDays = n => { const t=new Date(todayYmd()+"T12:00:00Z"); t.setUTCDate(t.getUTCDate()+n); return t.toISOString().slice(0,10); };
function addBiz(n){ const t=new Date(todayYmd()+"T12:00:00Z"); let k=0; while(k<n){ t.setUTCDate(t.getUTCDate()+1); if(t.getUTCDay()!==0 && t.getUTCDay()!==6) k++; } return t.toISOString().slice(0,10); }
const defShipDate = () => addBiz(Math.max(0, Math.min(5, +((typeof RULES!=="undefined" && RULES && RULES.shipOffset)||0))));
function curShipDate(){ if(SHIPDATE.d && SHIPDATE.d>=todayYmd()) return SHIPDATE.d; SHIPDATE.d=null; return defShipDate(); }
const fmtDay = d => new Date(d+"T12:00:00").toLocaleDateString(undefined,{weekday:"short",month:"numeric",day:"numeric"});
// every rate request carries the chosen ship date
const _apiJ3=apiJ;
apiJ=function(path, body){ if(body && (path==="/api/ship/rates" || path==="/api/ship/batchrate") && !body.ship_date) body=Object.assign({}, body, {ship_date:curShipDate()}); return _apiJ3(path, body); };
function shipDateCtl(onChange, disabled){
  const w=el("div","sd-ctl"); const id="sd"+Math.random().toString(36).slice(2,7);
  const l=el("label","lbl","Ship date"); l.htmlFor=id; l.style.margin="0";
  const i=el("input","bt-sel sm"); i.id=id; i.type="date"; i.min=todayYmd(); i.max=plusDays(14); i.value=curShipDate(); i.disabled=!!disabled;
  i.onchange=()=>{ SHIPDATE.d = (i.value && i.value>=i.min && i.value<=i.max) ? i.value : null; onChange(); };
  w.append(l, i);
  const fut=curShipDate()!==todayYmd();
  w.append(el("span", fut?"tag warn":"tag", fut?"Label dated "+fmtDay(curShipDate()):"Ships today"));
  return w;
}
// Pack screen: date picker above Get rates; note on the bought label
const _renderShip3=renderShip;
renderShip=function(){
  _renderShip3();
  const c=document.querySelector("#shipView .card.ship"); if(!c || !SH) return;
  if(SH.label){ const sd=SH.label.ship_date; const ban=c.querySelector(".done-banner");
    if(ban && sd && sd>todayYmd()) ban.insertBefore(el("div",null,"Ship date "+fmtDay(sd)+": hand it to the carrier that day."), ban.children[2]||null); return; }
  const rb=[...c.querySelectorAll("button")].find(b=>/^Get(ting)? rates/.test(b.textContent.trim()));
  if(rb) c.insertBefore(shipDateCtl(()=>shipTouch(), !!SH.busy), rb);
};
// Batch: date picker in the bottom bar, combine / split on each row
const _renderBatch3=renderBatch;
renderBatch=function(v){
  _renderBatch3(v);
  const bar=v.querySelector(".bt-bar");
  if(bar){ const again=[...bar.querySelectorAll("button")].find(b=>/Get rates again/.test(b.textContent));
    const ctl=shipDateCtl(()=>{ BT.rows.filter(r=>r.on && r.st!=="bought" && r.st!=="buying").forEach(r=>{ r.st="new"; r.rate=null; }); batchRates(); }, !!BT.busy);
    bar.insertBefore(ctl, again||bar.children[1]||null); }
  const rowsEl=[...v.querySelectorAll(".bt-b > .bt-row:not(.bt-h)")];
  BT.rows.forEach((r,i)=>{ const row=rowsEl[i]; if(!row) return; const ac=row.lastElementChild; const no=row.children[1];
    if(r.force && r.force.length && no){ const t=no.querySelector(".bt-sub:nth-of-type(2)"); const msg="Combined: one box to "+((r.x.ship_to&&r.x.ship_to.name)||"#"+r.x.number)+"'s address"; if(t && /Same address/.test(t.textContent)) t.textContent=msg; else no.append(el("div","bt-sub",msg)); }
    if(r.st==="bought" || r.st==="buying" || BT.busy) return;
    const others=BT.rows.filter(o=>o!==r && o.st!=="bought" && o.st!=="buying");
    if(others.length){ const s=el("select","bt-sel sm"); s.setAttribute("aria-label","Combine #"+r.x.number+" with another order"); s.append(new Option("Combine…",""));
      others.forEach(o=>s.append(new Option("with #"+o.x.number+" "+(((o.x.ship_to&&o.x.ship_to.name)||"").split(" ")[0]), String(BT.rows.indexOf(o)))));
      s.onchange=()=>{ const o=BT.rows[+s.value]; s.value=""; if(o) openCombine(r,o); }; ac.append(s); }
    if(r.also.length){ const b=el("button","btn ghost sm","Split"); b.type="button"; b.title="Ship these orders separately again"; b.onclick=()=>splitRow(r); ac.append(b); }
  });
};
function openCombine(a, b){
  const {box,close}=modal("Combine #"+a.x.number+" and #"+b.x.number, 620);
  const nums=r=>[r.x, ...r.also].map(y=>"#"+y.number).join(" + ");
  const same=addrKey(a.x)===addrKey(b.x);
  let host=a;
  box.append(el("p","hint","They ship in one box with one label. ShipStation marks the other order shipped with the same tracking number, and Squarespace emails that customer the tracking too."));
  if(same) box.append(el("div","note-box ok","Same address: "+addrTxt(a.x.ship_to).replace(/\n/g,", ")));
  else {
    box.append(el("div","note-box","The addresses are different. Pick where the box goes."));
    const opts=el("div"); opts.style.cssText="display:grid;gap:8px";
    [a,b].forEach((r,i)=>{ const l=el("label","bt-ord"); l.style.cursor="pointer"; const rb=el("input"); rb.type="radio"; rb.name="cmbHost"; rb.checked=i===0; rb.onchange=()=>{ host=r; };
      const t=el("div"); t.style.whiteSpace="pre-line"; t.textContent=nums(r)+"\n"+addrTxt(r.x.ship_to);
      const top=el("div","row"); top.style.alignItems="flex-start"; top.append(rb,t); l.append(top); opts.append(l); });
    box.append(opts);
  }
  const go=el("button","btn","Combine into one box"); go.type="button";
  go.onclick=()=>{ close(); const guest=host===a?b:a; combineRows(host, guest); };
  box.append(rowOf(go, cancelBtn(close)));
}
function combineRows(host, guest){
  const k=addrKey(host.x);
  const moved=[guest.x, ...guest.also];
  host.also=host.also.concat(moved); host.pk=host.pk.concat(guest.pk);
  host.force=[...new Set([...(host.force||[]), ...(guest.force||[]), ...moved.filter(y=>addrKey(y)!==k).map(y=>y.shipment_id)])];
  BT.rows=BT.rows.filter(r=>r!==guest); host.on=true; host.st="new"; host.rate=null; host.err="";
  if(host.also.length>8) host.err="Up to 9 orders can share one box.";
  renderBoard(); if(!host.err) rateRow(host);
  feedback("ok","Combined "+[host.x, ...host.also].map(y=>"#"+y.number).join(" + ")+" into one box");
}
function splitRow(r){
  const parts=[r.x, ...r.also]; const at=BT.rows.indexOf(r); const fresh=[];
  for(const x of parts){ const i=btRowInfo(x); if(!i.pk){ BT.skip.push({x, why:i.why, bo:i.bo}); continue; } fresh.push(btNewRow(x,i)); }
  BT.rows.splice(at,1,...fresh); renderBoard(); fresh.forEach(f=>{ if(f.st==="new") rateRow(f); });
}

// ----- carrier pickups -----
const PU={day:null, carrier:null, sel:null, start:(localStorage.getItem("puStart")||"09:00"), end:(localStorage.getItem("puEnd")||"15:00"), notes:"Bay door", eod:null, data:null, ask:null, busy:"", err:"", msg:""};
const PU_FEES={ "se-5298012":"USPS Package Pickup is free.", "se-5298013":"UPS may charge an on-call pickup fee to your UPS account (no fee if you have a daily pickup).", "se-5298014":"FedEx may charge a pickup fee for Ground; Express pickups are usually free." };
function puLoad(){
  apiJ("/api/ship/pickups").then(r=>{ PU.data=r; renderBoard(); }).catch(e=>{ PU.data={err:errMsg(e), pickups:[], log:[]}; renderBoard(); });
}
function puLoadDay(){
  PU.eod=null; PU.sel=null;
  apiJ("/api/ship/eod?day="+encodeURIComponent(PU.day)).then(r=>{ PU.eod=r; renderBoard(); }).catch(e=>{ PU.eod={err:errMsg(e), labels:[]}; renderBoard(); });
}
function openPickupContact(){
  const c=(PU.data&&PU.data.contact)||{};
  const {box,close}=modal("Pickup contact", 480);
  const mk=(t,v,type)=>{ const i=el("input","txt"); i.type=type||"text"; i.value=v||""; i.style.font="500 16px var(--f-body)"; box.append(lblEl(t), i); return i; };
  box.append(el("p","hint","The carrier calls or emails this person about the pickup. Saved for everyone on the station."));
  const n=mk("Name",c.name), em=mk("Email",c.email,"email"), ph=mk("Phone",c.phone,"tel");
  const save=el("button","btn","Save"); save.type="button";
  save.onclick=()=>{ const v={name:n.value.trim(), email:em.value.trim(), phone:ph.value.trim()};
    if(!v.name || !/^\S+@\S+\.\S+$/.test(v.email) || v.phone.replace(/\D/g,"").length<10){ MC.toast("Fill in a name, a valid email and a 10-digit phone","bad"); return; }
    apiJ("/api/setting?k=pickup",{value:v}).then(()=>{ if(PU.data) PU.data.contact=v; close(); MC.toast("Pickup contact saved","ok"); renderBoard(); }).catch(e=>MC.toast(errMsg(e),"bad")); };
  box.append(rowOf(save, cancelBtn(close)));
}
function renderPickup(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const l=el("div"); l.append(el("div","order-no","Carrier pickup"), el("div","who","Schedule a driver to pick up today's (or a prepped day's) packages. Nothing is booked until you confirm."));
  const bk=el("button","btn ghost sm","Back to orders"); bk.type="button"; bk.onclick=()=>{ BT.view="list"; renderBoard(); }; head.append(l,bk); c.append(head);
  if(!PU.data){ c.append(el("p","hint","Loading…")); puLoad(); return; }
  if(!PU.day){ PU.day=todayYmd(); }
  if(!PU.eod){ c.append(el("p","hint","Loading packages…")); puLoadDay(); return; }
  // contact
  const ct=PU.data.contact; const cr=el("div","note-box"+(ct&&ct.phone?" ok":"")); cr.style.display="flex"; cr.style.justifyContent="space-between"; cr.style.alignItems="center"; cr.style.gap="10px";
  cr.append(el("span",null, ct&&ct.phone ? "Pickup name: Tia Meehl · "+ct.phone+" · "+ct.email : "Add a pickup contact first (name, email, phone)."));
  const ce=el("button","btn ghost sm",ct&&ct.phone?"Edit":"Add contact"); ce.type="button"; ce.onclick=openPickupContact; cr.append(ce); c.append(cr);
  // day
  const dr=el("div","row"); dr.style.cssText="align-items:center;flex-wrap:wrap;margin-top:12px";
  const di=el("input","bt-sel"); di.type="date"; di.min=todayYmd(); di.max=plusDays(14); di.value=PU.day; di.setAttribute("aria-label","Pickup day");
  di.onchange=()=>{ if(di.value){ PU.day=di.value; PU.carrier=null; PU.ask=null; puLoadDay(); renderBoard(); } };
  dr.append(el("label","lbl","Pickup day"), di); c.append(dr);
  if(PU.eod.err) c.append(el("div","err",PU.eod.err));
  // packages for that ship day, by carrier
  const done=new Set((PU.data.log||[]).filter(p=>!p.cancelled).flatMap(p=>p.ids||[]));
  const labs=(PU.eod.labels||[]).filter(x=>!x.voided && !x.ret && x.label_id);
  const by=new Map(); labs.forEach(x=>{ const k=x.carrier_id||carrierName(x); const e=by.get(k)||{id:x.carrier_id||null, name:carrierName(x), list:[]}; e.list.push(x); by.set(k,e); });
  if(!by.size){ c.append(el("p","hint","No labels with this ship date yet. Buy or prep labels first, then come back.")); }
  else {
    if(!PU.carrier || !by.has(PU.carrier)) PU.carrier=[...by.keys()].find(k=>!/USPS/.test(by.get(k).name)) || [...by.keys()][0];
    const chips=el("div","qchips"); for(const [k,e] of by){ const b=el("button","qchip"+(k===PU.carrier?" on":"")); b.type="button"; b.append(document.createTextNode(e.name)); b.append(el("i",null,String(e.list.length))); b.onclick=()=>{ PU.carrier=k; PU.sel=null; PU.ask=null; renderBoard(); }; chips.append(b); }
    c.append(el("div","qhead","Packages"), chips);
    const e=by.get(PU.carrier);
    if(!PU.sel) PU.sel=new Set(e.list.filter(x=>!done.has(x.label_id)).map(x=>x.label_id));
    const t=el("div","bt-table"); t.style.marginTop="8px";
    e.list.forEach(x=>{ const r=el("label","bt-row"); r.style.gridTemplateColumns="34px 110px 1fr 120px"; const cb=el("input"); cb.type="checkbox"; cb.checked=PU.sel.has(x.label_id);
      cb.onchange=()=>{ cb.checked?PU.sel.add(x.label_id):PU.sel.delete(x.label_id); PU.ask=null; renderBoard(); };
      r.append(cb, el("b",null,"#"+x.order), el("span",null,(x.tracking||"")+" · "+svcTxt(x.service||"")), el("span","bt-sub",done.has(x.label_id)?"already in a pickup":"")); t.append(r); });
    c.append(t);
    // window + notes
    const wr=el("div","row"); wr.style.cssText="align-items:center;flex-wrap:wrap;margin-top:12px";
    const s1=el("input","bt-sel"); s1.type="time"; s1.value=PU.start; s1.onchange=()=>{ PU.start=s1.value; localStorage.setItem("puStart",s1.value); PU.ask=null; };
    const s2=el("input","bt-sel"); s2.type="time"; s2.value=PU.end; s2.onchange=()=>{ PU.end=s2.value; localStorage.setItem("puEnd",s2.value); PU.ask=null; };
    s1.setAttribute("aria-label","Ready from"); s2.setAttribute("aria-label","Ready until");
    wr.append(el("label","lbl","Ready from"), s1, el("label","lbl","until"), s2); c.append(wr);
    const nt=el("input","txt"); nt.placeholder="Where the driver picks up (Bay door if left empty)"; nt.value=PU.notes; nt.style.cssText="width:100%;margin-top:10px;font:500 15px var(--f-body)"; nt.oninput=()=>{ PU.notes=nt.value; }; c.append(nt);
    if(e.id && PU_FEES[e.id]) c.append(el("p","hint",PU_FEES[e.id]));
    const n=PU.sel.size; const can=n && ct && ct.phone && e.id && !PU.busy;
    const key=PU.day+e.id+n+PU.start+PU.end;
    const go=el("button","btn buy", PU.busy==="book"?"Scheduling…": PU.ask===key ? "Tap again to book the "+e.name+" pickup" : "Schedule "+e.name+" pickup · "+n+" package"+(n===1?"":"s")+" · "+fmtDay(PU.day)+" "+PU.start+"–"+PU.end);
    go.type="button"; go.disabled=!can; if(!can) go.classList.add("off");
    go.onclick=async()=>{ if(PU.ask!==key){ PU.ask=key; renderBoard(); setTimeout(()=>{ if(PU.ask===key){ PU.ask=null; renderBoard(); } },6000); return; }
      PU.ask=null; PU.busy="book"; PU.err=""; renderBoard();
      try{ const st=new Date(PU.day+"T"+PU.start), en=new Date(PU.day+"T"+PU.end);
        const r=await apiJ("/api/ship/pickup",{label_ids:[...PU.sel], start:st.toISOString(), end:en.toISOString(), notes:PU.notes.trim(), who:MC.cfg.who||""});
        PU.msg=e.name+" pickup booked for "+(r.booked||PU.sel.size)+" package"+((r.booked||PU.sel.size)===1?"":"s")+(r.confirmation?" · confirmation "+r.confirmation:"")+((r.left&&r.left.length)?". Left out "+r.left.length+" with a different ship-from address ("+[...new Set(r.left.map(x=>x.where||"unknown"))].join(", ")+"): "+r.left.map(x=>"#"+(x.n||x.id)).join(", ")+". Those need their own pickup or a drop-off.":""); MC.toast(PU.msg,"ok"); beep(true); PU.data=null; PU.sel=null; }
      catch(er){ PU.err=errMsg(er); beep(false); }
      PU.busy=""; renderBoard(); };
    c.append(go);
    if(!(ct&&ct.phone)) c.append(el("p","hint","Add the pickup contact above to schedule."));
  }
  if(PU.msg) c.append(el("div","note-box ok",PU.msg));
  if(PU.err) c.append(el("div","err",PU.err));
  // scheduled
  const s=el("div","card"); v.append(s); s.append(el("div","order-no sm","Scheduled pickups"));
  if(PU.data.err) s.append(el("p","hint","Couldn't read pickups from ShipStation: "+PU.data.err));
  const list=(PU.data.pickups||[]);
  if(!list.length) s.append(el("p","hint","None yet."));
  list.forEach(p=>{ const r=el("div","bt-lab"); r.style.gridTemplateColumns="80px 1fr 1fr auto"; if(p.cancelled) r.classList.add("void");
    const w=(p.windows||[])[0]||{}; const ws=w.start_at?new Date(w.start_at):null, we=w.end_at?new Date(w.end_at):null;
    r.append(el("b",null,CARRIER_NAMES[p.carrier_id]||p.carrier_id||""), el("span",null, ws?ws.toLocaleDateString(undefined,{weekday:"short",month:"numeric",day:"numeric"})+" "+ws.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"})+(we?"–"+we.toLocaleTimeString([], {hour:"numeric",minute:"2-digit"}):""):""),
      el("span",null,(p.confirmation?"Conf. "+p.confirmation:"")+(p.labels?" · "+p.labels+" pkg":"")+(p.cancelled?" · cancelled":"")));
    const a=el("span");
    if(!p.cancelled && (!we || we>new Date())){ const k="x"+p.pickup_id; const b=el("button","btn ghost sm",PU.ask===k?"Tap again to cancel":"Cancel pickup"); b.type="button"; b.disabled=!!PU.busy;
      b.onclick=async()=>{ if(PU.ask!==k){ PU.ask=k; renderBoard(); setTimeout(()=>{ if(PU.ask===k){ PU.ask=null; renderBoard(); } },5000); return; }
        PU.ask=null; PU.busy="cancel"; renderBoard();
        try{ await apiJ("/api/ship/pickup/cancel",{pickup_id:p.pickup_id}); MC.toast("Pickup cancelled","ok"); PU.data=null; }catch(er){ PU.err=errMsg(er); }
        PU.busy=""; renderBoard(); };
      a.append(b); }
    r.append(a); s.append(r); });
  const rf=el("button","btn ghost sm","Refresh"); rf.type="button"; rf.style.marginTop="8px"; rf.onclick=()=>{ PU.data=null; PU.eod=null; PU.msg=""; renderBoard(); }; s.append(rf);
}
// views + header tab
const _renderBoard3=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const tp=$("tabPickup"); if(tp){ tp.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="pickup")); $("tabBatch").setAttribute("aria-pressed", String(mode==="batch" && BT.view!=="pickup")); }
  if(BT.view==="pickup"){ v.textContent=""; return renderPickup(v); }
  _renderBoard3();
  if(BT.view==="list"){ const qs=v.querySelector(".bt-quick"); if(qs){ const b=el("button","btn ghost sm","Carrier pickup"); b.type="button"; b.onclick=()=>{ BT.view="pickup"; renderBoard(); }; qs.append(b); } }
};
(function(){ const tb=$("tabBatch"); if(!tb || $("tabPickup")) return;
  const b=el("button",null,"Pickups"); b.id="tabPickup"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="Schedule a carrier pickup";
  b.onclick=()=>{ BT.view="pickup"; PU.data=null; PU.eod=null; PU.msg=""; setMode("batch"); };
  tb.after(b);
  tb.onclick=()=>{ if(BT.view==="pickup") BT.view="list"; setMode("batch"); };
})();
const _setMode3=setMode;
setMode=function(m){ if(m!=="batch" && $("tabPickup")) $("tabPickup").setAttribute("aria-pressed","false"); return _setMode3(m); };
(function(){ const s=document.createElement("style"); s.textContent=".sd-ctl{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}.bt-bar .sd-ctl{margin-top:0}.sd-ctl .bt-sel{font:600 15px var(--f-mono)}.bt-b .bt-row>div:last-child{display:grid;gap:6px;align-content:start}.bt-b .bt-row{grid-template-columns:34px 120px minmax(200px,1.3fr) minmax(200px,1.4fr) 90px 140px}"; document.head.append(s); })();
// ----- international shipping invoice status (notes written by the invoice checkup in ShipStation internal notes) -----
function invState(x){
  const n=String(x.internal||"");
  const m=(re)=>{ const r=n.match(re); return r?r:null; };
  let r;
  if((r=m(/INTL\s+INVOICE\s+PAID\s*([0-9/]*)/i)) || (r=m(/\b(?:shipping\s+)?invoice\s+paid\s*([0-9/]*)/i)) || (r=m(/^\s*paid\b\s*([0-9/]*)/i))) return {k:"paid", short:"Invoice paid", long:"shipping invoice paid"+(r[1]?" "+r[1]:"")};
  if((r=m(/INTL\s+INVOICE\s+SENT\s*([0-9/]*)\s*(\$[0-9.,]+)?/i)) || (r=m(/\b(?:shipping\s+)?invoice\s+sent\s*([0-9/]*)\s*(\$[0-9.,]+)?/i)) || (r=m(/^\s*sent\b\s*([0-9/]*)/i))) return {k:"sent", short:"Invoice sent, unpaid", long:"shipping invoice sent"+(r[1]?" "+r[1]:"")+(r[2]?" ("+r[2]+")":"")+", not paid yet"};
  if((r=m(/INTL\s+INVOICE\s+DRAFT\s*([0-9/]*)/i))) return {k:"draft", short:"Invoice draft", long:"shipping invoice drafted"+(r[1]?" "+r[1]:"")+", waiting on Patrick to send"};
  return {k:"none", short:"No invoice yet", long:"no shipping invoice yet"};
}
function invTag(x){ const s=invState(x); return el("span","tag "+(s.k==="paid"?"ok":s.k==="none"?"bad":"warn"), "Intl · "+s.short); }
// unpaid international orders: block Get rates / Buy (even without a ShipStation hold) until "Ship it anyway"
const _renderShip4=renderShip;
renderShip=function(){
  _renderShip4();
  const c=document.querySelector("#shipView .card.ship"); if(!c || !SH || SH.label || SH.intlOk) return;
  const info=SH.info; if(!info || !info.international || info.hold) return;
  const iv=invState(info); if(iv.k==="paid") return;
  const btns=[...c.querySelectorAll("button")].filter(b=>/^Get(ting)? rates|^Buy label/.test(b.textContent.trim()));
  if(!btns.length) return;
  btns.forEach(b=>{ b.disabled=true; b.classList.add("off"); });
  const w=el("div","err"); w.append(el("div",null,"International: "+iv.long+". Wait for the shipping invoice to be paid before shipping."));
  const a=el("button","btn ghost sm","Ship it anyway"); a.type="button"; a.style.marginTop="8px"; a.onclick=()=>{ SH.intlOk=true; renderShip(); }; w.append(a);
  c.insertBefore(w, c.children[1]||null);
};
