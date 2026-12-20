/* ---------- Phase 14: Trickler pre-order line, invite batches, tracked order-update emails ---------- */
const PO={sub:store.get("poSub")||"next", data:null, batches:null, busy:false, err:"", open:null, f:"waiting", q:"", pick:null, extra:[], idxBusy:false};
const PO_ST={waiting:["Waiting",""], invited:["Invited","warn"], bought:["Bought","ok"], cancelled:["Cancelled","bad"], done:["Fulfilled",""], skipped:["Pulled ahead",""], released:["Released",""]};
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
function poStats(b){ const by=poBy(); const ev=b.ev||{}; const o={n:b.people.length, sent:0, opened:0, clicked:0, bought:0, units:0, rem:0, bounced:0, remDue:0, rel:0};
  const cfg=(PO.data&&PO.data.cfg)||{};
  b.people.forEach(p=>{ const s=p.s||{}; if(s.i) o.sent++; if(s.r) o.rem++; const e=ev[p.n]; if(e&&e.o) o.opened++; if(e&&e.c) o.clicked++; if(/bounced|complained/.test(p.le||"")) o.bounced++; if((by.get(p.n)||{}).st==="released") o.rel++;
    const x=by.get(p.n); if(x && x.st==="bought" && s.i){ o.bought++; o.units+=x.q||1; }
    if(s.i && !s.r && !(x&&/bought|cancelled|released/.test(x.st)) && poDays(s.i.t)>=(cfg.remind||4)) o.remDue++; });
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
  const subs=el("div","g-subs"); [["next","Next batch"],["rec","Recover"],["wait","Waiting for reply"],["batches","Batches"],["line","Whole line"],["set","Settings"]].forEach(([k,t])=>{ if(k==="set" && !isAtLeast("admin")) return;
    const b=el("button","btn sm "+(PO.sub===k?"":"ghost"),t); b.type="button"; b.onclick=()=>{ PO.sub=k; PO.open=null; store.set("poSub",k); renderBoard(); }; subs.append(b); }); c.append(subs);
  if(PO.open){ const b=(PO.batches||[]).find(x=>x.id===PO.open); if(b) return poBatch(c,b); PO.open=null; }
  if(PO.sub==="next") return poNext(c); if(PO.sub==="rec") return poRec(c); if(PO.sub==="wait") return poWait(c); if(PO.sub==="batches") return poBatchList(c); if(PO.sub==="line") return poLine(c); return poSettings(c);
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
  go.textContent="Save for later";
  const send=poSendBtn(()=>"Send to "+sel().length+" people now", ()=>sel().length, b=>{ const s2=sel(); PO.extra=[]; PO.pick=null; poCreateAndSend({nums:s2.map(x=>x.n), upto},"i",b); });
  const demo=el("div","card po-demo");
  const upd2=()=>{ cntEl.textContent=sel().length+" people"; send.textContent="Send to "+sel().length+" people now"; };
  t.querySelectorAll("input[type=checkbox]").forEach(cb=>cb.addEventListener("change",upd2));
  c.append(t, rowOf(cntEl, el("span","bt-sub","Banner moves to #"+(upto||cfg.through)+" after the batch is sent."), send, go), demo);
  poDemo(demo,"i",sel().map(x=>x.n));
}

