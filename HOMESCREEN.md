# Home screen (Launcher) changes

Everything the patched Launcher and the config page change on the home screen:
the quick dial key (below), the home screen arrows, the side menu, folders
(not built), and the BLU's and the Iris's own keys (last sections). Named
HELPKEY.md until 2026-12-22.

## Quick dial key

Status (2026-12-06): built (`make launcher`, `media/helpkey.js`,
`app/js/helpkey_config.js`, `tools/test_helpkey.mjs`). Tested on a spare
2780 (same Launcher SHA-256): all four gestures ran their actions, and a
config page Save applied without a reboot. The sections below are the plan it was built from; differences:

- Logging uses `console.log`, not `dump()`: `dump()` output from the System
  app and the Launcher doesn't reach logcat on this phone.
- Repeating a pattern does notify again. Checked on the phone for 3 presses:
  two triple presses in a row showed the "Quick Dial Disabled" dialog twice,
  although the System app wrote the same value both times. So the setting is
  never cleared after a press.
- The config page reads the stored values back after saving, so a write that
  silently does nothing shows as an error there.
- Stored values are checked: anything but `default`, `none`, `flashlight` or
  `app:` followed by an `http(s)://` or `app://` URL counts as `default`.
- If the app list is empty, each dropdown has "Other app (enter manifest URL)".


The key on the side of the 2780 (the "quick dial" key) does nothing useful
on this phone. Three presses show "Quick Dial Disabled", and every other
press pattern does nothing. The plan: let 1 press, 2 presses, 3 presses and
a long press each run an action chosen on the keyboard config page, with
"No action" as one of the choices.

This patches the Launcher, like DIALER.md. Both changes go into **one**
Launcher build (see "Build and deploy").

## How the key works now

Gecko reports the key as `key: "Help"`. Two apps handle it.

### System app (`js/hardware_buttons.js`, `helpKeyHandle`)

It works out the press pattern on keyup, using 600 ms timers, and writes a
system setting. It doesn't run any action itself.

| Pattern | Setting written | When |
|---|---|---|
| 1 press | `accessibilitymode.helpkey.pressed` = `onepressed_true` (lid open) or `onepressed_false` (lid closed) | 600 ms after the press |
| 2 presses | `accessibilitymode.helpkey.pressed` = `dblpressed` | 600 ms after the 2nd press |
| 3 presses | `quickdialmode.help.keypress` = `triplepress` | right away, on the 3rd keyup |
| Held 3 s | `accessibilitymode.helpkey.pressed` = `longpressed` | at 3 s, while still held |

Other details:

- The key is ignored until setup (FTU) is finished.
- With the lid closed, every press also turns the outside screen on or off
  (`extscreen-toggle`). If that screen was off, the press-counting state is
  reset, so 2 and 3 presses probably don't register with the lid closed.
  Not tested.

### Launcher (`dist/app.bundle.js`)

It watches those settings. Both watchers are watch-only (4th argument
`true`): they don't fire with the stored value when the Launcher starts, only
on a new write. So a value left over from before a reboot doesn't fire at
boot.

