# Unlocking: what root we can get, and what it doesn't buy

Question: can the BLU B300V / Iris Flip be "unlocked" — adb root, a root shell,
a writable `/system`, an unlocked bootloader, or a SIM unlock — starting from
ADB and from the System page's privileged JavaScript?

Short answer: **no.** ADB is uid 2000 `shell` with no way up. The System app's
main page (`chrome://system/content/index.html`) is a chrome-privileged page in
the root `b2g` process, and we can run commands from it as uid 0 in the SELinux
`b2g` domain — but that is the *same* privilege the patched System app (clatfix)
already has. It does not reach `/system`, the bootloader, the modem or any other
SELinux domain. Measured on the BLU B300V, 2026-12-22, KaiOS 3.1.

## ADB: a dead end

Checked with the phone connected (`B300V`, build
`BLU/B300V/B300V:10/QKQ1.200623.002/1708589159:user/release-keys`, kernel
`4.9.277-perf+`):

- `ro.build.type=user`, `ro.secure=1`, `ro.debuggable=0`
- `ro.boot.verifiedbootstate=green`, `ro.boot.vbmeta.device_state=locked`
- SELinux `Enforcing` (`/sys/fs/selinux/policyvers` = 130)
- `id` from `adb shell` → `uid=2000(shell) gid=2000(shell)`
- `adb root` → "adbd cannot run as root in production builds"
- no `su` in `/system/bin`, `/system/xbin`, `/sbin`
- `/data/local/webapps` is `root:root` 0700 — unreadable from adb shell

Root processes on the phone: `b2g`, `api-daemon`, `updater-daemon`.

## The System page is the privileged foothold we already have

`NOTES.md` ("The lever that works") already uses the System page's
`navigator.b2g.getDeviceStorage("apps").getRoot()` to swap vroot entries, and
`media/clatfix_system.js` (prepended to the System app's
`js/homescreen_handler.js`) runs in `chrome://system/content/index.html`.

The JScalated site works by staging a `<script>` in `window.name`, navigating to
`http://system.localhost/proxy.html` and running it there. That page is *not*
chrome-privileged. Probed 2026-12-22 with `probe/root_probe.js` on the BLU
(`/bz20261222007`):

```
href=http://system.localhost/proxy.html
principal=n/a
Components=object  ChromeUtils=undefined  Cc=undefined  Ci=undefined  Cu=undefined
Services=undefined  OS=undefined  Subprocess=undefined  dump=function
navigator.b2g keys=(empty)
no Components.classes on this page
```

