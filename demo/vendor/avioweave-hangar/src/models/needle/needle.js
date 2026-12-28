// needle.js - Needle (working name): a generic low-wing single-engine trainer with retractable tricycle landing
// gear, built from code with three.js, in three levels of detail. This file puts the levels together in one
// THREE.LOD, runs the shared animation (gear travel, propeller, moving surfaces, doors, lights) and handles paint.
//
//   const plane = buildNeedle({ registration, pattern, wingPattern, colors, paint, mode, level, levels, lodDistances,
//                               trimTabColor, jacks })
//   scene.add(plane.group);                 // a THREE.LOD; nose toward -Z, up +Y, right wing +X, meters
//   plane.update(state, dt);                // every frame; state is described in state.js
//   plane.setMode('sim' | 'demo');          // realistic only, or with visuals that explain things (state.js MODES)
//   plane.setLevel('high' | 'medium' | 'low' | 'auto');   plane.lodStats()
//   plane.setLivery({ registration, pattern, wingPattern, colors, fairing, spinner });   plane.setColors({ primary: '#0a5' });
//   plane.setFairing('auto' | 'base' | 'primary' | 'accent' | '#RRGGBB');   plane.setSpinner('auto' | 'metal' | ...)
//   plane.setRegistration('NWEAVE')
//   plane.update({ canopy: 1 }, dt)        // slides the canopy hood back (0 = shut)
import { NEEDLE_PAINT } from './paint-decl.js';
import { presetLivery } from '../../common/paint.js';
import * as THREE from 'three';
import { liveryUniforms, setLiveryUniforms, loadLiveryDesign, loadLiveryAtlas, bodyIdRect } from '../../common/livery-design.js';
import { addLiveryUV, marksPlacement, designRemap, remapLiveryUV } from './livery-uv.js';
import { normLivery, partColors } from './livery.js';
import { fairingColor, fairingSlot, spinnerColor } from './gear-paint.js';
import { sharedDetail, setFinishUniforms } from './surface-detail.js';
import { normState, restMotion, stepMotion, flashOn, surfaceAngles, bootInflation, normMode, LIMITS, clamp } from './state.js';
import { LOD_LEVELS, DEFAULT_LOD_DISTANCES, DETAIL, levelName, countDraw } from './lod.js';
import { paintTexture, surfaceTexture, canvas, tex } from './textures.js';
import { slotTexture } from './surface-detail.js';
const slotFallback = slotTexture('base');
import { registrationLook, drawRegistration } from './registration-look.js';
import { buildDetailed } from './detailed.js';
import { buildLow } from './low.js';
import { Z0, Z1, WING } from './shape.js';

const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };

