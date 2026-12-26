/* ---------- Phase 38: firmware updates, emailed to everyone who has received a Trickler ---------- */
// Documentation updates (Dec 25) are the same thing with other words: FW.k says which tab is showing, and each keeps its own open draft
const FW={ k:"fw", s:null, o:null, err:"", busy:false, q:"", f:"own", to:"", keep:{} };
const fwBlank=()=>({ sub:"up", open:null, d:null, dirty:false, off:new Set(), ppl:null }); Object.assign(FW, fwBlank()); FW.keep.doc=fwBlank();
const FW_W={
  fw:{ tab:"Firmware", title:"Firmware updates", who:"Email everyone who has received a Trickler: what changed, where to get it and how to install it.", none:"No updates yet. New update starts with the updater link and the steps from the owner's manual filled in.", col:"Version", noVer:"No version yet",
    ver:"Firmware version", verPh:"e.g. 2.1.3", verW:"160px", intro:"{first} is the person's first name, {version} the version above.", notes:"Patch notes", notesPh:"# New\n- …\n# Fixed\n- …", steps:"How to update", warn:"Shown in a yellow box, for example if people must recalibrate afterwards.", name:r=>"Firmware "+r.ver },
  doc:{ tab:"Documentation", title:"Documentation updates", who:"Email everyone who has received a Trickler about a new or updated manual: what's new and where to get it.", none:"No documentation updates yet. New update starts with the email about the new owner's manual filled in.", col:"Document", noVer:"No name yet",
    ver:"Document", verPh:"e.g. Trickler Owner's Manual", verW:"100%", intro:"{first} is the person's first name, {document} the document above.", notes:"What's new", notesPh:"- …\n- …", steps:"Where to start (optional)", warn:"Shown in a yellow box, for example which firmware the manual is written for.", name:r=>r.ver } };
const fwW=()=>FW_W[FW.k], fwOn=()=>BT.view==="fw"||BT.view==="doc", fwKind=r=>r.kind==="doc"?"doc":"fw", fwRels=()=>FW.s.rels.filter(r=>fwKind(r)===FW.k);
const fwGo=k=>{ if(FW.k===k) return; const o=FW.keep[FW.k]={}; clearTimeout(FW.pt); Object.keys(fwBlank()).forEach(x=>{ o[x]=FW[x]; }); FW.k=k; Object.assign(FW, FW.keep[k]); };
const fwSet=(k,o)=>Object.assign(FW.k===k?FW:FW.keep[k], o); // for an answer that comes back after someone switched tabs
const FW_ST={draft:["Draft",""], sending:["Sending","warn"], paused:["Paused","bad"], done:["Sent","ok"]};
const FW_P={wait:"Waiting", busy:"Sending", sent:"Sent", fail:"Failed", out:"Opted out", unsure:"Not sure"};
const FW_O={own:"Received", way:"On the way", check:"To check"};
const fwDraw=()=>{ if(fwOn()) renderBoard(); };
async function fwLoad(){ // server state, then the owner list, which the server builds a piece at a time
  if(FW.busy) return; FW.busy=true; FW.err=""; if(!FW.dirty) fwDraw();
  try{ FW.s=await apiJ("/api/x/fw/state"); if(!FW.dirty) fwDraw();
    for(let i=0;i<60 && fwOn();i++){ FW.o=await apiJ("/api/x/fw/owners"); fwProg(); if(FW.o.prog.done || FW.o.prog.err) break; if(FW.o.prog.note==="Reading all orders") await new Promise(r=>setTimeout(r,5000)); }
  }catch(e){ FW.err=errMsg(e); }
  FW.busy=false; if(!FW.dirty) fwDraw(); else fwProg();
}
const fwReady=()=>!!(FW.o && FW.o.prog.done);
function fwNote(){ const g=FW.o&&FW.o.prog; return !g?"Loading the owner list…":g.err?"The owner list didn't load: "+g.err+". Press Refresh.":g.done?"":(g.note||"Loading")+(g.n&&g.of?" ("+g.n+" of "+g.of+" months)":"")+"…"; }
function fwProg(){ const e=$("fwProg"); if(e){ e.textContent=fwNote(); e.hidden=!e.textContent; } const b=$("fwSend"); if(b&&b.fwSync) b.fwSync(); }
async function fwAct(path, body, done, k){ try{ const r=await apiJ("/api/x/"+(/^(person|cfg)$/.test(path)?"fw":k||FW.k)+"/"+path, body); if(r.rels) FW.s=r; if(done) MC.toast(done,"ok"); return r; }catch(e){ MC.toast(errMsg(e),"bad"); return null; } }
const fwRel=id=>FW.s&&FW.s.rels.find(r=>r.id===id);
// the same rule the server uses: received or added by hand, not opted out, not on this update's list yet
function fwTo(have){ if(!FW.o||!FW.s) return []; const x=new Set(FW.s.out.map(o=>o.em)), h=new Set(have||[]), seen=new Set();
  return [...FW.o.rows.filter(r=>r.st==="own"), ...FW.s.inc].filter(p=>{ if(x.has(p.em)||h.has(p.em)||seen.has(p.em)) return false; seen.add(p.em); return true; }); }
