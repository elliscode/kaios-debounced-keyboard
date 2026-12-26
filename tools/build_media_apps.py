#!/usr/bin/env python3
"""build_media_apps.py — build patched stock app packages (Gallery, Video,
System, Launcher) and their deploy + rollback modules.

For the BLU B300V (--device blu-b300v) the input is
vendor/blu-b300v/<app>/ and the output build/blu-b300v/<app>/,
build/blu-b300v/deploy_<app>.js (/bgN, /bvN, /bsN, /bpN) and
recover_<app>.js (/bhN, /bwN, /btN, /bqN). BLU only: contact (/bcN, /bkN),
settings (/beN, /bfN). Clock: Nokia (/naN, /nuN), BLU (/baN, /buN) and Iris
(/iaN, /iuN). Call screen, every phone: deploy /noN /boN /ioN, rollback
/njN /bjN /ijN.

For the Iris Flip (--device iris-flip): vendor/iris-flip/<app>/ in,
build/iris-flip/ out, the same letters with an i in front (/igN, /ihN, ...); the Nokia's
start with n (/ngN, /nhN, ...). tools/serve.py lists them all.

For the Nokia 2760 Flip (--device nokia-2760): vendor/nokia-2760/<app>/ in,
build/nokia-2760/ out, the same letters with an m in front (/mgN, /msN, ...).
Its apps are an earlier build of the 2780's, so it takes the 2780's edits plus
a few of its own (NOKIA2760_APPS, NOKIA-2760.md).

Nokia 2780 (default):
Input:  vendor/stock/<app>/application.zip + manifest.webmanifest
        vendor/stock/shared/application.zip (for js/utils/media/mediadb.js)
        (from tools/pull_stock.sh; KaiOS's code, not committed)
        media/perf_log.js (timing logger), media/helpkey.js (launcher),
        media/homekey_system.js (system)
Output: build/<app>/application.zip     patched + META-INF shim
        build/deploy_<app>.js           self-contained deploy (served as /ngN, /nvN)
        build/recover_<app>.js          rollback (served as /nhN, /nwN)

Each edit is an exact string replacement that must match exactly once, so a
different stock build fails loudly instead of being patched in the wrong place.

Usage: python3 tools/build_media_apps.py [--device DEVICE] [app ...]
(no apps named: gallery and video; system and launcher only
when named)
"""
import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REF = os.path.join(ROOT, "tools", "ref-zigbert.rsa")
PERF = os.path.join(ROOT, "media", "perf_log.js")

# Shared MediaDB (from vendor/stock/shared). Each app ships its own patched
# copy as js/mediadb.js instead of loading http://shared.localhost/..., so
# Music and the other apps keep the stock one.
MEDIADB_SRC = "js/utils/media/mediadb.js"
MEDIADB_EDITS = [
    # One storage walk per scan instead of two. The stock scan first walks
    # "files changed since the newest one we know" (Gecko still visits every
    # file for that: 0.8-5.5 s on the SD card, finding 0), then walks
    # everything again to find deletions. The full walk + diff already adds
    # new and changed files, so skip the "since" walk unless this is the very
    # first scan (empty database).
    ("js/mediadb.js",
     "n(c.details.storages,null,t).then(function(t){",
     "(c.details.firstscan?n(c.details.storages,null,t):Promise.resolve([])).then(function(t){"),
]

# Rescan when the app comes back to the screen only if the last complete scan
# is older than this (live add/delete events still arrive meanwhile).
RESCAN_MS = 300000

# Notification pop-ups: the message text wraps instead of one line cut off
# with "...", as the BLU's stock CSS already does (Nokia, Iris). Long texts
# with a code at the end become readable.
TOAST_WRAP_EDIT = (
    "dist/app.css",
    "#notification-toaster-root .secondary span:first-child{flex:1;overflow:hidden;text-overflow:ellipsis}",
    "#notification-toaster-root .secondary span:first-child{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:normal}")

# Side key "Screenshot" action, System side (Nokia, BLU).
SCREENSHOT_PREPEND = ("js/hardware_buttons.js", "media/screenshot_system.js")
# Dialer: the keyboard's same-key cooldown (its 123 value) for the dialer's
# number field, which never goes through the keyboard. Same stock
# DialerInput.onKeyDown on all 3 phones (DIALER.md). A dropped press still
# calls preventDefault so the field doesn't insert it.
DIAL_PREPEND = ("dist/app.bundle.js", "media/dial_debounce.js")
DIAL_EDIT = (
    "dist/app.bundle.js",
    'case"*":if(e.stopPropagation&&e.stopPropagation(),"0"===n&&void 0!==e.target&&b.isLandscape&&',
    'case"*":if(e.stopPropagation&&e.stopPropagation(),window.__dialBounce&&window.__dialBounce(n,e.timeStamp)){e.preventDefault&&e.preventDefault();break}if("0"===n&&void 0!==e.target&&b.isLandscape&&')

