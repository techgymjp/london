// Road network: axis-aligned edges between nodes (junctions / roundabouts / dead ends).
// Coordinates: x = east, z = south (north = -z). UK: drive on the LEFT, roundabouts clockwise.
export const WS = 4.5;          // pavement width
export const FILLET = 6;        // junction kerb corner radius
export const FLARE = 6;         // roundabout entry flare

export class Network {
  constructor(stage) {
    this.stage = stage;
    this.nodes = new Map();
    for (const [id, n] of Object.entries(stage.nodes)) {
      const [x, z, type = 'j', o = {}] = n;
      this.nodes.set(id, { id, x, z, type, arms: [], lights: false, ...o });
    }
    this.edges = [];
    for (const [a, b, o = {}] of stage.edges) {
      const A = this.nodes.get(a), B = this.nodes.get(b);
      if (!A || !B) throw new Error('bad edge ' + a + b);
      if (A.x !== B.x && A.z !== B.z) throw new Error('edge not axis aligned ' + a + '-' + b);
      const len = Math.hypot(B.x - A.x, B.z - A.z);
      const dx = (B.x - A.x) / len, dz = (B.z - A.z) / len;
      const e = { id: this.edges.length, a: A, b: B, len, dx, dz, hw: o.hw || 7, ws: o.ws ?? WS, o };
      this.edges.push(e);
      A.arms.push({ edge: e, dx, dz, hw: e.hw, out: true });
      B.arms.push({ edge: e, dx: -dx, dz: -dz, hw: e.hw, out: false });
    }
    for (const n of this.nodes.values()) {
      n.hwCore = Math.max(0, ...n.arms.map(a => a.hw));
      if (n.type === 'r') {
        n.Ro = n.Ro || 24; n.Ri = n.Ri || 13; n.Rl = (n.Ri + n.Ro) / 2;
        n.N = n.Ro + FLARE + 4;
      } else if (n.type === 'e') {
        n.N = 0;
      } else {
        n.N = n.hwCore + FILLET + 1;
        if (n.lights === false && n.arms.length >= 3 && n.noLights !== true) n.lights = true;
      }
      n.stopDist = n.type === 'r' ? n.Ro + 1.0 : n.N + 4.5;
      n.lightOffset = (n.x * 0.37 + n.z * 0.11) % 36;
      n.island = n.island || 0; // monument exclusion radius on roundabout island
    }
    this.obstacles = []; // {x,z,hx,hz,rot, kind} static OBBs
    this.buildLanes();
  }
  node(id) { return this.nodes.get(id); }
  edgeBetween(a, b) { return this.edges.find(e => (e.a.id === a && e.b.id === b) || (e.a.id === b && e.b.id === a)); }

  // Traffic signal state for an approach arriving at node n travelling along (dx,dz).
  signal(n, dx, dz, time) {
    if (!n.lights) return 'green';
    const t = ((time + n.lightOffset) % 36 + 36) % 36;
    const phaseA = Math.abs(dx) > 0.5; // travelling east-west
    const p = phaseA ? t : (t + 18) % 36;
    if (p < 2) return 'redamber';
    if (p < 14) return 'green';
    if (p < 17) return 'amber';
    return 'red';
  }

