const fs=require("fs");
const [,,src,idx,wIn,outHtml,outWorker]=process.argv;
const ih=fs.readFileSync(idx,"utf8");
const m=/^const CAT = (\{.*\});\s*$/m.exec(ih); if(!m) throw "no CAT";
JSON.parse(m[1]);
const c128=fs.readFileSync("/tmp/c128.txt","utf8").trim(); if(c128.length!==1166) throw "c128";
let h=fs.readFileSync(src,"utf8").replace("/*CAT*/null", m[1]).replace("/*C128*/", c128);
fs.writeFileSync(outHtml,h);
let w=fs.readFileSync(wIn,"utf8");
if(w.includes("RECV_PAGE")) throw "already patched";
w=w.replace(/^const PAGE = .*$/m, s=> s+"\nconst RECV_PAGE = "+JSON.stringify(h)+";");
w=w.replace(`    if (url.pathname === "/api/lookup")`,
`    if (url.pathname === "/receive" || url.pathname === "/receive/")
      return new Response(RECV_PAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-cache", "permissions-policy": "camera=(self)", "x-robots-tag": "noindex" } });
    if (url.pathname === "/api/stock/all" && req.method === "GET") return withCors(await stockAll(req, env), cors);
    if (url.pathname === "/api/lookup")`);
w=w.replace(`// body: { key, inc:`, `// Every store variant with its SKU, name and stock (Receiving page search + live counts).
async function stockAll(req, env) {
  if (!env.SQUARESPACE_API_KEY) return json({ error: "stock_not_configured" }, 501);
  if (!pinOk(req, env)) return json({ error: "bad_pin" }, 401);
  const out = []; let cursor = "";
  for (let page = 0; page < 40; page++) {
    const r = await sq(env, cursor ? "?cursor=" + encodeURIComponent(cursor) : "");
    if (!r.ok) return json({ error: r.status === 401 || r.status === 403 ? "squarespace_auth" : "squarespace_error", status: r.status, message: r.text.slice(0, 300) }, 502);
    for (const it of (r.body && r.body.inventory) || []) out.push({ variantId: it.variantId, sku: it.sku || "", descriptor: it.descriptor || "", unlimited: !!it.isUnlimited, qty: it.isUnlimited ? null : (it.quantity ?? 0) });
    const p = r.body && r.body.pagination;
    if (!p || !p.hasNextPage || !p.nextPageCursor) break;
    cursor = p.nextPageCursor;
  }
  return json({ inventory: out });
}
// body: { key, inc:`);
for(const k of ["stockAll(req, env)","/receive","async function stockAll"]) if(!w.includes(k)) throw "patch fail "+k;
fs.writeFileSync(outWorker,w);
console.log("ok", h.length, w.length);
