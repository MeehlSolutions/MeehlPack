/* ---------- Phase 9: prefer UPS when close, Orders settings menu, Analytics tab ---------- */
// ===== Prefer UPS =====
const prefDefaults = () => ({preferUps:true, upsDollars:"1.00", upsPct:"", upsSlower:"1"});
pickRate=function(rates){
  if(!rates || !rates.length) return null;
  rates.forEach(r=>{ delete r.prefNote; });
  const md=parseInt(RULES.maxDays,10);
  const ok=rates.filter(r=>RULES[famOf(r)]!==false && (!(md>0) || !r.days || r.days<=md));
  const pool=(ok.length?ok:rates).slice().sort((a,b)=>a.amount-b.amount); let c=pool[0];
  // pennies apart: take the one that arrives days sooner (e.g. UPS Ground Saver 12 days vs Ground Advantage 5 days for 1¢)
  if(c.days){ const f=pool.filter(r=>r.days && r.amount-c.amount<=0.25+1e-9 && c.days-r.days>=2).sort((a,b)=>a.days-b.days||a.amount-b.amount)[0]; if(f){ if(f.amount>c.amount) f.prefNote="Faster for +"+money2(f.amount-c.amount); c=f; } }
  const R=Object.assign(prefDefaults(), RULES);
  if(R.preferUps && famOf(c)!=="ups"){
    const sl=parseInt(R.upsSlower,10); const slowOk=r=>!(sl>=0) || !r.days || !c.days || r.days-c.days<=sl;
    const u=pool.find(r=>famOf(r)==="ups" && slowOk(r));
    if(u){ const diff=u.amount-c.amount; const dl=parseFloat(R.upsDollars), pc=parseFloat(R.upsPct);
      if((dl>=0 && diff<=dl+1e-9) || (pc>0 && c.amount>0 && diff/c.amount*100<=pc+1e-9)){ u.prefNote="UPS preferred (+"+money2(diff)+")"; return u; } }
  }
  return c;
};
openRules=function(){
  const {box,close}=modal("Shipping rules", 560);
  const R=Object.assign(prefDefaults(), RULES);
  const md=el("input","txt"); md.type="number"; md.min="0"; md.placeholder="Any"; md.value=R.maxDays||""; md.style.maxWidth="140px"; md.style.font="600 16px var(--f-mono)";
  const cks={}; const cw=el("div","bt-quick");
  [["usps","USPS"],["ups","UPS"],["fedex","FedEx"]].forEach(([k,t])=>{ const l=el("label","bt-chk"); const c=el("input"); c.type="checkbox"; c.checked=R[k]!==false; cks[k]=c; l.append(c, el("span",null,t)); cw.append(l); });
  const pu=el("label","bt-chk"); const puc=el("input"); puc.type="checkbox"; puc.checked=!!R.preferUps; pu.append(puc, el("span",null,"Prefer UPS when it's close to the cheapest"));
  const num=(v,ph)=>{ const i=el("input","txt"); i.type="number"; i.min="0"; i.step="0.01"; i.value=v||""; i.placeholder=ph; i.style.cssText="max-width:110px;font:600 16px var(--f-mono)"; return i; };
  const ud=num(R.upsDollars,"$"), up=num(R.upsPct,"%");
  const pr=el("div","row"); pr.style.cssText="align-items:center;flex-wrap:wrap;gap:8px"; pr.append(el("span",null,"Within $"), ud, el("span",null,"or within"), up, el("span",null,"% of the cheapest"));
  const us=num(R.upsSlower,"days"); us.step="1"; const pr2=el("div","row"); pr2.style.cssText="align-items:center;flex-wrap:wrap;gap:8px;margin-top:6px"; pr2.append(el("span",null,"…and arrives no more than"), us, el("span",null,"business day(s) later"));
  const so=el("select","bt-sel"); [["0","Today"],["1","Next business day (24 h)"],["2","2 business days out (48 h)"],["3","3 business days out"]].forEach(([v2,t])=>so.append(new Option(t,v2))); so.value=String(R.shipOffset||0); so.style.maxWidth="320px";
  const save=el("button","btn","Save"); save.type="button";
  save.onclick=()=>{ RULES={maxDays:md.value.trim(), usps:cks.usps.checked, ups:cks.ups.checked, fedex:cks.fedex.checked, shipOffset:+so.value||0, preferUps:puc.checked, upsDollars:ud.value.trim(), upsPct:up.value.trim(), upsSlower:us.value.trim()};
    if(typeof SHIPDATE!=="undefined") SHIPDATE.d=null; store.set("shipRules",JSON.stringify(RULES)); apiJ("/api/setting?k=rules",{value:RULES}).catch(()=>{}); close(); MC.toast("Shipping rules saved","ok"); if(mode==="batch") renderBoard(); };
  box.append(el("p","hint","The station picks the cheapest rate that fits these rules (or UPS when it's close, if ticked). You can still pick another rate by hand. PO Box addresses always get USPS only."),
    lblEl("Arrives within (days)"), md, lblEl("Carriers allowed"), cw, lblEl("UPS preference"), pu, pr, pr2,
    el("p","hint","Example: USPS $8.10 and UPS $8.90 with “within $1.00” picks UPS. Leave a box empty to skip that test."),
    lblEl("Default ship date for new labels"), so,
    el("p","hint","Weekends are skipped. You can still change the date on the Pack screen or in a batch before getting rates."), rowOf(save, cancelBtn(close)));
};

