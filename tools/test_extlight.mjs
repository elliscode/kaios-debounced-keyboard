// test_extlight.mjs: media/extlight_remote.js (the BLU's outside screen as a
// light) against a fake outside screen component. The fake copies what the
// stock root component in remote/dist/app.bundle.js does, with our four build
// edits in place (see EXTLIGHT_EDITS in tools/build_media_apps.py).
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'media/extlight_remote.js'), 'utf8');

let bad = 0;
const check = (name, ok) => {
  if (!ok) { bad++; console.log('FAIL ' + name); }
};

function make({ sosEnabled = false, sosCall = false, lidOpen = false, timeout } = {}) {
  let now = 0;
  const timers = new Map();
  let nextId = 1;
  const setTimeout = (f, ms) => { const id = nextId++; timers.set(id, { f, at: now + ms }); return id; };
  const clearTimeout = (id) => { timers.delete(id); };
  const advance = (ms) => {
    const end = now + ms;
    for (;;) {
      let first = null;
      for (const [id, t] of timers) if (t.at <= end && (!first || t.at < first[1].at)) first = [id, t];
      if (!first) break;
      timers.delete(first[0]);
      now = first[1].at;
      first[1].f();
    }
    now = end;
  };

  const power = { enabled: !lidOpen, brightness: lidOpen ? 0 : 100 };
  const listeners = {};
  const observers = {};
  const body = { children: [], appendChild(n) { n.parentNode = body; body.children.push(n); },
    removeChild(n) { body.children = body.children.filter((c) => c !== n); n.parentNode = null; } };

  const win = {
    setTimeout, clearTimeout,
    addEventListener: (t, f) => { (listeners[t] ||= []).push(f); },
  };
  // The stock root component, with our edits.
  const comp = {
    state: { isOn: !lidOpen, lidOpen, timeout: 1e4 },
    props: { timeout: 1e4 },
    _timerID: null,
    turnOn() {
      if (this.state.isOn) return; // the task scheduler drops a duplicate turn on
      power.enabled = true;
      this.state.isOn = true;
      setTimeout(() => { power.brightness = 100; }, 50);
      this.setDimTimeout();
    },
    turnOff() {
      win.__extLightStop && win.__extLightStop();
      if (this._timerID) { clearTimeout(this._timerID); this._timerID = null; }
      this.state.isOn = false;
      power.brightness = 0;
      power.enabled = false;
    },
    setDimTimeout() {
      if (win.__extLightOn && win.__extLightOn()) return;
      if (this._timerID) clearTimeout(this._timerID);
      this._timerID = setTimeout(() => this.setOffTimeout(), this.state.timeout);
    },
    setOffTimeout() {
      this._timerID = setTimeout(() => { this.turnOff(); this._timerID = null; }, this.props.timeout);
    },
    lidOpened() { // _handle_screenchange, main screen on
      this.state.lidOpen = true;
      (win.__extLightOn && win.__extLightOn()) || this.turnOff();
    },
    lidClosed() { // _handle_screenchange, screenOffBy "flip"
      this.state.lidOpen = false;
      this.turnOn();
    },
    wake() { this.turnOn(); }, // a key press with the lid closed
  };
  if (!lidOpen) comp.setDimTimeout();

  const ctx = {
    window: win,
    document: { body, createElement: () => ({ style: {}, parentNode: null }) },
    console: { log() {} },
    PowerManager: { setExtScreenBrightness: (v) => { power.brightness = v; } },
    SettingsObserver: {
      observe(name, def, cb, only) {
        (observers[name] ||= []).push(cb);
        if (!only) cb(name === 'accessibilitymode.enabled' ? sosEnabled
          : name === 'iceinformation.soscallon' ? sosCall
          : name === 'extlight.timeout' && timeout !== undefined ? timeout : def, name);
      },
    },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  win.__extScreen = comp; // componentDidMount
  const set = (name, v) => (observers[name] || []).forEach((cb) => cb(v, name));
  const press = () => { comp.wake(); set('accessibilitymode.helpkey.pressed', 'onepressed_false'); };
  const lit = () => body.children.length === 1 && power.enabled && power.brightness === 100;
  const fire = (t) => (listeners[t] || []).forEach((f) => f({ type: t }));
  return { comp, power, body, set, press, lit, advance, fire, win };
}

// Lid closed: one press on, stays on past the stock 20 s, second press off.
{
  const t = make();
  t.advance(30000); // stock timeout turns the screen off
  check('closed: off before', !t.power.enabled);
  t.press();
  check('closed: on after press', t.lit());
  t.advance(60000);
  check('closed: still on after 60 s', t.lit());
  t.press();
  check('closed: overlay gone after 2nd press', t.body.children.length === 0);
  check('closed: screen still on right after', t.power.enabled);
  t.advance(20001);
  check('closed: stock timeout turns it off', !t.power.enabled);
}

// Lid opened while on: the outside screen stays on; toggle off turns it off.
{
  const t = make();
  t.press();
  t.comp.lidOpened();
  check('open: still lit', t.lit());
  t.comp.lidClosed();
  check('open->closed: still lit', t.lit());
  t.advance(30000);
  check('open->closed: still lit after 30 s', t.lit());
  t.comp.lidOpened();
  t.set('extlight.toggle', '1');
  check('open: off after toggle', !t.power.enabled && t.body.children.length === 0);
  t.set('extlight.toggle', '2');
  check('open: "on" ignored (the screen cannot light with the lid open)', t.body.children.length === 0 && !t.power.enabled);
  t.comp.lidClosed();
  check('open->closed: not lit later by the ignored "on"', t.body.children.length === 0);
  t.set('extlight.toggle', '3');
  check('closed: the setting turns it on', t.lit());
}

// Lid open from the start: "on" is ignored.
{
  const t = make({ lidOpen: true });
  t.set('extlight.toggle', 'a');
  check('lid open start: ignored', !t.power.enabled && t.body.children.length === 0);
}

// Side key with the lid open does nothing here (that's onepressed_true).
{
  const t = make({ lidOpen: true });
  t.set('accessibilitymode.helpkey.pressed', 'onepressed_true');
  check('onepressed_true ignored', t.body.children.length === 0);
}

// SOS on: the press is left to the SOS code.
{
  const t = make({ sosEnabled: true, sosCall: true });
  t.press();
  check('sos on: no light', t.body.children.length === 0);
  const u = make({ sosEnabled: true, sosCall: false });
  u.press();
  check('sos enabled, call off: light', u.lit());
}

// Safety cutoff after 3 minutes; incoming call turns it off.
{
  const t = make();
  t.press();
  t.advance(3 * 60 * 1000 - 1);
  check('cutoff: still on just before', t.lit());
  t.advance(2);
  check('cutoff: overlay gone', t.body.children.length === 0);
  t.advance(20001);
  check('cutoff: screen off after the stock timeout', !t.power.enabled);
  const u = make();
  u.set('extlight.toggle', 'x');
  u.comp.lidOpened();
  u.fire('incomingcall');
  check('call: light off, screen off with lid open', u.body.children.length === 0 && !u.power.enabled);
}

// extlight.timeout: seconds, 0 = never, junk = 180; a change applies next time.
{
  const t = make({ timeout: 60 });
  t.press();
  t.advance(59999);
  check('timeout 60: on just before', t.lit());
  t.advance(2);
  check('timeout 60: off after', t.body.children.length === 0);
  const u = make({ timeout: 0 });
  u.press();
  u.advance(60 * 60 * 1000);
  check('timeout 0: still on after an hour', u.lit());
  for (const junk of [-5, 'x', null, NaN]) {
    const w = make({ timeout: junk });
    w.press();
    w.advance(179999);
    const before = w.lit();
    w.advance(2);
    check('timeout ' + String(junk) + ': default 180 s', before && w.body.children.length === 0);
  }
  const v = make();
  v.press();
  v.set('extlight.timeout', 0);
  v.advance(180001);
  check('timeout changed while on: old timeout still applies', v.body.children.length === 0);
  v.press();
  v.advance(60 * 60 * 1000);
  check('timeout changed while on: new one next time', v.lit());
}

// Something else calling turnOff while lit clears the light state.
{
  const t = make();
  t.press();
  t.comp.turnOff();
  check('turnOff: overlay gone', t.body.children.length === 0 && !t.win.__extLightOn());
  t.press();
  check('turnOff: next press turns it on again', t.lit());
}

if (bad) { console.log(`test_extlight: ${bad} failed`); process.exit(1); }
console.log('test_extlight: ok');
