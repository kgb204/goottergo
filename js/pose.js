// Hands, faces and gestures: the parts of an otter that show what it is feeling.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { sculpt } from './sculpt.js?v=11';
import { smooth, clamp } from './noise.js?v=11';

// ─── Paws ────────────────────────────────────────────────────────────────────
// Sculpted much finer than the body, so that every finger is there. Built in the bind pose (palm
// down, fingers forward) with a second shape in which the fingers are curled.
const KNUCKLE = 0.192, CURL = 1.35 / 0.040;
export function handGeometry(s) {
  const m = v => [v[0] * s, v[1], v[2]], p = [
    { a: m([0.1075, 0.052, 0.146]), b: m([0.109, 0.026, 0.162]), r1: 0.0205, r2: 0.0165, k: 0.014 },
    { a: m([0.110, 0.0195, 0.176]), e: [0.0270, 0.0125, 0.0240], k: 0.012 }, { a: m([0.110, 0.0125, 0.183]), e: [0.0170, 0.0060, 0.0120], k: 0.006 }];
  for (let i = 0; i < 5; i++) {   // five toes, the middle one longest, each ending in a round pad
    const q = (i - 2) / 2, a = Math.abs(q), k1 = m([0.110 + q * 0.0190, 0.0150, 0.191 - a * 0.0075]), k2 = m([0.110 + q * 0.0265, 0.0145, 0.212 - a * 0.0115]), tip = m([0.110 + q * 0.0320, 0.0095, 0.229 - a * 0.0150]);
    p.push({ a: k1, b: k2, r1: 0.0084, r2: 0.0070, k: 0.0045 }, { a: k2, b: tip, r1: 0.0070, r2: 0.0062, k: 0.0025 }, { a: m([0.110 + q * 0.0315, 0.0070, 0.2275 - a * 0.0150]), e: [0.0066, 0.0050, 0.0070], k: 0.002 });
  }
  const g = sculpt(p, 0.0036), P = g.attributes.position, N = g.attributes.normal, n = P.count, cp = new Float32Array(n * 3), cn = new Float32Array(n * 3), fur = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), l = z - KNUCKLE, a = Math.max(0, l) * CURL, sa = Math.sin(a), ca = Math.cos(a), y0 = 0.0145;
    cp.set(l > 0 ? [x, y0 - (1 - ca) / CURL + (y - y0) * ca, KNUCKLE + sa / CURL + (y - y0) * sa] : [x, y, z], i * 3);
    cn.set([N.getX(i), N.getY(i) * ca - N.getZ(i) * sa, N.getY(i) * sa + N.getZ(i) * ca], i * 3);
    fur.set([0, 0, smooth(0.066, 0.046, y), 1], i * 4);
  }
  g.setAttribute('aFur', new T.BufferAttribute(fur, 4)); g.morphAttributes.position = [new T.BufferAttribute(cp, 3)]; g.morphAttributes.normal = [new T.BufferAttribute(cn, 3)];
  g.computeBoundingSphere(); g.boundingSphere.radius *= 1.5; return g;
}

// ─── Mouth ───────────────────────────────────────────────────────────────────
// A thin dark line that follows the muzzle, with a smiling shape and a frowning one
export function mouthGeometry(skin) {
  const mesh = new T.Mesh(skin, new T.MeshBasicMaterial({ side: T.DoubleSide })), ray = new T.Raycaster(), o = new T.Vector3(), d = new T.Vector3(0, 0, -1), n = 14, idx = [];
  const line = bend => {
    const pts = [], out = []; for (let i = 0; i <= n; i++) {
      const q = i / n * 2 - 1, a = Math.abs(q), x = q * 0.0400, y = 0.3380 - 0.0035 * Math.exp(-q * q * 40) + bend * (a * a * 0.0125 - 0.0030); o.set(x, y, 0.7); ray.set(o, d);
      const h = ray.intersectObject(mesh)[0]; pts.push(new T.Vector3(x, y, (h ? h.point.z : pts.at(-1)?.z ?? 0.5) + 0.0046));
    }
    for (let k = 0; k < 6; k++) for (let i = 1; i < n; i++) pts[i].z = (pts[i - 1].z + pts[i].z * 2 + pts[i + 1].z) / 4;
    pts.forEach((p, i) => { const r = 0.0021 * (1 - 0.55 * Math.abs(i / n * 2 - 1) ** 3); for (let k = 0; k < 5; k++) { const a = k / 5 * 6.2832; out.push(p.x, p.y + Math.sin(a) * r, p.z + Math.cos(a) * r); } }); return new T.Float32BufferAttribute(out, 3);
  };
  const g = new T.BufferGeometry(); g.setAttribute('position', line(0)); g.morphAttributes.position = [line(1), line(-1)];
  for (let i = 0; i < n; i++) for (let k = 0; k < 5; k++) { const a = i * 5 + k, b = i * 5 + (k + 1) % 5; idx.push(a, b, a + 5, b, b + 5, a + 5); } g.setIndex(idx); g.computeVertexNormals(); return g;
}

