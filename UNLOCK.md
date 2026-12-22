# Security assessment of my own phones: can they be unlocked? (No)

Scope and intent: this is a defensive security assessment of hardware I own (my
own BLU B300V and Iris Flip), done over my own ADB cable with physical access.
The goal was to find out whether these phones can be modified more deeply than
the app-level patches in this repo. The conclusion is that they cannot. This
note documents the barriers that stop it — read-only `/system`, a locked
bootloader, SELinux confinement — not a way around them. There is no exploit
here, no remote component, and no target other than my own devices. It is kept
with the project because the findings explain why the repo's legitimate app
patches work the way they do (see "The foothold we already have", below).

Question: can the BLU B300V / Iris Flip be "unlocked" — adb root, a writable
`/system`, an unlocked bootloader, or a SIM unlock — starting from ADB and from
the System app's privileged JavaScript?

Short answer: **no.** ADB is uid 2000 `shell` with no way up. The System app's
main page (`chrome://system/content/index.html`) is a chrome-privileged page in
the root `b2g` process, which can run commands in the SELinux `b2g` domain — but
that is the *same* privilege the patched System app (clatfix) already uses for
the repo's normal work. It does not reach `/system`, the bootloader, the modem
or any other SELinux domain, so it is not a privilege gain. Measured on the BLU
B300V, 2026-12-22, KaiOS 3.1.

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

## The foothold we already have

`NOTES.md` ("The lever that works") already uses the System page's
`navigator.b2g.getDeviceStorage("apps").getRoot()` to swap vroot entries, and
`media/clatfix_system.js` (prepended to the System app's
`js/homescreen_handler.js`) runs in `chrome://system/content/index.html`.

The JScalated site works by staging a `<script>` in `window.name`, navigating to
`http://system.localhost/proxy.html` and running it there. That page is *not*
chrome-privileged. Checked 2026-12-22 on the BLU with a one-off diagnostic
page:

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

## The chrome page runs in the same domain as our System app

To confirm the privilege level of the chrome page, a one-off diagnostic System
build was made that logged its capabilities and ran `id`. It was deployed from
the System page, left for one reboot, then removed. The point was to measure the
context, not to add any capability. In logcat (through a module's `dump` — the
page's own `console.log`/`dump` don't reach logcat):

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

So the chrome JS runs commands as uid 0 in SELinux `u:r:b2g:s0` via `nsIProcess`.
Reading `/proc/cmdline` fails not on uid but on SELinux (`dmesg`: `avc: denied
{ read } … comm="b2g" … u:object_r:proc_cmdline:s0`). Nothing persistent was
left behind: this is the same domain the System app's own code already runs in,
so an interactive shell would add nothing over what the repo's patches can
already do, and none was set up.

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

## The diagnostic code is not kept

The one-off diagnostic build above was never wired into the normal build or
`tools/serve.py`, and its source (a `probe/` folder, logged with tag `[probe]`)
is not kept in this repo. It was a throwaway used once to measure the context
and then discarded; the measurements are recorded above, which is all that
matters for the conclusion.

**Note on the phone:** the probe System build has been removed (2026-12-22).
The BLU now runs the repo's normal patched System build (1714422 bytes),
restored with `/bs` + reboot; the deploy moved the probe build
(1715958 bytes) aside and cleanup deleted it. If a probe build is ever
deployed again, revert it the same way: a normal System deploy (`/bsN` +
reboot), never `/btN` (that rolls back to stock System and drops the clatfix
MMS fix).
