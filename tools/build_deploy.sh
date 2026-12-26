#!/usr/bin/env bash
# build_deploy.sh — build the packages that replace the stock keyboard entry
# through the apps service (no root).
#
# The trick: the apps service derives an install's name from
# b2g_features.origin when present (apps_registry::get_unique_name). Setting
# `"origin": "keyboard"` makes installPackage treat the package as an UPDATE of
# the preloaded `keyboard` app instead of deduping it to keyboard1. The
# service then removes the vroot/keyboard symlink into /system and points it at
# the newly installed copy under /data/local/webapps/installed/keyboard.
#
# Each package is app/ (shared) plus one device's files:
#   devices/<device>/keyboard/   stock files that differ per phone, copied in
#   devices/<device>/append/     text added to the end of the shared file
#
# Usage: tools/build_deploy.sh [device ...]      (default: every device)
#
# Produces, per device:
#   build/<device>/application.zip          our patched keyboard
#   build/<device>/deploy_selfcontained.js  what the phone imports (zip embedded)
#   build/<device>/SHA256SUMS.txt
#   build/<device>/m                        update manifest (absolute package_path)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REF="$ROOT/tools/ref-zigbert.rsa"
BASE_URL="${BASE_URL:-http://127.0.0.1:8088}"

[ -f "$REF" ] || { echo "error: missing $REF"; exit 1; }

inject_origin() {
  python3 -I - "$1" <<'PY'
import json, sys
p = sys.argv[1]
m = json.load(open(p))
b = m.setdefault("b2g_features", {})
b["origin"] = "keyboard"
json.dump(m, open(p, "w"), separators=(",", ":"))
PY
}

# Put profiles/predict.json (the only copy of the built-in prediction rules)
# into the packaged predict_core.js, in place of its placeholder.
inject_predict_defaults() {
  python3 -I - "$ROOT/profiles/predict.json" "$1" <<'PY'
import json, sys
src, target = sys.argv[1], sys.argv[2]
d = json.load(open(src, encoding="utf-8"))
if not isinstance(d, dict) or not isinstance(d.get("rules"), dict) or not d["rules"]:
    sys.exit(f"{src}: expected an object with a non-empty \"rules\" object")
marker = "/*@predict-defaults@*/ null"
s = open(target, encoding="utf-8").read()
if s.count(marker) != 1:
    sys.exit(f"{target}: expected the placeholder {marker!r} once, found {s.count(marker)}")
s = s.replace(marker, json.dumps(d, ensure_ascii=True, separators=(",", ":")))
open(target, "w", encoding="utf-8").write(s)
print(f"predict defaults: {len(d['rules'])} rules from {src}")
PY
}

# files.json: every file in the package, for the config page's "Refresh keyboard
# files" button (it re-downloads each one with cache: "reload"; see NOTES.md).
write_file_list() {
  python3 -I - "$1" <<'LIST'
import hashlib, json, os, sys
root = sys.argv[1]
files = sorted(
    os.path.relpath(os.path.join(d, f), root).replace(os.sep, "/")
    for d, _, fs in os.walk(root) for f in fs
)
# "built": a hash of the contents, not a time, so the same sources give the
# same zip (deploys skip a build the phone already has).
h = hashlib.sha256()
for f in files:
    h.update(f.encode() + b"\0" + open(os.path.join(root, f), "rb").read() + b"\0")
json.dump({"built": h.hexdigest()[:12], "files": files + ["files.json"]},
          open(os.path.join(root, "files.json"), "w"), separators=(",", ":"))
print(f"files.json: {len(files) + 1} files")
LIST
}

# Add one device's files to the shared ones. A device file must not exist in
# app/ too: that would be two copies of which only one is used.
add_device_files() {
  local dev="$1" work="$2" f
  ( cd "$dev/keyboard" && find . -type f ! -name .DS_Store ) | while read -r f; do
    [ ! -e "$work/$f" ] || { echo "error: $f is in both app/ and $dev/keyboard/" >&2; exit 1; }
    mkdir -p "$(dirname "$work/$f")"
    cp "$dev/keyboard/$f" "$work/$f"
  done
  [ -d "$dev/append" ] || return 0
  ( cd "$dev/append" && find . -type f ! -name .DS_Store ) | while read -r f; do
    [ -f "$work/$f" ] || { echo "error: $dev/append/$f has no file to append to" >&2; exit 1; }
    cat "$dev/append/$f" >> "$work/$f"
  done
}

build_one() {
  local name="$1" dev="$ROOT/devices/$1" out="$ROOT/build/$1"
  [ -f "$dev/device.json" ] || { echo "error: unknown device $name (no $dev/device.json)" >&2; exit 1; }
  local work="$ROOT/build/.work-$name"

  # Only this build's files: build/<device>/ also holds the other apps' builds.
  rm -rf "$work"
  rm -f "$out"/{application.zip,application.plain.zip,m,deploy_selfcontained.js,SHA256SUMS.txt}
  mkdir -p "$out" "$work"
  cp -R "$ROOT/app"/. "$work"/
  add_device_files "$dev" "$work"
  find "$work" -name '.DS_Store' -delete
  inject_origin "$work/manifest.webmanifest"
  inject_predict_defaults "$work/js/predict_core.js"
  write_file_list "$work"
  if command -v node >/dev/null; then node --check "$work/js/predict_core.js"; fi

  ( cd "$work" && zip -r -X -q "$out/application.plain.zip" . )
  python3 -I "$ROOT/tools/add_meta_inf.py" \
    "$out/application.plain.zip" "$REF" "$out/application.zip" >/dev/null

  local size
  size=$(stat -f %z "$out/application.zip" 2>/dev/null || stat -c %s "$out/application.zip")
  cat > "$out/m" <<JSON
{
  "name": "Keyboard",
  "version": "1.0",
  "package_path": "$BASE_URL/${out#$ROOT/}/application.zip",
  "size": $size,
  "developer": { "name": "local" }
}
JSON

  python3 "$ROOT/tools/build_selfcontained_deploy.py" --device "$name"
  ( cd "$out" && shasum -a 256 application.zip deploy_selfcontained.js > SHA256SUMS.txt )
  rm -rf "$work"
  echo "$name: $out/application.zip ($size bytes)"
  echo
}

DEVICES=("$@")
if [ ${#DEVICES[@]} -eq 0 ]; then
  for d in "$ROOT"/devices/*/device.json; do DEVICES+=("$(basename "$(dirname "$d")")"); done
fi
for d in "${DEVICES[@]}"; do build_one "$d"; done

echo "Serve with: python3 tools/serve.py"
echo "Deploy (after the JScalated loader):"
echo "  Nokia 2780: javascript:import('$BASE_URL/nd1')"
echo "  BLU B300V:  javascript:import('$BASE_URL/bd1')"
echo "  Iris Flip:  javascript:import('$BASE_URL/id1')"
echo "  Nokia 2760: javascript:import('$BASE_URL/md1')"
