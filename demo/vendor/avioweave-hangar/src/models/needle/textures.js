// textures.js - the small canvas textures Needle draws for itself: light glows, beams, the spinning propeller disc,
// heat shimmer, the fuselage paint, the registration marks and the cabin's instrument panel. Needs a page (canvas).
import * as THREE from 'three';
import { drawPaint, drawSurfacePaint, PAINT_W, PAINT_H, SURFACE_W, SURFACE_H, hexCss } from './livery.js';

export function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
export const tex = (c, extra = {}) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; Object.assign(t, extra); return t; };

let GLOW = null;
/** A soft round glow (shared by every light). */
export function glowTexture() {
  if (GLOW) return GLOW;
  const c = canvas(64, 64), g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.2, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return (GLOW = tex(c));
}
/** Along a light cone: bright at the lamp, fading out. */
export function beamTexture() {
  const c = canvas(4, 128), g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 128);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.3)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  return tex(c);
}
/** The blur of a fast-turning propeller, with yellow tips. */
export function propDiscTexture() {
  const c = canvas(256, 256), g = c.getContext('2d'), gr = g.createRadialGradient(128, 128, 20, 128, 128, 128);
  gr.addColorStop(0, 'rgba(40,44,50,0.0)'); gr.addColorStop(0.25, 'rgba(40,44,50,0.55)'); gr.addColorStop(0.86, 'rgba(60,64,70,0.4)');
  gr.addColorStop(0.88, 'rgba(255,214,64,0.85)'); gr.addColorStop(0.97, 'rgba(255,214,64,0.7)'); gr.addColorStop(1, 'rgba(255,214,64,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  return tex(c);
}
/** Wavy heat lines, scrolled upward over the heated pitot tube. */
export function shimmerTexture() {
  const c = canvas(64, 128), g = c.getContext('2d');
  g.strokeStyle = 'rgba(255,150,60,0.9)'; g.lineWidth = 3;
  for (const x0 of [14, 32, 50]) {
    g.beginPath();
    for (let y = 0; y <= 128; y += 4) { const x = x0 + Math.sin(y / 128 * Math.PI * 4 + x0) * 5; y ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke();
  }
  return tex(c, { wrapT: THREE.RepeatWrapping });
}
/** The fuselage paint: a ready-made texture or canvas (see livery.js), or drawn here from the livery. */
export function paintTexture(src, livery) {
  if (src?.isTexture) return src;
  let c = src;
  if (!c) { c = canvas(PAINT_W, PAINT_H); drawPaint(c.getContext('2d'), livery); }
  return tex(c, { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 4 });
}
/** The wing and tail paint (livery.js drawSurfacePaint): uv (0, 0) = the picture's top left, so flipY is off. */
export function surfaceTexture(livery) {
  const c = canvas(SURFACE_W, SURFACE_H);
  drawSurfacePaint(c.getContext('2d'), livery);
  return tex(c, { flipY: false, anisotropy: 4 });
}
/** The registration marks, 512 x 96, with a thin outline in the base color so they read over a paint band. */
export function marksTexture(text, color, outline) {
  const c = canvas(512, 96), g = c.getContext('2d');
  g.font = '700 78px system-ui, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
  g.strokeStyle = hexCss(outline); g.lineWidth = 10; g.strokeText(text, 256, 52, 500);
  g.fillStyle = hexCss(color); g.fillText(text, 256, 52, 500);
  const t = tex(c, { anisotropy: 4 });
  t.userData = { text };
  return t;
}
/**
 * Tail number marks in the slot-interface style (common/registration.js): letters in style.textColor and, when
 * style.backing is 'panel', a rounded panel in style.panelColor hugging the text (15 % of the letter height round
 * it). 512 x 96, text centered (Whorl's boom decal).
 */
export function registrationMarksTexture(text, style) {
  const c = canvas(512, 96), g = c.getContext('2d'), letter = 56, pad = 0.15 * letter;
  g.font = `700 ${letter / 0.73}px system-ui, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  const w = Math.min(500 - 2 * pad, g.measureText?.(text)?.width || text.length * 0.66 * letter);
  if (style.backing === 'panel') {
    const pw = w + 2 * pad, ph = letter + 2 * pad, x = 256 - pw / 2, y = 48 - ph / 2;
    g.fillStyle = style.panelColor; g.beginPath(); if (g.roundRect) g.roundRect(x, y, pw, ph, 0.25 * ph); else g.rect(x, y, pw, ph); g.fill();
  }
  g.fillStyle = style.textColor; g.fillText(text, 256, 48 + letter / 2, 500 - 2 * pad);
  const t = tex(c, { anisotropy: 4 });
  t.userData = { text, style };
  return t;
}
/** Instrument panel face, 512 x 128: six round gauges left, switches right; [color, glow] textures. */
export function panelFaceTexture() {
  const c = canvas(512, 128), g = c.getContext('2d');
  g.fillStyle = '#2b2f35'; g.fillRect(0, 0, 512, 128);
  const glow = canvas(512, 128), e = glow.getContext('2d');
  e.fillStyle = '#000'; e.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 6; i++) {
    const x = 46 + (i % 3) * 64, y = i < 3 ? 38 : 92;
    for (const [ctx, ring, face] of [[g, '#9aa1a9', '#0d0f12'], [e, '#ffcf8a', '#5a3a10']]) {
      ctx.fillStyle = face; ctx.beginPath(); ctx.arc(x, y, 25, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = ring; ctx.lineWidth = 3; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 15 * Math.cos(i * 1.1), y - 15 * Math.sin(i * 1.1)); ctx.stroke();
    }
  }
  for (let i = 0; i < 4; i++) {
    g.fillStyle = '#c9ced5'; g.fillRect(380 + i * 30, 96, 8, 16);
    e.fillStyle = '#7a5520'; e.fillRect(376 + i * 30, 84, 16, 6);
  }
  return [tex(c), tex(glow)];
}
/** The radio stack: dark boxes with red-lit displays; [color, glow] textures (the glow is the displays only). */
export function radioTexture(units = [0, 1, 2, 3]) {
  // (units: which of the four boxes, top to bottom; a stack of two is 128 x 80, per avionics bus)
  const H = 4 + units.length * 38, c = canvas(128, H), g = c.getContext('2d'), glow = canvas(128, H), e = glow.getContext('2d');
  g.fillStyle = '#16181c'; g.fillRect(0, 0, 128, H); e.fillStyle = '#000'; e.fillRect(0, 0, 128, H);
  for (let j = 0; j < units.length; j++) {
    const y = 4 + j * 38;
    g.fillStyle = '#23262b'; g.fillRect(6, y, 116, 32);
    g.fillStyle = '#3a0d0b'; g.fillRect(14, y + 8, 64, 16);
    e.fillStyle = '#ff3a26'; e.fillRect(14, y + 8, 64, 16);
    e.fillStyle = '#ff6a4a'; for (let k = 0; k < 3; k++) e.fillRect(88 + k * 10, y + 12, 6, 8);
  }
  return [tex(c), tex(glow)];
}

/** A glow sprite (hidden until a light turns it on). */
export function glowSprite(color, size, blending = THREE.AdditiveBlending) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, depthWrite: false, blending, toneMapped: false, fog: false }));
  s.scale.set(size, size, 1); s.visible = false; s.renderOrder = 5;
  return s;
}
export const dimColor = (hex) => new THREE.Color(hex).multiplyScalar(0.28).getHex();
