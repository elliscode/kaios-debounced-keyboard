#!/usr/bin/env python3
"""serve.py — one-file dev server for the phone deploys.

Every address starts with the phone: n (Nokia 2780), b (BLU B300V), i (Iris
Flip), m (Nokia 2760 Flip). Upper case works too. Each answers with any number after it (/nd7,
/bg3, ...), so every import can use a URL the phone has never seen.

Full deploy, one per phone:
  /n  /b  /i  /m   every app built for that phone, one after another (keyboard
               first, System last). Apps the phone already has in exactly this
               build are skipped ("UP TO DATE"). Log tag [alldeploy]; the last
               line lists what happened to each app. Reboot once afterwards.

Per app (the phone letter, then):
  d  keyboard deploy   (build/<device>/deploy_selfcontained.js)
  r  keyboard rollback (deploy/fs_recover.js)
  l  read-only listing of vroot (deploy/vroot_list.js)
  x  cleanup: deletes every app's old builds left as <app>.previous-* or
     <app>.ours-*, keeping the original (deploy/vroot_cleanup.js). Log tag
     [cleanup]. Deploys already do this for their own app.
  g  Gallery deploy      h  Gallery rollback
  v  Video deploy        w  Video rollback
  s  System app deploy   t  System app rollback (only works while System runs)
  p  Launcher deploy     q  Launcher rollback
  a  Clock deploy        u  Clock rollback
  o  Call screen deploy  j  Call screen rollback
  BLU only:
  c  Contacts deploy     k  Contacts rollback
  e  Settings deploy     f  Settings rollback
  Nokia files: build/nokia-2780/deploy_selfcontained.js for the keyboard,
  build/deploy_<app>.js and build/recover_<app>.js for the rest. BLU, Iris and
  Nokia 2760: build/<device>/.
  /    anything else from this repo (handy for reading files)

Run on the Mac:
    python3 tools/serve.py                 # 127.0.0.1:8088 + adb reverse
    python3 tools/serve.py --bind 0.0.0.0  # LAN access instead
"""
import argparse
import json
import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ALIASES = {
    "/nd": "build/nokia-2780/deploy_selfcontained.js",
    "/nr": "deploy/fs_recover.js",
    "/nl": "deploy/vroot_list.js",
    "/ng": "build/deploy_gallery.js",
    "/nh": "build/recover_gallery.js",
    "/nv": "build/deploy_video.js",
    "/nw": "build/recover_video.js",
    "/ns": "build/deploy_system.js",
    "/nt": "build/recover_system.js",
    "/np": "build/deploy_launcher.js",
    "/nq": "build/recover_launcher.js",
    "/na": "build/deploy_clock.js",
    "/nu": "build/recover_clock.js",
    "/no": "build/deploy_callscreen.js",
    "/nj": "build/recover_callscreen.js",
    "/bd": "build/blu-b300v/deploy_selfcontained.js",
    "/br": "deploy/fs_recover.js",
    "/bl": "deploy/vroot_list.js",
    "/bg": "build/blu-b300v/deploy_gallery.js",
    "/bh": "build/blu-b300v/recover_gallery.js",
    "/bv": "build/blu-b300v/deploy_video.js",
    "/bw": "build/blu-b300v/recover_video.js",
    "/bs": "build/blu-b300v/deploy_system.js",
    "/bt": "build/blu-b300v/recover_system.js",
    "/bp": "build/blu-b300v/deploy_launcher.js",
    "/bq": "build/blu-b300v/recover_launcher.js",
    "/bc": "build/blu-b300v/deploy_contact.js",
    "/bk": "build/blu-b300v/recover_contact.js",
    "/be": "build/blu-b300v/deploy_settings.js",
    "/bf": "build/blu-b300v/recover_settings.js",
    "/ba": "build/blu-b300v/deploy_clock.js",
    "/bu": "build/blu-b300v/recover_clock.js",
    "/bo": "build/blu-b300v/deploy_callscreen.js",
    "/bj": "build/blu-b300v/recover_callscreen.js",
    "/id": "build/iris-flip/deploy_selfcontained.js",
    "/ir": "deploy/fs_recover.js",
    "/il": "deploy/vroot_list.js",
    "/ig": "build/iris-flip/deploy_gallery.js",
    "/ih": "build/iris-flip/recover_gallery.js",
    "/iv": "build/iris-flip/deploy_video.js",
    "/iw": "build/iris-flip/recover_video.js",
    "/is": "build/iris-flip/deploy_system.js",
    "/it": "build/iris-flip/recover_system.js",
    "/ip": "build/iris-flip/deploy_launcher.js",
    "/iq": "build/iris-flip/recover_launcher.js",
    "/ia": "build/iris-flip/deploy_clock.js",
    "/iu": "build/iris-flip/recover_clock.js",
    "/io": "build/iris-flip/deploy_callscreen.js",
    "/ij": "build/iris-flip/recover_callscreen.js",
    "/md": "build/nokia-2760/deploy_selfcontained.js",
    "/mr": "deploy/fs_recover.js",
    "/ml": "deploy/vroot_list.js",
    "/mg": "build/nokia-2760/deploy_gallery.js",
    "/mh": "build/nokia-2760/recover_gallery.js",
    "/mv": "build/nokia-2760/deploy_video.js",
    "/mw": "build/nokia-2760/recover_video.js",
    "/ms": "build/nokia-2760/deploy_system.js",
    "/mt": "build/nokia-2760/recover_system.js",
    "/mp": "build/nokia-2760/deploy_launcher.js",
    "/mq": "build/nokia-2760/recover_launcher.js",
    "/ma": "build/nokia-2760/deploy_clock.js",
    "/mu": "build/nokia-2760/recover_clock.js",
    "/mo": "build/nokia-2760/deploy_callscreen.js",
    "/mj": "build/nokia-2760/recover_callscreen.js",
}

