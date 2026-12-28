// AvioWeave Hangar - AvioWeave's own 3D vehicle models for three.js games and demos. Plain ES modules, no build step;
// 'three' is a peer dependency (map it with an import map or let your bundler resolve it).
//
//   import { buildNeedle, MODELS } from '@lewismoten/avioweave-hangar';
//   const plane = buildNeedle({ registration: 'NAVIO' });
//   scene.add(plane.group);
//   plane.update({ gear: { nose: 1, left: 1, right: 1 }, lights: { nav: true } }, dt);
import { buildNeedle } from './models/needle/needle.js';
import { MODES } from './models/needle/state.js';
import { LIVERY_PATTERNS, WING_PATTERNS, LIVERY_PRESETS } from './models/needle/livery.js';
import { buildWhorl } from './models/whorl/whorl.js';
import { WHORL_PAINT } from './models/whorl/paint.js';
import { buildBobbin } from './models/bobbin/bobbin.js';
import { BOBBIN_PAINT } from './models/bobbin/paint.js';

import { LIVERY_SURFACES, LIVERY_ASSETS } from './common/livery-design.js';
export { LIVERY_SURFACES, LIVERY_ASSETS, ATLAS as LIVERY_ATLAS, atlasUV, sourceUV, designFromJson, loadLiveryDesign, loadLiveryAtlas, bodyIdRect, liveryPaint, addLiveryShader, liveryUniforms, setLiveryUniforms } from './common/livery-design.js';
export { liverySpot, islandOf, islandUV, addLiveryUV, NOSE_END, surfaceKeyOf, STANDARD_SURFACES, designRemap, remapLiveryUV } from './models/needle/livery-uv.js';
export {
  LIVERY_TYPES, LIVERY_PALETTE_NAMES, DEFAULT_LIVERIES_BASE, LIVERY_CHANNEL, LIVERY_SELECTION_KEY, THUMB_ASSET, surfaceMatrix, composeMatrix,
  invertMatrix, applyMatrix, isIdentity, recordVersion, recordTypes, recordBase, paletteColors, hasColorful, resolveSurface, designFromRecord,
  thumbnailUrl, filterCatalog, findDesign, catalogRecords, liveriesBase, loadLiveryCatalog, normSelection, noLiveryApi,
} from './common/livery-catalog.js';
export const VERSION = '0.6.4';
export { SCHEME_FORMAT, SCHEME_VERSION, SchemeError, parseColorText, colorHex, schemeOf, schemeToString, schemeToJson, parseScheme, applyScheme, schemeToParam, schemeFromUrl } from './common/scheme.js';
export { findPreset } from './common/paint.js';

export { NEEDLE_PAINT } from './models/needle/paint-decl.js';
import { NEEDLE_PAINT } from './models/needle/paint-decl.js';

/**
 * Every model in the hangar: id -> { name, kind, description, modes, paint, build(options) }. The shared contract
 * every model follows:
 *   build({ registration, pattern, second (Needle: wingPattern), colors, mode, level, levels, ... }) -> { group,
 *     update(state, dt), view, setMode('sim' | 'demo'), mode, setLevel(level), lodStats(), setLivery(livery),
 *     livery, groundY, bounds, ... }
 *   mode 'sim' = realistic visuals only (the default); 'demo' = extra visuals that explain what is happening.
 *   update() takes the model's own state (see its state.js); a model ignores fields it has no part for.
 *   paint: which parts take the base, stripe and accent colors, the patterns, the second pattern list and the named
 *     schemes (validated by paintProblems in src/common/paint.js). The color sets (PALETTES) are shared by all.
 */
