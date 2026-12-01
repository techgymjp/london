// Builds the 3D city for a stage from the road network.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as TX from './textures.js';
import { FILLET, FLARE } from './network.js';

const UP = new THREE.Vector3(0, 1, 0);

// ---------- geometry helpers ----------
function fixUp(geo) { // ensure non-indexed triangles face according to stored normals (flip winding where needed)
  const p = geo.attributes.position.array, n = geo.attributes.normal.array, uv = geo.attributes.uv?.array;
  for (let i = 0; i < p.length; i += 9) {
    const ax = p[i], ay = p[i + 1], az = p[i + 2];
    const ux = p[i + 3] - ax, uy = p[i + 4] - ay, uz = p[i + 5] - az, vx = p[i + 6] - ax, vy = p[i + 7] - ay, vz = p[i + 8] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * n[i] + cy * n[i + 1] + cz * n[i + 2] < 0) {
      for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; const s = n[i + 3 + k]; n[i + 3 + k] = n[i + 6 + k]; n[i + 6 + k] = s; }
      if (uv) { const j = (i / 9) * 6; for (let k = 0; k < 2; k++) { const t = uv[j + 2 + k]; uv[j + 2 + k] = uv[j + 4 + k]; uv[j + 4 + k] = t; } }
    }
  }
  return geo;
}
function geoFrom(pos, nrm, uv) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return fixUp(g);
}
// ground quad: corners [{x,z,u,v}] x4 in order around, at height y
function quad(c, y) {
  const pos = [], nrm = [], uv = [];
  for (const i of [0, 1, 2, 0, 2, 3]) { pos.push(c[i].x, y, c[i].z); nrm.push(0, 1, 0); uv.push(c[i].u, c[i].v); }
  return geoFrom(pos, nrm, uv);
}
// extrude a polygon [{x,z}] from y0 to y1 (top + sides)
function extrude(poly, y0, y1, uvScale = 0.5) {
  const pos = [], nrm = [], uv = [];
  const pts2 = poly.map(p => new THREE.Vector2(p.x, p.z));
  const tris = THREE.ShapeUtils.triangulateShape(pts2, []);
  for (const t of tris) for (const i of t) { pos.push(poly[i].x, y1, poly[i].z); nrm.push(0, 1, 0); uv.push(poly[i].x * uvScale, poly[i].z * uvScale); }
  let area = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; area += a.x * b.z - b.x * a.z; }
  const sgn = area > 0 ? 1 : -1;
  let acc = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz); if (L < 1e-4) continue;
    // outward normal in x-z: for positive (math CCW) area, outward = (dz, -dx) when z treated as y
    const nx = sgn * dz / L, nz = -sgn * dx / L;
    const v = [[a.x, y0, a.z, acc], [b.x, y0, b.z, acc + L], [b.x, y1, b.z, acc + L], [a.x, y1, a.z, acc]];
    for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(v[k][0], v[k][1], v[k][2]); nrm.push(nx, 0, nz); uv.push(v[k][3] * uvScale, v[k][1] * 2); }
    acc += L;
  }
  return geoFrom(pos, nrm, uv);
}
function arc(cx, cz, r, a0, a1, n = 8) { const out = []; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n; out.push({ x: cx + Math.cos(a) * r, z: cz + Math.sin(a) * r }); } return out; }
// box with per-face texture tiling; tile in metres; top faces sample a fixed texel
function box(cx, cy, cz, sx, sy, sz, tileW = 1, tileH = 1, uOff = 0) {
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k; let u = uv.getX(i), v = uv.getY(i);
    if (f === 0 || f === 1) { u = u * sz / tileW + uOff; v = v * sy / tileH; }
    else if (f === 4 || f === 5) { u = u * sx / tileW + uOff; v = v * sy / tileH; }
    else { u = 0.015; v = 0.985; }
    uv.setXY(i, u, v);
  }
  g.translate(cx, cy, cz);
  return g.toNonIndexed();
}

class Acc { // geometry accumulator keyed by material
  constructor() { this.m = new Map(); }
  add(key, g) { if (!this.m.has(key)) this.m.set(key, []); this.m.get(key).push(g); }
  build(group, mats) {
    for (const [k, list] of this.m) {
      const g = mergeGeometries(list, false); if (!g) { console.warn('merge failed', k); continue; }
      const mesh = new THREE.Mesh(g, mats[k] || mats.default); mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      mesh.name = k; group.add(mesh);
    }
  }
}

