import { Renderer, SCALE, camera } from './gl.js';
import { stl, resample } from './terrain.js';

const $ = id => document.getElementById(id), N = 321, METERS = 2400, calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
// Kolory: niziny, wzgórza, góry, szczyty, skała, płycizna, głębia, warstwice, tło
const PALS = {
  Mapa: ['#a5c882', '#e2dba0', '#cfa06d', '#f6f1e8', '#9b8471', '#86c5d6', '#2c6c94', '#4f3422', '#d5e3e6'],
  Zima: ['#a9bca6', '#dbe4e4', '#f0f4f7', '#ffffff', '#7b8791', '#a4cddc', '#365f7d', '#3a4a58', '#dbe4ec'],
  Pustynia: ['#ecce92', '#dda76a', '#bb6b41', '#8f422c', '#96492f', '#6cbcb2', '#1c6675', '#56210f', '#f3e4d0'],
  Mars: ['#9a4229', '#bd5a3c', '#dc8e66', '#f2ccac', '#6d2d21', '#74342c', '#35181a', '#351310', '#2c1716'],
};
const rgb = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
const DEF = { seed: 2024, ridge: 65, rough: 45, erosion: 60, island: true, sea: 14, sun: 30, pal: 'Mapa', lines: true, names: true };
const S = { ...DEF }, KEYS = Object.keys(DEF);
function fromHash() {
  const v = decodeURIComponent(location.hash.slice(1)).split(','); if (v.length !== KEYS.length) return;
  KEYS.forEach((k, i) => { const d = DEF[k]; if (typeof d === 'boolean') S[k] = v[i] === '1'; else if (k === 'pal') S.pal = v[i] in PALS ? v[i] : 'Mapa'; else { const n = parseInt(v[i], 10); if (Number.isFinite(n)) S[k] = Math.min(k === 'seed' ? 999999 : k === 'sea' ? 70 : 100, Math.max(0, n)); } });
}
const hash = () => '#' + KEYS.map(k => typeof S[k] === 'boolean' ? +S[k] : S[k]).join(',');

let r, terrain = null, tops = [], job = 0, grow = 1, growFrom = 0, cam, view = { yaw: 0.55, pitch: 0.62, dist: 4 }, wanted = null, queued = false;
const say = (t, ms = 2600) => { $('msg').textContent = t; clearTimeout(say.t); if (ms) say.t = setTimeout(() => ($('msg').textContent = ''), ms); };

/* ---------- generowanie w osobnych wątkach ----------
   Podgląd liczy się na małej siatce i nadąża za suwakiem. Wersja dokładna rusza, gdy suwak się zatrzyma.
   Na ekranie zawsze coś jest: nowy kształt płynnie wyłania się z poprzedniego. */
const SMALL = 129, spawn = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
const options = () => ({ seed: S.seed, ridge: S.ridge, rough: S.rough, erosion: S.erosion, island: S.island });
let quick = null, quickBusy = false, quickNext = false, fine = null, fineBusy = false, later = 0, ready = false, waiting = [];
let morph = 1, morphFrom = 0, morphTime = 1;
const failed = () => { fineBusy = quickBusy = false; $('bar').classList.remove('on'); say('Nie udało się wygenerować terenu', 0); };

function show(t, ms) {
  const first = !terrain;
  r.setTerrain(t, morph); terrain = t;
  if (first) { grow = calm ? 1 : 0; growFrom = performance.now(); morph = 1; }
  else { morph = calm ? 1 : 0; morphFrom = performance.now(); morphTime = ms; }
  info(); ask();
}
function preview() {
  if (quickBusy) { quickNext = true; return; }
  quick ??= spawn(); quickBusy = true; quickNext = false; const id = job;
  quick.onerror = failed;
  quick.onmessage = ({ data }) => {
    if (data.p !== undefined) return;
    quickBusy = false;
    if (!ready && data.id > shown) { shown = data.id; const { h, flow, n } = data.t; show({ n: N, h: resample(h, n, N), flow: resample(flow, n, N) }, 200); }
    if (quickNext) preview();
  };
  quick.postMessage({ id, n: SMALL, opt: options() });
}
let shown = 0;
function detail() {
  if (fineBusy) { fine.terminate(); fine = null; } // stare zlecenie nie jest już potrzebne
  fine ??= spawn(); fineBusy = true; const id = job;
  clearTimeout(detail.t); detail.t = setTimeout(() => fineBusy && $('bar').classList.add('on'), terrain ? 900 : 0);
  fine.onerror = failed;
  fine.onmessage = ({ data }) => {
    if (data.p !== undefined) { $('bar').firstChild.style.transform = `scaleX(${data.p})`; return; }
    fineBusy = false; clearTimeout(detail.t); $('bar').classList.remove('on');
    if (id !== job) return;
    ready = true; shown = id; tops = data.peaks;
    $('labels').innerHTML = tops.map(p => `<span>${p.name}<small></small></span>`).join('');
    show(data.t, make.big ? 900 : 380); make.big = false; waiting.splice(0).forEach(f => f());
  };
  fine.postMessage({ id, n: N, opt: options() });
}
/** big: zupełnie inna kraina, więc dłuższe przejście i bez podglądu. */
function make(big = true) { job++; ready = false; make.big = big; clearTimeout(later); if (big) detail(); else { preview(); later = setTimeout(detail, 220); } }
const whenReady = f => { if (ready) f(); else { say('Kończę szczegóły terenu…', 0); waiting.push(f); } };

