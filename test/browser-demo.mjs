// Browser test for the demo page (headless Chromium via Playwright, SwiftShader WebGL).
//   python3 -m http.server 8765    then    node test/browser-demo.mjs http://127.0.0.1:8765/ [shots-dir]
// Clicks and drags on the yoke picture with the real mouse, so every input goes through the library exactly like a
// real yoke's reports would (mock HID device with the real description -> report parsing -> Yoke events -> pretend
// airplane -> 3D airplane). Also checks the one-screen layout at 1440x760 and 1280x700, Copy report, the ?mock=1
// Connect path, the Gamepad API fallback and the no-WebGL word list. Prints a pass/fail count; exits non-zero on
// any failure. require() honors NODE_PATH (ESM imports don't), so a shared Playwright install works.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const base = (process.argv[2] || 'http://127.0.0.1:8765/').replace(/\/?$/, '/');
const out = process.argv[3] || '.';
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); };

const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 760 } });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(base).origin });
const page = await context.newPage();
page.setDefaultTimeout(120000);
// the 3D view's own render loop starves the test under SwiftShader: stop it; checks draw frames with render(dt)
await page.addInitScript(() => {
  const t = setInterval(() => { if (window.demo) { clearInterval(t); if (window.demo.view3d) { window.demo.view3d.stop(); window.demo.view3d.start = () => {}; } } }, 10);
});
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

async function load(query = '') {
  await page.goto(base + query);
  await page.waitForFunction(() => window.demo && window.demo.pretend && window.demo.active().state.raw.x != null, null, { timeout: 30000 });
}
async function point(kind, name) {
  return page.evaluate(async ([kind, name]) => {
    const { controlPoint, PICTURE_W, PICTURE_H } = await import('./demo/picture.js');
    const s = demo.active().state;
    const [x, y] = controlPoint(kind, name, { roll: s.roll, pitch: s.pitch });
    const r = document.getElementById('picture').getBoundingClientRect();
    return [r.left + (x * r.width) / PICTURE_W, r.top + (y * r.height) / PICTURE_H];
  }, [kind, name]);
}
async function click(kind, name, holdMs = 40) {
  const [x, y] = await point(kind, name);
  await page.mouse.move(x, y); await page.mouse.down(); await page.waitForTimeout(holdMs); await page.mouse.up();
}
const state = () => page.evaluate(() => { const s = demo.active().state; return { ...s, buttons: s.buttons.map((b, i) => (b ? i + 1 : 0)).filter(Boolean) }; });
const tick = (n = 1, dt = 0.1) => page.evaluate(([n, dt]) => { for (let i = 0; i < n; i++) demo.tick(dt); return { ...demo.plane }; }, [n, dt]);
const render = (n = 1, dt = 0.1) => page.evaluate(([n, dt]) => { let s; for (let i = 0; i < n; i++) { demo.tick(dt); s = demo.view3d.render(dt); } return JSON.parse(JSON.stringify(s)); }, [n, dt]);
const logText = () => page.evaluate(() => demo.log.join('\n'));

async function layout(w, h, label) {
  await page.setViewportSize({ width: w, height: h });
  await page.waitForTimeout(300);
  await page.evaluate(() => demo.view3d?.render(0.05));      // a resize clears the 3D canvas; draw it again
  const m = await page.evaluate(() => {
    const r = (id) => document.getElementById(id).getBoundingClientRect();
    const tools = [...document.querySelectorAll('.tools')].at(-1).getBoundingClientRect(), dock = document.querySelector('.dock').getBoundingClientRect();
    return { scroll: document.documentElement.scrollHeight, vh: innerHeight, vw: innerWidth, pic: r('picture'), plane: r('plane3d'), tools, dock, chips: r('chips'),
      card: document.querySelector('.col-yoke .card').getBoundingClientRect(), col: document.querySelector('.col-yoke').getBoundingClientRect() };
  });
  check(`${label}: no page scrolling`, m.scroll <= m.vh, `${m.scroll} <= ${m.vh}`);
  check(`${label}: picture, chips and tools fully on screen`, m.pic.bottom <= m.vh && m.tools.bottom <= m.vh - 4 && m.card.bottom <= m.col.bottom + 1 && m.pic.height > 300, `pic ${Math.round(m.pic.width)}x${Math.round(m.pic.height)} tools.bottom ${Math.round(m.tools.bottom)}`);
  check(`${label}: 3D view and dock on screen, side by side with the picture`, m.plane.left >= m.pic.right && m.plane.bottom <= m.vh && m.plane.height >= 250 && m.dock.bottom <= m.vh && m.dock.height >= 60 && m.plane.right <= m.vw, `3D ${Math.round(m.plane.width)}x${Math.round(m.plane.height)} dock ${Math.round(m.dock.height)}`);
}

