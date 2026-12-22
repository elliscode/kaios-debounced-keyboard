# Dialer debounce (plan, not built yet)

A bouncing key can enter one digit several times in the dialer (one press of
6 gave `666`). The keyboard's debounce doesn't help there. This file describes
where the dialer code is and how to add the same filter.

## Where the dialer is

- The dialer (what opens when you type a digit on the home screen) is part of
  the **Launcher** (`/system/b2g/webapps/launcher/`), not a separate app.
- `communications` is the Call Log, `callscreen` is the in-call screen, and
  `emergency-call` is the emergency dialer. None of them is this keypad.
- The code is in the Launcher's `dist/app.bundle.js` (minified React):
  - `Dialer` (`name="Dialer"`): the sheet, contact suggestions, `show(key)`.
  - `DialerInput` (`name="DialerInput"`): the number field. Its `onKeyDown`
    handles `0`-`9`, `#`, `+` and `*`: it calls `insertKeyAtCaret`, plays the
    key tone, then `onInput`.
  - `SpeedDialHelper`: on the home screen, a digit's **keyup** calls
    `Dialer:show(key)`, and that calls `DialerInput.sendFirstChar(key)`.
    `sendFirstChar` calls `onKeyDown({ key, nonTranslated: true })` with no
    real event.
- `componentDidMount` sets `x-inputmode="native"` on the field. Keys go
  straight to the Launcher and never pass through the keyboard app, which is
  why the keyboard's debounce doesn't apply.
- The Launcher's service worker doesn't cache files, so a swapped package is
  used after a reboot.

Pull the stock package with `tools/pull_stock.sh launcher` (it goes to
`vendor/stock/launcher/`, which is gitignored).

## The rule

The keyboard's cooldown, applied per key: drop a press of the same key that
comes within `COOLDOWN_MS` (150 ms to start) of the last **kept** press of
that key, measured down to down. Different keys are never blocked, so a fast
`65` still works.

- Use the event's `timeStamp`, not `Date.now()`. If the Launcher is busy
  (React render, contact search), queued events run back to back, and
  handler-time clocks would make two real presses look closer than they were.
  In Gecko 84, `timeStamp` uses the same clock as `performance.now()`.
- `sendFirstChar` has no event, so use `performance.now()` for it. A bounce
  that was queued before it then gets a negative gap and is dropped, which is
  what we want: the home-screen 6 → `666` case.
- A dropped press must still call `preventDefault()`. Otherwise the native
  input inserts the character itself.
- The `*` key cycles `*`, `+`, `,` when pressed again within 1 s. The filter
  runs first, so a bounce can't advance the cycle.

## The patch

1. A small script, for example `media/dial_debounce.js`, that defines
   `window.__dialBounce(key, timeStamp)`. It returns `true` to drop the press,
   keeps a per-key "last kept" time, and logs drops as
   `[ldebounce] drop <key> <gap>ms`. Prepend it to `dist/app.bundle.js`; the
   bundle starts with `webpackJsonp(`, with no `"use strict"` before it.
2. One exact-match edit in `DialerInput.onKeyDown` (it matches once in the
   stock bundle). Replace

   ```
   case"*":if(e.stopPropagation&&e.stopPropagation(),"0"===n&&void 0!==e.target&&b.isLandscape&&
   ```

   with

   ```
   case"*":if(e.stopPropagation&&e.stopPropagation(),window.__dialBounce&&window.__dialBounce(n,e.timeStamp)){e.preventDefault&&e.preventDefault();break}if("0"===n&&void 0!==e.target&&b.isLandscape&&
   ```

   The rest of the original `if(...)` condition stays a valid
   comma-expression.
3. A `launcher` entry in `tools/build_media_apps.py`, built like `system`
   (no perf log, no MediaDB). Add a generic "prepend this file" step for
   step 1. Run it only when named: `python3 tools/build_media_apps.py launcher`.
   HOMESCREEN.md (quick dial key remap) patches the same Launcher bundle, so
   both changes go into this one entry.
4. Endpoints in `tools/serve.py`: `/npN` deploy (`build/deploy_launcher.js`)
   and `/nqN` rollback (`build/recover_launcher.js`). Log tags `ldeploy` and
   `lrecover`.
5. Add `/build/launcher/`, `/build/deploy_launcher.js` and
   `/build/recover_launcher.js` to `.gitignore` (they contain KaiOS's code).
6. Update OTHER_APPS.md and CLAUDE.md.

Checks before deploying: the edit anchor matches once, `node --check` passes
on the patched bundle, and a Node test of `__dialBounce` passes (bounces at
40, 90 and 140 ms dropped; a real press at 300 ms kept; another key never
blocked).

## Settings on the config page (optional, after the patch works)

The Launcher can't read the keyboard's settings (they belong to the keyboard
app), but both apps have read and write access to the phone's system settings:

- The keyboard config page gets a Dialer section with "Dialer cooldown (ms)"
  (0 = off). It saves to a system setting such as `dialer.debounce.cooldown`.
- The Launcher script reads that setting with `SettingsObserver` (the dialer
  already uses it for `phone.ring.keypad`) and watches for changes, so a
  change applies the next time you dial, with no reboot or redeploy.
- If the setting is missing or can't be read, it uses 150 ms.
- `config.html` doesn't load the shared settings scripts (`lib_session.js`,
  `settings_observer.js` and so on) yet. The keyboard's `index.html` does.

Open question: test first that the config page can **write** a system
setting. Nothing so far shows a write from that page working.

## Risks

- The Launcher is the home screen. If a patched Launcher doesn't start, it
  may be hard to reach the browser to run the rollback (`/nqN`). Keep the
  change small, and test on a spare phone first.
- Before deploying to a phone, compare the SHA-256 of that phone's
  `/system/b2g/webapps/launcher/application.zip` with the stock copy the
  build used. A different hash means different firmware: pull and rebuild
  from that phone.
- After deploying, test by dialing a number with a repeated digit (both a
  real double like `66` and a single press), then check
  `adb logcat -d | grep ldebounce`.
