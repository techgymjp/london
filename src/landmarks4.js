// landmarks4.js — procedural London landmarks, part 4: British Museum, St Pancras (Midland Grand
// Hotel + Barlow shed), King's Cross, Covent Garden Market, St Paul's Covent Garden, Camden High
// Street shops with giant facade sculptures, and the Camden Lock railway bridge.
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
function speckle(g, w, h, r, n, a, s = 2, x0 = 0, y0 = 0) {
  for (let i = 0; i < n; i++) shade(g, x0 + r() * w, y0 + r() * h, 1 + r() * s, 1 + r() * s, (r() - 0.5) * 2 * a);
}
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
  speckle(g, w, y1 - y0, r, w * (y1 - y0) / 60, 0.06, 2, 0, y0);
}
// brick bond inside a rectangle
function bricks(g, x0, y0, w, h, r, base, opt = {}) {
  const { course = 6, len = 18, mortar = 'rgba(235,225,205,0.35)', vary = 0.1, burnt = 0 } = opt;
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  g.fillStyle = base; g.fillRect(x0, y0, w, h);
  let row = 0;
  for (let y = y0; y < y0 + h; y += course, row++) {
    const off = (row % 2) * len / 2;
    for (let x = x0 - off; x < x0 + w; x += len) {
      shade(g, x, y, len, course, (r() - 0.5) * 2 * vary);
      if (burnt && r() < burnt) shade(g, x, y, len, course, -0.25);
    }
    g.fillStyle = mortar; g.fillRect(x0, y + course - 1, w, 1);
    for (let x = x0 - off; x < x0 + w; x += len) g.fillRect(x, y, 1, course);
  }
  g.restore();
}
function archPath(g, x, y, w, h) {
  const r = w / 2;
  g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r); g.arc(x + r, y + r, r, PI, 0); g.lineTo(x + w, y + h); g.closePath();
}
function lancetPath(g, x, y, w, h) {
  const r = w * 0.85;
  g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y + r * 0.9);
  g.quadraticCurveTo(x, y + r * 0.15, x + w / 2, y);
  g.quadraticCurveTo(x + w, y + r * 0.15, x + w, y + r * 0.9);
  g.lineTo(x + w, y + h); g.closePath();
}
function glassGrad(g, x, y, w, h, a = '#3d4a57', b = '#222a33', c = '#46525e') {
  const gr = g.createLinearGradient(x, y, x + w, y + h);
  gr.addColorStop(0, a); gr.addColorStop(0.5, b); gr.addColorStop(1, c);
  return gr;
}
function fitText(g, text, cx, cy, maxW, size, weight = 'bold', family = '"Arial Black", Arial, Helvetica, sans-serif') {
  let s = size; g.font = `${weight} ${s}px ${family}`;
  while (g.measureText(text).width > maxW && s > 6) { s -= 1; g.font = `${weight} ${s}px ${family}`; }
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, cx, cy);
  return s;
}
// sash window: frame + glass + glazing bars
function sash(g, x, y, w, h, frame = '#f2efe6', surround = null) {
  if (surround) { g.fillStyle = surround; g.fillRect(x - 5, y - 5, w + 10, h + 12); }
  g.fillStyle = frame; g.fillRect(x, y, w, h);
  g.fillStyle = glassGrad(g, x, y, w, h); g.fillRect(x + 3, y + 3, w - 6, h - 6);
  g.fillStyle = frame; g.fillRect(x, y + h / 2 - 2, w, 4); g.fillRect(x + w / 2 - 1.5, y, 3, h);
  shade(g, x + 4, y + 4, (w - 8) / 2 - 2, h / 2 - 8, 0.08);
  g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(x - 3, y + h, w + 6, 3);
}
function clockFace(g, c, R, { ring = '#c9a24a', face = '#f4f0e4', ink = '#222', roman = false } = {}) {
  g.fillStyle = ring; g.beginPath(); g.arc(c, c, R, 0, 2 * PI); g.fill();
  g.fillStyle = face; g.beginPath(); g.arc(c, c, R * 0.86, 0, 2 * PI); g.fill();
  g.fillStyle = ink;
  for (let i = 0; i < 12; i++) {
    g.save(); g.translate(c, c); g.rotate(i * PI / 6);
    if (roman) g.fillRect(-R * 0.05, -R * 0.8, R * 0.1, R * 0.2); else g.fillRect(-R * 0.03, -R * 0.8, R * 0.06, R * 0.16);
    g.restore();
  }
  g.strokeStyle = ink; g.lineCap = 'round';
  g.lineWidth = R * 0.07; g.beginPath(); g.moveTo(c, c); g.lineTo(c + R * 0.36, c - R * 0.28); g.stroke();
  g.lineWidth = R * 0.045; g.beginPath(); g.moveTo(c, c); g.lineTo(c - R * 0.1, c - R * 0.68); g.stroke();
  g.fillStyle = ink; g.beginPath(); g.arc(c, c, R * 0.05, 0, 2 * PI); g.fill();
}
function star(g, x, y, R, n = 5) {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) { const a = -PI / 2 + i * PI / n, rr = i % 2 ? R * 0.45 : R; g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
  g.closePath(); g.fill();
}

