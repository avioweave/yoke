// livery-design.js - AeroWeave mask liveries (the 90-design catalog format) on top of the shared paint system.
//
// A design is four opaque rectangles (wing 2048x768, body 2048x512, nose 768x512, fin 1024x1024), each with a
// linear RGB mask: paint = mask.r * primary + mask.g * accent + mask.b * base, worked out in linear color. Every
// surface uses the SOURCE coordinates of its asset (the livery.json flips turn the pilot-perspective display
// coordinates into these):
//   wing  u root -> tip, v leading -> trailing edge    (both wings and both stabilizers, top and bottom)
//   body  u forward -> aft, v roof -> keel            (fuselage sides aft of the cowling, left and right)
//   nose  u forward -> aft, v roof -> keel            (the cowling sides)
//   fin   u forward -> aft, v tip -> root             (both sides of the fin and rudder)
// So left and right (and top and bottom) share one source point: a model's UVs only say where on the asset a point
// is, and the mirroring for the reader is already in the art. The registration is the exception: it is drawn on
// its own, after mirroring, so it reads correctly on both sides (bodyID gives its rectangle on the body).
//
// The four masks go into one texture (the "mask atlas", below), NoColorSpace and clamp-to-edge, with gutters
// that repeat each rectangle's edge pixels so filtering and mipmaps never bleed one asset into the next.
// Pure parts (layout, parsing, paint math) run in node; loadLiveryAtlas and the shader need a page.
import { registrationSlots } from './registration.js';
import * as THREE from 'three';
import { surfaceMatrix, applyMatrix, designFromRecord, recordVersion } from './livery-catalog.js';

export const LIVERY_ASSETS = { wing: [2048, 768], body: [2048, 512], nose: [768, 512], fin: [1024, 1024] };
export const LIVERY_SURFACES = [
  'wing.left.top', 'wing.left.bottom', 'wing.right.top', 'wing.right.bottom',
  'horizontalStabilizer.left.top', 'horizontalStabilizer.left.bottom', 'horizontalStabilizer.right.top', 'horizontalStabilizer.right.bottom',
  'body.left', 'body.right', 'nose.left', 'nose.right', 'fin.left', 'fin.right',
];
const G = 16;   // gutter (full-size pixels) around each rectangle
/** Where each asset sits in the mask atlas, in full-size pixels (x, y from the top left). 'base' is a pure-base swatch. */
export const ATLAS = (() => {
  const wing = { x: G, y: G, w: 2048, h: 768 };
  const body = { x: G, y: wing.y + wing.h + 2 * G, w: 2048, h: 512 };
  const nose = { x: G, y: body.y + body.h + 2 * G, w: 768, h: 512 };
  const fin = { x: 2048 + G - 1024, y: nose.y, w: 1024, h: 1024 };
  const base = { x: nose.x + nose.w + 2 * G, y: nose.y, w: fin.x - 2 * G - (nose.x + nose.w + 2 * G), h: 512 };
  return { wing, body, nose, fin, base, W: 2048 + 2 * G, H: fin.y + fin.h + G };
})();

/** Atlas texture coordinates (three.js, texture.flipY = false, so v runs down like the canvas) of source (u, v) on an asset. */
export function atlasUV(asset, u, v) {
  const r = ATLAS[asset], cu = Math.min(1, Math.max(0, u)), cv = Math.min(1, Math.max(0, v));
  return [(r.x + cu * r.w) / ATLAS.W, (r.y + cv * r.h) / ATLAS.H];
}
/**
 * The display -> source transform of one surface: the clockwise rotation is undone after the flips (Fleet rule;
 * livery-catalog.js surfaceMatrix). The first batch only ever flips; Fleet rotates the blimp's horizontal fins.
 */
export function sourceUV(design, key, u, v) {
  const s = design.surfaces?.[key];
  if (!s) throw new RangeError('Unknown surface: ' + key);
  return applyMatrix(s.matrix || surfaceMatrix(s), u, v);
}

