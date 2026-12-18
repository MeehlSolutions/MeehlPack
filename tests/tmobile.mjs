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
const ymd=new Date().toISOString().slice(0,10);
kv.set("ana:m:"+ymd.slice(0,7), JSON.stringify({"se-a1":{d:ymd,c:9.62,ins:0,v:false,sid:"se-105",car:"ups",svc:"ups_ground"},"se-a2":{d:ymd,c:30,ins:0,v:false,sid:"se-106",car:"fedex",svc:"fedex_intl"},"se-b1":{d:ymd,c:20,ins:0,v:false,sid:"se-806",car:"ups",svc:"ups_ground"},"se-b2":{d:ymd,c:20,ins:0,v:false,sid:"se-826",car:"ups",svc:"ups_ground"},"se-b3":{d:ymd,c:40,ins:0,v:false,sid:"se-849",car:"fedex",svc:"fedex_home_delivery"}}));
kv.set("ana:ship", JSON.stringify({"se-105":{n:"4207",p:12,s:60,cc:"US",nm:"Jane",it:[["MS-PLATEN-CLR",1,30],["BOT-BRK-MIDI-34-223-SS",1,30]]},"se-106":{n:"4208",p:0,s:600,cc:"CA",nm:"Mike",it:[["MS-TRK",1,550]]},"se-806":{n:"4073",p:0,s:0,a:0,tx:0,cc:"US",nm:"Yudiel",it:[["MS-TRK",1,0]]},"se-826":{n:"4073",p:0,s:0,a:0,tx:0,cc:"US",nm:"Yudiel",it:[["MS-TRK",1,0]]},"se-849":{n:"4073",p:70,s:0,a:2529.96,tx:0,cc:"US",nm:"Yudiel",it:[["SQ8490773",2,0]]}}));
kv.set("ana:st", JSON.stringify({ldone:true,sdone:true,iv:1,lcur:new Date().toISOString()}));
// ---- phone review: every section, sub-tab and inner tab at 390px; flags anything wider than the screen ----
kv.set("staff", JSON.stringify({people:[]}));
const OUT=process.env.MOBOUT||"/tmp/mob/"; fs.mkdirSync(OUT,{recursive:true});
const b=await chromium.launch(); const pg=await b.newPage({viewport:{width:390,height:844}, deviceScaleFactor:1, isMobile:true, hasTouch:true});
pg.on("pageerror",e=>console.log("PAGEERR",e.message));
await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
  const r=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(2500);
const over=()=>pg.evaluate(()=>{ const W=innerWidth; const bad=[]; const sw=document.documentElement.scrollWidth;
  const scrolls=el=>{ for(let p=el.parentElement;p;p=p.parentElement){ const cs=getComputedStyle(p); if(/(auto|scroll)/.test(cs.overflowX) && p.scrollWidth>p.clientWidth+1 && p!==document.body && p!==document.documentElement) return true; } return false; };
  for(const el of document.querySelectorAll("body *")){ const r=el.getBoundingClientRect(); if(!r.width||!r.height) continue; const cs=getComputedStyle(el); if(cs.visibility==="hidden"||cs.position==="fixed"&&r.right<=W+1) continue;
    if(r.right>W+1 || r.left<-1){ if(scrolls(el)) continue; const kids=[...el.children].some(k=>{const q=k.getBoundingClientRect(); return q.width&&(q.right>W+1||q.left<-1);}); if(kids) continue;
      bad.push((el.id?"#"+el.id:el.tagName.toLowerCase()+"."+[...el.classList].join("."))+" "+Math.round(r.left)+"→"+Math.round(r.right)+" «"+(el.innerText||el.value||"").replace(/\s+/g," ").slice(0,40)+"»"); } }
  for(const el of document.querySelectorAll("body *")){ if(el.closest(".nav15,.nav15-sub,#nav15sub,.qchips,.chips,.pinov")) continue; const cs=getComputedStyle(el); if(!el.offsetParent&&cs.position!=="fixed") continue; if(!/(hidden|auto|scroll|clip)/.test(cs.overflowX)) continue; if(cs.textOverflow==="ellipsis"||cs.whiteSpace==="nowrap"&&el.scrollWidth<el.clientWidth*1.6)continue; if(el.tagName==="INPUT"||el.tagName==="TEXTAREA"||el.tagName==="SELECT") continue;
    if(el.scrollWidth>el.clientWidth+2) bad.push("CLIP "+(el.id?"#"+el.id:el.tagName.toLowerCase()+"."+[...el.classList].join("."))+" "+el.clientWidth+"<"+el.scrollWidth+" «"+(el.innerText||"").replace(/\s+/g," ").slice(0,40)+"»"); }
  return {sw, bad:[...new Set(bad)].slice(0,12)}; });
