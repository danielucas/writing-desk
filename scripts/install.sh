#!/bin/sh
# Build the release app and put it in /Applications. Your writing is stored separately and isn't touched.
set -e
cd "$(dirname "$0")/.."
APP="Writing Desk.app"
pnpm tauri build --bundles app
if pgrep -f "/Applications/$APP/Contents/MacOS/" >/dev/null; then
  echo "Writing Desk is open. Quit it (⌘Q), then run this again." >&2
  exit 1
fi
rm -rf "/Applications/$APP"
ditto "src-tauri/target/release/bundle/macos/$APP" "/Applications/$APP"
echo "Installed /Applications/$APP"
