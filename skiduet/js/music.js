// 曲。各キューは「小節番号 → 音符」を返す関数で、状況（技の数など）に応じて編成が変わる。
// 音符: [楽器, 拍, 長さ(拍), MIDI, 強さ, {pan, a:立ち上がり秒, r:余韻秒, lp:明るさHz}]
const CH = {                                  // 低音 / 内声
  D: [38, [62, 66, 69]], 'A/C#': [37, [61, 64, 69]], Bm: [35, [62, 66, 71]], G: [43, [62, 67, 71]], 'D/F#': [42, [62, 66, 69]], Em7: [40, [62, 64, 67, 71]], A: [45, [61, 64, 69]],
  Asus: [45, [62, 64, 69]], 'F#m': [42, [61, 66, 69]], 'A7/D': [38, [61, 64, 67]], Em: [40, [64, 67, 71]], 'F#': [42, [61, 66, 70]], Dm: [38, [62, 65, 69]], Bb: [46, [62, 65, 70]], Gm: [43, [62, 67, 70]],
};
// 主題（16小節・ニ長調）: [拍, 長さ, 音]
const THEME = [
  [[0, 1.5, 69], [1.5, .5, 74], [2, 2, 78]], [[0, 1.5, 76], [1.5, .5, 73], [2, 2, 69]], [[0, 1.5, 71], [1.5, .5, 74], [2, 1, 78], [3, 1, 81]], [[0, 3, 79], [3, .5, 78], [3.5, .5, 76]],
  [[0, 1.5, 78], [1.5, .5, 74], [2, 2, 81]], [[0, 1.5, 83], [1.5, .5, 81], [2, 1, 79], [3, 1, 74]], [[0, 1.5, 76], [1.5, .5, 78], [2, 1, 79], [3, 1, 83]], [[0, 4, 81]],
  [[0, 1.5, 78], [1.5, .5, 74], [2, 1, 71], [3, 1, 78]], [[0, 1.5, 79], [1.5, .5, 74], [2, 1, 71], [3, 1, 79]], [[0, 1.5, 81], [1.5, .5, 78], [2, 1, 74], [3, 1, 81]], [[0, 1, 81], [1, 1, 85], [2, 1, 83], [3, 1, 81]],
  [[0, 1.5, 83], [1.5, .5, 86], [2, 1, 83], [3, 1, 79]], [[0, 1.5, 81], [1.5, .5, 85], [2, 1, 81], [3, 1, 78]], [[0, 1, 79], [1, .5, 78], [1.5, .5, 76], [2, 2, 73]], [[0, 4, 74]],
];
const PROG = [['D'], ['A/C#'], ['Bm'], ['G'], ['D/F#'], ['G'], ['Em7'], ['Asus', 'A'], ['Bm'], ['G'], ['D/F#'], ['A'], ['G'], ['F#m'], ['Em7', 'A'], ['D']];
const pad = (inst, c, t, d, v, o = 0, x = {}) => CH[c][1].map((m, i) => [inst, t, d, m + o, v, { pan: (i - 1) * .3, a: .25, r: .7, ...x }]);
const bass = (c, t, d, v) => [['strings', t, d, CH[c][0], v, { pan: .2, a: .06, r: .3 }], ['strings', t, d, CH[c][0] + 12, v * .6, { pan: .15, a: .06, r: .3 }]];
const arp = (inst, c, t, n, step, v, o = 0) => { const t3 = CH[c][1], seq = [t3[0], t3[1], t3[2], t3[0] + 12, t3[2], t3[1]]; return Array.from({ length: n }, (_, i) => [inst, t + i * step, step * 1.6, seq[i % 6] + o, v * (i % 4 ? .72 : 1), { pan: -.3 + (i % 6) * .1, r: .35 }]); };

