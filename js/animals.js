// Predators and wildlife: sharks, eagles, crabs, gulls and fish (beasts.js has the big ones).
import * as T from '../vendor/three.bundle.min.js?v=10';
import { U, patch } from './shared.js?v=10';
import { CAUSTIC_GLSL } from './terrain.js?v=10';
import { sculpt, loft, blade, paint } from './sculpt.js?v=10';
import { mkRng, noise2, noise3, clamp, lerp, damp, smooth, angDiff } from './noise.js?v=10';
import * as W from './world.js?v=10';
import { BigAnimals } from './beasts.js?v=10';

const merge = gs => T.mergeGeometries(gs.map(g => { const h = g.index ? g : T.mergeVertices(g); for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'color', 'aLeg', 'aJaw'].includes(k)) h.deleteAttribute(k); return h; }));
const flat = (g, r, gg, b) => paint(g, () => [r, gg, b]);
const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(0, 0, 0, 'YXZ'), P = new T.Vector3(), S1 = new T.Vector3();

// Body wave that travels from head (+z) to tail
function swimMaterial(u, { inst = false, k = 1.2, len = 2, rough = 0.5, key, metal = 0, jaw = false }) {
  return patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal, side: T.DoubleSide }), {
    key: 'swim' + key, uniforms: { ...u, uTime: U.uTime, uNoise: U.uNoise },
    vPars: 'uniform float uPhase,uAmp,uTime; varying vec3 vWp;' + (jaw ? 'attribute float aJaw; uniform float uJaw; varying vec2 vJaw;' : ''),
    v: {
      // Jaws hinge open: the lower one drops and the snout lifts
      begin_vertex: (jaw ? 'vJaw=vec2(aJaw,position.z); { float a=uJaw*mix(-.34*smoothstep(1.05,1.5,position.z),.66*smoothstep(1.18,1.36,position.z),aJaw), c=cos(a), s=sin(a); vec2 q=transformed.yz-vec2(-.13,1.24); transformed.yz=vec2(-.13,1.24)+vec2(q.x*c-q.y*s,q.x*s+q.y*c); }' : '') + `float tz=clamp((${(len * 0.3).toFixed(3)}-position.z)/${(len * 1.3).toFixed(3)},0.,1.); float ph=uPhase${inst ? '+uTime*11.+instanceMatrix[3].x*3.+instanceMatrix[3].z*2.' : ''}; transformed.x+=sin(ph+position.z*${k.toFixed(2)})*tz*tz*uAmp*${len.toFixed(3)};`,
      project_vertex: `{ vec4 q=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          q=instanceMatrix*q;
        #endif
        vWp=(modelMatrix*q).xyz; }`,
    },
    fPars: `varying vec3 vWp; uniform sampler2D uNoise; uniform float uTime; ${jaw ? 'uniform float uJaw; varying vec2 vJaw;' : ''} ${CAUSTIC_GLSL}`,
    f: { color_fragment: (jaw ? 'if(uJaw>.02&&vJaw.y>1.25){ if(vJaw.x>.01&&vJaw.x<.99) discard; if(!gl_FrontFacing) diffuseColor.rgb=vec3(.30,.035,.04)*smoothstep(1.15,1.75,vJaw.y); }' : '') + 'diffuseColor.rgb*=1.+caustic(vWp)*1.6*step(0.,(viewMatrix*vec4(0.,1.,0.,0.)).y);' },
  });
}