// ---------------------------------------------------------------- textures
const PORTLAND = '#ddd5c1';
const T = {
  // ---- generic
  slate: () => canvasTex('slate', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#545c66'; g.fillRect(0, 0, w, h);
    const rows = 10, rh = h / rows;
    for (let i = 0; i < rows; i++) {
      const off = (i % 2) * 8;
      for (let x = -off; x < w; x += 16) shade(g, x, i * rh, 16, rh, (r() - 0.5) * 0.16);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, i * rh + rh - 1.5, w, 1.5);
      for (let x = -off; x < w; x += 16) g.fillRect(x, i * rh, 1, rh);
    }
  }),
  lead: () => canvasTex('lead', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#80878c'; g.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { shade(g, x, 0, 3, h, 0.12); shade(g, x + 3, 0, 2, h, -0.12); }
    speckle(g, w, h, r, 800, 0.08);
  }),
  grass: () => canvasTex('grass', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#5f8040'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 3000, 0.12, 2);
    for (let x = 0; x < w; x += 32) shade(g, x, 0, 16, h, 0.04);
  }),
  paving: () => canvasTex('paving', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#b9b2a2'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) {
      let x = -r() * 60;
      while (x < w) { const sw = 40 + r() * 40; shade(g, x, y, sw, 32, (r() - 0.5) * 0.12); g.fillStyle = 'rgba(40,35,30,0.35)'; g.fillRect(x, y, 1.5, 32); x += sw; }
      g.fillStyle = 'rgba(40,35,30,0.35)'; g.fillRect(0, y, w, 1.5);
    }
    speckle(g, w, h, r, 2500, 0.08);
  }),
  setts: () => canvasTex('setts', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#6f6a64'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 12) {
      const off = (y / 12 % 2) * 9;
      for (let x = -off; x < w; x += 18) { const c = 105 + r() * 40 | 0; g.fillStyle = `rgb(${c},${c - 4},${c - 10})`; g.fillRect(x + 1, y + 1, 16, 10); }
    }
  }),
  clock: () => canvasTex('clock', 128, 128, (g, w) => clockFace(g, w / 2, 63), false),
  clockBlue: () => canvasTex('clockBlue', 128, 128, (g, w) => clockFace(g, w / 2, 63, { ring: '#c9a24a', face: '#1d2c4a', ink: '#e6c36a' }), false),
  rail: () => canvasTex('rail', 256, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#141414';
    g.fillRect(0, 22, w, 6); g.fillRect(0, h - 24, w, 6);
    for (let x = 4; x < w; x += 16) {
      g.fillStyle = '#141414'; g.fillRect(x, 10, 4, h - 10);
      g.fillStyle = '#b08d3a'; g.beginPath(); g.moveTo(x - 3, 13); g.lineTo(x + 2, 1); g.lineTo(x + 7, 13); g.closePath(); g.fill();
    }
    g.fillStyle = '#141414'; g.fillRect(0, h - 8, w, 8);
  }),

  // ---- British Museum
  bmStone: () => canvasTex('bmStone', 256, 256, (g, w, h, r) => ashlar(g, w, h, r, PORTLAND, 8, { vary: 0.05, mortar: 'rgba(90,80,60,0.14)' })),
  bmFlute: () => canvasTex('bmFlute', 256, 16, (g, w, h) => {
    g.fillStyle = '#e1d9c6'; g.fillRect(0, 0, w, h);
    const n = 24, fw = w / n;
    for (let i = 0; i < n; i++) {
      const x = i * fw;
      shade(g, x, 0, 2, h, -0.26); shade(g, x + 2, 0, fw * 0.3, h, -0.12); shade(g, x + fw * 0.55, 0, fw * 0.3, h, 0.1);
    }
  }),
  // wall behind the colonnade: 4.4 m bay x 13.2 m (y 1.8 .. 15)
  bmWall: () => canvasTex('bmWall', 256, 768, (g, w, h, r) => {
    ashlar(g, w, h, r, '#d6cdb8', 30, { vary: 0.05, mortar: 'rgba(90,80,60,0.16)' });
    const Y = (m) => h - m / 13.2 * h;
    // tall window with eared architrave + cornice hood
    g.fillStyle = '#e6dfcd'; g.fillRect(70, Y(8.2), 116, Y(1.0) - Y(8.2));
    g.fillRect(62, Y(8.2), 132, 18);
    g.fillStyle = glassGrad(g, 86, Y(7.6), 84, Y(1.4) - Y(7.6)); g.fillRect(86, Y(7.6), 84, Y(1.4) - Y(7.6));
    g.fillStyle = '#cfc6b0'; for (let i = 1; i < 4; i++) g.fillRect(86, Y(1.4) - i * (Y(1.4) - Y(7.6)) / 4, 84, 3);
    g.fillRect(126, Y(7.6), 4, Y(1.4) - Y(7.6));
    g.fillStyle = '#efe9da'; g.fillRect(56, Y(8.9), 144, Y(8.3) - Y(8.9));
    shade(g, 56, Y(8.3), 144, 6, -0.25);
    // upper small window
    g.fillStyle = '#e6dfcd'; g.fillRect(84, Y(12.2), 88, Y(9.6) - Y(12.2));
    g.fillStyle = glassGrad(g, 96, Y(11.8), 64, Y(10) - Y(11.8)); g.fillRect(96, Y(11.8), 64, Y(10) - Y(11.8));
    g.fillStyle = '#cfc6b0'; g.fillRect(126, Y(11.8), 4, Y(10) - Y(11.8));
    shade(g, 0, Y(0.5), w, Y(0) - Y(0.5), -0.12);
    // shadow under the entablature
    const gr = g.createLinearGradient(0, 0, 0, 90); gr.addColorStop(0, 'rgba(0,0,0,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, 90);
  }),
  bmDoor: () => canvasTex('bmDoor', 256, 256, (g, w, h, r) => {
    g.fillStyle = '#e8e1cf'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#efe9da'; g.fillRect(0, 0, w, 30); shade(g, 0, 30, w, 6, -0.25);
    g.fillStyle = '#2b2620'; g.fillRect(36, 48, w - 72, h - 48);
    g.fillStyle = '#4a3a28';
    for (const x of [44, w / 2 + 4]) for (const y of [58, 140]) g.fillRect(x, y, w / 2 - 52, 72);
    g.fillStyle = '#d0b060'; g.fillRect(w / 2 - 2, 48, 4, h - 48);
    speckle(g, w, h, r, 400, 0.05);
  }),
  // entablature band 4.4 m x 2.4 m: architrave (3 fasciae) + frieze
  bmEntab: () => canvasTex('bmEntab', 256, 128, (g, w, h, r) => {
    g.fillStyle = '#e3dcc9'; g.fillRect(0, 0, w, h);
    const Y = (m) => h - m / 2.4 * h;
    for (const [a, b, s] of [[0, 0.3, -0.04], [0.3, 0.6, 0.0], [0.6, 0.95, 0.05]]) { shade(g, 0, Y(b), w, Y(a) - Y(b), s); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, Y(b), w, 2); }
    g.fillStyle = '#efe8d6'; g.fillRect(0, Y(1.1), w, Y(0.95) - Y(1.1));
    shade(g, 0, Y(1.1), w, 3, -0.18);
    g.fillStyle = '#e9e2d0'; g.fillRect(0, Y(2.4), w, Y(1.1) - Y(2.4));
    for (let x = 0; x < w; x += 10) { g.fillStyle = '#d0c7b2'; g.fillRect(x, Y(2.4), 6, 10); } // dentils
    speckle(g, w, h, r, 600, 0.05);
  }),
  // pediment sculpture (The Progress of Civilisation, abstracted)
  bmTymp: () => canvasTex('bmTymp', 1024, 256, (g, w, h, r) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#b9b09b'); gr.addColorStop(1, '#cbc2ad');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    const n = 15;
    for (let i = 0; i < n; i++) {
      const fx = (i + 0.5) / n * w;
      const hmax = (1 - Math.abs(fx - w / 2) / (w / 2)) * h * 0.9;
      const col = '#efe9da', sh = 'rgba(60,50,35,0.45)';
      if (hmax > h * 0.32) {
        const fh = hmax * (0.8 + r() * 0.12), bw = fh * 0.24, top = h - 6 - fh;
        for (const [dx, c] of [[5, sh], [0, col]]) {
          g.fillStyle = c;
          g.beginPath(); g.arc(fx + dx, top + fh * 0.08, fh * 0.075, 0, 2 * PI); g.fill();
          g.beginPath(); g.moveTo(fx + dx - bw * 0.45, top + fh * 0.17); g.lineTo(fx + dx + bw * 0.45, top + fh * 0.17);
          g.lineTo(fx + dx + bw * 0.62, h - 6); g.lineTo(fx + dx - bw * 0.62, h - 6); g.closePath(); g.fill();
          g.fillRect(fx + dx + (r() < 0.5 ? -1 : 1) * bw * 0.4 - 3, top + fh * 0.12, 6, fh * 0.32); // raised arm
        }
        g.strokeStyle = 'rgba(80,70,50,0.35)'; g.lineWidth = 1.5;
        for (let k = 0; k < 4; k++) { g.beginPath(); g.moveTo(fx - bw * 0.3 + k * bw * 0.2, top + fh * 0.3); g.lineTo(fx - bw * 0.45 + k * bw * 0.3, h - 8); g.stroke(); }
      } else {
        const fl = (w / n) * 1.1, fh = Math.max(10, hmax * 0.7), dir = fx < w / 2 ? 1 : -1;
        for (const [dx, c] of [[4, sh], [0, col]]) {
          g.fillStyle = c;
          g.beginPath(); g.ellipse(fx + dx, h - 6 - fh * 0.35, fl * 0.42, fh * 0.35, 0, 0, 2 * PI); g.fill();
          g.beginPath(); g.arc(fx + dx + dir * fl * 0.38, h - 6 - fh * 0.75, fh * 0.28, 0, 2 * PI); g.fill();
        }
      }
    }
    g.fillStyle = '#e2dbc8'; g.fillRect(0, h - 6, w, 6);
  }, false),
  // outer walls: 6 m bay x 19.5 m
  bmBody: () => canvasTex('bmBody', 256, 768, (g, w, h, r) => {
    ashlar(g, w, h, r, '#d8cfba', 36, { vary: 0.05, mortar: 'rgba(90,80,60,0.15)' });
    const Y = (m) => h - m / 19.5 * h;
    g.fillStyle = '#c9c0aa'; g.fillRect(0, Y(1.8), w, Y(0) - Y(1.8));
    for (const [a, b] of [[3.2, 8.2], [10, 13.6]]) {
      g.fillStyle = '#e8e1cf'; g.fillRect(82, Y(b) - 8, 92, Y(a) - Y(b) + 16);
      g.fillStyle = glassGrad(g, 92, Y(b), 72, Y(a) - Y(b)); g.fillRect(92, Y(b), 72, Y(a) - Y(b));
      g.fillStyle = '#d8d0bb'; g.fillRect(126, Y(b), 4, Y(a) - Y(b)); g.fillRect(92, (Y(a) + Y(b)) / 2, 72, 4);
    }
    g.fillStyle = '#e8e1cf'; g.fillRect(0, Y(17.6), w, Y(15) - Y(17.6)); shade(g, 0, Y(15), w, 5, -0.2);
    g.fillStyle = '#efe9da'; g.fillRect(0, Y(18.2), w, Y(17.6) - Y(18.2)); shade(g, 0, Y(17.6), w, 6, -0.25);
  }),
  bmGlass: () => canvasTex('bmGlass', 128, 128, (g, w, h) => {
    g.fillStyle = '#c4d2da'; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, 'rgba(255,255,255,0.18)'); gr.addColorStop(1, 'rgba(0,0,0,0.06)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#eef2f3'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
    g.strokeRect(0, 0, w, h);
  }),

  // ---- St Pancras
  stpBrick: () => canvasTex('stpBrick', 256, 256, (g, w, h, r) => bricks(g, 0, 0, w, h, r, '#a4442f', { course: 8, len: 22, mortar: 'rgba(220,200,180,0.28)', vary: 0.12, burnt: 0.06 })),
  stpStone: () => canvasTex('stpStone', 256, 256, (g, w, h, r) => ashlar(g, w, h, r, '#ddd1b4', 8, { vary: 0.05 })),
  // hotel bay 6 m x 24 m (5 storeys)
  stpBay: () => canvasTex('stpBay', 256, 1024, (g, w, h, r) => {
    bricks(g, 0, 0, w, h, r, '#a4442f', { course: 8, len: 22, mortar: 'rgba(220,200,180,0.25)', vary: 0.12, burnt: 0.05 });
    const Y = (m) => h - m / 24 * h;
    const stone = '#e0d4b6';
    // granite/stone plinth
    g.fillStyle = '#8c8a86'; g.fillRect(0, Y(1.0), w, Y(0) - Y(1.0));
    // pilasters at bay edges
    shade(g, 0, 0, 10, h, -0.12); shade(g, w - 10, 0, 10, h, 0.06);
    // stone bands
    for (const m of [6, 10.4, 14.4, 18, 21.4]) { g.fillStyle = stone; g.fillRect(0, Y(m + 0.35), w, Y(m - 0.05) - Y(m + 0.35)); shade(g, 0, Y(m - 0.05), w, 3, -0.25); }
    const lancet = (cx, y0, y1, ww, glassH) => {
      const top = Y(y1), bot = Y(y0), hh = bot - top;
      g.fillStyle = stone; lancetPath(g, cx - ww / 2 - 8, top - 8, ww + 16, hh + 10); g.fill();
      g.strokeStyle = '#8a2e1e'; g.lineWidth = 5; g.setLineDash([7, 7]);
      lancetPath(g, cx - ww / 2 - 4, top - 4, ww + 8, hh + 6); g.stroke(); g.setLineDash([]);
      g.fillStyle = glassGrad(g, cx - ww / 2, top, ww, hh); lancetPath(g, cx - ww / 2, top, ww, hh); g.fill();
      g.fillStyle = 'rgba(230,220,200,0.8)'; g.fillRect(cx - 1.5, top + ww * 0.5, 3, hh - ww * 0.5);
      if (glassH) g.fillRect(cx - ww / 2, top + hh * 0.55, ww, 3);
      g.fillStyle = stone; g.fillRect(cx - ww / 2 - 8, bot, ww + 16, 6);
    };
    // ground floor: one big pointed arch
    lancet(w / 2, 1.0, 5.4, 120, true);
    // upper floors: paired lancets with central colonnette
    for (const [a, b] of [[6.6, 9.7], [11.0, 13.8], [15.0, 17.4]]) { lancet(w / 2 - 40, a, b, 58, true); lancet(w / 2 + 40, a, b, 58, true); g.fillStyle = '#7d8a8f'; g.fillRect(w / 2 - 3, Y(b - 0.6), 6, Y(a) - Y(b - 0.6)); }
    lancet(w / 2 - 36, 18.6, 20.8, 44, false); lancet(w / 2 + 36, 18.6, 20.8, 44, false);
    // corbel table + cornice
    g.fillStyle = stone; g.fillRect(0, Y(24), w, Y(23) - Y(24));
    for (let x = 4; x < w; x += 21.33) { g.fillStyle = stone; archPath(g, x, Y(23), 17, Y(22.3) - Y(23)); g.fill(); }
    shade(g, 0, Y(23), w, 3, -0.2);
    for (let i = 0; i < 25; i++) shade(g, r() * w, r() * h, 2 + r() * 4, 40 + r() * 120, -0.04);
  }),
  // tower faces: 6 m x 12 m tile
  stpTower: () => canvasTex('stpTower', 256, 512, (g, w, h, r) => {
    bricks(g, 0, 0, w, h, r, '#a4442f', { course: 8, len: 22, mortar: 'rgba(220,200,180,0.25)', vary: 0.12, burnt: 0.05 });
    const Y = (m) => h - m / 12 * h, stone = '#e0d4b6';
    for (const m of [0, 6]) { g.fillStyle = stone; g.fillRect(0, Y(m + 0.4), w, Y(m) - Y(m + 0.4)); }
    for (const a of [1.2, 7.2]) {
      const top = Y(a + 4), bot = Y(a), hh = bot - top;
      for (const cx of [w / 2 - 34, w / 2 + 34]) {
        g.fillStyle = stone; lancetPath(g, cx - 30, top - 8, 60, hh + 8); g.fill();
        g.strokeStyle = '#8a2e1e'; g.lineWidth = 5; g.setLineDash([7, 7]); lancetPath(g, cx - 26, top - 4, 52, hh + 4); g.stroke(); g.setLineDash([]);
        g.fillStyle = glassGrad(g, cx - 22, top, 44, hh); lancetPath(g, cx - 22, top, 44, hh); g.fill();
      }
    }
    shade(g, 0, 0, 12, h, 0.1); shade(g, w - 12, 0, 12, h, -0.12);
  }),
  stpDormer: () => canvasTex('stpDormer', 64, 96, (g, w, h) => {
    g.fillStyle = '#ddd1b4'; g.fillRect(0, 0, w, h);
    g.fillStyle = glassGrad(g, 14, 16, 36, 70); lancetPath(g, 14, 14, 36, 72); g.fill();
    g.fillStyle = '#ddd1b4'; g.fillRect(30, 40, 4, 46);
  }),
  // Barlow shed roof: u across the arch (0..1), v = one 8.9 m bay
  stpShed: () => canvasTex('stpShed', 512, 64, (g, w, h) => {
    g.fillStyle = '#7f8e9a'; g.fillRect(0, 0, w, h);
    const g0 = w * 0.2, g1 = w * 0.8;
    g.fillStyle = '#c3d1da'; g.fillRect(g0, 0, g1 - g0, h);
    g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(g0, 0, (g1 - g0) / 2, h);
    g.fillStyle = '#8193a1'; for (let y = 8; y < h; y += 12) g.fillRect(g0, y, g1 - g0, 2);
    for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 1, h);
    g.fillStyle = '#6e8296'; g.fillRect(w / 2 - 6, 0, 12, h); // ridge
    g.fillStyle = '#5a6d80'; g.fillRect(0, 0, w, 5); // rib
    g.fillStyle = '#9fb2c2'; g.fillRect(g0 - 3, 0, 3, h); g.fillRect(g1, 0, 3, h);
  }),
  stpScreen: () => canvasTex('stpScreen', 128, 128, (g, w, h) => {
    g.fillStyle = '#b2c2cc'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(0, 0, w / 2, h);
    g.fillStyle = '#5c6e7e'; g.fillRect(0, 0, 6, h); g.fillRect(0, 0, w, 4);
    g.fillStyle = '#8697a5'; g.fillRect(w / 2, 0, 2, h); g.fillRect(0, h / 2, w, 2);
  }),

  // ---- King's Cross
  kxBrick: () => canvasTex('kxBrick', 256, 256, (g, w, h, r) => bricks(g, 0, 0, w, h, r, '#c9b07c', { course: 7, len: 20, mortar: 'rgba(240,230,210,0.22)', vary: 0.05, burnt: 0.03 })),
  // lower screen under each lunette: 27 m x 8.5 m
  kxLower: () => canvasTex('kxLower', 512, 160, (g, w, h, r) => {
    bricks(g, 0, 0, w, h, r, '#c4a974', { course: 5, len: 14, mortar: 'rgba(240,230,210,0.22)', vary: 0.05, burnt: 0.03 });
    const ops = [[w * 0.18, 70], [w * 0.5, 96], [w * 0.82, 70]];
    for (const [cx, ow] of ops) {
      const top = h - (ow === 96 ? 140 : 118);
      g.fillStyle = '#9d8458'; archPath(g, cx - ow / 2 - 7, top - 7, ow + 14, h - top + 7); g.fill();
      g.fillStyle = glassGrad(g, cx - ow / 2, top, ow, h - top, '#56636c', '#2c343b', '#4a5660'); archPath(g, cx - ow / 2, top, ow, h - top); g.fill();
      g.fillStyle = '#26303a'; g.fillRect(cx - ow / 2, top + ow / 2, ow, 3);
      for (let i = 1; i < 4; i++) g.fillRect(cx - ow / 2 + i * ow / 4 - 1, top + ow / 2, 2, h - top - ow / 2);
    }
    g.fillStyle = '#d9c9a2'; g.fillRect(0, 0, w, 7); shade(g, 0, 7, w, 3, -0.2);
  }),
  kxLunette: () => canvasTex('kxLunette', 512, 256, (g, w, h) => {
    const cx = w / 2, cy = h, R = w / 2;
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#a7b6c0'); gr.addColorStop(0.6, '#7f8f9b'); gr.addColorStop(1, '#5d6b76');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#3b4648'; g.lineWidth = 4;
    for (let i = 1; i < 16; i++) { const a = PI + i * PI / 16; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R); g.stroke(); }
    for (const f of [0.3, 0.55, 0.78]) { g.beginPath(); g.arc(cx, cy, R * f, PI, 2 * PI); g.stroke(); }
    g.lineWidth = 14; g.beginPath(); g.arc(cx, cy, R - 7, PI, 2 * PI); g.stroke();
    g.fillStyle = '#3b4648'; g.beginPath(); g.arc(cx, cy, R * 0.12, PI, 2 * PI); g.fill();
  }, false),
  kxShed: () => canvasTex('kxShed', 256, 64, (g, w, h) => {
    g.fillStyle = '#8d949b'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#c6d2d9'; g.fillRect(w * 0.18, 0, w * 0.64, h);
    g.fillStyle = 'rgba(255,255,255,0.15)'; g.fillRect(w * 0.18, 0, w * 0.32, h);
    g.fillStyle = '#7b858e'; for (let x = 0; x < w; x += 12) g.fillRect(x, 0, 1.5, h);
    g.fillStyle = '#5f6a74'; g.fillRect(0, 0, w, 5);
  }),
  kxOffice: () => canvasTex('kxOffice', 128, 480, (g, w, h, r) => {
    bricks(g, 0, 0, w, h, r, '#c9b07c', { course: 7, len: 20, mortar: 'rgba(240,230,210,0.22)', vary: 0.05, burnt: 0.03 });
    const Y = (m) => h - m / 15 * h;
    for (const [a, b] of [[1.2, 3.8], [5.4, 8.0], [9.4, 12.0]]) {
      g.fillStyle = '#a88f5e'; archPath(g, 38, Y(b) - 4, 52, Y(a) - Y(b) + 4); g.fill();
      g.fillStyle = glassGrad(g, 42, Y(b), 44, Y(a) - Y(b)); archPath(g, 42, Y(b), 44, Y(a) - Y(b)); g.fill();
      g.fillStyle = '#efe9dc'; g.fillRect(62, Y(b) + 20, 3, Y(a) - Y(b) - 20); g.fillRect(42, (Y(a) + Y(b)) / 2 + 8, 44, 3);
    }
    g.fillStyle = '#d9c9a2'; g.fillRect(0, Y(15), w, Y(14.2) - Y(15)); shade(g, 0, Y(14.2), w, 3, -0.2);
  }),
  kxLattice: () => canvasTex('kxLattice', 128, 128, (g, w, h) => {
    g.fillStyle = '#e9ecea'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(180,195,205,0.5)'; g.beginPath(); g.moveTo(w / 2, 10); g.lineTo(w - 10, h / 2); g.lineTo(w / 2, h - 10); g.lineTo(10, h / 2); g.closePath(); g.fill();
    g.strokeStyle = '#ffffff'; g.lineWidth = 7;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.closePath(); g.stroke();
    g.strokeStyle = '#b9c0c4'; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(0, h / 2 + 5); g.lineTo(w / 2, h + 5); g.moveTo(w / 2, 5); g.lineTo(w, h / 2 + 5); g.stroke();
  }),

  // ---- Covent Garden
  cgStone: () => canvasTex('cgStone', 256, 256, (g, w, h, r) => ashlar(g, w, h, r, '#e3d8bc', 8, { vary: 0.05, mortar: 'rgba(100,85,60,0.14)' })),
  cgCol: () => canvasTex('cgCol', 64, 64, (g, w, h, r) => { g.fillStyle = '#c3bcae'; g.fillRect(0, 0, w, h); speckle(g, w, h, r, 900, 0.14, 1.5); }),
  // market range bays: 8 bays x 4.5 m = 36 m wide, 10 m tall
  cgBay: () => canvasTex('cgBay', 2048, 512, (g, w, h, r) => {
    ashlar(g, w, h, r, '#e3d8bc', 26, { vary: 0.04, mortar: 'rgba(100,85,60,0.12)', minW: 60, maxW: 160 });
    const Y = (m) => h - m / 10 * h, bw = w / 8;
    const names = ['TEA HOUSE', 'CHEESE', 'SOAP & CO', 'SWEETS', 'TOYS', 'CANDLES', 'CAFE', 'PRINTS'];
    const frames = ['#24443a', '#3b2a4a', '#1f3550', '#5a1f24', '#24443a', '#2f2f2f', '#5a3a1f', '#1f3550'];
    for (let i = 0; i < 8; i++) {
      const x = i * bw;
      shade(g, x, 0, 8, h, -0.08);
      // shopfront
      g.fillStyle = frames[i]; g.fillRect(x + 22, Y(4.4), bw - 44, Y(0.25) - Y(4.4));
      g.fillStyle = '#e8d9a8'; fitText(g, names[i], x + bw / 2, (Y(4.4) + Y(3.7)) / 2, bw - 70, 22, 'bold', 'Georgia, serif');
      const gy = Y(3.5), gh = Y(0.7) - gy;
      g.fillStyle = glassGrad(g, x + 32, gy, bw - 64, gh, '#e9d6a8', '#b99a68', '#806848'); g.fillRect(x + 32, gy, bw - 64, gh);
      for (let k = 0; k < 7; k++) { g.fillStyle = `hsl(${r() * 360},45%,${35 + r() * 30}%)`; g.fillRect(x + 40 + r() * (bw - 100), gy + gh * 0.45 + r() * gh * 0.4, 10 + r() * 22, 8 + r() * 20); }
      g.fillStyle = frames[i]; g.fillRect(x + bw / 2 - 2, gy, 4, gh); g.fillRect(x + bw - 92, gy, 50, gh);
      g.fillStyle = '#2d2a26'; g.fillRect(x + 22, Y(0.25), bw - 44, Y(0) - Y(0.25));
      // upper sash window
      sash(g, x + bw / 2 - 40, Y(8.8), 80, Y(6.0) - Y(8.8), '#f4f1e8', '#efe7d2');
    }
    g.fillStyle = '#efe7d2'; g.fillRect(0, Y(10), w, Y(9.4) - Y(10)); shade(g, 0, Y(9.4), w, 5, -0.25);
    shade(g, 0, Y(5.4), w, Y(4.5) - Y(5.4), -0.2);
  }),
  cgGlass: () => canvasTex('cgGlass', 128, 128, (g, w, h) => {
    g.fillStyle = '#cdd9df'; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,0.2)'; g.fillRect(0, 0, w, h / 2);
    g.fillStyle = '#7e8c94'; for (let x = 0; x < w; x += 16) g.fillRect(x, 0, 2, h);
    g.fillStyle = '#5a6870'; g.fillRect(0, 0, w, 5);
  }),
  umbA: () => canvasTex('umbA', 256, 8, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f1ead6' : '#7a1f2b'; g.fillRect(i * w / 8, 0, w / 8, h); } }),
  umbB: () => canvasTex('umbB', 256, 8, (g, w, h) => { for (let i = 0; i < 8; i++) { g.fillStyle = i % 2 ? '#f1ead6' : '#1f4f3a'; g.fillRect(i * w / 8, 0, w / 8, h); } }),
  // St Paul's Covent Garden
  spBrick: () => canvasTex('spBrick', 256, 256, (g, w, h, r) => bricks(g, 0, 0, w, h, r, '#8e4c36', { course: 7, len: 20, mortar: 'rgba(220,205,185,0.3)', vary: 0.12, burnt: 0.1 })),
  spSide: () => canvasTex('spSide', 256, 512, (g, w, h, r) => {
    bricks(g, 0, 0, w, h, r, '#8e4c36', { course: 7, len: 20, mortar: 'rgba(220,205,185,0.3)', vary: 0.12, burnt: 0.1 });
    const Y = (m) => h - m / 12 * h;
    g.fillStyle = '#d9cfb6'; g.fillRect(0, Y(1.0), w, Y(0) - Y(1.0));
    g.fillStyle = '#e0d6bd'; archPath(g, w / 2 - 50, Y(10.2), 100, Y(3.4) - Y(10.2)); g.fill();
    g.fillStyle = glassGrad(g, w / 2 - 38, Y(9.8), 76, Y(3.8) - Y(9.8), '#4a5560', '#2a3038', '#56606a'); archPath(g, w / 2 - 38, Y(9.8), 76, Y(3.8) - Y(9.8)); g.fill();
    g.fillStyle = '#d0c6ad'; for (let i = 1; i < 5; i++) g.fillRect(w / 2 - 38, Y(3.8) - i * (Y(3.8) - Y(8.6)) / 5, 76, 2);
    g.fillRect(w / 2 - 1, Y(8.6), 2, Y(3.8) - Y(8.6));
    g.fillStyle = '#ece3cb'; g.fillRect(w / 2 - 8, Y(10.4), 16, 26); // keystone
    g.fillStyle = '#e0d6bd'; g.fillRect(w / 2 - 54, Y(3.4), 108, 8);
    g.fillStyle = '#ddd3b9'; g.fillRect(0, Y(12), w, Y(11.4) - Y(12));
  }),
  spFront: () => canvasTex('spFront', 512, 320, (g, w, h, r) => {
    bricks(g, 0, 0, w, h, r, '#8e4c36', { course: 6, len: 16, mortar: 'rgba(220,205,185,0.3)', vary: 0.12, burnt: 0.1 });
    const Y = (m) => h - m / 12 * h, X = (m) => (m + 10) / 20 * w;
    g.fillStyle = '#d9cfb6'; g.fillRect(0, Y(0.6), w, Y(0) - Y(0.6));
    // great (blind) doorcase with pediment
    g.fillStyle = '#e0d6bd'; g.fillRect(X(-2.2), Y(7.2), X(2.2) - X(-2.2), Y(0.6) - Y(7.2));
    g.beginPath(); g.moveTo(X(-2.8), Y(7.2)); g.lineTo(X(0), Y(8.6)); g.lineTo(X(2.8), Y(7.2)); g.closePath(); g.fill();
    g.fillStyle = '#2f3b33'; g.fillRect(X(-1.5), Y(6.6), X(1.5) - X(-1.5), Y(0.6) - Y(6.6));
    g.fillStyle = '#41503f'; for (const x of [-1.3, 0.1]) for (const y of [1.0, 3.6]) g.fillRect(X(x), Y(y + 2.2), X(x + 1.2) - X(x), Y(y) - Y(y + 2.2));
    // side doors + oculi
    for (const s of [-1, 1]) {
      g.fillStyle = '#e0d6bd'; g.fillRect(X(s * 6.5 - 1.1), Y(4.4), X(1.1) - X(-1.1), Y(0.6) - Y(4.4));
      g.fillStyle = '#2f3b33'; g.fillRect(X(s * 6.5 - 0.8), Y(4.1), X(0.8) - X(-0.8), Y(0.6) - Y(4.1));
      g.fillStyle = '#e0d6bd'; g.beginPath(); g.arc(X(s * 6.5), Y(7.5), 18, 0, 2 * PI); g.fill();
      g.fillStyle = '#2a3038'; g.beginPath(); g.arc(X(s * 6.5), Y(7.5), 12, 0, 2 * PI); g.fill();
    }
    g.fillStyle = '#ddd3b9'; g.fillRect(0, Y(12), w, Y(11.4) - Y(12));
  }),
  spTymp: () => canvasTex('spTymp', 512, 160, (g, w, h, r) => {
    g.fillStyle = '#d8ceb4'; g.fillRect(0, 0, w, h);
    speckle(g, w, h, r, 1200, 0.05);
    // raking cornice (follows the triangle edges)
    g.strokeStyle = '#ece3cb'; g.lineWidth = 18; g.beginPath(); g.moveTo(-4, h + 2); g.lineTo(w / 2, 4); g.lineTo(w + 4, h + 2); g.stroke();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 4; g.beginPath(); g.moveTo(18, h + 2); g.lineTo(w / 2, 22); g.lineTo(w - 18, h + 2); g.stroke();
    g.fillStyle = '#ece3cb'; g.fillRect(0, h - 12, w, 12);
    // clock
    const R = 34, cx = w / 2, cy = h * 0.6;
    g.save(); g.translate(cx - 64, cy - 64);
    clockFace(g, 64, R + 6, { ring: '#c9a24a', face: '#1d2c4a', ink: '#e6c36a' });
    g.restore();
  }, false),
  spRoof: () => canvasTex('spRoof', 128, 128, (g, w, h, r) => {
    g.fillStyle = '#7c4a3a'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) {
      const off = (y / 8 % 2) * 6;
      for (let x = -off; x < w; x += 12) shade(g, x, y, 12, 8, (r() - 0.5) * 0.2);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, y + 7, w, 1);
    }
  }),
  quoin: () => canvasTex('quoin', 64, 256, (g, w, h) => {
    g.fillStyle = '#8e4c36'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) {
      g.fillStyle = '#ddd3b9'; const ww = i % 2 ? w : w * 0.65;
      g.fillRect(0, i * 16 + 1, ww, 14);
    }
  }),

  // ---- Camden
  camBrick: () => canvasTex('camBrick', 256, 256, (g, w, h, r) => {
    bricks(g, 0, 0, w, h, r, '#6e5444', { course: 7, len: 20, mortar: 'rgba(200,190,170,0.25)', vary: 0.12, burnt: 0.12 });
    g.fillStyle = '#3c3b3a'; g.fillRect(0, 0, 24, 24); // roof patch (top-left)
  }),
  // facade atlas: 12 slots of 256 x 512 (stretched to each building's width/height)
  camFacade: () => canvasTex('camFacade', 3072, 512, (g, w, h, r) => {
    for (let s = 0; s < CAM_SLOTS.length; s++) drawCamSlot(g, s * 256, 256, h, r, CAM_SLOTS[s]);
  }, false),

  // ---- Camden Lock bridge girder face (30 m x 1.7 m)
  clGirder: () => canvasTex('clGirder', 2048, 128, (g, w, h) => {
    g.fillStyle = '#1c2533'; g.fillRect(0, 0, w, h);
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.07)'); gr.addColorStop(1, 'rgba(0,0,0,0.15)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(140,160,190,0.35)';
    for (let x = 0; x < w; x += 2048 / 12) { g.fillRect(x, 0, 3, h); for (let y = 8; y < h; y += 12) g.fillRect(x + 8, y, 3, 3); }
    for (let x = 0; x < w; x += 12) { g.fillRect(x, 6, 3, 3); g.fillRect(x, h - 9, 3, 3); }
    g.font = 'bold 100px "Arial Black", Arial, Helvetica, sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const txt = 'CAMDEN LOCK';
    g.save(); g.translate(w / 2, h / 2 + 4);
    const tw = g.measureText(txt).width; g.scale(Math.min(1.35, 1300 / tw), 1);
    g.fillStyle = '#0c1018'; g.fillText(txt, 5, 5);
    g.fillStyle = '#f5c400'; g.fillText(txt, 0, 0);
    g.restore();
  }, false),
  clBrick: () => canvasTex('clBrick', 256, 256, (g, w, h, r) => bricks(g, 0, 0, w, h, r, '#5d4a3c', { course: 7, len: 20, mortar: 'rgba(170,160,145,0.28)', vary: 0.08, burnt: 0.06 })),
};

