/* ---------- Phase 12: international export (customs catalog, per-order customs, commercial invoice, duties, export checks) ---------- */
const EX={cat:null, idx:{}, sub:"orders", q:"", only:"", draft:null, dirty:false, err:"", loading:false, bulkF:"hs", bulkV:""};
const EX_CONTENTS=[["merchandise","Merchandise (a sale)"],["gift","Gift"],["sample","Sample"],["returned_goods","Returned goods"],["documents","Documents"],["other","Other (explain)"]];
const EX_EXP=[["","Not set"],["ok","OK to export (EAR99 / no license)"],["review","Review each time"],["license","Needs a license: hold"]];
const EX_TAX=[["vat","VAT"],["eori","EORI"],["ioss","IOSS"],["tin","Tax ID"],["pccc","PCCC (Korea)"],["abn","ABN (Australia)"],["voec","VOEC (Norway)"],["passport","Passport"]];
async function exLoad(force){
  if(EX.loading || (EX.cat && !force)) return; EX.loading=true; EX.err="";
  try{ const r=await apiJ("/api/ship/customcat"); EX.cat=r.cat; EX.idx=r.idx||{}; EX.draft=JSON.parse(JSON.stringify(r.cat.items||{})); EX.dirty=false; }
  catch(e){ EX.err=errMsg(e); }
  EX.loading=false; if(BT.view==="export") renderBoard(); if(typeof renderShip==="function" && SH) renderShip();
}
// old "Customs…" text: SKU start = HS | description | origin
function exOldMap(){ const out=[]; for(const raw of String(CUSTOMS_TEXT||(typeof DEF_CUSTOMS!=="undefined"?DEF_CUSTOMS:"")).split(/\r?\n/)){ const line=raw.replace(/#.*/,"").trim(); const m=line.match(/^([^=]+)=(.*)$/); if(!m) continue;
  const [hs,desc,origin]=m[2].split("|").map(s=>s.trim()); out.push({prefix:m[1].trim().toUpperCase(), hs:(hs||"").replace(/[^\d.]/g,""), desc:desc||"", origin:(origin||"US").toUpperCase()}); } return out.sort((a,b)=>b.prefix.length-a.prefix.length); }
// every product in the catalog, plus SKUs on open international orders that the catalog doesn't know
function exProducts(){
  const m=new Map(); for(const sku of Object.keys(CAT.i)) m.set(sku.toUpperCase(), {sku, name:itemName(sku)});
  for(const x of Q.list.filter(x=>x.international)) for(const i of x.items){ const k=(itemSku(i)||i.sku||"").toUpperCase(); if(k && !m.has(k)) m.set(k,{sku:itemSku(i)||i.sku, name:i.name}); }
  return [...m.values()].sort((a,b)=>a.name.localeCompare(b.name));
}
function exAlias(){ const a={}; for(const pair of Object.values(CAT.v||{})){ const [sku,old]=pair||[]; if(sku && old && old!==sku) a[String(old).toUpperCase()]=String(sku).toUpperCase(); } return a; }
async function exSaveCat(patch){
  const c=Object.assign({}, EX.cat||{}, {items:EX.draft||{}, alias:exAlias()}, patch||{});
  try{ const r=await apiJ("/api/ship/customcat",{cat:c, who:MC.cfg.who||""}); EX.cat=r.cat; EX.draft=JSON.parse(JSON.stringify(r.cat.items)); EX.dirty=false; MC.toast("Export settings saved","ok"); }
  catch(e){ MC.toast(errMsg(e),"bad"); } renderBoard();
}
const exEnt = sku => { const k=String(sku||"").toUpperCase(); return (EX.draft||{})[k] || (EX.draft||{})[exAlias()[k]||""] || null; };
// customs wants plain words: the product name without option suffixes and marketing bits, max 100 chars
const exDescOf = n => String(n||"").replace(/\s*[·|]\s*/g," - ").replace(/\((free|pre[- ]?order)\)/ig,"").replace(/[™®©]/g,"").replace(/\s+/g," ").trim().slice(0,100);
const exDone = e => !!(e && e.desc && e.hs && e.origin && e.exp);

// ===== Export tab =====
function renderExport(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const hl=el("div");
  hl.append(el("div","order-no","Export"), el("div","who","Customs for international orders: product codes and values, duties, export checks and the commercial invoice."));
  const rf=el("button","btn ghost sm","Refresh"); rf.type="button"; rf.onclick=()=>exLoad(true); head.append(hl, rf); c.append(head);
  const subs=el("div","g-subs"); [["orders","International orders"],["products","Products"],["settings","Settings & countries"]].forEach(([k,t])=>{ const b=el("button","btn sm "+(EX.sub===k?"":"ghost"),t); b.type="button"; b.onclick=()=>{ EX.sub=k; renderBoard(); }; subs.append(b); }); c.append(subs);
  if(EX.err) c.append(el("div","err",EX.err));
  if(!EX.cat){ c.append(el("p","hint","Loading…")); exLoad(); return; }
  if(EX.sub==="products") return exProductsView(c);
  if(EX.sub==="settings") return exSettingsView(c);
  // international orders
  const list=Q.list.filter(x=>x.international);
  const prods=exProducts(); const missing=prods.filter(p=>!exDone(exEnt(p.sku)));
  if(missing.length){ const nb=el("div","note-box"); nb.append(document.createTextNode(missing.length+" of "+prods.length+" products have no customs info yet (description, HS code, origin, export status). ")); const b=el("button","btn sm","Fill in products"); b.type="button"; b.onclick=()=>{ EX.sub="products"; EX.only="missing"; renderBoard(); }; nb.append(b); c.append(nb); }
  if(!list.length){ c.append(el("p","hint", Q.loading?"Loading orders…":"No open international orders.")); return; }
  const t=el("div","bt-table ex-o"); const h=el("div","bt-row bt-h"); ["Order","Customer","Country","Items","Customs",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
  for(const x of list){ const r=el("div","bt-row"); r.style.cursor="default"; const st=x.ship_to||{}; const s=EX.idx[x.shipment_id];
    const its=x.items.map(i=>{ const e=exEnt(itemSku(i)||i.sku); return {i,e}; });
    const lic=its.filter(o=>o.e && o.e.exp==="license"); const unk=its.filter(o=>!exDone(o.e));
    const co=(EX.cat.countries||{})[String(st.country||"").toUpperCase()];
    const tags=el("div");
    if(s) tags.append(el("span","tag ok","Saved "+new Date(s.t).toLocaleDateString([], {month:"numeric",day:"numeric"})+(s.terms==="ddp"?" · DDP":"")+(s.cleared?" · cleared":"")));
    else tags.append(el("span","tag warn","Not reviewed"));
    if(lic.length) tags.append(el("span","tag bad","License hold"));
    if(co && co.block) tags.append(el("span","tag bad","Country blocked"));
    if(unk.length) tags.append(el("span","tag warn",unk.length+" product"+(unk.length===1?"":"s")+" missing info"));
    const btn=el("button","btn sm","Customs…"); btn.type="button"; btn.onclick=()=>openCustomsOrder(x.shipment_id, x.number);
    r.append(el("b",null,"#"+x.number), el("span",null,st.name||""), el("span",null,[st.city,st.country].filter(Boolean).join(", ")), el("span","bt-sub",x.items.map(i=>i.qty+"× "+gItemName(i)).join(", ")), tags, typeof exRowActs==="function"?exRowActs(x,btn,tags):btn); t.append(r); }
  c.append(t);
}
function exProductsView(c){
  const D=EX.draft; const prods=exProducts(); const q=EX.q.trim().toUpperCase();
  const shown=prods.filter(p=>(!q || (p.sku+" "+p.name).toUpperCase().includes(q)) && (!EX.only || (EX.only==="missing"?!exDone(exEnt(p.sku)):EX.only==="license"?(exEnt(p.sku)||{}).exp==="license":true)));
  const tb=el("div","g-tools"); const s=el("input","txt g-search"); s.placeholder="Search SKU or product"; s.value=EX.q; s.oninput=()=>{ EX.q=s.value; const pos=s.selectionStart; renderBoard(); const n=document.querySelector(".ex-search"); if(n){ n.focus(); n.setSelectionRange(pos,pos); } }; s.classList.add("ex-search");
  const f=el("select","bt-sel sm"); [["","All products"],["missing","Missing info"],["license","Needs a license"]].forEach(([k,t])=>f.append(new Option(t,k))); f.value=EX.only; f.onchange=()=>{ EX.only=f.value; renderBoard(); };
  const imp=el("button","btn ghost sm","Fill blanks from old Customs list"); imp.type="button"; imp.title="Uses the SKU-start lines from Orders settings > Customs…";
  imp.onclick=async()=>{ if(CUSTOMS_TEXT==null){ try{ const r=await apiJ("/api/setting?k=customs"); CUSTOMS_TEXT=r.value||DEF_CUSTOMS; }catch(e){ CUSTOMS_TEXT=DEF_CUSTOMS; } }
    const map=exOldMap(); let n=0; for(const p of prods){ const k=p.sku.toUpperCase(); const m=map.find(x=>k.startsWith(x.prefix)||p.name.toUpperCase().startsWith(x.prefix)); if(!m) continue; const e=D[k]||(D[k]={mode:"price"}); let ch=false;
      if(!e.desc && m.desc){ e.desc=m.desc; ch=true; } if(!e.hs && m.hs){ e.hs=m.hs; ch=true; } if(!e.origin){ e.origin=m.origin||"US"; ch=true; } if(ch) n++; }
    EX.dirty=EX.dirty||n>0; MC.toast(n+" products filled. Check them, then Save.", n?"ok":"bad"); renderBoard(); };
  const nmB=el("button","btn ghost sm","Fill descriptions from product names"); nmB.type="button"; nmB.title="Every blank description gets the product's name (you can edit any of them)";
  nmB.onclick=()=>{ let n=0; for(const p of prods){ const k=p.sku.toUpperCase(); const e=D[k]||(D[k]={mode:"price"}); if(!e.desc && p.name){ e.desc=exDescOf(p.name); n++; } } EX.dirty=EX.dirty||n>0; MC.toast(n+" descriptions filled. Check them, then Save changes.", n?"ok":"bad"); renderBoard(); };
  const sv=el("button","btn"+(EX.dirty?"":" ghost"),EX.dirty?"Save changes":"Saved"); sv.type="button"; sv.disabled=!EX.dirty; sv.onclick=()=>exSaveCat();
  tb.append(s, f, el("span","g-sp"), nmB, imp, sv); c.append(tb);
  // bulk
  const bk=el("div","bt-apply"); bk.append(el("span","bt-sub","Set for all "+shown.length+" shown:"));
  const bf=el("select","bt-sel sm"); [["hs","HS code"],["origin","Origin"],["exp","Export status"],["desc","Description"]].forEach(([k,t])=>bf.append(new Option(t,k))); bf.value=EX.bulkF; bf.onchange=()=>{ EX.bulkF=bf.value; renderBoard(); };
  let bv; if(EX.bulkF==="exp"){ bv=el("select","bt-sel sm"); EX_EXP.slice(1).forEach(([k,t])=>bv.append(new Option(t,k))); bv.value=EX.bulkV||"ok"; } else { bv=el("input","txt"); bv.style.cssText="width:200px;font:500 14px var(--f-body)"; bv.value=EX.bulkV; bv.placeholder=EX.bulkF==="origin"?"US":EX.bulkF==="hs"?"e.g. 8423.10":""; }
  bv.onchange=()=>{ EX.bulkV=bv.value; };
  const ba=el("button","btn ghost sm","Apply"); ba.type="button"; ba.onclick=()=>{ const val=bv.value.trim(); if(!val) return; for(const p of shown){ const k=p.sku.toUpperCase(); const e=D[k]||(D[k]={mode:"price"}); e[EX.bulkF]=EX.bulkF==="origin"?val.toUpperCase().slice(0,2):val; } EX.dirty=true; renderBoard(); };
  bk.append(bf, bv, ba); c.append(bk);
  const t=el("div","bt-table ex-p"); const h=el("div","bt-row bt-h"); ["Product","Customs description","HS / Schedule B","Origin","Value for customs","Export"].forEach(x=>h.append(el("span",null,x))); t.append(h);
  for(const p of shown.slice(0,250)){ const k=p.sku.toUpperCase(); const e=D[k]||{mode:"price"}; const set=(f2,val)=>{ D[k]=Object.assign(D[k]||{mode:"price"}, {[f2]:val}); EX.dirty=true; sv.disabled=false; sv.textContent="Save changes"; sv.classList.remove("ghost"); };
    const r=el("div","bt-row"+(exDone(e)?"":" ex-miss")); r.style.cursor="default";
    const nm=el("div"); nm.append(el("b",null,p.name), el("div","bt-sub mono",p.sku));
    const ds=el("input","txt ex-in"); ds.value=e.desc||""; ds.maxLength=100; ds.placeholder="What it is, in plain words"; ds.onchange=()=>set("desc",ds.value.trim());
    const hs=el("input","txt ex-in"); hs.value=e.hs||""; hs.placeholder="0000.00.0000"; hs.onchange=()=>set("hs",hs.value.replace(/[^\d.]/g,""));
    const og=el("input","txt ex-in"); og.value=e.origin||""; og.placeholder="US"; og.maxLength=2; og.style.width="52px"; og.onchange=()=>set("origin",og.value.trim().toUpperCase());
    const vw=el("div"); vw.style.cssText="display:flex;gap:6px;align-items:center"; const md=el("select","bt-sel sm"); md.append(new Option("Sale price","price"), new Option("Fixed $","fixed")); md.value=e.mode||"price";
    const vl=el("input","txt ex-in"); vl.type="number"; vl.min="0"; vl.step="0.01"; vl.style.width="84px"; vl.value=e.value?String(e.value):""; vl.placeholder=md.value==="fixed"?"value":"if $0"; vl.title="Fixed: always this value. Sale price: used only when the order line is $0 (kit parts, warranty).";
    md.onchange=()=>{ set("mode",md.value); vl.placeholder=md.value==="fixed"?"value":"if $0"; }; vl.onchange=()=>set("value",+vl.value||0); vw.append(md, vl);
    const ex=el("select","bt-sel sm"); EX_EXP.forEach(([k2,t2])=>ex.append(new Option(t2,k2))); ex.value=e.exp||""; ex.onchange=()=>{ set("exp",ex.value); r.classList.toggle("ex-lic", ex.value==="license"); };
    if(e.exp==="license") r.classList.add("ex-lic");
    r.append(nm, ds, hs, og, vw, ex); t.append(r); }
  c.append(t);
  if(shown.length>250) c.append(el("p","hint","Showing 250 of "+shown.length+". Search to narrow it down."));
  c.append(el("p","hint","HS code: the 6-digit world code is enough for most countries; the US Schedule B (10 digits) is needed for EEI filings. Value: what the item sold for. Kit parts and warranty items come in at $0, so give them a value (\"if $0\"). Export status is your call: firearm parts like muzzle brakes may need an export license, so check each one."));
}
function exSettingsView(c){
  const d=Object.assign({}, EX.cat.defaults||{}); const co=JSON.parse(JSON.stringify(EX.cat.countries||{}));
  const g=el("div","ex-grid");
  const sel=(label,key,opts)=>{ const s=el("select","bt-sel"); opts.forEach(([k,t])=>s.append(new Option(t,k))); s.value=d[key]||opts[0][0]; s.onchange=()=>{ d[key]=s.value; }; g.append(lblEl(label), s); };
  const inp=(label,key,ph,w)=>{ const i=el("input","txt"); i.value=d[key]==null?"":String(d[key]); i.placeholder=ph||""; i.style.font="500 14px var(--f-body)"; if(w) i.style.maxWidth=w; i.onchange=()=>{ d[key]=i.value.trim(); }; g.append(lblEl(label), i); };
  sel("Contents (default)","contents",EX_CONTENTS);
  sel("If it can't be delivered","non_delivery",[["return_to_sender","Return to us"],["treat_as_abandoned","Abandon it"]]);
  sel("Duties and taxes (default)","terms",[["ddu","Customer pays on delivery (DDU / DAP)"],["ddp","We pay up front (DDP, UPS/FedEx/DHL only)"]]);
  inp("Reason for export","reason","Sale");
  inp("Signed by (name on the invoice)","signer","Your name");
  inp("Title","title","Owner");
  inp("Our EIN (shown on the invoice, optional)","ein","","220px");
  inp("EEI limit per HS code ($)","eei","2500","120px");
  inp("Declaration on the invoice","declaration","I declare that the information on this invoice is true and correct.");
  c.append(g);
  c.append(el("div","qhead","Country notes"));
  c.append(el("p","hint","A note shows on every order to that country (VAT, de minimis, carrier tips, things to watch). Block stops labels for that country until someone clears it on the order."));
  const ct=el("div","bt-table ex-c"); const h=el("div","bt-row bt-h"); ["Country","Note","Block",""].forEach(s=>h.append(el("span",null,s))); ct.append(h);
  const draw=()=>{ [...ct.querySelectorAll(".ex-crow")].forEach(n=>n.remove());
    Object.keys(co).sort().forEach(k=>{ const r=el("div","bt-row ex-crow"); r.style.cursor="default"; const n=el("input","txt ex-in"); n.value=co[k].note||""; n.onchange=()=>{ co[k].note=n.value; };
      const bl=el("input"); bl.type="checkbox"; bl.checked=!!co[k].block; bl.onchange=()=>{ co[k].block=bl.checked; };
      const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.onclick=()=>{ delete co[k]; draw(); };
      r.append(el("b",null,k), n, bl, rm); ct.append(r); }); };
  draw(); c.append(ct);
  const add=el("div","row"); const cc=el("input","txt"); cc.placeholder="2-letter code, e.g. CA"; cc.maxLength=2; cc.style.cssText="width:180px;font:500 14px var(--f-body)";
  const ab=el("button","btn ghost sm","+ Country"); ab.type="button"; ab.onclick=()=>{ const k=cc.value.trim().toUpperCase(); if(!/^[A-Z]{2}$/.test(k)) return MC.toast("Type a 2-letter country code","bad"); co[k]=co[k]||{note:"",block:false}; cc.value=""; draw(); };
  add.append(cc, ab); c.append(add);
  const sv=el("button","btn","Save settings"); sv.type="button"; sv.onclick=()=>exSaveCat({defaults:d, countries:co}); c.append(rowOf(sv));
}

// ===== Customs for one order =====
function exChecks(lines, cc){
  const co=(EX.cat&&EX.cat.countries||{})[String(cc||"").toUpperCase()]||null; const lim=+((EX.cat&&EX.cat.defaults||{}).eei)||2500;
  const byHs={}; let total=0; for(const x of lines){ const v=(+x.value||0)*(+x.qty||1); total+=v; byHs[x.hs||"?"]=(byHs[x.hs||"?"]||0)+v; }
  return { license:lines.filter(x=>x.exp==="license"), review:lines.filter(x=>x.exp==="review"), blocked:!!(co&&co.block), note:co?co.note:"", total, eei:Object.entries(byHs).filter(([,v])=>v>lim).map(([hs,v])=>({hs,total:v})), lim };
}
async function openCustomsOrder(sid, number){
  if(!EX.cat) await exLoad();
  const {box,close}=modal("Customs & export · #"+number, 980);
  const body=el("div"); body.append(el("p","hint","Loading the order from ShipStation…")); box.append(body);
  let D; try{ D=await apiJ("/api/ship/customs?id="+encodeURIComponent(sid)); }catch(e){ body.textContent=""; body.append(el("div","err",errMsg(e))); box.append(rowOf(cancelBtn(close))); return; }
  const sv=D.saved, def=D.defaults||{}, st=D.ship.ship_to||{};
  const F={ contents:(sv&&sv.contents)||def.contents||"merchandise", explanation:(sv&&sv.explanation)||"", non_delivery:(sv&&sv.non_delivery)||def.non_delivery||"return_to_sender", terms:(sv&&sv.terms)||def.terms||"ddu",
    invoice_no:(sv&&sv.invoice_no)||("MS-"+D.ship.number), reason:(sv&&sv.reason)||def.reason||"Sale", itn:(sv&&sv.itn)||"", declaration:(sv&&sv.declaration)||def.declaration||"", freight:sv?sv.freight:0,
    tax_ids:(sv&&sv.tax_ids)||[], cleared:(sv&&sv.cleared)||null,
    items:(sv?sv.items:D.proposal.items).map(x=>({sku:x.sku, desc:x.desc, qty:x.qty, value:x.value, hs:x.hs, origin:x.origin||"US", exp:x.exp||((exEnt(x.sku)||{}).exp)||""})) };
  const out=el("div");
  const draw=()=>{ body.textContent="";
    const top=el("div","ex-top"); const a=el("div"); a.append(el("b",null,st.name||""), el("div","bt-sub",[st.address_line1,st.address_line2,[st.city_locality,st.state_province,st.postal_code].filter(Boolean).join(" "),st.country_code].filter(Boolean).join(", ")), el("div","bt-sub",[st.phone?"☎ "+st.phone:"", st.email||""].filter(Boolean).join(" · ")));
    const b2=el("div"); b2.append(el("div","bt-sub","Customer picked: "+(D.ship.requested||"–")), el("div","bt-sub","Items in ShipStation: "+D.ship.items.map(i=>i.qty+"× "+i.name+" ("+money2(i.price)+")").join(", ")));
    if(D.existing.items.length) b2.append(el("div","bt-sub","Customs now in ShipStation: "+D.existing.items.map(i=>i.qty+"× "+i.desc+" "+money2(i.value)).join(", ")+(D.existing.ddp?" · DDP":"")));
    top.append(a,b2); body.append(top);
    const ck=exChecks(F.items, st.country_code);
    if(ck.note) body.append(el("div","note-box","Note for "+st.country_code+": "+ck.note));
    // lines
    const t=el("div","bt-table ex-l"); const h=el("div","bt-row bt-h"); ["SKU","Description","HS code","Origin","Qty","Value each","Line",""].forEach(s=>h.append(el("span",null,s))); t.append(h);
    F.items.forEach((x,ix)=>{ const r=el("div","bt-row"+(x.exp==="license"?" ex-lic":"")); r.style.cursor="default";
      const mk=(k,w,ph,num)=>{ const i=el("input","txt ex-in"); if(num){ i.type="number"; i.min="0"; i.step=k==="qty"?"1":"0.01"; } i.value=x[k]==null?"":String(x[k]); i.placeholder=ph||""; if(w) i.style.width=w; i.oninput=()=>{ x[k]=num?(+i.value||0):(k==="origin"?i.value.toUpperCase():i.value); if(k==="qty"||k==="value"||k==="hs") recalc(); }; return i; };
      const rm=el("button","btn ghost sm","✕"); rm.type="button"; rm.onclick=()=>{ F.items.splice(ix,1); draw(); };
      const sk=el("div"); sk.append(el("span","mono bt-sub",x.sku||"–")); if(x.exp==="license") sk.append(el("span","tag bad","License")); else if(x.exp==="review") sk.append(el("span","tag warn","Review"));
      r.append(sk, mk("desc",null,"Description"), mk("hs","110px","0000.00"), mk("origin","52px","US"), mk("qty","64px","1",true), mk("value","90px","0.00",true), el("span","ex-lt",money2(x.value*x.qty)), rm); t.append(r); });
    const addL=el("button","btn ghost sm","+ Line"); addL.type="button"; addL.onclick=()=>{ F.items.push({sku:"",desc:"",qty:1,value:0,hs:"",origin:"US",exp:""}); draw(); };
    body.append(t, rowOf(addL));
    const tot=el("div","ex-tot"); body.append(tot);
    function recalc(){ const k2=exChecks(F.items, st.country_code); tot.textContent="Declared value "+money2(k2.total)+(F.freight>0?" + freight "+money2(F.freight):"")+" · "+F.items.reduce((a,x)=>a+(+x.qty||0),0)+" items";
      itnBox.style.display=k2.eei.length?"":"none"; eeiMsg.textContent=k2.eei.length?"EEI needed: over $"+k2.lim+" for HS "+k2.eei.map(e=>e.hs+" ("+money2(e.total)+")").join(", ")+". File it in AESDirect (ACE) and enter the ITN.":""; }
    // form
    const g=el("div","ex-grid");
    const sel=(label,key,opts,cb)=>{ const s=el("select","bt-sel"); opts.forEach(([k,tx])=>s.append(new Option(tx,k))); s.value=F[key]; s.onchange=()=>{ F[key]=s.value; if(cb) cb(); }; g.append(lblEl(label), s); return s; };
    const inp=(label,key,ph,num)=>{ const i=el("input","txt"); if(num){ i.type="number"; i.min="0"; i.step="0.01"; } i.value=F[key]==null?"":String(F[key]); i.placeholder=ph||""; i.style.font="500 14px var(--f-body)"; i.oninput=()=>{ F[key]=num?(+i.value||0):i.value; if(num) recalc(); }; g.append(lblEl(label), i); return i; };
    sel("Contents","contents",EX_CONTENTS,draw); if(F.contents==="other") inp("Explain the contents","explanation","");
    sel("If it can't be delivered","non_delivery",[["return_to_sender","Return to us"],["treat_as_abandoned","Abandon it"]]);
    sel("Duties and taxes","terms",[["ddu","Customer pays on delivery (DDU / DAP)"],["ddp","We pay up front (DDP)"]],draw);
    inp("Invoice number","invoice_no",""); inp("Reason for export","reason","Sale"); inp("Freight charged to customer ($, on invoice)","freight","0.00",true);
    body.append(g);
    if(F.terms==="ddp") body.append(el("div","fb warn","DDP: UPS, FedEx and DHL bill the duties and taxes to your account after delivery. USPS can't do DDP. Check the rate's carrier before buying."));
    // tax IDs
    const tx=el("div","ex-tax"); tx.append(el("span","bt-sub","Customer tax ID (VAT, EORI, IOSS…):"));
    const tt=el("select","bt-sel sm"); EX_TAX.forEach(([k,tx2])=>tt.append(new Option(tx2,k))); const cur=F.tax_ids[0]||{type:"vat",value:""}; tt.value=cur.type;
    const tv=el("input","txt"); tv.style.cssText="width:220px;font:500 14px var(--f-mono)"; tv.value=cur.value||""; tv.placeholder="optional";
    const upd=()=>{ F.tax_ids=tv.value.trim()?[{entity:"recipient", type:tt.value, value:tv.value.trim(), authority:st.country_code}]:[]; }; tt.onchange=upd; tv.oninput=upd; tx.append(tt,tv); body.append(tx);
    // EEI
    const itnBox=el("div","ex-eei"); const eeiMsg=el("div","err"); const itn=el("input","txt"); itn.placeholder="ITN, e.g. X20261217123456"; itn.value=F.itn; itn.style.cssText="max-width:320px;font:500 14px var(--f-mono)"; itn.oninput=()=>{ F.itn=itn.value.trim(); };
    itnBox.append(eeiMsg, itn); body.append(itnBox);
    // export checks
    if(ck.license.length || ck.blocked){ const w=el("div","err ex-hold");
      w.append(el("div",null,(ck.blocked?"Shipping to "+st.country_code+" is blocked in Export settings. ":"")+(ck.license.length?"Marked as needing an export license: "+ck.license.map(x=>x.desc||x.sku).join(", ")+". ":"")+"Labels are held until someone checks it and clears it here."));
      const cl=el("label","bt-chk"); const cb=el("input"); cb.type="checkbox"; cb.checked=!!(F.cleared&&F.cleared.ok); const note=el("input","txt"); note.placeholder="License # or why it's OK (required)"; note.value=(F.cleared&&F.cleared.note)||""; note.style.cssText="max-width:420px;font:500 14px var(--f-body)";
      const setC=()=>{ F.cleared=cb.checked&&note.value.trim()?{ok:true, note:note.value.trim(), who:MC.cfg.who||""}:null; }; cb.onchange=setC; note.oninput=setC;
      cl.append(cb, el("span",null,"I checked this shipment and it can go"+(MC.cfg.who?" ("+MC.cfg.who+")":""))); w.append(cl, note); body.append(w); }
    else if(ck.review.length) body.append(el("div","fb warn","Review before shipping: "+ck.review.map(x=>x.desc||x.sku).join(", ")+"."));
    const zero=F.items.filter(x=>!(x.value>0)); if(zero.length) body.append(el("div","fb warn",zero.length+" line"+(zero.length===1?"":"s")+" at $0: customs needs a real value (kit parts and warranty items too)."));
    body.append(out); recalc();
  };
  draw();
  const save=el("button","btn","Save to ShipStation"); save.type="button";
  save.onclick=async()=>{ save.disabled=true; save.textContent="Saving…"; out.textContent="";
    try{ const r=await apiJ("/api/ship/customs",{shipment_id:sid, form:F, who:MC.cfg.who||""}); EX.idx[sid]={n:D.ship.number, t:Date.now(), ok:true, cleared:!!F.cleared, terms:F.terms}; D.saved=r.inv;
      out.append(el("div","note-box ok","Saved. ShipStation has the customs form now; rates and the label use it.")); beep(true); if(BT.view==="export") renderBoard(); if(SH && SH.sid===sid){ SH.err=""; renderShip(); } }
    catch(e){ out.append(el("div","err",errMsg(e))); beep(false); }
    save.disabled=false; save.textContent="Save to ShipStation"; };
  const p4=el("button","btn ghost","Print commercial invoice (4×6)"); p4.type="button"; p4.onclick=()=>exInvoice(D, F, "4x6").catch(e=>MC.toast(errMsg(e),"bad"));
  const pl=el("button","btn ghost","Letter PDF"); pl.type="button"; pl.onclick=()=>exInvoice(D, F, "letter").catch(e=>MC.toast(errMsg(e),"bad"));
  box.append(rowOf(save, p4, pl, cancelBtn(close)));
}

// ===== Commercial invoice PDF =====
async function exInvoice(D, F, size){
  const L=await pdfLib(); const doc=await L.PDFDocument.create(); const big=size==="letter";
  const W=big?612:288, H=big?792:432, M=big?36:12, fs=big?1.25:1;
  const Fo={b:await doc.embedFont(L.StandardFonts.HelveticaBold), r:await doc.embedFont(L.StandardFonts.Helvetica)};
  const def=(EX.cat&&EX.cat.defaults)||{}; const from=D.ship.ship_from||{}; const to=D.ship.ship_to||{};
  const copies=big?1:3;
  for(let cp=0; cp<copies; cp++){
    let page, y; const pages=[];
    const np=()=>{ page=doc.addPage([W,H]); pages.push(page); y=H-M; };
    const need=h=>{ if(y-h<M+10){ np(); txt("COMMERCIAL INVOICE "+F.invoice_no+" (continued)", Fo.b, 8); y-=2; } };
    const txt=(t,f,s,x)=>{ page.drawText(safeTxt(f,t),{x:x==null?M:x, y:y-s*fs, size:s*fs, font:f}); y-=s*fs*1.22; };
    const rule=w=>{ page.drawLine({start:{x:M,y:y-2},end:{x:W-M,y:y-2},thickness:w||0.6}); y-=5; };
    np();
    txt("COMMERCIAL INVOICE", Fo.b, 14); txt("Invoice "+F.invoice_no+"  ·  Order #"+D.ship.number+"  ·  "+new Date().toLocaleDateString("en-US"), Fo.r, 7.5);
    if(copies>1) txt("Copy "+(cp+1)+" of "+copies, Fo.r, 6.5);
    rule(1.2);
    const half=(W-2*M)/2; const col=(title, lines, x)=>{ let yy=y; page.drawText(title,{x, y:yy-7*fs, size:7*fs, font:Fo.b}); yy-=9*fs; for(const l of lines.filter(Boolean)) for(const w of wrapTxt(Fo.r,l,7*fs,half-6)){ page.drawText(w,{x, y:yy-7*fs, size:7*fs, font:Fo.r}); yy-=8.6*fs; } return yy; };
    const fl=[from.company_name||"Meehl Solutions", from.name, from.address_line1, from.address_line2, [from.city_locality,from.state_province,from.postal_code].filter(Boolean).join(" "), from.country_code||"US", from.phone?"Tel "+from.phone:"", def.ein?"EIN "+def.ein:""];
    const tl=[to.company_name, to.name, to.address_line1, to.address_line2, [to.city_locality,to.state_province,to.postal_code].filter(Boolean).join(" "), to.country_code, to.phone?"Tel "+to.phone:"", to.email, ...(F.tax_ids||[]).map(t=>String(t.type).toUpperCase()+" "+t.value)];
    const y1=col("SHIPPER / EXPORTER", fl, M), y2=col("CONSIGNEE / IMPORTER", tl, M+half); y=Math.min(y1,y2)-2; rule();
    const terms=F.terms==="ddp"?"DDP - duties and taxes paid by shipper":"DAP - duties and taxes paid by receiver";
    for(const l of ["Reason for export: "+F.reason, "Contents: "+(EX_CONTENTS.find(c=>c[0]===F.contents)||[,""])[1]+(F.explanation?" ("+F.explanation+")":""), "Terms of sale: "+terms, "Currency: USD", F.itn?"ITN: "+F.itn:"EEI: NO EEI 30.37(a)"]) for(const w of wrapTxt(Fo.r,l,7*fs,W-2*M)) txt(w, Fo.r, 7);
    rule();
    // lines
    // columns: description, HS, origin, then qty / unit / total right-aligned at these edges
    const X=big?{hs:M+300, or:M+385, q:M+445, u:M+500, t:W-M, dw:290}:{hs:M+98, or:M+142, q:M+178, u:M+220, t:W-M, dw:94};
    const rgt=(s2,x2,f2,sz)=>page.drawText(s2,{x:x2-f2.widthOfTextAtSize(s2,sz), y:y-sz, size:sz, font:f2});
    need(12); const hz=6.5*fs;
    page.drawText("Description",{x:M, y:y-hz, size:hz, font:Fo.b}); page.drawText("HS code",{x:X.hs, y:y-hz, size:hz, font:Fo.b}); page.drawText("Origin",{x:X.or, y:y-hz, size:hz, font:Fo.b});
    rgt("Qty",X.q,Fo.b,hz); rgt("Unit $",X.u,Fo.b,hz); rgt("Total $",X.t,Fo.b,hz); y-=9*fs;
    let total=0, units=0;
    for(const x of F.items){ const lt=(+x.value||0)*(+x.qty||0); total+=lt; units+=+x.qty||0; const z=7*fs;
      const dl=wrapTxt(Fo.r, x.desc+(x.sku?" ("+x.sku+")":""), z, X.dw); need(dl.length*8.6*fs+3);
      const yy=y; dl.forEach((w,i)=>page.drawText(w,{x:M, y:yy-z-i*8.6*fs, size:z, font:Fo.r}));
      page.drawText(safeTxt(Fo.r,x.hs||""),{x:X.hs, y:yy-z, size:z, font:Fo.r}); page.drawText(safeTxt(Fo.r,x.origin||""),{x:X.or, y:yy-z, size:z, font:Fo.r});
      rgt(String(x.qty),X.q,Fo.r,z); rgt((+x.value||0).toFixed(2),X.u,Fo.r,z); rgt(lt.toFixed(2),X.t,Fo.r,z);
      y-=dl.length*8.6*fs+2; }
    rule();
    const sumL=[["Total items", String(units)], ["Goods value (USD)", total.toFixed(2)]]; if(F.freight>0) sumL.push(["Freight (USD)", (+F.freight).toFixed(2)]); sumL.push(["Invoice total (USD)", (total+(+F.freight||0)).toFixed(2)]);
    if(D.ship.weight_oz) sumL.push(["Gross weight", (D.ship.weight_oz/16).toFixed(2)+" lb ("+(D.ship.weight_oz*0.0283495).toFixed(2)+" kg)"]);
    for(const [k,v2] of sumL){ need(10); page.drawText(k,{x:M, y:y-7.5*fs, size:7.5*fs, font:Fo.b}); page.drawText(v2,{x:W-M-Fo.b.widthOfTextAtSize(v2,7.5*fs), y:y-7.5*fs, size:7.5*fs, font:Fo.b}); y-=9.5*fs; }
    rule();
    const decl=(F.declaration||def.declaration||"I declare that all information in this invoice is true and correct.")+" These items are controlled by the U.S. Government and authorized for export only to the country of ultimate destination for use by the ultimate consignee or end-users herein identified. They may not be resold, transferred, or otherwise disposed of, to any other country or to any person other than the authorized ultimate consignee or end-users, either in their original form or after being incorporated into other items, without first obtaining approval from the U.S. government or as otherwise authorized by U.S. law and regulations.";
    const dl=wrapTxt(Fo.r, decl, 6*fs, W-2*M); need(dl.length*7.4*fs+40); dl.forEach(w=>txt(w, Fo.r, 6));
    y-=10*fs; need(30); page.drawLine({start:{x:M,y:y-14*fs},end:{x:M+(big?260:150),y:y-14*fs},thickness:0.6}); y-=17*fs;
    txt("Signature"+(def.signer?"  -  "+def.signer+(def.title?", "+def.title:""):"")+"     Date "+new Date().toLocaleDateString("en-US"), Fo.r, 7);
    if(pages.length>1) pages.forEach((p2,i)=>p2.drawText("Page "+(i+1)+" of "+pages.length,{x:W-M-50, y:6, size:7, font:Fo.r}));
  }
  const bytes=await doc.save();
  if(big){ const u=URL.createObjectURL(new Blob([bytes],{type:"application/pdf"})); const w=window.open(u,"_blank"); if(!w){ const a=el("a"); a.href=u; a.download="Commercial invoice "+F.invoice_no+".pdf"; document.body.append(a); a.click(); a.remove(); } return; }
  await MC.printShipPdf(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset+bytes.byteLength));
}
async function exInvoiceFor(sid, number){ try{ const D=await apiJ("/api/ship/customs?id="+encodeURIComponent(sid)); if(!D.saved){ MC.toast("Save customs for #"+number+" first (Customs & export).","bad"); return openCustomsOrder(sid, number); } await exInvoice(D, D.saved, "4x6"); }catch(e){ MC.toast(errMsg(e),"bad"); } }

// ===== order side panel: customs box for international orders =====
const _renderShip12=renderShip;
renderShip=function(){ _renderShip12(); try{
  if(!SH || !SH.info || !SH.info.international || !order || order.example) return;
  const card=document.querySelector("#shipView .card.ship"); if(!card) return;
  const old=[...card.querySelectorAll(".fb.warn")].find(n=>/International:/.test(n.textContent));
  const s=EX.idx[SH.sid]; const w=el("div","ex-box");
  w.append(el("span","tag "+(s?"ok":"warn"), s?"Customs saved "+new Date(s.t).toLocaleDateString([], {month:"numeric",day:"numeric"})+(s.terms==="ddp"?" · DDP":" · customer pays duties"):"Customs not reviewed"));
  const b=el("button","btn sm"+(s?" ghost":""),"Customs & export…"); b.type="button"; b.onclick=()=>openCustomsOrder(SH.sid, order.number); w.append(b);
  if(SH.label || SH.status==="label_purchased"){ const pi=el("button","btn sm","Print commercial invoice"); pi.type="button"; pi.onclick=()=>exInvoiceFor(SH.sid, order.number); w.append(pi); }
  if(old) old.replaceWith(w); else { const hd=card.querySelector(".order-head"); if(hd) hd.after(w); else card.prepend(w); }
  if(!EX.cat) exLoad();
}catch(e){} };

// ===== tab wiring =====
const _renderBoard12=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  const te=$("tabExport"); if(te) te.setAttribute("aria-pressed", String(mode==="batch" && BT.view==="export"));
  if(BT.view==="export"){ ["tabBatch","tabPickup","tabSell","tabShipped","tabBarcodes","tabBackorders","tabAnalytics"].forEach(id=>{ const e=$(id); if(e) e.setAttribute("aria-pressed","false"); }); v.textContent=""; return renderExport(v); }
  _renderBoard12();
};
(function(){
  const after=$("tabAnalytics")||$("tabBarcodes")||$("tabBatch"); if(!after || $("tabExport")) return;
  const b=el("button",null,"Export"); b.id="tabExport"; b.type="button"; b.setAttribute("aria-pressed","false"); b.title="International: customs, duties, export checks, commercial invoices";
  b.onclick=()=>{ BT.view="export"; setMode("batch"); exLoad(); renderBoard(); };
  after.after(b);
  const tb=$("tabBatch"); const o=tb.onclick; tb.onclick=()=>{ if(BT.view==="export") BT.view="list"; o(); };
  ["tabAnalytics","tabShipped","tabBarcodes","tabBackorders","tabSell","tabPickup"].forEach(id=>{ const e=$(id); if(!e) return; const o2=e.onclick; e.onclick=(ev)=>{ if(BT.view==="export") BT.view="list"; o2&&o2(ev); }; });
})();
const _setMode12=setMode;
setMode=function(m){ if(m!=="batch"){ const e=$("tabExport"); if(e) e.setAttribute("aria-pressed","false"); } return _setMode12(m); };
// rate errors from export checks: point at the customs dialog
const _apiJ12=apiJ;
apiJ=async function(path, body){ try{ return await _apiJ12(path, body); }catch(e){
  const code=e && e.body && e.body.error; if(/^\/api\/ship\/rates/.test(path) && ["export_hold","customs_zero","eei_needed"].includes(code) && SH && order) setTimeout(()=>{ if(confirmCustoms!==SH.sid){ confirmCustoms=SH.sid; openCustomsOrder(SH.sid, order.number); } },50);
  throw e; } };
