// 選手2人と1組のスキー板。手足の位置を「ペア空間」で指定し、IK で関節を決める。
// ペア空間: +x 進行方向 / +y 上 / +z 右。原点は板の中央の上面。
import * as THREE from 'three';
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const D = Math.PI / 180, Y = V(0, 1, 0);

// ---- 断面をつないで滑らかな体を作る ----
// rings: [y, 前後半径, 左右半径, 前後ずれ]
export function loft(rings, seg = 20, sub = 4, colorFn, uv = false) {
  const pts = [], cr = (a, b, c, d, t) => .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  for (let i = 0; i < rings.length - 1; i++) {
    const R = j => rings[Math.max(0, Math.min(rings.length - 1, j))];
    for (let k = 0; k < sub; k++) pts.push([0, 1, 2, 3].map(c => cr(R(i - 1)[c] || 0, R(i)[c] || 0, R(i + 1)[c] || 0, R(i + 2)[c] || 0, k / sub)));
  }
  pts.push([0, 1, 2, 3].map(c => rings.at(-1)[c] || 0));
  const pos = [], col = [], uvs = [], idx = [], n = seg + 1, tmp = new THREE.Color();
  pts.forEach((p, i) => {
    for (let j = 0; j <= seg; j++) {
      const a = j / seg * Math.PI * 2 - Math.PI;              // 継ぎ目は背中側
      pos.push(p[3] + Math.cos(a) * Math.max(p[1], .0005), p[0], Math.sin(a) * Math.max(p[2], .0005));
      uvs.push(uv ? 1 - j / seg : j / seg * 2, uv ? i / (pts.length - 1) : p[0] * 4);
      if (colorFn) { tmp.set(colorFn(i / (pts.length - 1), a, p[0])); col.push(tmp.r, tmp.g, tmp.b); }
      if (i && j) { const b = i * n + j; idx.push(b, b - n, b - 1, b - 1, b - n, b - n - 1); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  if (colorFn) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const N = g.attributes.normal;                              // 継ぎ目の法線をそろえる
  for (let i = 0; i < pts.length; i++) { const a = i * n, b = a + seg, v = V(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
  return g;
}

function fabricNormal() {                                     // 布のしわ + 織り目
  const S = 256, h = new Float32Array(S * S), c = document.createElement('canvas'); c.width = c.height = S;
  const w = 2 * Math.PI / S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const warp = Math.sin(x * w * 2 + Math.sin(y * w * 3) * 1.3);
    h[y * S + x] = 2.4 * Math.pow(.5 + .5 * Math.sin(y * w * 5 + warp * 1.5 + Math.sin(x * w * 3) * .8), 3) + 1.0 * Math.sin(y * w * 11 + x * w * 4 + warp) * .5 + .12 * ((x + y) & 2 ? 1 : 0);
  }
  const ctx = c.getContext('2d'), im = ctx.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = h[y * S + (x + 1) % S] - h[y * S + (x + S - 1) % S], dy = h[((y + 1) % S) * S + x] - h[((y + S - 1) % S) * S + x], i = (y * S + x) * 4;
    const l = Math.hypot(dx, dy, .7); im.data[i] = 127 - dx / l * 127; im.data[i + 1] = 127 + dy / l * 127; im.data[i + 2] = .7 / l * 127 + 128; im.data[i + 3] = 255;
  }
  ctx.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
let FAB;

function bibTexture(num, color) {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 512;
  const x = c.getContext('2d'); x.fillStyle = '#f4f4f1'; x.fillRect(0, 0, 2048, 512);
  x.fillStyle = color; x.fillRect(0, 0, 2048, 70); x.fillRect(0, 452, 2048, 60);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (const cx of [1024, 0, 2048]) {
    x.fillStyle = '#16181c'; x.font = '900 270px "Arial Narrow",Arial,sans-serif'; x.fillText(num, cx, 275);
    x.fillStyle = '#fff'; x.font = '700 44px "Yu Gothic UI","Hiragino Sans",sans-serif'; x.fillText('白嶺スキー場', cx, 36);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

const L = { thigh: .44, shin: .44, arm: .29, fore: .28 };
export class Person {
  constructor(o) {
    FAB ||= fabricNormal();
    this.g = new THREE.Group();
    const suit = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: .62, normalMap: FAB, normalScale: new THREE.Vector2(.42, .42), sheen: .5, sheenRoughness: .5, sheenColor: new THREE.Color('#aab4c4') });
    const M = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; this.g.add(m); return m; };
    const std = (color, roughness = .6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const { main, dark, light } = o;
    const side = (t, a) => Math.abs(Math.abs(a) - Math.PI / 2) < .5 ? dark : main;
    this.pelvis = M(loft([[-.115, .02, .03], [-.09, .075, .12], [0, .112, .168, -.012], [.09, .104, .155, -.005], [.17, .096, .143], [.2, .06, .1]], 28, 4, side), suit);
    this.torso = M(loft([[.0, .08, .12], [.06, .098, .146], [.16, .1, .145], [.28, .118, .168, .006], [.38, .115, .182, .002], [.44, .09, .17, -.008], [.485, .068, .1, -.006], [.53, .06, .064], [.58, .056, .06, .008]], 28, 4, (t, a, y) => y > .5 ? dark : y > .4 ? light : side(t, a)), suit);
    const bib = new THREE.MeshStandardMaterial({ map: bibTexture(o.num, main), roughness: .75, normalMap: FAB, normalScale: new THREE.Vector2(.25, .25), side: THREE.DoubleSide });
    this.bib = M(loft([[.13, .108, .153], [.2, .11, .157, .002], [.28, .126, .176, .006], [.38, .123, .19, .002], [.415, .112, .188, -.002]], 32, 4, null, true), bib);
    const limb = (r, colFn) => [0, 1].map(() => M(loft(r, 18, 4, colFn), suit));
    this.thigh = limb([[-.085, .015, .015], [-.06, .062, .06], [0, .092, .086], [.1, .092, .086, .004], [.25, .076, .072, .006], [.4, .061, .058], [.46, .056, .054], [.495, .012, .012]], (t, a) => Math.abs(Math.abs(a) - Math.PI / 2) < .45 ? dark : main);
    this.shin = limb([[-.055, .012, .012], [-.03, .05, .05], [0, .06, .057], [.1, .064, .06, -.012], [.2, .057, .053, -.01], [.33, .054, .05], [.4, .055, .051], [.42, .03, .03]], (t, a, y) => y > .33 ? dark : y < .06 ? dark : main);
    this.arm = limb([[-.062, .012, .012], [-.04, .05, .05], [0, .064, .06], [.08, .057, .053], [.2, .047, .045], [.29, .044, .042], [.33, .012, .012]], (t, a, y) => y < .1 ? light : main);
    this.fore = limb([[-.045, .012, .012], [-.025, .038, .037], [.02, .046, .043], [.1, .044, .04], [.2, .036, .033], [.27, .034, .031], [.285, .01, .01]], (t, a, y) => y > .2 ? dark : main);
    // 手袋
    const glove = std('#1b1d22', .7), hand = loft([[-.03, .03, .028], [0, .036, .03], [.045, .043, .024], [.08, .04, .021], [.115, .03, .017], [.135, .006, .005]], 14, 3), thumb = loft([[0, .006, .006], [.01, .014, .013], [.045, .012, .011], [.06, .003, .003]], 8, 3);
    thumb.rotateZ(-.7); thumb.translate(.025, .02, 0);
    this.hand = [0, 1].map(() => { const h = M(hand, glove); const t = new THREE.Mesh(thumb, glove); t.castShadow = true; h.add(t); return h; });
    // ブーツ
    const bootM = std(o.boot || '#e9e9e6', .42), soleM = std('#17181b', .8);
    const cuff = loft([[-.02, .06, .045], [.03, .068, .052], [.1, .066, .056], [.19, .068, .058, -.004], [.2, .05, .045]], 16, 3);
    const shoe = loft([[-.1, .006, .01], [-.092, .035, .034], [-.04, .046, .044], [.05, .043, .046], [.13, .034, .046, -.004], [.18, .024, .036, -.01], [.2, .004, .006, -.014]], 16, 3);
    shoe.rotateZ(-Math.PI / 2); shoe.translate(0, -.035, 0);
    const sole = new THREE.BoxGeometry(.29, .025, .085); sole.translate(.04, -.075, 0);
    this.boot = [0, 1].map(() => { const g = new THREE.Group(), up = g.userData.up = new THREE.Group(); this.g.add(up); for (const [a, b, p] of [[cuff, bootM, up], [shoe, bootM, g], [sole, soleM, g]]) { const m = new THREE.Mesh(a, b); m.castShadow = m.receiveShadow = true; p.add(m); } for (const y of [.03, .1, .16]) { const s = new THREE.Mesh(new THREE.BoxGeometry(.03, .016, .11), soleM); s.position.set(.055, y, 0); up.add(s); } this.g.add(g); return g; });
    // 頭
    const head = this.head = new THREE.Group(); this.g.add(head);
    const add = (geo, mat, p = [0, 0, 0], s = [1, 1, 1]) => { const m = new THREE.Mesh(geo, mat); m.position.set(...p); m.scale.set(...s); m.castShadow = true; m.receiveShadow = true; head.add(m); return m; };
    const skin = new THREE.MeshPhysicalMaterial({ color: o.skin, roughness: .55, sheen: .3, sheenColor: new THREE.Color('#ff9a7a') });
    add(loft([[-.125, .02, .02, .035], [-.115, .05, .042, .03], [-.08, .078, .06, .014], [-.03, .092, .071, .002], [.03, .096, .074], [.08, .08, .066], [.1, .02, .02]], 24, 4), skin);
    add(loft([[-.035, .003, .003, .012], [-.026, .016, .016, .008], [0, .012, .01], [.03, .004, .005, -.006]], 12, 3), skin, [.09, -.03, 0]);
    for (const [y, r] of [[-.071, .0045], [-.079, .0055]]) add(new THREE.CapsuleGeometry(r, .03, 4, 8).rotateX(Math.PI / 2), std('#9c5148', .5), [.085, y, 0]);
    const shell = new THREE.MeshPhysicalMaterial({ color: o.helmet, roughness: .28, clearcoat: 1, clearcoatRoughness: .08, side: THREE.DoubleSide });
    const hg = new THREE.SphereGeometry(.125, 40, 28); { const p = hg.attributes.position; for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const f = x > 0 ? Math.min(1, x / .06) : 0; const low = f > 0 ? .028 : -.075; if (y < THREE.MathUtils.lerp(-.075, low, f)) { y = THREE.MathUtils.lerp(-.075, low, f); const k = Math.min(1, .118 / (Math.hypot(x, z) + 1e-5)); if (Math.hypot(x, z) < .09) { const q = .09 / (Math.hypot(x, z) + 1e-5); x *= q; z *= q; } else { x *= k; z *= k; } } p.setXYZ(i, x * 1.06 - .008, y * 1.02 + .02, z * .9); } hg.computeVertexNormals(); }
    add(hg, shell);
    const stripe = std(light, .35); add(new THREE.TorusGeometry(.127, .012, 8, 40, 2.5).rotateZ(.35), stripe, [-.008, .02, 0], [1.03, 1.01, .8]);
    const band = (r, h, a, mat, sx = 1) => add(new THREE.CylinderGeometry(r, r, h, 40, 1, true, Math.PI / 2 - a, 2 * a), mat, [.004, .002, 0], [sx, 1, .84]);
    band(.119, .034, Math.PI, new THREE.MeshStandardMaterial({ color: '#15171b', roughness: .8, side: THREE.DoubleSide }), 1.05);
    const lens = new THREE.SphereGeometry(.112, 32, 14, Math.PI - 1.05, 2.1, 1.2, .74);
    add(lens, new THREE.MeshPhysicalMaterial({ color: o.lens, metalness: .95, roughness: .06, clearcoat: 1, iridescence: .8, side: THREE.DoubleSide }), [.018, -.002, 0], [1.02, .95, .88]);
    add(new THREE.SphereGeometry(.112, 32, 14, Math.PI - 1.15, 2.3, 1.14, .86), std('#101216', .5), [.012, -.002, 0], [1.02, .95, .885]);
    this.t = {};
  }
  // s: 解決済みポーズ（ベクトル/クォータニオン）
  apply(s) {
    const { p, q, qt, qh } = s;
    this.pelvis.position.copy(p); this.pelvis.quaternion.copy(q);
    this.torso.position.copy(p); this.torso.quaternion.copy(qt); this.bib.position.copy(p); this.bib.quaternion.copy(qt);
    const neck = V(0, .53, 0).applyQuaternion(qt).add(p);
    this.head.position.copy(V(.018, .128, 0).applyQuaternion(qh).add(neck)); this.head.quaternion.copy(qh);
    const fwd = V(1, 0, 0).applyQuaternion(q);
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1;
      const hip = V(0, -.02, sg * .088).applyQuaternion(q).add(p);
      const sh = V(-.005, .425, sg * .178).applyQuaternion(qt).add(p);
      const kPole = fwd.clone().multiplyScalar(1).add(V(0, .12, sg * .1).applyQuaternion(q));
      const ePole = V(-.7, -.45, sg * .55).applyQuaternion(qt);
      const knee = V(), foot = s.f[i].clone(), elb = V(), hand = s.h[i].clone();
      ik(hip, foot, L.thigh, L.shin, kPole, knee); ik(sh, hand, L.arm, L.fore, ePole, elb);
      bone(this.thigh[i], hip, knee, kPole); bone(this.shin[i], knee, foot, kPole);
      bone(this.arm[i], sh, elb, ePole); bone(this.fore[i], elb, hand, ePole);
      this.hand[i].position.copy(hand); this.hand[i].quaternion.copy(this.fore[i].quaternion);
      // ブーツ: 板の上では水平、空中ではすねに直角
      const b = this.boot[i]; b.position.copy(foot);
      const up = knee.clone().sub(foot).normalize(), fr = kPole.clone(), onSki = foot.y > 0 ? 1 - THREE.MathUtils.smoothstep(foot.y, .13, .3) : 0;
      const kneel = s.kneel || 0;
      fr.addScaledVector(up, -fr.dot(up)).normalize();
      b.userData.up.position.copy(foot); const air = basis(up, fr); b.userData.up.quaternion.copy(air); const flat = basis(Y, V(fwd.x, 0, fwd.z).normalize());
      b.quaternion.copy(air.slerp(flat, onSki * (1 - kneel)));
    }
  }
}
function ik(a, t, l1, l2, pole, out) {
  const d = t.clone().sub(a); let len = d.length(); const max = l1 + l2 - .003; d.normalize();
  if (len > max) { len = max; t.copy(a).addScaledVector(d, len); }
  len = Math.max(len, .12);
  const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const p = pole.clone().addScaledVector(d, -pole.dot(d)); if (p.lengthSq() < 1e-5) p.set(0, 1, .1).addScaledVector(d, -d.y);
  out.copy(a).addScaledVector(d, x).addScaledVector(p.normalize(), h);
}
const mt = new THREE.Matrix4();
function basis(y, x) { const z = V().crossVectors(x, y).normalize(), x2 = V().crossVectors(y, z); return new THREE.Quaternion().setFromRotationMatrix(mt.makeBasis(x2, y, z)); }
function bone(m, a, b, pole) {
  const y = b.clone().sub(a).normalize(), x = pole.clone().addScaledVector(y, -pole.dot(y));
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0); m.position.copy(a); m.quaternion.copy(basis(y, x.normalize()));
}

// ---- ポーズ定義 ----
// p 腰, r [向き, 前傾, 横傾], b 腰から上の追加前傾, n うなずき, h 左右の手, f 左右の足。't' 付きは胴体基準
const rz = a => new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -a * D);
function solve(o) {
  const [yaw = 0, pitch = 0, roll = 0] = o.r || [];
  const q = new THREE.Quaternion().setFromAxisAngle(Y, yaw * D).multiply(rz(pitch)).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), roll * D));
  const qt = q.clone().multiply(rz(o.b || 0)), qh = qt.clone().multiply(rz(o.n || 0)), p = V(...o.p);
  const at = a => a[3] === 't' ? V(a[0], a[1], a[2]).applyQuaternion(qt).add(p) : V(a[0], a[1], a[2]);
  return { p, q, qt, qh, h: o.h.map(at), f: o.f.map(at), kneel: o.kneel || 0 };
}
const feet = (x, z = .11, y = .09) => [[x, y, -z], [x, y, z]];
const mir = (x, y, z) => [[x, y, -z], [x, y, z]], T = (x, y, z) => [[x, y, -z, 't'], [x, y, z, 't']];
const two = (f, a = .55, b = -.55) => ({ A: f(a), B: f(b) });
const RAW = {
  crouch: two(x => ({ p: [x - .2, .5, 0], r: [0, 45], b: 27, n: -50, h: T(-.14, -.09, .22), f: feet(x) })),
  stand: two(x => ({ p: [x - .03, .93, 0], r: [0, 4], h: T(.05, -.1, .27), f: feet(x) })),
  fly: two(x => ({ p: [x + .56, .72, 0], r: [0, 52], b: 14, n: -44, h: T(-.09, -.1, .27), f: feet(x) })),
  telemark: { A: { p: [.5, .74, 0], r: [0, 8], n: -5, h: T(.03, .5, .74), f: [[.78, .09, -.11], [.2, .11, .11]] }, B: { p: [-.62, .74, 0], r: [0, 8], n: -5, h: T(.03, .5, .74), f: [[-.34, .09, -.11], [-.92, .11, .11]] } },
  glide: two(x => ({ p: [x - .12, .72, 0], r: [0, 22], b: 8, n: -20, h: T(.2, .12, .42), f: feet(x) })),
  tumble: { A: { p: [.5, .5, -.3], r: [40, 100, 30], n: -20, h: [[1.1, .9, -.6], [.7, 1, .5]], f: [[-.1, .9, -.6], [-.2, .3, .3]] }, B: { p: [-.5, .7, .3], r: [-60, -70, 50], n: 20, h: [[-1, .2, .7], [-.4, 1.2, .6]], f: [[.1, 1.2, .1], [.2, .3, .6]] } },
  sorry: two(x => ({ p: [x + .05, .92, 0], r: [0, 42], b: 14, n: 15, h: T(.06, -.06, .16), f: feet(x) })),
  cheer: { A: { p: [.52, .93, 0], r: [70, 0], n: -12, h: T(.05, .97, .3), f: feet(.52) }, B: { p: [-.52, .93, 0], r: [-250 + 360, 0], n: -12, h: T(.05, .97, .3), f: feet(-.52) } },
  // --- ペア技 ---
  renketsu: { A: { p: [.36, .92, 0], r: [0, 3], h: T(.42, .17, .2), f: feet(.36) }, B: { p: [-.17, .92, 0], r: [0, 3], h: mir(.31, 1.36, .17), f: feet(-.17) } },
  meishi: { A: { p: [.72, .9, 0], r: [180, 30], b: 18, n: -4, h: [[.11, .93, .045], [.11, .93, -.045]], f: [[.64, .09, .11], [.64, .09, -.11]] }, B: { p: [-.72, .9, 0], r: [0, 34], b: 20, n: -2, h: mir(-.1, .9, .045), f: feet(-.64) } },
  ougi: { A: { p: [.22, .82, -.44], r: [0, 0, -36], n: 0, h: [[.1, .98, -.85, 't'], [.0, 1.16, -.03]], f: [[.22, .09, -.13], [.22, .09, .03]] }, B: { p: [-.22, .82, .44], r: [0, 0, 36], h: [[-.0, 1.16, .03], [.1, .98, .85, 't']], f: [[-.22, .09, -.03], [-.22, .09, .13]] } },
  yotsude: { A: { p: [.2, .8, 0], r: [0, 0], n: 0, h: T(.1, .86, .5), f: feet(.26) }, B: { p: [-.06, .93, 0], r: [0, 0], h: T(.02, .24, .71), f: feet(-.08) } },
  hiza: { A: { p: [.62, .3, 0], r: [180, 4], b: 8, n: 32, h: [[.28, .45, .06], [.12, .4, -.1]], f: [[.72, .13, .1], [.72, .13, -.1]], kneel: 1 }, B: { p: [-.5, .19, 0], r: [180, -86], b: 8, n: 16, h: T(.15, .14, .05), f: [[-1.32, .13, .09], [-1.34, .15, -.05]], kneel: 1 } },
  matsuri: { A: { p: [0, .92, 0], r: [0, 0], h: mir(.24, 1.2, .16), f: feet(.02) }, B: { p: [-.09, 1.56, 0], r: [0, 4], n: -4, h: T(.08, .74, .58), f: mir(.2, 1.12, .15) } },
  sakasa: { A: { p: [0, .92, 0], r: [0, 0], n: -14, h: mir(.03, 1.88, .19), f: feet(.02) }, B: { p: [.03, 2.88, 0], r: [0, 180], n: -18, h: mir(.03, 1.93, .19), f: [[.58, 3.42, -.1], [-.52, 3.46, .1]] } },
  suihei: { A: { p: [0, .92, 0], r: [0, 0], n: -8, h: mir(.04, 1.87, .15), f: feet(.02) }, B: { p: [-.12, 2.01, 0], r: [0, 86], n: -62, h: T(.02, .46, .74), f: [[-.98, 2.04, -.24], [-.98, 2.04, .24]] } },
  sabaku: { A: { p: [-.3, .6, 0], r: [0, -14], n: 5, h: mir(.18, 1.02, .16), f: feet(.1) }, B: { p: [.36, 1.45, 0], r: [0, 34], n: -30, h: T(.0, .5, .74), f: mir(.1, .7, .13) } },
  wasure: { A: { p: [.3, .92, 0], r: [180, 12], b: 10, n: 38, h: [[-.1, .72, .3, 't'], [.12, .55, -.2, 't']].map((h, i) => i ? [.22, .55, .24, 't'] : [.05, .1, -.3, 't']), f: [[.3, .09, .11], [.3, .09, -.11]] }, B: { p: [-.28, -1.02, 0], r: [0, -6], n: -40, h: [[-.2, -.05, -.19], [-.2, -.05, .19]], f: [[-.5, -1.8, -.1], [-.2, -1.86, .1]] } },
};
export const POSES = Object.fromEntries(Object.entries(RAW).map(([k, v]) => [k, { A: solve(v.A), B: solve(v.B) }]));

