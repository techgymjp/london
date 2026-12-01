// AI traffic (left-hand running, UK signals, roundabout give-way), pedestrians, cyclists and events.
import * as THREE from 'three';
import { polyAt } from './network.js';
import * as V from './vehicles.js';
import { rand } from './textures.js';

const KINDS = [['cab', 0.24], ['saloon', 0.2], ['hatch', 0.18], ['van', 0.12], ['bus', 0.1], ['lorry', 0.05], ['police', 0.03], ['hatch', 0.08]];
const DESTS = [['9', 'ALDWYCH'], ['12', 'OXFORD CIRCUS'], ['24', 'HAMPSTEAD HEATH'], ['38', 'VICTORIA'], ['88', 'CAMDEN TOWN'], ['453', 'MARYLEBONE'], ['15', 'BLACKWALL'], ['139', 'WEST HAMPSTEAD']];

// oriented box overlap (SAT) for 2D boxes {x,z,yaw,hl,hw}
export function obbOverlap(a, b) {
  const axes = [];
  for (const o of [a, b]) { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); axes.push([c, -s], [s, c]); }
  const proj = (o, ax) => { const c = Math.cos(o.yaw), s = Math.sin(o.yaw); const rx = [c, -s], rz = [s, c]; return Math.abs(o.hw * (rx[0] * ax[0] + rx[1] * ax[1])) + Math.abs(o.hl * (rz[0] * ax[0] + rz[1] * ax[1])); };
  for (const ax of axes) {
    const d = Math.abs((b.x - a.x) * ax[0] + (b.z - a.z) * ax[1]);
    if (d > proj(a, ax) + proj(b, ax)) return false;
  }
  return true;
}

export class Traffic {
  constructor(net, scene, city, stage, opts = {}) {
    this.net = net; this.scene = scene; this.city = city; this.stage = stage;
    this.R = rand(Date.now() & 0xffff);
    this.cars = []; this.parked = []; this.peds = []; this.crossers = []; this.statics = [];
    this.group = new THREE.Group(); scene.add(this.group);
    this.target = opts.cars ?? 28;
    this.time = 0;
    // parked cars
    for (const p of city.parked) {
      const kind = this.pick([['saloon', 0.3], ['hatch', 0.35], ['van', 0.15], ['cab', 0.2]]);
      const m = V.createCar(kind); const dims = m.userData.dims;
      const yaw = Math.atan2(-p.dx, -p.dz);
      m.position.set(p.x, 0, p.z); m.rotation.y = yaw; this.group.add(m);
      this.parked.push({ x: p.x, z: p.z, yaw, hl: dims.length / 2, hw: dims.width / 2, v: 0, kind: 'parked', edge: p.edge, mesh: m });
    }
    for (const o of net.obstacles) this.statics.push({ x: o.x, z: o.z, yaw: 0, hl: o.hz, hw: o.hx, kind: o.kind });
    // pavement pedestrians (instanced)
    this.initCrowd();
  }
  pick(list) { let r = this.R(), acc = 0; for (const [k, w] of list) { acc += w; if (r <= acc) return k; } return list[0][0]; }