function makeMats(rain) {
  const L = (o) => new THREE.MeshLambertMaterial(o);
  const tex = (t, rx = 1, ry = 1) => { const c = t.clone(); c.needsUpdate = true; c.repeat.set(rx, ry); return c; };
  const m = {
    default: L({ color: 0x888888 }),
    road: L({ map: TX.roadTexture('normal') }), roadRed: L({ map: TX.roadTexture('red') }), roadBridge: L({ map: TX.roadTexture('bridge') }),
    asphalt: L({ map: tex(TX.asphaltTexture(), 1, 1) }), redAsphalt: L({ color: 0x8c3b32 }),
    paving: L({ map: TX.pavingTexture() }), grass: L({ map: TX.grassTexture() }), gravel: L({ map: TX.gravelTexture() }),
    stone: L({ map: TX.stoneTexture('#b8ae96') }), trim: L({ map: TX.stoneTexture('#d8d0bd', 'trim') }), roof: L({ map: TX.roofTexture() }),
    shop: L({ map: TX.shopTexture() }), white: L({ color: 0xeeeeea, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), yellow: L({ color: 0xe2b42c, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }), black: L({ color: 0x1c1d1e }),
    darkGreen: L({ color: 0x1f2d26 }), ground: L({ color: 0x6b6d66 }), water: L({ map: TX.waterTexture(), color: rain ? 0x8a9496 : 0xb8c4c4 }),
    glass: new THREE.MeshPhongMaterial({ color: 0x9fb4bf, transparent: true, opacity: 0.35, shininess: 80 }),
    red: L({ color: 0xc8102e }), lamp: new THREE.MeshBasicMaterial({ color: 0xfff1c8 }), metal: L({ color: 0x6d7378 }),
    railing: L({ color: 0x141515 }), sign: L({ color: 0xffffff }),
  };
  for (const k of TX.FACADE_KINDS) m['f-' + k] = L({ map: TX.facadeTexture(k) });
  m['g-shop'] = m.shop; for (const k of ['stucco', 'portland', 'office']) m['g-' + k] = L({ map: TX.groundTexture(k) });
  m.slate = L({ map: TX.slateTexture() }); m.dormer = L({ map: TX.dormerTexture() }); m.pot = L({ color: 0xa0583a });
  m.rail = L({ map: TX.canvasTex('railing', 64, 128, (g) => { g.clearRect(0, 0, 64, 128); g.fillStyle = '#121212'; for (let x = 4; x < 64; x += 11) { g.fillRect(x, 12, 3, 116); g.fillStyle = '#b8932e'; g.beginPath(); g.moveTo(x - 2, 14); g.lineTo(x + 1.5, 2); g.lineTo(x + 5, 14); g.fill(); g.fillStyle = '#121212'; } g.fillRect(0, 18, 64, 4); g.fillRect(0, 116, 64, 4); }), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  m.guard = L({ map: TX.canvasTex('guardrail', 128, 64, (g) => { g.clearRect(0, 0, 128, 64); g.fillStyle = '#b9bdc0'; g.fillRect(0, 2, 128, 5); g.fillRect(0, 56, 128, 5); g.fillRect(0, 2, 5, 62); g.fillRect(123, 2, 5, 62); for (let x = 12; x < 120; x += 9) g.fillRect(x, 6, 3, 52); }), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide });
  m.busLane = L({ color: 0xb8463c, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  m.asphalt.map.repeat.set(0.25, 0.25);
  return m;
}


const STYLES = {
  georgian: { kinds: ['stock', 'stock', 'brick'], floors: [3, 4], ground: ['stucco', 'stucco', 'shop'], roof: 'chimneys', mansard: 0.25, uniform: true },
  stucco: { kinds: ['stucco'], floors: [4, 4], ground: ['stucco'], roof: 'chimneys', mansard: 0.35, uniform: true },
  whitehall: { kinds: ['portland', 'portland', 'stone'], floors: [4, 5], ground: ['portland'], roof: 'mansard', mansard: 0.85, uniform: true, balustrade: true },
  piccadilly: { kinds: ['portland', 'regent', 'stone', 'redbrick'], floors: [4, 5], ground: ['shop', 'shop', 'portland'], roof: 'mansard', mansard: 0.7, uniform: false },
  regent: { kinds: ['regent'], floors: [4, 4], ground: ['shop'], roof: 'mansard', mansard: 1, uniform: true, balustrade: true },
  victorian: { kinds: ['redbrick', 'redbrick', 'brick', 'stock'], floors: [4, 5], ground: ['shop'], roof: 'mansard', mansard: 0.6, uniform: false },
  oxford: { kinds: ['portland', 'redbrick', 'cityStone', 'regent'], floors: [4, 6], ground: ['shop'], roof: 'mansard', mansard: 0.5, uniform: false },
  warehouse: { kinds: ['stock', 'brick'], floors: [5, 6], ground: ['shop', 'stucco'], roof: 'flat', mansard: 0, uniform: false },
  city: { kinds: ['cityStone', 'glass', 'portland', 'stone', 'glass'], floors: [6, 12], ground: ['office'], roof: 'flat', mansard: 0.15, uniform: false },
  highstreet: { kinds: ['stock', 'brick', 'redbrick', 'stucco', 'portland', 'stone'], floors: [3, 5], ground: ['shop'], roof: 'chimneys', mansard: 0.4, uniform: false },
};

export async function buildCity(net, stage, opts = {}) {
  const R = TX.rand(stage.no * 7919 + 13);
  const group = new THREE.Group();
  const mats = makeMats(opts.rain);
  const A = new Acc();
  const trees = [], lamps = [], props = [], stopsOut = [], parked = [], beacons = [], updaters = [], flags = [];
  const lightHeads = []; // {node, axis, r, a, g}
  const obstacles = net.obstacles;
  const river = stage.river;

  let _blt, _lr;
  const busLaneTextMat = () => _blt || (_blt = new THREE.MeshLambertMaterial({ map: TX.textTexture(['LANE', 'BUS'], { w: 128, h: 320, bg: 'rgba(0,0,0,0)', fg: '#f2f2f2', font: 'bold 76px Arial', key: 'buslanetext' }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
  const lookRightMat = () => _lr || (_lr = new THREE.MeshLambertMaterial({ map: TX.textTexture('LOOK RIGHT  →', { w: 512, h: 96, bg: 'rgba(0,0,0,0)', fg: '#f2f2f2', font: 'bold 64px Arial', key: 'lookright' }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
  // LOOK RIGHT painted at the kerb: p = kerb point, ux/uz = direction from kerb into the road
  function lookRight(p, ux, uz) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.5), lookRightMat());
    m.rotation.x = -Math.PI / 2; m.rotation.z = Math.atan2(-ux, -uz); m.position.set(p.x + ux * 0.6, 0.014, p.z + uz * 0.6); group.add(m);
  }
  const bollards = [], signs = [], keepLefts = [];
  // ---- exclusions (landmarks / blocks) ----
  const ex = [];
  for (const l of stage.landmarks || []) if (l.ex) ex.push(l.ex);
  for (const b of stage.blocks || []) ex.push([b.x - b.w / 2 - 2, b.z - b.d / 2 - 2, b.x + b.w / 2 + 2, b.z + b.d / 2 + 2]);
  const inRiver = (x, z, m = 0) => river && ((river.axis === 'x' ? x : z) > river.from - m) && ((river.axis === 'x' ? x : z) < river.to + m);
  const inEx = (x, z) => ex.some(r => x > r[0] && x < r[2] && z > r[1] && z < r[3]);
  const freeLand = (x, z) => !inEx(x, z) && !inRiver(x, z, 14) && net.classify(x, z) === 2;
  const footprintFree = (cx, cz, sx, sz) => {
    for (const [u, v] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]]) if (!freeLand(cx + u * sx / 2, cz + v * sz / 2)) return false;
    return true;
  };

  // ---- ground + river ----
  const BIG = 4000;
  const groundRects = [];
  if (river) {
    if (river.axis === 'x') { groundRects.push([-BIG, -BIG, river.from, BIG], [river.to, -BIG, BIG, BIG]); }
    else { groundRects.push([-BIG, -BIG, BIG, river.from], [-BIG, river.to, BIG, BIG]); }
  } else groundRects.push([-BIG, -BIG, BIG, BIG]);
  for (const [x0, z0, x1, z1] of groundRects) A.add('ground', quad([{ x: x0, z: z0, u: 0, v: 0 }, { x: x1, z: z0, u: 1, v: 0 }, { x: x1, z: z1, u: 1, v: 1 }, { x: x0, z: z1, u: 0, v: 1 }], -0.03));
  let waterMesh = null;
  if (river) {
    const WL = -6;
    const [x0, z0, x1, z1] = river.axis === 'x' ? [river.from, -BIG, river.to, BIG] : [-BIG, river.from, BIG, river.to];
    const wg = quad([{ x: x0, z: z0, u: x0 / 30, v: z0 / 30 }, { x: x1, z: z0, u: x1 / 30, v: z0 / 30 }, { x: x1, z: z1, u: x1 / 30, v: z1 / 30 }, { x: x0, z: z1, u: x0 / 30, v: z1 / 30 }], WL);
    waterMesh = new THREE.Mesh(wg, mats.water); group.add(waterMesh);
    // embankment walls + parapets
    for (const c of [river.from, river.to]) {
      const wallT = 1.2;
      if (river.axis === 'x') { A.add('stone', box(c, WL / 2 - 0.5, 0, wallT, -WL + 1, BIG * 2, 4, 4)); A.add('trim', box(c + (c === river.from ? -0.4 : 0.4), 0.55, 0, 0.6, 1.1, BIG * 2, 2, 1)); }
      else { A.add('stone', box(0, WL / 2 - 0.5, c, BIG * 2, -WL + 1, wallT, 4, 4)); A.add('trim', box(0, 0.55, c + (c === river.from ? -0.4 : 0.4), BIG * 2, 1.1, 0.6, 2, 1)); }
    }
    // a couple of river boats
    for (let i = 0; i < 3; i++) {
      const boat = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(6, 1.6, 26), new THREE.MeshLambertMaterial({ color: i % 2 ? 0xf2f2ee : 0x2a3e5c }));
      const cabin = new THREE.Mesh(new THREE.BoxGeometry(5, 2.2, 16), new THREE.MeshLambertMaterial({ color: 0xdedad0 }));
      cabin.position.y = 1.8; boat.add(hull, cabin);
      const along = river.axis === 'x' ? 'z' : 'x';
      const lane = (river.from + river.to) / 2 + (i - 1) * 50;
      let s = -900 + i * 600; const dir = i % 2 ? 1 : -1;
      if (along === 'x') boat.rotation.y = Math.PI / 2;
      boat.position.y = WL + 0.6;
      const upd = (dt) => { s += dir * dt * 4; if (s > 1500) s = -1500; if (s < -1500) s = 1500; if (along === 'z') boat.position.set(lane, WL + 0.6, s + 400); else boat.position.set(s + 600, WL + 0.6, lane); };
      upd(0); updaters.push(upd); group.add(boat);
    }
  }

  // ---- edges ----
  for (const e of net.edges) {
    const t0 = e.a.N, t1 = e.len - e.b.N;
    if (t1 <= t0) continue;
    const W = (t, lat) => net.toWorld(e, t, lat);
    const c = (t, lat, u, v) => ({ ...W(t, lat), u, v });
    const roadKey = e.o.red ? 'roadRed' : 'road';
    // split road texture over river to bridge texture? keep yellow lines off bridge
    const segs = [[t0, t1]];
    let bt0 = null, bt1 = null;
    if (river) {
      const along = river.axis === 'x' ? e.dx : e.dz;
      if (Math.abs(along) > 0.5) {
        const base = river.axis === 'x' ? e.a.x : e.a.z;
        let ta = (river.from - base) / along, tb = (river.to - base) / along; if (ta > tb) [ta, tb] = [tb, ta];
        bt0 = Math.max(t0, ta); bt1 = Math.min(t1, tb); if (bt1 <= bt0) { bt0 = bt1 = null; }
      }
    }
    const roadPiece = (a, b, key) => A.add(key, quad([c(a, e.hw, 0, a / 12), c(a, -e.hw, 1, a / 12), c(b, -e.hw, 1, b / 12), c(b, e.hw, 0, b / 12)], 0));
    if (bt0 !== null) { if (bt0 > t0) roadPiece(t0, bt0, roadKey); roadPiece(bt0, bt1, e.o.red ? 'roadRed' : 'roadBridge'); if (t1 > bt1) roadPiece(bt1, t1, roadKey); }
    else roadPiece(t0, t1, roadKey);
    // pavements
    for (const s of [1, -1]) {
      const l0 = s * e.hw, l1 = s * (e.hw + e.ws);
      A.add('paving', extrude([W(t0, l0), W(t1, l0), W(t1, l1), W(t0, l1)], 0, 0.15));
    }
    // bridge structure
    if (bt0 !== null) {
      const full = e.hw + e.ws;
      const mid = (bt0 + bt1) / 2, Lb = bt1 - bt0 + 10;
      const pm = W(mid, 0);
      const alongX = Math.abs(e.dx) > 0.5;
      A.add('stone', box(pm.x, -1.3, pm.z, alongX ? Lb : full * 2 + 1, 2.4, alongX ? full * 2 + 1 : Lb, 4, 4));
      if (!e.o.towerBridge) {
        if (!mats['parapet-' + e.id]) mats['parapet-' + e.id] = new THREE.MeshLambertMaterial({ color: new THREE.Color(e.o.parapet || '#8f8a7c') });
        for (const s of [1, -1]) { const p = W(mid, s * (full + 0.25)); A.add('parapet-' + e.id, box(p.x, 0.6, p.z, alongX ? Lb : 0.5, 1.2, alongX ? 0.5 : Lb, 2, 1)); }
        for (let t = bt0 + 30; t < bt1 - 10; t += 55) { const p = W(t, 0); A.add('stone', box(p.x, -8, p.z, alongX ? 7 : full * 2 + 4, 12, alongX ? full * 2 + 4 : 7, 4, 4)); }
      }
    }
    // markings: zebra crossings
    for (const zt of e.o.zebra || []) addZebra(e, zt);
    // flags
    if (e.o.flags) for (let t = t0 + 20; t < t1 - 20; t += 28) for (const s of [1, -1]) flags.push(W(t, s * (e.hw + 0.9)));
    // parks
    for (const [side, s] of [['left', 1], ['right', -1]]) {
      const kind = e.o[side] || 'buildings';
      if (kind === 'park') addPark(e, s, t0, t1);
      else if (kind === 'buildings') addBuildings(e, s, t0, t1);
    }
    // trees along kerbs
    const treeLine = e.o.trees ?? (e.o.left === 'park' || e.o.right === 'park' || R() < 0.45);
    if (treeLine) for (const s of [1, -1]) {
      for (let t = t0 + 10 + R() * 6; t < t1 - 10; t += 16 + R() * 10) {
        const p = W(t, s * (e.hw + 1.25));
        if (inRiver(p.x, p.z, 2) || nearStop(e, t, s) || nearZebra(e, t)) continue;
        trees.push({ x: p.x, z: p.z, s: 0.9 + R() * 0.35, edge: e });
      }
    }
    // street lamps
    let side = 1;
    for (let t = t0 + 12; t < t1 - 6; t += 30) {
      const p = W(t, side * (e.hw + 0.45)); side = -side;
      if (nearZebra(e, t)) continue;
      lamps.push({ x: p.x, z: p.z, bridge: inRiver(p.x, p.z) });
    }
    // red bus lanes (kerb-side lane, both directions)
    if (e.o.busLane) for (const sd of [1, -1]) {
      const ta = t0 + 25, tb = t1 - 30; if (tb - ta < 30) break;
      const l0 = sd * (e.hw - 0.35), l1 = sd * (e.hw - 3.2);
      const segs2 = []; let a0 = ta;
      for (const zt of e.o.zebra || []) { if (zt > ta && zt < tb) { segs2.push([a0, zt - 14]); a0 = zt + 14; } }
      segs2.push([a0, tb]);
      for (const [a, b] of segs2) {
        if (b - a < 5) continue;
        const pa = W(a, l0), pb = W(b, l0), pc = W(b, l1), pd = W(a, l1);
        if (inRiver(pa.x, pa.z, 2) || inRiver(pb.x, pb.z, 2)) continue;
        A.add('busLane', quad([pa, pb, pc, pd].map(q => ({ ...q, u: q.x / 4, v: q.z / 4 })), 0.006));
        const w0 = W(a, sd * (e.hw - 3.25)), w1 = W(b, sd * (e.hw - 3.25)), w2 = W(b, sd * (e.hw - 3.45)), w3 = W(a, sd * (e.hw - 3.45));
        A.add('white', quad([w0, w1, w2, w3].map(q => ({ ...q, u: 0, v: 0 })), 0.011));
        const tdx = sd > 0 ? e.dx : -e.dx, tdz = sd > 0 ? e.dz : -e.dz;
        for (let t = a + 12; t < b - 8; t += 70) {
          const tt = sd > 0 ? t : t; const pp = W(tt, sd * (e.hw - 1.8));
          const lt = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 5.5), busLaneTextMat()); lt.rotation.x = -Math.PI / 2; lt.rotation.z = Math.atan2(-tdx, -tdz);
          lt.position.set(pp.x, 0.013, pp.z); group.add(lt);
        }
      }
    }
    // phone boxes / pillar boxes
    if (!(e.o.left === 'park' && e.o.right === 'park')) for (let t = t0 + 40; t < t1 - 30; t += 70 + R() * 80) {
      const s = R() < 0.5 ? 1 : -1; const p = W(t, s * (e.hw + e.ws - 0.9));
      if (inRiver(p.x, p.z, 4) || nearStop(e, t, s)) continue;
      props.push({ kind: R() < 0.55 ? 'phone' : 'pillar', x: p.x, z: p.z, rot: Math.atan2(e.dx * s, e.dz * s) });
    }
    // parked cars
    if (e.o.parked) for (const s of [1, -1]) {
      for (let t = t0 + 18; t < t1 - 18; t += 7 + R() * 9) {
        if (R() < 0.35 || nearStop(e, t, s, 48) || nearZebra(e, t, 22)) continue;
        const p = W(t, s * (e.hw - 1.0));
        if (inRiver(p.x, p.z, 3)) continue;
        parked.push({ x: p.x, z: p.z, dx: s > 0 ? e.dx : -e.dx, dz: s > 0 ? e.dz : -e.dz, edge: e });
      }
    }
  }
  function nearStop(e, t, s, d = 26) {
    for (const st of stage.stops) {
      const se = net.edgeBetween(st.edge[0], st.edge[1]); if (se !== e) continue;
      const fwd = se.a.id === st.edge[0]; const ts = fwd ? st.t : se.len - st.t;
      if (s !== undefined && (fwd ? 1 : -1) !== s) continue;
      if (Math.abs(ts - t) < d) return true;
    }
    return false;
  }
  function nearZebra(e, t, d = 14) { return (e.o.zebra || []).some(z => Math.abs(z - t) < d); }

  function addZebra(e, zt) {
    const W = (t, lat) => net.toWorld(e, t, lat);
    for (let lat = -e.hw + 0.3; lat < e.hw - 0.3; lat += 1.0) {
      A.add('white', quad([{ ...W(zt - 1.5, lat), u: 0, v: 0 }, { ...W(zt - 1.5, lat + 0.5), u: 0, v: 0 }, { ...W(zt + 1.5, lat + 0.5), u: 0, v: 0 }, { ...W(zt + 1.5, lat), u: 0, v: 0 }], 0.012));
    }
    // zig-zag lines (kerb side and centre) 12 m each side
    for (const dir of [-1, 1]) for (const lat of [e.hw - 0.3, 0.12, -e.hw + 0.3]) {
      for (let k = 0; k < 8; k++) {
        const ta = zt + dir * (3 + k * 1.5), tb = zt + dir * (3 + (k + 1) * 1.5);
        const la = lat + (k % 2 ? 0.25 : -0.25), lb = lat + (k % 2 ? -0.25 : 0.25);
        const p0 = W(ta, la), p1 = W(tb, lb);
        const nx = (p1.z - p0.z), nz = -(p1.x - p0.x), nl = Math.hypot(nx, nz) || 1, wdt = 0.07;
        A.add('white', quad([{ x: p0.x + nx / nl * wdt, z: p0.z + nz / nl * wdt, u: 0, v: 0 }, { x: p1.x + nx / nl * wdt, z: p1.z + nz / nl * wdt, u: 0, v: 0 }, { x: p1.x - nx / nl * wdt, z: p1.z - nz / nl * wdt, u: 0, v: 0 }, { x: p0.x - nx / nl * wdt, z: p0.z - nz / nl * wdt, u: 0, v: 0 }], 0.013));
      }
    }
    for (const s of [1, -1]) { const p = W(zt - 2, s * (e.hw + 0.4)); beacons.push(p); }
    for (const s of [1, -1]) { const p = W(zt + (s > 0 ? -2.6 : 2.6), s * e.hw); lookRight(p, -s * e.dz, s * e.dx); }
  }

  // vertical textured quad between two ground points (railings, guard rails)
  function fence(key, p0, p1, y0, h, tile = 1.2) {
    const L = Math.hypot(p1.x - p0.x, p1.z - p0.z); if (L < 0.1) return;
    const nx = (p1.z - p0.z) / L, nz = -(p1.x - p0.x) / L, u = L / tile;
    const pos = [p0.x, y0, p0.z, p1.x, y0, p1.z, p1.x, y0 + h, p1.z, p0.x, y0, p0.z, p1.x, y0 + h, p1.z, p0.x, y0 + h, p0.z];
    const uv = [0, 0, u, 0, u, 1, 0, 0, u, 1, 0, 1];
    A.add(key, geoFrom(pos, [nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz, nx, 0, nz], uv));
  }
  function addPark(e, s, t0, t1) {
    const W = (t, lat) => net.toWorld(e, t, lat);
    const l0 = s * (e.hw + e.ws), l1 = s * (e.hw + e.ws + 140);
    const ps = [W(t0, l0), W(t1, l0), W(t1, l1), W(t0, l1)].map(p => ({ ...p, u: p.x / 6, v: p.z / 6 }));
    const mid = W((t0 + t1) / 2, (l0 + l1) / 2);
    if (!inRiver(mid.x, mid.z)) A.add('grass', quad(ps, 0.02));
    // black park railings with gilded tips
    let segStart = null;
    for (let t = t0 + 2; t <= t1 - 2; t += 4) {
      const p = W(t, s * (e.hw + e.ws - 0.15));
      const ok = !inRiver(p.x, p.z, 2) && !inEx(p.x, p.z);
      if (ok && !segStart) segStart = p;
      if ((!ok || t + 4 > t1 - 2) && segStart) { fence('rail', segStart, p, 0.15, 1.25); segStart = null; }
    }
    for (let t = t0 + 8; t < t1 - 8; t += 12 + R() * 14) {
      for (const lat of [e.hw + e.ws + 6 + R() * 6, e.hw + e.ws + 22 + R() * 20, e.hw + e.ws + 45 + R() * 40]) {
        const p = W(t + R() * 6, s * lat);
        if (inRiver(p.x, p.z, 6) || inEx(p.x, p.z) || net.classify(p.x, p.z) !== 2) continue;
        trees.push({ x: p.x, z: p.z, s: 1 + R() * 0.5, park: true });
      }
    }
  }

  // ---- London building styles ----
  function pick(a) { return a[(R() * a.length) | 0]; }
  function upperH(f) { return Math.floor(f / 2) * 6.4 + (f % 2) * 3.6; }
  function styleOf(e) { return STYLES[e.o.style] || STYLES.highstreet; }
  function facadeFor(e) { return pick(styleOf(e).kinds); }

  // mansard / pitched roof: frustum with slate texture
  function addRoof(cx, y, cz, sx, sz, h, topK) {
    const g = new THREE.CylinderGeometry(0.7071 * topK, 0.7071, 1, 4, 1);
    g.rotateY(Math.PI / 4); g.scale(sx, h, sz); g.translate(cx, y + h / 2, cz);
    const ng = g.toNonIndexed(); const uv = ng.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (sx + sz) / 2, uv.getY(i) * h / 2);
    A.add('slate', ng);
  }
  // front = unit vector from the building towards the street; along = unit vector along the street
  function addBuilding(cx, cz, sx, sz, floors, kind, ground, o = {}) {
    if (ground === true) ground = 'shop';
    const base = ground ? 4.2 : 0;
    const H = base + upperH(floors);
    const uo = ((R() * 4) | 0) * 0.25;
    if (ground) A.add('g-' + ground, box(cx, 2.1, cz, sx, 4.2, sz, 24, 4.2, ((R() * 4) | 0) * 0.25));
    A.add('f-' + kind, box(cx, (base + H) / 2, cz, sx, H - base, sz, 12, 6.4, uo));
    const front = o.front, along = front ? { x: -front.z, z: front.x } : null;
    const wAlong = front ? (Math.abs(front.x) > 0.5 ? sz : sx) : 0, dDepth = front ? (Math.abs(front.x) > 0.5 ? sx : sz) : 0;
    if (kind === 'glass' || kind === 'cityStone') {
      A.add('trim', box(cx, H + 0.4, cz, sx + 0.2, 0.8, sz + 0.2, 2, 1));
      if (R() < 0.5) A.add('f-' + kind, box(cx, H + 3.2, cz, sx * 0.72, 6.4, sz * 0.72, 12, 6.4));
      return H;
    }
    // cornice
    A.add('trim', box(cx, H + 0.25, cz, sx + 0.7, 0.5, sz + 0.7, 2, 1));
    const st = o.style || STYLES.highstreet;
    if (st.balustrade) A.add('trim', box(cx, H + 0.95, cz, sx - 0.2, 0.9, sz - 0.2, 2, 1));
    const roofType = R() < st.mansard ? 'mansard' : st.roof;
    if (roofType === 'mansard') {
      const rh = 3.2;
      addRoof(cx, H + (st.balustrade ? 0.5 : 0.5), cz, sx - 0.6, sz - 0.6, rh, 0.55);
      if (front && wAlong > 4) { // dormers on the street side
        const n = Math.max(1, Math.floor(wAlong / 3.2));
        const d0 = (dDepth - 0.6) / 2 * (1 - 0.45 * 0.45) - 0.35;
        for (let i = 0; i < n; i++) {
          const off = (i - (n - 1) / 2) * (wAlong / n);
          const px = cx + front.x * d0 + along.x * off, pz = cz + front.z * d0 + along.z * off;
          A.add('slate', box(px, H + 0.5 + rh * 0.45 + 0.75, pz, Math.abs(front.x) > 0.5 ? 1.3 : 1.25, 1.5, Math.abs(front.x) > 0.5 ? 1.25 : 1.3, 2, 2));
          const wx = px + front.x * 0.64, wz = pz + front.z * 0.64;
          A.add('dormer', box(wx, H + 0.5 + rh * 0.45 + 0.8, wz, Math.abs(front.x) > 0.5 ? 0.04 : 0.95, 1.05, Math.abs(front.x) > 0.5 ? 0.95 : 0.04, 1, 1));
        }
      }
    } else if (roofType === 'chimneys') {
      addRoof(cx, H + 0.5, cz, sx - 0.8, sz - 0.8, 1.8, 0.12);
    }
    // chimney stacks with pots on the party walls
    if ((roofType === 'chimneys' || (roofType === 'mansard' && R() < 0.6)) && front) {
      for (const e2 of [-1, 1]) {
        const off = e2 * (wAlong / 2 - 0.5);
        const px = cx + along.x * off, pz = cz + along.z * off;
        const cw = Math.min(3.5, dDepth * 0.35);
        const ch = roofType === 'mansard' ? 4.6 : 3.2;
        A.add(kind === 'stucco' || kind === 'portland' || kind === 'regent' ? 'trim' : 'f-' + kind, box(px, H + 0.5, pz, Math.abs(along.x) > 0.5 ? 0.9 : cw, ch, Math.abs(along.x) > 0.5 ? cw : 0.9, 12, 6.4));
        const np = 3 + ((R() * 3) | 0);
        for (let k = 0; k < np; k++) {
          const po = (k - (np - 1) / 2) * (cw / np);
          const pot = new THREE.CylinderGeometry(0.13, 0.16, 0.6, 6); pot.translate(px + (Math.abs(along.x) > 0.5 ? 0 : po), H + 0.5 + ch + 0.3, pz + (Math.abs(along.x) > 0.5 ? po : 0));
          A.add('pot', pot.toNonIndexed());
        }
      }
    }
    return H;
  }
  function addBuildings(e, s, t0, t1) {
    const alongX = Math.abs(e.dx) > 0.5;
    const W = (t, lat) => net.toWorld(e, t, lat);
    const st = styleOf(e);
    const frontLat = e.hw + e.ws + 0.3;
    const lx = e.dz, lz = -e.dx;
    const front = { x: -s * lx, z: -s * lz }; // towards the street
    const baseFloors = st.floors[0] + ((R() * (st.floors[1] - st.floors[0] + 1)) | 0);
    const kindBase = pick(st.kinds);
    let t = t0 + 1;
    while (t < t1 - 6) {
      const w = Math.min(t1 - t - 1, st.uniform ? 6 + R() * 8 : 7 + R() * 13);
      if (w < 5) break;
      const d = 14 + R() * 8;
      const p = W(t + w / 2, s * (frontLat + d / 2));
      const sx = alongX ? w : d, sz = alongX ? d : w;
      if (!footprintFree(p.x, p.z, sx - 0.6, sz - 0.6)) { t += 4; continue; }
      const kind = st.uniform ? (R() < 0.85 ? kindBase : pick(st.kinds)) : pick(st.kinds);
      let floors = st.uniform ? baseFloors : st.floors[0] + ((R() * (st.floors[1] - st.floors[0] + 1)) | 0);
      const ground = pick(st.ground);
      addBuilding(p.x, p.z, sx, sz, floors, kind, ground, { front, style: st });
      // basement-area railings in front of stucco/Georgian houses
      if (ground === 'stucco' && !inRiver(p.x, p.z, 4)) fence('rail', W(t + 0.4, s * (frontLat - 1.0)), W(t + w - 0.4, s * (frontLat - 1.0)), 0.15, 1.05);
      t += w;
    }
    // back row (taller, gives a dense skyline)
    t = t0 + 4;
    while (t < t1 - 12) {
      const w = 18 + R() * 22, d = 20 + R() * 20;
      if (t + w > t1) break;
      const p = W(t + w / 2, s * (frontLat + 24 + d / 2));
      const sx = alongX ? w : d, sz = alongX ? d : w;
      if (footprintFree(p.x, p.z, sx, sz)) {
        const kind = pick(st.kinds);
        const f = (kind === 'glass' || kind === 'cityStone') ? 8 + ((R() * 10) | 0) : st.floors[1] + 1 + ((R() * 2) | 0);
        addBuilding(p.x, p.z, sx, sz, f, kind, false, { front, style: st });
      }
      t += w + 2;
    }
  }

  // ---- nodes ----
  for (const n of net.nodes.values()) {
    const N = n.N;
    if (n.type === 'e') {
      // terminate the street with a building across the end
      const arm = n.arms[0]; if (!arm) continue;
      const e = arm.edge; const ax = arm.dx, az = arm.dz; // pointing from node into the edge
      const w = 2 * (e.hw + e.ws) + 16, d = 16;
      const cx = n.x - ax * (d / 2 + 0.5), cz = n.z - az * (d / 2 + 0.5);
      if (!inRiver(cx, cz, 10) && !inEx(cx, cz)) addBuilding(cx, cz, Math.abs(ax) > 0.5 ? d : w, Math.abs(ax) > 0.5 ? w : d, styleOf(e).floors[1], facadeFor(e), pick(styleOf(e).ground), { front: { x: ax, z: az }, style: styleOf(e) });
      continue;
    }
    A.add('asphalt', quad([{ x: n.x - N, z: n.z - N, u: (n.x - N), v: (n.z - N) }, { x: n.x + N, z: n.z - N, u: n.x + N, v: n.z - N }, { x: n.x + N, z: n.z + N, u: n.x + N, v: n.z + N }, { x: n.x - N, z: n.z + N, u: n.x - N, v: n.z + N }], 0.0));
    for (const q of net.quadrants(n)) {
      const toW = (u, v) => ({ x: n.x + u * q.e1x + v * q.e2x, z: n.z + u * q.e1z + v * q.e2z });
      let chain = [];
      if (n.type === 'j') {
        const hc = n.hwCore;
        if (q.A && q.B) {
          const hA = q.A.hw, hB = q.B.hw, cu = hB + FILLET, cv = hA + FILLET;
          chain.push([N, hA], [cu, hA]);
          for (const p of arc(cu, cv, FILLET, -Math.PI / 2, -Math.PI, 8)) chain.push([p.x, p.z]);
          chain.push([hB, N]);
        } else if (q.A) chain.push([N, q.A.hw], [0, q.A.hw], [0, N]);
        else if (q.B) chain.push([N, 0], [q.B.hw, 0], [q.B.hw, N]);
        else chain.push([N, hc], [hc, hc], [hc, N]);
      } else {
        const Ro = n.Ro;
        if (q.A) { const h = q.A.hw; chain.push([N, h], [Ro + FLARE, h], [Ro, h + FLARE]); const t0 = Math.sqrt(Ro * Ro - (h + FLARE) ** 2); chain.push([t0, h + FLARE]); }
        else chain.push([N, 0], [Ro, 0]);
        const a0 = q.A ? Math.atan2(q.A.hw + FLARE, Math.sqrt(Ro * Ro - (q.A.hw + FLARE) ** 2)) : 0;
        const a1 = q.B ? Math.atan2(Math.sqrt(Ro * Ro - (q.B.hw + FLARE) ** 2), q.B.hw + FLARE) : Math.PI / 2;
        for (const p of arc(0, 0, Ro, a0, a1, 14).slice(1, -1)) chain.push([p.x, p.z]);
        if (q.B) { const h = q.B.hw; const t0 = Math.sqrt(Ro * Ro - (h + FLARE) ** 2); chain.push([h + FLARE, t0], [h + FLARE, Ro], [h, Ro + FLARE], [h, N]); }
        else chain.push([0, Ro], [0, N]);
      }
      chain.push([N, N]);
      const poly = chain.map(([u, v]) => toW(u, v));
      A.add('paving', extrude(poly, 0, 0.15));
      if (n.type === 'j' && q.A && q.B) {
        const cu = q.B.hw + FILLET, cv = q.A.hw + FILLET;
        for (let k = 0; k < 4; k++) { const ang = -Math.PI / 2 - (k + 0.5) / 4 * Math.PI / 2; bollards.push(toW(cu + Math.cos(ang) * (FILLET - 0.45), cv + Math.sin(ang) * (FILLET - 0.45))); }
      }
    }
    // street name plates at the corners (each arm, both sides)
    for (const a of n.arms) {
      const nm = a.edge.o.name; if (!nm || n.type === 'e') continue;
      for (const sd of [1, -1]) {
        const lx2 = a.dz * sd, lz2 = -a.dx * sd; // perpendicular, pointing away from the road centre line
        const d = n.N + 2.5, lat = a.hw + a.edge.ws - 0.6;
        signs.push({ x: n.x + a.dx * d + lx2 * lat, z: n.z + a.dz * d + lz2 * lat, nx: -lx2, nz: -lz2, name: nm, pc: a.edge.o.pc || stage.pc || 'SW1', borough: a.edge.o.borough || stage.borough || 'CITY OF WESTMINSTER' });
      }
    }
    if (n.type === 'r') {
      // island
      const pts = arc(n.x, n.z, n.Ri, 0, Math.PI * 2, 40).slice(0, -1);
      A.add(n.islandKind === 'stone' ? 'paving' : 'grass', extrude(pts, 0, n.islandKind === 'stone' ? 0.2 : 0.3, n.islandKind === 'stone' ? 0.5 : 0.15));
      // give-way dashed lines at entries
      for (const a of n.arms) {
        const lx = -a.dz, lz = a.dx; // left of inbound travel (inbound dir = -a.d) -> left = (-a.dz, a.dx)
        for (let lat = 0.3; lat < a.hw - 0.3; lat += 1.2) {
          const r0 = n.Ro + 0.6, p = { x: n.x + a.dx * r0 + lx * lat, z: n.z + a.dz * r0 + lz * lat };
          A.add('white', quad([{ x: p.x - a.dx * 0.15, z: p.z - a.dz * 0.15, u: 0, v: 0 }, { x: p.x + a.dx * 0.15, z: p.z + a.dz * 0.15, u: 0, v: 0 }, { x: p.x + a.dx * 0.15 + lx * 0.6, z: p.z + a.dz * 0.15 + lz * 0.6, u: 0, v: 0 }, { x: p.x - a.dx * 0.15 + lx * 0.6, z: p.z - a.dz * 0.15 + lz * 0.6, u: 0, v: 0 }], 0.012));
        }
        // small splitter island on the arm centre line
        const sp = { x: n.x + a.dx * (n.Ro + 6.5), z: n.z + a.dz * (n.Ro + 6.5) };
        const hl = 2.5, hwI = 0.45;
        A.add('paving', extrude([{ x: sp.x - a.dz * hwI - a.dx * hl, z: sp.z + a.dx * hwI - a.dz * hl }, { x: sp.x + a.dz * hwI - a.dx * hl, z: sp.z - a.dx * hwI - a.dz * hl }, { x: sp.x + a.dz * hwI + a.dx * hl, z: sp.z - a.dx * hwI + a.dz * hl }, { x: sp.x - a.dz * hwI + a.dx * hl, z: sp.z + a.dx * hwI + a.dz * hl }], 0, 0.15));
        net.obstacles.push({ x: sp.x, z: sp.z, hx: Math.abs(a.dx) > 0.5 ? hl : hwI, hz: Math.abs(a.dx) > 0.5 ? hwI : hl, kind: 'island' });
        keepLefts.push({ x: sp.x + a.dx * (hl - 0.4), z: sp.z + a.dz * (hl - 0.4), face: Math.atan2(a.dx, a.dz) });
      }
      // ring lane dashes (inner edge guide)
      for (let a = 0; a < Math.PI * 2; a += 0.12) {
        const r = n.Ri + 0.8; const p0 = { x: n.x + Math.cos(a) * r, z: n.z + Math.sin(a) * r }, p1 = { x: n.x + Math.cos(a + 0.05) * r, z: n.z + Math.sin(a + 0.05) * r };
        A.add('white', quad([{ x: p0.x, z: p0.z, u: 0, v: 0 }, { x: p1.x, z: p1.z, u: 0, v: 0 }, { x: p1.x * 1 + Math.cos(a) * 0.12, z: p1.z + Math.sin(a) * 0.12, u: 0, v: 0 }, { x: p0.x + Math.cos(a) * 0.12, z: p0.z + Math.sin(a) * 0.12, u: 0, v: 0 }], 0.012));
      }
    }
    if (n.type === 'j') {
      for (const a of n.arms) {
        const lx = -a.dz, lz = a.dx; // left of inbound traffic
        // stop line (left half) at stopDist, and pedestrian crossing studs
        const sd = n.stopDist;
        const S = (t, lat) => ({ x: n.x + a.dx * t + lx * lat, z: n.z + a.dz * t + lz * lat });
        if (n.lights) {
          const p = [S(sd - 0.2, 0.1), S(sd + 0.2, 0.1), S(sd + 0.2, a.hw - 0.1), S(sd - 0.2, a.hw - 0.1)];
          A.add('white', quad(p.map(q => ({ ...q, u: 0, v: 0 })), 0.012));
          for (const tt of [N + 0.6, N + 3.6]) for (let lat = -a.hw + 0.2; lat < a.hw; lat += 0.8) {
            const q = [S(tt - 0.1, lat), S(tt + 0.1, lat), S(tt + 0.1, lat + 0.4), S(tt - 0.1, lat + 0.4)];
            A.add('white', quad(q.map(o => ({ ...o, u: 0, v: 0 })), 0.012));
          }
          // pedestrian guard rails either side of the approach, LOOK RIGHT at the crossing
          for (const sd of [1, -1]) { fence('guard', S(N + 4.4, sd * (a.hw + 0.45)), S(Math.min(N + 16, a.edge.len - 2), sd * (a.hw + 0.45)), 0.15, 1.0, 2.0); lookRight(S(N + 2.1, sd * a.hw), sd > 0 ? -lx : lx, sd > 0 ? -lz : lz); }
          // signal pole on the left of inbound traffic
          const pp = S(sd + 0.6, a.hw + 0.55);
          lightHeads.push({ node: n, axis: Math.abs(a.dx) > 0.5 ? 'x' : 'z', x: pp.x, z: pp.z, face: Math.atan2(a.dx, a.dz) });
          // far-side secondary signal (right of inbound, across the junction) helps visibility
          const fp = { x: n.x - a.dx * (N - 1) - lx * (a.hw + 0.55), z: n.z - a.dz * (N - 1) - lz * (a.hw + 0.55) };
          lightHeads.push({ node: n, axis: Math.abs(a.dx) > 0.5 ? 'x' : 'z', x: fp.x, z: fp.z, face: Math.atan2(a.dx, a.dz), tall: true });
          obstacles.push({ x: pp.x, z: pp.z, hx: 0.2, hz: 0.2, kind: 'pole' });
        } else {
          // give-way double dashed
          for (let lat = 0.3; lat < a.hw - 0.3; lat += 1.2) {
            const q = [S(n.N + 0.3, lat), S(n.N + 0.6, lat), S(n.N + 0.6, lat + 0.6), S(n.N + 0.3, lat + 0.6)];
            A.add('white', quad(q.map(o => ({ ...o, u: 0, v: 0 })), 0.012));
          }
        }
      }
    }
  }

  // ---- generic blocks (e.g. County Hall) ----
  for (const b of stage.blocks || []) {
    addBuilding(b.x, b.z, b.w, b.d, Math.round(b.h / 3.2), b.facade || 'portland', 'portland', { style: STYLES.whitehall });
  }

  // ---- bus stops ----
  for (const [i, st] of stage.stops.entries()) {
    const e = net.edgeBetween(st.edge[0], st.edge[1]);
    const fwd = e.a.id === st.edge[0];
    const from = net.node(st.edge[0]);
    const dx = fwd ? e.dx : -e.dx, dz = fwd ? e.dz : -e.dz, lx = dz, lz = -dx;
    const P = (t, lat) => ({ x: from.x + dx * t + lx * lat, z: from.z + dz * t + lz * lat });
    const pole = P(st.t, e.hw + 0.5);
    // road marking: yellow box + BUS STOP
    for (const [ta, tb, la, lb] of [[st.t - 24, st.t + 4, e.hw - 3.3, e.hw - 3.15], [st.t - 24, st.t - 23.85, e.hw - 3.3, e.hw - 0.1], [st.t + 3.85, st.t + 4, e.hw - 3.3, e.hw - 0.1]]) {
      A.add('yellow', quad([P(ta, la), P(tb, la), P(tb, lb), P(ta, lb)].map(o => ({ ...o, u: 0, v: 0 })), 0.014));
    }
    const lettering = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 7), new THREE.MeshLambertMaterial({ map: TX.textTexture(['STOP', 'BUS'], { w: 128, h: 360, bg: 'rgba(0,0,0,0)', fg: '#e2b42c', font: 'bold 80px Arial', key: 'busstopmark' }), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -8 }));
    lettering.rotation.x = -Math.PI / 2; lettering.rotation.z = Math.atan2(-dx, -dz); // text reads toward approaching driver
    const lp = P(st.t - 12, e.hw - 1.7); lettering.position.set(lp.x, 0.016, lp.z); group.add(lettering);
    // flag pole
    const sg = new THREE.Group(); sg.position.set(pole.x, 0, pole.z); sg.rotation.y = Math.atan2(-dx, -dz);
    const poleM = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.9, 8), mats.black); poleM.position.y = 1.45; sg.add(poleM);
    const flagTex = TX.textTexture(['BUS STOP', st.name.toUpperCase(), stage.routeNo], { w: 256, h: 256, bg: '#ffffff', fg: '#c8102e', font: (k) => k === 0 ? 'bold 40px Arial' : (k === 1 ? 'bold 20px Arial' : 'bold 64px Arial'), key: 'flag-' + stage.id + i });
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.04), [mats.sign, mats.sign, mats.sign, mats.sign, new THREE.MeshLambertMaterial({ map: flagTex }), new THREE.MeshLambertMaterial({ map: flagTex })]);
    flag.position.set(0, 2.5, 0); sg.add(flag);
    group.add(sg);
    obstacles.push({ x: pole.x, z: pole.z, hx: 0.15, hz: 0.15, kind: 'pole' });
    // shelter behind the pole
    const sc = P(st.t - 5, e.hw + e.ws - 1.0);
    const sh = new THREE.Group(); sh.position.set(sc.x, 0, sc.z); sh.rotation.y = Math.atan2(-dz, dx);
    const back = new THREE.Mesh(new THREE.BoxGeometry(5, 2.2, 0.05), mats.glass); back.position.set(0, 1.25, -0.6); sh.add(back);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.12, 1.6), mats.metal); roof.position.set(0, 2.45, 0); sh.add(roof);
    for (const x of [-2.5, 2.5]) { const side = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.2, 1.2), mats.glass); side.position.set(x, 1.25, -0.05); sh.add(side); const post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.4, 0.08), mats.metal); post.position.set(x, 1.2, -0.6); sh.add(post); }
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2, 0.08, 0.35), mats.metal); bench.position.set(0.8, 0.55, -0.4); sh.add(bench);
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.4, 0.06), new THREE.MeshLambertMaterial({ map: TX.textTexture(['Buses from', 'this stop', stage.routeNo, '↓'], { w: 128, h: 180, bg: '#20325c', fg: '#fff', font: 'bold 20px Arial', key: 'board' }) })); board.position.set(-2.5, 1.4, 0.0); board.rotation.y = Math.PI / 2; sh.add(board);
    group.add(sh);
    stopsOut.push({ ...st, index: i, edge: e, from, dx, dz, lx, lz, hw: e.hw, pole, shelter: sc, P });
  }

  // ---- instanced London plane trees ----
  if (trees.length) {
    const trunkG = new THREE.CylinderGeometry(0.2, 0.32, 6.5, 7); trunkG.translate(0, 3.25, 0);
    const uv = trunkG.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 2, uv.getY(i) * 3);
    const canG = new THREE.IcosahedronGeometry(1, 2);
    { const pa = canG.attributes.position; const rr = TX.rand(5); for (let i = 0; i < pa.count; i++) { const k = 0.85 + rr() * 0.3; pa.setXYZ(i, pa.getX(i) * k, pa.getY(i) * k, pa.getZ(i) * k); } canG.computeVertexNormals(); }
    const bark = TX.planeTrunkTexture();
    const trunk = new THREE.InstancedMesh(trunkG, new THREE.MeshLambertMaterial({ map: bark }), trees.length);
    const BL = 3;
    const can = new THREE.InstancedMesh(canG, new THREE.MeshLambertMaterial({ color: 0xffffff, flatShading: true }), trees.length * BL);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), col = new THREE.Color();
    const blobs = [[0, 5.6, 0, 2.4, 1.6], [0.7, 8.0, -0.4, 3.1, 2.4], [-0.5, 10.3, 0.5, 2.3, 2.0]];
    trees.forEach((t, i) => {
      m.compose(p.set(t.x, 0, t.z), q.setFromAxisAngle(UP, R() * 6), s.set(t.s, t.s, t.s)); trunk.setMatrixAt(i, m);
      const hue = 0.22 + R() * 0.06;
      blobs.forEach(([ox, oy, oz, rh, rv], k) => {
        q.setFromAxisAngle(UP, R() * 6);
        m.compose(p.set(t.x + ox * t.s + (R() - 0.5), oy * t.s, t.z + oz * t.s + (R() - 0.5)), q, s.set(rh * t.s, rv * t.s, rh * t.s * (0.9 + R() * 0.2)));
        can.setMatrixAt(i * BL + k, m);
        col.setHSL(hue + R() * 0.02, 0.36 + R() * 0.12, 0.22 + R() * 0.08 + k * 0.02); can.setColorAt(i * BL + k, col);
      });
    });
    group.add(trunk, can);
  }
  // ---- instanced lamps ----
  if (lamps.length) {
    const poleG = new THREE.CylinderGeometry(0.07, 0.12, 5.6, 6); poleG.translate(0, 2.8, 0);
    const headG = new THREE.CylinderGeometry(0.28, 0.16, 0.6, 6); headG.translate(0, 5.9, 0);
    const capG = new THREE.ConeGeometry(0.34, 0.35, 6); capG.translate(0, 6.35, 0);
    const pm = new THREE.InstancedMesh(poleG, mats.darkGreen, lamps.length), hm = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial({ color: 0xf8eed0, emissive: 0x58503a }), lamps.length), cm = new THREE.InstancedMesh(capG, mats.darkGreen, lamps.length);
    const m = new THREE.Matrix4();
    lamps.forEach((l, i) => { m.makeTranslation(l.x, 0, l.z); pm.setMatrixAt(i, m); hm.setMatrixAt(i, m); cm.setMatrixAt(i, m); obstacles.push({ x: l.x, z: l.z, hx: 0.15, hz: 0.15, kind: 'pole' }); });
    group.add(pm, hm, cm);
  }
  // ---- Belisha beacons ----
  const beaconMat = new THREE.MeshBasicMaterial({ color: 0xffa21f });
  for (const b of beacons) {
    const g = new THREE.Group(); g.position.set(b.x, 0, b.z);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.5, 8), new THREE.MeshLambertMaterial({ map: TX.canvasTex('belisha', 8, 64, (c) => { for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? '#111' : '#eee'; c.fillRect(0, i * 8, 8, 8); } }) }));
    pole.position.y = 1.25; const globe = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), beaconMat); globe.position.y = 2.7;
    g.add(pole, globe); group.add(g);
    obstacles.push({ x: b.x, z: b.z, hx: 0.15, hz: 0.15, kind: 'pole' });
  }
  updaters.push((dt, t) => { beaconMat.color.setHex(Math.floor(t * 1.4) % 2 ? 0x5a3a10 : 0xffa21f); });
  // ---- flags (The Mall) ----
  if (flags.length) {
    const ft = TX.canvasTex('unionflag', 240, 120, drawUnionFlag, { repeat: false });
    const fm = new THREE.MeshLambertMaterial({ map: ft, side: THREE.DoubleSide });
    const pg = new THREE.CylinderGeometry(0.05, 0.07, 7, 6); pg.translate(0, 3.5, 0);
    for (const f of flags) {
      const pole = new THREE.Mesh(pg, mats.white); pole.position.set(f.x, 0, f.z); group.add(pole);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(1.8, 0.9, 6, 1), fm); fl.position.set(f.x + 0.9, 6.4, f.z); group.add(fl);
      const base = fl.geometry.attributes.position.array.slice();
      updaters.push((dt, t) => { const a = fl.geometry.attributes.position; for (let i = 0; i < a.count; i++) { const x = base[i * 3]; a.setZ(i, Math.sin(t * 3 + x * 2 + f.x) * 0.12 * (x + 0.9)); } a.needsUpdate = true; });
    }
  }
  // ---- traffic light heads ----
  const lightMats = new Map();
  const getLM = (n, axis) => {
    const k = n.id + axis; if (lightMats.has(k)) return lightMats.get(k);
    const v = { node: n, axis, r: new THREE.MeshBasicMaterial({ color: 0x330000 }), a: new THREE.MeshBasicMaterial({ color: 0x331a00 }), g: new THREE.MeshBasicMaterial({ color: 0x002200 }) };
    lightMats.set(k, v); return v;
  };
  const headG = new THREE.BoxGeometry(0.36, 1.0, 0.25), lampG = new THREE.CircleGeometry(0.11, 12), visorG = new THREE.BoxGeometry(0.3, 0.03, 0.18);
  for (const h of lightHeads) {
    const lm = getLM(h.node, h.axis);
    const g = new THREE.Group(); g.position.set(h.x, 0, h.z); g.rotation.y = h.face;
    const H = h.tall ? 3.6 : 2.4;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, H + 0.6, 6), mats.black); pole.position.y = (H + 0.6) / 2; g.add(pole);
    const head = new THREE.Mesh(headG, mats.black); head.position.set(0, H + 0.1, 0.12); g.add(head);
    [[lm.r, 0.32], [lm.a, 0], [lm.g, -0.32]].forEach(([mat, y]) => { const l = new THREE.Mesh(lampG, mat); l.position.set(0, H + 0.1 + y, 0.26); g.add(l); const v = new THREE.Mesh(visorG, mats.black); v.position.set(0, H + 0.1 + y + 0.13, 0.33); g.add(v); });
    // white backboard
    const bb = new THREE.Mesh(new THREE.BoxGeometry(0.56, 1.2, 0.02), mats.white); bb.position.set(0, H + 0.1, 0.0); g.add(bb);
    group.add(g);
  }
  updaters.push((dt, t) => {
    for (const v of lightMats.values()) {
      const s = net.signal(v.node, v.axis === 'x' ? 1 : 0, v.axis === 'z' ? 1 : 0, t);
      v.r.color.setHex(s === 'red' || s === 'redamber' ? 0xff2a1a : 0x2a0a08);
      v.a.color.setHex(s === 'amber' || s === 'redamber' ? 0xffb01a : 0x2a1a08);
      v.g.color.setHex(s === 'green' ? 0x2aff7a : 0x082a10);
    }
  });

  // ---- props (phone / pillar boxes) ----
  let L2 = null; try { L2 = await import('./landmarks2.js'); } catch (err) { /* optional */ }
  for (const p of props) {
    let o = null;
    try { o = p.kind === 'phone' ? L2?.createPhoneBox?.() : L2?.createPillarBox?.(); } catch (err) { o = null; }
    if (!o) { o = new THREE.Mesh(p.kind === 'phone' ? new THREE.BoxGeometry(0.9, 2.5, 0.9) : new THREE.CylinderGeometry(0.3, 0.3, 1.6, 10), mats.red); o.position.y = p.kind === 'phone' ? 1.25 : 0.8; const gg = new THREE.Group(); gg.add(o); o = gg; }
    o.position.set(p.x, 0.15, p.z); o.rotation.y = p.rot; group.add(o);
    obstacles.push({ x: p.x, z: p.z, hx: 0.5, hz: 0.5, kind: 'prop' });
  }

  // ---- bollards / street name plates / keep-left bollards ----
  if (bollards.length) {
    const bg = new THREE.CylinderGeometry(0.11, 0.14, 0.95, 8); bg.translate(0, 0.62, 0);
    const bm = new THREE.InstancedMesh(bg, mats.black, bollards.length); const mm = new THREE.Matrix4();
    bollards.forEach((b, i) => { mm.makeTranslation(b.x, 0, b.z); bm.setMatrixAt(i, mm); }); group.add(bm);
  }
  for (const sg of signs) {
    const g = new THREE.Group(); g.position.set(sg.x, 0.15, sg.z); g.rotation.y = Math.atan2(sg.nx, sg.nz);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.48, 0.05), [mats.white, mats.white, mats.white, mats.white, new THREE.MeshLambertMaterial({ map: TX.streetSignTexture(sg.name, sg.pc, sg.borough) }), mats.white]);
    plate.position.y = 1.15; g.add(plate);
    for (const x of [-0.85, 0.85]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.0, 0.06), mats.black); leg.position.set(x, 0.5, -0.04); g.add(leg); }
    group.add(g);
  }
  if (keepLefts.length) {
    const EX = await import('./extras.js');
    for (const k of keepLefts) { const o = EX.createKeepLeft(); o.position.set(k.x, 0.15, k.z); o.rotation.y = k.face; group.add(o); }
  }
  // ---- landmarks ----
  const mods = {};
  for (const l of stage.landmarks || []) {
    try {
      mods[l.mod] = mods[l.mod] || await import(`./${l.mod}.js`);
      const fn = mods[l.mod][l.fn]; if (!fn) { console.warn('missing landmark', l.fn); continue; }
      const o = fn(...(l.args || []));
      o.position.set(l.x, l.y || 0, l.z); o.rotation.y = l.rot || 0;
      group.add(o);
      o.traverse(c => { if (c.userData.update) updaters.push(c.userData.update); });
      if (l.island) { // traffic island in the middle of the road (e.g. the Cenotaph)
        const { hx, hz } = l.island;
        const poly = [{ x: l.x - hx, z: l.z - hz }, { x: l.x + hx, z: l.z - hz }, { x: l.x + hx, z: l.z + hz }, { x: l.x - hx, z: l.z + hz }];
        const ig = extrude(poly, 0, 0.15); const im = new THREE.Mesh(ig, mats.paving); group.add(im);
        obstacles.push({ x: l.x, z: l.z, hx, hz, kind: 'wall' });
        const EX = await import('./extras.js');
        for (const sd of [-1, 1]) { const k = EX.createKeepLeft(); k.position.set(l.x, 0.15, l.z + sd * (hz - 0.4)); k.rotation.y = sd > 0 ? 0 : Math.PI; group.add(k); }
      }
      if (l.gate) obstacles.push({ x: l.x, z: l.z, hx: l.gate.hx, hz: l.gate.hz, kind: 'wall' });
      if (l.solidSides) { // Admiralty Arch: solid masonry either side of the central arch (pavements blocked)
        for (const s of [1, -1]) obstacles.push({ x: l.x, z: l.z + s * 26, hx: 13, hz: 18.5, kind: 'wall' });
      }
    } catch (err) { console.warn('landmark failed', l.fn, err); }
  }

  A.build(group, mats);
  group.traverse(o => { if (o.isMesh) o.frustumCulled = true; });
  return {
    group, trees, stops: stopsOut, parked, updaters, waterMesh,
    update(dt, t) { for (const u of updaters) u(dt, t); if (waterMesh) { waterMesh.material.map.offset.x += dt * 0.01; waterMesh.material.map.offset.y += dt * 0.006; } },
  };
}

export function drawUnionFlag(g, w, h) {
  g.fillStyle = '#012169'; g.fillRect(0, 0, w, h);
  g.strokeStyle = '#fff'; g.lineWidth = h * 0.2; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
  g.strokeStyle = '#c8102e'; g.lineWidth = h * 0.067; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke();
  g.fillStyle = '#fff'; g.fillRect(w / 2 - h * 0.167, 0, h * 0.333, h); g.fillRect(0, h / 2 - h * 0.167, w, h * 0.333);
  g.fillStyle = '#c8102e'; g.fillRect(w / 2 - h * 0.1, 0, h * 0.2, h); g.fillRect(0, h / 2 - h * 0.1, w, h * 0.2);
}
