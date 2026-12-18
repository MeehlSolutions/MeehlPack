/* ---------- Phase 15 (proposal): grouped header nav. Sections on row 1, the section's tabs on row 2.
   The old <nav class="tabs"> stays in the page (hidden) and is still the source of truth:
   every new button just calls the old button's click(), and the active state is read back
   from the old buttons' aria-pressed. Keys: Alt+1..4 jump to a section, Alt+Left/Right move
   between tabs of the section, F2/F3/F4 keep working. localStorage nav15=0 turns it off. ---------- */
(function(){
  const old=document.querySelector("nav.tabs"); if(!old || store.get("nav15")==="0" || $("nav15")) return;
  const SECTIONS=[
    {k:"ship", t:"Ship",      items:[["tabPick"],["tabBatch","F2"],["tabShipped"],["tabBackorders"],["tabPickup"],["tabExport"]]},
    {k:"inv",  t:"Inventory", items:[["tabStock"],["tabRecv","F4"],["tabBarcodes"],["tabId","F3"]]},
    {k:"cust", t:"Customers", items:[["tabService"],["tabPreorders"],["tabSell"]]},
    {k:"rep",  t:"Reports",   items:[["tabAnalytics"]]},
    {k:"team", t:"Team",      items:[["tabTeam"]]},
  ];
  // keep only tabs that exist and are not hidden (Pack is hidden unless packTab=1)
  SECTIONS.forEach(s=>{ s.items=s.items.filter(([id])=>{ const b=$(id); return b && b.style.display!=="none"; }); });
  const secs=SECTIONS.filter(s=>s.items.length);
  const secOf=id=>secs.find(s=>s.items.some(i=>i[0]===id));
  let cur=secs[0];

  const nav=el("nav","nav15"); nav.id="nav15"; nav.setAttribute("aria-label","Sections");
  const sub=el("div","nav15-sub"); sub.id="nav15sub"; sub.setAttribute("role","navigation"); sub.setAttribute("aria-label","Tabs");
  const secBtn={};
  secs.forEach((s,i)=>{
    const b=el("button",null); b.type="button"; b.dataset.sec=s.k; b.title=s.t+" (Alt+"+(i+1)+")";
    b.append(el("span","n15i",{ship:"📦",inv:"🗄️",cust:"👥",rep:"📊",team:"🗓️"}[s.k]||"•"), el("span",null,s.t), el("span","n15k","Alt "+(i+1)));
    b.onclick=()=>openSection(s); secBtn[s.k]=b; nav.append(b);
  });

  function openSection(s){
    // one click: reopen the tab last used in that section 
    const last=store.get("nav15:"+s.k); const it=s.items.find(i=>i[0]===last)||s.items[0];
    cur=s; go(it[0]);
  }
  function go(id){ const b=$(id); if(!b) return; store.set("nav15:"+(secOf(id)||cur).k, id); b.click(); sync(); }

  function renderSub(){
    sub.textContent="";
    sub.append(el("span","n15-lab",cur.t));
    cur.items.forEach(([id,key])=>{
      const o=$(id); const b=el("button",null); b.type="button"; b.dataset.for=id;
      b.append(el("span",null,(o.textContent||"").trim()||id)); if(key) b.append(el("span","n15k",key));
      b.title=o.title||""; b.setAttribute("aria-pressed", o.getAttribute("aria-pressed")==="true"?"true":"false");
      b.onclick=()=>go(id); sub.append(b);
    });
  }
  function sync(){
    const on=secs.flatMap(s=>s.items).map(i=>i[0]).find(id=>$(id) && $(id).getAttribute("aria-pressed")==="true");
    if(on) cur=secOf(on)||cur;
    secs.forEach(s=>secBtn[s.k].setAttribute("aria-pressed", String(s===cur)));
    renderSub();
  }

  // roving arrows inside each row
  const arrows=e=>{ if(e.key!=="ArrowLeft" && e.key!=="ArrowRight") return; const bs=[...e.currentTarget.querySelectorAll("button")]; const i=bs.indexOf(document.activeElement); if(i<0) return; e.preventDefault(); bs[(i+(e.key==="ArrowRight"?1:bs.length-1))%bs.length].focus(); };
  nav.addEventListener("keydown",arrows); sub.addEventListener("keydown",arrows);
  document.addEventListener("keydown", e=>{
    if(!e.altKey || e.ctrlKey || e.metaKey || document.querySelector(".mc-modal-open")) return;
    const n=parseInt(e.key,10); if(n>=1 && n<=secs.length){ e.preventDefault(); if(allowedSecs().includes(secs[n-1].k)) openSection(secs[n-1]); return; }
    if(e.key==="ArrowLeft" || e.key==="ArrowRight"){ const ids=cur.items.map(i=>i[0]); const i=ids.findIndex(id=>$(id).getAttribute("aria-pressed")==="true"); if(!ids.length) return; e.preventDefault(); go(ids[(Math.max(i,0)+(e.key==="ArrowRight"?1:ids.length-1))%ids.length]); }
  });

  // sections this person may see (Staff & roles); Owner and not-yet-loaded see everything
  function allowedSecs(){ if(typeof ME==="undefined" || !ME.loaded || ME.owner) return secs.map(s=>s.k); return (ME.secs || (typeof secsDefault==="function" ? secsDefault(ME.role) : secs.map(s=>s.k))).concat(["team"]); }
  let secSig="";
  function applySecs(){
    const ok=allowedSecs(); const sig=ok.join(); if(sig===secSig) return; secSig=sig;
    secs.forEach((s,i)=>{ secBtn[s.k].hidden=!ok.includes(s.k); });
    if(!ok.includes(cur.k)){ const s=secs.find(x=>ok.includes(x.k)); if(s) openSection(s); }
  }
  window.nav15Apply=()=>{ secSig=""; applySecs(); };
  if(typeof meLoad==="function"){ const _ml=meLoad; meLoad=async function(){ const r=await _ml.apply(this,arguments); applySecs(); return r; }; }
  setInterval(applySecs, 1500);
  old.after(nav); document.querySelector("header.top").append(sub); document.body.classList.add("nav15on");
  applySecs();
  new MutationObserver(sync).observe(old,{subtree:true, attributes:true, attributeFilter:["aria-pressed"]});
  sync();

  const st=document.createElement("style"); st.textContent=
  "body.nav15on nav.tabs{display:none!important}.n15i{display:none}"+
  ".nav15 button[hidden]{display:none!important}"+
  ".nav15{display:flex;gap:2px;background:rgba(255,255,255,.08);border-radius:10px;padding:3px}"+
  ".nav15 button,.nav15-sub button{all:unset;cursor:pointer;display:inline-flex;align-items:center;gap:7px;white-space:nowrap;font:600 14px var(--f-body);color:#cfd6de}"+
  ".nav15 button{padding:8px 16px;border-radius:8px}"+
  ".nav15 button:hover{background:rgba(255,255,255,.08)}"+
  ".nav15 button[aria-pressed=true]{background:#fff;color:#161b21}"+
  ".nav15 button:focus-visible,.nav15-sub button:focus-visible{outline:2px solid #8fb4ff;outline-offset:1px}"+
  ".n15k{font:600 10px var(--f-mono);opacity:.5;border:1px solid currentColor;border-radius:4px;padding:0 4px;line-height:15px}"+
  ".nav15-sub{display:flex;align-items:stretch;gap:2px;margin:10px calc(-1 * max(16px,env(safe-area-inset-left,0px))) -10px;padding:0 max(16px,env(safe-area-inset-left,0px));background:#151a20;border-top:1px solid rgba(255,255,255,.07);overflow-x:auto;scrollbar-width:none}"+
  ".nav15-sub::-webkit-scrollbar{display:none}"+
  ".n15-lab{align-self:center;font:700 10.5px var(--f-body);letter-spacing:.14em;text-transform:uppercase;color:#7f8b98;margin-right:10px;white-space:nowrap}"+
  ".nav15-sub button{padding:10px 14px 8px;color:#aeb8c3;border-bottom:3px solid transparent;font-size:14.5px}"+
  ".nav15-sub button:hover{color:#fff}"+
  ".nav15-sub button[aria-pressed=true]{color:#fff;border-bottom-color:#5b95ff}"+
  "@media (max-width:700px){body.nav15on .top-in{flex-wrap:wrap;gap:8px 10px}body.nav15on .hdr-r{display:contents}body.nav15on .brand{margin-right:auto}"+
    /* phones: sections become a bottom tab bar; the scan dock sits just above it */
    ".nav15{position:fixed;left:0;right:0;bottom:0;z-index:45;border-radius:0;background:#20262d;gap:2px;padding:5px 4px calc(5px + env(safe-area-inset-bottom,0px));box-shadow:0 -4px 16px rgba(0,0,0,.18)}"+
    ".nav15 button{flex:1;flex-direction:column;justify-content:center;gap:1px;padding:6px 2px;font-size:11.5px;min-height:46px;border-radius:10px}.n15i{display:block!important;font-size:18px;line-height:1}.n15k,.n15-lab{display:none}"+
    "body.nav15on header.top{z-index:44}.pinov{z-index:55}body.nav15on .dock{bottom:calc(56px + env(safe-area-inset-bottom,0px))}body.nav15on main{padding-bottom:250px}body.nav15on .bt-bar{position:static;box-shadow:none}"+
    ".dock .row{min-width:0}.dock .row .txt{min-width:0;font-size:16px}.dock .row .btn{padding:10px 12px}"+".g-subs{flex-wrap:wrap}.btn.sm{min-height:40px}.qchip{padding:8px 11px}.stats{display:none}"+
    ".bt-table .bt-row.bt-h{display:none}.bt-table .bt-row{grid-template-columns:auto 1fr!important;gap:3px 10px;padding:12px}.bt-table .bt-row>*{grid-column:auto!important;min-width:0;overflow-wrap:anywhere}"+
    ".bt-table .bt-row>*:nth-child(n+3){grid-column:2!important}"+
    ".nav15-sub button{padding:11px 10px 9px;font-size:14.5px;min-height:24px}.nav15-sub{-webkit-mask-image:linear-gradient(90deg,#000 88%,rgba(0,0,0,.35));mask-image:linear-gradient(90deg,#000 88%,rgba(0,0,0,.35))}}";
  document.head.append(st);
})();

