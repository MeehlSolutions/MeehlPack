const worker=(await import("/mnt/project-files/pack-station/_worker.js?"+Date.now())).default;
const kv=new Map(); const PACK_KV={ async get(k,t){ const v=kv.get(k); return v==null?null:(t==="json"?JSON.parse(v):v); }, async put(k,v){ kv.set(k,v); }, async delete(k){ kv.delete(k); }, async list(o){ return {keys:[...kv.keys()].filter(k=>k.startsWith(o.prefix||"")).map(name=>({name}))}; } };
const env={PACK_PIN:"1234",SQUARESPACE_API_KEY:"k",SHIPSTATION_API_KEY:"s",PACK_KV};
const ok=(c,m)=>console.log((c?"PASS ":"FAIL ")+m);
kv.set("cust:idx",JSON.stringify({rows:{x:1}}));
const ship=(i,d,sku)=>({shipment_id:"se-"+i,shipment_number:String(5000+i),order_date:d+"T10:00:00Z",ship_to:{name:"Person "+i,email:"p"+i+"@x.com",city_locality:"Reno",state_province:"NV",country_code:"US"},items:[{sku,quantity:1,name:sku}],shipment_status:"shipped"});
const sqo=(id,n,d,sku,tot,em)=>({id,orderNumber:n,createdOn:d+"T18:00:00Z",customerEmail:em,fulfillmentStatus:"PENDING",grandTotal:{value:String(tot)},shippingAddress:{firstName:"A",lastName:em,city:"Reno",region:"NV",postalCode:"89501",countryCode:"US",phoneNumber:"+17755550000"},lineItems:[{sku,quantity:1,productName:sku==="MS-TRK-PRE"?"Meehl Solutions Powder Trickler V1 (Pre Order)":"Meehl Solutions Trickler"}]});
let ssCalls=0;
globalThis.fetch=async(u,init={})=>{ u=String(u); const J=o=>new Response(JSON.stringify(o));
  if(u.includes("/shipments?")){ ssCalls++; if(u.includes("modified_at")) return J({shipments:[],pages:1}); const pg=+(u.match(/page=(\d+)/)||[0,1])[1]; return J({shipments:[ship(pg*2,"2026-"+String(pg).padStart(2,"0")+"-05","A3X-X"),ship(pg*2+1,"2026-"+String(pg).padStart(2,"0")+"-09","MS-TRK")],pages:12}); }
  if(u.includes("commerce/orders")){ if(u.includes("modifiedAfter")) return J({result:[],pagination:{hasNextPage:false}}); if(u.includes("cursor=c2")) return J({result:[sqo("b2","1001","2026-08-01","MS-TRK-ULT",699,"amy@x.com")],pagination:{hasNextPage:false}}); return J({result:[sqo("b1","900","2026-07-01","MS-TRK-PRE",0,"amy@x.com"),sqo("b3","901","2026-07-02","MS-TRK-PRE",0,"bob@x.com")],pagination:{hasNextPage:true,nextPageCursor:"c2"}}); }
  return J({}); };
const W=async(path)=>{ const r=await worker.fetch(new Request("http://t.local"+path,{headers:{"x-pack-pin":"1234"}}),env); return [r.status, await r.json()]; };
let st,r; for(let i=0;i<5;i++){ [st,r]=await W("/api/ship/custindex"); if(r.done) break; }
ok(r.done&&!kv.has("cust:idx"),"backfill done, old blob removed "+JSON.stringify(r));
ok([...kv.keys()].filter(k=>k.startsWith("cust:m:")).length>=10,"month shards "+[...kv.keys()].filter(k=>k.startsWith("cust:m:")).join(","));
const src=JSON.parse(kv.get("po:src")); ok(Object.keys(src).length===3+12&&!Object.values(src).some(x=>x.it.some(i=>i[0]==="A3X-X")),"po:src only Trickler rows ("+Object.keys(src).length+")");
[st,r]=await W("/api/x/po/line"); const by=Object.fromEntries(r.rows.map(x=>[x.n,x])); console.log(JSON.stringify(r).slice(0,300)); ok(by["900"].st==="bought"&&by["901"].st==="invited"&&by["900"].bq===1&&by["900"].sid==="b1","line from shards");
[st,r]=await W("/api/ship/customer?q=person 7"); console.log(JSON.stringify(r).slice(0,300)); ok(r.results.some(x=>x.number==="5007"),"lookup");
const before=kv.get("cust:m:2026-03"); [st,r]=await W("/api/ship/custindex"); ok(kv.get("cust:m:2026-03")===before,"incremental pass leaves shards alone");
