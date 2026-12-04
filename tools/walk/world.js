/* «Путь домой»: холл ЖК → лестница → площадка → дверь → тёплая квартира → кухня ASD.
   Единая сцена three.js; камера, свет и дверь управляются временем t (офлайн-рендер в кадры). */
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../../assets/vendor/jsm/geometries/RoundedBoxGeometry.js';
import * as TX from './tex.js';
import { buildKitchen, STYLES } from './kitchen.js';
import { buildHall } from './hall.js';
import { leafGeo } from './props.js';
import { sampleCam, exposureAt, doorAt, weights, DUR, HERO } from './path.js';

const V3 = THREE.Vector3;
export { STYLES };

export const ROOM = {
  X0: -8.8, X1: -0.7, Z0: -9.2, Z1: -3.8, H: 2.8, FL: 3.0,
  islandX0: -7.4, islandX1: -4.4, islandZ0: -7.65, islandZ1: -6.65,
  win: { z0: -8.0, z1: -4.4, y0: 0.08, y1: 2.5 }, door: { z: -4.7, w: 0.95, h: 2.1 }
};

function BX(w, h, d, period = 0) { // коробка с UV в метрах / period
  const g = new THREE.BoxGeometry(w, h, d);
  if (period) {
    const uv = g.attributes.uv, sz = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * sz[f][0] / period, uv.getY(i) * sz[f][1] / period); }
  }
  return g;
}

