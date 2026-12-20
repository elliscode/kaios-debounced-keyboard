/* favkey_system.js: action for the heart ("Favorites") key on the Iris Flip.
 *
 * Prepended to the System app's js/hardware_buttons.js by
 * tools/build_media_apps.py. Stock: the key opens the favorite contacts from
 * anywhere on the phone, except during a call. One edit there asks
 * window.__favKey(hardwareButtons) first. It returns true when it took the
 * press, false for the stock action.
 *
 * Setting: favkey.action.press, written by the keyboard's config page. "default"
 * (stock), "none", "flashlight" or "app:<manifest URL or web page>". An app or
 * page opens only when stock would let the camera key open one (lid open, not
 * locked, not twice within 2 s).
 *
 * Nothing here may throw: a System app that doesn't start means a factory
 * reset. On any error the stock action runs.
 */
(function () {
  try {
    var action = "default";
    var watching = false;

    var normalize = function (v) {
      if (v === "none" || v === "flashlight") return v;
      if (typeof v === "string" && /^app:(https?|app):\/\/\S+$/.test(v)) return v;
      return "default";
    };

    // SettingsObserver queues observe() until the settings service connects.
    var watch = function () {
      if (watching || typeof SettingsObserver === "undefined") return;
      watching = true;
      SettingsObserver.observe("favkey.action.press", "default", function (v) {
        action = normalize(v);
      }, false);
    };

    var open = function (url) {
      if (window.applications && window.applications.getByManifestURL(url)) {
        if (!(Service.currentApp && Service.currentApp.manifestUrl === url)) window.AppsManager.launch(url);
        return;
      }
      // A web page, the way js/browser.js opens a link from another app.
      window.dispatchEvent(new CustomEvent("webapps-launch", { detail: { url: url, manifestUrl: "" } }));
    };

    var toggleFlashlight = function () {
      if (!navigator.b2g || !navigator.b2g.getFlashlightManager) return;
      navigator.b2g.getFlashlightManager().then(function (m) {
        m.flashlightEnabled = !m.flashlightEnabled;
      }).catch(function () {});
    };

    window.__favKey = function (buttons) {
      try {
        watch();
        if (action === "default") return false;
        if (action === "flashlight") toggleFlashlight();
        else if (action !== "none" && buttons.shouldLaunchApp()) open(action.slice(4));
        return true;
      } catch (e) {
        return false;
      }
    };

    watch();
  } catch (e) {}
})();
