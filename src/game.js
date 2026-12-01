// One play-through of a stage: route progress, stops, passengers, scoring, events.
import * as THREE from 'three';
import { Network } from './network.js';
import { buildCity } from './city.js';
import { Traffic, obbOverlap } from './traffic.js';
import { Bus } from './bus.js';
import * as V from './vehicles.js';
import { WALK_RATE, randomLook } from './people.js';
import { t, tr } from './i18n.js';

const MPH = 2.23694;
export const LIMIT_MPH = 20;

export class Game {
  constructor({ stage, busDef, scene, audio, hud, weatherCtl }) {
    this.stage = stage; this.scene = scene; this.audio = audio; this.hud = hud; this.weatherCtl = weatherCtl;
    this.busDef = busDef;
    this.R = Math.random;
  }
  async init(rainForced) {
    const st = this.stage;
    this.net = new Network(st);
    this.rain = rainForced ?? (Math.random() < st.events.rain * 0.4); // may also start later
    this.city = await buildCity(this.net, st, { rain: this.rain });
    this.scene.add(this.city.group);
    this.bus = new Bus(this.busDef.type, this.busDef.livery);
    this.scene.add(this.bus.group);
    this.traffic = new Traffic(this.net, this.scene, this.city, st, { cars: st.no >= 4 ? 34 : 28 });
    this.traffic.onEvent = (k) => { if (k === 'taxi') { this.toast(t('msg.taxi'), 'warn'); this.audio.horn(0.3); } };
    // route legs
    this.legs = [];
    for (let i = 0; i < st.route.length - 1; i++) {
      const a = this.net.node(st.route[i]), b = this.net.node(st.route[i + 1]);
      const e = this.net.edgeBetween(a.id, b.id);
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      this.legs.push({ a, b, e, dx: (b.x - a.x) / len, dz: (b.z - a.z) / len, len });
    }
    this.leg = 0;
    // stops
    this.stops = this.city.stops.map((s, i) => ({ ...s, legIndex: this.legs.findIndex(l => l.e === s.edge && l.a === s.from), waiting: [], served: false }));
    const last = this.stops.length - 1;
    this.stops.forEach((s, i) => { s.waitingCount = i === last ? 0 : 3 + ((Math.random() * (i === 0 ? 7 : 9)) | 0); s.terminus = i === last; });
    // timetable
    let cum = 0, prevD = this.routeDistanceOf(st.start.edge, st.start.t);
    this.stops.forEach((s, i) => { const d = this.routeDistanceOf(s.edge === s.edge ? [s.from.id, s.edge.a === s.from ? s.edge.b.id : s.edge.a.id] : null, s.t); cum += (d - prevD) / 6.3 + (i ? 22 : 8); prevD = d; s.due = cum + 6; });
    // waiting passengers models at stops
    for (const s of this.stops) this.populateStop(s);
    // place the bus
    const se = this.net.edgeBetween(st.start.edge[0], st.start.edge[1]);
    const from = this.net.node(st.start.edge[0]); const fwd = se.a === from;
    const dx = fwd ? se.dx : -se.dx, dz = fwd ? se.dz : -se.dz;
    const lat = se.hw / 2;
    this.bus.placeFront(from.x + dx * st.start.t + dz * lat, from.z + dz * st.start.t - dx * lat, dx, dz);
    this.leg = this.legs.findIndex(l => l.e === se);
    this.safePose = this.bus.saveState();
    // passengers already on board
    this.pax = [];
    for (let i = 0; i < 6 + ((Math.random() * 6) | 0); i++) this.boardPassenger(1 + ((Math.random() * (this.stops.length - 1)) | 0), true);
    // state
    this.time = 0; this.score = 0; this.sat = 80; this.nextStop = 0; this.door = 'closed';
    this.precisions = []; this.violations = { red: 0, crash: 0, ped: 0 }; this.log = [];
    this.walkers = []; this.leavers = [];
    this.snaps = []; this.snapT = 0; this.incident = null; this.rewinds = 0; this.segmentStart = 0;
    this.cool = {}; this.boardTimer = 0; this.departTimer = 0; this.bell = false; this.offRoute = 0;
    this.prevDistIn = null; this.ringAngle = null; this.finished = false; this.speedWarn = 0;
    this.events = this.planEvents();
    // roadworks
    if (st.events.roadworks) this.placeRoadworks();
    this.bus.obb = { x: 0, z: 0, yaw: 0, hl: this.bus.spec.length / 2, hw: this.bus.spec.width / 2, v: 0, isBus: true };
    this.updateDisplay();
  }
  routeDistanceOf(edgePair, t) {
    let acc = 0;
    for (const l of this.legs) { if (l.a.id === edgePair[0] && l.b.id === edgePair[1]) return acc + t; acc += l.len; }
    return acc;
  }
  dispose() {
    this.scene.remove(this.city.group); this.scene.remove(this.bus.group); this.scene.remove(this.traffic.group);
    const disp = (o) => o.traverse(c => { if (c.isMesh || c.isInstancedMesh) c.geometry?.dispose?.(); });
    disp(this.city.group); disp(this.traffic.group);
  }
  toast(msg, kind = 'info') { this.hud.toast(msg, kind); }
  penalty(key, msg, pts, sat, cool = 2.5) {
    if (this.cool[key] > this.time) return false;
    this.cool[key] = this.time + cool;
    this.score -= pts; this.sat = Math.max(0, this.sat - sat);
    this.toast(`${msg}  ${pts ? '-' + pts : ''}`, 'bad'); this.log.push(msg);
    if (['ped', 'cyc', 'car', 'red', 'skip', 'static'].includes(key)) this.incident = { time: this.time, key, at: performance.now() };
    return true;
  }

