// main.js - the demo page: a picture of the yoke that moves and lights up live, the raw bytes, a button log, a
// Copy report button, and a 3D airplane flown by the yoke.
//
//   index.html                  a pretend yoke you can drag and click; Connect yoke (Chrome / Edge) for a real one
//   index.html?mock=1           pretend yokes behind the Connect button too (&yokes=2 for two): the real-device path
//   index.html?flat=1           acts as if the browser had no WebGL (no 3D view; the word list carries everything)
// The pretend yoke is a mock HID device (src/mock.js) with the real yoke's description, so everything you click
// goes through the same report parsing as a real yoke.
import { Yokes, createMockYokes, createCalibration, BUTTONS, BUTTON_BY_NUMBER, SWITCHES, VERSION } from '../src/index.js';
import { createAirplane, fromYoke, step, partItems, hasPower, busesOf, starterTurning } from './airplane.js';
import { drawPicture, hitTest, PICTURE_W, PICTURE_H } from './picture.js';
import { createView3d } from './scene3d.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
// ?mock=1&device=pedals: the pretend device behind Connect is NOT a yoke (tests the wrong-device message)
const wrongPretend = params.get('device') === 'pedals' ? { productId: 0x1902, productName: 'Rudder pedals (pretend)' } : {};
const bus = params.has('mock') ? createMockYokes(Math.max(1, Math.min(4, Number(params.get('yokes')) || 1)), wrongPretend) : null;
const yokes = new Yokes(bus ? { hid: bus.hid, gamepads: bus.gamepads } : {});
const support = Yokes.support();
const pretendBus = createMockYokes(1);
const pretendYokes = new Yokes({ hid: pretendBus.hid, gamepads: null });
const plane = createAirplane();
const started = performance.now();
let pretend = null;
const settings = { deadzone: 0.02, expo: 0, invertRoll: false, invertPitch: false };

// ---------------------------------------------------------------- log (newest first on screen, oldest first in the report)
const logLines = [];
const LOG_MAX = 400;
function log(text) {
  const t = ((performance.now() - started) / 1000).toFixed(2).padStart(7);
  logLines.push(`${t} s  ${text}`);
  if (logLines.length > LOG_MAX) logLines.shift();
  const li = document.createElement('li'); li.textContent = logLines.at(-1);
  const ul = $('log'); ul.prepend(li);
  while (ul.children.length > 150) ul.lastChild.remove();
}

// ---------------------------------------------------------------- yokes
const realYokes = () => yokes.yokes.filter((y) => !y.closed);
const active = () => realYokes().at(-1) || pretend;
const mockFor = (y) => y && [...pretendBus.yokes, ...(bus?.yokes || [])].find((m) => m.hidDevice && m.hidDevice === y.hidDevice);

function applySettings(y) {
  y.setCalibration('roll', { deadzone: settings.deadzone, expo: settings.expo, invert: settings.invertRoll });
  y.setCalibration('pitch', { deadzone: settings.deadzone, expo: settings.expo, invert: settings.invertPitch });
}

function wire(y) {
  applySettings(y);
  const label = y === pretend ? 'pretend' : y.id;
  y.addEventListener('button', (e) => {
    const b = BUTTON_BY_NUMBER[e.detail.number];
    log(`${label}: #${e.detail.number} ${e.detail.pressed ? 'pressed ' : 'released'}  ${b.label}`);
  });
  y.addEventListener('hat', (e) => log(`${label}: hat ${e.detail.direction}`));
  y.addEventListener('magneto', (e) => { if (e.detail.position) log(`${label}: key → ${e.detail.position}`); });
  y.addEventListener('log', (e) => log(`${label}: ${e.detail.message}`));
  y.addEventListener('error', (e) => log(`${label}: ⚠ ${e.detail.message}`));
}

