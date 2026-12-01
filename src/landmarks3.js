// landmarks3.js — procedural London landmarks, South Kensington / Knightsbridge set:
// Royal Albert Hall, Albert Memorial, Harrods (no text/logos), Natural History Museum.
// Three.js r170, plain ES module, no external assets.
// Conventions: meters, Y up, ground y=0, origin at footprint centre, main front faces +Z.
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
function mkTex(c, repeat) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
function canvasTex(key, w, h, draw, repeat = true) {
  if (TEX[key]) return TEX[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h, rng(hash(key)));
  return (TEX[key] = mkTex(c, repeat));
}
// colour map + matching emissive "light bulb" map. draw(g,w,h,r,B) calls B(x,y) for each bulb,
// and may call B(x,y,rad,glow) with a larger radius / grey level for lit shop windows (rect via L).
function bulbTex(key, w, h, draw) {
  if (TEX[key]) return TEX[key];
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const e = document.createElement('canvas'); e.width = w; e.height = h;
  const g = c.getContext('2d'), ge = e.getContext('2d');
  ge.fillStyle = '#000'; ge.fillRect(0, 0, w, h);
  const bulbs = [];
  const api = {
    B: (x, y) => bulbs.push([x, y]),
    L: (x, y, bw, bh, lvl) => { ge.fillStyle = `rgba(255,220,170,${lvl})`; ge.fillRect(x, y, bw, bh); },
  };
  draw(g, w, h, rng(hash(key)), api);
  for (const [x, y] of bulbs) {
    g.fillStyle = '#fff3c8'; g.beginPath(); g.arc(x, y, 1.6, 0, 2 * PI); g.fill();
    ge.fillStyle = 'rgba(255,214,140,0.35)'; ge.beginPath(); ge.arc(x, y, 2.6, 0, 2 * PI); ge.fill();
    ge.fillStyle = '#fff2cc'; ge.beginPath(); ge.arc(x, y, 1.5, 0, 2 * PI); ge.fill();
  }
  return (TEX[key] = { map: mkTex(c, true), emi: mkTex(e, true) });
}
function shade(g, x, y, w, h, v) {
  g.fillStyle = v > 0 ? `rgba(255,255,255,${v})` : `rgba(0,0,0,${-v})`;
  g.fillRect(x, y, w, h);
}
function speckle(g, w, h, r, n, a, s = 2) {
  for (let i = 0; i < n; i++) shade(g, r() * w, r() * h, 1 + r() * s, 1 + r() * s, (r() - 0.5) * 2 * a);
}
function ashlar(g, w, h, r, base, rows, opt = {}) {
  const { vary = 0.07, mortar = 'rgba(60,50,40,0.22)', minW = 40, maxW = 110 } = opt;
  g.fillStyle = base; g.fillRect(0, 0, w, h);
  const rh = h / rows;
  for (let i = 0; i < rows; i++) {
    let x = -r() * maxW; const y = i * rh;
    while (x < w) {
      const bw = minW + r() * (maxW - minW);
      shade(g, x, y, bw, rh, (r() - 0.5) * 2 * vary);
      g.fillStyle = mortar; g.fillRect(x, y, 1.5, rh);
      x += bw;
    }
    g.fillStyle = mortar; g.fillRect(0, y, w, 1.5);
  }
  speckle(g, w, h, r, w * h / 60, 0.06);
}
// red brick in courses (Flemish-ish), drawn in a rect
function bricks(g, x0, y0, w, h, base, r, ch = 5, bw = 12) {
  g.fillStyle = base; g.fillRect(x0, y0, w, h);
  let row = 0;
  for (let y = y0; y < y0 + h; y += ch, row++) {
    const off = (row % 2) * bw / 2;
    for (let x = x0 - off; x < x0 + w; x += bw) shade(g, x, y, bw, ch, (r() - 0.5) * 0.14);
    shade(g, x0, y, w, 1, 0.13);
    for (let x = x0 - off; x < x0 + w; x += bw) shade(g, x, y, 1, ch, 0.1);
  }
}
function archPath(g, x, y, w, h) { // round-headed opening, (x,y)=top-left of bounding box
  const r = w / 2;
  g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r); g.arc(x + r, y + r, r, PI, 0); g.lineTo(x + w, y + h); g.closePath();
}
function glassFill(g, x, y, w, h) {
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  gr.addColorStop(0, '#46535f'); gr.addColorStop(0.5, '#232b34'); gr.addColorStop(1, '#4a5662');
  return gr;
}
// glazed arched window with surround and glazing bars
function arWin(g, x, y, w, h, surround, frame = '#e8e2d4', bars = 2) {
  if (surround) { g.fillStyle = surround; archPath(g, x - 5, y - 5, w + 10, h + 7); g.fill(); }
  g.fillStyle = glassFill(g, x, y, w, h); archPath(g, x, y, w, h); g.fill();
  g.fillStyle = frame;
  g.fillRect(x + w / 2 - 1.5, y + w * 0.3, 3, h - w * 0.3);
  for (let i = 1; i <= bars; i++) g.fillRect(x, y + w / 2 + (h - w / 2) * i / (bars + 1), w, 2.5);
}
function rectWin(g, x, y, w, h, surround, frame = '#e8e2d4') {
  if (surround) { g.fillStyle = surround; g.fillRect(x - 5, y - 5, w + 10, h + 9); }
  g.fillStyle = glassFill(g, x, y, w, h); g.fillRect(x, y, w, h);
  g.fillStyle = frame; g.fillRect(x + w / 2 - 1.5, y, 3, h); g.fillRect(x, y + h * 0.36, w, 3);
}
// little standing robed figure for mosaics / friezes
function figure(g, x, yb, hh, col, r) {
  const hw = hh * 0.17;
  g.fillStyle = col;
  g.beginPath(); g.moveTo(x - hw * 1.2, yb); g.lineTo(x - hw * 0.7, yb - hh * 0.78); g.lineTo(x + hw * 0.7, yb - hh * 0.78); g.lineTo(x + hw * 1.2, yb); g.closePath(); g.fill();
  g.beginPath(); g.arc(x, yb - hh * 0.87, hh * 0.1, 0, 2 * PI); g.fill();
  g.fillRect(x + hw * 0.5, yb - hh * 0.72, hw * 1.3 * (r() > 0.5 ? 1 : -1.7), hh * 0.06);
}

