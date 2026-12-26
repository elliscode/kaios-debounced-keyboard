// test_deploy.mjs: runs a deploy module from tools/build_selfcontained_deploy.py
// against a simulated phone (the apps DeviceStorage, vroot), and the full
// deploy and cleanup modules that tools/serve.py generates. Run: node tools/test_deploy.mjs
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";

const ROOT = new URL("..", import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), "deploytest-"));

// A tiny package: anything starting with "PK" passes the module's check, and
// our builds carry META-INF/zigbert.rsa (stock zips don't).
const MARK = "META-INF/zigbert.rsa";
function makeModule(device, zipText) {
  const zip = join(tmp, "app.zip"), man = join(tmp, "manifest.webmanifest"), out = join(tmp, "deploy.js");
  writeFileSync(zip, "PK" + zipText + MARK);
  writeFileSync(man, '{"name":"Keyboard"}');
  execFileSync("python3", ["-I", join(ROOT, "tools/build_selfcontained_deploy.py"), "--device", device,
    "--zip", zip, "--manifest", man, "--out", out], { stdio: "ignore" });
  return readFileSync(out, "utf8");
}

// ---- simulated storage: directories hold files ({name, size, bytes}) and dirs
class File {
  constructor(name, bytes) { this.name = name; this.bytes = bytes; this.size = bytes.length; }
}
class Dir {
  constructor(name) { this.name = name; this.kids = new Map(); }
  async getFilesAndDirectories() { return [...this.kids.values()]; }
  async get(path) {
    let d = this;
    for (const part of path.split("/")) {
      if (!d.kids.has(part)) throw new Error("missing " + part);
      d = d.kids.get(part);
    }
    return d;
  }
  async createDirectory(name) { const d = new Dir(name); this.kids.set(name, d); return d; }
  async createFile(name, { data }) {
    if (data instanceof Blob) data = new Uint8Array(await data.arrayBuffer());
    else if (data instanceof ArrayBuffer) data = new Uint8Array(data);
    this.kids.set(name, new File(name, Uint8Array.from(data)));
  }
  async renameTo(from, to) {
    const e = this.kids.get(from);
    if (!e) return false;
    this.kids.delete(from); e.name = to; this.kids.set(to, e);
    return true;
  }
  async remove(name) { this.kids.delete(name); }
  async removeDeep(name) { this.kids.delete(name); }
}
function appDir(name, zipText) {
  const d = new Dir(name);
  d.kids.set("application.zip", new File("application.zip", new TextEncoder().encode(zipText)));
  d.kids.set("manifest.webmanifest", new File("manifest.webmanifest", new TextEncoder().encode('{"name":"Keyboard"}')));
  return d;
}
function phone(installedZip, extra = {}) {
  const vroot = new Dir("vroot");
  vroot.kids.set("keyboard", appDir("keyboard", installedZip));
  for (const [name, zipText] of Object.entries(extra)) {
    vroot.kids.set(name, zipText === null ? new Dir(name) : appDir(name, zipText));
  }
  const root = new Dir("root"), local = new Dir("local"), webapps = new Dir("webapps");
  root.kids.set("local", local); local.kids.set("webapps", webapps); webapps.kids.set("vroot", vroot);
  return { vroot, root };
}
class FileReader {
  readAsArrayBuffer(f) { setTimeout(() => { this.result = f.bytes.buffer.slice(0); this.onload(); }, 0); }
}

async function run(code, ph, ua) {
  const logs = [];
  const ctx = {
    console: { log: (m) => logs.push(m) }, atob, Blob, Uint8Array, FileReader, setTimeout, TextEncoder,
    location: { href: "http://system.localhost/proxy.html" },
    navigator: { userAgent: ua, b2g: { getDeviceStorage: () => ({ getRoot: async () => ph.root }) } },
  };
  vm.runInNewContext(code.replace("export const result =", "globalThis.__result ="), ctx);
  return { result: await ctx.__result, logs };
}
const names = (ph) => [...ph.vroot.kids.keys()].sort();
const zipOf = async (ph, app = "keyboard") =>
  new TextDecoder().decode((await ph.vroot.get(app + "/application.zip")).bytes).replace(MARK, "");

let n = 0;
async function test(name, fn) { try { await fn(); } catch (e) { console.error("FAIL: " + name); throw e; } n++; }