const fwN=n=>n+(n===1?" person":" people");
const fwDays=n=>{ const d=FW.s?Math.ceil(n/Math.max(1,FW.s.cfg.daily)):1; return d>1?"about "+d+" days at "+FW.s.cfg.daily+" emails a day":"today"; };
function fwTwoTap(label, ask, run, cls){ let on=false; const b=xBtn(label(),async()=>{ if(!on){ on=true; b.textContent=ask(); b.className="btn sm buy"; setTimeout(()=>{ if(on&&!b.disabled){ on=false; b.textContent=label(); b.className="btn sm "+(cls==null?"ghost":cls); } },6000); return; } on=false; b.disabled=true; await run(b); if(b.isConnected){ b.disabled=false; b.textContent=label(); b.className="btn sm "+(cls==null?"ghost":cls); } },cls); return b; }

function renderFw(v){
  const c=el("div","card"); v.append(c); const lead=isAtLeast("lead");
  const head=el("div","order-head"), hl=el("div"); hl.append(el("div","order-no",fwW().title), el("div","who",fwW().who));
  head.append(hl, xBtn(FW.busy?"Loading…":"Refresh",()=>{ if(FW.dirty) return MC.toast("Save your draft first","bad"); FW.ppl=null; fwLoad(); })); c.append(head);
  if(FW.err) c.append(el("div","err",FW.err));
  if(!FW.s){ c.append(el("p","hint","Loading…")); if(!FW.busy && !FW.err) fwLoad(); return; }
  const g=el("div","note-box",fwNote()); g.id="fwProg"; g.hidden=!g.textContent; c.append(g);
  if(!FW.s.mail) c.append(el("div","err","Email sending isn't set up (RESEND_API_KEY)."));
  if(FW.s.hold) c.append(el("div","note-box","The email service's limit for today is used up. The rest goes out tomorrow by itself."));
  if(FW.open==="edit") return fwEdit(c);
  if(FW.open){ const r=fwRel(FW.open); if(r) return fwShow(c,r); FW.open=null; }
  const subs=el("div","g-subs"); [["up","Updates"],["who","Owners"]].forEach(([k,t])=>{ const b=el("button","btn sm "+(FW.sub===k?"":"ghost"),t); b.type="button"; b.onclick=()=>{ FW.sub=k; fwDraw(); }; subs.append(b); }); c.append(subs);
  if(FW.sub==="who") return fwWho(c);
  const nw=xBtn("New update",()=>fwNew(),""); if(!lead){ nw.disabled=true; nw.title="Needs a Lead or Admin"; } c.append(rowOf(nw));
  const rels=fwRels(); if(!rels.length){ c.append(el("p","hint",fwW().none)); return; }
  const t=el("div","bt-table x-fw"+(FW.k==="doc"?" x-fwd":"")), h=el("div","bt-row bt-h"); [fwW().col,"Status","Started","Emailed","Opened","Clicked"].forEach(s=>h.append(el("span",null,s))); t.append(h);
  rels.forEach(r=>{ const k=r.c, row=el("div","bt-row"), pct=n=>k.sent?n+" ("+Math.round(n*100/k.sent)+"%)":"–"; row.tabIndex=0; row.setAttribute("role","button"); row.onclick=()=>{ FW.ppl=null; FW.off=new Set(); if(r.st==="draft"){ if(lead) fwOpen(r); else MC.toast("Drafts need a Lead or Admin","bad"); } else { FW.open=r.id; fwDraw(); } }; row.onkeydown=e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); row.onclick(); } };
    row.append(el("b",null,r.ver||fwW().noVer), stTag(FW_ST,r.st), el("span","bt-sub",fmtDT(r.start||r.ed||r.t)+" · "+(r.sentBy||r.by||"")), el("span",null,r.st==="draft"?"–":k.sent+" of "+k.n), el("span",null,pct(k.o)), el("span",null,pct(k.c))); t.append(row); });
  c.append(t);
}

