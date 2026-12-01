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
function ensign(kind) {
  return canvasTex('ensign-' + kind, 160, 280, (c, w, h) => {
    if (kind === 'union') { c.save(); c.translate(w, 0); c.rotate(Math.PI / 2); drawUnionFlag(c, h, w); c.restore(); return; }
    const bg = { white: '#f4f4f4', raf: '#5d8fc7', red: '#b3262e' }[kind];
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    if (kind === 'white') { c.fillStyle = '#c8102e'; c.fillRect(w / 2 - 12, 0, 24, h); c.fillRect(0, h * 0.62 - 12, w, 24); }
    if (kind === 'raf') { for (const [r, col] of [[30, '#012169'], [20, '#ffffff'], [10, '#c8102e']]) { c.fillStyle = col; c.beginPath(); c.arc(w * 0.5, h * 0.7, r, 0, 7); c.fill(); } }
    // union canton (top, hoist side)
    c.save(); c.translate(w / 2, 0); c.beginPath(); c.rect(0, 0, w / 2, h / 2); c.clip(); c.translate(w, 0); c.rotate(Math.PI / 2); drawUnionFlag(c, h / 2, w / 2); c.restore();
  }, { repeat: false });
}
export function createCenotaph() {
  const g = new THREE.Group();
  const parts = [];
  parts.push(bx(3.9, 0.22, 6.2, 0, 0, 0), bx(3.4, 0.22, 5.6, 0, 0.22, 0), bx(2.9, 0.22, 5.0, 0, 0.44, 0));
  // slender tapering pylon (entasis approximated by stacked blocks)
  const n = 12; for (let i = 0; i < n; i++) { const t = i / n; parts.push(bx(2.3 - t * 0.55, 8.1 / n + 0.01, 4.1 - t * 0.85, 0, 0.66 + t * 8.1, 0)); }
  parts.push(bx(1.95, 0.25, 3.45, 0, 8.76, 0)); // cornice
  parts.push(bx(1.55, 0.45, 2.9, 0, 9.0, 0), bx(1.25, 0.3, 2.5, 0, 9.45, 0)); // the empty tomb on top
  const m = merged(parts, portland()); g.add(m);
  // wreaths on the short ends
  const wreath = new THREE.Mesh(new THREE.TorusGeometry(0.45, 0.11, 6, 18), L({ color: 0x2d4a24 }));
  for (const s of [1, -1]) { const w = wreath.clone(); w.position.set(0, 6.6, s * 1.72); g.add(w); }
  // flags hanging from short poles on both long sides: Union, White Ensign, RAF, Red Ensign
  const poleM = L({ color: 0x9a8a60 });
  const kinds = ['white', 'union', 'raf'];
  for (const s of [1, -1]) kinds.concat(s > 0 ? [] : []).forEach((k, i) => {
    const z = (i - 1) * 1.15, x = s * 1.05;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 6), poleM); pole.rotation.z = Math.PI / 2; pole.position.set(x + s * 0.35, 7.9, z); g.add(pole);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 1.9, 1, 4), L({ map: ensign(s > 0 ? k : (k === 'raf' ? 'red' : k)), side: THREE.DoubleSide }));
    f.position.set(x + s * 0.62, 6.95, z); f.rotation.y = Math.PI / 2; g.add(f);
  });
  return g;
}

