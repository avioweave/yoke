// bobbin.js - Bobbin (working name): a generic paraglider built from code with three.js, in three levels of detail. An
// arched ram-air canopy with 48 cells and open cell mouths, suspension lines cascading down to four risers, a pilot
// seated in a pod harness with hands on the brakes, a speed bar, and an optional paramotor (back-mounted engine,
// propeller and round cage). Wears the shared paint system (src/common/paint.js; declaration in paint.js).
//
//   const glider = buildBobbin({ pattern, second, colors, paramotor, mode, level, levels, lodDistances })
//   scene.add(glider.group);            // a THREE.LOD; flying toward -Z, up +Y, right +X, meters, floor y = 0
//   glider.update(state, dt);           // every frame; state is described in state.js
//   glider.setMode('sim' | 'demo');     // realistic only (default), or with teaching highlights
//   glider.setParamotor(true | false);  glider.setLevel(...);  glider.lodStats();  glider.paintParts()
import * as THREE from 'three';
import { noLiveryApi } from '../../common/livery-catalog.js';
import { normModelLivery, hexCss, presetLivery } from '../../common/paint.js';
import { makeLod, paintParts } from '../../common/lod-model.js';
import { BOBBIN_PAINT, CELLS, canopyPaintAt } from './paint.js';
import { buildBobbinLevel, BOBBIN_DETAIL } from './build.js';
import { MOUTH, ARC, HANG } from './shape.js';
import { normBobbinState, restBobbin, stepBobbin, attitude, brakeDrop, propBlur, flashOn, normMode } from './state.js';

export const BOBBIN_LOD_DISTANCES = { medium: 40, low: 110 };
const TEX_W = 1024, TEX_H = 512;

/** The canopy picture: u = span (left tip .. right tip), v = around the airfoil (upper trailing edge .. leading edge ..
 * lower trailing edge), every cell painted by the pattern, dark cell mouths at the front of the lower surface. */
export function drawCanopy(g, { pattern, second, colors }) {
  const css = { base: hexCss(colors.base), primary: hexCss(colors.primary), accent: hexCss(colors.accent), mouth: '#14161a' };
  const cw = TEX_W / CELLS;
  for (let i = 0; i < CELLS; i++) {
    let runKey = null, runY = 0;
    const flush = (y) => { if (runKey) { g.fillStyle = css[runKey]; g.fillRect(Math.floor(i * cw), runY, Math.ceil(cw) + 1, y - runY); } };
    for (let y = 0; y <= TEX_H; y++) {
      let key = null;
      if (y < TEX_H) {
        const v = (y + 0.5) / TEX_H, upper = v < 0.5, x = upper ? (1 + Math.cos(Math.PI * 2 * v)) / 2 : (1 - Math.cos(Math.PI * (2 * v - 1))) / 2;
        key = !upper && x < MOUTH ? 'mouth' : canopyPaintAt(pattern, i, x, upper, second);
      }
      if (key !== runKey) { flush(y); runKey = key; runY = y; }
    }
  }
  // the ribs show as faint seams between the cells, and between the cell mouths a strip of cloth
  g.fillStyle = 'rgba(0,0,0,0.16)';
  for (let i = 0; i <= CELLS; i++) g.fillRect(Math.round(i * cw) - 1, 0, 2, TEX_H);
  const mouthEnd = Math.round(TEX_H * (0.5 + Math.acos(1 - 2 * MOUTH) / Math.PI / 2));
  g.fillStyle = css.base;
  for (let i = 0; i <= CELLS; i++) g.fillRect(Math.round(i * cw) - 2, TEX_H / 2, 4, mouthEnd - TEX_H / 2);
}

