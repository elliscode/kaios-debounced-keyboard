#!/usr/bin/env bash
# pull_stock.sh — copy the stock Gallery and Video packages off the phone.
#
# /system/b2g/webapps/<app>/ is readable over adb (unlike /data/local/webapps).
# The copies go to vendor/stock/<app>/ (gitignored: it's KaiOS's code).
# tools/build_media_apps.py builds from these.
#
# Usage: ADB_VENDOR_KEYS=~/.config/kaios/adbkey tools/pull_stock.sh [app ...]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APPS=("$@")
[ ${#APPS[@]} -gt 0 ] || APPS=(gallery video shared system)

if ! adb devices | awk 'NR>1 && $2=="device"' | grep -q .; then
  echo "error: no authorized phone in 'adb devices'" >&2
  exit 1
fi

for app in "${APPS[@]}"; do
  out="$ROOT/vendor/stock/$app"
  mkdir -p "$out"
  adb pull "/system/b2g/webapps/$app/application.zip" "$out/application.zip" >/dev/null
  adb pull "/system/b2g/webapps/$app/manifest.webmanifest" "$out/manifest.webmanifest" >/dev/null
  shasum -a 256 "$out/application.zip" "$out/manifest.webmanifest" > "$out/SHA256SUMS.txt"
  echo "$app: $(stat -f %z "$out/application.zip") bytes -> $out"
done
