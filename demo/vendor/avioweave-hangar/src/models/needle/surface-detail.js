// surface-detail.js - Needle's close-up surface layer (0.6.3), independent of the paint: panel seams, fasteners,
// access plates, fuel caps, walkways and light wear, as generated maps in the model's own uv spaces, plus the paint
// finish per color slot and a small built-in environment map. Pure JS (no canvas, no assets), so node can test it.
//
//   maps (one set per uv space, shared by every plane and level):
//     fuselage  the fuselage paint uv (shape.js paintUV: u = Z0 -> Z1, v = keel -> top), 2048 x 512
//     surface   the wing / tail / fin picture (shape.js surfaceUV atlas), 2048 x 1024
//   each set = detail (R cavity: 1 = none, < 1 darkens the paint; G roughness offset, 0.5 = the paint's own finish;
//              B metalness: 1 = bare metal) and normal (tangent space, from a height field: recessed seams, raised
//              fastener heads)
//
// Drawn in the shader over whatever paint shows (procedural pattern or mask livery), after the color, so the paint
// follows the panels. The tail number gets the same fuselage maps at its own spot, so seams pass through the letters.
// Levels: high = cavity + normals + roughness / metalness maps; medium = a fainter cavity, flat finish values; low =
// flat finish values only. Off: the shader's branches are skipped and the environment map removed, so the paint is
// exactly the 0.6.2 look (test/browser-surface.mjs compares pixels).
import * as THREE from 'three';
import { Z0, Z1, section, WING, wingChord, wingLE, wingSurfaceY, STAB, ELEV, FIN, RUDDER, clamp } from './shape.js';
import { NOSE_END } from './livery-uv.js';
import { MAIN_PZ, MAIN_WELL, NOSE_WELL } from './wells.js';
import { FINISH_NAMES, normFinish } from './livery.js';

// ------------------------------------------------------------------ finishes
/** Per color slot paint finish: roughness and metalness when surface detail is on. gloss is the default. */
export const FINISHES = Object.freeze({
  gloss: { roughness: 0.24, metalness: 0 },     // a well-kept, waxed light aircraft
  satin: { roughness: 0.45, metalness: 0 },
  matte: { roughness: 0.8, metalness: 0 },
  metallic: { roughness: 0.32, metalness: 0.65 }, // metallic paint (silver, gold): flakes under a clear coat, some diffuse left
});
export { FINISH_NAMES, normFinish };
/** Bare metal and rubber when surface detail is on (material roughness / metalness overrides). */
export const PART_FINISH = Object.freeze({
  metal: { roughness: 0.32, metalness: 1 },     // struts, fork, axles, hubcaps
  rim: { roughness: 0.3, metalness: 1 },        // wheel hubs
  pitot: { roughness: 0.28, metalness: 1 },     // pitot mast, tube and head
  spinner: { roughness: 0.22, metalness: 1 },   // a polished (unpainted) spinner
  rubber: { roughness: 0.92, metalness: 0 },    // tires, de-ice boots, prop boots
  baked: { roughness: 0.4, metalness: 0.05 },   // the low level's vertex-colored parts (mostly painted fairings and spinner at that size)
});

// ------------------------------------------------------------------ the panel layout (meters, documented)
/** Fuselage features: z stations (m), v = keel (0) -> top (1) of the local section. Tests sample these. */
export const PANEL = Object.freeze({
  firewall: NOSE_END,                                     // the cowl's aft edge (firewall seam), full height
  cowlSplit: { v: 0.52, z0: Z0 + 0.06, z1: NOSE_END },    // upper / lower cowl split line
  cowlFasteners: 0.12,                                    // quarter-turn fasteners every 12 cm along split and firewall
  oilDoor: { z0: -3.2, z1: -2.95, v0: 0.7, v1: 0.88 },
  buttLines: [0.35, 1.6, 2.35, 3.3],                      // fuselage skin butt joints, full height (1.6 runs under the tail number)
  lapLine: { v: 0.38, z0: NOSE_END, z1: Z1 - 0.15 },      // the side skin's lap joint
  tailPlate: { z0: 2.8, z1: 3.0, v0: 0.24, v1: 0.4 },     // tail cone inspection plate
  step: { z0: 0.08, z1: 0.3, v0: 0.17, v1: 0.27 },        // step plate below the wing root's trailing edge (rough)
  handle: { z0: 0.45, z1: 0.6, v0: 0.7, v1: 0.77 },       // recessed hand-hold plate
  antennaTop: { z0: 0.8, z1: 1.02, v0: 0.976, v1: 1 },    // antenna base plates (bare metal)
  antennaBelly: { z0: 1.33, z1: 1.47, v0: 0, v1: 0.03 },
  staticPort: { z: 2.6, v: 0.5, r: 0.013 },               // static port (metal ring) on both sides
  rootFairing: { z0: WING.rootLE - 0.05, z1: WING.rootLE + WING.rootChord + 0.05 },   // wing-root fairing edge
  exhaustStain: { z0: -2.76, z1: -1.55, v0: 0.04, v1: 0.26 },
});
/** Wing / tail / fin features: s = span from the center line (m), c = chord fraction (leading 0 -> trailing 1). */
export const WING_PANEL = Object.freeze({
  ribLines: [1.55, 2.65, 3.75],                           // chordwise skin joints, top and bottom, LE -> hinge line
  sparLine: 0.27,                                         // spanwise joint over the main spar (faint)
  rootSeam: WING.root + 0.06,                             // wing-root fairing seam
  fuelCap: { s: 1.95, c: 0.24, r: 0.04 },                 // top only, metal rim, light grime round it
  plates: [{ s: 1.2, c: 0.46 }, { s: 2.25, c: 0.46 }, { s: 3.45, c: 0.42 }],   // underside inspection plates, r 6 cm
  walkway: { s0: WING.root + 0.03, s1: 0.78, c0: 0.22, c1: 0.68 },            // non-slip walkway, top
  stabRib: 0.85, finRib: 0.62,                            // stabilizer / fin chordwise joints (s in m)
});

