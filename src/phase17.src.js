/* ---------- Phase 17 (Dec 18): Team: schedule, availability, time off, swaps, closed days, announcements ----------
   Server: /api/x/team (GET all) and /api/x/team/{avail,shift,off,swap,closed,news,cfg}. Anyone can see it; Leads
   build the schedule and approve time off and swaps; Admin sets team settings. Clock in/out stays in QuickBooks. */
const TM={data:null, busy:false, err:"", sub:store.get("tmSub")||"me", week:null, offF:"pending"};
const TM_KIND={vacation:["Vacation","ok"], sick:["Sick","bad"], personal:["Personal","warn"], unpaid:["Unpaid","warn"]};
const TM_ST={pending:["Waiting for OK","warn"], approved:["Approved","ok"], denied:["Denied","bad"], cancelled:["Cancelled",""], open:["Up for grabs","warn"], taken:["Taken, needs OK","warn"]};
const TM_DOW=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
const tmDay=(d,n)=>{ const x=new Date(d+"T12:00:00Z"); x.setUTCDate(x.getUTCDate()+n); return x.toISOString().slice(0,10); };
const tmDow=d=>new Date(d+"T12:00:00Z").getUTCDay();
const tmMon=d=>tmDay(d, -((tmDow(d)+6)%7));
const tmFd=(d,o)=>new Date(d+"T12:00:00Z").toLocaleDateString(undefined,Object.assign({timeZone:"UTC"},o||{weekday:"short",month:"numeric",day:"numeric"}));
const tmT=t=>{ if(!t) return ""; let [h,m]=t.split(":").map(Number); const ap=h>=12?"p":"a"; h=h%12||12; return h+(m?":"+String(m).padStart(2,"0"):"")+ap; };
const tmHrs=(a,b)=>{ const f=t=>{ const [h,m]=t.split(":").map(Number); return h*60+m; }; return Math.max(0,(f(b)-f(a))/60); };
const tmMe=()=>TM.data&&TM.data.me||{};
const tmLead=()=>isAtLeast("lead");
const tmName=id=>((TM.data&&TM.data.people||[]).find(p=>p.id===id)||{}).name||"Someone";
const tmToday=()=>TM.data&&TM.data.today||new Date().toISOString().slice(0,10);
function tmOffOn(uid,d,st){ return (TM.data.team.off||[]).find(o=>o.uid===uid && o.from<=d && o.to>=d && (st?o.st===st:/pending|approved/.test(o.st))); }
const tmClosed=d=>(TM.data.team.closed||[]).find(c=>c.date===d);
const tmShifts=d=>(TM.data.team.shifts[d]||[]).slice().sort((a,b)=>a.from<b.from?-1:a.from>b.from?1:tmName(a.uid).localeCompare(tmName(b.uid)));
async function tmLoad(){ if(TM.busy) return; TM.busy=true; try{ TM.data=await apiJ("/api/x/team"); TM.err=""; }catch(e){ TM.err=errMsg(e); } TM.busy=false; if(BT.view==="team") renderBoard(); tmBadge(); }
async function tmPost(path, body, okMsg){ try{ TM.data=await apiJ("/api/x/team"+path, body); if(okMsg) MC.toast(okMsg,"ok"); renderBoard(); tmBadge(); return TM.data; }catch(e){ MC.toast(errMsg(e),"bad"); return null; } }
// people who are only the main PIN aren't scheduled unless they have shifts
const tmPeople=()=>(TM.data.people||[]).filter(p=>!p.owner || Object.values(TM.data.team.shifts).some(L=>L.some(s=>s.uid===p.id)) || TM.data.team.avail[p.id]);
function tmTodo(){ if(!TM.data) return 0; const t=TM.data.team; return (t.off||[]).filter(o=>o.st==="pending").length + (t.swaps||[]).filter(s=>s.st==="taken").length; }
function tmBadge(){ const b=$("tabTeam"); if(!b) return; const n=tmLead()?tmTodo():0; b.textContent="Team"+(n?" ("+n+")":""); }

