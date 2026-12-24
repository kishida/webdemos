// 会場: 空・雪面・ジャンプ台・森・山・観客
import * as THREE from 'three';
import { Sky } from '../lib/Sky.js';
import { loft } from './people.js';
import * as H from './hill.js';
const { lerp, smooth, clamp } = H;
let seed = 7; const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
export const SUN = new THREE.Vector3(.5, .4, .72).normalize();

function heightNormal(S, fn, k) {
  const h = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = fn(x / S, y / S, x, y);
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), im = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S]) * k, dy = (h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x]) * k, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    im.data[i] = 127.5 - dx / l * 127; im.data[i + 1] = 127.5 + dy / l * 127; im.data[i + 2] = 127.5 + 127 / l; im.data[i + 3] = 255;
  }
  g.putImageData(im, 0, 0); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
// 周期的なバリューノイズ
const lat = Array.from({ length: 4096 }, R);
function vn(u, v, f, o = 0) { const x = u * f, y = v * f, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), L = (p, q) => lat[((((q % f) + f) % f) * 61 + ((p % f) + f) % f + o * 97) % 4096]; return lerp(lerp(L(i, j), L(i + 1, j), s), lerp(L(i, j + 1), L(i + 1, j + 1), s), t); }
const fbm = (u, v, f, n, o = 0) => { let a = .5, s = 0; for (let i = 0; i < n; i++) { s += a * vn(u, v, f, o + i); f *= 2; a *= .5; } return s; };

export function textTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const JP = '"Yu Gothic UI","Hiragino Sans","Noto Sans JP",sans-serif';

export function merge(list) {                 // [geometry, color, matrix?]
  const P = [], N = [], C = [], c = new THREE.Color();
  for (const [g0, col, m] of list) {
    const g = g0.index ? g0.toNonIndexed() : g0.clone(); if (m) g.applyMatrix4(m);
    for (const v of g.attributes.position.array) P.push(v); for (const v of g.attributes.normal.array) N.push(v);
    c.set(col); for (let i = 0; i < g.attributes.position.count; i++) C.push(c.r, c.g, c.b);
  }
  const g = new THREE.BufferGeometry(); for (const [k, a] of [['position', P], ['normal', N], ['color', C]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, 3)); return g;
}
const mtx = (x, y, z, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, ry, rz)).setPosition(x, y, z);
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
function beam(a, b, r) { const d = new THREE.Vector3().subVectors(b, a), g = new THREE.CylinderGeometry(r, r, d.length(), 8); return [g, new THREE.Matrix4().compose(a.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()), new THREE.Vector3(1, 1, 1))]; }

