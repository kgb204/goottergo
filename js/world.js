// The archipelago: heightmap, biomes, landmark positions and ground queries.
// Units are metres; +x is east, +z is south, sea level is y = 0.
import { noise2, fbm2, ridge2, mkRng, clamp, lerp, smooth } from './noise.js?v=11';

export const SIZE = 1024;            // world is SIZE × SIZE metres, centred on the origin
export const N = SIZE + 1;           // one height sample per metre
const HALF = SIZE / 2;

const ISLANDS = [
  { x: 0, z: -40, r: 212, top: 13, hills: 1 },          // main island
  { x: 302, z: -236, r: 50, top: 12, hills: 0.35, rocky: 1 },  // lighthouse rock
  { x: 258, z: 214, r: 44, top: 3, hills: 0.25 },       // wreck cay
  { x: -300, z: -262, r: 40, top: 5, hills: 0.4, rocky: 1 },   // sea-stack islet
  { x: -60, z: 330, r: 30, top: 2.4, hills: 0.2 },      // far sandbar
];
const RIVER = [[236, 6], [186, -22], [140, -8], [96, -34], [52, -62]];
const POND = { x: 38, z: -72, r: 25 };
const COVE = { x: 6, z: 176, r: 40 };
const PEAK = { x: -62, z: -128, r: 74, h: 50 };
const KELP = { x: -286, z: 78, r: 78 };
export const MEADOW = { x: -92, z: 34, r: 66 };

const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };
const smin = (a, b, k) => -smax(-a, -b, k);

function segDist(px, pz, pts) {
  let best = 1e9, bt = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
    const dx = bx - ax, dz = bz - az;
    const t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz), 0, 1);
    const d = Math.hypot(px - ax - dx * t, pz - az - dz * t);
    if (d < best) { best = d; bt = (i + t) / (pts.length - 1); }
  }
  return [best, bt];
}

function genHeight(x, z) {
  const wx = x + 44 * noise2(x * 0.0058 + 3.1, z * 0.0058) + 9 * noise2(x * 0.021, z * 0.021 + 8.2);
  const wz = z + 44 * noise2(x * 0.0058 - 7.7, z * 0.0058 + 4) + 9 * noise2(x * 0.021 + 5.5, z * 0.021);
  const rough = fbm2(x * 0.018, z * 0.018, 5);
  const cliff = smooth(0.02, 0.42, noise2(x * 0.0085 + 40, z * 0.0085) + smooth(-20, -170, z) * 0.32);
  let h = -36;
  for (const I of ISLANDS) {
    const s = I.r - Math.hypot(wx - I.x, wz - I.z);
    if (s < -190) continue;
    let y;
    if (s < 0) {
      y = s * 0.075 - 30 * smooth(12, 150, -s);
    } else {
      y = s * 0.07 + I.top * smooth(10, I.r * 0.8, s) + rough * 7 * I.hills * smooth(14, 70, s);
      const c = I.rocky ? Math.max(cliff, 0.75) : cliff;
      y += c * (I.rocky ? 6.5 : 9) * smooth(0, 9, s + rough * 9);
    }
    h = smax(h, y, 5);
  }
  // Seabed relief and the kelp shelf
  if (h < -2) h += rough * 3.2 * smooth(-2, -12, h);
  const kd = Math.hypot(wx - KELP.x, wz - KELP.z);
  h = lerp(h, Math.max(h, -8.5 + rough * 3), smooth(KELP.r * 1.25, KELP.r * 0.7, kd));
  // The peak
  const pd = Math.hypot(wx - PEAK.x, wz - PEAK.z) / PEAK.r;
  if (pd < 1.35) {
    const m = smooth(1.35, 0, pd);
    h += PEAK.h * Math.pow(m, 1.7) * (0.55 + 0.62 * ridge2(x * 0.014 + 3, z * 0.014, 5)) + rough * 6 * m;
  }
  // Water carved into the land: cove, river, pond
  const cd = Math.hypot(wx - COVE.x, wz - COVE.z) / COVE.r;
  h = smin(h, -3.6 + 4.2 * cd * cd + rough * 0.6, 1.6);
  const [rd, rt] = segDist(wx, wz, RIVER);
  const rw = lerp(9, 4.5, rt);
  const bank = Math.max(0, rd - rw);
  h = smin(h, -2.5 + rd * 0.09 + bank * 0.24 + bank * bank * 0.016 + rough * 0.8, 1.4);
  const pp = Math.max(0, Math.hypot(wx - POND.x, wz - POND.z) - POND.r * 0.45);
  h = smin(h, -3.4 + pp * 0.24 + pp * pp * 0.007 + rough * 0.7, 1.4);
  // Small-scale lumps on dry land only, so beaches stay clean
  if (h > 1.5) h += noise2(x * 0.11, z * 0.11) * 0.35 * smooth(1.5, 5, h);
  return h;
}

