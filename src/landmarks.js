// Procedural London landmarks for the top-deck bus game.
// Units: meters, Y up, ground at y=0. Every factory returns a THREE.Group whose origin is the
// centre of its footprint at ground level; "front" faces +Z unless noted.
// Detail is carried mostly by canvas facade textures; geometry sharing a material is merged.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const SQ2 = Math.SQRT2;

// ---------------------------------------------------------------------------------------------
// Caches
// ---------------------------------------------------------------------------------------------
const TEX = new Map();
const MAT = new Map();
const GEO = new Map();

function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function shade(hex, f) {
  const n = parseInt(hex.slice(1), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${c((n >> 16) & 255)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

function canvasTex(key, w, h, draw, repeat = true) {
  if (TEX.has(key)) return TEX.get(key);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  TEX.set(key, t);
  return t;
}

function lambert(key, color, map = null, extra = {}) {
  const k = 'L:' + key;
  if (!MAT.has(k)) MAT.set(k, new THREE.MeshLambertMaterial({ color: map ? 0xffffff : color, map, ...extra }));
  return MAT.get(k);
}
function phong(key, params) {
  const k = 'P:' + key;
  if (!MAT.has(k)) MAT.set(k, new THREE.MeshPhongMaterial(params));
  return MAT.get(k);
}
const goldMat = () => phong('gold', { color: 0xd2a63c, specular: 0x8a6a20, shininess: 45, emissive: 0x2a1e05 });
const bronzeMat = () => phong('bronze', { color: 0x3b3a33, specular: 0x4a4636, shininess: 25 });
const blackMat = () => lambert('black', 0x1a1a1a);
const waterMat = () => phong('water', { color: 0xffffff, map: waterTex(), specular: 0xcfe6f5, shininess: 80 });

// ---------------------------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------------------------
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _v = new THREE.Vector3(), _s = new THREE.Vector3();

function xf(g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz);
  _q.setFromEuler(_e);
  _m4.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
  g.applyMatrix4(_m4);
  return g;
}

function prep(g) {
  let n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  if (!n.attributes.uv) n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2));
  n.clearGroups();
  n.morphAttributes = {};
  return n;
}

// Box-projected UVs in (already transformed) object space, per triangle, using the face normal.
// Vertical faces: u = horizontal / tw + ou, v = (y - oy) / th. Top/bottom faces: fixed texel
// near the top edge of the texture (a stone band) unless top=true, then tiled in XZ.
function projUV(g, tw, th, ou = 0, oy = 0, top = false) {
  const p = g.attributes.position.array, uv = g.attributes.uv.array;
  const tris = p.length / 9;
  for (let t = 0; t < tris; t++) {
    const i = t * 9;
    const ax = p[i + 3] - p[i], ay = p[i + 4] - p[i + 1], az = p[i + 5] - p[i + 2];
    const bx = p[i + 6] - p[i], by = p[i + 7] - p[i + 1], bz = p[i + 8] - p[i + 2];
    const nx = Math.abs(ay * bz - az * by), ny = Math.abs(az * bx - ax * bz), nz = Math.abs(ax * by - ay * bx);
    for (let k = 0; k < 3; k++) {
      const x = p[i + k * 3], y = p[i + k * 3 + 1], z = p[i + k * 3 + 2];
      let u, v;
      if (ny > nx && ny > nz) {
        if (top) { u = x / tw + ou; v = z / th; } else { u = 0.02; v = 0.995; }
      } else if (nx > nz) { u = z / tw + ou; v = (y - oy) / th; }
      else { u = x / tw + ou; v = (y - oy) / th; }
      uv[(t * 3 + k) * 2] = u;
      uv[(t * 3 + k) * 2 + 1] = v;
    }
  }
  g.attributes.uv.needsUpdate = true;
  return g;
}
function scaleUV(g, su, sv) {
  const uv = g.attributes.uv.array;
  for (let i = 0; i < uv.length; i += 2) { uv[i] *= su; uv[i + 1] *= sv; }
  return g;
}

function prismGeom(len, w, h, axis = 'x') {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h);
  const g = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
  g.translate(0, 0, -len / 2);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  return g;
}

function tubeGeom(a, b, r, seg = 6, rb = r) {
  const d = new THREE.Vector3().subVectors(b, a);
  const len = d.length();
  const g = new THREE.CylinderGeometry(r, rb, len, seg, 1);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  g.applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1)));
  return g;
}

// Collects geometries per material and merges them into one mesh per material.
class Kit {
  constructor() { this.parts = new Map(); }
  add(mat, g, uv, m4) {
    g = prep(g);
    if (m4) g.applyMatrix4(m4);
    if (Array.isArray(uv)) projUV(g, ...uv);
    else if (uv && uv.scale) scaleUV(g, uv.scale[0], uv.scale[1]);
    let a = this.parts.get(mat);
    if (!a) this.parts.set(mat, (a = []));
    a.push(g);
    return g;
  }
  // y is the bottom of the shape for box/cyl/pyr/cone.
  box(mat, w, h, d, x = 0, y = 0, z = 0, uv, ry = 0) {
    return this.add(mat, xf(new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, 0, ry, 0), uv);
  }
  cyl(mat, rt, rb, h, x = 0, y = 0, z = 0, seg = 8, uv, ry = 0, open = false) {
    return this.add(mat, xf(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), x, y + h / 2, z, 0, ry, 0), uv);
  }
  // square pyramid (faces aligned with axes); half = half side length at base
  pyr(mat, half, h, x = 0, y = 0, z = 0, uv, ry = 0) {
    return this.add(mat, xf(new THREE.ConeGeometry(half * SQ2, h, 4), x, y + h / 2, z, 0, Math.PI / 4 + ry, 0), uv);
  }
  // square frustum
  frus(mat, halfTop, halfBot, h, x = 0, y = 0, z = 0, uv, ry = 0) {
    return this.add(mat, xf(new THREE.CylinderGeometry(halfTop * SQ2, halfBot * SQ2, h, 4), x, y + h / 2, z, 0, Math.PI / 4 + ry, 0), uv);
  }
  cone(mat, r, h, x = 0, y = 0, z = 0, seg = 8, uv) {
    return this.add(mat, xf(new THREE.ConeGeometry(r, h, seg), x, y + h / 2, z), uv);
  }
  sphere(mat, r, x, y, z, sx = 1, sy = 1, sz = 1, ws = 10, hs = 7, m4) {
    return this.add(mat, xf(new THREE.SphereGeometry(r, ws, hs), x, y, z, 0, 0, 0, sx, sy, sz), undefined, m4);
  }
  tube(mat, a, b, r, seg = 6, rb = r) { return this.add(mat, tubeGeom(a, b, r, seg, rb)); }
  build(group = new THREE.Group()) {
    for (const [mat, gs] of this.parts) {
      const g = gs.length === 1 ? gs[0] : mergeGeometries(gs, false);
      if (!g) throw new Error('landmarks: mergeGeometries failed');
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, mat);
      group.add(mesh);
    }
    this.parts.clear();
    return group;
  }
}

// ---------------------------------------------------------------------------------------------
// Canvas drawing helpers
// ---------------------------------------------------------------------------------------------
function speckle(ctx, w, h, seed = 1, amp = 0.08, density = 1 / 30) {
  const r = rng(seed);
  const n = Math.floor(w * h * density);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = r() < 0.5 ? `rgba(0,0,0,${amp * r()})` : `rgba(255,255,255,${amp * r()})`;
    ctx.fillRect((r() * w) | 0, (r() * h) | 0, 1 + ((r() * 3) | 0), 1 + ((r() * 2) | 0));
  }
}
function lancetPath(ctx, x, y, w, h) {
  ctx.beginPath();
  ctx.moveTo(x, y + h);
  ctx.lineTo(x, y + w * 0.75);
  ctx.quadraticCurveTo(x, y + w * 0.12, x + w / 2, y);
  ctx.quadraticCurveTo(x + w, y + w * 0.12, x + w, y + w * 0.75);
  ctx.lineTo(x + w, y + h);
  ctx.closePath();
}
function lancet(ctx, x, y, w, h, fill) { ctx.fillStyle = fill; lancetPath(ctx, x, y, w, h); ctx.fill(); }
function glassGrad(ctx, y0, y1, a = '#4a5866', b = '#1f262e') {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, a); g.addColorStop(1, b);
  return g;
}

// Gothic vertical panelling (Elizabeth Tower, Victoria Tower). One tile = `cols` lancet panels.
function gothicPanelTex(key, base, cols = 2) {
  return canvasTex(key, 128, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 3);
    const cw = w / cols;
    for (let i = 0; i < cols; i++) {
      const x = i * cw;
      lancet(ctx, x + cw * 0.16, h * 0.08, cw * 0.68, h * 0.86, shade(base, 0.8));
      lancet(ctx, x + cw * 0.24, h * 0.14, cw * 0.52, h * 0.36, shade(base, 0.68));
      lancet(ctx, x + cw * 0.24, h * 0.56, cw * 0.52, h * 0.36, shade(base, 0.68));
      lancet(ctx, x + cw * 0.36, h * 0.2, cw * 0.28, h * 0.26, glassGrad(ctx, h * 0.2, h * 0.46));
      ctx.fillStyle = shade(base, 0.9); ctx.fillRect(x + cw * 0.16, h * 0.5, cw * 0.68, 4);
      ctx.fillStyle = shade(base, 1.14); ctx.fillRect(x, 0, 4, h);
      ctx.fillStyle = shade(base, 0.66); ctx.fillRect(x + 4, 0, 2, h);
      ctx.fillStyle = shade(base, 1.06); ctx.fillRect(x + cw / 2 - 1, h * 0.1, 2, h * 0.84);
    }
    ctx.fillStyle = shade(base, 1.12); ctx.fillRect(0, 0, w, 7);
    ctx.fillStyle = shade(base, 0.6); ctx.fillRect(0, 7, w, 3);
  });
}

// Gothic windows (Palace river facade): one tile = one bay x one storey.
function gothicWindowTex(key, base) {
  return canvasTex(key, 128, 176, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 7);
    lancet(ctx, 14, 16, 100, 150, shade(base, 0.8));
    for (const x of [24, 68]) {
      lancet(ctx, x, 34, 36, 118, glassGrad(ctx, 34, 152));
      ctx.fillStyle = shade(base, 0.92); ctx.fillRect(x, 92, 36, 4);
    }
    ctx.fillStyle = shade(base, 0.85); ctx.beginPath(); ctx.arc(64, 30, 9, 0, TAU); ctx.fill();
    // buttress strips
    ctx.fillStyle = shade(base, 1.15); ctx.fillRect(0, 0, 7, h);
    ctx.fillStyle = shade(base, 0.65); ctx.fillRect(7, 0, 3, h);
    // string course
    ctx.fillStyle = shade(base, 1.12); ctx.fillRect(0, 0, w, 6);
    ctx.fillStyle = shade(base, 0.62); ctx.fillRect(0, 6, w, 3);
  });
}

// Belfry: tall open pointed arches.
function belfryTex(key, base) {
  return canvasTex(key, 128, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 11);
    lancet(ctx, 10, 18, 108, 222, shade(base, 0.75));
    lancet(ctx, 22, 34, 84, 200, '#1d1a16');
    ctx.fillStyle = shade(base, 0.55);
    for (let y = 120; y < 230; y += 10) ctx.fillRect(22, y, 84, 3); // louvres
    ctx.fillStyle = shade(base, 0.95); ctx.fillRect(61, 40, 6, 194);
    ctx.fillStyle = shade(base, 1.15); ctx.fillRect(0, 0, 5, h);
    ctx.fillStyle = shade(base, 0.6); ctx.fillRect(5, 0, 2, h);
    ctx.fillStyle = shade(base, 1.12); ctx.fillRect(0, 0, w, 8);
    ctx.fillStyle = shade(base, 0.6); ctx.fillRect(0, 8, w, 3);
  });
}

