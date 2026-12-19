// Phase 19: order payment details
import { createRequire } from "module"; const { chromium } = createRequire(import.meta.url)("playwright");
const mod=await import("../dist/_worker.js"); const worker=mod.default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const CV=process.argv[2]||2;
kv.set("cust:meta",JSON.stringify({v:+CV||CV,months:["2026-11","2026-12"],ss:{done:true},sq:{done:true}}));
kv.set("cust:m:2026-12",'ss:se-9\t{"src":"ss","n":"4321"}\nsq:abc123\t{"src":"web","n":"4321","d":"2026-12-10"}');
const SS={shipment_id:"se-1",shipment_number:"4321",shipment_status:"pending",order_date:"2026-12-10T15:00:00Z",amount_paid:{amount:212.4,currency:"usd"},shipping_paid:{amount:15,currency:"usd"},tax_paid:{amount:12.4,currency:"usd"},
  items:[{sku:"MS-TRK",name:"Meehl Solutions Trickler",quantity:1,unit_price:200},{sku:"MS-TRK-CVR",name:"Dust cover",quantity:1,unit_price:0}],ship_to:{name:"Jo Smith",email:"jo@x.com",phone:"555"}};
const SQ={id:"abc123",orderNumber:"4321",createdOn:"2026-12-10T15:00:00Z",customerEmail:"jo@x.com",fulfillmentStatus:"PENDING",channelName:"Online store",
  subtotal:{value:"200.00",currency:"USD"},shippingTotal:{value:"15.00"},discountTotal:{value:"20.00"},taxTotal:{value:"12.40"},refundedTotal:{value:"5.00"},grandTotal:{value:"207.40",currency:"USD"},
  lineItems:[{sku:"MS-TRK",productName:"Meehl Solutions Trickler",quantity:1,unitPricePaid:{value:"200.00"},variantOptions:[{optionName:"Color",value:"Black"}],customizations:[{label:"Engraving",value:"JS"}]}],
  discountLines:[{name:"Holiday",promoCode:"XMAS10",amount:{value:"20.00"}}],shippingLines:[{method:"UPS Ground",amount:{value:"15.00"}}],
  billingAddress:{firstName:"Jo",lastName:"Smith",address1:"1 Main",city:"Reno",state:"NV",postalCode:"89501",countryCode:"US",phone:"555-1212"}};
let sqCalls=0;
globalThis.fetch=async(u)=>{ u=String(u);
  if(u.includes("/shipments/se-1")) return new Response(JSON.stringify(SS));
  if(u.includes("/commerce/orders/abc123")){ sqCalls++; return new Response(JSON.stringify(SQ)); }
  return new Response(JSON.stringify({shipments:[],result:[],inventory:[],pagination:{}}),{status:200}); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
async function W(path,pin){ const r=await worker.fetch(new Request("http://t.local"+path,{headers:{"x-pack-pin":pin||"1234"}}),env); return [r.status, await r.json()]; }
let [st,r]=await W("/api/x/pay?sid=se-1","9999"); ok(st===401,"needs a PIN");
[st,r]=await W("/api/x/pay?sid=se-1&n=4321"); ok(st===200&&r.ss&&r.ss.amount_paid===212.4&&r.ss.items_total===200,"ShipStation money "+JSON.stringify(r.ss&&{a:r.ss.amount_paid,i:r.ss.items_total}));
ok(r.sq&&r.sq.total===207.4&&r.sq.discounts[0].code==="XMAS10"&&r.sq.refunded===5&&r.sq.lines[0].opts.length===2,"Squarespace order found via index: "+JSON.stringify(r.sq&&r.sq.total)+" "+r.sqErr);
ok(kv.get("pay:sq:4321")==="abc123","Squarespace id cached");
[st,r]=await W("/api/x/pay?sid=se-1&n=M1218"); ok(!r.sq&&r.ss,"manual order: ShipStation only");
// browser
const b=await chromium.launch(); let pg=await (await b.newContext({viewport:{width:1400,height:1000}})).newPage(); const errs=[]; pg.on("pageerror",e=>errs.push(e.message));
await pg.context().route("**/*", async rt=>{ const q=rt.request(), u=q.url(); if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
  const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
  rt.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); localStorage.setItem("nav15","0"); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(2000);
const ran=await pg.evaluate(()=>{ try{ setMode("pick"); order.example=false; order.sid="se-1"; order.number="4321"; renderOrder(); return "ok"; }catch(e){ return "ERR "+e.message; } }); console.log(ran);
await pg.waitForTimeout(1500);
const txt=await pg.$eval("#orderView .py-box",e=>e.innerText).catch(e=>"none");
console.log(txt);
ok(/Paid \$207\.40 · \$5\.00 refunded/.test(txt)&&/XMAS10/.test(txt)&&/Order total\s*\$207\.40/.test(txt)&&/Refunded/.test(txt)&&/Engraving: JS/.test(txt)&&/Reno/.test(txt),"order card shows payment breakdown");
await pg.$eval("#orderView .py-box",e=>e.scrollIntoView()); await pg.screenshot({path:"/tmp/t40/desk.png",fullPage:false});
await pg.click(".py-h"); await pg.waitForTimeout(300); ok(!(await pg.$(".py-items")),"folds away");
await pg.click(".py-h"); await pg.waitForTimeout(300); ok(!!(await pg.$(".py-items")),"opens again");
const pg2=await (await b.newContext({viewport:{width:390,height:844},isMobile:true})).newPage(); pg2.on("pageerror",e=>errs.push(e.message));
await pg2.context().route("**/*", async rt=>{ const q=rt.request(), u=q.url(); if(!u.startsWith("http://t.local")) return rt.fulfill({body:""}); const res=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env); rt.fulfill({status:res.status,headers:Object.fromEntries(res.headers),body:Buffer.from(await res.arrayBuffer())}); });
await pg2.addInitScript(()=>{ localStorage.setItem("packPin","1234"); }); await pg2.goto("http://t.local/"); await pg2.waitForTimeout(2000);
await pg2.evaluate(()=>{ setMode("pick"); order.example=false; order.sid="se-1"; order.number="4321"; renderOrder(); }); await pg2.waitForTimeout(1200); const pgD=pg; pg=pg2; await pg.$eval("#orderView .py-box",e=>e.scrollIntoView()); await pg.screenshot({path:"/tmp/t40/phone.png"});
const ov=await pg.$eval(".py-box",e=>e.scrollWidth>e.clientWidth+1); ok(!ov,"no overflow on phone");
ok(!errs.length,"no page errors "+errs.join("; "));
console.log("FAILS",fails); await b.close();
