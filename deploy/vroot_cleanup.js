/**
 * vroot_cleanup.js: deletes our old builds left in vroot as <app>.previous-*
 * (by deploys) and <app>.ours-* (by rollbacks), keeping the original app.
 *
 * Inlined into every deploy module (tools/build_selfcontained_deploy.py), which
 * runs it for its own app after a deploy or an "UP TO DATE" check, and served
 * on its own by tools/serve.py as /nxN, /bxN, /ixN for every app at once.
 *
 * Which entry is which: every zip our builds make has META-INF/zigbert.rsa
 * (tools/add_meta_inf.py); the stock apps in /system have no META-INF. Zip
 * entry names are plain text in the file, so the check needs no unzipping.
 * A stock entry in vroot is a link into /system: it takes no space and is never
 * deleted.
 *
 * Per app:
 *   - <app> and <app>.stock are never touched.
 *   - A backup holding a stock zip becomes <app>.stock if there is none and the
 *     live entry isn't stock (rollbacks restore <app>.stock); otherwise it stays.
 *   - A backup holding one of our builds is deleted, but only if the original
 *     is kept (in <app>.stock, in a stock backup, or live). If no original is
 *     found, nothing of that app is deleted.
 *   - An empty backup directory is deleted.
 */
const vcIsDir = (e) => !!e && typeof e.getFilesAndDirectories === "function";
const VC_MARK = new TextEncoder().encode("META-INF/zigbert.rsa");

function vcRead(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(new Uint8Array(r.result));
    r.onerror = () => reject(r.error || new Error("read failed"));
    r.readAsArrayBuffer(file);
  });
}

function vcHasMark(bytes) {
  outer: for (let i = 0; i + VC_MARK.length <= bytes.length; i++) {
    for (let j = 0; j < VC_MARK.length; j++) if (bytes[i + j] !== VC_MARK[j]) continue outer;
    return true;
  }
  return false;
}

// "empty" (no entries), "none" (no application.zip), "stock" or "ours".
async function vcKind(entry) {
  if (!vcIsDir(entry)) return { kind: "none", size: 0 };
  const kids = await entry.getFilesAndDirectories();
  if (!kids.length) return { kind: "empty", size: 0 };
  const zip = kids.find((k) => k.name === "application.zip");
  if (!zip || vcIsDir(zip)) return { kind: "none", size: 0 };
  const size = kids.reduce((n, k) => n + (vcIsDir(k) ? 0 : k.size || 0), 0);
  return { kind: vcHasMark(await vcRead(zip)) ? "ours" : "stock", size };
}

async function cleanupBackups(vroot, onlyApp, say) {
  const entries = await vroot.getFilesAndDirectories();
  const backupOf = (name) => {
    const m = /^(.+)\.(?:previous|ours)-\d+$/.exec(name);
    return m ? m[1] : null;
  };
  const stampOf = (name) => Number(name.slice(name.lastIndexOf("-") + 1));
  const apps = onlyApp ? [onlyApp]
    : [...new Set(entries.map((e) => backupOf(e.name)).filter(Boolean))].sort();
  let removed = 0, freed = 0;
  for (const app of apps) {
    const backups = entries.filter((e) => backupOf(e.name) === app)
      .sort((a, b) => stampOf(a.name) - stampOf(b.name));
    if (!backups.length) continue;
    const stockDir = entries.find((e) => e.name === app + ".stock");
    const live = entries.find((e) => e.name === app);
    let originalKept = (stockDir && ["stock", "ours"].includes((await vcKind(stockDir)).kind)) ||
      (live && (await vcKind(live)).kind === "stock");
    const kinds = [];
    for (const b of backups) kinds.push(Object.assign({ entry: b }, await vcKind(b)));
    // Stock backups first, so the original is in place before anything goes.
    for (const k of kinds.filter((k) => k.kind === "stock")) {
      if (!originalKept && !stockDir) {
        const ok = await vroot.renameTo(k.entry.name, app + ".stock");
        say(app + ": original found in " + k.entry.name + ", renamed to " + app + ".stock -> " + ok);
        if (ok) originalKept = true;
      } else {
        say(app + ": kept " + k.entry.name + " (a stock copy, takes no space)");
      }
    }
    for (const k of kinds.filter((k) => k.kind === "ours" || k.kind === "empty")) {
      if (k.kind === "ours" && !originalKept) {
        say(app + ": kept " + k.entry.name + " (no original copy found for " + app + ")");
        continue;
      }
      await vroot.removeDeep(k.entry.name);
      removed++; freed += k.size;
      say(app + ": removed " + k.entry.name + (k.size ? " (" + k.size + " bytes)" : " (empty)"));
    }
    for (const k of kinds.filter((k) => k.kind === "none")) {
      say(app + ": kept " + k.entry.name + " (no application.zip in it)");
    }
  }
  return { removed, freed };
}
