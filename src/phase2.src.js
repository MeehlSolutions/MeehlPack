/* ---------- Phase 2: rules, address checks, late orders, notes, merge, returns, photos, end of day, report, low stock, keys ---------- */
// ----- sounds -----
const _beepBase=beep;
beep=function(ok){ if(store.get("sound")==="0") return; _beepBase(ok); };
function chime(){ if(store.get("sound")==="0") return; try{ audio = audio || new (window.AudioContext||window.webkitAudioContext)();
  [880,1175,1568].forEach((f,i)=>{ const o=audio.createOscillator(), g=audio.createGain(); o.connect(g); g.connect(audio.destination); o.type="sine"; o.frequency.value=f; g.gain.value=.08; const t=audio.currentTime+i*.12; o.start(t); o.stop(t+.14); }); }catch(e){} }

// ----- late orders (2+ business days old) -----
function bizDays(iso){ const d=new Date(iso); if(isNaN(d)) return 0; let n=0; const t=new Date(d); const now=Date.now();
  for(let i=0;i<120;i++){ t.setDate(t.getDate()+1); if(t>now) break; if(t.getDay()!==0 && t.getDay()!==6) n++; } return n; }
const isLate = x => bizDays(x.order_date||x.created)>=2;

// ----- shipping rules -----
let RULES=(()=>{ try{ return JSON.parse(store.get("shipRules"))||null; }catch(e){ return null; } })() || {maxDays:"", usps:true, ups:true, fedex:true};
function loadRules(){ if(!PIN) return; apiJ("/api/setting?k=rules").then(r=>{ if(r.value && typeof r.value==="object"){ RULES=Object.assign({maxDays:"",usps:true,ups:true,fedex:true,shipOffset:0}, r.value); store.set("shipRules",JSON.stringify(RULES)); } }).catch(()=>{}); }
const famOf = r => { const t=((r.carrier||"")+" "+(r.service_code||"")).toLowerCase(); return /usps|stamps/.test(t)?"usps":/ups/.test(t)?"ups":/fedex/.test(t)?"fedex":"other"; };
function pickRate(rates){
  if(!rates || !rates.length) return null;
  const md=parseInt(RULES.maxDays,10);
  const ok=rates.filter(r=>RULES[famOf(r)]!==false && (!(md>0) || !r.days || r.days<=md));
  return (ok.length?ok:rates).slice().sort((a,b)=>a.amount-b.amount)[0];
}
function openRules(){
  const {box,close}=modal("Shipping rules", 520);
  const md=el("input","txt"); md.type="number"; md.min="0"; md.placeholder="Any"; md.value=RULES.maxDays||""; md.style.maxWidth="140px"; md.style.font="600 16px var(--f-mono)";
  const cks={}; const cw=el("div","bt-quick");
  [["usps","USPS"],["ups","UPS"],["fedex","FedEx"]].forEach(([k,t])=>{ const l=el("label","bt-chk"); const c=el("input"); c.type="checkbox"; c.checked=RULES[k]!==false; cks[k]=c; l.append(c, el("span",null,t)); cw.append(l); });
  const so=el("select","bt-sel"); [["0","Today"],["1","Next business day (24 h)"],["2","2 business days out (48 h)"],["3","3 business days out"]].forEach(([v2,t])=>so.append(new Option(t,v2))); so.value=String(RULES.shipOffset||0); so.style.maxWidth="320px";
  const save=el("button","btn","Save"); save.type="button";
  save.onclick=()=>{ RULES={maxDays:md.value.trim(), usps:cks.usps.checked, ups:cks.ups.checked, fedex:cks.fedex.checked, shipOffset:+so.value||0}; if(typeof SHIPDATE!=="undefined") SHIPDATE.d=null; store.set("shipRules",JSON.stringify(RULES)); apiJ("/api/setting?k=rules",{value:RULES}).catch(()=>{}); close(); MC.toast("Shipping rules saved","ok"); if(mode==="batch") renderBoard(); };
  box.append(el("p","hint","The station always picks the cheapest rate that fits these rules. You can still pick another rate by hand. PO Box addresses always get USPS only."),
    lblEl("Arrives within (days)"), md, lblEl("Carriers allowed"), cw, lblEl("Default ship date for new labels"), so,
    el("p","hint","Weekends are skipped. You can still change the date on the Pack screen or in a batch before getting rates."), rowOf(save, cancelBtn(close)));
}

