/* Процедурные текстуры для фильма «Путь домой» (холл → лестница → квартира → кухня ASD). */
import * as THREE from 'three';
import { woodCanvas, marbleCanvas } from '../../assets/apartment3d.js';

let seed = 4242;
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const reseed = s => { seed = s; };
export function cv(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
export function tex(c, { srgb = true, rep = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c); if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; t.needsUpdate = true; return t;
}
const rgb = (c, a = 1) => { const k = new THREE.Color(c); return `rgba(${k.r * 255 | 0},${k.g * 255 | 0},${k.b * 255 | 0},${a})`; };
function speckle(g, w, h, n, a, s = 2) {
  for (let i = 0; i < n; i++) { g.fillStyle = rnd() > 0.5 ? `rgba(255,255,255,${a * rnd()})` : `rgba(0,0,0,${a * rnd()})`; g.fillRect(rnd() * w, rnd() * h, s, s); }
}

/* Тёплая штукатурка */
export function plaster(base = '#EADFCF', S = 1024) {
  const [c, g] = cv(S); g.fillStyle = base; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) { // облачные пятна
    const x = rnd() * S, y = rnd() * S, r = 60 + rnd() * 220;
    const gr = g.createRadialGradient(x, y, 0, x, y, r); const l = rnd() > 0.5 ? '255,255,255' : '90,60,30';
    gr.addColorStop(0, `rgba(${l},${0.035 + rnd() * 0.035})`); gr.addColorStop(1, `rgba(${l},0)`); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  speckle(g, S, S, 40000, 0.05, 2);
  return c;
}

/* Дубовый паркет: широкая доска, плотный тёплый рисунок. Плитка 2.4 × 2.4 м */
export function oakFloor(S = 2048) {
  const [c, g] = cv(S), ppm = S / 2.4, cols = ['#C79F6C', '#BF9562', '#CFA977', '#B98E5B', '#C9A06A', '#D1AE7E'];
  const pw = 0.19; let row = 0;
  for (let y = 0; y < 2.4 - 1e-6; y += pw, row++) {
    let x = -rnd() * 1.6;
    while (x < 2.4) {
      const len = 1.1 + rnd() * 1.4, col = cols[(rnd() * cols.length) | 0];
      const wood = woodCanvas(col, 256, false);
      g.drawImage(wood, rnd() * 20, rnd() * 200, 220, 48, x * ppm, y * ppm, len * ppm, pw * ppm);
      g.fillStyle = 'rgba(40,20,5,.35)'; g.fillRect(x * ppm, y * ppm, 2, pw * ppm);
      x += len;
    }
    g.fillStyle = 'rgba(40,20,5,.38)'; g.fillRect(0, y * ppm, S, 2);
  }
  return c;
}

/* Полированный камень пола холла: плита 1.2 × 0.6 */
export function hallMarble(S = 2048) {
  const [c, g] = cv(S), tw = S / 2, th = S / 4; // 2 × 4 плиты на тайл 2.4 × 2.4
  g.fillStyle = '#C9BDAE'; g.fillRect(0, 0, S, S);
  for (let j = 0; j < 4; j++) for (let i = 0; i < 2; i++) {
    const x = i * tw + (j % 2) * tw / 2 - tw / 2, y = j * th;
    for (const dx of [0, tw]) {
      const tone = rnd() * 0.12 - 0.06;
      g.save(); g.beginPath(); g.rect(x + dx, y, tw, th); g.clip();
      g.fillStyle = `rgba(${tone > 0 ? '255,250,240' : '60,45,30'},${Math.abs(tone)})`; g.fillRect(x + dx, y, tw, th);
      for (let v = 0; v < 5; v++) { // прожилки
        g.strokeStyle = `rgba(${rnd() > 0.55 ? '255,255,255' : '90,80,70'},${0.18 + rnd() * 0.3})`; g.lineWidth = 0.8 + rnd() * 3.2;
        let px = x + dx + rnd() * tw, py = y; g.beginPath(); g.moveTo(px, py);
        for (let k = 0; k < 14; k++) { px += (rnd() - 0.42) * 70; py += th / 14; g.lineTo(px, py); }
        g.stroke();
      }
      g.restore();
      g.fillStyle = 'rgba(60,50,40,.35)'; g.fillRect(x + dx, y, 2, th); g.fillRect(x + dx, y, tw, 2);
    }
  }
  speckle(g, S, S, 30000, 0.04, 2);
  return c;
}

/* Травертин / бежевый камень стен: панели 1.2 × 2.4 */
export function travertine(S = 1024) {
  const [c, g] = cv(S); g.fillStyle = '#D6C8B4'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) {
    g.fillStyle = `rgba(${rnd() > 0.5 ? '255,248,235' : '120,100,75'},${0.02 + rnd() * 0.035})`;
    g.fillRect(0, rnd() * S, S, 4 + rnd() * 30);
  }
  for (let i = 0; i < 20; i++) { g.strokeStyle = `rgba(130,110,85,${0.1 + rnd() * 0.15})`; g.lineWidth = 0.6 + rnd() * 1.4; g.beginPath(); let y = rnd() * S; g.moveTo(0, y); for (let x = 0; x <= S; x += 20) { y += (rnd() - 0.5) * 6; g.lineTo(x, y); } g.stroke(); }
  speckle(g, S, S, 20000, 0.05, 2);
  g.fillStyle = 'rgba(70,55,40,.5)'; g.fillRect(0, 0, 3, S); g.fillRect(0, S - 2, S, 2);
  return c;
}

