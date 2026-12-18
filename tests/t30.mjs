import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",RESEND_API_KEY:"re_test",PACK_KV}; const calls=[];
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
let resendBody=null, notePut=null;
const _f2=globalThis.fetch;
globalThis.fetch=async(u,init={})=>{ const s=String(u), m=init.method||"GET"; const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(s.includes("api.resend.com")){ resendBody=JSON.parse(init.body); return J({id:"em_1"}); }
  if(s.endsWith("/v2/shipments/se-106")&&m==="PUT"){ notePut=JSON.parse(init.body); if(notePut.internal_notes) S6.internal_notes=notePut.internal_notes; return J(notePut); }
  if(s.includes("squarespace.com") && m==="POST"){ calls.push([m,s,init.body||""]); return new Response(null,{status:204}); }
  return _f2(u,init); };
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:1600,height:1000}});
pg.on("pageerror",e=>console.log("PAGEERR",e.message)); pg.on("console",m=>{ if(m.type()==="error"&&!/Failed to load resource/.test(m.text())) console.log("CONSOLE",m.text()); });
await pg.route("**/*", async r=>{ const q=r.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return r.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":u.includes("pdf-lib")?"/tmp/recvbuild/pl/package/dist/pdf-lib.min.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return r.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  r.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); localStorage.setItem("nav15","0"); if(!window.__noPackTab) localStorage.setItem("packTab","1"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); window.print=()=>{ window.__printed=(window.__printed||0)+document.querySelectorAll("#mcPrint img").length; }; });
await pg.goto("http://t.local/"); await pg.waitForTimeout(1500);
await pg.evaluate(()=>{ window.__pdfs=[]; MC.printShipPdf=async buf=>{ window.__pdfs.push(1); }; });
const j=async(path,body)=>pg.evaluate(async([p,b])=>{ try{ return await apiJ(p,b); }catch(e){ return {ERR:(e.body&&e.body.error)||e.message, msg:e.body&&e.body.message}; } },[path,body]);
const W=async(path,body,pin)=>{ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env); let j={}; try{ j=await r.json(); }catch(e){} return [r.status,j]; };
const ok=(c,m)=>console.log((c?"PASS ":"FAIL ")+m);
console.log("chip:", await pg.$eval("#meChip",e=>e.textContent).catch(()=>"none"));
// B1 staff
let [st,r]=await W("/api/x/staff",{action:"add",name:"Sam",role:"packer",pin:"5555"}); ok(st===200&&r.people.length===1,"add packer");
[st,r]=await W("/api/x/staff",{action:"add",name:"Lea",role:"lead",pin:"6666"}); ok(st===200,"add lead");
[st,r]=await W("/api/x/staff",{action:"add",name:"Dup",role:"lead",pin:"6666"}); ok(st===400,"dup pin rejected: "+r.message);
[st,r]=await W("/api/x/staff",{action:"add",name:"Own",role:"lead",pin:"1234"}); ok(st===400,"main pin rejected");
ok(!JSON.stringify(kv.get("staff")).includes("5555"),"PIN not stored in plain text");
[st,r]=await W("/api/x/me",null,"5555"); ok(r.name==="Sam"&&r.role==="packer","packer me");
[st,r]=await W("/api/x/me",null,"9999"); ok(st===401,"unknown pin 401");
[st,r]=await W("/api/setting?k=rules",{value:{a:1}},"5555"); ok(st===403&&r.error==="role","packer can't change settings");
[st,r]=await W("/api/ship/void",{label_id:"se-777"},"5555"); ok(st===403,"packer can't void");
[st,r]=await W("/api/x/staff",null,"6666"); ok(st===403,"lead can't see staff");
[st,r]=await W("/api/ping",null,"6666"); ok(r.ok&&r.who&&r.who.name==="Lea","ping who");
// A1 guardrails
[st,r]=await W("/api/x/guardcfg",{over:5,pct:0,bigBuy:5,block:["express"]}); ok(st===200,"guard cfg");
S1.shipping_paid={amount:2,currency:"usd"};
[st,r]=await W("/api/ship/buy",{shipment_id:"se-101",rate_id:"se-9001",expected_amount:9.62}); ok(r.error==="guard_confirm","over-paid asks: "+r.message);
[st,r]=await W("/api/ship/buy",{shipment_id:"se-101",rate_id:"se-9001",expected_amount:9.62,guard_ok:true},"5555"); ok(r.error==="guard_approve","packer needs approval: "+r.message);
[st,r]=await W("/api/ship/buy",{shipment_id:"se-101",rate_id:"se-9001",expected_amount:9.62,guard_ok:true,approve_pin:"5555"},"5555"); ok(r.error==="guard_approve"&&r.bad_pin,"packer can't approve self");
// UI path: packer on the page
await pg.evaluate(()=>{ PIN="5555"; localStorage.setItem("packPin","5555"); }); await pg.evaluate(()=>meLoad()); console.log("chip now:", await pg.$eval("#meChip",e=>e.textContent));
const buyP=pg.evaluate(async()=>{ try{ return await apiJ("/api/ship/buy",{shipment_id:"se-101",rate_id:"se-9001",expected_amount:9.62}); }catch(e){ return {ERR:errMsg(e)}; } });
await pg.waitForTimeout(600); console.log("modal1:", await pg.$eval(".mc-modal-open .card",e=>e.innerText.replace(/\s+/g," ").slice(0,200)));
await pg.screenshot({path:"/tmp/recv/t30-guard.png"});
await pg.click(".mc-modal-open button:has-text('Buy anyway')"); await pg.waitForTimeout(600);
console.log("modal2:", await pg.$eval(".mc-modal-open .card",e=>e.innerText.replace(/\s+/g," ").slice(0,200)));
await pg.fill(".mc-modal-open input[type=password]","6666"); await pg.click(".mc-modal-open button:has-text('Approve')");
const br=await buyP; ok(br.ok&&br.label_id==="se-777","bought after confirm+approve "+JSON.stringify(br).slice(0,80));
[st,r]=await W("/api/x/audit?days=1"); const ab=r.entries.find(e=>e.what==="Bought label"&&e.ok); ok(ab&&ab.who==="Sam"&&ab.approved==="Lea"&&ab.guard,"audit "+JSON.stringify(ab));
[st,r]=await W("/api/x/audit?days=1",null,"5555"); ok(st===403,"packer can't read audit");
// back to owner
await pg.evaluate(()=>{ PIN="1234"; localStorage.setItem("packPin","1234"); }); await pg.evaluate(()=>meLoad());
// EOD guard
[st,r]=await W("/api/x/guard/eod"); ok(st===200 && Array.isArray(r.issues) && r.flagged.length===1,"eod check "+JSON.stringify(r).slice(0,160));
// C5 notes
[st,r]=await W("/api/x/custnote",{key:"jane@example.com",name:"Jane Doe",tags:["VIP","Problem"],note:"Calls a lot"}); ok(st===200,"note saved");
await pg.evaluate(()=>cnLoad(true)); await pg.click("#tabBatch"); await pg.waitForTimeout(700);
const row4207=await pg.$$eval(".g-row, tr, .bt-row",rs=>rs.map(x=>x.innerText.replace(/\s+/g," ")).filter(t=>t.startsWith("#4207")).slice(0,1)); console.log("grid 4207:", row4207);
ok(String(row4207).includes("VIP"),"grid shows tag");
// C2 RMA
[st,r]=await W("/api/x/rma",{action:"create",order:"4207",sid:"se-105",name:"Jane Doe",email:"jane@example.com",items:[{sku:"MS-PLATEN-CLR",qty:1,name:"Platen"}],reason:"Defective"}); ok(r.rma&&r.rma.id==="RMA-1001","rma create");
[st,r]=await W("/api/x/rma",{action:"label",id:"RMA-1001",label_id:"se-777",tracking:"1Z999",cost:9.62}); ok(r.rma.status==="label","rma label");
[st,r]=await W("/api/mail",{to:"jane@example.com",subject:"Return",text:"hi",order:"4207",attach_label:"se-777"}); ok(st===200&&resendBody&&resendBody.attachments&&Buffer.from(resendBody.attachments[0].content,"base64").toString().startsWith("%PDF"),"email has PDF attachment "+(resendBody&&resendBody.attachments&&resendBody.attachments[0].filename));
[st,r]=await W("/api/x/rma",{action:"bogus",id:"RMA-1001"}); ok(st===400,"bad action 400");
await pg.click("#tabService"); await pg.waitForTimeout(900);
console.log("service:", await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ").slice(0,400)));
await pg.click(".x-rma .bt-row:not(.bt-h)"); await pg.waitForTimeout(400);
await pg.click(".mc-modal-open button:has-text('Receive it')"); await pg.waitForTimeout(400);
await pg.click(".mc-modal-open button:has-text('Mark received')"); await pg.waitForTimeout(900);
[st,r]=await W("/api/x/rma"); ok(r.list[0].status==="received" && r.list[0].received.outcomes[0].act==="restock","rma received "+JSON.stringify(r.list[0].received));
ok(calls.some(c=>c[0]==="POST"&&c[1].includes("squarespace")&&c[2].includes("increment")),"restock pushed to store");
await pg.evaluate(()=>document.querySelectorAll(".mc-modal-open").forEach(n=>n.remove()));
await pg.screenshot({path:"/tmp/recv/t30-service.png"});
// C3 warranty
[st,r]=await W("/api/x/costs",{items:{"MS-TRK-HOPPER":12.5,"MS-PLATEN-CLR":20,"MS-TRK":250},fee:{pct:2.9,fixed:0.3}}); ok(st===200,"costs saved");
[st,r]=await W("/api/x/warranty",{shipment_id:"se-105",product:"MS-TRK",serial:"T123",reason:"Glass hopper broken",parts:[{sku:"MS-TRK-HOPPER",qty:2,name:"Hopper"}]},"6666"); ok(r.rec&&/^W4207-/.test(r.rec.newOrder)&&r.rec.cost===25,"warranty "+JSON.stringify(r.rec&&{n:r.rec.newOrder,c:r.rec.cost}));
ok(reshipBody&&reshipBody.shipments[0].items[0].unit_price===0,"warranty order $0");
[st,r]=await W("/api/x/warranty",{shipment_id:"se-105",parts:[{sku:"X",qty:1}]},"5555"); ok(st===403,"packer can't create warranty");
// C4 claim
[st,r]=await W("/api/x/claim",{action:"create",order:"4207",sid:"se-105",label_id:"se-777",tracking:"1Z999",carrier:"ups",name:"Jane",kind:"lost",value:40,postage:9.62,reship:"R4207-1218"},"6666"); ok(r.claim&&r.claim.id==="CL-1001","claim create");
[st,r]=await W("/api/x/claim",{action:"filed",id:"CL-1001",claimNo:"ABC"},"6666"); ok(r.claim.status==="filed","claim filed");
[st,r]=await W("/api/x/claim",{action:"paid",id:"CL-1001",amount:49.62},"6666"); ok(r.claim.paid===49.62,"claim paid");
await pg.evaluate(()=>svLoad(true)); await pg.click(".g-subs button:has-text('Claims')"); await pg.waitForTimeout(500);
await pg.click(".x-clm .bt-row:not(.bt-h)"); await pg.waitForTimeout(400);
console.log("claim modal:", await pg.$eval(".mc-modal-open .card",e=>e.innerText.replace(/\s+/g," ").slice(0,300)));
await pg.screenshot({path:"/tmp/recv/t30-claim.png"});
await pg.evaluate(()=>document.querySelectorAll(".mc-modal-open").forEach(n=>n.remove()));
// E1 profit
const today=new Date(); const ymd=today.toISOString().slice(0,10);
kv.set("ana:m:"+ymd.slice(0,7), JSON.stringify({"se-a1":{d:ymd,c:9.62,ins:0,v:false,sid:"se-105",car:"ups",svc:"ups_ground"},"se-a2":{d:ymd,c:30,ins:0,v:false,sid:"se-106",car:"fedex",svc:"fedex_intl"},"se-b1":{d:ymd,c:20,ins:0,v:false,sid:"se-806",car:"ups",svc:"ups_ground"},"se-b2":{d:ymd,c:20,ins:0,v:false,sid:"se-826",car:"ups",svc:"ups_ground"},"se-b3":{d:ymd,c:40,ins:0,v:false,sid:"se-849",car:"fedex",svc:"fedex_home_delivery"}}));
kv.set("ana:ship", JSON.stringify({"se-105":{n:"4207",p:12,s:60,cc:"US",nm:"Jane",it:[["MS-PLATEN-CLR",1,30],["BOT-BRK-MIDI-34-223-SS",1,30]]},"se-106":{n:"4208",p:0,s:600,cc:"CA",nm:"Mike",it:[["MS-TRK",1,550]]},"se-806":{n:"4073",p:0,s:0,a:0,tx:0,cc:"US",nm:"Yudiel",it:[["MS-TRK",1,0]]},"se-826":{n:"4073",p:0,s:0,a:0,tx:0,cc:"US",nm:"Yudiel",it:[["MS-TRK",1,0]]},"se-849":{n:"4073",p:70,s:0,a:2529.96,tx:0,cc:"US",nm:"Yudiel",it:[["SQ8490773",2,0]]}}));
kv.set("ana:st", JSON.stringify({ldone:true,sdone:true,iv:1,lcur:new Date().toISOString()}));
await pg.click("#tabAnalytics"); await pg.waitForTimeout(1500);
const pft=await pg.evaluate(()=>{ const c=[...document.querySelectorAll("#batchView .card")].find(x=>/Profit per order/.test(x.innerText)); return c?c.innerText.replace(/\s+/g," ").slice(0,700):"none"; });
console.log("profit:", pft); ok(/Profit per order/.test(pft),"profit card shows");
{ const r=await pg.evaluate(()=>{ const R=pfCompute(AN.data); const o=R.orders.find(x=>x.n==="4073"); return o&&{rev:o.rev, post:o.postC, parts:o.parts, n:R.orders.filter(x=>x.n==="4073").length}; }); ok(r&&Math.abs(r.rev-2529.96)<.01&&r.post===80&&r.parts===3&&r.n===1,"bundle order 4073 = one row, revenue 2529.96: "+JSON.stringify(r)); }
await pg.evaluate(()=>{ const c=[...document.querySelectorAll("#batchView .card")].find(x=>/Profit per order/.test(x.innerText)); c&&c.scrollIntoView(); });
await pg.screenshot({path:"/tmp/recv/t30-profit.png"});
// F2 quote + note
S6.customs={customs_items:[{description:"x",quantity:1,value:550}]};
[st,r]=await W("/api/x/quote",{shipment_id:"se-106",packages:[{l:12,w:12,h:6,oz:80},{l:8,w:8,h:6,oz:40}]}); ok(st===200&&r.boxes.length===2&&r.boxes[0].rates.length>0,"quote "+JSON.stringify(r).slice(0,160));
[st,r]=await W("/api/x/intlnote",{shipment_id:"se-106",line:"INTL INVOICE SENT 12/17 $55.00 #INV1"}); ok(st===200&&/INTL INVOICE SENT/.test(notePut.internal_notes),"intl note written");
[st,r]=await W("/api/x/intlnote",{shipment_id:"se-106",line:"hello"}); ok(st===400,"bad note line refused");
await pg.click("#tabExport"); await pg.waitForTimeout(900);
const qb=await pg.$(".ex-o .bt-row:has-text(\"4208\") button:has-text(\"Quote…\")"); ok(!!qb,"quote button on export rows");
if(qb){ await qb.click(); await pg.waitForTimeout(400);
  for(const i of await pg.$$(".mc-modal-open .bt-pkg input")){ if(!(await i.inputValue())){ await i.fill("8"); await i.dispatchEvent("change"); } }
  await pg.click(".mc-modal-open button:has-text('Get quote')"); await pg.waitForTimeout(1200);
  console.log("quote modal:", await pg.$eval(".mc-modal-open .card",e=>e.innerText.replace(/\s+/g," ").slice(0,500))); await pg.screenshot({path:"/tmp/recv/t30-quote.png"}); }
await pg.evaluate(()=>document.querySelectorAll(".mc-modal-open").forEach(n=>n.remove()));
// menu
await pg.click("#meChip"); await pg.waitForTimeout(300); console.log("menu:", await pg.$eval(".mc-modal-open .card",e=>e.innerText.replace(/\s+/g," ").slice(0,300)));
await pg.click(".mc-modal-open button:has-text('Staff & roles')"); await pg.waitForTimeout(600); await pg.screenshot({path:"/tmp/recv/t30-staff.png"});
ok(/Auto sign-out/i.test(await pg.$eval(".mc-modal-open",e=>e.innerText)),"auto sign-out row in staff dialog");
[st,r]=await W("/api/x/guardcfg",{idle:1}); ok(st===200,"idle save");
{ const g=JSON.parse(kv.get("set:guard")||"{}"); ok(g.idle===1&&g.over===5&&g.bigBuy===5,"partial guardcfg keeps other fields "+JSON.stringify(g)); }
await b.close();
