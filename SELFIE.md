# Selfie mode on the outside screen (plan, not built yet)

Some KaiOS 4 flip phones have a selfie mode: with the lid closed, a press of
the side key shows the camera on the small outside screen, so you can aim the
camera at yourself and take a picture. This file describes how to add the
same thing to the Nokia 2780 (KaiOS 3.1).

Why it can work here: the 2780 has one camera, on the outside of the lid
next to the small screen. A camera preview on the small screen with the lid
closed is a selfie viewfinder.

Nothing below has been tried on a phone. Phase 1 exists to answer the two
open questions before anything else is built.

## What's there now

### The outside screen

- The outside screen is a page of the **System app**: `index_remote.html`,
  with its own React bundle `remote/dist/app.bundle.js` and
  `remote/dist/app.css`. It runs separately from the System app's main page.
- The main page talks to it over `BroadcastChannel("ExternalScreen")`
  (`js/external_screen_manager.js`, `ExternalScreenManager.send(event)`).
  The outside page turns each message into a `window` event of the same
  type (`setupMessageChannel` in the bundle).
- The outside page's root component is created with `timeout: 1e4`: it dims
  and turns off after 10 s (`setDimTimeout`, `turnOn`, `turnOff`). It also
  listens for `screenchange` (lid open/close).
- The System build already patches this bundle (the wallpaper fix) and
  `js/sound_manager.js` (volume keys ignored with the lid closed). See
  OTHER_APPS.md.

### The side key with the lid closed

In `js/hardware_buttons.js` (`helpKeyHandle`), with the lid closed:

- One press writes `accessibilitymode.helpkey.pressed` = `onepressed_false`
  600 ms later. Nothing uses that value: the patched Launcher
  (`media/helpkey.js`) only acts on `onepressed_true`. So this is a free
  trigger.
- **Every** press also publishes `extscreen-toggle`, which turns the outside
  screen on or off. If the outside screen was off, the press count is reset,
  so 2 and 3 presses with the lid closed are unreliable.

### The camera API (from the stock Camera app)

- `navigator.b2g.cameras.getListOfCameras()` lists cameras (`"back"` here;
  the Camera app hides the switch button when there is only one).
- `navigator.b2g.cameras.getCamera(name, { mode: "picture", previewSize })`
  resolves to `{ camera, configuration }`. The Camera app asks for a
  640×480 preview.
- Preview: `videoElement.mozSrcObject = camera; videoElement.play()`.
- `camera.sensorAngle` gives the rotation to apply to the preview.
- `camera.takePicture(options)` resolves to a JPEG `Blob`, then
  `camera.resumePreview()`.
- `camera.release()` frees the camera. Only one user at a time: if the Camera
  app has it, `getCamera` fails.
- Saving: `navigator.b2g.getDeviceStorage("pictures").addNamed(blob, path)`.
  Use the same folder and naming as the Camera app so Gallery lists the
  photos (check its `addPicture` for the exact path).

### Permissions

The System app's manifest already has `camera`, `video-capture`,
`device-storage:pictures` and `flip`. The open question is whether those
apply to the `index_remote.html` page the same way as to the main page.

## Open questions (phase 1 answers them)

1. Can the outside page get the camera (`navigator.b2g.cameras` present,
   `getCamera` resolves)?
2. Does a live preview show on the outside screen, at a usable frame rate,
   with the right rotation? Nothing on that screen shows video today.

If either answer is no, stop: the alternatives (moving the Camera app's
window to the outside screen) are much larger changes.

## Phases

All of this goes into the existing `system` entry of
`tools/build_media_apps.py`, next to the browser, wallpaper and volume
edits. One System package holds all of them.

### Phase 1: preview test

- A small script (for example `media/selfie.js`) prepended to
  `remote/dist/app.bundle.js`. On a window event `selfie-test` it creates a
  full-screen `<video>` on top of the outside page, opens the camera, shows
  the preview for 15 s, then releases the camera and removes the video.
- Trigger for the test only: the lid-closed single press. In
  `helpKeyHandle`, where it writes `onepressed_false`, also call
  `ExternalScreenManager.send(new CustomEvent("selfie-test"))`.
- Write what happens into the page itself (a line of text on the outside
  screen: "no cameras API", "getCamera failed: …", "preview playing"). The
  outside page runs where `console.log` may not reach logcat (the System
  main page's doesn't), so don't rely on the log.

### Phase 2: selfie mode

- **Start:** lid-closed single press (`onepressed_false`). Keep the outside
  screen on while in selfie mode: don't dim or turn off on the 10 s timer.
- **Side key in selfie mode:** the System app must not publish
  `extscreen-toggle` for it (otherwise the screen goes dark mid-shot). A
  press while in selfie mode exits.
- **Shutter:** a volume key. `handleVolumeKey` in `js/sound_manager.js`
  already ignores volume keys with the lid closed (the volume guard).
  Change it to send `selfie-shutter` to the outside page when selfie mode is
  on, and to keep ignoring them otherwise. Selfie mode state lives in the
  System main page (it sees the keys) and is mirrored to the outside page by
  events.
- **Preview:** mirrored (`transform: scaleX(-1)`), rotated by
  `sensorAngle`, cropped to fill the screen (`object-fit: cover`). Save the
  photo unmirrored, as the Camera app does.
- **Take the picture:** short countdown on the screen (for example 3 s, so the
  key press doesn't shake the shot), shutter sound, `takePicture`, save, show
  "Saved" for 1 s, back to the preview.
- **Exit** (always release the camera): side key, opening the lid, 60 s with
  no shutter press, an incoming call (the call screen has priority), or any
  camera error.
- **Camera busy** (Camera app open in the background): show "Camera in use"
  for 2 s and exit.

### Phase 3: settings (optional)

- An on/off setting (system setting such as `selfie.enabled`), so the
  lid-closed single press can go back to doing nothing. The keyboard's
  config page can already write system settings (the Quick dial key
  section does), so it could get a "Selfie mode" checkbox.
- Countdown length (0, 3, 5 s).

## Checks before deploying

- Each anchor matches once; `node --check` passes on every patched file
  (the build does both).
- The phone's `/system/b2g/webapps/system/application.zip` SHA-256 matches
  `vendor/stock/system/SHA256SUMS.txt`.
- **Red phone first.** A System app that doesn't start can't run the `/ntN`
  rollback: the way back is a factory reset. Phase 1 touches the main page
  only in `helpKeyHandle` (one added line); keep main-page changes that
  small.

## Testing on the phone

Phase 1:

- Lid closed, one press: does the preview appear? What does the status line
  say? Is it smooth? Is it rotated?
- Open the lid during the preview: the camera must be released (open the
  Camera app afterwards to check it works).

Phase 2:

- Take a photo; open Gallery: is it listed, the right way up, unmirrored?
- Side key exits; lid open exits; 60 s idle exits; an incoming call exits.
- Volume keys with the lid closed and selfie mode off still do nothing.
- Camera app open in the background, then lid closed + press: "Camera in
  use", no crash.
- Battery: leave selfie mode for 60 s and check it really turns the camera
  off (the timeout).

## Risks

- **System app** (see above): red phone first, small main-page changes.
- The outside screen may be too small or too slow for a useful preview.
  Phase 1 shows this before the rest is built.
- Taking the camera from the System page while the Camera app wants it:
  always release on exit, and handle `getCamera` failing.
- The lid-closed single press is also how you turn the outside screen on to
  check the time. With selfie mode on, that press starts the camera instead.
  Phase 3's on/off setting covers anyone who'd rather keep the old behavior;
  another option is to start selfie mode only with a long press instead.