export function buildWorld(scene, renderer) {
  const time = { value: 0 }, cheer = { value: 0 };
  // ---- 空と光 ----
  const sky = new Sky(); sky.scale.setScalar(9000); const u = sky.material.uniforms;
  u.sunPosition.value.copy(SUN); u.rayleigh.value = 1.1; u.mieCoefficient.value = .004; u.cloudCoverage.value = .38; u.cloudDensity.value = .35; u.showSunDisc.value = 0;
  const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(); es.add(sky);
  scene.environment = pm.fromScene(es, 0, .1, 20000).texture; scene.environmentIntensity = .55;
  u.showSunDisc.value = 1; scene.add(sky);
  scene.fog = new THREE.Fog('#b9cbe0', 250, 5200);
  const sun = new THREE.DirectionalLight('#fff0d8', 3.1); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 320 }); sun.shadow.bias = -.0003; sun.shadow.normalBias = .03;
  scene.add(sun, sun.target);

  // ---- 雪面 ----
  const snowN = heightNormal(512, (a, b) => fbm(a, b, 6, 6) * 1.2 + (vn(a, b, 128, 9) ** 6) * .12, 9);
  const groomN = heightNormal(512, (a, b, x) => Math.abs(((x / 16) % 1) - .5) * .16 + fbm(a, b, 16, 5, 3) * .35, 7);
  const snowMat = (nm, rep, ns, color = '#e6e8ea') => {
    const t = nm.clone(); t.repeat.set(...rep); t.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ color, roughness: .82, normalMap: t, normalScale: new THREE.Vector2(ns, ns), vertexColors: true });
    m.onBeforeCompile = s => {              // 雪粒のきらめき + 日陰の青み
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvW=(modelMatrix*vec4(transformed,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;\nfloat hs(vec3 p){p=fract(p*.3183+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}')
        .replace('#include <opaque_fragment>', `float dd=length(vW-cameraPosition);vec3 cell=floor(vW*38.);vec3 vd=normalize(cameraPosition-vW);
        float sp=smoothstep(.9965,1.,hs(cell+floor(vd*22.)))*smoothstep(26.,4.,dd);outgoingLight+=sp*reflectedLight.directDiffuse*2.2;
        outgoingLight*=mix(vec3(.93,.97,1.06),vec3(1.),smoothstep(.15,.7,reflectedLight.directDiffuse.g));
        #include <opaque_fragment>`);
    }; return m;
  };
  const axis = (a, b, coarse, fine0, fine1, fs) => { const o = []; let v = a; while (v < b) { o.push(v); const d = v < fine0 ? fine0 - v : v > fine1 ? v - fine1 : 0; v += Math.min(coarse, fs + d * .12); } o.push(b); return o; };
  const xs = axis(-900, 1500, 60, -110, 300, 2.5), zs = axis(-1100, 1100, 60, -60, 60, 2.5);
  const grid = (xs, zs, yf, cf, su = 6) => {
    const p = [], uv = [], c = [], id = [], n = zs.length;
    xs.forEach((x, i) => zs.forEach((z, j) => { p.push(x, yf(x, z), z); uv.push(z / su, x / su); const k = cf(x, z); c.push(k, k, k * 1.01); if (i && j) { const b = i * n + j; id.push(b - n - 1, b - n, b - 1, b - n, b, b - 1); } }));
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(id); g.computeVertexNormals(); return g;
  };
  const terrain = new THREE.Mesh(grid(xs, zs, H.groundY, (x, z) => .93 + .07 * Math.sin(x * .05 + Math.sin(z * .07) * 2)), snowMat(snowN, [1, 1], .55)); terrain.receiveShadow = true; scene.add(terrain);
  // 圧雪された着地斜面
  { const a = [], b = []; for (let x = 0; x <= 296; x += 1.25) a.push(x); for (let i = 0; i <= 20; i++) b.push(i / 10 - 1);
    const g = grid(a, b, () => 0, (x, z) => .97 + .03 * Math.sin(x * .3 + z * 5)), p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i) * (H.pisteHalf(x) - .8); p.setXYZ(i, x, H.hillY(x) + .06, z); uv.setXY(i, z / 2.2, H.hillDist(x) / 2.2); }
    g.computeVertexNormals(); const m = new THREE.Mesh(g, snowMat(groomN, [1, 1], .5, '#eceeef')); m.receiveShadow = true; scene.add(m); }
  // 飛距離ライン
  const stripe = (d, color, w, op = .9, lift = .075) => { const pts = [], id = []; const x0 = H.distToX(d - w / 2), x1 = H.distToX(d + w / 2), W = H.pisteHalf(x0) - 1.2; for (let i = 0; i <= 8; i++) { const z = lerp(-W, W, i / 8); pts.push(x0, H.hillY(x0) + lift, z, x1 + .2, H.hillY(x1 + .2) + lift, z); if (i) { const k = i * 2; id.push(k - 2, k, k - 1, k - 1, k, k + 1); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); g.setIndex(id); g.computeVertexNormals(); const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: .8, transparent: true, opacity: op, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })); m.receiveShadow = true; scene.add(m); return m; };
  for (let d = 70; d <= 150; d += 10) stripe(d, d === 120 ? '#c4161c' : d === 140 ? '#c4161c' : '#2d6b57', d === 120 ? .6 : .28, .82);
  for (let d = 70; d <= 150; d += 10) for (const s of [-1, 1]) {
    const x = H.distToX(d), t = textTex(256, 160, (c, w, h) => { c.fillStyle = d === 120 ? '#c4161c' : '#143a5c'; c.fillRect(0, 0, w, h); c.fillStyle = '#fff'; c.font = '800 116px Arial'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(d, w / 2, h / 2 + 6); });
    const m = new THREE.Mesh(box(.12, 1, 1.6), [0, 0, 1, 1, 1, 1].map(k => new THREE.MeshStandardMaterial(k ? { color: '#ddd' } : { map: t, roughness: .6 }))); m.position.set(x, H.hillY(x) + .75, s * (H.pisteHalf(x) + .3)); m.rotation.y = -s * .9 + 0; m.castShadow = true; scene.add(m);
  }

  // ---- 助走路 ----
  const steel = [], conc = [], ice = [];
  const ribbon = (z0, z1, dy, s0 = 0, s1 = 104) => { const p = [], uv = [], id = []; let k = 0; for (let s = s0; s <= s1; s += 1) { const q = H.inrunPoint(s); p.push(q.x, q.y + dy, z0, q.x, q.y + dy, z1); uv.push(z0 / 2.2, s / 2.2, z1 / 2.2, s / 2.2); if (k) { const b = k * 2; id.push(b - 2, b - 1, b, b - 1, b + 1, b); } k++; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Array(p.length).fill(1), 3)); g.setIndex(id); g.computeVertexNormals(); return g; };
  const trackMat = snowMat(groomN, [1, 1], .35, '#e8ebee'); trackMat.side = THREE.DoubleSide;
  for (const [a, b, y] of [[-1.5, -.2, 0], [-.02, .02, 0], [.2, 1.5, 0]]) { const m = new THREE.Mesh(ribbon(a, b, y), trackMat); m.receiveShadow = true; scene.add(m); }
  const iceM = new THREE.MeshPhysicalMaterial({ color: '#a9c6d8', roughness: .16, clearcoat: 1, side: THREE.DoubleSide });
  for (const [a, b] of [[-.2, -.02], [.02, .2]]) { const m = new THREE.Mesh(ribbon(a, b, -.045), iceM); m.receiveShadow = true; scene.add(m); }
  for (let s = 0; s < 104; s += 2) {
    const a = H.inrunPoint(s), b = H.inrunPoint(s + 2), ang = Math.atan2(b.y - a.y, b.x - a.x), len = Math.hypot(a.x - b.x, a.y - b.y) + .03, x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    conc.push([box(len, .5, 4.6), '#8d9196', mtx(x, y - .37, 0, 0, ang)]);
    for (const z of [-1.6, 1.6]) conc.push([box(len, .55, .12), s % 4 ? '#2e5d4c' : '#336654', mtx(x, y + .2, z, 0, ang)]);
    for (const z of [-2.2, 2.2]) { steel.push([box(len, .05, .05), '#c9ccd0', mtx(x, y + .95, z, 0, ang)], [box(len, .035, .035), '#c9ccd0', mtx(x, y + .5, z, 0, ang)], [box(.045, 1.1, .045), '#b4b8bd', mtx(a.x, a.y + .42, z)]); }
  }
  const P = (x, y, z) => new THREE.Vector3(x, y, z);
  for (let s = 4; s < 104; s += 8) {
    const a = H.inrunPoint(s), b = H.inrunPoint(Math.min(104, s + 8)), yg = H.groundY(a.x, 0) - 1, yb = H.groundY(b.x, 0) - 1, col = '#5d666f';
    for (const z of [-1.9, 1.9]) { let r = beam(P(a.x, yg, z * 1.25), P(a.x, a.y - .6, z), .14); steel.push([r[0], col, r[1]]); r = beam(P(a.x, yg, z * 1.25), P(b.x, b.y - .6, z), .07); steel.push([r[0], col, r[1]]); r = beam(P(a.x, a.y - .7, z), P(b.x, yb + 1, z * 1.2), .07); steel.push([r[0], col, r[1]]); }
    for (let y = yg + 1.5; y < a.y - 1.2; y += 3) { let r = beam(P(a.x, y, -2.2), P(a.x, Math.min(y + 3, a.y - .7), 2.1), .05); steel.push([r[0], col, r[1]]); r = beam(P(a.x, y, -2.2), P(a.x, y, 2.2), .06); steel.push([r[0], col, r[1]]); }
  }
  conc.push([box(5, 3.4, 4.6), '#9a9da1', mtx(-2.6, -1.95, 0, 0, -.19)]);
  // スタートハウス
  const top = H.inrunPoint(104); 
  conc.push([box(8, 15, 9), '#a3a6aa', mtx(top.x - 4.2, top.y - 7.8, 0)], [box(9, .4, 10.4), '#3a4047', mtx(top.x - 4, top.y + 4.4, 0)], [box(6, 3.6, 8.4), '#c6c2b8', mtx(top.x - 5, top.y + 2.4, 0)]);
  { const g = H.inrunPoint(98.6); conc.push([box(.16, .1, 3.2), '#d9b23a', mtx(g.x, g.y + .42, 0)]); }
  // 審判塔
  const jx = 88, jz = -27, jy = H.groundY(jx, jz);
  conc.push([box(9, 9, 5.4), '#b8b3a8', mtx(jx, jy + 3, jz)], [box(10, .35, 6.6), '#363c43', mtx(jx, jy + 7.8, jz)], [box(9.6, .2, 6), '#7c7f84', mtx(jx, jy + 4.4, jz)]);
  for (let i = 0; i < 6; i++) conc.push([box(.12, 2.3, .12), '#30353b', mtx(jx - 4.4 + i * 1.76, jy + 6.1, jz + 2.74)]);
  const glass = new THREE.MeshPhysicalMaterial({ color: '#16232d', roughness: .05, metalness: .6, clearcoat: 1 });
  for (const [w, h, d, x, y, z] of [[8.8, 2.2, .1, jx, jy + 6.1, jz + 2.7], [.1, 1.8, 7.4, top.x - 1.96, top.y + 2.8, 0]]) { const m = new THREE.Mesh(box(w, h, d), glass); m.position.set(x, y, z); scene.add(m); }

  // ---- 観客席 ----
  const seats = [];
  for (const s of [-1, 1]) for (let r = 0; r < 14; r++) { const z = s * (46 + r * .95), y = H.FLOOR + 1.6 + r * .52; conc.push([box(84, y - H.FLOOR + 3, .96), r % 2 ? '#8f9296' : '#989b9f', mtx(240, (y + H.FLOOR - 3) / 2, z)]); for (let x = 199; x < 281; x += .62) if (Math.abs((x - 199) % 20.5) > 1.2 && R() < .86) seats.push([x + (R() - .5) * .2, y, z + (R() - .5) * .2, -s * Math.PI / 2]); }
  for (let x = 60; x < 195; x += .8) for (const s of [-1, 1]) for (let k = 0; k < 2; k++) if (R() < .5) { const z = s * (H.pisteHalf(x) + 3 + k * .9 + R() * .5); if (z < 0 && Math.abs(x - jx) < 8) continue; seats.push([x + R(), H.groundY(x, z) - .05, z, -s * Math.PI / 2]); }
  const vmat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, ...o });
  for (const [l, o] of [[conc, { normalMap: snowN, normalScale: new THREE.Vector2(.1, .1) }], [steel, { roughness: .45, metalness: .35 }]]) { delete o.normalMap; delete o.normalScale; const m = new THREE.Mesh(merge(l), vmat(o)); m.castShadow = m.receiveShadow = true; scene.add(m); }
  // 観客（上着だけ個体色）
  const low = (r, c, m) => [loft(r, 7, 1), c, m];
  const coat = merge([low([[.72, .1, .15], [.8, .15, .21], [1.1, .15, .22], [1.36, .13, .22], [1.44, .07, .1]], '#fff'), low([[.7, .03, .03], [.76, .055, .055], [1.05, .06, .06], [1.36, .07, .07], [1.41, .02, .02]], '#eee', mtx(.05, .02, .25)), low([[.7, .03, .03], [.76, .055, .055], [1.05, .06, .06], [1.36, .07, .07], [1.41, .02, .02]], '#eee', mtx(.05, .02, -.25))]);
  const rest = merge([low([[0, .07, .06], [.4, .08, .07], [.8, .1, .09]], '#22262e', mtx(0, 0, .09)), low([[0, .07, .06], [.4, .08, .07], [.8, .1, .09]], '#22262e', mtx(0, 0, -.09)), low([[1.4, .05, .05], [1.47, .06, .055], [1.55, .095, .075], [1.64, .095, .078], [1.7, .03, .03]], '#c99a7d')]);
  const hat = merge([low([[1.6, .1, .085], [1.63, .112, .096], [1.7, .1, .088], [1.76, .05, .045], [1.78, .002, .002]], '#fff', mtx(-.012, 0, 0)), low([[1.38, .08, .08], [1.42, .1, .1], [1.47, .08, .08]], '#fff')]);
  const jumpy = m => { m.onBeforeCompile = s => { s.uniforms.uT = time; s.uniforms.uC = cheer; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT,uC;').replace('#include <begin_vertex>', `#include <begin_vertex>
    float ph=fract(sin(dot(instanceMatrix[3].xz,vec2(12.98,78.23)))*43758.5);transformed.y+=abs(sin(uT*(5.+ph*3.)+ph*6.28))*.22*uC*step(.25,ph);transformed.z+=sin(uT*(.7+ph)+ph*9.)*.02*position.y;`); }; return m; };
  const cols = ['#6e1c20', '#1a2c4c', '#8f8a7e', '#16181c', '#23392e', '#8a5a1c', '#1d2026', '#2f4456', '#6b7076', '#4a2a1e', '#101216', '#26344a', '#7a2a1c'];
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), cc = new THREE.Color();
  for (const [g, tint] of [[coat, 1], [rest, 0], [hat, 2]]) {
    const im = new THREE.InstancedMesh(g, jumpy(vmat({ roughness: .9 })), seats.length);
    seats.forEach(([x, y, z, ry], i) => { const k = .93 + ((i * 37) % 17) / 110; M.compose(P(x, y, z), Q.setFromEuler(new THREE.Euler(0, -ry + (((i * 13) % 11) / 11 - .5) * .7, 0)), P(k, k, k)); im.setMatrixAt(i, M); if (tint) im.setColorAt(i, cc.set(cols[(i * (tint * 7 + 3) + (i >> 3)) % cols.length])); });
    im.receiveShadow = true; im.castShadow = false; im.frustumCulled = false; scene.add(im);
  }
  // 看板（架空のスポンサー）
  const ads = [['白嶺乳業', '#0f4f9c', '#fff'], ['もちもち製菓', '#f3ede0', '#a3202a'], ['ふたり布団', '#a3202a', '#fff'], ['北鉄バス', '#f0c21c', '#17191d'], ['湯けむり旅館組合', '#1c4c3c', '#fff'], ['ミヤマ靴店', '#f5f5f5', '#17315c']].map(([t, b, f]) => new THREE.MeshStandardMaterial({ roughness: .55, map: textTex(1024, 192, (c, w, h) => { c.fillStyle = b; c.fillRect(0, 0, w, h); c.fillStyle = f; c.font = `800 116px ${JP}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(t, w / 2, h / 2 + 4, w - 80); }) }));
  for (const s of [-1, 1]) for (let i = 0; i < 14; i++) { const x = 199 + i * 6.2, m = new THREE.Mesh(box(6.1, 1.15, .12), ads[(i + (s > 0 ? 2 : 0)) % 6]); m.position.set(x, H.hillY(x) + .62, s * 41); m.castShadow = m.receiveShadow = true; if (s > 0) m.rotation.y = Math.PI; scene.add(m); }
  for (let i = 0; i < 7; i++) { const m = new THREE.Mesh(box(.12, 1.15, 6.1), ads[i % 6]); m.position.set(292, H.hillY(290) + .62, (i - 3) * 6.2); m.castShadow = true; scene.add(m); }
  // 旗
  const flags = []; for (let i = 0; i < 12; i++) { const x = 199 + i * 7.3, z = -60.5, y = H.FLOOR + 8; const r = beam(P(x, y - 6, z), P(x, y + 8, z), .06); scene.add(new THREE.Mesh(r[0].applyMatrix4(r[1]), new THREE.MeshStandardMaterial({ color: '#d0d3d6', metalness: .5, roughness: .4 }))); const g = new THREE.PlaneGeometry(3, 1.8, 14, 4); g.translate(1.5, 0, 0); const cA = ['#b3202a', '#1d4d8f', '#e7b928', '#1f6b4a'][i % 4]; const mt = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .8, map: textTex(96, 58, c => { c.fillStyle = '#f3f2ee'; c.fillRect(0, 0, 96, 58); c.fillStyle = cA; if (i % 3) c.fillRect(0, i % 3 === 1 ? 19 : 29, 96, i % 3 === 1 ? 20 : 29); else { c.beginPath(); c.arc(48, 29, 17, 0, 7); c.fill(); } }) });
    mt.onBeforeCompile = s => { s.uniforms.uT = time; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.z+=sin(position.x*2.6-uT*7.+${i}.)*.16*position.x*.5;`); };
    const m = new THREE.Mesh(g, mt); m.position.set(x, y + 7, z); scene.add(m); flags.push(m); }

  // ---- 針葉樹: 雪の載った枝カードを輪生させる ----
  const branch = textTex(256, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.lineCap = 'round';
    const twig = (x, y, a, l, d) => { const x2 = x + Math.cos(a) * l, y2 = y + Math.sin(a) * l; c.strokeStyle = '#3a2f25'; c.lineWidth = d ? 2 : 5; c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
      for (let i = 0; i < l / 1.7; i++) { const t = i / (l / 1.7), px = lerp(x, x2, t), py = lerp(y, y2, t); for (const s of [-1, 1]) { c.strokeStyle = `hsl(${128 + R() * 24},${24 + R() * 12}%,${15 + R() * 13}%)`; c.lineWidth = 2; const b = a + s * (.75 + R() * .3), k = 9 + R() * 5; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(b) * k, py + Math.sin(b) * k); c.stroke(); } }
      if (!d) for (let i = 1; i < 9; i++) for (const s of [-1, 1]) twig(lerp(x, x2, i / 10), lerp(y, y2, i / 10), a + s * .85, (1 - i / 12) * 88, 1); };
    twig(128, 252, -Math.PI / 2, 232, 0);
    c.globalCompositeOperation = 'source-atop'; for (let i = 0; i < 150; i++) { const x = R() * w, y = R() * h, r = 7 + R() * 17; const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(238,244,252,.95)'); g.addColorStop(.6, 'rgba(228,237,249,.6)'); g.addColorStop(1, 'rgba(228,237,249,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
  });
  const treeG = v => { const p = [], n = [], uv = [], id = []; const HT = 13;
    for (let r = 0; r < 24; r++) { const t = r / 23, y = lerp(1.4, HT - .7, Math.pow(t, .9)), len = lerp(3.1, .55, t) * (.9 + R() * .2), cnt = t > .8 ? 5 : 8;
      for (let i = 0; i < cnt; i++) { const a = (i + r * .43 + R() * .35 + v) / cnt * Math.PI * 2, L = len * (.82 + R() * .3), w = L * .5, dr = lerp(-.42, .25, t), dx = Math.cos(a), dz = Math.sin(a), b = p.length / 3;
        for (const [k, s] of [[0, -1], [0, 1], [.55, -1], [.55, 1], [1, -1], [1, 1]]) { p.push(dx * L * k - dz * s * w, y + dr * L * k * k - Math.abs(s) * w * .22, dz * L * k + dx * s * w); const nn = P(dx * .55, .8, dz * .55).normalize(); n.push(nn.x, nn.y, nn.z); uv.push(s * .5 + .5, k); }
        id.push(b, b + 2, b + 1, b + 1, b + 2, b + 3, b + 2, b + 4, b + 3, b + 3, b + 4, b + 5); } }
    for (let i = 0; i < 3; i++) { const a = i * 1.05, b = p.length / 3; for (const [k, s] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { p.push(Math.cos(a) * s * .5, HT - 1.5 + k * 1.7, Math.sin(a) * s * .5); n.push(0, 1, 0); uv.push(s * .5 + .5, k); } id.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(id); return g; };
  const leaf = new THREE.MeshStandardMaterial({ map: branch, alphaTest: .4, side: THREE.DoubleSide, roughness: .9 }), bark = new THREE.MeshStandardMaterial({ color: '#41342a', roughness: 1 });
  leaf.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'); };
  const spots = [[], []]; let guard = 0;
  while (spots[0].length + spots[1].length < 1500 && guard++ < 30000) { const x = lerp(-240, 460, R()), sg = R() < .5 ? -1 : 1, d = Math.pow(R(), 1.7) * 230, edge = x < 0 ? 11 : H.pisteHalf(x) + 9 + (x > 190 && x < 292 ? 22 : 0), z = sg * (edge + d);
    if (Math.abs(x - jx) < 11 && z < 0 && z > -38) continue; if (x < 0 && x > -115 && Math.abs(z) < 9) continue; if (vn((x + 300) / 800, (z + 300) / 800, 20, 5) < .3) continue; spots[R() < .5 ? 0 : 1].push([x, z]); }
  spots.forEach((sp, v) => { const g = treeG(v), tg = new THREE.CylinderGeometry(.03, .2, 12, 7).translate(0, 6, 0), a = new THREE.InstancedMesh(g, leaf, sp.length), b = new THREE.InstancedMesh(tg, bark, sp.length); sp.forEach(([x, z], i) => { const k = .65 + R() * .75; M.compose(P(x, H.groundY(x, z) - .4, z), Q.setFromEuler(new THREE.Euler((R() - .5) * .05, R() * 7, 0)), P(k * (.9 + R() * .25), k, k * (.9 + R() * .25))); a.setMatrixAt(i, M); b.setMatrixAt(i, M); const c = .8 + R() * .3; a.setColorAt(i, cc.setRGB(c, c, c)); }); a.castShadow = a.receiveShadow = true; a.frustumCulled = b.frustumCulled = false; scene.add(a, b); });

  // ---- 遠景の山 ----
  { const nA = 1100, nR = 120, p = [], c = [], id = []; const rn = (x, y) => { let a = 1, f = 1, s = 0, w = 1; for (let i = 0; i < 7; i++) { let n = 1 - Math.abs(vn(x * f / 64 + 8, y * f / 64 + 8, 64, i) * 2 - 1); n *= n * w; w = clamp(n * 1.8); s += n * a; a *= .5; f *= 2.03; } return s; };
    const hh = (r, a) => { const x = Math.cos(a) * r, z = Math.sin(a) * r, e = smooth(1000, 2600, r); return -150 + e * (rn(x / 900, z / 900) * 780 * (.75 + .3 * Math.sin(a * 3 + 1))) + smooth(700, 1100, r) * 40; };
    const rock = new THREE.Color('#4a505a'), sn = new THREE.Color('#eef3fa'), fo = new THREE.Color('#5c6b70');
    for (let i = 0; i <= nR; i++) for (let j = 0; j <= nA; j++) { const r = lerp(700, 4200, Math.pow(i / nR, 1.15)), a = j / nA * Math.PI * 2, y = hh(r, a), sl = Math.hypot(hh(r + 25, a) - y, hh(r, a + 25 / r) - y) / 25; p.push(200 + Math.cos(a) * r, y, Math.sin(a) * r); cc.copy(sn).lerp(rock, smooth(.62, 1.05, sl + (R() - .5) * .15)).lerp(fo, .75 * smooth(130, -20, y + (R() - .5) * 60)); c.push(cc.r, cc.g, cc.b); if (i && j) { const b = i * (nA + 1) + j, d = b - nA - 1; id.push(d - 1, d, b - 1, d, b, b - 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(id); g.computeVertexNormals(); scene.add(new THREE.Mesh(g, vmat({ roughness: .95, side: THREE.DoubleSide, envMapIntensity: .8 }))); }

  // ---- 雪煙 ----
  const NP = 900, pos = new Float32Array(NP * 3).fill(-9999), life = new Float32Array(NP), vel = [], al = new Float32Array(NP), sz = new Float32Array(NP); for (let i = 0; i < NP; i++) vel.push(P(0, 0, 0)); let head = 0;
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3)); pg.setAttribute('al', new THREE.BufferAttribute(al, 1)); pg.setAttribute('sz', new THREE.BufferAttribute(sz, 1));
  const pmM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { h: { value: 800 } }, vertexShader: 'attribute float al,sz;varying float a;uniform float h;void main(){a=al;vec4 m=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(220.,sz*h/-m.z);}', fragmentShader: 'varying float a;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(.93,.96,1.,a*pow(max(0.,1.-d),1.6));\n#include <colorspace_fragment>\n}' });
  const pts = new THREE.Points(pg, pmM); pts.frustumCulled = false; scene.add(pts);
  const spray = (x, y, z, vx, vy, vz, s, a) => { const i = head = (head + 1) % NP; pos.set([x, y, z], i * 3); vel[i].set(vx, vy, vz); life[i] = 1; sz[i] = s; al[i] = a; };

  return { sun, time, cheer, spray, setH: v => pmM.uniforms.h.value = v,
    update(dt, focus) {
      time.value += dt; u.time.value = time.value; sky.position.copy(focus);
      sun.target.position.copy(focus); sun.position.copy(focus).addScaledVector(SUN, 150);
      for (let i = 0; i < NP; i++) if (life[i] > 0) { life[i] -= dt * .9; const v = vel[i]; v.y -= 4 * dt; v.multiplyScalar(1 - 1.6 * dt); pos[i * 3] += v.x * dt; pos[i * 3 + 1] += v.y * dt; pos[i * 3 + 2] += v.z * dt; sz[i] += dt * .9; al[i] = Math.max(0, al[i] - dt * .45); if (life[i] <= 0) al[i] = 0; }
      for (const k in pg.attributes) pg.attributes[k].needsUpdate = true;
    } };
}
