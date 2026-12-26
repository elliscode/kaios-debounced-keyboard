// test_helpkey.mjs: tests media/helpkey.js (the Launcher's quick dial key
// and home screen arrow actions) with a stubbed SettingsObserver, window.open, flashlight and AppStore.
// Run: node tools/test_helpkey.mjs
import { existsSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";
import assert from "node:assert/strict";

const SRC = readFileSync(new URL("../media/helpkey.js", import.meta.url), "utf8");

function load(stored = {}, opts = {}) {
  const observers = {};
  const opened = [];
  const logs = [];
  const writes = [];
  const flash = { flashlightEnabled: false };
  const timers = [];
  const appStoreListeners = {};
  const window = {};
  const clock = { now: 1000000 };
  const ctx = {
    window,
    console: { log: (m) => logs.push(String(m)) },
    navigator: { b2g: { getFlashlightManager: () => Promise.resolve(flash) } },
    setInterval: (fn) => { timers.push(fn); return timers.length; },
    clearInterval: () => {},
    setTimeout: (fn) => { fn(); return 0; },
    clearTimeout: () => {},
    Date: { now: () => clock.now },
    Promise, JSON, Object, String,
    SettingsObserver: {
      observe(name, def, cb, observeOnly) {
        assert.equal(observeOnly, false);
        observers[name] = cb;
        cb(Object.prototype.hasOwnProperty.call(stored, name) ? stored[name] : def, name);
      },
      setValue(list) { writes.push(...list); return Promise.resolve(); },
    },
  };
  window.open = (url, target, features) => {
    if (opts.openThrows) throw new Error("boom");
    opened.push([url, target, features]);
  };
  if (opts.apps) {
    window.AppStore = { apps: opts.apps, on: (ev, fn) => { appStoreListeners[ev] = fn; } };
  }
  vm.createContext(ctx);
  vm.runInContext(SRC, ctx);
  return { window, observers, opened, logs, writes, flash, timers, appStoreListeners, clock };
}

const URL_CAM = "http://camera.localhost/manifest.webmanifest";
const URL_REC = "http://recorder.localhost/manifest.webmanifest";
let n = 0;
async function test(name, fn) { try { await fn(); } catch (e) { console.error("FAIL: " + name); throw e; } n++; }

await test("missing settings act as default (stock code runs)", () => {
  const t = load();
  for (const v of ["onepressed_true", "dblpressed", "triplepress", "longpressed"]) {
    assert.equal(t.window.__helpKey(v, false), false);
  }
  assert.equal(t.opened.length, 0);
});

await test("each pattern runs its own action", async () => {
  const t = load({
    "helpkey.action.single": "app:" + URL_CAM,
    "helpkey.action.double": "app:" + URL_REC,
    "helpkey.action.triple": "none",
    "helpkey.action.long": "flashlight",
  });
  assert.equal(t.window.__helpKey("onepressed_true", false), true);
  assert.equal(t.window.__helpKey("dblpressed", false), true);
  assert.equal(t.window.__helpKey("triplepress", false), true);
  assert.equal(t.window.__helpKey("longpressed", false), true);
  assert.deepEqual(t.opened.map((o) => o[0]), [URL_CAM, URL_REC]);
  assert.equal(t.opened[0][2], "kind=app,noopener=yes");
  await Promise.resolve(); await Promise.resolve();
  assert.equal(t.flash.flashlightEnabled, true);
  t.window.__helpKey("longpressed", false);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(t.flash.flashlightEnabled, false);
});

await test("default returns false, none returns true and does nothing", () => {
  const t = load({ "helpkey.action.single": "default", "helpkey.action.triple": "none" });
  assert.equal(t.window.__helpKey("onepressed_true", false), false);
  assert.equal(t.window.__helpKey("triplepress", false), true);
  assert.equal(t.opened.length, 0);
});

await test("lid closed, empty and unknown values go to the stock code", () => {
  const t = load({ "helpkey.action.single": "none" });
  for (const v of ["onepressed_false", "", "bogus", undefined, null, "toString"]) {
    assert.equal(t.window.__helpKey(v, false), false, String(v));
  }
});

await test("SOS on: double and long always go to the stock code", () => {
  const t = load({ "helpkey.action.double": "none", "helpkey.action.long": "app:" + URL_CAM,
    "helpkey.action.single": "none" });
  assert.equal(t.window.__helpKey("dblpressed", true), false);
  assert.equal(t.window.__helpKey("longpressed", true), false);
  assert.equal(t.window.__helpKey("onepressed_true", true), true);
  assert.equal(t.opened.length, 0);
});

await test("an action that throws still returns true and logs an error", () => {
  const t = load({ "helpkey.action.single": "app:" + URL_CAM }, { openThrows: true });
  assert.equal(t.window.__helpKey("onepressed_true", false), true);
  assert.ok(t.logs.some((l) => l.startsWith("[helpkey] error")));
});

await test("invalid stored values act as default", () => {
  const t = load({
    "helpkey.action.single": "app:javascript:alert(1)",
    "helpkey.action.double": "eval",
    "helpkey.action.triple": 42,
    "helpkey.action.long": "app:",
  });
  for (const v of ["onepressed_true", "dblpressed", "triplepress", "longpressed"]) {
    assert.equal(t.window.__helpKey(v, false), false);
  }
});

await test("a setting change applies on the next press", () => {
  const t = load();
  assert.equal(t.window.__helpKey("triplepress", false), false);
  t.observers["helpkey.action.triple"]("none");
  assert.equal(t.window.__helpKey("triplepress", false), true);
  t.observers["helpkey.action.triple"]("default");
  assert.equal(t.window.__helpKey("triplepress", false), false);
});

await test("publishes launchable apps, skipping system roles, bookmarks and duplicates", () => {
  const apps = [
    { type: "app", manifestUrl: URL_REC, displayName: "Recorder", manifest: { name: "Recorder" } },
    { type: "app", manifestUrl: "http://system.localhost/manifest.webmanifest", manifest: { role: "system" } },
    { type: "bookmark", manifestUrl: "https://example.com", displayName: "Ex" },
    { type: "folder", manifestUrl: "f", items: [
      { type: "app", manifestUrl: URL_CAM, manifest: { name: "Camera" } },
      { type: "app", manifestUrl: URL_REC, displayName: "Recorder" },
    ] },
  ];
  const t = load({}, { apps });
  t.timers[0]();
  assert.equal(t.writes.length, 1);
  assert.equal(t.writes[0].name, "helpkey.apps");
  assert.deepEqual(JSON.parse(t.writes[0].value), [
    { name: "Camera", manifestUrl: URL_CAM },
    { name: "Recorder", manifestUrl: URL_REC },
  ]);
  // Unchanged list: no second write. A new app: written again.
  t.appStoreListeners.change();
  assert.equal(t.writes.length, 1);
  apps.push({ type: "app", manifestUrl: "http://notes.localhost/manifest.webmanifest", displayName: "Notes" });
  t.appStoreListeners.change();
  assert.equal(t.writes.length, 2);
});

// ------------------------------------------------ home screen arrows
let sideMenus = 0;
const press = (t, key, extra = {}) => {
  const e = { key, repeat: false, prevented: false, preventDefault() { this.prevented = true; }, ...extra };
  return { handled: t.window.__homeKey(e, () => { sideMenus++; }), prevented: e.prevented };
};

await test("arrows: unset and invalid settings, and other keys, go to the stock code", () => {
  const t = load({ "homekey.action.left": "app:javascript:alert(1)", "homekey.action.up": 42 });
  for (const k of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Enter", "SoftLeft", "toString", undefined]) {
    assert.deepEqual(press(t, k), { handled: false, prevented: false }, String(k));
  }
  assert.equal(t.window.__homeKey(undefined), false);
});

await test("arrows: app, web page, flashlight and none", async () => {
  const t = load({
    "homekey.action.up": "app:" + URL_CAM,
    "homekey.action.down": "app:https://example.com/page?a=1",
    "homekey.action.left": "none",
    "homekey.action.right": "flashlight",
  });
  for (const k of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]) {
    assert.deepEqual(press(t, k), { handled: true, prevented: true });
  }
  assert.deepEqual(t.opened.map((o) => o[0]), [URL_CAM, "https://example.com/page?a=1"]);
  await Promise.resolve(); await Promise.resolve();
  assert.equal(t.flash.flashlightEnabled, true);
});

