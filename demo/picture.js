// picture.js - draws the yoke as seen from the pilot's seat, live: the two handles with their hat, buttons and
// rockers, the row of master / avionics / light switches, the ignition key and the center shaft. The whole yoke
// turns with roll and moves a little toward you as you pull it (pitch). A small box in the corner shows the two
// axes as a dot. Layout from the maker's product photos (looked at, not copied); not to scale.
// Pure drawing + geometry: hitTest() and controlPoint() let the demo (and the browser test) click on controls.
import { SWITCHES, MAGNETO_POSITIONS } from '../src/index.js';

export const PICTURE_W = 900;
export const PICTURE_H = 560;
const CX = 450, CY = 342;                    // where the shaft sits on the canvas
const SIZE = 1.0;                           // yoke units -> canvas pixels
// The real yoke turns 90 degrees each way (180 in all, maker's product page). The picture turns at most 18 degrees
// each way so the whole yoke stays in view and readable; the box above it shows the exact values.
export const MAX_TURN = (18 * Math.PI) / 180;

// ---- geometry, in yoke coordinates (origin = shaft, before turning)
const rocker = (x, y, w, h, a, b, dir) => ({ x, y, w, h, a, b, dir });   // a = top/left half id, b = bottom/right half id
export const GEOMETRY = {
  face: { x: -300, y: -92, w: 600, h: 200 },
  handles: [{ x: -352, y: -238, w: 104, h: 300 }, { x: 248, y: -238, w: 104, h: 300 }],
  hat: { x: -306, y: -200, r: 19 },
  buttons: {
    LEFT_WHITE: { x: -266, y: -208, r: 9, color: '#e6e6e6' },
    RIGHT_WHITE: { x: 266, y: -208, r: 9, color: '#e6e6e6' },
    RED: { x: 306, y: -206, r: 14, color: '#d0262b' },
    TRIGGER: { x: -350, y: -150, w: 12, h: 30, color: '#e6e6e6' },        // the trigger on the back of the left handle
  },
  rockers: [
    rocker(-324, -158, 15, 34, 'LEFT_ROCKER_UP', 'LEFT_ROCKER_DOWN', 'v'),
    rocker(-287, -158, 15, 34, 'RIGHT_ROCKER_UP', 'RIGHT_ROCKER_DOWN', 'v'),
    rocker(300, -172, 36, 14, 'BLACK_TOP_LEFT', 'BLACK_TOP_RIGHT', 'h'),   // the right handle's four black buttons
    rocker(300, -147, 36, 14, 'BLACK_BOTTOM_LEFT', 'BLACK_BOTTOM_RIGHT', 'h'),
  ],
  // top row: MASTER ALT BAT (red), AVIONICS BUS1 BUS2 (white); bottom row: five black light switches
  switches: Object.fromEntries(SWITCHES.map((s, i) => {
    const top = i < 4;
    return [s.name, top
      ? { x: -252 + i * 36 + (i >= 2 ? 8 : 0), y: -34, w: 26, h: 44, color: i < 2 ? '#c8282d' : '#d9d9d9', label: s.label }
      : { x: -264 + (i - 4) * 40, y: 60, w: 26, h: 38, color: '#2a2d31', label: s.label }];
  })),
  shaft: { x: 0, y: 12, r: 50 },
  key: { x: 205, y: 28, r: 22, label: 46 },
};
// key positions, degrees clockwise from straight up (OFF on the left, START lower right, as printed on the yoke)
export const KEY_ANGLES = { OFF: -80, R: -35, L: 10, BOTH: 55, START: 100 };
const rad = (d) => (d * Math.PI) / 180;
const keyLabelAt = (p) => { const k = GEOMETRY.key, a = rad(KEY_ANGLES[p]); return [k.x + Math.sin(a) * k.label, k.y - Math.cos(a) * k.label]; };

/** How the yoke is drawn for a state: turned by roll, nudged down and bigger by pitch (pulled = closer). */
export function transformOf(view = {}) {
  const roll = view.roll || 0, pitch = view.pitch || 0;
  return { angle: roll * MAX_TURN, dy: pitch * 8, scale: SIZE * (1 + pitch * 0.05) };
}
/** yoke coordinates -> canvas */
export function toCanvas([x, y], view) {
  const t = transformOf(view), c = Math.cos(t.angle), s = Math.sin(t.angle);
  return [CX + (x * c - y * s) * t.scale, CY + t.dy + (x * s + y * c) * t.scale];
}
/** canvas -> yoke coordinates */
export function toYoke([px, py], view) {
  const t = transformOf(view), c = Math.cos(t.angle), s = Math.sin(t.angle);
  const x = (px - CX) / t.scale, y = (py - CY - t.dy) / t.scale;
  return [x * c + y * s, -x * s + y * c];
}

