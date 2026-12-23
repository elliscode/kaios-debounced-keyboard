# Other patched apps (Gallery, Video, System, Launcher, Clock)

Besides the keyboard, this repo can patch five stock apps on every phone (the
BLU also gets Contacts and Settings: BLU-B300V.md). Each one is
optional and installs separately, with its own deploy and rollback endpoint.
They use the same method as the keyboard: the patched package is swapped in
without root and without touching `/system`.

| App | What the patch does | Deploy | Rollback | Log tags |
| --- | --- | --- | --- | --- |
| Gallery | Opens and lists photos faster | `/ngN` | `/nhN` | `gdeploy`, `grecover`, `gperf` |
| Video | Opens faster, and fixes the list stopping at 10 videos | `/nvN` | `/nwN` | `vdeploy`, `vrecover`, `vperf` |
| System | Browser: Top Sites grow by rows of 3, no KaiStore apps row, no `#` help pages or shortcut tips. Outside screen shows the wallpaper. Volume keys do nothing with the lid closed. Quick settings can move to another home screen arrow | `/nsN` | `/ntN` | `sdeploy`, `srecover` |
| Launcher (home screen) | The quick dial key runs an action you pick for 1, 2, 3 presses and a long press, and so do the home screen arrows | `/npN` | `/nqN` | `ldeploy`, `lrecover`, `helpkey` |
| Clock | Alarm and timer tone lists get our own Nuclear (BLU: also its 9 alarm tones the stock list leaves out) | `/naN` | `/nuN` | `adeploy`, `arecover` |

`N` is any number you haven't used before (`/ng1`, `/ng2`, …), as with the
keyboard's `/ndN`. The addresses above are the Nokia's; on the BLU and the Iris
the first letter is `b` or `i` instead (`/bgN`, `/igN`). `/nN`, `/bN` and `/iN`
deploy every app built for that phone at once, skipping any it already has
(SETUP.md, "Everything at once").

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
- **No `#` help pages.** `#` opened the "Shortcut Keys" pages, in browser
  windows (`js/browser_window_navigator.js`) and pop-up windows
  (`js/popup_window.js`). Now it does nothing there; in a browser window it
  goes on to the page like any other key. The shortcuts themselves (1/3 zoom,
  2 top, ...) still work.
- **No shortcut tips icon.** Stock showed it in every new browser window, and
  its "Hide shortcut tips" choice was a plain variable, forgotten at each
  restart. `showTips()` in `js/browser_window_buttons.js` now always hides
  it, and the options menu item is gone. All three phones (built 2026-12-22;
  deployed and confirmed on all three the same day).

It also patches two things outside the browser:

- **Outside (lid) screen wallpaper.** The outside screen asks the System app
  for the wallpaper and gets it, but the stock page never listened for the
  answer, so it was always black. It now shows the wallpaper and asks again
  each time it turns on, so a new wallpaper shows up there too.