const mouthY = z => -0.085 - (1.75 - z) * 0.10;
function sharkGeo() {
  const rows = [[2.05, 0.04, 0.02, 0.02, 0.02], [1.92, 0.03, 0.12, 0.08, 0.07], [1.6, 0.0, 0.27, 0.20, 0.19], [1.1, 0, 0.40, 0.36, 0.33], [0.45, 0, 0.47, 0.47, 0.41], [-0.25, 0, 0.42, 0.42, 0.37], [-0.95, 0.02, 0.27, 0.27, 0.24], [-1.55, 0.04, 0.13, 0.13, 0.12], [-1.95, 0.05, 0.06, 0.07, 0.06]], body = loft(rows, 48, 12);
  paint(body, (x, y, z, nx, ny) => {
    const edge = y + 0.06 + 0.05 * noise2(z * 3, 1) + 0.02 * noise2(z * 11, 4); let v = smooth(-0.035, 0.035, edge);
    let c = [lerp(0.60, 0.115, v), lerp(0.61, 0.135, v), lerp(0.60, 0.155, v)];
    const m = noise3(x * 5, y * 5, z * 4) * 0.12 + 1; c = c.map(q => q * m);
    if (z > 0.62 && z < 1.06 && Math.abs(y + 0.02) < 0.2 && Math.abs(x) > 0.2 && Math.abs(((z - 0.62) / 0.09) % 1 - 0.5) < 0.16) c = c.map(q => q * 0.35);          // gills
    const mouth = Math.abs(y - mouthY(z)); if (z > 1.32 && z < 1.80 && y < 0 && mouth < 0.018) c = [0.10, 0.02, 0.02];
    return c;
  });
  const g = c => paint(c, (x, y, z, a, b) => [0.105, 0.125, 0.145]);
  const parts = [body,
    g(blade([0, 0.40, 0.18], [0, 1, 0], [0, 0, -1], [1, 0, 0], [[0, 0, 0.36, 0.05], [0.2, 0.12, 0.25, 0.035], [0.42, 0.27, 0.13, 0.018], [0.54, 0.38, 0.03, 0.004]])),
    g(blade([0, 0.24, -1.05], [0, 1, 0], [0, 0, -1], [1, 0, 0], [[0, 0, 0.09, 0.02], [0.12, 0.09, 0.02, 0.004]])),
    g(blade([0, 0.05, -1.85], [0, 0.86, -0.5], [0, -0.35, -0.75], [1, 0, 0], [[0, 0, 0.16, 0.04], [0.3, 0.02, 0.14, 0.022], [0.6, 0.03, 0.09, 0.012], [0.86, 0.06, 0.02, 0.003]])),
    g(blade([0, 0.05, -1.85], [0, -0.8, -0.45], [0, 0.35, -0.75], [1, 0, 0], [[0, 0, 0.15, 0.04], [0.26, 0.02, 0.11, 0.02], [0.5, 0.05, 0.02, 0.003]]))];
  for (const s of [1, -1]) parts.push(g(blade([s * 0.34, -0.17, 0.72], [s * 0.86, -0.36, -0.36], [0, 0, -1], [0, 1, 0], [[0, 0, 0.24, 0.045], [0.35, 0.12, 0.19, 0.03], [0.7, 0.28, 0.11, 0.015], [0.95, 0.42, 0.02, 0.003]])),
    flat(new T.SphereGeometry(0.036, 12, 10).translate(s * 0.255, 0.075, 1.58), 0.006, 0.006, 0.008));
  const tag = (m, fn) => { const q = m.attributes.position, a = new Float32Array(q.count); for (let i = 0; i < q.count; i++) a[i] = fn(q.getY(i), q.getZ(i)); m.setAttribute('aJaw', new T.BufferAttribute(a, 1)); return m; };
  parts.forEach((m, i) => tag(m, i ? () => 0 : (y, z) => z > 1 && y < mouthY(z) ? 1 : 0));
  // Two rows of teeth, tucked inside while the mouth is shut
  const half = (z, y) => { let i = 0; while (rows[i + 1][0] > z) i++; const [A, B] = [rows[i], rows[i + 1]], t = (A[0] - z) / (A[0] - B[0]), v = A.map((q, k) => lerp(q, B[k], t)); return v[2] * Math.sqrt(Math.max(0, 1 - ((y - v[1]) / v[4]) ** 2)); };
  for (const low of [0, 1]) for (const s of [1, -1]) for (let i = 0; i < 9; i++) {
    const z = 1.40 + i * 0.048 + low * 0.02, y = mouthY(z), h = low ? 0.055 : 0.075, x = half(z, y) * 0.92; if (x < 0.02) continue;
    const c = new T.ConeGeometry(0.019, h, 5); if (!low) c.rotateX(Math.PI); parts.push(tag(flat(c.translate(s * x, y + (low ? 1 : -1) * h * 0.42, z), 0.86, 0.85, 0.80), () => low));
  }
  return merge(parts);
}

function fishGeo(L, tall, top, side, belly) {
  const b = loft([[0.5, 0, 0.01, 0.01, 0.01], [0.42, 0, 0.06, 0.07 * tall, 0.07 * tall], [0.2, 0, 0.09, 0.15 * tall, 0.15 * tall], [-0.05, 0, 0.075, 0.14 * tall, 0.14 * tall], [-0.3, 0, 0.03, 0.05 * tall, 0.05 * tall], [-0.38, 0, 0.018, 0.04 * tall, 0.04 * tall]], 10, 3);
  paint(b, (x, y, z) => (Math.hypot(y - 0.02, z - 0.37) < 0.022 && Math.abs(x) > 0.03) ? [0.01, 0.01, 0.01] : (y > 0.05 * tall ? top : y > -0.05 * tall ? side : belly).map(v => v * (1 + 0.18 * noise2(z * 30, y * 40))));
  const f = (o, d, c, p) => flat(blade(o, d, c, [1, 0, 0], p, 6), top[0] * 0.8, top[1] * 0.8, top[2] * 0.8);
  return merge([b, f([0, 0, -0.36], [0, 0.7, -0.7], [0, -0.3, -0.7], [[0, 0, 0.05, 0.008], [0.2, 0.0, 0.05, 0.004], [0.27, 0.02, 0.01, 0.002]]), f([0, 0, -0.36], [0, -0.7, -0.7], [0, 0.3, -0.7], [[0, 0, 0.05, 0.008], [0.2, 0, 0.05, 0.004], [0.27, 0.02, 0.01, 0.002]]),
    f([0, 0.11 * tall, 0.1], [0, 1, 0], [0, 0, -1], [[0, 0, 0.13, 0.006], [0.07, 0.05, 0.08, 0.002]])]).scale(L, L, L);
}

