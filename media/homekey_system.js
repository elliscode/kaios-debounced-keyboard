/* homekey_system.js: home screen arrow keys, System app side.
 *
 * Prepended to the System app's js/homescreen_handler.js by
 * tools/build_media_apps.py (system entry). Stock: the System app opens the
 * quick settings panel on one arrow whenever the home screen is showing,
 * whatever the Launcher does with the key. That arrow is ArrowDown, unless
 * media/homekey_up.js came first (Iris Flip: ArrowUp). One edit there runs the
 * key through window.__homeKeySys(key) first:
 *   - an arrow set to "quicksettings" counts as that arrow (opens the panel);
 *   - that arrow set to anything else but "default" counts as "" (no panel);
 *   - every other key is returned unchanged.
 * Settings: homekey.action.{up,down,left,right}, shared with
 * media/helpkey.js (the Launcher side, which runs the other actions).
 *
 * Nothing here may throw: a System app that doesn't start means a factory
 * reset. On any error the key is returned unchanged (stock behavior).
 */
(function () {
  try {
    var ARROWS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
    var PANEL = window.__homeKeyPanel || "ArrowDown";
    var actions = { up: "default", down: "default", left: "default", right: "default" };
    var watching = false;

    // The same values media/helpkey.js accepts; anything else is "default",
    // so both sides agree on when the stock action applies.
    var normalize = function (v) {
      if (v === "none" || v === "flashlight" || v === "sidemenu" || v === "quicksettings") return v;
      if (typeof v === "string" && /^app:(https?|app):\/\/\S+$/.test(v)) return v;
      return "default";
    };

    // SettingsObserver queues observe() until the settings service connects.
    var watch = function () {
      if (watching || typeof SettingsObserver === "undefined") return;
      watching = true;
      Object.keys(actions).forEach(function (n) {
        SettingsObserver.observe("homekey.action." + n, "default", function (v) {
          actions[n] = normalize(v);
        }, false);
      });
    };

    window.__homeKeySys = function (key) {
      try {
        watch();
        if (!Object.prototype.hasOwnProperty.call(ARROWS, key)) return key;
        var a = actions[ARROWS[key]];
        if (a === "quicksettings") return PANEL;
        if (key === PANEL && a !== "default") return "";
        return key;
      } catch (e) {
        return key;
      }
    };

    watch();
  } catch (e) {}
})();
