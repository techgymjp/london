// Procedural vehicle models: London buses (exterior), traffic cars, cyclists, pedestrians.
// Conventions: metres, Y up, origin at centre of footprint on the ground, FRONT toward -Z.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---------------------------------------------------------------------------
// Shared materials / textures (module-level caches)
// ---------------------------------------------------------------------------
const MAT = {};
function bodyMat(finish = 'matte') {
  const k = 'body_' + finish;
  if (!MAT[k]) {
    MAT[k] = finish === 'metal'
      ? new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x8a7d60, shininess: 55 })
      : finish === 'gloss'
        ? new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x333333, shininess: 40 })
        : new THREE.MeshLambertMaterial({ vertexColors: true });
  }
  return MAT[k];
}
function glassMat() {
  if (!MAT.glass) MAT.glass = new THREE.MeshPhongMaterial({ vertexColors: true, specular: 0x9fb4c8, shininess: 90 });
  return MAT.glass;
}

// Emissive palette: all "light" parts share one material; each part's UVs point at a palette cell.
const PAL_N = 64;
let palCanvas = null, palCtx = null, palTex = null;
const palIndex = new Map();
function palUV(hex) {
  if (!palCanvas) {
    palCanvas = document.createElement('canvas');
    palCanvas.width = PAL_N; palCanvas.height = 1;
    palCtx = palCanvas.getContext('2d');
    palCtx.fillStyle = '#000'; palCtx.fillRect(0, 0, PAL_N, 1);
    palTex = new THREE.CanvasTexture(palCanvas);
    palTex.colorSpace = THREE.SRGBColorSpace;
    palTex.magFilter = palTex.minFilter = THREE.NearestFilter;
    palTex.generateMipmaps = false;
  }
  const key = hex.toLowerCase();
  let i = palIndex.get(key);
  if (i === undefined) {
    i = Math.min(palIndex.size, PAL_N - 1);
    palIndex.set(key, i);
    palCtx.fillStyle = key; palCtx.fillRect(i, 0, 1, 1);
    palTex.needsUpdate = true;
  }
  return (i + 0.5) / PAL_N;
}
function lightMat() {
  if (!MAT.light) { palUV('#ffffff'); MAT.light = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: palTex }); }
  return MAT.light;
}

// Destination blind (canvas texture, cached by content)
const BLIND = new Map();
function blindMaterial(route, dest, style, aspect) {
  const key = `${route}|${dest}|${style}|${aspect.toFixed(2)}`;
  if (BLIND.has(key)) return BLIND.get(key);
  const W = 512, H = Math.max(48, Math.round(512 / aspect));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  const led = style === 'led';
  g.fillStyle = led ? '#050505' : '#101010'; g.fillRect(0, 0, W, H);
  const fg = led ? '#ffb020' : '#f4f0e0';
  const font = (px) => `bold ${px}px "Arial Narrow", Arial, Helvetica, sans-serif`;
  // route number box
  const rw = Math.round(H * 1.5);
  g.fillStyle = fg;
  g.font = font(Math.round(H * 0.78));
  g.textAlign = 'center'; g.textBaseline = 'middle';
  let tw = g.measureText(route).width;
  g.save(); g.translate(rw / 2 + 6, H / 2 + H * 0.04); if (tw > rw - 8) g.scale((rw - 8) / tw, 1); g.fillText(route, 0, 0); g.restore();
  g.fillStyle = led ? '#1a1a1a' : '#3a3a3a'; g.fillRect(rw + 10, H * 0.12, 3, H * 0.76);
  g.fillStyle = fg;
  g.font = font(Math.round(H * 0.5));
  tw = g.measureText(dest).width;
  const avail = W - rw - 30;
  g.save(); g.translate(rw + 18 + avail / 2, H / 2 + H * 0.03); if (tw > avail) g.scale(avail / tw, 1); g.fillText(dest, 0, 0); g.restore();
  if (led) { // dot-matrix hint
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let x = 0; x < W; x += 4) g.fillRect(x, 0, 1, H);
    for (let y = 0; y < H; y += 4) g.fillRect(0, y, W, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex });
  BLIND.set(key, m);
  return m;
}

// Taxi roof sign
let taxiSignMatCache = null;
function taxiSignMat() {
  if (taxiSignMatCache) return taxiSignMatCache;
  const c = document.createElement('canvas'); c.width = 128; c.height = 32;
  const g = c.getContext('2d');
  g.fillStyle = '#ffc21a'; g.fillRect(0, 0, 128, 32);
  g.fillStyle = '#1a1200'; g.font = 'bold 26px Arial, Helvetica, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('TAXI', 64, 17);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  taxiSignMatCache = new THREE.MeshLambertMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: tex });
  return taxiSignMatCache;
}

// ---------------------------------------------------------------------------
// Geometry helpers
// ---------------------------------------------------------------------------
const _c = new THREE.Color();
function paint(g, hex) {
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  _c.set(hex);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
}

class Kit {
  constructor() { this.b = { body: [], glass: [], light: [] }; }
  add(bucket, g, hex) {
    if (!g) return null;
    if (g.index) { const ng = g.toNonIndexed(); g.dispose(); g = ng; }
    g.clearGroups();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k);
    if (bucket === 'light') {
      const u = palUV(hex), n = g.attributes.position.count, a = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) { a[i * 2] = u; a[i * 2 + 1] = 0.5; }
      g.setAttribute('uv', new THREE.BufferAttribute(a, 2));
    } else {
      if (g.attributes.uv) g.deleteAttribute('uv');
      paint(g, hex);
    }
    this.b[bucket].push(g);
    return g;
  }
  box(bucket, hex, w, h, d, x, y, z, ry = 0, rx = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    return this.add(bucket, g, hex);
  }
  // box from min/max extents
  boxMM(bucket, hex, x0, x1, y0, y1, z0, z1) {
    return this.box(bucket, hex, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  }
  build(group, finish = 'matte') {
    const mats = { body: bodyMat(finish), glass: glassMat(), light: lightMat() };
    const meshes = {};
    for (const k of ['body', 'glass', 'light']) {
      const list = this.b[k];
      if (!list.length) continue;
      const geo = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, mats[k]);
      m.name = k;
      group.add(m);
      meshes[k] = m;
    }
    return meshes;
  }
}

// Rounded polygon: pts = [[u, v, r?], ...] -> polyline [[u, v], ...]
function roundPoly(pts, segs = 4) {
  const out = [], n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], r = p[2] || 0;
    if (r <= 0) { out.push([p[0], p[1]]); continue; }
    const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n];
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const rr = Math.min(r, da * 0.48, db * 0.48);
    const s = [p[0] + (a[0] - p[0]) / da * rr, p[1] + (a[1] - p[1]) / da * rr];
    const e = [p[0] + (b[0] - p[0]) / db * rr, p[1] + (b[1] - p[1]) / db * rr];
    for (let k = 0; k <= segs; k++) {
      const t = k / segs, it = 1 - t;
      out.push([it * it * s[0] + 2 * it * t * p[0] + t * t * e[0], it * it * s[1] + 2 * it * t * p[1] + t * t * e[1]]);
    }
  }
  return clean(out);
}
function clean(poly) {
  const out = [];
  for (const p of poly) {
    const q = out[out.length - 1];
    if (!q || Math.abs(q[0] - p[0]) > 1e-4 || Math.abs(q[1] - p[1]) > 1e-4) out.push(p);
  }
  while (out.length > 1) {
    const a = out[0], b = out[out.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-4 && Math.abs(a[1] - b[1]) < 1e-4) out.pop(); else break;
  }
  return out;
}
// Wheel arch points (bottom edge traversed from +z to -z) around axle at zc.
function arch(zc, cy, R, yb, n = 8) {
  const t0 = Math.asin(Math.max(-1, Math.min(1, (yb - cy) / R)));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + (Math.PI - 2 * t0) * i / n;
    out.push([zc + R * Math.cos(t), cy + R * Math.sin(t)]);
  }
  return out;
}
// Sutherland-Hodgman clip of polygon against rectangle in (u,v)
function clipPoly(poly, u0, u1, v0, v1) {
  const planes = [[0, u0, 1], [0, u1, -1], [1, v0, 1], [1, v1, -1]];
  let out = poly;
  for (const [ax, val, sgn] of planes) {
    const inp = out; out = [];
    if (!inp.length) break;
    const inside = (p) => (p[ax] - val) * sgn >= 0;
    for (let i = 0; i < inp.length; i++) {
      const cur = inp[i], prev = inp[(i - 1 + inp.length) % inp.length];
      const ci = inside(cur), pi = inside(prev);
      if (ci !== pi) {
        const t = (val - prev[ax]) / (cur[ax] - prev[ax]);
        out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
      }
      if (ci) out.push(cur);
    }
  }
  return clean(out);
}
// Push the polygon's u-extremes outward by d (to sit proud of the surface it was clipped from)
function inflateU(poly, d) {
  let mn = Infinity, mx = -Infinity;
  for (const p of poly) { mn = Math.min(mn, p[0]); mx = Math.max(mx, p[0]); }
  const c = (mn + mx) / 2, h = (mx - mn) / 2;
  const s = h > 0 ? (h + d) / h : 1;
  return poly.map(p => [c + (p[0] - c) * s, p[1]]);
}
function liftV(poly, d) { return poly.map(p => [p[0], p[1] + d]); }

