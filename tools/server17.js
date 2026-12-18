// ----- Phase 17: Team (schedule, availability, time off, swaps, closed days, announcements) -----
// One KV doc "team". People are the staff list (+ "owner" for the main PIN).
const TEAM_DEF = () => ({ avail: {}, shifts: {}, off: [], swaps: [], closed: [], news: [], cfg: { min: 2, open: [0, 1, 2, 3, 4, 5, 6], from: "08:00", to: "16:30" } });
const T_DATE = /^\d{4}-\d{2}-\d{2}$/, T_TIME = /^\d{2}:\d{2}$/;
const tId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const tDay = (d, n) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const tDow = d => new Date(d + "T12:00:00Z").getUTCDay();
async function teamGet(env) {
  const t = Object.assign(TEAM_DEF(), (await kvGet(env, "team", null)) || {});
  t.cfg = Object.assign(TEAM_DEF().cfg, t.cfg || {});
  return t;
}
async function teamPut(env, t) {
  // keep it small: shifts from 60 days back, finished requests from 180 days back
  const old = tDay(dayKey(), -60), old2 = tDay(dayKey(), -180);
  for (const d of Object.keys(t.shifts)) if (d < old || !(t.shifts[d] || []).length) delete t.shifts[d];
  t.off = t.off.filter(o => o.to >= old2).slice(-500);
  t.swaps = t.swaps.filter(s => s.date >= old).slice(-300);
  t.closed = t.closed.filter(c => c.date >= old2).slice(-200);
  t.news = t.news.slice(-30);
  await kvPut(env, "team", t);
}
async function team17(req, env, url, w, b) {
  if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
  const p = url.pathname, post = req.method === "POST";
  const lead = roleAtLeast(w, "lead"), admin = roleAtLeast(w, "admin");
  const no = m => json({ error: "role", message: m || "This needs a Lead or Admin." }, 403);
  const bad = m => json({ error: "bad_input", message: m }, 400);
  const t = await teamGet(env);
  const st = await staffGet(env);
  const people = [{ id: "owner", name: "Owner", role: "admin", owner: true }].concat(st.people.filter(x => !x.off).map(x => ({ id: x.id, name: x.name, role: x.role })));
  const known = id => people.some(x => x.id === id);
  const nameOf = id => (people.find(x => x.id === id) || {}).name || "Someone";
  const out = () => json({ ok: true, me: { id: w.id, name: w.name, role: w.role, owner: !!w.owner }, people, today: dayKey(), team: t });
  if (p === "/api/x/team" && !post) return out();
  if (!post) return json({ error: "not_found" }, 404);
  const uid = b.uid && b.uid !== w.id ? b.uid : w.id;
  if (uid !== w.id && !lead) return no("Only a Lead or Admin can change someone else's schedule.");
  if (b.uid && !known(b.uid)) return bad("Unknown person.");

  if (p === "/api/x/team/avail") { // a person's normal week: {0..6: {on, from, to}}
    const wk = {};
    for (let i = 0; i < 7; i++) { const d = (b.week || {})[i] || {}; wk[i] = { on: !!d.on, from: T_TIME.test(d.from) ? d.from : t.cfg.from, to: T_TIME.test(d.to) ? d.to : t.cfg.to }; }
    t.avail[uid] = { week: wk, note: clip(b.note, 200), t: Date.now(), by: w.name };
    await teamPut(env, t); return out();
  }
  if (p === "/api/x/team/shift") {
    const a = b.action;
    const today = dayKey();
    // everyone sets their own shifts (today on); Leads set anyone's, any day
    const mineOk = (who, d) => lead || (who === w.id && d >= today);
    if (a === "set") {
      if (!mineOk(b.uid, b.date)) return no(b.uid !== w.id ? "You can only set your own shifts." : "You can't change past days.");
      if (!T_DATE.test(b.date) || !T_TIME.test(b.from) || !T_TIME.test(b.to) || b.from >= b.to) return bad("Pick a day and a start before the end.");
      if (!known(b.uid)) return bad("Pick a person.");
      const L = t.shifts[b.date] = t.shifts[b.date] || [];
      let s = b.id && L.find(x => x.id === b.id);
      if (s && !lead && s.uid !== w.id) return no("That's someone else's shift.");
      if (s && s.uid !== b.uid && L.some(x => x.uid === b.uid && x.id !== s.id)) return bad(nameOf(b.uid) + " already works that day.");
      if (!s) { if (L.some(x => x.uid === b.uid)) return bad(nameOf(b.uid) + " already works that day."); s = { id: tId() }; L.push(s); }
      Object.assign(s, { uid: b.uid, from: b.from, to: b.to, note: clip(b.note, 120) });
      await teamPut(env, t); return out();
    }
    if (a === "del") { const s0 = (t.shifts[b.date] || []).find(x => x.id === b.id); if (s0 && !mineOk(s0.uid, b.date)) return no("You can only remove your own shifts."); if (t.shifts[b.date]) t.shifts[b.date] = t.shifts[b.date].filter(x => x.id !== b.id); t.swaps = t.swaps.filter(s => !(s.shiftId === b.id && s.st === "open")); await teamPut(env, t); return out(); }
    if (a === "fillme") { // put my regular week on the schedule for the next N weeks
      const av = t.avail[w.id]; if (!av || !av.week) return bad("Save your regular week first.");
      const weeks = Math.max(1, Math.min(8, parseInt(b.weeks, 10) || 4)); let n = 0;
      for (let i = 0; i < weeks * 7; i++) {
        const d = tDay(today, i); const day = av.week[tDow(d)]; if (!day || !day.on) continue;
        if (t.closed.some(c => c.date === d && c.kind !== "carrier")) continue;
        if (t.off.some(o => o.uid === w.id && o.st === "approved" && o.from <= d && o.to >= d)) continue;
        const L = t.shifts[d] = t.shifts[d] || []; if (L.some(x => x.uid === w.id)) continue;
        L.push({ id: tId(), uid: w.id, from: day.from, to: day.to, note: "" }); n++;
      }
      await teamPut(env, t); const r = await out(); const j = await r.json(); j.changed = n; return json(j);
    }
    if (a === "fill" || a === "clear") { // whole week from Monday b.week
      if (!lead) return no(); if (!T_DATE.test(b.week)) return bad("Pick a week.");
      let n = 0;
      for (let i = 0; i < 7; i++) {
        const d = tDay(b.week, i);
        if (a === "clear") { n += (t.shifts[d] || []).length; delete t.shifts[d]; continue; }
        if (t.closed.some(c => c.date === d && c.kind !== "carrier")) continue;
        const L = t.shifts[d] = t.shifts[d] || [];
        for (const pp of people) {
          const av = t.avail[pp.id]; const day = av && av.week && av.week[tDow(d)];
          if (!day || !day.on || L.some(x => x.uid === pp.id)) continue;
          if (t.off.some(o => o.uid === pp.id && o.st === "approved" && o.from <= d && o.to >= d)) continue;
          L.push({ id: tId(), uid: pp.id, from: day.from, to: day.to, note: "" }); n++;
        }
      }
      await teamPut(env, t); const r = await out(); const j = await r.json(); j.changed = n; return json(j);
    }
    return bad("bad_action");
  }
  if (p === "/api/x/team/off") {
    const a = b.action;
    if (a === "request") {
      if (!T_DATE.test(b.from) || !T_DATE.test(b.to) || b.to < b.from) return bad("Pick the first and last day off.");
      const kind = ["vacation", "sick", "personal", "unpaid"].includes(b.kind) ? b.kind : "vacation";
      // a Lead entering it for someone else approves it at the same time
      const auto = uid !== w.id && lead;
      t.off.push({ id: tId(), uid, from: b.from, to: b.to, kind, part: clip(b.part, 40), note: clip(b.note, 300), st: auto ? "approved" : "pending", t: Date.now(), by: w.name, dby: auto ? w.name : "", dt: auto ? Date.now() : 0, dnote: "" });
      await teamPut(env, t); return out();
    }
    const o = t.off.find(x => x.id === b.id); if (!o) return json({ error: "not_found" }, 404);
    if (a === "cancel") {
      if (o.uid !== w.id && !lead) return no();
      o.st = "cancelled"; o.dt = Date.now(); o.dby = w.name; await teamPut(env, t); return out();
    }
    if (a === "decide") {
      if (!lead) return no(); if (!["approved", "denied"].includes(b.st)) return bad("Approve or deny.");
      o.st = b.st; o.dby = w.name; o.dt = Date.now(); o.dnote = clip(b.dnote, 200);
      if (b.st === "approved" && b.dropShifts) { // take them off any shifts already set for those days
        for (let d = o.from; d <= o.to; d = tDay(d, 1)) if (t.shifts[d]) t.shifts[d] = t.shifts[d].filter(x => x.uid !== o.uid);
      }
      await teamPut(env, t); return out();
    }
    return bad("bad_action");
  }
  if (p === "/api/x/team/swap") {
    const a = b.action;
    if (a === "offer") {
      const s = (t.shifts[b.date] || []).find(x => x.id === b.shiftId); if (!s) return bad("That shift is gone.");
      if (s.uid !== w.id && !lead) return no("You can only give away your own shift.");
      if (t.swaps.some(x => x.shiftId === s.id && x.st === "open")) return bad("That shift is already up for grabs.");
      t.swaps.push({ id: tId(), date: b.date, shiftId: s.id, uid: s.uid, from: s.from, to: s.to, note: clip(b.note, 200), st: "open", t: Date.now(), taker: "" });
      await teamPut(env, t); return out();
    }
    const s = t.swaps.find(x => x.id === b.id); if (!s) return json({ error: "not_found" }, 404);
    if (a === "take") {
      if (s.st !== "open") return bad("Someone already took it.");
      if (s.uid === w.id) return bad("That's your own shift.");
      if ((t.shifts[s.date] || []).some(x => x.uid === w.id)) return bad("You already work that day.");
      s.st = "taken"; s.taker = w.id; s.tt = Date.now(); await teamPut(env, t); return out();
    }
    if (a === "cancel") {
      if (s.uid !== w.id && s.taker !== w.id && !lead) return no();
      if (s.taker === w.id && s.st === "taken") { s.st = "open"; s.taker = ""; } else s.st = "cancelled";
      await teamPut(env, t); return out();
    }
    if (a === "decide") {
      if (!lead) return no(); if (s.st !== "taken") return bad("No one has taken it yet.");
      if (b.st === "approved") {
        const sh = (t.shifts[s.date] || []).find(x => x.id === s.shiftId); if (!sh) return bad("That shift is gone.");
        sh.uid = s.taker; sh.note = clip("Swapped from " + nameOf(s.uid), 120); s.st = "approved";
      } else { s.st = "open"; s.taker = ""; }
      s.dby = w.name; s.dt = Date.now(); await teamPut(env, t); return out();
    }
    return bad("bad_action");
  }
  if (p === "/api/x/team/closed") {
    if (!lead) return no();
    if (b.action === "add") { if (!T_DATE.test(b.date)) return bad("Pick a day."); t.closed = t.closed.filter(c => c.date !== b.date); t.closed.push({ date: b.date, name: clip(b.name, 60) || "Closed", kind: b.kind === "carrier" ? "carrier" : "closed" }); }
    else if (b.action === "del") t.closed = t.closed.filter(c => c.date !== b.date);
    else return bad("bad_action");
    t.closed.sort((a, c) => a.date < c.date ? -1 : 1); await teamPut(env, t); return out();
  }
  if (p === "/api/x/team/news") {
    if (!lead) return no();
    if (b.action === "add") { const text = clip(b.text, 600).trim(); if (!text) return bad("Write something."); t.news.push({ id: tId(), t: Date.now(), by: w.name, text, pin: !!b.pin }); }
    else if (b.action === "del") t.news = t.news.filter(n => n.id !== b.id);
    else if (b.action === "pin") { const n = t.news.find(x => x.id === b.id); if (n) n.pin = !n.pin; }
    else return bad("bad_action");
    await teamPut(env, t); return out();
  }
  if (p === "/api/x/team/cfg") {
    if (!admin) return no("Only an Admin can change team settings.");
    const c = b.cfg || {};
    if (c.min != null) t.cfg.min = Math.max(0, Math.min(50, parseInt(c.min, 10) || 0));
    if (Array.isArray(c.open)) t.cfg.open = c.open.map(Number).filter(n => n >= 0 && n <= 6);
    if (T_TIME.test(c.from)) t.cfg.from = c.from; if (T_TIME.test(c.to)) t.cfg.to = c.to;
    await teamPut(env, t); return out();
  }
  return json({ error: "not_found" }, 404);
}
// ----- site sign-in (Dec 18): pages need a signed device cookie; PINs still identify people on every API call -----
const SESS_DAYS = 30;
async function sessKey(env) {
  let k = await kvGet(env, "sess:key", null);
  if (!k) { k = crypto.randomUUID() + crypto.randomUUID(); await kvPut(env, "sess:key", k); }
  return crypto.subtle.importKey("raw", new TextEncoder().encode(k), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
const b64u = buf => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
async function sessMake(env, uid) { const exp = Date.now() + SESS_DAYS * 86400000; const v = uid + "." + exp; const sig = await crypto.subtle.sign("HMAC", await sessKey(env), new TextEncoder().encode(v)); return v + "." + b64u(sig); }
async function sessOk(env, req) {
  try {
    const m = /(?:^|;\s*)mps=([^;]+)/.exec(req.headers.get("cookie") || ""); if (!m) return null;
    const [uid, exp, sig] = decodeURIComponent(m[1]).split("."); if (!uid || !(+exp > Date.now())) return null;
    const want = await crypto.subtle.sign("HMAC", await sessKey(env), new TextEncoder().encode(uid + "." + exp));
    if (!ctEq(b64u(want), sig || "")) return null;
    if (uid !== "owner") { const st = await staffGet(env); if (!st.people.some(p => p.id === uid && !p.off)) return null; }
    return uid;
  } catch (e) { return null; }
}
const LOGIN_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow"><meta name="theme-color" content="#20262d"><title>Meehl Solutions · Sign in</title>
<style>*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#20262d;font:15px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:#161b21;padding:16px}
form{width:min(360px,100%);background:#fff;border-radius:16px;padding:22px;display:grid;gap:12px;box-shadow:0 10px 40px rgba(0,0,0,.35)}h1{margin:0;font:italic 800 24px/1.1 "Arial Black",system-ui,sans-serif;text-transform:uppercase}
p{margin:0;color:#5a6573;font-size:14px}input{font:600 22px ui-monospace,Menlo,monospace;letter-spacing:.3em;text-align:center;padding:12px;border-radius:10px;border:1px solid #d5dbe2;background:#f6f8fa}
input:focus{outline:2px solid #1d5fd1;border-color:transparent}button{font:700 16px system-ui,sans-serif;padding:13px;border:0;border-radius:10px;background:#1d5fd1;color:#fff;cursor:pointer}button[disabled]{opacity:.6}.err{color:#b4232c;font-weight:600;min-height:1.2em}</style></head>
<body><form id="f"><h1>Meehl Solutions</h1><p>Staff only. Type your PIN to sign in on this device.</p><input id="pin" type="password" inputmode="numeric" autocomplete="current-password" aria-label="PIN" autofocus><div class="err" id="e" role="alert"></div><button id="b">Sign in</button></form>
<script>
var f=document.getElementById("f"),i=document.getElementById("pin"),e=document.getElementById("e"),b=document.getElementById("b");
try{var m=/#import=([^&]+)/.exec(location.hash);if(m){var o=JSON.parse(decodeURIComponent(escape(atob(m[1]))));for(var k in o){if(k!=="packPin"&&localStorage.getItem(k)==null)localStorage.setItem(k,o[k]);}history.replaceState(null,"",location.pathname);document.querySelector("p").textContent="Settings from the old address were brought over. Type your PIN once to sign in here.";}}catch(_){ }
function go(pin,quiet){b.disabled=true;fetch("/login",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({pin:pin})}).then(function(r){return r.json().then(function(j){return [r.status,j]})}).then(function(x){
 if(x[0]===200){try{localStorage.setItem("packPin",pin)}catch(_){ } location.reload();return;}
 b.disabled=false;if(!quiet){e.textContent=(x[1]&&x[1].message)||"Wrong PIN.";i.value="";i.focus();}}).catch(function(){b.disabled=false;e.textContent="Can't reach the server. Try again.";});}
f.onsubmit=function(ev){ev.preventDefault();var p=i.value.trim();if(p)go(p);};
try{var s=localStorage.getItem("packPin");if(s)go(s,true);}catch(_){}
</script></body></html>`;
async function siteGate(req, env, url) {
  const p = url.pathname;
  if (p === "/login" && req.method === "POST") {
    const ip = req.headers.get("cf-connecting-ip") || "x"; const k = "lf:" + ip; const fails = (await kvGet(env, k, 0)) || 0;
    if (fails >= 8) return json({ error: "locked", message: "Too many wrong PINs. Wait 15 minutes and try again." }, 429);
    const b = await req.json().catch(() => ({}));
    const w = await whoForPin(env, String(b.pin || "").trim());
    if (!w) { await env.PACK_KV.put(k, JSON.stringify(fails + 1), { expirationTtl: 900 }); return json({ error: "bad_pin", message: "Wrong PIN." }, 401); }
    const tok = await sessMake(env, w.id); const sec = url.protocol === "https:" ? "; Secure" : "";
    return new Response(JSON.stringify({ ok: true, name: w.name }), { headers: { "content-type": "application/json", "set-cookie": "mps=" + encodeURIComponent(tok) + "; Path=/; Max-Age=" + SESS_DAYS * 86400 + "; HttpOnly" + sec + "; SameSite=Lax", "cache-control": "no-store" } });
  }
  if (p === "/logout") return new Response(null, { status: 302, headers: { location: "/", "set-cookie": "mps=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax" } });
  if (p === "/robots.txt") return new Response("User-agent: *\nDisallow: /\n", { headers: { "content-type": "text/plain" } });
  if (!env.PACK_KV || !env.PACK_PIN) return null; // not set up yet: leave as before
  if (await sessOk(env, req)) return null;
  const html = req.method === "GET" && !/\.(js|css|png|ico|svg|json|txt|webmanifest)$/i.test(p);
  return html ? new Response(LOGIN_PAGE, { status: 401, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } }) : new Response("Sign in first", { status: 401 });
}
