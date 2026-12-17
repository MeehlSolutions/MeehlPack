import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const PL=require("/tmp/recvbuild/pl/package/dist/pdf-lib.js");
const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV}; const calls=[];
const ship=(id,num,items,extra={})=>Object.assign({shipment_id:id,shipment_number:num,shipment_status:"pending",created_at:"2026-12-12T10:00:00Z",order_date:"2026-12-12T10:00:00Z",carrier_id:"se-5298013",service_code:"ups_ground_saver",requested_shipment_service:"Standard Shipping",shipping_paid:{amount:12,currency:"usd"},
  ship_to:{name:"Jane Doe "+num,address_line1:"1 Main St",city_locality:"Boise",state_province:"ID",postal_code:"83702",country_code:"US"},
  items:items.map(([sku,q,n])=>({sku,quantity:q,name:n,unit_price:10})), packages:[{package_code:"package",weight:{value:32,unit:"ounce"}}]},extra);
const S=[ship("se-101","4203",[["MS-PLATEN-CLR",1,"Platen"],["A3X-BEEP-CABLE",2,"Cable"]]),
 ship("se-102","4204",[["MS-TRK",1,"Trickler"]]),
 ship("se-108","4210",[["MS-TRK-STD",1,"Trickler Standard Kit"]],{order_date:"2026-12-16T10:00:00Z"}),
 ship("se-109","4211",[["AND-FX123",1,"FX-123 scale"]]),
 ship("se-110","4212",[["MS-TRK",2,"Trickler"]]),
 ship("se-105","4207",[["BOT-BRK-MIDI-34-223-SS",1,"Botnia"]]),
 ship("se-104","4206",[["AND-FX123",1,"FX-123"]],{hold_until_date:"2026-12-30",ship_to:{name:"Pieter",city_locality:"Pretoria",country_code:"ZA"}})];
const st=new Map(S.map(s=>[s.shipment_id,s])); const rateOf=new Map(); let rn=9000;
const mk=async(t)=>{ const d=await PL.PDFDocument.create(); const f=await d.embedFont(PL.StandardFonts.HelveticaBold); const p=d.addPage([288,432]); p.drawText(t,{x:20,y:380,size:30,font:f}); return Buffer.from(await d.save()); };
globalThis.fetch=async(u,init={})=>{ u=String(u); const m=init.method||"GET"; calls.push([m,u,init.body||""]);
  const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s});
  if(u.includes("/shipments?shipment_status=pending")) return J({shipments:[...st.values()].filter(s=>s.shipment_status==="pending"),pages:1});
  let mm=u.match(/\/shipments\/(se-\d+)$/);
  if(mm&&m==="GET") return J(st.get(mm[1])); if(mm&&m==="PUT"){ st.set(mm[1],JSON.parse(init.body)); return J(JSON.parse(init.body)); }
  if(u.endsWith("/rates")&&m==="POST"){ const sid=JSON.parse(init.body).shipment_id; const s=st.get(sid); const n=s.packages.length; const w=s.packages.reduce((a,p)=>a+p.weight.value,0);
    const a=++rn, b=++rn; rateOf.set("se-"+a,{sid,amt:Math.round(w*0.15*100)/100}); rateOf.set("se-"+b,{sid,amt:Math.round((w*0.15+4)*100)/100});
    return J({rate_response:{rates:[{rate_id:"se-"+b,carrier_id:"se-5298014",carrier_friendly_name:"FedEx",service_type:"FedEx Ground",service_code:"fedex_ground",delivery_days:3,shipping_amount:{amount:rateOf.get("se-"+b).amt}},
      {rate_id:"se-"+a,carrier_id:"se-5298013",carrier_friendly_name:"UPS",service_type:"UPS Ground",service_code:"ups_ground",delivery_days:4,shipping_amount:{amount:rateOf.get("se-"+a).amt}}],errors:[]}}); }
  mm=u.match(/\/v2\/rates\/(se-\d+)$/); if(mm){ const r=rateOf.get(mm[1]); return J({rate_id:mm[1],shipment_id:r.sid,shipping_amount:{amount:r.amt}}); }
  mm=u.match(/\/labels\/rates\/(se-\d+)$/); if(mm){ const r=rateOf.get(mm[1]); const s=st.get(r.sid); s.shipment_status="label_purchased"; return J({label_id:"lab-"+s.shipment_number,tracking_number:"1Z"+s.shipment_number,shipment_cost:{amount:r.amt},service_code:"ups_ground",carrier_code:"ups"}); }
  mm=u.match(/\/labels\/(lab-\d+)$/); if(mm) return J({label_id:mm[1],label_download:{pdf:"https://api.shipengine.com/v1/downloads/"+mm[1]+".pdf"}});
  mm=u.match(/downloads\/(lab-\d+)\.pdf/); if(mm) return new Response(await mk("LABEL "+mm[1]),{headers:{"content-type":"application/pdf"}});
  if(u.includes("/void")) return J({approved:true,message:"ok"});
  if(u.includes("squarespace.com")) return J({inventory:[
   {variantId:"fcf42a62-c896-4e03-a0d3-6cccc95c9756",sku:"MS-TRK",isUnlimited:false,quantity:4},
   {variantId:"7766ea60-ae9f-43b1-a9fb-398350996190",sku:"SQ5463166",isUnlimited:false,quantity:3}],pagination:{hasNextPage:false}});
  return J({},404); };
