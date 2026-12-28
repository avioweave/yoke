// mock.js - pretend yokes, for tests and for trying a page without hardware.
//
// Each one imitates what the library sees from a real yoke: one HID device whose description (`collections`) is
// the one read from a real unit (see README), sending the same 10-byte input report whenever something moves. It
// can also pose as a game controller for the Gamepad API path (first 32 buttons only, like Chrome).
//
//   const bus = createMockYokes(1);
//   const yokes = new Yokes({ hid: bus.hid, gamepads: bus.gamepads });
//   const y = await yokes.connect();            // the pretend "chooser" hands out the yokes in order
//   const m = bus.yokes[0];
//   m.roll(0.5); m.pitch(-1); m.hat('left'); m.setSwitch('BAT', true); m.magneto('START'); m.click('TRIGGER');
import { VENDOR_ID, PRODUCT_ID, BUTTON_BY_ID, SWITCH_BY_NAME, MAGNETO_POSITIONS, MAGNETO_BUTTON, AXIS_MAX, HAT_DIRECTIONS } from './protocol.js';
import { buildReport } from './report.js';
import { GAMEPAD_HAT_AXIS, GAMEPAD_BUTTON_CAP } from './gamepad.js';

const event = (type, props) => Object.assign(new Event(type), props);
const usage = (page, id) => ((page << 16) | id) >>> 0;
const XY = { usages: [usage(1, 0x30), usage(1, 0x31)], reportSize: 16, reportCount: 2, logicalMinimum: 0, logicalMaximum: AXIS_MAX };

/** What Chrome shows in HIDDevice.collections for the real yoke (from a real unit's description). */
export function yokeCollections() {
  return [{
    type: 1, usagePage: 0x01, usage: 0x04,                     // Application: Generic Desktop / Joystick
    inputReports: [{ reportId: 0, items: [
      { ...XY },
      { usages: [usage(1, 0x39)], reportSize: 4, reportCount: 1, logicalMinimum: 1, logicalMaximum: 8, hasNull: true },
      { isConstant: true, reportSize: 4, reportCount: 1 },
      { isRange: true, usageMinimum: usage(9, 1), usageMaximum: usage(9, 35), reportSize: 1, reportCount: 35, logicalMinimum: 0, logicalMaximum: 1 },
      { isConstant: true, reportSize: 5, reportCount: 1 },
    ] }],
    outputReports: [], featureReports: [],
    children: [{
      type: 0, usagePage: 0x01, usage: 0x01,                   // Physical: Generic Desktop / Pointer
      inputReports: [{ reportId: 0, items: [{ ...XY }] }], outputReports: [], featureReports: [], children: [],
    }],
  }];
}

