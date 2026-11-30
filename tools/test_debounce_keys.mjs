// test_debounce_keys.mjs — the live filter in app/js/debounce.js, driven with
// timed key events against a fake Keypad: soft keys and Backspace on an empty
// field (drop-only), plus a few checks that the other keys are unchanged.
// Run: node tools/test_debounce_keys.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const timers = [];
const ctx = {
  console: { log() {} },
  setTimeout: (f, ms) => { timers.push({ f, at: clock + ms }); return timers.length; },
  clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].f = null; },
  Date: { now: () => clock },
  document: { getElementById: () => null, querySelector: () => null, createElement: () => ({}),
    head: { appendChild() {} }, documentElement: { setAttribute() {}, appendChild() {} } },
};
let clock = 0;
ctx.window = ctx;
// Fixed settings, independent of the shipped defaults (which turn the gap
// rules off): the gap / soft-window code paths are still tested here.
ctx.DebounceConfig = { values: {
  enabled: true, GAP_HARD: 45, GAP_SOFT: 60, HOLD_SHORT: 30,
  COOLDOWN: 110, COOLDOWN_T9: 110, COOLDOWN_Abc: 110, COOLDOWN_abc: 110,
  COOLDOWN_ABC: 110, COOLDOWN_123: 110, SELECT_COOLDOWN: 1000,
  showMarker: false, debug: false,
} };
vm.createContext(ctx);

const seen = [];
let empty = false;
vm.runInContext(`function Keypad() {}
  Keypad.prototype.handleKeyEvent = function (ev) { __seen(ev.type + " " + ev.key); };
  Keypad.prototype.isInputEmpty = function () { return __empty(); };`, ctx);
ctx.__seen = (s) => seen.push(s);
ctx.__empty = () => empty;
for (const f of ["app/js/debounce_core.js", "app/js/debounce.js"]) {
  vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
}
const kp = vm.runInContext("new Keypad()", ctx);
kp.inputMode = "abc";

function runTimers() {
  for (const t of timers) if (t.f && t.at <= clock) { const f = t.f; t.f = null; f(); }
}
function ev(type, key) {
  return { type, key, timeStamp: clock, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
}
// press(key, at, hold): keydown at `at`, keyup `hold` ms later. Returns the
// keydown event so a test can check whether it was prevented.
function press(key, at, hold = 80) {
  clock = at; runTimers();
  const d = ev("keydown", key); kp.handleKeyEvent(d);
  clock = at + hold; runTimers();
  kp.handleKeyEvent(ev("keyup", key));
  return d;
}
function delivered(key) { return seen.filter((s) => s === "keydown " + key).length; }

let failed = 0, passed = 0;
function eq(name, got, want) {
  if (got === want) passed++;
  else { failed++; console.log(`FAIL ${name}: got ${got}, want ${want}`); }
}

// Soft keys: a bounce within the cooldown (110 ms down-to-down) is dropped.
press("SoftRight", 1000, 40);
press("SoftRight", 1090, 20);          // ghost 90 ms after the real press
eq("SoftRight bounce dropped", delivered("SoftRight"), 1);
press("SoftRight", 1400);              // a real second press
eq("SoftRight real second press kept", delivered("SoftRight"), 2);
eq("SoftRight keyups match kept presses", seen.filter((s) => s === "keyup SoftRight").length, 2);

// Soft keys are never held back: a press in the soft window (45-60 ms after
// release, but past the cooldown) is delivered at once, not deferred.
seen.length = 0;
press("SoftLeft", 3000, 100);          // released at 3100
clock = 3150; const d = ev("keydown", "SoftLeft"); kp.handleKeyEvent(d);  // 50 ms gap, 150 ms after down
eq("SoftLeft in soft window delivered immediately", delivered("SoftLeft"), 2);
clock = 3200; kp.handleKeyEvent(ev("keyup", "SoftLeft"));
// ... and a hard-gap bounce (< 45 ms after release) is dropped.
clock = 3230; kp.handleKeyEvent(ev("keydown", "SoftLeft"));
eq("SoftLeft hard-gap bounce dropped", delivered("SoftLeft"), 2);
clock = 3240; kp.handleKeyEvent(ev("keyup", "SoftLeft"));

// Backspace that deletes the last character, then its bounce on the now-empty
// field: the bounce must not get through as Back.
seen.length = 0;
empty = false; press("Backspace", 5000, 40);
empty = true; const bounce = press("Backspace", 5080, 15);
eq("Backspace bounce on empty field dropped", delivered("Backspace"), 1);
eq("dropped Back is prevented (doesn't reach the system)", bounce.defaultPrevented, true);
// A real Back press later still goes through, immediately.
const back = press("Backspace", 5600);
eq("real Back on empty field delivered", delivered("Backspace"), 2);
eq("real Back not prevented by the filter", back.defaultPrevented, false);
// Back is never deferred: a press in the soft window passes at once.
seen.length = 0;
empty = true; press("Backspace", 7000, 120);  // up at 7120
clock = 7170; kp.handleKeyEvent(ev("keydown", "Backspace"));  // 50 ms gap, 170 ms since down
eq("Back in soft window delivered immediately", delivered("Backspace"), 2);
clock = 7250; kp.handleKeyEvent(ev("keyup", "Backspace"));

// Unchanged: Backspace on a non-empty field still uses the soft window
// (held, then dropped when released within 30 ms).
seen.length = 0;
empty = false; press("Backspace", 9000, 120);  // up at 9120
clock = 9170; kp.handleKeyEvent(ev("keydown", "Backspace"));
eq("non-empty Backspace in soft window is held", delivered("Backspace"), 1);
clock = 9180; kp.handleKeyEvent(ev("keyup", "Backspace"));
clock = 9300; runTimers();
eq("…and dropped when released fast", delivered("Backspace"), 1);

// Unchanged: number keys, cooldown.
seen.length = 0;
press("3", 11000, 40); press("3", 11060, 20);
eq("digit bounce dropped", delivered("3"), 1);
// Unchanged: Call is never touched.
seen.length = 0;
press("Call", 13000, 40); press("Call", 13050, 20);
eq("Call never filtered", delivered("Call"), 2);

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