// ---- 1. the pretend yoke and its picture
await load();
let s = await state();
check('pretend yoke starts with every switch off and the key at OFF', s.magneto === 'OFF' && Object.values(s.switches).every((v) => v === false), JSON.stringify(s.switches));
check('pretend yoke has the real layout check', await page.evaluate(() => demo.pretend.layoutCheck.ok));
check('3D airplane is realistic by default (sim mode, real flash rates)', await page.evaluate(() => demo.view3d.plane.mode === 'sim'));
await layout(1440, 760, '1440x760');
await page.screenshot({ path: `${out}/yoke-1440x760-start.png` });

// ---- 2. switches: click every one; chips light; labels lit in the picture
for (const name of ['ALT', 'BAT', 'BUS1', 'BUS2', 'BCN', 'LAND', 'TAXI', 'NAV', 'STROBE']) await click('switch', name);
s = await state();
check('all nine switches on after one click each', Object.values(s.switches).every((v) => v === true), JSON.stringify(s.switches));
check('switch up buttons held: 13 15 17 ... 29', [13, 15, 17, 19, 21, 23, 25, 27, 29].every((n) => s.buttons.includes(n)) && ![14, 16, 30].some((n) => s.buttons.includes(n)), s.buttons.join(' '));
check('chips 15 lit, 16 dark', await page.evaluate(() => { const c = document.querySelectorAll('#chips .chip'); return c[14].classList.contains('on') && !c[15].classList.contains('on'); }));
let r3 = await render(3);
check('lights on in 3D: nav, beacon, strobe, taxi, landing, panel', ['nav', 'beacon', 'strobe', 'taxi', 'landing', 'panel'].every((k) => r3.lights[k]), JSON.stringify(r3.lights));
check('beacon and strobes blink (real rates)', r3.lights.blink === true);
check('master + avionics: panel and avionics glow', r3.cabin.panel && r3.cabin.avionics, JSON.stringify(r3.cabin));
check('log names the switch buttons', /#15 pressed\s+BAT switch up/.test(await logText()));

// ---- 3. ignition key: START cranks, the engine catches, the key springs back to BOTH
const [kx, ky] = await point('key', 'START');
await page.mouse.move(kx, ky); await page.mouse.down();
await page.waitForTimeout(60);
s = await state();
check('key held at START', s.magneto === 'START' && s.buttons.includes(35));
let p = await tick(4);
check('START with BAT on: starter cranks the propeller', p.rpm > 50 && !p.running, `rpm ${Math.round(p.rpm)}`);
r3 = await render(1, 0.05);
check('3D propeller turning slowly while cranking (no blur disc yet)', r3.rpm > 50 && r3.propDisc < 0.2, `rpm ${Math.round(r3.rpm)} disc ${r3.propDisc}`);
p = await tick(12);
check('engine catches after cranking', p.running);
await page.mouse.up();
s = await state();
check('key springs back to BOTH on release', s.magneto === 'BOTH' && s.buttons.includes(34) && !s.buttons.includes(35));
p = await tick(30);
r3 = await render(2);
check('engine idles at 1000 rpm on BOTH; propeller is a blur disc', Math.round(p.rpm) === 1000 && r3.propDisc > 0.9, `rpm ${p.rpm} disc ${r3.propDisc}`);
await click('key', 'R');
p = await tick(30);
check('R: one magneto, about 50 rpm slower', p.running && Math.abs(p.rpm - 950) < 3, `rpm ${p.rpm}`);
await page.screenshot({ path: `${out}/yoke-1440x760-lights-engine.png` });
await click('key', 'OFF');
p = await tick(80);
check('OFF stops the engine', !p.running && p.rpm < 5, `rpm ${p.rpm}`);

// ---- 4. drag the yoke: roll and pitch, ailerons and elevator
let [yx, yy] = await point('yoke');
await page.mouse.move(yx, yy); await page.mouse.down();
await page.mouse.move(yx + 160, yy, { steps: 6 });
s = await state();
check('drag right: roll right', s.roll > 0.5 && Math.abs(s.pitch) < 0.05, `roll ${s.roll} pitch ${s.pitch}`);
r3 = await render(10, 0.1);
check('3D ailerons follow the roll', r3.controls.aileron > 0.5 && r3.surfaceDeg.aileron > 8, JSON.stringify(r3.surfaceDeg));
await page.screenshot({ path: `${out}/yoke-1440x760-roll.png` });
await page.mouse.move(yx + 160, yy + 120, { steps: 6 });
s = await state();
check('drag down: pull back = pitch up (nose up)', s.pitch > 0.5, `pitch ${s.pitch}`);
r3 = await render(10, 0.1);
check('3D elevator follows the pitch', r3.controls.elevator > 0.5, JSON.stringify(r3.controls));
await page.mouse.up();
s = await state();
check('let go: the yoke centers itself', s.roll === 0 && s.pitch === 0 && s.raw.x === 512);
await page.click('#invertPitch');
[yx, yy] = await point('yoke');
await page.mouse.move(yx, yy); await page.mouse.down(); await page.mouse.move(yx, yy + 120, { steps: 4 });
s = await state();
check('flip pitch: the same pull reads nose down', s.pitch < -0.5, `pitch ${s.pitch}`);
await page.mouse.up();
await page.click('#invertPitch');

// ---- 4b. feel (software only): control loading, smoothing, curve
const holdRoll = async () => { const [x, y] = await point('yoke'); await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 400, y, { steps: 4 }); };
await page.check('#loading');
await page.$eval('#airspeed', (el) => { el.value = '160'; el.dispatchEvent(new Event('input')); });
await holdRoll();
p = await tick(5);
check('control loading at 160 kt: full roll moves the ailerons only 35%', Math.abs(p.surface.aileron - 0.35) < 0.01, `aileron ${p.surface.aileron}`);
await page.mouse.up();
await page.uncheck('#loading');
await page.selectOption('#smoothing', '0.3');
const lag = await page.evaluate(() => { demo.pretendBus.yokes[0].setRaw(511, 511); for (let i = 0; i < 50; i++) demo.tick(0.1); demo.pretendBus.yokes[0].setRaw(1023, 511); demo.tick(0.1); return demo.plane.surface.aileron; });
check('smoothing 0.3 s: the ailerons lag behind the yoke', lag > 0.2 && lag < 0.35, `aileron ${lag}`);
p = await tick(30, 0.1);
check('smoothing: the ailerons catch up', p.surface.aileron > 0.99, `aileron ${p.surface.aileron}`);
await page.evaluate(() => demo.pretendBus.yokes[0].setRaw(511, 511));
await page.selectOption('#smoothing', '0');
await page.selectOption('#expo', '0.6');
await page.evaluate(() => demo.pretendBus.yokes[0].setRaw(511 + 256, 511));
s = await state();
check('curve 60%: half way reads less than half', s.roll > 0.2 && s.roll < 0.35, `roll ${s.roll}`);
await page.evaluate(() => demo.pretendBus.yokes[0].setRaw(1023, 511));
check('curve 60%: the stop still reads full', (await state()).roll === 1);
await page.evaluate(() => demo.pretendBus.yokes[0].setRaw(511, 511));
await page.selectOption('#expo', '0');

