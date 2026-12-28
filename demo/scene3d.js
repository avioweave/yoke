// scene3d.js - the demo's 3D view: the retractable-gear trainer Needle (from the AvioWeave Hangar package, vendored
// in demo/vendor/avioweave-hangar/ by `npm run sync-hangar`) standing in a dim hangar, seen from behind the left wing
// and a little above, flown by the yoke through the pretend airplane (airplane.js): ailerons and elevator from the
// yoke, outside lights from the switches (the nav lights also tint the floor under the wingtips and tail), the
// propeller from the ignition key, panel and avionics glow from the master and avionics switches. Realistic only:
// the hangar's 'sim' mode, real flash rates. No text is drawn over the view; the word list beside it names every
// part. Adapted from the AvioWeave Throttle Quadrant demo.
// Returns null when the browser has no WebGL (main.js then shows the word list only).
import * as THREE from 'three';
import { buildRetractablePlane, LIVERY_PRESETS } from './vendor/avioweave-hangar/src/index.js';
import { sceneState } from './airplane.js';

export function webglAvailable() {
  try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; }
}

export function createView3d(figure) {
  if (!webglAvailable()) return null;
  const canvas = figure.querySelector('canvas');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); } catch { return null; }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d1117);
  const camera = new THREE.PerspectiveCamera(28, 1.4, 0.5, 200);
  const hemi = new THREE.HemisphereLight(0xdde8f5, 0x565c64, 0.8);
  const sun = new THREE.DirectionalLight(0xffffff, 0.6); sun.position.set(-6, 10, -4);
  const fill = new THREE.DirectionalLight(0xe6eefc, 0.7); fill.position.set(-5, 1.2, -7);
  scene.add(hemi, sun, fill);

  // the most detailed level, standing on its wheels (no jacks: this demo never moves the gear); the device demos
  // keep the classic red and navy stripes
  const plane = buildRetractablePlane({ ...LIVERY_PRESETS[1], level: 'high', mode: 'sim', jacks: false });
  scene.add(plane.group);

  // hangar floor: a big disc, lighter under the airplane, with faint rings
  const floorC = document.createElement('canvas'); floorC.width = floorC.height = 512;
  const fg = floorC.getContext('2d');
  const fl = fg.createRadialGradient(256, 256, 0, 256, 256, 256);
  fl.addColorStop(0, '#4b525b'); fl.addColorStop(0.3, '#3a4048'); fl.addColorStop(1, '#161a20');
  fg.fillStyle = fl; fg.fillRect(0, 0, 512, 512);
  fg.strokeStyle = 'rgba(255,255,255,0.06)'; fg.lineWidth = 2;
  for (let r = 20; r < 256; r += 28) { fg.beginPath(); fg.arc(256, 256, r, 0, Math.PI * 2); fg.stroke(); }
  const floorTex = new THREE.CanvasTexture(floorC); floorTex.colorSpace = THREE.SRGBColorSpace;
  const floor = new THREE.Mesh(new THREE.CircleGeometry(30, 64), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = plane.groundY - 0.002; scene.add(floor);

  // landing light = narrow, bright, far ahead; taxi light = wide, dimmer, close in front of the nose wheel. Each is
  // a real spot light plus a soft pool drawn on the floor, so the beam's footprint shows on the dark floor.
  const spot = (name, color, angle, reach, distance) => {
    const s = new THREE.SpotLight(color, 0, distance, angle, 0.7, 1.5);
    s.userData = { name, reach };
    scene.add(s, s.target);
    return s;
  };
  const landingSpot = spot('landing', 0xfff4d8, 0.16, 7, 24), taxiSpot = spot('taxi', 0xffe8c0, 0.95, 1.2, 7);
  const aim = (s) => {
    plane.lamps[s.userData.name].lens.getWorldPosition(s.position);
    s.target.position.set(s.position.x, plane.groundY, s.position.z - s.userData.reach);
  };
  const poolC = document.createElement('canvas'); poolC.width = poolC.height = 128;
  { const g = poolC.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128); }
  const poolTex = new THREE.CanvasTexture(poolC); poolTex.colorSpace = THREE.SRGBColorSpace;
  const pool = (name, color, w, len, ahead, opacity) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: poolTex, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.x = -Math.PI / 2; m.scale.set(w, len, 1); m.visible = false; m.userData = { name, ahead };
    scene.add(m);
    return m;
  };
  const taxiPool = pool('taxi', 0xffdca8, 2.6, 2.3, 1.45, 0.42), landingPool = pool('landing', 0xfff2d0, 1.1, 5.2, 6.4, 0.6);
  const place = (m) => {
    plane.lamps[m.userData.name].lens.getWorldPosition(m.position);
    m.position.set(m.position.x, floor.position.y + 0.005, m.position.z - m.userData.ahead);
  };
  // nav lights: their colored light on the floor, so you can tell they are on even where the wingtip lens itself is
  // small. Red just outboard of the left wingtip light, green of the right one, a faint white behind the tail light.
  // Placed each frame from the lamps' real positions in the model (navLeft, navRight at the wingtips, tail on the
  // rudder's trailing edge); [side, back] = meters outboard and aft of the lamp.
  const navPools = [
    ['navLeft', 0xff2a1f, 1.3, [-0.35, 0], 0.4], ['navRight', 0x22ff55, 1.3, [0.35, 0], 0.4], ['tail', 0xffffff, 1.0, [0, 0.55], 0.18],
  ].map(([lamp, color, size, offset, opacity]) => {
    const m = pool(lamp, color, size, size, 0, opacity);
    m.name = lamp + '-pool'; m.userData.offset = offset;
    return m;
  });
  const placeNav = (m) => {
    plane.lamps[m.userData.name].lens.getWorldPosition(m.position);
    m.position.set(m.position.x + m.userData.offset[0], floor.position.y + 0.005, m.position.z + m.userData.offset[1]);
  };

  // camera: behind the left wing and above, so the ailerons and the elevator are in sight; 'front' shows the whole
  // airplane from ahead (cabin glow through the canopy); 'cabin' is the hangar's Cabin view of the panel and radios
  // a direction from the hangar demo's orbit angles (around = az, up = el), so its preset views can be reused as is
  function orbitDir(az, el) { return new THREE.Vector3(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az)); }
  const VIEWS = {
    // k = distance factor; the rear view stands back a little so the near (left) wingtip and its red light stay in view
    rear: { target: new THREE.Vector3(-0.4, 0.9, 0.4), dir: new THREE.Vector3(-0.62, 0.5, 0.62).normalize(), k: 1.06 },
    front: { target: new THREE.Vector3(-0.85, 0.8, -0.75), dir: new THREE.Vector3(-0.5, 0.30, -0.81).normalize(), k: 0.92 },
    // the hangar's own Cabin view (its demo's 'cabin' spot since 0.6.5: target, around -0.18, up 0.5, 1.4 m): the
    // panel and radio stack through the canopy from behind the seats. Bus 1 lights the upper stack, bus 2 the lower
    // stack and the amber autopilot strip
    cabin: { target: new THREE.Vector3(0.05, 1.4, -1.92), dir: orbitDir(-0.18, 0.5), distance: 1.4 },
  };
  let view = VIEWS.rear;
  function resize() {
    const w = canvas.clientWidth || 600, h = canvas.clientHeight || 340;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // distance so a ~10.6 m wide, ~5 m tall airplane fits both ways
    const vfov = (camera.fov * Math.PI) / 180, hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    const d = view.distance ?? Math.max(3.4 / Math.tan(vfov / 2), 5.4 / Math.tan(hfov / 2)) * view.k;
    camera.position.copy(view.target).addScaledVector(view.dir, d);
    camera.lookAt(view.target);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(canvas);

  let airplane = null, last = performance.now(), raf = 0;
  function render() {
    const now = performance.now(), dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
    if (airplane) {
      const S = sceneState(airplane);
      plane.update(S, dt);
      aim(landingSpot); aim(taxiSpot); place(taxiPool); place(landingPool);
      const taxi = plane.view.lights.taxiShining;
      landingSpot.intensity = S.lights.landing ? 80 : 0;
      taxiSpot.intensity = taxi ? 16 : 0;
      taxiPool.visible = taxi; landingPool.visible = !!S.lights.landing;
      for (const m of navPools) { placeNav(m); m.visible = !!S.lights.nav; }   // the hangar is always dim: night strength
    }
    renderer.render(scene, camera);
    const v = plane.view;
    Object.assign(api.state, { rpm: v.rpm, propDisc: v.propDisc, propAngle: v.propAngle, lights: { ...v.lights }, lit: { ...v.lit }, cabin: { ...v.cabin }, controls: { ...v.controls }, surfaceDeg: { ...v.surfaceDeg }, mode: v.mode, frames: api.state.frames + 1 });
  }
  function loop() { render(); raf = requestAnimationFrame(loop); }

  const api = {
    plane, scene, camera, renderer, canvas, pools: { taxi: taxiPool, landing: landingPool, navLeft: navPools[0], navRight: navPools[1], tail: navPools[2] },
    state: { frames: 0, view: 'rear' },
    sync(a) { airplane = a; },
    /** Draw one frame now (tests); dt = seconds to advance the propeller and the control surfaces. */
    render(dt) { if (dt != null) last = performance.now() - dt * 1000; render(); return api.state; },
    /** 'rear' (ailerons and elevator in sight), 'front' (the whole airplane from ahead) or 'cabin' (the radios) */
    setView(v) { view = VIEWS[v] || VIEWS.rear; api.state.view = VIEWS[v] ? v : 'rear'; resize(); },
    start() { if (!raf) loop(); },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
  resize();
  return api;
}
