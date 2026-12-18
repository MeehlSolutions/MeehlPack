/* ---------- Phase 14: Trickler pre-order line, invite batches, tracked order-update emails ---------- */
const PO={sub:store.get("poSub")||"next", data:null, batches:null, busy:false, err:"", open:null, f:"waiting", q:"", pick:null, extra:[], idxBusy:false};
const PO_ST={waiting:["Waiting",""], invited:["Invited","warn"], bought:["Bought","ok"], cancelled:["Cancelled","bad"], done:["Fulfilled",""], skipped:["Pulled ahead",""]};
async function poLoad(refresh){
  if(PO.busy) return; PO.busy=true; PO.err="";
  try{ const [a,b]=await Promise.all([apiJ("/api/x/po/line"+(refresh?"?refresh=1":"")), apiJ("/api/x/po/batches")]); PO.data=a; PO.batches=b.batches||[]; }catch(e){ PO.err=errMsg(e); }
  PO.busy=false; if(BT.view==="preorders") renderBoard();
  const pg=PO.data&&PO.data.prog; if(pg && !pg.done && !PO.idxBusy && BT.view==="preorders") poIndex();
}
async function poIndex(){ // keep building the customer index (Squarespace orders) while this tab is open
  PO.idxBusy=true;
  try{ for(let i=0;i<40 && BT.view==="preorders";i++){ const r=await apiJ("/api/ship/custindex"); if(PO.data) PO.data.prog=r; if(BT.view==="preorders") renderBoard(); if(r.done || (r.sq && r.sq.err)) break; } }catch(e){}
  PO.idxBusy=false; if(BT.view==="preorders"){ PO.busy=false; await poLoad(); }
}
const poRows=()=>(PO.data&&PO.data.rows)||[];
const poBy=()=>{ const m=new Map(); poRows().forEach(x=>m.set(x.n,x)); return m; };
const poDays=t=>Math.floor((Date.now()-t)/86400000);
const poFd=d=>{ if(!d) return ""; const t=new Date(String(d).slice(0,10)+"T20:00:00Z"); return t.toLocaleDateString(undefined,{month:"numeric",day:"numeric",year:"2-digit",timeZone:"UTC"}); };
function poInBatch(){ const s=new Set(); (PO.batches||[]).forEach(b=>b.people.forEach(p=>{ if(!(p.s&&p.s.i)) s.add(p.n); })); return s; }
function poStats(b){ const by=poBy(); const ev=b.ev||{}; const o={n:b.people.length, sent:0, opened:0, clicked:0, bought:0, units:0, rem:0, bounced:0, remDue:0};
  const cfg=(PO.data&&PO.data.cfg)||{};
  b.people.forEach(p=>{ const s=p.s||{}; if(s.i) o.sent++; if(s.r) o.rem++; const e=ev[p.n]; if(e&&e.o) o.opened++; if(e&&e.c) o.clicked++; if(/bounced|complained/.test(p.le||"")) o.bounced++;
    const x=by.get(p.n); if(x && x.st==="bought" && s.i){ o.bought++; o.units+=x.q||1; }
    if(s.i && !s.r && !(x&&/bought|cancelled/.test(x.st)) && poDays(s.i.t)>=(cfg.remind||4)) o.remDue++; });
  return o; }