// Bird with jointed wings; x beyond the shoulder is flapped in the vertex shader
function birdGeo({ span, body, wing, head, tail, beak, chord, fingers }) {
  const b = loft([[0.46, 0.06, 0.01, 0.01, 0.01], [0.42, 0.06, 0.045, 0.045, 0.045], [0.33, 0.055, 0.062, 0.06, 0.065], [0.22, 0.02, 0.085, 0.085, 0.09], [0.02, 0, 0.12, 0.10, 0.12], [-0.2, 0, 0.08, 0.07, 0.075], [-0.34, 0.01, 0.03, 0.03, 0.025]], 14, 4);
  paint(b, (x, y, z) => { const c = z > 0.24 + noise2(x * 30, y * 30) * 0.03 ? head : z < -0.24 ? tail : body; return c.map(v => v * (1 + 0.22 * noise2(z * 24, x * 40 + y * 30))); });
  const parts = [b,
    flat(loft([[0.445, 0.055, 0.026, 0.028, 0.02], [0.50, 0.05, 0.018, 0.022, 0.014], [0.54, 0.03, 0.007, 0.012, 0.012], [0.548, 0.015, 0.002, 0.002, 0.004]], 8, 3), ...beak)];
  for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.13; parts.push(flat(blade([0, 0.012 + Math.abs(i - 3) * -0.002, -0.28], [Math.sin(a), 0, -Math.cos(a)], [Math.cos(a), 0, Math.sin(a)], [0, 1, 0], [[0, 0, 0.022, 0.004], [0.14, 0, 0.036, 0.003], [0.24, 0, 0.032, 0.002], [0.27, 0, 0.006, 0.001]], 6), ...tail)); }
  for (const s of [1, -1]) {
    parts.push(flat(new T.SphereGeometry(0.0095, 8, 6).translate(s * 0.047, 0.072, 0.40), 0.02, 0.015, 0.01));
    const half = span / 2, w = blade([s * 0.06, 0.05, 0.06], [s, 0, 0], [0, 0, -1], [0, 1, 0], [[0, 0.02, chord * 0.52, 0.030], [half * 0.22, 0, chord * 0.55, 0.026, 0.02], [half * 0.45, -0.03, chord * 0.48, 0.018, 0.025], [half * 0.66, 0.0, chord * 0.34, 0.010, 0.02], [half * 0.78, 0.05, chord * 0.10, 0.004, 0.018]], 12);
    paint(w, (x, y, z) => { const row = Math.floor((z + 1) * 15 / (chord / 0.42)), sc = Math.abs(((x * 17 + (row % 2) * 0.5) % 1 + 1) % 1 - 0.5); return wing.map(v => v * (0.72 + 0.35 * smooth(-0.2, 0.1, z) + 0.7 * sc + 0.3 * noise2(x * 26, z * 9))); }); parts.push(w);
    for (let i = 0; i < fingers; i++) {
      const t = i / (fingers - 1), a = lerp(0.12, 1.45, t), x0 = lerp(half * 0.70, half * 0.44, t), l = lerp(half * 0.36, half * 0.26, t);
      parts.push(paint(blade([s * (0.06 + x0), 0.064, 0.06 - lerp(0.0, chord * 0.35, t)], [s * Math.cos(a), 0, -Math.sin(a)], [s * -Math.sin(a) * -1, 0, -Math.cos(a)], [0, 1, 0], [[0, 0, 0.022, 0.004], [l * 0.5, 0, 0.030, 0.003], [l * 0.9, 0.004, 0.018, 0.002, 0.012], [l, 0.008, 0.003, 0.001, 0.018]], 6), () => wing.map(v => v * (0.62 + 0.1 * (i % 2)))));
    }
    for (let i = 0; i < 9; i++) { const t = i / 8, x0 = lerp(half * 0.02, half * 0.42, t); parts.push(paint(blade([s * (0.06 + x0), 0.056, 0.06 - chord * 0.3], [s * 0.08, 0, -1], [s, 0, 0], [0, 1, 0], [[0, 0, 0.032, 0.004], [chord * 0.45, 0, 0.034, 0.003], [chord * 0.6, 0, 0.008, 0.001]], 6), () => wing.map(v => v * (0.72 + 0.1 * (i % 2))))); }
  }
  return merge(parts);
}
function birdMaterial(u, inst, joint, key) {
  return patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: T.DoubleSide }), {
    key: 'bird' + key, uniforms: { ...u, uTime: U.uTime }, vPars: 'uniform float uFlap,uFold,uTime;',
    v: { begin_vertex: `float ax=abs(position.x)-.07; if(ax>0.){ ${inst ? 'float ph=uTime*6.5+instanceMatrix[3].y*3.+float(gl_InstanceID)*2.1; float gl=smoothstep(-.2,.5,sin(uTime*.35+float(gl_InstanceID)*1.7)); float a=mix(sin(ph)*.55,.12,gl), b=mix(-.15+sin(ph-.9)*.45,-.22,gl);' : 'float a=uFlap, b=uFold;'}
      float i=min(ax,${joint.toFixed(3)}), o=max(ax-${joint.toFixed(3)},0.); float sx=sign(position.x); transformed.x=sx*(.07+i*cos(a)+o*cos(a+b)); transformed.y+=i*sin(a)+o*sin(a+b); }` },
  });
}