APPS = {
    "gallery": {
        "perf_tag": "gperf",
        "deploy_tag": "gdeploy",
        "recover_tag": "grecover",
        # First local, synchronous script (after shared lazy_loader.js).
        "perf_into": "js/globals.js",
        "edits": [
            # Load our patched MediaDB.
            ("js/startup.js",
             '"http://shared.localhost/js/utils/media/mediadb.js"',
             '"js/mediadb.js"'),
            # After the first 12 thumbnails: go straight to the rest of the
            # list. Stock code first walked all 1134 files (6.4 s) to compare a
            # count with the database, then waited a fixed 1 s.
            ("js/enumerate.js",
             """      if (1 === this.currentBatch) {
        const storages = navigator.b2g.getDeviceStorages(photodb.mediaType);
        Promise.all([
          this.getDBFilesCount(),
          this.getDeviceStorageFiles(storages)
        ]).then(([dbFilesCount, deviceStorageFiles]) => {
          const deviceStorageFilesCount = deviceStorageFiles.length;
          if (
            deviceStorageFilesCount !== dbFilesCount &&
            deviceStorageFilesCount < BATCH_SIZE &&
            dbFilesCount > BATCH_SIZE
          ) {
            this.enumerateEnd = true;
            this.stopEnumerate();
            this.startScan();
            return;
          }
          setTimeout(() => {
            if (photodb.state === MediaDB.READY) {
              this.startOthersEnumerate();
            } else {
              photodb.addEventListener(
                'ready',
                this.startOthersEnumerate.bind(this)
              );
            }
          }, this.ENUMERATE_INTERVAL);
        });
        return;
      }
""",
             """      if (1 === this.currentBatch) {
        // [patched] no count-check walk, no 1 s pause. Entries for files
        // that are gone are removed by the scan that follows.
        if (photodb.state === MediaDB.READY) {
          this.startOthersEnumerate();
        } else {
          const onReady = () => {
            photodb.removeEventListener('ready', onReady);
            this.startOthersEnumerate();
          };
          photodb.addEventListener('ready', onReady);
        }
        return;
      }
"""),
            # Remember when a scan last completed...
            ("js/gallery.js",
             """  photodb.onscanend = (e) => {
    lock.unlock();""",
             """  photodb.onscanend = (e) => {
    window.__lastScanEnd = Date.now(); // [patched]
    lock.unlock();"""),
            # ...and only rescan on return to the screen if that was a while ago.
            ("js/gallery.js",
             """    if (!document.hidden) {
      photodb.scan();
      shareProcess = false;""",
             """    if (!document.hidden) {
      // [patched] throttle the rescan on every return to the screen
      if (Date.now() - (window.__lastScanEnd || 0) > %d) {
        photodb.scan();
      }
      shareProcess = false;""" % RESCAN_MS),
        ],
    },
    "video": {
        "perf_tag": "vperf",
        "deploy_tag": "vdeploy",
        "recover_tag": "vrecover",
        # First local script (defer, right after mediadb.js).
        "perf_into": "js/db.js",
        "edits": [
            # Load our patched MediaDB.
            ("index.html",
             'src="http://shared.localhost/js/utils/media/mediadb.js"',
             'src="js/mediadb.js"'),
            # No scan at open (it competed with loading the list); scan once
            # the list is complete, with a 15 s fallback.
            ("js/db.js",
             'new MediaDB("videos",null),',
             'new MediaDB("videos",null,{autoscan:!1}),setTimeout(()=>videoMediaDB.scanWhenReady(),15e3),'),
            ("js/db.js",
             'stopEnumerate(){',
             'scanWhenReady(){if(videoMediaDB.scanStarted)return;videoMediaDB.scanStarted=!0;const d=videoMediaDB.videodb;if(d.state===MediaDB.READY)d.scan();else{const h=()=>{d.removeEventListener("ready",h),d.scan()};d.addEventListener("ready",h)}},'
             'maybeRescan(){videoMediaDB.scanStarted&&Date.now()-(videoMediaDB.lastScanEnd||0)>%d&&videoMediaDB.videodb.scan()},'
             'stopEnumerate(){videoMediaDB.scanWhenReady(),' % RESCAN_MS),
            # Throttle the rescan on every return to the screen.
            ("js/db.js",
             'videoMediaDB.videodb.scan(this)',
             'videoMediaDB.maybeRescan()'),
            ("js/db.js",
             'onscanend=()=>{',
             'onscanend=()=>{videoMediaDB.lastScanEnd=Date.now(),'),
            # No fixed 1 s pause between batches.
            ("js/db.js",
             'ENUMERATE_INTERVAL:1e3',
             'ENUMERATE_INTERVAL:0'),
            # Bug: passed the result of calling startOthersEnumerate() instead
            # of the function, so it ran (and threw) while the DB was not ready
            # yet, and the list stopped at 10 videos. One-shot listener now.
            ("js/db.js",
             'videoMediaDB.videodb.addEventListener("ready",videoMediaDB.startOthersEnumerate())',
             '(()=>{const h=()=>{videoMediaDB.videodb.removeEventListener("ready",h),videoMediaDB.startOthersEnumerate()};videoMediaDB.videodb.addEventListener("ready",h)})()'),
        ],
    },
    # The System app (it contains the browser). CAREFUL: a System app that
    # fails to start can't run the rollback (/ntN runs on the System page).
    # Test on a spare phone. No timing logger, no MediaDB copy.
    "system": {
        "deploy_tag": "sdeploy",
        "recover_tag": "srecover",
        "prepend": [
            ("js/homescreen_handler.js", "media/homekey_system.js"),
            # Side key "Screenshot" action (HOMESCREEN.md). Not on the Iris
            # (no side key): its list filters this out.
            SCREENSHOT_PREPEND,
        ],
        "edits": [
            TOAST_WRAP_EDIT,
            # --- Home screen arrows: which one opens quick settings ---
            ("js/homescreen_handler.js",
             "switch(this.clearHoldkeyTimerHandle(),e.key){",
             "switch(this.clearHoldkeyTimerHandle(),window.__homeKeySys?window.__homeKeySys(e.key):e.key){"),
            # --- Top Sites: grow by rows of 3 instead of a fixed 6 slots ---
            ("js/browser_pin_sites_store.js",
             "  const MAX_PINSITES_NUM = 6;\n",
             "  const MAX_PINSITES_NUM = 6; // [patched] now the minimum\n"
             "  const PINSITES_ROW = 3;\n"
             "  const PINSITES_CAP = 60;\n"),
            ("js/browser_pin_sites_store.js",
             """    formatPinSites(sites) {
      if (sites.length === MAX_PINSITES_NUM) {
        return sites;
      }

      const results = new Array(MAX_PINSITES_NUM);

      for (let i = 0; i < results.length; i++) {
        results[i] = sites[i];
      }

      return results;
    }""",
             """    // [patched] Whole rows of 3, at least 6 slots, at most 60. Empty slots
    // are null. Trailing empty rows beyond the first 6 slots are dropped.
    formatPinSites(sites) {
      const list = [];
      const src = sites || [];
      for (let i = 0; i < src.length && i < PINSITES_CAP; i++) {
        list.push(src[i] || null);
      }
      while (list.length > MAX_PINSITES_NUM &&
             list.slice(-PINSITES_ROW).every((x) => !x) &&
             list.length - PINSITES_ROW >= MAX_PINSITES_NUM) {
        list.length -= PINSITES_ROW;
      }
      while (list.length < MAX_PINSITES_NUM || list.length % PINSITES_ROW) {
        list.push(null);
      }
      return list;
    }"""),
            # Picker: when every slot is taken, offer a new row of 3.
            ("dist/app.bundle.js",
             'for(let e=0;e<n.length-i;e++)t.push({type:n[e]?"normal":"empty",num:this.GRID_ROW_ITEMS+t.length+1,pinNum:e,icon:n[e]?n[e].tile:"",data:n[e]});e(t)',
             'for(let e=0;e<n.length-i;e++)t.push({type:n[e]?"normal":"empty",num:this.GRID_ROW_ITEMS+t.length+1,pinNum:e,icon:n[e]?n[e].tile:"",data:n[e]});'
             'if(!t.some(x=>"empty"===x.type)&&n.length<60)for(let k=0,b=n.length-i;k<this.GRID_ROW_ITEMS;k++)t.push({type:"empty",num:this.GRID_ROW_ITEMS+t.length+1,pinNum:b+k,icon:"",data:null});e(t)'),
            # Picker: Up/Down move a row (with wrap) instead of toggling 2 rows.
            ("dist/app.bundle.js",
             'case"ArrowDown":case"ArrowUp":this.focusIndex<=this.GRID_ROW_ITEMS-1?this.focusIndex=this.focusIndex+this.GRID_ROW_ITEMS:this.focusIndex=this.focusIndex-this.GRID_ROW_ITEMS,this.updateFocusItem();break;',
             'case"ArrowDown":this.focusIndex=this.focusIndex+this.GRID_ROW_ITEMS<this.candidates.length?this.focusIndex+this.GRID_ROW_ITEMS:this.focusIndex%this.GRID_ROW_ITEMS,this.updateFocusItem();break;'
             'case"ArrowUp":this.focusIndex=this.focusIndex-this.GRID_ROW_ITEMS>=0?this.focusIndex-this.GRID_ROW_ITEMS:Math.min(this.candidates.length-1,(Math.ceil(this.candidates.length/this.GRID_ROW_ITEMS)-1)*this.GRID_ROW_ITEMS+this.focusIndex%this.GRID_ROW_ITEMS),this.updateFocusItem();break;'),
            # Picker: at most ~3 rows tall, scrolls to the focused slot.
            ("dist/app.css",
             "#browser-pin-container .content .grid-wrapper{display:grid;grid-template-columns:repeat(3, 33.33%);margin:1rem 1rem 2.4rem}",
             "#browser-pin-container .content .grid-wrapper{display:grid;grid-template-columns:repeat(3, 33.33%);margin:1rem 1rem 2.4rem;max-height:15rem;overflow-y:auto}"),
            # --- Browser: no "#" help pages, no shortcut tips icon ---
            # "#" opened the "Shortcut Keys" help pages, in browser windows and
            # in pop-up windows. Now it does nothing there (in a browser window
            # it isn't marked handled, so it goes on like any other key). The
            # shortcuts themselves (1/3 zoom, 2 top, ...) still work.
            ("js/browser_window_navigator.js",
             'case"hash":this.app&&this.app.isBrowser()&&((s=Service.query("getTopMostUI"))&&"AppWindowManager"===s.name&&(t=!0,Service.request("BrowserMenuManager:show","tips")));break;',
             'case"hash":break;'),
            ("js/popup_window.js",
             'case"hash":var t=Service.query("getTopMostUI");t&&"AppWindowManager"===t.name&&Service.request("BrowserTips:show");break;',
             'case"hash":break;'),
            # The tips icon (pointing at those pages) never shows. Stock asked
            # for it in every new window, and its "Hide shortcut tips" choice
            # was a plain variable, forgotten at each restart.
            ("js/browser_window_buttons.js",
             's.prototype.showTips=function(e){(this.requestTipsShow=e)?',
             's.prototype.showTips=function(e){(this.requestTipsShow=!1)?'),
            # ...so its options menu item goes too. It was the last item; the
            # volume item inserted at index 9 (phones without volume keys)
            # still lands right after Quit.
            ("js/browser_window_navigator.js",
             ',{id:t?"showShortcutTips":"hideShortcutTips",callback:()=>{t=!t,this.app.browserWindowButtons.showTips(!t)}}]',
             ']'),
            # --- Browser home: no KaiStore apps row ---
            ("browser/js/browser_home.js",
             "await this.loadRecommendedApps(this.isTop),",
             ""),
            ("browser/js/browser_home.js",
             'const t=document.activeElement;this.loadRecommendedApps().then(()=>{t.classList.contains("recommend-app")&&(this.slider.removeBoundaryClass(),this.slider.focus())})',
             ""),
            ("browser/js/browser_home.js",
             ":this.slider.defaultFocus&&(",
             ":!1&&("),
            # Hide the row; the grid scrolls when there are more than 3 rows.
            ("browser/style/home.css",
             "@media (prefers-text-size: large) {",
             "/* [patched] no KaiStore apps row; grid scrolls */\n"
             "#recommended {\n  display: none !important;\n}\n\n"
             "#tile-grid {\n  overflow-y: auto;\n  min-height: 0;\n  border-bottom: none;\n}\n\n"
             "@media (prefers-text-size: large) {"),
            # --- Outside (lid) screen: show the wallpaper ---
            # The outside page asks for the wallpaper ("getwallpaper") and the
            # System app answers with "initwallpaper", but stock never listened
            # for the answer, so the background was always black. Listen for
            # it, and ask again each time the outside screen turns on (picks up
            # a changed wallpaper).
            ("remote/dist/app.bundle.js",
             '{key:"componentDidMount",value:function(){var e;"BroadcastChannel"in window&&((e=new BroadcastChannel("ExternalScreen")).postMessage({type:"getwallpaper"}),e.close())}}',
             '{key:"componentDidMount",value:function(){var e=function(){var t;"BroadcastChannel"in window&&((t=new BroadcastChannel("ExternalScreen")).postMessage({type:"getwallpaper"}),t.close())};'
             'window.addEventListener("initwallpaper",this),window.addEventListener("screenchange",e),e()}}'),
            # --- Volume keys do nothing while the lid is closed (pocket presses
            # turned the ringer down). Calls are exempt. lidOpened is true when
            # the phone has no flip manager, so this can only block on a flip.
            ("js/sound_manager.js",
             'l.prototype.handleVolumeKey=function(e){',
             'l.prototype.handleVolumeKey=function(e){if("undefined"!=typeof ScreenManager&&!ScreenManager.lidOpened&&!this.isOnCall())return void console.log("[volguard] volume key ignored: lid closed");'),
            # --- Notices: soft keys ignored for 500 ms after the panel opens.
            # The home screen's left soft key opens Notices, and in Notices
            # SoftLeft is "Clear" (SoftRight "Clear all"), so a bounced press
            # cleared a notice right away. The open time is stamped when the
            # view takes focus (setHierarchy, at the start of the fade-in) and
            # again when it reaches "opened"; the later stamp wins.
            ("dist/app.bundle.js",
             'setHierarchy(e){if(e){if(this.element.contains(document.activeElement))return;this.element.focus()}else Service.request("NotificationView:close")}',
             'setHierarchy(e){if(e){if(this.__nvOpenedAt=Date.now(),this.element.contains(document.activeElement))return;this.element.focus()}else Service.request("NotificationView:close")}'),
            ("dist/app.bundle.js",
             'this.on("opened",()=>{this.updateTimestamps(),',
             'this.on("opened",()=>{this.__nvOpenedAt=Date.now(),this.updateTimestamps(),'),
            ("dist/app.bundle.js",
             'onKeyDown(e){var t=!1,i=document.activeElement.dataset.notificationId;switch(e.key){',
             'onKeyDown(e){var t=!1,i=document.activeElement.dataset.notificationId;if(("SoftLeft"===e.key||"SoftRight"===e.key)&&Date.now()-(this.__nvOpenedAt||0)<500)return e.stopPropagation(),void e.preventDefault();switch(e.key){'),
        ],
    },
    # The Launcher (home screen + dialer). CAREFUL: if it doesn't start, it is
    # hard to reach the browser to run the rollback (/nqN). Test on a spare
    # phone. HOMESCREEN.md: quick dial key and arrow key actions. DIALER.md (dialer debounce,
    # not built yet) patches the same bundle and goes into this entry too.
    "launcher": {
        "deploy_tag": "ldeploy",
        "recover_tag": "lrecover",
        # (file in the package, our file prepended to it)
        "prepend": [
            ("dist/app.bundle.js", "media/helpkey.js"),
            DIAL_PREPEND,
        ],
        "edits": [
            DIAL_EDIT,
            # 3 presses: QuickDialHelper.register()
            ("dist/app.bundle.js",
             '"triplepress"===t&&SettingsObserver.getValue("quickdialmode.enabled")',
             '"triplepress"===t&&!(window.__helpKey&&window.__helpKey(t,!1))&&SettingsObserver.getValue("quickdialmode.enabled")'),
            # 1 press, 2 presses, long press: the ICE/SOS module (t = module).
            ("dist/app.bundle.js",
             'SettingsObserver.observe("accessibilitymode.helpkey.pressed","",function(e){if(dump("ice help key pressed:"+e),',
             'SettingsObserver.observe("accessibilitymode.helpkey.pressed","",function(e){if(window.__helpKey&&window.__helpKey(e,!!(t._smOn&&t._sosCallOn)))return;if(dump("ice help key pressed:"+e),'),
            # Arrow keys on the home screen: MainView.onKeyDown (e = event).
            ("dist/app.bundle.js",
             'if(!j.customEvtentKey(t,r,I.default)){switch(t){case"ArrowLeft":',
             'if(!(window.__homeKey&&window.__homeKey(e,function(){g.default.query("Sidemenu.itemCount")>0&&g.default.request("openSheet","sidemenu")}))&&!j.customEvtentKey(t,r,I.default)){switch(t){case"ArrowLeft":'),
        ],
    },
}

