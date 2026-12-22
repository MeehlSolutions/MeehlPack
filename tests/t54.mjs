// Phase 34: unpaid international orders are gray with slashes, paid ones have a green edge, and unpaid ones still ship.
// node tests/t54.mjs [folder for screenshots]
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const mk=(n,name,cc,notes,hold)=>({shipment_id:"se-"+n,shipment_number:String(n),external_shipment_id:"e"+n,shipment_status:hold?"on_hold":"pending",hold_until_date:hold?"2027-12-31T00:00:00Z":null,internal_notes:notes,created_at:"2026-12-21T02:09:33Z",store_id:"se-1",
  ship_to:{name,address_line1:n+" Main",city_locality:"Town",state_province:"ST",postal_code:"48080",country_code:cc,phone:"5555555555"},packages:[{package_code:"package",weight:{value:80,unit:"ounce"},dimensions:{unit:"inch",length:12,width:12,height:6}}],
  items:[{item_id:n+"i",sku:"MS-TRK",name:"Trickler",quantity:1,unit_price:500}],amount_paid:{amount:500},shipping_paid:{amount:0},tax_paid:{amount:0}});
const SHIPS=[mk(9001,"US Buyer","US",""),mk(9002,"Paid Intl","AU","INTL INVOICE SENT 12/19 $90 #A\nINTL INVOICE PAID 12/20"),mk(9003,"Sent Held","AU","INTL INVOICE SENT 12/21 $93.34 #B",true),mk(9004,"Sent Not Held","GB","INTL INVOICE SENT 12/21 $33.37 #C"),mk(9005,"No Invoice","CA","")];
const RESTORED=[]; let heldDown=false;
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st}); let x;
  if(!u.includes("shipstation")) return J({inventory:[],pagination:{hasNextPage:false},result:[],products:[]});
  if((x=u.match(/\/shipments\/(se-\d+)\/restore$/))&&init.method==="PUT"){ const s=SHIPS.find(s=>s.shipment_id===x[1]); if(s.shipment_status!=="on_hold") return J({errors:[{message:"not held"}]},400); s.shipment_status="pending"; s.hold_until_date=null; RESTORED.push(x[1]); return J({}); }
  if(u.includes("tag=International%20Order")) return heldDown?J({},500):J({shipments:SHIPS.filter(s=>s.ship_to.country_code!=="US"),pages:1});
  if((x=u.match(/\/shipments\/(se-\d+)$/))) return J(SHIPS.find(s=>s.shipment_id===x[1])||{});
  if((x=u.match(/shipments\?shipment_number=(\d+)/))) return J({shipments:SHIPS.filter(s=>s.shipment_number===x[1]),pages:1});
  if((x=u.match(/shipment_status=(\w+)/))) return J({shipments:SHIPS.filter(s=>s.shipment_status===x[1]),pages:1});
  return J({shipments:[],labels:[],total:0,pages:0}); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const W=async(path,body)=>{ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":"1234"},body:body&&JSON.stringify(body)}),env,{waitUntil(){}}); return [r.status, await r.json()]; };
heldDown=true; let [st,r]=await W("/api/queue"); ok(st===200&&r.shipments.length===4,"held lookup down: the rest of the list still loads"); heldDown=false;
[st,r]=await W("/api/ship/release",{shipment_id:"se-9001"}); ok(st===200&&!RESTORED.length,"release on an order that isn't held does nothing");
SHIPS[0].shipment_status="on_hold"; [st,r]=await W("/api/ship/release",{shipment_id:"se-9001"}); ok(st===409&&!RESTORED.length,"release refuses a held US order"); SHIPS[0].shipment_status="pending";
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
const b=await chromium.launch(), errs=[], dir=process.argv[2];
for(const [name,vp,dark] of [["desktop",{width:1600,height:900}],["dark",{width:1600,height:900},true],["phone",{width:400,height:900}]]){
  const pg=await b.newPage({viewport:vp,deviceScaleFactor:dir?2:1,colorScheme:dark?"dark":"light"}); pg.on("pageerror",e=>errs.push(e.message));
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url(); if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}});
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2000);
  const look=sel=>pg.evaluate(sel=>Object.fromEntries([...document.querySelectorAll(sel)].map(r=>{ const s=getComputedStyle(r), n=(r.textContent.match(/900\d/)||[])[0]; return [n,(s.backgroundImage.includes("repeating")?"slash":s.boxShadow.includes("inset")?"green":"plain")+(s.backgroundImage.includes("repeating")?"/"+s.opacity:"")]; })),sel);
  const good=L=>L[9001]==="plain"&&L[9002]==="green"&&L[9003]==="slash/1"&&L[9004]==="slash/1"&&L[9005]==="slash/1";
  let L=await look("#queueCol .qrow, .qrow"); ok(good(L),name+" waiting list "+JSON.stringify(L));
  await pg.evaluate(()=>setMode("batch")); await pg.waitForTimeout(900);
  L=await look(".g-row:not(.g-h)"); ok(good(L),name+" orders grid "+JSON.stringify(L));
  if(name==="desktop") ok(/On hold$/.test(await pg.locator('.g-row[data-sid="se-9003"]').innerText())&&!/Already has a label/.test(await pg.locator(".g-scroll").innerText()),"held row says On hold, not Already has a label");
  if(dir) await pg.screenshot({path:dir+"/"+name+".png"});
  if(name==="desktop") for(const n of ["9003","9004"]){
    await pg.evaluate(n=>openDrawer(Q.list.find(x=>x.number===n)),n); await pg.waitForTimeout(1200);
    const any=pg.locator("button",{hasText:"Ship it anyway"}), c=await any.count(); ok(c===(n==="9003"?1:0),"#"+n+(n==="9003"?" held: one Ship it anyway button":" not held: no button to get past"));
    ok(/invoice sent 12\/21/.test(await pg.locator("body").innerText()),"#"+n+" says the invoice isn't paid"); if(c) await any.first().click(); await pg.waitForTimeout(700);
    const e=await pg.evaluate(()=>{ const x=[...document.querySelectorAll("#shipView button")].find(b=>/^Get rates/.test(b.textContent.trim())); return x?!x.disabled:null; });
    ok(e===true,"#"+n+" unpaid: Get rates is usable ("+e+")"); await pg.evaluate(()=>closeDrawer()); await pg.waitForTimeout(300); }
  if(name==="desktop"){ ok(RESTORED.join()==="se-9003","only the held order was taken off hold: "+RESTORED); Object.assign(SHIPS[2],{shipment_status:"on_hold",hold_until_date:"2027-12-31T00:00:00Z"}); await pg.evaluate(()=>loadQueue()); await pg.waitForTimeout(700); }
  await pg.evaluate(()=>{ store.set("gridOld","1"); renderBoard(); }); L=await look(".bt-table .bt-row:not(.bt-h)"); ok(good(L),name+" old list "+JSON.stringify(L));
  await pg.close(); }
await b.close(); ok(!errs.length,"no page errors "+errs.join("; ")); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
