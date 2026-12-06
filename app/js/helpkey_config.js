/**
 * helpkey_config.js: the "Quick dial key" section of config.html.
 *
 * Writes the system settings helpkey.action.{single,double,triple,long} that
 * the patched Launcher (media/helpkey.js) reads; changes apply on the next
 * press. Reads the app list the Launcher publishes in helpkey.apps.
 * Values: "default", "none", "flashlight", "app:<manifest URL>". See HELPKEY.md.
 *
 * Unlike the rest of the config page this uses the settings service (via
 * libSession + SettingsObserver, as the keyboard's index.html does), because
 * the Launcher can't read the keyboard's localStorage.
 */
(function () {
  "use strict";

  var PATTERNS = ["single", "double", "triple", "long"];
  var OTHER = "__other__";
  var statusEl = document.getElementById("hk-status");
  var apps = [];
  var ready = false;

  function setStatus(text, isError) {
    statusEl.textContent = text;
    statusEl.className = "status" + (isError ? " error" : "");
  }

  function sel(p) { return document.getElementById("hk-" + p); }
  function urlInput(p) { return document.getElementById("hk-" + p + "-url"); }

  function addOption(select, value, label) {
    var o = document.createElement("option");
    o.value = value;
    o.textContent = label;
    select.appendChild(o);
  }

  function validUrl(u) { return /^(https?|app):\/\/\S+$/.test(u); }

  // Fill one dropdown and select the stored value.
  function fill(p, value) {
    var s = sel(p);
    while (s.firstChild) s.removeChild(s.firstChild);
    addOption(s, "default", "Default (stock)");
    addOption(s, "none", "No action");
    addOption(s, "flashlight", "Flashlight on/off");
    apps.forEach(function (a) { addOption(s, "app:" + a.manifestUrl, "Open " + a.name); });
    var known = Array.prototype.some.call(s.options, function (o) { return o.value === value; });
    if (!known && typeof value === "string" && value.indexOf("app:") === 0) {
      addOption(s, value, "Open " + value.slice(4));
    }
    addOption(s, OTHER, "Other app (enter manifest URL)…");
    s.value = Array.prototype.some.call(s.options, function (o) { return o.value === value; }) ? value : "default";
    showUrl(p);
  }

  function showUrl(p) {
    urlInput(p).parentNode.style.display = sel(p).value === OTHER ? "" : "none";
  }

  function readOne(p) {
    var v = sel(p).value;
    if (v !== OTHER) return v;
    var u = urlInput(p).value.trim();
    if (!validUrl(u)) throw new Error(labelOf(p) + ": enter a manifest URL like http://camera.localhost/manifest.webmanifest");
    return "app:" + u;
  }

  function labelOf(p) {
    var l = document.querySelector('label[for="hk-' + p + '"]');
    return l ? l.textContent : p;
  }

  function get(name) {
    return Promise.resolve(window.SettingsObserver.getValue(name));
  }

  function parseApps(v) {
    try {
      var list = typeof v === "string" ? JSON.parse(v) : v;
      if (!Array.isArray(list)) return [];
      return list.filter(function (a) {
        return a && typeof a.name === "string" && typeof a.manifestUrl === "string" && validUrl(a.manifestUrl);
      });
    } catch (e) { return []; }
  }

  function load() {
    if (!ready) return Promise.resolve();
    setStatus("Reading settings…");
    return Promise.all([get("helpkey.apps")].concat(PATTERNS.map(function (p) {
      return get("helpkey.action." + p);
    }))).then(function (vals) {
      apps = parseApps(vals[0]);
      PATTERNS.forEach(function (p, i) { fill(p, vals[i + 1] || "default"); });
      setStatus(apps.length
        ? "Loaded. " + apps.length + " apps listed by the home screen."
        : "Loaded. No app list yet: it appears after the patched home screen (Launcher) has started. " +
          "You can still pick \"Other app\" and enter a manifest URL.");
    }).catch(function (e) {
      setStatus("Couldn't read settings: " + (e && (e.message || e)), true);
    });
  }

  function save() {
    if (!ready) { setStatus("The settings service isn't connected yet.", true); return; }
    var list;
    try {
      list = PATTERNS.map(function (p) { return { name: "helpkey.action." + p, value: readOne(p) }; });
    } catch (e) { setStatus("Not saved: " + e.message, true); return; }
    setStatus("Saving…");
    Promise.resolve(window.SettingsObserver.setValue(list)).then(function () {
      // Read back, so a write that silently did nothing shows up here.
      return Promise.all(list.map(function (s) { return get(s.name); }));
    }).then(function (back) {
      var bad = list.filter(function (s, i) { return back[i] !== s.value; });
      if (bad.length) {
        setStatus("Saved, but reading back gave a different value for " +
          bad.map(function (s) { return s.name; }).join(", "), true);
        return;
      }
      PATTERNS.forEach(function (p, i) { fill(p, list[i].value); });
      setStatus("Saved. Applies on the next press (with the patched home screen installed).");
    }).catch(function (e) {
      setStatus("Save failed: " + (e && (e.message || e)), true);
    });
  }

  function allDefault() {
    PATTERNS.forEach(function (p) { sel(p).value = "default"; showUrl(p); });
    setStatus("All set to Default. Press Save to apply.");
  }

  function start() {
    PATTERNS.forEach(function (p) {
      fill(p, "default");
      sel(p).addEventListener("change", function () { showUrl(p); });
    });
    document.getElementById("hk-save").addEventListener("click", save);
    document.getElementById("hk-reload").addEventListener("click", load);
    document.getElementById("hk-defaults").addEventListener("click", allDefault);

    if (!window.libSession || !window.SettingsObserver) {
      setStatus("The shared settings scripts didn't load (libSession / SettingsObserver missing).", true);
      return;
    }
    setStatus("Connecting to the settings service…");
    var timedOut = false;
    var timer = setTimeout(function () {
      timedOut = true;
      setStatus("The settings service didn't connect within 10 s. Press Reload to try again.", true);
    }, 10000);
    window.libSession.initService(["settingsService"]).then(function () {
      clearTimeout(timer);
      window.SettingsObserver.init();
      ready = true;
      if (timedOut) setStatus("Connected late. Press Reload.");
      else load();
    }).catch(function (e) {
      clearTimeout(timer);
      setStatus("Couldn't connect to the settings service: " + (e && (e.message || e)), true);
    });
  }

  start();
})();
