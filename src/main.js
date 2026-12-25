import * as THREE from 'three';
import { STAGES, BUSES, LANDMARK_INFO } from './stages.js';
import { Game } from './game.js';
import { Hud } from './hud.js';
import { Audio } from './audio.js';
import * as TX from './textures.js';
import * as V from './vehicles.js';
import { BUS_SPECS } from './bus.js';
import { Music } from './music.js';
import { t, lang, setLang, applyStatic, onLang, setTouchMode, LANGS, stageName, stageSub, busName, busDesc, unlockText, lmName, lmNameEn, lmDesc, stopLocal } from './i18n.js';
import { Ads, isNativeApp } from './ads.js';
const CapApp = window.Capacitor?.Plugins?.App, CapShare = window.Capacitor?.Plugins?.Share;
const SHARE_URL = 'https://techgymjp.github.io/london/'; // the URL shared from the results screen (web and app): the web version on GitHub Pages

// ---------- save data ----------
const SAVE_KEY = 'londonTopDeck.v1';
const save = (() => { try { return JSON.parse(localStorage.getItem(SAVE_KEY)) || {}; } catch { return {}; } })();
save.stars ??= {}; save.best ??= {}; save.bus ??= 'modern-red';
const persist = () => { try { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); } catch { } };
const totalStars = () => Object.values(save.stars).reduce((a, b) => a + b, 0);
const cleared = (no) => (save.stars[STAGES[no - 1]?.id] || 0) > 0;
const DEBUG = { unlock: false, rain: null };
Object.assign(DEBUG, { unlock: new URLSearchParams(location.search).has('unlock'), rain: new URLSearchParams(location.search).get('rain') }); // @web-only
const stageUnlocked = (i) => i === 0 || cleared(i) || DEBUG.unlock;
const busUnlocked = (b) => !b.unlock || (b.unlock.stars && totalStars() >= b.unlock.stars) || (b.unlock.stage && cleared(b.unlock.stage)) || DEBUG.unlock;

// ---------- renderer / scene ----------
const canvas = document.getElementById('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
// near plane 0.2 m: mobile GPUs may have a 16-bit depth buffer; a larger near value avoids z-fighting (flicker)
const camera = new THREE.PerspectiveCamera(72, 1, 0.2, 2800);
const hemi = new THREE.HemisphereLight(0xe6eef6, 0x5d584f, 1.55); scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d8, 1.6); sun.position.set(-0.6, 1, 0.35); scene.add(sun);
const skyMat = new THREE.MeshBasicMaterial({ map: TX.skyTexture(false), side: THREE.BackSide, fog: false, depthWrite: false });
const sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 32, 16), skyMat); scene.add(sky);
scene.fog = new THREE.Fog(0xc9d3da, 120, 1300);
// rain streaks around the camera
const rainGeo = new THREE.BufferGeometry(); const RN = 1400; const rainPos = new Float32Array(RN * 6);
rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: 0xaabbc8, transparent: true, opacity: 0.45 }));
rain.frustumCulled = false; rain.visible = false; scene.add(rain);
for (let i = 0; i < RN; i++) { rainPos[i * 6] = (Math.random() - 0.5) * 60; rainPos[i * 6 + 1] = Math.random() * 30; rainPos[i * 6 + 2] = (Math.random() - 0.5) * 60; }
function setWeather(isRain) {
  rain.visible = isRain;
  skyMat.map = TX.skyTexture(isRain); skyMat.needsUpdate = true;
  scene.fog.color.setHex(isRain ? 0x8e979c : 0xc9d3da); scene.fog.near = isRain ? 40 : 120; scene.fog.far = isRain ? 650 : 1300;
  hemi.intensity = isRain ? 1.1 : 1.55; sun.intensity = isRain ? 0.5 : 1.6;
}
function resize() { const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false); camera.aspect = w / h; camera.fov = w / h < 1 ? 85 : 72; camera.updateProjectionMatrix(); }
addEventListener('resize', resize); resize();

