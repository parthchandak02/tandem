#!/bin/sh
# Tests, rebuilds the UI, restarts the service behind the tunnel (systemd on the VPS, launchd on a Mac).
set -e
cd "$(dirname "$0")/.."
# Build and test with the same Node that launchd runs the server with, whatever this shell's
# default is. Several Node versions live on this Mac, and Tandem needs 22.5 or newer.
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
node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>22||(a===22&&b>=5)?0:1)" || { echo "Tandem needs Node 22.5 or newer, found $(node -v) at $(command -v node)" >&2; exit 1; }
npm test
# A page still open on a phone may ask for files from the build it started with, so the last few
# weeks of builds stay available (server/main.ts and server/view.ts serve them when dist has none).
mkdir -p data/old-builds/assets
[ -d dist/assets ] && cp -pn dist/assets/* data/old-builds/assets/ 2>/dev/null || true
npm run build
find data/old-builds/assets -type f -mtime +30 -delete
if command -v systemctl >/dev/null; then sudo systemctl restart tandem-server; else "$HOME/bin/mac-services/restart" com.parth.tandem-server; fi
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 1
  curl -sf 127.0.0.1:8793/api/health && echo " live" && exit 0
done
echo "server did not come back" >&2
exit 1
