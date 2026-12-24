import * as THREE from 'three';
import * as H from './hill.js';
import { Pair } from './people.js';
import { buildWorld } from './world.js';
import { sound } from './sound.js';
const { clamp, lerp, smooth } = H, $ = id => document.getElementById(id);

// 技: seq F=前 J=後ろ / lift=揚力への影響 / cam=[方位°, 仰角°, 距離, 注視点の高さ]（方位0=正面, 90=右真横）
export const TECH = {
  renketsu: { name: '連結運転', seq: 'FJF', pt: 10, lift: .985, cam: [62, 8, 6, .8], a: '出ました、連結運転！ 定刻どおりの発車です！', k: '車間が詰まっています。基本に忠実ですね。' },
  meishi: { name: '名刺交換', seq: 'JFJ', pt: 11, lift: .98, cam: [78, 10, 5.6, .7], a: '名刺交換！ 上空で名刺交換です！', k: '後ろの者が先に出しました。礼儀をわかっています。' },
  ougi: { name: '扇びらき', seq: 'FFJ', pt: 12, lift: .985, cam: [8, 8, 5.8, .8], a: '左右に開いた、扇びらき！', k: '手を離したら終わりですからね。信頼です。' },
  yotsude: { name: '四手観音', seq: 'JJFJF', pt: 19, lift: .97, cam: [5, 4, 5.4, 1], a: '四手観音！ 腕が4本に見えます！', k: '実際に4本ありますからね。' },
  hiza: { name: 'ひざまくら', seq: 'JJFFJ', pt: 21, lift: .975, cam: [58, 24, 5.4, .3], a: 'ひざまくら！ 時速100キロのひざまくらです！', k: '後ろの者は、もう寝ていますね。' },
  matsuri: { name: '夏祭り', seq: 'FJJFJ', pt: 20, lift: .965, cam: [42, 2, 7, 1.2], a: '肩に乗った、夏祭り！ 季節は真冬です！', k: '花火がよく見える高さです。' },
  sakasa: { name: '上下対称', seq: 'JJJFJFF', pt: 34, lift: .95, cam: [55, 2, 9, 1.7], a: '上下対称！ 倒立したまま飛んでいます！', k: '上の選手から見ると、我々が逆なんです。' },
  suihei: { name: '水平尾翼', seq: 'FFFJJFJ', pt: 32, lift: .97, cam: [48, 0, 7.6, 1.2], a: '持ち上げた！ 水平尾翼！', k: '理論上は、飛距離が伸びるはずなんですが。' },
  sabaku: { name: '砂漠の朝', seq: 'FJJJFFJ', pt: 30, lift: .955, cam: [80, 4, 6.8, 1.1], a: '砂漠の朝！ 雪山に、砂漠の朝が来ました！', k: '前の者は、もう前を見ていません。' },
  wasure: { name: '忘れ物', seq: 'JFFJFJJ', pt: 36, lift: .94, cam: [68, -4, 7.6, -.3], a: '板の下にいる！ 忘れ物、忘れ物です！', k: '着地までに思い出してほしいですね。' },
};
const LV = [['renketsu', 'meishi', 'ougi'], ['yotsude', 'hiza', 'matsuri'], ['sakasa', 'suihei', 'sabaku', 'wasure']];
const RIVALS = ['ノルデン公国　オスカー／ルーカス', 'アルプ連邦　双子のベルク兄弟', '湯けむり村　若旦那／番頭', '北フィヨルド　船長／副船長', '白嶺高校　部長／顧問'];
const TS = .45, T_WIN = .95, T_IDEAL = .14, L_WIN = 1.35, L_IDEAL = .42;

// 助走にかかる時間（曲を踏切に合わせるため）
const INRUN_SEC = (() => { const r = { s: H.INRUN_LEN, v: 0 }; let t = 0; while (r.s > 0) { H.stepInrun(r, 1 / 120); t += 1 / 120; } return t; })();

