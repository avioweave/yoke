// Library tests: the report layout, the named controls, calibration, and the Yokes/Yoke classes against pretend
// yokes (src/mock.js). Run with `npm test`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  VERSION, Yokes, createMockYokes, yokeCollections, parseReport, buildReport, hatDirection, hatValue, normalizeAxis, normCalibration,
  calibrationFrom, magnetoPosition, magnetosOn, switchStates, gripStates, describeDevice, checkLayout, gamepadFrame, gamepadHat, isYokeGamepad,
  BUTTONS, BUTTON_BY_NUMBER, SWITCHES, MAGNETO_BUTTON, HAT_DIRECTIONS, REPORT_BYTES, applyExpo, smoothToward, loadingFactor,
  FILTERS, WrongDeviceError, createCalibration, CAL_STEPS,
} from '../src/index.js';

const tick = (ms = 2) => new Promise((r) => setTimeout(r, ms));
const buttonsWith = (...numbers) => Array.from({ length: 35 }, (_, i) => numbers.includes(i + 1));

test('package.json version is the VERSION in src/index.js', () => {
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(pkg.version, VERSION);
  assert.equal(pkg.name, '@lewismoten/avioweave-yoke');
});

test('35 buttons, numbered 1-35 once each, every one named', () => {
  assert.equal(BUTTONS.length, 35);
  assert.deepEqual(BUTTONS.map((b) => b.number), Array.from({ length: 35 }, (_, i) => i + 1));
  for (const b of BUTTONS) assert.ok(b.id && b.label && b.group, `button ${b.number}`);
  assert.equal(BUTTONS.filter((b) => b.group === 'grip').length, 12);
  assert.equal(BUTTONS.filter((b) => b.group === 'switch').length, 18);
  assert.equal(BUTTONS.filter((b) => b.group === 'key').length, 5);
  // the sourced numbers (README "Button map")
  assert.equal(BUTTON_BY_NUMBER[1].id, 'TRIGGER');
  assert.equal(BUTTON_BY_NUMBER[4].id, 'RED');
  assert.equal(BUTTON_BY_NUMBER[13].id, 'ALT_ON');
  assert.equal(BUTTON_BY_NUMBER[16].id, 'BAT_OFF');
  assert.equal(BUTTON_BY_NUMBER[17].id, 'BUS1_ON');
  assert.equal(BUTTON_BY_NUMBER[30].id, 'STROBE_OFF');
  assert.deepEqual([31, 32, 33, 34, 35].map((n) => BUTTON_BY_NUMBER[n].id), ['MAG_OFF', 'MAG_R', 'MAG_L', 'MAG_BOTH', 'MAG_START']);
});

test('report: every one of the 35 buttons sits at bit 39 + n (byte 5 bit 0 = button 1 ... byte 9 bit 2 = button 35)', () => {
  for (let n = 1; n <= 35; n++) {
    const u8 = new Uint8Array(REPORT_BYTES);
    const bit = 39 + n;
    u8[bit >> 3] |= 1 << (bit & 7);
    const r = parseReport(u8);
    assert.deepEqual(r.buttons.map((b, i) => (b ? i + 1 : 0)).filter(Boolean), [n], `button ${n}`);
    assert.deepEqual([...buildReport({ pressed: [n] })].slice(5), [...u8].slice(5), `buildReport button ${n}`);
  }
  // spot checks against the description: bits 40-74 buttons, byte 9 bits 3-7 padding
  assert.equal(buildReport({ pressed: [1] })[5], 0x01);
  assert.equal(buildReport({ pressed: [8] })[5], 0x80);
  assert.equal(buildReport({ pressed: [35] })[9], 0x04);
  const padded = new Uint8Array(REPORT_BYTES); padded[9] = 0xf8; padded[4] = 0xf0;   // padding bits set: ignored
  const p = parseReport(padded);
  assert.equal(p.buttons.filter(Boolean).length, 0);
  assert.equal(p.hat, 'center');
});

