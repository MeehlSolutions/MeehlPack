// ===== Phase 14 start: Trickler pre-order line, invite batches, tracked order-update emails, public banner status =====
const PO_V = 4;
const PO_PRE_SKU = new Set(["MS-TRK-PRE", "MS-TRK-PRE-FX123", "SQ7382314", "SQ5516793", "SQ3354348"]);
const PO_TRK_SKU = /^MS-TRK(-(STD|ULT))?(-FX123)?(-CVR)?$/;
const poIsPre = (sku, nm) => PO_PRE_SKU.has(String(sku || "").toUpperCase()) || (/pre[ -]?order/i.test(nm || "") && /trickler/i.test(nm || ""));
const poIsTrk = (sku, nm) => !poIsPre(sku, nm) && (PO_TRK_SKU.test(String(sku || "").toUpperCase()) || /^meehl solutions trickler( ·|$)/i.test(String(nm || "").trim()));
const PO_TOK = /^[A-Za-z0-9._-]{8,60}$/;
const PO_DEF = {
  through: 1960, legacyThrough: 1960, size: 50, remind: 4, daily: 100, updated: "2026-12-16",
  buyUrl: "https://www.meehlsolutions.com/preorder/p/meehsolutionstrickler",
  legacy: ["3922"], skip: ["2578"],
  subject: "Your Meehl Trickler pre-order #{order} is ready",
  body: "Hi {first},\n\nGood news: your Meehl Solutions Trickler pre-order #{order} (placed {date}) is ready, and you can buy it now.\n\n{buy_link}\n\nYour pre-order saved your place in line, but no payment was taken, so this step is what gets your Trickler on its way. {qty_line}\n\nIf you've changed your mind, just reply to this email and let us know so we can offer your spot to the next person.\n\nThank you for your patience,\nMeehl Solutions",
  waves: [[1449, "2026-11-17"], [1547, "2026-11-25"], [1701, "2026-12-06"], [1823, "2026-12-11"], [1960, "2026-12-16"]],
  csubject: "Your Meehl Trickler pre-order #{order}: are you still interested?",
  cbody: "Hi {first},\n\nWe tried to contact you to let you know that your Meehl Solutions Trickler pre-order #{order} (placed {date}) is ready to buy, and we haven't seen an order come through yet.\n\nIf you still want it, you can buy it here:\n\n{buy_link}\n\nIf you've changed your mind, that's no problem. Let us know here so we can offer your spot to the next person:\n\n{release_link}\n\nIf you already bought one under a different email, just reply and tell us.\n\nThank you,\nMeehl Solutions",
  rsubject: "Reminder: your Meehl Trickler pre-order #{order} is still waiting",
  rbody: "Hi {first},\n\nA quick reminder that your Meehl Solutions Trickler pre-order #{order} (placed {date}) is ready to buy.\n\n{buy_link}\n\nIf you've already bought it under another email, or you've changed your mind, just reply and let us know.\n\nThank you,\nMeehl Solutions",
};
const PO_GIF = Uint8Array.from(atob("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7"), c => c.charCodeAt(0));
const poNorm = s => String(s || "").toLowerCase().replace(/[^a-z]/g, "");
const poNk = r => { const n = poNorm(r.nm); return n.length > 3 ? n + "|" + poNorm(r.ci) + "|" + poNorm(r.stt) : ""; };
const poEsc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
async function poCfg(env) { const c = Object.assign({}, PO_DEF, (await kvGet(env, "po:cfg", null)) || {}); if (typeof c.cbody === "string") c.cbody = c.cbody.replace(PO_OLD_CLINE, PO_DEF.cbody.split("\n\n")[1]); return c; }
const PO_OLD_CLINE = "On {invited} we let you know that your Meehl Solutions Trickler pre-order #{order} (placed {date}) was ready to buy, and we haven't seen an order come through yet.";
function poDateTxt(d) { const t = Date.parse(String(d || "").slice(0, 10) + "T20:00:00Z"); return isNaN(t) ? "" : new Date(t).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }); }