function clockFaceTex() {
  return canvasTex('tex-clockface', 512, 512, (ctx, w) => {
    const c = w / 2;
    // gilded surround
    const gg = ctx.createRadialGradient(c, c, c * 0.8, c, c, c);
    gg.addColorStop(0, '#f2d27a'); gg.addColorStop(0.5, '#b8892e'); gg.addColorStop(1, '#e6c262');
    ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(c, c, c, 0, TAU); ctx.fill();
    // opal glass dial
    ctx.fillStyle = '#f5f0de'; ctx.beginPath(); ctx.arc(c, c, c * 0.9, 0, TAU); ctx.fill();
    // iron tracery of glass panes
    ctx.strokeStyle = 'rgba(80,70,55,0.35)'; ctx.lineWidth = 2;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * c * 0.2, c + Math.sin(a) * c * 0.2);
      ctx.lineTo(c + Math.cos(a) * c * 0.66, c + Math.sin(a) * c * 0.66); ctx.stroke();
    }
    for (const rr of [0.2, 0.34, 0.5, 0.66]) { ctx.beginPath(); ctx.arc(c, c, c * rr, 0, TAU); ctx.stroke(); }
    // minute ring
    ctx.strokeStyle = '#151515'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(c, c, c * 0.86, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(c, c, c * 0.8, 0, TAU); ctx.stroke();
    ctx.lineWidth = 3;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * TAU;
      const r0 = i % 5 === 0 ? 0.78 : 0.8;
      ctx.beginPath(); ctx.moveTo(c + Math.sin(a) * c * r0, c - Math.cos(a) * c * r0);
      ctx.lineTo(c + Math.sin(a) * c * 0.86, c - Math.cos(a) * c * 0.86); ctx.stroke();
    }
    // roman numerals, radial
    const nums = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
    ctx.fillStyle = '#121212'; ctx.font = 'bold 50px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      ctx.save();
      ctx.translate(c + Math.sin(a) * c * 0.68, c - Math.cos(a) * c * 0.68);
      ctx.rotate(a);
      ctx.scale(0.8, 1.2);
      ctx.fillText(nums[i], 0, 0);
      ctx.restore();
    }
    ctx.fillStyle = '#c9a23a'; ctx.beginPath(); ctx.arc(c, c, c * 0.06, 0, TAU); ctx.fill();
  }, false);
}

// square gilded tracery surround of the Elizabeth Tower dials
function clockSurroundTex() {
  return canvasTex('tex-clocksurround', 256, 256, (ctx, w) => {
    ctx.fillStyle = '#8b7440'; ctx.fillRect(0, 0, w, w);
    const c = w / 2;
    ctx.strokeStyle = '#e0b955'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { // corner spandrels with tracery
      ctx.save(); ctx.translate(c, c); ctx.rotate(i * Math.PI / 2);
      for (let r = 0; r < 3; r++) { ctx.beginPath(); ctx.arc(c * 0.82, c * 0.82, 10 + r * 9, 0, TAU); ctx.stroke(); }
      ctx.beginPath(); ctx.moveTo(c * 0.55, c); ctx.lineTo(c, c * 0.55); ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = '#d8ae48'; ctx.fillRect(0, 0, w, 12); ctx.fillRect(0, w - 12, w, 12); ctx.fillRect(0, 0, 12, w); ctx.fillRect(w - 12, 0, 12, w);
    ctx.strokeStyle = '#5a4a26'; ctx.lineWidth = 2; ctx.strokeRect(14, 14, w - 28, w - 28);
  }, false);
}

function unionFlagTex() {
  return canvasTex('tex-unionflag', 256, 128, (ctx, w, h) => {
    ctx.fillStyle = '#012169'; ctx.fillRect(0, 0, w, h);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 26;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, h); ctx.moveTo(w, 0); ctx.lineTo(0, h); ctx.stroke();
    ctx.strokeStyle = '#C8102E'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w, h); ctx.moveTo(w, 0); ctx.lineTo(0, h); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(w / 2 - 21, 0, 42, h); ctx.fillRect(0, h / 2 - 21, w, 42);
    ctx.fillStyle = '#C8102E'; ctx.fillRect(w / 2 - 13, 0, 26, h); ctx.fillRect(0, h / 2 - 13, w, 26);
  }, false);
}

function waterTex() {
  return canvasTex('tex-water', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#7fb4cf'; ctx.fillRect(0, 0, w, h);
    const r = rng(5);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = r() < 0.5 ? 'rgba(255,255,255,0.35)' : 'rgba(30,70,100,0.25)';
      ctx.lineWidth = 1 + r() * 1.5;
      const x = r() * w, y = r() * h, l = 6 + r() * 16;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + l / 2, y - 3, x + l, y); ctx.stroke();
    }
  });
}

function pavingTex() {
  return canvasTex('tex-paving', 256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#cfc6b4'; ctx.fillRect(0, 0, w, h);
    const r = rng(9);
    const n = 8, s = w / n;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const f = 0.92 + r() * 0.12;
      ctx.fillStyle = shade('#cfc6b4', f);
      ctx.fillRect(i * s + 1, j * s + 1, s - 2, s - 2);
    }
    speckle(ctx, w, h, 4, 0.06);
    ctx.fillStyle = 'rgba(90,80,70,0.5)';
    for (let i = 0; i <= n; i++) { ctx.fillRect(i * s - 1, 0, 2, h); ctx.fillRect(0, i * s - 1, w, 2); }
  });
}

// ---------------------------------------------------------------------------------------------
// Shared stone colours
// ---------------------------------------------------------------------------------------------
const LIMESTONE = '#c8b07a';
const ABBEY = '#d6cfba';
const PORTLAND = '#e2dccb';
const BP_STONE = '#e6dcc2';

// =============================================================================================
// 1. Elizabeth Tower (Big Ben)
// =============================================================================================
function londonNow() {
  const d = new Date();
  const y = d.getUTCFullYear();
  const lastSun = (m) => { const t = new Date(Date.UTC(y, m + 1, 0)); return t.getUTCDate() - t.getUTCDay(); };
  const start = Date.UTC(y, 2, lastSun(2), 1), end = Date.UTC(y, 9, lastSun(9), 1);
  const off = d.getTime() >= start && d.getTime() < end ? 1 : 0;
  return { h: (d.getUTCHours() + off) % 24, m: d.getUTCMinutes(), s: d.getUTCSeconds() };
}

export function createElizabethTower() {
  const panel = lambert('bb-panel', 0, gothicPanelTex('tex-bb-panel', LIMESTONE));
  const belfry = lambert('bb-belfry', 0, belfryTex('tex-bb-belfry', LIMESTONE));
  const stone = lambert('bb-stone', 0xc8b07a);
  const iron = lambert('bb-iron', 0x2c3338);
  const gold = goldMat();
  const dialMat = phong('bb-dial', {
    color: 0xffffff, map: clockFaceTex(), emissive: 0xfff1d0, emissiveMap: clockFaceTex(),
    emissiveIntensity: 0.45, shininess: 20, specular: 0x222222,
  });
  const surround = phong('bb-surround', { color: 0xffffff, map: clockSurroundTex(), specular: 0x5a4a20, shininess: 30 });
  const lantern = phong('bb-lantern', { color: 0xe8c66a, emissive: 0x6a4d10, shininess: 60 });

  const k = new Kit();
  const DIAL_Y = 58.5;
  // plinth + shaft
  k.box(panel, 13.6, 3, 13.6, 0, 0, 0, [3.4, 3]);
  k.box(panel, 12, 50.5, 12, 0, 3, 0, [3, 6.3, 0, 3]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(stone, 1.3, 50.5, 1.3, sx * 6, 3, sz * 6);
    for (let y = 9; y < 53; y += 8.5) k.pyr(stone, 0.75, 1.0, sx * 6, y, sz * 6); // buttress offsets
  }
  // clock stage
  k.box(panel, 13.4, 11, 13.4, 0, 53, 0, [3.35, 5.5, 0, 53]);
  k.box(stone, 14.2, 0.9, 14.2, 0, 52.6, 0);
  k.box(stone, 14.4, 1.0, 14.4, 0, 64, 0);
  for (let i = 0; i < 4; i++) {
    const ry = i * Math.PI / 2, dx = Math.sin(ry), dz = Math.cos(ry);
    k.add(surround, xf(new THREE.BoxGeometry(9.4, 9.4, 0.3), dx * 6.85, DIAL_Y, dz * 6.85, 0, ry, 0));
    k.add(gold, xf(new THREE.BoxGeometry(10.6, 0.7, 0.25), dx * 6.8, 63.0, dz * 6.8, 0, ry, 0));
    k.add(gold, xf(new THREE.BoxGeometry(10.6, 0.5, 0.25), dx * 6.8, 53.8, dz * 6.8, 0, ry, 0));
    k.add(dialMat, xf(new THREE.CircleGeometry(3.6, 48), dx * 7.03, DIAL_Y, dz * 7.03, 0, ry, 0));
    // gablet over each dial
    k.add(stone, xf(prismGeom(0.8, 7, 2.2, 'z'), dx * 6.3, 64.9, dz * 6.3, 0, ry, 0));
  }
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.cyl(stone, 0.6, 0.7, 5, sx * 6.7, 64, sz * 6.7, 8);
    k.cone(gold, 0.6, 2.6, sx * 6.7, 69, sz * 6.7, 8);
  }
  // belfry
  k.box(belfry, 12, 8.8, 12, 0, 65, 0, [3, 8.8, 0, 65]);
  k.box(stone, 13, 1.2, 13, 0, 73.8, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.cyl(stone, 0.65, 0.75, 4.5, sx * 6.1, 73.8, sz * 6.1, 8);
    k.cone(gold, 0.7, 3.2, sx * 6.1, 78.3, sz * 6.1, 8);
  }
  for (let i = 0; i < 4; i++) {
    const ry = i * Math.PI / 2, dx = Math.sin(ry), dz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry);
    for (const o of [-2.4, 2.4]) {
      k.box(stone, 0.6, 2.4, 0.6, dx * 6.2 + tx * o, 75, dz * 6.2 + tz * o);
      k.cone(gold, 0.4, 1.6, dx * 6.2 + tx * o, 77.4, dz * 6.2 + tz * o, 6);
    }
  }
  // spire: steep iron pyramid with gold ribs and dormers
  const s0 = 75, s1 = 88.6, hb = 5.8, ht = 1.8;
  k.frus(iron, ht, hb, s1 - s0, 0, s0, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.tube(gold, new THREE.Vector3(sx * hb, s0, sz * hb), new THREE.Vector3(sx * ht, s1, sz * ht), 0.2, 5);
  }
  const halfAt = (y) => hb - (y - s0) / (s1 - s0) * (hb - ht);
  for (let i = 0; i < 4; i++) {
    const ry = i * Math.PI / 2, dx = Math.sin(ry), dz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry);
    const d1 = halfAt(77.5) + 0.2;
    k.add(iron, xf(new THREE.BoxGeometry(2.4, 3.2, 1.6), dx * d1, 77.6, dz * d1, 0, ry, 0));
    k.add(gold, xf(new THREE.BoxGeometry(1.2, 2.0, 1.7), dx * (d1 + 0.05), 77.4, dz * (d1 + 0.05), 0, ry, 0));
    k.add(iron, xf(prismGeom(2.0, 2.8, 1.8, 'z'), dx * d1, 79.2, dz * d1, 0, ry, 0));
    k.cone(gold, 0.15, 1.2, dx * (d1 + 0.9), 80.8, dz * (d1 + 0.9), 4);
    for (const o of [-2.6, 2.6]) {
      const d2 = halfAt(81) + 0.1;
      k.add(iron, xf(new THREE.BoxGeometry(1.0, 1.8, 1.0), dx * d2 + tx * o * 0.55, 81, dz * d2 + tz * o * 0.55, 0, ry, 0));
      k.cone(gold, 0.35, 1.2, dx * d2 + tx * o * 0.55, 81.9, dz * d2 + tz * o * 0.55, 4);
    }
    const d3 = halfAt(84.5) + 0.1;
    k.add(gold, xf(new THREE.BoxGeometry(1.2, 1.6, 0.6), dx * d3, 85.3, dz * d3, 0, ry, 0));
  }
  // lantern (Ayrton light) + upper spire + finial
  k.box(iron, 4.0, 0.4, 4.0, 0, s1, 0);
  k.box(lantern, 3.2, 2.6, 3.2, 0, s1 + 0.4, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.box(iron, 0.35, 2.6, 0.35, sx * 1.6, s1 + 0.4, sz * 1.6);
  k.box(iron, 3.9, 0.4, 3.9, 0, s1 + 3.0, 0);
  k.pyr(iron, 1.75, 4.2, 0, s1 + 3.4, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.tube(gold, new THREE.Vector3(sx * 1.75, s1 + 3.4, sz * 1.75), new THREE.Vector3(0, s1 + 7.6, 0), 0.1, 4);
  }
  k.cyl(gold, 0.1, 0.16, 2.2, 0, s1 + 7.4, 0, 6);
  k.sphere(gold, 0.32, 0, s1 + 8.3, 0);
  k.box(gold, 0.9, 0.12, 0.12, 0, s1 + 9.0, 0);
  k.box(gold, 0.12, 0.9, 0.12, 0, s1 + 8.7, 0);

  const group = k.build();
  group.name = 'ElizabethTower';

  // clock hands
  const handMat = lambert('bb-hands', 0x151515);
  const hourG = new THREE.BoxGeometry(0.3, 2.5, 0.1); hourG.translate(0, 0.95, 0);
  const minG = new THREE.BoxGeometry(0.2, 3.4, 0.1); minG.translate(0, 1.4, 0);
  const hands = [];
  for (let i = 0; i < 4; i++) {
    const ry = i * Math.PI / 2;
    const face = new THREE.Group();
    face.rotation.y = ry;
    face.position.set(0, DIAL_Y, 0);
    const hh = new THREE.Mesh(hourG, handMat); hh.position.z = 7.12;
    const mh = new THREE.Mesh(minG, handMat); mh.position.z = 7.22;
    face.add(hh, mh);
    group.add(face);
    hands.push([hh, mh]);
  }
  const setTime = () => {
    const { h, m, s } = londonNow();
    const ma = ((m + s / 60) / 60) * TAU;
    const ha = (((h % 12) + m / 60) / 12) * TAU;
    for (const [hh, mh] of hands) { hh.rotation.z = -ha; mh.rotation.z = -ma; }
  };
  setTime();
  let acc = 0;
  group.userData.update = (dt) => {
    acc += dt;
    if (acc >= 1) { acc = 0; setTime(); }
  };
  return group;
}

