#!/usr/bin/env bash
# pull_stock.sh — copy the stock Gallery and Video packages off the phone.
#
# /system/b2g/webapps/<app>/ is readable over adb (unlike /data/local/webapps).
# The copies go to vendor/stock/<app>/ for the Nokia 2780 and to
# vendor/blu-b300v/<app>/ for the BLU B300V, vendor/iris-flip/<app>/ for the
# Iris Flip, vendor/nokia-2760/<app>/ for the Nokia 2760 Flip (gitignored:
# it's KaiOS's code). Any other model stops the script.
# With two phones connected, pick one with ANDROID_SERIAL.
# tools/build_media_apps.py builds from these.
#
# Usage: ADB_VENDOR_KEYS=~/.config/kaios/adbkey tools/pull_stock.sh [app ...]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APPS=("$@")

if ! adb devices | awk 'NR>1 && $2=="device"' | grep -q .; then
  echo "error: no authorized phone in 'adb devices'" >&2
  exit 1
fi

# Each phone has its own directory, so one can't overwrite the other's apps.
model="$(adb shell getprop ro.product.model | tr -d '\r')"
if [ "$model" = "B300V" ]; then
  DEST="$ROOT/vendor/blu-b300v"
  [ ${#APPS[@]} -gt 0 ] || APPS=(gallery video shared system launcher contact settings)
elif [ "$model" = "SH3320" ]; then
  DEST="$ROOT/vendor/iris-flip"
  [ ${#APPS[@]} -gt 0 ] || APPS=(gallery video shared system launcher)
elif [ "$model" = "N139DL" ]; then
  DEST="$ROOT/vendor/nokia-2760"
  [ ${#APPS[@]} -gt 0 ] || APPS=(gallery video shared system launcher)
elif [ "$model" = "Nokia 2780" ]; then
  DEST="$ROOT/vendor/stock"
  [ ${#APPS[@]} -gt 0 ] || APPS=(gallery video shared system)
else
  echo "error: unknown phone model '$model': add it here first" >&2
  exit 1
fi

for app in "${APPS[@]}"; do
  out="$DEST/$app"
  mkdir -p "$out"
  adb pull "/system/b2g/webapps/$app/application.zip" "$out/application.zip" >/dev/null
  # The BLU's Video has no manifest next to its zip: take the one inside.
  adb pull "/system/b2g/webapps/$app/manifest.webmanifest" "$out/manifest.webmanifest" >/dev/null 2>&1 ||
    unzip -p "$out/application.zip" manifest.webmanifest > "$out/manifest.webmanifest"
  shasum -a 256 "$out/application.zip" "$out/manifest.webmanifest" > "$out/SHA256SUMS.txt"
  echo "$app: $(stat -f %z "$out/application.zip") bytes -> $out"
done
