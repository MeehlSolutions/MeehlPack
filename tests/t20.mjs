import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV}; const calls=[];
const ship=(id,num,items,extra={})=>Object.assign({shipment_id:id,shipment_number:num,shipment_status:"pending",created_at:"2026-12-15T10:00:00Z",order_date:"2026-12-15T10:00:00Z",carrier_id:"se-5298013",service_code:"ups_ground_saver",requested_shipment_service:"Standard Shipping",shipping_paid:{amount:12,currency:"usd"},
  ship_to:{name:"Jane Doe",address_line1:"1 Main",city_locality:"Boise",state_province:"ID",postal_code:"83702",country_code:"US"},
  items:items.map(([sku,q,n])=>({sku,quantity:q,name:n,unit_price:10})), packages:[{package_code:"package",weight:{value:32,unit:"ounce"},dimensions:{unit:"inch",length:16.5,width:10,height:2}}]},extra);
const S1=ship("se-101","4203",[["MS-PLATEN-CLR",1,"Platen"],["A3X-BEEP-CABLE",2,"Cable"]]);
const S2=ship("se-102","4204",[["MS-TRK",1,"Trickler"]]);
const S3=ship("se-103","4205",[["MS-TRK-PRE",1,"Pre-order"]]);
const S5=ship("se-105","4207",[["BOT-BRK-MIDI-34-223-SS",1,"Botnia"],["MS-PLATEN-CLR",1,"Platen"]]); S5.ship_to.email="jane@example.com";
const S4=ship("se-104","4206",[["AND-FX123",1,"FX-123"]],{hold_until_date:"2026-12-30",ship_to:{name:"Pieter",city_locality:"Pretoria",country_code:"ZA"}});
let bought=false;
globalThis.fetch=async(u,init={})=>{ u=String(u); const m=init.method||"GET"; calls.push([m,u,init.body||""]);
  const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("/shipments?shipment_status=pending")) return J({shipments:bought?[S2,S3,S4,S5]:[S1,S2,S3,S4,S5],pages:1});
  if(u.includes("/shipments?shipment_number=4204")) return J({shipments:[S2]});
  if(u.includes("/shipments?shipment_number=4207")) return J({shipments:[S5]});
  if(u.includes("/shipments?shipment_number=4203")) return J({shipments:[bought?{...S1,shipment_status:"label_purchased"}:S1]});
  if(u.endsWith("/shipments/se-105")&&m==="GET") return J(S5);
  if(u.endsWith("/shipments/se-101")&&m==="GET") return J(bought?{...S1,shipment_status:"label_purchased"}:S1);
  if(u.endsWith("/shipments/se-101")&&m==="PUT") return J(JSON.parse(init.body));
  if(u.endsWith("/rates")&&m==="POST") return J({rate_response:{rates:[
     {rate_id:"se-9001",carrier_id:"se-5298013",carrier_friendly_name:"UPS",service_type:"UPS Ground Saver",service_code:"ups_ground_saver",delivery_days:4,shipping_amount:{amount:9.12},other_amount:{amount:0.5}},
     {rate_id:"se-9002",carrier_id:"se-5298012",carrier_friendly_name:"USPS",service_type:"USPS Ground Advantage",service_code:"usps_ground_advantage",delivery_days:3,shipping_amount:{amount:7.85}},
     {rate_id:"se-9003",carrier_id:"se-5298014",carrier_friendly_name:"FedEx",service_type:"FedEx 2Day",service_code:"fedex_2day",delivery_days:2,shipping_amount:{amount:31.4},validation_status:"invalid"}],errors:[]}});
  if(u.endsWith("/v2/rates/se-9001")) return J({rate_id:"se-9001",shipment_id:"se-101",shipping_amount:{amount:9.12},other_amount:{amount:0.5}});
  if(u.includes("/labels/rates/se-9001")){ bought=true; return J({label_id:"se-777",tracking_number:"1Z999",shipment_cost:{amount:9.62},service_code:"ups_ground_saver",carrier_code:"ups"}); }
  if(u.endsWith("/labels/se-777")) return J({label_id:"se-777",label_download:{pdf:"https://api.shipengine.com/v1/downloads/x.pdf"}});
  if(u.includes("downloads/x.pdf")) return new Response("%PDF-1.4 fake",{headers:{"content-type":"application/pdf"}});
  if(u.includes("/labels/se-777/void")) return J({approved:true,message:"ok"});
  if(u.includes("squarespace.com")) return J({inventory:[
   {variantId:"7766ea60-ae9f-43b1-a9fb-398350996190",sku:"SQ5463166",isUnlimited:false,quantity:3},
   {variantId:"977f42ed-c4ff-4217-af92-595fa2414d2f",sku:"SQ1287608",isUnlimited:true},
   {variantId:"fcf42a62-c896-4e03-a0d3-6cccc95c9756",sku:"MS-TRK",isUnlimited:false,quantity:2},
   {variantId:"c4198c10-1162-48af-a9d7-4a47ca1651a1",sku:"SQ8490773",isUnlimited:false,quantity:1},
   {variantId:"5d73a63d-442c-4104-8287-2fd978c15c20",sku:"SQ0781617",isUnlimited:true}],pagination:{hasNextPage:false}});
  return J({},404); };

