# Rebuild only the owner emails (firmware and documentation tabs) into dist/_worker.js, without the original build folder.
# Run from the repo: python3 tools/rebuild_owner_mail.py <git ref of the last build>   (default HEAD)
import json, subprocess, sys
ref = sys.argv[1] if len(sys.argv) > 1 else "HEAD"; W = "dist/_worker.js"; s = open(W).read()
old = lambda f: subprocess.run(["git", "show", ref + ":" + f], capture_output=True, text=True, check=True).stdout
def swap(h, f):
    a, b = old(f), open(f).read()
    if b in h: return h
    assert h.count(a) == 1, f + " isn't in the page as built from " + ref; return h.replace(a, b)
i = s.index("const PAGE = ") + len("const PAGE = "); j = s.index("\n", i); h = json.loads(s[i:j].rstrip().rstrip(";"))
for f in ("src/phase38.src.js", "src/phase15.src.js"): h = swap(h, f)
s = s[:i] + json.dumps(h, ensure_ascii=False) + ";" + s[j:]; open(W, "w").write(s)
for t in ("tools/splice38.py", "tools/splice_ai.py"): subprocess.run([sys.executable, t, W], check=True)
subprocess.run(["node", "--check", W], check=True); print("BUILD_OK")
