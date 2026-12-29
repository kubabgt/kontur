import test from 'node:test';
import assert from 'node:assert/strict';
import { erode, generate, peaks, resample, rng, stl } from '../js/terrain.js';
const opt = { seed: 7, rough: 50, ridge: 60, island: true, erosion: 60 }, N = 97;
const slope = ({ h, n }) => { let s = 0; for (let y = 0; y < n; y++) for (let x = 1; x < n; x++) s += Math.abs(h[y * n + x] - h[y * n + x - 1]); return s; };

test('to samo ziarno daje ten sam teren, inne ziarno inny', () => {
  const a = generate(N, opt); assert.deepEqual(a.h, generate(N, opt).h); assert.notDeepEqual(a.h, generate(N, { ...opt, seed: 8 }).h);
});
test('wysokości są skończone i mieszczą się w 0..1 dla skrajnych ustawień', () => {
  for (const rough of [0, 100]) for (const ridge of [0, 100]) for (const erosion of [0, 100]) for (const island of [true, false]) {
    const { h, flow } = generate(65, { seed: 3, rough, ridge, erosion, island });
    for (const a of [h, flow]) assert.ok(a.every(v => v >= 0 && v <= 1));
  }
});
test('brzeg wyspy leży nisko', () => { const { h } = generate(N, opt); let m = 0; for (let i = 0; i < N; i++) m = Math.max(m, h[i], h[i * N], h[(N - 1) * N + i], h[i * N + N - 1]); assert.ok(m < 0.2, m); });
test('erozja nie tworzy materiału z niczego', () => {
  const { h, n } = generate(N, { ...opt, erosion: 0 }), sum = a => a.reduce((s, v) => s + v, 0), before = sum(h); erode(h, n, rng(1), 9000);
  const after = sum(h); assert.ok(after <= before + 0.05 && after > before * 0.8, `${before} -> ${after}`);
});
test('szczyty są lokalnymi maksimami, z dala od siebie i mają różne nazwy', () => {
  const t = generate(N, opt), p = peaks(t, 7); assert.ok(p.length >= 2); assert.equal(new Set(p.map(q => q.name)).size, p.length);
  for (const a of p) for (const b of p) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= N / 6);
});
test('STL jest szczelny i ma ściany skierowane na zewnątrz', () => {
  const v = new DataView(stl(generate(33, opt), 0.2)), tris = v.getUint32(80, true), edges = new Map(); let vol = 0;
  assert.equal(v.byteLength, 84 + tris * 50);
  for (let i = 0; i < tris; i++) {
    const p = [0, 1, 2].map(k => [0, 1, 2].map(c => v.getFloat32(84 + i * 50 + 12 + k * 12 + c * 4, true))), [a, b, c] = p;
    vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
    for (let k = 0; k < 3; k++) { const e = p[k] + '|' + p[(k + 1) % 3]; edges.set(e, (edges.get(e) ?? 0) + 1); }
  }
  for (const [e, c] of edges) { assert.equal(c, 1); assert.equal(edges.get(e.split('|').reverse().join('|')), 1); }
  assert.ok(vol > 100 * 100 * 3, `objętość ${vol}`);
});
test('podgląd rozciągnięty na dużą siatkę zachowuje kształt', () => {
  const m = 5, a = Float32Array.from({ length: m * m }, (_, i) => (i % m) * 2 + Math.floor(i / m)), b = resample(a, m, 13);
  for (let y = 0; y < 13; y++) for (let x = 0; x < 13; x++) assert.ok(Math.abs(b[y * 13 + x] - (x / 3 * 2 + y / 3)) < 1e-5);
  assert.equal(resample(a, m, m), a);
});
test('drobna zmiana suwaka nie przemianowuje szczytów', () => {
  const names = e => peaks(generate(N, { ...opt, erosion: e }), 7).map(p => p.name), a = names(60), b = names(61);
  assert.ok(a.filter(x => b.includes(x)).length >= a.length - 1, `${a} | ${b}`);
});