// ---------------------------------------------------------------- textures
const BRICK = '#a5503a', BUFF = '#dcc092', BUFFD = '#c4a575';
const T = {
  // ---- Royal Albert Hall: one 6.1 m x 26 m bay of the elliptical wall
  rahWall: () => canvasTex('rahWall', 256, 1024, (g, w, h, r) => {
    const Y = (m) => h - m / 26 * h;
    bricks(g, 0, 0, w, h, BRICK, r);
    // pilaster strips at the bay edges
    shade(g, 0, Y(20.6), 16, Y(1.2) - Y(20.6), 0.1); shade(g, 16, Y(20.6), 3, Y(1.2) - Y(20.6), -0.22);
    shade(g, w - 16, Y(20.6), 16, Y(1.2) - Y(20.6), 0.05); shade(g, w - 19, Y(20.6), 3, Y(1.2) - Y(20.6), -0.12);
    // plinth
    g.fillStyle = '#c3a77e'; g.fillRect(0, Y(1.2), w, h - Y(1.2)); shade(g, 0, Y(1.2), w, 5, 0.25);
    // ground-floor arched doorway
    g.fillStyle = BUFF; archPath(g, 128 - 42, Y(7.0), 84, Y(1.2) - Y(7.0)); g.fill();
    g.fillStyle = '#2b2828'; archPath(g, 128 - 31, Y(6.5), 62, Y(1.2) - Y(6.5)); g.fill();
    g.fillStyle = '#4b2f23'; g.fillRect(101, Y(3.8), 54, Y(1.2) - Y(3.8));
    shade(g, 127, Y(3.8), 2, Y(1.2) - Y(3.8), -0.4);
    g.fillStyle = BUFFD; for (let i = 0; i < 7; i++) { const a = PI + PI * i / 6; g.fillRect(128 + Math.cos(a) * 36 - 2, Y(7.0) + 42 + Math.sin(a) * 36 - 2, 4, 4); }
    // string course
    const band = (m0, m1) => { g.fillStyle = BUFF; g.fillRect(0, Y(m1), w, Y(m0) - Y(m1)); shade(g, 0, Y(m0) - 3, w, 3, -0.3); shade(g, 0, Y(m1), w, 2, 0.25); };
    band(8.1, 9.0);
    // main gallery windows: arched pair with colonnette
    for (const cx of [84, 172]) arWin(g, cx - 24, Y(16.4), 48, Y(10.4) - Y(16.4), BUFF, '#d9d3c4', 2);
    g.fillStyle = BUFFD; g.fillRect(124, Y(16.0), 8, Y(10.0) - Y(16.0));
    g.fillStyle = BUFF; g.fillRect(50, Y(10.4), 156, 8);
    band(17.0, 17.8);
    // mezzanine: three small arches
    for (const cx of [50, 128, 206]) arWin(g, cx - 13, Y(20.2), 26, Y(18.3) - Y(20.2), BUFF, '#d9d3c4', 0);
    // the mosaic frieze
    const f0 = Y(23.2), f1 = Y(20.7);
    g.fillStyle = '#5e3a26'; g.fillRect(0, f0, w, f1 - f0);
    g.fillStyle = '#d7b47c'; g.fillRect(0, f0 + 5, w, f1 - f0 - 10);
    for (let x = 4; x < w; x += 8) { g.fillStyle = (x / 8) % 2 ? '#8d3c27' : '#3d5068'; g.fillRect(x, f0 + 1, 4, 3); g.fillRect(x, f1 - 4, 4, 3); }
    const cols = ['#5b3420', '#6e2a1e', '#3c4a63', '#4d4030', '#7a5530'];
    for (let i = 0; i < 9; i++) {
      const x = 14 + i * 28 + (r() - 0.5) * 6;
      figure(g, x, f1 - 7, (f1 - f0) * (0.68 + r() * 0.14), cols[(r() * cols.length) | 0], r);
    }
    // cornice with dentils
    g.fillStyle = BUFF; g.fillRect(0, Y(24.3), w, Y(23.2) - Y(24.3));
    for (let x = 0; x < w; x += 8) shade(g, x, Y(23.7), 4, 6, -0.35);
    shade(g, 0, Y(24.3), w, 4, 0.3); shade(g, 0, Y(23.2) - 4, w, 4, -0.35);
    // crowning balustrade
    bricks(g, 0, Y(26), w, Y(24.3) - Y(26), '#9d4a35', r);
    g.fillStyle = BUFF; g.fillRect(0, Y(26), w, 10); g.fillRect(0, Y(24.6), w, 10);
    for (let x = 6; x < w; x += 13) { g.fillStyle = BUFFD; g.fillRect(x, Y(25.7), 7, Y(24.6) - Y(25.7)); shade(g, x + 5, Y(25.7), 2, Y(24.6) - Y(25.7), -0.25); }
  }),
  rahPorch: () => canvasTex('rahPorch', 512, 512, (g, w, h, r) => { // 22 m x 17 m
    const X = (m) => m / 22 * w, Y = (m) => h - m / 17 * h;
    bricks(g, 0, 0, w, h, BRICK, r, 5, 12);
    g.fillStyle = '#c3a77e'; g.fillRect(0, Y(1.0), w, h - Y(1.0));
    // quoins
    for (const x0 of [0, w - 22]) for (let m = 1; m < 14; m += 0.8) { g.fillStyle = (m * 1.25 | 0) % 2 ? BUFF : BUFFD; g.fillRect(x0, Y(m + 0.8), 22, Y(m) - Y(m + 0.8) - 1); }
    // three great arches
    for (const cx of [5.2, 11, 16.8]) {
      g.fillStyle = BUFF; archPath(g, X(cx - 2.6), Y(7.9), X(5.2), Y(1.0) - Y(7.9)); g.fill();
      for (let i = 0; i <= 10; i++) { const a = PI + PI * i / 10; shade(g, X(cx) + Math.cos(a) * X(2.35) - 1, Y(7.9) + X(2.6) + Math.sin(a) * X(2.35) - 1, 3, 3, -0.3); }
      g.fillStyle = '#262323'; archPath(g, X(cx - 2.0), Y(7.3), X(4.0), Y(1.0) - Y(7.3)); g.fill();
      g.fillStyle = '#4a2e22'; g.fillRect(X(cx - 1.2), Y(3.4), X(2.4), Y(1.0) - Y(3.4));
    }
    g.fillStyle = BUFF; g.fillRect(0, Y(9), w, Y(8.2) - Y(9)); shade(g, 0, Y(8.2) - 3, w, 3, -0.3);
    // upper windows
    for (const cx of [5.2, 11, 16.8]) for (const dx of [-0.85, 0.85]) arWin(g, X(cx + dx - 0.6), Y(13.4), X(1.2), Y(9.8) - Y(13.4), BUFF, '#d9d3c4', 1);
    g.fillStyle = BUFF; g.fillRect(0, Y(14.6), w, Y(13.9) - Y(14.6));
    // mini frieze + cornice
    g.fillStyle = '#d7b47c'; g.fillRect(0, Y(15.8), w, Y(14.6) - Y(15.8));
    for (let i = 0; i < 18; i++) figure(g, 14 + i * 28.5, Y(14.6) - 2, Y(14.6) - Y(15.8) - 4, ['#5b3420', '#6e2a1e', '#3c4a63'][i % 3], r);
    g.fillStyle = BUFF; g.fillRect(0, 0, w, Y(15.8)); for (let x = 0; x < w; x += 9) shade(g, x, Y(16.1), 5, 5, -0.35);
    shade(g, 0, Y(15.8) - 3, w, 3, -0.3);
  }),
  rahDrum: () => canvasTex('rahDrum', 128, 64, (g, w, h, r) => {
    bricks(g, 0, 0, w, h, '#9d4a35', r, 5, 12);
    g.fillStyle = BUFF; g.fillRect(0, 0, w, 7); g.fillRect(0, h - 6, w, 6);
    g.fillStyle = BUFF; g.beginPath(); g.ellipse(64, 34, 16, 13, 0, 0, 2 * PI); g.fill();
    g.fillStyle = '#2f3438'; g.beginPath(); g.ellipse(64, 34, 11, 9, 0, 0, 2 * PI); g.fill();
  }),
  rahDome: () => canvasTex('rahDome', 512, 256, (g, w, h, r) => {
    // v=0 at the eaves, v=1 at the crown; 8 ribs per tile
    const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#9faea4'); gr.addColorStop(0.7, '#b3c0b8'); gr.addColorStop(1, '#8e9c96');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 12) for (let x = 0; x < w; x += 16) shade(g, x, y, 16, 12, (r() - 0.5) * 0.1);
    for (let y = 0; y < h; y += 12) shade(g, 0, y, w, 1.5, -0.14);
    for (let x = 0; x < w; x += 16) shade(g, x, 0, 1, h, -0.08);
    for (let i = 0; i < 8; i++) { const x = i * w / 8; shade(g, x, 0, 7, h, 0.35); shade(g, x + 7, 0, 4, h, -0.3); }
    // glazed crown ring
    g.fillStyle = 'rgba(70,86,92,0.75)'; g.fillRect(0, 0, w, 40);
    for (let x = 0; x < w; x += 16) shade(g, x, 0, 2, 40, 0.25);
    shade(g, 0, 40, w, 4, 0.3);
  }),
  // ---- Albert Memorial
  amGranite: () => canvasTex('amGranite', 256, 256, (g, w, h, r) => {
    ashlar(g, w, h, r, '#a19e98', 6, { vary: 0.08, mortar: 'rgba(30,30,30,0.3)' });
    speckle(g, w, h, r, 5000, 0.15, 2);
  }),
  amFrieze: () => canvasTex('amFrieze', 512, 192, (g, w, h, r) => { // Parnassus frieze, 9 m x 3 m
    g.fillStyle = '#e9e4d8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d6d0c2'; g.fillRect(0, 0, w, 22); g.fillRect(0, h - 24, w, 24);
    shade(g, 0, 22, w, 3, -0.25); shade(g, 0, h - 24, w, 2, 0.3);
    g.fillStyle = '#cfc8b8'; g.fillRect(0, 28, w, h - 56);
    for (let i = 0; i < 22; i++) {
      const x = 12 + i * 23 + (r() - 0.5) * 8, hh = 100 + r() * 24;
      figure(g, x + 2, h - 28, hh, 'rgba(90,80,65,0.45)', r);
      figure(g, x, h - 30, hh, '#f3efe6', r);
    }
    speckle(g, w, h, r, 1500, 0.05);
  }),
  amGable: () => canvasTex('amGable', 512, 512, (g, w, h, r) => {
    // planar: u=(x+6.8)/13.6, v=(y-17)/13.5 for the canopy gable face
    const X = (x) => (x + 6.8) / 13.6 * w, Y = (y) => h - (y - 17) / 13.5 * h;
    g.fillStyle = '#e5ded0'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 2000, 0.05);
    // polychrome archivolt along the pointed arch
    const c = 3.9;
    for (const [off, col, lw] of [[0.35, '#8b3b34', 12], [0.9, '#d4a640', 8], [1.35, '#2f4a7a', 10], [1.8, '#d4a640', 5]]) {
      const R = (8.9 + off) / 13.6 * w;
      const a0 = Math.atan2(8, -c);
      g.strokeStyle = col; g.lineWidth = lw;
      g.beginPath(); g.arc(X(c), Y(17), R, PI, 2 * PI - a0, false); g.stroke();
      g.beginPath(); g.arc(X(-c), Y(17), R, a0 - PI, 0, false); g.stroke();
    }
    // spandrel tracery roundels
    for (const sx of [-1, 1]) {
      const x = X(sx * 5.6), y = Y(23.5);
      g.fillStyle = '#d4a640'; g.beginPath(); g.arc(x, y, 26, 0, 2 * PI); g.fill();
      g.fillStyle = '#2f4a7a'; g.beginPath(); g.arc(x, y, 20, 0, 2 * PI); g.fill();
      g.fillStyle = '#d4a640'; for (let i = 0; i < 6; i++) { const a = i * PI / 3; g.beginPath(); g.arc(x + Math.cos(a) * 10, y + Math.sin(a) * 10, 6, 0, 2 * PI); g.fill(); }
    }
    // gable mosaic: gold ground with figures
    const tri = (inset) => { g.beginPath(); g.moveTo(X(-5.6 + inset), Y(23.4 + inset * 0.3)); g.lineTo(X(0), Y(30.0 - inset)); g.lineTo(X(5.6 - inset), Y(23.4 + inset * 0.3)); g.closePath(); };
    g.fillStyle = '#c9952e'; tri(0); g.fill();
    g.fillStyle = '#e1b54a'; tri(0.35); g.fill();
    for (let i = 0; i < 260; i++) shade(g, X(-4.6) + r() * X(-6.8 + 9.2), Y(28.8) + r() * (Y(23.6) - Y(28.8)), 3, 3, (r() - 0.5) * 0.18);
    figure(g, X(0), Y(23.9), Y(23.6) - Y(28.9), '#8b2f2a', r);
    g.fillStyle = '#2f4a7a'; g.fillRect(X(-0.6), Y(25.6), X(-6.8 + 1.2), 18);
    for (const dx of [-2.4, -1.4, 1.4, 2.4]) figure(g, X(dx), Y(23.9), (Y(23.6) - Y(28.9)) * (Math.abs(dx) > 2 ? 0.45 : 0.68), dx < 0 ? '#2f4a7a' : '#6e2a3a', r);
    // gilt frame + crockets on the gable rakes
    g.strokeStyle = '#d4a640'; g.lineWidth = 9;
    g.beginPath(); g.moveTo(X(-6.8), Y(22.6)); g.lineTo(X(0), Y(30.5)); g.lineTo(X(6.8), Y(22.6)); g.stroke();
    g.fillStyle = '#f0c75a'; for (let i = 1; i < 9; i++) for (const s of [-1, 1]) { const t = i / 9; g.beginPath(); g.arc(X(s * 6.8 * (1 - t)), Y(22.6 + 7.9 * t) - 4, 6, 0, 2 * PI); g.fill(); }
    g.fillStyle = '#d4a640'; g.fillRect(0, Y(22.2), X(-5.4), 10); g.fillRect(X(5.4), Y(22.2), w - X(5.4), 10);
  }),
  amShaft: () => canvasTex('amShaft', 128, 512, (g, w, h, r) => { // 1.8 m x 8.9 m pinnacle shaft face
    g.fillStyle = '#e3ddd0'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 1200, 0.05);
    for (const [y0, hh] of [[40, 200], [290, 180]]) {
      g.fillStyle = '#d4a640'; archPath(g, 18, y0, w - 36, hh); g.fill();
      g.fillStyle = '#2b3548'; archPath(g, 26, y0 + 8, w - 52, hh - 8); g.fill();
      g.fillStyle = '#8b3b34'; g.fillRect(w / 2 - 6, y0 + 60, 12, hh - 70);
    }
    g.fillStyle = '#d4a640'; g.fillRect(0, 0, w, 10); g.fillRect(0, h - 12, w, 12);
    shade(g, 0, 0, 6, h, 0.15); shade(g, w - 6, 0, 6, h, -0.15);
  }),
  amVault: () => canvasTex('amVault', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#21365e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d9ab45'; for (let i = 0; i < 160; i++) { g.beginPath(); g.arc(r() * w, r() * h, 1.5 + r() * 1.5, 0, 2 * PI); g.fill(); }
    g.strokeStyle = '#c9a04a'; g.lineWidth = 6; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
    g.strokeRect(3, 3, w - 6, h - 6);
  }),
  amRoof: () => canvasTex('amRoof', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#3e4650'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) for (let x = (y / 8) % 2 * 8; x < w; x += 16) shade(g, x, y, 15, 7, (r() - 0.5) * 0.15);
    g.fillStyle = '#c9a04a'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 4, h);
    g.fillRect(0, 0, w, 3);
  }),
  amTier: () => canvasTex('amTier', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#2b3548'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) {
      const x = i * 64 + 10;
      g.fillStyle = '#d4a640'; archPath(g, x - 2, 36, 48, 190); g.fill();
      g.fillStyle = '#1b2232'; archPath(g, x + 5, 44, 34, 176); g.fill();
      g.fillStyle = '#e2b850'; g.fillRect(x + 16, 120, 12, 90); g.beginPath(); g.arc(x + 22, 112, 8, 0, 2 * PI); g.fill();
    }
    g.fillStyle = '#d4a640'; g.fillRect(0, 0, w, 18); g.fillRect(0, h - 18, w, 18);
    for (let x = 0; x < w; x += 16) { g.fillStyle = '#8b3b34'; g.fillRect(x + 4, 5, 8, 8); g.fillStyle = '#2f4a7a'; g.fillRect(x + 4, h - 13, 8, 8); }
  }),
  amSpire: () => canvasTex('amSpire', 256, 512, (g, w, h, r) => {
    g.fillStyle = '#2c3445'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 10) for (let x = (y / 10) % 2 * 8; x < w; x += 16) { g.fillStyle = 'rgba(80,100,140,0.35)'; g.beginPath(); g.arc(x, y + 6, 6, 0, PI); g.fill(); }
    for (let y = 30; y < h; y += 64) { g.fillStyle = '#d4a640'; g.fillRect(0, y, w, 12); shade(g, 0, y + 12, w, 3, -0.3); }
    for (let i = 0; i < 8; i++) { const x = i * w / 8; g.fillStyle = '#d4a640'; g.fillRect(x - 3, 0, 6, h); for (let y = 8; y < h; y += 22) { g.beginPath(); g.arc(x, y, 6, 0, 2 * PI); g.fill(); } }
  }),
  // ---- Harrods
  hdFacade: () => bulbTex('hdFacade', 256, 1024, (g, w, h, r, { B, L }) => { // 7.857 m x 28 m bay
    const Y = (m) => h - m / 28 * h;
    const TER = '#bb5b3b', TERD = '#a14a31', BF = '#e6caa0';
    ashlar(g, w, h, r, TER, 70, { vary: 0.05, mortar: 'rgba(80,30,20,0.18)', minW: 50, maxW: 120 });
    // shopfront
    g.fillStyle = '#3a3633'; g.fillRect(0, Y(0.6), w, h - Y(0.6));
    g.fillStyle = '#3d3024'; g.fillRect(16, Y(4.4), w - 32, Y(0.6) - Y(4.4));
    for (const [x0, x1] of [[24, 122], [134, 232]]) {
      const gr = g.createLinearGradient(0, Y(4.1), 0, Y(0.8)); gr.addColorStop(0, '#f6e2b4'); gr.addColorStop(1, '#a8845a');
      g.fillStyle = gr; g.fillRect(x0, Y(4.1), x1 - x0, Y(0.8) - Y(4.1));
      for (let i = 0; i < 4; i++) { g.fillStyle = `hsl(${r() * 360},35%,${35 + r() * 30}%)`; const xx = x0 + 8 + r() * (x1 - x0 - 26); g.fillRect(xx, Y(2.7), 12, Y(0.9) - Y(2.7)); g.beginPath(); g.arc(xx + 6, Y(2.95), 5, 0, 2 * PI); g.fill(); }
      g.fillStyle = '#c9a04a'; g.fillRect(x0, Y(4.1), x1 - x0, 3); g.fillRect(x0 + (x1 - x0) / 2 - 1, Y(4.1), 2, Y(3.3) - Y(4.1));
      L(x0, Y(4.1), x1 - x0, Y(0.8) - Y(4.1), 0.45);
    }
    g.fillStyle = TERD; g.fillRect(0, Y(4.4), 16, Y(0.6) - Y(4.4)); g.fillRect(w - 16, Y(4.4), 16, Y(0.6) - Y(4.4));
    // fascia (behind the awnings) + cornice
    g.fillStyle = '#23483a'; g.fillRect(0, Y(5.6), w, Y(4.4) - Y(5.6));
    g.fillStyle = '#c9a04a'; g.fillRect(0, Y(5.6), w, 3); g.fillRect(0, Y(4.4) - 3, w, 3);
    g.fillStyle = BF; g.fillRect(0, Y(6.4), w, Y(5.6) - Y(6.4)); shade(g, 0, Y(5.6) - 4, w, 4, -0.3);
    // pilasters
    for (const x0 of [0, w - 20]) {
      g.fillStyle = '#c66a48'; g.fillRect(x0, Y(22), 20, Y(6.4) - Y(22));
      for (let m = 6.8; m < 22; m += 0.7) shade(g, x0, Y(m), 20, 2, -0.15);
      g.fillStyle = BF; g.fillRect(x0 - 2, Y(22.0), 24, 14); g.fillRect(x0 - 2, Y(6.9), 24, 12);
    }
    shade(g, 20, Y(22), 3, Y(6.4) - Y(22), -0.25);
    // windows, two per bay
    for (const cx of [86, 170]) {
      rectWin(g, cx - 26, Y(10.2), 52, Y(7.0) - Y(10.2), BF, '#efe8da');
      g.fillStyle = BF; g.beginPath(); g.moveTo(cx - 34, Y(10.4)); g.quadraticCurveTo(cx, Y(11.3), cx + 34, Y(10.4)); g.closePath(); g.fill();
      rectWin(g, cx - 26, Y(14.3), 52, Y(11.6) - Y(14.3), BF, '#efe8da');
      arWin(g, cx - 26, Y(18.9), 52, Y(15.3) - Y(18.9), BF, '#efe8da', 1);
      rectWin(g, cx - 22, Y(21.4), 44, Y(19.6) - Y(21.4), BF, '#efe8da');
      for (const m of [7.0, 11.6, 15.3, 19.6]) { g.fillStyle = BF; g.fillRect(cx - 32, Y(m), 64, 6); }
      // arch outline bulbs
      for (let i = 0; i <= 8; i++) { const a = PI + PI * i / 8; B(cx + Math.cos(a) * 33, Y(18.9) + 26 + Math.sin(a) * 33); }
      // attic oculus
      g.fillStyle = BF; g.beginPath(); g.ellipse(cx, Y(25.0), 18, 22, 0, 0, 2 * PI); g.fill();
      g.fillStyle = '#2b3138'; g.beginPath(); g.ellipse(cx, Y(25.0), 11, 15, 0, 0, 2 * PI); g.fill();
    }
    g.fillStyle = TERD; g.fillRect(124, Y(21.6), 8, Y(7) - Y(21.6));
    // main cornice
    g.fillStyle = BF; g.fillRect(0, Y(23.2), w, Y(22) - Y(23.2));
    for (let x = 0; x < w; x += 8) shade(g, x, Y(22.6), 4, 7, -0.35);
    shade(g, 0, Y(22) - 4, w, 4, -0.35); shade(g, 0, Y(23.2), w, 3, 0.3);
    // attic pilasters + balustrade
    for (const x0 of [0, w - 20]) { g.fillStyle = '#c66a48'; g.fillRect(x0, Y(27), 20, Y(23.2) - Y(27)); }
    g.fillStyle = BF; g.fillRect(0, Y(28), w, 12); g.fillRect(0, Y(27.1), w, 8);
    for (let x = 26; x < w - 20; x += 12) { g.fillStyle = BF; g.fillRect(x, Y(27.85), 6, Y(27.1) - Y(27.85)); }
    // bulb rows
    for (const m of [6.35, 22.05, 23.25, 27.95]) for (let x = 4; x < w; x += 9) B(x, Y(m));
    for (const m of [10.5, 14.6]) for (let x = 6; x < w; x += 12) B(x, Y(m));
    for (const x of [3, 18, w - 18, w - 3]) for (let m = 6.9; m < 22; m += 0.45) B(x, Y(m));
  }),
  hdTower: () => bulbTex('hdTower', 256, 256, (g, w, h, r, { B }) => { // 13 m x 9 m
    const X = (m) => m / 13 * w, Y = (m) => h - m / 9 * h;
    ashlar(g, w, h, r, '#bb5b3b', 14, { vary: 0.05, mortar: 'rgba(80,30,20,0.18)' });
    for (const x0 of [0, w - 26]) { g.fillStyle = '#e6caa0'; g.fillRect(x0, 0, 26, h); for (let m = 0; m < 9; m += 0.6) shade(g, x0, Y(m), 26, 2, -0.2); }
    g.fillStyle = '#e6caa0'; archPath(g, X(3.4), Y(7.6), X(6.2), Y(0.4) - Y(7.6)); g.fill();
    g.fillStyle = '#2a2f36'; archPath(g, X(4.0), Y(7.1), X(5.0), Y(0.4) - Y(7.1)); g.fill();
    g.fillStyle = '#e6caa0'; g.fillRect(X(6.3), Y(5.5), 6, Y(0.4) - Y(5.5)); g.fillRect(X(4.0), Y(3.2), X(5.0), 5);
    g.fillStyle = '#e6caa0'; g.fillRect(0, Y(9), w, 16); g.fillRect(0, Y(0.4), w, 10);
    for (let i = 0; i <= 10; i++) { const a = PI + PI * i / 10; B(X(6.5) + Math.cos(a) * X(3.3), Y(7.6) + X(3.1) + Math.sin(a) * X(3.3)); }
    for (let x = 4; x < w; x += 9) { B(x, Y(8.95)); B(x, Y(0.35)); }
    for (const x of [3, 23, w - 23, w - 3]) for (let m = 0.8; m < 8.6; m += 0.4) B(x, Y(m));
  }),
  hdDrum: () => bulbTex('hdDrum', 128, 128, (g, w, h, r, { B }) => {
    ashlar(g, w, h, r, '#b75839', 8, { vary: 0.05, mortar: 'rgba(80,30,20,0.18)', minW: 30, maxW: 70 });
    g.fillStyle = '#e6caa0'; g.fillRect(0, 0, 14, h); g.fillRect(0, 0, w, 10); g.fillRect(0, h - 10, w, 10);
    g.fillStyle = '#e6caa0'; archPath(g, 40, 22, 52, 90); g.fill();
    g.fillStyle = '#2a2f36'; archPath(g, 48, 30, 36, 82); g.fill();
    for (let y = 14; y < h - 8; y += 9) B(7, y);
    for (let x = 4; x < w; x += 9) B(x, 6);
  }),
  hdDome: () => bulbTex('hdDome', 256, 256, (g, w, h, r, { B }) => {
    g.fillStyle = '#a95438'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 10) for (let x = (y / 10) % 2 * 8; x < w; x += 16) { g.fillStyle = 'rgba(70,25,15,0.25)'; g.beginPath(); g.arc(x, y + 8, 7, 0, PI); g.fill(); }
    for (let i = 0; i < 4; i++) { const x = i * w / 4; g.fillStyle = '#e6caa0'; g.fillRect(x, 0, 12, h); shade(g, x + 12, 0, 3, h, -0.3); for (let y = 6; y < h; y += 10) B(x + 6, y); }
    g.fillStyle = '#e6caa0'; g.fillRect(0, h - 16, w, 16); for (let x = 4; x < w; x += 9) B(x, h - 8);
  }),
  slate: () => canvasTex('slate', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#525a64'; g.fillRect(0, 0, w, h);
    const rows = 10, rh = h / rows;
    for (let i = 0; i < rows; i++) {
      const off = (i % 2) * 8;
      for (let x = -off; x < w; x += 16) shade(g, x, i * rh, 16, rh, (r() - 0.5) * 0.16);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, i * rh + rh - 1.5, w, 1.5);
      for (let x = -off; x < w; x += 16) g.fillRect(x, i * rh, 1, rh);
    }
  }),
  lead: () => canvasTex('lead', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#6f777c'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { shade(g, x, 0, 3, h, 0.15); shade(g, x + 3, 0, 2, h, -0.15); }
    speckle(g, w, h, r, 800, 0.08);
  }),
  grass: () => canvasTex('grass', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#5d7d3c'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 3000, 0.12, 2);
    for (let x = 0; x < w; x += 32) shade(g, x, 0, 16, h, 0.04);
  }),
  paving: () => canvasTex('paving', 128, 128, (g, w, h, r) => {
    ashlar(g, w, h, r, '#b9b2a4', 4, { vary: 0.06, minW: 30, maxW: 64, mortar: 'rgba(40,40,40,0.25)' });
  }),
  // ---- Natural History Museum (buff terracotta with blue-grey bands)
  nhmWall: () => canvasTex('nhmWall', 256, 1024, (g, w, h, r) => { // 6.5 m x 22 m bay
    const Y = (m) => h - m / 22 * h, X = (m) => m / 6.5 * w;
    nhmBase(g, w, h, r, 22);
    g.fillStyle = '#76838e'; g.fillRect(0, Y(1.5), w, h - Y(1.5)); shade(g, 0, Y(1.5), w, 4, 0.2);
    // shafts at bay edges
    g.fillStyle = 'rgba(255,250,235,0.18)'; g.fillRect(0, Y(21), 14, Y(1.5) - Y(21)); shade(g, 14, Y(21), 3, Y(1.5) - Y(21), -0.25);
    const sur = (x, y, ww, hh) => { // banded voussoirs
      g.fillStyle = '#7d8d99'; archPath(g, x - 9, y - 9, ww + 18, hh + 9); g.fill();
      for (let i = 0; i < 9; i++) { const a0 = PI + PI * i / 9, a1 = a0 + PI / 18; if (i % 2) continue; g.fillStyle = '#e2d2ad'; g.beginPath(); g.moveTo(x + ww / 2, y + ww / 2); g.arc(x + ww / 2, y + ww / 2, ww / 2 + 9, a0, a1 + PI / 18); g.closePath(); g.fill(); }
    };
    // ground floor: two arched windows
    for (const cx of [82, 174]) { sur(cx - 25, Y(7.0), 50, Y(2.3) - Y(7.0)); arWin(g, cx - 25, Y(7.0), 50, Y(2.3) - Y(7.0), null, '#d9d0bd', 2); }
    const course = (m0, m1) => { g.fillStyle = '#7d8d99'; g.fillRect(0, Y(m1), w, Y(m0) - Y(m1)); for (let x = 0; x < w; x += 10) shade(g, x, Y(m0) - 5, 5, 5, -0.3); shade(g, 0, Y(m1), w, 2, 0.25); };
    course(7.8, 8.6);
    // first floor: twin-light window under an enclosing arch
    sur(X(0.9), Y(15.4), X(4.7), Y(9.4) - Y(15.4));
    g.fillStyle = '#e2d2ad'; archPath(g, X(0.9), Y(15.4), X(4.7), Y(9.4) - Y(15.4)); g.fill();
    for (const cx of [X(2.1), X(4.4)]) arWin(g, cx - 24, Y(14.0), 48, Y(9.6) - Y(14.0), null, '#d9d0bd', 1);
    g.fillStyle = '#2e3640'; g.beginPath(); g.arc(X(3.25), Y(14.4), 12, 0, 2 * PI); g.fill();
    g.fillStyle = '#7d8d99'; g.fillRect(X(3.25) - 4, Y(13.6), 8, Y(9.6) - Y(13.6));
    course(16.0, 16.6);
    // second floor arcade
    for (let i = 0; i < 4; i++) { const cx = X(0.95 + i * 1.53); arWin(g, cx - 15, Y(20.3), 30, Y(17.2) - Y(20.3), '#e2d2ad', '#d9d0bd', 0); }
    // corbel table + parapet
    g.fillStyle = '#e2d2ad'; g.fillRect(0, 0, w, Y(21.2));
    for (let x = 0; x < w; x += 16) { g.fillStyle = '#7d8d99'; archPath(g, x + 2, Y(21.2), 12, 12); g.fill(); }
    shade(g, 0, Y(21.2) + 12, w, 3, -0.3);
  }),
  nhmBands: () => canvasTex('nhmBands', 128, 128, (g, w, h, r) => nhmBase(g, w, h, r, 4.4)),
  nhmTower: () => canvasTex('nhmTower', 256, 1024, (g, w, h, r) => { // 9 m x 44 m
    const Y = (m) => h - m / 44 * h, X = (m) => m / 9 * w;
    nhmBase(g, w, h, r, 44);
    g.fillStyle = '#76838e'; g.fillRect(0, Y(1.5), w, h - Y(1.5));
    for (const x0 of [0, w - 22]) { g.fillStyle = 'rgba(255,250,235,0.2)'; g.fillRect(x0, 0, 22, h); shade(g, x0 === 0 ? 22 : x0 - 3, 0, 3, h, -0.25); }
    const slit = (cx, m0, m1, ww) => { g.fillStyle = '#e2d2ad'; archPath(g, cx - ww / 2 - 7, Y(m1) - 7, ww + 14, Y(m0) - Y(m1) + 7); g.fill(); g.fillStyle = glassFill(g, cx - ww / 2, Y(m1), ww, Y(m0) - Y(m1)); archPath(g, cx - ww / 2, Y(m1), ww, Y(m0) - Y(m1)); g.fill(); };
    slit(X(4.5), 3, 8, 34);
    for (const cx of [X(3.2), X(5.8)]) { slit(cx, 11, 15.5, 22); slit(cx, 19, 23.5, 22); }
    slit(X(4.5), 26.5, 31.5, 30);
    // belfry: twin tall arched openings
    g.fillStyle = '#7d8d99'; g.fillRect(X(0.9), Y(42), X(7.2), Y(33.6) - Y(42));
    for (const cx of [X(3.0), X(6.0)]) { g.fillStyle = '#e2d2ad'; archPath(g, cx - 34, Y(41.4), 68, Y(34) - Y(41.4)); g.fill(); g.fillStyle = '#20262d'; archPath(g, cx - 26, Y(40.8), 52, Y(34) - Y(40.8)); g.fill(); g.fillStyle = '#e2d2ad'; g.fillRect(cx - 3, Y(39.2), 6, Y(34) - Y(39.2)); }
    g.fillStyle = '#e2d2ad'; g.fillRect(0, 0, w, Y(42.8));
    for (let x = 0; x < w; x += 16) { g.fillStyle = '#7d8d99'; archPath(g, x + 2, Y(42.8), 12, 12); g.fill(); }
  }),
  nhmCentre: () => canvasTex('nhmCentre', 512, 768, (g, w, h, r) => { // planar u=(x+11)/22, v=y/33
    const X = (x) => (x + 11) / 22 * w, Y = (y) => h - y / 33 * h;
    nhmBase(g, w, h, r, 33);
    g.fillStyle = '#76838e'; g.fillRect(0, Y(1.5), w, h - Y(1.5));
    // banded voussoirs around the great arch (r 6 -> 7.6)
    for (let i = 0; i < 15; i++) {
      const a0 = PI + PI * i / 15, a1 = a0 + PI / 15;
      g.fillStyle = i % 2 ? '#7d8d99' : '#e6d6b2';
      g.beginPath(); g.arc(X(0), Y(9), X(7.6) - X(0), a0, a1); g.arc(X(0), Y(9), X(6) - X(0), a1, a0, true); g.closePath(); g.fill();
    }
    for (const sx of [-1, 1]) { g.fillStyle = '#e6d6b2'; g.fillRect(X(sx > 0 ? 6 : -7.6), Y(9), X(1.6) - X(0), Y(0) - Y(9)); for (let m = 1.5; m < 9; m += 1.1) shade(g, X(sx > 0 ? 6 : -7.6), Y(m), X(1.6) - X(0), 5, -0.18); }
    // flanking windows
    for (const sx of [-1, 1]) for (const [m0, m1] of [[2.6, 7.2], [10.5, 15]]) { const cx = X(sx * 9.3); arWin(g, cx - 20, Y(m1), 40, Y(m0) - Y(m1), '#e2d2ad', '#d9d0bd', 1); }
    // gallery arcade above the arch
    g.fillStyle = '#7d8d99'; g.fillRect(X(-8.4), Y(23.6), X(16.8) - X(0), Y(16.4) - Y(23.6));
    for (let i = 0; i < 7; i++) { const cx = X(-7.2 + i * 2.4); g.fillStyle = '#e2d2ad'; archPath(g, cx - 22, Y(23.0), 44, Y(17) - Y(23.0)); g.fill(); g.fillStyle = '#232a33'; archPath(g, cx - 16, Y(22.4), 32, Y(17) - Y(22.4)); g.fill(); }
    g.fillStyle = '#e2d2ad'; g.fillRect(X(-8.6), Y(17), X(17.2) - X(0), 8);
    // corbel table
    g.fillStyle = '#e2d2ad'; g.fillRect(0, Y(26), w, Y(24.6) - Y(26));
    for (let x = 0; x < w; x += 18) { g.fillStyle = '#7d8d99'; archPath(g, x + 3, Y(25.6), 12, 14); g.fill(); }
    // gable: wheel-ish window and statue niche
    g.fillStyle = '#e2d2ad'; g.beginPath(); g.arc(X(0), Y(28.8), 48, 0, 2 * PI); g.fill();
    g.fillStyle = '#2a323c'; g.beginPath(); g.arc(X(0), Y(28.8), 38, 0, 2 * PI); g.fill();
    g.strokeStyle = '#e2d2ad'; g.lineWidth = 4; for (let i = 0; i < 8; i++) { const a = i * PI / 4; g.beginPath(); g.moveTo(X(0), Y(28.8)); g.lineTo(X(0) + Math.cos(a) * 38, Y(28.8) + Math.sin(a) * 38); g.stroke(); }
    g.strokeStyle = '#7d8d99'; g.lineWidth = 14; g.beginPath(); g.moveTo(0, Y(26)); g.lineTo(X(0), Y(33)); g.lineTo(w, Y(26)); g.stroke();
  }),
  nhmDoor: () => canvasTex('nhmDoor', 256, 512, (g, w, h, r) => { // 6 m x 13 m back of the portal
    g.fillStyle = '#d8c7a0'; g.fillRect(0, 0, w, h);
    const Y = (m) => h - m / 13 * h;
    g.fillStyle = '#3d2c20'; g.fillRect(28, Y(6.2), w - 56, Y(1.5) - Y(6.2));
    for (let x = 34; x < w - 34; x += 24) shade(g, x, Y(5.9), 16, Y(1.8) - Y(5.9), -0.18);
    shade(g, 127, Y(6.2), 3, Y(1.5) - Y(6.2), -0.5);
    g.fillStyle = '#7d8d99'; g.fillRect(20, Y(7.2), w - 40, Y(6.2) - Y(7.2));
    g.fillStyle = glassFill(g, 30, Y(11.5), w - 60, Y(7.2) - Y(11.5)); archPath(g, 30, Y(12), w - 60, Y(7.2) - Y(12)); g.fill();
    g.fillStyle = '#d8c7a0'; for (let x = 70; x < w - 60; x += 40) g.fillRect(x, Y(9.5), 6, Y(7.2) - Y(9.5));
  }, false),
  rail: () => canvasTex('rail', 256, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.fillStyle = '#1e2420';
    g.fillRect(0, 10, w, 4); g.fillRect(0, h - 14, w, 4);
    for (let x = 2; x < w; x += 8) { g.fillRect(x, 4, 2.5, h - 4); g.beginPath(); g.moveTo(x - 1.5, 6); g.lineTo(x + 1.25, 0); g.lineTo(x + 4, 6); g.fill(); }
  }),
};
function nhmBase(g, w, h, r, metres) {
  g.fillStyle = '#d9c59c'; g.fillRect(0, 0, w, h);
  const pm = h / metres;
  for (let m = 0; m < metres; m += 0.55) for (let x = ((m / 0.55) | 0) % 2 * 20; x < w; x += 40) shade(g, x, h - (m + 0.55) * pm, 40, 0.55 * pm, (r() - 0.5) * 0.08);
  for (let m = 0.9; m < metres; m += 1.1) { g.fillStyle = '#8796a2'; g.fillRect(0, h - m * pm - 0.24 * pm, w, 0.24 * pm); }
  for (let m = 0; m < metres; m += 0.55) shade(g, 0, h - m * pm, w, 1, -0.12);
  speckle(g, w, h, r, w * h / 80, 0.05);
}