function crabGeo() {
  const body = sculpt([
    { a: [0, 0.075, 0], e: [0.105, 0.040, 0.075], k: 0.02 }, { a: [0.055, 0.082, 0.02], e: [0.05, 0.034, 0.045], k: 0.02 }, { a: [-0.055, 0.082, 0.02], e: [0.05, 0.034, 0.045], k: 0.02 },
    { a: [0.028, 0.095, 0.066], b: [0.032, 0.122, 0.078], r1: 0.007, r2: 0.006, k: 0.006 }, { a: [-0.028, 0.095, 0.066], b: [-0.032, 0.122, 0.078], r1: 0.007, r2: 0.006, k: 0.006 }], 0.0085);
  const tag = (g, ph, w) => { const n = g.attributes.position.count, a = new Float32Array(n * 2); for (let i = 0; i < n; i++) { a[i * 2] = ph; a[i * 2 + 1] = w ? clamp((Math.abs(g.attributes.position.getX(i)) - 0.07) / 0.1, 0, 1) * w : 0; } g.setAttribute('aLeg', new T.BufferAttribute(a, 2)); return g; };
  const shell = (x, y, z) => { const n = noise3(x * 22, y * 22, z * 22), t = smooth(0.045, 0.085, y); return [lerp(0.62, 0.36 + n * 0.10, t), lerp(0.42, 0.085 + n * 0.04, t), lerp(0.26, 0.030, t)]; };
  const parts = [tag(paint(body, (x, y, z) => y > 0.118 ? [0.01, 0.01, 0.01] : shell(x, y, z)), 0, 0)];
  const limb = pts => { const a = []; for (let i = 0; i < pts.length - 1; i++) { const [p, r] = pts[i], [q, s] = pts[i + 1], v = new T.Vector3(...q).sub(new T.Vector3(...p)), L = v.length(); const g = new T.CylinderGeometry(s, r, L, 7, 1).translate(0, L / 2, 0); g.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize())); g.translate(...p); a.push(g); a.push(new T.SphereGeometry(r * 1.02, 7, 5).translate(...p)); } return a; };
  for (const s of [1, -1]) {
    for (let i = 0; i < 4; i++) { const z = 0.035 - i * 0.032, o = 0.03 - i * 0.038; limb([[[s * 0.085, 0.07, z], 0.013], [[s * 0.15, 0.105, z + o * 0.5], 0.0105], [[s * 0.20, 0.055, z + o], 0.008], [[s * 0.225, 0.0, z + o * 1.2], 0.003]]).forEach(g => parts.push(tag(paint(g, (x, y) => [0.42, 0.10 + y * 0.6, 0.035]), i * 1.7 + (s > 0 ? 0 : 3.1), 1))); }
    limb([[[s * 0.08, 0.07, 0.05], 0.016], [[s * 0.135, 0.085, 0.085], 0.015], [[s * 0.115, 0.075, 0.135], 0.014]]).forEach(g => parts.push(tag(paint(g, shell), 0, 0)));
    parts.push(tag(paint(sculpt([{ a: [s * 0.108, 0.075, 0.150], e: [0.026, 0.020, 0.034], k: 0.01 }, { a: [s * 0.118, 0.078, 0.175], b: [s * 0.095, 0.080, 0.215], r1: 0.012, r2: 0.004, k: 0.01 }, { a: [s * 0.098, 0.072, 0.175], b: [s * 0.078, 0.074, 0.205], r1: 0.010, r2: 0.004, k: 0.006 }], 0.006), (x, y, z) => z > 0.185 ? [0.05, 0.03, 0.03] : shell(x, y, z)), 0, 0));
  }
  return merge(parts);
}

const SHARK = 1.5;   // about six metres long, with a fin tall enough to see across the water

export class Wildlife {
  constructor(scene) {
    const rng = mkRng(606), R = (a, b) => a + rng() * (b - a);
    this.scene = scene; this.t = 0;
    const cast = (m, s = true) => { m.castShadow = s; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); return m; };

    this.big = new BigAnimals(scene);
    const sg = sharkGeo();
    // Patrols lie across the water between the islands, where otters actually swim: [x, z, radius]
    this.sharks = [[88, 232, 34], [165, 222, 26], [-62, 238, 32], [-165, 165, 34], [-205, 118, 24], [-226, -212, 14], [243, -168, 14], [385, 20, 50]].map(([x, z, r], i) => {
      const u = { uPhase: { value: i }, uAmp: { value: 0.085 }, uJaw: { value: 0 } }, m = cast(new T.Mesh(sg, swimMaterial(u, { jaw: true, k: 1.15, len: 2, rough: 0.42, key: 'shark' })));
      m.rotation.order = 'YXZ'; m.scale.setScalar(SHARK);
      return { m, u, r, home: [x, z], x, y: -4, z, yaw: i, speed: 2, a: i * 2, state: 'cruise', rest: 0, pitch: 0, jaw: 0, lunge: 0 };
    });