// ----- batches -----
function poBatchList(c){
  const L=PO.batches||[];
  c.append(el("p","hint","Each batch gets its own order-update email. Opens are counted when the email's images load (Apple Mail can show \"opened\" on its own; Gmail counts when it's really opened). Clicks are counted on the buy button."));
  if(!L.length){ c.append(el("p","hint","No batches yet. Start one on Next batch.")); return; }
  const t=el("div","bt-table x-pob"); const h=el("div","bt-row bt-h"); ["Batch","Created","People","Sent","Opened","Clicked","Bought","Reminders"].forEach(s=>h.append(el("span",null,s))); t.append(h);
  L.forEach(b=>{ const s=poStats(b); const r=el("div","bt-row"); r.onclick=()=>{ PO.open=b.id; renderBoard(); poBatchEv(b.id); };
    const pct=(a)=>s.sent?Math.round(a*100/s.sent)+"%":"";
    r.append(el("b",null,b.id+(b.rec?" · last call":"")), el("span","bt-sub",fmtDT(b.t)+" · "+(b.by||"")), el("span",null,String(s.n)), el("span",null,s.sent?s.sent+(s.sent<s.n?" of "+s.n:""):"Not sent"),
      el("span",null,b.ev?s.opened+" "+pct(s.opened):"…"), el("span",null,b.ev?s.clicked+" "+pct(s.clicked):"…"), el("span",s.bought?"bt-ok":null,s.bought+" "+pct(s.bought)), el("span","bt-sub",(s.rem?s.rem+" sent":(s.remDue?s.remDue+" due":""))+(s.rel?" · "+s.rel+" released":""))); t.append(r); });
  c.append(t);
}
async function poBatchEv(id){ try{ const r=await apiJ("/api/x/po/batches?id="+encodeURIComponent(id)); const nb=(r.batches||[]).find(x=>x.id===id); const i=PO.batches.findIndex(x=>x.id===id); if(nb&&i>=0){ PO.batches[i]=nb; if(BT.view==="preorders") renderBoard(); } }catch(e){} }
function poFill(tpl, p){ const cfg=PO.data.cfg; const v={first:(String(p.nm||"").trim().split(/\s+/)[0]||"there").replace(/^./,m=>m.toUpperCase()), name:p.nm, order:p.n, date:new Date(String(p.d).slice(0,10)+"T20:00:00Z").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}), qty:p.q||1, buy_link:cfg.buyUrl, qty_line:(p.q||1)>1?"You reserved "+p.q+" units on this pre-order.":"", release_link:"(link: release my spot)", invited:p.iw?new Date(p.iw+"T20:00:00Z").toLocaleDateString("en-US",{month:"long",day:"numeric",year:"numeric",timeZone:"UTC"}):"an earlier date"};
  return String(tpl||"").replace(/\{(\w+)\}/g,(m,k)=>v[k]!=null?String(v[k]):m).replace(/[ \t]+\n/g,"\n").replace(/\n{3,}/g,"\n\n").trim(); }
