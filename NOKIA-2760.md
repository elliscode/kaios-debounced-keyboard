# Nokia 2760 Flip

What is specific to this phone. How the patching works on every phone: NOTES.md.
Setup and deploy steps: SETUP.md. The other phones: NOKIA-2780.md,
BLU-B300V.md, IRIS-FLIP.md.

Built 2026-12-25 and deployed 2026-12-26 with the full deploy (`/mN`): every app
installed, 4 clean boots in a row. Tried and working: no shutdown clip, Up =
flashlight, the browser opens on the pinned sites page, the side key's "Take a
screenshot". This phone is unlocked: `#83865625#` showed "Device Unlocked".

## The phone

- KaiOS 3.1, Gecko 84.0.3, sold by TracFone (also as Straight Talk and other
  TracFone brands). Model `N139DL` (that's what adb and the phone report; "Nokia
  2760 Flip" appears nowhere on it). Software `00.2216.13.01`, built 2022-04-21.
  Outside screen on the lid, lid sensor, flashlight.
- No SD card slot. The stock apps were built for that: Settings, Contacts and the
  System app leave out their SD card parts.
- Repo name: `nokia-2760`. Endpoints start with `m` (`/mdN`, `/msN`, ...;
  everything at once: `/mN`). Stock packages: `vendor/nokia-2760/`
  (`tools/pull_stock.sh` picks it by model, and stops on a model it doesn't
  know).
- **Never deploy a Nokia 2780 build to it, or the other way round.** Every app
  this repo patches differs between the two. The deploys refuse when the user
  agent names the other phone (`N139DL` or `2760` vs `2780`). Its user agent:
  `Mozilla/5.0 (Mobile; N139DL; rv:84.0) Gecko/84.0 Firefox/84.0 KAIOS/3.1`.
- On 2026-12-25 every app ran as it is in `/system` (no updated copies served
  instead).

## How it relates to the 2780

Its apps are an earlier build of the same code as the 2780's: the 2780's System
app still names `N139DL` in places. Every edit this repo makes to the 2780's
Gallery, Video, System, Clock and call screen matches the 2760's stock files
unchanged. In the Launcher one anchor differs by a single renamed variable. So
the 2760 build is the 2780's, plus the TracFone fixes below.

Same as the 2780 (stock code identical or equivalent):

- Side key (quick dial): same key (`KEY_PROG1`) and the same System and
  Launcher code. Our side key actions and "Take a screenshot" work the same way.
- Keyboard: its stock files are byte-identical to the 2780's.
- Call screen: same startup code, so the same blank screen bug and the same fix.
  Options → Messages during a call is there too.
- Contacts: the Memory setting (SIM contacts) is there; no patch needed.
- Clock: the same 9 alarm tones; our build adds Nuclear.
- Notification pop-ups, outside screen wallpaper, volume keys with the lid
  closed, Notices soft keys, the browser's Top Sites and `#` help: same code as
  the 2780, same fixes.
- No blocked web addresses list like the BLU's, and no preallocated window, so
  the BLU's stuck loading bar can't happen.

## Differences from the 2780

| Area | 2760 stock | Our build |
| --- | --- | --- |
| Browser start page | Empty setting opens `m.tracfone.com` | System: empty = pinned sites page, as on the 2780. A page set on the config page still works |
| Up on the home screen | Opens `myportal.tracfone.com` (holding Up: flashlight) | Launcher: Up = flashlight, as on the 2780. The config page can still pick another action |
| Shutdown | TracFone clip (`Nokia_N139DL_TF_PDG_240x320_MP4_90f.mp4`) | System: clip removed, the phone powers off straight away (as on the Iris) |
| Startup | TracFone animation, `/system/media/bootanimation.zip` | Can't be changed: `/system` is read-only |
| SIM lock | TracFone lock, dial codes below | Not touched |
| APN settings | View only on a Verizon-network SIM (many TracFone SIMs); no Add | Not patched (below) |
| SD card | No slot; SD parts left out of Settings, Contacts, System | Nothing to do |
| Side menu default | Contacts, Maps, FM, YouTube, Settings. FM isn't installed, so slot 3 shows Search | Config page: Side menu, same as the 2780 |
| Games folder on the home screen | None | Nothing to do |
| Notification tone | `Calendar_1.opus` | Config page: Make silent works the same |
| Wi-Fi calling | The System app turns off VoWiFi provisioning for `N139DL` | Not touched |
| Device management | TracFone OMA-DM (can push APN and sound settings) | Not touched |
| Secret codes | TracFone's, plus the usual ones (below) | Not touched |

## SIM lock (TracFone)

The modem enforces the lock. KaiOS only asks for its state and offers a code
entry page. Read-only look at the stock code, 2026-12-25; nothing in this repo
touches the lock. The 2780 has the same Settings pages but no dial code reaches
them.

### How to check it

Dial `#83865625#`. It opens Settings' "TF UNLOCK Menu", which asks the modem for
the lock state as it opens:

- **"Device Unlocked"**: both locks are open. Press OK to leave.
- **"Enter SIMUNLOCK Code 1"**: the phone is locked. Press Cancel. Don't type
  anything: it wants two 16-digit codes from TracFone, with 15 tries each.
- An error message: the modem didn't answer. Try again later; it doesn't mean
  locked or unlocked.

Then a SIM from another carrier, with Wi-Fi off (signal, a call, a text, a web
page), is the real test. USB (adb) doesn't show the lock state.

**Codes not to dial or enter:**

| Code | What it is |
| --- | --- |
| `#83782887#` | "TF Status Menu" behind a 16-digit password; counts wrong tries ("Retry count limit exceeded") |
| `*#865625*<code>*<n>#` | Unlock with a code from TracFone. A wrong code may count against the same tries |
| `*#*#33284#*#*` | Turns on a debugger mode that unlocks the engineering codes below |

Unlike the BLU, there's no relock menu code and no background service that
contacts TracFone to unlock the phone (the BLU's `tf_rsu_daemon_core.js`):
the codes above are the only way in.

### Other dial codes (stock)

| Code | Shows |
| --- | --- |
| `*#06#` | IMEI |
| `*#0000#` | Software version |
| `*#2886#` | Hardware test menu (mmitest) |
| `*#1314#` | Auto SMS mode switch (only if the phone lists it) |
| `*#*#2121#*#*` | OMA client provisioning logs |
| `*#*#0574#*#*` | Log manager |

After `*#*#33284#*#*` only: `*#0606#` (MEID), `*#8378269#` or
`*#*#2637643#*#*` (engineering mode), `*#8378261#` and `*#8378262#`
(emergency alert tests). Not needed for anything here.

## Not patched (possible later)

- **APN editing.** On a Verizon-network SIM the APN list is view only and has no
  Add. The 2780's Settings is built as open market and allows both. If MMS or
  data ever needs a custom APN, port the 2780's behavior (or the BLU's APN
  editor unlock, BLU-B300V.md) into a Settings build for this phone.
- **MMS bug.** The BLU's MMS fix patches Gecko's network code. Whether the 2760
  has the same bug wasn't checked; it hasn't been seen here.
- **Startup animation.** On `/system`, which can't be changed.

## Factory reset

A factory reset removes the whole install, as on the 2780 (NOKIA-2780.md,
"Factory reset"). Checked 2026-12-26 before reinstalling: every stock package in
`/system` still matched `vendor/nokia-2760/`, the phone served the stock files
again (TracFone start page and Up key back, no call screen fix or dialer
debounce), and the keyboard's own files (`config.html`, `js/debounce.js`,
`js/voice_typing.js`) came back 404.
Reinstalled with `/mN` right after: every app deployed, a clean boot, and every
patched file served again.

## Building

```
tools/pull_stock.sh gallery video shared system launcher clock callscreen
make build DEVICE=nokia-2760
python3 tools/build_media_apps.py --device nokia-2760 gallery video launcher system clock callscreen
```

Then the full deploy, `/mN`. Tests: `tools/test_nokia2760.mjs` (the TracFone
fixes in the built System and Launcher), plus the shared tests in `make test`.

Before deploying, compare the phone's
`/system/b2g/webapps/<app>/application.zip` SHA-256 with
`vendor/nokia-2760/<app>/SHA256SUMS.txt` (System and Launcher first). A
different firmware means pulling and rebuilding from that phone.