// ----- address check -----
function addrIssues(st, intl){
  const out=[]; if(!st) return [{bad:true, t:"No address"}];
  if(!st.name) out.push({bad:true,t:"No name"});
  if(!st.line1) out.push({bad:true,t:"No street address"});
  if(!st.city) out.push({bad:true,t:"No city"});
  if(!intl){
    if(!/^\d{5}(-?\d{4})?$/.test(String(st.zip||"").trim())) out.push({bad:true,t:"ZIP code looks wrong ("+(st.zip||"blank")+")"});
    if(!/^[A-Za-z]{2}$/.test(String(st.state||"").trim())) out.push({bad:true,t:"State looks wrong ("+(st.state||"blank")+")"});
    if(st.line1 && !/\d/.test(st.line1+" "+(st.line2||"")) && !/general delivery/i.test(st.line1)) out.push({t:"No house number in the street address"});
  }
  if(/\b(p\.?\s*o\.?\s*box|post office box)\b/i.test((st.line1||"")+" "+(st.line2||""))) out.push({t:"PO Box: USPS only (UPS and FedEx can't deliver)"});
  return out;
}
const addrTxt = st => st ? [st.name, st.company, st.line1, st.line2, [st.city, st.state].filter(Boolean).join(", ")+" "+(st.zip||""), st.country&&st.country!=="US"?st.country:""].filter(s=>s&&String(s).trim()).join("\n") : "";

// ----- same-address orders (merge) -----
const addrKey = x => x.ship_to ? [norm(x.ship_to.line1).replace(/\W/g,""), String(x.ship_to.zip||"").slice(0,5)].join("|") : "";
function mates(x){ const k=addrKey(x); if(!k || k==="|") return []; return Q.list.filter(y=>y.shipment_id!==x.shipment_id && !y.hold && !x.hold && addrKey(y)===k); }

// ----- small UI helpers -----
function modal(title, w){ const ov=el("div","mc-modal-open"); ov.style.cssText="position:fixed;inset:0;z-index:50;background:rgba(10,14,18,.6);display:grid;place-items:center;padding:16px";
  const box=el("div","card"); box.style.cssText+="width:min("+(w||640)+"px,100%);display:grid;gap:10px;max-height:92vh;overflow:auto"; ov.append(box); document.body.append(ov);
  const close=()=>{ ov.remove(); if(box.onclose) box.onclose(); }; ov.onclick=e=>{ if(e.target===ov) close(); }; box.append(el("div","order-no sm",title)); return {box, close}; }
const lblEl = t => { const x=el("label","lbl",t); x.style.margin="4px 0 0"; return x; };
const rowOf = (...k) => { const r=el("div","row"); r.style.flexWrap="wrap"; r.append(...k); return r; };
const cancelBtn = close => { const c=el("button","btn ghost","Close"); c.type="button"; c.onclick=close; return c; };
async function authBlob(path){ const r=await fetch(MC.API+path,{headers:{"x-pack-pin":PIN}}); if(!r.ok){ let m=""; try{ m=(await r.json()).message||""; }catch(e){} throw new Error(m||("HTTP "+r.status)); } return r.blob(); }

// ----- customs editor -----
const DEF_CUSTOMS=["# International customs, one line per SKU start (the longest match wins).","# SKU start = HS code | description | country of origin (2 letters)","MS- = | Reloading equipment accessory | US"].join("\n");
let CUSTOMS_TEXT=null;
async function openCustoms(){
  const {box,close}=modal("Customs info for international orders", 760);
  if(CUSTOMS_TEXT==null){ try{ const r=await apiJ("/api/setting?k=customs"); CUSTOMS_TEXT=r.value||DEF_CUSTOMS; }catch(e){ CUSTOMS_TEXT=DEF_CUSTOMS; } }
  const ta=el("textarea","bt-ta"); ta.value=CUSTOMS_TEXT; ta.spellcheck=false;
  const save=el("button","btn","Save"); save.type="button";
  save.onclick=()=>{ CUSTOMS_TEXT=ta.value; apiJ("/api/setting?k=customs",{value:ta.value}).then(()=>{ close(); MC.toast("Customs info saved","ok"); }).catch(e=>MC.toast(errMsg(e),"bad")); };
  box.append(el("p","hint","When an international order has no customs form in ShipStation, the station fills one from this list when you get rates: each item's description, value (its price), HS code and country of origin. If an item isn't covered, the station tells you which SKU to add. The HS code can be left blank."), ta, rowOf(save, cancelBtn(close)));
}

