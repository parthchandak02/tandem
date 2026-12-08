#!/bin/sh
# Runs one browser test against a throwaway server on sample data, then stops only that server.
# Usage: sh scripts/e2e.sh cards
set -e
cd "$(dirname "$0")/.."
# The server runs as a system service since 8 Nov 2026; before that it was a login agent.
# On the VPS (since 9 Nov 2026) systemd runs /usr/local/bin/node; on the Mac it was launchd.
if [ -x /usr/libexec/PlistBuddy ]; then
  PLIST=/Library/LaunchDaemons/com.parth.tandem-server.plist
  [ -f "$PLIST" ] || PLIST="$HOME/Library/LaunchAgents/com.parth.tandem-server.plist"
  NODE_BIN=$(/usr/libexec/PlistBuddy -c "Print :ProgramArguments:0" "$PLIST")
else
  NODE_BIN=$(systemctl show -p ExecStart --value tandem-server | sed -n 's/.*path=\([^ ;]*\).*/\1/p')
  [ -n "$NODE_BIN" ] || NODE_BIN=/usr/local/bin/node
  NODE_BIN=$(readlink -f "$NODE_BIN") # /usr/local/bin/node is a link; npm lives beside the real one
fi
export PATH="$(dirname "$NODE_BIN"):$PATH"
# On the VPS /etc/environment points PLAYWRIGHT_BROWSERS_PATH at /opt/ms-playwright, which may
# hold an older browser while the matching one lives in ~/.cache/ms-playwright.
if [ -n "$PLAYWRIGHT_BROWSERS_PATH" ] && ! node -e "const fs = require('node:fs'), { chromium } = require('playwright'); process.exit(fs.existsSync(chromium.executablePath()) ? 0 : 1)" 2>/dev/null; then
  unset PLAYWRIGHT_BROWSERS_PATH
fi
PORT=${E2E_PORT:-8896}
CONNECTOR_PORT=${E2E_CONNECTOR_PORT:-8898}
VIEW_PORT=${E2E_VIEW_PORT:-8897}
for p in $PORT $CONNECTOR_PORT $VIEW_PORT; do
  if lsof -nP -iTCP:$p -sTCP:LISTEN >/dev/null 2>&1; then echo "Port $p is in use by something else, so the test won't touch it" >&2; exit 1; fi
done
mkdir -p local/shots # screenshots land here; git ignores local/
DATA=$(mktemp -d)
TANDEM_DATA_DIR=$DATA npx tsx scripts/seed.ts >/dev/null
# The full offline map (data/maps) is too big for git; link it in so the map test can save it.
MAPS=${E2E_MAPS_DIR:-$PWD/data/maps}
[ -d "$MAPS" ] && ln -s "$MAPS" "$DATA/maps"
TANDEM_JOBS=off TANDEM_DATA_DIR=$DATA PORT=$PORT CONNECTOR_PORT=$CONNECTOR_PORT VIEW_PORT=$VIEW_PORT TANDEM_CONNECTOR_PASSPHRASE= node --import tsx server/main.ts >"$DATA/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$DATA"' EXIT
ok=
for i in 1 2 3 4 5 6 7 8 9 10; do
  if curl -sf 127.0.0.1:$PORT/api/health >/dev/null; then ok=1; break; fi
  sleep 1
done
if [ -z "$ok" ]; then
  echo "Throwaway server on port $PORT never became healthy" >&2
  exit 1
fi
TANDEM_DATA_DIR=$DATA PORT=$PORT VIEW_PORT=$VIEW_PORT node "e2e/$1.mjs"