yokes.addEventListener('connect', (e) => {
  const y = e.detail.yoke;
  wire(y);
  log(`${y.id} connected (${y.source === 'hid' ? 'WebHID' : 'game controller'}${y.hidDevice ? `, ${y.hidDevice.productName || 'no name'}` : ''})`);
  if (y.missingButtons.length) log(`${y.id}: this path can't see buttons ${y.missingButtons.join(', ')} (shown crossed out)`);
  listYokes();
});
yokes.addEventListener('disconnect', (e) => { log(`${e.detail.yoke.id} disconnected`); listYokes(); });
yokes.addEventListener('error', (e) => log(`⚠ ${e.detail.message}`));

function listYokes() {
  const box = $('yokeList');
  box.textContent = '';
  for (const y of realYokes()) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = `Forget ${y.id}`;
    b.onclick = () => y.forget().catch((err) => log(`⚠ ${err.message}`));
    box.append(b, ' ');
  }
  const y = active();
  $('title').firstChild.textContent = y === pretend ? 'Pretend yoke ' : `${y.id}${y.source === 'gamepad' ? '' : ' (WebHID)'} `;
  $('subtitle').textContent = mockFor(y)
    ? 'drag the yoke to fly; click the switches, the key positions, the hat, buttons and rockers'
    : 'live from the yoke: move anything and it lights up here';
}

function showWrong(err) {
  $('wrongDevice').hidden = !err;
  $('wrongText').textContent = err ? err.message : '';
}
$('connect').onclick = async () => {
  showWrong(null);
  try { await yokes.connect(); } catch (err) {
    if (err.name === 'WrongDeviceError') { showWrong(err); log(`⚠ ${err.message}`); }
    else if (err.name !== 'NotFoundError') log(`⚠ ${err.message}`); else log('no yoke picked');
  }
};
$('pickAgain').onclick = () => $('connect').click();
$('useGamepad').onclick = () => {
  try { yokes.useGamepad(); log('watching game controllers: move the yoke or press a button so the browser shows it'); } catch (err) { log(`⚠ ${err.message}`); }
};
$('forgetAll').onclick = async () => { await yokes.forgetAll(); yokes.stopGamepad?.(); log('forgot every yoke (other devices are left alone)'); listYokes(); };
if (!bus && !(support.hid && support.secure)) { $('connect').hidden = true; $('noHid').hidden = false; }

// ---------------------------------------------------------------- settings
$('deadzone').onchange = (e) => { settings.deadzone = Number(e.target.value); [pretend, ...realYokes()].forEach(applySettings); };
$('invertRoll').onchange = (e) => { settings.invertRoll = e.target.checked; [pretend, ...realYokes()].forEach(applySettings); };
$('invertPitch').onchange = (e) => { settings.invertPitch = e.target.checked; [pretend, ...realYokes()].forEach(applySettings); };
$('expo').onchange = (e) => { settings.expo = Number(e.target.value); [pretend, ...realYokes()].forEach(applySettings); };
$('smoothing').onchange = (e) => { plane.feel.smoothing = Number(e.target.value); };
const speedChanged = () => { plane.airspeed = Number($('airspeed').value); $('airspeedOut').textContent = `${plane.airspeed} kt`; };
$('airspeed').oninput = speedChanged; speedChanged();
$('loading').onchange = (e) => { plane.feel.loading = e.target.checked; };
$('clearLog').onclick = () => { logLines.length = 0; $('log').textContent = ''; };
// Calibration: five steps that move on by themselves once the position is held about half a second (no Next
// button); Back, Skip and Cancel; a hint after 10 s with no movement. The steps live in src/calibration.js.
let cal = null, calYoke = null;
function stopCal() { cal = null; calYoke = null; $('calBar').hidden = true; $('toolsRow').hidden = false; }
$('calibrate').onclick = () => {
  calYoke = active(); cal = createCalibration();
  $('toolsRow').hidden = true; $('calBar').hidden = false;
  log(`calibrating ${calYoke === pretend ? 'the pretend yoke' : calYoke.id}: follow the steps; each moves on by itself`);
};
$('calBack').onclick = () => cal?.back();
$('calSkip').onclick = () => cal?.skip();
$('calCancel').onclick = () => { cal?.cancel(); log('calibration cancelled: nothing changed'); stopCal(); };
function calFrame(now) {
  if (!cal) return;
  if (calYoke.closed) { log('calibration stopped: the yoke went away'); stopCal(); return; }
  const st = cal.update(calYoke.state.raw, now);
  if (st.done) {
    const x = calYoke.axisMap.roll === 'x' ? 'roll' : 'pitch', y = x === 'roll' ? 'pitch' : 'roll';
    try {
      if (st.result.roll) calYoke.setCalibration(x, st.result.roll);
      if (st.result.pitch) calYoke.setCalibration(y, st.result.pitch);
      const c = calYoke.calibration;
      log(`calibrated: roll ${c.roll.min}..${c.roll.center}..${c.roll.max}, pitch ${c.pitch.min}..${c.pitch.center}..${c.pitch.max} (raw stop..rest..stop)`);
    } catch (err) { log(`⚠ calibration not applied (${err.message})`); }
    stopCal(); return;
  }
  $('calStep').textContent = `Step ${st.index + 1} of ${st.count}:`;
  $('calText').textContent = st.text;
  $('calHold').style.width = `${Math.round(st.holding * 100)}%`;
  $('calHint').textContent = st.hint;
  $('calBack').disabled = st.index === 0;
}