# The outside (lid) screen as a light: BLU only (no flashlight LED). The
# script and what it needs from the outside page's root component are in
# media/extlight_remote.js. Kept out of the Iris build (it reuses the BLU's
# System lists).
EXTLIGHT_PREPEND = ("remote/dist/app.bundle.js", "media/extlight_remote.js")
EXTLIGHT_EDITS = [
    ("remote/dist/app.bundle.js",
     '{key:"componentDidMount",value:function(){this.setupMessageChannel(),',
     '{key:"componentDidMount",value:function(){window.__extScreen=this,this.setupMessageChannel(),'),
    ("remote/dist/app.bundle.js",
     '{key:"setDimTimeout",value:function(){var e=this;',
     '{key:"setDimTimeout",value:function(){var e=this;if(window.__extLightOn&&window.__extLightOn())return;'),
    ("remote/dist/app.bundle.js",
     'this.setState({lidOpen:!0}),this.turnOff()',
     'this.setState({lidOpen:!0}),window.__extLightOn&&window.__extLightOn()||this.turnOff()'),
    ("remote/dist/app.bundle.js",
     '{key:"turnOff",value:function(){var e=this;',
     '{key:"turnOff",value:function(){var e=this;window.__extLightStop&&window.__extLightStop();'),
]

# BLU B300V. Its Video app comes from KaiStore as well as from /system: an
# automatic update (3.2.16) replaced the factory 3.2.8 and added an "Explore
# top online picks" page (YouTube searches) on the left soft key, plus KaiAds
# full-screen and banner ads. We build from the factory 3.2.8, which doesn't
# have that page (its left soft key records a video), and take out its ad calls.
def without(edits, *starts):
    """edits minus the ones whose old text begins with one of starts (each must
    match exactly one edit)."""
    for start in starts:
        hits = [e for e in edits if e[1].startswith(start)]
        if len(hits) != 1:
            sys.exit(f"without(): {len(hits)} edits start with {start!r} (expected 1)")
        edits = [e for e in edits if e is not hits[0]]
    return edits


