set -e
cd /home/user/meehlpack; P=/mnt/project-files/pack-station
for f in phase2 phase4 phase6 phase7 phase12 phase13 phase14 phase15 phase16 phase17; do cp src/$f.src.js $P/$f.src.js; done
python3 tools/splice14.py dist/_worker.js; cp dist/_worker.js $P/_worker.js; python3 tools/rebuild3.py; node --check /tmp/inline.js; cp $P/_worker.js dist/_worker.js; python3 tools/splice18.py dist/_worker.js; python3 tools/splice19.py dist/_worker.js; cp dist/_worker.js $P/_worker.js; node --check dist/_worker.js; echo BUILD_OK
python3 tools/splice20.py dist/_worker.js; node --check dist/_worker.js; echo BUILD20_OK
python3 tools/splice22.py dist/_worker.js; node --check dist/_worker.js; echo BUILD22_OK
python3 tools/splice23.py dist/_worker.js; node --check dist/_worker.js; echo BUILD23_OK
python3 tools/splice24.py dist/_worker.js; node --check dist/_worker.js; echo BUILD24_OK
python3 tools/splice25.py dist/_worker.js; node --check dist/_worker.js; echo BUILD25_OK
python3 tools/splice26.py dist/_worker.js; node --check dist/_worker.js; echo BUILD26_OK
python3 tools/splice27.py dist/_worker.js; node --check dist/_worker.js; echo BUILD27_OK
python3 tools/splice28.py dist/_worker.js; node --check dist/_worker.js; echo BUILD28_OK
python3 tools/splice28b.py dist/_worker.js; node --check dist/_worker.js; echo BUILD28B_OK
python3 tools/splice29.py dist/_worker.js; node --check dist/_worker.js; echo BUILD29_OK
python3 tools/splice30.py dist/_worker.js; node --check dist/_worker.js; echo BUILD30_OK
python3 tools/splice31.py dist/_worker.js; node --check dist/_worker.js; echo BUILD31_OK
python3 tools/splice32.py dist/_worker.js; node --check dist/_worker.js; echo BUILD32_OK
python3 tools/splice33.py dist/_worker.js; node --check dist/_worker.js; echo BUILD33_OK
python3 tools/splice34.py dist/_worker.js; node --check dist/_worker.js; echo BUILD34_OK
python3 tools/splice_fedex.py dist/_worker.js; node --check dist/_worker.js; echo BUILD_FEDEX_OK
python3 tools/splice35.py dist/_worker.js; node --check dist/_worker.js; echo BUILD35_OK
python3 tools/splice36.py dist/_worker.js; node --check dist/_worker.js; echo BUILD36_OK
python3 tools/splice37.py dist/_worker.js; node --check dist/_worker.js; echo BUILD37_OK
python3 tools/splice38.py dist/_worker.js; node --check dist/_worker.js; echo BUILD38_OK
python3 tools/splice_ai.py dist/_worker.js; node --check dist/_worker.js; echo BUILD_AI_OK