// ---------------------------------------------------------------- the picture: live, and clickable for pretend yokes
const pic = $('picture'), ctx = pic.getContext('2d');
const chipEls = BUTTONS.map((b) => {
  const el = document.createElement('span'); el.className = 'chip'; el.textContent = b.number; el.title = `#${b.number} ${b.label}`;
  $('chips').append(el); return el;
});
function viewOf(y) {
  const s = y.state, lin = (raw, cal) => (raw == null ? 0 : Math.max(-1, Math.min(1, (raw - cal.center) / (raw >= cal.center ? cal.max - cal.center : cal.center - cal.min))));
  // the picture shows where the yoke physically is (straight from the raw numbers, no curve or dead zone)
  const roll = lin(s.raw[y.axisMap.roll], y.calibration.roll) * (y.calibration.roll.invert ? -1 : 1);
  const pitch = lin(s.raw[y.axisMap.pitch], y.calibration.pitch) * (y.calibration.pitch.invert ? -1 : 1);
  return {
    roll, pitch, hat: s.hat, magneto: s.magneto, switches: s.switches, live: s.raw.x != null,
    pressed: new Set(BUTTONS.filter((b) => s.buttons[b.number - 1]).map((b) => b.id)), power: hasPower(plane),
  };
}
const picPoint = (e) => { const r = pic.getBoundingClientRect(); return [((e.clientX - r.left) * PICTURE_W) / r.width, ((e.clientY - r.top) * PICTURE_H) / r.height]; };
let gesture = null;
pic.addEventListener('pointerdown', (e) => {
  const y = active(), m = mockFor(y);
  if (!m) { log('this is a real yoke: move the yoke itself (the picture follows it)'); return; }
  const [px, py] = picPoint(e), hit = hitTest(px, py, viewOf(y));
  pic.setPointerCapture(e.pointerId);
  if (!hit || hit.kind === 'yoke') gesture = { kind: 'drag', m, x0: px, y0: py };
  else if (hit.kind === 'switch') m.setSwitch(hit.name, !m.switchOn(hit.name));
  else if (hit.kind === 'key') { m.magneto(hit.position); if (hit.position === 'START') gesture = { kind: 'start', m }; }
  else if (hit.kind === 'button') { m.press(hit.id); gesture = { kind: 'button', m, id: hit.id }; }
  else if (hit.kind === 'hat') { m.hat(hit.direction); gesture = { kind: 'hat', m }; }
});
pic.addEventListener('pointermove', (e) => {
  if (gesture?.kind !== 'drag') return;
  const [px, py] = picPoint(e), clamp = (v) => Math.max(-1, Math.min(1, v));
  const roll = clamp((px - gesture.x0) / 220), pitch = clamp((py - gesture.y0) / 150);   // drag down = pull back
  gesture.m.setRaw(Math.round(((roll + 1) / 2) * 1023), Math.round(((pitch + 1) / 2) * 1023));
});
const endGesture = () => {
  const g = gesture; gesture = null;
  if (!g) return;
  if (g.kind === 'drag') g.m.setRaw(512, 512);           // the yoke centers itself when let go
  if (g.kind === 'start') g.m.magneto('BOTH');            // the key springs back from START to BOTH
  if (g.kind === 'button') g.m.release(g.id);
  if (g.kind === 'hat') g.m.hat('center');
};
pic.addEventListener('pointerup', endGesture);
pic.addEventListener('pointercancel', endGesture);