export function buildNeedle({ registration, pattern, wingPattern, colors, fairing, spinner, paint, mode = 'sim', level = 'auto', levels = LOD_LEVELS, lodDistances = {}, trimTabColor = null, jacks = true, surfaceDetail = true, finish } = {}) {
  const built = LOD_LEVELS.filter((l) => levels.includes(l));
  if (!built.length) built.push('high');
  const dist = { ...DEFAULT_LOD_DISTANCES, ...lodDistances };
  const lod = new THREE.LOD(); lod.name = 'needle';
  const L = {};
  const liveryU = liveryUniforms();   // shared by every level's skin and surfaces (mask liveries)
  const detailShared = sharedDetail();   // surface detail on / off and the finish per slot (surface-detail.js)
  for (const name of built) {
    L[name] = name === 'low' ? buildLow({ trimTabColor, liveryU, detailShared }) : buildDetailed(DETAIL[name], { trimTabColor, liveryU, detailShared });
    lod.addLevel(L[name].group, built[0] === name ? 0 : dist[name]);
  }
  const main = L[built[0]];   // anchors and lamps come from the most detailed level that was built

  // ---- paint
  let livery = null, own = [];
  function setLivery(l = {}, paintSrc) {
    livery = normLivery(l);
    const pc = partColors(livery);
    const paintTex = paintTexture(paintSrc, livery);
    const paintOf = design ? { design, atlas: designAtlas } : { paintImage: paintTex.image };
    // the tail number from the slot interface (registration-look.js): text color and backing by the contrast rule
    const look = registrationLook({ livery, ...paintOf });
    const marks = tex(drawRegistration(canvas, look), { anisotropy: 4 }); marks.userData = { text: livery.registration };
    pc.marks = parseInt(look.style.textColor.slice(1), 16);
    // wheel fairings and spinner (gear-paint.js): one scheme color each, read from whichever paint is showing
    pc.fairing = fairingColor(livery, paintOf); pc.fairingSlot = fairingSlot(livery, paintOf);
    pc.finSlot = pc.fin === livery.colors.primary && pc.fin !== livery.colors.base ? 'primary' : 'base';
    // the finish per slot needs to know which slot each pixel is: the same paint drawn in pure red / green / blue
    setFinishUniforms(detailShared, livery.finish);
    const slots = slotPictures(paintSrc, livery);
    pc.spinner = spinnerColor(livery, pc.spinner, paintOf);
    const surface = surfaceTexture(livery);
    for (const k of built) { L[k].setLivery(livery, { paint: paintTex, marks, surface, pc, slots }); L[k].placeMarks?.(look.place); }
    for (const t of own) t.dispose();
    own = [marks, surface, ...(slots.own || [])]; if (paintTex !== paintSrc) own.push(paintTex);
    view.livery = { ...livery, marks: pc.marks, fairingColor: pc.fairing, spinnerColor: pc.spinner };
    view.registration = { text: look.text, backing: look.style.backing, requested: look.style.requested, textColor: look.style.textColor, contrast: look.style.contrast, panelColor: look.style.panelColor, slot: look.slot, place: look.place, letterM: +look.letterM.toFixed(3) };
    return livery;
  }

  function slotPictures(paintSrc, l) {
    const pure = { ...l, colors: { primary: 0xff0000, accent: 0x00ff00, base: 0x0000ff } };
    const paint = paintSrc ? null : paintTexture(undefined, pure), surf = surfaceTexture(pure);
    for (const t of [paint, surf]) if (t) { t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true; }
    return { paint: paint || slotFallback, surface: surf, own: [paint, surf].filter(Boolean) };
  }
  // ---- surface detail (surface-detail.js): seams, fasteners, roughness / metalness, finish, environment map
  let detailOn = false;
  function setSurfaceDetail(on = true) {
    detailOn = !!on; detailShared.detailOn.value = detailOn ? 1 : 0;
    for (const k of built) L[k].surfaceDetail?.set(detailOn);
    view.surfaceDetail = detailOn;
    return detailOn;
  }

  // ---- mask liveries (AeroWeave designs, src/common/livery-design.js): an extra option over the paint above.
  // design = designFromJson(livery.json) / loadLiveryDesign(url); atlas = loadLiveryAtlas(design) (a page). The
  // procedural paint keeps running underneath (its colors become the design's, for the parts a design does not
  // cover: cowl, fairings, gear doors take the base color); setDesign(null) brings the pattern back.
  let design = null, designAtlas = null, beforeDesign = null, uvReady = false;
  function setDesign(d = null, atlas = null) {
    if (d && !atlas) throw new Error('setDesign needs the mask atlas: await loadLiveryAtlas(design) first, or use applyDesign');
    if (d) {
      if (d.type && d.type !== 'airplane') throw new Error(`Needle wears airplane liveries, not ${d.type}`);
      const remap = designRemap(d);   // null for the standard layout (every design so far)
      if (!uvReady) { for (const k of built) addLiveryUV(L[k].group); uvReady = true; }
      for (const k of built) remapLiveryUV(L[k].group, remap);
      if (!design) beforeDesign = livery.colors;
      design = d; designAtlas = atlas;
      setLiveryUniforms(liveryU, d, atlas);
      setLivery({ ...livery, colors: { ...d.colors } });
    } else if (design) {
      setLiveryUniforms(liveryU, null); design = null; designAtlas = null;
      setLivery({ ...livery, colors: beforeDesign });
    }
    view.design = design ? { id: design.id, name: design.name, version: design.version || 1, palette: design.palette || 'default', colors: { ...design.colors } } : null;
    return design;
  }
  /** Load a livery.json URL (or take a design) and its masks, then show it. Resolves to the design. */
  async function applyDesign(src, options = {}) {
    const d = typeof src === 'string' ? await loadLiveryDesign(src, { type: 'airplane', ...options }) : src;
    return setDesign(d, await loadLiveryAtlas(d));
  }
  /** Same masks, other colors (a palette switch): no reload. */
  function setDesignColors(colors, palette) {
    if (!design) return null;
    const num = (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16));
    const next = { ...design.colors };
    for (const k of ['primary', 'accent', 'base']) if (colors?.[k] != null && Number.isFinite(num(colors[k]))) next[k] = num(colors[k]);
    return setDesign({ ...design, colors: next, palette: palette || design.palette }, designAtlas);
  }

  // ---- level of detail
  let chosen = 'auto';
  function setLevel(x) {
    chosen = levelName(x);
    if (chosen !== 'auto' && !L[chosen]) chosen = built[0];
    lod.autoUpdate = chosen === 'auto';
    const idx = chosen === 'auto' ? lod.getCurrentLevel() : built.indexOf(chosen);
    lod.levels.forEach((lv, i) => { lv.object.visible = i === idx; });
    lod._currentLevel = idx;
    return chosen;
  }
  const currentLevel = () => built[lod.getCurrentLevel()] || built[0];
  function lodStats() {
    return Object.fromEntries(built.map((k) => [k, { ...countDraw(L[k].group), distance: k === built[0] ? 0 : dist[k] }]));
  }

  // ---- shared animation
  let motion = restMotion(), propAngle = 0, apparent = 0, time = 0, deIceSince = -1, last = {};
  let visualMode = normMode(mode);
  const view = {
    gear: { nose: 1, left: 1, right: 1 }, doors: { nose: 1, left: 0, right: 0 }, cabinDoors: { left: 0, right: 0 }, canopy: 0, canopyOpen: false,
    rpm: 0, propAngle: 0, propDisc: 0, lights: {}, lit: {}, cabin: {}, pitotHeat: false, deIce: false, propHeat: false, boots: 0,
    mode: visualMode, highlights: { pitotGlow: false, deIceGlow: false },
    cowl: 0, cowlFlap: 0, cowlDeg: 0, flaps: 0, flapDeg: 0, trim: 0, tabDeg: 0,
    controls: { aileron: 0, elevator: 0, rudder: 0 }, surfaceDeg: { aileron: 0, elevator: 0, rudder: 0 }, livery: null, level: 'high',
  };
  function update(s = {}, dt = 0) {
    dt = Number.isFinite(dt) ? Math.max(0, dt) : 0;
    time += dt;
    last = s && typeof s === 'object' ? s : {};
    const n = normState({ ...s, gear: s?.gear || view.gear });
    motion = stepMotion(motion, n, dt);
    // gear: the doors open first, then the leg swings; at the end the main doors close again, the nose doors stay open
    const legOf = (x) => smooth((x - 0.12) / 0.76);
    const legs = {}, gearDoors = {};
    for (const k of ['left', 'right']) { legs[k] = legOf(n.gear[k]); gearDoors[k] = clamp(Math.min(n.gear[k], 1 - n.gear[k]) / 0.12); }
    legs.nose = legOf(n.gear.nose); gearDoors.nose = clamp(n.gear.nose / 0.12);
    // propeller: turns at its real speed when slow (cranking); above ~300 rpm a disc takes over and the blades fade
    propAngle = (propAngle + n.rpm / 60 * Math.PI * 2 * dt) % (Math.PI * 2);
    const blur = smooth((n.rpm - 250) / 500);
    apparent = blur > 0 ? (apparent + dt * 2.2) % (Math.PI * 2) : propAngle;   // slow apparent turn, no strobing
    // lights: the taxi light shines only while the nose gear is down (folded away, it would light the inside of the nose)
    const Lt = n.lights, taxiShining = Lt.taxi && n.gear.nose >= 0.98;
    const beacon = Lt.beacon && flashOn('beacon', time, n.blink), strobe = Lt.strobe && flashOn('strobe', time, n.blink);
    const lit = { navLeft: Lt.nav, navRight: Lt.nav, tail: Lt.nav, strobeLeft: strobe, strobeRight: strobe, strobeTail: strobe, beacon, landing: Lt.landing, taxi: taxiShining };
    // de-ice boots: the inflate / deflate cycle starts when de-ice is switched on
    if (n.deIce && deIceSince < 0) deIceSince = time;
    if (!n.deIce) deIceSince = -1;
    const boots = n.deIce ? bootInflation(time - deIceSince) : 0;
    const angles = surfaceAngles(motion, visualMode), realAngles = surfaceAngles(motion, 'sim');
    const p = { legs, gearDoors, bladeAngle: blur > 0 ? apparent : propAngle, blur, motion, angles, lit, time, mode: visualMode, boots,
      cabin: { panel: Lt.panel, avionics: n.avionics, bus1: n.avionicsBus1, bus2: n.avionicsBus2, bright: n.cabinBright }, pitotHeat: n.pitotHeat, deIce: n.deIce, propHeat: n.propHeat };
    for (const k of built) L[k].pose(p);
    // what is shown, for apps and tests
    Object.assign(view, {
      gear: { ...n.gear }, doors: gearDoors,
      // the sliding canopy: 0 shut .. 1 open (cabinDoors: the 0.1 name, both sides = the canopy)
      canopy: motion.canopy, canopyOpen: motion.canopy > 0.98, cabinDoors: { left: motion.canopy, right: motion.canopy },
      rpm: n.rpm, propAngle, propDisc: blur,
      lights: { ...Lt, taxiShining, blink: n.blink }, lit: { ...lit }, cabin: { panel: Lt.panel, avionics: n.avionics, bus1: n.avionicsBus1, bus2: n.avionicsBus2 },
      pitotHeat: n.pitotHeat, deIce: n.deIce, propHeat: n.propHeat, boots, mode: visualMode,
      highlights: { pitotGlow: visualMode === 'demo' && n.pitotHeat, deIceGlow: visualMode === 'demo' && n.deIce },
      cowl: n.cowlOpen, cowlFlap: motion.cowl, cowlDeg: Math.round(smooth(motion.cowl) * LIMITS.cowlDeg),
      flaps: motion.flaps, flapDeg: realAngles.flaps, trim: motion.trim, tabDeg: realAngles.tab,
      controls: { aileron: motion.aileron, elevator: motion.elevator, rudder: motion.rudder },
      // the real angles (sim), and the angles drawn now (demo mode swings further)
      surfaceDeg: { aileron: realAngles.aileron, elevator: realAngles.elevator, rudder: realAngles.rudder },
      shownDeg: { aileron: angles.aileron, elevator: angles.elevator, rudder: angles.rudder, tab: angles.tab },
      level: currentLevel(),
    });
    return view;
  }

  function setJacks(on) { for (const k of built) if (L[k].jacks) L[k].jacks.visible = !!on; }
  /** 'sim' (realistic only) or 'demo' (visuals that explain): redraws at once with the last state. */
  function setMode(m) { visualMode = normMode(m); update({ ...last, instant: false }, 0); return visualMode; }

  setLivery({ registration, pattern, wingPattern, colors, fairing, spinner, finish }, paint);
  setSurfaceDetail(surfaceDetail);
  setLevel(level);
  setJacks(jacks);
  update({ instant: true }, 0);
  const api = {
    model: 'needle', wearsLiveries: true, liveryType: 'airplane', group: lod, lod, levels: L, builtLevels: built.slice(), anchors: main.anchors, lamps: main.lamps, groundY: main.groundY,
    update, setLivery, view, setLevel, lodStats, setJacks, setMode, setDesign, applyDesign, setDesignColors,
    get design() { return design; }, get designAtlas() { return designAtlas; }, liveryUniforms: liveryU,
    get mode() { return visualMode; },
    get level() { return currentLevel(); }, get levelChoice() { return chosen; },
    get livery() { return livery; },
    setRegistration: (text) => setLivery({ ...livery, registration: text }),
    setColors: (c = {}) => setLivery({ ...livery, colors: { ...livery.colors, ...c } }),
    setPattern: (pattern) => setLivery({ ...livery, pattern }),
    setWingPattern: (wingPattern) => setLivery({ ...livery, wingPattern }),
    /** Wheel fairings: 'auto' | 'base' | 'primary' | 'accent' | a color (gear-paint.js). */
    setFairing: (fairing) => setLivery({ ...livery, fairing }),
    /** Spinner: 'auto' | 'metal' | 'base' | 'primary' | 'accent' | a color. */
    setSpinner: (spinner) => setLivery({ ...livery, spinner }),
    /** Paint finish per color slot: { base, primary, accent } each 'gloss' | 'satin' | 'matte' | 'metallic'. */
    setFinish: (finish = {}) => setLivery({ ...livery, finish: { ...livery.finish, ...finish } }),
    /** The close-up surface layer on or off (off = exactly the plain 0.6.2 look). */
    setSurfaceDetail, get surfaceDetail() { return detailOn; },
    /** Tail number backing: 'auto' | 'none' | 'panel' | 'default' (the design's own); text color 'auto' | '#RRGGBB'. */
    setRegistrationStyle: ({ backing, textColor } = {}) => setLivery({ ...livery, ...(backing !== undefined ? { backing } : {}), ...(textColor !== undefined ? { textColor } : {}) }),
    /** A named scheme by name, e.g. setPreset('Charcoal & Gold'): pattern, wing pattern and colors. */
    setPreset: (name) => setLivery(presetLivery(NEEDLE_PAINT, name, livery)),
    paint: NEEDLE_PAINT,
    bounds: { length: Z1 - Z0 + 0.5, span: WING.span * 2 },
  };
  return api;
}
