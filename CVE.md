# KaiOS CVEs on the Nokia 2780 (review, fix not built yet)

All 10 published KaiOS CVEs, checked against this phone (KaiOS 3.1,
Gecko 84, build `QKQ1.200623.002`) on 2026-12-19. One is open and fixable
here: CVE-2023-27108, the call log leak. The plan for it is at the end.

## Summary

| CVE | CVSS | Affects | On this phone | Fixable here |
|---|---|---|---|---|
| CVE-2023-27108 | 5.3 | 3.0, 3.1 | Vulnerable | Yes (Communications manifest) |
| CVE-2023-33293 | 5.3 | 3.0, 3.1 | Vulnerable | No (api-daemon binary) |
| CVE-2023-33294 | 9.8 | 3.0 before 3.1 | Not present | Nothing to do |
| CVE-2019-7386 | 6.5 | 2.5 (Gecko 48) | Doesn't apply | — |
| CVE-2019-14756 | 6.1 | 1.0–2.5.1, Email | Doesn't apply | — |
| CVE-2019-14757 | 6.1 | 2.5–2.5.1, Contacts | Doesn't apply | — |
| CVE-2019-14758 | 6.1 | 2.5–2.5.1, File Manager | Doesn't apply | — |
| CVE-2019-14759 | 4.4 | 1.0–2.5.1, Radio | Doesn't apply | — |
| CVE-2019-14760 | 4.4 | 2.5, Recorder | Doesn't apply | — |
| CVE-2019-14761 | 4.4 | 2.5, Note | Doesn't apply | — |

The list is the OpenCVE listing for vendor `kaiostech`, product `kaios` (10
results). The 3.x write-ups are by Tom Barrasso on `kaios.dev`.

Not covered by any of these: the browser engine is Gecko 84 (December 2020),
so years of published Firefox security bugs apply to the KaiOS browser. That
code is compiled into Gecko and can't be patched from here. The practical
defense is not browsing untrusted sites on the phone.

## CVE-2023-27108: call log leak (open, fixable)

The Communications app (the Call Log; `/system/b2g/webapps/communications/`)
gives the full call log to any app or any web page in the browser.

- `manifest.webmanifest` declares the Web Activity `getCallLogList`
  (filter `type: calllog/tel`, `returnValue: true`) with no `allowedOrigins`.
- `serviceWorker.js` handles it in `onsystemmessage`: when
  `handler.source.name === 'getCallLogList'` it runs `db.getAllData()` and
  `postResult(list)`: every entry, phone numbers and timestamps, to any
  caller. No origin or permission check anywhere.
- An attacker page needs one call:
  `new WebActivity("getCallLogList", { type: ["calllog/tel"] }).start()`.
  No prompt, no user interaction.

Checked in `vendor/stock/communications/` (the phone's zip, SHA-256 in
`vendor/stock/communications/SHA256SUMS.txt`).

## CVE-2023-33293: installed-app list (open, not fixable)

api-daemon (`/system/kaios/api-daemon`, listening on `127.0.0.1:80`) serves
every app at `<app>.localhost`. Tested over `adb forward` with
`Origin: https://evil.example`:

- `GET /manifest.webmanifest` on `communications.localhost`,
  `launcher.localhost` and `keyboard.localhost`: `200` with
  `access-control-allow-origin: *`. Any web page can read the manifest
  (name, version).
- A missing app (`doesnotexist123.localhost`): `404`, also with
  `access-control-allow-origin: *`. A page can test app names one by one.
- `OPTIONS` preflight: `200`, `access-control-allow-methods:
  GET,OPTIONS,PUT,DELETE,POST,HEAD,PATCH`, `access-control-allow-origin: *`.
  So pages can probably read any app's static files too, not only manifests
  (only manifests were tested). That is app code, not user data:
  localStorage and IndexedDB stay per-origin.

What leaks: a fingerprint of the installed apps, including that this phone
runs a custom keyboard and patched apps. The fix (check `Origin` in
api-daemon) has to be made in the binary, which we can't change.

## CVE-2023-33294: root shell on port 2929 (not present)

KaiOS 3.0 shipped `/system/bin/tctweb_server`, which ran any shell command
as root for any web page. On this phone:

- `/system/bin/tctweb_server` does not exist.
- The only listening TCP socket (`/proc/net/tcp` and `tcp6`) is
  `127.0.0.1:80` (api-daemon). Nothing answers on 2929.

## The 2019 CVEs (don't apply)

CVE-2019-7386 is a Gecko 48 crash (KaiOS 2.5 on the Nokia 8810); this phone
runs Gecko 84. CVE-2019-14756 to -14761 are HTML/JS injection in the KaiOS
1.0–2.5 Email, Contacts, File Manager, Radio, Recorder and Note apps. 3.1
ships rewritten apps. The same kind of bug could exist in them, but finding
out would take a separate audit; these CVEs don't cover 3.1.

## Plan for CVE-2023-27108

### The fix

Add `allowedOrigins` to `getCallLogList` in the Communications manifest:

```json
"getCallLogList": {
  "filters": { "type": { "required": true, "value": ["calllog/tel"] } },
  "returnValue": true,
  "allowedOrigins": ["http://system.localhost"]
}
```

- The only stock caller is the System app's Bluetooth phonebook
  (`js/pbmap/phonebook.js`, used by car kits for the call log), origin
  `http://system.localhost`. That keeps car kits working.
- This Gecko enforces the field: `modules/ActivitiesServiceFilter.jsm` in
  `omni.ja` matches the caller's origin against `allowedOrigins`. The stock
  Launcher already uses it (`get-app`, allowed only for
  `http://kaios-voiceassistant.localhost`).
- Leave `pick` alone: it opens the Call Log UI and returns only the entry the
  user picks.
- Optional second layer: check the caller in `serviceWorker.js` too. First
  confirm the activity request handler exposes the caller's origin.

### Build and deploy

Same vroot swap as Gallery and Video (see OTHER_APPS.md):

- Add a `communications` entry to `tools/build_media_apps.py` with the
  manifest edit as an exact-match edit, plus deploy and rollback endpoints
  and log tags like the other apps (two unused letters).
- Before deploying, compare the phone's
  `/system/b2g/webapps/communications/application.zip` SHA-256 with
  `vendor/stock/communications/SHA256SUMS.txt`. A different firmware means
  rebuilding from that phone.

### Test first, then verify the fix

1. A test page served from `tools/serve.py` that calls `getCallLogList` and
   shows how many entries came back (on screen, not in the log: the browser's
   console doesn't reach logcat). On the stock app it should return the call
   log, which proves the leak on this phone.
2. Deploy the patched app, reboot, run the page again: the activity should
   now fail or find no handler.
3. Check the call log still opens, `pick` still works (e.g. from Messages),
   and, if a car kit is handy, Bluetooth phonebook sync still gets calls.

### Unknowns

- KaiOS may record an app's activities at install time. If so, the changed
  manifest in the swapped zip won't take effect after a reboot, and step 2
  will still return the call log. Then look at how the apps registry reads
  activities, or fall back to the `serviceWorker.js` check.
- Communications holds the Call Log, so a broken build loses call history
  access until rollback. Test on a spare phone first, like the System app.