const audio = new Audio();
const music = new Music();
Ads.setSoundHooks({ suspend: () => audio.ctx?.suspend(), resume: () => { if (!document.hidden) audio.ctx?.resume(); } });
// render all music before the game can start
{
  const btn = document.getElementById('btn-start'); const label = btn.textContent;
  btn.disabled = true; btn.textContent = t('title.loading', { p: 0 });
  music.load((p) => { btn.textContent = t('title.loading', { p: Math.round(p * 100) }); })
    .catch((e) => console.warn('music failed', e))
    .finally(() => { btn.disabled = false; btn.textContent = t('title.start'); });
}
function startAudio() { audio.start(); if (audio.ctx && !music.ctx) music.attach(audio.ctx, audio.master); }
const hud = new Hud(document.getElementById('hud'));
let game = null, paused = false, state = 'menu';

// ---------- input ----------
const keys = new Set();
const inp = { throttle: false, brake: false, left: false, right: false, door: false, reverseToggle: false };
const touch = { throttle: false, brake: false, left: false, right: false };
addEventListener('keydown', (e) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (state !== 'play') return;
  if (e.code === 'Space' || e.code === 'Enter') inp.door = true;
  if (e.code === 'KeyR') inp.reverseToggle = true;
  if (e.code === 'KeyH') audio.horn();
  if (e.code === 'KeyC') { game.bus.look.yaw = 0; game.bus.look.pitch = -0.1; }
  if (e.code === 'KeyB') { music.enabled = !(music.enabled ?? true); music.setEnabled(music.enabled); hud.toast(music.enabled ? 'BGM ON' : 'BGM OFF'); }
  if (e.code === 'KeyM') { audio.setMuted(!audio.muted); hud.toast(audio.muted ? t('msg.mute') : t('msg.sound')); }
  if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); if (state === 'play' && !paused) togglePause(); });
// mouse / touch look
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag || drag.id !== e.pointerId || !game) return;
  const k = 0.0045 * (e.pointerType === 'touch' ? 1.3 : 1);
  game.bus.look.yaw = Math.max(-2.8, Math.min(2.8, game.bus.look.yaw - (e.clientX - drag.x) * k));
  game.bus.look.pitch = Math.max(-0.8, Math.min(0.6, game.bus.look.pitch - (e.clientY - drag.y) * k));
  drag.x = e.clientX; drag.y = e.clientY;
});
canvas.addEventListener('pointerup', () => drag = null);
canvas.addEventListener('pointercancel', () => drag = null);
canvas.addEventListener('dblclick', () => { if (game) { game.bus.look.yaw = 0; game.bus.look.pitch = -0.1; } });
// touch buttons
document.querySelectorAll('[data-t]').forEach(btn => {
  const k = btn.dataset.t;
  const on = (e) => { e.preventDefault(); if (k === 'door') inp.door = true; else if (k === 'doorOpen') inp.doorOpen = true; else if (k === 'doorClose') inp.doorClose = true; else if (k === 'rev') inp.reverseToggle = true; else touch[k] = true; btn.classList.add('on'); };
  const off = (e) => { e.preventDefault(); if (k in touch) touch[k] = false; btn.classList.remove('on'); };
  btn.addEventListener('pointerdown', on); btn.addEventListener('pointerup', off); btn.addEventListener('pointerleave', off); btn.addEventListener('pointercancel', off);
});
function gamepad() {
  const gp = navigator.getGamepads?.()[0]; if (!gp) return null;
  return { steerAxis: Math.abs(gp.axes[0]) > 0.08 ? -gp.axes[0] : 0, throttleAxis: gp.buttons[7]?.value || 0, brakeAxis: gp.buttons[6]?.value || 0, door: gp.buttons[0]?.pressed, rev: gp.buttons[3]?.pressed };
}
let gpPrev = {};
function readInput() {
  inp.throttle = keys.has('ArrowUp') || keys.has('KeyW') || touch.throttle;
  inp.brake = keys.has('ArrowDown') || keys.has('KeyS') || touch.brake;
  inp.left = keys.has('ArrowLeft') || keys.has('KeyA') || touch.left;
  inp.right = keys.has('ArrowRight') || keys.has('KeyD') || touch.right;
  inp.steerAxis = 0; inp.throttleAxis = undefined; inp.brakeAxis = undefined;
  const gp = gamepad();
  if (gp) {
    inp.steerAxis = gp.steerAxis;
    if (gp.throttleAxis > 0.05) { inp.throttle = true; inp.throttleAxis = gp.throttleAxis; }
    if (gp.brakeAxis > 0.05) { inp.brake = true; inp.brakeAxis = gp.brakeAxis; }
    if (gp.door && !gpPrev.door) inp.door = true; if (gp.rev && !gpPrev.rev) inp.reverseToggle = true; gpPrev = gp;
  }
}