function renderTeam(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const hl=el("div"); hl.append(el("div","order-no","Team"), el("div","who","Work schedule, time off and shift swaps. Clock in and out in QuickBooks."));
  head.append(hl, xBtn("Refresh",()=>tmLoad())); c.append(head);
  if(TM.err) c.append(el("div","err",TM.err));
  if(!TM.data){ c.append(el("p","hint","Loading…")); if(!TM.busy) tmLoad(); return; }
  tmNews(c); tmTodayLine(c);
  const n=tmTodo();
  const subs=el("div","g-subs"); [["me","My schedule"],["cal","Calendar"],["off","Time off"+(tmLead()&&n?" ("+n+")":"")],["swap","Shift swaps"],["set","Settings"]].forEach(([k,t])=>{
    const b=el("button","btn sm "+(TM.sub===k?"":"ghost"),t); b.type="button"; b.onclick=()=>{ TM.sub=k; store.set("tmSub",k); renderBoard(); }; subs.append(b); }); c.append(subs);
  if(TM.sub==="cal") return tmCal(c); if(TM.sub==="off") return tmOffList(c); if(TM.sub==="swap") return tmSwaps(c); if(TM.sub==="set") return tmSettings(c); return tmMine(c);
}
function tmNews(c){
  const N=(TM.data.team.news||[]).slice().sort((a,b)=>(b.pin-a.pin)||(b.t-a.t)).slice(0,3); if(!N.length) return;
  const box=el("div","tm-news"); N.forEach(n=>{ const r=el("div","tm-note"+(n.pin?" pin":"")); r.append(el("div",null,n.text), el("div","bt-sub",(n.pin?"📌 ":"")+n.by+" · "+fmtD(n.t))); box.append(r); }); c.append(box);
}
function tmTodayLine(c){
  const d=tmToday(); const L=tmShifts(d); const cl=tmClosed(d);
  const t=el("div","tm-today"); t.append(el("b",null,"Today: "));
  if(cl && cl.kind!=="carrier") t.append(el("span",null,"Closed ("+cl.name+")"));
  else if(!L.length) t.append(el("span","bt-sub","No one is scheduled."));
  else L.forEach(s=>t.append(el("span","tag ok",tmName(s.uid)+" "+tmT(s.from)+"–"+tmT(s.to))));
  if(cl && cl.kind==="carrier") t.append(el("span","tag warn","Carriers: "+cl.name));
  c.append(t);
}

