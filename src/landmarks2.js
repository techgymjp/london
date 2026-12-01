// landmarks2.js — procedural London landmarks (Tower Bridge, Tower of London, St Paul's,
// The Shard, Piccadilly Circus screens, Eros, Wellington Arch, Admiralty Arch,
// K6 phone box, pillar box). Three.js r170, plain ES module, no external assets.
// Conventions: meters, Y up, ground y=0, origin at footprint centre, front faces +Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PI = Math.PI;

// ---------------------------------------------------------------- utilities
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

const TEX = {};
function canvasTex(key, w, h, draw, repeat = true) {
  if (TEX[key]) return TEX[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d');
  draw(g, w, h, rng(hash(key)));
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return (TEX[key] = t);
}
function shade(g, x, y, w, h, v) {
  g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
  g.fillRect(x, y, w, h);
}
function speckle(g, w, h, r, n, a, s = 2) {
  for (let i = 0; i < n; i++) shade(g, r() * w, r() * h, 1 + r() * s, 1 + r() * s, (r() - 0.5) * 2 * a);
}
// ashlar masonry: rows of blocks with mortar joints
function ashlar(g, w, h, r, base, rows, opt = {}) {
  const { vary = 0.07, mortar = 'rgba(60,50,40,0.22)', minW = 40, maxW = 110, y0 = 0, y1 = h } = opt;
  g.fillStyle = base; g.fillRect(0, y0, w, y1 - y0);
  const rh = (y1 - y0) / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * maxW; const y = y0 + i * rh;
    while (x < w) {
      const bw = minW + r() * (maxW - minW);
      shade(g, x, y, bw, rh, (r() - 0.5) * 2 * vary);
      g.fillStyle = mortar; g.fillRect(x, y, 1.5, rh);
      x += bw;
    }
    g.fillStyle = mortar; g.fillRect(0, y, w, 1.5);
  }
  speckle(g, w, y1 - y0, r, w * (y1 - y0) / 60, 0.06);
}
function archPath(g, x, y, w, h) { // round-headed opening, (x,y)=top-left of bounding box
  const r = w / 2;
  g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r); g.arc(x + r, y + r, r, PI, 0); g.lineTo(x + w, y + h); g.closePath();
}
function lancetPath(g, x, y, w, h) { // pointed gothic opening
  const r = w * 0.85;
  g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r * 0.9);
  g.quadraticCurveTo(x, y + r * 0.15, x + w / 2, y);
  g.quadraticCurveTo(x + w, y + r * 0.15, x + w, y + r * 0.9);
  g.lineTo(x + w, y + h); g.closePath();
}
function glassFill(g, x, y, w, h) {
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  gr.addColorStop(0, '#3d4a57'); gr.addColorStop(0.5, '#222a33'); gr.addColorStop(1, '#46525e');
  return gr;
}

// ---------------------------------------------------------------- textures
const T = {
  stone: () => canvasTex('stone', 256, 256, (g, w, h, r) => ashlar(g, w, h, r, '#d8d1bf', 8)),
  stoneDark: () => canvasTex('stoneDark', 256, 256, (g, w, h, r) => ashlar(g, w, h, r, '#b9b2a2', 8, { vary: 0.09 })),
  granite: () => canvasTex('granite', 256, 256, (g, w, h, r) => {
    ashlar(g, w, h, r, '#8b8984', 5, { vary: 0.1, mortar: 'rgba(20,20,20,0.35)' });
    speckle(g, w, h, r, 5000, 0.18, 2);
  }),
  slate: () => canvasTex('slate', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#4f5760'; g.fillRect(0, 0, w, h);
    const rows = 10, rh = h / rows;
    for (let i = 0; i < rows; i++) {
      const off = (i % 2) * 8;
      for (let x = -off; x < w; x += 16) shade(g, x, i * rh, 16, rh, (r() - 0.5) * 0.16);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, i * rh + rh - 1.5, w, 1.5);
      for (let x = -off; x < w; x += 16) { g.fillRect(x, i * rh, 1, rh); }
    }
  }),
  lead: () => canvasTex('lead', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#737b82'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { shade(g, x, 0, 3, h, 0.15); shade(g, x + 3, 0, 2, h, -0.15); }
    speckle(g, w, h, r, 800, 0.08);
  }),
  grass: () => canvasTex('grass', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#5d7d3c'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 3000, 0.12, 2);
    for (let x = 0; x < w; x += 32) shade(g, x, 0, 16, h, 0.04);
  }),
  gravel: () => canvasTex('gravel', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#b7ad98'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 3000, 0.2, 2);
  }),
  ragstone: () => canvasTex('ragstone', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#9d968a'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const c = 130 + r() * 50 | 0; g.fillStyle = `rgb(${c},${c - 6},${c - 16})`;
      const x = r() * w, y = r() * h, sw = 10 + r() * 22, sh = 7 + r() * 10;
      g.beginPath(); g.ellipse(x, y, sw / 2, sh / 2, 0, 0, 2 * PI); g.fill();
    }
    speckle(g, w, h, r, 3000, 0.12);
  }),
  // Tower Bridge: ashlar with a gothic lancet window per 6 x 9 m bay
  tbStone: () => canvasTex('tbStone', 256, 384, (g, w, h, r) => {
    ashlar(g, w, h, r, '#d3ccb8', 18, { vary: 0.06 });
    shade(g, 0, 0, w, h, 0); // noop
    g.fillStyle = '#ebe5d6'; lancetPath(g, 92, 96, 72, 210); g.fill();
    g.fillStyle = '#28303a'; lancetPath(g, 100, 108, 56, 192); g.fill();
    g.fillStyle = '#e8e2d2'; g.fillRect(126, 130, 4, 170); g.fillRect(100, 200, 56, 4);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 360, w, 8);
    shade(g, 0, 352, w, 8, 0.25);
    shade(g, 0, 0, 14, h, 0.08); shade(g, w - 14, 0, 14, h, -0.06);
  }),
  // blue/white lattice girder (alpha-tested)
  lattice: () => canvasTex('lattice', 256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const blue = '#8fc2e2', white = '#f2f4f2';
    g.strokeStyle = white; g.lineWidth = 7;
    for (let x = -64; x < w + 64; x += 64) {
      g.beginPath(); g.moveTo(x, 16); g.lineTo(x + 64, h - 16); g.stroke();
      g.beginPath(); g.moveTo(x + 64, 16); g.lineTo(x, h - 16); g.stroke();
    }
    g.fillStyle = blue;
    for (let x = 0; x < w; x += 64) g.fillRect(x - 4, 0, 8, h);
    g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18);
    g.fillStyle = white; g.fillRect(0, 2, w, 3); g.fillRect(0, h - 5, w, 3);
  }),
  // White Tower: 9 m bay x 27 m full height
  whiteTower: () => canvasTex('whiteTower', 256, 512, (g, w, h, r) => {
    ashlar(g, w, h, r, '#e7e1d2', 44, { vary: 0.05, mortar: 'rgba(90,80,60,0.12)' });
    shade(g, 0, 0, 22, h, 0.1); shade(g, 22, 0, 4, h, -0.2); shade(g, w - 22, 0, 22, h, 0.1); shade(g, w - 26, 0, 4, h, -0.12);
    const win = (cx, y, ww, hh) => {
      g.fillStyle = '#cfc6b0'; archPath(g, cx - ww / 2 - 5, y - 5, ww + 10, hh + 8); g.fill();
      g.fillStyle = '#2a2d31'; archPath(g, cx - ww / 2, y, ww, hh); g.fill();
    };
    for (const cx of [96, 160]) { win(cx, 40, 30, 62); win(cx, 175, 30, 60); win(cx, 300, 26, 52); }
    win(128, 420, 14, 34);
    shade(g, 0, h - 14, w, 14, -0.12);
  }),
  // St Paul's: 6 m bay x 26 m height, two storeys of pilasters & windows
  stPauls: () => canvasTex('stPauls', 256, 1024, (g, w, h, r) => {
    ashlar(g, w, h, r, '#ddd6c4', 80, { vary: 0.05, mortar: 'rgba(90,80,60,0.12)' });
    const Y = (m) => h - m / 26 * h; // meters -> canvas y
    const pil = (x0) => { shade(g, x0, Y(23.5), 26, Y(14.5) - Y(23.5), 0.12); shade(g, x0 + 24, Y(23.5), 3, Y(14.5) - Y(23.5), -0.2);
      shade(g, x0, Y(12), 26, Y(1) - Y(12), 0.12); shade(g, x0 + 24, Y(12), 3, Y(1) - Y(12), -0.2); };
    pil(0); pil(w - 27);
    // lower window with pediment
    g.fillStyle = '#c9c0ab'; g.fillRect(88, Y(9.5), 80, Y(3) - Y(9.5));
    g.fillStyle = '#2b3038'; archPath(g, 98, Y(9), 60, Y(3.5) - Y(9)); g.fill();
    g.fillStyle = '#efe9db'; g.beginPath(); g.moveTo(80, Y(10)); g.lineTo(128, Y(11.3)); g.lineTo(176, Y(10)); g.closePath(); g.fill();
    // upper niche / window
    g.fillStyle = '#cbc2ad'; archPath(g, 92, Y(22), 72, Y(16) - Y(22)); g.fill();
    g.fillStyle = '#3a3e44'; archPath(g, 102, Y(21.4), 52, Y(16.6) - Y(21.4)); g.fill();
    // entablatures
    shade(g, 0, Y(14.4), w, Y(12) - Y(14.4), 0.14); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, Y(12), w, 5);
    shade(g, 0, Y(26), w, Y(23.5) - Y(26), 0.12); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, Y(23.5), w, 6);
    shade(g, 0, Y(1), w, Y(0) - Y(1), -0.15);
    // weathering streaks
    for (let i = 0; i < 20; i++) shade(g, r() * w, r() * h * 0.6, 2 + r() * 5, 60 + r() * 200, -0.05);
  }),
  dome: () => canvasTex('dome', 512, 128, (g, w, h, r) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#6f7880'); gr.addColorStop(1, '#848c93');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 32; i++) { const x = i * w / 32; shade(g, x, 0, 4, h, 0.28); shade(g, x + 4, 0, 3, h, -0.25); }
    for (let y = 0; y < h; y += 16) shade(g, 0, y, w, 1, -0.1);
    speckle(g, w, h, r, 1500, 0.06);
  }),
  balustrade: () => canvasTex('balustrade', 256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#ddd6c4';
    g.fillRect(0, 0, w, 11); g.fillRect(0, h - 10, w, 10);
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, 10, w, 2);
    for (let x = 0; x < w; x += 21.33) {
      g.fillStyle = '#d8d1bf';
      g.beginPath(); g.moveTo(x + 5, 12); g.lineTo(x + 16, 12); g.lineTo(x + 13, 22);
      g.quadraticCurveTo(x + 20, 40, x + 14, h - 10); g.lineTo(x + 7, h - 10);
      g.quadraticCurveTo(x + 1, 40, x + 8, 22); g.closePath(); g.fill();
    }
    g.fillStyle = '#ddd6c4'; for (let x = 0; x < w; x += 128) g.fillRect(x, 0, 10, h);
  }),
  clock: () => canvasTex('clock', 128, 128, (g, w) => {
    const c = w / 2;
    g.fillStyle = '#c9a24a'; g.beginPath(); g.arc(c, c, 63, 0, 2 * PI); g.fill();
    g.fillStyle = '#f4f0e4'; g.beginPath(); g.arc(c, c, 54, 0, 2 * PI); g.fill();
    g.fillStyle = '#222';
    for (let i = 0; i < 12; i++) { g.save(); g.translate(c, c); g.rotate(i * PI / 6); g.fillRect(-2, -50, 4, 10); g.restore(); }
    g.strokeStyle = '#222'; g.lineWidth = 4; g.beginPath(); g.moveTo(c, c); g.lineTo(c + 22, c - 18); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.moveTo(c, c); g.lineTo(c - 6, c - 42); g.stroke();
  }, false),
  shardGlass: () => canvasTex('shardGlass', 512, 512, (g, w, h, r) => {
    const n = 4, pw = w / n, ph = h / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const v = r();
      const gr = g.createLinearGradient(0, j * ph, 0, j * ph + ph);
      const a = `rgb(${190 + v * 30 | 0},${208 + v * 25 | 0},${222 + v * 25 | 0})`;
      const b = `rgb(${160 + v * 30 | 0},${178 + v * 30 | 0},${196 + v * 25 | 0})`;
      gr.addColorStop(0, a); gr.addColorStop(1, b);
      g.fillStyle = gr; g.fillRect(i * pw, j * ph, pw, ph);
      g.fillStyle = 'rgba(120,135,150,0.55)'; g.fillRect(i * pw, j * ph + ph - 14, pw, 14); // floor spandrel
      g.fillStyle = 'rgba(235,240,245,0.7)'; g.fillRect(i * pw, j * ph, 3, ph);           // mullion
      g.fillStyle = 'rgba(235,240,245,0.35)'; g.fillRect(i * pw + pw / 2, j * ph, 1.5, ph - 14);
    }
  }),
  picFacade: () => canvasTex('picFacade', 256, 256, (g, w, h, r) => {
    ashlar(g, w, h, r, '#d6cab0', 12, { vary: 0.05, mortar: 'rgba(90,80,60,0.14)' });
    g.fillStyle = '#c2b597'; g.fillRect(78, 46, 100, 172);
    g.fillStyle = '#e8dfca'; g.fillRect(70, 34, 116, 14);
    g.fillStyle = glassFill(g, 88, 56, 80, 154); g.fillRect(88, 56, 80, 154);
    g.fillStyle = '#efeae0'; g.fillRect(126, 56, 4, 154); g.fillRect(88, 130, 80, 5);
    g.fillRect(107, 56, 2, 154); g.fillRect(147, 56, 2, 154);
    shade(g, 0, h - 16, w, 6, -0.15); shade(g, 0, h - 10, w, 10, 0.12);
  }),
  shops: () => canvasTex('shops', 1024, 128, (g, w, h, r) => {
    g.fillStyle = '#2a2a2e'; g.fillRect(0, 0, w, h);
    const shops = [['GIFTS', '#1d3f7a'], ['CAFE', '#6b2a1f'], ['SHOES', '#222'], ['SOUVENIRS', '#7a1d2e'], ['BOOKS', '#1f5a3a'], ['NEWS', '#333b55']];
    const sw = w / shops.length;
    shops.forEach(([name, col], i) => {
      const x = i * sw;
      g.fillStyle = '#d6cab0'; g.fillRect(x, 0, 8, h);
      g.fillStyle = col; g.fillRect(x + 8, 6, sw - 8, 26);
      g.fillStyle = '#f6f0dc'; g.font = 'bold 18px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(name, x + sw / 2 + 4, 20);
      const gr = g.createLinearGradient(x, 36, x + sw, h); gr.addColorStop(0, '#f0e2b8'); gr.addColorStop(0.6, '#c9a978'); gr.addColorStop(1, '#8a7356');
      g.fillStyle = gr; g.fillRect(x + 14, 38, sw - 20, h - 46);
      for (let k = 0; k < 6; k++) { g.fillStyle = `hsl(${r() * 360},50%,${40 + r() * 30}%)`; g.fillRect(x + 20 + r() * (sw - 50), 70 + r() * 30, 10 + r() * 14, 8 + r() * 20); }
      g.fillStyle = '#3a3a3a'; g.fillRect(x + sw * 0.62, 40, sw * 0.22, h - 40);
      g.fillStyle = '#e8dfca'; g.fillRect(x + 8, 32, sw - 8, 5);
    });
  }),
  admiralty: () => canvasTex('admiralty', 256, 1024, (g, w, h, r) => {
    ashlar(g, w, h, r, '#d9d1bd', 66, { vary: 0.05, mortar: 'rgba(90,80,60,0.12)' });
    const Y = (m) => h - m / 22 * h;
    for (let m = 0.8; m < 8.4; m += 0.8) { g.fillStyle = 'rgba(50,40,30,0.35)'; g.fillRect(0, Y(m), w, 3); }
    shade(g, 0, Y(9.2), w, Y(8.4) - Y(9.2), 0.15); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, Y(8.4), w, 4);
    const win = (m0, m1, ped) => {
      g.fillStyle = '#c7bea8'; g.fillRect(78, Y(m1) - 6, 100, Y(m0) - Y(m1) + 12);
      g.fillStyle = glassFill(g, 88, Y(m1), 80, Y(m0) - Y(m1)); g.fillRect(88, Y(m1), 80, Y(m0) - Y(m1));
      g.fillStyle = '#eee8da'; g.fillRect(126, Y(m1), 4, Y(m0) - Y(m1)); g.fillRect(88, (Y(m1) + Y(m0)) / 2, 80, 4);
      if (ped) { g.fillStyle = '#efe9dc'; g.beginPath(); g.moveTo(70, Y(m1) - 6); g.lineTo(128, Y(m1) - 26); g.lineTo(186, Y(m1) - 6); g.fill(); }
    };
    win(9.8, 12.4, true); win(13.4, 15.9, false); win(16.8, 18.6, false); win(20.3, 21.4, false);
    shade(g, 0, Y(20), w, Y(19) - Y(20), 0.18); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, Y(19), w, 6);
  }),
  phonePanel: () => canvasTex('phonePanel', 128, 256, (g, w, h) => {
    g.fillStyle = '#c8102e'; g.fillRect(0, 0, w, h);
    shade(g, 0, 0, 6, h, 0.15); shade(g, w - 6, 0, 6, h, -0.2);
    const x0 = 16, x1 = w - 16, y0 = 14, y1 = 200;
    const cols = 3, rows = 8, pw = (x1 - x0) / cols, ph = (y1 - y0) / rows;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const x = x0 + i * pw + 3, y = y0 + j * ph + 3;
      const gr = g.createLinearGradient(x, y, x + pw, y + ph); gr.addColorStop(0, '#9fb2bf'); gr.addColorStop(1, '#4e5c66');
      g.fillStyle = gr; g.fillRect(x, y, pw - 6, ph - 6);
    }
    shade(g, x0, 210, x1 - x0, 36, -0.12); shade(g, x0, 210, x1 - x0, 3, 0.2);
    g.fillStyle = '#d8d0b0'; g.fillRect(w - 26, 120, 6, 18); // handle
  }),
  phoneSign: () => canvasTex('phoneSign', 256, 128, (g, w) => {
    g.fillStyle = '#c8102e'; g.fillRect(0, 0, w, 128);
    // crown emblem (upper half, for pediment)
    g.fillStyle = '#9c0b22'; g.strokeStyle = '#e0465e'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(104, 52); g.lineTo(100, 24); g.lineTo(114, 36); g.lineTo(128, 14); g.lineTo(142, 36); g.lineTo(156, 24); g.lineTo(152, 52); g.closePath(); g.fill(); g.stroke();
    g.fillRect(102, 52, 52, 6);
    // TELEPHONE sign (lower half)
    g.fillStyle = '#f2efe6'; g.fillRect(4, 70, w - 8, 52);
    g.fillStyle = '#111'; g.fillRect(10, 76, w - 20, 40);
    g.fillStyle = '#ffffff'; g.font = 'bold 30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TELEPHONE', w / 2, 97);
  }, false),
  pillar: () => canvasTex('pillar', 256, 256, (g, w, h) => {
    g.fillStyle = '#c8102e'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 8) shade(g, x, 0, 4, h, 0.03);
    g.fillStyle = '#9a0c22'; g.fillRect(96, 30, 64, 20);
    g.fillStyle = '#111'; g.fillRect(100, 36, 56, 9);  // slot
    g.fillStyle = '#f2efe6'; g.fillRect(104, 80, 48, 34);
    g.fillStyle = '#222'; for (let i = 0; i < 4; i++) g.fillRect(110, 86 + i * 7, 36, 2);
    g.fillStyle = '#9a0c22'; g.fillRect(112, 150, 32, 6); g.fillRect(124, 135, 8, 30);
    g.fillStyle = '#d8b040'; g.fillRect(124, 190, 8, 8); // keyhole plate
  }),
};

