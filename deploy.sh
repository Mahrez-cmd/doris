#!/usr/bin/env bash
# Copies the code to both Sprites and restarts their services. Run from this folder: bash deploy.sh [desk|computer|all]
set -euo pipefail
cd "$(dirname "$0")"
FLY=${FLY:-fly}; command -v "$FLY" >/dev/null || FLY="$HOME/.fly/bin/fly"
O=(-o maazi_mahrez)
what=${1:-all}
if [[ $what == all || $what == desk ]]; then
  timeout 150 "$FLY" sprites file push "${O[@]}" -s doris-front-desk -r -p desk /home/sprite/doris/desk >/dev/null
  timeout 150 "$FLY" sprites file push "${O[@]}" -s doris-front-desk -r -p shop /home/sprite/doris/shop >/dev/null
  timeout 150 "$FLY" sprites file push "${O[@]}" -s doris-front-desk -r -p site /home/sprite/doris/site >/dev/null
  timeout 150 "$FLY" sprites services restart "${O[@]}" -s doris-front-desk http
fi
if [[ $what == all || $what == computer ]]; then
  timeout 150 "$FLY" sprites file push "${O[@]}" -s mcp-doris-computer computer/hands.js /home/sprite/doris/hands.js >/dev/null
  timeout 150 "$FLY" sprites services restart "${O[@]}" -s mcp-doris-computer hands
fi
