import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const PL=require("/tmp/recvbuild/pl/package/dist/pdf-lib.js");
const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV}; const calls=[];
const ship=(id,num,items,extra={})=>Object.assign({shipment_id:id,shipment_number:num,shipment_status:"pending",created_at:"2026-12-12T10:00:00Z",order_date:"2026-12-12T10:00:00Z",carrier_id:"se-5298013",service_code:"ups_ground_saver",requested_shipment_service:"Standard Shipping",shipping_paid:{amount:12,currency:"usd"},
  warehouse_id:"se-2637213",ship_to:{name:"Jane Doe "+num,address_line1:num+" Main St",city_locality:"Boise",state_province:"ID",postal_code:"83702",country_code:"US"},
  items:items.map(([sku,q,n])=>({sku,quantity:q,name:n,unit_price:10})), packages:[{package_code:"package",weight:{value:32,unit:"ounce"}}]},extra);
const S=[ship("se-101","4203",[["MS-PLATEN-CLR",1,"Platen"],["A3X-BEEP-CABLE",2,"Cable"]]),
 ship("se-102","4204",[["MS-TRK",1,"Trickler"]]),
 ship("se-108","4210",[["MS-TRK-STD",1,"Trickler Standard Kit"]],{order_date:"2026-12-16T10:00:00Z"}),
 ship("se-109","4211",[["AND-FX123",1,"FX-123 scale"]]),
 ship("se-110","4212",[["MS-TRK",2,"Trickler"]],{notes_from_buyer:"Please ship before Friday",is_gift:true,notes_for_gift:"Merry Christmas Dad!"}),
 ship("se-111","4213",[["MS-TRK",1,"Trickler"]],{ship_to:{name:"Jane Doe 4211",address_line1:"4211 Main St",city_locality:"Boise",state_province:"ID",postal_code:"83702",country_code:"US"}}),
 ship("se-112","4214",[["MS-TRK",1,"Trickler"]],{ship_to:{name:"Bob PO",address_line1:"PO Box 55",city_locality:"Nampa",state_province:"ID",postal_code:"83651",country_code:"US"}}),
 ship("se-113","4215",[["MS-PLATEN-CLR",1,"Platen"]],{ship_to:{name:"Hans",address_line1:"Hauptstr 5",city_locality:"Berlin",postal_code:"10115",country_code:"DE"}}),
 ship("se-105","4207",[["BOT-BRK-MIDI-34-223-SS",1,"Botnia"]]),
 ship("se-104","4206",[["AND-FX123",1,"FX-123"]],{hold_until_date:"2026-12-30",ship_to:{name:"Pieter",city_locality:"Pretoria",country_code:"ZA"}})];