let confirmCustoms=null;
setTimeout(()=>exLoad(), 1500);
(function(){ const s=document.createElement("style"); s.textContent=
  ".ex-o .bt-row{grid-template-columns:80px minmax(120px,1fr) minmax(120px,.8fr) minmax(200px,2fr) minmax(200px,1.4fr) 100px;align-items:center}"+
  ".ex-p .bt-row{grid-template-columns:minmax(180px,1.3fr) minmax(200px,1.6fr) 130px 64px 190px 200px;align-items:center}"+
  ".ex-l .bt-row{grid-template-columns:120px minmax(200px,1fr) 120px 62px 74px 100px 90px 40px;align-items:center}"+
  ".ex-c .bt-row{grid-template-columns:60px minmax(260px,1fr) 60px 50px;align-items:center}"+
  ".ex-in{font:500 13.5px var(--f-body)!important;padding:6px 8px!important;min-width:0;width:100%}.ex-miss{background:rgba(240,180,40,.08)}.ex-lic{background:rgba(220,60,60,.1)}"+
  ".ex-grid{display:grid;grid-template-columns:minmax(180px,260px) minmax(200px,1fr);gap:8px 14px;align-items:center;margin:10px 0}.ex-grid .lbl{margin:0!important}"+
  ".ex-top{display:grid;grid-template-columns:1fr 1.4fr;gap:14px;margin-bottom:8px}.ex-tot{font-weight:700;margin:6px 0}.ex-lt{text-align:right;font-family:var(--f-mono)}"+
  ".ex-tax,.ex-box{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:8px 0}.ex-eei{display:grid;gap:6px;margin:8px 0}.ex-hold{display:grid;gap:8px}"+
  "@media (max-width:900px){.ex-o .bt-row,.ex-p .bt-row,.ex-l .bt-row{grid-template-columns:1fr 1fr}.ex-top,.ex-grid{grid-template-columns:1fr}}";
  document.head.append(s); })();
