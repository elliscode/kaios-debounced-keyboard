# Working on this repo

kaios3-enhancements: patched builds of the stock keyboard and other built-in apps
for KaiOS 3.1 (Gecko 84) on the Nokia 2780, the Nokia 2760 Flip, the BLU B300V and the Iris Flip
(formerly kaios-debounced-keyboard). How it works: NOTES.md. Other apps:
OTHER_APPS.md. Per phone: NOKIA-2780.md, NOKIA-2760.md, BLU-B300V.md, IRIS-FLIP.md. Phone setup and deploy steps:
SETUP.md.
Settings and prediction rules: README.md.
Hidden stock features found so far, and the plan to find the rest: HIDDEN-FEATURES.md.

## Devices

- `app/` is shared by every phone. `devices/<device>/keyboard/` holds the stock
  files that differ per phone (`keypad.js`, `keypad_t9.js`, `keypad_symbols.js`,
  `keypad_maps.js`, `imeconnect_sdk.js`, `keypad.json`), and
  `devices/<device>/append/` holds text added to the end of a shared file. A
  file can't be in both `app/` and a device's `keyboard/`: the build stops.
- Devices: `nokia-2780` (`/ndN`, `/nrN`), `nokia-2760` (`/mdN`, `/mrN`),
  `blu-b300v` (`/bdN`, `/brN`) and `iris-flip` (`/idN`, `/irN`). Every
  address starts with the phone's letter (`n`, `m`, `b`, `i`), then the app's. The log line `[kbdeploy] build device=…`
  says which build was deployed.
- **Full deploy per phone: `/nN`, `/mN`, `/bN`, `/iN`** (tools/serve.py). Loads each
  of that phone's built deploys in turn, keyboard first and System last, and
  waits for each. Log tag `[alldeploy]`; its last line lists every app as
  `deployed`, `up to date` or `failed`. Every deploy (full or per app) skips an
  app whose zip and manifest on the phone are already byte-identical ("UP TO
  DATE"). That relies on
  reproducible builds: `tools/add_meta_inf.py` writes every zip with fixed
  dates in name order, and `files.json`'s `built` is a content hash.
- **Deploys leave no old copies.** After a deploy or an UP TO DATE check, each
  deploy deletes its app's old builds (`<app>.previous-*` from deploys,
  `<app>.ours-*` from rollbacks), keeping the original in `<app>.stock`
  (`deploy/vroot_cleanup.js`, inlined into every deploy). `/nxN`, `/bxN`,
  `/ixN` do the same for every app at once (log tag `[cleanup]`, no reboot
  needed). Ours vs stock: our zips contain the name `META-INF/zigbert.rsa`,
  stock zips have no META-INF. A stock entry (a link into `/system`) is never
  deleted; a stock copy in a `.previous-*` becomes `<app>.stock` if there is
  none; if no original is found, nothing of that app is deleted.
  A deploy refuses if the page's user agent names another phone. Confirmed
  2026-12-21: `Mozilla/5.0 (Mobile; Nokia 2780; rv:84.0) …`,
  `(Mobile; B300V; …)` and `(Mobile; SH3320; …)` (Iris). To see it without a
  deploy: `javascript:console.log("[ua] " + navigator.userAgent)` on the
  System page, then `adb logcat -d | grep -F "[ua]"`.
- **Never deploy a Nokia Gallery, Video, System or Launcher build to the BLU**
  (`/ngN`, `/nvN`, `/nsN`, `/npN`): its stock apps differ. Its stock packages are
  in `vendor/blu-b300v/`, the Nokia's in `vendor/stock/` (`pull_stock.sh`
  picks by model).
- **Nokia 2760 Flip** (TracFone, model `N139DL`, no SD slot): built
  2026-12-25, deployed 2026-12-26 (`/mN`, 4 clean boots; no shutdown clip, Up =
  flashlight, pinned sites start page, side key screenshot all confirmed;
  `#83865625#` showed "Device Unlocked"). Its apps are an earlier build of the 2780's: every
  2780 edit applies, plus its own (`NOKIA2760_APPS`): empty browser start page
  = pinned sites (stock: `m.tracfone.com`), Up = flashlight (stock:
  `myportal.tracfone.com`), no TracFone shutdown clip. One 2780 anchor differs
  by a variable (`M.default` for `I.default`). Stock: `vendor/nokia-2760/`.
  Never mix its apps with the 2780's: the deploys refuse on the other's user
  agent (`/N139DL|2760/i`; confirmed 2026-12-26:
  `Mozilla/5.0 (Mobile; N139DL; rv:84.0) …`). SIM lock status:
  `#83865625#`. `make build DEVICE=nokia-2760`, `build_media_apps.py --device
  nokia-2760`, test `tools/test_nokia2760.mjs`. Details: NOKIA-2760.md.