await test("arrows: key repeat and bounce are swallowed, a later press runs again", () => {
  const t = load({ "homekey.action.up": "app:" + URL_CAM });
  press(t, "ArrowUp");
  assert.equal(press(t, "ArrowUp").handled, true);
  assert.equal(press(t, "ArrowUp", { repeat: true }).handled, true);
  assert.equal(t.opened.length, 1);
  t.clock.now += 300;
  press(t, "ArrowUp");
  assert.equal(t.opened.length, 2);
});

await test("arrows: a throwing action is still handled; changes apply on the next press", () => {
  const t = load({ "homekey.action.up": "app:" + URL_CAM }, { openThrows: true });
  assert.equal(press(t, "ArrowUp").handled, true);
  assert.ok(t.logs.some((l) => l.startsWith("[helpkey] error")));
  t.observers["homekey.action.up"]("default");
  assert.equal(press(t, "ArrowUp").handled, false);
});

await test("arrows: sidemenu and quicksettings; the quick dial key rejects both", () => {
  const t = load({ "homekey.action.down": "sidemenu", "homekey.action.left": "quicksettings",
    "helpkey.action.single": "sidemenu", "helpkey.action.double": "quicksettings" });
  assert.equal(press(t, "ArrowDown").handled, true);
  assert.equal(sideMenus, 1);
  assert.equal(press(t, "ArrowLeft").handled, true);
  assert.equal(sideMenus, 1);
  assert.equal(t.opened.length, 0);
  assert.ok(!t.logs.some((l) => l.includes("error")));
  assert.equal(t.window.__helpKey("onepressed_true", false), false);
  assert.equal(t.window.__helpKey("dblpressed", false), false);
});

