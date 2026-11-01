#!/bin/sh
# Tests, rebuilds the UI, restarts the launchd service behind the tunnel.
set -e
cd "$(dirname "$0")/.."
npm test
npm run build
launchctl kickstart -k "gui/$(id -u)/com.parth.tandem-server"
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 1
  curl -sf 127.0.0.1:8793/api/health && echo " live" && exit 0
done
echo "server did not come back" >&2
exit 1
