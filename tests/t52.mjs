// Phase 31: Refresh / F9 asks ShipStation (v1 refreshstore) to pull new Squarespace orders, at most once a minute.
// node tests/t52.mjs
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright"); const fs=require("fs");
const worker=(await import(process.cwd()+"/dist/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith((o&&o.prefix)||"")).map(name=>({name})),list_complete:true}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
let PULLS=[], PULLSTATUS=200, QUEUE=0;
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=(o,st=200)=>new Response(JSON.stringify(o),{status:st});
  if(u.includes("ssapi.shipstation.com/stores/refreshstore")){ PULLS.push({auth:(init.headers||{}).authorization, method:init.method}); return J(PULLSTATUS===200?{success:true,message:"A store refresh has been initiated."}:{message:"Unauthorized"},PULLSTATUS); }
  if(u.includes("squarespace.com")) return J({inventory:[],pagination:{hasNextPage:false},result:[],products:[]});
  if(u.includes("shipstation")){ if(u.includes("/shipments?")&&u.includes("pending")) QUEUE++; return J({shipments:[],orders:[],labels:[],total:0,pages:0}); }
  return J({},404); };
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const W=async(path,body,pin="1234")=>{ const r=await worker.fetch(new Request("http://t.local"+path,body?{method:"POST",headers:{"x-pack-pin":pin},body:JSON.stringify(body)}:{headers:{"x-pack-pin":pin}}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>null)]; };
// ----- server -----
let [st,r]=await W("/api/ss/pull",{},"9999"); ok(st===401,"wrong PIN refused");
[st,r]=await W("/api/ss/pull",{}); ok(st===200 && r.error==="no_v1_key" && !PULLS.length,"no v1 key: says so, calls nothing");
env.SHIPSTATION_V1_KEY="kk"; env.SHIPSTATION_V1_SECRET="ss";
PULLSTATUS=401; [st,r]=await W("/api/ss/pull",{}); ok(r.error==="bad_v1_key" && PULLS.length===1,"bad v1 key reported");
ok(!JSON.parse(kv.get("sspull1")||"{}").t,"failed pull doesn't start the 1-minute wait");
PULLSTATUS=200; [st,r]=await W("/api/ss/pull",{}); ok(r.ok && r.started && PULLS.length===2,"pull started");
ok(PULLS[1].method==="POST" && PULLS[1].auth==="Basic "+Buffer.from("kk:ss").toString("base64"),"v1 Basic auth with key:secret");
[st,r]=await W("/api/ss/pull",{}); ok(r.ok && r.skipped && PULLS.length===2,"second press within a minute doesn't call ShipStation again");
{ const rr=await worker.fetch(new Request("http://t.local/api/ss/pull",{method:"PUT",headers:{"x-pack-pin":"1234"}}),env,{waitUntil(){}}); ok(rr.status===405 && PULLS.length===2,"PUT refused, no pull"); }
[st,r]=await W("/api/ss/pull"); ok(r.configured && r.last>0,"GET gives last pull time");
// ----- page -----
kv.delete("sspull1");
const b=await chromium.launch(); const errs=[];
const ck=(await worker.fetch(new Request("http://t.local/login",{method:"POST",body:JSON.stringify({pin:"1234"})}),env)).headers.get("set-cookie").split(";")[0];
const pg=await b.newPage({viewport:{width:1500,height:1000}, deviceScaleFactor:1});
pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
  if(!u.startsWith("http://t.local")) return rt.fulfill({contentType:"application/javascript",body:""});
  const r=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}});
  rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","1234"); localStorage.setItem("mcCfg",JSON.stringify({who:"Owner"})); });
await pg.goto("http://t.local/"); await pg.waitForTimeout(2500);
ok(PULLS.length===2,"opening the page doesn't pull");
const q0=QUEUE; await pg.click("#batchView button:text-is('Refresh')"); await pg.waitForTimeout(1200);
ok(PULLS.length===3 && QUEUE>q0,"Refresh pulls from the stores and reloads the list");
ok(/Asked ShipStation for new Squarespace orders just now/.test(await pg.locator("#batchView").innerText()),"queue shows when it last asked");
await pg.evaluate(()=>loadQueue()); await pg.waitForTimeout(600); ok(PULLS.length===3,"auto reload doesn't pull");
await pg.evaluate(()=>{ const b=document.createElement("button"); b.textContent="Refresh"; b.id="otherRf"; document.body.append(b); }); kv.delete("sspull1");
await pg.click("#otherRf"); await pg.evaluate(()=>loadQueue()); await pg.waitForTimeout(600); ok(PULLS.length===3,"another Refresh button followed by a timed reload doesn't pull");
kv.delete("sspull1"); await pg.keyboard.press("F9"); await pg.waitForTimeout(1200); ok(PULLS.length===4,"F9 pulls too");
await pg.screenshot({path:"/tmp/t52.png"});
await b.close(); ok(!errs.length,"no page errors"); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
