// test_helpkey_config.mjs: runs app/js/helpkey_config.js (Quick dial key, Home
// screen keys, Side menu) against the ids in app/config.html, with a stubbed
// DOM and settings service. Run: node tools/test_helpkey_config.mjs
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const read = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const HTML = read("app/config.html");
const SRC = read("app/js/helpkey_config.js");
const DEV = { nokia: read("devices/nokia-2780/keyboard/js/device_info.js"), blu: read("devices/blu-b300v/keyboard/js/device_info.js"),
  iris: read("devices/iris-flip/keyboard/js/device_info.js"), n2760: read("devices/nokia-2760/keyboard/js/device_info.js") };
const settle = () => new Promise((r) => setTimeout(r, 5));
const m = (h) => `http://${h}.localhost/manifest.webmanifest`;
const SIDE = "home.customization.sidemenu";
const STOCK = [m("contact"), "http://cached.localhost/maps/manifest.webmanifest", m("googlesearch"), m("youtube"), m("settings")];

async function page(store, dev = "nokia", extra = {}) {
  const els = {};
  for (const [, id] of HTML.matchAll(/id="([^"]+)"/g)) {
    assert.ok(!els[id], "duplicate id " + id);
    els[id] = {
      options: [], value: "", textContent: "", listeners: {}, style: {}, parentNode: { style: {} },
      addEventListener(e, f) { this.listeners[e] = f; },
      appendChild(c) { this.options.push(c); },
      removeChild() { this.options.shift(); },
      get firstChild() { return this.options[0]; },
    };
  }
  const window = {
    libSession: { initService: async () => {} },
    SettingsObserver: {
      init() {},
      getValue: async (n) => store[n],
      // Like the settings service: values go through JSON.
      setValue: async (l) => { l.forEach((x) => { store[x.name] = JSON.parse(JSON.stringify(x.value)); }); },
    },
    ...extra,
  };
  vm.runInNewContext(DEV[dev] + SRC, {
    window, setTimeout: () => 0, clearTimeout() {},
    document: { getElementById: (i) => els[i] || null, createElement: () => ({}), querySelector: () => null },
  });
  await settle();
  const slots = () => [1, 2, 3, 4, 5].map((i) => els["sm-" + i].value);
  const click = async (id) => { els[id].listeners.click(); await settle(); };
  return { els, slots, click, window, status: (p) => els[p + "-status"].textContent };
}
const APPS = JSON.stringify([{ name: "Camera", manifestUrl: m("camera") }, { name: "Contacts", manifestUrl: m("contact") }]);

let n = 0;
async function test(name, fn) { try { await fn(); } catch (e) { console.error("FAIL: " + name); throw e; } n++; }

await test("side menu: unset or unusable settings show the stock list", async () => {
  for (const v of [undefined, null, "x", [], [{ manifestUrl: m("camera") }], Array(6).fill({ manifestUrl: m("camera") })]) {
    const p = await page({ "helpkey.apps": APPS, [SIDE]: v });
    assert.deepEqual(p.slots(), STOCK);
    assert.match(p.status("sm"), /stock list/);
  }
});

await test("side menu: saves exactly 5 {name, manifestUrl} and loads them again", async () => {
  const store = { "helpkey.apps": APPS };
  let p = await page(store);
  p.els["sm-2"].value = m("camera");
  p.els["sm-5"].value = m("search");
  await p.click("sm-save");
  assert.equal(p.status("sm"), "Saved. Reboot the phone to see it.");
  assert.equal(store[SIDE].length, 5);
  assert.deepEqual(store[SIDE][1], { name: "Camera", manifestUrl: m("camera") });
  const want = [STOCK[0], m("camera"), STOCK[2], STOCK[3], m("search")];
  assert.deepEqual(store[SIDE].map((a) => a.manifestUrl), want);
  p = await page(store);
  assert.deepEqual(p.slots(), want);
  await p.click("sm-defaults");
  await p.click("sm-save");
  assert.deepEqual(store[SIDE].map((a) => a.manifestUrl), STOCK);
});

await test("side menu: an empty slot or the same app twice isn't saved", async () => {
  const store = { "helpkey.apps": APPS };
  const p = await page(store);
  p.els["sm-3"].value = STOCK[0];
  await p.click("sm-save");
  assert.match(p.status("sm"), /more than one slot/);
  p.els["sm-3"].value = "";
  await p.click("sm-save");
  assert.match(p.status("sm"), /slot 3/);
  assert.equal(store[SIDE], undefined);
});

await test("side menu: one choice per app, with Browser", async () => {
  const p = await page({ "helpkey.apps": APPS });
  const urls = p.els["sm-1"].options.map((o) => o.value);
  assert.equal(new Set(urls).size, urls.length);
  assert.ok(urls.includes(m("search")) && urls.includes(m("camera")));
});