function renderPreorders(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const hl=el("div"); hl.append(el("div","order-no","Trickler pre-orders"), el("div","who","The pre-order line, invite batches and order-update emails from your own address, with opens and clicks."));
  head.append(hl, xBtn(PO.busy?"Loading…":"Refresh",()=>poLoad(true))); c.append(head);
  if(PO.err) c.append(el("div","err",PO.err));
  if(!PO.data){ c.append(el("p","hint","Loading…")); poLoad(true); return; }
  const D=PO.data, cnt=D.counts||{}, cfg=D.cfg||{};
  const pg=D.prog;
  if(pg && pg.sq && pg.sq.err==="no_permission") c.append(el("div","err","The Squarespace API key can't read website orders, so the pre-order line is empty. In Squarespace: Settings > Developer API keys > edit the key, tick Orders (read), save. Then press Refresh."));
  else if(pg && !pg.done) c.append(el("div","note-box","Reading all website orders… "+(pg.sq?pg.sq.count:0)+" so far"+(PO.idxBusy?" (keep this tab open)":"")+". The line fills in when it's done."));
  if(!D.mail) c.append(el("div","err","Email sending isn't set up (RESEND_API_KEY)."));
  const tiles=el("div","eod-tiles"); const tile=(k,v2,sub)=>{ const t=el("div","eod-tile"); t.append(el("div","k",k), el("div","v",String(v2))); if(sub) t.append(el("div","bt-sub",sub)); tiles.append(t); };
  tile("Waiting", cnt.waiting||0, (cnt.wunits||0)+" units");
  tile("Invited, not bought", cnt.invited||0, "");
  tile("Bought", cnt.bought||0, "after pre-ordering");
  tile("Inviting through", "#"+cfg.through, cfg.updated?"updated "+poFd(cfg.updated):"");
  tile("Emails today", (D.today||0)+" / "+(cfg.daily||100), "daily limit");
  c.append(tiles);
  const subs=el("div","g-subs"); [["next","Next batch"],["batches","Batches"],["line","Whole line"],["set","Settings"]].forEach(([k,t])=>{ if(k==="set" && !isAtLeast("admin")) return;
    const b=el("button","btn sm "+(PO.sub===k?"":"ghost"),t); b.type="button"; b.onclick=()=>{ PO.sub=k; PO.open=null; store.set("poSub",k); renderBoard(); }; subs.append(b); }); c.append(subs);
  if(PO.open){ const b=(PO.batches||[]).find(x=>x.id===PO.open); if(b) return poBatch(c,b); PO.open=null; }
  if(PO.sub==="next") return poNext(c); if(PO.sub==="batches") return poBatchList(c); if(PO.sub==="line") return poLine(c); return poSettings(c);
}

// ----- next batch -----
function poNext(c){
  const cfg=PO.data.cfg; const held=poInBatch();
  const wait=poRows().filter(x=>x.st==="waiting" && !held.has(x.n) && x.em);
  if(!PO.pick || PO.pick.size==null){ PO.pick={size:cfg.size||50, off:new Set()}; }
  c.append(el("p","hint","The next people in line after #"+cfg.through+", oldest first. Cancelled pre-orders, people who already bought (same email, or same name and town) and anyone already in an unsent batch are left out. Untick anyone you want to hold back."));
  const sz=xIn(PO.pick.size,"","80px"); sz.type="number"; sz.min="1"; sz.max="100"; sz.onchange=()=>{ PO.pick.size=Math.max(1,Math.min(100,parseInt(sz.value,10)||50)); renderBoard(); };
  const add=xIn("","Add order # ahead of the line","220px");
  const addGo=xBtn("Add",()=>{ const n=add.value.replace(/[^0-9]/g,""); const x=poBy().get(n); if(!x) return MC.toast("#"+n+" isn't a Trickler pre-order","bad"); if(/bought|cancelled/.test(x.st)) return MC.toast("#"+n+" is "+PO_ST[x.st][0].toLowerCase(),"bad"); if(!PO.extra.includes(n)) PO.extra.push(n); renderBoard(); });
  c.append(rowOf(el("span",null,"Batch size"), sz, add, addGo));
  const take=wait.slice(0,PO.pick.size); const extra=PO.extra.map(n=>poBy().get(n)).filter(Boolean).filter(x=>!take.includes(x));
  const list=[...extra, ...take];
  if(!list.length){ c.append(el("p","hint", poRows().length?"No one is waiting. Everyone in line has been invited.":"No pre-orders loaded yet.")); return; }
  const t=el("div","bt-table x-po"); const h=el("div","bt-row bt-h"); ["","Pre-order","Placed","Name","Email","Qty","Where"].forEach(s=>h.append(el("span",null,s))); t.append(h);
  list.forEach(x=>{ const r=el("div","bt-row"); r.style.cursor="default"; const cb=el("input"); cb.type="checkbox"; cb.checked=!PO.pick.off.has(x.n); cb.onchange=()=>{ cb.checked?PO.pick.off.delete(x.n):PO.pick.off.add(x.n); cntEl.textContent=sel().length+" people"; };
    r.append(cb, el("b",null,"#"+x.n+(PO.extra.includes(x.n)?" ★":"")), el("span","bt-sub",poFd(x.d)), el("span",null,x.nm), el("span","bt-sub",x.em), el("span",null,String(x.q)), el("span","bt-sub",[x.ci,x.stt,x.cc!=="US"?x.cc:""].filter(Boolean).join(", "))); t.append(r); });
  const sel=()=>list.filter(x=>!PO.pick.off.has(x.n));
  const cntEl=el("b",null,sel().length+" people");
  const upto=take.length?take[take.length-1].n:"";
  const go=xBtn("Create batch",async()=>{ const s=sel(); if(!s.length) return MC.toast("Pick at least one","bad"); go.disabled=true;
    try{ const r=await apiJ("/api/x/po/batch",{action:"create", nums:s.map(x=>x.n), upto}); PO.extra=[]; PO.pick=null; PO.batches.unshift(r.batch); PO.open=r.batch.id; PO.sub="batches"; store.set("poSub","batches"); renderBoard(); MC.toast("Batch created. Preview it, then send.","ok"); }
    catch(e){ go.disabled=false; MC.toast(errMsg(e),"bad"); } },"");
  if(!isAtLeast("lead")){ go.disabled=true; go.title="Needs a Lead or Admin"; }
  c.append(t, rowOf(cntEl, el("span","bt-sub","Banner moves to #"+(upto||cfg.through)+" after the batch is sent."), go));
}