// ----- my schedule -----
function tmMine(c){
  const me=tmMe(); const T=TM.data.team; const today=tmToday();
  const grid=el("div","tm-two"); c.append(grid);
  // upcoming shifts
  const a=el("div","card tm-in"); a.append(el("div","qhead","My next shifts"));
  const mine=[]; for(let i=0;i<28;i++){ const d=tmDay(today,i); (T.shifts[d]||[]).filter(s=>s.uid===me.id).forEach(s=>mine.push([d,s])); }
  a.append(rowOf(xBtn("Add a shift",()=>tmShiftDlg(today,null,me.id),"sm"), xBtn("Put my regular week on the next 4 weeks",async()=>{ const r=await tmPost("/shift",{action:"fillme",weeks:4}); if(r) MC.toast((r.changed||0)+" shift"+(r.changed===1?"":"s")+" added","ok"); })));
  if(!mine.length) a.append(el("p","hint","Nothing scheduled in the next 4 weeks."));
  mine.slice(0,10).forEach(([d,s])=>{ const r=el("div","tm-row"); const sw=(T.swaps||[]).find(x=>x.shiftId===s.id && /open|taken/.test(x.st));
    r.append(el("b",null,tmFd(d)), el("span",null,tmT(s.from)+" – "+tmT(s.to)+(s.note?" · "+s.note:"")));
    if(sw) r.append(stTag(TM_ST,sw.st)); else if(d>=today) r.append(xBtn("Give away",()=>tmOffer(d,s)));
    a.append(r); });
  // open shifts I could take
  const open=(T.swaps||[]).filter(s=>s.st==="open" && s.uid!==me.id && s.date>=today);
  if(open.length){ a.append(el("div","qhead","Open shifts you can pick up")); open.forEach(s=>{ const r=el("div","tm-row"); r.append(el("b",null,tmFd(s.date)), el("span",null,tmT(s.from)+" – "+tmT(s.to)+" · from "+tmName(s.uid)), xBtn("Take it",()=>tmPost("/swap",{action:"take",id:s.id},"Asked to take it. A Lead will OK it."),"sm")); a.append(r); }); }
  grid.append(a);
  // time off
  const o=el("div","card tm-in"); o.append(rowOf(el("div","qhead","My time off"), xBtn("Request time off",()=>tmOffDlg(),"sm")));
  const myOff=(T.off||[]).filter(x=>x.uid===me.id && x.to>=tmDay(today,-30) && x.st!=="cancelled").sort((x,y)=>x.from<y.from?-1:1);
  if(!myOff.length) o.append(el("p","hint","No requests."));
  myOff.forEach(x=>{ const r=el("div","tm-row"); r.append(el("b",null,tmRange(x)), stTag(TM_KIND,x.kind), stTag(TM_ST,x.st));
    if(x.dnote) r.append(el("span","bt-sub",x.dnote)); if(x.st!=="denied" && x.from>=today) r.append(xBtn("Cancel",()=>tmPost("/off",{action:"cancel",id:x.id},"Cancelled")));
    o.append(r); });
  grid.append(o);
  // availability
  const av=el("div","card tm-in"); av.style.gridColumn="1/-1"; c.append(av); tmAvail(av, me.id);
}
const tmRange=x=>x.from===x.to?tmFd(x.from):tmFd(x.from)+" – "+tmFd(x.to);
function tmAvail(box, uid){
  const T=TM.data.team; const cur=(T.avail[uid]||{}).week||{}; const cfg=T.cfg;
  box.append(el("div","qhead",(uid===tmMe().id?"My regular week":tmName(uid)+"'s regular week")), el("p","hint","Tick the days you work and your hours, save, then tap \"Put my regular week on the next 4 weeks\". You can still add, change or remove single shifts any time."));
  const rows=[]; const t=el("div","tm-avail");
  [1,2,3,4,5,6,0].forEach(i=>{ const d=cur[i]||{on:false, from:cfg.from, to:cfg.to}; const r=el("label","tm-av"); const cb=el("input"); cb.type="checkbox"; cb.checked=!!d.on;
    const f=el("input","bt-sel"); f.type="time"; f.value=d.from||cfg.from; const to=el("input","bt-sel"); to.type="time"; to.value=d.to||cfg.to;
    const sync=()=>{ f.disabled=to.disabled=!cb.checked; r.classList.toggle("on",cb.checked); }; cb.onchange=sync; sync();
    r.append(cb, el("b",null,TM_DOW[i]), f, el("span","bt-sub","to"), to); if(!cfg.open.includes(i)) r.append(el("span","bt-sub","shop usually closed")); t.append(r); rows.push([i,cb,f,to]); });
  const note=xIn((T.avail[uid]||{}).note||"","Anything else? e.g. school until June, no Fridays in March");
  box.append(t, note, rowOf(xBtn("Save my week",()=>{ const week={}; rows.forEach(([i,cb,f,to])=>{ week[i]={on:cb.checked, from:f.value, to:to.value}; }); tmPost("/avail",{uid, week, note:note.value},"Saved"); },"sm"),
    el("span","bt-sub",(T.avail[uid]&&T.avail[uid].t)?"Last saved "+fmtDT(T.avail[uid].t):"Not set yet")));
}
function tmOffer(d,s){
  const m=modal("Give away "+tmFd(d)+" "+tmT(s.from)+"–"+tmT(s.to),520); const note=xIn("","Note (optional)");
  m.box.append(el("p","hint","Anyone can offer to take it. It's yours until a Lead OKs the swap."), note,
    rowOf(xBtn("Put it up for grabs",async()=>{ if(await tmPost("/swap",{action:"offer",date:d,shiftId:s.id,note:note.value},"It's up for grabs")) m.close(); },"sm"), cancelBtn(m.close)));
}
function tmOffDlg(uid){
  const me=tmMe(); const T=TM.data.team; uid=uid||me.id;
  const m=modal("Request time off",560); const err=xErr(m.box);
  const ppl=tmLead()?xSel(tmPeople().map(p=>[p.id,p.name]),uid):null;
  const f=el("input","bt-sel"); f.type="date"; f.value=tmDay(tmToday(),7); const to=el("input","bt-sel"); to.type="date"; to.value=f.value;
  f.onchange=()=>{ if(to.value<f.value) to.value=f.value; warn(); }; to.onchange=()=>warn();
  const kind=xSel([["vacation","Vacation"],["sick","Sick"],["personal","Personal"],["unpaid","Unpaid"]],"vacation");
  const part=xIn("","Part day? e.g. leaving at 1pm (leave blank for full days)"); const note=xIn("","Note for your Lead (optional)");
  const w=el("div","fb warn"); w.hidden=true;
  const warn=()=>{ const who=ppl?ppl.value:uid; const short=[]; for(let d=f.value; d && d<=to.value && short.length<40; d=tmDay(d,1)){
      if(!T.cfg.open.includes(tmDow(d)) || tmClosed(d)) continue;
      const n=tmShifts(d).filter(s=>s.uid!==who && !tmOffOn(s.uid,d,"approved")).length; if(n<T.cfg.min) short.push(tmFd(d)+" ("+n+" left)"); }
    w.textContent=short.length?"Short-staffed without you: "+short.join(", ")+". You can still ask.":""; w.hidden=!short.length; };
  if(ppl){ m.box.append(lblEl("Who"), ppl); ppl.onchange=warn; }
  m.box.append(rowOf(el("span",null,"From"), f, el("span",null,"to"), to), lblEl("Kind"), kind, lblEl("Part day"), part, lblEl("Note"), note, w);
  if(ppl) m.box.append(el("p","hint","When you enter it for someone else, it's approved right away."));
  m.box.append(rowOf(xBtn("Send request",async()=>{ if(!f.value||!to.value) return err("Pick the days."); if(await tmPost("/off",{action:"request",uid:ppl?ppl.value:uid,from:f.value,to:to.value,kind:kind.value,part:part.value,note:note.value},"Request sent")) m.close(); },"sm"), cancelBtn(m.close)));
  warn();
}

