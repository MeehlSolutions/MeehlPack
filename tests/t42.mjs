// Phase 21: kit stock status (order 4240 case), every store item in the catalog, order panel layout, 3 rate picks.
// node tests/t42.mjs   (screens to /tmp/t42)
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const V={trk:"fcf42a62-c896-4e03-a0d3-6cccc95c9756", trkUlt:"555a7cf0-7b6a-422d-b85d-0cd8a90c65ff", odd:"11111111-2222-4333-8444-555555555555"};
const INV=[{variantId:V.trk,sku:"MS-TRK",descriptor:"Meehl Solutions Trickler",isUnlimited:false,quantity:12},{variantId:V.trkUlt,sku:"MS-TRK-ULT",descriptor:"Trickler Ultimate",isUnlimited:false,quantity:5},
  {variantId:V.odd,sku:"SQ9999999",descriptor:"Old Hidden Product - Red",isUnlimited:true,quantity:null},{variantId:"22222222-2222-4333-8444-555555555555",sku:"",descriptor:"No SKU Thing",isUnlimited:false,quantity:3}];
const ADDR={name:"catlin barraza",phone:"+13252772626",email:"c@x.com",address_line1:"4577 N FM 2212",city_locality:"ACKERLY",state_province:"TX",postal_code:"79713",country_code:"US",address_residential_indicator:"no"};
const mk=(id,sku,name,extra)=>Object.assign({shipment_id:id,shipment_number:"4240",external_shipment_id:"ext4240",shipment_status:"pending",order_date:"2026-12-18T17:57:01Z",created_at:"2026-12-18T21:50:05Z",carrier_id:"se-1",service_code:"usps_ground_advantage",requested_shipment_service:"Trickler Bundle Flat Rate Shipping",
  ship_to:ADDR,store_id:"se-3992297",packages:[{package_code:"package",weight:{value:56,unit:"ounce"},dimensions:{unit:"inch",length:8,width:8,height:6}}],items:[{sku,name,quantity:1,unit_price:0,bundle_sku:"MS-TRK-ULT-FX123"}],amount_paid:{amount:0},shipping_paid:{amount:0}},extra||{});
const SHIPS=[mk("se-1001","MS-KIT-ULT","Meehl Solutions Trickler Ultimate Kit"), mk("se-1002","MS-TRK","Meehl Solutions Trickler"), Object.assign(mk("se-1003","MS-TRK","Meehl Solutions Trickler"),{shipment_number:"4241",external_shipment_id:"e4241",ship_to:Object.assign({},ADDR,{name:"Jo Smith"}),shipping_paid:{amount:15}})];
const RATES=[["usps","usps_ground_advantage","USPS Ground Advantage",9.1,5],["usps","usps_priority_mail","USPS Priority Mail",12.2,2],["ups","ups_ground","UPS Ground",11.4,3],["ups","ups_ground_saver","UPS Ground Saver",9.6,6],["usps","usps_priority_mail_express","USPS Priority Mail Express",48.3,1],["ups","ups_next_day_air","UPS Next Day Air",71.2,1],["ups","ups_2nd_day_air","UPS 2nd Day Air",33.5,2],["fedex","fedex_home_delivery","FedEx Home Delivery",12.9,4]];
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st}); const m=(init.method||"GET");
  if(u.includes("squarespace.com")) return J({inventory:INV,pagination:{hasNextPage:false},result:[],products:[]});
  if(u.includes("shipstation")){
    if(/\/shipments\/se-\d+/.test(u)){ const id=u.match(/se-\d+/)[0]; const s=SHIPS.find(x=>x.shipment_id===id); return J(m==="PUT"?Object.assign({},s,JSON.parse(init.body)):s); }
    if(u.includes("/shipments?shipment_number=")){ const n=decodeURIComponent(u.split("shipment_number=")[1].split("&")[0]); return J({shipments:SHIPS.filter(s=>s.shipment_number===n),pages:1}); }
    if(u.includes("/shipments?")) return J({shipments:u.includes("pending")||u.includes("awaiting")?SHIPS:[],pages:1,total:SHIPS.length});
    if(u.endsWith("/rates")&&m==="POST") return J({rate_response:{rates:RATES.map(([c,code,t,a,d],i)=>({rate_id:"r"+i,carrier_id:"se-"+c,carrier_friendly_name:c.toUpperCase(),carrier_code:c,service_type:t,service_code:code,shipping_amount:{amount:a},insurance_amount:{amount:0},confirmation_amount:{amount:0},other_amount:{amount:0},delivery_days:d,validation_status:"valid"})),errors:[]}});
    return J({shipments:[],orders:[],labels:[],total:0,pages:0}); }
  return J({},404); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
