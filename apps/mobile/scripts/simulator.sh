#!/usr/bin/env bash
# The phone app on an iPhone or iPad simulator, for anybody: it takes no Apple account.
# `expo run:ios` asks for one even here, because the app opens biblecli.org links and logs in
# with Apple, and only our own account can sign those. A simulator runs it without.
#   npm run simulator -w @bible-cli/mobile                    on the one that's open
#   npm run simulator -w @bible-cli/mobile -- "iPhone 17"     on this one
# It builds the app and puts it there. Changes to the code then show by themselves, so run it
# again only after changing app.json, a plugin or something native, and delete ios/ before that.
set -euo pipefail
cd -P "$(dirname "$0")/.." # the widgets don’t build through a linked folder

on="${1:-}"
if [ -n "$on" ]; then
  xcrun simctl boot "$on" 2>/dev/null || true # it says so when it's already open
  xcrun simctl bootstatus "$on" > /dev/null
  open -a Simulator
else
  open=$(xcrun simctl list devices booted | grep -E 'iPhone|iPad' | grep -oE '[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}' || true)
  [ "$(grep -c . <<< "$open")" = 1 ] || { echo 'Say which simulator: npm run simulator -w @bible-cli/mobile -- "iPhone 17"' >&2; exit 1; }
  on="$open"
fi

[ -d ios ] || npx expo prebuild -p ios
log=ios/build/simulator.log
mkdir -p ios/build
echo "Building. The first time takes several minutes."
xcodebuild -workspace ios/BibleCLI.xcworkspace -scheme BibleCLI -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath ios/build/simulator \
  ARCHS="$(uname -m)" ONLY_ACTIVE_ARCH=NO COMPILER_INDEX_STORE_ENABLE=NO build > "$log" 2>&1 ||
  { grep -E 'error:' "$log" | sort -u | head -20 >&2; echo "It didn’t build. All of it is in apps/mobile/$log." >&2; exit 1; }
xcrun simctl install "$on" ios/build/simulator/Build/Products/Debug-iphonesimulator/BibleCLI.app
echo "It’s on the simulator. Open Bible CLI there once this says it’s waiting."
exec npx expo start