// Build the pre-order line from the customer index (KV cust:idx: every ShipStation shipment + Squarespace order)
// mark one $0 pre-order fulfilled in Squarespace by its order number (no customer email)
async function poFulfillNum(env, n, why) {
  if (!env.SQUARESPACE_API_KEY) return { ok: false, err: "no Squarespace key" };
  const src = await kvGet(env, "po:src", {}); let sid = "";
  for (const [k, x] of Object.entries(src)) if (k.startsWith("sq:") && x && String(x.n) === String(n)) { sid = k.slice(3); if (x.st === "fulfilled") return { ok: true, already: true }; break; }
  if (!sid) return { ok: false, err: "order #" + n + " not found in the website orders" };
  const r = await fetch("https://api.squarespace.com/1.0/commerce/orders/" + encodeURIComponent(sid) + "/fulfillments", { method: "POST", headers: { authorization: "Bearer " + env.SQUARESPACE_API_KEY, "content-type": "application/json", "user-agent": "MeehlPackStation/1.0" }, body: JSON.stringify({ shouldSendNotification: false, shipments: [{ shipDate: new Date().toISOString(), carrierName: "Not shipped: pre-order released", service: clip(why || "Cancelled at the customer's request (released their pre-order spot)", 100), trackingNumber: "RELEASED-" + n }] }) });
  if (!(r.ok || r.status === 204)) { const t = await r.text().catch(() => ""); return { ok: false, err: "HTTP " + r.status + " " + clip(t, 140) }; }
  src["sq:" + sid].st = "fulfilled"; await kvPut(env, "po:src", src); return { ok: true };
}
async function poBuild(env, force) {
  const meta = await custMeta(env);
  const prog = meta ? custProgress2(meta) : null;
  const cached0 = await kvGet(env, "po:line", null);
  if (!meta || !prog.done) return cached0 ? Object.assign(cached0, { prog }) : { rows: [], err: "no_index", at: null, prog };
  const idx = { at: meta.srcAt || meta.at, rows: await kvGet(env, "po:src", {}) };
  const cached = cached0;
  const inv = await kvGet(env, "po:inv", {}); const cfg = await poCfg(env); const rel = await kvGet(env, "po:rel", {});
  const sig = (idx.at || 0) + ":" + (cfg.legacyThrough) + ":" + Object.keys(inv).length + ":" + (cfg.skip || []).join(",") + ":" + (cfg.legacy || []).join(",") + ":" + (inv._u || 0) + ":" + Object.keys(rel).length + ":" + JSON.stringify(cfg.waves || []);
  if (cached && !force && cached.sig === sig && cached.v === PO_V) return Object.assign(cached, { prog });
  const pre = [], byEm = {}, byNk = {};
  for (const [rk, r] of Object.entries(idx.rows || {})) {
    let pq = 0, tq = 0;
    for (const it of r.it || []) { const [sku, q, nm] = it; if (poIsPre(sku, nm)) pq += q || 1; else if (poIsTrk(sku, nm)) tq += q || 1; }
    if (r.src === "web" && pq && !tq) pre.push({ r, q: pq, sid: rk.slice(3) });
    if (tq && (r.src !== "web" || (r.tot || 0) > 0) && !/^(cancel+ed)$/.test(r.st)) {
      const b = { n: r.n, d: r.d, q: tq, src: r.src };
      const em = String(r.em || "").trim().toLowerCase(); if (em) (byEm[em] = byEm[em] || []).push(b);
      const k = poNk(r); if (k) (byNk[k] = byNk[k] || []).push(b);
    }
  }
  const skip = new Set((cfg.skip || []).map(String)), legacy = new Set((cfg.legacy || []).map(String));
  const seen = new Set(); const rows = [];
  for (const { r, q, sid } of pre) {
    const n = String(r.n || ""); if (!n || seen.has(n)) continue; seen.add(n);
    const em = String(r.em || "").trim().toLowerCase();
    const cands = [...new Map([...(byEm[em] || []), ...(byNk[poNk(r)] || [])].map(b => [b.src + b.n, b])).values()].filter(b => b.d >= r.d && b.n !== n).sort((a, b) => a.d < b.d ? -1 : 1);
    const buy = cands.find(b => b.src === "web") || cands[0];
    const x = { n, d: r.d, nm: r.nm || "", em, q, ci: r.ci || "", stt: r.stt || "", cc: r.cc || "", ph: r.ph || "", sid, ful: /fulfilled/.test(r.st) ? 1 : 0 };
    const iv = inv[n];
    if (/cancel/.test(r.st)) x.st = "cancelled";
    else if (buy) { x.st = "bought"; x.bn = buy.n; x.bd = buy.d; x.bq = cands.reduce((a, b) => a + b.q, 0); }
    else if (rel[n]) { x.st = "released"; x.rt = rel[n].t; }
    else if (skip.has(n)) x.st = "skipped";
    else if (/fulfilled/.test(r.st)) x.st = "done";
    else if (iv || legacy.has(n) || (+n <= +cfg.legacyThrough)) x.st = "invited";
    else x.st = "waiting";
    if (iv) { x.ib = iv.b; x.it = iv.t; if (iv.r) x.ir = iv.r; } else if (x.st === "invited" || x.st === "released" || x.st === "bought") { x.ib = "earlier"; const wv = (cfg.waves || []).find(v => +n <= +v[0]); if (wv && +n <= +cfg.legacyThrough) x.iw = wv[1]; else if (legacy.has(n)) x.iw = "2026-12-11"; }
    rows.push(x);
  }
  rows.sort((a, b) => (+a.n) - (+b.n));
  const out = { v: PO_V, sig, at: idx.at || null, built: Date.now(), rows };
  await kvPut(env, "po:line", out);
  return Object.assign(out, { prog });
}
function poCounts(rows) { const c = { waiting: 0, wunits: 0, invited: 0, bought: 0, cancelled: 0, done: 0, skipped: 0, released: 0 }; for (const x of rows) { c[x.st] = (c[x.st] || 0) + 1; if (x.st === "waiting") c.wunits += x.q || 1; } return c; }

