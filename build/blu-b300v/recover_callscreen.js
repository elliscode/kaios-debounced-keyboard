/**
 * fs_recover.js — restore the stock keyboard symlink.
 *
 * tools/build_media_apps.py also generates build/recover_<app>.js from this
 * file by rewriting the APP and TAG lines below.
 *
 * Run on the privileged System page after JScalated's loader:
 *   javascript:import('http://127.0.0.1:8088/r')
 *
 * It puts the stock app back: APP.stock if it holds an application.zip,
 * otherwise the OLDEST APP.previous-* (the first deploy that predates the
 * .stock naming moved the stock symlink there). The current entry is renamed
 * to APP.ours-<time>. Nothing is deleted except an empty APP.stock. Reboot
 * afterwards. The next deploy, or /nxN /bxN /ixN, deletes APP.ours-*
 * (deploy/vroot_cleanup.js).
 */

const APP = "callscreen";
const TAG = "orecover";
const STAMP = Date.now();

function rep(msg) {
  try { console.log("[" + TAG + "] " + msg); } catch (e) {}
}

const isDir = (e) => !!e && typeof e.getFilesAndDirectories === "function";

// Look names up in the directory listing: dir.get(name) on this build does not
// reject for a missing name (it returns a Directory and leaves an empty one).
async function entryOrNull(dir, name) {
  const entries = await dir.getFilesAndDirectories();
  return entries.find((e) => e.name === name) || null;
}

async function zipSize(entry) {
  if (!isDir(entry)) return 0;
  const kids = await entry.getFilesAndDirectories();
  const z = kids.find((k) => k.name === "application.zip");
  return z ? z.size : 0;
}

async function main() {
  rep("start href=" + location.href);
  const root = await navigator.b2g.getDeviceStorage("apps").getRoot();
  const vroot = await root.get("local/webapps/vroot");
  if (!isDir(vroot)) throw new Error("vroot is not a directory");

  const entries = await vroot.getFilesAndDirectories();
  let backupName = null, backupZip = 0;
  const stock = entries.find((e) => e.name === APP + ".stock");
  if (stock) {
    const size = await zipSize(stock);
    if (size > 0) { backupName = stock.name; backupZip = size; }
    else if ((await stock.getFilesAndDirectories()).length === 0) {
      await vroot.remove(stock.name);
      rep("removed empty " + stock.name + " (not a real backup)");
    }
  }
  if (!backupName) {
    const prevs = entries
      .map((e) => e.name)
      .filter((n) => n.startsWith(APP + ".previous-") && /^\d+$/.test(n.slice(APP.length + 10)))
      .sort((a, b) => Number(a.slice(APP.length + 10)) - Number(b.slice(APP.length + 10)));
    for (const n of prevs) {
      const size = await zipSize(entries.find((e) => e.name === n));
      if (size > 0) { backupName = n; backupZip = size; break; }
    }
  }
  if (!backupName) { rep("no " + APP + ".stock or " + APP + ".previous-* with an application.zip; nothing changed"); return; }
  rep("restoring " + backupName + " (zip " + backupZip + ")");

  const current = await entryOrNull(vroot, APP);
  let aside = null;
  if (current) {
    aside = APP + ".ours-" + STAMP;
    const curZip = await zipSize(current); // before the rename: the old path is empty after it
    const ok = await vroot.renameTo(APP, aside);
    rep("moved current " + APP + " (zip " + curZip + ") to " + aside + " -> " + ok);
    if (!ok) throw new Error("could not move current " + APP + " aside");
  }

  let ok = false;
  try { ok = await vroot.renameTo(backupName, APP); } catch (e) { rep("rename error: " + e); }
  rep("restored " + backupName + " -> " + APP + ": " + ok);
  if (!ok) {
    if (aside && !(await entryOrNull(vroot, APP))) {
      const back = await vroot.renameTo(aside, APP);
      rep("restore failed; put " + aside + " back as " + APP + " -> " + back);
    }
    throw new Error("restore failed");
  }
  rep("RECOVER OK — reboot the phone");
}

main().catch((e) => rep("RECOVER FAILED: " + (e && (e.name + ": " + e.message || e))));
