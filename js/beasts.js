// The big animals: a friendly orca pod, brown bears and a wolf pack. They are here to be
// respected: orcas never hurt anyone, a bear gives one warning before it charges, and wolves
// hunt in pairs until you outrun them, swim or get home.
import * as T from '../vendor/three.bundle.min.js?v=10';
import { U, patch } from './shared.js?v=10';
import { sculpt, loft, blade, paint } from './sculpt.js?v=10';
import { mkRng, noise2, noise3, clamp, lerp, damp, smooth, angDiff } from './noise.js?v=10';
import * as W from './world.js?v=10';
import { CAUSTIC_GLSL } from './terrain.js?v=10';

const TAU = Math.PI * 2, wrap = a => a - TAU * Math.round(a / TAU);
const NAMES = ['hips', 'spine', 'chest', 'neck', 'head', 'tail1', 'tail2', ...['L', 'R'].flatMap(s => ['arm', 'fore', 'hand', 'leg', 'shin', 'foot'].map(n => n + s))];
const B = Object.fromEntries(NAMES.map((n, i) => [n, i]));
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', tail1: 'hips', tail2: 'tail1' };
for (const s of ['L', 'R']) Object.assign(PARENT, { ['arm' + s]: 'chest', ['fore' + s]: 'arm' + s, ['hand' + s]: 'fore' + s, ['leg' + s]: 'hips', ['shin' + s]: 'leg' + s, ['foot' + s]: 'shin' + s });
const mir = (v, s) => [v[0] * s, v[1], v[2]], mix3 = (a, b, t) => a.map((v, i) => lerp(v, b[i], t));

// ─── Shapes: facing +z, feet on y = 0, in metres ─────────────────────────────
// Each leg is shoulder/hip, elbow/knee, wrist/heel, then the point that touches the ground.
const WOLF = {
  J: { hips: [0, 0.68, -0.40], spine: [0, 0.70, -0.10], chest: [0, 0.69, 0.20], neck: [0, 0.76, 0.40], head: [0, 0.96, 0.60], tail1: [0, 0.70, -0.55], tail2: [0, 0.47, -0.77] },
  front: [[0.095, 0.62, 0.30], [0.10, 0.41, 0.22], [0.10, 0.12, 0.27], [0.10, 0, 0.31]], hind: [[0.09, 0.64, -0.42], [0.11, 0.43, -0.31], [0.11, 0.21, -0.50], [0.11, 0, -0.44]],
  cell: 0.021, sigma: 0.035, fur: 0.058, density: 62, strideA: 0.55, strideB: 0.27, runAt: [2.6, 4.4], reach: 0.56, lift: 0.10, bob: 0.020, eyes: [0.052, 1.025, 0.757, 0.0135], mouth: { hinge: [0.945, 0.715], z: [0.74, 0.88], y: [0.938, 0.926], w: [0.034, 0.018], tooth: 0.021 }, nose: [0, 0.968, 0.915, 0.021],
  body(p, b) {
    p.push({ chain: [[0, 0.69, -0.54, 0.085, B.hips, 1.1], [0, 0.70, -0.40, 0.130, B.hips, 1.15], [0, 0.70, -0.12, 0.132, B.spine, 1.25], [0, 0.665, 0.12, 0.155, B.chest, 1.32], [0, 0.68, 0.29, 0.162, B.chest, 1.28], [0, 0.785, 0.42, 0.148, B.neck, 1.15], [0, 0.915, 0.55, 0.126, B.neck, 1.08], [0, 0.995, 0.655, 0.094, B.head, 1]], k: 0.05 },
      { chain: [[0, 0.70, -0.54, 0.035, B.tail1, 1], [0, 0.60, -0.67, 0.050, B.tail1, 1], [0, 0.45, -0.77, 0.058, B.tail2, 1], [0, 0.31, -0.83, 0.042, B.tail2, 1], [0, 0.22, -0.86, 0.012, B.tail2, 1]], k: 0.04 },
      { a: [0, 0.998, 0.67], e: [0.088, 0.078, 0.105], bone: B.head, k: 0.04 }, { a: [0, 0.975, 0.745], b: [0, 0.950, 0.885], r1: 0.050, r2: 0.032, bone: B.head, k: 0.035 }, { a: [0, 0.940, 0.73], b: [0, 0.925, 0.86], r1: 0.032, r2: 0.020, bone: B.head, k: 0.02 });
    for (const s of [1, -1]) p.push({ a: [s * 0.062, 0.955, 0.625], e: [0.064, 0.080, 0.066], bone: B.head, k: 0.045 }, { a: [s * 0.052, 1.055, 0.625], b: [s * 0.066, 1.150, 0.610], r1: 0.036, r2: 0.010, bone: B.head, k: 0.018 });
    b([0.082, 0.062, 0.049, 0.032, 0.031], [0.046, 0.032, 0.068, 0.030], [0.115, 0.070, 0.056, 0.032, 0.031], [0.038, 0.029, 0.060, 0.030]);
  },
  coat(x, y, z, ny) {
    const n = noise3(x * 9, y * 9, z * 9), up = smooth(-0.35, 0.75, ny + n * 0.35), back = mix3([0.36, 0.27, 0.175], [0.125, 0.105, 0.088], up);
    let pale = smooth(0.0, -0.75, ny) * 0.8; if (y < 0.5 && z > -0.62) pale = Math.max(pale, smooth(0.52, 0.30, y) * 0.75);
    if (z > 0.60) pale = Math.max(pale, smooth(0.985, 0.945, y - (z - 0.7) * 0.10) * 0.95);
    let c = mix3(back, [0.60, 0.50, 0.375], pale); if (z < -0.62 && y < 0.36) c = mix3(c, [0.03, 0.028, 0.027], smooth(0.36, 0.26, y));
    if (y > 1.07) c = mix3(c, [0.16, 0.12, 0.085], 0.6); return c.map(v => v * (1 + n * 0.12));
  },
  snap: [0.62, -0.18],
  length: (x, y, z) => (z > 0.62 ? lerp(0.62, 0.12, smooth(0.66, 0.80, z)) : 1) * (z > -0.6 && y < 0.5 ? lerp(0.14, 0.85, smooth(0.10, 0.5, y)) : 1) * (y > 1.06 ? 0.25 : 1) * (z < -0.62 ? 1.35 : 1),
};
const BEAR = {
  J: { hips: [0, 0.80, -0.52], spine: [0, 0.84, -0.12], chest: [0, 0.84, 0.28], neck: [0, 0.92, 0.60], head: [0, 0.97, 0.88], tail1: [0, 0.86, -0.86], tail2: [0, 0.80, -0.92] },
  front: [[0.21, 0.78, 0.38], [0.235, 0.47, 0.29], [0.235, 0.13, 0.33], [0.235, 0, 0.42]], hind: [[0.19, 0.74, -0.54], [0.235, 0.45, -0.40], [0.235, 0.14, -0.62], [0.235, 0, -0.48]],
  cell: 0.040, sigma: 0.06, fur: 0.075, density: 42, strideA: 0.85, strideB: 0.24, runAt: [2.4, 4.4], reach: 0.62, lift: 0.12, bob: 0.028, eyes: [0.078, 1.035, 1.075, 0.0165], mouth: { hinge: [0.895, 1.02], z: [1.06, 1.215], y: [0.886, 0.872], w: [0.066, 0.036], tooth: 0.034 }, nose: [0, 0.945, 1.272, 0.036],
  body(p, b) {
    p.push({ chain: [[0, 0.80, -0.80, 0.19, B.hips, 1.05], [0, 0.81, -0.55, 0.315, B.hips, 1.08], [0, 0.78, -0.15, 0.335, B.spine, 1.05], [0, 0.80, 0.22, 0.325, B.chest, 1.12], [0, 0.90, 0.42, 0.300, B.chest, 1.1], [0, 0.92, 0.66, 0.235, B.neck, 1.05], [0, 0.965, 0.86, 0.180, B.head, 1]], k: 0.08 },
      { a: [0, 0.86, -0.84], e: [0.05, 0.05, 0.06], bone: B.tail1, k: 0.05 }, { a: [0, 0.99, 0.94], e: [0.165, 0.150, 0.165], bone: B.head, k: 0.07 }, { a: [0, 0.945, 1.05], b: [0, 0.915, 1.215], r1: 0.090, r2: 0.060, bone: B.head, k: 0.05 }, { a: [0, 0.885, 1.02], b: [0, 0.870, 1.18], r1: 0.055, r2: 0.036, bone: B.head, k: 0.03 });
    for (const s of [1, -1]) p.push({ a: [s * 0.130, 1.120, 0.885], e: [0.058, 0.060, 0.032], bone: B.head, k: 0.03 }, { a: [s * 0.10, 0.95, 0.93], e: [0.085, 0.10, 0.10], bone: B.head, k: 0.06 });
    b([0.165, 0.120, 0.105, 0.072, 0.066], [0.100, 0.058, 0.145, 0.060], [0.225, 0.140, 0.120, 0.072, 0.068], [0.094, 0.056, 0.165, 0.058]);
  },
  coat(x, y, z, ny) {
    const n = noise3(x * 5, y * 5, z * 5); let c = mix3([0.085, 0.046, 0.024], [0.175, 0.100, 0.050], clamp(smooth(0.2, 0.95, ny) * 0.75 + smooth(0.1, 0.5, z) * smooth(0.8, 1.15, y) * 0.35 + n * 0.3, 0, 1));
    c = mix3(c, [0.046, 0.026, 0.015], smooth(0.55, 0.18, y) * 0.85); if (z > 1.04) c = mix3(c, [0.21, 0.13, 0.075], smooth(1.04, 1.14, z) * 0.8); return c.map(v => v * (1 + n * 0.2));
  },
  snap: [0.50, 0.10],
  length: (x, y, z) => (z > 0.86 ? lerp(0.7, 0.10, smooth(0.94, 1.16, z)) : 1) * (y < 0.4 ? lerp(0.15, 1, smooth(0.06, 0.4, y)) : 1) * (y > 1.10 && Math.abs(x) > 0.09 && z > 0.8 ? 0.35 : 1),
};