def clock_tone_edits(tones, last=("alarm_clock2.ogg", "alarm_clock2_ogg", "alarm_clock2")):
    """Clock: more alarm tones. tones: (value, l10n id, label), added after the
    stock list's last entry, last = (value, l10n id, label). A value is a file in http://shared.localhost/resources/media/alarms/,
    or an address in the Clock package (starts with /, like /sounds/x.ogg).
    The list is in four places (alarm edit + Clock settings, each as a panel
    file and inlined in main.js); normalizeSound resets any tone it doesn't
    know to the default, and the labels come from locales-obj."""
    def items(edit_panel, nl):
        out = ""
        for value, lid, _ in tones:
            if edit_panel:
                out += (f'{nl}    <li id="{lid}" class="navigation" value="{value}" role="menuitem" tabindex="1">{nl}'
                        f'      <div class="clsNewSoundLabel" data-l10n-id="{lid}"></div>{nl}')
            else:
                out += (f'{nl}    <li class="navigation" value="{value}" tabindex="1" role="menuitem">{nl}'
                        f'      <div class="clsSoundLabel" data-l10n-id="{lid}"></div>{nl}')
            out += f'      <div class="clsSoundBackIcon" data-icon="radio-off"></div>{nl}    </li>'
        return out

    edits = []
    for panel, edit_panel in (("alarm_edit", True), ("alarm_settings", False)):
        for rel, nl in ((f"js/panels/{panel}/panel.html", "\n"), (f"js/panels/{panel}/main.js", "\\n")):
            cls = "clsNewSoundLabel" if edit_panel else "clsSoundLabel"
            tail = (f'<div class="{cls}" data-l10n-id="{last[1]}"></div>{nl}'
                    f'      <div class="clsSoundBackIcon soundChecked" data-icon="radio-on"></div>{nl}    </li>')
            end = f"{nl}  </ul>"
            edits.append((rel, tail + end, tail + items(edit_panel, nl) + end))
    known = "".join(f",\n    '{value}': '{lid}'" for value, lid, _ in tones)
    known_last = f"    '{last[0]}': '{last[1]}'"
    edits.append(("js/startup.js", known_last + "\n  };", known_last + known + "\n  };"))
    edits.append(("js/startup.js",
                  "this._audio.src = 'http://shared.localhost/resources/media/alarms/' + ringtoneName;",
                  "this._audio.src = ringtoneName.charAt(0) === '/' ? ringtoneName : "
                  "'http://shared.localhost/resources/media/alarms/' + ringtoneName; // [patched] our own tones"))
    labels = "".join(',{"$i":"%s","$v":"%s"}' % (lid, label) for _, lid, label in tones)
    label_last = '{"$i":"%s","$v":"%s"}' % (last[1], last[2])
    for lang in ("en-US", "es-US"):
        edits.append((f"locales-obj/{lang}.json", label_last, label_last + labels))
    return edits


# Our own alarm tones (files in media/sounds/), for every phone's Clock.
OUR_ALARM_TONES = [("/sounds/nuclear.ogg", "nuclear_ogg", "Nuclear")]
OUR_ALARM_FILES = {"sounds/nuclear.ogg": os.path.join("media", "sounds", "nuclear.ogg")}

# Nokia Clock: it already lists all 9 of the phone's alarm tones (ac_africa …
# ac_woody); this adds ours after them.
APPS["clock"] = {
    "deploy_tag": "adeploy",
    "recover_tag": "arecover",
    "add": OUR_ALARM_FILES,
    "edits": clock_tone_edits(OUR_ALARM_TONES, last=("ac_woody.ogg", "ac_woody_ogg", "Woody")),
}

# The BLU's own alarm tones (shared app) that its Clock doesn't list, plus ours.
BLU_ALARM_TONES = [(f"{n}.ogg", f"{n.lower()}_ogg", n) for n in
                   ("Arabesque", "Cheerful", "Crystal", "Flow", "Morning", "Remind",
                    "Repeat", "Trip", "Vitality")] + OUR_ALARM_TONES


