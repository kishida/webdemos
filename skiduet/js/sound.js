// 音の進行役: 合成した波形を受け取り、曲・効果音・会場音・実況を混ぜる
import { Player, SCALE } from './music.js';
const bank = {}, raw = []; let ctx = null, B = {}, player = null, muted = false, voiceOn = true, scene = null, loops = {}, last = {}, bellAt = 0;
export const ready = Promise.all([0, 1, 2].map(i => new Promise(res => { const w = new Worker(new URL('./synth-worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { if (e.data.done) { w.terminate(); res(); } else if (ctx) add(e.data); else raw.push(e.data); }; w.onerror = e => { console.warn('音の合成に失敗しました', e.message); res(); }; w.postMessage(i); })));

export function toBank(c, o, to) { const b = c.createBuffer(o.ch.length, o.ch[0].length, 44100); o.ch.forEach((d, i) => b.copyToChannel(d, i)); const s = { buffer: b, midi: o.midi, loop: o.loop }; if (o.midi) (to[o.name] ||= []).push(s); else to[o.name] = s; }
function add(o) { toBank(ctx, o, bank); if (o.name === 'hall') B.hall.buffer = bank.hall.buffer; if (o.name === 'valley') B.valley.buffer = bank.valley.buffer; if (LOOPS[o.name]) loop(o.name); }
// 音楽 → 実況中だけ下げる → 全体の圧縮 → リミッター
export function mixer(c) {
  const g = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
  const limit = c.createDynamicsCompressor(); Object.assign(limit.threshold, { value: -3 }); limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = .001; limit.release.value = .09; limit.connect(c.destination);
  const master = g(1, limit), glue = c.createDynamicsCompressor(); glue.threshold.value = -16; glue.knee.value = 12; glue.ratio.value = 2; glue.attack.value = .02; glue.release.value = .2; glue.connect(master);
  const duck = g(1, glue), music = g(.62, duck), sfx = g(.85, glue), amb = g(1, glue), hall = c.createConvolver(), valley = c.createConvolver(); hall.normalize = valley.normalize = false; hall.connect(g(.55, duck)); valley.connect(g(.32, glue)); const echo = g(.5, valley); sfx.connect(echo);
  return { limit, master, duck, music, sfx, amb, hall, valley };
}
const LOOPS = { wind: ['bandpass', 400, .5, 0], rumble: ['lowpass', 180, .5, 0], skiing: ['lowpass', 6000, .3, 0], flap: ['lowpass', 3000, .3, 0], murmur: ['lowpass', 3800, .3, 0], cheer: ['lowpass', 5200, .3, 0], claps: ['lowpass', 6500, .3, 0] };
function loop(n) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), [type, fr, q] = LOOPS[n]; s.buffer = bank[n].buffer; s.loop = true; f.type = type; f.frequency.value = fr; f.Q.value = q; g.gain.value = 0; s.connect(f).connect(g).connect(B.amb); s.start(0, Math.random() * 2); loops[n] = { f, g }; }
function shot(n, v = 1, rate = 1, pan = 0, delay = 0) { const s = bank[n]; if (!ctx || !s) return; const b = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(); b.buffer = s.buffer; b.playbackRate.value = rate; g.gain.value = v; p.pan.value = pan; b.connect(g).connect(p).connect(B.sfx); b.start(ctx.currentTime + delay); }
const tone = (inst, m, v, delay = 0, pan = 0, d = .4) => player?.note(inst, ctx.currentTime + delay, d, m, v, { pan, r: .5 }, B.sfx);

const SCENES = {
  ready: () => player.play('ready', { fade: .8 }),
  inrun: o => { player.play('inrun', { seconds: o.seconds, at: ctx.currentTime + .02, fade: .3 }); shot('gate', .9); shot('bellA', .12, 1, -.5, .2); shot('bellB', .1, 1, .5, .5); },
  // 踏切の瞬間に音楽を断ち切り、一拍おいて浮遊する
  flight: o => { shot('whoosh', .55 + .45 * (o.q || 0)); shot('boom', .35 + .4 * (o.q || 0)); player.state.level = 0; player.state.landing = false; player.play('flight', { at: ctx.currentTime + .55, fade: .07 }); },
  good: o => { player.state.soft = o.q < .5; shot('land', .95); shot('boom', .5); if (!player.state.soft) shot('cymbal', .4); shot('roar', .35 + .4 * o.q, 1, 0, .12); player.play('theme', { at: ctx.currentTime + .05, fade: .08 }); },
  crash: () => { player.stop(.05); shot('crash', 1); shot('ooh', .75, 1, 0, .1); const now = scene; setTimeout(() => { if (scene === now && scene.name === 'crash') player.play('alone'); }, 2600); },
  replay: () => player.stop(.3),
  back: o => player.play(o.crash ? 'alone' : 'theme', { fade: .3 }),
  score: () => { if (!player.cue) player.play('alone'); },
};
export const sound = {
  ready, get ctx() { return ctx; }, get player() { return player; }, get buses() { return B; }, get bank() { return bank; },
  init() {
    if (ctx) { if (ctx.state !== 'running') ctx.resume(); return; }
    try { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive', sampleRate: 44100 }); B = mixer(ctx); player = new Player(ctx, bank, B.music, B.hall); B.master.gain.value = muted ? 0 : 1; raw.splice(0).forEach(add); setInterval(() => player.pump(), 40);
      document.addEventListener('visibilitychange', () => { if (document.hidden) { ctx.suspend(); window.speechSynthesis?.cancel(); } else ctx.resume(); });
    } catch (e) { console.warn('音声を開始できません', e); ctx = null; }
  },
  scene(name, o = {}) { if (!ctx) return; scene = { name }; SCENES[name](o); },
  // F は低め左、J は高め右。踏切・着地の合図は木の響き、技の入力は音階が上がる
  tap(k) { shot('wood', .5, k === 'F' ? .9 : 1.2, k === 'F' ? -.35 : .35); },
  step(k, i) { tone('marimba', SCALE[i] + (k === 'J' ? 0 : -12), .5, 0, k === 'F' ? -.3 : .3); },
  miss() { tone('pizz', 51, .55, 0, -.2); tone('pizz', 50, .55, .09, .2); },
  tech(count, pt) { if (!ctx) return; player.state.level = count; const n = pt > 25 ? 9 : pt > 15 ? 7 : 5; for (let i = 0; i < n; i++) tone('harp', [62, 66, 69, 74, 78, 81, 86, 90, 93][i], .3, i * .045, -.4 + i * .1, 1); shot('cymbal', .1 + pt * .006, 1.05, 0, n * .045); shot('taiko', .35 + pt * .01); shot('roar', .12 + pt * .012, 1, 0, .25); },
  approach() { if (player) player.state.landing = true; },
  ui() { shot('wood', .4, 1.05); },
  frame({ speed, cheer, snow, air }) {
    if (!ctx) return; const t = ctx.currentTime, set = (n, v, f) => { const l = loops[n]; if (!l) return; l.g.gain.setTargetAtTime(v, t, .09); if (f) l.f.frequency.setTargetAtTime(f, t, .1); }, k = Math.min(1, speed / 32), gust = .8 + .2 * Math.sin(t * 1.7) * Math.sin(t * .63 + 1);
    set('wind', .02 + k * k * .55 * gust * (air ? 1.15 : .7), 240 + k * 900 * gust); set('rumble', snow * k * .5); set('skiing', snow * Math.min(1, speed / 12) * (.12 + .5 * k), 1800 + 5200 * k); set('flap', air * k * k * .42);
    set('murmur', .09 * (1 - cheer * .5)); set('cheer', Math.max(0, cheer - .2) ** 1.3 * .5); set('claps', Math.max(0, cheer - .35) * .4);
    if (t > bellAt && cheer > .2 && bank.bellC) { bellAt = t + (.12 + Math.random() * .5) / (cheer + .1); shot(['bellA', 'bellB', 'bellC'][Math.random() * 3 | 0], .025 + Math.random() * .09 * cheer, .97 + Math.random() * .06, Math.random() * 1.6 - .8); }
  },
  hush() { window.speechSynthesis?.cancel(); },
  mute() { muted = !muted; if (ctx) B.master.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, .03); if (muted) window.speechSynthesis?.cancel(); return muted; },
  voice() { voiceOn = !voiceOn; if (!voiceOn) window.speechSynthesis?.cancel(); return voiceOn; },
  say(text, kai) {
    const S = window.speechSynthesis; if (!S || !ctx || muted || !voiceOn) return; const vs = S.getVoices().filter(v => v.lang.startsWith('ja')); if (!vs.length) return; S.cancel();
    const u = new SpeechSynthesisUtterance(text), id = last.id = {}; u.voice = vs[kai ? vs.length - 1 : 0]; u.lang = 'ja-JP'; u.rate = kai ? 1.05 : 1.3; u.pitch = kai ? .8 : 1.1;
    const duck = (v, s) => B.duck.gain.setTargetAtTime(v, ctx.currentTime, s); u.onstart = () => duck(.5, .06); u.onend = u.onerror = () => { if (last.id === id) duck(1, .35); }; S.speak(u);
  },
};
