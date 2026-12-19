/* ---------- Phase 23 (Dec 19): shipped orders always come off stock ----------
   The server takes stock out when a label is bought, whenever the sale didn't already (see tools/server23.js).
   Inventory > All items > "Shipped stock check" shows any day's labels, what each one took out (or why nothing),
   and lets a Lead apply what's missing. */
async function shipCheck(){
  const {box,close}=modal("Shipped stock check", 980);
  const day=el("input","txt"); day.type="date"; day.value=new Date().toLocaleDateString("en-CA"); day.style.maxWidth="180px";
  const go=xBtn("Check",()=>run(false),""), ap=xBtn("Take out what's missing",()=>run(true),"buy"); ap.disabled=true;
  const list=el("div","sc-list"), msg=el("p","hint","Every shipped unit comes off store stock once: Squarespace takes it at checkout, the station takes the rest when the label is bought. Pick a day to see each label.");
  box.append(rowOf(day, go, ap, cancelBtn(close)), msg, list);
  let rows=[];
  async function run(apply){
    if(apply && !confirm("Take the missing units out of store stock for "+day.value+"?")) return;
    go.disabled=ap.disabled=true; list.textContent=""; list.append(el("p","hint",apply?"Taking stock out…":"Checking labels…")); rows=[];
    try{
      let from=0, total=0;
      for(let k=0;k<20 && from!=null;k++){
        const r=apply? await apiJ("/api/x/inv/shipfix",{day:day.value, from}) : await apiJ("/api/x/inv/shipfix?day="+day.value+"&from="+from);
        rows.push(...r.rows); total=r.total; from=r.next;
        list.textContent=""; list.append(el("p","hint",(apply?"Taking stock out… ":"Checking… ")+rows.length+" of "+total));
      }
      draw(total, apply);
      if(apply){ MC.toast("Stock updated","ok"); if(typeof ivLoad==="function") ivLoad(true); loadStock(); }
    }catch(e){ list.textContent=""; list.append(el("div","err",errMsg(e))); }
    go.disabled=false;
  }
  function draw(total, applied){
    list.textContent="";
    const owe=rows.filter(r=>!r.done && (r.lines||[]).some(l=>l.take>0));
    const took=rows.filter(r=>r.done && (r.lines||[]).some(l=>l.take>0));
    msg.textContent=total+" label"+(total===1?"":"s")+" on "+day.value+". "+(owe.length?owe.length+" still need stock taken out.":"Nothing is missing.")+(took.length?" "+took.length+" had stock taken out by the station.":"");
    ap.disabled=!owe.length;
    const h=el("div","sc-r sc-h"); ["Order","Item","Qty","Stock","Why"].forEach(x=>h.append(el("div",null,x))); list.append(h);
    const sorted=rows.slice().sort((a,b)=>((b.lines||[]).some(l=>l.take)?1:0)-((a.lines||[]).some(l=>l.take)?1:0));
    for(const r of sorted){
      if(r.error){ const e=el("div","sc-r"); e.append(el("div",null,"#"+(r.number||r.sid)), el("div","err",r.error)); list.append(e); continue; }
      for(const l of r.lines||[]){
        const row=el("div","sc-r"+(l.take?" sc-take":""));
        const st=l.take?(r.done?"Taken out −"+l.take:"Will take out −"+l.take):"—";
        row.append(el("div",null,"#"+r.number), el("div",null,(l.name||l.sku)+" ("+l.sku+")"), el("div",null,String(l.qty)), el("div",null,st), el("div","bt-sub",l.why||""));
        list.append(row);
      }
      if(!(r.lines||[]).length){ const row=el("div","sc-r"); row.append(el("div",null,"#"+r.number), el("div","bt-sub","No items on this label")); list.append(row); }
    }
  }
  run(false);
}
window.shipCheck=shipCheck;
{ const _ri23=renderInv; renderInv=function(v){ const r=_ri23.apply(this,arguments);
  try{ const acts=v.querySelector(".iv-card .order-head .row"); if(acts && !acts.querySelector(".sc-btn")){ const b=xBtn("Shipped stock check",()=>shipCheck()); b.classList.add("sc-btn"); acts.append(b); } }catch(e){}
  return r; }; }
(function(){ const s=document.createElement("style"); s.textContent=
  ".sc-list{display:grid;gap:2px;max-height:62vh;overflow:auto}.sc-r{display:grid;grid-template-columns:90px minmax(200px,2fr) 50px 140px minmax(160px,2fr);gap:10px;padding:6px 4px;border-bottom:1px solid var(--line);font-size:14px;align-items:start}"+
  ".sc-h{font-weight:700;position:sticky;top:0;background:var(--surface)}.sc-take{background:color-mix(in srgb,var(--brand) 8%,transparent)}"+
  "@media(max-width:700px){.sc-r{grid-template-columns:1fr 1fr}.sc-h{display:none}}";
  document.head.append(s); })();