await test("arrows and quick dial key: load, save, extra choices on arrows only", async () => {
  const store = { "helpkey.apps": APPS, "helpkey.action.single": "flashlight", "homekey.action.left": "quicksettings" };
  const p = await page(store);
  assert.equal(p.els["hk-single"].value, "flashlight");
  assert.equal(p.els["ak-left"].value, "quicksettings");
  assert.ok(!p.els["hk-single"].options.some((o) => o.value === "sidemenu" || o.value === "quicksettings"));
  p.els["ak-up"].value = "__other__";
  p.els["ak-up-url"].value = "example.com";
  await p.click("ak-save");
  assert.match(p.status("ak"), /Not saved/);
  p.els["ak-up-url"].value = "https://example.com/x";
  await p.click("ak-save");
  assert.match(p.status("ak"), /^Saved/);
  assert.equal(store["homekey.action.up"], "app:https://example.com/x");
  assert.equal(store["helpkey.action.single"], "flashlight");
});

await test("blu: its own stock side menu and labels, flashlight = outside screen light", async () => {
  const store = { "helpkey.apps": APPS, "helpkey.action.single": "flashlight" };
  const p = await page(store, "blu");
  assert.deepEqual(p.slots(), [m("whatsapp"), m("facebook"), m("youtube"), "http://cached.localhost/maps/manifest.webmanifest", m("assistant")]);
  assert.match(p.els["ak-up-label"].textContent, /TracFone/);
  for (const id of ["hk-single", "ak-up"]) {
    const o = p.els[id].options.find((x) => x.value === "flashlight");
    assert.ok(o && /Outside screen light/.test(o.textContent));
  }
  assert.equal(p.els["hk-single"].value, "flashlight");
  await p.click("sm-save");
  assert.equal(store[SIDE][0].name, "WhatsApp");
  assert.match((await page({})).els["ak-up-label"].textContent, /flashlight/);
});

await test("screenshot: side key and heart key only, not home screen keys", async () => {
  const has = (p, id) => p.els[id].options.some((o) => o.value === "screenshot" && /screenshot/i.test(o.textContent));
  for (const dev of [undefined, "blu"]) {
    const store = { "helpkey.apps": APPS, "helpkey.action.double": "screenshot" };
    const p = await page(store, dev);
    for (const k of ["single", "double", "triple", "long"]) assert.ok(has(p, "hk-" + k), (dev || "nokia") + " hk-" + k);
    for (const k of ["up", "down", "left", "right"]) assert.ok(!has(p, "ak-" + k), (dev || "nokia") + " ak-" + k);
    assert.equal(p.els["hk-double"].value, "screenshot");
    await p.click("hk-save");
    assert.equal(store["helpkey.action.double"], "screenshot");
  }
  const store = { "helpkey.apps": APPS };
  const p = await page(store, "iris");
  assert.ok(has(p, "fk-press"));
  assert.ok(!has(p, "ok-ok") && !has(p, "ak-up"));
  p.els["fk-press"].value = "screenshot";
  await p.click("fk-save");
  assert.equal(store["favkey.action.press"], "screenshot");
});

await test("browser start page: shows the stored page, saves empty for pinned sites", async () => {
  const HOME = "browser.homepage.url", store = { [HOME]: "https://www.google.com/" };
  const p = await page(store, "blu");
  assert.equal(p.els["bh-page"].value, "__other__");
  assert.equal(p.els["bh-page-url"].value, "https://www.google.com/");
  p.els["bh-page-url"].value = "example";
  await p.click("bh-save");
  assert.match(p.status("bh"), /Not saved/);
  assert.equal(store[HOME], "https://www.google.com/");
  p.els["bh-page"].value = "pinned";
  await p.click("bh-save");
  assert.match(p.status("bh"), /^Saved\. Reboot/);
  assert.equal(store[HOME], "");
  assert.equal((await page({})).els["bh-page"].value, "pinned");
});

await test("message sent sound: unset shows On, saves a boolean", async () => {
  const KEY = "message.sent-sound.enabled", store = {};
  let p = await page(store, "blu");
  assert.equal(p.els["ms-sound"].value, "on");
  p.els["ms-sound"].value = "off";
  await p.click("ms-save");
  assert.match(p.status("ms"), /^Saved\. Applies/);
  assert.equal(store[KEY], false);
  p = await page(store, "iris");
  assert.equal(p.els["ms-sound"].value, "off");
  p.els["ms-sound"].value = "on";
  await p.click("ms-save");
  assert.equal(store[KEY], true);
});

