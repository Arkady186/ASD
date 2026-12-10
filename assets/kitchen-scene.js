/* Сцена «Квартира»: кухня ASD в десяти видах.
   Смена идёт «дверца за дверцей»: WebGL-шейдер берёт два кадра и карту дверей,
   поэтому новый фасад проявляется по очереди слева направо, а не растворением всей картинки.
   Если WebGL недоступен, включается обычное плавное растворение. */
(() => {
  'use strict';

  const root = document.getElementById('kitchen');
  if (!root) return;

  // sw: [цвет фасада, цвет столешницы по подписи] — образец на чипе: полоска столешницы над фасадом
  const OAK = '#B98B5E', STONE = '#ECEAE5', DARK = '#4A4B4D';
  const KITCHENS = [
    { name: 'Белый глянец', sub: 'AGT-панели · белый камень', sw: ['#F1F0EC', STONE] },
    { name: 'Шалфей и дуб', sub: 'Эмаль · столешница дуб', sw: ['#8E9B87', OAK] },
    { name: 'Графит', sub: 'AGT-панели, глянец · тёмный камень', sw: ['#3A3C40', DARK] },
    { name: 'Дуб натуральный', sub: 'ЛДСП · белый камень', sw: ['#C2A27E', STONE] },
    { name: 'Глубокий синий', sub: 'Эмаль · белый камень', sw: ['#2F4058', STONE] },
    { name: 'Терракота', sub: 'Эмаль · столешница дуб', sw: ['#B36A4C', OAK] },
    { name: 'Капучино', sub: 'Плёнка ПВХ с рамкой · белый камень', sw: ['#C9B49A', STONE] },
    { name: 'Орех и белый', sub: 'ЛДСП · тёмный камень', sw: ['#6F5440', DARK] },
    { name: 'Серый бархат', sub: 'AGT-панели, мат · белый камень', sw: ['#8D9094', STONE] },
    { name: 'Дуб в рамке', sub: 'Рамочные фасады · столешница дуб', sw: ['#B5946E', OAK] }
  ];
  const N = KITCHENS.length;
  const BASE = 'assets/img/kitchen/';
  const HOLD = 3400;      // сколько держим вид в автопоказе
  const SWAP = 1700;      // длительность смены дверец

  const $ = (s, r = root) => r.querySelector(s);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const still = $('.k-still');
  const cvs = $('.k-gl');
  const chipsBox = $('#k-chips');
  const autoBtn = $('#k-auto');
  const nameEl = $('#k-name'), subEl = $('#k-sub'), live = $('#k-live');
  const wait = ms => new Promise(r => setTimeout(r, ms));

  let cur = 0;
  let want = 0;
  let active = false;
  let auto = !reduced.matches;
  let anim = false;
  let timer = 0;
  let gl = null;
  let still2 = null;

  /* ---------- Кнопки-образцы ---------- */
  KITCHENS.forEach((k, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'k-chip';
    b.dataset.i = String(i);
    b.style.setProperty('--c1', k.sw[0]);
    b.style.setProperty('--c2', k.sw[1]);
    b.setAttribute('aria-label', k.name);
    b.setAttribute('aria-pressed', String(i === 0));
    b.title = k.name;
    chipsBox.appendChild(b);
  });
  const chips = [...chipsBox.children];

  function ui(i, announce) {
    const k = KITCHENS[i];
    nameEl.textContent = k.name;
    subEl.textContent = k.sub;
    chips.forEach((c, j) => c.setAttribute('aria-pressed', String(j === i)));
    if (announce) live.textContent = `${k.name}. ${k.sub}`;
  }
  // Кнопка-иконка «пауза / пуск»: меняется только подпись для экранного диктора и подсказка
  function syncAutoBtn() {
    const label = auto ? 'Остановить показ' : 'Запустить показ';
    autoBtn.classList.toggle('is-paused', !auto);
    autoBtn.setAttribute('aria-label', label);
    autoBtn.title = label;
  }

  /* ---------- Загрузка кадров ---------- */
  const imgs = {};
  const load = key => imgs[key] || (imgs[key] = new Promise(res => {
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => res(im);
    im.onerror = () => res(null);
    im.src = key === 'map' ? `${BASE}map.png?v=3` : `${BASE}k${key}.webp?v=4`;   // WebP: втрое легче JPEG
  }));

  let warmed = false;
  function warm() {
    if (warmed) return;
    warmed = true;
    const idle = window.requestIdleCallback || (f => setTimeout(f, 400));
    idle(async () => {
      await load(0);
      await load('map');
      for (let i = 1; i < N; i++) { await load(i); await wait(60); }
    });
  }

  /* ---------- WebGL: перекраска по дверцам ---------- */
  const VS = 'attribute vec2 p;varying vec2 v;void main(){v=p*.5+.5;gl_Position=vec4(p,0.,1.);}';
  const FS = `#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform sampler2D A,B,M;
uniform float t;
void main(){
  vec4 a=texture2D(A,v), b=texture2D(B,v), m=texture2D(M,v);
  float door=step(.5,m.b);
  float lag=mix(.80*v.x+.05, .80*m.r+.12*m.g, door);
  float q=smoothstep(0.,.22,t*1.22-lag);
  vec3 c=mix(a.rgb,b.rgb,q);
  float edge=q*(1.-q)*4.;
  c+=edge*vec3(.09,.075,.05)*door;
  gl_FragColor=vec4(c,1.);
}`;

  function initGL() {
    if (gl !== null) return gl;
    gl = false;
    try {
      const g = cvs.getContext('webgl', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
      if (!g) return gl;
      const sh = (type, src) => { const s = g.createShader(type); g.shaderSource(s, src); g.compileShader(s); if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s)); return s; };
      const pr = g.createProgram();
      g.attachShader(pr, sh(g.VERTEX_SHADER, VS));
      g.attachShader(pr, sh(g.FRAGMENT_SHADER, FS));
      g.linkProgram(pr);
      if (!g.getProgramParameter(pr, g.LINK_STATUS)) throw new Error('link');
      g.useProgram(pr);
      const buf = g.createBuffer();
      g.bindBuffer(g.ARRAY_BUFFER, buf);
      g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
      const loc = g.getAttribLocation(pr, 'p');
      g.enableVertexAttribArray(loc);
      g.vertexAttribPointer(loc, 2, g.FLOAT, false, 0, 0);
      g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, true);
      g.pixelStorei(g.UNPACK_COLORSPACE_CONVERSION_WEBGL, g.NONE);
      g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
      g.uniform1i(g.getUniformLocation(pr, 'A'), 0);
      g.uniform1i(g.getUniformLocation(pr, 'B'), 1);
      g.uniform1i(g.getUniformLocation(pr, 'M'), 2);
      const ut = g.getUniformLocation(pr, 't');
      const mk = (unit, filter) => {
        const tx = g.createTexture();
        g.activeTexture(g.TEXTURE0 + unit);
        g.bindTexture(g.TEXTURE_2D, tx);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, filter);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, filter);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE);
        return tx;
      };
      const tex = [mk(0, g.LINEAR), mk(1, g.LINEAR), mk(2, g.NEAREST)];
      const put = (unit, im) => {
        g.activeTexture(g.TEXTURE0 + unit);
        g.bindTexture(g.TEXTURE_2D, tex[unit]);
        g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, im);
      };
      gl = { g, put, draw: t => { g.uniform1f(ut, t); g.drawArrays(g.TRIANGLES, 0, 3); }, has: -1, map: false };
      cvs.addEventListener('webglcontextlost', e => { e.preventDefault(); gl = false; cvs.hidden = true; }, { once: true });
    } catch (e) { gl = false; }
    return gl;
  }

  async function ensureGL() {
    const G = initGL();
    if (!G) return null;
    if (!G.map) {
      const m = await load('map');
      if (!m) { gl = false; return null; }
      G.put(2, m);
      G.map = true;
    }
    return G;
  }

  function showCanvas() {
    if (cvs.hidden) { cvs.hidden = false; }
  }

  /* ---------- Смена вида ---------- */
  const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

  async function fadeSwap(to) { // запасной вариант: плавное растворение
    const im = await load(to);
    if (!im) return;
    if (!still2) {
      still2 = document.createElement('img');
      still2.className = 'k-still2';
      still2.alt = '';
      still2.setAttribute('aria-hidden', 'true');
      still.after(still2);
    }
    still2.src = im.src;
    await still2.decode().catch(() => {});
    if (reduced.matches) { still.src = im.src; return; }
    still2.classList.add('is-on');
    await wait(950);
    still.src = im.src;
    still2.classList.remove('is-on');
  }

  async function swap(to) {
    const G = await ensureGL();
    const [a, b] = await Promise.all([load(cur), load(to)]);
    if (!a || !b) return;
    if (!G) { await fadeSwap(to); return; }
    if (G.has !== cur) { G.put(0, a); }
    G.put(1, b);
    showCanvas();
    if (reduced.matches) { G.draw(1); }
    else {
      G.draw(0);
      await new Promise(done => {
        const t0 = performance.now();
        const step = now => {
          const x = Math.min(1, (now - t0) / SWAP);
          G.draw(ease(x));
          if (x < 1) requestAnimationFrame(step); else done();
        };
        requestAnimationFrame(step);
      });
    }
    // новый вид становится текущим: его текстура уходит в слот A
    G.put(0, b);
    G.has = to;
    G.draw(0);
  }

  async function go(to, user) {
    want = to;
    if (anim) return;
    anim = true;
    clearTimeout(timer);
    try {
      while (want !== cur) {
        const to2 = want;
        ui(to2, user);
        await swap(to2);
        cur = to2;
      }
    } finally {
      anim = false;
    }
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    if (!auto || !active || document.hidden || reduced.matches) return;
    timer = setTimeout(() => { if (auto && active && !document.hidden) go((cur + 1) % N, false); else schedule(); }, HOLD);
  }

  /* ---------- События ---------- */
  chipsBox.addEventListener('click', e => {
    const b = e.target.closest('.k-chip');
    if (!b) return;
    auto = false; syncAutoBtn();
    go(+b.dataset.i, true);
  });
  chipsBox.addEventListener('keydown', e => {
    const k = e.key;
    if (!['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(k)) return;
    const i = chips.indexOf(document.activeElement);
    if (i < 0) return;
    e.preventDefault();
    const j = (i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : N - 1)) % N;
    chips[j].focus();
  });
  autoBtn.addEventListener('click', () => {
    auto = !auto; syncAutoBtn();
    if (auto) go((cur + 1) % N, false); else clearTimeout(timer);
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) clearTimeout(timer); else schedule(); });

  /* ---------- Вход и выход из сцены ---------- */
  window.OPKitchen = {
    warm,
    enter() {
      active = true;
      warm();
      syncAutoBtn();
      // начинаем с первого вида, он совпадает с последним кадром видео
      if (cur !== 0 && !anim) { cur = want = 0; still.src = `${BASE}k0.webp?v=4`; cvs.hidden = true; if (gl) gl.has = -1; ui(0, false); }
      clearTimeout(timer);
      timer = setTimeout(() => { if (auto && active) go(1, false); }, 2600);
    },
    exit() { active = false; clearTimeout(timer); }
  };
  syncAutoBtn();
  ui(0, false);
  if (root.classList.contains('is-active')) window.OPKitchen.enter(); // открыли сразу по ссылке #kitchen
})();
