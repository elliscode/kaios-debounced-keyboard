# Nokia 2780

What is specific to this phone. How the patching works on every phone: NOTES.md.
Setup and deploy steps: SETUP.md. The other phones: NOKIA-2760.md, BLU-B300V.md, IRIS-FLIP.md.

## The phone

- KaiOS 3.1, Gecko 84, build `QKQ1.200623.002`.
- Repo name: `nokia-2780`. Endpoints start with `n` (`/ndN`, `/nsN`, ...;
  everything at once: `/nN`). Stock
  packages: `vendor/stock/`.
- One camera, on the outside of the lid next to the small screen (SELFIE.md).

## What is specific to it

- **Side key** (quick dial): Gecko reports it as `Help`. Stock, three presses
  show "Quick Dial Disabled" and the other patterns do nothing. HOMESCREEN.md.
- **Outside screen wallpaper:** the stock System app doesn't show it; our System
  build fixes that. The BLU's stock code already does it.
- **Contacts:** has the Memory setting for SIM contacts and Move/Copy contacts,
  so it needs no patch.
- **SIM lock:** none. The 2780 was only sold directly from HMD's website, always
  unlocked, and never had a carrier lock (from the repo owner). That fits the
  stock apps in `vendor/stock/`, which have none of the BLU's TracFone lock code.
- **Security:** CVE.md was checked on this phone only.
- **Clock:** the stock list already has all 9 of its alarm tones; our build
  adds Nuclear (`/naN`).
- **Notification tone:** the default is `Message_1.opus`; Settings' "None"
  comes back as that after a reboot (config page, Make silent, fixes it).

## BLU problems it doesn't have

- The loading bar that stays on pages opened from a tile: it makes a new window
  for each launch instead of reusing one.
- The hardcoded list of blocked web addresses.

Not compared: the MMS bug. It is in Gecko's network code, and there is no copy
of the Nokia's to check. It hasn't been seen on this phone.

## Factory reset

A factory reset removes the whole install. Tried on a Nokia 2780 (one with no
SIM) on 2026-12-25. Checked after the reset, before reinstalling:

- After the reset, adb runs without root, so the installed apps' folder
  (`/data/local/webapps`) can't be listed. What the phone serves was checked
  instead: `curl -H 'Host: <app>.localhost' http://127.0.0.1/<file>` from
  `adb shell -T`. Responses are raw deflate whatever `Accept-Encoding` says
  (inflate with `zlib.decompress(body, -15)`).
- The stock packages in `/system/b2g/webapps/` (system, launcher, gallery,
  video, clock, callscreen) matched `vendor/stock/*/SHA256SUMS.txt`: the
  install never changes `/system`.
- Every file our builds change was served in its stock form.
- Files that exist only in our keyboard build (`config.html`,
  `js/debounce.js`, `js/voice_typing.js`) came back 404.

Reinstalling: "Enable ADB" again (SETUP.md), a power cycle, then the full
deploy. Every app installed, and after the reboot every patched file was served
patched (keyboard 22 of 22, System 13, Launcher 2, Gallery 6, Video 4, Clock 9,
call screen 2), with no script errors in the log. Saved settings don't come
back: keyboard settings, prediction rules, key actions and the voice login are
at their defaults until set again.