// ----- calendar -----
function tmCal(c){
  const T=TM.data.team; const lead=tmLead(); const today=tmToday();
  if(!TM.week) TM.week=tmMon(today);
  const wk=TM.week; const days=[0,1,2,3,4,5,6].map(i=>tmDay(wk,i));
  const nav=rowOf(xBtn("←",()=>{ TM.week=tmDay(wk,-7); renderBoard(); }), el("b",null,tmFd(days[0],{month:"short",day:"numeric"})+" – "+tmFd(days[6],{month:"short",day:"numeric",year:"numeric"})), xBtn("→",()=>{ TM.week=tmDay(wk,7); renderBoard(); }), xBtn("This week",()=>{ TM.week=tmMon(today); renderBoard(); }));
  c.append(nav);
  if(lead){ let ask=false; const clr=xBtn("Clear this week",()=>{ if(!ask){ ask=true; clr.textContent="Tap again to clear every shift this week"; clr.className="btn sm buy"; setTimeout(()=>{ ask=false; clr.textContent="Clear this week"; clr.className="btn sm ghost"; },5000); return; } tmPost("/shift",{action:"clear",week:wk},"Week cleared"); });
    c.append(rowOf(xBtn("Fill from everyone's days",async()=>{ const r=await tmPost("/shift",{action:"fill",week:wk}); if(r) MC.toast((r.changed||0)+" shift"+(r.changed===1?"":"s")+" added from availability","ok"); },"sm"), xBtn("Add a shift",()=>tmShiftDlg(days[0])), clr,
      el("span","bt-sub","Fill skips approved time off, closed days and anyone already on."))); }
  const ppl=tmPeople();
  const info=d=>{ const cl=tmClosed(d); const open=T.cfg.open.includes(tmDow(d)) && !(cl&&cl.kind!=="carrier"); const n=tmShifts(d).filter(s=>!tmOffOn(s.uid,d,"approved")).length; return {cl, open, n, short:open && n<T.cfg.min}; };
  const cellFor=(p,d)=>{ const cell=el("div","tm-cell"); const sh=(T.shifts[d]||[]).find(s=>s.uid===p.id); const off=tmOffOn(p.id,d);
    if(sh){ const sw=(T.swaps||[]).find(x=>x.shiftId===sh.id && /open|taken/.test(x.st)); const b=el("button","tm-shift"+(sw?" swap":"")+(off&&off.st==="approved"?" clash":""),tmT(sh.from)+"–"+tmT(sh.to)); b.type="button"; b.title=(sh.note||"")+(sw?" · "+TM_ST[sw.st][0]:"");
      b.onclick=()=> (lead || (p.id===tmMe().id && d>=today)) ? tmShiftDlg(d,sh) : null; cell.append(b); }
    else if((lead || (p.id===tmMe().id && d>=today)) && !(off&&off.st==="approved")){ const b=el("button","tm-add","+"); b.type="button"; b.title="Add a shift"; b.onclick=()=>tmShiftDlg(d,null,p.id); cell.append(b); }
    if(off) cell.append(el("span","tag "+(off.st==="approved"?(TM_KIND[off.kind]||["",""])[1]:"warn"),(TM_KIND[off.kind]||[off.kind])[0]+(off.st==="pending"?"?":"")));
    return cell; };
  if(innerWidth<760){ // phone: one card per day
    days.forEach(d=>{ const x=info(d); const card=el("div","tm-day"+(d===today?" today":"")+(x.short?" short":""));
      const h=el("div","tm-dh"); h.append(el("b",null,tmFd(d,{weekday:"long",month:"numeric",day:"numeric"})), el("span","bt-sub",x.cl?x.cl.name:x.open?x.n+" working"+(x.short?" (need "+T.cfg.min+")":""):"Closed")); card.append(h);
      ppl.forEach(p=>{ const sh=(T.shifts[d]||[]).find(s=>s.uid===p.id); const off=tmOffOn(p.id,d); if(!sh && !off) return; const r=el("div","tm-row"); r.append(el("span",null,p.name), cellFor(p,d)); card.append(r); });
      if(lead || d>=today) card.append(xBtn(lead?"Add a shift":"Add my shift",()=>tmShiftDlg(d,null,lead?null:tmMe().id)));
      c.append(card); });
    return;
  }
  const g=el("div","tm-grid"); const hd=el("div","tm-gr tm-gh"); hd.append(el("span",null,""));
  days.forEach(d=>{ const x=info(d); const h=el("div","tm-dh"+(d===today?" today":"")+(x.short?" short":"")+(x.open?"":" shut")); h.append(el("b",null,tmFd(d)), el("span","bt-sub",x.cl?x.cl.name:x.open?x.n+" on"+(x.short?" · need "+T.cfg.min:""):"closed")); hd.append(h); });
  g.append(hd);
  ppl.forEach(p=>{ const r=el("div","tm-gr"); let hrs=0; days.forEach(d=>{ const s=(T.shifts[d]||[]).find(x=>x.uid===p.id); if(s) hrs+=tmHrs(s.from,s.to); });
    const nm=el("div","tm-nm"); nm.append(el("b",null,p.name), el("span","bt-sub",hrs?Math.round(hrs*10)/10+" h":"")); r.append(nm);
    days.forEach(d=>{ const cl=info(d); const cell=cellFor(p,d); if(!cl.open) cell.classList.add("shut"); if(d===today) cell.classList.add("today"); r.append(cell); }); g.append(r); });
  c.append(g, el("p","hint","Orange = shift up for grabs. Red outline = scheduled on an approved day off. "+(lead?"Click a shift to change or remove it.":"Click + on your row to add a shift, or click your shift to change it.")));
}
function tmShiftDlg(d, sh, uid){
  const T=TM.data.team; const m=modal(sh?"Change shift":"Add a shift",520);
  const lead=tmLead(); const me=tmMe();
  const who=xSel((lead?tmPeople():[{id:me.id,name:me.name}]).map(p=>[p.id,p.name]), sh?sh.uid:(lead?uid:me.id)); if(!lead) who.disabled=true;
  const day=el("input","bt-sel"); day.type="date"; day.value=d; day.disabled=!!sh;
  const av=()=>{ const a=T.avail[who.value]; const w=a&&a.week&&a.week[tmDow(day.value)]; return w&&w.on?w:null; };
  const f=el("input","bt-sel"); f.type="time"; const to=el("input","bt-sel"); to.type="time";
  const fill=()=>{ const a=av(); f.value=sh?sh.from:(a?a.from:T.cfg.from); to.value=sh?sh.to:(a?a.to:T.cfg.to); hint.textContent=a?tmName(who.value)+" wants "+TM_DOW[tmDow(day.value)]+"s "+tmT(a.from)+"–"+tmT(a.to)+".":"Not one of "+tmName(who.value)+"'s days."; };
  const hint=el("p","hint"); const note=xIn(sh?sh.note:"","Note (optional)");
  who.onchange=()=>{ if(!sh) fill(); }; day.onchange=()=>{ if(!sh) fill(); };
  m.box.append(lblEl("Who"), who, lblEl("Day"), day, rowOf(el("span",null,"From"), f, el("span",null,"to"), to), hint, note);
  fill(); if(sh){ f.value=sh.from; to.value=sh.to; }
  const acts=[xBtn("Save",async()=>{ if(await tmPost("/shift",{action:"set",id:sh&&sh.id,date:day.value,uid:who.value,from:f.value,to:to.value,note:note.value},"Saved")) m.close(); },"sm")];
  if(sh && sh.uid===me.id && !(TM.data.team.swaps||[]).some(x=>x.shiftId===sh.id&&/open|taken/.test(x.st))) acts.push(xBtn("Give it away",()=>{ m.close(); tmOffer(d,sh); }));
  if(sh){ let ask=false; const rm=xBtn("Remove shift",async()=>{ if(!ask){ ask=true; rm.textContent="Tap again to remove"; rm.className="btn sm buy"; return; } if(await tmPost("/shift",{action:"del",date:d,id:sh.id},"Removed")) m.close(); }); acts.push(rm); }
  acts.push(cancelBtn(m.close)); m.box.append(rowOf(...acts));
}