// ---------------------------------------------------------------- materials
const MATS = {};
const lam = (o) => new THREE.MeshLambertMaterial(o);
const bulbMat = (t, i = 0.55) => lam({ map: t.map, emissive: 0xffd7a0, emissiveMap: t.emi, emissiveIntensity: i });
const MAT_DEFS = {
  rahWall: () => lam({ map: T.rahWall() }),
  rahPorch: () => lam({ map: T.rahPorch() }),
  rahDrum: () => lam({ map: T.rahDrum() }),
  rahDome: () => new THREE.MeshPhongMaterial({ map: T.rahDome(), specular: 0x3a4440, shininess: 20 }),
  buff: () => lam({ color: 0xdcc092 }),
  brick: () => lam({ color: 0xa5503a }),
  lead: () => lam({ map: T.lead() }),
  slate: () => lam({ map: T.slate() }),
  grass: () => lam({ map: T.grass() }),
  paving: () => lam({ map: T.paving() }),
  amGranite: () => lam({ map: T.amGranite() }),
  amFrieze: () => lam({ map: T.amFrieze() }),
  amGable: () => lam({ map: T.amGable() }),
  amShaft: () => lam({ map: T.amShaft() }),
  amVault: () => lam({ map: T.amVault() }),
  amRoof: () => lam({ map: T.amRoof() }),
  amTier: () => new THREE.MeshPhongMaterial({ map: T.amTier(), specular: 0x6a5a30, shininess: 30 }),
  amSpire: () => new THREE.MeshPhongMaterial({ map: T.amSpire(), specular: 0x6a5a30, shininess: 30 }),
  stone: () => lam({ color: 0xe3ddd0 }),
  marble: () => lam({ color: 0xf0ede6 }),
  pinkGranite: () => new THREE.MeshPhongMaterial({ color: 0x8c4a42, specular: 0x554444, shininess: 50 }),
  gold: () => new THREE.MeshPhongMaterial({ color: 0xdcaa3c, specular: 0xffe7a0, shininess: 60, emissive: 0x2a1c04 }),
  hdFacade: () => bulbMat(T.hdFacade()),
  hdTower: () => bulbMat(T.hdTower()),
  hdDrum: () => bulbMat(T.hdDrum()),
  hdDome: () => bulbMat(T.hdDome(), 0.45),
  hdBuff: () => lam({ color: 0xe6caa0 }),
  hdTerra: () => lam({ color: 0xb85a3b }),
  hdAwning: () => lam({ color: 0x1d4b36, side: THREE.DoubleSide }),
  hdGreen: () => lam({ color: 0x4f7a6a }),
  nhmWall: () => lam({ map: T.nhmWall() }),
  nhmBands: () => lam({ map: T.nhmBands() }),
  nhmTower: () => lam({ map: T.nhmTower() }),
  nhmCentre: () => lam({ map: T.nhmCentre() }),
  nhmDoor: () => lam({ map: T.nhmDoor() }),
  nhmBlue: () => lam({ color: 0x7d8d99 }),
  nhmBuff: () => lam({ color: 0xe0cfa8 }),
  rail: () => lam({ map: T.rail(), alphaTest: 0.5, side: THREE.DoubleSide }),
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
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), nn = new THREE.Vector3(), t = new THREE.Vector3();
  for (let i = 0; i < n; i += 3) {
    a.fromArray(p, i * 3); b.fromArray(p, i * 3 + 3); c.fromArray(p, i * 3 + 6);
    nn.copy(b).sub(a).cross(t.copy(c).sub(a)).normalize();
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
// planar XY projection (call on untransformed, prepped geometry)
function planarUV(g, ox, oy, sx, sy) {
  const p = g.attributes.position.array, uv = new Float32Array(p.length / 3 * 2);
  for (let i = 0; i < p.length / 3; i++) { uv[i * 2] = (p[i * 3] - ox) / sx; uv[i * 2 + 1] = (p[i * 3 + 1] - oy) / sy; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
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
function pyramid(hx, hz, h, x, y, z, seg = 4) {
  const g = new THREE.ConeGeometry(Math.SQRT2, h, seg, 1);
  if (seg === 4) g.rotateY(PI / 4);
  g.scale(hx, 1, hz); g.translate(x, y + h / 2, z); return g;
}
// gable (triangular prism) roof, ridge along Z (or X), base at y
function gable(len, width, h, x, y, z, alongX = false) {
  const sh = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2); if (alongX) g.rotateY(PI / 2); g.translate(x, y, z); return g;
}
// truncated hip roof / mansard over rect [x0,x1]x[z0,z1] from y0, sides slope in by `inset` over height h
function frustum(x0, z0, x1, z1, y0, inset, h) {
  const y1 = y0 + h;
  const B = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]], Tt = [[x0 + inset, z0 + inset], [x1 - inset, z0 + inset], [x1 - inset, z1 - inset], [x0 + inset, z1 - inset]];
  const pos = [];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const a = [B[i][0], y0, B[i][1]], b = [B[j][0], y0, B[j][1]], c = [Tt[j][0], y1, Tt[j][1]], d = [Tt[i][0], y1, Tt[i][1]];
    pos.push(...a, ...c, ...b, ...a, ...d, ...c);
  }
  pos.push(Tt[0][0], y1, Tt[0][1], Tt[2][0], y1, Tt[2][1], Tt[1][0], y1, Tt[1][1], Tt[0][0], y1, Tt[0][1], Tt[3][0], y1, Tt[3][1], Tt[2][0], y1, Tt[2][1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals(); return g;
}
const _up = new THREE.Vector3(0, 1, 0);
function limb(a, b, r1, r2, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A); const len = d.length();
  const g = new THREE.CylinderGeometry(r2, r1, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()));
  const m = A.add(B).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); return g;
}
function shapeFrom(pts, holes = []) {
  const s = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  for (const h of holes) s.holes.push(new THREE.Path(h.map(p => new THREE.Vector2(p[0], p[1]))));
  return s;
}
function extrude(pts, depth, holes) { return new THREE.ExtrudeGeometry(shapeFrom(pts, holes), { depth, bevelEnabled: false, curveSegments: 4 }); }
// semicircle from (-r,yc) over the top to (r,yc)
function semi(r, yc, n = 12, cx = 0) { const o = []; for (let i = 0; i <= n; i++) { const a = PI - PI * i / n; o.push([cx + r * Math.cos(a), yc + r * Math.sin(a)]); } return o; }