const inRect = (x, y, r) => x >= r.x - r.w / 2 && x <= r.x + r.w / 2 && y >= r.y - r.h / 2 && y <= r.y + r.h / 2;
const inCircle = (x, y, c, pad = 0) => Math.hypot(x - c.x, y - c.y) <= c.r + pad;
const HAT_DIRS = ['up', 'up-right', 'right', 'down-right', 'down', 'down-left', 'left', 'up-left'];

/**
 * What is under a canvas point: { kind: 'switch', name } | { kind: 'key', position } | { kind: 'button', id }
 * | { kind: 'hat', direction } | { kind: 'yoke' } (anywhere else on the yoke: drag to fly) | null.
 */
export function hitTest(px, py, view) {
  const [x, y] = toYoke([px, py], view), G = GEOMETRY;
  for (const [name, s] of Object.entries(G.switches)) if (inRect(x, y, { ...s, w: s.w + 6, h: s.h + 6 })) return { kind: 'switch', name };
  for (const p of MAGNETO_POSITIONS) { const [lx, ly] = keyLabelAt(p); if (Math.hypot(x - lx, y - ly) < 17) return { kind: 'key', position: p }; }
  if (inCircle(x, y, G.hat, 4)) {
    const dx = x - G.hat.x, dy = y - G.hat.y;
    if (Math.hypot(dx, dy) < 5) return { kind: 'hat', direction: 'center' };
    const i = Math.round((((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360) / 45) % 8;
    return { kind: 'hat', direction: HAT_DIRS[i] };
  }
  for (const [id, b] of Object.entries(G.buttons)) if (b.r ? inCircle(x, y, b, 4) : inRect(x, y, { ...b, w: b.w + 8, h: b.h + 6 })) return { kind: 'button', id };
  for (const r of G.rockers) {
    if (!inRect(x, y, { ...r, w: r.w + 6, h: r.h + 4 })) continue;
    const first = r.dir === 'v' ? y < r.y : x < r.x;
    return { kind: 'button', id: first ? r.a : r.b };
  }
  if (inRect(x, y, { x: 0, y: 8, w: 600, h: 200 }) || G.handles.some((h) => x >= h.x && x <= h.x + h.w && y >= h.y && y <= h.y + h.h)) return { kind: 'yoke' };
  return null;
}

/** Canvas point of a control (for tests): ('switch', 'BAT'), ('key', 'START'), ('button', 'TRIGGER'), ('hat', 'left'). */
export function controlPoint(kind, name, view) {
  const G = GEOMETRY;
  if (kind === 'switch') { const s = G.switches[name]; return toCanvas([s.x, s.y - s.h / 4], view); }
  if (kind === 'key') return toCanvas(keyLabelAt(name), view);
  if (kind === 'hat') {
    if (name === 'center') return toCanvas([G.hat.x, G.hat.y], view);
    const a = rad(HAT_DIRS.indexOf(name) * 45);
    return toCanvas([G.hat.x + Math.sin(a) * 13, G.hat.y - Math.cos(a) * 13], view);
  }
  if (kind === 'button') {
    if (G.buttons[name]) return toCanvas([G.buttons[name].x, G.buttons[name].y], view);
    const r = G.rockers.find((q) => q.a === name || q.b === name), first = r.a === name;
    return toCanvas(r.dir === 'v' ? [r.x, r.y + (first ? -r.h / 4 : r.h / 4)] : [r.x + (first ? -r.w / 4 : r.w / 4), r.y], view);
  }
  if (kind === 'yoke') return toCanvas([0, -60], view);
  throw new Error(`unknown control kind ${kind}`);
}
export const AXIS_BOX = { x: 410, y: 8, size: 80 };

// ---------------------------------------------------------------- drawing
const LIT = '#ffd166';
function rrect(g, x, y, w, h, r) { g.beginPath(); g.roundRect(x, y, w, h, r); }

/**
 * Draw the yoke. view = { roll, pitch, hat, pressed: Set of button ids held, switches: { BAT: true|false|null },
 * magneto, live (true = a yoke is reporting), power (true = battery on: the panel's red backlight glows) }.
 */
export function drawPicture(ctx, view = {}) {
  const g = ctx, G = GEOMETRY, pressed = view.pressed || new Set();
  g.save();
  g.clearRect(0, 0, PICTURE_W, PICTURE_H);
  g.fillStyle = '#0f141a'; g.fillRect(0, 0, PICTURE_W, PICTURE_H);
  // the base the yoke slides in and out of (does not turn)
  g.save(); g.translate(CX, CY); g.scale(SIZE, SIZE);
  g.fillStyle = '#171a1e'; rrect(g, -220, -232, 440, 150, 56); g.fill();
  g.fillStyle = '#1d2126'; rrect(g, -190, -140, 380, 50, 10); g.fill();
  g.restore();

  const t = transformOf(view);
  g.translate(CX, CY + t.dy); g.rotate(t.angle); g.scale(t.scale, t.scale);
  // handles
  g.fillStyle = '#16181b'; g.strokeStyle = '#3a3f46'; g.lineWidth = 2;
  for (const h of G.handles) { rrect(g, h.x, h.y, h.w, h.h, 34); g.fill(); g.stroke(); }
  for (const h of G.handles) { g.fillStyle = '#202328'; rrect(g, h.x + 10, h.y + 10, h.w - 20, 120, 24); g.fill(); }
  // face with the honeycomb backlight
  const f = G.face;
  g.fillStyle = '#16181b'; rrect(g, f.x, f.y, f.w, f.h, 28); g.fill(); g.stroke();
  g.save(); rrect(g, f.x + 14, f.y + 12, f.w - 28, f.h - 24, 18); g.clip();
  g.fillStyle = view.power ? '#3a0d10' : '#1d1416'; g.fillRect(f.x, f.y, f.w, f.h);
  g.strokeStyle = view.power ? 'rgba(255,60,60,0.55)' : 'rgba(255,255,255,0.05)'; g.lineWidth = 1.5;
  for (let row = 0; row < 12; row++) for (let col = 0; col < 26; col++) {
    const hx = f.x + col * 24 + (row % 2) * 12, hy = f.y + row * 18;
    g.beginPath(); for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k; g.lineTo(hx + 9 * Math.cos(a), hy + 8 * Math.sin(a)); } g.closePath(); g.stroke();
  }
  g.restore();
  // switch area background
  g.fillStyle = '#111316'; rrect(g, -288, -82, 210, 172, 10); g.fill();
  g.fillStyle = '#9aa3ad'; g.font = '600 10px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('MASTER', -234, -68); g.fillText('AVIONICS', -154, -68);
  for (const s of SWITCHES) drawSwitch(g, G.switches[s.name], view.switches?.[s.name]);
  // shaft
  g.fillStyle = '#0b0c0e'; g.beginPath(); g.arc(G.shaft.x, G.shaft.y, G.shaft.r, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2b2f35'; g.beginPath(); g.arc(G.shaft.x, G.shaft.y, 16, 0, Math.PI * 2); g.fill();
  // ignition key
  drawKey(g, view.magneto);
  // grip controls
  drawHat(g, view.hat || 'center');
  for (const [id, b] of Object.entries(G.buttons)) {
    g.fillStyle = pressed.has(id) ? LIT : b.color;
    if (b.r) { g.beginPath(); g.arc(b.x, b.y, b.r, 0, Math.PI * 2); g.fill(); }
    else { rrect(g, b.x - b.w / 2, b.y - b.h / 2, b.w, b.h, 4); g.fill(); }
  }
  g.fillStyle = '#9aa3ad'; g.font = '600 10px system-ui, sans-serif';
  g.fillText('TRIG', G.buttons.TRIGGER.x - 2, G.buttons.TRIGGER.y + 28);
  for (const r of G.rockers) drawRocker(g, r, pressed);
  g.restore();
  drawAxisBox(g, view);
  if (!view.live) {
    g.fillStyle = '#8b949e'; g.font = '13px system-ui, sans-serif'; g.textAlign = 'left';
    g.fillText('No yoke reporting yet', 16, 26);
  }
}

function drawSwitch(g, s, on) {
  const x = s.x - s.w / 2, y = s.y - s.h / 2;
  g.fillStyle = '#060708'; rrect(g, x - 3, y - 3, s.w + 6, s.h + 6, 4); g.fill();
  g.fillStyle = on == null ? '#555b63' : s.color; rrect(g, x, y, s.w, s.h, 3); g.fill();
  // the pressed-in end is shaded, with a light notch (top pressed = up = on)
  if (on != null) {
    const top = on;
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, top ? y : y + s.h / 2, s.w, s.h / 2);
    g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(x + s.w / 2 - 5, top ? y + 4 : y + s.h - 7, 10, 3);
  } else { g.fillStyle = '#e6edf3'; g.font = '700 14px system-ui, sans-serif'; g.fillText('?', s.x, s.y + 5); }
  // label above (bottom row) or below (top row): lit when the switch is on
  g.fillStyle = on ? LIT : '#9aa3ad'; g.font = `${on ? 700 : 600} 10px system-ui, sans-serif`;
  g.fillText(s.label, s.x, s.y < 0 ? s.y + s.h / 2 + 13 : s.y - s.h / 2 - 6);
}

function drawKey(g, position) {
  const k = GEOMETRY.key;
  g.fillStyle = '#111316'; g.beginPath(); g.arc(k.x, k.y, 62, 0, Math.PI * 2); g.fill();
  for (const p of MAGNETO_POSITIONS) {
    const [lx, ly] = keyLabelAt(p);
    g.fillStyle = p === position ? LIT : '#9aa3ad'; g.font = `${p === position ? 700 : 600} 11px system-ui, sans-serif`;
    g.fillText(p, lx, ly + 4);
  }
  g.fillStyle = '#2b2f35'; g.beginPath(); g.arc(k.x, k.y, k.r, 0, Math.PI * 2); g.fill();
  if (position) {
    g.save(); g.translate(k.x, k.y); g.rotate(rad(KEY_ANGLES[position]));
    g.fillStyle = position === 'START' ? LIT : '#c9ced6'; rrect(g, -5, -30, 10, 46, 4); g.fill();
    g.restore();
  } else { g.fillStyle = '#e6edf3'; g.font = '700 14px system-ui, sans-serif'; g.fillText('?', k.x, k.y + 5); }
}

function drawHat(g, dir) {
  const h = GEOMETRY.hat;
  g.fillStyle = '#0b0c0e'; g.beginPath(); g.arc(h.x, h.y, h.r + 4, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2f343a'; g.beginPath(); g.arc(h.x, h.y, h.r, 0, Math.PI * 2); g.fill();
  HAT_DIRS.forEach((d, i) => {
    const a = rad(i * 45);
    g.save(); g.translate(h.x + Math.sin(a) * 12, h.y - Math.cos(a) * 12); g.rotate(a);
    g.fillStyle = d === dir ? LIT : '#6b7280';
    g.beginPath(); g.moveTo(0, -5); g.lineTo(4, 2); g.lineTo(-4, 2); g.closePath(); g.fill();
    g.restore();
  });
  g.fillStyle = dir === 'center' ? '#4b525b' : '#3a3f46'; g.beginPath(); g.arc(h.x, h.y, 6, 0, Math.PI * 2); g.fill();
}

function drawRocker(g, r, pressed) {
  const x = r.x - r.w / 2, y = r.y - r.h / 2;
  g.fillStyle = '#0b0c0e'; rrect(g, x - 2, y - 2, r.w + 4, r.h + 4, 4); g.fill();
  const halves = r.dir === 'v' ? [[x, y, r.w, r.h / 2, r.a], [x, y + r.h / 2, r.w, r.h / 2, r.b]] : [[x, y, r.w / 2, r.h, r.a], [x + r.w / 2, y, r.w / 2, r.h, r.b]];
  for (const [hx, hy, hw, hh, id] of halves) { g.fillStyle = pressed.has(id) ? LIT : '#3a3f46'; g.fillRect(hx + 1, hy + 1, hw - 2, hh - 2); }
}

function drawAxisBox(g, view) {
  const b = AXIS_BOX, cx = b.x + b.size / 2, cy = b.y + b.size / 2;
  g.fillStyle = '#161b22'; g.strokeStyle = '#30363d'; g.lineWidth = 1;
  rrect(g, b.x, b.y, b.size, b.size, 8); g.fill(); g.stroke();
  g.strokeStyle = '#30363d'; g.beginPath(); g.moveTo(b.x + 8, cy); g.lineTo(b.x + b.size - 8, cy); g.moveTo(cx, b.y + 8); g.lineTo(cx, b.y + b.size - 8); g.stroke();
  const r = (b.size - 20) / 2;
  g.fillStyle = LIT; g.beginPath(); g.arc(cx + (view.roll || 0) * r, cy + (view.pitch || 0) * r, 6, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#9aa3ad'; g.font = '11px system-ui, sans-serif'; g.textAlign = 'center';
  g.textAlign = 'right'; g.fillText(`roll ${fmt(view.roll)}`, b.x - 10, cy - 4);
  g.fillText(`pitch ${fmt(view.pitch)}`, b.x - 10, cy + 12);
  g.textAlign = 'left'; g.fillText('← roll →', b.x + b.size + 10, cy - 4); g.fillText('↑ push / pull ↓', b.x + b.size + 10, cy + 12);
}
const fmt = (v) => `${(v || 0) >= 0 ? '+' : ''}${(v || 0).toFixed(2)}`;
