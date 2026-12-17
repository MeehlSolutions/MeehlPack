const worker=(await import("/tmp/recv/_worker.js?"+Date.now())).default; const calls=[];
globalThis.fetch=async(u,init={})=>{u=String(u);calls.push([u.slice(0,90),init.body||""]); if(u.includes("adjustments")) return new Response(null,{status:204});
 const ids=u.split("/").pop().split(","); return new Response(JSON.stringify({inventory:ids.map((v,i)=>({variantId:v,isUnlimited:i%3==0,quantity:i%2?0:4}))}));};
const env={PACK_PIN:"1",SQUARESPACE_API_KEY:"k"};
let r=await worker.fetch(new Request("http://x/api/backorder",{headers:{"x-pack-pin":"1"}}),env); console.log(await r.text());
const waits=[]; await worker.scheduled({}, env, {waitUntil:p=>waits.push(p)}); await Promise.all(waits);
console.log(calls.filter(c=>c[0].includes("adjust")).map(c=>c[1]));