const res=[]; let shot=0;
async function check(name){ await pg.waitForTimeout(500); const o=await over(); const f=OUT+String(++shot).padStart(2,"0")+"-"+name.replace(/[^a-z0-9]+/gi,"_")+".png"; await pg.screenshot({path:f,fullPage:true}); res.push([name,o.sw,o.bad]); console.log((o.bad.length||o.sw>391?"OVER ":"ok   ")+name+" sw="+o.sw+(o.bad.length?"\n    "+o.bad.join("\n    "):"")); }
if(process.env.RECV){ await pg.click("#nav15 button[data-sec=inv]"); await pg.waitForTimeout(500); await pg.click('#nav15sub button[data-for="tabRecv"]'); await pg.waitForTimeout(2500); console.log(await pg.evaluate(()=>{ const f=document.getElementById("recvFrame"); const d=f.contentDocument; return {fw:f.clientWidth, fh:f.clientHeight, iw:f.contentWindow.innerWidth, sw:d.documentElement.scrollWidth, wide:[...d.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().width>336&&![...e.children].some(k=>k.getBoundingClientRect().width>336)).slice(0,8).map(e=>e.tagName+"."+e.className+" "+Math.round(e.getBoundingClientRect().right))}; })); await check("recv"); await b.close(); process.exit(0); }
if(process.env.PACK){ await pg.click("#nav15 button[data-sec=ship]"); await pg.waitForTimeout(400); console.log(await pg.$$eval("#nav15sub button",bs=>bs.map(b=>b.dataset.for+":"+b.innerText.trim()+":"+(b.hidden?"H":"")+":"+(b.offsetParent?"v":"")))); 
  await pg.evaluate(()=>document.getElementById("tabPick").click()); await pg.waitForTimeout(800); await pg.fill("#orderInput","4204"); await pg.click("#orderLoad"); await pg.waitForTimeout(2500); await check("pack-4204");
  await pg.evaluate(()=>document.querySelector('#nav15sub button[data-for="tabBatch"]').click()); await pg.waitForTimeout(1500); await pg.evaluate(()=>document.querySelector(".g-row:not(.g-h)").click()); await pg.waitForTimeout(2000); await check("drawer"); await b.close(); process.exit(0); }
if(process.env.ONLY){ for(const u of process.env.ONLY.split(",")){ await pg.goto("http://t.local"+u); await pg.waitForTimeout(1500); await check("url"+u); } await b.close(); process.exit(0); }
await check("home");
const secs=await pg.$$eval("#nav15 button",bs=>bs.filter(b=>!b.hidden).map(b=>b.dataset.sec));
for(const sec of secs){
  await pg.click(`#nav15 button[data-sec=${sec}]`); await pg.waitForTimeout(600);
  const subs=await pg.$$eval("#nav15sub button",bs=>bs.filter(b=>!b.hidden&&b.offsetParent).map(b=>[b.dataset.for,b.innerText.trim()]));
  for(const [id,t] of subs){
    await pg.click(`#nav15sub button[data-for="${id}"]`).catch(()=>{}); await pg.waitForTimeout(1200);
    await check(sec+"-"+t);
    const INNER={"Orders":["Batches"],"Service":["Warranty","Claims","Customers"],"Pre-orders":["Recover","Waiting for reply","Batches","Whole line","Settings"],"Team":["Calendar","Time off","Settings"],"Export":["Products","Settings & countries"]};
    for(const it of INNER[t]||[]){ const bt=await pg.$(`#batchView button:text-is("${it}")`); if(!bt) { console.log("  (no inner "+it+")"); continue; } await bt.evaluate(x=>x.click()); await pg.waitForTimeout(1000); await check(sec+"-"+t+"-"+it); }
  }
}
// menus and modals
for(const [n,fn] of [["gear","document.getElementById('gear').click()"],["me-menu","typeof meMenu==='function'&&meMenu()"]]){ await pg.evaluate(fn).catch(()=>{}); await pg.waitForTimeout(700); await check("modal-"+n); await pg.evaluate(()=>document.querySelectorAll(".mc-modal-open").forEach(n=>n.remove())); }
fs.writeFileSync(OUT+"report.json", JSON.stringify(res,null,1));
console.log("PAGES",res.length,"OVER",res.filter(r=>r[2].length||r[1]>391).length);
await b.close();