// Horse Guards (Whitehall front): Palladian Portland stone, three central arches, pediment,
// clock turret with a lead cupola, two wings enclosing a courtyard, mounted sentries in stone boxes.
// Front faces +Z; footprint x∈[-34,34], z∈[-22,12]
function tiledBox(w, h, d, x, y, z, tw = 12, th = 6.4) {
  const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv;
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; let u = uv.getX(i), v = uv.getY(i);
    if (f < 2) { u *= d / tw; v *= h / th; } else if (f > 3) { u *= w / tw; v *= h / th; } else { u = 0.01; v = 0.99; } uv.setXY(i, u, v); }
  g.translate(x, y + h / 2, z); return g.toNonIndexed();
}
export function createHorseGuards() {
  const g = new THREE.Group();
  const fac = L({ map: facadeTexture('portland') });
  const stone = portland();
  const slate = L({ map: slateTexture() });
  // central block + wings + end pavilions
  g.add(merged([
    tiledBox(36, 13, 18, 0, 0, -13),
    tiledBox(14, 11, 26, -25, 0, -9), tiledBox(14, 11, 26, 25, 0, -9),
  ], fac));
  const trim = [];
  trim.push(bx(37, 0.8, 19, 0, 13, -13), bx(15, 0.7, 27, -25, 11, -9), bx(15, 0.7, 27, 25, 11, -9)); // cornices
  // central projecting bay with pediment
  trim.push(bx(16, 13, 1.4, 0, 0, -3.3));
  { const tri = new THREE.Shape(); tri.moveTo(-8.6, 0); tri.lineTo(8.6, 0); tri.lineTo(0, 3.6); tri.lineTo(-8.6, 0);
    const ped = new THREE.ExtrudeGeometry(tri, { depth: 1.6, bevelEnabled: false }); ped.translate(0, 13.6, -4.4); ped.deleteAttribute('uv'); ped.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(ped.attributes.position.count * 2), 2)); trim.push(ped.index ? ped.toNonIndexed() : ped); }
  // clock turret: square stage, octagonal belfry
  trim.push(bx(7, 4.5, 7, 0, 13.8, -12), bx(7.6, 0.5, 7.6, 0, 18.3, -12));
  const oct = new THREE.CylinderGeometry(2.6, 2.8, 3.4, 8); oct.translate(0, 20.5, -12); trim.push(oct.toNonIndexed());
  g.add(merged(trim, stone));
  // roofs
  const r1 = new THREE.CylinderGeometry(0.7071 * 0.3, 0.7071, 1, 4); r1.rotateY(Math.PI / 4);
  const roofs = [];
  for (const [w, d, x, z, y] of [[35, 17, 0, -13, 13.8], [13.5, 25, -25, -9, 11.7], [13.5, 25, 25, -9, 11.7]]) { const r = r1.clone(); r.scale(w, 3, d); r.translate(x, y + 1.5, z); roofs.push(r.toNonIndexed()); }
  g.add(merged(roofs, slate));
  // lead cupola + lantern + vane
  const lead = L({ color: 0x5f6a6e });
  const cup = new THREE.Mesh(new THREE.SphereGeometry(2.7, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), lead); cup.scale.y = 1.25; cup.position.set(0, 22.2, -12); g.add(cup);
  const lan = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 1.6, 8), stone); lan.position.set(0, 26.4, -12); g.add(lan);
  const vane = new THREE.Mesh(new THREE.ConeGeometry(0.4, 1.6, 8), L({ color: 0xc9a43a })); vane.position.set(0, 28, -12); g.add(vane);
  // clock faces on the turret (blue with gold numerals)
  const clockTex = canvasTex('hg-clock', 128, 128, (c) => { c.fillStyle = '#e9e2d0'; c.fillRect(0, 0, 128, 128); c.fillStyle = '#1c2a4a'; c.beginPath(); c.arc(64, 64, 56, 0, 7); c.fill(); c.strokeStyle = '#d4af37'; c.lineWidth = 6; c.stroke(); c.fillStyle = '#d4af37'; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; c.fillRect(64 + Math.cos(a) * 44 - 3, 64 + Math.sin(a) * 44 - 3, 6, 6); } c.lineWidth = 5; c.beginPath(); c.moveTo(64, 64); c.lineTo(64, 26); c.moveTo(64, 64); c.lineTo(90, 72); c.stroke(); }, { repeat: false });
  const cm = L({ map: clockTex });
  for (let k = 0; k < 4; k++) { const c = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), cm); const a = k * Math.PI / 2; c.position.set(Math.sin(a) * 3.52, 16.1, -12 + Math.cos(a) * 3.52); c.rotation.y = a; g.add(c); }
  // three arches through the central bay (dark openings) + Venetian windows above
  const dark = L({ color: 0x15171a });
  for (const x of [-4.6, 0, 4.6]) {
    const sh = new THREE.Shape(); const w = x === 0 ? 3.6 : 2.6, h = x === 0 ? 6 : 5;
    sh.moveTo(-w / 2, 0); sh.lineTo(w / 2, 0); sh.lineTo(w / 2, h - w / 2); sh.absarc(0, h - w / 2, w / 2, 0, Math.PI, false); sh.lineTo(-w / 2, 0);
    const a = new THREE.Mesh(new THREE.ShapeGeometry(sh, 10), dark); a.position.set(x, 0, -2.55); g.add(a);
  }
  // Whitehall screen: low wall with gate piers and two sentry boxes with mounted troopers
  g.add(merged([bx(68, 1.2, 0.8, 0, 0, 10.5), bx(2, 3.2, 2, -6, 0, 10.5), bx(2, 3.2, 2, 6, 0, 10.5)], stone));
  const rails = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), L({ map: canvasTex('hgrail', 64, 128, (c) => { c.clearRect(0, 0, 64, 128); c.fillStyle = '#111'; for (let x = 3; x < 64; x += 10) { c.fillRect(x, 8, 3, 120); c.fillStyle = '#c9a43a'; c.fillRect(x - 1, 2, 5, 8); c.fillStyle = '#111'; } c.fillRect(0, 20, 64, 4); }), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
  rails.material.map.repeat.set(8, 1); rails.position.set(0, 1.1, 10.5); g.add(rails);
  for (const s of [-1, 1]) {
    const bxp = merged([bx(3.2, 4.2, 2.6, s * 11, 0, 9.0), bx(3.6, 0.5, 3.0, s * 11, 4.2, 9.0)], stone); g.add(bxp);
    const niche = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 3.2), dark); niche.position.set(s * 11, 1.75, 10.31); g.add(niche);
    const horse = merged([bx(0.9, 1.0, 2.3, s * 11, 1.0, 10.6), bx(0.45, 0.9, 0.5, s * 11, 1.6, 11.7), bx(0.18, 1.0, 0.18, s * 11 - 0.3, 0, 9.8), bx(0.18, 1.0, 0.18, s * 11 + 0.3, 0, 9.8), bx(0.18, 1.0, 0.18, s * 11 - 0.3, 0, 11.4), bx(0.18, 1.0, 0.18, s * 11 + 0.3, 0, 11.4)], L({ color: 0x1b1310 }));
    g.add(horse);
    const rider = merged([bx(0.6, 0.95, 0.45, s * 11, 2.0, 10.7)], L({ color: s > 0 ? 0xa3171e : 0x1d2a55 })); g.add(rider);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 6), L({ color: 0xdedede })); helm.position.set(s * 11, 3.1, 10.7); g.add(helm);
    const plume = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.5, 6), L({ color: s > 0 ? 0xf2f2f2 : 0xc8102e })); plume.position.set(s * 11, 3.45, 10.65); g.add(plume);
  }
  // gravel courtyard
  const yard = new THREE.Mesh(new THREE.PlaneGeometry(36, 14), L({ color: 0xc9b9a0 })); yard.rotation.x = -Math.PI / 2; yard.position.set(0, 0.03, 3.5); g.add(yard);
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

