/* Путь камеры: ключи [t, позиция, цель, fov]. Интерполяция — кубическая Эрмита с конечными разностями. */
export const FPS = 24, DUR = 22.5;
// мир: холл y=0, площадка y=3, квартира: пол y=3 (камера на +1.5)
export const KEYS = [
  [0.0,  [0.12, 1.55, 5.3],  [0.3, 1.45, -8.0], 70],
  [2.7,  [0.2, 1.52, 0.6],   [0.5, 1.42, -9.0],  66],
  [5.0,  [0.75, 1.55, -4.9], [1.5, 1.4, -9.6],   62],
  [6.2,  [1.45, 1.6, -8.4],  [1.6, 1.95, -11.5], 62],
  [7.3,  [1.55, 2.2, -10.1], [1.5, 2.7, -13.0],  62],
  [8.3,  [1.45, 3.05, -11.5], [0.95, 3.35, -13.2], 62],
  [9.3,  [1.05, 3.1, -12.0],  [-0.55, 3.4, -12.5], 62],
  [10.3, [0.25, 3.2, -12.0],  [0.1, 3.55, -9.8],   62],
  [11.0, [0.1, 3.6, -10.6],  [0.1, 4.3, -8.0],   62],
  [12.0, [0.2, 4.4, -9.3],   [0.1, 4.55, -6.0],  62],
  [13.2, [0.35, 4.56, -6.9], [-0.6, 4.45, -4.9],  62],
  [14.5, [0.2, 4.55, -5.4],  [-1.6, 4.45, -4.75], 61],
  [15.5, [-0.65, 4.52, -4.8], [-2.9, 4.4, -4.8],  60],
  [16.8, [-1.6, 4.5, -5.0], [-4.4, 4.3, -5.5],   58],
  [18.4, [-2.1, 4.5, -5.3],  [-5.3, 4.25, -6.4],  57],
  [20.4, [-2.35, 4.5, -5.05], [-6.4, 4.18, -7.7], 56],
  [DUR,  [-2.4, 4.5, -4.9],  [-6.5, 4.15, -7.8], 56]
];
export const HERO = { pos: [-2.4, 4.5, -4.9], target: [-6.5, 4.15, -7.8], fov: 56 };

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function hermite(p0, p1, m0, m1, t) { const t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * p0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * p1 + (t3 - t2) * m1; }
function chan(get, t) {
  const n = KEYS.length; let i = 0; while (i < n - 2 && t >= KEYS[i + 1][0]) i++;
  const k0 = KEYS[i], k1 = KEYS[i + 1], dt = k1[0] - k0[0], u = Math.min(1, Math.max(0, (t - k0[0]) / dt));
  const tan = (j) => { // касательная в ключе j: разность соседей (на концах — 0, чтобы старт и стоп были мягкими)
    if (j <= 0 || j >= n - 1) return 0;
    return (get(KEYS[j + 1]) - get(KEYS[j - 1])) / (KEYS[j + 1][0] - KEYS[j - 1][0]);
  };
  return hermite(get(k0), get(k1), tan(i) * dt, tan(i + 1) * dt, u);
}
export function sampleCam(t) {
  t = Math.min(DUR, Math.max(0, t));
  const pos = [0, 1, 2].map(a => chan(k => k[1][a], t)), tgt = [0, 1, 2].map(a => chan(k => k[2][a], t)), fov = chan(k => k[3], t);
  // «живая» камера: лёгкое покачивание шагов и руки оператора, гаснет к финальной точке и в начале
  const live = smooth(0.4, 1.4, t) * (1 - smooth(DUR - 2.4, DUR - 0.6, t));
  const step = Math.sin(t * 7.4) * 0.006 * live, sway = Math.sin(t * 1.3) * 0.012 * live;
  pos[1] += step; tgt[0] += sway; tgt[1] += Math.sin(t * 0.9 + 1) * 0.01 * live;
  return { pos, target: tgt, fov };
}
export const DOOR = { open0: 12.0, open1: 13.9, maxDeg: 152 };
export function doorAt(t) { const k = smooth(DOOR.open0, DOOR.open1, t); return k * DOOR.maxDeg * Math.PI / 180; }
// вес пространства по времени (для света)
export function weights(t) {
  const hall = 1 - smooth(5.0, 6.3, t);
  const stair = smooth(5.0, 6.3, t) * (1 - smooth(10.6, 11.8, t));
  const lobby = smooth(10.6, 11.8, t) * (1 - smooth(13.2, 14.6, t));
  const apt = smooth(13.2, 14.6, t);
  return { hall, stair, lobby, apt };
}
export function exposureAt(t) {
  const w = weights(t); return 0.78 * w.hall + 0.74 * w.stair + 0.72 * w.lobby + 0.62 * w.apt;
}
