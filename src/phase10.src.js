/* ---------- Phase 10: Packaging setup (boxes, supplies, packing recipes) ---------- */
// Recipes live in KV set:recipes {items:[{sku, boxes:[{box, oz}], use:[{id, qty}]}], boxUse:{boxName:[{id, qty}]}}.
// Saving recipes also rewrites the old pre-boxed text (KV "profiles"), so batch shipping keeps working unchanged.
const PKG={rec:null, tab:store.get("pkgTab")||"boxes"};
const supId = name => String(name||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").slice(0,40);
function recDefaults(){
  const items=[]; for(const [sku,pk] of profiles().map){ const by=new Map(); pk.forEach(b=>{ const k=b.box+"@"+b.oz; by.set(k,(by.get(k)||0)+1); });
    items.push({sku:(CAT.i[sku.toUpperCase()]?sku.toUpperCase():sku.toUpperCase()), boxes:pk.map(b=>({box:b.box, oz:b.oz})), use:[]}); }
  return {items, boxUse:{}};
}
function loadRecipes(){ if(!PIN) return Promise.resolve(); return apiJ("/api/setting?k=recipes").then(r=>{ PKG.rec=(r.value&&r.value.items)?r.value:recDefaults(); if(mode==="stock") renderStock(); }).catch(()=>{ PKG.rec=recDefaults(); }); }
function recFor(sku){ if(!PKG.rec) return null; const k=norm(sku); return PKG.rec.items.find(x=>norm(x.sku)===k)||null; }
function profilesFromRecipes(rec){
  const lines=["# Written by Stock > Packaging > Packing recipes. Edit there."];
  for(const it of rec.items){ if(!it.sku || !it.boxes.length) continue; lines.push(it.sku+" = "+it.boxes.map(b=>b.box+" @ "+(+b.oz||0)).join(" + ")); }
  return lines.join("\n");
}
// what one label uses: recipe supplies for each item, box defaults for boxes no recipe accounts for
function packUse(sids, boxes){
  const use=new Map(); const add=(id,q)=>{ if(id && q>0) use.set(id,(use.get(id)||0)+q); };
  const covered=new Map();
  for(const sid of sids){ const x=Q.list.find(y=>y.shipment_id===sid); if(!x) continue;
    for(const it of x.items||[]){ const r=recFor(typeof itemSku==="function"?itemSku(it):it.sku); if(!r) continue; const q=+it.qty||1;
      (r.use||[]).forEach(u=>add(u.id,(+u.qty||0)*q)); (r.boxes||[]).forEach(b=>covered.set(b.box,(covered.get(b.box)||0)+q)); } }
  for(const bx of boxes||[]){ const c=covered.get(bx)||0; if(c>0){ covered.set(bx,c-1); continue; } ((PKG.rec&&PKG.rec.boxUse&&PKG.rec.boxUse[bx])||[]).forEach(u=>add(u.id,+u.qty||0)); }
  return [...use].map(([id,qty])=>({id, qty:Math.round(qty*1000)/1000}));
}
const _apiJ10=apiJ;
apiJ=function(path, body){
  if(path==="/api/ship/buy" && body && !body.use && PKG.rec){
    let boxes=body.boxes; if(!boxes && typeof SH!=="undefined" && SH && SH.box && body.shipment_id===SH.sid) boxes=[SH.box.name];
    const u=packUse([body.shipment_id, ...(body.also||[])], boxes||[]); if(u.length) body=Object.assign({}, body, {use:u});
  }
  return _apiJ10(path, body);
};

// ----- Stock tab card -----
function pkgCard(){
  const c=el("div","card"); const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no sm","Packaging"), el("div","who","Boxes, supplies and how each product gets packed. Stock comes off automatically when a label is bought."));
  head.append(hl); c.append(head);
  if(SUP.items==null){ c.append(el("p","hint","Loading…")); loadSupplies(); return c; }
  if(!PKG.rec){ c.append(el("p","hint","Loading…")); loadRecipes(); return c; }
  const items=SUP.items||[];
  const low=items.filter(supLow);
  if(low.length){ const nb=el("div","note-box"); nb.append(el("b",null,"Running low: "), document.createTextNode(low.map(it=>it.name+" ("+(Math.round(it.count*10)/10)+" left)").join(", "))); c.append(nb); }
  const seg=el("div","seg"); seg.style.marginTop="10px";
  [["boxes","Boxes"],["supplies","Supplies"],["recipes","Packing recipes"]].forEach(([k,t])=>{ const b=el("button",null,t); b.type="button"; b.setAttribute("aria-pressed",String(PKG.tab===k)); b.onclick=()=>{ PKG.tab=k; store.set("pkgTab",k); renderStock(); }; seg.append(b); });
  c.append(seg);
  const t=el("div","bt-table pkg-t"); t.style.marginTop="10px";
  const stockBtns=it=>{ const a=el("div","row"); a.style.cssText="flex-wrap:wrap;gap:6px"; if(!it || it.nt) return a;
    const r=el("button","btn ghost sm","+ Received"); r.type="button"; r.onclick=()=>supQty(it,"adjust");
    const n=el("button","btn ghost sm","Count"); n.type="button"; n.onclick=()=>supQty(it,"set"); a.append(r,n); return a; };
  const qty=it=>{ if(it && it.nt) return el("span","tag","Not counted"); const b=el("b",null,it?String(Math.round(it.count*10)/10):"–"); if(supLow(it)) b.style.color="var(--bad)"; return b; };
  if(PKG.tab==="boxes"){
    const h=el("div","bt-row bt-h"); ["Box","Size","Empty weight","On hand","Warn at","Cost","",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
    BOXES.forEach(B=>{ const it=items.find(x=>x.box && norm(x.box)===norm(B.name)); const r=el("div","bt-row");
      const nm=el("div"); nm.append(el("b",null,B.name)); const users=(PKG.rec.items||[]).filter(x=>x.boxes.some(b=>b.box===B.name)).length; nm.append(el("div","bt-sub",users?"In "+users+" recipe"+(users===1?"":"s"):"Picked at packing"));
      r.append(nm, el("span",null,dimTxt(B)), el("span",null,B.tare?MC.fmtOz(B.tare):"–"), qty(it), el("span",null,it&&it.low&&!it.nt?String(it.low):"–"), el("span",null,it&&it.cost?money2(it.cost):"–"), stockBtns(it), el("span"));
      t.append(r); });
    const ed=el("button","btn","Add or edit boxes"); ed.type="button"; ed.onclick=editBoxes; c.append(t, rowOf(ed));
  } else if(PKG.tab==="supplies"){
    const h=el("div","bt-row bt-h"); ["Supply","Unit","On hand","Warn at","Every label","Cost / unit","",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
    const sup=items.filter(x=>!x.box);
    sup.forEach(it=>{ const r=el("div","bt-row"); const used=(PKG.rec.items||[]).filter(x=>(x.use||[]).some(u=>u.id===it.id)).length+Object.values(PKG.rec.boxUse||{}).filter(a=>a.some(u=>u.id===it.id)).length;
      const nm=el("div"); nm.append(el("b",null,it.name), el("div","bt-sub",used?"In "+used+" recipe"+(used===1?"":"s"):it.perLabel?"Every label":"Not used in a recipe yet"));
      r.append(nm, el("span",null,it.unit||"each"), qty(it), el("span",null,it.low?String(it.low):"–"), el("span",null,it.perLabel?String(it.perLabel):"–"), el("span",null,it.cost?money2(it.cost):"–"), stockBtns(it), el("span")); t.append(r); });
    if(!sup.length) t.append(el("p","hint","No supplies yet. Press Add or edit supplies (tape, bubble wrap, void fill, labels…)."));
    const ed=el("button","btn","Add or edit supplies"); ed.type="button"; ed.onclick=editSuppliesPkg; c.append(t, rowOf(ed));
  } else {
    const h=el("div","bt-row bt-h pkg-r"); ["Product or kit","Boxes","Supplies per unit",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
    const sname=id=>{ const s=items.find(x=>x.id===id); return s?s.name:id; };
    (PKG.rec.items||[]).forEach(x=>{ const r=el("div","bt-row pkg-r"); const nm=el("div"); nm.append(el("b",null,itemName(x.sku)||x.sku), el("div","bt-sub mono",x.sku));
      r.append(nm, el("span",null,x.boxes.map(b=>b.box+" · "+MC.fmtOz(+b.oz||0)).join(" + ")||"–"), el("span",null,(x.use||[]).map(u=>u.qty+" × "+sname(u.id)).join(", ")||"–"), el("span")); t.append(r); });
    const bu=Object.entries(PKG.rec.boxUse||{}).filter(([k,a])=>a.length);
    if(bu.length){ t.append(el("div","qhead","Every other box (no recipe)")); bu.forEach(([bx,a])=>{ const r=el("div","bt-row pkg-r"); r.append(el("b",null,bx), el("span"), el("span",null,a.map(u=>u.qty+" × "+sname(u.id)).join(", ")), el("span")); t.append(r); }); }
    const ed=el("button","btn","Edit packing recipes"); ed.type="button"; ed.onclick=editRecipes; c.append(t, rowOf(ed), el("p","hint","A product with a recipe goes straight into batches with its boxes and weight filled in. Its supplies come off stock with each label."));
  }
  return c;
}
async function saveSupplyList(list, remove){ const r=await apiJ("/api/supplies",{action:"save", items:list, remove:remove||[], who:MC.cfg.who||""}); SUP.items=r.items; if(typeof warn33Sup==="function") warn33Sup(); return r.items; }
function editBoxes(){
  const m=modal("Boxes", 980); const items=(SUP.items||[]).map(x=>Object.assign({},x));
  const rows=BOXES.map(B=>{ const it=items.find(x=>x.box && norm(x.box)===norm(B.name))||{}; return {orig:B.name, name:B.name, l:B.l, w:B.w, h:B.h, tare:B.tare||"", skus:B.skus||"", count:it.count??0, count0:it.id?it.count:null, low:it.low??10, cost:it.cost??"", lead:it.lead??14, nt:it.id?!!it.nt:/^fx-?123 box$/i.test(B.name)}; });
  const wrap=el("div");
  const draw=()=>{ wrap.textContent="";
    const h=el("div","bt-row bt-h pkg-e"); ["Name","L","W","H","Empty oz","Count stock","On hand","Warn at","Cost each","Lead days",""].forEach(s=>h.append(el("span",null,s))); wrap.append(h);
    rows.forEach((r,i)=>{ const row=el("div","bt-row pkg-e");
      const inp=(k,txt)=>{ const x=el("input","bt-oz"); x.type=txt?"text":"number"; x.step="any"; x.value=r[k]??""; x.style.width="100%"; if(txt) x.style.textAlign="left"; x.oninput=()=>{ r[k]=txt?x.value:x.value; }; return x; };
      const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.title="Remove this box"; rm.onclick=()=>{ rows.splice(i,1); draw(); };
      const ck=el("input"); ck.type="checkbox"; ck.checked=!r.nt; ck.style.justifySelf="center"; ck.setAttribute("aria-label","Count stock of "+(r.name||"this box")); ck.title="Untick for a box that comes with the product: size, weight and recipes stay, but it isn't counted and never shows as low."; ck.onchange=()=>{ r.nt=!ck.checked; draw(); };
      const cn=inp("count"), lw=inp("low"), ld=inp("lead"); if(r.nt) [cn,lw,ld].forEach(x=>{ x.disabled=true; x.type="text"; x.value="–"; });
      row.append(inp("name",true),inp("l"),inp("w"),inp("h"),inp("tare"),ck,cn,lw,inp("cost"),ld,rm); wrap.append(row); });
    const add=el("button","btn ghost sm","+ Add a box"); add.type="button"; add.onclick=()=>{ rows.push({name:"",l:"",w:"",h:"",tare:"",count:0,low:10,cost:"",lead:14}); draw(); setTimeout(()=>{ const ins=wrap.querySelectorAll(".pkg-e input[type=text]"); const last=ins[ins.length-1]; if(last) last.focus(); },30); };
    wrap.append(add); };
  const err=el("div","err"); err.hidden=true;
  const save=el("button","btn","Save boxes"); save.type="button";
  save.onclick=async()=>{ const good=rows.filter(r=>String(r.name).trim());
    const bad=good.find(r=>!(+r.l>0 && +r.w>0 && +r.h>0)); if(bad){ err.textContent="“"+bad.name+"” needs length, width and height in inches."; err.hidden=false; return; }
    const names=good.map(r=>norm(r.name)); if(new Set(names).size!==names.length){ err.textContent="Two boxes have the same name."; err.hidden=false; return; }
    save.disabled=true;
    try{ const presets=good.map(r=>({name:String(r.name).trim(), l:+r.l, w:+r.w, h:+r.h, tare:+r.tare||0, skus:r.skus||""}));
      const pr=await apiJ("/api/presets",{presets}); BOXES=pr.presets||presets; store.set("boxPresets",JSON.stringify(BOXES));
      // box stock rows: one supply row per box (renames keep their stock)
      const others=items.filter(x=>!x.box);
      const boxItems=good.map(r=>{ const old=items.find(x=>x.box && (norm(x.box)===norm(r.orig||"") || norm(x.box)===norm(r.name)))||{}; return Object.assign({}, old, {id:old.id||supId(r.name), name:String(r.name).trim(), box:String(r.name).trim(), count:+r.count||0, count0:old.id?r.count0:null, low:+r.low||0, cost:+r.cost||0, lead:+r.lead||0, perLabel:0, unit:"boxes", nt:!!r.nt}); });
      const kept=new Set(boxItems.map(x=>x.id)); /* phase 32: only boxes taken off here leave the list */
      await saveSupplyList(boxItems.concat(others.map(x=>Object.assign({},x,{count0:x.count}))), items.filter(x=>x.box && !kept.has(x.id)).map(x=>x.id));
      // renamed boxes: keep recipes pointing at them
      let ch=false; for(const r of good){ if(r.orig && r.orig!==r.name.trim()){ (PKG.rec.items||[]).forEach(x=>x.boxes.forEach(b=>{ if(b.box===r.orig){ b.box=r.name.trim(); ch=true; } })); if(PKG.rec.boxUse&&PKG.rec.boxUse[r.orig]){ PKG.rec.boxUse[r.name.trim()]=PKG.rec.boxUse[r.orig]; delete PKG.rec.boxUse[r.orig]; ch=true; } } }
      if(ch) await saveRecipes(PKG.rec);
      PROFILES=null; m.close(); renderStock(); MC.toast("Boxes saved","ok");
    }catch(e){ save.disabled=false; err.textContent=errMsg(e); err.hidden=false; } };
  m.box.append(el("p","hint","Sizes in inches, weights in ounces. Empty weight is added to the scale weight if you set it. On hand drops by one each time a label uses that box. Untick Count stock for a box that comes with the product (like the FX-123): it still works in recipes and rates, but is never counted or shown as low."), wrap, err, rowOf(save, cancelBtn(m.close)));
  draw();
}
function editSuppliesPkg(){
  const m=modal("Supplies", 900); const items=(SUP.items||[]).map(x=>Object.assign({},x));
  const rows=items.filter(x=>!x.box).map(x=>Object.assign(x,{count0:x.count})); const boxRows=items.filter(x=>x.box).map(x=>Object.assign(x,{count0:x.count})); const had32=rows.map(x=>x.id);
  if(!rows.length) rows.push({name:"Packing tape", unit:"feet", count:0, low:200, perLabel:0, cost:0, lead:7},{name:"Bubble wrap", unit:"feet", count:0, low:50, perLabel:0, cost:0, lead:7},{name:"4×6 shipping labels", unit:"labels", count:0, low:200, perLabel:1, cost:0, lead:7});
  const wrap=el("div");
  const draw=()=>{ wrap.textContent="";
    const h=el("div","bt-row bt-h pkg-s"); ["Name","Unit","On hand","Warn at","Every label","Cost / unit","Lead days",""].forEach(s=>h.append(el("span",null,s))); wrap.append(h);
    rows.forEach((r,i)=>{ const row=el("div","bt-row pkg-s");
      const inp=(k,txt,ph)=>{ const x=el("input","bt-oz"); x.type=txt?"text":"number"; x.step="any"; x.value=r[k]??""; if(ph) x.placeholder=ph; x.style.width="100%"; if(txt) x.style.textAlign="left"; x.oninput=()=>{ r[k]=x.value; }; return x; };
      const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.onclick=()=>{ rows.splice(i,1); draw(); };
      row.append(inp("name",true),inp("unit",true,"feet, each, roll"),inp("count"),inp("low"),inp("perLabel",false,"0"),inp("cost"),inp("lead"),rm); wrap.append(row); });
    const add=el("button","btn ghost sm","+ Add a supply"); add.type="button"; add.onclick=()=>{ rows.push({name:"",unit:"each",count:0,low:0,perLabel:0,cost:0,lead:7}); draw(); };
    wrap.append(add); };
  const err=el("div","err"); err.hidden=true;
  const save=el("button","btn","Save supplies"); save.type="button";
  save.onclick=async()=>{ const good=rows.filter(r=>String(r.name).trim()).map(r=>Object.assign({}, r, {id:r.id||supId(r.name), name:String(r.name).trim(), box:"", count:+r.count||0, low:+r.low||0, perLabel:+r.perLabel||0, cost:+r.cost||0, lead:+r.lead||0}));
    const ids=good.map(r=>r.id); if(new Set(ids).size!==ids.length){ err.textContent="Two supplies have the same name."; err.hidden=false; return; }
    save.disabled=true; try{ await saveSupplyList(boxRows.concat(good), had32.filter(id=>id && !ids.includes(id))); m.close(); renderStock(); MC.toast("Supplies saved","ok"); }catch(e){ save.disabled=false; err.textContent=errMsg(e); err.hidden=false; } };
  m.box.append(el("p","hint","Use any unit you like (feet of tape, sheets, each). “Every label” takes that much off with every label, whatever is in the box (e.g. 1 shipping label). Use Packing recipes for supplies that depend on the product."), wrap, err, rowOf(save, cancelBtn(m.close)));
  draw();
}
async function saveRecipes(rec){
  await apiJ("/api/setting?k=recipes",{value:rec});
  const txt=profilesFromRecipes(rec); await apiJ("/api/profiles",{text:txt}); PROFILE_TEXT=txt; store.set("shipProfiles",txt); PROFILES=null;
}
function editRecipes(){
  const m=modal("Packing recipes", 1000); const rec=JSON.parse(JSON.stringify(PKG.rec||{items:[],boxUse:{}})); rec.boxUse=rec.boxUse||{};
  const sup=(SUP.items||[]).filter(x=>!x.box);
  const dl=document.createElement("datalist"); dl.id="pkgSkus"; const seen=new Set();
  for(const sku of Object.keys(CAT.i||{})){ if(seen.has(sku)) continue; seen.add(sku); const o=document.createElement("option"); o.value=sku; o.label=itemName(sku)+(itemOpt(sku)?" · "+itemOpt(sku):""); dl.append(o); }
  const wrap=el("div"); wrap.append(dl);
  const useEd=(arr, onCh)=>{ const box=el("div","pkg-use");
    arr.forEach((u,i)=>{ const line=el("div","row"); line.style.cssText="gap:4px;align-items:center;margin-bottom:4px";
      const q=el("input","bt-oz"); q.type="number"; q.step="any"; q.min="0"; q.value=u.qty; q.style.width="64px"; q.oninput=()=>{ u.qty=+q.value||0; };
      const s=el("select","bt-sel sm"); sup.forEach(x=>s.append(new Option(x.name+(x.unit?" ("+x.unit+")":""),x.id))); s.value=u.id; s.onchange=()=>{ u.id=s.value; };
      const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.onclick=()=>{ arr.splice(i,1); onCh(); };
      line.append(q, s, rm); box.append(line); });
    if(sup.length){ const ad=el("button","btn ghost sm","+ Supply"); ad.type="button"; ad.onclick=()=>{ arr.push({id:sup[0].id, qty:1}); onCh(); }; box.append(ad); }
    else box.append(el("span","bt-sub","Add supplies first (Supplies tab)"));
    return box; };
  const draw=()=>{ [...wrap.children].forEach(ch=>{ if(ch!==dl) ch.remove(); });
    wrap.append(el("div","qhead","Products and kits"));
    const h=el("div","bt-row bt-h pkg-re"); ["SKU (product or kit)","Boxes (box · weight oz)","Supplies per unit",""].forEach(s=>h.append(el("span",null,s))); wrap.append(h);
    rec.items.forEach((x,i)=>{ const row=el("div","bt-row pkg-re");
      const sk=el("div"); const si=el("input","bt-oz"); si.type="text"; si.setAttribute("list","pkgSkus"); si.value=x.sku; si.style.cssText="width:100%;text-align:left"; si.placeholder="Type a SKU or name";
      const nmv=el("div","bt-sub", x.sku?itemName(x.sku)||"Not in the catalog":""); si.onchange=()=>{ x.sku=si.value.trim().toUpperCase(); nmv.textContent=itemName(x.sku)||"Not in the catalog"; }; sk.append(si, nmv);
      const bx=el("div"); x.boxes.forEach((b,j)=>{ const line=el("div","row"); line.style.cssText="gap:4px;align-items:center;margin-bottom:4px";
        const s=el("select","bt-sel sm"); BOXES.forEach(B=>s.append(new Option(B.name,B.name))); if(!BOXES.some(B=>B.name===b.box)) s.append(new Option(b.box+" (missing)",b.box)); s.value=b.box; s.onchange=()=>{ b.box=s.value; };
        const oz=el("input","bt-oz"); oz.type="number"; oz.step="0.1"; oz.min="0"; oz.value=b.oz; oz.style.width="70px"; oz.oninput=()=>{ b.oz=+oz.value||0; };
        const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.onclick=()=>{ x.boxes.splice(j,1); draw(); };
        line.append(s, oz, el("span","bt-sub","oz"), rm); bx.append(line); });
      const ab=el("button","btn ghost sm","+ Box"); ab.type="button"; ab.onclick=()=>{ x.boxes.push({box:(BOXES[0]||{}).name||"", oz:16}); draw(); }; bx.append(ab);
      const rm=el("button","btn ghost sm","Remove"); rm.type="button"; rm.onclick=()=>{ rec.items.splice(i,1); draw(); };
      row.append(sk, bx, useEd(x.use=x.use||[], draw), rm); wrap.append(row); });
    const add=el("button","btn ghost sm","+ Add a product or kit"); add.type="button"; add.onclick=()=>{ rec.items.push({sku:"", boxes:[{box:(BOXES[0]||{}).name||"", oz:16}], use:[]}); draw(); }; wrap.append(add);
    wrap.append(el("div","qhead","Every other box: supplies used when no recipe covers the box"));
    BOXES.forEach(B=>{ const row=el("div","bt-row pkg-bu"); row.append(el("b",null,B.name), useEd(rec.boxUse[B.name]=rec.boxUse[B.name]||[], draw)); wrap.append(row); });
  };
  const err=el("div","err"); err.hidden=true;
  const save=el("button","btn","Save recipes"); save.type="button";
  save.onclick=async()=>{ rec.items=rec.items.filter(x=>x.sku);
    const dup=rec.items.map(x=>norm(x.sku)).find((k,i,a)=>a.indexOf(k)!==i); if(dup){ err.textContent="Two recipes for "+dup.toUpperCase()+"."; err.hidden=false; return; }
    const nob=rec.items.find(x=>!x.boxes.length || x.boxes.some(b=>!(b.oz>0))); if(nob){ err.textContent=nob.sku+" needs at least one box with a weight."; err.hidden=false; return; }
    for(const k of Object.keys(rec.boxUse)){ rec.boxUse[k]=rec.boxUse[k].filter(u=>u.id && u.qty>0); if(!rec.boxUse[k].length) delete rec.boxUse[k]; }
    rec.items.forEach(x=>{ x.use=(x.use||[]).filter(u=>u.id && u.qty>0); });
    save.disabled=true; try{ await saveRecipes(rec); PKG.rec=rec; m.close(); renderStock(); if(mode==="batch") renderBoard(); MC.toast("Packing recipes saved","ok"); }catch(e){ save.disabled=false; err.textContent=errMsg(e); err.hidden=false; } };
  m.box.append(el("p","hint","Weight is the packed weight of that box (product + box + padding). Kits: add the kit SKU with every box it ships in."), wrap, err, rowOf(save, cancelBtn(m.close)));
  draw();
}
// the old typed list opens the new form
openProfiles=function(){ if(!PKG.rec){ loadRecipes().then(()=>{ if(SUP.items==null) loadSupplies().then(editRecipes); else editRecipes(); }); return; } if(SUP.items==null) loadSupplies().then(editRecipes); else editRecipes(); };
renderStock=(function(prev){ return function(){ prev(); const v=$("stockView"); if(!v) return;
  const old=[...v.children].find(ch=>ch.querySelector && /Shipping supplies/.test((ch.querySelector(".order-no")||{}).textContent||"")); const card=pkgCard(); if(old) old.replaceWith(card); else v.append(card); }; })(renderStock);
(function(){ const s=document.createElement("style"); s.textContent=
  ".pkg-t .bt-row{grid-template-columns:minmax(160px,1.4fr) 140px 110px 80px 80px 90px minmax(170px,1fr) 0;cursor:default;align-items:center}"+
  ".pkg-t .bt-row.pkg-r{grid-template-columns:minmax(180px,1.2fr) minmax(200px,1.4fr) minmax(200px,1.4fr) 0}"+
  ".pkg-e{grid-template-columns:1.6fr repeat(3,64px) 80px 66px 80px 74px 80px 74px 40px!important;cursor:default!important;align-items:center}"+
  ".pkg-s{grid-template-columns:1.6fr 110px 80px 74px 90px 90px 74px 40px!important;cursor:default!important;align-items:center}"+
  ".pkg-re{grid-template-columns:minmax(200px,1fr) minmax(260px,1.3fr) minmax(260px,1.3fr) 80px!important;cursor:default!important;align-items:start}"+
  ".pkg-bu{grid-template-columns:200px 1fr!important;cursor:default!important;align-items:start}"+
  "@media (max-width:900px){.pkg-t .bt-row,.pkg-e,.pkg-s,.pkg-re{grid-template-columns:1fr 1fr!important}}";
  document.head.append(s); })();
setTimeout(loadRecipes, 1200);