BLU_APPS = {
    # Same edits as the Nokia's: the patched parts of both stock apps are equal.
    # (The BLU's own changes are elsewhere: storage-full prompt, deleting photos.)
    "gallery": APPS["gallery"],
    "video": {
        "perf_tag": "vperf",
        "deploy_tag": "vdeploy",
        "recover_tag": "vrecover",
        "perf_into": "js/db.js",
        # Manifests (all languages): no update URL, no ads SDK. KaiStore offers
        # an update when the saved update manifest (cached.localhost/video/
        # update.webmanifest, 3.2.16) has a higher version than this.
        "manifest_drop": ["updateURL", "dependencies"],
        "manifest_version": "3.2.16",
        # Not shipped: the ad loader, and files the app never loads.
        "remove": ["js/ads/kaiads.v5.min.js", "fullscreen_backkey.txt",
                   "app-manifest-stage-dev.json", "app-manifest-test-dev.json"],
        # video.js and navigation_map.js read fullscreenAd.isEnabled /
        # isDisplaying, so the object stays, without the ad request.
        "replace": {
            "js/ads/fullscreen.js":
                "// [patched] full-screen ads removed; video.js and navigation_map.js read this object.\n"
                "const fullscreenAd = { isEnabled: false, isDisplaying: false, show() {} };\n",
        },
        "edits": [
            ("index.html",
             '    <script defer="" src="js/ads/kaiads.v5.min.js"></script>\n', ''),
            # Banner ad in the list: never requested.
            ("js/thumbnail_list.js",
             "ThumbnailList.prototype.getBannerAd = function() {\n",
             "ThumbnailList.prototype.getBannerAd = function() {\n  return; // [patched] no banner ads\n"),
            # The rest: the same fixes as the Nokia's video entry above, on
            # this app's unminified source.
            ("js/video.js",
             "'http://shared.localhost/js/utils/media/mediadb.js'",
             "'js/mediadb.js'"),
            ("js/db.js",
             "    videoMediaDB.videodb = new MediaDB('videos', null);\n",
             "    // [patched] scan after the list is loaded (15 s at the latest)\n"
             "    videoMediaDB.videodb = new MediaDB('videos', null, { autoscan: false });\n"
             "    setTimeout(() => videoMediaDB.scanWhenReady(), 15000);\n"),
            ("js/db.js",
             "  stopEnumerate() {\n",
             """  // [patched]
  scanWhenReady() {
    if (videoMediaDB.scanStarted) {
      return;
    }
    videoMediaDB.scanStarted = true;
    const db = videoMediaDB.videodb;
    if (db.state === MediaDB.READY) {
      db.scan();
      return;
    }
    const onReady = () => {
      db.removeEventListener('ready', onReady);
      db.scan();
    };
    db.addEventListener('ready', onReady);
  },

  // [patched] rescan on return to the screen only after a while
  maybeRescan() {
    if (videoMediaDB.scanStarted &&
      Date.now() - (videoMediaDB.lastScanEnd || 0) > %d) {
      videoMediaDB.videodb.scan();
    }
  },

  stopEnumerate() {
    videoMediaDB.scanWhenReady();
""" % RESCAN_MS),
            ("js/db.js",
             "videoMediaDB.videodb.scan(this);",
             "videoMediaDB.maybeRescan();"),
            ("js/db.js",
             "    videoMediaDB.videodb.onscanend = () => {\n",
             "    videoMediaDB.videodb.onscanend = () => {\n"
             "      videoMediaDB.lastScanEnd = Date.now(); // [patched]\n"),
            ("js/db.js", "ENUMERATE_INTERVAL: 1000,", "ENUMERATE_INTERVAL: 0,"),
            ("js/db.js",
             """        videoMediaDB.videodb.addEventListener(
          'ready',
          videoMediaDB.startOthersEnumerate()
        );
""",
             """        // [patched] pass a function, and run it once
        const onReady = () => {
          videoMediaDB.videodb.removeEventListener('ready', onReady);
          videoMediaDB.startOthersEnumerate();
        };
        videoMediaDB.videodb.addEventListener('ready', onReady);
"""),
        ],
    },
    # Contacts: the BLU's app shows phone contacts only and leaves out two menu
    # entries the Nokia's has; the screens behind them are still in the app.
    # Both edits put back the Nokia's code. The default stays "Phone only", as
    # on the Nokia: Options > Settings > Memory changes it.
    "contact": {
        "deploy_tag": "cdeploy",
        "recover_tag": "crecover",
        "edits": [
            # Settings: the Memory row (Phone only / SIM only / Phone or SIM).
            ("dist/17.js",
             's.default.createElement("div",{className:"body"},s.default.createElement(E.default,{primaryId:"sort-contacts",',
             's.default.createElement("div",{className:"body"},s.default.createElement(E.default,{primaryId:"memory",secondaryId:this.state.memory,"data-action-type":"memory",disabled:o}),s.default.createElement(E.default,{primaryId:"sort-contacts",'),
            # Options menu: Move contacts / Copy contacts, when a SIM is in.
            ("dist/bundle.js",
             'key:"optionsForContacts",value:function(e){var t=[];',
             'key:"optionsForContacts",value:function(e){var r=this,t=[];'),
            ("dist/bundle.js",
             'navigator.b2g.iccManager&&navigator.b2g.iccManager.iccIds&&navigator.b2g.iccManager.iccIds.length,t}',
             'navigator.b2g.iccManager&&navigator.b2g.iccManager.iccIds&&navigator.b2g.iccManager.iccIds.length>0&&(t.push({id:"move-contacts",callback:function(){r.migrateContacts("move")}}),t.push({id:"copy-contacts",callback:function(){r.migrateContacts("copy")}})),t}'),
        ],
    },
    # Settings: the BLU locks the APN screens. These edits allow editing every
    # field, bring back "Add APN" and list the MMS and A-GPS APNs again. Why:
    # MMS downloads fail after an IPv6-only connection drops (BLU-B300V.md,
    # "MMS downloads fail until a reboot"); an IPv4-only APN should avoid that.
    "settings": {
        "deploy_tag": "edeploy",
        "recover_tag": "erecover",
        "edits": [
            # "More information" stays view-only; the type is never editable.
            ("js/panels/apn_editor/panel.js",
             "inputElements[name].disabled = true;//modify by tinno",
             "inputElements[name].disabled = modeInfo === 'moreInformation' || name === 'types'; // [patched] was true //modify by tinno"),
            ("js/panels/apn_list/panel.js",
             "      // softkeyParams.items.push(softkeyAdd);\n",
             "      softkeyParams.items.push(softkeyAdd); // [patched]\n"),
            ("js/panels/apn_settings/panel.js",
             "      panel.querySelector('li#mms.apn-optional').classList.add('hidden');\n"
             "      panel.querySelector('li#supl.apn-optional').classList.add('hidden');\n",
             "      // [patched] Message and A-GPS settings stay listed\n"),
        ],
    },
    # Clock: the alarm and timer tone lists get the 9 alarm tones the BLU has
    # but its Clock doesn't offer, and media/sounds/nuclear.ogg.
    "clock": {
        "deploy_tag": "adeploy",
        "recover_tag": "arecover",
        "add": OUR_ALARM_FILES,
        "edits": clock_tone_edits(BLU_ALARM_TONES),
    },
    # The Nokia's System edits, minus the outside screen wallpaper (the BLU's
    # stock code already listens for it), and with three rewritten for this
    # bundle's variable names. Same warning: if System doesn't start, the way
    # back is a factory reset.
    "system": {
        "deploy_tag": "sdeploy",
        "recover_tag": "srecover",
        "prepend": APPS["system"]["prepend"] + [
            # MMS downloads that fail until a reboot (a Gecko bug).
            ("js/homescreen_handler.js", "media/clatfix_system.js"),
            EXTLIGHT_PREPEND,
        ],
        "edits": without(
            APPS["system"]["edits"],
            '{key:"componentDidMount",value:function(){var e;"BroadcastChannel"in window',
            "for(let e=0;e<n.length-i;e++)t.push(",
            'this.on("opened",',
            "onKeyDown(e){var t=!1,i=",
            TOAST_WRAP_EDIT[1]) + [  # the BLU's CSS already wraps
            # Loading bar stuck on pages opened from a home screen tile: reusing
            # the pre-made window loses its iframe reference (BLU-B300V.md,
            # "The loading bar stays on pages opened from a tile").
            ("js/preallocated_app_window.js",
             "this.reConfig(config);this.element.style.backgroundImage=",
             "this.reConfig(config);this.iframe=this.browser.element;this.element.style.backgroundImage="),
            # The BLU cancels requests to a fixed list of addresses. Take out the
            # three that ordinary sites load their scripts from.
            ("js/embedding.js", "'https://ajax.googleapis.com/ajax/libs/jquery/3.6.0',", ""),
            ("js/embedding.js", "'https://cdn.jsdelivr.net/npm',", ""),
            ("js/embedding.js", "'https://unpkg.com',", ""),
            # Top Sites picker: when every slot is taken, offer a new row of 3.
            ("dist/app.bundle.js",
             'for(let e=0;e<i.length-n;e++)t.push({type:i[e]?"normal":"empty",num:this.GRID_ROW_ITEMS+t.length+1,pinNum:e,icon:i[e]?i[e].tile:"",data:i[e]});e(t)',
             'for(let e=0;e<i.length-n;e++)t.push({type:i[e]?"normal":"empty",num:this.GRID_ROW_ITEMS+t.length+1,pinNum:e,icon:i[e]?i[e].tile:"",data:i[e]});'
             'if(!t.some(x=>"empty"===x.type)&&i.length<60)for(let k=0,b=i.length-n;k<this.GRID_ROW_ITEMS;k++)t.push({type:"empty",num:this.GRID_ROW_ITEMS+t.length+1,pinNum:b+k,icon:"",data:null});e(t)'),
            # Notices: soft keys ignored for 500 ms after the panel opens.
            ("dist/app.bundle.js",
             'this.on("opened",()=>{this.periodicallyUpdateTimestamps(),',
             'this.on("opened",()=>{this.__nvOpenedAt=Date.now(),this.periodicallyUpdateTimestamps(),'),
            ("dist/app.bundle.js",
             'onKeyDown(e){var t=!1,n=document.activeElement.dataset.notificationId;switch(e.key){',
             'onKeyDown(e){var t=!1,n=document.activeElement.dataset.notificationId;if(("SoftLeft"===e.key||"SoftRight"===e.key)&&Date.now()-(this.__nvOpenedAt||0)<500)return e.stopPropagation(),void e.preventDefault();switch(e.key){'),
        ] + EXTLIGHT_EDITS,
    },
    # Side key and home screen arrows. media/helpkey_blu.js says how the BLU's
    # side key differs. No flashlight action: this Launcher lacks the permission.
    "launcher": {
        "deploy_tag": "ldeploy",
        "recover_tag": "lrecover",
        # The last one ends up first in the file.
        "prepend": [
            ("dist/app.bundle.js", "media/helpkey_blu.js"),
            ("dist/app.bundle.js", "media/helpkey.js"),
            DIAL_PREPEND,
        ],
        "edits": [
            DIAL_EDIT,
            # 3 presses: stock added a watcher per key press, so its dialog was
            # requested several times. Add it once.
            ("dist/app.bundle.js",
             'case"Camera":SettingsObserver.observe("quickdialmode.camera.keypress"',
             'case"Camera":if(t.__qdWatched)break;t.__qdWatched=!0;SettingsObserver.observe("quickdialmode.camera.keypress"'),
            ("dist/app.bundle.js",
             '"triplepress"===e&&SettingsObserver.getValue("quickdialmode.enabled")',
             '"triplepress"===e&&!(window.__helpKeyTriple&&window.__helpKeyTriple())&&SettingsObserver.getValue("quickdialmode.enabled")'),
            # Arrow keys on the home screen: MainView.onKeyDown (e = event).
            # Stock Up opens myportal.tracfone.com, Right opens Contacts.
            ("dist/app.bundle.js",
             'if(!T.customEvtentKey(t,r,M.default)){switch(t){case"ArrowLeft":',
             'if(!(window.__homeKey&&window.__homeKey(e,function(){g.default.query("Sidemenu.itemCount")>0&&g.default.request("openSheet","sidemenu")}))&&!T.customEvtentKey(t,r,M.default)){switch(t){case"ArrowLeft":'),
        ],
    },
}


