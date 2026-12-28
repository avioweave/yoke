// The demo's pretend airplane (demo/airplane.js): what the yoke's switches, key and axes do to it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createAirplane, fromYoke, step, sceneState, lightsOf, partItems, avionicsOn, busesOf, avionicsText, IDLE_RPM, ONE_MAG_DROP } from '../demo/airplane.js';

const run = (a, seconds, dt = 0.05) => { for (let t = 0; t < seconds; t += dt) step(a, dt); };
const yokeState = (o = {}) => ({ roll: 0, pitch: 0, magneto: 'OFF', switches: { ALT: false, BAT: false, BUS1: false, BUS2: false, BCN: false, LAND: false, TAXI: false, NAV: false, STROBE: false }, ...o });

test('ailerons and elevator follow roll and pitch', () => {
  const a = createAirplane();
  fromYoke(a, yokeState({ roll: 0.5, pitch: -1 }));
  step(a, 0.1);
  assert.deepEqual(sceneState(a).controls, { aileron: 0.5, elevator: -1, rudder: 0 });
});

test('everything electric needs BAT; unknown switches keep their last value', () => {
  const a = createAirplane();
  fromYoke(a, yokeState({ switches: { ...yokeState().switches, NAV: true, BCN: true, BUS1: true } }));
  assert.equal(lightsOf(a).nav, false);
  assert.equal(avionicsOn(a), false);
  fromYoke(a, yokeState({ switches: { ...yokeState().switches, NAV: true, BCN: true, BUS1: true, BAT: true } }));
  assert.deepEqual(lightsOf(a), { panel: true, nav: true, beacon: true, strobe: false, taxi: false, landing: false });
  assert.equal(avionicsOn(a), true);
  fromYoke(a, yokeState({ switches: { NAV: null, BAT: true } }));
  assert.equal(a.switches.NAV, true, 'null = unknown, keeps the last value');
  assert.equal(sceneState(a).blink, true);
});

test('key: START cranks (with BAT), catches, idles on BOTH, one magneto is slower, OFF stops', () => {
  const a = createAirplane();
  fromYoke(a, yokeState({ magneto: 'START' }));
  run(a, 2);
  assert.equal(a.running, false, 'no battery, no starter');
  a.switches.BAT = true;
  run(a, 0.5);
  assert.ok(a.rpm > 50 && !a.running, 'cranking');
  run(a, 1);
  assert.equal(a.running, true);
  a.magneto = 'BOTH'; run(a, 8);
  assert.ok(Math.abs(a.rpm - IDLE_RPM) < 1);
  a.switches.BAT = false; run(a, 2);
  assert.equal(a.running, true, 'magnetos need no battery');
  a.magneto = 'L'; run(a, 8);
  assert.ok(Math.abs(a.rpm - (IDLE_RPM - ONE_MAG_DROP)) < 2);
  a.magneto = 'OFF'; run(a, 10);
  assert.equal(a.running, false);
  assert.ok(a.rpm < 1);
});

test('feel: control loading scales the surfaces, smoothing lags them', () => {
  const a = createAirplane();
  a.feel.loading = true; a.airspeed = 160;
  fromYoke(a, yokeState({ roll: 1 }));
  step(a, 0.1);
  assert.equal(Math.round(a.surface.aileron * 100), 35);
  a.feel = { loading: false, smoothing: 0.3 }; a.surface.aileron = 0;
  step(a, 0.1);
  assert.ok(a.surface.aileron > 0.2 && a.surface.aileron < 0.35);
  assert.ok(partItems(a).length >= 13);
});

test('avionics by bus: bus 1 = upper radios, bus 2 = lower radios and autopilot; both need BAT', () => {
  const a = createAirplane(), sw = (o) => fromYoke(a, yokeState({ switches: { ...yokeState().switches, ...o } }));
  const pick = () => { const s = sceneState(a); return [s.avionics, s.avionicsBus1, s.avionicsBus2]; };
  sw({ BUS1: true, BUS2: true });
  assert.deepEqual(pick(), [false, false, false], 'no battery, no avionics');
  assert.equal(avionicsText(a), 'avionics off');
  sw({ BAT: true, BUS1: true });
  assert.deepEqual(pick(), [true, true, false]);
  assert.deepEqual(busesOf(a), { bus1: true, bus2: false });
  assert.equal(avionicsText(a), 'avionics bus 1 (upper radios)');
  sw({ BAT: true, BUS2: true });
  assert.deepEqual(pick(), [true, false, true]);
  assert.equal(avionicsText(a), 'avionics bus 2 (lower radios, autopilot)');
  sw({ BAT: true, BUS1: true, BUS2: true });
  assert.deepEqual(pick(), [true, true, true]);
  assert.match(avionicsText(a), /bus 1 \(upper radios\) \+ bus 2 \(lower radios, autopilot\)/);
});