// ----- time off (everyone's) -----
function tmOffList(c){
  const T=TM.data.team; const lead=tmLead(); const me=tmMe(); const today=tmToday();
  const chips=el("div","qchips"); [["pending","Waiting for OK"],["upcoming","Coming up"],["past","Past"],["all","All"]].forEach(([k,t])=>{ const b=el("button","qchip"+(TM.offF===k?" on":""),t); b.type="button"; b.onclick=()=>{ TM.offF=k; renderBoard(); }; chips.append(b); });
  c.append(rowOf(chips, xBtn("Request time off",()=>tmOffDlg(),"sm")));
  let L=(T.off||[]).slice(); if(!lead) L=L.filter(o=>o.uid===me.id || o.st==="approved");
  L=L.filter(o=>TM.offF==="pending"?o.st==="pending":TM.offF==="upcoming"?o.to>=today&&/approved|pending/.test(o.st):TM.offF==="past"?o.to<today:true).sort((a,b)=>TM.offF==="past"?(a.from<b.from?1:-1):(a.from<b.from?-1:1));
  if(!L.length){ c.append(el("p","hint",TM.offF==="pending"?"Nothing waiting for an OK.":"Nothing here.")); return; }
  L.forEach(o=>{ const r=el("div","card tm-off"); const top=el("div","tm-row");
    const days=Math.round((Date.parse(o.to)-Date.parse(o.from))/86400000)+1;
    top.append(el("b",null,tmName(o.uid)), el("span",null,tmRange(o)+" · "+days+" day"+(days===1?"":"s")+(o.part?" · "+o.part:"")), stTag(TM_KIND,o.kind), stTag(TM_ST,o.st)); r.append(top);
    if(o.note) r.append(el("div","bt-sub","“"+o.note+"”"));
    r.append(el("div","bt-sub","Asked "+fmtDT(o.t)+(o.by&&o.by!==tmName(o.uid)?" by "+o.by:"")+(o.dby?" · "+o.st+" by "+o.dby+(o.dt?" "+fmtDT(o.dt):""):"")+(o.dnote?" · "+o.dnote:"")));
    // who else is off / short days
    const clash=[]; for(let d=o.from; d<=o.to && clash.length<10; d=tmDay(d,1)){ if(!T.cfg.open.includes(tmDow(d))||tmClosed(d)) continue; const n=tmShifts(d).filter(s=>s.uid!==o.uid && !tmOffOn(s.uid,d,"approved")).length; const others=(T.off||[]).filter(x=>x.id!==o.id && x.st==="approved" && x.from<=d && x.to>=d).map(x=>tmName(x.uid)); if(n<T.cfg.min || others.length) clash.push(tmFd(d)+": "+n+" scheduled"+(others.length?", also off: "+others.join(", "):"")); }
    if(clash.length && o.st==="pending") r.append(el("div","fb warn",clash.join(" · ")));
    if(lead && o.st==="pending"){ const dn=xIn("","Note back (optional)"); const drop=el("input"); drop.type="checkbox"; drop.checked=true; const dl=el("label","bt-chk"); dl.append(drop, document.createTextNode("Take them off shifts those days"));
      r.append(rowOf(dn, dl, xBtn("Approve",()=>tmPost("/off",{action:"decide",id:o.id,st:"approved",dnote:dn.value,dropShifts:drop.checked},"Approved"),"sm"), xBtn("Deny",()=>tmPost("/off",{action:"decide",id:o.id,st:"denied",dnote:dn.value},"Denied")))); }
    else if((o.uid===me.id||lead) && /pending|approved/.test(o.st) && o.to>=today) r.append(rowOf(xBtn("Cancel request",()=>tmPost("/off",{action:"cancel",id:o.id},"Cancelled"))));
    c.append(r); });
}

