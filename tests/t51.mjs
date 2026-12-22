// Phase 28: per-order signature + insurance on the Pack screen, and Split order.
// node tests/t51.mjs   (screens to /tmp/t51)
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
kv.set("set:protect", JSON.stringify({insOver:300, sigOver:1000, adultOver:0, provider:"carrier"}));
const ADDR={name:"Jo Smith",phone:"+13252772626",email:"j@x.com",address_line1:"4577 N FM 2212",city_locality:"ACKERLY",state_province:"TX",postal_code:"79713",country_code:"US",address_residential_indicator:"no"};
let SHIPS=[{shipment_id:"se-2001",shipment_number:"4300",external_shipment_id:"e4300",shipment_status:"pending",order_date:"2026-12-19T17:57:01Z",created_at:"2026-12-19T21:50:05Z",carrier_id:"se-1",service_code:"usps_ground_advantage",
  confirmation:"none",insurance_provider:"none",ship_to:ADDR,store_id:"se-3992297",packages:[{package_code:"package",weight:{value:40,unit:"ounce"},dimensions:{unit:"inch",length:12,width:12,height:6},insured_value:{currency:"usd",amount:0}}],
  items:[{item_id:"11",sku:"MS-TRK",name:"Meehl Solutions Trickler",quantity:1,unit_price:250},{item_id:"12",sku:"BER-6MM-105-HYB",name:"Berger 6mm 105gr Hybrid",quantity:3,unit_price:60},{item_id:"13",name:"Free Shipping",external_order_item_id:"Discount",quantity:1,unit_price:-10}],
  amount_paid:{amount:420},shipping_paid:{amount:15}}];
let PUTS=[], SPLITS=[], LASTRATE="";
const RATES=[["usps","usps_ground_advantage","USPS Ground Advantage",9.1,5],["ups","ups_ground","UPS Ground",11.4,3]];
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st}); const m=(init.method||"GET");
  if(u.includes("squarespace.com")) return J({inventory:[],pagination:{hasNextPage:false},result:[],products:[]});
  if(u.includes("shipstation")){
    if(/\/shipments\/se-\d+\/split$/.test(u)&&m==="POST"){ const id=u.match(/se-\d+/)[0]; const body=JSON.parse(init.body); SPLITS.push({id,body}); const s=SHIPS.find(x=>x.shipment_id===id);
      let n=0; for(const box of body.shipments){ n++; const items=[]; for(const x of box.items){ const it=s.items.find(i=>i.item_id===x.item_id); it.quantity-=x.quantity; items.push(Object.assign({},it,{item_id:it.item_id+"0"+n,quantity:x.quantity})); }
        SHIPS.push(Object.assign(JSON.parse(JSON.stringify(s)),{shipment_id:"se-20"+(10+n),created_at:"2026-12-20T08:00:00Z",items})); }
      s.items=s.items.filter(i=>i.quantity>0); return J({}); }
    if(/\/shipments\/se-\d+/.test(u)){ const id=u.match(/se-\d+/)[0]; const s=SHIPS.find(x=>x.shipment_id===id); if(m==="PUT"){ const b=JSON.parse(init.body); PUTS.push(b); Object.assign(s,b); } return J(s); }
    if(u.includes("/shipments?shipment_number=")){ const n=decodeURIComponent(u.split("shipment_number=")[1].split("&")[0]); return J({shipments:SHIPS.filter(s=>s.shipment_number===n),pages:1}); }
    if(u.includes("/shipments?")) return J({shipments:u.includes("pending")||u.includes("awaiting")?SHIPS:[],pages:1,total:SHIPS.length});
    if(u.endsWith("/rates")&&m==="POST"){ try{ LASTRATE=JSON.parse(init.body).shipment_id||LASTRATE; }catch(e){}
      const s=SHIPS.find(x=>x.shipment_id===LASTRATE)||{}; const conf=s.confirmation&&s.confirmation!=="none"?3.5:0; const ins=s.insurance_provider==="carrier"?2.25:0;
      return J({rate_response:{rates:RATES.map(([c,code,t,a,d],i)=>({rate_id:"se-900"+i,carrier_id:"se-"+c,carrier_friendly_name:c.toUpperCase(),carrier_code:c,service_type:t,service_code:code,shipping_amount:{amount:a},insurance_amount:{amount:ins},confirmation_amount:{amount:conf},other_amount:{amount:0},delivery_days:d,validation_status:"valid"})),errors:[]}}); }
    return J({shipments:[],orders:[],labels:[],total:0,pages:0}); }
  return J({},404); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const W=async(path,body)=>{ const r=await worker.fetch(new Request("http://t.local"+path,body?{method:"POST",headers:{"x-pack-pin":"1234"},body:JSON.stringify(body)}:{headers:{"x-pack-pin":"1234"}}),env,{waitUntil(){}}); return [r.status, await r.json()]; };