function makeMock(opts, index) {
  const pressed = new Set();
  let x = AXIS_MAX / 2, y = AXIS_MAX / 2, hat = 'center', revealed = false;
  const num = (b) => (typeof b === 'number' ? b : BUTTON_BY_ID[b]?.number);
  const set = (b, on) => { const n = num(b); if (!n) throw new Error(`mock: unknown button ${b}`); if (on) pressed.add(n); else pressed.delete(n); };
  // where the yoke starts: every switch down (off), key at OFF, yoke centered
  for (const s of Object.values(SWITCH_BY_NAME)) set(s.off, true);
  set(MAGNETO_BUTTON.OFF, true);

  const hidDevice = new EventTarget();
  Object.assign(hidDevice, {
    vendorId: opts.vendorId ?? VENDOR_ID, productId: opts.productId ?? PRODUCT_ID, productName: opts.productName ?? 'Pretend yoke', opened: false,
    collections: opts.noDescriptor ? [] : yokeCollections(),
    async open() { if (opts.failOpen) throw new DOMException('Failed to open the device.', 'NotAllowedError'); this.opened = true; if (!opts.quietOnOpen) setTimeout(send, 0); },
    async close() { this.opened = false; },
  });
  const bytes = () => buildReport({ x, y, hat, pressed });
  function send() {
    revealed = true;
    if (!hidDevice.opened) return;
    const u8 = bytes();
    hidDevice.dispatchEvent(event('inputreport', { device: hidDevice, reportId: 0, data: new DataView(u8.buffer) }));
  }
  const fromUnit = (v) => Math.round(((Math.max(-1, Math.min(1, v)) + 1) / 2) * AXIS_MAX);

  return {
    hidDevice, index,
    get bytes() { return bytes(); },
    get pressed() { return new Set(pressed); },
    get raw() { return { x, y }; },
    get hatDirection() { return hat; },
    press(b) { set(b, true); send(); },
    release(b) { set(b, false); send(); },
    click(b) { this.press(b); this.release(b); },
    isPressed(b) { return pressed.has(num(b)); },
    /** raw axis numbers 0..1023 (either may be omitted) */
    setRaw(rx = x, ry = y) { x = Math.max(0, Math.min(AXIS_MAX, Math.round(rx))); y = Math.max(0, Math.min(AXIS_MAX, Math.round(ry))); send(); },
    /** -1..1 on the X axis (the library's default roll axis) */
    roll(v) { this.setRaw(fromUnit(v), y); },
    /** -1..1 on the Y axis (the library's default pitch axis) */
    pitch(v) { this.setRaw(x, fromUnit(v)); },
    hat(direction) { if (direction !== 'center' && !HAT_DIRECTIONS.includes(direction)) throw new Error(`mock: unknown hat direction ${direction}`); hat = direction; send(); },
    setSwitch(name, on) { const s = SWITCH_BY_NAME[name]; if (!s) throw new Error(`mock: unknown switch ${name}`); set(s.on, !!on); set(s.off, !on); send(); },
    switchOn(name) { return pressed.has(SWITCH_BY_NAME[name].on); },
    /** turn the key: 'OFF' | 'R' | 'L' | 'BOTH' | 'START' (START stays until you turn it again; the real key springs back) */
    magneto(position) { if (!MAGNETO_POSITIONS.includes(position)) throw new Error(`mock: unknown key position ${position}`); for (const p of MAGNETO_POSITIONS) set(MAGNETO_BUTTON[p], p === position); send(); },
    get magnetoPosition() { return MAGNETO_POSITIONS.find((p) => pressed.has(MAGNETO_BUTTON[p])) || null; },
    /** send any raw bytes as an input report */
    raw(u8, reportId = 0) { if (hidDevice.opened) hidDevice.dispatchEvent(event('inputreport', { device: hidDevice, reportId, data: new DataView(new Uint8Array(u8).buffer) })); },
    /** this yoke as Chrome's Gamepad API would show it (32 buttons; hat on axes[9]), or null before first input */
    asGamepad() {
      if (!revealed) return null;
      const axes = Array(10).fill(0);
      axes[0] = (x / AXIS_MAX) * 2 - 1; axes[1] = (y / AXIS_MAX) * 2 - 1;
      const i = HAT_DIRECTIONS.indexOf(hat);
      axes[GAMEPAD_HAT_AXIS] = i < 0 ? 9 / 7 : -1 + (2 * i) / 7;
      return {
        id: 'Pretend yoke (Vendor: 294b Product: 1900)', index, connected: true, mapping: '',
        buttons: Array.from({ length: GAMEPAD_BUTTON_CAP }, (_, k) => ({ pressed: pressed.has(k + 1), value: pressed.has(k + 1) ? 1 : 0 })),
        axes,
      };
    },
  };
}

/**
 * n pretend yokes behind one pretend navigator.hid (and a pretend navigator.getGamepads()).
 * opts: { failOpen, noDescriptor, quietOnOpen, vendorId, productId, productName (pose as another device),
 *         each: [per-device overrides of the same keys] }
 */
export function createMockYokes(n = 1, opts = {}) {
  const mocks = Array.from({ length: n }, (_, i) => makeMock({ ...opts, ...(opts.each?.[i] || {}) }, i));
  const hid = new EventTarget();
  const granted = new Set();
  const ok = (filters) => filters?.some((f) => f.vendorId === VENDOR_ID && f.productId === PRODUCT_ID);
  for (const m of mocks) {
    m.hidDevice.forget = async () => { await m.hidDevice.close(); granted.delete(m); };
    m.unplug = () => { m.hidDevice.opened = false; m.gone = true; hid.dispatchEvent(event('disconnect', { device: m.hidDevice })); };
    m.plugIn = () => { m.gone = false; if (granted.has(m)) hid.dispatchEvent(event('connect', { device: m.hidDevice })); };
  }
  // The real chooser lets the user pick one device; here it hands out the first one not granted yet, or the first
  // one that is not open (the real chooser also lists devices allowed before).
  hid.requestDevice = async ({ filters }) => {
    const m = ok(filters) && (mocks.find((x) => !granted.has(x)) || mocks.find((x) => !x.hidDevice.opened));
    if (!m) return [];                     // the user closed the chooser
    granted.add(m); return [m.hidDevice];
  };
  hid.getDevices = async () => mocks.filter((m) => granted.has(m)).map((m) => m.hidDevice);
  /** pretend the site was allowed to use this mock before (as if picked on an earlier visit) */
  hid.grant = (m) => granted.add(m);
  const gamepads = { getGamepads: () => mocks.map((m) => (m.gone ? null : m.asGamepad())) };
  return { hid, gamepads, yokes: mocks, granted: () => mocks.filter((m) => granted.has(m)) };
}
