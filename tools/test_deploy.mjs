// test_deploy.mjs: runs a deploy module from tools/build_selfcontained_deploy.py
// against a simulated phone (the apps DeviceStorage, vroot), and the full
// deploy that tools/serve.py generates. Run: node tools/test_deploy.mjs
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import vm from "node:vm";
import assert from "node:assert/strict";

const ROOT = new URL("..", import.meta.url).pathname;
const tmp = mkdtempSync(join(tmpdir(), "deploytest-"));

// A tiny package: anything starting with "PK" passes the module's check.
function makeModule(device, zipText) {
  const zip = join(tmp, "app.zip"), man = join(tmp, "manifest.webmanifest"), out = join(tmp, "deploy.js");
  writeFileSync(zip, "PK" + zipText);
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
function phone(installedZip) {
  const vroot = new Dir("vroot"), kb = new Dir("keyboard");
  kb.kids.set("application.zip", new File("application.zip", new TextEncoder().encode(installedZip)));
  kb.kids.set("manifest.webmanifest", new File("manifest.webmanifest", new TextEncoder().encode('{"name":"Keyboard"}')));
  vroot.kids.set("keyboard", kb);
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
    console: { log: (m) => logs.push(m) }, atob, Blob, Uint8Array, FileReader, setTimeout,
    location: { href: "http://system.localhost/proxy.html" },
    navigator: { userAgent: ua, b2g: { getDeviceStorage: () => ({ getRoot: async () => ph.root }) } },
  };
  vm.runInNewContext(code.replace("export const result =", "globalThis.__result ="), ctx);
  return { result: await ctx.__result, logs };
}
const names = (ph) => [...ph.vroot.kids.keys()].sort();
const zipOf = async (ph) => new TextDecoder().decode((await ph.vroot.get("keyboard/application.zip")).bytes);

let n = 0;
async function test(name, fn) { try { await fn(); } catch (e) { console.error("FAIL: " + name); throw e; } n++; }

const NOKIA_UA = "Mozilla/5.0 (Mobile; Nokia 2780 Flip; rv:84.0) Gecko/84.0 Firefox/84.0 KAIOS/3.1";
const BLU_UA = "Mozilla/5.0 (Mobile; B300V; rv:84.0) Gecko/84.0 Firefox/84.0 KAIOS/3.1";
const PLAIN_UA = "Mozilla/5.0 (Mobile; rv:84.0) Gecko/84.0 Firefox/84.0 KAIOS/3.1";

await test("a new build is deployed; the stock one is kept as keyboard.stock", async () => {
  const ph = phone("PKstock");
  const { result, logs } = await run(makeModule("blu-b300v", "new"), ph, BLU_UA);
  assert.equal(result, "deployed");
  assert.equal(await zipOf(ph), "PKnew");
  assert.deepEqual(names(ph), ["keyboard", "keyboard.stock"]);
  assert.ok(logs.some((l) => /DEPLOY OK/.test(l)));
});

await test("the same build again changes nothing and leaves no backup", async () => {
  const ph = phone("PKstock");
  const code = makeModule("blu-b300v", "new");
  await run(code, ph, BLU_UA);
  const { result, logs } = await run(code, ph, BLU_UA);
  assert.equal(result, "up to date");
  assert.deepEqual(names(ph), ["keyboard", "keyboard.stock"]);
  assert.ok(logs.some((l) => /UP TO DATE/.test(l)));
  // A changed build is deployed again, with the previous one kept.
  assert.equal((await run(makeModule("blu-b300v", "newer"), ph, BLU_UA)).result, "deployed");
  assert.equal(await zipOf(ph), "PKnewer");
  assert.equal(names(ph).filter((x) => x.startsWith("keyboard.previous-")).length, 1);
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
});

await test("full deploy: that phone's apps only, keyboard first, System last", async () => {
  const py = "import sys; sys.path.insert(0, 'tools'); import serve; print(serve.full_deploy(sys.argv[1]))";
  for (const [phoneLetter, mustHave, mustNot] of [["b", ["clock", "contact", "settings"], []], ["n", ["clock"], ["contact", "settings"]], ["i", ["clock"], ["contact", "settings"]]]) {
    const code = execFileSync("python3", ["-I", "-c", py, phoneLetter], { cwd: ROOT, encoding: "utf8" });
    const steps = JSON.parse(code.match(/const STEPS = (.*);/)[1]);
    const apps = steps.map((s) => s[1]);
    assert.equal(apps[0], "keyboard", phoneLetter);
    if (apps.includes("system")) assert.equal(apps[apps.length - 1], "system", phoneLetter);
    mustHave.forEach((a) => assert.ok(apps.includes(a), phoneLetter + " has " + a));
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

console.log(`test_deploy: ${n} tests passed`);
