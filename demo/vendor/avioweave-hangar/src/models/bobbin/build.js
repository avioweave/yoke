// build.js - builds Bobbin at one level of detail (BOBBIN_DETAIL): the arched ram-air canopy with its cells, the
// suspension lines cascading down to the risers, the pilot seated in a pod harness, and the optional paramotor
// (back-mounted engine, propeller and round cage). Returns
//   { group, anchors, lamps, groundY, pose(p), setLivery(livery, textures), materials, parts }
import * as THREE from 'three';
import { mergeStill } from '../needle/lod.js';
import { loft } from '../needle/shape.js';
import { glowSprite, dimColor } from '../needle/textures.js';
import { CELLS } from './paint.js';
import { canopyPoint, ribs, riserTops, ROWS, HANG, lerp, clamp, chord, arc } from './shape.js';
import { brakeDrop } from './state.js';

const DEG = Math.PI / 180;
export const PIVOT = new THREE.Vector3(0, 4.2, 0);   // the glider banks and pitches about this point (between pilot and wing)

export const BOBBIN_DETAIL = {
  high: { name: 'high', spanPerCell: 4, loopN: 36, bulge: 1, attachEvery: 2, cascade: 3, brakesEvery: 3, seg: 14, cage: { tube: 72, spokes: 12, rings: [0.24, 0.4, 0.56] }, lens: [10, 6], merge: false },
  medium: { name: 'medium', spanPerCell: 2, loopN: 16, bulge: 1, attachEvery: 4, cascade: 3, brakesEvery: 6, seg: 7, cage: { tube: 32, spokes: 8, rings: [0.4] }, lens: [6, 4], merge: true },
  low: { name: 'low', spanPerCell: 0.25, loopN: 8, bulge: 0, attachEvery: 12, cascade: 1, brakesEvery: 12, seg: 4, cage: { tube: 14, spokes: 4, rings: [] }, lens: [4, 3], merge: true, simple: true },
};

// line colors: sim = what real lines look like (dark, brakes orange); demo = each group its own bright color
const LINE_SIM = { A: 0x4a4f57, B: 0x4a4f57, C: 0x4a4f57, D: 0x4a4f57, brake: 0xd9822b };
const LINE_DEMO = { A: 0xff4d4d, B: 0xffd23f, C: 0x3fd2ff, D: 0x6dff6d, brake: 0xff8c1a };

