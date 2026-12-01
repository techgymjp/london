// Articulated, instanced people: walk cycle, standing, sitting; per-person clothing colours.
// One shared geometry per (outfit variant, pose frame); colours come from per-instance attributes
// selected in the shader by a per-vertex "part" id.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PART = { skin: 0, hair: 1, top: 2, bottom: 3, shoe: 4, acc: 5 };
export const VARIANTS = ['suit', 'coat', 'skirt', 'tourist'];
const WALK_FRAMES = 8;
const FRAMES = WALK_FRAMES + 2; // + stand, sit
const STAND = WALK_FRAMES, SIT = WALK_FRAMES + 1;

const PAL = {
  skin: ['#f3d2bf', '#ecc0a2', '#d9a27c', '#b77b55', '#8a5a3a', '#5e3b26', '#432a1c'],
  hair: ['#1b1310', '#2c1d15', '#4a3020', '#6b4a2a', '#a8784a', '#d8b878', '#8d8d8d', '#c9c9c9', '#7a2a1a', '#101010'],
  top: ['#1f2a44', '#1a1a1a', '#3a3d42', '#a8845a', '#4f5a3a', '#6b1f2a', '#7a7d82', '#e8e6e0', '#b3262e', '#c49a2a', '#3b5a7d', '#2f6b4f', '#d88aa0', '#5a3a5e', '#202a3a', '#8b8f94'],
  coat: ['#1a1a1a', '#22263a', '#a8845a', '#4a4d52', '#5a2a2a', '#3a4a3a', '#c2a27a'],
  bottom: ['#2f4566', '#151515', '#34373c', '#b9a585', '#1d2538', '#5f6266', '#3e5a80', '#2a2a2a'],
  shoe: ['#111111', '#3a2618', '#e8e8e8', '#5a3a22', '#1a1a1a', '#7a1a1a'],
  acc: ['#111111', '#7a4a2a', '#b3262e', '#2f4566', '#d8c9a8', '#2f6b4f', '#c49a2a'],
};
const col = (hex) => new THREE.Color(hex);
export function randomLook(R = Math.random, variant) {
  const pick = (a) => a[(R() * a.length) | 0];
  const v = variant || VARIANTS[(R() * VARIANTS.length) | 0];
  const top = v === 'coat' ? pick(PAL.coat) : (R() < 0.04 ? '#d8e21f' : pick(PAL.top));
  return { variant: v, skin: col(pick(PAL.skin)), hair: col(pick(PAL.hair)), top: col(top), bottom: col(v === 'skirt' && R() < 0.5 ? pick(PAL.top) : pick(PAL.bottom)), shoe: col(pick(PAL.shoe)), acc: col(pick(PAL.acc)), scale: 0.92 + R() * 0.14, umbrellaColor: col(pick(['#111111', '#1f2a44', '#b3262e', '#2f6b4f', '#e8e6e0', '#c49a2a', '#5a3a5e'])) };
}

// ---------- geometry ----------
function tag(g, part) { const n = g.attributes.position.count; g.setAttribute('part', new THREE.Float32BufferAttribute(new Float32Array(n).fill(part), 1)); return g; }
function cyl(p0, p1, r0, r1, part, seg = 8, flatZ = 1) {
  const d = new THREE.Vector3().subVectors(p1, p0); const L = d.length();
  const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1); g.scale(1, 1, flatZ);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  const m = p0.clone().add(p1).multiplyScalar(0.5); g.translate(m.x, m.y, m.z);
  return tag(g.toNonIndexed(), part);
}
function sph(c, r, part, sx = 1, sy = 1, sz = 1, wseg = 10, hseg = 8, thetaLen = Math.PI) {
  const g = new THREE.SphereGeometry(r, wseg, hseg, 0, Math.PI * 2, 0, thetaLen); g.scale(sx, sy, sz); g.translate(c.x, c.y, c.z);
  return tag(g.toNonIndexed(), part);
}
function boxp(c, w, h, d, part, rx = 0) { const g = new THREE.BoxGeometry(w, h, d); if (rx) g.rotateX(rx); g.translate(c.x, c.y, c.z); return tag(g.toNonIndexed(), part); }
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
// limb end point: angle measured from straight down, positive = forward (+z)
const down = (p, a, L) => V3(p.x, p.y - Math.cos(a) * L, p.z + Math.sin(a) * L);

