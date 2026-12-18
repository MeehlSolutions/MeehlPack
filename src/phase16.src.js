/* ---------- Phase 16 (Dec 18): split Trickler orders ----------
   ShipStation splits a Trickler bundle (e.g. MS-TRK-ULT-FX123) into one shipment per part:
   MS-TRK (Trickler box), MS-KIT-ULT / MS-KIT-STD (kit box), SQ8490773 = AND-FX123 (scale box).
   - The kit part is one scan: its own SKU, the pre-packed kit label (MS-PK-*) or the kit shelf label (MS-TRK-ULT/STD).
   - The box comes from the packing setup (pre-boxed products / recipes) for the part in this shipment,
     not from the bundle SKU. */
(function(){
  const KITS={
    "MS-KIT-ULT":{n:"Trickler Ultimate Kit", also:["MS-PK-ULT","MS-TRK-ULT"], from:"MS-TRK-ULT"},
    "MS-KIT-STD":{n:"Trickler Standard Kit", also:["MS-PK-STD","MS-TRK-STD"], from:"MS-TRK-STD"}
  };
  const ptxt=p=>(p.q>1?p.q+"× ":"")+(p.label||itemName(p.sku));
  for(const [k,d] of Object.entries(KITS)){
    const parts=(CAT.k[d.from]||[]).filter(p=>p.sku!=="MS-TRK");
    d.contains=parts.map(ptxt).join(", ");
    if(!CAT.i[k]) CAT.i[k]={n:d.n, o:"Kit box"+(d.contains?": "+d.contains:""), old:null, gtin:null, mpn:null};
    codeIndex.set(norm(k), k);
  }
  window.KIT16=KITS;

  // one row per kit part, satisfied by any of its labels
  const _br=buildRows;
  buildRows=function(lines){
    const rows=_br(lines);
    rows.forEach(r=>{ const d=r.any.length===1 && KITS[r.any[0]]; if(!d) return;
      r.any=[r.any[0]].concat(d.also); r.label=d.n; r.contains=r.contains||d.contains; });
    return rows;
  };

  // box for one shipment from the packing setup, by the parts in it
  function profBoxes(items){
    const P=profiles().map, out=[];
    for(const it of items||[]){ if(!it || !it.sku || it.ext==="Discount" || it.price<0) continue;
      const p=P.get(itemSku(it)); if(!p) return null;
      for(let i=0;i<(it.qty||1);i++) out.push(...p.map(b=>({...b}))); }
    return out.length ? out : null;
  }
  window.profBoxes16=profBoxes;
  const _sb=suggestBox;
  suggestBox=function(){
    const pb=order && profBoxes(order.baseLines);
    if(pb && pb.length===1){ const b=pb[0]; const pre=BOXES.find(x=>norm(x.name)===norm(b.box));
      return pre ? {...pre} : {name:b.box, l:b.l, w:b.w, h:b.h}; }
    return _sb();
  };
  const _bo=boxesOf;
  boxesOf=function(s){
    const pb=profBoxes(s && s.items);
    if(pb && pb.length) return pb.map((b,i)=>({n:i+1, name:b.box, dims:dimTxt(b), sub:b.box+" · "+b.oz+" oz · from packing setup"}));
    return _bo(s);
  };
  // weight: use the packing-setup weight when there is no scale reading and ShipStation has none
  const _so=shipOpen;
  shipOpen=function(s){
    _so(s);
    try{ const pb=SH && order && profBoxes(order.baseLines);
      // the packing-setup box wins the highlight when ShipStation saved the same size
      if(SH && pb && pb.length===1 && SH.fromSS && SH.box && !SH.box.ss && SH.fromSS.l===SH.box.l && SH.fromSS.w===SH.box.w && SH.fromSS.h===SH.box.h){ SH.fromSS=null; renderShip(); }
      if(SH && pb && pb.length===1 && !(SH.oz>0) && !(SH.ssOz>0)){ SH.oz=pb[0].oz; SH.ozSrc=""; renderShip(); } }catch(e){}
  };
})();