// ---------- screens ----------
const $ = (id) => document.getElementById(id);
const BANNER_SCREENS = ['title-screen', 'help-screen', 'result-screen'];
function show(id) { for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== id); Ads.setBanner(BANNER_SCREENS.includes(id)); }
// full-screen ad at every "start playing / back to the top / resume / play again", then continue
async function withAd(fn) { await Ads.showInterstitial(); fn(); }
function renderStages() {
  const list = $('stage-list'); list.innerHTML = '';
  STAGES.forEach((s, i) => {
    const unlocked = stageUnlocked(i), stars = save.stars[s.id] || 0;
    const el = document.createElement('button'); el.className = 'stage-card' + (unlocked ? '' : ' locked');
    el.innerHTML = `<div class="sc-no">STAGE ${s.no}</div><div class="sc-route">${s.routeNo}</div><div class="sc-name">${stageName(s)}</div><div class="sc-sub">${stageSub(s)}</div>
      <div class="sc-stars">${'★'.repeat(stars)}<span>${'★'.repeat(3 - stars)}</span></div>${save.best[s.id] ? `<div class="sc-best">BEST ${save.best[s.id]}</div>` : ''}${unlocked ? '' : `<div class="sc-lock">${t('stages.locked')}</div>`}`;
    if (unlocked) el.onclick = () => withAd(() => startStage(s));
    list.appendChild(el);
  });
  $('total-stars').textContent = totalStars();
  const b = BUSES.find(b => b.id === save.bus) || BUSES[0];
  $('cur-bus').textContent = busName(b);
}
// English name under the local landmark name (not needed in English)
const lmEn = l => lmNameEn(l) === lmName(l) ? '' : lmNameEn(l);
// garage with a 3D turntable
let garage = null;
function openGarage() {
  show('garage-screen');
  if (!garage) {
    const r = new THREE.WebGLRenderer({ canvas: $('garage-canvas'), antialias: true, alpha: true });
    r.outputColorSpace = THREE.SRGBColorSpace; r.setPixelRatio(Math.min(devicePixelRatio, 2));
    const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xffffff, 0x666655, 1.8)); const d = new THREE.DirectionalLight(0xffffff, 1.6); d.position.set(3, 5, 4); sc.add(d);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 48), new THREE.MeshLambertMaterial({ color: 0x3a3d42 })); floor.rotation.x = -Math.PI / 2; sc.add(floor);
    const cam = new THREE.PerspectiveCamera(35, 1, 0.1, 100); cam.position.set(11, 4.2, 12); cam.lookAt(0, 1.9, 0);
    garage = { r, sc, cam, model: null, sel: save.bus };
  }
  const list = $('bus-list'); list.innerHTML = '';
  for (const b of BUSES) {
    const ok = busUnlocked(b);
    const el = document.createElement('button'); el.className = 'bus-card' + (ok ? '' : ' locked') + (b.id === save.bus ? ' sel' : '');
    const sp = BUS_SPECS[b.type];
    el.innerHTML = `<div class="bc-name">${busName(b)}</div><div class="bc-desc">${busDesc(b)}</div><div class="bc-spec">${t('garage.spec', { len: sp.length, cap: sp.capacity, mph: Math.round(sp.maxSpeed * 2.237) })}</div>${ok ? '' : `<div class="bc-lock">🔒 ${unlockText(b.unlock)}</div>`}`;
    el.onclick = () => { garage.sel = b.id; if (ok) { save.bus = b.id; persist(); } openGarage(); };
    list.appendChild(el);
  }
  showGarageModel(garage.sel);
}
function showGarageModel(id) {
  const b = BUSES.find(x => x.id === id);
  if (garage.model) garage.sc.remove(garage.model);
  garage.model = V.createBusModel(b.type, b.livery, { route: '11', destination: 'TRAFALGAR SQ' });
  garage.sc.add(garage.model);
  $('garage-name').textContent = busName(b) + (busUnlocked(b) ? '' : t('garage.notOwned'));
}
function garageLoop() {
  if (state === 'garage' && garage) {
    const c = $('garage-canvas'); const w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.floor(w * garage.r.getPixelRatio())) { garage.r.setSize(w, h, false); garage.cam.aspect = w / h; garage.cam.updateProjectionMatrix(); }
    if (garage.model) garage.model.rotation.y += 0.006;
    garage.r.render(garage.sc, garage.cam);
  }
}