/* Рейки орехового шпона: вертикальные ламели с тёмными щелями */
export function slats(S = 1024) {
  const [c, g] = cv(S), n = 10, w = S / n;
  for (let i = 0; i < n; i++) {
    const col = ['#6E4A2F', '#664328', '#74502F', '#5F3E26'][(rnd() * 4) | 0];
    const wood = woodCanvas(col, 256, true); g.drawImage(wood, rnd() * 100, 0, 64, 256, i * w, 0, w, S);
    const gr = g.createLinearGradient(i * w, 0, (i + 1) * w, 0); gr.addColorStop(0, 'rgba(255,230,190,.16)'); gr.addColorStop(0.5, 'rgba(255,230,190,0)'); gr.addColorStop(1, 'rgba(0,0,0,.35)');
    g.fillStyle = gr; g.fillRect(i * w, 0, w, S);
    g.fillStyle = 'rgba(14,8,4,.78)'; g.fillRect(i * w + w - 4, 0, 4, S);
  }
  return c;
}

/* Ткань (диван, штора, плед) */
export function fabric(base = '#B8B2A5', S = 512, weave = 3) {
  const [c, g] = cv(S); g.fillStyle = base; g.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += weave) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + rnd() * 0.05})`; g.fillRect(0, y, S, 1); }
  for (let x = 0; x < S; x += weave) { g.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '0,0,0'},${0.03 + rnd() * 0.05})`; g.fillRect(x, 0, 1, S); }
  speckle(g, S, S, 12000, 0.07, 1);
  return c;
}

/* Вид из окна: тёплый вечерний двор, кроны, силуэты домов квартала. Широкая полоса.
   Горизонт на 0.56 высоты (глаз ≈ на высоте горизонта), дома 6–11 м, кроны из мелкой листвы. */