export const height = new Float32Array(N * N);
export const normals = new Uint8Array(N * N * 4);   // xyz normal, w = concavity shade
export const BIO = 512;
export const biome = new Uint8Array(BIO * BIO * 4); // forest, grass, seagrass, sand/open

export async function generate(progress) {
  for (let j = 0; j < N; j++) {
    const z = j - HALF;
    for (let i = 0; i < N; i++) height[j * N + i] = genHeight(i - HALF, z);
    if (j % 96 === 0) await progress(j / N * 0.8);
  }
  const at = (i, j) => height[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const dx = (at(i + 1, j) - at(i - 1, j)) * 0.5, dz = (at(i, j + 1) - at(i, j - 1)) * 0.5;
    const l = 1 / Math.hypot(dx, 1, dz), k = (j * N + i) * 4;
    normals[k] = (-dx * l * 0.5 + 0.5) * 255; normals[k + 1] = l * 255; normals[k + 2] = (-dz * l * 0.5 + 0.5) * 255;
    const avg = (at(i + 5, j) + at(i - 5, j) + at(i, j + 5) + at(i, j - 5)) * 0.25;
    normals[k + 3] = clamp(0.8 - (avg - at(i, j)) * 0.22, 0.25, 1) * 255;
  }
  await progress(0.9);
  for (let j = 0; j < BIO; j++) for (let i = 0; i < BIO; i++) {
    const x = (i + 0.5) * SIZE / BIO - HALF, z = (j + 0.5) * SIZE / BIO - HALF;
    const h = heightAt(x, z), up = normalUp(x, z);
    const md = Math.hypot(x - MEADOW.x, z - MEADOW.z) / MEADOW.r;
    const n = fbm2(x * 0.016 + 50, z * 0.016, 4);
    let forest = smooth(-0.16, 0.16, n + 0.12) * smooth(2.8, 6, h) * smooth(40, 27, h) * smooth(0.72, 0.86, up) * smooth(0.65, 1.1, md);
    forest *= smooth(20, 34, Math.hypot(x - COVE.x, z - 122));
    const grass = smooth(1.7, 3.1, h + n) * smooth(0.7, 0.85, up) * smooth(52, 36, h) * (1 - forest * 0.72);
    const sea = smooth(-0.9, -2, h) * smooth(-9.5, -6, h) * smooth(0.02, 0.24, fbm2(x * 0.03 - 9, z * 0.03, 3)) * smooth(0.85, 0.95, up);
    const k = (j * BIO + i) * 4;
    biome[k] = forest * 255; biome[k + 1] = grass * 255; biome[k + 2] = sea * 255; biome[k + 3] = 255;
  }
}

// Height of the drawn triangle under (x, z) — must match the split used in terrain.js
export function heightAt(x, z) {
  const u = clamp(x + HALF, 0, SIZE - 0.001), v = clamp(z + HALF, 0, SIZE - 0.001);
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * N + i;
  const b = height[k + 1], c = height[k + N];
  if (fx + fz < 1) { const a = height[k]; return a + fx * (b - a) + fz * (c - a); }
  const d = height[k + N + 1];
  return d + (1 - fx) * (c - d) + (1 - fz) * (b - d);
}
const nk = (x, z) => (clamp(Math.round(z + HALF), 0, N - 1) * N + clamp(Math.round(x + HALF), 0, N - 1)) * 4;
export const normalUp = (x, z) => normals[nk(x, z) + 1] / 255;
export function biomeAt(x, z, ch) {
  const i = clamp(Math.floor((x + HALF) * BIO / SIZE), 0, BIO - 1), j = clamp(Math.floor((z + HALF) * BIO / SIZE), 0, BIO - 1);
  return biome[(j * BIO + i) * 4 + ch] / 255;
}

// ─── Solid things standing on the terrain ────────────────────────────────────
// Rocks carry a small height grid of their real mesh, so otters stand exactly on
// them. Boxes are flat-topped decks. Trees and posts are plain cylinders.
const CELL = 16, GRID = SIZE / CELL;
const cells = Array.from({ length: GRID * GRID }, () => []);
function register(s, r) {
  const i0 = clamp(Math.floor((s.x - r + HALF) / CELL), 0, GRID - 1), i1 = clamp(Math.floor((s.x + r + HALF) / CELL), 0, GRID - 1);
  const j0 = clamp(Math.floor((s.z - r + HALF) / CELL), 0, GRID - 1), j1 = clamp(Math.floor((s.z + r + HALF) / CELL), 0, GRID - 1);
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) cells[j * GRID + i].push(s);
}
const cellAt = (x, z) => cells[clamp(Math.floor((z + HALF) / CELL), 0, GRID - 1) * GRID + clamp(Math.floor((x + HALF) / CELL), 0, GRID - 1)];

