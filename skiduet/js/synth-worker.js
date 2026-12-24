// 楽器・歓声・効果音の波形をその場で合成する（音声ファイルは使わない）。Worker でも node でも動く。
const SR = 44100, TAU = Math.PI * 2;
let sd = 20260; const rnd = () => { sd |= 0; sd = sd + 0x6D2B79F5 | 0; let t = Math.imul(sd ^ sd >>> 15, 1 | sd); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const bi = () => rnd() * 2 - 1, gauss = () => (rnd() + rnd() + rnd() + rnd() - 2), hz = m => 440 * 2 ** ((m - 69) / 12), buf = s => new Float32Array(Math.round(s * SR));

// ---- 部品 ----
class Biquad {
  constructor(type, f, q = .707, g = 0) {
    f = Math.min(f, SR * .45); const w = TAU * f / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (g / 40); let b, a;
    if (type === 'lp') { b = [(1 - c) / 2, 1 - c, (1 - c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
    else if (type === 'hp') { b = [(1 + c) / 2, -1 - c, (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]; }
    else if (type === 'bp') { b = [al, 0, -al]; a = [1 + al, -2 * c, 1 - al]; }
    else { b = [1 + al * A, -2 * c, 1 - al * A]; a = [1 + al / A, -2 * c, 1 - al / A]; }
    this.k = [b[0] / a[0], b[1] / a[0], b[2] / a[0], a[1] / a[0], a[2] / a[0]]; this.z1 = this.z2 = 0;
  }
  run(x) { const k = this.k, y = k[0] * x + this.z1; this.z1 = k[1] * x - k[3] * y + this.z2; this.z2 = k[2] * x - k[4] * y; return y; }
}
const filt = (b, ...f) => { const F = f.map(a => new Biquad(...a)); for (let i = 0; i < b.length; i++) { let v = b[i]; for (const q of F) v = q.run(v); b[i] = v; } return b; };
const saw = (p, d) => { let v = 2 * p - 1; if (p < d) { const t = p / d; v -= t + t - t * t - 1; } else if (p > 1 - d) { const t = (p - 1) / d; v -= t * t + t + t + 1; } return v; };
function norm(ch, rms, peak = .95) { let s = 0, p = 0, n = 0; for (const b of ch) for (const v of b) { s += v * v; p = Math.max(p, Math.abs(v)); n++; } const k = Math.min(rms / Math.sqrt(s / n + 1e-12), peak / (p + 1e-9)); for (const b of ch) for (let i = 0; i < b.length; i++) b[i] *= k; return ch; }
const normPeak = (ch, p) => norm(ch, 1e9, p);
// 減衰する正弦波（漸化式）を足す
function mode(b, f, amp, dec, t0 = 0, ph = rnd() * TAU) { if (f > SR * .45) return; const w = TAU * f / SR, r = Math.exp(-1 / (dec * SR)), c = 2 * Math.cos(w) * r, r2 = r * r, o = Math.round(t0 * SR); let y1 = amp * Math.sin(ph - w) / r, y2 = amp * Math.sin(ph - 2 * w) / r2; const n = Math.min(b.length, o + Math.round(dec * 8 * SR)); for (let i = o; i < n; i++) { const y = c * y1 - r2 * y2; y2 = y1; y1 = y; b[i] += y; } }
// ループ用に末尾を先頭側へクロスフェード
function loopify(ch, a, z, x) { const A = Math.round(a * SR), Z = Math.round(z * SR), X = Math.round(x * SR); for (const b of ch) for (let i = 0; i < X; i++) { const t = i / X; b[Z - X + i] = b[Z - X + i] * Math.cos(t * Math.PI / 2) + b[A - X + i] * Math.sin(t * Math.PI / 2); } return { ch: ch.map(b => b.slice(0, Z + 64)), loop: [a, z] }; }

// ---- 楽器 ----
function ensemble(m, { n, det, vib, vd, dur = 5 }) {        // 少しずつずれた奏者の集まり
  const L = buf(dur), R = buf(dur), f0 = hz(m);
  for (let v = 0; v < n; v++) {
    const pan = n === 1 ? .5 : v / (n - 1), gl = Math.cos(pan * Math.PI / 2), gr = Math.sin(pan * Math.PI / 2), d = 2 ** (gauss() * det / 1200), vr = TAU * (vib + gauss() * .5) / SR, vp = rnd() * TAU, ar = TAU * (.4 + rnd()) / SR, ap = rnd() * TAU; let p = rnd(), dr = 0;
    for (let i = 0; i < L.length; i++) { if (!(i & 63)) dr = dr * .995 + bi() * .02; const on = Math.min(1, i / (.5 * SR)), dp = f0 * d * (1 + (Math.sin(i * vr + vp) * vd * on + dr * 3) * .000578) / SR; p += dp; if (p >= 1) p -= 1; const s = saw(p, dp) * (.85 + .15 * Math.sin(i * ar + ap)); L[i] += s * gl; R[i] += s * gr; }
  }
  return [L, R];
}
function strings(m) { const c = ensemble(m, { n: 9, det: 9, vib: 5.3, vd: 11 }), f = hz(m); for (const b of c) { for (let i = 0; i < b.length; i++) b[i] += bi() * .16; filt(b, ['hp', Math.max(60, f * .7)], ['pk', 290, 1.4, 4], ['pk', 480, 2, 2.5], ['pk', 1150, 1.5, -3], ['pk', 2600, 1.1, 3], ['lp', 3400, .6], ['lp', 7500, .6]); } return loopify(norm(c, .16), 1.6, 5, 1); }
function choir(m) { const c = ensemble(m, { n: 10, det: 7, vib: 5, vd: 16 }), hi = m > 66, F = hi ? [[850, 9, 1], [1250, 10, .55], [2900, 12, .28], [3700, 12, .12]] : [[680, 8, 1], [1090, 9, .5], [2500, 11, .2], [3300, 12, .09]]; const out = c.map(b => { for (let i = 0; i < b.length; i++) b[i] += bi() * .07; const o = new Float32Array(b.length); for (const [f, q, g] of F) { const q1 = new Biquad('bp', f, q * .45); for (let i = 0; i < b.length; i++) o[i] += q1.run(b[i]) * g; } const lo = new Biquad('lp', hz(m) * 1.6, .7); for (let i = 0; i < b.length; i++) o[i] += lo.run(b[i]) * .35; return o; }); return loopify(norm(out, .15), 1.6, 5, 1); }
function horn(m) { const c = ensemble(m, { n: 3, det: 5, vib: 4.6, vd: 3 }); for (const b of c) filt(b, ['hp', 70], ['pk', 420, 1.2, 5], ['pk', 1200, 1.5, 2], ['lp', 1900, .6], ['lp', 3600, .6]); return loopify(norm(c, .17), 1.6, 5, 1); }
function piano(m) {
  const f = hz(m), dur = m < 55 ? 5 : m < 72 ? 4 : 3, L = buf(dur), R = buf(dur), B = 2.2e-4 * 2 ** ((m - 50) / 14), base = 3.4 * 2 ** (-(m - 48) / 22);
  for (let n = 1; n < 44; n++) { const fn = n * f * Math.sqrt(1 + B * n * n); if (fn > 11000) break; const a = Math.abs(Math.sin(n * Math.PI / 7.6)) / n ** .75 * Math.exp(-fn / 2300), d = base / (1 + .16 * n + (fn / 4200) ** 2); for (const [b, s] of [[L, 1], [R, -1]]) { const ph = rnd() * .5; mode(b, fn * (1 - .00023 * s), a * .75, d * .28, 0, ph); mode(b, fn * (1 + .0003 * s), a * .4, d * 1.25, 0, ph + 1); } }
  const th = buf(.09); for (let i = 0; i < th.length; i++) th[i] = bi() * Math.exp(-i / (SR * .011)); filt(th, ['bp', 260 + f * .7, .8]); let pk = 0; for (const v of L) pk = Math.max(pk, Math.abs(v)); for (let i = 0; i < th.length; i++) { L[i] += th[i] * pk * .35; R[i] += th[i] * pk * .35; }
  for (const b of [L, R]) for (let i = 0; i < 44; i++) b[i] *= i / 44; return { ch: normPeak([L, R], .8) };
}
function harp(m) { const f = hz(m), b = buf(2.4); for (let n = 1; n < 24; n++) { const fn = n * f; if (fn > 9000) break; mode(b, fn, Math.sin(n * Math.PI * .36) / n ** 1.15 * Math.exp(-fn / 4200), 1.1 * 2 ** (-(m - 60) / 26) / (1 + .28 * n), 0, 0); } return { ch: normPeak([b], .8) }; }
function pizz(m) { const f = hz(m), b = buf(.8); for (let n = 1; n < 20; n++) { const fn = n * f; if (fn > 6500) break; mode(b, fn, Math.sin(n * .9) / n ** 1.1, .2 * 2 ** (-(m - 50) / 30) / (1 + .22 * n), 0, 0); } filt(b, ['pk', 290, 1.5, 5]); return { ch: normPeak([b], .8) }; }
function marimba(m) { const f = hz(m), b = buf(1.1); mode(b, f, 1, .34, 0, 0); mode(b, f * 3.93, .28, .07, 0, 0); mode(b, f * 9.2, .1, .025, 0, 0); for (let i = 0; i < 300; i++) b[i] += bi() * .12 * (1 - i / 300); return { ch: normPeak([b], .8) }; }
function timpani(m) { const f = hz(m), b = buf(2.4); [[1, 1, .85], [1.5, .6, .6], [1.99, .42, .45], [2.44, .28, .35], [2.9, .18, .25], [.63, .3, .12]].forEach(([r, a, d]) => mode(b, f * r, a, d, 0, 0)); const n = buf(.05); for (let i = 0; i < n.length; i++) n[i] = bi() * (1 - i / n.length); filt(n, ['lp', 900]); n.forEach((v, i) => b[i] += v * .9); return { ch: normPeak([b], .9) }; }

// ---- 打楽器・一発もの ----
function drum(f0, f1, dec, skin, cut, dur) { const b = buf(dur); let p = 0; for (let i = 0; i < b.length; i++) { const t = i / SR, f = f1 + (f0 - f1) * Math.exp(-t / .035); p += TAU * f / SR; b[i] = Math.sin(p) * Math.exp(-t / dec) + .4 * Math.sin(p * 1.59) * Math.exp(-t / (dec * .4)); } const n = buf(.12); for (let i = 0; i < n.length; i++) n[i] = bi() * Math.exp(-i / (SR * .014)); filt(n, ['lp', cut], ['hp', 120]); n.forEach((v, i) => b[i] += v * skin); return b; }
function snare() { const b = buf(.4); mode(b, 188, .6, .06, 0, 0); mode(b, 331, .35, .04, 0, 0); const n = buf(.4); for (let i = 0; i < n.length; i++) n[i] = bi() * Math.exp(-i / (SR * .07)); filt(n, ['hp', 1300], ['pk', 4200, 1, 4], ['lp', 9500]); n.forEach((v, i) => b[i] += v * .6); return normPeak([b], .8); }
function cymbal(dur, dec) { return normPeak([0, 1].map(() => { const b = buf(dur); for (let i = 0; i < b.length; i++) { const t = i / SR; b[i] = bi() * (.8 * Math.exp(-t / dec) + .6 * Math.exp(-t / .09)); } filt(b, ['hp', 3200], ['pk', 7200, .8, 4], ['lp', 13500]); for (let i = 0; i < 70; i++) mode(b, 700 * 2 ** (rnd() * 3.9), .035, dec * (.3 + rnd() * .8)); return b; }), .8); }
const rev = ch => ch.map(b => b.slice().reverse());
function impulse(dur, pre, dark, taps = []) { return [0, 1].map(() => { const b = buf(dur); const P = Math.round(pre * SR); let y = 0; for (let i = P; i < b.length; i++) { const t = (i - P) / SR, k = Math.min(.92, dark + t * .22); y = y * k + bi() * (1 - k); b[i] = y * Math.exp(-t * 6.2 / dur) * Math.min(1, t / .012); } for (const [t, g] of taps) for (let j = 0; j < 900; j++) { const i = Math.round((t + (rnd() * rnd()) * .05) * SR); if (i < b.length) b[i] += bi() * g * .05; } filt(b, ['hp', 140]); let e = 0; for (const v of b) e += v * v; e = Math.sqrt(e); for (let i = 0; i < b.length; i++) b[i] /= e; return b; }); }

// ---- 人の声の集まり ----
const VOW = { a: [[780, 1], [1250, .6], [2700, .25]], o: [[480, 1], [850, .5], [2600, .12]], e: [[520, 1], [1850, .4], [2600, .2]], u: [[350, 1], [900, .3], [2300, .08]] };
function voice(L, R, t0, dur, f0, f1, vow, amp, wrap, rise = .08) {
  const sc = f0 > 260 ? 1.17 : f0 > 170 ? 1.1 : 1, F = VOW[vow].map(([f, g]) => [new Biquad('bp', f * sc * (1 + gauss() * .05), 4.5), g]), N = Math.round(dur * SR), o = Math.round(t0 * SR), pan = rnd(), gl = Math.cos(pan * 1.57) * amp, gr = Math.sin(pan * 1.57) * amp, vb = TAU * (4 + rnd() * 3) / SR, jit = rnd() * 9, rough = rnd() * .5; let p = rnd(), y = 0;
  for (let i = 0; i < N; i++) { const t = i / N, f = (f0 + (f1 - f0) * t) * (1 + .012 * Math.sin(i * vb + jit)) , d = f / SR; p += d; if (p >= 1) p -= 1; const s = saw(p, d) * .8 + bi() * (.18 + rough * .4); y = 0; for (const [q, g] of F) y += q.run(s) * g; const e = Math.min(1, i / (rise * SR)) * Math.min(1, (N - i) / (.3 * N)); let k = o + i; if (k >= L.length) { if (!wrap) break; k -= L.length; } L[k] += y * e * gl; R[k] += y * e * gr; }
}
const pitch = () => rnd() < .55 ? 105 + rnd() * 85 : 205 + rnd() * 130;
function crowd(kind) {
  const dur = kind === 'murmur' ? 9 : kind === 'cheer' ? 8 : 3.4, L = buf(dur), R = buf(dur), V = ['a', 'o', 'e', 'u'];
  if (kind === 'murmur') for (let v = 0; v < 46; v++) { let t = rnd() * dur; const f = pitch() * .9, end = t + dur * .8; while (t < end) { const d = .1 + rnd() * .2; voice(L, R, t % dur, d, f * (1 + gauss() * .16), f * (.9 + rnd() * .15), V[rnd() * 4 | 0], .3 + rnd() * .7, true, .02); t += d + (rnd() < .22 ? .5 + rnd() : .02); } }
  if (kind === 'cheer') for (let v = 0; v < 190; v++) { const f = pitch() * (1.5 + rnd() * .7); voice(L, R, rnd() * dur, .6 + rnd() * 1.7, f, f * (.8 + rnd() * .35), rnd() < .7 ? 'a' : 'e', .3 + rnd() * .7, true, .12); }
  if (kind === 'roar') for (let v = 0; v < 130; v++) { const f = pitch() * (1.4 + rnd() * .5), t = Math.abs(gauss()) * .25; voice(L, R, t, 1.2 + rnd() * 1.8, f * .85, f * 1.12, rnd() < .8 ? 'a' : 'o', .3 + rnd() * .7, false, .16); }
  if (kind === 'ooh') for (let v = 0; v < 100; v++) { const f = pitch() * 1.4, t = Math.abs(gauss()) * .16; voice(L, R, t, .9 + rnd() * 1.1, f * 1.15, f * .72, 'o', .3 + rnd() * .7, false, .1); }
  for (const b of [L, R]) filt(b, ['hp', 170], ['lp', 4800, .6]); return norm([L, R], .14, .92);
}
function claps() { const D = 6, L = buf(D), R = buf(D); for (let v = 0; v < 85; v++) { let t = rnd() * .4; const per = .2 + rnd() * .09, f = 900 + rnd() * 1500, pan = rnd(), a = .3 + rnd() * .7; while (t < D) { const q = new Biquad('bp', f * (1 + gauss() * .1), 1.4), o = Math.round(t * SR); for (let i = 0; i < 900; i++) { const s = q.run(bi() * Math.exp(-i / 170)) * a, k = (o + i) % L.length; L[k] += s * (1 - pan); R[k] += s * pan; } t += per * (1 + gauss() * .09); } } return norm([L, R], .11, .92); }

// ---- 雪・風・衣擦れ ----
function noiseLoop(dur, brown) { return norm([0, 1].map(() => { const b = buf(dur + .5); let y = 0; for (let i = 0; i < b.length; i++) { const w = bi(); y = y * .985 + w * .1; b[i] = brown ? y : w; } const X = Math.round(.5 * SR), N = b.length - X; for (let i = 0; i < X; i++) { const t = i / X; b[i] = b[i] * Math.sin(t * 1.5708) + b[N + i] * Math.cos(t * 1.5708); } return b.slice(0, N); }), .2); }
function grains(b, n, t0, len, f, spread, a, bias = 1) { for (let g = 0; g < n; g++) { const t = t0 + rnd() ** bias * len, o = Math.round(t * SR), N = 60 + rnd() * 700 | 0, q = new Biquad('bp', f * 2 ** (gauss() * spread), 1.3), k = a * rnd() * (1 - (t - t0) / len * .8); for (let i = 0; i < N && o + i < b.length; i++) b[o + i] += q.run(bi()) * k * Math.exp(-i / N * 5); } }
function skiing() { const D = 4, ch = [0, 1].map(() => { const b = buf(D + .3); let y = 0; for (let i = 0; i < b.length; i++) { y = y * .6 + bi() * .4; b[i] = y * .16; } grains(b, 1500, 0, D + .25, 2600, .8, .55); for (let i = 0; i < SR * .3; i++) { const t = i / (SR * .3); b[i] = b[i] * Math.sin(t * 1.5708) + b[Math.round(D * SR) + i] * Math.cos(t * 1.5708); } return filt(b.slice(0, D * SR), ['hp', 260], ['lp', 8500]); }); return norm(ch, .16); }
function flap() { const D = 4, b = buf(D); let t = 0; while (t < D) { const o = Math.round(t * SR), N = Math.round(SR * (.025 + rnd() * .03)), q = new Biquad('bp', 260 + rnd() * 700, .8), a = .4 + rnd() * .6; for (let i = 0; i < N; i++) b[(o + i) % b.length] += q.run(bi()) * a * Math.sin(i / N * Math.PI) ** 2; t += .042 + rnd() * .035; } return norm([b], .13); }
function landing(big) { return normPeak([0, 1].map(() => { const b = buf(big ? 3 : 1.6), hits = big ? [[0, 1], [.32, .8], [.61, .65], [.98, .5], [1.4, .3]] : [[0, 1], [.035, .55]]; for (const [t, a] of hits) { const d = drum(120, 48, .11, .9, 1700, .5), o = Math.round(t * SR); d.forEach((v, i) => { if (o + i < b.length) b[o + i] += v * a; }); if (!big || t < .5) for (const f of [310, 730, 1390]) mode(b, f * (1 + rnd() * .05), .22 * a, .035, t, 0); grains(b, big ? 260 : 420, t, big ? .5 : .9, 1700, .9, .75 * a, 1.8); } return filt(b, ['lp', 9000]); }), .92); }
function whoosh() { return normPeak([0, 1].map(() => { const b = buf(1.1), n = buf(1.1); for (let i = 0; i < n.length; i++) { const t = i / SR; n[i] = bi() * Math.min(1, t / .07) * Math.exp(-t / .24); } const lo = filt(n.slice(), ['bp', 420, .7]), hi = filt(n, ['bp', 1900, .7]); for (let i = 0; i < b.length; i++) b[i] = lo[i] * 1.6 + hi[i] * Math.exp(-i / SR / .15); drum(95, 42, .16, .5, 900, .6).forEach((v, i) => b[i] += v * .5); return b; }), .85); }
function gate() { const b = buf(.5); for (const [t, a] of [[0, 1], [.06, .5]]) { for (const [f, d] of [[410, .03], [1180, .05], [2730, .04], [4100, .02]]) mode(b, f, .4 * a, d, t, 0); grains(b, 14, t, .03, 2200, .5, a); } return normPeak([b], .75); }
function cowbell(k) { const b = buf(1.3); [[1, 1, .3], [1.504, .7, .24], [2.31, .5, .15], [3.1, .35, .1], [4.3, .22, .06]].forEach(([r, a, d]) => mode(b, 520 * k * r, a, d, 0, 0)); return normPeak([b], .6); }
function wood() { const b = buf(.2); mode(b, 620, 1, .03, 0, 0); mode(b, 1370, .5, .018, 0, 0); grains(b, 5, 0, .01, 2500, .4, .6); return normPeak([b], .6); }

const range = (a, z, s) => { const o = []; for (let m = a; m <= z; m += s) o.push(m); return o; };
export const TONAL = { strings: [strings, range(33, 90, 4)], choir: [choir, range(50, 82, 4)], horn: [horn, range(45, 80, 4)], piano: [piano, range(29, 94, 5)], harp: [harp, range(48, 96, 6)], pizz: [pizz, range(36, 80, 6)], marimba: [marimba, range(60, 98, 6)], timpani: [timpani, [38, 43, 47]] };
export const SHOTS = {
  taiko: () => normPeak([drum(118, 58, .3, .8, 1100, 1.4)], .9), boom: () => normPeak([drum(74, 31, .75, .25, 300, 3)], .95), snare, cymbal: () => cymbal(4.5, 1.25), swell: () => rev(cymbal(2.6, .75)),
  hall: () => impulse(2.9, .022, .35), valley: () => impulse(2.4, .05, .72, [[.27, 1], [.46, .7], [.83, .45], [1.32, .25]]),
  murmur: () => crowd('murmur'), cheer: () => crowd('cheer'), roar: () => crowd('roar'), ooh: () => crowd('ooh'), claps,
  wind: () => noiseLoop(7, false), rumble: () => noiseLoop(6, true), skiing, flap, land: () => landing(false), crash: () => landing(true), whoosh, gate, bellA: () => cowbell(1), bellB: () => cowbell(1.27), bellC: () => cowbell(.82), wood,
};
// 3つの Worker で分担する（弦 / 声 / その他）
const VOICES = ['cheer', 'roar', 'murmur', 'ooh'];
export const JOBS = [[...Object.keys(SHOTS).filter(k => !VOICES.includes(k)), 'piano', 'harp', 'pizz', 'marimba', 'timpani', 'horn'], ['strings'], ['murmur', 'choir', 'cheer', 'roar', 'ooh']];
export function* render(names) {
  for (const name of names) if (SHOTS[name]) yield { name, ch: SHOTS[name]() }; else for (const m of TONAL[name][1]) yield { name, midi: m, ...TONAL[name][0](m) };
}
if (typeof WorkerGlobalScope !== 'undefined') onmessage = e => { for (const o of render(JOBS[e.data])) postMessage(o, o.ch.map(b => b.buffer)); postMessage({ done: true }); };
