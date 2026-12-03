import * as THREE from 'three';
import { EffectComposer } from '/assets/vendor/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from '/assets/vendor/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from '/assets/vendor/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from '/assets/vendor/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from '/assets/vendor/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from '/assets/vendor/jsm/postprocessing/ShaderPass.js';
import { buildWorld, STYLES, ROOM } from './world.js';

const params = new URLSearchParams(location.search);
const W = +params.get('w') || 1280, H = +params.get('h') || 720;
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, H);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
document.body.appendChild(renderer.domElement);

const world = await buildWorld(renderer, { W, H });
const { scene, cam } = world;
const rt = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, cam));
const gtao = new GTAOPass(scene, cam, W, H); gtao.output = GTAOPass.OUTPUT.Default;
try { gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1.2, scale: 1.1, samples: 12, distanceFallOff: 1, screenSpaceRadius: false }); gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 12 }); } catch (e) { console.warn(e); }
composer.addPass(gtao);
const bloom = new UnrealBloomPass(new THREE.Vector2(W, H), 0.35, 0.6, 0.88); composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vig: { value: 0.28 }, grain: { value: 0.022 }, warm: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time, vig, grain, warm; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)) + time*37.0) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      // мягкая S-кривая и тёплые тени/светлые тона
      c = mix(c, c*c*(3.0-2.0*c), 0.28);
      float l = dot(c, vec3(0.299,0.587,0.114));
      c *= mix(vec3(1.0,0.97,0.93), vec3(1.0,1.0,0.98), l);
      c = mix(vec3(l), c, 1.06);
      vec2 d = vUv - 0.5; float v = 1.0 - vig * smoothstep(0.25, 0.85, length(d*vec2(1.0,0.85)));
      c *= v;
      c += (h(vUv*1000.0) - 0.5) * grain;
      gl_FragColor = vec4(c, 1.0);
    }`
});
composer.addPass(grade);

const rigs = {
  apt() {
    world.hemi.intensity = 0.22; world.hemi.color.set('#FFEBD2'); world.hemi.groundColor.set('#9A7A58');
    world.sun.intensity = 3.0; world.sun.color.set('#FFD3A0'); world.sun.position.set(-30, 8.6, 9.5); world.sun.target.position.set(-4.5, 3.0, -6.5);
    world.lamps.forEach(l => l.intensity = 0);
    [[-5.9, 5.55, -7.15, 5], [-3.2, 5.0, -5.5, 3], [-8.0, 4.5, -4.5, 2]].forEach(([x, y, z, k], i) => { const l = world.lamps[i]; l.position.set(x, y, z); l.intensity = k; l.distance = 7; l.decay = 1.7; });
    world.spot.intensity = 0;
  }
};
const kit = world.K;
window.world = world; window.THREE = THREE;
window.frame = async ({ t, style = 0, bloomS = 0.3, jpg = false }) => {
  world.kStyle(style); world.setTime(t); bloom.strength = bloomS; grade.uniforms.time.value = (t * 24 % 97) / 97;
  composer.render(); renderer.getContext().finish();
  return jpg ? renderer.domElement.toDataURL('image/jpeg', 0.96) : renderer.domElement.toDataURL('image/png');
};
window.shot = async ({ pos, target, fov = 55, style = 0, exposure = 1.0, bloomS = 0.35, samples = 1 }) => {
  world.kStyle(style);
  cam.position.set(...pos); cam.fov = fov; cam.aspect = W / H; cam.lookAt(...target); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  renderer.toneMappingExposure = exposure; bloom.strength = bloomS;
  composer.render(); renderer.getContext().finish();
  return renderer.domElement.toDataURL('image/png');
};

/* Карта дверей кухни для перекраски в браузере: R — очередность (x центра двери на экране), G — развёртка по двери, B=1 — это фасад */
window.idmap = async ({ t = 22.5 } = {}) => {
  world.setTime(t); scene.updateMatrixWorld(true);
  const v = new THREE.Vector3();
  const ord = new Map();
  world.K.doors.forEach(m => { m.getWorldPosition(v); v.project(cam); ord.set(m, Math.min(1, Math.max(0, (v.x + 1) / 2))); });
  world.K.idPrepare(m => ord.get(m));
  const rtId = new THREE.WebGLRenderTarget(W, H, { type: THREE.UnsignedByteType, samples: 0 });
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const hidden = [];
  scene.traverse(o => { if (o.isMesh && o.material && (Array.isArray(o.material) ? o.material : [o.material]).some(m => m.transparent && m.opacity < 0.5)) { hidden.push([o, o.visible]); o.visible = false; } });
  const bg = scene.background, ov = scene.overrideMaterial, fog = scene.fog;
  scene.background = null; scene.fog = null; scene.overrideMaterial = mat;
  renderer.setRenderTarget(rtId); renderer.setClearColor(0x000000, 1); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null);
  scene.overrideMaterial = ov; scene.background = bg; scene.fog = fog; hidden.forEach(([o, vis]) => { o.visible = vis; });
  const buf = new Uint8Array(W * H * 4); renderer.readRenderTargetPixels(rtId, 0, 0, W, H, buf);
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d');
  const img = g.createImageData(W, H);
  for (let y = 0; y < H; y++) { const src = (H - 1 - y) * W * 4, dst = y * W * 4; for (let x = 0; x < W * 4; x += 4) { img.data[dst + x] = buf[src + x]; img.data[dst + x + 1] = buf[src + x + 1]; img.data[dst + x + 2] = buf[src + x + 2]; img.data[dst + x + 3] = 255; } }
  g.putImageData(img, 0, 0);
  return c.toDataURL('image/png');
};
window.__ready = true;