test('report: axis edges 0 / 512 / 1023 (16-bit little-endian, bytes 0-1 X, 2-3 Y)', () => {
  for (const v of [0, 512, 1023]) {
    const u8 = buildReport({ x: v, y: 1023 - v });
    assert.equal(u8[0] | (u8[1] << 8), v);
    const r = parseReport(u8);
    assert.equal(r.x, v); assert.equal(r.y, 1023 - v);
  }
  assert.deepEqual([...buildReport({ x: 1023, y: 0 })].slice(0, 4), [0xff, 0x03, 0x00, 0x00]);
  assert.deepEqual([...buildReport({ x: 512, y: 512 })].slice(0, 4), [0x00, 0x02, 0x00, 0x02]);
  assert.equal(normalizeAxis(0), -1);
  assert.equal(normalizeAxis(1023), 1);
  assert.equal(normalizeAxis(512), 0);      // 0.5 count off center is inside the dead zone
  assert.equal(normalizeAxis(511), 0);
});

test('report: hat 1..8 clockwise from up, 0 and 9-15 = null state = center', () => {
  HAT_DIRECTIONS.forEach((d, i) => {
    assert.equal(hatDirection(i + 1), d);
    assert.equal(hatValue(d), i + 1);
    const u8 = new Uint8Array(REPORT_BYTES); u8[4] = i + 1;
    assert.equal(parseReport(u8).hat, d);
  });
  assert.deepEqual(HAT_DIRECTIONS, ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left']);
  for (const v of [0, 9, 10, 15]) assert.equal(hatDirection(v), 'center', `value ${v}`);
  assert.equal(hatValue('center'), 0);
  assert.equal(parseReport(new Uint8Array(9)), null, 'short report');
});

test('magneto: one button per key position; none = null; START wins a mid-turn overlap', () => {
  for (const [p, n] of Object.entries(MAGNETO_BUTTON)) assert.equal(magnetoPosition(buttonsWith(n)), p);
  assert.equal(magnetoPosition(buttonsWith()), null);
  assert.equal(magnetoPosition(buttonsWith(34, 35)), 'START');
  assert.equal(magnetoPosition(buttonsWith(31, 32)), 'R');
  assert.deepEqual(magnetosOn('OFF'), { left: false, right: false });
  assert.deepEqual(magnetosOn('R'), { left: false, right: true });
  assert.deepEqual(magnetosOn('L'), { left: true, right: false });
  assert.deepEqual(magnetosOn('BOTH'), { left: true, right: true });
  assert.deepEqual(magnetosOn('START'), { left: true, right: true });
});

test('switches: up button = on, down button = off, neither = unknown (null)', () => {
  assert.deepEqual(SWITCHES.map((s) => [s.name, s.on, s.off]), [
    ['ALT', 13, 14], ['BAT', 15, 16], ['BUS1', 17, 18], ['BUS2', 19, 20], ['BCN', 21, 22],
    ['LAND', 23, 24], ['TAXI', 25, 26], ['NAV', 27, 28], ['STROBE', 29, 30],
  ]);
  const s = switchStates(buttonsWith(15, 14, 27));
  assert.equal(s.BAT, true); assert.equal(s.ALT, false); assert.equal(s.NAV, true); assert.equal(s.LAND, null);
  const g = gripStates(buttonsWith(1, 12));
  assert.equal(g.TRIGGER, true); assert.equal(g.BLACK_BOTTOM_RIGHT, true); assert.equal(g.RED, false);
  assert.equal(Object.keys(g).length, 12);
});

test('calibration: per-side scaling around center, dead zone, invert, clamping', () => {
  const c = { min: 40, center: 530, max: 1000, deadzone: 0 };
  assert.equal(normalizeAxis(40, c), -1);
  assert.equal(normalizeAxis(530, c), 0);
  assert.equal(normalizeAxis(1000, c), 1);
  assert.equal(normalizeAxis(765, c), 0.5);
  assert.equal(normalizeAxis(285, c), -0.5);
  assert.equal(normalizeAxis(0, c), -1, 'past the stop clamps');
  assert.equal(normalizeAxis(1023, c), 1);
  assert.equal(normalizeAxis(765, { ...c, invert: true }), -0.5);
  // dead zone: 10% of travel reads 0, the rest stretched to reach 1
  const d = { deadzone: 0.1 };
  assert.equal(normalizeAxis(511 + 0.09 * 512, d), 0);
  assert.equal(normalizeAxis(1023, d), 1);
  assert.equal(normalizeAxis(511 + 0.55 * 512, d), 0.5);
  // the seen rest position (511) reads 0 even with no dead zone; the seen stops read -1 and +1
  assert.equal(normalizeAxis(511, { deadzone: 0 }), 0);
  assert.equal(normalizeAxis(0, { deadzone: 0 }), -1);
  assert.equal(normalizeAxis(1023, { deadzone: 0 }), 1);
  // response curve: half way in reads less, the ends still reach full travel
  assert.equal(normalizeAxis(511 + 256, { deadzone: 0, expo: 1 }), 0.125);
  assert.equal(normalizeAxis(511 + 256, { deadzone: 0, expo: 0.5 }), 0.3125);
  assert.equal(normalizeAxis(1023, { expo: 1 }), 1);
  assert.equal(normalizeAxis(0, { expo: 1 }), -1);
  assert.throws(() => normCalibration({ expo: 2 }), /expo/);
  assert.throws(() => normCalibration({ min: 600, center: 500, max: 1000 }), /min < center < max/);
  assert.throws(() => normCalibration({ deadzone: 1 }), /deadzone/);
  assert.equal(normCalibration({ min: 100, max: 900 }).center, 500, 'center defaults to the middle of min..max');
  const learned = calibrationFrom([520, 30, 990, 400], 515, { deadzone: 0.05 });
  assert.deepEqual([learned.min, learned.center, learned.max, learned.deadzone], [30, 515, 990, 0.05]);
});

test('feel: curve, smoothing and control loading (software only)', () => {
  assert.equal(applyExpo(0.5, 0), 0.5);
  assert.equal(applyExpo(-0.5, 1), -0.125);
  assert.equal(applyExpo(1, 0.7), 1);
  assert.equal(smoothToward(0, 1, 0.1, 0), 1, 'no smoothing = jump');
  const once = smoothToward(0, 1, 0.1, 0.1);
  assert.ok(Math.abs(once - (1 - Math.exp(-1))) < 1e-12);
  let v = 0; for (let i = 0; i < 100; i++) v = smoothToward(v, 1, 0.016, 0.1);
  assert.ok(v > 0.999);
  assert.equal(loadingFactor(0), 1);
  assert.equal(loadingFactor(40), 1);
  assert.equal(loadingFactor(100), 1 - 0.5 * 0.65);
  assert.equal(loadingFactor(160), 0.35);
  assert.equal(loadingFactor(300), 0.35);
  assert.equal(loadingFactor(80, { lightKt: 0, heavyKt: 80, minFactor: 0.5 }), 0.5);
});

test('confirmed map: grip names, ALT on 13 / off 14', () => {
  assert.deepEqual(BUTTONS.filter((b) => b.group === 'grip').map((b) => b.id), ['TRIGGER', 'LEFT_WHITE', 'RIGHT_WHITE', 'RED',
    'LEFT_ROCKER_DOWN', 'LEFT_ROCKER_UP', 'RIGHT_ROCKER_DOWN', 'RIGHT_ROCKER_UP', 'BLACK_TOP_LEFT', 'BLACK_TOP_RIGHT', 'BLACK_BOTTOM_LEFT', 'BLACK_BOTTOM_RIGHT']);
  assert.equal(BUTTON_BY_NUMBER[14].id, 'ALT_OFF');
  assert.equal(BUTTON_BY_NUMBER[13].id, 'ALT_ON');
});

test('descriptor: the real description matches the layout; text lists every item', () => {
  const check = checkLayout(yokeCollections());
  assert.equal(check.ok, true, check.message);
  const text = describeDevice({ productName: 'Alpha Flight Controls', vendorId: 0x294b, productId: 0x1900, collections: yokeCollections() });
  assert.match(text, /vendor 0x294b product 0x1900/);
  assert.match(text, /input report id 0: 80 bits = 10 bytes/);
  assert.match(text, /bytes 0-3: 2x16 bits, X, Y, logical 0\.\.1023/);
  assert.match(text, /byte 4 bits 0-3: 1x4 bits, Hat switch, logical 1\.\.8, null state/);
  assert.match(text, /bits 40-74: 35x1 bits, Button 1 to Button 35/);
  assert.match(text, /collection \(Physical\).*Pointer/);
  assert.equal(checkLayout([]).ok, false);
  const bad = yokeCollections(); bad[0].inputReports[0].items.pop();
  assert.match(checkLayout(bad).message, /75 bits, expected 80/);
});

test('Yokes: connect, first report on open, events for every control, change summary', async () => {
  const bus = createMockYokes(1);
  const yokes = new Yokes({ hid: bus.hid, gamepads: null });
  const y = await yokes.connect();
  const seen = [];
  for (const t of ['axis', 'hat', 'button', 'magneto', 'switch', 'change']) y.addEventListener(t, (e) => seen.push([t, e.detail]));
  await tick();
  assert.equal(y.state.magneto, 'OFF', 'the first report shows where the key is');
  assert.equal(y.state.switches.BAT, false);
  assert.match(y.descriptorText, /Joystick/);
  assert.equal(y.layoutCheck.ok, true);
  const m = bus.yokes[0];
  seen.length = 0;
  m.roll(1);
  assert.deepEqual(seen.filter(([t]) => t === 'axis').map(([, d]) => [d.axis, d.value, d.raw]), [['roll', 1, 1023]]);
  m.pitch(-1);
  assert.equal(y.state.pitch, -1);
  m.hat('down-left');
  assert.equal(seen.at(-1)[0], 'change');
  assert.ok(seen.some(([t, d]) => t === 'hat' && d.direction === 'down-left'));
  m.setSwitch('BAT', true);
  const sw = seen.filter(([t]) => t === 'switch').map(([, d]) => [d.name, d.on]);
  assert.deepEqual(sw, [['BAT', true]]);
  assert.ok(seen.some(([t, d]) => t === 'button' && d.number === 15 && d.pressed));
  assert.ok(seen.some(([t, d]) => t === 'button' && d.number === 16 && !d.pressed));
  m.magneto('START');
  assert.deepEqual(seen.filter(([t]) => t === 'magneto').map(([, d]) => [d.previous, d.position]), [['OFF', 'START']]);
  m.click('RED');
  assert.deepEqual(seen.filter(([t, d]) => t === 'button' && d.number === 4).map(([, d]) => d.pressed), [true, false]);
});

test('Yoke: identical reports are only counted; tiny axis jitter stays quiet; history keeps the raw bytes', async () => {
  const bus = createMockYokes(1);
  const yokes = new Yokes({ hid: bus.hid, gamepads: null });
  const y = await yokes.connect();
  await tick();
  let inputs = 0, axes = 0;
  y.addEventListener('input', () => inputs++);
  y.addEventListener('axis', () => axes++);
  const m = bus.yokes[0];
  m.raw(m.bytes); m.raw(m.bytes); m.raw(m.bytes);
  assert.equal(inputs, 0);
  assert.equal(y.history.at(-1).repeats, 3);
  m.setRaw(600, 512); assert.equal(axes, 1);
  m.setRaw(600.4, 512); m.setRaw(601, 512);      // one count: below axisStep (0.002 of half travel = ~1 count)
  assert.ok(axes <= 2);
  assert.match(y.history.at(-1).hex, /^[0-9a-f]{2}( [0-9a-f]{2}){9}$/);
  m.raw([1, 2, 3], 5);
  assert.equal(y.state.raw.x, 601, 'an unknown report id is ignored');
});

test('Yoke: calibration and axis swap change the reported values', async () => {
  const bus = createMockYokes(1);
  const yokes = new Yokes({ hid: bus.hid, gamepads: null, calibration: { pitch: { invert: true } } });
  const y = await yokes.connect();
  await tick();
  const m = bus.yokes[0];
  m.pitch(1);
  assert.equal(y.state.pitch, -1, 'inverted pitch');
  y.setCalibration('roll', { min: 100, center: 500, max: 900, deadzone: 0 });
  m.setRaw(700, 1023);
  assert.equal(y.state.roll, 0.5);
  y.setAxes({ roll: 'y', pitch: 'x' });
  m.setRaw(700, 1022);
  assert.equal(y.state.roll, 1);
  assert.throws(() => y.setCalibration('yaw', {}), /unknown axis/);
});

test('Yokes: unplug closes, plug in reopens without a click; reconnect after reload; forget', async () => {
  const bus = createMockYokes(2);
  const yokes = new Yokes({ hid: bus.hid, gamepads: null });
  const events = [];
  yokes.addEventListener('connect', (e) => events.push(['connect', e.detail.yoke.id]));
  yokes.addEventListener('disconnect', (e) => events.push(['disconnect', e.detail.yoke.id]));
  const a = await yokes.connect(); const b = await yokes.connect();
  assert.deepEqual([a.id, b.id], ['yoke 1', 'yoke 2']);
  bus.yokes[0].unplug();
  await tick();
  assert.equal(yokes.yokes.length, 1);
  bus.yokes[0].plugIn();
  await tick(5);
  assert.equal(yokes.yokes.length, 2);
  assert.equal(yokes.yokes.at(-1).id, 'yoke 1', 'the lowest free number comes back');
  // a page reload: a fresh Yokes finds both allowed yokes with no chooser
  for (const y of [...yokes.yokes]) await y.close();
  const again = new Yokes({ hid: bus.hid, gamepads: null });
  assert.equal((await again.reconnect()).length, 2);
  await again.forgetAll();
  assert.equal(again.yokes.length, 0);
  assert.equal((await bus.hid.getDevices()).length, 0);
  assert.ok(events.some(([t]) => t === 'disconnect'));
});

test('Yokes: a failed open is a plain error; no WebHID is a plain error', async () => {
  const bus = createMockYokes(1, { failOpen: true });
  const yokes = new Yokes({ hid: bus.hid, gamepads: null });
  await assert.rejects(yokes.connect(), /Could not open the yoke/);
  await assert.rejects(new Yokes({ hid: null, gamepads: null }).connect(), /no WebHID/);
});

test('Gamepad fallback: axes, hat on axes[9], 32 buttons (key L / BOTH / START unknown)', async () => {
  assert.ok(isYokeGamepad({ id: 'Alpha Flight Controls (Vendor: 294b Product: 1900)' }));
  assert.ok(!isYokeGamepad({ id: 'Bravo Throttle Quadrant (Vendor: 294b Product: 1901)' }));
  HAT_DIRECTIONS.forEach((d, i) => assert.equal(gamepadHat(-1 + (2 * i) / 7), d));
  assert.equal(gamepadHat(9 / 7), 'center');
  const bus = createMockYokes(1);
  const yokes = new Yokes({ hid: null, gamepads: bus.gamepads });
  const got = [];
  yokes.addEventListener('connect', (e) => got.push(e.detail.yoke));
  const m = bus.yokes[0];
  m.setSwitch('NAV', true); m.hat('right'); m.roll(-1); m.pitch(1); m.magneto('BOTH');
  yokes.useGamepad({ intervalMs: 1 });
  await tick(10);
  yokes.stopGamepad();
  assert.equal(got.length, 1);
  const y = got[0];
  assert.equal(y.source, 'gamepad');
  assert.deepEqual(y.missingButtons, [33, 34, 35]);
  assert.equal(y.state.switches.NAV, true);
  assert.equal(y.state.hat, 'right');
  assert.equal(y.state.roll, -1); assert.equal(y.state.pitch, 1);
  assert.equal(y.state.magneto, null, 'BOTH is button 34: invisible to the Gamepad API in Chrome');
  const f = gamepadFrame(m.asGamepad());
  assert.deepEqual(f.missing, [33, 34, 35]);
});

test('read-only: nothing in src/ or demo/ sends to the device', () => {
  for (const f of ['yoke.js', 'yokes.js', 'mock.js', 'gamepad.js', 'report.js']) {
    const src = readFileSync(new URL(`../src/${f}`, import.meta.url), 'utf8');
    assert.doesNotMatch(src, /sendReport|sendFeatureReport|receiveFeatureReport/, f);
  }
  const demo = readFileSync(new URL('../demo/main.js', import.meta.url), 'utf8');
  assert.doesNotMatch(demo, /sendReport|sendFeatureReport|receiveFeatureReport/);
});

test('wrong device: the chooser asks for 294B:1900 only; another device is refused, never decoded', async () => {
  assert.deepEqual(FILTERS, [{ vendorId: 0x294b, productId: 0x1900 }]);
  const bus = createMockYokes(1, { vendorId: 0x294b, productId: 0x1902, productName: 'Rudder pedals' });
  const yokes = new Yokes({ hid: bus.hid, gamepads: null });
  let err = null;
  await yokes.connect().catch((e) => { err = e; });
  assert.ok(err instanceof WrongDeviceError);
  assert.equal(err.message, 'This is Rudder pedals (294B:1902), not the yoke. Pick the yoke.');
  assert.equal(err.device, bus.yokes[0].hidDevice);
  assert.equal(yokes.yokes.length, 0);
  assert.equal(bus.yokes[0].hidDevice.opened, false, 'not even opened');
  // a remembered non-yoke device (allowed on an earlier visit) is ignored by reconnect() and plug-in events
  assert.deepEqual(await yokes.reconnect(), []);
  bus.yokes[0].plugIn();
  await tick(5);
  assert.equal(yokes.yokes.length, 0);
});

test('calibration: auto-advances after each position is held 0.5 s; Back, Skip, Cancel; 10 s hint', () => {
  assert.deepEqual(CAL_STEPS.map((s) => s.id), ['center', 'left', 'right', 'push', 'pull']);
  const cal = createCalibration();
  let t = 0, s;
  const hold = (x, y, ms) => { for (let end = t + ms; t <= end; t += 50) s = cal.update({ x, y }, t); return s; };
  s = hold(515, 505, 300);
  assert.equal(s.step, 'center', 'not held long enough yet');
  assert.ok(s.holding > 0.5 && s.holding < 1);
  s = hold(515, 505, 300);
  assert.equal(s.step, 'left', 'held 0.5 s: advanced by itself');
  assert.deepEqual(s.recorded.center, { x: 515, y: 505 });
  s = hold(400, 511, 2000);
  assert.equal(s.step, 'left', 'not at the end: waits');
  s = hold(60, 511, 200); s = hold(20, 511, 200);       // still moving toward the stop: the hold restarts
  assert.equal(s.step, 'left');
  s = hold(18, 511, 600);
  assert.equal(s.step, 'right');
  assert.equal(s.recorded.left, 18);
  s = cal.back();
  assert.equal(s.step, 'left', 'Back');
  assert.equal(s.recorded.left, undefined);
  s = hold(12, 511, 600);
  assert.equal(s.recorded.left, 12);
  s = hold(1015, 511, 600);
  assert.equal(s.step, 'push');
  // nothing moves for 10 s: a hint, and still no advance
  s = hold(511, 511, 10100);
  assert.equal(s.step, 'push');
  assert.match(s.hint, /Nothing has moved for 10 seconds\. PUSH the yoke all the way in and hold it there, or press Skip\./);
  s = hold(511, 3, 600);
  assert.equal(s.hint, '', 'movement clears the hint');
  s = cal.skip();
  assert.equal(s.done, true, 'Skip on the last step finishes');
  assert.deepEqual(s.result, { roll: { min: 12, max: 1015, center: 515 }, pitch: { min: 3, center: 505 } });
  const c2 = createCalibration();
  c2.update({ x: 511, y: 511 }, 0);
  assert.equal(c2.cancel().cancelled, true);
  assert.equal(c2.update({ x: 511, y: 511 }, 2000).step, 'center', 'cancelled: nothing advances');
  assert.equal(c2.state.result, null);
});

test('shared origin: granted pedals, quadrant and yoke -> only the yoke opens; Forget leaves the others', async () => {
  const bus = createMockYokes(3, { each: [
    { productId: 0x1902, productName: 'Rudder pedals' },
    { productId: 0x1901, productName: 'Throttle quadrant' },
    {},
  ] });
  for (const m of bus.yokes) bus.hid.grant(m);       // allowed earlier, on other AvioWeave demo pages too
  const yokes = new Yokes({ hid: bus.hid, gamepads: null });
  const opened = await yokes.reconnect();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].hidDevice, bus.yokes[2].hidDevice);
  assert.equal(bus.yokes[0].hidDevice.opened, false, 'pedals never opened');
  assert.equal(bus.yokes[1].hidDevice.opened, false, 'quadrant never opened');
  await yokes.forgetAll();
  assert.deepEqual(bus.granted().map((m) => m.hidDevice.productName), ['Rudder pedals', 'Throttle quadrant']);
  // forgetting a single yoke also leaves the others
  bus.hid.grant(bus.yokes[2]);
  const [y] = await yokes.reconnect();
  await yokes.forget(y);
  assert.deepEqual(bus.granted().map((m) => m.hidDevice.productName), ['Rudder pedals', 'Throttle quadrant']);
});