function poFirst(nm) { const f = String(nm || "").trim().split(/\s+/)[0] || ""; return f ? f.charAt(0).toUpperCase() + f.slice(1).toLowerCase() : "there"; }
function poMail(cfg, kind, p, base, tok, rec) {
  const buy = base + "/t/c/" + tok + "?to=buy", rl = base + "/t/r/" + tok;
  const v = { first: poFirst(p.nm), name: p.nm || "", order: p.n, date: poDateTxt(p.d), qty: p.q || 1, buy_link: buy, release_link: rl, invited: p.iw ? poDateTxt(p.iw) : "an earlier date",
    qty_line: (p.q || 1) > 1 ? "You reserved " + p.q + " units on this pre-order." : "" };
  const fill = t => String(t || "").replace(/\{(\w+)\}/g, (m, k) => v[k] != null ? String(v[k]) : m).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
  const subject = fill(rec && kind === "i" ? cfg.csubject : kind === "r" ? cfg.rsubject : cfg.subject).slice(0, 200);
  const text = fill(rec && kind === "i" ? cfg.cbody : kind === "r" ? cfg.rbody : cfg.body);
  const IMG = "https://images.squarespace-cdn.com/content/v1/6910fffd64ee25558d6d1079/";
  const F = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;";
  const BTN = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 22px"><tr><td align="center" bgcolor="#1d5fd1" style="border-radius:10px"><a href="' + poEsc(buy) + '" style="display:block;padding:16px 22px;' + F + 'font-size:17px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:10px">Buy your Trickler &rarr;</a></td></tr></table>';
  let btnDone = false;
  const paras = text.split(/\n{2,}/).map(par => {
    const t = par.trim();
    if (t === buy) { btnDone = true; return BTN; }
    if (t === rl) return '<p style="margin:0 0 18px;text-align:center"><a href="' + poEsc(rl) + '" style="color:#5a6573;font-size:14px">I don\'t want it anymore: release my spot</a></p>';
    return '<p style="margin:0 0 16px">' + poEsc(t).replace(/\n/g, "<br>").split(poEsc(buy)).join('<a href="' + poEsc(buy) + '" style="color:#1d5fd1">' + poEsc(cfg.buyUrl) + "</a>").split(poEsc(rl)).join('<a href="' + poEsc(rl) + '" style="color:#5a6573">release my spot</a>') + "</p>";
  }).join("") + (btnDone ? "" : BTN);
  const lc = rec && kind === "i";
  const fn = poEsc(v.first || "");
  const head = lc ? "Still want your Trickler" + (fn ? ", " + fn : "") + "?" : kind === "r" ? "Your Trickler is still waiting" + (fn ? ", " + fn : "") + "." : "Your Trickler is ready" + (fn ? ", " + fn : "") + ".";
  const sub = lc ? "Your spot is still held, but not for much longer." : kind === "r" ? "Your place in line is held. It just needs checkout." : "Your wait is over. Your place in line came up.";
  const pre = lc ? "Your Trickler spot is still held. Buy it or release it in one click." : "Your place in line came up. Your Meehl Trickler is ready to order.";
  const step = (n, label, note, st) => {
    const c = st === "done" ? "#1f9d55" : st === "now" ? "#1d5fd1" : "#c9d1da";
    const dot = '<div style="width:30px;height:30px;line-height:30px;border-radius:15px;margin:0 auto 6px;background:' + (st === "next" ? "#ffffff" : c) + ';border:2px solid ' + c + ';color:' + (st === "next" ? "#8a95a3" : "#ffffff") + ';font-weight:700;font-size:14px;text-align:center">' + (st === "done" ? "&#10003;" : n) + "</div>";
    return '<td width="33%" align="center" valign="top" style="' + F + 'padding:0 4px">' + dot + '<div style="font-size:13px;font-weight:700;color:' + (st === "next" ? "#8a95a3" : "#161b21") + '">' + label + '</div><div style="font-size:12px;color:#5a6573">' + note + "</div></td>";
  };
  const steps = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 26px;background:#f4f6f9;border-radius:12px"><tr><td style="padding:16px 8px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
    + step(1, "Reserved", poEsc(v.date || "Pre-order #" + p.n), "done") + step(2, "Ready to buy", lc ? "Waiting on you" : "Today", "now") + step(3, "Ships out", "From Oregon", "next")
    + "</tr></table></td></tr></table>";
  const kit = (img, nm, d) => '<td width="50%" valign="top" style="padding:0 6px"><a href="' + poEsc(buy) + '" style="text-decoration:none;color:#161b21"><img src="' + IMG + img + '?format=500w" width="250" alt="' + nm + '" style="display:block;width:100%;max-width:250px;height:auto;border:0;border-radius:10px;background:#f4f6f9"><div style="' + F + 'font-size:14px;font-weight:700;margin:8px 0 2px">' + nm + '</div><div style="' + F + 'font-size:13px;color:#5a6573;line-height:1.4">' + d + "</div></a></td>";
  const kits = lc ? "" : '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 6px;border-top:1px solid #e3e8ee"><tr><td style="padding:24px 0 12px;' + F + '"><div style="font-size:12px;font-weight:700;letter-spacing:.12em;color:#1d5fd1;text-transform:uppercase">Make it a kit</div><div style="font-size:18px;font-weight:800;color:#161b21;margin-top:4px">Save when you bundle at checkout</div></td></tr></table>'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px"><tr>'
    + kit("f6ce6a30-6645-45e3-96b3-dca725702c62/meehl-trickler-standard-kit.jpg", "Standard Kit", "The Trickler with our starter accessories, for less than buying them one by one.")
    + kit("69fc260f-61b4-4cd9-b5ec-828a76bc9789/meehl-trickler-ultimate-kit.jpg", "Ultimate Kit", "The full bench setup, with our biggest bundle savings.")
    + "</tr></table>";
  const hold = lc ? "" : '<p style="margin:0 0 10px"><b style="color:#161b21">How long we hold it:</b> your Trickler is held for 5 business days from the date of ' + (kind === "r" ? "your first ready-to-buy email" : "this email") + '. After that it is offered to the next customer in line. You can still order later, but your order will be filled with the next available unit.</p>';
  const specs = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f4f6f9" style="background:#f4f6f9;border-left:4px solid #1d5fd1;border-radius:8px;margin:22px 0 0"><tr><td style="' + F + 'padding:16px 18px;font-size:14px;line-height:1.55;color:#3b4552">'
    + '<div style="font-size:12px;font-weight:700;letter-spacing:.12em;color:#1d5fd1;text-transform:uppercase;margin-bottom:8px">Good to know</div>'
    + hold + '<p style="margin:0"><b style="color:#161b21">When it ships:</b> your Trickler and any in-stock accessories ship within 10 business days of your order being placed.</p></td></tr></table>';
  const html = '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"><style>@media (max-width:480px){.ms-w{font-size:15px!important}.ms-n{font-size:10px!important}.ms-p{padding-left:18px!important;padding-right:18px!important}}</style></head>'
    + '<body style="margin:0;padding:0;background:#eef1f5">'
    + '<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:#eef1f5;font-size:1px;line-height:1px">' + poEsc(pre) + "&#8204;&nbsp;".repeat(40) + "</div>"
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef1f5" style="background:#eef1f5"><tr><td align="center" style="padding:24px 10px">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#ffffff;border-radius:14px;overflow:hidden">'
    + '<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:16px 24px;border-bottom:1px solid #e3e8ee"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>'
    + '<td valign="middle"><img src="' + IMG + 'b1bd6bda-558e-49c8-a299-2764fb35e167/Maine-logo.png?format=300w" width="84" height="84" alt="Meehl Solutions" style="display:block;width:84px;height:84px;border:0"></td>'
    + '<td class="ms-n" align="right" valign="middle" style="' + F + 'font-size:12px;font-weight:700;letter-spacing:.1em;color:#5a6573;padding-left:12px;white-space:nowrap">PRE-ORDER #' + poEsc(p.n) + "</td></tr></table></td></tr>"
    + '<tr><td bgcolor="#ffffff" style="background:#ffffff"><a href="' + poEsc(buy) + '"><img src="' + IMG + '0f24dc7d-c299-45bb-8f0f-473e0b0ae2d1/IMG_8970.JPG?format=1000w" width="600" alt="The Meehl Solutions Trickler" style="display:block;width:100%;max-width:600px;height:auto;border:0"></a></td></tr>'
    + '<tr><td class="ms-p" style="padding:28px 26px 8px;' + F + 'font-size:16px;line-height:1.6;color:#161b21">'
    + '<div style="font-size:12px;font-weight:700;letter-spacing:.12em;color:#1d5fd1;text-transform:uppercase;margin-bottom:6px">' + (lc ? "Last call" : kind === "r" ? "Reminder" : "Order update") + "</div>"
    + '<h1 style="margin:0 0 6px;font-size:27px;line-height:1.2;font-weight:800;color:#161b21">' + head + "</h1>"
    + '<p style="margin:0 0 22px;font-size:16px;color:#5a6573">' + sub + "</p>"
    + steps + paras + kits + specs
    + "</td></tr>"
    + '<tr><td style="padding:22px 26px 26px;' + F + 'font-size:12px;line-height:1.5;color:#5a6573;border-top:1px solid #e3e8ee">Questions? Just reply to this email and a real person at Meehl Solutions will answer.<br><br>Order update for pre-order #' + poEsc(p.n) + ". You are getting this because you reserved a Meehl Solutions Trickler. No payment was taken for your reservation.</td></tr>"
    + "</table></td></tr></table>"
    + '<img src="' + poEsc(base + "/t/o/" + tok + ".gif") + '" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px"></body></html>';
  return { subject, text: text.split(buy).join(cfg.buyUrl), html };
}
async function poEvents(env, people) {
  const out = {};
  await Promise.all(people.filter(p => p.tok).map(async p => { const e = await kvGet(env, "po:ev:" + p.tok, null); if (e) out[p.n] = e; }));
  return out;
}
async function poHit(env, tok, kind) {
  try {
    const k = "po:ev:" + tok; const e = (await kvGet(env, k, null)) || {}; const now = Date.now();
    if (kind === "c") { e.c = e.c || now; e.cc = (e.cc || 0) + 1; e.o = e.o || now; }
    else { e.o = e.o || now; e.oc = (e.oc || 0) + 1; }
    e.l = now; await kvPut(env, k, e, 200);
  } catch (err) { console.log("po hit", err && err.message); }
}
async function poBatches(env) { const l = await kvGet(env, "po:batches", []); return Array.isArray(l) ? l : []; }
async function poSaveBatches(env, l) { await kvPut(env, "po:batches", l.slice(0, 80)); }
const poRand = () => { const a = new Uint8Array(9); crypto.getRandomValues(a); return [...a].map(x => x.toString(16).padStart(2, "0")).join(""); };

