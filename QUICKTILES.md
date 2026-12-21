# Quick settings tiles (plan, not built yet)

Pressing Down on the home screen opens the quick settings panel: six tiles and
a volume bar. The plan: let each of the six tiles be a stock toggle, an
installed app or a web page, picked on the keyboard config page. App tiles
show the app's own icon.

Written 2026-12-19 from reading the stock code. Nothing here has been tried on
a phone. Things to check first are under "Open questions".

## How the panel works now

It's part of the **System app**, in `dist/app.bundle.js` (minified React). Its
name in the code is `InstantSettings`.

- `js/homescreen_handler.js` opens it (`InstantSettings:open`). Our patch
  (`media/homekey_system.js`) already decides which arrow does that.
- `InstantSettingsStore` (`Ft` in the bundle) holds the tiles.
  `getSettingsInArray()` returns a list of tile configs, sorted by `order`.
- `InstantSettings` (`Ht`) draws them and handles the keys. It calls
  `getSettingsInArray()` again each time the panel opens.

Stock tiles, in screen order (3 per row):

| Slot | `name` | Tile |
|---|---|---|
| 1 | `flashlight` | Flashlight |
| 2 | `brightness` | Brightness |
| 3 | `airplane-mode` | Airplane mode |
| 4 | `wifi` | Wi-Fi |
| 5 | `network` | Mobile data |
| 6 | `bluetooth` | Bluetooth |
| 7 | `volume` | Volume bar (full width) |

A tile config looks like this:

```js
{
  name: "camera",            // also the React key, so it must be unique
  icon: { init: "camera" },  // a name in KaiOS's icon font; `inactive` = off state
  title: "camera",           // translation key
  isShortcut: true,          // drawn white instead of dimmed
  order: { portrait: 5, landscape: 5 },
  clickType: "launch",       // "launch" closes the panel after the click
  click: () => { ... }
}
```

The store also has spare tiles for Camera, Calculator and Settings
(`fallbacks`). They only appear when one of the seven stock tiles is missing
from the list, which doesn't happen on this phone.

## Limits to keep

- **Exactly 7 tiles, volume last.** The arrow key handling assumes it: the grid
  math has 7 as its default, and the last index is treated as the bottom row.
- **Don't touch the volume tile.** It has its own drawing and key code.
- **Each tile once.** `name` is the React key.
- A carrier setting can hide the Wi-Fi, Bluetooth or mobile data tile
  (`config.hidden`). Pass the stock config objects through unchanged so that
  still works.

## Settings

Six system settings, `quicktiles.slot1` to `quicktiles.slot6`:

| Value | Tile |
|---|---|
| `default` | The stock tile for that slot |
| `flashlight`, `brightness`, `airplane-mode`, `wifi`, `network`, `bluetooth` | That stock tile |
| `app:<manifest URL>` | Opens the app, with its icon and name |
| `app:<web page address>` | Opens the page in the browser |

Same rules as `homekey.action.*`: anything else counts as `default`. If the
result has a duplicate, use the stock list for all six.

## The patch

### 1. `media/quicktiles.js`

Prepended to the System app's `dist/app.bundle.js`. It defines
`window.__quickTiles(list)`: takes the stock sorted list and returns the list
to show.

- Watch the six settings with `SettingsObserver.observe(name, "default", cb,
  false)`, as `media/homekey_system.js` does.
- Return the stock list unchanged if every slot is `default`, if the list isn't
  7 long or doesn't end with `volume`, or on any error. The first call happens
  while the bundle is loading, before the settings are read, so it gets the
  stock list.
- Stock tile in another slot: reuse the same config object. Its on/off state
  keeps updating, because the modules change that object in place.
- App tile: build a config with `name: "qt-slot<n>"`, `icon: {}`, `iconUrl`,
  `title`, `isShortcut: true`, `clickType: "launch"` and `click`.
  - Look the app up with `applications.getByManifestURL(url)` when the panel
    opens. If it's null (uninstalled), use a stock tile that isn't already
    shown.
  - `title` can be the plain app name. The bundle's translate helper returns
    the text itself when there's no translation for it.
  - `applications.getSuitableIconSrc` in `js/applications.js` picks an icon
    from a manifest. Check its arguments and whether it returns a full URL.

### 2. Edits in `dist/app.bundle.js`

