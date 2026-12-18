/* ===== phase18 print queue ===== */
/* Shared print queue (Dec 18): one computer is the "print station" (QZ Tray + label printers). Every other device
   (phones, other PCs) sends its prints to the server queue; the station picks them up within ~2 s, prints them
   through QZ and reports back. If the station PC is offline, the device prints itself and says so. */
(function(){
"use strict";
if(!window.MC) return;
const MC=window.MC, el=MC.el, store=MC.store;
const PQ=MC.pq={ info:null, infoAt:0, busy:false };
const isStation=()=>store.get("pqStation")==="1";
const forceLocal=()=>store.get("pqLocal")==="1";
const stName=()=>store.get("pqName")||"Station PC";
const localItems=MC.printItems, localPdf=MC.printShipPdf;
async function post(op, body){ return MC.post("/api/x/pq/"+op, body||{}); }
async function stationInfo(force){
  if(!force && PQ.info!==undefined && Date.now()-PQ.infoAt<8000) return PQ.info;
  try{ const r=await post("list"); PQ.info=r.station; }catch(e){ PQ.info=null; } PQ.infoAt=Date.now(); return PQ.info;
}
const b64OfBuf=buf=>{ let bin=""; const u8=new Uint8Array(buf); for(let i=0;i<u8.length;i+=0x8000) bin+=String.fromCharCode.apply(null,u8.subarray(i,i+0x8000)); return btoa(bin); };
const bufOfB64=s=>{ const bin=atob(s); const u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i); return u8.buffer; };

/* ---------- sending ---------- */
function banner(text, kind, actions){
  let b=document.getElementById("pqBanner"); if(b) b.remove();
  b=el("div"); b.id="pqBanner"; b.setAttribute("role","status");
  b.style.cssText="position:fixed;left:50%;transform:translateX(-50%);top:70px;z-index:61;max-width:min(560px,94vw);display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:12px 14px;border-radius:12px;font:600 15px Inter,system-ui,sans-serif;color:#fff;box-shadow:0 8px 30px rgba(0,0,0,.3);background:"+(kind==="bad"?"#b4232c":kind==="ok"?"#147a3f":"#20262d");
  const t=el("span",null,text); t.style.flex="1 1 200px"; b.append(t);
  for(const [label,fn] of (actions||[])){ const x=el("button",null,label); x.type="button"; x.style.cssText="font:700 14px Inter,system-ui,sans-serif;padding:8px 12px;border-radius:9px;border:0;background:#fff;color:#161b21;cursor:pointer"; x.onclick=()=>{ b.remove(); fn(); }; b.append(x); }
  document.body.append(b);
  if(kind==="ok") setTimeout(()=>b.remove(), 4000);
  return b;
}
async function viaQueue(kind, data, desc, printHere){
  const st=await stationInfo();
  if(!st || !st.online){ MC.toast((st?"The station PC is offline":"No station PC is set up")+", so this prints here.",""); return printHere(); }
  let r; try{ r=await post("add",{kind, data, desc, from:navigator.userAgent.slice(0,60)}); }
  catch(e){ MC.toast("Couldn't reach the print queue ("+(e.message||e)+"). Printing here.","bad"); return printHere(); }
  const id=r.id; banner("Sent to "+(st.name||"the station PC")+": "+desc+"…","",[["Cancel",()=>post("cancel",{id}).then(()=>MC.toast("Print cancelled","ok")).catch(()=>{})]]);
  const t0=Date.now();
  while(Date.now()-t0<30000){
    await new Promise(res=>setTimeout(res,1500));
    let s; try{ s=await post("status",{ids:[id]}); }catch(e){ continue; }
    const j=(s.jobs||[])[0]; if(!j) break;
    if(j.st==="done"){ banner("Printed on "+(j.by||st.name||"the station PC")+": "+desc,"ok"); return true; }
    if(j.st==="failed"){ banner("The station PC couldn't print it: "+(j.err||"unknown error"),"bad",[["Print here instead",printHere],["OK",()=>{}]]); return false; }
    if(j.st==="cancelled") return false;
  }
  banner("The station PC hasn't printed it yet. It will print when the station picks it up.","bad",[["Cancel it and print here",()=>post("cancel",{id}).finally(printHere)],["Keep waiting",()=>{}]]);
  return false;
}
const shouldQueue=()=>!isStation() && !forceLocal() && !!MC.pin();
MC.printItems=async function(jobs){
  if(!shouldQueue()) return localItems(jobs);
  const list=(jobs||[]).filter(j=>j&&j[1]); const n=list.reduce((a,j)=>a+j[1],0); if(!n) return 0;
  const desc=n+" item label"+(n===1?"":"s")+(list.length===1?" ("+(list[0][0].sku||"")+")":"");
  await viaQueue("items", JSON.stringify(list), desc, ()=>localItems(jobs));
  return n;
};
MC.printShipPdf=async function(buf, desc){
  if(!shouldQueue()) return localPdf(buf);
  await viaQueue("pdf", b64OfBuf(buf), desc||"4×6 label / slip", ()=>localPdf(buf));
  return true;
};

/* ---------- the station: poll in a Web Worker (keeps running when the tab is in the background) ---------- */
async function qzItems(jobs){
  if(MC.cfg.mode!=="qz" || !MC.cfg.itemPrinter) throw new Error("No item label printer is set in QZ settings on the station PC");
  const urls=[]; const cache=new Map();
  for(const [it,n] of jobs){ let u=cache.get(it.sku); if(!u){ u=MC.labelCanvas(it).toDataURL("image/png"); cache.set(it.sku,u); } for(let i=0;i<n;i++) urls.push(u); }
  await MC.qzConnect(); const hIn=+MC.cfg.labH;
  const cfg=qz.configs.create(MC.cfg.itemPrinter,{size:{width:2.25,height:hIn}, units:"in", scaleContent:true, rasterize:false, colorType:"blackwhite", margins:0, density:+MC.cfg.dpi});
  await qz.print(cfg, urls.map(u=>({type:"pixel", format:"image", flavor:"base64", data:u.split(",")[1]})));
}
async function qzPdf(b64){
  if(MC.cfg.mode!=="qz" || !MC.cfg.shipPrinter) throw new Error("No 4×6 printer is set in QZ settings on the station PC");
  await MC.qzConnect();
  const cfg=qz.configs.create(MC.cfg.shipPrinter,{size:{width:4,height:6}, units:"in", scaleContent:true, colorType:"blackwhite", margins:0});
  await qz.print(cfg,[{type:"pixel", format:"pdf", flavor:"base64", data:b64}]);
}
let worker=null;
const WORKER_SRC="let busy=false,cfg=null;onmessage=e=>{ if(e.data.cfg) cfg=e.data.cfg; if(e.data.free) busy=false; };"+
  "async function tick(){ if(cfg&&!busy){ try{ const r=await fetch(cfg.api+'/api/x/pq/next',{method:'POST',headers:{'content-type':'application/json','x-pack-pin':cfg.pin},body:JSON.stringify({name:cfg.name,qz:cfg.qz})}); const j=await r.json(); if(j&&j.job){ busy=true; postMessage({job:j.job}); } else postMessage({idle:1,station:j&&j.station,err:r.ok?'':(j.message||j.error||r.status)}); }catch(x){ postMessage({idle:1,err:String(x)}); } } setTimeout(tick,2000); } tick();";
function startStation(){
  if(worker || !isStation()) return;
  try{ worker=new Worker(URL.createObjectURL(new Blob([WORKER_SRC],{type:"text/javascript"}))); }catch(e){ MC.toast("This browser can't run the print station: "+e.message,"bad"); return; }
  const sendCfg=()=>worker&&worker.postMessage({cfg:{api:MC.API||location.origin, pin:MC.pin(), name:stName(), qz:MC.cfg.mode==="qz"}});
  sendCfg(); setInterval(sendCfg, 15000);
  worker.onmessage=async e=>{
    const d=e.data; PQ.lastTick=Date.now(); paintBadge(d.err?"err":"ok", d.err);
    if(!d.job) return;
    const j=d.job; let ok=true, err="";
    try{ if(j.kind==="items") await qzItems(JSON.parse(j.data)); else await qzPdf(j.data); PQ.count=(PQ.count||0)+1; MC.toast("Printed for "+(j.who||"someone")+": "+j.desc,"ok"); }
    catch(x){ ok=false; err=String(x&&x.message||x); MC.toast("Print from "+(j.who||"someone")+" failed: "+err,"bad"); }
    try{ await post("done",{id:j.id, ok, err}); }catch(x){}
    worker.postMessage({free:1});
  };
}
function stopStation(){ if(worker){ worker.terminate(); worker=null; } paintBadge(); }

/* small header badge so everyone can see this PC is the print station */
function paintBadge(state, err){
  let b=document.getElementById("pqBadge");
  if(!isStation()){ if(b) b.remove(); return; }
  if(!b){ b=el("span"); b.id="pqBadge"; b.style.cssText="font:700 12px Inter,system-ui,sans-serif;padding:5px 9px;border-radius:999px;white-space:nowrap;cursor:default";
    const host=document.querySelector(".hdr-r")||document.querySelector("header .top-in")||document.body; host.prepend(b); }
  const bad=state==="err"; b.textContent=bad?"🖨 Print station: can't reach queue":"🖨 Print station"+(PQ.count?" · "+PQ.count+" printed":"");
  b.title=bad?String(err||""):"This computer prints jobs sent from phones and other computers.";
  b.style.background=bad?"#b4232c":"rgba(95,211,148,.18)"; b.style.color=bad?"#fff":"#9fe3b8";
}

/* ---------- settings: add the print-queue choices to the settings dialog ---------- */
const openSettings=MC.openSettings;
MC.openSettings=async function(onChange){
  const r=await openSettings.apply(this, arguments);
  const ovs=document.querySelectorAll(".mc-modal-open"); const box=ovs.length?ovs[ovs.length-1].firstElementChild:null; if(!box) return r;
  const wrap=el("div"); wrap.style.cssText="display:grid;gap:8px;border:1px solid #d5dbe2;border-radius:12px;padding:12px";
  const h=el("div",null,"Shared printing"); h.style.cssText="font:600 12px Inter;letter-spacing:.08em;text-transform:uppercase;color:#5a6573";
  const mk=(text, checked)=>{ const l=el("label"); l.style.cssText="display:flex;gap:10px;align-items:flex-start;font:500 15px Inter;cursor:pointer"; const c=el("input"); c.type="checkbox"; c.checked=checked; c.style.cssText="width:20px;height:20px;flex:0 0 auto;margin-top:2px"; l.append(c, el("span",null,text)); return [l,c]; };
  const [l1,c1]=mk("This computer prints for everyone (the station PC with QZ Tray). Keep the station page open here.", isStation());
  const nm=el("input"); nm.value=stName(); nm.placeholder="Station PC"; nm.style.cssText="font:500 15px Inter;padding:8px;border-radius:8px;border:1px solid #d5dbe2";
  const [l2,c2]=mk("Print on this device instead of sending to the station PC.", forceLocal());
  const st=el("div",null,"Checking the station PC…"); st.style.cssText="font-size:13px;color:#5a6573";
  const sync=()=>{ nm.style.display=c1.checked?"":"none"; l2.style.display=c1.checked?"none":"flex"; };
  c1.onchange=sync; sync();
  wrap.append(h, l1, nm, l2, st);
  const save=[...box.querySelectorAll("button")].find(b=>b.textContent.trim()==="Save");
  box.insertBefore(wrap, save||null);
  stationInfo(true).then(s=>{ st.textContent=!s?"No station PC has been set up yet.":(s.online?"Station PC: "+s.name+" is online"+(s.qz?" with QZ Tray.":", but QZ Tray isn't selected there."):"Station PC "+s.name+" was last seen "+new Date(s.seen).toLocaleString()+"."); });
  if(save) save.addEventListener("click", ()=>{
    const was=isStation(); store.set("pqStation", c1.checked?"1":"0"); store.set("pqLocal", (!c1.checked && c2.checked)?"1":"0"); store.set("pqName", nm.value.trim()||"Station PC");
    if(c1.checked && MC.cfg.mode!=="qz") MC.toast("Set Printing to QZ Tray and pick both printers, or the station can't print jobs from other devices.","bad");
    if(c1.checked && !was) startStation(); else if(!c1.checked && was) stopStation(); else if(worker){ stopStation(); startStation(); }
    paintBadge(); PQ.infoAt=0;
  }, true);
  return r;
};

// settings dialog on phones (shared by the station and /receive): nothing wider than the screen
(function(){ const st=document.createElement("style"); st.textContent=".mc-modal-open>div{max-width:100%;min-width:0;overflow-x:hidden}.mc-modal-open label,.mc-modal-open label>*{min-width:0;max-width:100%}.mc-modal-open select,.mc-modal-open input:not([type=checkbox]){min-width:0;max-width:100%;width:100%;box-sizing:border-box}.mc-modal-open label>span{overflow-wrap:anywhere}"; (document.head||document.documentElement).append(st); })();
if(isStation()){ const go=()=>{ startStation(); paintBadge(); }; if(document.readyState==="loading") document.addEventListener("DOMContentLoaded", go); else go(); }
})();
