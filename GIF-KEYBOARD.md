# GIF keyboard (plan, not built yet)

A GIF page in the emoji panel: search GIFs, pick one, and its web address is
typed at the cursor. Like the dumbphone-apps GIF keyboard
(`s3/gif-keyboard/index.html` and `lambda/dumbphoneapps-monolith/dumbphoneapps/tenor.py`
there), but inside the keyboard, so it works in any text field.

Written 2026-12-22 from reading the code. Nothing here has been tried on a
phone. Decided so far:

- **Links, not attachments.** A keyboard can only type text, so the GIF goes
  into the message as its address. dumbphone-apps does the same
  (`sms://?&body=<gif url>`). Whether the other person sees an animation or a
  plain link depends on their phone.
- **Its own login,** separate from voice typing, with the same kind of phone
  code login on `config.html`.
- **A new Klipy API key,** kept only on the server (a Lambda environment
  variable). The phone never sees it.

## What's there now

### dumbphone-apps

- A web page with a search box. It posts `{ csrf, query, pos }` to
  `/tenor/search` (cookie login), which calls Klipy despite the name:
  `https://api.klipy.com/api/v1/<key>/gifs/search?q=<query>&per_page=5&page=<page>`.
- The answer is `data.data` (the GIFs) and `data.has_next`. Each GIF has
  several sizes: the page shows `file.sm.gif.url` and sends `file.md.gif.url`.
- Results are cached in memory per query and page.
- It puts the query into the address without encoding it, so spaces, `&` and
  `#` break the search. Fix that in the copy.

### The emoji panel (`app/js/keypad_emoji.js`)

- Four pages today: Page 1, Page 2, Search, Shortcuts.
- The Search page already has everything the GIF search needs to type a
  query: multi-tap letters (2-9), 0 for a space, # to clear, Backspace to
  delete, and the bar above the grid showing the text.
- The Shortcuts page already inserts a whole text and closes the panel
  (`this.app.input(text)`, then `setActive(false)`).
- The grid is 12 cells (10 in landscape), sized for one emoji each.

### Voice typing login (the model for the GIF login)

- Phone side: `app/js/voice_config.js` (the `config.html` section) and the
  shared `window.VoiceTyping` in `app/js/voice_typing.js` (storage,
  `post`/`postRetry`, the "log in on the config page" popup). The token lives
  in localStorage `keyboard.voice.v1` = `{ token, expiresAt }`.
- Server side (`kaios-debounced-keyboard-server`): `lambda/auth.js` has
  `voiceRequestOtp`, `voiceLogin`, `voiceCheck`, `voiceLogout`, built on
  `sendCode(body, otpKey, what)` and `useCode(body, otpKey)`, which already
  take the record name. Records `voice_otp` and `voice_token`. Routes in
  `lambda/app.js` (`voiceRoute`), origins limited to `VOICE_ORIGINS`.
- Only phones in `ADMIN_PHONES` can log in to voice typing.

## Plan

### Server (`kaios-debounced-keyboard-server`)

- **Login:** `/gif/otp`, `/gif/login`, `/gif/check`, `/gif/logout`, the same
  as the voice routes but with records `gif_otp` and `gif_token` and their own
  SMS text ("keyboard GIF search"). A token from one doesn't work for the
  other.
- **Search:** `POST /gif/search { token, query, page }` -> `{ results: [{ preview,
  send, width, height }], next }`.
  - Calls Klipy's search with the query encoded, a fixed page size (4 or 6,
    to match the grid), a content filter, and a `customer_id` if Klipy wants
    one (check their terms; the phone number hashed would do).
  - `preview` = the smallest animated size Klipy offers (or a still frame,
    see "Open questions"); `send` = the size to type into the message
    (`md` in dumbphone-apps).
  - Trims Klipy's answer to just those fields: the phone gets less to parse.
  - Caches per query and page (in memory, like `tenor.py`; DynamoDB with a
    short TTL if Lambda restarts make the memory cache useless).
