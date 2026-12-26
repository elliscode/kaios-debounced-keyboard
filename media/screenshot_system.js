/* screenshot_system.js: the side key's "Screenshot" action (Nokia 2780, BLU B300V).
 *
 * Prepended to the System app's js/hardware_buttons.js by
 * tools/build_media_apps.py. The System app counts side key presses itself
 * and writes one setting per pattern (HOMESCREEN.md, "How the key works now"):
 *   accessibilitymode.helpkey.pressed = onepressed_true | dblpressed | longpressed
 *   quickdialmode.help.keypress (Nokia) / quickdialmode.camera.keypress (BLU) = triplepress
 * When the config page set that pattern's helpkey.action.* to "screenshot",
 * this takes one: the same "screenshot" event the stock * + # shortcut sends
 * (js/hardware_buttons.js), which js/screenshot.js turns into a vibration, a
 * PNG in DCIM/screenshots/ and a notice. Done here, not in the Launcher,
 * because the System app always runs, so it works from any app; the Launcher
 * only treats "screenshot" as handled (media/helpkey.js).
 *
 * SOS: with SOS on (or not read yet), 1 press, 2 presses and long press are
 * left alone, as media/helpkey_blu.js does. 3 presses always count.
 *
 * Nothing here may throw or block: a System app that doesn't start means a
 * factory reset. Only settings watchers and one event; no storage.
 */
(function () {
  try {
    var PATTERNS = {
      onepressed_true: "single",
      dblpressed: "double",
      triplepress: "triple",
      longpressed: "long"
    };
    var actions = { single: "default", double: "default", triple: "default", long: "default" };
    var sos = { enabled: null, call: null }; // null = not read yet
    var SAME_PRESS_MS = 1000;                // one shot per press, whatever writes twice
    var lastShot = 0;
    var watching = false;

    var sosOff = function () {
      return sos.enabled !== null && sos.call !== null && !(sos.enabled && sos.call);
    };

    var shoot = function () {
      var now = Date.now();
      if (now - lastShot >= 0 && now - lastShot < SAME_PRESS_MS) return;
      lastShot = now;
      window.dispatchEvent(new CustomEvent("screenshot"));
    };

    var pressed = function (value) {
      try {
        var p = Object.prototype.hasOwnProperty.call(PATTERNS, value) ? PATTERNS[value] : null;
        if (!p || actions[p] !== "screenshot") return;
        if (p !== "triple" && !sosOff()) return;
        shoot();
      } catch (e) {}
    };

    // SettingsObserver queues observe() until the settings service connects.
    var watch = function () {
      if (watching || typeof SettingsObserver === "undefined") return;
      watching = true;
      Object.keys(actions).forEach(function (n) {
        SettingsObserver.observe("helpkey.action." + n, "default", function (v) {
          actions[n] = v === "screenshot" ? v : "default";
        }, false);
      });
      SettingsObserver.observe("accessibilitymode.enabled", false, function (v) { sos.enabled = !!v; }, false);
      SettingsObserver.observe("iceinformation.soscallon", false, function (v) { sos.call = !!v; }, false);
      // true = only new presses, not the value left from before a reboot.
      ["accessibilitymode.helpkey.pressed", "quickdialmode.help.keypress",
       "quickdialmode.camera.keypress"].forEach(function (name) {
        SettingsObserver.observe(name, "", pressed, true);
      });
    };

    watch();
  } catch (e) {}
})();