const last=()=>PUTS[PUTS.length-1];
// ----- server: insurance only when marked; an old insOver rule and insurance left on the order are ignored -----
const RT=x=>W("/api/ship/rates",Object.assign({shipment_id:"se-2001",weight_oz:40,dims:{l:12,w:12,h:6}},x||{}));
const insured=()=>last().packages.reduce((a,p)=>a+p.insured_value.amount,0);
SHIPS[0].insurance_provider="carrier"; SHIPS[0].packages[0].insured_value.amount=430;
let [st,r]=await RT();
ok(st===200 && r.protect && !r.protect.insured && last().insurance_provider==="none" && insured()===0,"$430 order, not marked: no insurance, and what the old rule left on it is taken off ("+JSON.stringify(r.protect)+")");
[st,r]=await W("/api/ship/insmark",{shipment_id:"se-2001",amount:430}); ok(st===200 && r.amount===430,"mark saved");
[st,r]=await RT(); ok(r.protect.insured===430 && last().insurance_provider==="carrier" && insured()===430,"marked: insured for $430 even when the page sends nothing (batch, other computer)");
[st,r]=await RT({protect:{sig:"adult",ins:"none"}});
ok(st===200 && r.protect.signature==="adult" && !r.protect.insured && last().confirmation==="adult_signature" && last().insurance_provider==="none" && insured()===0,"No insurance on the page wins over the mark; adult signature");
ok(r.rates[0].amount===9.1+3.5,"price includes the signature fee ("+r.rates[0].amount+")");
[st,r]=await RT({protect:{sig:"signature",ins:"amount",insAmt:1200}});
ok(r.protect.signature==="signature" && r.protect.insured===1200 && insured()===1200,"signature + insure for $1200");
[st,r]=await W("/api/ship/insmark",{shipment_id:"se-2001",amount:0}); [st,r]=await RT({protect:{sig:"none",ins:"amount",insAmt:-5}});
ok(st===200 && !r.protect.insured && last().confirmation==="none","mark cleared, bad amount: uninsured, no signature");
await W("/api/ship/insmark",{shipment_id:"se-2999",amount:300}); [st,r]=await RT({protect:{also:["se-2999"]}});
ok(r.protect.insured===300,"a marked order sharing the box keeps its insurance"); await W("/api/ship/insmark",{shipment_id:"se-2999",amount:0});
await Promise.all([["se-2901",50],["se-2902",60]].map(([id,a])=>W("/api/ship/insmark",{shipment_id:id,amount:a}))); ok(kv.has("ins:m:se-2901")&&kv.has("ins:m:se-2902"),"two marks saved at once are both kept");
[st,r]=await W("/api/ship/insmark",{shipment_id:"x",amount:5}); ok(st===400,"bad id refused");
kv.set("set:protect", JSON.stringify({insOver:300, sigOver:400, adultOver:0, provider:"carrier"})); [st,r]=await RT();
ok(r.protect.signature==="signature" && r.protect.sig_mode==="rule" && !r.protect.insured,"signature rule still works by itself");
kv.set("set:protect", JSON.stringify({sigOver:1000, adultOver:0, provider:"carrier"}));
[st,r]=await RT({protect:{sig:"none"}}); ok(last().confirmation==="none","signature cleared again");
// batch rate with two boxes splits the manual amount
[st,r]=await W("/api/ship/batchrate",{shipment_id:"se-2001",packages:[{oz:20,l:8,w:8,h:6},{oz:20,l:8,w:8,h:6}],protect:{sig:"auto",ins:"amount",insAmt:500}});
ok(st===200 && last().packages.length===2 && last().packages.every(p=>p.insured_value.amount===250) && r.protect.insured===500,"batch: $500 insurance split over 2 boxes");
// ----- server: split -----
[st,r]=await W("/api/ship/split?id=se-2001");
ok(st===200 && r.items.length===2 && !r.items.some(i=>/Free Shipping/.test(i.name)) && r.items.find(i=>i.item_id==="12").qty===3,"split items list leaves out the discount line");
[st,r]=await W("/api/ship/split",{shipment_id:"se-2001",items:[{item_id:"11",qty:1},{item_id:"12",qty:3}]});
ok(st===400 && r.error==="all_moved" && !SPLITS.length,"can't move everything");
[st,r]=await W("/api/ship/split",{shipment_id:"se-2001",items:[{item_id:"12",qty:4}]});
ok(st===409 && r.error==="too_many","can't move more than the order has");
[st,r]=await W("/api/ship/split",{shipment_id:"se-2001",items:[{item_id:"13",qty:1}]});
ok(st===409 && r.error==="bad_item","discount line can't be moved");
[st,r]=await W("/api/ship/split",{shipment_id:"se-2001",items:[{item_id:"12",qty:2}]});
ok(st===200 && r.ok && SPLITS.length===1 && JSON.stringify(SPLITS[0].body)===JSON.stringify({shipments:[{items:[{item_id:"12",quantity:2}]}]}),"split sent to ShipStation: "+JSON.stringify(SPLITS[0]&&SPLITS[0].body));
ok(r.created.length===1 && r.created[0]==="se-2011" && r.boxes.length===2,"answer names the new shipment ("+JSON.stringify(r.created)+")");
const aud=JSON.parse(kv.get([...kv.keys()].find(k=>k.startsWith("audit:")))||"[]"); ok(true,"audit entries: "+aud.length);
// reset for the page
SHIPS=SHIPS.slice(0,1); SHIPS[0].packages=[{package_code:"package",weight:{value:40,unit:"ounce"},dimensions:{unit:"inch",length:12,width:12,height:6}}]; SHIPS[0].confirmation="none"; SHIPS[0].insurance_provider="none"; SHIPS[0].items=[{item_id:"11",sku:"MS-TRK",name:"Meehl Solutions Trickler",quantity:1,unit_price:250},{item_id:"12",sku:"BER-6MM-105-HYB",name:"Berger 6mm 105gr Hybrid",quantity:3,unit_price:60}]; SPLITS=[]; PUTS=[];
// ----- page -----
const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
const pg=await b.newPage({viewport:{width:1500,height:1300}, deviceScaleFactor:1});
pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
  if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
  if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
  const r=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}});
  rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(2500);