  populateStop(s) {
    const P = this.traffic.people;
    for (const w of s.waiting) P.remove(w);
    s.waiting = [];
    for (let i = 0; i < s.waitingCount; i++) {
      const p = s.P(s.t - 2 - i * 0.85 - Math.random() * 0.4, s.hw + 1.3 + Math.random() * 2.0);
      s.waiting.push(P.add({ pose: 'stand', x: p.x, y: 0.15, z: p.z, yaw: Math.atan2(-s.lx, -s.lz) + (Math.random() - 0.5) * 1.2 }));
    }
  }
  boardPassenger(dest, initial = false) {
    const b = this.bus;
    const upperFree = b.seats.filter(s => !s.taken);
    const p = { dest, upper: false, state: 'lower', seat: null, t: 0, x: 0, z: 0, stagger: 0, look: randomLook() };
    if (upperFree.length && Math.random() < 0.55) {
      // passengers like the front seats on the top deck
      upperFree.sort((a, c) => a.z - c.z + (Math.random() - 0.5) * 3);
      p.seat = upperFree[0]; p.seat.taken = true; p.upper = true;
      if (initial) { p.state = 'seated'; p.x = p.seat.x; p.z = p.seat.z; }
      else { p.state = 'climbing'; p.t = 2 + Math.random() * 2; p.x = b.stairTop.x; p.z = b.stairTop.z; }
    }
    this.pax.push(p);
    return p;
  }
  get standing() { return this.pax.filter(p => p.state === 'walking' || p.state === 'leaving' || p.state === 'climbing').length + Math.max(0, this.pax.filter(p => !p.upper).length - Math.floor(this.bus.spec.capacity * 0.35)); }

  planEvents() {
    const ev = this.stage.events, list = [];
    const add = (kind, n) => { for (let i = 0; i < n; i++) list.push({ kind, at: 35 + Math.random() * 240 }); };
    add('cyclist', ev.cyclist); add('jaywalker', ev.jaywalker); add('taxi', ev.taxi);
    if (!this.rain && Math.random() < ev.rain) list.push({ kind: 'rain', at: 60 + Math.random() * 120 });
    return list.sort((a, b) => a.at - b.at);
  }
  placeRoadworks() {
    // pick a leg (straight, long) without a stop near the works
    const cands = this.legs.map((l, i) => ({ l, i })).filter(({ l }) => l.len > 330 && !l.e.o.towerBridge && !this.net.onBridge((l.a.x + l.b.x) / 2, (l.a.z + l.b.z) / 2));
    if (!cands.length) return;
    const { l } = cands[(Math.random() * cands.length) | 0];
    const dir = l.e.a === l.a ? 1 : -1;
    const stopsHere = this.stops.filter(s => s.edge === l.e).map(s => s.t);
    const startLeg = this.legs.findIndex(x => x.e === this.net.edgeBetween(this.stage.start.edge[0], this.stage.start.edge[1]));
    const minT = l === this.legs[startLeg] ? this.stage.start.t + 90 : l.a.N + 70;
    for (let k = 0; k < 10; k++) {
      const t0 = minT + Math.random() * (l.len - l.b.N - 80 - minT);
      if (t0 > l.len - l.b.N - 60) continue;
      if (stopsHere.some(st => st > t0 - 60 && st < t0 + 80)) continue;
      if ((l.e.o.zebra || []).some(z => { const tz = dir > 0 ? z : l.e.len - z; return tz > t0 - 30 && tz < t0 + 60; })) continue;
      this.traffic.addRoadworks(l.e, dir, t0, 30);
      // AI shouldn't use parked cars inside the works
      this.traffic.parked = this.traffic.parked.filter(p => { const lc = this.net.local(l.e, p.x, p.z); const tt = dir > 0 ? lc.t : l.e.len - lc.t; const keep = !(tt > t0 - 20 && tt < t0 + 40); if (!keep) this.traffic.group.remove(p.mesh); return keep; });
      this.works = { leg: l, t0 };
      return;
    }
  }