// ----- swaps -----
function tmSwaps(c){
  const T=TM.data.team; const lead=tmLead(); const me=tmMe(); const today=tmToday();
  c.append(el("p","hint","Give away a shift from My schedule. Anyone can offer to take it, and a Lead OKs the swap before the schedule changes."));
  const L=(T.swaps||[]).filter(s=>s.date>=tmDay(today,-14) && s.st!=="cancelled").sort((a,b)=>a.date<b.date?-1:1);
  if(!L.length){ c.append(el("p","hint","No shifts up for grabs.")); return; }
  L.forEach(s=>{ const r=el("div","card tm-off"); const top=el("div","tm-row");
    top.append(el("b",null,tmFd(s.date)+" "+tmT(s.from)+"–"+tmT(s.to)), el("span",null,tmName(s.uid)+(s.taker?" → "+tmName(s.taker):"")), stTag(TM_ST,s.st)); r.append(top);
    if(s.note) r.append(el("div","bt-sub","“"+s.note+"”"));
    const acts=[];
    if(s.st==="open" && s.uid!==me.id && s.date>=today) acts.push(xBtn("Take it",()=>tmPost("/swap",{action:"take",id:s.id},"Asked to take it"),"sm"));
    if(lead && s.st==="taken") acts.push(xBtn("OK the swap",()=>tmPost("/swap",{action:"decide",id:s.id,st:"approved"},"Swap done"),"sm"), xBtn("Say no",()=>tmPost("/swap",{action:"decide",id:s.id,st:"denied"},"Back up for grabs")));
    if(/open|taken/.test(s.st) && (s.uid===me.id||s.taker===me.id||lead)) acts.push(xBtn(s.taker===me.id&&s.st==="taken"?"Back out":"Take it back",()=>tmPost("/swap",{action:"cancel",id:s.id},"Done")));
    if(acts.length) r.append(rowOf(...acts)); c.append(r); });
}

