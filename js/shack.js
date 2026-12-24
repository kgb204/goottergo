// The Clam Shack: a little beach hut with an otter behind the counter, and the hats it sells.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { Builder, V } from './flora.js?v=11';
import { mkRng, clamp, damp, angDiff } from './noise.js?v=11';
import { Otter, COATS } from './otter.js?v=11';
import * as W from './world.js?v=11';

// Collects simple coloured shapes and joins them into a single mesh
class Kit {
  constructor() { this.parts = []; }
  put(g, hex, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    if (g.index) g = g.toNonIndexed(); g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z); g.deleteAttribute('uv');
    const c = new T.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
    g.setAttribute('color', new T.BufferAttribute(a, 3)); this.parts.push(g); return this;
  }
  mesh(o = {}) { const m = new T.Mesh(T.mergeGeometries(this.parts), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: T.DoubleSide, ...o })); m.castShadow = m.receiveShadow = true; return m; }
}
const box = (w, h, d) => new T.BoxGeometry(w, h, d), rod = (r, l, n = 10, r2 = r) => new T.CylinderGeometry(r2, r, l, n), ball = (r, a = 14, b = 10) => new T.SphereGeometry(r, a, b);
const star = (r, k = 0.45, d = 0.03) => { const s = new T.Shape(); for (let i = 0; i <= 10; i++) { const a = i / 10 * 6.2832, q = i % 2 ? r * k : r; s[i ? 'lineTo' : 'moveTo'](Math.sin(a) * q, Math.cos(a) * q); } return new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: true, bevelSize: r * 0.06, bevelThickness: r * 0.06, bevelSegments: 1 }).translate(0, 0, -d / 2); };

// ─── Hats ────────────────────────────────────────────────────────────────────
// Built around the top of the skull, so (0,0,0) is where the hat rests and +z faces forward
const HATS = {
  flower() {
    const k = new Kit(), cols = [0xf28fa8, 0xffd35c, 0xf6f1e4, 0xe8624a, 0xb79be8];
    k.put(new T.TorusGeometry(0.076, 0.008, 6, 28), 0x4f7f3d, 0, -0.002, 0, Math.PI / 2);
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * 6.2832, x = Math.sin(a) * 0.080, z = Math.cos(a) * 0.080, c = cols[i % 5];
      for (let j = 0; j < 5; j++) { const b = j / 5 * 6.2832; k.put(ball(0.0125, 8, 6).scale(1, 0.45, 1), c, x + Math.sin(b) * 0.0135, 0.012, z + Math.cos(b) * 0.0135); }
      k.put(ball(0.0085, 8, 6), c === 0xffd35c ? 0xb5651d : 0xffc83d, x, 0.018, z);
    }
    return k.mesh();
  },
  straw() {
    const k = new Kit(), P = (r, y) => new T.Vector2(r, y);
    k.put(new T.LatheGeometry([P(0.172, -0.026), P(0.150, -0.012), P(0.110, -0.003), P(0.082, 0), P(0.080, 0.030), P(0.070, 0.058), P(0.045, 0.072), P(0, 0.076)], 36), 0xe3c06d);
    for (const r of [0.165, 0.146, 0.126, 0.106]) k.put(new T.TorusGeometry(r, 0.0022, 5, 40), 0xc49a45, 0, r > 0.16 ? -0.021 : r > 0.14 ? -0.009 : -0.003, 0, Math.PI / 2);
    k.put(new T.CylinderGeometry(0.0815, 0.0835, 0.020, 32, 1, true), 0xe8624a, 0, 0.012, 0);
    k.put(ball(0.014, 8, 6).scale(1.5, 0.8, 0.5), 0xe8624a, 0.084, 0.014, 0, 0, Math.PI / 2, 0);
    return k.mesh();
  },
  pirate() {
    const k = new Kit(), s = new T.Shape(); s.moveTo(-0.150, 0.006); s.quadraticCurveTo(-0.085, 0.030, -0.066, 0.078); s.quadraticCurveTo(0, 0.132, 0.066, 0.078); s.quadraticCurveTo(0.085, 0.030, 0.150, 0.006); s.quadraticCurveTo(0, -0.024, -0.150, 0.006);
    const flap = z => new T.ExtrudeGeometry(s, { depth: 0.006, bevelEnabled: false, curveSegments: 14 }).translate(0, 0, z);
    k.put(flap(0.034), 0x1d2024, 0, 0, 0, -0.16); k.put(flap(-0.044), 0x1d2024, 0, 0, 0, 0.16);
    k.put(ball(0.078, 20, 12).scale(1, 0.95, 0.75), 0x15181b, 0, 0.002, 0);
    const edge = []; for (let i = 0; i <= 20; i++) { const p = s.getPoint(i / 20 * 0.74); edge.push(new T.Vector3(p.x, p.y, 0.041)); } k.put(new T.TubeGeometry(new T.CatmullRomCurve3(edge), 30, 0.0036, 5), 0xf0c24b, 0, 0, 0, -0.16);
    const f = 0.052; k.put(ball(0.017, 12, 10).scale(1, 0.95, 0.45), 0xf4f0e2, 0, 0.056, f); k.put(box(0.018, 0.010, 0.010), 0xf4f0e2, 0, 0.040, f); for (const q of [-1, 1]) { k.put(ball(0.0046, 6, 6), 0x111111, q * 0.0066, 0.057, f + 0.0065); k.put(rod(0.0030, 0.052, 6), 0xf4f0e2, 0, 0.031, f, 0, 0, q * 1.15); }
    return k.mesh({ roughness: 0.85 });
  },
  crown() {
    const k = new Kit(), gold = 0xffc02e; k.put(new T.CylinderGeometry(0.080, 0.074, 0.026, 30, 1, true), gold, 0, 0.012, 0); for (const y of [0, 0.025]) k.put(new T.TorusGeometry(y ? 0.080 : 0.074, 0.0045, 6, 30), gold, 0, y, 0, Math.PI / 2);
    for (let i = 0; i < 8; i++) { const a = i / 8 * 6.2832; k.put(new T.ConeGeometry(0.019, 0.048, 4), gold, Math.sin(a) * 0.080, 0.047, Math.cos(a) * 0.080, 0, a, 0); k.put(ball(0.0072, 8, 6), i % 2 ? 0xe8624a : 0x5cc6d8, Math.sin(a) * 0.082, 0.074, Math.cos(a) * 0.082); k.put(ball(0.0062, 8, 6), i % 2 ? 0x5cc6d8 : 0xe8624a, Math.sin(a) * 0.079, 0.012, Math.cos(a) * 0.079); }
    return k.mesh({ roughness: 0.28, metalness: 0.45, emissive: 0x3a2300 });
  },
};
export function wearHat(otter, id) {
  if (otter.hatId === id) return; otter.hatId = id; if (otter.hat) { otter.hat.removeFromParent(); otter.hat.geometry.dispose(); otter.hat.material.dispose(); otter.hat = null; }
  if (!HATS[id]) return; const m = otter.hat = HATS[id](); m.position.set(0, 0.092, 0.010); m.rotation.x = id === 'straw' ? -0.26 : 0; if (id === 'straw') { m.scale.setScalar(0.88); m.position.z = -0.004; } otter.b.head.add(m);
}

