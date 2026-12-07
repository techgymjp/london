// Tiny i18n: Japanese / English
const KEY = 'londonTopDeck.lang';
export let lang = (() => { try { const s = localStorage.getItem(KEY); if (s) return s; } catch { } return (navigator.language || 'ja').toLowerCase().startsWith('ja') ? 'ja' : 'en'; })();
const listeners = [];
export function setLang(l) { lang = l; try { localStorage.setItem(KEY, l); } catch { } document.documentElement.lang = l; applyStatic(); listeners.forEach(f => f(l)); }
export function onLang(f) { listeners.push(f); }
// pick a localised field from data objects: name / name_en
export function tr(o, field) { return (lang === 'en' && o[field + '_en'] != null) ? o[field + '_en'] : o[field]; }

const D = {
  // ---- title / menus ----
  'title.tag': ['2階建てバス・最前列からの運転シミュレーター', 'Drive a London double-decker from the top-deck front seat'],
  'title.start': ['運行開始 ▶', 'Start service ▶'],
  'title.help': ['遊び方', 'How to play'],
  'title.note': ['PCはキーボード／ゲームパッド、スマホはタッチ操作に対応', 'Keyboard / gamepad on PC, touch controls on phones'],
  'title.loading': ['サウンド準備中… {p}%', 'Loading sound… {p}%'],
  'lang.toggle': ['English', '日本語'],
  'play.get': ['Google Play でダウンロード', 'Get it on Google Play'],
  'help.title': ['遊び方', 'How to play'], 'help.controls': ['操作', 'Controls'], 'help.duties': ['運転手の仕事', "The driver's job"], 'back': ['戻る', 'Back'],
  'k.throttle': ['アクセル', 'Accelerate'], 'k.door2': ['ドア', 'DOOR'], 'k.brake': ['ブレーキ', 'Brake'], 'k.steer': ['ハンドル', 'Steer'], 'k.door': ['ドア開閉', 'Open / close doors'],
  'k.reverse': ['バック（↑で前進に戻る）／ R キーでも切替', 'Reverse (↑ to go forward again) / R also toggles'], 'k.reverseKey': ['↓ 長押し（停止中）', 'Hold ↓ (when stopped)'],
  'k.look': ['見回す（Cで正面）', 'Look around (C = straight ahead)'], 'k.mouse': ['マウスドラッグ', 'Mouse drag'], 'k.misc': ['クラクション / 消音 / BGM切替 / ポーズ', 'Horn / mute / music / pause'],
  'help.revTitle': ['バックのしかた（縁石に引っかかったら）', 'Reversing (stuck on a kerb?)'],
  'help.rev': [
    `<li>まず<b>ブレーキでバスを完全に止める</b>（0 mph）。走行中は切り替わりません。</li>
<li><b>Rキーを1回押す</b>と速度表示の「D」が「R」に。<b>↑（アクセル）でバック</b>、↓で止まる。もう一度Rで前進に戻る。</li>
<li>または停止中に<b>↓を長押し</b>（約0.5秒）で自動的にバックに入り、押している間バック。止まってから↑で前進。</li>
<li>縁石から少し離れたら、ハンドルで向きを直して前進しましょう。事故の時は「数秒前に戻る」も使えます。</li>`,
    `<li>First <b>bring the bus to a complete stop</b> (0 mph). You can't change gear while moving.</li>
<li><b>Press R once</b>: the "D" by the speedo turns to "R". <b>↑ backs up</b>, ↓ stops. Press R again to drive forward.</li>
<li>Or <b>hold ↓</b> (about 0.5 s) while stopped: reverse engages automatically and the bus backs up while you hold it. Stop, then ↑ to drive.</li>
<li>Once clear of the kerb, straighten up and drive on. After a crash you can also rewind a few seconds.</li>`],
  'help.rev.touch': [
    `<li>まず<b>ブレーキでバスを完全に止める</b>（0 mph）。走行中は切り替わりません。</li>
<li><b>「R」を1回タップ</b>（長押し不要）すると速度表示の「D」が「R」に。<b>「アクセル」でバック</b>、「ブレーキ」で止まる。もう一度「R」で前進に戻る。</li>
<li>または停止中に<b>「ブレーキ」を長押し</b>（約0.5秒）で自動的にバックに入り、押している間バック。止まってから「アクセル」で前進。</li>
<li>縁石から少し離れたら、◀▶で向きを直して前進しましょう。事故の時は「数秒前に戻る」も使えます。</li>`,
    `<li>First <b>bring the bus to a complete stop</b> (0 mph). You can't change gear while moving.</li>
<li><b>Tap R once</b> (no need to hold): the "D" by the speedo turns to "R". <b>ACCELERATE backs up</b>, BRAKE stops. Tap R again to drive forward.</li>
<li>Or <b>hold BRAKE</b> (about 0.5 s) while stopped: reverse engages automatically and the bus backs up while you hold it. Stop, then ACCELERATE to drive.</li>
<li>Once clear of the kerb, straighten up with ◀ ▶ and drive on. After a crash you can also rewind a few seconds.</li>`],
  'help.list': [
    `<li><b>左側通行</b>。ロンドン中心部は<b>20mph制限</b>。</li>
<li>バス停の<b>黄色い枠</b>にピッタリ止め、<b>縁石に寄せて</b>ドアを開ける。停車精度が点数になります。</li>
<li>降りる客がいると<b>チン♪</b>とベルが鳴ります。待っている客がいる停留所は通過禁止。</li>
<li>全長11mの車体は<b>内輪差</b>が大きい。左折は大回りしないと後輪が縁石に乗り上げます。</li>
<li><b>ラウンドアバウト</b>は時計回り。右から来る車が優先。ナビの「◯番目の出口」で出ます。</li>
<li>2階で席を探して歩いている乗客がいる時に急ブレーキ・急ハンドルをすると、よろけて満足度が下がります。</li>
<li>街路樹に寄りすぎると、枝が<b>2階席の窓を直撃</b>します。</li>
<li>自転車・飛び出し・タクシーの割り込み・雨・道路工事など、毎回違うハプニングが起きます。</li>`,
    `<li><b>Drive on the left</b>. Central London has a <b>20 mph limit</b>.</li>
<li>Stop exactly in the <b>yellow bus-stop box</b>, <b>close to the kerb</b>, then open the doors. Stopping precision scores points.</li>
<li>When someone wants to get off, the <b>bell dings</b>. Never skip a stop where people are waiting.</li>
<li>An 11 m bus <b>cuts corners with its rear wheels</b>. Swing wide on left turns or you'll mount the kerb.</li>
<li><b>Roundabouts</b> go clockwise; give way to traffic from the right. Take the exit number shown by the sat-nav.</li>
<li>Braking or swerving hard while passengers are walking to their seats upstairs makes them stagger and lowers satisfaction.</li>
<li>Hug the kerb too closely and tree branches will <b>smack into the top-deck windows</b>.</li>
<li>Cyclists, jaywalkers, taxis cutting in, sudden rain and roadworks make every run different.</li>`],
  'stages.title': ['路線を選ぶ', 'Choose a route'], 'stages.garage': ['車庫（バスコレクション）', 'Garage (bus collection)'], 'stages.gallery': ['名所図鑑', 'Landmarks'],
  'stages.bus': ['車両', 'Bus'], 'stages.note': ['ステージをクリアすると次の路線が解放。ミッション（★）を集めると新しいバスを獲得できます。', 'Clear a stage to unlock the next route. Collect mission stars (★) to win new buses.'],
  'stages.locked': ['🔒 前のステージをクリア', '🔒 Clear the previous stage'],
  'garage.title': ['車庫 ― バスコレクション', 'Garage — bus collection'], 'garage.back': ['← 路線選択へ', '← Routes'], 'garage.notOwned': ['（未獲得）', ' (locked)'],
  'garage.spec': ['全長 {len}m ・ 定員 {cap} ・ 最高 {mph}mph', 'Length {len} m · {cap} passengers · top {mph} mph'],
  'gallery.title': ['名所図鑑 ― ロンドンの名所', 'London landmarks'], 'gallery.stage': ['ステージ {s}', 'Stage {s}'], 'gallery.fail': ['（読み込みに失敗しました）', ' (failed to load)'],
  'loading.city': ['街を建設中…', 'Building the city…'],
  'brief.stops': ['停留所', 'Stops'], 'brief.missions': ['ミッション', 'Missions'], 'brief.bus': ['車両', 'Bus'], 'brief.weather': ['天気', 'Weather'], 'brief.go': ['出発！', 'Depart!'],
  'brief.title': ['STAGE {no} ・ ルート {route}  {name}', 'STAGE {no} · Route {route}  {name}'],
  'm1': ['終点まで運行する', 'Reach the terminus'], 'm2': ['停車精度 平均80点以上', 'Average stop precision 80+'], 'm3': ['満足度70%以上・事故/信号無視なし', 'Satisfaction 70%+, no crashes or red lights'],
  'm2v': ['停車精度 平均80点以上（{v}点）', 'Average stop precision 80+ ({v})'], 'm3v': ['満足度70%以上・事故/信号無視なし（{v}%）', 'Satisfaction 70%+, no crashes or red lights ({v}%)'],
  'weather.rain': ['雨', 'Rain'], 'weather.fair': ['曇り時々晴れ', 'Sunny intervals'], 'terminus': ['（終点）', ' (terminus)'],
  'pause.title': ['一時停止', 'Paused'], 'pause.resume': ['再開', 'Resume'], 'pause.quit': ['路線選択に戻る', 'Back to routes'],
  'res.clear': ['STAGE {no} クリア！', 'STAGE {no} CLEAR!'], 'res.next': ['次の路線へ ▶', 'Next route ▶'], 'res.retry': ['もう一度', 'Retry'], 'res.menu': ['路線選択', 'Routes'],
  'res.detail': ['運行時間 {m}分{s}秒 ・ 満足度ボーナス +{b}<br>信号無視 {red} ・ 衝突 {crash} ・ 人身 {ped}', 'Time {m}m {s}s · satisfaction bonus +{b}<br>Red lights {red} · crashes {crash} · people hit {ped}'],
  'res.newBus': ['🚌 新しいバスを獲得！ <b>{name}</b>', '🚌 New bus unlocked! <b>{name}</b>'],
  'res.newStage': ['🗺 STAGE {no}「{name}」が解放されました', '🗺 STAGE {no} “{name}” unlocked'],
  'share.share': ['シェア', 'Share'], 'share.x': ['Xでポスト', 'Post on X'], 'share.copy': ['コピー', 'Copy'], 'share.copied': ['コピーしました！', 'Copied!'],
  'share.text': ['ロンドンの2階建てバスを運転！「London Top Deck」でSTAGE {no}「{name}」をクリア {stars} スコア {score} #LondonTopDeck', 'I drove a London double-decker! Cleared STAGE {no} “{name}” in London Top Deck {stars} Score {score} #LondonTopDeck'],
  'title.privacy': ['プライバシーポリシー', 'Privacy policy'], 'title.adSettings': ['広告の設定', 'Ad settings'],
  'rw.offer': ['📺 広告を見て、事故の少し前からやり直す（残り{n}回）', '📺 Watch an ad to rewind to just before it happened ({n} left)'],
  'rw.done': ['少し前に戻りました。慎重に運転しよう！', 'Rewound a few seconds. Drive carefully!'],
  'res.rewinds': ['やり直し {n}回', 'Rewinds used: {n}'], 'share.rewinds': [' やり直し{n}回', ' (rewinds: {n})'],
  'door.o': ['開', 'OPEN'], 'door.c': ['閉', 'CLOSE'], 'door.front': ['前扉', 'DOORS'],
  'door.idle': ['ドア', 'DOOR'], 'door.open': ['ドアを<br>開ける', 'OPEN<br>DOORS'], 'door.boarding': ['乗降中…', 'Boarding…'], 'door.close': ['ドアを<br>閉める', 'CLOSE<br>DOORS'],
  'bp.title': ['乗降中…', 'Passengers getting on and off…'], 'bp.off': ['降りる人 あと{n}人', '{n} getting off'], 'bp.on': ['乗る人 あと{n}人', '{n} getting on'],
  'bp.wait': ['全員が乗り降りするまで待ちましょう', 'Wait until everyone is on or off'], 'bp.done': ['乗降完了！', 'All aboard!'],
  'bp.close': ['ドアを閉めて発車', 'Close the doors and go'], 'bp.closeHint': ['Space キーでドアを閉める', 'Press Space to close the doors'], 'bp.closeHint.touch': ['▲ スイッチの「閉」を押す', '▲ Tap CLOSE on the door switch'],
  // ---- HUD ----
  'hud.next': ['次の停留所 NEXT STOP', 'NEXT STOP'], 'hud.timetable': ['時刻表', 'Timetable'], 'hud.pax': ['乗客', 'Passengers'], 'hud.sat': ['満足度', 'Satisfaction'],
  'hud.stopping': ['🔔 次止まります', '🔔 BUS STOPPING'], 'hud.dist': ['あと {d} m', '{d} m to go'], 'hud.distShort': ['あと<b>{d}</b>m', '<b>{d}</b> m'], 'hud.arrived': ['到着', 'Arrived'],
  'hud.waiting': ['待ち {n}人', '{n} waiting'], 'hud.noone': ['待ちなし', 'nobody waiting'],
  'hud.doorClosed': ['ドア 閉', 'Doors closed'], 'hud.doorBoarding': ['ドア 開・乗降中', 'Doors open · boarding'], 'hud.doorDone': ['ドア 開・Spaceで閉', 'Doors open · Space to close'],
  'hud.dock': ['停車位置', 'Stopping position'], 'hud.dockAlong': ['前後', 'Position'], 'hud.dockGap': ['縁石まで', 'To kerb'],
  'hud.stopRes': ['位置ズレ {a}m ・ 縁石 {g}m', 'Offset {a} m · kerb {g} m'],
  'nav.end': ['終点まで道なり', 'Follow the road to the terminus'], 'nav.round': ['ラウンドアバウト<wbr> {n}番目の出口', 'Roundabout:<wbr> take exit {n}'], 'nav.roundSub': ['右から来る車が優先・時計回り', 'Give way to the right · clockwise'],
  'nav.straight': ['直進', 'Straight on'], 'nav.right': ['右折', 'Turn right'], 'nav.rightSub': ['対向車に注意', 'Watch for oncoming traffic'], 'nav.left': ['左折', 'Turn left'], 'nav.leftSub': ['内輪差に注意・大回りで', 'Swing wide — rear wheels cut in'],
  // ---- game messages ----
  'msg.startTouch': ['◀▶でハンドル・アクセル/ブレーキで運転・ドアボタンで乗降', '◀▶ to steer · ACCELERATE / BRAKE to drive · DOOR at stops'],
  'k.touchTitle': ['スマホ（タッチ）', 'Phone (touch)'],
  'k.touch': ['◀ ▶：ハンドル ／ アクセル・ブレーキ ／ ドア：ドア開閉 ／ ブレーキ長押し（停止中）：バック ／ 画面をドラッグ：見回す ／ II：ポーズ', '◀ ▶ steer / ACCELERATE · BRAKE / DOOR opens/closes / hold BRAKE when stopped to reverse / drag the screen to look around / II pause'],
  't.steer': ['ハンドル', 'Steer'], 't.accelBtn': ['アクセル', 'ACCELERATE'], 't.accel': ['加速', 'Speed up'], 't.brakeBtn': ['ブレーキ', 'BRAKE'], 't.brake': ['減速・停止', 'Slow down / stop'],
  't.doorBtn': ['ドア', 'DOOR'], 't.door': ['ドア開閉（バス停で停止中）', 'Open / close doors (stopped at a bus stop)'],
  't.revBtn': ['R / ブレーキ長押し', 'R / hold BRAKE'], 't.rev': ['停止中にタップで前進・後退を切替（下の説明参照）', 'Tap when stopped to switch forward / reverse (see below)'],
  't.dragBtn': ['画面をドラッグ', 'Drag the screen'], 't.drag': ['見回す（離すと正面に戻る）', 'Look around (returns to the front when released)'], 't.pause': ['ポーズ', 'Pause'],
  // touch variants (button names instead of keys)
  'msg.start.touch': ['◀▶でハンドル・アクセル/ブレーキで運転・バス停ではドアのスイッチで乗降', '◀▶ steer · ACCELERATE / BRAKE · use the door switch at stops'],
  'msg.revAuto.touch': ['バック（R）に入りました。ブレーキでバック、止まってからアクセルで前進', 'Reverse engaged. BRAKE backs up; stop, then ACCELERATE to drive'],
  'msg.stuckRev.touch': ['ブレーキボタンでバックして離れましょう', 'Hold BRAKE to back away'],
  'msg.stuck.touch': ['動けない時はブレーキを長押しでバック（またはRボタン）', 'Stuck? Hold BRAKE to reverse (or tap R)'],
  'msg.hurry.touch': ['そろそろ発車しましょう（スイッチの「閉」でドアを閉める）', 'Time to go! (tap CLOSE on the door switch)'],
  'msg.boarded.touch': ['乗車{on}人・降車{off}人 — スイッチの「閉」でドアを閉めて発車', '{on} on, {off} off — tap CLOSE on the door switch and go'],
  'hud.doorDone.touch': ['ドア 開・「閉」で閉める', 'Doors open · tap CLOSE'],
  'msg.start': ['Spaceでドア開閉 ・ 矢印キーで運転', 'Space opens/closes doors · arrow keys to drive'],
  'msg.taxi': ['タクシーの割り込み！ブレーキ！', 'A taxi cut in! Brake!'], 'msg.rev': ['リバース（R）：アクセルで後退、もう一度Rで前進', 'Reverse (R): accelerate to back up, R again to drive'], 'msg.drive': ['ドライブ（D）', 'Drive (D)'], 'msg.stopFirst': ['停止してから切り替えてください', 'Stop before changing gear'],
  'msg.revAuto': ['バック（R）に入りました。↓でバック、止まってから↑で前進', 'Reverse engaged. ↓ to back up, stop then ↑ to drive'],
  'msg.speed': ['速度超過！ロンドン中心部は20mph制限', 'Speeding! Central London is 20 mph'],
  'msg.stuckRev': ['↓でバックして離れましょう', 'Press ↓ to back away'], 'msg.stuck': ['動けない時は ↓ を長押しでバック（またはRキー）', 'Stuck? Hold ↓ to reverse (or press R)'],
  'obj.works': ['工事現場', 'roadworks'], 'obj.parked': ['駐車車両', 'a parked car'], 'obj.island': ['中央分離帯', 'a traffic island'], 'obj.pole': ['街灯・ポール', 'a lamp post'], 'obj.wall': ['建物', 'a building'], 'obj.prop': ['電話ボックス/ポスト', 'a phone box / post box'], 'obj.other': ['障害物', 'an obstacle'], 'obj.building': ['建物・壁', 'a wall'],
  'msg.hit': ['{what}に衝突！', 'Hit {what}!'],
  'msg.rearKerb': ['後輪が縁石に乗り上げた！（内輪差に注意）', 'Rear wheel mounted the kerb! (watch the cut-in)'], 'msg.islandKerb': ['分離帯の縁石に乗り上げた！（車体前部の振り出しに注意）', 'Clipped the island kerb! (watch the front swing)'], 'msg.kerb': ['縁石に接触！', 'Hit the kerb!'],
  'msg.ped': ['歩行者と接触！！ 重大事故', 'You hit a pedestrian!! Serious accident'], 'msg.cyc': ['自転車と接触！！', 'You hit a cyclist!!'], 'msg.car': ['車と衝突！', 'Collision with a car!'],
  'msg.cycClose': ['自転車に近すぎる！1.5m空けて追い越そう', 'Too close to the cyclist! Give 1.5 m when overtaking'],
  'msg.branch': ['ガサッ！街路樹の枝が2階席を直撃', 'Crash! A tree branch hit the top deck'],
  'msg.offRoute': ['ルートを外れています！ナビの矢印に従ってください', 'Off route! Follow the sat-nav arrow'], 'msg.reset': ['ルートに戻しました  -30', 'Returned to route  -30'],
  'msg.wrongWay': ['逆走！ラウンドアバウトは時計回り', 'Wrong way! Roundabouts go clockwise'], 'msg.red': ['信号無視！赤信号です', 'You ran a red light!'],
  'msg.bell': ['チン♪ 降車ボタンが押されました', 'Ding! Someone pressed the bell'],
  'msg.notStop': ['バス停の位置ではありません', 'This is not the bus stop'], 'msg.stopFully': ['完全に停止してからドアを開けてください', 'Come to a complete stop before opening the doors'], 'msg.tooFar': ['縁石から離れすぎています。左に寄せてください', 'Too far from the kerb — pull in to the left'],
  'msg.full': ['満員です！ {n}人が乗れませんでした', 'Bus full! {n} people left behind'], 'msg.hurry': ['早く発車しましょう（Spaceでドアを閉める）', 'Time to go! (Space closes the doors)'],
  'msg.skipped': ['{name} を通過してしまった！', 'You missed {name}!'], 'msg.passNo': ['{name}：乗降なしのため通過', '{name}: nobody to pick up, passing'],
  'msg.onTime': ['定刻 +50', 'On time +50'], 'msg.late': ['{s}秒遅れ -{p}', '{s}s late -{p}'], 'msg.early': ['{s}秒早着 -20', '{s}s early -20'],
  'msg.terminus': ['終点です。お疲れさまでした！', 'Terminus. Well driven!'], 'msg.boarded': ['乗車{on}人・降車{off}人 — Spaceでドアを閉めて発車', '{on} on, {off} off — Space to close the doors and go'],
  'msg.stillBoarding': ['まだ乗客が乗り降りしています', 'Passengers are still getting on and off'],
  'msg.stagger': ['2階の乗客がよろけた！立っている人がいる時は優しく', 'Passengers upstairs staggered! Be gentle while people are standing'],
  'msg.hardBrake': ['急ブレーキ！乗客がよろけた', 'Harsh braking! Passengers stumbled'], 'msg.swerve': ['急ハンドル！乗客が揺さぶられた', 'Harsh steering! Passengers were thrown about'],
  'msg.cyclist': ['前方に自転車！1.5m以上あけて追い越そう', 'Cyclist ahead! Leave 1.5 m when overtaking'], 'msg.jay': ['歩行者が飛び出した！', 'Pedestrian stepping out!'],
  'msg.rain': ['雨が降ってきた！路面が滑りやすい（ブレーキ距離が伸びます）', "It's started to rain! Roads are slippery (longer braking)"],
  'msg.mute': ['消音', 'Muted'], 'msg.sound': ['サウンドON', 'Sound on'],
};
// touch devices / the Android app: use the ".touch" variant of a message when there is one
let touchMode = false;
export function setTouchMode(on) { touchMode = on; }
export function t(key, vars = {}) {
  const e = (touchMode && D[key + '.touch']) || D[key]; let s = e ? (lang === 'en' ? e[1] : e[0]) : key;
  for (const [k, v] of Object.entries(vars)) s = s.split('{' + k + '}').join(v);
  return s;
}
export function applyStatic() {
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('[data-i18n-html]').forEach(el => { el.innerHTML = t(el.dataset.i18nHtml); });
}
