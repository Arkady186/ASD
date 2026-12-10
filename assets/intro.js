/* Первый экран: загрузка → видео «облака → Октябрь Парк» → текст ЖК и кухни ASD.
   Слева перелёт к «Гринсайду» (фото медленно сереет, «Скоро»), справа — обратно. */
(() => {
  'use strict';

  const sec = document.getElementById('sky');
  const loader = document.getElementById('loader');
  if (!sec) { if (loader) loader.remove(); return; }

  const $ = s => sec.querySelector(s);
  const body = document.body;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const once = (el, ev) => new Promise(r => el.addEventListener(ev, r, { once: true }));
  const within = (p, ms) => Promise.race([p, wait(ms)]);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // На телефоне и при экономии трафика — 720p, на больших экранах — 1080p
  const lite = innerWidth < 900 || !!(navigator.connection && navigator.connection.saveData);
  const VID = name => `assets/video/${name}${lite ? '-720' : ''}.mp4?v=1`;
  const IMG = { first: 'assets/img/intro-first.jpg', last: 'assets/img/intro-last.jpg', green: 'assets/img/greenside.webp' };

  // Открыли сразу раздел (#kvartal, #kvartira, #primerka…) — без интро-видео
  const deep = ['kvartal', 'dom', 'holl', 'kitchen'].includes(location.hash.slice(1)) || window.__tryon;

  const still = $('.im-still'), vIntro = $('.iv-intro'), vFly = $('.iv-fly'), vBack = $('.iv-back'), green = $('.im-green');
  const layers = [vIntro, vFly, vBack, green];
  let z = 2, busy = false;

  const firstFrame = v => new Promise(r => {
    if ('requestVideoFrameCallback' in v) v.requestVideoFrameCallback(() => r());
    else once(v, 'playing').then(() => setTimeout(r, 40));
    setTimeout(r, 900);
  });
  // Запуск с начала: после перемотки браузер ненадолго считает видео неготовым, поэтому ждём сам play()
  async function start(v) {
    if (v.currentTime > 0.01) { v.currentTime = 0; await within(once(v, 'seeked'), 1500); }
    return !!(await within(v.play().then(() => true, () => false), 8000));
  }
  const decoded = img => (img.decode ? img.decode() : once(img, 'load')).catch(() => {});

  function setSt(s) {
    sec.dataset.st = s;
    body.dataset.hero = s;
    body.classList.toggle('is-intro-busy', s === 'load' || s === 'fly');
  }

  // Слой поверх остальных: плавно проявляется, нижние после этого гаснут
  function front(el, ms = 350) {
    el.style.setProperty('--fade', `${ms}ms`);
    el.style.zIndex = ++z;
    el.classList.add('on');
    setTimeout(() => layers.forEach(o => {
      if (o === el || +o.style.zIndex > +el.style.zIndex) return;
      o.style.setProperty('--fade', '0ms');
      o.classList.remove('on');
      if (o.tagName === 'VIDEO') o.pause();
    }), ms + 40);
  }
  // Базовый кадр «Октябрь Парка» под всеми слоями
  function onlyStill(src) {
    still.src = src;
    layers.forEach(o => { o.style.setProperty('--fade', '0ms'); o.classList.remove('on'); if (o.tagName === 'VIDEO') o.pause(); });
  }

  function prepare(v, name) {
    if (!v.getAttribute('src')) { v.src = VID(name); v.preload = 'auto'; v.load(); }
  }

  /* ---------- Загрузка с настоящим процентом ---------- */

  const pct = document.getElementById('ld-pct');
  const bar = loader && loader.querySelector('.ld-bar span');
  let target = 0, shown = 0, raf = 0;
  function tick() {
    shown += (target - shown) * 0.14;
    if (target - shown < 0.003) shown = target;
    if (pct) pct.textContent = Math.round(shown * 100);
    if (bar) bar.style.transform = `scaleX(${shown})`;
    raf = shown < 1 ? requestAnimationFrame(tick) : 0;
  }
  const filled = () => new Promise(r => { const c = () => (shown >= 0.999 ? r() : setTimeout(c, 40)); c(); setTimeout(r, 900); });

  async function fetchVideo(url) {
    const res = await fetch(url);
    if (!res.ok || !res.body) throw new Error('fetch');
    const total = +res.headers.get('content-length') || 0;
    const reader = res.body.getReader(), parts = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value);
      got += value.length;
      if (total) target = Math.max(target, 0.06 + 0.9 * got / total);
    }
    return URL.createObjectURL(new Blob(parts, { type: 'video/mp4' }));
  }

  function hideLoader() {
    if (!loader) return;
    loader.classList.add('done');
    setTimeout(() => loader.remove(), 1100);
  }

  /* ---------- Интро ---------- */

  async function boot() {
    setSt('load');
    raf = requestAnimationFrame(tick);
    const t0 = performance.now();
    const fonts = within(document.fonts ? document.fonts.ready : Promise.resolve(), 3000);

    if (deep || reduced) {
      const img = new Image(); img.src = IMG.last;
      target = 0.6;
      await within(Promise.all([decoded(img), fonts]), 5000);
      onlyStill(IMG.last);
      target = 1; await filled();
      hideLoader();
      setSt('ok');
      afterIntro();
      return;
    }

    let url = '';
    try { url = await within(fetchVideo(VID('intro-oktyabr')), 30000); } catch (e) { url = ''; }
    vIntro.src = url || VID('intro-oktyabr');
    vIntro.preload = 'auto';
    vIntro.load();
    if (vIntro.readyState < 4) await within(once(vIntro, 'canplaythrough'), url ? 4000 : 12000);
    await fonts;
    target = 1;
    await filled();
    await wait(Math.max(0, 900 - (performance.now() - t0)));   // экран загрузки не мелькает

    const ok = await start(vIntro);
    if (ok) { await firstFrame(vIntro); front(vIntro, 0); }
    hideLoader();

    if (ok) {
      // Текст появляется за полсекунды до конца полёта
      await new Promise(r => {
        const c = () => (vIntro.ended || (vIntro.duration && vIntro.currentTime >= vIntro.duration - 0.55) ? r() : setTimeout(c, 50));
        c(); setTimeout(r, 12000);
      });
    } else {
      onlyStill(IMG.last);
    }
    setSt('ok');
    if (ok) await within(once(vIntro, 'ended'), 1500);
    still.src = IMG.last;   // запасной кадр под видео
    afterIntro();
  }

  function afterIntro() {
    prepare(vFly, 'oktyabr-to-greenside');
    const g = new Image(); g.src = IMG.green;
    const tab = $('.side-tab-left');
    tab.classList.add('hint');
    setTimeout(() => tab.classList.remove('hint'), 6000);
  }

  /* ---------- «Гринсайд» и обратно ---------- */

  async function toGreen() {
    if (busy || sec.dataset.st !== 'ok') return;
    busy = true;
    setSt('fly');
    prepare(vFly, 'oktyabr-to-greenside');
    if (vFly.readyState < 3) { sec.classList.add('waiting'); await within(once(vFly, 'canplaythrough'), 7000); sec.classList.remove('waiting'); }
    await wait(280);
    const ok = await start(vFly);
    if (ok) {
      await firstFrame(vFly);
      front(vFly, 320);
      await within(once(vFly, 'ended'), (vFly.duration || 4) * 1000 + 1500);
    }
    if (!green.getAttribute('src')) green.src = IMG.green;
    await within(decoded(green), 4000);
    green.classList.remove('gray', 'quick');
    front(green, ok ? 500 : 700);
    requestAnimationFrame(() => requestAnimationFrame(() => green.classList.add('gray')));   // медленно сереет
    setSt('green');
    busy = false;
    prepare(vBack, 'oktyabr-to-greenside-back');
  }

  async function toOk() {
    if (busy || sec.dataset.st !== 'green') return;
    busy = true;
    setSt('fly');
    prepare(vBack, 'oktyabr-to-greenside-back');
    green.classList.add('quick');
    green.classList.remove('gray');                 // цвет возвращается перед полётом
    if (vBack.readyState < 3) { sec.classList.add('waiting'); await within(once(vBack, 'canplaythrough'), 7000); sec.classList.remove('waiting'); }
    await wait(520);
    const ok = await start(vBack);
    if (ok) {
      await firstFrame(vBack);
      front(vBack, 300);
      await within(once(vBack, 'ended'), (vBack.duration || 4) * 1000 + 1500);
    } else {
      onlyStill(IMG.last);
    }
    setSt('ok');
    busy = false;
  }

  sec.addEventListener('click', e => {
    const b = e.target.closest('[data-green]');
    if (!b) return;
    if (b.dataset.green === 'go') toGreen(); else toOk();
  });

  addEventListener('keydown', e => {
    if (body.dataset.view !== 'sky' || e.altKey || e.ctrlKey || e.metaKey) return;
    if (document.querySelector('dialog[open]') || e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowLeft') { e.preventDefault(); toGreen(); }
    if (e.key === 'ArrowRight') { e.preventDefault(); toOk(); }
  });

  // Хуки для site.js
  window.OPIntro = {
    busy: () => busy || sec.dataset.st === 'load' || sec.dataset.st === 'fly',
    isGreen: () => sec.dataset.st === 'green',
    // Уходим с первого экрана: «Гринсайд» сменяется кадром «Октябрь Парка»
    reset() {
      if (sec.dataset.st !== 'green') return;
      onlyStill(IMG.last);
      green.classList.remove('gray', 'quick');
      setSt('ok');
    }
  };

  boot();
})();