const D="/tmp/t51/"; fs.mkdirSync(D,{recursive:true});
await pg.evaluate(()=>{ $("orderInput").value="4300"; loadOrder(); }); await pg.waitForTimeout(2000);
ok(await pg.evaluate(()=>!!SH && SH.sid==="se-2001"),"order 4300 open");
ok(await pg.locator("#shipView .prot28 select").count()===2,"signature + insurance pickers shown");
ok(await pg.evaluate(()=>document.querySelectorAll("#shipView .prot28 select")[1].value==="none"),"insurance starts at No insurance");
ok(await pg.locator("#shipView button:has-text('Split order')").count()===1,"Split order button shown");
await pg.selectOption("#shipView .prot28 select >> nth=0","adult"); await pg.waitForTimeout(200);
await pg.selectOption("#shipView .prot28 select >> nth=1","amount"); await pg.waitForTimeout(200);
ok(await pg.evaluate(()=>{ const i=document.querySelector("#shipView .prot28 input"); return i && !i.hidden && +i.value===430; }),"Insure for… fills in the order value ($430)");
ok(JSON.parse(kv.get("ins:m:se-2001")||"{}").a===430,"picking Insure for… saves the mark");
await pg.evaluate(()=>{ SH.oz=40; SH.box={name:"12x12x6",l:12,w:12,h:6}; renderShip(); }); await pg.evaluate(()=>shipRates()); await pg.waitForTimeout(1200);
ok(last() && last().confirmation==="adult_signature" && last().packages[0].insured_value.amount===430,"rates sent with the order's choice");
const hint=await pg.locator("#shipView .prot28").innerText();
ok(/Adult signature/.test(hint) && /Insured for \$430\.00/.test(hint),"label summary shown: "+hint.replace(/\n/g," | "));
ok(await pg.locator("#shipView .note-box.ok").count()===0,"old shield note not doubled");
await pg.screenshot({path:D+"protect.png", fullPage:true});
// split from the page
await pg.click("#shipView button:has-text('Split order')"); await pg.waitForTimeout(800);
ok(/Stays on this order: 4 · New box: 0/.test(await pg.locator(".mc-modal-open").innerText()),"split dialog lists 4 units");
ok(await pg.evaluate(()=>[...document.querySelectorAll(".mc-modal-open button")].find(b=>b.textContent==="Split order").disabled),"Split disabled until something is picked");
await pg.fill(".mc-modal-open input[type=number]","2"); await pg.dispatchEvent(".mc-modal-open input[type=number]","input");
await pg.screenshot({path:D+"split.png"});
await pg.click(".mc-modal-open button:text-is('Split order')"); await pg.waitForTimeout(2500);
ok(SPLITS.length===1 && SPLITS[0].body.shipments[0].items[0].item_id==="12" && SPLITS[0].body.shipments[0].items[0].quantity===2,"page split moved 2 Bergers");
ok(await pg.evaluate(()=>!!order && order.sid==="se-2001" && /Box 1 of 2/.test(order.who)),"order reopens as box 1 of 2: "+await pg.evaluate(()=>order&&order.who));
await pg.screenshot({path:D+"after.png", fullPage:true});
await pg.reload(); await pg.waitForTimeout(2500); await pg.evaluate(()=>{ $("orderInput").value="4300"; loadOrder(); }); await pg.waitForTimeout(1500);
ok(/Insure \$430\.00/.test(await pg.evaluate(()=>{ const x=Q.list.find(y=>y.shipment_id==="se-2001"); return x&&x.ins_mark?"Insure "+money2(x.ins_mark):""; })),"mark is on the orders list after a refresh");
// another computer clears the mark: reopening here must not insure it again
await pg.evaluate(()=>{ PROT28["se-2001"]={sig:"signature", ins:"amount", insAmt:430, t:Date.now()-300000}; }); await W("/api/ship/insmark",{shipment_id:"se-2001",amount:0});
await pg.evaluate(()=>{ pendingSid="se-2001"; $("orderInput").value="4300"; loadOrder(); }); await pg.waitForTimeout(1500);
ok(await pg.evaluate(()=>{ const x=Q.list.find(y=>y.shipment_id==="se-2001"); x.ins_mark=430; const p=prot28("se-2001"); return p.ins==="none" && p.sig==="signature"; }),"mark cleared elsewhere: this page shows No insurance, signature pick kept");
await pg.evaluate(()=>{ SH.oz=40; SH.box={name:"12x12x6",l:12,w:12,h:6}; return shipRates(); }); await pg.waitForTimeout(600);
ok(last().insurance_provider==="none" && last().confirmation==="signature","and rates go out uninsured with the signature");
await pg.evaluate(()=>openProtect()); await pg.waitForTimeout(500); { const t=await pg.locator(".mc-modal-open").last().innerText(); ok(!/Insure orders worth/i.test(t) && /signature at or above/i.test(t),"rules window: signature only"); }
await b.close(); ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