// ---------------------------------------------------------------- materials
const MATS = {};
const lam = (o) => new THREE.MeshLambertMaterial(o);
const MAT_DEFS = {
  stone: () => lam({ map: T.stone() }),
  stoneDark: () => lam({ map: T.stoneDark() }),
  granite: () => lam({ map: T.granite() }),
  tbStone: () => lam({ map: T.tbStone() }),
  slate: () => lam({ map: T.slate() }),
  lead: () => lam({ map: T.lead() }),
  dome: () => lam({ map: T.dome() }),
  grass: () => lam({ map: T.grass() }),
  gravel: () => lam({ map: T.gravel() }),
  ragstone: () => lam({ map: T.ragstone() }),
  whiteTower: () => lam({ map: T.whiteTower() }),
  stPauls: () => lam({ map: T.stPauls() }),
  picFacade: () => lam({ map: T.picFacade() }),
  shops: () => lam({ map: T.shops(), emissive: 0x332a1a }),
  admiralty: () => lam({ map: T.admiralty() }),
  lattice: () => lam({ map: T.lattice(), alphaTest: 0.5, side: THREE.DoubleSide }),
  balustrade: () => lam({ map: T.balustrade(), alphaTest: 0.5, side: THREE.DoubleSide }),
  clock: () => lam({ map: T.clock() }),
  blue: () => lam({ color: 0x8cc0e0 }),
  white: () => lam({ color: 0xf0f2f0 }),
  iron: () => lam({ color: 0x3b4148 }),
  dark: () => lam({ color: 0x2a2e33 }),
  gold: () => new THREE.MeshPhongMaterial({ color: 0xd9a93a, specular: 0xffe7a0, shininess: 60 }),
  bronze: () => new THREE.MeshPhongMaterial({ color: 0x3f5f4c, specular: 0x557766, shininess: 25 }),
  bronzeBrown: () => new THREE.MeshPhongMaterial({ color: 0x5b4a33, specular: 0x8a7550, shininess: 30 }),
  alu: () => new THREE.MeshPhongMaterial({ color: 0xc4cad0, specular: 0xffffff, shininess: 70 }),
  water: () => new THREE.MeshPhongMaterial({ color: 0x5f7f8e, specular: 0xaaccdd, shininess: 80 }),
  shardGlass: () => new THREE.MeshPhongMaterial({ map: T.shardGlass(), color: 0xe2ecf4, specular: 0x8899aa, shininess: 70 }),
  shardCore: () => new THREE.MeshPhongMaterial({ map: T.shardGlass(), color: 0x5d6a77, specular: 0x445566, shininess: 50 }),
  red: () => lam({ map: T.phonePanel() }),
  phoneSign: () => lam({ map: T.phoneSign(), emissive: 0x222222, emissiveMap: T.phoneSign() }),
  pillar: () => lam({ map: T.pillar() }),
  black: () => lam({ color: 0x1a1a1a }),
};
function mat(key) { return MATS[key] || (MATS[key] = MAT_DEFS[key]()); }