await test("hold OK: app, side menu; nothing when unset, invalid or throwing", () => {
  let menus = 0;
  const hold = (v, opts) => {
    const t = load(v === undefined ? {} : { "homekey.action.ok": v }, opts);
    t.window.__homeKeyHold(() => menus++);
    return t.opened.length;
  };
  assert.equal(hold("app:" + URL_CAM), 1);
  assert.equal(hold("app:https://example.com/voice"), 1);
  for (const v of [undefined, "default", "none", "quicksettings", "bogus"]) assert.equal(hold(v), 0);
  assert.equal(menus, 0);
  assert.equal(hold("sidemenu"), 0);
  assert.equal(menus, 1);
  hold("app:" + URL_CAM, { openThrows: true });
});

// ------------------------------------------------ System app side
const SYS = readFileSync(new URL("../media/homekey_system.js", import.meta.url), "utf8");
const SYS_UP = readFileSync(new URL("../media/homekey_up.js", import.meta.url), "utf8");
function loadSys(stored, observer, up) {
  const observers = {};
  const ctx = { window: {} };
  if (observer !== null) {
    ctx.SettingsObserver = observer || { observe(name, def, cb) {
      observers[name] = cb;
      cb(name in stored ? stored[name] : def, name);
    } };
  }
  vm.createContext(ctx);
  vm.runInContext((up ? SYS_UP : "") + SYS, ctx);
  return { key: ctx.window.__homeKeySys, observers, ctx };
}
const ALL = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "SoftLeft", "Backspace", "toString", undefined];

await test("system: stock keys when unset, invalid, without settings or when they throw", () => {
  for (const t of [loadSys({}), loadSys({ "homekey.action.down": "bogus" }), loadSys({}, null),
    loadSys({}, { observe() { throw new Error("boom"); } })]) {
    for (const k of ALL) assert.equal(t.key(k), k);
  }
});

await test("system: quicksettings moves to another arrow, and a remapped Down doesn't open it", () => {
  const t = loadSys({ "homekey.action.left": "quicksettings", "homekey.action.down": "flashlight",
    "homekey.action.up": "none" });
  assert.deepEqual(ALL.map(t.key), ["ArrowUp", "", "ArrowDown", "ArrowRight", "SoftLeft", "Backspace", "toString", undefined]);
  t.observers["homekey.action.down"]("default");
  assert.equal(t.key("ArrowDown"), "ArrowDown");
  t.observers["homekey.action.down"]("quicksettings");
  assert.equal(t.key("ArrowDown"), "ArrowDown");
});

