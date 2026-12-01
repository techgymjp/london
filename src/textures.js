// Procedural canvas textures (no image files).
import * as THREE from 'three';

const cache = new Map();
export function rand(seed) { // mulberry32
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function canvasTex(key, w, h, draw, { repeat = true, srgb = true } = {}) {
  if (key && cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = 8;
  if (key) cache.set(key, t);
  return t;
}

function noise(g, w, h, amount, seed = 1, size = 1) {
  const r = rand(seed);
  for (let i = 0; i < w * h * amount / (size * size); i++) {
    const v = r() < 0.5 ? 0 : 255;
    g.fillStyle = `rgba(${v},${v},${v},${0.03 + r() * 0.05})`;
    g.fillRect(r() * w, r() * h, size, size);
  }
}

// Road: u across full road width (left curb u=0 .. right curb u=1 relative to edge direction), v along 12 m.
// Markings: centre dashed white line, double yellow lines near both curbs.
export function roadTexture(kind = 'normal') {
  return canvasTex('road-' + kind, 256, 512, (g, w, h) => {
    g.fillStyle = kind === 'red' ? '#8c3b32' : '#4a4a4c'; g.fillRect(0, 0, w, h);
    noise(g, w, h, 1.2, 3, 2);
    const r = rand(9);
    for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.05})`; g.fillRect(0, r() * h, w, 6 + r() * 30); }
    if (kind === 'red') return; // The Mall: plain red with markings drawn separately
    g.fillStyle = '#e8e6df';
    // centre dashes: 4 m dash, 8 m gap over 12 m tile -> scaled 512px = 12 m
    g.fillRect(w / 2 - 3, 0, 6, 512 * 4 / 12);
    // double yellow lines 0.25 m from curb (road width maps to u 0..1)
    g.fillStyle = '#e0b52a';
    const lineAt = (u) => g.fillRect(u * w - 2, 0, 4, h);
    if (kind !== 'bridge') { lineAt(0.022); lineAt(0.045); lineAt(0.955); lineAt(0.978); }
    else { g.fillStyle = '#e8e6df'; lineAt(0.03); lineAt(0.97); }
  });
}
export function asphaltTexture() {
  return canvasTex('asphalt', 256, 256, (g, w, h) => { g.fillStyle = '#4a4a4c'; g.fillRect(0, 0, w, h); noise(g, w, h, 1.2, 5, 2); });
}
export function pavingTexture() { // 1 tile = 2 m
  return canvasTex('paving', 256, 256, (g, w, h) => {
    g.fillStyle = '#9d9a93'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.8, 7, 2);
    const r = rand(11);
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const s = 0.9 + r() * 0.15; g.fillStyle = `rgba(${150 * s | 0},${147 * s | 0},${140 * s | 0},0.55)`;
      g.fillRect(x * 64 + 2, y * 64 + 2, 60, 60);
    }
    g.strokeStyle = 'rgba(60,58,55,0.5)'; g.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 64, 0); g.lineTo(i * 64, h); g.stroke(); g.beginPath(); g.moveTo(0, i * 64); g.lineTo(w, i * 64); g.stroke(); }
  });
}
export function grassTexture() {
  return canvasTex('grass', 256, 256, (g, w, h) => {
    g.fillStyle = '#5d7d3c'; g.fillRect(0, 0, w, h);
    const r = rand(13);
    for (let i = 0; i < 3000; i++) { g.fillStyle = `rgba(${60 + r() * 50 | 0},${100 + r() * 50 | 0},${30 + r() * 30 | 0},0.5)`; g.fillRect(r() * w, r() * h, 2, 3); }
  });
}
export function gravelTexture() {
  return canvasTex('gravel', 256, 256, (g, w, h) => { g.fillStyle = '#c9ad8e'; g.fillRect(0, 0, w, h); noise(g, w, h, 2, 17, 2); });
}
export function waterTexture() {
  return canvasTex('water', 256, 256, (g, w, h) => {
    g.fillStyle = '#4f5e5c'; g.fillRect(0, 0, w, h);
    const r = rand(21);
    for (let i = 0; i < 400; i++) { g.strokeStyle = `rgba(${170 + r() * 60 | 0},${190 + r() * 50 | 0},${200},${0.08 + r() * 0.12})`; g.lineWidth = 1 + r() * 2; const x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 8, y - 3, x + 16 + r() * 20, y); g.stroke(); }
  });
}
export function stoneTexture(color = '#b9b09a', key = 'stone') {
  return canvasTex('stone-' + key + color, 256, 256, (g, w, h) => {
    g.fillStyle = color; g.fillRect(0, 0, w, h); noise(g, w, h, 1, 23, 2);
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1;
    for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); for (let x = (y / 32) % 2 ? 0 : 32; x < w; x += 64) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 32); g.stroke(); } }
  });
}

// Facade tiles: one tile = 4 bays (12 m) x 2 floors (6.4 m)
const FACADES = {
  brick: { wall: '#7e3a2b', mortar: true, frame: '#efe9dc', glass: '#28323a', sill: '#d8d0c0' },
  stock: { wall: '#a88d5e', mortar: true, frame: '#f2eee4', glass: '#2a3238', sill: '#e4ddd0' },
  stucco: { wall: '#ece6d8', mortar: false, frame: '#ffffff', glass: '#2b343c', sill: '#d4ccbc', rustic: true },
  stone: { wall: '#bdb39c', mortar: false, frame: '#e8e2d2', glass: '#252d33', sill: '#cfc6b0', rustic: true },
  portland: { wall: '#d9d2bf', mortar: false, frame: '#efe9da', glass: '#242b31', sill: '#e6dfcc', rustic: true, pilaster: true },
  redbrick: { wall: '#9c4632', mortar: true, frame: '#e9dfc9', glass: '#2a3137', sill: '#c9b48e', bands: '#d8c39a' },
  glass: { modern: true },
};
export const FACADE_KINDS = Object.keys(FACADES);
export function facadeTexture(kind) {
  const f = FACADES[kind];
  return canvasTex('facade-' + kind, 512, 272, (g, w, h) => {
    const r = rand(kind.length * 31 + 7);
    if (f.modern) {
      g.fillStyle = '#4c5b66'; g.fillRect(0, 0, w, h);
      for (let fl = 0; fl < 2; fl++) for (let b = 0; b < 8; b++) {
        const s = 0.8 + r() * 0.4;
        g.fillStyle = `rgb(${70 * s | 0},${95 * s | 0},${110 * s | 0})`;
        g.fillRect(b * 64 + 2, fl * 136 + 4, 60, 110);
        g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(b * 64 + 2, fl * 136 + 4, 20, 110);
      }
      g.fillStyle = '#9aa6ad'; for (let fl = 0; fl < 2; fl++) g.fillRect(0, fl * 136 + 114, w, 22);
      return;
    }
    g.fillStyle = f.wall; g.fillRect(0, 0, w, h); noise(g, w, h, 1, 41, 2);
    if (f.mortar) { g.strokeStyle = 'rgba(30,20,15,0.18)'; g.lineWidth = 1; for (let y = 0; y < h; y += 5) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }
    if (f.rustic) { g.strokeStyle = 'rgba(0,0,0,0.08)'; for (let y = 0; y < h; y += 17) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } }
    if (f.bands) { g.fillStyle = f.bands; g.fillRect(0, 124, w, 8); g.fillRect(0, 260, w, 8); }
    for (let fl = 0; fl < 2; fl++) {
      const y0 = fl * 136;
      // string course
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(0, y0 + 130, w, 6);
      for (let b = 0; b < 4; b++) {
        const x0 = b * 128;
        if (f.pilaster) { g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x0, y0, 10, 136); }
        const wx = x0 + 34, wy = y0 + 22, ww = 60, wh = 92;
        g.fillStyle = f.frame; g.fillRect(wx - 5, wy - 5, ww + 10, wh + 10);
        const lit = r();
        g.fillStyle = f.glass; g.fillRect(wx, wy, ww, wh);
        // reflections / curtains
        g.fillStyle = `rgba(160,180,200,${0.12 + r() * 0.15})`; g.fillRect(wx, wy, ww, wh * 0.45);
        if (lit < 0.35) { g.fillStyle = `rgba(${200 + r() * 50 | 0},${170 + r() * 40 | 0},${120},0.45)`; g.fillRect(wx + (r() < 0.5 ? 0 : ww / 2), wy, ww / 2, wh); }
        // sash bars
        g.fillStyle = f.frame; g.fillRect(wx, wy + wh / 2 - 2, ww, 4); g.fillRect(wx + ww / 2 - 2, wy, 4, wh);
        g.fillStyle = f.sill; g.fillRect(wx - 8, wy + wh + 4, ww + 16, 6);
        if (kind === 'stucco' && fl === 0) { g.fillStyle = '#1b1b1b'; for (let i = 0; i < 12; i++) g.fillRect(wx - 6 + i * 6, wy + wh + 10, 2, 18); g.fillRect(wx - 8, wy + wh + 10, ww + 16, 3); }
        if (kind === 'stucco' || kind === 'portland') { g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.moveTo(wx - 10, wy - 6); g.lineTo(wx + ww / 2, wy - 20); g.lineTo(wx + ww + 10, wy - 6); g.fill(); }
      }
    }
  });
}

const SHOPS = [
  ['CAFE', '#1f4d3a'], ['THE RED LION', '#3b1d14'], ['BOOKS', '#22314f'], ['PHARMACY', '#1d6b53'], ['NEWS & MAGS', '#7b1e22'],
  ['FISH & CHIPS', '#1b3c6e'], ['BAKERY', '#6b4a22'], ['TEA ROOM', '#4a2d4d'], ['SOUVENIRS', '#a8231f'], ['BANK', '#20323f'],
  ['FLORIST', '#2f5a2a'], ['TAILOR', '#2b2b2b'], ['PUB', '#173326'], ['SANDWICH', '#86321c'], ['THEATRE TICKETS', '#5a1830'], ['SHOES', '#333'],
];
// Shopfront tile: 4 shops x 6 m = 24 m wide, 4.2 m tall
export function shopTexture() {
  return canvasTex('shops', 1024, 180, (g, w, h) => {
    const r = rand(77);
    for (let i = 0; i < 4; i++) {
      const x0 = i * 256; const [name, col] = SHOPS[(r() * SHOPS.length) | 0];
      g.fillStyle = '#2a2826'; g.fillRect(x0, 0, 256, h);
      g.fillStyle = col; g.fillRect(x0 + 4, 8, 248, 34);
      g.fillStyle = '#f4e9c9'; g.font = 'bold 22px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, x0 + 128, 26);
      g.fillStyle = col; g.fillRect(x0 + 4, 44, 248, h - 44);
      g.fillStyle = '#1d2a30'; g.fillRect(x0 + 16, 52, 150, h - 64);
      g.fillStyle = `rgba(255,${200 + r() * 40 | 0},${140},0.35)`; g.fillRect(x0 + 16, 52 + (h - 64) * 0.3, 150, (h - 64) * 0.7);
      g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(x0 + 16, 52, 40, h - 64);
      g.fillStyle = '#16191b'; g.fillRect(x0 + 182, 56, 56, h - 56);
      g.fillStyle = 'rgba(255,230,170,0.4)'; g.fillRect(x0 + 188, 62, 44, 50);
      if (r() < 0.5) { // awning
        g.fillStyle = col; for (let s = 0; s < 12; s++) { g.fillStyle = s % 2 ? col : '#eee'; g.fillRect(x0 + 10 + s * 20, 44, 20, 12); }
      }
    }
  });
}
export function roofTexture() {
  return canvasTex('roof', 128, 128, (g, w, h) => { g.fillStyle = '#4b4e52'; g.fillRect(0, 0, w, h); noise(g, w, h, 1, 51, 2); g.strokeStyle = 'rgba(0,0,0,0.25)'; for (let y = 0; y < h; y += 8) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); } });
}

export function skyTexture(rain = false) {
  return canvasTex('sky' + rain, 1024, 512, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    if (rain) { grd.addColorStop(0, '#6d7478'); grd.addColorStop(0.5, '#9aa1a4'); grd.addColorStop(1, '#a9aeb0'); }
    else { grd.addColorStop(0, '#6f97c4'); grd.addColorStop(0.42, '#a9c2d8'); grd.addColorStop(0.5, '#d9e0e4'); grd.addColorStop(1, '#cfd6da'); }
    g.fillStyle = grd; g.fillRect(0, 0, w, h);
    const r = rand(rain ? 99 : 98);
    for (let i = 0; i < (rain ? 160 : 70); i++) {
      const x = r() * w, y = 60 + r() * 190, rr = 20 + r() * 60;
      const c = rain ? `rgba(80,86,90,${0.25 + r() * 0.3})` : `rgba(255,255,255,${0.25 + r() * 0.35})`;
      const gg = g.createRadialGradient(x, y, 1, x, y, rr); gg.addColorStop(0, c); gg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gg;
      for (const ox of [-w, 0, w]) { g.save(); g.translate(ox, 0); g.beginPath(); g.ellipse(x, y, rr * 2.2, rr * 0.7, 0, 0, Math.PI * 2); g.fill(); g.restore(); }
    }
  }, { repeat: false });
}

export function moquetteTexture(scheme = 'modern') {
  const s = {
    modern: ['#28366b', '#c43b3b', '#e9b43c', '#3b8fbf'],
    routemaster: ['#6b1d22', '#2a4f2f', '#c9a64a', '#1a1a1a'],
    vintage: ['#4a2a1a', '#7a4a20', '#c49a4a', '#2a1a10'],
    special: ['#2b2140', '#d4af37', '#8a2be2', '#d4af37'],
  }[scheme];
  return canvasTex('moq-' + scheme, 128, 128, (g, w, h) => {
    g.fillStyle = s[0]; g.fillRect(0, 0, w, h);
    const r = rand(5);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = s[1 + (i % 3)]; const x = r() * w, y = r() * h, z = 4 + r() * 8;
      if (i % 2) g.fillRect(x, y, z, z / 2); else { g.beginPath(); g.arc(x, y, z / 2, 0, Math.PI * 2); g.fill(); }
    }
  });
}
export function floorTexture() {
  return canvasTex('busfloor', 128, 128, (g, w, h) => { g.fillStyle = '#5b5e62'; g.fillRect(0, 0, w, h); noise(g, w, h, 2, 61, 1); });
}
export function woodTexture() {
  return canvasTex('wood', 256, 64, (g, w, h) => {
    g.fillStyle = '#6b3f22'; g.fillRect(0, 0, w, h);
    const r = rand(3); for (let i = 0; i < 60; i++) { g.strokeStyle = `rgba(30,15,5,${0.1 + r() * 0.2})`; g.beginPath(); const y = r() * h; g.moveTo(0, y); g.bezierCurveTo(w / 3, y + r() * 6 - 3, 2 * w / 3, y + r() * 6 - 3, w, y); g.stroke(); }
  });
}
export function leafTexture() {
  return canvasTex('leaf', 64, 64, (g) => {
    g.fillStyle = '#3e6b2a'; g.beginPath(); g.ellipse(32, 32, 26, 12, 0.6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#26421a'; g.lineWidth = 2; g.beginPath(); g.moveTo(12, 46); g.lineTo(52, 18); g.stroke();
  }, { repeat: false });
}
export function dropTexture() {
  return canvasTex('drop', 32, 32, (g) => {
    const gr = g.createRadialGradient(13, 13, 1, 16, 16, 15);
    gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.4, 'rgba(200,215,225,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
  }, { repeat: false });
}
export function textTexture(lines, { w = 512, h = 128, bg = '#111', fg = '#fff', font = 'bold 48px Arial', key } = {}) {
  return canvasTex(key, w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h); g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const L = Array.isArray(lines) ? lines : [lines];
    L.forEach((l, i) => { g.font = (typeof font === 'function') ? font(i) : font; g.fillText(l, w / 2, h * (i + 0.5) / L.length); });
  }, { repeat: false });
}
