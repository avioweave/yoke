// livery-uv.js - Needle's UV islands for AeroWeave mask liveries (src/common/livery-design.js), in SOURCE coordinates:
//   wing   both wings, top and bottom (and flaps, ailerons): u = root (at the fuselage side) -> tip, v = leading -> trailing
//   wing   both stabilizers (and the elevator, trim tab): the same, root at the fuselage
//   fin    fin and rudder, both sides: u = leading -> trailing edge, v = tip -> root
//   nose   the cowling sides, from behind the spinner to the cowl's aft edge: u = forward -> aft, v = roof -> keel
//   body   the fuselage aft of the cowl: u = forward -> aft, v = roof -> keel (a side projection, so the roof and
//          belly carry the design's top and bottom rows: "extend neighboring UVs")
// Each triangle is given to one island (by its middle) and gets its own corners (the geometry is made non-indexed),
// so a seam - nose to body, stabilizer to fin, the wingtip cap's top to bottom - never blends two islands.
import * as THREE from 'three';
import { Z0, Z1, section, clamp, WING, wingChord, wingLE, wingY, STAB, ELEV, FIN, RUDDER } from './shape.js';
import { atlasUV, LIVERY_SURFACES, LIVERY_ASSETS } from '../../common/livery-design.js';
import { surfaceMatrix, invertMatrix, composeMatrix, applyMatrix, isIdentity } from '../../common/livery-catalog.js';

export const NOSE_END = -2.735;                       // the cowling's aft edge (the nose and body islands meet here)
// the nose island's u runs along the cowl's surface, not straight along z: the nose bowl curves in to the spinner, so
// measured along z its forward-facing part would get only the asset's first few columns (one smeared column seen
// from the front). u = arc length along the side profile (z, half width) from the lip, 0 .. 1 at NOSE_END, where the
// body island's u = 0 starts, so the two meet without a seam.
const NOSE_ARC = (() => {
  const n = 400, zs = [], s = [0];
  for (let i = 0; i <= n; i++) zs.push(Z0 + (NOSE_END - Z0) * i / n);
  for (let i = 1; i <= n; i++) { const a = section(zs[i - 1]), b = section(zs[i]); s.push(s[i - 1] + Math.hypot(zs[i] - zs[i - 1], b.hw - a.hw, ((b.top - b.bot) - (a.top - a.bot)) / 2)); }
  return { zs, s, total: s[n] };
})();
/** The nose island's u (0 at the lip, 1 at NOSE_END) for a station z. */
export function noseU(z) {
  const { zs, s, total } = NOSE_ARC, n = zs.length - 1, t = clamp((z - Z0) / (NOSE_END - Z0)) * n, i = Math.min(n - 1, Math.floor(t)), f = t - i;
  return (s[i] + (s[i + 1] - s[i]) * f) / total;
}
const WING_ROOT_X = section(-1.0).hw;                 // the fuselage side at the wing: the wing island's root
const STAB_ROOT_X = section(3.15).hw;

