// whorl.js - Whorl (working name): a generic light single-engine helicopter built from code with three.js, in three
// levels of detail. Three-blade main rotor and two-blade tail rotor that turn at the rate the `rotor` value asks,
// skids, a cabin with hinged pilot doors and sliding cabin doors, nav lights, beacons, strobes, a landing light and a
// steerable searchlight. Wears the shared paint system (src/common/paint.js; declaration in paint.js).
//
//   const heli = buildWhorl({ registration, pattern, second, colors, mode, level, levels, lodDistances })
//   scene.add(heli.group);              // a THREE.LOD; nose toward -Z, up +Y, right +X, meters, skids on y = 0
//   heli.update(state, dt);             // every frame; state is described in state.js
//   heli.setMode('sim' | 'demo');       // realistic only (default), or with teaching highlights
//   heli.setLevel('high' | 'medium' | 'low' | 'auto');   heli.lodStats();   heli.paintParts()
//   heli.setLivery({ registration, pattern, second, colors });
import * as THREE from 'three';
import { noLiveryApi } from '../../common/livery-catalog.js';
import { normModelLivery, drawSidePaint, marksColor, hexCss, presetLivery } from '../../common/paint.js';
import { makeLod, paintParts } from '../../common/lod-model.js';
import { registrationMarksTexture } from '../needle/textures.js';
import { chooseRegistrationStyle, paintShares } from '../../common/registration.js';
import { WHORL_PAINT, TIP_COLORS } from './paint.js';
import { buildWhorlLevel, WHORL_DETAIL, REG } from './build.js';
import { openings, Z0, Z1, paintU } from './shape.js';
import {
  normWhorlState, restWhorl, stepWhorl, rotorRpm, coning, discTilt, bladeCyclic, searchlightAngles, rotorBlur, flashOn, normMode, ROTOR,
} from './state.js';

const PAINT_W = 1024, PAINT_H = 256;
const tex = (c, extra = {}) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; Object.assign(t, extra); return t; };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// cut-out maps in paint space (white = keep, black = cut), drawn once and shared by every Whorl. The openings are
// filled as smooth (antialiased) shapes, so with linear filtering the alpha test leaves clean edges.
let MASKS = null;
function masks() {
  if (MASKS) return MASKS;
  const W = 1024, H = 512;
  const draw = (bg, fg, shapes) => {
    const c = canvas(W, H), g = c.getContext('2d');
    g.fillStyle = bg; g.fillRect(0, 0, W, H); g.fillStyle = fg;
    for (const pts of shapes) { g.beginPath(); pts.forEach(([u, v], i) => (i ? g.lineTo(u * W, (1 - v) * H) : g.moveTo(u * W, (1 - v) * H))); g.closePath(); g.fill(); }
    // no mipmaps: averaged mip levels would eat into the alpha-tested skin round the windows when seen from far
    // away, and the dark inside would show through the nose (0.6.2 review)
    return tex(c, { colorSpace: THREE.NoColorSpace, anisotropy: 1, generateMipmaps: false, minFilter: THREE.LinearFilter });
  };
  const O = openings();
  MASKS = {
    cut: draw('#fff', '#000', [...O.windows, ...O.doors]),
    noDoors: draw('#fff', '#000', O.windows),
    glass: draw('#000', '#fff', O.windows),
    door: draw('#fff', '#000', O.doorWindows),
  };
  return MASKS;
}

/** The blur of a spinning rotor: a faint dark disc, the tip bands as rings near its rim. */
function discTexture(tips, tail = false) {
  const c = canvas(256, 256), g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(40,44,50,0)'); gr.addColorStop(0.1, 'rgba(40,44,50,0.35)'); gr.addColorStop(0.9, 'rgba(50,54,60,0.28)'); gr.addColorStop(1, 'rgba(50,54,60,0.05)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  const band = tail ? 0.11 : 0.04;
  tips.forEach((h, i) => {
    const r1 = 128 * (1 - band * i), r0 = 128 * (1 - band * (i + 1));
    g.beginPath(); g.arc(128, 128, r1, 0, Math.PI * 2); g.arc(128, 128, r0, 0, Math.PI * 2, true);
    const col = new THREE.Color(h); g.fillStyle = `rgba(${col.r * 255 | 0},${col.g * 255 | 0},${col.b * 255 | 0},0.3)`; g.fill();
  });
  return tex(c);
}