- `QuickDialHelper.register()` watches `quickdialmode.help.keypress`. On
  `triplepress` it reads `quickdialmode.enabled` and `quickdial.number.info`
  and either dials that number or shows the "Quick Dial Disabled" dialog
  (that's what this phone shows).
- The ICE/SOS module watches `accessibilitymode.helpkey.pressed`:
  - `dblpressed` / `longpressed` → `_dblOrLongPressed()`. If SOS is on
    (`_smOn && _sosCallOn`) it starts the SOS call/message process.
    Otherwise it opens an app named "Assistant", but only when
    `AppStore.customApps` isn't `"0"` and that app is installed. On this
    phone neither is true, so nothing happens.
  - `onepressed_true` → `_popUsage()`, which shows an SOS hint toast only
    when SOS is on. Nothing happens on this phone.

## Actions

Each of the four patterns gets one of these:

| Action | Value stored | What it does |
|---|---|---|
| Default | `default` | Leave it to the stock code (the table above) |
| No action | `none` | Nothing. For 3 presses this also stops the "Quick Dial Disabled" dialog |
| Open app | `app:<manifest URL>` | `window.open(url, "_blank", "kind=app,noopener=yes")`, the same call the Launcher's own `launch()` uses |
| Flashlight | `flashlight` | Turn the flashlight on/off. The Launcher already has the `flashlight` permission |
| Take a screenshot | `screenshot` | Side key only (not the home screen keys). Taken by the patched System app, below |

"Record audio" is "Open app" pointed at a recorder app. If the stock
recorder doesn't fit, write a small recorder app of our own that starts
recording when it opens. That would be a separate project, and the Launcher
doesn't get microphone access.

**Don't add a "run this JavaScript" action that `eval`s text from a
setting.** The Launcher has telephony, SMS, contacts and settings
permissions, and any app with `settings` access (the keyboard included) can
write a setting. A stored script would let any of them run code with the
Launcher's permissions. If a custom script is wanted, add it as a named
action in `media/helpkey.js` and ship it in the build, like `flashlight`.

Defaults when a setting is missing or can't be read: `default` for all four
patterns, so an unconfigured phone behaves like stock.

### Screenshot (side key and heart key)

The stock shortcut is `*` and `#` together, in any app: the System app's
`js/hardware_buttons.js` sends a `screenshot` event, and `js/screenshot.js`
vibrates, saves a PNG to `DCIM/screenshots/` (SD card) and shows a notice. The
"Take a screenshot" action sends that same event, so only keys that work in
any app offer it: the side key (Nokia, BLU) and the heart key (Iris). The home
screen arrows and Hold OK don't: they would only ever capture the home screen.

- Side key: `media/screenshot_system.js`, prepended to the System app's
  `js/hardware_buttons.js` (Nokia and BLU builds). It watches the same
  press-pattern settings the Launcher does and `helpkey.action.*`, and takes
  the shot itself, because the System app always runs while the Launcher can
  be closed to free memory when another app is open. The Launcher only treats
  `screenshot` as handled (no stock action, such as the Quick Dial dialog).
  With SOS on (or not read yet), 1 press, 2 presses and long press are left
  alone; 3 presses always count. On the BLU with the lid closed, 1 press
  stays the outside screen light.
- Heart key: `media/favkey_system.js` sends the event directly. Stock skips
  the heart key during a call, so this one runs before stock's call check.

Why it's worth having even with `*` + `#`: during a call the stock shortcut
does take the screenshot, but the call screen also sends both keys as loud
tones (DTMF) to the other person. The side key sends nothing.

BLU: deployed 2026-12-24; 2 presses took a screenshot during a call (the call
screen). Nokia: deployed 2026-12-24, worked. Iris (heart key): deployed
2026-12-25. The first build didn't work in the call screen (it came after
stock's call check); the fixed build, deployed the same day, took a
screenshot in the call screen with no `*#` dialed. Test: `tools/test_helpkey.mjs`,
`tools/test_helpkey_config.mjs`.

#### Idea: a screenshot of the outside screen (not built)

Tracked, not wanted soon. Found 2026-12-24 by reading the BLU's Gecko
(`/system/b2g/omni.ja`, readable over adb).

- Why `*` + `#` can't: the System app's `take-screenshot` goes to
  `embedder.takeScreenshot()` (`chrome/content/embedding/web-embedder.js`),
  which is `Screenshot.get(this.shellWindow)` (`modules/Screenshot.jsm`): a
  `drawWindow` of the inside screen's shell window only.
- The outside screen is a separate top-level window,
  `chrome/content/shell_remote.html` (`windowtype="navigator:remote-browser"`).
  Its `shell_remote.js` loads the pref `b2g.multiscreen.system_remote_url`
  (the System app's `index_remote.html`) into a `type="chrome"` browser.
- Plan: from the System app's main page (chrome privileges, as
  `media/clatfix_system.js` uses), `ChromeUtils.import` Services and
  Screenshot.jsm, find the window with
  `Services.wm.getMostRecentWindow("navigator:remote-browser")`, call
  `Screenshot.get(thatWindow)`, and dispatch `take-screenshot-finished` with
  the file. The stock `js/screenshot.js` then saves it to `DCIM/screenshots/`
  with the usual vibration and notice.
- A new action, "Screenshot of the outside screen", next to "Take a
  screenshot" (side key; Iris heart key), in `media/screenshot_system.js` and
  `media/favkey_system.js`.
- It draws what the page shows, lit or not, so it can be triggered with the
  lid open (with the lid closed, 1 press is the BLU's light, and 2 or 3
  presses probably don't register).
- Unknowns: whether KaiOS registers that window with the window mediator (if
  not, look for another handle: an observer topic such as `shell-ready`
  passes the window, or walk `Services.wm.getEnumerator(null)`), and whether
  `drawWindow` with `DRAWWINDOW_USE_WIDGET_LAYERS` includes the chrome
  browser's page (expected, since the inside screen works the same way).
- All three phones have an outside screen and the same Gecko 84, so it should
  carry over; try the BLU first. It's a System app change: run it only on a
  key press, catch every error (worst case: no screenshot), nothing blocking.

## The patch

1. **`media/helpkey.js`**, prepended to `dist/app.bundle.js` (same step as
   `media/dial_debounce.js` in DIALER.md). It defines
   `window.__helpKey(value, sosOn)`. It returns `true` when it handled the
   press, so the stock code is skipped, and `false` to let the stock code run.
   - Map the setting value to a pattern: `onepressed_true` → `single`,
     `dblpressed` → `double`, `triplepress` → `triple`, `longpressed` →
     `long`. Return `false` for `onepressed_false` (lid closed) and anything
     unknown.
   - If `sosOn` and the pattern is `double` or `long`, return `false`. SOS
     always wins.
   - Read the action from the cached settings (below). `default` → return
     `false`. `none` → return `true`. Otherwise run the action, catch any
     error, and return `true`.
   - Log `[helpkey] <pattern> -> <action>` (and `[helpkey] error …`) with
     `dump()`.
   - The settings `helpkey.action.single`, `helpkey.action.double`,
     `helpkey.action.triple` and `helpkey.action.long` are read once with
     `SettingsObserver.getValue` and kept up to date with
     `SettingsObserver.observe(name, "default", cb, true)`.
     `SettingsObserver` is loaded by `index.html` before the bundle. Start
     reading on the first call if it isn't ready when the script runs. A
     change on the config page then takes effect on the next press, with no
     reboot.
   - Flashlight: `navigator.b2g.getFlashlightManager()` then toggle
     `flashlightEnabled` (what the Launcher's own flashlight helper does).

2. **Two exact-match edits** in `dist/app.bundle.js` (each anchor matches
   once in the stock bundle; checked):

   Triple press, in `QuickDialHelper.register()`. Replace

   ```
   "triplepress"===t&&SettingsObserver.getValue("quickdialmode.enabled")
   ```

   with

   ```
   "triplepress"===t&&!(window.__helpKey&&window.__helpKey(t,!1))&&SettingsObserver.getValue("quickdialmode.enabled")
   ```

   Single, double and long press, in the ICE module (`t` is the module,
   `e` the setting value). Replace

   ```
   SettingsObserver.observe("accessibilitymode.helpkey.pressed","",function(e){if(dump("ice help key pressed:"+e),
   ```

   with

   ```
   SettingsObserver.observe("accessibilitymode.helpkey.pressed","",function(e){if(window.__helpKey&&window.__helpKey(e,!!(t._smOn&&t._sosCallOn)))return;if(dump("ice help key pressed:"+e),
   ```

   Triple press passes `sosOn = false`: stock 3 presses is quick dial, not
   SOS.

3. **Config page.** A "Quick dial key" section in `config.html` /
   `config.js` with four dropdowns (1 press, 2 presses, 3 presses, long
   press). Each lists Default, No action, Flashlight, and the installed apps.
   It saves to the `helpkey.action.*` system settings. The keyboard's
   manifest already has `settings: readwrite`.
   - App list: the keyboard can't list installed apps. The Launcher can
     (`AppStore.apps`). `media/helpkey.js` writes a short list to a setting
     `helpkey.apps` (JSON: `[{name, manifestUrl}]`, from `AppStore.apps`,
     leaving out the Launcher itself) once at startup and when apps change.
     The config page reads it. If it's empty, show a text field for a
     manifest URL instead.
   - The same open question as in DIALER.md: test first that the config
     page can **write** a system setting. `config.html` doesn't load
     `lib_session.js` / `settings_observer.js` yet; the keyboard's
     `index.html` does. Answer this once for both plans.
   - The 1-press dropdown says it only works with the lid open.

## Build and deploy

The Launcher has one `application.zip`. The dialer debounce and this remap
both patch it, so they have to be built together: deploying one build
without the other's edits undoes it.

- One `launcher` entry in `tools/build_media_apps.py` that prepends
  `media/dial_debounce.js` and `media/helpkey.js` and applies all three
  anchor edits. If this is built before the debounce, build it so the
  debounce can be added to the same entry later.
- Same endpoints, log tags and `.gitignore` entries as DIALER.md: `/npN`
  deploy, `/nqN` rollback, `ldeploy` / `lrecover`. Add log tag `helpkey`.
- Update OTHER_APPS.md, CLAUDE.md and README.md (the config page section).

## Checks before deploying

- Each anchor matches once, and `node --check` passes on the patched bundle.
- A Node test of `__helpKey` with a stubbed `SettingsObserver`, `window.open`
  and `dump`:
  - each pattern runs its action;
  - `default` returns `false`, `none` returns `true` and does nothing;
  - `onepressed_false` and unknown values return `false`;
  - `dblpressed` / `longpressed` with `sosOn` return `false`, whatever the
    setting says;
  - an action that throws still returns `true` and logs `[helpkey] error`;
  - a missing setting acts as `default`.
- The SHA-256 of the phone's `/system/b2g/webapps/launcher/application.zip`
  matches the stock copy the build used.

## Testing on the phone

Before building anything, check that the phone writes the settings and the
Launcher sees them:

```
adb logcat -v time | grep -iE "helpHandle|help key pressed|help keypress"
```

- Press each pattern twice in a row. **Does the second press of the same
  pattern log again?** Writing a setting with the value it already has may
  not notify watchers. Stock 3 presses showing the dialog every time
  suggests it does, but check each pattern. If it doesn't, `media/helpkey.js`
  also has to clear the setting (write `""`) after each press, and the
  callbacks must ignore `""`.
- Try 2 and 3 presses with the lid closed, to confirm the counting problem
  described above.

After deploying and rebooting (`adb logcat -d | grep -E "ldeploy|helpkey"`):

- With every action set to Default, the phone behaves like stock (the
  dialog on 3 presses).
- Set each pattern to a different action and press each one. Set 3 presses to
  No action and check that the dialog is gone.
- Change a setting on the config page, then press without rebooting.
- With the phone locked: see what "Open app" does. The app may only show
  after unlocking. If that's a problem, skip actions while locked.
- If SOS is ever turned on, 2 presses and long press must still start SOS.

## Risks

- Same as DIALER.md: the Launcher is the home screen. If the patched one
  doesn't start, getting to the browser to run `/nqN` is hard. Test on a
  spare phone first.
- An action that throws is caught in `__helpKey`, so it can't break the
  stock press handling or the rest of the Launcher.
- 1 press always waits 600 ms, because the System app waits for a possible
  2nd press. Changing that means patching the System app, which is out of
  scope (a broken System app means a factory reset).

## Home screen arrows

Built 2026-12-19 and tested on a spare 2780: an app and the flashlight on
arrows work, a config page Save applied without a reboot, and the quick dial
key still works. A web page on an arrow hasn't been tried. The arrow keys on
the home screen take the same actions as the quick dial key, saved in
`homekey.action.{up,down,left,right}`.

- One more exact-match edit: the Launcher's `MainView.onKeyDown` calls
  `window.__homeKey(event)` (also in `media/helpkey.js`) before its stock
  code. `true` skips the stock code. That includes the press timers, so the
  stock keyup action (Up = flashlight) doesn't run either.
- Key repeat, and a second press of the same arrow within 250 ms (contact
  bounce), do nothing.
- `default`, a missing setting or an invalid value runs the stock action.
- Two actions only the arrows have: `sidemenu` (the stock Left action, opens
  only if the side menu has apps) and `quicksettings`.
- Quick settings isn't part of the Launcher. The System app
  (`js/homescreen_handler.js`) opens it on ArrowDown whenever the home screen
  is showing, even though the stock Launcher calls `preventDefault()` on that
  key. So the System app is patched too (`media/homekey_system.js`): an arrow
  set to `quicksettings` counts as ArrowDown there, and ArrowDown set to
  anything else but `default` is ignored. Without the System patch, Down
  should still open quick settings on top of its new action. The System part,
  `sidemenu` and `quicksettings` were tested on a spare 2780 (2026-12-19) and
  work: a remapped Down no longer opens quick settings.
- The Launcher's own ArrowDown code opens the `kaios-cards` app, which isn't
  installed on the 2780.
- The stock Launcher has its own remap settings,
  `home.customization.keypress` and `home.customization.longpress` (lists of
  `{key, type, url}`). Not used here: they only open installed apps, are read
  only when the Launcher starts, and a value that isn't a list throws in the
  key handler, so the home screen keys stop working.

## Side menu apps

Built 2026-12-19 and tested on a spare 2780: five custom apps show up after a
reboot. Config page only, no patch.

- The stock Launcher reads `home.customization.sidemenu` (a list of
  `{name, manifestUrl}`) once, when it starts. Changes need a reboot. Unset
  means its own list: Contacts, Maps, Search, YouTube, Settings.
- An app that isn't installed is replaced by the entry at the same position in
  a second built-in list (KaiStore, Browser, Search, KaiNews, KaiWeather).
- **Keep it at exactly 5.** `generateItems` reads
  `secondCarouselApps[slot].manifestUrl` for every installed app, and that list
  has 5 entries, so a 6th app throws and the side menu ends up empty. The icon
  layout is also made for about 5.
- Pinned web pages would work (their address is their `manifestUrl`), but the
  config page doesn't offer them: `helpkey.apps` lists apps only.

## Home screen folders (not built)

Looked at 2026-12-22, code only (BLU Launcher; the Nokia's and the Iris's have
the same code). Nothing tried on a phone yet. Looks doable from the config
page with no patch, like the side menu.

- The built-in folders (Utilities, Games, the BLU's carrier folder) are
  hard-coded in `dist/app.bundle.js`, one list per model
  (`defaultFolderAppByU…`). Each has a name, 56 and 112 px icons packaged in
  the Launcher (`style/images/folder_utilities_56.png` …) and its apps by
  manifest URL. The home screen has no way to create a folder or move an app
  into one.
- Extra folders come from the system setting `home.customization.rules`, a
  list of rules (meant for carrier and KaiOS customization). The Launcher
  reads it at start and observes it, so a change applies right away. Empty or
  unset = no custom folders. The only rule type is `show-folder`, and the
  required fields are `type`, `params`, `params.folder` and its `name`,
  `enabled`, `manifest` and `items`:

  ```
  [{ "type": "show-folder",
     "params": { "folder": {
       "name": "Tools", "enabled": true,
       "manifest": { "icons": { "56": "…", "112": "…" } },
       "items": [ { "name": "Calculator",
                    "manifestUrl": "http://calculator.localhost/manifest.webmanifest" } ] } } }]
  ```

  An invalid rule throws and the whole list is ignored (`console.error`).
- To build: a Folders section on `config.html` writing the setting through
  `helpkey_config.js`, like the side menu (pick a name, then apps from
  `helpkey.apps`).
- Unknown until tried:
  - Icons: the built-in paths are relative to the Launcher
    (`../../style/images/…`), so a custom folder can probably reuse those;
    an icon of our own might work as a full URL or a `data:` URL.
  - Whether the config page may write this setting (it writes the other
    `home.customization.*` settings fine).
  - Whether apps in a custom folder are also taken off the main grid, as the
    built-in folders' apps are.
  - Whether KaiOS or the carrier ever push their own rules into this setting,
    which would replace ours.

## BLU B300V

Built and deployed 2026-12-19 (`make launcher DEVICE=blu-b300v`). Uses
`media/helpkey.js` as is, plus `media/helpkey_blu.js`.

- Gecko reports the key as `Camera`, and 3 presses are written to
  `quickdialmode.camera.keypress`. The other patterns use the same setting and
  values as the Nokia. Seen in the log with real presses.
- 1 press, 2 presses and long press are handled by the **System app**, not the
  Launcher, and only when SOS is on. `helpkey_blu.js` watches the setting from
  the Launcher and does nothing when SOS is on (1 press included, unlike the
  Nokia) or not read yet. The stock SOS code always runs.
- Stock adds one more 3-press watcher each time the key is pressed, so one
  triple press requested the quick dial dialog 9 times. Our build adds it once,
  and `__helpKeyTriple()` runs the action once per triple press.
- No flashlight LED. "Flashlight" lights the outside screen instead (config
  page label "Outside screen light on/off"): `media/helpkey_blu.js` supplies
  `window.__flashlight`, which writes a new value to the setting
  `extlight.toggle`, and the System build's outside page toggles the light
  (BLU-B300V.md, "The outside screen as a light").
- Home screen arrows, stock: Up opens `myportal.tracfone.com`, Right opens
  Contacts, Left opens the side menu, Down opens quick settings (System app).
- What the config page shows per phone (stock labels, side menu list, the
  flashlight choice) is in `devices/<device>/keyboard/js/device_info.js`.
- The BLU's own side menu: WhatsApp, Facebook, YouTube, Maps, Assistant.
  Missing apps are replaced by KaiStore, Browser, KaiWeather, KaiNews, Search
  (by position).

## Iris Flip

Built 2026-12-20 (`make launcher DEVICE=iris-flip`) and deployed the same day.

- The phone has no side key, so `media/helpkey.js` only handles the
  arrows there and publishes the app list. `sideKey: false` in `device_info.js`
  hides the "Quick dial key" section.
- Arrows, stock: Up opens quick settings (System app), Down opens Messages, Left
  opens the side menu, Right opens Contacts. `media/homekey_up.js` tells
  `media/homekey_system.js` that Up is the stock arrow.
- Holding OK for 1.5 s opened the assistant. Our build runs the setting
  `homekey.action.ok` instead (config page, "Hold OK"): an app, a web page or the
  side menu. Default does nothing.
- No flashlight action, for the same reason as on the BLU.
- The stock side menu: WhatsApp, Facebook, Assistant, Maps, Search. Missing apps
  are replaced by KaiStore, Browser, YouTube, KaiNews, KaiWeather (by position).
- Heart key: Gecko reports it as `Favorites`, and the **System app**
  (`js/hardware_buttons.js`) opens the favorite contacts with it from any app.
  `media/favkey_system.js` runs the setting `favkey.action.press` instead: an app,
  a web page, the flashlight (tried, works), a screenshot or nothing. Config page, "Heart key". During a call
  a screenshot and the flashlight still work (`window.__favKeyAnywhere`, before
  stock's call check); an app or page doesn't open, as in stock.