// email demo: the real email as the customer will see it
function poDemo(box, kind, nums){
  box.textContent=""; if(!nums.length) return;
  const head=el("div","order-head"); const hl=el("div"); hl.append(el("div","qhead","Email preview"), el("div","bt-sub","Exactly what "+(nums.length>1?"each person":"they")+" will get. Each email has that person's own name, order # and date."));
  const sel=xSel(nums.slice(0,100).map(n=>{ const x=poBy().get(n)||{}; return [n,"#"+n+" "+(x.nm||"")]; }), nums[0]); sel.style.maxWidth="280px";
  head.append(hl, sel); box.append(head);
  const meta=el("div","po-meta"); const fr=document.createElement("iframe"); fr.className="po-frame"; fr.setAttribute("sandbox","allow-popups allow-popups-to-escape-sandbox"); fr.title="Email preview";
  box.append(meta, fr);
  const load=async()=>{ meta.textContent="Loading…"; try{ const r=await apiJ("/api/x/po/preview?kind="+kind+"&n="+encodeURIComponent(sel.value)); meta.textContent="";
      const row=(k,v)=>{ const d=el("div"); d.append(el("b",null,k+" "), el("span",null,v)); meta.append(d); };
      row("From:",r.from); row("To:",r.to); if(r.reply_to) row("Replies go to:",r.reply_to); row("Subject:",r.subject);
      fr.srcdoc=r.html.replace("<head>","<head><base target=\"_blank\">").replace(/<img [^>]*\/t\/o\/[^>]*>/,""); }
    catch(e){ meta.textContent=errMsg(e); } };
  sel.onchange=load; load();
}
async function poCreateAndSend(o, kind, btn){
  btn.disabled=true; btn.textContent="Creating…";
  try{ const r=await apiJ("/api/x/po/batch",Object.assign({action:"create"},o)); PO.batches.unshift(r.batch); PO.open=null; PO.sub=r.batch.rec?"wait":"batches"; store.set("poSub",PO.sub); await poSend(r.batch,"i",r.batch.people.map(p=>p.n),btn); renderBoard(); }
  catch(e){ btn.disabled=false; btn.textContent="Try again"; MC.toast(errMsg(e),"bad"); }
}
function poSendBtn(label, getN, run){
  let ask=false; const b=xBtn(label(),()=>{ const n=getN(); if(!n) return MC.toast("Pick at least one","bad"); if(!ask){ ask=true; b.textContent="Tap again to email "+n+" people now"; b.className="btn sm buy"; setTimeout(()=>{ if(ask&&!b.disabled){ ask=false; b.textContent=label(); b.className="btn sm"; } },6000); return; } run(b); },"");
  if(!isAtLeast("lead")||!PO.data.mail){ b.disabled=true; b.title=PO.data.mail?"Needs a Lead or Admin":"Email isn't set up"; }
  return b;
}
function poPreview(b, kind){
  if(b.people.length){ const m=modal((kind==="r"?"Reminder":b.rec?"Last call":"Invite")+" preview · "+b.id, 720); const box=el("div"); m.box.append(box, rowOf(cancelBtn(m.close))); poDemo(box, kind==="r"?"r":b.rec?"c":"i", b.people.map(p=>p.n)); return; }
  const cfg=PO.data.cfg; const p=b.people[0]; if(!p) return;
  const rc=b.rec&&kind==="i"; const m=modal((kind==="r"?"Reminder":rc?"Last call":"Invite")+" preview · "+b.id, 640);
  m.box.append(el("div","bt-sub","From your order address (Orders > More > Email settings). Shown for #"+p.n+" "+p.nm+". Each person gets their own name, order # and date."),
    lblEl("Subject"), el("div","bo-prev",poFill(rc?cfg.csubject:kind==="r"?cfg.rsubject:cfg.subject,p)), lblEl("Message"), el("div","bo-prev",poFill(rc?cfg.cbody:kind==="r"?cfg.rbody:cfg.body,p)),
    el("p","hint","The link becomes a blue \"Buy your Trickler\" button. Change the wording in Pre-orders > Settings."), rowOf(cancelBtn(m.close)));
}
async function poSend(b, kind, nums, btn){
  const total=nums.length; let done=0, stopErr=""; btn.disabled=true;
  try{ for(let i=0;i<nums.length;i+=25){ btn.textContent="Sending "+done+" of "+total+"…"; const r=await apiJ("/api/x/po/send",{id:b.id, kind, nums:nums.slice(i,i+25)}); done+=r.sent||0; const j=PO.batches.findIndex(x=>x.id===b.id); if(j>=0) PO.batches[j]=Object.assign(r.batch,{ev:PO.batches[j].ev}); }
    MC.toast("Sent "+done+" email"+(done===1?"":"s"),"ok"); }
  catch(e){ stopErr=errMsg(e); MC.toast((done?"Sent "+done+", then stopped: ":"")+stopErr,"bad"); }
  await poLoad(); await poBatchEv(b.id);
  poSentConfirm(b.id, kind, nums, stopErr);
}
// after a send: what really went out, read back from the batch
function poSentConfirm(id, kind, nums, stopErr){
  const b=(PO.batches||[]).find(x=>x.id===id); if(!b) return;
  const want=new Set(nums.map(String)); const ppl=b.people.filter(p=>want.has(String(p.n)));
  const key=kind==="r"?"r":"i"; const ok=ppl.filter(p=>p.s&&p.s[key]), bad=ppl.filter(p=>!(p.s&&p.s[key]));
  const what=kind==="r"?"reminder":b.rec?"last-call email":"invite";
  const m=modal(bad.length?"Some emails didn't go out":"Emails sent", 620);
  const fb=el("div","fb "+(bad.length?(ok.length?"warn":"bad"):"ok"));
  fb.textContent=ok.length+" of "+ppl.length+" "+what+(ppl.length===1?"":"s")+" went out"+(ok.length?" ("+fmtDT((ok[0].s[key]||{}).t||Date.now())+")":"")+".";
  m.box.append(fb);
  if(b.rec && kind!=="r" && ok.length) m.box.append(el("p","hint",ok.length+" "+(ok.length===1?"person has":"people have")+" moved off Recover into Waiting for reply. Anyone who buys or releases their spot drops off that list on its own."));
  if(kind==="i" && !b.rec && ok.length) m.box.append(el("p","hint","They now show as Invited. People who don't buy turn up in Recover after a few days."));
  if(bad.length){ m.box.append(el("div","qhead","Not sent")); const l=el("div","bt-sub"); l.textContent=bad.slice(0,30).map(p=>"#"+p.n+" "+p.nm+(p.le?" ("+p.le+")":"")).join(" · ")+(bad.length>30?" · and "+(bad.length-30)+" more":""); m.box.append(l);
    m.box.append(el("p","hint",(stopErr?"Stopped: "+stopErr+". ":"")+"Open the batch and send again to retry the ones that didn't go out.")); }
  const acts=[];
  if(b.rec && kind!=="r" && ok.length) acts.push(xBtn("Open Waiting for reply",()=>{ m.close(); PO.open=null; PO.sub="wait"; store.set("poSub","wait"); renderBoard(); },"sm"));
  acts.push(xBtn("Open the batch",()=>{ m.close(); PO.open=id; PO.sub="batches"; store.set("poSub","batches"); renderBoard(); },"ghost sm"));
  acts.push(cancelBtn(m.close)); m.box.append(rowOf(...acts));
}
// people who got a last call and haven't bought or released yet
function poWait(c){
  const by=poBy(); const rec=(PO.batches||[]).filter(b=>b.rec);
  if(!PO.wEv){ PO.wEv=true; rec.forEach(b=>{ if(!b.ev) poBatchEv(b.id); }); }
  const seen=new Map(); // latest last call per person
  rec.forEach(b=>b.people.forEach(p=>{ const t=p.s&&p.s.i&&p.s.i.t; if(!t) return; const o=seen.get(p.n); if(!o||o.t<t) seen.set(p.n,{p,b,t,e:(b.ev||{})[p.n]||{}}); }));
  const all=[...seen.values()].map(o=>Object.assign(o,{x:by.get(o.p.n)||{}}));
  const wait=all.filter(o=>!/bought|cancelled|released|done/.test(o.x.st||"")), bought=all.filter(o=>/bought|done/.test(o.x.st||"")), rel=all.filter(o=>o.x.st==="released");
  c.append(el("p","hint","Everyone who was sent a last-call email and hasn't bought or released their spot. When someone buys or taps Release, they drop off this list on its own. Clicked and opened come first: they're the best ones to call."));
  const tiles=el("div","eod-tiles"); const tile=(k,v)=>{ const t=el("div","eod-tile"); t.append(el("div","k",k), el("div","v",String(v))); tiles.append(t); };
  tile("Waiting for reply",wait.length); tile("Opened",wait.filter(o=>o.e.o).length); tile("Clicked",wait.filter(o=>o.e.c).length); tile("Bought after last call",bought.length); tile("Released",rel.length); c.append(tiles);
  // Released pre-orders are marked fulfilled in Squarespace automatically (no customer email); this retries any that didn't go through
  if(rel.length){ const fb=el("button","btn ghost sm","Mark released pre-orders fulfilled in Squarespace"); fb.type="button"; fb.title="Released people are marked fulfilled automatically (no email to the customer). This catches up any that failed.";
    fb.onclick=async()=>{ fb.disabled=true; fb.textContent="Working…"; try{ const r=await apiJ("/api/x/po/fulfill-released",{}); const ok=r.results.filter(x=>x.ok).length, bad=r.results.filter(x=>!x.ok);
      MC.toast(r.results.length?ok+" marked fulfilled"+(bad.length?", "+bad.length+" failed: "+bad.slice(0,3).map(x=>"#"+x.n+" "+x.err).join("; "):""):"All released pre-orders are already fulfilled in Squarespace", bad.length?"bad":"ok"); fb.textContent=r.left?"Mark released pre-orders fulfilled ("+r.left+" left)":"All released pre-orders fulfilled"; }
      catch(e){ MC.toast(errMsg(e),"bad"); fb.textContent="Mark released pre-orders fulfilled in Squarespace"; } fb.disabled=false; };
    c.append(el("p","hint","Released pre-orders are marked fulfilled in Squarespace right away (no email to the customer), so they drop off your open orders."), fb); }
  if(!wait.length){ c.append(el("p","hint",all.length?"No one is waiting. Everyone who got a last call has bought or released.":"No last-call emails sent yet. Send them from Recover.")); return; }
  wait.sort((a,b)=>(!!b.e.c-!!a.e.c)||(!!b.e.o-!!a.e.o)||a.t-b.t);
  const csv=()=>{ const q=v=>'"'+String(v==null?"":v).replace(/"/g,'""')+'"';
    const rows=[["Pre-order","Name","Email","Phone","Qty","Last call sent","Opened","Clicked"],...wait.map(o=>[o.p.n,o.p.nm,o.p.em,o.p.ph||o.x.ph||"",o.p.q||1,new Date(o.t).toLocaleDateString(),o.e.o?"yes":"no",o.e.c?"yes":"no"])];
    const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([rows.map(r=>r.map(q).join(",")).join("\n")],{type:"text/csv"})); a.download="waiting-for-reply.csv"; document.body.append(a); a.click(); a.remove(); };
  c.append(rowOf(xBtn("Download call list",csv,"ghost sm"), el("span","bt-sub",wait.length+(wait.length===1?" person":" people"))));
  const t=el("div","bt-table x-po po-wait"); const h=el("div","bt-row bt-h"); ["Pre-order","Last call","Name","Email","Phone","Opened / clicked"].forEach(x=>h.append(el("span",null,x))); t.append(h);
  wait.forEach(o=>{ const r=el("div","bt-row"); r.style.cursor="default"; const d=poDays(o.t);
    r.append(el("b",null,"#"+o.p.n), el("span","bt-sub",fmtD(o.t)+" · "+(d?d+" day"+(d===1?"":"s")+" ago":"today")), el("span",null,o.p.nm), el("span","bt-sub",o.p.em), el("span","bt-sub",o.p.ph||o.x.ph||""),
      el("span",o.e.c?"bt-ok":"bt-sub",o.e.c?"Clicked":o.e.o?"Opened":"Not opened yet")); t.append(r); });
  c.append(t);
}
function poBatch(c,b){
  const cfg=PO.data.cfg; const by=poBy(); const s=poStats(b); const ev=b.ev||{};
  c.append(rowOf(xBtn("← All batches",()=>{ PO.open=null; PO.sub="batches"; renderBoard(); }), el("b",null,b.id), el("span","bt-sub","Created "+fmtDT(b.t)+" by "+(b.by||"")+(b.upto?" · banner goes to #"+b.upto:""))));
  const tiles=el("div","eod-tiles"); const tile=(k,v2)=>{ const t=el("div","eod-tile"); t.append(el("div","k",k), el("div","v",String(v2))); tiles.append(t); };
  const pct=a=>s.sent?" ("+Math.round(a*100/s.sent)+"%)":"";
  tile("People",s.n); tile("Emailed",s.sent); if(b.rec) tile("Released",s.rel); tile("Opened",s.opened+pct(s.opened)); tile("Clicked",s.clicked+pct(s.clicked)); tile("Bought",s.bought+pct(s.bought)); if(s.bounced) tile("Bounced",s.bounced);
  c.append(tiles);
  const lead=isAtLeast("lead");
  const unsent=b.people.filter(p=>!(p.s&&p.s.i) && !/bought|cancelled|released/.test((by.get(p.n)||{}).st||"")).map(p=>p.n);
  const remN=b.people.filter(p=>p.s&&p.s.i&&!p.s.r&&!/bought|cancelled|released/.test((by.get(p.n)||{}).st||"")).map(p=>p.n);
  const acts=el("div","row"); acts.style.flexWrap="wrap";
  acts.append(xBtn(b.rec?"Preview last call":"Preview invite",()=>poPreview(b,"i")));
  if(unsent.length){ let ask=false; const sb=xBtn((b.rec?"Send last call to ":"Send invites to ")+unsent.length,()=>{ if(!ask){ ask=true; sb.textContent="Tap again to email "+unsent.length+" people"; sb.className="btn sm buy"; return; } poSend(b,"i",unsent,sb); },""); if(!lead||!PO.data.mail) sb.disabled=true; acts.append(sb); }
  if(s.sent){ acts.append(xBtn("Preview reminder",()=>poPreview(b,"r")));
    if(remN.length){ const first=Math.min(...b.people.filter(p=>p.s&&p.s.i).map(p=>p.s.i.t)); const due=poDays(first)>=(cfg.remind||4);
      let ask=false; const rb=xBtn("Send reminder to "+remN.length+" not bought"+(due?"":" (early)"),()=>{ if(!ask){ ask=true; rb.textContent="Tap again to remind "+remN.length+" people"; rb.className="btn sm buy"; return; } poSend(b,"r",remN,rb); }); if(!lead||!PO.data.mail) rb.disabled=true; acts.append(rb); }
    acts.append(xBtn("Check delivery",async(e)=>{ const bt=e.target; bt.disabled=true; try{ const r=await apiJ("/api/x/po/delivery",{id:b.id}); const j=PO.batches.findIndex(x=>x.id===b.id); if(j>=0) PO.batches[j]=Object.assign(r.batch,{ev:PO.batches[j].ev}); MC.toast("Checked "+r.checked,"ok"); renderBoard(); }catch(err){ bt.disabled=false; MC.toast(errMsg(err),"bad"); } }));
  }
  acts.append(xBtn("Refresh opens",()=>poBatchEv(b.id)));
  if(s.sent) acts.append(xBtn("Call list (CSV)",()=>poCallList(b)));
  if(!s.sent && !s.rem && lead){ let ask=false; const del=xBtn("Delete batch",async()=>{ if(!ask){ ask=true; del.textContent="Tap again to delete"; return; } try{ await apiJ("/api/x/po/batch",{action:"delete", id:b.id}); PO.batches=PO.batches.filter(x=>x.id!==b.id); PO.open=null; renderBoard(); }catch(e){ MC.toast(errMsg(e),"bad"); } }); acts.append(del); }
  c.append(acts);
  if(!b.ev) c.append(el("p","hint","Loading opens…"));
  const t=el("div","bt-table x-pop"); const h=el("div","bt-row bt-h"); ["Pre-order","Name","Email","Qty","Emailed","Opened","Clicked","Now",""].forEach(x=>h.append(el("span",null,x))); t.append(h);
  b.people.forEach(p=>{ const x=by.get(p.n)||{}; const e=ev[p.n]||{}; const S=p.s||{}; const r=el("div","bt-row"); r.style.cursor="default";
    const now=x.st==="released"?el("span","tag","Released "+(x.rt?fmtD(x.rt):"")):x.st==="bought"?el("span","bt-ok","Bought #"+x.bn+(x.bd?" "+poFd(x.bd):"")):/bounced|complained/.test(p.le||"")?el("span","tag bad",p.le):x.st?stTag(PO_ST,x.st):el("span","bt-sub","");
    const sentTxt=(S.i?fmtD(S.i.t):"Not yet")+(S.r?" · reminded "+fmtD(S.r.t):"")+(p.le&&!/bounced|complained/.test(p.le)?" · "+p.le:"");
    const rm=(!S.i && lead)?xBtn("Remove",async()=>{ try{ const r2=await apiJ("/api/x/po/batch",{action:"remove", id:b.id, n:p.n}); const j=PO.batches.findIndex(y=>y.id===b.id); PO.batches[j]=Object.assign(r2.batch,{ev:PO.batches[j].ev}); renderBoard(); }catch(err){ MC.toast(errMsg(err),"bad"); } }):el("span");
    r.append(el("b",null,"#"+p.n), el("span",null,p.nm), el("span","bt-sub",p.em), el("span",null,String(p.q||1)), el("span","bt-sub",sentTxt),
      el("span",e.o?"bt-ok":"bt-sub",e.o?fmtDT(e.o)+(e.oc>1?" ×"+e.oc:""):"–"), el("span",e.c?"bt-ok":"bt-sub",e.c?fmtDT(e.c):"–"), now, rm); t.append(r); });
  c.append(t);
}

