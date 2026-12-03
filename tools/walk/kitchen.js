/* Кухня ASD для фильма: нижние модули, острова, пеналы, верхние шкафы, техника.
   Фасады собираются из трёх материалов (низ / верх / остров) — их меняют 10 стилей. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../../assets/vendor/jsm/geometries/RoundedBoxGeometry.js';
import { tex, rnd, marbleCanvas, woodCanvas } from './tex.js';
import { speckCanvas, concreteCanvas, frameCanvas } from '../../assets/apartment3d.js';
import { coffeeMachine, utensilCrock } from './props.js';

const V3 = THREE.Vector3;

/* ---------- 10 стилей ---------- */
/* kind: gloss / matt / paint / wood / frame / woodframe */
export const STYLES = [
  { id: 'white-gloss', name: 'Белый глянец', sub: 'AGT панели · белый камень', low: ['gloss', '#F1F0EC'], up: ['gloss', '#F1F0EC'], isl: null, top: 'stone', hl: '#C9A66B' },
  { id: 'sage', name: 'Шалфей и дуб', sub: 'Эмаль · столешница дуб', low: ['paint', '#8E9B87'], up: ['paint', '#E9E4D8'], isl: null, top: 'oak', hl: '#B9965C' },
  { id: 'graphite', name: 'Графит', sub: 'AGT глянец · тёмный камень', low: ['gloss', '#3A3C40'], up: ['gloss', '#3A3C40'], isl: null, top: 'dark', hl: '#D1B07A' },
  { id: 'oak', name: 'Натуральный дуб', sub: 'ЛДСП · белый камень', low: ['wood', '#C2A27E'], up: ['wood', '#C2A27E'], isl: ['matt', '#EDEBE6'], top: 'stone', hl: '#2B2B2C' },
  { id: 'navy', name: 'Глубокий синий', sub: 'Эмаль · белый камень', low: ['paint', '#2F4058'], up: ['paint', '#EDE8DD'], isl: ['paint', '#2F4058'], top: 'stone', hl: '#C9A66B' },
  { id: 'terra', name: 'Терракота', sub: 'Эмаль · дуб', low: ['paint', '#B36A4C'], up: ['paint', '#EDE4D6'], isl: null, top: 'oak', hl: '#2B2B2C' },
  { id: 'cappuccino', name: 'Капучино', sub: 'Плёнка ПВХ с рамкой · белый камень', low: ['frame', '#C9B49A'], up: ['frame', '#C9B49A'], isl: ['frame', '#EEECE7'], top: 'stone', hl: '#B08D57' },
  { id: 'walnut', name: 'Орех и белый', sub: 'ЛДСП · тёмный камень', low: ['wood', '#6F5440'], up: ['matt', '#EDEBE6'], isl: null, top: 'dark', hl: '#C9A66B' },
  { id: 'greymatt', name: 'Серый бархат', sub: 'AGT матовые · белый камень', low: ['matt', '#8D9094'], up: ['matt', '#8D9094'], isl: ['matt', '#4A4B4D'], top: 'stone', hl: '#2B2B2C' },
  { id: 'massiv', name: 'Дуб в рамке', sub: 'Рамочные фасады · столешница дуб', low: ['woodframe', '#B5946E'], up: ['woodframe', '#B5946E'], isl: ['matt', '#E8E2D4'], top: 'oak', hl: '#6F5440' }
];

const TOP_SPEC = {
  stone: { kind: 'marble', color: '#EFECE6', vein: '140,135,130' },
  dark: { kind: 'speck', color: '#2C2D30' },
  oak: { kind: 'wood', color: '#B99874' }
};

