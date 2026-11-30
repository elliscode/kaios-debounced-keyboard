# Other patched apps (Gallery, Video, System)

Besides the keyboard, this repo can patch three stock apps. Each one is
optional and installs separately, with its own deploy and rollback endpoint.
They use the same method as the keyboard: the patched package is swapped in
without root and without touching `/system`.

| App | What the patch does | Deploy | Rollback | Log tags |
| --- | --- | --- | --- | --- |
| Gallery | Opens and lists photos faster | `/gN` | `/hN` | `gdeploy`, `grecover`, `gperf` |
| Video | Opens faster, and fixes the list stopping at 10 videos | `/vN` | `/wN` | `vdeploy`, `vrecover`, `vperf` |
| System (browser) | Top Sites grow by rows of 3, and the KaiStore apps row is removed | `/sN` | `/tN` | `sdeploy`, `srecover` |

`N` is any number you haven't used before (`/g1`, `/g2`, …), as with the
keyboard's `/dN`.

## Gallery and Video

The stock apps walk the whole SD card more often than they need to (2.7–6.4 s
per walk for about 1,100 files). The patches:

- do one storage walk per scan instead of two;
- only rescan when you come back to the app if the last scan is more than
  5 minutes old (adds and deletes still show up meanwhile);
- skip fixed 1 s pauses while loading the list;
- Gallery: shows the rest of the list right after the first 12 thumbnails,
  without first counting every file;
- Video: doesn't scan while the list is loading, and fixes a bug that stopped
  the list at 10 videos.

Each app gets its own patched copy of MediaDB (`js/mediadb.js`). The shared
copy is left alone, so Music and the other apps keep the stock one.
`media/perf_log.js` is added to each app and logs startup timings to logcat
(`[gperf] …`, `[vperf] …`).

Gallery also shows the photo picker for Camera, the wallpaper setting and MMS
attachments, so a broken Gallery breaks those too.

## System app (browser)

The browser is part of the System app.

- **Top Sites** grow by rows of 3 instead of a fixed 6 slots. When every slot
  is taken, the "Select a spot" picker offers a new row. Up/Down move a row.
- **The KaiStore apps row** is removed from the browser home page.

**Be careful with this one.** If a patched System app doesn't start, the
rollback (`/tN`) can't run, because it runs on the System page. The only way
back is a factory reset. Test on a spare phone first. Before deploying to a
phone, check that its `/system/b2g/webapps/system/application.zip` has the
same SHA-256 as `vendor/stock/system/SHA256SUMS.txt`. A different hash means
different firmware: pull and rebuild from that phone.

## Building

The stock packages are KaiOS's code, so they aren't in the repo. Pull them
from the phone once (`vendor/stock/` is gitignored):

```sh
export ADB_VENDOR_KEYS=~/.config/kaios/adbkey
make pull-stock                              # gallery, video, shared, system
make media                                   # Gallery and Video
python3 tools/build_media_apps.py system     # System, only when named
```

Every edit is an exact text match that must match once, so a different stock
build stops the build with an error instead of patching the wrong place.

## Deploying

Same steps as the keyboard (SETUP.md):

1. `python3 tools/serve.py` on the Mac, and `tools/reverse-all.sh`.
2. On the phone, load JScalated on the System page.
3. `javascript:import('http://127.0.0.1:8088/g1')` (or `/v1`, `/s1`, …).
4. Reboot. The new code runs only after a reboot.

To roll back, do the same with the rollback endpoint (`/h1`, `/w1`, `/t1`),
then reboot.

Check that a deploy landed with `adb logcat -d | grep gdeploy` (or `vdeploy`,
and so on).