const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance', logarithmicDepthBuffer: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .54;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .15, 12000);
const world = buildWorld(scene, renderer), pair = new Pair(); scene.add(pair.root);
function resize() { const w = innerWidth || 1280, h = innerHeight || 720; renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); world.setH(h * renderer.getPixelRatio() * 1.4); }
addEventListener('resize', resize); resize();

const S = { phase: 'title', t: 0, round: 0, my: [], rivals: [] };
let P = new THREE.Vector3(), pitch = 0;

// ---- 画面表示 ----
let capT = 0, queue = [];
function say(text, kai = false, voice = true) { $('say').textContent = text; $('who').textContent = kai ? '解説' : '実況'; $('who').className = kai ? 'kai' : ''; $('cap').classList.add('show'); capT = 3.6; if (voice) sound.say(text, kai); }
const later = (d, f) => queue.push([d, f, S.phase]);
function call(t, s = '') { const e = $('call'); e.innerHTML = t + (s ? `<small>${s}</small>` : ''); e.classList.remove('show'); void e.offsetWidth; e.classList.add('show'); }
function deal() {
  S.cards = LV.map(l => { const r = l.filter(n => !S.done.includes(n)); return r.length ? r[Math.floor(Math.random() * r.length)] : null; }).filter(Boolean); S.input = ''; drawCards();
}
function drawCards() {
  $('cards').innerHTML = !S.cards ? '' : S.cards.map(n => { const t = TECH[n], on = t.seq.startsWith(S.input); return `<div class="card${on ? '' : ' off'}"><h3>${t.name}<small>${t.pt}点</small></h3><div class="seq">${[...t.seq].map((c, i) => `<i class="${c === 'F' ? 'f' : 'j'}${on && i < S.input.length ? ' done' : ''}">${c}</i>`).join('')}</div></div>`; }).join('');
}
function ring(t, ideal, win, label) { const e = $('timing'); if (t === null) { e.style.display = 'none'; return; } e.style.display = 'block'; const k = (t - ideal) / (win - ideal); e.children[1].style.transform = `scale(${Math.max(.35, 1 + k * 2)})`; e.children[0].classList.toggle('hot', Math.abs(t - ideal) < .09); if ($('tlabel').textContent !== label) $('tlabel').textContent = label; }