export function buildKitchen(ctx) {
  const { scene, add, M, P, BX, ROOM } = ctx;
  const g = new THREE.Group(); g.name = 'kitchen'; scene.add(g);

  /* материалы-«слоты» */
  const slot = () => new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.5, metalness: 0, envMapIntensity: 0.9 });
  const mats = { low: slot(), up: slot(), isl: slot() };
  const topMat = new THREE.MeshPhysicalMaterial({ color: '#fff', roughness: 0.2, clearcoat: 0.4, clearcoatRoughness: 0.2, envMapIntensity: 1.0 });
  const edgeMat = M({ color: '#EDEBE6', roughness: 0.55 });
  const carc = M({ color: '#E9E6DF', roughness: 0.6 });
  const steel = new THREE.MeshStandardMaterial({ color: '#C7C9CB', metalness: 1, roughness: 0.28, envMapIntensity: 1.2 });
  const brass = new THREE.MeshStandardMaterial({ color: '#C9A66B', metalness: 1, roughness: 0.32, envMapIntensity: 1.2 });
  const black = P({ color: '#0E0E10', roughness: 0.1, clearcoat: 1, envMapIntensity: 1.2 });
  const darkGap = M({ color: '#1A1816', roughness: 0.8 });
  const doors = []; // { mesh, slot, w, h, id, face }
  const styleMats = [mats.low, mats.up, mats.isl];

  const GAP = 0.003, FT = 0.019;
  let doorId = 0;

  /* фасад: плоская дверь, UV считаются в мировых координатах, ID/ramp — для карты перекраски */
  function front(parent, slotName, w, h, x, y, z, dir, depthDelay) {
    // dir: 'z+' (смотрит на +z), 'z-' , 'x+', 'x-'
    const geo = new THREE.BoxGeometry(w - GAP * 2, h - GAP * 2, FT);
    const mesh = new THREE.Mesh(geo, [edgeMat, edgeMat, edgeMat, edgeMat, mats[slotName], edgeMat]);
    mesh.castShadow = mesh.receiveShadow = true;
    const id = ++doorId; mesh.userData.door = { id, slot: slotName, w: w - GAP * 2, h: h - GAP * 2, delay: depthDelay };
    mesh.position.set(x, y, z);
    if (dir === 'z-') mesh.rotation.y = Math.PI; else if (dir === 'x+') mesh.rotation.y = Math.PI / 2; else if (dir === 'x-') mesh.rotation.y = -Math.PI / 2;
    parent.add(mesh); doors.push(mesh); return mesh;
  }

  /* корпус модуля: коробка + тёмный цоколь */
  function carcass(x0, x1, y0, y1, z0, z1) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0 - 0.002, y1 - y0, z1 - z0), carc);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); m.castShadow = m.receiveShadow = true; g.add(m); return m;
  }

  const TOP = 0.9, BD = 0.6, PL = 0.1; // высота столешницы, глубина, цоколь
  const Z_N = ROOM.Z0; // северная стена
  const zf = Z_N + BD; // линия фасадов нижней зоны
  const run = [];      // описание модулей по северной стене, x слева направо
  const X0 = ROOM.X0;

  /* нижний модуль на северной стене: фасады смотрят на +z */
  function baseUnit(x0, x1, kind, slotName = 'low') {
    carcass(x0, x1, PL, TOP - 0.04, Z_N, zf - FT);
    const w = x1 - x0, cx = (x0 + x1) / 2, zc = zf - FT / 2;
    const fy0 = PL, fy1 = TOP - 0.04;
    if (kind === 'drawers3') [[fy0, 0.36], [0.36, 0.62], [0.62, fy1]].forEach(([a, b]) => front(g, slotName, w, b - a, cx, (a + b) / 2, zc, 'z+', 0));
    else if (kind === 'drawers2') [[fy0, 0.5], [0.5, fy1]].forEach(([a, b]) => front(g, slotName, w, b - a, cx, (a + b) / 2, zc, 'z+', 0));
    else if (kind === 'door') front(g, slotName, w, fy1 - fy0, cx, (fy0 + fy1) / 2, zc, 'z+', 0);
    else if (kind === 'door2') { front(g, slotName, w / 2, fy1 - fy0, cx - w / 4, (fy0 + fy1) / 2, zc, 'z+', 0); front(g, slotName, w / 2, fy1 - fy0, cx + w / 4, (fy0 + fy1) / 2, zc, 'z+', 0); }
  }
  /* верхний модуль */
  const UY0 = 1.45, UY1 = 2.6, UD = 0.35;
  function upperUnit(x0, x1, kind) {
    carcass(x0, x1, UY0, UY1, Z_N, Z_N + UD - FT);
    const w = x1 - x0, cx = (x0 + x1) / 2, zc = Z_N + UD - FT / 2, h = UY1 - UY0, yc = (UY0 + UY1) / 2;
    if (kind === 'door2') { front(g, 'up', w / 2, h, cx - w / 4, yc, zc, 'z+', 0); front(g, 'up', w / 2, h, cx + w / 4, yc, zc, 'z+', 0); }
    else front(g, 'up', w, h, cx, yc, zc, 'z+', 0);
  }
  /* пенал (колонна): нижняя и верхняя секции */
  function tall(x0, x1, parts) {
    carcass(x0, x1, PL, UY1, Z_N, Z_N + 0.62 - FT);
    const w = x1 - x0, cx = (x0 + x1) / 2, zc = Z_N + 0.62 - FT / 2;
    parts.forEach(([a, b, type]) => {
      if (type === 'oven') {
        const m = new THREE.Mesh(new THREE.BoxGeometry(w - 0.02, b - a, 0.02), black); m.position.set(cx, (a + b) / 2, zc + 0.0); m.castShadow = true; g.add(m);
        const h = new THREE.Mesh(new THREE.BoxGeometry(w * 0.7, 0.014, 0.02), steel); h.position.set(cx, b - 0.06, zc + 0.02); g.add(h);
        const disp = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.03, 0.002), new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFD9A0').multiplyScalar(1.4) })); disp.position.set(cx, a + 0.07, zc + 0.012); g.add(disp);
      } else front(g, 'up', w, b - a, cx, (a + b) / 2, zc, 'z+', 0);
    });
  }

  /* --- северная стена: пеналы, нижние, верхние --- */
  const xs = { fr0: X0, fr1: X0 + 0.72 };
  // холодильник встроенный (фасад в цвет верха)
  tall(X0, X0 + 0.7, [[PL, 1.3, 'door'], [1.3, UY1, 'door']]);
  tall(X0 + 0.7, X0 + 1.3, [[PL, 0.72, 'door'], [0.72, 1.32, 'oven'], [1.32, UY1, 'door']]);
  const bx = X0 + 1.3;
  baseUnit(bx, bx + 0.6, 'drawers3');
  const hobX0 = bx + 0.6;
  baseUnit(hobX0, hobX0 + 0.9, 'drawers2');
  baseUnit(hobX0 + 0.9, hobX0 + 1.5, 'drawers3');
  baseUnit(hobX0 + 1.5, hobX0 + 2.1, 'door');          // посудомойка
  baseUnit(hobX0 + 2.1, hobX0 + 2.7, 'door');
  baseUnit(hobX0 + 2.7, hobX0 + 3.3, 'drawers3');
  const tallE = hobX0 + 3.3;
  tall(tallE, tallE + 0.6, [[PL, 1.2, 'door'], [1.2, UY1, 'door']]);
  const runEnd = tallE + 0.6;
  // верхние модули
  const ux = bx;
  upperUnit(ux, ux + 0.6, 'door');
  const hoodX0 = hobX0, hoodX1 = hobX0 + 0.9;
  upperUnit(hobX0 + 0.9, hobX0 + 1.5, 'door');
  upperUnit(hobX0 + 1.5, hobX0 + 2.1, 'door');
  upperUnit(hobX0 + 2.1, hobX0 + 2.7, 'door');
  upperUnit(hobX0 + 2.7, hobX0 + 3.3, 'door');
  // цоколь
  { const p = new THREE.Mesh(new THREE.BoxGeometry(runEnd - X0, PL, 0.02), M({ color: '#262628', roughness: 0.6 })); p.position.set((X0 + runEnd) / 2, PL / 2, Z_N + BD - 0.07); g.add(p); }
  // столешница + фартук
  const tw = runEnd - 1.3 - X0 - (0); // между пеналами
  const topX0 = bx, topX1 = tallE;
  { const t = new THREE.Mesh(BX(topX1 - topX0, 0.04, BD + 0.02, 1.4), topMat); t.position.set((topX0 + topX1) / 2, TOP - 0.02, Z_N + (BD + 0.02) / 2); t.castShadow = t.receiveShadow = true; g.add(t); }
  { const s = new THREE.Mesh(BX(topX1 - topX0, UY0 - TOP - 0.0, 0.012, 1.4), topMat); s.position.set((topX0 + topX1) / 2, (TOP + UY0) / 2, Z_N + 0.007); s.receiveShadow = true; g.add(s); }
  // подсветка под верхними
  const led = new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFD6A0').multiplyScalar(2.4) });
  { const l = new THREE.Mesh(new THREE.BoxGeometry(topX1 - topX0 - 0.1, 0.006, 0.02), led); l.position.set((topX0 + topX1) / 2, UY0 - 0.004, Z_N + UD - 0.06); g.add(l); }
  // варочная панель (индукция) и вытяжка
  { const c = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.008, 0.5), black); c.position.set(hobX0 + 0.45, TOP + 0.004, Z_N + 0.33); g.add(c);
    [[-0.14, 0.1, 0.09], [0.14, 0.1, 0.07], [-0.14, -0.1, 0.07], [0.14, -0.1, 0.09]].forEach(([dx, dz, r]) => { const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.004, r, 40), new THREE.MeshBasicMaterial({ color: '#4A4A4D' })); ring.rotation.x = -Math.PI / 2; ring.position.set(hobX0 + 0.45 + dx, TOP + 0.0095, Z_N + 0.33 + dz); g.add(ring); });
    const hood = new THREE.Mesh(new RoundedBoxGeometry(0.88, 0.1, 0.32, 3, 0.02), steel); hood.position.set(hobX0 + 0.45, UY0 + 0.05, Z_N + 0.2); hood.castShadow = true; g.add(hood);
    const chim = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1.15 - 0.1, 0.26), steel); chim.position.set(hobX0 + 0.45, UY0 + 0.1 + 0.52, Z_N + 0.14); g.add(chim); }
  // посуда и декор на столешнице
  const decor = new THREE.Group(); g.add(decor);
  const cer = M({ color: '#E7E0D2', roughness: 0.5 });
  [[bx + 0.2, 0.14, 0.28], [bx + 0.42, 0.1, 0.2]].forEach(([x, r, h], i) => { const j = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.8, r * 0.85, h, 32), i ? M({ color: '#8E9B87', roughness: 0.5 }) : cer); j.position.set(x, TOP + h / 2, Z_N + 0.14); j.castShadow = true; decor.add(j); });
  { // кофемашина (рожковая) с чашками и ёмкость с приборами
    const ceramic = P({ color: '#F4F0E8', roughness: 0.16, clearcoat: 0.7, clearcoatRoughness: 0.08 });
    const coffee = M({ color: '#3A2214', roughness: 0.22 });
    const glass = new THREE.MeshPhysicalMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.15, roughness: 0.02, depthWrite: false });
    const water = new THREE.MeshStandardMaterial({ color: '#CFE4EE', transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false });
    const wood = M({ color: '#8A6644', roughness: 0.5 });
    const cm = coffeeMachine({ steel, black, ceramic, coffee, glass, water, brassM: brass, rubber: M({ color: '#161616', roughness: 0.9 }), wood });
    cm.position.set(hobX0 + 2.4, TOP, Z_N + 0.25); cm.rotation.y = 0.0; decor.add(cm);
    const cr = utensilCrock({ ceramic: P({ color: '#D9D2C3', roughness: 0.45, clearcoat: 0.3 }), wood, steel, black: M({ color: '#222', roughness: 0.6 }) });
    cr.position.set(hobX0 + 1.22, TOP, Z_N + 0.12); decor.add(cr);
  }
  { // разделочная доска у фартука и ваза с ветками
    const bd = new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.025, 0.28, 2, 0.01), M({ color: '#A98258', roughness: 0.6 })); bd.position.set(hobX0 + 2.95, TOP + 0.017, Z_N + 0.16); bd.rotation.x = -0.0; decor.add(bd);
    const vs = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.26, 28), P({ color: '#E8E1D3', roughness: 0.35, clearcoat: 0.3 })); vs.position.set(bx + 0.95, TOP + 0.13, Z_N + 0.2); vs.castShadow = true; decor.add(vs);
    for (let i = 0; i < 7; i++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.005, 0.55, 5), M({ color: '#6B4F34' })); b.position.set(bx + 0.95 + (rnd() - 0.5) * 0.12, TOP + 0.4, Z_N + 0.2 + (rnd() - 0.5) * 0.08); b.rotation.set((rnd() - 0.5) * 0.7, 0, (rnd() - 0.5) * 0.7); decor.add(b);
      for (let k = 0; k < 6; k++) { const l = new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), M({ color: '#7E9A55', roughness: 0.7 })); l.scale.set(1, 0.35, 0.6); l.position.copy(b.position).add(new V3((rnd() - 0.5) * 0.14, (rnd() - 0.3) * 0.45, (rnd() - 0.5) * 0.14)); l.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3); decor.add(l); } }
  }

  /* --- остров --- */
  const IX0 = ROOM.islandX0, IX1 = ROOM.islandX1, IZ0 = ROOM.islandZ0, IZ1 = ROOM.islandZ1; // IZ1 — южная (фасадная) сторона
  const iw = IX1 - IX0, id_ = IZ1 - IZ0;
  carcass(IX0, IX1, PL, TOP - 0.04, IZ0 + 0.03, IZ1 - 0.35);
  { // южная сторона — выдвижные ящики; северная — двери (к рабочей зоне)
    const n = 4, w = iw / n;
    for (let i = 0; i < n; i++) {
      const cx = IX0 + w * (i + 0.5);
      if (i % 2 === 0) { [[PL, 0.5], [0.5, TOP - 0.04]].forEach(([a, b]) => front(g, 'isl', w, b - a, cx, (a + b) / 2, IZ1 - 0.35 + FT / 2, 'z+', 0)); }
      else front(g, 'isl', w, TOP - 0.04 - PL, cx, (PL + TOP - 0.04) / 2, IZ1 - 0.35 + FT / 2, 'z+', 0);
      front(g, 'isl', w, TOP - 0.04 - PL, cx, (PL + TOP - 0.04) / 2, IZ0 + 0.03 - FT / 2, 'z-', 0);
    }
    // боковины острова (торцы) — в цвет острова
    front(g, 'isl', id_ - 0.35 - 0.03, TOP - 0.04 - PL, IX0 - FT / 2 + 0.0, (PL + TOP - 0.04) / 2, (IZ0 + 0.03 + IZ1 - 0.35) / 2, 'x-', 0);
    front(g, 'isl', id_ - 0.35 - 0.03, TOP - 0.04 - PL, IX1 + FT / 2 - 0.0, (PL + TOP - 0.04) / 2, (IZ0 + 0.03 + IZ1 - 0.35) / 2, 'x+', 0);
    const p = new THREE.Mesh(new THREE.BoxGeometry(iw - 0.1, PL, 0.02), M({ color: '#262628' })); p.position.set((IX0 + IX1) / 2, PL / 2, IZ1 - 0.38); g.add(p);
  }
  { // столешница острова с «водопадом» на восточном торце и свесом под стулья
    const t = new THREE.Mesh(BX(iw + 0.04, 0.045, id_ + 0.04, 1.4), topMat); t.position.set((IX0 + IX1) / 2, TOP - 0.0225, (IZ0 + IZ1) / 2); t.castShadow = t.receiveShadow = true; g.add(t);
    const wf = new THREE.Mesh(BX(0.045, TOP - 0.045, id_ + 0.04, 1.4), topMat); wf.position.set(IX1 + 0.0225, (TOP - 0.045) / 2, (IZ0 + IZ1) / 2); wf.castShadow = true; g.add(wf);
    const wf2 = wf.clone(); wf2.position.x = IX0 - 0.0225; g.add(wf2);
    // ножка свеса
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.03, TOP - 0.05, 0.03), M({ color: '#1D1D1F', metalness: 0.6, roughness: 0.4 })); leg.position.set(IX0 + 0.12, (TOP - 0.05) / 2, IZ1 - 0.04); g.add(leg); const leg2 = leg.clone(); leg2.position.x = IX1 - 0.12; g.add(leg2);
  }
  { // мойка (врезная, сталь) и смеситель
    const sx = IX0 + iw * 0.35, sz = IZ0 + id_ * 0.38;
    const basin = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.006, 0.42), steel); basin.position.set(sx, TOP + 0.001, sz); g.add(basin);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.002, 0.36), M({ color: '#6E7073', metalness: 0.9, roughness: 0.4 })); inner.position.set(sx, TOP + 0.005, sz); g.add(inner);
    const tapG = new THREE.Group(); tapG.position.set(sx + 0.42, TOP, sz - 0.04); g.add(tapG);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.018, 0.3, 20), brass); stem.position.y = 0.15; stem.castShadow = true; tapG.add(stem);
    const sp = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.011, 12, 28, Math.PI), brass); sp.position.set(-0.1, 0.3, 0); sp.castShadow = true; tapG.add(sp);
    const lev = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.08, 10), brass); lev.rotation.z = Math.PI / 2 - 0.4; lev.position.set(0.05, 0.2, 0); tapG.add(lev);
  }
  // на острове: фруктовая ваза, пара книг и кувшин
  { const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.19, 28, 14, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), P({ color: '#D8C7A8', roughness: 0.4, side: THREE.DoubleSide })); bowl.rotation.x = Math.PI; bowl.position.set(IX0 + iw * 0.72, TOP + 0.075, IZ0 + id_ * 0.5); bowl.castShadow = true; g.add(bowl);
    const fr = ['#D9482B', '#E5A63A', '#8FB04A', '#E5A63A', '#D9482B', '#B6C85A'];
    fr.forEach((c, i) => { const a = i / fr.length * 6.28, f = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), P({ color: c, roughness: 0.35, clearcoat: 0.4 })); f.position.set(IX0 + iw * 0.72 + Math.cos(a) * 0.075, TOP + 0.1 + (i % 2) * 0.03, IZ0 + id_ * 0.5 + Math.sin(a) * 0.075); f.castShadow = true; g.add(f); });
    const bk = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.035, 0.2), M({ color: '#7C8A74', roughness: 0.7 })); bk.position.set(IX0 + iw * 0.88, TOP + 0.0175, IZ0 + id_ * 0.7); bk.rotation.y = 0.2; g.add(bk);
    const bk2 = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.19), M({ color: '#C8B089', roughness: 0.7 })); bk2.position.set(IX0 + iw * 0.88, TOP + 0.05, IZ0 + id_ * 0.7); bk2.rotation.y = 0.1; g.add(bk2); }

  /* барные стулья */
  const stoolMat = M({ color: '#2A2A2C', metalness: 0.7, roughness: 0.4 });
  const seatMat = M({ color: '#B88E5E', roughness: 0.55 });
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Group(); s.position.set(IX0 + iw * (0.2 + i * 0.3), 0, IZ1 + 0.28);
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.18, 0.05, 32), seatMat); seat.position.y = 0.66; seat.castShadow = seat.receiveShadow = true; s.add(seat);
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; const l = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.64, 8), stoolMat); l.position.set(Math.cos(a) * 0.14, 0.32, Math.sin(a) * 0.14); l.rotation.set(Math.sin(a) * 0.08, 0, -Math.cos(a) * 0.08); l.castShadow = true; s.add(l); }
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.007, 8, 28), stoolMat); ring.rotation.x = Math.PI / 2; ring.position.y = 0.26; s.add(ring);
    g.add(s);
  }
  /* подвесы над островом */
  const pend = [];
  for (let i = 0; i < 3; i++) {
    const x = IX0 + iw * (0.2 + i * 0.3), z = (IZ0 + IZ1) / 2;
    const sh = new THREE.Mesh(new THREE.SphereGeometry(0.14, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#E8E1D3', roughness: 0.4, side: THREE.DoubleSide })); sh.position.set(x, ROOM.H - 0.95, z); sh.castShadow = false; g.add(sh);
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color('#FFD7A0').multiplyScalar(3.2) })); bulb.position.set(x, ROOM.H - 0.95 - 0.03, z); g.add(bulb);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.003, 0.95, 6), M({ color: '#1A1A1A' })); cord.position.set(x, ROOM.H - 0.475, z); g.add(cord);
    pend.push({ x, z, y: ROOM.H - 1.02 });
  }

  /* ---------- Стили: подмена материалов ---------- */
  const cache = new Map();
  function texFor(kind, hex, w = 1, h = 1) {
    const key = kind + hex + (kind.includes('frame') ? `${w.toFixed(2)}x${h.toFixed(2)}` : '');
    if (cache.has(key)) return cache.get(key);
    let t = null;
    if (kind === 'wood') { t = tex(woodCanvas(hex, 1024, true)); t.repeat.set(1 / 1.3, 1 / 1.3); }
    else if (kind === 'frame' || kind === 'woodframe') { // отдельная текстура под пропорции двери
      const S = 512, aspect = w / h, cw = aspect >= 1 ? S : Math.round(S * aspect), ch = aspect >= 1 ? Math.round(S / aspect) : S;
      const c = document.createElement('canvas'); c.width = cw; c.height = ch; const gx = c.getContext('2d');
      if (kind === 'woodframe') { gx.drawImage(woodCanvas(hex, 512, true), 0, 0, cw, ch); } else { gx.fillStyle = hex; gx.fillRect(0, 0, cw, ch); }
      const m = Math.round(Math.min(cw, ch) * 0.1), k = Math.round(m * 0.35);
      const ln = (a, col, lw = 3) => { gx.strokeStyle = col; gx.lineWidth = lw; gx.strokeRect(a, a, cw - 2 * a, ch - 2 * a); };
      ln(m, 'rgba(0,0,0,.30)'); ln(m + 3, 'rgba(255,255,255,.35)'); ln(m + k, 'rgba(0,0,0,.16)'); ln(m + k + 3, 'rgba(255,255,255,.2)');
      t = tex(c, { rep: false });
    }
    cache.set(key, t); return t;
  }
  function paint(mat, [kind, hex], role) {
    mat.map = null; mat.bumpMap = null; mat.color.set(hex); mat.roughness = 0.5; mat.clearcoat = 0; mat.clearcoatRoughness = 0.3; mat.envMapIntensity = 0.9;
    if (kind === 'gloss') { mat.roughness = 0.06; mat.clearcoat = 1; mat.clearcoatRoughness = 0.03; mat.envMapIntensity = 1.3; }
    else if (kind === 'matt') { mat.roughness = 0.82; mat.clearcoat = 0.0; }
    else if (kind === 'paint') { mat.roughness = 0.34; mat.clearcoat = 0.3; mat.clearcoatRoughness = 0.25; }
    else if (kind === 'wood') { mat.map = texFor('wood', hex); mat.color.set('#fff'); mat.roughness = 0.5; mat.clearcoat = 0.18; mat.clearcoatRoughness = 0.4; }
    else if (kind === 'frame') { mat.roughness = 0.5; mat.clearcoat = 0.12; }
    else if (kind === 'woodframe') { mat.roughness = 0.5; mat.clearcoat = 0.18; }
    mat.needsUpdate = true;
  }
  const topTexCache = new Map();
  function setTop(id) {
    const s = TOP_SPEC[id];
    if (!topTexCache.has(id)) {
      let c; if (s.kind === 'marble') c = marbleCanvas(s.color, s.vein, 1024); else if (s.kind === 'speck') c = speckCanvas(s.color, 1024); else c = woodCanvas(s.color, 1024, false);
      const t = tex(c); topTexCache.set(id, t);
    }
    topMat.map = topTexCache.get(id); topMat.roughness = s.kind === 'wood' ? 0.45 : 0.16; topMat.clearcoat = s.kind === 'wood' ? 0.15 : 0.6; topMat.needsUpdate = true;
  }
  const edgeFor = ([kind, hex]) => (kind === 'wood' || kind === 'woodframe') ? new THREE.Color(hex).multiplyScalar(0.85) : new THREE.Color(hex).multiplyScalar(0.96);

  function setStyle(i) {
    const s = STYLES[i % STYLES.length];
    paint(mats.low, s.low); paint(mats.up, s.up); paint(mats.isl, s.isl || s.low);
    setTop(s.top);
    doors.forEach(m => { // карта текстур рамочных фасадов и мировые UV для дерева
      const d = m.userData.door, spec = d.slot === 'low' ? s.low : d.slot === 'up' ? s.up : (s.isl || s.low);
      const mm = Array.isArray(m.material) ? m.material[4] : m.material;
      if (spec[0] === 'frame' || spec[0] === 'woodframe') {
        const mat = mm.clone(); mat.map = texFor(spec[0], spec[1], d.w, d.h); mat.color.set('#fff'); m.material[4] = mat; if (m.userData.frameMat) m.userData.frameMat.dispose(); m.userData.frameMat = mat;
      } else if (m.userData.frameMat) { m.material[4] = mats[d.slot]; m.userData.frameMat.dispose(); m.userData.frameMat = null; }
      if (spec[0] === 'wood') worldUV(m);
    });
    // кромка в цвет
    edgeMat.color.copy(edgeFor(s.low));
    s.hlColor = s.hl; brass.color.set(s.hl); // латунные акценты (смеситель)
    return s;
  }
  function worldUV(m) { // планарные UV по мировым координатам: волокно продолжается на соседние двери
    m.updateWorldMatrix(true, false);
    const geo = m.geometry; if (!geo.userData.uv0) geo.userData.uv0 = geo.attributes.uv.array.slice();
    const pos = geo.attributes.position, uv = geo.attributes.uv, v = new V3();
    // грань +z (индекс 4): вершины 16..19
    for (let k = 16; k < 20; k++) { v.fromBufferAttribute(pos, k).applyMatrix4(m.matrixWorld); const horiz = Math.abs(m.rotation.y) > 0.1 && Math.abs(Math.abs(m.rotation.y) - Math.PI) > 0.1; uv.setXY(k, (horiz ? v.z : v.x) * 1.3, v.y * 1.3); }
    uv.needsUpdate = true;
  }

  /* ---------- Карта дверей для перекраски: вершинные цвета ---------- */
  const idMats = new Map();
  function idPrepare(order) { // order: функция (mesh) → 0..1 очередность
    doors.forEach(m => {
      const d = m.userData.door; const geo = m.geometry;
      m.updateWorldMatrix(true, false);
      const cols = new Float32Array(geo.attributes.position.count * 3), v = new V3(); const o = order(m);
      for (let k = 0; k < geo.attributes.position.count; k++) {
        v.fromBufferAttribute(geo.attributes.position, k);
        const u = THREE.MathUtils.clamp(v.x / d.w + 0.5, 0, 1);
        cols[k * 3] = o; cols[k * 3 + 1] = u; cols[k * 3 + 2] = 1;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    });
  }

  return { group: g, doors, mats, topMat, setStyle, setTop, idPrepare, pend, led, steel, run: { X0, runEnd, bx, hobX0, tallE }, TOP, brass, decor };
}
