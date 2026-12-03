/* Детальные предметы для фотореалистичного рендера: кофемашина, чашки, листья растений, ёмкость с ложками. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from '../../assets/vendor/jsm/geometries/RoundedBoxGeometry.js';

/* лист: вытянут вдоль +Y, ширина по X, V-образный сгиб по средней жилке и дуга вниз к кончику */
export function leafGeo(len = 0.3, wid = 0.18, fold = 0.28, arch = 0.22, U = 12, V = 6, wave = 0.015) {
  const pos = [], uv = [], idx = [];
  for (let i = 0; i <= U; i++) {
    const u = i / U, w = Math.pow(Math.sin(Math.PI * Math.pow(u, 0.72)), 0.85) * wid / 2 * (1 - 0.25 * u * u);
    for (let j = 0; j <= V; j++) {
      const s = j / V * 2 - 1, x = s * w, y = u * len;
      const z = Math.abs(x) * fold - arch * len * u * u + Math.sin(u * 9 + s * 2.5) * wave * Math.abs(s);
      pos.push(x, y - arch * 0.35 * len * u * u, z); uv.push(j / V, u);
    }
  }
  for (let i = 0; i < U; i++) for (let j = 0; j < V; j++) { const a = i * (V + 1) + j, b = a + 1, c = a + V + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

const mesh = (g, m, x, y, z, parent) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o; };

/* чашка эспрессо с блюдцем (ось Y вверх) */
export function espressoCup({ ceramic, coffee }) {
  const g = new THREE.Group();
  const prof = [[0.0, 0.0], [0.024, 0.0], [0.027, 0.004], [0.03, 0.012], [0.036, 0.03], [0.04, 0.052], [0.0415, 0.056], [0.0395, 0.0565], [0.0375, 0.052], [0.033, 0.03], [0.026, 0.014], [0.0, 0.01]].map(p => new THREE.Vector2(p[0], p[1]));
  const cup = new THREE.Mesh(new THREE.LatheGeometry(prof, 40), ceramic); cup.position.y = 0.012; cup.castShadow = true; g.add(cup);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(0.017, 0.0045, 10, 20, Math.PI * 1.15), ceramic); handle.rotation.z = -Math.PI * 0.62; handle.position.set(0.045, 0.043, 0); handle.castShadow = true; g.add(handle);
  const sp = [[0, 0], [0.05, 0], [0.075, 0.002], [0.088, 0.009], [0.09, 0.011], [0.075, 0.008], [0.05, 0.007], [0, 0.007]].map(p => new THREE.Vector2(p[0], p[1]));
  const saucer = new THREE.Mesh(new THREE.LatheGeometry(sp, 48), ceramic); saucer.castShadow = saucer.receiveShadow = true; g.add(saucer);
  if (coffee) { const c = new THREE.Mesh(new THREE.CircleGeometry(0.0345, 32), coffee); c.rotation.x = -Math.PI / 2; c.position.y = 0.012 + 0.047; g.add(c); }
  return g;
}

