#!/usr/bin/env python3
"""serve.py — one-file dev server for the keyboard deploy.

Serves:
  Nokia 2780:
  /d   the self-contained deploy module (zip embedded, cache-busted by path)
  /r   the rollback script (restores the stock keyboard symlink)
  /g   Gallery deploy   (build/deploy_gallery.js,  tools/build_media_apps.py)
  /h   Gallery rollback (build/recover_gallery.js)
  /v   Video deploy     (build/deploy_video.js)
  /w   Video rollback   (build/recover_video.js)
  /l   read-only listing of vroot (deploy/vroot_list.js)
  /s   System app deploy (browser Top Sites); test on a spare phone first
  /t   System app rollback (only works while the System app still runs)
  /p   Launcher deploy (quick dial key actions); test on a spare phone first
  /q   Launcher rollback
  BLU B300V (the Nokia letter with a b in front; B works too):
  /bd  keyboard deploy   (build/blu-b300v/deploy_selfcontained.js)
  /br  keyboard rollback (same script as /r)
  /bl  listing of vroot  (same script as /l)
  /bg  Gallery deploy    (build/blu-b300v/deploy_gallery.js)
  /bh  Gallery rollback  (build/blu-b300v/recover_gallery.js)
  /bv  Video deploy      (build/blu-b300v/deploy_video.js)
  /bw  Video rollback    (build/blu-b300v/recover_video.js)
  /bs  System app deploy   (build/blu-b300v/deploy_system.js)
  /bt  System app rollback (only works while the System app still runs)
  /bp  Launcher deploy     (build/blu-b300v/deploy_launcher.js)
  /bq  Launcher rollback
  /bc  Contacts deploy     (build/blu-b300v/deploy_contact.js), BLU only
  /bk  Contacts rollback
  /be  Settings deploy     (build/blu-b300v/deploy_settings.js), BLU only
  /bf  Settings rollback
  Iris Flip (the Nokia letter with an i in front; I works too):
  /id /ir keyboard, /ig /ih Gallery, /iv /iw Video, /is /it System,
  /ip /iq Launcher, /il listing of vroot (files in build/iris-flip/)
  Each also answers with any number after the letter (/d7, /bd2, /g3, ...), so every
  import can use a URL the phone has never seen.
  /    anything else from this repo (handy for reading files)

Run on the Mac:
    python3 tools/serve.py                 # 127.0.0.1:8088 + adb reverse
    python3 tools/serve.py --bind 0.0.0.0  # LAN access instead
"""
import argparse
import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ALIASES = {
    "/d": "build/nokia-2780/deploy_selfcontained.js",
    "/r": "deploy/fs_recover.js",
    "/g": "build/deploy_gallery.js",
    "/h": "build/recover_gallery.js",
    "/v": "build/deploy_video.js",
    "/w": "build/recover_video.js",
    "/l": "deploy/vroot_list.js",
    "/s": "build/deploy_system.js",
    "/t": "build/recover_system.js",
    "/p": "build/deploy_launcher.js",
    "/q": "build/recover_launcher.js",
    "/bd": "build/blu-b300v/deploy_selfcontained.js",
    "/br": "deploy/fs_recover.js",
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
    "/bl": "deploy/vroot_list.js",
    "/id": "build/iris-flip/deploy_selfcontained.js",
    "/ir": "deploy/fs_recover.js",
    "/ig": "build/iris-flip/deploy_gallery.js",
    "/ih": "build/iris-flip/recover_gallery.js",
    "/iv": "build/iris-flip/deploy_video.js",
    "/iw": "build/iris-flip/recover_video.js",
    "/is": "build/iris-flip/deploy_system.js",
    "/it": "build/iris-flip/recover_system.js",
    "/ip": "build/iris-flip/deploy_launcher.js",
    "/iq": "build/iris-flip/recover_launcher.js",
    "/il": "deploy/vroot_list.js",
}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        super().end_headers()

    def do_GET(self):
        path = self.path.split("?")[0]
        # Numbered aliases: /d2, /bd2, /g3, ... (avoid any cached module URL).
        m = re.match(r"^/([bBiI]?)([a-z])\d*$", path)
        target = ALIASES.get("/" + m.group(1).lower() + m.group(2)) if m else None
        if target:
            try:
                with open(os.path.join(ROOT, target), "rb") as f:
                    data = f.read()
            except OSError:
                self.send_error(404)
                return
            self.send_response(200)
            self.send_header("Content-Type", "text/javascript; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
            print(f"{path} -> {target}", flush=True)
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
    for name, b in (("Nokia 2780", ""), ("BLU B300V", "b"), ("Iris Flip", "i")):
        print(f"{name}: deploy   javascript:import('http://{host}:{args.port}/{b}d1')", flush=True)
        print(f"{name}: rollback javascript:import('http://{host}:{args.port}/{b}r1')", flush=True)
    print("deploy/rollback: gallery /gN /hN, video /vN /wN, launcher /pN /qN, system /sN /tN", flush=True)
    print("BLU: the same with a b in front (/bgN, ...); Iris: with an i (/igN, ...)", flush=True)
    httpd.serve_forever()


if __name__ == "__main__":
    main()