- **Limits:** `GIF_DAILY_LIMIT` searches per phone per UTC day, counted like
  `VOICE_DAILY_LIMIT` (record `gif_usage`). Origins: the same list as voice
  (`http://keyboard.localhost`), or a `GIF_ORIGINS` of its own.
- **Key:** `KLIPY_API_KEY` as a Lambda environment variable. Without it,
  `npm run dev` returns fake results so the phone side can be built first.
- **Tests:** like `test/voice.test.js`: login, wrong token, daily cap, the
  query encoded, Klipy's answer trimmed, Klipy down.
- The deploy is run by hand (AWS), like the server's other releases.

### Phone: config page

- A **GIF search** section next to **Voice typing**, with the same layout:
  phone, Send code, code, Log in, Check, Log out, and the login's end date.
- Token in localStorage `keyboard.gif.v1` = `{ token, expiresAt }`; the last
  phone number typed can share `keyboard.voice.phone.v1`, or have its own key.
- Best done by making the voice login code take a prefix (`/voice` or `/gif`)
  and a storage key, rather than copying `voice_config.js`.

### Phone: the GIF page in the emoji panel

- A fifth page, after Shortcuts.
- **Typing a search:** the same keys as the Search page (reuse its multi-tap
  code and bar). Searching costs a request, so it runs when OK is pressed, or
  after about 1.5 s without a key, not on every letter.
- **Results:** 4 or 6 bigger cells (2x2 or 3x2) instead of 12. Keys 1-6 or the
  arrows and OK pick one. Down past the last row asks for the next page, Up
  past the first goes back (pages already loaded are kept until the panel
  closes).
- **Picking one** types its `send` address at the cursor, plus a space, and
  closes the panel, as Shortcuts does.
- **Bar above the grid:** the search text, then "Searching…", "No GIFs",
  "Page 2", or an error.
- **No login, or an expired one, or a 401:** the same kind of popup as voice
  typing ("log in on the keyboard settings page").
- **Network:** XHR, no request headers, a unique query string is not needed
  (POST), retry network errors 3 times, never HTTP errors (CLAUDE.md,
  "Network requests from the keyboard / config page").
- Nothing is loaded until the GIF page is opened, so the keyboard doesn't use
  data otherwise.

## Open questions (check these first)

1. **Can the keyboard show images from Klipy?** The keyboard is a core app
   with no `csp` in its manifest. Requests to our server work (voice typing),
   but an `<img>` from `static.klipy.com` isn't proven. Test: one hard-coded
   `<img>` on the GIF page. If it's blocked, the server sends each preview as
   data in its answer (`data:image/gif;base64,...`). That works, but costs
   more server bandwidth and a bigger answer.
2. **Memory and data.** Six animated GIFs at once on this phone. Use Klipy's
   smallest size for previews; if it's still slow, show still frames
   (Klipy's `jpg` or `webp` sizes, if `webp` decodes on Gecko 84) and animate
   only the selected cell.
3. **How the link looks to the people you text.** Paste a Klipy GIF address
   into a text by hand, to an iPhone and an Android phone, before building
   anything. If it shows only as a bare link, this is worth less.
4. **Klipy's terms:** attribution ("Powered by KLIPY" somewhere visible?),
   `customer_id`, rate limits for a new key.
5. **Who can log in:** the same `ADMIN_PHONES` as voice typing, or a list of
   its own.

## Later, maybe: send the GIF itself

The keyboard could download the GIF and hand it to Messages with a share
activity, so Messages makes an MMS with the GIF attached. The catches: it
opens a new message where you pick the contact (not the conversation you were
in), MMS size limits (often 300 KB to 1 MB) rule out many GIFs, and it isn't
known whether the keyboard app may start that activity. Only worth looking at
if links turn out to be poor.

## Order of work

1. The link test (question 3) and the image test (question 1). Either could
   change the plan.
2. Server: login routes, `/gif/search` with fake results in dev, tests.
3. Config page: the GIF search login.
4. The GIF page in the emoji panel, against the dev server's fake results.
5. Klipy key on the Lambda, deploy, try it on the phone.
6. Docs: README.md (the emoji panel's pages, the config page section),
   CLAUDE.md (the login and the endpoints), and the server's README.
