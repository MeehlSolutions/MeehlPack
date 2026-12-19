/* ===== phase19 order payment ===== */
/* Order view: what the customer paid. Items with prices, discounts and codes, shipping, tax, refunds, total and
   amount paid, plus billing address, email and the Squarespace order (website orders). Open by default; the
   ▸ button folds it away (remembered on this computer). */
(function(){
"use strict";
if(typeof orderExtras!=="function") return;
const PAY={};   // sid -> null (loading) | result | {err}
const $m=v=>{ const n=Math.round((+v||0)*100)/100; return (n<0?"-$":"$")+Math.abs(n).toFixed(2); };
const open19=()=>localStorage.getItem("pay19")!=="0";
const dt=s=>{ if(!s) return ""; const d=new Date(s); return isNaN(d)?String(s):d.toLocaleString(undefined,{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}); };
function addr(a){ if(!a) return ""; return [a.name, a.line1, a.line2, [a.city, a.state, a.zip].filter(Boolean).join(", ").replace(/, (\S+)$/," $1"), a.country&&a.country!=="US"?a.country:"", a.phone].filter(Boolean).join("\n"); }
function load(sid, n){
  PAY[sid]=null;
  apiJ("/api/x/pay?sid="+encodeURIComponent(sid)+"&n="+encodeURIComponent(n||""))
    .then(r=>{ PAY[sid]=r; }).catch(e=>{ PAY[sid]={err:errMsg(e)}; })
    .then(()=>{ if(order && order.sid===sid) renderOrder(); });
}
function row(tbl, k, v, cls){ const r=el("div","py-r"+(cls?" "+cls:"")); r.append(el("span",null,k), el("b",null,v)); tbl.append(r); }
function payCard(){
  const sid=order.sid, q=(typeof Q!=="undefined"&&Q.list||[]).find(x=>x.shipment_id===sid)||{};
  const box=el("div","py-box"); const on=open19();
  const head=el("button","py-h"); head.type="button"; head.setAttribute("aria-expanded",on);
  const d=PAY[sid];
  const paidNow=d&&d.sq?d.sq.total:d&&d.ss?d.ss.amount_paid:(+q.total||0);
  const sumT=d&&d.sq?(d.sq.total?"Paid "+$m(d.sq.total)+(d.sq.refunded?" · "+$m(d.sq.refunded)+" refunded":""):"$0 order"):(paidNow?"Paid "+$m(paidNow):"");
  head.append(el("span","py-t",(on?"▾ ":"▸ ")+"Order & payment"), el("span","py-sum", sumT));
  head.onclick=()=>{ localStorage.setItem("pay19", on?"0":"1"); renderOrder(); };
  box.append(head);
  if(!on) return box;
  if(d===undefined && sid){ load(sid, order.number); }
  if(!d){ box.append(el("div","hint","Loading what they paid…")); return box; }
  if(d.err){ box.append(el("div","err sm","Couldn't load the payment details: "+d.err)); const b=el("button","btn ghost sm","Try again"); b.type="button"; b.onclick=()=>{ delete PAY[sid]; renderOrder(); }; box.append(b); return box; }
  const sq=d.sq, ss=d.ss;
  if(d.ssErr){ box.append(el("div","err sm","ShipStation didn't answer: "+d.ssErr)); const b=el("button","btn ghost sm","Try again"); b.type="button"; b.onclick=()=>{ delete PAY[sid]; renderOrder(); }; box.append(b); if(!sq) return box; }
  // line items
  const lines=sq?sq.lines:(ss?ss.items:[]);
  if(lines.length){
    const t=el("div","py-items"); const h=el("div","py-i py-ih"); h.append(el("span",null,"Item"), el("span",null,"Qty"), el("span",null,"Each"), el("span",null,"Total")); t.append(h);
    lines.forEach(i=>{ const r=el("div","py-i"); const nm=el("span"); nm.append(el("div","py-n",i.name||i.sku||"Item"));
      const sub=[i.sku, ...(i.opts||[])].filter(Boolean).join(" · "); if(sub) nm.append(el("div","py-s",sub));
      r.append(nm, el("span",null,String(i.qty)), el("span",null,$m(i.price)), el("b",null,$m(i.price*i.qty))); t.append(r); });
    box.append(t);
  }
  // totals
  const tt=el("div","py-tot");
  if(sq){
    row(tt,"Items subtotal",$m(sq.subtotal));
    sq.discounts.forEach(x=>row(tt,"Discount"+(x.code?" (code "+x.code+")":"")+(x.name&&x.name!==x.code?": "+x.name:""),"-"+$m(x.amount).replace("-",""),"pyneg"));
    if(sq.discount && !sq.discounts.length) row(tt,"Discount","-"+$m(sq.discount).replace("-",""),"pyneg");
    if(sq.shipLines.length) sq.shipLines.forEach(x=>row(tt,"Shipping"+(x.method?": "+x.method:""),$m(x.amount))); else row(tt,"Shipping",$m(sq.shipping));
    row(tt,"Tax"+(/^INCLU/i.test(sq.taxMode||"")?" (included in prices)":""),$m(sq.tax));
    row(tt,"Order total",$m(sq.total),"big");
    if(sq.refunded) { row(tt,"Refunded","-"+$m(sq.refunded).replace("-",""),"warnr"); row(tt,"Kept after refunds",$m(sq.total-sq.refunded),"big"); }
    if(ss && Math.abs((ss.amount_paid||0)-sq.total)>0.009) row(tt,"ShipStation shows paid",$m(ss.amount_paid),"warnr");
  } else if(ss){
    row(tt,"Items",$m(ss.items_total));
    row(tt,"Shipping paid"+(ss.requested?" ("+ss.requested+")":""),$m(ss.shipping_paid));
    row(tt,"Tax",$m(ss.tax_paid));
    const other=Math.round((ss.amount_paid-ss.items_total-ss.shipping_paid-ss.tax_paid)*100)/100;
    if(ss.amount_paid && Math.abs(other)>0.009) row(tt, other<0?"Discounts / credits":"Other charges", $m(other), other<0?"pyneg":"");
    row(tt,"Amount paid",$m(ss.amount_paid),"big");
  }
  box.append(tt);
  if(sq && sq.total===0) box.append(el("div","note-box","$0 order: nothing was charged (pre-order reservation or free order)."));
  if(sq && sq.test) box.append(el("div","note-box","Test order (Squarespace test mode)."));
  // details
  const dl=el("dl","kv py-kv"); const add=(k,v)=>{ if(!v) return; const dd=el("dd",null,v); dd.style.whiteSpace="pre-line"; dl.append(el("dt",null,k), dd); };
  add("Ordered", dt(sq?sq.created:ss&&ss.order_date));
  add("Email", (sq&&sq.email)||(ss&&ss.email)); add("Phone", (ss&&ss.phone)||(sq&&sq.billing&&sq.billing.phone));
  if(sq){ add("Billing", addr(sq.billing)); add("Status", (sq.status||"").toLowerCase()+(sq.fulfilled?" "+dt(sq.fulfilled):"")); add("Channel", sq.channel);
    (sq.form||[]).forEach(f=>add(f.label, f.value)); (sq.notes||[]).forEach(t=>add("Store note", t));
    (sq.fulfillments||[]).forEach(f=>add("Fulfillment", [dt(f.date), f.carrier, f.service, f.tracking].filter(Boolean).join(" · "))); }
  if(ss){ add("Customer note", ss.notes); add("Internal note", ss.internal); }
  if(!sq) add("Source", d.sqErr==="no_permission"?"ShipStation (the Squarespace key can't read orders)":d.sqErr==="not_found"||!d.sqErr?"ShipStation order (not a website order, or not in the customer index yet)":"ShipStation (Squarespace: "+d.sqErr+")");
  box.append(dl);
  const acts=el("div","row"); acts.style.cssText="flex-wrap:wrap;gap:6px;margin-top:8px";
  if(sq){ const a=el("a","btn ghost sm","Open in Squarespace ↗"); a.href="https://www.meehlsolutions.com/config/commerce/orders/"+encodeURIComponent(sq.id); a.target="_blank"; a.rel="noopener"; acts.append(a); }
  const rf=el("button","btn ghost sm","Refresh"); rf.type="button"; rf.onclick=()=>{ delete PAY[sid]; renderOrder(); }; acts.append(rf);
  box.append(acts);
  return box;
}
const _oe19=orderExtras;
orderExtras=function(card){ _oe19(card); try{ if(order && !order.example && order.sid) card.append(payCard()); }catch(e){ console.error("pay19",e); } };
const css=document.createElement("style"); css.textContent=
  ".py-box{border:1px solid var(--line);border-radius:12px;margin-top:10px;padding:0 12px 12px;background:var(--surface)}"+
  ".py-h{all:unset;box-sizing:border-box;cursor:pointer;display:flex;justify-content:space-between;align-items:center;width:100%;padding:10px 0;gap:10px}"+
  ".py-h:focus-visible{outline:2px solid var(--brand);border-radius:6px}.py-t{font:700 14px var(--f-body)}.py-sum{font:700 15px var(--f-mono);color:var(--ok)}"+
  ".py-items{display:grid;border-top:1px solid var(--line)}.py-i{display:grid;grid-template-columns:minmax(0,1fr) 40px 80px 86px;gap:8px;padding:7px 0;border-bottom:1px solid var(--line);font-size:14px;align-items:start}"+
  ".py-i>span:nth-child(n+2),.py-i>b{text-align:right;font-family:var(--f-mono)}.py-ih{font:700 11px var(--f-body);letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}"+
  ".py-n{font-weight:600}.py-s{font:500 12px var(--f-mono);color:var(--muted);word-break:break-word}"+
  ".py-tot{display:grid;gap:3px;margin-top:8px}.py-r{display:flex;justify-content:space-between;gap:10px;font-size:14px}.py-r b{font-family:var(--f-mono)}"+
  ".py-r.big{font-weight:700;font-size:16px;border-top:1px solid var(--line);padding-top:5px;margin-top:3px}.py-r.pyneg b{color:var(--ok)}.py-r.warnr{color:var(--warn)}"+
  ".py-kv{margin-top:10px}.py-kv dd{font-family:var(--f-body)!important}"+
  "@media (max-width:700px){.py-i{grid-template-columns:minmax(0,1fr) 30px 64px 70px;font-size:13px}}";
document.head.append(css);
})();