export function addPost(x, z, r, top) { register({ kind: 0, x, z, r, top }, r + 0.5); }
export function addRock(x, y, z, rot, scale, field) { register({ kind: 1, x, y, z, c: Math.cos(rot), s: Math.sin(rot), scale, field }, field.r * scale); }
// A deck that slopes linearly along its local z: top = y + slope * lz
export function addDeck(x, y, z, rot, hx, hz, thick, slope = 0) { register({ kind: 2, x, y, z, c: Math.cos(rot), s: Math.sin(rot), hx, hz, thick, slope }, Math.hypot(hx, hz)); }

// Highest surface that something whose feet are at `y` could stand on or bump into
export function surfaceAt(x, z, y = 1e9, reach = 0.45) {
  let h = heightAt(x, z);
  for (const s of cellAt(x, z)) {
    if (s.kind === 0) continue;
    const dx = x - s.x, dz = z - s.z;
    const lx = dx * s.c - dz * s.s, lz = dx * s.s + dz * s.c;
    if (s.kind === 1) {
      const f = s.field, u = (lx / s.scale / f.r * 0.5 + 0.5) * (f.n - 1), v = (lz / s.scale / f.r * 0.5 + 0.5) * (f.n - 1);
      if (u < 0 || v < 0 || u >= f.n - 1 || v >= f.n - 1) continue;
      const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j, k = j * f.n + i;
      const t = lerp(lerp(f.h[k], f.h[k + 1], fx), lerp(f.h[k + f.n], f.h[k + f.n + 1], fx), fz);
      if (t > -50) h = Math.max(h, s.y + t * s.scale);
    } else if (Math.abs(lx) < s.hx && Math.abs(lz) < s.hz) {
      const top = s.y + s.slope * lz;
      if (y + reach >= top || y + 0.4 > top - s.thick) h = Math.max(h, top);
    }
  }
  return h;
}

// Push a circle out of trees and posts
export function pushOut(p, r) {
  for (const s of cellAt(p.x, p.z)) {
    if (s.kind !== 0 || p.y > s.top) continue;
    const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), m = s.r + r;
    if (d < m && d > 1e-4) { p.x = s.x + dx / d * m; p.z = s.z + dz / d * m; }
  }
}

// ─── Landmarks ───────────────────────────────────────────────────────────────
// Walk from a point until the ground reaches the wanted height, so places stay
// on the shoreline even if the island shape is tweaked.
function walkTo(x, z, dx, dz, h) {
  for (let i = 0; i < 400; i++) { if (heightAt(x, z) <= h) break; x += dx * 0.5; z += dz * 0.5; }
  return { x, z, y: heightAt(x, z) };
}
export const places = {};
export function findPlaces() {
  places.home = walkTo(-14, 96, 0.12, 0.99, 2.3);
  let low = 1e9;
  for (let z = POND.z - 40; z < POND.z + 40; z += 2) for (let x = POND.x - 40; x < POND.x + 40; x += 2) {
    let y = 0; for (let k = 0; k < 8; k++) y += heightAt(x + Math.cos(k * 0.785) * 7, z + Math.sin(k * 0.785) * 7);   // the middle of the pond
    if (y < low) { low = y; places.pond = { x, z }; }
  }
  places.kelp = { x: KELP.x, z: KELP.z, r: KELP.r };
  let best = { y: -1e9 };
  for (let z = -275; z < -200; z += 2) for (let x = 262; x < 342; x += 2) { const y = heightAt(x, z) + normalUp(x, z) * 6; if (y > best.y && normalUp(x, z) > 0.93) best = { x, z, y }; }
  places.lighthouse = { x: best.x, z: best.z, y: heightAt(best.x, best.z) };
  places.wreck = walkTo(258, 214, -0.8, 0.6, 0.15);
  places.pier = walkTo(26, 100, 0.3, 0.95, 1.1);
  best = { y: -1e9 };
  for (let z = -210; z < -60; z += 2) for (let x = -140; x < 10; x += 2) { const y = heightAt(x, z); if (y > best.y) best = { x, z, y }; }
  places.peak = best;
  places.stacks = { x: -300, z: -262, y: heightAt(-300, -262) };
  places.meadow = { x: MEADOW.x, z: MEADOW.z };
  places.sandbar = { x: -60, z: 330 };
}

export function randomSpots(seed, count, test, tries = 60) {
  const rng = mkRng(seed), out = [];
  for (let n = 0; n < count * tries && out.length < count; n++) {
    const x = (rng() - 0.5) * (SIZE - 90), z = (rng() - 0.5) * (SIZE - 90);
    if (test(x, z, heightAt(x, z), rng)) out.push({ x, z });
  }
  return out;
}
