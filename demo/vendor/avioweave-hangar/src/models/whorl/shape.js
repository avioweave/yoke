// shape.js - Whorl's outline in numbers: the body's cross-sections from the nose to the end of the tail boom, the
// window and door outlines (in paint space), skids, tail surfaces and where the rotors sit. Meters; nose toward -Z,
// up +Y, right +X, the skids on the ground at y = 0.
import * as THREE from 'three';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

// [z, half width, bottom y, top y, superellipse exponent]
export const STATIONS = [
  [-2.53, 0.04, 0.98, 1.08, 2.0],
  [-2.49, 0.22, 0.84, 1.24, 2.0],
  [-2.42, 0.38, 0.73, 1.38, 2.2],
  [-2.2, 0.58, 0.62, 1.62, 2.4],
  [-1.8, 0.7, 0.57, 1.84, 2.6],
  [-1.2, 0.75, 0.55, 1.95, 2.8],
  [-0.4, 0.76, 0.55, 1.98, 2.8],
  [0.45, 0.73, 0.58, 1.96, 2.8],
  // 0.6.2: the cabin's full section reaches farther back, so the sliding doors roll back over it on their rails
  [1.1, 0.68, 0.63, 1.9, 2.7],
  [1.7, 0.38, 1.02, 1.76, 2.4],
  [2.3, 0.19, 1.28, 1.63, 2.1],
  [4.5, 0.15, 1.34, 1.6, 2.0],
  [6.0, 0.115, 1.38, 1.58, 2.0],
  [6.3, 0.05, 1.42, 1.54, 2.0],
];
export const Z0 = STATIONS[0][0], Z1 = STATIONS[STATIONS.length - 1][0];

// Catmull-Rom through the stations, per field (monotone enough with these numbers)
function interp(z, k) {
  const S = STATIONS, n = S.length;
  if (z <= S[0][0]) return S[0][k];
  if (z >= S[n - 1][0]) return S[n - 1][k];
  let i = 0; while (S[i + 1][0] < z) i++;
  const p0 = S[Math.max(0, i - 1)], p1 = S[i], p2 = S[i + 1], p3 = S[Math.min(n - 1, i + 2)];
  const t = (z - p1[0]) / (p2[0] - p1[0]);
  // tangents scaled to the uneven spacing
  const m1 = (p2[k] - p0[k]) / (p2[0] - p0[0]) * (p2[0] - p1[0]), m2 = (p3[k] - p1[k]) / (p3[0] - p1[0]) * (p2[0] - p1[0]);
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[k] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[k] + (t3 - t2) * m2;
}
/** The cross-section at length station z: { hw, bot, top, exp }. */
export function section(z) {
  return { hw: Math.max(0.02, interp(z, 1)), bot: interp(z, 2), top: interp(z, 3), exp: interp(z, 4) };
}
/** A point on the body skin at station z, angle theta (0 = right side, PI/2 = top), pushed out by `grow`. */
export function bodyPoint(z, theta, grow = 0) {
  const q = section(z), c = Math.cos(theta), s = Math.sin(theta), e = 2 / q.exp;
  const yc = (q.top + q.bot) / 2, hh = (q.top - q.bot) / 2;
  return new THREE.Vector3(Math.sign(c) * Math.pow(Math.abs(c), e) * (q.hw + grow), yc + Math.sign(s) * Math.pow(Math.abs(s), e) * (hh + grow), z);
}
/** Paint uv of a body point: u along the length, v up the local cross-section (Needle's layout). */
export const paintU = (z) => (z - Z0) / (Z1 - Z0);
export function paintV(y, z) { const q = section(z); return clamp((y - q.bot) / (q.top - q.bot)); }