/** Which island a triangle belongs to, from its middle (airplane coordinates). kind = 'skin' | 'surface'. */
export function islandOf(kind, x, y, z) {
  if (kind === 'skin') return z < NOSE_END ? 'nose' : 'body';
  if (z > 2.5 && Math.abs(x) < 0.16 && y > FIN.y - 0.03) return 'fin';
  if (z > 2.5) return 'stab';
  return 'wing';
}
/** Source (asset, u, v) of a point on an island. */
export function islandUV(island, x, y, z) {
  const q = (zz) => section(zz), vside = (zz) => { const s = q(zz); return clamp((s.top - y) / (s.top - s.bot)); };
  switch (island) {
    case 'nose': return ['nose', noseU(z), vside(z)];
    case 'body': return ['body', clamp((z - NOSE_END) / (Z1 - NOSE_END)), vside(z)];
    case 'wing': {
      const s = Math.abs(x);
      return ['wing', clamp((s - WING_ROOT_X) / (WING.span - WING_ROOT_X)), clamp((z - wingLE(s)) / wingChord(s))];
    }
    case 'stab': {
      const s = clamp(Math.abs(x) - STAB.x0, 0, STAB.span), le = STAB.le(s), te = ELEV.le(s) + ELEV.chord(s);
      return ['wing', clamp((Math.abs(x) - STAB_ROOT_X) / (STAB.x0 + STAB.span - STAB_ROOT_X)), clamp((z - le) / (te - le))];
    }
    default: {   // fin
      const s = clamp(y - FIN.y, 0, FIN.span), le = FIN.le(s), te = RUDDER.le(s) + RUDDER.chord(s);
      return ['fin', clamp((z - le) / (te - le)), 1 - s / FIN.span];
    }
  }
}
/**
 * The livery surface a triangle belongs to (pilot's left = -X): 'wing.left.top', 'fin.right', ... Wing and
 * stabilizer triangles above their chord plane are 'top'.
 */
export function surfaceKeyOf(island, x, y) {
  const side = x < 0 ? 'left' : 'right';
  if (island === 'wing') return `wing.${side}.${y >= wingY(Math.abs(x)) ? 'top' : 'bottom'}`;
  if (island === 'stab') return `horizontalStabilizer.${side}.${y >= STAB.y ? 'top' : 'bottom'}`;
  return `${island}.${side}`;
}
/**
 * The transforms islandUV() is built for (the AeroWeave airplane spec: left tops, right bottoms and right sides
 * flip in U). islandUV gives SOURCE coordinates under these; a design whose surfaces say otherwise is remapped.
 */
export const STANDARD_SURFACES = Object.fromEntries(LIVERY_SURFACES.map((k) => {
  const [part, side, face] = k.split('.');
  const flipU = face ? (side === 'left') === (face === 'top') : side === 'right';
  return [k, { asset: part === 'horizontalStabilizer' ? 'wing' : part, flipU, flipV: false, rotationDegrees: 0 }];
}));
/**
 * For a design: null when every airplane surface matches STANDARD_SURFACES (all 90 Fleet designs and the first
 * batch), else { [surfaceKey]: { m, asset } } with m = design matrix after the inverse standard matrix (Needle's
 * source -> display -> the design's source).
 */
export function designRemap(design) {
  let plain = true;
  const out = {};
  for (const k of LIVERY_SURFACES) {
    const s = design?.surfaces?.[k], std = STANDARD_SURFACES[k];
    const asset = s?.asset || std.asset;
    if (!LIVERY_ASSETS[asset]) throw new Error(`livery ${design?.id}: surface ${k} uses asset ${asset}, Needle has wing, body, nose and fin`);
    const m = s ? composeMatrix(s.matrix || surfaceMatrix(s), invertMatrix(surfaceMatrix(std))) : [[1, 0, 0], [0, 1, 0]];
    if (!isIdentity(m) || asset !== std.asset) plain = false;
    out[k] = { m, asset };
  }
  return plain ? null : out;
}

/** The source spot for a point (both steps above): { island, asset, u, v }. */
export function liverySpot(kind, x, y, z) {
  const island = islandOf(kind, x, y, z), [asset, u, v] = islandUV(island, x, y, z);
  return { island, asset, u, v };
}

/**
 * Give every mesh under `root` whose material is marked (material.userData.livery = 'skin' | 'surface') a
 * `liveryUv` attribute (mask atlas coordinates), worked out in root's frame with the moving parts at rest.
 * Done once per level, the first time a design is shown.
 */
