// Player bus: kinematic bicycle model (rear axle follows heading => rear wheels cut inside on turns)
// plus the upper-deck interior seen from the front seat.
import * as THREE from 'three';
import * as TX from './textures.js';
import { People } from './people.js';

export const BUS_SPECS = {
  modern: { length: 11.2, width: 2.55, wheelbase: 5.9, front: 2.55, maxSpeed: 14, accel: 1.45, brake: 4.6, steerMax: 0.6, capacity: 80, upperRows: 10, label: 'Modern' },
  routemaster: { length: 8.4, width: 2.44, wheelbase: 5.13, front: 0.95, maxSpeed: 13, accel: 1.25, brake: 4.2, steerMax: 0.66, capacity: 64, upperRows: 8, label: 'Routemaster' },
  vintage: { length: 7.9, width: 2.3, wheelbase: 4.9, front: 0.75, maxSpeed: 11, accel: 1.05, brake: 3.8, steerMax: 0.66, capacity: 52, upperRows: 7, label: 'Vintage' },
  special: { length: 11.2, width: 2.55, wheelbase: 5.9, front: 2.55, maxSpeed: 15, accel: 1.75, brake: 4.9, steerMax: 0.6, capacity: 80, upperRows: 10, label: 'Special' },
};

const INTERIOR = {
  modern: { floor: 2.28, ceil: 4.28, winB: 2.92, winT: 4.12, sideB: 3.0, sideT: 3.98, frontInset: 0.08, panel: 0xd9dcdf, ceilC: 0xeeeeee, ledge: 0x2c2f33, rail: 0xf2c200, moq: 'modern', twin: false, ibus: true },
  special: { floor: 2.28, ceil: 4.28, winB: 2.92, winT: 4.12, sideB: 3.0, sideT: 3.98, frontInset: 0.08, panel: 0x2b2440, ceilC: 0xf2ead2, ledge: 0x1a1626, rail: 0xd4af37, moq: 'special', twin: false, ibus: true },
  routemaster: { floor: 2.3, ceil: 4.18, winB: 3.08, winT: 3.86, sideB: 3.08, sideT: 3.8, frontInset: 0.22, panel: 0x6b1f24, ceilC: 0xe9d9a0, ledge: 0x5a1a1e, rail: 0xc9c9c9, moq: 'routemaster', twin: true, ibus: false },
  vintage: { floor: 2.25, ceil: 4.08, winB: 3.12, winT: 3.78, sideB: 3.12, sideT: 3.74, frontInset: 0.25, panel: 'wood', ceilC: 0xf1e6c8, ledge: 'wood', rail: 0xc8a050, moq: 'vintage', twin: true, ibus: false },
};