const lip = (S, z) => { const m = S.mouth; return lerp(m.y[0], m.y[1], (z - m.z[0]) / (m.z[1] - m.z[0])); };
function build(S) {
  const p = [], bones = (fr, fp, hr, hp) => {
    for (const [s, L] of [[1, 'L'], [-1, 'R']]) for (const [pts, r, w, names] of [[S.front, fr, fp, ['arm', 'fore', 'hand']], [S.hind, hr, hp, ['leg', 'shin', 'foot']]]) {
      const [a, b, c, g] = pts.map(v => mir(v, s)), n = names.map(q => B[q + L]), k = r[0] * 0.5;
      p.push({ a, b, r1: r[0], r2: r[1], bone: n[0], k }, { a: b, b: c, r1: r[2], r2: r[3], bone: n[1], k: k * 0.6 }, { a: c, b: [g[0], w[1], g[2]], r1: r[3], r2: r[4], bone: n[2], k: k * 0.5 }, { a: [g[0], w[1], g[2] + w[3]], e: [w[0], w[1], w[2]], bone: n[2], k: k * 0.4 });
      for (let t = 0; t < 4; t++) p.push({ a: [g[0] + (t - 1.5) * w[0] * 0.48, w[1] * 0.72, g[2] + w[3] + w[2] * (0.78 - Math.abs(t - 1.5) * 0.10)], e: [w[0] * 0.30, w[1] * 0.72, w[2] * 0.36], bone: n[2], k: w[0] * 0.18 });
    }
  };
  S.body(p, bones);
  const make = cell => {
    const g = sculpt(p, cell, { sigma: S.sigma, bones: NAMES.length }), P = g.attributes.position, N = g.attributes.normal, len = new Float32Array(P.count);
    paint(g, (x, y, z, nx, ny) => S.coat(x, y, z, ny).map(v => Math.max(v, 0) * lerp(0.55, 1, smooth(0, 0.35, y))));
    for (let i = 0; i < P.count; i++) len[i] = S.length(P.getX(i), P.getY(i), P.getZ(i)) * smooth(0.02, 0.06, Math.hypot(Math.abs(P.getX(i)) - S.eyes[0], P.getY(i) - S.eyes[1], P.getZ(i) - S.eyes[2]));
    const jaw = new Float32Array(P.count).map((_, i) => (P.getZ(i) > S.mouth.hinge[1] - 0.05 && P.getY(i) < lip(S, P.getZ(i)) ? 1 : 0));
    g.setAttribute('aLen', new T.BufferAttribute(len, 1)); g.setAttribute('aJaw', new T.BufferAttribute(jaw, 1)); return g;
  };
  const skin = make(S.cell), c = make(S.cell * 1.5), shell = new T.InstancedBufferGeometry();
  for (const k in c.attributes) shell.setAttribute(k, c.attributes[k]); shell.setIndex(c.index);
  shell.setAttribute('aShell', new T.InstancedBufferAttribute(new Float32Array(32).map((_, i) => i), 1));
  return { skin, shell, upper: teeth(S, 0), lower: teeth(S, 1), tongue: new T.SphereGeometry(1, 12, 8).scale(S.mouth.w[0] * 0.55, S.mouth.tooth * 0.22, (S.mouth.z[1] - S.mouth.z[0]) * 0.48).translate(0, lip(S, S.mouth.z[0]) - S.mouth.tooth * 0.15, (S.mouth.z[0] + S.mouth.z[1]) / 2 - 0.01), eye: new T.SphereGeometry(S.eyes[3], 16, 12), nose: new T.SphereGeometry(S.nose[3], 14, 10).scale(1, 0.75, 0.8) };
}
// Teeth for one jaw, plus a tongue in the lower one; positions are in the bind pose
function teeth(S, low) {
  const m = S.mouth, parts = [], t = m.tooth;
  for (const s of [1, -1]) for (let i = 0; i < 6; i++) {
    const q = i / 5, z = lerp(m.z[0] + 0.01, m.z[1] - 0.012 - low * 0.012, q), fang = i === 4, h = t * (fang ? 2.0 : 0.8), g = new T.ConeGeometry(t * (fang ? 0.34 : 0.27), h, 6); if (!low) g.rotateX(Math.PI);
    parts.push(g.translate(s * lerp(m.w[0], m.w[1], q) * (low ? 0.86 : 1), lip(S, z) + (low ? 1 : -1) * h * 0.36, z));
  }
  return T.mergeGeometries(parts);
}
const ivory = new T.MeshStandardMaterial({ color: 0xefe8d6, roughness: 0.35 }), pink = new T.MeshStandardMaterial({ color: 0xb4484c, roughness: 0.45 });
const dark = new T.MeshPhysicalMaterial({ color: 0x0b0705, roughness: 0.25, clearcoat: 0.4 });