// ----- batches -----
function poBatchList(c){
  const L=PO.batches||[];
  c.append(el("p","hint","Each batch gets its own order-update email. Opens are counted when the email's images load (Apple Mail can show \"opened\" on its own; Gmail counts when it's really opened). Clicks are counted on the buy button."));
  if(!L.length){ c.append(el("p","hint","No batches yet. Start one on Next batch.")); return; }
  const t=el("div","bt-table x-pob"); const h=el("div","bt-row bt-h"); ["Batch","Created","People","Sent","Opened","Clicked","Bought","Reminders"].forEach(s=>h.append(el("span",null,s))); t.append(h);
  L.forEach(b=>{ const s=poStats(b); const r=el("div","bt-row"); r.onclick=()=>{ PO.open=b.id; renderBoard(); poBatchEv(b.id); };
    const pct=(a)=>s.sent?Math.round(a*100/s.sent)+"%":"";
    r.append(el("b",null,b.id), el("span","bt-sub",fmtDT(b.t)+" · "+(b.by||"")), el("span",null,String(s.n)), el("span",null,s.sent?s.sent+(s.sent<s.n?" of "+s.n:""):"Not sent"),
      el("span",null,b.ev?s.opened+" "+pct(s.opened):"…"), el("span",null,b.ev?s.clicked+" "+pct(s.clicked):"…"), el("span",s.bought?"bt-ok":null,s.bought+" "+pct(s.bought)), el("span","bt-sub",s.rem?s.rem+" sent":(s.remDue?s.remDue+" due":""))); t.append(r); });
  c.append(t);
}
async function poBatchEv(id){ try{ const r=await apiJ("/api/x/po/batches?id="+encodeURIComponent(id)); const nb=(r.batches||[]).find(x=>x.id===id); const i=PO.batches.findIndex(x=>x.id===id); if(nb&&i>=0){ PO.batches[i]=nb; if(BT.view==="preorders") renderBoard(); } }catch(e){} }
function poFill(tpl, p){ const cfg=PO.data.cfg; const v={first:(String(p.nm||"").trim().split(/\s+/)[0]||"there").replace(/^./,m=>m.toUpperCase()), name:p.nm, order:p.n, date:new Date(String(p.d).slice(0,10)+"T20:00:00Z").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}), qty:p.q||1, buy_link:cfg.buyUrl, line_link:location.origin+"/line", qty_line:(p.q||1)>1?"You reserved "+p.q+" units on this pre-order.":""};
  return String(tpl||"").replace(/\{(\w+)\}/g,(m,k)=>v[k]!=null?String(v[k]):m).replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim(); }
