// build.js - builds Whorl at one level of detail (WHORL_DETAIL). Every level has the same outline, paint, moving
// parts and lights; lower levels use fewer segments, drop the cabin interior and merge still parts. Returns
//   { group, anchors, lamps, groundY, pose(p), setLivery(livery, textures), materials, parts }
// pose(p) puts the rotors, doors, searchlight and lights where whorl.js says.
import * as THREE from 'three';
import { loft, surfacePatch, foilLoop } from '../needle/shape.js';
import { mergeStill, mergeGeometries } from '../needle/lod.js';
import { glowSprite, dimColor, beamTexture } from '../needle/textures.js';
import { fixture, BEACON } from '../needle/lights.js';
import { haloDriver } from '../../common/halo.js';
import { lightVisibility } from './visibility.js';
import {
  lerp, clamp, smooth, Z0, Z1, section, bodyPoint, paintU, paintV, PILOT_DOOR, CABIN_DOOR, DOOR_SLIDE, PILOT_SWING,
  COWL, MAST, HUB, TAIL_ROTOR, STAB, ENDPLATE, FIN, SKID, GROUND_Y, ROTOR_HEAD, TAIL_HEAD, CABIN_ZONE, openings,
} from './shape.js';
import { ROTOR } from './state.js';

const DEG = Math.PI / 180;
export const INNER = 0.03;
/** Where the tail number sits on each side of the boom (paint-space v across, meters along). */
export const REG = { z0: 2.6, z1: 4.2, v0: 0.28, v1: 0.72, out: 0.006 };   // the cabin's inner skin sits this far inside the outer skin

export const WHORL_DETAIL = {
  high: { name: 'high', ringN: 40, zSteps: 64, interior: true, liner: true, bladeSeg: 16, discSeg: 72, tube: [40, 8], lens: [12, 8], merge: false, glassOpacity: 0.2, doorSeg: [10, 8], cutDoors: true },
  medium: { name: 'medium', ringN: 16, zSteps: 24, interior: false, liner: true, bladeSeg: 4, discSeg: 32, tube: [14, 5], lens: [6, 4], merge: true, glassOpacity: 0.72, doorSeg: [4, 3], cutDoors: true },
  low: { name: 'low', ringN: 8, zSteps: 11, interior: false, liner: false, bladeSeg: 1, discSeg: 12, tube: [6, 3], lens: [4, 3], merge: true, glassOpacity: 1, doorSeg: [1, 1], cutDoors: false, simple: true },   // low: opaque tinted glass
};