// ---- 5. grip: hat, buttons and rockers (held while the mouse is down) land in the log by number
const [hx, hy] = await point('hat', 'left');
await page.mouse.move(hx, hy); await page.mouse.down(); await page.waitForTimeout(40);
check('hat held left', (await state()).hat === 'left');
await page.mouse.up();
check('hat back to center on release', (await state()).hat === 'center');
for (const id of ['TRIGGER', 'LEFT_WHITE', 'RIGHT_WHITE', 'RED', 'LEFT_ROCKER_UP', 'LEFT_ROCKER_DOWN', 'RIGHT_ROCKER_UP', 'RIGHT_ROCKER_DOWN', 'BLACK_TOP_LEFT', 'BLACK_TOP_RIGHT', 'BLACK_BOTTOM_LEFT', 'BLACK_BOTTOM_RIGHT']) await click('button', id, 60);
const lt = await logText();
const grip = Array.from({ length: 12 }, (_, i) => i + 1).filter((n) => new RegExp(`#${n} pressed `).test(lt) && new RegExp(`#${n} released`).test(lt));
check('all 12 grip buttons pressed and released once each, logged by number', grip.length === 12, grip.join(' '));
check('hat logged', /hat left/.test(lt) && /hat center/.test(lt));

// ---- 6. picture pixels: a lit switch label and the lit key position are drawn in the highlight color
const px = await page.evaluate(async () => {
  const { GEOMETRY, toCanvas } = await import('./demo/picture.js');
  const s = GEOMETRY.switches.NAV, [x, y] = toCanvas([s.x, s.y + 6], {});
  const d = document.getElementById('picture').getContext('2d').getImageData(Math.round(x - 20), Math.round(y - 40), 40, 40).data;
  let lit = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 170 && d[i + 2] < 140) lit++;
  return lit;
});
check('NAV label lit in the picture', px > 5, `${px} lit pixels`);
const pix3d = await page.evaluate(() => {
  demo.view3d.render(0.1);
  const gl = demo.view3d.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, d = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
  let bright = 0; const seen = new Set();
  for (let i = 0; i < d.length; i += 4 * 7) { if (d[i] + d[i + 1] + d[i + 2] > 500) bright++; seen.add((d[i] >> 4) * 256 + (d[i + 1] >> 4) * 16 + (d[i + 2] >> 4)); }
  return { bright, colors: seen.size };
});
check('3D view draws the airplane (real pixels, many colors)', pix3d.colors > 40 && pix3d.bright > 50, JSON.stringify(pix3d));

