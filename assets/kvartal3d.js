/* ЖК «Октябрь Парк» · интерактивный 3D-генплан квартала.
   Камера откалибрована по фото генплана (assets/img/kvartal.webp), поэтому 3D
   совпадает с фото: после спуска с облаков «шторка» справа налево открывает 3D,
   кнопка «Фото-план» задвигает шторку обратно.
   Сданы 5 домов (детально), остальные 17 показаны как стеклянные макеты «в проекте».
   Реализм без тяжёлых файлов: фасады, крыши и земля рисуются в canvas, небо и
   отражения — из маленького HDR (assets/k3d/sky-*.hdr), воздушная дымка с подсветкой
   от солнца, мягкий «контактный» AO у зданий, деревья/машины/люди — instancing. */
import * as THREE from 'three';
import { mergeGeometries as mergeRaw, mergeVertices } from './vendor/jsm/utils/BufferGeometryUtils.js';
// Слияние геометрий: приводим к общему набору атрибутов и неиндексированному виду
function mergeGeometries(list) {
  const keys = list.map(g => Object.keys(g.attributes).sort().join());
  const common = Object.keys(list[0].attributes).filter(k => list.every(g => g.attributes[k]));
  const mixedIdx = list.some(g => g.index) && list.some(g => !g.index);
  const prep = list.map(g => {
    let q = g;
    if (mixedIdx && q.index) q = q.toNonIndexed();
    for (const k of Object.keys(q.attributes)) if (!common.includes(k)) q.deleteAttribute(k);
    return q;
  });
  const out = mergeRaw(prep, false);
  if (!out) throw new Error('merge failed: ' + keys.join(' | '));
  return out;
}
import { DATA } from './k3d-data.js';
import { createApartment } from './apartment3d.js?v=8';

const section = document.getElementById('kvartal');
const media = section && section.querySelector('.media');
const plate = section && section.querySelector('.plate');
const phoneMQ = matchMedia('(max-width: 899px)');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const MOBILE = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
const LITE = phoneMQ.matches || MOBILE || (navigator.hardwareConcurrency || 8) <= 4;

