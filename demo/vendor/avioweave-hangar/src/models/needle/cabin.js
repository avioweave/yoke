// cabin.js - what you see through Needle's canopy at the high level of detail: an inside lining, floor, two front
// seats and a rear bench, the instrument panel with its radio stack, a glareshield, two control wheels ("yokes"),
// and two cabin lights (PANEL = warm white flood, AVIONICS = red glow from the radio displays).
import * as THREE from 'three';
import { CABIN, bodyPoint, lerp, loft, insideHull } from './shape.js';
import { panelFaceTexture, radioTexture, glowSprite } from './textures.js';

// Three small point lights (panel flood, avionics bus 1, avionics bus 2) that only the cabin's materials receive: added to the emitted light, so no shadows are
// needed to keep them from shining through the skin onto the wings. Plain math, no pow().
function cabinLit(m, U) {
  m.customProgramCacheKey = () => 'cabin-lit';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, U);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 cabinLightPos[3];\nuniform vec3 cabinLightColor[3];')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        vec3 fp = -vViewPosition;
        for (int i = 0; i < 3; i++) {
          vec3 l = (viewMatrix * vec4(cabinLightPos[i], 1.0)).xyz - fp;
          float d2 = dot(l, l);
          float ndl = max(dot(normal, l * inversesqrt(max(d2, 1e-6))), 0.0);
          float fall = clamp(1.0 - d2 / 4.0, 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * cabinLightColor[i] * (ndl * fall * fall / (d2 + 0.1));
        }
      }`);
  };
}

/**
 * The medium level's cabin: what you see through the glass from medium distance, in the same colors as the high
 * level's cabin (lining, floor, seat shapes, panel), a handful of triangles, no lights. Returns { group }.
 */
export function buildCabinShadow(mesh, std) {
  const group = new THREE.Group(); group.name = 'cabin-shadow';
  const rings = [];
  for (let i = 0; i <= 4; i++) { const z = lerp(CABIN.za, CABIN.zb, i / 4); rings.push(Array.from({ length: 16 }, (_, j) => bodyPoint(z, (j / 16) * Math.PI * 2, -0.02))); }
  mesh(loft(rings, { capStart: true, capEnd: true }), std(0x6a655d, { roughness: 0.85, side: THREE.BackSide }), group, 'cabin-lining');
  const dark = std(0x34383e, { roughness: 0.6 }), box = (w, h, d, x, y, z, name) => { const m = mesh(new THREE.BoxGeometry(w, h, d), dark, group, name); m.position.set(x, y, z); };
  box(0.94, 0.02, CABIN.zb - CABIN.za - 0.05, 0, FLOOR_Y, (CABIN.za + CABIN.zb) / 2, 'cabin-floor');
  for (const [name, x, z, w, back] of SEATS) { box(w, 0.36, 0.46, x, FLOOR_Y + 0.18, z, name); box(w, back, 0.1, x, FLOOR_Y + 0.33 + back / 2, z + 0.25, name + '-back'); }
  box(0.86, 0.2, 0.08, 0, 1.42, -1.72, 'panel');
  return { group, set() {} };
}

/** Build the cabin. Returns { group, set({ panel, avionics, bus1, bus2, bright }) }. */
export function buildCabin(mesh, std0) {
  const group = new THREE.Group(); group.name = 'cabin';
  const cabinMats = [], std = (c, o) => { const m = std0(c, o); cabinMats.push(m); return m; };
  const v3 = () => [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const U = { cabinLightPos: { value: v3() }, cabinLightColor: { value: v3() } };
  const box = (w, h, d, mat, x, y, z, parent = group, name = '') => { const m = mesh(new THREE.BoxGeometry(w, h, d), mat, parent, name); m.position.set(x, y, z); return m; };
  // the inside lining: the body's shape a little smaller, drawn from inside only (front and back walls included)
  const lining = std(0x6a655d, { roughness: 0.85, side: THREE.BackSide });
  const rings = [];
  for (let i = 0; i <= 12; i++) { const z = lerp(CABIN.za, CABIN.zb, i / 12); rings.push(Array.from({ length: 40 }, (_, j) => bodyPoint(z, (j / 40) * Math.PI * 2, -0.02))); }
  mesh(loft(rings, { capStart: true, capEnd: true }), lining, group, 'cabin-lining');
  const floorY = 0.98;
  const floorMat = std(0x3d3a35, { roughness: 0.95 });
  box(0.94, 0.02, CABIN.zb - CABIN.za - 0.05, floorMat, 0, floorY, (CABIN.za + CABIN.zb) / 2, group, 'cabin-floor');
  // the wing spar's carry-through cover: a carpeted hump across the cabin under the front seats (the spar runs
  // through the body below it; the wing itself stops at the side wall), as on real low-wing singles
  box(0.92, CARRY.h, CARRY.d, floorMat, 0, floorY + CARRY.h / 2, CARRY.z, group, 'carry-through');
  // seats: dark gray upholstery
  group.add(buildSeats(std(0x34383e, { roughness: 0.55 }), std(0x1f2226, { roughness: 0.7 }), floorY));   // dark seats
  // instrument panel (faces back toward the seats), radio stack in its middle, glareshield on top
  const [faceTex, faceGlow] = panelFaceTexture();
  const PZ = -1.93, panelMat = std(0xffffff, { map: faceTex, emissiveMap: faceGlow, emissive: 0x000000, roughness: 0.7 });
  box(0.84, 0.3, 0.06, std(0x2b2f35, { roughness: 0.75 }), 0, 1.43, PZ - 0.03, group, 'instrument-panel');
  const face = mesh(new THREE.PlaneGeometry(0.84, 0.3), panelMat, group, 'panel-face'); face.position.set(0, 1.43, PZ + 0.002);
  // the radio stack in two halves, one per avionics bus, as a typical light single splits them: bus 1 = the upper
  // boxes (COM/NAV 1, transponder), bus 2 = the lower ones (COM/NAV 2, audio panel and autopilot)
  const BUS = [{ y: 1.44, units: [0, 1] }, { y: 1.32, units: [2, 3] }]   // (below the glareshield's shadow)
    .map((b, i) => {
    const [t, gl] = radioTexture(b.units), mat = std0(0xffffff,   // (std0: the boxes don't take the cabin's own red light, so a dark bus stays dark)
      { map: t, emissiveMap: gl, emissive: 0x000000, roughness: 0.6 });
    const m = mesh(new THREE.PlaneGeometry(0.18, 0.12), mat, group, `radio-stack-bus${i + 1}`); m.position.set(0.06, b.y, PZ + 0.006);
    return { ...b, mat };
  });
  // the autopilot's mode annunciator, on bus 2: an amber strip on the panel beside the lower stack
  const apMat = new THREE.MeshBasicMaterial({ color: 0x1a1208, toneMapped: false });
  const ap = mesh(new THREE.PlaneGeometry(0.1, 0.03), apMat, group, 'autopilot-annunciator'); ap.position.set(0.215, 1.3, PZ + 0.006);
  box(0.8, 0.04, 0.24, std(0x1d2024, { roughness: 0.9 }), 0, 1.6, PZ + 0.07, group, 'glareshield');
  // a red strip under the glareshield's back edge: the radio stack's glow seen from outside
  const lipMat = new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false });
  box(0.5, 0.012, 0.012, lipMat, 0.06, 1.575, PZ + 0.19, group, 'glareshield-lip');
  // control wheels ("yokes")
  const yokeMat = std(0x1f2226, { roughness: 0.6 });
  for (const x of [-0.21, 0.21]) {   // in front of each front seat
    const shaft = new THREE.CylinderGeometry(0.014, 0.014, 0.24, 8); shaft.rotateX(Math.PI / 2);
    const m = mesh(shaft, yokeMat, group); m.position.set(x, 1.4, PZ + 0.12);
    box(0.22, 0.035, 0.03, yokeMat, x, 1.4, PZ + 0.25);
    for (const sx of [-1, 1]) box(0.03, 0.09, 0.03, yokeMat, x + sx * 0.1, 1.43, PZ + 0.25);
  }
  // panel flood; bus 1's upper boxes light the glareshield, canopy frame and the tops of the seats; bus 2's lower
  // boxes light the knees, seat cushions and floor
  const LP = [new THREE.Vector3(0, 1.58, -1.6), new THREE.Vector3(0.06, 1.54, -1.66), new THREE.Vector3(0.06, 1.18, -1.6)];
  for (const m of cabinMats) cabinLit(m, U);
  const panelGlow = glowSprite(0xffc27a, 0.8); panelGlow.position.set(0, 1.6, -1.72); panelGlow.material.opacity = 0.5; group.add(panelGlow);
  const busGlow = BUS.map((b) => { const s = glowSprite(0xff2a14, 0.32); s.position.set(0.06, b.y, -1.84); s.material.opacity = 0.6; group.add(s); return s; });   // a halo over its own half
  const warm = new THREE.Color(0xffc27a), red = new THREE.Color(0xff2a14);
  function set({ panel, avionics, bus1 = avionics, bus2 = avionics, bright = 1 }) {
    const on = [!!bus1, !!bus2], lit = (on[0] ? 1 : 0) + (on[1] ? 1 : 0);
    group.updateWorldMatrix(true, false);
    // one red light per bus: the cabin's glow grows with how many displays are lit
    LP.forEach((p, i) => group.localToWorld(U.cabinLightPos.value[i].copy(p)));
    U.cabinLightColor.value[0].set(warm.r, warm.g, warm.b).multiplyScalar(panel ? 1.3 * bright : 0);
    for (let i = 0; i < 2; i++) U.cabinLightColor.value[i + 1].set(red.r, red.g, red.b).multiplyScalar(on[i] ? 1.3 * bright : 0);
    panelMat.emissive.setHex(panel ? 0xffb35c : 0x000000); panelMat.emissiveIntensity = 1.4;
    apMat.color.setHex(on[1] ? 0xffa020 : 0x1a1208);
    BUS.forEach((b, i) => { b.mat.emissive.setHex(on[i] ? 0xff3020 : 0x000000); b.mat.emissiveIntensity = 1.6; busGlow[i].visible = on[i]; });
    lipMat.color.setHex(lit ? (lit === 2 ? 0xff3a22 : 0x9a2414) : panel ? 0x5a4020 : 0x000000);
    panelGlow.visible = !!panel;
    return lit;
  }
  return { group, set, uniforms: U };
}

// Two front seats and a rear bench: [name, x, z, width, back height]. buildSeats shrinks a seat (lower back, then
// narrower) until every corner is at least SEAT_MARGIN inside the body (the lining sits 2 cm inside the skin), so no
// seat can poke through the fuselage whatever the numbers here say.
/** The spar carry-through cover under the front seats: height above the floor, depth, center station. */
export const CARRY = { h: 0.16, d: 0.3, z: -1.15 };
export const SEATS = [['seat-left', -0.21, -1.05, 0.3, 0.5], ['seat-right', 0.21, -1.05, 0.3, 0.5], ['rear-bench', 0, -0.25, 0.8, 0.36]];
export const SEAT_MARGIN = 0.025;
const FLOOR_Y = 0.98;

/** Every vertex of every mesh under `root`, measured in `frame` (the model frame), inside the body by `margin`? */
export function allInside(root, margin = SEAT_MARGIN, frame = root) {
  frame.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(frame.matrixWorld).invert(), v = new THREE.Vector3();
  let ok = true;
  root.traverse((m) => {
    if (!ok || !m.isMesh) return;
    const p = m.geometry.attributes.position, mat = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < p.count && ok; i++) { v.fromBufferAttribute(p, i).applyMatrix4(mat); if (!insideHull(v.x, v.y, v.z, margin)) ok = false; }
  });
  return ok;
}

/** The seats as one group (model frame), each fitted inside the body. */
export function buildSeats(seatMat, trimMat, floorY = FLOOR_Y) {
  const seats = new THREE.Group(); seats.name = 'seats';
  const box = (w, h, d, mat, x, y, z, parent) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; };
  const make = (name, x, z, w, backH) => {
    const s = new THREE.Group(); s.name = name; s.position.set(x, 0, z);
    box(w, 0.13, 0.46, seatMat, 0, floorY + 0.26, 0, s).name = name + '-cushion';
    box(w * 0.8, 0.2, 0.3, trimMat, 0, floorY + 0.1, 0, s).name = name + '-base';
    const back = new THREE.Group(); back.position.set(0, floorY + 0.3, 0.24); back.rotation.x = 0.2; s.add(back);   // leans back
    box(w, backH, 0.1, seatMat, 0, backH / 2, 0, back).name = name + '-back';
    if (backH > 0.4) box(w * 0.62, 0.13, 0.09, seatMat, 0, backH + 0.08, 0, back).name = name + '-headrest';
    return s;
  };
  for (const [name, x, z, w0, h0] of SEATS) {
    let w = w0, h = h0, s = make(name, x, z, w, h);
    seats.add(s);
    for (let k = 0; k < 40 && !allInside(s, SEAT_MARGIN, seats); k++) {
      seats.remove(s);
      if (h > 0.28) h -= 0.02; else w -= 0.02;
      s = make(name, x, z, w, h);
      seats.add(s);
    }
    s.userData.fitted = { width: +w.toFixed(3), back: +h.toFixed(3), inside: allInside(s, SEAT_MARGIN, seats) };
  }
  return seats;
}