export class Bus {
  constructor(type = 'modern', livery = 'red') {
    this.type = type; this.livery = livery;
    this.spec = { ...BUS_SPECS[type] };
    const s = this.spec;
    s.rear = s.length - s.front - s.wheelbase; // rear overhang
    this.x = 0; this.z = 0; this.yaw = 0; this.v = 0; this.steer = 0; this.reverse = false;
    this.aLong = 0; this.aLat = 0; this.yawRate = 0;
    this.group = new THREE.Group();
    this.head = new THREE.Object3D();
    this.look = { yaw: 0, pitch: -0.1 };
    this.sway = { roll: 0, pitch: 0, rv: 0, pv: 0, bump: 0 };
    this.interior = new THREE.Group();
    this.group.add(this.interior);
    this.buildInterior();
    this.group.add(this.head);
    this.grip = 1;
  }
  // centre of the body from the rear axle position
  get fx() { return -Math.sin(this.yaw); }
  get fz() { return -Math.cos(this.yaw); }
  centre() { const s = this.spec, off = s.wheelbase + s.front - s.length / 2; return { x: this.x + this.fx * off, z: this.z + this.fz * off }; }
  frontPoint() { const s = this.spec, off = s.wheelbase + s.front; return { x: this.x + this.fx * off, z: this.z + this.fz * off }; }
  // place so that the front bumper is at (x,z) heading (dx,dz)
  placeFront(x, z, dx, dz) {
    this.yaw = Math.atan2(-dx, -dz);
    const off = this.spec.wheelbase + this.spec.front;
    this.x = x - dx * off; this.z = z - dz * off; this.v = 0; this.steer = 0;
  }
  // local (x right, z back) -> world
  toWorld(lx, lz) { const c = this.centre(), cs = Math.cos(this.yaw), sn = Math.sin(this.yaw); return { x: c.x + lx * cs + lz * sn, z: c.z - lx * sn + lz * cs }; }
  perimeter() {
    const s = this.spec, hw = s.width / 2, hl = s.length / 2;
    const zr = hl - s.rear, zf = -hl + s.front;
    return [
      { lx: -hw, lz: -hl, tag: 'fl' }, { lx: hw, lz: -hl, tag: 'fr' }, { lx: 0, lz: -hl, tag: 'f' },
      { lx: -hw, lz: zf, tag: 'wheel-fl' }, { lx: hw, lz: zf, tag: 'wheel-fr' },
      { lx: -hw, lz: 0, tag: 'l' }, { lx: hw, lz: 0, tag: 'r' },
      { lx: -hw, lz: zr, tag: 'wheel-rl' }, { lx: hw, lz: zr, tag: 'wheel-rr' },
      { lx: -hw, lz: hl, tag: 'rl' }, { lx: hw, lz: hl, tag: 'rr' },
    ].map(p => ({ ...p, ...this.toWorld(p.lx, p.lz) }));
  }
  // kerb-side door positions (world), slightly outside the bus on the pavement side
  doorPos(which = 'entry') {
    const s = this.spec, hw = s.width / 2 + 0.6, hl = s.length / 2;
    const lz = (this.type === 'modern' || this.type === 'special') ? (which === 'entry' ? -hl + 1.3 : 0.6) : hl - 0.7;
    return this.toWorld(-hw, lz);
  }
  saveState() { return { x: this.x, z: this.z, yaw: this.yaw }; }
  restore(st) { this.x = st.x; this.z = st.z; this.yaw = st.yaw; }

  update(dt, inp, doorsOpen) {
    const s = this.spec;
    // steering (speed sensitive)
    const vmax = s.steerMax / (1 + Math.abs(this.v) * 0.06);
    const target = ((inp.left ? 1 : 0) - (inp.right ? 1 : 0)) * vmax + (inp.steerAxis || 0) * vmax;
    const rate = (Math.sign(target) !== Math.sign(this.steer) || target === 0) ? 1.8 : 1.0;
    const d = target - this.steer; this.steer += Math.sign(d) * Math.min(Math.abs(d), rate * dt);
    // automatic gear change at standstill: hold ↓ to engage reverse, ↑ to go forward again
    this.gearEvent = null;
    const still = Math.abs(this.v) < 0.05;
    // two ways to reverse:
    //  - 'auto': hold BRAKE at a standstill -> BRAKE backs up, ACCELERATE (when stopped) returns to drive
    //  - 'manual': the R button/key -> ACCELERATE backs up, BRAKE brakes (like a real gear lever); R again returns to drive
    if (still && !this.reverse && inp.brake && !inp.throttle) { this.revHold = (this.revHold || 0) + dt; if (this.revHold > 0.45) { this.reverse = true; this.revMode = 'auto'; this.revHold = 0; this.gearEvent = 'R'; } }
    else if (still && this.reverse && this.revMode === 'auto' && inp.throttle && !inp.brake) { this.reverse = false; this.gearEvent = 'D'; }
    else this.revHold = 0;
    if (this.reverse && this.revMode === 'auto') { inp = { ...inp, throttle: inp.brake, brake: inp.throttle, throttleAxis: inp.brakeAxis, brakeAxis: inp.throttleAxis }; }
    // longitudinal
    const prevV = this.v;
    let a;
    const dir = this.reverse ? -1 : 1;
    const sp = Math.abs(this.v);
    if (inp.brake) a = -s.brake * this.grip * (inp.brakeAxis ?? 1);
    else if (inp.throttle && !doorsOpen) a = s.accel * (inp.throttleAxis ?? 1) * (1 - sp / (this.reverse ? 2.5 : s.maxSpeed));
    else a = -0.28 - 0.012 * sp;
    let nsp = sp + a * dt; if (nsp < 0) nsp = 0;
    if (doorsOpen) nsp = 0;
    this.v = nsp * dir;
    this.aLong = (this.v - prevV) / Math.max(dt, 1e-3);
    // kinematics
    this.yawRate = this.v * Math.tan(this.steer) / s.wheelbase;
    this.yaw += this.yawRate * dt;
    this.x += this.fx * this.v * dt; this.z += this.fz * this.v * dt;
    this.aLat = this.v * this.yawRate;
  }