const clone = s => ({ p: s.p.clone(), q: s.q.clone(), qt: s.qt.clone(), qh: s.qh.clone(), h: s.h.map(v => v.clone()), f: s.f.map(v => v.clone()), kneel: s.kneel });
function approach(c, t, k) { c.p.lerp(t.p, k); c.q.slerp(t.q, k); c.qt.slerp(t.qt, k); c.qh.slerp(t.qh, k); for (let i = 0; i < 2; i++) { c.h[i].lerp(t.h[i], k); c.f[i].lerp(t.f[i], k); } c.kneel += (t.kneel - c.kneel) * k; }

function skiGeometry(len, w) {
  const n = 60, pos = [], uv = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, x = -len * .47 + t * len, e = (1 - t) * len, tip = Math.max(0, x - len * .39) / (len * .14);
    const y = .16 * tip * tip, hw = w / 2 * Math.min(1, Math.sqrt(Math.max(.02, e / .13))) * (i === 0 ? .9 : 1), th = .016 - .008 * tip;
    for (const [z, yy, v] of [[-hw, y, 0], [hw, y, 1], [hw, y - th, 1], [-hw, y - th, 0]]) { pos.push(x, yy, z); uv.push(t, 1 - v); }
    if (i) for (let k = 0; k < 4; k++) { const a = (i - 1) * 4 + k, b = (i - 1) * 4 + (k + 1) % 4; idx.push(a, b, a + 4, b, b + 4, a + 4); }
  }
  idx.push(0, 3, 2, 0, 2, 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const f = g.toNonIndexed(); f.computeVertexNormals(); return f;
}
function skiTexture() {
  const c = document.createElement('canvas'); c.width = 2048; c.height = 96; const x = c.getContext('2d');
  x.fillStyle = '#d8231f'; x.fillRect(0, 0, 2048, 96); x.fillStyle = '#f6f4ee'; x.fillRect(560, 0, 900, 96);
  x.fillStyle = '#17191d'; x.fillRect(1460, 0, 26, 96); x.fillRect(534, 0, 26, 96);
  x.font = '900 72px Arial'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.fillText('FUTARI  330', 1540, 50); x.fillText('TANDEM', 90, 50);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export class Pair {
  constructor() {
    this.root = new THREE.Group(); this.body = new THREE.Group(); this.root.add(this.body);
    this.a = new Person({ num: '1', main: '#c81f2b', dark: '#1a1c24', light: '#f1efe9', helmet: '#f3f2ee', lens: '#e08a2c', skin: '#d9a184' });
    this.b = new Person({ num: '2', main: '#1f4fa8', dark: '#12182a', light: '#f1efe9', helmet: '#1b3f8c', lens: '#4aa0d8', skin: '#c98d6c' });
    this.body.add(this.a.g, this.b.g);
    const mat = new THREE.MeshPhysicalMaterial({ map: skiTexture(), roughness: .45, clearcoat: .35, clearcoatRoughness: .25, envMapIntensity: .6, side: THREE.DoubleSide }), sg = skiGeometry(3.3, .115);
    this.skis = [-.11, .11].map(z => { const m = new THREE.Mesh(sg, mat); m.position.set(.05, .008, z); m.castShadow = m.receiveShadow = true; this.root.add(m); return m; });
    const cardC = document.createElement('canvas'); cardC.width = 182; cardC.height = 110; const cx = cardC.getContext('2d'); cx.fillStyle = '#fff'; cx.fillRect(0, 0, 182, 110); cx.fillStyle = '#222'; cx.font = '700 26px serif'; cx.fillText('後ろの者', 38, 62); cx.fillRect(20, 84, 140, 3);
    const ct = new THREE.CanvasTexture(cardC); ct.colorSpace = THREE.SRGBColorSpace;
    this.card = new THREE.Mesh(new THREE.BoxGeometry(.11, .003, .075), new THREE.MeshStandardMaterial({ map: ct, roughness: .7 })); this.card.position.set(0, .95, 0); this.card.rotation.y = Math.PI / 2; this.card.visible = false; this.body.add(this.card);
    this.cur = { A: clone(POSES.crouch.A), B: clone(POSES.crouch.B) }; this.name = 'crouch'; this.speed = 8; this.time = 0;
  }
  set(name, speed = 8) { this.name = name; this.speed = speed; }
  snap(name) { this.name = name; this.cur = { A: clone(POSES[name].A), B: clone(POSES[name].B) }; }
  update(dt, wind = 0) {
    this.time += dt;
    const k = 1 - Math.exp(-this.speed * dt), t = this.time;
    for (const [key, person, ph] of [['A', this.a, 0], ['B', this.b, 1.9]]) {
      approach(this.cur[key], POSES[this.name][key], k);
      const s = clone(this.cur[key]);                         // 風による細かい揺れ
      if (wind) { for (let i = 0; i < 2; i++) { s.h[i].y += Math.sin(t * 23 + ph + i * 2) * .006 * wind; s.h[i].z += Math.sin(t * 17 + ph + i) * .006 * wind; } if (this.name === 'cheer') for (const h of s.h) h.y += Math.sin(t * 9 + ph) * .05; }
      person.apply(s);
    }
    this.card.visible = this.name === 'meishi' && this.cur.A.p.distanceTo(POSES.meishi.A.p) < .12;
  }
}