/** x of the body skin at station z and height y (right side; the superellipse solved for x). */
export function sideX(z, y) {
  const q = section(z), yc = (q.top + q.bot) / 2, hh = (q.top - q.bot) / 2;
  const sy = clamp(Math.abs((y - yc) / hh), 0, 1);
  const sn = Math.pow(sy, q.exp / 2), cs = Math.sqrt(Math.max(0, 1 - sn * sn));
  return Math.pow(cs, 2 / q.exp) * q.hw;
}
/** A point on the skin from paint space (u along the length, v up the section), right (+1) or left (-1) side. */
/** Where a sliding door is at k (0 shut .. 1 open): { slide (m back), extra (m farther off the skin) }. */
export function doorTravel(k) {
  return { extra: (DOOR_SLIDE.out.to - DOOR_SLIDE.out.from) * smooth(k / DOOR_SLIDE.step), slide: DOOR_SLIDE.back * smooth((k - DOOR_SLIDE.step * 0.7) / (1 - DOOR_SLIDE.step * 0.7)) };
}
export function skinPoint(side, z, v, out = 0) {
  const q = section(z), y = q.bot + v * (q.top - q.bot);
  return new THREE.Vector3(side * (sideX(z, y) + out), y, z);
}
/** A point on the engine cowling: t 0..1 front to back, theta round it (0 = right side, PI/2 = top), pushed out by grow. */
export function cowlPoint(t, th, grow = 0) {
  const z = lerp(COWL.z0, COWL.z1, t), f = Math.pow(Math.sin(Math.PI * clamp(t * 0.92 + 0.04)), 0.45);
  const hw = COWL.hw * f * (1 - 0.25 * t), top = COWL.y0 + (COWL.top - COWL.y0) * f * (1 - 0.15 * t);
  const c = Math.cos(th), s = Math.sin(th);
  const x = Math.sign(c) * Math.pow(Math.abs(c), 0.75) * hw, y = COWL.y0 - 0.08 + (s > 0 ? Math.pow(s, 0.75) * (top - COWL.y0 + 0.08) : s * 0.05);
  if (!grow) return new THREE.Vector3(x, y, z);
  // push along the section's outward normal (from the numerical tangent round the ring)
  const e = 1e-3, a = cowlPoint(t, th - e), b = cowlPoint(t, th + e), tx = b.x - a.x, ty = b.y - a.y, l = Math.hypot(tx, ty) || 1;
  return new THREE.Vector3(x + grow * ty / l, y - grow * tx / l, z);
}
/** A tube along a curve with both ends closed (TubeGeometry leaves them open): fans from each end's center to its ring. */
function cappedTube(curve, seg, r, radial) {
  const t = new THREE.TubeGeometry(curve, seg, r, radial, false);
  const p = t.attributes.position, pos = Array.from(p.array), idx = Array.from(t.index.array), row = radial + 1;
  for (const [i, sign] of [[0, -1], [seg, 1]]) {
    const c = curve.getPointAt(i / seg), ci = pos.length / 3; pos.push(c.x, c.y, c.z);
    for (let j = 0; j < radial; j++) { const a = i * row + j, b = i * row + j + 1; if (sign > 0) idx.push(ci, a, b); else idx.push(ci, b, a); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  t.dispose(); return g;
}
const paintUV = (g) => {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) { const z = p.getZ(i); uv[i * 2] = clamp(paintU(z)); uv[i * 2 + 1] = paintV(p.getY(i), z); }
  return uv;
};

export function buildWhorlLevel(D) {
  const group = new THREE.Group(); group.name = 'whorl-' + D.name;
  const anchors = {}, LAMP = {};
  const anchor = (name, x, y, z, parent = group) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); anchors[name] = o; return o; };
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.05, ...extra });
  const mesh = (geo, mat, parent = group, name = '') => { const m = new THREE.Mesh(geo, mat); m.name = name; parent.add(m); return m; };
  const role = (m, r) => { m.userData.role = r; return m; };   // which paint role a material takes (paintParts)

  // ---- materials: paint roles first
  const M = {
    skin: role(std(0xffffff, { roughness: 0.38, alphaTest: 0.5 }), 'base'),          // body: the side paint + window/door cut-outs
    door: role(std(0xffffff, { roughness: 0.38, alphaTest: 0.5, side: D.liner ? THREE.FrontSide : THREE.DoubleSide }), 'base'),   // high, medium: a dark lining inside
    base: role(std(0xffffff, { roughness: 0.4 }), 'base'),
    stripe: role(std(0xffffff, { roughness: 0.4 }), 'stripe'),
    accent: role(std(0xffffff, { roughness: 0.4 }), 'accent'),
    glass: null, doorGlass: null,
    _glass: new THREE.MeshStandardMaterial({ color: D.interior ? 0xa9c7dd : 0x3d4f60, roughness: 0.05, metalness: 0.2, transparent: true, opacity: D.glassOpacity, alphaTest: 0.02, depthWrite: false, side: THREE.DoubleSide }),
    liner: std(0x3a3f46, { roughness: 0.85, side: THREE.BackSide, alphaTest: 0.5 }),   // the cabin's inner skin (faces in)
    trim: std(0x2a2e33, { roughness: 0.8, side: THREE.DoubleSide }),
    doorLining: std(0x3a3f46, { roughness: 0.85, side: THREE.BackSide, alphaTest: 0.5 }),                     // door and window frames: thin walls, both sides
    dark: std(0x24272b, { roughness: 0.7 }), metal: std(0xaeb4bb, { roughness: 0.35, metalness: 0.4 }),
    skid: std(0x3b4046, { roughness: 0.45, metalness: 0.3 }), grille: std(0x24272c, { roughness: 0.9, side: THREE.DoubleSide }),
    blade: std(0xffffff, { vertexColors: true, roughness: 0.45, metalness: 0.15, transparent: true }),
    rubber: std(0x1d1f22, { roughness: 0.9 }),
    exhaust: std(0xffffff, { vertexColors: true, roughness: 0.6, metalness: 0.5 }),
  };
  // the body's windows show through a cut-out map; the door windows are their own small meshes (no map)
  M.glass = M._glass; delete M._glass;
  M.doorGlass = M.glass.clone(); M.doorGlass.alphaTest = 0;

  // ---- fuselage: one loft from the nose to the end of the boom, painted from the side (shared side patterns)
  const ringN = D.ringN;
  const zAt = (t) => Z0 + (Z1 - Z0) * (t < 0.5 ? 2 * t * t * 0.55 / 0.5 : 0.275 + (t - 0.5) / 0.5 * 0.725);   // more rings at the cabin
  const zs = Array.from({ length: D.zSteps + 1 }, (_, i) => Math.min(Z1, zAt(i / D.zSteps)));
  zs.sort((a, b) => a - b);
  const ringsAt = (zz, grow = 0) => zz.map((z) => Array.from({ length: ringN }, (_, j) => bodyPoint(z, (j / ringN) * Math.PI * 2 + (D.simple ? Math.PI / ringN : 0), grow)));
  mesh(loft(ringsAt(zs), { capStart: true, capEnd: true, uv: paintUV }), M.skin, group, 'fuselage');
  // glass: the cabin part of the body again, 4 mm outside, drawn only where the windows are (inverse cut-out)
  const cabinZ = zs.filter((z) => z <= 0.75);
  const glass = mesh(loft(ringsAt(cabinZ, 0.004), { capStart: true, uv: paintUV }), M.glass, group, 'glass'); glass.renderOrder = 4; glass.userData.keep = true;
  // the inner skin: the cabin again, 3 cm inside, facing in. High: cut out like the skin (windows and doors) and
  // joined to the skin round every opening by a frame with thickness, so walls, roof and floor are solid from both
  // sides; medium: a closed dark box behind tinted glass. Its rear cap is the bulkhead behind the rear bench.
  if (D.liner) {
    // its paint-space uv comes from the matching skin point, so its cut-outs line up with the skin's exactly
    const iz = cabinZ.filter((z) => z > Z0 + 0.06), ig = loft(ringsAt(iz, -INNER), { capStart: true, capEnd: true }), sg = loft(ringsAt(iz), { capStart: true, capEnd: true, uv: paintUV });
    ig.setAttribute('uv', sg.attributes.uv.clone()); sg.dispose();
    const inner = mesh(ig, M.liner, group, 'cabin-lining');
    inner.userData.surface = 'inner';
  }

  // ---- engine cowling on the roof, with intake grilles set into its sides and a closed exhaust stack
  {
    const n = D.simple ? 3 : D.interior ? 18 : 8, ring = D.simple ? 6 : D.interior ? 24 : 12;
    const rings = [];
    for (let i = 0; i <= n; i++) rings.push(Array.from({ length: ring }, (_, j) => cowlPoint(i / n, j / ring * Math.PI * 2)));
    mesh(loft(rings, { capStart: true, capEnd: true }), M.base, group, 'cowling');
    if (!D.simple) for (const side of [-1, 1]) {
      // engine air intakes: a dark screen lying on the cowling's side (2 mm off it), slats across it 6 mm off
      const t0 = 0.2, t1 = 0.33, th0 = side > 0 ? 0.42 : Math.PI - 0.42, th1 = side > 0 ? 0.95 : Math.PI - 0.95;
      const gr = surfacePatch((u, v) => cowlPoint(lerp(t0, t1, u), lerp(th0, th1, v), 0.002), 6, 4, new THREE.Vector3(0, COWL.y0 + 0.1, lerp(COWL.z0, COWL.z1, (t0 + t1) / 2)));
      const im = mesh(gr, M.grille, group, 'intake'); im.userData.surface = 'decal'; im.userData.on = 'cowling';
      if (D.interior) for (let k = 1; k < 4; k++) {
        const pts = Array.from({ length: 6 }, (_, i) => cowlPoint(lerp(t0, t1, i / 5), lerp(th0, th1, k / 4), 0.006));
        mesh(cappedTube(new THREE.CatmullRomCurve3(pts), 6, 0.004, 4), M.metal, group, 'intake-slat');
      }
    }
    // the exhaust: a short stack rising from the back of the cowling, tilted aft: wall, rolled lip, sooty inside,
    // closed at its root (one closed lathe; the inside is darker by vertex color)
    const R0 = 0.085, R1 = 0.07, H = 0.26, W = 0.008, prof = [
      [0, -0.06], [R0, -0.06], [R0, 0], [R1, H], [R1 + 0.006, H + 0.006], [R1 - W, H + 0.004], [R1 - W, 0.02], [0, 0.02],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const ex = new THREE.LatheGeometry(prof, D.simple ? 6 : D.interior ? 20 : 10);
    const ep = ex.attributes.position, ec = new Float32Array(ep.count * 3);
    for (let i = 0; i < ep.count; i++) { const r = Math.hypot(ep.getX(i), ep.getZ(i)), y = ep.getY(i), insideWall = r < R1 - W / 2 && y > 0.015; const c = insideWall ? 0.06 : 0.3; ec.set([c, c * 1.02, c * 1.05], i * 3); }
    ex.setAttribute('color', new THREE.Float32BufferAttribute(ec, 3));
    ex.rotateX(0.55); const exAt = cowlPoint(0.8, Math.PI / 2 - 0.5, -0.02); ex.translate(exAt.x, exAt.y, exAt.z);
    mesh(ex, M.exhaust, group, 'exhaust');
    const mast = new THREE.CylinderGeometry(MAST.r, MAST.r * 1.25, MAST.y1 - MAST.y0, D.simple ? 6 : 16); mast.translate(0, (MAST.y0 + MAST.y1) / 2, MAST.z);
    mesh(mast, M.metal, group, 'mast');
  }

  // ---- doors: a hinged pilot door and a sliding cabin door each side, cut from the body's own paint
  const doors = {};
  // the sliding door rides its rails along the skin: every vertex keeps its height and its distance off the skin, so
  // as the door rolls back it follows the body's curve (rigid in height, following the skin across)
  const rideOnSkin = (pivot, side) => {
    const items = [];
    pivot.traverse((m) => {
      if (!m.isMesh) return;
      const p = m.geometry.attributes.position, base = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); base.set([y, z, Math.abs(x) - sideX(z, y)], i * 3); }
      items.push({ m, base });
    });
    return (slide, extra) => {
      for (const { m, base } of items) {
        const p = m.geometry.attributes.position;
        for (let i = 0; i < p.count; i++) { const y = base[i * 3], z = base[i * 3 + 1] + slide, off = base[i * 3 + 2] + extra; p.setXYZ(i, side * (sideX(z, y) + off), y, z); }
        p.needsUpdate = true; m.geometry.computeVertexNormals(); m.geometry.computeBoundingSphere();
      }
    };
  };
  const doorGeo = (side, Dd, z0, z1, v0, v1, out, seg) => {
    const g = surfacePatch((u, v) => skinPoint(side, lerp(z0, z1, u), lerp(v0, v1, v), out), seg[0], seg[1], new THREE.Vector3(0, 1.25, (z0 + z1) / 2));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(paintUV(g), 2));
    return g;
  };
  for (const side of [-1, 1]) {
    const key = side < 0 ? 'left' : 'right';
    for (const [Dd, kind] of [[PILOT_DOOR, 'pilot'], [CABIN_DOOR, 'cabin']]) {
      const out = kind === 'cabin' ? DOOR_SLIDE.out.from : 0.006;
      const pivot = new THREE.Group(); pivot.name = `${kind}-door-${key}`;
      // the hinged door turns about its front edge; the sliding door just moves
      const front = skinPoint(side, Dd.z0, (Dd.v0 + Dd.v1) / 2, out);
      if (kind === 'pilot') pivot.position.set(front.x, 0, front.z);
      group.add(pivot);
      // the door is a little larger than its opening (1.5 cm along, 1 cm up and down), so it overlaps the frame and no
      // slit shows between door and body
      const g = doorGeo(side, Dd, Dd.z0 - 0.015, Dd.z1 + 0.015, Dd.v0 - 0.01, Dd.v1 + 0.01, out, D.doorSeg);
      if (kind === 'pilot') g.translate(-front.x, 0, -front.z);
      const dm = mesh(g, M.door, pivot, `${kind}-door`); if (D.liner) dm.userData.surface = 'outer';   // paired with its lining below
      // its inside: a dark trim panel 1 cm in (facing in, cut for the window like the door), so the inside of an open
      // door reads as interior trim, not livery paint
      if (D.liner) { const ig = doorGeo(side, Dd, Dd.z0 - 0.015, Dd.z1 + 0.015, Dd.v0 - 0.01, Dd.v1 + 0.01, out - 0.01, D.doorSeg); if (kind === 'pilot') ig.translate(-front.x, 0, -front.z); mesh(ig, M.doorLining, pivot, `${kind}-door-lining`).userData.surface = 'inner'; }
      // the door's window: glass a hair outside the door skin
      const w = Dd.win, a = lerp(Dd.z0, Dd.z1, w.inset), b = lerp(Dd.z0, Dd.z1, 1 - w.inset);
      const wg = doorGeo(side, Dd, a, b, w.v0, w.v1, out + 0.003, [Math.max(1, D.doorSeg[0] - 2), Math.max(1, D.doorSeg[1] - 2)]);
      if (kind === 'pilot') wg.translate(-front.x, 0, -front.z);
      const wm = mesh(wg, M.doorGlass, pivot, `${kind}-door-window`); wm.renderOrder = 4;
      if (!D.simple) {   // a dark handle
        const h = new THREE.BoxGeometry(0.02, 0.025, 0.12); const hp = skinPoint(side, Dd.z1 - 0.12, 0.5, out + 0.012);
        h.translate(hp.x - (kind === 'pilot' ? front.x : 0), hp.y, hp.z - (kind === 'pilot' ? front.z : 0)); mesh(h, M.dark, pivot, 'door-handle');
      }
      doors[`${kind}-${key}`] = { pivot, side, kind, ride: kind === 'cabin' ? rideOnSkin(pivot, side) : null };
    }
    // the sliding door's rails above and below it, reaching back as far as it slides
    // (upper and lower, along the skin, 6 mm off it, from the door's front edge to just past where it stops)
    if (!D.simple) for (const v of [CABIN_DOOR.v0 - 0.02, CABIN_DOOR.v1 + 0.015]) {
      const pts = Array.from({ length: 9 }, (_, i) => skinPoint(side, lerp(CABIN_DOOR.z0 - 0.02, CABIN_DOOR.z1 + DOOR_SLIDE.back + 0.03, i / 8), v, 0.006));
      mesh(cappedTube(new THREE.CatmullRomCurve3(pts), D.tube[0] / 3 | 0 || 4, 0.011, 6), M.dark, group, 'door-rail');
    }
  }
  anchor('doors', 0.8, 1.3, (CABIN_DOOR.z0 + CABIN_DOOR.z1) / 2);
  anchor('pilotDoors', 0.8, 1.3, (PILOT_DOOR.z0 + PILOT_DOOR.z1) / 2);

  // ---- inside (high only): frames round every opening, floor, panel with glare shield, center console, two front
  // seats and a rear bench, cyclic, collective and pedals at both front seats, an overhead panel under the mast, in
  // dark interior colors; merged into one mesh per material
  let panelMat = null, panelLight = null, domeLight = null;
  if (D.interior) {
    // frames: a strip from just outside the skin to just inside the inner skin along each opening's outline
    const O = openings(), framePos = [];
    const strip = (side, poly) => {
      for (let e = 0; e < poly.length; e++) {
        const [u0, v0] = poly[e], [u1, v1] = poly[(e + 1) % poly.length];
        if (v0 >= 0.99 && v1 >= 0.99) continue;   // the windscreen's top edge runs over the roof: no frame there
        if (u0 < 0.002 && u1 < 0.002) continue;   // nor round its front: the glass wraps the nose
        const n = 14;
        for (let i = 0; i < n; i++) {
          const pt = (t, out) => { const u = Math.max(0.004, lerp(u0, u1, t)), v = Math.min(0.99, lerp(v0, v1, t)); return skinPoint(side, Z0 + u * (Z1 - Z0), v, out); };
          const a = pt(i / n, 0.003), b = pt((i + 1) / n, 0.003), c = pt(i / n, -INNER - 0.004), d = pt((i + 1) / n, -INNER - 0.004);
          framePos.push(a.x, a.y, a.z, c.x, c.y, c.z, b.x, b.y, b.z, b.x, b.y, b.z, c.x, c.y, c.z, d.x, d.y, d.z);
        }
      }
    };
    for (const side of [-1, 1]) for (const poly of [...O.windows, ...O.doors]) strip(side, poly);
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(framePos, 3)); fg.computeVertexNormals();
    mesh(fg, M.trim, group, 'opening-frames');

    const seat = std(0x2c3036, { roughness: 0.75 }), floorY = CABIN_ZONE.floor;
    panelMat = std(0x1a1c20, { emissive: 0x000000, roughness: 0.6 });
    const parts = new Map();
    const put = (mat, g) => { if (!parts.has(mat)) parts.set(mat, []); parts.get(mat).push(g); };
    const box = (mat, w, h, d, x, y, z, rx = 0, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateX(rx); g.rotateY(ry); g.translate(x, y, z); put(mat, g); };
    const rod = (mat, r, a, b, seg = 8) => {
      const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), len = A.distanceTo(B);
      const g = new THREE.CylinderGeometry(r, r, len, seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
      g.translate((A.x + B.x) / 2, (A.y + B.y) / 2, (A.z + B.z) / 2); put(mat, g);
    };
    box(M.dark, 0.9, 0.04, 2.1, 0, floorY + 0.02, -0.8);                                    // floor
    for (const x of [-0.34, 0.34]) {                                                          // front seats
      box(seat, 0.46, 0.1, 0.48, x, floorY + 0.34, -0.95);
      box(seat, 0.46, 0.62, 0.09, x, floorY + 0.68, -0.66, -0.12);
      box(M.dark, 0.36, 0.3, 0.4, x, floorY + 0.15, -0.95);                                   // seat box
      rod(M.dark, 0.014, [x, floorY + 0.02, -1.32], [x, floorY + 0.5, -1.27]);                // cyclic, between the knees
      box(M.dark, 0.035, 0.09, 0.035, x, floorY + 0.53, -1.265);                              // its grip
      rod(M.dark, 0.016, [x - 0.27, floorY + 0.12, -1.05], [x - 0.27, floorY + 0.3, -0.72]);  // collective, beside the seat on the left
      box(M.dark, 0.04, 0.04, 0.12, x - 0.27, floorY + 0.31, -0.68);                          // its throttle grip
      for (const px of [-0.1, 0.1]) box(M.metal, 0.07, 0.15, 0.025, x + px, floorY + 0.12, -1.78, -0.5);   // pedals
    }
    box(seat, 1.3, 0.1, 0.5, 0, floorY + 0.32, 0.25);                                         // rear bench
    box(seat, 1.24, 0.6, 0.1, 0, floorY + 0.66, 0.52, -0.08);
    box(M.dark, 0.86, 0.3, 0.44, 0, floorY + 0.17, 0.25);                                     // bench base (the cabin narrows low down)
    box(panelMat, 1.05, 0.34, 0.06, 0, 1.28, -1.72, 0.35);                                    // instrument panel
    box(M.dark, 1.1, 0.05, 0.3, 0, 1.47, -1.78);                                              // glare shield
    box(M.dark, 0.26, 0.5, 0.42, 0, floorY + 0.25, -1.5);                                     // center console
    box(panelMat, 0.32, 0.05, 0.42, 0, 1.88, -0.78);                                          // overhead panel under the mast
    for (const [mat, list] of parts) { const g = mergeGeometries(list); for (const x of list) x.dispose(); mesh(g, mat, group, 'cabin-interior'); }
    // lights inside: the avionics light the panel and the pilots' faces a little; the dome light works on its own
    panelLight = new THREE.PointLight(0x7fc4e8, 0, 1.4, 2); panelLight.position.set(0, 1.42, -1.55); panelLight.name = 'panel-light'; group.add(panelLight);
    domeLight = new THREE.PointLight(0xfff0d6, 0, 3.0, 2); domeLight.position.set(0, 1.82, -0.55); domeLight.name = 'dome-light'; group.add(domeLight);
  }
  anchor('cabin', 0, 1.4, -0.9);

  // ---- tail: stabilizer with endplates, the fin above and below the boom, a tail skid
  const nf = D.simple ? 3 : D.interior ? 12 : 6;
  {
    const loop = foilLoop(0.13, 0, 0, 1, nf);
    const rings = [-1, 1].map((sx) => loop.map(([x, y]) => new THREE.Vector3(sx * STAB.half, STAB.y + y * STAB.chord, STAB.z + x * STAB.chord)));
    mesh(loft(rings, { capStart: true, capEnd: true }), M.stripe, group, 'stabilizer');
    for (const sx of [-1, 1]) {
      const eloop = foilLoop(0.12, 0, 0, 1, nf);
      const er = [STAB.y - ENDPLATE.h * 0.35, STAB.y + ENDPLATE.h * 0.65].map((y, k) => eloop.map(([x, t]) => new THREE.Vector3(sx * (STAB.half + 0.012) + t * ENDPLATE.chord, y, STAB.z + 0.06 + k * 0.08 + x * ENDPLATE.chord)));
      mesh(loft(er, { capStart: true, capEnd: true }), M.accent, group, 'endplate');
    }
    // fin: swept, from under the boom to well above it; the top 18 cm takes the stripe color
    const floop = foilLoop(0.12, 0, 0, 1, nf), chordAt = (y) => lerp(0.82, 0.42, clamp((y - FIN.bottom) / (FIN.top - FIN.bottom))), leAt = (y) => FIN.z0 + (y - FIN.bottom) * FIN.sweep * 0.55;
    const finRing = (y) => floop.map(([x, t]) => new THREE.Vector3(t * chordAt(y), y, leAt(y) + x * chordAt(y)));
    const ys = D.simple ? [FIN.bottom, FIN.top - 0.18] : [FIN.bottom, 1.35, 1.7, 2.0, FIN.top - 0.18];
    mesh(loft(ys.map(finRing), { capStart: true, capEnd: true }), M.base, group, 'fin');
    mesh(loft([FIN.top - 0.18, FIN.top].map(finRing), { capStart: true, capEnd: true }), M.stripe, group, 'fin-tip');
    const skid = new THREE.CylinderGeometry(0.018, 0.018, 0.5, D.simple ? 4 : 8); skid.rotateX(Math.PI / 2 - 0.5); skid.translate(0, FIN.bottom - 0.02, leAt(FIN.bottom) + 0.45);
    mesh(skid, M.skid, group, 'tail-skid');
    // tail rotor gearbox on the left of the fin
    const gb = new THREE.CylinderGeometry(0.06, 0.07, 0.2, D.simple ? 6 : 12); gb.rotateZ(Math.PI / 2); gb.translate(TAIL_ROTOR.x / 2, TAIL_ROTOR.y, TAIL_ROTOR.z);
    mesh(gb, M.dark, group, 'tail-gearbox');
  }

  // ---- skids: two long tubes curling up at the front, two bowed cross tubes, step pads by the doors
  {
    const r = SKID.r, [ts, rs] = D.tube;
    for (const sx of [-1, 1]) {
      const x = sx * SKID.x;
      const pts = [[SKID.z1, r], [SKID.z1 - 1, r], [SKID.z0 + 0.4, r], [SKID.z0, r + 0.01], [SKID.z0 - 0.18, r + 0.08], [SKID.z0 - 0.3, r + 0.24]].map(([z, y]) => new THREE.Vector3(x, y, z));
      mesh(cappedTube(new THREE.CatmullRomCurve3(pts), ts, r, rs), M.skid, group, 'skid');
      if (!D.simple) { const st = new THREE.BoxGeometry(0.16, 0.03, 0.3); st.translate(x - sx * 0.02, r + 0.05, (CABIN_DOOR.z0 + CABIN_DOOR.z1) / 2); mesh(st, M.accent, group, 'skid-step'); }
    }
    for (const z of SKID.cross) {
      const pts = [[-SKID.x, r], [-0.98, 0.32], [-0.75, 0.56], [-0.4, 0.64], [0.4, 0.64], [0.75, 0.56], [0.98, 0.32], [SKID.x, r]].map(([x, y]) => new THREE.Vector3(x, y, z));
      mesh(cappedTube(new THREE.CatmullRomCurve3(pts), ts, r * 1.05, rs), M.skid, group, 'cross-tube');
    }
  }

  // ---- registration on both sides of the tail boom: only on the boom's flat-ish sides (v 0.28..0.72, where the skin
  // faces out within ~45 degrees), 6 mm off the skin, with enough rows across that no chord sinks into the curve
  // (test/whorl-062.test.mjs checks every vertex is in front of the skin)
  const marks = [];
  for (const side of [-1, 1]) {
    const g = surfacePatch((u, v) => skinPoint(side, lerp(REG.z0, REG.z1, u), lerp(REG.v0, REG.v1, v), REG.out), D.simple ? 4 : 10, D.simple ? 4 : 8, new THREE.Vector3(0, 1.45, (REG.z0 + REG.z1) / 2));
    const uv = g.attributes.uv; if (side > 0) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    const m = mesh(g, new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2 }), group, 'registration');
    m.userData.keep = true; m.userData.surface = 'decal'; m.userData.on = 'body'; marks.push(m);
  }

  // ---- main rotor head: a hub on the mast; per blade a flapping hinge, a feathering (pitch) bearing and a blade
  // grip the blade's root bolts into; the swashplate below rides on a sleeve round the mast and tilts with the cyclic,
  // its rotating ring turns with the rotor, and a pitch link runs from it up to each grip's pitch horn (recomputed
  // every frame so it always joins both). Blades: a 12 % airfoil, a narrow root inside the grip widening to the full
  // chord, a slight taper and sweep at the tip and a light tip cap. Nothing floats: test/whorl-062.test.mjs measures
  // every joint.
  const H_ = ROTOR_HEAD, R = ROTOR.radius;
  const rotorTilt = new THREE.Group(); rotorTilt.name = 'rotor-tilt'; rotorTilt.position.copy(HUB); group.add(rotorTilt);
  const rotor = new THREE.Group(); rotor.name = 'main-rotor'; rotorTilt.add(rotor);
  const segR = D.simple ? 6 : D.interior ? 20 : 10;
  { const hub = new THREE.CylinderGeometry(H_.hubR, H_.hubR, H_.hubH, segR); mesh(hub, M.metal, rotor, 'rotor-hub'); }
  { const cap = new THREE.SphereGeometry(0.11, segR, 6, 0, Math.PI * 2, 0, Math.PI / 2); cap.translate(0, H_.hubH / 2 - 0.005, 0);
    const disk = new THREE.CircleGeometry(0.11, segR); disk.rotateX(Math.PI / 2); disk.translate(0, H_.hubH / 2 - 0.005, 0);
    const g = mergeGeometries([cap.toNonIndexed(), disk.toNonIndexed()]); g.deleteAttribute('uv'); mesh(g, M.metal, rotor, 'rotor-cap'); }
  const bladeGeo = (() => {
    const loop = foilLoop(0.12, 0.01, 0, 1, D.simple ? 2 : D.interior ? 8 : 4);
    const steps = Math.max(1, D.bladeSeg), xs = Array.from({ length: steps + 1 }, (_, i) => lerp(H_.bladeRoot, R, i / steps));
    if (!D.simple) { for (const e of [0.2, 0.4]) xs.push(R - e - 0.002, R - e + 0.002); xs.push(R - 0.045, R - 0.041, H_.gripOut + 0.05, H_.gripOut + 0.2); }
    xs.sort((a, b) => a - b);
    const rings = xs.map((x) => {
      const rootT = clamp((x - H_.bladeRoot) / 0.32), tipT = clamp((x - (R - 0.35)) / 0.35);
      const ch = lerp(H_.rootChord, H_.chord, smooth(rootT)) * (1 - 0.3 * tipT);
      const thick = lerp(0.42, 0.12, smooth(rootT)) / 0.12;   // the root is a thicker, narrow shank
      const lead = lerp(0.5, 0.25, smooth(rootT));   // the root shank is centered in the grip; outboard the quarter chord is on the span line
      return loop.map(([cx, cy]) => new THREE.Vector3(x, cy * ch * thick, -ch * lead + cx * ch + tipT * tipT * 0.1));
    });
    const g = loft(rings, { capStart: true, capEnd: true });
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  })();
  const gripGeo = (() => {
    const g = new THREE.CylinderGeometry(H_.gripR, H_.gripR * 1.1, H_.gripOut - H_.gripIn, D.simple ? 6 : 12); g.rotateZ(-Math.PI / 2); g.translate((H_.gripIn + H_.gripOut) / 2, 0, 0);
    if (D.simple) return g;
    const horn = new THREE.BoxGeometry(0.05, 0.03, H_.hornZ + 0.02); horn.translate(H_.hornX, 0, H_.hornZ / 2 + 0.01);   // the pitch horn, toward the leading edge
    return mergeGeometries([g, horn]);
  })();
  const bladePivots = [], feathers = [], horns = [];
  for (let k = 0; k < ROTOR.blades; k++) {
    const arm = new THREE.Group(); arm.rotation.y = k * Math.PI * 2 / ROTOR.blades; rotor.add(arm);
    const flap = new THREE.Group(); flap.position.x = H_.hinge; arm.add(flap);   // the flapping hinge, inside the grip
    const feather = new THREE.Group(); flap.add(feather);                         // blade pitch turns about the span
    const grip = new THREE.Mesh(gripGeo, M.metal); grip.name = 'blade-grip'; grip.position.x = -H_.hinge; feather.add(grip);
    const b = new THREE.Mesh(bladeGeo, M.blade); b.name = 'main-blade'; b.position.x = -H_.hinge; feather.add(b);
    const horn = new THREE.Object3D(); horn.position.set(H_.hornX - H_.hinge, -0.015, H_.hornZ + 0.015); feather.add(horn);
    bladePivots.push(flap); feathers.push(feather); horns.push(horn);
  }
  // swashplate: a sleeve on the mast (fixed), the tilting plate on it, the rotating ring with the rotor
  const swashY = H_.swashY, sleeveG = new THREE.CylinderGeometry(H_.sleeveR, H_.sleeveR, 0.1, segR); sleeveG.translate(0, HUB.y + swashY, HUB.z);
  if (!D.simple) mesh(sleeveG, M.dark, group, 'swash-sleeve');
  // the swashplate tilts about its own center on the sleeve (by the same angles as the disc)
  const swash = new THREE.Group(); swash.name = 'swashplate'; swash.position.set(0, HUB.y + swashY, HUB.z); group.add(swash);
  const linkMat = M.metal, links = [];
  if (!D.simple) {
    // the plates: rings whose inner edge sits on the sleeve (0.5 mm), stationary below, rotating above
    const plate = (y, rOut, name, parent) => { const g = new THREE.CylinderGeometry(rOut, rOut, 0.022, segR, 1, false); const hole = H_.sleeveR + 0.0005;
      const lathe = new THREE.LatheGeometry([[hole, -0.011], [rOut, -0.011], [rOut, 0.011], [hole, 0.011], [hole, -0.011]].map(([x, yy]) => new THREE.Vector2(x, yy)), segR);
      g.dispose(); lathe.translate(0, y, 0); return mesh(lathe, M.dark, parent, name); };
    plate(0, H_.swashR, 'swash-stationary', swash);
    const rotating = new THREE.Group(); rotating.name = 'swash-rotating'; swash.add(rotating);
    plate(0.026, H_.swashR * 0.92, 'swash-rotating-ring', rotating);
    for (let k = 0; k < ROTOR.blades; k++) {
      const l = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1, 6), linkMat); l.name = 'pitch-link'; l.userData.keep = true; group.add(l); links.push(l);
    }
    swash.userData.rotating = rotating;
  }
  const discMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const disc = new THREE.Mesh(new THREE.RingGeometry(0.25, R, D.discSeg, 1), discMat); disc.name = 'rotor-disc'; disc.rotation.x = -Math.PI / 2; disc.visible = false; disc.userData.surface = 'effect'; rotorTilt.add(disc);
  anchor('rotor', R * 0.6, HUB.y + 0.1, HUB.z);

  // ---- tail rotor: two blades on the left of the fin, axis across the body; the pedals change their pitch. Each
  // blade's root shank sits in the hub (pitch turns about the span, so the root never leaves it).
  const tail = new THREE.Group(); tail.name = 'tail-rotor'; tail.position.copy(TAIL_ROTOR); group.add(tail);
  const TR = ROTOR.tailRadius, T_ = TAIL_HEAD;
  const tbGeo = (() => {
    const loop = foilLoop(0.12, 0, 0, 1, D.simple ? 2 : 4), rings = [];
    const ys = D.simple ? [T_.bladeRoot, 0.2, TR] : [T_.bladeRoot, 0.1, 0.2, TR - 0.182, TR - 0.178, TR - 0.092, TR - 0.088, TR];
    for (const y of ys) { const rt = clamp((y - T_.bladeRoot) / 0.14), ch = lerp(T_.rootChord, T_.chord, smooth(rt)), th = lerp(0.3, 0.12, smooth(rt)) / 0.12;
      rings.push(loop.map(([cx, cy]) => new THREE.Vector3(cy * ch * th, y, -lerp(0.5, 0.3, smooth(rt)) * ch + cx * ch))); }
    const g = loft(rings, { capStart: true, capEnd: true });
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 3), 3));
    return g;
  })();
  const tailPitch = [];
  for (let k = 0; k < ROTOR.tailBlades; k++) {
    const arm = new THREE.Group(); arm.rotation.x = k * Math.PI; tail.add(arm);
    const pitch = new THREE.Group(); arm.add(pitch);
    const b = new THREE.Mesh(tbGeo, M.blade); b.name = 'tail-blade'; pitch.add(b);
    tailPitch.push(pitch);
  }
  const thub = new THREE.CylinderGeometry(T_.hubR, T_.hubR, T_.hubL, D.simple ? 6 : 12); thub.rotateZ(Math.PI / 2); mesh(thub, M.metal, tail, 'tail-hub');
  // the tail rotor's shaft out of the gearbox to the hub
  { const sh = new THREE.CylinderGeometry(0.02, 0.02, Math.abs(TAIL_ROTOR.x) - 0.02, 8); sh.rotateZ(Math.PI / 2); sh.translate(Math.abs(TAIL_ROTOR.x) / 2 - 0.01, 0, 0); mesh(sh, M.metal, tail, 'tail-shaft'); }
  const tdiscMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const tdisc = new THREE.Mesh(new THREE.RingGeometry(0.07, TR, Math.max(8, D.discSeg / 2 | 0), 1), tdiscMat); tdisc.name = 'tail-disc'; tdisc.rotation.y = Math.PI / 2; tdisc.visible = false; tdisc.userData.surface = 'effect'; group.add(tdisc); tdisc.position.copy(TAIL_ROTOR);
  anchor('tailRotor', TAIL_ROTOR.x - 0.1, TAIL_ROTOR.y + TR * 0.6, TAIL_ROTOR.z);

  // ---- searchlight: under the right side of the cabin on a turret; pan turns it, tilt aims it down
  const SL = new THREE.Vector3(0.46, 0.5, -1.55);
  const slMount = new THREE.Group(); slMount.name = 'searchlight'; slMount.position.copy(SL); group.add(slMount);
  const bracket = new THREE.CylinderGeometry(0.03, 0.04, 0.12, D.simple ? 4 : 8); bracket.translate(0, 0.07, 0); mesh(bracket, M.dark, slMount, 'searchlight-bracket');
  const slPan = new THREE.Group(); slMount.add(slPan);
  const slTilt = new THREE.Group(); slPan.add(slTilt);
  const yoke = new THREE.BoxGeometry(0.3, 0.03, 0.06); yoke.translate(0, 0.0, 0); mesh(yoke, M.dark, slPan, 'searchlight-yoke');
  const housing = new THREE.CylinderGeometry(0.11, 0.095, 0.26, D.simple ? 6 : 18); housing.rotateX(Math.PI / 2); housing.translate(0, -0.1, 0.02);
  mesh(housing, M.stripe, slTilt, 'searchlight-housing');
  const lensMat = new THREE.MeshBasicMaterial({ color: dimColor(0xfff3d6), toneMapped: false });
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.095, D.simple ? 6 : 18), lensMat); lens.name = 'searchlight-lens'; lens.userData.surface = 'decal'; lens.rotation.y = Math.PI; lens.position.set(0, -0.1, -0.111); slTilt.add(lens);
  const beamTex = beamTexture();
  const BEAM = { length: 18, half: 6 * DEG };
  const beamGeo = new THREE.ConeGeometry(Math.tan(BEAM.half) * BEAM.length, BEAM.length, D.simple ? 8 : 28, 1, true); beamGeo.translate(0, -BEAM.length / 2, 0); beamGeo.rotateX(Math.PI / 2);   // apex at the lens, along -Z
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color: 0xfff3d6, map: beamTex, transparent: true, opacity: 0.32, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  beam.name = 'searchlight-beam'; beam.position.set(0, -0.1, -0.12); beam.visible = false; beam.userData.keep = true; slTilt.add(beam);
  const slGlow = glowSprite(0xfff3d6, 0.9); slGlow.position.set(0, -0.1, -0.14); slTilt.add(slGlow);
  // where the beam lands: a soft spot on the ground (in model space: the model stands on y = 0)
  const spotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,245,220,0.9)'); gr.addColorStop(0.6, 'rgba(255,240,210,0.35)'); gr.addColorStop(1, 'rgba(255,240,210,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const spot = new THREE.Mesh(new THREE.CircleGeometry(1, D.simple ? 8 : 32), new THREE.MeshBasicMaterial({ map: spotTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  spot.name = 'searchlight-spot'; spot.rotation.x = -Math.PI / 2; spot.visible = false; spot.userData.keep = true; group.add(spot);
  // demo only: a thin line from the lamp to where it points, so the aim is easy to follow
  const aimLine = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true), new THREE.MeshBasicMaterial({ color: 0xffe066, toneMapped: false }));
  aimLine.name = 'searchlight-aim'; aimLine.userData.surface = 'effect'; aimLine.visible = false; aimLine.userData.keep = true; group.add(aimLine);
  anchor('searchlightLamp', 0, -0.1, -0.12, slTilt);

  // ---- outside lights: real fixtures sized like a light helicopter's (Needle's lights.js), small halos, and one
  // visibility source per light (src/common/halo.js over visibility.js: each light's real coverage, hidden behind
  // the airframe). Red nav light on the left stabilizer tip, green on the right, the white tail light at the end of
  // the boom, white strobes beside the nav lights, red anticollision beacons on the fin top and under the belly.
  const view = { lightSeen: {}, lightWhy: {} }, halos = haloDriver(group, view, lightVisibility);
  const endX = STAB.half + 0.012 + 0.012;   // the endplates' outer faces
  const lamp = (name, kind, pos, color, size, opts = {}) => {
    const f = fixture(kind, { seg: D.lens[0], side: opts.side ?? 1, coarse: !!D.simple });
    const at = (g) => { if (opts.scale) g.scale(...opts.scale); if (opts.flip) g.rotateX(Math.PI); g.translate(pos.x, pos.y, pos.z); return g; };
    const lp = f.lampAt.clone(); if (opts.scale) lp.multiply(new THREE.Vector3(...opts.scale)); if (opts.flip) lp.applyAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI); lp.add(pos);
    f.lamp.translate(-f.lampAt.x, -f.lampAt.y, -f.lampAt.z);
    // far away (low) a light is its glow only: the fixture would be a pixel. Bases and covers merge (medium).
    const lens = D.simple ? { material: new THREE.MeshBasicMaterial(), position: lp.clone() } : mesh(f.lamp, new THREE.MeshBasicMaterial({ color: dimColor(color), toneMapped: false, side: THREE.DoubleSide }), group, name + '-lens');
    if (!D.simple) { lens.position.copy(lp); lens.userData.keep = true; }
    if (f.base && !D.simple) mesh(at(f.base), fixtureDark, group, name + '-base');
    if (f.cover && !D.simple) { const c = mesh(at(f.cover), lensCover, group, name + '-cover'); c.renderOrder = 4; c.userData.surface = 'glass'; }
    const glow = glowSprite(color, size); glow.position.copy(lp); group.add(glow);
    const core = glowSprite(color, size * 0.12, THREE.NormalBlending); core.position.copy(lp); group.add(core);
    glow.material.depthTest = core.material.depthTest = true;
    halos.attach(name, [glow, core], { lens: D.simple ? null : lens, color, dim: dimColor(color) });
    LAMP[name] = { lens, glow, core, color, position: lp };
    anchor(name, lp.x, lp.y, lp.z);
  };
  const fixtureDark = std(0x24272b, { roughness: 0.7, side: THREE.DoubleSide });   // fixture bases are thin shells: both sides
  const lensCover = new THREE.MeshStandardMaterial({ color: 0xf0f5f9, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.35, depthWrite: false });
  lamp('navLeft', 'nav', new THREE.Vector3(-endX, STAB.y + 0.02, STAB.z + 0.1), 0xff2a1f, 0.6, { side: -1 });
  lamp('navRight', 'nav', new THREE.Vector3(endX, STAB.y + 0.02, STAB.z + 0.1), 0x22ff55, 0.6, { side: 1 });
  lamp('strobeLeft', 'strobe', new THREE.Vector3(-endX, STAB.y + ENDPLATE.h * 0.4, STAB.z + 0.2), 0xffffff, 0.9, { side: -1 });
  lamp('strobeRight', 'strobe', new THREE.Vector3(endX, STAB.y + ENDPLATE.h * 0.4, STAB.z + 0.2), 0xffffff, 0.9, { side: 1 });
  { const y = 1.48, t = clamp((y - FIN.bottom) / (FIN.top - FIN.bottom)), te = FIN.z0 + (y - FIN.bottom) * FIN.sweep * 0.55 + lerp(0.82, 0.42, t);   // on the fin's trailing edge
    lamp('tail', 'tail', new THREE.Vector3(0, y, te - 0.004), 0xffffff, 0.5); }
  { const fz = FIN.z0 + (FIN.top - FIN.bottom) * FIN.sweep * 0.55, finT = 0.12 * 0.42;   // the fin cap's thickness
    lamp('beacon', 'beacon', new THREE.Vector3(0, FIN.top - 0.001, fz + 0.12), 0xff1a1a, 0.7, { scale: [0.9 * finT / BEACON.width, 1, 1] }); }
  lamp('beaconBelly', 'beacon', new THREE.Vector3(0, section(0.3).bot + 0.001, 0.3), 0xff1a1a, 0.6, { scale: [2.5, 1, 1], flip: true });
  lamp('landing', 'landing', new THREE.Vector3(0, section(-2.3).bot + 0.02, -2.3), 0xfff6d8, 0.8);
  // the landing light: a fixed, wide forward beam and a broad dim pool on the ground (the searchlight's is tight and
  // several times brighter: test/browser-whorl.mjs measures the ground at the same distance)
  const LAND = { half: 18 * DEG, down: 20 * DEG };
  const landCone = (() => {
    const g = new THREE.ConeGeometry(Math.tan(LAND.half) * 5, 5, D.simple ? 8 : 24, 1, true); g.translate(0, -2.5, 0);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xfff6dc, map: beamTex, transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    m.position.copy(LAMP.landing.position); m.rotation.x = Math.PI / 2 - LAND.down; m.visible = false; m.userData.keep = true; m.userData.surface = 'effect'; group.add(m);
    return m;
  })();
  LAMP.landing.cone = landCone;
  const landSpot = new THREE.Mesh(new THREE.CircleGeometry(1, D.simple ? 8 : 32), new THREE.MeshBasicMaterial({ map: spotTex, color: 0x48453f, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  { const lp = LAMP.landing.position, h = lp.y - GROUND_Y, dist = h / Math.sin(LAND.down), at = dist * Math.cos(LAND.down), r = Math.tan(LAND.half) * dist;
    landSpot.position.set(lp.x, GROUND_Y + 0.008, lp.z - at); landSpot.rotation.x = -Math.PI / 2; landSpot.scale.set(r, r / Math.sin(LAND.down), 1); }
  landSpot.name = 'landing-spot'; landSpot.visible = false; landSpot.userData.keep = true; landSpot.userData.surface = 'effect'; group.add(landSpot);
  LAMP.landing.spot = landSpot;

  // the parts that never move become one mesh per material (medium and low)
  if (D.merge) mergeStill(group);

  // ---- paint
  function setLivery(livery, { paint, mask, doorMask, glassMask, marks: marksTex, tips, discTex, tailDiscTex }) {
    const c = livery.colors;
    M.skin.map = paint; M.skin.alphaMap = D.cutDoors ? mask.cut : mask.noDoors; M.skin.needsUpdate = true;
    M.door.map = paint; M.door.alphaMap = doorMask; M.door.needsUpdate = true;
    M.doorLining.alphaMap = doorMask; M.doorLining.needsUpdate = true;
    M.glass.alphaMap = glassMask; M.glass.needsUpdate = true;
    if (D.interior) { M.liner.alphaMap = mask.cut; M.liner.needsUpdate = true; }   // the inner skin is cut out like the skin
    M.base.color.setHex(c.base); M.stripe.color.setHex(c.primary); M.accent.color.setHex(c.accent);
    for (const m of marks) { m.material.map = marksTex; m.material.needsUpdate = true; }
    // blade colors: dark gray, with the tip bands (outermost first)
    const dark = new THREE.Color(0x2b2e33), cols = tips.map((h) => new THREE.Color(h));
    for (const [g, along, len] of [[bladeGeo, 'x', R], [tbGeo, 'y', TR]]) {
      const p = g.attributes.position, col = g.attributes.color;
      for (let i = 0; i < p.count; i++) {
        const r = along === 'x' ? p.getX(i) : p.getY(i), band = Math.floor((len - r) / (along === 'x' ? 0.2 : 0.09) + 1e-4);
        const cc = band < cols.length ? cols[band] : dark;
        col.setXYZ(i, cc.r, cc.g, cc.b);
      }
      col.needsUpdate = true;
    }
    discMat.map = discTex; discMat.needsUpdate = true;
    tdiscMat.map = tailDiscTex; tdiscMat.needsUpdate = true;
  }

  // ---- pose: everything the shared animation (whorl.js) says
  const SL_BASE = new THREE.Vector3(), SL_DIR = new THREE.Vector3(), tmpQ = new THREE.Quaternion();
  function pose(p) {
    rotorTilt.rotation.set(p.tilt.pitch * DEG, 0, -p.tilt.roll * DEG);   // nose-up cyclic tips the disc back; roll right lowers the right side
    swash.rotation.copy(rotorTilt.rotation);
    rotor.rotation.y = p.mainAngle;
    if (swash.userData.rotating) swash.userData.rotating.rotation.y = p.mainAngle;
    for (const f of bladePivots) f.rotation.z = p.coneDeg * DEG;
    // cyclic feathering: each blade's pitch changes once a turn with the stick (p.bladePitchDeg = { lon, lat })
    for (let k = 0; k < feathers.length; k++) {
      const psi = p.mainAngle + k * Math.PI * 2 / ROTOR.blades;
      feathers[k].rotation.x = (p.bladePitchDeg.lon * Math.cos(psi) + p.bladePitchDeg.lat * Math.sin(psi)) * DEG;
    }
    M.blade.opacity = 1 - 0.75 * p.mainBlur;
    disc.visible = p.mainBlur > 0.01; discMat.opacity = 0.75 * p.mainBlur; disc.position.y = Math.sin(p.coneDeg * DEG) * R * 0.55;
    tail.rotation.x = p.tailAngle;
    for (const t of tailPitch) t.rotation.y = p.tilt.pedal * DEG;
    for (const t of tailPitch) t.visible = p.tailBlur < 0.97;
    tdisc.visible = p.tailBlur > 0.01; tdiscMat.opacity = 0.8 * p.tailBlur;
    const demo = p.mode === 'demo';
    // doors
    for (const d of Object.values(doors)) {
      const k = d.kind === 'pilot' ? (d.side < 0 ? p.pilotLeft : p.pilotRight) : (d.side < 0 ? p.doorLeft : p.doorRight);
      if (d.kind === 'pilot') d.pivot.rotation.y = d.side * smooth(k) * PILOT_SWING * DEG;
      else if (d.last !== k) { d.last = k; const o = doorTravel(k); d.ride(o.slide, o.extra); }
    }
    // searchlight: pan about the vertical, tilt down; beam, glow and ground spot when on
    slPan.rotation.y = -p.searchlight.pan * DEG;
    slTilt.rotation.x = -p.searchlight.tilt * DEG;
    const on = !!p.lit.searchlight;
    lensMat.color.setHex(on ? 0xfff3d6 : dimColor(0xfff3d6)); beam.visible = on; slGlow.visible = on;
    group.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
    // pitch links: from the rotating swash ring under each horn up to the horn
    if (links.length) {
      const hp = new THREE.Vector3(), sp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
      for (let k = 0; k < links.length; k++) {
        horns[k].getWorldPosition(hp).applyMatrix4(inv);
        // the point on the rotating ring's top face straight below the horn (in the swashplate's own frame)
        sp.copy(hp).sub(swash.position).applyEuler(new THREE.Euler(-swash.rotation.x, 0, 0)).applyEuler(new THREE.Euler(0, 0, -swash.rotation.z));
        const rr = Math.hypot(sp.x, sp.z), rMax = H_.swashR * 0.92 - 0.012, rMin = H_.sleeveR + 0.02, kk = clamp(rr, rMin, rMax) / (rr || 1);
        sp.set(sp.x * kk, 0.026 + 0.011, sp.z * kk);
        sp.applyEuler(swash.rotation).add(swash.position);
        const l = links[k], len = hp.distanceTo(sp);
        l.position.copy(hp).add(sp).multiplyScalar(0.5); l.scale.set(1, len, 1); l.quaternion.setFromUnitVectors(up, hp.clone().sub(sp).normalize());
        l.userData.ends = [sp.clone(), hp.clone()];
      }
    }
    lens.getWorldPosition(SL_BASE).applyMatrix4(inv);
    slTilt.getWorldQuaternion(tmpQ); tmpQ.premultiply(new THREE.Quaternion().setFromRotationMatrix(inv));
    SL_DIR.set(0, 0, -1).applyQuaternion(tmpQ);
    const h = SL_BASE.y - GROUND_Y, down = -SL_DIR.y, dist = down > 0.05 ? h / down : Infinity;
    const hits = Number.isFinite(dist) && dist < 60;
    if (hits) {
      const at = SL_BASE.clone().addScaledVector(SL_DIR, dist);
      spot.position.set(at.x, GROUND_Y + 0.01, at.z);
      const r = Math.tan(BEAM.half) * dist, along = Math.atan2(SL_DIR.x, SL_DIR.z);
      spot.scale.set(r, r / Math.max(0.2, down), 1); spot.rotation.set(-Math.PI / 2, 0, along);
      aimLine.position.copy(SL_BASE).add(at).multiplyScalar(0.5); aimLine.scale.set(1, dist, 1);
      aimLine.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), SL_DIR.clone().negate());
    }
    spot.visible = on && hits;
    aimLine.visible = demo && on && hits;
    // lights
    for (const [name, l] of Object.entries(LAMP)) {
      const lit = !!p.lit[name];
      l.lens.material.color.setHex(lit ? l.color : dimColor(l.color));
      l.glow.visible = l.core.visible = lit;
      halos.set(name, lit);
      if (l.cone) l.cone.visible = lit;
      if (l.spot) l.spot.visible = lit;
    }
    // inside: avionics light the screens (and, faintly, the panel and the pilots' faces); the dome light (key 6) is
    // its own light and works with the avionics on or off
    const busLit = p.avionicsLit ?? (p.avionics ? 1 : 0);   // one bus: half, both: full (0.6.4)
    if (panelMat) { panelMat.emissive.setHex(busLit ? 0x3a7a9a : 0x000000); panelMat.emissiveIntensity = Math.min(2, p.cabinBright) * busLit; }
    if (panelLight) panelLight.intensity = 0.5 * busLit * p.cabinBright;
    if (domeLight) domeLight.intensity = p.lit.panel ? 1.6 * p.cabinBright : 0;
  }

  return {
    group, anchors, lamps: LAMP, groundY: GROUND_Y, pose, setLivery, materials: M,
    view, parts: { rotor, rotorTilt, disc, tail, tdisc, doors, swash, links, feathers, horns, panelLight, domeLight, landSpot, searchlight: { mount: slMount, pan: slPan, tilt: slTilt, beam, spot, aimLine, lens }, bladeGeo, tbGeo, marks },
    beam: BEAM,
  };
}