/* ---------- Receive as a tab (Dec 18): the /receive page opens inside the station in a frame
   instead of leaving the page. F4 toggles it; any other tab closes it. ---------- */
(function(){
  const a=$("tabRecv"), tabs=document.querySelector("nav.tabs"), main=document.querySelector("main");
  if(!a || !tabs || !main || window!==window.top) return;
  const view=document.createElement("section"); view.id="recvView"; view.hidden=true;
  const fr=document.createElement("iframe"); fr.title="Receive stock"; fr.id="recvFrame"; view.append(fr);
  main.after(view);
  const isOn=()=>document.body.classList.contains("recv15");
  function size(){ const h=document.querySelector("header.top"); fr.style.height=Math.max(300, innerHeight-(h?h.getBoundingClientRect().bottom:0))+"px"; }
  function fit(){
    // the frame's own header (Pack / Receive links) is not needed inside the station
    let d; try{ d=fr.contentDocument; }catch(e){ return; } if(!d || !d.head) return;
    if(!d.getElementById("recv15css")){ const st=d.createElement("style"); st.id="recv15css";
      st.textContent="header.top nav.tabs,header.top .brand,header.top .stats{display:none!important}body::before{display:none}"+
        "header.top{position:static;background:transparent;padding-top:12px;padding-bottom:0}header.top .top-in{justify-content:flex-end}"+
        "header.top .gear{color:var(--ink);border-color:var(--line);background:var(--surface)}"; d.head.append(st); }
    try{ fr.contentWindow.addEventListener("keydown", e=>{ if(e.key==="F4"){ e.preventDefault(); e.stopImmediatePropagation(); back(); } }, true); }catch(e){}
  }
  fr.addEventListener("load", fit);
  let prev="tabPick";
  function open(){
    if(isOn()) return;
    const on=[...tabs.querySelectorAll("button")].find(b=>b.getAttribute("aria-pressed")==="true"); if(on) prev=on.id;
    if(!fr.getAttribute("src")) fr.src="/receive";
    tabs.querySelectorAll("button").forEach(b=>b.setAttribute("aria-pressed","false"));
    a.setAttribute("aria-pressed","true"); document.body.classList.add("recv15"); view.hidden=false; size();
    setTimeout(()=>{ try{ fr.contentWindow.focus(); const f=fr.contentDocument.getElementById("find"); if(f) f.focus(); }catch(e){} }, 60);
  }
  function close(){ if(!isOn()) return; document.body.classList.remove("recv15"); view.hidden=true; a.setAttribute("aria-pressed","false"); }
  function back(){ const b=$(prev)||$("tabPick"); close(); if(b) b.click(); }
  a.addEventListener("click", e=>{ e.preventDefault(); open(); });
  tabs.addEventListener("click", e=>{ const b=e.target.closest("button"); if(b && b!==a) close(); }, true);
  window.addEventListener("keydown", e=>{ if(e.key!=="F4" || document.querySelector(".mc-modal-open")) return; e.preventDefault(); e.stopImmediatePropagation(); isOn()? back() : open(); }, true);
  addEventListener("resize", ()=>{ if(isOn()) size(); });
  const st=document.createElement("style"); st.textContent=
    "body.recv15 main,body.recv15 .dock{display:none!important}"+
    "#recvView[hidden]{display:none!important}#recvView{display:block}"+
    "#recvFrame{display:block;width:100%;border:0;background:var(--bg)}";
  document.head.append(st);
})();

/* ---------- moved to meehl.work (Dec 18): the old workers.dev address hands this computer's saved settings
   (boxes, printers, scale, views; not the PIN) to the new address in the URL fragment, which never reaches a server. ---------- */
(function(){
  if(!/\.workers\.dev$/.test(location.hostname) || window!==window.top) return;
  try{ const o={}; for(let i=0;i<localStorage.length;i++){ const k=localStorage.key(i); if(k!=="packPin") o[k]=localStorage.getItem(k); }
    const enc=btoa(unescape(encodeURIComponent(JSON.stringify(o))));
    location.replace("https://meehl.work"+location.pathname+"#import="+enc);
  }catch(e){ location.replace("https://meehl.work"+location.pathname); }
})();
(function(){ try{ const m=/#import=([^&]+)/.exec(location.hash); if(!m) return; const o=JSON.parse(decodeURIComponent(escape(atob(m[1]))));
  let n=0; for(const k in o){ if(k!=="packPin" && localStorage.getItem(k)==null){ localStorage.setItem(k,o[k]); n++; } }
  history.replaceState(null,"",location.pathname); if(n) location.reload(); }catch(e){} })();