  // apply pose + sway to scene graph
  sync(dt, cam) {
    const c = this.centre();
    this.group.position.set(c.x, 0, c.z); this.group.rotation.y = this.yaw;
    const sw = this.sway;
    // spring-damper body roll/pitch
    const k = 30, damp = 7;
    sw.rv += (-this.aLat * 0.010 - sw.roll) * k * dt - sw.rv * damp * dt; sw.roll += sw.rv * dt;
    sw.pv += (this.aLong * 0.009 - sw.pitch) * k * dt - sw.pv * damp * dt; sw.pitch += sw.pv * dt;
    sw.bump *= Math.exp(-dt * 6);
    const t = performance.now() / 1000, sp = Math.abs(this.v);
    const shake = sw.bump * 0.04;
    const vib = Math.min(sp, 12) * 0.0009;
    this.head.position.set(this.eye.x + Math.sin(t * 23) * shake, this.eye.y + Math.sin(t * 9.1) * vib + Math.sin(t * 31) * shake, this.eye.z);
    this.head.rotation.set(0, 0, 0);
    this.interior.rotation.set(sw.pitch * 0.2, 0, sw.roll * 0.2);
    cam.position.set(0, 0, 0);
    cam.rotation.set(this.look.pitch + sw.pitch + Math.sin(t * 27) * shake * 0.5, this.look.yaw, sw.roll, 'YXZ');
    if (cam.parent !== this.head) this.head.add(cam);
  }