await test("system, Iris: the stock arrow for quick settings is Up", () => {
  for (const k of ALL) assert.equal(loadSys({}, undefined, true).key(k), k);
  const t = loadSys({ "homekey.action.left": "quicksettings", "homekey.action.down": "none", "homekey.action.up": "none" }, undefined, true);
  assert.deepEqual(ALL.map(t.key), ["", "ArrowDown", "ArrowUp", "ArrowRight", "SoftLeft", "Backspace", "toString", undefined]);
});

// ------------------------------------------------ Iris Flip heart key
// Runs the phone's own hardware_buttons.js as built, when it's there.
const IRIS_SYSTEM = new URL("../build/iris-flip/system/application.zip", import.meta.url).pathname;
const FAV = existsSync(IRIS_SYSTEM)
  ? execFileSync("unzip", ["-p", IRIS_SYSTEM, "js/hardware_buttons.js"], { encoding: "utf8" }) : null;
if (!FAV) console.log("skip Iris heart key: no build/iris-flip/system");
else await test("heart key: stock, app, web page, none, locked, in a call", async () => {
  const run = async (action, { locked = false, calls = [], current = "http://launcher.localhost/m", observe } = {}) => {
    const got = [];
    const ctx = {
      console, setTimeout: () => 1, clearTimeout() {}, dump() {}, debug() {}, DUMP() {}, addEventListener() {},
      dispatchEvent: (e) => got.push(e.detail ? e.type + " " + e.detail.url : e.type),
      CustomEvent: class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } },
      BrowserKeyEventManager: class {}, WebActivity: class { constructor(n) { this.n = n; } start() { got.push("activity " + this.n); } },
      Service: { query: (q) => q === "locked" ? locked : q === "ScreenManager.lidOpened", request() {}, register() {}, currentApp: { manifestUrl: current } },
      AppsManager: { launch: (u) => got.push("launch " + u) },
      applications: { getByManifestURL: (u) => u === URL_CAM ? {} : null },
      SettingsObserver: { observe: observe || ((n, d, cb) => cb(n === "favkey.action.press" ? action : d)) },
      navigator: { b2g: { getFlashlightManager: async () => ({ set flashlightEnabled(v) { got.push("flashlight"); } }), telephony: { calls, conferenceGroup: { calls: [] } }, odmengineManager: { setPropertyValue: async () => {}, getPropertyValue: async () => "0" } } },
    };
    ctx.window = ctx;
    vm.createContext(ctx);
    vm.runInContext(FAV, ctx);
    ctx.hardwareButtons.state.process("favorites-button-press");
    await new Promise((r) => setTimeout(r, 2));
    return got;
  };
  const STOCK = ["activity favorite"];
  for (const a of ["default", undefined, "bogus", "app:javascript:alert(1)"]) assert.deepEqual(await run(a), STOCK);
  assert.deepEqual(await run("none", { observe() { throw new Error("boom"); } }), STOCK);
  assert.deepEqual(await run("app:" + URL_CAM), ["launch " + URL_CAM]);
  assert.deepEqual(await run("app:" + URL_CAM, { current: URL_CAM }), []);
  assert.deepEqual(await run("app:https://example.com/a"), ["webapps-launch https://example.com/a"]);
  assert.deepEqual(await run("none"), []);
  assert.deepEqual(await run("flashlight"), ["flashlight"]);
  assert.deepEqual(await run("screenshot"), ["screenshot"]);
  assert.deepEqual(await run("app:" + URL_CAM, { locked: true }), []);
  assert.deepEqual(await run("app:" + URL_CAM, { calls: [{}] }), []);
  // In a call (the call screen too): a screenshot and the flashlight still work.
  assert.deepEqual(await run("screenshot", { calls: [{}] }), ["screenshot"]);
  assert.deepEqual(await run("flashlight", { calls: [{}] }), ["flashlight"]);
  assert.deepEqual(await run("default", { calls: [{}] }), []);
  assert.deepEqual(await run("none", { calls: [{}] }), []);
});