# Iris Flip (Consumer Cellular, SH3320). Contacts and Settings need no patch.
IRIS_APPS = {
    "gallery": APPS["gallery"],
    # Built from the factory 3.0.0, which has no ads. The phone updates itself to
    # 3.2.16 (ads, online page), so no update URL and the same version number.
    "video": {
        "perf_tag": "vperf",
        "deploy_tag": "vdeploy",
        "recover_tag": "vrecover",
        "perf_into": "js/db.js",
        "manifest_drop": ["updateURL", "dependencies"],
        "manifest_version": "3.2.16",
        "edits": without(
            BLU_APPS["video"]["edits"],
            '    <script defer="" src="js/ads/',
            "ThumbnailList.prototype.getBannerAd",
            "'http://shared.localhost/") + [
            ("js/video.js",
             '"http://shared.localhost/js/utils/media/mediadb.js"',
             '"js/mediadb.js"'),
        ],
    },
    # The BLU's System edits, minus its block list, which this phone doesn't have,
    # and minus the outside screen light (this phone has a flashlight LED).
    "system": {
        "deploy_tag": "sdeploy",
        "recover_tag": "srecover",
        # The last one ends up first in the file.
        "prepend": [p for p in BLU_APPS["system"]["prepend"]
                    if p not in (EXTLIGHT_PREPEND, SCREENSHOT_PREPEND)] + [
            ("js/homescreen_handler.js", "media/homekey_up.js"),
            ("js/hardware_buttons.js", "media/favkey_system.js"),
        ],
        # Shutdown: without the Consumer Cellular clip the phone powers off at
        # once (js/sleep_menu.js, logoLoader.onnotfound).
        "remove": ["resources/power/carrier_power_off.mp4"],
        # Second half of the startup screen. The first half is the boot animation
        # in /system, which can't be changed. 240x320.
        "replace": {"resources/branding/initlogo.png": os.path.join("devices", "iris-flip", "startup.png")},
        "edits": without(
            [e for e in BLU_APPS["system"]["edits"] if e not in EXTLIGHT_EDITS] + [TOAST_WRAP_EDIT],
            "'https://ajax.googleapis.com/", "'https://cdn.jsdelivr.net/", "'https://unpkg.com'") + [
            # Heart key: the action picked on the config page. A screenshot or
            # the flashlight goes first, before stock's call check, so both work
            # during a call. Opening an app keeps the stock behavior in a call
            # (nothing happens).
            ("js/hardware_buttons.js",
             'case"favorites-button-press":dump("--jyx-- enter favorite-key");',
             'case"favorites-button-press":if(window.__favKeyAnywhere&&window.__favKeyAnywhere())return;dump("--jyx-- enter favorite-key");'),
            ("js/hardware_buttons.js",
             ':(dump("--jyx-open favorite list"),void navigator',
             ':window.__favKey&&window.__favKey(this.hardwareButtons)?void 0:(dump("--jyx-open favorite list"),void navigator'),
            # No assistant: its browser tile, mic soft keys and long mic press go.
            # Voice input (dictation) is separate and stays.
            ("dist/app.bundle.js",
             "isVAEnabled(){return this._isEnabled&&this._isVAInstalled}",
             "isVAEnabled(){return!1}"),
            ("dist/app.bundle.js", "launchVA(){let e=", "launchVA(){return;let e="),
        ],
    },
    # Home screen arrows. This Launcher has no quick dial key, so helpkey.js only
    # handles the arrows and publishes the app list.
    "launcher": {
        "deploy_tag": "ldeploy",
        "recover_tag": "lrecover",
        "prepend": [("dist/app.bundle.js", "media/helpkey.js"), DIAL_PREPEND],
        "edits": [
            DIAL_EDIT,
            ("dist/app.bundle.js",
             'if(!N.customEvtentKey(t,r,O.default)){switch(t){case"ArrowLeft":',
             'if(!(window.__homeKey&&window.__homeKey(e,function(){g.default.query("Sidemenu.itemCount")>0&&g.default.request("openSheet","sidemenu")}))&&!N.customEvtentKey(t,r,O.default)){switch(t){case"ArrowLeft":'),
            # Holding OK opened the assistant; now it runs the action picked on
            # the config page.
            ("dist/app.bundle.js",
             'case"Enter":N.sendActivity({name:"voice-assistant",data:{from:"Homescreen"}});break;',
             'case"Enter":window.__homeKeyHold&&window.__homeKeyHold(function(){g.default.query("Sidemenu.itemCount")>0&&g.default.request("openSheet","sidemenu")});break;'),
            # Stock: if an app opens before OK is released, the "was held" mark
            # stays and the next short press is ignored. Clear it on a new press.
            ("dist/app.bundle.js",
             '!n._longPressTimer){n.keydownRecords.set(t,Date.now());',
             '!n._longPressTimer){e.repeat||(n._longPressActionTriggered=!1),n.keydownRecords.set(t,Date.now());'),
        ],
    },
}

