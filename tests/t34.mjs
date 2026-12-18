import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",RESEND_API_KEY:"re_test",PACK_KV};
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("squarespace.com")) return J({result:[],inventory:[],products:[],pagination:{hasNextPage:false}});
  if(u.includes("shipstation")) return J({shipments:[],orders:[],labels:[],total:0,pages:0});
  return J({},404); };
const errs=[]; let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const b=await chromium.launch();
async function page(vp){
  const pg=await b.newPage({viewport:vp, deviceScaleFactor:2});
  pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
    if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")});
    if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(()=>{ localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Lauren"})); });
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2000);
  return pg;
}
const pg=await page({width:1600,height:1000});
const mk=(id,sku,name,dims,oz)=>({id, number:"4227", to:"Jeffrey Shelby", status:"pending", service:"ups_ground_saver",
  items:[{sku, name, qty:1, options:[], price:0}], packages:[{dims:{length:dims[0],width:dims[1],height:dims[2],unit:"inch"}, weight:{value:oz,unit:"ounce"}, name:"Package"}]});
const res={kind:"order", shipments:[mk("se-1","SQ8490773","A&D FX-123",[12,15,10],160), mk("se-2","MS-KIT-ULT","Meehl Solutions Trickler Ultimate Kit",[8,8,6],56), mk("se-3","MS-TRK","Meehl Solutions Trickler",[12,12,6],80)]};
await pg.evaluate(r=>{ window.__res=r; },res);
async function open(sid){ await pg.evaluate(s=>{ if(BT.view!=="list") BT.view="list"; $("tabPick").click(); openShipment(window.__res,s); },sid); await pg.waitForTimeout(500);
  return pg.evaluate(()=>({rows:order.rows.map(r=>({any:r.any,label:r.label,need:r.need,unknown:!!r.unknown})), box:SH&&SH.box&&SH.box.name, dims:SH&&SH.box&&[SH.box.l,SH.box.w,SH.box.h], call:[...document.querySelectorAll("#orderView .boxcall")].map(b=>b.innerText.replace(/\s+/g," "))})); }
let s=await open("se-2"); console.log(JSON.stringify(s));
ok(s.rows.length===1 && s.rows[0].any.includes("MS-KIT-ULT") && s.rows[0].any.includes("MS-PK-ULT") && !s.rows[0].unknown,"kit shipment is one scannable row");
ok(s.box==="Kit / small box","kit box auto-assigned: "+s.box);
ok(/Kit \/ small box/.test(s.call.join()),"box callout from packing setup");
await pg.fill("#scanInput","MS-KIT-ULT"); await pg.press("#scanInput","Enter"); await pg.waitForTimeout(300);
console.log("FB",await pg.evaluate(()=>document.getElementById("fb").innerText+" | "+JSON.stringify(order.rows[0])));ok(await pg.evaluate(()=>order.rows[0].got===1),"scanning MS-KIT-ULT completes the kit box");
await pg.screenshot({path:"/mnt/project-files/pack-station/nav-proposal/kit-4227.png"});
s=await open("se-2"); await pg.fill("#scanInput","MS-TRK-ULT"); await pg.press("#scanInput","Enter"); await pg.waitForTimeout(300);
ok(await pg.evaluate(()=>order.rows[0].got===1),"kit shelf label MS-TRK-ULT also counts");
s=await open("se-3"); ok(s.box==="Trickler box" && s.rows.length===1,"trickler box: "+s.box);
s=await open("se-1"); ok(s.box==="FX-123 box","scale box: "+s.box+" rows "+JSON.stringify(s.rows));
ok(errs.length===0,"no page errors ("+errs.length+")"); console.log("FAILS",fails);
await b.close();