// ---------------------------------------------------------------- geometry helpers
function prep(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.morphAttributes = {}; g.clearGroups();
  return g;
}
// box-projected world UVs: walls get (horizontal, y), tops get (x,z) or a constant
function boxUV(g, { su = 4, sv = 4, u0 = 0, v0 = 0, top = null }) {
  const p = g.attributes.position.array, n = p.length / 3;
  const uv = new Float32Array(n * 2);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromArray(p, i * 3); b.fromArray(p, i * 3 + 3); c.fromArray(p, i * 3 + 6);
    const nn = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z);
    for (let k = 0; k < 3; k++) {
      const x = p[(i + k) * 3], y = p[(i + k) * 3 + 1], z = p[(i + k) * 3 + 2];
      let u, v;
      if (ay > 0.8) { if (top) { u = top[0]; v = top[1]; } else { u = x / su; v = z / su; } }
      else if (ax > az) { u = (nn.x > 0 ? -z : z) / su + u0; v = (y - v0) / sv; }
      else { u = (nn.z > 0 ? x : -x) / su + u0; v = (y - v0) / sv; }
      uv[(i + k) * 2] = u; uv[(i + k) * 2 + 1] = v;
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
function constUV(g, u, v) {
  const arr = g.attributes.uv.array;
  for (let i = 0; i < arr.length; i += 2) { arr[i] = u; arr[i + 1] = v; }
  return g;
}
function scaleUV(g, su, sv, ou = 0, ov = 0) {
  const arr = g.attributes.uv.array;
  for (let i = 0; i < arr.length; i += 2) { arr[i] = arr[i] * su + ou; arr[i + 1] = arr[i + 1] * sv + ov; }
  return g;
}
// split a non-indexed geometry into two by a triangle predicate(centroid, normal)
function splitTris(geo, pred) {
  const g = prep(geo);
  const p = g.attributes.position.array, nr = g.attributes.normal.array, uv = g.attributes.uv.array;
  const A = { p: [], n: [], u: [] }, B = { p: [], n: [], u: [] };
  const cen = new THREE.Vector3(), nn = new THREE.Vector3();
  for (let i = 0; i < p.length / 3; i += 3) {
    cen.set((p[i * 3] + p[i * 3 + 3] + p[i * 3 + 6]) / 3, (p[i * 3 + 1] + p[i * 3 + 4] + p[i * 3 + 7]) / 3, (p[i * 3 + 2] + p[i * 3 + 5] + p[i * 3 + 8]) / 3);
    nn.set(nr[i * 3], nr[i * 3 + 1], nr[i * 3 + 2]);
    const D = pred(cen, nn) ? A : B;
    for (let k = 0; k < 9; k++) { D.p.push(p[i * 3 + k]); D.n.push(nr[i * 3 + k]); }
    for (let k = 0; k < 6; k++) D.u.push(uv[i * 2 + k]);
  }
  const mk = (D) => {
    const o = new THREE.BufferGeometry();
    o.setAttribute('position', new THREE.Float32BufferAttribute(D.p, 3));
    o.setAttribute('normal', new THREE.Float32BufferAttribute(D.n, 3));
    o.setAttribute('uv', new THREE.Float32BufferAttribute(D.u, 2));
    return o;
  };
  return [mk(A), mk(B)];
}
function xf(g, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry);
  g.translate(x, y, z); return g;
}
const box = (w, h, d, x = 0, y = 0, z = 0, ry = 0) => xf(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, ry);
const boxMM = (x0, y0, z0, x1, y1, z1) => box(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, y0, (z0 + z1) / 2);
const cyl = (rt, rb, h, seg, x = 0, y = 0, z = 0, ry = 0, open = false) => xf(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), x, y + h / 2, z, ry);
const sph = (r, x, y, z, ws = 10, hs = 8) => xf(new THREE.SphereGeometry(r, ws, hs), x, y, z);
const lathe = (pts, seg, x = 0, y = 0, z = 0) => xf(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), x, y, z);
// square pyramid / hip roof (rx, rz half-extents), base at y
function pyramid(hx, hz, h, x, y, z) {
  const g = new THREE.ConeGeometry(Math.SQRT2, h, 4, 1);
  g.rotateY(PI / 4); g.scale(hx, 1, hz); g.translate(x, y + h / 2, z); return g;
}
// gable (triangular prism) roof, ridge along Z (or X), base at y
function gable(len, width, h, x, y, z, alongX = false) {
  const sh = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2); if (alongX) g.rotateY(PI / 2); g.translate(x, y, z); return g;
}
// cylinder between two points
const _up = new THREE.Vector3(0, 1, 0);
function limb(a, b, r1, r2, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A); const len = d.length();
  const g = new THREE.CylinderGeometry(r2, r1, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()));
  const m = A.add(B).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); return g;
}
// box oriented along segment a->b in XY plane, with z extent
function beam(a, b, h, d, z) {
  const dx = b[0] - a[0], dy = b[1] - a[1]; const len = Math.hypot(dx, dy);
  const g = new THREE.BoxGeometry(len + 0.05, h, d);
  g.rotateZ(Math.atan2(dy, dx)); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); return g;
}
// plan prism: pts [[x,z],...], y0..y0+h
function prism(pts, y0, h) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], -p[1])));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false });
  g.rotateX(-PI / 2); g.translate(0, y0, 0); return g;
}
// vertical/slanted strip between two plan paths (same length); outward normal is to the left of travel (seen from above, +x travel -> +z normal)
function loft(A, yA, B, yB, su, sv, v0 = 0, uNorm = false) {
  const pos = [], uv = [];
  let L = [0];
  for (let i = 1; i < A.length; i++) L.push(L[i - 1] + Math.hypot(A[i][0] - A[i - 1][0], A[i][1] - A[i - 1][1]));
  const tot = L[L.length - 1];
  for (let i = 0; i < A.length - 1; i++) {
    const u0 = uNorm ? L[i] / tot : L[i] / su, u1 = uNorm ? L[i + 1] / tot : L[i + 1] / su;
    const va = (yA - v0) / sv, vb = (yB - v0) / sv;
    const a0 = [A[i][0], yA, A[i][1]], a1 = [A[i + 1][0], yA, A[i + 1][1]], b0 = [B[i][0], yB, B[i][1]], b1 = [B[i + 1][0], yB, B[i + 1][1]];
    pos.push(...a0, ...a1, ...b0, ...b0, ...a1, ...b1);
    uv.push(u0, va, u1, va, u0, vb, u0, vb, u1, va, u1, vb);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}
function cap(path, y) {
  const s = new THREE.Shape(path.map(p => new THREE.Vector2(p[0], -p[1])));
  const g = new THREE.ShapeGeometry(s); g.rotateX(-PI / 2); g.translate(0, y, 0); return g;
}
// crenellations along a line
function merlons(kit, key, x0, z0, x1, z1, y, h = 1.1, w = 1.3, step = 2.6, t = 0.8) {
  const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.floor(len / step));
  const ang = Math.atan2(-(z1 - z0), x1 - x0);
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    kit.add(key, box(w, h, t, x0 + (x1 - x0) * f, y, z0 + (z1 - z0) * f, ang), { su: 4, sv: 4 });
  }
}
function merlonRing(kit, key, cx, cz, r, y, n, h = 1.1, w = 1.2, t = 0.7) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * PI;
    kit.add(key, box(w, h, t, cx + Math.sin(a) * r, y, cz + Math.cos(a) * r, a), { su: 4, sv: 4 });
  }
}

class Kit {
  constructor() { this.parts = {}; }
  add(key, geo, uv) {
    const g = prep(geo);
    if (uv) { if (uv.c) constUV(g, uv.c[0], uv.c[1]); else boxUV(g, uv); }
    (this.parts[key] || (this.parts[key] = [])).push(g);
    return g;
  }
  build(group, post) {
    for (const key of Object.keys(this.parts)) {
      const geo = mergeGeometries(this.parts[key], false);
      if (post) post(geo, key);
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const m = new THREE.Mesh(geo, mat(key)); m.name = key;
      m.matrixAutoUpdate = false; m.updateMatrix();
      group.add(m);
    }
    return group;
  }
}
function newGroup(name) { const g = new THREE.Group(); g.name = name; g.userData.landmark = name; return g; }

// ====================================================================== 1. TOWER BRIDGE
export function createTowerBridge() {
  const k = new Kit(); const grp = newGroup('TowerBridge');
  const DECK = -0.35;
  const S = { su: 6, sv: 9 };
  for (const sx of [-1, 1]) {
    const cx = 38 * sx;
    // river pier with cutwaters pointing up/downstream (±z)
    k.add('granite', xf(prism([[-15, -21], [-6, -26], [6, -26], [15, -21], [15, 21], [6, 26], [-6, 26], [-15, 21]], -12, 12 + DECK), cx, 0, 0), { su: 5, sv: 5 });
    // tower lower part: two legs + pointed gothic arch over the roadway, in the (z,y) plane, extruded along x
    const pts = [[-22, DECK], [-12, DECK], [-12, 12]];
    const R = 8.6667, c = 3.3333, aTop = Math.atan2(8, c);
    for (let i = 1; i <= 10; i++) { const a = PI + (aTop - PI) * i / 10; pts.push([-c + R * Math.cos(a), 12 + R * Math.sin(a)]); }
    for (let i = 1; i <= 10; i++) { const a = (PI - aTop) + (0 - (PI - aTop)) * i / 10; pts.push([c + R * Math.cos(a), 12 + R * Math.sin(a)]); }
    pts.push([12, DECK], [22, DECK], [22, 28], [-22, 28]);
    const sh = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
    const tg = new THREE.ExtrudeGeometry(sh, { depth: 18, bevelEnabled: false });
    tg.rotateY(PI / 2); tg.translate(cx - 9, 0, 0);
    const [archIn, outer] = splitTris(tg, (cn) => Math.abs(cn.z) < 12.05 && cn.y < 21 && Math.abs(cn.x - cx) < 8.9);
    k.add('tbStone', outer, S); k.add('stone', archIn, { su: 4, sv: 4 });
    // arch moulding (archivolt) on both road faces
    for (const fx of [-1, 1]) {
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], q = pts[i + 1];
        if (!q || Math.abs(p[0]) > 12.01 || Math.abs(q[0]) > 12.01 || (p[1] < 11.9 && q[1] < 11.9)) continue;
        const gb = beam([p[0], p[1]], [q[0], q[1]], 0.8, 0.5, 0); gb.rotateY(PI / 2);
        gb.translate(cx + fx * 9.1, 0, 0); k.add('stone', gb, { su: 4, sv: 4 });
      }
    }
    // upper tower body
    k.add('tbStone', boxMM(cx - 8.5, 28, -21, cx + 8.5, 52, 21), S);
    k.add('stone', boxMM(cx - 9.3, 27.4, -22.3, cx + 9.3, 28.4, 22.3), { su: 4, sv: 4 });
    k.add('stone', boxMM(cx - 9.2, 51.6, -21.8, cx + 9.2, 53.2, 21.8), { su: 4, sv: 4 });
    k.add('stone', boxMM(cx - 9.6, 41, -22.6, cx + 9.6, 42, 22.6), { su: 4, sv: 4 });
    // roofs
    k.add('slate', pyramid(8.6, 21.2, 6.5, cx, 53.2, 0), { su: 5, sv: 3 });
    k.add('tbStone', boxMM(cx - 3.8, 53.2, -3.8, cx + 3.8, 59.5, 3.8), S);
    k.add('slate', pyramid(4.2, 4.2, 6.5, cx, 59.5, 0), { su: 3, sv: 2 });
    k.add('gold', cyl(0.12, 0.25, 2.2, 6, cx, 66, 0));
    k.add('gold', sph(0.4, cx, 67.6, 0, 8, 6));
    // dormers on the long roof slopes
    for (const dz of [-14, -8, 8, 14]) for (const fx of [-1, 1]) {
      k.add('tbStone', boxMM(cx + fx * 6.2 - 1.2, 53.2, dz - 1.2, cx + fx * 6.2 + 1.2, 56, dz + 1.2), S);
      k.add('slate', pyramid(1.4, 1.4, 1.8, cx + fx * 6.2, 56, dz), { su: 3, sv: 2 });
    }
    // corner turrets with spires
    for (const tx of [-8.5, 8.5]) for (const tz of [-21, 21]) {
      const x = cx + tx;
      k.add('tbStone', xf(new THREE.CylinderGeometry(2.6, 2.8, 56.5 - DECK, 8), x, (56.5 + DECK) / 2, tz, PI / 8), S);
      k.add('stone', cyl(3.0, 2.8, 1.0, 8, x, 56.3, tz, PI / 8), { su: 4, sv: 4 });
      k.add('slate', cyl(0.05, 3.0, 7.5, 8, x, 57.3, tz, PI / 8), { su: 3, sv: 2 });
      k.add('gold', cyl(0.06, 0.15, 1.6, 4, x, 64.6, tz));
    }
    // pinnacles mid-face on the river faces
    for (const tz of [-21.2, 21.2]) {
      k.add('stone', cyl(0.05, 1.2, 4, 4, cx, 53, tz, PI / 4), { su: 4, sv: 4 });
    }
    // abutment pier + small shore towers
    const ax = 120 * sx;
    k.add('granite', boxMM(ax - 8, -12, -24, ax + 8, DECK, 24), { su: 5, sv: 5 });
    for (const sz of [-1, 1]) {
      const z = 16.8 * sz;
      k.add('tbStone', boxMM(ax - 4, DECK, z - 3.5, ax + 4, 13, z + 3.5), S);
      k.add('stone', boxMM(ax - 4.5, 12.6, z - 4.0, ax + 4.5, 13.6, z + 4.0), { su: 4, sv: 4 });
      k.add('slate', pyramid(4.3, 3.8, 5.5, ax, 13.6, z), { su: 3, sv: 2 });
      k.add('gold', cyl(0.06, 0.18, 1.5, 4, ax, 19.1, z));
      for (const tx of [-4, 4]) for (const tz of [-3.5, 3.5]) {
        k.add('stone', cyl(0.8, 0.8, 14.6 - DECK, 8, ax + tx, DECK, z + tz), { su: 4, sv: 4 });
        k.add('slate', cyl(0.02, 0.9, 2.6, 8, ax + tx, 14.6, z + tz), { su: 3, sv: 2 });
      }
    }
    // suspension chains of the side spans (curved lattice girders, blue + white)
    const P0 = [47.6, 40], C = [90, -14], P2 = [116, 12];
    const N = 26, top = [], bot = [];
    for (let i = 0; i <= N; i++) {
      const t = i / N, u = 1 - t;
      const x = u * u * P0[0] + 2 * u * t * C[0] + t * t * P2[0];
      const y = u * u * P0[1] + 2 * u * t * C[1] + t * t * P2[1];
      const d = 3.4 * (1 - t) + 1.2 * t;
      top.push([x * sx, y]); bot.push([x * sx, Math.max(1.6, y - d)]);
    }
    for (const sz of [-1, 1]) {
      const z = 13.2 * sz;
      for (let i = 0; i < N; i++) {
        k.add('blue', beam(top[i], top[i + 1], 0.8, 0.9, z));
        k.add('blue', beam(bot[i], bot[i + 1], 0.6, 0.9, z));
      }
      // lattice web between the chords
      const pos = [], uv = [];
      for (let i = 0; i < N; i++) {
        const a0 = [top[i][0], top[i][1], z], a1 = [top[i + 1][0], top[i + 1][1], z], b0 = [bot[i][0], bot[i][1], z], b1 = [bot[i + 1][0], bot[i + 1][1], z];
        pos.push(...b0, ...b1, ...a0, ...a0, ...b1, ...a1);
        const u0 = Math.abs(top[i][0]) / 6, u1 = Math.abs(top[i + 1][0]) / 6;
        uv.push(u0, 0, u1, 0, u0, 1, u0, 1, u1, 0, u1, 1);
      }
      const wg = new THREE.BufferGeometry();
      wg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      wg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); wg.computeVertexNormals();
      k.add('lattice', wg);
      // hangers down to the deck girder
      for (let i = 2; i < N; i += 2) {
        if (bot[i][1] < 2.2) continue;
        k.add('white', boxMM(bot[i][0] - 0.15, 1.2, z - 0.15, bot[i][0] + 0.15, bot[i][1], z + 0.15));
      }
    }
  }
  // high-level walkways (lattice girders) at ~44 m
  for (const sz of [-1, 1]) {
    const z = 17 * sz;
    k.add('blue', boxMM(-29.6, 40.6, z - 2.6, 29.6, 41.3, z + 2.6));
    k.add('blue', boxMM(-29.6, 47.0, z - 2.6, 29.6, 47.6, z + 2.6));
    for (const fz of [-2.5, 2.5]) {
      const pg = new THREE.PlaneGeometry(59.2, 6.2); scaleUV(pg, 59.2 / 12, 1);
      k.add('lattice', xf(pg, 0, 44.1, z + fz));
      k.add('white', boxMM(-29.6, 47.4, z + fz - 0.3, 29.6, 47.9, z + fz + 0.3));
    }
    // short struts under walkway at tower faces
    for (const sx of [-1, 1]) k.add('blue', beam([sx * 29.6, 36], [sx * 25, 40.8], 0.6, 0.8, z));
  }
  // deck-level railings / bascule side girders (outside |z| 11.5)
  for (const sz of [-1, 1]) {
    k.add('blue', boxMM(-116, 0, sz * 11.75 - 0.18, 116, 1.15, sz * 11.75 + 0.18));
    k.add('white', boxMM(-116, 1.15, sz * 11.75 - 0.2, 116, 1.28, sz * 11.75 + 0.2));
    // central bascule outer girder face (slightly thicker, with white trim)
    k.add('blue', boxMM(-29, -2.6, sz * 11.95 - 0.15, 29, 1.0, sz * 11.95 + 0.15));
  }
  // deck underside + longitudinal girders
  k.add('iron', boxMM(-125, -2.5, -12, 125, DECK, 12));
  for (const sz of [-1, 1]) k.add('blue', boxMM(-125, -3.3, sz * 11.7 - 0.3, 125, DECK, sz * 11.7 + 0.3));
  for (let x = -120; x <= 120; x += 8) k.add('iron', boxMM(x - 0.3, -3.1, -11.4, x + 0.3, -2.5, 11.4));
  // bascule split line hint
  k.add('dark', boxMM(-0.08, -2.6, -11.5, 0.08, DECK, 11.5));
  return k.build(grp);
}

