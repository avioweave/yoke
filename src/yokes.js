// yokes.js - finds yokes and keeps one Yoke per physical yoke.
//
//   const yokes = new Yokes();
//   button.onclick = async () => { const y = await yokes.connect(); y.addEventListener('axis', ...); };
//   yokes.reconnect();     // on page load: reopens yokes the site may already use, no clicks
//   yokes.useGamepad();    // fallback without WebHID (Firefox, Safari): read-only like everything else
//
// WebHID gives no serial number, so yokes get the lowest free number (yoke 1, 2 ...) in the order they open.
// When an allowed yoke is unplugged its Yoke closes; when it is plugged back in it opens again by itself.
//
// Events: 'connect' { yoke }, 'disconnect' { yoke }, 'error' { message }.
import { VENDOR_ID, PRODUCT_ID, BUTTON_COUNT } from './protocol.js';
import { Yoke } from './yoke.js';
import { isYokeGamepad, gamepadFrame, frameKey } from './gamepad.js';

// The chooser lists ONLY the yoke (294B:1900), so a page can't open some other controller (the maker's rudder
// pedals or throttle quadrant, say) and misread it. If a wrong device is ever handed over anyway it is refused with
// a plain message, never opened or decoded, and never forgotten either.
// Every AvioWeave demo shares one web origin, so getDevices() also returns devices allowed on the OTHER demo pages
// (pedals, quadrant, panels). They are filtered out before anything is opened, and forgetAll() forgets yokes only,
// so this page never takes away another page's permission.
export const FILTERS = [{ vendorId: VENDOR_ID, productId: PRODUCT_ID }];
export const isYokeDevice = (d) => !!d && d.vendorId === VENDOR_ID && d.productId === PRODUCT_ID;
const hex4 = (n) => (n >>> 0).toString(16).padStart(4, '0').toUpperCase();
/** The plain message for a device that is not the yoke. */
export const wrongDeviceMessage = (d) => `This is ${d?.productName || 'another device'} (${hex4(d?.vendorId)}:${hex4(d?.productId)}), not the yoke. Pick the yoke.`;

/** Thrown by connect() when the browser hands over a device that is not the yoke; `device` lets you forget it. */
export class WrongDeviceError extends Error {
  constructor(device) { super(wrongDeviceMessage(device)); this.name = 'WrongDeviceError'; this.device = device; }
}

export class Yokes extends EventTarget {
  /**
   * @param {object} o  { hid (default navigator.hid; tests pass a mock), gamepads (default navigator; anything with
   *                      getGamepads()), calibration, axes, axisStep (passed to every Yoke) }
   */
  constructor(o = {}) {
    super();
    this.hid = o.hid !== undefined ? o.hid : (globalThis.navigator?.hid || null);
    this.gamepads = o.gamepads !== undefined ? o.gamepads : (globalThis.navigator?.getGamepads ? globalThis.navigator : null);
    this.yokeOptions = { calibration: o.calibration, axes: o.axes, axisStep: o.axisStep };
    this.yokes = [];
    this.opening = new Set();              // devices being opened right now (a plug-in event can race connect())
    if (this.hid) {
      this.hid.addEventListener('connect', (e) => { if (isYokeDevice(e.device)) this._open(e.device).catch((err) => this._error(err.message)); });
      this.hid.addEventListener('disconnect', (e) => { this.yokes.find((y) => y.hidDevice === e.device)?.close(); });
    }
  }

  /** What this browser can do: { hid, gamepad, secure } (WebHID needs Chrome or Edge, over https or localhost). */
  static support() {
    return { hid: !!globalThis.navigator?.hid, gamepad: !!globalThis.navigator?.getGamepads, secure: globalThis.isSecureContext !== false };
  }

  _emit(type, detail) { const e = new Event(type); e.detail = detail; this.dispatchEvent(e); }
  _error(message) { this._emit('error', { message }); }
  _freeNumber() { let n = 1; while (this.yokes.some((y) => y.number === n)) n++; return n; }
  _add(y) {
    y.addEventListener('disconnect', () => { this.yokes = this.yokes.filter((x) => x !== y); this._emit('disconnect', { yoke: y }); });
    this.yokes.push(y);
    this._emit('connect', { yoke: y });
    return y;
  }