// Extrude a side-profile polygon (u = world z, v = world y) across world x in [x0, x1].
function extrudeYZ(poly, x0, x1, bevel = 0, bsegs = 1) {
  if (!poly || poly.length < 3) return null;
  bevel = Math.min(bevel, (x1 - x0) * 0.45);
  const shape = new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], p[1])));
  const depth = Math.max(0.001, x1 - x0 - 2 * bevel);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, steps: 1, curveSegments: 1,
    bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: bsegs,
  });
  g.rotateY(-Math.PI / 2);
  g.translate(x1 - bevel, 0, 0);
  return g;
}
// Rounded-rectangle plate, centred, facing +/-Z (thickness along Z)
function plate(w, h, r, t, segs = 3) {
  const hw = w / 2, hh = h / 2;
  const poly = roundPoly([[-hw, -hh, r], [hw, -hh, r], [hw, hh, r], [-hw, hh, r]], segs);
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(p[0], p[1]))), { depth: t, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -t / 2);
  return g;
}
// plate on a side face (normal along X) at (x, y, z) with width along Z
function sidePlate(w, h, r, t, x, y, z) { const g = plate(w, h, r, t); g.rotateY(Math.PI / 2); g.translate(x, y, z); return g; }
function frontPlate(w, h, r, t, x, y, z) { const g = plate(w, h, r, t); g.translate(x, y, z); return g; }

function cylX(r, len, segs, x, y, z) { const g = new THREE.CylinderGeometry(r, r, len, segs); g.rotateZ(Math.PI / 2); g.translate(x, y, z); return g; }
function cylZ(r, len, segs, x, y, z) { const g = new THREE.CylinderGeometry(r, r, len, segs); g.rotateX(Math.PI / 2); g.translate(x, y, z); return g; }
const _up = new THREE.Vector3(0, 1, 0), _va = new THREE.Vector3(), _vb = new THREE.Vector3(), _q = new THREE.Quaternion();
function cylBetween(a, b, r, segs = 6, r2 = r) {
  _va.set(...a); _vb.set(...b);
  const d = _vb.clone().sub(_va), len = d.length();
  const g = new THREE.CylinderGeometry(r2, r, len, segs, 1);
  _q.setFromUnitVectors(_up, d.normalize());
  g.applyQuaternion(_q);
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return g;
}
function sphere(r, x, y, z, ws = 8, hs = 6, sy = 1, theta = Math.PI) { const g = new THREE.SphereGeometry(r, ws, hs, 0, Math.PI * 2, 0, theta); g.scale(1, sy, 1); g.translate(x, y, z); return g; }

// dark wheel-well liner behind the wheel (inboard), so arches read as openings
function archLiner(kit, zc, cy, R, yb, xin) {
  const poly = clean(arch(zc, cy, R, yb, 8).reverse());
  for (const s of [-1, 1]) kit.add('body', extrudeYZ(poly, s > 0 ? xin - 0.02 : -xin, s > 0 ? xin : -xin + 0.02), '#0a0a0a');
}
function wheel(kit, x, y, z, r, w, hub, segs = 14, hubR = 0.55) {
  kit.add('body', cylX(r, w, segs, x, y, z), '#151515');
  kit.add('body', cylX(r * hubR, w + 0.02, Math.max(6, segs - 4), x, y, z), hub);
}

// ---------------------------------------------------------------------------
// Liveries
// ---------------------------------------------------------------------------
const RED = '#c8102e', CREAM = '#f2e8d0';
function resolveLivery(type, livery) {
  const modernish = type === 'modern' || type === 'special';
  const presets = {
    red: { body: RED, band: modernish ? RED : CREAM, roof: type === 'vintage' ? '#8f8c86' : RED, finish: 'gloss' },
    gold: { body: '#c9a23c', band: modernish ? '#f4e6b8' : '#5a3b12', roof: '#c9a23c', finish: 'metal', trim: '#f6e7a8' },
    silver: { body: '#b8bdc3', band: '#c8102e', roof: '#b8bdc3', finish: 'metal' },
    green: { body: '#1d6a3a', band: '#efe3bf', roof: modernish ? '#1d6a3a' : '#efe3bf', finish: 'gloss' },
    night: { body: '#151b3a', band: '#232c5c', roof: '#0e1230', finish: 'metal', neon: '#2ae8ff', neon2: '#ff3bd8', window: '#050608' },
  };
  let L;
  if (typeof livery === 'string') L = presets[livery] || presets.red;
  else if (livery && typeof livery === 'object') {
    const body = livery.body || RED;
    L = { finish: 'gloss', roof: body, band: modernish ? body : CREAM, ...livery, body };
  }
  else L = presets.red;
  return {
    body: L.body, band: L.band || L.body, roof: L.roof || L.body,
    window: L.window || '#0c0d0f', finish: L.finish || 'gloss',
    neon: L.neon || null, neon2: L.neon2 || L.neon || null,
    mudguard: L.mudguard || '#141414', trim: L.trim || '#c9c9c9',
  };
}

const GLASS = '#25313b', GLASS_DARK = '#161d24';
const HEAD = '#fff4d6', TAIL = '#ff2014', AMBER = '#ffa416';

function addBlind(group, w, h, x, y, z, route, dest, style) {
  const m = blindMaterial(route, dest, style, w / h);
  const g = new THREE.PlaneGeometry(w, h);
  g.rotateY(Math.PI); // face -Z
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.name = 'blind';
  group.add(mesh);
  return mesh;
}