  // 0 road, 1 pavement/kerb/island (mountable), 2 blocked
  classify(x, z) {
    for (const n of this.nodes.values()) {
      if (n.type !== 'r') continue;
      const r = Math.hypot(x - n.x, z - n.z);
      if (r < n.Ri) return r < n.island ? 2 : 1;
    }
    for (const e of this.edges) {
      const px = x - e.a.x, pz = z - e.a.z;
      const t = px * e.dx + pz * e.dz;
      if (t < 0 || t > e.len) continue;
      const lat = Math.abs(px * e.dz - pz * e.dx);
      if (lat <= e.hw) return 0;
    }
    for (const n of this.nodes.values()) {
      const lx = x - n.x, lz = z - n.z;
      if (Math.abs(lx) > n.N + 1 || Math.abs(lz) > n.N + 1) continue;
      if (n.type === 'r') {
        const r = Math.hypot(lx, lz);
        if (r <= n.Ro) return 0;
        for (const a of n.arms) {
          const t = lx * a.dx + lz * a.dz, lat = Math.abs(lx * a.dz - lz * a.dx);
          const t0 = Math.sqrt(Math.max(0, n.Ro * n.Ro - (a.hw + FLARE) ** 2));
          if (t >= t0 && t <= n.Ro + FLARE && lat <= a.hw + Math.min(FLARE, n.Ro + FLARE - t)) return 0;
        }
      } else if (n.type === 'j') {
        if (Math.abs(lx) <= n.hwCore && Math.abs(lz) <= n.hwCore) return 0;
        for (const q of this.quadrants(n)) {
          if (!q.A || !q.B) continue;
          const u = lx * q.e1x + lz * q.e1z, v = lx * q.e2x + lz * q.e2z;
          const cu = q.B.hw + FILLET, cv = q.A.hw + FILLET;
          if (u >= q.B.hw && u <= cu && v >= q.A.hw && v <= cv && Math.hypot(u - cu, v - cv) >= FILLET) return 0;
        }
      }
    }
    // pavement?
    for (const e of this.edges) {
      const px = x - e.a.x, pz = z - e.a.z;
      const t = px * e.dx + pz * e.dz;
      if (t < 0 || t > e.len) continue;
      const lat = Math.abs(px * e.dz - pz * e.dx);
      if (lat <= e.hw + e.ws) return 1;
    }
    for (const n of this.nodes.values()) {
      if (Math.abs(x - n.x) <= n.N && Math.abs(z - n.z) <= n.N) return 1;
    }
    return 2;
  }
  onBridge(x, z) {
    const r = this.stage.river; if (!r) return false;
    const c = r.axis === 'x' ? x : z; return c > r.from && c < r.to;
  }

