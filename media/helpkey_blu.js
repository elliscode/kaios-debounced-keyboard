/* helpkey_blu.js: feeds the BLU B300V's side key presses to media/helpkey.js.
 *
 * Prepended to the BLU Launcher's dist/app.bundle.js, after helpkey.js, by
 * tools/build_media_apps.py. The BLU differs from the Nokia in two ways:
 *   - The Launcher doesn't handle 1 press, 2 presses and long press: the
 *     System app does, and only acts when SOS is on. So we watch the setting
 *     here and stay out of the way when SOS is on (or not known yet). The
 *     stock SOS code always runs; nothing here can block it.
 *   - Stock watches for 3 presses only after the key was used on the home
 *     screen, and adds one more watcher per press. So we watch too, and
 *     __helpKeyTriple() runs the action once however many watchers call it.
 * It also supplies window.__flashlight (no LED: the outside screen light).
 *
 * Nothing in this file may throw at load time: a Launcher that fails to start
 * is hard to roll back.
 */
(function () {
  "use strict";
  try {
    var SAME_PRESS_MS = 500; // three presses take longer than this
    var sos = { enabled: null, call: null }; // null = not read yet
    var last = { time: 0, handled: false };
    var started = false;

    var sosOff = function () {
      return sos.enabled !== null && sos.call !== null && !(sos.enabled && sos.call);
    };

    // True when the press was handled here, so the stock quick dial is skipped.
    window.__helpKeyTriple = function () {
      try {
        var now = Date.now();
        var age = now - last.time;
        if (age >= 0 && age < SAME_PRESS_MS) return last.handled;
        last = { time: now, handled: false };
        last.handled = !!(window.__helpKey && window.__helpKey("triplepress", false));
        return last.handled;
      } catch (e) {
        return false;
      }
    };

    // No flashlight LED (and no permission for one): "flashlight" lights the
    // outside screen instead. Any new value of extlight.toggle toggles it; the
    // System app's outside page does the rest (media/extlight_remote.js).
    window.__flashlight = function () {
      try {
        if (typeof SettingsObserver === "undefined") return;
        SettingsObserver.setValue([{ name: "extlight.toggle", value: String(Date.now()) }]);
      } catch (e) {
        try { console.log("[helpkey] error extlight: " + (e && e.message || e)); } catch (e2) {}
      }
    };

    var start = function () {
      if (started || typeof SettingsObserver === "undefined") return;
      started = true;
      SettingsObserver.observe("accessibilitymode.enabled", false, function (v) { sos.enabled = !!v; }, false);
      SettingsObserver.observe("iceinformation.soscallon", false, function (v) { sos.call = !!v; }, false);
      // true = only new presses, not the value left from before a reboot.
      SettingsObserver.observe("accessibilitymode.helpkey.pressed", "", function (v) {
        if (sosOff() && window.__helpKey) window.__helpKey(v, false);
      }, true);
      SettingsObserver.observe("quickdialmode.camera.keypress", "", function (v) {
        if (v === "triplepress") window.__helpKeyTriple();
      }, true);
    };

    start();
  } catch (e) {
    try { console.log("[helpkey] error at load (blu): " + (e && e.message || e)); } catch (e2) {}
  }
})();
