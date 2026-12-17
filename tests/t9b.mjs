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
const S4=ship("se-104","4206",[["AND-FX123",1,"FX-123"]],{hold_until_date:"2026-12-30",ship_to:{name:"Pieter",city_locality:"Pretoria",country_code:"ZA"}});
let bought=false;
globalThis.fetch=async(u,init={})=>{ u=String(u); const m=init.method||"GET"; calls.push([m,u,init.body||""]);
  const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("/shipments?shipment_status=pending")) return J({shipments:bought?[S2,S3,S4]:[S1,S2,S3,S4],pages:1});
  if(u.includes("/shipments?shipment_number=4203")) return J({shipments:[bought?{...S1,shipment_status:"label_purchased"}:S1]});
  if(u.endsWith("/shipments/se-101")&&m==="GET") return J(bought?{...S1,shipment_status:"label_purchased"}:S1);
  if(u.endsWith("/shipments/se-101")&&m==="PUT") return J(JSON.parse(init.body));
  if(u.endsWith("/rates")&&m==="POST") return J({rate_response:{rates:[
     {rate_id:"se-9001",carrier_id:"se-5298013",carrier_friendly_name:"UPS",service_type:"UPS Ground Saver",service_code:"ups_ground_saver",delivery_days:4,shipping_amount:{amount:9.12},other_amount:{amount:0.5}},
     {rate_id:"se-9002",carrier_id:"se-5298012",carrier_friendly_name:"USPS",service_type:"USPS Ground Advantage",service_code:"usps_ground_advantage",delivery_days:3,shipping_amount:{amount:7.85}},
     {rate_id:"se-9003",carrier_id:"se-5298014",carrier_friendly_name:"FedEx",service_type:"FedEx 2Day",service_code:"fedex_2day",delivery_days:2,shipping_amount:{amount:31.4},validation_status:"invalid"}],errors:[]}});
  if(u.endsWith("/v2/rates/se-9002")) return J({rate_id:"se-9002",shipment_id:"se-101",shipping_amount:{amount:7.85}});
  if(u.includes("/labels/rates/se-9002")){ bought=true; return J({label_id:"se-777",tracking_number:"1Z999",shipment_cost:{amount:7.85},service_code:"usps_ground_advantage",carrier_code:"stamps_com"}); }
  if(u.endsWith("/v2/rates/se-9001")) return J({rate_id:"se-9001",shipment_id:"se-101",shipping_amount:{amount:9.12},other_amount:{amount:0.5}});
  if(u.includes("/labels/rates/se-9001")){ bought=true; return J({label_id:"se-777",tracking_number:"1Z999",shipment_cost:{amount:9.62},service_code:"ups_ground_saver",carrier_code:"ups"}); }
  if(u.endsWith("/labels/se-777")) return J({label_id:"se-777",label_download:{pdf:"https://api.shipengine.com/v1/downloads/x.pdf"}});
  if(u.includes("downloads/x.pdf")) return new Response("%PDF-1.4 fake",{headers:{"content-type":"application/pdf"}});
  if(u.includes("/labels/se-777/void")) return J({approved:true,message:"ok"});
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
console.log("ship:", (await pg.textContent("#shipView")).slice(0,300));
// scanner bursts on body
const scan=async code=>{ for(const ch of code) await pg.keyboard.press(ch); await pg.keyboard.press("Enter"); await pg.waitForTimeout(80); };
await pg.click("header .brand"); await scan("MS-PLATEN-CLR"); await scan("A3X-BEEP-CABLE"); await scan("A3X-BEEP-CABLE");
console.log("fb:", await pg.textContent("#fb"));
// simulate scale reading
await pg.evaluate(()=>{ MC.scale.dev={productName:"Fake"}; MC.scale.oz=35.4; MC.scale.stable=true; MC.scale.emit(); });
await pg.waitForTimeout(100);
console.log("weight inputs:", await pg.$$eval("#shipView .row.dims input", is=>is.map(i=>i.value)), "scaleInd:", await pg.textContent("#scaleInd"));
await pg.keyboard.press("F6"); await pg.waitForTimeout(800);
console.log("rates:", await pg.$$eval(".rate", rs=>rs.map(r=>r.innerText.replace(/\s+/g," ")+(r.classList.contains("on")?" [SEL]":""))));
const put=calls.find(c=>c[0]==="PUT"); console.log("PUT pkg:", put && JSON.stringify(JSON.parse(put[2]).packages));
await pg.screenshot({path:"/tmp/recv/p1.png"});
console.log("buy btn:", await pg.textContent(".btn.buy"));
await pg.click(".btn.buy"); await pg.waitForTimeout(1200);
console.log("after buy:", (await pg.textContent("#shipView")).replace(/\s+/g," ").slice(0,200), "shipPrinted:", await pg.evaluate(()=>[window.__ship,window.__shipBytes]));
console.log("buy body:", calls.filter(c=>c[1].includes("/labels/rates/")).map(c=>c[2]));
console.log("stats:", await pg.textContent("#stats"), "kv:", kv.get("stats:"+new Intl.DateTimeFormat("en-CA",{timeZone:"America/Los_Angeles"}).format(new Date())));
await pg.screenshot({path:"/tmp/recv/p2.png"});
// void (two clicks)
await pg.click("text=Void label"); await pg.click("text=Tap again to void"); await pg.waitForTimeout(500);
console.log("after void:", (await pg.textContent("#fb")).slice(0,80));
// identify + print
await pg.keyboard.press("F3"); await pg.click("header .brand"); await scan("MS-PLATEN-CLR"); await pg.waitForTimeout(200);
await pg.click("text=Print item label"); await pg.waitForTimeout(300);
console.log("item printed:", await pg.evaluate(()=>window.__printed));
await pg.screenshot({path:"/tmp/recv/p3.png"});
await pg.setViewportSize({width:420,height:860}); await pg.keyboard.press("F3"); await pg.waitForTimeout(200);
await pg.screenshot({path:"/tmp/recv/p4.png", fullPage:true});
await b.close();