// ─── The hut ─────────────────────────────────────────────────────────────────
function signTexture() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256; const g = c.getContext('2d'), rng = mkRng(5);
  g.fillStyle = '#2b8a94'; g.fillRect(0, 0, 1024, 256); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(${i % 2 ? '10,50,58' : '190,240,235'},${0.03 + rng() * 0.05})`; g.fillRect(0, rng() * 256, 1024, 1 + rng() * 4); }
  g.strokeStyle = '#ffe3a1'; g.lineWidth = 12; g.strokeRect(16, 16, 992, 224); g.fillStyle = '#fff6dc'; g.font = '700 128px Georgia, serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = 'rgba(0,30,36,.6)'; g.shadowOffsetY = 6; g.fillText('The Clam Shack', 512, 136);
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Shack {
  constructor(scene, props) {
    const h = W.places.home, x = h.x + 8.4, z = h.z + 6.6, yaw = -2.42, g = this.root = new T.Group(), rng = mkRng(77), R = (a, b) => a + rng() * (b - a);
    const sn = Math.sin(yaw), cs = Math.cos(yaw), at = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs]; let y = -1e9;
    for (const lx of [-1.6, 0, 1.6]) for (const lz of [-1.1, 0, 1]) y = Math.max(y, W.heightAt(...at(lx, lz)));
    g.position.set(x, y, z); g.rotation.y = yaw; scene.add(g); this.x = x; this.z = z; this.yaw = yaw; [this.fx, this.fz] = at(0, 1.75);
    const down = (lx, lz) => W.heightAt(...at(lx, lz)) - y;   // the sand under a point, seen from the hut

    const k = new Kit(), wood = [0xb98a55, 0xa97b49, 0xc4975f, 0x9c7040], pick = a => a[Math.floor(rng() * a.length)], bamboo = 0xd3b06a;
    // Floor, corner posts and walls of upright boards
    for (let i = 0; i < 13; i++) k.put(box(0.245, 0.07, 2.1), pick(wood), -1.5 + i * 0.25, 0.07, 0);
    for (const [px, pz, t] of [[-1.5, 0.98, 2.02], [1.5, 0.98, 2.02], [-1.5, -0.98, 2.02], [1.5, -0.98, 2.02]]) {
      const b = down(px, pz) - 0.35; k.put(rod(0.065, t - b, 12, 0.055), bamboo, px, (t + b) / 2, pz); for (let q = 0.3; q < t; q += 0.42) k.put(new T.TorusGeometry(0.062, 0.010, 5, 14), 0xb08c48, px, q, pz, Math.PI / 2);
    }
    for (let i = 0; i < 15; i++) k.put(box(0.19, 1.75 + R(-0.02, 0.02), 0.04), pick([0x7fc4c0, 0x8bcfc9, 0x74b8b6]), -1.4 + i * 0.2, 0.96, -0.98 + R(-0.006, 0.006));
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) k.put(box(0.04, 0.88, 0.205), pick([0x7fc4c0, 0x8bcfc9, 0x74b8b6]), s * 1.5, 0.52, -0.86 + i * 0.215);
    for (const s of [-1, 1]) k.put(box(0.09, 0.06, 1.95), 0xf6f1e4, s * 1.5, 0.98, 0);
    // Counter with a shell-studded front
    for (let i = 0; i < 14; i++) k.put(box(0.205, 0.50, 0.045), i % 2 ? 0xf6f1e4 : 0xf08a6c, -1.37 + i * 0.211, 0.35, 0.93);
    k.put(box(3.24, 0.065, 0.46), 0xd9a765, 0, 0.635, 0.90); k.put(box(3.28, 0.03, 0.04), 0x9c7040, 0, 0.60, 1.13);
    [[-1.05, 0xffd35c], [-0.35, 0xf6f1e4], [0.38, 0xffd35c], [1.08, 0xf6f1e4]].forEach(([sx, c], i) => k.put(star(0.085), c, sx, 0.36 + (i % 2) * 0.05, 0.965, 0, 0, R(-0.4, 0.4)));
    // Shelves of jars and bottles
    for (const sy of [0.98, 1.36]) { k.put(box(2.7, 0.04, 0.22), 0xd9a765, 0, sy, -0.85); for (let i = 0; i < 12; i++) { const q = -1.22 + i * 0.222, c = pick([0xf28fa8, 0xffb52e, 0x5cc6d8, 0x8fd694, 0xe8624a, 0xb79be8]), t = R(0.12, 0.19); if (i % 3 === 2) { k.put(ball(0.07, 12, 8).scale(1, 0.9, 1), c, q, sy + 0.08, -0.84); k.put(rod(0.045, 0.02), 0xc79a5a, q, sy + 0.15, -0.84); } else { k.put(rod(0.045, t), c, q, sy + 0.02 + t / 2, -0.84); k.put(rod(0.042, 0.05, 10, 0.016), c, q, sy + 0.045 + t, -0.84); k.put(rod(0.017, 0.03), 0xc79a5a, q, sy + 0.08 + t, -0.84); } } }
    // On the counter: smoothies with paper umbrellas, and a bowl of clams
    [[-1.15, 0xffa03c, 0xe8624a], [-0.90, 0xf28fa8, 0x5cc6d8]].forEach(([q, c, u]) => { k.put(rod(0.036, 0.15, 14, 0.055), c, q, 0.745, 0.95); k.put(new T.TorusGeometry(0.055, 0.006, 6, 18), 0xffffff, q, 0.82, 0.95, Math.PI / 2); k.put(rod(0.004, 0.19, 5), 0xf6f1e4, q + 0.02, 0.88, 0.95, 0, 0, -0.25); k.put(new T.ConeGeometry(0.075, 0.035, 9), u, q + 0.043, 0.975, 0.95, 0, 0, -0.25); });
    k.put(new T.LatheGeometry([[0, 0], [0.07, 0], [0.13, 0.06], [0.145, 0.10], [0.13, 0.10], [0.06, 0.02], [0, 0.02]].map(p => new T.Vector2(...p)), 22), 0x5cc6d8, 1.05, 0.668, 0.95);
    for (let i = 0; i < 9; i++) k.put(ball(0.042, 10, 6).scale(1, 0.45, 0.8), pick([0xd8b89a, 0xb98d6d, 0xf0dcc4]), 1.05 + Math.sin(i * 2.4) * 0.065, 0.755 + (i % 3) * 0.018, 0.95 + Math.cos(i * 2.4) * 0.065, R(-0.4, 0.4), i, 0);
    // Striped awning with a scalloped edge
    for (let i = 0; i < 14; i++) {
      const c = i % 2 ? 0xfff4dc : 0xe8624a, ax = -1.625 + i * 0.25; k.put(box(0.25, 0.018, 0.80), c, ax, 1.60, 1.36, 0.36);
      k.put(new T.CircleGeometry(0.125, 12, Math.PI, Math.PI), c, ax, 1.462, 1.735);
    }
    for (const s of [-1, 1]) k.put(rod(0.02, 0.80, 8), bamboo, s * 1.48, 1.36, 1.32, 0.98);
    // Barrel, beach ball and a pair of surfboards
    { const b = down(-2.0, 0.55); k.put(new T.LatheGeometry([[0, 0], [0.19, 0], [0.245, 0.16], [0.255, 0.28], [0.245, 0.40], [0.19, 0.56], [0, 0.56]].map(p => new T.Vector2(...p)), 18), 0x9a6a3c, -2.0, b - 0.03, 0.55); for (const [q, r] of [[0.10, 0.235], [0.44, 0.240]]) k.put(new T.CylinderGeometry(r, r, 0.045, 20, 1, true), 0x4a4640, -2.0, b + q, 0.55); for (let i = 0; i < 7; i++) k.put(ball(0.075, 12, 8), i % 3 ? 0xffa62e : 0x9fc93c, -2.0 + Math.sin(i * 2.1) * (i ? 0.115 : 0), b + (i ? 0.55 : 0.62), 0.55 + Math.cos(i * 2.1) * (i ? 0.115 : 0)); }
    for (const [sx, sz, c, c2, t] of [[1.80, 0.28, 0xffc23c, 0xe8624a, 0.17], [1.86, -0.32, 0x5cc6d8, 0xfff4dc, 0.24]]) { const b = down(sx + 0.2, sz), s = ball(1, 20, 16).scale(0.030, 0.86, 0.21); k.put(s, c, sx, b + 0.80, sz, 0, 0, t); k.put(ball(1, 16, 14).scale(0.0325, 0.82, 0.045), c2, sx, b + 0.80, sz, 0, 0, t); }
    { const bx = 2.1, bz = 1.35, r = 0.21, b = down(bx, bz) + r - 0.02, C = [0xe8624a, 0xfff4dc, 0x3f9fc0, 0xfff4dc, 0xffc23c, 0xfff4dc]; for (let i = 0; i < 6; i++) k.put(new T.SphereGeometry(r, 6, 14, i / 6 * 6.2832, 1.0472), C[i], bx, b, bz, 0.5, 0, 0.4); }
    // Bunting along the eaves
    for (let i = 0; i <= 14; i++) { const q = i / 14 * 2 - 1; const s = new T.Shape(); s.moveTo(-0.07, 0); s.lineTo(0.07, 0); s.lineTo(0, -0.15); k.put(new T.ShapeGeometry(s), [0xffc23c, 0x5cc6d8, 0xf28fa8, 0x8fd694][i % 4], q * 1.62, 1.93 - (1 - Math.pow(Math.sin(q * Math.PI * 1.5), 2)) * 0.07, 1.06); }
    g.add(k.mesh());

    // Thatched roof: overlapping rows of dry palm on two slopes
    const th = new Builder(), rx = 1.98, top = 2.86, eave = 1.93, dz = 1.52;
    for (const s of [-1, 1]) for (let r = 0; r < 9; r++) { const f = r / 8, yy = eave + (top - eave) * (f * 0.94 + 0.06), zz = s * dz * (1 - f * 0.94 - 0.03); for (let i = 0; i < 74; i++) { const px = -rx + (i + rng()) / 74 * rx * 2, l = R(0.36, 0.52), w = R(0.022, 0.046), c = R(0.55, 1.1) * (0.8 + f * 0.25), sl = (top - eave) / dz; th.strip([V(px, yy + 0.045, zz), V(px + R(-0.03, 0.03), yy + 0.055 - l * 0.45 * sl, zz + s * l * 0.45), V(px + R(-0.06, 0.06), yy - l * sl - R(0, 0.05), zz + s * l * 0.86)], () => V(w, R(-0.006, 0.006), 0), () => V(R(-0.2, 0.2), 0.85, s * 0.5).normalize(), 0, 1, 'v', () => c); } }
    for (let i = 0; i < 90; i++) { const px = -rx + i / 89 * rx * 2, c = R(0.6, 1.05); th.strip([V(px, top - 0.13, -0.26), V(px + R(-0.03, 0.03), top + 0.075, 0), V(px, top - 0.13, 0.26)], () => V(0.036, 0, 0), () => V(R(-0.2, 0.2), 1, 0).normalize(), 0, 1, 'v', () => c); }
    const thatch = new T.Mesh(th.geo(), new T.MeshStandardMaterial({ color: 0xe6a860, vertexColors: true, roughness: 0.95, side: T.DoubleSide })); thatch.castShadow = thatch.receiveShadow = true; g.add(thatch);
    const under = new Kit(), a = Math.atan2(top - eave, dz), l = Math.hypot(top - eave, dz) - 0.06; for (const s of [-1, 1]) under.put(box(rx * 2 - 0.08, 0.03, l), 0x7d5a30, 0, (top + eave) / 2 - 0.02, s * dz / 2, s * a); for (const s of [-1, 1]) { const t = new T.Shape(); t.moveTo(-0.98, 0); t.lineTo(0.98, 0); t.lineTo(0, 0.60); under.put(new T.ShapeGeometry(t), 0x74b8b6, s * 1.5, 1.94, 0, 0, Math.PI / 2); } g.add(under.mesh());

    // Sign over the counter
    const sign = new T.Mesh(box(1.9, 0.44, 0.05), [0, 1, 2, 3, 4, 5].map(i => new T.MeshStandardMaterial(i === 4 ? { map: signTexture(), roughness: 0.7 } : { color: 0x1f6f78, roughness: 0.8 }))); sign.position.set(0, 2.20, 1.62); sign.rotation.x = -0.10; sign.castShadow = true; g.add(sign);
    // Paper lanterns that glow at night
    this.lampMat = new T.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xff9c3a, emissiveIntensity: 0, roughness: 0.6 }); props.lanterns.push(this.lampMat);
    for (const q of [-1.62, 1.62]) { const m = new T.Mesh(ball(0.105).scale(1, 1.15, 1), this.lampMat); m.position.set(q, 1.55, 1.12); g.add(m); const [lx, lz] = at(q, 1.12); props.glow(lx, y + 1.55, lz, 1.9, [1, 0.55, 0.2]); }

    // Solid to the player: a row of posts under the counter and round the walls
    for (let i = -3; i <= 3; i++) { for (const q of [0.9, -0.9]) W.addPost(...at(i * 0.5, q), 0.27, y + 1.9); } for (const s of [-1, 1]) for (const q of [-0.45, 0, 0.45]) W.addPost(...at(s * 1.45, q), 0.27, y + 1.9); W.addPost(...at(-2.0, 0.55), 0.26, y + 0.5); W.addPost(...at(2.0, 0), 0.25, y + 1.2);

    // Sandy, the shopkeeper, stands on a crate
    this.keeper = new Otter(scene, { coat: COATS[2], size: 0.95 }); wearHat(this.keeper, 'straw'); const [kx, kz] = at(0.05, 0.28); this.kx = kx; this.kz = kz; this.ky = y + 0.36; this.kyaw = yaw; this.happy = 0;
    const crate = new Kit(); for (let i = 0; i < 4; i++) crate.put(box(0.17, 0.26, 0.6), pick(wood), -0.26 + i * 0.175, 0.23, 0.20); g.add(crate.mesh());
  }
  update(dt, p, cam, shells) {
    const d = Math.hypot(cam.x - this.x, cam.z - this.z), near = d < 90; this.root.visible = d < 420; this.keeper.root.visible = near; if (!near) return;
    const dp = Math.hypot(p.x - this.kx, p.z - this.kz), to = dp < 9 ? clamp(angDiff(Math.atan2(p.x - this.kx, p.z - this.kz), this.yaw), -0.7, 0.7) : 0; this.kyaw += (this.yaw + to - this.kyaw) * damp(3, dt); this.happy -= dt; this.hello = dp < 9 ? (this.hello ?? 0) + dt : 0; if ((this.ht = (this.ht ?? 0) - dt) < 0) { this.ht = 5; this.habit = ['clasp', 'hips', 'rest', 'groom'][Math.floor(Math.random() * 4)]; }
    this.keeper.root.position.set(this.kx, this.ky, this.kz); this.keeper.root.rotation.y = this.kyaw; this.keeper.lod(d, shells); this.keeper.root.visible = near; this.keeper.animate(dt, { speed: 0, sit: 1, dance: this.happy > 0, face: this.happy > 0 ? 'laugh' : dp < 9 ? 'happy' : 'calm', gest: dp < 9 ? this.hello < 4 ? 'wave' : this.habit : this.habit });
  }
}
