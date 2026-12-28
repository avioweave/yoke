// yoke.js - one yoke: its two axes (roll and pitch), its hat switch, its 35 buttons, and the named controls they
// make up (ignition key, nine switches, twelve grip buttons).
//
// You normally don't create these yourself: Yokes (yokes.js) finds the device and hands you one Yoke per physical
// yoke. A Yoke gets its input one of two ways, both turned into the same "frame" ({ x, y, hat, buttons }):
//   - WebHID (the normal way): every report, every button.
//   - Gamepad API (fallback): the browser's own view of the yoke; Chrome shows at most 32 buttons, so the key's
//     L, BOTH and START (buttons 33-35) are missing there, and the axis and hat numbers are unconfirmed.
//
// Events (a Yoke is an EventTarget; every detail also has `yoke`):
//   'axis'     { axis: 'roll' | 'pitch', value: -1..1, raw }   an axis moved (at least `axisStep`, or reached 0 / ±1)
//   'hat'      { direction: 'up' | 'up-right' | ... | 'center' }
//   'button'   { number: 1-35, id, label, pressed }             any button changed (see protocol.js BUTTONS)
//   'magneto'  { position: 'OFF' | 'R' | 'L' | 'BOTH' | 'START' | null, previous }
//   'switch'   { name: 'BAT' | 'BCN' | ..., on: true | false | null }
//   'change'   { changes: [ { type: 'axis' | 'hat' | 'button' | 'magneto' | 'switch', ... } ] }   one per report
//   'input'    { frame, bytes, state }                            every report whose bytes differ from the last one
//   'disconnect', 'log' { message }, 'error' { message }
import { BUTTON_COUNT, BUTTON_BY_NUMBER, SWITCHES, VENDOR_ID, PRODUCT_ID, toHex } from './protocol.js';
import { parseReport } from './report.js';
import { normalizeAxis, normCalibration, DEFAULT_CALIBRATION } from './axes.js';
import { namedControls } from './controls.js';
import { describeDevice, checkLayout } from './descriptor.js';

const HISTORY = 20;                        // raw reports kept for Copy report / testers

export class Yoke extends EventTarget {
  /**
   * @param {object} o  { hidDevice (WebHID) or nothing (Gamepad API), id, number,
   *                      calibration: { roll: {min, center, max, deadzone, expo, invert}, pitch: {...} },
   *                      axes: { roll: 'x', pitch: 'y' } (which raw axis is which; swap if your yoke differs),
   *                      axisStep: smallest change that sends an 'axis' event (default 0.002) }
   */
  constructor(o = {}) {
    super();
    this.hidDevice = o.hidDevice || null;
    this.source = this.hidDevice ? 'hid' : 'gamepad';
    this.id = o.id || 'yoke';
    this.number = o.number || 0;
    this.axisMap = { roll: 'x', pitch: 'y', ...(o.axes || {}) };
    this.calibration = { roll: normCalibration(o.calibration?.roll), pitch: normCalibration(o.calibration?.pitch) };
    this.axisStep = o.axisStep ?? 0.002;
    this.state = blankState();
    this.stats = { reports: 0, changed: 0 };
    this.history = [];                     // [{ at (ms), hex, repeats }] newest last
    this.missingButtons = [];              // button numbers this path can't see (Gamepad API: 33-35)
    this.userData = {};                    // free space for your app
    this._lastBytes = null;
    this._reported = { roll: null, pitch: null };
    this._onReport = (e) => this.handleReport(e.reportId, new Uint8Array(e.data.buffer, e.data.byteOffset, e.data.byteLength));
  }

  get connected() { return this.source === 'gamepad' ? !this.closed : !!this.hidDevice?.opened; }

  _emit(type, detail = {}) { const e = new Event(type); e.detail = { yoke: this, ...detail }; this.dispatchEvent(e); }
  _log(message) { this._emit('log', { message }); }

  async open() {
    if (!this.hidDevice) return this;
    if (this.hidDevice.vendorId !== VENDOR_ID || this.hidDevice.productId !== PRODUCT_ID) {
      throw new Error(`This is ${this.hidDevice.productName || 'another device'}, not the yoke. Pick the yoke.`);
    }
    try { if (!this.hidDevice.opened) await this.hidDevice.open(); } catch (e) {
      throw new Error(`Could not open the yoke (${e.message}). Quit any other program that uses it, unplug it, plug it back in and try again.`);
    }
    this.descriptorText = describeDevice(this.hidDevice);
    this.layoutCheck = checkLayout(this.hidDevice.collections);
    this.hidDevice.addEventListener('inputreport', this._onReport);
    this._log(`open: ${this.hidDevice.productName || 'yoke'}; ${this.layoutCheck.message}`);
    return this;
  }