# Iris Clock: the same stock Clock list as the Nokia's (its 9 ac_* tones), so
# the same edits add ours.
IRIS_APPS["clock"] = APPS["clock"]

# Call screen (all phones, same stock js/index.js): a call that shows only the
# blank page with no working keys until a reboot. media/callscreen_fix.js
# reloads the page when its api-daemon setup never finished or was lost.
CALLSCREEN = {
    "deploy_tag": "odeploy",
    "recover_tag": "orecover",
    "prepend": [("js/index.js", "media/callscreen_fix.js")],
    "edits": [
        # Mark the end of the page's setup (the fix reads it).
        ("js/index.js",
         "SdnContacts.init()})",
         "SdnContacts.init(),window.__csReady=!0})"),
    ],
}
APPS["callscreen"] = CALLSCREEN
BLU_APPS["callscreen"] = CALLSCREEN
IRIS_APPS["callscreen"] = CALLSCREEN


# Nokia 2760 Flip (TracFone, N139DL; NOKIA-2760.md). An earlier build of the
# 2780's own code: every 2780 edit matches its stock apps except the home screen
# arrows, where the minifier named the app launcher M instead of I. On top of
# the 2780's changes, two TracFone defaults go and so does the shutdown clip.
def _arrows_2760(edits):
    old = 'if(!j.customEvtentKey(t,r,I.default)){switch(t){case"ArrowLeft":'
    out = [e for e in edits if e[1] != old]
    if len(out) != len(edits) - 1:
        sys.exit("_arrows_2760: the 2780's arrow edit wasn't found once")
    hit = [e for e in edits if e[1] == old][0]
    return out + [(hit[0], hit[1].replace("I.default", "M.default"), hit[2].replace("I.default", "M.default"))]


NOKIA2760_APPS = {
    "gallery": APPS["gallery"],
    "video": APPS["video"],
    "clock": APPS["clock"],
    "callscreen": CALLSCREEN,
    "system": {
        **APPS["system"],
        # Shutdown: without TracFone's clip the phone powers off at once
        # (js/sleep_menu.js, logoLoader.onnotfound), as on the Iris. The
        # startup splash is /system/media/bootanimation.zip: can't be changed.
        "remove": ["resources/power/Nokia_N139DL_TF_PDG_240x320_MP4_90f.mp4"],
        "edits": APPS["system"]["edits"] + [
            # Browser start page: an empty browser.homepage.url opened
            # m.tracfone.com; now the pinned sites page, as on the 2780.
            ("js/browser_settings.js",
             'this.homepageUrl=e?e||"":"https://m.tracfone.com",',
             'this.homepageUrl=e&&e||"",'),
        ],
    },
    "launcher": {
        **APPS["launcher"],
        "edits": _arrows_2760(APPS["launcher"]["edits"]) + [
            # Up on the home screen opened myportal.tracfone.com; now it
            # toggles the flashlight, as on the 2780 (holding Up already did).
            # An action picked on the config page still takes over Up.
            ("dist/app.bundle.js",
             'case"ArrowUp":(0,F.launchBrowser)("http://myportal.tracfone.com/")}}}',
             'case"ArrowUp":A.default.toggle()}}}'),
        ],
    },
}


# Per device: app table, stock packages, output directory, default apps.
DEVICES = {
    "nokia-2780": (APPS, os.path.join(ROOT, "vendor", "stock"),
                   os.path.join(ROOT, "build"), ["gallery", "video"]),
    "blu-b300v": (BLU_APPS, os.path.join(ROOT, "vendor", "blu-b300v"),
                  os.path.join(ROOT, "build", "blu-b300v"), ["gallery", "video"]),
    "iris-flip": (IRIS_APPS, os.path.join(ROOT, "vendor", "iris-flip"),
                  os.path.join(ROOT, "build", "iris-flip"), ["gallery", "video"]),
    "nokia-2760": (NOKIA2760_APPS, os.path.join(ROOT, "vendor", "nokia-2760"),
                   os.path.join(ROOT, "build", "nokia-2760"), ["gallery", "video"]),
}


def prepend_after_use_strict(src, code):
    """Insert code after a leading "use strict" directive, if any, so the
    original file keeps strict mode."""
    for d in ('"use strict";', "'use strict';"):
        if src.startswith(d):
            return d + "\n" + code + "\n" + src[len(d):]
    return code + "\n" + src


def apply_edits(work, edits):
    for rel, old, new in edits:
        p = os.path.join(work, rel)
        s = open(p, encoding="utf-8").read()
        n = s.count(old)
        if n != 1:
            sys.exit(f"edit anchor in {rel} matched {n} times (expected 1): {old[:80]!r}")
        open(p, "w", encoding="utf-8").write(s.replace(old, new))


def add_mediadb(work, app, vendor):
    shared_zip = os.path.join(vendor, "shared", "application.zip")
    if not os.path.exists(shared_zip):
        sys.exit(f"missing {shared_zip}: run tools/pull_stock.sh first")
    if os.path.exists(os.path.join(work, "js", "mediadb.js")):
        sys.exit(f"{app} already has js/mediadb.js")
    with zipfile.ZipFile(shared_zip) as z:
        open(os.path.join(work, "js", "mediadb.js"), "wb").write(z.read(MEDIADB_SRC))
    apply_edits(work, MEDIADB_EDITS)