    const eg = birdGeo({ span: 2.15, chord: 0.42, fingers: 8, body: [0.060, 0.036, 0.022], wing: [0.075, 0.046, 0.028], head: [0.78, 0.76, 0.70], tail: [0.74, 0.72, 0.66], beak: [0.80, 0.50, 0.06] });
    this.eagles = [[W.places.meadow.x, W.places.meadow.z], [90, 60], [W.places.peak.x, W.places.peak.z], [296, -230]].map(([x, z], i) => {
      const u = { uFlap: { value: 0 }, uFold: { value: 0 } }, m = cast(new T.Mesh(eg, birdMaterial(u, false, 0.46, 'eagle')));
      m.rotation.order = 'YXZ'; m.scale.setScalar(1.25);
      return { m, u, home: [x, z], a: i * 2.1, x, y: 40, z, state: 'circle', cool: 6 + i * 3, yaw: 0, bank: 0, pitch: 0, ph: 0, v: new T.Vector3() };
    });

    const gg = birdGeo({ span: 1.25, chord: 0.22, fingers: 6, body: [0.80, 0.80, 0.78], wing: [0.42, 0.45, 0.48], head: [0.84, 0.84, 0.82], tail: [0.82, 0.82, 0.80], beak: [0.78, 0.42, 0.05] });
    this.gulls = cast(new T.InstancedMesh(gg, birdMaterial({ uFlap: { value: 0 }, uFold: { value: 0 } }, true, 0.28, 'gull'), 26));
    this.gullData = Array.from({ length: 26 }, (_, i) => { const c = [[0, 185], [258, 214], [302, -236], [-300, -262], [-60, 320]][i % 5]; return { cx: c[0] + R(-25, 25), cz: c[1] + R(-25, 25), r: R(10, 34), y: R(9, 24), s: R(0.16, 0.3) * (rng() < 0.5 ? -1 : 1), a: R(0, 6.28) }; });

