// wells.js - where Needle's retracted gear lives: the main wheel wells in the wing undersides (a wheel bay plus a
// slot for the leg) and the nose well in the lower nose. Pure numbers and tests of points, shared by the builder
// (skin cut-outs, well walls, doors) and the geometry tests.
import { wingLE, wingChord, wingY, wingSurfaceY, section, clamp } from './shape.js';

export const MAIN_S = 1.85, MAIN_LEG = 0.79, MAIN_X = 0.5;   // MAIN_X 0.47: mains far enough aft for a 15+ degree tip-back angle   // (0.79: 23+ cm propeller tip clearance)   // main gear pivot span, leg length, pivot chord fraction
export const MAIN_PZ = wingLE(MAIN_S) + MAIN_X * wingChord(MAIN_S);
/** Main wells (per side, |x|): the wheel bay under the folded wheel and the slot the leg lies in. */
export const MAIN_WELL = {
  bay: { x0: 0.8, x1: 1.4, za: MAIN_PZ - 0.37, zb: MAIN_PZ + 0.37 },
  slot: { x0: 1.36, x1: 1.9, za: MAIN_PZ - 0.085, zb: MAIN_PZ + 0.085 },
};
/** The nose well: a box in the lower nose (|x| < hx, za..zb), roof at y. */
// wheel fairings: nose (meters; cover = polar extent x pi, small enough to fold into the well) and mains (x in meters,
// y and z times the wheel radius)
export const NOSE_FAIRING = { x: 0.075, y: 0.235, z: 0.23, dz: 0, cover: 0.25 };
export const MAIN_FAIRING = { x: 0.082, y: 1.15, z: 1.38, cover: 0.68 };
export const NOSE_Z = -3.28;   // the nose gear's pivot (well from 20 cm ahead of it to where the folded wheel ends)
export const NOSE_WELL = { hx: 0.13, za: NOSE_Z - 0.2, zb: NOSE_Z + 1.1, roof: 1.42, cut: 0.95 };
export const WELL_ROOF_GAP = 0.01;   // the main well's roof sits this far under the upper skin

const inRect = (r, s, z) => s >= r.x0 && s <= r.x1 && z >= r.za && z <= r.zb;
/** Is (x, z) over a main well (either side)? */
export const overMainWell = (x, z) => inRect(MAIN_WELL.bay, Math.abs(x), z) || inRect(MAIN_WELL.slot, Math.abs(x), z);
/** The main well's floor (the lower skin) and roof at span s and station z. */
export function mainWellSpan(s, z) {
  const cx = clamp((z - wingLE(s)) / wingChord(s));
  return { lo: wingSurfaceY(s, cx, false), hi: wingSurfaceY(s, cx, true) - WELL_ROOF_GAP };
}
/** Is a point inside a main well's volume (between the lower skin and the roof, over the bay or the slot)? */
export function insideMainWell(x, y, z, tol = 0.002) {
  if (!overMainWell(x, z)) return false;
  const { lo, hi } = mainWellSpan(Math.abs(x), z);
  return y >= lo - tol && y <= hi + tol;
}
/** Is a point inside the nose well (the lower skin up to the roof)? */
export function insideNoseWell(x, y, z, tol = 0.002) {
  return Math.abs(x) <= NOSE_WELL.hx + tol && z >= NOSE_WELL.za - tol && z <= NOSE_WELL.zb + tol && y >= section(z).bot - tol && y <= NOSE_WELL.roof + tol;
}
/** The wing's chord plane height at |x| (the lower-skin cut only takes skin below it). */
export const wingPlaneY = (x) => wingY(Math.abs(x));