// =============================================================================================
// 2. Palace of Westminster
// =============================================================================================
function smallFlag(k, x, y, z, w = 5, h = 2.5) {
  const flagMat = lambert('flag-union', 0, unionFlagTex(), { side: THREE.DoubleSide });
  k.add(flagMat, xf(new THREE.PlaneGeometry(w, h), x + w / 2, y - h / 2, z));
}

export function createPalaceOfWestminster({ length = 260 } = {}) {
  const L = length, x0 = -L / 2, x1 = L / 2;
  const win = lambert('pw-win', 0, gothicWindowTex('tex-pw-win', LIMESTONE));
  const panel = lambert('bb-panel', 0, gothicPanelTex('tex-bb-panel', LIMESTONE));
  const stone = lambert('bb-stone', 0xc8b07a);
  const roof = lambert('pw-roof', 0x4f5c55);
  const gold = goldMat();
  const white = lambert('white', 0xf0f0f0);
  const k = new Kit();

  // Victoria Tower at the -x end
  const vx = x0 + 1, VT = 86;
  k.box(panel, 22, VT, 22, vx, 0, 0, [22 / 6, 7.2]);
  k.box(stone, 23, 1.6, 23, vx, VT, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const px = vx + sx * 10.4, pz = sz * 10.4;
    k.cyl(panel, 2.0, 2.2, 92, px, 0, pz, 8, [2.2, 7.2]);
    k.cone(stone, 2.3, 6.2, px, 92, pz, 8);
    k.cone(gold, 0.3, 1.4, px, 98, pz, 6);
  }
  for (let i = 0; i < 4; i++) {
    const ry = i * Math.PI / 2, dx = Math.sin(ry), dz = Math.cos(ry), tx = Math.cos(ry), tz = -Math.sin(ry);
    for (const o of [-3.8, 0, 3.8]) {
      k.cyl(stone, 0.55, 0.6, 4, vx + dx * 10.8 + tx * o, VT + 1.6, dz * 10.8 + tz * o, 6);
      k.cone(stone, 0.6, 2.6, vx + dx * 10.8 + tx * o, VT + 5.6, dz * 10.8 + tz * o, 6);
    }
  }
  k.cyl(white, 0.15, 0.2, 14, vx, VT + 1.6, 0, 6);
  smallFlag(k, vx, VT + 15.4, 0);

  // main river-front range
  const bx0 = vx + 10, H = 21;
  const span = x1 - bx0, cx = (bx0 + x1) / 2;
  k.box(win, span, H, 30, cx, 0, 0, [4, 5.25]);
  k.box(stone, span, 1.0, 30.8, cx, H, 0);
  k.add(roof, xf(prismGeom(span - 0.5, 27, 7.5, 'x'), cx, H + 0.5, 0));
  for (let x = bx0 + 2; x < x1 - 1; x += 3.5) {
    for (const z of [-15.2, 15.2]) {
      k.box(stone, 0.6, 3.4, 0.6, x, H + 1, z);
      k.pyr(stone, 0.42, 2.0, x, H + 4.4, z);
    }
  }
  // gable ends
  k.box(win, 1.2, 4, 26, x1 - 0.6, H + 1, 0, [4, 5.25]);
  // ridge flèches
  for (let x = bx0 + 25; x < x1 - 10; x += 42) {
    if (Math.abs(x) < 18) continue;
    k.cyl(roof, 1.1, 1.3, 4, x, H + 6, 0, 8);
    k.cone(roof, 1.3, 6, x, H + 10, 0, 8);
    k.cone(gold, 0.15, 1.2, x, H + 16, 0, 4);
  }
  // projecting pavilions with tall roofs and corner turrets
  const n = Math.max(3, Math.round(L / 48));
  const pA = bx0 + 12, pB = x1 - 9;
  for (let i = 0; i < n; i++) {
    const x = pA + (i * (pB - pA)) / (n - 1);
    if (Math.abs(x) < 20) continue;
    const PH = 26;
    k.box(win, 14, PH, 35, x, 0, 0, [3.5, 5.25]);
    k.box(stone, 14.6, 1, 35.6, x, PH, 0);
    k.add(roof, xf(prismGeom(33, 13, 7, 'z'), x, PH + 1, 0));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      k.cyl(stone, 0.75, 0.85, PH + 4, x + sx * 7, 0, sz * 17.5, 8);
      k.cone(stone, 0.9, 3.5, x + sx * 7, PH + 4, sz * 17.5, 8);
    }
    for (const sz of [-1, 1]) {
      k.box(stone, 4, 3, 1, x, PH + 1, sz * 17); // gablet
      k.add(stone, xf(prismGeom(1, 4, 2, 'z'), x, PH + 4, sz * 17));
    }
  }
  // Central Tower (octagonal lantern + slim spire), ~90 m
  const CT = H + 34;
  k.cyl(panel, 6.0, 6.2, CT - H, 0, H, 0, 8, [2.4, 6.3, 0, H], Math.PI / 8);
  k.cyl(stone, 6.8, 6.8, 1.2, 0, CT, 0, 8, undefined, Math.PI / 8);
  k.cone(stone, 5.6, 89 - CT - 1.2, 0, CT + 1.2, 0, 8);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const px = Math.sin(a) * 6.4, pz = Math.cos(a) * 6.4;
    k.cyl(stone, 0.45, 0.55, 5, px, CT + 1.2, pz, 6);
    k.cone(stone, 0.55, 3.5, px, CT + 6.2, pz, 6);
  }
  k.cone(gold, 0.15, 2.2, 0, 88.8, 0, 4);

  const group = k.build();
  group.name = 'PalaceOfWestminster';
  return group;
}

// =============================================================================================
// 3. Westminster Abbey
// =============================================================================================
function abbeyAisleTex() {
  return canvasTex('tex-abbey-aisle', 128, 256, (ctx, w, h) => {
    ctx.fillStyle = ABBEY; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 21);
    lancet(ctx, 30, 40, 68, 180, shade(ABBEY, 0.8));
    lancet(ctx, 38, 50, 52, 166, glassGrad(ctx, 50, 216));
    ctx.fillStyle = shade(ABBEY, 0.85); ctx.fillRect(62, 80, 4, 136);
    ctx.beginPath(); ctx.arc(64, 74, 10, 0, TAU); ctx.fill();
    ctx.fillStyle = shade(ABBEY, 1.15); ctx.fillRect(0, 0, 12, h);
    ctx.fillStyle = shade(ABBEY, 0.6); ctx.fillRect(12, 0, 4, h);
    ctx.fillStyle = shade(ABBEY, 1.1); ctx.fillRect(0, 0, w, 8);
    ctx.fillStyle = shade(ABBEY, 0.6); ctx.fillRect(0, 8, w, 3);
  });
}
function abbeyNaveTex() {
  // 6 m x 31 m: plain lower wall, triforium, clerestory pair
  return canvasTex('tex-abbey-nave', 128, 512, (ctx, w, h) => {
    ctx.fillStyle = ABBEY; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 22);
    const Y = (m) => h - (m / 31) * h;
    for (const x of [18, 70]) {
      lancet(ctx, x, Y(29.5), 40, Y(18.5) - Y(29.5), shade(ABBEY, 0.78));
      lancet(ctx, x + 6, Y(29), 28, Y(19) - Y(29), glassGrad(ctx, Y(29), Y(19)));
    }
    for (let i = 0; i < 4; i++) lancet(ctx, 10 + i * 28, Y(17.5), 22, Y(15.5) - Y(17.5), shade(ABBEY, 0.55));
    ctx.fillStyle = shade(ABBEY, 1.15); ctx.fillRect(0, 0, 8, h);
    ctx.fillStyle = shade(ABBEY, 0.62); ctx.fillRect(8, 0, 3, h);
    ctx.fillStyle = shade(ABBEY, 1.1); ctx.fillRect(0, 0, w, 10);
    ctx.fillStyle = shade(ABBEY, 0.6); ctx.fillRect(0, 10, w, 4);
  });
}
function abbeyWestTex() {
  // the central west front between the towers (13 m x 31 m)
  return canvasTex('tex-abbey-west', 256, 512, (ctx, w, h) => {
    ctx.fillStyle = ABBEY; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 23);
    const X = (m) => (m / 13) * w, Y = (m) => h - (m / 31) * h;
    // great west window
    lancet(ctx, X(1.6), Y(28), X(9.8), Y(12) - Y(28), shade(ABBEY, 0.78));
    lancet(ctx, X(2.2), Y(27.4), X(8.6), Y(12.6) - Y(27.4), glassGrad(ctx, Y(27.4), Y(12.6), '#55606c', '#232a31'));
    ctx.fillStyle = shade(ABBEY, 0.85);
    for (let i = 1; i < 6; i++) ctx.fillRect(X(2.2 + i * 8.6 / 6) - 2, Y(23), 4, Y(12.6) - Y(23));
    for (const yy of [16, 19.5]) ctx.fillRect(X(2.2), Y(yy), X(8.6), 4);
    ctx.lineWidth = 4; ctx.strokeStyle = shade(ABBEY, 0.85);
    ctx.beginPath(); ctx.arc(X(6.5), Y(24.6), X(1.7), 0, TAU); ctx.stroke();
    // niches row
    for (let i = 0; i < 10; i++) lancet(ctx, X(0.5 + i * 1.22), Y(11.3), X(0.8), Y(8.8) - Y(11.3), shade(ABBEY, 0.7));
    // great door
    lancet(ctx, X(3.8), Y(8), X(5.4), Y(0) - Y(8), shade(ABBEY, 0.72));
    lancet(ctx, X(4.5), Y(7.0), X(4.0), Y(0) - Y(7.0), '#2a2520');
    ctx.fillStyle = shade(ABBEY, 1.1); ctx.fillRect(0, 0, w, 10);
  }, false);
}
function abbeyRoseTex() {
  // transept end, 14 m x 31 m with a rose window
  return canvasTex('tex-abbey-rose', 256, 512, (ctx, w, h) => {
    ctx.fillStyle = ABBEY; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 24);
    const X = (m) => (m / 14) * w, Y = (m) => h - (m / 31) * h;
    const cx = X(7), cy = Y(23.5), r = X(4.6);
    ctx.fillStyle = shade(ABBEY, 0.8); ctx.beginPath(); ctx.arc(cx, cy, r * 1.08, 0, TAU); ctx.fill();
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    g.addColorStop(0, '#5a4f6a'); g.addColorStop(1, '#262a36');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, TAU); ctx.fill();
    ctx.strokeStyle = shade(ABBEY, 0.88); ctx.lineWidth = 3;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * r * 0.25, cy + Math.sin(a) * r * 0.25);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); ctx.stroke();
    }
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.25, 0, TAU); ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, r * 0.62, 0, TAU); ctx.stroke();
    for (let i = 0; i < 6; i++) lancet(ctx, X(1.3 + i * 1.95), Y(17.6), X(1.3), Y(11.5) - Y(17.6), glassGrad(ctx, Y(17.6), Y(11.5)));
    for (const dx of [2.2, 7, 11.8]) {
      lancet(ctx, X(dx - 1.5), Y(8.5), X(3), Y(0) - Y(8.5), shade(ABBEY, 0.72));
      lancet(ctx, X(dx - 1.0), Y(7), X(2), Y(0) - Y(7), '#2a2520');
    }
    ctx.fillStyle = shade(ABBEY, 1.15); ctx.fillRect(0, 0, 10, h); ctx.fillRect(w - 10, 0, 10, h);
  }, false);
}

