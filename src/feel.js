// feel.js - software-side "feel" for the yoke. Pure functions, tested with node.
//
// The yoke itself has no motor, no brake and no force feedback, and its USB description has no output report, so
// NO software can make it physically harder to turn: its spring is all the resistance there is. What software can
// change is how the yoke's position becomes control-surface movement:
//   - a response curve ("expo"): small movements near center do less, the ends still reach full travel
//     (set per axis in the calibration, `expo`, 0 = straight line .. 1 = strongest curve; see axes.js)
//   - a center dead zone (calibration `deadzone`, axes.js)
//   - smoothing: the surfaces follow the yoke with a short lag, hiding jitter and twitchy hands
//   - control loading: less surface movement (less "authority") the faster the airplane flies, the way real
//     controls get heavier with airspeed, so the same yoke movement does less at high speed

/** Response curve: (1 - expo) * v + expo * v^3, sign kept. expo 0..1. */
export function applyExpo(v, expo = 0) {
  if (!expo) return v;
  const a = Math.abs(v);
  return Math.sign(v) * ((1 - expo) * a + expo * a * a * a);
}

/** Move `current` toward `target` with a time constant of `seconds` (0 = jump straight there). */
export function smoothToward(current, target, dt, seconds = 0) {
  if (!(seconds > 0)) return target;
  return current + (target - current) * (1 - Math.exp(-Math.max(0, dt) / seconds));
}

export const DEFAULT_LOADING = Object.freeze({ lightKt: 40, heavyKt: 160, minFactor: 0.35 });

/**
 * Control loading: the share of full surface travel the yoke commands at an airspeed (knots). 1 up to `lightKt`,
 * falling evenly to `minFactor` at `heavyKt` and above.
 */
export function loadingFactor(airspeedKt, o = {}) {
  const { lightKt, heavyKt, minFactor } = { ...DEFAULT_LOADING, ...o };
  const t = Math.max(0, Math.min(1, (airspeedKt - lightKt) / (heavyKt - lightKt)));
  return 1 - t * (1 - minFactor);
}
