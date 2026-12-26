#!/usr/bin/env bash
# Runs ON the Sprite. Usage: bash doris/doris.sh setup | before N | change N | after N | rewinder | look
set -uo pipefail
cd "$(dirname "$0")"
shop() { # the test shop does not survive a restart, so start it again whenever it is not answering
  curl -fs -m 2 http://127.0.0.1:4173/health >/dev/null 2>&1 && return 0
  mkdir -p data; nohup setsid node site.js >data/shop.log 2>&1 </dev/null &
  for _ in $(seq 1 40); do sleep 0.25; curl -fs -m 2 http://127.0.0.1:4173/health >/dev/null 2>&1 && return 0; done
  echo "ERROR the test shop did not start"; cat data/shop.log; return 1
}
case "${1:-}" in
  setup)
    set -e; node -v
    npm install --no-audit --no-fund
    npx playwright install --with-deps --no-shell chromium
    node -e "const{chromium}=require('playwright');(async()=>{const b=await chromium.launch({channel:'chromium'});console.log('browser',b.version());await b.close()})()"
    sync; echo "RESULT setup PASS" ;;
  before|change|after)
    shop || exit 1
    node visit.js "$1" "${2:-x}"; code=$?
    sync   # make sure the browser's files are on the disk before anyone saves the machine
    exit $code ;;
  rewinder) exec node rewinder.js ;;
  look) echo "== sprite-env"; sprite-env --help 2>&1 | head -40; echo "== checkpoints"; sprite-env checkpoints --help 2>&1 | head -40; echo "== Fly's own notes on this machine"; ls -la /.sprite 2>&1; head -c 20000 /.sprite/llm.txt 2>&1 ;;
  *) echo "usage: doris.sh setup|before N|change N|after N|rewinder|look"; exit 2 ;;
esac