export const CUES = {
  // 出走前: 静かな緊張。低い弦と、主題の断片だけのピアノ
  ready: { bpm: 66, gain: .7, bar(n) {
    const c = ['Bm', 'G', 'Em', 'F#'][n % 4], e = [...pad('strings', c, 0, 4.2, .26, -12, { a: 1.1, r: 1.4, lp: 1400 }), ['strings', 0, 4.2, CH[c][0], .34, { a: .9, r: 1.4 }], ['taiko', 0, 1, 0, .2, {}], ['taiko', .5, 1, 0, .11, {}], ['taiko', 2, 1, 0, .16, {}], ['taiko', 2.5, 1, 0, .09, {}]];
    if (n % 2) e.push(...[[1, 71], [1.5, 74], [2, n % 4 === 1 ? 78 : 73]].map(([t, m]) => ['piano', t, 2, m, .24, { pan: -.2, r: 1.2 }]));
    return e; } },
  // 助走: ちょうど踏切で終わる4小節。刻みと小太鼓が詰まっていく
  inrun: { bars: 4, bar(n) {
    const c = ['Bm', 'G', 'Em', 'F#'][n], e = [], k = (n + 1) / 4, root = CH[c][0], t3 = CH[c][1];
    for (let i = 0; i < 16; i++) { const v = (.2 + .3 * (n * 16 + i) / 64) * (i % 4 ? .7 : 1.1); e.push(['pizz', i / 4, .3, i % 4 === 3 ? root + 24 : root + 12, v, { pan: .2 }], ['strings', i / 4, .16, [t3[0], t3[1], t3[2], t3[1]][i % 4] + (n === 3 ? 12 : 0), v * .95, { pan: -.25, a: .012, r: .07, lp: 1200 + 3800 * k }]); }
    for (let b = 0; b < 4; b += n > 1 ? 1 : 2) e.push(['taiko', b, 1, 0, .3 + .3 * k, {}]); if (n > 0) e.push(...bass(c, 0, 4, .2 + .22 * k));
    if (n > 1) for (let i = 0; i < (n === 3 ? 32 : 16); i++) e.push(['snare', i * (n === 3 ? .125 : .25), .3, 0, (n === 3 ? .12 + i * .012 : .06 + i * .004) * (i % 4 ? .75 : 1), { pan: .1 }]);
    if (n === 2) e.push(...pad('horn', c, 0, 4, .22, -12)); if (n === 3) e.push(...pad('horn', c, 0, 3.9, .4, 0, { r: .12 }), ['swellEnd', 4, 0, 0, .55, {}]);
    return e; } },
  // 飛行: 浮遊する弦だけで始まり、技が決まるたびに楽器が加わる
  flight: { bpm: 150, bar(n, s) {
    const c = ['G', 'A', 'Bm', 'D/F#', 'G', 'A', 'Bm', 'A'][n % 8], L = s.level, e = [...pad('strings', c, 0, 4.2, .27, 12, { a: n ? .3 : .7, r: 1 })];
    if (L > 0) e.push(...arp('piano', c, 0, 8, .5, .32, 0), ...bass(c, 0, 4, .3));
    if (L > 1) e.push(...pad('choir', c, 0, 4.2, .3, 0, { a: .35, r: .9 }), ['taiko', 0, 1, 0, .4, {}], ['taiko', 2.5, 1, 0, .28, {}], ...arp('harp', c, 0, 16, .25, .16, 12));
    if (L > 2) e.push(...pad('horn', c, 0, 4, .3, -0), ['timpani', 0, 2, CH[c][0] < 40 ? 38 : 45, .4, {}]);
    if (s.landing) for (let i = 0; i < 16; i++) e.push(['strings', i / 4, .2, 69 + (i % 2) * 12, .13 + i * .009, { a: .02, r: .06, pan: .3 }]);
    return e; } },
  // 着地成功〜結果: 主題。1周目は全合奏、2周目は落ち着いた編成
  theme: { bpm: 100, gain: .85, bar(n, s) {
    const i = n % 16, pass = Math.floor(n / 16) % 2, B = i > 7, soft = s.soft || pass, v = soft ? .62 : 1, e = [], cs = PROG[i], half = 4 / cs.length;
    cs.forEach((c, h) => { const t = h * half; e.push(...pad('strings', c, t, half + .1, .25 * v), ...bass(c, t, half, .34 * v), ...arp('piano', c, t, half * 2, .5, .27 * v, soft ? 0 : 0));
      if (!soft && B) e.push(...pad('choir', c, t, half + .1, .23)); if (!soft) e.push(...pad('horn', c, t, half, .17, -12)); });
    for (const [t, d, m] of THEME[i]) { if (soft) e.push([B ? 'strings' : 'piano', t, d + .15, m, B ? .36 : .46, { a: .06, r: .5, pan: -.1 }]); else { e.push(['horn', t, d * .97, m - 12, .5, { a: .035, r: .22, pan: -.15, lp: 3400 }]); if (B || i > 3) e.push(['strings', t, d + .05, m, .34, { a: .05, r: .35 }]); if (B) e.push(['strings', t, d + .05, m + 12, .2, { a: .05, r: .35, pan: -.3 }]); } }
    if (!soft) { const r = CH[cs[0]][0]; e.push(['timpani', 0, 2, r < 40 ? r : r > 44 ? 45 : 38, i % 4 ? .32 : .55, {}], ['taiko', 0, 1, 0, .34, {}], ['taiko', 2.5, 1, 0, .24, {}]); for (const t of [1, 3]) e.push(['snare', t, .3, 0, .13, { pan: .1 }]); for (const t of [3.5, 3.75]) e.push(['snare', t, .3, 0, .07, { pan: .1 }]); if (i % 8 === 0) e.push(['cymbal', 0, 4, 0, .34, {}]); if (i % 8 === 7) { e.push(['swellEnd', 4, 0, 0, .3, {}]); for (let k = 0; k < 8; k++) e.push(['timpani', 2 + k / 4, .4, 45, .14 + k * .035, {}]); } }
    else if (i % 8 === 0 && !s.soft) e.push(['harp', 0, 2, 86, .2, {}]);
    return e; } },
  // 転倒: 誰もいない会場のピアノ。主題を短調でとつとつと
  alone: { bpm: 58, bar(n) {
    const c = ['Dm', 'Bb', 'Gm', 'A'][n % 4], mel = [[[0, 1.5, 69], [1.5, .5, 74], [2, 2, 77]], [[0, 1.5, 76], [1.5, .5, 74], [2, 2, 70]], [[0, 1.5, 70], [1.5, .5, 74], [2, 1.5, 79]], [[0, 1, 77], [1, 2.6, 76]]][n % 4];
    return [...mel.map(([t, d, m]) => ['piano', t + (t ? .04 : 0), d + .5, m, .4, { r: 1.4 }]), ['piano', 0, 3.5, CH[c][0], .24, { r: 1.5 }], ['piano', 1, 2.5, CH[c][1][0] - 12, .17, { r: 1.5 }], ['piano', 2, 2, CH[c][1][1] - 12, .16, { r: 1.5 }], ...(n > 1 ? pad('strings', c, 0, 4.2, .13, 0, { a: 1.2, r: 1.5, lp: 1600 }) : [])]; } },
};
// 技の入力音: いま鳴っている和音に合う五音音階
export const SCALE = [74, 76, 78, 81, 83, 86, 90];