// ------------------------------------------------------------------ uv of a point in each space
const insetUV = (x) => clamp(x, 0.002, 0.998);
const piece = (z, le, hinge, te, split) => (z < hinge ? split * clamp((z - le) / (hinge - le)) : split + (1 - split) * clamp((z - hinge) / (te - hinge)));
export const fuselageUV = (z, v) => [(z - Z0) / (Z1 - Z0), v];
/** Wing atlas uv for span s, chord fraction c; upper or lower picture (the lower one is mirrored, shape.js). */
export function wingUV(s, c, upper) {
  const u = insetUV(s / WING.span) * 0.5;
  return [upper ? u : 1 - u, insetUV(c) * 0.5];
}
export function stabUV(s, c) {   // c along the whole chord (stab + elevator)
  const z = STAB.le(s) + c * (ELEV.le(s) + ELEV.chord(s) - STAB.le(s)), h = ELEV.le(s);
  return [insetUV(s / STAB.span) * 0.5, 0.5 + insetUV(piece(z, STAB.le(s), h, h + ELEV.chord(s), 0.6)) * 0.5];
}
export function finUV(s, c) {
  const z = FIN.le(s) + c * (RUDDER.le(s) + RUDDER.chord(s) - FIN.le(s)), h = RUDDER.le(s);
  return [0.5 + insetUV(s / FIN.span) * 0.5, 0.5 + insetUV(piece(z, FIN.le(s), h, h + RUDDER.chord(s), 0.64)) * 0.5];
}

