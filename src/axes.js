// axes.js - turn the raw axis numbers (0..1023) into -1..+1, with calibration and a dead zone.
// Pure functions, tested with node.
//
// Why calibration: a yoke's sensors rarely read exactly 0 at one stop, 1023 at the other and 511.5 when let go.
// `min`, `center` and `max` are the raw numbers your yoke actually gives at its stops and at rest; the value is
// scaled on each side of center separately, so a yoke that rests at 530 still reads 0 there and still reaches
// -1 and +1 at its stops.
// Why a dead zone: a self-centering yoke never comes back to exactly the same number, so values closer to center
// than `deadzone` (a fraction of the travel, default 0.02 = 2%) read 0, and the rest is stretched so the output
// still runs smoothly from 0 to 1 outside it.
// Why a curve (`expo`, 0..1, default 0): with a curve, small movements near center do less and the ends still reach
// full travel, which makes small corrections easier (feel.js applyExpo).
// Seen on a real yoke: X turned fully left = 0, fully right = 1023; Y pushed in = 0, pulled out = 1023; both rest
// at 511. So the defaults (roll + = right, pitch + = pulled = nose up, center 511) need no flipping.
import { AXIS_MAX } from './protocol.js';
import { applyExpo } from './feel.js';

export const DEFAULT_CALIBRATION = Object.freeze({ min: 0, center: 511, max: AXIS_MAX, deadzone: 0.02, expo: 0, invert: false });

/** Fill in defaults and check a calibration ({ min, center, max, deadzone, expo, invert }). Throws on nonsense. */
export function normCalibration(c = {}) {
  const out = { ...DEFAULT_CALIBRATION, ...c };
  if (c.center === undefined && (c.min !== undefined || c.max !== undefined)) out.center = (out.min + out.max) / 2;
  if (!(out.min < out.center && out.center < out.max)) throw new Error(`calibration needs min < center < max (got ${out.min}, ${out.center}, ${out.max})`);
  if (!(out.deadzone >= 0 && out.deadzone < 1)) throw new Error(`deadzone must be from 0 to just under 1 (got ${out.deadzone})`);
  if (!(out.expo >= 0 && out.expo <= 1)) throw new Error(`expo must be from 0 to 1 (got ${out.expo})`);
  out.invert = !!out.invert;
  return out;
}

/** Raw axis number -> -1..+1 (rounded to 4 places). */
export function normalizeAxis(raw, calibration = DEFAULT_CALIBRATION) {
  const c = calibration === DEFAULT_CALIBRATION ? c0 : normCalibration(calibration);
  let v = raw >= c.center ? (raw - c.center) / (c.max - c.center) : (raw - c.center) / (c.center - c.min);
  v = Math.max(-1, Math.min(1, v));
  const a = Math.abs(v);
  v = a <= c.deadzone ? 0 : Math.sign(v) * (a - c.deadzone) / (1 - c.deadzone);
  v = applyExpo(v, c.expo);
  if (c.invert) v = -v;
  return Math.round(v * 10000) / 10000 || 0;     // `|| 0` turns -0 into 0
}
const c0 = normCalibration();

/**
 * Learn a calibration from raw samples: give it every raw number seen while the user turned the yoke to both
 * stops, plus the raw number at rest. Keeps the dead zone and invert of `base`.
 */
export function calibrationFrom(samples, rest, base = {}) {
  const list = [...samples].filter(Number.isFinite);
  if (!list.length) throw new Error('no samples');
  return normCalibration({ ...base, min: Math.min(...list), max: Math.max(...list), center: rest });
}
