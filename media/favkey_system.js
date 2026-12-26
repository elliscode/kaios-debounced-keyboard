/* favkey_system.js: action for the heart ("Favorites") key on the Iris Flip.
 *
 * Prepended to the System app's js/hardware_buttons.js by
 * tools/build_media_apps.py. Stock: the key opens the favorite contacts from
 * anywhere on the phone, except during a call. Two edits there:
 * - window.__favKeyAnywhere() runs first, before stock's call check, so a
 *   screenshot or the flashlight works during a call too (the call screen
 *   included).
 * - window.__favKey(hardwareButtons) runs after the call check, for the rest
 *   (opening an app or page, "none"), so calls keep the stock behavior there.
 * Each returns true when it took the press, false to go on with stock.
 *
 * Setting: favkey.action.press, written by the keyboard's config page. "default"
 * (stock), "none", "flashlight", "screenshot" or "app:<manifest URL or web
 * page>". "screenshot" sends the same event as the stock * + # shortcut. An app or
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
      if (v === "none" || v === "flashlight" || v === "screenshot") return v;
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

    window.__favKeyAnywhere = function () {
      try {
        watch();
        if (action === "screenshot") window.dispatchEvent(new CustomEvent("screenshot"));
        else if (action === "flashlight") toggleFlashlight();
        else return false;
        return true;
      } catch (e) {
        return false;
      }
    };

    window.__favKey = function (buttons) {
      try {
        watch();
        if (action === "default") return false;
        if (action === "flashlight") toggleFlashlight();
        else if (action === "screenshot") window.dispatchEvent(new CustomEvent("screenshot"));
        else if (action !== "none" && buttons.shouldLaunchApp()) open(action.slice(4));
        return true;
      } catch (e) {
        return false;
      }
    };

    watch();
  } catch (e) {}
})();
