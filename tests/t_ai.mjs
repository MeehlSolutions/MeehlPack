// Claude access: keys read only what's listed and change nothing directly; PIN guesses are limited. node tests/t_ai.mjs
import { createRequire } from "module"; const require=createRequire(import.meta.url);
const { chromium } = require("playwright");
const mod=await import(process.cwd()+"/dist/_worker.js?"+Date.now()); const worker=mod.default;
const kv=new Map(); let PUTS=[]; const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ PUTS.push(k); kv.set(k,v); }, async delete(k){ PUTS.push(k); kv.delete(k); }, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith((o&&o.prefix)||"")).map(name=>({name})),list_complete:true}; } };
const doStore=()=>{ const m=new Map(); let al=null; return { async get(k){ return m.has(k)?structuredClone(m.get(k)):undefined; }, async put(k,v){ m.set(k,structuredClone(v)); }, async delete(k){ m.delete(k); }, async list(o){ return new Map([...m].filter(([k])=>k.startsWith(o.prefix))); }, async getAlarm(){ return al; }, async setAlarm(t){ al=t; }, m }; };
const insts={}, PRINTQ={ idFromName:n=>n, get:n=>{ insts[n]=insts[n]||new mod.PrintQueue({storage:doStore()}); return { fetch:(u,i)=>insts[n].fetch(new Request(u,i)) }; } };
const lib=new mod.StockLib({storage:doStore()}); const STOCKLIB={ idFromName:n=>n, get:()=>({ fetch:(u,i)=>lib.fetch(new Request(u,i)) }) };
const env={PACK_PIN:"123456",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV,PRINTQ,STOCKLIB};
let OUT=[]; globalThis.fetch=async(u,i={})=>{ OUT.push((i.method||"GET")+" "+u); return new Response(JSON.stringify({shipments:[],labels:[],pickups:[],result:[],inventory:[],products:[],pagination:{hasNextPage:false},total:0,pages:0}),{status:200}); };
let now=Date.parse("2026-12-22T18:00:00Z"); const realNow=Date.now; Date.now=()=>now;
let fails=0; const ok=(c,m)=>{ if(!c) fails++; console.log((c?"PASS ":"FAIL ")+m); };
const R=async(path,{pin,key,body,method,ip,cookie}={})=>{ const h={"cf-connecting-ip":ip||"1.1.1.1"}; if(pin) h["x-pack-pin"]=pin; if(key) h.authorization="Bearer "+key; if(cookie) h.cookie=cookie;
  const r=await worker.fetch(new Request("http://t.local"+path,{method:method||(body?"POST":"GET"),headers:h,body:body?JSON.stringify(body):undefined}),env,{waitUntil(){}}); return [r.status, await r.json().catch(()=>({})), r]; };