/* кофемашина-рожковая: корпус, группа, холдер, манометр, паровая трубка, бак для воды, поддон с решёткой, чашки */
export function coffeeMachine({ steel, black, ceramic, coffee, glass, water, brassM, rubber, wood }) {
  const G = new THREE.Group(); G.name = 'coffee-machine';
  const W = 0.31, D = 0.36;
  // поддон + решётка
  mesh(new RoundedBoxGeometry(W, 0.03, D - 0.02, 3, 0.012), steel, 0, 0.015, 0.02, G);
  mesh(new THREE.BoxGeometry(W - 0.05, 0.004, D - 0.09), black, 0, 0.031, 0.045, G);
  for (let i = 0; i < 14; i++) mesh(new THREE.BoxGeometry(W - 0.06, 0.006, 0.008), steel, 0, 0.034, -0.045 + i * 0.0165, G);
  // корпус
  mesh(new RoundedBoxGeometry(W - 0.01, 0.335, 0.3, 5, 0.038), black, 0, 0.03 + 0.1675, -0.045, G);
  // боковые стальные вставки
  [-1, 1].forEach(s => mesh(new RoundedBoxGeometry(0.006, 0.26, 0.2, 2, 0.003), steel, s * (W / 2 - 0.0035), 0.2, -0.03, G));
  // верхняя площадка для чашек с бортиком
  mesh(new RoundedBoxGeometry(W - 0.03, 0.014, 0.26, 3, 0.006), steel, 0, 0.367, -0.05, G);
  mesh(new THREE.BoxGeometry(W - 0.03, 0.01, 0.008), steel, 0, 0.378, 0.075, G);
  // передняя стальная панель с нишей
  mesh(new RoundedBoxGeometry(W - 0.07, 0.19, 0.012, 3, 0.006), steel, 0, 0.215, 0.1, G);
  // группа: «головка» и холдер
  mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.03, 40), steel, 0, 0.255, 0.128, G);
  const hold = new THREE.Group(); hold.position.set(0, 0.226, 0.128); hold.rotation.y = -0.38; G.add(hold);
  mesh(new THREE.CylinderGeometry(0.033, 0.029, 0.034, 40), steel, 0, 0, 0, hold);
  mesh(new THREE.CylinderGeometry(0.0125, 0.0105, 0.15, 20), black, 0, -0.002, 0.095, hold).rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.0145, 0.0145, 0.045, 20), wood, 0, -0.002, 0.185, hold).rotation.x = Math.PI / 2;
  mesh(new THREE.CylinderGeometry(0.01, 0.0035, 0.02, 12), steel, 0.0, -0.025, 0.004, hold);   // носик
  // манометр
  mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 40), steel, -0.07, 0.31, 0.107, G).rotation.x = Math.PI / 2;
  const gauge = mesh(new THREE.CircleGeometry(0.021, 40), new THREE.MeshStandardMaterial({ color: '#F4F1EA', roughness: 0.6 }), -0.07, 0.31, 0.1125, G);
  mesh(new THREE.BoxGeometry(0.0025, 0.016, 0.001), black, -0.07 + 0.004, 0.314, 0.1135, G).rotation.z = -0.8;
  // ручки-регуляторы и кнопки
  [[0.055, 0.31], [0.1, 0.31]].forEach(([x, y]) => { mesh(new THREE.CylinderGeometry(0.015, 0.016, 0.018, 28), steel, x, y, 0.112, G).rotation.x = Math.PI / 2; mesh(new THREE.BoxGeometry(0.0025, 0.01, 0.002), black, x, y + 0.006, 0.122, G); });
  [[-0.095, 0.185], [-0.095, 0.16]].forEach(([x, y]) => mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.008, 20), black, x, y, 0.108, G).rotation.x = Math.PI / 2);
  // паровая трубка с наконечником
  const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(W / 2 - 0.005, 0.2, 0.05), new THREE.Vector3(W / 2 + 0.03, 0.19, 0.075), new THREE.Vector3(W / 2 + 0.05, 0.13, 0.1), new THREE.Vector3(W / 2 + 0.052, 0.07, 0.115)]);
  mesh(new THREE.TubeGeometry(curve, 24, 0.0048, 10, false), steel, 0, 0, 0, G);
  mesh(new THREE.CylinderGeometry(0.0055, 0.0075, 0.025, 12), black, W / 2 + 0.052, 0.062, 0.115, G);
  // бак для воды на задней стенке: прозрачный с уровнем воды и крышкой
  mesh(new RoundedBoxGeometry(0.14, 0.26, 0.085, 3, 0.01), glass, 0.0, 0.22, -0.2, G).castShadow = false;
  mesh(new THREE.BoxGeometry(0.128, 0.17, 0.073), water, 0.0, 0.178, -0.2, G).castShadow = false;
  mesh(new RoundedBoxGeometry(0.15, 0.022, 0.095, 3, 0.008), black, 0, 0.355, -0.2, G);
  // латунные детали: кольцо вокруг манометра, заглушка
  mesh(new THREE.TorusGeometry(0.0265, 0.0022, 8, 40), brassM, -0.07, 0.31, 0.114, G);
  // чашки: под группой и рядом
  const c1 = espressoCup({ ceramic, coffee }); c1.position.set(0.0, 0.0325, 0.105); c1.rotation.y = 0.3; c1.scale.setScalar(0.9); G.add(c1);
  const c2 = espressoCup({ ceramic }); c2.position.set(-0.05, 0.381, -0.07); c2.rotation.set(Math.PI, 0.5, 0); c2.position.y = 0.381 + 0.07; c2.scale.setScalar(0.85); G.add(c2);
  mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.004, 8), rubber, 0, 0, 0, G).visible = false;
  return G;
}

/* керамическая ёмкость с деревянными кухонными приборами */
export function utensilCrock({ ceramic, wood, steel, black }) {
  const G = new THREE.Group();
  const prof = [[0.0, 0.0], [0.05, 0.0], [0.06, 0.006], [0.063, 0.08], [0.064, 0.15], [0.0625, 0.155], [0.058, 0.152], [0.057, 0.04], [0, 0.03]].map(p => new THREE.Vector2(p[0], p[1]));
  mesh(new THREE.LatheGeometry(prof, 40), ceramic, 0, 0, 0, G);
  const items = [[-0.025, 0.012, 0.01, 0.2, wood, 'spoon'], [0.02, -0.02, -0.12, 0.19, wood, 'spoon'], [0.02, 0.025, 0.14, -0.12, wood, 'turner'], [-0.02, -0.025, -0.15, -0.1, steel, 'whisk'], [0.0, 0.0, 0.0, 0.03, black, 'turner']];
  items.forEach(([x, z, rz, rx, m, kind]) => {
    const it = new THREE.Group(); it.position.set(x, 0.1, z); it.rotation.set(rx, 0, rz); G.add(it);
    mesh(new THREE.CylinderGeometry(0.0055, 0.0065, 0.3, 10), m, 0, 0.1, 0, it);
    const head = mesh(new THREE.SphereGeometry(0.026, 18, 12), m, 0, 0.275, 0, it); head.scale.set(1, 1.45, 0.38);
  });
  return G;
}
