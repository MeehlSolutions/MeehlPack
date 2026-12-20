/* ---------- Phase 31 (Dec 20): Refresh also asks ShipStation to pull new Squarespace orders ---------- */
// Pressing a Refresh button that reloads the orders list (or F9) first asks ShipStation to check the stores for new
// orders, then reloads the list right away and again after 30 s and 75 s, since the import takes ShipStation a little while.
// The 90-second auto reload stays as it was and does not pull.
const SSP={user:0, last:0, timers:[], warned:false, busy:false};
// The mark is set as the click (or F9) starts and cleared as it finishes (window, bubble phase), so only a loadQueue call made
// by that button's own handler pulls. Other Refresh buttons and the timed reload can't pick it up.
document.addEventListener("click",e=>{ const b=e.target&&e.target.closest&&e.target.closest("button"); if(b && /^(Refresh|Loading…)$/.test((b.textContent||"").trim())) SSP.user=1; },true);
document.addEventListener("keydown",e=>{ if(e.key==="F9") SSP.user=1; },true);
window.addEventListener("click",()=>{ SSP.user=0; }); window.addEventListener("keydown",()=>{ SSP.user=0; });
function sspAgo(t){ if(!t) return ""; const m=Math.round((Date.now()-t)/60000); return m<1?"just now":m<60?m+" min ago":Math.round(m/60)+" h ago"; }
function sspShow(){
  const txt=SSP.last?"Asked ShipStation for new Squarespace orders "+sspAgo(SSP.last)+".":"";
  const put=(anchor,id)=>{ if(!anchor) return; let s=document.getElementById(id); if(!s){ s=el("div","bt-sub",""); s.id=id; s.style.fontSize="12px"; anchor.after(s); } s.textContent=txt; };
  put(document.querySelector("#queueCol .who"),"sspLine"); put(document.querySelector("#batchView .g-count"),"sspG");
}
async function sspPull(){
  if(SSP.busy) return; SSP.busy=true;
  try{
    const r=await apiJ("/api/ss/pull",{});
    if(r.last) SSP.last=r.last;
    if(r.ok){ if(r.started) MC.toast("Asked ShipStation to pull new Squarespace orders. New ones show up here in about a minute.","ok"); SSP.timers.forEach(clearTimeout); SSP.timers=[30000,75000].map(ms=>setTimeout(()=>sspLoad(),ms)); }
    else if(r.error==="no_v1_key"){ if(!SSP.warned) MC.toast("Refresh can't ask ShipStation to pull from Squarespace yet: the ShipStation v1 API key and secret aren't set on the station.","bad"); SSP.warned=true; }
    else if(r.error==="bad_v1_key"){ MC.toast("ShipStation turned down the v1 API key or secret, so it didn't pull new Squarespace orders.","bad"); }
    else if(!r.ok){ MC.toast("ShipStation didn't start the Squarespace pull"+(r.message?": "+r.message:"")+".","bad"); }
  }catch(e){ console.log("ss pull", errMsg(e)); }
  SSP.busy=false; sspShow();
}
const sspLoad=loadQueue;
loadQueue=function(){ if(PIN && SSP.user){ SSP.user=0; sspPull(); } const p=sspLoad.apply(this,arguments); Promise.resolve(p).then(sspShow,()=>{}); return p; };
setInterval(sspShow,60000);
{ const bv=document.getElementById("batchView"); if(bv && window.MutationObserver) new MutationObserver(()=>{ if(!document.getElementById("sspG")) sspShow(); }).observe(bv,{childList:true,subtree:true}); }
if(PIN) MC.get("/api/ss/pull").then(r=>{ SSP.last=r.last||0; sspShow(); }).catch(()=>{});
/* ---------- Phase 31 end ---------- */