export function createWestminsterAbbey() {
  const aisleM = lambert('ab-aisle', 0, abbeyAisleTex());
  const naveM = lambert('ab-nave', 0, abbeyNaveTex());
  const westM = lambert('ab-west', 0, abbeyWestTex());
  const roseM = lambert('ab-rose', 0, abbeyRoseTex());
  const panel = lambert('ab-panel', 0, gothicPanelTex('tex-ab-panel', ABBEY));
  const belfry = lambert('ab-belfry', 0, belfryTex('tex-ab-belfry', ABBEY));
  const stone = lambert('ab-stone', 0xd6cfba);
  const roof = lambert('ab-roof', 0x6c7072);
  const gold = goldMat();
  const k = new Kit();

  const ZF = 75, NAVE_H = 31, NW = 13, AW = 7;
  const naveZ0 = -46, naveZ1 = 65;
  const nlen = naveZ1 - naveZ0, ncz = (naveZ0 + naveZ1) / 2;
  // nave + choir
  k.box(naveM, NW, NAVE_H, nlen, 0, 0, ncz, [6, 31]);
  k.add(roof, xf(prismGeom(nlen, NW + 0.8, 8, 'z'), 0, NAVE_H, ncz));
  k.box(stone, NW + 0.8, 0.8, nlen, 0, NAVE_H - 0.4, ncz);
  // apse at the east end of the choir
  k.add(naveM, xf(new THREE.CylinderGeometry(NW / 2, NW / 2, NAVE_H, 10, 1, false, Math.PI / 2, Math.PI), 0, NAVE_H / 2, naveZ0), [6, 31]);
  k.add(roof, xf(new THREE.ConeGeometry(NW / 2 + 0.4, 8, 10, 1, false, Math.PI / 2, Math.PI), 0, NAVE_H + 4, naveZ0));
  // aisles with lean-to roofs
  for (const sx of [-1, 1]) {
    const ax = sx * (NW / 2 + AW / 2);
    k.box(aisleM, AW, 16, nlen - 4, ax, 0, ncz + 2, [6, 16]);
    const ang = Math.atan2(4, AW);
    k.add(roof, xf(new THREE.BoxGeometry(AW / Math.cos(ang) + 0.6, 0.4, nlen - 4), ax, 18, ncz + 2, 0, 0, sx * -ang));
  }
  // flying buttresses
  for (let z = naveZ0 + 3; z < naveZ1 - 2; z += 6) {
    if (z > -16 && z < 2) continue; // transept
    for (const sx of [-1, 1]) {
      const px = sx * (NW / 2 + AW + 0.6);
      k.box(stone, 1.3, 20, 1.8, px, 0, z);
      k.pyr(stone, 0.7, 3.5, px, 20, z);
      k.tube(stone, new THREE.Vector3(px, 18.5, z), new THREE.Vector3(sx * (NW / 2 + 0.3), 27.5, z), 0.45, 4);
      k.tube(stone, new THREE.Vector3(px, 15, z), new THREE.Vector3(sx * (NW / 2 + 0.3), 22, z), 0.35, 4);
    }
  }
  // transepts
  const tz0 = -15, tz1 = 0, TW = tz1 - tz0, tcz = (tz0 + tz1) / 2, TX = 19;
  k.box(naveM, TX * 2 - 0.4, NAVE_H, TW, 0, 0, tcz, [6, 31]);
  k.add(roof, xf(prismGeom(TX * 2 - 0.4, TW + 0.8, 8, 'x'), 0, NAVE_H, tcz));
  for (const sx of [-1, 1]) {
    k.add(roseM, xf(new THREE.PlaneGeometry(TW, NAVE_H), sx * (TX - 0.18), NAVE_H / 2, tcz, 0, sx * Math.PI / 2, 0));
    for (const sz of [-1, 1]) {
      k.cyl(stone, 1.0, 1.1, NAVE_H + 8, sx * (TX - 0.8), 0, tcz + sz * (TW / 2 + 0.4), 8);
      k.cone(stone, 1.1, 5, sx * (TX - 0.8), NAVE_H + 8, tcz + sz * (TW / 2 + 0.4), 8);
    }
  }
  // crossing lantern tower
  k.box(panel, 14, 9, 14, 0, NAVE_H, tcz, [3.5, 4.5, 0, NAVE_H]);
  k.box(stone, 14.6, 1, 14.6, 0, NAVE_H + 9, tcz);
  k.pyr(roof, 6.8, 3, 0, NAVE_H + 10, tcz);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.cyl(stone, 0.6, 0.7, 4, sx * 6.8, NAVE_H + 9, tcz + sz * 6.8, 6);
    k.cone(stone, 0.7, 3, sx * 6.8, NAVE_H + 13, tcz + sz * 6.8, 6);
  }
  // Henry VII Lady Chapel at the far east
  const cz0 = -67, cz1 = naveZ0 - 1;
  const clen = cz1 - cz0, ccz = (cz0 + cz1) / 2, CW = 16;
  k.box(aisleM, CW, 20, clen, 0, 0, ccz, [4, 20]);
  k.add(aisleM, xf(new THREE.CylinderGeometry(CW / 2, CW / 2, 20, 10, 1, false, Math.PI / 2, Math.PI), 0, 10, cz0 + 1), [4, 20]);
  k.add(roof, xf(prismGeom(clen, CW + 0.4, 6, 'z'), 0, 20, ccz));
  k.add(roof, xf(new THREE.ConeGeometry(CW / 2 + 0.2, 6, 10, 1, false, Math.PI / 2, Math.PI), 0, 23, cz0 + 1));
  for (let z = cz0 + 2; z <= cz1; z += 4.5) for (const sx of [-1, 1]) {
    k.cyl(panel, 0.8, 0.9, 23, sx * (CW / 2 + 0.3), 0, z, 8, [1.6, 6]);
    k.cone(stone, 0.9, 3.5, sx * (CW / 2 + 0.3), 23, z, 8);
  }
  for (let i = 0; i < 5; i++) {
    const a = Math.PI / 2 + (i + 0.5) * Math.PI / 5;
    const px = Math.sin(a) * (CW / 2 + 0.3), pz = cz0 + 1 + Math.cos(a) * (CW / 2 + 0.3);
    k.cyl(panel, 0.8, 0.9, 23, px, 0, pz, 8, [1.6, 6]);
    k.cone(stone, 0.9, 3.5, px, 23, pz, 8);
  }
  // west front: central gable wall between the towers
  const wz = naveZ1 + 5; // 70
  k.box(panel, NW, NAVE_H, 10, 0, 0, wz, [3.25, 6.2]);
  k.add(westM, xf(new THREE.PlaneGeometry(NW, NAVE_H), 0, NAVE_H / 2, ZF + 0.03));
  k.add(stone, xf(prismGeom(10, NW, 8, 'z'), 0, NAVE_H, wz));
  k.cone(stone, 0.25, 2.4, 0, NAVE_H + 8, ZF - 0.5, 4);
  // the two west towers
  const TWD = 10.5, TOP = 62;
  for (const sx of [-1, 1]) {
    const tx = sx * (NW / 2 + TWD / 2), tzc = ZF - TWD / 2;
    k.box(panel, TWD, 44, TWD, tx, 0, tzc, [TWD / 3, 7.33]);
    k.box(stone, TWD + 0.6, 1, TWD + 0.6, tx, 44, tzc);
    k.box(belfry, TWD, 16, TWD, tx, 45, tzc, [TWD / 2, 16, 0, 45]);
    k.box(stone, TWD + 0.8, 1.2, TWD + 0.8, tx, TOP - 1, tzc);
    // little clock on the north (+x) tower like the real one
    for (const cx2 of [-1, 1]) for (const cz2 of [-1, 1]) {
      const px = tx + cx2 * (TWD / 2), pz = tzc + cz2 * (TWD / 2);
      k.cyl(panel, 1.0, 1.15, TOP + 1, px, 0, pz, 8, [2, 7.33]);
      k.cone(stone, 1.15, 6, px, TOP + 1, pz, 8);
      k.cone(gold, 0.2, 1, px, TOP + 7, pz, 4);
    }
    for (let i = 0; i < 4; i++) {
      const ry = i * Math.PI / 2, dx = Math.sin(ry), dz = Math.cos(ry);
      k.cyl(stone, 0.45, 0.5, 3, tx + dx * (TWD / 2), TOP, tzc + dz * (TWD / 2), 6);
      k.cone(stone, 0.5, 2.2, tx + dx * (TWD / 2), TOP + 3, tzc + dz * (TWD / 2), 6);
    }
  }
  const clockM = phong('bb-dial-small', { color: 0xffffff, map: clockFaceTex(), emissive: 0x332a18, shininess: 10 });
  k.add(clockM, xf(new THREE.CircleGeometry(1.6, 24), (NW / 2 + TWD / 2), 40.5, ZF + 0.05));

  const group = k.build();
  group.name = 'WestminsterAbbey';
  return group;
}

// =============================================================================================
// 4. Nelson's Column + Trafalgar Square
// =============================================================================================
function fluteTex(key, base) {
  return canvasTex(key, 256, 16, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    const n = 20, s = w / n;
    for (let i = 0; i < n; i++) {
      const g = ctx.createLinearGradient(i * s, 0, (i + 1) * s, 0);
      g.addColorStop(0, shade(base, 1.12)); g.addColorStop(0.15, shade(base, 0.72));
      g.addColorStop(0.6, shade(base, 0.95)); g.addColorStop(0.9, shade(base, 1.1)); g.addColorStop(1, shade(base, 1.15));
      ctx.fillStyle = g; ctx.fillRect(i * s, 0, s, h);
    }
  });
}
function graniteTex() {
  return canvasTex('tex-granite', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#9d9a93'; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 31, 0.25, 1 / 6);
    ctx.fillStyle = 'rgba(40,40,40,0.35)';
    ctx.fillRect(0, 0, w, 2); ctx.fillRect(0, h / 2, w, 2); ctx.fillRect(0, 0, 2, h / 2); ctx.fillRect(w / 2, h / 2, 2, h / 2);
  });
}