// ------------------------------------------------------------------ the raster
const SEAM_W = 0.0045;     // half width of a seam's recess (m); about 2 px on the maps
function field(W, H) {
  const n = W * H;
  return { W, H, h: new Float32Array(n), c: new Float32Array(n).fill(1), r: new Float32Array(n).fill(0.5), m: new Float32Array(n) };
}
const smooth = (e0, e1, x) => { const t = clamp((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };
/**
 * Paint one feature: a signed distance in meters `sd(du, dv)` around (u0, v0) where du, dv are meters from it
 * (mU, mV = meters per unit u and v there), within a box of `ext` meters; `fx(d, i)` writes the pixel.
 */
function stamp(F, u0, v0, mU, mV, ext, fx) {
  const x0 = Math.max(0, Math.floor((u0 - ext / mU) * F.W)), x1 = Math.min(F.W - 1, Math.ceil((u0 + ext / mU) * F.W));
  const y0 = Math.max(0, Math.floor((v0 - ext / mV) * F.H)), y1 = Math.min(F.H - 1, Math.ceil((v0 + ext / mV) * F.H));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) fx(((x + 0.5) / F.W - u0) * mU, ((y + 0.5) / F.H - v0) * mV, y * F.W + x);
}
const seamAt = (F, i, k, depth = 1) => { F.h[i] -= depth * k; F.c[i] *= 1 - 0.2 * depth * k; F.r[i] += 0.1 * k; };
/** A straight seam from (u0, v0) to (u1, v1) (uv), in a frame of mU x mV meters per unit. */
function seam(F, a, b, mU, mV, depth = 1) {
  const ax = a[0] * mU, ay = a[1] * mV, bx = b[0] * mU, by = b[1] * mV, dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
  const cu = (a[0] + b[0]) / 2, cv = (a[1] + b[1]) / 2, ext = Math.hypot(dx, dy) / 2 + SEAM_W * 2;
  stamp(F, cu, cv, mU, mV, ext, (px, py, i) => {
    const X = px + cu * mU, Y = py + cv * mV, t = clamp(((X - ax) * dx + (Y - ay) * dy) / L2), d = Math.hypot(X - ax - t * dx, Y - ay - t * dy);
    if (d < SEAM_W * 1.6) seamAt(F, i, 1 - smooth(SEAM_W * 0.35, SEAM_W * 1.6, d), depth);
  });
}
/** A rounded-rectangle outline seam (access door, plate), centered (u, v), half sizes hx, hy and radius in meters. */
function plate(F, u, v, hx, hy, rad, mU, mV, { fill = null } = {}) {
  stamp(F, u, v, mU, mV, Math.max(hx, hy) + SEAM_W * 2, (px, py, i) => {
    const qx = Math.abs(px) - hx + rad, qy = Math.abs(py) - hy + rad;
    const sd = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rad;
    if (Math.abs(sd) < SEAM_W * 1.6) seamAt(F, i, 1 - smooth(SEAM_W * 0.35, SEAM_W * 1.6, Math.abs(sd)), 0.8);
    if (fill && sd < 0) fill(i, px, py);
  });
}
/** A round seam (inspection plate, fuel cap edge) of radius r. */
function ring(F, u, v, r, mU, mV, depth = 0.8) {
  stamp(F, u, v, mU, mV, r + SEAM_W * 2, (px, py, i) => {
    const d = Math.abs(Math.hypot(px, py) - r);
    if (d < SEAM_W * 1.6) seamAt(F, i, 1 - smooth(SEAM_W * 0.35, SEAM_W * 1.6, d), depth);
  });
}
/** A fastener head: a 6 mm dome, slightly raised, dark at its edge; bare metal when `metal`. */
function fastener(F, u, v, mU, mV, { r = 0.0055, metal = false } = {}) {
  stamp(F, u, v, mU, mV, r * 1.6, (px, py, i) => {
    const d = Math.hypot(px, py);
    if (d > r * 1.5) return;
    const head = 1 - smooth(r * 0.55, r, d), edge = Math.max(0, 1 - Math.abs(d - r) / (r * 0.45));
    F.h[i] += 0.7 * head * Math.sqrt(Math.max(0, 1 - (d / r) ** 2)); F.c[i] *= 1 - 0.16 * edge; F.r[i] += 0.06 * head;
    if (metal) F.m[i] = Math.max(F.m[i], head);
  });
}
/** A soft area: w(px, py) 0..1 within ext meters; darkens by `dark` and roughens by `rough`. */
function soft(F, u, v, mU, mV, ext, w, { dark = 0, rough = 0 } = {}) {
  stamp(F, u, v, mU, mV, ext, (px, py, i) => { const k = w(px, py); if (k <= 0) return; F.c[i] *= 1 - dark * k; F.r[i] += rough * k; });
}
// a cheap deterministic grain (walkway grit, stain mottle): 0..1
const grain = (i) => { let x = (i * 2654435761) >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; x ^= x >>> 13; return (x & 1023) / 1023; };

// ------------------------------------------------------------------ fuselage maps
const FUSE_W = 2048, FUSE_H = 512;
const FUSE_LEN = Z1 - Z0;
const heightAt = (z) => { const q = section(z); return q.top - q.bot; };
/** Height field and the rest for the fuselage (paint uv). Exported for tests. */
export function fuselageField(W = FUSE_W, H = FUSE_H) {
  const F = field(W, H), mU = FUSE_LEN, U = (z) => (z - Z0) / FUSE_LEN;
  const vline = (z, v0 = 0, v1 = 1, depth = 1) => seam(F, [U(z), v0], [U(z), v1], mU, heightAt(z), depth);
  const hline = (v, z0, z1, depth = 1) => { const n = Math.max(1, Math.ceil((z1 - z0) / 0.25)); for (let k = 0; k < n; k++) { const a = z0 + (z1 - z0) * k / n, b = z0 + (z1 - z0) * (k + 1) / n; seam(F, [U(a), v], [U(b), v], mU, heightAt((a + b) / 2), depth); } };
  const P = PANEL;
  // cowl: firewall seam, split line, oil door, quarter-turn fasteners (bare stainless heads)
  vline(P.firewall);
  hline(P.cowlSplit.v, P.cowlSplit.z0, P.cowlSplit.z1);
  for (let z = P.cowlSplit.z0 + 0.06; z < P.cowlSplit.z1 - 0.03; z += P.cowlFasteners) fastener(F, U(z), P.cowlSplit.v + 0.012, mU, heightAt(z), { metal: true });
  for (let v = 0.08; v < 0.97; v += P.cowlFasteners / heightAt(P.firewall)) fastener(F, U(P.firewall - 0.02), v, mU, heightAt(P.firewall), { metal: true });
  { const o = P.oilDoor, zc = (o.z0 + o.z1) / 2, h = heightAt(zc);
    plate(F, U(zc), (o.v0 + o.v1) / 2, (o.z1 - o.z0) / 2, (o.v1 - o.v0) / 2 * h, 0.025, mU, h);
    for (const z of [o.z0 + 0.03, o.z1 - 0.03]) fastener(F, U(z), o.v1 - 0.02, mU, h, { metal: true }); }
  // fuselage skin: butt lines, lap line
  for (const z of P.buttLines) vline(z, 0, 1, 0.8);
  hline(P.lapLine.v, P.lapLine.z0, P.lapLine.z1, 0.7);
  // plates
  for (const [o, opts] of [[P.tailPlate, {}], [P.step, { rough: 0.4 }], [P.handle, { dark: 0.25 }]]) {
    const zc = (o.z0 + o.z1) / 2, h = heightAt(zc);
    plate(F, U(zc), (o.v0 + o.v1) / 2, (o.z1 - o.z0) / 2, (o.v1 - o.v0) / 2 * h, 0.012, mU, h, {
      fill: (i) => { if (opts.rough) F.r[i] += opts.rough * (0.75 + 0.25 * grain(i)); if (opts.dark) F.c[i] *= 1 - opts.dark; },
    });
    if (o === P.tailPlate) for (const [dz, dv] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) fastener(F, U(zc + dz * ((o.z1 - o.z0) / 2 - 0.015)), (o.v0 + o.v1) / 2 + dv * ((o.v1 - o.v0) / 2 - 0.015 / h), mU, h);
  }
  // antenna base plates and the static port: bare metal
  for (const o of [P.antennaTop, P.antennaBelly]) {
    const zc = (o.z0 + o.z1) / 2, h = heightAt(zc);
    plate(F, U(zc), (o.v0 + o.v1) / 2, (o.z1 - o.z0) / 2, Math.max(0.006, (o.v1 - o.v0) / 2 * h), 0.006, mU, h, { fill: (i) => { F.m[i] = 1; F.r[i] = Math.max(F.r[i], 0.55); } });
  }
  { const s = P.staticPort, h = heightAt(s.z);
    stamp(F, U(s.z), s.v, mU, h, s.r * 1.4, (px, py, i) => { const d = Math.hypot(px, py); if (d < s.r) { F.m[i] = 1; F.r[i] = Math.max(F.r[i], 0.52); } if (d < s.r * 0.35) F.c[i] *= 0.55; });
    ring(F, U(s.z), s.v, s.r, mU, h, 0.6); }
  // the wing-root fairing's edge on the fuselage: just above where the wing's upper surface meets the side
  { const r = P.rootFairing, n = 24, pts = [];
    for (let k = 0; k <= n; k++) {
      const z = r.z0 + (r.z1 - r.z0) * k / n, q = section(z), cf = clamp((z - WING.rootLE) / WING.rootChord);
      const y = wingSurfaceY(WING.root, cf, true) + 0.05 * Math.sin(Math.PI * clamp((z - r.z0) / (r.z1 - r.z0)));
      pts.push([U(z), clamp((y - q.bot) / (q.top - q.bot))]);
    }
    for (let k = 0; k < n; k++) seam(F, pts[k], pts[k + 1], mU, heightAt(r.z0 + (r.z1 - r.z0) * (k + 0.5) / n), 0.7); }
  // light wear: exhaust staining behind the cowl's air exit along the lower side, belly grime, grime by the nose gear
  { const e = P.exhaustStain, zc = (e.z0 + e.z1) / 2, h = heightAt(zc), half = (e.z1 - e.z0) / 2;
    soft(F, U(zc), (e.v0 + e.v1) / 2, mU, h, half + 0.05, (px, py) => {
      const along = clamp((px + half) / (2 * half)), across = 1 - Math.min(1, Math.abs(py) / ((e.v1 - e.v0) / 2 * h));
      return along >= 1 ? 0 : (1 - along) ** 1.5 * across * across;
    }, { dark: 0.09, rough: 0.14 }); }
  soft(F, 0.5, 0.0, mU, heightAt(0), FUSE_LEN, (px, py) => Math.max(0, 1 - Math.abs(py) / 0.06), { dark: 0.04, rough: 0.08 });
  { const zc = (NOSE_WELL.za + NOSE_WELL.zb) / 2, h = heightAt(zc), half = (NOSE_WELL.zb - NOSE_WELL.za) / 2 + 0.1;
    soft(F, U(zc), 0.0, mU, h, half, (px, py) => Math.max(0, 1 - Math.abs(px) / half) * Math.max(0, 1 - Math.abs(py) / 0.14), { dark: 0.05, rough: 0.1 }); }
  return F;
}

// ------------------------------------------------------------------ wing / tail / fin maps
const SURF_W = 2048, SURF_H = 1024;
/** Height field and the rest for the wing atlas (surfaceUV layout). Exported for tests. */
export function surfaceField(W = SURF_W, H = SURF_H) {
  const F = field(W, H), WP = WING_PANEL;
  // meters per atlas unit: a region is half the atlas each way
  const mWing = (s) => [2 * WING.span, 2 * wingChord(s)];
  const wseg = (s0, c0, s1, c1, upper, depth = 1) => {
    const n = Math.max(1, Math.ceil(Math.hypot(s1 - s0, (c1 - c0) * wingChord(s0)) / 0.2));
    for (let k = 0; k < n; k++) {
      const a = [s0 + (s1 - s0) * k / n, c0 + (c1 - c0) * k / n], b = [s0 + (s1 - s0) * (k + 1) / n, c0 + (c1 - c0) * (k + 1) / n];
      const [mu, mv] = mWing((a[0] + b[0]) / 2);
      seam(F, wingUV(a[0], a[1], upper), wingUV(b[0], b[1], upper), mu, mv, depth);
    }
  };
  for (const upper of [true, false]) {
    for (const s of WP.ribLines) wseg(s, 0.002, s, 0.74, upper, 0.8);          // to the flap / aileron hinge line
    wseg(WING.root, WP.sparLine, WING.tipStart, WP.sparLine, upper, 0.45);
    wseg(WP.rootSeam, 0.0, WP.rootSeam, 0.998, upper, 0.8);
  }
  // fuel cap (top): a raised cap with a bare metal rim and a little grime round it
  { const f = WP.fuelCap, [u, v] = wingUV(f.s, f.c, true), [mu, mv] = mWing(f.s);
    stamp(F, u, v, mu, mv, f.r * 2.2, (px, py, i) => {
      const d = Math.hypot(px, py);
      if (d < f.r) { F.h[i] += 0.5 * (1 - d / f.r); F.r[i] = Math.max(F.r[i], 0.5); }
      if (d > f.r * 0.72 && d < f.r) F.m[i] = 1;
      if (d >= f.r && d < f.r * 2.2) { const k = 1 - (d - f.r) / (f.r * 1.2); F.c[i] *= 1 - 0.06 * k; F.r[i] += 0.1 * k; }
    });
    ring(F, u, v, f.r, mu, mv, 0.9); }
  // underside inspection plates: a round seam and six screws (painted)
  for (const p of WP.plates) {
    const [u, v] = wingUV(p.s, p.c, false), [mu, mv] = mWing(p.s), r = 0.06;
    ring(F, u, v, r, mu, mv);
    for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; fastener(F, u + Math.cos(a) * (r - 0.012) / mu * (1), v + Math.sin(a) * (r - 0.012) / mv, mu, mv); }
  }
  // non-slip walkway on the wing root (top): rough and a touch darker, with grit
  { const w = WP.walkway, sc = (w.s0 + w.s1) / 2, cc = (w.c0 + w.c1) / 2, [u, v] = wingUV(sc, cc, true), [mu, mv] = mWing(sc);
    const hx = (w.s1 - w.s0) / 2, hy = (w.c1 - w.c0) / 2 * wingChord(sc);
    plate(F, u, v, hx, hy, 0.01, mu, mv, { fill: (i) => { F.r[i] += 0.42 + 0.08 * grain(i); F.c[i] *= 0.95 - 0.03 * grain(i + 7); } }); }
  // grime under the wing round the main wheel well
  { const b = MAIN_WELL.bay, sc = (b.x0 + b.x1) / 2, cc = (MAIN_PZ - wingLE(sc)) / wingChord(sc), [u, v] = wingUV(sc, cc, false), [mu, mv] = mWing(sc);
    soft(F, u, v, mu, mv, 0.5, (px, py) => Math.max(0, 1 - Math.hypot(px / 0.5, py / 0.45)), { dark: 0.05, rough: 0.12 }); }
  // stabilizer and fin: a chordwise joint each, and a small plate on the stabilizer
  { const s = WP.stabRib, n = 6;
    for (let k = 0; k < n; k++) { const a = stabUV(s, 0.6 * k / n), b = stabUV(s, 0.6 * (k + 1) / n); seam(F, a, b, 2 * STAB.span, 2 * STAB.chord(s), 0.8); }
    const [u, v] = stabUV(0.35, 0.3); ring(F, u, v, 0.035, 2 * STAB.span, 2 * STAB.chord(0.35)); }
  { const s = WP.finRib, n = 6;
    for (let k = 0; k < n; k++) { const a = finUV(s, 0.6 * k / n), b = finUV(s, 0.6 * (k + 1) / n); seam(F, a, b, 2 * FIN.span, 2 * FIN.chord(s), 0.8); } }
  return F;
}