const NOKIA_UA = "Mozilla/5.0 (Mobile; Nokia 2780 Flip; rv:84.0) Gecko/84.0 Firefox/84.0 KAIOS/3.1";
const BLU_UA = "Mozilla/5.0 (Mobile; B300V; rv:84.0) Gecko/84.0 Firefox/84.0 KAIOS/3.1";
const N2760_UA = "Mozilla/5.0 (Mobile; N139DL; rv:84.0) Gecko/84.0 Firefox/84.0 KAIOS/3.1";
const PLAIN_UA = "Mozilla/5.0 (Mobile; rv:84.0) Gecko/84.0 Firefox/84.0 KAIOS/3.1";

await test("a new build is deployed; the stock one is kept as keyboard.stock", async () => {
  const ph = phone("PKstock");
  const { result, logs } = await run(makeModule("blu-b300v", "new"), ph, BLU_UA);
  assert.equal(result, "deployed");
  assert.equal(await zipOf(ph), "PKnew");
  assert.deepEqual(names(ph), ["keyboard", "keyboard.stock"]);
  assert.ok(logs.some((l) => /DEPLOY OK/.test(l)));
});

await test("the same build again changes nothing; a new one leaves no backup", async () => {
  const ph = phone("PKstock");
  const code = makeModule("blu-b300v", "new");
  await run(code, ph, BLU_UA);
  const { result, logs } = await run(code, ph, BLU_UA);
  assert.equal(result, "up to date");
  assert.deepEqual(names(ph), ["keyboard", "keyboard.stock"]);
  assert.ok(logs.some((l) => /UP TO DATE/.test(l)));
  // A changed build is deployed; the build it replaced is deleted.
  const again = await run(makeModule("blu-b300v", "newer"), ph, BLU_UA);
  assert.equal(again.result, "deployed");
  assert.equal(await zipOf(ph), "PKnewer");
  assert.deepEqual(names(ph), ["keyboard", "keyboard.stock"]);
  assert.ok(again.logs.some((l) => /removed keyboard\.previous-\d+/.test(l)));
  assert.equal(await zipOf(ph, "keyboard.stock"), "PKstock");
});

await test("a build for another phone refuses and changes nothing", async () => {
  const ph = phone("PKstock");
  const { result, logs } = await run(makeModule("nokia-2780", "new"), ph, BLU_UA);
  assert.equal(result, "failed");
  assert.equal(await zipOf(ph), "PKstock");
  assert.ok(logs.some((l) => /looks like blu-b300v/.test(l)));
  // No model in the user agent: carries on.
  assert.equal((await run(makeModule("nokia-2780", "new"), ph, PLAIN_UA)).result, "deployed");
  assert.equal((await run(makeModule("nokia-2780", "x"), phone("PKstock"), NOKIA_UA)).result, "deployed");
  // The two Nokias never take each other's builds.
  const n27 = await run(makeModule("nokia-2780", "new"), phone("PKstock"), N2760_UA);
  assert.equal(n27.result, "failed");
  assert.ok(n27.logs.some((l) => /looks like nokia-2760/.test(l)));
  assert.equal((await run(makeModule("nokia-2760", "new"), phone("PKstock"), NOKIA_UA)).result, "failed");
  assert.equal((await run(makeModule("nokia-2760", "new"), phone("PKstock"), N2760_UA)).result, "deployed");
});