export function buildBobbin({ pattern, second, wingPattern, colors, paramotor = true, mode = 'sim', level = 'auto', levels, lodDistances = {} } = {}) {
  const lodm = makeLod('bobbin', (lv) => buildBobbinLevel(BOBBIN_DETAIL[lv]), { levels, distances: { ...BOBBIN_LOD_DISTANCES, ...lodDistances } });
  const { lod, L, built } = lodm;
  const main = L[built[0]];

  let livery = null, own = null;
  function setLivery(l = {}) {
    livery = normModelLivery(BOBBIN_PAINT, l);
    const c = document.createElement('canvas'); c.width = TEX_W; c.height = TEX_H;
    drawCanopy(c.getContext('2d'), livery);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
    for (const k of built) L[k].setLivery(livery, { canopyTex: t });
    if (own) own.dispose(); own = t;
    view.livery = { ...livery };
    return livery;
  }

  let motion = restBobbin(), propAngle = 0, time = 0, last = {}, visualMode = normMode(mode), fitted = !!paramotor;
  const view = { model: 'bobbin', brakes: { left: 0, right: 0 }, speedbar: 0, mode: visualMode, level: 'high', livery: null };
  function update(s = {}, dt = 0) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    time += dt;
    last = s && typeof s === 'object' ? s : {};
    const n = normBobbinState({ paramotor: fitted, ...last });
    fitted = n.paramotor;
    motion = stepBobbin(motion, n, dt);
    const rpm = fitted ? n.rpm : 0;
    propAngle = (propAngle + rpm / 60 * Math.PI * 2 * dt) % (Math.PI * 2);
    const strobe = n.lights.strobe && flashOn('strobe', time, n.blink);
    const lit = { navLeft: n.lights.nav, navRight: n.lights.nav, strobe };
    const att = attitude(motion, visualMode), real = attitude(motion, 'sim'), blur = propBlur(rpm);
    const p = { motion, attitude: att, paramotor: fitted, rpm, propAngle, propBlur: blur, lit, mode: visualMode, time };
    for (const k of built) L[k].pose(p);
    Object.assign(view, {
      brakes: { left: motion.left, right: motion.right }, speedbar: motion.speedbar,
      bankDeg: real.bank, pitchDeg: real.pitch, shownBankDeg: att.bank, shownPitchDeg: att.pitch,
      trailingEdgeDrop: { left: brakeDrop(motion, -0.8), right: brakeDrop(motion, 0.8) },
      rpm, propAngle, propDisc: blur, paramotor: fitted,
      lights: { ...n.lights, blink: n.blink }, lit: { ...lit }, mode: visualMode,
      highlights: { lineColors: visualMode === 'demo', propArc: visualMode === 'demo' && fitted && rpm > 0 },
      level: lodm.current(),
    });
    return view;
  }
  function setMode(m) { visualMode = normMode(m); update({ ...last, instant: false }, 0); return visualMode; }
  function setParamotor(on) { fitted = !!on; update({ ...last, paramotor: fitted }, 0); return fitted; }

  setLivery({ pattern, second: second ?? wingPattern, colors });
  lodm.setLevel(level);
  update({ instant: true }, 0);
  return {
    ...noLiveryApi('Bobbin', 'paraglider'),   // Fleet paraglider designs need UV islands on Bobbin first
    model: 'bobbin', group: lod, lod, levels: L, builtLevels: built.slice(), anchors: main.anchors, lamps: main.lamps, groundY: main.groundY, floorY: 0,
    update, setLivery, view, setLevel: lodm.setLevel, lodStats: lodm.stats, setMode, setParamotor, setJacks() {},
    paint: BOBBIN_PAINT,
    paintParts: () => paintParts(L[built[0]].group),
    get mode() { return visualMode; }, get level() { return lodm.current(); }, get levelChoice() { return lodm.choice; },
    get livery() { return livery; }, get paramotor() { return fitted; },
    setRegistration: () => livery,   // a paraglider wears no tail number
    setColors: (c = {}) => setLivery({ ...livery, colors: { ...livery.colors, ...c } }),
    setPattern: (p) => setLivery({ ...livery, pattern: p }),
    setSecond: (p) => setLivery({ ...livery, second: p }),
    setWingPattern: (p) => setLivery({ ...livery, second: p }),
    /** A named scheme by name, e.g. setPreset('Charcoal & Gold'): pattern, second pattern and colors. */
    setPreset: (name) => setLivery(presetLivery(BOBBIN_PAINT, name, livery)),
    bounds: { length: 3.2, span: ARC.A * 2 * Math.sin(ARC.theta), height: ARC.y0 + ARC.B + 0.5, hang: HANG.y },
  };
}