// ----- write an update -----
function fwNew(){ const last=fwRels().find(r=>r.st!=="draft"), doc=FW.k==="doc", D=doc?FW.s.docDef:FW.s.def;
  fwOpen(Object.assign({},D,last?{steps:last.steps,links:last.links,subject:last.subject,intro:last.intro}:{},last&&doc?{ver:last.ver,notes:"",warn:""}:{},{id:""})); }
function fwOpen(r){ FW.d={id:r.id, ver:r.ver, subject:r.subject, intro:r.intro, notes:r.notes, warn:r.warn, steps:r.steps, links:(r.links||[]).map(l=>({...l}))}; FW.dirty=false; FW.off=new Set(); FW.open="edit"; fwDraw(); }
function fwEdit(c){
  const d=FW.d, W=fwW(), K=FW.k, touch=()=>{ FW.dirty=true; clearTimeout(FW.pt); FW.pt=setTimeout(prev,500); };
  const inp=(k,label,ph,w)=>{ const i=xIn(d[k],ph||"",w); i.id="fw-"+k; i.oninput=()=>{ d[k]=i.value; touch(); }; const l=lblEl(label); l.htmlFor=i.id; f.append(l,i); return i; };
  const area=(k,label,hint,h,ph)=>{ const i=el("textarea","bt-ta"); i.id="fw-"+k; i.value=d[k]||""; i.placeholder=ph||""; i.style.minHeight=h+"px"; i.oninput=()=>{ d[k]=i.value; touch(); }; const l=lblEl(label); l.htmlFor=i.id; f.append(l); if(hint) f.append(el("p","hint",hint)); f.append(i); return i; };
  const back=()=>{ FW.open=null; FW.dirty=false; clearTimeout(FW.pt); fwDraw(); };
  let leave=false; const bk=xBtn("← All updates",()=>{ if(FW.dirty && !leave){ leave=true; bk.textContent="Tap again to leave without saving"; return; } back(); });
  c.append(rowOf(bk, el("b",null,d.id?"Draft":"New update")));
  const two=el("div","fw-two"), f=el("div","fw-form"), p=el("div","card po-demo"); two.append(f,p); c.append(two);
  inp("ver",W.ver,W.verPh,W.verW); inp("subject","Subject","","100%"); area("intro","Opening",W.intro,K==="doc"?130:96);
  area("notes",W.notes,"Start a line with - for a bullet, or # for a heading.",K==="doc"?230:170,W.notesPh);
  f.append(lblEl("Links")); f.append(el("p","hint","The first one becomes the big button.")); const lk=el("div"); f.append(lk);
  const links=()=>{ lk.textContent=""; d.links.forEach((l,i)=>{ const t=xIn(l.t,"Name","190px"), u=xIn(l.u,"https://…","260px"); t.setAttribute("aria-label","Link "+(i+1)+" name"); u.setAttribute("aria-label","Link "+(i+1)+" address"); u.style.flex="1 1 220px"; t.oninput=()=>{ l.t=t.value; touch(); }; u.oninput=()=>{ l.u=u.value.trim(); touch(); }; lk.append(rowOf(t,u,xBtn("Remove",()=>{ d.links.splice(i,1); links(); touch(); }))); });
    if(d.links.length<6) lk.append(xBtn("Add a link",()=>{ d.links.push({t:"",u:""}); links(); touch(); })); }; links();
  area("steps",W.steps,"One step per line. They are numbered for you.",K==="doc"?80:210); area("warn","Important note (optional)",W.warn,K==="doc"?90:60);
  const meta=el("div","po-meta"), fr=document.createElement("iframe"); fr.className="po-frame"; fr.setAttribute("sandbox","allow-popups allow-popups-to-escape-sandbox"); fr.title="Email preview"; p.append(el("div","qhead","Email preview"), meta, fr);
  let pn=0; const prev=async()=>{ const n=++pn; try{ const r=await apiJ("/api/x/"+K+"/preview",d); if(n!==pn) return; meta.textContent=""; [["From:",r.from],["Replies go to:",r.reply_to],["Subject:",r.subject]].forEach(([k,x])=>{ if(!x) return; const e=el("div"); e.append(el("b",null,k+" "), el("span",null,x)); meta.append(e); }); fr.srcdoc=r.html.replace("<head>","<head><base target=\"_blank\">"); }catch(e){ if(n===pn) meta.textContent=errMsg(e); } }; prev();
  const save=async()=>{ const r=await fwAct("save",d,"",K); if(!r) return false; d.id=r.id; fwSet(K,{dirty:false}); return true; };
  const sv=xBtn("Save draft",async()=>{ sv.disabled=true; if(await save()) MC.toast("Draft saved","ok"); sv.disabled=false; });
  const to=xIn(FW.to,"Email address for the test","230px"); to.type="email"; to.id="fwTo"; to.setAttribute("aria-label","Email address for the test"); to.oninput=()=>{ FW.to=to.value; };
  const ts=xBtn("Send me a test",async()=>{ ts.disabled=true; if(await fwAct("test",Object.assign({to:to.value},d),"",K)) MC.toast("Test sent to "+to.value,"ok"); ts.disabled=false; });
  c.append(el("div","qhead","1. Check it"), rowOf(sv,to,ts), el("div","qhead","2. Send it"));
  const S=fwSendRow(()=>[], d.id, async()=>await save()?d.id:null); c.append(S);
  if(d.id) c.append(rowOf(fwTwoTap(()=>"Delete draft",()=>"Tap again to delete",async()=>{ if(await fwAct("delete",{id:d.id},"Draft deleted")) back(); })));
}
// "Send to N owners": who is on the list, and the two-tap button
function fwSendRow(have, id, before){
  const K=FW.k, w=el("div"), sum=el("p","hint"), list=()=>fwTo(have()).filter(p=>!FW.off.has(p.em)); let ask=false;
  const b=xBtn("",async()=>{ const n=list().length; if(!ask){ ask=true; b.textContent="Tap again to email "+fwN(n); b.className="btn sm buy"; setTimeout(()=>{ if(ask&&!b.disabled){ ask=false; b.fwSync(); } },6000); return; }
    ask=false; b.disabled=true; b.textContent="Starting…"; const rid=before?await before():id; const r=rid&&await fwAct("send",{id:rid, expect:n, skip:[...FW.off]},"",K); if(!r){ b.fwSync(); if(rid && !FW.busy) fwLoad(); return; }
    fwSet(K,{dirty:false, off:new Set(), ppl:null, open:rid}); fwDraw(); MC.toast("Sending to "+fwN(r.queued),"ok"); },""); b.id="fwSend";
  b.fwSync=()=>{ if(ask) return; const n=list().length; b.className="btn sm"; b.textContent=fwReady()?"Send to "+fwN(n):"Send"; b.disabled=!fwReady()||!n||!isAtLeast("lead")||!FW.s.mail;
    sum.textContent=!fwReady()?"The list is still loading.":n?"Goes to "+fwN(n)+" with a Trickler"+(FW.off.size?" ("+FW.off.size+" unticked)":"")+". Everyone gets their own email. Finishes "+fwDays(n)+(n>FW.s.cfg.daily?", on its own.":"."):"No one is left to email."; };
  b.fwSync(); w.append(sum, rowOf(b, xBtn("See who gets it",()=>fwPick(fwTo(have()), b.fwSync)))); return w;
}
function fwPick(all, done){
  const m=modal("Who gets this update", 720), q=xIn("","Search name or email","100%"), t=el("div","bt-table x-fwp"), cnt=el("b"); q.setAttribute("aria-label","Search name or email");
  const draw=()=>{ const s=q.value.trim().toLowerCase(), L=all.filter(p=>!s||((p.nm||"")+" "+p.em+" "+(p.n||"")).toLowerCase().includes(s)); t.textContent=""; cnt.textContent=all.filter(p=>!FW.off.has(p.em)).length+" of "+all.length+" people";
    L.slice(0,300).forEach(p=>{ const r=el("label","bt-row"), cb=el("input"); cb.type="checkbox"; cb.checked=!FW.off.has(p.em); cb.onchange=()=>{ cb.checked?FW.off.delete(p.em):FW.off.add(p.em); cnt.textContent=all.filter(x=>!FW.off.has(x.em)).length+" of "+all.length+" people"; done(); }; r.append(cb, el("span",null,p.nm||"No name"), el("span","bt-sub",p.em), el("span","bt-sub",p.n?"#"+p.n:"Added by hand")); t.append(r); });
    if(L.length>300) t.append(el("p","hint","Showing 300 of "+L.length+". Search to find the rest.")); };
  q.oninput=draw; draw(); const s=el("div"); s.style.cssText="max-height:55vh;overflow:auto"; s.append(t); m.box.append(el("p","hint","Untick anyone to leave them out of this update. To leave someone out for good, use Owners."), q, cnt, s, rowOf(cancelBtn(m.close)));
}

