# Dialer debounce

A bouncing key can enter one digit several times in the dialer (one press of
6 gave `666`). The keyboard's debounce doesn't help there. The patched
Launcher now applies the keyboard's 123 cooldown to the dialer on all 3
phones (`media/dial_debounce.js`), deployed on all 3. Iris: deployed 2026-12-25; the config page
wrote its 123 cooldown (130 ms) and the dialer dropped a bounce of 7 (44 ms).
Nokia (BF3B4DFLU, keys that bounce): deployed 2026-12-25, dropped a bounce of
2 (23 ms) and the number came out right. BLU: deployed 2026-12-25, the patched
Launcher served after the reboot; no bounce in the first test.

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
`vendor/stock/launcher/`, `vendor/blu-b300v/launcher/` or `vendor/iris-flip/launcher/`, all gitignored).

## The rule

The keyboard's cooldown, applied per key: drop a press of the same key that
comes within the cooldown (the 123 one, 125 ms by default) of the last **kept** press of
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

## What was built

- `media/dial_debounce.js`, prepended to the Launcher's `dist/app.bundle.js`
  on every phone (`DIAL_PREPEND` in `tools/build_media_apps.py`). It defines
  `window.__dialBounce(key, timeStamp)`, which returns `true` to drop the
  press and logs `[ldebounce] drop <key> <gap>ms`.
- One edit in `DialerInput.onKeyDown` (`DIAL_EDIT`; the same anchor matches
  once in the Nokia's, the BLU's and the Iris's stock bundle). Replace

  ```
  case"*":if(e.stopPropagation&&e.stopPropagation(),"0"===n&&void 0!==e.target&&b.isLandscape&&
  ```

  with

  ```
  case"*":if(e.stopPropagation&&e.stopPropagation(),window.__dialBounce&&window.__dialBounce(n,e.timeStamp)){e.preventDefault&&e.preventDefault();break}if("0"===n&&void 0!==e.target&&b.isLandscape&&
  ```

  The BLU also checks `*` and `#` again on key release (`keydownChar`); a
  dropped press leaves that check with nothing to undo.
- A gap below -1 s means the event clock and `performance.now()` don't
  agree, and the press is kept, so a stale time can never block a key.
- The cooldown is the system setting `dialer.debounce.cooldown` (ms, 0 =
  off), watched with `SettingsObserver`, so a change applies on the next key
  press. Missing or unreadable: 125 ms (the keyboard's default).
- The config page writes that setting from the keyboard's **123 cooldown** (0
  when the debounce is off): on Save, and each time the page connects to the
  settings service (`app/js/helpkey_config.js`, `window.__syncDialCooldown`).
  Save shows `Dialer: N ms.` when the write went through.
- Tests: `tools/test_dial_debounce.mjs` (the rule, the setting, and the edit in
  each built Launcher) and `tools/test_helpkey_config.mjs` (the config page
  write).
- Deploy with the Launcher: `/npN`, `/bpN`, `/ipN` or the full deploy.

To try it: dial a number with a real double (`66`) and a single press of a
key that bounces, then `adb logcat -d | grep ldebounce`.

## Risks

- The Launcher is the home screen. If a patched Launcher doesn't start, it
  may be hard to reach the browser to run the rollback (`/nqN`, `/bqN`,
  `/iqN`). Keep the change small, and test on a spare phone first.
- Before deploying to a phone, compare the SHA-256 of that phone's
  `/system/b2g/webapps/launcher/application.zip` with the stock copy the
  build used. A different hash means different firmware: pull and rebuild
  from that phone.
- After deploying, test by dialing a number with a repeated digit (both a
  real double like `66` and a single press), then check
  `adb logcat -d | grep ldebounce`.