function poPreview(b, kind){
  const cfg=PO.data.cfg; const p=b.people[0]; if(!p) return;
  const m=modal((kind==="r"?"Reminder":"Invite")+" preview · "+b.id, 640);
  m.box.append(el("div","bt-sub","From your order address (Orders > More > Email settings). Shown for #"+p.n+" "+p.nm+". Each person gets their own name, order # and date."),
    lblEl("Subject"), el("div","bo-prev",poFill(kind==="r"?cfg.rsubject:cfg.subject,p)), lblEl("Message"), el("div","bo-prev",poFill(kind==="r"?cfg.rbody:cfg.body,p)),
    el("p","hint","The link becomes a blue \"Buy your Trickler\" button. Change the wording in Pre-orders > Settings."), rowOf(cancelBtn(m.close)));
}
async function poSend(b, kind, nums, btn){
  const total=nums.length; let done=0; btn.disabled=true;
  try{ for(let i=0;i<nums.length;i+=25){ btn.textContent="Sending "+done+" of "+total+"…"; const r=await apiJ("/api/x/po/send",{id:b.id, kind, nums:nums.slice(i,i+25)}); done+=r.sent||0; const j=PO.batches.findIndex(x=>x.id===b.id); if(j>=0) PO.batches[j]=Object.assign(r.batch,{ev:PO.batches[j].ev}); }
    MC.toast("Sent "+done+" email"+(done===1?"":"s"),"ok"); }
  catch(e){ MC.toast((done?"Sent "+done+", then stopped: ":"")+errMsg(e),"bad"); }
  await poLoad(); poBatchEv(b.id);
}
function poBatch(c,b){
  const cfg=PO.data.cfg; const by=poBy(); const s=poStats(b); const ev=b.ev||{};
  c.append(rowOf(xBtn("← All batches",()=>{ PO.open=null; PO.sub="batches"; renderBoard(); }), el("b",null,b.id), el("span","bt-sub","Created "+fmtDT(b.t)+" by "+(b.by||"")+(b.upto?" · banner goes to #"+b.upto:""))));
  const tiles=el("div","eod-tiles"); const tile=(k,v2)=>{ const t=el("div","eod-tile"); t.append(el("div","k",k), el("div","v",String(v2))); tiles.append(t); };
  const pct=a=>s.sent?" ("+Math.round(a*100/s.sent)+"%)":"";
  tile("People",s.n); tile("Emailed",s.sent); tile("Opened",s.opened+pct(s.opened)); tile("Clicked",s.clicked+pct(s.clicked)); tile("Bought",s.bought+pct(s.bought)); if(s.bounced) tile("Bounced",s.bounced);
  c.append(tiles);
  const lead=isAtLeast("lead");
  const unsent=b.people.filter(p=>!(p.s&&p.s.i) && !/bought|cancelled/.test((by.get(p.n)||{}).st||"")).map(p=>p.n);
  const remN=b.people.filter(p=>p.s&&p.s.i&&!p.s.r&&!/bought|cancelled/.test((by.get(p.n)||{}).st||"")).map(p=>p.n);
  const acts=el("div","row"); acts.style.flexWrap="wrap";
  acts.append(xBtn("Preview invite",()=>poPreview(b,"i")));
  if(unsent.length){ let ask=false; const sb=xBtn("Send invites to "+unsent.length,()=>{ if(!ask){ ask=true; sb.textContent="Tap again to email "+unsent.length+" people"; sb.className="btn sm buy"; return; } poSend(b,"i",unsent,sb); },""); if(!lead||!PO.data.mail) sb.disabled=true; acts.append(sb); }
  if(s.sent){ acts.append(xBtn("Preview reminder",()=>poPreview(b,"r")));
    if(remN.length){ const first=Math.min(...b.people.filter(p=>p.s&&p.s.i).map(p=>p.s.i.t)); const due=poDays(first)>=(cfg.remind||4);
      let ask=false; const rb=xBtn("Send reminder to "+remN.length+" not bought"+(due?"":" (early)"),()=>{ if(!ask){ ask=true; rb.textContent="Tap again to remind "+remN.length+" people"; rb.className="btn sm buy"; return; } poSend(b,"r",remN,rb); }); if(!lead||!PO.data.mail) rb.disabled=true; acts.append(rb); }
    acts.append(xBtn("Check delivery",async(e)=>{ const bt=e.target; bt.disabled=true; try{ const r=await apiJ("/api/x/po/delivery",{id:b.id}); const j=PO.batches.findIndex(x=>x.id===b.id); if(j>=0) PO.batches[j]=Object.assign(r.batch,{ev:PO.batches[j].ev}); MC.toast("Checked "+r.checked,"ok"); renderBoard(); }catch(err){ bt.disabled=false; MC.toast(errMsg(err),"bad"); } }));
  }
  acts.append(xBtn("Refresh opens",()=>poBatchEv(b.id)));
  if(!s.sent && !s.rem && lead){ let ask=false; const del=xBtn("Delete batch",async()=>{ if(!ask){ ask=true; del.textContent="Tap again to delete"; return; } try{ await apiJ("/api/x/po/batch",{action:"delete", id:b.id}); PO.batches=PO.batches.filter(x=>x.id!==b.id); PO.open=null; renderBoard(); }catch(e){ MC.toast(errMsg(e),"bad"); } }); acts.append(del); }
  c.append(acts);
  if(!b.ev) c.append(el("p","hint","Loading opens…"));
  const t=el("div","bt-table x-pop"); const h=el("div","bt-row bt-h"); ["Pre-order","Name","Email","Qty","Emailed","Opened","Clicked","Now",""].forEach(x=>h.append(el("span",null,x))); t.append(h);
  b.people.forEach(p=>{ const x=by.get(p.n)||{}; const e=ev[p.n]||{}; const S=p.s||{}; const r=el("div","bt-row"); r.style.cursor="default";
    const now=x.st==="bought"?el("span","bt-ok","Bought #"+x.bn+(x.bd?" "+poFd(x.bd):"")):/bounced|complained/.test(p.le||"")?el("span","tag bad",p.le):x.st?stTag(PO_ST,x.st):el("span","bt-sub","");
    const sentTxt=(S.i?fmtD(S.i.t):"Not yet")+(S.r?" · reminded "+fmtD(S.r.t):"")+(p.le&&!/bounced|complained/.test(p.le)?" · "+p.le:"");
    const rm=(!S.i && lead)?xBtn("Remove",async()=>{ try{ const r2=await apiJ("/api/x/po/batch",{action:"remove", id:b.id, n:p.n}); const j=PO.batches.findIndex(y=>y.id===b.id); PO.batches[j]=Object.assign(r2.batch,{ev:PO.batches[j].ev}); renderBoard(); }catch(err){ MC.toast(errMsg(err),"bad"); } }):el("span");
    r.append(el("b",null,"#"+p.n), el("span",null,p.nm), el("span","bt-sub",p.em), el("span",null,String(p.q||1)), el("span","bt-sub",sentTxt),
      el("span",e.o?"bt-ok":"bt-sub",e.o?fmtDT(e.o)+(e.oc>1?" ×"+e.oc:""):"–"), el("span",e.c?"bt-ok":"bt-sub",e.c?fmtDT(e.c):"–"), now, rm); t.append(r); });
  c.append(t);
}