async function page(vp){
  const pg=await b.newPage({viewport:vp, deviceScaleFactor:1});
  pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
    if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
    if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}});
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2500); return pg;
}
const D="/tmp/t42/"; fs.mkdirSync(D,{recursive:true});
const pg=await page({width:1500,height:1000});
await pg.evaluate(()=>$("tabBatch").click()); await pg.waitForTimeout(800);
const st=await pg.evaluate(()=>Q.list.map(x=>x.number+":"+x.items[0].sku+"="+orderStock(x)));
console.log(st.join(" "));
ok(st[0].endsWith("=back"),"kit shipment with no pre-packed kit is not In stock: "+st[0]);
ok(st[1].endsWith("=ready"),"Trickler shipment in stock: "+st[1]);
await pg.screenshot({path:D+"grid.png"});
await pg.evaluate(()=>{ const r=document.querySelector('.g-row[data-sid="se-1003"]'); if(r) r.click(); else openDrawer(Q.list.find(x=>x.shipment_id==="se-1003")); }); await pg.waitForTimeout(1500);
await pg.evaluate(()=>{ SH.oz=40; SH.box={name:"8x8x6",l:8,w:8,h:6}; renderShip(); }); await pg.evaluate(()=>shipRates()); await pg.waitForTimeout(1200);
await pg.setViewportSize({width:1500,height:3000}); await pg.waitForTimeout(300); await pg.screenshot({path:D+"drawer.png"});
const struct=await pg.evaluate(()=>{ const out=[]; const walk=(e,d)=>{ for(const c of e.children){ if(c.offsetHeight<4) continue; out.push(" ".repeat(d*2)+(c.id?"#"+c.id:"")+"."+String(c.className).split(" ").join(".")+" | "+(c.innerText||"").slice(0,60).replace(/\n/g," / ")); if(d<3) walk(c,d+1); } }; walk(document.querySelector(".g-db"),0); return out.join("\n"); }); console.log(struct);
const order=await pg.evaluate(()=>[...document.querySelectorAll(".g-db > *, .g-db .card")].map(e=>(e.id||e.className)+":"+(e.innerText||"").slice(0,30).replace(/\n/g," ")));
console.log(order.join("\n"));
ok(await pg.locator("#shipView .rate:visible").count()===3,"3 rate picks shown");
ok(/Cheapest/i.test(await pg.locator("#shipView .rates").innerText()) && /Fastest/i.test(await pg.locator("#shipView .rates").innerText()),"picks labelled");
await pg.click(".rp-more"); await pg.waitForTimeout(200); ok(await pg.locator("#shipView .rate:visible").count()===8,"Show all opens every rate");
const ord=await pg.evaluate(()=>{ const sv=$("shipView"), oi=$("orderInfo"); return !!oi && sv.nextElementSibling===oi && !!oi.querySelector(".py-box") && !$("orderView").querySelector(".py-box"); }); ok(ord,"order info below shipping, payment moved there");
ok(await pg.evaluate(()=>{ const c=$("orderView").querySelector(".card"); const kids=[...c.children].map(x=>x.className); return kids.indexOf("picks")>-1 && kids.indexOf("boxcall")===kids.indexOf("picks")+1; }),"items then box");
ok(await pg.evaluate(()=>resolve("SQ9999999")==="SQ9999999" && itemName("SQ9999999")==="Old Hidden Product - Red" && !!CAT.v["22222222-2222-4333-8444-555555555555"]),"store items not in CAT are added (with and without SKU)");
await pg.setViewportSize({width:1500,height:1400});
await pg.evaluate(()=>openDrawer(Q.list.find(x=>x.shipment_id==="se-1001"))); await pg.waitForTimeout(1500);
const kb=await pg.locator("#orderView .picks").innerText(); ok(/no pre-packed kit/i.test(kb),"kit line says no pre-packed kit: "+kb.replace(/\n/g," | ").slice(0,160));
await pg.screenshot({path:D+"kit.png"});
await pg.evaluate(()=>{ PP.counts["MS-PK-ULT"]=3; renderQueue(); }); ok(await pg.evaluate(()=>orderStock(Q.list.find(x=>x.shipment_id==="se-1001")))==="ready","with pre-packed kits on the shelf it's in stock");

// review fixes: partial kits, interchangeable parts, distinct picks
ok(await pg.evaluate(()=>{ const kd=Object.assign({sku:"MS-KIT-ULT"},KIT16["MS-KIT-ULT"]); PP.counts["MS-PK-ULT"]=1;
  const parts=(CAT.k[kd.from]||[]).filter(p=>p.sku!=="MS-TRK"); const saved=new Map(STK);
  parts.forEach(p=>{ const sk=p.any||[p.sku]; sk.forEach((s,i)=>STK.set(s,{qty:i===0?(p.q||1):0, unlimited:false})); if(sk.length>1) STK.set(sk[0],{qty:Math.ceil((p.q||1)/2),unlimited:false}), STK.set(sk[1],{qty:Math.ceil((p.q||1)/2),unlimited:false}); });
  const r=kitStatus(kd,2).k; STK.clear(); saved.forEach((v,k)=>STK.set(k,v)); PP.counts["MS-PK-ULT"]=0; return r==="ready"; }),"1 pre-packed + parts for 1 more covers 2 kits (alternate parts summed)");
ok(await pg.evaluate(()=>{ const R=[{amount:5,days:5},{amount:6,days:5},{amount:7,days:4},{amount:20,days:1}]; const a=ratePicks(R,R[0]); const b=ratePicks([{amount:5,days:1},{amount:6,days:3},{amount:7,days:2},{amount:8,days:4}],null); return a.size===3 && b.size===3 && /Cheapest · Best value/.test(a.get(R[0])); }),"always 3 different picks, shared labels kept");
ok(await pg.evaluate(()=>boItems(Q.list.find(x=>x.shipment_id==="se-1001")).length===1),"backorder list uses the kit status");
await pg.evaluate(()=>closeDrawer()); await pg.waitForTimeout(200); ok(await pg.evaluate(()=>$("orderInfo").hidden),"info hidden when the panel closes");
await pg.evaluate(()=>{ setMode("pick"); }); await pg.waitForTimeout(200);
fs.writeFileSync(D+"state.json",JSON.stringify({st,order}));
await b.close(); ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