// Stylised recumbent lion, facing +X locally, ~6.5 m long. Adds into kit with matrix m4.
function addLion(k, mat, m4) {
  const S = (r, x, y, z, sx, sy, sz, ws = 9, hs = 6) => k.add(mat, xf(new THREE.SphereGeometry(r, ws, hs), x, y, z, 0, 0, 0, sx, sy, sz), undefined, m4);
  const B = (w, h, d, x, y, z, rz = 0, ry = 0) => k.add(mat, xf(new THREE.BoxGeometry(w, h, d), x, y, z, 0, ry, rz), undefined, m4);
  S(1, -0.4, 1.0, 0, 2.5, 0.95, 1.0);          // body
  S(1, -1.7, 0.95, 0, 1.1, 1.0, 1.15);         // haunch
  S(1, 1.3, 1.55, 0, 1.0, 1.35, 1.1);          // chest + mane
  S(1, 1.85, 2.35, 0, 0.75, 0.85, 0.85, 8, 6); // mane top
  S(1, 2.4, 2.5, 0, 0.6, 0.6, 0.55, 8, 6);  // head
  B(0.8, 0.5, 0.55, 2.95, 2.3, 0);            // muzzle
  for (const z of [-0.5, 0.5]) {
    B(2.4, 0.4, 0.42, 2.7, 0.22, z);           // forelegs stretched forward
    B(0.5, 0.25, 0.5, 3.85, 0.13, z);          // paws
  }
  for (const z of [-0.95, 0.95]) B(1.2, 0.35, 0.35, -1.2, 0.18, z);  // hind paws
  k.add(mat, tubeGeom(new THREE.Vector3(-2.7, 0.3, 0.6), new THREE.Vector3(-0.8, 0.12, 1.25), 0.12, 4), undefined, m4);
}

function addFountain(k, x, z, y0, stoneM, waterM, sprayM) {
  k.add(stoneM, xf(new THREE.CylinderGeometry(7.6, 7.6, 1.0, 40, 1, true), x, y0 + 0.5, z));
  k.add(stoneM, xf(new THREE.RingGeometry(6.9, 7.7, 40, 1), x, y0 + 1.0, z, -Math.PI / 2));
  k.add(waterM, xf(new THREE.CircleGeometry(6.9, 40), x, y0 + 0.85, z, -Math.PI / 2), [6, 6, 0, 0, true]);
  k.cyl(stoneM, 1.0, 1.4, 2.2, x, y0, z, 12);
  k.cyl(stoneM, 3.2, 0.9, 1.0, x, y0 + 2.2, z, 16);
  k.add(waterM, xf(new THREE.CircleGeometry(3.0, 16), x, y0 + 3.15, z, -Math.PI / 2), [6, 6, 0, 0, true]);
  k.cyl(stoneM, 0.45, 0.6, 1.6, x, y0 + 3.2, z, 10);
  k.cyl(stoneM, 1.4, 0.4, 0.6, x, y0 + 4.8, z, 12);
  k.cone(sprayM, 0.45, 3.2, x, y0 + 5.3, z, 8);
  k.cone(sprayM, 2.6, 1.8, x, y0 + 3.2, z, 12); // falling water veil
}

export function createNelsonsColumn() {
  const gran = lambert('nc-granite', 0, graniteTex());
  const flute = lambert('nc-flute', 0, fluteTex('tex-flute-granite', '#a7a399'));
  const pave = lambert('nc-paving', 0, pavingTex());
  const stoneM = lambert('nc-stone', 0xc9c1ae);
  const statue = lambert('nc-statue', 0x9b978c);
  const bronze = bronzeMat();
  const water = waterMat();
  const spray = lambert('spray', 0xeef6fa, null, { emissive: 0x303a40, transparent: true, opacity: 0.55, depthWrite: false });
  const k = new Kit();
  const Y0 = 0.2;

  // square paving
  k.box(pave, 90, 0.15, 60, 0, 0.05, 10, [6, 6, 0, 0, true]);
  // steps
  k.box(gran, 19, 0.5, 19, 0, Y0, 0, [4, 4]);
  k.box(gran, 17.6, 0.5, 17.6, 0, Y0 + 0.5, 0, [4, 4]);
  // lion plinths
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    k.box(gran, 3.4, 1.8, 7.4, sx * 6.6, Y0 + 1.0, sz * 4.6, [4, 4]);
  }
  // main pedestal
  k.box(gran, 8, 6, 8, 0, Y0 + 1.0, 0, [4, 4]);
  k.box(gran, 8.8, 0.6, 8.8, 0, Y0 + 7.0, 0, [4, 4]);
  k.box(gran, 7.6, 0.5, 7.6, 0, Y0 + 0.9, 0, [4, 4]);
  for (let i = 0; i < 4; i++) {
    const ry = i * Math.PI / 2;
    k.add(bronze, xf(new THREE.BoxGeometry(5, 3.2, 0.2), Math.sin(ry) * 4.05, Y0 + 4.4, Math.cos(ry) * 4.05, 0, ry, 0));
  }
  k.box(gran, 6.4, 1.6, 6.4, 0, Y0 + 7.6, 0, [4, 4]);
  // column
  k.cyl(gran, 2.5, 2.7, 0.8, 0, Y0 + 9.2, 0, 20);
  k.cyl(gran, 2.2, 2.4, 0.5, 0, Y0 + 10.0, 0, 20);
  const shaftY = Y0 + 10.5, shaftH = 33.3;
  k.add(flute, xf(new THREE.CylinderGeometry(1.75, 2.05, shaftH, 20, 1, true), 0, shaftY + shaftH / 2, 0), { scale: [1, 6] });
  // bronze capital
  const capY = shaftY + shaftH;
  k.cyl(bronze, 1.9, 1.8, 0.5, 0, capY, 0, 16);
  k.cyl(bronze, 2.7, 1.85, 2.2, 0, capY + 0.5, 0, 16);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    k.cone(bronze, 0.45, 1.5, Math.sin(a) * 2.15, capY + 1.2, Math.cos(a) * 2.15, 5); // volute tips
  }
  k.box(bronze, 5.2, 0.7, 5.2, 0, capY + 2.7, 0);
  // statue drum + Nelson
  const sY = capY + 3.4;
  k.cyl(gran, 1.3, 1.4, 1.0, 0, sY, 0, 14);
  const fY = sY + 1.0;
  for (const x of [-0.28, 0.28]) k.cyl(statue, 0.24, 0.28, 1.8, x, fY, 0, 8);
  k.cyl(statue, 0.48, 0.75, 1.5, 0, fY + 1.1, 0, 10);       // coat skirts
  k.cyl(statue, 0.5, 0.48, 1.4, 0, fY + 2.5, 0, 10);        // torso
  k.box(statue, 1.35, 0.4, 0.65, 0, fY + 3.7, 0);           // shoulders/epaulettes
  k.cyl(statue, 0.2, 0.2, 0.3, 0, fY + 4.0, 0, 8);          // neck
  k.sphere(statue, 0.34, 0, fY + 4.5, 0);
  k.sphere(statue, 0.7, 0, fY + 4.88, 0, 1.0, 0.32, 0.4);   // bicorne hat (worn sideways)
  k.tube(statue, new THREE.Vector3(0.6, fY + 3.7, 0), new THREE.Vector3(0.75, fY + 2.3, 0.25), 0.17, 6);
  k.tube(statue, new THREE.Vector3(0.75, fY + 2.4, 0.3), new THREE.Vector3(0.6, fY + 0.4, 0.5), 0.06, 4); // sword
  k.tube(statue, new THREE.Vector3(-0.6, fY + 3.7, 0), new THREE.Vector3(-0.55, fY + 2.5, 0.1), 0.15, 6); // empty sleeve
  k.box(statue, 1.1, 2.2, 0.25, 0, fY + 1.6, -0.55);        // cloak
  k.cyl(statue, 0.5, 0.5, 0.9, 0, fY, -0.9, 10);            // coiled rope / capstan

  // lions: front pair face +Z, back pair face -Z
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const m4 = new THREE.Matrix4().compose(
      new THREE.Vector3(sx * 6.6, Y0 + 2.8, sz * 4.4),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sz > 0 ? -Math.PI / 2 : Math.PI / 2, 0)),
      new THREE.Vector3(1, 1, 1));
    addLion(k, bronze, m4);
  }
  // fountains
  for (const sx of [-1, 1]) addFountain(k, sx * 25, 20, Y0, stoneM, water, spray);

  const group = k.build();
  group.name = 'TrafalgarSquare';
  return group;
}

// =============================================================================================
// 5. National Gallery
// =============================================================================================
function ngBayTex() {
  // 5 m x 15 m bay of the main facade
  return canvasTex('tex-ng-bay', 128, 384, (ctx, w, h) => {
    const base = PORTLAND;
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 41);
    const X = (m) => (m / 5) * w, Y = (m) => h - (m / 15) * h;
    // rusticated basement 0..3.2
    ctx.fillStyle = shade(base, 0.8);
    for (let m = 0.55; m < 3.2; m += 0.55) ctx.fillRect(0, Y(m), w, 2);
    ctx.fillStyle = shade(base, 1.08); ctx.fillRect(0, Y(3.6), w, Y(3.2) - Y(3.6));
    ctx.fillStyle = shade(base, 0.65); ctx.fillRect(0, Y(3.2), w, 3);
    // pilasters
    for (const x0 of [0, X(4.45)]) {
      ctx.fillStyle = shade(base, 1.08); ctx.fillRect(x0, Y(11.2), X(0.55), Y(3.6) - Y(11.2));
      ctx.fillStyle = shade(base, 0.75); ctx.fillRect(x0 + X(0.55) - 2, Y(11.2), 2, Y(3.6) - Y(11.2));
      ctx.fillStyle = shade(base, 0.88); ctx.fillRect(x0 - 2, Y(11.8), X(0.55) + 4, Y(11.2) - Y(11.8));
    }
    // window with pediment
    const wx = X(1.65), ww = X(1.7);
    ctx.fillStyle = shade(base, 1.12); ctx.fillRect(wx - 5, Y(8.9), ww + 10, Y(4.6) - Y(8.9));
    ctx.fillStyle = glassGrad(ctx, Y(8.7), Y(4.8)); ctx.fillRect(wx, Y(8.7), ww, Y(4.8) - Y(8.7));
    ctx.fillStyle = shade(base, 0.9);
    ctx.fillRect(wx + ww / 2 - 1, Y(8.7), 2, Y(4.8) - Y(8.7));
    for (const m of [6.1, 7.4]) ctx.fillRect(wx, Y(m), ww, 2);
    ctx.fillStyle = shade(base, 0.7);
    ctx.beginPath(); ctx.moveTo(wx - 10, Y(9.2)); ctx.lineTo(wx + ww + 10, Y(9.2)); ctx.lineTo(wx + ww / 2, Y(10.1)); ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade(base, 1.1);
    ctx.beginPath(); ctx.moveTo(wx - 6, Y(9.3)); ctx.lineTo(wx + ww + 6, Y(9.3)); ctx.lineTo(wx + ww / 2, Y(9.95)); ctx.closePath(); ctx.fill();
    // entablature + cornice
    ctx.fillStyle = shade(base, 0.92); ctx.fillRect(0, Y(13.0), w, Y(11.8) - Y(13.0));
    ctx.fillStyle = shade(base, 1.1); ctx.fillRect(0, Y(14.2), w, Y(13.0) - Y(14.2));
    ctx.fillStyle = shade(base, 0.6); ctx.fillRect(0, Y(13.0), w, 4);
    for (let x = 2; x < w; x += 8) ctx.fillRect(x, Y(13.2), 4, 4);
    ctx.fillStyle = shade(base, 1.12); ctx.fillRect(0, 0, w, Y(14.2));
  });
}
function balustradeTex(key, base) {
  return canvasTex(key, 64, 64, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = shade(base, 0.45);
    for (let i = 0; i < 4; i++) {
      const x = i * 16;
      ctx.beginPath();
      ctx.moveTo(x + 2, 14); ctx.lineTo(x + 6, 14); ctx.quadraticCurveTo(x + 3, 30, x + 6, 52); ctx.lineTo(x + 2, 52); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(x + 14, 14); ctx.lineTo(x + 10, 14); ctx.quadraticCurveTo(x + 13, 30, x + 10, 52); ctx.lineTo(x + 14, 52); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = shade(base, 1.1); ctx.fillRect(0, 0, w, 6);
    ctx.fillStyle = shade(base, 0.7); ctx.fillRect(0, 12, w, 2); ctx.fillRect(0, 52, w, 2);
  });
}

