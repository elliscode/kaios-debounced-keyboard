# Hidden features (plan, not done)

KaiOS hides a lot: features that exist in the stock apps but sit in no menu
you'd stumble on, or show up only in certain states. The idea: read through
the stock apps we've pulled, list what's there, and turn it into a cheat
sheet, maybe an infographic. Only list what can be pointed to in the code (or
was tried on a phone); mark which phones have each one.

## Found so far

| Feature | How | Phones | Source |
| --- | --- | --- | --- |
| Screenshot | Hold `*` and press `#` (or the other way round), in any app. Saves a PNG to `DCIM/screenshots/` and shows a notice. During a call it also sends both keys as loud tones to the other person | BLU (tried), likely all | System app, `js/hardware_buttons.js` (`screeshotProcess`), `js/screenshot.js` |
| Read texts during a call | Options → Messages on a connected call opens the conversation list on top of the call; Back returns to it | BLU (tried), Nokia (in the code; refuses while the call screen is locked) | Call screen `js/call_screen_menu.js`, `CallScreen.launchMessages` (`latest-message` activity) |
| Message sent sound on/off | Setting `message.sent-sound.enabled`, read by Messages but taken out of Settings | all | Now on the config page |
| Browser start page | Setting `browser.homepage.url`, read by the System app at startup | all | Now on the config page |
| SIM lock status | Dial `#83865625#` | BLU (TracFone) | BLU-B300V.md, "SIM lock" (lists the codes never to dial) |

## Where to look

Stock packages are in `vendor/stock/` (Nokia), `vendor/blu-b300v/` and
`vendor/iris-flip/` (`tools/pull_stock.sh <app>` for one that's missing).

- **Key combinations and long presses:** System app `js/hardware_buttons.js`
  (every key state), each app's `keydown` handlers, the Launcher's
  `dist/app.bundle.js`.
- **Menus that change with state:** soft key and Options lists built per state
  (the call screen's `OptionHelper.optionParams.*`, the Launcher, Messages,
  Camera, Gallery). Look for items that appear only during a call, with the
  lid closed, when locked, or with a SIM/SD card.
- **Settings the phone reads but no menu writes:** every
  `SettingsObserver.observe` / `getValue` name across the apps, minus those
  the Settings app writes. Each one left over is a candidate switch (the
  config page can write any of them).
- **Dial codes:** the Launcher's dialer and the System app (`*#`, `#*`, `##`
  patterns, the MMI handler in the call screen). Mark dangerous ones (SIM
  relock, factory reset, modem commands) as "don't".
- **Activities apps answer:** each `manifest.webmanifest`'s `activities`. One
  app can open another app's hidden screen (that's how the call screen opens
  Messages).
- **Per phone:** diff the same app across the three phones; the BLU and Iris
  firmwares add and drop things (the BLU's SOS side key, the Iris's heart key).

## Output ideas

- One cheat sheet per phone, or one sheet with a column per phone.
- An infographic: the phone's keypad drawn, each key and combination labelled
  with what it does, plus a "during a call" panel and a "secret codes" panel
  (with the dangerous ones crossed out).
- Each entry: what it does, how to reach it, which phones, and whether it was
  tried on a phone or only read in the code.
