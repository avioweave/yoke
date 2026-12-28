// low.js - Needle at the low level of detail: a few hundred triangles for far away. The same outline as the other
// levels (it uses the same section, wing and tail numbers with very few points). The fuselage keeps the paint
// texture and the wings and tail keep the wing paint picture (so every paint pattern looks the same at every level);
// the canopy, spinner, gear and blades have their colors baked into the mesh (vertex colors). Still moving: gear,
// propeller, flaps, ailerons, elevator with its trim tab, rudder. Lights are glow sprites only. No cabin, cowl
// flaps, doors, pitot tube, de-ice boots or registration marks: at this distance they would be a pixel or two.
import * as THREE from 'three';
import {
  lerp, Z0, Z1, bodyPoint, paintUV, canopyEdge, glassY, CABIN, DIHEDRAL, WING, wingChord, wingLE, wingY, wingSurfaceY,
  wingHingePoint, GAP, FLAP, AILERON, STAB, ELEV, TAB, FIN, RUDDER, stabPlace, finPlace, loft, wingRings, tailLoft,
  surfacePatch, makeHinge, surfaceUV, SPINNER, THRUST_Y, spinnerProfile,
} from './shape.js';
import { propDiscTexture, glowSprite } from './textures.js';
import { bladeGeometry, tintBladeTips, propBootGeometry, PROP_BOOT } from './prop.js';
import { CANOPY_FRONT, CANOPY_REAR, CANOPY_SPLIT, CANOPY_SLIDE, hoodOffset, glassGeometry } from './canopy.js';
import { mergeGeometries } from './lod.js';
import { fixture, BEACON_X } from './lights.js';
import { MAIN_S, MAIN_LEG, MAIN_X, NOSE_Z, NOSE_FAIRING, MAIN_FAIRING } from './wells.js';
import { haloDriver } from './halo.js';
import { bootRings } from './boots.js';
import { addLiveryShader } from '../../common/livery-design.js';
import { NOSE_END } from './livery-uv.js';
import { detailUniforms, sharedDetail, addDetailShader, ensureDetailUv, surfaceDetailSwitch } from './surface-detail.js';

const DEG = Math.PI / 180;
const FIXED = { boot: 0x26292d, glass: 0x56616c, metal: 0xc9ced5, tire: 0x3c4046, dark: 0x2a2e33, lensClear: 0xdfe6ec, navRed: 0xc0241c, navGreen: 0x1f9a40, beaconRed: 0xb01a1a };
const UV_WING = surfaceUV('wing'), UV_TAIL = surfaceUV('tail'), UV_FIN = surfaceUV('fin');