function addColumn(k, shaftM, capM, x, y, z, r, h) {
  k.cyl(capM, r * 1.3, r * 1.35, 0.4, x, y, z, 12);
  k.add(shaftM, xf(new THREE.CylinderGeometry(r * 0.88, r, h - 1.4, 14, 1, true), x, y + 0.4 + (h - 1.4) / 2, z), { scale: [0.7, 3] });
  k.cyl(capM, r * 1.35, r * 0.9, 0.7, x, y + h - 1.0, z, 12);
  k.box(capM, r * 2.9, 0.3, r * 2.9, x, y + h - 0.3, z);
}

export function createNationalGallery({ width = 140 } = {}) {
  const W = width;
  const bay = lambert('ng-bay', 0, ngBayTex());
  const stone = lambert('ng-stone', 0xe2dccb);
  const shaft = lambert('ng-flute', 0, fluteTex('tex-flute-portland', PORTLAND));
  const bal = lambert('ng-bal', 0, balustradeTex('tex-bal-portland', PORTLAND));
  const lead = lambert('ng-lead', 0x7d8a87);
  const glass = phong('glass-roof', { color: 0x56636e, specular: 0x99aabb, shininess: 60 });
  const dark = lambert('ng-door', 0x2d2a26);
  const k = new Kit();

  const D = 30, H = 15;
  // main block
  k.box(bay, W, H, D, 0, 0, 0, [5, 15]);
  // projecting centre and end pavilions
  k.box(bay, 36, H, 2, 0, 0, D / 2 + 1, [5, 15, 0.6]);
  for (const sx of [-1, 1]) k.box(bay, 18, H, 1.5, sx * (W / 2 - 9), 0, D / 2 + 0.75, [5, 15, 0.6]);
  // balustrade
  k.box(bal, W, 1.4, 0.5, 0, H, D / 2 - 0.25, [1, 1.4, 0, H]);
  k.box(bal, 36, 1.4, 0.5, 0, H, D / 2 + 1.75, [1, 1.4, 0, H]);
  for (const sx of [-1, 1]) {
    k.box(bal, 18, 1.4, 0.5, sx * (W / 2 - 9), H, D / 2 + 1.25, [1, 1.4, 0, H]);
    k.box(bal, 0.5, 1.4, D, sx * (W / 2 - 0.25), H, 0, [1, 1.4, 0, H]);
  }
  k.box(stone, W - 1, 0.3, D - 1, 0, H, 0);
  // roof lights
  for (let x = -W / 2 + 12; x <= W / 2 - 12; x += 16) {
    if (Math.abs(x) < 10) continue;
    k.add(glass, xf(prismGeom(10, 8, 2.2, 'x'), x, H + 0.3, -3));
  }
  // portico: steps, floor, 8 Corinthian columns, entablature, pediment
  const PZ0 = D / 2 + 2, PD = 8, PW = 31;
  for (let i = 0; i < 4; i++) k.box(stone, PW + 2 - i * 0.6, 0.75, PD + 3 - i * 0.9, 0, i * 0.75, PZ0 + (PD + 3 - i * 0.9) / 2 - 0.5);
  const CY = 3, CH = 10.2;
  for (let i = 0; i < 8; i++) {
    const x = -14 + i * 4;
    addColumn(k, shaft, stone, x, CY, PZ0 + PD - 1.2, 0.72, CH);
    if (i === 0 || i === 7) addColumn(k, shaft, stone, x, CY, PZ0 + 2.5, 0.72, CH);
  }
  k.box(dark, 3.5, 6, 0.2, 0, CY, PZ0 + 0.05);
  const EY = CY + CH;
  k.box(stone, PW, 1.9, PD, 0, EY, PZ0 + PD / 2 - 0.2);
  k.box(stone, PW + 0.8, 0.4, PD + 0.4, 0, EY + 1.9, PZ0 + PD / 2 - 0.2);
  k.add(stone, xf(prismGeom(PD, PW + 0.8, 4.0, 'z'), 0, EY + 2.3, PZ0 + PD / 2 - 0.2));
  k.add(lead, xf(prismGeom(PD - 0.2, PW + 1.2, 4.3, 'z'), 0, EY + 2.35, PZ0 + PD / 2 - 0.5));
  // engaged columns on end pavilions
  for (const sx of [-1, 1]) {
    for (let i = 0; i < 4; i++) addColumn(k, shaft, stone, sx * (W / 2 - 9) + (i - 1.5) * 3.6, 3.2, D / 2 + 1.9, 0.55, 8.6);
  }
  // central dome
  const dz = 2;
  k.cyl(stone, 6.6, 6.6, 1.2, 0, H, dz, 24);
  k.cyl(bay, 6, 6, 4.5, 0, H + 1.2, dz, 24, [4.2, 4.5, 0, H + 1.2 - 9]);
  k.cyl(stone, 6.4, 6.4, 0.6, 0, H + 5.7, dz, 24);
  k.add(lead, xf(new THREE.SphereGeometry(6, 24, 8, 0, TAU, 0, Math.PI / 2), 0, H + 6.3, dz));
  k.cyl(stone, 1.2, 1.3, 2.6, 0, H + 11.9, dz, 10);
  k.add(lead, xf(new THREE.SphereGeometry(1.3, 10, 5, 0, TAU, 0, Math.PI / 2), 0, H + 14.5, dz));
  k.cone(lead, 0.25, 1.4, 0, H + 15.6, dz, 6);
  // two lesser domes / cupolas
  for (const sx of [-1, 1]) {
    const x = sx * Math.min(36, W * 0.26);
    k.box(stone, 5, 4.5, 5, x, H, dz);
    k.box(stone, 5.6, 0.5, 5.6, x, H + 4.5, dz);
    for (const a of [-1, 1]) for (const b of [-1, 1]) k.cyl(stone, 0.3, 0.3, 4.5, x + a * 2.6, H, dz + b * 2.6, 8);
    k.add(lead, xf(new THREE.SphereGeometry(2.6, 14, 6, 0, TAU, 0, Math.PI / 2), x, H + 5, dz, 0, 0, 0, 1, 1.25, 1));
    k.cyl(stone, 0.5, 0.55, 1.2, x, H + 8.2, dz, 8);
    k.cone(lead, 0.6, 1.6, x, H + 9.4, dz, 8);
  }
  const group = k.build();
  group.name = 'NationalGallery';
  return group;
}

// =============================================================================================
// 6. London Eye
// =============================================================================================
export function createLondonEye() {
  const HUB = 68, R = 60, RC = R + 2.8, NC = 32;
  const white = lambert('eye-white', 0xf3f4f2);
  const grey = lambert('eye-platform', 0x8d8f8c);
  const glass = phong('eye-glass', { color: 0xa9cadc, specular: 0xffffff, shininess: 90, emissive: 0x16242c });
  if (!MAT.has('eye-line')) MAT.set('eye-line', new THREE.LineBasicMaterial({ color: 0xdde3e7 }));
  const lineMat = MAT.get('eye-line');

  const group = new THREE.Group();
  group.name = 'LondonEye';
  // rotating wheel
  const wheel = new THREE.Group();
  wheel.position.set(0, HUB, 0);
  const kw = new Kit();
  for (const z of [-2.6, 2.6]) kw.add(white, new THREE.TorusGeometry(R, 0.7, 6, 128).translate(0, 0, z));
  kw.add(white, new THREE.TorusGeometry(R - 4.2, 0.5, 5, 128));
  for (let i = 0; i < NC; i++) { // capsule mounting brackets
    const a = (i / NC) * TAU, c = Math.cos(a), s = Math.sin(a);
    for (const z of [-2.6, 2.6]) kw.tube(white, new THREE.Vector3(c * R, s * R, z), new THREE.Vector3(c * (R + 1.0), s * (R + 1.0), z * 0.75), 0.25, 4);
  }
  kw.build(wheel);
  if (!GEO.has('eye-lines')) {
    const p = [];
    const N = 64;
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU, c = Math.cos(a), s = Math.sin(a);
      const a2 = ((i + 0.5) / N) * TAU, c2 = Math.cos(a2), s2 = Math.sin(a2);
      // cable spokes from hub flanges to both rims (alternating sides, 64 in all)
      if (i % 2 === 0) p.push(c * 4, s * 4, 4.5, c * R, s * R, 2.6);
      else p.push(c * 4, s * 4, -4.5, c * R, s * R, -2.6);
      // truss: inner ring to both outer rims
      const ri = R - 4.2;
      p.push(c * ri, s * ri, 0, c * R, s * R, 2.6, c * ri, s * ri, 0, c * R, s * R, -2.6);
      p.push(c * ri, s * ri, 0, c2 * R, s2 * R, 2.6, c * ri, s * ri, 0, c2 * R, s2 * R, -2.6);
      p.push(c * R, s * R, 2.6, c * R, s * R, -2.6);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    GEO.set('eye-lines', g);
  }
  wheel.add(new THREE.LineSegments(GEO.get('eye-lines'), lineMat));
  group.add(wheel);

  // capsules (instanced, stay level)
  if (!GEO.has('eye-capsule')) {
    GEO.set('eye-capsule', prep(new THREE.SphereGeometry(1, 16, 10).scale(2.1, 1.85, 4.0)));
    const parts = [];
    for (const z of [-2.3, 2.3]) parts.push(prep(new THREE.TorusGeometry(1.78, 0.14, 5, 20).translate(0, 0, z)));
    parts.push(prep(new THREE.BoxGeometry(3.4, 0.25, 6.6).translate(0, -1.55, 0)));
    for (const z of [-4.0, 4.0]) parts.push(prep(new THREE.SphereGeometry(0.5, 8, 6).scale(1.6, 1.4, 0.5).translate(0, 0, z * 0.98)));
    GEO.set('eye-capframe', mergeGeometries(parts, false));
  }
  const caps = new THREE.InstancedMesh(GEO.get('eye-capsule'), glass, NC);
  const frames = new THREE.InstancedMesh(GEO.get('eye-capframe'), white, NC);
  group.add(caps, frames);
  const m = new THREE.Matrix4();
  const place = (ang) => {
    for (let i = 0; i < NC; i++) {
      const a = ang + (i / NC) * TAU;
      m.makeTranslation(Math.cos(a) * RC, HUB + Math.sin(a) * RC, 0);
      caps.setMatrixAt(i, m); frames.setMatrixAt(i, m);
    }
    caps.instanceMatrix.needsUpdate = true; frames.instanceMatrix.needsUpdate = true;
  };
  place(0);
  caps.computeBoundingSphere(); frames.computeBoundingSphere();
  caps.computeBoundingBox(); frames.computeBoundingBox();

  // static structure: hub, spindle, A-frame legs, platform
  const ks = new Kit();
  ks.add(white, xf(new THREE.CylinderGeometry(3.2, 3.2, 9, 16), 0, HUB, 0, Math.PI / 2));
  ks.add(white, xf(new THREE.CylinderGeometry(1.5, 1.5, 15, 10), 0, HUB, 2.5, Math.PI / 2));
  ks.add(white, xf(new THREE.CylinderGeometry(4.2, 4.2, 0.6, 16), 0, HUB, 4.5, Math.PI / 2));
  ks.add(white, xf(new THREE.CylinderGeometry(4.2, 4.2, 0.6, 16), 0, HUB, -4.5, Math.PI / 2));
  const top = new THREE.Vector3(0, HUB + 0.5, 9.5);
  const feet = [new THREE.Vector3(-21, 0, 36), new THREE.Vector3(21, 0, 36)];
  for (const f of feet) {
    ks.tube(white, f, top, 1.0, 10, 1.45);
    ks.box(grey, 5, 1.2, 5, f.x, 0, f.z);
  }
  const lerp = (a, b, t) => a.clone().lerp(b, t);
  ks.tube(white, lerp(feet[0], top, 0.42), lerp(feet[1], top, 0.42), 0.7, 8);
  ks.tube(white, lerp(feet[0], top, 0.42), lerp(feet[1], top, 0.7), 0.4, 6);
  ks.tube(white, lerp(feet[1], top, 0.42), lerp(feet[0], top, 0.7), 0.4, 6);
  // boarding platform
  ks.box(grey, 38, 2.4, 12, 0, 0, 0, undefined);
  ks.box(white, 38, 0.15, 0.15, 0, 3.4, 5.9);
  ks.box(white, 38, 0.15, 0.15, 0, 3.4, -5.9);
  ks.box(white, 40, 0.4, 13, 0, 6.8, 0);
  for (const x of [-18, -6, 6, 18]) for (const z of [-6, 6]) ks.cyl(white, 0.15, 0.15, 4.4, x, 2.4, z, 6);
  ks.build(group);
  // backstay cables
  if (!GEO.has('eye-stays')) {
    const p = [];
    for (const x of [-7, 7]) p.push(top.x, top.y, top.z, x, 0, 40);
    GEO.set('eye-stays', new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(p, 3)));
  }
  group.add(new THREE.LineSegments(GEO.get('eye-stays'), lineMat));

  let ang = 0;
  const speed = TAU / 360; // one revolution per 6 minutes
  group.userData.update = (dt) => {
    ang += dt * speed;
    wheel.rotation.z = ang;
    place(ang);
  };
  return group;
}