// ----- one sent update -----
function fwShow(c,r){
  const k=r.c, lead=isAtLeast("lead"), left=k.wait, act=async(op,msg)=>{ await fwAct(op,{id:r.id},msg); fwDraw(); };
  c.append(rowOf(xBtn("← All updates",()=>{ FW.open=null; fwDraw(); }), el("b",null,fwW().name(r)), stTag(FW_ST,r.st), el("span","bt-sub","Started "+fmtDT(r.start)+" by "+(r.sentBy||""))));
  if(r.err) c.append(el("div","err",r.err));
  const tiles=el("div","eod-tiles"), tile=(a,b)=>{ const t=el("div","eod-tile"); t.append(el("div","k",a), el("div","v",String(b))); tiles.append(t); };
  tile("Emailed",k.sent+" of "+k.n); if(left) tile("Still to go",left); tile("Opened",k.o); tile("Clicked a link",k.c); if(k.fail) tile("Failed",k.fail); if(k.unsure) tile("Not sure",k.unsure); if(k.out) tile("Opted out",k.out); c.append(tiles);
  if(left) c.append(el("p","hint",r.st==="paused"?"Paused. Nothing goes out until you press Resume.":FW.s.today+" sent today, up to "+FW.s.cfg.daily+" a day. The rest finishes "+fwDays(left)+" on its own; you can close this page."));
  const acts=rowOf(xBtn("See the email",async()=>{ const m=modal(fwW().name(r),720), fr=document.createElement("iframe"); fr.className="po-frame"; fr.setAttribute("sandbox","allow-popups allow-popups-to-escape-sandbox"); fr.title="Email"; m.box.append(fr, rowOf(cancelBtn(m.close))); try{ fr.srcdoc=(await apiJ("/api/x/"+fwKind(r)+"/preview",r)).html.replace("<head>","<head><base target=\"_blank\">"); }catch(e){ MC.toast(errMsg(e),"bad"); } }));
  if(lead && r.st==="sending") acts.append(xBtn("Pause",()=>act("pause","Paused"))); if(lead && r.st==="paused") acts.append(xBtn("Resume",()=>act("resume","Sending again"),""));
  if(lead) acts.append(xBtn("Copy to a new update",()=>fwOpen(Object.assign({},r,{id:""})))); c.append(acts);
  if(!FW.ppl || FW.ppl.id!==r.id || FW.ppl.sig!==JSON.stringify(k)){ const sig=JSON.stringify(k); apiJ("/api/x/fw/people?id="+encodeURIComponent(r.id)).then(x=>{ fwSet(fwKind(r),{ppl:{id:r.id, sig, rows:x.people}}); if(FW.open===r.id) fwDraw(); }).catch(e=>MC.toast(errMsg(e),"bad")); if(!FW.ppl || FW.ppl.id!==r.id){ c.append(el("p","hint","Loading people…")); return; } }
  if(r.st==="done" && lead){ const have=FW.ppl.rows.map(p=>p.em); if(!fwReady() || fwTo(have).length){ c.append(el("div","qhead","New owners since then"), el("p","hint","People whose Trickler arrived after this went out."), fwSendRow(()=>have, r.id)); } }
  const rank={fail:0,unsure:1,busy:2,wait:2,sent:3,out:4}, L=[...FW.ppl.rows].sort((a,b)=>rank[a.st]-rank[b.st]||(b.c||0)-(a.c||0)||(b.o||0)-(a.o||0));
  const t=el("div","bt-table x-fwr"), h=el("div","bt-row bt-h"); ["Name","Email","Status","Opened","Clicked"].forEach(s=>h.append(el("span",null,s))); t.append(h);
  L.slice(0,500).forEach(p=>{ const x=el("div","bt-row"); x.style.cursor="default"; x.append(el("span",null,p.nm||"No name"), el("span","bt-sub",p.em), el("span",/fail|unsure/.test(p.st)?"bt-bad":null,FW_P[p.st]+(p.t?" "+fmtD(p.t):"")+(p.err?": "+p.err:"")), el("span","bt-sub",p.o?fmtDT(p.o):"–"), el("span","bt-sub",p.c?fmtDT(p.c):"–")); t.append(x); });
  c.append(t); if(L.length>500) c.append(el("p","hint","Showing 500 of "+L.length+"."));
}