// ---------------------------------------------------------------------------
// Bus: modern hybrid (2010s style)
// ---------------------------------------------------------------------------
function buildModern(liv, opt) {
  const L = 11.2, W = 2.55, H = 4.4, hw = W / 2, zf = -L / 2, zr = L / 2;
  const fo = 2.6, wb = 5.9, ax1 = zf + fo, ax2 = ax1 + wb, wr = 0.5, yb = 0.3, aR = 0.62;
  const kit = new Kit(), group = new THREE.Group();
  const P = roundPoly([
    [zf, yb, 0.12], [zf, 2.4, 0], [zf + 0.12, H, 0.8], [zr - 0.1, H, 0.6], [zr, 2.4, 0], [zr, yb, 0.12],
    ...arch(ax2, wr, aR, yb, 9), ...arch(ax1, wr, aR, yb, 9),
  ], 4);
  const BEV = 0.16;
  kit.add('body', extrudeYZ(P, -hw, hw, BEV, 2), liv.body);
  const band = (z0, z1, y0, y1, d, wx) => extrudeYZ(inflateU(clipPoly(P, z0, z1, y0, y1), d), -hw - wx, hw + wx, BEV, 2);
  // black window bands
  kit.add('body', band(-99, 99, 1.2, 2.42, 0.012, 0.01), liv.window);
  kit.add('body', band(-99, -4.9, 0.95, 2.42, 0.012, 0.01), liv.window);
  kit.add('body', band(-99, 99, 2.78, 4.1, 0.012, 0.01), liv.window);
  // roof / accent colours
  if (liv.roof !== liv.body) kit.add('body', extrudeYZ(liftV(inflateU(clipPoly(P, -99, 99, 4.12, 9), 0.006), 0.006), -hw - 0.006, hw + 0.006, BEV, 2), liv.roof);
  if (liv.band !== liv.body) kit.add('body', band(-99, 99, 2.5, 2.66, 0.008, 0.008), liv.band);
  // skirt / bumpers
  kit.add('body', band(-99, -5.0, yb, 0.52, 0.014, 0.012), '#1b1b1b');
  kit.add('body', band(5.0, 99, yb, 0.5, 0.014, 0.012), '#1b1b1b');
  // wraparound glazing front and rear
  kit.add('glass', band(-99, -4.95, 1.0, 2.4, 0.022, 0.02), GLASS);
  kit.add('glass', band(-99, -4.95, 2.84, 4.06, 0.022, 0.02), GLASS);
  kit.add('glass', band(4.95, 99, 2.84, 4.06, 0.022, 0.02), GLASS);
  kit.add('glass', band(5.0, 99, 1.45, 2.35, 0.022, 0.02), GLASS);
  // side panes
  const panes = (side, z0, z1, n, y0, y1) => {
    const step = (z1 - z0) / n;
    for (let i = 0; i < n; i++) {
      const a = z0 + i * step + 0.05, b = z0 + (i + 1) * step - 0.05;
      kit.boxMM('glass', GLASS, side * (hw + 0.012) - 0.01, side * (hw + 0.012) + 0.01, y0, y1, a, b);
    }
  };
  for (const s of [-1, 1]) {
    const xs = (v) => s * v;
    if (s > 0) { // offside (right): front staircase swoosh
      panes(1, -3.35, 4.85, 6, 1.25, 2.35);
      panes(1, -2.55, 4.85, 5, 2.84, 4.06);
    } else {     // nearside (left): doors
      panes(-1, -3.65, -0.72, 2, 1.25, 2.35);
      panes(-1, 0.72, 3.42, 2, 1.25, 2.35);
      panes(-1, -4.85, 2.95, 6, 2.84, 4.06);
    }
    void xs;
  }
  // swoosh stair windows (diagonal glazing)
  kit.add('glass', extrudeYZ([[-4.95, 1.0], [-4.2, 1.0], [-2.7, 4.06], [-3.45, 4.06]], hw - 0.06, hw + 0.03), GLASS);
  kit.add('glass', extrudeYZ([[4.95, 1.9], [4.25, 1.9], [3.0, 4.06], [3.7, 4.06]], -hw - 0.03, -hw + 0.06), GLASS);
  // doors (nearside): front, centre, rear
  for (const [a, b] of [[-4.95, -3.8], [-0.62, 0.62], [3.55, 4.65]]) {
    kit.boxMM('body', '#1a1a1a', -hw - 0.025, -hw + 0.02, 0.36, 2.42, a - 0.05, b + 0.05);
    const m = (a + b) / 2;
    kit.boxMM('glass', GLASS, -hw - 0.04, -hw - 0.02, 0.45, 2.34, a + 0.03, m - 0.025);
    kit.boxMM('glass', GLASS, -hw - 0.04, -hw - 0.02, 0.45, 2.34, m + 0.025, b - 0.03);
  }
  // front details
  for (const s of [-1, 1]) {
    kit.boxMM('light', HEAD, s * (hw - 0.62) - 0.2, s * (hw - 0.62) + 0.2, 0.62, 0.76, zf - 0.03, zf - 0.01);
    kit.boxMM('light', AMBER, s * (hw - 0.3) - 0.06, s * (hw - 0.3) + 0.06, 0.62, 0.76, zf - 0.03, zf - 0.005);
    kit.boxMM('light', TAIL, s * (hw - 0.28) - 0.08, s * (hw - 0.28) + 0.08, 0.62, 1.35, zr + 0.005, zr + 0.03);
    kit.boxMM('light', AMBER, s * (hw - 0.28) - 0.08, s * (hw - 0.28) + 0.08, 1.4, 1.55, zr + 0.005, zr + 0.03);
    // mirrors
    kit.box('body', '#151515', 0.3, 0.04, 0.04, s * (hw + 0.13), 2.5, zf + 0.35);
    kit.box('body', '#151515', 0.06, 0.4, 0.2, s * (hw + 0.28), 2.3, zf + 0.33);
  }
  kit.boxMM('body', '#f4f4f0', -0.26, 0.26, 0.5, 0.62, zf - 0.035, zf - 0.015); // plate
  kit.boxMM('body', '#f2c418', -0.26, 0.26, 0.6, 0.72, zr + 0.015, zr + 0.035);
  kit.boxMM('body', '#202020', -0.85, 0.85, 0.75, 1.3, zr + 0.005, zr + 0.025); // engine grille
  for (let i = 0; i < 5; i++) kit.boxMM('body', '#3a3a3a', -0.8, 0.8, 0.8 + i * 0.1, 0.83 + i * 0.1, zr + 0.02, zr + 0.032);
  // neon trim (night livery)
  if (liv.neon) {
    for (const s of [-1, 1]) {
      kit.boxMM('light', liv.neon, s * (hw + 0.012) - 0.012, s * (hw + 0.012) + 0.012, 2.69, 2.73, zf + 0.6, zr - 0.6);
      kit.boxMM('light', liv.neon2, s * (hw + 0.012) - 0.012, s * (hw + 0.012) + 0.012, 0.6, 0.64, ax1 + 0.8, ax2 - 0.8);
    }
    kit.boxMM('light', liv.neon, -hw + 0.3, hw - 0.3, 2.69, 2.73, zf - 0.03, zf - 0.01);
    kit.boxMM('light', liv.neon2, -hw + 0.3, hw - 0.3, 4.14, 4.17, zf + 0.08, zf + 0.12);
  }
  // wheels
  for (const z of [ax1, ax2]) { archLiner(kit, z, wr, aR, yb, hw - 0.4); for (const s of [-1, 1]) wheel(kit, s * (hw - 0.2), wr, z, wr, 0.32, '#9a9a9a', 16, 0.5); }
  const meshes = kit.build(group, liv.finish);
  addBlind(group, 1.75, 0.3, 0, 2.22, zf - 0.03, opt.route, opt.destination, 'led');
  group.userData.dims = { length: L, width: W, height: H, wheelbase: wb, frontOverhang: fo };
  group.userData.meshes = meshes;
  return group;
}

