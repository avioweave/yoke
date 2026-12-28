// light-visibility.js - shared by every hangar model: which outside lights a viewer can see, and how strongly. Each
// light shines only into its real coverage (14 CFR 23.1385-23.1401 for airplanes; 27.1385-27.1401 says the same for
// rotorcraft; ultralights carry an anticollision light for twilight, 14 CFR 103.11), and the airframe hides a light
// behind a solid part. A model gives its own coverage table, a `solidAt(p)` proxy of its airframe and, if it has
// one, an `inCabin(p)` test; the result drives the halos (halo.js). Pure math, node tested.
export const clamp01 = (x) => Math.min(1, Math.max(0, x));
const DEG = 180 / Math.PI;
const soft = (x, w = 4) => clamp01(x / w + 0.5);   // 0..1 across a 4-degree edge

/**
 * 0..1: how much of a light with coverage c reaches direction d (unit vector from the lamp toward the viewer, model
 * frame: nose toward -Z, right +X, up +Y). Types: nav (forward through `to` degrees to its own `side`), aft (within
 * `half` degrees of straight back), wide (its own side and a little past), cone (within `half` of straight ahead),
 * down (within `half` of straight down), all.
 */
export function coverageOf(c, d) {
  if (!c) return 1;
  switch (c.type) {
    case 'nav': { const a = Math.atan2(c.side * d.x, -d.z) * DEG; return soft(c.to - a) * soft(a + 2); }
    case 'aft': { const a = Math.abs(Math.atan2(d.x, d.z)) * DEG; return soft(c.half - a); }
    case 'wide': { const a = Math.atan2(c.side * d.x, -d.z) * DEG; return soft(a + 12); }
    case 'cone': return soft(c.half - Math.acos(Math.max(-1, Math.min(1, -d.z))) * DEG);
    case 'down': return soft(c.half - Math.acos(Math.max(-1, Math.min(1, -d.y))) * DEG);
    case 'up': return soft(c.half - Math.acos(Math.max(-1, Math.min(1, d.y))) * DEG);
    default: return 1;
  }
}

/** A model's light visibility: { coverage(name, d), blocker(lamp, eye), lightVisibility(name, lamp, eye) }. */
export function makeLightVisibility({ coverage = {}, solidAt = () => null, inCabin = () => false, behindDeg = 100, skip = 0.07, samples = 64 } = {}) {
  const cov = (name, d) => coverageOf(coverage[name], d);
  function blocker(lamp, eye, o = {}) {
    const sk = o.skip ?? skip, n = o.samples ?? samples;
    const dx = eye.x - lamp.x, dy = eye.y - lamp.y, dz = eye.z - lamp.z, len = Math.hypot(dx, dy, dz);
    if (len < 1e-6) return null;
    for (let i = 1; i < n; i++) {
      const t = sk / len + (1 - sk / len) * (i / n);
      if (t >= 1) break;
      const hit = solidAt({ x: lamp.x + dx * t, y: lamp.y + dy * t, z: lamp.z + dz * t });
      if (hit) return hit;
    }
    return null;
  }
  /** { k (0..1), cockpit (the eye is in the cabin), why }; from the cabin, lights behind the seats are hidden. */
  function lightVisibility(name, lamp, eye) {
    const dx = eye.x - lamp.x, dy = eye.y - lamp.y, dz = eye.z - lamp.z, len = Math.hypot(dx, dy, dz) || 1e-9;
    const d = { x: dx / len, y: dy / len, z: dz / len };
    const cockpit = inCabin(eye);
    const k = cov(name, d);
    if (k <= 0) return { k: 0, cockpit, why: 'outside its coverage' };
    if (cockpit) {
      const back = Math.acos(Math.max(-1, Math.min(1, -(lamp.z - eye.z) / len))) * DEG;
      if (back > behindDeg) return { k: 0, cockpit, why: 'behind the seat' };
    }
    const b = blocker(lamp, eye);
    if (b) return { k: 0, cockpit, why: 'behind the ' + b };
    return { k, cockpit, why: '' };
  }
  return { coverage: cov, blocker, lightVisibility };
}
