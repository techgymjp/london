// Injected into the page for testing: pure-pursuit driver along the route lanes.
window.__autopilot = (opts = {}) => {
  const g = window.__game(); const net = g.net;
  const pts = [];
  let prevLane = null;
  g.legs.forEach((l) => {
    const lane = net.lanes.find(x => x.edge === l.e && Math.abs(x.dx - l.dx) < 0.01 && Math.abs(x.dz - l.dz) < 0.01);
    if (prevLane) pts.push(...net.connector(prevLane, lane).pts);
    pts.push(...lane.pts); prevLane = lane;
  });
  // densify
  const P = [];
  for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; const L = Math.hypot(b.x - a.x, b.z - a.z); const n = Math.max(1, Math.ceil(L / 2)); for (let k = 0; k < n; k++) P.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); }
  let idx = 0;
  const st = { phase: 'drive', t: 0 };
  return (g) => {
    const b = g.bus, f = b.frontPoint();
    // nearest index forward
    let best = idx, bd = 1e9; for (let i = idx; i < Math.min(P.length, idx === 0 ? P.length : idx + 40); i++) { const d = Math.hypot(P[i].x - b.x, P[i].z - b.z); if (d < bd) { bd = d; best = i; } } idx = best;
    const s = g.stops[g.nextStop];
    let latShift = 0, target = opts.speed || 8;
    if (s && s.geom && g.legs[g.leg].e === s.edge) {
      const along = s.geom.along;
      if (along > -40 && along < 2) latShift = Math.min(1, (along + 40) / 18) * (s.hw / 2 - 1.75);
      if (along > -40) target = Math.max(0, Math.min(target, Math.sqrt(Math.max(0, -along) * 2 * 1.1)));
    }
    for (const w of g.traffic.statics) if (w.kind === 'works') {
      const rx = w.x - b.x, rz = w.z - b.z, al = rx * b.fx + rz * b.fz;
      if (al > -25 && al < 55) latShift = -(g.legs[g.leg].e.hw) * 0.85;
    }
    const look = Math.min(P.length - 1, idx + 5);
    let tp = P[look];
    const nx = P[Math.min(P.length - 1, look + 1)], dx = nx.x - tp.x, dz = nx.z - tp.z, L = Math.hypot(dx, dz) || 1;
    tp = { x: tp.x + dz / L * latShift, z: tp.z - dx / L * latShift };
    // pure pursuit from rear axle
    const rx = tp.x - b.x, rz = tp.z - b.z;
    const fx = b.fx, fz = b.fz, lx = fz, lz = -fx;
    const ldist = Math.hypot(rx, rz), latErr = rx * lx + rz * lz;
    const curv = 2 * latErr / (ldist * ldist);
    const wantSteer = Math.atan(curv * b.spec.wheelbase);
    const inp = { steerAxis: 0 };
    const vmax = b.spec.steerMax / (1 + Math.abs(b.v) * 0.06);
    inp.steerAxis = Math.max(-1, Math.min(1, wantSteer / vmax));
    // slow for curves (connector points are dense with direction change)
    const ahead = P[Math.min(P.length - 1, idx + 12)], ah2 = P[Math.min(P.length - 1, idx + 14)];
    const turn = Math.abs(Math.atan2(ah2.z - ahead.z, ah2.x - ahead.x) - Math.atan2(nx.z - tp.z, nx.x - tp.x));
    if (turn > 0.2 && turn < 6) target = Math.min(target, 5);
    // signals
    if (g.signalAhead && g.signalAhead.state !== 'green' && g.signalAhead.dist > 0 && g.signalAhead.dist < 35) target = Math.min(target, Math.sqrt(Math.max(0, g.signalAhead.dist - 1.5) * 2 * 1.2));
    if (g.door !== 'closed') { if (g.door === 'done') inp.door = true; return inp; }
    if (s && s.geom && Math.abs(s.geom.along) < 4 && Math.abs(b.v) < 0.1 && g.legs[g.leg].e === s.edge && !s.served) { inp.door = true; inp.brake = true; return inp; }
    if (b.v < target - 0.3) inp.throttle = true; else if (b.v > target + 0.3) { inp.brake = true; inp.brakeAxis = Math.max(0.12, Math.min(0.55, (b.v - target) / 4)); }
    return inp;
  };
};