class Kit {
  constructor() { this.parts = {}; }
  add(key, geo, uv) {
    const g = prep(geo);
    if (uv) { if (uv.c) constUV(g, uv.c[0], uv.c[1]); else boxUV(g, uv); }
    (this.parts[key] || (this.parts[key] = [])).push(g);
    return g;
  }
  build(group) {
    for (const key of Object.keys(this.parts)) {
      const geo = mergeGeometries(this.parts[key], false);
      geo.computeBoundingSphere(); geo.computeBoundingBox();
      const m = new THREE.Mesh(geo, mat(key)); m.name = key;
      m.matrixAutoUpdate = false; m.updateMatrix();
      group.add(m);
    }
    return group;
  }
}
function newGroup(name) { const g = new THREE.Group(); g.name = name; g.userData.landmark = name; return g; }
const alignU = (x0, su) => -(x0 / su - Math.floor(x0 / su));

// ====================================================================== 1. ROYAL ALBERT HALL
export function createRoyalAlbertHall() {
  const k = new Kit(); const grp = newGroup('RoyalAlbertHall');
  const A = 41.5, Bz = 36, WH = 26, SEG = 96;
  const ell = (g) => { g.scale(A, 1, Bz); return g; };
  // elliptical wall (40 bays)
  const wall = new THREE.CylinderGeometry(1, 1, WH, SEG, 1, true); scaleUV(wall, 40, 1);
  k.add('rahWall', ell(xf(wall, 0, WH / 2, 0)));
  // projecting cornice + plinth rings (closed, caps hidden inside)
  const cor = new THREE.CylinderGeometry(1.014, 1.006, 0.9, SEG, 1, true); k.add('buff', ell(xf(cor, 0, 23.75, 0)), { c: [0, 0] });
  const pl = new THREE.CylinderGeometry(1.012, 1.016, 1.2, SEG, 1, true); k.add('buff', ell(xf(pl, 0, 0.6, 0)), { c: [0, 0] });
  // band courses for relief
  for (const y of [8.55, 17.4]) { const b = new THREE.CylinderGeometry(1.008, 1.008, 0.8, SEG, 1, true); k.add('buff', ell(xf(b, 0, y, 0)), { c: [0, 0] }); }
  // flat roof ring, drum and the shallow ribbed glass-and-iron dome
  k.add('lead', ell(lathe([[1.0, WH], [0.935, WH + 0.25]], SEG)));
  const drum = new THREE.LatheGeometry([new THREE.Vector2(0.935, WH + 0.25), new THREE.Vector2(0.935, WH + 2.4)], SEG); scaleUV(drum, 48, 1);
  k.add('rahDrum', ell(drum));
  k.add('lead', ell(lathe([[0.945, WH + 2.4], [0.945, WH + 2.75], [0.925, WH + 2.8]], SEG)));
  const prof = []; const DY = WH + 2.8, DH = 11.2;
  for (let i = 0; i <= 14; i++) { const rr = 0.925 * (1 - i / 14) + 0.07 * (i / 14); const t = 1 - (rr / 0.925) ** 2; prof.push(new THREE.Vector2(rr, DY + DH * Math.pow(t, 0.8))); }
  const dome = new THREE.LatheGeometry(prof, SEG); scaleUV(dome, 6, 1);
  k.add('rahDome', ell(dome));
  // crown vent / lantern ring
  k.add('lead', ell(lathe([[0.075, DY + DH - 0.05], [0.075, DY + DH + 0.8], [0.05, DY + DH + 1.1], [0.0, DY + DH + 1.3]], 24)));
  // ---- north porch (+Z): three arches, upper windows, pediment
  const PZ0 = 30, PZ1 = 43.5, PW = 11, PH = 17;
  const porch = boxMM(-PW, 0, PZ0, PW, PH, PZ1);
  k.add('rahPorch', porch, { su: 22, sv: 17, u0: 0.5 });
  k.add('buff', boxMM(-PW - 0.4, PH - 1.1, PZ0, PW + 0.4, PH, PZ1 + 0.4), { c: [0, 0] });
  const ped = extrude([[-PW - 0.4, 0], [PW + 0.4, 0], [0, 4.2]], 0.8);
  k.add('buff', xf(ped, 0, PH, PZ1 - 0.6), { c: [0, 0] });
  k.add('lead', gable(PZ1 - PZ0 - 0.6, 2 * PW + 0.6, 4.0, 0, PH, (PZ0 + PZ1) / 2 - 0.4), { su: 4, sv: 4 });
  k.add('buff', boxMM(-PW - 0.6, 0, PZ1 - 0.2, -PW + 0.9, PH - 1.1, PZ1 + 0.5), { c: [0, 0] });
  k.add('buff', boxMM(PW - 0.9, 0, PZ1 - 0.2, PW + 0.6, PH - 1.1, PZ1 + 0.5), { c: [0, 0] });
  // ---- east / west porches (smaller)
  for (const s of [-1, 1]) {
    k.add('rahWall', boxMM(s > 0 ? 37 : -44.5, 0, -7, s > 0 ? 44.5 : -37, 13, 7), { su: 6.1, sv: 26, u0: 0.5 });
    k.add('buff', boxMM(s > 0 ? 36.8 : -44.9, 13, -7.4, s > 0 ? 44.9 : -36.8, 14, 7.4), { c: [0, 0] });
    k.add('lead', gable(14, 8, 2.4, s * 41, 14, 0), { su: 4, sv: 4 });
  }
  return k.build(grp);
}

