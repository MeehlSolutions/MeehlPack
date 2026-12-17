import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async list({prefix}){ return {keys:[...kv.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name}))}; } };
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
  if(u.includes("/labels?page_size=100&sort_by=created_at&sort_dir=asc")){ const mk=(id,day,car,svc,c,sid,extra={})=>Object.assign({label_id:id,status:"completed",created_at:day+"T18:00:00Z",ship_date:day+"T00:00:00Z",carrier_code:car,carrier_id:"se-1",service_code:svc,shipment_cost:{amount:c},insurance_cost:{amount:0},shipment_id:sid,tracking_number:"T"+id,tracking_status:"in_transit"},extra);
    const d=new Date(); const D=n=>{ const x=new Date(d); x.setDate(x.getDate()-n); return x.toISOString().slice(0,10); };
    return J({labels:[mk("se-l1",D(6),"ups","ups_ground",9.5,"se-s1"), mk("se-l2",D(5),"stamps_com","usps_ground_advantage",7.2,"se-s2"), mk("se-l3",D(4),"ups","ups_ground_saver",14.1,"se-s3"), mk("se-l4",D(3),"fedex","fedex_international_connect_plus",80,"se-s4"), mk("se-l5",D(2),"ups","ups_ground",8,"se-s5",{voided:true,status:"voided"})]}); }
  if(u.includes("/shipments?page_size=100&sort_dir=asc")){ const sh=(id,n,paid,sub,cc)=>({shipment_id:id,shipment_number:n,shipping_paid:{amount:paid},items:[{sku:"X",quantity:1,unit_price:sub}],ship_to:{name:"Cust "+n,country_code:cc},created_at:"2026-12-01T00:00:00Z",modified_at:"2026-12-01T00:00:00Z"});
    return J({shipments:[sh("se-s1","5001",12,100,"US"),sh("se-s2","5002",5,40,"US"),sh("se-s3","5003",9,60,"US"),sh("se-s4","5004",0,300,"CA"),sh("se-s5","5005",10,50,"US")]}); }
  if(/\/labels\/se-l\d\/track/.test(u)){ const id=u.match(/se-l\d/)[0]; const late=id==="se-l3"; const sd=new Date(); return J({status_code:"DE",actual_delivery_date:new Date(Date.now()-86400000*(late?0:1)).toISOString(),estimated_delivery_date:new Date(Date.now()-86400000).toISOString(),events:[]}); }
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
  if(s.includes("/v2/labels?page_size=100") && !s.includes("sort_dir=asc")){ calls.push([m,s,""]); const now=new Date().toISOString();
    return J({labels:[{label_id:"se-777",status:voided?"voided":"completed",voided,created_at:now,ship_date:now,tracking_number:"1Z999",shipment_cost:{amount:9.62},insurance_cost:{amount:0},service_code:"ups_ground_saver",carrier_id:"se-5298013",carrier_code:"ups",shipment_id:"se-101",is_return_label:false},
      {label_id:"se-778",status:"voided",voided:true,created_at:now,tracking_number:"9400",shipment_cost:{amount:5.1},service_code:"usps_ground_advantage",carrier_id:"se-5298012",shipment_id:"se-102"}],pages:1}); }
  if(s.endsWith("/v2/shipments/se-102")&&m==="GET") return J(S2);
  if(s.includes("/labels/se-777/void")){ voided=true; calls.push([m,s,""]); return J({approved:true,message:"ok"}); }
  if(s.includes("/labels/se-777/track")) return J({status_description:"In Transit",estimated_delivery_date:"2026-12-20T00:00:00Z",events:[{occurred_at:new Date().toISOString(),description:"Departed facility",city_locality:"Portland",state_province:"OR"}]});
  if(s.endsWith("/v2/shipments")&&m==="POST"){ reshipBody=JSON.parse(init.body); calls.push([m,s,init.body]); return J({shipments:[{shipment_id:"se-900",shipment_number:reshipBody.shipments[0].shipment_number,shipment_status:"pending",errors:[]}]}); }
  return _f(u,init); };
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}, timezoneId:"America/Los_Angeles"});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m=>{ if(m.type()==="error"&&!/Failed to load resource/.test(m.text())) console.log("CONSOLE",m.text()); });
await pg.route("**/*", async r=>{ const q=r.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":u.includes("pdf-lib")?"/tmp/recvbuild/pl/package/dist/pdf-lib.min.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return r.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); window.print=()=>{ window.__printed=(window.__printed||0)+document.querySelectorAll("#mcPrint img").length; }; });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1500);
await pg.waitForTimeout(1500);
await pg.click("#tabStock"); await pg.waitForTimeout(1500);
console.log("card:", (await pg.textContent("#stockView")).includes("Packaging"), "| old supplies card gone:", !(await pg.textContent("#stockView")).includes("Shipping supplies"));
// boxes
await pg.click("button:text-is('Add or edit boxes')"); await pg.waitForTimeout(300);
await pg.click("button:text-is('+ Add a box')"); await pg.waitForTimeout(200);
const last=await pg.$$(".pkg-e:not(.bt-h)"); const ins=await last[last.length-1].$$("input");
const vals=["Bubble mailer","10","13","1","2","50","10","0.35","7"]; for(let i=0;i<vals.length;i++) await ins[i].fill(vals[i]);
await pg.click("button:text-is('Save boxes')"); await pg.waitForTimeout(800);
console.log("presets:", JSON.parse(kv.get("presets")).map(b=>b.name).join("|"));
// supplies
await pg.click("button:text-is('Supplies')"); await pg.waitForTimeout(300);
await pg.click("button:text-is('Add or edit supplies')"); await pg.waitForTimeout(300);
const srows=await pg.$$(".pkg-s:not(.bt-h)"); for(const r of srows){ const i=await r.$$("input"); await i[2].fill("500"); await i[5].fill("0.02"); }
await pg.click("button:text-is('Save supplies')"); await pg.waitForTimeout(800);
console.log("supplies:", JSON.parse(kv.get("supplies")).items.map(x=>x.id+":"+x.count+(x.box?"[box]":"")+"$"+x.cost).join(" "));
// recipes
await pg.click("button:text-is('Packing recipes')"); await pg.waitForTimeout(300);
console.log("recipes list:", (await pg.$$eval(".pkg-t .pkg-r:not(.bt-h)", r=>r.length)));
await pg.click("button:text-is('Edit packing recipes')"); await pg.waitForTimeout(400);
const first=(await pg.$$(".pkg-re:not(.bt-h)"))[0]; await (await first.$("button:text-is('+ Supply')")).click(); await pg.waitForTimeout(200);
const f2=(await pg.$$(".pkg-re:not(.bt-h)"))[0]; const q=await f2.$(".pkg-use input"); await q.fill("3");
const bu=await pg.$$(".pkg-bu"); const mail=bu[bu.length-1]; await (await mail.$("button:text-is('+ Supply')")).click(); await pg.waitForTimeout(200);
const bu2=await pg.$$(".pkg-bu"); const sel=await bu2[bu2.length-1].$("select"); await sel.selectOption("bubble-wrap"); const q2=await bu2[bu2.length-1].$("input"); await q2.fill("2");
await pg.click("button:text-is('Save recipes')"); await pg.waitForTimeout(800);
console.log("recipes kv:", String(kv.get("set:recipes")).slice(0,300));
console.log("profiles kv:", String(kv.get("profiles")).split("\\n").slice(0,3).join(" / "));
console.log("packUse trk:", JSON.stringify(await pg.evaluate(()=>packUse(["se-102"],["Trickler box"]))), "| mailer:", JSON.stringify(await pg.evaluate(()=>packUse(["se-101"],["Bubble mailer"]))));
// buy through wrapper -> server deducts
await pg.evaluate(()=>apiJ("/api/ship/buy",{shipment_id:"se-101", rate_id:"se-9001", expected_amount:9.62, boxes:["Bubble mailer"], who:"t"}).catch(e=>console.log("buyerr "+e.message)));
await pg.waitForTimeout(600);
console.log("after buy:", JSON.parse(kv.get("supplies")).items.map(x=>x.id+":"+x.count).join(" "), "| pkg:", kv.get("ana:pkg"));
await pg.click("#tabBatch"); await pg.waitForTimeout(800); await pg.click(".ord-set"); await pg.click(".mc-modal-open button:has(b:text-is('Pre-boxed products'))"); await pg.waitForTimeout(500);
console.log("pre-boxed opens:", await pg.textContent(".mc-modal-open .order-no, .mc-modal-open h2, .mc-modal-open b >> nth=0").catch(()=>"?"));
await pg.keyboard.press("Escape"); await pg.click(".mc-modal-open button:text-is(\"Close\")").catch(()=>{}); await pg.click("#tabStock"); await pg.waitForTimeout(800); await pg.click("button:text-is(\"Boxes\")"); await pg.waitForTimeout(300); const cardEl=await pg.$("#stockView .card:has(.seg)"); await cardEl.screenshot({path:"/tmp/recv/t27.png"});
await b.close();
