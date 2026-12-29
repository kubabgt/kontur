// Generowanie terenu: szum, erozja wodna, szczyty i eksport STL. Bez DOM.

export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function noise(random) {
  const p = Uint8Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = random() * (i + 1) | 0; [p[i], p[j]] = [p[j], p[i]]; }
  const grad = Array.from({ length: 256 }, (_, i) => [Math.cos(i / 128 * Math.PI), Math.sin(i / 128 * Math.PI)]);
  const at = (x, y) => grad[p[(p[x & 255] + y) & 255]];
  return (x, y) => {
    const X = Math.floor(x), Y = Math.floor(y), fx = x - X, fy = y - Y;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const d = (i, j) => { const g = at(X + i, Y + j); return g[0] * (fx - i) + g[1] * (fy - j); };
    const a = d(0, 0), b = d(1, 0), c = d(0, 1), e = d(1, 1);
    return (a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v) * 1.5;
  };
}

/** opt: seed, rough 0..100, ridge 0..100, island bool, erosion 0..100 */
export function generate(n, opt, progress = () => {}) {
  const random = rng(opt.seed), f = noise(random), h = new Float32Array(n * n), gain = 0.38 + opt.rough / 100 * 0.2, mix = opt.ridge / 100;
  const ox = random() * 200, oy = random() * 200;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = x / (n - 1) * 3.1 + ox, v = y / (n - 1) * 3.1 + oy;
    const wx = f(u * 0.8 + 31, v * 0.8) * 0.5, wy = f(u * 0.8, v * 0.8 + 47) * 0.5; // odkształcenie, żeby grzbiety się wiły
    let soft = 0, ridge = 0, amp = 1, fr = 1, sum = 0, prev = 1;
    for (let o = 0; o < 7; o++) {
      const s = f((u + wx) * fr, (v + wy) * fr), r = (1 - Math.min(1, Math.sqrt(s * s + 0.004) * 1.6)) ** 2 * prev;
      soft += (s * 0.5 + 0.5) * amp; ridge += r * amp; prev = Math.min(1, r * 1.6); sum += amp; amp *= gain; fr *= 2.03;
    }
    let e = (soft * (1 - mix) + ridge * mix * 1.15) / sum;
    if (opt.island) { const dx = x / (n - 1) * 2 - 1, dy = y / (n - 1) * 2 - 1, d = 1 - (1 - dx * dx) * (1 - dy * dy); e = e * 1.15 * (1 - d ** 1.6) - d * 0.12; }
    h[y * n + x] = e;
  }
  normalize(h);
  for (let i = 0; i < h.length; i++) h[i] = h[i] ** 1.25;
  progress(0.15);
  const flow = erode(h, n, random, Math.round(opt.erosion / 100 * n * n * 1.1), p => progress(0.15 + p * 0.85));
  smooth(h, n); smooth(h, n);
  normalize(h);
  return { n, h, flow };
}
/** Łagodzi ziarnistość po pojedynczych kroplach, zostawiając grzbiety i doliny. */
function smooth(h, n) {
  const s = h.slice();
  for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
    const i = y * n + x; h[i] = s[i] * 0.4 + (s[i - 1] + s[i + 1] + s[i - n] + s[i + n]) * 0.1 + (s[i - n - 1] + s[i - n + 1] + s[i + n - 1] + s[i + n + 1]) * 0.05;
  }
}
function normalize(h) { let lo = Infinity, hi = -Infinity; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; } const k = 1 / (hi - lo || 1); for (let i = 0; i < h.length; i++) h[i] = (h[i] - lo) * k; }

/** Erozja kroplowa: każda kropla spływa w dół, podnosi osad na stromiznach i zostawia go tam, gdzie zwalnia. */
export function erode(h, n, random, drops, progress = () => {}) {
  const flow = new Float32Array(n * n), R = 3, brush = [];
  let total = 0;
  for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) { const w = R - Math.hypot(x, y); if (w > 0) { brush.push([x, y, w]); total += w; } }
  for (let k = 0; k < drops; k++) {
    if (k % 4096 === 0) progress(k / drops);
    let x = 1 + random() * (n - 3), y = 1 + random() * (n - 3), dx = 0, dy = 0, speed = 1, water = 1, load = 0;
    for (let life = 0; life < 48; life++) {
      const X = x | 0, Y = y | 0, u = x - X, v = y - Y, i = Y * n + X;
      const a = h[i], b = h[i + 1], c = h[i + n], d = h[i + n + 1];
      const gx = (b - a) * (1 - v) + (d - c) * v, gy = (c - a) * (1 - u) + (d - b) * u, old = a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
      dx = dx * 0.06 - gx * 0.94; dy = dy * 0.06 - gy * 0.94;
      const len = Math.hypot(dx, dy); if (len < 1e-9) break;
      dx /= len; dy /= len; x += dx; y += dy; flow[i] += water;
      if (x < 1 || y < 1 || x >= n - 2 || y >= n - 2) break;
      const X2 = x | 0, Y2 = y | 0, u2 = x - X2, v2 = y - Y2, j = Y2 * n + X2;
      const now = h[j] * (1 - u2) * (1 - v2) + h[j + 1] * u2 * (1 - v2) + h[j + n] * (1 - u2) * v2 + h[j + n + 1] * u2 * v2, diff = now - old;
      const cap = Math.max(-diff, 0.0004) * speed * water * 5;
      if (load > cap || diff > 0) {
        const put = diff > 0 ? Math.min(diff, load) : (load - cap) * 0.3; load -= put;
        h[i] += put * (1 - u) * (1 - v); h[i + 1] += put * u * (1 - v); h[i + n] += put * (1 - u) * v; h[i + n + 1] += put * u * v;
      } else {
        const edge = Math.min(1, Math.min(X, Y, n - X, n - Y) / (n * 0.06)); // przy krawędzi mapy żłobimy słabiej
        const take = Math.min((cap - load) * 0.2, -diff) * edge;
        for (const [bx, by, w] of brush) { const px = X + bx, py = Y + by; if (px >= 0 && py >= 0 && px < n && py < n) { const q = take * w / total; h[py * n + px] -= q; load += q; } }
      }
      speed = Math.sqrt(Math.max(0, speed * speed - diff * 4)); water *= 0.985;
    }
  }
  // Rzeki to tylko 3% najbardziej uczęszczanych komórek.
  const rank = flow.slice().sort(), lo = Math.log1p(rank[rank.length * 0.97 | 0]), hi = Math.log1p(rank[rank.length * 0.999 | 0]);
  for (let i = 0; i < flow.length; i++) flow[i] = hi > lo ? Math.min(1, Math.max(0, (Math.log1p(flow[i]) - lo) / (hi - lo))) : 0;
  return flow;
}