// ─── Faces ───────────────────────────────────────────────────────────────────
// lid: how far the upper lid is down. low: how far the lower lid is up. slant: worried (+) or cross (−). wide: eye size
export const FACES = {
  calm: { lid: 0.10, low: 0, slant: 0.05, smile: 0.35, wide: 1 }, happy: { lid: 0.10, low: 0.50, slant: 0.10, smile: 1, wide: 1 }, laugh: { lid: 0.42, low: 0.62, slant: 0.12, smile: 1.25, wide: 1 },
  sad: { lid: 0.34, low: 0, slant: 0.55, smile: -1, wide: 1 }, hungry: { lid: 0.16, low: 0, slant: 0.45, smile: -0.45, wide: 1.06 }, scared: { lid: -0.1, low: 0, slant: 0.50, smile: -0.9, wide: 1.17 },
  brave: { lid: 0.32, low: 0.10, slant: -0.42, smile: 0.25, wide: 1 }, cross: { lid: 0.40, low: 0.08, slant: -0.50, smile: -0.8, wide: 1 }, sleepy: { lid: 0.60, low: 0.05, slant: 0.15, smile: 0.1, wide: 1 }, asleep: { lid: 1, low: 0.12, slant: 0.10, smile: 0.4, wide: 1 }, cheeky: { lid: 0.18, low: 0.35, slant: -0.15, smile: 1.1, wide: 1 },
};