async function po14(req, env, url, w, b) {
  const p = url.pathname; const post = req.method === "POST";
  if (!env.PACK_KV) return json({ error: "kv_not_configured" }, 501);
  if (p === "/api/x/po/cfg") {
    if (!post) return json({ cfg: await poCfg(env), mail: !!env.RESEND_API_KEY });
    const cur = (await kvGet(env, "po:cfg", null)) || {};
    const num = (v, lo, hi) => { const n = Math.round(+v); return isFinite(n) && n >= lo && n <= hi ? n : undefined; };
    const set = (k, v) => { if (v !== undefined) cur[k] = v; };
    set("through", b.through == null ? undefined : num(b.through, 0, 999999));
    set("size", b.size == null ? undefined : num(b.size, 1, 100));
    set("remind", b.remind == null ? undefined : num(b.remind, 1, 60));
    set("daily", b.daily == null ? undefined : num(b.daily, 1, 5000));
    if (b.buyUrl != null) { const u = String(b.buyUrl).trim(); if (!/^https:\/\/(www\.)?meehlsolutions\.com\/[^\s"<>]*$/.test(u)) return json({ error: "bad_url", message: "The buy link must be a https://www.meehlsolutions.com/... address." }, 400); cur.buyUrl = u; }
    for (const k of ["subject", "rsubject", "csubject"]) if (b[k] != null) { const t = clip(b[k], 200).trim(); if (!t) return json({ error: "bad_body", message: "Subjects can't be empty." }, 400); cur[k] = t; }
    for (const k of ["body", "rbody", "cbody"]) if (b[k] != null) { const t = clip(b[k], 6000).trim(); if (k === "cbody" && !t.includes("{release_link}")) return json({ error: "bad_body", message: "The last-call message needs {release_link}." }, 400); if (!t.includes("{buy_link}")) return json({ error: "bad_body", message: "The message needs {buy_link} so people can buy." }, 400); cur[k] = t; }
    for (const k of ["skip", "legacy"]) if (b[k] != null) cur[k] = (Array.isArray(b[k]) ? b[k] : String(b[k]).split(/[\s,]+/)).map(s => String(s).replace(/[^0-9]/g, "")).filter(Boolean).slice(0, 500);
    if (b.reset) for (const k of ["subject", "body", "rsubject", "rbody", "csubject", "cbody"]) delete cur[k];
    await kvPut(env, "po:cfg", cur);
    return json({ ok: true, cfg: await poCfg(env) });
  }
  if (p === "/api/x/po/line") {
    let prog = null;
    if (url.searchParams.get("refresh") === "1") { try { prog = await custStep(env); } catch (e) { prog = { err: String(e.message || e) }; } }
    const L = await poBuild(env, url.searchParams.get("force") === "1");
    const cfg = await poCfg(env);
    return json({ rows: L.rows || [], at: L.at, built: L.built, err: L.err || null, prog: prog || L.prog || null, counts: poCounts(L.rows || []), cfg, mail: !!env.RESEND_API_KEY, today: (await kvGet(env, "po:day:" + dayKey(), { n: 0 })).n || 0 });
  }
  if (p === "/api/x/po/batches") {
    const l = await poBatches(env); const ids = url.searchParams.get("id") ? [url.searchParams.get("id")] : l.slice(0, 8).map(x => x.id);
    for (const x of l) if (ids.includes(x.id)) x.ev = await poEvents(env, x.people || []);
    return json({ batches: l });
  }
  if (p === "/api/x/po/batch" && post) {
    const l = await poBatches(env);
    if (b.action === "create") {
      const L = await poBuild(env); const by = new Map((L.rows || []).map(x => [x.n, x]));
      const nums = [...new Set((Array.isArray(b.nums) ? b.nums : []).map(s => String(s).replace(/[^0-9]/g, "")).filter(Boolean))].slice(0, 100);
      const rec = !!b.rec;
      const bad = nums.filter(n => !by.has(n) || ["bought", "cancelled", "released"].includes(by.get(n).st) || !by.get(n).em || (rec && by.get(n).st !== "invited"));
      if (bad.length) return json({ error: "bad_nums", message: "These can't go in a batch (not a pre-order, already bought, cancelled or no email): #" + bad.join(", #") }, 400);
      if (!nums.length) return json({ error: "bad_body", message: "Pick at least one pre-order." }, 400);
      const id = (rec ? "RC" : "PO") + dayKey().slice(5).replace("-", "") + "-" + poRand().slice(0, 4).toUpperCase();
      const people = nums.map(n => { const x = by.get(n); const o = { n, em: x.em, nm: x.nm, q: x.q, d: x.d, tok: id + "." + poRand(), s: {} }; if (rec) { o.iw = x.it ? dayKey(new Date(x.it)) : (x.iw || ""); o.ph = x.ph || ""; } return o; });
      const upto = String(b.upto || "").replace(/[^0-9]/g, "");
      const bt = { id, t: Date.now(), by: w.name, people, upto: rec ? null : (upto || null), note: clip(b.note, 200) }; if (rec) bt.rec = true;
      l.unshift(bt); await poSaveBatches(env, l);
      return json({ ok: true, batch: bt });
    }
    const i = l.findIndex(x => x.id === b.id); if (i < 0) return json({ error: "not_found", message: "Batch not found." }, 404);
    const bt = l[i];
    if (b.action === "remove") { const n = String(b.n || ""); const pp = bt.people.find(x => x.n === n); if (!pp) return json({ error: "not_found" }, 404); if (pp.s && pp.s.i) return json({ error: "sent", message: "Already emailed; can't remove." }, 409); bt.people = bt.people.filter(x => x.n !== n); await poSaveBatches(env, l); return json({ ok: true, batch: bt }); }
    if (b.action === "delete") { if (bt.people.some(x => x.s && (x.s.i || x.s.r))) return json({ error: "sent", message: "Some emails already went out, so this batch stays." }, 409); l.splice(i, 1); await poSaveBatches(env, l); return json({ ok: true }); }
    if (b.action === "unrelease") { const n = String(b.n || ""); const rel = await kvGet(env, "po:rel", {}); delete rel[n]; await kvPut(env, "po:rel", rel); return json({ ok: true, batch: bt }); }
    if (b.action === "note") { bt.note = clip(b.note, 200); await poSaveBatches(env, l); return json({ ok: true, batch: bt }); }
    return json({ error: "bad_action" }, 400);
  }
  if (p === "/api/x/po/send" && post) {
    if (!env.RESEND_API_KEY) return json({ error: "mail_not_configured", message: "Email sending isn't set up (RESEND_API_KEY)." }, 501);
    const kind = b.kind === "r" ? "r" : "i";
    const l = await poBatches(env); const bt = l.find(x => x.id === b.id); if (!bt) return json({ error: "not_found", message: "Batch not found." }, 404);
    const cfg = await poCfg(env); const L = await poBuild(env); const by = new Map((L.rows || []).map(x => [x.n, x]));
    const want = new Set((Array.isArray(b.nums) ? b.nums : []).map(String));
    const todo = bt.people.filter(x => want.has(x.n) && !(x.s && x.s[kind]) && !(kind === "r" && !(x.s && x.s.i)) && !["bought", "cancelled", "released"].includes((by.get(x.n) || {}).st)).slice(0, 25);
    if (!todo.length) return json({ ok: true, sent: 0, batch: bt });
    const dk = "po:day:" + dayKey(); const day = await kvGet(env, dk, { n: 0 });
    if ((day.n || 0) + todo.length > cfg.daily) return json({ error: "daily_limit", message: "That would pass today's limit of " + cfg.daily + " pre-order emails (" + (day.n || 0) + " sent today). Resend's free plan allows 100 a day. Send the rest tomorrow, or raise the limit in Pre-order settings if you upgraded Resend." }, 429);
    const set = Object.assign({ from: "Meehl Solutions <orders@meehlsolutions.com>" }, (await kvGet(env, "set:mail", null)) || {});
    const base = url.origin;
    const msgs = todo.map(x => { const m = poMail(cfg, kind, x, base, x.tok, !!bt.rec); const o = { from: set.from, to: [x.em], subject: m.subject, html: m.html, text: m.text, tags: [{ name: "kind", value: kind === "r" ? "preorder_reminder" : bt.rec ? "preorder_lastcall" : "preorder_invite" }, { name: "order", value: String(x.n).replace(/[^0-9A-Za-z_-]/g, "") || "x" }] }; if (set.reply_to) o.reply_to = set.reply_to; return o; });
    const idem = "po-" + bt.id + "-" + kind + "-" + (await sha256hex(todo.map(x => x.n).join(","))).slice(0, 24);
    const r = await fetch("https://api.resend.com/emails/batch", { method: "POST", headers: { authorization: "Bearer " + env.RESEND_API_KEY, "content-type": "application/json", "idempotency-key": idem }, body: JSON.stringify(msgs) });
    const rb = await r.json().catch(() => ({}));
    if (!r.ok) return json({ error: "send_failed", message: "Resend refused it: " + (rb.message || rb.name || r.status) }, 502);
    const ids = (rb.data || []).map(x => x && x.id);
    const now = Date.now(); const inv = await kvGet(env, "po:inv", {});
    const log = await kvGet(env, "maillog", []);
    todo.forEach((x, j) => {
      x.s = x.s || {}; x.s[kind] = { t: now, id: ids[j] || "", by: w.name };
      if (kind === "i" && !bt.rec) inv[x.n] = { b: bt.id, t: now }; else if (inv[x.n]) inv[x.n].r = (inv[x.n].r || 0) + 1;
      log.unshift({ t: now, to: x.em, subject: msgs[j].subject, order: x.n, kind: kind === "r" ? "po-remind" : bt.rec ? "po-lastcall" : "po-invite", id: ids[j] || "", who: w.name });
    });
    inv._u = now;
    day.n = (day.n || 0) + todo.length; await kvPut(env, dk, day, 3);
    if (kind === "i") { bt.sent = bt.sent || now; if (!bt.rec && bt.people.every(x => x.s && x.s.i) && bt.upto && +bt.upto > +cfg.through) { const c2 = (await kvGet(env, "po:cfg", null)) || {}; c2.through = +bt.upto; c2.updated = dayKey(); await kvPut(env, "po:cfg", c2); } }
    else bt.rem = now;
    await poSaveBatches(env, l); await kvPut(env, "po:inv", inv); await kvPut(env, "maillog", log.slice(0, 1000));
    return json({ ok: true, sent: todo.length, batch: bt });
  }
  if (p === "/api/x/po/fulfill-released" && post) {
    const rel = await kvGet(env, "po:rel", {}); const out = [];
    for (const [n, r] of Object.entries(rel).slice(0, 400)) { if (r.ful) continue; if (out.length >= 20) break; const f = await poFulfillNum(env, n); r.ful = f.ok ? Date.now() : 0; r.ferr = f.ok ? "" : f.err; out.push({ n, ok: f.ok, err: f.err || "" }); }
    await kvPut(env, "po:rel", rel); return json({ ok: true, results: out, left: Object.values(rel).filter(r => !r.ful).length });
  }
  if (p === "/api/x/po/fulfill" && post) {
    // Mark $0 pre-orders fulfilled in Squarespace (no customer email). Only rows the line shows as bought.
    const L = await poBuild(env); const by = new Map((L.rows || []).map(x => [x.n, x]));
    const nums = (Array.isArray(b.nums) ? b.nums : []).map(String).slice(0, 20);
    const src = await kvGet(env, "po:src", {}); const out = [];
    for (const n of nums) {
      const x = by.get(n);
      if (!x || x.st !== "bought" || !x.sid) { out.push({ n, ok: false, err: "not a bought pre-order" }); continue; }
      if (x.ful) { out.push({ n, ok: true, already: true }); continue; }
      const r = await fetch("https://api.squarespace.com/1.0/commerce/orders/" + encodeURIComponent(x.sid) + "/fulfillments", { method: "POST", headers: { authorization: "Bearer " + env.SQUARESPACE_API_KEY, "content-type": "application/json", "user-agent": "MeehlPackStation/1.0" }, body: JSON.stringify({ shouldSendNotification: false, shipments: [] }) });
      if (r.ok || r.status === 204) { out.push({ n, ok: true }); if (src["sq:" + x.sid]) src["sq:" + x.sid].st = "fulfilled"; }
      else { const t = await r.text().catch(() => ""); out.push({ n, ok: false, err: "HTTP " + r.status + " " + clip(t, 160) }); if (r.status === 401 || r.status === 403) break; }
    }
    if (out.some(o => o.ok && !o.already)) { await kvPut(env, "po:src", src); const meta = await custMeta(env); if (meta) { meta.srcAt = Date.now(); await kvPut(env, "cust:meta", meta); } }
    return json({ ok: true, results: out });
  }
  if (p === "/api/x/po/preview") {
    // The exact email a person would get (tracking links point nowhere: token "preview" is not a valid token)
    const cfg = await poCfg(env); const L = await poBuild(env); const n = String(url.searchParams.get("n") || "");
    const x = (L.rows || []).find(r => r.n === n); if (!x) return json({ error: "not_found", message: "Pre-order #" + n + " not found." }, 404);
    const k = url.searchParams.get("kind"); const pp = { n: x.n, nm: x.nm, d: x.d, q: x.q, iw: x.it ? dayKey(new Date(x.it)) : (x.iw || "") };
    const m = poMail(cfg, k === "r" ? "r" : "i", pp, url.origin, "preview", k === "c");
    const set = Object.assign({ from: "Meehl Solutions <orders@meehlsolutions.com>" }, (await kvGet(env, "set:mail", null)) || {});
    return json({ n: x.n, to: x.em, from: set.from, reply_to: set.reply_to || "", subject: m.subject, html: m.html, text: m.text });
  }
  if (p === "/api/x/po/delivery" && post) {
    if (!env.RESEND_API_KEY) return json({ error: "mail_not_configured" }, 501);
    const l = await poBatches(env); const bt = l.find(x => x.id === b.id); if (!bt) return json({ error: "not_found" }, 404);
    const todo = bt.people.filter(x => x.s && (x.s.r || x.s.i) && (x.s.r || x.s.i).id && !/^(bounced|complained)$/.test(x.le || "") && Date.now() - (x.lc || 0) > 600000).slice(0, 40);
    await Promise.all(todo.map(async x => { try {
      const id = (x.s.r || x.s.i).id;
      const r = await fetch("https://api.resend.com/emails/" + encodeURIComponent(id), { headers: { authorization: "Bearer " + env.RESEND_API_KEY } });
      const j = await r.json().catch(() => ({})); if (r.ok && j.last_event) x.le = clip(j.last_event, 30); x.lc = Date.now();
    } catch (e) {} }));
    await poSaveBatches(env, l);
    return json({ ok: true, checked: todo.length, batch: bt });
  }
  return json({ error: "not_found" }, 404);
}

// ----- public: open pixel, click redirect, banner status -----
async function poPublic(req, env, url, ctx) {
  const p = url.pathname;
  const later = pr => { if (ctx && ctx.waitUntil) ctx.waitUntil(pr); else return pr; };
  if (p.startsWith("/t/o/")) {
    const tok = p.slice(5).replace(/\.gif$/, "");
    if (PO_TOK.test(tok) && env.PACK_KV) await later(poHit(env, tok, "o"));
    return new Response(PO_GIF, { headers: { "content-type": "image/gif", "cache-control": "no-store, no-cache, max-age=0", "x-robots-tag": "noindex" } });
  }
  if (p.startsWith("/t/c/")) {
    const tok = p.slice(5); const cfg = env.PACK_KV ? await poCfg(env) : PO_DEF;
    if (PO_TOK.test(tok) && env.PACK_KV) await later(poHit(env, tok, "c"));
    return new Response(null, { status: 302, headers: { location: cfg.buyUrl, "cache-control": "no-store", "x-robots-tag": "noindex" } });
  }
  if (p.startsWith("/t/r/")) {
    const tok = p.slice(5); const H = (body, st) => new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Meehl Solutions</title><style>body{margin:0;background:#eef1f4;color:#161b21;font:16px/1.5 -apple-system,Segoe UI,Helvetica,Arial,sans-serif}.top{background:#20262d;color:#fff;padding:14px 18px;font:italic 800 20px/1 Arial Black,Arial,sans-serif}main{max-width:480px;margin:28px auto;padding:0 16px}.card{background:#fff;border:1px solid #d5dbe2;border-radius:14px;padding:22px}button{margin-top:14px;width:100%;font:700 16px inherit;padding:13px;border:0;border-radius:10px;background:#20262d;color:#fff;cursor:pointer}a{color:#1d5fd1}</style></head><body><div class="top">MEEHL SOLUTIONS</div><main><div class="card">' + body + '</div></main></body></html>', { status: st || 200, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
    if (!PO_TOK.test(tok) || !env.PACK_KV) return H("<p>This link isn't valid.</p>", 404);
    const l = await poBatches(env); let pp = null, bt = null; for (const x of l) { const f = (x.people || []).find(y => y.tok === tok); if (f) { pp = f; bt = x; break; } }
    if (!pp) return H("<p>This link isn't valid anymore. Reply to our email and we'll sort it out.</p>", 404);
    const cfg = await poCfg(env);
    if (req.method === "POST") {
      const rel = await kvGet(env, "po:rel", {}); if (!rel[pp.n]) { rel[pp.n] = { t: Date.now(), b: bt.id }; }
      // Patrick (Dec 18): a released pre-order is marked fulfilled in Squarespace (no customer email), so it leaves the open orders
      if (!rel[pp.n].ful) { try { const f = await poFulfillNum(env, pp.n, "Cancelled at the customer's request on " + dayKey() + " (released their pre-order spot)"); rel[pp.n].ful = f.ok ? Date.now() : 0; rel[pp.n].ferr = f.ok ? "" : f.err; } catch (e) { rel[pp.n].ferr = String(e.message || e).slice(0, 160); } }
      await kvPut(env, "po:rel", rel);
      const k = "po:ev:" + tok; const e = (await kvGet(env, k, null)) || {}; e.rel = e.rel || Date.now(); e.o = e.o || Date.now(); await kvPut(env, k, e, 200);
      return H("<h2 style=\"margin-top:0\">Thanks for letting us know</h2><p>We've released your spot for pre-order #" + poEsc(pp.n) + ". If you change your mind, just reply to our email.</p>");
    }
    return H("<h2 style=\"margin-top:0\">Release your pre-order spot?</h2><p>This releases your Meehl Solutions Trickler pre-order #" + poEsc(pp.n) + " so we can offer it to the next person. Nothing was charged.</p><form method=\"post\"><button type=\"submit\">Yes, release my spot</button></form><p style=\"margin-top:18px\">Still want it? <a href=\"" + poEsc(cfg.buyUrl) + "\">Buy your Trickler here</a>.</p>");
  }
  const pubCors = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" };
  if (p.startsWith("/api/pub/") && req.method === "OPTIONS") return new Response(null, { status: 204, headers: pubCors });
  if (p === "/api/pub/po-status") {
    const cfg = await poCfg(env); const L = await kvGet(env, "po:line", null);
    const row = L && (L.rows || []).find(x => x.n === String(cfg.through));
    return withCors(new Response(JSON.stringify({ through: cfg.through, placed: row ? row.d : null, updated: cfg.updated || null }), { headers: { "content-type": "application/json", "cache-control": "public, max-age=120" } }), pubCors);
  }
  return null;
}
// ===== Phase 14b start: customer index split into month shards (NDJSON text) so no request parses the whole history =====
// KV cust:meta {ss, sq, at, n}, cust:m:<YYYY-MM> = lines "key\t{row}", po:src = {key: row} for rows with Trickler pre-order/purchase items.
const CUST_V = 2;
function custMonth(r) { return /^\d{4}-\d{2}/.test(r.d || "") ? String(r.d).slice(0, 7) : "none"; }
function poRelevant(r) { return (r.it || []).some(([sku, q, nm]) => poIsPre(sku, nm) || poIsTrk(sku, nm)); }
async function custMeta(env) { const m = await kvGet(env, "cust:meta", null); return m && m.v === CUST_V ? m : null; }
async function custWrite(env, meta, rows) {
  // rows: Map key -> row. Group by month, rewrite only touched shards; keep po:src in step.
  const byM = new Map(); for (const [k, r] of rows) { const m = custMonth(r); (byM.get(m) || byM.set(m, new Map()).get(m)).set(k, r); }
  const months = new Set(meta.months || []);
  for (const [m, add] of byM) {
    const key = "cust:m:" + m; const txt = env.PACK_KV ? await env.PACK_KV.get(key) : null;
    const lines = txt ? txt.split("\n") : []; const out = [];
    for (const ln of lines) { if (!ln) continue; const k = ln.slice(0, ln.indexOf("\t")); if (add.has(k)) continue; out.push(ln); }
    const before = out.length;
    for (const [k, r] of add) out.push(k + "\t" + JSON.stringify(r));
    meta.n = (meta.n || 0) + (out.length - lines.filter(Boolean).length);
    await env.PACK_KV.put(key, out.join("\n")); months.add(m);
  }
  // a row can move months (date edits are rare); stale copies are harmless for lookup (deduped by key there)
  meta.months = [...months].sort();
  const src = await kvGet(env, "po:src", {}); let ch = false;
  for (const [k, r] of rows) { if (poRelevant(r)) { src[k] = { src: r.src, n: r.n, d: r.d, nm: r.nm, em: r.em, ci: r.ci, stt: r.stt, cc: r.cc, st: r.st, tot: r.tot, ph: r.ph, it: (r.it || []).filter(([s, q, nm]) => poIsPre(s, nm) || poIsTrk(s, nm)) }; ch = true; } else if (src[k]) { delete src[k]; ch = true; } }
  if (ch) { await kvPut(env, "po:src", src); meta.srcAt = Date.now(); }
}
function custProgress2(meta) { return { rows: meta.n || 0, ss: { done: !!meta.ss.done, page: meta.ss.page, pages: meta.ss.pages || null }, sq: { done: !!meta.sq.done, err: meta.sq.err || null, count: meta.sq.count || 0 }, done: !!(meta.ss.done && meta.sq.done), updated: meta.at || null }; }
async function custStep(env) {
  if (!env.PACK_KV) return { error: "kv_not_configured" };
  let meta = await custMeta(env); const now = Date.now();
  if (!meta) { meta = { v: CUST_V, ss: { page: 1, done: false }, sq: { cursor: null, done: false, count: 0 }, n: 0, months: [] }; try { await env.PACK_KV.delete("cust:idx"); } catch (e) {} await kvPut(env, "po:src", {}); }
  const rows = new Map(); let dirty = !meta.at;
  try {
    if (!meta.ss.done) { dirty = true;
      if (!meta.ss.started) meta.ss.started = new Date(now - 600000).toISOString();
      for (let i = 0; i < 8; i++) {
        const r = await ssSend(env, "GET", "/shipments?page_size=100&sort_by=created_at&sort_dir=asc&page=" + meta.ss.page);
        for (const s of r.shipments || []) rows.set("ss:" + s.shipment_id, custRowSS(s));
        meta.ss.pages = r.pages || meta.ss.page;
        if (!r.pages || meta.ss.page >= r.pages) { meta.ss.done = true; meta.ss.since = meta.ss.started; break; }
        meta.ss.page++;
      }
    } else if (now - (meta.ss.at || 0) > 600000) { dirty = true;
      const start = new Date(now - 60000).toISOString();
      for (let page = 1; page <= 5; page++) {
        const r = await ssSend(env, "GET", "/shipments?page_size=100&sort_by=modified_at&sort_dir=asc&modified_at_start=" + encodeURIComponent(meta.ss.since) + "&page=" + page);
        for (const s of r.shipments || []) rows.set("ss:" + s.shipment_id, custRowSS(s));
        if (!r.pages || page >= r.pages) break;
      }
      meta.ss.since = start; meta.ss.at = now;
    }
  } catch (e) { meta.ss.err = String(e.message || e).slice(0, 200); }
  if (env.SQUARESPACE_API_KEY && !(meta.sq.err === "no_permission" && now - (meta.sq.at || 0) < 86400000)) {
    const get = async u => { const r = await fetch(u, { headers: { authorization: "Bearer " + env.SQUARESPACE_API_KEY, "user-agent": "MeehlPackStation/1.0" } }); const t = await r.text(); let b = null; try { b = JSON.parse(t); } catch (e) {} return { status: r.status, ok: r.ok, b }; };
    try {
      if (!meta.sq.done) { dirty = true;
        if (!meta.sq.started) meta.sq.started = new Date(now - 600000).toISOString();
        for (let i = 0; i < 6; i++) {
          const r = await get(SQ_ORD + (meta.sq.cursor ? "?cursor=" + encodeURIComponent(meta.sq.cursor) : ""));
          if (r.status === 401 || r.status === 403) { meta.sq.err = "no_permission"; meta.sq.done = true; meta.sq.at = now; break; }
          if (!r.ok) { meta.sq.err = "HTTP " + r.status; break; }
          meta.sq.err = null;
          for (const o of (r.b && r.b.result) || []) { rows.set("sq:" + o.id, custRowSQ(o)); meta.sq.count = (meta.sq.count || 0) + 1; }
          const pg = r.b && r.b.pagination;
          if (!pg || !pg.hasNextPage || !pg.nextPageCursor) { meta.sq.done = true; meta.sq.since = meta.sq.started; meta.sq.cursor = null; break; }
          meta.sq.cursor = pg.nextPageCursor;
        }
      } else if (!meta.sq.err && now - (meta.sq.at || 0) > 600000) { dirty = true;
        const end = new Date(now).toISOString(); let cur = null;
        for (let i = 0; i < 5; i++) {
          const r = await get(SQ_ORD + (cur ? "?cursor=" + encodeURIComponent(cur) : "?modifiedAfter=" + encodeURIComponent(meta.sq.since) + "&modifiedBefore=" + encodeURIComponent(end)));
          if (!r.ok) break;
          for (const o of (r.b && r.b.result) || []) rows.set("sq:" + o.id, custRowSQ(o));
          const pg = r.b && r.b.pagination; if (!pg || !pg.hasNextPage || !pg.nextPageCursor) break; cur = pg.nextPageCursor;
        }
        meta.sq.since = new Date(now - 60000).toISOString(); meta.sq.at = now;
      }
    } catch (e) { meta.sq.err = String(e.message || e).slice(0, 200); }
  } else if (!env.SQUARESPACE_API_KEY) { meta.sq.done = true; meta.sq.err = "no_key"; }
  if (rows.size) await custWrite(env, meta, rows);
  if (dirty || rows.size) { meta.at = now; await kvPut(env, "cust:meta", meta); }
  return custProgress2(meta);
}
// lookup: scan shard text, parse only lines that can match
async function custSearch(env, q) {
  const meta = await custMeta(env); if (!meta) return { rows: [], meta: null };
  const words = q.split(/\s+/).filter(Boolean); const qd = q.replace(/\D/g, ""); const seen = new Map();
  for (const m of meta.months || []) {
    const txt = await env.PACK_KV.get("cust:m:" + m); if (!txt) continue;
    for (const ln of txt.split("\n")) {
      if (!ln) continue; const low = ln.toLowerCase();
      if (!(words.every(w => low.includes(w)) || (qd.length >= 7 && ln.replace(/\D/g, "").includes(qd)))) continue;
      const t = ln.indexOf("\t"); try { seen.set(ln.slice(0, t), JSON.parse(ln.slice(t + 1))); } catch (e) {}
    }
  }
  return { rows: [...seen.values()], meta };
}
// ===== Phase 14 end =====
