#!/usr/bin/env python3
"""build_media_apps.py — build patched Gallery / Video packages and their
deploy + rollback modules.

Input:  vendor/stock/<app>/application.zip + manifest.webmanifest
        vendor/stock/shared/application.zip (for js/utils/media/mediadb.js)
        (from tools/pull_stock.sh; KaiOS's code, not committed)
        media/perf_log.js (timing logger)
Output: build/<app>/application.zip     patched + META-INF shim
        build/deploy_<app>.js           self-contained deploy (served as /gN, /vN)
        build/recover_<app>.js          rollback (served as /hN, /wN)

Each edit is an exact string replacement that must match exactly once, so a
different stock build fails loudly instead of being patched in the wrong place.

Usage: python3 tools/build_media_apps.py [gallery] [video]
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, "tools", "ref-zigbert.rsa")
PERF = os.path.join(ROOT, "media", "perf_log.js")

# Shared MediaDB (from vendor/stock/shared). Each app ships its own patched
# copy as js/mediadb.js instead of loading http://shared.localhost/..., so
# Music and the other apps keep the stock one.
MEDIADB_SRC = "js/utils/media/mediadb.js"
MEDIADB_EDITS = [
    # One storage walk per scan instead of two. The stock scan first walks
    # "files changed since the newest one we know" (Gecko still visits every
    # file for that: 0.8-5.5 s on the SD card, finding 0), then walks
    # everything again to find deletions. The full walk + diff already adds
    # new and changed files, so skip the "since" walk unless this is the very
    # first scan (empty database).
    ("js/mediadb.js",
     "n(c.details.storages,null,t).then(function(t){",
     "(c.details.firstscan?n(c.details.storages,null,t):Promise.resolve([])).then(function(t){"),
]

# Rescan when the app comes back to the screen only if the last complete scan
# is older than this (live add/delete events still arrive meanwhile).
RESCAN_MS = 300000

APPS = {
    "gallery": {
        "perf_tag": "gperf",
        "deploy_tag": "gdeploy",
        "recover_tag": "grecover",
        # First local, synchronous script (after shared lazy_loader.js).
        "perf_into": "js/globals.js",
        "edits": [
            # Load our patched MediaDB.
            ("js/startup.js",
             '"http://shared.localhost/js/utils/media/mediadb.js"',
             '"js/mediadb.js"'),
            # After the first 12 thumbnails: go straight to the rest of the
            # list. Stock code first walked all 1134 files (6.4 s) to compare a
            # count with the database, then waited a fixed 1 s.
            ("js/enumerate.js",
             """      if (1 === this.currentBatch) {
        const storages = navigator.b2g.getDeviceStorages(photodb.mediaType);
        Promise.all([
          this.getDBFilesCount(),
          this.getDeviceStorageFiles(storages)
        ]).then(([dbFilesCount, deviceStorageFiles]) => {
          const deviceStorageFilesCount = deviceStorageFiles.length;
          if (
            deviceStorageFilesCount !== dbFilesCount &&
            deviceStorageFilesCount < BATCH_SIZE &&
            dbFilesCount > BATCH_SIZE
          ) {
            this.enumerateEnd = true;
            this.stopEnumerate();
            this.startScan();
            return;
          }
          setTimeout(() => {
            if (photodb.state === MediaDB.READY) {
              this.startOthersEnumerate();
            } else {
              photodb.addEventListener(
                'ready',
                this.startOthersEnumerate.bind(this)
              );
            }
          }, this.ENUMERATE_INTERVAL);
        });
        return;
      }
""",
             """      if (1 === this.currentBatch) {
        // [patched] no count-check walk, no 1 s pause. Entries for files
        // that are gone are removed by the scan that follows.
        if (photodb.state === MediaDB.READY) {
          this.startOthersEnumerate();
        } else {
          const onReady = () => {
            photodb.removeEventListener('ready', onReady);
            this.startOthersEnumerate();
          };
          photodb.addEventListener('ready', onReady);
        }
        return;
      }
