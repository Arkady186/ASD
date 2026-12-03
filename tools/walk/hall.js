/* Холл по фото ЖК, лестничная клетка с окном и площадка перед дверью квартиры.
   Пол холла — зеркальный: под ним строится «отражённая» копия (без освещения), пол полупрозрачный. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../../assets/vendor/jsm/geometries/RoundedBoxGeometry.js';
import * as TX from './tex.js';
import { leafGeo } from './props.js';

export const HALL = { X0: -2.2, X1: 2.2, Z0: -9.0, Z1: 5.5, H: 3.0 };
export const STAIR = { X0: -0.5, X1: 2.2, Z0: -13.2, Z1: -9.0, H: 6.0, f1x0: 0.95, f1x1: 2.2, f2x0: -0.5, f2x1: 0.7, riser: 1 / 6, tread: 0.28 };
export const UP = { X0: -0.5, X1: 2.2, Z0: -9.2, Z1: -3.0, Y: 3.0, H: 3.0 };

export function buildHall({ scene, M, P, T, glow }) {
  const root = new THREE.Group(); root.name = 'hall'; scene.add(root);
  const mirror = new THREE.Group(); mirror.name = 'hall-mirror'; mirror.scale.y = -1; scene.add(mirror);
  const lights = {}; // эмиссивные элементы для управления яркостью

  const tex = {
    marble: T(TX.hallMarble(), 1 / 2.4), stone: T(TX.travertine(), 1 / 1.2), slats: T(TX.slats(), 1 / 1.0),
    plaster: T(TX.plaster('#E6DBCB'), 1 / 2.0)
  };
  /* материалы: обычные и «зеркальные» (самосветящиеся, затемнённые) */
  const mk = {
    stone: [M({ map: tex.stone, roughness: 0.62, color: '#E9E5DD' }), new THREE.MeshBasicMaterial({ map: tex.stone, color: '#8A8176' })],
    slats: [M({ map: tex.slats, roughness: 0.5 }), new THREE.MeshBasicMaterial({ map: tex.slats, color: '#6E655A' })],
    ceil: [M({ color: '#F2EBDF', roughness: 0.9 }), new THREE.MeshBasicMaterial({ color: '#8D857A' })],
    plaster: [M({ map: tex.plaster, roughness: 0.9 }), new THREE.MeshBasicMaterial({ map: tex.plaster, color: '#8A8176' })],
    dark: [M({ color: '#2A2724', roughness: 0.5, metalness: 0.5 }), new THREE.MeshBasicMaterial({ color: '#2A2724' })],
    bronze: [new THREE.MeshStandardMaterial({ color: '#4A423A', metalness: 1, roughness: 0.32, envMapIntensity: 1.3 }), new THREE.MeshBasicMaterial({ color: '#3A332C' })],
    wood: [M({ map: tex.slats, roughness: 0.45, color: '#fff' }), new THREE.MeshBasicMaterial({ map: tex.slats, color: '#6E655A' })]
  };
  const led = (hex, k) => glow(hex, k);
  const LED = led('#FFD9A0', 2.4), LEDW = led('#FFE6C2', 3.4);
  const pick = (m, mir) => mir ? (Array.isArray(m) ? m[1] : m) : (Array.isArray(m) ? m[0] : m);

  function box(parent, w, h, d, m, x, y, z, mir, uvp = 1.2, cast = true, recv = true) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (uvp) { const uv = g.attributes.uv, sz = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * sz[f][0] / uvp, uv.getY(i) * sz[f][1] / uvp); } }
    const me = new THREE.Mesh(g, pick(m, mir)); me.position.set(x, y, z); if (!mir) { me.castShadow = cast; me.receiveShadow = recv; } parent.add(me); return me;
  }
  const plane = (parent, w, h, m, x, y, z, ry, mir, rx = 0, uvp = 1.2) => { const pg = new THREE.PlaneGeometry(w, h); if (uvp) { const uv = pg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / uvp, uv.getY(i) * h / uvp); } const me = new THREE.Mesh(pg, pick(m, mir)); me.position.set(x, y, z); me.rotation.set(rx, ry, 0); if (!mir) me.receiveShadow = true; parent.add(me); return me; };

  const { X0, X1, Z0, Z1, H } = HALL;
  const hallLen = Z1 - Z0, hallMid = (Z0 + Z1) / 2;
  /* ---------- общая часть: холл ---------- */
  function hallSection(P0, mir) {
    // стены (камень)
    plane(P0, hallLen, H, mk.stone, X0, H / 2, hallMid, Math.PI / 2, mir); // левая (смотрит на +x)
    plane(P0, hallLen, H, mk.stone, X1, H / 2, hallMid, -Math.PI / 2, mir); // правая
    // потолок
    const cg = new THREE.PlaneGeometry(X1 - X0, hallLen); cg.rotateX(Math.PI / 2); const cm = new THREE.Mesh(cg, pick(mk.ceil, mir)); cm.position.set(0, H, hallMid); if (!mir) cm.receiveShadow = true; P0.add(cm);
    // чёрные линейные светильники-щели вдоль холла
    [-0.95, 0.95].forEach(x => { box(P0, 0.12, 0.04, hallLen - 3, mk.dark, x, H - 0.02, hallMid + 0.5, mir, 0); const s = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.01, hallLen - 3.2), LEDW); s.position.set(x, H - 0.045, hallMid + 0.5); P0.add(s); });
    for (let z = 4.5; z > -8; z -= 1.6) [-0.6, 0.6].forEach(x => { const d = new THREE.Mesh(new THREE.CircleGeometry(0.05, 18), LEDW); d.rotation.x = Math.PI / 2; d.position.set(x * 2.2, H - 0.003, z); P0.add(d); });
    // тёплые карнизные светодиоды: вдоль левой и правой стен под потолком и в дальнем «колодце»
    [X0 + 0.04, X1 - 0.04].forEach(x => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, hallLen - 0.5), LED); s.position.set(x, H - 0.05, hallMid); P0.add(s); });
    // левая стена: почтовые ящики
    const mb = TX.cv(1024, 512), g = mb[1]; g.fillStyle = '#26231F'; g.fillRect(0, 0, 1024, 512);
    const cols = 8, rows = 6, cw = 1024 / cols, rh = 512 / rows; g.strokeStyle = '#0B0A09'; g.lineWidth = 3; g.font = '600 26px sans-serif'; g.fillStyle = '#8B8378';
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { g.strokeRect(i * cw + 3, j * rh + 3, cw - 6, rh - 6); g.fillText(String(101 + i * 3 + j), i * cw + 12, j * rh + 32); g.fillStyle = '#C9C3B8'; g.fillRect(i * cw + cw - 28, j * rh + rh / 2, 16, 4); g.fillStyle = '#8B8378'; }
    const mbT = TX.tex(mb[0], { rep: false });
    const mbm = mir ? new THREE.MeshBasicMaterial({ map: mbT, color: '#6E655A' }) : M({ map: mbT, roughness: 0.4, metalness: 0.5 });
    const mbp = new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.5), mbm); mbp.position.set(X0 + 0.04, 1.65, 1.2); mbp.rotation.y = Math.PI / 2; P0.add(mbp);
    box(P0, 0.1, 0.9, 4.2, mk.wood, X0 + 0.06, 0.45, 1.2, mir, 1.0); // деревянный цоколь
    const s1 = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 4.2), LED); s1.position.set(X0 + 0.1, 0.92, 1.2); P0.add(s1); // подсветка снизу
    // рейки
    [[-0.5, 1.0], [-3.3, 1.0], [-4.6, 0.9]].forEach(([z, w]) => box(P0, 0.08, H - 0.0, w, mk.slats, X0 + 0.04, H / 2, z, mir, 1.0));
    // вывеска
    const logo = TX.cv(1024, 512); const lg = logo[1]; lg.fillStyle = 'rgba(0,0,0,0)'; lg.clearRect(0, 0, 1024, 512); lg.fillStyle = '#2E2A26'; lg.font = '700 150px Georgia, serif'; lg.textAlign = 'center'; lg.fillText('ОКТЯБРЬ', 512, 270); lg.font = '500 70px Georgia, serif'; lg.fillText('ПАРК', 512, 370);
    lg.strokeStyle = '#2E2A26'; lg.lineWidth = 8; lg.beginPath(); lg.moveTo(512, 60); lg.quadraticCurveTo(450, 140, 512, 210); lg.quadraticCurveTo(574, 140, 512, 60); lg.stroke();
    const lp = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.95), mir ? new THREE.MeshBasicMaterial({ map: TX.tex(logo[0], { rep: false }), transparent: true, color: '#7A7268' }) : new THREE.MeshStandardMaterial({ map: TX.tex(logo[0], { rep: false }), transparent: true, roughness: 0.6, color: '#fff' })); lp.position.set(X0 + 0.045, 1.95, 4.2); lp.rotation.y = Math.PI / 2; P0.add(lp);
    // правая стена: лифты
    [[2.2, 1.0], [0.6, 1.0]].forEach(([z, w]) => {
      box(P0, 0.12, 2.75, w + 0.4, mk.bronze, X1 - 0.06, 1.375, z - 0.2 * 0, mir, 0, false, true);
      box(P0, 0.03, 2.35, w - 0.05, mk.bronze, X1 - 0.14, 1.18, z, mir, 0, false, true);
      const gp = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 2.3), new THREE.MeshBasicMaterial({ color: '#0A0908' })); gp.position.set(X1 - 0.16, 1.17, z); gp.rotation.y = -Math.PI / 2; P0.add(gp);
      [z - w / 2 - 0.2, z + w / 2 + 0.2].forEach(zz => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.75, 0.02), LED); s.position.set(X1 - 0.13, 1.4, zz); P0.add(s); });
    });
    const sign = TX.cv(512, 1024), sg = sign[1]; sg.fillStyle = '#2E2A26'; sg.font = '600 380px Georgia, serif'; sg.textAlign = 'center'; sg.fillText('1', 256, 330); sg.font = '500 56px Georgia, serif'; sg.fillText('этаж', 256, 400);
    sg.font = '500 44px sans-serif'; sg.textAlign = 'left'; ['← 101 — 110', '111 — 120 →', '121 — 130 →', '131 — 140 →'].forEach((t, i) => sg.fillText(t, 40, 540 + i * 100));
    const sgp = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 1.24), mir ? new THREE.MeshBasicMaterial({ map: TX.tex(sign[0], { rep: false }), transparent: true, color: '#7A7268' }) : new THREE.MeshStandardMaterial({ map: TX.tex(sign[0], { rep: false }), transparent: true, roughness: 0.7 })); sgp.position.set(X1 - 0.02, 1.7, -2.2); sgp.rotation.y = -Math.PI / 2; P0.add(sgp);
    [[-1.3, 0.3], [-3.2, 0.3]].forEach(([z]) => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.9, 0.02), LED); s.position.set(X1 - 0.03, 1.5, z); P0.add(s); });
    box(P0, 0.08, H, 0.9, mk.slats, X1 - 0.04, H / 2, -4.5, mir, 1.0);
    // торцевая стена z=Z0: слева от двери, над дверью, между дверью и проёмом лестницы (x 0.9..2.2 открыт)
    plane(P0, 0.75, H, mk.stone, -1.825, H / 2, Z0, 0, mir);
    plane(P0, 1.0, H - 2.1, mk.stone, -0.95, H - (H - 2.1) / 2, Z0, 0, mir);
    plane(P0, 1.35, H, mk.stone, 0.225, H / 2, Z0, 0, mir);
    // дверь (тёмная сталь + узкое стекло)
    box(P0, 1.0, 2.1, 0.06, mk.dark, -0.95, 1.05, Z0 + 0.03, mir, 0);
    const gl = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.8), new THREE.MeshBasicMaterial({ color: '#8FA29A' })); gl.position.set(-0.95, 1.45, Z0 + 0.065); P0.add(gl);
  }

  // мрамор пола: отражающая плоскость (прозрачная) над зеркальной копией
  const floorMat = new THREE.MeshPhysicalMaterial({ map: tex.marble, roughness: 0.14, clearcoat: 0.7, clearcoatRoughness: 0.1, transparent: true, opacity: 0.74, envMapIntensity: 1.1, color: '#E7E3DB', depthWrite: false });
  hallSection(root, false); hallSection(mirror, true);
  // в обеих секциях последняя plane — «пол»; удалим её, создав отдельный пол
  const fg = new THREE.PlaneGeometry(X1 - X0, hallLen); fg.rotateX(-Math.PI / 2); { const uv = fg.attributes.uv, p = fg.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 10, p.getZ(i) + 10); }
  const floor = new THREE.Mesh(fg, floorMat); floor.position.set(0, 0, hallMid); floor.receiveShadow = true; floor.renderOrder = 2; root.add(floor);
  // непрозрачная тёмная подложка пола (чтобы не просвечивало ничего лишнего)
  // коврик у входа и решётка
  { const [c, g] = TX.cv(256); g.fillStyle = '#2F2C2A'; g.fillRect(0, 0, 256, 256); for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(255,255,255,${0.05 * TX.rnd()})`; g.fillRect(TX.rnd() * 256, TX.rnd() * 256, 2, 2); }
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.9), M({ map: TX.tex(c, { rep: false }), roughness: 1 })); mat.rotation.x = -Math.PI / 2; mat.position.set(0, 0.006, 5.0); mat.receiveShadow = true; root.add(mat); }

  /* скамья, столик, растения */
  { const g = new THREE.Group(); g.position.set(X0 + 0.5, 0, -2.5); root.add(g);
    const seat = new THREE.Mesh(new RoundedBoxGeometry(1.5, 0.12, 0.5, 4, 0.05), M({ map: T(TX.fabric('#C9B494', 512, 3), 2), color: '#fff', roughness: 1 })); seat.position.y = 0.42; seat.castShadow = true; g.add(seat);
    [[-0.65, 0], [0.65, 0]].forEach(([x]) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.36, 0.4), M({ color: '#1F1D1B', metalness: 0.6 })); l.position.set(x, 0.18, 0); g.add(l); });
    const book = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.03, 0.2), M({ color: '#E8DFCF' })); book.position.set(-0.4, 0.5, 0); g.add(book);
    const tb = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.03, 32), M({ color: '#1F1D1B', metalness: 0.6, roughness: 0.4 })); tb.position.set(0.0, 0.5, 0.65); tb.userData.t = 1; g.add(tb);
    [0, 2.1, 4.2].forEach(a => { const l = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5, 6), M({ color: '#1F1D1B' })); l.position.set(Math.cos(a) * 0.15, 0.25, 0.65 + Math.sin(a) * 0.15); g.add(l); }); }
  const leafM = [M({ color: '#4F7A3E', roughness: 0.55, side: THREE.DoubleSide }), M({ color: '#648A47', roughness: 0.55, side: THREE.DoubleSide })];
  const trunkM = M({ color: '#6B5A48', roughness: 0.85 });
  const leafM2 = ['#4F7A3E', '#5E8A46', '#6A9650', '#527F40'].map(c => M({ color: c, roughness: 0.42, side: THREE.DoubleSide }));
  function leafPlant(parent, cx, cy, cz, n, h, size) { // ствол + крупные листья с черенками
    const g = new THREE.Group(); g.position.set(cx, cy, cz); parent.add(g);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.01 * size, 0.02 * size, h, 8), trunkM); trunk.position.y = h / 2; g.add(trunk);
    for (let i = 0; i < n; i++) {
      const t = 0.3 + 0.7 * (i / n), az = i * 2.399 + TX.rnd() * 0.5, big = (0.2 + 0.12 * TX.rnd()) * size, tilt = 0.9 + TX.rnd() * 0.7;
      const lg = new THREE.Group(); lg.position.set(0, t * h, 0); lg.rotation.y = az; g.add(lg);
      const lf = new THREE.Mesh(leafGeo(big, big * 0.68, 0.32, 0.3), leafM2[i % 4]); lf.position.set(0, 0.0, 0.05 * size); lf.rotation.x = tilt; lf.castShadow = true; lg.add(lf);
    }
    return g;
  }
  function plant(x, z, s, n = 30, potC = '#26231F') {
    const g = new THREE.Group(); g.position.set(x, 0, z); g.scale.setScalar(s); root.add(g);
    const pot = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.5), M({ color: potC, roughness: 0.5, metalness: 0.3 })); pot.position.y = 0.275; pot.castShadow = true; g.add(pot);
    leafPlant(g, 0, 0.55, 0, Math.round(n * 0.6), 1.15, 1.0);
  }
  plant(X0 + 0.5, -3.55, 1.0); plant(X0 + 0.45, 4.9, 1.5, 44); plant(X1 - 0.4, 5.0, 1.2, 36);

  /* ---------- лестничная клетка ---------- */
  const S = STAIR, riser = S.riser, tread = S.tread;
  const core = new THREE.Group(); core.name = 'core'; scene.add(core);
  const stairMat = M({ map: T(TX.travertine(512), 1 / 1.0), roughness: 0.8, color: '#EFE8DC' });
  const nosing = M({ color: '#2A2724', roughness: 0.5 });
  const wallPl = M({ map: tex.plaster, roughness: 0.9, color: '#F2EBDD' });
  const rail = new THREE.MeshStandardMaterial({ color: '#25221F', metalness: 0.8, roughness: 0.35 });
  const glassM = new THREE.MeshPhysicalMaterial({ color: '#E8F2EE', roughness: 0.02, transmission: 0, transparent: true, opacity: 0.18, envMapIntensity: 1.4, depthWrite: false });
  // стены: левая x=-0.5, правая x=2.2, задняя z=-13.2, потолок y=6
  const bxuv = (w, h, d, p = 1.2) => { const g = new THREE.BoxGeometry(w, h, d); const uv = g.attributes.uv, sz = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * sz[f][0] / p, uv.getY(i) * sz[f][1] / p); } return g; };
  const cm = (w, h, d, x, y, z, m = wallPl) => { const me = new THREE.Mesh(bxuv(w, h, d), m); me.position.set(x, y, z); me.castShadow = me.receiveShadow = true; core.add(me); return me; };
  // правая стена (с проёмом? нет) — сплошная; левая — сплошная; задняя — с окном
  cm(0.2, S.H, S.Z1 - S.Z0, S.X1 + 0.1, S.H / 2, (S.Z0 + S.Z1) / 2); cm(0.2, S.H, S.Z1 - S.Z0, S.X0 - 0.1, S.H / 2, (S.Z0 + S.Z1) / 2);
  { // окно: большой световой проём на задней стене над первой площадкой
    const win = { x0: -0.2, x1: 1.9, y0: 1.9, y1: 5.2 }; const zb = S.Z0 - 0.1;
    cm(S.X1 - S.X0 + 0.4, win.y0, 0.2, (S.X0 + S.X1) / 2, win.y0 / 2, zb); cm(S.X1 - S.X0 + 0.4, S.H - win.y1, 0.2, (S.X0 + S.X1) / 2, (S.H + win.y1) / 2, zb);
    cm(win.x0 - S.X0 + 0.2, win.y1 - win.y0, 0.2, (S.X0 - 0.2 + win.x0) / 2, (win.y0 + win.y1) / 2, zb); cm(S.X1 + 0.2 - win.x1, win.y1 - win.y0, 0.2, (win.x1 + S.X1 + 0.2) / 2, (win.y0 + win.y1) / 2, zb);
    const fm = new THREE.MeshStandardMaterial({ color: '#2B2724', metalness: 0.5, roughness: 0.4 });
    [win.x0, win.x1, (win.x0 + win.x1) / 2].forEach(x => { const b = new THREE.Mesh(new THREE.BoxGeometry(0.05, win.y1 - win.y0, 0.06), fm); b.position.set(x, (win.y0 + win.y1) / 2, S.Z0 + 0.0); core.add(b); });
    [win.y0, win.y1, (win.y0 + win.y1) / 2].forEach(y => { const b = new THREE.Mesh(new THREE.BoxGeometry(win.x1 - win.x0, 0.05, 0.06), fm); b.position.set((win.x0 + win.x1) / 2, y, S.Z0); core.add(b); });
    const view = new THREE.Mesh(new THREE.PlaneGeometry(130, 65), new THREE.MeshBasicMaterial({ map: TX.tex(TX.outside(2048, 1024), { rep: false }), toneMapped: false })); view.position.set(0.9, 8.2, S.Z0 - 28); view.rotation.y = 0; core.add(view);
  }
  { const cg = new THREE.PlaneGeometry(S.X1 - S.X0, S.Z1 - S.Z0); cg.rotateX(Math.PI / 2); const m = new THREE.Mesh(cg, M({ color: '#F4EEE3' })); m.position.set((S.X0 + S.X1) / 2, S.H, (S.Z0 + S.Z1) / 2); m.receiveShadow = true; core.add(m); }
  { const gf = new THREE.PlaneGeometry(S.X1 - S.X0, S.Z1 - S.Z0); gf.rotateX(-Math.PI / 2); const m = new THREE.Mesh(gf, M({ map: tex.marble, roughness: 0.3, color: '#E9E1D3' })); m.position.set((S.X0 + S.X1) / 2, 0.001, (S.Z0 + S.Z1) / 2); m.receiveShadow = true; core.add(m); }
  { // пол площадки первого этажа: плита и верхняя плита
    cm(S.X1 - S.X0, 0.2, 1.76, (S.X0 + S.X1) / 2, 1.5 - 0.1, S.Z0 + 0.88, stairMat);
  }
  // марш 1: x 1.0..2.2, z от -9.2 вниз к -11.44, ступени на подъём
  const steps = (x0, x1, zStart, dir, y0, n, solidToFloor) => {
    for (let i = 0; i < n; i++) {
      const top = y0 + (i + 1) * riser, z = zStart + dir * (tread * (i + 0.5));
      const bottom = solidToFloor ? 0 : top - 0.34, h = top - bottom;
      cm(x1 - x0, h, tread, (x0 + x1) / 2, bottom + h / 2, z, stairMat);
      cm(x1 - x0, 0.025, 0.045, (x0 + x1) / 2, top - 0.0125, zStart + dir * tread * i + dir * 0.0225, nosing); // тёмный носик ступени
    }
  };
  steps(S.f1x0, S.f1x1, -9.2, -1, 0, 9, true);
  steps(S.f2x0, S.f2x1, -11.44, 1, 1.5, 9, false);
  // перила: поручень + стекло вдоль внутренней стороны маршей
  [[0.9, -9.2, -11.44, 0, 1.5], [0.9, -11.44, -9.2, 1.5, 3.0]].forEach(([x, za, zb, y0, y1]) => {
    const len = Math.hypot(zb - za, y1 - y0), mid = [x, (y0 + y1) / 2 + 0.95, (za + zb) / 2];
    const ang = Math.atan2(y1 - y0, Math.abs(zb - za)) * (zb < za ? 1 : -1);
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, len), rail); hr.position.set(...mid); hr.rotation.x = zb < za ? Math.atan2(y1 - y0, Math.abs(zb - za)) : -Math.atan2(y1 - y0, Math.abs(zb - za)); hr.castShadow = true; core.add(hr);
    const gl = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.8, len), glassM); gl.position.set(x, (y0 + y1) / 2 + 0.5, (za + zb) / 2); gl.rotation.x = hr.rotation.x; gl.renderOrder = 5; core.add(gl);
  });
  // ограждение площадки у окна (стекло) и тонкий поручень по краю верхнего перекрытия
  { const hr = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.0), rail); hr.position.set(0.9, 3.95, -10.2); core.add(hr); const gl = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.8, 2.0), glassM); gl.position.set(0.9, 3.5, -10.2); gl.renderOrder = 5; core.add(gl); }
  { // площадка 1-го пролёта: картина, бра, консоль с растением
    const [c, g] = TX.cv(512, 768); g.fillStyle = '#E9DCC4'; g.fillRect(0, 0, 512, 768); g.fillStyle = '#C98F58'; g.beginPath(); g.arc(250, 300, 150, 0, 7); g.fill(); g.fillStyle = '#8E9B87'; g.beginPath(); g.moveTo(0, 768); g.lineTo(0, 520); g.quadraticCurveTo(260, 420, 512, 560); g.lineTo(512, 768); g.fill(); g.fillStyle = '#6F5440'; g.beginPath(); g.moveTo(0, 768); g.lineTo(0, 640); g.quadraticCurveTo(300, 560, 512, 680); g.lineTo(512, 768); g.fill();
    const fr = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.1, 0.75), M({ color: '#1F1D1B', roughness: 0.5 })); fr.position.set(S.X0 + 0.03, 2.9, -12.2); core.add(fr);
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 1.03), new THREE.MeshStandardMaterial({ map: TX.tex(c, { rep: false }), roughness: 0.9 })); pic.position.set(S.X0 + 0.055, 2.9, -12.2); pic.rotation.y = Math.PI / 2; core.add(pic);
    [-11.55, -12.85].forEach(z => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.26, 16), new THREE.MeshStandardMaterial({ color: '#F5E7CC', emissive: '#FFC47A', emissiveIntensity: 1.8 })); b.position.set(S.X0 + 0.08, 3.25, z); core.add(b); });
    const cons = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.04, 0.9), M({ map: tex.slats, roughness: 0.5 })); cons.position.set(S.X0 + 0.17, 2.1, -12.2); core.add(cons);
    [[-0.1, -0.4], [-0.1, 0.4]].forEach(([x, z]) => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.58, 0.02), M({ color: '#1F1D1B', metalness: 0.5 })); l.position.set(S.X0 + 0.17 + x * 0, 1.8, -12.2 + z); core.add(l); });
    leafPlant(core, S.X0 + 0.17, 2.4, -12.2, 9, 0.35, 0.55);
    const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.08, 0.16, 20), M({ color: '#E3DACB', roughness: 0.6 })); pot.position.set(S.X0 + 0.17, 2.2, -12.2); core.add(pot);
  }

  /* ---------- этаж 2: площадка перед квартирой ---------- */
  const up = new THREE.Group(); up.name = 'up'; scene.add(up);
  const Ux0 = UP.X0, Ux1 = UP.X1, Uz0 = UP.Z0, Uz1 = UP.Z1, Uy = UP.Y, UH = UP.H;
  const ucm = (w, h, d, x, y, z, m = mk.stone[0]) => { const me = new THREE.Mesh(bxuv(w, h, d), m); me.position.set(x, y, z); me.castShadow = me.receiveShadow = true; up.add(me); return me; };
  { // пол: тот же мрамор, не зеркальный (слегка глянцевый)
    const fgu = new THREE.PlaneGeometry(Ux1 - Ux0, Uz1 - Uz0); fgu.rotateX(-Math.PI / 2); const uv = fgu.attributes.uv, p = fgu.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 10, p.getZ(i) + 10);
    const f = new THREE.Mesh(fgu, new THREE.MeshPhysicalMaterial({ map: tex.marble, roughness: 0.22, clearcoat: 0.6, clearcoatRoughness: 0.15, color: '#F3EBDD', envMapIntensity: 1.0 })); f.position.set((Ux0 + Ux1) / 2, Uy + 0.002, (Uz0 + Uz1) / 2); f.receiveShadow = true; up.add(f); }
  // стены: восток (x=2.2) камень + двери соседей; юг z=-3.0 камень; запад x=-0.5: стена квартиры (камень + рейки вокруг двери)
  ucm(0.2, UH, Uz1 - Uz0, Ux1 + 0.1, Uy + UH / 2, (Uz0 + Uz1) / 2); ucm(Ux1 - Ux0 + 0.4, UH, 0.2, (Ux0 + Ux1) / 2, Uy + UH / 2, Uz1 + 0.1);
  { // запад: проём в двери квартиры в плоскости x=-0.5 (дверь квартиры сама в стене квартиры, здесь просто камень с проёмом)
    const dz = ROOM_DOOR.z, dw = ROOM_DOOR.w; const z0 = Uz0, z1 = Uz1;
    ucm(0.2, UH, (dz - dw / 2) - z0, Ux0 - 0.1, Uy + UH / 2, (z0 + dz - dw / 2) / 2); ucm(0.2, UH, z1 - (dz + dw / 2), Ux0 - 0.1, Uy + UH / 2, (dz + dw / 2 + z1) / 2); ucm(0.2, UH - ROOM_DOOR.h, dw, Ux0 - 0.1, Uy + (UH + ROOM_DOOR.h) / 2, dz);
    // дубовые рейки-обрамление вокруг двери
    box(up, 0.05, UH, 0.6, mk.slats, Ux0 + 0.025, Uy + UH / 2, dz - dw / 2 - 0.45, false, 1.0); box(up, 0.05, UH, 0.6, mk.slats, Ux0 + 0.025, Uy + UH / 2, dz + dw / 2 + 0.45, false, 1.0);
    // табличка «47»
    const nm = TX.cv(256, 256), ng = nm[1]; ng.fillStyle = '#C9A66B'; ng.font = '700 150px Georgia, serif'; ng.textAlign = 'center'; ng.textBaseline = 'middle'; ng.fillText('47', 128, 135);
    const np = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({ map: TX.tex(nm[0], { rep: false }), transparent: true })); np.position.set(Ux0 + 0.055, Uy + 1.62, dz - dw / 2 - 0.2); np.rotation.y = Math.PI / 2; up.add(np);
    // бра
    [dz - dw / 2 - 0.45, dz + dw / 2 + 0.45].forEach(z => { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.3, 18), new THREE.MeshStandardMaterial({ color: '#F5E7CC', emissive: '#FFC47A', emissiveIntensity: 1.8 })); b.position.set(Ux0 + 0.1, Uy + 1.9, z); up.add(b); });
    // коврик у двери
    const mat = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.6), M({ color: '#4A423A', roughness: 1 })); mat.rotation.x = -Math.PI / 2; mat.rotation.z = Math.PI / 2; mat.position.set(Ux0 + 0.45, Uy + 0.008, dz); up.add(mat);
  }
  { // потолок площадки + световые щели и споты
    const cg = new THREE.PlaneGeometry(Ux1 - Ux0, Uz1 - Uz0); cg.rotateX(Math.PI / 2); const m = new THREE.Mesh(cg, M({ color: '#F2EBDF' })); m.position.set((Ux0 + Ux1) / 2, Uy + UH, (Uz0 + Uz1) / 2); m.receiveShadow = true; up.add(m);
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.01, Uz1 - Uz0 - 1.0), LEDW); s.position.set((Ux0 + Ux1) / 2, Uy + UH - 0.01, (Uz0 + Uz1) / 2); up.add(s);
    for (let z = -8.0; z < -3.2; z += 1.2) { const d = new THREE.Mesh(new THREE.CircleGeometry(0.05, 18), LEDW); d.rotation.x = Math.PI / 2; d.position.set(0.1, Uy + UH - 0.003, z); up.add(d); }
    // вертикальные тёплые линии света на восточной стене
    [-7.2, -5.8, -4.4].forEach(z => { const s2 = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.7, 0.03), LED); s2.position.set(Ux1 - 0.03, Uy + 1.35, z); up.add(s2); });
    // торцевая стена площадки: деревянный акцент, консоль с лампой и растением
    box(up, 1.6, UH, 0.06, mk.slats, 0.85, Uy + UH / 2, Uz1 - 0.03, false, 1.0); // рейки на торцевой стене
    [0.0, 1.7].forEach(x => { const s = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.7, 0.02), LED); s.position.set(x, Uy + 1.4, Uz1 - 0.02); up.add(s); });
    const ct = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.05, 0.32), M({ color: '#E8DFCF', roughness: 0.5 })); ct.position.set(0.85, Uy + 0.78, Uz1 - 0.2); up.add(ct); [-0.5, 0.5].forEach(x => { const l = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.76, 0.28), M({ color: '#1F1D1B', metalness: 0.5 })); l.position.set(0.85 + x, Uy + 0.38, Uz1 - 0.2); up.add(l); });
    const lamp = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.26, 24), new THREE.MeshStandardMaterial({ color: '#F5E7CC', emissive: '#FFC47A', emissiveIntensity: 1.5 })); lamp.position.set(0.5, Uy + 0.96, Uz1 - 0.2); up.add(lamp);
    leafPlant(up, 1.2, Uy + 1.0, Uz1 - 0.2, 10, 0.42, 0.55);
    const pot2 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.09, 0.2, 20), M({ color: '#26231F', roughness: 0.5 })); pot2.position.set(1.2, Uy + 0.9, Uz1 - 0.2); up.add(pot2);
    // двери соседей
    [-7.0, -5.0].forEach(z => box(up, 0.05, 2.1, 0.95, mk.dark, Ux1 - 0.03, Uy + 1.05, z, false, 0));
  }
  function h_end() {} 
  { // стена-ограждение у лестничного проёма на втором этаже: стекло + поручень (z=-9.0 .. )
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 1.4), rail); hr.position.set(0.9, Uy + 0.95, -9.0 + 0.0 - 0.0); hr.rotation.y = 0; hr.scale.set(1, 1, 1); up.add(hr); }

  return { root, mirror, core, up, floorMat, tex, LED, LEDW, lights };
}

// размеры двери квартиры (должны совпадать с ROOM.door)
const ROOM_DOOR = { z: -4.7, w: 0.95, h: 2.1 };