// =============================================================================================
// 7. Buckingham Palace
// =============================================================================================
function bpBayTex() {
  // 5 m x 21 m bay: rusticated ground floor, piano nobile with pediments, 2nd floor, cornice, attic
  return canvasTex('tex-bp-bay', 128, 512, (ctx, w, h) => {
    const base = BP_STONE;
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 51);
    const X = (m) => (m / 5) * w, Y = (m) => h - (m / 21) * h;
    const win = (cx, y0, y1, ww) => {
      ctx.fillStyle = shade(base, 1.12); ctx.fillRect(X(cx - ww / 2) - 4, Y(y1) - 4, X(ww) + 8, Y(y0) - Y(y1) + 4);
      ctx.fillStyle = glassGrad(ctx, Y(y1), Y(y0), '#56626e', '#262c33'); ctx.fillRect(X(cx - ww / 2), Y(y1), X(ww), Y(y0) - Y(y1));
      ctx.fillStyle = 'rgba(230,225,210,0.8)';
      ctx.fillRect(X(cx) - 1, Y(y1), 2, Y(y0) - Y(y1));
      for (let yy = y0 + (y1 - y0) / 3; yy < y1 - 0.1; yy += (y1 - y0) / 3) ctx.fillRect(X(cx - ww / 2), Y(yy), X(ww), 2);
    };
    // rustication
    ctx.fillStyle = shade(base, 0.78);
    for (let m = 0.5; m < 6.6; m += 0.5) ctx.fillRect(0, Y(m), w, 2);
    win(2.5, 1.6, 4.9, 1.5);
    ctx.fillStyle = shade(base, 1.08); ctx.fillRect(0, Y(7.3), w, Y(6.6) - Y(7.3));
    ctx.fillStyle = shade(base, 0.62); ctx.fillRect(0, Y(6.6), w, 3);
    // pilasters
    for (const x0 of [0, X(4.6)]) { ctx.fillStyle = shade(base, 1.06); ctx.fillRect(x0, Y(17.6), X(0.4), Y(7.3) - Y(17.6)); }
    // piano nobile
    win(2.5, 8.3, 12.3, 1.8);
    ctx.fillStyle = shade(base, 0.7);
    ctx.beginPath(); ctx.moveTo(X(1.3), Y(12.6)); ctx.lineTo(X(3.7), Y(12.6)); ctx.lineTo(X(2.5), Y(13.5)); ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade(base, 1.1);
    ctx.beginPath(); ctx.moveTo(X(1.4), Y(12.7)); ctx.lineTo(X(3.6), Y(12.7)); ctx.lineTo(X(2.5), Y(13.35)); ctx.closePath(); ctx.fill();
    ctx.fillStyle = shade(base, 0.85); ctx.fillRect(X(1.5), Y(8.3), X(2), 4);
    // second floor
    win(2.5, 14.3, 16.7, 1.6);
    // cornice
    ctx.fillStyle = shade(base, 0.95); ctx.fillRect(0, Y(18.0), w, Y(17.6) - Y(18.0));
    ctx.fillStyle = shade(base, 1.12); ctx.fillRect(0, Y(18.7), w, Y(18.0) - Y(18.7));
    ctx.fillStyle = shade(base, 0.55); ctx.fillRect(0, Y(18.0), w, 4);
    // attic
    win(2.5, 19.1, 20.3, 1.2);
    ctx.fillStyle = shade(base, 1.1); ctx.fillRect(0, 0, w, Y(20.6));
  });
}
function gravelTex() {
  return canvasTex('tex-gravel', 128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#c4a089'; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 61, 0.22, 1 / 3);
  });
}
function railingTex() {
  // 2 m x 3 m tile, transparent background
  return canvasTex('tex-railing', 128, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#141414';
    for (let x = 4; x < w; x += 8) ctx.fillRect(x, 14, 3, h - 14);
    ctx.fillRect(0, 22, w, 4); ctx.fillRect(0, h - 26, w, 5); ctx.fillRect(0, 60, w, 3);
    ctx.fillStyle = '#d6aa3a';
    for (let x = 4; x < w; x += 8) {
      ctx.beginPath(); ctx.moveTo(x - 1.5, 15); ctx.lineTo(x + 4.5, 15); ctx.lineTo(x + 1.5, 3); ctx.closePath(); ctx.fill();
    }
    for (let x = 8; x < w; x += 16) { ctx.beginPath(); ctx.arc(x, 42, 5, 0, TAU); ctx.strokeStyle = '#d6aa3a'; ctx.lineWidth = 2; ctx.stroke(); }
  });
}
function gateTex() {
  return canvasTex('tex-gate', 256, 192, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#141414';
    for (let x = 4; x < w; x += 9) ctx.fillRect(x, 30, 3, h - 30);
    ctx.fillRect(0, 36, w, 5); ctx.fillRect(0, h - 22, w, 6); ctx.fillRect(0, 96, w, 4);
    ctx.fillRect(w / 2 - 3, 0, 6, h);
    ctx.strokeStyle = '#d9ad3c'; ctx.lineWidth = 3;
    for (let x = 20; x < w; x += 40) { ctx.beginPath(); ctx.arc(x, 70, 13, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.arc(x, 130, 10, 0, TAU); ctx.stroke(); }
    ctx.fillStyle = '#d9ad3c';
    ctx.beginPath(); ctx.arc(w / 2, 66, 22, 0, TAU); ctx.fill();
    ctx.fillStyle = '#7a1a1a'; ctx.beginPath(); ctx.arc(w / 2, 66, 13, 0, TAU); ctx.fill();
    ctx.fillStyle = '#d9ad3c';
    for (let x = 4; x < w; x += 9) { ctx.beginPath(); ctx.moveTo(x - 2, 31); ctx.lineTo(x + 5, 31); ctx.lineTo(x + 1.5, 18); ctx.closePath(); ctx.fill(); }
    ctx.fillRect(0, 36, w, 2);
  }, false);
}