// ---------------------------------------------------------------------------
// Bus: classic half-cab rear-platform (1950s/60s style)
// ---------------------------------------------------------------------------
function buildRoutemaster(liv, opt) {
  const L = 8.4, W = 2.44, H = 4.38, hw = W / 2, zf = -L / 2, zr = L / 2;
  const fo = 0.95, wb = 5.13, ax1 = zf + fo, ax2 = ax1 + wb, wr = 0.5, yb = 0.36, aR = 0.6;
  const ufz = -4.02, bulk = -2.55, plat = 3.0, deck = 1.95;
  const kit = new Kit(), group = new THREE.Group();
  const M = roundPoly([
    [bulk, deck, 0], [ufz, deck, 0.04], [ufz, 3.5, 0], [ufz + 0.18, H, 0.85], [zr - 0.15, H, 0.8], [zr, 3.3, 0],
    [zr, deck, 0.1], [plat, deck, 0], [plat, yb, 0.05], ...arch(ax2, wr, aR, yb, 9), [bulk, yb, 0.05],
  ], 5);
  const BEV = 0.14;
  kit.add('body', extrudeYZ(M, -hw, hw, BEV, 2), liv.body);
  const band = (P, z0, z1, y0, y1, d, wx, bev = BEV) => extrudeYZ(inflateU(clipPoly(P, z0, z1, y0, y1), d), -hw - wx, hw + wx, bev, 2);
  kit.add('body', band(M, -99, 99, 1.96, 2.2, 0.012, 0.012), liv.band); // cream between-decks band
  if (liv.roof !== liv.body) kit.add('body', extrudeYZ(liftV(inflateU(clipPoly(M, -99, 99, 4.0, 9), 0.006), 0.006), -hw - 0.006, hw + 0.006, BEV, 2), liv.roof);
  kit.add('body', band(M, -99, 99, yb, 0.5, 0.01, 0.012, 0.05), '#222222'); // lower rubbing strip

  // rounded windows with dark rubber surrounds
  const win = (side, w, h, r, y, z) => {
    kit.add('body', sidePlate(w + 0.08, h + 0.08, r + 0.03, 0.02, side * (hw + 0.004), y, z), '#2b2b2b');
    kit.add('glass', sidePlate(w, h, r, 0.02, side * (hw + 0.012), y, z), GLASS);
  };
  const fwin = (w, h, r, x, y, z, s = -1) => {
    kit.add('body', frontPlate(w + 0.08, h + 0.08, r + 0.03, 0.02, x, y, z), '#2b2b2b');
    kit.add('glass', frontPlate(w, h, r, 0.02, x, y, z + s * 0.008), GLASS);
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) win(s, 0.98, 0.64, 0.08, 3.06, -3.36 + i * 1.355);
    for (let i = 0; i < 4; i++) win(s, 1.15, 0.6, 0.06, 1.56, -1.73 + i * 1.3);
  }
  // upper front: two separate rounded windows
  fwin(1.0, 0.74, 0.15, -0.56, 3.1, ufz - 0.01);
  fwin(1.0, 0.74, 0.15, 0.56, 3.1, ufz - 0.01);
  fwin(1.25, 0.58, 0.12, 0, 3.05, zr + 0.01, 1); // rear upper
  // destination blind box
  kit.add('body', frontPlate(1.6, 0.44, 0.04, 0.03, 0, 2.42, ufz - 0.012), '#111111');

  // --- half cab (right) + bonnet + wings
  const wing = roundPoly([[-4.12, 0.62, 0.08], [-4.12, 1.0, 0], [-3.82, 1.28, 0.2], [bulk, 1.28, 0], [bulk, 0.62, 0], ...arch(ax1, wr, aR, 0.62, 8)], 4);
  kit.add('body', extrudeYZ(wing, -hw, -0.72, 0.05), liv.body);
  kit.add('body', extrudeYZ(wing, 0.72, hw, 0.05), liv.body);
  // cab
  kit.add('body', extrudeYZ(roundPoly([[-3.95, 1.25], [-3.95, 1.95, 0.05], [bulk, 1.95], [bulk, 1.25]]), 0.3, hw, 0.05), liv.body);
  kit.boxMM('body', liv.body, 0.3, 0.74, 0.5, 1.28, -3.9, bulk);
  kit.boxMM('glass', GLASS, 0.38, 1.12, 1.36, 1.88, -3.975, -3.955); // windscreen
  kit.boxMM('body', '#2b2b2b', 0.73, 0.77, 1.34, 1.9, -3.985, -3.96);
  kit.boxMM('glass', GLASS, hw + 0.002, hw + 0.016, 1.36, 1.88, -3.85, -2.7); // cab side window
  kit.boxMM('glass', GLASS, 0.286, 0.3, 1.5, 1.88, -3.6, -2.8);
  // bonnet + radiator
  kit.add('body', extrudeYZ(roundPoly([[-4.15, 0.5], [-4.15, 1.32, 0.1], [-3.85, 1.42, 0], [bulk, 1.44], [bulk, 0.5]]), -0.72, 0.3, 0.04), liv.body);
  kit.boxMM('body', '#cfcfcf', -0.6, 0.18, 0.6, 1.33, -4.19, -4.14);
  kit.boxMM('body', '#1c1c1c', -0.53, 0.11, 0.66, 1.27, -4.205, -4.18);
  for (let i = 0; i < 7; i++) kit.boxMM('body', '#bdbdbd', -0.53, 0.11, 0.7 + i * 0.085, 0.72 + i * 0.085, -4.215, -4.19);
  kit.boxMM('body', '#d8d8d8', -0.3, -0.12, 1.33, 1.4, -4.17, -4.1); // badge
  // headlights on the wings
  for (const s of [-1, 1]) {
    const x = s * 0.98;
    kit.add('body', cylZ(0.15, 0.12, 12, x, 0.98, -4.13), '#d0d0d0');
    kit.add('light', cylZ(0.12, 0.04, 12, x, 0.98, -4.19), HEAD);
    kit.add('light', cylZ(0.04, 0.05, 8, s * 0.98, 1.22, -3.98), '#fff8e8');
  }
  // bulkhead (front saloon) window, nearside
  kit.boxMM('glass', GLASS, -1.05, 0.15, 1.52, 1.88, bulk - 0.02, bulk - 0.005);
  // --- rear platform (nearside) + enclosed staircase (offside)
  kit.boxMM('body', '#3b3b3b', -hw, 0.1, yb, 0.52, plat, zr - 0.02);
  kit.boxMM('body', '#202020', -1.02, -0.15, 0.55, 1.86, plat - 0.02, plat + 0.005); // saloon doorway
  kit.add('body', cylBetween([-1.12, 0.5, 4.1], [-1.12, 1.95, 4.1], 0.028, 8), '#e9e2c8');
  kit.add('body', extrudeYZ(roundPoly([[plat, yb], [plat, deck], [zr, deck, 0.1], [zr, yb, 0.1]]), 0.1, hw, BEV, 2), liv.body);
  kit.add('body', extrudeYZ(inflateU(clipPoly([[plat, yb], [plat, deck], [zr, deck], [zr, yb]], 0, 99, yb, 0.5), 0.012), 0.08, hw + 0.012, BEV, 2), '#222222');
  kit.boxMM('glass', GLASS, hw + 0.002, hw + 0.016, 1.3, 1.82, 3.25, 3.95);
  kit.boxMM('glass', GLASS, 0.35, 0.95, 1.3, 1.82, zr + 0.002, zr + 0.016);
  kit.boxMM('light', TAIL, 0.9, 1.04, 0.62, 0.86, zr + 0.002, zr + 0.025);
  kit.boxMM('light', TAIL, -1.18, -1.06, 1.72, 1.88, zr - 0.04, zr - 0.01);
  kit.boxMM('body', '#f2c418', 0.2, 0.75, 0.6, 0.74, zr + 0.002, zr + 0.022);
  // wheels
  archLiner(kit, ax2, wr, aR, yb, hw - 0.4);
  for (const s of [-1, 1]) {
    wheel(kit, s * (hw - 0.22), wr, ax1, wr, 0.28, liv.body, 16, 0.5);
    wheel(kit, s * (hw - 0.2), wr, ax2, wr, 0.32, liv.body, 16, 0.5);
    kit.add('body', cylX(0.12, 0.36, 8, s * (hw - 0.2), wr, ax2), '#bdbdbd');
    kit.add('body', cylX(0.12, 0.32, 8, s * (hw - 0.22), wr, ax1), '#bdbdbd');
  }
  if (liv.neon) {
    for (const s of [-1, 1]) kit.boxMM('light', liv.neon, s * (hw + 0.014) - 0.012, s * (hw + 0.014) + 0.012, 2.21, 2.24, ufz + 0.3, zr - 0.3);
    kit.boxMM('light', liv.neon2, -hw + 0.3, hw - 0.3, 2.21, 2.24, ufz - 0.03, ufz - 0.01);
  }
  const meshes = kit.build(group, liv.finish);
  addBlind(group, 1.48, 0.34, 0, 2.42, ufz - 0.03, opt.route, opt.destination, 'roller');
  group.userData.dims = { length: L, width: W, height: H, wheelbase: wb, frontOverhang: fo };
  group.userData.meshes = meshes;
  return group;
}

