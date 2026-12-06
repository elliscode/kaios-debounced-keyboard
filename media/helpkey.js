/* helpkey.js: quick dial ("Help") key actions for the Launcher.
 *
 * Prepended to the Launcher's dist/app.bundle.js by tools/build_media_apps.py
 * (launcher entry). Two edits in the bundle call window.__helpKey(value, sosOn)
 * from the stock settings watchers, before the stock code runs. It returns
 * true when it handled the press (the stock code is then skipped) and false
 * to let the stock code run. See HELPKEY.md.
 *
 * Actions come from the system settings helpkey.action.{single,double,triple,long},
 * written by the keyboard's config page. Values: "default" (stock behavior),
 * "none", "flashlight", "app:<manifest URL>". Anything else means "default".
 *
 * It also publishes the list of launchable apps to the setting helpkey.apps
 * (JSON [{name, manifestUrl}]) so the config page can offer them.
 *
 * Logs go to console.log ("[helpkey] ..."): dump() doesn't reach logcat here.
 * Nothing in this file may throw at load time: a Launcher that fails to start
 * is hard to roll back.
 */
(function () {
  "use strict";
  try {
    var PATTERNS = {
      onepressed_true: "single",
      dblpressed: "double",
      triplepress: "triple",
      longpressed: "long"
    };
    var NAMES = ["single", "double", "triple", "long"];
    var actions = { single: "default", double: "default", triple: "default", long: "default" };
    var HIDDEN_ROLES = ["system", "input", "theme", "homescreen", "invisible", "carrier"];
    var watching = false;

    var log = function (msg) {
      try { console.log("[helpkey] " + msg); } catch (e) {}
    };

    var so = function () {
      return typeof SettingsObserver !== "undefined" ? SettingsObserver : null;
    };

    var normalize = function (v) {
      if (v === "none" || v === "flashlight") return v;
      if (typeof v === "string" && /^app:(https?|app):\/\/\S+$/.test(v)) return v;
      return "default";
    };

    // Read the four settings and keep them current. observe() with
    // observeOnly=false reads the stored value first, and SettingsObserver
    // queues the call if the settings service isn't connected yet.
    var watch = function () {
      if (watching || !so()) return;
      watching = true;
      NAMES.forEach(function (n) {
        so().observe("helpkey.action." + n, "default", function (v) {
          var a = normalize(v);
          if (a !== actions[n]) log("setting " + n + " = " + a);
          actions[n] = a;
        }, false);
      });
    };

    var toggleFlashlight = function () {
      if (!navigator.b2g || !navigator.b2g.getFlashlightManager) {
        log("error flashlight: no getFlashlightManager");
        return;
      }
      navigator.b2g.getFlashlightManager().then(function (m) {
        m.flashlightEnabled = !m.flashlightEnabled;
      }, function (e) {
        log("error flashlight: " + e);
      });
    };

    var run = function (action) {
      if (action === "flashlight") { toggleFlashlight(); return; }
      if (action.indexOf("app:") === 0) {
        // The same call the Launcher's own launch() uses.
        window.open(action.slice(4), "_blank", "kind=app,noopener=yes");
      }
    };

    window.__helpKey = function (value, sosOn) {
      try {
        watch();
        var p = Object.prototype.hasOwnProperty.call(PATTERNS, value) ? PATTERNS[value] : null;
        if (!p) return false;
        // SOS always wins for 2 presses and long press.
        if (sosOn && (p === "double" || p === "long")) return false;
        var a = actions[p];
        log(p + " -> " + a);
        if (a === "default") return false;
        if (a === "none") return true;
        try { run(a); } catch (e) { log("error " + p + ": " + (e && e.message || e)); }
        return true;
      } catch (e) {
        log("error " + (e && e.message || e));
        return false;
      }
    };

    // ------------------------------------------------ app list for config page
    var lastAppsJson = null;

    var appList = function () {
      var out = [];
      var seen = {};
      var walk = function (list) {
        (list || []).forEach(function (a) {
          if (!a) return;
          if (a.items) walk(a.items);
          if (a.type !== "app" || !a.manifestUrl || seen[a.manifestUrl]) return;
          if (a.enabled === false) return;
          var role = a.manifest && a.manifest.role;
          if (HIDDEN_ROLES.indexOf(role) >= 0) return;
          seen[a.manifestUrl] = true;
          var name = a.displayName || (a.manifest && a.manifest.name) || a.manifestUrl;
          out.push({ name: String(name), manifestUrl: String(a.manifestUrl) });
        });
      };
      walk(window.AppStore && window.AppStore.apps);
      out.sort(function (x, y) { return x.name.toLowerCase() < y.name.toLowerCase() ? -1 : 1; });
      return out;
    };

    var publishApps = function () {
      try {
        var list = appList();
        if (!list.length || !so()) return false;
        var json = JSON.stringify(list);
        if (json === lastAppsJson) return true;
        lastAppsJson = json;
        Promise.resolve(so().setValue([{ name: "helpkey.apps", value: json }])).then(function () {
          log("published " + list.length + " apps");
        }, function (e) {
          lastAppsJson = null;
          log("error publishing apps: " + e);
        });
        return true;
      } catch (e) {
        log("error publishing apps: " + (e && e.message || e));
        return false;
      }
    };

    var publishTimer = null;
    var publishSoon = function () {
      clearTimeout(publishTimer);
      publishTimer = setTimeout(publishApps, 3000);
    };

    // AppStore is created by the Launcher's App component and fills in later.
    var tries = 0;
    var startTimer = setInterval(function () {
      tries++;
      try {
        watch();
        if (window.AppStore && window.AppStore.apps && window.AppStore.apps.length) {
          clearInterval(startTimer);
          if (typeof window.AppStore.on === "function") window.AppStore.on("change", publishSoon);
          publishSoon();
        } else if (tries > 60) {
          clearInterval(startTimer);
          log("AppStore not ready after 2 min; no app list");
        }
      } catch (e) {
        clearInterval(startTimer);
        log("error at start: " + (e && e.message || e));
      }
    }, 2000);
  } catch (e) {
    try { console.log("[helpkey] error at load: " + (e && e.message || e)); } catch (e2) {}
  }
})();