PHONES = {"n": "Nokia 2780", "b": "BLU B300V", "i": "Iris Flip", "m": "Nokia 2760 Flip"}

# Per phone: built, but installed only by its own address until proven on
# that phone. The call screen's first version froze boots (OTHER_APPS.md,
# "Call screen"); the storage-free rebuild booted cleanly 4 times in a row on
# the BLU and two Nokias (2026-12-24/25) and the Iris (2026-12-25), so no
# phone leaves it out now. Put an app here while it is being tried on a phone.
NOT_IN_FULL_DEPLOY = {}


def full_deploy(phone):
    """The full deploy for one phone: imports each of its deploy modules in
    turn (keyboard first, System last) and waits for each one's result. Only
    modules whose file exists are listed, so an app never built is left out."""
    steps = []
    for key, target in ALIASES.items():
        name = os.path.basename(target)
        if key[1] != phone or not name.startswith("deploy_"):
            continue
        if not os.path.exists(os.path.join(ROOT, target)):
            continue
        app = "keyboard" if name == "deploy_selfcontained.js" else name[len("deploy_"):-3]
        if app in NOT_IN_FULL_DEPLOY.get(phone, ()):
            continue
        steps.append((key[2], app))
    steps.sort(key=lambda s: (s[1] != "keyboard", s[1] == "system", s[1]))
    return """// Full deploy for %s, generated by tools/serve.py.
const PHONE = %s;
const STEPS = %s;
const N = Date.now();
const ORIGIN = new URL(import.meta.url).origin;
function rep(msg) { try { console.log("[alldeploy] " + msg); } catch (e) {} }
(async () => {
  rep("start: " + STEPS.map((s) => s[1]).join(", "));
  const done = [];
  for (const [letter, app] of STEPS) {
    rep(app + ": loading " + PHONE + letter);
    let r;
    try {
      r = await (await import(ORIGIN + "/" + PHONE + letter + N)).result;
    } catch (e) {
      r = "failed to load (" + e + ")";
    }
    rep(app + ": " + r);
    done.push(app + " " + r);
  }
  const changed = done.some((d) => / deployed$/.test(d));
  const failed = done.some((d) => / failed/.test(d));
  rep((failed ? "FINISHED WITH ERRORS: " : "DONE: ") + done.join(", ") +
      (changed ? " — reboot the phone" : " — nothing changed"));
})();
""" % (PHONES[phone], json.dumps(phone), json.dumps(steps))