// ---- 進行 ----
function startGame() { S.round = 0; S.my = []; S.rivals = RIVALS.map(n => ({ n, s: [] })); $('title').hidden = true; $('hud').hidden = false; ready(); }
function ready() {
  Object.assign(S, { phase: 'ready', t: 0, run: { s: H.INRUN_LEN, v: 0 }, fl: null, press: { F: null, J: null }, done: [], cards: null, tech: null, techPts: 0, miss: 0, sync: [], crash: false, best: null, shot: null, shotOf: null, landed: null, hold: 0, wind: Math.round((Math.random() * 4 - 1.7) * 10) / 10 });
  S.rec = { f: [], ev: [], t: 0 }; queue = []; $('panel').hidden = true; $('hud').hidden = false; drawCards(); ring(null); pair.snap('crouch'); camCut = true; pair.body.rotation.set(0, 0, 0); pair.body.position.set(0, 0, 0);
  $('wind').textContent = (S.wind > 0 ? '向' : '追') + Math.abs(S.wind).toFixed(1); $('dist').textContent = '0.0'; world.cheer.value = .25; sound.scene('ready');
  say(S.round ? '2本目です。ふたりの呼吸は合っているのか。' : 'さあ、日本代表の登場です。板は、1組しかありません。');
  call(`${S.round + 1}本目`, 'FとJ（どちらでも）でスタート');
}
function takeoff() {
  const { F, J } = S.press, both = F !== null && J !== null; let q = 0, sy = 0;
  if (both) { q = clamp(1 - (Math.abs((F + J) / 2 - T_IDEAL) - .025) / .32); sy = clamp(1 - (Math.abs(F - J) - .02) / .2); } else if (F !== null || J !== null) q = .12;
  S.sync.push(sy); S.takeQ = q; S.fl = H.launch(S.run.v, q * .78 + sy * .22); S.phase = 'flight'; S.t = 0; pair.set('fly', 7); ring(null); sound.scene('flight', { q: q * .7 + sy * .3 }); mark('flight', { q: q * .7 + sy * .3 });
  const gap = both ? `ずれ ${Math.round(Math.abs(F - J) * 1000)}ミリ秒` : F === null && J === null ? '踏み切れず' : (F === null ? '前の人' : '後ろの人') + 'が無反応';
  call(q > .85 && sy > .7 ? '完璧な踏切' : q > .5 ? 'よい踏切' : '踏切が合わない', gap);
  say(q > .85 && sy > .7 ? 'テイクオフ！ ふたつの体が、ひとつになった！' : q > .5 ? 'テイクオフ！ 高く出ました！' : 'おっと、これは合っていません！');
  deal();
}
function press(k) {
  const el = $(k === 'F' ? 'kf' : 'kj'); el.classList.add('on'); setTimeout(() => el.classList.remove('on'), 110);
  if (S.phase === 'ready' && S.t > .5) { S.phase = 'inrun'; S.t = 0; sound.scene('inrun', { seconds: INRUN_SEC }); say('スタートしました。板の上に、ふたりいます。'); later(2.6, () => say('重さも2倍ですからね。よく滑りますよ。', true)); return; }
  if (S.phase === 'inrun') { const t = S.run.s / S.run.v; if (t < T_WIN && S.press[k] === null) { S.press[k] = t; sound.tap(k); } return; }
  if (S.phase !== 'flight') return;
  if (S.landing) { if (S.press[k] === null) { S.press[k] = S.tl; sound.tap(k); if (S.press.F !== null && S.press.J !== null) { pair.set('telemark', 13); S.level = true; } } return; }
  if (!S.cards) return;
  const next = S.input + k, hit = S.cards.filter(n => TECH[n].seq.startsWith(next));
  if (!hit.length) { S.miss++; S.input = ''; S.shake = .5; sound.miss(); drawCards(); if (S.miss === 2) say('ふたりの意見が、割れています！'); return; }
  S.input = next; sound.step(k, next.length - 1);
  if (TECH[hit[0]].seq === next) perform(hit[0]); else drawCards();
}
function perform(n) {
  const t = TECH[n]; S.done.push(n); S.tech = n; S.hold = 0; S.techPts += t.pt; pair.set(n, 9); camCut = true; $('flash').style.opacity = .35;
  sound.tech(S.done.length, t.pt); mark('tech', { n, count: S.done.length }); call(t.name, `${t.pt}点`); say(t.a); world.cheer.value = Math.min(1, world.cheer.value + .3); later(2.1, () => { if (S.tech === n) say(t.k, true); });
  S.want = !S.best || TECH[S.best].pt < t.pt ? .62 : 0; if (S.want) S.best = n; deal();
}
function burst(v) { for (let i = 0; i < (S.crash ? 200 : 90); i++) world.spray(P.x + (Math.random() - .5) * 3, P.y + .1, P.z + (Math.random() - .5) * .8, v * .5 + Math.random() * 8, Math.random() * (S.crash ? 7 : 3.5), (Math.random() - .5) * 7, .5 + Math.random() * .8, .5); }
function land() {
  const { F, J } = S.press, both = F !== null && J !== null, d = H.hillDist(S.fl.x); let q = 0, sy = 0, err = 9;
  if (both) { err = Math.abs((F + J) / 2 - L_IDEAL); q = clamp(1 - (err - .04) / .38); sy = clamp(1 - (Math.abs(F - J) - .02) / .22); }
  S.sync.push(sy); S.crash = !both || err > .5 || Math.min(F, J) < .06; S.landQ = S.crash ? 0 : q; S.dist = Math.round(d * 2) / 2; S.v = Math.hypot(S.fl.vx, S.fl.vy) * .92; S.x = S.fl.x; S.phase = 'outrun'; S.t = 0; S.landing = false; S.cards = null; drawCards(); ring(null); queue = [];
  $('dist').textContent = S.dist.toFixed(1); camCut = true; sound.scene(S.crash ? 'crash' : 'good', { q: S.crash ? 0 : q * .7 + sy * .3 }); mark('land', { q: S.crash ? 0 : q * .7 + sy * .3 });
  burst(S.v);
  if (S.crash) { pair.set('tumble', 12); world.cheer.value = .2; call('転倒', S.tech && !both ? '技をほどいていません' : 'ふたりとも無事です'); say(both ? '転倒！ しかし、ふたりとも板を離しません！' : 'ほどけない！ そのまま着地してしまった！'); later(2.6, () => say('仲の良さが、裏目に出ました。', true)); }
  else { pair.set('telemark', 12); world.cheer.value = 1; call(`${S.dist.toFixed(1)}m`, q > .8 && sy > .6 ? 'テレマーク、4本の足がそろった' : 'こらえて着地'); say(S.dist >= H.K_POINT ? `K点越え！ ${S.dist}メートル！` : `着地！ ${S.dist}メートル！`); later(2.6, () => say(q > .8 ? 'いい着地です。どちらの足か、もうわかりません。' : '少し乱れましたが、別れずに済みました。', true)); }
}
function score() {
  S.phase = 'score'; S.t = 0; sound.scene('score'); $('hud').hidden = true;
  const sync = S.sync.reduce((a, b) => a + b, 0) / 2, n = S.done.length, base = S.crash ? 7 : 12.2 + S.landQ * 3 + sync * 1.8 + Math.min(3, n) * .8 + S.takeQ * .6 - S.miss * .3;
  const js = Array.from({ length: 5 }, () => clamp(Math.round((base + Math.random() * 1.2 - .6) * 2) / 2, 0, 20)), so = js.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]), cut = [so[0][1], so[4][1]];
  const jp = so.slice(1, 4).reduce((a, b) => a + b[0], 0), dp = Math.max(0, 60 + (S.dist - H.K_POINT) * 1.8), tp = S.crash ? S.techPts / 2 : S.techPts, sp = sync * 20, total = Math.round((jp + dp + tp + sp) * 10) / 10;
  S.my.push(total); S.rivals.forEach((r, i) => r.s.push(Math.round((192 - i * 12 + (Math.random() - .5) * 40) * 10) / 10));
  const f = v => v.toFixed(1), sum = a => a.reduce((x, y) => x + y, 0), rows = [...S.rivals, { n: '日本　あなたのペア', s: S.my, me: 1 }].sort((a, b) => sum(b.s) - sum(a.s)), rank = rows.findIndex(r => r.me) + 1, last = S.round === 1;
  S.rank = rank;
  $('panel').innerHTML = `<header>${S.round + 1}本目の結果<span>${S.done.map(k => TECH[k].name).join('、') || '技なし'}</span></header><div class="res"><div class="photo"><img alt="空中姿勢の写真" src="${S.shot || ''}"><p>${S.shotOf ? `「${TECH[S.shotOf].name}」判定写真` : '踏切直後の判定写真'}</p></div>
  <div><div class="judges">${js.map((v, i) => `<div class="${cut.includes(i) ? 'cut' : ''}">${f(v)}</div>`).join('')}</div><table><tr><td>飛型点</td><td>${f(jp)}</td></tr><tr><td>飛距離 ${f(S.dist)}m</td><td>${f(dp)}</td></tr><tr><td>ペア技${S.crash && S.techPts ? '（転倒で半減）' : ''}</td><td>${f(tp)}</td></tr><tr><td>息の合い方</td><td>${f(sp)}</td></tr><tr class="total"><td>合計</td><td>${f(total)}</td></tr></table></div></div>
  <div class="board"><table><tr><th>順位</th><th>ペア</th><th>1本目</th><th>2本目</th><th>合計</th></tr>${rows.map((r, i) => `<tr class="${r.me ? 'me' : ''}"><td>${i + 1}</td><td>${r.n}</td><td>${f(r.s[0])}</td><td>${r.s[1] !== undefined ? f(r.s[1]) : ''}</td><td>${f(sum(r.s))}</td></tr>`).join('')}</table></div>
  <div class="act"><p>${last ? (rank === 1 ? '優勝です。金メダルは1個なので、交代で持ち帰ります。' : rank < 4 ? `${rank}位、表彰台です。台には2人で立ちます。` : `${rank}位でした。帰りの車内は静かです。`) : `1本目を終えて${rank}位。`}</p><div class="btns"><button id="replay" class="sub">リプレイを見る</button><button id="next">${last ? 'もう一度出場する' : '2本目へ進む'}</button></div></div>`;
  $('panel').hidden = false; $('next').onclick = next; $('replay').onclick = startReplay; $('next').focus({ preventScroll: true }); sound.say(`${total}点。現在${rank}位です。`);
}
function next() { if (S.phase !== 'score' || S.t < .4) return; sound.ui(); if (S.round === 1) startGame(); else { S.round = 1; ready(); } }

