// livery-catalog.js - reading an AvioWeave Liveries catalog: the 'Fleet' batch (version 2: five aircraft types, a
// default and a 'colorful' palette per type, rotations and wrap modes) and the first batch (version 1: airplane only,
// flips only). PURE: runs in node and pages; only loadLiveryCatalog fetches.
//
// The hangar never copies livery images. A page points at a liveries site (by default the AvioWeave Liveries Pages
// site on the same origin, '../avioweave-liveries/' next to '/avioweave-hangar/'), reads its catalog.json and loads the
// masks straight from there:
//
//   const cat = await loadLiveryCatalog(liveriesBase(location.href));        // { url, base, designs }
//   const entry = findDesign(cat.designs, 'C02');
//   const design = designFromRecord(entry, cat.url, { type: 'airplane', palette: 'colorful' });
//   await plane.applyDesign(design);
//
// Transform rule (Fleet README): a surface's image is rotated clockwise FIRST, then flipped for display. So going from
// a display point (u, v) back to the stored image undoes the flips, then the rotation. surfaceMatrix() gives that as
// a 2x3 matrix (each row dotted with [u, v, 1]), the same as the Fleet helper's resolveSurface().matrix; a surface's
// own `matrix` field wins when present.
import { registrationSlots } from './registration.js';

export const LIVERY_TYPES = ['airplane', 'helicopter', 'paraglider', 'balloon', 'blimp'];
export const LIVERY_PALETTE_NAMES = ['default', 'colorful', 'custom'];
/** Where the liveries site lives, relative to the hangar page (both are project sites on lewismoten.github.io). */
export const DEFAULT_LIVERIES_BASE = '../avioweave-liveries/';
/** The gallery's live link: BroadcastChannel name and localStorage key of the last selection. */
export const LIVERY_CHANNEL = 'avioweave-livery';
export const LIVERY_SELECTION_KEY = 'avioweave.livery.selection';
/** The asset that stands for a design in a picker when the catalog has no thumbnails, per aircraft type. */
export const THUMB_ASSET = { airplane: 'body', helicopter: 'cabin', paraglider: 'canopy', balloon: 'gore', blimp: 'envelope' };

// ------------------------------------------------------------------ 2x3 matrices (display -> source)
export const IDENTITY = [[1, 0, 0], [0, 1, 0]];
/** (a after b): apply b first, then a. */
export function composeMatrix(a, b) {
  return [0, 1].map((r) => [
    a[r][0] * b[0][0] + a[r][1] * b[1][0],
    a[r][0] * b[0][1] + a[r][1] * b[1][1],
    a[r][0] * b[0][2] + a[r][1] * b[1][2] + a[r][2],
  ]);
}
export function invertMatrix(m) {
  const [[a, b, c], [d, e, f]] = m, det = a * e - b * d;
  if (Math.abs(det) < 1e-12) throw new RangeError('livery transform is not invertible');
  const ia = e / det, ib = -b / det, id = -d / det, ie = a / det;
  return [[ia, ib, -(ia * c + ib * f)], [id, ie, -(id * c + ie * f)]];
}
export const applyMatrix = (m, u, v) => [m[0][0] * u + m[0][1] * v + m[0][2], m[1][0] * u + m[1][1] * v + m[1][2]];
export const isIdentity = (m, eps = 1e-9) => m.every((row, r) => row.every((x, c) => Math.abs(x - IDENTITY[r][c]) <= eps));

// undoing a clockwise rotation of the stored image: rotated (u, v) -> stored (u, v)
const UNROTATE = {
  0: IDENTITY,
  90: [[0, 1, 0], [-1, 0, 1]],      // (u, v) -> (v, 1 - u)
  180: [[-1, 0, 1], [0, -1, 1]],    // (u, v) -> (1 - u, 1 - v)
  270: [[0, -1, 1], [1, 0, 0]],     // (u, v) -> (1 - v, u)
};
/** Display (top-left UV of the surface as seen) -> source (the stored image) for one surface record. */
export function surfaceMatrix(s = {}) {
  if (Array.isArray(s.matrix) && s.matrix.length === 2 && s.matrix.every((r) => Array.isArray(r) && r.length === 3)) return s.matrix.map((r) => r.map(Number));
  const rot = (((Number(s.rotationDegrees) || 0) % 360) + 360) % 360;
  if (!UNROTATE[rot]) throw new RangeError(`livery rotation ${s.rotationDegrees} is not a quarter turn`);
  const flip = [[s.flipU ? -1 : 1, 0, s.flipU ? 1 : 0], [0, s.flipV ? -1 : 1, s.flipV ? 1 : 0]];
  return composeMatrix(UNROTATE[rot], flip);
}

