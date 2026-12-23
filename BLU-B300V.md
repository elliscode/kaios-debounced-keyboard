# BLU B300V

What is specific to this phone. How the patching works on every phone: NOTES.md.
Setup and deploy steps: SETUP.md. Deploy commands per app: CLAUDE.md, "Devices".

## The phone

- KaiOS 3.1, Gecko 84, Qualcomm (`msm8937` platform), sold by TracFone.
  Firmware seen: `BB300VK3104050413FSC`.
- Repo name: `blu-b300v`. Endpoints start with `b` (`/bdN`, `/bsN`, ...;
  everything at once: `/bN`). Stock packages: `vendor/blu-b300v/`.
- Never deploy a Nokia Gallery, Video, System or Launcher build to it.
- `/system` may not be what runs: Video had been replaced by an update.

## Differences from the Nokia 2780

| Area | On the BLU | Our build |
| --- | --- | --- |
| Opening apps and pages | Reuses a blank window made in advance | System: fixes the stuck loading bar |
| Web requests | Cancels about 24 hardcoded addresses | System: three of them unblocked |
| MMS | Downloads can fail until a reboot | System: fixed in memory at each start |
| SIM contacts | Memory setting and Move/Copy left out | Contacts: put back |
| APN settings | Fields locked, MMS APN hidden | Settings: unlocked |
| Video | An update added ads and an online page | Video: factory version without ads |
| Browser start page | Ships as `https://www.google.com/` | Set on the keyboard config page |
| Side key | Reported as `Camera`, tied to SOS | Launcher: HOMESCREEN.md, "BLU B300V" |
| Flashlight | None (no LED) | System + Launcher: the outside screen as a light |
| Alarm tones | Clock lists 2 of the 11 alarm tones | Clock: all 11, plus our own `nuclear.ogg` |
| Notification tone "None" | Back to `BLU_Message3.ogg` after a reboot | Config page: Make silent |
| SIM lock | TracFone remote unlock | Not touched |

## SIM lock (TracFone)

Read-only look, 2026-12-20, on a phone that was already unlocked. From the
System, Settings and Launcher code; the modem's own code wasn't read, so what
it does inside is taken from the status and error names in the KaiOS code.
Nothing in this repo touches the lock.

### How to check it

1. Dial `#83865625#`. The page "TF SIM Lock Status" says "Device is SIM
   Unlocked" only if the modem reports both locks open (seen on the unlocked
   phone). An error also shows as locked, so check a "locked" answer again.
2. Put in a SIM from another carrier, with Wi-Fi off: signal, a call, a text
   and a web page.

USB (adb) doesn't show the lock state.

**Codes not to dial:**

| Code | Opens |
| --- | --- |
| `#835625#` | **Relock menu.** Locks the phone again after a warning and Yes |
| `#8376785625#` | Port lock menu |
| `#83782887#` | Status page behind a 16-digit password; counts wrong tries (limit 15) |

### How it works

- The modem enforces the lock. KaiOS only asks for the state and shows it.
- The state is a data block in the modem, signed and tied to the phone's IMEI.
  Data in the block = locked, zeroed = unlocked. There are two locks (1 and 2).
- `js/tf_rsu_daemon_core.js` (System app) checks at startup, once there is a
  connection, and about every 24 hours. It talks to the modem through
  `navigator.b2g.rsu` and the system service `rsud`.
- If locked, it sends TracFone's server the IMEI and a token signed by the
  modem. An approved phone gets a new data block back
  (`tf_device_security_data_block`).
- The modem checks the block's signature, IMEI and two values (CK1, CK2), then
  the phone reports the result to TracFone. On a network error it tries up to
  10 times, 6 minutes apart.
- If unlocked, the check stops there. TracFone is contacted only if the report
  of the unlock is still to be sent (`persist.sys.tfserver.unlockstate` is `0`).
- So the modem decides, not TracFone's records. The server only decides whether
  to issue a block.

### Not certain

- No code was found that relocks the phone by itself or on request from the
  server; only the menu above does. The modem's code wasn't checked.
- A factory reset shouldn't undo the unlock, since the state is in the modem.
  Not tested.
- `persist.sys.tfserver.unlockstate` reads empty over adb. Either it was never
  set or the shell may not read it.
- `persist.sys.user.relocked` goes back to `0` at each start, so `0` says
  little.

## The loading bar stays on pages opened from a tile

Fixed by one edit to `js/preallocated_app_window.js` in the BLU System build.

- The BLU keeps a blank window ready and reuses it for the next launch
  (`PreallocatedAppWindow.reuse`). The Nokia has no such window.
