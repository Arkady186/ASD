/* Живые люди для сцены: скелетные модели (MakeHuman, CC0) + библиотека движений.
   Ходьба, переноска, жесты, замер, планшет, монтаж; взгляд, моргание, наведение руки на цель. */
import * as THREE from 'three';
import { GLTFLoader } from './vendor/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from './vendor/jsm/libs/meshopt_decoder.module.js';

const BASE = new URL('./people/', import.meta.url).href;
const V3 = THREE.Vector3, Q = THREE.Quaternion;
export const WALK_SPEED = 1.1; // м/с — совпадает с шагом в клипе walk

let loaderP = null;
function loader() {
  if (!loaderP) { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); loaderP = l; }
  return loaderP;
}
const loadGLB = (name) => new Promise((res, rej) => loader().load(BASE + name + '.glb' + (window.__PV ?? '?v=1'), res, undefined, rej));

function restOf(root) {
  const m = new Map();
  root.traverse(o => { if (o.isBone || o.name) m.set(o.name, { q: o.quaternion.clone(), p: o.position.clone() }); });
  return m;
}

/* перенос движения со скелета-образца на скелет конкретного человека (разные пропорции) */
function retarget(clip, libRest, rest, scale) {
  const tracks = [];
  const inv = new Q(), tmp = new Q(), out = new Q();
  for (const t of clip.tracks) {
    const dot = t.name.lastIndexOf('.'), node = t.name.slice(0, dot), prop = t.name.slice(dot + 1);
    const lr = libRest.get(node), cr = rest.get(node);
    if (!lr || !cr) continue;
    if (prop === 'quaternion') {
      inv.copy(lr.q).invert();
      const v = new Float32Array(t.values.length);
      for (let i = 0; i < t.values.length; i += 4) {
        tmp.set(t.values[i], t.values[i + 1], t.values[i + 2], t.values[i + 3]);
        out.copy(cr.q).multiply(inv).multiply(tmp);
        v[i] = out.x; v[i + 1] = out.y; v[i + 2] = out.z; v[i + 3] = out.w;
      }
      tracks.push(new THREE.QuaternionKeyframeTrack(t.name, t.times, v));
    } else if (prop === 'position') {
      const v = new Float32Array(t.values.length);
      for (let i = 0; i < t.values.length; i += 3) {
        v[i] = cr.p.x + (t.values[i] - lr.p.x) * scale;
        v[i + 1] = cr.p.y + (t.values[i + 1] - lr.p.y) * scale;
        v[i + 2] = cr.p.z + (t.values[i + 2] - lr.p.z) * scale;
      }
      tracks.push(new THREE.VectorKeyframeTrack(t.name, t.times, v));
    }
  }
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

let libCache = null;
async function loadLib() {
  if (!libCache) libCache = loadGLB('anims').then(g => ({ clips: g.animations, rest: restOf(g.scene), scene: g.scene }));
  return libCache;
}

const SKIN_FIX = (m, hi) => {
  m.roughness = 0.56; m.metalness = 0; m.envMapIntensity = 0.9;
  // мягкий «подкожный» ореол
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>',
      `#include <lights_fragment_end>
       { float nv = clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0);
         float rim = pow(1.0 - nv, 3.0);
         reflectedLight.indirectDiffuse += vec3(0.55, 0.16, 0.08) * rim * 0.22 * diffuseColor.rgb; }`);
  };
  m.customProgramCacheKey = () => 'skinfix';
};