  // ---------- per frame ----------
  update(dt, inp) {
    if (this.finished) return;
    this.time += dt;
    const b = this.bus;
    if (inp.reverseToggle) { if (Math.abs(b.v) < 0.8) { b.reverse = !b.reverse; b.revMode = 'manual'; b.v = 0; b.revHold = 0; this.toast(b.reverse ? t('msg.rev') : t('msg.drive')); } else this.toast(t('msg.stopFirst')); }
    const before = b.saveState();
    b.grip = this.rain ? 0.72 : 1;
    b.update(dt, inp, this.door !== 'closed');
    if (b.gearEvent === 'R') this.toast(t('msg.revAuto'), 'info');
    if (b.gearEvent === 'D') this.toast(t('msg.drive'), 'info');
    const c = b.centre();
    Object.assign(b.obb, { x: c.x, z: c.z, yaw: b.yaw, v: Math.abs(b.v) });
    this.collisions(dt, before);
    this.traffic._busFront = b.frontPoint(); this.traffic._busV = b.v;
    this.traffic.update(dt, b, { rain: this.rain });
    this.city.update(dt, this.time);
    this.progress(dt);
    this.signals();
    this.stopLogic(dt, inp);
    this.passengers(dt);
    this.comfort(dt);
    this.runEvents(dt);
    // snapshots for the rewarded "rewind" (only while driving between stops)
    this.snapT += dt;
    if (this.snapT > 1 && this.door === 'closed' && this.offRoute === 0) { this.snapT = 0; this.takeSnapshot(); }
    // speed
    const mph = Math.abs(b.v) * MPH;
    if (mph > LIMIT_MPH + 3) { this.speedWarn += dt; if (this.speedWarn > 2) { this.score -= dt * 3; if (!this.cool.speed || this.cool.speed < this.time) { this.toast(t('msg.speed'), 'warn'); this.cool.speed = this.time + 8; } } }
    else this.speedWarn = 0;
    this.audio.engine(Math.abs(b.v) / b.spec.maxSpeed, inp.throttle && this.door === 'closed', this.rain);
  }

  collisions(dt, before) {
    const b = this.bus, net = this.net;
    // kerbs / buildings
    let blocked = null, kerb = null;
    for (const p of b.perimeter()) {
      const k = net.classify(p.x, p.z);
      if (k === 2) { blocked = p; break; }
      if (k === 1 && !kerb) kerb = p;
    }
    // static obstacles (poles, islands, roadworks, props)
    const obb = { x: b.centre().x, z: b.centre().z, yaw: b.yaw, hl: b.spec.length / 2, hw: b.spec.width / 2 };
    let hitStatic = null;
    for (const s of this.traffic.statics) {
      if (Math.abs(s.x - obb.x) > 15 || Math.abs(s.z - obb.z) > 15) continue;
      if (obbOverlap(obb, s)) { if (s.kind === 'island') { if (!kerb) kerb = { tag: 'island' }; continue; } hitStatic = s; break; }
    }
    for (const s of this.traffic.parked) { if (Math.abs(s.x - obb.x) > 15 || Math.abs(s.z - obb.z) > 15) continue; if (obbOverlap(obb, s)) { hitStatic = s; break; } }
    if (blocked || hitStatic) {
      this.stuckT = (this.stuckT || 0) + dt;
      if (this.stuckT > 1.2 && (!this.cool.stuck || this.cool.stuck < this.time)) { this.toast(b.reverse ? t('msg.stuckRev') : t('msg.stuck'), 'warn'); this.cool.stuck = this.time + 5; }
      // if the previous pose was already touching (e.g. after a reset), let the bus move away instead of freezing it
      const cur = b.saveState(); b.restore(before);
      const prevBad = b.perimeter().some(p => net.classify(p.x, p.z) === 2);
      if (prevBad) { b.restore(cur); b.v *= 0.5; return; }
      const sp = Math.abs(b.v); b.v = -Math.sign(b.v) * Math.min(0.5, sp * 0.1);
      b.sway.bump = Math.min(1, 0.3 + sp * 0.12);
      if (sp > 0.5) {
        this.audio.thump(Math.min(1, sp / 8));
        const what = hitStatic ? t({ works: 'obj.works', parked: 'obj.parked', island: 'obj.island', pole: 'obj.pole', wall: 'obj.wall', prop: 'obj.prop' }[hitStatic.kind] || 'obj.other') : t('obj.building');
        if (this.penalty('static', t('msg.hit', { what }), Math.round(20 + sp * 6), 8 + sp)) this.violations.crash++;
      }
      return;
    }
    this.stuckT = 0;
    const wasOnKerb = this.onKerb; this.onKerb = !!kerb;
    if (kerb && wasOnKerb) { b.v *= 0.995; }
    else if (kerb && Math.abs(b.v) > 0.3) {
      const isRearWheel = kerb.tag === 'wheel-rl' || kerb.tag === 'wheel-rr';
      b.sway.bump = Math.max(b.sway.bump, 0.5); b.v *= 0.985;
      if (isRearWheel) { if (this.penalty('kerb', t('msg.rearKerb'), 15, 4)) this.audio.thump(0.5); }
      else if (kerb.tag === 'island') { if (this.penalty('kerb', t('msg.islandKerb'), 10, 3)) this.audio.thump(0.4); }
      else if (this.penalty('kerb', t('msg.kerb'), 10, 3)) this.audio.thump(0.4);
    }
    // vehicles & people
    const cur = b.saveState(); b.restore(before); const bc = b.centre(); b.restore(cur);
    const obbBefore = { x: bc.x, z: bc.z, yaw: before.yaw, hl: obb.hl, hw: obb.hw };
    for (const o of [...this.traffic.cars, ...this.traffic.crossers]) {
      if (Math.abs(o.x - obb.x) > 15 || Math.abs(o.z - obb.z) > 15) continue;
      if (obbOverlap(obb, o) && !obbOverlap(obbBefore, o)) {
        const sp = Math.abs(b.v);
        b.restore(before); b.v = 0; b.sway.bump = Math.min(1, 0.3 + sp * 0.15);
        if (sp < 0.6) return; // nudged at walking pace: just stop
        this.audio.thump(Math.min(1, sp / 6)); o.v = 0;
        if (o.kind === 'ped') { if (this.penalty('ped', t('msg.ped'), 200, 30, 4)) this.violations.ped++; o.lat += o.dir * 2; }
        else if (o.kind === 'cyclist') { if (this.penalty('cyc', t('msg.cyc'), 150, 25, 4)) this.violations.ped++; }
        else if (this.penalty('car', t('msg.car'), 60, 15, 3)) this.violations.crash++;
        return;
      }
      // passing a cyclist too closely
      if (o.kind === 'cyclist') {
        const fx = b.fx, fz = b.fz; const rx = o.x - obb.x, rz = o.z - obb.z;
        const along = rx * fx + rz * fz, lat = Math.abs(rx * fz - rz * fx);
        if (Math.abs(along) < b.spec.length / 2 && lat - b.spec.width / 2 - o.hw < 0.9 && Math.abs(b.v) > 2) this.penalty('cycclose', t('msg.cycClose'), 20, 6, 4);
      }
    }
    // branches (top deck!)
    for (const tree of this.city.trees) {
      if (tree.park) continue;
      const dx = tree.x - obb.x, dz = tree.z - obb.z; if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
      // distance from tree to the bus box
      const cs = Math.cos(b.yaw), sn = Math.sin(b.yaw);
      const lx = dx * cs - dz * sn, lz = dx * sn + dz * cs;
      const ex = Math.max(0, Math.abs(lx) - b.spec.width / 2), ez = Math.max(0, Math.abs(lz) - b.spec.length / 2);
      const dist = Math.hypot(ex, ez);
      if (dist < 1.75 * tree.s && Math.abs(b.v) > 1 && (tree.hit || 0) < this.time) {
        tree.hit = this.time + 3;
        b.branchHit(lx < 0 ? -1 : 1); this.audio.branch();
        this.penalty('branch', t('msg.branch'), 8, 3, 1);
      }
    }
    // keep a safe pose for reset
    if (this.offRoute === 0 && Math.abs(b.v) > 1) { this._safeT = (this._safeT || 0) + dt; if (this._safeT > 1.5) { this.safePose = b.saveState(); this._safeT = 0; } }
  }

