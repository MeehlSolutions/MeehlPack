# Rebuild index.html (batch + phase2 blocks) and _worker.js PAGE
import re,json
P='/mnt/project-files/pack-station/'
h=open(P+'index.html').read()
a=h.index('/* ---------- Orders board: tick many orders'); b=h.index('/* ---------- start ---------- */')
h=h[:a]+open(P+'batch.src.js').read()+'\n'+open(P+'phase2.src.js').read()+'\n'+open(P+'phase3.src.js').read()+'\n'+open(P+'phase4.src.js').read()+'\n'+open(P+'phase5.src.js').read()+'\n'+open(P+'phase6.src.js').read()+'\n'+open(P+'phase7.src.js').read()+'\n'+open(P+'phase8.src.js').read()+'\n'+open(P+'phase9.src.js').read()+'\n'+open(P+'phase10.src.js').read()+'\n'+open(P+'phase11.src.js').read()+'\n'+open(P+'phase12.src.js').read()+'\n'+open(P+'phase13.src.js').read()+'\n'+open(P+'phase14.src.js').read()+'\n'+open(P+'phase17.src.js').read()+'\n'+open(P+'phase15.src.js').read()+'\n'+open(P+'phase16.src.js').read()+'\n'+h[b:]
open(P+'index.html','w').write(h)
open('/tmp/inline.js','w').write(re.findall(r'<script>(.*?)</script>',h,re.S)[-1])
w=open(P+'_worker.js').read(); i=w.index('const PAGE = '); j=w.index('\n',i)
w=w[:i]+'const PAGE = '+json.dumps(h,ensure_ascii=False)+';'+w[j:]; open(P+'_worker.js','w').write(w)