  /** Shows the browser's chooser (call it from a click). Resolves with the new Yoke. */
  async connect() {
    if (!this.hid) throw new Error('This browser has no WebHID. Use Chrome or Edge on a computer, or useGamepad().');
    const devices = await this.hid.requestDevice({ filters: FILTERS });
    if (!devices.length) throw new DOMException('No yoke was picked.', 'NotFoundError');
    const wrong = devices.find((d) => !isYokeDevice(d));
    if (wrong) throw new WrongDeviceError(wrong);
    const fresh = devices.filter((d) => !this.yokes.some((y) => y.hidDevice === d));
    if (!fresh.length) throw new Error('That yoke is already connected.');
    const opened = [];
    for (const d of fresh) opened.push(await this._open(d));
    return opened[0];
  }

  /** Reopens every yoke the site is already allowed to use (no chooser, no click needed). */
  async reconnect() {
    if (!this.hid) return [];
    const out = [];
    for (const d of (await this.hid.getDevices()).filter(isYokeDevice)) out.push(await this._open(d).catch((e) => { this._error(e.message); return null; }));
    return out.filter(Boolean);
  }

  async _open(device) {
    if (!isYokeDevice(device)) throw new WrongDeviceError(device);
    const known = this.yokes.find((y) => y.hidDevice === device);
    if (known || this.opening.has(device)) return known;
    this.opening.add(device);
    try {
      const number = this._freeNumber();
      const y = new Yoke({ ...this.yokeOptions, hidDevice: device, number, id: `yoke ${number}` });
      await y.open();
      return this._add(y);
    } finally { this.opening.delete(device); }
  }

  /**
   * Fallback: watch the Gamepad API for yokes (no chooser; buttons 1-32 only in Chrome). A yoke shows up as a
   * 'connect' event after the user first moves it or presses a button (a browser privacy rule).
   */
  useGamepad({ intervalMs = 16 } = {}) {
    if (!this.gamepads) throw new Error('This browser has no Gamepad API.');
    if (this._padTimer) {
      for (const [index, entry] of this._pads) if (entry.yoke.closed) this._pads.delete(index);
      return;
    }
    this._pads = new Map();                // gamepad index -> { yoke, key }
    const poll = () => {
      const list = [...(this.gamepads.getGamepads() || [])];
      for (const [index, entry] of this._pads) {
        if (!list[index] || !isYokeGamepad(list[index])) { this._pads.delete(index); entry.yoke.close(); }
      }
      list.forEach((gp, index) => {
        if (!gp || !isYokeGamepad(gp)) return;
        let entry = this._pads.get(index);
        if (!entry) {
          const number = this._freeNumber();
          const y = new Yoke({ ...this.yokeOptions, number, id: `yoke ${number} (game controller)` });
          y.gamepadIndex = index;
          y.missingButtons = Array.from({ length: BUTTON_COUNT }, (_, i) => i + 1).filter((n) => !gp.buttons[n - 1]);
          entry = { yoke: y, key: '' };
          this._pads.set(index, entry);
          this._add(y);
        }
        if (entry.yoke.closed) return;     // closed by the app: stays quiet until useGamepad() is called again
        const key = frameKey(gp);
        if (key !== entry.key) { entry.key = key; entry.yoke.stats.reports++; entry.yoke.handleFrame(gamepadFrame(gp)); }
      });
    };
    this._padTimer = setInterval(poll, intervalMs);
    poll();
  }

  stopGamepad() {
    clearInterval(this._padTimer); this._padTimer = null;
    for (const { yoke } of this._pads?.values() || []) yoke.close();
    this._pads = new Map();
  }

  /** Disconnect one yoke and drop the browser's permission for it (the next connect() shows the chooser). */
  async forget(yoke) { await yoke.forget(); }

  /** Disconnect every yoke and drop every YOKE permission of this site (other devices are left alone). */
  async forgetAll() {
    for (const y of [...this.yokes]) await y.forget();
    if (this.hid) for (const d of (await this.hid.getDevices()).filter(isYokeDevice)) await d.forget?.();
  }
}
