/* ---------- Claude access (Dec 21): keys for Claude and other tools ---------- */
async function openAiKeys(){
  const m=modal("Claude & tools", 860); const body=el("div"); m.box.append(body); const err=xErr(m.box);
  let keys=[], fresh="";
  const save=async(o)=>{ try{ const r=await apiJ("/api/x/aikeys", o); keys=r.keys||[]; fresh=r.key||""; err(""); draw(); return true; }catch(e){ err(errMsg(e)); return false; } };
  const draw=()=>{ body.textContent="";
    body.append(el("p","hint","A key lets Claude or another tool look up everything in the station except staff, PINs and keys. It can't change anything. Turning a key off takes up to a minute."));
    if(fresh){ const box=el("div","ai-new"); const i=xIn(fresh,"","100%"); i.readOnly=true; i.id="aiKey"; i.onclick=()=>i.select();
      box.append(el("b",null,"Copy this key now. It won't be shown again."), i, xBtn("Copy key",async()=>{ try{ await navigator.clipboard.writeText(fresh); MC.toast("Key copied","ok"); }catch(e){ i.select(); MC.toast("Press Ctrl+C to copy","bad"); } },"")); body.append(box); }
    const t=el("div","bt-table x-ai"); const h=el("div","bt-row bt-h"); ["Name","Created","Last used","Status",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
    if(!keys.length) t.append(el("div","bt-row",el("span","bt-sub","No keys yet.")));
    for(const k of keys){ const r=el("div","bt-row"); r.style.cursor="default";
      let ask=false; const rm=xBtn("Remove",()=>{ if(!ask){ ask=true; rm.textContent="Tap again to remove"; rm.className="btn sm buy"; return; } save({action:"remove", id:k.id}); });
      r.append(el("b",null,k.name), el("span","bt-sub",fmtDT(k.t)+(k.by?" · "+k.by:"")), el("span","bt-sub",k.last?fmtDT(k.last):"Never"), xBtn(k.off?"Turned off: turn on":"Active: turn off",()=>save({action:k.off?"on":"off", id:k.id})), rm); t.append(r); }
    body.append(t, el("div","qhead","New key"));
    const nm=xIn(keys.length?"":"Claude","Name"); body.append(rowOf(nm, xBtn("Create key",()=>save({action:"add", name:nm.value.trim()}),"")));
  };
  m.box.append(rowOf(cancelBtn(m.close))); body.append(el("p","hint","Loading…"));
  try{ keys=(await apiJ("/api/x/aikeys")).keys||[]; draw(); }catch(e){ body.textContent=""; err(errMsg(e)); }
}
{ const _staffAi=openStaff; openStaff=async function(){ const r=_staffAi.apply(this,arguments); try{
  const boxes=document.querySelectorAll(".mc-modal-open .card"), box=boxes[boxes.length-1];
  if(box) box.insertBefore(rowOf(xBtn("Claude & tools…",openAiKeys), el("span","bt-sub","Let Claude see the station with its own key.")), box.lastElementChild);
}catch(e){} return r; }; }
(function(){ const s=document.createElement("style"); s.textContent=
  ".x-ai .bt-row{grid-template-columns:minmax(110px,1fr) minmax(150px,1.2fr) 120px 160px 140px;align-items:center}"+
  ".ai-new{display:grid;gap:8px;justify-items:start;margin:10px 0;padding:12px;border:1px solid var(--line);border-radius:10px}.ai-new input{font-family:ui-monospace,Menlo,monospace;font-size:13px}"+
  "@media (max-width:900px){.x-ai .bt-row{grid-template-columns:1fr 1fr}}"; document.head.append(s); })();
/* ---------- Claude access end ---------- */
