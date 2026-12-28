// airplane.js - a tiny pretend airplane for the demo, so the yoke has something to fly. Pure logic, no browser: the
// yoke only reports positions; THIS file decides what they mean. Simplified on purpose:
//   - Turning the yoke moves the ailerons (the hinged panels at the wingtips), pushing / pulling it moves the
//     elevator (the hinged panel on the tail). The airplane sits in a hangar, so nothing actually flies.
//   - MASTER BAT connects the battery: the panel lights come on and everything electric can work. MASTER ALT lets
//     the running engine's alternator charge the battery.
//   - AVIONICS BUS1 / BUS2 power the radios and navigation displays (they need the battery too): bus 1 the upper
//     radios, bus 2 the lower radios and the autopilot.
//   - The five light switches need the battery. The beacon and strobes flash at their real rates.
//   - The ignition key: START (with the battery on) turns the starter motor; the engine catches after about a
//     second and keeps running when the key springs back to BOTH. R or L runs it on one magneto, a little slower
//     (pilots check this before every flight). OFF stops it. A running engine does not need the battery: magnetos
//     make their own spark, so the engine keeps running with the master off, like a real one.
// The yoke has no throttle, so the engine just idles.
// Feel (software only; the yoke has no motor, so nothing here makes it physically harder to turn): the control
// surfaces follow the yoke through optional smoothing, and with control loading on, a pretend airspeed scales how
// far they move (less authority at higher speed, as real controls get heavier). The response curve and dead zone
// are part of the yoke's calibration (the library), so they are already in roll / pitch.
import { SWITCHES, smoothToward, loadingFactor } from '../src/index.js';

export const IDLE_RPM = 1000;          // idle on both magnetos
export const ONE_MAG_DROP = 50;        // rpm lost running on one magneto
export const CRANK_RPM = 180;          // the starter turns the propeller slowly
export const CATCH_SECONDS = 1.2;      // cranking time before the engine fires

export function createAirplane() {
  return {
    roll: 0, pitch: 0,
    surface: { aileron: 0, elevator: 0 },   // where the ailerons and elevator are told to go, -1..1
    feel: { smoothing: 0, loading: false }, // smoothing time constant in seconds; control loading on / off
    airspeed: 0,                            // pretend airspeed in knots, for control loading
    switches: Object.fromEntries(SWITCHES.map((s) => [s.name, false])),
    magneto: 'OFF',
    running: false, cranking: 0, rpm: 0,
    battery: 100,                      // percent charge
    time: 0,
  };
}

export const hasPower = (a) => !!a.switches.BAT && a.battery > 0;
/** Which avionics bus has power: bus 1 = the upper radios, bus 2 = the lower radios and the autopilot. */
export const busesOf = (a) => ({ bus1: hasPower(a) && !!a.switches.BUS1, bus2: hasPower(a) && !!a.switches.BUS2 });
export const avionicsOn = (a) => { const b = busesOf(a); return b.bus1 || b.bus2; };
/** Plain words for the status row: what has power, by bus. */
export function avionicsText(a) {
  const b = busesOf(a);
  if (!b.bus1 && !b.bus2) return 'avionics off';
  return `avionics ${[b.bus1 && 'bus 1 (upper radios)', b.bus2 && 'bus 2 (lower radios, autopilot)'].filter(Boolean).join(' + ')}`;
}
export const charging = (a) => hasPower(a) && !!a.switches.ALT && a.running;
export const starterTurning = (a) => a.magneto === 'START' && hasPower(a) && !a.running;

/** Copy the yoke's state (Yoke.state) onto the airplane; unknown switches (null) keep their last value. */
export function fromYoke(a, s) {
  a.roll = s.roll ?? 0;
  a.pitch = s.pitch ?? 0;
  for (const k of Object.keys(a.switches)) if (s.switches?.[k] === true || s.switches?.[k] === false) a.switches[k] = s.switches[k];
  if (s.magneto) a.magneto = s.magneto;
}

/** Advance the pretend airplane by dt seconds. */
export const authority = (a) => (a.feel.loading ? loadingFactor(a.airspeed) : 1);

