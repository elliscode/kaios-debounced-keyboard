# Working on this repo

KaiOS 3.1 (Gecko 84) keyboard replacement for the Nokia 2780. How it works:
NOTES.md. Phone setup and deploy steps: SETUP.md.
Settings and prediction rules: README.md.

## Build and deploy

- `make test` runs `tools/test_predict.mjs`. `make build` is the only correct
  build. The phone deploys `build/deploy_selfcontained.js` (via `/dN`), which
  embeds its own copy of the zip. `tools/build_deploy.sh` alone rebuilds only
  `build/deploy/application.zip` and leaves the deploy file stale.
- The built-in prediction rules live only in `profiles/predict.json`. The
  build replaces the `/*@predict-defaults@*/ null` placeholder in the packaged
  `predict_core.js` with it; Node tests `require` the file.
- A deploy needs, in order: `serve.py` running on the Mac, `adb reverse
  tcp:8088 tcp:8088` (`tools/reverse-all.sh`), the JScalated loader on the
  System page, then `javascript:import('http://127.0.0.1:8088/dN')` with a
  number not used before.
- **Unplugging the phone or rebooting it drops `adb reverse`.** If
  `adb reverse --list` is empty, `/dN` silently does nothing and no
  `[kbdeploy]` line appears. Run `tools/reverse-all.sh` again first.
- `DEPLOY OK` only means the zip is on disk. The new code runs **after a
  reboot**. Until then `keyboard.localhost` keeps serving the old files.
- **The keyboard can run stale cached files after a deploy + reboot**, JS
  included, not just `index.html`. The keyboard app loads from Gecko's HTTP
  cache without revalidating (api-daemon sends an ETag but no Cache-Control).
  The api-daemon log (`actix_web` lines in logcat) shows which files it
  actually requested. Fix: on `config.html`, **Refresh keyboard files**
  (re-downloads every file in `files.json` with `cache: "reload"`), then
  reboot again. Stamp a debug log line with a build tag to tell which build runs.

## Gallery / Video (stock apps, patched)

- Same vroot swap as the keyboard, for `vroot/gallery` and `vroot/video`.
  `make pull-stock` copies the stock zips from `/system/b2g/webapps/<app>/`
  (readable over adb) into `vendor/stock/` (gitignored: KaiOS's code, don't
  commit it). `make media` runs `tools/build_media_apps.py`. It applies
  exact-match edits (each anchor must match once) and prepends
  `media/perf_log.js` to `js/globals.js` (gallery) / `js/db.js` (video).
- Endpoints (any number after the letter): `/gN` gallery deploy, `/hN` gallery
  rollback, `/vN` video deploy, `/wN` video rollback. Log tags: `gdeploy`,
  `grecover`, `gperf`, `vdeploy`, `vrecover`, `vperf`. Reboot after each.
- Gallery also handles the photo pick screen for Camera, wallpaper and MMS
  attach, so a broken Gallery breaks those too.
- Each app ships its own patched copy of MediaDB as `js/mediadb.js` (from
  `vendor/stock/shared`). The shared one is left alone because Music etc. use it.
  The cost on this phone is walking the SD card (2.7–6.4 s per walk for about
  1100 files). A `since` walk costs as much as a full walk, so the patch keeps
  one full walk per scan.
- **System app** (`python3 tools/build_media_apps.py system`, `/sN` deploy,
  `/tN` rollback). It contains the browser: Top Sites grow by rows of 3
  (`js/browser_pin_sites_store.js` + the "Select a spot" picker in
  `dist/app.bundle.js`), and the KaiStore apps row is removed
  (`browser/js/browser_home.js`). It also fixes the outside screen wallpaper
  (`remote/dist/app.bundle.js`, the page `index_remote.html`) and ignores
  volume keys while the lid is closed (`js/sound_manager.js`,
  `handleVolumeKey`), and ignores the soft keys for 500 ms after Notices
  opens (`NotificationView` in `dist/app.bundle.js`: SoftLeft there is
  "Clear"). It decides which home screen arrow opens quick settings
  (`media/homekey_system.js`, prepended to `js/homescreen_handler.js`; test:
  `tools/test_helpkey.mjs`). If a patched System app doesn't start,
  `/tN` can't run (it needs the System page): the way back is a factory
  reset. Test on a spare phone, and before deploying compare that phone's
  `/system/b2g/webapps/system/application.zip` SHA-256 with
  `vendor/stock/system/SHA256SUMS.txt` (a different firmware = rebuild from
  that phone).
- `dir.get(name)` on the System page's apps storage **does not fail for a
  missing name**: it returns a Directory and leaves an empty directory
  behind. Check existence with `getFilesAndDirectories()`, never with `get()`.

## Launcher (quick dial key, HELPKEY.md)