// ====================================================================== 2. TOWER OF LONDON
export function createTowerOfLondon() {
  const k = new Kit(); const grp = newGroup('TowerOfLondon');
  const H = 60, WT = 3, WH = 10;
  // inner ward lawn + gravel
  k.add('grass', boxMM(-H + WT, 0, -H + WT, H - WT, 0.03, H - WT), { su: 8, sv: 8 });
  k.add('gravel', boxMM(-24, 0, -22, 24, 0.05, 22), { su: 6, sv: 6 });
  // moat (grass strip) and outer retaining wall
  const M0 = H + 1.5, M1 = H + 13;
  k.add('gravel', boxMM(-M0, 0, -M0, M0, 0.025, M0), { su: 6, sv: 6 });
  for (const s of [-1, 1]) {
    k.add('grass', boxMM(-M1, 0, s > 0 ? M0 : -M1, M1, 0.04, s > 0 ? M1 : -M0), { su: 8, sv: 8 });
    k.add('grass', boxMM(s > 0 ? M0 : -M1, 0, -M0, s > 0 ? M1 : -M0, 0.04, M0), { su: 8, sv: 8 });
    k.add('ragstone', boxMM(-M1 - 1, 0, s * (M1 + 0.5) - 0.5, M1 + 1, 1.2, s * (M1 + 0.5) + 0.5), { su: 5, sv: 5 });
    k.add('ragstone', boxMM(s * (M1 + 0.5) - 0.5, 0, -M1 - 1, s * (M1 + 0.5) + 0.5, 1.2, M1 + 1), { su: 5, sv: 5 });
  }
  // curtain walls with crenellations
  const W = { su: 5, sv: 5 };
  const walls = [[-H, -H, H, -H], [H, -H, H, H], [H, H, -H, H], [-H, H, -H, -H]];
  for (const s of [-1, 1]) {
    k.add('ragstone', boxMM(-H, 0, s > 0 ? H - WT : -H, H, WH, s > 0 ? H : -H + WT), W);
    k.add('ragstone', boxMM(s > 0 ? H - WT : -H, 0, -H, s > 0 ? H : -H + WT, WH, H), W);
  }
  for (const [x0, z0, x1, z1] of walls) {
    const dx = Math.sign(x1 - x0), dz = Math.sign(z1 - z0);
    // offset merlons to the outer edge of the wall
    const ox = dz !== 0 ? Math.sign(x0) * 0.4 : 0, oz = dx !== 0 ? Math.sign(z0) * 0.4 : 0;
    merlons(k, 'ragstone', x0 + ox + dx * 7, z0 + oz + dz * 7, x1 + ox - dx * 7, z1 + oz - dz * 7, WH);
  }
  // corner towers and wall towers
  const towers = [];
  for (const x of [-H, H]) for (const z of [-H, H]) towers.push([x, z, 7.5, 15]);
  for (const t of [-22, 22]) { towers.push([t, -H, 4.8, 13], [t, H, 4.8, 13], [-H, t, 4.8, 13], [H, t, 4.8, 13]); }
  // west gatehouse: twin towers
  towers.push([-H - 1, -6, 4.2, 14], [-H - 1, 6, 4.2, 14]);
  for (const [x, z, r, h] of towers) {
    k.add('ragstone', cyl(r, r + 0.3, h, 16, x, 0, z), W);
    k.add('ragstone', cyl(r + 0.25, r + 0.25, 0.5, 16, x, h - 0.5, z), W);
    merlonRing(k, 'ragstone', x, z, r - 0.1, h, Math.round(r * 2.2));
    k.add('lead', cyl(r - 0.6, r - 0.6, 0.2, 16, x, h - 0.6, z));
  }
  k.add('dark', boxMM(-H - 0.2, 0, -2.2, -H + WT + 0.2, 5, 2.2)); // gate opening
  // Waterloo Barracks (gothic-revival range on the north side)
  k.add('tbStone', boxMM(-42, 0, -50, 18, 14, -36), { su: 6, sv: 9 });
  k.add('slate', boxMM(-41.5, 14, -49.5, 17.5, 14.6, -36.5), { su: 5, sv: 5 });
  merlons(k, 'stone', -42, -36, 18, -36, 14, 1.0, 1.4, 2.8, 0.6);
  // smaller Tudor-ish houses along the south-west
  k.add('stone', boxMM(-48, 0, 30, -20, 9, 42), { su: 4, sv: 4 });
  k.add('slate', gable(28, 12.6, 5, -34, 9, 36, true), { su: 4, sv: 3 });

  // ---- White Tower (centre, slightly south of centre like the real keep)
  const cx = 0, cz = 4;
  const hx = 18, hz = 16, h = 27;
  k.add('whiteTower', boxMM(cx - hx, 0, cz - hz, cx + hx, h, cz + hz), { su: 9, sv: 27, u0: 0 });
  // forebuilding stair on the south side
  k.add('whiteTower', boxMM(cx - 12, 0, cz + hz, cx - 4, 7, cz + hz + 5), { su: 9, sv: 27 });
  // battlements
  merlons(k, 'whiteTower', cx - hx + 3, cz + hz - 0.4, cx + hx - 3, cz + hz - 0.4, h, 1.2, 1.4, 2.6, 0.8);
  merlons(k, 'whiteTower', cx - hx + 3, cz - hz + 0.4, cx + hx - 3, cz - hz + 0.4, h, 1.2, 1.4, 2.6, 0.8);
  merlons(k, 'whiteTower', cx - hx + 0.4, cz - hz + 3, cx - hx + 0.4, cz + hz - 3, h, 1.2, 1.4, 2.6, 0.8);
  merlons(k, 'whiteTower', cx + hx - 0.4, cz - hz + 3, cx + hx - 0.4, cz + hz - 3, h, 1.2, 1.4, 2.6, 0.8);
  k.add('lead', boxMM(cx - hx + 0.8, h, cz - hz + 0.8, cx + hx - 0.8, h + 0.25, cz + hz - 0.8));
  k.add('lead', gable(hx * 2 - 4, 12, 2.2, cx, h, cz - 6, true)); k.add('lead', gable(hx * 2 - 4, 12, 2.2, cx, h, cz + 6, true));
  const onion = [[0, 0], [2.7, 0], [2.9, 0.5], [3.2, 1.6], [3.0, 2.6], [2.3, 3.5], [1.3, 4.3], [0.6, 5.0], [0.35, 5.6], [0.3, 6.1], [0, 6.2]];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (const [sx, sz] of corners) {
    const x = cx + sx * (hx - 0.5), z = cz + sz * (hz - 0.5);
    const round = sx > 0 && sz < 0; // north-east turret is round
    const th = 32;
    if (round) {
      k.add('whiteTower', cyl(4.4, 4.4, th, 16, x + 0.8, 0, z - 0.8), { su: 9, sv: 27 });
      merlonRing(k, 'whiteTower', x + 0.8, z - 0.8, 4.2, th, 10, 1.0, 1.3, 0.6);
    } else {
      k.add('whiteTower', boxMM(x - 3.3, 0, z - 3.3, x + 3.3, th, z + 3.3), { su: 9, sv: 27 });
      merlons(k, 'whiteTower', x - 3.1, z + sz * 3.0, x + 3.1, z + sz * 3.0, th, 1.0, 1.2, 2.1, 0.6);
      merlons(k, 'whiteTower', x + sx * 3.0, z - 3.1, x + sx * 3.0, z + 3.1, th, 1.0, 1.2, 2.1, 0.6);
    }
    const ux = round ? x + 0.8 : x, uz = round ? z - 0.8 : z;
    k.add('lead', cyl(2.6, 2.6, 1.2, 12, ux, th, uz));
    k.add('lead', lathe(onion, 12, ux, th + 1.2, uz));
    // weather vane
    k.add('gold', cyl(0.07, 0.07, 3.2, 4, ux, th + 7.2, uz));
    k.add('gold', sph(0.3, ux, th + 8.6, uz, 6, 4));
    k.add('gold', boxMM(ux, th + 9.2, uz - 0.04, ux + 1.4, th + 9.9, uz + 0.04));
    k.add('gold', boxMM(ux - 0.9, th + 8.0, uz - 0.03, ux + 0.9, th + 8.08, uz + 0.03));
  }
  return k.build(grp);
}

