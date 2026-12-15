#!/usr/bin/env bash
set -u
ROOT="$(pwd)"
npm run build:basenames 2>&1 | tail -2
node scripts/tiles.mjs 2>&1 | tail -2
PORT=8793
serve_capture() {
  local label="$1"
  npx wrangler pages dev public --port $PORT >/tmp/serve.log 2>&1 &
  for i in $(seq 1 120); do curl -sf "http://127.0.0.1:$PORT/" >/dev/null && break; sleep 1; done
  PORT=$PORT node qa/331-place-names/capture.mjs "$label"
  pkill -9 -f "wrangler pages dev" 2>/dev/null; sleep 3
}
serve_capture planned-after
cp public/js/sheets/style.js /tmp/style-after.js
git show 676c1ba2:public/js/sheets/style.js > public/js/sheets/style.js
serve_capture planned-before
cp /tmp/style-after.js public/js/sheets/style.js
python3 - "$ROOT" <<'EOF'
import sys, os
root = sys.argv[1]
a_dir = os.path.join(root, 'qa/331-place-names/shots-planned-before')
b_dir = os.path.join(root, 'qa/331-place-names/shots-planned-after')
same, diff = 0, []
for f in sorted(os.listdir(a_dir)):
    if not f.endswith('.png'): continue
    a = open(os.path.join(a_dir, f), 'rb').read()
    b = open(os.path.join(b_dir, f), 'rb').read()
    if a == b: same += 1
    else: diff.append(f'{f} ({len(a)} vs {len(b)} bytes)')
print(f'pixel-control: {same} captures byte-identical; differing: {diff or "none"}')
EOF