export class Person {
  constructor(gltf, lib, kind) {
    this.kind = kind;
    this.g = new THREE.Group();                 // позиция/поворот ставит сцена
    this.model = gltf.scene; this.g.add(this.model);
    this.model.traverse(o => {
      if (o.isSkinnedMesh) { o.frustumCulled = false; o.castShadow = true; o.receiveShadow = true; }
      if (o.isMesh) {
        const m = o.material, n = (m.name || '');
        if (/skin/.test(n)) SKIN_FIX(m);
        else if (/_eye$/.test(n)) { const pm = new THREE.MeshPhysicalMaterial({ map: m.map, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.4 }); pm.name = n; o.material = pm; o.castShadow = false; }
        else if (/short|bob|hair|long|ponytail/.test(n)) { m.alphaTest = 0.42; m.alphaToCoverage = true; m.transparent = false; m.side = THREE.DoubleSide; m.roughness = 0.5; m.envMapIntensity = 0.8; }
        else if (/eyebrow|eyelash/.test(n)) { m.alphaTest = 0.4; m.alphaToCoverage = true; m.transparent = false; m.side = THREE.DoubleSide; o.castShadow = false; }
        else if (/teeth/.test(n)) { o.castShadow = false; m.roughness = 0.3; }
        else { m.roughness = Math.max(m.roughness, 0.8); m.side = THREE.DoubleSide; m.envMapIntensity = 0.7; }
      }
    });
    this.bones = new Map(); this.model.traverse(o => { if (o.isBone) this.bones.set(o.name, o); });
    this.model.updateMatrixWorld(true);
    const rest = restOf(this.model); this.rest = rest;
    const rp = rest.get('root').p, lp = lib.rest.get('root').p;
    const head = this.bones.get('head'), foot = this.bones.get('foot_L');
    this.height = head ? head.getWorldPosition(new V3()).y + 0.12 : 1.75;
    const scale = this.height / 1.88;
    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const c of lib.clips) this.actions[c.name] = this.mixer.clipAction(retarget(c, lib.rest, rest, scale));
    this.cur = null; this.curName = '';
    // нейтральная ориентация «вперёд» для головы
    this.headFwd = new V3(0, 0, 1).applyQuaternion(head.getWorldQuaternion(new Q()).invert());
    this.look = { target: new V3(), w: 0, wTarget: 0, max: 1.0, cur: new V3() };
    this.aim = { bone: null, end: null, target: new V3(), w: 0, wTarget: 0, cur: new V3() };
    this.blinkT = 1 + Math.random() * 3; this.blink = 0;
    this.yaw = 0; this.yawTarget = 0;
    this.speed = 1;
    this.g.visible = false;
    this._ov = ['neck02', 'head', 'upperarm01_L', 'upperarm01_R', 'lowerarm01_L', 'lowerarm01_R', 'wrist_L', 'wrist_R', 'oculi01_L', 'oculi01_R', 'oculi02_L', 'oculi02_R'].filter(n => this.bones.has(n));
    this.hold = { mode: null, w: 0, wt: 0, C: new V3(), N: new V3(), D: new V3(), X: new V3() };
    this._initHands();
    this.play('idle', 0);
  }
  _initHands() {
    this.fing = []; this.wr = []; this.hT = Math.random() * 50; this.busy = 0; this.sp = { L: { p: new V3(), v: 0, init: false }, R: { p: new V3(), v: 0, init: false } };
    for (const s of ['L', 'R']) {
      const ph0 = Math.random() * 6.28;
      for (let fi = 1; fi <= 5; fi++) for (let j = 1; j <= 3; j++) {
        const b = this.bones.get(`finger${fi}-${j}_${s}`); if (!b) continue;
        this.fing.push({ b, fi, j, s, ph: ph0 + fi * 0.9 + j * 0.35 });
        this._ov.push(b.name);
      }
      for (const n of ['wrist_' + s, 'lowerarm01_' + s]) { const b = this.bones.get(n); if (b) { this.wr.push({ b, s, ph: Math.random() * 6.28, f: n[0] === 'w' ? 1 : 0.5 }); this._ov.push(n); } }
    }
  }
  _hands(dt) {
    this.hT += dt;
    const t = this.hT, tmp = this._tq || (this._tq = new Q()), eu = this._te || (this._te = new THREE.Euler()), wp = this._tp || (this._tp = new V3());
    // насколько «активны» кисти: скорость запястий + режим клипа
    let act = 0;
    for (const s of ['L', 'R']) {
      const S = this.sp[s]; this.handWorld(s, wp);
      if (S.init && dt > 1e-4) S.v += (Math.min(2.5, wp.distanceTo(S.p) / dt) - S.v) * Math.min(1, dt * 6);
      S.p.copy(wp); S.init = true; act = Math.max(act, Math.min(1, S.v / 1.2));
    }
    const talky = /talk|wow|point|measure|tablet|install/.test(this.curName) ? 0.55 : 0;
    this.busy += (Math.max(act, talky) - this.busy) * Math.min(1, dt * 3);
    const amp = FING.amp * (0.075 + 0.11 * this.busy);
    for (const f of this.fing) {
      const thumb = f.fi === 1, cas = thumb ? 0 : (f.fi - 2) * 0.045;                    // расслабленная «лесенка» изгиба: указательный → мизинец
      const slow = Math.sin(t * (0.45 + 0.1 * f.fi) + f.ph) * 0.6 + Math.sin(t * (1.15 + 0.17 * f.fi) + f.ph * 1.7) * 0.4;
      const wave = Math.sin(t * 2.3 - f.fi * 0.7 + (f.s === 'L' ? 0 : 1.3)) * this.busy;   // «перебор» пальцами при жестах
      const jw = f.j === 1 ? 0.8 : f.j === 2 ? 1 : 0.75;
      let d = cas * jw + (thumb ? 0.25 : 0.42) * this.hold.w * (f.s === 'R' && this.hold.mode === 'L' ? 0 : 1) * jw + amp * (thumb ? 0.6 : 1) * jw * (slow + 0.6 * wave) - 0.12 * this.busy * (f.j === 1 ? 1 : 0.6);
      f.b.quaternion.multiply(tmp.setFromAxisAngle(FING.axis, FING.sign * d));
      if (FING.spread && !thumb && f.j === 1) f.b.quaternion.multiply(tmp.setFromAxisAngle(FING.spreadAxis, FING.spread * (f.fi - 3.5) * (0.4 + this.busy)));
    }
    for (const w of this.wr) {
      const a = (0.35 + 0.65 * this.busy) * w.f;
      eu.set(Math.sin(t * 0.71 + w.ph) * 0.07 * a, Math.sin(t * 0.53 + w.ph * 1.3) * 0.05 * a, Math.sin(t * 0.93 + w.ph * 0.7) * 0.08 * a);
      w.b.quaternion.multiply(tmp.setFromEuler(eu));
    }
  }
  play(name, fade = 0.35, ts = 1) {
    if (this.curName === name) { this.cur.timeScale = ts; return; }
    const a = this.actions[name]; if (!a) return;
    a.reset(); a.setEffectiveTimeScale(ts); a.setEffectiveWeight(1);
    if (this.cur && fade > 0) { a.fadeIn(fade); this.cur.fadeOut(fade); } else if (this.cur) this.cur.stop();
    a.play(); this.cur = a; this.curName = name;
    if (fade === 0 && name !== 'idle') a.time = Math.random() * a.getClip().duration * 0.0;
  }
  setPhase(f) { if (this.cur) this.cur.time = f * this.cur.getClip().duration; }
  lookAt(v, w = 1, max = 1.0) { if (v) { this.look.target.copy(v); this.look.max = max; } this.look.wTarget = v ? w : 0; }
  aimArm(side, v, w = 1) {
    if (!v) { this.aim.wTarget = 0; return; }
    this.aim.bone = 'upperarm01_' + side; this.aim.end = 'wrist_' + side; this.aim.target.copy(v); this.aim.wTarget = w;
  }
  handWorld(side, out = new V3()) { const b = this.bones.get('wrist_' + side); return b ? b.getWorldPosition(out) : out.copy(this.g.position); }
  boneWorld(name, out = new V3()) { const b = this.bones.get(name); return b ? b.getWorldPosition(out) : out.copy(this.g.position); }
  headWorld(out = new V3()) { return this.boneWorld('head', out); }

  update(dt) {
    // повернуть корпус к yawTarget плавно
    let d = this.yawTarget - this.yaw; d = Math.atan2(Math.sin(d), Math.cos(d));
    this.yaw += d * Math.min(1, dt * 7); this.g.rotation.y = this.yaw;
    // сбросить переопределяемые кости к покою (если клип их не трогает)
    for (const n of this._ov) { const r = this.rest.get(n); this.bones.get(n).quaternion.copy(r.q); }
    this.mixer.update(dt);
    this.g.updateMatrixWorld(true);
    const L = this.look; L.w += (L.wTarget - L.w) * Math.min(1, dt * 4); L.cur.lerp(L.target, Math.min(1, dt * 6));
    const A = this.aim; A.w += (A.wTarget - A.w) * Math.min(1, dt * 8); A.cur.lerp(A.target, Math.min(1, dt * 10));
    if (A.w > 0.01 && A.bone) this._aimArm(A);
    if (L.w > 0.01) this._look(L);
    this._blink(dt);
    this._hold(dt);
    this._hands(dt);
  }
  // планшет в руках: 'both' — двумя руками, 'L' — на левой ладони (правая занята рулеткой), null — отпустить
  holdTablet(mode) { if (mode) this.hold.mode = mode; this.hold.wt = mode ? 1 : 0; }
  tabletPose(pos, quat) {
    const H = this.hold; pos.copy(H.C).addScaledVector(H.N, 0.026);
    quat.setFromRotationMatrix(new THREE.Matrix4().makeBasis(H.X, H.N, H.D));   // планшет: x — ширина, y — толщина, z — высота
  }
  _hold(dt) {
    const H = this.hold; H.w += (H.wt - H.w) * Math.min(1, dt * 5);
    if (H.w < 0.01 || !H.mode) return;
    const B = n => this.bones.get(n), wp = (n, o = new V3()) => B(n).getWorldPosition(o);
    const sL = wp('upperarm01_L'), sR = wp('upperarm01_R'), up = new V3(0, 1, 0);
    const out = sL.clone().sub(sR); out.y = 0; out.normalize();                  // от правого плеча к левому
    const fwd = new V3().crossVectors(out, up).normalize();                       // вперёд от груди
    if (fwd.dot(new V3(0, 0, 1).applyQuaternion(this.g.quaternion)) < 0) fwd.negate();
    const mid = sL.clone().add(sR).multiplyScalar(0.5);
    const tilt = 0.62;                                                            // наклон экрана к лицу
    H.D.copy(fwd).multiplyScalar(Math.cos(tilt)).addScaledVector(up, Math.sin(tilt)).normalize();  // «дальний» край приподнят
    H.N.copy(up).multiplyScalar(Math.cos(tilt)).addScaledVector(fwd, -Math.sin(tilt)).normalize(); // нормаль экрана — к лицу
    H.X.crossVectors(H.N, H.D).normalize();
    const one = H.mode === 'L';
    H.C.copy(mid).addScaledVector(up, -0.34).addScaledVector(fwd, 0.3);
    if (one) H.C.addScaledVector(out, 0.1);
    const sides = one ? ['L'] : ['L', 'R'];
    for (const s of sides) {
      const o = s === 'L' ? out : out.clone().negate();
      const contact = one ? H.C.clone().addScaledVector(H.D, -0.02) : H.C.clone().addScaledVector(o, 0.085).addScaledVector(H.D, -0.03);
      const palmDir = H.D.clone().addScaledVector(o, one ? 0 : -0.35).normalize();   // пальцы вперёд-вверх, чуть внутрь
      const T = contact.addScaledVector(H.N, -0.02).addScaledVector(palmDir, -0.075);  // запястье чуть позади центра ладони
      const S = s === 'L' ? sL : sR;
      const pole = S.clone().addScaledVector(up, -1).addScaledVector(o, 0.45).addScaledVector(fwd, -0.25);
      this._ik2(s, T, pole, H.w);
      this._orientPalm(s, palmDir, o, H.w);
    }
  }
  _ik2(s, T, pole, w) {
    const u = this.bones.get('upperarm01_' + s), l = this.bones.get('lowerarm01_' + s), wr = this.bones.get('wrist_' + s);
    const S = u.getWorldPosition(new V3()), E = l.getWorldPosition(new V3()), W = wr.getWorldPosition(new V3());
    const a = E.distanceTo(S), b = W.distanceTo(E);
    const toT = T.clone().sub(S), d = Math.min(Math.max(toT.length(), 0.05), a + b - 1e-3), dir = toT.normalize();
    const ca = Math.min(1, Math.max(-1, (a * a + d * d - b * b) / (2 * a * d))), sa = Math.sqrt(1 - ca * ca);
    const pv = pole.clone().sub(S); pv.addScaledVector(dir, -pv.dot(dir)).normalize();
    const Ed = S.clone().addScaledVector(dir, a * ca).addScaledVector(pv, a * sa);
    const q1 = new Q().slerp(new Q().setFromUnitVectors(E.clone().sub(S).normalize(), Ed.sub(S).normalize()), w);
    this._setWorld(u, q1.multiply(u.getWorldQuaternion(new Q())));
    l.getWorldPosition(E); wr.getWorldPosition(W);
    const Td = S.clone().addScaledVector(dir, d);
    const q2 = new Q().slerp(new Q().setFromUnitVectors(W.clone().sub(E).normalize(), Td.sub(E).normalize()), w);
    this._setWorld(l, q2.multiply(l.getWorldQuaternion(new Q())));
  }
  _orientPalm(s, dWant, outW, w) {
    const wr = this.bones.get('wrist_' + s), P = n => this.bones.get(n + '_' + s).getWorldPosition(new V3());
    const W = wr.getWorldPosition(new V3());
    const d = P('finger3-1').sub(W).normalize(), a = P('finger2-1').sub(P('finger5-1'));
    a.addScaledVector(d, -a.dot(d)).normalize();
    const aW = outW.clone().addScaledVector(dWant, -outW.dot(dWant)).normalize();   // ладонь вверх: указательный — к наружному краю
    const m0 = new THREE.Matrix4().makeBasis(d, a, new V3().crossVectors(d, a));
    const m1 = new THREE.Matrix4().makeBasis(dWant, aW, new V3().crossVectors(dWant, aW));
    const r = new Q().setFromRotationMatrix(m1.multiply(m0.transpose()));
    this._setWorld(wr, new Q().slerp(r, w).multiply(wr.getWorldQuaternion(new Q())));
  }
  _setWorld(bone, qw) {
    const pq = bone.parent.getWorldQuaternion(new Q()).invert();
    bone.quaternion.copy(pq.multiply(qw)); bone.updateMatrixWorld(true);
  }
  _look(L) {
    const neck = this.bones.get('neck02'), head = this.bones.get('head');
    const hp = head.getWorldPosition(new V3());
    const want = L.cur.clone().sub(hp).normalize();
    const f = this.headFwd.clone().applyQuaternion(head.getWorldQuaternion(new Q())).normalize();
    const full = new Q().setFromUnitVectors(f, want);
    // ограничение угла
    const ang = 2 * Math.acos(Math.min(1, Math.abs(full.w)));
    const k = Math.min(1, L.max / Math.max(ang, 1e-4)) * L.w;
    const dq = new Q().slerp(full, k);
    const dn = new Q().slerp(dq, 0.35), dh = new Q().slerp(dq, 0.65);
    this._setWorld(neck, dn.multiply(neck.getWorldQuaternion(new Q())));
    this._setWorld(head, dh.multiply(head.getWorldQuaternion(new Q())));
  }
  _aimArm(A) {
    const up = this.bones.get(A.bone), end = this.bones.get(A.end);
    const sp = up.getWorldPosition(new V3()), ep = end.getWorldPosition(new V3());
    const cur = ep.sub(sp).normalize(), want = A.cur.clone().sub(sp).normalize();
    const dq = new Q().slerp(new Q().setFromUnitVectors(cur, want), A.w);
    this._setWorld(up, dq.multiply(up.getWorldQuaternion(new Q())));
  }
  _blink(dt) {
    this.blinkT -= dt;
    if (this.blinkT < 0) { this.blink = 1; this.blinkT = 2.2 + Math.random() * 3.6; }
    if (this.blink > 0) {
      this.blink = Math.max(0, this.blink - dt * 7.5);
      const k = Math.sin(this.blink * Math.PI);            // 0..1..0
      for (const s of ['L', 'R']) {
        const up = this.bones.get('oculi01_' + s), lo = this.bones.get('oculi02_' + s);
        if (up) up.quaternion.multiply(new Q().setFromAxisAngle(EYE_AXIS, -EYE_UP * k));
        if (lo) lo.quaternion.multiply(new Q().setFromAxisAngle(EYE_AXIS, EYE_LO * k));
      }
    }
  }
  dispose() { this.mixer.stopAllAction(); }
}
export const FING = { axis: new V3(1, 0, 0), sign: 1, amp: 1, spread: 0.07, spreadAxis: new V3(0, 0, 1) };
export function setFingers(o) { if (o.axis) FING.axis.copy(o.axis); if (o.sign != null) FING.sign = o.sign; if (o.amp != null) FING.amp = o.amp; if (o.spread != null) FING.spread = o.spread; if (o.spreadAxis) FING.spreadAxis.copy(o.spreadAxis); }
export const EYE_AXIS = new V3(1, 0, 0); export let EYE_UP = 0.5, EYE_LO = 0.15;
export function setBlink(axis, up, lo) { EYE_AXIS.copy(axis); EYE_UP = up; EYE_LO = lo; }

export async function loadPeople(names = ['client', 'measurer', 'inst1', 'inst2']) {
  const lib = await loadLib();
  const gl = await Promise.all(names.map(n => loadGLB(n)));
  const out = {};
  names.forEach((n, i) => { out[n] = new Person(gl[i], lib, n); });
  return out;
}