// ---------------------------------------------------------------------------
// Bus: 1930s style (upright, protruding bonnet, open staircase)
// ---------------------------------------------------------------------------
function buildVintage(liv, opt) {
  const L = 7.9, W = 2.3, H = 4.3, hw = W / 2, zf = -L / 2, zr = L / 2;
  const fo = 0.75, wb = 4.9, ax1 = zf + fo, ax2 = ax1 + wb, wr = 0.5, yb = 0.42, aR = 0.6;
  const ufz = -3.0, bulk = -2.0, plat = 2.95, deck = 1.95;
  const kit = new Kit(), group = new THREE.Group();
  const M = roundPoly([
    [bulk, deck, 0], [ufz, deck, 0.03], [ufz, 3.6, 0], [ufz + 0.1, H, 0.22], [zr - 0.08, H, 0.22], [zr, 3.6, 0],
    [zr, deck, 0.03], [plat, deck, 0], [plat, yb, 0.03], ...arch(ax2, wr, aR, yb, 8), [bulk, yb, 0.03],
  ], 3);
  const BEV = 0.06;
  kit.add('body', extrudeYZ(M, -hw, hw, BEV, 1), liv.body);
  const band = (P, z0, z1, y0, y1, d, wx, bev = BEV) => extrudeYZ(inflateU(clipPoly(P, z0, z1, y0, y1), d), -hw - wx, hw + wx, bev, 1);
  // cream window surrounds (both decks)
  kit.add('body', band(M, bulk - 0.5, plat + 0.5, 1.12, 1.9, 0.01, 0.01), liv.band);
  kit.add('body', band(M, -99, 99, 2.5, 3.64, 0.01, 0.01), liv.band);
  kit.add('body', band(M, -99, 99, 1.99, 2.04, 0.012, 0.014), '#151515'); // black lining
  if (liv.roof !== liv.body) kit.add('body', extrudeYZ(liftV(inflateU(clipPoly(M, -99, 99, 3.95, 9), 0.006), 0.006), -hw - 0.006, hw + 0.006, BEV, 1), liv.roof);
  kit.add('body', band(M, -99, 99, yb, 0.55, 0.01, 0.012, 0.03), '#151515');
  // glazing: many small square panes
  for (const s of [-1, 1]) {
    const x0 = s * (hw + 0.012) - 0.01, x1 = s * (hw + 0.012) + 0.01;
    for (let i = 0; i < 5; i++) { const a = bulk + 0.1 + i * 0.97; kit.boxMM('glass', GLASS, x0, x1, 1.2, 1.82, a, a + 0.85); }
    for (let i = 0; i < 6; i++) { const a = ufz + 0.12 + i * 1.12; kit.boxMM('glass', GLASS, x0, x1, 2.6, 3.54, a, a + 0.98); }
  }
  for (const x of [-0.72, 0, 0.72]) kit.boxMM('glass', GLASS, x - 0.31, x + 0.31, 2.6, 3.54, ufz - 0.035, ufz - 0.015);
  for (const x of [-0.5, 0.5]) kit.boxMM('glass', GLASS, x - 0.42, x + 0.42, 2.6, 3.54, zr + 0.015, zr + 0.035);
  kit.boxMM('glass', GLASS, -1.0, 0.2, 1.55, 1.85, bulk - 0.02, bulk - 0.005);
  kit.boxMM('body', '#111111', -0.72, 0.72, 2.07, 2.43, ufz - 0.03, ufz - 0.01); // blind box
  // cab (offside) + bonnet + radiator
  kit.add('body', extrudeYZ([[-2.95, 1.12], [-2.95, deck], [bulk, deck], [bulk, 1.12]], 0.3, hw, BEV), liv.body);
  kit.boxMM('body', liv.body, 0.3, 0.7, 0.55, 1.15, -2.9, bulk);
  kit.boxMM('glass', GLASS, 0.36, 1.08, 1.3, 1.88, -2.97, -2.955);
  kit.boxMM('glass', GLASS, hw + 0.002, hw + 0.016, 1.3, 1.88, -2.85, -2.1);
  kit.boxMM('glass', GLASS, 0.286, 0.3, 1.55, 1.88, -2.8, -2.2);
  kit.add('body', extrudeYZ(roundPoly([[-3.9, 0.55], [-3.9, 1.4, 0.06], [-3.7, 1.46], [bulk, 1.5], [bulk, 0.55]]), -0.62, 0.28, 0.04), liv.body);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) kit.boxMM('body', '#222', s > 0 ? 0.281 : -0.641, s > 0 ? 0.29 : -0.62, 1.05, 1.3, -3.6 + i * 0.13, -3.55 + i * 0.13);
  kit.boxMM('body', '#d4d4d4', -0.54, 0.2, 0.52, 1.56, -3.96, -3.88); // tall radiator
  kit.boxMM('body', '#1a1a1a', -0.46, 0.12, 0.6, 1.48, -3.975, -3.95);
  for (let i = 0; i < 6; i++) kit.boxMM('body', '#a8a8a8', -0.44 + i * 0.1, -0.425 + i * 0.1, 0.6, 1.48, -3.985, -3.96);
  kit.add('body', cylBetween([-0.17, 1.56, -3.92], [-0.17, 1.64, -3.92], 0.04, 8), '#d4d4d4');
  // black mudguards (front: flared, separate; rear: arch trims)
  const guard = (zc, R0, R1, a0, a1, n = 9) => {
    const o = [], i = [];
    for (let k = 0; k <= n; k++) { const t = a0 + (a1 - a0) * k / n; o.push([zc + R1 * Math.cos(t), wr + R1 * Math.sin(t)]); i.push([zc + R0 * Math.cos(t), wr + R0 * Math.sin(t)]); }
    return clean([...o, ...i.reverse()]);
  };
  const fg = guard(ax1, 0.55, 0.65, -0.05, Math.PI + 0.45, 10);
  kit.add('body', extrudeYZ(fg, -hw - 0.02, -0.68, 0.02), liv.mudguard);
  kit.add('body', extrudeYZ(fg, 0.72, hw + 0.02, 0.02), liv.mudguard);
  kit.boxMM('body', liv.mudguard, -hw - 0.02, -0.7, 0.52, 0.6, ax1 + 0.55, bulk + 0.02); // running board
  const rg = guard(ax2, aR - 0.01, aR + 0.08, 0, Math.PI, 9);
  kit.add('body', extrudeYZ(rg, hw - 0.1, hw + 0.03), liv.mudguard);
  kit.add('body', extrudeYZ(rg, -hw - 0.03, -hw + 0.1), liv.mudguard);
  // drum headlamps
  for (const s of [-1, 1]) {
    kit.add('body', cylZ(0.13, 0.2, 12, s * 0.92, 1.33, -3.6), '#141414');
    kit.add('body', cylBetween([s * 0.92, 1.15, -3.55], [s * 0.92, 1.22, -3.55], 0.03, 6), '#141414');
    kit.add('light', cylZ(0.105, 0.03, 12, s * 0.92, 1.33, -3.71), HEAD);
  }
  // rear platform + open staircase
  kit.boxMM('body', '#3a3a3a', -hw, 0.05, yb, 0.56, plat, zr - 0.02);
  kit.boxMM('body', '#202020', -0.98, -0.15, 0.6, 1.86, plat - 0.02, plat + 0.005);
  kit.add('body', cylBetween([-1.08, 0.56, 3.86], [-1.08, 1.95, 3.86], 0.028, 8), '#d9d2b8');
  const nSteps = 7;
  for (let i = 0; i < nSteps; i++) {
    const y = 0.56 + (i + 1) * 0.198, z = plat + 0.06 + i * 0.13;
    kit.boxMM('body', '#4a3a2a', 0.12, hw - 0.06, y - 0.05, y, z, z + 0.16);
    kit.boxMM('body', liv.body, 0.12, hw - 0.06, y - 0.198, y - 0.05, z + 0.13, z + 0.16);
  }
  const strP = [[plat, yb], [plat + 0.25, yb], [zr, 1.6], [zr, deck], [zr - 0.25, deck]];
  kit.add('body', extrudeYZ(strP, hw - 0.06, hw), liv.body);
  kit.add('body', cylBetween([hw - 0.03, 1.2, plat + 0.05], [hw - 0.03, 2.55, zr - 0.1], 0.025, 6), '#d9d2b8');
  kit.add('body', cylBetween([hw - 0.03, 2.2, zr - 0.06], [hw - 0.03, 2.6, zr - 0.06], 0.025, 6), '#d9d2b8');
  kit.boxMM('light', TAIL, 0.85, 1.0, 1.42, 1.56, zr - 0.03, zr + 0.01);
  kit.boxMM('body', '#141414', 0.88, 0.97, 1.56, 1.7, zr - 0.05, zr - 0.01);
  kit.boxMM('light', TAIL, -1.12, -1.0, 1.75, 1.88, zr - 0.03, zr - 0.0);
  // wheels: front single, rear dual
  archLiner(kit, ax2, wr, aR, yb, hw - 0.45);
  for (const s of [-1, 1]) {
    wheel(kit, s * (hw - 0.22), wr, ax1, wr, 0.24, liv.body, 14, 0.62);
    wheel(kit, s * (hw - 0.22), wr, ax2, wr, 0.36, liv.body, 14, 0.62);
    kit.add('body', cylX(0.1, 0.4, 8, s * (hw - 0.22), wr, ax2), '#9a9a9a');
    kit.add('body', cylX(0.1, 0.28, 8, s * (hw - 0.22), wr, ax1), '#9a9a9a');
  }
  if (liv.neon) {
    for (const s of [-1, 1]) kit.boxMM('light', liv.neon, s * (hw + 0.016) - 0.012, s * (hw + 0.016) + 0.012, 2.25, 2.28, bulk, zr - 0.2);
  }
  const meshes = kit.build(group, liv.finish);
  addBlind(group, 1.36, 0.3, 0, 2.25, ufz - 0.035, opt.route, opt.destination, 'roller');
  group.userData.dims = { length: L, width: W, height: H, wheelbase: wb, frontOverhang: fo };
  group.userData.meshes = meshes;
  return group;
}

