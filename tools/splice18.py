# Phase 18: shared print queue. Idempotent: replaces its own blocks each build.
import json, sys, re
p = sys.argv[1]; s = open(p).read()
srv = open("tools/server18.js").read().strip()
a, b = "// ===== Phase 18: shared print queue =====", "// ===== Phase 18 end ====="
if a in s:
    i = s.index(a); j = s.index(b) + len(b); s = s[:i] + srv + s[j:]
else:
    k = s.index("export default APP;"); s = s[:k] + srv + "\n" + s[k:]
hook_old = 'const res = url.pathname.startsWith("/api/x/") ? withCors(await x13(req, env, url), corsHeaders(req, env))'
hook_new = 'const res = url.pathname.startsWith("/api/x/pq/") ? withCors(await pq18(req, env, url), corsHeaders(req, env)) : url.pathname.startsWith("/api/x/") ? withCors(await x13(req, env, url), corsHeaders(req, env))'
if 'await pq18(req, env, url)' not in s:
    assert s.count(hook_old) == 1, "pq hook anchor missing"; s = s.replace(hook_old, hook_new)
# client: append phase18 to the shared /common.js (used by the station and /receive)
i = s.index("const COMMON_JS = ") + len("const COMMON_JS = "); j = s.index(";\n", i)
c = json.loads(s[i:j]); M = "/* ===== phase18 print queue ===== */"
if M in c: c = c[:c.index(M)].rstrip() + "\n"
c = c + "\n" + open("src/phase18.src.js").read()
s = s[:i] + json.dumps(c) + s[j:]
open(p, "w").write(s); print("spliced phase18")