const V3 = THREE.Vector3;
let seed = 20261106;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pick = a => a[Math.floor(rnd() * a.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const _dCream = new THREE.Color(0xF6EFE4), _dAim = new THREE.Vector3(), _dM = new THREE.Matrix4(), _dUp = new THREE.Vector3(0, 1, 0);
const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;

/* ---------- Плоская геометрия: полигоны и расстояния (x, z) ---------- */
function pip(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}
function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L = dx * dx + dz * dz || 1;
  const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L, 0, 1);
  return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz);
}
function bbox(poly, pad = 0) {
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  poly.forEach(([x, z]) => { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); });
  return [x0 - pad, z0 - pad, x1 + pad, z1 + pad];
}
// Сглаженная ломаная (Catmull-Rom) с шагом ~step метров
function smooth(pts, step = 4) {
  if (pts.length < 3) return densify(pts, step);
  const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => new V3(x, 0, z)), false, 'centripetal');
  const n = Math.max(2, Math.round(c.getLength() / step));
  return c.getSpacedPoints(n).map(v => [v.x, v.z]);
}
function densify(pts, step) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az) / step));
    for (let k = 0; k < n; k++) out.push([lerp(ax, bx, k / n), lerp(az, bz, k / n)]);
  }
  out.push(pts[pts.length - 1]);
  return out;
}
function polyline(pts) {
  const acc = [0];
  for (let i = 1; i < pts.length; i++) acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = acc[acc.length - 1];
  const at = s => {
    s = clamp(s, 0, total);
    let lo = 0, hi = acc.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (acc[m] <= s) lo = m; else hi = m; }
    const t = (s - acc[lo]) / ((acc[hi] - acc[lo]) || 1), a = pts[lo], b = pts[hi];
    return { x: lerp(a[0], b[0], t), z: lerp(a[1], b[1], t), dx: (b[0] - a[0]) / ((acc[hi] - acc[lo]) || 1), dz: (b[1] - a[1]) / ((acc[hi] - acc[lo]) || 1) };
  };
  return { pts, total, at };
}
// Лента вдоль ломаной: дороги, тротуары, дорожки. UV: u — метры вдоль, v — 0..1 поперёк
function ribbonGeo(pts, width, y, offset = 0) {
  const pos = [], uv = [], idx = [];
  let s = 0;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1]; const L = Math.hypot(dx, dz) || 1; dx /= L; dz /= L;
    if (i) s += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const nx = -dz, nz = dx, l = offset - width / 2, r = offset + width / 2;
    pos.push(p[0] + nx * l, y, p[1] + nz * l, p[0] + nx * r, y, p[1] + nz * r);
    uv.push(s, 0, s, 1);
    if (i) { const o = (i - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Плоский полигон на высоте y (UV в метрах / period)
function flatPoly(poly, y, period = 10) {
  const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ShapeGeometry(sh);
  g.rotateX(-Math.PI / 2); g.translate(0, y, 0);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / period, p.getZ(i) / period);
  return g;
}
// Призма по полигону: стены и крыша (UV стен в метрах)
function prismGeo(poly, h, y0 = 0) {
  const sh = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false });
  g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
  return g;
}
// UV куба в метрах (сетка этажей у «макетов»)
function boxUV(geo, L, H, D, su, sv) {
  const uv = geo.attributes.uv, span = [[D, H], [D, H], [L, D], [L, D], [L, H], [L, H]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * span[f][0] / su, uv.getY(i) * span[f][1] / sv); }
}
// Мягкое затемнение земли у стен («контактный» AO): кольцо от контура наружу, альфа в вершинах
function aoGeometry(list, y) {
  const pos = [], col = [], idx = [];
  list.forEach(({ pts, w, a }) => {
    const n = pts.length; let area = 0;
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
    const s = area > 0 ? 1 : -1, base = pos.length / 3;
    for (let i = 0; i < n; i++) {
      const p = pts[i], pr = pts[(i - 1 + n) % n], nx = pts[(i + 1) % n];
      let e1x = p[0] - pr[0], e1z = p[1] - pr[1], l1 = Math.hypot(e1x, e1z) || 1; e1x /= l1; e1z /= l1;
      let e2x = nx[0] - p[0], e2z = nx[1] - p[1], l2 = Math.hypot(e2x, e2z) || 1; e2x /= l2; e2z /= l2;
      const n1x = e1z * s, n1z = -e1x * s, n2x = e2z * s, n2z = -e2x * s;
      let mx = n1x + n2x, mz = n1z + n2z; const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
      const k = w / Math.max(0.35, mx * n1x + mz * n1z);
      pos.push(p[0], y, p[1], p[0] + mx * k, y, p[1] + mz * k);
      col.push(0, 0, 0, a, 0, 0, 0, 0);
      const o = base + i * 2, o2 = base + ((i + 1) % n) * 2;
      idx.push(o, o + 1, o2, o2, o + 1, o2 + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.setIndex(idx);
  return g;
}
function rectPts(x, z, a, L, D) { // прямоугольник дома в мировых (x, z)
  const c = Math.cos(-a), s = Math.sin(-a);
  return [[-L / 2, -D / 2], [L / 2, -D / 2], [L / 2, D / 2], [-L / 2, D / 2]].map(([u, v]) => [x + u * c + v * s, z - u * s + v * c]);
}

/* ---------- Шейдерные добавки: воздушная дымка, шум земли и крон, крыши в мировых UV ---------- */
// Общие юниформы дымки: цвет у горизонта, тёплое свечение в сторону солнца, плотность
const FOGU = {
  k3Sun: { value: new V3(0.72, 0.34, -0.62).normalize() },
  k3Haze: { value: new THREE.Color('#E6D3B8') },
  k3SunHaze: { value: new THREE.Color('#FFC890') },
  k3Dens: { value: 1.15e-4 }
};
const GLSL_NOISE = `
float k3h(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float k3n(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(k3h(i), k3h(i + vec3(1,0,0)), f.x), mix(k3h(i + vec3(0,1,0)), k3h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(k3h(i + vec3(0,0,1)), k3h(i + vec3(1,0,1)), f.x), mix(k3h(i + vec3(0,1,1)), k3h(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
// Дымка считается в линейном цвете до тонмаппинга — так горизонт совпадает с небом
const GLSL_FOG = `
#ifdef USE_FOG
{
  vec3 k3v = vK3W - cameraPosition; float k3d = length(k3v); k3v /= max(k3d, 1e-3);
  vec3 k3c = mix(k3Haze, k3SunHaze, pow(max(dot(k3v, k3Sun), 0.0), 5.0));
  float k3f = (1.0 - exp(-k3d * k3Dens)) * mix(1.0, 0.6, clamp(vK3W.y / 140.0, 0.0, 1.0));
  k3f = max(k3f, smoothstep(fogNear, fogFar, k3d));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, k3c, k3f);
}
#endif
#include <tonemapping_fragment>`;
const GLSL_EXTRA = {
  // Трава: крупные пятна (сухие/сочные), мелкая неоднородность
  grass: `
    { vec2 q = vK3W.xz; float n1 = k3n(vec3(q / 70.0, 1.0)), n2 = k3n(vec3(q / 11.0, 5.0)), n3 = k3n(vec3(q / 2.6, 9.0));
      diffuseColor.rgb *= mix(vec3(0.9, 1.04, 0.84), vec3(1.07, 1.04, 0.8), 0.75 * smoothstep(0.4, 0.9, n1)) * (0.88 + 0.2 * n2) * (0.94 + 0.12 * n3); }`,
  // Песок и пустыри вокруг: волны цвета и тёмные пятна кустарника
  sand: `
    { vec2 q = vK3W.xz; float n1 = k3n(vec3(q / 150.0, 2.0)), n2 = k3n(vec3(q / 24.0, 3.0));
      diffuseColor.rgb *= mix(vec3(0.86, 0.84, 0.80), vec3(1.04, 1.02, 0.98), n1) * (0.93 + 0.14 * n2);
      float sc = smoothstep(0.6, 0.76, n1 * 0.55 + n2 * 0.45);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.22, 0.14), sc * 0.5); }`,
  // Кроны: «комки» листвы шумом в объёме, у каждого дерева свой рисунок
  tree: `
    { float n = k3n(vK3L * 0.95) * 0.62 + k3n(vK3L * 2.6 + 4.0) * 0.38;
      diffuseColor.rgb *= 0.58 + 0.72 * n; }`
};
function patch(mat, opt = {}) {
  const extra = opt.grass ? 'grass' : opt.sand ? 'sand' : opt.tree ? 'tree' : '';
  const key = 'k3|' + extra + '|' + (opt.roof || '');
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, FOGU);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vK3W;' + (opt.tree ? '\nvarying vec3 vK3L;' : ''))
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec4 k3wp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          k3wp = instanceMatrix * k3wp;
        #endif
        vK3W = (modelMatrix * k3wp).xyz;` + (opt.tree ? `
        #ifdef USE_INSTANCING
          vK3L = position + vec3(instanceMatrix[3].x, 0.0, instanceMatrix[3].z) * 0.37;
        #else
          vK3L = position;
        #endif` : ''));
    let fs = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vK3W;\nuniform vec3 k3Sun, k3Haze, k3SunHaze;\nuniform float k3Dens;' + (opt.tree ? '\nvarying vec3 vK3L;' : '') + GLSL_NOISE)
      .replace('#include <tonemapping_fragment>', GLSL_FOG)
      .replace('#include <fog_fragment>', '');
    if (opt.roof) fs = fs.replace('#include <map_fragment>', `#ifdef USE_MAP\n diffuseColor *= texture2D(map, vK3W.xz / ${opt.roof.toFixed(1)});\n#endif`);
    if (extra) fs = fs.replace('#include <map_fragment>', '#include <map_fragment>' + GLSL_EXTRA[extra]);
    sh.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

/* ---------- HDR-небо: маленький Radiance .hdr (RLE) → half-float текстура ---------- */
async function loadHDR(url) {
  const res = await fetch(url); if (!res.ok) throw new Error('hdr ' + res.status);
  const buf = new Uint8Array(await res.arrayBuffer());
  let p = 0, W = 0, H = 0;
  const line = () => { let s = ''; while (p < buf.length && buf[p] !== 10) s += String.fromCharCode(buf[p++]); p++; return s; };
  while (p < buf.length) { const m = /^-Y (\d+) \+X (\d+)/.exec(line()); if (m) { H = +m[1]; W = +m[2]; break; } }
  if (!W || !H) throw new Error('hdr header');
  const rgbe = new Uint8Array(W * H * 4), scan = new Uint8Array(W * 4);
  for (let y = 0; y < H; y++) {
    if (buf[p] === 2 && buf[p + 1] === 2 && ((buf[p + 2] << 8) | buf[p + 3]) === W) {
      p += 4;
      for (let ch = 0; ch < 4; ch++) {
        let x = 0;
        while (x < W) {
          let n = buf[p++];
          if (n > 128) { n -= 128; const v = buf[p++]; while (n--) scan[(x++) * 4 + ch] = v; }
          else while (n--) scan[(x++) * 4 + ch] = buf[p++];
        }
      }
      rgbe.set(scan, y * W * 4);
    } else { rgbe.set(buf.subarray(p, p + W * 4), y * W * 4); p += W * 4; }
  }
  const out = new Uint16Array(W * H * 4), toH = THREE.DataUtils.toHalfFloat, one = toH(1);
  for (let i = 0; i < W * H; i++) {
    const e = rgbe[i * 4 + 3], f = e ? Math.pow(2, e - 136) : 0;
    out[i * 4] = toH(rgbe[i * 4] * f); out[i * 4 + 1] = toH(rgbe[i * 4 + 1] * f); out[i * 4 + 2] = toH(rgbe[i * 4 + 2] * f); out[i * 4 + 3] = one;
  }
  const t = new THREE.DataTexture(out, W, H, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; t.colorSpace = THREE.LinearSRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
const HDR_SUN_U = 0.0547; // где солнце на панораме blouberg_sunrise_2 (доля ширины)

/* ---------- Текстуры (рисуются в canvas) ---------- */
function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
// Зерно: правим пиксели напрямую (ImageData) — в разы быстрее тысяч fillRect, особенно на телефоне
function grain(g, w, h, n, a, size = 2) {
  w = Math.min(w | 0, g.canvas.width); h = Math.min(h | 0, g.canvas.height);
  const img = g.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < n; i++) {
    const v = rnd() > 0.5 ? 255 : 0, k = a * rnd(), x = (rnd() * w) | 0, y = (rnd() * h) | 0;
    for (let yy = y, y1 = Math.min(h, y + size); yy < y1; yy++) for (let xx = x, x1 = Math.min(w, x + size); xx < x1; xx++) {
      const o = (yy * w + xx) * 4; d[o] += (v - d[o]) * k; d[o + 1] += (v - d[o + 1]) * k; d[o + 2] += (v - d[o + 2]) * k;
    }
  }
  g.putImageData(img, 0, 0);
}
function tex(c, { repeat = true, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = aniso;
  return t;
}

// Фасад сданного дома (по фото): белые простенки, терракотовые и тёмно-коричневые полосы с лоджиями
const FH = 2.95, FLOORS = 25, PLINTH = 4.4, MOD = 38;
const COL = { white: '#ECE8E1', terra: '#A9664A', dark: '#4E372C', frame: '#EEECE8' };
const BANDS = [
  [2.4, 'W1'], [4.6, 'DL'], [1.6, 'W0'], [5.2, 'WP'], [3.6, 'TL'], [2.2, 'W1'],
  [1.4, 'W0'], [4.4, 'DL'], [1.4, 'W0'], [5.2, 'WP'], [3.6, 'TP'], [2.4, 'W1']
];
const END_BANDS = [[2.6, 'W1'], [4.2, 'TL'], [3.9, 'WP'], [4.2, 'DL'], [2.6, 'W1']];
// Раскладка проёмов одной секции (метры: x от левого края, y от низа корпуса) — общая для цвета и ночных огней
function facadeLayout(bands, floors) {
  const wins = []; let x = 0;
  bands.forEach(([bw, type]) => {
    for (let f = 0; f < floors; f++) {
      const fb = f * FH, win = (cx, w, h = 1.55, sill = 0.85) => wins.push({ x: x + cx - w / 2, y: fb + sill, w, h, f, n: 2 });
      if (type === 'W1') win(bw / 2, 1.2);
      else if (type === 'WP') { win(bw * 0.27, 1.35); win(bw * 0.73, 1.35); }
      else if (type === 'TP') { win(bw * 0.3, 1.1); win(bw * 0.72, 1.1); }
      else if (type === 'TL' || type === 'DL') wins.push({ x: x + 0.3, y: fb + 0.87, w: bw - 0.6, h: FH - 1.15, f, n: Math.max(2, Math.round(bw / 1.2)), logg: type });
    }
    x += bw;
  });
  return wins;
}
const rgbs = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;
// Стекло: отражение неба (светлее сверху), занавески/жалюзи, рама с импостами, откос
function drawWindow(g, r, x, y, w, h, ppm, panes = 2) {
  const k = rnd(), warm = rnd() < 0.2;
  const gr = g.createLinearGradient(0, y, 0, y + h);
  gr.addColorStop(0, warm ? rgbs(196, 168, 140) : rgbs(140 + 40 * k, 160 + 34 * k, 176 + 30 * k));
  gr.addColorStop(0.45, warm ? rgbs(110, 98, 92) : rgbs(70 + 24 * k, 86 + 24 * k, 100 + 22 * k));
  gr.addColorStop(1, rgbs(30 + 14 * k, 37 + 14 * k, 45 + 14 * k));
  g.fillStyle = gr; g.fillRect(x, y, w, h);
  const c = rnd();
  if (c < 0.3) { const cw = w * (0.22 + 0.3 * rnd()); g.fillStyle = `rgba(228,216,198,${0.35 + 0.35 * rnd()})`; g.fillRect(rnd() < 0.5 ? x : x + w - cw, y, cw, h); }
  else if (c < 0.42) { g.fillStyle = 'rgba(236,233,226,.55)'; g.fillRect(x, y, w, h * (0.25 + 0.6 * rnd())); }
  else if (c < 0.52) { g.fillStyle = 'rgba(10,12,16,.35)'; g.fillRect(x, y, w, h); }
  if (r) { r.fillStyle = 'rgb(0,34,0)'; r.fillRect(x, y, w, h); }
  // откос: тень сверху и сбоку даёт глубину проёма
  g.fillStyle = 'rgba(0,0,0,.30)'; g.fillRect(x, y, w, Math.max(1, 0.12 * ppm)); g.fillRect(x, y, Math.max(1, 0.07 * ppm), h);
  const fw = Math.max(1, 0.065 * ppm);
  g.fillStyle = COL.frame;
  g.fillRect(x, y, w, fw); g.fillRect(x, y + h - fw, w, fw); g.fillRect(x, y, fw, h); g.fillRect(x + w - fw, y, fw, h);
  for (let i = 1; i < panes; i++) g.fillRect(x + w * i / panes - fw / 2, y, fw, h);
  if (r) { r.fillStyle = 'rgb(0,120,0)'; r.fillRect(x, y, w, fw); r.fillRect(x, y + h - fw, w, fw); }
  g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x - fw, y + h, w + 2 * fw, Math.max(1, 0.05 * ppm)); // отлив
}
function plaster(g, x, y, w, h, ppm, base) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = base; g.fillRect(x, y, w, h);
  const n = w * h / (ppm * ppm * 5);
  for (let i = 0; i < n; i++) {
    const s = (0.6 + rnd() * 2.6) * ppm; g.fillStyle = rnd() < 0.5 ? `rgba(255,255,255,${0.03 + rnd() * 0.05})` : `rgba(110,100,90,${0.025 + rnd() * 0.04})`;
    g.fillRect(x + rnd() * w - s / 2, y + rnd() * h - s / 2, s, s * (0.4 + rnd()));
  }
  g.restore();
}
function brick(g, x, y, w, h, ppm, base) {
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.fillStyle = base; g.fillRect(x, y, w, h);
  const ch = Math.max(2, 0.3 * ppm), bw = Math.max(3, 0.5 * ppm);
  let row = 0;
  for (let yy = y; yy < y + h; yy += ch, row++) {
    for (let xx = x - (row % 2) * bw / 2; xx < x + w; xx += bw) {
      const v = (rnd() - 0.5) * 0.2;
      g.fillStyle = v > 0 ? `rgba(255,226,200,${v})` : `rgba(40,18,8,${-v})`;
      g.fillRect(xx, yy, bw - 1, ch - 1);
    }
    g.fillStyle = 'rgba(0,0,0,.09)'; g.fillRect(x, yy + ch - 1, w, 1);
  }
  g.restore();
}
function facadeTextures(ppm, bands, width, floors, accent) {
  const W = Math.round(width * ppm), H = Math.round(floors * FH * ppm);
  const [c, g] = cv(W, H), [cr, r] = cv(W, H);
  r.fillStyle = 'rgb(0,225,0)'; r.fillRect(0, 0, W, H); // G — шероховатость стен
  const Y = m => H - m * ppm;
  let x = 0;
  bands.forEach(([bw, type]) => {
    const X = x * ppm, BW = bw * ppm;
    if (type[0] === 'W') plaster(g, X, 0, BW, H, ppm, COL.white);
    else brick(g, X, 0, BW, H, ppm, type[0] === 'T' ? COL.terra : COL.dark);
    for (let f = 0; f < floors; f++) {
      const top = Y((f + 1) * FH);
      if (type[0] === 'W') { g.fillStyle = 'rgba(0,0,0,.07)'; g.fillRect(X, top + FH * ppm - 1, BW, 1); }
      if (type === 'TP') { g.fillStyle = 'rgba(40,30,25,.85)'; g.fillRect(X + (bw * 0.5 - 0.3) * ppm, top + (FH - 0.95) * ppm, 0.6 * ppm, 0.45 * ppm); }
      if (type === 'DL' && accent && f % 7 === 6) { g.fillStyle = COL.white; g.fillRect(X, top, BW, 0.55 * ppm); }
    }
    g.fillStyle = 'rgba(0,0,0,.14)'; g.fillRect(X, 0, Math.max(1, 0.08 * ppm), H); // стык полос
    x += bw;
  });
  const wins = facadeLayout(bands, floors);
  wins.forEach(w => {
    const X = w.x * ppm, Yt = Y(w.y + w.h), Ww = w.w * ppm, Hh = w.h * ppm;
    drawWindow(g, r, X, Yt, Ww, Hh, ppm, w.n);
    if (w.logg) { // ограждение лоджии и торец плиты
      const sp = 0.85 * ppm;
      g.fillStyle = w.logg === 'DL' ? '#47322A' : '#A8623F'; g.fillRect(X - 0.3 * ppm, Yt + Hh, Ww + 0.6 * ppm, sp);
      g.fillStyle = 'rgba(255,255,255,.18)'; g.fillRect(X - 0.3 * ppm, Yt + Hh, Ww + 0.6 * ppm, Math.max(1, 0.06 * ppm));
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(X - 0.3 * ppm, Yt + Hh + sp - 2, Ww + 0.6 * ppm, 2);
    }
  });
  grain(g, W, H, W * H / 80, 0.05);
  return { map: tex(c), rough: tex(cr, { srgb: false }), wins };
}
// Вечерние огни: маска светящихся окон (низкое разрешение, nVar вариантов подряд по ширине)
function litTexture(wins, width, floors, nVar, prob) {
  const ppm = 4, W = Math.round(width * nVar * ppm), H = Math.round(floors * FH * ppm), [c, g] = cv(W, H);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  const warm = ['255,190,110', '255,206,140', '255,222,170', '246,232,205', '255,180,95'];
  for (let v = 0; v < nVar; v++) wins.forEach(w => {
    const panes = w.logg ? w.n : 1;
    for (let k = 0; k < panes; k++) {
      if (rnd() > prob * (w.f > 1 ? 1 : 0.5)) continue;
      const pw = w.w / panes, x = (v * width + w.x + k * pw) * ppm, y = H - (w.y + w.h) * ppm;
      g.fillStyle = `rgba(${pick(warm)},${0.55 + 0.45 * rnd()})`;
      g.fillRect(x + 0.12 * ppm, y + 0.12 * ppm, pw * ppm - 0.24 * ppm, w.h * ppm - 0.2 * ppm);
    }
  });
  const t = tex(c); t.repeat.set(1 / nVar, 1);
  return t;
}
function plinthTexture(ppm) {
  const W = Math.round(MOD * ppm), H = Math.round(PLINTH * ppm), [c, g] = cv(W, H), [cr, r] = cv(W, H);
  g.fillStyle = '#4A3A31'; g.fillRect(0, 0, W, H); r.fillStyle = 'rgb(0,200,0)'; r.fillRect(0, 0, W, H);
  for (let y = 0; y < H; y += Math.max(2, 0.6 * ppm)) { g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(0, y, W, 1); }
  for (let x = 0; x < W; x += Math.max(3, 1.2 * ppm)) { g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(x, 0, 1, H); }
  const fronts = [];
  for (let x = 1.2; x < MOD - 2; x += 3.6) if (Math.abs(x + 1.3 - MOD / 2) > 2) fronts.push(x);
  fronts.forEach(x => {
    const X = x * ppm, y = 0.55 * ppm, w = 2.7 * ppm, h = 3.0 * ppm;
    // витрина: интерьер магазина/кафе за стеклом
    const gr = g.createLinearGradient(0, y, 0, y + h);
    gr.addColorStop(0, '#B9AE9C'); gr.addColorStop(0.35, '#6F655A'); gr.addColorStop(1, '#2C2824');
    g.fillStyle = gr; g.fillRect(X, y, w, h);
    g.fillStyle = 'rgba(255,240,215,.35)'; for (let k = 0; k < 3; k++) g.fillRect(X + (0.3 + k * 0.8) * ppm, y + 1.4 * ppm, 0.5 * ppm, 1.2 * ppm);
    r.fillStyle = 'rgb(0,30,0)'; r.fillRect(X, y, w, h);
    g.fillStyle = '#2A2320'; const fw = Math.max(1, 0.08 * ppm);
    g.fillRect(X, y, w, fw); g.fillRect(X, y + h - fw, w, fw); g.fillRect(X, y, fw, h); g.fillRect(X + w - fw, y, fw, h); g.fillRect(X + w / 2, y, fw, h);
    g.fillStyle = 'rgba(232,226,214,.85)'; g.fillRect(X + 0.4 * ppm, 3.75 * ppm, w - 0.8 * ppm, 0.32 * ppm); // вывеска
  });
  // входная группа в подъезд
  g.fillStyle = '#2B201A'; g.fillRect((MOD / 2 - 1.6) * ppm, 0.3 * ppm, 3.2 * ppm, 3.6 * ppm);
  drawWindow(g, r, (MOD / 2 - 1.2) * ppm, 0.9 * ppm, 2.4 * ppm, 2.9 * ppm, ppm, 2);
  grain(g, W, H, W * H / 60, 0.06);
  return { map: tex(c), rough: tex(cr, { srgb: false }), fronts };
}
function plinthLit(fronts, nVar) {
  const ppm = 4, W = Math.round(MOD * nVar * ppm), H = Math.round(PLINTH * ppm), [c, g] = cv(W, H);
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  for (let v = 0; v < nVar; v++) fronts.forEach(x => {
    if (rnd() < 0.3) return;
    g.fillStyle = `rgba(${pick(['255,214,160', '255,232,196', '255,200,140'])},${0.6 + 0.4 * rnd()})`;
    g.fillRect((v * MOD + x + 0.1) * ppm, H - 3.5 * ppm, 2.5 * ppm, 2.8 * ppm);
  });
  const t = tex(c); t.repeat.set(1 / nVar, 1);
  return t;
}
function solidTexture(base, size = 256, a = 0.06, n = 3000) {
  const [c, g] = cv(size, size); g.fillStyle = base; g.fillRect(0, 0, size, size); grain(g, size, size, n, a); return tex(c);
}
// Плоская кровля: мембрана с швами, пятна (8×8 м на текстуру, мировые UV)
function roofTexture() {
  const S = 256, [c, g] = cv(S, S);
  g.fillStyle = '#B9B6AF'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 160; i++) { const rr = 6 + rnd() * 40; g.fillStyle = `rgba(${rnd() < 0.5 ? '255,255,255' : '60,55,50'},${0.03 + rnd() * 0.05})`; g.beginPath(); g.arc(rnd() * S, rnd() * S, rr, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,.16)'; for (let x = 0; x < S; x += 32) g.fillRect(x, 0, 2, S);
  g.fillStyle = 'rgba(0,0,0,.08)'; for (let x = 2; x < S; x += 32) g.fillRect(x, 0, 1, S);
  grain(g, S, S, 9000, 0.07);
  return tex(c);
}
function stripTex(base, floorH, period = 24) { // фасады школы, садов и др.: ленты окон
  const ppm = 12, S = period * ppm, [c, g] = cv(S, S), [cr, r] = cv(S, S);
  plaster(g, 0, 0, S, S, ppm, base); r.fillStyle = 'rgb(0,215,0)'; r.fillRect(0, 0, S, S);
  for (let y = 0; y < period; y += floorH) {
    const yy = S - (y + floorH) * ppm;
    g.fillStyle = 'rgba(0,0,0,.06)'; g.fillRect(0, yy + floorH * ppm - 2, S, 2);
    for (let x = 0.6; x < period - 1; x += 2.4) drawWindow(g, r, x * ppm, yy + 0.9 * ppm, 1.8 * ppm, (floorH - 1.7) * ppm, ppm, 2);
  }
  grain(g, S, S, 4000, 0.05);
  return { map: tex(c), rough: tex(cr, { srgb: false }) };
}
// «Макет» дома в проекте: стекло с линиями этажей и простенков (6 м × 3 этажа)
function ghostTexture() {
  const W = 96, H = Math.round(96 * 3 * FH / 6), [c, g] = cv(W, H);
  g.fillStyle = 'rgba(255,255,255,.34)'; g.fillRect(0, 0, W, H);
  g.fillStyle = 'rgba(255,255,255,.5)'; for (let x = 0; x < W; x += W / 4) g.fillRect(x, 0, 1, H);
  for (let f = 0; f < 3; f++) { const y = Math.round(f * H / 3); g.fillStyle = 'rgba(255,255,255,.95)'; g.fillRect(0, y, W, 3); }
  return tex(c);
}
function grassTexture() {
  const S = 1024, [c, g] = cv(S, S);
  g.fillStyle = '#58743A'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 3500; i++) {
    const rr = 8 + rnd() * 60; g.fillStyle = `rgba(${pick(['118,148,72', '78,106,48', '100,130,60', '140,148,80'])},${0.06 + rnd() * 0.1})`;
    g.beginPath(); g.arc(rnd() * S, rnd() * S, rr, 0, 7); g.fill();
  }
  grain(g, S, S, 60000, 0.09, 2);
  return tex(c);
}
function sandTexture() {
  const S = 1024, [c, g] = cv(S, S);
  g.fillStyle = '#E2DBCD'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 2500; i++) {
    const rr = 10 + rnd() * 80; g.fillStyle = `rgba(${pick(['214,206,190', '236,232,224', '200,196,184', '186,188,174'])},${0.08 + rnd() * 0.12})`;
    g.beginPath(); g.arc(rnd() * S, rnd() * S, rr, 0, 7); g.fill();
  }
  grain(g, S, S, 50000, 0.08);
  return tex(c);
}
function asphaltTexture() { // вдоль u — 10 м, поперёк v — ширина дороги
  const [c, g] = cv(256, 128);
  g.fillStyle = '#505357'; g.fillRect(0, 0, 256, 128); grain(g, 256, 128, 6000, 0.1);
  g.fillStyle = 'rgba(0,0,0,.08)'; g.fillRect(0, 28, 256, 18); g.fillRect(0, 82, 256, 18); // накатанные полосы
  g.fillStyle = 'rgba(240,240,235,.85)';
  g.fillRect(0, 61, 140, 6);       // прерывистая осевая
  g.fillRect(0, 6, 256, 3); g.fillRect(0, 119, 256, 3); // кромки
  return tex(c);
}
function parkingTexture() { // u — 2.6 м (место), v — глубина ряда
  const [c, g] = cv(64, 128);
  g.fillStyle = '#55585C'; g.fillRect(0, 0, 64, 128); grain(g, 64, 128, 900, 0.1);
  g.fillStyle = 'rgba(245,245,240,.9)'; g.fillRect(0, 0, 3, 52); g.fillRect(0, 76, 3, 52);
  return tex(c);
}
function fieldTexture() {
  const [c, g] = cv(512, 792);
  for (let i = 0; i < 12; i++) { g.fillStyle = i % 2 ? '#4E8A3A' : '#5B9744'; g.fillRect(0, i * 66, 512, 66); }
  grain(g, 512, 792, 9000, 0.06);
  g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 4;
  g.strokeRect(12, 12, 488, 768); g.beginPath(); g.moveTo(12, 396); g.lineTo(500, 396); g.stroke();
  g.beginPath(); g.arc(256, 396, 64, 0, 7); g.stroke();
  g.strokeRect(136, 12, 240, 120); g.strokeRect(136, 660, 240, 120);
  g.strokeRect(206, 12, 100, 40); g.strokeRect(206, 740, 100, 40);
  return tex(c, { repeat: false });
}
function trackTexture(col) { // беговые дорожки: полосы поперёк ленты
  const [c, g] = cv(64, 128);
  g.fillStyle = col; g.fillRect(0, 0, 64, 128); grain(g, 64, 128, 800, 0.08);
  g.fillStyle = 'rgba(255,255,255,.75)'; for (let i = 0; i <= 8; i++) g.fillRect(0, Math.round(i * 127 / 8), 64, 2);
  return tex(c);
}
function rubberTexture(col) {
  const [c, g] = cv(128, 128); g.fillStyle = col; g.fillRect(0, 0, 128, 128); grain(g, 128, 128, 2000, 0.1);
  g.strokeStyle = 'rgba(255,255,255,.7)'; g.lineWidth = 3; g.strokeRect(8, 8, 112, 112); g.beginPath(); g.arc(64, 64, 18, 0, 7); g.stroke();
  return tex(c, { repeat: false });
}

/* ---------- Свет: вечер («золотой час») и день ---------- */
const LOOKS = {
  sunset: {
    sun: [0.72, 0.34, -0.62], sunCol: '#FFCB92', sunI: 5.2, top: '#6F93BE', haze: '#E7CFAF', sunHaze: '#FFC07E', bot: '#8F8A6C',
    disc: '#FFE0B0', hemiSky: '#C4D4E8', hemiGround: '#857A5C', hemiI: 0.12, env: 0.38, lit: 1.2, hdr: 0.85, hdrGain: 0.55, exp: 1.06, dens: 0.5e-4
  },
  day: {
    sun: [0.35, 0.78, -0.52], sunCol: '#FFF6EA', sunI: 4.6, top: '#4F86C6', haze: '#D5DEE6', sunHaze: '#F2EEE4', bot: '#8F9478',
    disc: '#FFF8EE', hemiSky: '#E6EEF8', hemiGround: '#7F8068', hemiI: 0.25, env: 0.6, lit: 0, hdr: 0.55, hdrGain: 0.5, exp: 1.05, dens: 0.45e-4
  }
};

/* ---------- Сцена ---------- */
function buildScene() {
  const renderer = new THREE.WebGLRenderer({ antialias: !LITE || devicePixelRatio < 2, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, LITE ? 1.6 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const aniso = Math.min(LITE ? 4 : 8, renderer.capabilities.getMaxAnisotropy());

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOGU.k3Haze.value, 5000, 8800);
  const cam = new THREE.PerspectiveCamera(30, 1, 4, 9000);

  // Небо: градиент + тёплое свечение к солнцу + облака из HDR (когда загрузится)
  const sunDir = FOGU.k3Sun.value;
  const skyU = {
    top: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, disc: { value: 1 },
    haze: FOGU.k3Haze, sunHaze: FOGU.k3SunHaze, sun: FOGU.k3Sun,
    hdr: { value: null }, hdrOn: { value: 0 }, hdrRot: { value: 0 }, hdrGain: { value: 0.55 }
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `uniform vec3 top, bot, sunCol, haze, sunHaze, sun; uniform float disc, hdrOn, hdrRot, hdrGain; uniform sampler2D hdr; varying vec3 vD;
      void main(){
        vec3 d = normalize(vD); float h = d.y, s = max(dot(d, sun), 0.0);
        vec3 hor = mix(haze, sunHaze, pow(s, 5.0));
        vec3 c = h > 0.0 ? mix(hor, top, pow(clamp(h * 1.25, 0.0, 1.0), 0.55)) : mix(hor, bot, clamp(-h * 6.0, 0.0, 1.0));
        if (hdrOn > 0.0) {
          float u = fract((atan(d.z, d.x) + hdrRot) / 6.2831853 + 0.5), v = 0.5 - asin(clamp(d.y, -1.0, 1.0)) / 3.1415927;
          vec3 e = texture2D(hdr, vec2(u, v)).rgb * hdrGain;
          c = mix(c, mix(c, e, 0.75) * vec3(1.0, 0.97, 0.93), hdrOn * smoothstep(0.01, 0.3, h));
        }
        c += sunCol * (disc * (pow(s, 1400.0) * 40.0 + pow(s, 90.0) * 0.8) + pow(s, 9.0) * 0.28) * smoothstep(-0.03, 0.02, h);
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(5000, 32, 16), skyMat);
  sky.frustumCulled = false; sky.renderOrder = -10;
  sky.onBeforeRender = (r, s, c) => { sky.position.copy(c.position); sky.updateMatrixWorld(); };
  scene.add(sky);
  // Отражения и рассеянный свет: окружение из того же неба (PMREM)
  const pm = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), skyMat));
  let envRT = null;
  function rebuildEnv() {
    skyU.disc.value = 0; const rt = pm.fromScene(envScene, 0.02, 0.1, 100); skyU.disc.value = 1;
    if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture;
  }

  const hemi = new THREE.HemisphereLight('#C4D4E8', '#857A5C', 0.35);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight('#FFCB92', 3.5);
  sun.castShadow = true;
  const SM = LITE ? 2048 : 4096;
  sun.shadow.mapSize.set(SM, SM);
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.4;
  scene.add(sun, sun.target);

  const M = (o, opt) => patch(new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.92, metalness: 0 }, o)), opt);
  const add = (geo, mat, cast = true, recv = true, parent = scene) => {
    const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = recv; parent.add(m); return m;
  };
  const pickables = [];
  const aoBuilt = [], aoGhost = [];

  /* Земля: светлая округа и зелёный квартал */
  const sandT = sandTexture(); sandT.anisotropy = aniso;
  const outer = new THREE.PlaneGeometry(30000, 30000); outer.rotateX(-Math.PI / 2);
  { const uv = outer.attributes.uv, p = outer.attributes.position; for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 260, p.getZ(i) / 260); }
  add(outer, M({ map: sandT, roughness: 1 }, { sand: true }), false, true);
  const grassT = grassTexture(); grassT.anisotropy = aniso;
  add(flatPoly(DATA.ground, 0.12, 140), M({ map: grassT, roughness: 1 }, { grass: true }), false, true);

  /* Дороги, тротуары, дорожки */
  const asphalt = asphaltTexture(); asphalt.anisotropy = aniso;
  const roadGeos = [], walkGeos = [], pathGeos = [];
  const roads = DATA.roads.map(r => ({ w: r.w, line: polyline(smooth(r.p, 4)) }));
  roads.forEach(r => {
    const g = ribbonGeo(r.line.pts, r.w, 0.45);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 10);
    roadGeos.push(g);
    walkGeos.push(ribbonGeo(r.line.pts, r.w + 6, 0.3));
  });
  add(mergeGeometries(walkGeos), M({ map: solidTexture('#BDB8AE', 128, 0.08, 1500), roughness: 0.95 }), false, true);
  add(mergeGeometries(roadGeos), M({ map: asphalt, roughness: 0.88 }), false, true);
  const paths = [...DATA.paths, ...(DATA.walks || [])].map(p => ({ w: p.w, line: polyline(smooth(p.p, 2.5)) }));
  paths.forEach(p => pathGeos.push(ribbonGeo(p.line.pts, p.w, 0.5)));
  DATA.loops.forEach(l => {
    const r = Math.hypot(l.r[0] - l.c[0], l.r[1] - l.c[1]), pts = [];
    for (let i = 0; i <= 64; i++) pts.push([l.c[0] + Math.cos(i / 64 * Math.PI * 2) * r, l.c[1] + Math.sin(i / 64 * Math.PI * 2) * r]);
    pathGeos.push(ribbonGeo(pts, 3.5, 0.5));
    paths.push({ w: 3.5, line: polyline(pts) });
    const disc = new THREE.CircleGeometry(r * 0.45, 32); disc.rotateX(-Math.PI / 2); disc.translate(l.c[0], 0.55, l.c[1]);
    pathGeos.push(disc);
  });
  add(mergeGeometries(pathGeos.map(g => { g.deleteAttribute('uv'); return g; })), M({ color: '#D9D2C4', roughness: 1 }), false, true);

  /* Парковки и машины */
  const lotT = parkingTexture();
  const lotGeos = [], parked = [];
  DATA.lots.forEach(q => {
    // ось — длинная сторона четырёхугольника
    const e1 = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]), e2 = Math.hypot(q[3][0] - q[0][0], q[3][1] - q[0][1]);
    const o = q[0], A = e1 >= e2 ? q[1] : q[3], B = e1 >= e2 ? q[3] : q[1];
    const ax = [(A[0] - o[0]), (A[1] - o[1])], La = Math.hypot(...ax); ax[0] /= La; ax[1] /= La;
    const bx = [(B[0] - o[0]), (B[1] - o[1])], Lb = Math.hypot(...bx); bx[0] /= Lb; bx[1] /= Lb;
    const g = flatPoly(q, 0.55);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const dx = p.getX(i) - o[0], dz = p.getZ(i) - o[1];
      uv.setXY(i, (dx * ax[0] + dz * ax[1]) / 2.6, (dx * bx[0] + dz * bx[1]) / Math.max(10, Lb / 2));
    }
    lotGeos.push(g);
    const rows = Math.max(1, Math.floor(Lb / 15));
    for (let rr = 0; rr < rows * 2; rr++) {
      const v = (Math.floor(rr / 2) * 2 + (rr % 2 ? 1.5 : 0.5)) / (rows * 2) * Lb;
      for (let s = 2; s < La - 2; s += 2.6) {
        if (rnd() < 0.3) continue;
        parked.push({ x: o[0] + ax[0] * s + bx[0] * v, z: o[1] + ax[1] * s + bx[1] * v, ry: Math.atan2(-bx[1], bx[0]) + (rr % 2 ? Math.PI : 0) + (rnd() - 0.5) * 0.06 });
      }
    }
  });
  add(mergeGeometries(lotGeos), M({ map: lotT, roughness: 0.9 }), false, true);

  // Машина-силуэт: кузов по профилю, стеклянный «фонарь», крыша в цвет кузова, две оси колёс.
  // Ось x — вдоль машины (капот к +x), цвет кузова — через instanceColor
  function carGeometry() {
    const paint = (g, c) => { g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const ext = (pts, depth) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: false, curveSegments: 1 }); g.translate(0, 0, -depth / 2); return g; };
    const body = ext([[-2.2, 0.3], [2.16, 0.3], [2.24, 0.58], [2.1, 0.84], [1.0, 0.95], [-1.45, 0.97], [-2.14, 0.9], [-2.24, 0.62]], 1.76);
    const cabin = ext([[-1.5, 0.94], [1.06, 0.93], [0.42, 1.4], [-0.98, 1.4]], 1.6);
    const roof = new THREE.BoxGeometry(1.38, 0.07, 1.5); roof.translate(-0.27, 1.42, 0);
    const parts = [paint(body, [1, 1, 1]), paint(cabin, [0.1, 0.12, 0.15]), paint(roof, [1, 1, 1])];
    [-1.36, 1.36].forEach(x => { const w = new THREE.CylinderGeometry(0.33, 0.33, 1.82, 8, 1); w.rotateX(Math.PI / 2); w.translate(x, 0.33, 0); parts.push(paint(w, [0.05, 0.05, 0.05])); });
    return mergeGeometries(parts);
  }
  const CAR_COLS = ['#F4F4F2', '#F4F4F2', '#EDEDEA', '#1C1D20', '#1C1D20', '#9CA2A8', '#B9BDC1', '#4F5F78', '#7E2B26', '#2E4A3A', '#C8C0AE', '#2F3F5C', '#5A5E63'];
  const carMat = M({ vertexColors: true, roughness: 0.32, metalness: 0.35, envMapIntensity: 1.1 });
  const carGeo = carGeometry();
  const nMove = LITE ? 18 : 40;
  const cars = new THREE.InstancedMesh(carGeo, carMat, parked.length + nMove);
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  parked.forEach((c, i) => {
    dummy.position.set(c.x, 0.55, c.z); dummy.rotation.set(0, c.ry, 0); dummy.scale.set(0.95 + rnd() * 0.12, 1, 1); dummy.updateMatrix();
    cars.setMatrixAt(i, dummy.matrix); cars.setColorAt(i, col.set(pick(CAR_COLS)));
  });
  const movers = [];
  const carRoads = roads;
  for (let i = 0; i < nMove; i++) {
    const r = carRoads[i % carRoads.length], dir = rnd() > 0.5 ? 1 : -1;
    movers.push({ i: parked.length + i, r, s: rnd() * r.line.total, v: (8 + rnd() * 6) * dir, lane: dir * r.w * 0.24 });
    cars.setColorAt(parked.length + i, col.set(pick(CAR_COLS)));
  }
  cars.castShadow = true; cars.receiveShadow = true; cars.frustumCulled = false; scene.add(cars);

  /* Спортивные объекты */
  // Главный стадион: поле 105×68 в начале координат, беговая дорожка 400 м
  const field = new THREE.PlaneGeometry(68, 105); field.rotateX(-Math.PI / 2); field.translate(0, 0.7, 0);
  add(field, M({ map: fieldTexture(), roughness: 1 }), false, true);
  function stadiumLine(cx, cz, ang, straight, radius) {
    const pts = [], ca = Math.cos(ang), sa = Math.sin(ang), P = (u, v) => [cx + u * ca - v * sa, cz + u * sa + v * ca];
    const n = 24;
    for (let i = 0; i <= n; i++) pts.push(P(-straight / 2 + straight * i / n, -radius));
    for (let i = 1; i <= n; i++) { const t = -Math.PI / 2 + Math.PI * i / n; pts.push(P(straight / 2 + Math.cos(t) * radius, Math.sin(t) * radius)); }
    for (let i = 1; i <= n; i++) pts.push(P(straight / 2 - straight * i / n, radius));
    for (let i = 1; i <= n; i++) { const t = Math.PI / 2 + Math.PI * i / n; pts.push(P(-straight / 2 + Math.cos(t) * radius, Math.sin(t) * radius)); }
    return pts;
  }
  {
    const tg = ribbonGeo(stadiumLine(0, 0, Math.PI / 2, 84.4, 41.5), 10, 0.62);
    const uv = tg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 8);
    add(tg, M({ map: trackTexture('#BDB9B2'), roughness: 0.95 }), false, true);
    const apron = flatPoly(stadiumLine(0, 0, Math.PI / 2, 84.4, 36.5), 0.6); add(apron, M({ color: '#5A8F44' }), false, true);
  }
  // Малый стадион с красной дорожкой
  {
    const [L, R, T, B] = DATA.stadium2;
    const cx = (L[0] + R[0] + T[0] + B[0]) / 4, cz = (L[1] + R[1] + T[1] + B[1]) / 4;
    const len = Math.hypot(R[0] - L[0], R[1] - L[1]), wid = Math.hypot(B[0] - T[0], B[1] - T[1]);
    const ang = Math.atan2(R[1] - L[1], R[0] - L[0]), rad = wid / 2 - 4;
    const tg = ribbonGeo(stadiumLine(cx, cz, ang, Math.max(10, len - wid), rad), 7, 0.62);
    const uv = tg.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 8);
    add(tg, M({ map: trackTexture('#B5503B'), roughness: 0.95 }), false, true);
    add(flatPoly(stadiumLine(cx, cz, ang, Math.max(10, len - wid), rad - 3.5), 0.6), M({ color: '#2E8C78' }), false, true);
    const f = new THREE.PlaneGeometry(Math.max(20, len - wid) * 0.95, rad * 1.5); f.rotateX(-Math.PI / 2); f.rotateY(-ang); f.translate(cx, 0.68, cz);
    add(f, M({ map: fieldTexture(), roughness: 1 }), false, true);
  }
  // Корты во дворах
  const courtCols = ['#B5503B', '#3E7FA8', '#C4683F'];
  DATA.courts.forEach((q, i) => {
    const g = flatPoly(q, 0.6, 1); const p = g.attributes.position, uv = g.attributes.uv;
    const [x0, z0, x1, z1] = bbox(q); for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) - x0) / (x1 - x0), (p.getZ(k) - z0) / (z1 - z0));
    add(g, M({ map: rubberTexture(courtCols[i % 3]) }), false, true);
  });
  // Площадь у школы: «гальки» — светлое мощение
  {
    const gs = DATA.pebbles.map(([x, z], i) => { const g = new THREE.CircleGeometry(4.5 + (i % 3) * 1.2, 24); g.rotateX(-Math.PI / 2); g.scale(1.35, 1, 1); g.rotateY(rnd() * 3); g.translate(x, 0.55, z); return g; });
    add(mergeGeometries(gs), M({ color: '#D3CBBB', roughness: 1 }), false, true);
  }

  /* Общественные здания */
  const roofMat = M({ map: roofTexture(), roughness: 0.95 }, { roof: 8 });
  const schoolTex = stripTex('#E8E3DA', 3.9);
  const schoolMat = M({ map: schoolTex.map, roughnessMap: schoolTex.rough, roughness: 1 });
  schoolTex.map.repeat.set(1 / 24, 1 / 24); schoolTex.rough.repeat.set(1 / 24, 1 / 24);
  const named = (mesh, info) => { mesh.userData.place = info; pickables.push(mesh); return mesh; };
  const roofBits = [];
  const roofKit = (q, h, n) => { // вентшахты и блоки кондиционеров на плоских крышах
    const [x0, z0, x1, z1] = bbox(q);
    for (let i = 0, k = 0; i < n * 6 && k < n; i++) {
      const x = lerp(x0, x1, 0.15 + rnd() * 0.7), z = lerp(z0, z1, 0.15 + rnd() * 0.7);
      if (!pip(x, z, q)) continue; k++;
      const b = new THREE.BoxGeometry(1.2 + rnd() * 2.4, 0.9 + rnd() * 0.8, 1.2 + rnd() * 1.6); b.rotateY(rnd() * 3); b.translate(x, h + 0.5, z); roofBits.push(b);
    }
  };
  DATA.school.forEach((q, i) => {
    const h = i >= 4 ? (i === 6 ? 19 : 13) : 16;
    named(add(prismGeo(q, h), [roofMat, schoolMat]), { name: 'Школа на 2 500 мест', spot: 'school' });
    roofKit(q, h, 3); aoBuilt.push({ pts: q, w: 6, a: 0.34 });
  });
  const kinderTex = stripTex('#F0E8D8', 3.6); kinderTex.map.repeat.set(1 / 24, 1 / 24); kinderTex.rough.repeat.set(1 / 24, 1 / 24);
  const kinderMat = M({ map: kinderTex.map, roughnessMap: kinderTex.rough, roughness: 1 });
  DATA.kinder.forEach(q => { named(add(prismGeo(q, 11), [roofMat, kinderMat]), { name: 'Детский сад', spot: 'kindergarten' }); roofKit(q, 11, 2); aoBuilt.push({ pts: q, w: 5, a: 0.32 }); });
  const boxTex = stripTex('#D9D6CF', 4.6); boxTex.map.repeat.set(1 / 24, 1 / 24); boxTex.rough.repeat.set(1 / 24, 1 / 24);
  const boxMat = M({ map: boxTex.map, roughnessMap: boxTex.rough, roughness: 1 });
  DATA.boxes.forEach((b, i) => {
    const m = add(prismGeo(b.p, b.h), [roofMat, boxMat]);
    if (i === 0) named(m, { name: 'Спортивно-оздоровительный комплекс', spot: 'sport' });
    if (i === 3) named(m, { name: 'Паркинг', spot: 'parking' });
    roofKit(b.p, b.h, 3); aoBuilt.push({ pts: b.p, w: 6, a: 0.34 });
  });
  // Храм: кирпич, белые карнизы, золотые купола
  {
    const g = new THREE.Group(), [x, z] = DATA.church; g.position.set(x, 0, z);
    g.rotation.y = -DATA.houses.find(h => h.id === 'E2').a + Math.PI / 2;
    const brick = M({ map: solidTexture('#B4573E', 128, 0.1, 2500), roughness: 0.9 }), white = M({ color: '#F2ECE3' });
    const gold = M({ color: '#E0B04E', metalness: 1, roughness: 0.25, envMapIntensity: 1.4 });
    const part = (geo, mat, px, py, pz) => { const m = add(geo, mat, true, true, g); m.position.set(px, py, pz); return m; };
    part(new THREE.BoxGeometry(36, 15, 20), brick, 0, 7.5, 0);
    part(new THREE.BoxGeometry(20, 15, 34), brick, 2, 7.5, 0);
    part(new THREE.BoxGeometry(37, 1.2, 21), white, 0, 15.3, 0);
    part(new THREE.BoxGeometry(21, 1.2, 35), white, 2, 15.3, 0);
    part(new THREE.CylinderGeometry(9, 9, 6, 32, 1, true, 0, Math.PI), brick, 18, 7.5, 0).rotation.y = Math.PI / 2;
    part(new THREE.CylinderGeometry(6.4, 6.4, 10, 24), white, 2, 21, 0);
    part(new THREE.SphereGeometry(7.2, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), gold, 2, 26, 0);
    part(new THREE.CylinderGeometry(0.25, 0.25, 6, 6), gold, 2, 35, 0);
    part(new THREE.BoxGeometry(9, 30, 9), brick, -21, 15, 0);
    part(new THREE.BoxGeometry(9.6, 1, 9.6), white, -21, 30.5, 0);
    part(new THREE.SphereGeometry(4, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), gold, -21, 31, 0);
    for (const [px, pz] of [[-6, 10.3], [6, 10.3], [-6, -10.3], [6, -10.3]]) part(new THREE.BoxGeometry(2.4, 4.5, 0.3), M({ color: '#2B3540' }), px, 8, pz);
    scene.add(g);
    g.traverse(o => { if (o.isMesh) { o.userData.place = { name: 'Храм', spot: 'church' }; pickables.push(o); } });
  }

  /* Жилые дома */
  const ppm = LITE ? 10 : 18;
  const fac = facadeTextures(ppm, BANDS, MOD, FLOORS, true);
  const endFac = facadeTextures(ppm, END_BANDS, 17.5, FLOORS, false);
  const plinth = plinthTexture(ppm);
  [fac, endFac, plinth].forEach(t => { t.map.anisotropy = aniso; t.rough.anisotropy = aniso; });
  const NV = 3, litFac = litTexture(fac.wins, MOD, FLOORS, NV, 0.12), litEnd = litTexture(endFac.wins, 17.5, FLOORS, NV, 0.12), litPl = plinthLit(plinth.fronts, NV);
  const litMats = [];
  // Материал фасада для конкретного дома: общие текстуры, свой «рисунок» вечерних окон
  const facadeMat = (t, lit, v) => {
    const e = lit.clone(); e.offset.set(v / NV, 0);
    const m = M({ map: t.map, roughnessMap: t.rough, roughness: 1, emissive: '#FFFFFF', emissiveMap: e, emissiveIntensity: LOOKS.sunset.lit, envMapIntensity: 1.0 });
    litMats.push(m); return m;
  };
  const plinthEnd = M({ color: '#4A3A31' });
  const whiteMat = M({ color: '#EFECE6' });
  const techMat = M({ map: solidTexture('#D8D3CB', 128, 0.06, 1200), roughness: 0.9 });
  const reliefMat = M({ vertexColors: true, roughness: 0.85 });
  const ghostT = ghostTexture(); ghostT.anisotropy = aniso;
  const ghostMat = patch(new THREE.MeshStandardMaterial({ color: '#FFFFFF', map: ghostT, transparent: true, opacity: 0.62, roughness: 0.3, metalness: 0, depthWrite: false, envMapIntensity: 1.2 }));
  const ghostLines = [];
  const houses = [], ghosts = [];
  const WHITE3 = [0.93, 0.92, 0.89], DARK3 = [0.29, 0.2, 0.15], TERRA3 = [0.66, 0.38, 0.25];
  let builtNo = 0;
  DATA.houses.forEach(h => {
    const g = new THREE.Group(); g.position.set(h.x, 0, h.z); g.rotation.y = -h.a;
    const L = h.L, D = h.D;
    h.sections = Math.max(1, Math.round(L / MOD));
    if (h.built) {
      const v = builtNo++ % NV;
      const facMat = facadeMat(fac, litFac, v), endMat = facadeMat(endFac, litEnd, (v + 1) % NV), plinthMat = facadeMat(plinth, litPl, v);
      const bodyH = FLOORS * FH;
      const geo = new THREE.BoxGeometry(L, bodyH, D);
      const uv = geo.attributes.uv; // длинные фасады (±z): повтор секции по длине
      for (let k = 16; k < 24; k++) uv.setX(k, uv.getX(k) * h.sections);
      const body = add(geo, [endMat, endMat, roofMat, roofMat, facMat, facMat], true, true, g);
      body.position.y = PLINTH + bodyH / 2;
      const pgeo = new THREE.BoxGeometry(L + 0.3, PLINTH, D + 0.3), puv = pgeo.attributes.uv;
      for (let k = 16; k < 24; k++) puv.setX(k, puv.getX(k) * h.sections);
      const pl = add(pgeo, [plinthEnd, plinthEnd, roofMat, roofMat, plinthMat, plinthMat], true, true, g); pl.position.y = PLINTH / 2;
      const top = PLINTH + bodyH;
      // Рельеф фасада: рамки лоджий (вертикальные рёбра) и торцы плит — дают тени в косом свете
      const rel = [], per = L / h.sections, sc = per / MOD;
      const box = (w, hh, d, x, y, z, c, ry = 0) => {
        const b = new THREE.BoxGeometry(w, hh, d); if (ry) b.rotateY(ry); b.translate(x, y, z); b.deleteAttribute('uv');
        const a = new Float32Array(b.attributes.position.count * 3); for (let i = 0; i < a.length; i += 3) a.set(c, i); b.setAttribute('color', new THREE.BufferAttribute(a, 3)); rel.push(b);
      };
      const loggias = (bands, width, span, count, place) => {
        for (let s = 0; s < count; s++) {
          let bx = 0;
          bands.forEach(([bw, type]) => {
            if (type === 'TL' || type === 'DL') {
              const c = type === 'DL' ? DARK3 : TERRA3;
              [bx, bx + bw].forEach(e => place('fin', (s * width + e) * span, 0, WHITE3));
              if (!LITE) for (let f = 1; f < FLOORS; f++) place('slab', (s * width + bx + bw / 2) * span, f, c, bw * span);
            }
            bx += bw;
          });
        }
      };
      [1, -1].forEach(side => loggias(BANDS, MOD, sc, h.sections, (kind, t, f, c, w) => {
        const x = side > 0 ? -L / 2 + t : L / 2 - t, z = side * (D / 2 + 0.22);
        if (kind === 'fin') box(0.22, bodyH, 0.5, x, PLINTH + bodyH / 2, z, c);
        else box(w - 0.22, 0.18, 0.42, x, PLINTH + f * FH + 0.02, z, c);
      }));
      [1, -1].forEach(side => loggias(END_BANDS, 17.5, D / 17.5, 1, (kind, t, f, c, w) => {
        const z = side > 0 ? D / 2 - t : -D / 2 + t, x = side * (L / 2 + 0.22);
        if (kind === 'fin') box(0.5, bodyH, 0.22, x, PLINTH + bodyH / 2, z, c);
        else box(0.42, 0.18, w - 0.22, x, PLINTH + f * FH + 0.02, z, c);
      }));
      // козырёк над витринами первого этажа
      [1, -1].forEach(side => box(L + 0.2, 0.22, 1.3, 0, PLINTH - 0.25, side * (D / 2 + 0.8), WHITE3));
      add(mergeGeometries(rel), reliefMat, true, true, g);
      // парапет, технические надстройки, вентиляция, козырьки входов
      const par = [];
      [[L + 0.6, D / 2], [L + 0.6, -D / 2]].forEach(([w, z]) => { const b = new THREE.BoxGeometry(w, 1.4, 0.5); b.translate(0, top + 0.7, z); par.push(b); });
      [[L / 2], [-L / 2]].forEach(([x]) => { const b = new THREE.BoxGeometry(0.5, 1.4, D + 0.6); b.translate(x, top + 0.7, 0); par.push(b); });
      add(mergeGeometries(par), whiteMat, true, true, g);
      const tech = [];
      for (let s = 0; s < h.sections; s++) {
        const cx = -L / 2 + (s + 0.5) * L / h.sections;
        const b = new THREE.BoxGeometry(8, 3.6, 7.5); b.translate(cx, top + 1.8, 0); tech.push(b);
        const b2 = new THREE.BoxGeometry(3, 2.2, 3); b2.translate(cx + 6, top + 1.1, 2); tech.push(b2);
        const b3 = new THREE.BoxGeometry(1.6, 1.2, 1.6); b3.translate(cx - 7 - rnd() * 4, top + 0.6, -3 + rnd() * 6); tech.push(b3);
        for (let k = 0; k < 3; k++) { const p = new THREE.CylinderGeometry(0.25, 0.25, 1.6, 6); p.translate(cx - 12 + rnd() * 24, top + 0.8, (rnd() - 0.5) * 10); tech.push(p); }
        const c = new THREE.BoxGeometry(5, 0.3, 2.2); c.translate(cx, 3.6, -D / 2 - 1.1); tech.push(c);
      }
      add(mergeGeometries(tech.map(t => { t.deleteAttribute('uv'); return t; })), techMat, true, true, g);
      body.userData.house = h; pickables.push(body);
      h.mesh = body; h.top = top; houses.push(h);
      aoBuilt.push({ pts: rectPts(h.x, h.z, h.a, L + 1.4, D + 1.4), w: 10, a: 0.42 });
    } else {
      const geo = new THREE.BoxGeometry(L, h.H, D);
      boxUV(geo, L, h.H, D, 6, 3 * FH);
      const body = add(geo, ghostMat, false, false, g); body.position.y = h.H / 2; body.renderOrder = 2;
      body.userData.house = h; pickables.push(body);
      // контур — «архитектурный макет»
      const e = new THREE.EdgesGeometry(geo); e.translate(0, h.H / 2, 0);
      e.applyMatrix4(new THREE.Matrix4().makeRotationY(-h.a)); e.translate(h.x, 0, h.z); ghostLines.push(e);
      h.mesh = body; h.top = h.H; ghosts.push(g);
      aoGhost.push({ pts: rectPts(h.x, h.z, h.a, L, D), w: 7, a: 0.16 });
    }
    scene.add(g);
  });
  const lines = new THREE.LineSegments(mergeGeometries(ghostLines), patch(new THREE.LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.55, depthWrite: false })));
  lines.renderOrder = 3; scene.add(lines);
  ghosts.push(lines);
  if (roofBits.length) add(mergeGeometries(roofBits.map(b => { b.deleteAttribute('uv'); return b; })), techMat, true, true);
  // Контактные тени у стен
  const aoMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const aoB = new THREE.Mesh(aoGeometry(aoBuilt, 0.8), aoMat); aoB.renderOrder = 1; scene.add(aoB);
  const aoG = new THREE.Mesh(aoGeometry(aoGhost, 0.8), aoMat); aoG.renderOrder = 1; scene.add(aoG); ghosts.push(aoG);

  /* Деревья */
  const blockers = [];
  DATA.houses.forEach(h => { const c = Math.cos(-h.a), s = Math.sin(-h.a); blockers.push({ kind: 'rect', x: h.x, z: h.z, c, s, hl: h.L / 2 + 7, hd: h.D / 2 + 9 }); });
  [...DATA.school, ...DATA.kinder, ...DATA.boxes.map(b => b.p), ...DATA.lots, ...DATA.courts].forEach(q => blockers.push({ kind: 'poly', q, bb: bbox(q, 4) }));
  blockers.push({ kind: 'circle', x: 0, z: 0, r: 82 });
  { const [L, R] = DATA.stadium2; blockers.push({ kind: 'circle', x: (L[0] + R[0]) / 2, z: (L[1] + R[1]) / 2, r: 60 }); }
  blockers.push({ kind: 'circle', x: DATA.church[0], z: DATA.church[1], r: 32 });
  DATA.pebbles.forEach(([x, z]) => blockers.push({ kind: 'circle', x, z, r: 10 }));
  const lines2 = [...roads.map(r => ({ pts: r.line.pts, r: r.w / 2 + 4.5 })), ...paths.map(p => ({ pts: p.line.pts, r: p.w / 2 + 1.5 }))]
    .map(l => ({ ...l, bb: bbox(l.pts, l.r) }));
  function blocked(x, z) {
    for (const b of blockers) {
      if (b.kind === 'rect') { const dx = x - b.x, dz = z - b.z, u = dx * b.c + dz * b.s, v = -dx * b.s + dz * b.c; if (Math.abs(u) < b.hl && Math.abs(v) < b.hd) return true; }
      else if (b.kind === 'circle') { if (Math.hypot(x - b.x, z - b.z) < b.r) return true; }
      else if (x > b.bb[0] && x < b.bb[2] && z > b.bb[1] && z < b.bb[3] && pip(x, z, b.q)) return true;
    }
    for (const l of lines2) {
      if (x < l.bb[0] || x > l.bb[2] || z < l.bb[1] || z > l.bb[3]) continue;
      for (let i = 0; i < l.pts.length - 1; i += 1) if (segDist(x, z, l.pts[i], l.pts[i + 1]) < l.r) return true;
    }
    return false;
  }
  const noise = (x, z) => {
    const s = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
    const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, u = fx * fx * (3 - 2 * fx), w = fz * fz * (3 - 2 * fz);
    return lerp(lerp(s(ix, iz), s(ix + 1, iz), u), lerp(s(ix, iz + 1), s(ix + 1, iz + 1), u), w);
  };
  const fbm = (x, z) => noise(x / 90, z / 90) * 0.6 + noise(x / 32, z / 32) * 0.3 + noise(x / 12, z / 12) * 0.1;
  const trees = [];
  const density = LITE ? 0.55 : 1;
  DATA.forests.forEach(fz => {
    const [x0, z0, x1, z1] = bbox(fz.p), step = 6.6 / Math.sqrt(fz.d * density);
    for (let x = x0; x < x1; x += step) for (let z = z0; z < z1; z += step) {
      const px = x + (rnd() - 0.5) * step, pz = z + (rnd() - 0.5) * step;
      if (!pip(px, pz, fz.p)) continue;
      if (fz.d < 0.3 && fbm(px, pz) < 0.5) continue;
      if (fz.d >= 0.3 && fz.d < 0.9 && fbm(px, pz) < 0.38) continue;
      if (fz.d >= 0.9 && fbm(px, pz) < 0.2) continue;
      if (blocked(px, pz)) continue;
      trees.push({ x: px, z: pz, s: 0.75 + rnd() * 0.6, k: rnd() < 0.15 ? 1 : 0, pale: false });
    }
  });
  // Леса за пределами квартала (светлая земля с рощами, как на рендере)
  {
    const step = (LITE ? 17 : 12.5);
    for (let x = -1500; x < 1700; x += step) for (let z = -1300; z < 1200; z += step) {
      const px = x + (rnd() - 0.5) * step, pz = z + (rnd() - 0.5) * step;
      if (pip(px, pz, DATA.ground)) continue;
      const n = fbm(px + 900, pz - 400);
      if (n < 0.52) continue;
      trees.push({ x: px, z: pz, s: 0.85 + rnd() * 0.65, k: 2, pale: true, tall: rnd() < 0.3 });
    }
  }
  function treeGeos() {
    // Крона: «облачная» сфера с неровностями; нормали — от центра шара (мягкий свет, как у листвы)
    const blob = (r, det, x, y, z, sq = 0.9) => {
      let g = new THREE.IcosahedronGeometry(r, det); g.deleteAttribute('uv'); g.deleteAttribute('normal');
      g = mergeVertices(g);
      const p = g.attributes.position, c = new Float32Array(p.count * 3), nr = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const vx = p.getX(i), vy = p.getY(i), vz = p.getZ(i), k = 0.86 + rnd() * 0.28, L = Math.hypot(vx, vy, vz) || 1;
        p.setXYZ(i, vx * k + x, vy * k * sq + y, vz * k + z);
        nr.set([vx / L, vy / L * 0.9 + 0.1, vz / L], i * 3);
        const sh = 0.6 + 0.5 * (vy / r + 1) / 2 + (rnd() - 0.5) * 0.1;
        c.set([sh, sh, sh], i * 3);
      }
      g.setAttribute('normal', new THREE.BufferAttribute(nr, 3)); g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    };
    const paint = (g, col) => { g.deleteAttribute('uv'); const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(col, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    const trunk = (h = 4.2) => { const t = new THREE.CylinderGeometry(0.26, 0.4, h, 5, 1, true); t.translate(0, h / 2, 0); return paint(t, [0.3, 0.23, 0.17]); };
    const decid = mergeGeometries([trunk(), blob(4.2, 1, 0, 7.6, 0), blob(3.1, 0, 2.1, 8.8, 0.9), blob(2.9, 0, -1.7, 9.3, -1.2)]);
    const cone = (r, h, y) => { const g = new THREE.ConeGeometry(r, h, 8, 1, true); g.translate(0, y, 0);
      const p = g.attributes.position, c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { const sh = 0.6 + 0.45 * ((p.getY(i) - y) / h + 0.5); c.set([sh, sh, sh], i * 3); }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.deleteAttribute('uv'); return g; };
    const conif = mergeGeometries([trunk(), cone(3.6, 6.5, 6.2), cone(2.7, 6, 9.6)]);
    // дальний лес: только крона (ствол сверху не виден), «высокий» вариант — вытянутый
    const far = mergeGeometries([trunk(2.4), blob(4.6, 0, 0, 6.6, 0, 0.95), blob(3.2, 0, 1.2, 8.4, 0.6)]);
    return [decid, conif, far];
  }
  const [decidG, conifG, farG] = treeGeos();
  const treeMat = M({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.6 }, { tree: true });
  const GREENS = ['#5E8A3E', '#6C9545', '#527D38', '#7CA04A', '#668F42', '#88A853', '#719A3F'];
  const PALES = ['#5C7049', '#667A52', '#54683F', '#728257', '#687A5A', '#4E6440'];
  const CONIF = ['#3E6A40', '#4A7448', '#426B44'];
  [0, 1, 2].forEach(kind => {
    const list = trees.filter(t => t.k === kind); if (!list.length) return;
    const im = new THREE.InstancedMesh([decidG, conifG, farG][kind], treeMat, list.length);
    list.forEach((t, i) => {
      dummy.position.set(t.x, 0.1, t.z); dummy.rotation.set(0, rnd() * 6.28, 0);
      const sy = t.s * (0.9 + rnd() * 0.35) * (t.tall ? 1.35 : 1); dummy.scale.set(t.s * (t.tall ? 0.8 : 1), sy, t.s * (t.tall ? 0.8 : 1)); dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      im.setColorAt(i, col.set(t.pale ? (t.tall ? pick(CONIF) : pick(PALES)) : kind ? pick(CONIF) : pick(GREENS)));
    });
    im.castShadow = !(LITE && kind === 2); im.receiveShadow = true; scene.add(im);
  });
  scene.userData.trees = trees.length;

  /* Фонари вдоль дорожек */
  {
    const lamp = mergeGeometries([
      (() => { const g = new THREE.CylinderGeometry(0.09, 0.12, 4.5, 6); g.translate(0, 2.25, 0); g.deleteAttribute('uv'); return g; })(),
      (() => { const g = new THREE.BoxGeometry(0.9, 0.18, 0.35); g.translate(0.3, 4.5, 0); g.deleteAttribute('uv'); return g; })()
    ]);
    const spots = [];
    paths.forEach(p => { for (let s = 6; s < p.line.total; s += 28) { const a = p.line.at(s); spots.push([a.x - a.dz * (p.w / 2 + 0.8), a.z + a.dx * (p.w / 2 + 0.8), Math.atan2(-a.dz, a.dx)]); } });
    const im = new THREE.InstancedMesh(lamp, M({ color: '#3A3B3D', roughness: 0.6, metalness: 0.4 }), spots.length);
    spots.forEach(([x, z, r], i) => { dummy.position.set(x, 0, z); dummy.rotation.set(0, r, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
    im.castShadow = true; scene.add(im);
  }

  /* Люди на дорожках и тротуарах: шаг ногами, пары, стоящие, дети */
  const walkLines = [...paths.map(p => ({ line: p.line, off: 0, w: p.w * 0.6 })),
    ...roads.flatMap(r => [{ line: r.line, off: r.w / 2 + 2.4, w: 1.6 }, { line: r.line, off: -(r.w / 2 + 2.4), w: 1.6 }])];
  const weights = walkLines.map(l => l.line.total * (l.off ? 0.5 : 3)), wsum = weights.reduce((a, b) => a + b, 0);
  const pickLine = () => { let r = rnd() * wsum; for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r <= 0) return walkLines[i]; } return walkLines[0]; };
  const nPeople = LITE ? 110 : 260;
  const paintP = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const upperG = (() => { // туловище, руки, таз (~1.75 м вместе с ногами и головой); вперёд — +z
    const torso = new THREE.CylinderGeometry(0.2, 0.17, 0.62, 7); torso.translate(0, 1.2, 0);
    const arms = new THREE.BoxGeometry(0.58, 0.52, 0.13); arms.translate(0, 1.16, 0);
    const hips = new THREE.BoxGeometry(0.32, 0.16, 0.2); hips.translate(0, 0.86, 0);
    return mergeGeometries([paintP(torso, [1, 1, 1]), paintP(arms, [0.94, 0.94, 0.94]), paintP(hips, [0.55, 0.55, 0.6])]);
  })();
  const legG = (() => { const g = new THREE.BoxGeometry(0.13, 0.86, 0.16); g.translate(0, -0.43, 0); g.deleteAttribute('uv'); return g; })();
  const headG = (() => { const g = new THREE.SphereGeometry(0.115, 8, 6); g.translate(0, 1.64, 0); return g; })();
  const pMat = M({ vertexColors: true, roughness: 0.85 });
  const people = new THREE.InstancedMesh(upperG, pMat, nPeople);
  const heads = new THREE.InstancedMesh(headG, M({ roughness: 0.7 }), nPeople);
  const legs = new THREE.InstancedMesh(legG, M({ roughness: 0.85 }), nPeople * 2);
  const CLOTH = ['#E9E4DA', '#2A2F3A', '#B5473A', '#3E6E9C', '#D9A441', '#6B8E5A', '#8A5A8C', '#F2F2F0', '#5C4A3F', '#C9C2B3', '#3B3F45', '#A7B6C4'];
  const PANTS = ['#2B3242', '#22252B', '#3D4A5E', '#5B5148', '#1E2A3C', '#7C7466', '#E2DED5'];
  const SKIN = ['#E8C4A0', '#D9AE88', '#C89A74', '#F0D2B4'];
  const walkers = [];
  for (let i = 0; i < nPeople; i++) {
    const prev = walkers[i - 1], pair = prev && !prev.pair && rnd() < 0.28;
    const l = pair ? prev.l : pickLine(), stand = !pair && rnd() < 0.1, kid = rnd() < 0.08;
    const w = pair
      ? { l, s: prev.s + 0.3, v: prev.v, side: prev.side + (prev.side > 0 ? -0.62 : 0.62), ph: prev.ph + 1.2, sc: 0.9 + rnd() * 0.18, pair: true }
      : { l, s: rnd() * l.line.total, v: stand ? 0 : (1.05 + rnd() * 0.5) * (rnd() > 0.5 ? 1 : -1), side: (rnd() - 0.5) * l.w, ph: rnd() * 6, sc: kid ? 0.6 + rnd() * 0.1 : 0.9 + rnd() * 0.18, face: rnd() * 6.28 };
    walkers.push(w);
    people.setColorAt(i, col.set(pick(CLOTH))); heads.setColorAt(i, col.set(pick(SKIN)));
    col.set(pick(PANTS)); legs.setColorAt(i * 2, col); legs.setColorAt(i * 2 + 1, col);
  }
  people.castShadow = legs.castShadow = true; people.frustumCulled = heads.frustumCulled = legs.frustumCulled = false; scene.add(people, heads, legs);
  const _mB = new THREE.Matrix4(), _mL = new THREE.Matrix4(), _mO = new THREE.Matrix4();

  function animate(dt, t) {
    for (const m of movers) {
      m.s += m.v * dt;
      if (m.s > m.r.line.total) m.s -= m.r.line.total; if (m.s < 0) m.s += m.r.line.total;
      const a = m.r.line.at(m.s), nx = -a.dz, nz = a.dx;
      dummy.position.set(a.x + nx * m.lane, 0.55, a.z + nz * m.lane);
      dummy.rotation.set(0, Math.atan2(-a.dz, a.dx) + (m.v < 0 ? Math.PI : 0), 0); dummy.scale.setScalar(1); dummy.updateMatrix();
      cars.setMatrixAt(m.i, dummy.matrix);
    }
    cars.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < walkers.length; i++) {
      const w = walkers[i];
      w.s += w.v * dt;
      if (w.s > w.l.line.total || w.s < 0) { w.v = -w.v; w.s = clamp(w.s, 0, w.l.line.total); }
      const a = w.l.line.at(w.s), nx = -a.dz, nz = a.dx, off = w.l.off + w.side;
      const sp = Math.abs(w.v); w.ph += dt * sp * 4.2 / Math.max(0.6, w.sc);
      const sw = sp ? Math.sin(w.ph) * 0.42 : 0, bob = sp ? Math.abs(Math.cos(w.ph)) * 0.035 * w.sc : 0;
      dummy.position.set(a.x + nx * off, 0.55 + bob, a.z + nz * off);
      dummy.rotation.set(0, sp ? Math.atan2(-a.dz, a.dx) + (w.v < 0 ? Math.PI : 0) + Math.PI / 2 : w.face, 0);
      dummy.scale.setScalar(w.sc); dummy.updateMatrix(); _mB.copy(dummy.matrix);
      people.setMatrixAt(i, _mB); heads.setMatrixAt(i, _mB);
      _mL.makeRotationX(sw); _mL.setPosition(0.085, 0.88, 0); _mO.multiplyMatrices(_mB, _mL); legs.setMatrixAt(i * 2, _mO);
      _mL.makeRotationX(-sw); _mL.setPosition(-0.085, 0.88, 0); _mO.multiplyMatrices(_mB, _mL); legs.setMatrixAt(i * 2 + 1, _mO);
    }
    people.instanceMatrix.needsUpdate = true; heads.instanceMatrix.needsUpdate = true; legs.instanceMatrix.needsUpdate = true;
  }

  /* Подсветка этажа и места на карте */
  const floorHL = new THREE.Mesh(new THREE.BoxGeometry(1, FH * 0.92, 1), new THREE.MeshBasicMaterial({ color: '#FFC27A', transparent: true, opacity: 0.55, depthWrite: false }));
  floorHL.visible = false; floorHL.renderOrder = 5; scene.add(floorHL);
  const ringHL = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64), new THREE.MeshBasicMaterial({ color: '#8FA68E', transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide }));
  ringHL.rotation.x = -Math.PI / 2; ringHL.visible = false; ringHL.renderOrder = 4; scene.add(ringHL);

  /* Время суток: «золотой час» (по умолчанию) и день */
  let look = LOOKS.sunset;
  const allMats = new Set();
  scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => allMats.add(m)); });
  function setTime(mode) {
    look = LOOKS[mode === 'day' ? 'day' : 'sunset'];
    sunDir.set(...look.sun).normalize();
    skyU.top.value.set(look.top); skyU.bot.value.set(look.bot); skyU.sunCol.value.set(look.disc);
    FOGU.k3Haze.value.set(look.haze); FOGU.k3SunHaze.value.set(look.sunHaze); FOGU.k3Dens.value = look.dens;
    sun.color.set(look.sunCol); sun.intensity = look.sunI;
    hemi.color.set(look.hemiSky); hemi.groundColor.set(look.hemiGround); hemi.intensity = look.hemiI;
    renderer.toneMappingExposure = look.exp;
    litMats.forEach(m => { m.emissiveIntensity = look.lit; });
    allMats.forEach(m => { if (m.isMeshStandardMaterial && m.userData.env == null) m.userData.env = m.envMapIntensity; if (m.isMeshStandardMaterial) m.envMapIntensity = m.userData.env * look.env; });
    skyU.hdrOn.value = skyU.hdr.value ? look.hdr : 0; skyU.hdrGain.value = look.hdrGain;
    skyU.hdrRot.value = (HDR_SUN_U - 0.5) * Math.PI * 2 - Math.atan2(sunDir.z, sunDir.x);
    rebuildEnv();
  }
  setTime('sunset');
  // HDR-небо догружается в фоне (телефоны — облегчённая версия); без него остаётся процедурное небо
  let onSky = null;
  loadHDR(new URL(LITE ? './k3d/sky-256.hdr' : './k3d/sky-512.hdr', import.meta.url).href)
    .then(t => { skyU.hdr.value = t; setTime(look === LOOKS.day ? 'day' : 'sunset'); if (onSky) onSky(); })
    .catch(e => console.warn('HDR-небо не загрузилось, остаётся градиент', e));

  return { renderer, scene, cam, sun, sunDir, SM, pickables, houses, ghosts, animate, floorHL, ringHL, setTime, set onSky(f) { onSky = f; } };
}

/* ---------- Камера, шторка, управление ---------- */
function start() {
  if (!section || !media || !plate) return;
  const ui = {};
  let S = null;
  const tBuild = performance.now();
  try { S = buildScene(); } catch (e) { console.warn('3D-генплан не запустился', e); return; }
  const buildMs = Math.round(performance.now() - tBuild);
  const { renderer, scene, cam, sun, sunDir, SM, pickables, animate, floorHL, ringHL } = S;
  // Тени: карта пересчитывается, когда сдвинулась теневая камера, иначе — раз в несколько кадров (машины, люди)
  let shadowDirty = true, shadowTick = 0;
  const _lx = new V3(), _ly = new V3(), _lp = new V3();
  function draw(force) {
    renderer.shadowMap.autoUpdate = false;
    if (force || shadowDirty || ++shadowTick % (LITE ? 4 : 2) === 0) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
    renderer.render(scene, cam);
    renderer.shadowMap.autoUpdate = true; // квартира (apartment3d) рендерит тем же renderer
  }
  S.onSky = () => { shadowDirty = true; if (!wrap.hidden && (frozen || !vis)) draw(true); };
  const aptOv = document.createElement('div'); aptOv.className = 'apt-ov';
  const apt = createApartment(renderer, { lite: LITE, buildMs, viewImage: 'assets/img/kvartal.webp', overlay: aptOv, onStage: () => aptUI() });

  // Слой 3D поверх фото: canvas + край «шторки» + интерфейс
  const wrap = document.createElement('div'); wrap.className = 'k3d'; wrap.hidden = true;
  const canvas = renderer.domElement; canvas.className = 'k3d-canvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', '3D-генплан ЖК «Октябрь Парк»: 5 сданных домов и 17 домов в проекте, школа, детские сады, стадион, храм и парк');
  const edge = document.createElement('div'); edge.className = 'k3d-edge';
  wrap.append(canvas, edge);
  media.appendChild(wrap);
  apt.bind(canvas);

  const bar = document.createElement('div'); bar.className = 'k3d-bar';
  bar.innerHTML = `
    <button type="button" data-k="photo" class="k3d-btn k3d-photo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span>Фото-план</span></button>
    <span class="k3d-sep"></span>
    <button type="button" data-k="out" class="k3d-btn k3d-ico" aria-label="Отдалить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12"/></svg></button>
    <button type="button" data-k="in" class="k3d-btn k3d-ico" aria-label="Приблизить"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 12h12M12 6v12"/></svg></button>
    <button type="button" data-k="home" class="k3d-btn k3d-ico" aria-label="Исходный вид"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4"/></svg></button>
    <span class="k3d-sep"></span>
    <button type="button" data-k="future" class="k3d-btn k3d-tog is-on" aria-pressed="true"><i></i><span>Дома в проекте</span></button>
    <button type="button" data-k="flat" class="k3d-btn k3d-flat"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6"/></svg><span>Квартира с кухней ASD</span></button>
    <span class="k3d-sep"></span>
    <button type="button" data-k="time" class="k3d-btn k3d-tog" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><span>День</span></button>`;
  const legend = document.createElement('div'); legend.className = 'k3d-legend';
  legend.innerHTML = '<span><i class="lg-built"></i>Сданы&nbsp;— 5&nbsp;домов</span><span><i class="lg-plan"></i>В&nbsp;проекте&nbsp;— 17&nbsp;домов</span>';
  const hint = document.createElement('div'); hint.className = 'k3d-hint';
  hint.textContent = phoneMQ.matches ? 'Одним пальцем — повернуть, двумя — приблизить и сдвинуть' : 'Колесо мыши — приблизить · тяните мышью — повернуть · правая кнопка мыши — сдвинуть';
  const open3d = document.createElement('button'); open3d.type = 'button'; open3d.className = 'k3d-open'; open3d.hidden = true;
  open3d.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5M12 12v9M12 12L4 7.5"/></svg><span>3D-генплан</span>';
  const tip = document.createElement('div'); tip.className = 'k3d-tip'; tip.hidden = true;
  const card = document.createElement('div'); card.className = 'k3d-card'; card.hidden = true;
  const pins = document.createElement('div'); pins.className = 'k3d-pins';
  wrap.append(pins, bar, legend, hint, tip, card);
  section.appendChild(open3d);
  S.houses.forEach(h => {
    const p = document.createElement('button'); p.type = 'button'; p.className = 'k3d-pin';
    p.innerHTML = `<b>${h.no}</b><span>Сдан</span>`; p.setAttribute('aria-label', `Дом ${h.no}, сдан`);
    p.addEventListener('click', () => selectHouse(h)); pins.appendChild(p); h.pin = p;
  });

  /* Камера: исходный ракурс совпадает с фото */
  const C0 = new V3(...DATA.cam.pos), T0 = new V3(...DATA.cam.target);
  const home = {
    tx: T0.x, tz: T0.z, dist: C0.distanceTo(T0),
    yaw: Math.atan2(C0.x - T0.x, C0.z - T0.z), pitch: Math.asin((C0.y - T0.y) / C0.distanceTo(T0)), roll: DATA.cam.roll
  };
  const st = { ...home, sx: 0, sy: 0, fs: 1 }, goal = { ...st };
  let W = 1, H = 1, crop = { s: 1, px: 0, py: 0, fov: 30 };

  function measureCrop() {
    const pr = plate.getBoundingClientRect(), mr = media.getBoundingClientRect();
    const s = pr.width / DATA.cam.w || 1;
    const x0 = (mr.left - pr.left) / s, y0 = (mr.top - pr.top) / s;
    const fov = 2 * Math.atan((mr.height / s) / 2 / DATA.cam.f) * 180 / Math.PI;
    crop = { s, fov, px: (DATA.cam.w / 2 - x0) * s - mr.width / 2, py: (DATA.cam.h / 2 - y0) * s - mr.height / 2 };
  }
  function resize() {
    W = media.clientWidth; H = media.clientHeight; if (!W || !H) return;
    renderer.setSize(W, H, false); canvas.style.width = W + 'px'; canvas.style.height = H + 'px'; apt.resize(W, H);
    if (mode !== '3d') { measureCrop(); Object.assign(st, { sx: crop.px, sy: crop.py }); Object.assign(goal, { sx: crop.px, sy: crop.py }); }
    need = true;
  }
  function applyCam() {
    const cp = Math.cos(st.pitch);
    cam.position.set(st.tx + Math.sin(st.yaw) * cp * st.dist, Math.sin(st.pitch) * st.dist, st.tz + Math.cos(st.yaw) * cp * st.dist);
    cam.up.set(0, 1, 0); cam.lookAt(st.tx, 0, st.tz); cam.rotateZ(st.roll);
    cam.fov = crop.fov * st.fs; cam.aspect = W / H; cam.near = Math.max(2, st.dist * 0.01); cam.far = 9000;
    if (Math.abs(st.sx) > 0.5 || Math.abs(st.sy) > 0.5) cam.setViewOffset(W, H, -st.sx, -st.sy, W, H); else cam.clearViewOffset();
    cam.updateProjectionMatrix();
    // тени следуют за взглядом: чем ближе камера, тем чётче
    // размер шагами, центр — по сетке текселей: тени не «дрожат» при панорамировании
    const half = 140 * Math.pow(1.12, Math.round(Math.log(clamp(st.dist * 0.75, 140, 1100) / 140) / Math.log(1.12)));
    const texel = 2 * half / SM;
    _lx.crossVectors(_dUp, sunDir).normalize(); _ly.crossVectors(sunDir, _lx);
    _lp.set(st.tx, 0, st.tz);
    const a = Math.round(_lp.dot(_lx) / texel) * texel, b = Math.round(_lp.dot(_ly) / texel) * texel, c = _lp.dot(sunDir);
    _lp.copy(_lx).multiplyScalar(a).addScaledVector(_ly, b).addScaledVector(sunDir, c);
    if (!sun.target.position.equals(_lp) || sun.shadow.camera.right !== half) shadowDirty = true;
    sun.position.copy(_lp).addScaledVector(sunDir, 1600);
    sun.target.position.copy(_lp); sun.target.updateMatrixWorld();
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 200, far: 3600 });
    sun.shadow.camera.updateProjectionMatrix();
  }

  // На телефоне фото листается вбок: слой 3D ставим ровно в видимую часть
  function placeWrap() {
    if (phoneMQ.matches) { wrap.style.left = media.scrollLeft + 'px'; wrap.style.width = media.clientWidth + 'px'; wrap.style.right = 'auto'; }
    else { wrap.style.left = wrap.style.width = wrap.style.right = ''; }
  }
  media.addEventListener('scroll', () => { if (!wrap.hidden) placeWrap(); }, { passive: true });
  /* Режимы: photo → opening → 3d → closing → photo */
  let mode = 'photo', need = true, raf = 0, last = 0, tAnim = 0, interacted = false, futureOn = true, day = false;
  const wipe = p => { // p: 1 — 3D скрыт за правым краем, 0 — открыт целиком
    canvas.style.clipPath = `inset(0 0 0 ${p * 100}%)`;
    edge.style.left = `${p * 100}%`; edge.style.opacity = p > 0.001 && p < 0.999 ? 1 : 0;
  };
  function animateTo(dur, fn) {
    return new Promise(res => {
      if (reduced.matches) { fn(1); res(); return; }
      const t0 = performance.now();
      const step = now => { const k = clamp((now - t0) / dur, 0, 1); fn(ease(k)); if (k < 1) requestAnimationFrame(step); else res(); };
      requestAnimationFrame(step);
    });
  }
  let openTimer = 0;
  async function open(delay = 450) {
    if (mode !== 'photo') return;
    clearTimeout(openTimer);
    await new Promise(r => { openTimer = setTimeout(r, reduced.matches ? 0 : delay); });
    if (mode !== 'photo' || !section.classList.contains('is-active') || document.body.classList.contains('is-moving')) return;
    mode = 'opening';
    placeWrap(); resize(); measureCrop();
    Object.assign(st, home, { sx: crop.px, sy: crop.py, fs: 1 }); Object.assign(goal, st);
    wrap.hidden = false; open3d.hidden = true; wipe(1);
    section.classList.add('k3d-active');
    applyCam(); draw(true); loop();
    await animateTo(1600, k => wipe(1 - k));
    wipe(0);
    mode = '3d'; section.classList.add('is-3d');
    if (window.__kvartira) { window.__kvartira = false; setTimeout(quickFlat, 300); }
    if (phoneMQ.matches) {
      goal.sx = 0; goal.sy = 0;
      // узкий экран: центр — на сданных домах, иначе 4 из 5 пинов уходят за левый край
      const b = S.houses.filter(h => h.built);
      if (b.length) { goal.tx = b.reduce((a, h) => a + h.x, 0) / b.length; goal.tz = b.reduce((a, h) => a + h.z, 0) / b.length; }
    }
  }
  async function close(fast) {
    clearTimeout(openTimer);
    if (mode === 'photo' || mode === 'closing') return;
    if (mode === 'opening') { await new Promise(r => setTimeout(r, 1700)); }
    if (mode === 'int' || mode === 'diving') { await leaveApartment(true); }
    mode = 'closing';
    deselect(); tip.hidden = true; section.classList.remove('is-3d');
    measureCrop();
    Object.assign(goal, home, { sx: crop.px, sy: crop.py, fs: 1 });
    const far = Math.abs(st.dist - home.dist) / home.dist + Math.abs(st.yaw - home.yaw) + Math.abs(st.pitch - home.pitch) + Math.hypot(st.tx - home.tx, st.tz - home.tz) / 300;
    if (far > 0.01) await flyWait(fast ? 900 : 1300);
    Object.assign(st, goal); need = true;
    await animateTo(fast ? 900 : 1300, k => wipe(k));
    wrap.hidden = true; section.classList.remove('k3d-active');
    mode = 'photo';
    if (section.classList.contains('is-active')) open3d.hidden = false;
  }
  // Плавный перелёт камеры (с ожиданием)
  let flight = null;
  function flyWait(dur) {
    return new Promise(res => {
      const from = { ...st }, to = { ...goal };
      // кратчайший поворот по азимуту
      let dy = to.yaw - from.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2; to.yaw = from.yaw + dy;
      flight = { from, to, t0: performance.now(), dur: reduced.matches ? 1 : dur, res };
      loop();
    });
  }
  function flyTo(o, dur = 1400) { Object.assign(goal, o); return flyWait(dur); }

  /* Цикл отрисовки */
  function loop() { if (!raf) raf = requestAnimationFrame(frame); }
  let lastFrame = 0;
  function frame(now) {
    raf = 0;
    if (wrap.hidden) return;
    const dt = Math.min(0.1, (now - (last || now)) / 1000); last = now;
    tAnim += dt;
    if (LITE && now - lastFrame < 30) { loop(); return; }
    lastFrame = now;
    if (mode === 'int') { apt.frame(dt); if (vis && !frozen) loop(); return; }
    if (dive) {
      const k = clamp((now - dive.t0) / dive.dur, 0, 1), e = ease(k), u = 1 - e;
      const p = dive.p0.clone().multiplyScalar(u * u).addScaledVector(dive.p1, 2 * u * e).addScaledVector(dive.p2, e * e);
      cam.position.copy(p);
      // взгляд «ведётся» к окну: дом всё время в кадре, без раскачки горизонта
      const ea = ease(clamp(k * 1.08, 0, 1)); _dAim.copy(dive.aim0).lerp(dive.aim1, ea);
      _dM.lookAt(p, _dAim, _dUp); cam.quaternion.setFromRotationMatrix(_dM);
      cam.fov = lerp(dive.fov0, 50, e) - Math.sin(Math.PI * clamp(k * 1.15, 0, 1)) * 5; cam.clearViewOffset(); cam.near = 0.5; cam.updateProjectionMatrix();
      if (dive.glow) {
        const g = clamp((k - 0.3) / 0.62, 0, 1), gs = g * g * (3 - 2 * g);
        dive.glow.material.opacity = 0.98 * gs * (0.93 + 0.07 * Math.sin(now * 0.012)); dive.glow.scale.setScalar(1 + gs * 0.8);
        dive.glow.material.color.setHex(0xffd69a).lerp(_dCream, clamp((k - 0.55) / 0.4, 0, 1));
      }
      animate(dt, tAnim); draw();
      if (k >= 1) { const r = dive.res; dive = null; r(); }
      if (vis && !frozen) loop(); return;
    }
    if (flight) {
      const k = clamp((now - flight.t0) / flight.dur, 0, 1), e = ease(k);
      for (const key of ['tx', 'tz', 'dist', 'yaw', 'pitch', 'roll', 'sx', 'sy', 'fs']) st[key] = lerp(flight.from[key], flight.to[key], e);
      if (k >= 1) { const r = flight.res; flight = null; Object.assign(goal, st); r(); }
    } else {
      const k = 1 - Math.exp(-dt * 9);
      for (const key of ['tx', 'tz', 'dist', 'yaw', 'pitch', 'roll', 'sx', 'sy', 'fs']) st[key] += (goal[key] - st[key]) * k;
    }
    animate(dt, tAnim);
    applyCam();
    updatePins();
    if (S.ringHL.visible) { const s = 1 + (tAnim * 0.8 % 1) * 0.25; ringHL.scale.setScalar(ringHL.userData.r * s); ringHL.material.opacity = 0.9 * (1 - (tAnim * 0.8 % 1)); }
    draw();
    if (vis && !frozen) loop();
  }
  let vis = true, frozen = false;
  new IntersectionObserver(es => { vis = es[0].isIntersecting; if (vis) loop(); }).observe(media);
  new ResizeObserver(() => { resize(); applyCam(); if (!wrap.hidden) draw(true); }).observe(media);

  /* Подписи сданных домов */
  const pv = new V3();
  function updatePins() {
    const r = media.getBoundingClientRect();
    S.houses.forEach(h => {
      pv.set(h.x, h.top + 10, h.z).project(cam);
      const on = pv.z < 1 && Math.abs(pv.x) < 1.05 && Math.abs(pv.y) < 1.05 && mode === '3d';
      h.pin.style.opacity = on ? 1 : 0; h.pin.style.pointerEvents = on ? 'auto' : 'none';
      h.pin.style.transform = `translate(${(pv.x + 1) / 2 * r.width}px, ${(1 - pv.y) / 2 * r.height}px) translate(-50%, -100%)`;
    });
  }

  /* Управление мышью и пальцами */
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), ground = new THREE.Plane(new V3(0, 1, 0), 0);
  function toNdc(x, y) { const r = canvas.getBoundingClientRect(); ndc.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1); return ndc; }
  function groundAt(x, y) { ray.setFromCamera(toNdc(x, y), cam); const p = new V3(); return ray.ray.intersectPlane(ground, p) ? p : null; }
  function hitAt(x, y) { ray.setFromCamera(toNdc(x, y), cam); const hits = ray.intersectObjects(pickables, false); return hits.find(h => h.object.visible) || null; }
  const BOUNDS = [-900, -700, 900, 800];
  function clampGoal() {
    goal.dist = clamp(goal.dist, 70, 2600); goal.pitch = clamp(goal.pitch, 0.12, 1.5);
    goal.tx = clamp(goal.tx, BOUNDS[0], BOUNDS[2]); goal.tz = clamp(goal.tz, BOUNDS[1], BOUNDS[3]);
  }
  function touchFirst() {
    if (interacted) return; interacted = true;
    hint.classList.add('is-gone'); goal.sx = 0; goal.sy = 0; goal.roll = 0;
  }
  function zoomAt(x, y, factor) {
    touchFirst(); flight = null;
    const p = x != null ? groundAt(x, y) : null;
    const nd = clamp(goal.dist * factor, 70, 2600), k = 1 - nd / goal.dist;
    if (p && factor < 1) { goal.tx += (p.x - goal.tx) * k; goal.tz += (p.z - goal.tz) * k; }
    goal.dist = nd; clampGoal(); loop();
  }
  function pan(dx, dy) {
    const s = goal.dist * Math.tan(cam.fov * Math.PI / 360) * 2 / H;
    const fx = -Math.sin(goal.yaw), fz = -Math.cos(goal.yaw), rx = Math.cos(goal.yaw), rz = -Math.sin(goal.yaw);
    const k = 1 / Math.max(0.35, Math.sin(goal.pitch));
    goal.tx -= (rx * dx - fx * dy * k) * s; goal.tz -= (rz * dx - fz * dy * k) * s; clampGoal();
  }
  let drag = null;
  const ptrs = new Map();
  canvas.addEventListener('contextmenu', e => e.preventDefault());
  canvas.addEventListener('pointerdown', e => {
    if (mode !== '3d') return;
    canvas.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    flight = null;
    if (ptrs.size === 1) drag = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, btn: e.button, shift: e.shiftKey, moved: false, t: performance.now() };
    else { drag = null; const [a, b] = [...ptrs.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2, ang: Math.atan2(b.y - a.y, b.x - a.x) }; }
  });
  let pinch = null;
  canvas.addEventListener('pointermove', e => {
    if (mode !== '3d') return;
    if (ptrs.has(e.pointerId)) ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, ang = Math.atan2(b.y - a.y, b.x - a.x);
      touchFirst();
      goal.dist = clamp(goal.dist * pinch.d / Math.max(1, d), 70, 2600);
      pan(cx - pinch.cx, cy - pinch.cy);
      goal.yaw -= (ang - pinch.ang);
      pinch = { d, cx, cy, ang }; clampGoal(); loop(); return;
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(e.clientX - drag.x0) + Math.abs(e.clientY - drag.y0) > 4) { drag.moved = true; touchFirst(); hideTip(); }
      if (drag.btn === 2 || drag.shift) pan(dx, dy);
      else { goal.yaw -= dx * 0.0052; goal.pitch = clamp(goal.pitch + dy * 0.0042, 0.12, 1.5); }
      drag.x = e.clientX; drag.y = e.clientY; clampGoal(); loop();
      canvas.style.cursor = 'grabbing';
      return;
    }
    if (e.pointerType === 'mouse') hover(e);
  });
  const up = e => {
    ptrs.delete(e.pointerId);
    if (ptrs.size < 2) pinch = null;
    if (drag && !drag.moved && performance.now() - drag.t < 600 && drag.btn === 0) click(e);
    drag = null; canvas.style.cursor = '';
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', e => { ptrs.delete(e.pointerId); drag = null; pinch = null; });
  canvas.addEventListener('pointerleave', () => { if (!drag) hideTip(); });
  canvas.addEventListener('wheel', e => {
    if (mode !== '3d') return;
    e.preventDefault(); e.stopPropagation();
    const d = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    zoomAt(e.clientX, e.clientY, Math.exp(clamp(d, -120, 120) * 0.0022));
  }, { passive: false });
  canvas.addEventListener('dblclick', e => {
    if (mode !== '3d') return;
    const p = groundAt(e.clientX, e.clientY); if (!p) return;
    touchFirst(); flyTo({ tx: p.x, tz: p.z, dist: Math.max(160, goal.dist * 0.45) }, 1100);
  });

  /* Наведение и выбор */
  let hovered = null, selected = null, floorHover = 0;
  const hl = new Map();
  const WHITE1 = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); WHITE1.needsUpdate = true;
  function highlight(mesh, on) {
    if (!mesh) return;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    if (on) {
      if (!hl.has(mesh)) hl.set(mesh, mesh.material);
      mesh.material = mats.map(m => {
        const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey;
        if (c.emissive) { c.emissive.set('#FFB063'); c.emissiveIntensity = m.transparent ? 0.5 : 0.22; if (c.emissiveMap) c.emissiveMap = WHITE1; }
        if (m.transparent) c.opacity = Math.min(0.9, m.opacity * 1.35); return c;
      });
      if (!Array.isArray(hl.get(mesh))) mesh.material = mesh.material[0];
    } else if (hl.has(mesh)) { mesh.material = hl.get(mesh); hl.delete(mesh); }
  }
  function showTip(e, html) {
    const r = media.getBoundingClientRect();
    tip.innerHTML = html; tip.hidden = false;
    const x = clamp(e.clientX - r.left + 16, 8, r.width - tip.offsetWidth - 8), y = clamp(e.clientY - r.top + 18, 8, r.height - tip.offsetHeight - 8);
    tip.style.transform = `translate(${x}px, ${y}px)`;
  }
  function hideTip() {
    tip.hidden = true; floorHL.visible = false; floorHover = 0;
    if (hovered && hovered !== selected?.mesh) highlight(hovered, false);
    hovered = null; canvas.style.cursor = '';
  }
  function hover(e) {
    const hit = hitAt(e.clientX, e.clientY), obj = hit && hit.object;
    if (obj !== hovered) {
      if (hovered && hovered !== selected?.mesh) highlight(hovered, false);
      hovered = obj;
      if (obj && obj !== selected?.mesh && (obj.userData.house)) highlight(obj, true);
    }
    floorHL.visible = false; floorHover = 0;
    if (!obj) { tip.hidden = true; canvas.style.cursor = ''; return; }
    canvas.style.cursor = 'pointer';
    const h = obj.userData.house, pl = obj.userData.place;
    if (h && h.built && selected === h) {
      const f = clamp(Math.floor((hit.point.y - PLINTH) / FH) + 1, 1, FLOORS);
      if (hit.point.y > PLINTH) {
        floorHover = f;
        floorHL.visible = true; floorHL.position.set(h.x, PLINTH + (f - 0.5) * FH, h.z); floorHL.rotation.y = -h.a; floorHL.scale.set(h.L + 0.8, 1, h.D + 0.8);
        showTip(e, `<b>${f} этаж</b><span>Нажмите, чтобы заглянуть в квартиру</span>`); need = true; return;
      }
    }
    if (h) showTip(e, h.built ? `<b>Дом ${h.no}</b><span>Сдан · ${FLOORS} этажей · нажмите, чтобы рассмотреть</span>` : `<b>Дом ${h.no}</b><span>В проекте · этажей: ${Math.round(h.H / 3.1)}</span>`);
    else if (pl) showTip(e, `<b>${pl.name}</b><span>Нажмите, чтобы подлететь</span>`);
  }
  function click(e) {
    const hit = hitAt(e.clientX, e.clientY), obj = hit && hit.object;
    if (!obj) { if (selected) deselect(); return; }
    const h = obj.userData.house, pl = obj.userData.place;
    if (h && h.built && selected === h && hit.point.y > PLINTH) { enterApartment(h, clamp(Math.floor((hit.point.y - PLINTH) / FH) + 1, 1, FLOORS), hit.point); return; }
    if (h) selectHouse(h);
    else if (pl && pl.spot) focusPlace(pl.spot, true);
  }
  function viewOf(h, dist) {
    // смотрим на длинный фасад, со стороны текущей камеры
    const nx = Math.sin(h.a), nz = -Math.cos(h.a);
    const side = (cam.position.x - h.x) * nx + (cam.position.z - h.z) * nz > 0 ? 1 : -1;
    return { tx: h.x, tz: h.z, dist, yaw: Math.atan2(nx * side, nz * side) - 0.55, pitch: 0.38, roll: 0, sx: 0, sy: 0 };
  }
  function selectHouse(h) {
    touchFirst();
    if (selected && selected !== h) highlight(selected.mesh, false);
    selected = h; highlight(h.mesh, true);
    flyTo(viewOf(h, h.built ? 420 : 460), 1500);
    card.innerHTML = h.built
      ? `<button type="button" class="k3d-x" aria-label="Закрыть">×</button>
         <p class="k3d-kick"><i class="lg-built"></i>Дом сдан</p><h3>Дом ${h.no}</h3>
         <dl><div><dt>Этажей</dt><dd>${FLOORS}</dd></div><div><dt>Подъездов</dt><dd>${h.sections}</dd></div><div><dt>Длина</dt><dd>${Math.round(h.L)} м</dd></div></dl>
         <p>Нажмите на&nbsp;нужный этаж&nbsp;— заглянем в&nbsp;квартиру и&nbsp;покажем, как в&nbsp;ней встанет кухня ASD.</p>
         <button type="button" class="btn k3d-enter">Заглянуть в квартиру</button>`
      : `<button type="button" class="k3d-x" aria-label="Закрыть">×</button>
         <p class="k3d-kick"><i class="lg-plan"></i>В проекте</p><h3>Дом ${h.no}</h3>
         <dl><div><dt>Этажей</dt><dd>${Math.round(h.H / 3.1)}</dd></div><div><dt>Статус</dt><dd>Ещё не построен</dd></div></dl>
         <p>Дом ещё не&nbsp;построен. Про&nbsp;кухню ASD для&nbsp;будущей квартиры можно спросить по&nbsp;телефону.</p>
         <a class="btn" href="tel:+79185513330">Позвонить в ASD</a>`;
    card.hidden = false; section.classList.add('k3d-card-on');
    const en = card.querySelector('.k3d-enter'); if (en) en.addEventListener('click', () => enterApartment(h, 12));
    card.querySelector('.k3d-x').addEventListener('click', () => { deselect(); flyTo({ ...goal, dist: Math.max(goal.dist, 700), pitch: 0.62 }, 1200); });
  }
  function deselect() {
    if (selected) highlight(selected.mesh, false);
    selected = null; card.hidden = true; floorHL.visible = false; section.classList.remove('k3d-card-on');
  }
  function goApartments() {
    const a = document.querySelector('.view-kvartal [data-go="dom"]'); if (a) a.click();
  }
  // «Что внутри квартала»: подлёт к объекту + пульсирующее кольцо
  function focusPlace(id, fromScene) {
    const p = DATA.places[id]; if (!p || mode !== '3d') return;
    touchFirst(); deselect();
    const far = id === 'park' ? 520 : id === 'parking' || id === 'cafe' ? 360 : 300;
    flyTo({ tx: p[0], tz: p[1], dist: far, pitch: 0.62, roll: 0, sx: 0, sy: 0 }, 1400);
    ringHL.position.set(p[0], 1, p[1]); ringHL.userData.r = id === 'park' ? 90 : id === 'sport' ? 75 : 45; ringHL.visible = true;
    clearTimeout(ringHL.userData.t); ringHL.userData.t = setTimeout(() => { ringHL.visible = false; }, 6000);
    if (fromScene) { const b = document.querySelector(`.view-kvartal .places button[data-spot="${id}"]`); if (b) b.click(); }
  }
  document.querySelectorAll('.view-kvartal .places button[data-spot]').forEach(b => {
    b.addEventListener('click', () => { if (mode === '3d') focusPlace(b.dataset.spot, false); });
  });

  /* ---------- Полёт в окно и квартира ---------- */
  let dive = null, savedView = null, aptHouse = null, aptFloor = 1;
  const flash = document.createElement('div'); flash.className = 'k3d-flash'; wrap.appendChild(flash);
  const fade = (on, ms = 380) => new Promise(r => { flash.style.transitionDuration = ms + 'ms'; flash.classList.toggle('is-on', on); setTimeout(r, reduced.matches ? 0 : ms); });
  const aui = document.createElement('div'); aui.className = 'apt-ui'; wrap.append(aptOv, aui);
  const STEPS = [
    ['Замер и пожелания', 'Приезжаем к&nbsp;вам, выслушиваем пожелания и&nbsp;снимаем точные размеры.'],
    ['Дизайн-проект', 'Готовим чертёж с&nbsp;размерами и&nbsp;подбираем материалы. Попробуйте сами: выберите фасады и&nbsp;столешницу.'],
    ['Производство', 'Делаем кухню точно по&nbsp;вашим размерам и&nbsp;утверждённому проекту.'],
    ['Доставка, подъём и монтаж', 'Привозим, бережно поднимаем в&nbsp;квартиру, собираем и&nbsp;устанавливаем.']
  ];
  function aptUI() {
    if (!aui) return;
    const F = apt.FACADES, s = apt.state, f = F.find(x => x.id === s.facade), st = apt.stage;
    const dots = `<ol class="apt-steps">${STEPS.map((x, i) => `<li class="${i + 1 < st || st === 5 ? 'is-done' : i + 1 === st ? 'is-on' : ''}"><i>${i + 1}</i><span>${x[0]}</span></li>`).join('')}</ol>`;
    let info;
    if (st === 0) info = `<p class="k3d-kick">Дом ${aptHouse ? aptHouse.no : ''} · ${aptFloor} этаж</p><h3>Квартира после сдачи дома</h3>
      <p>Голые стены и&nbsp;бетонный пол. Посмотрите, как ASD проходит путь от&nbsp;замера до&nbsp;готовой кухни.</p>
      <button type="button" class="btn apt-build">Собрать кухню</button>`;
    else if (st <= 4) info = `${dots}<p class="k3d-kick">Этап ${st} из 4</p><h3>${STEPS[st - 1][0]}</h3><p>${STEPS[st - 1][1]}</p>
      ${st < 4 ? `<button type="button" class="btn apt-next">${st === 3 ? 'Дальше: монтаж' : 'Дальше'} →</button>` : '<p class="apt-wait">Монтажники ASD устанавливают кухню…</p><button type="button" class="k3d-btn apt-skip">Пропустить монтаж →</button>'}`;
    else info = `${dots}<p class="k3d-kick">Готово</p><h3>Кухня ASD в этой квартире</h3>
      <p>Поворачивайте комнату и&nbsp;меняйте фасады, цвет и&nbsp;столешницу.</p>
      <button type="button" class="k3d-btn apt-reset">Посмотреть все этапы ещё раз</button>`;
    const mats = st === 2 || st === 5;
    aui.innerHTML = `
      <div class="apt-top">
        <button type="button" class="k3d-btn apt-back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6l-6 6 6 6"/></svg><span>В квартал</span></button>
        <button type="button" class="k3d-btn apt-try" data-tryon>Примерить на своё фото</button>
        <a class="k3d-btn apt-cta" href="https://asd-mebel.ru/quiz.html" target="_blank" rel="noopener">Хочу такую кухню</a>
        <a class="k3d-btn apt-call" href="tel:+79185513330"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z"/></svg><span>Позвонить в ASD</span></a>
      </div>
      <div class="apt-info">${info}</div>
      <div class="apt-mat"${mats ? '' : ' hidden'}>
        <div class="apt-row"><span class="apt-lab">Фасады</span>${F.map(x => `<button type="button" class="apt-chip${x.id === s.facade ? ' is-on' : ''}" data-f="${x.id}">${x.name}<small>${x.price}</small></button>`).join('')}</div>
        <div class="apt-row"><span class="apt-lab">Цвет</span>${f.colors.map((c, i) => `<button type="button" class="apt-sw${i === s.color ? ' is-on' : ''}" data-c="${i}" style="--c:${c[2]}" title="${c[0]}" aria-label="${c[0]}"></button>`).join('')}<span class="apt-cname">${f.colors[s.color][0]}</span></div>
        <div class="apt-row"><span class="apt-lab">Столешница</span>${apt.TOPS.map(x => `<button type="button" class="apt-chip${x.id === s.top ? ' is-on' : ''}" data-t="${x.id}">${x.name}</button>`).join('')}</div>
        <p class="apt-note">${f.note}</p>
      </div>`;
  }
  aui.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.classList.contains('apt-back')) leaveApartment(false);
    else if (b.classList.contains('apt-build')) apt.build();
    else if (b.classList.contains('apt-next')) apt.next();
    else if (b.classList.contains('apt-skip')) apt.skipBuild();
    else if (b.classList.contains('apt-reset')) { apt.reset(); apt.build(); }
    else if (b.dataset.f) { apt.setFacade(b.dataset.f, 0); aptUI(); }
    else if (b.dataset.c) { apt.setFacade(apt.state.facade, +b.dataset.c); aptUI(); }
    else if (b.dataset.t) { apt.setTop(b.dataset.t); aptUI(); }
  });
  async function enterApartment(h, floor, point) {
    if (mode !== '3d' || !h.built) return;
    mode = 'diving'; aptHouse = h; aptFloor = floor;
    hideTip(); card.hidden = true; section.classList.remove('k3d-card-on'); section.classList.add('is-diving');
    savedView = { ...st };
    // точка на фасаде, обращённом к камере
    const nx = Math.sin(h.a), nz = -Math.cos(h.a), side = (cam.position.x - h.x) * nx + (cam.position.z - h.z) * nz > 0 ? 1 : -1;
    const ax = Math.cos(-h.a), az = -Math.sin(-h.a);
    let along = 0; if (point) along = clamp((point.x - h.x) * ax + (point.z - h.z) * az, -h.L / 2 + 6, h.L / 2 - 6);
    along = Math.round(along / 3.8) * 3.8;
    const wy = PLINTH + (floor - 0.45) * FH;
    const W0 = new V3(h.x + nx * side * h.D / 2 + ax * along, wy, h.z + nz * side * h.D / 2 + az * along);
    const n = new V3(nx * side, 0, nz * side);
    const p2 = W0.clone().addScaledVector(n, 2.2);
    const p0 = cam.position.clone();
    const p1 = W0.clone().addScaledVector(n, 70).add(new V3(0, 25, 0)).lerp(p0, 0.35);
    const look = new THREE.Object3D(); look.position.copy(p2); look.lookAt(W0.clone().addScaledVector(n, -5)); 
    // тёплый свет в окне: по мере приближения «зажигается» и растёт, переходя в тёплую вспышку входа
    const gc = document.createElement('canvas'); gc.width = gc.height = 128; const gx = gc.getContext('2d');
    const gg = gx.createRadialGradient(64, 64, 6, 64, 64, 64); gg.addColorStop(0, 'rgba(255,255,255,1)'); gg.addColorStop(0.55, 'rgba(255,255,255,0.92)'); gg.addColorStop(1, 'rgba(255,255,255,0)');
    gx.fillStyle = gg; gx.fillRect(0, 0, 128, 128);
    const gTex = new THREE.CanvasTexture(gc); gTex.colorSpace = THREE.SRGBColorSpace;
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(3.1, 2.3), new THREE.MeshBasicMaterial({ map: gTex, color: 0xffd69a, transparent: true, opacity: 0, depthWrite: false, toneMapped: false, fog: false }));
    glow.position.copy(W0).addScaledVector(n, 0.14); glow.lookAt(W0.clone().add(n)); glow.renderOrder = 20; scene.add(glow);
    const fwd = new V3(0, 0, -1).applyQuaternion(cam.quaternion), aim0 = fwd.y < -0.05 ? p0.clone().addScaledVector(fwd, -p0.y / fwd.y) : p0.clone().addScaledVector(fwd, 120);
    const aim1 = W0.clone().addScaledVector(n, -6).add(new V3(0, -0.1, 0));
    dive = { p0, p1, p2, q0: cam.quaternion.clone(), q2: look.quaternion.clone(), aim0, aim1, fov0: cam.fov, t0: performance.now(), dur: reduced.matches ? 1 : 2900, res: null, glow };
    loop();
    await new Promise(r => { dive.res = r; setTimeout(() => fade(true, 420), reduced.matches ? 0 : 2480); });
    scene.remove(glow); glow.geometry.dispose(); glow.material.map.dispose(); glow.material.dispose();
    await fade(true, 60);
    apt.resize(W, H); apt.enter(); aptUI();
    mode = 'int'; section.classList.remove('is-diving'); section.classList.add('is-int');
    loop();
    await new Promise(r => setTimeout(r, 120));
    fade(false, 700);
  }
  async function leaveApartment(fast) {
    if (mode !== 'int' && mode !== 'diving') return;
    if (mode === 'diving') { await new Promise(r => { const w = () => (mode === 'int' ? r() : setTimeout(w, 50)); w(); }); }
    await fade(true, fast ? 150 : 380);
    apt.exit(); section.classList.remove('is-int');
    if (savedView) { Object.assign(st, savedView); Object.assign(goal, savedView); }
    mode = '3d'; if (aptHouse) selectHouse(aptHouse);
    applyCam(); draw(true); loop();
    await fade(false, fast ? 150 : 600);
  }

  // Быстрый вход: сданный дом 1, 12 этаж — сразу в квартиру
  function quickFlat() { if (mode !== '3d') return; const h = S.houses[0]; touchFirst(); selectHouse(h); setTimeout(() => enterApartment(h, 12), 300); }

  /* Кнопки панели */
  bar.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    const k = b.dataset.k;
    if (k === 'photo') close(false);
    if (k === 'in') zoomAt(null, null, 0.7);
    if (k === 'out') zoomAt(null, null, 1.4);
    if (k === 'home') { deselect(); flyTo({ ...home, sx: 0, sy: 0, roll: 0 }, 1400); }
    if (k === 'future') { futureOn = !futureOn; S.ghosts.forEach(g => { g.visible = futureOn; }); b.classList.toggle('is-on', futureOn); b.setAttribute('aria-pressed', futureOn); need = true; }
    if (k === 'flat') quickFlat();
    if (k === 'time') { day = !day; S.setTime(day ? 'day' : 'sunset'); b.classList.toggle('is-on', day); b.setAttribute('aria-pressed', day); }
  });
  open3d.addEventListener('click', () => open(0));

  // Видимость кнопки «3D-генплан» на фото
  const sync = () => {
    const active = section.classList.contains('is-active') && !document.body.classList.contains('is-moving');
    if (mode === 'photo') open3d.hidden = !active;
  };
  new MutationObserver(sync).observe(section, { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });

  window.OP3D = {
    open, close, flyTo,
    isOpen: () => mode === '3d' || mode === 'opening' || mode === 'int' || mode === 'diving', apt,
    freeze(v) { frozen = v; if (!v) loop(); },
    shot() { applyCam(); updatePins(); draw(true); return renderer.info.render; }, lite: LITE, buildMs,
    get mode() { return mode; }, scene, cam, renderer, state: st, goal, data: DATA
  };
  resize(); applyCam();
  // Если страницу открыли сразу на «Квартале» — открываем 3D после короткой паузы
  if (section.classList.contains('is-active') && !document.body.classList.contains('is-moving')) open(900);
  sync();
}

/* ---------- Ленивый запуск ----------
   Тяжёлая сборка сцены не мешает загрузке и интро. start() вызывается:
   · сразу (после load), если открыли #kvartal / #kvartira или сцена «Квартал» уже активна;
   · при первом заходе в квартал (site.js → OP3D.open(), «Кухни ASD…» → OP3D.open(0));
     сам модуль site.js загружает через import() при наведении на ссылки «Квартала» или при входе в сцену;
   · на компьютере — в простое через ~3 с после окончания интро (body[data-hero="ok"]).
   До сборки window.OP3D — заглушка с тем же интерфейсом, вызовы из site.js не падают. */
if (section) {
  let booted = false;
  const boot = () => {
    if (booted) return; booted = true;
    try { start(); } catch (e) { console.warn('3D-генплан не запустился', e); }
  };
  const real = () => window.OP3D && window.OP3D !== stub ? window.OP3D : null;
  const stub = {
    stub: true,
    open(delay) { return new Promise(r => setTimeout(() => { boot(); const o = real(); r(o ? o.open(delay) : undefined); }, 30)); },
    close() { return Promise.resolve(); },
    flyTo() { return Promise.resolve(); },
    isOpen: () => false, freeze() {}, shot() { return null; },
    get mode() { return 'photo'; }
  };
  window.OP3D = stub;
  // site.js подгружает модуль через import() при подходе к «Кварталу»: если гость уже там — строим сразу
  const deep = /^#(kvartal|kvartira)$/.test(location.hash) || window.__kvartira || section.classList.contains('is-active');
  const onLoad = f => { if (document.readyState === 'complete') setTimeout(f, 50); else addEventListener('load', () => setTimeout(f, 50)); };
  if (deep) onLoad(boot);
  else if (!LITE && !(navigator.connection && navigator.connection.saveData)) {
    // на телефонах — только по требованию: сборка там занимает секунды и заблокировала бы касания
    const idle = () => setTimeout(() => (window.requestIdleCallback ? requestIdleCallback(boot, { timeout: 6000 }) : boot()), 3000);
    const ok = () => document.body.dataset.hero === 'ok';
    if (ok()) idle();
    else { const mo = new MutationObserver(() => { if (ok()) { mo.disconnect(); idle(); } }); mo.observe(document.body, { attributes: true, attributeFilter: ['data-hero'] }); }
  }
}