const PK=[]; const st=new Map(S.map(s=>[s.shipment_id,s])); const rateOf=new Map(); let rn=9000;
const mk=async(t)=>{ const d=await PL.PDFDocument.create(); const f=await d.embedFont(PL.StandardFonts.HelveticaBold); const p=d.addPage([288,432]); p.drawText(t,{x:20,y:380,size:30,font:f}); return Buffer.from(await d.save()); };
globalThis.fetch=async(u,init={})=>{ u=String(u); const m=init.method||"GET"; calls.push([m,u,init.body||""]);
  const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s});
  { const q=u.match(/shipment_number=(\w+)/); if(q) return J({shipments:[...st.values()].filter(x=>x.shipment_number===q[1])}); }
  if(u.includes("/shipments?shipment_status=pending")) return J({shipments:[...st.values()].filter(s=>s.shipment_status==="pending"),pages:1});
  let mm=u.match(/\/shipments\/(se-\d+)$/);
  if(mm&&m==="GET") return J(st.get(mm[1])); if(mm&&m==="PUT"){ st.set(mm[1],JSON.parse(init.body)); return J(JSON.parse(init.body)); }
  if(u.endsWith("/rates")&&m==="POST"&&JSON.parse(init.body).shipment){ const sh=JSON.parse(init.body).shipment; const id="se-"+(++rn); st.set(id,{...sh,shipment_id:id,shipment_number:"R",shipment_status:"pending",items:[]}); const a=++rn; rateOf.set("se-"+a,{sid:id,amt:11.5}); return J({shipment_id:id,rate_response:{rates:[{rate_id:"se-"+a,carrier_id:"se-5298012",carrier_friendly_name:"USPS",service_type:"USPS Ground Advantage",service_code:"usps_ground_advantage",delivery_days:3,shipping_amount:{amount:11.5}}],errors:[]}}); }
  if(u.endsWith("/rates")&&m==="POST"){ const sid=JSON.parse(init.body).shipment_id; const s=st.get(sid); const n=s.packages.length; const w=s.packages.reduce((a,p)=>a+p.weight.value,0);
    const a=++rn, b=++rn; rateOf.set("se-"+a,{sid,amt:Math.round(w*0.15*100)/100}); rateOf.set("se-"+b,{sid,amt:Math.round((w*0.15+4)*100)/100});
    return J({rate_response:{rates:[{rate_id:"se-"+b,carrier_id:"se-5298014",carrier_friendly_name:"FedEx",service_type:"FedEx Ground",service_code:"fedex_ground",delivery_days:3,shipping_amount:{amount:rateOf.get("se-"+b).amt}},
      {rate_id:"se-"+a,carrier_id:"se-5298013",carrier_friendly_name:"UPS",service_type:"UPS Ground",service_code:"ups_ground",delivery_days:4,shipping_amount:{amount:rateOf.get("se-"+a).amt}},
      (()=>{ const c=++rn; rateOf.set("se-"+c,{sid,amt:Math.round((w*0.15+9)*100)/100}); return {rate_id:"se-"+c,carrier_id:"se-5298012",carrier_friendly_name:"USPS",service_type:"USPS Priority Mail",service_code:"usps_priority_mail",delivery_days:2,shipping_amount:{amount:rateOf.get("se-"+c).amt}}; })()],errors:[]}}); }
  mm=u.match(/\/v2\/rates\/(se-\d+)$/); if(mm){ const r=rateOf.get(mm[1]); return J({rate_id:mm[1],shipment_id:r.sid,shipping_amount:{amount:r.amt}}); }
  mm=u.match(/\/labels\/rates\/(se-\d+)$/); if(mm){ const r=rateOf.get(mm[1]); const s=st.get(r.sid); s.shipment_status="label_purchased"; return J({label_id:"lab-"+s.shipment_number,tracking_number:"1Z"+s.shipment_number,shipment_cost:{amount:r.amt},service_code:"ups_ground",carrier_code:"ups",carrier_id:"se-5298013",ship_date:s.ship_date}); }
  mm=u.match(/\/labels\/(lab-\d+)$/); if(mm) return J({label_id:mm[1],label_download:{pdf:"https://api.shipengine.com/v1/downloads/"+mm[1]+".pdf"}});
  mm=u.match(/downloads\/(lab-\d+)\.pdf/); if(mm) return new Response(await mk("LABEL "+mm[1]),{headers:{"content-type":"application/pdf"}});
  if(u.endsWith("/fulfillments")){ const b=JSON.parse(init.body); b.fulfillments.forEach(f=>{ st.get(f.shipment_id).shipment_status="label_purchased"; }); return J({fulfillments:[]}); }
  if(u.endsWith("/manifests")&&m==="POST") return J({manifest_id:"se-555",form_id:"f1",carrier_id:JSON.parse(init.body).carrier_id,shipments:2});
  if(u.endsWith("/manifests/se-555")) return J({manifest_id:"se-555",manifest_download:{href:"https://api.shipengine.com/v1/downloads/lab-0001.pdf"}});
  if(u.endsWith("/warehouses/se-2637213")) return J({warehouse_id:"se-2637213",origin_address:{name:"Patrick Meehl",company_name:"Meehl Solutions",phone:"5035550100",address_line1:"2038 NE Aloclek Dr",city_locality:"Hillsboro",state_province:"OR",postal_code:"97124",country_code:"US"}});
  if(u.includes("/labels?label_status=completed")){ const d=n=>new Date(Date.now()-n*864e5).toISOString(); return J({pages:1,labels:[
     {label_id:"se-7001",shipment_id:"se-101",tracking_number:"1Z7001",carrier_code:"ups",service_code:"ups_ground",tracking_status:"error",ship_date:d(5)},
     {label_id:"se-7002",shipment_id:"se-104",tracking_number:"9400111",carrier_code:"stamps_com",service_code:"usps_ground_advantage",tracking_status:"unknown",ship_date:d(4)},
     {label_id:"se-7003",shipment_id:"se-105",tracking_number:"1Z7003",carrier_code:"ups",service_code:"ups_ground",tracking_status:"delivered",ship_date:d(6)},
     {label_id:"se-7004",shipment_id:"se-108",tracking_number:"7777",carrier_code:"fedex",service_code:"fedex_ground",tracking_status:"in_transit",ship_date:d(9)},
     {label_id:"se-7005",shipment_id:"se-109",tracking_number:"1Z7005",carrier_code:"ups",service_code:"ups_ground",tracking_status:"in_transit",ship_date:d(2)}]}); }
  if(/\/labels\/se-\d+\/track$/.test(u)) return J({status_description:"Exception",carrier_status_description:"Address unknown",events:[{occurred_at:new Date().toISOString(),description:"Delivery exception",city_locality:"Boise",state_province:"ID"}]});
  if(u.includes("api.squarespace.com/1.0/commerce/orders")){ return J({result:[{id:"o1",orderNumber:"3001",createdOn:"2025-03-02T10:00:00Z",customerEmail:"old@example.com",shippingAddress:{firstName:"Olga",lastName:"Oldtimer",city:"Bend",state:"OR",countryCode:"US",phone:"5415550000"},lineItems:[{sku:"MS-TRK-PRE",productName:"Trickler pre-order",quantity:1}],fulfillmentStatus:"PENDING",grandTotal:{value:"0.00"}},{id:"o2",orderNumber:"4212",createdOn:"2026-12-12T10:00:00Z",customerEmail:"buyer4212@example.com",shippingAddress:{firstName:"Jane",lastName:"Doe 4212"},lineItems:[],fulfillmentStatus:"PENDING",grandTotal:{value:"799.00"}}],pagination:{hasNextPage:false}}); }
  if(u.includes("/shipments?page_size=100")) return J({pages:1,shipments:[...st.values()].map(x=>Object.assign({},x,{ship_to:Object.assign({phone:"503-555-0"+x.shipment_number.slice(-3),email:"buyer"+x.shipment_number+"@example.com"},x.ship_to)}))});
  if(u.endsWith("/pickups")&&m==="POST"){ const b=JSON.parse(init.body); const p={pickup_id:"pik_"+(++rn),confirmation_number:"CONF"+rn,carrier_id:"se-5298013",label_ids:b.label_ids,pickup_windows:[b.pickup_window],created_at:new Date().toISOString()}; PK.push(p); return J(p); }
  if(u.includes("/pickups?")) return J({pickups:PK});
  mm=u.match(/\/pickups\/(pik_\d+)$/); if(mm&&m==="DELETE"){ const p=PK.find(x=>x.pickup_id===mm[1]); p.cancelled_at=new Date().toISOString(); return J({pickup_id:mm[1]}); }
  if(u.includes("/void")) return J({approved:true,message:"ok"});
  if(u.includes("squarespace.com")) return J({inventory:[
   {variantId:"fcf42a62-c896-4e03-a0d3-6cccc95c9756",sku:"MS-TRK",isUnlimited:false,quantity:4},
   {variantId:"7766ea60-ae9f-43b1-a9fb-398350996190",sku:"SQ5463166",isUnlimited:false,quantity:3}],pagination:{hasNextPage:false}});
  return J({},404); };