/**
 * Exterior double-decker bus model.
 * @param {'modern'|'routemaster'|'vintage'|'special'} type
 * @param {string|{body:string,band?:string,roof?:string,window?:string,finish?:'matte'|'gloss'|'metal',neon?:string,neon2?:string}} livery
 * @param {{route?:string,destination?:string}} [opts]
 */
export function createBusModel(type = 'modern', livery = 'red', opts = {}) {
  const liv = resolveLivery(type, livery);
  const opt = { route: String(opts.route ?? '11'), destination: String(opts.destination ?? 'WESTMINSTER').toUpperCase() };
  let g;
  if (type === 'routemaster') g = buildRoutemaster(liv, opt);
  else if (type === 'vintage') g = buildVintage(liv, opt);
  else g = buildModern(liv, opt);
  g.name = 'bus_' + type;
  g.userData.type = type;
  return g;
}

// ---------------------------------------------------------------------------
// Cars
// ---------------------------------------------------------------------------
const CAR_COLOURS = ['#2b2f36', '#c9ccd1', '#8a9098', '#f2f2ef', '#1d2c4a', '#7a1620', '#38423a', '#b23a2a', '#24476e', '#5e5a52', '#0f0f10', '#d6c9a8'];
const pick = (a) => a[Math.floor(Math.random() * a.length)];

const CAR_SPECS = {
  hatch: {
    L: 4.0, W: 1.76, H: 1.48, wb: 2.5, fo: 0.78, wr: 0.31, yb: 0.24,
    top: [[-2.0, 0.26, 0.08], [-2.0, 0.62, 0.12], [-1.85, 0.8, 0.15], [-0.95, 0.92, 0], [1.9, 0.96, 0], [2.0, 0.72, 0.08], [2.0, 0.26, 0.08]],
    cabin: [[-0.98, 0.88], [-0.2, 1.46, 0.12], [1.62, 1.48, 0.15], [1.98, 0.9, 0.04]],
    glassY: [0.97, 1.4], pillars: [0.55], head: [-2.0, 0.68, 0.58], tail: [2.0, 0.82, 0.66],
  },
  saloon: {
    L: 4.6, W: 1.8, H: 1.45, wb: 2.75, fo: 0.9, wr: 0.32, yb: 0.24,
    top: [[-2.3, 0.26, 0.08], [-2.3, 0.6, 0.12], [-2.15, 0.76, 0.12], [-1.1, 0.9, 0], [1.9, 0.95, 0], [2.3, 0.93, 0.08], [2.3, 0.26, 0.08]],
    cabin: [[-1.15, 0.86], [-0.4, 1.44, 0.12], [0.95, 1.45, 0.15], [1.75, 0.9, 0.04]],
    glassY: [0.95, 1.38], pillars: [0.3], head: [-2.3, 0.66, 0.6], tail: [2.3, 0.82, 0.66],
  },
  cab: {
    L: 4.6, W: 1.9, H: 1.83, wb: 2.86, fo: 0.85, wr: 0.33, yb: 0.26,
    top: [[-2.3, 0.28, 0.1], [-2.3, 0.7, 0.22], [-2.12, 0.98, 0.15], [-1.05, 1.04, 0], [2.2, 1.04, 0], [2.3, 0.92, 0.15], [2.3, 0.28, 0.1]],
    cabin: [[-1.1, 1.0], [-0.72, 1.8, 0.2], [1.95, 1.83, 0.32], [2.22, 1.0, 0.08]],
    glassY: [1.1, 1.7], pillars: [0.12, 1.25], head: null, tail: [2.3, 0.85, 0.7], inset: 0.08,
  },
  van: {
    L: 5.3, W: 2.0, H: 2.5, wb: 3.3, fo: 0.95, wr: 0.34, yb: 0.3,
    top: [[-2.65, 0.3, 0.08], [-2.65, 0.75, 0.12], [-2.45, 1.05, 0.15], [-1.9, 1.15, 0], [2.65, 1.15, 0], [2.65, 0.3, 0.05]],
    cabin: [[-1.98, 1.1], [-1.35, 2.22, 0.12], [-1.1, 2.5, 0.2], [2.64, 2.5, 0.06], [2.64, 1.1]],
    glassY: [1.22, 2.1], glassZ: [-99, -0.95], pillars: [], head: [-2.65, 0.85, 0.66], tail: [2.65, 1.0, 0.88], inset: 0.03, tallTail: true,
  },
};

function buildProfiledCar(kind, color, extra) {
  const S = CAR_SPECS[kind];
  const { L, W, H, wb, fo, wr, yb } = S, hw = W / 2, zf = -L / 2, zr = L / 2;
  const ax1 = zf + fo, ax2 = ax1 + wb, aR = wr + 0.06;
  const kit = new Kit(), group = new THREE.Group();
  const lower = roundPoly([...S.top, ...arch(ax2, wr, aR, yb, 6), ...arch(ax1, wr, aR, yb, 6)], 2);
  kit.add('body', extrudeYZ(lower, -hw, hw, 0.07, 1), color);
  const cw = hw - (S.inset ?? 0.07);
  const cabin = roundPoly(S.cabin, 3);
  kit.add('body', extrudeYZ(cabin, -cw, cw, 0.08, 1), extra.roof || color);
  const gz = S.glassZ || [-99, 99];
  const gp = inflateU(clipPoly(cabin, gz[0], gz[1], S.glassY[0], S.glassY[1]), 0.015);
  kit.add('glass', extrudeYZ(gp, -cw - 0.012, cw + 0.012, 0.08, 1), GLASS_DARK);
  for (const pz of S.pillars) for (const s of [-1, 1]) kit.boxMM('body', extra.roof || color, s * (cw + 0.015) - 0.012, s * (cw + 0.015) + 0.012, S.glassY[0], S.glassY[1] + 0.02, pz - 0.05, pz + 0.05);
  // bumpers
  kit.add('body', extrudeYZ(inflateU(clipPoly(lower, -99, zf + 0.35, yb, yb + 0.2), 0.012), -hw - 0.01, hw + 0.01, 0.07, 1), extra.bumper || '#2a2a2a');
  kit.add('body', extrudeYZ(inflateU(clipPoly(lower, zr - 0.35, 99, yb, yb + 0.2), 0.012), -hw - 0.01, hw + 0.01, 0.07, 1), extra.bumper || '#2a2a2a');
  // lights
  if (S.head) for (const s of [-1, 1]) kit.boxMM('light', HEAD, s * S.head[2] - 0.15, s * S.head[2] + 0.15, S.head[1] - 0.05, S.head[1] + 0.05, zf - 0.02, zf + 0.02);
  if (S.head) kit.boxMM('body', '#141414', -0.38, 0.38, S.head[1] - 0.2, S.head[1] - 0.06, zf - 0.015, zf + 0.02);
  const tl = S.tallTail ? 0.25 : 0.07;
  for (const s of [-1, 1]) kit.boxMM('light', TAIL, s * S.tail[2] - 0.11, s * S.tail[2] + 0.11, S.tail[1] - tl, S.tail[1] + tl, zr - 0.02, zr + 0.02);
  kit.boxMM('body', '#f2c418', -0.25, 0.25, 0.48, 0.6, zr + 0.005, zr + 0.025);
  // wheels
  for (const z of [ax1, ax2]) { archLiner(kit, z, wr, aR, yb, hw - 0.26); for (const s of [-1, 1]) wheel(kit, s * (hw - 0.13), wr, z, wr, 0.22, '#8c8c8c', 12, 0.55); }
  return { kit, group, S, ax1, ax2, hw, cw, zf, zr, lower };
}