const hexNum = (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16));
/**
 * Read a livery.json (an object, plus the URL it came from) into the design Needle and friends take:
 * { id, name, colors: { primary, accent, base } (numbers), maskUrls: { wing, body, nose, fin }, textureUrls, bodyID, surfaces }.
 */
export function designFromJson(json, baseUrl = '', options = {}) {
  // Fleet (version 2) records: per-type surfaces, palettes and folders (livery-catalog.js)
  if (recordVersion(json) >= 2) return designFromRecord(json, baseUrl || globalThis.location?.href, options);
  const url = (f) => (baseUrl ? new URL(f, baseUrl).href : f);
  const maskUrls = {}, textureUrls = {};
  for (const a of Object.keys(LIVERY_ASSETS)) {
    const asset = json.assets?.[a];
    if (!asset) throw new Error(`livery ${json.id}: no ${a} asset`);
    maskUrls[a] = url(asset.mask); textureUrls[a] = url(asset.texture);
  }
  const colors = {}; for (const k of ['primary', 'accent', 'base']) colors[k] = hexNum(json.colors[k]);
  const surfaces = {};
  for (const [k, s] of Object.entries(json.surfaces || {})) surfaces[k] = { ...s, matrix: surfaceMatrix(s) };
  return { id: json.id, name: json.name, version: 1, type: 'airplane', palette: 'default', colors, maskUrls, textureUrls, wrap: {}, bodyID: json.bodyID, surfaces, registration: registrationSlots(json), body: 'original' };
}
/** Fetch a livery.json and read it (a page or node 18+ with a URL fetch can load). */
export async function loadLiveryDesign(url, options = {}) {
  const json = await (await fetch(url)).json();
  return designFromJson(json, new URL(url, globalThis.location?.href).href, options);
}
/** The body ID rectangle in SOURCE body coordinates [u0, v0, u1, v1] (the same on both sides). */
export function bodyIdRect(design, side = 'left') {
  const r = design.bodyID?.[side];
  if (!r) return null;
  const [a, b] = [sourceUV(design, `body.${side}`, r[0], r[1]), sourceUV(design, `body.${side}`, r[2], r[3])];
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
const toSrgb = (c) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
const lin = (hex) => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255].map((x) => toLinear(x / 255));
/** The paint for one mask sample (r, g, b in 0..1, linear data), as an sRGB hex: the shader's math, for tests and tools. */
export function liveryPaint([r, g, b], colors) {
  const P = lin(hexNum(colors.primary)), A = lin(hexNum(colors.accent)), B = lin(hexNum(colors.base));
  const c = [0, 1, 2].map((i) => Math.min(1, r * P[i] + g * A[i] + b * B[i]));
  return c.reduce((h, x) => (h << 8) | Math.round(toSrgb(x) * 255), 0);
}