// The Monument to the Great Fire: fluted Doric column on a carved pedestal, caged viewing
// gallery and a gilded flaming urn (61.5 m)
export function createMonument() {
  const g = new THREE.Group();
  const st = portland();
  const flute = L({ map: canvasTex('flutes', 256, 64, (c, w, h) => { c.fillStyle = '#ddd5c3'; c.fillRect(0, 0, w, h); for (let i = 0; i < 24; i++) { const x = i * w / 24; const gr = c.createLinearGradient(x, 0, x + w / 24, 0); gr.addColorStop(0, 'rgba(0,0,0,0.25)'); gr.addColorStop(0.5, 'rgba(255,255,255,0.15)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)'); c.fillStyle = gr; c.fillRect(x, 0, w / 24, h); } c.fillStyle = 'rgba(60,50,40,0.08)'; for (let i = 0; i < 40; i++) c.fillRect(Math.random() * w, Math.random() * h, 2, 12); }) });
  flute.map.repeat.set(1, 6);
  const relief = L({ map: canvasTex('monrelief', 256, 256, (c, w, h) => { c.fillStyle = '#d9d1bf'; c.fillRect(0, 0, w, h); c.fillStyle = 'rgba(0,0,0,0.18)'; c.fillRect(24, 40, w - 48, h - 64); c.fillStyle = '#e8e1d0'; c.fillRect(30, 46, w - 60, h - 76); c.fillStyle = 'rgba(70,60,45,0.45)'; for (let i = 0; i < 30; i++) { c.beginPath(); c.ellipse(40 + Math.random() * (w - 80), 60 + Math.random() * (h - 110), 6 + Math.random() * 14, 10 + Math.random() * 22, Math.random() * 3, 0, 7); c.fill(); } c.fillStyle = 'rgba(0,0,0,0.25)'; c.fillRect(0, h - 14, w, 4); }) });
  g.add(merged([bx(9, 0.7, 9), bx(9.6, 0.5, 9.6, 0, 11.6, 0), bx(8, 0.8, 8, 0, 12.1, 0)], st));
  const ped = new THREE.Mesh(new THREE.BoxGeometry(7.2, 10.9, 7.2), relief); ped.position.y = 0.7 + 5.45; g.add(ped);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(2.0, 2.4, 37.5, 24, 1, true), flute); col.position.y = 12.9 + 18.75; g.add(col);
  const torus = new THREE.Mesh(new THREE.TorusGeometry(2.45, 0.25, 8, 24), st); torus.rotation.x = Math.PI / 2; torus.position.y = 13.1; g.add(torus);
  g.add(merged([bx(6.2, 1.4, 6.2, 0, 50.4, 0), bx(5.2, 0.6, 5.2, 0, 51.8, 0)], st)); // Doric capital + abacus (gallery floor)
  // caged gallery railing
  const cage = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.6, 2.6, 16, 1, true), L({ map: canvasTex('cage', 128, 64, (c) => { c.clearRect(0, 0, 128, 64); c.fillStyle = '#121212'; for (let x = 0; x < 128; x += 8) c.fillRect(x, 0, 2, 64); c.fillRect(0, 0, 128, 3); c.fillRect(0, 30, 128, 2); c.fillRect(0, 61, 128, 3); }), transparent: true, alphaTest: 0.5, side: THREE.DoubleSide }));
  cage.material.map.repeat.set(3, 1); cage.position.y = 53.7; g.add(cage);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.5, 3.2, 16), st); drum.position.y = 54.0; g.add(drum);
  const gold = new THREE.MeshPhongMaterial({ color: 0xd8a83a, emissive: 0x3a2600, shininess: 90, specular: 0xffe9a0 });
  const urn = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), gold); urn.position.y = 56.6; urn.scale.set(1, 0.85, 1); g.add(urn);
  const flames = [];
  for (let i = 0; i < 9; i++) { const a = i / 9 * Math.PI * 2, r = i === 0 ? 0 : 0.6; const fl = new THREE.ConeGeometry(i === 0 ? 0.6 : 0.35, i === 0 ? 3.6 : 2.2, 8); fl.rotateZ((Math.random() - 0.5) * 0.4); fl.translate(Math.cos(a) * r, 57.6 + (i === 0 ? 1.8 : 1.1), Math.sin(a) * r); flames.push(fl.toNonIndexed()); }
  g.add(merged(flames, gold));
  return g;
}