function buildLorry(color) {
  const L = 7.5, W = 2.3, H = 3.4, hw = W / 2, zf = -L / 2, zr = L / 2;
  const wr = 0.48, ax1 = zf + 1.25, ax2 = 1.9;
  const kit = new Kit(), group = new THREE.Group();
  kit.boxMM('body', '#1c1c1c', -0.5, 0.5, 0.55, 0.85, zf + 0.3, zr - 0.15); // chassis
  const cab = roundPoly([[zf, 0.62, 0.05], [zf, 2.2, 0], [zf + 0.12, 2.8, 0.25], [-1.75, 2.8, 0.1], [-1.75, 0.62], ...arch(ax1, wr, wr + 0.08, 0.62, 6)], 3);
  kit.add('body', extrudeYZ(cab, -hw, hw, 0.1, 1), color);
  kit.add('glass', extrudeYZ(inflateU(clipPoly(cab, -99, -2.55, 1.6, 2.55), 0.015), -hw - 0.012, hw + 0.012, 0.1, 1), GLASS_DARK);
  kit.boxMM('body', '#2a2a2a', -hw + 0.02, hw - 0.02, 0.42, 0.78, zf - 0.04, zf + 0.25); // bumper
  kit.boxMM('body', '#202020', -0.7, 0.7, 0.95, 1.45, zf - 0.02, zf + 0.02); // grille
  for (const s of [-1, 1]) {
    kit.boxMM('light', HEAD, s * 0.85 - 0.16, s * 0.85 + 0.16, 0.55, 0.68, zf - 0.05, zf - 0.03);
    kit.box('body', '#151515', 0.07, 0.4, 0.15, s * (hw + 0.2), 2.1, zf + 0.25);
    kit.box('body', '#151515', 0.3, 0.04, 0.04, s * (hw + 0.1), 2.3, zf + 0.25);
  }
  // box body
  const boxCol = '#ecebe6';
  kit.add('body', extrudeYZ([[-1.6, 1.02], [-1.6, H], [zr, H], [zr, 1.02]], -hw, hw, 0.03, 1), boxCol);
  kit.boxMM('body', '#9a9a9a', -hw - 0.01, hw + 0.01, 0.95, 1.08, -1.6, zr);
  for (let i = 0; i < 6; i++) kit.boxMM('body', '#b4b4b0', -hw + 0.1, hw - 0.1, 1.3 + i * 0.35, 1.32 + i * 0.35, zr + 0.002, zr + 0.012);
  for (const s of [-1, 1]) {
    kit.boxMM('body', '#5a5a5a', s * hw - 0.03, s * hw + 0.03, 0.5, 0.56, ax1 + 0.7, ax2 - 0.65); // side guard
    kit.boxMM('body', '#5a5a5a', s * hw - 0.03, s * hw + 0.03, 0.75, 0.81, ax1 + 0.7, ax2 - 0.65);
    kit.boxMM('body', '#141414', s * (hw - 0.3) - 0.3, s * (hw - 0.3) + 0.3, 1.0, 1.04, ax2 - 0.6, ax2 + 0.6); // mudguard
    kit.boxMM('light', TAIL, s * (hw - 0.25) - 0.15, s * (hw - 0.25) + 0.15, 0.62, 0.78, zr - 0.12, zr - 0.08);
  }
  kit.boxMM('body', '#1c1c1c', -hw + 0.05, hw - 0.05, 0.55, 0.62, zr - 0.15, zr - 0.08);
  kit.boxMM('body', '#f2c418', -0.25, 0.25, 0.45, 0.6, zr - 0.08, zr - 0.06);
  for (const s of [-1, 1]) {
    wheel(kit, s * (hw - 0.2), wr, ax1, wr, 0.3, '#8c8c8c', 12, 0.55);
    wheel(kit, s * (hw - 0.3), wr, ax2, wr, 0.55, '#8c8c8c', 12, 0.55);
  }
  kit.build(group, 'gloss');
  group.userData.dims = { length: L, width: W, height: H };
  return group;
}

/**
 * Low-poly traffic vehicle.
 * @param {'hatch'|'saloon'|'cab'|'van'|'lorry'|'police'} kind
 * @param {string} [color] hex
 */
export function createCar(kind = 'hatch', color) {
  let group;
  if (kind === 'lorry') {
    group = buildLorry(color || pick(['#f2f2ef', '#2a4c8a', '#c23b22', '#2f6b3c', '#e0b021', '#3a3a3a']));
  } else if (kind === 'police') {
    const base = color || '#f3f4f2';
    const r = buildProfiledCar('saloon', base, {});
    const { kit, group: g, hw, zf, zr, cw } = r;
    // battenburg-style checks along both sides (two rows), clipped to the body outline
    const n = 12, z0 = zf + 0.08, z1 = zr - 0.08, step = (z1 - z0) / n;
    const lowerP = r.lower;
    for (let i = 0; i < n; i++) {
      for (let row = 0; row < 2; row++) {
        const c = (i + row) % 2 ? '#1c3fa8' : '#f4e21a';
        const y0 = 0.5 + row * 0.2;
        const poly = clipPoly(lowerP, z0 + i * step, z0 + (i + 1) * step, y0, y0 + 0.2);
        if (poly.length < 3) continue;
        for (const s of [-1, 1]) {
          const g = new THREE.ShapeGeometry(new THREE.Shape(poly.map(p => new THREE.Vector2(s > 0 ? -p[0] : p[0], p[1]))));
          g.rotateY(s * Math.PI / 2);
          g.translate(s * (hw + 0.004), 0, 0);
          kit.add('body', g, c);
        }
      }
    }
    // roof light bar
    kit.boxMM('body', '#202020', -0.6, 0.6, 1.45, 1.5, -0.05, 0.25);
    kit.boxMM('light', '#2a6bff', -0.58, -0.08, 1.5, 1.6, -0.03, 0.23);
    kit.boxMM('light', '#2a6bff', 0.08, 0.58, 1.5, 1.6, -0.03, 0.23);
    kit.boxMM('light', '#ffffff', -0.08, 0.08, 1.5, 1.58, -0.03, 0.23);
    void cw;
    kit.build(g, 'gloss');
    g.userData.dims = { length: r.S.L, width: r.S.W, height: 1.6 };
    group = g;
  } else {
    const k = CAR_SPECS[kind] ? kind : 'hatch';
    const def = k === 'cab' ? '#0d0d0e' : k === 'van' ? '#f1f1ee' : pick(CAR_COLOURS);
    const col = color || def;
    const r = buildProfiledCar(k, col, {});
    const { kit, group: g, hw, zf, S } = r;
    let height = S.H;
    if (k === 'cab') {
      // chrome grille, round headlamps, bumpers
      kit.boxMM('body', '#c8c8c8', -0.42, 0.42, 0.5, 0.88, zf - 0.02, zf + 0.05);
      for (let i = 0; i < 5; i++) kit.boxMM('body', '#2a2a2a', -0.38, 0.38, 0.55 + i * 0.065, 0.58 + i * 0.065, zf - 0.03, zf);
      for (const s of [-1, 1]) {
        kit.add('body', cylZ(0.12, 0.08, 10, s * 0.66, 0.8, zf + 0.02), '#c8c8c8');
        kit.add('light', cylZ(0.095, 0.04, 10, s * 0.66, 0.8, zf - 0.02), HEAD);
        kit.boxMM('light', AMBER, s * 0.66 - 0.06, s * 0.66 + 0.06, 0.55, 0.62, zf - 0.02, zf + 0.04);
      }
      kit.boxMM('body', '#c8c8c8', -hw + 0.05, hw - 0.05, 0.3, 0.42, zf - 0.04, zf + 0.1);
      const sign = new THREE.BoxGeometry(0.44, 0.13, 0.16);
      const m = new THREE.Mesh(sign, taxiSignMat());
      m.position.set(0, 1.82 + 0.065, -0.35);
      m.name = 'taxiSign';
      g.add(m);
      height = 1.95;
    } else if (k === 'van') {
      for (const s of [-1, 1]) kit.boxMM('body', '#2a2a2a', s * (hw - 0.02) - 0.01, s * (hw - 0.02) + 0.01, 1.2, 1.22, -0.6, 2.4);
      kit.boxMM('body', '#2a2a2a', -0.01, 0.01, 0.45, 2.4, r.zr + 0.0, r.zr + 0.02);
      for (const s of [-1, 1]) { kit.box('body', '#151515', 0.06, 0.25, 0.14, s * (hw + 0.14), 1.75, -1.75); kit.box('body', '#151515', 0.18, 0.03, 0.03, s * (hw + 0.06), 1.7, -1.75); }
    } else {
      for (const s of [-1, 1]) kit.box('body', col, 0.12, 0.08, 0.12, s * (hw + 0.04), 1.0, S.cabin[0][0] + 0.25);
    }
    kit.build(g, 'gloss');
    g.userData.dims = { length: S.L, width: S.W, height };
    group = g;
  }
  group.name = 'car_' + kind;
  group.userData.kind = kind;
  return group;
}