export function step(a, dt) {
  a.time += dt;
  const k = authority(a);
  a.surface.aileron = smoothToward(a.surface.aileron, a.roll * k, dt, a.feel.smoothing);
  a.surface.elevator = smoothToward(a.surface.elevator, a.pitch * k, dt, a.feel.smoothing);
  if (a.magneto === 'OFF') a.running = false;
  if (starterTurning(a)) {
    a.cranking += dt;
    if (a.cranking >= CATCH_SECONDS) { a.running = true; a.cranking = 0; }
  } else a.cranking = 0;
  const target = a.running ? IDLE_RPM - (a.magneto === 'R' || a.magneto === 'L' ? ONE_MAG_DROP : 0) : starterTurning(a) ? CRANK_RPM : 0;
  a.rpm += (target - a.rpm) * Math.min(1, dt * (target > a.rpm ? 3 : 1.2));
  if (Math.abs(target - a.rpm) < 1) a.rpm = target;
  if (charging(a)) a.battery = Math.min(100, a.battery + dt * 0.5);
  else if (hasPower(a)) a.battery = Math.max(0, a.battery - dt * (starterTurning(a) ? 0.4 : 0.01));
}

/** Outside and cabin lights: each light switch needs the battery; the panel lights come on with it. */
export function lightsOf(a) {
  const p = hasPower(a), s = a.switches;
  return { panel: p, nav: p && s.NAV, beacon: p && s.BCN, strobe: p && s.STROBE, taxi: p && s.TAXI, landing: p && s.LAND };
}

/** The state the 3D airplane (AvioWeave Hangar's Needle, plane.update()) takes. */
export function sceneState(a) {
  return {
    controls: { aileron: a.surface.aileron, elevator: a.surface.elevator, rudder: 0 },
    rpm: a.rpm,
    lights: lightsOf(a),
    blink: true,                       // beacon and strobes flash at their real rates
    avionics: avionicsOn(a),
    // per bus, for hangar models that light each stack on its own (older ones read only `avionics`)
    avionicsBus1: busesOf(a).bus1,
    avionicsBus2: busesOf(a).bus2,
    gear: { nose: 1, left: 1, right: 1 },
  };
}

const onOff = (v) => (v ? 'on' : 'off');
const pct = (v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`;

/** [name, state, what it means] for each part, for the word list (and browsers without 3D). */
export function partItems(a) {
  const L = lightsOf(a);
  return [
    ['Ailerons', `${pct(a.roll)} (${a.roll > 0.02 ? 'roll right: right aileron up, left down' : a.roll < -0.02 ? 'roll left: left aileron up, right down' : 'level'})`, 'Turn the yoke. The panels at the back of the wingtips move opposite ways and tip the wings.'],
    ['Elevator', `${pct(a.pitch)} (${a.pitch > 0.02 ? 'nose up: elevator up' : a.pitch < -0.02 ? 'nose down: elevator down' : 'neutral'})`, 'Pull the yoke back for nose up, push it for nose down. The hinged panel on the tail moves.'],
    ['Control feel', `${a.feel.loading ? `loading on: ${Math.round(authority(a) * 100)}% authority at ${a.airspeed} kt` : 'loading off: full authority'}${a.feel.smoothing ? `, smoothing ${a.feel.smoothing} s` : ''}`, 'Software only: the surfaces move less at higher pretend airspeed and can follow the yoke with a short lag. The yoke itself feels the same; it has no motor.'],
    ['Engine', a.running ? `running, ${Math.round(a.rpm)} rpm` : starterTurning(a) ? 'cranking (starter)' : a.rpm > 5 ? 'stopping' : 'stopped', 'Ignition key: START with BAT on cranks it; it keeps running on BOTH, R or L; OFF stops it.'],
    ['Magnetos', a.magneto, 'Two separate spark systems (left and right). R and L test each one alone; the engine runs a little slower.'],
    ['Battery', `${onOff(hasPower(a))}, ${Math.round(a.battery)}%`, 'MASTER BAT. Panel lights, avionics, outside lights and the starter need it.'],
    ['Alternator', charging(a) ? 'charging' : 'not charging', 'MASTER ALT, with the engine running.'],
    ['Avionics', avionicsOn(a) ? `on (${[a.switches.BUS1 && 'bus 1', a.switches.BUS2 && 'bus 2'].filter(Boolean).join(', ')})` : 'off', 'AVIONICS with BAT on: BUS1 powers the upper radios, BUS2 the lower radios and the autopilot; their displays glow in the cabin.'],
    ['Panel lights', onOff(L.panel), 'Come on with the battery.'],
    ['Beacon', onOff(L.beacon), 'BCN: red flashing light on top of the tail fin.'],
    ['Landing light', onOff(L.landing), 'LAND: narrow bright beam far ahead.'],
    ['Taxi light', onOff(L.taxi), 'TAXI: wide beam just ahead of the nose wheel.'],
    ['Nav lights', onOff(L.nav), 'NAV: red left wingtip, green right wingtip, white tail.'],
    ['Strobes', onOff(L.strobe), 'STROBE: white flashes on the wingtips and tail.'],
  ];
}