// ----- whole line -----
function poLine(c){
  const R=poRows(); const cnt=PO.data.counts||{};
  const chips=el("div","qchips"); [["waiting","Waiting"],["invited","Invited"],["bought","Bought"],["cancelled","Cancelled"],["done","Fulfilled"],["skipped","Pulled ahead"],["all","All"]].forEach(([k,t])=>{ const n=k==="all"?R.length:(cnt[k]||0); const b=el("button","qchip"+(PO.f===k?" on":""),t); b.append(el("i",null,String(n))); b.type="button"; b.onclick=()=>{ PO.f=k; renderBoard(); }; chips.append(b); });
  const q=xIn(PO.q,"Search: order #, name, email"); q.style.maxWidth="340px"; q.oninput=()=>{ PO.q=q.value; clearTimeout(PO.qt); PO.qt=setTimeout(()=>{ renderBoard(); const n=document.querySelector("#batchView input.txt"); if(n){ n.focus(); n.setSelectionRange(n.value.length,n.value.length); } },250); };
  c.append(rowOf(q), chips);
  const words=String(PO.q||"").toLowerCase().split(/\s+/).filter(Boolean);
  const L=R.filter(x=>(PO.f==="all"||x.st===PO.f) && words.every(w=>("#"+x.n+" "+x.nm+" "+x.em+" "+x.ci).toLowerCase().includes(w)));
  if(!L.length){ c.append(el("p","hint","Nothing here.")); return; }
  const waitPos=new Map(); let i=0; R.forEach(x=>{ if(x.st==="waiting") waitPos.set(x.n,++i); });
  const t=el("div","bt-table x-pol"); const h=el("div","bt-row bt-h"); ["Pre-order","Placed","Name","Email","Qty","Status","Detail"].forEach(s=>h.append(el("span",null,s))); t.append(h);
  L.slice(0,400).forEach(x=>{ const r=el("div","bt-row"); r.style.cursor="default";
    const det=x.st==="bought"?"Bought #"+x.bn+" "+poFd(x.bd)+(x.bq&&x.bq<x.q?" ("+x.bq+" of "+x.q+")":""):x.st==="waiting"?"Place "+waitPos.get(x.n):x.st==="invited"?(x.ib==="earlier"?"Invited before this system":"Batch "+x.ib+" "+(x.it?fmtD(x.it):"")+(x.ir?" · reminded":"")):"";
    r.append(el("b",null,"#"+x.n), el("span","bt-sub",poFd(x.d)), el("span",null,x.nm), el("span","bt-sub",x.em), el("span",null,String(x.q)), stTag(PO_ST,x.st), el("span","bt-sub",det)); t.append(r); });
  c.append(t); if(L.length>400) c.append(el("p","hint","Showing the first 400 of "+L.length+". Search to narrow it down."));
}