// ----- recover: invited but never bought -----
function poRecHeld(){ const s=new Set(); (PO.batches||[]).forEach(b=>{ if(b.rec) b.people.forEach(p=>s.add(p.n)); }); return s; }
function poRec(c){
  const cfg=PO.data.cfg; const held=poRecHeld(); const dayMs=86400000;
  if(!PO.rp) PO.rp={size:Math.min(100,cfg.daily||100), min:5, off:new Set(), show:"new"};
  const invDate=x=>x.it?x.it:(x.iw?Date.parse(x.iw+"T20:00:00Z"):0);
  const all=poRows().filter(x=>x.st==="invited" && x.em);
  const done=all.filter(x=>held.has(x.n)), fresh=all.filter(x=>!held.has(x.n));
  const old=fresh.filter(x=>{ const t=invDate(x); return t && Date.now()-t>=PO.rp.min*dayMs; }).sort((a,b)=>invDate(a)-invDate(b)||(+a.n)-(+b.n));
  c.append(el("p","hint","People who were invited but haven't bought. A last-call email asks them to buy, or to release their spot with one tap (it shows a confirm page, so email scanners can't release it by accident). Releasing doesn't cancel anything in Squarespace; it just marks them Released here. Already sent or saved a last call: "+done.length+" (see Waiting for reply)."));
  const waves={}; fresh.forEach(x=>{ const t=invDate(x); const k=t?new Date(t).toLocaleDateString(undefined,{month:"short",day:"numeric"}):"unknown"; waves[k]=(waves[k]||0)+1; });
  const tiles=el("div","eod-tiles"); Object.entries(waves).forEach(([k,v])=>{ const t=el("div","eod-tile"); t.append(el("div","k","Invited "+k), el("div","v",String(v))); tiles.append(t); }); c.append(tiles);
  const sz=xIn(PO.rp.size,"","80px"); sz.type="number"; sz.onchange=()=>{ PO.rp.size=Math.max(1,Math.min(100,parseInt(sz.value,10)||100)); renderBoard(); };
  const mn=xIn(PO.rp.min,"","70px"); mn.type="number"; mn.onchange=()=>{ PO.rp.min=Math.max(0,parseInt(mn.value,10)||0); renderBoard(); };
  c.append(rowOf(el("span",null,"Group size"), sz, el("span",null,"Invited at least"), mn, el("span",null,"days ago")));
  const list=old.slice(0,PO.rp.size);
  if(!list.length){ c.append(el("p","hint","No one matches. Lower the days, or everyone is already in a last-call batch.")); return; }
  const t=el("div","bt-table x-po"); const h=el("div","bt-row bt-h"); ["","Pre-order","Invited","Name","Email","Qty","Phone"].forEach(x=>h.append(el("span",null,x))); t.append(h);
  const sel=()=>list.filter(x=>!PO.rp.off.has(x.n)); const cntEl=el("b",null,"");
  const upd=()=>{ cntEl.textContent=sel().length+" people"; };
  list.forEach(x=>{ const r=el("div","bt-row"); r.style.cursor="default"; const cb=el("input"); cb.type="checkbox"; cb.checked=!PO.rp.off.has(x.n); cb.onchange=()=>{ cb.checked?PO.rp.off.delete(x.n):PO.rp.off.add(x.n); upd(); };
    const t2=invDate(x); r.append(cb, el("b",null,"#"+x.n), el("span","bt-sub",t2?fmtD(t2):""), el("span",null,x.nm), el("span","bt-sub",x.em), el("span",null,String(x.q)), el("span","bt-sub",x.ph||"")); t.append(r); });
  upd();
  const go=xBtn("Create last-call batch",async()=>{ const s2=sel(); if(!s2.length) return MC.toast("Pick at least one","bad"); go.disabled=true;
    try{ const r=await apiJ("/api/x/po/batch",{action:"create", rec:true, nums:s2.map(x=>x.n)}); PO.rp=null; PO.batches.unshift(r.batch); PO.open=r.batch.id; PO.sub="batches"; store.set("poSub","batches"); renderBoard(); MC.toast("Batch created. Preview it, then send.","ok"); }
    catch(e){ go.disabled=false; MC.toast(errMsg(e),"bad"); } },"");
  if(!isAtLeast("lead")){ go.disabled=true; go.title="Needs a Lead or Admin"; }
  go.textContent="Save for later";
  const send=poSendBtn(()=>"Send last call to "+sel().length+" people now", ()=>sel().length, b=>{ const s2=sel(); PO.rp=null; poCreateAndSend({rec:true, nums:s2.map(x=>x.n)},"c",b); });
  const demo=el("div","card po-demo");
  t.querySelectorAll("input[type=checkbox]").forEach(cb=>cb.addEventListener("change",()=>{ send.textContent="Send last call to "+sel().length+" people now"; }));
  c.append(t, rowOf(cntEl, el("span","bt-sub",old.length+" match in total. Resend allows "+(cfg.daily||100)+" emails a day."), send, go), demo);
  poDemo(demo,"c",sel().map(x=>x.n));
}
function poCallList(b){
  const by=poBy(); const ev=b.ev||{}; const q=v=>'"'+String(v==null?"":v).replace(/"/g,'""')+'"';
  const rows=b.people.filter(p=>!/bought|cancelled|released/.test((by.get(p.n)||{}).st||"")).map(p=>{ const x=by.get(p.n)||{}; const e=ev[p.n]||{};
    return [p.n, p.nm, p.em, p.ph||x.ph||"", p.q||1, poFd(p.d), e.o?"yes":"no", e.c?"yes":"no", /bounced|complained/.test(p.le||"")?p.le:""]; });
  rows.sort((a,b2)=>(b2[7]==="yes")-(a[7]==="yes")||(b2[6]==="yes")-(a[6]==="yes"));
  const csv=[["Pre-order","Name","Email","Phone","Qty","Placed","Opened","Clicked","Bounced"],...rows].map(r=>r.map(q).join(",")).join("\n");
  const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([csv],{type:"text/csv"})); a.download="call-list-"+b.id+".csv"; document.body.append(a); a.click(); a.remove();
  MC.toast(rows.length+" people on the call list (clicked first, then opened)","ok");
}