export async function buildWorld(renderer, { W = 1280, H = 720 } = {}) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0d0b0a');
  const cam = new THREE.PerspectiveCamera(58, W / H, 0.05, 120);
  const mats = [];
  const reg = m => { mats.push(m); return m; };
  const M = o => reg(new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.85, metalness: 0, envMapIntensity: 0.9 }, o)));
  const P = o => reg(new THREE.MeshPhysicalMaterial(Object.assign({ roughness: 0.4, metalness: 0, envMapIntensity: 0.9 }, o)));
  const add = (geo, mat, x, y, z, parent = scene, cast = true, recv = true) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = recv; parent.add(m); return m; };
  const T = (c, rep, opt) => { const t = TX.tex(c, opt); t.repeat.set(rep, rep); return t; };
  const glow = (hex, k = 2.2) => new THREE.MeshBasicMaterial({ color: new THREE.Color(hex).multiplyScalar(k), toneMapped: true });

  /* ---------- Окружение для отражений: мягкий тёплый интерьер ---------- */
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  { const room = new THREE.Mesh(new THREE.BoxGeometry(20, 10, 20), new THREE.MeshBasicMaterial({ color: '#C9B8A2', side: THREE.BackSide })); envScene.add(room);
    const lamp = (x, y, z, w, h, c, k) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); envScene.add(m); };
    lamp(-9, 3, 0, 6, 5, '#FFE9C8', 10); lamp(0, 9.5, 0, 8, 8, '#FFF1DC', 4); lamp(9, 1, 3, 4, 3, '#FFD9AE', 3); lamp(0, 2, -9.5, 8, 2, '#FFE2BC', 2.5); }
  scene.environment = pm.fromScene(envScene, 0.02).texture;

  /* ---------- Свет ---------- */
  const hemi = new THREE.HemisphereLight('#FFEBD2', '#8A6A4C', 0.5); scene.add(hemi);
  const sun = new THREE.DirectionalLight('#FFD8A6', 0); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.025;
  Object.assign(sun.shadow.camera, { left: -7, right: 7, top: 5, bottom: -5, near: 1, far: 60 }); scene.add(sun, sun.target);
  const lamps = [0, 1, 2, 3, 4, 5].map(() => { const l = new THREE.PointLight('#FFD7A0', 0, 8, 1.6); scene.add(l); return l; });
  const spot = new THREE.SpotLight('#FFE0B5', 0, 22, 0.9, 0.8, 1.4); spot.castShadow = true; spot.shadow.mapSize.set(2048, 2048); spot.shadow.bias = -0.0004; spot.shadow.normalBias = 0.03; scene.add(spot, spot.target);

  /* ======================== КВАРТИРА ======================== */
  const apt = new THREE.Group(); apt.name = 'apt'; apt.position.y = ROOM.FL; scene.add(apt);
  const { X0, X1, Z0, Z1, H: RH, win, door } = ROOM;
  const plasterT = T(TX.plaster('#EBE0CF'), 1 / 2.0);
  const wallMat = M({ map: plasterT, roughness: 0.92 });
  const accentWall = M({ map: T(TX.plaster('#D9C7AE'), 1 / 2.0), roughness: 0.92 });
  const floorMat = P({ map: T(TX.oakFloor(), 1 / 2.4), roughness: 0.46, clearcoat: 0.28, clearcoatRoughness: 0.35, color: '#FFF4E8' });
  const ceilMat = M({ color: '#F4EEE4', roughness: 0.95 });
  const aw = (w, h, d, x, y, z, mat = wallMat) => add(BX(w, h, d, 1), mat, x, y, z, apt, true, true);
  const T0 = 0.2;
  { // пол и потолок
    const fg = new THREE.PlaneGeometry(X1 - X0, Z1 - Z0); fg.rotateX(-Math.PI / 2); const uv = fg.attributes.uv, p = fg.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 20, p.getZ(i) + 20);
    add(fg, floorMat, (X0 + X1) / 2, 0, (Z0 + Z1) / 2, apt, false, true);
    const cg = fg.clone(); cg.rotateX(Math.PI); add(cg, ceilMat, (X0 + X1) / 2, RH, (Z0 + Z1) / 2, apt, false, true);
  }
  // стены: север — сплошная; юг — окно маленькое по центру? (простая); запад — большое окно; восток — дверь
  aw(X1 - X0 + 2 * T0, RH, T0, (X0 + X1) / 2, RH / 2, Z0 - T0 / 2);
  aw(X1 - X0 + 2 * T0, RH, T0, (X0 + X1) / 2, RH / 2, Z1 + T0 / 2, accentWall);
  { // запад: проём окна
    const xw = X0 - T0 / 2;
    aw(T0, RH, win.z0 - Z0, xw, RH / 2, (Z0 + win.z0) / 2); aw(T0, RH, Z1 - win.z1, xw, RH / 2, (win.z1 + Z1) / 2);
    aw(T0, win.y0, win.z1 - win.z0, xw, win.y0 / 2, (win.z0 + win.z1) / 2); aw(T0, RH - win.y1, win.z1 - win.z0, xw, (RH + win.y1) / 2, (win.z0 + win.z1) / 2);
  }
  { // восток: проём двери
    const xe = X1 + T0 / 2, dz0 = door.z - door.w / 2, dz1 = door.z + door.w / 2;
    aw(T0, RH, dz0 - Z0, xe, RH / 2, (Z0 + dz0) / 2); aw(T0, RH, Z1 - dz1, xe, RH / 2, (dz1 + Z1) / 2); aw(T0, RH - door.h, door.w, xe, (RH + door.h) / 2, door.z);
  }
  // плинтус
  const baseM = M({ color: '#F6F1E8', roughness: 0.5 });
  add(BX(X1 - X0, 0.09, 0.02), baseM, (X0 + X1) / 2, 0.045, Z1 - 0.01, apt, false, true);
  add(BX(X1 - X0, 0.09, 0.02), baseM, (X0 + X1) / 2, 0.045, Z0 + 0.01, apt, false, true);
  add(BX(0.02, 0.09, Z1 - Z0), baseM, X1 - 0.01, 0.045, (Z0 + Z1) / 2, apt, false, true);
  // окно: тонкие тёмно-бронзовые профили
  const frameM = M({ color: '#2B2724', roughness: 0.4, metalness: 0.5 });
  { const wz = (win.z0 + win.z1) / 2, wl = win.z1 - win.z0, wh = win.y1 - win.y0, fx = X0 + 0.03;
    add(BX(0.06, 0.06, wl), frameM, fx, win.y0 + 0.03, wz, apt); add(BX(0.06, 0.06, wl), frameM, fx, win.y1 - 0.03, wz, apt);
    [win.z0 + 0.03, win.z1 - 0.03, win.z0 + wl / 3, win.z0 + 2 * wl / 3].forEach(z => add(BX(0.06, wh, 0.06), frameM, fx, (win.y0 + win.y1) / 2, z, apt));
    add(BX(0.06, 0.05, wl), frameM, fx, 1.05, wz, apt);
    const glass = P({ color: '#FFFFFF', roughness: 0.02, transparent: true, opacity: 0.08, envMapIntensity: 1.3, depthWrite: false }); const gl = add(BX(0.01, wh - 0.1, wl - 0.1), glass, fx, (win.y0 + win.y1) / 2, wz, apt, false, false); gl.renderOrder = 4;
    // вид из окна — яркая плоскость (не освещается), чтобы окно «светилось»
    const view = new THREE.Mesh(new THREE.PlaneGeometry(40, 20), new THREE.MeshBasicMaterial({ map: TX.tex(TX.outside(2048, 1024), { rep: false }), toneMapped: false, color: '#ffffff' })); view.position.set(X0 - 18, 1.7, wz - 1); view.rotation.y = Math.PI / 2; apt.add(view);
    // подоконник-полка и ручка
    add(BX(0.18, 0.03, wl + 0.1), M({ color: '#F1ECE3', roughness: 0.5 }), X0 + 0.08, 0.5, wz, apt, true, true);
  }
  // шторы: лёгкий лён у окна, с мягкими складками
  const curtainMat = M({ map: T(TX.fabric('#F1EADC', 512, 4), 2), color: '#fff', roughness: 1, transparent: true, opacity: 0.88, side: THREE.DoubleSide });
  function curtain(z0, z1, x = X0 + 0.26, h = RH - 0.06, folds = 9, amp = 0.05) {
    const g = new THREE.PlaneGeometry(z1 - z0, h, 90, 4); const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = (p.getX(i) / (z1 - z0) + 0.5); p.setZ(i, Math.sin(u * folds * Math.PI * 2) * amp + Math.sin(u * folds * 4.3) * amp * 0.25); }
    g.computeVertexNormals(); g.rotateY(Math.PI / 2);
    const m = new THREE.Mesh(g, curtainMat); m.position.set(x, h / 2 + 0.03, (z0 + z1) / 2); m.castShadow = true; m.receiveShadow = true; apt.add(m); return m;
  }
  curtain(win.z0 - 0.75, win.z0 + 0.2); curtain(win.z1 - 0.2, win.z1 + 0.8);
  add(BX(0.03, 0.03, win.z1 - win.z0 + 2.0), M({ color: '#2B2724', metalness: 0.6, roughness: 0.4 }), X0 + 0.28, RH - 0.04, (win.z0 + win.z1) / 2 + 0.03, apt, false, false);

  // потолок: встроенные споты и тонкая тень-ниша вдоль кухни
  const spots = [];
  for (let x = -7.8; x < -1; x += 1.5) for (const z of [-8.3, -5.9, -4.5]) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.05, 20), glow('#FFE2B8', 3.5)); d.rotation.x = Math.PI / 2; d.position.set(x, RH - 0.001, z); apt.add(d); spots.push(d); }
  // входная дверь (створка с петлями на южной стороне, открывается внутрь)
  const doorG = new THREE.Group(); doorG.name = 'DOOR'; doorG.position.set(X1 + 0.02, 0, door.z - door.w / 2 + 0.02); apt.add(doorG);
  const dLeaf = add(BX(0.045, door.h - 0.02, door.w - 0.04, 1.2), P({ color: '#5A3C28', roughness: 0.4, clearcoat: 0.35 }), 0, (door.h - 0.02) / 2, (door.w - 0.04) / 2, doorG);
  add(BX(0.06, 0.012, 0.16), new THREE.MeshStandardMaterial({ color: '#C9A66B', metalness: 1, roughness: 0.28 }), -0.05, 1.02, (door.w - 0.04) - 0.1, doorG);
  add(BX(0.2, 0.02, 0.02), new THREE.MeshStandardMaterial({ color: '#C9A66B', metalness: 1, roughness: 0.28 }), -0.09, 1.02, (door.w - 0.04) - 0.17, doorG);
  // наличники
  { const fm = M({ color: '#F4EFE6', roughness: 0.5 }); const dz0 = door.z - door.w / 2, dz1 = door.z + door.w / 2;
    add(BX(0.03, door.h + 0.06, 0.07), fm, X1 - 0.01, (door.h + 0.06) / 2, dz0 - 0.035, apt); add(BX(0.03, door.h + 0.06, 0.07), fm, X1 - 0.01, (door.h + 0.06) / 2, dz1 + 0.035, apt); add(BX(0.03, 0.07, door.w + 0.14), fm, X1 - 0.01, door.h + 0.035, door.z, apt); }

  /* ---------- кухня ASD ---------- */
  const K = buildKitchen({ scene: apt, add, M, P, BX, ROOM });
  const kStyle = i => K.setStyle(i);

  /* ---------- мебель гостиной ---------- */
  const leafMats = ['#4F7A3E', '#5E8A46', '#6A9650', '#527F40'].map(c => M({ color: c, roughness: 0.42, side: THREE.DoubleSide }));
  const trunkM = M({ color: '#6B5A48', roughness: 0.85 });
  function plant(x, z, s = 1, y = 0, potC = '#D8D0C2', n = 22) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.scale.setScalar(s); apt.add(g);
    // кашпо: рельефный керамический горшок с поддоном и землёй
    const pp = [[0, 0], [0.13, 0], [0.15, 0.012], [0.175, 0.2], [0.205, 0.4], [0.21, 0.42], [0.195, 0.415], [0.0, 0.4]].map(p => new THREE.Vector2(p[0], p[1]));
    add(new THREE.LatheGeometry(pp, 40), M({ color: potC, roughness: 0.55 }), 0, 0.0, 0, g);
    add(new THREE.CircleGeometry(0.195, 28).rotateX(-Math.PI / 2), M({ color: '#2C2018', roughness: 1 }), 0, 0.39, 0, g, false, false);
    // ствол и ветви
    const h = 0.9 + 0.5 * (n / 22);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.022, h, 10), trunkM); trunk.position.y = 0.39 + h / 2; trunk.castShadow = true; g.add(trunk);
    for (let i = 0; i < n; i++) {
      const t = 0.35 + 0.65 * (i / n), az = i * 2.399 + TX.rnd() * 0.5, y0 = 0.39 + t * h, big = 0.22 + 0.12 * TX.rnd(), tilt = 0.9 + TX.rnd() * 0.7;
      const lg = new THREE.Group(); lg.position.set(0, y0, 0); lg.rotation.y = az; g.add(lg);
      const pet = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.1, 6), trunkM); pet.position.set(0, 0.02, 0.045); pet.rotation.x = 1.15; lg.add(pet);
      const lf = new THREE.Mesh(leafGeo(big, big * 0.68, 0.32, 0.3), leafMats[i % 4]); lf.position.set(0, 0.04, 0.095); lf.rotation.x = tilt; lf.rotation.z = (TX.rnd() - 0.5) * 0.3; lf.castShadow = true; lg.add(lf);
    }
    return g;
  }
  { // диван: серо-бежевый букле у южной стены
    const sx = -5.2, sz = Z1 - 0.52, boucle = M({ map: T(TX.fabric('#BDB2A0', 512, 3), 3), color: '#fff', roughness: 1 });
    const S = new THREE.Group(); S.position.set(sx, 0, sz); S.rotation.y = Math.PI; apt.add(S); // спинка у стены, сиденье смотрит в комнату
    const rb = (w, h, d, x, y, z, r, mat = boucle) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; S.add(m); return m; };
    rb(2.7, 0.18, 1.0, 0, 0.17, 0, 0.04, M({ color: '#3A3026', roughness: 0.6 })); // основание
    rb(2.7, 0.32, 0.98, 0, 0.36, 0.0, 0.05); // рама сиденья
    [-0.84, 0, 0.84].forEach(x => rb(0.86, 0.2, 0.78, x, 0.58, 0.07, 0.08)); // подушки сиденья
    rb(2.7, 0.52, 0.24, 0, 0.74, -0.38, 0.1); // спинка
    [-0.84, 0, 0.84].forEach(x => rb(0.84, 0.44, 0.2, x, 0.86, -0.24, 0.09)); // подушки спинки
    rb(0.2, 0.5, 1.0, -1.38, 0.56, 0, 0.07); rb(0.2, 0.5, 1.0, 1.38, 0.56, 0, 0.07); // подлокотники
    [[-0.95, 0.45, '#C98F58'], [0.95, 0.45, '#7F8D78'], [1.1, 0.5, '#E8DFCF']].forEach(([x, y, c], i) => { const p = rb(0.42, 0.42, 0.13, x * 0.97, 0.96, -0.02 + (i === 2 ? 0.1 : 0), 0.06, M({ map: T(TX.fabric(c, 256, 3), 2), color: '#fff', roughness: 1 })); p.rotation.set(-0.18, (i - 1) * 0.35, (i - 1) * 0.12); });
    // плед на подлокотнике
    const th = rb(0.7, 0.06, 0.44, 1.2, 0.84, 0.18, 0.03, M({ map: T(TX.fabric('#B7835A', 256, 6), 2), color: '#fff', roughness: 1 })); th.rotation.set(0.1, 0.3, -0.35);
  }
  { // журнальный стол (дуб + тёмная ножка), книги, свеча, ваза с сухоцветами
    const tx = -5.0, tz = -5.5, g = new THREE.Group(); g.position.set(tx, 0, tz); apt.add(g);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 48), P({ map: T(TX.woodCanvas('#B28A5E', 512, false), 1), roughness: 0.4, clearcoat: 0.3 })); top.position.y = 0.4; top.castShadow = top.receiveShadow = true; g.add(top);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.38, 36), M({ color: '#26231F', roughness: 0.55 })); base.position.y = 0.19; base.castShadow = true; g.add(base);
    const bk = (w, d, y, c, r) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), M({ color: c, roughness: 0.7 })); b.position.set(-0.1, y, 0.0); b.rotation.y = r; b.castShadow = true; g.add(b); };
    bk(0.3, 0.22, 0.44, '#C9B8A0', 0.2); bk(0.26, 0.2, 0.48, '#7F8D78', 0.05);
    const cand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.07, 20), M({ color: '#F2EADB', roughness: 0.6 })); cand.position.set(0.18, 0.455, 0.1); g.add(cand);
    const fl = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 8), glow('#FFC878', 6)); fl.position.set(0.18, 0.5, 0.1); g.add(fl);
    const vs = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.07, 0.2, 24), P({ color: '#D6C7AE', roughness: 0.4, clearcoat: 0.3 })); vs.position.set(0.1, 0.52, -0.18); vs.castShadow = true; g.add(vs);
    for (let i = 0; i < 9; i++) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.004, 0.55, 5), M({ color: '#B9966B' })); st.position.set(0.1 + (TX.rnd() - 0.5) * 0.1, 0.78, -0.18 + (TX.rnd() - 0.5) * 0.06); st.rotation.set((TX.rnd() - 0.5) * 0.6, 0, (TX.rnd() - 0.5) * 0.6); g.add(st);
      const pf = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M({ color: '#DCC9A0', roughness: 1 })); pf.scale.set(0.6, 1.8, 0.6); pf.position.copy(st.position).add(new V3(st.rotation.z * -0.28, 0.27, st.rotation.x * 0.28)); g.add(pf); }
  }
  { // ковёр: кремовый с узкой каймой
    const [c, g] = TX.cv(1024); g.fillStyle = '#E6DCC9'; g.fillRect(0, 0, 1024, 1024); g.strokeStyle = '#B9A687'; g.lineWidth = 14; g.strokeRect(60, 60, 904, 904); g.lineWidth = 4; g.strokeRect(90, 90, 844, 844);
    for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${TX.rnd() > 0.5 ? '255,255,255' : '90,70,40'},${0.05 * TX.rnd()})`; g.fillRect(TX.rnd() * 1024, TX.rnd() * 1024, 2, 2); }
    const rug = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 2.3), M({ map: TX.tex(c, { rep: false }), roughness: 1 })); rug.rotation.x = -Math.PI / 2; rug.position.set(-5.1, 0.006, -5.3); rug.receiveShadow = true; apt.add(rug);
  }
  { // кресло у окна + торшер + растение
    const g = new THREE.Group(); g.position.set(-7.75, 0, -4.7); g.rotation.y = 1.85; apt.add(g); // спинка к окну, сиденье к журнальному столу
    const cream = M({ map: T(TX.fabric('#E7DFD0', 512, 3), 3), color: '#fff', roughness: 1 });
    const rb = (w, h, d, x, y, z, r) => { const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 5, r), cream); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };
    rb(0.8, 0.22, 0.78, 0, 0.36, 0, 0.1); rb(0.8, 0.5, 0.2, 0, 0.62, -0.32, 0.1); rb(0.18, 0.28, 0.78, -0.4, 0.5, 0, 0.07); rb(0.18, 0.28, 0.78, 0.4, 0.5, 0, 0.07);
    [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]].forEach(([x, z]) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.014, 0.2, 10), M({ color: '#2B2724' })); l.position.set(x, 0.1, z); g.add(l); });
    const fl = new THREE.Group(); fl.position.set(-8.25, 0, -4.15); apt.add(fl);
    const mt = new THREE.MeshStandardMaterial({ color: '#1F1D1B', metalness: 0.7, roughness: 0.4 });
    add(new THREE.CylinderGeometry(0.15, 0.15, 0.02, 24), mt, 0, 0.01, 0, fl); add(new THREE.CylinderGeometry(0.012, 0.012, 1.6, 8), mt, 0, 0.8, 0, fl);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.22, 0.3, 32, 1, true), new THREE.MeshStandardMaterial({ color: '#F0E2C8', emissive: '#FFC980', emissiveIntensity: 1.3, side: THREE.DoubleSide, roughness: 0.9 })); sh.position.y = 1.7; fl.add(sh);
    plant(-8.35, -8.4, 1.15, 0, '#C9BDAA'); plant(-1.15, -3.95, 0.9, 0, '#D4CBBB');
  }
  { // стеллаж с книгами и мелочами у южной стены (восточнее дивана)
    const g = new THREE.Group(); g.position.set(-2.4, 0, Z1 - 0.18); apt.add(g);
    const shelfM = P({ map: T(TX.woodCanvas('#9B7650', 512, true), 1), roughness: 0.5 });
    add(BX(1.6, 2.2, 0.04), shelfM, 0, 1.1, 0.17, g); add(BX(0.04, 2.2, 0.34), shelfM, -0.8, 1.1, 0, g); add(BX(0.04, 2.2, 0.34), shelfM, 0.8, 1.1, 0, g);
    for (let i = 0; i < 6; i++) { add(BX(1.6, 0.03, 0.34), shelfM, 0, 0.05 + i * 0.43, 0, g);
      if (i < 5) { let x = -0.74; const colors = ['#7F8D78', '#C98F58', '#E4DAC8', '#8B5A3C', '#2F4058', '#C9B8A0', '#B36A4C', '#EDE8DD'];
        while (x < 0.55) { const w = 0.03 + TX.rnd() * 0.03, h = 0.22 + TX.rnd() * 0.12; if (TX.rnd() > 0.22) add(BX(w, h, 0.22), M({ color: colors[(TX.rnd() * colors.length) | 0], roughness: 0.7 }), x + w / 2, 0.065 + i * 0.43 + h / 2, 0.0, g); x += w + 0.002; }
        if (i % 2 === 0) add(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 20), P({ color: '#E8E0D0', roughness: 0.4 }), 0.66, 0.065 + i * 0.43 + 0.08, 0.02, g); } }
  }
  { // картины над диваном: три рамы с мягкой абстракцией
    const mk = (w, h, x, y, pal, z = Z1 - 0.03) => { const [c, g] = TX.cv(256); g.fillStyle = pal[0]; g.fillRect(0, 0, 256, 256); pal.slice(1).forEach((col, i) => { g.fillStyle = col; g.beginPath(); g.arc(70 + i * 70, 120 + (i % 2) * 40, 60 - i * 10, 0, 7); g.fill(); });
      const fr = add(BX(w + 0.05, h + 0.05, 0.03), M({ color: '#1F1D1B', roughness: 0.5 }), x, y, z, apt); add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: TX.tex(c, { rep: false }), roughness: 0.9 }), x, y, z - 0.02, apt, false, false).rotation.y = Math.PI; };
    mk(0.7, 0.95, -6.35, 1.55, ['#E9DCC4', '#C98F58', '#A9B39B']); mk(0.9, 0.65, -5.2, 1.72, ['#D9C7AE', '#8E9B87', '#B36A4C']); mk(0.6, 0.85, -4.05, 1.52, ['#EADFCB', '#7F8D78', '#D6A96F']);
  }
  { // обеденная группа у дверей кухни: круглый стол, 4 стула, подвес
    const dx = -2.2, dz = -7.1, g = new THREE.Group(); g.position.set(dx, 0, dz); apt.add(g);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.58, 0.04, 56), P({ map: T(TX.woodCanvas('#B28A5E', 512, false), 1), roughness: 0.42, clearcoat: 0.25 })); top.position.y = 0.74; top.castShadow = top.receiveShadow = true; g.add(top);
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.2, 0.72, 32), M({ color: '#26231F', roughness: 0.5 })); col.position.y = 0.36; col.castShadow = true; g.add(col);
    const seatM = M({ map: T(TX.fabric('#CFC3AE', 256, 3), 2), color: '#fff', roughness: 1 }), legM = M({ color: '#B28A5E', roughness: 0.5 });
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + 0.5, c = new THREE.Group(); c.position.set(Math.cos(a) * 0.78, 0, Math.sin(a) * 0.78); c.rotation.y = -a - Math.PI / 2; g.add(c);
      const s = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.06, 0.44, 3, 0.025), seatM); s.position.y = 0.46; s.castShadow = true; c.add(s);
      const b = new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.34, 0.05, 3, 0.02), seatM); b.position.set(0, 0.72, -0.2); b.rotation.x = -0.12; b.castShadow = true; c.add(b);
      [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].forEach(([x, z]) => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.44, 8), legM); l.position.set(x, 0.22, z); c.add(l); }); }
    const ts = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.07, 0.01, 28), M({ color: '#E8E1D3' })); ts.position.set(0.1, 0.765, 0.05); g.add(ts);
    // подвес-купол над столом
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.28, 36, 18, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#C9A66B', metalness: 0.8, roughness: 0.35, side: THREE.DoubleSide })); sh.position.set(0, RH - 0.8, 0); g.add(sh);
    const bb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 10), glow('#FFD7A0', 4)); bb.position.set(0, RH - 0.82, 0); g.add(bb);
    add(new THREE.CylinderGeometry(0.004, 0.004, 0.8, 6), M({ color: '#222' }), 0, RH - 0.4, 0, g, false, false);
  }
  // консоль у восточной стены вдоль севера и растение
  { const g = new THREE.Group(); g.position.set(-1.05, 0, -8.2); apt.add(g);
    add(BX(0.4, 0.04, 1.3), P({ map: T(TX.woodCanvas('#A27C54', 512, false), 1), roughness: 0.45 }), 0, 0.78, 0, g); [[-0.15, -0.55], [0.15, -0.55], [-0.15, 0.55], [0.15, 0.55]].forEach(([x, z]) => add(BX(0.025, 0.76, 0.025), M({ color: '#1F1D1B', metalness: 0.5, roughness: 0.4 }), x, 0.38, z, g));
    plant(-1.05, -8.75, 0.7, 0.8, '#E3DACB', 14); const ml = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 20), M({ color: '#F2EADB', emissive: '#FFC980', emissiveIntensity: 0.8 })); ml.position.set(0, 0.95, 0.3); g.add(ml); }

  /* ======================== ХОЛЛ + ЛЕСТНИЦА + ПЛОЩАДКА ======================== */
  const hall = buildHall({ scene, THREE, M, P, add, T, TX, BX, glow, plant: (...a) => { const g = new THREE.Group(); return g; }, ROOM });

  /* ---------- Свет по пространствам: фиксированные лампы, яркость = вес пространства ---------- */
  const LAMPS = [ // [x,y,z, space, intensity, distance, color]
    [0.0, 2.7, 3.2, 'hall', 7, 8, '#FFD9A8'], [0.0, 2.7, -1.2, 'hall', 7, 8, '#FFD9A8'], [0.0, 2.7, -6.0, 'hall', 6, 8, '#FFD9A8'],
    [1.2, 3.6, -11.8, 'stair', 5, 9, '#EAF1E6'], [0.4, 2.8, -10.0, 'stair', 3, 6, '#FFE0B8'],
    [0.7, 5.6, -7.2, 'lobby', 5, 7, '#FFDDB0'], [0.7, 5.6, -4.2, 'lobby', 4, 6, '#FFDDB0'],
    [-5.9, 5.0, -7.15, 'apt', 3.4, 7, '#FFD7A0'], [-3.2, 4.7, -5.5, 'apt', 2.4, 7, '#FFD7A0'], [-8.0, 4.4, -4.5, 'apt', 1.8, 6, '#FFD7A0']
  ];
  lamps.length = 0; // перезаписываем исходные 6
  LAMPS.forEach(([x, y, z, sp, k, d, c]) => { const l = new THREE.PointLight(c, 0, d, 1.7); l.position.set(x, y, z); l.userData = { sp, k }; scene.add(l); lamps.push(l); });
  scene.children.filter(o => o.isPointLight && !o.userData.sp).forEach(o => scene.remove(o));
  // базовые envMapIntensity всех материалов, чтобы масштабировать по пространствам
  const envMats = new Set(); scene.traverse(o => { if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { if (m && 'envMapIntensity' in m) { if (m.userData.env0 === undefined) m.userData.env0 = m.envMapIntensity; envMats.add(m); } }); });
  const ENV = { hall: 0.5, stair: 0.7, lobby: 0.45, apt: 1.0 };
  const HEMI = { hall: 0.18, stair: 0.3, lobby: 0.2, apt: 0.22 };
  const photo = { t: 0 };
  function setTime(t) {
    const c = sampleCam(t); cam.position.set(...c.pos); cam.fov = c.fov; cam.aspect = W / H; cam.lookAt(...c.target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
    const w = weights(t);
    lamps.forEach(l => { l.intensity = l.userData.k * w[l.userData.sp]; });
    hemi.intensity = Object.keys(w).reduce((a, k) => a + HEMI[k] * w[k], 0);
    const env = Object.keys(w).reduce((a, k) => a + ENV[k] * w[k], 0); envMats.forEach(m => { m.envMapIntensity = m.userData.env0 * env; });
    sun.intensity = 3.0 * w.apt; sun.position.set(-30, 8.6, 9.5); sun.target.position.set(-4.5, 3.0, -6.5);
    doorG.rotation.y = -doorAt(t);
    renderer.toneMappingExposure = exposureAt(t);
    return { w, cam: c };
  }
  return { scene, cam, apt, K, hall, hemi, sun, lamps, spot, mats, kStyle, ROOM, glow, spots, setTime, doorG };
}
