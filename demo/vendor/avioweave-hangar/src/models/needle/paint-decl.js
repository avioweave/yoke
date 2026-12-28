// paint-decl.js - Needle's paint declaration for the shared paint system (re-exported from src/index.js).
import { LIVERY_PATTERNS, WING_PATTERNS, LIVERY_PRESETS } from './livery.js';
import { LIVERY_SURFACES, LIVERY_ASSETS } from '../../common/livery-design.js';

/** Needle's paint, declared for the shared paint system (src/common/paint.js). */
export const NEEDLE_PAINT = {
  roles: {
    base: ['fuselage', 'wings', 'stabilizer', 'fin', 'cowl', 'wheel fairings', 'gear doors'],
    stripe: ['body stripe', 'wingtips', 'elevator', 'rudder', 'fin top', 'spinner (swoosh, two-tone)'],
    accent: ['thin body stripe', 'wing and fin pinstripes'],
  },
  patternLabel: 'Body',
  patterns: LIVERY_PATTERNS,
  second: { label: 'Wings', patterns: WING_PATTERNS },
  presets: LIVERY_PRESETS.map((p) => ({ ...p, second: p.wingPattern })),
  registration: true,
  // AeroWeave mask liveries (src/common/livery-design.js) as an extra option: plane.applyDesign(url) or
  // setDesign(designFromJson(json, url), await loadLiveryAtlas(design)); setDesign(null) for the patterns again.
  // type: the AvioWeave Liveries aircraft type it wears; versions: catalog formats it reads (1 first batch, 2 Fleet).
  livery: { format: 'aeroweave-mask', versions: [1, 2], type: 'airplane', surfaces: LIVERY_SURFACES, assets: Object.keys(LIVERY_ASSETS), bodyID: true },
};