// ---- リプレイ ----
// 毎フレームの位置・傾き・ポーズ名と、踏切/技/着地の時刻を記録しておき、寄りのスローで繰り返し再生する
const mark = (k, o) => S.rec.ev.push({ t: S.rec.t, k, ...o });
function record(dt, spd) { const r = S.rec; r.t += dt; r.f.push({ t: r.t, ph: S.phase, x: P.x, y: P.y, pitch, rx: pair.body.rotation.x, by: pair.body.position.y, name: pair.name, ps: pair.speed, spd, shake: Math.max(0, S.shake || 0), cheer: world.cheer.value }); }
const RP_RATE = .6;
let RP = null;
function startReplay() {
  if (S.phase !== 'score' || S.t < .4 || !S.rec.f.length) return; const r = S.rec, at = k => r.ev.find(e => e.k === k).t;
  RP = { from: Math.max(0, at('flight') - 2.2), fly: at('flight'), land: at('land'), end: Math.min(r.t, at('land') + 4.5), cheer: world.cheer.value };
  S.phase = 'replay'; S.t = 0; $('panel').hidden = true; $('hud').hidden = false; $('hud').classList.add('replay'); ring(null); sound.hush(); rewind();
}
function rewind() {
  RP.t = RP.from; RP.i = 0; RP.e = S.rec.ev.findIndex(e => e.t >= RP.from); RP.tech = null; RP.landed = false; RP.wait = .7; camCut = true;
  while (S.rec.f[RP.i + 1].t < RP.t) RP.i++; pair.snap(S.rec.f[RP.i].name); $('call').classList.remove('show'); $('dist').textContent = '0.0'; sound.scene('replay');
}
function stepReplay(dt) {                        // 戻り値: 速度と、雪上/空中の別
  const F = S.rec.f; if (RP.t >= RP.end && (RP.wait -= dt) <= 0) rewind(); RP.t = Math.min(RP.end, RP.t + dt * RP_RATE);
  while (RP.i < F.length - 2 && F[RP.i + 1].t < RP.t) RP.i++; const a = F[RP.i], b = F[Math.min(RP.i + 1, F.length - 1)], u = clamp((RP.t - a.t) / Math.max(1e-6, b.t - a.t)), m = k => lerp(a[k], b[k], u);
  P.set(m('x'), m('y'), 0); pitch = m('pitch'); pair.body.rotation.x = Math.abs(b.rx - a.rx) > 3 ? b.rx : m('rx'); pair.body.position.y = m('by'); if (pair.name !== b.name) pair.set(b.name, b.ps); S.shake = b.shake; world.cheer.value = b.cheer;
  for (let e; (e = S.rec.ev[RP.e]) && e.t <= RP.t; RP.e++) {
    if (e.k === 'flight') sound.scene('flight', e); if (e.k === 'tech') { RP.tech = e.n; sound.tech(e.count, TECH[e.n].pt); call(TECH[e.n].name); }
    if (e.k === 'land') { RP.landed = true; burst(b.spd); sound.scene(S.crash ? 'crash' : 'good', e); call(S.crash ? '転倒' : `${S.dist.toFixed(1)}m`); }
  }
  if (a.ph === 'flight') $('dist').textContent = H.hillDist(P.x).toFixed(1); else if (RP.landed) $('dist').textContent = S.dist.toFixed(1);
  if (a.ph !== 'flight' && Math.random() < dt * a.spd * 2) world.spray(P.x - 1.2, P.y + .04, (Math.random() - .5) * .5, a.spd * .4, 1.4, (Math.random() - .5) * 2, .35, .28);
  return a;
}
function endReplay() {
  if (S.phase !== 'replay' || S.t < .3) return;
  S.phase = 'score'; S.t = 0; S.shake = 0; world.cheer.value = RP.cheer; RP = null; pair.snap(S.crash ? 'sorry' : 'cheer'); pair.body.rotation.x = 0; pair.body.position.y = 0; pitch = H.hillAngle(S.x); camCut = true;
  $('hud').classList.remove('replay'); $('hud').hidden = true; $('panel').hidden = false; $('replay').focus({ preventScroll: true }); sound.scene('back', { crash: S.crash });
}
function replayCam() {
  const c = RP.tech ? TECH[RP.tech].cam : null;
  if (RP.t < RP.fly) orbit(166, 15, 5.4, .5);
  else if (RP.landed) orbit(32, 8, 6.4, .75);
  else orbit(34 + shotT * 2, 7, c ? c[2] + .6 : 6.4, c ? c[3] : .8);
}