// Camden facade slots: [wall, trim, sign, signBg, signFg, pattern]
const CAM_SLOTS = [
  ['#5b2a86', '#f2c618', 'BOOTS & BEATS', '#111111', '#f2c618', 'stars'],
  ['#e0218a', '#ffffff', 'ROCK ON', '#111111', '#ff4fb0', 'zigzag'],
  ['#17a9a3', '#ffffff', 'TATTOO', '#161616', '#ff3b3b', 'flames'],
  ['#f2c618', '#111111', 'VINTAGE', '#7a1fa2', '#ffffff', 'checker'],
  ['#151515', '#e0218a', 'RECORDS', '#e0218a', '#111111', 'stripes'],
  ['#d22a1e', '#ffffff', 'LEATHER & LACE', '#111111', '#ffffff', 'dots'],
  ['#1f5fbf', '#f2c618', 'CAMDEN KICKS', '#f2c618', '#111111', 'waves'],
  ['#8cc63f', '#111111', 'RETRO RAGS', '#111111', '#8cc63f', 'none'],
  ['#f07b1d', '#111111', 'NOODLE BAR', '#111111', '#f07b1d', 'stars'],
  ['#7b1fa2', '#19e0d0', 'GOTH & GLAM', '#111111', '#19e0d0', 'zigzag'],
  ['#efefef', '#111111', 'SKATE SHOP', '#111111', '#ffffff', 'checker'],
  ['#0e7c5a', '#f2c618', 'BEADS & BANGLES', '#f2c618', '#0e7c5a', 'dots'],
];
function drawCamSlot(g, x0, w, h, r, [wall, trim, sign, sBg, sFg, pat]) {
  const Y = (m) => h - m / 13 * h;
  g.save(); g.beginPath(); g.rect(x0, 0, w, h); g.clip();
  g.fillStyle = wall; g.fillRect(x0, 0, w, h);
  // painted brick texture
  for (let y = 0; y < h; y += 6) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(x0, y + 5, w, 1); const off = (y / 6 % 2) * 9; for (let x = x0 - off; x < x0 + w; x += 18) g.fillRect(x, y, 1, 6); }
  speckle(g, w, h, r, 900, 0.05, 2, x0, 0);
  // decorative patterns on the upper floors
  g.fillStyle = trim; g.strokeStyle = trim;
  if (pat === 'stars') for (let i = 0; i < 10; i++) star(g, x0 + 15 + r() * (w - 30), Y(11.2) + r() * (Y(4.6) - Y(11.2)), 7 + r() * 9);
  if (pat === 'zigzag') { g.lineWidth = 7; g.beginPath(); for (let x = 0; x <= w; x += 20) g.lineTo(x0 + x, Y(11.5) + ((x / 20) % 2 ? 14 : 0)); g.stroke(); g.beginPath(); for (let x = 0; x <= w; x += 20) g.lineTo(x0 + x, Y(4.6) - 16 + ((x / 20) % 2 ? 12 : 0)); g.stroke(); }
  if (pat === 'flames') for (let x = 0; x < w; x += 32) { g.fillStyle = '#ff6a1a'; g.beginPath(); g.moveTo(x0 + x, Y(4.4)); g.quadraticCurveTo(x0 + x + 4, Y(6.5), x0 + x + 16, Y(7.6) + r() * 20); g.quadraticCurveTo(x0 + x + 22, Y(6), x0 + x + 32, Y(4.4)); g.fill(); g.fillStyle = '#ffd21a'; g.beginPath(); g.moveTo(x0 + x + 8, Y(4.4)); g.quadraticCurveTo(x0 + x + 12, Y(5.6), x0 + x + 16, Y(6.3)); g.quadraticCurveTo(x0 + x + 20, Y(5.4), x0 + x + 26, Y(4.4)); g.fill(); }
  if (pat === 'checker') for (let x = 0; x < w; x += 12) for (let k = 0; k < 2; k++) if (((x / 12) + k) % 2) g.fillRect(x0 + x, Y(11.6) + k * 12, 12, 12);
  if (pat === 'stripes') { g.lineWidth = 9; for (let x = -h; x < w; x += 40) { g.beginPath(); g.moveTo(x0 + x, Y(4.6)); g.lineTo(x0 + x + 120, Y(11.4)); g.stroke(); } }
  if (pat === 'dots') for (let i = 0; i < 40; i++) { g.beginPath(); g.arc(x0 + r() * w, Y(11.3) + r() * (Y(4.6) - Y(11.3)), 3 + r() * 5, 0, 2 * PI); g.fill(); }
  if (pat === 'waves') { g.lineWidth = 6; for (const m of [11.2, 4.9]) { g.beginPath(); for (let x = 0; x <= w; x += 4) g.lineTo(x0 + x, Y(m) + Math.sin(x / 12) * 6); g.stroke(); } }
  // upper windows (two floors)
  const nW = r() < 0.5 ? 2 : 3;
  for (const [a, b] of [[5.0, 7.6], [8.4, 10.9]]) {
    for (let i = 0; i < nW; i++) {
      const cx = x0 + w * (i + 0.5) / nW, ww = nW === 2 ? 64 : 48;
      sash(g, cx - ww / 2, Y(b), ww, Y(a) - Y(b), '#f3f0e6', trim);
    }
  }
  // parapet + cornice
  g.fillStyle = trim; g.fillRect(x0, Y(12.0), w, Y(11.6) - Y(12.0));
  shade(g, x0, Y(11.6), w, 4, -0.3);
  // shopfront
  g.fillStyle = sBg; g.fillRect(x0, Y(4.4), w, Y(3.2) - Y(4.4));
  g.fillStyle = trim; g.fillRect(x0, Y(4.4), w, 4); g.fillRect(x0, Y(3.2) - 4, w, 4);
  g.fillStyle = sFg; fitText(g, sign, x0 + w / 2, (Y(4.4) + Y(3.2)) / 2 + 1, w - 20, 34);
  const gy = Y(3.1), gh = Y(0.45) - gy;
  g.fillStyle = '#1b1b1d'; g.fillRect(x0, gy, w, Y(0) - gy);
  g.fillStyle = glassGrad(g, x0 + 10, gy + 4, w - 20, gh, '#3a3f48', '#22262c', '#4a4f58'); g.fillRect(x0 + 10, gy + 4, w * 0.62, gh - 4);
  for (let k = 0; k < 9; k++) { g.fillStyle = `hsl(${r() * 360},70%,${35 + r() * 30}%)`; g.fillRect(x0 + 16 + r() * (w * 0.62 - 30), gy + 20 + r() * (gh - 50), 8 + r() * 14, 14 + r() * 24); }
  g.fillStyle = 'rgba(255,240,200,0.12)'; g.fillRect(x0 + 10, gy + 4, w * 0.62, 10);
  g.fillStyle = '#0e0e10'; g.fillRect(x0 + w * 0.7, gy + 4, w * 0.24, gh - 4);
  g.fillStyle = trim; g.fillRect(x0 + w * 0.7 - 3, gy + 4, 3, gh - 4);
  shade(g, x0, 0, 3, h, -0.4);
  g.restore();
}