function info() {
  if (!terrain) return; const sea = S.sea / 100; let land = 0; for (const v of terrain.h) land += v > sea;
  const pct = Math.round(land / terrain.h.length * 100), top = tops.find(p => p.h > sea);
  $('info').textContent = `Ląd zajmuje ${pct}% mapy.` + (top ? ` Najwyższy szczyt: ${top.name}, ${Math.round((top.h - sea) * METERS)} m n.p.m.` : '');
}

/* ---------- rysowanie na żądanie ---------- */
function ask() { if (!queued) { queued = true; requestAnimationFrame(frame); } }
function scene() {
  const p = PALS[S.pal], a = S.sun / 100, el = 0.16 + Math.sin(a * Math.PI) * 0.95, az = -0.4 + a * Math.PI * 1.1, low = 1 - Math.sin(a * Math.PI);
  return { pal: new Float32Array(p.slice(0, 8).flatMap(rgb)), bg: rgb(p[8]), sea: S.sea / 100, lines: +S.lines, grow, morph, sun: [Math.cos(az) * Math.cos(el), Math.sin(el), -Math.sin(az) * Math.cos(el)], sunCol: [1, 0.96 - low * 0.26, 0.88 - low * 0.42] };
}
function frame(now) {
  queued = false;
  if (grow < 1) { const t = Math.min(1, (now - growFrom) / 900); grow = Math.max(0.001, 1 - (1 - t) ** 3); ask(); }
  if (morph < 1) { const t = Math.min(1, (now - morphFrom) / morphTime); morph = t * t * (3 - 2 * t); if (t < 1) ask(); else morph = 1; }
  if (wanted) { const k = calm ? 1 : 0.16; let left = 0; for (const q of ['yaw', 'pitch', 'dist']) { const d = wanted[q] - view[q]; view[q] += d * k; left += Math.abs(d); } if (left < 0.002) wanted = null; else ask(); }
  const c = $('c'), aspect = c.clientWidth / c.clientHeight || 1;
  cam = camera(view.yaw, view.pitch, view.dist * Math.max(1, 1.25 / aspect), aspect, [0, -0.06, 0]);
  r.draw(cam, scene()); labels();
}
function labels() {
  const el = $('labels').children, w = $('c').clientWidth, h = $('c').clientHeight, sea = S.sea / 100, taken = [];
  tops.forEach((p, i) => {
    const e = el[i], P = [p.x / (N - 1) * 2 - 1, p.h * SCALE * grow, p.y / (N - 1) * 2 - 1]; let show = S.names && ready && morph === 1 && p.h > sea + 0.02 && grow > 0.95;
    for (let k = 1; show && k < 50; k++) { // czy coś zasłania szczyt?
      const t = k / 50 * 0.6, x = P[0] + (cam.eye[0] - P[0]) * t, y = P[1] + 0.02 + (cam.eye[1] - P[1]) * t, z = P[2] + (cam.eye[2] - P[2]) * t;
      if (Math.abs(x) > 1 || Math.abs(z) > 1) break;
      if (terrain.h[Math.round((z + 1) / 2 * (N - 1)) * N + Math.round((x + 1) / 2 * (N - 1))] * SCALE > y) show = false;
    }
    const [sx, sy] = cam.project(P), X = sx * w, Y = sy * h;
    if (show && taken.some(([a, b]) => Math.abs(a - X) < 150 && Math.abs(b - Y) < 46)) show = false;
    if (show) taken.push([X, Y]);
    e.style.opacity = +show; e.style.transform = `translate(${X}px,${Y}px) translate(-50%,-100%)`; e.lastChild.textContent = Math.round((p.h - sea) * METERS) + ' m';
  });
}