    // Crabs patrol the beaches
    const beach = W.randomSpots(808, 26, (x, z, h) => h > 0.25 && h < 1.7 && W.normalUp(x, z) > 0.93 && Math.hypot(x - W.places.home.x, z - W.places.home.z) > 20, 900);
    this.crabMesh = cast(new T.InstancedMesh(crabGeo(), patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42 }), {
      key: 'crab', uniforms: { uTime: U.uTime }, vPars: 'attribute vec2 aLeg; attribute float aGo; uniform float uTime;',
      v: { begin_vertex: 'float cph=uTime*17.+aLeg.x; transformed.y+=max(sin(cph),0.)*.030*aLeg.y*aGo; transformed.z+=cos(cph)*.018*aLeg.y*aGo; transformed.x+=cos(cph)*.022*aLeg.y*aGo; if(position.z>.12) transformed.y+=(.02+.02*sin(uTime*2.+instanceMatrix[3].x))*step(.0,aGo);' },
    }), beach.length));
    this.crabGo = new T.InstancedBufferAttribute(new Float32Array(beach.length), 1); this.crabMesh.geometry.setAttribute('aGo', this.crabGo);
    this.crabs = beach.map(p => ({ hx: p.x, hz: p.z, x: p.x, z: p.z, yaw: R(0, 6.28), dir: 1, t: R(0, 3), flip: 0, vy: 0, y: 0, s: R(1.15, 1.7), gone: 0 }));

    // Fish schools
    const kinds = [fishGeo(0.24, 0.85, [0.05, 0.13, 0.17], [0.46, 0.54, 0.58], [0.70, 0.73, 0.72]), fishGeo(0.34, 1.35, [0.42, 0.13, 0.03], [0.62, 0.24, 0.06], [0.70, 0.46, 0.28])];
    this.schools = [];
    const mats = [0, 1].map(k => swimMaterial({ uPhase: { value: 0 }, uAmp: { value: 0.16 } }, { inst: true, k: 14, len: k ? 0.34 : 0.24, rough: k ? 0.5 : 0.22, metal: k ? 0 : 0.35, key: 'fish' + k }));
    this.fish = kinds.map((g, k) => { const m = cast(new T.InstancedMesh(g, mats[k], k ? 90 : 240), false); m.count = 0; return m; });
    W.randomSpots(909, 34, (x, z, h, r) => h < -2.2 && h > -12 && (r() < 0.5 || Math.hypot(x - W.places.kelp.x, z - W.places.kelp.z) < 90), 400).forEach((p, i) => {
      const k = i % 3 === 2 ? 1 : 0, n = k ? 6 : 26;
      this.schools.push({ x: p.x, z: p.z, h: W.heightAt(p.x, p.z), k, a: R(0, 6), r: R(3, 8), s: R(0.10, 0.2) * (rng() < 0.5 ? 1 : -1), scare: 0, f: Array.from({ length: n }, () => [R(-1.5, 1.5) * (k ? 1.4 : 1), R(-0.6, 0.6), R(-1.7, 1.7), R(0, 6), R(0.75, 1.25)]) });
    });
  }

  // `p` is the player state; returns nothing, calls hooks.hit(kind) / hooks.stomp(crab)
  // How worried the music should be: 1 when something is stalking the player, 2 when it attacks
  threat(p) {
    let n = this.big.threat; for (const s of this.sharks) if (s.state === 'bite') n = 2; else if (s.state === 'hunt') n = Math.max(n, Math.hypot(s.x - p.x, s.z - p.z) < 24 ? 2 : 1);
    for (const e of this.eagles) n = Math.max(n, e.state === 'dive' ? 2 : e.state === 'aim' ? 1 : 0); return n;
  }

  update(dt, p, hooks) {
    this.t += dt; const t = this.t, D = damp, pod = this.big.pod;
    // Two sharks can hunt together; on land it is one bear or the wolves; eagles strike whenever they like.
    // Everybody holds off for a few seconds after a knock.
    let hunters = this.sharks.filter(s => s.state !== 'cruise').length;
    this.big.update(dt, p, hooks, p.calm || this.big.hunting);
    // ── Sharks hunt over deep water but won't enter kelp or shallows
    for (const s of this.sharks) {
      const dx = p.x - s.x, dz = p.z - s.z, dy = p.y - s.y, d = Math.hypot(dx, dz);
      const scared = Math.hypot(pod.x - s.x, pod.z - s.z) < 24, exposed = p.swim && p.depth > 5.5 && !p.kelp && !p.safe && !p.calm && !scared && Math.hypot(pod.x - p.x, pod.z - p.z) > 18;   // sharks keep away from orcas
      const mouth = Math.hypot(p.x - s.x - Math.sin(s.yaw) * 2.4, p.z - s.z - Math.cos(s.yaw) * 2.4), facing = Math.abs(angDiff(Math.atan2(dx, dz), s.yaw)) < 0.7;
      s.rest -= dt; s.lunge -= dt; if (s.state === 'hunt' && mouth < 4.5 && facing && s.lunge < -2.5) s.lunge = 0.8;   // a short burst with jaws wide open
      if (s.state === 'cruise' && exposed && hunters < 2 && d < 55 && s.rest < 0) { hunters++; s.state = 'hunt'; s.tm = 24; hooks.warn('shark'); }
      if (s.state === 'hunt' && (!exposed || d > 75 || (s.tm -= dt) < 0)) { s.state = 'cruise'; s.rest = 9; }
      let tx, ty, tz, sp;
      if (s.state === 'hunt') { tx = p.x; tz = p.z; ty = Math.min(p.y - 0.1, -0.70); sp = s.lunge > 0 ? 10 : d > 14 ? 8.4 : 6.5; }
      else if (s.state === 'bite') { tx = s.x + Math.sin(s.yaw) * 9; tz = s.z + Math.cos(s.yaw) * 9; ty = -0.62; sp = 1.8; }
      else { s.a += dt * 3 / s.r; tx = s.home[0] + Math.cos(s.a) * s.r; tz = s.home[1] + Math.sin(s.a * 1.3) * s.r; ty = -1.15 + Math.sin(this.t * 0.23 + s.home[0]) * 0.55; sp = s.rest > 6 ? 6 : 2.8;   // the fin often cuts the surface
        if (scared) { tx = s.x * 2 - pod.x; tz = s.z * 2 - pod.z; sp = 5; } }
      const want = Math.atan2(tx - s.x, tz - s.z), turn = clamp(angDiff(want, s.yaw), -1, 1) * (s.state === 'hunt' ? 2.1 : 0.7);
      s.yaw += turn * dt; s.speed += (sp - s.speed) * D(s.lunge > 0 || s.state === 'bite' ? 5 : 1.5, dt);
      let nx = s.x + Math.sin(s.yaw) * s.speed * dt, nz = s.z + Math.cos(s.yaw) * s.speed * dt;
      if (W.heightAt(nx, nz) > -4) { s.yaw += dt * 2.2 * (turn >= 0 ? 1 : -1); s.speed *= 0.97; if (s.state === 'hunt') { s.state = 'cruise'; s.rest = 7; } if (W.heightAt(nx, nz) > -3.2) { nx = s.x; nz = s.z; } }
      s.x = nx; s.z = nz; const vy = clamp((ty - s.y) * 1.5, -3, 3); s.y = Math.max(s.y + vy * dt, W.heightAt(nx, nz) + 0.95);
      if (s.y > -1.25 && Math.random() < dt * s.speed * 1.6) hooks.wake(s.x, s.z);
      s.u.uPhase.value += dt * (2.2 + s.speed * 0.95); s.pitch += ((s.state === 'bite' ? -0.44 : -vy * 0.12) - s.pitch) * D(s.state === 'bite' ? 7 : 3, dt);   // rears up with its catch
      const open = s.state === 'bite' ? 0.42 : s.state === 'hunt' && facing ? smooth(6.5, 2.2, mouth) : 0; s.jaw += (open - s.jaw) * D(s.state === 'bite' || open < s.jaw ? 22 : 9, dt); s.u.uJaw.value = s.jaw;
      const shake = s.state === 'bite' ? Math.sin(s.tm * 21) * smooth(0, 0.25, s.tm) : 0, yaw = s.yaw + shake * 0.36;
      s.m.position.set(s.x, s.y, s.z); s.m.rotation.set(s.pitch, yaw, -turn * 0.25 + shake * 0.22); s.m.visible = Math.hypot(s.x - p.cx, s.z - p.cz) < 170;
      // The bite: jaws snap shut, the shark holds on and shakes its head, then lets go
      if (s.state === 'hunt' && mouth < 1.4 && Math.abs(dy) < 1.5 && hooks.hit('shark', s.x, s.z)) { s.state = 'bite'; s.tm = 1.15; s.lunge = 0; }
      if (s.state === 'bite') { s.tm -= dt; const r = 2.62 * Math.cos(s.pitch); if (!hooks.hold(s.x + Math.sin(yaw) * r, s.y - 0.34 - 2.62 * Math.sin(s.pitch), s.z + Math.cos(yaw) * r, yaw, shake, dt) || s.tm < 0) { s.state = 'cruise'; s.rest = 12; hooks.release(s.yaw); } }
    }

    // ── Eagles circle, then stoop on otters caught in the open
    for (const e of this.eagles) {
      e.cool -= dt; const px = e.x, py = e.y, pz = e.z, gy = Math.max(0, W.heightAt(e.home[0], e.home[1]));
      const open = !p.safe && !p.dive && !p.cover && p.day && !p.calm;
      if (e.state === 'circle') {
        e.a += dt * 0.27; const rx = e.home[0] + Math.cos(e.a) * 34, rz = e.home[1] + Math.sin(e.a) * 34, ry = gy + 24 + Math.sin(e.a * 0.7) * 4, k = D(0.9, dt);
        e.x += (rx - e.x) * k; e.z += (rz - e.z) * k; e.y += (ry - e.y) * k;
        if (open && e.cool < 0 && Math.hypot(p.x - e.x, p.z - e.z) < 52) { e.state = 'aim'; e.tm = 1.5; hooks.warn('eagle'); }
      } else if (e.state === 'aim') {
        e.tm -= dt; const k = D(1.1, dt); e.a += dt * 0.27; e.x += (p.x + Math.cos(e.a) * 20 - e.x) * k; e.z += (p.z + Math.sin(e.a) * 20 - e.z) * k; e.y += (p.y + 17 - e.y) * k;
        if (!open) { e.state = 'circle'; e.cool = 5; } else if (e.tm < 0) { e.state = 'dive'; e.tm = 0; e.tx = p.x + p.vx * 0.85; e.tz = p.z + p.vz * 0.85; e.ty = p.y + 0.25; }
      } else if (e.state === 'dive') {
        e.tm += dt; if (e.tm < 0.55) { e.tx += (p.x + p.vx * 0.5 - e.tx) * D(4, dt); e.tz += (p.z + p.vz * 0.5 - e.tz) * D(4, dt); e.ty = p.y + 0.25; }
        P.set(e.tx - e.x, e.ty - e.y, e.tz - e.z); const L = P.length(); P.multiplyScalar(Math.min(17 * dt / (L || 1), 1)); e.x += P.x; e.y += P.y; e.z += P.z;
        if (Math.hypot(p.x - e.x, p.y + 0.2 - e.y, p.z - e.z) < 0.95 && !p.dive) { hooks.hit('eagle', e.x - P.x * 9, e.z - P.z * 9); e.state = 'climb'; e.cool = 18; }
        else if (L < 0.7) { e.state = 'climb'; e.cool = 11; }
        e.v.set(P.x, 0, P.z).normalize();
      } else { e.x += e.v.x * 11 * dt; e.z += e.v.z * 11 * dt; e.y += 7.5 * dt; if (e.y > gy + 24) e.state = 'circle'; }
      const vx = (e.x - px) / dt, vy = (e.y - py) / dt, vz = (e.z - pz) / dt, hs = Math.hypot(vx, vz);
      const yw = hs > 0.5 ? Math.atan2(vx, vz) : e.yaw, dyaw = angDiff(yw, e.yaw); e.yaw += dyaw * D(6, dt);
      e.bank += (clamp(-dyaw * 6, -0.8, 0.8) * (e.state === 'dive' ? 0 : 1) - e.bank) * D(3, dt); if (e.state === 'circle') e.bank += (-0.35 - e.bank) * D(1, dt);
      e.pitch += (clamp(-Math.atan2(vy, hs + 1), -1.2, 0.7) - e.pitch) * D(5, dt);
      e.ph += dt * (e.state === 'climb' ? 15 : 8); const beat = e.state === 'climb' ? 0.65 : e.state === 'circle' ? 0.25 * smooth(0.5, 0.9, Math.sin(t * 0.4 + e.a)) : 0.1, f = e.state === 'dive' ? 1 : 0;
      e.fold = (e.fold ?? 0) + (f - (e.fold ?? 0)) * D(5, dt);
      e.u.uFlap.value = lerp(0.14 + Math.sin(e.ph) * beat, 0.62, e.fold); e.u.uFold.value = lerp(-0.10 + Math.sin(e.ph - 0.9) * beat * 0.7, -1.35, e.fold);
      e.m.position.set(e.x, e.y, e.z); e.m.rotation.set(e.pitch, e.yaw, e.bank); e.m.visible = Math.hypot(e.x - p.cx, e.z - p.cz) < 420;
    }

    // ── Gulls
    this.gullData.forEach((g, i) => { g.a += g.s * dt; const s = Math.sign(g.s); E.set(0, -g.a + (s > 0 ? 0 : Math.PI), s * 0.3); M.compose(P.set(g.cx + Math.cos(g.a) * g.r, g.y + Math.sin(g.a * 3 + i) * 1.5, g.cz + Math.sin(g.a) * g.r), Q.setFromEuler(E), S1.setScalar(1)); this.gulls.setMatrixAt(i, M); });
    this.gulls.instanceMatrix.needsUpdate = true;

    // ── Crabs scuttle sideways and pinch; jump on them for a clam
    let shown = 0;
    this.crabs.forEach(c => {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); let go = 0;
      if (c.flip) {
        c.gone -= dt; c.vy -= 14 * dt; c.y += c.vy * dt; const g = W.heightAt(c.x, c.z); if (c.y < g) { c.y = g; c.vy *= -0.35; }
        if (c.gone < 0) { c.flip = 0; c.x = c.hx; c.z = c.hz; }
      } else {
        const angry = d < 5.5 && p.ground && !p.safe, home = Math.hypot(c.x - c.hx, c.z - c.hz); c.t -= dt;
        if (angry) { c.yaw += angDiff(Math.atan2(dx, dz) + Math.PI / 2 * c.dir, c.yaw) * D(6, dt); go = 1.25; }
        else if (home > 5) { c.yaw += angDiff(Math.atan2(c.hx - c.x, c.hz - c.z) + Math.PI / 2 * c.dir, c.yaw) * D(3, dt); go = 0.7; }
        else { if (c.t < 0) { c.t = 1 + Math.random() * 3; c.go = Math.random() < 0.55 ? 0.5 : 0; c.dir = Math.random() < 0.5 ? 1 : -1; c.yaw += Math.random() - 0.5; } go = c.go || 0; }
        const a = c.yaw - Math.PI / 2 * c.dir, nx = c.x + Math.sin(a) * go * dt, nz = c.z + Math.cos(a) * go * dt, h = W.heightAt(nx, nz);
        if (h > 0.05 && h < 3) { c.x = nx; c.z = nz; } else c.dir *= -1;
        c.y = W.heightAt(c.x, c.z);
        if (d < 0.52 && Math.abs(p.y - c.y) < 0.6) {
          if (p.vy < -1 && p.y > c.y + 0.06) { c.flip = 1; c.vy = 3.4; c.gone = 14; hooks.stomp(c); } else if (p.ground) hooks.hit('crab', c.x, c.z);
        }
      }
      if (Math.hypot(c.x - p.cx, c.z - p.cz) > 85) return;
      const n = shown++; this.crabGo.array[n] = c.flip ? 0.7 : Math.min(1, go * 1.4);
      const hide = c.flip && c.gone < 10; E.set(0, c.yaw, c.flip ? Math.PI : 0); M.compose(P.set(c.x, c.y + (c.flip ? 0.12 * c.s : 0), c.z), Q.setFromEuler(E), S1.setScalar(hide ? 0.0001 : c.s)); this.crabMesh.setMatrixAt(n, M);
    });
    this.crabMesh.count = shown; this.crabMesh.visible = shown > 0;
    this.crabGo.needsUpdate = true; this.crabMesh.instanceMatrix.needsUpdate = true;

    // ── Fish: only the schools near the camera are simulated
    const cnt = [0, 0];
    for (const s of this.schools) {
      if (Math.hypot(s.x - p.cx, s.z - p.cz) > 75) continue;
      const m = this.fish[s.k]; s.a += dt * s.s * (1 + s.scare * 5); s.scare = Math.max(0, s.scare - dt * 0.7);
      const cx = s.x + Math.cos(s.a) * s.r, cz = s.z + Math.sin(s.a) * s.r, cy = lerp(s.h + 0.7, -0.8, 0.35 + 0.2 * Math.sin(s.a * 1.7)), dir = Math.sign(s.s), yaw = Math.atan2(-Math.sin(s.a) * dir, Math.cos(s.a) * dir);
      if (p.swim && Math.hypot(p.x - cx, p.y - cy, p.z - cz) < 3) s.scare = 1;
      const sn = Math.sin(yaw), cs = Math.cos(yaw), sp = 1 + s.scare * 0.9;
      for (const f of s.f) {
        if (cnt[s.k] >= m.instanceMatrix.count) break;
        const lx = f[0] * sp + Math.sin(t * 0.8 + f[3]) * 0.25, lz = f[2] * sp + Math.cos(t * 0.6 + f[3]) * 0.3, x = cx + lx * cs + lz * sn, z = cz - lx * sn + lz * cs;
        const y = clamp(cy + f[1] * sp + Math.sin(t + f[3]) * 0.12, W.heightAt(x, z) + 0.2, -0.25);
        E.set(0, yaw + Math.sin(t * 0.9 + f[3]) * 0.25, 0); M.compose(P.set(x, y, z), Q.setFromEuler(E), S1.setScalar(f[4])); m.setMatrixAt(cnt[s.k]++, M);
      }
    }
    this.fish.forEach((m, k) => { m.count = cnt[k]; m.visible = cnt[k] > 0; m.instanceMatrix.needsUpdate = true; });
  }
}