// ----- low stock -----
let LOWSTOCK=+(store.get("lowStock")||2);
function lowList(){ const out=[]; for(const sku of Object.keys(CAT.i)){ const s=STK.get(sku); if(s && !s.unlimited && s.qty<=LOWSTOCK) out.push({sku, qty:s.qty}); } return out.sort((a,b)=>a.qty-b.qty||a.sku.localeCompare(b.sku)); }
function lowStockCard(){
  const c=el("div","card"); const head=el("div","order-head"); const l=el("div");
  const list=lowList();
  l.append(el("div","order-no sm","Low stock ("+list.length+")"), el("div","who","Tracked items in Squarespace at or below the level you set. Unlimited items aren't counted."));
  const lv=el("input","qin"); lv.type="number"; lv.min="0"; lv.value=String(LOWSTOCK); lv.setAttribute("aria-label","Low stock level");
  lv.onchange=()=>{ LOWSTOCK=Math.max(0,parseInt(lv.value,10)||0); store.set("lowStock",String(LOWSTOCK)); apiJ("/api/setting?k=lowstock",{value:LOWSTOCK}).catch(()=>{}); renderStock(); };
  const r=el("div","row"); r.style.alignItems="center"; r.append(el("span","hint","At or below"), lv);
  head.append(l, r); c.append(head);
  if(!STK.size){ c.append(el("p","hint","Loading stock…")); return c; }
  if(!list.length){ c.append(el("p","hint","Nothing is low.")); return c; }
  const t=el("div","bt-skip"); t.style.color="var(--ink)";
  list.forEach(x=>{ const d=el("div","bt-low"); d.append(el("b",null,String(x.qty)), el("span",null,itemName(x.sku)+(itemOpt(x.sku)?" · "+itemOpt(x.sku):"")), el("span","sku",x.sku)); t.append(d); });
  c.append(t);
  const cp=el("button","btn ghost sm","Copy as a reorder list"); cp.type="button"; cp.style.marginTop="10px";
  cp.onclick=async()=>{ const txt="Reorder list "+new Date().toLocaleDateString()+"\n"+list.map(x=>x.sku+"\t"+itemName(x.sku)+(itemOpt(x.sku)?" ("+itemOpt(x.sku)+")":"")+"\ton hand: "+x.qty).join("\n");
    try{ await navigator.clipboard.writeText(txt); MC.toast("Copied","ok"); }catch(e){ MC.toast("Couldn't copy","bad"); } };
  c.append(cp); return c;
}
const _renderStock2=renderStock;
renderStock=function(){ _renderStock2(); const v=$("stockView"); if(v) v.append(lowStockCard()); };

