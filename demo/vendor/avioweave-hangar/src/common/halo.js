// halo.js (shared): one visibility source per light, per frame, for every level of detail: visibility.js decides how much of a light
// the current camera sees (its real coverage, the airframe in the way, seen from the cockpit or not), and that one
// answer drives the halo, the small bright core and the lens' lit color together. Halos are never frustum-culled, so
// the answer is fresh even when a halo is off screen (view.lightSeen is what the last camera saw).
import * as THREE from 'three';
export function haloDriver(group, view, lightVisibility) {
  view.lightSeen = view.lightSeen || {};
  view.lightWhy = view.lightWhy || {};
  const eye = new THREE.Vector3(), at = new THREE.Vector3(), last = {};
  const see = (name, obj, renderer, camera) => {
    const frame = renderer.info.render.frame, c = last[name];
    if (c && c.frame === frame && c.camera === camera) return c.v;
    eye.setFromMatrixPosition(camera.matrixWorld); group.worldToLocal(eye);
    obj.getWorldPosition(at); group.worldToLocal(at);
    const v = lightVisibility(name, at, eye);
    last[name] = { frame, camera, v };
    view.lightSeen[name] = v.k; view.lightWhy[name] = v.why || '';
    return v;
  };
  const lamps = {};
  return {
    see,
    /** sprites: halo sprites; lens: optional lens mesh whose lit color is hidden with the halo when something blocks it. */
    attach(name, sprites, { lens = null, color = 0xffffff, dim = 0x000000 } = {}) {
      const L = lamps[name] = { on: false, blocked: false };
      for (const sp of sprites) {
        sp.frustumCulled = false;
        const base = sp.scale.x;
        sp.onBeforeRender = (renderer, scene, camera) => {
          const v = see(name, sp, renderer, camera);
          sp.material.opacity = v.k * (v.cockpit ? 0.35 : 1);
          const s = base * (v.cockpit ? 0.3 : 1); sp.scale.set(s, s, 1);
          L.blocked = v.k === 0 && /^behind/.test(v.why || '');
          if (lens) lens.material.color.setHex(L.on && !L.blocked ? color : dim);
        };
      }
      return L;
    },
    /** call from update(): on/off for a light (off lights report 0 seen) */
    set(name, on) {
      const L = lamps[name]; if (!L) return;
      L.on = !!on;
      if (!on) { view.lightSeen[name] = 0; view.lightWhy[name] = 'off'; }
    },
  };
}