  // ---------------------------------------------------------------- input
  /** A raw WebHID input report (report id + the bytes after it). */
  handleReport(reportId, bytes) {
    this.stats.reports++;
    const last = this.history[this.history.length - 1];
    if (this._lastBytes && sameBytes(this._lastBytes, bytes)) { if (last) last.repeats++; return; }   // nothing new
    this._lastBytes = bytes.slice();
    this.history.push({ at: Date.now(), reportId, hex: toHex(bytes), repeats: 0 });
    if (this.history.length > HISTORY) this.history.shift();
    const frame = reportId === 0 ? parseReport(bytes) : null;
    if (!frame) { this._log(`report id ${reportId}, ${bytes.length} bytes: not the expected 10-byte report id 0; ignored`); return; }
    this.handleFrame(frame, bytes);
  }

  /** A decoded frame { x, y, hat, buttons: [35 booleans] } (from WebHID or the Gamepad API). */
  handleFrame(frame, bytes = null) {
    this.stats.changed++;
    const old = this.state;
    const named = namedControls(frame.buttons);
    const raw = { x: frame.x, y: frame.y };
    const axes = {
      roll: normalizeAxis(raw[this.axisMap.roll], this.calibration.roll),
      pitch: normalizeAxis(raw[this.axisMap.pitch], this.calibration.pitch),
    };
    this.state = { roll: axes.roll, pitch: axes.pitch, raw, hat: frame.hat, buttons: frame.buttons.slice(0, BUTTON_COUNT), ...named };
    const changes = [];
    const add = (type, detail) => { changes.push({ type, ...detail }); this._emit(type, detail); };

    for (const axis of ['roll', 'pitch']) {
      const v = axes[axis], r = this._reported[axis];
      const ends = v === 0 || v === 1 || v === -1;
      if (r === null || Math.abs(v - r) >= this.axisStep || (ends && v !== r)) { this._reported[axis] = v; add('axis', { axis, value: v, raw: raw[this.axisMap[axis]] }); }
    }
    if (frame.hat !== old.hat) add('hat', { direction: frame.hat });
    for (let n = 1; n <= BUTTON_COUNT; n++) {
      const was = !!old.buttons[n - 1], is = !!frame.buttons[n - 1];
      if (was !== is) { const b = BUTTON_BY_NUMBER[n]; add('button', { number: n, id: b.id, label: b.label, pressed: is }); }
    }
    if (named.magneto !== old.magneto) add('magneto', { position: named.magneto, previous: old.magneto });
    for (const s of SWITCHES) if (named.switches[s.name] !== old.switches[s.name]) add('switch', { name: s.name, on: named.switches[s.name] });
    this._emit('input', { frame, bytes, state: this.state });
    if (changes.length) this._emit('change', { changes });
  }

  // ---------------------------------------------------------------- setup
  /** Change one axis's calibration ({ min, center, max, deadzone, expo, invert }; missing keys keep their value). */
  setCalibration(axis, c) {
    if (!(axis in this.calibration)) throw new Error(`unknown axis ${axis} (use 'roll' or 'pitch')`);
    this.calibration[axis] = normCalibration({ ...this.calibration[axis], ...c });
    this._reported[axis] = null;           // the next report sends the axis fresh
  }
  /** Back to the defaults (full 0..1023 range, center 511, 2% dead zone, no curve, not inverted). */
  resetCalibration(axis) { this.setCalibration(axis, { ...DEFAULT_CALIBRATION }); }
  /** Say which raw axis ('x' or 'y') is roll and which is pitch. */
  setAxes(map) { this.axisMap = { ...this.axisMap, ...map }; this._reported = { roll: null, pitch: null }; }

  async close() {
    if (this.closed) return;               // a forget() and an unplug event can both arrive
    this.closed = true;
    if (this.hidDevice) {
      this.hidDevice.removeEventListener('inputreport', this._onReport);
      try { if (this.hidDevice.opened) await this.hidDevice.close(); } catch { /* already gone */ }
    }
    this._emit('disconnect');
  }

  /** Close, and make the browser forget the permission, so the next connect() shows the chooser again. */
  async forget() { await this.close(); if (this.hidDevice?.vendorId === VENDOR_ID && this.hidDevice?.productId === PRODUCT_ID) await this.hidDevice.forget?.(); }
}

function sameBytes(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

function blankState() {
  const buttons = Array(BUTTON_COUNT).fill(false);
  return { roll: 0, pitch: 0, raw: { x: null, y: null }, hat: 'center', buttons, ...namedControls(buttons), magneto: null, switches: Object.fromEntries(SWITCHES.map((s) => [s.name, null])) };
}
