#!/bin/sh
# Runs one browser test against a throwaway server on sample data, then stops only that server.
# Usage: sh scripts/e2e.sh cards
set -e
cd "$(dirname "$0")/.."
NODE_BIN=$(/usr/libexec/PlistBuddy -c "Print :ProgramArguments:0" "$HOME/Library/LaunchAgents/com.parth.tandem-server.plist")
export PATH="$(dirname "$NODE_BIN"):$PATH"
PORT=${E2E_PORT:-8896}
CONNECTOR_PORT=${E2E_CONNECTOR_PORT:-8898}
for p in $PORT $CONNECTOR_PORT; do
  if lsof -nP -iTCP:$p -sTCP:LISTEN >/dev/null 2>&1; then echo "Port $p is in use by something else, so the test won't touch it" >&2; exit 1; fi
done
DATA=$(mktemp -d)
TANDEM_DATA_DIR=$DATA npx tsx scripts/seed.ts >/dev/null
TANDEM_JOBS=off TANDEM_DATA_DIR=$DATA PORT=$PORT CONNECTOR_PORT=$CONNECTOR_PORT TANDEM_CONNECTOR_PASSPHRASE= npx tsx server/main.ts >"$DATA/server.log" 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null; rm -rf "$DATA"' EXIT
for i in 1 2 3 4 5 6 7 8 9 10; do curl -sf 127.0.0.1:$PORT/api/health >/dev/null && break; sleep 1; done
TANDEM_DATA_DIR=$DATA PORT=$PORT node "e2e/$1.mjs"