// ----- settings (Admin) -----
function poSettings(c){
  const cfg=PO.data.cfg; const err=xErr(c);
  const f={}; const num=(k,lab,w)=>{ const i=xIn(cfg[k],"",w||"100px"); i.type="number"; f[k]=i; return [el("span",null,lab), i]; };
  c.append(el("div","qhead","Line"), rowOf(...num("through","Inviting through #"), ...num("size","Batch size"), ...num("remind","Reminder after (days)"), ...num("daily","Daily email limit")));
  c.append(el("p","hint","\"Inviting through\" moves by itself when a batch is fully sent. Keep the daily limit at 100 on Resend's free plan."));
  f.buyUrl=xIn(cfg.buyUrl,"https://www.meehlsolutions.com/..."); c.append(lblEl("Buy link (where the button goes)"), f.buyUrl);
  f.skip=xIn((cfg.skip||[]).join(", "),"e.g. 2578"); f.legacy=xIn((cfg.legacy||[]).join(", "),"e.g. 3922");
  c.append(lblEl("Pulled ahead (got a Trickler another way; never email)"), f.skip, lblEl("Already invited before this system (above #"+cfg.legacyThrough+")"), f.legacy);
  c.append(el("div","qhead","Invite email"), el("p","hint","Fill-ins: {first} {name} {order} {date} {qty} {qty_line} {buy_link} {line_link}. Put {buy_link} on its own line to make it a button."));
  f.subject=xIn(cfg.subject,""); f.body=el("textarea","bt-ta"); f.body.value=cfg.body; f.body.style.minHeight="220px";
  c.append(lblEl("Subject"), f.subject, lblEl("Message"), f.body);
  c.append(el("div","qhead","Reminder email"));
  f.rsubject=xIn(cfg.rsubject,""); f.rbody=el("textarea","bt-ta"); f.rbody.value=cfg.rbody; f.rbody.style.minHeight="180px";
  c.append(lblEl("Subject"), f.rsubject, lblEl("Message"), f.rbody);
  const save=xBtn("Save settings",async()=>{ save.disabled=true; const o={}; ["through","size","remind","daily"].forEach(k=>o[k]=+f[k].value); ["buyUrl","subject","body","rsubject","rbody","skip","legacy"].forEach(k=>o[k]=f[k].value);
    try{ const r=await apiJ("/api/x/po/cfg",o); PO.data.cfg=r.cfg; err(""); MC.toast("Saved","ok"); poLoad(); }catch(e){ err(errMsg(e)); } save.disabled=false; },"");
  let ask=false; const reset=xBtn("Reset email text",async()=>{ if(!ask){ ask=true; reset.textContent="Tap again to reset the wording"; return; } try{ const r=await apiJ("/api/x/po/cfg",{reset:true}); PO.data.cfg=r.cfg; renderBoard(); }catch(e){ err(errMsg(e)); } });
  c.append(rowOf(save, reset));
  c.append(el("div","qhead","Website"));
  const lp=location.origin+"/line"; const a=el("a",null,lp); a.href=lp; a.target="_blank"; a.rel="noopener";
  const p1=el("p","hint","Place-in-line page for customers (order # + email): "); p1.append(a); c.append(p1);
  const snip="<script>\n(function(){var e=document.querySelector('.mh .status a span:not(.dot)');if(!e)return;fetch('"+location.origin+"/api/pub/po-status').then(function(r){return r.json()}).then(function(s){if(!s||!s.through)return;var f=function(d,o){return new Date(d+'T20:00:00Z').toLocaleDateString('en-US',Object.assign({timeZone:'UTC'},o))};var b=e.querySelector('b');e.textContent='';if(b)e.appendChild(b);e.appendChild(document.createTextNode(' through #'+s.through+(s.placed?' (placed '+f(s.placed,{month:'long',day:'numeric'})+')':'')+(s.updated?' \\u00b7 Updated '+f(s.updated,{month:'short',day:'numeric'}):'')+' \\u2192'));}).catch(function(){});})();\n<\/script>";
  const ta=el("textarea","bt-ta"); ta.value=snip; ta.readOnly=true; ta.style.minHeight="110px";
  c.append(el("p","hint","The home-page banner (\"Pre-orders shipping now through #…\") reads the number from here, so it moves by itself when a batch is sent. This code sits in Squarespace: Website > Website Tools > Code Injection > Footer."), ta, rowOf(xBtn("Copy banner code",()=>{ navigator.clipboard&&navigator.clipboard.writeText(snip); MC.toast("Copied","ok"); })));
}