// ----- order card extras: notes, gift, merge, photos, history -----
const HIST={};
function orderExtras(card){
  const q=Q.list.find(x=>x.shipment_id===order.sid) || {};
  if(q.notes || q.gift){ const n=el("div","note-box"); if(q.notes) n.append(el("div",null,"📝 Customer note: "+q.notes)); if(q.gift) n.append(el("div",null,"🎁 Gift order"+(q.gift_msg?": \""+q.gift_msg+"\"":"")+" — no prices in the box")); card.append(n); }
  if(q.international){ const iv=invState(q); card.append(el("div","note-box "+(iv.k==="paid"?"ok":"warn"), "International: "+iv.long+(q.hold?" · on hold in ShipStation":""))); }
  const m=mates(q); if(m.length && order.status!=="label_purchased"){
    const b=el("div","note-box");
    const on=(order.also||[]).length>0;
    b.append(el("div",null,"📦 Same address: "+m.map(x=>"#"+x.number+" ("+x.items.reduce((a,i)=>a+i.qty,0)+" items)").join(", ")+(on?" — packing together in this box":"")));
    const t=el("button","btn ghost sm", on?"Pack separately":"Pack together in one box"); t.type="button"; t.style.marginTop="6px";
    t.onclick=()=>{ if(on){ order.also=[]; order.rows=applyPrepacks(buildRows(order.baseLines||[])); } else { order.also=m.map(x=>x.shipment_id);
        const lines=(order.baseLines||[]).slice(); m.forEach(x=>x.items.forEach(i=>lines.push({sku:i.sku, qty:i.qty, name:i.name})));
        order.rows=applyPrepacks(buildRows(lines)); m.forEach(x=>{ order.rows.forEach(r=>{ if(x.items.some(i=>{ const k=itemSku(i); return r.any.includes(k) || (CAT.k[k]||[]).some(c=>r.any.includes(c.sku)); })) r.from.add("#"+x.number); }); }); }
      if(SH){ SH.rates=null; SH.sel=null; } renderOrder(); renderShip(); };
    b.append(t); card.append(b);
  }
  // photos + history
  const h=el("div","row"); h.style.cssText="flex-wrap:wrap;align-items:center;margin-top:8px;gap:8px";
  const pb=el("button","btn ghost sm","📷 Add photo"); pb.type="button"; pb.onclick=()=>takePhoto(String(order.number));
  h.append(pb);
  const hi=HIST[order.number];
  if(hi===undefined){ HIST[order.number]=null; apiJ("/api/history?order="+encodeURIComponent(order.number)).then(r=>{ HIST[order.number]=r; if(order && String(order.number)===String(r && order.number)) renderOrder(); else if(order) renderOrder(); }).catch(()=>{}); }
  else if(hi){ const bits=[];
    hi.packs.slice(-1).forEach(p=>bits.push("Packed"+(p.who?" by "+p.who:"")+" "+new Date(p.t).toLocaleString(undefined,{month:"numeric",day:"numeric",hour:"numeric",minute:"2-digit"})));
    hi.labels.filter(l=>!l.voided && !l.ret).slice(-1).forEach(l=>bits.push("Label "+(l.tracking||"")+(l.who?" by "+l.who:"")));
    hi.labels.filter(l=>l.ret && !l.voided).forEach(l=>bits.push("Return label "+(l.tracking||"")));
    if(bits.length) h.append(el("span","hint",bits.join(" · ")));
    if(hi.photos && hi.photos.length){ const ph=el("div","ph-row"); hi.photos.slice(-6).forEach(p=>{ const im=el("img"); im.alt="Packing photo"; im.loading="lazy"; authBlob("/api/photo/img?key="+encodeURIComponent(p.key)).then(b=>{ im.src=URL.createObjectURL(b); im.onclick=()=>window.open(im.src,"_blank"); }).catch(()=>{}); ph.append(im); }); h.append(ph); }
  }
  card.append(h);
}
function takePhoto(orderNo){
  const inp=el("input"); inp.type="file"; inp.accept="image/*"; inp.capture="environment";
  inp.onchange=async()=>{ const f=inp.files&&inp.files[0]; if(!f) return;
    try{ const img=await createImageBitmap(f); const sc=Math.min(1, 1280/Math.max(img.width,img.height)); const cv=document.createElement("canvas"); cv.width=Math.round(img.width*sc); cv.height=Math.round(img.height*sc);
      cv.getContext("2d").drawImage(img,0,0,cv.width,cv.height); let q=.75, data=cv.toDataURL("image/jpeg",q); while(data.length>1300000 && q>.3){ q-=.15; data=cv.toDataURL("image/jpeg",q); }
      await apiJ("/api/photo?order="+encodeURIComponent(orderNo),{data, who:MC.cfg.who||""}); delete HIST[orderNo]; MC.toast("Photo saved to #"+orderNo,"ok"); if(order) renderOrder(); }
    catch(e){ MC.toast("Photo not saved: "+errMsg(e),"bad"); } };
  inp.click();
}

