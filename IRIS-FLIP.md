# Iris Flip

What is specific to this phone. How the patching works on every phone: NOTES.md.
Setup and deploy steps: SETUP.md. The other phones: NOKIA-2780.md, NOKIA-2760.md,
BLU-B300V.md.

Keyboard, Gallery, Video, Launcher and System deployed 2026-12-20; the phone starts
and runs normally, with our startup picture. The heart key (as flashlight)
and Hold OK (no action) were tried and work; not every other change below was.

## The phone

- KaiOS 3.1, Gecko 84, Qualcomm (`msm8937` platform), sold by Consumer Cellular.
  Model `SH3320`, build `QKQ1.200623.002`. Outside screen on the lid.
- No SIM slot, eSIM only (from the repo owner). Contacts still has its SIM
  contacts option.
- Repo name: `iris-flip`. Endpoints start with `i` (`/idN`, `/isN`, ...;
  everything at once: `/iN`). Stock packages: `vendor/iris-flip/`.
- Never deploy another phone's Gallery, Video, System or Launcher build to it.
- On 2026-12-20 System, Launcher, Settings, Keyboard, Contacts and Gallery ran
  as they are in `/system`. Video and the assistant had been updated.

## Differences

| Area | Stock | Our build |
| --- | --- | --- |
| Opening pages from a tile | Same stuck loading bar as the BLU | System: same fix |
| MMS | Same network code as the BLU, so the same bug | System: same fix |
| Startup and shutdown | Consumer Cellular screens | System: our own picture second, no shutdown clip |
| Assistant | Browser tile, mic soft keys | System: removed |
| Video | 3.2.16 update with ads over the factory 3.0.0 | Video: factory version |
| Holding OK | Opens the assistant | Launcher: picked on the config page, "Hold OK" |
| Heart key | Opens favorite contacts from anywhere | System: picked on the config page, "Heart key" |
| Home screen arrows | Up opens quick settings, Down opens Messages | Launcher and System: can be changed |
| Side key | None on the phone | Config page hides that section |
| Blocked web addresses | None | Not needed |
| Contacts, Settings | Memory setting is there | No patch |
| Keyboard | Input modes start at `abc`, then T9 | Kept |
| Alarm tones | All 9 of its tones listed | Clock: adds Nuclear (`/iaN`) |
| Notification tone "None" | Back to `notifier_shake.ogg` after a reboot | Config page: Make silent |

## Startup and shutdown screens

- The first startup screen is `/system/media/bootanimation.zip`, on a partition
  the phone checks at boot. It can't be changed, so the orange screen still shows
  at first.
- The second is `resources/branding/initlogo.png` in the System app: the same
  picture, held until the home screen is ready. Our build puts
  `devices/iris-flip/startup.png` there (240x320). To change it, replace that file,
  then build and deploy the System app again.
- The shutdown clip is `resources/power/carrier_power_off.mp4`. Without it
  `js/sleep_menu.js` powers off straight away.

## Assistant

- The System app asks `isVAEnabled()` everywhere it offers the assistant. Our
  build always answers no, and `launchVA()` does nothing.
- This gives its place on the browser start page back to a pinned site.
- The app stays installed, because it also does the phone's own voice input. Its
  side menu entry can be swapped on the keyboard config page, "Side menu".

## The clock can start in 1972

Seen once, 2026-12-20, on the first restart after our builds were deployed. The date
was June 1972, so every web certificate counted as not valid yet, and new videos got
that date.

- The clock chip itself runs in 1972 (`dmesg`, "setting system clock to"). The phone
  adds a correction it has saved.
- The internet time update hadn't worked about 7 minutes after that start, though
  Wi-Fi was up and time servers answered. The cause wasn't found. Our builds don't
  change any time code.
- Settings, Date & Time hides the automatic option until that update has worked once.
- Fix: set the date and time by hand there (the year can be typed). It was still
  right after later restarts.

## Settings worth changing

- Vibration on every key: Settings, Accessibility, Keypad vibration.
- Very large text: Settings, Accessibility, Large text.

## Future enhancements

- **Flashlight from the home screen arrows.** The phone has a flashlight LED,
  and the heart key can already toggle it (`media/favkey_system.js`, System
  app). The Launcher has no `flashlight` permission, so the config page
  doesn't offer Flashlight for the arrows (`flashlight: false` in
  `devices/iris-flip/keyboard/js/device_info.js`). It could work the way the
  BLU's outside screen light does: the Launcher writes a new value to a
  setting (as `window.__flashlight` in `media/helpkey_blu.js` writes
  `extlight.toggle`), and the System app watches it and toggles the LED with
  `navigator.b2g.getFlashlightManager()`. The difference: here the watcher
  goes on the System app's main page, not its outside screen page. A broken
  main page means a factory reset, so keep that change small. Not needed yet.