  // quadrant frames for a junction/roundabout: e1 = direction of arm A, e2 = e1 rotated +90deg (clockwise on map)
  quadrants(n) {
    if (n._q) return n._q;
    const dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]];
    const armIn = (dx, dz) => n.arms.find(a => Math.round(a.dx) === dx && Math.round(a.dz) === dz);
    n._q = dirs.map((d, i) => {
      const d2 = dirs[(i + 1) % 4];
      return { e1x: d[0], e1z: d[1], e2x: d2[0], e2z: d2[1], A: armIn(d[0], d[1]), B: armIn(d2[0], d2[1]) };
    });
    return n._q;
  }

  // Edge-local coordinates of a point for edge e: t along a->b, lat (+ = left of a->b)
  local(e, x, z) {
    const px = x - e.a.x, pz = z - e.a.z;
    return { t: px * e.dx + pz * e.dz, lat: px * e.dz - pz * e.dx };
  }
  toWorld(e, t, lat) { return { x: e.a.x + e.dx * t + e.dz * lat, z: e.a.z + e.dz * t - e.dx * lat }; }
  // Nearest edge to point (for off-route detection)
  edgeAt(x, z, margin = 2) {
    let best = null, bd = 1e9;
    for (const e of this.edges) {
      const { t, lat } = this.local(e, x, z);
      if (t < -2 || t > e.len + 2) continue;
      const d = Math.abs(lat) - e.hw;
      if (d < margin && d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // ---------- AI lane paths ----------
  buildLanes() {
    this.lanes = []; // directed lanes on edges
    for (const e of this.edges) {
      if (e.o.noTraffic) continue;
      for (const fwd of [true, false]) {
        const from = fwd ? e.a : e.b, to = fwd ? e.b : e.a;
        const dx = fwd ? e.dx : -e.dx, dz = fwd ? e.dz : -e.dz;
        const lx = dz, lz = -dx; // left
        const off = e.hw / 2;
        const t0 = from.N + 0.5, t1 = e.len - to.N - 0.5;
        if (t1 - t0 < 2) continue;
        const p0 = { x: from.x + dx * t0 + lx * off, z: from.z + dz * t0 + lz * off };
        const p1 = { x: from.x + dx * t1 + lx * off, z: from.z + dz * t1 + lz * off };
        const lane = { edge: e, from, to, dx, dz, lx, lz, off, pts: [p0, p1], kind: 'lane', stopAt: to.type === 'e' ? null : (t1 - t0) - (to.stopDist - to.N) };
        lane.len = t1 - t0;
        this.lanes.push(lane);
      }
    }
    for (const l of this.lanes) l.next = this.lanes.filter(m => m.from === l.to && m.edge !== l.edge);
  }
  // connector polyline from lane `a` into lane `b` through node
  connector(a, b) {
    const key = a.edge.id + (a.from.id) + '>' + b.edge.id + b.to.id;
    this._conn = this._conn || new Map();
    if (this._conn.has(key)) return this._conn.get(key);
    const n = a.to, P = a.pts[1], Q = b.pts[0];
    let pts = [];
    if (n.type === 'r') {
      const phi = Math.atan2(-a.dz, -a.dx), psi = Math.atan2(b.dz, b.dx); // arm angles (outward)
      const Rl = n.Rl, Ro = n.Ro;
      const aIn = 0.42, aOut = 0.75;
      let s = phi + aIn, f = psi - aOut;
      while (f <= s + 0.05) f += Math.PI * 2;
      const ringPt = (t) => ({ x: n.x + Math.cos(t) * Rl, z: n.z + Math.sin(t) * Rl });
      const tan = (t) => ({ x: -Math.sin(t), z: Math.cos(t) }); // clockwise on the map
      const E1 = { x: n.x + Math.cos(phi) * (Ro + 3) + a.lx * a.off, z: n.z + Math.sin(phi) * (Ro + 3) + a.lz * a.off };
      const X1 = { x: n.x + Math.cos(psi) * (Ro + 8) + b.lx * b.off, z: n.z + Math.sin(psi) * (Ro + 4) + b.lz * b.off };
      pts.push(P);
      pts.push(...hermite(E1, { x: a.dx, z: a.dz }, ringPt(s), tan(s), 10));
      for (let t = s + 0.12; t < f; t += 0.12) pts.push(ringPt(t));
      pts.push(...hermite(ringPt(f), tan(f), X1, { x: b.dx, z: b.dz }, 10));
      pts.push(Q);
    } else {
      const cross = a.dx * b.dz - a.dz * b.dx;
      if (Math.abs(cross) < 0.01) pts = [P, Q];
      else {
        // intersection of P + a.d*s and Q - b.d*u
        const s = ((Q.x - P.x) * b.dz - (Q.z - P.z) * b.dx) / cross;
        const C = { x: P.x + a.dx * s, z: P.z + a.dz * s };
        for (let i = 0; i <= 10; i++) { const t = i / 10, u = 1 - t; pts.push({ x: u * u * P.x + 2 * u * t * C.x + t * t * Q.x, z: u * u * P.z + 2 * u * t * C.z + t * t * Q.z }); }
      }
    }
    const c = { kind: 'conn', node: n, pts, from: a, to: b };
    c.len = 0; for (let i = 1; i < pts.length; i++) c.len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z);
    this._conn.set(key, c);
    return c;
  }
}

// position + heading along a polyline at distance d
export function polyAt(pts, d, out = {}) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const L = Math.hypot(b.x - a.x, b.z - a.z);
    if (acc + L >= d || i === pts.length - 1) {
      const t = L > 0 ? Math.min(1, Math.max(0, (d - acc) / L)) : 0;
      out.x = a.x + (b.x - a.x) * t; out.z = a.z + (b.z - a.z) * t;
      out.dx = (b.x - a.x) / (L || 1); out.dz = (b.z - a.z) / (L || 1);
      return out;
    }
    acc += L;
  }
  out.x = pts[0].x; out.z = pts[0].z; out.dx = 1; out.dz = 0; return out;
}

// cubic Hermite between two points with tangent directions; returns points incl. both ends
export function hermite(A, dA, B, dB, n = 10) {
  const L = Math.hypot(B.x - A.x, B.z - A.z) * 0.7;
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, t2 = t * t, t3 = t2 * t;
    const h00 = 2 * t3 - 3 * t2 + 1, h10 = t3 - 2 * t2 + t, h01 = -2 * t3 + 3 * t2, h11 = t3 - t2;
    out.push({ x: h00 * A.x + h10 * dA.x * L + h01 * B.x + h11 * dB.x * L, z: h00 * A.z + h10 * dA.z * L + h01 * B.z + h11 * dB.z * L });
  }
  return out;
}
