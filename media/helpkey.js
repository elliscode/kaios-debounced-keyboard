/* helpkey.js: quick dial ("Help") key and home screen arrow key actions for
 * the Launcher.
 *
 * Prepended to the Launcher's dist/app.bundle.js by tools/build_media_apps.py
 * (launcher entry). Two edits in the bundle call window.__helpKey(value, sosOn)
 * from the stock settings watchers, before the stock code runs. It returns
 * true when it handled the press (the stock code is then skipped) and false
 * to let the stock code run. See HOMESCREEN.md.
 *
 * Actions come from the system settings helpkey.action.{single,double,triple,long},
 * written by the keyboard's config page. Values: "default" (stock behavior),
 * "none", "flashlight", "screenshot", "app:<manifest URL>". Anything else means
 * "default". "screenshot" is taken by the patched System app
 * (media/screenshot_system.js), so here it only counts as handled.
 *
 * A third edit calls window.__homeKey(event, openSideMenu) from the home
 * screen's keydown handler (MainView), with the same return convention. Its actions come from
 * homekey.action.{up,down,left,right}. "app:" also takes a web page address.
 * The arrows have two more actions: "sidemenu" (the stock Left action) and
 * "quicksettings", which the patched System app runs (media/homekey_system.js).
 *
 * window.__homeKeyHold(openSideMenu) runs homekey.action.ok when OK is held on the
 * home screen (Iris Flip only, in place of the stock assistant). "default" does
 * nothing there.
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
    var actions = { single: "default", double: "default", triple: "default", long: "default" };
    var ARROWS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right" };
    var arrowActions = { up: "default", down: "default", left: "default", right: "default" };
    var holdActions = { ok: "default" };
    var ARROW_BOUNCE_MS = 250; // a second keydown this soon is contact bounce
    var lastArrow = { name: null, time: 0 };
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

    // The side key also takes "screenshot" (home screen keys don't: a shot of
    // the home screen isn't useful).
    var normalizeSide = function (v) {
      return v === "screenshot" ? v : normalize(v);
    };

    var normalizeArrow = function (v) {
      return v === "sidemenu" || v === "quicksettings" ? v : normalize(v);
    };

    // Read the settings and keep them current. observe() with
    // observeOnly=false reads the stored value first, and SettingsObserver
    // queues the call if the settings service isn't connected yet.
    var watch = function () {
      if (watching || !so()) return;
      watching = true;
      watchInto("helpkey.action.", actions, normalizeSide);
      watchInto("homekey.action.", arrowActions, normalizeArrow);
      watchInto("homekey.action.", holdActions, function (v) {
        return v === "sidemenu" ? v : normalize(v);
      });
    };

    var watchInto = function (prefix, target, check) {
      Object.keys(target).forEach(function (n) {
        so().observe(prefix + n, "default", function (v) {
          var a = check(v);
          if (a !== target[n]) log("setting " + n + " = " + a);
          target[n] = a;
        }, false);
      });
    };

    var toggleFlashlight = function () {
      // A phone without the LED can supply its own (media/helpkey_blu.js).
      if (typeof window.__flashlight === "function") { window.__flashlight(); return; }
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
        if (a === "none" || a === "screenshot") return true;
        try { run(a); } catch (e) { log("error " + p + ": " + (e && e.message || e)); }
        return true;
      } catch (e) {
        log("error " + (e && e.message || e));
        return false;
      }
    };

    // Home screen arrows. The stock handler returns early when this is true, so
    // it starts no press timers and its keyup code (Up = flashlight) is skipped.
    window.__homeKey = function (e, openSideMenu) {
      try {
        watch();
        var n = e && Object.prototype.hasOwnProperty.call(ARROWS, e.key) ? ARROWS[e.key] : null;
        if (!n) return false;
        var a = arrowActions[n];
        if (a === "default") return false;
        if (e.preventDefault) e.preventDefault();
        var now = Date.now();
        var bounce = lastArrow.name === n && now - lastArrow.time >= 0 && now - lastArrow.time < ARROW_BOUNCE_MS;
        if (e.repeat || bounce) return true;
        lastArrow = { name: n, time: now };
        log(n + " -> " + a);
        try {
          if (a === "sidemenu") openSideMenu();
          else run(a); // "quicksettings": nothing to do here, the System app opens it
        } catch (err) { log("error " + n + ": " + (err && err.message || err)); }
        return true;
      } catch (err) {
        log("error " + (err && err.message || err));
        return false;
      }
    };

    window.__homeKeyHold = function (openSideMenu) {
      try {
        watch();
        var a = holdActions.ok;
        log("hold ok -> " + a);
        if (a === "sidemenu") openSideMenu();
        else run(a); // "default" and "none" do nothing
      } catch (err) { log("error hold ok: " + (err && err.message || err)); }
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
