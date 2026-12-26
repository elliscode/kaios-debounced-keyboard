// test_nokia2760.mjs: the Nokia 2760 Flip's built System and Launcher
// (python3 tools/build_media_apps.py --device nokia-2760 system launcher).
// Skipped when they aren't built (they need vendor/nokia-2760/, gitignored).
// Run: node tools/test_nokia2760.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import vm from "node:vm";

const zip = (app) => new URL(`../build/nokia-2760/${app}/application.zip`, import.meta.url).pathname;
const read = (app, file) => execFileSync("unzip", ["-p", zip(app), file], { encoding: "utf8", maxBuffer: 64 << 20 });
const list = (app) => execFileSync("unzip", ["-Z1", zip(app)], { encoding: "utf8" });
const once = (s, part, what) => assert.equal(s.split(part).length, 2, what + " once");
let n = 0;

if (!existsSync(zip("system"))) console.log("skip system: build/nokia-2760/system not built");
else {
  const browser = read("system", "js/browser_settings.js");
  assert.ok(!browser.includes("m.tracfone.com"), "browser start page: no TracFone default");
  once(browser, 'this.homepageUrl=e&&e||""', "empty start page = pinned sites");
  assert.ok(!list("system").includes("Nokia_N139DL_TF_PDG"), "TracFone shutdown clip removed");
  for (const f of ["dist/app.bundle.js", "js/browser_settings.js", "js/hardware_buttons.js", "js/homescreen_handler.js"]) {
    new vm.Script(read("system", f), { filename: f });
  }
  once(read("system", "js/hardware_buttons.js"), "screenshot_system.js", "side key screenshot script");
  n++;
}

if (!existsSync(zip("launcher"))) console.log("skip launcher: build/nokia-2760/launcher not built");
else {
  const js = read("launcher", "dist/app.bundle.js");
  assert.ok(!js.includes("myportal.tracfone.com"), "Up: no TracFone page");
  once(js, 'case"ArrowUp":A.default.toggle()}}}', "Up tap = flashlight");
  once(js, "window.__homeKey&&window.__homeKey(e,", "home screen arrows hook");
  assert.ok(js.includes("&&!j.customEvtentKey(t,r,M.default)){switch(t){case\"ArrowLeft\":"), "arrows hook uses this build's M");
  once(js, "window.__helpKey&&window.__helpKey(e,", "side key hook");
  once(js, "window.__dialBounce&&window.__dialBounce(n,e.timeStamp)", "dialer debounce");
  new vm.Script(js, { filename: "launcher app.bundle.js" });
  n++;
}

console.log(`test_nokia2760: ${n} builds passed`);