  buildInterior() {
    const s = this.spec, I = { ...INTERIOR[this.type] };
    // exaggerate the top-deck height a little and give a deeper windscreen so you look down on the street
    const LIFT = 0.42;
    for (const k of ['floor', 'ceil', 'winB', 'winT', 'sideB', 'sideT']) I[k] += LIFT;
    I.winB -= 0.28; I.sideB -= 0.12;
    const g = this.interior;
    const L = (o) => new THREE.MeshLambertMaterial(o);
    const wood = TX.woodTexture();
    const panelMat = I.panel === 'wood' ? L({ map: wood }) : L({ color: I.panel });
    const ledgeMat = I.ledge === 'wood' ? L({ map: wood }) : L({ color: I.ledge });
    const ceilMat = L({ color: I.ceilC, side: THREE.DoubleSide });
    const railMat = new THREE.MeshPhongMaterial({ color: I.rail, shininess: 60 });
    const moq = L({ map: TX.moquetteTexture(I.moq) });
    const floorMat = L({ map: TX.floorTexture() });
    const W = s.width - 0.12, hw = W / 2;
    const zF = -s.length / 2 + I.frontInset, zB = s.length / 2 - 0.15;
    const len = zB - zF;
    this.zFront = zF;
    // floor + ceiling
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, len), floorMat); floor.rotation.x = -Math.PI / 2; floor.position.set(0, I.floor, (zF + zB) / 2); g.add(floor);
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(W, len), ceilMat); ceil.rotation.x = Math.PI / 2; ceil.position.set(0, I.ceil, (zF + zB) / 2); g.add(ceil);
    if (this.type === 'modern' || this.type === 'special') { // light strips
      for (const x of [-0.45, 0.45]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, len - 1), new THREE.MeshBasicMaterial({ color: 0xfdfcf4 })); l.position.set(x, I.ceil - 0.012, (zF + zB) / 2 + 0.4); g.add(l); }
    }
    // front wall with window(s)
    const front = new THREE.Shape();
    front.moveTo(-hw, I.floor); front.lineTo(hw, I.floor); front.lineTo(hw, I.ceil); front.lineTo(-hw, I.ceil); front.lineTo(-hw, I.floor);
    const rr = (x0, y0, x1, y1, r) => { const p = new THREE.Path(); p.moveTo(x0 + r, y0); p.lineTo(x1 - r, y0); p.quadraticCurveTo(x1, y0, x1, y0 + r); p.lineTo(x1, y1 - r); p.quadraticCurveTo(x1, y1, x1 - r, y1); p.lineTo(x0 + r, y1); p.quadraticCurveTo(x0, y1, x0, y1 - r); p.lineTo(x0, y0 + r); p.quadraticCurveTo(x0, y0, x0 + r, y0); return p; };
    if (I.twin) {
      const gap = this.type === 'vintage' ? 0.2 : 0.14;
      front.holes.push(rr(-hw + 0.12, I.winB, -gap, I.winT, 0.12), rr(gap, I.winB, hw - 0.12, I.winT, 0.12));
    } else {
      front.holes.push(rr(-hw + 0.04, I.winB, hw - 0.04, I.winT, 0.1));
    }
    const fw = new THREE.Mesh(new THREE.ShapeGeometry(front, 6), L({ color: this.type === 'modern' ? 0x2a2d31 : (I.panel === 'wood' ? 0x5a361c : I.panel), side: THREE.DoubleSide }));
    fw.position.z = zF; g.add(fw);
    // ledge + grab rail across the front
    const ledge = new THREE.Mesh(new THREE.BoxGeometry(W - 0.03, 0.06, 0.32), ledgeMat); ledge.position.set(0, I.winB - 0.03, zF + 0.16); g.add(ledge);
    const ledgeFront = new THREE.Mesh(new THREE.BoxGeometry(W - 0.03, I.winB - 0.07 - I.floor, 0.04), panelMat); ledgeFront.position.set(0, (I.winB - 0.07 + I.floor) / 2, zF + 0.34); g.add(ledgeFront);
    const rail = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, W - 0.1, 10), railMat); rail.rotation.z = Math.PI / 2; rail.position.set(0, I.winB + 0.17, zF + 0.42); g.add(rail);
    for (const x of [-hw + 0.25, -0.05, hw - 0.25]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.2, 6), railMat); b.position.set(x, I.winB + 0.07, zF + 0.38); b.rotation.x = 0.5; g.add(b); }
    // side walls with window strip
    for (const side of [-1, 1]) {
      const sh = new THREE.Shape();
      sh.moveTo(zF, I.floor); sh.lineTo(zB, I.floor); sh.lineTo(zB, I.ceil); sh.lineTo(zF, I.ceil); sh.lineTo(zF, I.floor);
      const pitch = this.type === 'modern' || this.type === 'special' ? 1.55 : 1.05;
      for (let z = zF + 0.08; z < zB - 0.3; z += pitch) sh.holes.push(rr(z, I.sideB, Math.min(z + pitch - 0.14, zB - 0.1), I.sideT, 0.08));
      const m = new THREE.Mesh(new THREE.ShapeGeometry(sh, 4), L({ color: I.panel === 'wood' ? 0x6b4022 : I.panel, side: THREE.DoubleSide }));
      m.rotation.y = -Math.PI / 2 * side; m.position.x = side * hw;
      // ShapeGeometry is in XY; rotate so X -> Z
      m.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      m.scale.x = side > 0 ? -1 : 1; // keep holes aligned to z
      g.add(m);
      // window rail
      const r2 = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, len - 0.4, 6), railMat); r2.rotation.x = Math.PI / 2; r2.position.set(side * (hw - 0.04), I.sideB - 0.06, (zF + zB) / 2); g.add(r2);
    }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W, I.ceil - I.floor), panelMat); back.position.set(0, (I.ceil + I.floor) / 2, zB); back.rotation.y = Math.PI; g.add(back);
    // glass (very faint) on the front
    this.glassMat = new THREE.MeshPhongMaterial({ color: 0xbfd0da, transparent: true, opacity: 0.06, shininess: 100, depthWrite: false });
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(W, I.winT - I.winB), this.glassMat); glass.position.set(0, (I.winT + I.winB) / 2, zF - 0.01); glass.rotation.y = Math.PI; g.add(glass);
    this.glassZ = zF - 0.02; this.glassY = [I.winB, I.winT]; this.glassW = W;
    // seats (double seats both sides; stairwell front-right on modern)
    this.seats = [];
    const seatG = new THREE.BoxGeometry(0.88, 0.14, 0.44), backG = new THREE.BoxGeometry(0.88, 0.62, 0.1);
    const pitchS = 0.8;
    let row = 0;
    for (let z = zF + 0.95; z < zB - 0.5; z += pitchS, row++) {
      for (const side of [-1, 1]) {
        if ((this.type === 'modern' || this.type === 'special') && side === 1 && row >= 2 && row <= 3) continue; // stairwell
        if ((this.type === 'routemaster' || this.type === 'vintage') && side === 1 && z > zB - 1.6) continue; // rear stairs
        const cx = side * (hw - 0.47);
        const seat = new THREE.Mesh(seatG, moq); seat.position.set(cx, I.floor + 0.45, z); g.add(seat);
        const sb = new THREE.Mesh(backG, moq); sb.position.set(cx, I.floor + 0.78, z + 0.24); sb.rotation.x = -0.12; g.add(sb);
        const grab = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.75, 6), railMat); grab.rotation.z = Math.PI / 2; grab.position.set(cx, I.floor + 1.12, z + 0.3); g.add(grab);
        for (const o of [-0.22, 0.22]) this.seats.push({ x: cx + o, z, side, row, taken: false, front: row === 0 && side === -1 && o < 0 });
      }
    }
    // our own seat is taken by the player (front-left, window)
    for (const s of this.seats) if (s.row === 0 || (s.row === 1 && s.side < 0)) s.taken = true; // keep the seats around the viewer clear
    // stairwell railing
    if (this.type === 'modern' || this.type === 'special') {
      const z0 = zF + 0.95 + pitchS * 2 - 0.3, z1 = zF + 0.95 + pitchS * 3 + 0.3;
      const sr = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, z1 - z0, 8), railMat); sr.rotation.x = Math.PI / 2; sr.position.set(hw - 0.95, I.floor + 0.95, (z0 + z1) / 2); g.add(sr);
      for (const z of [z0, z1]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, I.ceil - I.floor, 8), railMat); p.position.set(hw - 0.95, (I.ceil + I.floor) / 2, z); g.add(p); }
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.9, z1 - z0), L({ color: 0x1a1a1a })); hole.rotation.x = -Math.PI / 2; hole.position.set(hw - 0.48, I.floor + 0.02, (z0 + z1) / 2); g.add(hole);
      this.stairTop = { x: hw - 0.5, z: (z0 + z1) / 2 };
    } else {
      this.stairTop = { x: hw - 0.5, z: zB - 0.8 };
      const hole = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.3), L({ color: 0x1a1a1a })); hole.rotation.x = -Math.PI / 2; hole.position.set(hw - 0.48, I.floor + 0.02, zB - 0.8); g.add(hole);
    }
    // vertical poles in aisle
    for (let z = zF + 1.8; z < zB - 1; z += 2.4) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, I.ceil - I.floor, 8), railMat); p.position.set(0.32, (I.ceil + I.floor) / 2, z); g.add(p); }
    // bell pushes (red) on poles
    const bellMat = L({ color: 0xc8102e });
    for (let z = zF + 1.8; z < zB - 1; z += 2.4) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.05), bellMat); b.position.set(0.32, I.floor + 1.2, z - 0.04); g.add(b); }
    // next-stop display
    if (I.ibus) {
      this.ibusCanvas = document.createElement('canvas'); this.ibusCanvas.width = 1024; this.ibusCanvas.height = 160;
      this.ibusTex = new THREE.CanvasTexture(this.ibusCanvas); this.ibusTex.colorSpace = THREE.SRGBColorSpace;
      const d = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.2, 0.06), [L({ color: 0x222 }), L({ color: 0x222 }), L({ color: 0x222 }), L({ color: 0x222 }), new THREE.MeshBasicMaterial({ map: this.ibusTex }), L({ color: 0x222 })]);
      d.position.set(0.15, I.ceil - 0.16, zF + 0.55); g.add(d);
      this.setDisplay('Welcome aboard', '');
    } else {
      // "Route" plate above the window for classic buses
      const plate = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.14), new THREE.MeshLambertMaterial({ map: TX.textTexture('NO SMOKING  •  HOLD TIGHT', { w: 512, h: 80, bg: '#efe6c8', fg: '#5a1a1e', font: 'bold 34px Georgia', key: 'plate' }) }));
      plate.position.set(0, I.ceil - 0.12, zF + 0.03); g.add(plate);
    }
    // eye position: front-left seat
    this.eye = new THREE.Vector3(0, I.floor + 1.14, zF + 1.35); // centre of the front window, looking straight down the road
    this.I = I;
    // upper deck passengers
    this.people = new People(g, 70);
    // rain drops on the front glass
    this.drops = [];
    const dm = new THREE.SpriteMaterial({ map: TX.dropTexture(), transparent: true, depthWrite: false, opacity: 0.8 });
    for (let i = 0; i < 70; i++) { const sp = new THREE.Sprite(dm); sp.visible = false; sp.scale.setScalar(0.012 + Math.random() * 0.018); g.add(sp); this.drops.push({ sp, vy: 0, life: 0 }); }
    // leaves for branch strikes
    this.leaves = [];
    const lm = new THREE.SpriteMaterial({ map: TX.leafTexture(), transparent: true, depthWrite: false });
    for (let i = 0; i < 50; i++) { const sp = new THREE.Sprite(lm); sp.visible = false; g.add(sp); this.leaves.push({ sp, v: new THREE.Vector3(), life: 0 }); }
  }

  setDisplay(line1, line2, flash = false) {
    if (!this.ibusCanvas) return;
    const g = this.ibusCanvas.getContext('2d');
    g.fillStyle = '#080808'; g.fillRect(0, 0, 1024, 160);
    g.fillStyle = flash ? '#ff4a2a' : '#ffb21f'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = 'bold 54px "Courier New", monospace'; g.fillText(line1, 512, line2 ? 52 : 80);
    if (line2) { g.font = 'bold 56px "Courier New", monospace'; g.fillText(line2, 512, 118); }
    // dot-matrix effect
    g.fillStyle = 'rgba(0,0,0,0.35)'; for (let y = 0; y < 160; y += 4) g.fillRect(0, y, 1024, 1); for (let x = 0; x < 1024; x += 4) g.fillRect(x, 0, 1, 160);
    this.ibusTex.needsUpdate = true;
  }

  rainOnGlass(dt, intensity) {
    const zF = this.glassZ + 0.03;
    for (const d of this.drops) {
      if (!d.sp.visible) {
        if (intensity > 0 && Math.random() < intensity * dt * 1.5) {
          d.sp.visible = true; d.life = 3 + Math.random() * 6; d.vy = 0;
          d.sp.position.set((Math.random() - 0.5) * this.glassW, this.glassY[0] + Math.random() * (this.glassY[1] - this.glassY[0]), zF);
        }
        continue;
      }
      d.life -= dt; if (Math.random() < dt * 0.6) d.vy = 0.05 + Math.random() * 0.2;
      d.sp.position.y -= d.vy * dt; d.sp.position.x += this.steer * dt * 0.05 - this.v * 0.0005 * Math.sign(d.sp.position.x) * dt * 10;
      if (d.life <= 0 || d.sp.position.y < this.glassY[0]) d.sp.visible = false;
    }
  }
  branchHit(side) { // side: -1 left, +1 right
    this.sway.bump = 1;
    let n = 0;
    for (const l of this.leaves) {
      if (l.life > 0 || n > 30) continue; n++;
      l.life = 0.8 + Math.random() * 0.8; l.sp.visible = true; l.sp.scale.setScalar(0.12 + Math.random() * 0.15);
      l.sp.position.set(side * (this.glassW / 2 - Math.random() * 0.9), this.glassY[0] + Math.random() * 1.2, this.glassZ - 0.05);
      l.v.set(side * (0.2 + Math.random()), (Math.random() - 0.3) * 0.8, 3 + Math.random() * 4);
    }
  }
  updateFx(dt) {
    for (const l of this.leaves) {
      if (l.life <= 0) continue; l.life -= dt;
      l.sp.position.addScaledVector(l.v, dt);
      // stay outside the cabin: move along the outside of the side windows
      if (l.sp.position.z > this.glassZ + 0.1) l.sp.position.x = Math.sign(l.sp.position.x || 1) * (this.glassW / 2 + 0.1);
      if (l.life <= 0) l.sp.visible = false;
    }
  }
}