function materials(S, u) {
  // The lower jaw swings about its hinge; skin that would stretch across the open mouth is cut away
  const jaw = { ...u, uHinge: { value: new T.Vector2(...S.mouth.hinge) } }, jp = 'attribute float aJaw; uniform float uJaw; uniform vec2 uHinge; varying vec2 vJaw;', jf = 'uniform float uJaw; varying vec2 vJaw;', cut = 'if(uJaw>.02&&vJaw.y>.025&&vJaw.x>.01&&vJaw.x<.99) discard;';
  const jv = '{ vJaw=vec2(aJaw,position.z-uHinge.y); float ja=uJaw*.62*aJaw*smoothstep(-.02,.05,vJaw.y), c=cos(ja), s=sin(ja); vec2 q=transformed.yz-uHinge; transformed.yz=uHinge+vec2(q.x*c-q.y*s,q.x*s+q.y*c); }';
  const skin = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: T.DoubleSide }), { key: 'beast-skin', uniforms: jaw, vPars: jp, v: { begin_vertex: jv }, fPars: jf, f: { color_fragment: cut + 'diffuseColor.rgb*=.55; if(!gl_FrontFacing) diffuseColor.rgb=vec3(.20,.03,.035);' } });
  const fur = patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, alphaToCoverage: true }), {
    key: 'beast-fur', uniforms: { ...jaw, uFur: { value: S.fur }, uDen: { value: S.density }, uSunDir: U.uSunDir, uSunCol: U.uSunCol },
    vPars: jp + 'attribute float aLen,aShell; uniform float uShells,uFur; varying float vH,vLen; varying vec3 vBind;',
    v: { begin_vertex: 'float h=(aShell+1.)/uShells; vH=h; vLen=aLen; vBind=position; vec3 comb=vec3(0.,-.55,-1.); comb-=normal*dot(comb,normal); transformed+=(normal*(h-.35*h*h)+comb*h*h*.85)*uFur*aLen;' + jv },
    fPars: jf + `uniform float uDen; uniform vec3 uSunDir,uSunCol; varying float vH,vLen; varying vec3 vBind;
      vec3 h33(vec3 p){ uvec3 v=uvec3(ivec3(p)+4096); v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return vec3(v)*(1./4294967295.); }
      float strands(float f,float h,out float tint){ vec3 q=vBind*f, i=floor(q), r=h33(i); tint=r.y; float t=h/(.45+.55*r.x); return t>1.?0.:smoothstep(0.,.18,(.64*(1.-t*t*.84))-length(fract(q)-.5-(r-.5)*.45)*.92); }`,
    f: {
      map_fragment: `${cut} if(vLen<.03) discard; float px=length(fwidth(vBind)), f=clamp(.62/max(px,1e-5),uDen,uDen*6.), lv=log2(f/uDen), f0=uDen*exp2(floor(lv)), ta, tb; float s=mix(strands(f0,vH,ta),strands(f0*2.,vH,tb),fract(lv)); float tint=mix(ta,tb,fract(lv));
        #ifdef ALPHA_TO_COVERAGE
          diffuseColor.a=smoothstep(.02,.62,s); if(diffuseColor.a<.05) discard;
        #else
          if(s<.34) discard;
        #endif`,
      color_fragment: 'diffuseColor.rgb*=mix(.45,1.18,vH)*(.90+.20*tint);',
      lights_fragment_end: '{ vec3 vv=normalize(vViewPosition), ld=normalize((viewMatrix*vec4(uSunDir,0.)).xyz); float rim=pow(1.-max(dot(vv,normal),0.),3.); reflectedLight.directDiffuse+=diffuseColor.rgb*uSunCol*rim*(.18+.8*pow(max(dot(-vv,ld),0.),2.))*vH*.6; reflectedLight.indirectDiffuse*=mix(.72,1.,vH); }',
    },
  });
  return { skin, fur };
}

const _v = new T.Vector3(), _m = new T.Matrix4(), _i = new T.Matrix4();
const soft = (d, max) => { const k = max * 0.92, s = max - k; return d < k ? d : k + s * (1 - Math.exp(-(d - k) / s)); };
const ang = (p, q) => Math.atan2(q[2] - p[2], q[1] - p[1]), dist = (p, q) => Math.hypot(q[1] - p[1], q[2] - p[2]);