// ====================================================================== 2. ALBERT MEMORIAL
function seatedAlbert(k, key, y0) {
  k.add(key, boxMM(-1.15, y0, -1.1, 1.15, y0 + 1.7, 0.9));            // seat / robe
  k.add(key, boxMM(-1.05, y0 + 1.5, -0.2, 1.05, y0 + 2.15, 1.75));    // thighs / lap
  k.add(key, xf(new THREE.CylinderGeometry(0.95, 1.2, 1.9, 10), 0, y0 + 0.95, 1.45)); // robe falling over shins
  k.add(key, xf(new THREE.CylinderGeometry(0.72, 0.92, 2.1, 10), 0, y0 + 3.1, -0.25));  // torso
  k.add(key, boxMM(-1.1, y0 + 3.6, -0.75, 1.1, y0 + 4.2, 0.25));      // shoulders + cloak
  k.add(key, xf(new THREE.CylinderGeometry(0.2, 0.25, 0.35, 8), 0, y0 + 4.35, -0.2));
  k.add(key, sph(0.42, 0, y0 + 4.8, -0.15, 10, 8));                    // head
  k.add(key, limb([0.95, y0 + 3.9, -0.2], [1.0, y0 + 2.7, 0.6], 0.25, 0.22));
  k.add(key, limb([1.0, y0 + 2.7, 0.6], [0.6, y0 + 2.4, 1.5], 0.22, 0.18));
  k.add(key, limb([-0.95, y0 + 3.9, -0.2], [-1.05, y0 + 2.8, 0.5], 0.25, 0.22));
  k.add(key, limb([-1.05, y0 + 2.8, 0.5], [-0.5, y0 + 2.5, 1.3], 0.22, 0.18));
  k.add(key, boxMM(-0.8, y0 + 2.3, 1.1, -0.1, y0 + 2.45, 1.7));        // the catalogue
  k.add(key, xf(new THREE.ConeGeometry(1.25, 3.2, 10, 1, true), 0, y0 + 2.4, -0.6)); // cloak behind
  k.add(key, boxMM(-0.75, y0, 1.4, -0.15, y0 + 0.35, 2.15)); k.add(key, boxMM(0.15, y0, 1.4, 0.75, y0 + 0.35, 2.15)); // feet
}
function standing(k, key, x, y, z, hh, ry = 0) {
  k.add(key, xf(new THREE.CylinderGeometry(hh * 0.12, hh * 0.2, hh * 0.78, 8), x, y + hh * 0.39, z));
  k.add(key, sph(hh * 0.09, x, y + hh * 0.88, z, 8, 6));
  k.add(key, limb([x, y + hh * 0.7, z], [x + Math.sin(ry) * hh * 0.3, y + hh * 0.55, z + Math.cos(ry) * hh * 0.3], hh * 0.06, hh * 0.05, 5));
}
// stylised "continent" sculpture group: a great animal with a rider and attendant figures
function continentGroup(k, cx, cz, kind) {
  k.add('amGranite', boxMM(cx - 2.9, 0, cz - 2.9, cx + 2.9, 2.3, cz + 2.9), { su: 4, sv: 4 });
  k.add('marble', boxMM(cx - 2.7, 2.3, cz - 2.7, cx + 2.7, 2.8, cz + 2.7));
  const ang = Math.atan2(cx, cz); // animal faces outward diagonally
  const add = (geo) => { geo.rotateY(ang); geo.translate(cx, 0, cz); k.add('marble', geo); };
  const big = kind === 0 ? 1.25 : 1;
  const by = 2.8 + 1.5 * big;
  add(boxMM(-0.85 * big, by - 0.1, -1.6 * big, 0.85 * big, by + 1.5 * big, 1.5 * big));         // body
  for (const [lx, lz] of [[-0.55, -1.1], [0.55, -1.1], [-0.55, 1.0], [0.55, 1.0]]) add(cyl(0.28 * big, 0.3 * big, by - 2.8 + 0.2, 6, lx * big, 2.8, lz * big));
  if (kind === 0) { add(boxMM(-0.75, by + 0.3, 1.5, 0.75, by + 1.9, 2.4)); add(limb([0, by + 0.6, 2.3], [0, 3.0, 2.7], 0.25, 0.15)); add(boxMM(-1.1, by + 0.5, 1.6, 1.1, by + 1.7, 1.8)); }
  if (kind === 1) { add(boxMM(-0.45, by + 0.4, 1.4, 0.45, by + 1.4, 2.3)); add(limb([-0.4, by + 1.3, 2.0], [-0.9, by + 1.9, 2.1], 0.1, 0.05, 4)); add(limb([0.4, by + 1.3, 2.0], [0.9, by + 1.9, 2.1], 0.1, 0.05, 4)); }
  if (kind === 2) { add(sph(0.75, 0, by + 1.6, -0.1, 8, 6)); add(limb([0, by + 1.0, 1.3], [0, by + 2.3, 2.2], 0.3, 0.22)); add(boxMM(-0.25, by + 2.1, 2.0, 0.25, by + 2.6, 2.8)); }
  if (kind === 3) { add(boxMM(-0.95, by + 0.4, 0.4, 0.95, by + 2.1, 1.6)); add(boxMM(-0.5, by + 0.1, 1.4, 0.5, by + 1.2, 2.3)); }
  // rider seated on the animal
  add(xf(new THREE.CylinderGeometry(0.35, 0.55, 1.3, 8), 0, by + 1.5 * big + 0.65 + (kind === 2 ? 0.5 : 0), 0));
  add(sph(0.3, 0, by + 1.5 * big + 1.55 + (kind === 2 ? 0.5 : 0), 0, 8, 6));
  // attendant figures at the corners of the plinth
  for (const [fx, fz] of [[-2.0, 1.9], [2.0, 1.9], [-2.0, -1.9], [2.0, -1.9]]) {
    const g = new THREE.CylinderGeometry(0.3, 0.5, 2.0, 8); g.translate(fx, 3.8, fz); add(g);
    add(sph(0.27, fx, 5.05, fz, 8, 6));
  }
}
export function createAlbertMemorial() {
  const k = new Kit(); const grp = newGroup('AlbertMemorial');
  const G = { su: 4, sv: 4 };
  // stepped granite platform
  k.add('amGranite', boxMM(-20, 0, -20, 20, 0.5, 20), G);
  for (let i = 0; i < 7; i++) { const hw = 15.5 - i * 0.8; k.add('amGranite', boxMM(-hw, 0.5 + i * 0.45, -hw, hw, 0.95 + i * 0.45, hw), G); }
  const PT = 0.5 + 7 * 0.45; // 3.65
  // Parnassus frieze podium
  k.add('amGranite', boxMM(-9.5, PT, -9.5, 9.5, PT + 0.5, 9.5), G);
  k.add('amFrieze', boxMM(-9, PT + 0.5, -9, 9, PT + 3.0, 9), { su: 9, sv: 2.5, v0: PT + 0.5, u0: 0 });
  k.add('amGranite', boxMM(-9.5, PT + 3.0, -9.5, 9.5, PT + 3.5, 9.5), G);
  const DK = PT + 3.5; // 7.15 canopy deck
  // continents at the outer corners
  continentGroup(k, -17, 17, 0); continentGroup(k, 17, 17, 1); continentGroup(k, 17, -17, 2); continentGroup(k, -17, -17, 3);
  // industries at the podium corners (small groups)
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 8.2, z = sz * 8.2;
    k.add('marble', boxMM(x - 0.9, DK, z - 0.9, x + 0.9, DK + 0.7, z + 0.9));
    standing(k, 'marble', x, DK + 0.7, z, 2.4, Math.atan2(sx, sz));
    k.add('marble', boxMM(x + sx * 0.2 - 0.5, DK + 0.7, z - sz * 0.6 - 0.4, x + sx * 0.2 + 0.5, DK + 1.6, z - sz * 0.6 + 0.4));
  }
  // ---- canopy piers (clustered polished granite columns, gilt capitals)
  const CP = 5.9, COLTOP = 16.4;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * CP, z = sz * CP;
    k.add('amGranite', boxMM(x - 1.2, DK, z - 1.2, x + 1.2, DK + 0.8, z + 1.2), G);
    k.add('stone', boxMM(x - 0.7, DK + 0.8, z - 0.7, x + 0.7, COLTOP + 0.6, z + 0.7));
    for (const [ox, oz] of [[-0.75, -0.75], [0.75, -0.75], [-0.75, 0.75], [0.75, 0.75]]) {
      k.add('pinkGranite', cyl(0.4, 0.42, COLTOP - DK - 1.4, 10, x + ox, DK + 1.4, z + oz));
      k.add('gold', cyl(0.52, 0.52, 0.6, 10, x + ox, DK + 0.8, z + oz));
      k.add('gold', cyl(0.65, 0.42, 0.8, 10, x + ox, COLTOP, z + oz));
    }
    k.add('gold', boxMM(x - 1.35, COLTOP + 0.8, z - 1.35, x + 1.35, COLTOP + 1.2, z + 1.35));
  }
  // ---- four gabled arch faces (pointed arch, gilt mosaic gable)
  const c = 3.9, R = 8.9, aTop = Math.atan2(8, -c);
  const gpts = [[-6.8, 17], [-5, 17]];
  for (let i = 1; i <= 10; i++) { const a = PI - (PI - aTop) * i / 10; gpts.push([c + R * Math.cos(a), 17 + R * Math.sin(a)]); }
  for (let i = 9; i >= 0; i--) { const a = PI - (PI - aTop) * i / 10; gpts.push([-(c + R * Math.cos(a)), 17 + R * Math.sin(a)]); }
  gpts.push([6.8, 17], [6.8, 22.6], [0, 30.5], [-6.8, 22.6]);
  for (let f = 0; f < 4; f++) {
    const g = prep(extrude(gpts, 1.3)); planarUV(g, -6.8, 17, 13.6, 13.5);
    g.translate(0, 0, 5.5); g.rotateY(f * PI / 2); k.add('amGable', g);
    // apex finial + gilt cresting along the base of the gable
    const fin = new THREE.ConeGeometry(0.35, 2.4, 6); fin.translate(0, 31.6, 6.3); fin.rotateY(f * PI / 2); k.add('gold', fin);
    const ball = new THREE.SphereGeometry(0.4, 8, 6); ball.translate(0, 30.6, 6.3); ball.rotateY(f * PI / 2); k.add('gold', ball);
  }
  // vault ceiling (blue & gold mosaic) and cross-gabled roof
  k.add('amVault', boxMM(-5.6, 24.2, -5.6, 5.6, 24.6, 5.6), { su: 11.2, top: null });
  k.add('amRoof', gable(11.4, 13.0, 7.2, 0, 22.6, 0), { su: 4, sv: 4 });
  k.add('amRoof', gable(11.4, 13.0, 7.2, 0, 22.6, 0, true), { su: 4, sv: 4 });
  k.add('stone', boxMM(-6.8, 21.8, -5.6, 6.8, 22.6, 5.6));
  // corner pinnacles with tabernacles
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 6.6, z = sz * 6.6;
    k.add('amShaft', boxMM(x - 0.9, COLTOP + 1.2, z - 0.9, x + 0.9, 26.5, z + 0.9), { su: 1.8, sv: 26.5 - COLTOP - 1.2, v0: COLTOP + 1.2, u0: 0.5 });
    k.add('gold', boxMM(x - 1.05, 26.5, z - 1.05, x + 1.05, 26.9, z + 1.05));
    for (const [ox, oz] of [[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]]) k.add('stone', cyl(0.12, 0.12, 2.4, 5, x + ox, 26.9, z + oz));
    standing(k, 'gold', x, 26.9, z, 2.0, Math.atan2(sx, sz));
    k.add('gold', boxMM(x - 1.0, 29.3, z - 1.0, x + 1.0, 29.7, z + 1.0));
    k.add('amSpire', pyramid(0.9, 0.9, 5.2, x, 29.7, z), { su: 2, sv: 6 });
    k.add('gold', sph(0.3, x, 35.1, z, 6, 5));
  }
  // ---- central spire
  k.add('amTier', boxMM(-3, 28.5, -3, 3, 33, 3), { su: 6, sv: 4.5, v0: 28.5, u0: 0.5 });
  k.add('gold', boxMM(-3.5, 33, -3.5, 3.5, 33.6, 3.5));
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * 2 * PI + PI / 8, x = Math.sin(a) * 3.0, z = Math.cos(a) * 3.0;
    standing(k, 'gold', x, 33.6, z, 2.3, a);
    k.add('gold', limb([x, 35.3, z], [x * 1.12, 36.6, z * 1.12], 0.15, 0.05, 4)); // wings
  }
  const t2 = new THREE.CylinderGeometry(2.3, 2.3, 3.6, 8, 1); scaleUV(t2, 2, 1); k.add('amTier', xf(t2, 0, 35.4, 0, PI / 8));
  k.add('gold', cyl(2.7, 2.7, 0.5, 8, 0, 37.2, 0, PI / 8));
  k.add('gold', cyl(1.95, 2.1, 2.0, 8, 0, 37.7, 0, PI / 8));
  const sp = new THREE.CylinderGeometry(0.12, 1.95, 11, 8, 1); scaleUV(sp, 1, 1); k.add('amSpire', xf(sp, 0, 45.2, 0, PI / 8));
  for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; for (const t of [0.15, 0.4, 0.65]) k.add('gold', sph(0.28 - t * 0.2, Math.sin(a) * 2.0 * (1 - t), 39.7 + 11 * t, Math.cos(a) * 2.0 * (1 - t), 5, 4)); }
  k.add('gold', sph(0.55, 0, 51.1, 0, 10, 8));
  k.add('gold', boxMM(-0.13, 51.5, -0.13, 0.13, 54, 0.13));
  k.add('gold', boxMM(-0.75, 52.8, -0.13, 0.75, 53.1, 0.13));
  // ---- statue of the Prince Consort
  k.add('stone', boxMM(-1.8, DK, -1.8, 1.8, DK + 0.4, 1.8));
  k.add('amGranite', boxMM(-1.5, DK + 0.4, -1.5, 1.5, DK + 2.2, 1.5), G);
  seatedAlbert(k, 'gold', DK + 2.2);
  return k.build(grp);
}

