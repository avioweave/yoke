// scheme.js - a paint scheme as text you can copy, paste and share: the pattern, the second pattern and the three
// colors (and optionally the tail number) of any hangar model. Pure: no three.js, no page.
//
//   avioweave-scheme v1 whorl pattern=belly-band second=plain base=#2E3135 primary=#B9BEC4 accent=#C9A227 reg=N123AW
//   (0.6.3, optional: primary-finish=metallic accent-finish=metallic; gloss is the default and is not written)
//
// The same scheme as JSON uses the AvioWeave Liveries site's field names (its gallery selection record:
// type, colors { base, primary, accent }, registration), so the two sites read each other's records:
//
//   { "format": "avioweave-scheme", "version": 1, "model": "whorl", "type": "helicopter", "pattern": "belly-band",
//     "second": "plain", "colors": { "base": "#2E3135", "primary": "#B9BEC4", "accent": "#C9A227" }, "registration": "N123AW" }
//
// The format is stable from 0.6.2: version 1 will always read the same way; a change that older readers can't
// follow gets version 2 (and readers keep accepting version 1).
export const SCHEME_FORMAT = 'avioweave-scheme', SCHEME_VERSION = 1;
const ROLES = ['base', 'primary', 'accent'];

export class SchemeError extends Error {}

/**
 * A color from text: '#RGB', '#RRGGBB', 'RRGGBB', '0xRRGGBB', 'rgb(46,49,53)', '46,49,53' or '46 49 53' (also a
 * number 0..0xFFFFFF). Returns the color as a number, or null when the text isn't a color.
 */
