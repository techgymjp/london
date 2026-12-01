// Extra street-level landmarks and furniture: Cenotaph, Horse Guards, Downing Street gates,
// The Monument, 30 St Mary Axe ("the Gherkin"), Keep Left bollard.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { canvasTex, stoneTexture, facadeTexture, slateTexture } from './textures.js';
import { drawUnionFlag } from './city.js';

const L = (o) => new THREE.MeshLambertMaterial(o);
const portland = () => L({ map: stoneTexture('#e1dacb', 'portland-x') });
function merged(list, mat) { const g = mergeGeometries(list.map(x => x.index ? x.toNonIndexed() : x)); return new THREE.Mesh(g, mat); }
function bx(w, h, d, x = 0, y = 0, z = 0) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y + h / 2, z); return g; }

// The Cenotaph sits on an island in the middle of Whitehall. Long axis along Z.
export function createCenotaph() {
  const g = new THREE.Group();
  const parts = [];
  parts.push(bx(4.4, 0.25, 9, 0, 0, 0), bx(3.6, 0.3, 8.2, 0, 0.25, 0), bx(2.9, 0.3, 7.4, 0, 0.55, 0));
  // tapering pylon (entasis approximated by stacked boxes)
  const n = 8; for (let i = 0; i < n; i++) { const t = i / n; parts.push(bx(2.3 - t * 0.5, 9.2 / n + 0.01, 4.6 - t * 0.9, 0, 0.85 + t * 9.2, 0)); }
  parts.push(bx(1.9, 0.5, 3.8, 0, 10.0, 0), bx(1.5, 0.35, 3.0, 0, 10.5, 0)); // tomb on top
  const m = merged(parts, portland()); g.add(m);
  // wreaths
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.1, 6, 16), L({ color: 0x2d4a24 }));
  for (const s of [1, -1]) { const w = wreath.clone(); w.position.set(s * 1.16, 6.5, 0); w.rotation.y = Math.PI / 2; g.add(w); }
  // flags hanging on both long sides (Union Flag, RAF, RN ensigns approximated by the Union Flag)
  const fm = L({ map: canvasTex('unionflag', 240, 120, drawUnionFlag, { repeat: false }), side: THREE.DoubleSide });
  for (const s of [1, -1]) for (const z of [-1.4, 0, 1.4]) {
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.2), fm); f.position.set(s * 1.2, 7.6, z); f.rotation.y = Math.PI / 2; g.add(f);
  }
  return g;
}