// ----- settings: announcements, closed days, team rules -----
function tmSettings(c){
  const T=TM.data.team; const lead=tmLead();
  if(!lead){ c.append(el("p","hint","A Lead or Admin posts announcements and closed days.")); }
  else {
    c.append(el("div","qhead","Announcements"));
    const tx=el("textarea","bt-ta"); tx.style.minHeight="70px"; tx.placeholder="e.g. Inventory count Saturday 9am, pizza after";
    const pin=el("input"); pin.type="checkbox"; const pl=el("label","bt-chk"); pl.append(pin, document.createTextNode("Pin to the top"));
    c.append(tx, rowOf(pl, xBtn("Post",()=>tmPost("/news",{action:"add",text:tx.value,pin:pin.checked},"Posted"),"sm")));
    (T.news||[]).slice().reverse().forEach(n=>{ const r=el("div","tm-row"); r.append(el("span",null,(n.pin?"📌 ":"")+n.text), el("span","bt-sub",n.by+" · "+fmtD(n.t)), xBtn(n.pin?"Unpin":"Pin",()=>tmPost("/news",{action:"pin",id:n.id})), xBtn("Delete",()=>tmPost("/news",{action:"del",id:n.id},"Deleted"))); c.append(r); });
    c.append(el("div","qhead","Closed days and carrier holidays"));
    const d=el("input","bt-sel"); d.type="date"; const nm=xIn("","e.g. Christmas"); const kd=xSel([["closed","Shop closed"],["carrier","Carriers closed (shop open)"]],"closed");
    c.append(rowOf(d, nm, kd, xBtn("Add",()=>{ if(!d.value) return MC.toast("Pick a day","bad"); tmPost("/closed",{action:"add",date:d.value,name:nm.value,kind:kd.value},"Added"); },"sm")));
    const up=(T.closed||[]).filter(x=>x.date>=tmDay(tmToday(),-7));
    if(!up.length) c.append(el("p","hint","None coming up."));
    up.forEach(x=>{ const r=el("div","tm-row"); r.append(el("b",null,tmFd(x.date,{weekday:"short",month:"short",day:"numeric",year:"numeric"})), el("span",null,x.name), el("span","tag "+(x.kind==="carrier"?"warn":"bad"),x.kind==="carrier"?"Carriers closed":"Shop closed"), xBtn("Remove",()=>tmPost("/closed",{action:"del",date:x.date},"Removed"))); c.append(r); });
    c.append(el("div","qhead","Someone's days"), el("p","hint","Set a person's normal days for them."));
    const who=xSel(tmPeople().map(p=>[p.id,p.name])); const box=el("div"); who.onchange=()=>{ box.textContent=""; tmAvail(box, who.value); };
    c.append(rowOf(who, xBtn("Enter time off for them",()=>tmOffDlg(who.value))), box); who.onchange();
  }
  if(isAtLeast("admin")){
    c.append(el("div","qhead","Team rules (Admin)"));
    const mn=xIn(T.cfg.min,"","80px"); mn.type="number"; mn.min="0";
    const f=el("input","bt-sel"); f.type="time"; f.value=T.cfg.from; const to=el("input","bt-sel"); to.type="time"; to.value=T.cfg.to;
    const days=el("div","tm-days"); const cbs=[1,2,3,4,5,6,0].map(i=>{ const l=el("label","bt-chk"); const cb=el("input"); cb.type="checkbox"; cb.checked=T.cfg.open.includes(i); l.append(cb, document.createTextNode(TM_DOW[i])); days.append(l); return [i,cb]; });
    c.append(rowOf(el("span",null,"At least"), mn, el("span",null,"people on open days (warns when short)")), lblEl("Shop open"), days, rowOf(el("span",null,"Normal hours"), f, el("span",null,"to"), to),
      rowOf(xBtn("Save team rules",()=>tmPost("/cfg",{cfg:{min:mn.value, open:cbs.filter(x=>x[1].checked).map(x=>x[0]), from:f.value, to:to.value}},"Saved"),"sm")));
  }
}