- For a web page, `BrowserConfigHelper` sets `iframe` to `undefined`, and
  `reConfig` copies that over the window's own `iframe`. Every other path sets
  `iframe` again afterwards; `reuse` doesn't.
- `_handle_loadend` reads `this.iframe.currentURI` only before the first paint.
  A page that finishes loading before it is painted therefore throws there, and
  the bar is never hidden. A slower page is painted first and is fine, hence
  "sometimes". Pages typed into the browser go through `navigate`, which is fine.
- The edit sets `iframe` again after `reConfig`. Test: `tools/test_loadbar.mjs`.
- Also only on the BLU: `js/embedding.js` cancels requests to about 24 addresses
  (ads and trackers, but also `cdn.jsdelivr.net/npm`, `unpkg.com` and Google's
  jQuery 3.6.0). Not the cause of the bar. Our System build takes those three
  off the list, because ordinary sites need them; the rest stay blocked.

## MMS downloads fail until a reboot

Fixed by `media/clatfix_system.js` in the BLU System build (below).

Seen 2026-12-20 (Mint SIM, stock T-Mobile APN, protocol IPv6). Not the APN
values and not the Messages app. Log of a failed download:

```
E NetworkUtils: No such interface: v4-rmnet_data1
MmsService: Failed to start a transaction: addHostRoute failed.
```

Cause, read from `NetworkManager.jsm` in the phone's `omni.ja`: on an
IPv6-only connection the phone runs `clatd`, which makes an interface
`v4-<name>` for IPv4. When that connection drops, `Nat464Xlat.stop()` clears
the stored name (`nat464Iface`) only if the state isn't RUNNING, and
`onInterfaceRemoved` skips its own cleanup if the state is already IDLE. If
they run in that order the name stays. The next connection can have IPv4 of its
own (`192.0.0.2`), so no `clatd`, but IPv4 routes still go to the old name. One
failed route cancels the whole MMS, before the server is contacted.

- A reboot clears it (confirmed: same APN, the download then worked).
- Turning mobile data off and on doesn't (tested 2026-12-20). The phone
  alternates between `rmnet_data0` and `rmnet_data1`; once `clatd` has started
  on both, MMS fails until a reboot, also on a connection without `clatd`.
- `omni.ja` is on the verified system partition, so the file can't be changed.
  But the System app's main page is `chrome://system/content/index.html` and
  runs with chrome privileges: it can load Gecko's modules and wrap their
  methods in memory. `media/clatfix_system.js` does that at every start (in the
  BLU System build). Reproduced and fixed against the phone's own module in
  `tools/test_clatfix.mjs`. Deployed 2026-12-20 and confirmed: `clatd` had run
  on both `rmnet_data0` and `rmnet_data1` (MMS failed in that state before),
  and a picture message downloaded without a reboot. Each time it steps in it
  logs `[clatfix] IPv4 routes on rmnet_dataN instead of v4-rmnet_dataN`.
- Mint connects with IPv6 first and adds IPv4 up to a second later. `clatd`
  starts on some connects, in that gap.
- APN settings tried 2026-12-20, none fixes it:
  - IPv4 only: the only DNS server is `192.0.0.1`, lookups fail, so no web
    and no MMS.
  - IPv4/IPv6: connects the same way as IPv6, `clatd` still started.
  - MMS proxy = an IPv6 address of `mms.msg.eng.t-mobile.com`: the phone then
    adds only the IPv6 route, but downloads get `400 Bad Request`. They come
    from other hosts (`mec.t-mobile.com`, `mpc.t-mobile.com`).
- The BLU's Settings app locks the APN fields and hides the MMS APN. The
  patched one (`/beN`) undoes that. Data, Message and A-GPS settings each have
  their own copy of the APN: change all three.
- Don't use the setting `dm.apnSettings.protocol`: it overrides every type,
  calls (IMS) included.

## Boot logos can't be changed

Looked at 2026-12-22 (read-only); decided not worth it. Both screens shown at
power-on are out of reach without root:

- **BLU logo**: the bootloader draws it from the `splash` partition. Writing a
  partition needs an unlocked bootloader or root; the bootloader is locked
  (`ro.boot.verifiedbootstate` = `green`, build type `user`, adb runs as
  `shell`).
- **"KaiOS enable tomorrow"**: `/system/media/bootanimation.zip` (17 KB, two
  240x320 PNGs, `desc.txt` `240 320 12`), played before the System app starts.
  `/system` is read-only and checked at boot.
