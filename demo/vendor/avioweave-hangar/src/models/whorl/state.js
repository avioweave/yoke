// state.js - what Whorl's update(state, dt) accepts, cleaned up and clamped, how its moving parts travel, rotor
// speeds and the searchlight's aim. Pure math: no three.js, no page, so it is unit tested on its own.
//
//   state = {
//     rotor:    0 stopped .. 1 = 100 % rotor speed (main rotor ROTOR.mainRpm, tail rotor ROTOR.tailRpm). The blades
//               turn at exactly that rate; a number above 1 is held at 1. `rotorRpm` (main rotor turns a minute) works too.
//     lights:   { nav, beacon, strobe, landing, searchlight, panel }   true / false
//     blink:    true = beacon and strobes flash at real rates (the same FLASH table as Needle); false = steady
//     avionics: true = the panel displays glow
//     searchlight: { pan: -1 .. 1 (left .. right, SEARCHLIGHT.panDeg each way), tilt: 0 straight ahead .. 1 straight down }
//     doors:    { left, right }  the sliding cabin doors, 0 shut .. 1 slid back (a number opens both)
//     pilotDoors: { left, right } the hinged front doors, 0 shut .. 1 open (a number opens both)
//     controls: { aileron, elevator, rudder } -1 .. 1: cyclic tilts the rotor disc (+ = roll right / nose up),
//               pedals change the tail rotor blades' pitch (+ = nose right)
//     cabinBright: scales the cabin lights (e.g. 2 in daylight), default 1
//     instant:  true = jump straight to the asked positions
//   }
import { clamp, approach, avionicsBuses } from '../needle/state.js';
export { flashOn, FLASH, flashesPerMinute, MODES, normMode, DEMO_SWING } from '../needle/state.js';

const num = (x, fallback) => (typeof x === 'boolean' ? +x : Number.isFinite(x) ? x : fallback);
const unit = (x, fallback = 0) => clamp(num(x, fallback));
const signed = (x) => clamp(num(x, 0), -1, 1);

/** Main rotor 100 % = 395 rpm (a light single-engine helicopter); the tail rotor turns 6 times as fast. */
export const ROTOR = { mainRpm: 395, tailRatio: 6, get tailRpm() { return this.mainRpm * this.tailRatio; },
  blades: 3, tailBlades: 2, radius: 5.0, tailRadius: 0.8,
  // blades droop when stopped and cone upward as they speed up (lift against centrifugal force)
  droopDeg: -2.5, coneDeg: 3.5,
  // cyclic: full stick changes each main blade's pitch by about cyclicPitchDeg once a turn, and the disc (tip-path
  // plane) tilts only a few degrees (tiltDeg); pedals: tail rotor blade pitch. Show systems tilts the disc
  // DEMO_TILT times as far, so the effect is easy to see, and says so.
  tiltDeg: 3, cyclicPitchDeg: 10, pedalDeg: 14 };
export const DEMO_TILT = 2;
export const SEARCHLIGHT = { panDeg: 120, tiltDeg: 90, rate: 0.5 };   // rate: fraction of the travel per second
export const RATES = { doors: 0.8, pilotDoors: 1.2, controls: 3 };
export const LIGHT_NAMES = ['nav', 'beacon', 'strobe', 'landing', 'searchlight', 'panel'];
export const DEFAULT_SEARCHLIGHT = { pan: 0, tilt: 0.35 };

function pair(x) {
  if (typeof x === 'number' || typeof x === 'boolean') return { left: unit(x), right: unit(x) };
  const d = x && typeof x === 'object' ? x : {};
  return { left: unit(d.left ?? d.both), right: unit(d.right ?? d.both) };
}