// ---------- 名所図鑑 (landmark gallery) ----------
let gallery = null;
async function openGallery() {
  state = 'gallery'; show('gallery-screen');
  if (!gallery) {
    const r = new THREE.WebGLRenderer({ canvas: $('gallery-canvas'), antialias: true, alpha: true });
    r.outputColorSpace = THREE.SRGBColorSpace; r.setPixelRatio(Math.min(devicePixelRatio, 2));
    const sc = new THREE.Scene(); sc.add(new THREE.HemisphereLight(0xe8eef5, 0x5a554e, 1.7)); const d = new THREE.DirectionalLight(0xfff1dc, 1.7); d.position.set(-0.6, 1, 0.8); sc.add(d);
    sc.fog = new THREE.Fog(0x8fa3b5, 600, 2400);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(400, 64), new THREE.MeshLambertMaterial({ color: 0x8d8a82 })); floor.rotation.x = -Math.PI / 2; floor.position.y = -0.05; sc.add(floor);
    const cam = new THREE.PerspectiveCamera(40, 1, 0.5, 5000);
    gallery = { r, sc, cam, model: null, sel: 0, angle: 0.6, dist: 100, target: new THREE.Vector3(), mods: {} };
  }
  const list = $('gallery-list'); list.innerHTML = '';
  LANDMARK_INFO.forEach((l, i) => {
    const el = document.createElement('button'); el.className = 'lm-card' + (i === gallery.sel ? ' sel' : '');
    el.innerHTML = `<div class="bc-name">${i + 1}. ${lmName(l)}</div>${lmEn(l) ? `<div class="lm-en">${lmEn(l)}</div>` : ''}<div class="lm-st">${t('gallery.stage', { s: l.stages.join(' · ') })}</div>`;
    el.onclick = () => { gallery.sel = i; openGallery(); };
    list.appendChild(el);
  });
  const info = LANDMARK_INFO[gallery.sel];
  $('gallery-name').textContent = lmName(info); $('gallery-desc').textContent = lmDesc(info);
  if (gallery.model) { gallery.sc.remove(gallery.model); gallery.model = null; }
  try {
    gallery.mods[info.mod] = gallery.mods[info.mod] || await import(`./${info.mod}.js`);
    const m = gallery.mods[info.mod][info.fn](...(info.args || []));
    const box = new THREE.Box3().setFromObject(m); const size = box.getSize(new THREE.Vector3()); box.getCenter(gallery.target);
    gallery.dist = Math.max(size.x * 0.9, size.y * 1.6, size.z * 0.9) + 8; gallery.model = m; gallery.sc.add(m);
  } catch (e) { $('gallery-desc').textContent = lmDesc(info) + t('gallery.fail'); }
}
function galleryLoop(dt) {
  const G = gallery; if (!G) return;
  const c = $('gallery-canvas'); const w = c.clientWidth, h = c.clientHeight;
  if (c.width !== Math.floor(w * G.r.getPixelRatio())) { G.r.setSize(w, h, false); G.cam.aspect = w / h; G.cam.updateProjectionMatrix(); }
  G.angle += dt * 0.25;
  G.cam.position.set(G.target.x + Math.sin(G.angle) * G.dist, G.target.y + G.dist * 0.28, G.target.z + Math.cos(G.angle) * G.dist);
  G.cam.lookAt(G.target);
  G.model?.traverse(o => o.userData.update?.(dt, performance.now() / 1000));
  G.r.render(G.sc, G.cam);
}