// ---- カメラ ----
let camCut = true; const camP = new THREE.Vector3(), camL = new THREE.Vector3(), tp = new THREE.Vector3(), tl = new THREE.Vector3(); let shotT = 0;
function orbit(az, el, d, ty) { const a = az * Math.PI / 180, e = el * Math.PI / 180; if (camera.aspect < 1) d *= 1.55; tl.set(P.x, P.y + ty, P.z); tp.set(tl.x + Math.cos(a) * Math.cos(e) * d, tl.y + Math.sin(e) * d, tl.z + Math.sin(a) * Math.cos(e) * d); }
function cam(dt) {
  if (camCut) shotT = 0; shotT += dt; let k = 1 - Math.exp(-dt * 7);
  if (S.phase === 'replay') replayCam();
  else if (S.phase === 'title') orbit(52 + Math.sin(S.t * .12) * 14, 7, 6.4, .75);
  else if (S.phase === 'ready') orbit(38 + S.t * 3, 12, 6.2, .5);
  else if (S.phase === 'inrun') { const e = S.run.s / Math.max(S.run.v, 1); if (S.t < 2.2) orbit(48 + S.t * 6, 25, 6, .45); else { const u = 1 - smooth(.1, 1.7, e); orbit(lerp(171, 78, u), lerp(15, 26, u), 5.4, .5); } if (Math.abs(S.t - 2.2) < dt) camCut = true; }
  else if (S.phase === 'flight') {
    if (S.landing) { orbit(66, 5, 7.6, S.tech === 'wasure' ? .1 : .8); }
    else if (S.tech) { const c = TECH[S.tech].cam; orbit(c[0] + shotT * 7, c[1], c[2] - Math.min(.7, shotT * .3), c[3]); }
    else orbit(74 - shotT * 11, 3, 6.2, .8);
  } else if (S.phase === 'outrun') orbit(lerp(58, 24, smooth(0, 6, S.t)), 9, lerp(7.5, 5.4, smooth(3, 7, S.t)), .75);
  else orbit(26 + Math.sin(S.t * .3) * 8, 8, 5.4, .8);
  if (S.phase !== 'title' && S.phase !== 'ready' && S.phase !== 'score') k = 1;     // 高速で動く間は固定で追う
  if (S.phase === 'title') { const off = 1.25; const r = tmp.set(tl.z - tp.z, 0, tp.x - tl.x).normalize().multiplyScalar(off * (camera.aspect > 1.2 ? 1 : 0)); tl.add(r); tp.add(r); }
  if (S.phase === 'inrun' || S.phase === 'ready' || S.phase === 'replay' && RP.t < RP.fly) tp.y += (tp.x - P.x) * Math.tan(pitch) * .9;
  tp.y = Math.max(tp.y, H.groundY(tp.x, tp.z) + .7);
  if (camCut) { camP.copy(tp); camL.copy(tl); camCut = false; } else { camP.lerp(tp, k); camL.lerp(tl, k); }
  camera.position.copy(camP); const v = S.phase === 'inrun' ? S.run.v : S.phase === 'flight' ? 18 : 0, j = v * .0004 + (S.shake > 0 ? S.shake * .06 : 0); camera.position.y += Math.sin(S.t * 41) * j; camera.position.z += Math.sin(S.t * 33) * j; camera.lookAt(camL);
}
const tmp = new THREE.Vector3();

