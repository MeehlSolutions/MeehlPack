// Phase 26: manual orders named like MANUAL-FOX-DASHER-OF open from the list or typed; items not in the catalog (or with no SKU)
// still get the box + ship section; a failed lookup clears the last order and its payment panel.
// node tests/t50.mjs   (screens to /tmp/t50)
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
const FOX=Object.assign(mk("se-563327546","ALP-BRASS-6DASHER-OF","Alpha Munitions 6mm Dasher once-fired brass"),{shipment_number:"MANUAL-FOX-DASHER-OF",external_shipment_id:"",requested_shipment_service:"",store_id:"se-manual",
  ship_to:Object.assign({},ADDR,{name:"TRAVIS FOX",city_locality:"CASHMERE",state_province:"WA",postal_code:"98815",email:"t@x.com"}),packages:[{package_code:"package",weight:{value:0,unit:"ounce"}}],items:[{sku:"ALP-BRASS-6DASHER-OF",name:"Alpha Munitions 6mm Dasher once-fired brass",quantity:500,unit_price:0.93}],amount_paid:{amount:482.23}});
const KIM=Object.assign(mk("se-563327547","","Custom part"),{shipment_number:"MANUAL-KIMBALL",external_shipment_id:"",ship_to:Object.assign({},ADDR,{name:"JON KIMBALL"}),packages:[{package_code:"package",weight:{value:0,unit:"ounce"}}],items:[{sku:"",name:"Hand-made adapter (no SKU)",quantity:2,unit_price:10}]});
const SHIPS=[FOX,KIM,mk("se-1001","MS-KIT-ULT","Meehl Solutions Trickler Ultimate Kit"), mk("se-1002","MS-TRK","Meehl Solutions Trickler"), Object.assign(mk("se-1003","MS-TRK","Meehl Solutions Trickler"),{shipment_number:"4241",external_shipment_id:"e4241",ship_to:Object.assign({},ADDR,{name:"Jo Smith"}),shipping_paid:{amount:15}})];
const RATES=[["usps","usps_ground_advantage","USPS Ground Advantage",9.1,5],["usps","usps_priority_mail","USPS Priority Mail",12.2,2],["ups","ups_ground","UPS Ground",11.4,3],["ups","ups_ground_saver","UPS Ground Saver",9.6,6],["usps","usps_priority_mail_express","USPS Priority Mail Express",48.3,1],["ups","ups_next_day_air","UPS Next Day Air",71.2,1],["ups","ups_2nd_day_air","UPS 2nd Day Air",33.5,2],["fedex","fedex_home_delivery","FedEx Home Delivery",12.9,4]];
let LASTRATE="", BOUGHT=[];
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st}); const m=(init.method||"GET");
  if(u.includes("squarespace.com")) return J({inventory:INV,pagination:{hasNextPage:false},result:[],products:[]});
  if(u.includes("shipstation")){
    if(/\/shipments\/se-\d+/.test(u)){ const id=u.match(/se-\d+/)[0]; const s=SHIPS.find(x=>x.shipment_id===id); return J(m==="PUT"?Object.assign({},s,JSON.parse(init.body)):s); }
    if(u.includes("/shipments?shipment_number=")){ const n=decodeURIComponent(u.split("shipment_number=")[1].split("&")[0]); return J({shipments:SHIPS.filter(s=>s.shipment_number===n),pages:1}); }
    if(u.includes("/shipments?")) return J({shipments:u.includes("pending")||u.includes("awaiting")?SHIPS:[],pages:1,total:SHIPS.length});
    if(/\/rates\/se-900\d$/.test(u)&&!u.includes("/labels/")){ const i=+u.slice(-1); const [c,code,t,a]=RATES[i]; return J({rate_id:"se-900"+i,shipment_id:LASTRATE,carrier_code:c,service_code:code,shipping_amount:{amount:a},insurance_amount:{amount:0},confirmation_amount:{amount:0},other_amount:{amount:0}}); }
    if(/\/labels\/rates\/se-900\d$/.test(u)&&m==="POST"){ BOUGHT.push(LASTRATE); return J({label_id:"se-77"+BOUGHT.length,tracking_number:"9400100000000000000"+BOUGHT.length,shipment_cost:{amount:9.1},insurance_cost:{amount:0},carrier_code:"usps",service_code:"usps_ground_advantage",ship_date:"2026-12-19T00:00:00Z",label_download:{pdf:"https://api.shipstation.com/v2/downloads/x.pdf"}}); }
    if(u.endsWith("/rates")&&m==="POST"){ try{ LASTRATE=JSON.parse(init.body).shipment_id||LASTRATE; }catch(e){} }
    if(u.endsWith("/rates")&&m==="POST") return J({rate_response:{rates:RATES.map(([c,code,t,a,d],i)=>({rate_id:"se-900"+i,carrier_id:"se-"+c,carrier_friendly_name:c.toUpperCase(),carrier_code:c,service_type:t,service_code:code,shipping_amount:{amount:a},insurance_amount:{amount:0},confirmation_amount:{amount:0},other_amount:{amount:0},delivery_days:d,validation_status:"valid"})),errors:[]}});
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
const D="/tmp/t50/"; fs.mkdirSync(D,{recursive:true});
// server: names with letters open as orders; a picked shipment id wins; nothing found says so
const W=async(code,sid)=>{ const r=await worker.fetch(new Request("http://t.local/api/lookup?code="+encodeURIComponent(code)+(sid?"&sid="+sid:""),{headers:{"x-pack-pin":"1234"}}),env,{waitUntil(){}}); return [r.status, await r.json()]; };
let [st,r]=await W("MANUAL-FOX-DASHER-OF"); ok(st===200 && r.kind==="order" && r.selected==="se-563327546","typed manual order name opens it ("+st+")");
[st,r]=await W("manual-fox-dasher-of"); ok(st===200 && r.selected==="se-563327546","lower case works too");
[st,r]=await W("MANUAL-FOX-DASHER-OF","se-563327546"); ok(st===200 && r.selected==="se-563327546","picked from the list: exact shipment");
[st,r]=await W("4241","se-1003"); ok(st===200 && r.selected==="se-1003","numbered order still opens");
[st,r]=await W("4240","se-1002"); ok(st===200 && r.selected==="se-1002","picked numbered order with two boxes opens the exact box");
const sh=await worker.fetch(new Request("http://t.local/api/queue",{headers:{"x-pack-pin":"1234"}}),env,{waitUntil(){}}).then(r=>r.json()); ok(sh.shipments.some(x=>x.number==="MANUAL-KIMBALL"),"no-SKU order is in the open orders list");
[st,r]=await W("NOPE-XYZ"); ok(st===404 && r.error==="not_found","unknown name: not found ("+st+")");
const pg=await page({width:1500,height:1100});
await pg.evaluate(()=>$("tabBatch").click()); await pg.waitForTimeout(800);
// a normal order first, so its payment panel is up
await pg.evaluate(()=>openDrawer(Q.list.find(x=>x.shipment_id==="se-1003"))); await pg.waitForTimeout(1500);
ok(/Jo Smith/i.test(await pg.locator("#orderView").innerText()),"order 4241 open");
// now the manual order from the list
await pg.evaluate(()=>openDrawer(Q.list.find(x=>x.shipment_id==="se-563327546"))); await pg.waitForTimeout(1800);
const ov=await pg.locator("#orderView").innerText();
ok(/MANUAL-FOX-DASHER-OF/.test(ov) && /Dasher/i.test(ov) && !/No ShipStation label|Nothing in ShipStation/.test(ov),"manual order opens with its item: "+ov.replace(/\n/g," | ").slice(0,200));
ok(await pg.evaluate(()=>!!SH && SH.sid==="se-563327546" && !!$("shipView").querySelector(".card.ship")),"ship section shown");
ok(/box/i.test(await pg.locator("#shipView").innerText()) && await pg.locator("#shipView .boxes, #shipView select, #shipView button:has-text(\"box\")").count()>0,"box picker shown");
await pg.evaluate(()=>{ SH.oz=200; SH.box={name:"12x12x6",l:12,w:12,h:6}; renderShip(); }); await pg.evaluate(()=>shipRates()); await pg.waitForTimeout(1200);
ok(await pg.locator("#shipView .rate").count()>0,"rates come back for the manual order");
// Buy label is not blocked by the unscanned "check by eye" line, and the label is bought
const buy=async()=>pg.evaluate(async()=>{ let res=null; const o=window.fetch; window.fetch=async(u,i)=>{ const r=await o(u,i); if(String(u).includes("/api/ship/buy")) res=await r.clone().json().catch(()=>null); return r; };
  SH.sel=SH.rates[0].rate_id; renderShip(); const b=[...document.querySelectorAll("#shipView button")].find(x=>/^Buy/i.test(x.textContent.trim())); if(!b){ window.fetch=o; return {err:"no buy button"}; }
  b.click(); for(let k=0;k<30 && !res;k++) await new Promise(r=>setTimeout(r,100)); await new Promise(r=>setTimeout(r,300)); const out={res, label:!!(SH&&SH.label), err:SH&&SH.err}; for(let k=0;k<30 && SH && SH.busy;k++) await new Promise(r=>setTimeout(r,100)); window.fetch=o; return out; });
let br=await buy(); console.log("BUY", JSON.stringify(br).slice(0,300));
ok(br.res && br.res.ok && br.res.label_id && br.res.tracking && br.label && BOUGHT.includes("se-563327546"),"label bought for the manual order (label id + tracking)");
await pg.waitForTimeout(800);
const oi=await pg.locator("#orderInfo").innerText();
ok(!/Jo Smith|catlin/i.test(oi) && /482\.23|Dasher/.test(oi),"payment panel is the manual order's, not the last one's: "+oi.replace(/\n/g," | ").slice(0,200));
await pg.setViewportSize({width:1500,height:2400}); await pg.screenshot({path:D+"manual.png"}); await pg.setViewportSize({width:1500,height:1100});
// item with no SKU still listed, box + ship still there
await pg.evaluate(()=>openDrawer(Q.list.find(x=>x.shipment_id==="se-563327547"))); await pg.waitForTimeout(1800);
ok(/Hand-made adapter/.test(await pg.locator("#orderView").innerText()) && await pg.evaluate(()=>!!SH && SH.sid==="se-563327547" && !!$("shipView").querySelector(".card.ship")),"no-SKU item listed and ship section shown");
await pg.evaluate(()=>{ SH.oz=20; SH.box={name:"8x8x6",l:8,w:8,h:6}; renderShip(); }); await pg.evaluate(()=>shipRates()); await pg.waitForTimeout(1200);
br=await buy(); console.log("BUY2", JSON.stringify(br).slice(0,300));
ok(br.res && br.res.ok && br.res.label_id && br.res.tracking && BOUGHT.includes("se-563327547"),"label bought for the no-SKU order");
// a failed lookup clears the last order and its payment panel
await pg.evaluate(()=>{ $("orderInput").value="NOPE-XYZ"; loadOrder(); }); await pg.waitForTimeout(1500);
ok(/Nothing in ShipStation matches NOPE-XYZ/.test(await pg.locator("#orderView").innerText()),"not-found message names the code");
ok(await pg.evaluate(()=>order===null && SH===null && (!$("orderInfo") || $("orderInfo").hidden || !$("orderInfo").innerText.trim())),"old order and payment panel cleared");
// typed name loads
await pg.evaluate(()=>{ $("orderInput").value="MANUAL-FOX-DASHER-OF"; loadOrder(); }); await pg.waitForTimeout(1800);
ok(await pg.evaluate(()=>order && order.sid==="se-563327546" && !!SH),"typed manual name loads with ship section");
await b.close(); ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