- **Volume keys with the lid closed** do nothing, so presses in a pocket can't
  turn the ringer down. Calls are exempt. (It logs `[volguard] …`, but the
  System app's main page runs in the parent process, whose `console.log`
  doesn't reach logcat, so test it by pressing the keys.)

A selfie mode for the outside screen (camera preview with the lid closed) is
planned but not built: SELFIE.md.

Notification text on the outside screen needs no patch: Settings →
Notifications → **Show on lock screen** = Yes (setting
`lockscreen.notifications-preview.enabled`).

**Be careful with this one.** If a patched System app doesn't start, the
rollback (`/ntN`) can't run, because it runs on the System page. The only way
back is a factory reset. Test on a spare phone first. Before deploying to a
phone, check that its `/system/b2g/webapps/system/application.zip` has the
same SHA-256 as `vendor/stock/system/SHA256SUMS.txt`. A different hash means
different firmware: pull and rebuild from that phone.

## Launcher (quick dial key, home screen arrows)

The key on the side of the phone can run an action for each of 1 press,
2 presses, 3 presses and a long press (hold 3 s): open an app or a web page, toggle the
flashlight, do nothing, or keep the stock behavior. Pick them on
`config.html` under **Quick dial key**. They are saved in the phone's system
settings (`helpkey.action.*`) and apply on the next press, with no reboot.

- 1 press only works with the lid open, and runs 0.6 s after the press (the
  System app waits for a possible 2nd press).
- If SOS is turned on, 2 presses and long press still start SOS.
- The app list on the config page comes from the home screen, which writes it
  to the setting `helpkey.apps` when it starts and when apps change.
- The arrow keys on the home screen take the same actions, under **Home
  screen keys** (`homekey.action.*`). Stock: Up is the flashlight, Down
  quick settings, Left the side menu, Right Contacts. Arrows can also open the
  side menu or quick settings. Quick settings belongs to the System app, so
  moving it to another arrow, or off Down, also needs the System patch
  (`/nsN`).
- **Side menu** on `config.html` picks the five apps in the home screen's side
  menu. It's a stock setting, so it applies after a reboot and doesn't need
  the patch, except for the list of installed apps to choose from.
- Log lines: `adb logcat | grep helpkey`.

How it works and how it was tested: HOMESCREEN.md. The dialer debounce
(DIALER.md, not built yet) patches the same Launcher package, so it will go
into this same build.

**Be careful with this one too.** The Launcher is the home screen. If a
patched one doesn't start, it can be hard to get to the browser to run the
rollback (`/nqN`). Compare the phone's
`/system/b2g/webapps/launcher/application.zip` SHA-256 with
`vendor/stock/launcher/SHA256SUMS.txt` before deploying.

## Clock (alarm tones)

The stock Clock offers a fixed list of tones from
`http://shared.localhost/resources/media/alarms/`, in four places (alarm edit
and Clock settings, each as a panel file and inlined in `main.js`). It also
resets any saved tone it doesn't know to the default. The patch adds entries to
all four lists, to that table of known tones and to the language files, and
lets the player take a tone from inside the Clock package (a value starting
with `/`).

- **Nokia and Iris:** the stock list already has all 9 of their alarm tones
  (`ac_africa` … `ac_woody`), so the patch only adds Nuclear.
- **BLU:** the stock list has 2 of the 11 alarm tones on the phone; the patch
  adds the other 9 (Arabesque … Vitality) and Nuclear.

Our own tones live in `media/sounds/` and are shipped inside the Clock package
(`OUR_ALARM_TONES` and `OUR_ALARM_FILES` in `tools/build_media_apps.py`). To add
one, put the file there, add it to both, rebuild and deploy. A broken Clock
means alarms may not ring: after any change, test with an alarm a few minutes
ahead, with the Clock closed.

## Building

The stock packages are KaiOS's code, so they aren't in the repo. Pull them
from the phone once (`vendor/stock/` is gitignored):

```sh
export ADB_VENDOR_KEYS=~/.config/kaios/adbkey
make pull-stock                              # gallery, video, shared, system
tools/pull_stock.sh launcher                 # the Launcher
make media                                   # Gallery and Video
python3 tools/build_media_apps.py system     # System, only when named
make launcher                                # Launcher, only when named
tools/pull_stock.sh clock                    # the Clock
python3 tools/build_media_apps.py clock      # Clock, only when named
```

Other phones: add `--device blu-b300v` or `--device iris-flip`.

Every edit is an exact text match that must match once, so a different stock
build stops the build with an error instead of patching the wrong place.

## Deploying

Same steps as the keyboard (SETUP.md):

1. `python3 tools/serve.py` on the Mac, and `tools/reverse-all.sh`.
2. On the phone, load JScalated on the System page.
3. `javascript:import('http://127.0.0.1:8088/ng1')` (or `/nv1`, `/ns1`, `/np1`, `/na1`, …).
4. Reboot. The new code runs only after a reboot.

To roll back, do the same with the rollback endpoint (`/nh1`, `/nw1`, `/nt1`, `/nq1`, `/nu1`),
then reboot.

Check that a deploy landed with `adb logcat -d | grep gdeploy` (or `vdeploy`,
and so on).