// ------------------------------------------------------------------ records
const hexNum = (c) => (typeof c === 'number' ? c : parseInt(String(c).replace('#', ''), 16));
const HEX = /^#?[0-9a-f]{6}$/i;
/** 1 for the first batch, 2 for Fleet (and anything newer that keeps its shape). */
export const recordVersion = (r) => (Number(r?.version) >= 2 || r?.types ? Math.max(2, Number(r.version) || 2) : 1);
/** The aircraft types a record has surfaces for. */
export function recordTypes(r) {
  if (!r) return [];
  if (r.types && typeof r.types === 'object') return Object.keys(r.types).filter((t) => Array.isArray(r.types[t]) && r.types[t].length);
  return [r.aircraftType || 'airplane'];
}
/** The URL a record's file names are relative to: catalog.json URL + folder, or the livery.json URL itself. */
export function recordBase(r, url) {
  const base = String(url);
  return r?.folder ? new URL(String(r.folder).replace(/\/?$/, '/'), base).href : new URL('.', base).href;
}
const fileUrl = (r, url, file) => (file ? new URL(file, recordBase(r, url)).href : null);

/**
 * The colors for a record on one aircraft type: 'default' (the red / blue / white mask key), 'colorful' (the
 * alternate palette) or 'custom' (custom over the default). Version 1 records have only `colors`. Numbers out.
 */
export function paletteColors(r, type = 'airplane', palette = 'default', custom = null) {
  const pals = r?.aircraftPalettes?.[type];
  const pick = palette === 'colorful' ? pals?.colorful : pals?.default;
  const src = pick || r?.colors || { primary: '#D71928', accent: '#1548AC', base: '#FFFFFF' };
  const out = {};
  for (const k of ['primary', 'accent', 'base']) {
    const c = palette === 'custom' && custom && custom[k] != null && (typeof custom[k] === 'number' || HEX.test(custom[k])) ? custom[k] : src[k];
    out[k] = hexNum(c);
  }
  return out;
}
/** Whether a record carries a real alternate palette for the type. */
export const hasColorful = (r, type = 'airplane') => !!r?.aircraftPalettes?.[type]?.colorful;

/**
 * One surface of a record, ready to sample: absolute file URLs, palette colors, size, U wrap mode and the display ->
 * source matrix (with sourceUV(u, v)). Same answers as the Fleet batch's surfaces.mjs resolveSurface().
 */
export function resolveSurface(r, key, url, palette = 'default') {
  const s = r?.surfaces?.[key];
  if (!s) throw new RangeError('Unknown surface ' + key);
  const a = r.assets?.[s.asset];
  if (!a) throw new RangeError(`surface ${key}: no asset ${s.asset}`);
  const matrix = surfaceMatrix(s), src = a.paletteSource || 'airplane';
  return {
    key, asset: s.asset, width: a.width, height: a.height, wrapU: s.wrapU || 'clamp',
    texture: fileUrl(r, url, palette === 'colorful' && a.colorful ? a.colorful : a.texture), mask: fileUrl(r, url, a.mask), vector: fileUrl(r, url, a.vector),
    colors: paletteColors(r, src, palette === 'colorful' ? 'colorful' : 'default'), matrix, sourceUV: (u, v) => applyMatrix(matrix, u, v),
  };
}

/**
 * A record (catalog entry or livery.json, version 1 or 2) -> the design the hangar's models take:
 * { id, name, version, type, palette, colors, maskUrls, textureUrls, wrap, bodyID, surfaces (with .matrix) }.
 * Only the assets the type's surfaces use are listed.
 */