// ---------------------------------------------------------------------------
// Cyclist
// ---------------------------------------------------------------------------
const JERSEYS = ['#d9ff2e', '#ff7a1a', '#1e88e5', '#e53935', '#43a047', '#8e24aa', '#ffd400', '#00bcd4'];
export function createCyclist(color) {
  const jersey = color || pick(JERSEYS);
  const kit = new Kit(), group = new THREE.Group();
  const frame = pick(['#202020', '#b0b4ba', '#1b4f8a', '#a32020', '#2e6b3a']);
  const wy = 0.34, wz = 0.53;
  for (const z of [-wz, wz]) {
    const t = new THREE.TorusGeometry(0.33, 0.022, 4, 16); t.rotateY(Math.PI / 2); t.translate(0, wy, z);
    kit.add('body', t, '#141414');
    kit.add('body', cylX(0.03, 0.1, 6, 0, wy, z), '#888');
  }
  const R = [0, wy, wz], F = [0, wy, -wz], BB = [0, 0.3, 0.06], ST = [0, 0.86, 0.2], HT = [0, 0.88, -0.36], HB = [0, 0.68, -0.42];
  for (const [a, b] of [[R, BB], [R, ST], [BB, ST], [ST, HT], [BB, HB], [HB, HT]]) kit.add('body', cylBetween(a, b, 0.02, 5), frame);
  kit.add('body', cylBetween(HB, F, 0.016, 5), '#333');
  kit.add('body', cylBetween(HT, [0, 0.98, -0.42], 0.016, 5), '#333');
  kit.add('body', cylX(0.016, 0.46, 5, 0, 0.98, -0.43), '#333');
  kit.box('body', '#1a1a1a', 0.12, 0.05, 0.26, 0, 0.9, 0.22);
  // rider
  const skin = pick(['#f1c7a5', '#d9a47a', '#a8714a', '#6b4128', '#e8b896']);
  const legs = '#1c1c22';
  const hip = [0, 0.97, 0.16], sh = [0, 1.42, -0.2];
  kit.add('body', cylBetween(hip, sh, 0.15, 7, 0.17), jersey);
  kit.add('body', sphere(0.105, 0, 1.6, -0.3, 8, 6), skin);
  kit.add('body', sphere(0.13, 0, 1.62, -0.29, 8, 4, 0.9, Math.PI / 2), pick(['#f5f5f5', '#202020', '#e53935', '#1e88e5', '#ffd400']));
  for (const s of [-1, 1]) {
    const shoulder = [s * 0.19, 1.4, -0.18], hand = [s * 0.21, 0.99, -0.43], elbow = [s * 0.22, 1.18, -0.36];
    kit.add('body', cylBetween(shoulder, elbow, 0.05, 5), jersey);
    kit.add('body', cylBetween(elbow, hand, 0.04, 5), skin);
    const h = [s * 0.1, 0.96, 0.16], knee = s > 0 ? [0.13, 0.72, -0.18] : [-0.13, 0.86, -0.08], foot = s > 0 ? [0.13, 0.36, -0.02] : [-0.13, 0.26, 0.16];
    kit.add('body', cylBetween(h, knee, 0.075, 6, 0.06), legs);
    kit.add('body', cylBetween(knee, foot, 0.055, 6), legs);
    kit.box('body', '#111', 0.09, 0.07, 0.2, foot[0], foot[1] - 0.03, foot[2] - 0.04);
  }
  kit.add('light', cylZ(0.03, 0.04, 6, 0, 0.92, -0.47), HEAD);
  kit.boxMM('light', TAIL, -0.025, 0.025, 0.78, 0.84, 0.24, 0.27);
  kit.build(group, 'matte');
  group.userData.dims = { length: 1.8, width: 0.6, height: 1.75 };
  group.name = 'cyclist';
  return group;
}

// ---------------------------------------------------------------------------
// Pedestrian
// ---------------------------------------------------------------------------
const SHIRTS = ['#c0392b', '#2c3e50', '#16a085', '#8e44ad', '#d35400', '#7f8c8d', '#f1c40f', '#2980b9', '#ecf0f1', '#27ae60'];
export function createPedestrian(color) {
  const shirt = color || pick(SHIRTS);
  const kit = new Kit(), group = new THREE.Group();
  const skin = pick(['#f1c7a5', '#d9a47a', '#a8714a', '#6b4128', '#e8b896']);
  const trousers = pick(['#1f2a3a', '#2b2b2b', '#4a4036', '#3a4a5a', '#6a6a6a']);
  const hair = pick(['#1a1410', '#4a2e1a', '#8a6a3a', '#bfbfbf', '#2a1a10']);
  for (const s of [-1, 1]) {
    kit.add('body', cylBetween([s * 0.1, 0.06, 0], [s * 0.1, 0.92, 0], 0.065, 6, 0.08), trousers);
    kit.box('body', '#141414', 0.1, 0.08, 0.26, s * 0.1, 0.04, -0.04);
    kit.add('body', cylBetween([s * 0.23, 1.44, 0], [s * 0.26, 0.86, 0.02], 0.045, 5, 0.055), shirt);
    kit.add('body', sphere(0.045, s * 0.26, 0.83, 0.02, 6, 4), skin);
  }
  kit.add('body', cylBetween([0, 0.88, 0], [0, 1.47, 0], 0.17, 8, 0.2), shirt);
  kit.add('body', cylBetween([0, 1.46, 0], [0, 1.53, 0], 0.05, 6), skin);
  kit.add('body', sphere(0.105, 0, 1.6, 0, 10, 8), skin);
  kit.add('body', sphere(0.112, 0, 1.6, 0.012, 10, 4, 1, Math.PI * 0.55), hair);
  kit.build(group, 'matte');
  group.userData.dims = { length: 0.3, width: 0.55, height: 1.7 };
  group.name = 'pedestrian';
  return group;
}