export function outside(W = 2048, H = 1024) {
  const [c, g] = cv(W, H); const hy = H * 0.56;
  const sky = g.createLinearGradient(0, 0, 0, hy + 40); sky.addColorStop(0, '#8FB4D9'); sky.addColorStop(0.5, '#CFE0EA'); sky.addColorStop(0.82, '#F6E3BE'); sky.addColorStop(1, '#F8D39A');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const sun = g.createRadialGradient(W * 0.3, hy - 40, 0, W * 0.3, hy - 40, W * 0.34); sun.addColorStop(0, 'rgba(255,248,222,1)'); sun.addColorStop(0.15, 'rgba(255,232,180,.65)'); sun.addColorStop(1, 'rgba(255,225,170,0)');
  g.fillStyle = sun; g.fillRect(0, 0, W, H);
  // тонкие перистые облака
  for (let i = 0; i < 26; i++) { const cx = rnd() * W, cy = hy * (0.12 + rnd() * 0.5), w = 160 + rnd() * 420; const gr = g.createRadialGradient(cx, cy, 0, cx, cy, w); gr.addColorStop(0, 'rgba(255,248,236,.34)'); gr.addColorStop(1, 'rgba(255,248,236,0)'); g.save(); g.translate(cx, cy); g.scale(1, 0.1 + rnd() * 0.08); g.translate(-cx, -cy); g.fillStyle = gr; g.fillRect(cx - w, cy - w, w * 2, w * 2); g.restore(); }
  // дальний слой: дома квартала (белые, терракотовые, шоколадные секции) в тёплой дымке
  const layers = [{ k: 0.55, hmin: 150, hmax: 300, haze: 0.55 }, { k: 0.8, hmin: 230, hmax: 480, haze: 0.32 }];
  for (const L of layers) {
    const cols = ['#E8E2D8', '#C98A67', '#A07A66', '#EFE9DF', '#D6B79A', '#B98E74'];
    let x = -60; while (x < W) {
      const w = 150 + rnd() * 190, h = L.hmin + rnd() * (L.hmax - L.hmin), top = hy + 24 - h;
      g.fillStyle = cols[(rnd() * cols.length) | 0]; g.fillRect(x, top, w, h + 40);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, top, w * 0.18, h + 40); // освещённый торец
      g.fillStyle = 'rgba(70,50,40,.1)'; g.fillRect(x + w * 0.82, top, w * 0.18, h + 40);
      for (let i = 14; i < w - 18; i += 26) for (let j = 20; j < h - 8; j += 36) { g.fillStyle = rnd() > 0.78 ? 'rgba(255,214,140,.85)' : 'rgba(70,92,112,.55)'; g.fillRect(x + i, top + j, 13, 20); }
      g.fillStyle = 'rgba(120,96,80,.45)'; g.fillRect(x, top - 4, w, 6);
      x += w + 6 + rnd() * 70;
    }
    const hz = g.createLinearGradient(0, hy - 380, 0, hy + 40); hz.addColorStop(0, 'rgba(250,226,184,0)'); hz.addColorStop(1, `rgba(250,226,184,${L.haze})`); g.fillStyle = hz; g.fillRect(0, hy - 380, W, 420);
  }
  // земля: тёплая трава и дорожка
  const gr0 = g.createLinearGradient(0, hy + 20, 0, H); gr0.addColorStop(0, '#8E9A55'); gr0.addColorStop(1, '#5C7038'); g.fillStyle = gr0; g.fillRect(0, hy + 20, W, H);
  g.fillStyle = 'rgba(224,200,160,.75)'; g.beginPath(); g.moveTo(W * 0.1, H); g.lineTo(W * 0.4, hy + 30); g.lineTo(W * 0.46, hy + 30); g.lineTo(W * 0.3, H); g.fill();
  // кроны: много мелких кластеров листвы с тёплыми бликами
  const crown = (cx, cy, R) => {
    g.fillStyle = 'rgba(70,50,32,.9)'; g.fillRect(cx - R * 0.05, cy, R * 0.1, R * 1.4);
    for (let i = 0; i < R * 1.6; i++) {
      const a = rnd() * 6.283, d = Math.sqrt(rnd()) * R, x = cx + Math.cos(a) * d, y = cy - R * 0.2 + Math.sin(a) * d * 0.85, r = 5 + rnd() * 13;
      const lit = (x - cx) * -0.5 - (y - cy) * 0.6 > 0 ? 1 : 0; // свет сверху-слева (солнце)
      const col = lit ? [[150, 168, 70], [124, 150, 58], [172, 180, 84]][(rnd() * 3) | 0] : [[64, 92, 40], [50, 76, 34], [78, 104, 46]][(rnd() * 3) | 0];
      g.fillStyle = `rgba(${col[0]},${col[1]},${col[2]},.95)`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill();
    }
  };
  for (let i = 0; i < 46; i++) crown(rnd() * W, hy - 20 + rnd() * 150, 60 + rnd() * 110);
  for (let i = 0; i < 700; i++) { g.fillStyle = `rgba(${230 + rnd() * 25 | 0},${220 + rnd() * 30 | 0},${120 + rnd() * 60 | 0},${0.15 + rnd() * 0.3})`; g.beginPath(); g.arc(rnd() * W, hy - 60 + rnd() * (H - hy + 60), 1.5 + rnd() * 3.5, 0, 7); g.fill(); }
  // лёгкая глубина резкости + тёплая дымка поверх всего
  const [c2, g2] = cv(W, H); g2.filter = 'blur(2.2px)'; g2.drawImage(c, 0, 0);
  const wash = g2.createLinearGradient(0, 0, 0, H); wash.addColorStop(0, 'rgba(255,240,215,.0)'); wash.addColorStop(0.5, 'rgba(255,236,205,.22)'); wash.addColorStop(1, 'rgba(255,236,205,.12)'); g2.filter = 'none'; g2.fillStyle = wash; g2.fillRect(0, 0, W, H);
  return c2;
}

/* Надпись (вывеска, номер этажа) */
export function label(text, { w = 1024, h = 256, font = '600 120px Georgia, serif', color = '#2B2724', bg = null, align = 'center' } = {}) {
  const [c, g] = cv(w, h);
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  g.fillStyle = color; g.font = font; g.textAlign = align; g.textBaseline = 'middle';
  const lines = Array.isArray(text) ? text : [text]; const lh = h / (lines.length + 0.4);
  lines.forEach((t, i) => g.fillText(t, align === 'left' ? 30 : w / 2, lh * (i + 0.9)));
  return c;
}

export { marbleCanvas, woodCanvas, rgb };
