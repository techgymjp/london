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

// Facade tiles: one tile = 4 bays (12 m) x 2 floors (6.4 m). Lower floor of the tile is taller (piano nobile).
const FACADES = {
  // Georgian terrace: London stock brick, gauged red-brick flat arches, white 6-over-6 sashes, iron balconettes
  stock: { wall: '#a48a5c', brick: ['#a48a5c', '#93784c', '#b39a6a', '#8c7448'], frame: '#f4f1e8', glass: '#232b31', head: 'gauged', bars: 6, balcony: true },
  brick: { wall: '#7a3a2a', brick: ['#7a3a2a', '#6a3022', '#8a4532', '#5e2a1f'], frame: '#f2eee4', glass: '#242c32', head: 'gauged', bars: 6, balcony: false },
  // Belgravia / Bayswater stucco: white painted, window surrounds, cornices, balconies
  stucco: { wall: '#efeadf', frame: '#ffffff', glass: '#28313a', head: 'cornice', bars: 2, balcony: true, rustic: false, surround: true },
  // Victorian red brick mansion block with stone bands
  redbrick: { wall: '#9c4632', brick: ['#9c4632', '#8a3a28', '#a85238', '#7e3424'], frame: '#efe6d2', glass: '#283037', head: 'stone', bars: 2, bands: '#e2d6bb', balcony: false },
  // Whitehall / government Portland stone: pilasters, alternating pediments, rustication
  portland: { wall: '#ddd6c3', frame: '#e9e3d3', glass: '#20272d', head: 'pediment', bars: 6, pilaster: true, stone: true },
  // Regent Street: Portland stone, arched heads, balconies
  regent: { wall: '#d8d0bb', frame: '#ece6d6', glass: '#20272d', head: 'arch', bars: 2, balcony: true, stone: true, pilaster: true },
  stone: { wall: '#c2b89f', frame: '#e3dccb', glass: '#232a30', head: 'keystone', bars: 2, stone: true },
  // modern City
  cityStone: { wall: '#cfc8b8', modernStone: true },
  glass: { modern: true },
};
export const FACADE_KINDS = Object.keys(FACADES);
function brickWall(g, w, h, f, seed) {
  const r = rand(seed);
  g.fillStyle = f.wall; g.fillRect(0, 0, w, h);
  const bh = 3.2, bw = 9;
  for (let y = 0, row = 0; y < h; y += bh, row++) {
    for (let x = (row % 2) * bw / 2 - bw; x < w; x += bw) {
      g.fillStyle = f.brick[(r() * f.brick.length) | 0]; g.fillRect(x + 0.5, y + 0.4, bw - 1, bh - 0.8);
    }
  }
  g.fillStyle = 'rgba(40,30,20,0.05)'; for (let i = 0; i < 30; i++) g.fillRect(r() * w, r() * h, 20 + r() * 60, 10 + r() * 40); // soot staining
}
export function facadeTexture(kind) {
  const f = FACADES[kind];
  return canvasTex('facade-' + kind, 512, 272, (g, w, h) => {
    const r = rand(kind.length * 31 + 7);
    if (f.modern) {
      g.fillStyle = '#5a6a75'; g.fillRect(0, 0, w, h);
      for (let fl = 0; fl < 2; fl++) for (let b = 0; b < 8; b++) {
        const s = 0.75 + r() * 0.45;
        const gr = g.createLinearGradient(0, fl * 136, 0, fl * 136 + 120);
        gr.addColorStop(0, `rgb(${120 * s | 0},${150 * s | 0},${170 * s | 0})`); gr.addColorStop(1, `rgb(${60 * s | 0},${80 * s | 0},${95 * s | 0})`);
        g.fillStyle = gr; g.fillRect(b * 64 + 2, fl * 136 + 4, 60, 116);
      }
      g.fillStyle = '#aab3b8'; for (let fl = 0; fl < 2; fl++) g.fillRect(0, fl * 136 + 120, w, 16);
      g.fillStyle = '#8d979c'; for (let b = 0; b <= 8; b++) g.fillRect(b * 64 - 1, 0, 3, h);
      return;
    }
    if (f.modernStone) {
      g.fillStyle = f.wall; g.fillRect(0, 0, w, h); noise(g, w, h, 1, 43, 2);
      for (let fl = 0; fl < 2; fl++) for (let b = 0; b < 6; b++) {
        const x = b * 85 + 14, y = fl * 136 + 14;
        g.fillStyle = '#8f8a80'; g.fillRect(x - 4, y - 4, 64, 110);
        g.fillStyle = '#2b343b'; g.fillRect(x, y, 56, 102);
        g.fillStyle = 'rgba(170,190,205,0.25)'; g.fillRect(x, y, 56, 40);
        g.fillStyle = '#6f6a62'; g.fillRect(x + 27, y, 2, 102);
      }
      return;
    }
    if (f.brick) brickWall(g, w, h, f, kind.length * 13);
    else { g.fillStyle = f.wall; g.fillRect(0, 0, w, h); noise(g, w, h, 1, 41, 2); }
    if (f.stone) { g.strokeStyle = 'rgba(80,70,55,0.13)'; g.lineWidth = 1; for (let y = 0; y < h; y += 14) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); for (let x = ((y / 14) % 2) * 30; x < w; x += 60) { g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + 14); g.stroke(); } } }
    if (f.stone || !f.brick) { g.fillStyle = 'rgba(60,55,45,0.06)'; for (let i = 0; i < 25; i++) g.fillRect(r() * w, r() * h, 3 + r() * 6, 30 + r() * 80); } // weathering streaks
    if (f.bands) { g.fillStyle = f.bands; g.fillRect(0, 150, w, 7); g.fillRect(0, 2, w, 6); }
    const floors = [{ y0: 0, hgt: 119, tall: false }, { y0: 119, hgt: 153, tall: true }]; // canvas y grows downward: top floor first
    for (const fl of floors) {
      // string course / cornice band at the bottom of each floor
      g.fillStyle = f.brick ? 'rgba(235,228,212,0.85)' : 'rgba(255,255,255,0.25)'; if (fl.tall) g.fillRect(0, fl.y0 - 3, w, 5);
      for (let b = 0; b < 4; b++) {
        const x0 = b * 128;
        if (f.pilaster) { g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(x0 - 6, fl.y0, 12, fl.hgt); g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(x0 + 6, fl.y0, 3, fl.hgt); }
        const ww = 48, wh = fl.tall ? 108 : 78, wx = x0 + 64 - ww / 2, wy = fl.y0 + (fl.tall ? 22 : 22);
        // surround
        if (f.surround || f.stone) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(wx - 8, wy - 8, ww + 16, wh + 14); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(wx - 8, wy + wh + 4, ww + 16, 2); }
        // heads
        if (f.head === 'gauged') { g.fillStyle = '#b9583c'; g.fillRect(wx - 4, wy - 12, ww + 8, 11); g.fillStyle = 'rgba(0,0,0,0.15)'; for (let i = 0; i < 10; i++) g.fillRect(wx - 4 + i * (ww + 8) / 10, wy - 12, 1, 11); }
        if (f.head === 'cornice' || f.head === 'stone') { g.fillStyle = f.head === 'stone' ? '#e2d6bb' : '#ffffff'; g.fillRect(wx - 10, wy - 14, ww + 20, 7); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(wx - 10, wy - 7, ww + 20, 2); }
        if (f.head === 'keystone') { g.fillStyle = '#e9e2d0'; g.beginPath(); g.moveTo(wx + ww / 2 - 7, wy - 14); g.lineTo(wx + ww / 2 + 7, wy - 14); g.lineTo(wx + ww / 2 + 4, wy); g.lineTo(wx + ww / 2 - 4, wy); g.fill(); }
        if (f.head === 'pediment' && fl.tall) {
          g.fillStyle = '#f0ebdd';
          if (b % 2) { g.beginPath(); g.moveTo(wx - 12, wy - 8); g.lineTo(wx + ww / 2, wy - 26); g.lineTo(wx + ww + 12, wy - 8); g.fill(); }
          else { g.beginPath(); g.ellipse(wx + ww / 2, wy - 8, ww / 2 + 12, 14, 0, Math.PI, 0); g.fill(); }
          g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(wx - 12, wy - 9, ww + 24, 2);
        } else if (f.head === 'pediment') { g.fillStyle = '#f0ebdd'; g.fillRect(wx - 9, wy - 12, ww + 18, 6); }
        // window opening
        g.fillStyle = f.frame; g.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
        if (f.head === 'arch') { g.beginPath(); g.ellipse(wx + ww / 2, wy, ww / 2 + 4, 20, 0, Math.PI, 0); g.fill(); g.fillStyle = f.glass; g.beginPath(); g.ellipse(wx + ww / 2, wy, ww / 2, 16, 0, Math.PI, 0); g.fill(); }
        g.fillStyle = f.glass; g.fillRect(wx, wy, ww, wh);
        const lit = r();
        g.fillStyle = `rgba(170,190,210,${0.12 + r() * 0.18})`; g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx + ww, wy); g.lineTo(wx, wy + wh * 0.7); g.fill();
        if (lit < 0.3) { g.fillStyle = `rgba(${215 + r() * 40 | 0},${185 + r() * 40 | 0},${130},0.4)`; g.fillRect(wx, wy, ww, wh); }
        else if (lit < 0.55) { g.fillStyle = r() < 0.5 ? 'rgba(230,226,215,0.55)' : 'rgba(120,40,40,0.45)'; g.fillRect(wx, wy, ww * 0.3, wh); g.fillRect(wx + ww * 0.7, wy, ww * 0.3, wh); }
        // sash bars
        g.fillStyle = f.frame;
        g.fillRect(wx, wy + wh / 2 - 2, ww, 4);
        if (f.bars >= 6) { g.fillRect(wx + ww / 3 - 1, wy, 2, wh); g.fillRect(wx + 2 * ww / 3 - 1, wy, 2, wh); g.fillRect(wx, wy + wh / 4 - 1, ww, 2); g.fillRect(wx, wy + 3 * wh / 4 - 1, ww, 2); }
        else g.fillRect(wx + ww / 2 - 1, wy, 2, wh);
        // sill
        g.fillStyle = f.brick ? '#e6dfcf' : '#f4efe2'; g.fillRect(wx - 7, wy + wh + 4, ww + 14, 5);
        // balconette (black iron)
        if (f.balcony && fl.tall) {
          g.fillStyle = '#151515'; g.fillRect(wx - 8, wy + wh - 22, ww + 16, 3); g.fillRect(wx - 8, wy + wh + 2, ww + 16, 3);
          for (let i = 0; i <= 14; i++) g.fillRect(wx - 8 + i * (ww + 16) / 14, wy + wh - 22, 1.5, 25);
        }
      }
    }
    // party wall / downpipe at tile edge
    g.fillStyle = 'rgba(25,25,25,0.6)'; g.fillRect(0, 0, 3, h);
  });
}
// Ground floor tiles (24 m x 4.2 m)
export function groundTexture(kind) {
  return canvasTex('ground-' + kind, 1024, 180, (g, w, h) => {
    const r = rand(kind.length * 17);
    if (kind === 'stucco' || kind === 'portland') {
      g.fillStyle = kind === 'stucco' ? '#f1ece2' : '#d9d1bd'; g.fillRect(0, 0, w, h); noise(g, w, h, 0.6, 5, 2);
      // rustication
      g.fillStyle = 'rgba(0,0,0,0.13)'; for (let y = 22; y < h; y += 22) g.fillRect(0, y, w, 2);
      for (let i = 0; i < 4; i++) {
        const x0 = i * 256;
        if (kind === 'stucco' ? i % 2 === 0 : i === 1) {
          // door with fanlight, steps
          const dx = x0 + 80; g.fillStyle = kind === 'stucco' ? '#ffffff' : '#ece5d4'; g.fillRect(dx - 18, 16, 96, h - 16);
          g.fillStyle = ['#111', '#13213d', '#4a0f12', '#1f3a2a'][(r() * 4) | 0]; g.fillRect(dx, 66, 60, h - 66);
          g.fillStyle = '#2a3238'; g.beginPath(); g.ellipse(dx + 30, 62, 30, 26, 0, Math.PI, 0); g.fill();
          g.strokeStyle = '#fff'; g.lineWidth = 2; for (let a = 0; a < 6; a++) { g.beginPath(); g.moveTo(dx + 30, 62); g.lineTo(dx + 30 - Math.cos(a * Math.PI / 5) * 28, 62 - Math.sin(a * Math.PI / 5) * 24); g.stroke(); }
          g.fillStyle = '#c9a43a'; g.fillRect(dx + 26, 116, 8, 8);
          g.fillStyle = '#ccc6b8'; g.fillRect(dx - 24, h - 10, 108, 10);
          // window
          g.fillStyle = '#ffffff'; g.fillRect(x0 + 176, 40, 56, 100); g.fillStyle = '#242c32'; g.fillRect(x0 + 180, 44, 48, 92); g.fillStyle = '#fff'; g.fillRect(x0 + 180, 88, 48, 3); g.fillRect(x0 + 203, 44, 2, 92);
        } else {
          for (const wx of [x0 + 40, x0 + 150]) {
            g.fillStyle = kind === 'stucco' ? '#fff' : '#ece5d4'; g.fillRect(wx - 6, 30, 68, 118);
            g.fillStyle = '#20272d'; g.fillRect(wx, 36, 56, 106);
            if (kind === 'portland') { g.beginPath(); g.ellipse(wx + 28, 36, 28, 18, 0, Math.PI, 0); g.fill(); }
            g.fillStyle = 'rgba(170,190,210,0.25)'; g.fillRect(wx, 36, 56, 40);
            g.fillStyle = '#eee'; g.fillRect(wx, 88, 56, 3); g.fillRect(wx + 27, 36, 2, 106);
          }
        }
      }
      // basement area railings shadow line
      g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, h - 4, w, 4);
      return;
    }
    // office lobby
    g.fillStyle = '#b8b2a5'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8; i++) { const x = i * 128 + 14; g.fillStyle = '#26323a'; g.fillRect(x, 20, 100, h - 20); g.fillStyle = 'rgba(200,215,225,0.25)'; g.fillRect(x, 20, 100, 50); g.fillStyle = 'rgba(255,240,200,0.18)'; g.fillRect(x, 90, 100, h - 90); }
    g.fillStyle = '#2b2b2b'; g.fillRect(470, 60, 84, h - 60);
  });
}
export function slateTexture() {
  return canvasTex('slate', 128, 128, (g, w, h) => {
    g.fillStyle = '#4f555c'; g.fillRect(0, 0, w, h);
    const r = rand(71);
    for (let y = 0; y < h; y += 8) for (let x = ((y / 8) % 2) * 8; x < w; x += 16) { const s = 0.85 + r() * 0.3; g.fillStyle = `rgb(${76 * s | 0},${82 * s | 0},${90 * s | 0})`; g.fillRect(x, y, 15, 7); }
  });
}
export function dormerTexture() {
  return canvasTex('dormer', 64, 64, (g) => {
    g.fillStyle = '#f2efe6'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#262e34'; g.fillRect(10, 10, 44, 50);
    g.fillStyle = '#f2efe6'; g.fillRect(10, 33, 44, 3); g.fillRect(30, 10, 3, 50);
  }, { repeat: false });
}
export function planeTrunkTexture() { // London plane: mottled bark
  return canvasTex('planebark', 64, 128, (g, w, h) => {
    g.fillStyle = '#8b8670'; g.fillRect(0, 0, w, h);
    const r = rand(19);
    for (let i = 0; i < 60; i++) { g.fillStyle = ['#b6ae8a', '#6e6a55', '#c9c2a0', '#5d5a48'][(r() * 4) | 0]; g.beginPath(); g.ellipse(r() * w, r() * h, 4 + r() * 8, 3 + r() * 6, r() * 3, 0, Math.PI * 2); g.fill(); }
  });
}
export function streetSignTexture(name, district, borough) {
  return canvasTex('sign-' + name + district, 512, 128, (g, w, h) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#111'; g.lineWidth = 8; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#111'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 58px "Gill Sans", "Trebuchet MS", Arial, sans-serif';
    const tw = g.measureText(name).width; const sc = Math.min(1, 380 / tw);
    g.save(); g.translate(w / 2 - 30, 52); g.scale(sc, 1); g.fillText(name, 0, 0); g.restore();
    g.fillStyle = '#c8102e'; g.font = 'bold 54px "Gill Sans", Arial'; g.fillText(district, w - 60, 52);
    g.fillStyle = '#c8102e'; g.font = 'bold 22px "Gill Sans", Arial'; g.fillText(borough, w / 2, 102);
  }, { repeat: false });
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