function buildPerson(variant, frame) {
  const parts = [];
  let hipY = 0.92, sit = frame === SIT, stand = frame === STAND;
  const ph = frame < WALK_FRAMES ? frame / WALK_FRAMES * Math.PI * 2 : 0;
  const legs = variant === 'skirt' ? PART.acc : PART.bottom; // tights use the accessory colour for skirts
  for (const side of [-1, 1]) {
    const s = side * (frame < WALK_FRAMES ? 1 : 0);
    let thighA, kneeBend;
    if (sit) { thighA = Math.PI / 2 - 0.05; kneeBend = Math.PI / 2 - 0.05; hipY = 0.47; }
    else if (stand) { thighA = side * 0.03; kneeBend = 0.02; }
    else { thighA = Math.sin(ph) * 0.42 * s; kneeBend = Math.max(0, Math.sin(ph + (side > 0 ? 0 : Math.PI) - 1.2) * 0.6) + 0.05; }
    const hip = V3(side * 0.095, hipY, sit ? -0.02 : 0);
    const knee = down(hip, thighA, 0.45);
    const ankle = down(knee, thighA - kneeBend, 0.44);
    parts.push(cyl(hip, knee, 0.075, 0.06, legs));
    parts.push(cyl(knee, ankle, 0.058, 0.045, legs));
    const footA = sit ? 0 : (thighA - kneeBend) * 0.5;
    parts.push(boxp(V3(ankle.x, ankle.y - 0.035, ankle.z + 0.06), 0.1, 0.07, 0.25, PART.shoe, -footA));
  }
  const bob = frame < WALK_FRAMES ? Math.abs(Math.cos(ph)) * 0.025 : 0;
  const base = hipY + bob;
  // pelvis + torso
  parts.push(cyl(V3(0, base - 0.08, 0), V3(0, base + 0.08, 0), 0.165, 0.16, PART.bottom, 10, 0.68));
  if (variant === 'skirt') parts.push(cyl(V3(0, base - 0.42, 0), V3(0, base + 0.04, 0), 0.24, 0.165, PART.bottom, 12, 0.8));
  const lean = sit ? -0.05 : 0.04;
  const sh = V3(0, base + 0.53, lean);
  parts.push(cyl(V3(0, base + 0.05, 0), sh, 0.165, 0.2, PART.top, 10, 0.62));
  if (variant === 'coat') parts.push(cyl(V3(0, base - (sit ? 0.15 : 0.42), sit ? 0.18 : 0), V3(0, base + 0.1, 0), 0.25, 0.18, PART.top, 12, 0.72));
  // shoulders yoke
  parts.push(sph(V3(0, sh.y - 0.02, sh.z), 0.2, PART.top, 1.15, 0.45, 0.62));
  // neck + head + hair
  parts.push(cyl(V3(0, sh.y, sh.z), V3(0, sh.y + 0.09, sh.z), 0.05, 0.048, PART.skin, 6));
  const hc = V3(0, sh.y + 0.2, sh.z + 0.01);
  parts.push(sph(hc, 0.105, PART.skin, 0.95, 1.15, 1.05));
  parts.push(sph(V3(0, hc.y + 0.02, hc.z - 0.012), 0.112, PART.hair, 0.98, 1.08, 1.06, 10, 6, Math.PI * 0.56));
  if (variant === 'skirt') parts.push(boxp(V3(0, hc.y - 0.12, hc.z - 0.08), 0.2, 0.26, 0.06, PART.hair)); // long hair
  parts.push(sph(V3(0, hc.y - 0.005, hc.z + 0.1), 0.018, PART.skin, 1, 1.4, 1, 6, 4)); // nose
  // arms
  for (const side of [-1, 1]) {
    const s = side * (frame < WALK_FRAMES ? 1 : 0);
    let ua, fa;
    if (sit) { ua = 0.35; fa = 1.25; }
    else if (stand) { ua = 0.05; fa = 0.18; }
    else { ua = -Math.sin(ph) * 0.4 * s; fa = 0.25 + Math.max(0, -Math.sin(ph) * s) * 0.35; }
    const shoulder = V3(side * 0.215, sh.y - 0.04, sh.z);
    const elbow = down(shoulder, ua, 0.29); elbow.x += side * 0.03;
    const wrist = down(elbow, ua + fa, 0.26);
    parts.push(cyl(shoulder, elbow, 0.052, 0.045, PART.top, 7));
    parts.push(cyl(elbow, wrist, 0.044, 0.036, PART.top, 7));
    parts.push(sph(V3(wrist.x, wrist.y - 0.04, wrist.z), 0.042, PART.skin, 0.8, 1.2, 0.9, 6, 5));
    if (side > 0 && variant === 'skirt' && !sit) parts.push(boxp(V3(wrist.x + 0.03, wrist.y - 0.12, wrist.z), 0.08, 0.2, 0.26, PART.acc)); // handbag
    if (side < 0 && variant === 'suit' && !sit) parts.push(boxp(V3(wrist.x - 0.02, wrist.y - 0.16, wrist.z), 0.07, 0.26, 0.34, PART.acc)); // briefcase
  }
  if (variant === 'tourist') { parts.push(boxp(V3(0, base + 0.3, -0.2), 0.3, 0.4, 0.16, PART.acc)); parts.push(sph(V3(0, hc.y + 0.035, hc.z - 0.01), 0.118, PART.acc, 1, 0.75, 1.05, 10, 5, Math.PI * 0.5)); parts.push(boxp(V3(0, hc.y + 0.04, hc.z + 0.12), 0.18, 0.02, 0.12, PART.acc)); } // backpack + cap with visor
  if (variant === 'suit' && frame % 3 === 0) { /* same mesh across frames; keep deterministic */ }
  const g = mergeGeometries(parts, false);
  g.deleteAttribute('uv');
  return g;
}

