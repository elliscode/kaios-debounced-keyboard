# Setup — one new phone at a time

Written for the Nokia 2780. The Nokia 2760 Flip, the BLU B300V and the Iris
Flip use the same steps with their own letter in front of every address: `n`
Nokia 2780, `m` Nokia 2760, `b` BLU, `i` Iris. The normal install is the
phone's **full deploy**, `/n1` (`/m1`, `/b1`, `/i1`), which installs every app built for that phone. Each phone's apps are
built from its own stock apps: never mix one phone's builds with another's
(the deploy refuses if the phone's model doesn't match).

This is the exact path that works. The two non-obvious rules:

1. A fresh phone has **no ADB**. Enable it first with JScalated, then do a **full
   power-off/on**.
2. The deploy only works from the System page **after JScalated's loader has
   run**. That loader must be redone after every reboot.

## 0. Prerequisites

- Nokia 2780, Nokia 2760 Flip, BLU B300V or Iris Flip (KaiOS 3.1), USB **data** cable.
- Mac with Python 3 and `adb` (`zip` and `shasum` ship with macOS).
- This repo:
  ```sh
  git clone https://github.com/elliscode/kaios3-enhancements.git
  cd kaios3-enhancements
  ```
  The ready-to-deploy build is committed under `build/`, so a first deploy
  needs no build step.
- Optional: Node.js, only to run the tests (`make test`).
- JScalated shared ADB key, from the official JScalated site (search for it
  yourself; see the README). Its private half is public — use USB only, never
  wireless ADB.

On the phone: **Settings → Storage → USB storage** (so adbd is visible).

## 1. Enable ADB on the phone (once per phone)

1. Plug in USB and enable USB storage on the phone.
2. Open **jscalated.netlify.app** → press **Load JScalated**.
3. On the blank System page (`system.localhost/proxy.html`), enter these two
   lines **in order**:
   ```
   javascript:document.createElement('script')
   javascript:document.write(name)
   ```
4. The JScalated panel appears. Press **Enable ADB**.
   - Leave “Enable wireless ADB on port 5555” **off**.
   - Wait until the log box reports the XPI/profile and request staged.
5. **Turn the whole phone off and on.** A browser reload is not a reboot. The
   XPI installs the matching ADB key and enables the service on boot.
6. On the Mac, keep the key somewhere durable (not in the repo):
   ```sh
   mkdir -p ~/.config/kaios
   unzip -o jscalated-adb-key.zip -d ~/.config/kaios   # adbkey + adbkey.pub
   chmod 600 ~/.config/kaios/adbkey
   ADB_VENDOR_KEYS=~/.config/kaios/adbkey adb devices
   ```
   Expect `<serial>  device`. If it says `unauthorized`, toggle USB storage /
   replug and redo step 1. If nothing appears, check the cable is a data cable.

## 2. Start the server and tunnel

From the repo folder:

```sh
python3 tools/serve.py        # or: make serve
```

Leave it running.

Second terminal, with the same key:

```sh
ADB_VENDOR_KEYS=~/.config/kaios/adbkey adb -s <serial> reverse tcp:8088 tcp:8088
# all connected phones at once:
ADB_VENDOR_KEYS=~/.config/kaios/adbkey tools/reverse-all.sh
```

Verify from the phone side:

```sh
ADB_VENDOR_KEYS=~/.config/kaios/adbkey adb -s <serial> shell \
  'curl -s -o /dev/null -w "%{http_code}\n" http://127.0.0.1:8088/n1'
```

It must print `200`.

`adb reverse` is lost whenever the phone reboots or is replugged: run
`reverse-all.sh` again each time.

## 3. Load the privileged System page (again, after the reboot)

1. jscalated.netlify.app → **Load JScalated**.
2. On the blank System page, the two lines:
   ```
   javascript:document.createElement('script')
   javascript:document.write(name)
   ```
3. Wait for the JScalated panel.

> This is required. The package is written as the System process, and that only
> works from this page after JScalated's loader has run. A direct visit to
> `proxy.html` is not equivalent.

## 4. Deploy

**Build first (once per phone).** The keyboard and the Clock are already built
in `build/`. The other apps (Gallery, Video, Launcher, System, and on the BLU
Contacts and Settings) are built from the phone's own stock apps, which
aren't in the repo. With the phone connected:

