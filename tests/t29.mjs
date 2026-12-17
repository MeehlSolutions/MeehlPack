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
const S6=ship("se-106","4208",[["MS-TRK",1,"Meehl Solutions Trickler"],["SQ0791030",1,"Powder Jug Funnel Kit"]],{ship_to:{name:"Mike R",address_line1:"6 Northcote St",city_locality:"Hamilton",state_province:"ON",postal_code:"L8L 7H9",country_code:"CA",phone:"+19055550000"},customs:{contents:"merchandise",customs_items:[{description:"Trickler",quantity:1,value:599,value_currency:"usd"},{description:"Funnel",quantity:1,value:0,value_currency:"usd"}]}}); S6.items[1].unit_price=0; S6.items[0].unit_price=599;
let putBody=null;
const S4=ship("se-104","4206",[["AND-FX123",1,"FX-123"]],{hold_until_date:"2026-12-30",ship_to:{name:"Pieter",city_locality:"Pretoria",country_code:"ZA"}});
let bought=false;
globalThis.fetch=async(u,init={})=>{ u=String(u); const m=init.method||"GET"; calls.push([m,u,init.body||""]);
  const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("/shipments?shipment_status=pending")) return J({shipments:bought?[S2,S3,S4,S5]:[S1,S2,S3,S4,S5,S6],pages:1});
  if(u.includes("/shipments?shipment_number=4204")) return J({shipments:[S2]});
  if(u.includes("/shipments?shipment_number=4207")) return J({shipments:[S5]});
  if(u.includes("/shipments?shipment_number=4203")) return J({shipments:[bought?{...S1,shipment_status:"label_purchased"}:S1]});
  if(u.endsWith("/shipments/se-105")&&m==="GET") return J(S5);
  if(u.endsWith("/shipments/se-106")&&m==="GET") return J(S6);
  if(u.endsWith("/shipments/se-106")&&m==="PUT"){ putBody=JSON.parse(init.body); Object.assign(S6,{customs:putBody.customs,advanced_options:putBody.advanced_options}); return J(putBody); }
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
    return J({labels:[{label_id:"se-777",status:voided?"voided":"completed",voided,created_at:now,ship_date:now,tracking_number:"1Z999",shipment_cost:{amount:9.62},insurance_cost:{amount:0},service_code:"usps_media_mail",carrier_id:"se-5298012",carrier_code:"ups",shipment_id:"se-101",is_return_label:false,packages:[{weight:{value:40,unit:"ounce"},dimensions:{length:12,width:12,height:6}}]},{label_id:"se-779",status:"voided",voided:true,created_at:new Date(Date.now()-60000).toISOString(),tracking_number:"9401",shipment_cost:{amount:4.39},service_code:"usps_media_mail",carrier_id:"se-5298012",shipment_id:"se-101",packages:[{weight:{value:30,unit:"ounce"},dimensions:{length:8,width:8,height:6}}]},
      {label_id:"se-778",status:"voided",voided:true,created_at:now,tracking_number:"9400",shipment_cost:{amount:5.1},service_code:"usps_ground_advantage",carrier_id:"se-5298012",shipment_id:"se-102"}],pages:1}); }
  if(s.endsWith("/v2/shipments/se-102")&&m==="GET") return J(S2);
  if(s.includes("/labels/se-777/void")){ voided=true; calls.push([m,s,""]); return J({approved:true,message:"ok"}); }

  if(s.includes("/labels/se-777/track")) return J({status_description:"In Transit",estimated_delivery_date:"2026-12-20T00:00:00Z",events:[{occurred_at:new Date().toISOString(),description:"Shipping Label Created, USPS Awaiting Item",city_locality:"Portland",state_province:"OR"}]});
  if(s.endsWith("/v2/shipments")&&m==="POST"){ reshipBody=JSON.parse(init.body); calls.push([m,s,init.body]); return J({shipments:[{shipment_id:"se-900",shipment_number:reshipBody.shipments[0].shipment_number,shipment_status:"pending",errors:[]}]}); }
  return _f(u,init); };
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m=>{ if(m.type()==="error"&&!/Failed to load resource/.test(m.text())) console.log("CONSOLE",m.text()); });
await pg.route("**/*", async r=>{ const q=r.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":u.includes("pdf-lib")?"/tmp/recvbuild/pl/package/dist/pdf-lib.min.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return r.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); window.print=()=>{ window.__printed=(window.__printed||0)+document.querySelectorAll("#mcPrint img").length; }; });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1500);
await pg.evaluate(()=>{ window.__pdfs=[]; MC.printShipPdf=async buf=>{ window.__pdfs.push(1); }; });
const j=async(path,body)=>pg.evaluate(async([p,b])=>{ try{ return await apiJ(p,b); }catch(e){ return {ERR:(e.body&&e.body.error)||e.message, msg:e.body&&e.body.message}; } },[path,body]);
// 1. Export tab
await pg.click("#tabExport"); await pg.waitForTimeout(800);
console.log("orders:", await pg.$$eval(".ex-o .bt-row:not(.bt-h)", r=>r.map(x=>x.innerText.replace(/\s+/g," ").slice(0,140))));
// 2. rates blocked for $0 customs line
console.log("rates before:", JSON.stringify(await j("/api/ship/rates",{shipment_id:"se-106",weight_oz:90,dims:{l:12,w:12,h:6}})).slice(0,200));
// 3. products: fill two, mark Trickler license, save via button
await pg.click(".g-subs button:nth-child(2)"); await pg.waitForTimeout(300);
console.log("product rows:", await pg.$$eval(".ex-p .bt-row:not(.bt-h)", r=>r.length));
await pg.evaluate(()=>{ EX.draft["MS-TRK"]={desc:"Powder dispenser (scale accessory)",hs:"8423.90",origin:"US",mode:"price",value:0,exp:"license"}; EX.draft["MS-FUNNEL-KIT"]={desc:"Plastic funnel",hs:"3926.90",origin:"US",mode:"price",value:15,exp:"ok"}; EX.dirty=true; renderBoard(); });
await pg.click(".g-tools .btn:not(.ghost)"); await pg.waitForTimeout(600);
const cat=JSON.parse(kv.get("customs:cat")); console.log("cat saved:", Object.keys(cat.items).length, cat.items["MS-TRK"].exp, "alias SQ0791030 ->", cat.alias["SQ0791030"]);
// 4. open customs dialog
await pg.evaluate(()=>openCustomsOrder("se-106","4208")); await pg.waitForTimeout(800);
console.log("lines:", await pg.$$eval(".ex-l .bt-row:not(.bt-h)", r=>r.map(x=>[...x.querySelectorAll("input")].map(i=>i.value).join("|"))));
console.log("hold shown:", await pg.$$eval(".ex-hold", r=>r.length), "| tot:", await pg.$eval(".ex-tot", e=>e.textContent));
// save without clearing -> export_hold
await pg.click("text=Save to ShipStation"); await pg.waitForTimeout(600);
console.log("save1:", await pg.evaluate(()=>[...document.querySelectorAll(".mc-modal-open .err")].map(e=>e.textContent).pop()));
// clear + DDP + VAT
await pg.evaluate(()=>{ const m=document.querySelector(".mc-modal-open"); const cb=m.querySelector(".ex-hold input[type=checkbox]"); const n=m.querySelector(".ex-hold input.txt"); n.value="EAR99 checked"; n.dispatchEvent(new Event("input")); cb.checked=true; cb.dispatchEvent(new Event("change")); });
await pg.selectOption(".mc-modal-open .ex-grid select >> nth=2", "ddp"); await pg.waitForTimeout(200);
await pg.evaluate(()=>{ const m=document.querySelector(".mc-modal-open"); const n=m.querySelector(".ex-hold input.txt"); n.value="EAR99 checked"; n.dispatchEvent(new Event("input")); const cb=m.querySelector(".ex-hold input[type=checkbox]"); cb.checked=true; cb.dispatchEvent(new Event("change")); const tv=m.querySelector(".ex-tax input"); tv.value="GB123456789"; tv.dispatchEvent(new Event("input")); });
await pg.click("text=Save to ShipStation"); await pg.waitForTimeout(800);
console.log("save2:", await pg.evaluate(()=>[...document.querySelectorAll(".mc-modal-open .note-box, .mc-modal-open .err")].map(e=>e.textContent).pop()));
console.log("PUT customs:", JSON.stringify(putBody&&putBody.customs).slice(0,400), "| ddp:", putBody&&putBody.advanced_options.delivered_duty_paid, "| tax:", JSON.stringify(putBody&&putBody.tax_identifiers));
// 5. rates now allowed
console.log("rates after:", JSON.stringify(await j("/api/ship/rates",{shipment_id:"se-106",weight_oz:90,dims:{l:12,w:12,h:6}})).slice(0,120));
// 6. invoice
await pg.click("text=Print commercial invoice (4×6)"); await pg.waitForTimeout(1500);
console.log("pdfs printed:", await pg.evaluate(()=>window.__pdfs.length));
const bytes=await pg.evaluate(async()=>{ const D=await apiJ("/api/ship/customs?id=se-106"); const L=await pdfLib(); let saved; const o=MC.printShipPdf; MC.printShipPdf=async b=>{ saved=Array.from(new Uint8Array(b)); }; await exInvoice(D,D.saved,"4x6"); MC.printShipPdf=o; return saved; });
fs.writeFileSync("/tmp/recv/ci.pdf", Buffer.from(bytes)); console.log("pdf bytes", bytes.length);
// 7. EEI: big value
await pg.evaluate(()=>document.querySelector(".mc-modal-open .btn.ghost:last-child")?.click());
console.log("eei:", JSON.stringify(await j("/api/ship/customs",{shipment_id:"se-106",form:{items:[{sku:"MS-TRK",desc:"Powder dispenser",qty:5,value:600,hs:"8423.90",origin:"US",exp:"ok"}]}})).slice(0,200));
await pg.screenshot({path:"/tmp/recv/t29.png"});
await b.close();