// ------------------------------------------------------------------ textures
/** Pack a field into the two textures: detail (R cavity, G roughness offset, B metal) and the normal map. */
export function packField(F, { normalScale = 1.4 } = {}) {
  const { W, H } = F, n = W * H, d = new Uint8Array(n * 4), nm = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    d[i * 4] = Math.round(clamp(F.c[i]) * 255); d[i * 4 + 1] = Math.round(clamp(F.r[i]) * 255); d[i * 4 + 2] = Math.round(clamp(F.m[i]) * 255); d[i * 4 + 3] = 255;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, hx = F.h[y * W + Math.min(W - 1, x + 1)] - F.h[y * W + Math.max(0, x - 1)], hy = F.h[Math.min(H - 1, y + 1) * W + x] - F.h[Math.max(0, y - 1) * W + x];
    const nx = -hx * normalScale * 0.5, ny = -hy * normalScale * 0.5, l = Math.hypot(nx, ny, 1);
    nm[i * 4] = Math.round((nx / l * 0.5 + 0.5) * 255); nm[i * 4 + 1] = Math.round((ny / l * 0.5 + 0.5) * 255); nm[i * 4 + 2] = Math.round((1 / l * 0.5 + 0.5) * 255); nm[i * 4 + 3] = 255;
  }
  const mk = (data) => {
    const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
    Object.assign(t, { colorSpace: THREE.NoColorSpace, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, flipY: false });
    t.needsUpdate = true; return t;
  };
  return { detail: mk(d), normal: mk(nm), W, H, data: d };
}
let cache = null;
/** The shared map sets { fuselage, surface } (made once). */
export function detailMaps() {
  if (!cache) cache = { fuselage: packField(fuselageField()), surface: packField(surfaceField()) };
  return cache;
}
/** Read a texel of a packed set at uv: { cavity, roughness (offset 0..1, 0.5 = paint), metal } (tests). */
export function texel(set, u, v) {
  const x = Math.min(set.W - 1, Math.max(0, Math.floor(u * set.W))), y = Math.min(set.H - 1, Math.max(0, Math.floor(v * set.H))), i = (y * set.W + x) * 4;
  return { cavity: set.data[i] / 255, roughness: set.data[i + 1] / 255, metal: set.data[i + 2] / 255 };
}