// ---------------------------------------------------------------- materials
const MATS = {};
const lam = (o) => new THREE.MeshLambertMaterial(o);
const phong = (o) => new THREE.MeshPhongMaterial(o);
const MAT_DEFS = {
  slate: () => lam({ map: T.slate() }),
  lead: () => lam({ map: T.lead() }),
  grass: () => lam({ map: T.grass() }),
  paving: () => lam({ map: T.paving() }),
  setts: () => lam({ map: T.setts() }),
  clock: () => lam({ map: T.clock(), emissive: 0x2a2620 }),
  clockBlue: () => lam({ map: T.clockBlue() }),
  rail: () => lam({ map: T.rail(), alphaTest: 0.5, side: THREE.DoubleSide }),
  iron: () => lam({ color: 0x2d3238 }),
  black: () => lam({ color: 0x151515 }),
  dark: () => lam({ color: 0x3a3a3c }),
  lamp: () => lam({ color: 0xffe2a0, emissive: 0xffc860, emissiveIntensity: 0.8 }),
  gold: () => phong({ color: 0xd2a63c, specular: 0x8a6a20, shininess: 45 }),
  // British Museum
  bmStone: () => lam({ map: T.bmStone() }),
  bmFlute: () => lam({ map: T.bmFlute() }),
  bmWall: () => lam({ map: T.bmWall() }),
  bmDoor: () => lam({ map: T.bmDoor() }),
  bmEntab: () => lam({ map: T.bmEntab() }),
  bmTymp: () => lam({ map: T.bmTymp() }),
  bmBody: () => lam({ map: T.bmBody() }),
  bmGlass: () => phong({ map: T.bmGlass(), color: 0xe8f0f4, specular: 0x99aabb, shininess: 60, side: THREE.DoubleSide }),
  // St Pancras
  stpBrick: () => lam({ map: T.stpBrick() }),
  stpStone: () => lam({ map: T.stpStone() }),
  stpBay: () => lam({ map: T.stpBay() }),
  stpTower: () => lam({ map: T.stpTower() }),
  stpDormer: () => lam({ map: T.stpDormer() }),
  stpShed: () => phong({ map: T.stpShed(), specular: 0x556677, shininess: 30, side: THREE.DoubleSide }),
  stpScreen: () => phong({ map: T.stpScreen(), specular: 0x556677, shininess: 40, side: THREE.DoubleSide }),
  // King's Cross
  kxBrick: () => lam({ map: T.kxBrick() }),
  kxLower: () => lam({ map: T.kxLower() }),
  kxLunette: () => phong({ map: T.kxLunette(), specular: 0x667788, shininess: 50, side: THREE.DoubleSide }),
  kxShed: () => phong({ map: T.kxShed(), specular: 0x556677, shininess: 30, side: THREE.DoubleSide }),
  kxOffice: () => lam({ map: T.kxOffice() }),
  kxLattice: () => lam({ map: T.kxLattice(), side: THREE.DoubleSide }),
  kxGlass: () => phong({ color: 0x8fa3ae, specular: 0x99aabb, shininess: 70, side: THREE.DoubleSide }),
  white: () => lam({ color: 0xf2f3f0 }),
  // Covent Garden
  cgStone: () => lam({ map: T.cgStone() }),
  cgCol: () => lam({ map: T.cgCol() }),
  cgBay: () => lam({ map: T.cgBay() }),
  cgGlass: () => phong({ map: T.cgGlass(), color: 0xc8d4dc, specular: 0x445566, shininess: 40, side: THREE.DoubleSide }),
  umbA: () => lam({ map: T.umbA(), side: THREE.DoubleSide }),
  umbB: () => lam({ map: T.umbB(), side: THREE.DoubleSide }),
  spBrick: () => lam({ map: T.spBrick() }),
  spSide: () => lam({ map: T.spSide() }),
  spFront: () => lam({ map: T.spFront() }),
  spTymp: () => lam({ map: T.spTymp() }),
  spRoof: () => lam({ map: T.spRoof() }),
  quoin: () => lam({ map: T.quoin() }),
  // Camden
  camBrick: () => lam({ map: T.camBrick() }),
  camFacade: () => lam({ map: T.camFacade() }),
  camTrim: () => lam({ color: 0xf0eee6 }),
  sc_black: () => phong({ color: 0x141414, specular: 0x555555, shininess: 50 }),
  sc_sole: () => lam({ color: 0x2a2622 }),
  sc_yellow: () => phong({ color: 0xf5c40f, specular: 0x444422, shininess: 30 }),
  sc_red: () => phong({ color: 0xd0201a, specular: 0x553333, shininess: 40 }),
  sc_green: () => phong({ color: 0x2f9a3a, specular: 0x335533, shininess: 30 }),
  sc_dkgreen: () => lam({ color: 0x1d5e2a, side: THREE.DoubleSide }),
  sc_white: () => phong({ color: 0xf2f0ea, specular: 0x444444, shininess: 25 }),
  sc_denim: () => lam({ color: 0x2f5596 }),
  sc_brown: () => lam({ color: 0x6b4325 }),
  sc_silver: () => phong({ color: 0xc8ccd2, specular: 0xffffff, shininess: 70 }),
  sc_pink: () => phong({ color: 0xff3fa4, specular: 0x553344, shininess: 30 }),
  sc_turq: () => phong({ color: 0x19c3c0, specular: 0x335555, shininess: 30 }),
  sc_orange: () => lam({ color: 0xf07b1d }),
  // Camden Lock bridge
  clIron: () => lam({ color: 0x1c2533 }),
  clGirder: () => lam({ map: T.clGirder() }),
  clBrick: () => lam({ map: T.clBrick() }),
  clStone: () => lam({ color: 0xa49e92 }),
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
// uv from the XY position (for shapes built in the XY plane before they are moved)
function uvXY(g, x0, y0, w, h) {
  const p = g.attributes.position.array, n = p.length / 3, uv = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) { uv[i * 2] = (p[i * 3] - x0) / w; uv[i * 2 + 1] = (p[i * 3 + 1] - y0) / h; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return g;
}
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
const boxMM = (x0, y0, z0, x1, y1, z1) => box(Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), (x0 + x1) / 2, y0, (z0 + z1) / 2);
const cyl = (rt, rb, h, seg, x = 0, y = 0, z = 0, ry = 0, open = false) => xf(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), x, y + h / 2, z, ry);
const sph = (r, x, y, z, ws = 10, hs = 8) => xf(new THREE.SphereGeometry(r, ws, hs), x, y, z);
function pyramid(hx, hz, h, x, y, z) {
  const g = new THREE.ConeGeometry(Math.SQRT2, h, 4, 1);
  g.rotateY(PI / 4); g.scale(hx, 1, hz); g.translate(x, y + h / 2, z); return g;
}
// gable prism, ridge along Z (or X), base at y
function gable(len, width, h, x, y, z, alongX = false) {
  const sh = new THREE.Shape([new THREE.Vector2(-width / 2, 0), new THREE.Vector2(width / 2, 0), new THREE.Vector2(0, h)]);
  const g = new THREE.ExtrudeGeometry(sh, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2); if (alongX) g.rotateY(PI / 2); g.translate(x, y, z); return g;
}
// box along segment a->b in the XY plane, depth d centred on z
function beam(a, b, h, d, z) {
  const dx = b[0] - a[0], dy = b[1] - a[1]; const len = Math.hypot(dx, dy);
  const g = new THREE.BoxGeometry(len + 0.05, h, d);
  g.rotateZ(Math.atan2(dy, dx)); g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, z); return g;
}
const _up = new THREE.Vector3(0, 1, 0);
function limb(a, b, r1, r2, seg = 6) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
  const d = B.clone().sub(A); const len = d.length();
  const g = new THREE.CylinderGeometry(r2, r1, len, seg);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(_up, d.normalize()));
  const m = A.add(B).multiplyScalar(0.5); g.translate(m.x, m.y, m.z); return g;
}
const V2 = (p) => new THREE.Vector2(p[0], p[1]);
function shapeXY(pts) { return new THREE.ShapeGeometry(new THREE.Shape(pts.map(V2)), 12); }
function extrudeXY(pts, depth, z0 = 0) {
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(V2)), { depth, bevelEnabled: false, curveSegments: 8 });
  g.translate(0, 0, z0); return g;
}
function arcPts(cx, cy, r, a0, a1, n, out = []) {
  for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); }
  return out;
}
// plane (w x h), bottom edge at y, facing +Z rotated by ry
function plane(w, h, x, y, z, ry = 0) { const g = new THREE.PlaneGeometry(w, h); if (ry) g.rotateY(ry); g.translate(x, y + h / 2, z); return g; }
// quad strip between two 3D polylines; triangles flipped so normals agree with hint(i)
function strip(A, B, hint) {
  const pos = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  const tri = (p, q, s, hv) => {
    a.set(...p); b.set(...q); c.set(...s);
    n.copy(b).sub(a).cross(c.clone().sub(a));
    if (n.x * hv[0] + n.y * hv[1] + n.z * hv[2] < 0) pos.push(...p, ...s, ...q); else pos.push(...p, ...q, ...s);
  };
  for (let i = 0; i < A.length - 1; i++) { const hv = hint(i); tri(A[i], B[i], A[i + 1], hv); tri(A[i + 1], B[i], B[i + 1], hv); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals(); return g;
}
// sweep an XY profile (x increasing) along Z from z0 to z1 (z0<z1); u = arc fraction, v = z / vLen
function sweepZ(prof, z0, z1, vLen) {
  const L = [0]; for (let i = 1; i < prof.length; i++) L.push(L[i - 1] + Math.hypot(prof[i][0] - prof[i - 1][0], prof[i][1] - prof[i - 1][1]));
  const tot = L[L.length - 1], pos = [], uv = [], va = z0 / vLen, vb = z1 / vLen;
  for (let i = 0; i < prof.length - 1; i++) {
    const [x0, y0] = prof[i], [x1, y1] = prof[i + 1], u0 = L[i] / tot, u1 = L[i + 1] / tot;
    pos.push(x0, y0, z0, x0, y0, z1, x1, y1, z0, x0, y0, z1, x1, y1, z1, x1, y1, z0);
    uv.push(u0, va, u0, vb, u1, va, u0, vb, u1, vb, u1, va);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals(); return g;
}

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
const C = { c: [0.31, 0.37] }; // constant uv (plain stone pixel)

// Ionic column (fluted shaft), base at y0, total height h
function ionicColumn(k, x, y0, z, r, h) {
  k.add('bmStone', box(r * 2.7, 0.28, r * 2.7, x, y0, z), C);
  k.add('bmStone', cyl(r * 1.12, r * 1.32, 0.4, 16, x, y0 + 0.28, z), C);
  const sh = h - 0.68 - 0.75;
  const g = new THREE.CylinderGeometry(r * 0.86, r, sh, 16, 1, true); g.translate(x, y0 + 0.68 + sh / 2, z);
  k.add('bmFlute', g);
  const yc = y0 + 0.68 + sh;
  k.add('bmStone', cyl(r * 1.0, r * 0.88, 0.22, 16, x, yc, z), C);
  k.add('bmStone', box(r * 2.3, 0.4, r * 1.7, x, yc + 0.2, z), C);
  for (const sx of [-1, 1]) {
    const v = new THREE.CylinderGeometry(r * 0.44, r * 0.44, r * 1.8, 12); v.rotateX(PI / 2); v.translate(x + sx * r * 1.18, yc + 0.32, z);
    k.add('bmStone', v, C);
    const eye = new THREE.CylinderGeometry(r * 0.13, r * 0.13, r * 1.84, 6); eye.rotateX(PI / 2); eye.translate(x + sx * r * 1.18, yc + 0.32, z);
    k.add('bmEntab', eye, { c: [0.5, 0.1] });
  }
  k.add('bmStone', box(r * 2.5, 0.15, r * 2.5, x, yc + 0.6, z), C);
}
// Tuscan column (plain shaft)
function tuscanColumn(k, key, x, y0, z, r, h, seg = 14) {
  k.add(key, box(r * 2.5, 0.3, r * 2.5, x, y0, z), C);
  k.add(key, cyl(r * 1.05, r * 1.22, 0.3, seg, x, y0 + 0.3, z), C);
  const sh = h - 0.6 - 0.75;
  k.add(key, cyl(r * 0.84, r, sh, seg, x, y0 + 0.6, z, 0, true), C);
  k.add(key, cyl(r * 1.15, r * 0.86, 0.4, seg, x, y0 + 0.6 + sh, z), C);
  k.add(key, box(r * 2.5, 0.35, r * 2.5, x, y0 + h - 0.35, z), C);
}

// ====================================================================== 1. BRITISH MUSEUM
export function createBritishMuseum() {
  const k = new Kit(); const grp = newGroup('BritishMuseum');
  const Y0 = 1.8, CH = 13.2, R = 0.72, EB = Y0 + CH, ET = EB + 2.4, TOP = 19.5;
  const X = (s, a, b) => s < 0 ? [-b, -a] : [a, b];
  const WS = { su: 6, sv: TOP, top: [0.1, 0.84] };
  // main body + wings
  k.add('bmBody', boxMM(-44, 0, -50, 44, TOP, -2), WS);
  for (const s of [-1, 1]) {
    const [a, b] = X(s, 44, 62);
    k.add('bmBody', boxMM(a, 0, -50, b, TOP, 26), WS);
    k.add('lead', gable(76, 18, 2.6, s * 53, TOP, -12), { su: 3, sv: 3 });
  }
  // Great Court glass roof (flattened dome) + Reading Room lead dome peeking through
  const dome = new THREE.SphereGeometry(1, 40, 10, 0, 2 * PI, 0, PI / 2);
  dome.scale(36, 5.5, 21); dome.translate(0, TOP, -26); scaleUV(dome, 22, 5);
  k.add('bmGlass', dome);
  k.add('lead', xf(new THREE.SphereGeometry(1, 24, 6, 0, 2 * PI, 0, PI / 2).scale(13, 6.5, 13), 0, TOP, -26), { su: 3, sv: 3 });
  // forecourt paving and lawns
  k.add('paving', boxMM(-62, 0, -2, 62, 0.06, 40), { su: 5, sv: 5 });
  for (const s of [-1, 1]) { const [a, b] = X(s, 12, 36); k.add('grass', boxMM(a, 0, 19, b, 0.12, 35), { su: 6, sv: 6 }); }
  // stylobates
  k.add('bmStone', boxMM(-17.8, 0, -2, 17.8, Y0, 13.6), { su: 4, sv: 4 });
  for (const s of [-1, 1]) {
    let [a, b] = X(s, 17.8, 40.2); k.add('bmStone', boxMM(a, 0, -2, b, Y0, 3.0), { su: 4, sv: 4 });
    [a, b] = X(s, 40.2, 44); k.add('bmStone', boxMM(a, 0, -2, b, Y0, 28.9), { su: 4, sv: 4 });
    [a, b] = X(s, 44, 62); k.add('bmStone', boxMM(a, 0, 26, b, Y0, 28.9), { su: 4, sv: 4 });
  }
  // portico steps
  for (let i = 0; i < 6; i++) k.add('bmStone', boxMM(-18.6 - i * 0.02, 0, 13.6, 18.6 + i * 0.02, Y0 * (6 - i) / 6, 13.6 + (i + 1) * 0.55), { su: 4, sv: 4 });
  // walls behind the colonnades
  const wallPlane = (w, x, z, ry) => { const g = plane(w, CH, x, Y0, z, ry); scaleUV(g, w / 4.4, 1); return g; };
  k.add('bmWall', wallPlane(88, 0, -1.95, 0));
  k.add('bmDoor', plane(6.4, 8.2, 0, Y0, -1.9));
  for (const s of [-1, 1]) {
    k.add('bmWall', wallPlane(28, s * 43.95, 12, -s * PI / 2));
    k.add('bmWall', wallPlane(18, s * 53, 26.05, 0));
  }
  // columns
  const xs = [2.2, 6.6, 11, 15.4];
  for (const x of xs) for (const s of [-1, 1]) for (const z of [12.2, 7.6]) ionicColumn(k, s * x, Y0, z, R, CH);
  for (const s of [-1, 1]) {
    for (const x of [19.9, 24.3, 28.7, 33.1, 37.5, 41.6]) ionicColumn(k, s * x, Y0, 1.6, R, CH);
    for (const z of [6.0, 10.4, 14.8, 19.2, 23.6, 27.6]) ionicColumn(k, s * 41.6, Y0, z, R, CH);
    for (const x of [46.0, 50.5, 55.0, 59.5]) ionicColumn(k, s * x, Y0, 27.6, R, CH);
  }
  // entablatures + cornices
  const EU = { su: 4.4, sv: 2.4, v0: EB, top: [0.5, 0.5] };
  k.add('bmEntab', boxMM(-17.6, EB, -2, 17.6, ET, 13.3), EU);
  k.add('bmStone', boxMM(-18.1, ET, -2, 18.1, ET + 0.7, 13.8), { su: 4, sv: 4 });
  for (const s of [-1, 1]) {
    let [a, b] = X(s, 17.6, 40.3); k.add('bmEntab', boxMM(a, EB, -2, b, ET, 2.7), EU);
    [a, b] = X(s, 18.1, 40.3); k.add('bmStone', boxMM(a, ET, -2, b, ET + 0.6, 3.1), { su: 4, sv: 4 });
    [a, b] = X(s, 40.3, 44); k.add('bmEntab', boxMM(a, EB, -2, b, ET, 28.7), EU);
    [a, b] = X(s, 39.9, 44); k.add('bmStone', boxMM(a, ET, -2, b, ET + 0.6, 29.1), { su: 4, sv: 4 });
    [a, b] = X(s, 44, 62); k.add('bmEntab', boxMM(a, EB, 26, b, ET, 28.7), EU);
    [a, b] = X(s, 44, 62.3); k.add('bmStone', boxMM(a, ET, 26, b, ET + 0.6, 29.1), { su: 4, sv: 4 });
  }
  // pediment
  const PB = ET + 0.7, PH = 7.2;
  k.add('bmStone', gable(15.4, 36.2, PH, 0, PB, 5.7), { su: 4, sv: 4 });
  const tw = 33.6, th = PH - 1.0;
  const ty = uvXY(shapeXY([[-tw / 2, 0], [tw / 2, 0], [0, th]]), -tw / 2, 0, tw, th);
  k.add('bmTymp', xf(ty, 0, PB + 0.15, 13.42));
  for (const s of [-1, 1]) k.add('bmStone', beam([s * 18.4, PB - 0.05], [0, PB + PH + 0.35], 0.8, 1.0, 13.45), C);
  k.add('bmStone', box(1.2, 1.6, 1.0, 0, PB + PH - 0.2, 13.2), C); // acroterion base
  // railings with gates along z = +40
  k.add('bmStone', boxMM(-62, 0, 39.6, 62, 0.55, 40.4), { su: 4, sv: 4 });
  const piers = [-62, -31, -6, 6, 31, 62];
  for (let i = 0; i < piers.length - 1; i++) {
    const a = piers[i] + 0.7, b = piers[i + 1] - 0.7, w = b - a, tall = Math.abs(piers[i]) === 6 ? 3.2 : 2.6;
    const g = plane(w, tall, (a + b) / 2, 0.55, 40); scaleUV(g, w / 2.4, 1);
    k.add('rail', g);
  }
  for (const x of piers) {
    k.add('bmStone', boxMM(x - 0.7, 0, 39.3, x + 0.7, 4.0, 40.7), { su: 4, sv: 4 });
    k.add('bmStone', boxMM(x - 0.85, 4.0, 39.15, x + 0.85, 4.35, 40.85), C);
    k.add('black', boxMM(x - 0.35, 4.35, 39.65, x + 0.35, 4.55, 40.35));
    k.add('black', boxMM(x - 0.32, 5.25, 39.68, x + 0.32, 5.45, 40.32));
    k.add('lamp', boxMM(x - 0.25, 4.55, 39.75, x + 0.25, 5.25, 40.25));
    k.add('black', pyramid(0.35, 0.35, 0.4, x, 5.45, 40));
  }
  return k.build(grp);
}

// ====================================================================== 2. ST PANCRAS
// pointed arch profile (Barlow shed): half width a, height H, base y
function pointedProfile(a, H, y0, n = 12) {
  const cy = -16 * H / 29, cx = (H * H - 2 * H * cy - a * a) / (2 * a), R = Math.hypot(a + cx, cy);
  const a0 = Math.atan2(0 - cy, -a - cx), a1 = Math.atan2(H - cy, -cx);
  const left = [];
  for (let i = 0; i <= n; i++) { const t = a0 + (a1 - a0) * i / n; left.push([cx + Math.cos(t) * R, y0 + cy + Math.sin(t) * R]); }
  left[0] = [-a, y0]; left[n] = [0, y0 + H];
  const right = left.slice(0, n).reverse().map(([x, y]) => [-x, y]);
  return left.concat(right);
}
export function createStPancras() {
  const k = new Kit(); const grp = newGroup('StPancras');
  const H = 24;
  // ---- hotel main range
  k.add('stpBay', boxMM(-80, 0, -22, 74, H, 0), { su: 6, sv: H, u0: 0.5 });
  k.add('slate', gable(154, 23, 11, -3, H, -11, true), { su: 3, sv: 3 });
  k.add('iron', boxMM(-80, 35, -11.15, 74, 35.6, -10.85));
  // east end block beyond the clock tower
  k.add('stpBay', boxMM(86, 0, -20, 95, 18, 0), { su: 4.5, sv: 24 });
  k.add('slate', gable(20, 9.4, 7, 90.5, 18, -10), { su: 3, sv: 3 });
  // west wing returning north
  k.add('stpBay', boxMM(-94, 0, -62, -80, 21, -12), { su: 6, sv: 24 });
  k.add('slate', gable(50, 14.4, 8, -87, 21, -37), { su: 3, sv: 3 });
  // gabled pavilions
  const PAV = [-62, -40, -18, 6, 30, 54];
  for (const c of PAV) {
    k.add('stpBay', boxMM(c - 4.5, 0, -4, c + 4.5, 26, 2.5), { su: 4.5, sv: 26, u0: -(c - 4.5) / 4.5 });
    const [slopes, ends] = splitTris(gable(14, 9.6, 8.5, c, 26, -4.5), (cn, n) => Math.abs(n.y) > 0.3);
    k.add('slate', slopes, { su: 3, sv: 3 }); k.add('stpBrick', ends, { su: 4, sv: 4 });
    for (const s of [-1, 1]) k.add('stpStone', beam([c + s * 5.0, 25.8], [c, 34.8], 0.55, 0.7, 2.45), C);
    k.add('stpStone', boxMM(c - 5.0, 25.6, -4.2, c + 5.0, 26.2, 2.9), C);
    k.add('stpDormer', plane(2.6, 4.2, c, 27.0, 2.56));
    k.add('stpStone', cyl(0.05, 0.35, 2.2, 6, c, 34.6, 2.4));
  }
  // dormers + chimneys on the main roof
  for (let x = -76; x <= 70; x += 6) {
    if (PAV.some(c => Math.abs(x - c) < 7)) continue;
    k.add('stpDormer', boxMM(x - 1.2, 24, -5.5, x + 1.2, 28.5, -1.0), { su: 2.4, sv: 4.5, v0: 24, u0: -(x - 1.2) / 2.4 });
    k.add('slate', gable(5.2, 3.2, 2.2, x, 28.5, -3.3), { su: 3, sv: 3 });
  }
  for (const x of [-71, -51, -29, -7, 18, 42, 64]) k.add('stpBrick', boxMM(x - 0.8, 29, -13, x + 0.8, 38.5, -9), { su: 4, sv: 4 });
  // ---- clock tower (+X end)
  const TX = 80;
  k.add('stpTower', boxMM(74, 0, -11, 86, 50, 2), { su: 6, sv: 12, u0: -74 / 6 });
  k.add('stpStone', boxMM(73.4, 50, -11.6, 86.6, 51.2, 2.6), C);
  k.add('stpTower', boxMM(75.2, 51.2, -9.8, 84.8, 57, 0.8), { su: 4.8, sv: 12, v0: 51.2 - 6.6, u0: -75.2 / 4.8 });
  k.add('stpStone', boxMM(74.8, 57, -10.2, 85.2, 57.8, 1.2), C);
  k.add('slate', pyramid(5.2, 5.5, 18.5, TX, 57.8, -4.5), { su: 3, sv: 3 });
  k.add('gold', cyl(0.12, 0.2, 3.0, 6, TX, 76.2, -4.5));
  k.add('gold', sph(0.35, TX, 79.3, -4.5, 8, 6));
  for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { // spire lucarnes
    const lx = TX + dx * 3.4, lz = -4.5 + dz * 3.6;
    k.add('stpStone', box(dx ? 1.4 : 1.6, 3.0, dx ? 1.6 : 1.4, lx, 60.5, lz), C);
    k.add('slate', dx ? gable(1.8, 1.9, 1.4, lx, 63.5, lz, true) : gable(1.8, 1.9, 1.4, lx, 63.5, lz), { su: 3, sv: 3 });
  }
  for (const px of [74.6, 85.4]) for (const pz of [-10.4, 1.4]) {
    k.add('stpStone', box(1.4, 7.0, 1.4, px, 51.2, pz), C);
    k.add('slate', pyramid(0.85, 0.85, 5.0, px, 58.2, pz), { su: 3, sv: 3 });
  }
  // clock faces on all four sides
  const clockAt = (x, y, z, ry) => {
    k.add('stpStone', xf(new THREE.CircleGeometry(3.1, 24), x, y, z, ry), C);
    const f = new THREE.CircleGeometry(2.6, 24); uvXY(f, -2.6, -2.6, 5.2, 5.2);
    k.add('clock', xf(f, x + Math.sin(ry) * 0.05, y, z + Math.cos(ry) * 0.05, ry));
  };
  clockAt(TX, 44, 2.06, 0); clockAt(TX, 44, -11.06, PI); clockAt(86.06, 44, -4.5, PI / 2); clockAt(73.94, 44, -4.5, -PI / 2);
  // ---- west tower (-X end)
  k.add('stpTower', boxMM(-92, 0, -12, -80, 44, 2), { su: 6, sv: 12, u0: 92 / 6 });
  k.add('stpStone', boxMM(-92.6, 44, -12.6, -79.4, 45.2, 2.6), C);
  k.add('slate', pyramid(6.4, 7.4, 13, -86, 45.2, -5), { su: 3, sv: 3 });
  k.add('iron', cyl(0.1, 0.2, 3.0, 6, -86, 58, -5));
  for (const px of [-92, -80]) for (const pz of [-12, 2]) {
    k.add('stpStone', box(1.2, 4.0, 1.2, px, 45.2, pz), C);
    k.add('slate', pyramid(0.7, 0.7, 3.2, px, 49.2, pz), { su: 3, sv: 3 });
  }
  // ---- curving carriage ramp up to the central entrance pavilion
  {
    const N = 16, top = [], inner = [], outer = [], ys = [];
    for (let i = 0; i <= N; i++) {
      const s = i / N, cx = -70 + 52 * s, cz = 11.6 - 4.6 * s * s;
      let dx = 52, dz = -11.2 * s; const dl = Math.hypot(dx, dz); dx /= dl; dz /= dl;
      const nx = -dz, nz = dx, y = 4.2 * Math.min(1, s / 0.72) + 0.05;
      ys.push(y); top.push([cx, cz, nx, nz]);
      inner.push([cx - nx * 3.8, cz - nz * 3.8]); outer.push([cx + nx * 3.8, cz + nz * 3.8]);
    }
    const P = (p, y) => [p[0], y, p[1]];
    const off = (p, n, d) => [p[0] + n[2] * d, p[1] + n[3] * d];
    const H1 = 1.1;
    const upH = () => [0, 1, 0];
    // deck
    k.add('dark', strip(inner.map((p, i) => P(p, ys[i])), outer.map((p, i) => P(p, ys[i])), upH));
    for (const [edge, sgn] of [[outer, 1], [inner, -1]]) {
      const hint = (i) => [top[i][2] * sgn, 0, top[i][3] * sgn];
      const hintIn = (i) => [-top[i][2] * sgn, 0, -top[i][3] * sgn];
      const edgeIn = edge.map((p, i) => off(p, top[i], -0.45 * sgn));
      k.add('stpBrick', strip(edge.map((p) => P(p, 0)), edge.map((p, i) => P(p, ys[i] + H1)), hint), { su: 4, sv: 4 });
      k.add('stpBrick', strip(edgeIn.map((p, i) => P(p, ys[i])), edgeIn.map((p, i) => P(p, ys[i] + H1)), hintIn), { su: 4, sv: 4 });
      k.add('stpStone', strip(edge.map((p, i) => P(p, ys[i] + H1)), edgeIn.map((p, i) => P(p, ys[i] + H1)), upH), C);
    }
    // stone piers with lamps at the ramp foot
    for (const p of [inner[0], outer[0]]) {
      k.add('stpStone', boxMM(p[0] - 0.5, 0, p[1] - 0.5, p[0] + 0.5, 1.8, p[1] + 0.5), C);
      k.add('iron', cyl(0.08, 0.1, 2.0, 6, p[0], 1.8, p[1]));
      k.add('lamp', box(0.45, 0.6, 0.45, p[0], 3.8, p[1]));
      k.add('iron', pyramid(0.35, 0.35, 0.35, p[0], 4.4, p[1]));
    }
  }
  // ---- Barlow train shed
  const prof = pointedProfile(36.5, 29, 4.5, 12);
  k.add('stpShed', sweepZ(prof, -222, -22, 8.9));
  for (const s of [-1, 1]) k.add('stpBrick', boxMM(s * 36.5, 0, -222, s * 38.6, 5.2, -22), { su: 4, sv: 4 });
  k.add('stpBrick', boxMM(-38.6, 0, -223, 38.6, 4.5, -222), { su: 4, sv: 4 });
  const scr = shapeXY(prof.slice().reverse().concat([[-36.5, 4.5]]));
  uvXY(scr, 0, 0, 4.5, 4);
  k.add('stpScreen', xf(scr, 0, 0, -222.2));
  return k.build(grp);
}

// ====================================================================== 3. KING'S CROSS
export function createKingsCross() {
  const k = new Kit(); const grp = newGroup('KingsCross');
  const W = 38, HT = 25, SPR = 8.5, R = 13.5, CXS = [-17.5, 17.5], D = 3;
  // facade wall with the two great arched openings (extruded outline)
  const pts = [[-W, 0]];
  for (const cx of CXS) {
    pts.push([cx - R, 0], [cx - R, SPR]);
    arcPts(cx, SPR, R, PI, 0, 28).forEach(p => pts.push(p));
    pts.push([cx + R, 0]);
  }
  pts.push([W, 0], [W, HT], [-W, HT]);
  k.add('kxBrick', extrudeXY(pts, D, -D), { su: 4, sv: 4 });
  // recessed lower screens + glazed lunettes + arch rings
  for (const cx of CXS) {
    k.add('kxLower', boxMM(cx - R, 0, -D, cx + R, SPR, -1.5), { su: 2 * R, sv: SPR, u0: -(cx - R) / (2 * R), top: [0.5, 0.97] });
    const lun = [[cx - R, SPR]]; arcPts(cx, SPR, R, PI, 0, 32).forEach(p => lun.push(p));
    const lg = shapeXY(lun); uvXY(lg, cx - R, SPR, 2 * R, R);
    k.add('kxLunette', xf(lg, 0, 0, -1.5));
    const ring = new THREE.TorusGeometry(R + 0.45, 0.5, 6, 32, PI); ring.translate(cx, SPR, 0.05);
    k.add('kxBrick', ring, { su: 4, sv: 4 });
    for (const s of [-1, 1]) k.add('kxBrick', boxMM(cx + s * (R + 0.45) - 0.5, 0, -0.2, cx + s * (R + 0.45) + 0.5, SPR, 0.5), { su: 4, sv: 4 });
  }
  // cornice + string course + end piers
  k.add('kxBrick', boxMM(-W - 0.5, HT - 0.9, -D - 0.2, W + 0.5, HT, 0.45), { su: 4, sv: 4 });
  k.add('kxBrick', boxMM(-W - 0.3, HT, -D, W + 0.3, HT + 0.6, 0.2), { su: 4, sv: 4 });
  for (const x of [-W + 1, W - 1]) k.add('kxBrick', boxMM(x - 1.5, 0, -D, x + 1.5, HT + 1.2, 0.8), { su: 4, sv: 4 });
  // central clock tower
  k.add('kxBrick', boxMM(-3.5, 0, -3.6, 3.5, 32, 0.9), { su: 4, sv: 4 });
  k.add('kxBrick', boxMM(-4.0, 31.6, -4.1, 4.0, 32.4, 1.4), { su: 4, sv: 4 });
  for (const [x, z, ry] of [[0, 0.95, 0], [0, -3.65, PI], [3.55, -1.35, PI / 2], [-3.55, -1.35, -PI / 2]]) {
    const f = new THREE.CircleGeometry(2.3, 24); uvXY(f, -2.3, -2.3, 4.6, 4.6);
    k.add('clock', xf(f, x, 28.2, z, ry));
    k.add('kxBrick', xf(new THREE.RingGeometry(2.3, 2.75, 24), x - Math.sin(ry) * 0.02, 28.2, z - Math.cos(ry) * 0.02, ry), C);
  }
  // belfry stage + lead cap + spirelet
  k.add('kxBrick', boxMM(-2.6, 32.4, -2.7, 2.6, 34.8, 0.0), { su: 4, sv: 4 });
  for (const [x, z, ry] of [[0, 0.02, 0], [0, -2.72, PI], [2.62, -1.35, PI / 2], [-2.62, -1.35, -PI / 2]]) k.add('dark', plane(1.6, 1.6, x, 32.9, z, ry));
  k.add('kxBrick', boxMM(-3.0, 34.8, -3.1, 3.0, 35.2, 0.4), { su: 4, sv: 4 });
  k.add('lead', pyramid(3.0, 3.0, 1.6, 0, 35.2, -1.35), { su: 3, sv: 3 });
  k.add('lead', cyl(0.05, 0.45, 2.4, 8, 0, 36.6, -1.35), { su: 3, sv: 3 });
  k.add('gold', cyl(0.04, 0.04, 1.2, 4, 0, 39.0, -1.35));
  // office ranges either side
  for (const s of [-1, 1]) {
    const x0 = s < 0 ? -52 : 38, x1 = s < 0 ? -38 : 52;
    k.add('kxOffice', boxMM(x0, 0, -30, x1, 15, -0.5), { su: 4, sv: 15, top: [0.1, 0.985] });
    k.add('slate', gable(14.6, 30, 3.5, (x0 + x1) / 2, 15, -15.25, true), { su: 3, sv: 3 });
    const r0 = s < 0 ? -50 : 32.6, r1 = s < 0 ? -32.6 : 50;
    k.add('kxOffice', boxMM(r0, 0, -150, r1, s < 0 ? 15 : 11, -30), { su: 4, sv: 15, top: [0.1, 0.985] });
  }
  // twin train sheds
  for (const cx of CXS) {
    const g = new THREE.CylinderGeometry(R, R, 147, 28, 1, true, PI / 2, PI);
    g.rotateX(PI / 2); g.translate(cx, SPR, -3 - 73.5);
    scaleUV(g, 1, 147 / 9);
    k.add('kxShed', g);
    const e = [[cx - R, SPR]]; arcPts(cx, SPR, R, PI, 0, 24).forEach(p => e.push(p));
    const eg = shapeXY(e); uvXY(eg, cx - R, SPR, 2 * R, R);
    k.add('kxLunette', xf(eg, 0, 0, -150));
    k.add('kxBrick', boxMM(cx - R, 0, -150.5, cx + R, SPR, -149.5), { su: 4, sv: 4 });
  }
  k.add('kxBrick', boxMM(-4, 0, -150, 4, SPR + 0.6, -3), { su: 4, sv: 4 });
  for (const s of [-1, 1]) k.add('kxBrick', boxMM(s * 31, 0, -150, s * 32.6, SPR + 0.6, -3), { su: 4, sv: 4 });
  // western concourse: white latticed half-dome roof radiating from a central funnel
  {
    const CXc = -50, CZc = -45;
    const roofPts = [[1.2, 0], [1.5, 7], [3.2, 14], [6.5, 18.5], [11, 19.6], [17, 18.6], [23, 16.6], [28, 13.8], [30.5, 12]];
    const lg = new THREE.LatheGeometry(roofPts.map(V2), 28, PI, PI);
    scaleUV(lg, 24, 4); lg.translate(CXc, 0, CZc);
    k.add('kxLattice', lg);
    const wall = new THREE.LatheGeometry([[30.5, 0], [30.5, 12]].map(V2), 28, PI, PI);
    wall.translate(CXc, 0, CZc);
    k.add('kxGlass', wall);
    for (let i = 0; i <= 14; i++) { // mullions
      const a = PI + PI * i / 14;
      k.add('white', box(0.3, 12, 0.3, CXc + Math.sin(a) * 30.7, 0, CZc + Math.cos(a) * 30.7));
    }
  }
  // forecourt paving
  k.add('paving', boxMM(-52, 0, 0, 52, 0.05, 10), { su: 5, sv: 5 });
  return k.build(grp);
}

// ====================================================================== 4a. COVENT GARDEN MARKET
export function createCoventGardenMarket() {
  const k = new Kit(); const grp = newGroup('CoventGardenMarket');
  const L = 45, RH = 10, CH = 4.6, BU = { su: 36, sv: 10 };
  k.add('setts', boxMM(-50, 0, -31, 50, 0.04, 33), { su: 4, sv: 4 });
  // ranges
  const ranges = [[17, 24.5], [3, 8], [-8, -3], [-24.5, -17]];
  for (const [z0, z1] of ranges) {
    k.add('cgBay', boxMM(-L, 0, z0, L, RH, z1), BU);
    k.add('slate', gable(2 * L, z1 - z0, 2.2, 0, RH, (z0 + z1) / 2, true), { su: 3, sv: 3 });
    k.add('cgStone', boxMM(-L - 0.3, RH - 0.4, z0 - 0.3, L + 0.3, RH, z1 + 0.3), C);
  }
  // colonnades on the north and south fronts
  for (const s of [-1, 1]) {
    const zc = s * 27.2, zw = s * 24.5;
    for (let x = -L + 1.5; x <= L - 1.4; x += 4.4) tuscanColumn(k, 'cgCol', x, 0, zc, 0.38, CH);
    k.add('cgStone', boxMM(-L, CH, Math.min(zw, s * 27.8), L, CH + 0.8, Math.max(zw, s * 27.8)), { su: 4, sv: 4 });
    k.add('cgStone', boxMM(-L - 0.2, CH + 0.8, Math.min(zw, s * 28.0), L + 0.2, CH + 1.05, Math.max(zw, s * 28.0)), C);
    // balustrade on the terrace
    k.add('cgStone', boxMM(-L, CH + 1.05, s * 27.5 - 0.2, L, CH + 1.25, s * 27.5 + 0.2), C);
    k.add('cgStone', boxMM(-L, CH + 2.0, s * 27.5 - 0.25, L, CH + 2.2, s * 27.5 + 0.25), C);
    for (let x = -L + 0.3; x <= L; x += 0.55) k.add('cgStone', cyl(0.08, 0.1, 0.75, 5, x, CH + 1.25, s * 27.5), C);
    for (let x = -L; x <= L; x += 6.6) k.add('cgStone', boxMM(x - 0.3, CH + 1.05, s * 27.5 - 0.3, x + 0.3, CH + 2.3, s * 27.5 + 0.3), C);
    k.add('dark', boxMM(-L, 0, Math.min(zw, s * 27.8), L, 0.02, Math.max(zw, s * 27.8)));
  }
  // glass roofs over the halls and the central avenue
  for (const [z0, z1] of [[8, 17], [-3, 3], [-17, -8]]) {
    const hw = (z1 - z0) / 2, zc = (z0 + z1) / 2, rise = z1 - z0 > 7 ? 4.2 : 3.2;
    const g = new THREE.CylinderGeometry(hw, hw, 2 * L + 0.4, 20, 1, true, 0, PI);
    g.rotateZ(PI / 2); g.scale(1, rise / hw, 1); g.translate(0, RH - 0.4, zc);
    scaleUV(g, 6, (2 * L) / 4.5);
    k.add('cgGlass', g);
    for (const s of [-1, 1]) {
      const e = [[-hw, 0]]; arcPts(0, 0, 1, PI, 0, 16).forEach(([x, y]) => e.push([x * hw, y * rise]));
      const eg = shapeXY(e); uvXY(eg, -hw, 0, 2 * hw / 3, rise / 2);
      eg.rotateY(s * PI / 2); eg.translate(s * (L + 0.2), RH - 0.4, zc);
      k.add('cgGlass', eg);
    }
    for (let x = -L; x <= L; x += 7.5) { // iron ribs
      const rib = new THREE.TorusGeometry(1, 0.06 / hw, 4, 16, PI); rib.scale(hw, rise, hw); rib.rotateY(PI / 2); rib.translate(x, RH - 0.4, zc);
      k.add('iron', rib);
    }
  }
  // end porticoes with pediments (east & west)
  for (const s of [-1, 1]) {
    const xc = s * (L + 1.7);
    for (const z of [-5.4, -1.8, 1.8, 5.4]) tuscanColumn(k, 'cgCol', xc, 0, z, 0.42, CH + 0.4);
    k.add('cgStone', boxMM(s * L, CH + 0.4, -7.2, s * (L + 2.6), CH + 1.3, 7.2), { su: 4, sv: 4 });
    k.add('cgStone', gable(2.9, 15, 3.0, s * (L + 1.35), CH + 1.3, 0, true), { su: 4, sv: 4 });
    k.add('dark', boxMM(s * L, 0, -7, s * (L + 2.6), 0.03, 7));
  }
  // cafe umbrellas + tables on the piazza
  const umb = [[-36, 30.5], [-27, 31], [-18, 30.5], [18, 30.5], [27, 31], [36, 30.5], [-48.5, 12], [-48.5, -12], [48.5, 12]];
  umb.forEach(([x, z], i) => {
    const c = new THREE.ConeGeometry(1.7, 0.7, 8, 1, true); c.translate(x, 2.55, z);
    k.add(i % 2 ? 'umbB' : 'umbA', c);
    k.add('iron', cyl(0.04, 0.04, 2.3, 4, x, 0, z));
    k.add('white', cyl(0.5, 0.5, 0.05, 10, x, 0.72, z));
    for (let j = 0; j < 3; j++) { const a = j * 2.1 + i; k.add('iron', box(0.4, 0.45, 0.4, x + Math.cos(a) * 1.0, 0, z + Math.sin(a) * 1.0)); }
  });
  return k.build(grp);
}

// ====================================================================== 4b. ST PAUL'S, COVENT GARDEN
export function createStPaulsCoventGarden() {
  const k = new Kit(); const grp = newGroup('StPaulsCoventGarden');
  const W = 10, Z0 = -24, ZF = 10, ZP = 21.5, WH = 12, RH = 7;
  k.add('spSide', boxMM(-W, 0, Z0, W, WH, ZF), { su: 6, sv: WH, u0: 0.5 });
  k.add('spFront', plane(2 * W, WH, 0, 0, ZF + 0.04));
  for (const x of [-W, W]) for (const z of [Z0, ZF]) k.add('quoin', boxMM(x - 0.5, 0, z - 0.5, x + 0.5, WH, z + 0.5), { su: 1, sv: 4 });
  // podium under the portico
  k.add('cgStone', boxMM(-W - 0.6, 0, ZF, W + 0.6, 0.6, ZP), { su: 4, sv: 4 });
  // great roof with deep overhanging eaves, covering the portico
  k.add('spRoof', gable(ZP - Z0 + 1.6, 2 * W + 6, RH, 0, WH, (ZP + Z0 - 1.6) / 2 + 0.8 - 0.8), { su: 3, sv: 3 });
  // tympana
  const tg = () => uvXY(shapeXY([[-W - 3, 0], [W + 3, 0], [0, RH]]), -W - 3, 0, 2 * W + 6, RH);
  k.add('spTymp', xf(tg(), 0, WH, ZP + 0.85));
  k.add('spTymp', xf(tg(), 0, WH, Z0 - 0.85, PI));
  // eaves soffit/fascia + brackets (mutules) along the sides
  k.add('cgStone', boxMM(-W - 3.05, WH - 0.5, Z0 - 0.85, W + 3.05, WH, ZP + 0.85), { su: 4, sv: 4, top: [0.3, 0.3] });
  for (let z = Z0; z <= ZP; z += 1.6) for (const s of [-1, 1]) k.add('cgStone', boxMM(s * W, WH - 1.0, z - 0.18, s * (W + 2.9), WH - 0.5, z + 0.18), C);
  for (let x = -W - 2.4; x <= W + 2.5; x += 1.6) k.add('cgStone', boxMM(x - 0.18, WH - 1.0, ZP - 2, x + 0.18, WH - 0.5, ZP + 0.7), C);
  // portico: two Tuscan columns between square corner piers, architrave beam
  for (const x of [-3.3, 3.3]) tuscanColumn(k, 'cgStone', x, 0.6, 19.6, 0.8, WH - 1.0 - 0.6, 16);
  for (const x of [-W + 0.6, W - 0.6]) {
    k.add('cgStone', boxMM(x - 0.9, 0.6, 18.7, x + 0.9, WH - 1.4, 20.5), { su: 4, sv: 4 });
    k.add('cgStone', boxMM(x - 1.05, WH - 1.4, 18.55, x + 1.05, WH - 1.0, 20.65), C);
  }
  k.add('cgStone', boxMM(-W - 0.4, WH - 1.0, 18.8, W + 0.4, WH - 0.5, 20.4), C);
  // side walls of the portico (short antae)
  for (const s of [-1, 1]) k.add('spBrick', boxMM(s * (W - 0.3), 0.6, ZF, s * W, 3.0, ZF + 1.4), { su: 4, sv: 4 });
  // bellcote at the west end of the ridge
  const bz = Z0 + 2.5, by = WH + RH * (1 - 0) - 1.2;
  k.add('cgStone', boxMM(-1.3, by - 1, bz - 1.3, 1.3, by + 1.2, bz + 1.3), { su: 4, sv: 4 });
  for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.add('cgStone', box(0.3, 1.8, 0.3, px * 1.0, by + 1.2, bz + pz * 1.0), C);
  k.add('black', box(0.9, 1.0, 0.9, 0, by + 1.4, bz));
  k.add('cgStone', boxMM(-1.4, by + 3.0, bz - 1.4, 1.4, by + 3.3, bz + 1.4), C);
  k.add('lead', xf(new THREE.SphereGeometry(1.1, 12, 6, 0, 2 * PI, 0, PI / 2), 0, by + 3.3, bz), { su: 2, sv: 2 });
  k.add('gold', cyl(0.05, 0.05, 1.3, 4, 0, by + 4.3, bz));
  // churchyard railing hint along the front
  const rg = plane(26, 2.2, 0, 0, 24); scaleUV(rg, 26 / 2.4, 1); k.add('rail', rg);
  k.add('setts', boxMM(-14, 0, ZF, 14, 0.03, 25), { su: 4, sv: 4 });
  return k.build(grp);
}

// ====================================================================== 5. CAMDEN HIGH STREET SHOPS
// giant facade sculptures. Each returns parts in local coords (origin = bottom centre, on the wall plane z=0),
// sized ~6 x 5 m, depth within z 0..1.45.
const SCULPT = {
  boot(add) {
    add('sc_black', extrudeXY([[-2.35, 0.55], [2.2, 0.55], [2.75, 0.75], [2.95, 1.15], [2.6, 1.6], [1.4, 1.95], [0.4, 2.35], [-0.1, 4.7], [-2.2, 4.7], [-2.3, 1.2]], 1.2, 0.15));
    add('sc_sole', extrudeXY([[-2.45, 0], [2.3, 0], [2.95, 0.3], [3.05, 0.65], [-2.5, 0.65]], 1.3, 0.1));
    add('sc_yellow', boxMM(-2.5, 0.62, 0.08, 3.02, 0.72, 1.42));
    add('sc_yellow', extrudeXY([[-2.3, 4.2], [-1.95, 4.2], [-1.95, 5.3], [-2.3, 5.3]], 0.5, 0.5)); // heel loop
    for (let i = 0; i < 7; i++) { const t = i / 6, x = 0.25 - 0.4 * t, y = 2.45 + 2.0 * t; add('sc_silver', xf(new THREE.CylinderGeometry(0.11, 0.11, 0.1, 8).rotateX(PI / 2), x - 0.3, y, 1.38)); }
    for (let i = 0; i < 6; i++) { const t = i / 5; add('sc_white', beam([0.0 - 0.4 * t, 2.5 + 2.0 * t], [-0.55 - 0.4 * t, 2.55 + 2.0 * t], 0.08, 0.06, 1.4)); }
  },
  dragon(add) {
    const P = []; for (let i = 0; i <= 14; i++) { const t = i / 14; P.push([-3.2 + 6.0 * t, 2.2 + Math.sin(t * PI * 1.6 + 0.4) * 0.8 + t * 0.9, 0.72 - 0.25 * (1 - t)]); }
    P.forEach(([x, y, z], i) => add('sc_green', sph(0.22 + 0.5 * (i / 14), x, y, z, 10, 8)));
    const [hx, hy] = P[14];
    add('sc_green', xf(new THREE.BoxGeometry(1.6, 0.9, 1.1), hx + 0.7, hy + 0.35, 0.75, 0, 0, 0.25));
    add('sc_green', xf(new THREE.BoxGeometry(1.0, 0.35, 0.9), hx + 1.5, hy + 0.35, 0.75, 0, 0, 0.1));
    add('sc_red', xf(new THREE.BoxGeometry(1.0, 0.12, 0.3), hx + 2.0, hy + 0.05, 0.85, 0, 0, -0.3));
    add('sc_yellow', sph(0.16, hx + 0.9, hy + 0.85, 1.25, 8, 6));
    add('sc_black', sph(0.08, hx + 0.94, hy + 0.87, 1.4, 6, 4));
    for (const dz of [0.35, 1.05]) add('sc_yellow', xf(new THREE.ConeGeometry(0.15, 0.8, 6), hx + 0.3, hy + 1.1, dz, 0, 0, 0.6));
    for (let i = 2; i < 14; i += 2) { const [x, y, z] = P[i]; const r = 0.22 + 0.5 * (i / 14); add('sc_yellow', xf(new THREE.ConeGeometry(0.15, 0.5, 5), x, y + r + 0.15, z)); }
    add('sc_dkgreen', extrudeXY([[-0.6, 3.0], [-1.6, 5.4], [-0.6, 4.6], [0.2, 5.6], [0.7, 4.5], [1.6, 5.2], [1.3, 3.2]], 0.12, 0.12));
    add('sc_dkgreen', extrudeXY([[-3.6, 1.8], [-3.3, 1.4], [-3.0, 1.9]], 0.15, 0.5));
    for (const [x, y] of [[-1.0, 2.4], [1.3, 2.4]]) { add('sc_green', limb([x, y, 0.8], [x + 0.3, y - 1.4, 0.9], 0.18, 0.12)); add('sc_yellow', xf(new THREE.ConeGeometry(0.12, 0.4, 5), x + 0.45, y - 1.5, 0.9, 0, 0, -PI / 2)); }
  },
  guitar(add) {
    const o = [0, 1.0], C1 = [[0, 0, 1.55], [0, 2.05, 1.15]], pts = [];
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * 2 * PI, d = [Math.cos(a), Math.sin(a)]; let best = 0;
      for (const [cx, cy, r] of C1) { const ox = cx - o[0], oy = cy - o[1], b = d[0] * ox + d[1] * oy, q = b * b - (ox * ox + oy * oy - r * r); if (q >= 0) best = Math.max(best, b + Math.sqrt(q)); }
      pts.push([o[0] + d[0] * best, o[1] + d[1] * best]);
    }
    add('sc_red', extrudeXY(pts, 0.55, 0.2));
    add('sc_white', extrudeXY([[0.35, -0.2], [1.1, 0.2], [1.0, 1.7], [0.5, 2.3], [-0.3, 2.2], [-0.2, 1.0]], 0.08, 0.75));
    for (const y of [0.4, 1.4]) add('sc_black', boxMM(-0.55, y, 0.75, 0.55, y + 0.3, 0.9));
    add('sc_silver', boxMM(-0.6, -0.15, 0.75, 0.6, 0.05, 0.88));
    add('sc_brown', boxMM(-0.28, 2.6, 0.35, 0.28, 6.4, 0.65));
    add('sc_black', extrudeXY([[-0.35, 6.4], [0.35, 6.4], [0.55, 7.5], [-0.45, 7.4]], 0.32, 0.34));
    for (let i = -1; i <= 1; i++) add('sc_silver', boxMM(i * 0.14 - 0.02, 0.0, 0.84, i * 0.14 + 0.02, 6.5, 0.88));
    for (let i = 0; i < 6; i++) add('sc_silver', xf(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 6), (i % 2 ? 0.62 : -0.52), 6.6 + (i >> 1) * 0.3, 0.6, 0, 0, PI / 2));
  },
  jeans(add) {
    add('sc_denim', extrudeXY([[-1.65, 4.6], [1.65, 4.6], [1.85, 3.0], [2.1, 0], [0.35, 0], [0, 2.6], [-0.35, 0], [-2.1, 0], [-1.85, 3.0]], 0.6, 0.3));
    add('sc_brown', boxMM(-1.7, 4.25, 0.88, 1.7, 4.6, 0.98));
    add('sc_silver', boxMM(-0.2, 4.28, 0.97, 0.2, 4.57, 1.02));
    add('sc_yellow', boxMM(-0.03, 3.0, 0.9, 0.03, 4.25, 0.95));
    for (const s of [-1, 1]) {
      add('sc_yellow', beam([s * 1.6, 3.7], [s * 0.7, 3.95], 0.05, 0.05, 0.93));
      add('sc_yellow', beam([s * 1.95, 1.3], [s * 0.35 + s * 0.05, 1.3], 0.05, 0.05, 0.93));
      add('sc_denim', boxMM(s > 0 ? 0.35 : -2.15, -0.25, 0.28, s > 0 ? 2.15 : -0.35, 0.05, 0.94));
    }
  },
  skull(add) {
    const s = new THREE.SphereGeometry(1, 18, 12); s.scale(2.0, 2.1, 1.3); s.translate(0, 3.1, 0.15);
    add('sc_white', s);
    add('sc_white', boxMM(-1.25, 0.6, 0.25, 1.25, 1.7, 1.25));
    for (let i = -2; i <= 2; i++) add('sc_black', boxMM(i * 0.45 - 0.04, 0.9, 1.24, i * 0.45 + 0.04, 1.7, 1.3));
    add('sc_black', boxMM(-1.2, 1.3, 1.24, 1.2, 1.36, 1.3));
    for (const x of [-0.78, 0.78]) add('sc_black', xf(new THREE.CylinderGeometry(0.55, 0.5, 0.3, 14).rotateX(PI / 2), x, 3.1, 1.3));
    add('sc_black', extrudeXY([[-0.25, 2.0], [0.25, 2.0], [0, 2.6]], 0.3, 1.1));
    for (const s2 of [-1, 1]) {
      add('sc_white', limb([-2.8 * s2, 0.6, 0.2], [2.8 * s2, 5.2, 0.2], 0.28, 0.28));
      add('sc_white', sph(0.4, -2.95 * s2, 0.45, 0.25)); add('sc_white', sph(0.4, -2.55 * s2, 0.35, 0.25));
      add('sc_white', sph(0.4, 2.95 * s2, 5.35, 0.25)); add('sc_white', sph(0.4, 2.55 * s2, 5.45, 0.25));
    }
  },
  plane(add) {
    const parts = [];
    const fus = new THREE.CylinderGeometry(0.62, 0.62, 5.2, 14); fus.rotateZ(PI / 2); fus.translate(0, 0, 0.78);
    parts.push(['sc_silver', fus]);
    const nose = new THREE.SphereGeometry(0.62, 12, 8, 0, 2 * PI, 0, PI / 2); nose.rotateZ(-PI / 2); nose.scale(1.4, 1, 1); nose.translate(2.6, 0, 0.78);
    parts.push(['sc_silver', nose]);
    const tail = new THREE.ConeGeometry(0.62, 1.8, 14); tail.rotateZ(PI / 2); tail.translate(-3.5, 0.1, 0.78);
    parts.push(['sc_silver', tail]);
    parts.push(['sc_red', extrudeXY([[-4.3, 0.2], [-3.4, 0.4], [-3.6, 2.3], [-4.4, 2.3]], 0.12, 0.72)]);
    parts.push(['sc_red', boxMM(-3.4, -0.1, 1.38, 3.0, 0.12, 1.42)]);
    parts.push(['sc_silver', extrudeXY([[0.9, -0.2], [-0.3, -0.25], [-1.6, -2.0], [-0.8, -2.05]], 0.1, 1.3)]);
    parts.push(['sc_silver', extrudeXY([[-3.5, 0.05], [-4.0, 0.05], [-4.6, -0.8], [-4.2, -0.8]], 0.08, 1.3)]);
    for (let i = 0; i < 9; i++) parts.push(['sc_denim', boxMM(-2.6 + i * 0.55, 0.2, 1.35, -2.35 + i * 0.55, 0.42, 1.41)]);
    parts.push(['sc_black', boxMM(2.1, 0.15, 1.3, 2.7, 0.5, 1.36)]);
    for (const [k2, g] of parts) { g.rotateZ(0.2); g.translate(0, 2.6, 0); add(k2, g); }
  },
  trainer(add) {
    add('sc_white', extrudeXY([[-2.9, 0], [2.6, 0], [3.1, 0.25], [3.2, 0.7], [-2.95, 0.75]], 1.3, 0.1));
    add('sc_pink', extrudeXY([[-2.85, 0.75], [3.0, 0.75], [2.7, 1.45], [1.2, 2.0], [0.0, 2.9], [-1.6, 3.1], [-2.6, 2.7], [-2.95, 1.6]], 1.15, 0.18));
    add('sc_turq', extrudeXY([[-2.0, 1.0], [-0.4, 2.3], [-0.6, 1.6], [1.6, 1.8], [0.1, 0.9], [0.3, 1.5]], 0.08, 1.31));
    add('sc_white', extrudeXY([[-2.95, 2.4], [-1.5, 3.2], [-1.2, 2.9], [-2.6, 2.1]], 0.1, 1.31));
    add('sc_yellow', extrudeXY([[-3.0, 0.75], [-2.3, 0.75], [-2.35, 2.3], [-2.95, 2.4]], 0.06, 1.33));
    for (let i = 0; i < 5; i++) add('sc_white', limb([0.1 + i * 0.32, 2.85 - i * 0.22, 0.15], [0.35 + i * 0.32, 2.9 - i * 0.22, 1.35], 0.07, 0.07, 5));
  },
};
const SCULPT_ORDER = ['boot', 'dragon', 'guitar', 'jeans', 'skull', 'plane', 'trainer'];