const _f=globalThis.fetch; let reshipBody=null, voided=false;
globalThis.fetch=async(u,init={})=>{ const s=String(u), m=init.method||"GET"; const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(s.includes("/v2/labels?page_size=100")){ calls.push([m,s,""]); const now=new Date().toISOString();
    return J({labels:[{label_id:"se-777",status:voided?"voided":"completed",voided,created_at:now,ship_date:now,tracking_number:"1Z999",shipment_cost:{amount:9.62},insurance_cost:{amount:0},service_code:"ups_ground_saver",carrier_id:"se-5298013",carrier_code:"ups",shipment_id:"se-101",is_return_label:false},
      {label_id:"se-778",status:"voided",voided:true,created_at:now,tracking_number:"9400",shipment_cost:{amount:5.1},service_code:"usps_ground_advantage",carrier_id:"se-5298012",shipment_id:"se-102"}],pages:1}); }
  if(s.endsWith("/v2/shipments/se-102")&&m==="GET") return J(S2);
  if(s.includes("/labels/se-777/void")){ voided=true; calls.push([m,s,""]); return J({approved:true,message:"ok"}); }
  if(s.includes("/labels/se-777/track")) return J({status_description:"In Transit",estimated_delivery_date:"2026-12-20T00:00:00Z",events:[{occurred_at:new Date().toISOString(),description:"Departed facility",city_locality:"Portland",state_province:"OR"}]});
  if(s.endsWith("/v2/shipments")&&m==="POST"){ reshipBody=JSON.parse(init.body); calls.push([m,s,init.body]); return J({shipments:[{shipment_id:"se-900",shipment_number:reshipBody.shipments[0].shipment_number,shipment_status:"pending",errors:[]}]}); }
  return _f(u,init); };
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m=>{ if(m.type()==="error"&&!/Failed to load resource/.test(m.text())) console.log("CONSOLE",m.text()); });
await pg.route("**/*", async r=>{ const q=r.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return r.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); window.print=()=>{ window.__printed=(window.__printed||0)+document.querySelectorAll("#mcPrint img").length; }; });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1500);
await pg.evaluate(()=>{ MC.printShipPdf=async buf=>{ window.__ship=(window.__ship||0)+1; }; });
// delivery date on rates
await pg.click(".qrow >> text=#4204"); await pg.waitForTimeout(900);
await pg.evaluate(()=>{ SH.oz=80; SH.box=BOXES[0]; renderShip(); });
await pg.click("text=Get rates"); await pg.waitForTimeout(1000);
await pg.screenshot({path:"/tmp/recv/arr.png"});
console.log("arrive:", await pg.$$eval(".rate .arrive", a=>a.map(x=>x.innerText)));
// Barcodes tab
await pg.click("#tabBarcodes"); await pg.waitForTimeout(800);
console.log("chips:", await pg.$$eval(".qchip", cs=>cs.map(c=>c.innerText.replace(/\s+/g," "))));
const need0=await pg.$$eval(".bc-t .bt-row:not(.bt-h)", r=>r.length); console.log("need rows:", need0);
const sample=await pg.evaluate(()=>{ const it=bcCatalog().find(x=>x.sku==="BER-LRHT-264-1535-500"); return it?bcState(it):null; }); console.log("ber before:", JSON.stringify(sample));
await pg.screenshot({path:"/tmp/recv/bc1.png"});
await pg.click("text=/Generate codes for all/"); await pg.waitForTimeout(200);
await pg.click("text=/Yes, make/"); await pg.waitForTimeout(1200);
const reg=JSON.parse(kv.get("barcodes")); console.log("reg next:", reg.next, "count:", Object.keys(reg.map).length);
const codes=JSON.parse(kv.get("codes")); console.log("codes sample:", Object.entries(codes).slice(0,2));
console.log("ber after:", await pg.evaluate(()=>{ const it=bcCatalog().find(x=>x.sku==="BER-LRHT-264-1535-500"); return JSON.stringify(bcState(it))+" alt="+MC.altCode({sku:"BER-LRHT-264-1535-500"}); }));
console.log("need after:", await pg.$$eval(".bc-t .bt-row:not(.bt-h)", r=>r.length), await pg.textContent(".bt-quick"));
// print ticked
await pg.click("text=/Print 1 label each/"); await pg.waitForTimeout(500); console.log("printed:", await pg.evaluate(()=>window.__printed));
// scan a known generated code -> resolves in pack scanning
const berCode=reg.map[Object.keys(reg.map).find(v=>reg.map[v].sku==="BER-LRHT-264-1535-500")].code;
await pg.evaluate(c=>boardScan(c), berCode); await pg.waitForTimeout(300); console.log("scan code:", await pg.textContent("#fb"));
// scan unknown UPC and attach
await pg.evaluate(()=>boardScan("012345678905")); await pg.waitForTimeout(300);
console.log("note:", (await pg.textContent(".note-box")).slice(0,60));
await pg.click(".bc-t .bt-row:not(.bt-h) >> nth=0 >> text=/Use 012345678905/"); await pg.waitForTimeout(800);
const reg2=JSON.parse(kv.get("barcodes")); console.log("upc saved:", Object.values(reg2.map).filter(x=>x.upc).map(x=>x.sku+"="+x.upc));
// bad upc
const bad=await pg.evaluate(async()=>{ try{ await apiJ("/api/barcodes",{action:"upc", vid:Object.keys(CAT.v)[0], upc:"012345678901"}); return "accepted"; }catch(e){ return errMsg(e); } }); console.log("bad upc:", bad);
// label canvas check: barcode now present for long sku -> preview
await pg.evaluate(()=>{ const it=bcCatalog().find(x=>x.sku==="BER-LRHT-264-1535-500"); bcPreview(it); }); await pg.waitForTimeout(300);
await pg.screenshot({path:"/tmp/recv/bc2.png"}); await pg.click(".mc-modal-open button:text-is(\"Close\")");
// Shipped tab
await pg.click("#tabShipped"); await pg.waitForTimeout(1500);
console.log("shipped rows:", await pg.$$eval(".sp-row .sp-top", r=>r.map(x=>x.innerText.replace(/\s+/g," "))));
await pg.screenshot({path:"/tmp/recv/sp1.png"});
await pg.click(".sp-row >> nth=0 >> text=Reprint"); await pg.waitForTimeout(500); console.log("reprint:", await pg.evaluate(()=>window.__ship));
await pg.click(".sp-row >> nth=0 >> text=Track"); await pg.waitForTimeout(500); console.log("track:", (await pg.textContent(".sp-row >> nth=0")).slice(-90));
await pg.click(".sp-row >> nth=0 >> text=/^Void$/"); await pg.waitForTimeout(200);
await pg.click(".sp-row >> nth=0 >> text=/Tap again to void/"); await pg.waitForTimeout(800);
console.log("void call:", calls.filter(c=>c[1].includes("/void")).length, "voided tag:", await pg.evaluate(()=>document.querySelector(".sp-row").innerText.replace(/\s+/g," ").slice(0,120)));
await pg.click(".sp-row >> nth=0 >> text=Reship…"); await pg.waitForTimeout(800);
await pg.screenshot({path:"/tmp/recv/sp2.png"});
await pg.click("text=Create reship order"); await pg.waitForTimeout(1200);
console.log("reship:", JSON.stringify({n:reshipBody&&reshipBody.shipments[0].shipment_number, items:reshipBody&&reshipBody.shipments[0].items, notes:reshipBody&&reshipBody.shipments[0].internal_notes, to:reshipBody&&reshipBody.shipments[0].ship_to.name}));
console.log("adjust:", calls.filter(c=>c[1].includes("inventory/adjust")).map(c=>c[2]).slice(-1));
console.log("ok box:", await pg.textContent(".note-box.ok").catch(()=>"none"));
// receive page loads with barcodes
await pg.goto("http://t.local/receive"); await pg.waitForTimeout(1500);
console.log("recv alt:", await pg.evaluate(()=>MC.altCode({vid:Object.keys(MC.bcReg)[0]})));
await b.close();