const FIRST = ['Łysy', 'Wilczy', 'Zimny', 'Czarny', 'Wysoki', 'Kruczy', 'Stary', 'Mglisty', 'Orli', 'Kamienny', 'Srebrny', 'Pusty', 'Niedźwiedzi', 'Suchy', 'Wietrzny'];
const SECOND = ['Wierch', 'Szczyt', 'Grzbiet', 'Kopiec', 'Garb', 'Ząb', 'Róg', 'Stóg'];
/** Najwyższe szczyty oddalone od siebie co najmniej o `gap` komórek. */
export function peaks({ h, n }, seed, count = 5, gap = n / 6) {
  const list = [];
  for (let y = 4; y < n - 4; y++) for (let x = 4; x < n - 4; x++) {
    const v = h[y * n + x]; if (v < 0.45) continue;
    let top = true; for (let b = -2; b <= 2 && top; b++) for (let a = -2; a <= 2; a++) if (h[(y + b) * n + x + a] > v) { top = false; break; }
    if (top) list.push({ x, y, h: v });
  }
  list.sort((a, b) => b.h - a.h);
  // Nazwa zależy od miejsca na mapie, więc szczyt nie zmienia nazwy przy każdej poprawce suwaka.
  const out = [], used = new Set(), all = FIRST.length * SECOND.length;
  for (const p of list) {
    if (out.length === count) break;
    if (out.some(q => Math.hypot(p.x - q.x, p.y - q.y) < gap)) continue;
    let k = Math.floor(rng(seed ^ (Math.floor(p.x / n * 5) * 31 + Math.floor(p.y / n * 5) + 1) * 0x9e3779b1)() * all), name;
    do { k = (k + 37) % all; name = `${FIRST[k % FIRST.length]} ${SECOND[k / FIRST.length | 0]}`; } while (used.has(name));
    used.add(name); out.push({ ...p, name });
  }
  return out;
}

/** Rozciąga mniejszą siatkę na większą, żeby podgląd i wersja dokładna miały ten sam rozmiar. */
export function resample(a, m, n) {
  if (m === n) return a;
  const out = new Float32Array(n * n), k = (m - 1) / (n - 1);
  for (let y = 0, i = 0; y < n; y++) {
    const fy = Math.min(m - 1, y * k), Y = Math.min(m - 2, fy | 0), v = fy - Y;
    for (let x = 0; x < n; x++, i++) { const fx = Math.min(m - 1, x * k), X = Math.min(m - 2, fx | 0), u = fx - X, j = Y * m + X; out[i] = (a[j] * (1 - u) + a[j + 1] * u) * (1 - v) + (a[j + m] * (1 - u) + a[j + m + 1] * u) * v; }
  }
  return out;
}

/** Zamknięta bryła do druku 3D. size = bok w mm. */
export function stl({ h, n }, sea, size = 100, tall = 28, base = 3, skip = 2) {
  const m = Math.floor((n - 1) / skip) + 1, tris = (m - 1) ** 2 * 4 + (m - 1) * 8;
  const buf = new ArrayBuffer(84 + tris * 50), v = new DataView(buf); v.setUint32(80, tris, true); let o = 84;
  const top = (x, y) => [x / (m - 1) * size, size - y / (m - 1) * size, base + Math.max(sea, h[y * skip * n + x * skip]) * tall], bot = (x, y) => { const p = top(x, y); p[2] = 0; return p; };
  const tri = (a, b, c) => {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], k = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...k) || 1;
    for (const p of [k.map(q => q / l), a, b, c]) for (const q of p) { v.setFloat32(o, q, true); o += 4; } o += 2;
  };
  const quad = (a, b, c, d) => { tri(a, b, c); tri(a, c, d); };
  const e = m - 1;
  for (let y = 0; y < e; y++) for (let x = 0; x < e; x++) { quad(top(x, y), top(x, y + 1), top(x + 1, y + 1), top(x + 1, y)); quad(bot(x, y), bot(x + 1, y), bot(x + 1, y + 1), bot(x, y + 1)); }
  for (let i = 0; i < e; i++) {
    quad(top(i, 0), top(i + 1, 0), bot(i + 1, 0), bot(i, 0)); quad(top(i + 1, e), top(i, e), bot(i, e), bot(i + 1, e));
    quad(top(0, i + 1), top(0, i), bot(0, i), bot(0, i + 1)); quad(top(e, i), top(e, i + 1), bot(e, i + 1), bot(e, i));
  }
  return buf;
}