// A walking, running animal whose paws stay planted while they carry weight
class Beast {
  constructor(scene, S, geo, scale = 1) {
    this.S = S; this.scale = scale; this.root = new T.Group(); this.root.rotation.order = 'YXZ'; this.root.scale.setScalar(scale); scene.add(this.root);
    const J = { ...S.J }; for (const [s, L] of [[1, 'L'], [-1, 'R']]) { ['arm', 'fore', 'hand'].forEach((n, i) => { J[n + L] = mir(S.front[i], s); }); ['leg', 'shin', 'foot'].forEach((n, i) => { J[n + L] = mir(S.hind[i], s); }); }
    this.b = {}; const bones = NAMES.map(n => (this.b[n] = new T.Bone()));
    for (const n of NAMES) { const p = PARENT[n] ? J[PARENT[n]] : [0, 0, 0]; this.b[n].position.set(...J[n].map((v, i) => v - p[i])); (PARENT[n] ? this.b[PARENT[n]] : this.root).add(this.b[n]); }
    this.rest = this.b.hips.position.clone(); this.root.updateMatrixWorld(true);
    this.u = { uShells: { value: 12 }, uJaw: { value: 0 } }; const m = materials(S, this.u), sk = new T.Skeleton(bones, NAMES.map(n => new T.Matrix4().makeTranslation(...J[n].map(v => -v))));
    this.skin = new T.SkinnedMesh(geo.skin, m.skin); const sg = geo.shell.clone(); for (const k in geo.shell.attributes) sg.attributes[k] = geo.shell.attributes[k]; this.fur = new T.SkinnedMesh(sg, m.fur);
    for (const x of [this.skin, this.fur]) { this.root.add(x); x.bind(sk, new T.Matrix4()); x.receiveShadow = true; x.frustumCulled = false; } this.skin.castShadow = true;
    const [ex, ey, ez] = S.eyes, h = J.head, add = (g, x, y, z) => { const e = new T.Mesh(g, dark); e.position.set(x - h[0], y - h[1], z - h[2]); this.b.head.add(e); };
    add(geo.eye, ex, ey, ez); add(geo.eye, -ex, ey, ez); add(geo.nose, ...S.nose);
    const m0 = S.mouth, gape = this.gape = new T.Group(), upper = new T.Mesh(geo.upper, ivory), lower = new T.Mesh(geo.lower, ivory), tongue = new T.Mesh(geo.tongue, pink); this.jawBone = new T.Group();
    this.jawBone.position.set(0, m0.hinge[0] - h[1], m0.hinge[1] - h[2]); upper.position.set(-h[0], -h[1], -h[2]); lower.position.set(0, -m0.hinge[0], -m0.hinge[1]); tongue.position.copy(lower.position); this.jawBone.add(lower, tongue); gape.add(upper, this.jawBone); this.b.head.add(gape);
    this.bitePoint = new T.Vector3(0, lip(S, m0.z[1]) - h[1] - 0.01, m0.z[1] - h[2] - 0.02); this.jaw = 0; this.strike = 0; this.reach = 0; this.swipe = 0;
    // Order of footfalls: a four-beat walk that gathers into a gallop
    this.legs = [['arm', 'fore', 'hand', 'L', 0.25, 0.52], ['arm', 'fore', 'hand', 'R', 0.75, 0.66], ['leg', 'shin', 'foot', 'L', 0, 0], ['leg', 'shin', 'foot', 'R', 0.5, 0.13]].map(([a, b, c, s, walk, run]) => {
      const pts = (a === 'leg' ? S.hind : S.front).map(v => mir(v, s === 'L' ? 1 : -1)), par = J[PARENT[a + s]];
      return { up: a + s, low: b + s, paw: c + s, hind: a === 'leg', walk, run, joint: pts[0].map((v, i) => v - par[i]), ground: pts[3], heel: [pts[2][1] - pts[3][1], pts[2][2] - pts[3][2]], L1: dist(pts[0], pts[1]), L2: dist(pts[1], pts[2]), a1: ang(pts[0], pts[1]), a2: ang(pts[1], pts[2]), side: Math.sign(wrap(ang(pts[0], pts[1]) - ang(pts[0], pts[2]))) };
    });
    this.c = Math.random(); this.t = Math.random() * 50; this.pace = 0; this.stand = 0; this.graze = 0; this.howl = 0; this.look = 0; this.planted = [];
  }
  lod(d, max) {
    this.root.visible = d < 190; const n = Math.round(clamp(max * 1.1 - d / this.scale * max * 0.022, 0, max)); this.fur.visible = n >= 4; this.fur.geometry.instanceCount = Math.min(n, 32); this.u.uShells.value = Math.max(n, 1);
  }
  animate(dt, s) {
    const b = this.b, S = this.S, sn = Math.sin, cs = Math.cos; this.t += dt; const t = this.t, v = s.speed / this.scale;
    this.pace += (v - this.pace) * damp(8, dt); for (const k of ['stand', 'graze', 'howl']) this[k] += ((s[k] ? 1 : 0) - this[k]) * damp(k === 'stand' ? 3 : 2.2, dt);
    this.jaw += ((s.jaw ?? 0) - this.jaw) * damp(s.jaw > this.jaw ? 14 : 26, dt); for (const k of ['strike', 'reach']) this[k] += ((s[k] ?? 0) - this[k]) * damp(12, dt); this.swipe = s.swipe ?? 0;
    this.u.uJaw.value = this.jaw; this.gape.visible = this.jaw > 0.04; this.jawBone.rotation.x = this.jaw * 0.62;
    this.look += (clamp(s.look ?? 0, -0.9, 0.9) - this.look) * damp(4, dt);
    const amp = smooth(0.05, 0.6, this.pace), run = smooth(...S.runAt, this.pace), stride = S.strideA + S.strideB * this.pace, st = smooth(0, 1, this.stand), four = 1 - st;
    if (amp > 0.01) this.c = (this.c + Math.max(v, 0.15) * dt / stride) % 1; const c = this.c;
    for (const n of NAMES) b[n].rotation.set(0, 0, 0); b.hips.position.copy(this.rest);
    const R = (n, x, y = 0, z = 0) => { const r = b[n].rotation; r.x += x; r.y += y; r.z += z; }, br = sn(t * 1.7), idle = 1 - amp, g = run * amp, w = (1 - run) * amp;
    // Walk: gentle sway and nod. Gallop: the back flexes and stretches with every bound
    b.hips.position.y += S.bob * (0.6 * sn(TAU * c * 2) * w + 1.7 * sn(TAU * (c - 0.10)) * g) - 0.02 * g + 0.004 * br * idle;
    R('hips', 0.11 * sn(TAU * (c + 0.28)) * g, 0.06 * sn(TAU * c) * w, 0.03 * cs(TAU * c) * w); R('spine', -0.13 * sn(TAU * (c + 0.18)) * g + 0.008 * br * idle, -0.05 * sn(TAU * c) * w); R('chest', -0.03 * sn(TAU * (c + 0.1)) * g, -0.05 * sn(TAU * (c - 0.1)) * w);
    R('neck', 0.05 * sn(TAU * c * 2) * w + 0.10 * sn(TAU * (c + 0.1)) * g + 0.30 * g, this.look * 0.5); R('head', -0.04 * sn(TAU * c * 2) * w - 0.24 * g, this.look * 0.6);
    R('tail1', 0.62 * g + 0.12 * w + 0.06 * br, 0.16 * sn(t * 1.3) * idle + 0.12 * sn(TAU * c) * w); R('tail2', 0.42 * g + 0.10 * w, 0.20 * sn(t * 1.3 - 0.8) * idle + 0.14 * sn(TAU * c - 0.8) * w);
    const gr = this.graze * four; R('neck', 0.85 * gr); R('head', (0.25 + 0.07 * sn(t * 2.6)) * gr); R('chest', 0.12 * gr);
    const ho = this.howl * four; R('neck', -0.50 * ho); R('head', -0.55 * ho);
    if (st > 0.001) { b.hips.position.y += 0.02 * st; b.hips.position.z += 0.05 * st; R('hips', -1.12 * st, 0, 0.03 * sn(t * 1.1) * st); R('spine', -0.10 * st); R('neck', 0.55 * st); R('head', 0.55 * st); for (const [L, q] of [['L', 1], ['R', -1]]) { R('arm' + L, (1.10 + 0.05 * sn(t * 1.4 + q)) * st, 0, 0.10 * q * st); R('fore' + L, -0.75 * st); R('hand' + L, 0.30 * st); } }
    // Attack: head down to snap, front paws thrown forward in a pounce, prey shaken from side to side
    const sh = s.shake ?? 0; R('neck', S.snap[0] * this.strike, sh * 0.30); R('head', S.snap[1] * this.strike - 0.12 * this.jaw, sh * 0.42, sh * 0.25); R('chest', 0, sh * 0.10);
    if (this.reach > 0.001) for (const L of ['L', 'R']) { R('arm' + L, -1.05 * this.reach); R('fore' + L, 0.25 * this.reach); R('hand' + L, -0.20 * this.reach); }
    if (this.swipe > 0) { const q = this.swipe, k = smooth(0, 0.3, q) * smooth(1, 0.8, q), sw = smooth(0.3, 0.7, q); R('chest', -0.16 * k, (0.35 - 0.7 * sw) * k); R('armR', -1.35 * k, 0, (-0.95 + 1.6 * sw) * k); R('foreR', (-0.75 + 0.7 * sw) * k); R('handR', (0.5 - 0.7 * sw) * k); }
    this.paws({ c, amp, run, stride, four });
  }
  paws({ c, amp, run, stride, four }) {
    const b = this.b, S = this.S; for (const n of ['hips', 'spine', 'chest']) b[n].updateMatrix(); _m.multiplyMatrices(b.hips.matrix, b.spine.matrix).multiply(b.chest.matrix);
    this.legs.forEach((l, i) => {
      const k = l.hind ? 1 : four * (1 - this.reach) * (l.up === 'armR' ? 1 - smooth(0, 0.3, this.swipe) * smooth(1, 0.8, this.swipe) : 1), M = l.hind ? b.hips.matrix : _m, duty = Math.min(lerp(0.64, 0.34, run), S.reach / stride), reach = duty * stride * amp, p = (((c - lerp(l.walk, l.run, run)) % 1) + 1) % 1;
      let z, y = 0, toe; const down = p < duty; this.planted[i] = down;
      if (down) { const q = p / duty; z = reach * (0.5 - q); toe = 0.6 * smooth(0.65, 1, q) * amp; }
      else { const q = (p - duty) / (1 - duty), e = q * q * (3 - 2 * q); z = reach * (e - 0.5); y = S.lift * lerp(0.8, 1.35, run) * sn01(q) * amp; toe = (lerp(0.6, 0, smooth(0, 0.6, q)) + 0.45 * sn01(q) * (1 - q)) * amp; }
      const ct = Math.cos(toe), sn = Math.sin(toe), hy = l.heel[0] * ct - l.heel[1] * sn, hz = l.heel[0] * sn + l.heel[1] * ct;
      _v.set(l.ground[0], y + hy, l.ground[2] + z + hz).applyMatrix4(_i.copy(M).invert());
      const ty = _v.y - l.joint[1], tz = _v.z - l.joint[2], D = soft(Math.max(Math.hypot(ty, tz), Math.abs(l.L1 - l.L2) + 0.03), l.L1 + l.L2 - 0.002), dir = Math.atan2(tz, ty);
      const a = dir + l.side * Math.acos(clamp((l.L1 * l.L1 + D * D - l.L2 * l.L2) / (2 * l.L1 * D), -1, 1)), lo = Math.atan2(D * Math.sin(dir) - l.L1 * Math.sin(a), D * Math.cos(dir) - l.L1 * Math.cos(a));
      const t1 = wrap(a - l.a1), t2 = wrap(lo - l.a2 - t1), e = M.elements, lean = Math.atan2(-e[9], e[10]);
      b[l.up].rotation.x += t1 * k; b[l.low].rotation.x += t2 * k; b[l.paw].rotation.x += wrap(toe - lean - t1 - t2) * k;
    });
  }
}
const sn01 = q => Math.sin(Math.PI * q);