const O={pin:"123456"};
// ----- keys -----
for(const [name,role,pin] of [["Tia","packer","1111"],["Mary","lead","2222"],["Pat","admin","3333"]]){ now+=1000; await R("/api/x/staff",{...O,body:{action:"add",name,role,pin}}); }
let [st,r]=await R("/api/x/aikeys",{pin:"1111"}); ok(st===403,"packer can't open Claude access");
[st]=await R("/api/x/aikeys",{pin:"2222",body:{action:"add",name:"X"}}); ok(st===403,"lead can't make a key");
[st,r]=await R("/api/x/aikeys",{pin:"3333",body:{action:"add",name:"Claude"}}); const key=r.key, kid=r.keys&&r.keys[0].id; ok(st===200&&/^mk_[\w-]{43}$/.test(key||""),"admin makes a key");
const dump=()=>JSON.stringify([...insts.claude.st.m]); ok(!dump().includes(key)&&!JSON.stringify(r.keys).includes('"h')&&![...kv.values()].some(v=>v.includes(key)),"only a hash is stored, and it isn't sent to the page");
[st,r]=await R("/api/x/aikeys",O); ok(!r.key&&r.keys.length===1&&!r.keys[0].last,"the key isn't shown again");
ok((await R("/api/x/audit",O))[1].entries.some(e=>e.what==="Changed Claude access"&&e.who==="Pat"),"making a key is in the activity log");
// ----- looking -----
[st,r]=await R("/api/x/ai",{key}); ok(st===200&&r.name==="Claude"&&r.can==="look and change","key works and lists its lookups"); const paths=Object.keys(r.lookups);
kv.set("supplies",JSON.stringify({items:[{id:"b1",name:"Box 1",count:42}],log:[]}));
[st,r]=await R("/api/supplies",{key}); ok(st===200&&r.items[0].count===42,"reads box counts");
const Q={"/api/x/inv/log":"?n=5","/api/ship/get":"?id=se-1","/api/ship/split":"?id=se-1","/api/ship/label":"?id=se-1","/api/ship/labels/for":"?id=se-1","/api/ship/track":"?id=se-1","/api/ship/customs":"?id=se-1","/api/ship/manifest/pdf":"?id=se-1","/api/ship/analytics":"?from=2026-12-01&to=2026-12-02","/api/ship/customer":"?q=smith","/api/history":"?order=1","/api/photo":"?order=1","/api/photo/img":"?key=photo:1:1","/api/setting":"?k=rules","/api/lookup":"?code=1234","/api/stock":"?ids=fcf42a62-c896-4e03-a0d3-6cccc95c9756","/api/x/po/preview":"?n=1","/api/x/pay":"?n=1"};
OUT=[]; PUTS=[]; const bad=[]; for(const p of paths){ const [s,b]=await R(p+(Q[p]||""),{key}); if([401,403,405].includes(s)||(s===404&&b.error==="not_found"&&!["/api/photo/img","/api/x/po/preview","/api/lookup"].includes(p))||s>=500) bad.push(p+" "+s+" "+JSON.stringify(b).slice(0,90)); }
ok(!bad.length,"every listed lookup answers ("+paths.length+")"+(bad.length?": "+bad.join(" | "):""));
kv.set("po:batches",JSON.stringify([{id:"PO1",t:1,people:[{n:"7",em:"a@example.com",tok:"PO1.SECRET",s:{}}]}])); [st,r]=await R("/api/x/po/batches",{key}); ok(st===200&&r.batches[0]&&r.batches[0].people[0].n==="7"&&!JSON.stringify(r).includes("SECRET")&&JSON.stringify((await R("/api/x/po/batches",O))[1]).includes("SECRET"),"release links in pre-order batches stay hidden from keys"); ok(!PUTS.some(k=>/^cost/.test(k)),"lookups don't touch costs");
ok(!OUT.some(x=>!x.startsWith("GET")),"lookups never write to ShipStation or Squarespace"); console.log("     station keys written by lookups:",[...new Set(PUTS)].join(", ")||"none");
ok(!(await R("/api/x/ai",{key}))[1].lookups["/api/x/staff"],"staff isn't on the list");
// ----- not changing -----
const no=[]; const src=(await import("fs")).readFileSync("dist/_worker.js","utf8").split("\n").filter(l=>!/^const (PAGE|RECV_PAGE|COMMON_JS) /.test(l)).join("\n");
const all=[...new Set([...src.matchAll(/"(\/api\/[a-z0-9/-]+)"/g)].map(m=>m[1]))].filter(p=>!p.startsWith("/api/pub/")&&!p.endsWith("/")&&!["/api/x/ai/do","/api/x/ai/req","/api/x/ai/undo"].includes(p)); OUT=[]; PUTS=[];
for(const p of all) for(const method of ["POST","PUT","DELETE"]){ const [s]=await R(p,{key,method,body:{action:"add"}}); if(s!==403) no.push(method+" "+p+" "+s); }
ok(all.length>80&&!no.length,"nothing can be changed directly, only through actions ("+all.length+" routes)"+(no.length?": "+no.join(", "):"")); ok(!OUT.length&&!PUTS.length,"refused calls touch nothing");
const g=[]; for(const p of all) if(!paths.includes(p)){ const [s]=await R(p+(p==="/api/backorder"?"?dry=0":""),{key}); if(s!==403) g.push(p+" "+s); } ok(!g.length,"anything not listed is refused: "+(g.join(", ")||"staff, keys, backorder sweep, print jobs"));
ok((await R("/",{key}))[0]===401,"a key can't open the pages");
ok((await R("/api/supplies",{pin:key}))[0]===401,"a key doesn't work as a PIN"); ok((await R("/login",{body:{pin:key}}))[0]===401,"a key can't sign in");
ok((await R("/api/supplies",{key:"mk_"+"A".repeat(43)}))[0]===401,"wrong key refused");
[st,r]=await R("/api/x/aikeys",O); ok(r.keys[0].last===now,"last used shows");
await R("/api/x/aikeys",{...O,body:{action:"off",id:kid}}); ok((await R("/api/supplies",{key}))[0]===403,"turned off: refused");
await R("/api/x/aikeys",{...O,body:{action:"on",id:kid}}); ok((await R("/api/supplies",{key}))[0]===200,"turned back on: works");
await R("/api/x/aikeys",{...O,body:{action:"remove",id:kid}}); ok((await R("/api/supplies",{key}))[0]===401,"removed: refused");
// ----- PIN guesses -----
const A="9.9.9.9", S="5.5.5.5"; const login=async(pin,ip)=>{ const x=await R("/login",{body:{pin},ip}); return [x[0],(x[2].headers.get("set-cookie")||"").split(";")[0],x[1]]; };
const tiaCk=(await login("1111",S))[1], ownCk=(await login("123456",S))[1]; ok(tiaCk&&ownCk,"sign-in works");
const many=await Promise.all(Array.from({length:60},(_,i)=>R("/api/ping",{pin:String(7000+i),ip:A}))); ok(many.filter(x=>x[0]===401).length===7&&many.filter(x=>x[0]===429).length===53,"60 guesses at once: locked at the 8th");
[st,r]=await R("/api/ping",{pin:"1111",ip:A}); ok(st===429&&/15 minutes/.test(r.message),"locked: even a right PIN is refused, says how long");
ok((await R("/api/ping",{pin:"1111",ip:S}))[0]===200,"other addresses aren't locked"); ok((await login("1111",A))[0]===429,"the sign-in page is locked there too");
for(let i=0;i<30;i++) await R("/api/ping",{pin:"4444",ip:S}); ok((await R("/api/ping",{pin:"1111",ip:S}))[0]===200,"one old PIN sent 30 times counts once");
for(let i=0;i<9;i++) await R("/api/ping",{pin:String(6000+i),ip:S}); ok((await R("/api/ping",{pin:"1111",ip:S}))[0]===429,"shop address locked by a device that isn't signed in");
ok((await R("/api/ping",{pin:"1111",ip:S,cookie:tiaCk}))[0]===200,"signed-in device keeps working"); ok((await R("/api/ping",{pin:"2222",ip:S,cookie:ownCk}))[0]===200,"and after switching to another person's PIN");
for(let i=0;i<9;i++) await R("/api/ping",{pin:String(5000+i),ip:S,cookie:tiaCk}); ok((await R("/api/ping",{pin:"2222",ip:S,cookie:tiaCk}))[0]===429,"a signed-in device can't guess other PINs either"); ok((await R("/api/ping",{pin:"1111",ip:S,cookie:tiaCk}))[0]===200,"its own PIN still works");
now+=16*60000; ok((await R("/api/ping",{pin:"1111",ip:A}))[0]===200,"opens again after 15 minutes");
for(let i=0;i<8;i++) await R("/api/ping",{pin:String(8000+i),ip:A}); now+=16*60000; [st,r]=await R("/api/ping",{pin:"1111",ip:A}); ok(st===429&&/44 minutes/.test(r.message),"second lock lasts an hour");
for(let i=0;i<9;i++) await R("/api/ping",{pin:String(8000+i),ip:"2001:db8:1:2::"+i}); ok((await R("/api/ping",{pin:"1111",ip:"2001:db8:1:2::ff"}))[0]===429,"IPv6 neighbours count together");
ok((await R("/api/ping",{pin:"1111",ip:"2001:db8:1:3::1"}))[0]===200,"another IPv6 network isn't locked");
for(let i=0;i<9;i++) await R("/api/ping",{pin:String(8100+i),ip:"2001:db8::"+(i+1)}); ok((await R("/api/ping",{pin:"1111",ip:"2001:db8::ffff"}))[0]===429&&(await R("/api/ping",{pin:"1111",ip:"2001:db8:0:0:9::1"}))[0]===429,"also when the address is written short");
for(let i=0;i<9;i++) await R("/login",{body:{pin:String(4000+i)},ip:"6.6.6.6",cookie:tiaCk}); ok((await R("/login",{body:{pin:"1111"},ip:"6.6.6.6",cookie:tiaCk}))[0]===200&&(await login("1111","6.6.6.6"))[0]===200,"wrong sign-ins on a signed-in device lock neither its own PIN nor the shop");
now+=3*86400000; await insts.pinguard.alarm(); ok(!insts.pinguard.st.m.size,"old records are cleaned up"); ok(!kv.has("lf:"+A),"no KV counters left");
Date.now=realNow;
// ----- page -----
const b=await chromium.launch(); const errs=[]; const ck=(await login("123456",S))[1];
for(const [w,h,shot] of [[1400,950,"/tmp/ai-d.png"],[390,844,"/tmp/ai-m.png"]]){ insts.claude.st.m.clear();
  const pg=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:1}); pg.on("pageerror",e=>errs.push(e.message));
  await pg.route("**/*", async rt=>{ const q=rt.request(), u=q.url(); if(!u.startsWith("http://t.local")) return rt.fulfill({contentType:"application/javascript",body:""});
    const x=await worker.fetch(new Request(u,{method:q.method(),headers:Object.assign({},q.headers(),{cookie:ck}),body:q.postData()||undefined}),env,{waitUntil(){}}); rt.fulfill({status:x.status,headers:Object.fromEntries(x.headers),body:Buffer.from(await x.arrayBuffer())}); });
  await pg.addInitScript(()=>{ if(window!==window.top) return; localStorage.setItem("packPin","123456"); });
  await pg.goto("http://t.local/"); await pg.waitForTimeout(2200); await pg.evaluate(()=>{ openStaff(); }); await pg.waitForTimeout(500);
  await pg.click("button:text-is('Claude & tools…')"); await pg.click("button:text-is('Create key')"); await pg.waitForSelector("#aiKey");
  const v=await pg.inputValue("#aiKey"); ok(/^mk_/.test(v)&&(await R("/api/supplies",{key:v}))[0]===200,w+"px: key made in the page works");
  ok(await pg.evaluate(()=>{ const c=[...document.querySelectorAll(".mc-modal-open .card")].pop(); return c.scrollWidth<=c.clientWidth+1; }),w+"px: nothing runs off the side"); await pg.screenshot({path:shot}); await pg.close(); }
await b.close(); ok(!errs.length,"no page errors "+errs.join("; ")); console.log(fails?"FAILED "+fails:"ALL PASS"); process.exit(fails?1:0);