export function createCamdenShops(length = 120) {
  const k = new Kit(); const grp = newGroup('CamdenShops');
  const r = rng(hash('camden' + length));
  const L2 = length / 2, D = 14;
  // plot widths filling the length exactly
  const widths = []; let acc = 0;
  while (acc < length) { const w = [6.5, 7, 7.5, 8, 9, 10][(r() * 6) | 0]; widths.push(w); acc += w; }
  const over = acc - length; if (widths.length > 1 && widths[widths.length - 1] - over < 5) { widths.pop(); } else widths[widths.length - 1] -= over;
  const sumW = widths.reduce((a, b) => a + b, 0), sc = length / sumW;
  let x = -L2, si = 0, slotOff = (r() * CAM_SLOTS.length) | 0;
  widths.forEach((w0, i) => {
    const w = w0 * sc, x0 = x, x1 = x + w, cx = (x0 + x1) / 2; x = x1;
    const h = 10.4 + r() * 2.6, slot = (i + slotOff) % CAM_SLOTS.length;
    const [front, rest] = splitTris(boxMM(x0, 0, -D, x1, h, 0), (c, n) => n.z > 0.9);
    const uv = front.attributes.uv.array, p = front.attributes.position.array;
    for (let v = 0; v < p.length / 3; v++) { uv[v * 2] = (slot + Math.min(0.998, Math.max(0.002, (p[v * 3] - x0) / w))) / CAM_SLOTS.length; uv[v * 2 + 1] = p[v * 3 + 1] / h; }
    k.add('camFacade', front);
    k.add('camBrick', rest, { su: 4, sv: 4, top: [0.04, 0.96] });
    k.add('camTrim', boxMM(x0 + 0.02, h - 1.25, 0, x1 - 0.02, h - 0.95, 0.3));
    k.add('camTrim', boxMM(x0 + 0.02, h, -D, x1 - 0.02, h + 0.15, -D + 0.01 + 0.3));
    k.add('camBrick', boxMM(x0 + 0.02, h, -0.35, x1 - 0.02, h + 0.5, 0), { su: 4, sv: 4, top: [0.04, 0.96] });
    if (i % 2 === 0 && i > 0) k.add('camBrick', boxMM(x0 - 0.6, h, -9, x0 + 0.6, h + 2.2, -6.5), { su: 4, sv: 4, top: [0.04, 0.96] });
    // shop fascia projecting slightly
    k.add('camTrim', boxMM(x0 + 0.05, 4.3, 0, x1 - 0.05, 4.45, 0.35));
    // giant sculpture on every other plot (alternating start keeps neighbours apart)
    if (i % 2 === 1 || widths.length === 1) {
      const type = SCULPT_ORDER[si++ % SCULPT_ORDER.length];
      const parts = [];
      SCULPT[type]((key, geo) => { if (type === 'guitar') geo.rotateZ(-1.05); parts.push([key, geo]); });
      const bb = new THREE.Box3(), tb = new THREE.Box3();
      for (const [, geo] of parts) { geo.computeBoundingBox(); tb.copy(geo.boundingBox); bb.union(tb); }
      // fit into the wall zone y 4.7 .. 10.1 and roughly the plot width
      const s = Math.min(1.2, (w * 1.1) / (bb.max.x - bb.min.x), 5.4 / (bb.max.y - bb.min.y));
      const hw = (bb.max.x - bb.min.x) * s / 2, ccx = Math.min(L2 - hw, Math.max(-L2 + hw, cx));
      const ox = ccx - (bb.min.x + bb.max.x) / 2 * s, oy = 4.7 - bb.min.y * s;
      for (const [key, geo] of parts) { geo.scale(s, s, 1); geo.translate(ox, oy, 0); k.add(key, geo); }
    }
  });
  // pavement-edge kerb line at the building foot (doorsteps)
  k.add('dark', boxMM(-L2, 0, -0.01, L2, 0.12, 0.25));
  return k.build(grp);
}

