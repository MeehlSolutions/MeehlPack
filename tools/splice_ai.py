# Claude access: keys, actions, approvals, the connector and the PIN guessing limit (Patrick, Dec 21). Idempotent. Run last.
import json, sys
p = sys.argv[1]; s = open(p).read()
def rep(src, old, new, what=""):
    if new in src: return src
    assert src.count(old) == 1, "anchor missing: " + (what or old[:60]) + " (found " + str(src.count(old)) + ")"
    return src.replace(old, new)
srv = "\n".join(open("tools/" + f).read().strip() for f in ("server_ai.js", "server_ai_do.js", "server_ai_mcp.js"))
pg = json.loads(s[s.index("const PAGE = ") + 13:s.index("\n", s.index("const PAGE = "))].rstrip().rstrip(";"))
k = pg.index("const DEF_PACKS=["); srv = srv.replace("// Every counted item in one list", "const AI_PACKS = " + pg[k + 16:pg.index("\n];", k) + 2] + "; // the page's DEF_PACKS: kits until someone edits them\n// Every counted item in one list", 1)
a, b = "// ===== Claude access: AI keys =====", "// ===== Claude access end ====="
if a in s:
    i = s.index(a); j = s.index(b, i) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
s = rep(s, "  await identify(req, env);\n  const deny = roleGate(req, url);",
        "  { const no = (await identifyApi(req, env)) || aiGate(req, url); if (no) return withCors(no, corsHeaders(req, env)); }\n  return runApi(req, env, ctx, url);\n}\n// everything after the caller is known, so Claude's actions go through the same checks and log\nasync function runApi(req, env, ctx, url) {\n  const deny = roleGate(req, url);", "identify")
s = rep(s, "async function mainFetch(req, env, ctx) {\n  const url = new URL(req.url);\n", "async function mainFetch(req, env, ctx) {\n  const url = new URL(req.url);\n  { const r = await aiPublic(req, env, ctx, url); if (r) return r; }\n", "connector")
s = rep(s, '    if (p === "/api/x/me") {', '    if (p === "/api/x/ai" || p.startsWith("/api/x/ai/")) return await aiRoutes(req, env, null, url, w, b);\n    if (p === "/api/x/aikeys") return await aiApi(req, env, w, b);\n    if (p === "/api/x/me") {', "routes")
s = rep(s, 'const AUDIT_PATHS = {\n', 'const AUDIT_PATHS = {\n  "/api/x/aikeys": "Changed Claude access", "/api/x/ai/req": "Answered Claude", "/api/x/ai/undo": "Undid a Claude change",\n', "audit")
s = rep(s, "const seeded = await priceSeedOnce(env, w.name); await costPatchMdt1(env);", "const seeded = w.ai ? false : await priceSeedOnce(env, w.name); if (!w.ai) await costPatchMdt1(env); // a lookup by a key never runs these one-time fixes", "price fixes")
s = rep(s, "  const res = url.pathname === \"/api/x/pay\" ?", "  const res = await aiRedact(req, url, url.pathname === \"/api/x/pay\" ?", "redact")
s = rep(s, ": await APP.route(req, env);\n  if (bodyTxt ||", ": await APP.route(req, env));\n  if (bodyTxt ||", "redact end")
# the guess counter lives in the PrintQueue Durable Object class (own instance), so no new migration is needed
s = rep(s, "  async fetch(req) {\n    const u = new URL(req.url); const op = u.pathname.slice(1);\n",
        "  async alarm() { await pinGuardClean(this.st); await aiClean(this.st); }\n  async fetch(req) {\n    const u = new URL(req.url); const op = u.pathname.slice(1);\n    if (op === \"pinguard\") return pinGuardDO(this.st, req);\n    if (op === \"aistore\") return aiDO(this.st, req);\n", "print queue")
# the sign-in page uses the same counter
i = s.index("async function siteGate("); j = s.index("\n}", i); g = s[i:j]
g = rep(g, '    const ip = req.headers.get("cf-connecting-ip") || "x"; const k = "lf:" + ip; const fails = (await kvGet(env, k, 0)) || 0;\n    if (fails >= 8) return json({ error: "locked", message: "Too many wrong PINs. Wait 15 minutes and try again." }, 429);\n    const b = await req.json().catch(() => ({}));\n    const w = await whoForPin(env, String(b.pin || "").trim());\n    if (!w) { await env.PACK_KV.put(k, JSON.stringify(fails + 1), { expirationTtl: 900 }); return json(',
        '    const b = await req.json().catch(() => ({})); const pin = String(b.pin || "").trim();\n    const w = await whoForPin(env, pin);\n    const uid = await sessOk(env, req);\n    if (!(w && uid === w.id)) { const until = await pinGuard(req, env, pin, !w, uid); if (until) return pinLocked(until); }\n    if (!w) { return json(', "login")
s = s[:i] + g + s[j:]
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i)
h = json.loads(s[i:j].rstrip().rstrip(";"))
h = rep(h, 'e.approved?"Approved by "+e.approved:""].filter', 'e.approved?"Approved by "+e.approved:"", e.sum||""].filter', "activity log")
blk = open("src/ai.src.js").read().rstrip()
ca, cb = "/* ---------- Claude access (Dec 21)", "/* ---------- Claude access end ---------- */"
if ca in h:
    x = h.index(ca); y = h.index(cb) + len(cb); h = h[:x] + blk + h[y:]
else:
    k = h.index("/* ---------- start ---------- */"); h = h[:k] + blk + "\n" + h[k:]
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]
open(p, "w").write(s); print("spliced claude access")