// ====================================================================== 3. ST PAUL'S
export function createStPauls() {
  const k = new Kit(); const grp = newGroup('StPauls');
  const SP = { su: 6, sv: 26 }, ST = { su: 4, sv: 4 };
  const WH = 26, DZ = -10; // wall height, dome centre z
  // nave + choir (long axis Z), transepts (X)
  k.add('stPauls', boxMM(-16, 0, -68, 16, WH, 60), SP);
  k.add('stPauls', boxMM(-32, 0, DZ - 14, 32, WH, DZ + 14), SP);
  // apse
  k.add('stPauls', xf(new THREE.CylinderGeometry(14, 14, 22, 20, 1, false, PI / 2, PI), 0, 11, -68), { su: 6, sv: 22 });
  k.add('lead', xf(new THREE.SphereGeometry(14, 20, 6, PI / 2, PI, 0, PI / 2).scale(1, 0.4, 1), 0, 22, -68));
  // roofs (lead, behind balustrades)
  k.add('lead', boxMM(-15.5, WH - 0.5, -67.5, 15.5, WH + 0.2, 59.5));
  k.add('lead', gable(127, 22, 6, 0, WH + 0.2, -4), { su: 4, sv: 4 });
  k.add('lead', gable(63, 22, 6, 0, WH + 0.2, DZ, true), { su: 4, sv: 4 });
  // balustrades along wall tops
  const bal = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const pg = new THREE.PlaneGeometry(len, 1.5); scaleUV(pg, len / 6, 1);
    k.add('balustrade', xf(pg, (x0 + x1) / 2, WH + 0.75, (z0 + z1) / 2, Math.atan2(-(z1 - z0), x1 - x0)));
  };
  bal(-16, 60, -16, DZ + 14); bal(16, 60, 16, DZ + 14); bal(-16, DZ - 14, -16, -68); bal(16, DZ - 14, 16, -68);
  bal(-32, DZ + 14, -16, DZ + 14); bal(16, DZ + 14, 32, DZ + 14); bal(-32, DZ - 14, -16, DZ - 14); bal(16, DZ - 14, 32, DZ - 14);
  bal(-32, DZ - 14, -32, DZ + 14); bal(32, DZ - 14, 32, DZ + 14);
  k.add('stone', boxMM(-16.4, WH - 0.6, -68.4, 16.4, WH, 60.4), ST);
  k.add('stone', boxMM(-32.4, WH - 0.6, DZ - 14.4, 32.4, WH, DZ + 14.4), ST);
  // transept end semicircular porticos
  for (const s of [-1, 1]) {
    const x = s * 32;
    for (let i = 0; i <= 6; i++) {
      const a = -PI / 2 + PI * i / 6;
      k.add('stone', cyl(0.6, 0.65, 13, 8, x + s * Math.cos(a) * 6.5, 1.2, DZ + Math.sin(a) * 6.5), ST);
    }
    k.add('stone', xf(new THREE.CylinderGeometry(7.3, 7.3, 1.6, 16, 1, false, s > 0 ? 0 : PI, PI), x, 15, DZ), ST);
    k.add('lead', xf(new THREE.SphereGeometry(7.3, 16, 5, s > 0 ? 0 : PI, PI, 0, PI / 2).scale(1, 0.5, 1), x, 15.8, DZ));
    k.add('stone', xf(new THREE.CylinderGeometry(7.4, 7.6, 1.2, 16, 1, false, s > 0 ? 0 : PI, PI), x, 0.6, DZ), ST);
  }
  // ---- dome
  k.add('stPauls', boxMM(-17, WH, DZ - 17, 17, 31, DZ + 17), { su: 6, sv: 26, v0: 10 });
  k.add('stPauls', cyl(15.2, 15.2, 16, 32, 0, 31, DZ), { su: 4.5, sv: 18, v0: 18 });
  k.add('stone', cyl(18.2, 18.4, 1.4, 32, 0, 31, DZ), ST);
  for (let i = 0; i < 24; i++) {
    const a = i / 24 * 2 * PI;
    k.add('stone', cyl(0.62, 0.7, 12.4, 8, Math.sin(a) * 17.2, 32.4, DZ + Math.cos(a) * 17.2), ST);
  }
  k.add('stone', cyl(18.3, 18.3, 1.8, 32, 0, 44.8, DZ), ST);
  const balRing = new THREE.CylinderGeometry(17.9, 17.9, 1.3, 32, 1, true); scaleUV(balRing, 18, 1);
  k.add('balustrade', xf(balRing, 0, 47.25, DZ));
  k.add('stPauls', cyl(14.6, 14.8, 9, 32, 0, 46.6, DZ), { su: 4, sv: 14, v0: 42 });
  k.add('stone', cyl(15.6, 15.6, 0.9, 32, 0, 55.4, DZ), ST);
  const prof = []; const DR = 15.4, DH = 28, Y0 = 56.3;
  for (let i = 0; i <= 12; i++) { const a = Math.acos(3.2 / DR) * i / 12; prof.push([DR * Math.cos(a), Y0 + DH * Math.sin(a)]); }
  const dg = lathe(prof, 32, 0, 0, DZ);
  k.add('dome', dg);
  const yTop = prof[prof.length - 1][1];
  // lantern
  k.add('stone', cyl(3.6, 3.6, 1.4, 16, 0, yTop - 0.4, DZ), ST);
  k.add('stone', cyl(2.3, 2.5, 9, 12, 0, yTop + 1, DZ), ST);
  for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; k.add('stone', cyl(0.3, 0.3, 7.5, 6, Math.sin(a) * 3.1, yTop + 1, DZ + Math.cos(a) * 3.1), ST); }
  k.add('stone', cyl(3.4, 3.4, 1.0, 16, 0, yTop + 8.5, DZ), ST);
  k.add('lead', lathe([[3.0, 0], [2.6, 1.6], [1.6, 2.8], [0.6, 3.4], [0.4, 4.6], [0.6, 5.0], [0, 5.1]], 12, 0, yTop + 9.5, DZ));
  const yb = yTop + 9.5 + 5.1;
  k.add('gold', sph(1.25, 0, yb + 1.1, DZ, 12, 8));
  k.add('gold', boxMM(-0.22, yb + 2.2, DZ - 0.22, 0.22, 111, DZ + 0.22));
  k.add('gold', boxMM(-1.4, 108, DZ - 0.2, 1.4, 108.5, DZ + 0.2));
  // ---- west front (+Z)
  k.add('stPauls', boxMM(-27, 0, 58, 27, WH, 66), SP);
  k.add('stone', boxMM(-27.4, WH - 0.6, 57.6, 27.4, WH, 66.4), ST);
  bal(-27, 66.2, -13.5, 66.2); bal(13.5, 66.2, 27, 66.2);
  // steps
  for (let i = 0; i < 4; i++) k.add('stone', boxMM(-17 - i * 0.6, 0, 66, 17 + i * 0.6, 2 - i * 0.5, 75 + (4 - i) * 1.25), ST);
  // two-tier portico
  for (let i = 0; i < 12; i++) {
    const x = -11.5 + (Math.floor(i / 2) * 4.6) + (i % 2) * 1.4 - 0.7 + 0.7;
    k.add('stone', cyl(0.65, 0.72, 11.6, 10, x - 0.0, 2, 73.5), ST);
  }
  k.add('stone', boxMM(-13.5, 13.6, 66, 13.5, 16, 75), ST);
  k.add('stPauls', boxMM(-11.5, 16, 66, 11.5, 26, 69), { su: 6, sv: 26, v0: 0 });
  for (let i = 0; i < 8; i++) {
    const x = -10.2 + Math.floor(i / 2) * 6.8 / 1 + (i % 2) * 1.2 - 0.0;
    k.add('stone', cyl(0.55, 0.6, 9.6, 10, x * 0.94, 16, 72.5), ST);
  }
  k.add('stone', boxMM(-11.8, 25.6, 66, 11.8, 27.4, 74), ST);
  const ped = new THREE.Shape([new THREE.Vector2(-12.2, 0), new THREE.Vector2(12.2, 0), new THREE.Vector2(0, 6.4)]);
  k.add('stone', xf(new THREE.ExtrudeGeometry(ped, { depth: 8.2, bevelEnabled: false }), 0, 27.4, 66), ST);
  k.add('stone', cyl(0.4, 0.5, 2.2, 6, 0, 33.8, 73.6), ST); // statue on pediment
  // baroque west towers
  for (const s of [-1, 1]) {
    const x = s * 21.5, z = 67;
    k.add('stPauls', boxMM(x - 5.5, WH, z - 5.5, x + 5.5, 35, z + 5.5), { su: 5.5, sv: 26, v0: 10 });
    k.add('stone', boxMM(x - 5.9, 34.6, z - 5.9, x + 5.9, 35.6, z + 5.9), ST);
    const cg = new THREE.CircleGeometry(2.3, 24); k.add('clock', xf(cg, x, 30.6, z + 5.56));
    k.add('stone', cyl(3.6, 3.6, 9.5, 16, x, 35.6, z), ST);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI + PI / 8; k.add('stone', cyl(0.38, 0.4, 8, 8, x + Math.sin(a) * 4.6, 35.6, z + Math.cos(a) * 4.6), ST); }
    k.add('stone', cyl(5.0, 5.0, 1.2, 16, x, 43.6, z), ST);
    k.add('stone', cyl(2.8, 3.0, 4.5, 12, x, 44.8, z), ST);
    k.add('stone', lathe([[3.4, 0], [3.4, 0.6], [2.6, 0.9], [2.9, 2.6], [2.0, 4.4], [1.0, 5.4], [0.55, 6.0], [0.5, 6.6], [0, 6.8]], 12, x, 49.3, z));
    k.add('gold', lathe([[0, 0], [0.55, 0.3], [0.6, 1.0], [0.3, 1.8], [0, 2.2]], 8, x, 56.1, z));
  }
  return k.build(grp);
}

// ====================================================================== 4. THE SHARD
export function createShard() {
  const grp = newGroup('Shard');
  const B = 27.5;
  const heights = [304, 288, 309.6, 294, 300, 284, 297, 291];
  const pos = [], uv = [];
  const push = (a, b, c, ua, ub, uc) => { pos.push(...a, ...b, ...c); uv.push(...ua, ...ub, ...uc); };
  for (let s = 0; s < 4; s++) {
    const phi = s * PI / 2;
    const n = [Math.sin(phi), 0, Math.cos(phi)], t = [Math.cos(phi), 0, -Math.sin(phi)];
    for (let h = 0; h < 2; h++) {
      const H = heights[s * 2 + h];
      const d0 = h === 0 ? B : B - 1.6, d1 = h === 0 ? 3.3 : 2.8;
      const t0b = h === 0 ? -B + 1.4 : 0.3, t1b = h === 0 ? -0.3 : B - 3.0;
      const t0t = h === 0 ? -2.4 : 0.5, t1t = h === 0 ? -0.6 : 2.2;
      const P = (tt, d, y) => [t[0] * tt + n[0] * d, y, t[2] * tt + n[2] * d];
      const rows = 14, th = 0.7;
      const nPan = (t1b - t0b) / 12;
      for (let r = 0; r < rows; r++) {
        const f0 = r / rows, f1 = (r + 1) / rows;
        const y0 = H * f0, y1 = H * f1;
        const L0 = t0b + (t0t - t0b) * f0, R0 = t1b + (t1t - t1b) * f0, D0 = d0 + (d1 - d0) * f0;
        const L1 = t0b + (t0t - t0b) * f1, R1 = t1b + (t1t - t1b) * f1, D1 = d0 + (d1 - d0) * f1;
        const v0 = y0 / 16.8, v1 = y1 / 16.8;
        const ou0 = 0, ou1 = nPan * Math.max(0.15, (R1 - L1) / (t1b - t0b));
        const oub = nPan * Math.max(0.15, (R0 - L0) / (t1b - t0b));
        // outer face
        const a = P(L0, D0, y0), b = P(R0, D0, y0), c = P(R1, D1, y1), d = P(L1, D1, y1);
        push(a, b, c, [0, v0], [oub, v0], [ou1, v1]); push(a, c, d, [0, v0], [ou1, v1], [ou0, v1]);
        // inner face
        const ai = P(L0, D0 - th, y0), bi = P(R0, D0 - th, y0), ci = P(R1, D1 - th, y1), di = P(L1, D1 - th, y1);
        push(ai, ci, bi, [0, v0], [ou1, v1], [oub, v0]); push(ai, di, ci, [0, v0], [ou0, v1], [ou1, v1]);
        // side edges
        push(a, d, ai, [0, 0], [0, 0], [0, 0]); push(ai, d, di, [0, 0], [0, 0], [0, 0]);
        push(b, bi, c, [0, 0], [0, 0], [0, 0]); push(bi, ci, c, [0, 0], [0, 0], [0, 0]);
        if (r === rows - 1) { push(d, c, di, [0, 0], [0, 0], [0, 0]); push(di, c, ci, [0, 0], [0, 0], [0, 0]); }
      }
    }
  }
  const fg = new THREE.BufferGeometry();
  fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  fg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  fg.computeVertexNormals();
  grp.add(new THREE.Mesh(fg, mat('shardGlass')));
  // dark inner core visible through the gaps between facets; stops below the open crown
  const core = new THREE.CylinderGeometry(2.6 * Math.SQRT2, 24.6 * Math.SQRT2, 262, 4, 8, false);
  core.rotateY(PI / 4); core.translate(0, 131, 0);
  scaleUV(core, 9, 262 / 16.8);
  grp.add(new THREE.Mesh(core, mat('shardCore')));
  grp.children.forEach(m => { m.matrixAutoUpdate = false; m.updateMatrix(); });
  return grp;
}