export function createBuckinghamPalace() {
  const bay = lambert('bp-bay', 0, bpBayTex());
  const stone = lambert('bp-stone', 0xe6dcc2);
  const bal = lambert('bp-bal', 0, balustradeTex('tex-bal-bp', BP_STONE));
  const shaft = lambert('bp-flute', 0, fluteTex('tex-flute-bp', BP_STONE));
  const roofM = lambert('bp-roof', 0x8a8c88);
  const gravel = lambert('bp-gravel', 0, gravelTex());
  const red = lambert('bp-red', 0x7e1420);
  const rail = lambert('bp-rail', 0, railingTex(), { alphaTest: 0.5, side: THREE.DoubleSide });
  const gate = lambert('bp-gate', 0, gateTex(), { alphaTest: 0.5, side: THREE.DoubleSide });
  const black = blackMat();
  const gold = goldMat();
  const white = lambert('white', 0xf0f0f0);
  const k = new Kit();

  const W = 110, D = 25, H = 21;
  k.box(bay, W, H, D, 0, 0, 0, [5, 21]);
  k.box(roofM, W - 3, 1.1, D - 4, 0, H, 0);
  // short wings going back
  for (const sx of [-1, 1]) k.box(bay, 10, H, 13, sx * (W / 2 - 5), 0, -D / 2 - 6.5 + 0.5, [5, 21]);
  // central projection + end pavilions
  const CW = 30, CZ = D / 2 + 2.5;
  k.box(bay, CW, H, 2.5, 0, 0, D / 2 + 1.25, [5, 21, 0]);
  for (const sx of [-1, 1]) k.box(bay, 15, H, 1.8, sx * (W / 2 - 7.5), 0, D / 2 + 0.9, [5, 21, 0.5]);
  // roofline balustrade
  const balY = H;
  const balBox = (w, x, z, rotated = false) => rotated
    ? k.box(bal, 0.5, 1.6, w, x, balY, z, [1, 1.6, 0, balY])
    : k.box(bal, w, 1.6, 0.5, x, balY, z, [1, 1.6, 0, balY]);
  balBox(W, 0, D / 2 - 0.25);
  balBox(CW, 0, CZ - 0.25);
  for (const sx of [-1, 1]) {
    balBox(15, sx * (W / 2 - 7.5), D / 2 + 1.55);
    balBox(D + 12.4, sx * (W / 2 - 0.25), -6.2 + 0.25, true);
    for (const x of [-1, 1]) for (let i = 0; i < 3; i++) k.box(stone, 0.9, 2.1, 0.9, sx * (W / 2 - 7.5) + x * 7.2, balY, D / 2 + 1.55);
  }
  // central portico: 4 pairs of columns, entablature, pediment
  const colZ = CZ + 0.9;
  for (const xc of [-12.2, -4.6, 4.6, 12.2]) for (const dx of [-0.75, 0.75]) addColumn(k, shaft, stone, xc + dx, 7.3, colZ, 0.55, 10.3);
  k.box(stone, CW + 0.6, 2.4, 2.6, 0, 17.6, colZ - 0.4);
  k.box(stone, CW + 1.2, 0.5, 3.0, 0, 20, colZ - 0.4);
  k.add(stone, xf(prismGeom(3.0, CW + 1.2, 4.2, 'z'), 0, 20.5, colZ - 0.4));
  k.add(gold, xf(new THREE.CircleGeometry(1.0, 16), 0, 22.0, colZ + 1.12));
  k.box(stone, CW, 7.3, 1.6, 0, 0, CZ + 0.8, [5, 21, 0]);
  // end pavilion columns
  for (const sx of [-1, 1]) for (const dx of [-4.8, -1.6, 1.6, 4.8]) addColumn(k, shaft, stone, sx * (W / 2 - 7.5) + dx, 7.3, D / 2 + 2.3, 0.5, 10.3);
  for (const sx of [-1, 1]) k.box(stone, 15, 7.3, 1.2, sx * (W / 2 - 7.5), 0, D / 2 + 2.2, [5, 21, 0.5]);
  // the balcony with red drape
  const bz = CZ + 1.6;
  k.box(stone, 9, 0.5, 2.4, 0, 7.3, bz + 0.2);
  k.box(stone, 9, 1.1, 0.3, 0, 7.8, bz + 1.25);
  k.box(red, 9.2, 1.6, 0.12, 0, 6.6, bz + 1.45);
  for (const sx of [-1, 1]) k.box(red, 0.6, 1.4, 0.12, sx * 4.4, 5.4, bz + 1.45);
  k.box(gold, 9.2, 0.15, 0.14, 0, 6.6, bz + 1.47);
  k.box(black, 2.4, 3.6, 0.1, 0, 7.8, CZ + 0.05);
  // flagpole + flag (flag mesh separate for animation)
  k.cyl(white, 0.12, 0.2, 15, 0, H + 2.5, 0, 6);
  k.sphere(gold, 0.3, 0, H + 17.7, 0);
  // forecourt
  k.add(gravel, xf(new THREE.PlaneGeometry(140, 40 - D / 2 + 1), 0, 0.03, (40 + D / 2 - 1) / 2, -Math.PI / 2), [4, 4, 0, 0, true]);
  // railings with three gates at z = +40
  const RZ = 40, RH = 3;
  const gates = [{ x: 0, w: 10, h: 4.6 }, { x: -38, w: 7, h: 4 }, { x: 38, w: 7, h: 4 }];
  const piers = [-70, -56, 56, 70, -21, 21];
  for (const g of gates) piers.push(g.x - g.w / 2 - 0.9, g.x + g.w / 2 + 0.9);
  piers.sort((a, b) => a - b);
  for (let i = 0; i < piers.length - 1; i++) {
    const a = piers[i] + 0.8, b = piers[i + 1] - 0.8;
    const mid = (a + b) / 2;
    const g = gates.find((gg) => Math.abs(gg.x - mid) < 1);
    if (g) {
      k.add(gate, xf(new THREE.PlaneGeometry(b - a, g.h), mid, g.h / 2, RZ));
    } else {
      k.add(rail, xf(new THREE.PlaneGeometry(b - a, RH), mid, RH / 2 + 0.6, RZ), [2, RH, 0, 0.6]);
      k.box(stone, b - a, 0.6, 0.8, mid, 0, RZ);
    }
  }
  for (const x of piers) {
    const isGate = gates.some((g) => Math.abs(Math.abs(x - g.x) - (g.w / 2 + 0.9)) < 0.01);
    const ph = isGate ? 5.4 : 3.8;
    k.box(stone, 1.6, ph, 1.6, x, 0, RZ);
    k.box(stone, 1.9, 0.4, 1.9, x, ph, RZ);
    if (isGate) { k.sphere(gold, 0.55, x, ph + 1.0, RZ); k.cyl(stone, 0.4, 0.6, 0.6, x, ph + 0.4, RZ, 8); }
    else k.cyl(black, 0.3, 0.5, 0.8, x, ph + 0.4, RZ, 8);
  }
  const group = k.build();
  group.name = 'BuckinghamPalace';

  // animated flag
  const flagGeo = new THREE.PlaneGeometry(7, 3.5, 10, 2);
  flagGeo.translate(3.5, 0, 0);
  const flagMat = lambert('flag-union', 0, unionFlagTex(), { side: THREE.DoubleSide });
  const flag = new THREE.Mesh(flagGeo, flagMat);
  flag.position.set(0.15, H + 15.6, 0);
  group.add(flag);
  const pos = flagGeo.attributes.position;
  const baseX = Float32Array.from({ length: pos.count }, (_, i) => pos.getX(i));
  group.userData.update = (dt, t) => {
    for (let i = 0; i < pos.count; i++) {
      const x = baseX[i];
      pos.setZ(i, Math.sin(x * 0.9 - t * 4) * 0.35 * (x / 7));
    }
    pos.needsUpdate = true;
  };
  return group;
}

// =============================================================================================
// 8. Victoria Memorial
// =============================================================================================
function addRobedFigure(k, mat, m4, seated = false) {
  // ~3.2 m tall robed figure, faces +Z locally
  const A = (g) => k.add(mat, g, undefined, m4);
  if (seated) {
    A(new THREE.BoxGeometry(2.4, 1.4, 2.0).translate(0, 0.7, -0.2));                 // throne seat
    A(new THREE.BoxGeometry(2.4, 2.6, 0.5).translate(0, 2.0, -1.1));                 // throne back
    A(new THREE.CylinderGeometry(0.9, 1.25, 1.3, 10).translate(0, 0.65, 0.6));        // robe over knees
    A(new THREE.CylinderGeometry(0.55, 0.85, 1.6, 10).translate(0, 2.0, -0.3));       // torso
    A(new THREE.SphereGeometry(0.36, 10, 7).translate(0, 3.15, -0.25));               // head
    A(new THREE.CylinderGeometry(0.3, 0.3, 0.25, 8).translate(0, 3.55, -0.25));       // crown
    A(new THREE.CylinderGeometry(0.05, 0.05, 1.4, 4).translate(0.7, 2.2, 0.3));       // sceptre
  } else {
    A(new THREE.CylinderGeometry(0.45, 0.85, 2.4, 10).translate(0, 1.2, 0));
    A(new THREE.CylinderGeometry(0.4, 0.45, 0.8, 10).translate(0, 2.8, 0));
    A(new THREE.SphereGeometry(0.3, 10, 7).translate(0, 3.45, 0));
  }
}

export function createVictoriaMemorial() {
  const marble = lambert('vm-marble', 0xefebe2);
  const marble2 = lambert('vm-marble2', 0xdcd6c8);
  const water = waterMat();
  const gold = goldMat();
  const k = new Kit();

  // stepped circular base and pool ring
  k.cyl(marble2, 15.8, 15.8, 0.35, 0, 0, 0, 48);
  k.cyl(marble, 15.2, 15.2, 0.35, 0, 0.35, 0, 48);
  k.add(marble, xf(new THREE.CylinderGeometry(14.6, 14.6, 0.9, 48, 1, true), 0, 0.7 + 0.45, 0));
  k.add(marble, xf(new THREE.RingGeometry(13.8, 14.6, 48, 1), 0, 1.6, 0, -Math.PI / 2));
  k.add(water, xf(new THREE.RingGeometry(9.8, 13.8, 48, 1), 0, 1.4, 0, -Math.PI / 2), [5, 5, 0, 0, true]);
  k.cyl(marble2, 9.8, 9.8, 1.6, 0, 0.7, 0, 40);
  k.cyl(marble, 9.0, 9.0, 0.5, 0, 2.3, 0, 40);
  k.cyl(marble2, 8.2, 8.2, 0.5, 0, 2.8, 0, 40);
  k.cyl(marble, 7.4, 7.4, 0.5, 0, 3.3, 0, 40);
  // main pedestal (square with chamfered corners = octagon rotated)
  const PB = 3.8;
  k.cyl(marble, 5.4, 5.6, 0.6, 0, PB, 0, 8, undefined, Math.PI / 8);
  k.box(marble, 7.6, 5.6, 7.6, 0, PB + 0.6, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) k.cyl(marble2, 0.6, 0.6, 5.6, sx * 3.8, PB + 0.6, sz * 3.8, 8);
  k.box(marble, 8.4, 0.7, 8.4, 0, PB + 6.2, 0);
  // statue groups on the four sides
  const figs = [
    { ry: 0, seated: true, mat: marble },    // Queen Victoria facing +Z
    { ry: Math.PI, seated: false, mat: marble },
    { ry: Math.PI / 2, seated: false, mat: marble },
    { ry: -Math.PI / 2, seated: false, mat: marble },
  ];
  for (const f of figs) {
    const d = f.seated ? 4.9 : 4.6;
    const m4 = new THREE.Matrix4().compose(
      new THREE.Vector3(Math.sin(f.ry) * d, PB + 0.6, Math.cos(f.ry) * d),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, f.ry, 0)),
      new THREE.Vector3(f.seated ? 1.25 : 1, f.seated ? 1.25 : 1, f.seated ? 1.25 : 1));
    k.add(marble, xf(new THREE.BoxGeometry(f.seated ? 3.6 : 2.6, 0.6, f.seated ? 2.4 : 1.8), Math.sin(f.ry) * d, PB, Math.cos(f.ry) * d, 0, f.ry, 0));
    addRobedFigure(k, f.mat, m4, f.seated);
    if (!f.seated) { // flanking children / lions
      for (const o of [-1.6, 1.6]) {
        const ox = Math.cos(f.ry) * o, oz = -Math.sin(f.ry) * o;
        k.sphere(marble2, 0.55, Math.sin(f.ry) * (d + 0.3) + ox, PB + 1.1, Math.cos(f.ry) * (d + 0.3) + oz, 1, 1.2, 1);
      }
    }
  }
  // upper tiers
  const U = PB + 6.9;
  k.box(marble, 6.0, 2.6, 6.0, 0, U, 0);
  k.box(marble2, 6.6, 0.5, 6.6, 0, U + 2.6, 0);
  // seated figures (Courage & Constancy) at the base of the upper shaft
  for (const sx of [-1, 1]) {
    const m4 = new THREE.Matrix4().compose(new THREE.Vector3(sx * 2.9, U + 3.1, 0),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(0, sx * Math.PI / 2, 0)), new THREE.Vector3(0.6, 0.6, 0.6));
    addRobedFigure(k, marble2, m4, true);
  }
  k.frus(marble, 1.5, 2.3, 7.4, 0, U + 3.1, 0);
  k.box(marble2, 3.6, 0.6, 3.6, 0, U + 10.5, 0);
  k.box(marble, 3.0, 0.8, 3.0, 0, U + 11.1, 0);
  // gilded globe + winged Victory
  const V = U + 11.9;
  k.sphere(gold, 0.9, 0, V + 0.7, 0, 1, 1, 1, 12, 8);
  k.cone(gold, 0.75, 2.4, 0, V + 1.4, 0, 10);                 // skirt
  k.cyl(gold, 0.35, 0.45, 1.0, 0, V + 3.4, 0, 8);             // torso
  k.sphere(gold, 0.28, 0, V + 4.7, 0);                        // head
  for (const sx of [-1, 1]) {
    const ws = new THREE.Shape();
    ws.moveTo(0, 0); ws.quadraticCurveTo(sx * 0.9, 0.2, sx * 1.5, 1.6); ws.quadraticCurveTo(sx * 1.9, 2.8, sx * 1.6, 3.6);
    ws.quadraticCurveTo(sx * 1.0, 2.6, sx * 0.5, 2.3); ws.quadraticCurveTo(sx * 0.1, 1.4, 0, 0);
    const wing = new THREE.ExtrudeGeometry(ws, { depth: 0.12, bevelEnabled: false, curveSegments: 4 });
    k.add(gold, xf(wing, sx * 0.2, V + 3.4, -0.45, -0.3, sx * 0.35, 0));
  }
  k.tube(gold, new THREE.Vector3(0.35, V + 4.2, 0.1), new THREE.Vector3(0.6, V + 5.4, 0.3), 0.1, 5);  // raised arm
  k.tube(gold, new THREE.Vector3(0.6, V + 5.2, 0.3), new THREE.Vector3(0.75, V + 6.0, 0.35), 0.05, 4); // palm/wreath stem
  k.add(gold, xf(new THREE.TorusGeometry(0.28, 0.06, 4, 10), 0.75, V + 6.1, 0.35));
  k.tube(gold, new THREE.Vector3(-0.35, V + 4.2, 0.1), new THREE.Vector3(-0.7, V + 3.4, 0.4), 0.09, 5);

  const group = k.build();
  group.name = 'VictoriaMemorial';
  return group;
}