export function buildBobbinLevel(D) {
  const group = new THREE.Group(); group.name = 'bobbin-' + D.name;
  const rig = new THREE.Group(); rig.name = 'rig'; group.add(rig);   // everything that banks and pitches
  const anchors = {}, LAMP = {};
  const anchor = (name, x, y, z, parent = rig) => { const o = new THREE.Object3D(); o.name = name; o.position.set(x, y, z); parent.add(o); anchors[name] = o; return o; };
  const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...extra });
  const mesh = (geo, mat, parent = rig, name = '') => { const m = new THREE.Mesh(geo, mat); m.name = name; parent.add(m); return m; };
  const role = (m, r) => { m.userData.role = r; return m; };
  const M = {
    canopy: role(std(0xffffff, { roughness: 0.55, side: THREE.DoubleSide }), 'base'),
    harness: role(std(0xffffff, { roughness: 0.7 }), 'stripe'),
    speedbar: role(std(0xffffff, { roughness: 0.5 }), 'stripe'),
    helmet: role(std(0xffffff, { roughness: 0.3 }), 'base'),
    frame: role(std(0xffffff, { roughness: 0.35, metalness: 0.3 }), 'base'),
    cage: role(std(0xffffff, { roughness: 0.4, metalness: 0.2 }), 'accent'),
    riser: role(std(0xffffff, { roughness: 0.8 }), 'accent'),
    suit: std(0x37404c, { roughness: 0.8 }), skin: std(0xc99a7a, { roughness: 0.7 }), dark: std(0x202327, { roughness: 0.7 }),
    metal: std(0xb4bac1, { roughness: 0.3, metalness: 0.5 }), engine: std(0x2b2e33, { roughness: 0.5, metalness: 0.4 }),
    tank: std(0xe9ecef, { roughness: 0.4, transparent: true, opacity: 0.85 }), visor: std(0x1b2a3a, { roughness: 0.1, metalness: 0.3 }),
    blade: std(0x2a2c30, { roughness: 0.5, transparent: true }),
  };

  // ---- canopy: a grid over span s and the airfoil loop v, painted from one picture (u = span, v = loop)
  const spanRings = Math.max(4, Math.round(CELLS * D.spanPerCell));
  const ss = Array.from({ length: spanRings + 1 }, (_, i) => -1 + 2 * i / spanRings);
  const N = D.loopN, loopV = Array.from({ length: N + 1 }, (_, j) => j / N);
  const loopXU = loopV.map((v) => (v < 0.5 ? { x: (1 + Math.cos(Math.PI * 2 * v)) / 2, upper: true } : { x: (1 - Math.cos(Math.PI * (2 * v - 1))) / 2, upper: false }));
  const canopyGeo = new THREE.BufferGeometry();
  const cuv = [], cidx = [];
  for (let i = 0; i < ss.length; i++) for (let j = 0; j <= N; j++) cuv.push((ss[i] + 1) / 2, loopV[j]);
  for (let i = 0; i < ss.length - 1; i++) for (let j = 0; j < N; j++) { const a = i * (N + 1) + j, b = a + 1, c = a + N + 1, d = c + 1; cidx.push(a, c, b, b, c, d); }
  // the two end ribs (wingtips) closed with a fan
  const capBase = ss.length * (N + 1);
  for (const [k, ring] of [[0, 0], [1, ss.length - 1]]) {
    const o = capBase + k * (N + 2);
    for (let j = 0; j <= N; j++) cuv.push(ring / (ss.length - 1), loopV[j]);
    cuv.push(ring / (ss.length - 1), 0.25);
    for (let j = 0; j < N; j++) cidx.push(o + N + 1, o + j, o + j + 1);
  }
  const cposAll = new Float32Array((capBase + 2 * (N + 2)) * 3);
  canopyGeo.setAttribute('position', new THREE.BufferAttribute(cposAll, 3));
  canopyGeo.setAttribute('uv', new THREE.Float32BufferAttribute(cuv, 2));
  canopyGeo.setIndex(cidx);
  const canopy = mesh(canopyGeo, M.canopy, rig, 'canopy'); canopy.userData.keep = true;
  let lastShape = '';
  function shapeCanopy(m) {
    const key = `${m.left.toFixed(4)}|${m.right.toFixed(4)}`;
    if (key === lastShape) return; lastShape = key;
    const P = canopyGeo.attributes.position, a = P.array;
    for (let i = 0; i < ss.length; i++) {
      const s = ss[i], drop = brakeDrop(m, s);
      for (let j = 0; j <= N; j++) { const q = canopyPoint(s, loopXU[j].x, loopXU[j].upper, { drop, bulge: D.bulge }); a.set([q.x, q.y, q.z], (i * (N + 1) + j) * 3); }
    }
    for (const [k, ring] of [[0, 0], [1, ss.length - 1]]) {
      const o = capBase + k * (N + 2), c = new THREE.Vector3();
      for (let j = 0; j <= N; j++) { const src = (ring * (N + 1) + j) * 3; a.copyWithin((o + j) * 3, src, src + 3); c.x += a[src]; c.y += a[src + 1]; c.z += a[src + 2]; }
      c.divideScalar(N + 1); a.set([c.x, c.y, c.z], (o + N + 1) * 3);
    }
    P.needsUpdate = true; canopyGeo.computeVertexNormals(); canopyGeo.computeBoundingSphere();
  }
  anchor('canopy', 0, arc(0).p.y + 0.3, 0.2);

  // ---- risers: two flat straps a side from the carabiners up to where the lines start
  const risers = [];
  for (const side of [-1, 1]) for (const k of ['a', 'r']) {
    const m = mesh(new THREE.BoxGeometry(0.025, 1, 0.006), M.riser, rig, 'riser'); m.userData.keep = true;
    risers.push({ m, side, k });
  }
  const placeBetween = (m, a, b, thick = null) => {
    const d = b.clone().sub(a), len = d.length();
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.scale.set(thick ?? 1, len, thick ?? 1);
  };

  // ---- suspension lines: rows A-D cascade in groups to junctions, then down to the risers; brake lines from the
  // trailing edge to the handles. One LineSegments mesh, rebuilt when the canopy moves.
  const R = ribs(), half = CELLS / 2;
  const lineDefs = [];   // { kind, from: () => point, to } built per pose
  const attachRibs = [];  // per side: rib indices from the middle out, every attachEvery, skipping the very tips
  for (let k = Math.max(1, D.attachEvery / 2 | 0); k < half - 0.5; k += D.attachEvery) attachRibs.push(k);
  const brakeRibs = [];
  for (let k = Math.round(half * 0.2); k <= half; k += D.brakesEvery) brakeRibs.push(Math.min(half, k));
  const rowNames = D.simple ? ['A', 'C'] : ['A', 'B', 'C', 'D'];
  const nLines = (() => {
    let n = 0; const groups = Math.ceil(attachRibs.length / D.cascade);
    n += rowNames.length * 2 * (attachRibs.length + (D.cascade > 1 ? groups : 0));
    const bg = Math.ceil(brakeRibs.length / 3);
    n += 2 * (brakeRibs.length + bg + 1);
    return n + 8;
  })();
  const linePos = new Float32Array(nLines * 6), lineCol = new Float32Array(nLines * 6);
  const lineGeo = new THREE.BufferGeometry();
  lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
  lineGeo.setAttribute('color', new THREE.BufferAttribute(lineCol, 3));
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
  const lines = new THREE.LineSegments(lineGeo, lineMat); lines.name = 'lines'; lines.frustumCulled = false; rig.add(lines);
  let lineKinds = [];
  let lastLines = '', lastMode = '';
  function buildLines(m, hands, mode) {
    const key = `${m.left.toFixed(4)}|${m.right.toFixed(4)}|${m.speedbar.toFixed(4)}|${hands.l.toArray().join()}`;
    const colors = mode === 'demo' ? LINE_DEMO : LINE_SIM;
    if (key === lastLines && mode === lastMode) return;
    lastLines = key; lastMode = mode;
    let n = 0; lineKinds = [];
    const seg = (a, b, kind) => { linePos.set([a.x, a.y, a.z, b.x, b.y, b.z], n * 6); const c = new THREE.Color(colors[kind]); lineCol.set([c.r, c.g, c.b, c.r, c.g, c.b], n * 6); lineKinds.push(kind); n++; };
    for (const side of [-1, 1]) {
      const T = riserTops(side, m.speedbar);
      for (const row of rowNames) {
        const top = row === 'A' || row === 'B' ? T.a : T.r;
        const pts = attachRibs.map((k) => { const s = R[half + side * k], drop = brakeDrop(m, s); return canopyPoint(s, ROWS[row], false, { drop, bulge: 0 }); });
        for (let g = 0; g < pts.length; g += D.cascade) {
          const grp = pts.slice(g, g + D.cascade);
          if (D.cascade > 1) {
            const c = grp.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(grp.length);
            const j = c.clone().lerp(top, 0.3);
            for (const p of grp) seg(p, j, row);
            seg(j, top, row);
          } else for (const p of grp) seg(p, top, row);
        }
      }
      // brakes: trailing edge points -> two cascades -> the handle (through the rear riser's pulley)
      const hand = side < 0 ? hands.l : hands.r, pulley = T.r.clone().add(new THREE.Vector3(0, -0.05, 0.03));
      const te = brakeRibs.map((k) => { const s = R[half + side * k], drop = brakeDrop(m, s); return canopyPoint(s, 0.995, true, { drop, bulge: 0 }); });
      const mainJ = te.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(Math.max(1, te.length)).lerp(pulley, 0.55);
      for (let g = 0; g < te.length; g += 3) {
        const grp = te.slice(g, g + 3), c = grp.reduce((acc, p) => acc.add(p), new THREE.Vector3()).divideScalar(grp.length), j = c.clone().lerp(mainJ, 0.35);
        for (const p of grp) seg(p, j, 'brake');
        seg(j, mainJ, 'brake');
      }
      seg(mainJ, pulley, 'brake'); seg(pulley, hand, 'brake');
    }
    lineGeo.setDrawRange(0, n * 2);
    lineGeo.attributes.position.needsUpdate = true; lineGeo.attributes.color.needsUpdate = true;
  }

  // ---- the pilot, seated in a pod harness, hands on the brake handles
  const seg = D.seg;
  const limb = (r, mat, name) => { const m = mesh(new THREE.CapsuleGeometry(r, 1, Math.max(2, seg / 3 | 0), seg), mat, rig, name); m.userData.keep = true; return m; };
  const setLimb = (m, a, b, r) => {   // a capsule of radius r from a to b (the unit capsule is stretched along its length)
    const d = b.clone().sub(a), len = Math.max(0.01, d.length());
    m.position.copy(a).addScaledVector(d, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
    m.scale.set(1, (len - 0.0) / (1 + 2 * r), 1);
  };
  const P = {
    hip: new THREE.Vector3(0, 1.1, 0.06), chest: new THREE.Vector3(0, 1.5, 0.16), neck: new THREE.Vector3(0, 1.66, 0.2), head: new THREE.Vector3(0, 1.8, 0.21),
    shoulder: (side) => new THREE.Vector3(side * 0.2, 1.58, 0.16), knee: (side) => new THREE.Vector3(side * 0.13, 1.1, -0.38), foot: (side) => new THREE.Vector3(side * 0.14, 0.74, -0.56),
  };
  const torso = limb(0.17, M.suit, 'pilot-torso'); setLimb(torso, P.hip, P.chest, 0.17);
  const neck = limb(0.06, M.skin, 'pilot-neck'); setLimb(neck, P.chest, P.head, 0.06);
  const head = mesh(new THREE.SphereGeometry(0.115, seg, Math.max(4, seg * 0.7 | 0)), M.helmet, rig, 'helmet'); head.position.copy(P.head); head.scale.set(1, 1.08, 1.15); head.userData.keep = true;
  if (!D.simple) {
    const visor = mesh(new THREE.SphereGeometry(0.118, seg, 6, Math.PI * 0.62, Math.PI * 0.76, Math.PI * 0.38, Math.PI * 0.3), M.visor, rig, 'visor');
    visor.position.copy(P.head); visor.scale.copy(head.scale); visor.userData.keep = true;
  }
  const legs = [], podParts = [], legParts = {};
  for (const side of [-1, 1]) {
    const thigh = limb(0.075, M.suit, 'pilot-thigh'), shin = limb(0.06, M.suit, 'pilot-shin');
    // the boot: its ankle at the origin, sole 7.5 cm below, toes forward
    const bg = new THREE.BoxGeometry(0.1, 0.09, 0.24); bg.translate(0, -0.03, -0.06);
    const boot = mesh(bg, M.dark, rig, 'boot'); boot.userData.keep = true;
    legs.push(thigh, shin, boot); legParts[side] = { thigh, shin, boot };
  }
  const arms = { '-1': [], '1': [] };
  for (const side of [-1, 1]) arms[side] = [limb(0.05, M.suit, 'pilot-upper-arm'), limb(0.043, M.suit, 'pilot-forearm'), mesh(new THREE.SphereGeometry(0.045, seg, 5), M.dark, rig, 'glove')];
  arms['-1'][2].userData.keep = arms['1'][2].userData.keep = true;
  // harness: a seat board, a back protector, side shells and a pod around the legs; a reserve container in front
  {
    const box = (w, h, d, mat, pos, rx = 0, name = 'harness') => { const m = mesh(new THREE.BoxGeometry(w, h, d, 1, 1, 1), mat, rig, name); m.position.copy(pos); m.rotation.x = rx; return m; };
    box(0.44, 0.05, 0.46, M.harness, new THREE.Vector3(0, 0.98, -0.02), 0.08, 'harness-seat');   // just under the thighs
    box(0.46, 0.62, 0.17, M.harness, new THREE.Vector3(0, 1.32, 0.3), -0.32, 'harness-back');
    if (!D.simple) {
      for (const side of [-1, 1]) box(0.05, 0.32, 0.5, M.harness, new THREE.Vector3(side * 0.24, 1.12, 0.05), 0.1, 'harness-side');
      // the pod (free flight only): a streamlined cocoon round the legs from the seat to past the feet; with a
      // paramotor the pilot flies an open seat harness, legs free to run for the take-off
      const podRings = [];
      const steps = Math.max(4, seg), around = Math.max(6, seg + 2);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, z = lerp(0.08, -0.82, t), y = lerp(1.04, 0.86, t) - 0.04 * Math.sin(Math.PI * t);
        const w = 0.25 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.18 + t * 0.9)), 0.5), h = 0.17 * Math.pow(Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.88)), 0.5);
        podRings.push(Array.from({ length: around }, (_, j) => { const a = j / around * Math.PI * 2; return new THREE.Vector3(Math.cos(a) * w, y + Math.sin(a) * h, z); }));
      }
      const podMesh = mesh(loft(podRings, { capStart: true, capEnd: true }), M.harness, rig, 'harness-pod'); podMesh.userData.keep = true;
      podParts.push(podMesh);
      box(0.24, 0.12, 0.2, M.dark, new THREE.Vector3(0, 1.18, -0.14), 0.2, 'reserve');
      for (const side of [-1, 1]) {   // shoulder straps up to the carabiners
        const st = mesh(new THREE.BoxGeometry(0.04, 1, 0.012), M.dark, rig, 'strap'); placeBetween(st, new THREE.Vector3(side * 0.16, 1.55, 0.2), new THREE.Vector3(side * HANG.x, HANG.y, HANG.z));
      }
    }
  }
  // speed bar: a bar in front of the feet on two lines up to the front risers; pushing it moves it forward and down
  const speedbar = mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.4, Math.max(4, seg / 2 | 0)), M.speedbar, rig, 'speed-bar'); speedbar.rotation.z = Math.PI / 2; speedbar.userData.keep = true;
  // the feet push the bar (legPose): at 0 they rest and the bar hangs just in front of the toes; to 0.3 they lift
  // and the heels hook onto it with the knees bent; from there to 1 the knees extend and the bar goes forward and
  // down with the heels on it. Two-bone IK, the knee bending up as when seated (the same idea as the hands on the
  // brake handles).
  const hipOf = (side) => P.hip.clone().add(new THREE.Vector3(side * 0.11, 0, 0));
  const L1 = hipOf(1).distanceTo(P.knee(1)), L2 = P.knee(1).distanceTo(P.foot(1));
  const BAR_REST = new THREE.Vector3(0, 0.78, -0.78);           // hanging just in front of the resting toes
  const reachPt = (k, down) => { const d = new THREE.Vector3(0, -down, -1).normalize(); return P.hip.clone().addScaledVector(d, k * (L1 + L2)); };
  const SOLE = new THREE.Vector3(0, -0.075 - 0.014, -0.02);      // the bar's center below the ankle when the heel is on it
  // the bar where the heels hook on (ankles at 72 % of the leg's reach, knees bent) and at full push (96 %)
  const ENGAGE = reachPt(0.72, 0.25).add(SOLE), FULL = reachPt(0.96, 0.3).add(SOLE);   // (legs out level enough to clear the seat's front edge)
  /** { bar, feet: { -1, 1 } } for a speed bar setting (model frame of the rig). */
  function legPose(sb) {
    const t = clamp(sb / 0.3), u = clamp((sb - 0.3) / 0.7), sm = t * t * (3 - 2 * t);
    const barC = sb <= 0.3 ? BAR_REST.clone().lerp(ENGAGE, sm) : ENGAGE.clone().lerp(FULL, u);
    const feet = {};
    for (const side of [-1, 1]) {
      const onBar = barC.clone().add(new THREE.Vector3(side * 0.14, 0, 0)).sub(SOLE);   // the ankle that puts the heel on the bar
      feet[side] = sb <= 0.3 ? P.foot(side).lerp(onBar, sm) : onBar;
    }
    return { bar: barC, feet };
  }
  /** Two-bone IK: the knee for hip -> ankle, bending up (+y). */
  function kneeFor(hip, ankle) {
    const d = ankle.clone().sub(hip), len = Math.min(d.length(), L1 + L2 - 1e-4), dir = d.normalize();
    const a = (L1 * L1 + len * len - L2 * L2) / (2 * len), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    const side = new THREE.Vector3(1, 0, 0), up = new THREE.Vector3().crossVectors(dir, side).normalize();
    if (up.y < 0) up.negate();
    return hip.clone().addScaledVector(dir, a).addScaledVector(up, h);
  }
  function placeLegs(sb) {
    const L = legPose(sb), out = { bar: L.bar, legs: {} };
    for (const side of [-1, 1]) {
      const hip = hipOf(side), ankle = L.feet[side], knee = kneeFor(hip, ankle), { thigh, shin, boot } = legParts[side];
      setLimb(thigh, hip, knee, 0.075); setLimb(shin, knee, ankle, 0.06);
      // the boot turns with the shin (toes come up as the leg straightens)
      const rest = P.foot(side).sub(P.knee(side)).normalize(), now = ankle.clone().sub(knee).normalize();
      boot.position.copy(ankle); boot.quaternion.setFromUnitVectors(rest, now);
      out.legs[side] = { hip, knee, ankle };
    }
    return out;
  }
  anchor('pilot', 0, 1.5, 0.1);
  anchor('harness', 0, 1.1, 0.25);

  // ---- paramotor: frame, engine, tank, propeller and the round cage, hung from the carabiners by two arms
  const motor = new THREE.Group(); motor.name = 'paramotor'; rig.add(motor);
  const C = new THREE.Vector3(0, 1.2, 0.66), CAGE_R = 0.7, PROP_R = 0.62, cage = { parts: [] };
  {
    const tube = (pts, r, mat, name, segs = 12) => mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), D.simple ? 3 : segs, r, D.simple ? 3 : 6), mat, motor, name);
    for (const side of [-1, 1]) {
      tube([new THREE.Vector3(side * 0.2, 0.74, 0.36), new THREE.Vector3(side * 0.2, 1.2, 0.38), new THREE.Vector3(side * 0.18, 1.66, 0.36)], 0.015, M.frame, 'frame');
      // the arm: from the frame forward and up to the carabiner
      tube([new THREE.Vector3(side * 0.2, 1.05, 0.36), new THREE.Vector3(side * 0.3, 1.2, 0.18), new THREE.Vector3(side * 0.26, 1.42, 0.04), new THREE.Vector3(side * HANG.x, HANG.y, HANG.z)], 0.014, M.frame, 'arm');
    }
    tube([new THREE.Vector3(-0.2, 0.9, 0.37), new THREE.Vector3(0.2, 0.9, 0.37)], 0.013, M.frame, 'frame', 2);
    tube([new THREE.Vector3(-0.2, 1.5, 0.37), new THREE.Vector3(0.2, 1.5, 0.37)], 0.013, M.frame, 'frame', 2);
    const eng = new THREE.CylinderGeometry(0.1, 0.11, 0.2, D.simple ? 6 : 16); eng.rotateX(Math.PI / 2); eng.translate(0, 1.18, 0.47); mesh(eng, M.engine, motor, 'engine');
    if (!D.simple) {
      for (let k = 0; k < 5; k++) { const fin = new THREE.BoxGeometry(0.26, 0.012, 0.12); fin.translate(0, 1.27 + k * 0.022, 0.46); mesh(fin, M.engine, motor, 'cylinder-fin'); }
      const ex = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.08, 1.12, 0.5), new THREE.Vector3(0.22, 0.98, 0.5), new THREE.Vector3(0.18, 0.86, 0.56)]), 10, 0.025, 8);
      mesh(ex, M.metal, motor, 'exhaust');
    }
    const tank = new THREE.BoxGeometry(0.34, 0.16, 0.2, 1, 1, 1); tank.translate(0, 0.76, 0.42); mesh(tank, M.tank, motor, 'fuel-tank');
    const hubG = new THREE.CylinderGeometry(0.04, 0.05, 0.1, D.simple ? 6 : 12); hubG.rotateX(Math.PI / 2); hubG.translate(C.x, C.y, C.z - 0.06); mesh(hubG, M.metal, motor, 'prop-hub');
    // the cage (0.6.3): nothing enters the propeller's disc. The main hoop rings the prop plane 8 cm outside the
    // blade tips; the spokes run from the frame to a front ring 10+ cm ahead of the prop plane; straight struts join
    // the front ring, the hoop and a rear ring outside the disc; the net is on the rear ring, 12 cm behind the
    // blades. Each part records its centerline (cage.parts) so the clearance test measures exact distances.
    const ZP = C.z - 0.02, ZF = ZP - 0.14, ZR = ZP + 0.16;
    const ring = (z, r, name) => { const g = new THREE.TorusGeometry(CAGE_R, r, D.simple ? 3 : 6, D.cage.tube); g.translate(C.x, C.y, z); mesh(g, M.cage, motor, name); cage.parts.push({ kind: 'ring', name, c: new THREE.Vector3(C.x, C.y, z), R: CAGE_R, r }); };
    ring(ZP, 0.016, 'cage-hoop');
    if (!D.simple) { ring(ZF, 0.011, 'cage-ring-front'); ring(ZR, 0.011, 'cage-ring-rear'); }   // (far away: spokes and struts meet without the front ring)
    const tubeBetween = (a, b, r, name) => { const sp = mesh(new THREE.CylinderGeometry(r, r, 1, 4), M.cage, motor, name); placeBetween(sp, a, b); cage.parts.push({ kind: 'segment', name, a: a.clone(), b: b.clone(), r }); };
    for (let k = 0; k < D.cage.spokes; k++) {
      const a = k / D.cage.spokes * Math.PI * 2, at = (r, z) => new THREE.Vector3(C.x + Math.cos(a) * r, C.y + Math.sin(a) * r, z);
      tubeBetween(at(0.22, 0.4), at(CAGE_R, ZF), 0.008, 'cage-spoke');
      tubeBetween(at(CAGE_R, ZF), at(CAGE_R, D.simple ? ZP : ZR), 0.007, 'cage-strut');
    }
    if (D.cage.rings.length) {
      const pts = [];
      for (const r of D.cage.rings) for (let k = 0; k < 48; k++) {
        const a0 = k / 48 * Math.PI * 2, a1 = (k + 1) / 48 * Math.PI * 2;
        pts.push(C.x + Math.cos(a0) * r, C.y + Math.sin(a0) * r, ZR, C.x + Math.cos(a1) * r, C.y + Math.sin(a1) * r, ZR);
      }
      for (let k = 0; k < 24; k++) { const a = k / 24 * Math.PI * 2; pts.push(C.x + Math.cos(a) * 0.12, C.y + Math.sin(a) * 0.12, ZR, C.x + Math.cos(a) * CAGE_R, C.y + Math.sin(a) * CAGE_R, ZR); }
      const ng = new THREE.BufferGeometry(); ng.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const net = new THREE.LineSegments(ng, new THREE.LineBasicMaterial({ color: 0x9aa1a9, transparent: true, opacity: 0.55 })); net.name = 'cage-net'; motor.add(net);
      for (let i = 0; i < pts.length; i += 6) cage.parts.push({ kind: 'segment', name: 'cage-net', a: new THREE.Vector3(pts[i], pts[i + 1], pts[i + 2]), b: new THREE.Vector3(pts[i + 3], pts[i + 4], pts[i + 5]), r: 0.002 });
    }
  }
  const prop = new THREE.Group(); prop.name = 'propeller'; prop.position.copy(C).add(new THREE.Vector3(0, 0, -0.02)); motor.add(prop);
  {
    // two blades: a slim tapered, twisted shape along +x / -x
    const st = D.simple ? 2 : 8, pos = [], idx = [];
    for (let i = 0; i <= st; i++) {
      const r = lerp(0.05, PROP_R, i / st), ch = lerp(0.09, 0.04, i / st), tw = lerp(30, 10, i / st) * DEG;
      for (const [cx, t] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) { const lz = cx * ch, ly = (t - 0.5) * 0.012; pos.push(r, ly * Math.cos(tw) - lz * Math.sin(tw), ly * Math.sin(tw) + lz * Math.cos(tw)); }
    }
    for (let i = 0; i < st; i++) for (let k = 0; k < 4; k++) { const a = i * 4 + k, b = i * 4 + (k + 1) % 4, c = a + 4, d = b + 4; idx.push(a, b, c, b, d, c); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    for (const turn of [0, Math.PI]) { const b = new THREE.Mesh(g, M.blade); b.name = 'prop-blade'; b.rotation.z = turn; b.material.side = THREE.DoubleSide; prop.add(b); }
  }
  const discMat = new THREE.MeshBasicMaterial({ color: 0x30343a, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  const disc = new THREE.Mesh(new THREE.RingGeometry(0.06, PROP_R, D.simple ? 12 : 40), discMat); disc.name = 'prop-disc'; disc.position.copy(prop.position); disc.visible = false; disc.userData.keep = true; motor.add(disc);
  const propRing = new THREE.Mesh(new THREE.TorusGeometry(PROP_R, 0.012, 4, D.simple ? 12 : 48), new THREE.MeshBasicMaterial({ color: 0xff8c1a, toneMapped: false, transparent: true, opacity: 0.9 }));
  propRing.name = 'prop-arc'; propRing.position.copy(prop.position); propRing.visible = false; propRing.userData.keep = true; motor.add(propRing);
  anchor('paramotor', 0, 1.2, 0.5, motor);

  // ---- lights: small nav lights on the cage sides (or the harness without a motor), a strobe on top
  const lamp = (name, pos, color, size, parent) => {
    const l = D.simple ? null : mesh(new THREE.SphereGeometry(0.022, D.lens[0], D.lens[1]), new THREE.MeshBasicMaterial({ color: dimColor(color), toneMapped: false }), parent, name + '-lens');
    if (l) { l.position.copy(pos); l.userData.keep = true; }
    const glow = glowSprite(color, size); glow.position.copy(pos); parent.add(glow);
    const core = glowSprite(color, size * 0.42, THREE.NormalBlending); core.position.copy(pos); parent.add(core);
    LAMP[name] = { lens: l, glow, core, color, parent };
  };
  lamp('navLeft', new THREE.Vector3(-CAGE_R - 0.03, C.y, C.z - 0.02), 0xff2a1f, 0.5, motor);
  lamp('navRight', new THREE.Vector3(CAGE_R + 0.03, C.y, C.z - 0.02), 0x22ff55, 0.5, motor);
  lamp('strobe', new THREE.Vector3(0, C.y + CAGE_R + 0.04, C.z - 0.02), 0xffffff, 1.2, motor);
  const free = new THREE.Group(); free.name = 'free-flight-lights'; rig.add(free);
  lamp('navLeftHarness', new THREE.Vector3(-0.27, 1.15, 0.12), 0xff2a1f, 0.4, free);
  lamp('navRightHarness', new THREE.Vector3(0.27, 1.15, 0.12), 0x22ff55, 0.4, free);
  lamp('strobeHelmet', new THREE.Vector3(0, P.head.y + 0.14, P.head.z + 0.02), 0xffffff, 1.0, free);

  if (D.merge) { mergeStill(rig); mergeStill(motor); }

  function setLivery(livery, { canopyTex }) {
    const c = livery.colors;
    M.canopy.map = canopyTex; M.canopy.needsUpdate = true;
    M.harness.color.setHex(c.primary); M.speedbar.color.setHex(c.primary);
    M.helmet.color.setHex(c.base); M.frame.color.setHex(c.base);
    M.cage.color.setHex(c.accent); M.riser.color.setHex(c.accent);
  }

  // ---- pose
  const groundY = 0;
  const hands = { l: new THREE.Vector3(), r: new THREE.Vector3() };
  let legState = placeLegs(0);
  function pose(p) {
    const m = p.motion;
    // the whole glider banks (brake difference) and pitches (flare, speed bar) about PIVOT
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(p.attitude.pitch * DEG, 0, -p.attitude.bank * DEG, 'ZXY'));
    rig.quaternion.copy(q); rig.position.copy(PIVOT).sub(PIVOT.clone().applyQuaternion(q));
    shapeCanopy(m);
    // hands: on the brake handles by the rear risers, pulled down toward the hips
    for (const side of [-1, 1]) {
      const pull = side < 0 ? m.left : m.right, T = riserTops(side, m.speedbar);
      const hand = new THREE.Vector3(side * 0.3, lerp(1.78, 1.12, pull), lerp(0.08, 0.16, pull));
      (side < 0 ? hands.l : hands.r).copy(hand);
      const sh = P.shoulder(side), elbow = sh.clone().lerp(hand, 0.5).add(new THREE.Vector3(side * 0.12, -0.08 + 0.08 * pull, 0.06));
      const [ua, fa, gl] = arms[side];
      setLimb(ua, sh, elbow, 0.05); setLimb(fa, elbow, hand, 0.043); gl.position.copy(hand);
      // risers: from the carabiner up to the line attachment, the front one shortened by the speed bar
      for (const r of risers) if (r.side === side) placeBetween(r.m, T.hang, r.k === 'a' ? T.a : T.r);
    }
    legState = placeLegs(m.speedbar); speedbar.position.copy(legState.bar);
    buildLines(m, hands, p.mode);
    // paramotor
    motor.visible = p.paramotor; free.visible = !p.paramotor;
    for (const m of podParts) m.visible = !p.paramotor;
    for (const m of legs) m.visible = !!(p.paramotor || D.simple);
    prop.rotation.z = -p.propAngle;
    prop.children.forEach((b) => { b.visible = p.propBlur < 0.97; });
    M.blade.opacity = 1 - 0.8 * p.propBlur;
    disc.visible = p.propBlur > 0.01; discMat.opacity = 0.45 * p.propBlur;
    propRing.visible = p.mode === 'demo' && p.paramotor && p.rpm > 0;
    for (const [name, l] of Object.entries(LAMP)) {
      const base = name.replace(/Harness|Helmet/, ''), lit = !!p.lit[base];
      if (l.lens) l.lens.material.color.setHex(lit ? l.color : dimColor(l.color));
      l.glow.visible = l.core.visible = lit;
    }
  }

  return {
    group, anchors, lamps: LAMP, groundY, pose, setLivery, materials: M,
    parts: { rig, canopy, lines, motor, prop, disc, propRing, risers, speedbar, free, cage, lineKinds: () => lineKinds.slice() },
    legs: () => legState, legLengths: { thigh: L1, shin: L2 }, PROP_R,
    lineCount: () => lineGeo.drawRange.count / 2,
  };
}