// ------------------------------------------------------------------ page only
async function rawImage(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url.split('/').slice(-2).join('/')}: HTTP ${res.status}`);
  const blob = await res.blob();
  // masks are data: no color conversion, no premultiplying
  return createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
}
/** Build the mask atlas texture for a design. scale 0.5 makes a 1040 x 1192 texture (full size is 2080 x 2384). */
export async function loadLiveryAtlas(design, { scale = 0.5 } = {}) {
  const missing = Object.keys(LIVERY_ASSETS).filter((a) => !design.maskUrls?.[a]);
  if (missing.length) throw new Error(`livery ${design.id}: no ${missing.join(', ')} mask (is it an airplane design?)`);
  const imgs = await Promise.all(Object.keys(LIVERY_ASSETS).map(async (a) => [a, await rawImage(design.maskUrls[a])]));
  const W = Math.round(ATLAS.W * scale), H = Math.round(ATLAS.H * scale);
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { colorSpace: 'srgb' });
  g.imageSmoothingEnabled = true;
  g.fillStyle = '#0000ff'; g.fillRect(0, 0, W, H);   // anything not covered is base
  const S = (x) => x * scale;
  for (const [a, img] of imgs) {
    const r = ATLAS[a];
    // gutters: stretch the rectangle's edge rows and columns outward, then the rectangle itself. An asset that
    // repeats in U (Fleet wrapU 'repeat') takes its side gutters from the opposite edge instead.
    g.drawImage(img, 0, 0, img.width, 1, S(r.x), S(r.y - G), S(r.w), S(G));
    g.drawImage(img, 0, img.height - 1, img.width, 1, S(r.x), S(r.y + r.h), S(r.w), S(G));
    if (design.wrap?.[a] === 'repeat') {
      const gw = Math.max(1, Math.round(img.width * G / r.w));
      g.drawImage(img, img.width - gw, 0, gw, img.height, S(r.x - G), S(r.y), S(G), S(r.h));
      g.drawImage(img, 0, 0, gw, img.height, S(r.x + r.w), S(r.y), S(G), S(r.h));
    } else {
      g.drawImage(img, 0, 0, 1, img.height, S(r.x - G), S(r.y), S(G), S(r.h));
      g.drawImage(img, img.width - 1, 0, 1, img.height, S(r.x + r.w), S(r.y), S(G), S(r.h));
    }
    for (const [sx, sy, dx, dy] of [[0, 0, -G, -G], [img.width - 1, 0, r.w, -G], [0, img.height - 1, -G, r.h], [img.width - 1, img.height - 1, r.w, r.h]]) g.drawImage(img, sx, sy, 1, 1, S(r.x + dx), S(r.y + dy), S(G), S(G));
    g.drawImage(img, S(r.x), S(r.y), S(r.w), S(r.h));
    img.close?.();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace; tex.flipY = false;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4;
  tex.name = `livery-${design.id}`;
  return tex;
}

/**
 * Teach a MeshStandardMaterial to paint from the mask atlas. Shares one uniform set (`state.uniforms`) between all
 * the materials of a model so a design change is one update. Meshes need a `liveryUv` attribute (atlas coordinates).
 * Earlier onBeforeCompile hooks (like Needle's cabin cut-out) still run first.
 */
export function liveryUniforms() {
  return { liveryOn: { value: 0 }, liveryMask: { value: null }, liveryPrimary: { value: new THREE.Color() }, liveryAccent: { value: new THREE.Color() }, liveryBase: { value: new THREE.Color() } };
}
export function addLiveryShader(material, uniforms) {
  if (material.userData.liveryShader) return material;
  const prev = material.onBeforeCompile, prevKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (sh, r) => {
    prev?.call(material, sh, r);
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 liveryUv;\nvarying vec2 vLiveryUv;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLiveryUv = liveryUv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float liveryOn; uniform sampler2D liveryMask; uniform vec3 liveryPrimary, liveryAccent, liveryBase;\nvarying vec2 vLiveryUv;')
      .replace('#include <map_fragment>', `#include <map_fragment>
  if (liveryOn > 0.5) {
    vec3 lm = texture2D(liveryMask, vLiveryUv).rgb;
    lm /= max(lm.r + lm.g + lm.b, 1e-4);   // the channels sum to one; keep filtered edges exact
    diffuseColor.rgb = lm.r * liveryPrimary + lm.g * liveryAccent + lm.b * liveryBase;
  }`);
  };
  material.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|livery';
  material.userData.liveryShader = true;
  material.needsUpdate = true;
  return material;
}
/** Point the shared uniforms at a design (or turn the livery off with null). Colors are converted to linear. */
export function setLiveryUniforms(uniforms, design, atlas) {
  if (!design || !atlas) { uniforms.liveryOn.value = 0; return; }
  uniforms.liveryMask.value = atlas;
  uniforms.liveryPrimary.value.setHex(design.colors.primary);
  uniforms.liveryAccent.value.setHex(design.colors.accent);
  uniforms.liveryBase.value.setHex(design.colors.base);
  uniforms.liveryOn.value = 1;
}
