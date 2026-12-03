import * as THREE from 'three';
import { GLTFExporter } from './vendor/exporters/GLTFExporter.js';
import { buildWorld } from './world.js';
import { sampleCam, doorAt, exposureAt, weights, FPS, DUR } from './path.js';

const renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
renderer.setSize(64, 36);
const world = await buildWorld(renderer, { W: 1280, H: 720 });
const { scene } = world;

window.cams = () => {
  const N = Math.round(FPS * DUR) + 1, out = [];
  for (let i = 0; i < N; i++) { const t = i / FPS; const c = sampleCam(t); out.push({ i, t, pos: c.pos, target: c.target, fov: c.fov, door: doorAt(t), exp: exposureAt(t), w: weights(t) }); }
  return out;
};
window.lampTable = () => world.lamps.map(l => ({ p: l.position.toArray(), c: '#' + l.color.getHexString(), sp: l.userData.sp, k: l.userData.k, d: l.distance }));

window.exportGLB = async ({ style = 0 } = {}) => {
  world.kStyle(style); world.setTime(0);
  scene.updateMatrixWorld(true);
  const kill = [];
  scene.traverse(o => { if (o.isLight || o.name === 'hall-mirror') kill.push(o); });
  const saved = kill.map(o => [o, o.parent]);
  kill.forEach(o => o.parent && o.parent.remove(o));
  let n = 0;
  scene.traverse(o => {
    if (!o.isMesh) return;
    (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => {
      if (!m || m.userData.__named) return; m.userData.__named = 1;
      if (m.isMeshBasicMaterial && !m.map) m.name = `EMIT|${m.color.r.toFixed(4)}|${m.color.g.toFixed(4)}|${m.color.b.toFixed(4)}|${n++}`;
      else m.name = (m.name || 'm') + '|' + (n++);
    });
  });
  const ex = new GLTFExporter();
  const buf = await ex.parseAsync(scene, { binary: true, onlyVisible: true, maxTextureSize: 2048 });
  saved.forEach(([o, p]) => p && p.add(o));
  const u8 = new Uint8Array(buf); let s = ''; const CH = 0x8000;
  const parts = []; for (let i = 0; i < u8.length; i += CH) parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + CH)));
  return btoa(parts.join(''));
};
window.__ready = true;