// ====================================================================== 5. PICCADILLY CIRCUS
const ADS = [
  (g, x, y, w, h) => { // TEA TIME
    g.fillStyle = '#ffb6c9'; g.fillRect(x, y, w, h);
    for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#ff9ab3' : '#ffc9d6'; g.fillRect(x + i * w / 8, y, w / 8, h); }
    const cx = x + w * 0.3, cy = y + h * 0.62;
    g.fillStyle = '#ffffff'; g.beginPath(); g.ellipse(cx, cy + 70, 130, 22, 0, 0, 2 * PI); g.fill();
    g.beginPath(); g.moveTo(cx - 90, cy - 60); g.lineTo(cx + 90, cy - 60); g.quadraticCurveTo(cx + 85, cy + 60, cx, cy + 62); g.quadraticCurveTo(cx - 85, cy + 60, cx - 90, cy - 60); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 16; g.beginPath(); g.arc(cx + 95, cy - 10, 32, -PI / 2, PI / 2); g.stroke();
    g.fillStyle = '#7b4a26'; g.beginPath(); g.ellipse(cx, cy - 58, 86, 14, 0, 0, 2 * PI); g.fill();
    g.strokeStyle = '#ffffffcc'; g.lineWidth = 8;
    for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(cx + i * 35, cy - 85); g.bezierCurveTo(cx + i * 35 + 25, cy - 120, cx + i * 35 - 25, cy - 150, cx + i * 35, cy - 190); g.stroke(); }
    g.fillStyle = '#5a1030'; g.font = `bold ${h * 0.24 | 0}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('TEA', x + w * 0.74, y + h * 0.36); g.fillText('TIME', x + w * 0.74, y + h * 0.66);
  },
  (g, x, y, w, h) => { // WEST END MUSICAL
    g.fillStyle = '#12051f'; g.fillRect(x, y, w, h);
    const gr = g.createRadialGradient(x + w / 2, y + h * 0.2, 10, x + w / 2, y + h * 0.5, w * 0.5);
    gr.addColorStop(0, '#fff1b0'); gr.addColorStop(0.35, '#d0306088'); gr.addColorStop(1, '#12051f00');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    for (let i = 0; i < 6; i++) { g.fillStyle = i % 2 ? '#8e0f1f' : '#b3142a'; g.fillRect(x + i * w * 0.03, y, w * 0.03, h); g.fillRect(x + w - (i + 1) * w * 0.03, y, w * 0.03, h); }
    g.fillStyle = '#ffd34a';
    for (let i = 0; i < 14; i++) { const sx = x + w * (0.2 + 0.6 * ((i * 37) % 14) / 14), sy = y + h * (0.1 + 0.15 * (i % 3)); star(g, sx, sy, 10 + (i % 3) * 5); }
    g.font = `bold ${h * 0.17 | 0}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('WEST END', x + w / 2, y + h * 0.5);
    g.fillStyle = '#ffffff'; g.font = `italic bold ${h * 0.14 | 0}px serif`; g.fillText('THE MUSICAL', x + w / 2, y + h * 0.72);
    g.font = `${h * 0.07 | 0}px sans-serif`; g.fillStyle = '#ffd34a'; g.fillText('★★★★★  NOW PLAYING', x + w / 2, y + h * 0.88);
  },
  (g, x, y, w, h) => { // SUPER COLA
    const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#e0141e'); gr.addColorStop(1, '#8a0610');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = '#ffffff33'; for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(x + ((i * 97) % w), y + ((i * 53) % h), 4 + (i % 5) * 3, 0, 2 * PI); g.fill(); }
    const bx = x + w * 0.2, by = y + h * 0.15;
    g.fillStyle = '#2a0a06'; g.beginPath(); g.moveTo(bx - 18, by); g.lineTo(bx + 18, by); g.lineTo(bx + 22, by + 60); g.quadraticCurveTo(bx + 55, by + 110, bx + 45, by + 300); g.lineTo(bx - 45, by + 300); g.quadraticCurveTo(bx - 55, by + 110, bx - 22, by + 60); g.closePath(); g.fill();
    g.fillStyle = '#ffffff'; g.fillRect(bx - 48, by + 170, 96, 50);
    g.fillStyle = '#e0141e'; g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('SUPER', bx, by + 195);
    g.fillStyle = '#ffffff'; g.font = `italic bold ${h * 0.22 | 0}px sans-serif`;
    g.fillText('SUPER', x + w * 0.64, y + h * 0.35); g.fillText('COLA', x + w * 0.64, y + h * 0.62);
    g.font = `${h * 0.07 | 0}px sans-serif`; g.fillText('ICE COLD FIZZ', x + w * 0.64, y + h * 0.84);
  },
  (g, x, y, w, h) => { // LONDON FASHION
    const gr = g.createLinearGradient(x, y, x + w, y + h); gr.addColorStop(0, '#2b0a3d'); gr.addColorStop(1, '#d0148a');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    const fx = x + w * 0.22, fy = y + h * 0.1;
    g.fillStyle = '#111';
    g.beginPath(); g.arc(fx, fy + 30, 26, 0, 2 * PI); g.fill();
    g.beginPath(); g.moveTo(fx - 22, fy + 62); g.lineTo(fx + 22, fy + 62); g.lineTo(fx + 70, fy + 330); g.lineTo(fx - 70, fy + 330); g.closePath(); g.fill();
    g.fillStyle = '#ffd400'; g.fillRect(fx - 60, fy + 120, 120, 14);
    g.fillStyle = '#ffffff'; g.font = `bold ${h * 0.15 | 0}px serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('LONDON', x + w * 0.62, y + h * 0.38); g.fillText('FASHION', x + w * 0.62, y + h * 0.58);
    g.font = `${h * 0.07 | 0}px sans-serif`; g.fillText('NEW SEASON • NEW YOU', x + w * 0.62, y + h * 0.8);
  },
  (g, x, y, w, h) => { // PIZZA PARTY
    g.fillStyle = '#ffcc1a'; g.fillRect(x, y, w, h);
    const cx = x + w * 0.5, cy = y + h * 0.42, R = Math.min(w, h) * 0.3;
    g.fillStyle = '#d98c2b'; g.beginPath(); g.arc(cx, cy, R, 0, 2 * PI); g.fill();
    g.fillStyle = '#f6d35a'; g.beginPath(); g.arc(cx, cy, R * 0.86, 0, 2 * PI); g.fill();
    g.fillStyle = '#c0281c'; for (let i = 0; i < 9; i++) { const a = i * 2.4, rr = R * (0.2 + 0.5 * ((i * 7) % 9) / 9); g.beginPath(); g.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, R * 0.11, 0, 2 * PI); g.fill(); }
    g.fillStyle = '#c0281c'; g.font = `bold ${h * 0.15 | 0}px sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('PIZZA PARTY', cx, y + h * 0.87);
  },
  (g, x, y, w, h) => { // SUNNY HOLIDAYS
    const gr = g.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, '#2fa8ff'); gr.addColorStop(0.65, '#9ee2ff'); gr.addColorStop(0.66, '#1576c2'); gr.addColorStop(1, '#0b4a86');
    g.fillStyle = gr; g.fillRect(x, y, w, h);
    g.fillStyle = '#ffe14a'; g.beginPath(); g.arc(x + w * 0.78, y + h * 0.3, h * 0.16, 0, 2 * PI); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 6;
    for (let i = 0; i < 3; i++) { g.beginPath(); for (let xx = 0; xx <= w; xx += 20) g.lineTo(x + xx, y + h * (0.74 + i * 0.08) + Math.sin(xx / 30) * 6); g.stroke(); }
    g.fillStyle = '#ffffff'; g.font = `bold ${h * 0.15 | 0}px sans-serif`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('SUNNY', x + w * 0.06, y + h * 0.25); g.fillText('HOLIDAYS', x + w * 0.06, y + h * 0.45);
  },
  (g, x, y, w, h) => { // SMART WATCH (generic tech)
    g.fillStyle = '#0d0f14'; g.fillRect(x, y, w, h);
    const cx = x + w * 0.5, cy = y + h * 0.45;
    g.fillStyle = '#3a3f4a'; g.fillRect(cx - 40, y, 80, h);
    g.fillStyle = '#1b1e25'; g.beginPath(); g.roundRect(cx - 90, cy - 100, 180, 200, 40); g.fill();
    g.strokeStyle = '#8af0ff'; g.lineWidth = 10; g.beginPath(); g.arc(cx, cy, 60, -PI / 2, PI * 0.9); g.stroke();
    g.fillStyle = '#ffffff'; g.font = 'bold 40px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('10:09', cx, cy);
    g.font = `bold ${h * 0.1 | 0}px sans-serif`; g.fillStyle = '#8af0ff'; g.fillText('TIME, UPGRADED', cx, y + h * 0.9);
  },
];
function star(g, x, y, r) {
  g.beginPath();
  for (let i = 0; i < 10; i++) { const a = -PI / 2 + i * PI / 5, rr = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}
let _adState = null;
function adScreen() {
  if (_adState) return _adState;
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512;
  const g = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const material = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex });
  const slots = [0.26, 0.2, 0.28, 0.26];
  const draw = (idx) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
    let x = 0;
    slots.forEach((f, i) => {
      const w = f * c.width;
      g.save(); g.beginPath(); g.rect(x + 3, 3, w - 6, c.height - 6); g.clip();
      ADS[(idx * 3 + i * 2) % ADS.length](g, x + 3, 3, w - 6, c.height - 6);
      g.restore(); x += w;
    });
    // LED pixel grid
    g.fillStyle = 'rgba(0,0,0,0.18)';
    for (let yy = 0; yy < c.height; yy += 4) g.fillRect(0, yy, c.width, 1);
    tex.needsUpdate = true;
  };
  draw(0);
  _adState = { tex, material, draw, idx: 0 };
  return _adState;
}
// plan outline of the corner block: arc centred (-25,-25) radius 25-inset, block to -60
function picOutline(inset, nArc = 20, closed = true) {
  const R = 25 - inset, e = -60 + inset;
  const pts = [[e, -inset], [-25, -inset]];
  for (let i = 1; i < nArc; i++) { const a = PI / 2 - (PI / 2) * i / nArc; pts.push([-25 + R * Math.cos(a), -25 + R * Math.sin(a)]); }
  pts.push([-inset, -25], [-inset, e]);
  if (closed) pts.push([e, e], [e, -inset]);
  return pts;
}
export function createPiccadillyCircusScreens() {
  const k = new Kit(); const grp = newGroup('PiccadillyCircus');
  const P0 = picOutline(0);
  k.add('shops', loft(P0, 0, P0, 5, 40, 5, 0));
  k.add('picFacade', loft(P0, 5, P0, 23.6, 5, 4.6, 5));
  const Pc = picOutline(-0.6);
  k.add('stone', loft(Pc, 23.4, Pc, 24.6, 4, 4));
  k.add('stone', loft(picOutline(-0.4), 4.8, picOutline(-0.4), 5.6, 4, 4));
  k.add('stone', cap(Pc, 24.6), { su: 4, sv: 4 });
  const Pr = picOutline(3.5);
  k.add('slate', loft(P0, 24.6, Pr, 28.5, 4, 3));
  k.add('slate', cap(Pr, 28.5), { su: 4, sv: 4 });
  // dormers along the curve
  for (let i = 0; i < 9; i++) {
    const a = PI / 2 - (PI / 2) * (i + 0.5) / 9, R = 23.2;
    const x = -25 + R * Math.cos(a), z = -25 + R * Math.sin(a);
    const ry = Math.atan2(Math.cos(a), Math.sin(a));
    k.add('picFacade', box(2.2, 2.4, 1.6, x, 24.6, z, ry), { su: 5, sv: 4.6, v0: 5.5 });
    k.add('slate', xf(new THREE.ConeGeometry(1.75, 1.2, 4, 1).rotateY(PI / 4).scale(1, 1, 0.75), x, 27.6, z, ry));
  }
  grp.userData.landmark = 'PiccadillyCircus';
  // the curved LED screen (upper floors y 6..22), +10 m on each straight
  const sp = [[-35, 0.45], [-25, 0.45]];
  const NA = 28;
  for (let i = 1; i < NA; i++) { const a = PI / 2 - (PI / 2) * i / NA; sp.push([-25 + 25.45 * Math.cos(a), -25 + 25.45 * Math.sin(a)]); }
  sp.push([0.45, -25], [0.45, -35]);
  const scr = adScreen();
  const sg = loft(sp, 6, sp, 22, 1, 16, 6, true);
  const screen = new THREE.Mesh(sg, scr.material); screen.name = 'screen';
  // frame
  const fp = sp;
  k.add('dark', loft(fp, 5.6, fp, 6, 4, 4));
  k.add('dark', loft(fp, 22, fp, 22.5, 4, 4));
  k.build(grp);
  grp.add(screen);
  grp.userData.update = (dt, t) => {
    const idx = Math.floor(t / 6);
    if (idx !== scr.idx) { scr.idx = idx; scr.draw(idx); }
  };
  return grp;
}