"""),
            # Remember when a scan last completed...
            ("js/gallery.js",
             """  photodb.onscanend = (e) => {
    lock.unlock();""",
             """  photodb.onscanend = (e) => {
    window.__lastScanEnd = Date.now(); // [patched]
    lock.unlock();"""),
            # ...and only rescan on return to the screen if that was a while ago.
            ("js/gallery.js",
             """    if (!document.hidden) {
      photodb.scan();
      shareProcess = false;""",
             """    if (!document.hidden) {
      // [patched] throttle the rescan on every return to the screen
      if (Date.now() - (window.__lastScanEnd || 0) > %d) {
        photodb.scan();
      }
      shareProcess = false;""" % RESCAN_MS),
        ],
    },
    "video": {
        "perf_tag": "vperf",
        "deploy_tag": "vdeploy",
        "recover_tag": "vrecover",
        # First local script (defer, right after mediadb.js).
        "perf_into": "js/db.js",
        "edits": [
            # Load our patched MediaDB.
            ("index.html",
             'src="http://shared.localhost/js/utils/media/mediadb.js"',
             'src="js/mediadb.js"'),
            # No scan at open (it competed with loading the list); scan once
            # the list is complete, with a 15 s fallback.
            ("js/db.js",
             'new MediaDB("videos",null),',
             'new MediaDB("videos",null,{autoscan:!1}),setTimeout(()=>videoMediaDB.scanWhenReady(),15e3),'),
            ("js/db.js",
             'stopEnumerate(){',
             'scanWhenReady(){if(videoMediaDB.scanStarted)return;videoMediaDB.scanStarted=!0;const d=videoMediaDB.videodb;if(d.state===MediaDB.READY)d.scan();else{const h=()=>{d.removeEventListener("ready",h),d.scan()};d.addEventListener("ready",h)}},'
             'maybeRescan(){videoMediaDB.scanStarted&&Date.now()-(videoMediaDB.lastScanEnd||0)>%d&&videoMediaDB.videodb.scan()},'
             'stopEnumerate(){videoMediaDB.scanWhenReady(),' % RESCAN_MS),
            # Throttle the rescan on every return to the screen.
            ("js/db.js",
             'videoMediaDB.videodb.scan(this)',
             'videoMediaDB.maybeRescan()'),
            ("js/db.js",
             'onscanend=()=>{',
             'onscanend=()=>{videoMediaDB.lastScanEnd=Date.now(),'),
            # No fixed 1 s pause between batches.
            ("js/db.js",
             'ENUMERATE_INTERVAL:1e3',
             'ENUMERATE_INTERVAL:0'),
            # Bug: passed the result of calling startOthersEnumerate() instead
            # of the function, so it ran (and threw) while the DB was not ready
            # yet, and the list stopped at 10 videos. One-shot listener now.
            ("js/db.js",
             'videoMediaDB.videodb.addEventListener("ready",videoMediaDB.startOthersEnumerate())',
             '(()=>{const h=()=>{videoMediaDB.videodb.removeEventListener("ready",h),videoMediaDB.startOthersEnumerate()};videoMediaDB.videodb.addEventListener("ready",h)})()'),
        ],
    },
}


def prepend_after_use_strict(src, code):
    """Insert code after a leading "use strict" directive, if any, so the
    original file keeps strict mode."""
    for d in ('"use strict";', "'use strict';"):
        if src.startswith(d):
            return d + "\n" + code + "\n" + src[len(d):]
    return code + "\n" + src


def apply_edits(work, edits):
    for rel, old, new in edits:
        p = os.path.join(work, rel)
        s = open(p, encoding="utf-8").read()
        n = s.count(old)
        if n != 1:
            sys.exit(f"edit anchor in {rel} matched {n} times (expected 1): {old[:80]!r}")
        open(p, "w", encoding="utf-8").write(s.replace(old, new))


def build(app):
    cfg = APPS[app]
    stock = os.path.join(ROOT, "vendor", "stock", app)
    stock_zip = os.path.join(stock, "application.zip")
    stock_man = os.path.join(stock, "manifest.webmanifest")
    if not os.path.exists(stock_zip):
        sys.exit(f"missing {stock_zip}: run tools/pull_stock.sh first")

    out = os.path.join(ROOT, "build", app)
    work = os.path.join(ROOT, "build", f".work-{app}")
    shutil.rmtree(out, ignore_errors=True)
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(out)
    with zipfile.ZipFile(stock_zip) as z:
        if any(n.startswith("META-INF/") for n in z.namelist()):
            sys.exit(f"{stock_zip} already has META-INF/; unexpected for a preloaded app")
        z.extractall(work)

    # 1. Timing logger.
    perf = open(PERF, encoding="utf-8").read().replace("__PERF_TAG__", cfg["perf_tag"])
    target = os.path.join(work, cfg["perf_into"])
    src = open(target, encoding="utf-8").read()
    open(target, "w", encoding="utf-8").write(prepend_after_use_strict(src, perf))

    # 2. Our MediaDB copy, then the code edits.
    shared_zip = os.path.join(ROOT, "vendor", "stock", "shared", "application.zip")
    if not os.path.exists(shared_zip):
        sys.exit(f"missing {shared_zip}: run tools/pull_stock.sh first")
    if os.path.exists(os.path.join(work, "js", "mediadb.js")):
        sys.exit(f"{app} already has js/mediadb.js")
    with zipfile.ZipFile(shared_zip) as z:
        open(os.path.join(work, "js", "mediadb.js"), "wb").write(z.read(MEDIADB_SRC))
    apply_edits(work, MEDIADB_EDITS)
    apply_edits(work, cfg["edits"])

    # 3. origin = app name in the zip's manifest, as the keyboard build does.
    man_path = os.path.join(work, "manifest.webmanifest")
    m = json.load(open(man_path, encoding="utf-8"))
    m.setdefault("b2g_features", {})["origin"] = app
    json.dump(m, open(man_path, "w", encoding="utf-8"), separators=(",", ":"))

    # 4. Zip (stable order, no extra attrs) + META-INF shim.
    plain = os.path.join(out, "application.plain.zip")
    files = []
    for dp, dn, fn in os.walk(work):
        dn.sort()
        for f in sorted(fn):
            if f == ".DS_Store":
                continue
            files.append(os.path.relpath(os.path.join(dp, f), work))
    with zipfile.ZipFile(plain, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in files:
            z.write(os.path.join(work, rel), rel)
    signed = os.path.join(out, "application.zip")
    subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "add_meta_inf.py"),
                    plain, REF, signed], check=True, stdout=subprocess.DEVNULL)
    os.remove(plain)
    # The vroot copy of the manifest stays the stock one.
    shutil.copyfile(stock_man, os.path.join(out, "manifest.webmanifest"))
    shutil.rmtree(work)

    # 5. Deploy + rollback modules.
    deploy_js = os.path.join(ROOT, "build", f"deploy_{app}.js")
    subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "build_selfcontained_deploy.py"),
                    "--app", app, "--zip", signed,
                    "--manifest", os.path.join(out, "manifest.webmanifest"),
                    "--out", deploy_js, "--tag", cfg["deploy_tag"]],
                   check=True, stdout=subprocess.DEVNULL)
    rec = open(os.path.join(ROOT, "deploy", "fs_recover.js"), encoding="utf-8").read()
    for old, new in (('const APP = "keyboard";', f'const APP = "{app}";'),
                     ('const TAG = "kbrecover";', f'const TAG = "{cfg["recover_tag"]}";')):
        if rec.count(old) != 1:
            sys.exit(f"fs_recover.js: expected one {old!r}")
        rec = rec.replace(old, new)
    recover_js = os.path.join(ROOT, "build", f"recover_{app}.js")
    open(recover_js, "w", encoding="utf-8").write(rec)

    size = os.path.getsize(signed)
    sha = hashlib.sha256(open(signed, "rb").read()).hexdigest()
    print(f"{app}: {signed} ({size} bytes, sha256 {sha[:16]}…)")
    print(f"  deploy  {deploy_js}  [{cfg['deploy_tag']}]")
    print(f"  recover {recover_js}  [{cfg['recover_tag']}]")


def main():
    apps = sys.argv[1:] or list(APPS)
    for a in apps:
        if a not in APPS:
            sys.exit(f"unknown app {a!r}; known: {', '.join(APPS)}")
        build(a)


if __name__ == "__main__":
    main()