// ----- return labels -----
function openReturn(o){ // o: {sid, number, ship_to, box?, oz?}
  const {box,close}=modal("Return label · #"+o.number, 620);
  const st={rates:null, sel:null, ret:null, busy:"", label:null, err:""};
  const b0=o.box||BOXES[0]||{l:12,w:12,h:6};
  const L=el("input","qin"), W=el("input","qin"), H=el("input","qin"), OZ=el("input","qin");
  [[L,b0.l],[W,b0.w],[H,b0.h],[OZ,o.oz||32]].forEach(([i,v])=>{ i.type="number"; i.min="0"; i.step="0.1"; i.value=String(v); i.onchange=()=>{ st.rates=null; draw(); }; });
  const body=el("div"); box.append(el("p","hint","A prepaid label from the customer back to the shop. You see the price before anything is bought. Returns to: Meehl Solutions, Hillsboro."), lblEl("Box (in) and weight (oz)"), rowOf(L, el("span","x","×"), W, el("span","x","×"), H, el("span","x","in  ·"), OZ, el("span","x","oz")), body);
  box.onclose=()=>{ if(st.ret && !st.label) apiJ("/api/ship/return/cancel",{ret_shipment_id:st.ret}).catch(()=>{}); };
  async function price(){ st.busy="rates"; st.err=""; draw();
    try{ const r=await apiJ("/api/ship/return/rates",{shipment_id:o.sid, weight_oz:+OZ.value, dims:{l:+L.value,w:+W.value,h:+H.value}}); st.rates=r.rates||[]; st.ret=r.ret_shipment_id; st.sel=(pickRate(st.rates)||{}).rate_id||null; if(!st.rates.length) st.err="No rates came back. "+(r.errors||[]).join(" "); }
    catch(e){ st.err=errMsg(e); } st.busy=""; draw(); }
  async function buy(){ const r=st.rates.find(x=>x.rate_id===st.sel); if(!r) return; st.busy="buy"; st.err=""; draw();
    try{ const b=await apiJ("/api/ship/return/buy",{rate_id:r.rate_id, expected_amount:r.amount, order:o.number, who:MC.cfg.who||""}); st.label=b; beep(true); if(o.onLabel) try{ o.onLabel(b); }catch(e){}
      const blob=await authBlob("/api/ship/label?id="+encodeURIComponent(b.label_id)); st.pdf=URL.createObjectURL(blob); }
    catch(e){ st.err=errMsg(e); beep(false); } st.busy=""; draw(); MC.renderStats("stats"); }
  function draw(){ body.textContent="";
    if(st.label){ const ok=el("div","done-banner"); ok.append(el("b",null,"Return label bought"), el("div",null,money2(st.label.cost)+" · "+svcTxt(st.label.service)+" · "+(st.label.tracking||"")));
      const pr=el("button","btn ghost w","Print"); pr.onclick=async()=>{ try{ await MC.printShipPdf(await (await authBlob("/api/ship/label?id="+encodeURIComponent(st.label.label_id))).arrayBuffer()); }catch(e){ MC.toast(errMsg(e),"bad"); } };
      const op=el("a","btn ghost w","Open PDF (to attach)"); if(st.pdf){ op.href=st.pdf; op.target="_blank"; op.download="return-label-"+o.number+".pdf"; }
      const em=el("button","btn ghost w","Email customer"); em.onclick=()=>{ const first=String((o.ship_to&&o.ship_to.name)||"").split(/\s+/)[0]||"";
        const txt=["Hi"+(first?" "+first.charAt(0).toUpperCase()+first.slice(1).toLowerCase():"")+",","","Here's your prepaid return label for order #"+o.number+". Print the attached label, tape it to the box, and drop it off with "+svcTxt(st.label.carrier||"")+".","","Tracking number: "+(st.label.tracking||""),"","Thank you,","Meehl Solutions"].join("\n");
        if(typeof composeMail==="function"){ composeMail({title:"Email the return label", to:o.email||"", subject:"Return label for your Meehl Solutions order #"+o.number, text:txt, order:String(o.number), kind:"return", extra:{attach_label:st.label.label_id},
          note:"Send now attaches the label PDF for you. If you use Gmail, attach the PDF from Open PDF yourself.", onSent:()=>{ if(o.onEmailed) o.onEmailed("sent"); }, onGmail:()=>{ if(o.onEmailed) o.onEmailed("gmail"); } }); return; }
        window.open("https://mail.google.com/mail/?view=cm&fs=1&to="+encodeURIComponent(o.email||"")+"&su="+encodeURIComponent("Return label for your Meehl Solutions order #"+o.number)+"&body="+encodeURIComponent(txt),"_blank");
        MC.toast("Gmail opened. Attach the PDF, check it and press Send.","ok"); };
      const row=rowOf(pr,op,em); ok.append(row); body.append(ok); return; }
    const gp=el("button", st.rates?"btn ghost":"btn", st.busy==="rates"?"Getting prices…":st.rates?"Get prices again":"Get prices"); gp.type="button"; gp.disabled=!!st.busy; gp.onclick=price; gp.style.width="100%"; body.append(gp);
    if(st.rates && st.rates.length){ const ul=el("div","rates"); st.rates.forEach(r=>{ const b=el("button","rate"+(r.rate_id===st.sel?" on":"")); b.type="button"; const l=el("div"); l.append(el("b",null,rlabel(r)), el("div","rsub",r.days?r.days+" days":"")); b.append(l, el("div","amt",money2(r.amount))); b.onclick=()=>{ st.sel=r.rate_id; draw(); }; ul.append(b); }); body.append(ul);
      const r=st.rates.find(x=>x.rate_id===st.sel); if(r){ const bb=el("button","btn buy", st.busy==="buy"?"Buying…":"Buy return label  "+money2(r.amount)); bb.type="button"; bb.disabled=!!st.busy; bb.style.cssText+="width:100%;margin-top:10px"; bb.onclick=buy; body.append(bb); } }
    if(st.err) body.append(el("div","err",st.err));
  }
  draw(); box.append(rowOf(cancelBtn(close)));
}