  progress(dt) {
    const b = this.bus, f = b.frontPoint(), net = this.net;
    const L = this.legs[this.leg], next = this.legs[this.leg + 1];
    const loc = (l) => { const rx = f.x - l.a.x, rz = f.z - l.a.z; return { t: rx * l.dx + rz * l.dz, lat: rx * l.dz - rz * l.dx }; };
    const cur = loc(L);
    this.curT = cur.t;
    const inNode = Math.abs(f.x - L.b.x) <= L.b.N + 3 && Math.abs(f.z - L.b.z) <= L.b.N + 3;
    let on = (cur.t > -5 && cur.t < L.len + 5 && Math.abs(cur.lat) < L.e.hw + L.e.ws + 1.5) || inNode;
    if (next) { const n = loc(next); if (n.t > L.b.N + 1 && n.t < next.len && Math.abs(n.lat) < next.e.hw + next.e.ws + 1.5) { this.leg++; on = true; this.prevDistIn = null; } }
    if (this.leg > 0) { const p = this.legs[this.leg - 1]; const q = loc(p); if (Math.abs(f.x - L.a.x) <= L.a.N + 3 && Math.abs(f.z - L.a.z) <= L.a.N + 3) on = true; }
    if (!on) {
      this.offRoute += dt;
      if (this.offRoute > 0.2 && (!this.cool.off || this.cool.off < this.time)) { this.toast(t('msg.offRoute'), 'warn'); this.cool.off = this.time + 4; }
      if (this.offRoute > 5) {
        b.restore(this.safePose); b.v = 0; this.offRoute = 0; this.score -= 30;
        this.toast(t('msg.reset'), 'bad');
      }
    } else this.offRoute = 0;
    // roundabout direction check
    const n = L.b;
    if (n.type === 'r' && inNode) {
      const c = b.centre(); const r = Math.hypot(c.x - n.x, c.z - n.z);
      if (r < n.Ro && r > n.Ri - 1) {
        const a = Math.atan2(c.z - n.z, c.x - n.x);
        if (this.ringAngle !== null) {
          let d = a - this.ringAngle; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
          if (d < -0.02 && b.v > 1) this.penalty('wrongway', t('msg.wrongWay'), 40, 10, 4);
        }
        this.ringAngle = a;
      } else this.ringAngle = null;
    }
    // navigation info
    this.nav = this.navInfo(cur);
  }
  navInfo(cur) {
    const L = this.legs[this.leg], next = this.legs[this.leg + 1];
    const dist = Math.max(0, L.len - cur.t - (L.b.N || 0));
    if (!next) return { kind: 'end', dist, text: t('nav.end') };
    const n = L.b;
    if (n.type === 'r') {
      const phi = Math.atan2(-L.dz, -L.dx); // incoming arm angle
      const arms = n.arms.map(a => Math.atan2(a.dz, a.dx));
      const psi = Math.atan2(next.dz, next.dx);
      const norm = (x) => { while (x <= 1e-6) x += Math.PI * 2; while (x > Math.PI * 2 + 1e-6) x -= Math.PI * 2; return x; };
      const target = norm(psi - phi);
      const exitNo = arms.map(a => norm(a - phi)).filter(x => x <= target + 1e-3 && x > 1e-3).length;
      return { kind: 'round', exit: exitNo, dist, text: t('nav.round', { n: exitNo }), sub: t('nav.roundSub') };
    }
    const cross = L.dx * next.dz - L.dz * next.dx;
    if (Math.abs(cross) < 0.1) return { kind: 'straight', dist, text: t('nav.straight') };
    // cross > 0 => turning clockwise on map => right turn
    return cross > 0 ? { kind: 'right', dist, text: t('nav.right'), sub: t('nav.rightSub') } : { kind: 'left', dist, text: t('nav.left'), sub: t('nav.leftSub') };
  }
  signals() {
    const b = this.bus, f = b.frontPoint(), L = this.legs[this.leg], n = L.b;
    if (n.type !== 'j' || !n.lights) { this.prevDistIn = null; return; }
    const distIn = (n.x - f.x) * L.dx + (n.z - f.z) * L.dz;
    const s = this.net.signal(n, L.dx, L.dz, this.time);
    this.signalAhead = { state: s, dist: distIn - n.stopDist };
    if (this.prevDistIn !== null && this.prevDistIn > n.stopDist && distIn <= n.stopDist && b.v > 0.5 && s === 'red') {
      if (this.penalty('red', t('msg.red'), 80, 12, 5)) this.violations.red++;
    }
    this.prevDistIn = distIn;
  }