// ---- windows and doors, in paint space (u along the length, v up the section); both sides alike
const U = paintU;
export const WINDSCREEN = { u0: U(-2.48), u1: U(-1.22), v0: 0.5 };            // the big curved front glass (top and front)
export const CHIN = { u0: U(-2.4), u1: U(-1.75), v0: 0.1, v1: 0.42 };          // the chin windows by the pilots' feet
export const PILOT_DOOR = { z0: -1.15, z1: -0.32, v0: 0.1, v1: 0.93, win: { v0: 0.47, v1: 0.88, inset: 0.06 } };
export const CABIN_DOOR = { z0: -0.24, z1: 0.62, v0: 0.12, v1: 0.9, win: { v0: 0.48, v1: 0.84, inset: 0.08 } };
// the sliding door: it steps out (out.from -> out.to, meters off the skin) over the first `step` of its travel, then
// rolls back `back` meters on rails that follow the skin, staying the same small distance off it all the way
export const DOOR_SLIDE = { back: 0.62, step: 0.15, out: { from: 0.012, to: 0.03 } };
/** The cabin, inside the body: from behind the nose to the bulkhead behind the rear bench, above the floor. */
export const CABIN_ZONE = { z0: -2.3, z1: 0.75, floor: 0.68 };
export const PILOT_SWING = 72;                         // degrees the hinged front doors open

/** The openings as outlines in paint space: { windows, doors, doorWindows }, each a list of [[u, v], ...]. */
export function openings() {
  const rect = (u0, u1, v0, v1) => [[u0, v0], [u1, v0], [u1, v1], [u0, v1]];
  // the windscreen: everything above a lower edge that rises toward the back, leaving a body frame before the doors
  const ws = [[WINDSCREEN.u0 - 0.02, WINDSCREEN.v0], [WINDSCREEN.u1, WINDSCREEN.v0 + 0.16], [WINDSCREEN.u1, 1.05], [WINDSCREEN.u0 - 0.02, 1.05]];
  const door = (D) => rect(U(D.z0), U(D.z1), D.v0, D.v1);
  const win = (D) => { const a = U(D.z0), b = U(D.z1), du = (b - a) * D.win.inset; return rect(a + du, b - du, D.win.v0, D.win.v1); };
  return { windows: [ws, rect(CHIN.u0, CHIN.u1, CHIN.v0, CHIN.v1)], doors: [door(PILOT_DOOR), door(CABIN_DOOR)], doorWindows: [win(PILOT_DOOR), win(CABIN_DOOR)] };
}
function inside(poly, x, y) {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) r = !r;
  }
  return r;
}
/** Is (u, v) on the body (not a window or door opening)? `doors` = count the door openings as cut too. */
export function solidAt(u, v, doors = true) {
  const O = openings();
  return ![...O.windows, ...(doors ? O.doors : [])].some((p) => inside(p, u, v));
}
/** Is (u, v) a door's window? */
export const doorWindowAt = (u, v) => openings().doorWindows.some((p) => inside(p, u, v));

// ---- engine cowling (the hump on the roof), mast and rotors
export const COWL = { z0: -0.75, z1: 1.55, hw: 0.44, y0: 1.86, top: 2.3 };
export const MAST = { z: -0.05, y0: 2.2, y1: 2.66, r: 0.075 };
export const HUB = new THREE.Vector3(0, 2.68, MAST.z);
// the rotor head: a hub on the mast, a blade grip per blade (the blade's root bolts into it) and the swashplate
// below on the mast, with a pitch link up to each grip's pitch horn
export const ROTOR_HEAD = { hubR: 0.17, hubH: 0.13, hinge: 0.18, gripIn: 0.08, gripOut: 0.5, gripR: 0.048, bladeRoot: 0.45, rootChord: 0.085, chord: 0.27,
  swashY: -0.22, swashR: 0.15, sleeveR: MAST.r + 0.012, hornX: 0.26, hornZ: 0.09 };
export const TAIL_HEAD = { hubR: 0.055, hubL: 0.09, bladeRoot: 0.035, rootChord: 0.06, chord: 0.12 };
export const TAIL_ROTOR = new THREE.Vector3(-0.24, 1.86, 6.02);   // on the left of the fin, axis across the body

// ---- tail surfaces
export const STAB = { z: 4.55, y: 1.47, half: 1.12, chord: 0.46, t: 0.07 };
export const ENDPLATE = { h: 0.3, chord: 0.28 };
export const FIN = { z0: 5.55, z1: 6.32, y0: 1.5, top: 2.42, sweep: 0.55, bottom: 0.98 };

// ---- skids
export const SKID = { x: 1.05, r: 0.04, z0: -1.5, z1: 1.45, toe: 0.3, cross: [-0.95, 0.72] };
export const GROUND_Y = 0;