export function addLiveryUV(root) {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert(), rel = new THREE.Matrix4();
  const seen = new Set(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  root.traverse((m) => {
    const kind = m.isMesh && m.material?.userData?.livery;
    if (!kind || m.geometry.attributes.liveryUv) return;
    let g = m.geometry;
    if (seen.has(g)) g = g.clone();
    if (g.index) g = g.toNonIndexed();
    if (g !== m.geometry) m.geometry = g;
    seen.add(g);
    // parts that move (gear doors, cowl flaps) are mapped where they sit closed, so the paint lines up with the skin
    // they close against: mesh.userData.stowMatrix = the mesh -> model matrix in that pose (detailed.js)
    if (m.userData.stowMatrix) rel.copy(m.userData.stowMatrix); else rel.multiplyMatrices(inv, m.matrixWorld);
    const p = g.attributes.position, uv = new Float32Array(p.count * 2);
    // kept per vertex so a design with other transforms can be remapped later: source (u, v), asset, surface
    const src = new Float32Array(p.count * 2), assetOf = new Uint8Array(p.count), keyOf = new Uint8Array(p.count);
    for (let i = 0; i + 2 < p.count; i += 3) {
      a.fromBufferAttribute(p, i).applyMatrix4(rel); b.fromBufferAttribute(p, i + 1).applyMatrix4(rel); c.fromBufferAttribute(p, i + 2).applyMatrix4(rel);
      const mx = (a.x + b.x + c.x) / 3, my = (a.y + b.y + c.y) / 3, mz = (a.z + b.z + c.z) / 3;
      const island = islandOf(kind, mx, my, mz), key = LIVERY_SURFACES.indexOf(surfaceKeyOf(island, mx, my));
      [a, b, c].forEach((v, k) => {
        const [asset, u, w] = islandUV(island, v.x, v.y, v.z), t = atlasUV(asset, u, w), j = i + k;
        uv[j * 2] = t[0]; uv[j * 2 + 1] = t[1]; src[j * 2] = u; src[j * 2 + 1] = w; assetOf[j] = ASSET_IDS.indexOf(asset); keyOf[j] = key;
      });
    }
    g.setAttribute('liveryUv', new THREE.BufferAttribute(uv, 2));
    g.userData.liverySrc = { src, assetOf, keyOf, remapped: false };
  });
}
const ASSET_IDS = Object.keys(LIVERY_ASSETS);

/**
 * Point every livery mesh under root at a design's transforms (designRemap(design); null = the standard layout).
 * Cheap when nothing changes: meshes already in the standard layout are left alone.
 */
export function remapLiveryUV(root, remap) {
  root.traverse((m) => {
    const g = m.isMesh && m.geometry, info = g?.userData?.liverySrc;
    if (!info || (!remap && !info.remapped)) return;
    const uv = g.attributes.liveryUv, { src, assetOf, keyOf } = info;
    for (let j = 0; j < keyOf.length; j++) {
      let asset = ASSET_IDS[assetOf[j]], u = src[j * 2], v = src[j * 2 + 1];
      const r = remap && remap[LIVERY_SURFACES[keyOf[j]]];
      if (r) { [u, v] = applyMatrix(r.m, u, v); asset = r.asset; }
      const t = atlasUV(asset, u, v); uv.array[j * 2] = t[0]; uv.array[j * 2 + 1] = t[1];
    }
    uv.needsUpdate = true;
    info.remapped = !!remap;
  });
}

/** Where the registration goes for a body ID rectangle [u0, v0, u1, v1] (source body coordinates): z span, center v, height. */
export function marksPlacement(rect, aspect = 7.7) {
  const [u0, v0, u1, v1] = rect, zAt = (u) => NOSE_END + u * (Z1 - NOSE_END);
  const zc = zAt((u0 + u1) / 2), s = section(zc), len = zAt(u1) - zAt(u0), tall = (v1 - v0) * (s.top - s.bot);
  const h = Math.min(tall * 0.62, (len * 0.86) / aspect);
  return { za: zc - (h * aspect) / 2, zb: zc + (h * aspect) / 2, vc: (v0 + v1) / 2, h };
}