```sh
make pull-stock && tools/pull_stock.sh launcher clock callscreen
python3 tools/build_media_apps.py gallery video launcher system clock callscreen    # Nokia
python3 tools/build_media_apps.py --device blu-b300v gallery video launcher system clock contact settings callscreen
python3 tools/build_media_apps.py --device iris-flip gallery video launcher system clock callscreen
python3 tools/build_media_apps.py --device nokia-2760 gallery video launcher system clock callscreen
```

Skip this and the deploy installs just the keyboard and the Clock: it leaves
out any app that isn't built.

**The System app:** a patched System app that doesn't start means a factory
reset. Before the first deploy that includes it, compare the phone's
`adb shell sha256sum /system/b2g/webapps/system/application.zip` with
`vendor/<phone>/system/SHA256SUMS.txt` (`vendor/stock/` for the Nokia 2780). A
different hash means different firmware: rebuild from that phone.

**Deploy.** Still on the System page, with a number you haven't used before:

```
javascript:import('http://127.0.0.1:8088/n1')
```

(`/m1` on the Nokia 2760, `/b1` on the BLU, `/i1` on the Iris.) It runs that phone's deploys one after
another, keyboard first and System last, and skips any app the phone already
has in exactly this build. Watch:

- Mac server: `/n1 -> full deploy for Nokia 2780`.
- phone log: `adb logcat | grep alldeploy`. The last line,
  `[alldeploy] DONE: …`, lists each app as `deployed`, `up to date` or
  `failed`. Each app's own line (`kbdeploy`, `gdeploy`, `adeploy`, …) has the
  details.

If nothing happens, the loader in step 3 was not active, or `adb reverse` was
dropped. Redo `reverse-all.sh` and step 3.

**One app only:** every app also has its own address (`/nd` keyboard, `/ns`
System, …; list in OTHER_APPS.md), for installing or rolling back just that
one.

## 5. Reboot and verify

Power off/on. Then re-run the tunnel (the reboot dropped it):

```sh
ADB_VENDOR_KEYS=~/.config/kaios/adbkey tools/reverse-all.sh
```

- Open **Messages** → new message. The suggestion bar must be **soft pink**
  (stock is gray).
- Open `http://keyboard.localhost/config.html`.
  - Default same-key cooldown is **125 ms** (gap rules off), Select
    cooldown **500 ms**.
  - Press **100 ms cooldown** (or **1 s cooldown**) → **Save**.
  - Type `666666` fast, then `64646`. Same-key repeats are limited;
    alternating keys are untouched.
- Predictive (T9) mode: press `4` → **I** is the first word. Type `headed`,
  space, then `4663` → **home**.
- Select: in Messages, type a word in predictive mode and press Select once.
  The word is committed and nothing is sent. Wait ~0.5 s and press Select again
  to send.
- Optional: enable **Show JS marker** → Save. The candidate bar gets a left
  edge: green = JS active + the current mode's cooldown > 0, yellow = JS
  active + cooldown 0, no edge = JS not active. Turn it off afterwards.

## 6. Multiple phones

Each phone is independent; the Mac server/build is shared.

1. Do step 1 on each fresh phone (ADB enable + full reboot).
2. Plug in the phones and run
   `ADB_VENDOR_KEYS=~/.config/kaios/adbkey tools/reverse-all.sh`.
3. Do steps 3–5 one phone at a time (unplug the others if that helps).
4. Configure each phone on its own `config.html`; config is per phone.

If you serve multiple phones on different ports, use `--port 8089` and the URL
`http://127.0.0.1:8089/n1` (or `/b1`, `/i1`) for that phone's tunnel.

## Rollback

The stock keyboard symlink is preserved as `keyboard.stock` (first deploy).
Later deploys delete the build they replace, so no old copies pile up.
`/system` is never modified.

Phones deployed before this change may still have old copies
(`<app>.previous-<time>`, `<app>.ours-<time>`). To delete them for every app,
keeping each original:

```
javascript:import('http://127.0.0.1:8088/bx1')
```

(`/nx1` Nokia, `/ix1` Iris; log tag `[cleanup]`, no reboot needed).

After JScalated's loader (step 3), run:

```
javascript:import('http://127.0.0.1:8088/nr')
```

Reboot. Log tag: `[kbrecover]`.