  makeCar(kind) {
    let mesh, dims;
    if (kind === 'bus') { const [r, d] = DESTS[(this.R() * DESTS.length) | 0]; mesh = V.createBusModel('modern', 'red', { route: r, destination: d }); }
    else mesh = V.createCar(kind);
    dims = mesh.userData.dims;
    this.group.add(mesh);
    const vmax = kind === 'bus' ? 8.5 : kind === 'lorry' ? 8 : 8.5 + this.R() * 3.5;
    return { mesh, kind, hl: dims.length / 2, hw: dims.width / 2, v: 0, vmax, d: 0, path: null, lane: null, latOff: 0, latTarget: 0, x: 0, z: 0, yaw: 0, stuck: 0, ttl: Infinity };
  }
  spawnCar(bus, initial = false) {
    const lanes = this.net.lanes;
    for (let tries = 0; tries < 30; tries++) {
      let lane;
      if (initial) lane = lanes[(this.R() * lanes.length) | 0];
      else { const src = lanes.filter(l => l.from.type === 'e'); lane = (src.length && this.R() < 0.8 ? src : lanes)[(this.R() * (src.length && this.R() < 0.8 ? src.length : lanes.length)) | 0]; }
      if (!lane) return;
      const d = initial ? this.R() * lane.len : 0;
      const p = polyAt(lane.pts, d);
      if (bus && Math.hypot(p.x - bus.x, p.z - bus.z) < (initial ? 70 : 110)) continue;
      if (this.cars.some(c => Math.hypot(c.x - p.x, c.z - p.z) < 14)) continue;
      const c = this.makeCar(this.pick(KINDS));
      c.path = lane; c.lane = lane; c.d = d; c.v = initial ? c.vmax * 0.6 : 5;
      this.place(c, 0);
      this.cars.push(c);
      return c;
    }
  }
  removeCar(c) { this.group.remove(c.mesh); c.mesh.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); this.cars.splice(this.cars.indexOf(c), 1); }

  place(c, dt) {
    const p = polyAt(c.path.pts, c.d + 0.01);
    const lx = p.dz, lz = -p.dx;
    c.x = p.x + lx * c.latOff; c.z = p.z + lz * c.latOff;
    const yaw = Math.atan2(-p.dx, -p.dz);
    let dy = yaw - c.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
    c.yaw = dt ? c.yaw + dy * Math.min(1, dt * 8) : yaw;
    c.mesh.position.set(c.x, 0, c.z); c.mesh.rotation.y = c.yaw;
  }

  // vehicles/obstacles the AI must respect
  others(bus) {
    const list = [];
    for (const c of this.cars) list.push(c);
    for (const p of this.parked) list.push(p);
    for (const s of this.statics) if (s.kind === 'works') list.push(s);
    if (bus) list.push(bus.obb);
    for (const p of this.crossers) list.push(p);
    return list;
  }

  update(dt, bus, weather) {
    this.time += dt;
    const net = this.net, t = this.time;
    while (this.cars.length < this.target) if (!this.spawnCar(bus, this.cars.length < this.target * 0.9 && t < 1)) break;
    const all = this.others(bus);
    for (const c of [...this.cars]) {
      const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), lx = fz, lz = -fx;
      // nearest obstacle ahead
      let gap = 60, leader = null;
      for (const o of all) {
        if (o === c) continue;
        const rx = o.x - c.x, rz = o.z - c.z;
        const fwd = rx * fx + rz * fz; if (fwd <= 0 || fwd > 45) continue;
        const lat = rx * lx + rz * lz;
        const ofx = -Math.sin(o.yaw || 0), ofz = -Math.cos(o.yaw || 0);
        const opposite = (ofx * fx + ofz * fz) < -0.3 && o.kind !== 'parked' && o.kind !== 'works' && o.kind !== 'ped';
        if (opposite && !o.isBus && c.latOff > -1) continue; // oncoming traffic in its own lane
        const width = c.hw + (o.hw || 0.5) + 0.35;
        if (Math.abs(lat) > width) continue;
        const g = fwd - c.hl - (o.hl || 0.5) * (Math.abs(ofx * fx + ofz * fz) > 0.5 ? 1 : 0.6);
        if (g < gap) { gap = g; leader = o; }
      }
      // signals / give way
      if (c.path.kind === 'lane' && c.path.stopAt !== null) {
        const n = c.path.to;
        const toStop = c.path.stopAt - c.d - c.hl;
        if (n.type === 'j' && n.lights && toStop > -1.5) {
          const s = net.signal(n, c.path.dx, c.path.dz, t);
          const mustStop = s === 'red' || s === 'redamber' || (s === 'amber' && toStop > c.v * c.v / 6 + 1);
          if (mustStop && toStop < gap) { gap = Math.max(0, toStop); leader = null; }
        }
        if (n.type === 'r') {
          const toEnd = c.path.len - c.d - c.hl;
          if (toEnd < 8 && !this.ringClear(n, c, bus)) { const g = Math.max(0, toEnd - 1); if (g < gap) { gap = g; leader = null; } }
        }
      }
      // overtake static/slow obstacles
      if (leader && (leader.kind === 'works' || leader.kind === 'parked' || leader.isBus || leader.kind === 'cyclist' || leader.kind === 'waiting') && gap < 14 && (leader.v || 0) < 5.5) {
        c.stuck += dt;
        if (c.stuck > (leader.kind === 'works' || leader.kind === 'parked' ? 0.6 : 2.2) && c.path.kind === 'lane' && this.oncomingClear(c, 55, bus)) c.latTarget = -(c.path.edge?.hw || 7) * 0.72;
      } else if (c.latTarget < 0 && this.passedObstacle(c, all)) { c.latTarget = 0; c.stuck = 0; }
      if (c.path.kind !== 'lane') c.latTarget = 0;
      if (c.kind === 'cyclist') c.latTarget = c.baseLat + Math.sin(t * 0.7 + c.seed) * 0.35;
      c.latOff += Math.sign(c.latTarget - c.latOff) * Math.min(Math.abs(c.latTarget - c.latOff), dt * 1.6);
      // IDM
      const v0 = c.forceV ?? (c.path.kind === 'conn' ? Math.min(c.vmax, c.path.node.type === 'r' ? 7 : 6) : c.vmax) * (weather.rain ? 0.85 : 1);
      const s0 = 2.2, T = 1.1, a = c.kind === 'bus' || c.kind === 'lorry' ? 1.2 : 1.8, b = 2.5;
      const dv = leader ? c.v - (leader.v || 0) : c.v;
      const sStar = s0 + Math.max(0, c.v * T + c.v * dv / (2 * Math.sqrt(a * b)));
      let acc = a * (1 - Math.pow(c.v / v0, 4) - Math.pow(sStar / Math.max(gap, 0.1), 2));
      acc = Math.max(-7, Math.min(a, acc));
      c.v = Math.max(0, c.v + acc * dt);
      if (gap < 0.3 && c.v > 0) c.v = 0;
      c.d += c.v * dt;
      if (c.v < 0.1) c.stopT = (c.stopT || 0) + dt; else c.stopT = 0;
      // advance along paths
      while (c.d >= c.path.len) {
        c.d -= c.path.len;
        if (c.path.kind === 'lane') {
          const L = c.path;
          if (L.to.type === 'e' || !L.next.length) { this.removeCar(c); c.dead = true; break; }
          const opts = L.next.filter(n => !n.blocked);
          const nx = (opts.length ? opts : L.next)[(this.R() * (opts.length || L.next.length)) | 0];
          c.path = net.connector(L, nx); c.nextLane = nx;
        } else { c.path = c.nextLane; c.lane = c.nextLane; }
      }
      if (c.dead) continue;
      c.ttl -= dt; if (c.ttl < 0) { this.removeCar(c); continue; }
      // de-spawn cars stuck for ages far from the bus
      if (c.stopT > 40 && bus && Math.hypot(c.x - bus.x, c.z - bus.z) > 90) { this.removeCar(c); continue; }
      if (c.events) c.events(dt, c);
      this.place(c, dt);
    }
    this.updateCrowd(dt, bus);
    this.updateCrossers(dt, bus);
  }
  ringClear(n, c, bus) {
    const phi = Math.atan2(c.z - n.z, c.x - n.x);
    const check = (x, z) => {
      const r = Math.hypot(x - n.x, z - n.z); if (r < n.Ri - 1 || r > n.Ro + 1.5) return true;
      let d = phi - Math.atan2(z - n.z, x - n.x); while (d < 0) d += Math.PI * 2; while (d > Math.PI * 2) d -= Math.PI * 2;
      return !(d < 1.15 || d > Math.PI * 2 - 0.25);
    };
    for (const o of this.cars) if (o !== c && o.path.kind === 'conn' && o.path.node === n && !check(o.x, o.z)) return false;
    if (bus && !check(bus.obb.x, bus.obb.z)) return false;
    return true;
  }
  oncomingClear(c, dist, bus) {
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), lx = fz, lz = -fx;
    const list = [...this.cars]; if (bus) list.push(bus.obb);
    for (const o of list) {
      if (o === c) continue;
      const rx = o.x - c.x, rz = o.z - c.z, fwd = rx * fx + rz * fz, lat = rx * lx + rz * lz;
      if (fwd > -5 && fwd < dist && lat < -1.5 && lat > -10) { const ofx = -Math.sin(o.yaw), ofz = -Math.cos(o.yaw); if (ofx * fx + ofz * fz < 0) return false; }
    }
    return true;
  }
  passedObstacle(c, all) {
    const fx = -Math.sin(c.yaw), fz = -Math.cos(c.yaw), lx = fz, lz = -fx;
    for (const o of all) {
      if (o === c) continue; const rx = o.x - c.x, rz = o.z - c.z; const fwd = rx * fx + rz * fz, lat = rx * lx + rz * lz;
      if (fwd > -c.hl - (o.hl || 1) - 2 && fwd < 16 && lat > -1 && lat < 4.5 && (o.kind === 'works' || o.kind === 'parked' || o.isBus || o.kind === 'cyclist' || o.kind === 'waiting')) return false;
    }
    return true;
  }

  // ---------- pavement crowd ----------
  initCrowd() {
    const edges = this.net.edges.filter(e => e.len > 40);
    const n = Math.min(220, edges.reduce((s, e) => s + e.len, 0) / 14 | 0);
    const bodyG = new THREE.CapsuleGeometry(0.22, 0.95, 3, 8); bodyG.translate(0, 0.72, 0);
    const headG = new THREE.SphereGeometry(0.12, 8, 6); headG.translate(0, 1.6, 0);
    this.crowdBody = new THREE.InstancedMesh(bodyG, new THREE.MeshLambertMaterial(), n);
    this.crowdHead = new THREE.InstancedMesh(headG, new THREE.MeshLambertMaterial(), n);
    const col = new THREE.Color();
    const cloth = [0x1d2330, 0x3b3f46, 0x6b2b2b, 0x2d4a6b, 0x8a7a5a, 0x222222, 0xb0a090, 0x4a5a3a, 0xc8102e, 0x5a4a6a];
    const skin = [0xf1c8a8, 0xd9a47a, 0x8d5a3b, 0x5a3a28, 0xe8b894];
    this.crowd = [];
    for (let i = 0; i < n; i++) {
      const e = edges[(this.R() * edges.length) | 0];
      const p = { e, t: this.R() * e.len, side: this.R() < 0.5 ? 1 : -1, lat: e.hw + 1.4 + this.R() * (e.ws - 2), v: (0.9 + this.R() * 0.7) * (this.R() < 0.5 ? 1 : -1), ph: this.R() * 6 };
      this.crowd.push(p);
      this.crowdBody.setColorAt(i, col.setHex(cloth[(this.R() * cloth.length) | 0]));
      this.crowdHead.setColorAt(i, col.setHex(skin[(this.R() * skin.length) | 0]));
    }
    this.group.add(this.crowdBody, this.crowdHead);
  }
  updateCrowd(dt) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(1, 1, 1), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const net = this.net;
    this.crowd.forEach((c, i) => {
      c.t += c.v * dt;
      if (c.t < c.e.a.N + 2 || c.t > c.e.len - c.e.b.N - 2) { c.v = -c.v; c.t = Math.max(c.e.a.N + 2, Math.min(c.e.len - c.e.b.N - 2, c.t)); }
      const w = net.toWorld(c.e, c.t, c.side * c.lat);
      if (net.onBridge(w.x, w.z) && false) return;
      c.ph += dt * 7;
      q.setFromAxisAngle(up, Math.atan2(c.e.dx * Math.sign(c.v), c.e.dz * Math.sign(c.v)));
      m.compose(p.set(w.x, 0.15 + Math.abs(Math.sin(c.ph)) * 0.04, w.z), q, s);
      this.crowdBody.setMatrixAt(i, m); this.crowdHead.setMatrixAt(i, m);
    });
    this.crowdBody.instanceMatrix.needsUpdate = true; this.crowdHead.instanceMatrix.needsUpdate = true;
  }

  // ---------- zebra crossers & jaywalkers ----------
  spawnCrosser(e, t, side, speed = 1.3, jay = false) {
    const mesh = V.createPedestrian(); this.group.add(mesh);
    const p = { e, t, lat: side * (e.hw + 1.2), dir: -side, speed, mesh, kind: 'ped', hl: 0.3, hw: 0.3, v: 0, yaw: 0, x: 0, z: 0, jay, wait: jay ? 0 : 1.8 };
    this.crossers.push(p); return p;
  }
  updateCrossers(dt, bus) {
    // spawn at zebra crossings when the bus is not right on top of them
    for (const e of this.net.edges) for (const zt of e.o.zebra || []) {
      if (this.crossers.some(c => c.e === e && Math.abs(c.t - zt) < 2)) continue;
      if (this.R() > dt * 0.08) continue;
      const w = this.net.toWorld(e, zt, 0);
      if (bus) {
        const dist = Math.hypot(w.x - bus.obb.x, w.z - bus.obb.z);
        if (dist < 45) continue; // be fair: don't step out right under the bus
      }
      this.spawnCrosser(e, zt, this.R() < 0.5 ? 1 : -1);
    }
    for (const p of [...this.crossers]) {
      if (p.wait > 0) { p.wait -= dt; } else p.lat += p.dir * p.speed * dt;
      const w = this.net.toWorld(p.e, p.t, p.lat);
      p.x = w.x; p.z = w.z;
      const dirx = p.e.dz * p.dir, dirz = -p.e.dx * p.dir; // moving in +lat direction = left vector
      p.yaw = Math.atan2(-dirx, -dirz);
      p.mesh.position.set(p.x, Math.abs(p.lat) > p.e.hw ? 0.15 : 0, p.z); p.mesh.rotation.y = p.yaw;
      p.mesh.children.forEach?.(() => { });
      p.onRoad = Math.abs(p.lat) < p.e.hw + 0.3;
      if (Math.abs(p.lat) > p.e.hw + 2.5) { this.group.remove(p.mesh); this.crossers.splice(this.crossers.indexOf(p), 1); }
    }
  }

  // ---------- events ----------
  // returns the route lane + distance of the bus front, if on a straight
  busLane(bus, routeEdge, fwdDir) {
    const lane = this.net.lanes.find(l => l.edge === routeEdge && l.dx === fwdDir.dx && l.dz === fwdDir.dz);
    if (!lane) return null;
    const f = bus.frontPoint();
    const d = (f.x - lane.pts[0].x) * lane.dx + (f.z - lane.pts[0].z) * lane.dz;
    return { lane, d };
  }
  spawnCyclist(bl, ahead) {
    const lane = bl.lane, d = bl.d + ahead; if (d > lane.len - 25) return null;
    const mesh = V.createCyclist(); this.group.add(mesh);
    const dims = mesh.userData.dims;
    const c = { mesh, kind: 'cyclist', hl: dims.length / 2, hw: dims.width / 2, v: 4.5, vmax: 4.5 + this.R(), d, path: lane, lane, latOff: lane.edge.hw / 2 - 1.1, baseLat: lane.edge.hw / 2 - 1.1, x: 0, z: 0, yaw: 0, stuck: 0, ttl: 90, seed: this.R() * 10 };
    c.latTarget = c.latOff; this.place(c, 0); this.cars.push(c); return c;
  }
  spawnTaxiCutIn(bl, ahead) {
    const lane = bl.lane, d = bl.d + ahead; if (d > lane.len - 40) return null;
    const c = this.makeCar('cab');
    c.path = lane; c.lane = lane; c.d = d; c.latOff = lane.edge.hw / 2 - 1.15; c.latTarget = c.latOff; c.v = 0; c.kind = 'waiting'; c.forceV = 0;
    let phase = 0;
    c.events = (dt, me) => {
      if (phase === 0) {
        const f = this._busFront; if (!f) return;
        const dd = (me.x - f.x) * lane.dx + (me.z - f.z) * lane.dz;
        if (dd < 16 + Math.max(0, this._busV) * 0.6) { phase = 1; me.latTarget = 0; me.forceV = 7; me.kind = 'cab'; this.onEvent?.('taxi'); }
      } else if (phase === 1 && Math.abs(me.latOff) < 0.2) { phase = 2; me.forceV = undefined; }
    };
    this.place(c, 0); this.cars.push(c); return c;
  }
  spawnJaywalker(bl, ahead) {
    const lane = bl.lane; const e = lane.edge;
    const fwd = lane.dx === e.dx && lane.dz === e.dz;
    const tLane = bl.d + ahead; if (tLane > lane.len - 10) return null;
    const t = fwd ? lane.pts[0].x !== undefined ? ((lane.pts[0].x - e.a.x) * e.dx + (lane.pts[0].z - e.a.z) * e.dz) + tLane : 0 : 0;
    const tEdge = fwd ? t : ((lane.pts[0].x - e.a.x) * e.dx + (lane.pts[0].z - e.a.z) * e.dz) - tLane;
    const side = fwd ? 1 : -1; // start on the bus's kerb (left of travel)
    const p = this.spawnCrosser(e, tEdge, side, 1.6, true);
    return p;
  }
  addRoadworks(routeEdge, dir, t0, len) {
    const e = routeEdge, net = this.net;
    const from = dir > 0 ? e.a : e.b;
    const dx = dir > 0 ? e.dx : -e.dx, dz = dir > 0 ? e.dz : -e.dz, lx = dz, lz = -dx;
    const P = (t, lat) => ({ x: from.x + dx * t + lx * lat, z: from.z + dz * t + lz * lat });
    const g = new THREE.Group();
    const coneG = new THREE.ConeGeometry(0.22, 0.75, 10); coneG.translate(0, 0.375, 0);
    const coneM = new THREE.MeshLambertMaterial({ color: 0xff5a14 });
    const stripe = new THREE.MeshLambertMaterial({ color: 0xffffff });
    // taper + line of cones along the lane line
    for (let t = t0 - 12; t <= t0 + len; t += 2) {
      const lat = t < t0 ? e.hw - (e.hw - 0.4) * (t - (t0 - 12)) / 12 : 0.4;
      const p = P(t, lat); const c = new THREE.Mesh(coneG, coneM); c.position.set(p.x, 0, p.z); g.add(c);
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.16, 0.1, 10), stripe); s.position.set(p.x, 0.45, p.z); g.add(s);
    }
    // barriers + works van + sign
    const barM = new THREE.MeshLambertMaterial({ color: 0xd22 });
    for (const t of [t0 + 3, t0 + len - 3]) { const p = P(t, e.hw / 2 + 0.4); const b = new THREE.Mesh(new THREE.BoxGeometry(e.hw - 1.4, 0.9, 0.15), barM); b.position.set(p.x, 0.6, p.z); b.rotation.y = Math.atan2(dx, dz); g.add(b); }
    const van = V.createCar('van'); const vp = P(t0 + len / 2, e.hw / 2 + 0.3); van.position.set(vp.x, 0, vp.z); van.rotation.y = Math.atan2(-dx, -dz); g.add(van);
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 6), new THREE.MeshLambertMaterial({ color: 0x3a2a1a })); hole.rotation.x = -Math.PI / 2; hole.rotation.z = Math.atan2(dx, dz); const hp = P(t0 + 6, e.hw / 2 + 0.5); hole.position.set(hp.x, 0.02, hp.z); g.add(hole);
    const signP = P(t0 - 40, e.hw + 0.8);
    const sign = new THREE.Mesh(new THREE.CircleGeometry(0.6, 3), new THREE.MeshBasicMaterial({ color: 0xffffff }));
    const sc = document.createElement('canvas'); sc.width = sc.height = 128; const sg = sc.getContext('2d');
    sg.fillStyle = '#fff'; sg.beginPath(); sg.moveTo(64, 6); sg.lineTo(124, 118); sg.lineTo(4, 118); sg.closePath(); sg.fill(); sg.strokeStyle = '#c8102e'; sg.lineWidth = 12; sg.stroke(); sg.fillStyle = '#111'; sg.font = 'bold 22px Arial'; sg.textAlign = 'center'; sg.fillText('WORKS', 64, 96); sg.fillRect(52, 46, 24, 30);
    const st = new THREE.CanvasTexture(sc); st.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), new THREE.MeshLambertMaterial({ map: st, transparent: true })); sp.position.set(signP.x, 2.2, signP.z); sp.rotation.y = Math.atan2(-dx, -dz); g.add(sp);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.2, 6), new THREE.MeshLambertMaterial({ color: 0x777 })); pole.position.set(signP.x, 1.1, signP.z); g.add(pole);
    this.group.add(g);
    // obstacle covering the closed lane
    const mid = P(t0 + len / 2, e.hw / 2 + 0.2);
    const alongX = Math.abs(dx) > 0.5;
    this.statics.push({ x: mid.x, z: mid.z, yaw: 0, hl: alongX ? 0.1 : len / 2, hw: alongX ? len / 2 : 0.1, kind: 'works', v: 0 });
    // proper box: use edge-aligned dims
    const s = this.statics[this.statics.length - 1];
    if (alongX) { s.hw = len / 2; s.hl = (e.hw / 2) - 0.2; } else { s.hl = len / 2; s.hw = (e.hw / 2) - 0.2; }
    return { from, dx, dz, t0, len };
  }
}
