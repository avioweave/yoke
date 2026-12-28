// lod.js - Needle's three levels of detail ("LOD"): how much geometry each one builds, the camera distances where
// three.js switches between them, counting triangles and draw calls, and merging still parts into fewer meshes.
//
//   high   - every part: the cabin under the canopy, de-ice boots, antennas, smooth curves (close-up and hero shots)
//   medium - the same shape with about a quarter of the segments, no cabin (dark tinted glass instead), no antennas,
//            and the parts that never move merged into one mesh per material (fewer draw calls)
//   low    - a few hundred triangles: simple tapered shapes with the colors baked in; still the same outline,
//            paint, gear, propeller, flaps and control surfaces, and lights (for far away)
import * as THREE from 'three';

export const LOD_LEVELS = ['high', 'medium', 'low'];
/** Meters from the camera where each level starts (three.js THREE.LOD distances). */
export const DEFAULT_LOD_DISTANCES = { high: 0, medium: 25, low: 70 };

// what the high and medium builders make
export const DETAIL = {
  high: { name: 'high', ringN: 40, zSteps: 44, foilN: 14, wingStep: 0.4, tipSteps: 4, tailSteps: 5, cabin: true, antennas: true,
    wheelSeg: 24, tireSeg: 10, strutSeg: 10, lens: [12, 8], canopy: [24, 10], frameSeg: [128, 6], patch: 1, spinnerSeg: 24, merge: false, shimmer: true },
  medium: { name: 'medium', ringN: 16, zSteps: 16, foilN: 6, wingStep: 1.2, tipSteps: 2, tailSteps: 2, cabin: false, antennas: false,
    wheelSeg: 10, tireSeg: 5, strutSeg: 6, lens: [6, 4], canopy: [8, 4], frameSeg: [40, 4], patch: 0.5, spinnerSeg: 10, merge: true, shimmer: false },
};

/** Normalize a level choice: 'high' | 'medium' | 'low' | 0 | 1 | 2, or 'auto'. Returns the name or 'auto' (default). */
export function levelName(x) {
  if (typeof x === 'number' && LOD_LEVELS[x]) return LOD_LEVELS[x];
  if (typeof x === 'string' && (LOD_LEVELS.includes(x) || x === 'auto')) return x;
  return 'auto';
}

/** Triangles and draw calls of what `root` would draw right now (visible flags inside it; the root's own flag is
 * ignored so a hidden level can still be measured). */
export function countDraw(root) {
  let triangles = 0, drawCalls = 0;
  const walk = (o, top) => {
    if (!top && !o.visible) return;
    if (o.isMesh || o.isSprite) {
      drawCalls += 1;
      if (o.isSprite) triangles += 2;
      else { const g = o.geometry; triangles += Math.floor((g.index ? g.index.count : g.attributes.position.count) / 3); }
    }
    for (const c of o.children) walk(c, false);
  };
  walk(root, true);
  return { triangles, drawCalls };
}

/** Merge geometries (indexed or not) that share the same attributes into one indexed geometry. */
export function mergeGeometries(list) {
  const names = Object.keys(list[0].attributes);
  const out = new THREE.BufferGeometry(), idx = [];
  const arrays = Object.fromEntries(names.map((n) => [n, []]));
  let base = 0;
  for (const g of list) {
    const count = g.attributes.position.count;
    for (const n of names) { const a = g.attributes[n]; for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) arrays[n].push(a.array[i * a.itemSize + k]); }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(g.index.getX(i) + base);
    else for (let i = 0; i < count; i++) idx.push(base + i);
    base += count;
  }
  for (const n of names) out.setAttribute(n, new THREE.Float32BufferAttribute(arrays[n], list[0].attributes[n].itemSize));
  out.setIndex(idx);
  return out;
}

/**
 * Merge a group's direct child meshes that never move into one mesh per material (and per attribute set). Meshes
 * named in `keep`, or with userData.keep, stay as they are.
 */
export function mergeStill(group, keep = []) {
  const buckets = new Map();
  for (const m of [...group.children]) {
    if (!m.isMesh || m.userData.keep || keep.includes(m.name) || Array.isArray(m.material)) continue;
    const key = m.material.uuid + '|' + Object.keys(m.geometry.attributes).sort().join(',');
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(m);
  }
  for (const list of buckets.values()) {
    if (list.length < 2) continue;
    const geos = list.map((m) => { m.updateMatrix(); const g = m.geometry.clone(); g.applyMatrix4(m.matrix); return g; });
    const merged = new THREE.Mesh(mergeGeometries(geos), list[0].material);
    merged.name = 'merged-' + (list[0].name || 'parts');
    merged.renderOrder = Math.max(...list.map((m) => m.renderOrder));
    for (const m of list) { group.remove(m); m.geometry.dispose(); }
    for (const g of geos) g.dispose();
    group.add(merged);
  }
}