await test("notification tone: None warns about the reboot, Make silent stores a real address", async () => {
  const T = "notification.ringtone", store = { [T]: null, [T + ".name"]: { l10nID: "ringtone-none" } };
  const p = await page(store, "blu");
  assert.match(p.els["nt-now"].textContent, /default tone at the next reboot/);
  await p.click("nt-silent");
  assert.equal(store[T], "http://keyboard.localhost/sounds/silent.ogg");
  assert.equal(store[T + ".name"], "Silent");
  assert.equal(store[T + ".id"], "none:none");
  assert.match(p.status("nt"), /stays after a reboot/);
  assert.match(p.els["nt-now"].textContent, /silent/);
  store[T] = "http://shared.localhost/resources/media/notifications/BLU_Message3.ogg";
  assert.equal((await page(store, "iris")).els["nt-now"].textContent, "Now: BLU_Message3.ogg.");
});

await test("Iris: no quick dial section; the rest loads and saves", async () => {
  const store = { "helpkey.apps": APPS };
  const p = await page(store, "iris");
  assert.equal(p.els["hk-section"].style.display, "none");
  assert.equal(p.els["hk-single"].options.length, 0);
  assert.equal((await page({}, "blu")).els["hk-section"].style.display, undefined);
  assert.match(p.status("ak"), /^Loaded/);
  p.els["ak-up"].value = "none";
  await p.click("ak-save");
  assert.equal(store["homekey.action.up"], "none");
  p.els["ok-ok"].value = "__other__";
  p.els["ok-ok-url"].value = "https://example.com/voice";
  await p.click("ok-save");
  assert.equal(store["homekey.action.ok"], "app:https://example.com/voice");
  assert.match(p.status("fk"), /^Loaded/);
  p.els["fk-press"].value = "app:" + m("camera");
  await p.click("fk-save");
  assert.equal(store["favkey.action.press"], "app:" + m("camera"));
  assert.match(p.status("fk"), /System app/);
  assert.equal((await page({}, "blu")).els["fk-section"].style.display, "none");
  assert.equal((await page({}, "blu")).els["ok-section"].style.display, "none");
});

await test("outside screen light: BLU only; saves the timeout in seconds, 0 = never", async () => {
  for (const dev of ["nokia", "iris"]) assert.equal((await page({}, dev)).els["xl-section"].style.display, "none");
  const store = {};
  let p = await page(store, "blu");
  assert.equal(p.els["xl-section"].style.display, undefined);
  assert.equal(p.els["xl-timeout"].value, "180");
  assert.deepEqual(p.els["xl-timeout"].options.map((o) => o.value), ["60", "180", "300", "600", "0"]);
  p.els["xl-timeout"].value = "0";
  await p.click("xl-save");
  assert.strictEqual(store["extlight.timeout"], 0);
  assert.match(p.status("xl"), /^Saved/);
  p = await page(store, "blu");
  assert.equal(p.els["xl-timeout"].value, "0");
  store["extlight.timeout"] = 42;
  p = await page(store, "blu");
  assert.equal(p.els["xl-timeout"].value, "180");
});

await test("nokia 2760: its own side menu list and the 2780's key sections", async () => {
  const p = await page({ "helpkey.apps": APPS }, "n2760");
  assert.deepEqual(p.slots(), [m("contact"), "http://cached.localhost/maps/manifest.webmanifest", m("fm"), m("youtube"), m("settings")]);
  assert.match(p.status("sm"), /stock list/);
  assert.ok(p.els["hk-single"].options.some((o) => o.value === "screenshot"), "side key offers screenshot");
});

await test("dialer cooldown: the 123 cooldown goes to dialer.debounce.cooldown", async () => {
  const DIAL = "dialer.debounce.cooldown";
  const saved = (vals) => ({ DebounceConfig: { readLocal: () => !!vals, values: vals } });
  // Synced when the page connects, from what the keyboard saved.
  let store = {};
  await page(store, "nokia", saved({ enabled: true, COOLDOWN_123: 200 }));
  assert.equal(store[DIAL], 200);
  store = {};
  await page(store, "blu", saved({ enabled: false, COOLDOWN_123: 200 }));
  assert.equal(store[DIAL], 0);
  // Nothing saved yet, or no DebounceConfig: nothing written (dialer default).
  store = {};
  await page(store, "iris", saved(null));
  assert.ok(!(DIAL in store));
  await page(store, "iris");
  assert.ok(!(DIAL in store));
  // A save writes the new value and reports it; junk writes nothing.
  const p = await page(store, "nokia", saved({ enabled: true, COOLDOWN_123: 125 }));
  assert.equal(await p.window.__syncDialCooldown({ enabled: true, COOLDOWN_123: 300 }), 300);
  assert.equal(store[DIAL], 300);
  assert.equal(await p.window.__syncDialCooldown({ enabled: true, COOLDOWN_123: "x" }), null);
  assert.equal(await p.window.__syncDialCooldown({ enabled: true, COOLDOWN_123: 5000 }), null);
  assert.equal(store[DIAL], 300);
});

console.log(`test_helpkey_config: ${n} tests passed`);