// label ids must match /^se-\d+$/ in the worker: map lab-NNNN -> se-NNNN
const ofetch=globalThis.fetch; globalThis.fetch=async(u,init)=>{ let r=await ofetch(String(u).replace(/\/labels\/se-(\d{4})$/,"/labels/lab-$1"),init); if(String(u).includes("/labels/rates/")){ const b=await r.json(); b.label_id=b.label_id.replace("lab-","se-"); return new Response(JSON.stringify(b)); } return r; };
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m=>{ if(m.type()==="error"&&!/Failed to load resource/.test(m.text())) console.log("CONSOLE",m.text()); });
await pg.route("**/*", async r=>{ const q=r.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":u.includes("pdf-lib")?"/tmp/recvbuild/pl/package/dist/pdf-lib.min.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return r.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("gridOld","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1200);
await pg.evaluate(()=>{ window.__pdfs=[]; MC.printShipPdf=async buf=>{ window.__pdfs.push(Array.from(new Uint8Array(buf))); }; });
await pg.click("#tabBatch"); await pg.waitForTimeout(800);
console.log("rows:", await pg.$$eval(".bt-table .bt-row:not(.bt-h)", rs=>rs.map(r=>r.innerText.replace(/\s+/g," "))));
await pg.screenshot({path:"/tmp/recv/b1.png"});
await pg.click("text=Tick all batch-ready shown"); await pg.waitForTimeout(200);
console.log("bar:", await pg.textContent(".bt-bar"));
// scan an order number to tick the loose one too
await pg.fill("#scanInput","4203"); await pg.press("#scanInput","Enter"); await pg.waitForTimeout(200);
console.log("bar2:", await pg.textContent(".bt-bar"), "| fb:", await pg.textContent("#fb"));
await pg.click(".bt-bar >> text=Pick list"); await pg.waitForTimeout(300);
console.log("pick:", await pg.$$eval(".bt-pick", rs=>rs.map(r=>r.innerText.replace(/\s+/g," "))));
await pg.fill("#scanInput","MS-TRK"); await pg.press("#scanInput","Enter"); await pg.waitForTimeout(200);
console.log("fb:", await pg.textContent("#fb"));
await pg.screenshot({path:"/tmp/recv/b2.png", fullPage:true});
await pg.click("text=Print 4×6 pick list"); await pg.waitForTimeout(1500);
let pdfs=await pg.evaluate(()=>window.__pdfs); fs.writeFileSync("/tmp/recv/pick.pdf",Buffer.from(pdfs[0])); console.log("pick pdf bytes", pdfs[0].length);
await pg.click("text=Back to orders"); await pg.waitForTimeout(200);
await pg.click(".bt-bar >> text=Ship batch"); await pg.waitForTimeout(2500);
console.log("batch:", await pg.$$eval(".bt-b .bt-row:not(.bt-h)", rs=>rs.map(r=>r.innerText.replace(/\s+/g," "))));
console.log("skip:", ((await pg.$(".bt-skip"))?await pg.textContent(".bt-skip"):"(none)"));
console.log("bar:", await pg.textContent(".bt-bar"));
await pg.screenshot({path:"/tmp/recv/b3.png", fullPage:true});
for(let k=0;k<6;k++){ const e=await pg.$(".bt-b input.bt-oz.need"); if(!e) break; await e.fill("20"); await e.dispatchEvent("change"); await pg.waitForTimeout(1200); }
await pg.click(".btn.buy"); await pg.waitForTimeout(4000);
console.log("after:", await pg.$$eval(".bt-b .bt-row:not(.bt-h)", rs=>rs.map(r=>r.innerText.replace(/\s+/g," "))));
console.log("err:", await pg.$$eval(".err", es=>es.map(e=>e.innerText)));
pdfs=await pg.evaluate(()=>window.__pdfs); console.log("pdf count", pdfs.length); fs.writeFileSync("/tmp/recv/batch.pdf",Buffer.from(pdfs[pdfs.length-1]));
await pg.screenshot({path:"/tmp/recv/b4.png", fullPage:true});
console.log("kv batches:", JSON.parse(kv.get("batches")||"[]").map(b=>b.orders.map(o=>o.number+":"+o.cost)));
console.log("PUT packages:", calls.filter(c=>c[0]==="PUT").map(c=>{ const b=JSON.parse(c[2]); return b.shipment_number+"="+b.packages.map(p=>p.weight.value+"oz "+p.dimensions.length+"x"+p.dimensions.width+"x"+p.dimensions.height).join("+"); }));
globalThis.fetch.__x=1;
const pre=calls.length;
await pg.click(".bt-done .bt-lab >> nth=0 >> text=Void"); await pg.waitForTimeout(100);
console.log("void ask:", await pg.textContent(".bt-done .bt-lab >> nth=0"));
await pg.click(".bt-done .bt-lab >> nth=0 >> text=Tap again to void"); await pg.waitForTimeout(800);
console.log("void calls:", calls.slice(pre).filter(c=>c[1].includes("void")).map(c=>c[0]+" "+c[1]));
await pg.click(".bt-done >> text=Reprint all"); await pg.waitForTimeout(2500);
let pd=await pg.evaluate(()=>window.__pdfs); fs.writeFileSync("/tmp/recv/reprint.pdf",Buffer.from(pd[pd.length-1]));
await pg.click("text=Back to orders"); await pg.waitForTimeout(400);
await pg.click("text=Pre-boxed products…"); await pg.waitForTimeout(200);
await pg.fill("textarea.bt-ta","MS-TRK = Bogus box @ 80"); console.log("prof err:", await pg.textContent(".mc-modal-open .err"));
await pg.click(".mc-modal-open >> text=Cancel");
await pg.click("#tabPick"); await pg.waitForTimeout(200);
console.log("wide after Pack:", await pg.evaluate(()=>document.body.classList.contains("wide")), await pg.isVisible("#queueCol"));
await b.close();