  // distance along the route from the bus front to the next stop's stopping point (works across junctions)
  distToStop(s) {
    if (!s || s.legIndex < 0) return null;
    if (s.geom && this.legs[this.leg].e === s.edge) return Math.max(0, -s.geom.along);
    if (s.legIndex < this.leg) return 0;
    const L = this.legs[this.leg];
    let d = Math.max(0, L.len - (this.curT ?? 0));
    for (let i = this.leg + 1; i < s.legIndex; i++) d += this.legs[i].len;
    return d + s.t + 0.5;
  }
  stopGeom(s) {
    const b = this.bus, f = b.frontPoint();
    const along = (f.x - s.from.x) * s.dx + (f.z - s.from.z) * s.dz - (s.t + 0.5);
    let left = -Infinity;
    for (const p of b.perimeter()) if (p.lx < 0) { const lat = (p.x - s.from.x) * s.lx + (p.z - s.from.z) * s.lz; left = Math.max(left, lat); }
    const gap = s.hw - left;
    const ang = Math.acos(Math.max(-1, Math.min(1, b.fx * s.dx + b.fz * s.dz))) * 180 / Math.PI;
    return { along, gap, ang };
  }
  stopLogic(dt, inp) {
    const s = this.stops[this.nextStop]; if (!s) return;
    const b = this.bus;
    const onLeg = this.legs[this.leg].e === s.edge;
    const g = this.stopGeom(s);
    s.geom = onLeg ? g : null;
    this.dock = onLeg && g.along > -70 && g.along < 15 ? g : null;
    this.canOpen = this.door === 'closed' && onLeg && g.along >= -9 && g.along <= 7 && Math.abs(b.v) < 0.15 && g.gap <= 2.4;
    // stop request bell
    if (!this.bell && onLeg && g.along > -260 && this.pax.some(p => p.dest === this.nextStop)) {
      this.bell = true; this.audio.bell(); this.toast(t('msg.bell'), 'info');
      for (const p of this.pax) if (p.dest === this.nextStop && p.upper && p.state === 'seated') { p.state = 'leaving'; p.seat.taken = false; p.t = Math.random() * 2; }
      this.updateDisplay();
    }
    // explicit OPEN / CLOSE switch (touch) or toggle (Space)
    const wantOpen = inp.doorOpen || (inp.door && this.door === 'closed');
    const wantClose = inp.doorClose || (inp.door && this.door !== 'closed');
    if (wantOpen && this.door === 'closed') {
      {
        if (!onLeg || g.along < -9 || g.along > 7) this.toast(t('msg.notStop'), 'warn');
        else if (Math.abs(b.v) > 0.15) this.toast(t('msg.stopFully'), 'warn');
        else if (g.gap > 2.4) this.toast(t('msg.tooFar'), 'warn');
        else this.openDoors(s, g);
      }
    } else if (wantClose && (this.door === 'done' || this.door === 'boarding')) this.closeDoors(s);
    if (this.door === 'boarding') {
      this.boardTimer -= dt;
      if (this.boardTimer <= 0) {
        const alight = this.pax.findIndex(p => p.dest === this.nextStop && (p.state === 'lower' || p.state === 'gone' || p.state === 'seated' || p.state === 'downstairs'));
        if (alight >= 0) {
          const p = this.pax[alight]; if (p.seat) p.seat.taken = false; this.dropPerson(p); this.pax.splice(alight, 1);
          // the passenger steps off and walks away along the pavement
          const d = this.bus.doorPos('exit');
          const person = this.traffic.people.add({ pose: 'walk', x: d.x, y: 0.15, z: d.z });
          const away = (Math.random() < 0.5 ? 1 : -1) * (4 + Math.random() * 8);
          this.leavers.push({ person, tx: d.x + s.lx * (1.5 + Math.random() * 1.5) + s.dx * away, tz: d.z + s.lz * (1.5 + Math.random() * 1.5) + s.dz * away, life: 12 });
          this.score += 5; this.boardTimer = 0.55; this.stopStats.off++;
        } else if (this.pax.some(p => p.dest === this.nextStop)) { this.boardTimer = 0.3; }
        else if (s.waitingCount > 0) {
          if (this.pax.length + this.walkers.length >= b.spec.capacity) {
            if (!s.leftBehind) { s.leftBehind = s.waitingCount; this.sat -= Math.min(10, s.waitingCount); this.toast(t('msg.full', { n: s.waitingCount }), 'warn'); }
            if (!this.walkers.length) this.finishBoarding(s);
          } else if (this.walkers.length < 2) {
            // next person in the queue walks to the door
            s.waitingCount--; const person = s.waiting.shift() || this.traffic.people.add({ pose: 'walk', ...s.P(s.t - 3, s.hw + 1.5), y: 0.15 });
            const dest = this.nextStop + 1 + ((Math.random() * (this.stops.length - this.nextStop - 1)) | 0);
            this.walkers.push({ person, dest: Math.min(dest, this.stops.length - 1) });
            this.boardTimer = 0.8;
          } else this.boardTimer = 0.2;
        } else if (!this.walkers.length) this.finishBoarding(s);
      }
    }
    if (this.door === 'done') {
      this.departTimer += dt;
      if (s.terminus) { this.finish(); return; }
      if (this.departTimer > 15 && (!this.cool.dep || this.cool.dep < this.time)) { this.toast(t('msg.hurry'), 'warn'); this.cool.dep = this.time + 6; this.score -= 10; }
    }
    // passed the stop without serving it
    if (this.door === 'closed' && onLeg && g.along > 14) {
      const needed = s.waitingCount > 0 || this.pax.some(p => p.dest === this.nextStop);
      if (needed) {
        this.penalty('skip', t('msg.skipped', { name: s.name }), 100, 15, 1);
        for (const p of this.pax) if (p.dest === this.nextStop) p.dest = Math.min(this.nextStop + 1, this.stops.length - 1);
      } else this.toast(t('msg.passNo', { name: s.name }), 'info');
      this.advanceStop();
    }
    if (this.legs.findIndex(l => l.e === s.edge) < this.leg && this.door === 'closed' && !s.served) { // left the stop leg entirely
      this.advanceStop();
    }
  }
  openDoors(s, g) {
    this.door = 'boarding'; this.boardTimer = 1.2; this.departTimer = 0; this.audio.doors();
    this.stopStats = { on: 0, off: 0 };
    // precision scoring
    const pos = Math.max(0, 100 - Math.abs(g.along) * 25);
    const kerb = g.gap <= 0.35 ? 50 : g.gap <= 0.7 ? 35 : g.gap <= 1.2 ? 15 : 0;
    const angP = g.ang > 6 ? 15 : 0;
    const total = Math.max(0, Math.round(pos + kerb - angP));
    const pct = Math.round(total / 1.5);
    this.precisions.push(pct);
    const rank = total >= 135 ? 'PERFECT!' : total >= 110 ? 'GREAT!' : total >= 70 ? 'GOOD' : 'OK';
    this.score += total;
    const late = this.time - s.due;
    let tt;
    if (Math.abs(late) <= 30) { this.score += 50; tt = t('msg.onTime'); }
    else if (late > 0) { const p = Math.min(60, Math.round((late - 30) * 0.5)); this.score -= p; tt = t('msg.late', { s: Math.round(late), p }); }
    else { this.score -= 20; tt = t('msg.early', { s: Math.round(-late) }); }
    if (g.gap > 1.2) { this.sat -= 5; }
    this.hud.stopResult({ rank, total, pct, along: g.along, gap: g.gap, timing: tt, name: s.name });
    this.updateDisplay(true);
  }
  finishBoarding(s) {
    this.door = 'done';
    this.audio.chime?.();
    const msg = s.terminus ? t('msg.terminus') : t('msg.boarded', { on: this.stopStats.on, off: this.stopStats.off });
    this.toast(msg, 'good');
  }
  takeSnapshot() {
    const b = this.bus;
    this.snaps.push({ t: this.time, bus: b.saveState(), reverse: b.reverse, score: this.score, sat: this.sat, violations: { ...this.violations }, nextStop: this.nextStop, bell: this.bell, leg: this.leg,
      stops: this.stops.map(s => ({ served: s.served, waitingCount: s.waitingCount })), dests: new Map(this.pax.map(p => [p, p.dest])), precisions: this.precisions.slice(), logLen: this.log.length });
    if (this.snaps.length > 20) this.snaps.shift();
  }
  // Rewarded ad: go back to a moment a few seconds before the incident and cancel what happened since
  canRewind() {
    if (!this.incident || this.rewinds >= 3 || this.finished) return false;
    return !!this.findSnap();
  }
  findSnap() {
    const inc = this.incident; if (!inc) return null;
    const want = inc.key === 'skip' ? this.nextStop - 1 : this.nextStop;
    for (let i = this.snaps.length - 1; i >= 0; i--) {
      const sn = this.snaps[i];
      if (sn.t <= inc.time - 4 && sn.t >= this.segmentStart && sn.nextStop === want) return sn;
    }
    return null;
  }
  rewind() {
    const sn = this.findSnap(); if (!sn) return false;
    const b = this.bus;
    b.restore(sn.bus); b.v = 0; b.steer = 0; b.reverse = sn.reverse; b.aLong = 0; b.aLat = 0;
    this.time = sn.t; this.score = sn.score; this.sat = sn.sat; this.violations = { ...sn.violations };
    this.nextStop = sn.nextStop; this.bell = sn.bell; this.leg = sn.leg; this.prevDistIn = null; this.offRoute = 0; this.ringAngle = null;
    this.stops.forEach((s, i) => { s.served = sn.stops[i].served; s.waitingCount = sn.stops[i].waitingCount; });
    for (const p of this.pax) if (sn.dests.has(p)) p.dest = sn.dests.get(p);
    this.precisions = sn.precisions.slice(); this.log.length = sn.logLen;
    this.snaps = this.snaps.filter(x => x.t <= sn.t);
    this.cool = {}; this.incident = null; this.rewinds++;
    // clear traffic and pedestrians around the bus so the same accident doesn't happen instantly
    const c = b.centre();
    for (const car of [...this.traffic.cars]) if (Math.hypot(car.x - c.x, car.z - c.z) < 70) this.traffic.removeCar(car);
    for (const p of [...this.traffic.crossers]) if (Math.hypot(p.x - c.x, p.z - c.z) < 70) { this.traffic.people.remove(p.person); this.traffic.crossers.splice(this.traffic.crossers.indexOf(p), 1); }
    this.safePose = b.saveState();
    this.updateDisplay();
    return true;
  }
  closeDoors(s) {
    if (this.door === 'boarding') { this.toast(t('msg.stillBoarding'), 'warn'); return; }
    this.door = 'closed'; this.audio.doors(); s.served = true; this.segmentStart = this.time; this.snaps = [];
    this.advanceStop();
  }
  advanceStop() {
    const s = this.stops[this.nextStop]; if (s) s.served = true;
    this.nextStop++; this.bell = false;
    this.updateDisplay();
    if (this.nextStop >= this.stops.length) this.finish();
  }
  updateDisplay(atStop = false) {
    const s = this.stops[this.nextStop];
    if (!s) { this.bus.setDisplay(this.stage.destination, 'THANK YOU'); return; }
    if (atStop) this.bus.setDisplay(s.name, s.terminus ? 'THIS BUS TERMINATES HERE' : 'ROUTE ' + this.stage.routeNo + ' to ' + this.stage.destination);
    else this.bus.setDisplay('Next: ' + s.name, this.bell ? 'BUS STOPPING' : this.stage.routeNo + ' ' + this.stage.destination, this.bell);
  }