let env = null;
/**
 * A small neutral studio for reflections, drawn in code (no HDRI file, nothing to license): an equirectangular
 * 256 x 128 picture with a soft grey sky, a darker floor, a bright horizon band and two soft boxes for highlights.
 */
export function environmentTexture() {
  if (env) return env;
  const W = 256, H = 128, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI, lon = ((x + 0.5) / W) * Math.PI * 2;
    // a dim hangar-like room (so the reflections don't brighten the paint overall) with two bright soft boxes for
    // the highlights and a faint horizon
    let c = lat > 0 ? 0.2 + 0.1 * Math.sin(lat) : 0.1 + 0.03 * Math.cos(lat);
    c += 0.06 * Math.exp(-(((lat - 0.02) / 0.07) ** 2));
    for (const [lo, la, s, k] of [[0.9, 0.75, 0.22, 1.5], [3.9, 0.55, 0.3, 0.9]]) {
      const dl = Math.atan2(Math.sin(lon - lo), Math.cos(lon - lo)), dd = Math.hypot(dl * Math.cos(la), lat - la);
      c += k * Math.exp(-((dd / s) ** 4));
    }
    const i = (y * W + x) * 4, v = Math.round(clamp(c / 1.6) * 255);
    d[i] = v; d[i + 1] = Math.round(v * 0.99); d[i + 2] = Math.min(255, Math.round(v * 1.03)); d[i + 3] = 255;
  }
  env = new THREE.DataTexture(d, W, H, THREE.RGBAFormat);
  Object.assign(env, { colorSpace: THREE.SRGBColorSpace, mapping: THREE.EquirectangularReflectionMapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, flipY: true });
  env.needsUpdate = true;
  return env;
}
export const ENV_INTENSITY = 0.5;

