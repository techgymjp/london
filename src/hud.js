import { t, tr } from './i18n.js';
// DOM heads-up display + minimap.
export class Hud {
  constructor(root) {
    this.root = root;
    root.innerHTML = `
    <div class="hud-tl">
      <div class="route-badge"><span id="h-route">11</span></div>
      <div class="nextstop"><div class="ns-main"><div class="lbl" data-i18n="hud.next">NEXT STOP</div><div id="h-stop" class="stopname"></div><div id="h-stopjp" class="stopjp"></div><div id="h-bell" class="bell" data-i18n="hud.stopping">● BUS STOPPING</div></div>
        <div class="ns-side"><div id="h-stopdist" class="ns-dist"></div><div id="h-waiting" class="ns-wait"></div></div></div></div>
    </div>
    <div class="hud-tc"><div id="h-nav" class="nav"><div id="h-navicon" class="navicon"></div><div><div id="h-navtext" class="navtext"></div><div id="h-navsub" class="navsub"></div></div><div id="h-navdist" class="navdist"></div></div>
      <div id="h-signal" class="signal"></div></div>
    <div class="hud-tr">
      <div class="score"><span class="lbl">SCORE</span><span id="h-score">0</span></div>
      <div class="row"><span class="lbl" data-i18n="hud.timetable"></span><span id="h-time"></span></div>
      <div class="row"><span class="lbl" data-i18n="hud.pax"></span><span id="h-pax"></span></div>
      <div class="row"><span class="lbl" data-i18n="hud.sat"></span><div class="bar"><div id="h-sat"></div></div></div>
    </div>
    <div class="hud-bl">
      <div class="speedo"><div id="h-speed">0</div><div class="unit">mph</div><div id="h-gear" class="gear">D</div></div>
      <div class="limit">20</div>
      <div id="h-door" class="door"></div>
    </div>
    <canvas id="h-map" class="minimap" width="220" height="220"></canvas>
    <div id="h-dock" class="dock hidden">
      <div class="dock-title" data-i18n="hud.dock"></div>
      <div class="dock-bar"><div class="dock-zone"></div><div class="dock-target"></div><div id="h-dockpos" class="dock-pos"></div></div>
      <div class="dock-row"><span><span data-i18n="hud.dockAlong"></span> <b id="h-dockalong"></b></span><span><span data-i18n="hud.dockGap"></span> <b id="h-dockgap"></b></span></div>
    </div>
    <div id="h-toasts" class="toasts"></div>
    <div id="h-board" class="boardpanel hidden"><div id="hb-title" class="bp-title"></div><div id="hb-lines" class="bp-lines"></div><div class="bp-bar"><div id="hb-bar"></div></div><div id="hb-sub" class="bp-sub"></div></div>
    <div id="h-stopres" class="stopres hidden"></div>`;
    this.$ = (id) => root.querySelector('#' + id);
  }
  toast(msg, kind = 'info') {
    const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = msg;
    const box = this.$('h-toasts'); box.prepend(t);
    while (box.children.length > 4) box.lastChild.remove();
    setTimeout(() => t.classList.add('out'), 2600); setTimeout(() => t.remove(), 3200);
  }
  stopResult(r) {
    const el = this.$('h-stopres');
    el.innerHTML = `<div class="rank r-${r.rank.replace('!', '')}">${r.rank}</div><div class="pts">+${r.total}</div><div class="det">${t('hud.stopRes', { a: (r.along >= 0 ? '+' : '') + r.along.toFixed(2), g: r.gap.toFixed(2) })}</div><div class="det">${r.timing}</div>`;
    el.classList.remove('hidden'); clearTimeout(this._sr); this._sr = setTimeout(() => el.classList.add('hidden'), 3500);
  }
  update(g) {
    const $ = this.$, b = g.bus, st = g.stage;
    $('h-route').textContent = st.routeNo;
    const s = g.stops[g.nextStop];
    if (s) {
      $('h-stop').textContent = s.name; $('h-stopjp').textContent = (document.documentElement.lang === 'en' ? '' : s.jp) + (s.terminus ? t('terminus') : '');
      const dist = g.distToStop(s);
      $('h-stop').classList.toggle('long', s.name.length > 18);
      $('h-stopdist').innerHTML = dist !== null ? (dist > 1 ? t('hud.distShort', { d: Math.round(dist) }) : t('hud.arrived')) : '';
      $('h-waiting').textContent = s.waitingCount > 0 ? t('hud.waiting', { n: s.waitingCount }) : (s.terminus ? '' : t('hud.noone'));
      const late = g.time - s.due;
      $('h-time').innerHTML = `${fmt(g.time)} <small class="${late > 30 ? 'late' : late < -30 ? 'early' : 'ok'}">${late >= 0 ? '+' : '-'}${fmt(Math.abs(late))}</small>`;
    }
    $('h-bell').style.display = g.bell ? '' : 'none';
    $('h-score').textContent = Math.round(g.score);
    $('h-pax').textContent = `${g.pax.length} / ${b.spec.capacity}`;
    const sat = $('h-sat'); sat.style.width = Math.max(0, g.sat) + '%'; sat.style.background = g.sat > 70 ? '#3fbf6f' : g.sat > 40 ? '#e8b02a' : '#e0412d';
    const mph = Math.abs(b.v) * 2.23694;
    $('h-speed').textContent = Math.round(mph); $('h-speed').className = mph > 23 ? 'over' : '';
    $('h-gear').textContent = b.reverse ? 'R' : 'D'; $('h-gear').className = 'gear' + (b.reverse ? ' rev' : '');
    const door = t({ closed: 'hud.doorClosed', boarding: 'hud.doorBoarding', done: 'hud.doorDone' }[g.door]);
    // door state: idle / ready to open (yellow, pulsing) / boarding (orange) / must close (red, pulsing)
    const ds = g.door === 'done' ? 'close' : g.door === 'boarding' ? 'boarding' : g.canOpen ? 'open' : 'idle';
    $('h-door').textContent = ds === 'close' ? t('door.close').replace('<br>', '') : ds === 'open' ? t('door.open').replace('<br>', '') : door; $('h-door').className = 'door ds-' + ds;
    // door lever switch (touch): knob up = closed, down = open; the side that needs pressing flashes
    const sw = document.getElementById('door-switch');
    if (sw && sw.dataset.state !== ds) {
      sw.dataset.state = ds;
      sw.className = 'door-lever st-' + ds;
      if (ds === 'close' && navigator.vibrate) navigator.vibrate([120, 80, 120]);
    }
    // nav
    const n = g.nav;
    if (n) {
      $('h-navtext').innerHTML = n.text; $('h-navsub').textContent = n.sub || '';
      $('h-navdist').textContent = n.kind === 'end' ? '' : `${Math.round(n.dist)} m`;
      $('h-navicon').className = 'navicon nav-' + n.kind; $('h-navicon').textContent = n.kind === 'round' ? n.exit : '';
    }
    const sg = g.signalAhead;
    const sigEl = $('h-signal');
    if (sg && sg.dist < 80 && sg.dist > -2) { sigEl.className = 'signal s-' + sg.state; sigEl.innerHTML = '<i></i><i></i><i></i>'; } else sigEl.className = 'signal hidden';
    // docking gauge
    const d = g.dock;
    const dock = $('h-dock');
    if (d && d.along > -45) {
      dock.classList.remove('hidden');
      const x = Math.max(-10, Math.min(10, d.along));
      $('h-dockpos').style.left = (50 + x * 5) + '%';
      $('h-dockpos').className = 'dock-pos' + (Math.abs(d.along) < 0.5 ? ' good' : Math.abs(d.along) < 2 ? ' ok' : '');
      $('h-dockalong').textContent = (d.along >= 0 ? '+' : '') + d.along.toFixed(1) + ' m';
      $('h-dockgap').textContent = d.gap.toFixed(2) + ' m';
      $('h-dockgap').className = d.gap <= 0.35 ? 'good' : d.gap <= 1.2 ? 'ok' : 'bad';
    } else dock.classList.add('hidden');
    this.boardPanel(g);
    this.minimap(g);
    this.stackTop();
  }
  // big centre panel while passengers get on/off, then a clear "close the doors" prompt
  boardPanel(g) {
    const el = this.$('h-board'), s = g.stops[g.nextStop];
    // the stop-precision result pops up for a few seconds when the doors open: show it first, then this panel
    const show = !!s && g.door !== 'closed' && this.$('h-stopres').classList.contains('hidden');
    this.root.classList.toggle('boarding', show);
    if (!show) { el.classList.add('hidden'); this._bpTotal = 0; return; }
    const off = g.pax.filter(p => p.dest === g.nextStop).length;
    const on = s.waitingCount + g.walkers.length;
    const left = off + on;
    if (!this._bpTotal || left > this._bpTotal) this._bpTotal = Math.max(1, left);
    el.classList.remove('hidden');
    if (g.door === 'boarding') {
      el.className = 'boardpanel bp-busy';
      this.$('hb-title').textContent = t('bp.title');
      this.$('hb-lines').innerHTML = `<span>⬇ ${t('bp.off', { n: off })}</span><span>⬆ ${t('bp.on', { n: on })}</span>`;
      this.$('hb-bar').style.width = Math.round(100 * (1 - left / this._bpTotal)) + '%';
      this.$('hb-sub').textContent = t('bp.wait');
    } else {
      el.className = 'boardpanel bp-done';
      this.$('hb-title').textContent = s.terminus ? t('msg.terminus') : t('bp.done');
      this.$('hb-lines').innerHTML = s.terminus ? '' : `<span>${t('bp.close')}</span>`;
      this.$('hb-bar').style.width = '100%';
      this.$('hb-sub').textContent = s.terminus ? '' : t('bp.closeHint');
    }
  }
  // in portrait the top panels sit in a column; place each under the previous one using real heights
  stackTop() {
    const W = innerWidth, H = innerHeight;
    const portrait = H > W && W <= 700, shortLand = W > H && H <= 500;
    const tl = this.root.querySelector('.hud-tl'), tr = this.root.querySelector('.hud-tr'), tc = this.root.querySelector('.hud-tc');
    const pause = document.getElementById('btn-pause');
    if (portrait) {
      // column: next stop, score bar, sat-nav (centred); pause under the sat-nav on the right
      const y1 = tl.offsetTop + tl.offsetHeight + 4;
      tr.style.top = y1 + 'px';
      const y2 = y1 + tr.offsetHeight + 6;
      tc.style.top = y2 + 'px'; if (pause) pause.style.top = (y2 + tc.offsetHeight + 8) + 'px';
      this.$('h-toasts').style.top = (y2 + tc.offsetHeight + 8 + (pause ? pause.offsetHeight + 6 : 0)) + 'px';
    } else if (shortLand) {
      // top row: next stop (left) and score bar (right); sat-nav centred below; pause under the score bar
      tr.style.top = '';
      const y = Math.max(tl.offsetTop + tl.offsetHeight, tr.offsetTop + tr.offsetHeight) + 6;
      tc.style.top = y + 'px'; if (pause) pause.style.top = (tr.offsetTop + tr.offsetHeight + 6) + 'px';
      this.$('h-toasts').style.top = (y + tc.offsetHeight + 6) + 'px';
    } else { tr.style.top = tc.style.top = ''; if (pause) pause.style.top = ''; this.$('h-toasts').style.top = ''; }
  }
  minimap(g) {
    const c = this.$('h-map'), x = c.getContext('2d'), W = c.width, H = c.height;
    const b = g.bus, f = b.centre(), sc = 0.55;
    x.clearRect(0, 0, W, H);
    x.save(); x.beginPath(); x.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); x.clip();
    x.fillStyle = 'rgba(20,24,28,0.82)'; x.fillRect(0, 0, W, H);
    x.translate(W / 2, H / 2 + 30); x.rotate(b.yaw); x.scale(sc, sc); x.translate(-f.x, -f.z);
    const r = g.stage.river;
    if (r) { x.fillStyle = '#2a4a66'; if (r.axis === 'x') x.fillRect(r.from, -5000, r.to - r.from, 10000); else x.fillRect(-5000, r.from, 10000, r.to - r.from); }
    x.lineCap = 'round';
    x.strokeStyle = '#5a5f66'; x.lineWidth = 14;
    for (const e of g.net.edges) { x.beginPath(); x.moveTo(e.a.x, e.a.z); x.lineTo(e.b.x, e.b.z); x.stroke(); }
    for (const n of g.net.nodes.values()) if (n.type === 'r') { x.beginPath(); x.arc(n.x, n.z, n.Ro, 0, Math.PI * 2); x.lineWidth = 12; x.stroke(); }
    // route
    x.strokeStyle = '#e8393b'; x.lineWidth = 6; x.beginPath();
    for (let i = g.leg; i < g.legs.length; i++) { const l = g.legs[i]; if (i === g.leg) x.moveTo(f.x, f.z); x.lineTo(l.b.x, l.b.z); }
    x.stroke();
    for (const s of g.stops) { if (s.served) continue; x.fillStyle = s === g.stops[g.nextStop] ? '#ffd23f' : '#fff'; x.beginPath(); x.arc(s.pole.x, s.pole.z, 9, 0, Math.PI * 2); x.fill(); }
    x.fillStyle = '#bbb';
    for (const c2 of g.traffic.cars) { x.fillRect(c2.x - 3, c2.z - 3, 6, 6); }
    x.restore();
    // bus arrow (always pointing up)
    x.fillStyle = '#ff3b30'; x.beginPath(); x.moveTo(W / 2, H / 2 + 18); x.lineTo(W / 2 - 8, H / 2 + 40); x.lineTo(W / 2 + 8, H / 2 + 40); x.fill();
    x.fillStyle = '#fff'; x.font = 'bold 12px sans-serif'; x.textAlign = 'center'; x.fillText('N', W / 2 + Math.sin(-b.yaw) * -(W / 2 - 14), H / 2 - Math.cos(-b.yaw) * (W / 2 - 14) + 4);
  }
}
function fmt(s) { s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; }
