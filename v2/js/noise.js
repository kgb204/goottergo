// Seeded randomness and gradient noise used to generate the world.

export function mkRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PERM = new Uint8Array(512);
const GX = new Float32Array(256), GY = new Float32Array(256);
{
  const rng = mkRng(77003);
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
  for (let i = 0; i < 256; i++) {
    const a = rng() * Math.PI * 2;
    GX[i] = Math.cos(a); GY[i] = Math.sin(a);
  }
}

// 2D gradient noise, roughly -1..1
export function noise2(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const X = xi & 255, Y = yi & 255;
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10);
  const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const a = PERM[PERM[X] + Y], b = PERM[PERM[X + 1] + Y];
  const c = PERM[PERM[X] + Y + 1], d = PERM[PERM[X + 1] + Y + 1];
  const n00 = GX[a] * xf + GY[a] * yf;
  const n10 = GX[b] * (xf - 1) + GY[b] * yf;
  const n01 = GX[c] * xf + GY[c] * (yf - 1);
  const n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
  const x1 = n00 + u * (n10 - n00), x2 = n01 + u * (n11 - n01);
  return (x1 + v * (x2 - x1)) * 1.5;
}

export function fbm2(x, y, oct = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += a * noise2(x, y);
    x = x * 2.03 + 17.1; y = y * 2.03 - 9.7; a *= 0.5;
  }
  return s;
}

export function ridge2(x, y, oct = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < oct; i++) {
    const n = 1 - Math.abs(noise2(x, y));
    s += a * n * n;
    x = x * 2.05 + 31.7; y = y * 2.05 + 11.3; a *= 0.5;
  }
  return s;
}

// Cheap 3D-ish noise for sculpting rocks
export function noise3(x, y, z) {
  return (noise2(x + z * 0.71, y - z * 0.43) + noise2(y + 19.3 + x * 0.37, z + 7.7) + noise2(z - 41.2, x + 3.3 + y * 0.29)) / 2;
}

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
// Frame-rate independent smoothing factor
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