// ------------------------------------------------------------------ shader
const oneTex = (() => { let t = null; return () => { if (!t) { t = new THREE.DataTexture(new Uint8Array([0, 0, 255, 255]), 1, 1); t.needsUpdate = true; } return t; }; })();
/** Uniforms for one material family on one level. set = detailMaps().fuselage | .surface | null. */
export function detailUniforms(set, { cavity = 1, maps = true, normals = true, shared } = {}) {
  return {
    detailOn: shared.detailOn, finishRough: shared.finishRough, finishMetal: shared.finishMetal, finishCoat: shared.finishCoat,
    detailMap: { value: set?.detail || oneTex() }, detailNormalMap: { value: set?.normal || oneTex() },
    detailSlots: { value: oneTex() },
    detailCavity: { value: set ? cavity : 0 }, detailMaps: { value: set && maps ? 1 : 0 }, detailNormals: { value: set && normals ? 1 : 0 },
    detailNormalScale: { value: 1 },
  };
}
/** The uniforms every material of one plane shares: on / off and the finish per slot (primary, accent, base). */
export function sharedDetail() {
  return { detailOn: { value: 0 }, finishRough: { value: new THREE.Vector3(0.24, 0.24, 0.24) }, finishMetal: { value: new THREE.Vector3() }, finishCoat: { value: new THREE.Vector3(1, 1, 1) } };
}
/** Clear coat per finish (high level only, MeshPhysicalMaterial): gloss and metallic paint have one, matte none. */
export const FINISH_COAT = Object.freeze({ gloss: 1, satin: 0.35, matte: 0, metallic: 1 });
export const CLEARCOAT = Object.freeze({ clearcoat: 0.6, clearcoatRoughness: 0.06 });
/** Put the finish of a livery into the shared uniforms (vector order: primary, accent, base, as the masks). */
export function setFinishUniforms(shared, finish) {
  const f = normFinish(finish);
  shared.finishRough.value.set(FINISHES[f.primary].roughness, FINISHES[f.accent].roughness, FINISHES[f.base].roughness);
  shared.finishMetal.value.set(FINISHES[f.primary].metalness, FINISHES[f.accent].metalness, FINISHES[f.base].metalness);
  shared.finishCoat?.value.set(FINISH_COAT[f.primary], FINISH_COAT[f.accent], FINISH_COAT[f.base]);
}
/**
 * Teach a MeshStandardMaterial the detail layer. Add it AFTER addLiveryShader. `livery`: the material also paints
 * from mask liveries (then the finish follows the mask's slots). Meshes need a `detailUv` attribute.
 */