// ------------------------------------------------ BLU B300V side key
const BLU = readFileSync(new URL("../media/helpkey_blu.js", import.meta.url), "utf8");
const PRESSED = "accessibilitymode.helpkey.pressed", TRIPLE = "quickdialmode.camera.keypress";
function loadBlu(stored, unread = []) {
  const obs = {}, opened = [], writes = [], clock = { now: 1000000 };
  const ctx = {
    window: { open: (u) => opened.push(u) }, navigator: {}, console: { log() {} },
    setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {},
    Date: { now: () => clock.now },
    SettingsObserver: { observe(name, def, cb, only) {
      (obs[name] = obs[name] || []).push(cb);
      if (!only && !unread.includes(name)) cb(name in stored ? stored[name] : def, name);
    }, setValue(list) { writes.push(...list); return Promise.resolve(); } },
  };
  vm.createContext(ctx);
  vm.runInContext(SRC + BLU, ctx);
  return { opened, obs, clock, writes, window: ctx.window, set: (name, v) => obs[name].forEach((f) => f(v, name)) };
}
const ACTIONS = { "helpkey.action.single": "app:http://one.localhost/m", "helpkey.action.double": "app:http://two.localhost/m",
  "helpkey.action.triple": "app:http://three.localhost/m", "helpkey.action.long": "app:http://long.localhost/m" };
const ALL_PRESSES = ["onepressed_true", "dblpressed", "longpressed"];

await test("blu: 1 press, 2 presses and long press run once each; other values don't", () => {
  const t = loadBlu(ACTIONS);
  assert.deepEqual(t.opened, []);
  for (const v of [...ALL_PRESSES, "onepressed_false", "nolongpressed", "", undefined]) t.set(PRESSED, v);
  assert.deepEqual(t.opened, ["http://one.localhost/m", "http://two.localhost/m", "http://long.localhost/m"]);
});

await test("blu: SOS on, or not read yet, leaves those presses to the stock code", () => {
  const on = { ...ACTIONS, "accessibilitymode.enabled": true, "iceinformation.soscallon": true };
  for (const t of [loadBlu(on), loadBlu(ACTIONS, ["iceinformation.soscallon"]), loadBlu(ACTIONS, ["accessibilitymode.enabled"])]) {
    ALL_PRESSES.forEach((v) => t.set(PRESSED, v));
    assert.deepEqual(t.opened, []);
  }
  const t = loadBlu(on);
  t.set("iceinformation.soscallon", false);
  t.set(PRESSED, "dblpressed");
  assert.equal(t.opened.length, 1);
});

await test("blu: a triple press runs once however many watchers ask, and again next time", () => {
  const t = loadBlu(ACTIONS);
  const stock = () => { for (let i = 0; i < 9; i++) assert.equal(t.window.__helpKeyTriple(), true); };
  t.set(TRIPLE, "triplepress"); stock();
  t.set(TRIPLE, "noqdpress");
  assert.equal(t.opened.length, 1);
  t.clock.now += 1500;
  stock(); t.set(TRIPLE, "triplepress");
  assert.equal(t.opened.length, 2);
});

await test("blu: triple on default, or without helpkey.js, leaves quick dial to the stock code", () => {
  const t = loadBlu({});
  assert.equal(t.window.__helpKeyTriple(), false);
  assert.equal(t.window.__helpKeyTriple(), false);
  const ctx = { window: {} };
  vm.createContext(ctx);
  vm.runInContext(BLU, ctx);   // no SettingsObserver, no __helpKey
  assert.equal(ctx.window.__helpKeyTriple(), false);
});

await test("blu: flashlight lights the outside screen (writes extlight.toggle, a new value each time)", () => {
  const t = loadBlu({ "helpkey.action.single": "flashlight", "homekey.action.up": "flashlight" });
  t.set(PRESSED, "onepressed_true");
  t.clock.now += 1000;
  assert.equal(t.window.__homeKey({ key: "ArrowUp", preventDefault() {} }, () => {}), true);
  assert.deepEqual(t.writes.map((w) => w.name), ["extlight.toggle", "extlight.toggle"]);
  assert.notEqual(t.writes[0].value, t.writes[1].value);
});

// ------------------------------------------------ "Screenshot" on the side key
await test("launcher: side key screenshot counts as handled, runs nothing; arrows don't take it", () => {
  const t = load({ "helpkey.action.double": "screenshot", "helpkey.action.triple": "screenshot",
    "homekey.action.up": "screenshot" });
  assert.equal(t.window.__helpKey("dblpressed", false), true);
  assert.equal(t.window.__helpKey("triplepress", false), true);   // no Quick Dial dialog
  assert.equal(t.window.__helpKey("dblpressed", true), false);    // SOS wins
  assert.equal(t.opened.length, 0);
  assert.equal(t.writes.length, 0);
  assert.equal(t.window.__homeKey({ key: "ArrowUp", preventDefault() {} }, () => {}), false); // stock
});