// ====================================================================== 6. EROS
export function createEros() {
  const k = new Kit(); const grp = newGroup('Eros');
  const oct = (r, h, y) => xf(new THREE.CylinderGeometry(r, r, h, 8), 0, y + h / 2, 0, PI / 8);
  k.add('granite', oct(4.9, 0.3, 0), { su: 2, sv: 2 });
  k.add('granite', oct(4.4, 0.3, 0.3), { su: 2, sv: 2 });
  k.add('granite', oct(3.9, 0.3, 0.6), { su: 2, sv: 2 });
  // octagonal bronze basin
  k.add('bronze', xf(new THREE.LatheGeometry([[3.0, 1.75], [3.05, 1.55], [3.2, 1.55], [3.45, 1.75], [3.5, 1.68], [3.3, 0.9]].reverse().map(p => new THREE.Vector2(...p)), 8), 0, 0, 0, PI / 8));
  k.add('water', xf(new THREE.CircleGeometry(3.1, 8), 0, 1.5, 0, PI / 8, -PI / 2));
  // fountain pedestal
  k.add('bronze', lathe([[0, 0.9], [1.5, 0.9], [1.6, 1.4], [1.05, 1.8], [0.8, 2.6], [0.7, 3.7], [1.9, 4.2], [2.2, 4.45], [1.9, 4.55], [0.85, 4.7],
    [0.6, 5.4], [0.55, 6.4], [1.1, 6.8], [1.25, 7.15], [0.7, 7.35], [0.45, 7.9], [0.75, 8.1], [0.75, 8.4], [0, 8.45]], 16));
  // fish/dolphin spouts around the basin
  for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; k.add('bronze', limb([Math.sin(a) * 1.0, 2.2, Math.cos(a) * 1.0], [Math.sin(a) * 1.7, 2.9, Math.cos(a) * 1.7], 0.18, 0.08, 5)); }
  // archer figure (aluminium), standing on left foot, right leg extended behind
  const s = 1.15, Y = 8.45;
  const P = (x, y, z) => [x * s, Y + y * s, z * s];
  const A = 'alu';
  k.add(A, sph(0.16 * s, ...P(0, 0.12, 0), 8, 6));
  k.add(A, limb(P(0, 0.05, 0.05), P(0.04, 0.55, 0), 0.07 * s, 0.1 * s));
  k.add(A, limb(P(0.04, 0.55, 0), P(0.07, 1.0, -0.02), 0.1 * s, 0.13 * s));
  k.add(A, limb(P(-0.07, 1.0, -0.02), P(-0.1, 1.15, -0.55), 0.13 * s, 0.1 * s));
  k.add(A, limb(P(-0.1, 1.15, -0.55), P(-0.12, 1.35, -1.05), 0.1 * s, 0.06 * s));
  k.add(A, limb(P(0, 0.98, -0.02), P(0, 1.62, 0.2), 0.17 * s, 0.15 * s, 8));
  k.add(A, sph(0.14 * s, ...P(0, 1.85, 0.3), 8, 6));
  k.add(A, limb(P(0.17, 1.55, 0.17), P(0.24, 1.7, 0.85), 0.05 * s, 0.04 * s));
  k.add(A, limb(P(-0.17, 1.55, 0.17), P(-0.05, 1.62, 0.5), 0.05 * s, 0.04 * s));
  // bow
  const bow = new THREE.TorusGeometry(0.62 * s, 0.03 * s, 4, 12, 2.1);
  bow.rotateZ(PI / 2 - 1.05); bow.rotateY(PI / 2); bow.translate(...P(0.24, 1.7, 0.6));
  k.add(A, bow);
  k.add(A, limb(P(0.24, 2.25, 0.85), P(0.24, 1.15, 0.85), 0.008, 0.008, 3));
  // wings
  const wing = new THREE.Shape([[0, 0], [0.35, 0.45], [0.8, 0.95], [1.35, 1.05], [1.1, 0.7], [1.2, 0.45], [0.9, 0.3], [0.85, 0.05], [0.45, -0.15]].map(p => new THREE.Vector2(p[0], p[1])));
  for (const sd of [-1, 1]) {
    const wg = new THREE.ExtrudeGeometry(wing, { depth: 0.04, bevelEnabled: false });
    wg.translate(0, 0, -0.02); wg.scale(0.8 * s, 0.8 * s, s); if (sd < 0) wg.rotateY(PI);
    wg.rotateY(sd * -0.55); wg.rotateX(-0.35); wg.translate(...P(sd * 0.06, 1.42, -0.12));
    k.add(A, wg);
  }
  return k.build(grp);
}

// ====================================================================== 7. WELLINGTON ARCH
function horse(rear = 0) { // local: faces +z, hooves at y=0; ~3.6 m long, ~3.3 m to the ears
  const gs = [];
  gs.push(xf(new THREE.CylinderGeometry(0.55, 0.5, 2.1, 8).rotateX(PI / 2).scale(0.85, 1.05, 1), 0, 1.95 + rear * 0.25, 0, 0, -rear * 0.2));
  gs.push(sph(0.56, 0, 2.0 + rear * 0.45, 0.95, 8, 6).scale(0.85, 1, 1));
  gs.push(sph(0.58, 0, 1.95, -0.95, 8, 6).scale(0.9, 1, 1));
  gs.push(limb([0, 2.2 + rear * 0.5, 1.1], [0, 3.05 + rear * 0.5, 1.7], 0.36, 0.24, 6));
  gs.push(limb([0, 3.15 + rear * 0.5, 1.68], [0, 2.75 + rear * 0.5, 2.3], 0.2, 0.14, 6));
  gs.push(box(0.1, 0.3, 0.1, -0.1, 3.15 + rear * 0.5, 1.6)); gs.push(box(0.1, 0.3, 0.1, 0.1, 3.15 + rear * 0.5, 1.6));
  gs.push(limb([0, 3.0 + rear * 0.5, 1.5], [0, 2.3 + rear * 0.5, 0.9], 0.08, 0.12, 4)); // mane
  for (const sx of [-0.25, 0.25]) {
    gs.push(limb([sx, 1.7, -0.95], [sx, 0.8, -1.15], 0.14, 0.11, 5));
    gs.push(limb([sx, 0.8, -1.15], [sx, 0, -0.95], 0.1, 0.08, 5));
    if (rear) {
      gs.push(limb([sx, 1.75 + rear * 0.4, 1.0], [sx, 1.8 + rear * 0.3, 1.75], 0.12, 0.1, 5));
      gs.push(limb([sx, 1.8 + rear * 0.3, 1.75], [sx, 1.1 + rear * 0.4, 1.95], 0.1, 0.08, 5));
    } else {
      const lift = sx > 0 ? 0.5 : 0;
      gs.push(limb([sx, 1.7, 0.95], [sx, 0.85 + lift * 0.7, 1.0 + lift * 0.5], 0.13, 0.1, 5));
      gs.push(limb([sx, 0.85 + lift * 0.7, 1.0 + lift * 0.5], [sx, lift, 1.0 + lift * 0.2], 0.1, 0.08, 5));
    }
  }
  gs.push(limb([0, 2.2, -1.4], [0, 1.0, -1.75], 0.14, 0.08, 4)); // tail
  return gs;
}
export function createWellingtonArch() {
  const k = new Kit(); const grp = newGroup('WellingtonArch');
  const ST = { su: 4, sv: 4 };
  // arch body (front elevation shape, extruded along Z)
  const pts = [[-10, 0], [-4.3, 0], [-4.3, 5.2]];
  for (let i = 1; i < 16; i++) { const a = PI - PI * i / 16; pts.push([4.3 * Math.cos(a), 5.2 + 4.3 * Math.sin(a)]); }
  pts.push([4.3, 5.2], [4.3, 0], [10, 0], [10, 11], [-10, 11]);
  const body = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(...p))), { depth: 10, bevelEnabled: false });
  body.translate(0, 0, -5);
  k.add('stone', body, { su: 4, sv: 4 });
  // archivolt + keystone + impost bands
  for (const fz of [-1, 1]) {
    for (let i = 0; i < 16; i++) {
      const a0 = PI - PI * i / 16, a1 = PI - PI * (i + 1) / 16;
      k.add('stoneDark', beam([4.6 * Math.cos(a0), 5.2 + 4.6 * Math.sin(a0)], [4.6 * Math.cos(a1), 5.2 + 4.6 * Math.sin(a1)], 0.7, 0.7, fz * 5.0), ST);
    }
    k.add('stone', box(1.0, 1.4, 0.5, 0, 9.0, fz * 5.15), ST);
    for (const sx of [-1, 1]) k.add('stone', box(1.6, 0.4, 0.4, sx * 4.9, 4.9, fz * 5.1), ST);
    // Corinthian columns on pedestals
    for (const cx of [-8.4, -5.8, 5.8, 8.4]) {
      const z = fz * 5.75;
      k.add('stone', box(1.4, 1.7, 1.4, cx, 0, z), ST);
      k.add('stone', cyl(0.55, 0.62, 0.35, 12, cx, 1.7, z), ST);
      k.add('stone', cyl(0.44, 0.5, 8.1, 12, cx, 2.05, z), ST);
      k.add('stone', cyl(0.68, 0.46, 0.75, 8, cx, 10.15, z), ST);
      k.add('stone', box(1.4, 0.15, 1.4, cx, 10.85, z), ST);
    }
  }
  // side pilasters
  for (const sx of [-1, 1]) for (const z of [-3.4, 3.4]) k.add('stone', box(0.4, 9.2, 1.0, sx * 10.1, 1.7, z), ST);
  // entablature, attic, cornices
  k.add('stone', boxMM(-10.6, 11, -6.6, 10.6, 12.2, 6.6), ST);
  k.add('stone', boxMM(-10.9, 12.2, -6.9, 10.9, 12.7, 6.9), ST);
  k.add('stone', boxMM(-9.4, 12.7, -5.2, 9.4, 15.0, 5.2), ST);
  k.add('stone', boxMM(-9.7, 15.0, -5.5, 9.7, 15.4, 5.5), ST);
  k.add('stone', boxMM(-6, 15.4, -3, 6, 16.0, 3), ST);
  // quadriga: horses face +x (seen in profile from the main faces)
  const Q = (g) => { g.scale(0.95, 0.95, 0.95); g.rotateY(PI / 2); g.translate(0.5, 16.0, 0); return g; };
  const lanes = [-1.65, -0.55, 0.55, 1.65];
  lanes.forEach((lx, i) => {
    for (const g of horse(i === 1 || i === 2 ? 0.6 : 0)) { g.translate(lx, 0, 1.6); k.add('bronze', Q(g)); }
  });
  // chariot
  k.add('bronze', Q(xf(new THREE.CylinderGeometry(1.1, 1.0, 1.3, 10, 1, false, -PI / 2, PI).scale(1.1, 1, 0.8), 0, 1.5, -1.3, PI)));
  for (const sx of [-1.2, 1.2]) k.add('bronze', Q(xf(new THREE.CylinderGeometry(0.95, 0.95, 0.16, 12), sx, 0.95, -1.5, 0, 0, PI / 2)));
  k.add('bronze', Q(box(0.2, 0.2, 3.0, 0, 1.2, 0.3)));
  // small charioteer
  k.add('bronze', Q(limb([0.5, 1.3, -1.2], [0.5, 2.6, -1.0], 0.25, 0.2, 6)));
  k.add('bronze', Q(sph(0.22, 0.5, 2.85, -0.95, 8, 6)));
  // winged Peace descending on the chariot
  k.add('bronze', Q(xf(new THREE.ConeGeometry(0.75, 2.4, 8), -0.2, 2.7, -1.5)));
  k.add('bronze', Q(limb([-0.2, 3.6, -1.5], [-0.2, 4.6, -1.35], 0.32, 0.26, 8)));
  k.add('bronze', Q(sph(0.27, -0.2, 4.95, -1.3, 8, 6)));
  k.add('bronze', Q(limb([-0.2, 4.45, -1.3], [-0.3, 5.7, -0.6], 0.09, 0.07, 5)));
  k.add('bronze', Q(xf(new THREE.TorusGeometry(0.3, 0.06, 4, 10), -0.3, 5.85, -0.5)));
  const wing = new THREE.Shape([[0, 0], [0.6, 0.5], [1.4, 1.4], [2.1, 2.0], [1.9, 1.2], [1.8, 0.6], [1.3, 0.2], [0.7, -0.3]].map(p => new THREE.Vector2(...p)));
  for (const sd of [-1, 1]) {
    const wg = new THREE.ExtrudeGeometry(wing, { depth: 0.08, bevelEnabled: false });
    wg.translate(0, 0, -0.04); if (sd < 0) wg.rotateY(PI); wg.rotateY(-sd * 0.35); wg.translate(-0.2 + sd * 0.15, 4.3, -1.75);
    k.add('bronze', Q(wg));
  }
  return k.build(grp);
}

