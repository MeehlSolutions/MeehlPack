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
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m=>{ if(m.type()==="error"&&!/Failed to load resource/.test(m.text())) console.log("CONSOLE",m.text()); });
await pg.route("**/*", async r=>{ const q=r.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return r.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); window.print=()=>{ window.__printed=(window.__printed||0)+document.querySelectorAll("#mcPrint img").length; }; });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1200);
await pg.evaluate(()=>{ MC.printShipPdf=async buf=>{ window.__ship=(window.__ship||0)+1; window.__shipBytes=buf.byteLength; }; });
console.log("queue:", await pg.$$eval(".qrow", rs=>rs.map(r=>r.innerText.replace(/\s+/g," "))));
await pg.screenshot({path:"/tmp/recv/p0.png"});
await pg.click(".qrow >> nth=0"); await pg.waitForTimeout(800);
console.log("order:", (await pg.textContent("#orderView")).slice(0,120));
console.log("chips:", await pg.$$eval(".qchip", cs=>cs.map(c=>c.innerText.replace(/\s+/g," "))));
console.log("badges:", await pg.$$eval("#orderView .stk", cs=>cs.map(c=>c.innerText)));
await pg.click(".qchip >> text=In stock"); await pg.waitForTimeout(100);
console.log("ready:", await pg.$$eval(".qrow b", rs=>rs.map(r=>r.innerText)));
await pg.click(".qchip >> text=Backorder"); await pg.waitForTimeout(100);
console.log("back:", await pg.$$eval(".qrow b", rs=>rs.map(r=>r.innerText)));
await pg.click(".qchip >> text=Not tracked"); await pg.waitForTimeout(100);
console.log("untracked:", await pg.$$eval(".qrow b", rs=>rs.map(r=>r.innerText)));
await pg.click(".qchip >> text=On hold"); await pg.waitForTimeout(100);
console.log("hold:", await pg.$$eval(".qrow b", rs=>rs.map(r=>r.innerText)));
await pg.click(".qchip >> text=All"); await pg.waitForTimeout(100);
await pg.click(".qrow:has(b:text-is('#4204'))"); await pg.waitForTimeout(600); console.log("b4204:", await pg.$$eval("#orderView .stk", cs=>cs.map(c=>c.innerText))); await pg.click(".qrow:has(b:text-is('#4207'))"); await pg.waitForTimeout(600);
console.log("ov:", (await pg.textContent("#orderView")).slice(0,200)); console.log("badges 4204:", await pg.$$eval("#orderView .stk", cs=>cs.map(c=>c.innerText)));
await pg.evaluate(()=>{ window.open=(u)=>{ window.__opened=u; }; });
await pg.click("text=Email backorder notice"); await pg.waitForTimeout(200);
await pg.fill('input[type=date]', "2027-01-08"); await pg.waitForTimeout(100);
console.log("to:", await pg.inputValue(".mc-modal-open input.txt >> nth=0"));
console.log("checked:", await pg.$$eval(".bo-items label", ls=>ls.map(l=>l.innerText+":"+l.querySelector("input").checked)));
console.log("PREVIEW:\n"+await pg.textContent(".bo-prev"));
await pg.screenshot({path:"/tmp/recv/e1.png"});
await pg.click("text=Open in Gmail"); await pg.waitForTimeout(500);
console.log("opened:", (await pg.evaluate(()=>window.__opened)).slice(0,160));
console.log("kv notices:", kv.get("notices"));
console.log("q tags:", await pg.$$eval(".qrow", rs=>rs.map(r=>r.innerText.replace(/\s+/g," "))).then(a=>a.filter(x=>x.includes("4207"))));
console.log("order line:", await pg.textContent(".bo-btn"));
await pg.screenshot({path:"/tmp/recv/s1.png"});
await b.close();