- **Iris Flip** (model `SH3320`): all built and deployed 2026-12-20, starting
  normally. If web certificates fail, check `adb shell date` first (IRIS-FLIP.md,
  "The clock can start in 1972").
  `make build|media|launcher|system DEVICE=iris-flip`; endpoints `/id /ir`
  keyboard, `/ig /ih` Gallery, `/iv /iw` Video, `/ip /iq` Launcher, `/is /it`
  System, same log tags as the Nokia's. Contacts and Settings need no patch.
  Stock packages: `vendor/iris-flip/`. Never mix its apps with another phone's.
  Details: IRIS-FLIP.md.
- BLU keyboard: deployed and working (2026-12-19).
- BLU Gallery: built with the same edits as the Nokia's, from the BLU's own
  stock app. `/bgN` deploy, `/bhN` rollback, log tags `gdeploy`, `grecover`,
  `gperf`. Deployed and opening normally (2026-12-19, only 1 photo on it).
- BLU Video: `make media DEVICE=blu-b300v`, `/bvN` deploy, `/bwN` rollback, log
  tags `vdeploy`, `vrecover`, `vperf`. The phone was running 3.2.16, an
  automatic update over the factory 3.2.8 in `/system`. The update added an
  "Explore top online picks" page (left soft key) and KaiAds ads. Our build is
  the factory 3.2.8 without the ad calls, plus the Nokia's loading fixes.
  Rollback brings 3.2.16 back, ads included. A later update could replace our
  build: the System app installs updates for core apps by itself.
  Our manifests say 3.2.16 on purpose: KaiStore shows "update" when the saved
  update manifest (`cached.localhost/video/update.webmanifest`) has a higher
  version than the installed one.
- BLU Launcher and System: `make launcher DEVICE=blu-b300v` (`/bpN`, rollback
  `/bqN`) and `make system DEVICE=blu-b300v` (`/bsN`, rollback `/btN`), same
  log tags as the Nokia's. Deployed and starting normally (2026-12-19); the
  remapped side key, arrows and System changes not each tried yet.
  The side key differs from the Nokia's: see HOMESCREEN.md, "BLU B300V".
