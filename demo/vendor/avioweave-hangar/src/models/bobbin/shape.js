// shape.js - Bobbin's outline in numbers: the arched ram-air canopy (span arc, planform, airfoil, cells), where the
// suspension lines attach, the risers and the pilot's hang points. Meters; flying toward -Z, up +Y, right +X; the
// floor is y = 0 (the glider is shown flying, its lowest part about half a meter up).
import * as THREE from 'three';
import { CELLS } from './paint.js';

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;

// the canopy: an elliptical arc across the span (s = -1 left tip .. 1 right tip), an elliptical planform
export const ARC = { A: 5.0, B: 6.6, y0: 1.8, theta: 70 * Math.PI / 180 };
export const PLAN = { c0: 2.65, taper: 0.86, le0: -0.95, sweep: 0.55 };
export const FOIL = { t0: 0.16, t1: 0.12, camber: 0.035, lower: 0.55 };
export const HANG = { x: 0.22, y: 1.5, z: 0 };            // the two carabiners
export const RISER = { len: 0.5, gap: 0.12 };             // risers from the carabiners up to the lines
export const ROWS = { A: 0.1, B: 0.32, C: 0.56, D: 0.8 }; // line attachment rows (chord fractions, lower surface)
export const MOUTH = 0.065;                               // cell openings: the front of the lower surface

export const chord = (s) => PLAN.c0 * Math.sqrt(Math.max(0.02, 1 - PLAN.taper * s * s));
export const leadingEdgeZ = (s) => PLAN.le0 + PLAN.sweep * s * s;
export const thickness = (s) => lerp(FOIL.t0, FOIL.t1, Math.abs(s));
/** The arc point (the chord line's height) at span position s, and the outward direction there. */
export function arc(s) {
  const th = s * ARC.theta;
  const p = new THREE.Vector3(ARC.A * Math.sin(th), ARC.y0 + ARC.B * Math.cos(th), 0);
  const up = new THREE.Vector3(Math.sin(th) / ARC.A, Math.cos(th) / ARC.B, 0).normalize();   // the ellipse's normal
  return { p, up };
}
/** The airfoil at chord fraction x: height of the upper or lower surface, as a fraction of the chord. */
export function foilY(x, t, upper) {
  x = clamp(x);
  const yt = 5 * t * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const yc = FOIL.camber * 4 * x * (1 - x);
  return upper ? yc + yt : yc - FOIL.lower * yt;
}
/** The loop parameter v (0 upper trailing edge .. 0.5 leading edge .. 1 lower trailing edge) -> { x, upper }. */
export function loopAt(v) {
  return v < 0.5 ? { x: (1 + Math.cos(Math.PI * 2 * v)) / 2, upper: true } : { x: (1 - Math.cos(Math.PI * (2 * v - 1))) / 2, upper: false };
}
/** Which cell a span position is in (0 .. CELLS-1) and how far across it (0..1). */
export function cellAt(s) {
  const k = (clamp(s, -1, 1) + 1) / 2 * CELLS, i = Math.min(CELLS - 1, Math.floor(k));
  return { cell: i, f: k - i };
}
/**
 * A point on the canopy skin: span s, chord fraction x, upper or lower surface. drop = how far the trailing edge is
 * pulled down there (brakes, meters); bulge = how much the cloth puffs out between the ribs (0 = flat, 1 = full).
 */
export function canopyPoint(s, x, upper, { drop = 0, bulge = 1 } = {}) {
  const { p, up } = arc(s), c = chord(s), t = thickness(s);
  const { f } = cellAt(s);
  // between two ribs the inflated cloth bows outward (upper) and a little downward (lower), least at the trailing edge
  const puff = bulge * Math.sin(Math.PI * f) * (1 - 0.7 * x) * c * (upper ? 0.022 : -0.01);
  // brakes: the back of the wing bends down (along the local outward direction)
  const bend = drop * Math.max(0, (x - 0.55) / 0.45) ** 1.6;
  const h = foilY(x, t, upper) * c + puff - bend;
  return new THREE.Vector3(p.x + up.x * h, p.y + up.y * h, leadingEdgeZ(s) + x * c);
}
/** Rib positions (span s of each rib, CELLS + 1 of them). */
export const ribs = () => Array.from({ length: CELLS + 1 }, (_, i) => -1 + 2 * i / CELLS);

/** Where the risers end and the lines begin, per side: { a: front riser top, r: rear riser top, hang: carabiner }. */
export function riserTops(side, speedbar = 0) {
  const hang = new THREE.Vector3(side * HANG.x, HANG.y, HANG.z);
  // the speed bar pulls the front risers down (shorter), up to 12 cm
  const a = new THREE.Vector3(side * (HANG.x + 0.03), HANG.y + RISER.len - 0.12 * speedbar, HANG.z - RISER.gap / 2);
  const r = new THREE.Vector3(side * (HANG.x + 0.03), HANG.y + RISER.len, HANG.z + RISER.gap / 2);
  return { hang, a, r };
}