// ─── Gestures ────────────────────────────────────────────────────────────────
// Where each hand goes, as [sideways, forward, up] from the middle of the chest, then which way the
// fingers point, which way the palm faces, and how curled the fingers are. The right hand mirrors the
// left unless it is given separately. head: extra [nod, turn, tilt]; back: lean; hop: bounce.
const DOWN = [-0.68, 0.22, -0.68], IN = [0, -1, 0.1], UP = [0, 0.15, 1], s = Math.sin;
const rest = [[0.062, 0.146, -0.046], DOWN, IN, 0.40], chin = (j = 0) => [[0.022 + j, 0.158, 0.085], [-0.25, 0.1, 1], IN, 0.75], side = [[0.112, 0.115, -0.105], [0, 0.25, -1], [-0.5, -0.8, 0], 0.35], hip = [[0.140, 0.060, -0.098], [-0.5, 0.75, -0.35], [-1, -0.2, 0], 0.55];
export const GESTURES = {
  rest: t => ({ L: rest, head: [0, s(t * 0.43) * 0.16, s(t * 0.31) * 0.05] }),
  clasp: t => ({ L: [[0.046, 0.154, -0.016 + 0.004 * s(t * 2)], [-0.95, 0.15, 0.10], IN, 0.70], head: [0.04, s(t * 0.4) * 0.14, 0.09 * s(t * 0.7)] }),
  belly: t => ({ L: [[0.062 + 0.018 * s(t * 3.4), 0.152, -0.085 + 0.016 * Math.cos(t * 3.4)], DOWN, IN, 0.25], R: [[0.062 - 0.018 * s(t * 3.4), 0.152, -0.085 - 0.016 * Math.cos(t * 3.4)], DOWN, IN, 0.25], head: [0.26, 0, 0.12 * s(t * 0.8)] }),
  hips: t => ({ L: hip, head: [-0.10, s(t * 0.6) * 0.26, 0], back: -0.05 }),
  groom: t => ({ L: [[0.046, 0.150, 0.118 + 0.026 * s(t * 7)], [-0.35, -0.1, 1], [-0.5, -0.8, 0], 0.45], R: [[0.046, 0.150, 0.118 - 0.026 * s(t * 7)], [-0.35, -0.1, 1], [-0.5, -0.8, 0], 0.45], head: [0.34, 0.10 * s(t * 3.5), 0.16 * s(t * 3.5)], back: 0.10 }),
  wave: t => ({ L: [[0.186 + 0.026 * s(t * 9), 0.095, 0.125], [0.15 + 0.5 * s(t * 9), 0, 1], [0, 1, 0], 0.02], R: rest, head: [-0.04, 0, 0.13] }),
  scout: t => ({ L: [[0.060, 0.150, 0.205], [-1, 0.25, 0.1], [0, 0.15, -1], 0.10], R: hip, head: [-0.06, s(t * 0.8) * 0.55, 0], back: -0.06 }),
  salute: () => ({ L: [[0.092, 0.110, 0.205], [-0.75, 0.2, 0.55], [0, 0.6, -0.8], 0.04], R: side, head: [-0.08, 0, 0], back: -0.08 }),
  clap: t => { const q = Math.max(0, s(t * 11)); return { L: [[0.013 + 0.045 * q, 0.176, 0.040], [-0.05, 0.75, 0.65], [-1, 0, 0], 0.08], head: [0, 0.12 * s(t * 2.7), 0.10 * s(t * 5.5)], hop: 0.35 }; },
  cheer: t => ({ L: [[0.165, 0.080, 0.130 + 0.016 * s(t * 9)], [0.35, 0.1, 1], [-0.2, 1, 0], 0.05], head: [-0.16, 0, 0.12 * s(t * 4.5)], hop: 1 }),
  laugh: t => ({ L: [[0.058, 0.154, -0.084 + 0.006 * s(t * 15)], DOWN, IN, 0.3], R: [[0.070, 0.150, -0.050 + 0.006 * s(t * 15)], DOWN, IN, 0.3], head: [-0.20 + 0.06 * s(t * 15), 0, 0.10 * s(t * 2)], back: -0.08 + 0.025 * s(t * 15) }),
  stretch: t => ({ L: [[0.160, 0.050, 0.150], [0.45, 0, 1], [0, 1, 0], 0.05], head: [-0.34, 0, 0.06 * s(t * 2)], back: -0.14 }),
  think: t => ({ L: [[0.018, 0.158, 0.088 + 0.007 * s(t * 3)], [-0.5, 0.05, 0.9], IN, 0.8], R: [[0.004, 0.158, -0.050], [-1, 0.15, 0.05], IN, 0.4], head: [-0.05, 0.16, 0.13] }),
  droop: t => ({ L: side, head: [0.42, 0.10 * s(t * 0.5), 0.07], back: 0.18 }),
  shiver: t => ({ L: chin(0.0022 * s(t * 47)), head: [0.12 + 0.012 * s(t * 41), 0.38 * s(t * 0.9), 0.016 * s(t * 53)], back: 0.12 }),
  shy: t => ({ L: chin(), head: [0.24, 0.30 + 0.10 * s(t * 0.6), 0.14] }),
  nod: t => { const q = (t * 0.22) % 1, n = q < 0.8 ? q / 0.8 : 1 - (q - 0.8) / 0.05 * 1; return { L: [[0.030, 0.160, -0.070], DOWN, IN, 0.45], head: [0.10 + 0.50 * clamp(n, 0, 1) ** 2, 0, 0.12 * s(t * 0.3)], back: 0.10 }; },
  eat: t => ({ L: [[0.017, 0.166, 0.082 + 0.012 * s(t * 9)], [-0.3, 0.1, 1], IN, 0.9], head: [0.30 + 0.05 * s(t * 9), 0, 0] }),
  dance: t => { const q = s(t * 7.5); return { L: [[0.150, 0.120, 0.060 + 0.070 * q], [0.2, 0.2, 1], [-0.3, 1, 0], 0.15], R: [[0.150, 0.120, 0.060 - 0.070 * q], [0.2, 0.2, 1], [-0.3, 1, 0], 0.15], head: [0, 0, 0] }; },
  pillow: () => ({ L: [[0.050, 0.112, 0.150], [-0.35, 0, 1], [0, 1, 0], 0.15], head: [0, 0, 0] }),   // asleep on folded paws
};
const flat = (h, sd, out, o) => { let i = o; for (const k of [0, 1, 2]) { out[i] = h[k][0] * sd; out[i + 1] = -h[k][1]; out[i + 2] = h[k][2]; i += 3; } out[i] = h[3]; };
// One flat list of numbers, so that any gesture can melt into any other: 10 for each hand, head, back, hop
export function gesture(name, t, out) { const g = (GESTURES[name] ?? GESTURES.rest)(t); flat(g.L, 1, out, 0); flat(g.R ?? g.L, -1, out, 10); out[20] = g.head[0]; out[21] = g.head[1]; out[22] = g.head[2]; out[23] = g.back ?? 0; out[24] = g.hop ?? 0; return out; }