// ─── Orcas ───────────────────────────────────────────────────────────────────
function orcaGeo() {
  const g = loft([[3.05, -0.06, 0.03, 0.03, 0.03], [2.88, -0.04, 0.30, 0.24, 0.22], [2.40, 0, 0.53, 0.49, 0.43], [1.65, 0, 0.72, 0.70, 0.62], [0.65, 0, 0.80, 0.82, 0.74], [-0.45, 0, 0.70, 0.72, 0.64], [-1.5, 0.02, 0.43, 0.47, 0.42], [-2.3, 0.04, 0.20, 0.26, 0.24], [-2.85, 0.05, 0.09, 0.11, 0.10], [-3.05, 0.05, 0.05, 0.04, 0.04]], 56, 14);
  paint(g, () => [1, 1, 1]); const black = [0, 0, 0];   // white marks the body, which the shader patterns
  const k = m => paint(m, () => black), parts = [g, k(blade([0, 0.66, 0.42], [0, 1, 0], [0, 0, -1], [1, 0, 0], [[0, 0, 0.52, 0.09], [0.35, 0.10, 0.40, 0.06], [0.78, 0.27, 0.25, 0.035], [1.12, 0.42, 0.12, 0.016], [1.28, 0.52, 0.02, 0.004]], 14))];
  for (const q of [1, -1]) parts.push(k(blade([q * 0.52, -0.34, 1.50], [q * 0.86, -0.42, -0.30], [0, 0, -1], [0, 1, 0], [[0, 0, 0.22, 0.08], [0.35, 0.05, 0.33, 0.06], [0.75, 0.14, 0.35, 0.045], [1.08, 0.22, 0.24, 0.025], [1.25, 0.27, 0.04, 0.006]], 14)),
    k(blade([0, 0.05, -2.78], [q * 0.94, 0, -0.34], [0, 0, -1], [0, 1, 0], [[0, 0, 0.24, 0.07], [0.35, 0.05, 0.27, 0.045], [0.75, 0.17, 0.19, 0.024], [1.05, 0.33, 0.06, 0.008], [1.12, 0.38, 0.015, 0.003]], 14)), paint(new T.SphereGeometry(0.035, 10, 8).translate(q * 0.485, 0.03, 2.42), () => black));
  return T.mergeGeometries(parts.map(m => { const h = m.index ? m : T.mergeVertices(m); for (const a of Object.keys(h.attributes)) if (!['position', 'normal', 'color'].includes(a)) h.deleteAttribute(a); return h; }));
}
// Whales and dolphins beat their tails up and down, unlike fish
function orcaMaterial(u) {
  return patch(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.46, side: T.DoubleSide }), {
    key: 'orca', uniforms: { ...u, uTime: U.uTime, uNoise: U.uNoise }, vPars: 'uniform float uPhase,uAmp; varying vec3 vBind,vWp;',
    v: { begin_vertex: 'vBind=position; float tz=clamp((1.4-position.z)/4.5,0.,1.); transformed.y+=sin(uPhase+position.z*.75)*tz*tz*uAmp;', project_vertex: 'vWp=(modelMatrix*vec4(transformed,1.)).xyz;' },
    fPars: `varying vec3 vBind,vWp; uniform sampler2D uNoise; uniform float uTime; ${CAUSTIC_GLSL}`,
    // White chin, belly and flank patches, the oval behind the eye, and a grey saddle
    f: { color_fragment: `{ vec3 q=vBind; float e=max(fwidth(q.y)+fwidth(q.z),.006), body=step(.5,vColor.r);
      float belly=smoothstep(e,-e,q.y+.30-.12*smoothstep(1.3,2.3,q.z)+.24*smoothstep(1.9,1.2,q.z)*smoothstep(-.2,.8,q.z))*smoothstep(-1.8-e,-1.8+e,q.z);
      float lobe=smoothstep(e,-e,q.y-.12+abs(q.z+1.2)*.44+.10*sin(q.z*2.6))*smoothstep(-.45+e,-.45-e,q.z);
      vec2 o=vec2(q.z-2.02,q.y-.19); o=vec2(o.x+o.y*.3,o.y+o.x*.16)/vec2(.36,.125); float r=length(o), er=fwidth(r)+.02, eye=smoothstep(1.+er,1.-er,r)*step(.18,abs(q.x));
      float saddle=smoothstep(.36,.50,q.y+.06*sin(q.z*7.))*smoothstep(.10,-.10,q.z)*smoothstep(-1.15,-.80,q.z-(q.y-.5)*.6);
      vec3 c=mix(vec3(.011,.012,.015),vec3(.17,.18,.19),saddle); c=mix(c,vec3(.72,.73,.72),max(max(belly,lobe),eye));
      diffuseColor.rgb=mix(vec3(.011,.012,.015),c,body)*(1.+caustic(vWp)*1.6*step(0.,(viewMatrix*vec4(0.,1.,0.,0.)).y)); }` },
  });
}
const ROUTE = [[60, 232], [122, 292], [70, 395], [-60, 425], [-172, 360], [-205, 262], [-215, 178], [-168, 214], [-70, 246]];

