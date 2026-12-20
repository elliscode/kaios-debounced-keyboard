/* clatfix_system.js: keeps MMS working after clatd has run (BLU B300V).
 *
 * The bug is in Gecko's NetworkManager.jsm (omni.ja, read-only system
 * partition); see NOTES.md, "BLU: MMS downloads fail until a reboot". After
 * clatd stops, IPv4 host routes still go to its interface (v4-rmnet_dataN),
 * which no longer exists, and the MMS transaction is cancelled.
 *
 * The System app's main page is a chrome:// document with chrome privileges,
 * so it can load that module and wrap one method of the running service. This
 * changes memory only and is done again on every start. Prepended to
 * js/homescreen_handler.js by tools/build_media_apps.py.
 *
 * Before IPv4 host routes are added or removed, the remembered clatd
 * interface is dropped when clatd isn't running, or when the connection has an
 * IPv4 gateway of its own. Otherwise the stock code runs unchanged.
 *
 * Nothing here may throw: a System app that doesn't start means a factory
 * reset. On any error the stock method runs as before.
 * Test: tools/test_clatfix.mjs.
 */
(function () {
  try {
    var mod = ChromeUtils.import("resource://gre/modules/NetworkManager.jsm");
    // The page's own console and dump don't reach logcat; a module's dump does.
    var log = function (s) {
      try {
        Components.utils.getGlobalForObject(mod.NetworkManager).dump("[clatfix] " + s + "\n");
      } catch (e) {}
    };
    var proto = mod.NetworkManager.prototype;
    var stock = proto._setHostRoutes;
    if (typeof stock !== "function") {
      log("no _setHostRoutes: not installed");
      return;
    }
    if (stock.__clatfix) return;

    var isIPv4 = function (a) {
      return typeof a === "string" && /^\d{1,3}(\.\d{1,3}){3}$/.test(a);
    };

    var patched = function (doAdd, ipAddresses, networkName, gateways) {
      var link = null;
      var name = null;
      try {
        link = this.networkNat464Links[networkName];
        name = link && link.nat464Iface;
        if (name) {
          var info = link.stackedLinkInfo;
          var clatGateways = (info && info.gateways) || [];
          var own = (gateways || []).some(function (g) {
            return isIPv4(g) && clatGateways.indexOf(g) < 0;
          });
          if (!link.isStarted() || own) {
            link.nat464Iface = null;
            log("IPv4 routes on " + networkName + " instead of " + name);
          } else {
            name = null;
          }
        }
      } catch (e) {
        name = null;
      }
      try {
        // The interface is picked before the first await, so it can be put
        // back right after the call.
        return stock.apply(this, arguments);
      } finally {
        // clatd still runs: its own cleanup needs the name.
        if (name && link.isStarted()) link.nat464Iface = name;
      }
    };
    patched.__clatfix = true;
    proto._setHostRoutes = patched;
    log("installed");
  } catch (e) {}
})();