// ===== tab wiring: Pre-orders =====
const _renderBoard14=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const tp=$("tabPreorders"); if(tp) tp.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="preorders"));
  if(BT.view==="preorders"){ ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders","tabAnalytics","tabExport","tabService"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); }); v.textContent=""; return renderPreorders(v); }
  _renderBoard14();
};
(function(){
  const after=$("tabService")||$("tabExport")||$("tabBatch"); if(!after || $("tabPreorders")) return;
  const b=el("button",null,"Pre-orders"); b.id="tabPreorders"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="Trickler pre-order line and invite emails";
  b.onclick=()=>{ BT.view="preorders"; setMode("batch"); renderBoard(); poLoad(!PO.data); };
  after.after(b);
  ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders","tabAnalytics","tabExport","tabService"].forEach(id=>{ const e=$(id); if(!e) return; const o2=e.onclick; e.onclick=(ev)=>{ if(BT.view==="preorders") BT.view="list"; o2&&o2(ev); }; });
})();
const _setMode14=setMode;
setMode=function(m){ if(m!=="batch"){ const e=$("tabPreorders"); if(e) e.setAttribute("aria-pressed","false"); } return _setMode14(m); };
(function(){ const s=document.createElement("style"); s.textContent=
  ".x-po .bt-row{grid-template-columns:30px 90px 80px minmax(130px,1fr) minmax(180px,1.4fr) 50px minmax(120px,1fr);align-items:center}"+
  ".x-pob .bt-row{grid-template-columns:130px 170px 70px 90px 90px 90px 90px minmax(90px,1fr);align-items:center}"+
  ".x-pop .bt-row{grid-template-columns:80px minmax(120px,1fr) minmax(170px,1.3fr) 40px minmax(120px,1fr) 110px 110px minmax(110px,1fr) 80px;align-items:center;font-size:13.5px}"+
  ".x-pol .bt-row{grid-template-columns:80px 80px minmax(130px,1fr) minmax(180px,1.4fr) 45px 110px minmax(140px,1.2fr);align-items:center;font-size:13.5px}"+
  "@media (max-width:900px){.x-po .bt-row,.x-pob .bt-row,.x-pop .bt-row,.x-pol .bt-row{grid-template-columns:1fr 1fr}}";
  document.head.append(s); })();