// ====================================================================== 3. HARRODS
export function createHarrods() {
  const k = new Kit(); const grp = newGroup('Harrods');
  const BW = 110 / 14, ZF = 29.5, H = 28;
  const F = { su: BW, sv: H };
  k.add('hdFacade', boxMM(-55, 0, -28.5, 55, H, ZF), F);
  // central projection + end pavilions
  k.add('hdFacade', boxMM(-BW, 0, ZF - 1, BW, H, ZF + 0.8), F);
  for (const s of [-1, 1]) k.add('hdFacade', boxMM(s > 0 ? 55 - BW : -55.6, 0, ZF - 2, s > 0 ? 55.6 : -55 + BW, H, ZF + 0.8), { su: BW, sv: H, u0: s > 0 ? 0 : 0 });
  // mansard roof + dormers
  k.add('slate', frustum(-54.6, -28.1, 54.6, ZF - 0.4, H, 3.2, 4.2), { su: 4, sv: 4 });
  for (let i = 1; i < 13; i++) {
    if (i === 6 || i === 7 || i === 2 || i === 11) continue;
    const x = -55 + (i + 0.5) * BW;
    k.add('hdBuff', boxMM(x - 1.2, H, ZF - 1.6, x + 1.2, H + 2.6, ZF - 0.6), { c: [0, 0] });
    k.add('slate', gable(1.4, 2.8, 1.1, x, H + 2.6, ZF - 1.0), { su: 4, sv: 4 });
    k.add('hdTerra', boxMM(x - 0.7, H + 0.4, ZF - 0.58, x + 0.7, H + 2.0, ZF - 0.55), { c: [0, 0] });
  }
  // decorative gabled attic pavilions
  for (const s of [-1, 1]) {
    const x = s * 4.5 * BW;
    k.add('hdFacade', boxMM(x - BW / 2, H, ZF - 2.5, x + BW / 2, H + 3.2, ZF + 0.3), { su: BW, sv: H, v0: 4.4 });
    const gp = extrude([[-BW / 2 - 0.3, 0], [BW / 2 + 0.3, 0], [BW / 2 + 0.3, 0.6], [0, 3.0], [-BW / 2 - 0.3, 0.6]], 3.2);
    k.add('hdBuff', xf(gp, x, H + 3.2, ZF - 2.8), { c: [0, 0] });
    k.add('hdBuff', sph(0.5, x, H + 6.6, ZF - 0.2, 8, 6));
    for (const dx of [-1, 1]) k.add('hdBuff', cyl(0.35, 0.45, 1.6, 8, x + dx * (BW / 2), H + 3.8, ZF + 0.1));
  }
  // ---- central tower, drum, dome and lantern
  const TZ = ZF - 6, TH = H + 7; // tower stage top 35
  k.add('hdTower', boxMM(-6.5, H, TZ - 6, 6.5, TH, TZ + 6.4), { su: 13, sv: 7, v0: H, u0: 0.5 });
  k.add('hdBuff', boxMM(-7.1, TH, TZ - 6.6, 7.1, TH + 0.7, TZ + 7.0), { c: [0, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const x = sx * 6.3, z = TZ + 0.2 + sz * 6.3;
    k.add('hdBuff', cyl(0.55, 0.7, 1.2, 8, x, TH + 0.7, z));
    k.add('hdBuff', sph(0.6, x, TH + 2.3, z, 8, 6));
    k.add('hdGreen', cyl(0.05, 0.3, 0.9, 6, x, TH + 2.7, z));
  }
  const DRY = TH + 0.7;
  const drum = new THREE.CylinderGeometry(5.0, 5.2, 2.4, 16, 1, true); scaleUV(drum, 8, 1);
  k.add('hdDrum', xf(drum, 0, DRY + 1.2, TZ, PI / 16));
  k.add('hdBuff', cyl(5.6, 5.6, 0.5, 16, 0, DRY + 2.4, TZ));
  const dp = [[5.4, 0], [5.3, 0.8], [5.0, 1.9], [4.4, 3.0], [3.5, 4.0], [2.4, 4.7], [1.4, 5.1], [1.1, 5.2]].map(([r, y]) => [r, y * 0.8]);
  const dome = new THREE.LatheGeometry(dp.map(p => new THREE.Vector2(p[0], p[1])), 16); scaleUV(dome, 4, 1);
  k.add('hdDome', xf(dome, 0, DRY + 2.9, TZ));
  const LY = DRY + 2.9 + 4.1;
  k.add('hdBuff', cyl(1.25, 1.25, 1.6, 8, 0, LY, TZ));
  for (let i = 0; i < 8; i++) { const a = i / 8 * 2 * PI; k.add('hdBuff', cyl(0.14, 0.14, 1.6, 5, Math.sin(a) * 1.4, LY, TZ + Math.cos(a) * 1.4)); }
  k.add('hdGreen', lathe([[1.6, 0], [1.4, 0.4], [0.9, 0.9], [0.3, 1.3], [0, 1.4]], 8, 0, LY + 1.6, TZ));
  k.add('gold', cyl(0.06, 0.18, 1.2, 6, 0, LY + 2.9, TZ));
  k.add('gold', sph(0.22, 0, LY + 4.2, TZ, 8, 6));
  // ---- corner turrets
  for (const s of [-1, 1]) {
    const x = s * 51.6, z = ZF - 3;
    const td = new THREE.CylinderGeometry(3.0, 3.2, 4.2, 12, 1, true); scaleUV(td, 6, 1);
    k.add('hdDrum', xf(td, x, H + 2.1, z));
    k.add('hdBuff', cyl(3.6, 3.6, 0.5, 12, x, H + 4.2, z));
    const tdm = new THREE.LatheGeometry(dp.map(p => new THREE.Vector2(p[0] * 0.62, p[1] * 0.62)), 12); scaleUV(tdm, 3, 1);
    k.add('hdDome', xf(tdm, x, H + 4.7, z));
    k.add('hdBuff', cyl(0.6, 0.6, 1.0, 8, x, H + 7.9, z));
    k.add('hdGreen', cyl(0.05, 0.75, 1.4, 8, x, H + 8.9, z));
    k.add('gold', sph(0.18, x, H + 10.4, z, 6, 5));
  }
  // ---- green awnings over the display windows
  for (let i = 0; i < 14; i++) {
    const x = -55 + (i + 0.5) * BW;
    const zf = (i === 6 || i === 7) ? ZF + 0.8 : (i === 0 || i === 13) ? ZF + 0.8 : ZF;
    const aw = new THREE.BoxGeometry(BW - 1.0, 0.08, 1.7); aw.rotateX(0.5); aw.translate(x, 4.85, zf + 0.75);
    k.add('hdAwning', aw, { c: [0, 0] });
    k.add('hdAwning', boxMM(x - (BW - 1.0) / 2, 4.05, zf + 1.48, x + (BW - 1.0) / 2, 4.47, zf + 1.53), { c: [0, 0] });
  }
  // side-street awnings
  for (const s of [-1, 1]) for (let i = 0; i < 6; i++) {
    const z = ZF - 4 - (i + 0.5) * BW;
    const aw = new THREE.BoxGeometry(1.3, 0.08, BW - 1.0); aw.rotateZ(-0.5 * s); aw.translate(s * 55.4, 4.85, z);
    k.add('hdAwning', aw, { c: [0, 0] });
  }
  return k.build(grp);
}

// ====================================================================== 4. NATURAL HISTORY MUSEUM
export function createNaturalHistoryMuseum() {
  const k = new Kit(); const grp = newGroup('NaturalHistoryMuseum');
  const ZW = 22, WH = 22;
  const S = { su: 4, sv: 4 };
  const wallBox = (x0, z0, x1, z1, h, su = 6.5) => {
    k.add('nhmWall', boxMM(x0, 0, z0, x1, Math.min(h, WH), z1), { su, sv: WH, u0: alignU(x0, su) });
    if (h > WH) k.add('nhmBands', boxMM(x0, WH, z0, x1, h, z1), { su: 4, sv: 4.4, v0: WH });
  };
  for (const s of [-1, 1]) {
    const xa = s > 0 ? 20 : -85, xb = s > 0 ? 85 : -20;
    // long wings
    wallBox(xa, 2, xb, ZW, WH);
    k.add('nhmBands', boxMM(xa, WH, ZW - 0.6, xb, WH + 1.0, ZW + 0.2), { su: 4, sv: 4.4, v0: WH });
    k.add('slate', gable(65, 19.6, 6.5, s * 52.5, WH, 12, true), S);
    // mid-wing pavilions
    const mx = s * 53;
    wallBox(mx - 6.5, 1, mx + 6.5, ZW + 1.6, 25, 6.5);
    k.add('nhmBlue', boxMM(mx - 6.9, 25, 0.6, mx + 6.9, 25.6, ZW + 2.0), { c: [0, 0] });
    k.add('slate', pyramid(7.2, 11.4, 9, mx, 25.6, (1 + ZW + 1.6) / 2), S);
    // end pavilions with tall pyramidal roofs
    const ex0 = s > 0 ? 84.5 : -100, ex1 = s > 0 ? 100 : -84.5;
    wallBox(ex0, -1, ex1, ZW + 2, 26.5, 8);
    k.add('nhmBlue', boxMM(ex0 - 0.35, 26.5, -1.4, ex1 + 0.35, 27.2, ZW + 2.4), { c: [0, 0] });
    k.add('slate', pyramid(8.1, 13.0, 15, (ex0 + ex1) / 2, 27.2, (ZW + 1) / 2), S);
    k.add('nhmBlue', cyl(0.1, 0.35, 3.0, 6, (ex0 + ex1) / 2, 41.5, (ZW + 1) / 2), { c: [0, 0] });
    // back ranges
    k.add('nhmBands', boxMM(s > 0 ? 20 : -60, 0, -28, s > 0 ? 60 : -20, 18, 2), { su: 4, sv: 4.4 });
    k.add('slate', gable(40, 30, 5, s * 40, 18, -13, true), S);
    // twin towers
    const tx = s * 15.5, tz = 21.5;
    k.add('nhmTower', boxMM(tx - 4.5, 0, tz - 4.5, tx + 4.5, 44, tz + 4.5), { su: 9, sv: 44, u0: alignU(tx - 4.5, 9) });
    k.add('nhmBlue', boxMM(tx - 4.9, 44, tz - 4.9, tx + 4.9, 44.7, tz + 4.9), { c: [0, 0] });
    k.add('slate', pyramid(4.6, 4.6, 13.5, tx, 44.7, tz), S);
    k.add('nhmBlue', cyl(0.08, 0.3, 1.6, 6, tx, 58.0, tz), { c: [0, 0] });
    for (const ox of [-1, 1]) for (const oz of [-1, 1]) {
      k.add('nhmBuff', cyl(0.55, 0.55, 2.0, 8, tx + ox * 4.3, 44.7, tz + oz * 4.3), { c: [0, 0] });
      k.add('slate', pyramid(0.6, 0.6, 2.8, tx + ox * 4.3, 46.7, tz + oz * 4.3, 8), S);
    }
  }
  // ---- centre block with the great round-arched portal
  const PZ = 26;
  const plate = [[-11, 0], [-6, 0], ...semi(6, 9, 14), [6, 0], [11, 0], [11, 26], [0, 33], [-11, 26]];
  const pg = prep(extrude(plate, 1.2)); planarUV(pg, -11, 0, 22, 33); pg.translate(0, 0, PZ); k.add('nhmCentre', pg);
  k.add('nhmWall', boxMM(-11, 0, 5, 11, 26, PZ - 4.2), { su: 5.5, sv: WH, u0: 0 });
  k.add('nhmBands', boxMM(-11, 15.2, PZ - 4.2, 11, 26, PZ), S);
  for (const s of [-1, 1]) k.add('nhmBands', boxMM(s > 0 ? 6 : -11, 0, PZ - 4.2, s > 0 ? 11 : -6, 15.2, PZ), S);
  k.add('slate', gable(22, 22.4, 7, 0, 26, 15.8), S);
  k.add('nhmBuff', cyl(0.5, 0.6, 2.6, 8, 0, 33, PZ + 0.6), { c: [0, 0] });
  k.add('nhmBuff', sph(0.45, 0, 36, PZ + 0.6, 8, 6), { c: [0, 0] });
  // recessed orders of the portal (alternating blue / buff)
  for (let i = 0; i < 4; i++) {
    const ro = 6 - i * 0.8, ri = ro - 0.8;
    const outer = [[-ro, 0], [-ro, 9], ...semi(ro, 9, 14).slice(1, -1), [ro, 9], [ro, 0]];
    const inner = [[ri, 0], [ri, 9], ...semi(ri, 9, 14).reverse().slice(1, -1), [-ri, 9], [-ri, 0]];
    const ring = extrude([...outer, ...inner], 1.05);
    k.add(i % 2 ? 'nhmBuff' : 'nhmBlue', xf(ring, 0, 0, PZ - 1.0 - i * 1.05), { c: [0, 0] });
    for (const s of [-1, 1]) k.add(i % 2 ? 'nhmBlue' : 'nhmBuff', cyl(0.28, 0.28, 7.5, 8, s * (ri + 0.1), 1.5, PZ - 0.5 - i * 1.05), { c: [0, 0] });
  }
  const dz = PZ - 4.2;
  const back = prep(extrude([[-2.8, 0], [2.8, 0], [2.8, 9], ...semi(2.8, 9, 10).reverse().slice(1, -1), [-2.8, 9]].reverse(), 0.3));
  planarUV(back, -2.8 - 0.2, 0, 6, 13); back.translate(0, 0, dz);
  k.add('nhmDoor', back);
  // steps up to the portal
  for (let i = 0; i < 5; i++) k.add('paving', boxMM(-9 + i * 0.15, 0, dz, 9 - i * 0.15, (i + 1) * 0.3, 32.5 - i * 1.1), S);
  // Hintze Hall behind the centre
  k.add('nhmBands', boxMM(-14, 0, -32, 14, 24, 5), { su: 4, sv: 4.4 });
  k.add('slate', gable(37, 29, 10, 0, 24, -13.5), S);
  // ---- front lawns, path and railings
  for (const s of [-1, 1]) {
    k.add('grass', boxMM(s > 0 ? 9.5 : -100, 0, ZW + 2.2, s > 0 ? 100 : -9.5, 0.08, 33.6), { su: 8, sv: 8 });
    const rl = 90.5;
    const pl = new THREE.PlaneGeometry(rl, 1.8); scaleUV(pl, rl / 3, 1);
    k.add('rail', xf(pl, s * (9.5 + rl / 2), 0.95, 33.8));
    k.add('nhmBuff', boxMM(s * 9.5 - 0.5, 0, 33.3, s * 9.5 + 0.5, 2.4, 34.0), { c: [0, 0] });
    k.add('nhmBlue', pyramid(0.55, 0.4, 0.6, s * 9.5, 2.4, 33.65), { c: [0, 0] });
  }
  k.add('paving', boxMM(-9.5, 0, 32.5, 9.5, 0.06, 34), S);
  return k.build(grp);
}