await test("full deploy: that phone's apps only, keyboard first, System last", async () => {
  const py = "import sys; sys.path.insert(0, 'tools'); import serve; print(serve.full_deploy(sys.argv[1]))";
  // Deploys built from the phone's stock apps (vendor/, gitignored) aren't in
  // a fresh clone: an app is only required once its deploy file is built.
  const aliases = JSON.parse(execFileSync("python3", ["-I", "-c",
    "import sys, json; sys.path.insert(0, 'tools'); import serve; print(json.dumps(serve.ALIASES))"],
    { cwd: ROOT, encoding: "utf8" }));
  const built = (phoneLetter, app) => Object.entries(aliases).some(([key, target]) =>
    key[1] === phoneLetter && target.endsWith("/deploy_" + app + ".js") && existsSync(join(ROOT, target)));
  for (const [phoneLetter, mustHave, mustNot] of [["b", ["clock", "contact", "settings"], []], ["n", ["clock"], ["contact", "settings"]], ["i", ["clock"], ["contact", "settings"]], ["m", ["clock", "callscreen"], ["contact", "settings"]]]) {
    const code = execFileSync("python3", ["-I", "-c", py, phoneLetter], { cwd: ROOT, encoding: "utf8" });
    const steps = JSON.parse(code.match(/const STEPS = (.*);/)[1]);
    const apps = steps.map((s) => s[1]);
    assert.equal(apps[0], "keyboard", phoneLetter);
    if (apps.includes("system")) assert.equal(apps[apps.length - 1], "system", phoneLetter);
    mustHave.forEach((a) => {
      if (built(phoneLetter, a)) assert.ok(apps.includes(a), phoneLetter + " has " + a);
      else console.log(`skip ${phoneLetter} ${a}: not built (needs vendor/)`);
    });
    mustNot.forEach((a) => assert.ok(!apps.includes(a), phoneLetter + " has no " + a));

    // Run it with each module's result faked, one of them up to date.
    const logs = [], loaded = [];
    const ctx = { console: { log: (m) => logs.push(m) }, URL, Date,
      __imp: async (url) => { loaded.push(url); return { result: Promise.resolve(/d\d+$/.test(url) ? "up to date" : "deployed") }; } };
    vm.runInNewContext(code.replace("import.meta.url", '"http://127.0.0.1:8088/' + phoneLetter + '1"')
      .replace("await import(", "await __imp("), ctx);
    for (let i = 0; i < 50 && !logs.some((l) => /DONE|FINISHED/.test(l)); i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(loaded.length, steps.length);
    assert.ok(loaded.every((u) => u.startsWith("http://127.0.0.1:8088/" + phoneLetter)));
    const last = logs[logs.length - 1];
    assert.match(last, /DONE: keyboard up to date/);
    assert.match(last, steps.length > 1 ? /reboot the phone/ : /nothing changed/);
  }
});

await test("a deploy cleans up older copies too, never the stock one", async () => {
  // Left by older deploys: no .stock, the original in the oldest .previous-.
  const ph = phone("PKold" + MARK, { "keyboard.previous-100": "PKstock",
    "keyboard.previous-200": "PKolder" + MARK, "keyboard.previous-300": null });
  assert.equal((await run(makeModule("blu-b300v", "new"), ph, BLU_UA)).result, "deployed");
  assert.deepEqual(names(ph), ["keyboard", "keyboard.stock"]);
  assert.equal(await zipOf(ph, "keyboard.stock"), "PKstock");
});

const CLEANUP = execFileSync("python3", ["-I", "-c",
  "import sys; sys.path.insert(0, 'tools'); import serve; print(serve.cleanup_module('b'))"],
  { cwd: ROOT, encoding: "utf8" });

await test("cleanup: every app, keeping each original", async () => {
  const ph = phone("PKnew" + MARK, {
    "keyboard.stock": "PKstock", "keyboard.previous-1": "PKa" + MARK, "keyboard.ours-2": "PKb" + MARK,
    // After a rollback: the stock app is live again.
    "gallery": "PKstockgallery", "gallery.ours-5": "PKg" + MARK,
    // No original anywhere: nothing of it goes.
    "video": "PKv2" + MARK, "video.previous-7": "PKv1" + MARK,
    // A stock copy as the only original, beside a newer one of ours.
    "clock": "PKc2" + MARK, "clock.previous-9": "PKc1" + MARK, "clock.previous-8": "PKstockclock",
    // Not a backup name: left alone.
    "keyboard.stage": "PKx",
  });
  const { result, logs } = await run(CLEANUP, ph, BLU_UA);
  assert.equal(result.removed, 4);
  assert.deepEqual(names(ph), ["clock", "clock.stock", "gallery", "keyboard", "keyboard.stage",
    "keyboard.stock", "video", "video.previous-7"]);
  assert.equal(await zipOf(ph, "clock.stock"), "PKstockclock");
  assert.ok(logs.some((l) => /video: kept video\.previous-7 \(no original/.test(l)));
  assert.match(logs[logs.length - 1], /DONE removed 4, freed \d+ bytes/);
  // Running it again finds nothing more to do.
  assert.equal((await run(CLEANUP, ph, BLU_UA)).result.removed, 0);
});

console.log(`test_deploy: ${n} tests passed`);