// ----- owners -----
function fwWho(c){
  const lead=isAtLeast("lead"), O=FW.o; if(!O) return;
  const out=new Set(FW.s.out.map(o=>o.em)), inc=new Set(FW.s.inc.map(o=>o.em)), of=k=>k==="no"?O.noem:k==="out"?FW.s.out:k==="own"?fwTo():O.rows.filter(r=>r.st===k && !out.has(r.em) && !inc.has(r.em));
  c.append(el("p","hint","Firmware and documentation updates use this one list. Built from your shipped orders. A Trickler still in the mail is left out until the carrier says it was delivered, or 30 days pass. Two orders with the same email count as one person."));
  const chips=el("div","qchips"); [["own","Gets updates"],["way","On the way"],["check","To check"],["no","No email"],["out","Opted out"]].forEach(([k,t])=>{ const b=el("button","qchip",t+" "+of(k).length); b.type="button"; b.setAttribute("aria-pressed",String(FW.f===k)); b.onclick=()=>{ FW.f=k; fwDraw(); }; chips.append(b); }); c.append(chips);
  const hint={check:"These are early $0 pre-orders marked as shipped, but there's no shipping label and no Trickler purchase under that email. Tick \"Has one\" for anyone who has a Trickler.", no:"Shipped, but no usable email address on the order. Add their email below if you have it.", out:"They won't get firmware or documentation emails."}[FW.f]; if(hint) c.append(el("p","hint",hint));
  const q=xIn(FW.q,"Search name, email or order","260px"); q.setAttribute("aria-label","Search name, email or order"); q.oninput=()=>{ FW.q=q.value; draw(); }; c.append(rowOf(q));
  if(lead){ const em=xIn("","Email","230px"), nm=xIn("","Name","160px"); em.type="email"; em.setAttribute("aria-label","Email of an owner to add"); nm.setAttribute("aria-label","Name of an owner to add"); c.append(rowOf(el("span",null,"Add an owner"), em, nm, xBtn("Add",async()=>{ if(await fwAct("person",{em:em.value,nm:nm.value,act:"add"},"Added")) fwDraw(); }))); }
  const t=el("div","bt-table x-fwo"); c.append(t);
  const draw=()=>{ const s=FW.q.trim().toLowerCase(), L=of(FW.f).filter(p=>!s||((p.nm||"")+" "+(p.em||"")+" #"+(p.n||"")).toLowerCase().includes(s)); t.textContent=""; const h=el("div","bt-row bt-h"); ["Name","Email","Order",""].forEach(x=>h.append(el("span",null,x))); t.append(h);
    L.slice(0,300).forEach(p=>{ const r=el("div","bt-row"); r.style.cursor="default"; const go=(a,label,msg)=>{ const b=xBtn(label,async()=>{ b.disabled=true; await fwAct("person",{em:p.em,nm:p.nm,act:a},msg); fwDraw(); }); return b; };
      const a=!lead||FW.f==="no"?el("span"):FW.f==="out"?go("in","Email again","Back on the list"):FW.f==="check"?go("add","Has one","Added"):FW.f==="own"&&inc.has(p.em)&&!p.st?go("unadd","Remove","Removed"):FW.f==="own"?go("out","Leave out","Left out"):el("span");
      r.append(el("span",null,p.nm||"No name"), el("span","bt-sub",p.em||"–"), el("span","bt-sub",FW.f==="out"?"By "+p.by+" "+fmtD(p.t):p.n?"#"+p.n+(p.d?" · "+poFd(p.d):"")+(p.q>1?" · "+p.q+" units":""):"Added by hand"), a); t.append(r); });
    if(!L.length) t.append(el("p","hint",fwReady()?"No one here.":"Still loading.")); if(L.length>300) t.append(el("p","hint","Showing 300 of "+L.length+". Search to find the rest.")); };
  draw();
  if(isAtLeast("admin")){ const n=xIn(FW.s.cfg.daily,"","80px"); n.type="number"; n.min="1"; n.setAttribute("aria-label","Update emails a day"); c.append(rowOf(el("span",null,"Update emails a day, firmware and documentation together"), n, xBtn("Save",async()=>{ if(await fwAct("cfg",{daily:+n.value},"Saved")) fwDraw(); })), el("p","hint","Resend's free plan allows 100 emails a day for everything the station sends, so 80 leaves room for order emails. Raise it, and the daily limit in Pre-orders > Settings, if you upgrade.")); }
}

