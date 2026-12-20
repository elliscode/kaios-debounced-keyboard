// test_devices.mjs: for each directory in devices/, the shared files in app/
// plus that device's stock files form a complete keyboard, and our wrappers
// attach to that device's Keypad and T9Mode.
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import assert from "node:assert";

const ROOT = path.join(import.meta.dirname, "..");
const walk = (d) => !fs.existsSync(d) ? [] : fs.readdirSync(d, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile() && e.name !== ".DS_Store")
  .map((e) => path.relative(d, path.join(e.parentPath, e.name)));
const shared = new Set(walk(path.join(ROOT, "app")));

// A DOM node good enough for scripts that only run their top level here.
function stubNode() {
  return new Proxy(function () {}, {
    get: (t, k) => k === Symbol.toPrimitive ? () => "" : k in t ? t[k] : stubNode(),
    set: (t, k, v) => { t[k] = v; return true; },
    apply: () => stubNode(),
    construct: () => stubNode(),
  });
}

function load(dev) {
  const log = [];
  const w = {
    document: stubNode(), navigator: { b2g: {} }, location: { href: "http://keyboard.localhost/" },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    console: { log: (m) => log.push(m), warn() {}, error() {} },
    addEventListener() {}, removeEventListener() {}, dispatchEvent() {},
    setTimeout: () => 0, clearTimeout() {}, setInterval: () => 0, clearInterval() {},
    KeyboardEvent: {}, CustomEvent: function () {}, XMLHttpRequest: function () {},
  };
  w.window = w.self = w;
  vm.createContext(w);
  const html = fs.readFileSync(path.join(ROOT, "app/index.html"), "utf8");
  const scripts = [...html.matchAll(/<script[^>]*src="(js\/[^"]+)"/g)].map((m) => m[1]);
  assert(scripts.length > 10, "index.html lists the scripts");
  const before = {};
  for (const s of scripts) {
    const own = path.join(dev, "keyboard", s);
    const file = fs.existsSync(own) ? own : path.join(ROOT, "app", s);
    assert(fs.existsSync(file), `index.html needs ${s}, which neither app/ nor the device has`);
    if (s === "js/debounce_core.js") {
      before.key = w.Keypad.prototype.handleKeyEvent;
      before.monitor = w.Keypad.prototype._monitor;
      before.process = w.T9Mode.prototype.process;
      before.render = w.T9Mode.prototype._render;
    }
    if (s === "js/keyboard_app.js") continue;   // starts the app
    vm.runInContext(fs.readFileSync(file, "utf8"), w, { filename: s });
  }
  return { w, before };
}

let n = 0;
const devices = fs.readdirSync(path.join(ROOT, "devices"))
  .filter((d) => fs.existsSync(path.join(ROOT, "devices", d, "device.json")));
assert(devices.length >= 2);
for (const d of devices) {
  const dev = path.join(ROOT, "devices", d);
  JSON.parse(fs.readFileSync(path.join(dev, "device.json"), "utf8"));
  for (const f of walk(path.join(dev, "keyboard"))) assert(!shared.has(f), `${d}: ${f} is also in app/`);
  for (const f of walk(path.join(dev, "append"))) assert(shared.has(f), `${d}: append/${f} has no shared file`);

  const { w, before } = load(dev);
  for (const k of ["key", "monitor", "process", "render"]) assert.equal(typeof before[k], "function", `${d}: stock ${k}`);
  assert.notEqual(w.Keypad.prototype.handleKeyEvent, before.key, `${d}: debounce attached`);
  assert.notEqual(w.Keypad.prototype._monitor, before.monitor, `${d}: voice typing attached`);
  assert.notEqual(w.T9Mode.prototype.process, before.process, `${d}: prediction attached (process)`);
  assert.notEqual(w.T9Mode.prototype._render, before.render, `${d}: prediction attached (render)`);
  for (const m of ["_endComposing", "_scroll", "_focus"]) assert.equal(typeof w.T9Mode.prototype[m], "function", `${d}: T9Mode.${m}`);
  for (const m of ["_finish", "isInputEmpty"]) assert.equal(typeof w.Keypad.prototype[m], "function", `${d}: Keypad.${m}`);
  console.log(`ok   ${d}: complete, all wrappers attached`);
  n++;
}
console.log(`test_devices: ${n} devices passed`);