export const MODELS = {
  needle: {
    name: 'Needle',
    kind: 'airplane',
    aircraftType: 'airplane',   // the AvioWeave Liveries type (catalog types.airplane)
    modes: MODES,
    description: 'A generic low-wing single-engine trainer with retractable tricycle landing gear.',
    paint: NEEDLE_PAINT,
    build: buildNeedle,
  },
  whorl: {
    name: 'Whorl',
    kind: 'helicopter',
    aircraftType: 'helicopter',   // the AvioWeave Liveries type (catalog types.helicopter)
    modes: MODES,
    description: 'A generic light single-engine helicopter: three-blade main rotor, tail rotor, skids, hinged and sliding doors, a steerable searchlight.',
    paint: WHORL_PAINT,
    build: buildWhorl,
  },
  bobbin: {
    name: 'Bobbin',
    kind: 'paraglider',
    aircraftType: 'paraglider',   // the AvioWeave Liveries type (catalog types.paraglider)
    modes: MODES,
    description: 'A generic paraglider: an arched ram-air canopy with open cells, cascading lines, a pilot in a pod harness and an optional paramotor with a round cage.',
    paint: BOBBIN_PAINT,
    build: buildBobbin,
  },
};

/**
 * The aircraft type of AvioWeave Liveries each model wears (MODELS[id].paint.livery.type), or null. Whorl
 * (helicopter) and Bobbin (paraglider) don't have livery UV islands yet: Fleet helicopter and paraglider designs
 * need new UV work on those models (Bobbin's canopy has 48 cells, Fleet's strips 32).
 */
export const liveryTypeOf = (id) => MODELS[id]?.paint?.livery?.type || null;
/** The first model that wears a livery type ('airplane' -> 'needle'), or null. */
export const modelForLiveryType = (type) => Object.keys(MODELS).find((id) => liveryTypeOf(id) === type) || null;

/** Build a model by id (see MODELS). */
export function buildModel(id, options) {
  const m = Object.prototype.hasOwnProperty.call(MODELS, id) ? MODELS[id] : null;
  if (!m) throw new Error(`No model named "${id}" in the hangar (try: ${Object.keys(MODELS).join(', ')})`);
  return m.build(options);
}

export { buildNeedle, buildWhorl, buildBobbin };
/** The name the device demos used before the hangar existed; same function as buildNeedle. */
export const buildRetractablePlane = buildNeedle;

export {
  LIVERY_PATTERNS, LIVERY_PALETTES, DEFAULT_LIVERY, DEFAULT_REGISTRATION, PAINT_W, PAINT_H, normLivery, partColors,
  marksColor, luminance, contrast, parseColor, hexCss, cleanRegistration, isMadeUpRegistration, isRealRegistration, isValidRegistration, normRegistration, patternBands,
  paintAt, drawPaint, LIVERY_PRESETS, WING_PATTERNS, SURFACE_W, SURFACE_H, SURFACE_REGIONS, drawSurfacePaint,
} from './models/needle/livery.js';
export {
  normState, stepMotion, restMotion, flashOn, LIMITS, RATES, LIGHT_NAMES, MODES, normMode, DEMO_SWING, surfaceAngles, FLASH,
  flashesPerMinute, BOOT_CYCLE, bootInflation,
} from './models/needle/state.js';
export { LOD_LEVELS, DEFAULT_LOD_DISTANCES, levelName, countDraw } from './models/needle/lod.js';
export {
  PAINT_ROLES, ROLE_KEY, roleColor, PALETTES, normColors, paintProblems, normModelLivery, stepList, SIDE_PATTERNS, sideBands, sidePaintAt,
  drawSidePaint,
} from './common/paint.js';
export { WHORL_PAINT, WHORL_PATTERNS, WHORL_PRESETS, TIP_PATTERNS, TIP_COLORS } from './models/whorl/paint.js';
export {
  ROTOR, SEARCHLIGHT, normWhorlState, restWhorl, stepWhorl, rotorRpm, coning, discTilt, searchlightAngles, rotorBlur,
} from './models/whorl/state.js';
export { BOBBIN_PAINT, BOBBIN_PRESETS, CANOPY_PATTERNS, UNDERSIDE_PATTERNS, CELLS, canopyPaintAt } from './models/bobbin/paint.js';
export { normBobbinState, restBobbin, stepBobbin, attitude, brakeDrop, propBlur, LIMITS as BOBBIN_LIMITS } from './models/bobbin/state.js';
export { drawCanopy, BOBBIN_LOD_DISTANCES } from './models/bobbin/bobbin.js';
