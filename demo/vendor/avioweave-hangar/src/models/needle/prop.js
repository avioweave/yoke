// prop.js - the propeller blade as one sculpted mesh: a round shank that grows into a twisted, tapered airfoil with a
// rounded tip. The yellow tip paint is part of the same mesh (vertex colors over the outer 10% of the span), so it
// can never poke out like a separate box. One builder for every level of detail, just fewer points for the lower ones.
//
// Blade frame: the blade points along +Y from the hub center, the chord lies roughly along X (the plane the blade
// turns in), the thickness along Z (forward is -Z). Two blades = this one plus a copy turned 180 degrees about Z.
import * as THREE from 'three';
import { foil, lerp, clamp } from './shape.js';

// root: inside the spinner; shank: the round neck ends (just outside the spinner skin); blend: full airfoil from here
export const PROP = { radius: 0.93, root: 0.07, shank: 0.22, blend: 0.31, tipPaint: 0.9 };
export const BLADE_DARK = 0x23262a, BLADE_TIP = 0xffd640;

/** Blade chord (m) at radius r: widest a little out from the hub, tapering, rounded over the last 8%. */
export function bladeChord(r) {
  const R = PROP.radius, t = clamp((r - PROP.blend) / (R - PROP.blend));
  if (r < PROP.blend) return lerp(0.05, 0.15, smoothstep((r - PROP.shank) / (PROP.blend - PROP.shank)));   // neck
  let c = lerp(0.15, 0.075, t) + 0.025 * Math.sin(Math.PI * clamp(t * 1.6));
  const tip = (r - 0.92 * R) / (0.08 * R);
  if (tip > 0) c *= Math.sqrt(Math.max(0.02, 1 - tip * tip));
  return c;
}
/** Blade angle (radians) at radius r: steep near the hub, flatter at the tip (the twist). */
export const bladeTwist = (r) => lerp(44, 13, clamp((r - PROP.blend) / (PROP.radius - PROP.blend))) * Math.PI / 180;
/** Thickness ratio: thick near the hub, thin at the tip. */
const bladeThick = (r) => (r < PROP.blend ? lerp(0.62, 0.2, smoothstep((r - PROP.shank) / (PROP.blend - PROP.shank)))   // round neck
  : lerp(0.2, 0.08, clamp((r - PROP.blend) / (PROP.radius - PROP.blend))));
function smoothstep(x) { x = clamp(x); return x * x * (3 - 2 * x); }

/**
 * Build one blade. stations = rings along the span, half = points per airfoil surface (ring = 2 * half points).
 * Returns a BufferGeometry with position, normal and color (dark, yellow tip) and a userData.tipStart ring index.
 */
