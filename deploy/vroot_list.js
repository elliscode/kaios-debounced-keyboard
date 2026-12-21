/**
 * vroot_list.js — read-only: log every entry in /data/local/webapps/vroot.
 *
 * Run on the privileged System page after JScalated's loader:
 *   javascript:import('http://127.0.0.1:8088/nl1')
 * Logcat tag [vrootls]. For keyboard / gallery / video entries (and their
 * .stock / .previous-* backups) it also logs the application.zip size.
 * Changes nothing.
 */

function rep(msg) {
  try { console.log("[vrootls] " + msg); } catch (e) {}
}

const isDir = (e) => !!e && typeof e.getFilesAndDirectories === "function";

async function main() {
  rep("start href=" + location.href);
  const root = await navigator.b2g.getDeviceStorage("apps").getRoot();
  const vroot = await root.get("local/webapps/vroot");
  if (!isDir(vroot)) throw new Error("vroot is not a directory");
  const entries = await vroot.getFilesAndDirectories();
  const names = entries.map((e) => e.name).sort();
  rep("entries=" + names.length + ": " + names.join(" "));
  for (const e of entries) {
    if (!/^(keyboard|gallery|video)(\.|$)/.test(e.name)) continue;
    let zip = "-";
    if (isDir(e)) {
      try {
        const kids = await e.getFilesAndDirectories();
        const z = kids.find((k) => k.name === "application.zip");
        zip = z ? String(z.size) : "none (" + kids.map((k) => k.name).join(",") + ")";
      } catch (err) { zip = "error " + err; }
    }
    rep("  " + e.name + " dir=" + isDir(e) + " application.zip=" + zip);
  }
  // Note: never call vroot.get() on a name that may not exist. On this build
  // it resolves with a Directory and leaves an empty directory behind.
  rep("LIST OK");
}

main().catch((e) => rep("LIST FAILED: " + (e && (e.name + ": " + e.message || e))));