// label ids must match /^se-\d+$/ in the worker: map lab-NNNN -> se-NNNN
const ofetch=globalThis.fetch; globalThis.fetch=async(u,init)=>{ let r=await ofetch(String(u).replace(/\/labels\/se-(\d{4})$/,"/labels/lab-$1"),init); if(String(u).includes("/labels/rates/")){ const b=await r.json(); b.label_id=b.label_id.replace("lab-","se-"); return new Response(JSON.stringify(b)); } return r; };
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}, timezoneId:"America/Los_Angeles"});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m=>{ if(m.type()==="error"&&!/Failed to load resource/.test(m.text())) console.log("CONSOLE",m.text()); });
await pg.route("**/*", async r=>{ const q=r.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":u.includes("pdf-lib")?"/tmp/recvbuild/pl/package/dist/pdf-lib.min.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return r.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("gridOld","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1200);
await pg.evaluate(()=>{ window.__pdfs=[]; MC.printShipPdf=async buf=>{ window.__pdfs.push(Array.from(new Uint8Array(buf))); }; });
const T=s=>s.replace(/\s+/g," ");
st.get("se-102").items[0].unit_price=1200;
await pg.evaluate(async()=>{ await apiJ("/api/supplies",{action:"save", items:[{name:"Trickler box",box:"Trickler box",count:12,low:10,lead:14},{name:"Kit box",box:"Kit / small box",count:30,low:5},{name:"Packing tape",perLabel:0.05,count:4,low:2,unit:"rolls"}]}); await apiJ("/api/setting?k=protect",{value:{insOver:300,sigOver:1000,adultOver:0,provider:"carrier"}}); });
// single ship with protection
await pg.click(".qrow >> text=#4204"); await pg.waitForTimeout(900);
await pg.evaluate(()=>{ SH.oz=80; SH.box=BOXES.find(b=>b.name==="Trickler box")||BOXES[0]; renderShip(); });
await pg.click("text=Get rates"); await pg.waitForTimeout(800);
const put=calls.filter(c=>c[0]==="PUT").map(c=>JSON.parse(c[2])).pop(); console.log("protect PUT:", put.insurance_provider, put.confirmation, JSON.stringify(put.packages[0].insured_value));
console.log("ship note:", await pg.$$eval("#shipView .note-box", es=>es.map(e=>e.innerText)));
await pg.click("#shipView .btn.buy"); await pg.waitForTimeout(1500);
console.log("supplies after 1:", JSON.parse(kv.get("supplies")).items.map(i=>i.name+"="+i.count).join(", "));
console.log("toasts:", await pg.$$eval("[class*=toast]", es=>es.map(e=>e.innerText)));
// batch
await pg.click("#tabBatch"); await pg.waitForTimeout(600);
await pg.click("text=Tick all batch-ready shown"); await pg.waitForTimeout(200);
await pg.click(".bt-bar >> text=Ship batch"); await pg.waitForTimeout(2500);
await pg.click(".bt-bar .btn.buy"); await pg.waitForTimeout(4500);
console.log("buy boxes:", calls.filter(c=>c[1].includes("t.local")).length, "| supplies after batch:", JSON.parse(kv.get("supplies")).items.map(i=>i.name+"="+i.count).join(", "));
const pdfs=await pg.evaluate(()=>window.__pdfs); fs.writeFileSync("/tmp/recv/p4-batch.pdf",Buffer.from(pdfs[pdfs.length-1]));
// stock tab
await pg.click("#tabStock"); await pg.waitForTimeout(2500);
console.log("stock cards:", await pg.$$eval("#stockView .order-no", es=>es.map(e=>e.innerText)));
console.log("reorder:", T((await pg.$$eval("#stockView .card", cs=>cs.map(c=>c.innerText))).find(t=>/Reorder tracker/.test(t))||"").slice(0,500));
console.log("kits:", T((await pg.$$eval("#stockView .card", cs=>cs.map(c=>c.innerText))).find(t=>/Pre-packed kits/.test(t))||"").slice(0,400));
await pg.screenshot({path:"/tmp/recv/p4-stock.png", fullPage:true});
// tracking
await pg.click("#tabBatch"); await pg.waitForTimeout(400); await pg.evaluate(()=>{ BT.view="list"; renderBoard(); }); await pg.click("text=Tracking watch"); await pg.waitForTimeout(1200);
console.log("track:", T(await pg.textContent("#batchView")).slice(0,600));
await pg.click("#batchView >> text=Details >> nth=0"); await pg.waitForTimeout(600);
await pg.screenshot({path:"/tmp/recv/p4-track.png", fullPage:true});
// customer
await pg.keyboard.press("F10"); await pg.waitForTimeout(300);
await pg.waitForTimeout(1500); console.log("idx:", T(await pg.textContent("#batchView")).slice(0,400));
await pg.fill("#clQ","oldtimer"); await pg.press("#clQ","Enter"); await pg.waitForTimeout(800); console.log("old:", T(await pg.textContent("#batchView")).slice(150,600));
await pg.fill("#clQ","jane doe 4211"); await pg.click("#batchView button:text-is('Search')"); await pg.waitForTimeout(1200);
console.log("cust:", T(await pg.textContent("#batchView")).slice(0,500));
await pg.fill("#clQ","555-0212"); await pg.press("#clQ","Enter"); await pg.waitForTimeout(1200);
console.log("cust phone:", T(await pg.textContent("#batchView")).slice(150,450));
await pg.screenshot({path:"/tmp/recv/p4-customer.png", fullPage:true});
await b.close();