// ====================================================================== 8. ADMIRALTY ARCH
export function createAdmiraltyArch() {
  const k = new Kit(); const grp = newGroup('AdmiraltyArch');
  const HX = 42.5, HZ = 10, H = 20;
  // arched body built as thin vertical slices so the plan curvature (bend below) stays smooth
  const arches = [];
  const arch = (x0, x1, spring, rise, segmental = false) => {
    const hw = (x1 - x0) / 2, mx = (x0 + x1) / 2;
    let f;
    if (segmental) { const R = (hw * hw + rise * rise) / (2 * rise), cy = spring + rise - R; f = (x) => cy + Math.sqrt(Math.max(0, R * R - (x - mx) ** 2)); }
    else f = (x) => spring + Math.sqrt(Math.max(0, hw * hw - (x - mx) ** 2));
    arches.push({ x0, x1, spring, f });
  };
  arch(-38.75, -35.25, 3.25, 1.75); arch(-23, -17, 6, 3); arch(-7.3, 7.3, 11.05, 2.2, true); arch(17, 23, 6, 3); arch(35.25, 38.75, 3.25, 1.75);
  const xs = new Set();
  for (let x = -HX; x <= HX + 1e-6; x += 1.25) xs.add(+x.toFixed(4));
  for (const a of arches) for (let i = 0; i <= 12; i++) xs.add(+(a.x0 + (a.x1 - a.x0) * i / 12).toFixed(4));
  const X = [...xs].sort((a, b) => a - b);
  const fp = [], ip = [];
  const quad = (arr, a, b, c, d) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < X.length - 1; i++) {
    const xa = X[i], xb = X[i + 1], xm = (xa + xb) / 2;
    const ar = arches.find(a => xm > a.x0 && xm < a.x1);
    const ya = ar ? ar.f(xa) : 0, yb = ar ? ar.f(xb) : 0;
    quad(fp, [xa, ya, HZ], [xb, yb, HZ], [xb, H, HZ], [xa, H, HZ]);
    quad(fp, [xa, ya, -HZ], [xa, H, -HZ], [xb, H, -HZ], [xb, yb, -HZ]);
    if (ar) quad(ip, [xa, ya, -HZ], [xb, yb, -HZ], [xb, yb, HZ], [xa, ya, HZ]);
  }
  for (const a of arches) {
    quad(ip, [a.x0, 0, HZ], [a.x0, 0, -HZ], [a.x0, a.spring, -HZ], [a.x0, a.spring, HZ]);
    quad(ip, [a.x1, 0, HZ], [a.x1, a.spring, HZ], [a.x1, a.spring, -HZ], [a.x1, 0, -HZ]);
  }
  quad(fp, [HX, 0, HZ], [HX, 0, -HZ], [HX, H, -HZ], [HX, H, HZ]);
  quad(fp, [-HX, 0, HZ], [-HX, H, HZ], [-HX, H, -HZ], [-HX, 0, -HZ]);
  const mk = (arr) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals(); return g; };
  k.add('admiralty', mk(fp), { su: 4.5, sv: 22, u0: 0.5 });
  k.add('stone', mk(ip), { su: 4, sv: 4 });
  // long boxes are segmented along x so they follow the curvature
  const boxMM = (x0, y0, z0, x1, y1, z1) => xf(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0, Math.max(1, Math.ceil((x1 - x0) / 1.5))), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const ST = { su: 4, sv: 4 };
  // giant-order columns on both faces + ledges (kept out of the |x|<=7.25 corridor)
  for (const fz of [-1, 1]) {
    const z = fz * (HZ + 0.7);
    for (const [x0, x1] of [[-HX - 0.3, -7.6], [7.6, HX + 0.3]]) k.add('stone', boxMM(x0, 8.4, z - 0.75 * fz - 0.35, x1, 9.2, z - 0.75 * fz + 0.35), ST);
    for (const cx of [-31.5, -27.5, -12.5, -9.5, 9.5, 12.5, 27.5, 31.5]) {
      k.add('stone', cyl(0.45, 0.5, 9.4, 12, cx, 9.2, z), ST);
      k.add('stone', cyl(0.68, 0.48, 0.8, 8, cx, 18.6, z), ST);
      k.add('stone', box(1.2, 0.5, 1.2, cx, 9.2, z), ST);
    }
    // keystone over central arch
    k.add('stone', box(1.6, 2.0, 0.6, 0, 12.9, fz * (HZ + 0.2)), ST);
  }
  // main cornice, attic, roof
  k.add('stone', boxMM(-HX - 0.6, 19.4, -HZ - 1.3, HX + 0.6, 20.4, HZ + 1.3), ST);
  k.add('admiralty', boxMM(-HX + 0.4, 20.4, -HZ + 0.4, HX - 0.4, 22, HZ - 0.4), { su: 4.5, sv: 22, u0: 0.5 });
  k.add('stone', boxMM(-HX + 0.2, 21.8, -HZ + 0.2, HX - 0.2, 22.3, HZ + -0.2), ST);
  k.add('slate', boxMM(-HX + 2.5, 22.3, -HZ + 2.5, HX - 2.5, 23.6, HZ - 2.5), { su: 4, sv: 3 });
  // end pavilions: slightly raised, with small hipped roofs
  for (const sx of [-1, 1]) {
    k.add('admiralty', boxMM(sx > 0 ? HX - 9 : -HX, 22.3, -HZ + 0.2, sx > 0 ? HX : -HX + 9, 24.5, HZ - 0.2), { su: 4.5, sv: 22, u0: 0.5, v0: -2.4 });
    k.add('slate', pyramid(4.6, 10, 3.2, sx * (HX - 4.5), 24.5, 0), { su: 4, sv: 3 });
    // statue groups near the ends
    k.add('stone', box(2.5, 1.6, 2.5, sx * 31, 20.4, HZ - 1.5), ST);
    k.add('stone', limb([sx * 31, 22, HZ - 1.5], [sx * 31, 24.2, HZ - 1.5], 0.55, 0.4, 8), ST);
    k.add('stone', sph(0.4, sx * 31, 24.6, HZ - 1.5, 8, 6), ST);
  }
  // inscription band over the central arch (generic Latin-style lettering)
  const insc = canvasTex('admInsc', 1024, 64, (g, w, h) => {
    g.fillStyle = '#d9d1bd'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#5a5246'; g.font = 'bold 34px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('ANNO · DECIMO · REGIS · MCMX · CIVITAS · GRATA', w / 2, h / 2 + 2);
  }, false);
  if (!MATS.insc) MATS.insc = lam({ map: insc });
  for (const fz of [-1, 1]) {
    const pg = new THREE.PlaneGeometry(28, 1.6, 20, 1);
    k.add('insc', xf(pg, 0, 20.1 + 0.8 + 0.6, fz * (HZ - 0.38) + fz * 0.0, fz > 0 ? 0 : PI));
  }
  // concave plan curvature (ends come forward toward +Z), then recentre
  const KB = 3.6 / (HX * HX);
  return k.build(grp, (g) => {
    const p = g.attributes.position.array;
    for (let i = 0; i < p.length; i += 3) p[i + 2] += KB * p[i] * p[i] - 1.8;
    g.attributes.position.needsUpdate = true;
  });
}

// ====================================================================== 9. K6 PHONE BOX
export function createPhoneBox() {
  const k = new Kit(); const grp = newGroup('PhoneBox');
  const RED = { c: [0.02, 0.5] };
  k.add('red', box(0.91, 0.1, 0.91, 0, 0, 0), RED);
  k.add('red', box(0.82, 1.98, 0.82, 0, 0.1, 0)); // textured glazed panels (default box uvs)
  for (const x of [-0.41, 0.41]) for (const z of [-0.41, 0.41]) k.add('red', box(0.1, 2.0, 0.1, x, 0.1, z), RED);
  k.add('red', box(0.91, 0.26, 0.91, 0, 2.08, 0), RED);
  k.add('red', box(0.95, 0.04, 0.95, 0, 2.31, 0), RED);
  // shallow dome
  k.add('red', xf(new THREE.SphereGeometry(0.62, 16, 5, 0, 2 * PI, 0, 0.8).scale(1, 0.55, 1), 0, 2.5 - 0.62 * 0.55, 0), RED);
  // signs + segmental pediments with crown (4 sides)
  for (let i = 0; i < 4; i++) {
    const a = i * PI / 2;
    const sg = new THREE.PlaneGeometry(0.66, 0.15); scaleUV(sg, 1, 0.5);
    sg.translate(0, 2.21, 0.457); sg.rotateY(a); k.add('phoneSign', sg);
    const shp = new THREE.Shape(); shp.moveTo(-0.455, 0); shp.lineTo(0.455, 0); shp.quadraticCurveTo(0, 0.24, -0.455, 0);
    const pg = new THREE.ShapeGeometry(shp, 8);
    const uv = pg.attributes.uv.array, pp = pg.attributes.position.array;
    for (let j = 0; j < uv.length / 2; j++) { uv[j * 2] = (pp[j * 3] + 0.455) / 0.91; uv[j * 2 + 1] = 0.5 + (pp[j * 3 + 1] / 0.12) * 0.5; }
    pg.translate(0, 2.33, 0.476); pg.rotateY(a); k.add('phoneSign', pg);
  }
  return k.build(grp);
}

// ====================================================================== 10. PILLAR BOX
export function createPillarBox() {
  const k = new Kit(); const grp = newGroup('PillarBox');
  const body = new THREE.CylinderGeometry(0.29, 0.29, 1.2, 20, 1, true); body.rotateY(PI); body.translate(0, 0.22 + 0.6, 0);
  k.add('pillar', body);
  k.add('pillar', lathe([[0.29, 0], [0.33, 0.04], [0.33, 0.1], [0.3, 0.12], [0.27, 0.2], [0.18, 0.27], [0, 0.3]], 20, 0, 1.42, 0), { c: [0.02, 0.98] });
  k.add('pillar', cyl(0.3, 0.3, 0.03, 20, 0, 0.2, 0), { c: [0.02, 0.98] });
  k.add('black', cyl(0.31, 0.34, 0.22, 20, 0, 0, 0));
  return k.build(grp);
}