const SHOT = readFileSync(new URL("../media/screenshot_system.js", import.meta.url), "utf8");
function loadShot(stored, { unread = [], throwing = false } = {}) {
  const obs = {}, shots = [], clock = { now: 5000000 };
  const ctx = {
    Date: { now: () => clock.now }, Object,
    CustomEvent: class { constructor(t) { this.type = t; } },
    SettingsObserver: { observe(name, def, cb, only) {
      if (throwing) throw new Error("boom");
      (obs[name] = obs[name] || []).push(cb);
      if (!only && !unread.includes(name)) cb(name in stored ? stored[name] : def, name);
    } },
  };
  ctx.window = { dispatchEvent: (e) => shots.push(e.type) };
  vm.createContext(ctx);
  vm.runInContext(SHOT, ctx);
  const set = (name, v) => (obs[name] || []).forEach((cb) => cb(v, name));
  return { shots, set, clock, obs };
}
const SOS_OFF = { "accessibilitymode.enabled": false, "iceinformation.soscallon": false };

await test("system: side key screenshot for the chosen pattern only", () => {
  const t = loadShot({ ...SOS_OFF, "helpkey.action.double": "screenshot" });
  t.set(PRESSED, "onepressed_true"); t.clock.now += 5000;
  t.set(PRESSED, "longpressed"); t.clock.now += 5000;
  t.set("quickdialmode.help.keypress", "triplepress"); t.clock.now += 5000;
  assert.deepEqual(t.shots, []);
  t.set(PRESSED, "dblpressed");
  assert.deepEqual(t.shots, ["screenshot"]);
  t.clock.now += 5000;
  t.set(PRESSED, "dblpressed");                   // the same value again: a new press
  assert.equal(t.shots.length, 2);
  t.set(PRESSED, "dblpressed");                   // written twice for one press
  assert.equal(t.shots.length, 2);
  t.set(PRESSED, "onepressed_false");             // BLU lid closed: the outside light
  assert.equal(t.shots.length, 2);
});

await test("system: 3 presses on both phones' settings; changes apply live", () => {
  const t = loadShot({ ...SOS_OFF, "helpkey.action.triple": "screenshot" });
  t.set("quickdialmode.help.keypress", "triplepress");   // Nokia
  t.clock.now += 5000;
  t.set(TRIPLE, "triplepress");                          // BLU
  assert.equal(t.shots.length, 2);
  t.set("helpkey.action.triple", "none");
  t.clock.now += 5000;
  t.set(TRIPLE, "triplepress");
  assert.equal(t.shots.length, 2);
  t.set("helpkey.action.single", "screenshot");
  t.set(PRESSED, "onepressed_true");
  assert.equal(t.shots.length, 3);
});

await test("system: SOS on or unread leaves 1, 2, long alone; 3 presses still count", () => {
  const all = { "helpkey.action.single": "screenshot", "helpkey.action.double": "screenshot",
    "helpkey.action.long": "screenshot", "helpkey.action.triple": "screenshot" };
  for (const t of [loadShot({ ...all, "accessibilitymode.enabled": true, "iceinformation.soscallon": true }),
                   loadShot(all, { unread: ["iceinformation.soscallon"] })]) {
    for (const v of ["onepressed_true", "dblpressed", "longpressed"]) { t.set(PRESSED, v); t.clock.now += 5000; }
    assert.deepEqual(t.shots, []);
    t.set(TRIPLE, "triplepress");
    assert.deepEqual(t.shots, ["screenshot"]);
  }
});

await test("system: nothing set, junk values, a throwing SettingsObserver: no shot, no throw", () => {
  const t = loadShot({ ...SOS_OFF, "helpkey.action.double": "app:javascript:x" });
  for (const v of ["dblpressed", "onepressed_true", "triplepress", "longpressed", "", null, "toString"]) {
    t.set(PRESSED, v); t.clock.now += 5000;
  }
  assert.deepEqual(t.shots, []);
  loadShot({}, { throwing: true });
});

await test("system: nothing that blocks (no storage, no sync XHR)", () => {
  const code = SHOT.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /sessionStorage|localStorage|indexedDB|XMLHttpRequest/);
});

console.log(`test_helpkey: ${n} tests passed`);
