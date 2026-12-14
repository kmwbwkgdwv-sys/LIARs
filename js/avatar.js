import { tailor, groom } from './tailoring.js';
// キャラクター: 彫刻した頭部、眼球とまぶた、髪・ひげ・眉、仕立ての服、5本指の手、IK（腕の自動姿勢）
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three';
import { clamp, Ease } from './util.js';
import { Tex } from './textures.js';
import { Models } from './models.js';
import { HEADS, sculptGeometry, facePoint } from './face.js';

export const CHARS = [
  { name: 'ヴィクター', skin: '#c9a08a', lip: '#a05a58', lipAmt: 0.3, hair: '#24170e', brow: '#1e130a', iris: '#5a3a1e', stubble: 0.7, mustache: true, recede: 0.7,
    jacket: { kind: 'suit', color: '#222c37', alt: '#888079' }, vz: { kind: 'tie', shirt: '#ece6da', tie: '#5a1018' }, pants: '#24262a', shoes: '#140d08',
    hat: 'fedora', hatCol: '#3c3d41', band: '#121212' },
  { name: 'ローザ', skin: '#e3bfab', lip: '#b0182a', lipAmt: 0.85, hair: '#802612', brow: '#331006', iris: '#3e6a40', stubble: 0, blush: 0.9, eyeShadow: 0.45, lashes: true, longHair: true, browThick: 0.75,
    jacket: { kind: 'velvet', color: '#6a1018' }, vz: { kind: 'skin' }, pants: '#1e1416', shoes: '#2a0a0e',
    hat: 'wide', hatCol: '#671322', band: '#c9a14a' },
  { name: 'ハンク', skin: '#a8806a', lip: '#8a4a40', lipAmt: 0.25, hair: '#2b1b0d', brow: '#1f1309', iris: '#3a5a8a', stubble: 1, beard: true, mustache: true, browThick: 1.3,
    jacket: { kind: 'suit', color: '#41412a' }, vz: { kind: 'plaid', shirt: '#7a1a1a', tie: '#1a1a1a' }, pants: '#2b2a22', shoes: '#22160c',
    hat: 'beanie', hatCol: '#6a5a34', band: '#4a3c22' },
  { name: 'ミロ', skin: '#e6cbb8', lip: '#9a6060', lipAmt: 0.25, hair: '#c3bbae', brow: '#696254', iris: '#6a7480', stubble: 0.25, mustache: true, gray: true, recede: 1.0,
    jacket: { kind: 'velvet', color: '#3b2858' }, vz: { kind: 'bow', shirt: '#efe9df', tie: '#5a1426' }, sleeves: '#d4cec2', pants: '#1a1a24', shoes: '#0e0e10',
    hat: 'top', hatCol: '#121214', band: '#5a1426', monocle: true, lidOpen: 0.75 },
];

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
export { V3 };
const DOWN = V3(0, -1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

// 手の向きのプリセット（胴体座標）。palm=手のひらの向き、aim=指の向き（手首を曲げる）
const POSE = {
  rest: { palm: [0, -1, 0.15], curl: 0.3 },
  cards: { palm: 'in', curl: 0.55 },
  lap: { palm: [0, -1, 0], curl: 0.35 },
  throat: { palm: [0, 0, -1], curl: 0.5 },
  face: { palm: [0, 0, -1], curl: 0.35 },
  slam: { palm: [0, -1, 0], curl: 0.92 },
  gunTable: { palm: [0, -1, 0.1], curl: 0.35 },
  temple: { palm: [0, 0, -1], aim: [1, 0.02, 0.12], curl: 0.82, index: 0.45 },
  chest: { palm: [1, 0.15, 0], aim: [0.3, -0.12, 1], curl: 0.82, index: 0.45 },
  cyl: { palm: [-1, 0.25, 0], curl: 0.3 },
  vialTable: { palm: 'in', curl: 0.5 },
  mouth: { palm: [0, 0, -1], aim: [1, 0.35, 0.25], curl: 0.78 },
  raise: { palm: [0, -0.4, 1], curl: 0.85 },
  cupTable: { palm: [0, -1, 0], curl: 0.5 },
  table: { palm: [0, -1, 0], curl: 0.12 },
};

// 輪郭光（リムライト）: どの席から見ても、人物の縁（特に上側）がほんのり青白く光って暗い背景から浮かび上がる
export const RIM = { color: { value: new THREE.Color(0x66b8ea) }, strength: { value: 0.26 } };
function addRim(m) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimColor = RIM.color; sh.uniforms.rimStrength = RIM.strength;
    sh.fragmentShader = 'uniform vec3 rimColor; uniform float rimStrength;\n' + sh.fragmentShader.replace('#include <opaque_fragment>', `{
      vec3 rimN = normalize(normal); vec3 rimV = normalize(vViewPosition);
      float rimF = pow(1.0 - clamp(dot(rimN, rimV), 0.0, 1.0), 3.0);
      float rimUp = clamp(dot(rimN, normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz)) * 0.5 + 0.6, 0.0, 1.0);
      outgoingLight += rimColor * rimStrength * rimF * rimUp * (0.3 + 0.7 * diffuseColor.rgb);
    }
    #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rim1';
}
const matCache = {};
function charMats(ci) {
  if (matCache[ci]) return matCache[ci];
  const C = CHARS[ci];
  const sk = Tex.skin(ci, C), bs = Tex.bodySkin(ci, C);
  const face = new THREE.MeshPhysicalMaterial({ map: Tex.tex(sk.map), normalMap: Tex.tex(sk.normal, null, false), normalScale: new THREE.Vector2(0.24, 0.24), roughness: 0.64, sheen: 0.22, sheenColor: new THREE.Color('#ffb4a0'), sheenRoughness: 0.6, clearcoat: 0.06, clearcoatRoughness: 0.6, envMapIntensity: 0.35 });
  const body = new THREE.MeshPhysicalMaterial({ map: Tex.tex(bs.map, [2, 2]), normalMap: Tex.tex(bs.normal, [2, 2], false), normalScale: new THREE.Vector2(0.35, 0.35), roughness: 0.55, sheen: 0.22, sheenColor: new THREE.Color('#ffb4a0'), sheenRoughness: 0.6, envMapIntensity: 0.35 });
  const fab = (kind, col, alt, rep = [3, 3], o = {}) => { const f = Tex.fabric(kind, col, alt); return new THREE.MeshPhysicalMaterial(Object.assign({ map: Tex.tex(f.map, rep), normalMap: Tex.tex(f.normal, rep, false), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 0.82, sheen: kind === 'velvet' ? 0.6 : 0.25, sheenColor: new THREE.Color(col).lerp(new THREE.Color('#ffffff'), 0.15), sheenRoughness: 0.55, envMapIntensity: 0.25 }, o)); };
  const jacket = fab(C.jacket.kind, C.jacket.color, C.jacket.alt, [3, 3]);
  const sleeve = C.sleeves ? fab('shirt', C.sleeves, null, [4, 4]) : jacket;
  const shirt = fab('shirt', '#d6d0c4', null, [4, 4]);
  const pants = fab('suit', C.pants, null, [3, 3]);
  const shoe = new THREE.MeshPhysicalMaterial({ color: C.shoes, roughness: 0.32, clearcoat: 0.6, envMapIntensity: 0.6 });
  const hatF = fab(C.hat === 'beanie' ? 'knit' : 'felt', C.hatCol, null, C.hat === 'beanie' ? [6, 3] : [2, 2]);
  hatF.side=THREE.DoubleSide;
  const band = fab('shirt', C.band, null, [4, 1]);
  if (ci===1) { band.metalness=.52;band.roughness=.36; }
  const eye = new THREE.MeshPhysicalMaterial({ map: Tex.tex(Tex.eye(C.iris)), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.1 });
  const hairM = (canvas) => new THREE.MeshStandardMaterial({ map: Tex.tex(canvas), alphaTest: 0.4, roughness: 0.55, envMapIntensity: 0.3, side: THREE.FrontSide });
  const scalp = hairM(Tex.hairMask(ci, C, 'scalp'));
  const beard = C.beard ? hairM(Tex.hairMask(ci, C, 'beard')) : null;
  let vz = null;
  if (C.vz.kind === 'skin') vz = new THREE.MeshPhysicalMaterial({ map: Tex.tex(Tex.vzone('skin', C.skin)), alphaTest: 0.5, roughness: 0.55, sheen: 0.4, sheenColor: new THREE.Color('#ff8f78'), envMapIntensity: 0.3 });
  else vz = new THREE.MeshPhysicalMaterial({ map: Tex.tex(Tex.vzone(C.vz.kind, C.vz.shirt, C.vz.tie)), alphaTest: 0.5, roughness: 0.75, sheen: 0.3, envMapIntensity: 0.3 });
  const longHair = C.longHair ? new THREE.MeshStandardMaterial({ map: Tex.tex(Tex.hairStrands(C.hair, 'long' + ci), [3, 1]), roughness: 0.5, side: THREE.DoubleSide, envMapIntensity: 0.3 }) : null;
  const lash = new THREE.MeshStandardMaterial({ color: 0x0a0605, roughness: 0.6 });
  const mouth = new THREE.MeshStandardMaterial({ color: 0x1a0606, roughness: 0.9 });
  const teeth = new THREE.MeshPhysicalMaterial({ color: 0xe8e0cc, roughness: 0.3, clearcoat: 0.5 });
  [face, body, jacket, sleeve, shirt, pants, shoe, hatF, band, vz, longHair, scalp, beard].forEach(m => m && addRim(m));
  return (matCache[ci] = { face, body, jacket, sleeve, shirt, pants, shoe, hatF, band, eye, scalp, beard, vz, longHair, lash, mouth, teeth });
}

const geoCache = {};
function headGeos(ci) {
  if (geoCache[ci]) return geoCache[ci];
  const P = HEADS[ci], hi = Tex.hi;
  return (geoCache[ci] = {
    head: sculptGeometry(THREE, P, hi ? 112 : 72, hi ? 80 : 52),
    scalp: sculptGeometry(THREE, P, 72, 52, 0.0045),
    beard: sculptGeometry(THREE, P, 72, 52, 0.0032),
  });
}

// ---- 手（5本指） ----
const handGeo = {};
function hg() {
  if (handGeo.palm) return handGeo;
  // 手のひら: 指の付け根側が広く、手首側が少し細い。手の甲は丸みをつける
  const pg = new RoundedBoxGeometry(0.074, 0.082, 0.026, 4, 0.012);
  const pa = pg.attributes.position;
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
    const t = (y + 0.041) / 0.082;               // 0=指側(-Y) … 1=手首側(+Y)
    pa.setX(i, x * (1 - 0.14 * t));
    pa.setZ(i, z * (1 - 0.18 * t) + (z < 0 ? -0.003 * Math.cos(x / 0.037 * 1.4) : 0.002));
  }
  pg.computeVertexNormals();
  handGeo.palm = pg;
  handGeo.seg = [0.0084, 0.0082, 0.0078, 0.0068].map(r => { const g = new THREE.CapsuleGeometry(r, 0.024, 6, 12); g.scale(1, 1, 0.86); return g; });
  handGeo.seg2 = [0.0074, 0.0073, 0.007, 0.006].map(r => { const g = new THREE.CylinderGeometry(r * 0.85, r, 0.022, 12); g.scale(1, 1, 0.86); return g; });
  handGeo.tip = [0.0063, 0.0062, 0.006, 0.0051].map(r => { const g = new THREE.SphereGeometry(r, 12, 10); g.scale(1, 1.25, 0.86); return g; });
  handGeo.thumb = new THREE.CapsuleGeometry(0.0098, 0.024, 6, 12);
  handGeo.thumb2 = new THREE.CapsuleGeometry(0.0084, 0.018, 6, 12);
  handGeo.knuckle = new THREE.SphereGeometry(0.0092, 12, 10);
  handGeo.nail = new THREE.SphereGeometry(0.0058, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.32);
  handGeo.nailMat = new THREE.MeshPhysicalMaterial({ color: 0xd9b0a4, roughness: 0.35, clearcoat: 0.4, clearcoatRoughness: 0.3, envMapIntensity: 0.4 });
  return handGeo;
}
// side: -1 = 右手（体の -X 側）, +1 = 左手。手の局所座標: 指は -Y、手のひらは +Z
export function buildHand(side, skinMat) {
  const G = hg();
  const hand = new THREE.Group();
  const palm = Models.mesh(G.palm, skinMat); palm.position.set(0, -0.045, 0); hand.add(palm);
  const fingers = [];
  const lens = [1.0, 1.1, 1.03, 0.82];
  for (let k = 0; k < 4; k++) {
    // 人差し指が親指側（side*X）、小指が反対側
    const f = new THREE.Group(); f.position.set(side * (0.025 - k * 0.0168), -0.085 + Math.abs(k - 1.3) * 0.002, 0.001);
    const kn = Models.mesh(G.knuckle, skinMat); kn.scale.set(1, 0.8, 0.95); kn.position.z = -0.002; f.add(kn);
    const s1 = Models.mesh(G.seg[k], skinMat); s1.scale.y = lens[k]; s1.position.y = -0.02 * lens[k]; f.add(s1);
    const j = new THREE.Group(); j.position.y = -0.04 * lens[k]; f.add(j);
    const s2 = Models.mesh(G.seg2[k], skinMat); s2.scale.y = lens[k]; s2.position.y = -0.011 * lens[k]; j.add(s2);
    const tp = Models.mesh(G.tip[k], skinMat); tp.position.y = -0.022 * lens[k]; j.add(tp);
    const nail = Models.mesh(G.nail, G.nailMat, false, false); nail.rotation.x = -Math.PI / 2; nail.scale.set(0.95 * (k === 3 ? 0.85 : 1), 1, 1.5); nail.position.set(0, -0.022 * lens[k], -0.0042); j.add(nail);
    hand.add(f);
    fingers.push({ f, j });
  }
  const th = new THREE.Group(); th.position.set(side * 0.033, -0.024, 0.007); hand.add(th);
  const t1 = Models.mesh(G.thumb, skinMat); t1.position.y = -0.019; th.add(t1);
  const tj = new THREE.Group(); tj.position.y = -0.038; th.add(tj);
  const t2 = Models.mesh(G.thumb2, skinMat); t2.position.y = -0.014; tj.add(t2);
  const tn = Models.mesh(G.nail, G.nailMat, false, false); tn.rotation.x = -Math.PI / 2; tn.scale.set(1.15, 1, 1.4); tn.position.set(0, -0.02, -0.0058); tj.add(tn);
  const H = { group: hand, fingers, th, tj, side, curl: 0.3, index: -1 };
  H.setCurl = (c, idx = -1) => {
    H.curl = c; H.index = idx;
    fingers.forEach((F, k) => {
      const cc = k === 0 && idx >= 0 ? idx : c;
      F.f.rotation.x = -cc * 1.35;
      F.j.rotation.x = -cc * 1.55;
      F.f.rotation.z = side * (k - 1.5) * 0.04 * (1 - cc);
    });
    th.rotation.set(-0.25 - c * 0.55, 0, side * (0.75 - c * 0.35));
    tj.rotation.x = -c * 0.9;
  };
  H.setCurl(0.3);
  return H;
}

// 帽子（回転体で形を作る）
function buildHat(kind, M) {
  const g = new THREE.Group();
  const lathe = (pts, seg = 64) => new THREE.LatheGeometry(pts.slice().reverse().map(([r, y]) => new THREE.Vector2(r, y)), seg);
  if (kind === 'fedora') {
    const geo = lathe([[0.001, 0.13], [0.05, 0.128], [0.085, 0.118], [0.105, 0.098], [0.114, 0.05], [0.116, 0.012], [0.12, 0.004], [0.165, 0.002], [0.198, 0.008], [0.205, 0.016], [0.2, 0.011], [0.16, 0.0], [0.115, -0.004], [0.11, -0.004]]);
    geo.scale(1, 1, 1.12);
    const m = Models.mesh(geo, M.hatF); g.add(m);
    const pinch = Models.mesh(new THREE.SphereGeometry(0.06, 24, 12), M.hatF); pinch.scale.set(1, 0.25, 1.4); pinch.position.y = 0.118; g.add(pinch);
    const band = Models.mesh(new THREE.CylinderGeometry(0.1192, 0.12, 0.026, 64, 1, true), M.band); band.scale.z = 1.12; band.position.y = 0.022; g.add(band);
    g.position.set(0, 0.062, -0.006); g.rotation.x = -0.04; g.rotation.z=-.09; g.scale.set(0.8, 0.85, 0.82);
  } else if (kind === 'wide') {
    const geo = lathe([[0.001, 0.115], [0.06, 0.112], [0.095, 0.095], [0.11, 0.06], [0.115, 0.02], [0.12, 0.008], [0.2, 0.0], [0.255, -0.016], [0.262, -0.01], [0.21, 0.004], [0.12, 0.0], [0.112, -0.004]]);
    const m = Models.mesh(geo, M.hatF); g.add(m);
    const band = Models.mesh(new THREE.CylinderGeometry(0.116, 0.118, 0.022, 64, 1, true), M.band); band.position.y = 0.02; g.add(band);
    g.position.set(0, 0.058, -0.004); g.rotation.z = 0.12; g.rotation.x = -0.05; g.scale.set(0.82, 0.85, 0.84);
  } else if (kind === 'beanie') {
    const geo = lathe([[0.001, 0.155], [0.05, 0.15], [0.09, 0.128], [0.118, 0.085], [0.126, 0.04], [0.127, 0.0], [0.126, -0.02]], 48);
    geo.scale(1, 1, 1.15);
    const m = Models.mesh(geo, M.hatF); g.add(m);
    const fold = Models.mesh(new THREE.TorusGeometry(0.124, 0.012, 10, 48), M.hatF); fold.rotation.x = Math.PI / 2; fold.scale.set(1, 1.15, 2.2); fold.position.y = 0.0; g.add(fold);
    g.position.set(0, 0.052, -0.006); g.rotation.x = -0.10; g.scale.set(0.69, 0.78, 0.7);
  } else {
    const geo = lathe([[0.001, 0.215], [0.1, 0.215], [0.108, 0.205], [0.098, 0.03], [0.1, 0.012], [0.14, 0.008], [0.168, 0.016], [0.172, 0.01], [0.14, 0.0], [0.1, -0.004]]);
    geo.scale(1, 1, 1.1);
    const m = Models.mesh(geo, M.hatF); g.add(m);
    const band = Models.mesh(new THREE.CylinderGeometry(0.099, 0.1, 0.03, 64, 1, true), M.band); band.scale.z = 1.1; band.position.y = 0.03; g.add(band);
    g.position.set(0, 0.068, -0.006); g.rotation.x = -0.05; g.scale.set(0.8, 0.85, 0.82);
  }
  return g;
}

// ===================== 首伸ばし（隠しコマンド nekojita） =====================
// 座席ローカル座標（自分の席が原点、+z がテーブル中央、+x が自分の左）で、
// 首の長さ len(0〜1) と向き dir(-1=左 〜 0=正面 〜 1=右) から、首の先（頭の付け根）の位置と顔の基本の向きを求める。
const NK_SR = 0.98;
const NK_UP = new THREE.Vector3(0, 1, 0);
const NK_LEFT = new THREE.Vector3(1, 0, 0);   // 自分から見て左
// 各相手について: 正面の経由点 F（手札の手前）→ 肩の外側の経由点 M → 肩越しに手札を覗く終点 E
function nkPerson(pos, f, lat) {
  return {
    F: pos.clone().addScaledVector(f, 0.5).setY(0.97),
    M: pos.clone().addScaledVector(f, 0.18).addScaledVector(lat, 0.42).setY(1.16),
    E: pos.clone().addScaledVector(f, -0.03).addScaledVector(lat, 0.3).setY(1.1),
    H: pos.clone().addScaledVector(f, 0.28).setY(0.92),   // 相手の手札
  };
}
const NK_POS = { l: new THREE.Vector3(NK_SR, 0, NK_SR), o: new THREE.Vector3(0, 0, NK_SR * 2), r: new THREE.Vector3(-NK_SR, 0, NK_SR) };
const NK_P = {
  l: nkPerson(NK_POS.l, new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 0, -1)),   // 左の人（肩は自分側）
  r: nkPerson(NK_POS.r, new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, -1)),    // 右の人
  oL: nkPerson(NK_POS.o, new THREE.Vector3(0, 0, -1), NK_LEFT),                        // 正面の人（自分から見て左側の肩）
  oR: nkPerson(NK_POS.o, new THREE.Vector3(0, 0, -1), NK_LEFT.clone().negate()),       // 正面の人（右側の肩）
};
const nkSmooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const nkF = new THREE.Vector3(), nkMp = new THREE.Vector3(), nkEp = new THREE.Vector3(), nkH = new THREE.Vector3(), nkA = new THREE.Vector3(), nkBv = new THREE.Vector3();
const nkMix = (out, key, A, B, t) => out.lerpVectors(A[key], B[key], t);
const nkOpp = { F: new THREE.Vector3(), M: new THREE.Vector3(), E: new THREE.Vector3(), H: new THREE.Vector3() };
// len(0〜1): 首の長さ / dir(-1=左の人 〜 0=正面 〜 1=右の人)
export function neckPose(len, dir, P0, out = { tip: new THREE.Vector3(), yaw: 0, pitch: 0 }) {
  const u = -clamp(dir, -1, 1);   // +が左
  // 正面の人のどちらの肩から覗くか（真ん中は左側の肩。少し右に動かすと頭の上を越えて右側の肩へ）
  const side = u >= -0.1 ? 1 : u <= -0.24 ? -1 : 1 - 2 * nkSmooth(-0.1, -0.24, u);
  const over = 1 - Math.abs(side);
  const opp = nkOpp;
  for (const k of ['F', 'M', 'E', 'H']) opp[k].lerpVectors(NK_P.oR[k], NK_P.oL[k], (side + 1) / 2);
  opp.M.y += over * 0.3; opp.E.y += over * 0.32;
  const nb = u >= 0 ? NK_P.l : NK_P.r, t = Math.abs(u);
  nkMix(nkF, 'F', opp, nb, t); nkMix(nkMp, 'M', opp, nb, t); nkMix(nkEp, 'E', opp, nb, t); nkMix(nkH, 'H', opp, nb, t);
  const L = clamp(len, 0, 1), K = 0.55;
  if (L <= K) {
    const e = L / K;
    out.tip.copy(P0).lerp(nkF, e).addScaledVector(NK_UP, Math.sin(e * Math.PI) * 0.02);
  } else {
    const e = (L - K) / (1 - K);   // F → M → E（肩の外側を回り込んで肩越しへ）
    nkA.copy(nkF).lerp(nkMp, e); nkBv.copy(nkMp).lerp(nkEp, e);
    out.tip.copy(nkA).lerp(nkBv, e);
  }
  // 顔の向き = 首の向き（ゲージで決めた方向）だけ。手札の方へ勝手に向けたりはしない（向きは視点操作で自分で動かす）
  out.yaw = Math.atan2(nkF.x - P0.x, nkF.z - P0.z) * nkSmooth(0, 0.15, L);
  out.pitch = 0;
  return out;
}
const NK_N = 44, NK_R = 14;
function makeNeckGeo() {
  const g = new THREE.BufferGeometry();
  const n = (NK_N + 1) * (NK_R + 1);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const uv = new Float32Array(n * 2), idx = [];
  for (let i = 0; i <= NK_N; i++) for (let j = 0; j <= NK_R; j++) { const k = i * (NK_R + 1) + j; uv[k * 2] = j / NK_R; uv[k * 2 + 1] = i / NK_N * 3; }
  for (let i = 0; i < NK_N; i++) for (let j = 0; j < NK_R; j++) {
    const a = i * (NK_R + 1) + j, b = a + NK_R + 1, c = b + 1, d = a + 1;
    idx.push(a, d, b, d, c, b);   // 外向き
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}
const nkM = new THREE.Matrix4(), nkInv = new THREE.Matrix4(), nkQn = new THREE.Quaternion(), nkQ = new THREE.Quaternion(), nkE = new THREE.Euler(0, 0, 0, 'YXZ');
const nkB = new THREE.Vector3(), nkP0 = new THREE.Vector3(), nkD = new THREE.Vector3(), nkV1 = new THREE.Vector3(), nkV2 = new THREE.Vector3(), nkPt = new THREE.Vector3();
const nkPose = { tip: new THREE.Vector3(), yaw: 0, pitch: 0 };

export class Avatar {
  constructor(ci) {
    ci = ci % 4;
    this.ci = ci;
    const C = this.C = CHARS[ci];
    const P = this.P = HEADS[ci];
    const M = this.M = charMats(ci);
    const HG = headGeos(ci);
    this.root = new THREE.Group();
    this.body = new THREE.Group();
    this.root.add(this.body);
    // ---- 脚 ----
    for (const sx of [-0.1, 0.1]) {
      const th = Models.mesh(new THREE.CylinderGeometry(0.074, 0.064, 0.42, 24), M.pants); th.rotation.x = Math.PI / 2; th.position.set(sx, 0.545, 0.2); this.body.add(th);
      const kn = Models.mesh(new THREE.SphereGeometry(0.064, 20, 14), M.pants); kn.position.set(sx, 0.545, 0.41); this.body.add(kn);
      const sh = Models.mesh(new THREE.CylinderGeometry(0.06, 0.05, 0.46, 24), M.pants); sh.position.set(sx, 0.31, 0.42); this.body.add(sh);
      const shoe = Models.mesh(new RoundedBoxGeometry(0.1, 0.075, 0.27, 3, 0.03), M.shoe); shoe.position.set(sx, 0.045, 0.47); this.body.add(shoe);
    }
    const hip = Models.mesh(new THREE.SphereGeometry(0.17, 28, 16), M.pants); hip.scale.set(1.05, 0.55, 0.8); hip.position.set(0, 0.55, 0.0); this.body.add(hip);
    // ---- 胴体（回転体の上着）----
    this.torso = new THREE.Group(); this.torso.position.set(0, 0.52, -0.02); this.body.add(this.torso);
    const prof = [[0.0, 0.0], [0.152, 0.0], [0.158, 0.06], [0.15, 0.16], [0.156, 0.26], [0.172, 0.36], [0.19, 0.45], [0.218, 0.515], [0.214, 0.56], [0.174, 0.59], [0.125, 0.615], [0.07, 0.632], [0.0, 0.638]];
    const torsoGeo = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r, y)), 64);
    torsoGeo.scale(1, 1, 0.66);
    this.torso.add(Models.mesh(torsoGeo, M.jacket));
    const vprof = prof.slice(3, 12).map(([r, y]) => new THREE.Vector2(r + 0.0035, y));
    const vGeo = new THREE.LatheGeometry(vprof, 24, -0.55, 1.1);
    vGeo.scale(1, 1, 0.66);
    this.torso.add(Models.mesh(vGeo, M.vz, false, true));
    if (C.vz.kind !== 'skin') for (const by of [0.13, 0.21]) {
      const bt = Models.mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.005, 16), Models.m(0x1a1410, { roughness: 0.3 }));
      bt.rotation.x = Math.PI / 2; bt.position.set(0, by, 0.156 * 0.66 + 0.004); this.torso.add(bt);
    }
    tailor(this,prof);
    // ---- 首と頭 ----
    this.neck = new THREE.Group(); this.neck.position.set(0, 0.615, 0); this.torso.add(this.neck);
    const nk = Models.mesh(new THREE.CylinderGeometry(0.043, 0.056, 0.136, 28), M.body); nk.position.set(0, 0.021, -0.009); this.neck.add(nk);
    this.nkMesh = nk;
    // 伸びる首（ふだんは非表示）
    this.neckTube = new THREE.Mesh(makeNeckGeo(), M.body); this.neckTube.visible = false; this.neckTube.castShadow = true; this.neckTube.frustumCulled = false;
    this.nkCurve = new THREE.CubicBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
    this.nkTgt = { len: 0, dir: 0 }; this.nkLen = 0; this.nkDir = 0;
    if (C.vz.kind !== 'skin') { const col = Models.mesh(new THREE.CylinderGeometry(0.06, 0.066, 0.035, 32, 1, true), M.shirt); col.position.set(0, 0.008, 0.002); col.scale.z = 0.95; this.neck.add(col); }
    this.head = new THREE.Group(); this.head.rotation.order = 'YXZ'; this.head.position.set(0, 0.05, 0); this.neck.add(this.head);
    this.headC = new THREE.Group(); this.headC.position.set(0, 0.105, 0.014); this.headC.scale.setScalar([1.25,1.22,1.28,1.23][ci]); this.head.add(this.headC);
    const hc = this.headC;
    hc.add(Models.mesh(HG.head, M.face));
    const scalp = new THREE.Mesh(HG.scalp, M.scalp); scalp.castShadow = true; hc.add(scalp);
    if (M.beard) { const bd = new THREE.Mesh(HG.beard, M.beard); hc.add(bd); }
    // ears
    for (const s of [-1, 1]) {
      const ear = new THREE.Group();
      const lobe = Models.mesh(new THREE.SphereGeometry(0.02, 16, 12), M.face); lobe.scale.set(0.42, 1.45, 0.95); ear.add(lobe);
      const rim = Models.mesh(new THREE.TorusGeometry(0.018, 0.0045, 8, 24, Math.PI * 1.55), M.face); rim.rotation.set(0, s * Math.PI / 2, Math.PI * 0.3); rim.scale.set(1, 1.45, 1); rim.position.x = s * 0.004; ear.add(rim);
      ear.position.set(s * (P.w * 0.97), -0.006, -0.012); ear.rotation.y = s * 0.28;
      hc.add(ear);
    }
    // eyes
    this.eyes = [];
    for (const s of [-1, 1]) {
      const fp = facePoint(P, s * 0.40, 0.115);
      const eg = new THREE.Group(); eg.position.set(fp[0], fp[1], fp[2] - 0.0072);
      const ball = new THREE.Group(); eg.add(ball);
      const em = new THREE.Mesh(new THREE.SphereGeometry(0.014, 32, 20), M.eye); em.rotation.y = -Math.PI / 2; ball.add(em);
      const lidU = Models.mesh(new THREE.SphereGeometry(0.0151, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), M.face, false, false);
      const lidL = Models.mesh(new THREE.SphereGeometry(0.0149, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), M.face, false, false);
      lidL.rotation.x = Math.PI; eg.add(lidU, lidL);
      let lash = null;
      { lash = new THREE.Mesh(new THREE.TorusGeometry(0.0151, C.lashes ? 0.00135 : 0.00075, 6, 24, Math.PI), M.lash); lash.rotation.set(Math.PI / 2, 0, 0); lidU.add(lash); }
      eg.userData = { ball, lidU, lidL };
      hc.add(eg); this.eyes.push(eg);
    }
    // mouth (open-mouth darkness + teeth)
    const mp = facePoint(P, 0, -0.553);
    this.mouth = new THREE.Group(); this.mouth.position.set(mp[0], mp[1], mp[2] + 0.0074);
    const mo = new THREE.Mesh(new THREE.CircleGeometry(0.011, 24), M.mouth); mo.scale.set(1.7, 0.05, 1); this.mouth.add(mo);
    const te = new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.004), M.teeth); te.position.set(0, 0.002, 0.0003); te.visible = false; this.mouth.add(te);
    this.mouthO = mo; this.teeth = te;
    hc.add(this.mouth);
    if (C.monocle) {
      const fp = facePoint(P, -0.40, 0.115);
      const mo2 = Models.mesh(new THREE.TorusGeometry(0.018, 0.0018, 8, 32), Models.m(0xc9a14a, { metalness: 1, roughness: 0.2, envMapIntensity: 1.5 }), false, false);
      mo2.position.set(fp[0], fp[1], fp[2] + 0.015); hc.add(mo2);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.016, 24), new THREE.MeshPhysicalMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, roughness: 0, clearcoat: 1, envMapIntensity: 2 }));
      lens.position.copy(mo2.position); hc.add(lens);
    }
    if (M.longHair) {
      const pts = [[0.08, 0.075], [0.09, 0.03], [0.096, -0.03], [0.102, -0.09], [0.11, -0.14], [0.122, -0.18], [0.128, -0.2]].map(([r, y]) => new THREE.Vector2(r, y));
      const lh = new THREE.LatheGeometry(pts, 48, Math.PI * 0.27, Math.PI * 1.46);
      lh.scale(1, 1, 1.15);
      const lm = new THREE.Mesh(lh, M.longHair); lm.position.set(0, 0, -0.012); lm.castShadow = true; hc.add(lm);
    }
    this.hat = buildHat(C.hat, M); hc.add(this.hat);
    groom(this);
    // ---- 腕 ----
    this.arms = { r: this.makeArm(-1), l: this.makeArm(1) };
    // 手札（他人からは裏面のみ）
    this.held = new THREE.Group(); this.held.position.set(0, 0.4, 0.3); this.held.rotation.set(-0.35, Math.PI, 0); this.torso.add(this.held);
    this.heldN = -1;
    // 右手に持つ銃と毒瓶
    this.gun = Models.revolver(); this.gun.visible = false; this.gun.scale.setScalar(1.1);
    this.gun.quaternion.setFromRotationMatrix(_m.makeBasis(V3(0, 0, 1), V3(-1, 0, 0), V3(0, -1, 0)));
    this.gun.position.set(-0.02, -0.083, 0.022);
    this.arms.r.hand.group.add(this.gun);
    this.vialHold = new THREE.Group(); this.vialHold.position.set(0, -0.05, 0.024);
    this.vialHold.quaternion.setFromRotationMatrix(_m.makeBasis(V3(0, 0, 1), V3(-1, 0, 0), V3(0, -1, 0)));
    this.vial = Models.vial(); this.vial.visible = false; this.vial.position.set(0, -0.045, 0); this.vialHold.add(this.vial);
    this.arms.r.hand.group.add(this.vialHold);
    this.vialTilt = 0;
    // state
    this.yaw = 0; this.pitch = 0; this.tYaw = 0; this.tPitch = -0.25; this.lookW = 1;
    this.pose = { lean: 0, side: 0, twist: 0, hYaw: 0, hPitch: 0, hRoll: 0, shake: 0, bodyY: 0, bodyX: 0, bodyRZ: 0, bodyRX: 0 };
    this.lh = V3(0.17, 0.29, 0.47); this.rh = V3(-0.17, 0.29, 0.47);
    this.lhT = 'rest'; this.rhT = 'rest';
    this.handMoves = [];
    this.t = Math.random() * 10;
    this.expr = 'normal'; this.dead = false;
    this.exprCur = { brow: 0, open: 0, lid: 1, mouth: 0.05 };
    this.exprTgt = { brow: 0, open: 0, lid: 1, mouth: 0.05 };
    this.blinkT = 2 + Math.random() * 3;
    this.lidOpen = C.lidOpen || 1;
    this.inv = new THREE.Matrix4();
    this.root.add(this.neckTube);
    this.root.traverse(o => { if (o.isMesh) o.userData.av = this; });
  }
  makeArm(side) {
    const M = this.M;
    const sh = new THREE.Group(); sh.position.set(side * 0.19, 0.515, 0); this.torso.add(sh);
    const cap = Models.mesh(new THREE.SphereGeometry(0.069, 24, 16), M.sleeve); cap.scale.set(1, 1.06, 1.06); sh.add(cap);
    const sleeve=(profile,mat)=>{
      const mesh=new THREE.LatheGeometry(profile.map(([y,r])=>new THREE.Vector2(r,y)),28);
      const p=mesh.attributes.position;
      for(let i=0;i<p.count;i++){
        const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=Math.atan2(z,x);
        const crease=1+.023*Math.sin(6*a+y*21)+.017*Math.cos(a*9-y*38);
        p.setXYZ(i,x*crease,y+.003*Math.sin(3*a+y*40),z*crease);
      }
      mesh.computeVertexNormals();
      return Models.mesh(mesh,mat);
    };
    const up=sleeve([[-.272,.049],[-.24,.053],[-.23,.051],[-.221,.054],[-.204,.052],[-.14,.057],[-.06,.063],[-.012,.068],[.015,.066]], M.sleeve);sh.add(up);
    const el = new THREE.Group(); el.position.y = -0.27; sh.add(el);
    const elb = Models.mesh(new THREE.SphereGeometry(0.051, 20, 14), M.sleeve); el.add(elb);
    const fo=sleeve([[-.231,.042],[-.228,.046],[-.184,.045],[-.15,.049],[-.144,.046],[-.087,.051],[-.054,.054],[-.046,.051],[-.038,.055],[-.02,.052],[0,.051]],M.sleeve); el.add(fo);
    const cuff = Models.mesh(new THREE.CylinderGeometry(0.0445, 0.0445, 0.026, 24), M.shirt); cuff.position.y = -0.232; el.add(cuff);
    const wr = Models.mesh(new THREE.CylinderGeometry(0.027, 0.031, 0.05, 20), M.body); wr.position.y = -0.255; el.add(wr);
    const hand = buildHand(side, M.body);
    hand.group.position.y = -0.27; el.add(hand.group);
    return { side, sh, el, hand, palm: V3(0, -1, 0.15), aim: V3(0, -1, 0), aimW: 0, curl: 0.3, idx: -1 };
  }
  seatToTorso(x, y, z) {
    this.torso.updateMatrix();
    this.inv.copy(this.torso.matrix).invert();
    return V3(x, y, z).applyMatrix4(this.inv);
  }
  target(name, side) {
    const s = side === 'r' ? -1 : 1;
    switch (name) {
      case 'rest': return this.seatToTorso(s * 0.17, 0.815, 0.44);
      case 'cards': return V3(s * 0.07, 0.33, 0.25);
      case 'lap': return V3(s * 0.15, 0.08, 0.25);
      case 'throat': return V3(s * 0.05, 0.6, 0.1);
      case 'face': return V3(s * 0.06, 0.74, 0.12);
      case 'slam': return this.seatToTorso(s * 0.16, 0.83, 0.5);
      case 'gunTable': return this.seatToTorso(-0.14, 0.835, 0.42);
      case 'temple': return V3(-0.34, 0.76, -0.03);
      case 'chest': return V3(-0.08, 0.42, 0.27);
      case 'cyl': return this.rh.clone().add(V3(0.085, 0.06, 0.03));
      case 'vialTable': return this.seatToTorso(-0.24, 0.84, 0.4);
      case 'mouth': return V3(-0.17, 0.6, 0.17);
      case 'raise': return V3(s * 0.2, 0.92, 0.25);
      case 'cupTable': return this.seatToTorso(s * 0.02, 0.85, 0.48);
      case 'table': return this.seatToTorso(s * 0.3, 0.82, 0.5);
      default: return this.seatToTorso(s * 0.17, 0.815, 0.44);
    }
  }
  evalT(tg, side) { return tg instanceof THREE.Vector3 ? tg.clone() : (typeof tg === 'function' ? tg() : this.target(tg, side)); }
  poseOf(tg) { return (typeof tg === 'string' && POSE[tg]) || POSE.table; }
  hands(l, r, dur = 0.5, ease = Ease.inOut) {
    return new Promise(res => {
      const m = { t: 0, dur, ease, res, l, r, l0: l != null ? this.lh.clone() : null, r0: r != null ? this.rh.clone() : null };
      this.handMoves = this.handMoves.filter(o => {
        if (l != null && o.l != null) o.l = null;
        if (r != null && o.r != null) o.r = null;
        if (o.l == null && o.r == null) { o.res(); return false; }
        return true;
      });
      if (l != null) this.lhT = l;
      if (r != null) this.rhT = r;
      this.handMoves.push(m);
    });
  }
  setHeld(n) {
    n = Math.max(0, Math.min(5, n | 0));
    if (n === this.heldN) return;
    this.heldN = n;
    while (this.held.children.length) this.held.remove(this.held.children[0]);
    for (let i = 0; i < n; i++) {
      const c = Models.card(null);
      const a = (i - (n - 1) / 2) * 0.16;
      c.position.set(Math.sin(a) * 0.05, Math.cos(a) * 0.05 - 0.05, i * 0.002);
      c.rotation.z = -a;
      this.held.add(c);
    }
  }
  setExpr(e) {
    this.expr = e;
    const T = this.exprTgt;
    if (e === 'fear') Object.assign(T, { brow: 1, lid: 1.25, mouth: 0.55 });
    else if (e === 'dead') Object.assign(T, { brow: 0, lid: 0.0, mouth: 0.35 });
    else if (e === 'sick') Object.assign(T, { brow: 0.5, lid: 0.45, mouth: 0.3 });
    else Object.assign(T, { brow: 0, lid: 1, mouth: 0.05 });
  }
  setTint(col, amt) {
    const c = new THREE.Color(0xffffff).lerp(new THREE.Color(col || 0xffffff), amt || 0);
    this.M.face.color.copy(c); this.M.body.color.copy(c);
  }
  look(yaw, pitch) { this.tYaw = clamp(yaw, -3.1, 3.1); this.tPitch = clamp(pitch, -1.0, 0.9); }   // 首を伸ばしている間は後ろまで振り向ける
  // 首の長さ(0〜1)と向き(-1左〜1右)
  setNeck(len, dir) { this.nkTgt.len = clamp(+len || 0, 0, 1); this.nkTgt.dir = clamp(+dir || 0, -1, 1); }
  applyNeck() {
    const len = this.nkLen, P = this.pose;
    this.body.updateMatrix(); this.torso.updateMatrix(); this.neck.updateMatrix();
    nkM.multiplyMatrices(this.body.matrix, this.torso.matrix).multiply(this.neck.matrix);   // 首の付け根 → 体の座標
    const B = nkB.set(0, 0, 0).applyMatrix4(nkM);
    const P0 = nkP0.set(0, 0.05, 0).applyMatrix4(nkM);
    const np = neckPose(len, this.nkDir, P0, nkPose);
    // 顔: 首の向き＋視点の向き（視点を振っても首は動かず、顔だけが回る）
    nkM.decompose(nkV1, nkQn, nkV2);
    nkE.set(-(this.pitch + np.pitch) * this.lookW + P.hPitch, np.yaw + this.yaw * this.lookW + P.hYaw, P.hRoll, 'YXZ');
    nkQ.setFromEuler(nkE).premultiply(nkQn.invert());
    this.head.quaternion.slerp(nkQ, nkSmooth(0, 0.1, len));
    nkInv.copy(nkM).invert();
    this.head.position.copy(np.tip).applyMatrix4(nkInv);
    this.updateNeckTube(B, np.tip, np.yaw);
    this.neckTube.visible = true;   // ふだんの首（nkMesh）は残し、その中から伸ばす
  }
  // 体から弧を描いて伸び、頭の後ろ下につながる首
  updateNeckTube(B, P, yaw) {
    const L = B.distanceTo(P), Lc = Math.min(L, 1.3);
    const D = nkD.set(P.x - B.x, 0, P.z - B.z);
    if (D.lengthSq() < 1e-6) D.set(Math.sin(yaw), 0, Math.cos(yaw));
    D.normalize();
    const C = this.nkCurve;
    // ふだんの首の中から始まり、まずまっすぐ上に伸びてから相手の方へ曲がる（肩からではなく首から伸びて見える）
    C.v0.copy(B).addScaledVector(NK_UP, 0.0);
    C.v1.copy(B).addScaledVector(NK_UP, 0.15 + 0.05 * Lc).addScaledVector(D, 0.03 * L);
    C.v2.copy(P).addScaledVector(NK_UP, 0.05 * Lc).addScaledVector(D, -0.3 * L);
    C.v3.copy(P).addScaledVector(NK_UP, 0.035);
    C.needsUpdate = true; C.updateArcLengths();
    const fr = C.computeFrenetFrames(NK_N, false);
    const pos = this.neckTube.geometry.attributes.position, nor = this.neckTube.geometry.attributes.normal;
    for (let i = 0; i <= NK_N; i++) {
      const t = i / NK_N;
      C.getPointAt(t, nkPt);
      const r = 0.048 - 0.005 * t;
      const N = fr.normals[i], Bn = fr.binormals[i];
      for (let j = 0; j <= NK_R; j++) {
        const th = j / NK_R * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th);
        const nx = cs * N.x + sn * Bn.x, ny = cs * N.y + sn * Bn.y, nz = cs * N.z + sn * Bn.z;
        const k = i * (NK_R + 1) + j;
        pos.setXYZ(k, nkPt.x + nx * r, nkPt.y + ny * r, nkPt.z + nz * r);
        nor.setXYZ(k, nx, ny, nz);
      }
    }
    pos.needsUpdate = true; nor.needsUpdate = true;
  }
  headWorld(out) { return this.headC.localToWorld(out.set(0, 0.005, 0)); }

  update(dt) {
    this.t += dt;
    const P = this.pose;
    const k = 1 - Math.exp(-dt * 10);
    this.yaw += (this.tYaw - this.yaw) * k;
    this.pitch += (this.tPitch - this.pitch) * k;
    const breathe = this.dead ? 0 : Math.sin(this.t * (1.3+.1*this.ci)) * 0.017;
    const calm = !this.dead && this.expr==='normal' && this.nkLen<.01 ? this.lookW : 0;
    const tilt = calm*(Math.sin(this.t*.74)*.027 + [.035,-.06,.014,-.025][this.ci]);
    const shake = P.shake ? (Math.random() - 0.5) * P.shake : 0;
    this.body.position.set(P.bodyX, P.bodyY, 0);
    this.body.rotation.set(P.bodyRX, 0, P.bodyRZ);
    const yawB = clamp(this.yaw, -1.7, 1.7);   // 体と、首を伸ばしていないときの頭はふだんの範囲まで
    this.torso.rotation.set(P.lean + breathe + shake * 0.5, yawB * 0.22 * this.lookW + P.twist, P.side + shake * 0.4);
    this.head.rotation.set(-this.pitch * this.lookW + P.hPitch + shake, yawB * 0.78 * this.lookW + P.hYaw + shake * 0.6, P.hRoll + tilt + shake * 0.5);
    // 首伸ばし
    const kn = 1 - Math.exp(-dt * 6), tl = this.dead ? 0 : this.nkTgt.len;
    this.nkLen += (tl - this.nkLen) * kn; this.nkDir += (this.nkTgt.dir - this.nkDir) * kn;
    if (tl === 0 && this.nkLen < 0.003) this.nkLen = 0;
    if (this.nkLen > 0) this.applyNeck();
    else if (this.neckTube.visible) { this.neckTube.visible = false; this.nkMesh.visible = true; this.head.position.set(0, 0.05, 0); }
    for (let i = this.handMoves.length - 1; i >= 0; i--) {
      const m = this.handMoves[i];
      m.t += dt;
      const e = m.ease(clamp(m.t / m.dur, 0, 1));
      if (m.l != null) this.lh.lerpVectors(m.l0, this.evalT(m.l, 'l'), e);
      if (m.r != null) this.rh.lerpVectors(m.r0, this.evalT(m.r, 'r'), e);
      if (m.t >= m.dur) { this.handMoves.splice(i, 1); m.res(); }
    }
    const movingL = this.handMoves.some(m => m.l != null), movingR = this.handMoves.some(m => m.r != null);
    if (!movingL) this.lh.copy(this.evalT(this.lhT, 'l'));
    if (!movingR) this.rh.copy(this.evalT(this.rhT, 'r'));
    if (shake) { this.lh.x += (Math.random() - 0.5) * shake * 0.08; this.rh.x += (Math.random() - 0.5) * shake * 0.08; }
    const kk = 1 - Math.exp(-dt * 9);
    this.armPose(this.arms.l, this.lhT, kk);
    this.armPose(this.arms.r, this.rhT, kk);
    this.ik(this.arms.l, this.lh);
    this.ik(this.arms.r, this.rh);
    // 毒瓶を傾ける
    this.vialHold.rotation.z = 0;
    this.vial.rotation.z = -this.vialTilt * 1.7;
    // 表情とまばたき
    const E = this.exprCur, T = this.exprTgt, ke = 1 - Math.exp(-dt * 12);
    for (const key of ['brow', 'lid', 'mouth']) E[key] += (T[key] - E[key]) * ke;
    let lid = E.lid;
    if (!this.dead && this.expr !== 'dead') {
      this.blinkT -= dt;
      if (this.blinkT < 0.12) lid = Math.min(lid, Math.abs(this.blinkT - 0.06) / 0.06 * lid);
      if (this.blinkT <= 0) this.blinkT = 2 + Math.random() * 4;
    }
    for (const eg of this.eyes) {
      const u = eg.userData;
      u.lidU.rotation.x = lerpN(0.24, -0.345 * this.lidOpen, clamp(lid, 0, 1.4));
      u.lidL.rotation.x = Math.PI + lerpN(0.2, 0.42, clamp(lid, 0, 1));
      if (!this.dead) { u.ball.rotation.y = clamp(this.yaw * 0.18 * this.lookW + calm*.10*Math.tanh(4*Math.sin(this.t*1.31)), -0.4, 0.4); u.ball.rotation.x = clamp(-this.pitch * 0.12, -0.3, 0.3); }
    }
    this.browMeshes.forEach((b,i) => {
      b.position.y = E.brow*.006 + (i===0 ? calm*.0035*Math.pow(Math.max(0,Math.sin(this.t*1.44)),6) : 0);
    });
    this.lowerLip.position.y=-E.mouth*.011;
    this.mouthO.scale.y = 0.04 + E.mouth * 0.79;
    this.teeth.visible = E.mouth > 0.25;
  }
  armPose(arm, tg, k) {
    const pz = this.poseOf(tg);
    const pv = (pz.palm === 'in' ? V3(-arm.side * 0.85, 0.15, -0.5) : V3(...pz.palm)).normalize();
    arm.palm.lerp(pv, k).normalize();
    const aimT = pz.aim && arm.side < 0 ? 1 : 0;
    if (pz.aim && arm.side < 0) arm.aim.lerp(V3(...pz.aim).normalize(), k).normalize();
    arm.aimW += (aimT - arm.aimW) * k;
    arm.curl += ((pz.curl != null ? pz.curl : 0.3) - arm.curl) * k;
    const idx = pz.index != null ? pz.index : arm.curl;
    arm.idx += (idx - arm.idx) * k;
    arm.hand.setCurl(arm.curl, arm.idx);
  }
  ik(arm, T) {
    const a = 0.27, b = 0.27;
    const S = arm.sh.position;
    const d = T.clone().sub(S);
    let len = clamp(d.length(), 0.08, a + b - 0.003);
    const dir = d.normalize();
    const pole = V3(arm.side * 0.7, -1, -0.5).normalize();
    const p = pole.sub(dir.clone().multiplyScalar(pole.dot(dir)));
    if (p.lengthSq() < 1e-6) p.set(0, -1, 0);
    p.normalize();
    const cosA = clamp((a * a + len * len - b * b) / (2 * a * len), -1, 1);
    const A = Math.acos(cosA);
    const E = S.clone().addScaledVector(dir, a * Math.cos(A)).addScaledVector(p, a * Math.sin(A));
    const upDir = E.clone().sub(S).normalize();
    arm.sh.quaternion.setFromUnitVectors(DOWN, upDir);
    const Tc = S.clone().addScaledVector(dir, len);
    const fd = Tc.sub(E).normalize();
    // 前腕: 手のひらの向きでひねる
    const Y = fd.clone().negate();
    let Z = arm.palm.clone().sub(Y.clone().multiplyScalar(arm.palm.dot(Y)));
    if (Z.lengthSq() < 1e-5) Z = V3(0, 0, 1).sub(Y.clone().multiplyScalar(Y.z));
    Z.normalize();
    const X = new THREE.Vector3().crossVectors(Y, Z);
    _m.makeBasis(X, Y, Z);
    const qFore = _q.setFromRotationMatrix(_m);
    _q2.copy(arm.sh.quaternion).invert();
    arm.el.quaternion.copy(_q2).multiply(qFore);
    // 手首: 指の向き（aim）へ曲げる
    if (arm.aimW > 0.01) {
      const fdir = fd.clone().lerp(arm.aim, arm.aimW).normalize();
      const Yh = fdir.clone().negate();
      let Zh = arm.palm.clone().sub(Yh.clone().multiplyScalar(arm.palm.dot(Yh)));
      if (Zh.lengthSq() < 1e-5) Zh = Z.clone();
      Zh.normalize();
      const Xh = new THREE.Vector3().crossVectors(Yh, Zh);
      _m.makeBasis(Xh, Yh, Zh);
      const qHand = new THREE.Quaternion().setFromRotationMatrix(_m);
      arm.hand.group.quaternion.copy(qFore.clone().invert()).multiply(qHand);
    } else arm.hand.group.quaternion.identity();
  }
  handPos(side, out = V3()) { return this.arms[side].hand.group.getWorldPosition(out); }
  setDeadPose(kind) {
    this.dead = true;
    this.lookW = 0;
    this.setExpr('dead');
    Object.assign(this.exprCur, this.exprTgt);
    const P = this.pose;
    if (kind === 'poison') {
      Object.assign(P, { lean: 1.08, side: 0.05, twist: 0.1, hYaw: 0.5, hPitch: -0.2, hRoll: 0.55, shake: 0, bodyY: 0, bodyX: 0, bodyRZ: 0, bodyRX: 0 });
      this.lhT = 'table'; this.rhT = 'table';
    } else {
      Object.assign(P, { lean: 0.3, side: 0.2, twist: 0, hYaw: 0.6, hPitch: 0.3, hRoll: 0.4, shake: 0, bodyY: -0.4, bodyX: 0.34, bodyRZ: -1.42, bodyRX: 0.05 });
      this.lhT = V3(0.3, 0.2, 0.25); this.rhT = V3(-0.35, 0.45, 0.2);
    }
    this.gun.visible = false; this.vial.visible = false;
    this.setHeld(0);
  }
  reset() {
    this.dead = false; this.lookW = 1;
    this.nkTgt.len = 0; this.nkTgt.dir = 0;
    Object.assign(this.pose, { lean: 0, side: 0, twist: 0, hYaw: 0, hPitch: 0, hRoll: 0, shake: 0, bodyY: 0, bodyX: 0, bodyRZ: 0, bodyRX: 0 });
    this.lhT = 'rest'; this.rhT = 'rest';
    this.handMoves.forEach(m => m.res()); this.handMoves = [];
    this.gun.visible = false; this.vial.visible = false; this.vialTilt = 0;
    this.setExpr('normal'); this.setTint(0xffffff, 0);
  }
}
function lerpN(a, b, t) { return a + (b - a) * t; }

// 一人称視点用の腕（手＋袖）
export function buildViewArm(ci, side) {
  const M = charMats(ci % 4);
  const g = new THREE.Group();
  const hand = buildHand(side, M.body);
  g.add(hand.group);
  const sleeve = Models.mesh(new THREE.CylinderGeometry(0.044, 0.05, 0.34, 24), M.sleeve, false, false);
  sleeve.position.y = 0.2; hand.group.add(sleeve);
  const cuff = Models.mesh(new THREE.CylinderGeometry(0.0445, 0.0445, 0.026, 24), M.shirt, false, false); cuff.position.y = 0.035; hand.group.add(cuff);
  const wr = Models.mesh(new THREE.CylinderGeometry(0.027, 0.031, 0.05, 20), M.body, false, false); wr.position.y = 0.012; hand.group.add(wr);
  hand.group.traverse(o => { if (o.isMesh) o.castShadow = false; });
  return { group: g, hand };
}