/* ---------- sterowanie kamerą ---------- */
const cv = $('c'), fingers = new Map(), clampView = () => { view.pitch = Math.min(1.5, Math.max(0.12, view.pitch)); view.dist = Math.min(8, Math.max(1.6, view.dist)); $('top').textContent = view.pitch > 1.4 ? 'Widok z boku' : 'Widok z góry'; ask(); };
cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); wanted = null; });
cv.addEventListener('pointermove', e => {
  const p = fingers.get(e.pointerId); if (!p) return; const q = [e.clientX, e.clientY];
  if (fingers.size === 2) { const o = [...fingers].find(([id]) => id !== e.pointerId)[1]; view.dist *= Math.hypot(p[0] - o[0], p[1] - o[1]) / (Math.hypot(q[0] - o[0], q[1] - o[1]) || 1); }
  else { view.yaw -= (q[0] - p[0]) * 0.007; view.pitch += (q[1] - p[1]) * 0.006; }
  fingers.set(e.pointerId, q); clampView();
});
for (const n of ['pointerup', 'pointercancel']) cv.addEventListener(n, e => fingers.delete(e.pointerId));
cv.addEventListener('wheel', e => { e.preventDefault(); wanted = null; view.dist *= Math.exp(Math.sign(e.deltaY) * 0.09); clampView(); }, { passive: false });
cv.addEventListener('keydown', e => {
  const k = { ArrowLeft: ['yaw', -0.12], ArrowRight: ['yaw', 0.12], ArrowUp: ['pitch', 0.08], ArrowDown: ['pitch', -0.08], '+': ['dist', -0.25], '=': ['dist', -0.25], '-': ['dist', 0.25] }[e.key];
  if (k) { e.preventDefault(); wanted = null; view[k[0]] += k[1]; clampView(); }
});
$('top').onclick = () => { const up = (wanted ?? view).pitch < 1.4; wanted = up ? { yaw: 0, pitch: 1.5, dist: 4 } : { yaw: 0.55, pitch: 0.62, dist: 4 }; $('top').textContent = up ? 'Widok z boku' : 'Widok z góry'; ask(); };

/* ---------- panel ---------- */
$('pal').innerHTML = Object.keys(PALS).map(p => `<option>${p}</option>`).join('');
const fill = () => { for (const k of KEYS) typeof S[k] === 'boolean' ? ($(k).checked = S[k]) : ($(k).value = S[k]); theme(); };
const theme = () => { document.body.style.setProperty('--bg', PALS[S.pal][8]); document.body.classList.toggle('dark', S.pal === 'Mars'); };
const remember = () => { clearTimeout(remember.t); remember.t = setTimeout(() => history.replaceState(null, '', hash()), 300); };
$('form').addEventListener('input', e => {
  const k = e.target.id; if (!(k in S)) return;
  S[k] = e.target.type === 'checkbox' ? e.target.checked : k === 'pal' ? e.target.value : Math.min(k === 'seed' ? 999999 : 100, Math.max(0, Math.round(+e.target.value) || 0));
  remember(); if (k === 'seed') { clearTimeout(later); later = setTimeout(make, 350); } else if (['ridge', 'rough', 'erosion', 'island'].includes(k)) make(false); else { theme(); info(); ask(); }
});
$('form').onsubmit = e => e.preventDefault();
$('new').onclick = () => { const f = (a, b) => Math.round(a + Math.random() * (b - a)); Object.assign(S, { seed: f(1, 999999), ridge: f(15, 100), rough: f(20, 80), erosion: f(35, 90), island: Math.random() < 0.7, sea: f(5, 32) }); fill(); remember(); make(); };
$('share').onclick = async () => { const url = location.origin + location.pathname + hash(); try { await navigator.clipboard.writeText(url); say('Link do krainy skopiowany'); } catch { prompt('Skopiuj link do krainy:', url); } };
const save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4); };
$('png').onclick = () => whenReady(() => { morph = 1; r.draw(cam, scene()); cv.toBlob(b => b && save(b, `kontur-${S.seed}.png`)); say(''); });
$('stl').onclick = () => whenReady(() => { save(new Blob([stl(terrain, S.sea / 100)], { type: 'model/stl' }), `kontur-${S.seed}.stl`); say('Model 100 × 100 mm, gotowy do druku'); });
addEventListener('hashchange', () => { fromHash(); fill(); make(); });

fromHash(); fill();
try { r = new Renderer(cv); new ResizeObserver(ask).observe(cv); cv.addEventListener('webglcontextlost', () => say('Karta graficzna przerwała pracę. Odśwież stronę.', 0)); make(); }
catch (e) { console.error(e); say('Ta przeglądarka nie obsługuje WebGL2, którego Kontur potrzebuje.', 0); }