export function addDetailShader(material, U, { livery = false } = {}) {
  if (material.userData.detailShader) return material;
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 detailUv;\nvarying vec2 vDetailUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvDetailUv = detailUv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <roughnessmap_pars_fragment>', `#include <roughnessmap_pars_fragment>
uniform float detailOn, detailCavity, detailMaps, detailNormals, detailNormalScale;
uniform sampler2D detailMap, detailNormalMap, detailSlots;
uniform vec3 finishRough, finishMetal, finishCoat;
varying vec2 vDetailUv;
vec3 detailWeights() {
  vec3 w = texture2D(detailSlots, vDetailUv).rgb;${livery ? `
  if (liveryOn > 0.5) w = texture2D(liveryMask, vLiveryUv).rgb;` : ''}
  return w / max(w.r + w.g + w.b, 1e-4);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
  vec4 dTex = texture2D(detailMap, vDetailUv);
  if (detailOn > 0.5) diffuseColor.rgb *= mix(1.0, dTex.r, detailCavity);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
  if (detailOn > 0.5) {
    vec3 dw = detailWeights();
    roughnessFactor = clamp(dot(dw, finishRough) + detailMaps * (dTex.g - 0.5), 0.04, 1.0);
    metalnessFactor = clamp(max(dot(dw, finishMetal), detailMaps * dTex.b), 0.0, 1.0);
  }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  if (detailOn > 0.5) material.clearcoat *= dot(detailWeights(), finishCoat);
#endif`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
  if (detailOn > 0.5 && detailNormals > 0.5) {
    vec3 mapN = texture2D(detailNormalMap, vDetailUv).xyz * 2.0 - 1.0; mapN.xy *= detailNormalScale;
    vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 st0 = dFdx(vDetailUv), st1 = dFdy(vDetailUv);
    vec3 q1perp = cross(q1, normal), q0perp = cross(normal, q0);
    vec3 T = q1perp * st0.x + q0perp * st1.x, B = q1perp * st0.y + q0perp * st1.y;
    float det = max(dot(T, T), dot(B, B)), sc = det == 0.0 ? 0.0 : inversesqrt(det);
    normal = normalize(mat3(T * sc, B * sc, normal) * mapN);
  }`);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|detail';
  material.userData.detailShader = true;
  material.needsUpdate = true;
  return material;
}
/** Give a geometry its detailUv: a copy of `uv` (or zeros). */
export function ensureDetailUv(g) {
  if (g.attributes.detailUv) return g;
  const uv = g.attributes.uv;
  g.setAttribute('detailUv', uv ? uv.clone() : new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}

const slotTex = {};
/** A 1 x 1 slot picture: the finish of one color slot for a part painted in a single color. */
export function slotTexture(slot) {
  if (!slotTex[slot]) {
    const c = { primary: [255, 0, 0], accent: [0, 255, 0], base: [0, 0, 255] }[slot] || [0, 0, 255];
    const t = new THREE.DataTexture(new Uint8Array([...c, 255]), 1, 1); t.needsUpdate = true; slotTex[slot] = t;
  }
  return slotTex[slot];
}
/**
 * The level's on / off switch for everything outside the shader: bare metal and rubber values, a polished spinner,
 * the environment map on every standard material. Off restores the materials exactly.
 */
export function surfaceDetailSwitch(group, { metal = [], rubber = [], baked = [], spinner = null, coat = [] } = {}) {
  const saved = new Map();
  // clear coat (high level): a MeshPhysicalMaterial twin of each painted material, with the same shader hooks,
  // swapped in while detail is on and synced from the original every time (paint changes go to the original)
  const twins = new Map(coat.filter(Boolean).map((m) => [m, null]));
  const twinOf = (m) => {
    let t = twins.get(m);
    if (!t) { t = new THREE.MeshPhysicalMaterial(); twins.set(m, t); }
    THREE.MeshStandardMaterial.prototype.copy.call(t, m);
    t.defines = { STANDARD: '', PHYSICAL: '' };
    t.onBeforeCompile = m.onBeforeCompile; t.customProgramCacheKey = m.customProgramCacheKey; t.userData = m.userData;
    t.clearcoat = CLEARCOAT.clearcoat; t.clearcoatRoughness = CLEARCOAT.clearcoatRoughness; t.needsUpdate = true;
    return t;
  };
  const swap = (toTwin) => group.traverse((o) => {
    if (!o.isMesh) return;
    if (toTwin && twins.has(o.material)) o.material = twinOf(o.material);
    else if (!toTwin) for (const [m, t] of twins) if (t && o.material === t) o.material = m;
  });
  const keep = (m) => { if (!saved.has(m)) saved.set(m, { roughness: m.roughness, metalness: m.metalness, envMap: m.envMap, envMapIntensity: m.envMapIntensity }); };
  let on = false, spinMetal = false;
  const mats = () => { const set = new Set(); group.traverse((o) => { if (!o.isMesh) return; for (const m of [].concat(o.material)) if (m?.isMeshStandardMaterial) set.add(m); }); return set; };
  function apply() {
    swap(false);
    for (const m of mats()) {
      keep(m);
      const o = saved.get(m), want = on ? environmentTexture() : o.envMap;
      if (m.envMap !== want) { m.envMap = want; m.needsUpdate = true; }
      m.envMapIntensity = on ? ENV_INTENSITY : o.envMapIntensity;
    }
    const set = (list, f) => { for (const m of list) { if (!m) continue; keep(m); const o = saved.get(m); m.roughness = on ? f.roughness : o.roughness; m.metalness = on ? f.metalness : o.metalness; } };
    set(metal, PART_FINISH.metal); set(rubber, PART_FINISH.rubber); set(baked, PART_FINISH.baked);
    if (spinner && spinBase) {
      // the spinner's own values come from setLivery each time (painted or polished): only a polished one changes
      const f = on && spinMetal ? PART_FINISH.spinner : spinBase;
      spinner.roughness = f.roughness; spinner.metalness = f.metalness;
    }
    if (on && twins.size) swap(true);
  }
  let spinBase = null;
  return {
    set(v) { on = !!v; apply(); return on; },
    /** Call right after setLivery set the spinner's values: polished (true) or painted. */
    spinnerMetal(v) { spinMetal = !!v; if (spinner) spinBase = { roughness: spinner.roughness, metalness: spinner.metalness }; apply(); },
    /** Paint changed (maps, colors): refresh the clear-coat twins. */
    refresh() { if (on) apply(); },
    get on() { return on; },
  };
}
