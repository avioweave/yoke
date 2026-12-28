// lod-model.js - the level-of-detail plumbing every hangar model shares: put the built levels into one THREE.LOD,
// pick a level ('high' | 'medium' | 'low' | 'auto') and count what each level draws.
import * as THREE from 'three';
import { LOD_LEVELS, DEFAULT_LOD_DISTANCES, levelName, countDraw } from '../models/needle/lod.js';

export { LOD_LEVELS, DEFAULT_LOD_DISTANCES, levelName, countDraw };

/**
 * build(levelName) -> a level ({ group, ... }) for each wanted level. Returns { lod, L, built, setLevel, current,
 * stats, choice } where L maps level name -> level.
 */
export function makeLod(name, build, { levels = LOD_LEVELS, distances = {} } = {}) {
  const built = LOD_LEVELS.filter((l) => levels.includes(l));
  if (!built.length) built.push('high');
  const dist = { ...DEFAULT_LOD_DISTANCES, ...distances };
  const lod = new THREE.LOD(); lod.name = name;
  const L = {};
  for (const lv of built) { L[lv] = build(lv); lod.addLevel(L[lv].group, built[0] === lv ? 0 : dist[lv]); }
  let chosen = 'auto';
  const out = {
    lod, L, built, dist,
    get choice() { return chosen; },
    setLevel(x) {
      chosen = levelName(x);
      if (chosen !== 'auto' && !L[chosen]) chosen = built[0];
      lod.autoUpdate = chosen === 'auto';
      const idx = chosen === 'auto' ? lod.getCurrentLevel() : built.indexOf(chosen);
      lod.levels.forEach((lv, i) => { lv.object.visible = i === idx; });
      lod._currentLevel = idx;
      return chosen;
    },
    current: () => built[lod.getCurrentLevel()] || built[0],
    stats: () => Object.fromEntries(built.map((k) => [k, { ...countDraw(L[k].group), distance: k === built[0] ? 0 : dist[k] }])),
  };
  return out;
}

/** Which meshes of a level take which paint role (materials tagged userData.role): { base: [names], ... }. */
export function paintParts(root) {
  const out = { base: new Set(), stripe: new Set(), accent: new Set() };
  root.traverse((o) => { const r = o.isMesh && o.material?.userData?.role; if (r && out[r]) out[r].add(o.name || '(unnamed)'); });
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v].sort()]));
}