export function designFromRecord(r, url, { type = 'airplane', palette = 'default', colors = null, body = 'clean' } = {}) {
  if (!r || !r.assets || !r.surfaces) throw new Error('not a livery record');
  const version = recordVersion(r);
  if (!recordTypes(r).includes(type)) throw new Error(`livery ${r.id} has no ${type} surfaces`);
  const keys = version >= 2 ? r.types[type] : Object.keys(r.surfaces);
  const pal = LIVERY_PALETTE_NAMES.includes(palette) ? palette : 'default';
  const surfaces = {}, maskUrls = {}, textureUrls = {}, wrap = {};
  for (const k of keys) {
    const s = r.surfaces[k];
    if (!s) throw new Error(`livery ${r.id}: no surface ${k}`);
    let a = r.assets[s.asset];
    if (!a) throw new Error(`livery ${r.id}: no ${s.asset} asset`);
    // liveries 0.1.2+: the body without the old plain registration area ("clean"), unless body: 'original' is asked
    // for (registration-interface.md section 1); same uv mapping
    if (a.clean && body !== 'original') a = { ...a, mask: a.clean.mask ?? a.mask, texture: a.clean.texture ?? a.texture, colorful: a.clean.colorful ?? a.colorful };
    surfaces[k] = { ...s, matrix: surfaceMatrix(s) };
    maskUrls[s.asset] = fileUrl(r, url, a.mask);
    textureUrls[s.asset] = fileUrl(r, url, pal === 'colorful' && a.colorful ? a.colorful : a.texture);
    wrap[s.asset] = wrap[s.asset] === 'repeat' || s.wrapU === 'repeat' ? 'repeat' : 'clamp';
  }
  return {
    id: r.id, name: r.name, version, type, palette: pal, colors: paletteColors(r, type, pal, colors),
    maskUrls, textureUrls, wrap, bodyID: r.bodyID, surfaces, collection: r.collection, series: r.series,
    registration: registrationSlots(r), body: body === 'original' ? 'original' : 'clean',
  };
}

/** A picture for a picker: the catalog's thumbnail when it has one, else the type's main color image. */
export function thumbnailUrl(r, url, type = 'airplane', palette = 'default') {
  const t = r?.thumbnails ?? r?.thumbnail;
  const pal = palette === 'colorful' ? 'colorful' : 'default';
  let file = typeof t === 'string' ? t : null;
  if (t && typeof t === 'object') {
    const byType = t[type] ?? t;
    file = typeof byType === 'string' ? byType : byType?.[pal] ?? byType?.default ?? null;
  }
  if (file) return fileUrl(r, url, file);
  const a = r?.assets?.[THUMB_ASSET[type]] || r?.assets?.body;
  return a ? fileUrl(r, url, pal === 'colorful' && a.colorful ? a.colorful : a.texture) : null;
}

