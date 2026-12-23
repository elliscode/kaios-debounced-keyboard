/* extlight_remote.js: the outside (lid) screen as a light, BLU B300V.
 *
 * The BLU has no flashlight LED. This turns the outside screen solid white at
 * full brightness instead. Prepended to the System app's
 * remote/dist/app.bundle.js (the page index_remote.html, which runs the
 * outside screen) by tools/build_media_apps.py (BLU system entry). Nothing on
 * the System app's main page changes: this page has its own SettingsObserver.
 *
 * Switches (each one toggles):
 *   - Side key, one press with the lid closed: the System app writes
 *     accessibilitymode.helpkey.pressed = "onepressed_false", which nothing
 *     else on the BLU uses. Skipped when SOS is on (its own code answers 1
 *     press) or not known yet, the same rule as media/helpkey_blu.js.
 *   - Any new value of the setting extlight.toggle (for other shortcuts).
 *
 * It goes off on: a second toggle, an incoming or SOS/quick dial call, the
 * outside page turning the screen off for its own reasons, or the timeout
 * (extlight.timeout, seconds, 0 = never; read when the light turns on).
 *
 * Lid: the light only turns on with the lid closed. Once on, it stays on when
 * the lid opens, and a toggle with the lid open turns it off.
 *
 * Edits in the bundle (build_media_apps.py) hook the root component:
 *   componentDidMount  sets window.__extScreen = the component
 *   setDimTimeout      does nothing while window.__extLightOn() is true
 *   screenchange       lid opened: the screen stays on while the light is on
 *   turnOff            calls window.__extLightStop() first
 *
 * Nothing here may throw at load time: a System app that doesn't start means
 * a factory reset. Every entry point catches its own errors.
 */
(function () {
  "use strict";
  try {
    // Safety cutoff (battery, pocket presses): the setting extlight.timeout in
    // seconds (config page), 0 = never. Unset or unusable = 180.
    var DEFAULT_S = 180;
    var offMs = DEFAULT_S * 1000;
    var on = false;
    var overlay = null;
    var cutoff = null;
    var sos = { enabled: null, call: null }; // null = not read yet

    // dump() from this page reaches logcat (as GeckoDump); console.log doesn't.
    var log = function (msg) {
      try {
        if (typeof dump === "function") dump("[extlight] " + msg + "\n");
        else console.log("[extlight] " + msg);
      } catch (e) {}
    };

    var screen = function () {
      return window.__extScreen || null;
    };

    var lidOpen = function () {
      var c = screen();
      return !!(c && c.state && c.state.lidOpen);
    };

    var bright = function () {
      try {
        if (typeof PowerManager !== "undefined") PowerManager.setExtScreenBrightness(100);
      } catch (e) {}
    };

    var showOverlay = function () {
      if (!overlay) {
        overlay = document.createElement("div");
        overlay.id = "extlight";
        overlay.style.cssText = "position:fixed;left:0;top:0;width:100%;height:100%;" +
          "background:#fff;z-index:2147483647;margin:0;padding:0;border:0";
      }
      if (!overlay.parentNode && document.body) document.body.appendChild(overlay);
    };

    var hideOverlay = function () {
      if (overlay && overlay.parentNode) overlay.parentNode.removeChild(overlay);
    };

    var start = function () {
      var c = screen();
      if (on || !c) return;
      on = true;
      showOverlay();
      // Stop the stock dim/off timer; setDimTimeout is a no-op while on.
      if (c._timerID) { window.clearTimeout(c._timerID); c._timerID = null; }
      c.turnOn();
      // turnOn sets brightness 100 50 ms after the screen is enabled, but not
      // when the screen was already on (its task is dropped as a duplicate).
      bright();
      window.setTimeout(function () { if (on) bright(); }, 300);
      if (offMs > 0) cutoff = window.setTimeout(function () { stop("timeout"); }, offMs);
      log("on (lid " + (lidOpen() ? "open" : "closed") + ", off after " +
        (offMs > 0 ? offMs / 1000 + " s" : "never") + ")");
    };

    // why = "turnoff" when the stock turnOff is already running.
    var stop = function (why) {
      if (!on) return;
      on = false;
      if (cutoff) { window.clearTimeout(cutoff); cutoff = null; }
      hideOverlay();
      log("off (" + why + ")");
      if (why === "turnoff") return;
      var c = screen();
      if (!c) return;
      // Back to stock: lid open = outside screen off; closed = normal timeout.
      if (lidOpen()) c.turnOff();
      else c.setDimTimeout();
    };

    var toggle = function (why) {
      try {
        if (on) stop(why);
        // The outside screen can't be lit while the lid is open (tried
        // 2026-12-22: Gecko reports it enabled at brightness 100, but it stays
        // dark until the lid closes). Ignore "on" rather than light it later.
        else if (lidOpen()) log("on ignored: lid open (" + why + ")");
        else start();
      } catch (e) {
        log("error " + (e && e.message || e));
      }
    };

    window.__extLightOn = function () { return on; };
    window.__extLightStop = function () {
      try { stop("turnoff"); } catch (e) {}
    };

    var sosOff = function () {
      return sos.enabled !== null && sos.call !== null && !(sos.enabled && sos.call);
    };

    ["incomingcall", "quickdialing", "icedialing"].forEach(function (type) {
      window.addEventListener(type, function () {
        try { stop(type); } catch (e) {}
      });
    });

    if (typeof SettingsObserver !== "undefined") {
      SettingsObserver.observe("accessibilitymode.enabled", false, function (v) { sos.enabled = !!v; }, false);
      SettingsObserver.observe("iceinformation.soscallon", false, function (v) { sos.call = !!v; }, false);
      SettingsObserver.observe("extlight.timeout", DEFAULT_S, function (v) {
        var s = typeof v === "number" && isFinite(v) && v >= 0 ? Math.floor(v) : DEFAULT_S;
        offMs = s * 1000;
      }, false);
      // true = only new writes, not the value left from before a reboot.
      SettingsObserver.observe("accessibilitymode.helpkey.pressed", "", function (v) {
        if (v === "onepressed_false" && sosOff()) toggle("side key");
      }, true);
      SettingsObserver.observe("extlight.toggle", "", function (v) {
        if (v) toggle("setting");
      }, true);
    }
  } catch (e) {
    try { console.log("[extlight] error at load: " + (e && e.message || e)); } catch (e2) {}
  }
})();