export function buildLow({ trimTabColor = null, liveryU = null, detailShared = sharedDetail() } = {}) {
  const group = new THREE.Group(); group.name = 'needle-low';
  const anchors = {}, LAMP = {};
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 });
  const skin = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.5, metalness: 0.05 });
  const surf = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05 });
  const tabMat = trimTabColor == null ? surf : new THREE.MeshStandardMaterial({ color: trimTabColor, roughness: 0.5 });
  skin.userData.livery = 'skin'; surf.userData.livery = 'surface';   // mask liveries (livery-uv.js)
  if (liveryU) { addLiveryShader(skin, liveryU); addLiveryShader(surf, liveryU); }
  // surface detail at this distance: the paint finish per slot only (no seams), the same as the other levels
  const DU = { skin: detailUniforms(null, { shared: detailShared }), surf: detailUniforms(null, { shared: detailShared }) };
  addDetailShader(skin, DU.skin, { livery: !!liveryU }); addDetailShader(surf, DU.surf, { livery: !!liveryU });
  const colored = [];   // { geometry, keys } for recoloring when the livery changes
  // give a geometry a color key ('spinner' or one of FIXED) and drop its uv
  const key = (g, k) => { g.deleteAttribute('uv'); g.userData.keys = new Array(g.attributes.position.count).fill(k); return g; };
  const paintable = (g) => {
    const keys = g.userData.keys;
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(keys.length * 3), 3));
    colored.push({ geometry: g, keys });
    return g;
  };
  const combine = (geos) => { const g = mergeGeometries(geos); g.userData.keys = geos.flatMap((x) => x.userData.keys); g.computeVertexNormals(); return paintable(g); };

  // ---- fuselage: 8 sides, 7 stations, capped at both ends, keeps the paint texture
  // plus a ring at the cowl's aft edge (the nose / body seam of a mask livery)
  const rings = [...Array.from({ length: 7 }, (_, i) => lerp(Z0, Z1, i / 6)), NOSE_END].sort((a, b) => a - b).map((z) => Array.from({ length: 8 }, (_, j) => bodyPoint(z, (j / 8) * Math.PI * 2 + Math.PI / 8)));
  const fuse = new THREE.Mesh(loft(rings, { capStart: true, capEnd: true, uv: paintUV }), skin); fuse.name = 'fuselage'; group.add(fuse);

  // ---- canopy and spinner: one vertex-colored mesh
  const still = [];
  still.push(key(glassGeometry(CANOPY_FRONT, CANOPY_SPLIT, 2, 4), 'glass'));   // windscreen
  // the sliding hood: its own small mesh, moved by pose()
  const hood = new THREE.Mesh(paintable(key(glassGeometry(CANOPY_SPLIT, CANOPY_REAR, 3, 4), 'glass')), mat); hood.name = 'canopy-hood'; group.add(hood);
  const spin = new THREE.LatheGeometry(spinnerProfile(3).reverse(), 6); spin.rotateX(Math.PI / 2); spin.translate(0, THRUST_Y, SPINNER.z);   // the same ogive
  still.push(key(spin, 'spinner'));
  // de-ice boots: the same black leading-edge bands as the other levels (boots.js), flat
  // the black de-ice boots: their own small mesh in the same rubber material as the other levels (a matte 0.85
  // roughness; baked into the shinier still-parts mesh they read 20 levels lighter than high), glowing in Show systems
  const bootMat = new THREE.MeshStandardMaterial({ color: FIXED.boot, roughness: 0.85, metalness: 0.08, emissive: 0x000000 });
  { const bg = mergeGeometries(bootRings({ rows: 1, n: 8 }).map((b) => loft(b.rings))); bg.computeVertexNormals(); const bm = new THREE.Mesh(bg, bootMat); bm.name = 'deice-boot'; group.add(bm); }
  const stillMesh = new THREE.Mesh(combine(still), mat); stillMesh.name = 'still-parts'; group.add(stillMesh);
  still.forEach((g) => g.dispose());

  // ---- fixed wings, wingtips, stabilizer and fin: one mesh with the wing paint picture
  const fixed = [];
  for (const side of [-1, 1]) {
    const cut = FLAP.x - GAP / 2;
    for (const [s0, s1, to] of [[WING.root, FLAP.s0, 1], [FLAP.s0, FLAP.s1, cut], [FLAP.s1, AILERON.s0, 1], [AILERON.s0, AILERON.s1, cut], [AILERON.s1, WING.tipStart, 1]]) {
      fixed.push(loft(wingRings(side, s0, s1, 1, { to, n: 3 }), { capStart: true, capEnd: true, uv: UV_WING }));
    }
    fixed.push(loft(wingRings(side, WING.tipStart, WING.span, 1, { tipRound: true, n: 3 }), { capStart: true, capEnd: true, uv: UV_WING }));
    fixed.push(tailLoft({ place: stabPlace(side), s1: STAB.span, chord: STAB.chord, le: STAB.le, t: STAB.t, steps: 1, n: 3, uv: UV_TAIL }));
  }
  fixed.push(tailLoft({ place: finPlace, s1: FIN.span, chord: FIN.chord, le: FIN.le, t: FIN.t, steps: 1, n: 3, uv: UV_FIN }));
  const fixedMesh = new THREE.Mesh(mergeGeometries(fixed), surf); fixedMesh.name = 'wings-and-tail'; group.add(fixedMesh);
  fixed.forEach((g) => g.dispose());

  // ---- moving surfaces (same hinge lines as the other levels)
  const parts = { flaps: {}, ailerons: {}, elevators: {} };
  let tab = null;
  for (const side of [-1, 1]) {
    const k = side < 0 ? 'left' : 'right';
    const surface = (S, name, want) => {
      const x0 = S.x + GAP / 2, s0 = S.s0 + 0.01, s1 = S.s1 - 0.01;
      const h = makeHinge(group, wingHingePoint(side, s0, x0), wingHingePoint(side, s1, x0), wingHingePoint(side, (s0 + s1) / 2, 1), want, `${name}-${k}-hinge`);
      h.add(new THREE.Mesh(loft(wingRings(side, s0, s1, 1, { from: x0, n: 2 }), { capStart: true, capEnd: true, uv: UV_WING }), surf)).name = `${name}-${k}`;
      return h;
    };
    parts.flaps[k] = surface(FLAP, 'flap', new THREE.Vector3(0, -1, 0));
    parts.ailerons[k] = surface(AILERON, 'aileron', new THREE.Vector3(0, 1, 0));
    const place = stabPlace(side), a = place(0, ELEV.le(0), 0), b = place(STAB.span, ELEV.le(STAB.span), 0);
    const h = makeHinge(group, a, b, place(0.8, ELEV.le(0.8) + ELEV.chord(0.8), 0), new THREE.Vector3(0, 1, 0), `elevator-${k}-hinge`);
    const piece = (s0, s1, from, to) => tailLoft({ place, s0, s1, chord: ELEV.chord, le: ELEV.le, t: ELEV.t, steps: 1, from, to, n: 2, uv: UV_TAIL });
    if (side > 0) h.add(new THREE.Mesh(piece(0, STAB.span, 0, 1), surf)).name = 'elevator';
    else {
      const ps = [piece(0, TAB.s0, 0, 1), piece(TAB.s0, TAB.s1, 0, TAB.x - GAP / 2), piece(TAB.s1, STAB.span, 0, 1)];
      const e = new THREE.Mesh(mergeGeometries(ps), surf); e.name = 'elevator'; h.add(e);
      ps.forEach((g) => g.dispose());
      const x0 = TAB.x + GAP / 2, s0 = TAB.s0 + 0.01, s1 = TAB.s1 - 0.01, mid = (s0 + s1) / 2;
      tab = makeHinge(h.group, place(s0, ELEV.le(s0) + x0 * ELEV.chord(s0), 0), place(s1, ELEV.le(s1) + x0 * ELEV.chord(s1), 0), place(mid, ELEV.le(mid) + ELEV.chord(mid), 0), new THREE.Vector3(0, -1, 0), 'trim-tab-hinge', a);
      tab.add(new THREE.Mesh(tailLoft({ place, s0, s1, chord: ELEV.chord, le: ELEV.le, t: ELEV.t, steps: 1, from: x0, n: 2, uv: UV_TAIL }), tabMat)).name = 'trim-tab';
    }
    parts.elevators[k] = h;
  }
  const ra = finPlace(0, RUDDER.le(0), 0), rb = finPlace(FIN.span, RUDDER.le(FIN.span), 0);
  const rudder = makeHinge(group, ra, rb, finPlace(0.5, RUDDER.le(0.5) + RUDDER.chord(0.5), 0), new THREE.Vector3(1, 0, 0), 'rudder-hinge');
  rudder.add(new THREE.Mesh(tailLoft({ place: finPlace, s1: FIN.span, chord: RUDDER.chord, le: RUDDER.le, t: RUDDER.t, steps: 1, n: 3, uv: UV_FIN }), surf)).name = 'rudder';

  // ---- gear: a box leg and a short 8-sided wheel per leg (same pivots and lengths as the other levels)
  const WHEEL_R = 0.21, NOSE_R = 0.17;
  // the wheel fairings too (the same shells as the other levels, 6 x 2 facets, in the fairing color: gear-paint.js)
  const legGeo = (len, wheelR, wheelX, w, F) => {
    const leg = key(new THREE.BoxGeometry(0.06, len, 0.06), 'metal'); leg.translate(0, -len / 2, 0);
    const wh = key(new THREE.CylinderGeometry(wheelR, wheelR, w, 8), 'tire'); wh.rotateZ(Math.PI / 2); wh.translate(wheelX, -len, 0);
    const sh = new THREE.SphereGeometry(1, 6, 2, 0, Math.PI * 2, 0, Math.PI * F.cover);
    sh.scale(F.x, F.r ? F.y * wheelR : F.y, F.r ? F.z * wheelR : F.z); sh.translate(wheelX, -len, F.dz || 0); key(sh, 'fairing');
    const g = combine([leg, wh, sh]); leg.dispose(); wh.dispose(); sh.dispose(); return g;
  };
  const mains = {};
  for (const side of [-1, 1]) {
    const k = side < 0 ? 'left' : 'right', pivot = new THREE.Group();
    pivot.position.set(side * MAIN_S, wingSurfaceY(MAIN_S, MAIN_X, false) + 0.035, wingLE(MAIN_S) + MAIN_X * wingChord(MAIN_S));
    const m = new THREE.Mesh(legGeo(MAIN_LEG, WHEEL_R, -side * 0.055, 0.12, { ...MAIN_FAIRING, r: true }), mat); m.name = `gear-${k}`; pivot.add(m);
    group.add(pivot); mains[k] = pivot;
  }
  const groundY = mains.left.position.y - MAIN_LEG - WHEEL_R;
  const nosePivot = new THREE.Group(); nosePivot.position.set(0, 0.98, NOSE_Z); group.add(nosePivot);
  const noseLeg = nosePivot.position.y - groundY - NOSE_R;
  { const m = new THREE.Mesh(legGeo(noseLeg, NOSE_R, 0, 0.1, NOSE_FAIRING), mat); m.name = 'gear-nose'; nosePivot.add(m); }

  // ---- propeller: the same sculpted blade with very few points (prop.js), and the blur disc when it turns fast
  const prop = new THREE.Group(); prop.name = 'propeller'; prop.position.set(0, THRUST_Y, SPINNER.z); group.add(prop);
  const blades = new THREE.Group(); blades.position.z = -0.12; prop.add(blades);
  let bladesGeo = null;
  {
    const one = bladeGeometry({ stations: 4, half: 2 }), two = one.clone(); two.rotateZ(Math.PI);
    const g = mergeGeometries([one, two]); g.computeVertexNormals();
    const f = one.userData.isTip; g.userData.isTip = new Uint8Array([...f, ...f]); bladesGeo = g;
    one.dispose(); two.dispose();
    blades.add(new THREE.Mesh(g, mat)).name = 'blades';
  }
  const discMat = new THREE.MeshBasicMaterial({ map: propDiscTexture(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const disc = new THREE.Mesh(new THREE.CircleGeometry(0.97, 12), discMat); disc.position.z = -0.12; disc.visible = false; prop.add(disc);
  // the propeller's heater boots (both blades, one small mesh) and the prop-heat ring on the disc, as on the other levels
  const propBoot = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.95, emissive: 0x000000 });
  { const a = propBootGeometry({ stations: 1, half: 2 }), b = a.clone(); b.rotateZ(Math.PI); const m = new THREE.Mesh(mergeGeometries([a, b]), propBoot); m.name = 'prop-boot'; blades.add(m); }
  const heatRingMat = new THREE.MeshBasicMaterial({ color: 0x4fc3ff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false });
  const heatRing = new THREE.Mesh(new THREE.RingGeometry(PROP_BOOT.r0, PROP_BOOT.r1, 8), heatRingMat); heatRing.position.z = -0.122; heatRing.visible = false; heatRing.name = 'prop-heat-ring'; prop.add(heatRing);

  // ---- lights: the same fixtures as the other levels (lights.js), coarse and with their colors baked in (clear
  // covers read as pale glass, the red and green lamps inside them, the red beacon dome), plus a glow when lit
  const fixtures = [];
  const view = { lightSeen: {}, lightWhy: {} }, halos = haloDriver(group, view);
  const lamp = (name, kind, pos, color, size, parent = group, side = 1, lampKey = 'lensClear') => {
    const f = fixture(kind, { seg: 4, side, coarse: true });
    if (parent === group) for (const [g, k] of [[f.cover, 'lensClear'], [f.base, 'dark'], [lampKey !== 'lensClear' ? f.lamp : null, lampKey]]) if (g && (k !== 'lensClear' || g === f.cover || kind === 'beacon')) { g.translate(pos.x, pos.y, pos.z); fixtures.push(key(g, k)); }
    const glow = glowSprite(color, size * 1.4); glow.position.copy(pos).add(f.lampAt); parent.add(glow);
    glow.material.depthTest = true; halos.attach(name, [glow]);
    LAMP[name] = { glow, color };
  };
  const tipZ = (k) => wingLE(WING.span) + k * wingChord(WING.span);
  lamp('navLeft', 'nav', new THREE.Vector3(-WING.span + 0.005, wingY(WING.span), tipZ(0.12)), 0xff2a1f, 0.9, group, -1, 'navRed');
  lamp('navRight', 'nav', new THREE.Vector3(WING.span - 0.005, wingY(WING.span), tipZ(0.12)), 0x22ff55, 0.9, group, 1, 'navGreen');
  lamp('strobeLeft', 'strobe', new THREE.Vector3(-WING.span + 0.003, wingY(WING.span) + 0.004, tipZ(0.58)), 0xffffff, 1.6, group, -1);
  lamp('strobeRight', 'strobe', new THREE.Vector3(WING.span - 0.003, wingY(WING.span) + 0.004, tipZ(0.58)), 0xffffff, 1.6, group, 1);
  lamp('tail', 'tail', new THREE.Vector3(0, 1.48, 3.91).sub(ra), 0xffffff, 0.8, rudder.group);
  lamp('strobeTail', 'tail', new THREE.Vector3(0, 1.64, 3.95).sub(ra), 0xffffff, 1.4, rudder.group);
  lamp('beacon', 'beacon', new THREE.Vector3(0, FIN.y + FIN.span - 0.001, FIN.le(FIN.span) + BEACON_X * FIN.chord(FIN.span)), 0xff1a1a, 1.4, group, 1, 'beaconRed');
  const LL = 2.5, leAt = (side) => new THREE.Vector3(side * LL, wingY(LL) + 0.012 * wingChord(LL), wingLE(LL) + 0.012);
  lamp('landing', 'landing', leAt(-1), 0xfff6d8, 1.2);
  lamp('taxi', 'taxi', leAt(1), 0xffe8bc, 0.8);
  { const m = new THREE.Mesh(combine(fixtures), mat); m.name = 'light-fixtures'; group.add(m); fixtures.forEach((g) => g.dispose()); }

  group.traverse((m) => { if (m.isMesh && m.material?.userData?.detailShader) ensureDetailUv(m.geometry); });
  const surfaceDetail = surfaceDetailSwitch(group, { rubber: [bootMat, propBoot], baked: [mat], coat: [skin, surf, mat] });
  function setLivery(livery, { paint, surface, pc, slots }) {
    if (slots) { DU.skin.detailSlots.value = slots.paint; DU.surf.detailSlots.value = slots.surface; }
    skin.map = paint; skin.needsUpdate = true;
    surf.map = surface; surf.needsUpdate = true;
    tintBladeTips(bladesGeo, pc.propTip);
    const hex = { spinner: pc.spinner ?? 0xd4d8dc, fairing: pc.fairing ?? livery.colors.base, ...FIXED };
    const lin = Object.fromEntries(Object.entries(hex).map(([k, h]) => [k, new THREE.Color(h)]));
    for (const { geometry, keys } of colored) {
      const c = geometry.attributes.color;
      keys.forEach((k, i) => { const col = lin[k] || lin.dark; c.setXYZ(i, col.r, col.g, col.b); });
      c.needsUpdate = true;
    }
    surfaceDetail.refresh();   // the clear-coat twins take the new paint
  }

  function pose(p) {
    for (const side of ['left', 'right']) {
      const sgn = side === 'left' ? -1 : 1;
      mains[side].rotation.z = -sgn * (1 - p.legs[side]) * (Math.PI / 2 - Math.atan(DIHEDRAL));
    }
    nosePivot.rotation.x = -(1 - p.legs.nose) * Math.PI / 2;
    blades.rotation.z = -p.bladeAngle;
    blades.visible = p.blur < 0.95;
    disc.visible = p.blur > 0.01; discMat.opacity = 0.9 * p.blur;
    const heat = p.mode === 'demo' && p.propHeat;   // prop heat: same look as the other levels
    propBoot.color.setHex(heat ? 0x4fc3ff : 0x141518); propBoot.emissive.setHex(heat ? 0x1a8fd6 : 0x000000);
    const ice = p.mode === 'demo' && p.deIce;   // de-ice boots: the same blue as the other levels in Show systems
    bootMat.color.setHex(ice ? 0x4fc3ff : FIXED.boot); bootMat.emissive.setHex(ice ? 0x1a8fd6 : 0x000000);
    heatRing.visible = heat && p.blur > 0.01; heatRingMat.opacity = 0.55 * p.blur;
    const A = p.angles;
    parts.ailerons.right.set(A.aileron * DEG); parts.ailerons.left.set(-A.aileron * DEG);
    parts.elevators.right.set(A.elevator * DEG); parts.elevators.left.set(A.elevator * DEG);
    rudder.set(A.rudder * DEG);
    parts.flaps.right.set(A.flaps * DEG); parts.flaps.left.set(A.flaps * DEG);
    tab.set(A.tab * DEG);
    const o = hoodOffset(p.motion.canopy); hood.position.set(0, o.y, o.z);
    for (const [name, on] of Object.entries(p.lit)) if (LAMP[name]) { LAMP[name].glow.visible = !!on; halos.set(name, on); }
  }

  return { group, anchors, lamps: LAMP, view, groundY, jacks: null, pose, setLivery, placeMarks: () => {}, surfaceDetail, materials: { propBoot, boot: bootMat }, parts: { ...parts, rudder, tab, hood } };
}
