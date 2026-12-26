// ===== Phase 38: firmware updates =====
// Emails everyone who has received a Trickler: patch notes, update links and how-to steps (Patrick, Dec 23).
// Documentation updates (Patrick, Dec 25) are the same records with kind "doc": same owners, opt-outs and daily limit, own wording and tab.
// Owners come from the customer index. Releases, who was emailed and opt-outs live in one Durable Object (the PrintQueue
// class, instance "firmware"), because KV can be a minute behind and nobody may get the same email twice.
//   r:<id> release   q:<release>:<email> one person's email   b:<id> a batch handed to Resend   t:<token> -> release + email
//   x:<email> no firmware emails   i:<email> added by hand   d:<day> emails that day   hold = day Resend said stop   cfg
// KV: fw:m:<month> Trickler rows of that month of the index, fw:idx which are current, fw:way packages not delivered yet, fw:lab
const FW_EM = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;
const FW_TOK = /^[a-f0-9]{32}$/;
const FW_URL = /^https:\/\/[^\s"<>]+$/;
const FW_WAY_DAYS = 30; // a package older than this counts as received
const FW_DEF = {
  ver: "", subject: "Firmware update {version} for your Meehl Trickler", intro: "Hi {first},\n\nA new firmware version is ready for your Meehl Solutions Trickler. Here is what changed and how to install it.", notes: "", warn: "",
  links: [{ t: "Open the firmware updater", u: "https://www.meehlsolutions.com/fwupdate" }, { t: "Manual and product information", u: "https://www.meehlsolutions.com/productinfo" }],
  // from the owner's manual, Rev C, section 9.7
  steps: "Check your version first: on the Trickler, open Menu > Settings. The version shows at the bottom of the list.\nUse Chrome or Edge on a computer. Firefox and Safari can't install firmware.\nConnect the Trickler's USB-C port to the computer.\nOpen the firmware updater with the button above and choose the version.\nClick Flash Firmware. The Trickler restarts into update mode.\nClick Open Installer and choose the port named \"USB JTAG/serial debug unit\".\nIf the installer asks whether to erase the device, do not erase it. Erasing deletes your settings, calibration and profiles.\nWait for the installer to finish. The Trickler restarts on its own. Don't unplug it or turn it off during the update.",
};
// The first documentation email, ready to check. notes and warn are only used until one has been sent; ver is the document's name
const DOC_DEF = {
  ver: "Trickler Owner's Manual", subject: "New owner's manual for your Meehl Trickler",
  intro: "Hi {first},\n\nWe've rewritten the owner's manual for your Meehl Solutions Trickler, and the new one is ready to download. It replaces the manual you have now. It's worth a look even if your Trickler is already set up and running well.",
  notes: "- A quick start for first-time setup, plus a full contents list and an index\n- Pictures of the real screens, with what each button does\n- 3D pictures of the parts and how they fit together\n- A step-by-step tuning guide, with flowcharts to follow\n- Clearer calibration and troubleshooting steps\n- How to fit and use the Kernel Kicker. We recommend it with every powder, because it helps the powder flow. If your Trickler didn't come with one, email techsupport@meehlsolutions.com. It's free, and you only pay shipping.",
  warn: "This manual is written for firmware 2.0.1. To see which version you have, open Menu > Settings on the Trickler. It shows at the bottom of the list. On an older version, some screens and menu names will look different.",
  links: [{ t: "Open the new manual (PDF)", u: "https://www.meehlsolutions.com/s/Meehl-Solutions-Trickler-User-Manual.pdf" }, { t: "Update your firmware", u: "https://www.meehlsolutions.com/fwupdate" }, { t: "Product information", u: "https://www.meehlsolutions.com/productinfo" }],
  steps: "",
};
const fwKd = r => r && r.kind === "doc" ? "doc" : "fw";
// A Trickler itself, not a cover, kit, hopper or mod. "T" = bought, "P" = the $0 pre-order listing
function fwKind(sku, nm) {
  const s = String(sku || "").toUpperCase(), n = String(nm || "").trim();
  if (poIsPre(s, n)) return "P";
  if (PO_TRK_SKU.test(s) || s === "SQ5865384") return "T";
  return /^meehl solutions (powder )?trickler/i.test(n) && !/^meehl solutions (powder )?trickler\s*(cover|standard kit|ultimate kit|[-–])/i.test(n) ? "T" : "";
}
function fwRow(key, r) {
  if (r.src === "web" ? r.st !== "fulfilled" : r.st !== "label_purchased") return null; // not shipped
  let k = "", q = 0; for (const [s, n, nm] of r.it || []) { const x = fwKind(s, nm); if (x === "T") { if (k !== "T") q = 0; k = "T"; q += n || 1; } else if (x === "P" && k !== "T") { k = "P"; q += n || 1; } }
  if (!k || (k === "P" && r.src === "web")) return null; // a pre-order marked fulfilled on the website doesn't mean it shipped
  return { src: r.src, sid: r.sid || "", n: String(r.n || ""), d: r.d || "", nm: r.nm || "", em: String(r.em || "").trim().toLowerCase(), ci: r.ci || "", stt: r.stt || "", cc: r.cc || "", k, q };
}
// One small piece of work per call, so no request reads the whole order history
async function fwStep(env) {
  const meta = await custMeta(env); if (!meta || !custProgress2(meta).done) return { done: false, note: "Reading all orders" };
  const months = meta.months || [], ms = meta.ms || {}, idx = (await kvGet(env, "fw:idx", null)) || { m: {} };
  const old = months.filter(m => idx.m[m] !== (ms[m] || 1));
  if (old.length) {
    for (const m of old.slice(0, 3)) {
      const rows = []; for (const ln of ((await env.PACK_KV.get("cust:m:" + m)) || "").split("\n")) {
        if (!/trickler|MS-TRK|SQ5865384/i.test(ln)) continue; const t = ln.indexOf("\t"); try { const r = fwRow(ln.slice(0, t), JSON.parse(ln.slice(t + 1))); if (r) rows.push(r); } catch (e) {}
      }
      await kvPut(env, "fw:m:" + m, rows); idx.m[m] = ms[m] || 1;
    }
    await kvPut(env, "fw:idx", idx);
    if (old.length > 3) return { done: false, note: "Finding Trickler orders", n: months.length - old.length + 3, of: months.length };
  }
  const way = await kvGet(env, "fw:way", null);
  if (!way || Date.now() - way.at > 1800000) {
    // up to 4 pages a call: a month of labels is too slow to read in one request
    const t = Date.now(); let w = await kvGet(env, "fw:wayp", null); if (!w || t - w.at > 1800000) w = { at: t, since: new Date(t - FW_WAY_DAYS * 86400000).toISOString(), end: new Date(t).toISOString(), page: 1, pages: 1, m: {}, got: [] };
    const get = n => ssSend(env, "GET", "/labels?page_size=100&sort_by=created_at&sort_dir=desc&created_at_start=" + encodeURIComponent(w.since) + "&created_at_end=" + encodeURIComponent(w.end) + "&page=" + n), rs = [];
    if (w.page === 1) { rs.push(await get(1)); w.pages = Math.min(rs[0].pages || 1, 60); w.page = 2; }
    else { const ns = []; while (ns.length < 4 && w.page <= w.pages) ns.push(w.page++); rs.push(...await Promise.all(ns.map(get))); }
    for (const l of rs.flatMap(r => r.labels || [])) { if (!l.shipment_id || l.voided || l.status === "voided" || l.is_return_label) continue; if (l.tracking_status === "delivered") w.got.push(l.shipment_id); else w.m[l.shipment_id] = l.tracking_status || "unknown"; }
    if (w.page <= w.pages) { await kvPut(env, "fw:wayp", w); return { done: false, note: "Checking which packages were delivered (" + (w.page - 1) + " of " + w.pages + ")" }; }
    for (const s of w.got) delete w.m[s];
    await kvPut(env, "fw:way", { at: t, m: w.m }); await kvPut(env, "fw:wayp", null);
  }
  // the first pre-orders shipped on the pre-order itself; a real label tells those from ones only marked shipped
  const O = await fwOwners(env), lab = await kvGet(env, "fw:lab", {}), todo = O.rows.filter(x => x.st === "check").flatMap(x => x.sids).filter(s => !(s in lab));
  if (todo.length) {
    await Promise.all(todo.slice(0, 6).map(async s => { const r = await ssSend(env, "GET", "/labels?shipment_id=" + encodeURIComponent(s) + "&label_status=completed&page_size=10"); lab[s] = (r.labels || []).filter(l => !l.is_return_label).length; }));
    await kvPut(env, "fw:lab", lab); if (todo.length > 6) return { done: false, note: "Checking labels of early pre-orders", n: 0, of: todo.length - 6 };
  }
  return { done: true, at: meta.at };
}
async function fwOwners(env) {
  const meta = await custMeta(env), rows = (await Promise.all(((meta && meta.months) || []).map(m => kvGet(env, "fw:m:" + m, [])))).flat();
  const way = ((await kvGet(env, "fw:way", null)) || { m: {} }).m, lab = await kvGet(env, "fw:lab", {}), rel = await kvGet(env, "po:rel", {});
  const line = new Map((((await kvGet(env, "po:line", null)) || {}).rows || []).map(x => [x.n, x.st]));
  const ord = new Map(); // one order can be in ShipStation (more than once) and on the website
  for (const r of rows) {
    if (r.k === "P" && !lab[r.sid] && (rel[r.n] || /bought|released|cancelled/.test(line.get(r.n) || ""))) continue; // only marked shipped, and they bought under another order or gave up the spot
    const key = r.n || r.sid, o = ord.get(key) || { n: r.n, d: r.d, nm: "", em: "", ci: "", stt: "", cc: "", k: "P", q: 0, sids: [] }; ord.set(key, o);
    if (r.k === "T" && o.k === "P") { o.k = "T"; o.q = 0; } if (r.k === o.k) o.q = Math.max(o.q, r.q);
    for (const f of ["nm", "em", "ci", "stt", "cc"]) o[f] = o[f] || r[f]; if (r.sid) o.sids.push(r.sid); if (r.d && r.d < o.d) o.d = r.d;
  }
  const by = new Map(), noem = [], nks = new Set();
  for (const o of ord.values()) {
    const st = o.k === "P" && !o.sids.some(s => lab[s]) ? "check" : o.sids.length && o.sids.every(s => way[s]) ? "way" : "own";
    if (!FW_EM.test(o.em)) { if (st !== "check") noem.push({ n: o.n, nm: o.nm, d: o.d, em: o.em, nk: poNk(o) }); continue; }
    const p = by.get(o.em) || { em: o.em, nm: o.nm, n: o.n, d: o.d, cc: o.cc, q: 0, st, sids: [] }; by.set(o.em, p); nks.add(poNk(o));
    const rank = { check: 0, way: 1, own: 2 }; if (st !== "check") p.q += o.q; if (rank[st] > rank[p.st]) p.st = st;
    if (o.d >= p.d) { p.d = o.d; p.n = o.n; p.nm = o.nm || p.nm; } if (st === "check") p.sids.push(...o.sids);
  }
  return { rows: [...by.values()].sort((a, b) => a.d < b.d ? 1 : -1), noem: noem.filter(x => !x.nk || !nks.has(x.nk)).map(({ nk, ...x }) => x) };
}
// Who gets this release now: received one or added by hand, didn't opt out, not already on its list
function fwList(O, S, have, skip) {
  const x = new Set(S.out.map(o => o.em)), h = new Set(have || []), sk = new Set((skip || []).map(e => String(e).toLowerCase())), seen = new Set(), l = [];
  for (const p of [...O.rows.filter(r => r.st === "own"), ...S.inc]) { if (x.has(p.em) || h.has(p.em) || sk.has(p.em) || seen.has(p.em)) continue; seen.add(p.em); l.push({ em: p.em, nm: p.nm || "", n: p.n || "" }); }
  return l;
}
async function fwStore(env, body) { return (await env.PRINTQ.get(env.PRINTQ.idFromName("firmware")).fetch("https://fw/fwstore", { method: "POST", body: JSON.stringify(body) })).json(); }
const fwRand = () => crypto.randomUUID().replace(/-/g, "");
// Only storage is awaited inside an operation, so two of them can't mix
async function fwDO(st, req) {
  const b = await req.json().catch(() => ({})), now = Date.now(), J = o => new Response(JSON.stringify(o == null ? null : o), { headers: { "content-type": "application/json" } });
  const vals = async p => [...(await st.list({ prefix: p })).values()], got = b.rid ? await st.get("r:" + b.rid) : null, rel = got && b.kind && fwKd(got) !== b.kind ? null : got, // a firmware request can't touch a documentation update, or the other way round
    qk = em => "q:" + b.rid + ":" + em;
  if (b.op === "state") {
    const rs = (await vals("r:")).sort((x, y) => y.t - x.t);
    for (const r of rs) { const c = r.c = { n: 0, wait: 0, sent: 0, fail: 0, out: 0, unsure: 0, o: 0, c: 0 }; for (const q of await vals("q:" + r.id + ":")) { c.n++; c[q.st === "busy" ? "wait" : q.st]++; if (q.o) c.o++; if (q.c) c.c++; } }
    return J({ rels: rs, out: await vals("x:"), inc: await vals("i:"), cfg: Object.assign({ daily: 80 }, await st.get("cfg")), today: (await st.get("d:" + b.day)) || 0, hold: (await st.get("hold")) === b.day });
  }
  if (b.op === "live") return J({ sending: (await vals("r:")).some(r => r.st === "sending"), cfg: Object.assign({ daily: 80 }, await st.get("cfg")), hold: (await st.get("hold")) === b.day });
  // One count for both kinds of email: d: firmware, p: pre-orders. Room is checked and taken in the same step
  const num = async k => (await st.get(k)) || 0, add = async (k, n) => st.put(k, Math.max(0, (await num(k)) + n)), preN = async () => Math.max(await num("p:" + b.day), b.pre || 0);
  const drop = async x => { for (let i = 0; i < x.ems.length; i++) await st.delete("m:" + x.id + ":" + i); await st.delete("b:" + x.id); };
  if (b.op === "take") { const p = await preN(), f = await num("d:" + b.day); if (p + f + b.n > b.limit) return J({ full: true, used: p + f }); await st.put("p:" + b.day, p + b.n); return J({ ok: true }); }
  if (b.op === "give") { await add("p:" + b.day, -b.n); return J({ ok: true }); }
  if (b.op === "cfg") { await st.put("cfg", { daily: b.daily }); return J({ ok: true }); }
  if (b.op === "save") {
    if (b.rid && !rel) return J({ error: "not_found" }); if (rel && rel.st !== "draft") return J({ error: "sent" });
    const r = Object.assign(rel || Object.assign({ id: (b.kind === "doc" ? "doc" : "fw") + fwRand().slice(0, 10), st: "draft", t: now, by: b.by }, b.kind === "doc" ? { kind: "doc" } : {}), b.doc, { ed: now }); await st.put("r:" + r.id, r); return J({ rel: r });
  }
  if (b.op === "del") { if (!rel) return J({ error: "not_found" }); if (rel.st !== "draft") return J({ error: "sent" }); await st.delete("r:" + b.rid); return J({ ok: true }); }
  if (b.op === "people") return J({ rel, people: (await vals("q:" + b.rid + ":")).map(({ tok, ...q }) => q) });
  if (b.op === "add") { // start sending, or add people to one already sent
    if (!rel) return J({ error: "not_found" }); let n = 0;
    for (const p of b.people) { if (await st.get(qk(p.em)) || await st.get("x:" + p.em)) continue; const tok = fwRand(); await st.put(qk(p.em), Object.assign({}, p, { st: "wait", tok, by: b.by })); await st.put("t:" + tok, { rid: b.rid, em: p.em }); n++; }
    if (n) { rel.st = "sending"; rel.base = b.base; rel.sentBy = rel.sentBy || b.by; rel.start = rel.start || now; delete rel.err; delete rel.end; await st.put("r:" + b.rid, rel); } return J({ ok: true, n });
  }
  if (b.op === "pause" || b.op === "resume") {
    if (!rel || rel.st !== (b.op === "pause" ? "sending" : "paused")) return J({ error: "bad_state" });
    rel.st = b.op === "pause" ? "paused" : "sending"; delete rel.err; if (b.op === "resume") await st.delete("hold"); await st.put("r:" + b.rid, rel); return J({ ok: true });
  }
  if (b.op === "person") {
    const em = b.em; if (b.act === "out") await st.put("x:" + em, { em, t: now, by: b.by }); else if (b.act === "in") await st.delete("x:" + em);
    else if (b.act === "add") await st.put("i:" + em, { em, nm: b.nm || "", t: now, by: b.by }); else if (b.act === "unadd") await st.delete("i:" + em); return J({ ok: true });
  }
  if (b.op === "claim") {
    if ((await st.get("hold")) === b.day) return J(null);
    for (const r of (await vals("r:")).filter(r => r.st === "sending").sort((x, y) => x.start - y.start)) {
      const save = q => st.put("q:" + r.id + ":" + q.em, q), bs = (await vals("b:")).filter(x => x.rid === r.id); let live = false;
      const room = async () => { const d = await num("d:" + b.day); return Math.min(b.daily - d, b.limit - (await preN()) - d); };
      for (const x of bs) {
        if (now - x.t < 180000) { live = true; continue; }
        const ppl = await Promise.all(x.ems.map(em => st.get("q:" + r.id + ":" + em)));
        if (!x.load) { for (const q of ppl) { q.st = "wait"; await save(q); } for (const d of x.days) await add("d:" + d, -x.ems.length); await drop(x); continue; } // never handed to Resend
        // handed to Resend with no answer: send the very same emails again with the same key, which Resend honors for 24 hours
        if (now - x.first > 82800000) { for (const q of ppl) { q.st = "unsure"; q.err = "No answer from the email service, so this may or may not have gone out"; await save(q); } await drop(x); continue; }
        if (!x.days.includes(b.day)) { if (x.ems.length > await room()) { live = true; continue; } await add("d:" + b.day, x.ems.length); x.days.push(b.day); } // it may only go out today, so it counts today too
        x.t = now; await st.put("b:" + x.id, x); return J({ bid: x.id, retry: true, msgs: await Promise.all(x.ems.map((e, i) => st.get("m:" + x.id + ":" + i))) });
      }
      if (live) return J(null);
      const w = []; for (const q of await vals("q:" + r.id + ":")) { if (q.st !== "wait") continue; if (await st.get("x:" + q.em)) { q.st = "out"; await save(q); continue; } w.push(q); }
      if (!w.length) { r.st = "done"; r.end = now; await st.put("r:" + r.id, r); continue; }
      const left = await room(); if (left <= 0) return J({ full: true });
      const all = w.filter(q => !q.solo), take = all.length ? all.slice(0, Math.min(25, left)) : w.slice(0, 1);
      const x = { id: fwRand(), rid: r.id, t: now, first: now, days: [b.day], ems: take.map(q => q.em) };
      for (const q of take) { q.st = "busy"; await save(q); } await st.put("b:" + x.id, x); await add("d:" + b.day, take.length); return J({ bid: x.id, rel: r, people: take });
    }
    return J(null);
  }
  if (b.op === "load") { const x = await st.get("b:" + b.bid); if (!x || x.load) return J({ error: "not_found" }); for (let i = 0; i < b.msgs.length; i++) await st.put("m:" + x.id + ":" + i, b.msgs[i]); x.load = true; await st.put("b:" + x.id, x); return J({ ok: true }); }
  if (b.op === "result") { // sent, unsure, bad (an address was refused), keep (still no answer to an earlier try), or else back in line
    const x = await st.get("b:" + b.bid); if (!x) return J({ error: "not_found" }); const r = await st.get("r:" + x.rid);
    if (!b.keep) for (let i = 0; i < x.ems.length; i++) { const k = "q:" + x.rid + ":" + x.ems[i], q = await st.get(k); if (b.sent) { q.st = "sent"; q.t = now; q.id = (b.ids || [])[i] || ""; } else if (b.unsure) { q.st = "unsure"; q.err = b.unsure; } else if (b.bad && x.ems.length === 1) { q.st = "fail"; q.err = b.bad; } else { q.st = "wait"; if (b.bad) q.solo = 1; } await st.put(k, q); }
    if (!b.sent && !b.unsure && !b.keep) for (const d of x.days) await add("d:" + d, -x.ems.length);
    if (b.hold) await st.put("hold", b.hold); if (b.stop && r && r.st === "sending") { r.st = "paused"; r.err = b.stop; await st.put("r:" + r.id, r); }
    if (!b.keep) await drop(x); return J({ ok: true });
  }
  // links in the emails
  const t = await st.get("t:" + b.tok); if (!t) return J(null); const k = "q:" + t.rid + ":" + t.em, q = await st.get(k), r = await st.get("r:" + t.rid);
  if (b.op === "hit" && q) { if (b.kind === "c") q.c = q.c || now; q.o = q.o || now; await st.put(k, q); return J({ url: ((r.links || [])[b.i] || r.links[0]).u }); }
  if (b.op === "optout") { await st.put("x:" + t.em, { em: t.em, t: now, by: "Customer" }); return J({ ok: true }); }
  if (b.op === "who") return J({ out: !!(await st.get("x:" + t.em)) });
  return J(null);
}
function fwDoc(b) {
  const s = (v, n) => clip(String(v == null ? "" : v).replace(/\r/g, ""), n).trim();
  return { ver: s(b.ver, 30), subject: s(b.subject, 180), intro: s(b.intro, 3000), notes: s(b.notes, 12000), warn: s(b.warn, 1500), steps: s(b.steps, 6000), links: (Array.isArray(b.links) ? b.links : []).slice(0, 6).map(l => ({ t: s(l && l.t, 80), u: s(l && l.u, 500) })).filter(l => l.t || l.u) };
}
function fwBad(d) {
  const doc = fwKd(d) === "doc";
  if (!d.ver) return doc ? "Add the document's name." : "Add the firmware version."; if (!d.subject) return "Add a subject."; if (!d.notes) return doc ? "Add what's new in the document." : "Add the patch notes.";
  if (!d.links.length) return "Add at least one link, so people can get the " + (doc ? "document." : "update."); const l = d.links.find(l => !l.t || !FW_URL.test(l.u)); if (l) return "Each link needs a name and an address that starts with https:// (" + (l.t || l.u) + ")."; if (!d.steps && !doc) return "Add the steps for updating."; return "";
}
function fwMail(d, p, base, tok) {
  const first = poFirst(p.nm), doc = fwKd(d) === "doc", fill = t => String(t || "").replace(/\{(first|version|document)\}/g, (m, k) => k === "first" ? first : d.ver), F = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;";
  const url = i => tok ? base + "/t/fc/" + tok + "?l=" + i : d.links[i].u, off = tok ? base + "/t/fu/" + tok : "";
  const paras = t => fill(t).split(/\n{2,}/).filter(x => x.trim()).map(x => '<p style="margin:0 0 16px">' + poEsc(x.trim()).replace(/\n/g, "<br>") + "</p>").join("");
  const lines = t => fill(t).split("\n").map(x => x.trim()).filter(Boolean), steps = lines(d.steps).map(x => x.replace(/^\d+[.)]\s+/, ""));
  let notes = "", ul = false; for (const x of lines(d.notes)) { const li = /^[-*•]\s+(.*)/.exec(x); if (!li && ul) { notes += "</ul>"; ul = false; } if (li) { if (!ul) { notes += '<ul style="margin:0 0 16px;padding-left:22px">'; ul = true; } notes += '<li style="margin:0 0 7px">' + poEsc(li[1]) + "</li>"; } else notes += /^#+\s*/.test(x) ? '<div style="font-weight:700;margin:14px 0 6px">' + poEsc(x.replace(/^#+\s*/, "")) + "</div>" : '<p style="margin:0 0 12px">' + poEsc(x) + "</p>"; } if (ul) notes += "</ul>";
  const h2 = t => '<h2 style="margin:26px 0 12px;font-size:19px;line-height:1.3;color:#161b21">' + t + "</h2>", IMG = "https://images.squarespace-cdn.com/content/v1/6910fffd64ee25558d6d1079/";
  const btn = d.links.length ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 14px"><tr><td align="center" bgcolor="#1d5fd1" style="border-radius:10px"><a href="' + poEsc(url(0)) + '" style="display:block;padding:16px 22px;' + F + 'font-size:17px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">' + poEsc(d.links[0].t) + " &rarr;</a></td></tr></table>" : "";
  const more = d.links.slice(1).map((l, i) => '<p style="margin:0 0 10px;text-align:center"><a href="' + poEsc(url(i + 1)) + '" style="color:#1d5fd1">' + poEsc(l.t) + "</a></p>").join("");
  const warn = d.warn ? '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;background:#fdf1d8;border-left:4px solid #8a5a00;border-radius:8px"><tr><td style="' + F + 'padding:14px 18px;font-size:15px;line-height:1.55;color:#161b21"><b>Important:</b> ' + poEsc(fill(d.warn)).replace(/\n/g, "<br>") + "</td></tr></table>" : "";
  const why = "You are getting this because our records show you have a Meehl Solutions Trickler.", stop = "Stop Trickler update emails";
  const help = doc ? "Questions about your Trickler? Email techsupport@meehlsolutions.com, or just reply to this email." : "Need a hand? Just reply to this email.";
  const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>' + poEsc(fill(d.subject)) + '</title></head><body style="margin:0;padding:0;background:#eef1f5"><div style="display:none;max-height:0;overflow:hidden;opacity:0">What' + (doc ? "&#39;s new in the " : " changed in ") + poEsc(d.ver) + (doc ? " and where to get it." : " and how to install it.") + '</div>'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1f5"><tr><td align="center" style="padding:24px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden">'
    + '<tr><td style="padding:16px 24px;border-bottom:1px solid #e3e8ee"><img src="' + IMG + 'b1bd6bda-558e-49c8-a299-2764fb35e167/Maine-logo.png?format=300w" width="84" height="84" alt="Meehl Solutions" style="display:block;border:0"></td></tr>'
    + '<tr><td style="padding:28px 26px 26px;' + F + 'font-size:16px;line-height:1.6;color:#161b21"><h1 style="margin:0 0 18px;font-size:27px;line-height:1.2;font-weight:800">' + (doc ? "" : "Trickler firmware ") + poEsc(d.ver) + "</h1>"
    + paras(d.intro) + h2("What&#39;s new") + notes + btn + more + warn + (steps.length ? h2(doc ? "Where to start" : "How to update") + '<ol style="margin:0;padding-left:24px">' + steps.map(x => '<li style="margin:0 0 9px">' + poEsc(x) + "</li>").join("") + "</ol>" : "") + "</td></tr>"
    + '<tr><td style="padding:20px 26px 24px;' + F + 'font-size:12px;line-height:1.5;color:#5a6573;border-top:1px solid #e3e8ee">' + poEsc(help) + '<br><br>' + why + (off ? ' <a href="' + poEsc(off) + '" style="color:#5a6573">' + stop + "</a>" : "") + "</td></tr></table></td></tr></table>"
    + (tok ? '<img src="' + poEsc(base + "/t/fo/" + tok + ".gif") + '" width="1" height="1" alt="" style="display:block;border:0">' : "") + "</body></html>";
  const text = [fill(d.intro), "WHAT'S NEW IN " + d.ver, fill(d.notes), d.links.map(l => l.t + ": " + l.u).join("\n"), d.warn ? "IMPORTANT: " + fill(d.warn) : "", steps.length ? (doc ? "WHERE TO START" : "HOW TO UPDATE") : "", steps.map((x, i) => (i + 1) + ". " + x).join("\n"), help, why + (off ? " " + stop + ": " + off : "")].filter(Boolean).join("\n\n");
  return { subject: fill(d.subject), html, text };
}
async function fwFrom(env) { return Object.assign({ from: "Meehl Solutions <orders@meehlsolutions.com>" }, (await kvGet(env, "set:mail", null)) || {}); }
function fwMsg(set, d, p, base, tok, kind) {
  const m = fwMail(d, p, base, tok), o = { from: set.from, to: [p.em], subject: m.subject, html: m.html, text: m.text, tags: [{ name: "kind", value: kind }] }; if (set.reply_to) o.reply_to = set.reply_to;
  if (tok) o.headers = { "List-Unsubscribe": "<" + base + "/t/fu/" + tok + ">", "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" }; return o;
}
const fwResend = (env, path, body, key) => fetch("https://api.resend.com/emails" + path, { method: "POST", headers: Object.assign({ authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json" }, key ? { "idempotency-key": key } : {}), body: JSON.stringify(body) });
// Pre-order emails take their share of the day's allowance here before they send. If the count can't be read, nothing is sent
async function fwTake(env, n, pre, limit) { if (!env.PRINTQ) return pre + n > limit ? { full: true, used: pre } : { ok: true }; try { return await fwStore(env, { op: "take", day: dayKey(), n, pre, limit }); } catch (e) { return { error: "count" }; } }
async function fwGive(env, n, day) { if (env.PRINTQ) await fwStore(env, { op: "give", day, n }).catch(() => {}); }
// Sends the next emails in line, 25 at a time. The cron calls it every 2 minutes, so a long list carries on by itself day after day
async function fwTick(env, times) {
  if (!env.PRINTQ || !env.RESEND_API_KEY || !env.PACK_KV) return { sent: 0 }; let sent = 0; const day = dayKey();
  const S = await fwStore(env, { op: "live", day }); if (!S.sending || S.hold) return { sent };
  const lim = { daily: S.cfg.daily, limit: (await poCfg(env)).daily, pre: (await kvGet(env, "po:day:" + day, { n: 0 })).n || 0 }, set = await fwFrom(env); // pre-order emails share the same daily allowance
  for (let i = 0; i < times; i++) {
    const c = await fwStore(env, Object.assign({ op: "claim", day }, lim)); if (!c || c.full) break; const done = x => fwStore(env, Object.assign({ op: "result", bid: c.bid }, x));
    const msgs = c.msgs || c.people.map(p => fwMsg(set, c.rel, p, c.rel.base, p.tok, fwKd(c.rel) === "doc" ? "documentation" : "firmware"));
    if (!c.retry && !(await fwStore(env, { op: "load", bid: c.bid, msgs })).ok) break; // saved first, so a second try is the same to the letter
    let r, t = ""; try { r = await fwResend(env, "/batch", msgs, "fw-" + c.bid); t = await r.text(); } catch (e) { break; } // no answer: the claim asks again with the same key
    let j = {}; try { j = JSON.parse(t); } catch (e) {} const why = clip(j.message || j.name || "HTTP " + r.status, 200), keep = !!c.retry; // on a second try a refusal says nothing about the first one
    if (r.ok) { await done({ sent: true, ids: (j.data || []).map(x => x && x.id) }); sent += msgs.length; continue; }
    if (/quota/.test(j.name || "")) { await done({ keep, hold: day }); break; }
    if (r.status === 429) { await done({ keep }); break; } // too fast: back in line, so opt-outs are checked again
    if (r.status >= 500 || j.name === "concurrent_idempotent_requests") break;
    if (r.status === 409) { await done({ unsure: "The email service already had this one, so it may or may not have gone out" }); continue; }
    if (r.status === 400 || r.status === 422) { await done({ bad: why }); continue; } // one bad address refuses the whole batch: try them one by one
    await done({ keep, stop: "The email service refused it: " + why }); break;
  }
  return { sent };
}
async function fwPublic(req, env, url, ctx) {
  const m = /^\/t\/f([ocu])\/([^/]+?)(\.gif)?$/.exec(url.pathname); if (!m) return null; const [, kind, tok] = m, ok = FW_TOK.test(tok) && env.PRINTQ, nc = { "cache-control": "no-store", "x-robots-tag": "noindex" };
  if (kind === "o") { if (ok) { const p = fwStore(env, { op: "hit", tok, kind: "o" }).catch(() => {}); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; } return new Response(PO_GIF, { headers: Object.assign({ "content-type": "image/gif" }, nc) }); }
  if (kind === "c") { let u = FW_DEF.links[0].u; if (ok) { const r = await fwStore(env, { op: "hit", tok, kind: "c", i: parseInt(url.searchParams.get("l"), 10) || 0 }).catch(() => null); if (r && FW_URL.test(r.url || "")) u = r.url; } return new Response(null, { status: 302, headers: Object.assign({ location: u }, nc) }); }
  const H = (body, st) => new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Meehl Solutions</title><style>body{margin:0;background:#eef1f4;color:#161b21;font:16px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif}main{max-width:480px;margin:40px auto;padding:0 16px}.card{background:#fff;border:1px solid #d5dbe2;border-radius:14px;padding:22px}h1{font-size:22px;margin:0 0 10px}button{width:100%;font:700 16px inherit;padding:13px;border:0;border-radius:10px;background:#20262d;color:#fff;cursor:pointer}</style></head><body><main><div class="card">' + body + "</div></main></body></html>", { status: st || 200, headers: Object.assign({ "content-type": "text/html; charset=utf-8" }, nc) });
  const w = ok ? await fwStore(env, { op: "who", tok }) : null; if (!w) return H("<h1>This link isn't valid</h1><p>Reply to our email and we'll take you off the list.</p>", 404);
  if (req.method === "POST") { await fwStore(env, { op: "optout", tok }); w.out = true; }
  return H(w.out ? "<h1>You're off the list</h1><p>We won't email you about new Trickler firmware or manuals again. If you change your mind, just reply to our email.</p>" : "<h1>Stop Trickler update emails?</h1><p>You won't hear from us when new firmware or an updated manual for your Trickler comes out.</p><form method=\"post\"><button type=\"submit\">Stop Trickler update emails</button></form>"); // mail scanners open links, so only the button counts
}
async function fw38(req, env, url, w, b) {
  if (!env.PACK_KV || !env.PRINTQ) return json({ error: "not_configured", message: "Firmware emails need the PACK_KV and PRINTQ bindings." }, 501);
  const kind = url.pathname.startsWith("/api/x/doc/") ? "doc" : "fw", op = url.pathname.slice(("/api/x/" + kind + "/").length), docOf = x => Object.assign(fwDoc(x), kind === "doc" ? { kind } : {}), post = req.method === "POST", bad = (m, s, e) => json({ error: e || "bad_body", message: m }, s || 400), rid = clip(b && b.id, 40);
  const state = async x => { const S = await fwStore(env, { op: "state", day: dayKey() }); return json(Object.assign({ ok: true, mail: !!env.RESEND_API_KEY, def: FW_DEF, docDef: DOC_DEF }, S, x)); };
  if (kind === "doc" && (!post || op === "cfg" || op === "person")) return bad("Not found", 404, "not_found"); // the list, the owners and the limit are shared: they stay under /fw/
  if (!post) {
    if (op === "state") return state();
    if (op === "owners") { let prog; try { prog = await fwStep(env); } catch (e) { prog = { done: false, err: clip(String(e.message || e), 200) }; } const O = await fwOwners(env); return json({ prog, rows: O.rows.map(({ sids, ...x }) => x), noem: O.noem }); }
    if (op === "people") { if (!url.searchParams.get("id")) return json({ rel: null, people: [] }); const r = await fwStore(env, { op: "people", rid: clip(url.searchParams.get("id"), 40) }); return r.rel ? json(r) : bad("That update isn't there any more.", 404, "not_found"); }
    return bad("Not found", 404, "not_found");
  }
  const say = r => r.error === "sent" ? bad("This update was already sent, so it can't be changed. Start a new one.", 409, "sent") : bad("That didn't work. Refresh and try again.", 409, r.error);
  if (op === "preview") { const m = fwMail(docOf(b), { nm: clip(b.name, 60) || "Sam" }, "", ""), s = await fwFrom(env); return json({ from: s.from, reply_to: s.reply_to || "", subject: m.subject, html: m.html, text: m.text }); }
  if (op === "save") { const r = await fwStore(env, { op: "save", rid, kind, doc: fwDoc(b), by: w.name }); return r.error ? say(r) : state({ id: r.rel.id }); }
  if (op === "delete") { const r = await fwStore(env, { op: "del", rid, kind }); return r.error ? say(r) : state(); }
  if (op === "cfg") { const n = Math.round(+b.daily); if (!(n >= 1 && n <= 5000)) return bad("The daily limit must be 1 to 5000."); await fwStore(env, { op: "cfg", daily: n }); return state(); }
  if (op === "person") { const em = String(b.em || "").trim().toLowerCase(); if (!FW_EM.test(em) || !/^(out|in|add|unadd)$/.test(b.act)) return bad("That isn't an email address."); await fwStore(env, { op: "person", em, act: b.act, nm: clip(b.nm, 60), by: w.name }); return state(); }
  if (op === "pause" || op === "resume") { const r = await fwStore(env, { op, rid, kind }); return r.error ? say(r) : state(); }
  if (op !== "test" && op !== "send") return bad("Not found", 404, "not_found");
  if (!env.RESEND_API_KEY) return bad("Email sending isn't set up (RESEND_API_KEY).", 501, "mail_not_configured");
  if (op === "test") {
    const to = String(b.to || "").trim(), d = docOf(b), e = fwBad(d); if (!FW_EM.test(to)) return bad("Type the address for the test email."); if (e) return bad(e);
    const m = fwMsg(await fwFrom(env), d, { em: to, nm: w.name }, "", "", kind === "doc" ? "documentation_test" : "firmware_test"); m.subject = "[Test] " + m.subject; const r = await fwResend(env, "", m), j = await r.json().catch(() => ({}));
    return r.ok ? json({ ok: true }) : bad("The email service refused it: " + (j.message || r.status), 502, "send_failed");
  }
  const S = await fwStore(env, { op: "state", day: dayKey() }), rel = S.rels.find(r => r.id === rid && fwKd(r) === kind); if (!rel) return bad("That update isn't there any more.", 404, "not_found");
  if (!/^(draft|done)$/.test(rel.st)) return bad("This update is already being sent.", 409, "busy"); const e = fwBad(rel); if (e) return bad(e);
  const t0 = Date.now(); let prog = await fwStep(env); while (!prog.done && prog.note !== "Reading all orders" && Date.now() - t0 < 20000) prog = await fwStep(env); if (!prog.done) return bad("The owner list is still loading. Try again in a moment.", 409, "loading");
  const have = (await fwStore(env, { op: "people", rid })).people.map(q => q.em), list = fwList(await fwOwners(env), S, have, Array.isArray(b.skip) ? b.skip.slice(0, 5000) : []);
  if (list.length !== b.expect) return bad("The owner list changed: it's now " + list.length + " people. Check it and send again.", 409, "changed"); if (!list.length) return bad("No one is left to email.");
  await fwStore(env, { op: "add", rid, people: list, by: w.name, base: url.origin }); await fwTick(env, 1).catch(e => console.log("fw send", e && e.message)); return state({ queued: list.length });
}
// ===== Phase 38 end =====