export function buildWhorl({ registration, pattern, second, wingPattern, colors, mode = 'sim', level = 'auto', levels, lodDistances = {} } = {}) {
  const lodm = makeLod('whorl', (lv) => buildWhorlLevel(WHORL_DETAIL[lv]), { levels, distances: lodDistances });
  const { lod, L, built } = lodm;
  const main = L[built[0]];

  // ---- paint
  let livery = null, own = [];
  function setLivery(l = {}) {
    livery = normModelLivery(WHORL_PAINT, l);
    const c = canvas(PAINT_W, PAINT_H); drawSidePaint(c.getContext('2d'), livery, PAINT_W, PAINT_H);
    const paint = tex(c), mk = masks();
    // the tail number: text color and backing by the slot interface's contrast rule against the paint under it
    // (common/registration.js; the boom's paint is read from the canvas: u along the body, v keel -> top)
    let px = null; try { px = c.getContext('2d').getImageData(0, 0, PAINT_W, PAINT_H)?.data; } catch { px = null; }
    const ref = ['primary', 'accent', 'base'].map((k) => [(livery.colors[k] >> 16) & 255, (livery.colors[k] >> 8) & 255, livery.colors[k] & 255]);
    const shares = paintShares((u, v) => {
      if (!px || px.length !== PAINT_W * PAINT_H * 4) return null;
      const i = (Math.round((1 - v) * (PAINT_H - 1)) * PAINT_W + Math.round(u * (PAINT_W - 1))) * 4, d = ref.map((r) => (r[0] - px[i]) ** 2 + (r[1] - px[i + 1]) ** 2 + (r[2] - px[i + 2]) ** 2), k = d.indexOf(Math.min(...d));
      return [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0];
    }, [paintU(REG.z0 + 0.35), REG.v0 + 0.08, paintU(REG.z1 - 0.35), REG.v1 - 0.08]);
    const regStyle = chooseRegistrationStyle({ colors: livery.colors, shares, backing: ['none', 'auto', 'panel'].includes(l.backing) ? l.backing : 'auto', textColor: l.textColor || 'auto' });
    const marksCol = parseInt(regStyle.textColor.slice(1), 16);
    const marks = registrationMarksTexture(livery.registration, regStyle);
    const tips = TIP_COLORS[livery.second] || [];
    const discTex = discTexture(tips), tailDiscTex = discTexture(tips, true);
    for (const k of built) L[k].setLivery(livery, { paint, mask: mk, doorMask: mk.door, glassMask: mk.glass, marks, tips, discTex, tailDiscTex });
    for (const t of own) t.dispose();
    own = [paint, marks, discTex, tailDiscTex];
    view.livery = { ...livery, marks: marksCol };
    view.registration = { text: livery.registration, backing: regStyle.backing, textColor: regStyle.textColor, contrast: regStyle.contrast, panelColor: regStyle.panelColor };
    return livery;
  }

  // ---- animation
  let motion = restWhorl(), mainAngle = 0, tailAngle = 0, time = 0, last = {}, visualMode = normMode(mode);
  const view = { model: 'whorl', rotor: 0, mainRpm: 0, tailRpm: 0, mainAngle: 0, tailAngle: 0, mainDisc: 0, tailDisc: 0, coneDeg: ROTOR.droopDeg, lights: {}, lit: {}, mode: visualMode, level: 'high', livery: null };
  function update(s = {}, dt = 0) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    time += dt;
    last = s && typeof s === 'object' ? s : {};
    const n = normWhorlState(last);
    motion = stepWhorl(motion, n, dt);
    const rpm = rotorRpm(n.rotor);
    // the blades turn at the asked rate: angle advances rpm / 60 turns a second
    mainAngle = (mainAngle + rpm.main / 60 * Math.PI * 2 * dt) % (Math.PI * 2);
    tailAngle = (tailAngle + rpm.tail / 60 * Math.PI * 2 * dt) % (Math.PI * 2);
    const Lt = n.lights;
    const beacon = Lt.beacon && flashOn('beacon', time, n.blink), strobe = Lt.strobe && flashOn('strobe', time, n.blink);
    const lit = { navLeft: Lt.nav, navRight: Lt.nav, tail: Lt.nav, beacon, beaconBelly: beacon, strobeLeft: strobe, strobeRight: strobe, landing: Lt.landing, searchlight: Lt.searchlight, panel: Lt.panel };
    const tilt = discTilt(motion, visualMode), sl = searchlightAngles(motion), cone = coning(n.rotor);
    const p = { mainAngle, tailAngle, mainBlur: rotorBlur(n.rotor), tailBlur: rotorBlur(n.rotor, 0.12, 0.4), coneDeg: cone, tilt, bladePitchDeg: bladeCyclic(motion), searchlight: sl, lit, mode: visualMode,
      doorLeft: motion.doorLeft, doorRight: motion.doorRight, pilotLeft: motion.pilotLeft, pilotRight: motion.pilotRight, avionics: n.avionics, avionicsLit: (n.avionicsBus1 ? 0.5 : 0) + (n.avionicsBus2 ? 0.5 : 0), cabinBright: n.cabinBright, time };
    for (const k of built) L[k].pose(p);
    const realTilt = discTilt(motion, 'sim');
    Object.assign(view, {
      rotor: n.rotor, mainRpm: rpm.main, tailRpm: rpm.tail, mainAngle, tailAngle, mainDisc: p.mainBlur, tailDisc: p.tailBlur, coneDeg: cone,
      doors: { left: motion.doorLeft, right: motion.doorRight }, pilotDoors: { left: motion.pilotLeft, right: motion.pilotRight },
      doorsOpen: motion.doorLeft > 0.98 && motion.doorRight > 0.98, pilotDoorsOpen: motion.pilotLeft > 0.98 && motion.pilotRight > 0.98,
      searchlight: { pan: motion.pan, tilt: motion.tilt, panDeg: sl.pan, tiltDeg: sl.tilt, on: Lt.searchlight },
      controls: { aileron: motion.aileron, elevator: motion.elevator, rudder: motion.rudder },
      discTiltDeg: { roll: realTilt.roll, pitch: realTilt.pitch }, pedalDeg: realTilt.pedal, shownTiltDeg: tilt, bladeCyclicDeg: bladeCyclic(motion),
      lightSeen: { ...(L[lodm.current()]?.view?.lightSeen || {}) },
      lights: { ...Lt, blink: n.blink }, lit: { ...lit }, avionics: n.avionics, mode: visualMode,
      // Show systems on Whorl: the disc tilts DEMO_TILT times as far and the searchlight's aim line shows. There is no
      // rotor de-ice on a light helicopter, so nothing glows (and there is no tip-path ring any more)
      highlights: { tiltScale: visualMode === 'demo' ? 2 : 1, aimLine: visualMode === 'demo' && Lt.searchlight !== undefined },
      level: lodm.current(),
    });
    return view;
  }
  function setMode(m) { visualMode = normMode(m); update({ ...last, instant: false }, 0); return visualMode; }

  setLivery({ registration, pattern, second: second ?? wingPattern, colors });
  lodm.setLevel(level);
  update({ instant: true }, 0);
  return {
    ...noLiveryApi('Whorl', 'helicopter'),   // Fleet helicopter designs need UV islands on Whorl first
    model: 'whorl', group: lod, lod, levels: L, builtLevels: built.slice(), anchors: main.anchors, lamps: main.lamps, groundY: main.groundY, floorY: main.groundY,
    update, setLivery, view, setLevel: lodm.setLevel, lodStats: lodm.stats, setMode, setJacks() {},
    paint: WHORL_PAINT,
    /** Which parts take which paint role, read from the built meshes: { base: [names], stripe: [...], accent: [...] }. */
    paintParts: () => paintParts(L[built[0]].group),
    get mode() { return visualMode; }, get level() { return lodm.current(); }, get levelChoice() { return lodm.choice; },
    get livery() { return livery; },
    setRegistration: (text) => setLivery({ ...livery, registration: text }),
    setColors: (c = {}) => setLivery({ ...livery, colors: { ...livery.colors, ...c } }),
    setPattern: (p) => setLivery({ ...livery, pattern: p }),
    setSecond: (p) => setLivery({ ...livery, second: p }),
    setWingPattern: (p) => setLivery({ ...livery, second: p }),
    /** A named scheme by name, e.g. setPreset('Charcoal & Gold'): pattern, second pattern and colors. */
    setPreset: (name) => setLivery(presetLivery(WHORL_PAINT, name, livery)),
    bounds: { length: Z1 - Z0 + 0.5, span: ROTOR.radius * 2, height: 3.0 },
  };
}