export function bladeGeometry({ stations = 14, half = 8 } = {}) {
  const R = PROP.radius, N = half * 2;
  // radii: root, end of the round shank, blend into the airfoil, then spread out to the tip, with the tip-paint
  // line doubled (one dark ring, one yellow ring at the same place) so the color edge is sharp
  const rs = [PROP.root, PROP.shank, (PROP.shank + PROP.blend) / 2, PROP.blend];
  const outer = Math.max(2, stations - 5);
  for (let i = 1; i <= outer; i++) rs.push(lerp(PROP.blend, R * PROP.tipPaint, i / outer));
  rs.push(R * PROP.tipPaint);                                  // the yellow twin of the last dark ring
  for (let k = 1; k <= Math.max(1, Math.round(stations / 5)); k++) rs.push(lerp(R * PROP.tipPaint, R * 0.995, k / Math.max(1, Math.round(stations / 5))));
  const tipStart = rs.length - 1 - Math.max(1, Math.round(stations / 5));
  const xs = Array.from({ length: half + 1 }, (_, i) => (1 - Math.cos(Math.PI * i / half)) / 2);
  const airfoil = (r) => {
    const c = bladeChord(r), t = bladeThick(r), b = bladeTwist(r), pts = [];
    for (let i = half; i >= 0; i--) pts.push([xs[i], foil(xs[i], t, 0.04)[0]]);
    for (let i = 1; i < half; i++) pts.push([xs[i], foil(xs[i], t, 0.04)[1]]);
    // chord centered on its 30% point, turned by the blade angle: x in the turning plane, z forward-back
    return pts.map(([x, y]) => {
      const cx = (x - 0.3) * c, cy = y * c;
      return [cx * Math.cos(b) - cy * Math.sin(b), -(cx * Math.sin(b) + cy * Math.cos(b))];
    });
  };
    // the neck is the same airfoil drawn very short and very thick (nearly round), so every ring has the same point
  // order and the blade grows out of it smoothly
  const ring = (r) => airfoil(r).map(([x, z]) => new THREE.Vector3(x, r, z));
  const rings = rs.map((r) => ring(r));
  const pos = [], idx = [], col = [];
  const dark = new THREE.Color(BLADE_DARK), tip = new THREE.Color(BLADE_TIP);
  rings.forEach((rg, i) => { const c = i >= tipStart ? tip : dark; for (const p of rg) { pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); } });
  const P = (k) => new THREE.Vector3(pos[k * 3], pos[k * 3 + 1], pos[k * 3 + 2]);
  // add a triangle facing away from `inside` (a point the face must not point toward)
  const tri = (a, b, c, inside) => {
    const pa = P(a), n = P(b).sub(pa).cross(P(c).sub(pa)), ctr = pa.add(P(b)).add(P(c)).divideScalar(3);
    if (n.dot(ctr.sub(inside)) < 0) idx.push(a, c, b); else idx.push(a, b, c);
  };
  for (let i = 0; i < rings.length - 1; i++) {
    if (i === tipStart - 1) continue;                          // dark ring -> its yellow twin: same place, no faces
    const r = (rs[i] + rs[i + 1]) / 2, axis = new THREE.Vector3(0, r, 0);
    for (let j = 0; j < N; j++) {
      const a = i * N + j, b = i * N + (j + 1) % N, c = (i + 1) * N + j, d = (i + 1) * N + (j + 1) % N;
      tri(a, b, c, axis); tri(b, d, c, axis);
    }
  }
  // end caps: root (hidden inside the spinner) and the rounded tip
  const cap = (ri, c, inside) => {
    const base = pos.length / 3, ctr = new THREE.Vector3();
    rings[ri].forEach((p) => ctr.add(p)); ctr.divideScalar(N);
    for (const p of rings[ri]) { pos.push(p.x, p.y, p.z); col.push(c.r, c.g, c.b); }
    pos.push(ctr.x, ctr.y, ctr.z); col.push(c.r, c.g, c.b);
    for (let j = 0; j < N; j++) tri(base + N, base + j, base + (j + 1) % N, inside);
  };
  cap(0, dark, new THREE.Vector3(0, PROP.radius, 0));
  cap(rings.length - 1, tip, new THREE.Vector3(0, 0, 0));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const isTip = new Uint8Array(g.attributes.position.count);
  { const c = g.attributes.color; for (let k = 0; k < c.count; k++) isTip[k] = Math.abs(c.getX(k) - tip.r) < 1e-6 && Math.abs(c.getY(k) - tip.g) < 1e-6 ? 1 : 0; }
  g.userData = { tipStart, rings: rings.length, perRing: N, radii: rs, isTip };
  return g;
}

/** The propeller's heater boots: black rubber over the leading edge of the inboard blade (radius r0..r1). */
export const PROP_BOOT = { r0: PROP.shank + 0.03, r1: PROP.shank + 0.03 + 0.3 * PROP.radius, x: 0.2, lift: 0.0025 };   // the inboard 30 % of the blade, the front 20 % of the chord on both faces
/**
 * One blade's heater boot (same frame as bladeGeometry): a thin shell over the front PROP_BOOT.x of the airfoil,
 * both faces, PROP_BOOT.lift outside the blade.
 */
export function propBootGeometry({ stations = 6, half = 8 } = {}) {
  const rows = [];
  const xs = Array.from({ length: half + 1 }, (_, i) => PROP_BOOT.x * (1 - Math.cos(Math.PI * i / half)) / 2);
  for (let k = 0; k <= stations; k++) {
    const r = lerp(PROP_BOOT.r0, PROP_BOOT.r1, k / stations), c = bladeChord(r), t = bladeThick(r), b = bladeTwist(r), pts = [];
    for (let i = half; i >= 0; i--) pts.push([xs[i], foil(xs[i], t, 0.04)[0]]);
    for (let i = 1; i <= half; i++) pts.push([xs[i], foil(xs[i], t, 0.04)[1]]);
    rows.push(pts.map(([x, y]) => {
      const n = y >= 0 ? 1 : -1, cx = (x - 0.3) * c - PROP_BOOT.lift * (x < 0.01 ? 1 : 0), cy = y * c + n * PROP_BOOT.lift;
      return new THREE.Vector3(cx * Math.cos(b) - cy * Math.sin(b), r, -(cx * Math.sin(b) + cy * Math.cos(b)));
    }));
  }
  const pos = [], idx = [], M = rows[0].length;
  for (const row of rows) for (const p of row) pos.push(p.x, p.y, p.z);
  // wound so the faces look outward (0.6.1: the first version faced inward and only showed as a hairline)
  for (let k = 0; k < rows.length - 1; k++) for (let j = 0; j < M - 1; j++) { const a = k * M + j, b = a + 1, c = a + M, d = c + 1; idx.push(a, b, c, b, d, c); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** Repaint the blade tips (vertex colors flagged as tip) with a 0xRRGGBB color; works on merged blades too. */
export function tintBladeTips(g, hex = BLADE_TIP) {
  const flags = g.userData.isTip; if (!flags) return;
  const c = g.attributes.color, col = new THREE.Color(hex);
  for (let k = 0; k < flags.length; k++) if (flags[k]) c.setXYZ(k, col.r, col.g, col.b);
  c.needsUpdate = true;
}