- `libbootanimation.so` only looks in read-only places: `/system/media`,
  `/product/media`, `/oem/media` (exists, empty) and
  `/apex/com.android.bootanimation/etc`. No `/data` path, so the vroot deploy
  route (which can write under `/data`) can't supply one. It also reads
  `persist.sys.customanim.boot` and `persist.sys.customanim.shutdown`, unset on
  this phone; their effect wasn't worked out, and the `shell` user most likely
  can't set them anyway.
- The only other way would be flashing `splash` with a Qualcomm low-level (EDL)
  loader signed for this exact phone. Writing the wrong partition can brick
  it: not for a logo.
- What can show a custom logo: the wallpaper and the outside screen, once the
  System app runs.

## The outside screen as a light

The BLU has no flashlight LED. The System build turns the outside (lid)
screen solid white at full brightness instead: `media/extlight_remote.js`,
prepended to `remote/dist/app.bundle.js` (the page `index_remote.html`), plus
four small edits in that bundle (`EXTLIGHT_EDITS` in
`tools/build_media_apps.py`). The System app's main page is not changed. Test:
`tools/test_extlight.mjs`. Not in the Iris build.

- The outside page runs that screen itself: `PowerManager.setExtScreenEnabled`
  and `setExtScreenBrightness(100)` (stock maximum). Nothing on the main page
  calls either. It has its own `SettingsObserver`, so it watches settings
  directly.
- **Switches (each toggles):** one side key press with the lid closed (the
  System app writes `accessibilitymode.helpkey.pressed` = `onepressed_false`,
  unused elsewhere on the BLU), and any new value of the setting
  `extlight.toggle`. With SOS on (`accessibilitymode.enabled` and
  `iceinformation.soscallon`), the side key press is left to SOS, which shows
  its own dialog for one press.
- **While on:** the stock 10 s dim and 10 s off timers are paused, and opening
  the lid doesn't turn the outside screen off.
- **Goes off on:** another toggle, an incoming, SOS or quick dial call, the
  stock code turning the screen off, or its timeout: the setting
  `extlight.timeout` in seconds, 0 = never, unset = 180. Set on the config
  page (Keys tab, "Outside screen light": 1, 3, 5, 10 minutes or never; the
  section shows only when `extLight: true` in `device_info.js`). Read each
  time the light turns on.
- Lid-closed side key presses wake the outside screen in stock
  (`ScreenManager.wakeUpExtScreen`, sent as `screenchange` with
  `wakeUpExtScreen: true`); the BLU has no `extscreen-toggle` (the Nokia's,
  SELFIE.md). One lid-closed press can no longer just show the time.
- **The lid:** it only turns **on** with the lid closed. Once on, it stays lit
  when the lid opens, through repeated opening and closing, and a toggle with
  the lid open turns it off. A toggle to "on" with the lid open is ignored
  (logged `on ignored: lid open`); without that, the light came on later, when
  the lid closed. All tried 2026-12-22, with the timer pause and the 3 minute
  cutoff.
- **Shortcuts:** the config page offers "Outside screen light on/off" wherever
  the Nokia offers Flashlight (side key presses, home screen arrows). The BLU
  Launcher runs it as `window.__flashlight` from `media/helpkey_blu.js`, which
  writes `extlight.toggle` = the time in ms (a new value each time). Tried
  2026-12-22 on the Up arrow. The side key's 2 presses, 3 presses and long
  press reach the Launcher with the lid closed too, so they can turn it on;
  the arrows (lid open) can only turn it off.
- Logs `[extlight] on (lid closed)`, `[extlight] off (side key)` etc. with
  `dump()`, which reaches logcat from this page (as `GeckoDump`);
  `console.log` doesn't.

### The outside screen can't be lit while the lid is open

Tried 2026-12-22 with a test build that switched the outside screen on with
the lid open, then tried brightness 50, brightness 100, and off then on
again, 2 s apart. After each one, `PowerManager.getExtScreenEnabled()` and
`getExtScreenBrightness()` reported what was asked (`enabled=true
brightness=100`), and frames kept being drawn (`GonkDisplay: dhcui, memcpy`
lines), but the screen stayed dark until the lid closed. So the block is in
Gecko's display code or the driver, both in `/system` (libxul has an
`IsFlipOpened()` check near its outside screen code). The backlight is
`/sys/class/leds/sublcd_backlight_led/brightness` (property
`screen.secondary.brightness`) and the panel is `fb1` on SPI
(`ro.kaios.display.ext_fb_dev`); adb shell can read neither.

For anything else on the outside screen with the lid open (selfie viewfinder,
idle animations): a screen already lit when the lid opens stays lit. Whether
its picture keeps updating after that, or freezes on the last frame, is not
known yet: a white screen can't show it. Test that first.