// ----- end of day + shipping cost report -----
const CARRIER_NAMES={"se-5298012":"USPS","se-5298013":"UPS","se-5298014":"FedEx","se-5298018":"DHL"};
const carrierName = e => CARRIER_NAMES[e.carrier_id] || svcTxt(e.carrier||"") || "Other";
async function renderEod(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const l=el("div"); l.append(el("div","order-no","End of day"), el("div","who",new Date().toLocaleDateString(undefined,{weekday:"long",month:"long",day:"numeric"})));
  const bk=el("button","btn ghost sm","Back to orders"); bk.type="button"; bk.onclick=()=>{ BT.view="list"; renderBoard(); }; head.append(l,bk); c.append(head);
  if(!BT.eod){ c.append(el("p","hint","Loading…")); apiJ("/api/ship/eod").then(r=>{ BT.eod=r; renderBoard(); }).catch(e=>{ BT.eod={err:errMsg(e), labels:[], packs:[], manifests:[]}; renderBoard(); }); return; }
  const E=BT.eod; if(E.err) c.append(el("div","err",E.err));
  const live=E.labels.filter(x=>!x.voided), outb=live.filter(x=>!x.ret);
  const spend=live.reduce((a,x)=>a+(+x.cost||0),0), charged=outb.reduce((a,x)=>a+(+x.charged||0),0);
  const open=Q.list.filter(x=>!x.hold), late=open.filter(isLate);
  const tiles=el("div","eod-tiles");
  [["Labels",String(live.length)],["Postage",money2(spend)],["Shipping charged",money2(charged)],["Packed",String(E.packs.length)],["Still to ship",String(open.length)],["Late (2+ business days)",String(late.length)]]
    .forEach(([k,v2],i)=>{ const t=el("div","eod-tile"+(i===5&&late.length?" bad":"")); t.append(el("div","k",k), el("div","v",v2)); tiles.append(t); });
  c.append(tiles);
  // by carrier with SCAN form
  const by=new Map(); outb.forEach(x=>{ const k=x.carrier_id||carrierName(x); const e=by.get(k)||{name:carrierName(x), id:x.carrier_id, list:[]}; e.list.push(x); by.set(k,e); });
  c.append(el("div","qhead","By carrier"));
  if(!by.size) c.append(el("p","hint","No labels yet today."));
  for(const e of by.values()){
    const r=el("div","bt-lab"); r.style.gridTemplateColumns="90px 1fr 100px auto";
    r.append(el("b",null,e.name), el("span",null,e.list.length+" label"+(e.list.length===1?"":"s")+" · "+e.list.map(x=>"#"+x.order).join(", ")), el("span",null,money2(e.list.reduce((a,x)=>a+(+x.cost||0),0))));
    const acts=el("span");
    if(/USPS/.test(e.name) && e.id){
      const done=(E.manifests||[]).filter(m=>m.carrier_id===e.id);
      if(done.length){ done.forEach(m=>{ const b=el("button","btn ghost sm","Print SCAN form"); b.type="button"; b.onclick=async()=>{ try{ const bl=await authBlob("/api/ship/manifest/pdf?id="+encodeURIComponent(m.manifest_id)); window.open(URL.createObjectURL(bl),"_blank"); }catch(er){ MC.toast(errMsg(er),"bad"); } }; acts.append(b); }); }
      const mk=el("button","btn sm",done.length?"New SCAN form":"Make USPS SCAN form"); mk.type="button";
      mk.onclick=async()=>{ mk.disabled=true; try{ await apiJ("/api/ship/manifest",{carrier_id:e.id, label_ids:e.list.map(x=>x.label_id), ship_date:E.day}); BT.eod=null; MC.toast("SCAN form made. Print it and hand it to the carrier with the packages.","ok"); renderBoard(); }catch(er){ MC.toast(errMsg(er),"bad"); mk.disabled=false; } };
      acts.append(mk);
    } else if(/UPS|FEDEX/i.test(e.name)){ const pb=el("button","btn ghost sm","Schedule pickup"); pb.type="button"; pb.onclick=()=>{ PU.day=E.day; PU.carrier=e.id; BT.view="pickup"; renderBoard(); }; acts.append(pb); }
    r.append(acts); c.append(r);
  }
  // packers
  if(E.packs.length){ c.append(el("div","qhead","Packed today")); const by2=new Map(); E.packs.forEach(p=>{ const k=p.who||"(no name set)"; by2.set(k,(by2.get(k)||[]).concat(p)); });
    for(const [k,arr] of by2){ const r=el("div","bt-lab"); r.style.gridTemplateColumns="160px 1fr"; r.append(el("b",null,k), el("span",null,arr.length+" orders · "+arr.map(p=>"#"+p.order).join(", "))); c.append(r); } }
  if((E.later||[]).length){ c.append(el("div","qhead","Prepped for a later ship date")); const by3=new Map(); E.later.forEach(x=>by3.set(x.ship,(by3.get(x.ship)||[]).concat(x)));
    [...by3.entries()].sort((a,b)=>a[0].localeCompare(b[0])).forEach(([d,arr])=>{ const r=el("div","bt-lab"); r.style.gridTemplateColumns="140px 1fr 100px"; r.append(el("b",null,fmtDay(d)), el("span",null,arr.length+" label"+(arr.length===1?"":"s")+" · "+arr.map(x=>"#"+x.order+" "+carrierName(x)).join(", ")), el("span",null,money2(arr.reduce((a,x)=>a+(+x.cost||0),0)))); c.append(r); }); }
  if(late.length){ c.append(el("div","qhead","Late orders still open")); const s=el("div","bt-skip"); late.forEach(x=>s.append(el("div",null,"#"+x.number+" "+((x.ship_to&&x.ship_to.name)||"")+" · ordered "+new Date(x.order_date||x.created).toLocaleDateString()+(isBack(x)?" · backorder":"")))); c.append(s); }
  const rp=el("button","btn ghost","Shipping cost report"); rp.type="button"; rp.style.marginTop="12px"; rp.onclick=()=>{ BT.view="report"; renderBoard(); }; c.append(rp);
}
const isBack = x => typeof orderStock==="function" && orderStock(x)==="back";
async function renderReport(v){
  const c=el("div","card"); v.append(c);
  const head=el("div","order-head"); const l=el("div"); l.append(el("div","order-no","Shipping cost report"), el("div","who","Postage you paid vs shipping customers paid, by week (last 8 weeks). Voided labels left out."));
  const bk=el("button","btn ghost sm","Back"); bk.type="button"; bk.onclick=()=>{ BT.view="eod"; renderBoard(); }; head.append(l,bk); c.append(head);
  if(!BT.report){ c.append(el("p","hint","Loading…")); apiJ("/api/ship/report?weeks=8").then(r=>{ BT.report=r; renderBoard(); }).catch(e=>{ BT.report={err:errMsg(e), days:[]}; renderBoard(); }); return; }
  if(BT.report.err) c.append(el("div","err",BT.report.err));
  const wk=new Map();
  for(const d of BT.report.days){ const dt=new Date(d.day+"T12:00:00"); const mon=new Date(dt); mon.setDate(dt.getDate()-((dt.getDay()+6)%7)); const k=mon.toISOString().slice(0,10);
    const w=wk.get(k)||{n:0,cost:0,charged:0,ret:0,unknown:0}; for(const e of d.labels){ if(e.voided) continue; if(e.ret){ w.ret+=+e.cost||0; continue; } w.n++; w.cost+=+e.cost||0; if(e.charged==null) w.unknown++; else w.charged+=+e.charged||0; } wk.set(k,w); }
  const t=el("div","bt-table"); const h=el("div","bt-row bt-h rep"); ["Week of","Labels","Postage","Charged","Difference","Returns"].forEach(x=>h.append(el("span",null,x))); t.append(h);
  let tot={n:0,cost:0,charged:0,ret:0};
  [...wk.entries()].sort((a,b)=>b[0].localeCompare(a[0])).slice(0,8).forEach(([k,w])=>{ const r=el("div","bt-row rep"); const diff=w.charged-w.cost;
    r.append(el("span",null,new Date(k+"T12:00:00").toLocaleDateString(undefined,{month:"short",day:"numeric"})), el("span",null,String(w.n)), el("span",null,money2(w.cost)), el("span",null,money2(w.charged)+(w.unknown?" *":"")), el("span",diff<0?"neg":"pos",(diff<0?"−":"+")+money2(Math.abs(diff))), el("span",null,w.ret?money2(w.ret):"–"));
    t.append(r); tot.n+=w.n; tot.cost+=w.cost; tot.charged+=w.charged; tot.ret+=w.ret; });
  const r=el("div","bt-row rep bt-h"); const diff=tot.charged-tot.cost; r.append(el("span",null,"Total"), el("span",null,String(tot.n)), el("span",null,money2(tot.cost)), el("span",null,money2(tot.charged)), el("span",null,(diff<0?"−":"+")+money2(Math.abs(diff))), el("span",null,money2(tot.ret))); t.append(r);
  c.append(t, el("p","hint","* Labels bought before this report existed don't have the charged amount, so those weeks read low on Charged. Free-shipping orders count as $0 charged."));
}