def cleanup_module(phone):
    """Cleanup for every app in vroot: deploy/vroot_cleanup.js plus a runner."""
    with open(os.path.join(ROOT, "deploy", "vroot_cleanup.js"), encoding="utf-8") as f:
        lib = f.read()
    return """// Cleanup for %s, generated by tools/serve.py.
%s
function rep(msg) { try { console.log("[cleanup] " + msg); } catch (e) {} }
function storageRoot() {
  const b2g = navigator.b2g;
  if (!b2g) throw new Error("navigator.b2g missing");
  if (typeof b2g.getDeviceStorage === "function") {
    const ds = b2g.getDeviceStorage("apps");
    if (ds) return ds.getRoot();
  }
  if (typeof b2g.getDeviceStorages === "function") {
    const arr = b2g.getDeviceStorages("apps");
    if (arr && arr[0]) return arr[0].getRoot();
  }
  throw new Error("apps DeviceStorage not available on this page");
}
export const result = (async () => {
  rep("start: user agent " + navigator.userAgent);
  const vroot = await (await storageRoot()).get("local/webapps/vroot");
  const r = await cleanupBackups(vroot, null, rep);
  rep("DONE removed " + r.removed + ", freed " + r.freed + " bytes (no reboot needed)");
  return r;
})().catch((e) => { rep("FAILED: " + e); return null; });
""" % (PHONES[phone], lib)


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def send_js(self, data, label):
        data = data.encode() if isinstance(data, str) else data
        self.send_response(200)
        self.send_header("Content-Type", "text/javascript; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)
        print(f"{self.path} -> {label}", flush=True)

    def do_GET(self):
        path = self.path.split("?")[0]
        # Full deploy: /n, /b, /i, /m with any number (/b7).
        m = re.match(r"^/([nNbBiImM])\d*$", path)
        if m:
            phone = m.group(1).lower()
            self.send_js(full_deploy(phone), f"full deploy for {PHONES[phone]}")
            return
        # Per app: /nd2, /bg3, ... (a new number avoids any cached module URL).
        m = re.match(r"^/([nNbBiImM])([a-z])\d*$", path)
        if m and m.group(2) == "x":
            phone = m.group(1).lower()
            self.send_js(cleanup_module(phone), f"cleanup for {PHONES[phone]}")
            return
        target = ALIASES.get("/" + m.group(1).lower() + m.group(2)) if m else None
        if target:
            try:
                with open(os.path.join(ROOT, target), "rb") as f:
                    data = f.read()
            except OSError:
                self.send_error(404)
                return
            self.send_js(data, target)
            return
        # The old Nokia addresses had no phone letter.
        if re.match(r"^/[a-z]\d*$", path):
            print(f"{path}: no such address. Every address starts with the phone now: "
                  f"n{path[1:]} (Nokia 2780), b{path[1:]} (BLU), i{path[1:]} (Iris), m{path[1:]} (Nokia 2760)", flush=True)
            self.send_error(404)
            return
        super().do_GET()

    def log_message(self, fmt, *args):
        import datetime
        print(datetime.datetime.now().strftime("%H:%M:%S"), fmt % args, flush=True)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8088)
    ap.add_argument("--bind", default="127.0.0.1")
    args = ap.parse_args()
    httpd = ThreadingHTTPServer((args.bind, args.port), Handler)
    host = args.bind if args.bind != "0.0.0.0" else "<your-LAN-IP>"
    print(f"serving {ROOT}", flush=True)
    for b, name in PHONES.items():
        print(f"{name}: everything javascript:import('http://{host}:{args.port}/{b}1')", flush=True)
        print(f"{name}: keyboard   javascript:import('http://{host}:{args.port}/{b}d1')", flush=True)
    print("per app: d keyboard, g gallery, v video, s system, p launcher; "
          "BLU also c contacts, e settings, a clock (rollbacks: tools/serve.py)", flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