// ===== tab wiring: Team =====
const _renderBoard17=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const tt=$("tabTeam"); if(tt) tt.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="team"));
  document.body.classList.toggle("tm-on", mode==="batch" && BT.view==="team");
  if(BT.view==="team"){ ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders","tabAnalytics","tabExport","tabService","tabPreorders"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); }); v.textContent=""; return renderTeam(v); }
  _renderBoard17();
};
(function(){
  const after=$("tabAnalytics")||$("tabBatch"); if(!after || $("tabTeam")) return;
  const b=el("button",null,"Team"); b.id="tabTeam"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="Work schedule, time off and shift swaps";
  b.onclick=()=>{ BT.view="team"; setMode("batch"); renderBoard(); tmLoad(); };
  after.after(b);
  ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders","tabAnalytics","tabExport","tabService","tabPreorders"].forEach(id=>{ const e=$(id); if(!e) return; const o2=e.onclick; e.onclick=(ev)=>{ if(BT.view==="team") BT.view="list"; o2&&o2(ev); }; });
  setTimeout(()=>{ if(PIN) tmLoad(); },1500);
  let lastW=innerWidth<760; addEventListener("resize",()=>{ const nw=innerWidth<760; if(nw!==lastW){ lastW=nw; if(BT.view==="team"&&TM.sub==="cal") renderBoard(); } });
})();
const _setMode17=setMode;
setMode=function(m){ if(m!=="batch"){ const e=$("tabTeam"); if(e) e.setAttribute("aria-pressed","false"); document.body.classList.remove("tm-on"); } return _setMode17(m); };
(function(){ const s=document.createElement("style"); s.textContent=
  ".tm-news{display:grid;gap:8px;margin:10px 0}.tm-note{background:var(--surface-2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;white-space:pre-wrap}.tm-note.pin{background:var(--warn-bg);border-color:transparent}"+
  ".tm-today{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:8px 0 10px;font-size:14px}"+
  ".tm-two{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:14px;margin-top:12px}.tm-in{background:var(--surface);display:grid;gap:6px;align-content:start}"+
  ".tm-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 0;border-top:1px solid var(--line);font-size:14px}.tm-row b{min-width:110px}"+
  ".tm-avail{display:grid;gap:6px;margin:6px 0}.tm-av{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:6px 8px;border:1px solid var(--line);border-radius:10px;cursor:pointer}.tm-av.on{background:var(--ok-bg);border-color:transparent}.tm-av b{width:40px}.tm-av input[type=checkbox]{width:20px;height:20px;accent-color:var(--ok)}"+
  ".tm-grid{display:grid;border:1px solid var(--line);border-radius:12px;overflow:auto;margin-top:12px}.tm-gr{display:grid;grid-template-columns:150px repeat(7,minmax(96px,1fr));border-top:1px solid var(--line)}.tm-gh{border-top:0;background:var(--surface-2)}"+
  ".tm-dh{display:grid;gap:1px;padding:8px;font-size:13px}.tm-dh.today{box-shadow:inset 0 -3px 0 var(--brand)}.tm-dh.short .bt-sub{color:var(--bad);font-weight:700}.tm-dh.shut{opacity:.6}"+
  ".tm-nm{display:grid;padding:8px 10px;align-content:center}.tm-cell{display:flex;flex-wrap:wrap;gap:4px;align-items:center;padding:6px;border-left:1px solid var(--line);min-height:46px}.tm-cell.shut{background:var(--surface-2)}.tm-cell.today{background:color-mix(in srgb,var(--brand) 6%,transparent)}"+
  ".tm-shift{all:unset;cursor:pointer;box-sizing:border-box;padding:5px 8px;border-radius:8px;background:var(--brand);color:var(--brand-ink);font:700 12.5px var(--f-body)}.tm-shift.swap{background:var(--warn-bg);color:var(--warn)}.tm-shift.clash{outline:2px solid var(--bad)}"+
  ".tm-add{all:unset;cursor:pointer;width:26px;height:26px;display:grid;place-items:center;border-radius:7px;color:var(--muted);border:1px dashed var(--line)}.tm-add:hover{color:var(--ink);border-color:var(--brand)}.tm-shift:focus-visible,.tm-add:focus-visible{outline:3px solid var(--brand)}"+
  ".tm-day{border:1px solid var(--line);border-radius:12px;padding:10px 12px;margin-top:10px}.tm-day.today{border-color:var(--brand)}.tm-day.short .tm-dh .bt-sub{color:var(--bad);font-weight:700}.tm-day .tm-dh{padding:0 0 4px}.tm-day .tm-cell{border:0;min-height:0;padding:0;margin-left:auto}"+
  "body.tm-on .dock{display:none}body.tm-on main{padding-bottom:90px!important}"+
  "@media (max-width:700px){.tm-av{gap:6px}.tm-av b{width:34px}.tm-av .bt-sel{width:108px;padding:6px;font-size:14px}.tm-row b{min-width:0}.tm-two{grid-template-columns:1fr}}"+
  ".tm-off{display:grid;gap:6px;margin-top:10px;background:var(--surface)}.tm-off .tm-row{border-top:0;padding:0}.tm-days{display:flex;flex-wrap:wrap;gap:12px}";
  document.head.append(s); })();
