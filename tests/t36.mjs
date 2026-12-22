import { createRequire } from "module"; const require=createRequire("/node-tools/node_modules/");
const { chromium } = require("playwright"); const fs=require("fs");
const mod=await import("/mnt/project-files/pack-station/_worker.js?"+Date.now()); const worker=mod.default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){kv.delete(k);}, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const pqm=new Map(), pq=new mod.PrintQueue({storage:{ async get(k){ return pqm.get(k); }, async put(k,v){ pqm.set(k,structuredClone(v)); }, async getAlarm(){ return 1; }, async setAlarm(){} }}); // counts wrong PINs
const PRINTQ={ idFromName:n=>n, get:()=>({ fetch:(u,i)=>pq.fetch(new Request(u,i)) }) };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",RESEND_API_KEY:"re_test",PACK_KV,PRINTQ};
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
async function W(path, body, pin){ const r=await worker.fetch(new Request("http://t.local"+path,{method:body?"POST":"GET",headers:{"x-pack-pin":pin||"1234","content-type":"application/json"},body:body?JSON.stringify(body):undefined}),env); return [r.status, await r.json()]; }
let st,r;
for(const [n,pin,role] of [["Mary","4444","packer"],["Bob","5555","packer"],["Tia","6666","lead"]]){ [st,r]=await W("/api/x/staff",{action:"add",name:n,role,pin}); }
const ids=Object.fromEntries(r.people.map(p=>[p.name,p.id]));
const wk={}; for(let i=0;i<7;i++) wk[i]={on:i>=1&&i<=5,from:"08:00",to:"16:30"};
[st,r]=await W("/api/x/team/avail",{week:wk,note:"no weekends"},"4444"); ok(st===200&&r.team.avail[ids.Mary].week[1].on,"Mary sets her days");
const wk2={}; for(let i=0;i<7;i++) wk2[i]={on:[1,3,5].includes(i),from:"09:00",to:"13:00"};
[st,r]=await W("/api/x/team/avail",{week:wk2},"5555"); ok(st===200,"Bob sets his days");
[st,r]=await W("/api/x/team/avail",{uid:ids.Mary,week:wk},"5555"); ok(st===403,"packer can't edit others");
const today=r.today||(await W("/api/x/team"))[1].today; const mon=(d=>{ const x=new Date(d+"T12:00:00Z"); x.setUTCDate(x.getUTCDate()-((x.getUTCDay()+6)%7)); return x.toISOString().slice(0,10); })(today);
const add=(d,n)=>{ const x=new Date(d+"T12:00:00Z"); x.setUTCDate(x.getUTCDate()+n); return x.toISOString().slice(0,10); };
[st,r]=await W("/api/x/team/shift",{action:"fill",week:mon},"5555"); ok(st===403,"packer can't build schedule");
[st,r]=await W("/api/x/team/closed",{action:"add",date:add(mon,4),name:"Christmas",kind:"closed"},"6666"); ok(st===200,"lead adds closed day");
[st,r]=await W("/api/x/team/shift",{action:"fill",week:mon},"6666"); ok(st===200&&r.changed===4+2,"fill week from availability: "+r.changed);
[st,r]=await W("/api/x/team/off",{action:"request",from:add(mon,7+1),to:add(mon,7+2),kind:"vacation",note:"family trip"},"4444"); ok(r.team.off[0].st==="pending","Mary requests vacation");
const offId=r.team.off[0].id;
[st,r]=await W("/api/x/team/off",{action:"decide",id:offId,st:"approved"},"4444"); ok(st===403,"packer can't approve");
[st,r]=await W("/api/x/team/shift",{action:"fill",week:add(mon,7)},"6666");
const tue=add(mon,8); ok(r.team.shifts[tue]&&r.team.shifts[tue].some(s=>s.uid===ids.Mary),"pending time off does not block fill");
[st,r]=await W("/api/x/team/off",{action:"request",from:add(mon,9),to:add(mon,9),kind:"sick"},"5555");
const sh=r.team.shifts[add(mon,10)].find(s=>s.uid===ids.Mary);
[st,r]=await W("/api/x/team/swap",{action:"offer",date:add(mon,10),shiftId:sh.id},"4444"); ok(st!==200,"swap route is gone: "+st);
[st,r]=await W("/api/x/team/shift",{action:"set",date:add(mon,13),uid:ids.Bob,from:"10:00",to:"14:00"},"5555"); ok(st===200&&r.team.shifts[add(mon,13)].some(x=>x.uid===ids.Bob),"Bob adds his own Sunday shift");
[st,r]=await W("/api/x/team/shift",{action:"set",date:add(mon,13),uid:ids.Mary,from:"10:00",to:"14:00"},"5555"); ok(st===403,"Bob can't add Mary's shift");
{ const ms=(await W("/api/x/team"))[1].team.shifts[add(mon,11)]; const m1=ms&&ms.find(x=>x.uid===ids.Mary); if(m1){ [st,r]=await W("/api/x/team/shift",{action:"del",date:add(mon,11),id:m1.id},"5555"); ok(st===403,"Bob can't remove Mary's shift"); } }
[st,r]=await W("/api/x/team/shift",{action:"set",date:add(mon,-3),uid:ids.Bob,from:"10:00",to:"14:00"},"5555"); ok(st===403,"no editing past days");
[st,r]=await W("/api/x/team/shift",{action:"fillme",weeks:2},"5555"); ok(st===200&&r.changed>=0,"Bob fills his regular week: "+r.changed);
[st,r]=await W("/api/x/team/news",{action:"add",text:"Inventory count Saturday 9am",pin:true},"6666"); ok(st===200,"announcement");
async function as(pin,vp){ const pg=await b.newPage({viewport:vp||{width:1500,height:950}, deviceScaleFactor:2}); pg.on("pageerror",e=>{ errs.push(e.message); console.log("PAGEERR",e.message); });
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url();
    if(u.includes("cdn.jsdelivr")) return rt.fulfill({contentType:"application/javascript", body: fs.readFileSync(u.includes("qrcode")?"/tmp/recvbuild/qr/package/qrcode.js":"/tmp/recvbuild/zx/package/umd/index.min.js")})
    if(!u.startsWith("http://t.local")) return rt.fulfill({body:""});
    const r=await worker.fetch(new Request(u,{method:q.method(),headers:q.headers(),body:q.postData()||undefined}),env);
    rt.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())}); });
  await pg.addInitScript(p=>{ if(window!==window.top) return; localStorage.setItem("packPin",p); localStorage.setItem("tmSub","me"); },pin);
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2500); return pg; }
const D="/mnt/project-files/pack-station/team/"; fs.mkdirSync(D,{recursive:true});
// packer Bob
let pg=await as("5555"); let v=await pg.$$eval("#nav15 button",bs=>bs.filter(b=>!b.hidden).map(b=>b.dataset.sec)); ok(v.join()==="ship,inv,team","packer sees team: "+v);
await pg.click("#nav15 button[data-sec=team]"); await pg.waitForTimeout(1200);
let txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/My next shifts/i.test(txt)&&/Inventory count Saturday/.test(txt)&&!/Open shifts|Give away|swap/i.test(txt),"Bob's My schedule");
await pg.screenshot({path:D+"my-schedule.png",fullPage:true});
// lead Tia
pg=await as("6666"); await pg.click("#nav15 button[data-sec=team]"); await pg.waitForTimeout(1200);
txt=await pg.$eval("#nav15sub",e=>e.innerText); ok(/Team \(2\)/.test(txt),"lead badge: "+txt.replace(/\s+/g," "));
await pg.click("#batchView button:has-text('Calendar')"); await pg.waitForTimeout(700); await pg.screenshot({path:D+"calendar.png",fullPage:true});
txt=await pg.$eval("#batchView",e=>e.innerText.replace(/\s+/g," ")); ok(/Christmas/.test(txt)&&/Mary/.test(txt)&&/8a–4:30p/.test(txt),"calendar grid");
await pg.click("#batchView button:has-text('Time off')"); await pg.waitForTimeout(600); await pg.screenshot({path:D+"time-off.png",fullPage:true});
await pg.click("#batchView .tm-off:has-text('Mary') button:has-text('Approve')"); await pg.waitForTimeout(700);
[st,r]=await W("/api/x/team"); ok(r.team.off.find(o=>o.id===offId).st==="approved"&&!(r.team.shifts[tue]||[]).some(s=>s.uid===ids.Mary),"approve drops shifts");
await pg.click("#batchView button:has-text('Settings')"); await pg.waitForTimeout(600); await pg.screenshot({path:D+"settings.png",fullPage:true});
// phone
pg=await as("4444",{width:390,height:844}); await pg.click("#nav15 button[data-sec=team]"); await pg.waitForTimeout(1200); await pg.screenshot({path:D+"phone-me.png",fullPage:true});
await pg.click("#batchView button:has-text('Calendar')"); await pg.waitForTimeout(700); await pg.screenshot({path:D+"phone-calendar.png",fullPage:true});
ok(await pg.evaluate(()=>document.documentElement.scrollWidth<=392),"phone: no sideways scroll "+await pg.evaluate(()=>document.documentElement.scrollWidth+" "+[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>392).filter(e=>![...e.children].some(k=>k.getBoundingClientRect().right>392)).slice(0,8).map(e=>e.tagName+"."+e.className+"#"+e.id+":"+Math.round(e.getBoundingClientRect().right)).join(", ")));
await pg.evaluate(()=>tmOffDlg()); await pg.waitForTimeout(400); await pg.screenshot({path:D+"phone-request.png"});
// site sign-in
const R=(path,init)=>worker.fetch(new Request("https://t.local"+path,init),env);
let x=await R("/"); let xt=await x.text(); ok(x.status===401&&/Staff only/.test(xt)&&!/Meehl Pack Station/.test(xt),"no cookie: sign-in page, no station");
x=await R("/receive"); ok(x.status===401,"receive gated");
x=await R("/common.js"); ok(x.status===401,"scripts gated");
x=await R("/api/pub/po-status"); ok(x.status!==401,"public status still open "+x.status);
x=await R("/login",{method:"POST",body:JSON.stringify({pin:"0000"})}); ok(x.status===401,"wrong PIN refused");
x=await R("/login",{method:"POST",body:JSON.stringify({pin:"4444"})}); const ck=x.headers.get("set-cookie")||""; ok(x.status===200&&/HttpOnly/.test(ck)&&/Secure/.test(ck),"PIN gives cookie");
const cv=ck.split(";")[0];
x=await R("/",{headers:{cookie:cv}}); ok(x.status===200&&/Meehl Pack Station/.test(await x.text()),"cookie opens the station");
x=await R("/",{headers:{cookie:cv.slice(0,-3)+"abc"}}); ok(x.status===401,"tampered cookie refused");
await W("/api/x/staff",{action:"update",id:ids.Mary,off:true}); x=await R("/",{headers:{cookie:cv}}); ok(x.status===401,"turned-off person's device is signed out");
for(let i=0;i<8;i++) await R("/login",{method:"POST",headers:{"cf-connecting-ip":"9.9.9.9"},body:JSON.stringify({pin:String(9000+i)})});
x=await R("/login",{method:"POST",headers:{"cf-connecting-ip":"9.9.9.9"},body:JSON.stringify({pin:"1234"})}); ok(x.status===429,"locked after 8 wrong PINs");
[st,r]=await W("/api/x/team/mypin",{old:"0000",pin:"5656"},"5555"); ok(st===400,"wrong current PIN refused");
[st,r]=await W("/api/x/team/mypin",{old:"5555",pin:"6666"},"5555"); ok(st===400,"can't take another person's PIN");
[st,r]=await W("/api/x/team/mypin",{old:"5555",pin:"5656"},"5555"); ok(st===200,"Bob changes his PIN");
[st,r]=await W("/api/x/team","", "5555"); ok(st===401||st===403||(r&&r.error),"old PIN stops working "+st);
[st,r]=await W("/api/x/team",null,"5656"); ok(st===200&&r.me.name==="Bob","new PIN works");
[st,r]=await W("/api/x/team/mypin",{old:"1234",pin:"9999"}); ok(st===400,"main PIN can't be changed here");
pg=await as("5656"); await pg.evaluate(()=>meMenu()); await pg.waitForTimeout(300); const mt=await pg.$eval(".mc-modal-open",e=>e.innerText); ok(/Change my PIN/.test(mt)&&/Sign out/.test(mt),"menu has Change my PIN + Sign out");
await pg.evaluate(()=>{ window.__lo=0; }); const loReq=pg.waitForRequest(r=>r.url().endsWith("/logout"),{timeout:4000}).then(()=>true).catch(()=>false);
await pg.click(".mc-modal-open button:has-text('Sign this device out')"); ok(await loReq,"Sign out goes to /logout"); await pg.waitForTimeout(800); for(let i=errs.length-1;i>=0;i--) if(/localStorage.*Access is denied/.test(errs[i])) errs.splice(i,1);
{ const lr=await worker.fetch(new Request("http://t.local/logout"),env); ok(lr.status===302&&/Max-Age=0/i.test(lr.headers.get("set-cookie")||""),"/logout clears the cookie"); }
ok(errs.length===0,"no page errors ("+errs.length+")"); console.log("FAILS",fails); await b.close();
