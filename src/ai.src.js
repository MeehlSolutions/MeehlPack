/* ---------- Claude access (Dec 21): keys for Claude and other tools, the Approvals list, undo ---------- */
async function openAiKeys(){
  const m=modal("Claude & tools", 940); const body=el("div"); m.box.append(body); const err=xErr(m.box);
  let S={keys:[], off:false}, fresh="";
  const save=async(o)=>{ try{ S=await apiJ("/api/x/aikeys", o); fresh=S.key||""; err(""); draw(); return true; }catch(e){ err(errMsg(e)); return false; } };
  const draw=()=>{ body.textContent=""; const keys=S.keys||[];
    body.append(el("p","hint","A key lets Claude or another tool use the station, except staff, PINs and keys. Labels, emails, orders, costs, settings and changes to more than 10 items wait for your OK under Approvals."));
    const sw=rowOf(el("b",null,S.off?"Everything is turned off.":"Claude's access is on."), xBtn(S.off?"Turn back on":"Turn everything off",()=>save({action:S.off?"allon":"alloff"}),S.off?" ":"ghost")); sw.style.margin="10px 0"; body.append(sw);
    if(fresh){ const box=el("div","ai-new"); const i=xIn(fresh,"","100%"); i.readOnly=true; i.id="aiKey"; i.onclick=()=>i.select();
      box.append(el("b",null,"Copy this key now. It won't be shown again."), i, xBtn("Copy key",async()=>{ try{ await navigator.clipboard.writeText(fresh); MC.toast("Key copied","ok"); }catch(e){ i.select(); MC.toast("Press Ctrl+C to copy","bad"); } },"")); body.append(box); }
    const t=el("div","bt-table x-ai"); const h=el("div","bt-row bt-h"); ["Name","Created","Last used","Can","Status",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
    if(!keys.length) t.append(el("div","bt-row",el("span","bt-sub","No keys yet.")));
    for(const k of keys){ const r=el("div","bt-row"); r.style.cursor="default";
      let ask=false; const rm=xBtn("Remove",()=>{ if(!ask){ ask=true; rm.textContent="Tap again to remove"; rm.className="btn sm buy"; return; } save({action:"remove", id:k.id}); });
      const can=xSel([["act","Look and change"],["look","Only look"]],k.mode); can.setAttribute("aria-label","What "+k.name+" can do"); can.onchange=()=>save({action:can.value, id:k.id});
      r.append(el("b",null,k.name), el("span","bt-sub",fmtDT(k.t)+(k.by?" · "+k.by:"")), el("span","bt-sub",k.last?fmtDT(k.last):"Never"), can, xBtn(k.off?"Turned off: turn on":"Active: turn off",()=>save({action:k.off?"on":"off", id:k.id})), rm); t.append(r); }
    body.append(t, el("div","qhead","New key"));
    const nm=xIn(keys.length?"":"Claude","Name"), md=xSel([["act","Look and change"],["look","Only look"]],"act"); md.setAttribute("aria-label","What the new key can do"); body.append(rowOf(nm, md, xBtn("Create key",()=>save({action:"add", name:nm.value.trim(), mode:md.value})," ")));
  };
  m.box.append(rowOf(xBtn("Approvals and recent changes…",()=>{ m.close(); openApprovals(); }), cancelBtn(m.close))); body.append(el("p","hint","Loading…"));
  try{ S=await apiJ("/api/x/aikeys"); draw(); }catch(e){ body.textContent=""; err(errMsg(e)); }
}
async function openApprovals(){
  if(ME.loaded && !isAtLeast("admin")){ MC.toast("Approvals need an Admin. Tap your name to switch user.","bad"); return; }
  const m=modal("Approvals", 760); const body=el("div"); m.box.append(body); const err=xErr(m.box);
  const title=a=>{ const t=String(a||"").replace(/_/g," "); return t.charAt(0).toUpperCase()+t.slice(1); };
  const ST={ok:"Done",fail:"Failed",no:"Declined",back:"Withdrawn by Claude",expired:"Expired",run:"Running",unsure:"Approved, but the result never came back. Check before doing it again."};
  const card=(x,by)=>{ const c=el("div","ai-req"); c.append(rowOf(el("b",null,title(x.action)), el("span","bt-sub",by))); const s=el("div","ai-sum",x.sum||""); c.append(s); if(x.why) c.append(el("p","hint","Why: "+x.why)); return c; };
  const act=async(btns,path,o,done)=>{ btns.forEach(b=>b.disabled=true); err(""); try{ const r=await apiJ(path,o); if(r.ok===false) err("It didn't work: "+(r.message||"unknown error")); else MC.toast(done,"ok"); }catch(e){ err(errMsg(e)); } await load(true); };
  const load=async(keep)=>{ let d; try{ d=await apiJ("/api/x/ai/req"); }catch(e){ if(!keep) body.textContent=""; err(errMsg(e)); return; }
    aiBadge(d.waiting); body.textContent=""; const W=d.requests.filter(r=>r.st==="wait");
    if(!W.length) body.append(el("p","hint","Nothing is waiting for your OK."));
    for(const r of W){ const c=card(r, r.by+" · asked "+fmtDT(r.t)+(r.note?" · "+r.note:"")); c.dataset.req=r.id; const b=[]; b.push(xBtn("Approve",()=>act(b,"/api/x/ai/req",{id:r.id,action:"ok"},"Done")," "), xBtn("Decline",()=>act(b,"/api/x/ai/req",{id:r.id,action:"no"},"Declined"))); c.append(rowOf(...b)); body.append(c); }
    const L=[...d.changes.map(c=>({t:c.t,chg:c})), ...d.requests.filter(r=>r.st!=="wait"&&r.st!=="ok").map(r=>({t:r.at||r.t,req:r}))].sort((a,b)=>b.t-a.t).slice(0,60);
    if(L.length) body.append(el("div","qhead","What Claude did lately"));
    for(const {chg:x,req:r} of L){
      if(r){ const c=card(r, r.by+" · "+fmtDT(r.at||r.t)); c.append(el("p","bt-sub",ST[r.st]+(r.ok&&r.st!=="back"?" · "+r.ok:"")+(r.msg?": "+r.msg:""))); body.append(c); continue; }
      const c=card(x, x.by+" · "+fmtDT(x.t)+(x.ok?" · approved by "+x.ok:"")); if(x.undone) c.append(el("p","bt-sub","Undone by "+x.undone.who+" · "+fmtDT(x.undone.t))); else if(x.can_undo){ const b=[]; b.push(xBtn("Undo",()=>act(b,"/api/x/ai/undo",{id:x.id},"Undone"))); c.append(rowOf(...b)); } body.append(c); }
  };
  m.box.append(rowOf(cancelBtn(m.close))); body.append(el("p","hint","Loading…")); load();
}
function aiBadge(n){ let b=$("aiBadge"); if(!n){ if(b) b.remove(); return; } const hdr=document.querySelector(".hdr-r"); if(!hdr) return;
  if(!b){ b=el("button","gear ai-badge"); b.id="aiBadge"; b.type="button"; b.title="Claude is waiting for your OK"; b.onclick=openApprovals; const g=$("meChip"); g?hdr.insertBefore(b,g):hdr.append(b); } b.textContent="Approve · "+n; }
async function aiPoll(){ if(!PIN || document.hidden || !ME.loaded || !isAtLeast("admin")){ if(ME.loaded && !isAtLeast("admin")) aiBadge(0); return; } try{ aiBadge((await apiJ("/api/x/ai/req?count=1")).waiting); }catch(e){} }
setInterval(aiPoll, 60000);
{ const _staffAi=openStaff; openStaff=async function(){ const r=_staffAi.apply(this,arguments); try{
  const boxes=document.querySelectorAll(".mc-modal-open .card"), box=boxes[boxes.length-1];
  if(box) box.insertBefore(rowOf(xBtn("Claude & tools…",openAiKeys), el("span","bt-sub","Let Claude use the station with its own key.")), box.lastElementChild);
}catch(e){} return r; }; }
{ const _menuAi=meMenu; meMenu=function(){ _menuAi.apply(this,arguments); if(!isAtLeast("admin")) return; try{
  const boxes=document.querySelectorAll(".mc-modal-open .card"), box=boxes[boxes.length-1], b=el("button","btn ghost"); b.type="button"; b.style.cssText="width:100%;justify-content:flex-start;text-align:left;display:grid;gap:2px";
  b.append(el("b",null,"Approvals…"), el("span","bt-sub","What Claude is asking to do, and what it did.")); b.onclick=()=>{ box.parentElement.remove(); openApprovals(); }; box.insertBefore(b, box.lastElementChild);
}catch(e){} }; const c=$("meChip"); if(c) c.onclick=()=>meMenu(); }
// #approvals opens the list: Claude sends this link
{ const go=()=>{ if(location.hash!=="#approvals") return; let n=0; const t=setInterval(()=>{ if(!ME.loaded && ++n<600) return; clearInterval(t); if(!ME.loaded) return; history.replaceState(null,"",location.pathname+location.search); openApprovals(); },300); };
  window.addEventListener("hashchange",go); setTimeout(()=>{ go(); aiPoll(); },1500); }
(function(){ const s=document.createElement("style"); s.textContent=
  ".x-ai .bt-row{grid-template-columns:minmax(110px,1fr) minmax(130px,1fr) 100px 175px 150px 140px;align-items:center}"+
  ".ai-new{display:grid;gap:8px;justify-items:start;margin:10px 0;padding:12px;border:1px solid var(--line);border-radius:10px}.ai-new input{font-family:ui-monospace,Menlo,monospace;font-size:13px}"+
  ".ai-req{display:grid;gap:8px;margin:10px 0;padding:12px;border:1px solid var(--line);border-radius:10px}.ai-req p{margin:0}.ai-sum{white-space:pre-wrap;overflow-wrap:anywhere;max-height:50vh;overflow:auto}"+
  ".ai-badge{background:var(--brand);color:var(--brand-ink);white-space:nowrap}"+
  "@media (max-width:900px){.x-ai .bt-row{grid-template-columns:1fr 1fr}}"; document.head.append(s); })();
/* ---------- Claude access end ---------- */
