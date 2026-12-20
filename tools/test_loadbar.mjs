// test_loadbar.mjs: a web page opened in the pre-made window (BLU, Iris Flip)
// must clear its loading state, also when it finishes loading before the first
// paint. Runs each phone's own window code (KaiOS's, not committed), stock and
// as built: make system DEVICE=blu-b300v (or iris-flip)
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const root = path.join(import.meta.dirname, '..');
const read = (zip, name) => execFileSync('unzip', ['-p', zip, name], { encoding: 'utf8', maxBuffer: 1 << 26 });

function run(zip, paintedFirst) {
  const w = {
    console, setTimeout() {}, CustomEvent: class { constructor(t, o) { this.type = t; Object.assign(this, o); } },
    document: { getElementById: () => null },
    OrientationManager: { isDefaultPortrait: () => true },
    dispatchEvent() {}, addEventListener() {}, performance: { mark() {} },
    libSession: { session: { connected: true } }, location: { protocol: 'chrome:' },
    AppOrigin: { getManifestURL: (n) => `http://${n}.localhost/manifest.webmanifest`, getOrigin: (n) => `http://${n}.localhost` },
    Service: { query: () => false, request() {} }, applications: { getByManifestURL: () => null },
    ManifestHelper: class { constructor() { this.name = ''; } }, BaseUI: class {}, BrowserMixin: {},
  };
  w.window = w.self = w;
  vm.createContext(w);
  for (const f of ['js/browser_config_helper.js', 'js/app_window.js', 'js/preallocated_app_window.js'])
    vm.runInContext(read(zip, f), w, { filename: f });

  // The pre-made window as it is after its blank page: drawn, still "loading".
  const webView = { setAttribute() {}, dataset: {}, currentURI: 'about:blank' };
  const el = { style: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, dispatchEvent() {} };
  const win = Object.create(w.PreallocatedAppWindow.prototype);
  Object.assign(win, { browser: { element: webView }, iframe: webView, element: el, browserContainer: el, loading: true });
  for (const m of ['getIconForSplash', 'generateID', 'toggleClasses', 'installSubComponents', 'determineRotationDegree', 'publish', 'debug', 'isFullScreen'])
    win[m] = () => {};
  win.getRootWindow = () => win;
  win.isBrowser = () => true;

  win.reuse(new w.BrowserConfigHelper({ url: 'http://example.test/' }, 'webapps-launch'));
  win._handle_loadstart({});
  webView.currentURI = 'http://example.test/';
  if (paintedFirst) win._handle_documentfirstpaint();
  let error = null;
  try { win._handle_loadend({ detail: {} }); } catch (e) { error = e.message; }
  return { stuck: win.loading, error };
}

let bad = 0, ran = 0;
for (const device of ['blu-b300v', 'iris-flip']) {
const STOCK = path.join(root, `vendor/${device}/system/application.zip`);
const BUILT = path.join(root, `build/${device}/system/application.zip`);
if (!fs.existsSync(STOCK) || !fs.existsSync(BUILT)) {
  console.log(`skip ${device}: no System app in vendor/ or build/`);
  continue;
}
ran++;
for (const [name, zip, painted, stuck] of [
  ['stock, painted first', STOCK, true, false], ['stock, loaded first', STOCK, false, true],
  ['built, painted first', BUILT, true, false], ['built, loaded first', BUILT, false, false]]) {
  const r = run(zip, painted);
  const ok = r.stuck === stuck;
  if (!ok) bad++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${device}, ${name}: bar ${r.stuck ? 'stuck' : 'hidden'}${r.error ? ` (${r.error})` : ''}`);
}
}
if (bad) process.exit(1);
console.log(`test_loadbar: ${ran ? 'passed' : 'skipped'}`);
