/* ---------- Phase 27 (Dec 19): on-hand stock ----------
   Patrick: keep count of what's on hand, update Squarespace when asked, take it out when it ships. The number on the
   pack screen is what's on the shelf right now, this order included (the label takes it out), so the tag says
   "On shelf · N" when there's enough and "Backordered" when there isn't. Manual orders and reships no longer take stock
   when they're made; their labels do. */
var ONHAND27=null, oh27At=0;
async function oh27Check(){ if(!PIN || Date.now()-oh27At<300000) return ONHAND27; oh27At=Date.now(); try{ const b=await apiJ("/api/ping"); ONHAND27=!!(b&&b.onhand); }catch(e){ oh27At=0; } return ONHAND27; }
const _loadStock27=loadStock;
loadStock=async function(){ await oh27Check(); return _loadStock27.apply(this, arguments); };
const _stockBadge27=stockBadge;
stockBadge=function(skus, row){
  const t=_stockBadge27.apply(this, arguments);
  if(!ONHAND27 || !t || !/^In stock · /.test(t.textContent||"")) return t;
  const sku=(skus||[]).find(k=>stockOf(k)); const s=sku && stockOf(sku);
  if(!s || s.unlimited || s.pack || typeof s.qty!=="number") return t;
  const q=s.qty, n=(row&&row.need)||1;
  if(q>=n){ t.textContent="On shelf · "+q; t.title="Counted on the shelf right now, this order included. It comes off when the label is bought."; return t; }
  const b=el("span","tag warn stk",q<=0?"Backordered · none on the shelf":"Backordered · "+q+" on the shelf, needs "+n);
  b.title="Not enough on the shelf for this order, so it's backordered. If the shelf has more, fix the count in Inventory."; return b;
};
// queue and board: an order needing more of a counted item than is on the shelf is a backorder
// a line is short when every counted SKU it could use has less on the shelf than the line needs
function short27(r){
  if(!ONHAND27 || !r || r.np || r.pack || r.unknown) return false; if(typeof kitOfRow==="function" && kitOfRow(r)) return false;
  const st=(r.any||[]).map(stockOf).filter(s=>s && !s.unlimited && !s.pack && typeof s.qty==="number");
  return !!st.length && st.every(s=>s.qty<r.need);
}
const _orderStock27=orderStock;
orderStock=function(x){
  const k=_orderStock27.apply(this, arguments); if(k!=="ready" || !ONHAND27) return k;
  try{ const rows=applyPrepacks(buildRows((x.items||[]).map(i=>({sku:i.sku, qty:i.qty, name:i.name}))));
    if(rows.some(short27)) return "back";
  }catch(e){}
  return k;
};
// Backorders tab and backorder email: a short line is one of the backorder items
if(typeof rowBack21==="function"){ const _rowBack27=rowBack21; rowBack21=function(r){ return _rowBack27.apply(this, arguments) || short27(r); }; }
if(typeof openBackorder==="function"){ const _ob27=openBackorder; openBackorder=function(){
  const prev=stockKind, m=new Set(); (order&&order.rows||[]).forEach(r=>{ if(short27(r)) (r.any||[]).forEach(s=>m.add(s)); });
  if(!m.size) return _ob27.apply(this, arguments);
  stockKind=s=>m.has(s)?"back":prev(s);
  try{ return _ob27.apply(this, arguments); } finally{ stockKind=prev; }
}; }
/* ---------- Phase 27 end ---------- */