// ====================================================================== 6. CAMDEN LOCK RAILWAY BRIDGE
export function createCamdenLockBridge(span = 30) {
  const k = new Kit(); const grp = newGroup('CamdenLockBridge');
  const half = Math.max(13, span / 2), Y0 = 5.8, Y1 = 8.0, D = 4, AB = half + 5;
  // main plate girders (front & back) with flanges
  for (const s of [-1, 1]) {
    const zo = s * D, zi = s * (D - 0.45);
    k.add('clIron', boxMM(-half, Y0 + 0.2, Math.min(zo, zi), half, Y1 - 0.2, Math.max(zo, zi)));
    k.add('clIron', boxMM(-half - 0.3, Y0, s * (D - 0.6), half + 0.3, Y0 + 0.22, s * (D + 0.25)));
    k.add('clIron', boxMM(-half - 0.3, Y1 - 0.22, s * (D - 0.6), half + 0.3, Y1, s * (D + 0.25)));
    k.add('clGirder', plane(2 * half, Y1 - Y0 - 0.44, 0, Y0 + 0.22, s * (D + 0.03), s > 0 ? 0 : PI));
    // end stiffeners over the bearings
    for (const ex of [-half + 0.4, half - 0.4]) k.add('clIron', boxMM(ex - 0.2, Y0, s * (D - 0.5), ex + 0.2, Y1, s * (D + 0.2)));
    // parapet railing on top
    const rg = plane(2 * half, 1.3, 0, Y1, s * (D - 0.2)); scaleUV(rg, 2 * half / 2.4, 1); k.add('rail', rg);
  }
  // deck + cross girders (all above y = 5.8)
  k.add('clIron', boxMM(-half, Y0 + 0.45, -D + 0.45, half, Y0 + 1.1, D - 0.45));
  for (let x = -half + 1; x <= half - 1; x += 2) k.add('clIron', boxMM(x - 0.14, Y0, -D + 0.45, x + 0.14, Y0 + 0.45, D - 0.45));
  k.add('dark', boxMM(-half, Y0 + 1.1, -D + 0.45, half, Y0 + 1.5, D - 0.45));
  // brick abutments outside the road corridor (|x| > 12.5)
  for (const s of [-1, 1]) {
    const a = s * 12.6, b = s * AB, e = s * half;
    const lo = (p, q) => [Math.min(p, q), Math.max(p, q)];
    let [x0, x1] = lo(a, b);
    k.add('clBrick', boxMM(x0, 0, -D - 1.2, x1, Y0, D + 1.2), { su: 4, sv: 4 });
    [x0, x1] = lo(e, b);
    k.add('clBrick', boxMM(x0, Y0, -D - 1.2, x1, Y1 + 0.9, D + 1.2), { su: 4, sv: 4 });
    [x0, x1] = lo(a - s * 0.15, b);
    k.add('clStone', boxMM(x0, Y0 - 0.35, -D - 1.3, x1, Y0, D + 1.3));
    [x0, x1] = lo(e - s * 0.15, b + s * 0.15);
    k.add('clStone', boxMM(x0, Y1 + 0.9, -D - 1.35, x1, Y1 + 1.2, D + 1.35));
    [x0, x1] = lo(a, a + s * 0.5);
    k.add('clStone', boxMM(x0, 0, -D - 1.3, x1, 0.6, D + 1.3)); // plinth
  }
  return k.build(grp);
}