- `make launcher` (= `tools/build_media_apps.py launcher`), `/pN` deploy,
  `/qN` rollback, log tags `ldeploy`, `lrecover`, `helpkey`. It prepends
  `media/helpkey.js` to `dist/app.bundle.js`. Test: `tools/test_helpkey.mjs`.
  DIALER.md's debounce goes into this same entry (one Launcher package).
- The Launcher is the home screen: if it doesn't start, reaching the browser
  for `/qN` is hard. Compare the phone's launcher zip SHA-256 with
  `vendor/stock/launcher/SHA256SUMS.txt` first.
- **`dump()` from the System app and the Launcher doesn't reach logcat.** Use
  `console.log` (shows as `I/Gecko ... console.log:`). Exception: the System
  app's main page runs in the parent process (`b2g`), and its `console.log`
  doesn't reach logcat either. Pages like `proxy.html` (deploys) do. The side key doesn't
  show in the `IME SendKey` lines either.
- Config page ↔ Launcher go through system settings (`helpkey.action.*`,
  `homekey.action.*` for the home screen arrows, `helpkey.apps`), because the Launcher can't read the keyboard's
  localStorage. `config.html` loads the shared `lib_session` /
  `settings_observer` scripts for this (`js/helpkey_config.js`).

## Checking what's on the phone

Export the key first: `export ADB_VENDOR_KEYS=~/.config/kaios/adbkey`.

- **Check `adb devices` before any `adb shell` / `adb logcat`.** With no
  device they hang instead of failing. macOS has no `timeout` command.
- **Did the deploy land?** `adb logcat -d | grep kbdeploy` and compare
  `payload zip=<bytes>` with `ls -l build/deploy/application.zip`. Same size =
  current build.
- **The log is tiny.** The main logcat buffer is 64 KiB, and the debounce debug
  log (`[debounce] deliver keydown …`) fills it in a minute or two. For anything
  you'll check later, stream it to a file in the background:
  `adb logcat -v time > <scratch>/phone.log`. The stream dies on reboot or
  unplug: loop it with `adb wait-for-device`. Turning off **Debug console log**
  on the config page also helps.
- **Did the phone reboot?** `adb shell cat /proc/uptime` (seconds since boot).
- **What code is the phone actually serving?** api-daemon listens on the
  phone's port 80. `adb forward tcp:18080 tcp:80`, then
  `curl -H "Host: keyboard.localhost" http://127.0.0.1:18080/js/config.js`.
  The response is **compressed**: some files gzip (`gunzip -c`), others raw
  deflate (`node -e` with `zlib.inflateRawSync`). `adb forward --remove tcp:18080`
  afterwards. `/data/local/webapps/...` itself isn't readable over adb shell.
- Useful log lines: `NetdEventListener: onDnsEvent … <host>` shows each DNS
  lookup by the phone (a rough marker that a request was made).
  `DataControlService: Check origin: http://keyboard.localhost` appears for
  network activity from the keyboard origin.
- **Gecko's CORS/console errors don't reach logcat.** A failed XHR shows up only
  as `onerror` (status 0) in the page. Put diagnostics in the on-screen error
  message, not the log.

## Network requests from the keyboard / config page

All in `app/js/config.js` (`xhrGetText`, `xhrGetTextRetry`, `prFetch`). See
NOTES.md → "Loading rules over the network" for the evidence.

- Use **XHR, not `fetch()`**. Send **no request headers** (keeps it a simple
  GET; CloudFront's `/rules/*` answers `OPTIONS` with 403).
- **Add a unique query string** (`?_=Date.now()`) so the phone's HTTP cache is
  never used. With a cached copy, the first Load after the rules change fails
  every time.
- **Retry network errors** (3 tries, 1.5 s apart); don't retry HTTP errors.
- An error response without `Access-Control-Allow-Origin` also surfaces as a
  bare network error, so "network or CORS" can't be told apart in the page.
- The planned auto-sync (in `predict_config.js`) must do all of the above and
  keep the last good rules when a load fails.

## Server side (`../kaios-debounced-keyboard-server`)

- Rules live at `https://keyboard.elliscode.com/rules/predict.json` (edited at
  `https://keyboard.elliscode.com/admin.html`). CloudFront distribution
  `E2MNH6G39DSLIK`, `/rules/*` uses CachingDisabled + SimpleCORS. Saves are a
  single conditional `PutObject` on a versioned bucket.
- SimpleCORS adds `access-control-allow-origin: *` only when the request has an
  `Origin` header, and not on `304` responses. Test with
  `curl -i -H "Origin: http://keyboard.localhost" <url>`.
- The distribution is dual-stack (IPv6 on), like foursure. The owner wants IPv6
  kept on. The phone is on IPv6-only mobile data (Mint, 464XLAT); that turned
  out not to be the cause of the Load failures.