let GEOS = null;
function geos() {
  if (GEOS) return GEOS;
  GEOS = {};
  for (const v of VARIANTS) { GEOS[v] = []; for (let f = 0; f < FRAMES; f++) GEOS[v].push(buildPerson(v, f)); }
  return GEOS;
}
const COLS = ['cSkin', 'cHair', 'cTop', 'cBottom', 'cShoe', 'cAcc'];
let MAT = null;
function material() {
  if (MAT) return MAT;
  MAT = new THREE.MeshLambertMaterial({ vertexColors: true });
  MAT.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
attribute float part;
${COLS.map(c => `attribute vec3 ${c};`).join('\n')}`).replace('#include <color_vertex>', `
vColor = part < 0.5 ? cSkin : part < 1.5 ? cHair : part < 2.5 ? cTop : part < 3.5 ? cBottom : part < 4.5 ? cShoe : cAcc;`);
  };
  MAT.customProgramCacheKey = () => 'people-v1';
  return MAT;
}

export class People {
  constructor(parent, capacity = 300) {
    this.capacity = capacity; this.list = []; this.parent = parent; this.rain = false;
    this.meshes = {};
    const G = geos();
    for (const v of VARIANTS) {
      this.meshes[v] = G[v].map((src) => {
        const g = new THREE.BufferGeometry();
        for (const k of ['position', 'normal', 'part']) g.setAttribute(k, src.attributes[k]);
        g.setAttribute('color', src.attributes.position); // satisfies USE_COLOR, overwritten in shader
        for (const c of COLS) g.setAttribute(c, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
        const m = new THREE.InstancedMesh(g, material(), capacity);
        m.count = 0; m.frustumCulled = false; parent.add(m);
        return m;
      });
    }
    // umbrellas
    const can = new THREE.ConeGeometry(0.55, 0.28, 10, 1, true); can.translate(0, 2.08, 0);
    const stick = new THREE.CylinderGeometry(0.012, 0.012, 0.75, 4); stick.translate(0, 1.72, 0);
    const ug = mergeGeometries([can.toNonIndexed(), stick.toNonIndexed()]);
    this.umb = new THREE.InstancedMesh(ug, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), capacity);
    this.umb.count = 0; this.umb.frustumCulled = false; parent.add(this.umb);
  }
  add(o) {
    const p = { x: 0, y: 0, z: 0, yaw: 0, pose: 'stand', phase: Math.random() * 8, visible: true, sway: Math.random() * 6, umbrella: Math.random() < 0.65, lean: 0, ...o };
    p.look = p.look || randomLook();
    this.list.push(p); return p;
  }
  remove(p) { const i = this.list.indexOf(p); if (i >= 0) this.list.splice(i, 1); }
  clear() { this.list.length = 0; }
  update(dt, t = performance.now() / 1000) {
    const counts = {}; for (const v of VARIANTS) counts[v] = new Array(FRAMES).fill(0);
    for (const v of VARIANTS) for (const m of this.meshes[v]) m.count = 0;
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), E = new THREE.Euler();
    let u = 0;
    for (const p of this.list) {
      if (!p.visible) continue;
      const v = p.look.variant;
      let f;
      if (p.pose === 'walk') f = ((Math.floor(p.phase) % WALK_FRAMES) + WALK_FRAMES) % WALK_FRAMES;
      else f = p.pose === 'sit' ? SIT : STAND;
      const mesh = this.meshes[v][f]; const i = mesh.count; if (i >= this.capacity) continue;
      const idle = p.pose === 'stand' ? Math.sin(t * 0.8 + p.sway) * 0.03 : 0;
      E.set(p.lean || 0, p.yaw + idle, (p.roll || 0) + idle * 0.3, 'YXZ'); Q.setFromEuler(E);
      const sc = p.look.scale; S.set(sc, sc, sc);
      M.compose(P.set(p.x, p.y, p.z), Q, S); mesh.setMatrixAt(i, M);
      const g = mesh.geometry, L = p.look;
      g.attributes.cSkin.setXYZ(i, L.skin.r, L.skin.g, L.skin.b); g.attributes.cHair.setXYZ(i, L.hair.r, L.hair.g, L.hair.b);
      g.attributes.cTop.setXYZ(i, L.top.r, L.top.g, L.top.b); g.attributes.cBottom.setXYZ(i, L.bottom.r, L.bottom.g, L.bottom.b);
      g.attributes.cShoe.setXYZ(i, L.shoe.r, L.shoe.g, L.shoe.b); g.attributes.cAcc.setXYZ(i, L.acc.r, L.acc.g, L.acc.b);
      mesh.count++;
      if (this.rain && p.umbrella && p.pose !== 'sit' && u < this.capacity) {
        M.compose(P.set(p.x, p.y, p.z), Q, S); this.umb.setMatrixAt(u, M); this.umb.setColorAt(u, L.umbrellaColor); u++;
      }
    }
    for (const v of VARIANTS) for (const m of this.meshes[v]) {
      if (!m.count) continue;
      m.instanceMatrix.needsUpdate = true;
      for (const c of COLS) m.geometry.attributes[c].needsUpdate = true;
    }
    this.umb.count = u; this.umb.instanceMatrix.needsUpdate = true; if (this.umb.instanceColor) this.umb.instanceColor.needsUpdate = true;
  }
}
// walking speed (m/s) -> frames per second of the 8-frame cycle (stride ~1.4 m per cycle)
export const WALK_RATE = WALK_FRAMES / 1.4;