export function parseColorText(v) {
  if (typeof v === 'number') return Number.isInteger(v) && v >= 0 && v <= 0xffffff ? v : null;
  if (typeof v !== 'string') return null;
  const s = v.trim().toLowerCase();
  let m;
  if ((m = /^(?:#|0x)?([0-9a-f]{6})$/.exec(s))) return parseInt(m[1], 16);
  if ((m = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/.exec(s)) && s.startsWith('#')) return parseInt(m[1] + m[1] + m[2] + m[2] + m[3] + m[3], 16);
  if ((m = /^(?:rgb\(\s*)?(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*\)?$/.exec(s))) {
    if (s.startsWith('rgb(') !== s.endsWith(')')) return null;
    const [r, g, b] = [m[1], m[2], m[3]].map(Number);
    return r > 255 || g > 255 || b > 255 ? null : (r << 16) | (g << 8) | b;
  }
  return null;
}
/** '#2E3135' for 0x2e3135. */
export const colorHex = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0').toUpperCase();

/** A scheme record from a model's current livery (model = a built hangar model, or { model, livery }). */
export function schemeOf(model, { registration = true } = {}) {
  const l = model.livery || {};
  const s = { version: SCHEME_VERSION, model: model.model, pattern: l.pattern, second: l.second ?? l.wingPattern ?? null, colors: { ...l.colors } };
  if (registration && l.registration && model.paint?.registration !== false) s.registration = l.registration;
  // paint finish per slot (0.6.3, optional): only the slots that aren't gloss
  const fin = Object.fromEntries(ROLES.filter((r) => l.finish?.[r] && l.finish[r] !== 'gloss').map((r) => [r, l.finish[r]]));
  if (Object.keys(fin).length) s.finish = fin;
  return s;
}

/** The scheme as one line of text (stable field order). */
export function schemeToString(s) {
  const parts = [SCHEME_FORMAT, 'v' + (s.version || SCHEME_VERSION)];
  if (s.model) parts.push(s.model);
  if (s.pattern) parts.push('pattern=' + s.pattern);
  if (s.second) parts.push('second=' + s.second);
  for (const r of ROLES) parts.push(`${r}=${colorHex(s.colors[r])}`);
  if (s.registration) parts.push('reg=' + s.registration);
  for (const r of ROLES) if (s.finish?.[r] && s.finish[r] !== 'gloss') parts.push(`${r}-finish=${s.finish[r]}`);   // optional (v1 readers skip it)
  return parts.join(' ');
}
/** The scheme as JSON (the liveries site's field names). */
export function schemeToJson(s, type) {
  const o = { format: SCHEME_FORMAT, version: s.version || SCHEME_VERSION, model: s.model };
  if (type) o.type = type;
  Object.assign(o, { pattern: s.pattern, second: s.second, colors: Object.fromEntries(ROLES.map((r) => [r, colorHex(s.colors[r])])) });
  if (s.registration) o.registration = s.registration;
  if (s.finish && Object.keys(s.finish).length) o.finish = { ...s.finish };
  return JSON.stringify(o);
}

const NAME = /^[a-z0-9][a-z0-9-]*$/;
const FINISHES = ['gloss', 'satin', 'matte', 'metallic'];
/**
 * Read a scheme from text: the one-line form or JSON (ours, or the liveries gallery's selection record with
 * colors). Returns { version, model, type, pattern, second, colors: { base, primary, accent }, registration }; throws
 * SchemeError with a short reason when it can't.
 */
export function parseScheme(text) {
  const t = String(text ?? '').trim();
  if (!t) throw new SchemeError('nothing to paste');
  let s;
  if (t.startsWith('{')) {
    let o; try { o = JSON.parse(t); } catch { throw new SchemeError('not valid JSON'); }
    if (o.format && o.format !== SCHEME_FORMAT) throw new SchemeError(`unknown format "${o.format}"`);
    if (o.version != null && !(Number.isInteger(o.version) && o.version >= 1)) throw new SchemeError('bad version');
    if ((o.version ?? 1) > SCHEME_VERSION) throw new SchemeError(`version ${o.version} is newer than this reader (${SCHEME_VERSION})`);
    const c = o.colors || {};
    s = { version: o.version ?? 1, model: o.model ?? null, type: o.type ?? null, pattern: o.pattern ?? null, second: o.second ?? o.wingPattern ?? null, colors: {}, registration: o.registration ?? null };
    for (const r of ROLES) { const v = parseColorText(c[r]); if (v == null) throw new SchemeError(`${r} color "${c[r] ?? ''}" isn't a color`); s.colors[r] = v; }
    if (o.finish && typeof o.finish === 'object') for (const r of ROLES) if (FINISHES.includes(o.finish[r])) (s.finish ||= {})[r] = o.finish[r];
  } else {
    const words = t.split(/\s+/);
    if (words[0] !== SCHEME_FORMAT) throw new SchemeError(`it should start with "${SCHEME_FORMAT}"`);
    const v = /^v(\d+)$/.exec(words[1] || '');
    if (!v) throw new SchemeError('missing version (v1)');
    if (+v[1] > SCHEME_VERSION) throw new SchemeError(`version v${v[1]} is newer than this reader (v${SCHEME_VERSION})`);
    s = { version: +v[1], model: null, type: null, pattern: null, second: null, colors: {}, registration: null };
    for (const w of words.slice(2)) {
      const eq = w.indexOf('=');
      if (eq < 0) { if (s.model == null && NAME.test(w)) { s.model = w; continue; } throw new SchemeError(`don't know "${w}"`); }
      const k = w.slice(0, eq), val = w.slice(eq + 1);
      if (ROLES.includes(k)) { const c = parseColorText(val); if (c == null) throw new SchemeError(`${k} "${val}" isn't a color`); s.colors[k] = c; }
      else if (k === 'pattern' || k === 'second' || k === 'type') { if (!NAME.test(val)) throw new SchemeError(`bad ${k} "${val}"`); s[k] = val; }
      else if (k === 'reg' || k === 'registration') s.registration = val.toUpperCase();
      else if (k === 'model') s.model = val;
      else if (/^(base|primary|accent)-finish$/.test(k)) { if (FINISHES.includes(val)) (s.finish ||= {})[k.split('-')[0]] = val; }
      // unknown keys are skipped: a newer v1 writer may add optional fields
    }
    for (const r of ROLES) if (s.colors[r] == null) throw new SchemeError(`missing ${r}=`);
  }
  return s;
}

/**
 * Put a scheme on a built hangar model. Applies the colors, and the pattern, second pattern and tail number when the
 * model has them. Returns { livery, applied: [...], skipped: [plain reasons] }.
 */
export function applyScheme(model, s) {
  const P = model.paint || {}, cur = model.livery || {}, applied = ['colors'], skipped = [];
  const next = { ...cur, colors: { ...s.colors }, finish: { ...(s.finish || {}) } };
  if (s.pattern) {
    if ((P.patterns || []).includes(s.pattern)) { next.pattern = s.pattern; applied.push('pattern'); }
    else skipped.push(`${model.name || model.model} has no "${s.pattern}" pattern (kept ${cur.pattern})`);
  }
  if (s.second) {
    if ((P.second?.patterns || []).includes(s.second)) { next.second = s.second; next.wingPattern = s.second; applied.push('second'); }
    else skipped.push(`${model.name || model.model} has no "${s.second}" ${P.second?.label?.toLowerCase() || 'second pattern'} (kept ${cur.second ?? cur.wingPattern ?? 'none'})`);
  }
  if (s.registration) {
    if (P.registration) { next.registration = s.registration; applied.push('registration'); }
    else skipped.push(`${model.name || model.model} wears no tail number`);
  }
  const livery = model.setLivery(next);
  if (s.registration && P.registration && livery?.registration !== s.registration) skipped.push(`tail number "${s.registration}" refused (not a registration format: N47AW, G-ABCD, C-GABC or a made-up N mark); kept ${livery?.registration}`);
  return { livery, applied, skipped };
}

/** The scheme for a share link (?scheme=...): the one-line text, made URL-safe. */
export const schemeToParam = (s) => encodeURIComponent(schemeToString(s)).replace(/%20/g, '+');
/** A scheme from a page address (or its search part), or null when there is none. Throws SchemeError when bad. */
export function schemeFromUrl(url) {
  const q = String(url).includes('?') ? String(url).slice(String(url).indexOf('?')) : String(url);
  const v = new URLSearchParams(q.split('#')[0]).get('scheme');
  return v == null ? null : parseScheme(v);
}