// Horse Guards (Whitehall front): Palladian Portland stone with central clock cupola, arch and sentry boxes.
// Front faces +Z, footprint x∈[-32,32], z∈[-14,6]
export function createHorseGuards() {
  const g = new THREE.Group();
  const fac = L({ map: facadeTexture('portland') });
  const tex = fac.map.clone(); tex.needsUpdate = true; tex.repeat.set(1, 1); fac.map = tex;
  const body = new THREE.Mesh(new THREE.BoxGeometry(64, 13, 20), fac);
  body.geometry.translate(0, 6.5, -4);
  const uv = body.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 64 / 12, uv.getY(i) * 13 / 6.4);
  g.add(body);
  const stone = portland();
  const parts = [bx(66, 0.8, 21, 0, 13, -4), bx(22, 4, 22, 0, 13.8, -4), bx(24, 0.6, 23, 0, 17.8, -4)];
  // central clock tower
  parts.push(bx(7, 6, 7, 0, 18.4, -4), bx(5, 3, 5, 0, 24.4, -4));
  g.add(merged(parts, stone));
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.4, 5, 8), L({ map: slateTexture() })); roof.position.set(0, 29.9, -4); g.add(roof);
  const clockTex = canvasTex('hg-clock', 128, 128, (c) => { c.fillStyle = '#1c2a4a'; c.beginPath(); c.arc(64, 64, 60, 0, 7); c.fill(); c.strokeStyle = '#d4af37'; c.lineWidth = 6; c.stroke(); c.fillStyle = '#d4af37'; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.fillRect(64 + Math.cos(a) * 48 - 3, 64 + Math.sin(a) * 48 - 3, 6, 6); } c.strokeStyle = '#d4af37'; c.lineWidth = 5; c.beginPath(); c.moveTo(64, 64); c.lineTo(64, 24); c.moveTo(64, 64); c.lineTo(92, 70); c.stroke(); }, { repeat: false });
  const clock = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24), L({ map: clockTex })); clock.position.set(0, 21.5, -0.45); g.add(clock);
  // central arch (dark opening)
  const arch = new THREE.Mesh(new THREE.PlaneGeometry(5, 7), L({ color: 0x1a1a1a })); arch.position.set(0, 3.5, 6.02); g.add(arch);
  // pavilions
  g.add(merged([bx(10, 15, 12, -27, 0, 0), bx(10, 15, 12, 27, 0, 0)], stone));
  // sentry boxes with mounted troopers (red/blue capes)
  for (const s of [-1, 1]) {
    const box = merged([bx(3, 3.6, 2.4, s * 8, 0, 8.2), bx(3.4, 0.4, 2.8, s * 8, 3.6, 8.2)], L({ color: 0xece6d6 })); g.add(box);
    const horse = merged([bx(0.9, 1.0, 2.3, s * 8, 1.1, 8.6), bx(0.5, 0.9, 0.5, s * 8, 1.7, 9.7), bx(0.18, 1.1, 0.18, s * 8 - 0.3, 0, 7.7), bx(0.18, 1.1, 0.18, s * 8 + 0.3, 0, 7.7), bx(0.18, 1.1, 0.18, s * 8 - 0.3, 0, 9.5), bx(0.18, 1.1, 0.18, s * 8 + 0.3, 0, 9.5)], L({ color: 0x1b1310 }));
    g.add(horse);
    const rider = merged([bx(0.55, 0.9, 0.45, s * 8, 2.1, 8.8)], L({ color: s > 0 ? 0xa3171e : 0x1d2a55 })); g.add(rider);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), L({ color: 0xd8d8d8 })); helm.position.set(s * 8, 3.15, 8.8); g.add(helm);
  }
  return g;
}

// Security gates across Downing Street. Spans X (road width w), faces +Z.
export function createDowningGates(w = 23) {
  const g = new THREE.Group();
  const railTex = canvasTex('dsgate', 64, 256, (c) => { c.clearRect(0, 0, 64, 256); c.fillStyle = '#0c0c0c'; for (let x = 4; x < 64; x += 16) { c.fillRect(x, 10, 5, 246); c.beginPath(); c.moveTo(x - 3, 14); c.lineTo(x + 2.5, 0); c.lineTo(x + 8, 14); c.fill(); } c.fillRect(0, 40, 64, 6); c.fillRect(0, 230, 64, 6); });
  railTex.repeat.set(w / 1.2, 1);
  const rails = new THREE.Mesh(new THREE.PlaneGeometry(w, 3.2), L({ map: railTex, transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
  rails.position.y = 1.6; g.add(rails);
  const posts = merged([bx(0.5, 3.6, 0.5, -w / 2, 0, 0), bx(0.5, 3.6, 0.5, w / 2, 0, 0), bx(0.5, 3.6, 0.5, -3.5, 0, 0), bx(0.5, 3.6, 0.5, 3.5, 0, 0)], L({ color: 0x111111 }));
  g.add(posts);
  // police officer
  const cop = merged([bx(0.5, 1.2, 0.35, 5, 0, 1.2), bx(0.45, 0.55, 0.3, 5, 1.2, 1.2)], L({ color: 0x14182a })); g.add(cop);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.4, 8), L({ color: 0x14182a })); hat.position.set(5, 2.15, 1.2); g.add(hat);
  return g;
}

// The Monument to the Great Fire: fluted Doric column with a gilded flaming urn (61.5 m)
export function createMonument() {
  const g = new THREE.Group();
  const st = portland();
  const parts = [bx(8.5, 0.6, 8.5), bx(7.2, 11, 7.2, 0, 0.6, 0), bx(8, 0.8, 8, 0, 11.6, 0)];
  const col = new THREE.CylinderGeometry(2.1, 2.5, 38, 24); col.translate(0, 12.4 + 19, 0); parts.push(col);
  parts.push(bx(6, 1.2, 6, 0, 50.4, 0), bx(4.2, 1.2, 4.2, 0, 51.6, 0));
  const drum = new THREE.CylinderGeometry(1.5, 1.6, 3.6, 16); drum.translate(0, 54.6, 0); parts.push(drum);
  g.add(merged(parts, st));
  // balcony railing
  const rail = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.9, 6.2), L({ color: 0x1a1a1a, wireframe: true })); rail.position.y = 52.3; g.add(rail);
  const gold = new THREE.MeshPhongMaterial({ color: 0xd4a537, emissive: 0x3a2600, shininess: 80 });
  const urn = new THREE.Mesh(new THREE.SphereGeometry(1.2, 14, 10), gold); urn.position.y = 57.6; urn.scale.y = 0.9; g.add(urn);
  const flames = new THREE.Mesh(new THREE.ConeGeometry(1.0, 3.2, 10, 1, false), gold); flames.position.y = 60.2; g.add(flames);
  return g;
}

