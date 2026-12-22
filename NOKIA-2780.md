# Nokia 2780

What is specific to this phone. How the patching works on every phone: NOTES.md.
Setup and deploy steps: SETUP.md. The other phones: BLU-B300V.md, IRIS-FLIP.md.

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