// ─── Everyone ────────────────────────────────────────────────────────────────
const BEARS = [[112, 62], [132, -132], [-150, -60]], PACK = [-138, 6];
const landOk = (x, z) => W.heightAt(x, z) > 0.6 && W.normalUp(x, z) > 0.80 && W.surfaceAt(x, z) - W.heightAt(x, z) < 0.35;
function nearLand(x, z) { for (let r = 0; r < 60; r += 2) for (let a = 0; a < 12; a++) { const q = x + Math.cos(a * 0.524) * r, w = z + Math.sin(a * 0.524) * r; if (landOk(q, w) && W.normalUp(q, w) > 0.9) return [q, w]; } return [x, z]; }

export class BigAnimals {
  constructor(scene) {
    const rng = mkRng(4242), wolf = build(WOLF), bear = build(BEAR); this.t = 0;
    const land = (S, geo, x, z, scale, o) => { const [hx, hz] = nearLand(x, z); return { o: new Beast(scene, S, geo, scale), home: [hx, hz], x: hx, z: hz, y: W.heightAt(hx, hz), yaw: rng() * 6, speed: 0, state: 'roam', wait: rng() * 4, tx: hx, tz: hz, rest: 0, near: 0, tm: 0, pitch: 0, ...o }; };
    this.bears = BEARS.map(([x, z], i) => land(BEAR, bear, x, z, [1.12, 1.0, 1.06][i], { r: 0.62, roam: 24 }));
    this.wolves = [0, 1, 2, 3].map(i => land(WOLF, wolf, PACK[0] + (i % 2) * 5, PACK[1] + (i >> 1) * 5, [1.12, 1.0, 1.04, 0.94][i], { r: 0.34, roam: 30, i }));
    this.pack = { state: 'roam', rest: 0, tm: 0, howl: 25 };
    const og = orcaGeo(); this.pod = { x: ROUTE[0][0], z: ROUTE[0][1], yaw: 1, leg: 1, met: 0, call: 5 };
    this.orcas = [[0, 0, 1], [-5.5, -4, 0.90], [5.5, -5.5, 0.88], [-2.6, -9, 0.52]].map(([ox, oz, s], i) => {
      const u = { uPhase: { value: i * 2 }, uAmp: { value: 0.35 } }, m = new T.Mesh(og, orcaMaterial(u)); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; m.rotation.order = 'YXZ'; m.scale.setScalar(s); scene.add(m);
      return { m, u, ox, oz, s, x: ROUTE[0][0] + ox, y: -3, z: ROUTE[0][1] + oz, yaw: 1, speed: 3, breath: 3 + i * 2.5, leap: 14 + i * 9, vy: 0, air: false, pitch: 0, roll: 0, wasUp: false };
    });
  }
  get threat() {
    if (this.hunting || [...this.bears, ...this.wolves].some(a => a.act)) return 2; return this.pack.state === 'follow' || this.bears.some(b => b.state === 'watch') ? 1 : 0;
  }
  get hunting() { return this.pack.state === 'chase' || this.bears.some(b => b.state === 'chase'); }

  // Walk towards a point, steering round water, cliffs, rocks and trees
  walk(a, dt, tx, tz, sp, turnRate = 2.2) {
    const want = Math.atan2(tx - a.x, tz - a.z), off = angDiff(want, a.yaw); a.avoid = Math.max(0, (a.avoid ?? 0) - dt);
    a.yaw += (a.avoid > 0 ? a.dir * 1.6 : clamp(off * 2.5, -turnRate, turnRate)) * dt; const go = sp * (Math.abs(off) > 1.4 && a.avoid <= 0 ? 0.45 : 1);
    a.speed += (go - a.speed) * damp(sp > a.speed ? 2.2 : 4, dt); if (a.speed < 0.02) a.speed = 0; if (!a.speed) return;
    const s = Math.sin(a.yaw), c = Math.cos(a.yaw), look = 0.9 * a.o.scale + a.speed * 0.25; if (!landOk(a.x + s * look, a.z + c * look)) { if (a.avoid <= 0) a.dir = landOk(a.x + Math.sin(a.yaw + 0.9) * look * 1.5, a.z + Math.cos(a.yaw + 0.9) * look * 1.5) ? 1 : -1; a.avoid = 0.5; a.speed = Math.min(a.speed, 1.2); }
    const q = { x: a.x + s * a.speed * dt, y: a.y, z: a.z + c * a.speed * dt }; W.pushOut(q, a.r); if (landOk(q.x, q.z) || !landOk(a.x, a.z)) { a.x = q.x; a.z = q.z; } else a.speed *= 0.8;
  }
  roam(a, dt, sp, d) {
    a.wait -= dt; if (a.wait > 0) { a.speed += (0 - a.speed) * damp(3, dt); return; }
    this.walk(a, dt, a.tx, a.tz, sp); a.go = (a.go ?? 0) + dt;
    if (Math.hypot(a.tx - a.x, a.tz - a.z) < 1.5 || a.go > 16) { a.go = 0; a.wait = 3 + Math.random() * 7; for (let i = 0; i < 12; i++) { const r = Math.random() * a.roam, q = Math.random() * 6.283, x = a.home[0] + Math.cos(q) * r, z = a.home[1] + Math.sin(q) * r; if (landOk(x, z)) { a.tx = x; a.tz = z; break; } } }
  }
  place(a, dt, p, s) {
    const d = Math.hypot(a.x - p.cx, a.z - p.cz); a.o.lod(d, Math.round((p.fur ?? 16) * 0.9)); a.y += (W.heightAt(a.x, a.z) - a.y) * damp(14, dt); if (!a.o.root.visible) return;
    const L = 0.45 * a.o.scale, sn = Math.sin(a.yaw), cs = Math.cos(a.yaw), slope = s.stand ? 0 : -Math.atan2(W.heightAt(a.x + sn * L, a.z + cs * L) - W.heightAt(a.x - sn * L, a.z - cs * L), 2 * L);
    a.pitch += (slope - a.pitch) * damp(6, dt); a.o.root.position.set(a.x, a.y + (a.hop ?? 0), a.z); a.o.root.rotation.set(a.pitch + (a.tip ?? 0), a.yaw, 0); a.o.animate(dt, { speed: a.speed, look: s.face ? angDiff(Math.atan2(p.x - a.x, p.z - a.z), a.yaw) : 0, ...s });
  }

  // Where the teeth are, in the world
  teethAt(a) { const h = a.o.b.head; h.updateWorldMatrix(true, false); return _v.copy(a.o.bitePoint).applyMatrix4(h.matrixWorld); }

  // One wolf has hold; the others stand clear
  grab(w) { for (const o of this.wolves) if (o !== w && o.act) { o.act = null; o.hop = o.tip = 0; o.speed = 0; } w.act = { bite: true, t: 0 }; this.pack.state = 'roam'; this.pack.rest = 14; }