A factory reset also removes the install, if you ever want a clean slate.
Every app goes back to stock, and the keyboard settings, prediction rules,
key actions and voice login go back to their defaults. To reinstall, start
again from "Enable ADB" (tried on a Nokia 2780, 2026-12-25).

## Changing settings later

No redeploy. Open `http://keyboard.localhost/config.html`, change values, Save.
They live in the keyboard origin's `localStorage` and apply within ~1 second.

Prediction rules are on the same page, under **Prediction rules** (format in
README.md). Edit them there,
or load a file:

1. Edit `profiles/predict.json` on the Mac.
2. Make sure `tools/serve.py` is running and `reverse-all.sh` has been run
   since the phone's last reboot.
3. On the config page press **Load** (URL
   `http://127.0.0.1:8088/profiles/predict.json`), check the summary, then
   **Save**.

## Changing the code (rebuild and redeploy)

Only needed if you edit files under `app/`, `devices/` or `media/`.

1. `make test` (optional, needs Node).
2. `make build` for the keyboard. For each device this rebuilds
   `build/<device>/application.zip`, `deploy_selfcontained.js` and
   `SHA256SUMS.txt`. For one device: `make build DEVICE=blu-b300v`. For the
   other apps, their build line from step 4.
3. Restart nothing: `serve.py` reads the file on every request.
4. On the phone, do step 3 (JScalated loader), then run the full deploy with a
   **number you haven't used before**, so the phone can't reuse a cached copy:
   ```
   javascript:import('http://127.0.0.1:8088/n2')
   ```
   (`/n3`, `/n4`, … next time). Only the apps that changed go over; check
   the `[alldeploy] DONE` line.
5. Reboot, then re-run `reverse-all.sh`.
6. Open `http://keyboard.localhost/config.html` → **Refresh keyboard files**,
   then reboot once more. The keyboard otherwise can keep running the old
   files from the phone's cache.

Settings and prediction rules saved on the phone survive a redeploy.

## Troubleshooting

- **No `adb devices` entry:** USB storage mode, data cable, or step 1/reboot not
  done. `unauthorized` means the JScalated key is not installed yet.
- **Nothing after the import:** step 3 loader not active. Redo it on the same tab.
- **Import seems cached:** use a new number (`/n2`, `/n3`, …; keyboard rollback `/nr2`).
- **Port 8088 busy:** `pkill -f tools/serve.py` or use `--port 8089` and update
  the URL. If the Mac firewall prompts, allow Python.
- **No pink bar after reboot:** deploy didn't land; check `[kbdeploy]` and repeat
  steps 3–5. If the keyboard is missing, run `/nr` and reboot.
- **Bar is the old bright pink, or a change you made doesn't show:** the phone
  got an older build. Check `make build` ran, then run the full deploy with a
  fresh number (`/nN`) and reboot.
- **Check what actually loaded:** after a reboot, open any text field and run
  `adb logcat -d | grep "debounce] boot"`. `index.html is current` is normal.
  `index.html is a stale cached copy` means the phone reused an old cached
  keyboard page; `debounce.js` then loads the new parts itself, so it still
  works. Changes made only in `index.html` won't show until that cache
  clears, so put new behavior in the JS files.
- **Load from URL fails (network/CORS):** for `127.0.0.1:8088`, `serve.py`
  isn't running, or the tunnel was lost on reboot or unplug. Re-run
  `reverse-all.sh`. For an `https://…` address (the default is the repo's
  file on GitHub), the phone doesn't need to be plugged in. Check the error text names the URL you meant (the box
  remembers the last URL), and that the phone runs a build with the
  cache-busting Load (error starts "Load failed after 3 tries"). See
  NOTES.md → Loading rules over the network.
- **`/nN` does nothing and there's no `[alldeploy]` line:** `adb reverse` was
  dropped (unplugging the phone does this too). Check `adb reverse --list`,
  run `reverse-all.sh`, deploy with a new number.
- **`[kbdeploy]` lines are missing from `adb logcat -d`:** the phone's log
  buffer is only 64 KiB and the debounce debug log fills it in minutes. Watch
  live (`adb logcat | grep kbdeploy`) while deploying, or turn off **Debug
  console log** on the config page.
- **Which build is running?** `DEPLOY OK` means it's on disk; it runs after a
  reboot. `payload zip=<bytes>` in the log should match
  `ls -l build/<device>/application.zip`, and `build device=` names the device.