// 30 St Mary Axe: bullet-shaped glass tower with spiralling dark bands (180 m)
export function createGherkin() {
  const g = new THREE.Group();
  const pts = [];
  for (let i = 0; i <= 24; i++) { const t = i / 24; const y = t * 180; const r = 24 * Math.sin(Math.PI * (0.18 + 0.82 * t)) * (t < 0.15 ? 0.85 + t : 1) * (1 - Math.pow(t, 6) * 0.95); pts.push(new THREE.Vector2(Math.max(0.5, r), y)); }
  const geo = new THREE.LatheGeometry(pts, 48);
  const tex = canvasTex('gherkin', 512, 512, (c, w, h) => {
    c.fillStyle = '#6f8aa0'; c.fillRect(0, 0, w, h);
    // diamond grid
    c.strokeStyle = 'rgba(230,240,245,0.55)'; c.lineWidth = 2;
    for (let i = -16; i < 32; i++) { c.beginPath(); c.moveTo(i * 32, 0); c.lineTo(i * 32 + h, h); c.stroke(); c.beginPath(); c.moveTo(i * 32, h); c.lineTo(i * 32 + h, 0); c.stroke(); }
    // dark spiral bands
    c.strokeStyle = 'rgba(30,45,60,0.75)'; c.lineWidth = 26;
    for (let k = 0; k < 6; k++) { c.beginPath(); c.moveTo(k * w / 6 - h * 0.6, h); c.lineTo(k * w / 6 + h * 0.0, 0); c.stroke(); c.beginPath(); c.moveTo(k * w / 6 - h * 0.6 + w, h); c.lineTo(k * w / 6 + w, 0); c.stroke(); }
    for (let y = 0; y < h; y += 10) { c.fillStyle = 'rgba(255,255,255,0.06)'; c.fillRect(0, y, w, 1); }
  });
  tex.wrapS = THREE.RepeatWrapping; tex.repeat.set(2, 3);
  g.add(new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ map: tex, shininess: 70, specular: 0x556677 })));
  return g;
}

// Keep Left bollard (illuminated blue sign) — front faces +Z
let klMat;
export function createKeepLeft() {
  klMat = klMat || L({ map: canvasTex('keepleft', 128, 128, (c) => { c.fillStyle = '#f4f4f4'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#1f5fbf'; c.beginPath(); c.arc(64, 64, 54, 0, 7); c.fill(); c.strokeStyle = '#fff'; c.lineWidth = 14; c.beginPath(); c.moveTo(88, 34); c.lineTo(46, 80); c.stroke(); c.fillStyle = '#fff'; c.beginPath(); c.moveTo(30, 96); c.lineTo(36, 60); c.lineTo(66, 88); c.fill(); }, { repeat: false }), emissive: 0x222222 });
  const g = new THREE.Group();
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 1.0, 12), L({ color: 0xf2f2f2 })); post.position.y = 0.5; g.add(post);
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), klMat); sign.position.set(0, 1.35, 0.03); g.add(sign);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.62, 0.05), L({ color: 0xdddddd })); back.position.set(0, 1.35, 0); g.add(back);
  return g;
}