  // Clamp on, lift, shake, then let go: wolves toss the otter, bears finish with a swipe of the paw
  maul(a, dt, p, hooks, kind) {
    a.act.t += dt; const { t } = a.act, bear = kind === 'bear', hold = bear ? 1.15 : 0.95, end = hold + (bear ? 0.5 : 0.15); a.speed = 0; a.hop = Math.max(0, (a.hop ?? 0) - dt * 2.5); a.tip = (a.tip ?? 0) * (1 - damp(10, dt));
    const holding = t < hold && !a.act.lost, shake = holding ? Math.sin(t * 20) * smooth(0.12, 0.3, t) * smooth(hold, hold - 0.15, t) : 0;
    this.place(a, dt, p, { jaw: holding ? 0.38 : 0, strike: holding ? smooth(0.3, 0, t) * 0.9 + 0.1 : 0.2, shake, swipe: bear ? clamp((t - hold + 0.22) / 0.6, 0, 1) : 0 });
    if (holding) { const m = this.teethAt(a); if (!hooks.hold(m.x, m.y - 0.20, m.z, a.yaw, shake, dt, true)) a.act.lost = true; }
    else if (!a.act.done) { a.act.done = true; if (!a.act.lost) hooks.release(a.yaw, true); }
    if (t > end) { a.act = null; a.hop = a.tip = 0; }
  }

  update(dt, p, hooks, busy) {
    this.t += dt; const foot = !p.swim && !p.safe && !p.calm;

    // ── Bears amble and forage. Come close and one stands up to look; stay close and it charges
    for (const b of this.bears) {
      const d = Math.hypot(p.x - b.x, p.z - b.z), out = Math.hypot(b.x - b.home[0], b.z - b.home[1]); b.rest -= dt; b.tm -= dt; if (b.act) { this.maul(b, dt, p, hooks, 'bear'); continue; }
      if (b.state === 'roam') {
        this.roam(b, dt, b.rest > 0 ? 1.7 : 0.95, d); b.near = 0;
        if (foot && d < 14 && b.rest < 0 && !busy) { b.state = 'watch'; hooks.warn('bear'); }
      } else if (b.state === 'watch') {
        b.speed += (0 - b.speed) * damp(4, dt); b.yaw += clamp(angDiff(Math.atan2(p.x - b.x, p.z - b.z), b.yaw) * 2, -1.6, 1.6) * dt; b.near = Math.max(0, b.near + (d < 8 ? dt : -dt));
        if (!foot || d > 18) { b.state = 'roam'; b.rest = 4; b.wait = 1; } else if (b.near > 2.6 && !busy) { b.state = 'chase'; b.tm = 9; hooks.sound('bear'); }
      } else {
        this.walk(b, dt, p.x, p.z, 6.2, 3); const hit = d < 1.75 * b.o.scale && Math.abs(angDiff(Math.atan2(p.x - b.x, p.z - b.z), b.yaw)) < 0.6 && Math.abs(p.y - b.y) < 1.2 && hooks.hit('bear', b.x, b.z);
        if (hit) b.act = { t: 0 };
        if (hit || b.tm < 0 || !foot || out > 60) { b.state = 'roam'; b.rest = 14; b.wait = 0; b.tx = b.home[0]; b.tz = b.home[1]; }
      }
      this.place(b, dt, p, { stand: b.state === 'watch', graze: b.state === 'roam' && b.wait > 1.2 && b.speed < 0.3, face: b.state !== 'roam', jaw: b.state === 'chase' ? smooth(7, 3, d) : 0, strike: b.state === 'chase' ? smooth(5, 2, d) : 0 });
    }

    // ── Wolves travel together. They circle for a moment, then the nearest two attack together
    const k = this.pack, lead = this.wolves[0], pd = Math.min(...this.wolves.map(w => Math.hypot(p.x - w.x, p.z - w.z))), away = Math.hypot(p.x - lead.home[0], p.z - lead.home[1]); k.rest -= dt; k.tm -= dt;
    if (k.state === 'roam' && foot && pd < 24 && away < 65 && k.rest < 0 && !busy) { k.state = 'follow'; k.tm = 3.5; hooks.warn('wolf'); }
    else if (k.state !== 'roam' && (!foot || pd > 30 || away > 85)) { k.state = 'roam'; k.rest = 12; }
    else if (k.state === 'follow' && k.tm < 0) { if (busy) k.tm = 2; else { k.state = 'chase'; k.tm = 12; const q = w => Math.hypot(p.x - w.x, p.z - w.z); k.who = [...this.wolves].sort((a, b) => q(a) - q(b)).slice(0, 2); } }
    else if (k.state === 'chase' && k.tm < 0) { k.state = 'roam'; k.rest = 14; }
    k.howl -= dt; if (k.howl < 0 && k.state === 'roam') { k.howl = p.day ? 70 : 32; k.sing = 4; if (Math.hypot(p.x - lead.x, p.z - lead.z) < 160) hooks.sound('wolf'); } k.sing = Math.max(0, (k.sing ?? 0) - dt);
    for (const w of this.wolves) {
      const d = Math.hypot(p.x - w.x, p.z - w.z); w.cool = (w.cool ?? 0) - dt;
      if (w.act?.bite) { this.maul(w, dt, p, hooks, 'wolf'); continue; }
      if (w.act) {   // in mid pounce
        w.act.t += dt; const q = w.act.t / 0.42, v = 8.2 * dt, x = w.x + Math.sin(w.yaw) * v, z = w.z + Math.cos(w.yaw) * v; if (landOk(x, z) && d > 0.7) { w.x = x; w.z = z; } w.speed = 5; w.hop = 0.55 * Math.sin(Math.PI * Math.min(q, 1)); w.tip = -0.38 * Math.cos(Math.PI * Math.min(q, 1));
        this.place(w, dt, p, { jaw: 1, strike: 0.75, reach: q < 0.85 ? 1 : 0 });
        if (d < 1.15 && Math.abs(p.y - w.y) < 1.2 && hooks.hit('wolf', w.x, w.z)) { this.grab(w); } else if (q >= 1) { w.act = null; w.hop = w.tip = 0; w.cool = 1.6; w.speed = 2; }
        continue;
      }
      if (k.state === 'roam') {
        if (k.sing > 0) w.speed += (0 - w.speed) * damp(4, dt);
        else if (k.rest > 8) this.walk(w, dt, w.home[0], w.home[1], Math.hypot(w.x - w.home[0], w.z - w.home[1]) > 4 ? 3.6 : 0);
        else if (w === lead) this.roam(w, dt, 1.45); else { const a = w.i * 2.1, tx = lead.x + Math.cos(a) * 4.5, tz = lead.z + Math.sin(a) * 4.5, q = Math.hypot(tx - w.x, tz - w.z); if (q > 3.5) w.move = 1; if (q < 1) w.move = 0; if (w.move) this.walk(w, dt, tx, tz, q > 9 ? 3 : 1.6); else w.speed += (0 - w.speed) * damp(4, dt); }
      } else if (k.state === 'chase' && k.who.includes(w)) {
        this.walk(w, dt, p.x, p.z, 6.4, 3.4); if (d < 3.4 && d > 1 && w.cool < 0 && Math.abs(angDiff(Math.atan2(p.x - w.x, p.z - w.z), w.yaw)) < 0.35) { w.act = { t: 0 }; if (d < 40) hooks.sound('snarl'); }
        else if (d < 1 && Math.abs(p.y - w.y) < 1 && hooks.hit('wolf', w.x, w.z)) this.grab(w);
      } else {
        const a = Math.atan2(w.x - p.x, w.z - p.z) + (w.i % 2 ? 0.35 : -0.35), tx = p.x + Math.sin(a) * 8, tz = p.z + Math.cos(a) * 8; if (Math.hypot(tx - w.x, tz - w.z) > 1.2) this.walk(w, dt, tx, tz, d > 11 ? 4 : 2); else w.speed += (0 - w.speed) * damp(4, dt);
        if (w.speed < 0.4) w.yaw += clamp(angDiff(Math.atan2(p.x - w.x, p.z - w.z), w.yaw) * 2, -2, 2) * dt;
      }
      for (const o of this.wolves) if (o !== w) { const x = w.x - o.x, z = w.z - o.z, q = Math.hypot(x, z), room = o.act?.bite ? 3.4 : 1.3, push = (room - q) * dt * (o.act?.bite ? 5 : 2); if (q < room && q > 0.01 && landOk(w.x + x / q * 0.1, w.z + z / q * 0.1)) { w.x += x / q * push; w.z += z / q * push; } }
      if (this.wolves.some(o => o.act?.bite)) { const x = w.x - p.cx, z = w.z - p.cz, q = Math.hypot(x, z) || 1; if (q < 3.5 && landOk(w.x + x / q * 0.1, w.z + z / q * 0.1)) { w.x += x / q * dt * 7; w.z += z / q * dt * 7; } }   // out of the camera's way
      this.place(w, dt, p, { howl: k.sing > 0 && w.speed < 0.5, graze: k.state === 'roam' && w.i === 3 && w.speed < 0.2 && !k.sing, face: k.state !== 'roam', jaw: k.state === 'chase' && k.who.includes(w) ? smooth(9, 4, d) * 0.6 : 0 });
    }
    this.swimPod(dt, p, hooks);
  }