/** Fill in defaults and clamp everything to its range. Never throws, whatever it is given. */
export function normWhorlState(s = {}) {
  s = s && typeof s === 'object' ? s : {};
  const L = s.lights && typeof s.lights === 'object' ? s.lights : {};
  const c = s.controls && typeof s.controls === 'object' ? s.controls : {};
  const sl = s.searchlight && typeof s.searchlight === 'object' ? s.searchlight : {};
  const rotor = Number.isFinite(s.rotorRpm) && !Number.isFinite(s.rotor) ? s.rotorRpm / ROTOR.mainRpm : s.rotor;
  return {
    rotor: unit(rotor),
    lights: Object.fromEntries(LIGHT_NAMES.map((k) => [k, !!L[k]])),
    blink: !!s.blink, ...avionicsBuses(s),
    searchlight: { pan: signed(sl.pan ?? DEFAULT_SEARCHLIGHT.pan), tilt: unit(sl.tilt, DEFAULT_SEARCHLIGHT.tilt) },
    doors: pair(s.doors), pilotDoors: pair(s.pilotDoors),
    controls: { aileron: signed(c.aileron), elevator: signed(c.elevator), rudder: signed(c.rudder) },
    cabinBright: Math.max(0, num(s.cabinBright, 1)),
    instant: !!s.instant,
  };
}

/** Where the moving parts are now: a fresh motion record, at rest (doors shut, searchlight at its default aim). */
export const restWhorl = () => ({ doorLeft: 0, doorRight: 0, pilotLeft: 0, pilotRight: 0, aileron: 0, elevator: 0, rudder: 0, pan: DEFAULT_SEARCHLIGHT.pan, tilt: DEFAULT_SEARCHLIGHT.tilt });

/** One step of travel toward the normalized state `n`. Returns a new motion record. */
export function stepWhorl(m, n, dt) {
  const go = (from, to, rate) => (n.instant ? to : approach(from, to, rate, dt));
  return {
    doorLeft: go(m.doorLeft, n.doors.left, RATES.doors), doorRight: go(m.doorRight, n.doors.right, RATES.doors),
    pilotLeft: go(m.pilotLeft, n.pilotDoors.left, RATES.pilotDoors), pilotRight: go(m.pilotRight, n.pilotDoors.right, RATES.pilotDoors),
    aileron: go(m.aileron, n.controls.aileron, RATES.controls), elevator: go(m.elevator, n.controls.elevator, RATES.controls),
    rudder: go(m.rudder, n.controls.rudder, RATES.controls),
    // the searchlight slews: SEARCHLIGHT.rate of its full travel each second (pan covers -1..1, so twice the distance)
    pan: go(m.pan, n.searchlight.pan, SEARCHLIGHT.rate * 2), tilt: go(m.tilt, n.searchlight.tilt, SEARCHLIGHT.rate),
  };
}

/** Rotor speeds in turns a minute for a rotor value 0..1. */
export const rotorRpm = (rotor) => ({ main: unit(rotor) * ROTOR.mainRpm, tail: unit(rotor) * ROTOR.tailRpm });
/** How far the blades bend up (degrees) at a rotor speed: droop at rest, coned at speed. */
export const coning = (rotor) => ROTOR.droopDeg + (ROTOR.coneDeg - ROTOR.droopDeg) * Math.min(1, unit(rotor) / 0.8) ** 2;
/** The rotor disc's tilt in degrees from the cyclic (motion record); demo mode tilts it DEMO_SWING times further. */
export function discTilt(m, mode = 'sim') {
  const k = mode === 'demo' ? DEMO_TILT : 1;
  return { roll: m.aileron * ROTOR.tiltDeg * k, pitch: m.elevator * ROTOR.tiltDeg * k, pedal: m.rudder * ROTOR.pedalDeg * k };
}
/** Each main blade's cyclic pitch amplitude in degrees from the stick: { lon (fore-aft), lat (sideways) }. */
export function bladeCyclic(m) {
  return { lon: m.elevator * ROTOR.cyclicPitchDeg, lat: m.aileron * ROTOR.cyclicPitchDeg };
}
/** Searchlight angles in degrees: pan (+ = right), tilt below the horizon (+ = down). */
export const searchlightAngles = (m) => ({ pan: m.pan * SEARCHLIGHT.panDeg, tilt: m.tilt * SEARCHLIGHT.tiltDeg });
/** How much the spinning blades blur into a disc (0 = sharp blades .. 1 = all disc) at a rotor speed. */
export const rotorBlur = (rotor, start = 0.25, full = 0.75) => { const x = clamp((unit(rotor) - start) / (full - start)); return x * x * (3 - 2 * x); };
