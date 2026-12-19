/* Meehl pack & receive station: shared code (served at /common.js)
   - label drawing on a canvas at printer resolution (2.25 x 1.25 / 1.5 in)
   - printing: browser dialog (default) or QZ Tray (named printers, no dialog)
   - USB HID scale (WebHID)
   - keyboard-wedge scanner capture
   - settings dialog, employee name, today's stats */
(function(){
"use strict";
const MC = window.MC = {};
const $ = id => document.getElementById(id);
function el(tag, cls, text){ const e=document.createElement(tag); if(cls) e.className=cls; if(text!=null) e.textContent=text; return e; }
MC.el = el; MC.code128Bits = t => code128Bits(t);
const store = MC.store = { get(k){ try{ return localStorage.getItem(k); }catch(e){ return null; } }, set(k,v){ try{ localStorage.setItem(k,v); }catch(e){} }, del(k){ try{ localStorage.removeItem(k); }catch(e){} } };
const isField = MC.isField = t => !!t && (t.tagName==="INPUT" || t.tagName==="TEXTAREA" || t.tagName==="SELECT" || t.isContentEditable);

/* ---------- settings ---------- */
const DEF = { mode:"browser", itemPrinter:"", shipPrinter:"", labH:"1.5", dpi:"203", who:"" };
MC.cfg = Object.assign({}, DEF, (()=>{ try{ return JSON.parse(store.get("mcCfg"))||{}; }catch(e){ return {}; } })());
if(store.get("labSize")==="15" && !store.get("mcCfg")) MC.cfg.labH="1.5";
MC.saveCfg = () => store.set("mcCfg", JSON.stringify(MC.cfg));

/* ---------- API ---------- */
MC.API = (window.PACK_API || "").replace(/\/$/,"");
MC.pin = () => store.get("packPin") || "";
MC.get = async (path) => { const r=await fetch(MC.API+path,{headers:{"x-pack-pin":MC.pin()}}); let b={}; try{ b=await r.json(); }catch(e){} if(!r.ok) { const e=new Error(b.message||b.error||("HTTP "+r.status)); e.body=b; e.status=r.status; throw e; } return b; };
MC.post = async (path, body) => { const r=await fetch(MC.API+path,{method:"POST",headers:{"x-pack-pin":MC.pin(),"content-type":"application/json"},body:JSON.stringify(body)}); let b={}; try{ b=await r.json(); }catch(e){} if(!r.ok){ const e=new Error(b.message||b.error||("HTTP "+r.status)); e.body=b; e.status=r.status; throw e; } return b; };

/* ---------- label drawing ---------- */
const C128="11011001100110011011001100110011010010011000100100011001000100110010011001000100110001001000110010011001001000110010001001100010010010110011100100110111001001100111010111001100100111011001001110011011001110010110010111001100100111011011100100110011101001110110111011101001100111001011001110010011011101100100111001101001110011001011011011000110110001101100011011010100011000100010110001000100011010110001000100011010001000110001011010001000110001010001100010001010110111000101100011101000110111010111011000101110001101000111011011101110110110100011101100010111011011101000110111000101101110111011101011000111010001101110001011011101101000111011000101110001101011101111010110010000101111000101010100110000101000011001001011000010010000110100001011001000010011010110010000101100001001001101000010011000010100001101001000011001011000010010110010100001111011101011000010100100011110101010011110010010111100100100111101011110010010011110100100111100101111010010011110010100111100100101101101111011011110110111101101101010111100010100011110100010111101011110100010111100010111101010001111010001010111011110101111011101110101111011110101110110100001001101001000011010011100", C128_STOP="1100011101011";
function code128Bits(text){
  const vals=[104]; for(const ch of text){ const c=ch.charCodeAt(0); if(c<32||c>126) return null; vals.push(c-32); }
  let sum=104; for(let i=1;i<vals.length;i++) sum+=vals[i]*i; vals.push(sum%103);
  return vals.map(v=>C128.substr(v*11,11)).join("")+C128_STOP;
}
function wrap(ctx, text, maxW, maxLines){
  const words=String(text||"").split(/\s+/).filter(Boolean); const lines=[]; let cur="";
  for(let i=0;i<words.length;i++){
    const w=words[i], t=cur?cur+" "+w:w;
    if(ctx.measureText(t).width<=maxW){ cur=t; continue; }
    if(cur){ lines.push(cur); cur=w; } else { // single long word: hard-break
      let s=w; while(ctx.measureText(s).width>maxW && s.length>1) s=s.slice(0,-1); lines.push(s); cur=w.slice(s.length); }
    if(lines.length===maxLines){ cur=""; break; }
  }
  if(cur && lines.length<maxLines) lines.push(cur);
  const used=lines.join(" ").split(/\s+/).filter(Boolean).length;
  if(lines.length===maxLines && used<words.length){ let last=lines[maxLines-1]+"…"; while(ctx.measureText(last).width>maxW && last.length>2) last=last.slice(0,-2)+"…"; lines[maxLines-1]=last; }
  return lines;
}
// it: {sku, n, o}. Returns a canvas at printer resolution.
MC.labelCanvas = function(it, opt){
  opt=opt||{}; const dpi=+(opt.dpi||MC.cfg.dpi||203), hIn=+(opt.h||MC.cfg.labH||1.25);
  const W=Math.round(2.25*dpi), H=Math.round(hIn*dpi), px=pt=>pt/72*dpi;
  const c=document.createElement("canvas"); c.width=W; c.height=H; const g=c.getContext("2d");
  g.fillStyle="#fff"; g.fillRect(0,0,W,H); g.fillStyle="#000"; g.textBaseline="top";
  const mx=Math.round(.07*dpi), my=Math.round(.06*dpi);
  const tall=hIn>=1.4;
  // QR top-right
  const qSize=Math.round((tall?.8:.66)*dpi);
  try{
    const q=qrcode(0,"M"); q.addData(it.sku); q.make(); const n=q.getModuleCount();
    const m=Math.max(1, Math.floor(qSize/(n+2))); const qs=m*(n+2); const qx=W-mx-qs+m, qy=my+m;
    for(let r=0;r<n;r++) for(let cc=0;cc<n;cc++) if(q.isDark(r,cc)) g.fillRect(qx+cc*m, qy+r*m, m, m);
  }catch(e){}
  // barcode decision
  const mod=Math.max(2, Math.round(dpi/101.5)); // 2 dots at 203, 3 at 300
  const fitsAt = t => { const b=t?code128Bits(String(t)):null; return b && (b.length+20)*mod <= W-2*mx+mod*10 ? b : null; };
  // barcode: the SKU when it fits, else the product's Meehl code (Barcodes tab), else its UPC
  let bcTxt=it.sku, bits=fitsAt(it.sku);
  if(!bits){ const alt=it.bc || MC.altCode(it); const b2=fitsAt(alt); if(b2){ bits=b2; bcTxt=alt; } }
  const hasBC = !!bits;
  const skuPt = hasBC ? 8 : (tall?12:11);
  const skuH = px(skuPt);
  const bcH = hasBC ? Math.round((tall?.32:.27)*dpi) : 0;
  const bottomY = H-my;
  // text block
  const textW = W-2*mx-qSize-Math.round(.05*dpi);
  const textBottom = bottomY - skuH - (hasBC ? bcH+Math.round(.04*dpi) : Math.round(.06*dpi));
  let y=my;
  g.font="bold "+px(tall?9.4:8.6)+"px Arial, Helvetica, sans-serif";
  const lhN=px(tall?9.4:8.6)*1.12;
  const maxN=Math.max(1, Math.min(tall?5:4, Math.floor((textBottom-y)/lhN) - (it.o?1:0)));
  for(const ln of wrap(g, it.n, textW, maxN)){ g.fillText(ln, mx, y); y+=lhN; }
  if(it.o){
    g.font=px(tall?7.6:7)+"px Arial, Helvetica, sans-serif"; const lhO=px(tall?7.6:7)*1.12;
    const maxO=Math.max(0, Math.floor((textBottom-y)/lhO)); y+=px(1);
    for(const ln of wrap(g, it.o, textW, Math.min(3,maxO))){ g.fillText(ln, mx, y); y+=lhO; }
  }
  // barcode
  if(hasBC){
    const total=(bits.length+20)*mod; const x0=Math.round((W-total)/2)+10*mod; const by=bottomY-skuH-px(1)-bcH;
    for(let i=0;i<bits.length;i++) if(bits[i]==="1") g.fillRect(x0+i*mod, by, mod, bcH);
  }
  // SKU text
  g.font="bold "+px(skuPt)+"px 'Courier New', Consolas, monospace"; g.textAlign="center"; g.textBaseline="bottom";
  let s = bcTxt!==it.sku ? bcTxt+"  "+it.sku : it.sku; while(g.measureText(s).width>W-2*mx && s.length>3) s=s.slice(0,-1);
  g.fillText(s, W/2, bottomY);
  return c;
};
/* ---------- barcode registry (Barcodes tab): vid -> {code, upc, sku} ---------- */
MC.bcReg = {}; let bcBySku = {};
MC.setBarcodes = function(map){ MC.bcReg = map || {}; bcBySku = {}; for(const [v,x] of Object.entries(MC.bcReg)) if(x && x.sku) bcBySku[String(x.sku).toUpperCase()] = x; };
// catalog UPCs (CAT.i[sku].gtin) are the fallback when the registry has nothing for a product
function catGtin(it){ try{ if(typeof CAT==="undefined" || !CAT || !CAT.i) return null; let sku=it.sku; if(it.vid && CAT.v && CAT.v[it.vid]) sku=CAT.v[it.vid][0]; const g=CAT.i[sku] && CAT.i[sku].gtin; return g ? String(g) : null; }catch(e){ return null; } }
MC.altCode = function(it){ const x = (it.vid && MC.bcReg[it.vid]) || bcBySku[String(it.sku||"").toUpperCase()]; return (x && (x.code || x.upc)) || catGtin(it) || null; };
MC.bcFits = function(t){ const dpi=+(MC.cfg.dpi||203), W=Math.round(2.25*dpi), mx=Math.round(.07*dpi), mod=Math.max(2, Math.round(dpi/101.5)); const b=t?code128Bits(String(t)):null; return !!(b && (b.length+20)*mod <= W-2*mx+mod*10); };
MC.loadBarcodes = function(){ if(!MC.pin()) return Promise.resolve(); return MC.get("/api/barcodes").then(r=>{ MC.setBarcodes(r.map); return r; }).catch(()=>{}); };
MC.labelPreview = function(it){
  const c=MC.labelCanvas(it); const img=new Image(); img.src=c.toDataURL("image/png");
  img.style.width="2.25in"; img.style.height=(+MC.cfg.labH)+"in"; img.className="labimg"; img.alt=it.sku+" label";
  return img;
};

/* ---------- printing ---------- */
let printArea=null, pageStyle=null;
function ensurePrintArea(){
  if(printArea) return;
  printArea=el("div"); printArea.id="mcPrint"; document.body.append(printArea);
  const st=el("style"); st.textContent="#mcPrint{display:none}@media print{html,body{background:#fff!important;margin:0!important;padding:0!important}body>*:not(#mcPrint){display:none!important}#mcPrint{display:block!important}#mcPrint img{display:block;page-break-after:always;break-after:page}#mcPrint img:last-child{page-break-after:auto;break-after:auto}}";
  document.head.append(st);
  pageStyle=el("style"); document.head.append(pageStyle);
}
function browserPrintImages(urls, wIn, hIn){
  ensurePrintArea(); printArea.textContent="";
  pageStyle.textContent="@page{size:"+wIn+"in "+hIn+"in;margin:0}";
  for(const u of urls){ const i=new Image(); i.src=u; i.style.width=wIn+"in"; i.style.height=hIn+"in"; printArea.append(i); }
  return new Promise(res=>setTimeout(()=>{ window.print(); res(); }, 80));
}
// jobs: [[item, count], ...]
MC.printItems = async function(jobs){
  const urls=[]; const cache=new Map();
  for(const [it,n] of jobs){ if(!n) continue; let u=cache.get(it.sku); if(!u){ u=MC.labelCanvas(it).toDataURL("image/png"); cache.set(it.sku,u); } for(let i=0;i<n;i++) urls.push(u); }
  if(!urls.length) return 0;
  const hIn=+MC.cfg.labH;
  if(MC.cfg.mode==="qz" && MC.cfg.itemPrinter){
    try{
      await MC.qzConnect();
      const cfg=qz.configs.create(MC.cfg.itemPrinter,{size:{width:2.25,height:hIn}, units:"in", scaleContent:true, rasterize:false, colorType:"blackwhite", margins:0, density:+MC.cfg.dpi});
      await qz.print(cfg, urls.map(u=>({type:"pixel", format:"image", flavor:"base64", data:u.split(",")[1]})));
      return urls.length;
    }catch(e){ MC.toast("QZ Tray print failed ("+(e.message||e)+"). Opening the print dialog instead.","bad"); }
  }
  await browserPrintImages(urls, 2.25, hIn);
  return urls.length;
};
// Shipping label: ArrayBuffer of a 4x6 PDF
MC.printShipPdf = async function(buf){
  if(MC.cfg.mode==="qz" && MC.cfg.shipPrinter){
    try{
      await MC.qzConnect();
      let bin=""; const u8=new Uint8Array(buf); for(let i=0;i<u8.length;i+=0x8000) bin+=String.fromCharCode.apply(null, u8.subarray(i,i+0x8000));
      const cfg=qz.configs.create(MC.cfg.shipPrinter,{size:{width:4,height:6}, units:"in", scaleContent:true, colorType:"blackwhite", margins:0});
      await qz.print(cfg,[{type:"pixel", format:"pdf", flavor:"base64", data:btoa(bin)}]);
      return true;
    }catch(e){ MC.toast("QZ Tray print failed ("+(e.message||e)+"). Opening the label instead.","bad"); }
  }
  const url=URL.createObjectURL(new Blob([buf],{type:"application/pdf"}));
  const f=el("iframe"); f.style.cssText="position:fixed;right:0;bottom:0;width:1px;height:1px;border:0;opacity:0"; f.src=url; document.body.append(f);
  await new Promise(res=>{ f.onload=()=>setTimeout(()=>{ try{ f.contentWindow.focus(); f.contentWindow.print(); }catch(e){ window.open(url,"_blank"); } res(); }, 300); setTimeout(res, 5000); });
  setTimeout(()=>{ f.remove(); URL.revokeObjectURL(url); }, 120000);
  return true;
};

/* ---------- QZ Tray ---------- */
let qzReady=null;
MC.qzConnect = function(){
  if(window.qz && qz.websocket.isActive()) return Promise.resolve();
  if(qzReady) return qzReady;
  qzReady=(async()=>{
    if(!window.qz){ await new Promise((res,rej)=>{ const s=el("script"); s.src="https://cdn.jsdelivr.net/npm/qz-tray@2.2.4/qz-tray.js"; s.onload=res; s.onerror=()=>rej(new Error("couldn't load QZ library")); document.head.append(s); }); }
    let cert="";
    try{ const r=await fetch(MC.API+"/api/qz/cert",{headers:{"x-pack-pin":MC.pin()}}); if(r.ok) cert=await r.text(); }catch(e){}
    qz.security.setCertificatePromise((res)=>res(cert||undefined));
    if(cert){
      qz.security.setSignatureAlgorithm("SHA512");
      qz.security.setSignaturePromise(toSign=>(res,rej)=>{ fetch(MC.API+"/api/qz/sign",{method:"POST",headers:{"x-pack-pin":MC.pin(),"content-type":"text/plain"},body:toSign}).then(r=>r.ok?r.text():Promise.reject(new Error("sign "+r.status))).then(res).catch(rej); });
    } else qz.security.setSignaturePromise(()=>res=>res());
    await qz.websocket.connect({retries:2, delay:1});
  })().catch(e=>{ qzReady=null; throw new Error("QZ Tray isn't running on this computer"); });
  return qzReady;
};

/* ---------- USB scale (WebHID, HID POS scale) ---------- */
const UNITS={1:["mg",1/28349.5],2:["g",1/28.3495],3:["kg",35.274],11:["oz",1],12:["lb",16],10:["ozt",1.09714]};
const SCALE_VIDS=[0x0922,0x1446,0x2474,0x0eb8];
const isScaleDev=d=>!!d && ((d.collections||[]).some(c=>c.usagePage===0x8d) || SCALE_VIDS.includes(d.vendorId));
MC.scale = { dev:null, oz:null, stable:false, listeners:new Set(), paired:store.get("scalePaired")==="1", hooked:false,
  supported(){ return !!navigator.hid; },
  on(fn){ this.listeners.add(fn); return ()=>this.listeners.delete(fn); },
  emit(){ for(const f of this.listeners) try{ f(this.oz, this.stable, !!this.dev); }catch(e){}
    // A scale this browser was paired with but that is switched off (DYMO M10/M25 turn themselves off after a few idle minutes)
    const ind=document.getElementById("scaleInd");
    if(ind && !this.dev && this.paired){ ind.hidden=false; ind.textContent="⚖ Scale off"; ind.title="The USB scale is off or unplugged. Turn it on and it reconnects by itself."; }
    else if(ind) ind.title=this.dev?(this.dev.productName||"USB scale"):""; },
  hook(){
    if(this.hooked || !this.supported()) return; this.hooked=true;
    // the scale switching back on (or being plugged in again) shows up as a new HID connection: take it right away
    navigator.hid.addEventListener("connect", e=>{ if(!this.dev && isScaleDev(e.device)) setTimeout(()=>{ if(!this.dev) this.attach(e.device).catch(()=>{}); }, 400); });
    navigator.hid.addEventListener("disconnect", e=>{ if(e.device===this.dev){ this.dev=null; this.oz=null; this.paired=true; this.emit(); } });
  },
  async attach(dev){
    if(!dev) return false;
    this.hook();
    if(!dev.opened) await dev.open();
    this.dev=dev; this.paired=true; store.set("scalePaired","1");
    if(!dev._mcScale){ dev._mcScale=true;
      // HID POS scale data report (report 3 on DYMO/Stamps.com): status, unit, exponent, weight lo, weight hi
      const has3=(dev.collections||[]).some(c=>(c.inputReports||[]).some(r=>r.reportId===3));
      dev.addEventListener("inputreport", e=>{
        if(has3 && e.reportId!==3) return;
        const d=e.data; if(d.byteLength<5) return;
        const status=d.getUint8(0), unit=d.getUint8(1), exp=d.getInt8(2), raw=d.getUint8(3)+(d.getUint8(4)<<8);
        const u=UNITS[unit]; if(!u || status>8) return;
        let v=raw*Math.pow(10,exp)*u[1]; if(status===5) v=-v; if(status===2) v=0;
        this.oz=Math.round(v*10)/10; this.stable=(status===4||status===2); this.emit();
      });
    }
    this.emit(); return true;
  },
  async auto(){ if(!this.supported()) return false; this.hook(); const ds=(await navigator.hid.getDevices()).filter(isScaleDev); const d=ds.find(x=>x.collections.some(c=>c.usagePage===0x8d))||ds[0]; if(d) return this.attach(d); this.emit(); return false; },
  async pick(){ if(!this.supported()) throw new Error("This browser can't read USB scales. Use Chrome or Edge on the computer the scale is plugged into."); const ds=await navigator.hid.requestDevice({filters:[{usagePage:0x8d},{vendorId:0x0922},{vendorId:0x1446},{vendorId:0x2474},{vendorId:0x0eb8}]}); if(!ds.length) throw new Error("No scale chosen. If the list was empty, turn the scale on (it switches itself off after a few minutes) and try again."); return this.attach(ds[0]); }
};
MC.fmtOz = oz => { if(oz==null) return "–"; const lb=Math.floor(oz/16), o=Math.round((oz-lb*16)*10)/10; return (lb? lb+" lb ":"")+o+" oz"; };

/* ---------- toast ---------- */
MC.toast = function(text, kind){
  let t=$("mcToast"); if(!t){ t=el("div"); t.id="mcToast"; t.style.cssText="position:fixed;left:50%;top:70px;transform:translateX(-50%);z-index:60;max-width:min(640px,92vw);padding:12px 16px;border-radius:12px;font:600 15px Inter,system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.25);transition:opacity .2s"; document.body.append(t); }
  t.textContent=text; t.style.background= kind==="bad"?"#b4232c":kind==="ok"?"#147a3f":"#20262d"; t.style.color="#fff"; t.style.opacity="1";
  clearTimeout(t._h); t._h=setTimeout(()=>t.style.opacity="0", kind==="bad"?6000:3000);
};

/* ---------- scanner capture ---------- */
// A fast burst of keys ending in Enter is a scan, wherever the cursor is. onScan(code) handles it.
// typeInto: id of the input that ordinary typing outside a field should go to.
MC.scanner = function(onScan, typeInto){
  let burst=null;
  document.addEventListener("keydown", e=>{
    if(document.querySelector(".mc-modal-open")) return;
    const ov=document.getElementById("pinOv"); if(ov && !ov.hidden) return;
    const now=performance.now();
    if(e.key && e.key.length===1 && !e.ctrlKey && !e.metaKey && !e.altKey){
      if(!burst || now-burst.last>45) burst={t:e.target, v:isField(e.target)?e.target.value:null, keys:"", last:now, fast:0};
      else burst.fast++;
      burst.keys+=e.key; burst.last=now;
      if(!isField(e.target) && typeInto){ const inp=$(typeInto); if(inp){ e.preventDefault(); inp.focus(); inp.value+=e.key; inp.dispatchEvent(new Event("input")); } }
      return;
    }
    if(e.key==="Enter" && burst && now-burst.last<80 && burst.keys.length>=4 && burst.fast>=burst.keys.length-2){
      e.preventDefault(); e.stopImmediatePropagation();
      if(isField(burst.t) && burst.v!=null){ burst.t.value=burst.v; burst.t.dispatchEvent(new Event("input")); }
      const code=burst.keys; burst=null; onScan(code); return;
    }
  }, true);
  // Keep the cursor ready: clicks on non-fields put it back in the scan box.
  if(typeInto) document.addEventListener("click", e=>{ if(document.querySelector(".mc-modal-open")) return; if(!isField(e.target) && !String(window.getSelection()||"")) setTimeout(()=>{ if(!isField(document.activeElement)){ const i=$(typeInto); if(i&&i.offsetParent) i.focus(); } },0); });
};

/* ---------- settings dialog ---------- */
MC.openSettings = async function(onChange){
  const ov=el("div","mc-modal-open"); ov.style.cssText="position:fixed;inset:0;z-index:50;background:rgba(10,14,18,.6);display:grid;place-items:center;padding:16px";
  const box=el("div"); box.style.cssText="background:#fff;color:#161b21;border-radius:14px;padding:18px;width:min(560px,100%);display:grid;gap:12px;font:15px Inter,system-ui,sans-serif;max-height:90vh;overflow:auto";
  ov.append(box); document.body.append(ov);
  const close=()=>{ ov.remove(); if(onChange) onChange(); };
  ov.onclick=e=>{ if(e.target===ov) close(); };
  const row=(label, ctl, hint)=>{ const w=el("label"); w.style.cssText="display:grid;gap:4px"; const l=el("span",null,label); l.style.cssText="font:600 12px Inter;letter-spacing:.08em;text-transform:uppercase;color:#5a6573"; w.append(l, ctl); if(hint){ const h=el("span",null,hint); h.style.cssText="font-size:12px;color:#5a6573"; w.append(h); } return w; };
  const sel=(opts, val)=>{ const s=el("select"); s.style.cssText="font:500 15px Inter;padding:8px;border-radius:8px;border:1px solid #d5dbe2"; for(const [v,t] of opts){ const o=el("option",null,t); o.value=v; s.append(o); } s.value=val; return s; };
  const inp=(val, ph)=>{ const i=el("input"); i.value=val||""; i.placeholder=ph||""; i.style.cssText="font:500 15px Inter;padding:8px;border-radius:8px;border:1px solid #d5dbe2"; return i; };
  const h=el("div",null,"Station settings"); h.style.cssText="font:italic 800 22px Kanit,Arial Black,sans-serif;text-transform:uppercase";
  const who=inp(MC.cfg.who,"e.g. Lauren");
  const mode=sel([["browser","Browser print dialog (or Chrome silent printing)"],["qz","QZ Tray: send to named printers, no dialog"]], MC.cfg.mode);
  const labH=sel([["1.25","2.25 × 1.25 in"],["1.5","2.25 × 1.5 in"]], MC.cfg.labH);
  const dpi=sel([["203","203 dpi (most thermal printers)"],["300","300 dpi"]], MC.cfg.dpi);
  const ip=sel([["",""]], MC.cfg.itemPrinter), sp=sel([["",""]], MC.cfg.shipPrinter);
  const qzRows=el("div"); qzRows.style.cssText="display:grid;gap:12px";
  const qzStat=el("div",null,""); qzStat.style.cssText="font-size:13px;color:#5a6573";
  qzRows.append(row("Item label printer", ip), row("Shipping label printer (4×6)", sp), qzStat);
  const loadPrinters=async()=>{
    qzStat.textContent="Connecting to QZ Tray…";
    try{ await MC.qzConnect(); const list=await qz.printers.find(); for(const s of [ip,sp]){ const cur=s===ip?MC.cfg.itemPrinter:MC.cfg.shipPrinter; s.textContent=""; s.append(el("option",null,"Choose a printer…")); s.firstChild.value=""; for(const p of list){ const o=el("option",null,p); o.value=p; s.append(o); } s.value=cur; }
      qzStat.textContent="QZ Tray connected. "+list.length+" printers found."; }
    catch(e){ qzStat.textContent="QZ Tray isn't running on this computer. Install it from qz.io/download, start it, then reopen settings."; }
  };
  const showQz=()=>{ qzRows.style.display = mode.value==="qz" ? "grid" : "none"; if(mode.value==="qz") loadPrinters(); };
  mode.onchange=showQz;
  const scaleBtn=el("button",null, MC.scale.dev ? "Scale connected: "+(MC.scale.dev.productName||"USB scale") : "Connect USB scale");
  scaleBtn.type="button"; scaleBtn.style.cssText="font:700 14px Inter;padding:10px;border-radius:10px;border:1px solid #d5dbe2;background:#f6f8fa;cursor:pointer";
  scaleBtn.onclick=async()=>{ try{ await MC.scale.pick(); scaleBtn.textContent="Scale connected: "+(MC.scale.dev.productName||"USB scale"); }catch(e){ scaleBtn.textContent=e.message||"No scale chosen"; } };
  const testBtn=el("button",null,"Print a test item label"); testBtn.type="button"; testBtn.style.cssText=scaleBtn.style.cssText;
  const save=el("button",null,"Save"); save.type="button"; save.style.cssText="font:700 16px Inter;padding:12px;border-radius:10px;border:0;background:#1d5fd1;color:#fff;cursor:pointer";
  const apply=()=>{ MC.cfg.who=who.value.trim(); MC.cfg.mode=mode.value; MC.cfg.labH=labH.value; MC.cfg.dpi=dpi.value; MC.cfg.itemPrinter=ip.value; MC.cfg.shipPrinter=sp.value; MC.saveCfg(); };
  testBtn.onclick=()=>{ apply(); MC.printItems([[{sku:"MS-PLATEN-CLR", n:"Test label · Transparent FX Series Platen Cover", o:"Meehl Solutions"},1]]); };
  save.onclick=()=>{ apply(); close(); MC.toast("Settings saved","ok"); };
  box.append(h, row("Your name", who, "Shown on the receiving history so everyone can see who received what."),
    row("Label roll", labH), row("Printer resolution", dpi), row("Printing", mode), qzRows,
    row("Scale", scaleBtn, "USB postal scales that show up as a HID scale (most DYMO, Stamps.com, Mettler Toledo and similar). Chrome or Edge only."),
    testBtn, save);
  showQz();
};

/* ---------- today's stats ---------- */
MC.renderStats = async function(target){
  const t=$(target); if(!t) return;
  try{ const s=await MC.get("/api/stats/today"); if(!s || s.kv===false){ t.textContent=""; return; }
    const money=v=>"$"+(Math.round((v||0)*100)/100).toFixed(2);
    t.textContent="Today: "+(s.packed||0)+" packed · "+(s.labels||0)+" labels ("+money(s.postage)+") · "+(s.received||0)+" units received";
  }catch(e){ t.textContent=""; }
};
})();