async function startStage(stage) {
  startAudio();
  show('loading-screen'); state = 'loading';
  $('loading-title').textContent = `STAGE ${stage.no}  ${stageName(stage)}`;
  $('loading-sub').textContent = stageSub(stage);
  await new Promise(r => setTimeout(r, 30));
  if (game) { game.dispose(); game = null; }
  const busDef = BUSES.find(b => b.id === save.bus && busUnlocked(b)) || BUSES[0];
  const g = new Game({ stage, busDef, scene, audio, hud, weatherCtl: setWeather });
  const forced = DEBUG.rain;
  await g.init(stage.events.rain >= 1 ? true : forced === '1' ? true : undefined);
  game = g;
  setWeather(game.rain);
  game.onFinish = (res) => { wantShot = true; setTimeout(() => showResults(stage, res), 1500); };
  // briefing
  $('brief-title').textContent = t('brief.title', { no: stage.no, route: stage.routeNo, name: stageName(stage) });
  $('brief-sub').textContent = stageSub(stage);
  $('brief-stops').innerHTML = game.stops.map((s, i) => `<li><b>${s.name}</b> ${stopLocal(s.name)}${s.terminus ? t('terminus') : ''}</li>`).join('');
  $('brief-bus').textContent = busName(busDef);
  $('brief-weather').textContent = game.rain ? t('weather.rain') : t('weather.fair');
  show('brief-screen'); state = 'brief';
  renderer.compile(scene, camera);
}
function beginDriving() { music.play('drive', { volume: 0.55 }); if (game) { game.bus.look.yaw = 0; game.bus.look.pitch = -0.1; } show('hud-screen'); state = 'play'; paused = false; hud.toast(t('msg.start'), 'info'); }
function togglePause() {
  if (state !== 'play') return; paused = !paused;
  Ads.setBanner(paused);
  $('pause-screen').classList.toggle('hidden', !paused);
}
function showResults(stage, res) {
  state = 'result';
  music.play('clear', { loop: false, fade: 0.2 }); setTimeout(() => { if (state === 'result') music.play('menu'); }, 4500);
  const prevStars = save.stars[stage.id] || 0;
  const unlockedBefore = BUSES.filter(busUnlocked).map(b => b.id);
  save.stars[stage.id] = Math.max(prevStars, res.stars);
  save.best[stage.id] = Math.max(save.best[stage.id] || 0, res.score);
  persist();
  const newBuses = BUSES.filter(b => busUnlocked(b) && !unlockedBefore.includes(b.id));
  $('res-title').textContent = t('res.clear', { no: stage.no });
  $('res-stars').innerHTML = '★'.repeat(res.stars) + `<span>${'★'.repeat(3 - res.stars)}</span>`;
  $('res-score').textContent = res.score;
  $('res-missions').innerHTML = res.missions.map(m => `<li class="${m.ok ? 'ok' : ''}">${m.ok ? '★' : '☆'} ${m.text}</li>`).join('');
  $('res-detail').innerHTML = t('res.detail', { m: Math.floor(res.time / 60), s: Math.round(res.time % 60), b: res.bonus, red: res.violations.red, crash: res.violations.crash, ped: res.violations.ped }) + (res.rewinds ? '<br>' + t('res.rewinds', { n: res.rewinds }) : '');
  $('res-unlock').innerHTML = newBuses.map(b => `<div class="unlock">${t('res.newBus', { name: busName(b) })}</div>`).join('') + (STAGES[stage.no] && prevStars === 0 && res.stars > 0 ? `<div class="unlock">${t('res.newStage', { no: stage.no + 1, name: stageName(STAGES[stage.no]) })}</div>` : '');
  setupShare(stage, res);
  $('res-next').classList.toggle('hidden', !STAGES[stage.no] || !stageUnlocked(stage.no));
  $('res-next').onclick = () => withAd(() => startStage(STAGES[stage.no]));
  $('res-retry').onclick = () => withAd(() => startStage(stage));
  show('result-screen');
}

