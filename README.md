# KaiOS 3 Enhancements (Nokia 2780, Nokia 2760 Flip, BLU B300V, Iris Flip)

> This repo is for KaiOS 3. If you have a KaiOS 4 device, please go to the
> `kaios4-enhancements` repo.

Patched versions of the phone's built-in apps, installed without root, without
flashing, and without touching `/system`. Each one is optional and can be
rolled back to stock.

- **Keyboard:** a configurable **same-key debounce/cooldown** (the original
  purpose of this repo), word prediction rules, an emoji search page, saved
  shortcuts and voice typing. The suggestion bar is pink so you can tell the
  patched build is live.
- **Other apps:** fixes and features for the System app (browser included),
  home screen, Gallery, Video and Clock, plus Contacts and Settings on the BLU.
  OTHER_APPS.md lists them.

**Quick start:** SETUP.md · **How/why it works:** NOTES.md ·
**Other apps:** OTHER_APPS.md · **Per phone:** NOKIA-2780.md, NOKIA-2760.md, BLU-B300V.md, IRIS-FLIP.md

## What this repo contains

- `app/` — keyboard source shared by every phone (`js/debounce*.js`,
  `js/predict*.js`, `config.html`, and the stock files that don't differ).
- `devices/<device>/` — the stock files that differ per phone: `nokia-2780`,
  `nokia-2760`, `blu-b300v` and `iris-flip`.
- `build/<device>/application.zip` — signed package (OStore-style signature block).
- `build/<device>/deploy_selfcontained.js` — deploy module with the package embedded, so
  the phone needs no XHR (the System page's CSP blocks it).
- `deploy/fs_recover.js` — rollback to the stock keyboard.
- `tools/` — build, packaging, signing, and the dev server.
- `profiles/100ms-cooldown.json` and `profiles/1s-cooldown.json` — reference
  profiles.
- `profiles/predict.json` — example prediction rules (the built-in defaults).
- `docs/img/` — README diagrams (regenerate with `tools/gen_readme_svgs.py`).

## The ADB key (where it comes from)

We did **not** generate a key. The phone trusts the **JScalated shared ADB
key**, which is installed by JScalated's "Enable ADB" XPI. Download the matching
computer half from the official JScalated site, search yourself.

That bundle contains `adbkey` (private half) and `adbkey.pub` (public half), and
the private half is **intentionally public** — it is a community key, not a
secret. Because of that:

- use **USB ADB only**, never JScalated's wireless ADB option;
- keep the key out of this repo (`.gitignore` blocks `adbkey`, `*.pem`, and
  `jscalated-adb-key*`);
- re-download it if you lose it. It is not recoverable from the phone.

Extract it once to a durable location on the Mac:

```sh
mkdir -p ~/.config/kaios
unzip -o jscalated-adb-key.zip -d ~/.config/kaios
chmod 600 ~/.config/kaios/adbkey
export ADB_VENDOR_KEYS=~/.config/kaios/adbkey   # or put this in ~/.zshrc
```

Every `adb` command in this repo assumes that key at
`~/.config/kaios/adbkey`. The `ADB_VENDOR_KEYS` variable is read when the adb
server starts; `adb reverse` must be re-run whenever a phone is replugged or
rebooted.

## The path for a new phone

A fresh phone has no ADB. First enable it with JScalated, then reboot:

1. USB connect, **Settings → Storage → USB storage**.
2. jscalated.netlify.app → **Load JScalated** → the two lines:
   ```
   javascript:document.createElement('script')
   javascript:document.write(name)
   ```
3. In the panel press **Enable ADB**, then **fully power off/on**.

Then on the Mac, build the other apps for that phone (once; the keyboard and
the Clock are already built in `build/`). The other apps are built from the
phone's own stock apps, which aren't in the repo (KaiOS's code), so the phone
must be connected:

```sh
export ADB_VENDOR_KEYS=~/.config/kaios/adbkey   # JScalated shared key (SETUP.md)
make pull-stock && tools/pull_stock.sh launcher clock callscreen

# Nokia 2780
python3 tools/build_media_apps.py gallery video launcher system clock callscreen
# BLU B300V
python3 tools/build_media_apps.py --device blu-b300v gallery video launcher system clock contact settings callscreen
# Iris Flip
python3 tools/build_media_apps.py --device iris-flip gallery video launcher system clock callscreen
# Nokia 2760 Flip
python3 tools/build_media_apps.py --device nokia-2760 gallery video launcher system clock callscreen
```

Skipping this is fine: the deploy below then installs just the keyboard and
the Clock. Then:

```sh
python3 tools/serve.py
tools/reverse-all.sh
```

And on the phone (the loader must be redone after the reboot):

1. jscalated.netlify.app → **Load JScalated** → the two lines again.
2. Then, with the phone's letter (`n` Nokia 2780, `m` Nokia 2760, `b` BLU,
   `i` Iris) and a number
   you haven't used before:
   ```
   javascript:import('http://127.0.0.1:8088/n1')
   ```
   This is the **full deploy**: every app built for that phone, one after
   another (keyboard first, System last). It skips any app the phone already
   has in exactly this build, so later you just run it again with a new
   number (`/n2`, `/n3`, …) and only what changed goes over.
3. Reboot. Pink suggestion bar = patched keyboard live.

The System app is the one to be careful with: if a patched System app doesn't
start, the way back is a factory reset. The first time, compare the phone's
`/system/b2g/webapps/system/application.zip` SHA-256 with the
`SHA256SUMS.txt` next to the stock copy (OTHER_APPS.md). Each app also has its
own address, for installing or rolling back just that one (OTHER_APPS.md).

Full details: SETUP.md. After editing anything under `app/`, `devices/` or
`media/`, rebuild (`make build`, or the app's build line above) and run the
full deploy again with a new number (SETUP.md → Changing the code).

Tune it at `http://keyboard.localhost/config.html` — no redeploy, survives
reboot. Default is a 125 ms same-key cooldown in every input mode, with the
gap rules off, and a 500 ms Select cooldown; the page also has 100 ms, 1 s and
defaults buttons.

The config page shows one tab at a time: **Typing** (debounce, keyboard
files), **Rules** (prediction rules), **Voice**, **Shortcuts**, **Keys** (quick
dial, home screen keys, heart key, hold OK) and **Phone** (side menu, browser
start page, message sent sound, notification tone). It reopens on the last tab
used; `config.html#rules` (etc.) opens a given one.

## How the settings work

A **bounce** is the key contact chattering and producing a ghost repeat of the
same key: you press 4 once and get "44". Every rule compares a press only with
the previous *kept* press of the **same key**, so typing different keys quickly
is never affected.

Only `0`–`9`, `*`, `#`, Backspace, the arrows and the soft keys are filtered.
Select has its own simpler cooldown (below). Call, End and everything else are
never touched.

The soft keys, and Backspace on an empty field (where it works as Back), get
the cooldown and the hard gap but never the soft window, so a real press is
never delayed. That stops a bounced right soft key from skipping past the
symbols page you wanted, and a bounce on the Backspace that deletes the last
character from leaving the app as Back.

![Gap rules and the same-key cooldown on a 0–120 ms axis](docs/img/rule-windows.svg)

| Setting | Default | What it does |
| --- | --- | --- |
| Enabled | on | Master switch for the whole filter. |
| Hard gap | 0 ms (off) | A press that comes less than this long after you **let go** of the same key is always dropped. |
| Soft gap | 0 ms (off) | Between hard gap and soft gap the press is held back for *Short hold* to decide. |
| Short hold | 0 ms (off) | In the soft window: released within *Short hold* → bounce, dropped. Still held → real, delivered *Short hold* ms late. |
| Cooldown: T9 / Abc / abc / ABC / 123 | 125 ms each | A press that comes less than this long after the last kept **press** of the same key is dropped. One value per input mode. |
| Select cooldown | 500 ms | A second Select within this long after the last one is dropped. `0` turns it off. |
| Show JS marker | off | A 10 px bar left of the suggestion strip: green if the current mode's cooldown is > 0, yellow if it is 0. |
| Debug console log | off | Logs every decision (`[debounce] …`, `[predict] …`) to the console / `adb logcat`. |

**Recommended: cooldown only, 125 ms** (the defaults). On the Nokia 2780 a
120 ms cooldown alone gave 40/40 rapid presses on 3 and 6 with no doubles,
and holding a key about 0.5 s and letting go gave no doubled character
either. The gap settings are still there if your phone needs them.

The multi-tap modes (Abc / abc / ABC) depend on fast repeats of the same key
(2-2-2 = "c"), so keep their cooldown short. 123 and T9 can go higher, since
you rarely need the same key twice in quick succession there.

**Select cooldown.** In predictive mode, the first Select commits the
highlighted word. If that press bounces, the second Select is no longer
committing a word, so it goes to the app, and in Messages that sends the text.
The Select cooldown drops that ghost. To send on purpose, wait at least **0.5 s**
after the Select that picked the word.

### Do they override each other?

No. A press has to pass **both** checks, and the cooldown runs first
(`app/js/debounce.js`). They measure from different moments: the cooldown
counts from when you **press** a key, the gap rules count from when you **let
go**. After a short tap both windows cover the bounce:

![Short tap: the bounce falls in both windows](docs/img/scenario-short-hold.svg)

After a long hold the cooldown has already run out by the time you let go, so
only the gap rules can catch a bounce on release (with the gap rules on; the
defaults have them off, and on the 2780 that didn't produce doubles):

![Long hold: only the hard gap catches the bounce](docs/img/scenario-long-hold.svg)

### Profiles

The **100 ms** and **1 s** buttons (and `profiles/*-cooldown.json`) set hard
gap, soft gap and short hold to 0, like the defaults, and set all five
cooldowns to 100 or 1000 ms. The 1 s profile also blocks fast multi-tap:
2-2-2 → "c" becomes impossible.

## Emoji panel

Press `*` for the symbols panel and the left soft key for emoji. The right soft
key steps through four pages:

1. **Page 1:** stock emoji 1–12.
2. **Page 2:** stock emoji 13–24.
3. **Search:** type with multi-tap (2–9 letters, 0 space, `#` clears,
   Backspace deletes), then pick with the arrows and OK. Down/Up past the
   edge of the grid moves through the results. An empty search lists every
   emoji.
4. **Shortcuts:** up to 12 saved texts. Keys 1–9, `*`, 0, `#` insert the
   whole text at once, or move with the arrows and press OK. The bar above
   the grid shows the full text of the one in focus.

The row above the grid shows your 6 most recent emoji on pages 1 and 2 (press
Up to reach it).

Shortcuts are edited on `config.html` under **Shortcuts**, one per line, and
stored in localStorage `keyboard.shortcuts.v1`. Until you save your own, the
defaults are:

```
javascript:name
javascript:import('http://127.0.0.1:8088/')
javascript:console.log('[ua] ' + navigator.userAgent)
javascript:document.createElement('script')
javascript:document.write(name)
```

- `javascript:name`: the one-line JScalated loader. JScalated keeps its loader
  in `window.name`, and a `javascript:` line that returns text replaces the page
  with it. If the JScalated panel doesn't appear, use the last two lines (the
  two-step loader) instead.
- The dev-server import without the address, so you only type it (`bd1`,
  `n1`, ...).
- The phone's user agent, printed to the log:
  `adb logcat -d | grep -F "[ua]"`.

To get new defaults on a phone that already saved its own list, press **Reset
to defaults** under Shortcuts on `config.html`, then **Save**.

Search covers the 1,805 emoji (Emoji 13.0, no skin-tone variants) that the
phone's Noto Color Emoji font can draw. `app/js/emoji_data.js` is generated by
`tools/gen_emoji_data.py` from Unicode's `emoji-test.txt` 13.0 and the CLDR 38
English names. It loads the first time you open the search page. While you
type there, the debounce filter uses the `abc` cooldown, so multi-tap works
as long as that cooldown is below your tap speed.

## Prediction rules (predictive / T9 mode)

After TouchPal builds its word list, the keyboard puts the words of your rule
at the front, so one of them becomes the default:

- `4` → always **"I"** (instead of "g").
- `4663` → **"good"** after very / so / pretty…, otherwise **"home"** (listed
  first in the rule), then "good".
- `733` → **"pee"** after "had to", **"see"** after "to".

Rules are keyed by the exact digit sequence. Sequences without a rule are not
touched and cost one object lookup per key press.

```json
{
  "enabled": true,
  "rules": {
    "4":    { "first": "I" },
    "9255": { "first": "y'all" },
    "46": {
      "I'm": ["^", "and", "but", "because"],
      "go":  ["to", "let's", "can", "will"]
    },
    "4663": {
      "home": ["headed", "going", "went", "back"],
      "good": ["very", "so", "pretty", "a"]
    },
    "733": {
      "see": ["to", "can't"],
      "pee": ["had to", "gotta go"]
    }
  }
}
```

- `"first"`: always put that word first. It is added even if TouchPal doesn't
  offer it (`9255` → "y'all").
- Any other key is a word, mapped to the previous words that should move it
  ahead. A previous word can be a phrase of up to 3 words (`"had to"`). It
  matches when the words before the cursor end with it. A `.` `!` `?` or new
  line ends a phrase; commas don't.
- A rule's words always show, in the order listed (inserted if TouchPal
  doesn't offer them). Use the editor's arrows to change that order. Words
  whose previous words match jump ahead of them: the longest matching phrase
  first ("had to" beats "to"), then list order. `"first"` beats them all.
  Words TouchPal offers but the rule doesn't list come after.
- `"^"` means *no previous word* (start of message): the start of the field,
  or after `.` `!` `?` or a new line. It must be on its own, not inside a
  phrase.
- Matching ignores case ("I" matches `"i"`), and apostrophes count as part of
  a word ("there's"). Any characters are allowed in a word ("D&D"). Capitals
  in a rule word are kept ("I", "I'm"). An all-lowercase rule word keeps
  TouchPal's casing if TouchPal offers it.
- Arrow keys still scroll through the whole list after a reorder.

The full default set is in `profiles/predict.json`, the only copy:
`make build` puts it into the packaged `js/predict_core.js`. Change the
defaults there, not in the JS.

There are three ways to change the rules the phone uses, all on `config.html` under **Prediction
rules**:

1. **Edit on the phone**: open **Edit JSON** (closed by default), change the
   JSON, **Validate**, **Save**.
2. **Load from URL** via the dev server: run `python3 tools/serve.py` and
   `tools/reverse-all.sh` (`adb reverse tcp:8088 tcp:8088`), then press
   **Load** with `http://127.0.0.1:8088/profiles/predict.json`, and **Save**.
3. **Load from URL** from the repo's own defaults on GitHub (the address the
   box starts with): `https://raw.githubusercontent.com/elliscode/kaios3-enhancements/main/profiles/predict.json`. Press **Load**, then **Save**. GitHub sends
   `Access-Control-Allow-Origin: *` and caches the file for up to 5 minutes
   after a push.
   Any other URL works if it sends `Access-Control-Allow-Origin`, e.g. a gist,
   or the owner's hosted copy at
   `https://keyboard.elliscode.com/rules/predict.json` (edited at
   `https://keyboard.elliscode.com/admin.html`). The page remembers the last
   address you loaded from.

**Load** uses `XMLHttpRequest`, not `fetch()`, on purpose: on KaiOS 3.1
(Gecko 84) `fetch()` GETs from an installed app to CloudFront fail with
`NetworkError`, while XHR to the same URL works. See
the calorie-counter note (`notes/kaios-fetch-vs-xhr-cors-mystery.md` in the
kaios-calorie-counter repo).
It sends no extra request headers, so there is no CORS preflight. It also adds
a unique `?_=<timestamp>` to the URL so the phone's HTTP cache is never used:
with a cached copy, the first Load after the rules changed failed every time
(the revalidation that returns a new `200` fails on the phone; a `304` works).
Network errors are retried up to 3 times.
The last URL you pressed **Load** with is remembered (localStorage
`keyboard.predict.url.v1`), so it only has to be typed once.

Saved rules apply within about 1 s, with no reboot: to try one, type it in a
text message. Run the unit tests with `node tools/test_predict.mjs`.

## Voice typing (Call key)

Press **Call** in any text field. The keyboard records up to 60 s
(a countdown shows the last 10 s), sends it to the keyboard server, which has
Gemini transcribe it word for word, and types the text where the cursor is
(with a space before it if needed). **Call** or **Select** stops recording,
**Back** cancels, and recording stops by itself at 60 s.

It needs a login once every 4 months: config page → **Voice typing** → phone
number → **Text me a code** → enter the code → **Log in**. Without a valid
login, Call shows a popup that says to log in on the settings page.

A page that uses Call itself can opt a field out: give the input
`x-inputmode="no-voice"` and Call goes to the page as before. The page's own
`preventDefault()` can't do this, because the keyboard sees keys first. Gecko
passes `x-inputmode` to the keyboard as `inputContext.inputMode`, and Keypad
ignores values it doesn't know, so typing in that field is unchanged.

- Code: `app/js/voice_typing.js` (keys, recording, upload, insert) and
  `app/js/voice_config.js` (login on `config.html`). Token in localStorage
  `keyboard.voice.v1`. Tests: `node tools/test_voice.mjs`.
- Server side: see "The voice server" below.
- The mic needs the `audio-capture` permission, added to the keyboard's
  manifest. The phone may keep the permissions from the stock install, so if
  the popup says the microphone can't be used, that is the reason.

### The voice server

**The default server, `https://api.keyboard.elliscode.com`, is the author's own
and is for personal use only.** It is not a public service, and it only lets in
the phone numbers in its `ADMIN_PHONES`. To use voice typing yourself, run your
own server; writing it is left as an exercise for the reader. The author's
server code is in `elliscode/kaios-debounced-keyboard-server` (`lambda/voice.js`
and `lambda/gemini.js`, plus the voice login in `lambda/auth.js`), as a
reference.

Enter your server's address on the config page: **Voice** tab →
**Voice server**, then **Save server**. **Use default** (or saving the box
empty) goes back to the default. Saving a different server logs you out,
because a login only works on the server that issued it.

The setting is stored in localStorage `keyboard.voice.server.v1`. It must be
a full `http://` or `https://` address; a trailing `/` is dropped. Every
request is a `POST` to `<server>/voice/<route>` from the origin
`http://keyboard.localhost`, so the server must allow that origin (CORS). The
body is JSON sent as `text/plain` with no extra headers, so there is no CORS
preflight. Replies are JSON. On an error, a `message` field is shown to the
user, and a 401 forgets the login.

| Route | Body | Reply |
|---|---|---|
| `/voice/otp` | `{phone}`: 10 digits | 200 once a code has been texted |
| `/voice/login` | `{phone, otp}` | `{token, expiresAt}`: `expiresAt` in Unix seconds |
| `/voice/check` | `{token}` | 200 if the login is still good (optionally `{expiresAt}`), 401 if not |
| `/voice/logout` | `{token}` | 200 |
| `/voice/transcribe` | `{token, audio, mimeType}`: `audio` is base64; `mimeType` is `audio/wav` (16 kHz mono 16-bit) or `audio/ogg` | `{text}` |

## Other apps

The repo also patches the phone's other stock apps. The full deploy installs
every one that's built; each also has its own address for installing or
rolling back just that app (OTHER_APPS.md):

- **Gallery:** opens and lists photos faster.
- **Video:** opens faster, and the list no longer stops at 10 videos.
- **System:** Top Sites grow by rows of 3, the KaiStore apps row is
  removed, `#` no longer opens the browser's shortcut help (and its tips icon
  is gone), the outside screen shows the wallpaper, the volume keys do
  nothing while the lid is closed, and the soft keys are ignored for 500 ms
  after Notices opens (a bounced left soft key cleared a notice). On the
  BLU it also fixes MMS downloads that failed until a reboot, the loading
  bar that stayed on pages opened from a tile, and lights the outside screen
  as a flashlight. On the Nokia 2760 it drops TracFone's defaults: the
  browser opens on the pinned sites page instead of `m.tracfone.com`, and
  the phone powers off without TracFone's shutdown clip. On both Nokias and
  the Iris, notification pop-ups show the whole message instead of one
  cut-off line (long texts with a code at the end). Test this one on a spare
  phone first.
- **Launcher / home screen:** the quick dial key on the side runs an
  action you pick for 1, 2, 3 presses and a long press (open an app,
  web page, flashlight, take a screenshot, nothing), and so do the arrow keys
  on the home screen (all but the screenshot). On the Iris the heart key gets
  the same choices.
  The BLU has no flashlight: there it lights the outside screen white.
  On the Nokia 2760, Up on the home screen toggles the flashlight (as on the
  2780) instead of opening TracFone's web page.
  Set on `config.html` under **Quick dial key** and **Home screen keys**.
  The dialer also gets the keyboard's 123 cooldown, so a bouncing key
  doesn't enter one digit twice (`666` from one press of 6).
  **Side menu** there picks the five apps in the home screen's side menu.
- **Call screen:** fixes the rare blank call screen (no number, no soft keys,
  can't answer) that lasted until a reboot. The page reloads itself when it
  finds itself broken.
- **Contacts and Settings** (BLU only): SIM contacts and Move/Copy put back;
  the APN editor unlocked, with the MMS and A-GPS APNs listed.
- **Clock:** the alarm and timer tone lists get our own Nuclear
  (`media/sounds/`), and on the BLU also the 9 alarm tones its stock list
  leaves out.
- **Messages** (no patch): `config.html` → **Message sent sound** turns off
  the whistle after each sent text. It sets `message.sent-sound.enabled`,
  which the stock Messages app still reads; KaiOS only removed the switch
  from Settings.
- **Notification tone** (no patch): Settings' "None" saves
  `notification.ringtone` as `null`, and the phone puts the default tone back
  at every boot while Settings still says "None". `config.html` →
  **Notification tone** → **Make silent** sets it to `sounds/silent.ogg` in
  the keyboard package instead, which stays. Undo by picking a tone in
  Settings.

Details, building and rollback: OTHER_APPS.md.
