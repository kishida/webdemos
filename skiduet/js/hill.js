// ジャンプ台の断面形状と飛行物理（描画に依存しない）
// x: 進行方向, y: 高さ。踏切の先端が原点。
const RAD = Math.PI / 180;
export const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };

export const K_POINT = 120;
export const INRUN_LEN = 100;
const G = 9.8;

// ---- 助走路: s = 踏切までの残り距離 ----
export const inrunAngle = s => lerp(11, 36, smooth(7, 52, s)) * RAD;
const IN_STEP = 0.25, inPts = [{ x: 0, y: 0 }];
for (let s = 0; s < INRUN_LEN + 12; s += IN_STEP) {
  const p = inPts[inPts.length - 1], a = inrunAngle(s + IN_STEP / 2);
  inPts.push({ x: p.x - Math.cos(a) * IN_STEP, y: p.y + Math.sin(a) * IN_STEP });
}
export function inrunPoint(s) {
  const f = clamp(s / IN_STEP, 0, inPts.length - 1.001), i = Math.floor(f), t = f - i;
  return { x: lerp(inPts[i].x, inPts[i + 1].x, t), y: lerp(inPts[i].y, inPts[i + 1].y, t) };
}
function inrunYatX(x) {
  let lo = 0, hi = inPts.length - 1;
  if (x <= inPts[hi].x) return inPts[hi].y + (inPts[hi].x - x) * 0.25;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (inPts[m].x > x) lo = m; else hi = m; }
  return lerp(inPts[lo].y, inPts[hi].y, (x - inPts[lo].x) / (inPts[hi].x - inPts[lo].x));
}
export function stepInrun(st, dt) {
  const a = inrunAngle(Math.max(0, st.s));
  st.v += (G * Math.sin(a) - 0.03 * G * Math.cos(a) - 0.0012 * st.v * st.v) * dt;
  st.s -= st.v * dt;
}

// ---- 着地斜面 ----
const slopeDeg = x => x < 115 ? lerp(8, 34, smooth(0, 60, x)) : lerp(34, 0, smooth(115, 200, x));
const HS = 0.5, hillYs = [-3], hillD = [0];
for (let i = 0; i < 1200; i++) {
  const t = Math.tan(slopeDeg((i + 0.5) * HS) * RAD);
  hillYs.push(hillYs[i] - t * HS);
  hillD.push(hillD[i] + HS * Math.hypot(1, t));
}
const sample = (arr, x) => { const f = clamp(x / HS, 0, arr.length - 1.001), i = Math.floor(f); return lerp(arr[i], arr[i + 1], f - i); };
export const hillY = x => sample(hillYs, x);
export const hillDist = x => sample(hillD, x);
export const hillAngle = x => -slopeDeg(Math.max(0, x)) * RAD;
export function distToX(d) { let i = 0; while (hillD[i] < d) i++; return i * HS; }
export const FLOOR = hillY(260);
export const pisteHalf = x => 13 + 27 * smooth(120, 200, x);

const noise = (x, z) => Math.sin(x * .071 + z * .043) + Math.sin(x * .031 - z * .083 + 1.7) + .5 * Math.sin(x * .17 + z * .19);
export function groundY(x, z) {
  let y = x >= 0 ? hillY(x) : inrunYatX(x) - 3 - 9 * smooth(0, 70, -x);
  const d = Math.max(0, Math.abs(z) - pisteHalf(x));
  y += Math.min(d * 0.16, 45) + noise(x, z) * 1.4 * smooth(2, 40, d);
  if (x > 300) y += (x - 300) * 0.12 * smooth(300, 360, x);
  return y;
}

// ---- 飛行 ----
export function launch(speed, quality) {
  const a = -11 * RAD, vy = 0.3 + 3.0 * quality;
  return { x: 0, y: 0, vx: speed * Math.cos(a), vy: speed * Math.sin(a) + vy };
}
export function stepFlight(f, dt, lift, wind) {
  const rx = f.vx + wind, v = Math.hypot(rx, f.vy);   // wind>0 が向かい風
  const L = 0.0050 * lift, D = 0.0034;
  f.vx += (-f.vy * v * L - rx * v * D) * dt;
  f.vy += (rx * v * L - f.vy * v * D - G) * dt;
  f.x += f.vx * dt; f.y += f.vy * dt;
}
export function timeToGround(f, lift, wind) {
  const g = { ...f }; let t = 0;
  while (t < 12 && g.y > hillY(g.x)) { stepFlight(g, 0.02, lift, wind); t += 0.02; }
  return t;
}
