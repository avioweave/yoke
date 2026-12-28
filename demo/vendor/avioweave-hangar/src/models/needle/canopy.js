// canopy.js - Needle's sliding canopy: a fixed windscreen at the front and a sliding glass hood behind it that rolls
// back on two rails along the top of the body (the way many low-wing trainers open). Shapes only; detailed.js and
// low.js build the meshes and needle.js moves the hood (state.canopy 0 shut .. 1 open).
import * as THREE from 'three';
import { CABIN, CANOPY, glassY, topY, canopyEdge, lerp } from './shape.js';

export const CANOPY_FRONT = canopyEdge(-Math.PI / 2).z;   // where the glass meets the skin, front and back
export const CANOPY_REAR = canopyEdge(Math.PI / 2).z;
/** Where the windscreen ends and the sliding hood begins (a frame bow covers the joint). */
export const CANOPY_SPLIT = lerp(CANOPY_FRONT, CANOPY_REAR, 0.3);
/** How far the hood rolls back when fully open, and how much it lifts to clear the body behind the cabin. */
export const CANOPY_SLIDE = { back: 0.62, lift: 0.055, liftEnd: 0.15 };
const ease = (x) => { x = Math.min(1, Math.max(0, x)); return x * x * (3 - 2 * x); };
/**
 * Where the hood is at travel t (0 shut .. 1 open): it lifts straight up off its seal first (5.5 cm, in the first 15 %
 * of the travel, before it moves back at all) and then rolls back, so its rear tip and sills never drag through the skin behind the cabin.
 */
export const hoodOffset = (t) => ({ y: CANOPY_SLIDE.lift * ease(t / CANOPY_SLIDE.liftEnd), z: CANOPY_SLIDE.back * ease((t - CANOPY_SLIDE.liftEnd) / (1 - CANOPY_SLIDE.liftEnd)) });

/** Half width of the glass where it meets the skin at length station z (0 outside the canopy). */
export function canopyHalfWidth(z) {
  if (z <= CANOPY_FRONT || z >= CANOPY_REAR) return 0;
  // search between the center line and where the glass ellipsoid itself ends at this station
  let lo = 0, hi = CANOPY.rx * Math.sqrt(Math.max(0, 1 - ((z - CABIN.zc) / CANOPY.rz) ** 2));
  if (glassY(0, z) <= topY(0, z)) return 0;
  if (glassY(hi * 0.999, z) > topY(hi * 0.999, z)) return hi * 0.999;
  for (let k = 0; k < 28; k++) { const m = (lo + hi) / 2; glassY(m, z) > topY(m, z) ? lo = m : hi = m; }
  return lo;
}

/** A point on the glass: u 0..1 along the length from z0 to z1, v 0..1 across (left edge to right edge). */
export function glassPoint(u, v, z0, z1, lift = 0) {
  const z = lerp(z0, z1, u), w = canopyHalfWidth(z) * 0.999, x = lerp(-w, w, v);
  return new THREE.Vector3(x, Math.max(glassY(x, z), topY(x, z)) + 0.002 + lift, z);
}

/** The glass between z0 and z1 as a grid, faces outward (away from the cabin center). */
export function glassGeometry(z0, z1, nu, nv) {
  const pos = [], uv = [], idx = [];
  // pull the ends in a hair so the grid never samples exactly where the width is zero
  const a = z0 + 1e-4, b = z1 - 1e-4;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const p = glassPoint(i / nu, j / nv, a, b); pos.push(p.x, p.y, p.z); uv.push(i / nu, j / nv); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = j * (nu + 1) + i, q = p + 1, r = p + nu + 1, s = r + 1; idx.push(p, q, r, q, s, r); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  // outward = away from a point low inside the cabin
  const n = g.attributes.normal, mid = Math.floor(nv / 2) * (nu + 1) + Math.floor(nu / 2), c = new THREE.Vector3(0, 1.1, CABIN.zc);
  const pm = new THREE.Vector3(pos[mid * 3], pos[mid * 3 + 1], pos[mid * 3 + 2]);
  if (new THREE.Vector3(n.getX(mid), n.getY(mid), n.getZ(mid)).dot(pm.sub(c)) < 0) {
    for (let k = 0; k < idx.length; k += 3) { const t = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = t; }
    g.setIndex(idx); g.computeVertexNormals();
  }
  return g;
}

/** The arch of the glass across the body at station z (for frame bows), n + 1 points from left to right. */
export const bowPoints = (z, n = 16, lift = 0.006) => Array.from({ length: n + 1 }, (_, i) => glassPoint(0.5, i / n, z - 1e-4, z + 1e-4, lift));

export const RAIL_MIN_X = 0.3;
/** The rails the hood rolls on: [left, right] lists of points along the body top beside the opening. */
export function railPoints(n = 12) {
  // the hood's sills ride the rails only where the glass is still wider than the rail line; the rails stop just
  // past where that point of the sill reaches with the hood fully back
  let a = CANOPY_SPLIT, b = CANOPY_REAR;
  for (let k = 0; k < 30; k++) { const m = (a + b) / 2; canopyHalfWidth(m) >= RAIL_MIN_X ? a = m : b = m; }
  const z0 = CANOPY_SPLIT, z1 = a + CANOPY_SLIDE.back + 0.04, out = [[], []];
  for (let i = 0; i <= n; i++) {
    const z = lerp(z0, z1, i / n), x = Math.max(RAIL_MIN_X, Math.min(0.42, canopyHalfWidth(Math.min(z, CANOPY_REAR - 0.05)) || 0.36));
    for (const [k, side] of [[0, -1], [1, 1]]) out[k].push(new THREE.Vector3(side * x, topY(x, z) + 0.008, z));
  }
  return out;
}