So `system.localhost/proxy.html` is a certified-app document, not a chrome one.
`Components` exists (Gecko's `window.Components` shim) but the privileged
sub-objects do not.

## Chrome page = uid 0 root shell (same domain as our System app)

To test the chrome page, a one-off System build was made
(`probe/build_probe_system.py`) that prepends `probe/root_probe_system.js` to
`js/homescreen_handler.js` in the already-built patched System zip, signed with
`tools/add_meta_inf.py`, and deployed with `build_selfcontained_deploy.py` via
the System page (tag `sprobedep`). After one reboot, in logcat (through a
module's `dump` — the page's own `console.log`/`dump` don't reach logcat):

```
[probe] start=href=chrome://system/content/index.html
[probe] globals=ChromeUtils=object Components=object Cc=object Ci=object Cu=object ...
[probe] document=nodePrincipal=sys=true
[probe] import resource://gre/modules/Services.jsm=OK
[probe] import resource://gre/modules/osfile.jsm=OK
[probe] import resource://gre/modules/FileUtils.jsm=OK
[probe] import resource://gre/modules/XPCOMUtils.jsm=OK
[probe] import resource://gre/modules/Subprocess.jsm=FAILED (NS_ERROR_FILE_NOT_FOUND)
[probe] nsIFile /data/local/webapps=exists=true entries=installed cached db vroot downloading
[probe] nsIProcess=launched ok
```

`/data/local/tmp/probe-root.txt`, written by `nsIProcess` running
`/system/bin/sh -c '…'`:

```
id=uid=0(root) gid=0(root) groups=0(root) context=u:r:b2g:s0
ctx=u:r:b2g:s0
cat: /proc/cmdline: Permission denied
```

So: arbitrary commands run as uid 0, SELinux `u:r:b2g:s0`, usable straight from
the chrome JS via `nsIProcess`. Reading `/proc/cmdline` fails not on uid but on
SELinux (`dmesg`: `avc: denied { read } … comm="b2g" … u:object_r:proc_cmdline:s0`).
A root command loop or `nc` listener would only be a convenience — it would run
in exactly this same domain, reachable already from the System app's own code.

## What this root cannot do

From `/system/etc/selinux/plat_sepolicy.cil` and `mount` on the BLU:

- **`/system` is read-only.** `/dev/root on / type ext4 (ro,seclabel,nodev,relatime)`.
  b2g has only `(allow b2g system_file (file (ioctl read getattr lock map execute
  execute_no_trans open)))` — read and execute, no write/create. There is no
  `(allow b2g … (filesystem (mount)))` rule, so a remount fails even though
  b2g carries `sys_admin`. Block devices are open/read-only:
  `(allow b2g block_device (blk_file (ioctl read getattr lock map open)))`.
  Nothing in `/system` (adbd, init rc files, verity) can be patched.
- **No domain escape.** No `(type_transition b2g …)` rules. Only
  `connectto`/binder access to other daemons; no file read/write in keystore,
  init, api-daemon or updater-daemon data.
- **No kernel modules.** `(allow b2g self (capability (… sys_module …)))` is
  there, but there is no `(allow b2g self (kernel (module_load)))` rule and no
  writable module directory.
- **Bootloader / verified boot** are untouched by any OS-level root (locked,
  green). `block_device` is read-only too.
- **SIM lock** is modem/TracFone side, unrelated to this.
- **adbd** stays uid 2000: it is an unprivileged `user` build and lives in ro
  `/system`.

The b2g capability line is broad on paper
(`chown dac_override fowner fsetid kill setgid setuid net_bind_service net_admin
net_raw sys_module sys_ptrace sys_admin sys_boot sys_nice sys_resource sys_time`)
and it has `(allow b2g self (process (ptrace execmem)))`, `packet_socket` /
`netlink_route_socket` rw, `(allow b2g device (chr_file … rw))`,
`proc_sysrq` write, `property_data_file` rw, `kernel syslog_read/syslog_mod`.
SELinux's file/class allows still bound what those can reach, and every one of
these is already available to the System app's own chrome JS (same uid and
domain).

## Why this is not an unlock

Our patched System app already runs in this exact context. The probe showed
nothing new: reading `/data/local/webapps`, reading b2g-readable files, raw
sockets, `/data/property`, binder calls to netd/vold/media, read-only partition
dumps — all are reachable from the System package (with `nsIProcess` or XPCOM)
without any listener. So a root `sh` is a research convenience (interactive,
no rebuild/reboot per command), not a new privilege boundary, and not a path to
the things "unlock" means here.

For reference, the old one-click root shell (CVE-2023-33294, port 2929) is not
present on this build (`CVE.md`); the browser-engine weakness (Gecko 84) and
CVE-2023-27108 remain as described there.

## Reproducing the probe

Source kept under `probe/` (nothing wired into the normal build or
`tools/serve.py`):

- `probe/root_probe.js` — capability probe for a page such as
  `system.localhost/proxy.html` (logged with tag `[probe]`).
- `probe/root_probe_system.js` — probe prepended to
  `js/homescreen_handler.js`; writes `/data/local/tmp/probe-root.txt` and
  `probe-chrome.txt`.
- `probe/build_probe_system.py --device blu-b300v` — builds a one-off System
  package from `build/<device>/system/application.zip` into
  `probe/out/<device>/` plus a self-contained deploy module.

To run it: build, point a temporary serve alias at
`probe/out/<device>/deploy_probe_system.js`, deploy it from the System page
after the JScalated loader, reboot, then read
`/data/local/tmp/probe-root.txt` and the `[probe]` lines.

**Note on the phone:** the BLU still has the probe System build deployed
(1715958 bytes; the repo's normal BLU System build is 1714422 bytes, and the
previously deployed one was 1714362). Restore it with a normal System deploy
(`/bsN` + reboot); `/btN` would go all the way back to stock System.