// 30 St Mary Axe ("the Gherkin"): 180 m, widest (~56 m) at about 40% height, rounded glass dome on top.
// Diagrid of diamond glass panels; six dark spiralling bands made of whole diamonds (stepped look).
let gherkinTex = null;
function gherkinTexture() {
  if (gherkinTex) return gherkinTex;
  const W = 2048, H = 2048, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), d = img.data;
  const N = 36, M = 40, TWIST = 0.62; // diamonds around / up, turns of the spiral bands over the height
  const hash = (a, b) => { let h = (a * 374761393 + b * 668265263) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  for (let y = 0; y < H; y++) {
    const v = 1 - (y + 0.5) / H;
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W;
      const A = u * N + v * M, B = u * N - v * M;
      const ia = Math.floor(A), ib = Math.floor(B), fa = A - ia, fb = B - ib;
      const edge = Math.min(fa, 1 - fa, fb, 1 - fb);
      let r, gg, bb;
      if (edge < 0.055) { r = 222; gg = 228; bb = 230; } // white steel diagrid
      else {
        const uc = ((ia + ib + 1) / (2 * N) % 1 + 1) % 1, vc = (ia - ib) / (2 * M);
        const w = uc + vc * TWIST;
        const band = ((w * 6) % 1 + 1) % 1;
        const j = hash(ia, ib) * 0.16 - 0.08;
        if (band < 0.3) { r = 40; gg = 58; bb = 72; } // dark tinted spiral (light wells)
        else { r = 128; gg = 162; bb = 172; }      // pale blue-green glass
        // sky reflection gradient: lighter higher up
        const k = 0.86 + v * 0.22 + j;
        r *= k; gg *= k; bb *= k;
        if (edge < 0.11) { r *= 0.88; gg *= 0.88; bb *= 0.88; } // mullion shadow
      }
      const o = (y * W + x) * 4; d[o] = r; d[o + 1] = gg; d[o + 2] = bb; d[o + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  // faint horizontal floor lines
  g.fillStyle = 'rgba(255,255,255,0.07)'; for (let y = 0; y < H; y += H / 41) g.fillRect(0, y, W, 2);
  gherkinTex = new THREE.CanvasTexture(c); gherkinTex.colorSpace = THREE.SRGBColorSpace; gherkinTex.wrapS = THREE.RepeatWrapping; gherkinTex.anisotropy = 8;
  return gherkinTex;
}
export function createGherkin() {
  const g = new THREE.Group();
  const H = 180, R = 28.2;
  // profile radius as a fraction of R along the height (real building: base ~0.87, max at ~0.4H, domed top)
  const prof = [[0, 0.865], [0.08, 0.92], [0.18, 0.965], [0.28, 0.99], [0.4, 1.0], [0.5, 0.985], [0.6, 0.94], [0.7, 0.86], [0.78, 0.76], [0.85, 0.63], [0.9, 0.5], [0.94, 0.37], [0.97, 0.24], [0.99, 0.11], [1.0, 0.0]];
  const curve = new THREE.SplineCurve(prof.map(([t, r]) => new THREE.Vector2(r, t)));
  const pts = curve.getPoints(90).map(p => new THREE.Vector2(Math.max(0.01, p.x * R), Math.min(1, Math.max(0, p.y)) * H));
  const geo = new THREE.LatheGeometry(pts, 96);
  g.add(new THREE.Mesh(geo, new THREE.MeshPhongMaterial({ map: gherkinTexture(), shininess: 90, specular: 0x6f8590 })));
  // dark lens cap at the very top
  const cap = new THREE.Mesh(new THREE.SphereGeometry(3.4, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshPhongMaterial({ color: 0x1d2a33, shininess: 120 }));
  cap.scale.y = 0.55; cap.position.y = H - 1.2; g.add(cap);
  // plaza + entrance canopies
  const plaza = new THREE.Mesh(new THREE.CircleGeometry(38, 48), L({ color: 0xbdb6a8 })); plaza.rotation.x = -Math.PI / 2; plaza.position.y = 0.06; g.add(plaza);
  for (let k = 0; k < 3; k++) { const a = k * 2.1; const cny = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, 3), L({ color: 0x2a3036 })); cny.position.set(Math.sin(a) * (R * 0.865 + 1.4), 4.2, Math.cos(a) * (R * 0.865 + 1.4)); cny.rotation.y = a; g.add(cny); }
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
