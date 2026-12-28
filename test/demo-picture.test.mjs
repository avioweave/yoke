// The demo's yoke picture (demo/picture.js): the panel (switches, key) is fixed on the base; only the yoke turns,
// the full 90 degrees each way, and it stays inside the picture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SWITCHES, MAGNETO_POSITIONS } from '../src/index.js';
import { controlPoint, hitTest, YOKE, onYokeBody, yokeToCanvas, toYoke, transformOf, drawPicture, FULL_TURN, YOKE_SIZE, PICTURE_W, PICTURE_H } from '../demo/picture.js';

const VIEWS = [{ roll: -1, pitch: 0 }, { roll: 1, pitch: 0 }, { roll: 0, pitch: -1 }, { roll: 0, pitch: 1 }, { roll: 1, pitch: 1 }, { roll: -1, pitch: -1 }];
const REST = { roll: 0, pitch: 0 };
const panelControls = [...SWITCHES.map((s) => ['switch', s.name]), ...MAGNETO_POSITIONS.map((p) => ['key', p])];
const yokeControls = [['hat', 'center'], ['hat', 'left'], ['button', 'TRIGGER'], ['button', 'RED'], ['button', 'LEFT_WHITE'], ['button', 'BLACK_TOP_LEFT'], ['button', 'LEFT_ROCKER_UP']];

test('switches and key stay put at roll +-1 and pitch +-1; hat and buttons move', () => {
  for (const v of VIEWS) {
    for (const [kind, name] of panelControls) assert.deepEqual(controlPoint(kind, name, v), controlPoint(kind, name, REST), `${kind} ${name} at ${JSON.stringify(v)}`);
    for (const [kind, name] of yokeControls) {
      const [x0, y0] = controlPoint(kind, name, REST), [x, y] = controlPoint(kind, name, v);
      assert.ok(Math.hypot(x - x0, y - y0) > 3, `${kind} ${name} should move at ${JSON.stringify(v)}`);
    }
  }
});

test('every control is hit where controlPoint says, at any roll and pitch (switch and key clicks go through the yoke body)', () => {
  let covered = 0;
  for (const v of [REST, ...VIEWS]) {
    for (const [kind, name] of panelControls) {
      const [px, py] = controlPoint(kind, name, v);
      if (onYokeBody(...toYoke([px, py], v))) covered++;
      assert.deepEqual(hitTest(px, py, v), kind === 'switch' ? { kind, name } : { kind, position: name }, `${kind} ${name} at ${JSON.stringify(v)}`);
    }
    for (const [kind, name] of yokeControls) {
      const hit = hitTest(...controlPoint(kind, name, v), v);
      assert.equal(hit.kind, kind);
      if (kind === 'button') assert.equal(hit.id, name); else assert.equal(hit.direction, name);
    }
    assert.deepEqual(hitTest(...controlPoint('yoke', null, v), v), { kind: 'yoke' });
  }
  assert.ok(covered >= 3, `the yoke (in front) covers some switch or key points somewhere: ${covered}`);
});

test('the yoke turns the real 90 degrees each way and stays inside the picture at every roll and pitch', () => {
  assert.equal(FULL_TURN, Math.PI / 2);
  for (const roll of [-1, -0.5, 0, 0.25, 1]) assert.ok(Math.abs(transformOf({ roll }).angle - (roll * Math.PI) / 2) < 1e-12, `angle at roll ${roll}`);
  // at +90 degrees the left handle points straight up: its corner sits far above the hub, not off to the side
  const h = YOKE.handles[0], hub = yokeToCanvas([0, 0], { roll: 1 }), corner = yokeToCanvas([h.x, h.y], { roll: 1 });
  assert.ok(hub[1] - corner[1] > 150 && Math.abs(corner[0] - hub[0]) < Math.abs(h.y) * YOKE_SIZE + 1, `left handle up at roll +1: ${corner} vs hub ${hub}`);
  // the bar dips below the handles' bottom ends, down to the hub
  assert.ok(YOKE.handles.every((q) => q.y + q.h < YOKE.hub.y - 60) && Math.max(...YOKE.bar.points.map(([, y]) => y)) >= YOKE.hub.y, 'bar runs low, through the hub');
  for (let roll = -1; roll <= 1.0001; roll += 0.05) for (const pitch of [-1, -0.5, 0, 0.5, 1]) {
    for (let x = -330; x <= 330; x += 3) for (let y = -290; y <= 40; y += 3) {
      if (!onYokeBody(x, y)) continue;
      const [px, py] = yokeToCanvas([x, y], { roll, pitch });
      assert.ok(px >= 2 && py >= 2 && px <= PICTURE_W - 2 && py <= PICTURE_H - 2, `yoke point ${x},${y} outside at roll ${roll} pitch ${pitch}: ${px},${py}`);
    }
  }
});

// a 2D context that records every call and property set, so two drawings can be compared without a browser
function recorder() {
  const log = [];
  return new Proxy({}, {
    get: (_, k) => (k === 'log' ? log : (...args) => { log.push([k, ...args.map((v) => (typeof v === 'number' ? +v.toFixed(6) : v))]); }),
    set: (_, k, v) => { log.push(['=' + String(k), v]); return true; },
  });
}
const drawn = (view) => { const g = recorder(); drawPicture(g, { live: true, power: true, magneto: 'BOTH', switches: { BAT: true, NAV: true }, ...view }); return g.log; };
// the yoke layer starts at the save() before its translate / rotate / scale, just ahead of its first lineCap
const yokeStart = (log) => { const i = log.findIndex((e) => e[0] === '=lineCap'); return log.slice(0, i).map((e) => e[0]).lastIndexOf('save'); };
const panelPart = (view) => { const log = drawn(view); return JSON.stringify(log.slice(0, yokeStart(log))); };

test('the panel is drawn exactly the same at every roll and pitch; only the yoke layer changes', () => {
  const rest = panelPart(REST);
  assert.ok(rest.length > 1000, 'the panel draws something');
  for (const v of VIEWS) assert.equal(panelPart(v), rest, `panel drawing at ${JSON.stringify(v)}`);
  const turn = (roll) => { const log = drawn({ roll }); return log.slice(yokeStart(log)).find((e) => e[0] === 'rotate')[1]; };
  assert.equal(turn(-1), +(-Math.PI / 2).toFixed(6));
  assert.equal(turn(1), +(Math.PI / 2).toFixed(6));
});