export class Player {
  constructor(ctx, bank, out, wet) { Object.assign(this, { ctx, bank, out, wet, cue: null, state: { level: 0, landing: false, soft: false } }); }
  play(name, { at = this.ctx.currentTime + .06, seconds, fade = .25 } = {}) {
    this.stop(fade); if (!name) return; const def = CUES[name], bus = this.ctx.createGain(); bus.gain.value = def.gain || 1; bus.connect(this.out); const send = this.ctx.createGain(); send.gain.value = .3; bus.connect(send).connect(this.wet);
    this.cue = { name, def, bus, start: at, beat: seconds ? seconds / def.bars / 4 : 60 / def.bpm, n: 0 }; this.pump();
  }
  stop(fade = .25) { const c = this.cue; this.cue = null; if (!c) return; const t = this.ctx.currentTime; c.bus.gain.setValueAtTime(c.def.gain || 1, t); c.bus.gain.linearRampToValueAtTime(0, t + fade); setTimeout(() => c.bus.disconnect(), fade * 1000 + 400); }
  pump(ahead = .35) {                          // 1拍ずつ先読みし、技の追加や着地態勢にすぐ反応させる
    const c = this.cue; if (!c) return; const now = this.ctx.currentTime;
    while (c.start + c.n * c.beat < now + ahead) {
      const bar = Math.floor(c.n / 4), b = c.n % 4, t0 = c.start + bar * 4 * c.beat; c.n++;
      if (c.def.bars && bar >= c.def.bars) return; if (c.start + c.n * c.beat < now - .1) continue;
      for (const [inst, t, d, m, v, o] of c.def.bar(bar, this.state)) if ((inst === 'swellEnd' ? 0 : Math.floor(t)) === b) this.note(inst, t0 + t * c.beat, d * c.beat, m, v, o, c.bus);
    }
  }
  note(inst, t, d, m, v, o = {}, bus = this.out) {
    const swell = inst === 'swellEnd', set = this.bank[swell ? 'swell' : inst]; if (!set) return; const s = set.length ? set.reduce((a, b) => Math.abs(b.midi - m) < Math.abs(a.midi - m) ? b : a) : set, ctx = this.ctx;
    const src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner(); src.buffer = s.buffer; p.pan.value = o.pan || 0; let node = src;
    if (s.midi) src.playbackRate.value = 2 ** ((m - s.midi) / 12); t = Math.max(t, ctx.currentTime); if (swell) t = Math.max(ctx.currentTime, t - s.buffer.duration);
    if (o.lp || inst === 'piano' || inst === 'horn') { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = .4; f.frequency.value = o.lp || (inst === 'piano' ? 1400 + v * 9500 : 900 + v * 4200); node.connect(f); node = f; }
    node.connect(g).connect(p).connect(bus); const hold = s.loop, a = hold ? o.a ?? .08 : .002, r = o.r ?? (hold ? .3 : .5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + a);
    if (hold) { src.loop = true; [src.loopStart, src.loopEnd] = s.loop; }
    if (hold || ['piano', 'pizz'].includes(inst)) { const e = t + Math.max(a, d); g.gain.setValueAtTime(v, e); g.gain.setTargetAtTime(0, e, r / 3.5); src.start(t, hold ? .05 + Math.random() * .4 : 0); src.stop(e + r * 2); } else src.start(t);
  }
}