// ----- hook the board: views, columns, quick buttons -----
const _renderBoardBase=renderBoard;
renderBoard=function(){
  const v=$("batchView"); if(!v) return;
  if(BT.view==="eod"){ v.textContent=""; return renderEod(v); }
  if(BT.view==="report"){ v.textContent=""; return renderReport(v); }
  _renderBoardBase();
  if(BT.view==="list"){ const qs=v.querySelector(".bt-quick"); if(qs){
    const mk=(t,fn)=>{ const b=el("button","btn ghost sm",t); b.type="button"; b.onclick=fn; qs.append(b); };
    mk("Shipping rules…", openRules); mk("Customs…", openCustoms); mk("End of day", ()=>{ BT.view="eod"; BT.eod=null; renderBoard(); }); mk("Keys (?)", openHelp); } }
};
// rates follow the rules in batches too
const _rateRowBase=rateRow;
rateRow=async function(r){ await _rateRowBase(r); if(r.rates && r.rates.length){ r.rate=pickRate(r.rates)||r.rates[0]; renderBoard(); } };

// ----- keyboard help -----
function openHelp(){
  const {box,close}=modal("Keyboard shortcuts", 560);
  const rows=[["F2","Orders board (open orders, pick list, batch)"],["F3","Identify an item"],["F4","Receive stock"],["F6","Get rates (Pack screen)"],["F9","Refresh orders"],["Esc","Next order / back to the orders list"],["F7","Pick list for ticked orders (Orders)"],["F8","Ship ticked orders as a batch (Orders)"],["F10","Customer lookup"],["?","This list"]];
  const t=el("div","bt-skip"); t.style.color="var(--ink)"; rows.forEach(([k,d])=>{ const r=el("div","bt-low"); r.style.gridTemplateColumns="60px 1fr"; r.append(el("kbd",null,k), el("span",null,d)); t.append(r); });
  const sl=el("label","bt-chk"); const sc=el("input"); sc.type="checkbox"; sc.checked=store.get("sound")!=="0"; sc.onchange=()=>{ store.set("sound",sc.checked?"1":"0"); if(sc.checked) chime(); }; sl.append(sc, el("span",null,"Sounds on (beep on each scan, chime when an order or batch is done)"));
  box.append(t, sl, rowOf(cancelBtn(close)));
}
document.addEventListener("keydown", e=>{
  if(document.querySelector(".mc-modal-open") || e.ctrlKey || e.metaKey || e.altKey) return;
  if(e.key==="?" && (!MC.isField(e.target) || (e.target.id==="scanInput" && !e.target.value))){ e.preventDefault(); openHelp(); }
});
loadRules();
