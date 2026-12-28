// state.js - what Bobbin's update(state, dt) accepts, cleaned up and clamped, and how its controls travel. Pure math:
// no three.js, no page, so it is unit tested on its own.
//
//   state = {
//     brakes:   { left, right } 0 up .. 1 fully pulled (a number pulls both). Pulling one side pulls that side's
//               trailing edge down and the glider banks and turns that way; both = a flare (slower, nose up).
//     speedbar: 0 .. 1  pushing it shortens the front risers: the wing pitches nose down and flies faster
//     rpm:      the paramotor's propeller turns a minute (0 = stopped); above ~500 the blades blur into a disc
//     paramotor: true (default) = the back-mounted motor, propeller and cage are fitted; false = free flight
//     lights:   { nav, strobe }   true / false (small nav lights on the cage, a strobe on top)
//     blink:    true = the strobe flashes at the real rate (Needle's FLASH table)
//     instant:  true = jump straight to the asked positions
//   }
import { clamp, approach } from '../needle/state.js';
export { flashOn, FLASH, MODES, normMode } from '../needle/state.js';

const num = (x, fallback) => (typeof x === 'boolean' ? +x : Number.isFinite(x) ? x : fallback);
const unit = (x, fallback = 0) => clamp(num(x, fallback));

export const RATES = { brakes: 2.5, speedbar: 1.2 };   // fraction of full travel per second (hands are quick)
export const LIMITS = { brakeDrop: 0.55, bankDeg: 12, pitchDeg: 5, flareDeg: 4, maxRpm: 2700 };
export const LIGHT_NAMES = ['nav', 'strobe'];

/** Fill in defaults and clamp everything to its range. Never throws, whatever it is given. */
export function normBobbinState(s = {}) {
  s = s && typeof s === 'object' ? s : {};
  const L = s.lights && typeof s.lights === 'object' ? s.lights : {};
  const b = s.brakes;
  const brakes = typeof b === 'number' || typeof b === 'boolean' ? { left: unit(b), right: unit(b) }
    : { left: unit(b && typeof b === 'object' ? b.left : 0), right: unit(b && typeof b === 'object' ? b.right : 0) };
  return {
    brakes, speedbar: unit(s.speedbar),
    rpm: clamp(num(s.rpm, 0), 0, LIMITS.maxRpm),
    paramotor: s.paramotor === undefined ? true : !!s.paramotor,
    lights: Object.fromEntries(LIGHT_NAMES.map((k) => [k, !!L[k]])),
    blink: !!s.blink, instant: !!s.instant,
  };
}

export const restBobbin = () => ({ left: 0, right: 0, speedbar: 0 });
/** One step of travel toward the normalized state `n`. */
export function stepBobbin(m, n, dt) {
  const go = (from, to, rate) => (n.instant ? to : approach(from, to, rate, dt));
  return { left: go(m.left, n.brakes.left, RATES.brakes), right: go(m.right, n.brakes.right, RATES.brakes), speedbar: go(m.speedbar, n.speedbar, RATES.speedbar) };
}

/**
 * How the whole glider sits from the controls (degrees): bank (+ = right wing down) from the brake difference,
 * pitch (+ = nose up) from a flare minus the speed bar. Demo mode exaggerates bank and pitch 1.5 times.
 */
export function attitude(m, mode = 'sim') {
  const k = mode === 'demo' ? 1.5 : 1;
  const both = Math.min(m.left, m.right);
  return { bank: (m.right - m.left) * LIMITS.bankDeg * k, pitch: (both * LIMITS.flareDeg - m.speedbar * LIMITS.pitchDeg) * k };
}
/** How far (meters) the trailing edge drops at span position s (-1 left tip .. 1 right tip) for a motion record. */
export function brakeDrop(m, s) {
  const side = s < 0 ? m.left : m.right, a = Math.abs(s);
  // brakes pull the outer two thirds of the trailing edge most; the middle hardly moves
  return side * LIMITS.brakeDrop * Math.min(1, Math.max(0, (a - 0.08) / 0.62)) ** 1.2;
}
/** How much the paramotor's propeller blurs into a disc (0 sharp .. 1 all disc). */
export const propBlur = (rpm) => { const x = clamp((rpm - 500) / 900); return x * x * (3 - 2 * x); };