// ---- 7. Copy report
await page.click('#copyReport');
await page.waitForTimeout(200);
const rep = await page.evaluate(() => demo.lastReport);
const clip = await page.evaluate(() => navigator.clipboard.readText().catch(() => ''));
check('Copy report: browser, ids, description, reports, button log', /Browser: /.test(rep) && /vendor 0x294b product 0x1900/.test(rep) && /input report id 0: 80 bits = 10 bytes/.test(rep) && /Last reports/.test(rep) && /#4 pressed\s+red button/.test(rep) && /Button log/.test(rep) && /Feel \(software only\)/.test(rep));
check('Copy report reached the clipboard', clip === rep);
check('Copy report has no serial number line', !/serial/i.test(rep));

// ---- 8. 1280x700
await layout(1280, 700, '1280x700');
await page.screenshot({ path: `${out}/yoke-1280x700.png` });

// ---- 9. ?mock=1: a pretend yoke behind Connect = the real-device path
await page.setViewportSize({ width: 1440, height: 760 });
await load('?mock=1');
await page.click('#connect');
await page.waitForFunction(() => demo.active().id === 'yoke 1' && demo.active().state.raw.x != null);
check('Connect (mock): yoke 1 connected and shown', (await page.textContent('#title')).startsWith('yoke 1'));
await click('switch', 'BAT');
check('mock yoke: picture clicks drive it', (await page.evaluate(() => demo.yokes.yokes[0].state.switches.BAT)) === true);
await page.screenshot({ path: `${out}/yoke-mock-connected.png` });
await page.evaluate(() => demo.bus.yokes[0].unplug());
await page.waitForTimeout(100);
check('unplug: back to the pretend yoke', await page.evaluate(() => demo.active() === demo.pretend));
await page.evaluate(() => demo.bus.yokes[0].plugIn());
await page.waitForFunction(() => demo.active().id === 'yoke 1');
check('plug back in: reopens without a click', true);

// ---- 9b. a device that is not the yoke: refused with a plain message, not opened, not decoded, not forgotten
await load('?mock=1&device=pedals');
await page.click('#connect');
await page.waitForTimeout(200);
check('wrong device: plain message shown', (await page.isVisible('#wrongDevice')) && /This is Rudder pedals \(pretend\) \(294B:1902\), not the yoke\. Pick the yoke\./.test(await page.textContent('#wrongText')));
check('wrong device: not opened, picture stays on the pretend yoke', await page.evaluate(() => !demo.bus.yokes[0].hidDevice.opened && demo.yokes.yokes.length === 0 && demo.active() === demo.pretend));
await page.click('#forgetAll');
await page.waitForTimeout(100);
check('Forget all leaves the other device allowed', await page.evaluate(async () => (await demo.bus.hid.getDevices()).length === 1));

// ---- 9c. calibration: each step moves on by itself after a 0.5 s hold; Back / Skip / Cancel; no Next button
await load();
await page.click('#calibrate');
check('calibration bar replaces the tools row, no Next button', (await page.isVisible('#calBar')) && !(await page.isVisible('#toolsRow')) && !(await page.$('#calBar button:text("Next")')));
const calStep = () => page.evaluate(() => demo.calibration?.state.step ?? 'closed');
const holdRaw = async (x, y, ms = 800) => { await page.evaluate(([x, y]) => demo.pretendBus.yokes[0].setRaw(x, y), [x, y]); await page.waitForTimeout(ms); };
await holdRaw(520, 500);
check('calibration: rest held -> step 2 by itself', (await calStep()) === 'left', await calStep());
await holdRaw(30, 500);
check('calibration: left held -> right', (await calStep()) === 'right');
await page.click('#calBack');
check('calibration: Back', (await calStep()) === 'left');
await holdRaw(25, 500);
await holdRaw(1000, 500);
check('calibration: right held -> push', (await calStep()) === 'push');
await page.click('#calSkip');
await holdRaw(520, 1010);
check('calibration finished by itself and applied', (await calStep()) === 'closed' && await page.evaluate(() => { const c = demo.pretend.calibration; return c.roll.min === 25 && c.roll.max === 1000 && c.roll.center === 520 && c.pitch.max === 1010 && c.pitch.min === 0; }),
  JSON.stringify(await page.evaluate(() => demo.pretend.calibration)));
check('calibration result logged', /calibrated: roll 25\.\.520\.\.1000/.test(await logText()));
await page.click('#calibrate');
await page.evaluate(() => demo.pretendBus.yokes[0].setRaw(800, 511));
await page.waitForTimeout(300);
const hint = await page.evaluate(() => { const c = demo.calibration; return c.update({ x: 800, y: 511 }, performance.now() + 10500).hint; });
check('calibration: 10 s without movement shows a hint', /Nothing has moved for 10 seconds/.test(hint), hint);
await page.click('#calCancel');
check('calibration: Cancel closes it, nothing changed', (await calStep()) === 'closed' && await page.evaluate(() => demo.pretend.calibration.roll.min === 25));

// ---- 10. Gamepad API fallback
await load('?mock=1');
await page.evaluate(() => { const m = demo.bus.yokes[0]; m.setSwitch('NAV', true); m.hat('right'); });
await page.click('#useGamepad');
await page.waitForFunction(() => demo.active().source === 'gamepad');
s = await state();
check('game controller path: switches and hat read', s.switches.NAV === true && s.hat === 'right');
check('game controller path: chips 33-35 crossed out', await page.evaluate(() => [32, 33, 34].every((i) => document.querySelectorAll('#chips .chip')[i].classList.contains('missing'))));

// ---- 11. no WebGL
await load('?flat=1');
check('?flat=1: word list instead of 3D', await page.evaluate(() => document.querySelector('.view3d').classList.contains('flat') && document.querySelector('.dock details').open && document.querySelectorAll('#partsList li').length >= 12));

check('no console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
await browser.close();
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
