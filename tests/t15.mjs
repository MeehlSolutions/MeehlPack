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
 ship("se-120","4300",[["MS-TRK",1,"Trickler"]],{internal_notes:"INTL INVOICE PAID 12/16",ship_to:{name:"Ann CA",address_line1:"1 Rue",city_locality:"Montreal",postal_code:"H2X",country_code:"CA"}}),
 ship("se-121","4301",[["MS-TRK",1,"Trickler"]],{internal_notes:"INTL INVOICE SENT 12/16 $88.10",hold_until_date:"2027-12-31",ship_to:{name:"Bo AU",address_line1:"2 St",city_locality:"Sydney",postal_code:"2000",country_code:"AU"}}),
 ship("se-122","4302",[["MS-TRK",1,"Trickler"]],{internal_notes:"Invoice Sent",ship_to:{name:"Cy UK",address_line1:"3 Rd",city_locality:"Leeds",postal_code:"LS1",country_code:"GB"}}),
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
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1200);
await pg.evaluate(()=>{ window.__pdfs=[]; MC.printShipPdf=async buf=>{ window.__pdfs.push(Array.from(new Uint8Array(buf))); }; });
const T=s=>s.replace(/\s+/g," ");
console.log("q:", await pg.$$eval(".qrow", rs=>rs.filter(r=>/Intl/.test(r.innerText)).map(r=>r.innerText.replace(/\s+/g," ").slice(0,120))));
console.log("chips:", T(await pg.textContent("#qChips")));
await pg.click("#qChips >> text=Intl unpaid"); await pg.waitForTimeout(200);
console.log("filtered:", await pg.$$eval(".qrow b", bs=>bs.map(b=>b.innerText)));
await pg.click(".qrow >> text=#4302"); await pg.waitForTimeout(900); console.log("ship4302:", (await pg.textContent("#shipView")).replace(/\s+/g," ").slice(0,250), await pg.$$eval("#shipView button[disabled]", bs=>bs.map(b=>b.textContent)));
await pg.click(".qrow >> text=#4301"); await pg.waitForTimeout(900);
console.log("card:", await pg.$$eval("#orderView .note-box", es=>es.map(e=>e.innerText)));
await pg.screenshot({path:"/tmp/recv/p3-intl.png"});
await b.close();