// ---------- share ----------
let shotBlob = null, wantShot = false;
function setupShare(stage, res) {
  const text = t('share.text', { no: stage.no, name: stageName(stage), stars: '★'.repeat(res.stars) + '☆'.repeat(3 - res.stars), score: res.score }) + (res.rewinds ? t('share.rewinds', { n: res.rewinds }) : '');
  const url = SHARE_URL;
  $('share-native').onclick = async () => {
    if (isNativeApp && CapShare) { try { await CapShare.share({ title: 'London Top Deck', text, url, dialogTitle: t('share.share') }); } catch (e) { } return; }
    const data = { title: 'London Top Deck', text, url };
    try {
      if (shotBlob) { const f = new File([shotBlob], 'london-top-deck.jpg', { type: 'image/jpeg' }); if (navigator.canShare?.({ files: [f] })) data.files = [f]; }
      if (navigator.share) await navigator.share(data); else { window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url), '_blank', 'noopener'); }
    } catch (e) { /* cancelled */ }
  };
  $('share-x').onclick = () => window.open('https://twitter.com/intent/tweet?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(url), '_blank', 'noopener');
  $('share-copy').onclick = async () => {
    try { await navigator.clipboard.writeText(text + ' ' + url); } catch { const ta = document.createElement('textarea'); ta.value = text + ' ' + url; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    const sp = $('share-copy').querySelector('span'); sp.textContent = t('share.copied'); setTimeout(() => sp.textContent = t('share.copy'), 1800);
  };
}
// ---------- app: back button, background pause ----------
const vis = (id) => !$(id).classList.contains('hidden');
CapApp?.addListener('backButton', () => {
  if (Ads.showing) return;
  if (state === 'play') { if (!paused) togglePause(); else $('btn-resume').click(); return; }
  if (vis('title-screen') || state === 'result') { CapApp.exitApp(); return; }
  if (vis('help-screen')) { $('btn-help-back').click(); return; }
  if (state === 'garage') { $('btn-garage-back').click(); return; }
  if (state === 'gallery') { $('btn-gallery-back').click(); return; }
  if (vis('brief-screen')) { state = 'menu'; renderStages(); show('stage-screen'); return; }
  if (vis('stage-screen')) { state = 'menu'; show('title-screen'); return; }
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (state === 'play' && !paused) togglePause(); audio.ctx?.suspend(); }
  else if (!Ads.showing) audio.ctx?.resume();
});
// title footer: build number, privacy policy, ad settings (only where consent is required, e.g. EEA/UK)
function updateTitleFoot() {
  $('app-version').textContent = window.APP_VERSION || 'dev';
  $('privacy-link').href = lang === 'ja' ? 'https://techgym.jp/privacy-policy/' : 'https://techgym.jp/privacy-policy-en/';
  $('btn-ad-privacy').classList.toggle('hidden', !Ads.privacyOptionsRequired);
}
$('btn-ad-privacy').onclick = () => Ads.showPrivacyOptions();
Ads.onReady = updateTitleFoot; updateTitleFoot(); onLang(updateTitleFoot);

// ---------- rewarded ad: rewind to just before an accident ----------
let offer = { inc: null, shownAt: 0 };
function updateRewindOffer() {
  const el = $('rewind-offer');
  if (!game || state !== 'play' || paused || !Ads.rewardAvailable) { el.classList.add('hidden'); return; }
  const inc = game.incident;
  if (inc && inc !== offer.inc && performance.now() - inc.at > 2500 && game.canRewind()) {
    offer = { inc, shownAt: performance.now() };
    $('rewind-text').textContent = t('rw.offer', { n: 3 - game.rewinds });
    el.classList.remove('hidden');
  }
  if (!el.classList.contains('hidden') && performance.now() - offer.shownAt > 6500) el.classList.add('hidden');
}
$('rewind-offer').onclick = async () => {
  $('rewind-offer').classList.add('hidden');
  if (!game || game.incident !== offer.inc) return;
  paused = true;
  const r = await Ads.showRewarded();
  paused = false;
  if (r === 'rewarded' && game.rewind()) hud.toast(t('rw.done'), 'good');
};

// ---------- language ----------
const langSel = $('lang-select');
langSel.innerHTML = LANGS.map(([c, n]) => `<option value="${c}" lang="${c}">${n}</option>`).join('');
langSel.value = lang;
langSel.onchange = () => setLang(langSel.value);
onLang(() => { if (!document.getElementById('btn-start').disabled) $('btn-start').textContent = t('title.start'); if (!$('stage-screen').classList.contains('hidden')) renderStages(); if (state === 'garage') openGarage(); if (state === 'gallery') openGallery(); game?.updateDisplay?.(); });
applyStatic();