- The BLU System build also carries the MMS fix, `media/clatfix_system.js`
  (log tag `[clatfix]`). It patches Gecko in memory from the System app's
  main page, which has chrome privileges (BLU-B300V.md, "MMS downloads fail
  until a reboot"). Deployed and confirmed 2026-12-20; an OTA or a System
  rollback (`/btN`) removes it.
- The BLU System build also fixes the loading bar that stays on pages opened
  from a home screen tile (`js/preallocated_app_window.js`; BLU-B300V.md, "The
  loading bar stays on pages opened from a tile"), and takes jsDelivr, unpkg
  and Google's jQuery 3.6.0 off the BLU's request block list
  (`js/embedding.js`). Deployed and confirmed 2026-12-20.
- The BLU System build also turns the outside screen into a light (no LED):
  one side key press with the lid closed, or a new value of `extlight.toggle`
  (`media/extlight_remote.js`, outside page only; BLU-B300V.md, "The outside
  screen as a light"). Deployed and working 2026-12-22. It turns on only with
  the lid closed (the screen can't be lit while the lid is open), stays on if
  the lid opens. The config page's shortcuts offer it as "Outside screen light
  on/off" (BLU Launcher writes `extlight.toggle`). Its off timer is the
  setting `extlight.timeout` (seconds, 0 = never, default 180; config page,
  Keys tab). Not in the Iris build.
- The outside screen page's `dump()` reaches logcat (`GeckoDump`); its
  `console.log` doesn't.
- BLU Contacts: `python3 tools/build_media_apps.py --device blu-b300v contact`,
  `/bcN` deploy, `/bkN` rollback, log tags `cdeploy`, `crecover`. Puts back the
  Nokia's Memory setting (SIM contacts) and Move/Copy contacts. Deployed
  2026-12-19; "SIM only" lists the SIM's contacts (Move/Copy not tried yet).
  The Nokia needs no patch.
- BLU Settings: `python3 tools/build_media_apps.py --device blu-b300v settings`,
  `/beN` deploy, `/bfN` rollback, log tags `edeploy`, `erecover`. Unlocks the
  APN editor and lists the MMS and A-GPS APNs. Deployed and working
  2026-12-20. Why: BLU-B300V.md, "MMS downloads fail until a reboot".
- BLU Clock: `python3 tools/build_media_apps.py --device blu-b300v clock`,
  `/baN` deploy, `/buN` rollback, log tags `adeploy`, `arecover`. Adds the 9
  alarm tones the BLU has in `shared` but its Clock doesn't list (Arabesque …
  Vitality), plus `media/sounds/nuclear.ogg`, shipped in the Clock package as
  `/sounds/nuclear.ogg`. Deployed and confirmed 2026-12-21: the new tones
  list and preview, and both an alarm and a timer rang with Nuclear with the
  app closed. A broken Clock means alarms may not ring: after any change,
  test with an alarm a few minutes ahead.
- Nokia and Iris Clock: `python3 tools/build_media_apps.py [--device
  iris-flip] clock`, `/naN` `/iaN` deploy, `/nuN` `/iuN` rollback, same log
  tags. Both already list all 9 of their alarm tones (`ac_*`), so they only add
  Nuclear (same edits). Both deployed 2026-12-21; Nokia tested by the owner
  (alarm with Nuclear, sent sound off, Make silent). Iris: timer rang with
  Nuclear and a screenshot notice used `silent.ogg` (logs); no SIM, so the
  sent sound wasn't tried.
- Call screen (all phones): `python3 tools/build_media_apps.py [--device …]
  callscreen`, `/noN` `/boN` `/ioN` deploy, `/njN` `/bjN` `/ijN` rollback, log
  tags `odeploy`, `orecover`. Fixes the blank call screen that lasts until a
  reboot (OTHER_APPS.md, "Call screen"). Its `dump()` and `console.log` don't
  reach logcat: it marks reloads with `GET /manifest.webmanifest?csfix=…` in
  the api-daemon log. **This page runs in the parent b2g process: nothing in it
  may block** (no sessionStorage/localStorage/indexedDB, no sync XHR;
  `tools/test_callscreen_fix.mjs` checks). The first version read
  sessionStorage at load and froze 3 of 4 BLU boots on the splash screen
  (main b2g thread stuck, 0 CPU, right after the call screen loaded;
  2026-12-24). Forced restarts until one boot got through, then `/bjN`. That
  version's calls worked when it did boot. The storage-free version: BLU
  deployed 2026-12-24, 4 clean boots in a row (call screen loading first, the
  order that froze), no `csfix` at the 1-minute check, voicemail and an
  incoming call answered with the Call key worked. Nokia (a second 2780, no
  SIM): deployed 2026-12-24, 4 clean boots; another 2780 (no SIM in it)
  2026-12-25, 4 clean boots; calls not tried on a Nokia. Iris: same
  `js/index.js` as the BLU, installed alone (`/ioN`) 2026-12-25, 4 clean
  boots, a call dialed without a SIM showed the full call screen. Every
  phone's full deploy now includes it (serve.py's `NOT_IN_FULL_DEPLOY` is
  empty; it holds apps still being tried on a phone). The Iris call screen
  has no Options → Messages. A broken call screen means calls can't be
  answered: test a call right after the reboot.
- BLU SIM lock (TracFone): BLU-B300V.md, "SIM lock". Never dial `#835625#`
  (relock menu) or send the modem lock commands.
- Browser start page: the stock setting `browser.homepage.url`, read by the
  System app at startup only. Empty = the pinned sites page. The BLU ships with
  `https://www.google.com/`. Set on the config page ("Browser start page");
  confirmed on the BLU (2026-12-19).
- **api-daemon serves `/manifest.webmanifest` by `Accept-Language`**: it
  returns `manifest.en-US.webmanifest` etc. from the zip. Change every language
  copy, and test with `curl -H "Accept-Language: en-US"`: plain curl gets the
  main file, which the phone itself doesn't use.
- **On the BLU, `/system` may not be what runs.** Compare with what api-daemon
  serves (port 80, below) before patching an app. On 2026-12-19 Gallery,
  System, Launcher and Settings matched `/system`; Video didn't.

## Build and deploy

- `make test` runs the Node tests. `make build` builds every device
  (`make build DEVICE=blu-b300v` for one). The phone deploys
  `build/<device>/deploy_selfcontained.js`, which embeds its own copy of
  `build/<device>/application.zip`.
- Every page loaded in the phone's browser is **240x276** (the address bar
  takes the rest), `config.html` included: it logs `[config] viewport WxH`
  when it opens and on every resize (BLU, 2026-12-22). An app gets 240x294.
  Use 240x276 for screenshots of any browser page. The browser's zoom
  changes the page size (same 240x276 screen pixels): ~33% 728x837
  (dpr 0.3297), 50% 480x552, 67% 360x414, 100% 240x276, 150% 160x184,
  200% 120x138. A refresh goes back to 100%.
- The built-in prediction rules live only in `profiles/predict.json`. The
  build replaces the `/*@predict-defaults@*/ null` placeholder in the packaged
  `predict_core.js` with it; Node tests `require` the file.
- A deploy needs, in order: `serve.py` running on the Mac, `adb reverse
  tcp:8088 tcp:8088` (`tools/reverse-all.sh`), the JScalated loader on the
  System page, then `javascript:import('http://127.0.0.1:8088/ndN')` with a
  number not used before.
- **Unplugging the phone or rebooting it drops `adb reverse`.** If
  `adb reverse --list` is empty, `/ndN` silently does nothing and no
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
- Endpoints (any number after the letter): `/ngN` gallery deploy, `/nhN` gallery
  rollback, `/nvN` video deploy, `/nwN` video rollback. Log tags: `gdeploy`,
  `grecover`, `gperf`, `vdeploy`, `vrecover`, `vperf`. Reboot after each.
- Gallery also handles the photo pick screen for Camera, wallpaper and MMS
  attach, so a broken Gallery breaks those too.
- Each app ships its own patched copy of MediaDB as `js/mediadb.js` (from
  `vendor/stock/shared`). The shared one is left alone because Music etc. use it.
  The cost on this phone is walking the SD card (2.7–6.4 s per walk for about
  1100 files). A `since` walk costs as much as a full walk, so the patch keeps
  one full walk per scan.
- **System app** (`python3 tools/build_media_apps.py system`, `/nsN` deploy,
  `/ntN` rollback). It contains the browser: Top Sites grow by rows of 3
  (`js/browser_pin_sites_store.js` + the "Select a spot" picker in
  `dist/app.bundle.js`), the KaiStore apps row is removed
  (`browser/js/browser_home.js`), and `#` no longer opens the shortcut help
  pages, whose tips icon and its menu item are gone too (OTHER_APPS.md). It also fixes the outside screen wallpaper
  (`remote/dist/app.bundle.js`, the page `index_remote.html`) and ignores
  volume keys while the lid is closed (`js/sound_manager.js`,
  `handleVolumeKey`), and ignores the soft keys for 500 ms after Notices
  opens (`NotificationView` in `dist/app.bundle.js`: SoftLeft there is
  "Clear"). Notification pop-ups wrap the message text instead of cutting it to
  one line (`TOAST_WRAP_EDIT`, `dist/app.css`; Nokia and Iris only, the BLU's
  stock CSS already wraps; Nokia deployed 2026-12-24, the screenshot notice
  showed its whole text; Iris deployed 2026-12-25). The side key's "Take a screenshot" action is taken here too
  (`media/screenshot_system.js`, Nokia and BLU; Iris heart key in
  `media/favkey_system.js`; HOMESCREEN.md, "Screenshot"). It decides which home screen arrow opens quick settings
  (`media/homekey_system.js`, prepended to `js/homescreen_handler.js`; test:
  `tools/test_helpkey.mjs`). If a patched System app doesn't start,
  `/ntN` can't run (it needs the System page): the way back is a factory
  reset. Test on a spare phone, and before deploying compare that phone's
  `/system/b2g/webapps/system/application.zip` SHA-256 with
  `vendor/stock/system/SHA256SUMS.txt` (a different firmware = rebuild from
  that phone).
- `dir.get(name)` on the System page's apps storage **does not fail for a
  missing name**: it returns a Directory and leaves an empty directory
  behind. Check existence with `getFilesAndDirectories()`, never with `get()`.

## Launcher (home screen, HOMESCREEN.md)

- `make launcher` (= `tools/build_media_apps.py launcher`), `/npN` deploy,
  `/nqN` rollback, log tags `ldeploy`, `lrecover`, `helpkey`. It prepends
  `media/helpkey.js` to `dist/app.bundle.js`. Test: `tools/test_helpkey.mjs`.
  The dialer debounce (DIALER.md) is in this same entry on every phone:
  `media/dial_debounce.js` + `DIAL_EDIT`, setting `dialer.debounce.cooldown`
  (the config page writes the keyboard's 123 cooldown there), log tag
  `ldebounce`, test `tools/test_dial_debounce.mjs`. Deployed on all 3
  phones 2026-12-25 (Iris and Nokia dropped 44 ms and 23 ms bounces; BLU no
  bounce yet).
- The Launcher is the home screen: if it doesn't start, reaching the browser
  for `/nqN` is hard. Compare the phone's launcher zip SHA-256 with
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
  `payload zip=<bytes>` with `ls -l build/<device>/application.zip`. Same size =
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

- The config page's **Load from URL** box starts with the repo's own
  `profiles/predict.json` on GitHub (raw.githubusercontent.com, sends
  `Access-Control-Allow-Origin: *`), not the owner's site: the hosted rules
  hold personal words. `profiles/predict.json` is the hosted rules minus
  people's names and South Jersey / Philly places (2026-12-22); keep it that
  way when copying rules over.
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