// ─── Contact shadows ─────────────────────────────────────────────────────────
// The sun's shadow map is too coarse for something as thin as a paw, so each paw darkens the ground just
// under it. Lifting the paw shrinks the spot.
let spot = null;
export function contactSpots() {
  spot ??= [new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new T.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    vertexShader: 'varying vec2 vP; void main(){ vP=position.xz; gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 vP; void main(){ float k=max(0.,1.-length(vP)); gl_FragColor=vec4(0.,0.,0.,.86*smoothstep(0.,.75,k)); }',
  })];
  const m = new T.InstancedMesh(spot[0], spot[1], 5); m.frustumCulled = false; m.renderOrder = 1; return m;
}

// ─── Two-bone reach ──────────────────────────────────────────────────────────
// Turns an upper and lower limb so that the paw lands on a point, facing the way it is told to
const _a = new T.Vector3(), _d = new T.Vector3(), _p = new T.Vector3(), _e = new T.Vector3(), _u = new T.Vector3(), _w = new T.Vector3(), _qa = new T.Quaternion(), _qb = new T.Quaternion(), _qc = new T.Quaternion(), _ql = new T.Quaternion();
export function reach(up, low, paw, S, bindA, bindB, target, pole, Q, w) {
  const L1 = bindA.length(), L2 = bindB.length(); _d.copy(target).sub(S); const D = clamp(_d.length(), 0.045, (L1 + L2) * 0.985); _d.normalize();
  const a = (L1 * L1 - L2 * L2 + D * D) / (2 * D), h = Math.sqrt(Math.max(0, L1 * L1 - a * a)); _p.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  _e.copy(_d).multiplyScalar(a).addScaledVector(_p, h);                                  // elbow
  _qa.setFromUnitVectors(_u.copy(bindA).normalize(), _w.copy(_e).normalize());
  _a.copy(_d).multiplyScalar(D).sub(_e).normalize(); _qb.setFromUnitVectors(_u.copy(bindB).applyQuaternion(_qa).normalize(), _a).multiply(_qa);
  // Share the twist of the wrist with the forearm, as real arms do
  _u.set(1, 0, 0).applyQuaternion(_qb); _w.set(1, 0, 0).applyQuaternion(Q); _u.addScaledVector(_a, -_u.dot(_a)); _w.addScaledVector(_a, -_w.dot(_a));
  if (_w.lengthSq() > 0.02) { const tw = Math.atan2(_p.crossVectors(_u, _w).dot(_a), _u.dot(_w)); _qb.premultiply(_qc.setFromAxisAngle(_a, tw * 0.5)); }
  up.quaternion.slerp(_qa, w); low.quaternion.slerp(_ql.copy(_qa).invert().multiply(_qb), w); paw.quaternion.slerp(_ql.copy(_qb).invert().multiply(Q), w);
}
const _m = new T.Matrix4(), _x = new T.Vector3(), _y = new T.Vector3(), _z = new T.Vector3();
export function palmTurn(q, o, n) { _z.set(q[o], q[o + 1], q[o + 2]).normalize(); _y.set(-q[o + 3], -q[o + 4], -q[o + 5]); _y.addScaledVector(_z, -_y.dot(_z)).normalize(); _x.crossVectors(_y, _z); return n.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); }