def build(app, device):
    table, vendor, build_dir, _ = DEVICES[device]
    cfg = table[app]
    stock = os.path.join(vendor, app)
    stock_zip = os.path.join(stock, "application.zip")
    stock_man = os.path.join(stock, "manifest.webmanifest")
    if not os.path.exists(stock_zip):
        sys.exit(f"missing {stock_zip}: run tools/pull_stock.sh first")

    out = os.path.join(build_dir, app)
    work = os.path.join(ROOT, "build", f".work-{device}-{app}")
    shutil.rmtree(out, ignore_errors=True)
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(out)
    with zipfile.ZipFile(stock_zip) as z:
        if any(n.startswith("META-INF/") for n in z.namelist()):
            sys.exit(f"{stock_zip} already has META-INF/; unexpected for a preloaded app")
        z.extractall(work)

    # 0. Files left out or replaced whole.
    for rel in cfg.get("remove", []):
        os.remove(os.path.join(work, rel))
    for rel, new in cfg.get("replace", {}).items():  # text, or for a .png the file to copy
        if not os.path.exists(os.path.join(work, rel)):
            sys.exit(f"{rel} isn't in {stock_zip}")
        if rel.endswith(".png"):
            # Same width and height (bytes 16-23 of a PNG) as the stock picture.
            src, dst = os.path.join(ROOT, new), os.path.join(work, rel)
            if open(src, "rb").read(24)[16:] != open(dst, "rb").read(24)[16:]:
                sys.exit(f"{new} isn't the same size as the stock {rel}")
            shutil.copyfile(src, dst)
        else:
            open(os.path.join(work, rel), "w", encoding="utf-8").write(new)
    for rel, ours in cfg.get("add", {}).items():  # new files, copied from the repo
        dst = os.path.join(work, rel)
        if os.path.exists(dst):
            sys.exit(f"{rel} is already in {stock_zip}")
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(os.path.join(ROOT, ours), dst)

    # 1. Timing logger (gallery / video only).
    if cfg.get("perf_tag"):
        perf = open(PERF, encoding="utf-8").read().replace("__PERF_TAG__", cfg["perf_tag"])
        target = os.path.join(work, cfg["perf_into"])
        src = open(target, encoding="utf-8").read()
        open(target, "w", encoding="utf-8").write(prepend_after_use_strict(src, perf))

    # 2. Our scripts prepended to package files (launcher, system).
    for rel, ours in cfg.get("prepend", []):
        code = open(os.path.join(ROOT, ours), encoding="utf-8").read()
        target = os.path.join(work, rel)
        src = open(target, encoding="utf-8").read()
        open(target, "w", encoding="utf-8").write(prepend_after_use_strict(src, code))

    # 3. Our MediaDB copy (gallery / video only), then the code edits.
    if cfg.get("perf_tag"):
        add_mediadb(work, app, vendor)
    apply_edits(work, cfg["edits"])

    # 4. Every patched .js file must still parse.
    touched = ({rel for rel, _ in cfg.get("prepend", [])} | {rel for rel, _, _ in cfg["edits"]}
               | set(cfg.get("replace", {})))
    for rel in sorted(touched):
        if rel.endswith(".js") and shutil.which("node"):
            r = subprocess.run(["node", "--check", os.path.join(work, rel)],
                               capture_output=True, text=True)
            if r.returncode != 0:
                sys.exit(f"node --check failed on patched {rel}:\n{r.stderr}")

    # 5. origin = app name in the zip's manifest, as the keyboard build does.
    man_path = os.path.join(work, "manifest.webmanifest")
    m = json.load(open(man_path, encoding="utf-8"))
    m.setdefault("b2g_features", {})["origin"] = app
    json.dump(m, open(man_path, "w", encoding="utf-8"), separators=(",", ":"))
    # api-daemon answers /manifest.webmanifest with the manifest.<lang>.webmanifest
    # that matches Accept-Language, so every language copy gets the same changes.
    if "manifest_drop" in cfg or "manifest_version" in cfg:
        for name in sorted(os.listdir(work)):
            if not (name.startswith("manifest.") and name.endswith(".webmanifest")):
                continue
            path = os.path.join(work, name)
            lm = json.load(open(path, encoding="utf-8"))
            for key in cfg.get("manifest_drop", []):
                lm["b2g_features"].pop(key, None)
            if cfg.get("manifest_version"):
                lm["b2g_features"]["version"] = cfg["manifest_version"]
            json.dump(lm, open(path, "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    # 6. Zip (stable order, no extra attrs) + META-INF shim.
    plain = os.path.join(out, "application.plain.zip")
    files = []
    for dp, dn, fn in os.walk(work):
        dn.sort()
        for f in sorted(fn):
            if f == ".DS_Store":
                continue
            files.append(os.path.relpath(os.path.join(dp, f), work))
    with zipfile.ZipFile(plain, "w", zipfile.ZIP_DEFLATED) as z:
        for rel in files:
            z.write(os.path.join(work, rel), rel)
    signed = os.path.join(out, "application.zip")
    subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "add_meta_inf.py"),
                    plain, REF, signed], check=True, stdout=subprocess.DEVNULL)
    os.remove(plain)
    # The vroot copy of the manifest stays the stock one, unless we change it
    # (BLU Video, whose /system directory has none).
    changed = "manifest_drop" in cfg or "manifest_version" in cfg
    shutil.copyfile(man_path if changed else stock_man, os.path.join(out, "manifest.webmanifest"))
    shutil.rmtree(work)

    # 7. Deploy + rollback modules.
    deploy_js = os.path.join(build_dir, f"deploy_{app}.js")
    subprocess.run([sys.executable, "-I", os.path.join(ROOT, "tools", "build_selfcontained_deploy.py"),
                    "--device", device, "--app", app, "--zip", signed,
                    "--manifest", os.path.join(out, "manifest.webmanifest"),
                    "--out", deploy_js, "--tag", cfg["deploy_tag"]],
                   check=True, stdout=subprocess.DEVNULL)
    rec = open(os.path.join(ROOT, "deploy", "fs_recover.js"), encoding="utf-8").read()
    for old, new in (('const APP = "keyboard";', f'const APP = "{app}";'),
                     ('const TAG = "kbrecover";', f'const TAG = "{cfg["recover_tag"]}";')):
        if rec.count(old) != 1:
            sys.exit(f"fs_recover.js: expected one {old!r}")
        rec = rec.replace(old, new)
    recover_js = os.path.join(build_dir, f"recover_{app}.js")
    open(recover_js, "w", encoding="utf-8").write(rec)

    size = os.path.getsize(signed)
    sha = hashlib.sha256(open(signed, "rb").read()).hexdigest()
    print(f"{app}: {signed} ({size} bytes, sha256 {sha[:16]}…)")
    print(f"  deploy  {deploy_js}  [{cfg['deploy_tag']}]")
    print(f"  recover {recover_js}  [{cfg['recover_tag']}]")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--device", default="nokia-2780", choices=sorted(DEVICES))
    ap.add_argument("apps", nargs="*")
    args = ap.parse_args()
    table, _, _, default = DEVICES[args.device]
    for a in args.apps or default:
        if a not in table:
            sys.exit(f"unknown app {a!r} for {args.device}; known: {', '.join(table)}")
        build(a, args.device)


if __name__ == "__main__":
    main()
