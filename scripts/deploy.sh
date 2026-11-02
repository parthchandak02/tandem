#!/bin/sh
# Tests, rebuilds the UI, restarts the launchd service behind the tunnel.
set -e
cd "$(dirname "$0")/.."
# Build and test with the same Node that launchd runs the server with, whatever this shell's
# default is. Several Node versions live on this Mac, and Tandem needs 22.5 or newer.
NODE_BIN=$(/usr/libexec/PlistBuddy -c "Print :ProgramArguments:0" "$HOME/Library/LaunchAgents/com.parth.tandem-server.plist")
export PATH="$(dirname "$NODE_BIN"):$PATH"
node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit(a>22||(a===22&&b>=5)?0:1)" || { echo "Tandem needs Node 22.5 or newer, found $(node -v) at $(command -v node)" >&2; exit 1; }
npm test
npm run build
launchctl kickstart -k "gui/$(id -u)/com.parth.tandem-server"
for i in 1 2 3 4 5 6 7 8 9 10; do
  sleep 1
  curl -sf 127.0.0.1:8793/api/health && echo " live" && exit 0
done
echo "server did not come back" >&2
exit 1