// ===== Orders settings menu =====
const SETUP_BTNS=[["Shipping rules…","Cheapest rate rules, allowed carriers, UPS preference, default ship date"],["Pre-boxed products…","Box and weight for products that are already boxed (batch ship)"],
  ["Customs…","Descriptions, HS codes and origin for international customs forms"],["Insurance / signature…","When to add insurance or require a signature"],
  ["Email settings…","Sender, reply-to and copy for customer emails, plus the sent log"],["Keys (?)","Keyboard shortcuts"]];
function openOrdersSettings(btns){
  const m=modal("Orders settings", 560);
  SETUP_BTNS.forEach(([t,d])=>{ const b=btns.get(t); if(!b) return;
    const row=el("button","btn ghost"); row.type="button"; row.style.cssText="width:100%;justify-content:flex-start;text-align:left;display:grid;gap:2px;margin-top:6px";
    row.append(el("b",null,t.replace(/…$/,"")), el("span","bt-sub",d)); row.onclick=()=>{ m.close(); b.onclick&&b.onclick(); }; m.box.append(row); });
  m.box.append(rowOf(cancelBtn(m.close)));
}

// ===== Analytics =====
const AN={range:store.get("anRange")||"30", data:null, key:"", loading:false, err:"", step:0, stepping:false, tab:"over"};
const CARR={ups:"UPS", usps:"USPS", stamps_com:"USPS", fedex:"FedEx", dhl_express:"DHL"};
const carrName = x => CARR[x.car] || (/ups/i.test(x.svc)?"UPS":/usps/i.test(x.svc)?"USPS":/fedex/i.test(x.svc)?"FedEx":(x.car||"Other").toUpperCase());
function anYmd(d){ return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0"); }
function anRange(k){ const t=new Date(); const today=anYmd(t);
  if(k==="month") return [today.slice(0,8)+"01", today];
  if(k==="last"){ const a=new Date(t.getFullYear(), t.getMonth()-1, 1), b=new Date(t.getFullYear(), t.getMonth(), 0); return [anYmd(a), anYmd(b)]; }
  if(k==="ytd") return [today.slice(0,4)+"-01-01", today];
  const n=+k||30; const a=new Date(t); a.setDate(a.getDate()-(n-1)); return [anYmd(a), today]; }
function bizBetween(a, b){ if(!a||!b) return null; let d=new Date(a+"T12:00:00"), e=new Date(b+"T12:00:00"), n=0; if(e<d) return 0; for(let i=0;i<60 && d<e;i++){ d.setDate(d.getDate()+1); if(d.getDay()!==0&&d.getDay()!==6) n++; } return n; }
async function anLoad(force){
  const [f,t]=anRange(AN.range); const key=f+"|"+t; if(!force && AN.key===key && AN.data) return;
  AN.loading=true; AN.err=""; if(BT.view==="analytics") renderBoard();
  try{ AN.data=await apiJ("/api/ship/analytics?from="+f+"&to="+t); AN.key=key; }catch(e){ AN.err=errMsg(e); }
  AN.loading=false; if(BT.view==="analytics") renderBoard();
  const s=AN.data&&AN.data.state; if((!s || !s.ldone || !s.sdone) && !AN.stepping) anCatchUp();
}
async function anCatchUp(){
  AN.stepping=true;
  for(let i=0;i<80 && BT.view==="analytics" && mode==="batch";i++){
    try{ const r=await apiJ("/api/ship/anastep"); AN.step++; if(r.error){ AN.err=r.error; break; }
      if(i%3===2 || (r.ldone&&r.sdone)){ AN.key=""; await anLoad(true); }
      if(r.ldone && r.sdone) break; }catch(e){ AN.err=errMsg(e); break; }
  }
  AN.stepping=false; if(BT.view==="analytics") renderBoard();
}
function anCompute(D){
  const ships=D.ships||{}; const L=D.labels||[];
  const PK=D.pkg||{}; const S={pkg:0, pkgN:0, labels:0, voids:0, voidAmt:0, spend:0, ins:0, prod:0, charged:0, dom:{charged:0, cost:0, n:0}, intl:{cost:0,n:0}, free:{cost:0,n:0}, ret:{cost:0,n:0}, byDay:{}, carriers:{}, losses:[], orders:0};
  // ShipStation puts an order's money on one of its boxes and $0 on the rest: judge each order as a whole
  const oKey=(sh,sid)=>sh&&sh.n?sh.n+"|"+(sh.nm||""):"s:"+sid; const oPaid={};
  for(const [sid,sh] of Object.entries(ships).concat(Object.entries(D.rest||{}))){ if(!sh) continue; const k=oKey(sh,sid); const o=oPaid[k]||(oPaid[k]={p:0, any:false, seen:new Set()});
    if(sh.s>0||sh.p>0||sh.a>0) o.any=true; const m=(sh.a||0)+"|"+(sh.p||0)+"|"+(sh.tx||0); if(sh.a>0&&o.seen.has(m)) continue; o.seen.add(m); o.p+=sh.p||0; }
  const byOrd={}, seenSid=new Set();
  for(const x of L){
    if(x.v){ S.voids++; S.voidAmt+=x.c+x.ins; continue; }
    const cost=(x.c||0)+(x.ins||0); S.labels++; if(PK[x.id]){ S.pkg+=PK[x.id]; S.pkgN++; } S.spend+=cost; S.ins+=x.ins||0;
    const sh=x.sid?ships[x.sid]:null;
    const kind = x.ret ? "ret" : sh && sh.cc && sh.cc!=="US" ? "intl" : sh && (/^R\d/.test(String(sh.n)) || !oPaid[oKey(sh,x.sid)].any) ? "free" : "dom";
    if(kind!=="dom"){ S[kind].cost+=cost; S[kind].n++; }
    const day=S.byDay[x.d]||(S.byDay[x.d]={spend:0, charged:0, n:0}); day.spend+=cost; day.n++;
    if(x.sid && !x.ret){ const k=oKey(sh,x.sid); const o=byOrd[k]||(byOrd[k]={sh, k, cost:0, labs:[], kind, d:x.d, p:0, s:0, seen:new Set()}); o.cost+=cost; o.labs.push(x);
      if(sh && !seenSid.has(x.sid)){ seenSid.add(x.sid); o.s+=sh.s||0; const m=(sh.a||0)+"|"+(sh.p||0)+"|"+(sh.tx||0); if(!(sh.a>0&&o.seen.has(m))){ o.seen.add(m); o.p+=sh.p||0; day.charged+=sh.p||0; } } }
    const cn=carrName(x); const C=S.carriers[cn]||(S.carriers[cn]={n:0, spend:0, svc:{}}); C.n++; C.spend+=cost;
    const V=C.svc[x.svc]||(C.svc[x.svc]={n:0, spend:0, transit:[], ontime:0, withEst:0, pb:0, deliv:0}); V.n++; V.spend+=cost;
    for(const T of [C, V]){ if(!T.transit) Object.assign(T,{transit:[], ontime:0, withEst:0, pb:0, deliv:0});
      if(x.dd && !x.ret && kind!=="intl"){ T.deliv++; const b=bizBetween(x.sd||x.d, x.dd); if(b!=null) T.transit.push(b); if(x.ed){ T.withEst++; if(x.dd<=x.ed) T.ontime++; } }
      if(x.pb) T.pb++; }
  }
  for(const o of Object.values(byOrd)){ S.orders++; const sh=o.sh; if(!sh) continue;
    S.prod+=o.s; S.charged+=o.p;   // money of the boxes shipped in this range, so ranges still add up
    if(o.kind==="dom"){ S.dom.charged+=o.p; S.dom.cost+=o.cost; S.dom.n++; const paid=oPaid[o.k].p, loss=o.cost-paid; if(loss>0.5) S.losses.push({n:sh.n, nm:sh.nm, paid, cost:o.cost, loss, svc:o.labs.map(l=>svcTxt(l.svc)).join(", "), d:o.d}); } }
  S.losses.sort((a,b)=>b.loss-a.loss);
  return S;
}
const avg = a => a.length ? a.reduce((x,y)=>x+y,0)/a.length : null;
const pctl = (a,p) => { if(!a.length) return null; const s=a.slice().sort((x,y)=>x-y); return s[Math.min(s.length-1, Math.floor(p*s.length))]; };
function anTile(k, v, sub, cls){ const t=el("div","eod-tile"+(cls?" "+cls:"")); t.append(el("div","k",k), el("div","v",v)); if(sub) t.append(el("div","bt-sub",sub)); return t; }
function anChart(S, f, t){
  // one series (label spend) per day, or per week for long ranges; hover shows charged + count
  const days=[]; for(let d=new Date(f+"T12:00:00"); anYmd(d)<=t; d.setDate(d.getDate()+1)) days.push(anYmd(d));
  const week=days.length>62; const buckets=[];
  if(week){ for(let i=0;i<days.length;i+=7){ const ds=days.slice(i,i+7); const b={lab:"Week of "+ds[0].slice(5).replace("-","/"), spend:0, charged:0, n:0}; ds.forEach(d=>{ const x=S.byDay[d]; if(x){ b.spend+=x.spend; b.charged+=x.charged; b.n+=x.n; } }); buckets.push(b); } }
  else days.forEach(d=>{ const x=S.byDay[d]||{spend:0,charged:0,n:0}; buckets.push({lab:new Date(d+"T12:00:00").toLocaleDateString(undefined,{weekday:"short",month:"numeric",day:"numeric"}), spend:x.spend, charged:x.charged, n:x.n}); });
  const max=Math.max(1, ...buckets.map(b=>b.spend)); const W=Math.max(320, buckets.length*14), H=160, bw=Math.max(4, W/buckets.length-3);
  const wrap=el("div","an-chart"); const ns="http://www.w3.org/2000/svg"; const svg=document.createElementNS(ns,"svg"); svg.setAttribute("viewBox","0 0 "+W+" "+(H+18)); svg.setAttribute("preserveAspectRatio","none"); svg.setAttribute("role","img"); svg.setAttribute("aria-label","Label spend per "+(week?"week":"day"));
  [0.5,1].forEach(g=>{ const ln=document.createElementNS(ns,"line"); ln.setAttribute("x1",0); ln.setAttribute("x2",W); ln.setAttribute("y1",H-H*g); ln.setAttribute("y2",H-H*g); ln.setAttribute("class","an-grid"); svg.append(ln); });
  const tip=el("div","an-tip"); tip.hidden=true;
  buckets.forEach((b,i)=>{ const h=b.spend/max*(H-6); const x=i*(W/buckets.length)+1.5;
    const hit=document.createElementNS(ns,"rect"); hit.setAttribute("x",x-1); hit.setAttribute("y",0); hit.setAttribute("width",bw+2); hit.setAttribute("height",H); hit.setAttribute("fill","transparent");
    const r=document.createElementNS(ns,"rect"); r.setAttribute("x",x); r.setAttribute("y",H-h); r.setAttribute("width",bw); r.setAttribute("height",Math.max(0,h)); r.setAttribute("rx",Math.min(4,bw/2)); r.setAttribute("class","an-bar");
    const show=e=>{ tip.hidden=false; tip.textContent=b.lab+" · "+b.n+" label"+(b.n===1?"":"s")+" · spent "+money2(b.spend)+" · customers paid "+money2(b.charged); const rc=wrap.getBoundingClientRect(); tip.style.left=Math.min(rc.width-240, Math.max(0, e.clientX-rc.left-120))+"px"; r.classList.add("on"); };
    hit.addEventListener("mousemove",show); hit.addEventListener("mouseleave",()=>{ tip.hidden=true; r.classList.remove("on"); });
    svg.append(r, hit); });
  const ax=el("div","an-ax"); ax.append(el("span",null,buckets[0]?buckets[0].lab:""), el("span",null,"max "+money2(max)), el("span",null,buckets.length?buckets[buckets.length-1].lab:""));
  wrap.append(svg, tip, ax); return wrap;
}
function anCsv(D){
  const q=v=>'"'+String(v==null?"":v).replace(/"/g,'""')+'"'; const ships=D.ships||{};
  const rows=[["Label date","Ship date","Order","Customer","Country","Carrier","Service","Label cost","Insurance","Voided","Return","Customer paid shipping","Order product total","Delivered","Carrier estimate","Tracking"].map(q).join(",")];
  for(const x of D.labels||[]){ const s=ships[x.sid]||{}; rows.push([x.d,x.sd,s.n,s.nm,s.cc,carrName(x),svcTxt(x.svc),x.c,x.ins,x.v?"yes":"",x.ret?"yes":"",s.p,s.s,x.dd,x.ed,x.trk].map(q).join(",")); }
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([rows.join("\r\n")],{type:"text/csv"})); a.download="meehl-shipping-"+AN.key.replace("|","-to-")+".csv"; document.body.append(a); a.click(); a.remove();
}
function renderAnalytics(v){
  const c=el("div","card");
  const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no","Shipping analytics"), el("div","who","Labels bought through ShipStation, what customers paid for shipping, and how each carrier performs. International shipping is invoiced separately, so it's shown on its own line."));
  const hr=el("div","row"); const ex=el("button","btn ghost sm","Export CSV"); ex.type="button"; ex.disabled=!AN.data; ex.onclick=()=>AN.data&&anCsv(AN.data);
  const rf=el("button","btn ghost sm","Refresh"); rf.type="button"; rf.onclick=()=>{ AN.key=""; anLoad(true); }; hr.append(ex, rf); head.append(hl, hr); c.append(head);
  const chips=el("div","qchips"); [["7","7 days"],["30","30 days"],["90","90 days"],["month","This month"],["last","Last month"],["ytd","This year"]].forEach(([k,t])=>{ const b=el("button","qchip"+(AN.range===k?" on":""),t); b.type="button"; b.onclick=()=>{ AN.range=k; store.set("anRange",k); AN.data=null; anLoad(); renderBoard(); }; chips.append(b); });
  c.append(chips);
  const st=AN.data&&AN.data.state;
  if(AN.err) c.append(el("div","err",AN.err));
  if(!st || !st.ldone || !st.sdone) c.append(el("div","note-box", "Collecting shipping history from ShipStation (labels so far through "+(st&&st.lcur?new Date(st.lcur).toLocaleDateString():"…")+"). Numbers fill in as it goes. This only happens once; after that it keeps itself up to date in the background."));
  if(!AN.data){ c.append(el("p","hint", AN.loading?"Loading…":"No data yet.")); v.append(c); if(!AN.loading) anLoad(); return; }
  const [f,t]=anRange(AN.range); const S=anCompute(AN.data);
  const pl=S.dom.charged-S.dom.cost;
  const tiles=el("div","eod-tiles");
  tiles.append(anTile("Labels", String(S.labels), S.orders+" orders · "+S.voids+" voided"),
    anTile("Product sales", money2(S.prod), "orders shipped in this range"),
    anTile("Shipping charged", money2(S.charged), "what customers paid for shipping"),
    anTile("Label spend", money2(S.spend), (S.ins?"incl. "+money2(S.ins)+" insurance · ":"")+"avg "+money2(S.labels?S.spend/S.labels:0)),
    anTile("Domestic shipping profit", (pl<0?"−":"")+money2(Math.abs(pl)), S.dom.n+" orders: paid "+money2(S.dom.charged)+" − labels "+money2(S.dom.cost), pl<0?"bad":""),
    anTile("International labels", money2(S.intl.cost), S.intl.n+" labels (shipping invoiced separately)"),
    anTile("Reships, warranty, $0", money2(S.free.cost+S.ret.cost), (S.free.n+S.ret.n)+" labels incl. "+S.ret.n+" return labels"),
    anTile("Voided (refunds)", money2(S.voidAmt), S.voids+" labels"),
    anTile("Packaging used", money2(S.pkg), S.pkgN?S.pkgN+" labels with costs set (Stock > Packaging)":"Set costs in Stock > Packaging"));
  c.append(tiles);
  c.append(el("div","qhead","Label spend per "+(f && (new Date(t)-new Date(f))/86400000>62?"week":"day")+" (hover a bar)"), anChart(S, f, t));
  // carriers
  c.append(el("div","qhead","Carrier performance (domestic deliveries)"));
  const ct=el("div","bt-table an-t"); const h=el("div","bt-row bt-h"); ["Carrier / service","Labels","Spend","Avg cost","Avg transit","90% within","On time","Problems"].forEach(s=>h.append(el("span",null,s))); ct.append(h);
  const fmtT=T=>{ const a=avg(T.transit); return a==null?"–":a.toFixed(1)+" days"; };
  const ot=T=>T.withEst?Math.round(T.ontime/T.withEst*100)+"%":"–";
  Object.entries(S.carriers).sort((a,b)=>b[1].spend-a[1].spend).forEach(([cn,C])=>{
    const r=el("div","bt-row an-car"); r.append(el("b",null,cn), el("span",null,String(C.n)), el("span",null,money2(C.spend)), el("span",null,money2(C.spend/C.n)), el("span",null,fmtT(C)), el("span",null,pctl(C.transit,.9)==null?"–":pctl(C.transit,.9)+" days"), el("span",C.withEst&&C.ontime/C.withEst<.85?"neg":null,ot(C)), el("span",C.pb?"neg":null,String(C.pb||0))); ct.append(r);
    Object.entries(C.svc).sort((a,b)=>b[1].n-a[1].n).forEach(([sv,V])=>{ const q=el("div","bt-row"); q.append(el("span","bt-sub","  "+svcTxt(sv)), el("span",null,String(V.n)), el("span",null,money2(V.spend)), el("span",null,money2(V.spend/V.n)), el("span",null,fmtT(V)), el("span",null,pctl(V.transit,.9)==null?"–":pctl(V.transit,.9)+" days"), el("span",null,ot(V)), el("span",null,String(V.pb||0))); ct.append(q); });
  });
  if(!Object.keys(S.carriers).length) ct.append(el("p","hint","No labels in this range."));
  c.append(ct, el("p","hint","Transit = business days from ship date to delivery. On time = delivered by the carrier's estimated date. Delivery dates are checked in the background, so recent labels fill in over a day or two."));
  // losses
  c.append(el("div","qhead","Orders where the label cost more than the customer paid ("+S.losses.length+")"));
  if(!S.losses.length) c.append(el("p","hint","None in this range. 🎉"));
  else { const lt=el("div","bt-table an-l"); const lh=el("div","bt-row bt-h"); ["Order","Customer","Date","Service","Paid","Label","Loss"].forEach(s=>lh.append(el("span",null,s))); lt.append(lh);
    S.losses.slice(0,50).forEach(o=>{ const r=el("div","bt-row"); r.append(el("b",null,"#"+o.n), el("span",null,o.nm||""), el("span",null,o.d.slice(5).replace("-","/")), el("span","bt-sub",o.svc), el("span",null,money2(o.paid)), el("span",null,money2(o.cost)), el("span","neg","−"+money2(o.loss))); lt.append(r); });
    c.append(lt); if(S.losses.length>50) c.append(el("p","hint","Showing the 50 biggest. Export CSV for all.")); }
  v.append(c);
}

// ===== wiring =====
const _renderBoard9=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const ta=$("tabAnalytics"); if(ta) ta.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="analytics"));
  if(BT.view==="analytics"){
    ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); });
    v.textContent=""; return renderAnalytics(v);
  }
  _renderBoard9();
  if(BT.view==="list"){ const more=v.querySelector(".g-more"); if(more && !more.querySelector(".ord-set")){
    const btns=new Map();
    [...more.querySelectorAll("button")].forEach(b=>{ const t=b.textContent.trim(); if(SETUP_BTNS.some(s=>s[0]===t)){ btns.set(t,b); b.remove(); } else if(t==="Backorders") b.remove(); });
    const sb=el("button","btn ghost sm ord-set","⚙ Orders settings"); sb.type="button"; sb.title="Shipping rules, pre-boxed products, customs, insurance, email"; sb.onclick=()=>openOrdersSettings(btns);
    const lbl=more.querySelector(".bt-sub"); if(lbl) lbl.after(sb); else more.prepend(sb);
    const an=el("button","btn ghost sm","Analytics"); an.type="button"; an.onclick=()=>{ BT.view="analytics"; anLoad(); renderBoard(); }; more.append(an); } }
};
(function(){
  const after=$("tabBarcodes")||$("tabBackorders")||$("tabBatch"); if(!after || $("tabAnalytics")) return;
  const b=el("button",null,"Analytics"); b.id="tabAnalytics"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="Shipping income, costs and carrier performance";
  b.onclick=()=>{ BT.view="analytics"; setMode("batch"); anLoad(); };
  after.after(b);
  const tb=$("tabBatch"); const old=tb.onclick; tb.onclick=()=>{ if(BT.view==="analytics") BT.view="list"; old(); };
})();
const _setMode9=setMode;
setMode=function(m){ if(m!=="batch"){ const e=$("tabAnalytics"); if(e) e.setAttribute("aria-pressed","false"); } return _setMode9(m); };
(function(){ const s=document.createElement("style"); s.textContent=
  ".an-t .bt-row{grid-template-columns:minmax(170px,1.6fr) 70px 100px 90px 100px 100px 80px 80px;cursor:default}.an-t .an-car{background:var(--surface-2);font-weight:600}"+
  ".an-l .bt-row{grid-template-columns:80px minmax(130px,1fr) 60px minmax(160px,1.2fr) 80px 80px 80px;cursor:default}.neg{color:var(--bad);font-weight:700}"+
  ".an-chart{position:relative;margin:6px 0 4px;overflow-x:auto}.an-chart svg{width:100%;height:180px;display:block}.an-bar{fill:var(--brand)}.an-bar.on{fill:var(--charcoal)}.an-grid{stroke:var(--line);stroke-width:1}"+
  ".an-tip{position:absolute;top:0;width:240px;background:var(--surface);border:1px solid var(--line);border-radius:8px;padding:6px 8px;font-size:12.5px;box-shadow:0 4px 14px rgba(0,0,0,.12);pointer-events:none}"+
  ".an-ax{display:flex;justify-content:space-between;font:500 11.5px var(--f-mono);color:var(--muted)}"+
  "@media (max-width:900px){.an-t .bt-row,.an-l .bt-row{grid-template-columns:1fr 1fr 1fr}}";
  document.head.append(s); })();

// ===== Pack tab hidden (Orders + side panel replace it); localStorage packTab=1 brings it back =====
(function(){
  const st=document.createElement("style"); st.textContent=".bt-apply{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:10px 0;padding:10px;border:1px dashed var(--line);border-radius:10px}.bt-oz.need{outline:2px solid var(--warn)}.bt-boxes .btn.sm{min-height:30px;padding:4px 8px}"; document.head.append(st);
  if(store.get("packTab")==="1") return;
  const tp=$("tabPick"); if(tp) tp.style.display="none";
  document.body.classList.add("nopack");
  const s2=document.createElement("style"); s2.textContent="body.nopack .g-drawer .g-dh button[title=open-pack]{display:none}"; document.head.append(s2);
  setTimeout(()=>{ if(mode==="pick" && (!order || order.example)){ BT.view="list"; $("tabBatch").click(); } }, 0);
})();
