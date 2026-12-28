// The demo's yoke picture (demo/picture.js): the panel (switches, key) is fixed on the base; only the yoke turns.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SWITCHES, MAGNETO_POSITIONS } from '../src/index.js';
import { controlPoint, hitTest, PANEL, YOKE, onYokeBody, yokeToCanvas, toPanel } from '../demo/picture.js';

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

test('every control is hit where controlPoint says, at any roll and pitch', () => {
  for (const v of [REST, ...VIEWS]) {
    for (const [kind, name] of panelControls) {
      const hit = hitTest(...controlPoint(kind, name, v), v);
      assert.deepEqual(hit, kind === 'switch' ? { kind, name } : { kind, position: name }, `${kind} ${name} at ${JSON.stringify(v)}`);
    }
    for (const [kind, name] of yokeControls) {
      const hit = hitTest(...controlPoint(kind, name, v), v);
      assert.equal(hit.kind, kind);
      if (kind === 'button') assert.equal(hit.id, name); else assert.equal(hit.direction, name);
    }
    assert.deepEqual(hitTest(...controlPoint('yoke', null, v), v), { kind: 'yoke' });
  }
});

test('the turning yoke never covers a switch or the key; the crossbar runs above the panel', () => {
  assert.ok(YOKE.crossbar.y + YOKE.crossbar.h < PANEL.face.y, 'crossbar above the panel face at rest');
  assert.ok(Math.abs(YOKE.stem.x + YOKE.stem.w / 2) < 1 && Math.abs(YOKE.hub.x) < 1, 'stem and hub on the shaft at x = 0');
  const k = PANEL.key;
  for (let roll = -1; roll <= 1.0001; roll += 0.25) for (const pitch of [-1, 0, 1]) {
    for (let x = -400; x <= 400; x += 4) for (let y = -260; y <= 80; y += 4) {
      if (!onYokeBody(x, y)) continue;
      const [px, py] = toPanel(yokeToCanvas([x, y], { roll, pitch }));
      for (const [name, s] of Object.entries(PANEL.switches)) {
        const inside = Math.abs(px - s.x) <= s.w / 2 + 3 && Math.abs(py - s.y) <= s.h / 2 + 3;
        assert.ok(!inside, `yoke covers ${name} at roll ${roll} pitch ${pitch}`);
      }
      assert.ok(Math.hypot(px - k.x, py - k.y) > 62, `yoke covers the key at roll ${roll} pitch ${pitch}`);
    }
  }
});