// ----- whole line -----
function poLine(c){
  const R=poRows(); const cnt=PO.data.counts||{};
  const chips=el("div","qchips"); [["waiting","Waiting"],["invited","Invited"],["bought","Bought"],["cancelled","Cancelled"],["done","Fulfilled"],["skipped","Pulled ahead"],["released","Released"],["all","All"]].forEach(([k,t])=>{ const n=k==="all"?R.length:(cnt[k]||0); const b=el("button","qchip"+(PO.f===k?" on":""),t); b.append(el("i",null,String(n))); b.type="button"; b.onclick=()=>{ PO.f=k; renderBoard(); }; chips.append(b); });
  const q=xIn(PO.q,"Search: order #, name, email"); q.style.maxWidth="340px"; q.oninput=()=>{ PO.q=q.value; clearTimeout(PO.qt); PO.qt=setTimeout(()=>{ renderBoard(); const n=document.querySelector("#batchView input.txt"); if(n){ n.focus(); n.setSelectionRange(n.value.length,n.value.length); } },250); };
  c.append(rowOf(q), chips);
  const words=String(PO.q||"").toLowerCase().split(/\s+/).filter(Boolean);
  const L=R.filter(x=>(PO.f==="all"||x.st===PO.f) && words.every(w=>("#"+x.n+" "+x.nm+" "+x.em+" "+x.ci).toLowerCase().includes(w)));
  if(!L.length){ c.append(el("p","hint","Nothing here.")); return; }
  const waitPos=new Map(); let i=0; R.forEach(x=>{ if(x.st==="waiting") waitPos.set(x.n,++i); });
  const t=el("div","bt-table x-pol"); const h=el("div","bt-row bt-h"); ["Pre-order","Placed","Name","Email","Qty","Status","Detail"].forEach(s=>h.append(el("span",null,s))); t.append(h);
  L.slice(0,400).forEach(x=>{ const r=el("div","bt-row"); r.style.cursor="default";
    const det=x.st==="bought"?"Bought #"+x.bn+" "+poFd(x.bd)+(x.bq&&x.bq<x.q?" ("+x.bq+" of "+x.q+")":""):x.st==="released"?"Released "+(x.rt?fmtD(x.rt):""):x.st==="waiting"?"Place "+waitPos.get(x.n):x.st==="invited"?(x.ib==="earlier"?"Invited before this system"+(x.iw?" ("+poFd(x.iw)+")":""):"Batch "+x.ib+" "+(x.it?fmtD(x.it):"")+(x.ir?" · reminded":"")):"";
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
  c.append(el("div","qhead","Invite email"), el("p","hint","Fill-ins: {first} {name} {order} {date} {qty} {qty_line} {buy_link}. Put {buy_link} on its own line to make it a button."));
  f.subject=xIn(cfg.subject,""); f.body=el("textarea","bt-ta"); f.body.value=cfg.body; f.body.style.minHeight="220px";
  c.append(lblEl("Subject"), f.subject, lblEl("Message"), f.body);
  c.append(el("div","qhead","Reminder email"));
  f.rsubject=xIn(cfg.rsubject,""); f.rbody=el("textarea","bt-ta"); f.rbody.value=cfg.rbody; f.rbody.style.minHeight="180px";
  c.append(lblEl("Subject"), f.rsubject, lblEl("Message"), f.rbody);
  c.append(el("div","qhead","Last-call email (Recover)"), el("p","hint","Also takes {invited} (the date we first emailed them, if we know it; most people got their first email before this system kept dates, so it's safer to leave it out) and {release_link} (put it on its own line)."));
  f.csubject=xIn(cfg.csubject,""); f.cbody=el("textarea","bt-ta"); f.cbody.value=cfg.cbody; f.cbody.style.minHeight="220px";
  c.append(lblEl("Subject"), f.csubject, lblEl("Message"), f.cbody);
  const save=xBtn("Save settings",async()=>{ save.disabled=true; const o={}; ["through","size","remind","daily"].forEach(k=>o[k]=+f[k].value); ["buyUrl","subject","body","rsubject","rbody","csubject","cbody","skip","legacy"].forEach(k=>o[k]=f[k].value);
    try{ const r=await apiJ("/api/x/po/cfg",o); PO.data.cfg=r.cfg; err(""); MC.toast("Saved","ok"); poLoad(); }catch(e){ err(errMsg(e)); } save.disabled=false; },"");
  let ask=false; const reset=xBtn("Reset email text",async()=>{ if(!ask){ ask=true; reset.textContent="Tap again to reset the wording"; return; } try{ const r=await apiJ("/api/x/po/cfg",{reset:true}); PO.data.cfg=r.cfg; renderBoard(); }catch(e){ err(errMsg(e)); } });
  c.append(rowOf(save, reset));
  c.append(el("div","qhead","Website"));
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
  ".po-wait .bt-row{grid-template-columns:80px 140px minmax(120px,1fr) minmax(180px,1.4fr) 130px 140px!important}.po-demo{margin-top:12px;background:var(--surface-2)}.po-meta{display:grid;gap:2px;font-size:13.5px;margin:8px 0}.po-meta b{color:var(--muted);font-weight:600}.po-frame{width:100%;height:520px;border:1px solid var(--line);border-radius:10px;background:#fff}"+
  "@media (max-width:900px){.x-po .bt-row,.x-pob .bt-row,.x-pop .bt-row,.x-pol .bt-row{grid-template-columns:1fr 1fr}}";
  document.head.append(s); })();
