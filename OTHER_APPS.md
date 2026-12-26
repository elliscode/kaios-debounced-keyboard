# Other patched apps (Gallery, Video, System, Launcher, Clock, Call screen)

Besides the keyboard, this repo can patch six stock apps on every phone (the
BLU also gets Contacts and Settings: BLU-B300V.md). Each one is
optional and installs separately, with its own deploy and rollback endpoint.
They use the same method as the keyboard: the patched package is swapped in
without root and without touching `/system`.

| App | What the patch does | Deploy | Rollback | Log tags |
| --- | --- | --- | --- | --- |
| Gallery | Opens and lists photos faster | `/ngN` | `/nhN` | `gdeploy`, `grecover`, `gperf` |
| Video | Opens faster, and fixes the list stopping at 10 videos | `/nvN` | `/nwN` | `vdeploy`, `vrecover`, `vperf` |
| System | Browser: Top Sites grow by rows of 3, no KaiStore apps row, no `#` help pages or shortcut tips. Outside screen shows the wallpaper. Volume keys do nothing with the lid closed. Quick settings can move to another home screen arrow. Side key (Iris: heart key) can take a screenshot. Notification pop-ups show the whole message, not one cut-off line (Nokia, Iris; the BLU already does) | `/nsN` | `/ntN` | `sdeploy`, `srecover` |
| Launcher (home screen) | The quick dial key runs an action you pick for 1, 2, 3 presses and a long press, and so do the home screen arrows. The dialer drops a bouncing key's repeats (123 cooldown) | `/npN` | `/nqN` | `ldeploy`, `lrecover`, `helpkey`, `ldebounce` |
| Clock | Alarm and timer tone lists get our own Nuclear (BLU: also its 9 alarm tones the stock list leaves out) | `/naN` | `/nuN` | `adeploy`, `arecover` |
| Call screen | Fixes the blank call screen (no number, no soft keys, can't answer) that lasts until a reboot | `/noN` | `/njN` | `odeploy`, `orecover`, `csfix` |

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

How it works and how it was tested: HOMESCREEN.md. The same build also
gives the dialer the keyboard's 123 cooldown (`media/dial_debounce.js`, log tag
`ldebounce`, all 3 phones; deployed on all 3 phones 2026-12-25): DIALER.md.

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

## Call screen (blank screen during calls)

Every few months a call (incoming or outgoing) shows only a blank green page
with a grey person icon: no number, no soft keys, and no key works, not even
answering. It lasts until a reboot. Seen on the Nokia and the BLU; the stock
code is the same on all three phones.

The cause, from the code (the glitch itself wasn't caught in a log):

- The System app loads the call screen page once at startup
  (`js/callscreen_window.js`, `js/dialer_agent.js`), keeps it hidden and
  reuses it for every call. A new call only changes the `#` part of its
  address, which doesn't reload the page. It loads fresh only after the System
  app frees it under memory pressure.
- All of the page's setup (keys, soft keys, settings) runs only after it
  connects to api-daemon (`libSession.initService` in `js/index.js`). If that
  never finishes, nothing retries.
- When api-daemon drops an app's connection, the shared `lib_session.js`
  closes the app so it starts fresh, but it skips the call screen on purpose.

So once the page is broken, every call shows the blank page (the untouched
HTML, whose call template shows the grey icon) until a reboot.

The fix, `media/callscreen_fix.js` (prepended to `js/index.js`, plus one edit
that marks the end of setup): when a call arrives, the page reloads itself if
its setup never finished (and it's more than 15 s old) or its connection was
lost. While idle and hidden it makes the same check, a minute after loading
and then less and less often (up to every 10 minutes). A fresh load during a
call is a stock path (after a memory free), and the ring comes from the System
app, so it isn't delayed.

The page's `dump()` and `console.log` don't reach logcat, so each reload first
requests `/manifest.webmanifest?csfix=<reason>`, which api-daemon logs
(`notready-call`, `lost-call`, `notready-idle`, `lost-idle`): `adb logcat -d | grep csfix`.

A broken call screen means calls can't be answered: after any change, make a
call and have someone call you right after the reboot.

Stock tip, no patch: during a connected call, Options → Messages opens the
Messages conversation list on top of the call (the call screen starts the
`latest-message` activity). Handy for reading a texted code mid-call; Back
returns to the call. Tried on the BLU, 2026-12-24.

**Nothing in this page may block.** The call screen runs inside the main
phone process, not in its own. The first version of the fix read
`sessionStorage` at load. In Gecko 84 that is a blocking call to another
thread, and during startup it froze 3 of 4 boots on the splash screen (BLU,
2026-12-24). Getting out took forced restarts until one boot got through,
then the rollback. The fix now uses no storage of any kind and no synchronous
requests; `tools/test_callscreen_fix.mjs` fails if it does. On the BLU it then
booted cleanly 4 times in a row, and calls both ways worked. A Nokia also
booted cleanly 4 times (no SIM, so no calls), and so did a second Nokia and
the Iris (2026-12-25; the Iris installed alone with `/ioN` first, and a call
made without a SIM opened the full call screen). The full deploy of every
phone includes it.

The Iris call screen's Options menu has no Messages entry: the stock tip
above is BLU and Nokia only.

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
tools/pull_stock.sh callscreen               # the call screen
python3 tools/build_media_apps.py callscreen # call screen, only when named
```

Other phones: add `--device blu-b300v`, `--device iris-flip` or `--device nokia-2760`.

Every edit is an exact text match that must match once, so a different stock
build stops the build with an error instead of patching the wrong place.

## Deploying

Same steps as the keyboard (SETUP.md):

1. `python3 tools/serve.py` on the Mac, and `tools/reverse-all.sh`.
2. On the phone, load JScalated on the System page.
3. `javascript:import('http://127.0.0.1:8088/ng1')` (or `/nv1`, `/ns1`, `/np1`, `/na1`, `/no1`, …).
4. Reboot. The new code runs only after a reboot.

To roll back, do the same with the rollback endpoint (`/nh1`, `/nw1`, `/nt1`, `/nq1`, `/nu1`, `/nj1`),
then reboot.

Check that a deploy landed with `adb logcat -d | grep gdeploy` (or `vdeploy`,
and so on).