// ---------------------------------------------------------------- Copy report
const onOff = (v) => (v === true ? 'on' : v === false ? 'off' : '?');
const sign = (v) => `${v >= 0 ? '+' : ''}${v.toFixed(3)}`;
function reportText() {
  const lines = [`AvioWeave Yoke ${VERSION} report`, `Time: ${new Date().toISOString()}`, `Page: ${location.origin}${location.pathname}`,
    `Browser: ${navigator.userAgent}`, `WebHID: ${support.hid ? 'yes' : 'no'}, Gamepad API: ${support.gamepad ? 'yes' : 'no'}, secure context: ${support.secure ? 'yes' : 'no'}`];
  lines.push(`Feel (software only): curve ${settings.expo}, dead zone ${settings.deadzone}, smoothing ${plane.feel.smoothing} s, control loading ${plane.feel.loading ? `on at ${plane.airspeed} kt` : 'off'}`);
  const list = realYokes().length ? realYokes() : [pretend];
  for (const y of list) {
    const s = y.state;
    lines.push('', `== ${y === pretend ? 'pretend yoke (no real yoke connected)' : y.id} (${y.source === 'hid' ? 'WebHID' : 'Gamepad API'})`);
    if (y.hidDevice) lines.push(`Ids: vendor 0x${y.hidDevice.vendorId.toString(16).padStart(4, '0')} product 0x${y.hidDevice.productId.toString(16).padStart(4, '0')}, name "${y.hidDevice.productName || ''}"`,
      `Layout check: ${y.layoutCheck?.message}`, 'Description:', y.descriptorText || '(none)');
    else { const gp = navigator.getGamepads?.()[y.gamepadIndex]; lines.push(`Gamepad id: ${gp?.id || '?'}, mapping "${gp?.mapping || ''}", ${gp?.axes.length ?? '?'} axes, ${gp?.buttons.length ?? '?'} buttons`, `Buttons this path can't see: ${y.missingButtons.join(', ') || 'none'}`); }
    lines.push(`Now: roll ${sign(s.roll)} (raw ${y.axisMap.roll} ${s.raw[y.axisMap.roll]}), pitch ${sign(s.pitch)} (raw ${y.axisMap.pitch} ${s.raw[y.axisMap.pitch]}), hat ${s.hat}, key ${s.magneto ?? '?'}`,
      `Switches: ${SWITCHES.map((w) => `${w.name} ${onOff(s.switches[w.name])}`).join(', ')}`,
      `Buttons held: ${s.buttons.map((b, i) => (b ? i + 1 : 0)).filter(Boolean).join(' ') || 'none'}`,
      `Calibration: roll ${JSON.stringify(y.calibration.roll)}, pitch ${JSON.stringify(y.calibration.pitch)}`,
      `Reports: ${y.stats.reports} received, ${y.stats.changed} different`);
    if (y.history.length) {
      lines.push('Last reports (oldest first; hex bytes after the report id):');
      for (const h of y.history) lines.push(`  ${new Date(h.at).toISOString().slice(11, 23)}  id ${h.reportId}  ${h.hex}${h.repeats ? `  (+${h.repeats} identical)` : ''}`);
    }
  }
  lines.push('', '== Button log (oldest first; seconds since the page opened)', ...(logLines.length ? logLines : ['(empty)']));
  return lines.join('\n');
}
$('copyReport').onclick = async () => {
  const text = reportText(), btn = $('copyReport');
  demo.lastReport = text;
  let ok = false;
  try { await navigator.clipboard.writeText(text); ok = true; } catch {
    const ta = document.createElement('textarea'); ta.value = text; document.body.append(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { ok = false; }
    ta.remove();
  }
  btn.textContent = ok ? 'Copied' : 'Copy failed (see console)';
  if (!ok) console.log(text);
  setTimeout(() => { btn.textContent = 'Copy report'; }, 1500);
};

// ---------------------------------------------------------------- 3D, word list, frame loop
const flat = params.has('flat');
const view3d = flat ? null : createView3d($('view3d'));
if (!view3d) { $('view3d').classList.add('flat'); document.querySelector('.view3d .nogl').hidden = false; document.querySelector('.dock details').open = true; }
else { view3d.sync(plane); view3d.start(); }
$('camera').onchange = (e) => view3d?.setView(e.target.value);

function drawParts() {
  $('partsList').innerHTML = partItems(plane).map(([n, s, w]) => `<li title="${w}"><b>${n}</b>: ${s}</li>`).join('');
}
function drawAll() {
  const y = active(), s = y.state;
  drawPicture(ctx, viewOf(y));
  const last = y.history.at(-1);
  $('raw').textContent = y.source === 'hid'
    ? `bytes: ${last ? last.hex : '(no report yet)'}  ·  ${y.stats.reports} reports, ${y.stats.changed} different`
    : `game controller: x ${s.raw.x} y ${s.raw.y} hat ${s.hat}  ·  ${y.stats.reports} changes`;
  chipEls.forEach((el, i) => { el.classList.toggle('on', !!s.buttons[i]); el.classList.toggle('missing', y.missingButtons.includes(i + 1)); });
  $('status').textContent = `Engine ${plane.running ? `running, ${Math.round(plane.rpm)} rpm` : starterTurning(plane) ? 'cranking' : 'stopped'} · battery ${hasPower(plane) ? 'on' : 'off'} · avionics:`;
  // one lamp per avionics bus, each lit on its own; both on = both brighter
  const b = busesOf(plane);
  $('bus1').classList.toggle('on', b.bus1); $('bus2').classList.toggle('on', b.bus2); $('buses').classList.toggle('both', b.bus1 && b.bus2);
}
let lastT = performance.now(), partsAt = 0;
function tick(dt) {
  fromYoke(plane, active().state);
  step(plane, dt);
  drawAll();
  const now = performance.now();
  if (now - partsAt > 250) { partsAt = now; drawParts(); }
}
function frame() {
  const now = performance.now(), dt = Math.min(0.1, (now - lastT) / 1000); lastT = now;
  tick(dt);
  calFrame(now);
  requestAnimationFrame(frame);
}

const demo = {
  yokes, bus, pretendBus, plane, view3d, log: logLines, active, reportText, lastReport: '',
  /** advance the pretend airplane and redraw (tests) */
  tick(dt = 0.1) { tick(dt); return plane; },
  get pretend() { return pretend; },
  get calibration() { return cal; },
};
window.demo = demo;

pretend = await pretendYokes.connect();
wire(pretend);
listYokes();
log(`AvioWeave Yoke ${VERSION}: pretend yoke ready${bus ? '; ?mock=1: Connect hands out pretend yokes' : ''}`);
yokes.reconnect();
drawParts();
requestAnimationFrame(frame);