$('btn-start').onclick = () => { startAudio(); music.play('menu'); renderStages(); show('stage-screen'); state = 'menu'; };
$('btn-garage').onclick = () => { state = 'garage'; openGarage(); };
$('btn-gallery').onclick = () => openGallery();
$('btn-gallery-back').onclick = () => { state = 'menu'; renderStages(); show('stage-screen'); };
$('btn-garage-back').onclick = () => { state = 'menu'; renderStages(); show('stage-screen'); };
$('btn-help').onclick = () => show('help-screen');
$('btn-help-back').onclick = () => withAd(() => show('title-screen'));
$('btn-go').onclick = beginDriving;
$('btn-resume').onclick = () => withAd(() => { if (paused) togglePause(); });
$('btn-quit').onclick = () => withAd(() => { music.play('menu'); paused = false; $('pause-screen').classList.add('hidden'); state = 'menu'; renderStages(); show('stage-screen'); });
$('btn-res-menu').onclick = () => withAd(() => { music.play('menu'); renderStages(); show('stage-screen'); state = 'menu'; });
$('btn-pause').onclick = togglePause;
if (matchMedia('(pointer: coarse)').matches) document.body.classList.add('touch');
if (isNativeApp) document.body.classList.add('touch', 'app');
setTouchMode(document.body.classList.contains('touch')); applyStatic();

// ---------- loop ----------
let last = performance.now();
let menuT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (state === 'garage') { garageLoop(); return; }
  if (state === 'gallery') { galleryLoop(dt); return; }
  if (!game) { renderer.setClearColor(0x1b2530); renderer.clear(); return; }
  if (state === 'play' && !paused) {
    readInput();
    game.update(dt, inp);
    updateRewindOffer();
    inp.door = false; inp.doorOpen = false; inp.doorClose = false; inp.reverseToggle = false;
    hud.update(game);
  } else if (state === 'brief') {
    // slow look-around while reading the briefing
    menuT += dt; game.bus.look.yaw = Math.sin(menuT * 0.3) * 0.5; game.city.update(dt, menuT);
  }
  if (state === 'result' || (state === 'play' && paused)) { /* frozen */ }
  if (!drag && state === 'play' && !paused) { const L = game.bus.look, k = Math.min(1, dt * 1.8); L.yaw += (0 - L.yaw) * k; L.pitch += (-0.1 - L.pitch) * k; }
  game.bus.sync(dt, camera);
  game.bus.rainOnGlass(dt, game.rain ? 1 : 0); game.bus.updateFx(dt);
  sky.position.copy(game.bus.group.position);
  if (rain.visible) {
    const p = game.bus.group.position;
    for (let i = 0; i < RN; i++) {
      let y = rainPos[i * 6 + 1] - dt * 22; let x = rainPos[i * 6], z = rainPos[i * 6 + 2];
      if (y < 0) { y = 25 + Math.random() * 5; x = p.x + (Math.random() - 0.5) * 60; z = p.z + (Math.random() - 0.5) * 60; }
      rainPos[i * 6] = x; rainPos[i * 6 + 1] = y; rainPos[i * 6 + 2] = z; rainPos[i * 6 + 3] = x; rainPos[i * 6 + 4] = y + 0.7; rainPos[i * 6 + 5] = z;
    }
    rainGeo.attributes.position.needsUpdate = true;
  }
  renderer.render(scene, camera);
  if (wantShot) { wantShot = false; shotBlob = null; try { canvas.toBlob((b) => { shotBlob = b; }, 'image/jpeg', 0.85); } catch { } }
}
requestAnimationFrame(frame);
show('title-screen');
// test hooks // @web-only
window.__game = () => game; window.__startStage = (i) => startStage(STAGES[i]); window.__begin = beginDriving; window.__inp = inp; window.__keys = keys; window.__cam = camera; window.__scene = scene; window.__THREE = THREE; window.__renderer = renderer; // @web-only
// fixed-step simulation for automated tests: __sim(seconds, controlFn(game) -> input) // @web-only
window.__sim = (sec, ctl, dt = 1 / 30) => { // @web-only
  const g = game; let t = 0; // @web-only
  while (t < sec && !g.finished) { const i = Object.assign({ throttle: false, brake: false, left: false, right: false, door: false, reverseToggle: false }, ctl ? ctl(g) : {}); g.update(dt, i); t += dt; } // @web-only
  hud.update(g); g.bus.sync(dt, camera); // @web-only
  return { t: g.time, leg: g.leg, next: g.nextStop, score: Math.round(g.score), sat: Math.round(g.sat), pax: g.pax.length, v: +g.bus.v.toFixed(2), finished: g.finished }; // @web-only
}; // @web-only