function update(dt) {
  S.t += dt; if (S.shake > 0) S.shake -= dt; if (capT > 0 && (capT -= dt) <= 0) $('cap').classList.remove('show');
  for (const q of [...queue]) if ((q[0] -= dt) <= 0) { queue.splice(queue.indexOf(q), 1); q[1](); }
  const fe = $('flash'); if (+fe.style.opacity > 0) fe.style.opacity = Math.max(0, fe.style.opacity - dt * 2.5);
  let spd = 0, on = S.phase;
  if (S.phase === 'title') { P.set(262, H.hillY(262) + .11, 0); pitch = 0; if (pair.name !== 'stand') pair.snap('stand'); }
  if (S.phase === 'inrun') {
    H.stepInrun(S.run, dt); spd = S.run.v; const e = S.run.s / S.run.v; if (e < T_WIN) ring(e, T_IDEAL, T_WIN, 'F と J を同時に');
    if (S.run.s <= 0) takeoff(); else if (Math.random() < dt * spd * 1.6) world.spray(P.x - 1.2, P.y + .03, (Math.random() - .5) * .3, spd * .4, 1.2, (Math.random() - .5) * 2, .3, .22);
  }
  if (S.phase === 'ready' || S.phase === 'inrun') { const a = H.inrunPoint(S.run.s + 1.1), b = H.inrunPoint(Math.max(0, S.run.s - 1.1)), c = H.inrunPoint(S.run.s); pitch = S.run.s < 1.1 ? -.19 : Math.atan2(b.y - a.y, b.x - a.x); P.set(c.x, c.y + .0, 0); }
  if (S.phase === 'flight') {
    const lift = S.tech ? TECH[S.tech].lift : 1; H.stepFlight(S.fl, dt * TS, lift, S.wind); spd = Math.hypot(S.fl.vx, S.fl.vy);
    P.set(S.fl.x, S.fl.y, 0); S.tl = H.timeToGround(S.fl, lift, S.wind) / TS; $('dist').textContent = H.hillDist(S.fl.x).toFixed(1);
    if (!S.landing && S.tl < L_WIN) { S.landing = true; sound.approach(); S.cards = null; S.input = ''; drawCards(); S.press = { F: null, J: null }; camCut = true; queue = []; say('着地に入ります！', false, false); }
    if (S.landing) ring(S.tl, L_IDEAL, L_WIN, 'F と J を同時に着地');
    const va = Math.atan2(S.fl.vy, S.fl.vx), want = S.level || S.landing && S.tl < .3 ? H.hillAngle(S.fl.x) : S.tech ? va * .35 : va * .35 + .1; pitch += (want - pitch) * (1 - Math.exp(-dt * (S.level ? 9 : 4)));
    if (S.tech) S.hold += dt;
    if (S.fl.y <= H.hillY(S.fl.x) + .08) { P.y = H.hillY(S.fl.x) + .08; S.level = false; land(); }
  }
  if (S.phase === 'outrun' || S.phase === 'score') {
    const a = H.hillAngle(S.x), left = 262 - S.x;
    if (S.phase === 'outrun') { let acc = 9.8 * Math.sin(-a) - .5 - .0022 * S.v * S.v; if (S.x > 195) acc -= S.v * S.v / (2 * Math.max(left, 1.5)); if (S.crash) acc -= 5.2; S.v = Math.max(0, S.v + acc * dt); S.x += S.v * Math.cos(a) * dt; spd = S.v;
      const n = Math.min(6, S.v * dt * (S.crash ? 14 : 5)); for (let i = 0; i < n; i++) world.spray(P.x - 1 - Math.random(), P.y + .05, (Math.random() - .5) * .8, S.v * .5, Math.random() * 2.4, (Math.random() - .5) * 3, .4 + Math.random() * .6, S.crash ? .5 : .3);
      if (!S.crash && S.t > 1 && pair.name === 'telemark') pair.set('glide', 4);
      if (S.v < 2.2 || S.t > 11) { if (!S.over) { S.over = S.t; pair.set(S.crash ? 'sorry' : 'cheer', 5); } if (S.t - S.over > 2) { S.over = 0; score(); } } }
    P.set(S.x, H.hillY(S.x) + .11, 0); pitch += (a - pitch) * (1 - Math.exp(-dt * 14));
    if (S.crash && pair.name === 'tumble') { pair.body.rotation.x += dt * 8 * clamp(S.v / 20, .2, 1); pair.body.position.y = .55; } else { const r = pair.body.rotation; r.x = Math.atan2(Math.sin(r.x), Math.cos(r.x)) * Math.exp(-dt * 6); pair.body.position.y *= Math.exp(-dt * 6); }
  }
  if (S.phase === 'replay') { const f = stepReplay(dt); spd = f.spd; on = f.ph; } else on = S.phase;
  if (/inrun|flight|outrun/.test(S.phase)) record(dt, spd);
  pair.root.position.copy(P); pair.root.rotation.set(S.shake > 0 ? Math.sin(S.t * 30) * S.shake * .22 : 0, 0, pitch);
  pair.update(S.phase === 'replay' ? dt * RP_RATE : dt, on === 'flight' ? 1.6 : on === 'inrun' ? .7 : .12);
  if (!/title|ready|replay/.test(S.phase)) world.cheer.value = Math.max(.12, world.cheer.value - dt * .06);
  $('spd').textContent = Math.round(spd * 3.6); sound.frame({ speed: spd, cheer: world.cheer.value, snow: on === 'inrun' || on === 'outrun' ? 1 : 0, air: on === 'flight' ? 1 : 0 });
  world.update(dt, P); cam(dt);
}
function render() {
  renderer.render(scene, camera);
  if (S.phase === 'flight' && ((S.want && S.hold > S.want) || (!S.shot && !S.tech && S.t > .8))) { S.want = 0; const c = document.createElement('canvas'); c.width = 720; c.height = 540; const s = renderer.domElement, w = Math.min(s.width, s.height * .92 * 4 / 3), h = w * 3 / 4; c.getContext('2d').drawImage(s, (s.width - w) / 2, (s.height - h) / 2, w, h, 0, 0, 720, 540); S.shot = c.toDataURL('image/jpeg', .9); S.shotOf = S.tech; }
}

// ---- 入力 ----
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.metaKey) return; const k = e.code;
  if (k === 'KeyM') return void sound.mute(); if (k === 'KeyV') return void sound.voice();
  if (S.phase === 'replay') { e.preventDefault(); return endReplay(); }
  if (k === 'KeyF' || k === 'ArrowLeft') press('F'); else if (k === 'KeyJ' || k === 'ArrowRight') press('J');
});
addEventListener('pointerdown', e => { if (S.phase === 'replay') return endReplay(); if (e.target.closest('button,#panel,#title')) return; press(e.clientX < innerWidth / 2 ? 'F' : 'J'); });
$('start').onclick = () => { sound.init(); startGame(); };

let last = 0, manual = false;
function frame(t) { requestAnimationFrame(frame); if (manual) return; const dt = Math.min(.05, (t - last) / 1000 || 0); last = t; update(dt); render(); }
window.GAME = { TECH, sound,  S, pair, camera, renderer, scene, press, update, render, startGame, next, perform, set manual(v) { manual = v; }, cut() { camCut = true; } };
update(.016); render(); $('load').remove(); requestAnimationFrame(frame);