  passengers(dt) {
    const b = this.bus, hard = Math.abs(b.aLong) > 2.6 || Math.abs(b.aLat) > 2.4;
    for (const p of this.pax) {
      p.stagger = Math.max(0, p.stagger - dt * 2);
      if (p.state === 'climbing') { p.t -= dt; if (p.t <= 0) p.state = 'walking'; }
      else if (p.state === 'walking' || p.state === 'leaving') {
        const tx = p.state === 'walking' ? p.seat.x : b.stairTop.x, tz = p.state === 'walking' ? p.seat.z : b.stairTop.z;
        // walk down the aisle (x=0) then sideways
        const aisle = 0.0;
        let gx = Math.abs(p.z - tz) > 0.2 ? aisle : tx, gz = tz;
        if (Math.abs(p.x - aisle) > 0.15 && Math.abs(p.z - tz) > 0.2) { gx = aisle; gz = p.z; }
        const dx = gx - p.x, dz = gz - p.z, d = Math.hypot(dx, dz);
        const sp = 0.9 * (p.stagger > 0 ? 0.2 : 1);
        if (d > 0.02) { p.x += dx / d * Math.min(d, sp * dt); p.z += dz / d * Math.min(d, sp * dt); }
        else if (Math.abs(p.x - tx) < 0.05 && Math.abs(p.z - tz) < 0.05) { if (p.state === 'walking') p.state = 'seated'; else { p.state = 'downstairs'; } }
        if (hard && p.stagger <= 0) { p.stagger = 1; this.staggered = true; }
      }
    }
    if (this.staggered) { this.staggered = false; this.penalty('stagger', t('msg.stagger'), 10, 5, 2.5); }
    // people walking to / from the doors
    const door = this.bus.doorPos('entry');
    for (const w of [...this.walkers]) {
      const p = w.person, dx = door.x - p.x, dz = door.z - p.z, d = Math.hypot(dx, dz);
      p.pose = 'walk'; p.yaw = Math.atan2(dx, dz); p.phase += 1.5 * WALK_RATE * dt;
      if (d < 0.35 || this.door === 'closed') {
        this.traffic.people.remove(p); this.walkers.splice(this.walkers.indexOf(w), 1);
        if (this.door !== 'closed') { this.boardPassenger(w.dest); this.score += 10; this.stopStats.on++; }
      } else { p.x += dx / d * 1.5 * dt; p.z += dz / d * 1.5 * dt; }
    }
    for (const l of [...this.leavers]) {
      const p = l.person, dx = l.tx - p.x, dz = l.tz - p.z, d = Math.hypot(dx, dz);
      l.life -= dt;
      if (d > 0.2) { p.pose = 'walk'; p.yaw = Math.atan2(dx, dz); p.phase += 1.3 * WALK_RATE * dt; p.x += dx / d * 1.3 * dt; p.z += dz / d * 1.3 * dt; } else p.pose = 'stand';
      if (l.life <= 0) { this.traffic.people.remove(p); this.leavers.splice(this.leavers.indexOf(l), 1); }
    }
    // upper-deck passengers (articulated, inside the bus)
    const I = b.I, BP = b.people;
    for (const p of this.pax) {
      const show = p.upper && p.state !== 'climbing' && p.state !== 'downstairs';
      if (!show) { if (p.person) { BP.remove(p.person); p.person = null; } continue; }
      if (!p.person) p.person = BP.add({ look: p.look });
      const pp = p.person, seated = p.state === 'seated';
      pp.x = p.x; pp.z = p.z + (seated ? 0.02 : 0); pp.y = I.floor + (seated ? 0.05 : 0);
      if (seated) { pp.pose = 'sit'; pp.yaw = Math.PI; }
      else { pp.pose = 'walk'; const dx = p.x - (p.px ?? p.x), dz = p.z - (p.pz ?? p.z); if (Math.abs(dx) + Math.abs(dz) > 1e-4) pp.yaw = Math.atan2(dx, dz); pp.phase += 0.9 * WALK_RATE * dt * (p.stagger > 0 ? 0.3 : 1); }
      pp.lean = (p.stagger * Math.sin(this.time * 14) * 0.25) + (seated ? 0 : -b.aLong * 0.03); pp.roll = p.stagger * 0.3 + (seated ? -b.aLat * 0.01 : -b.aLat * 0.04);
      p.px = p.x; p.pz = p.z;
    }
    BP.update(dt, this.time);
  }
  dropPerson(p) { if (p.person) { this.bus.people.remove(p.person); p.person = null; } }
  comfort(dt) {
    const b = this.bus;
    if (b.aLong < -2.8 && Math.abs(b.v) > 0.5) { if (this.penalty('hardbrake', t('msg.hardBrake'), 5 + this.standing * 2, 3 + this.standing * 0.5, 2.5)) this.audio.gasp(); }
    else if (Math.abs(b.aLat) > 2.5) this.penalty('swerve', t('msg.swerve'), 5, 3, 2.5);
    else if (Math.abs(b.v) > 2 && Math.abs(b.aLong) < 1.6 && Math.abs(b.aLat) < 1.6) this.sat = Math.min(100, this.sat + dt * 0.25);
  }
  runEvents(dt) {
    const e = this.events[0]; if (!e || this.time < e.at) return;
    const L = this.legs[this.leg];
    const bl = this.traffic.busLane(this.bus, L.e, { dx: L.dx, dz: L.dz });
    const remaining = bl ? bl.lane.len - bl.d : 0;
    if (e.kind === 'rain') { this.events.shift(); this.startRain(); return; }
    if (!bl || remaining < 120 || this.door !== 'closed' || Math.abs(this.bus.v) < 2) { e.at = this.time + 3; return; }
    if (this.dock || (this.works && this.works.leg === L)) { e.at = this.time + 4; return; }
    this.events.shift();
    if (e.kind === 'cyclist') { if (this.traffic.spawnCyclist(bl, 55 + Math.random() * 30)) this.toast(t('msg.cyclist'), 'warn'); }
    else if (e.kind === 'taxi') this.traffic.spawnTaxiCutIn(bl, 45 + Math.random() * 15);
    else if (e.kind === 'jaywalker') { const v = Math.abs(this.bus.v); if (this.traffic.spawnJaywalker(bl, Math.max(22, v * v / 4 + 14))) this.toast(t('msg.jay'), 'bad'); this.audio.horn(0); }
  }
  startRain() {
    if (this.rain) return; this.rain = true; this.weatherCtl(true);
    this.toast(t('msg.rain'), 'warn');
  }
  finish() {
    if (this.finished) return; this.finished = true;
    const avgP = this.precisions.length ? this.precisions.reduce((a, b) => a + b, 0) / this.precisions.length : 0;
    const sat = Math.max(0, Math.round(this.sat));
    const clean = this.violations.red === 0 && this.violations.ped === 0 && this.violations.crash === 0;
    const missions = [
      { text: t('m1'), ok: true },
      { text: t('m2v', { v: Math.round(avgP) }), ok: avgP >= 80 },
      { text: t('m3v', { v: sat }), ok: sat >= 70 && clean },
    ];
    const bonus = sat * 3;
    this.score += bonus;
    this.result = { score: Math.round(this.score), stars: missions.filter(m => m.ok).length, missions, avgP: Math.round(avgP), sat, bonus, time: this.time, violations: this.violations, rewinds: this.rewinds };
    this.onFinish?.(this.result);
  }
}