/** Designs for a type whose id, name, collection, series or earlier motif name match every word of the query. */
export function filterCatalog(designs, { type = null, query = '' } = {}) {
  const words = String(query || '').toLowerCase().split(/\s+/).filter(Boolean);
  return (designs || []).filter((r) => {
    if (type && !recordTypes(r).includes(type)) return false;
    if (!words.length) return true;
    const hay = [r.id, r.name, r.collection, r.series, r.sourceName].filter(Boolean).join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
export const findDesign = (designs, id) => (designs || []).find((r) => String(r.id).toLowerCase() === String(id || '').toLowerCase()) || null;

/** A catalog.json body (an array of records, or { designs: [...] }) -> the records. */
export function catalogRecords(json) {
  const list = Array.isArray(json) ? json : Array.isArray(json?.designs) ? json.designs : Array.isArray(json?.liveries) ? json.liveries : null;
  if (!list) throw new Error('catalog.json holds no designs');
  return list.filter((r) => r && r.id && r.assets && r.surfaces);
}

/**
 * Where to load liveries from: an explicit option, else ?liveries=<url> in the page address, else the same-origin
 * default. Always an absolute URL ending in '/'.
 */
export function liveriesBase(pageHref, { option = null, param = undefined } = {}) {
  let p = param;
  if (p === undefined) { try { p = new URL(pageHref).searchParams.get('liveries'); } catch { p = null; } }
  const raw = option || p || DEFAULT_LIVERIES_BASE;
  const abs = new URL(raw, pageHref);
  if (/\.json$/i.test(abs.pathname)) return new URL('.', abs).href;   // someone passed the catalog itself
  if (!abs.pathname.endsWith('/')) abs.pathname += '/';
  return abs.href;
}

/** Fetch base + catalog.json. Rejects (with a short reason) when the site is missing or the file is not a catalog. */
export async function loadLiveryCatalog(base, { fetch: f = globalThis.fetch } = {}) {
  const url = new URL('catalog.json', base).href;
  const res = await f(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`catalog.json: HTTP ${res.status}`);
  const designs = catalogRecords(await res.json());
  if (!designs.length) throw new Error('catalog.json holds no designs');
  return { url, base: new URL('.', url).href, designs };
}

/**
 * The livery methods of a model that has no UV islands for its type yet (same names as Needle's, so callers can
 * check `model.wearsLiveries` or catch): setDesign(null) is fine, a design is refused with a clear message.
 */
export function noLiveryApi(modelName, type) {
  const why = () => new Error(`${modelName} doesn't wear ${type} liveries yet (planned); Needle wears airplane liveries`);
  return {
    wearsLiveries: false, liveryType: type, design: null,
    setDesign(d = null) { if (d) throw why(); return null; },
    async applyDesign() { throw why(); },
    setDesignColors() { return null; },
  };
}

/**
 * A selection from the liveries gallery (BroadcastChannel 'avioweave-livery' / localStorage
 * 'avioweave.livery.selection'): { id, type, palette ('default' | 'key' | 'colorful' | 'custom') or colors
 * { primary, accent, base }, registration } -> a clean copy, { off: true } for id null, or null when unusable.
 */
export function normSelection(msg) {
  let m = msg;
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch { return null; } }
  if (m && typeof m === 'object' && m.selection && typeof m.selection === 'object') m = m.selection;
  if (!m || typeof m !== 'object') return null;
  if (m.id === null || m.off === true) return { off: true };
  if (typeof m.id !== 'string' || !/^[A-Za-z0-9_-]{1,32}$/.test(m.id)) return null;
  const out = { id: m.id };
  if (typeof m.type === 'string' && LIVERY_TYPES.includes(m.type)) out.type = m.type;
  let colors = null;
  if (m.colors && typeof m.colors === 'object') {
    colors = {};
    for (const k of ['primary', 'accent', 'base']) if (typeof m.colors[k] === 'string' && HEX.test(m.colors[k])) colors[k] = '#' + m.colors[k].replace('#', '').toUpperCase();
    if (!Object.keys(colors).length) colors = null;
  }
  const pal = m.palette === 'key' ? 'default' : m.palette;
  out.palette = colors && (pal === 'custom' || !pal) ? 'custom' : ['default', 'colorful'].includes(pal) ? pal : colors ? 'custom' : 'default';
  if (out.palette === 'custom' && colors) out.colors = colors;
  else if (out.palette === 'custom') out.palette = 'default';
  if (typeof m.registration === 'string' && m.registration.trim()) out.registration = m.registration.trim().toUpperCase().slice(0, 8);
  // registration-interface.md section 5 (all optional): the tail number's backing and text color, and which body
  if (['none', 'auto', 'panel'].includes(m.backing)) out.backing = m.backing;
  if (m.textColor === 'auto' || (typeof m.textColor === 'string' && HEX.test(m.textColor))) out.textColor = m.textColor === 'auto' ? 'auto' : '#' + m.textColor.replace('#', '').toUpperCase();
  if (m.body === 'clean' || m.body === 'original') out.body = m.body;
  // hangar 0.6.3 (optional): paint finish per slot
  if (m.finish && typeof m.finish === 'object') { const f = {}; for (const k of ['primary', 'accent', 'base']) if (['gloss', 'satin', 'matte', 'metallic'].includes(m.finish[k])) f[k] = m.finish[k]; if (Object.keys(f).length) out.finish = f; }
  return out;
}