  // ── Orcas cruise the south sea, come up to breathe, leap now and then, and swim along with an otter
  swimPod(dt, p, hooks) {
    const o = this.pod, dp = Math.hypot(p.x - o.x, p.z - o.z), friend = p.swim && !p.safe && p.depth > 7 && dp < 45; let [tx, tz] = ROUTE[o.leg];
    if (Math.hypot(tx - o.x, tz - o.z) < 22) o.leg = (o.leg + 1) % ROUTE.length;
    o.met -= dt; o.call -= dt; if (friend) { o.pal = (o.pal ?? 0) + dt; if (o.met < 0) hooks.meet('orca'); o.met = 120; } else o.pal = 0;
    if (o.call < 0 && dp < 70) { o.call = 9 + Math.random() * 10; hooks.sound('orca'); }
    // For a while the pod turns to swim alongside, then carries on with its journey
    let sp = 3.1; if (friend && o.pal < 40) { const side = Math.sin(this.t * 0.15) > 0 ? 1 : -1, ax = p.x + Math.sin(p.yaw) * 5 + Math.cos(p.yaw) * 7 * side, az = p.z + Math.cos(p.yaw) * 5 - Math.sin(p.yaw) * 7 * side; if (W.heightAt(ax, az) < -7) { tx = ax; tz = az; sp = clamp(1.6 + Math.hypot(tx - o.x, tz - o.z) * 0.28, 1.6, 6.5); } }
    o.yaw += clamp(angDiff(Math.atan2(tx - o.x, tz - o.z), o.yaw) * 1.2, -0.55, 0.55) * dt; o.sp = (o.sp ?? 3) + (sp - (o.sp ?? 3)) * damp(1, dt);
    const nx = o.x + Math.sin(o.yaw) * o.sp * dt, nz = o.z + Math.cos(o.yaw) * o.sp * dt; if (W.heightAt(nx, nz) < -6) { o.x = nx; o.z = nz; } else { o.yaw += dt * 1.2; const [hx, hz] = ROUTE[o.leg], l = Math.hypot(hx - o.x, hz - o.z) || 1; o.x += (hx - o.x) / l * dt * 2; o.z += (hz - o.z) / l * dt * 2; }
    const sn = Math.sin(o.yaw), cs = Math.cos(o.yaw);
    for (const w of this.orcas) {
      let gx = o.x + w.ox * cs + w.oz * sn, gz = o.z - w.ox * sn + w.oz * cs; const px = w.x - p.x, pz = w.z - p.z, pd = Math.hypot(px, pz); if (p.swim && pd < 5 && pd > 0.01) { gx = w.x + px / pd * 6; gz = w.z + pz / pd * 6; }   // never bump into anyone
      const far = Math.hypot(gx - w.x, gz - w.z), v = clamp(o.sp + (far - 2) * 0.35, 0.8, 7.5); w.speed += (v - w.speed) * damp(1.4, dt);
      const aim = Math.atan2(gx + sn * 6 - w.x, gz + cs * 6 - w.z), turn = clamp(angDiff(aim, w.yaw) * 1.3, -0.9, 0.9); if (!w.air) w.yaw += turn * dt;
      const x = w.x + Math.sin(w.yaw) * w.speed * dt, z = w.z + Math.cos(w.yaw) * w.speed * dt, floor = W.heightAt(x, z); if (floor < -4) { w.x = x; w.z = z; }
      const oy = w.y; w.breath -= dt; w.leap -= dt;
      if (w.air) { w.vy -= 9.8 * dt; w.y += w.vy * dt; if (w.y < -1.2 && w.vy < 0) { w.air = false; w.leap = 26 + Math.random() * 30; } }
      else {
        const wait = w.breath > 0, up = -0.62 * w.s; let ty = wait ? -3.2 + Math.sin(this.t * 0.35 + w.ox) * 1.1 : up + 0.25;   // the back rolls through the surface
        if (friend && wait) ty = Math.min(p.y - 0.4, -1.6) + Math.sin(this.t * 0.4 + w.ox) * 0.7; ty = Math.max(ty, floor + 1.4);
        w.vy += (clamp((ty - w.y) * 0.9, -1.6, 1.6) - w.vy) * damp(2, dt); w.y += w.vy * dt; if (!wait && w.y > up - 0.05) { w.breath = 9 + Math.random() * 7; hooks.spout(w.x + Math.sin(w.yaw) * 1.5 * w.s, w.y + 0.75 * w.s, w.z + Math.cos(w.yaw) * 1.5 * w.s, w.s); }
        if (w.leap < 0 && floor < -8 && pd < 130 && pd > 9) { w.air = true; w.vy = 9.2 * Math.sqrt(0.6 + 0.4 * w.s); w.y = Math.max(w.y, -1.5); w.speed = 6; w.roll0 = Math.random() < 0.5 ? 1 : -1; } else if (w.leap < 0) w.leap = 5;
      }
      if ((oy < 0) !== (w.y < 0) && w.air) hooks.splash(w.x, w.z, 0, 3.2 * w.s);
      const pitch = w.air ? -Math.atan2(w.vy, 6) : -Math.atan2(w.vy, w.speed + 1.5); w.pitch += (pitch - w.pitch) * damp(w.air ? 5 : 2.5, dt); w.roll += ((w.air ? 0.9 * w.roll0 : -turn * 0.3) - w.roll) * damp(w.air ? 1.6 : 2.5, dt);
      w.u.uPhase.value += dt * (1.6 + w.speed * 0.75); w.u.uAmp.value += ((w.air ? 0.25 : 0.30 + w.speed * 0.05) - w.u.uAmp.value) * damp(3, dt);
      w.m.position.set(w.x, w.y, w.z); w.m.rotation.set(w.pitch, w.yaw, w.roll); w.m.visible = Math.hypot(w.x - p.cx, w.z - p.cz) < 230;
    }
  }
}