// ===== tab wiring: Firmware, Documentation =====
const _renderBoard38=renderBoard, FW_TABS=[...IV_TABS,"tabInv"];
renderBoard=function(){
  const v=$("batchView"); if(!v) return; const on=fwOn(); [["tabFw","fw"],["tabDoc","doc"]].forEach(([id,k])=>{ const tb=$(id); if(tb) tb.setAttribute("aria-pressed", String(mode==="batch" && BT.view===k)); });
  if(!on) return _renderBoard38(); fwGo(BT.view);
  FW_TABS.forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); }); document.body.classList.remove("tm-on"); v.textContent=""; renderFw(v);
};
(function(){
  const after=$("tabPreorders"); if(!after || $("tabFw")) return;
  const tab=(id,k,tip)=>{ const b=el("button",null,FW_W[k].tab); b.id=id; b.type="button"; b.setAttribute("aria-pressed","false"); b.title=tip;
    b.onclick=()=>{ const was=BT.view===k&&mode==="batch"; BT.view=k; setMode("batch"); if(!was) renderBoard(); if(FW.s && !FW.dirty && !was) fwLoad(); }; return b; };
  after.after(tab("tabFw","fw","Email Trickler owners about a firmware update"), tab("tabDoc","doc","Email Trickler owners about a new or updated manual"));
  FW_TABS.forEach(id=>{ const e=$(id); if(!e) return; const o=e.onclick; e.onclick=ev=>{ if(fwOn()) BT.view="list"; o&&o(ev); }; });
})();
const _setMode38=setMode;
setMode=function(m){ if(m!=="batch"){ ["tabFw","tabDoc"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); }); } return _setMode38(m); };
setInterval(async()=>{ const r=FW.open&&fwRel(FW.open); if(document.hidden || !fwOn() || mode!=="batch" || !r || r.st!=="sending" || FW.busy) return; try{ FW.s=await apiJ("/api/x/fw/state"); if(FW.open===r.id && !document.querySelector(".mc-modal-open")) fwDraw(); }catch(e){} },30000);
window.addEventListener("beforeunload", e=>{ if(FW.dirty || Object.values(FW.keep).some(k=>k.dirty && k!==FW.keep[FW.k])){ e.preventDefault(); e.returnValue=""; } });
(function(){ const s=document.createElement("style"); s.textContent=
  ".x-fw.x-fwd .bt-row{grid-template-columns:minmax(180px,1.2fr) 90px minmax(170px,1fr) 100px 100px 100px}.x-fw .bt-row{grid-template-columns:120px 100px minmax(170px,1fr) 110px 110px 110px;align-items:center}.x-fwp .bt-row{grid-template-columns:30px minmax(120px,1fr) minmax(170px,1.4fr) 120px;align-items:center}"+
  ".x-fwr .bt-row{grid-template-columns:minmax(120px,1fr) minmax(170px,1.3fr) minmax(130px,1.2fr) 120px 120px;align-items:center;font-size:13.5px}.x-fwo .bt-row{grid-template-columns:minmax(120px,1fr) minmax(170px,1.3fr) minmax(130px,1fr) 110px;align-items:center}"+
  ".fw-two{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:18px;align-items:start}.fw-form{display:grid;gap:6px}.fw-form .hint{margin:0}.fw-form .btn{justify-self:start}.fw-form .row{margin-bottom:6px}.fw-two{margin:10px 0}.fw-two .po-demo{position:sticky;top:132px}.fw-two .po-frame{height:640px}.bt-bad{color:var(--bad)}"+
  "@media (max-width:1000px){.fw-two{grid-template-columns:minmax(0,1fr)}.fw-two .po-demo{position:static}}@media (max-width:900px){.x-fw .bt-row,.x-fw.x-fwd .bt-row,.x-fwr .bt-row,.x-fwo .bt-row{grid-template-columns:1fr 1fr}}";
  document.head.append(s); })();