Each anchor was checked: it matches once in the stock bundle.

The tile list, in `getSettingsInArray()`. Replace

```
e.map(e=>e.config).sort(this.sortSettings)
```

with

```
(e=>window.__quickTiles?window.__quickTiles(e):e)(e.map(e=>e.config).sort(this.sortSettings))
```

The picture, in the tile drawing code. Replace

```
"data-icon":e.icon.init,"data-inactived-icon":e.icon.inactive}
```

with

```
"data-icon":e.icon.init,"data-inactived-icon":e.icon.inactive,style:e.iconUrl?{background:`url("${e.iconUrl}") center/4.4rem no-repeat`}:void 0}
```

Stock tiles have no `iconUrl`, so they look the same as now. The focus style
sets its own background color, and this inline style may hide it. Check that
the selected tile is still easy to see.

### 3. Opening an app or page

**Don't copy the stock `launchApp()`.** It calls `AppsManager.launch()`, and
there is no `launch` in the shared `js/session/apps_manager/apps_manager.js`.
The spare tiles that use it never show here, so it may simply be broken.

Other parts of the System app open things with an event:

```js
// Web page (same as js/browser.js)
window.dispatchEvent(new CustomEvent("webapps-launch", {
  detail: { url: address, manifestUrl: "" }
}));

// App (same as js/embedding.js, which works out the full start URL first)
window.dispatchEvent(new CustomEvent("webapps-launch", {
  detail: { timestamp: Date.now(), url: startUrl, manifestUrl: manifestUrl }
}));
```

A manifest URL ends in `manifest.webmanifest`. Use that to tell an app from a
web page.

### 4. Config page

A **Quick settings tiles** section in `app/config.html` and
`app/js/helpkey_config.js`, with six dropdowns:

- Choices: the six stock tiles, the apps in `helpkey.apps`, and "Other app or
  web page (enter address)".
- Don't save if the same tile is in two slots.
- A "Stock tiles" button that sets all six back to `default`.
- A hint that it needs the patched System app (`/nsN`), and that changes show
  the next time the panel opens.

`helpkey.apps` is written by the patched Launcher, so the app list needs that
too.

### 5. Build

Add the prepend and the two edits to the `system` entry in
`tools/build_media_apps.py`. That entry already has edits to
`dist/app.bundle.js` (Notices soft keys), so check they all still apply.

## Custom pictures (later, if wanted)

App icons come from the app. Your own pictures would have to be stored
somewhere the System app can load them. Simplest: put image files in the System
package at build time and offer them by name. Changing one then means a new
System deploy. Another symbol from KaiOS's icon font is easier: only a name is
needed (`icon: { init: "<name>" }`).

## Open questions

Check these on the spare phone before building the whole thing:

1. Does the `webapps-launch` event open an app and a web page from the panel,
   and does the panel close properly?
2. Does Back from that app or page return to the home screen?
3. Do app icons load in the System page, for both built-in and installed apps?
4. Do the icons look right at tile size, next to the stock symbols?

## Tests

Node test of `media/quicktiles.js` with stubbed `SettingsObserver`,
`applications` and `dispatchEvent`:

- all `default`, unreadable settings, or an error: the same list comes back;
- reordered stock tiles: same objects, new order, volume last;
- app and web page tiles send the right event;
- an uninstalled app and duplicates are handled as described above;
- always 7 tiles with unique names.

Add the new section to `tools/test_helpkey_config.mjs`, and run
`node --check` on the patched bundle (the build does this).

On the phone: with everything on `default`, the panel looks and works like
stock. Then move two toggles, add an app and a web page, and try every tile
and every arrow direction, including onto and off the volume bar.

## Deploy and risk

- Deploy the keyboard (`/ndN`, config page) and the System app (`/nsN`), then
  reboot. The Launcher doesn't change.
- **A System app that doesn't start means a factory reset**: the rollback
  (`/ntN`) runs on the System page. This patch is in the System app's main
  bundle, so a load-time error there is worse than one in
  `js/homescreen_handler.js`. Wrap everything in `try`/`catch`.
- Spare phone first. Compare its `/system/b2g/webapps/system/application.zip`
  SHA-256 with `vendor/stock/system/SHA256SUMS.txt` before deploying.
- A toggle you remove from the panel is still in the Settings app.
