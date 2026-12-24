// The otters: one sculpted, skinned body shared by everybody, covered in shell fur,
// with fully procedural animation for running, swimming, diving and floating.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { U, patch } from './shared.js?v=11';
import { sculpt } from './sculpt.js?v=11';
import { clamp, lerp, damp, smooth } from './noise.js?v=11';
import { handGeometry, mouthGeometry, gesture, FACES, reach, palmTurn, contactSpots } from './pose.js?v=11';

export const COATS = [
  { id: 'brown', name: 'Brown', back: '#64452f', belly: '#c4a27c' },
  { id: 'gray', name: 'Gray', back: '#6c6a68', belly: '#c9c4bc' },
  { id: 'golden', name: 'Golden', back: '#9a6c34', belly: '#e6cb96' },
  { id: 'dark', name: 'Dark', back: '#38241a', belly: '#8d684c' },
  { id: 'snow', name: 'Snowy', back: '#b9ae9e', belly: '#efe8dc' },
];

// Bind pose, facing +z, feet on y = 0
const J = {
  hips: [0, 0.235, -0.27], spine: [0, 0.255, -0.07], chest: [0, 0.25, 0.13], neck: [0, 0.29, 0.27], head: [0, 0.365, 0.385],
  tail1: [0, 0.215, -0.42], tail2: [0, 0.165, -0.60], tail3: [0, 0.12, -0.78],
  armL: [0.085, 0.19, 0.15], foreL: [0.105, 0.105, 0.125], handL: [0.108, 0.03, 0.155],
  armR: [-0.085, 0.19, 0.15], foreR: [-0.105, 0.105, 0.125], handR: [-0.108, 0.03, 0.155],
  legL: [0.085, 0.19, -0.27], shinL: [0.118, 0.115, -0.205], footL: [0.122, 0.035, -0.285],
  legR: [-0.085, 0.19, -0.27], shinR: [-0.118, 0.115, -0.205], footR: [-0.122, 0.035, -0.285],
};
const PARENT = { spine: 'hips', chest: 'spine', neck: 'chest', head: 'neck', tail1: 'hips', tail2: 'tail1', tail3: 'tail2', armL: 'chest', foreL: 'armL', handL: 'foreL', armR: 'chest', foreR: 'armR', handR: 'foreR', legL: 'hips', shinL: 'legL', footL: 'shinL', legR: 'hips', shinR: 'legR', footR: 'shinR' };
const NAMES = Object.keys(J), B = Object.fromEntries(NAMES.map((n, i) => [n, i]));

function bodyPrims() {
  const p = [
    { chain: [[0, 0.105, -0.95, 0.010, B.tail3, 0.62], [0, 0.120, -0.78, 0.033, B.tail3, 0.68], [0, 0.162, -0.61, 0.052, B.tail2, 0.78], [0, 0.203, -0.46, 0.080, B.tail1, 0.9], [0, 0.228, -0.32, 0.118, B.hips, 1],
      [0, 0.244, -0.18, 0.131, B.hips, 1], [0, 0.246, -0.04, 0.130, B.spine, 1], [0, 0.243, 0.10, 0.120, B.chest, 1], [0, 0.268, 0.22, 0.102, B.chest, 1], [0, 0.312, 0.315, 0.087, B.neck, 1], [0, 0.360, 0.395, 0.080, B.head, 1]], k: 0.05 },
    // Head: broad flat skull, puffy whisker pads, small rounded ears
    { a: [0, 0.383, 0.408], e: [0.087, 0.070, 0.092], bone: B.head, k: 0.04 },
    { a: [0, 0.392, 0.44], b: [0, 0.372, 0.50], r1: 0.046, r2: 0.028, bone: B.head, k: 0.03 },
    { a: [0.052, 0.356, 0.432], e: [0.042, 0.038, 0.050], bone: B.head, k: 0.03 }, { a: [-0.052, 0.356, 0.432], e: [0.042, 0.038, 0.050], bone: B.head, k: 0.03 },
    { a: [0.021, 0.352, 0.500], e: [0.031, 0.026, 0.031], bone: B.head, k: 0.012 }, { a: [-0.021, 0.352, 0.500], e: [0.031, 0.026, 0.031], bone: B.head, k: 0.012 },
    { a: [0, 0.329, 0.483], e: [0.028, 0.018, 0.034], bone: B.head, k: 0.014 },
    { a: [0.040, 0.396, 0.478], e: [0.0185, 0.0165, 0.013], bone: B.head, k: 0.012, cut: 1 }, { a: [-0.040, 0.396, 0.478], e: [0.0185, 0.0165, 0.013], bone: B.head, k: 0.012, cut: 1 },
    { a: [0.077, 0.424, 0.385], e: [0.021, 0.022, 0.010], bone: B.head, k: 0.012 }, { a: [-0.077, 0.424, 0.385], e: [0.021, 0.022, 0.010], bone: B.head, k: 0.012 },
  ];
  for (const [s, L] of [[1, 'L'], [-1, 'R']]) {
    const m = v => [v[0] * s, v[1], v[2]];
    p.push(
      { a: m([0.070, 0.215, 0.14]), b: J['fore' + L], r1: 0.062, r2: 0.040, bone: B['arm' + L], k: 0.035 },
      { a: J['fore' + L], b: J['hand' + L], r1: 0.037, r2: 0.0215, bone: B['fore' + L], k: 0.02 },
      { a: m([0.109, 0.022, 0.168]), e: [0.017, 0.009, 0.014], bone: B['hand' + L], k: 0.010 },   // the hands themselves are in pose.js
      { a: m([0.070, 0.20, -0.28]), b: J['shin' + L], r1: 0.088, r2: 0.056, bone: B['leg' + L], k: 0.04 },
      { a: J['shin' + L], b: J['foot' + L], r1: 0.050, r2: 0.028, bone: B['shin' + L], k: 0.025 },
      { a: m([0.126, 0.018, -0.235]), e: [0.040, 0.014, 0.066], bone: B['foot' + L], k: 0.018 },
    );
    for (let t = 0; t < 5; t++) {
      const q = (t - 2) / 2;
      p.push({ a: m([0.126 + q * 0.024, 0.013, -0.20]), b: m([0.126 + q * 0.040, 0.009, -0.150 - Math.abs(q) * 0.014]), r1: 0.010, r2: 0.0078, bone: B['foot' + L], k: 0.010 });
    }
  }
  return p;
}

// Per-vertex colouring and fur length
function furData(g) {
  const p = g.attributes.position, n = g.attributes.normal, a = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(p.getX(i)), y = p.getY(i), z = p.getZ(i), ny = n.getY(i);
    // Pale face, throat and belly
    let pale = smooth(0.15, -0.65, ny) * smooth(-0.42, -0.2, z) * (z < 0.3 ? smooth(0.05, 0.13, y) : 1);
    if (z > 0.30) pale = Math.max(pale, smooth(0.392, 0.352, y + (0.48 - z) * 0.28) * smooth(0.29, 0.40, z) * 0.95);
    pale = Math.max(pale, smooth(0.012, 0.0, Math.hypot(x - 0.040, y - 0.407, (z - 0.478) * 0.6) - 0.014) * 0.6);
    // Fur length: plush body, short face, bare paws, nose and eye sockets
    let len = 1;
    if (z > 0.33) len = lerp(0.72, 0.17, smooth(0.36, 0.49, z));
    if (y < 0.12 && z > -0.36) len *= lerp(0.12, 1, smooth(0.02, 0.12, y));
    if (z < -0.6) len *= 0.8;
    if (z > 0.08 && z < 0.26 && y < 0.07) len *= smooth(0.040, 0.066, y);
    const eye = Math.hypot(x - 0.040, y - 0.396, z - 0.482); len *= smooth(0.016, 0.034, eye);
    const ear = Math.hypot(x - 0.077, y - 0.428, z - 0.385); len *= lerp(0.28, 1, smooth(0.018, 0.034, ear));
    const nose = Math.hypot(x, (y - 0.374) * 1.2, z - 0.525); len *= smooth(0.010, 0.026, nose);
    let bare = Math.max(smooth(0.030, 0.012, y) * (z > -0.36 ? 1 : 0), smooth(0.024, 0.016, eye), smooth(0.021, 0.012, nose));
    if (z > 0.08 && z < 0.26) bare = Math.max(bare, smooth(0.062, 0.040, y));
    const ao = clamp(0.55 + 0.45 * smooth(0.02, 0.22, y + (ny > 0 ? 0.12 : 0)), 0, 1) * (ear < 0.02 && n.getZ(i) > 0.3 ? 0.55 : 1);
    a.set([pale, len, bare, ao], i * 4);
  }
  g.setAttribute('aFur', new T.BufferAttribute(a, 4));
  g.computeBoundingSphere(); g.boundingSphere.radius *= 1.6;
  return g;
}

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const g = furData(sculpt(bodyPrims(), 0.0125, { sigma: 0.02, bones: NAMES.length }));
  const coarse = furData(sculpt(bodyPrims(), 0.0195, { sigma: 0.02, bones: NAMES.length }));   // fur shells need far fewer triangles
  const shell = new T.InstancedBufferGeometry();
  for (const k in coarse.attributes) shell.setAttribute(k, coarse.attributes[k]);
  shell.setIndex(coarse.index); shell.boundingSphere = coarse.boundingSphere;
  shell.setAttribute('aShell', new T.InstancedBufferAttribute(new Float32Array(Array.from({ length: 40 }, (_, i) => i)), 1));

  // Face details, attached to the head bone
  const eye = new T.SphereGeometry(0.0152, 24, 16), nose = new T.SphereGeometry(1, 18, 12);
  { const q = nose.attributes.position; for (let i = 0; i < q.count; i++) { const x = q.getX(i), y = q.getY(i), z = q.getZ(i); const nos = Math.exp(-((Math.abs(x) - 0.5) ** 2 + (y + 0.12) ** 2) * 22) * (z > 0 ? 0.42 : 0); q.setXYZ(i, x * 0.0185 * (1 + y * 0.28), y * 0.0125, z * 0.0125 * (1 - nos)); } nose.computeVertexNormals(); }
  const wp = [], wi = [];
  for (const s of [-1, 1]) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
    const o = new T.Vector3(s * (0.024 + c * 0.0062), 0.362 - r * 0.0085, 0.522 - c * 0.0075), d = new T.Vector3(s * (0.75 + c * 0.1), 0.12 - r * 0.24, 0.45 - c * 0.17).normalize(), L = 0.062 + c * 0.014, base = wp.length / 3;
    for (let k = 0; k <= 6; k++) { const t = k / 6, w = 0.00062 * (1 - t * 0.85), q = o.clone().addScaledVector(d, L * t); q.y -= t * t * 0.020; wp.push(q.x, q.y - w, q.z, q.x, q.y + w, q.z, q.x, q.y, q.z + w * 1.5); if (k) for (let e = 0; e < 3; e++) { const A = base + (k - 1) * 3, f = (e + 1) % 3; wi.push(A + e, A + f, A + 3 + e, A + f, A + 3 + f, A + 3 + e); } }
  }
  const whisk = new T.BufferGeometry(); whisk.setAttribute('position', new T.Float32BufferAttribute(wp, 3)); whisk.setIndex(wi); whisk.computeVertexNormals();
  // Eyelids: half a shell each, hinged across the middle of the eye
  const lid = new T.SphereGeometry(0.0166, 22, 9, 0, Math.PI * 2, 0, Math.PI / 2), lid2 = lid.clone().rotateX(Math.PI);
  return (SHARED = {
    skin: g, shell, eye, nose, whisk, lid, lid2, hands: [handGeometry(1), handGeometry(-1)], mouth: mouthGeometry(g), mouthMat: new T.MeshStandardMaterial({ color: 0x1d100b, roughness: 0.6 }),
    eyeMat: new T.MeshPhysicalMaterial({ color: 0x0d0704, roughness: 0.22, specularIntensity: 0.35, clearcoat: 0.45, clearcoatRoughness: 0.04 }),
    noseMat: new T.MeshStandardMaterial({ color: 0x15100e, roughness: 0.32 }),
    whiskMat: new T.MeshStandardMaterial({ color: 0xe8dfd0, roughness: 0.5 }),
  });
}

const COMMON_V = 'attribute vec4 aFur; varying vec4 vFur; varying vec3 vBind;';
function furMaterials(coat, u) {
  const cols = { uBack: { value: new T.Color(coat.back) }, uBelly: { value: new T.Color(coat.belly) } };
  const colour = `
    vec3 furCol(float h){ float mot=texture2D(uNoise,vBind.xz*2.3+vBind.y).r-.5; float pale=smoothstep(.12,.88,vFur.x+mot*.35); vec3 c=mix(uBack,uBelly,pale); c*=.88+mot*.5; 
      c*=mix(.46,1.10,h); c=mix(c,c*vec3(1.12,1.10,1.02)+.010,smoothstep(.72,1.,h)*.5); c*=mix(1.,.46,uWet); return c*vFur.w; }`;
  const uni = { ...cols, ...u, uNoise: U.uNoise, uSunDir: U.uSunDir, uSunCol: U.uSunCol };
  const bare = () => patch(new T.MeshStandardMaterial({ roughness: 0.62 }), {
    key: 'otter-skin', uniforms: uni, vPars: COMMON_V, v: { begin_vertex: 'vFur=aFur; vBind=position;' },
    fPars: `varying vec4 vFur; varying vec3 vBind; uniform vec3 uBack,uBelly; uniform float uWet; uniform sampler2D uNoise; ${colour}`,
    f: { map_fragment: 'vec3 fc=furCol(.25); vec3 sk=mix(uBack*.32,vec3(.055,.040,.036),.65); diffuseColor.rgb=mix(fc,sk,vFur.z);', roughnessmap_fragment: 'roughnessFactor=mix(mix(.8,.5,uWet),.42,vFur.z);' },
  });
  const skin = bare(), paw = bare(), lid = new T.MeshStandardMaterial({ color: cols.uBack.value.clone().multiplyScalar(0.62), roughness: 0.8 });   // hands are not skinned, so they need a copy of their own
  const fur = patch(new T.MeshStandardMaterial({ roughness: 0.7, alphaToCoverage: true }), {
    key: 'otter-fur', uniforms: uni,
    vPars: COMMON_V + 'attribute float aShell; varying float vH; uniform float uShells,uLen,uWet; uniform vec3 uDrag;',
    v: {
      begin_vertex: `vFur=aFur; vBind=position; float h=(aShell+1.)/uShells; vH=h;
        vec3 comb=vec3(sign(position.x)*.10,-.42,-1.); if(position.z>.42) comb=vec3(sign(position.x)*.6,-.15,-1.); if(abs(position.x)>.085&&position.y<.16) comb=vec3(0.,-1.,-.25);
        comb-=normal*dot(comb,normal); float L=uLen*aFur.y*mix(1.,.55,uWet); vec3 dir=normal*(h-.32*h*h)+(comb*(.95+uWet*.5)+uDrag)*h*h*.80; transformed+=dir*L;`,
    },
    fPars: `varying vec4 vFur; varying vec3 vBind; varying float vH; uniform vec3 uBack,uBelly,uSunDir,uSunCol; uniform float uWet,uShells; uniform sampler2D uNoise; ${colour}
      vec3 h33(vec3 p){ uvec3 v=uvec3(ivec3(p)+4096); v=v*1664525u+1013904223u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; return vec3(v)*(1./4294967295.); }
      // Strand coverage: each cell of a fine lattice over the skin grows one hair
      float strands(float f,float h){ vec3 q=vBind*f, i=floor(q), r=h33(i); vec3 d=fract(q)-.5-(r-.5)*.45; float tall=.42+.58*r.x; float t=h/tall; return t>1.?0.:smoothstep(0.,.18,(.62*(1.-t*t*.86))-length(d)*.92); }`,
    f: {
      map_fragment: `if(vFur.y<.02) discard; float px=length(fwidth(vBind)); float f=clamp(.62/max(px,1e-5),110.,620.); float lv=log2(f/110.); float f0=110.*exp2(floor(lv)); 
        float s=mix(strands(f0,vH),strands(f0*2.,vH),fract(lv)); if(uWet>.01) s=mix(s,s*smoothstep(.15,.5,strands(75.,vH*.9)+.25*(1.-vH)),uWet*.85);
        
        #ifdef ALPHA_TO_COVERAGE
          diffuseColor.a=smoothstep(.02,.62,s); if(diffuseColor.a<.05) discard;
        #else
          if(s<.34) discard;
        #endif
        diffuseColor.rgb=mix(furCol(vH),vec3(.055,.040,.036),vFur.z);`,
      roughnessmap_fragment: 'roughnessFactor=mix(.74,.34,uWet);',
      normal_fragment_maps: 'vec3 jn=h33(floor(vBind*260.))-.5; normal=normalize(normal+jn*.26*smoothstep(.004,.0008,length(fwidth(vBind))));',
      lights_fragment_end: `{ vec3 vv=normalize(vViewPosition), ld=normalize((viewMatrix*vec4(uSunDir,0.)).xyz); float rim=pow(1.-max(dot(vv,normal),0.),3.); reflectedLight.directDiffuse+=diffuseColor.rgb*uSunCol*rim*(.20+.9*pow(max(dot(-vv,ld),0.),2.))*vH*.7; reflectedLight.indirectDiffuse*=mix(.72,1.,vH); }`,
    },
  });
  return { skin, fur, paw, lid };
}

const vec = a => new T.Vector3(...a), off = (a, b) => vec(J[a]).sub(vec(J[b]));
const LIMBS = [['L', 1], ['R', -1]].map(([L, s], i) => ({ L, s, o: i * 10, arm: off('arm' + L, 'chest'), a1: off('fore' + L, 'arm' + L), a2: off('hand' + L, 'fore' + L), elbow: new T.Vector3(s, 0.25, -0.55), leg: off('leg' + L, 'hips'), l1: off('shin' + L, 'leg' + L), l2: off('foot' + L, 'shin' + L), knee: new T.Vector3() }));
const _hq = new T.Quaternion(), _t = new T.Vector3(), _s = new T.Vector3(), _iq = new T.Quaternion();
const _q = new T.Quaternion(), _v = new T.Vector3(), _e = new T.Euler(), _chest = new T.Matrix4(), _inv = new T.Matrix4();
const TAU = Math.PI * 2, wrap = a => a - TAU * Math.round(a / TAU);

// Ease into full stretch so a knee never snaps straight
const soft = (d, max) => { const k = max * 0.91, s = max - k; return d < k ? d : k + s * (1 - Math.exp(-(d - k) / s)); };

// Leg geometry, and when each paw is mid-step: diagonal pairs at a trot, front pair then
// hind pair at a bound (each slightly staggered)
const LEGS = [['arm', 'fore', 'hand', 'L', 0.13, 0.27], ['arm', 'fore', 'hand', 'R', 0.63, 0.36], ['leg', 'shin', 'foot', 'L', 0.63, 0.78], ['leg', 'shin', 'foot', 'R', 1.13, 0.85]].map(([up, low, paw, s, trot, bound], i) => {
  const A = J[up + s], K = J[low + s], F = J[paw + s], P = J[PARENT[up + s]], ang = (p, q) => Math.atan2(q[2] - p[2], q[1] - p[1]), len = (p, q) => Math.hypot(q[1] - p[1], q[2] - p[2]);
  const L1 = len(A, K), L2 = len(K, F), hind = up === 'leg';
  return { i, hind, up: up + s, low: low + s, paw: paw + s, trot, bound, rest: F, joint: A.map((v, k) => v - P[k]), L1, L2, a1: ang(A, K), a2: ang(K, F), side: Math.sign(wrap(ang(A, K) - ang(A, F))), min: 0.07, max: (L1 + L2) * 0.995, toe: hind ? 0.10 : 0.055 };
});

export class Otter {
  constructor(scene, { coat = COATS[0], size = 1, headScale = 1 } = {}) {
    const S = shared();
    this.root = new T.Group(); this.size = size; this.root.scale.setScalar(size); scene.add(this.root);
    this.tilt = new T.Group(); this.root.add(this.tilt);
    this.b = {}; const bones = NAMES.map(n => { const b = new T.Bone(); this.b[n] = b; return b; });
    for (const n of NAMES) { const p = PARENT[n] ? J[PARENT[n]] : [0, 0, 0], q = J[n]; this.b[n].position.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]); if (PARENT[n]) this.b[PARENT[n]].add(this.b[n]); }
    this.b.head.scale.setScalar(headScale);
    this.rest = this.b.hips.position.clone();
    this.tilt.add(this.b.hips); this.tilt.updateMatrixWorld(true);
    this.u = { uWet: { value: 0 }, uShells: { value: 20 }, uLen: { value: 0.0165 }, uDrag: { value: new T.Vector3() } };
    const m = this.mats = furMaterials(coat, this.u);
    // Bind in the group's local space
    const inv = NAMES.map(n => new T.Matrix4().makeTranslation(-J[n][0], -J[n][1], -J[n][2]));
    const sk = new T.Skeleton(bones, inv);
    this.skin = new T.SkinnedMesh(S.skin, m.skin); this.fur = new T.SkinnedMesh(S.shell.clone(), m.fur);
    this.fur.geometry.instanceCount = 20;
    for (const k in S.shell.attributes) this.fur.geometry.attributes[k] = S.shell.attributes[k];
    for (const x of [this.skin, this.fur]) { this.tilt.add(x); x.bind(sk, new T.Matrix4()); x.receiveShadow = true; x.frustumCulled = false; }
    this.skin.castShadow = true;
    const face = new T.Group(); face.position.set(-J.head[0], -J.head[1], -J.head[2]); this.b.head.add(face);
    this.eyes = [1, -1].map(s => { const e = new T.Mesh(S.eye, S.eyeMat); e.position.set(s * 0.0405, 0.3955, 0.4765); face.add(e); return e; });
    this.lids = [1, -1].map(s => [S.lid, S.lid2].map(g => { const l = new T.Mesh(g, m.lid); l.position.set(s * 0.0405, 0.3955, 0.4765); l.rotation.order = 'ZXY'; face.add(l); return l; }));
    this.mouth = new T.Mesh(S.mouth, S.mouthMat); face.add(this.mouth); this.face = { ...FACES.calm }; this.small = [...this.lids.flat(), this.mouth];
    this.hands = ['L', 'R'].map((L, i) => { const h = new T.Mesh(S.hands[i], m.paw), j = J['hand' + L]; h.position.set(-j[0], -j[1], -j[2]); h.castShadow = h.receiveShadow = true; this.b['hand' + L].add(h); return h; });
    this.spots = contactSpots(); this.tilt.add(this.spots); this.g = gesture('rest', 0, new Float32Array(25)); this.gt = new Float32Array(25);
    const nose = new T.Mesh(S.nose, S.noseMat); nose.position.set(0, 0.3745, 0.5245); face.add(nose, new T.Mesh(S.whisk, S.whiskMat));
    this.t = Math.random() * 50; this.stroke = Math.random() * 6; this.cycle = Math.random(); this.pace = 0; this.strideLen = 1; this.paw = [1, 1, 1, 1]; this.w = { swim: 0, dive: 0, float: 0, run: 0, sit: 0, dance: 0, air: 0, lie: 0 };
    this.lookYaw = 0; this.lookPitch = 0; this.pitch = 0; this.roll = 0; this.blink = 2; this.shells = 20;
  }

  setCoat(c) { for (const m of [this.mats.skin, this.mats.fur]) { m.userData = {}; } this.u.uBackRef = null; this.disposeMats(); const m = this.mats = furMaterials(c, this.u); this.skin.material = m.skin; this.fur.material = m.fur; for (const h of this.hands) h.material = m.paw; for (const l of this.lids.flat()) l.material = m.lid; }
  disposeMats() { for (const k in this.mats) this.mats[k].dispose(); }

  // Fewer fur shells further away; none in the far distance
  lod(dist, max) {
    const n = Math.round(clamp(max * 1.25 - dist / this.size * max * 0.045, 0, max));
    this.root.visible = dist < 260; const close = dist < 45; for (const m of this.small) m.visible = close; this.close = close;
    this.fur.visible = n >= 4; this.fur.geometry.instanceCount = n; this.u.uShells.value = Math.max(n, 1);
  }

  // Advance the stride so the ground covered per cycle always matches the real speed.
  // Speeds and lengths are in body units (this.size scales them back up).
  gait(dt, u, weight) {
    this.pace += (u - this.pace) * damp(10, dt);
    const amp = smooth(0.08, 0.7, this.pace), g = amp * weight, stride = 0.28 + 0.22 * this.pace;
    this.strideLen = stride * this.size;
    if (amp > 0.01) this.cycle = (this.cycle + Math.max(u, 0.25) * dt / stride) % 1;
    if (g < 0.01) return null;
    const bound = smooth(1.8, 3.4, this.pace);
    return { c: this.cycle, g, stride, bound: bound * g, trot: (1 - bound) * g, mix: bound, amp };
  }

  // Put each paw on its path (planted and moving back with the ground, or lifted and
  // swinging forward), then bend the two leg joints to reach it.
  placePaws({ c, g, stride, mix, amp }) {
    const b = this.b; this.tilt.updateWorldMatrix(false, false);
    b.hips.updateMatrix(); b.spine.updateMatrix(); b.chest.updateMatrix();
    _chest.multiplyMatrices(b.hips.matrix, b.spine.matrix).multiply(b.chest.matrix);
    for (const l of LEGS) {
      const M = l.hind ? b.hips.matrix : _chest, reach = (l.hind ? 0.27 : 0.23) * lerp(0.8, 1, mix) * amp;
      const duty = clamp(reach / stride, 0.08, 0.68), at = lerp(l.trot, l.bound, mix) - duty / 2, p = (((c - at) % 1) + 1) % 1;
      const mid = l.rest[2] + (l.hind ? 0.045 : 0.02) * mix;
      let z, y = 0, toe = 0;
      if (p < duty) {
        const q = p / duty; z = reach * (0.5 - q); toe = 0.75 * smooth(0.6, 1, q) * amp;   // heel peels off last
      } else {
        const q = (p - duty) / (1 - duty), e = -0.30 * reach * (1 - duty) / duty * 0.5;   // follow through, reach, then pull back to meet the ground
        const q2 = q * q, q3 = q2 * q; z = reach * (4 * q3 * -0.5 + 6 * q2 * 0.5 - 0.5) + clamp(e, -0.12, 0) * ((q3 - 2 * q2 + q) + (q3 - q2));
        const up = Math.sin(Math.PI * Math.pow(q, 0.8)); y = (l.hind ? lerp(0.040, 0.055, mix) : lerp(0.040, 0.058, mix)) * up * amp;
        toe = (lerp(0.75, 0, smooth(0, 0.6, q)) + 0.30 * up * (1 - q) - 0.22 * smooth(0.6, 0.9, q) * (1 - smooth(0.9, 1, q))) * amp;
      }
      _v.set(l.rest[0], l.rest[1] + Math.max(y, l.toe * Math.sin(Math.max(0, toe))), mid + z);
      this.paw[l.i] = p < duty ? 1 : 0;
      _inv.copy(M).invert(); _v.applyMatrix4(_inv);
      // The shoulder blade glides with the paw
      const joint = l.joint, glide = l.hind ? 0 : clamp(z * 0.28, -0.035, 0.035) * g; b[l.up].position.z = joint[2] + glide;
      const ty = _v.y - joint[1], tz = _v.z - joint[2] - glide, D = soft(Math.max(Math.hypot(ty, tz), l.min), l.max), dir = Math.atan2(tz, ty);
      const a = dir + l.side * Math.acos(clamp((l.L1 * l.L1 + D * D - l.L2 * l.L2) / (2 * l.L1 * D), -1, 1));
      const ky = l.L1 * Math.cos(a), kz = l.L1 * Math.sin(a), lo = Math.atan2(D * Math.sin(dir) - kz, D * Math.cos(dir) - ky);
      const t1 = wrap(a - l.a1), t2 = wrap(lo - l.a2 - t1), e = M.elements, lean = Math.atan2(-e[9], e[10]);
      b[l.up].rotation.x += t1 * g; b[l.low].rotation.x += t2 * g; b[l.paw].rotation.x += (toe - lean - t1 - t2) * g;
    }
  }

  // Hands and feet when upright, floating or asleep. The arms go wherever the gesture puts them and
  // the feet stay flat on the ground.
  limbs(w, stand) {
    const b = this.b, g = this.g; if (stand > 0.01) b.hips.updateMatrix();
    LIMBS.forEach((l, i) => {
      const arm = b['arm' + l.L]; arm.position.copy(l.arm);
      if (w > 0.01) {
        _t.set(g[l.o], g[l.o + 1], g[l.o + 2]); _s.copy(l.arm); const far = _t.distanceTo(_s) - 0.158; if (far > 0) { _s.lerp(_t, Math.min(far, 0.045) / (far + 0.158)); arm.position.lerp(_s, w); }   // the shoulder follows a long reach
        reach(arm, b['fore' + l.L], b['hand' + l.L], _s, l.a1, l.a2, _t, l.elbow, palmTurn(g, l.o + 3, _hq), w);
      }
      this.hands[i].morphTargetInfluences[0] = g[l.o + 9] * w;
      if (stand > 0.01) {
        const lie = this.w.lie; _iq.copy(b.hips.quaternion).invert(); _t.set(l.s * lerp(0.112, 0.128, lie), 0.036, b.hips.position.z + lerp(0.050, 0.050, lie)).applyMatrix4(_inv.copy(b.hips.matrix).invert());
        l.knee.set(l.s * 0.75, 0.35, 1).applyQuaternion(_iq); _hq.setFromAxisAngle(_v.set(0, 1, 0), l.s * lerp(0.30, 0.5, lie)).premultiply(_iq); reach(b['leg' + l.L], b['shin' + l.L], b['foot' + l.L], l.leg, l.l1, l.l2, _t, l.knee, _hq, stand);
      }
    });
  }
  expression(dt, name, t) {
    const f = this.face, to = FACES[name] ?? FACES.calm, k = damp(6, dt); for (const q in f) f[q] += (to[q] - f[q]) * k;
    this.blink -= dt; if (this.blink < 0) this.blink = 1.5 + Math.random() * 4.5; const shut = this.blink < 0.13 ? 1 : 0, up = lerp(-1.12, 0.80, clamp(Math.max(f.lid, shut), 0, 1)), low = lerp(1.15, 0.05, clamp(Math.max(f.low, shut * 0.6), 0, 1));
    this.lids.forEach(([a, b], i) => { const s = i ? -1 : 1; a.rotation.set(up, 0, -s * f.slant * 0.9); b.rotation.set(low, 0, s * f.low * 0.18); });
    for (const e of this.eyes) e.scale.setScalar(f.wide); for (const l of this.lids.flat()) l.scale.setScalar(Math.max(1, f.wide * 0.99));
    const m = this.mouth.morphTargetInfluences; m[0] = Math.max(0, f.smile); m[1] = Math.max(0, -f.smile);
  }

  // s: { speed, swim, dive, float, air, dance, sit, lie, pitch, roll, turn, vy, look:[yaw,pitch], wet, eat, gest, face }
  animate(dt, s) {
    const w = this.w, b = this.b, k = damp(7, dt), kf = damp(3, dt);
    this.t += dt; const t = this.t;
    w.swim += ((s.swim ? 1 : 0) - w.swim) * k; w.dive += ((s.dive ? 1 : 0) - w.dive) * k; w.float += ((s.float ? 1 : 0) - w.float) * kf;
    w.sit += ((s.sit ? 1 : 0) - w.sit) * kf; w.lie += ((s.lie ? 1 : 0) - w.lie) * damp(2.2, dt); w.dance += ((s.dance ? 1 : 0) - w.dance) * kf; w.air += ((s.air ? 1 : 0) - w.air) * damp(12, dt);
    w.run += (clamp(s.speed / 6.5, 0, 1.25) - w.run) * damp(9, dt);
    this.lookYaw += ((s.look?.[0] ?? 0) - this.lookYaw) * damp(5, dt); this.lookPitch += ((s.look?.[1] ?? 0) - this.lookPitch) * damp(5, dt);
    this.turn = (this.turn ?? 0) + (clamp(s.turn ?? 0, -1, 1) - (this.turn ?? 0)) * damp(6, dt);
    this.u.uWet.value += ((s.wet ? 1 : 0) - this.u.uWet.value) * damp(s.wet ? 4 : 0.10, dt);
    const land = 1 - w.swim, run = w.run, amp = Math.min(run * 1.6, 1);
        const sn = Math.sin, cs = Math.cos;
    const idle = land * (1 - amp);
    const breath = sn(t * 2.1) * 0.5 + 0.5;
    for (const n of NAMES) b[n].rotation.set(0, 0, 0);
    b.hips.position.copy(this.rest);
    const R = (n, x, y = 0, z = 0) => { const r = b[n].rotation; r.x += x; r.y += y; r.z += z; };

    // Idle: breathing, tail sway, weight shift
    R('spine', -0.015 * breath * idle); R('chest', 0.02 * breath * idle, sn(t * 0.5) * 0.03 * idle);
    R('tail1', 0, sn(t * 0.9) * 0.16 * idle); R('tail2', 0, sn(t * 0.9 - 0.7) * 0.22 * idle); R('tail3', 0, sn(t * 0.9 - 1.4) * 0.26 * idle);

    // Walking and bounding: the body moves here, the paws are placed at the end
    const gait = this.gait(dt, s.speed / this.size, land * (1 - w.air) * (1 - Math.max(w.sit, w.dance, w.lie)));
    if (gait) {
      const { c, trot, bound } = gait, zf = cs(TAU * (c - 0.13)), zh = cs(TAU * (c - 0.63));
      // Trot: hips and shoulders swing with the legs, the spine snakes between them
      R('hips', 0, -zh * 0.12 * trot, 0.05 * zh * trot); R('spine', 0, (zh - zf) * 0.09 * trot); R('chest', 0, -zf * 0.04 * trot, -0.05 * zh * trot); R('neck', 0, zf * 0.06 * trot);
      R('tail1', 0, -zh * 0.14 * trot); R('tail2', 0, -cs(TAU * (c - 0.74)) * 0.22 * trot); R('tail3', 0, -cs(TAU * (c - 0.85)) * 0.28 * trot);
      b.hips.position.y += (-0.012 + 0.006 * cs(2 * TAU * (c - 0.38))) * trot;
      // Bound: the back arches as the hind feet swing under, and stretches out to reach with the front
      const x = cs(TAU * (c - 0.05)) * 0.85 - 0.30, nod = sn(TAU * (c - 0.05)) * 0.035;
      R('hips', (0.27 * x + nod) * bound); R('spine', -0.42 * x * bound); R('chest', -0.10 * x * bound); R('neck', (0.12 * x - nod * 0.6 - 0.04) * bound); R('head', (0.13 * x - nod * 0.4) * bound);
      b.hips.position.y += (-0.004 + 0.016 * cs(2 * TAU * (c - 0.04))) * bound; b.hips.position.z -= 0.012 * x * bound;
      // The tail streams out behind for balance, so cancel most of the hip pitch
      R('tail1', (0.13 * cs(TAU * (c - 0.28)) + 0.06 - (0.27 * x + nod) * 0.95) * bound); R('tail2', (0.16 * cs(TAU * (c - 0.42)) + 0.02) * bound); R('tail3', (0.18 * cs(TAU * (c - 0.56)) + 0.04) * bound);
    }
    // Mid-air stretch
    if (w.air > 0.01 && w.swim < 0.9) {
      const a = w.air * land, up = clamp((s.vy ?? 0) / 6, -1, 1);
      for (const L of ['L', 'R']) { R('arm' + L, -0.9 * a); R('fore' + L, 0.2 * a); R('leg' + L, 0.8 * a); R('shin' + L, 0.4 * a); }
      R('spine', -0.10 * a); R('head', 0.15 * up * a); R('tail1', 0.25 * up * a); R('tail2', 0.2 * up * a);
    }
    // Swimming. Slowly, an otter dog-paddles with all four paws. At speed or under water the
    // whole body and tail ripple up and down in one wave running back to the tail tip, both
    // webbed hind feet kick together, and the front paws tuck in against the chest.
    if (w.swim > 0.01) {
      const m = w.swim * (1 - w.float), v = this.pace, fast = Math.max(smooth(1.2, 3.2, v), w.dive), d = w.dive * m, sf = (1 - w.dive) * m;
      this.stroke += TAU * dt * lerp(0.95, 0.65 + 0.2 * Math.min(v, 9), fast); const q = this.stroke;
      const a = fast * m * lerp(0.45, 1, smooth(0.5, 4.5, v)), slow = (1 - fast) * m;
      const Y = z => { const n = (0.385 - z) / 1.335; return a * (0.016 + 0.080 * n + 0.095 * n * n) * sn(q + 4.2 * z); }, tilt = (z1, z2) => -Math.atan2(Y(z1) - Y(z2), z1 - z2);
      const hp = tilt(-0.07, -0.27), sp = tilt(0.13, -0.07), ch = tilt(0.27, 0.13), nk = tilt(0.385, 0.27), t1 = tilt(-0.42, -0.60), t2 = tilt(-0.60, -0.78), t3 = tilt(-0.78, -0.95);
      b.hips.position.y += Y(-0.27);
      R('hips', hp, 0.07 * sn(q) * slow); R('spine', sp - hp, -0.10 * sn(q) * slow); R('chest', ch - sp); R('neck', nk - ch + 0.30 * d - lerp(0.34, 0.20, fast) * sf); R('head', -0.85 * nk - 0.22 * d + 0.16 * sf);
      R('tail1', t1 - hp + 0.16 * m, -0.12 * sn(q - 0.6) * slow); R('tail2', t2 - t1 + 0.10 * m, -0.18 * sn(q - 1.4) * slow); R('tail3', t3 - t2, -0.20 * sn(q - 2.2) * slow);
      const kick = sn(q + 0.6), swing = -cs(q + 0.6), kf = fast * m * lerp(0.35, 1, smooth(0.3, 3, v)), hold = fast * m;
      for (const [L, sd] of [['L', 1], ['R', -1]]) {
        R('leg' + L, 0.98 * hold + 0.42 * swing * kf, 0, 0.14 * sd * hold); R('shin' + L, 0.40 * hold - 0.32 * kick * kf); R('foot' + L, 0.85 * hold - 0.32 * kick * kf);
        R('arm' + L, 1.12 * hold, 0, -0.10 * sd * hold); R('fore' + L, 0.32 * hold); R('hand' + L, 0.55 * hold);
        const f = q + (sd > 0 ? 0 : Math.PI), h = f + Math.PI, pf = sn(f), ph2 = sn(h);   // front and opposite hind paw stroke together
        R('arm' + L, (-0.22 - 0.60 * cs(f)) * slow, 0, 0.08 * sd * slow); R('fore' + L, -0.85 * Math.max(0, -pf) * slow); R('hand' + L, (0.70 + 0.35 * Math.max(0, -pf)) * slow);
        R('leg' + L, (0.55 - 0.50 * cs(h)) * slow, 0, 0.12 * sd * slow); R('shin' + L, (0.45 - 0.38 * ph2) * slow); R('foot' + L, (0.85 - 0.20 * ph2) * slow);
      }
    }
    // Floating on the back, paws on the chest — the classic otter rest
    if (w.float > 0.01) {
      const f = w.float;
      R('neck', 0.52 * f); R('head', 0.42 * f, sn(t * 0.4) * 0.25 * f); R('spine', 0.10 * f); R('chest', 0.08 * f);
      for (const [L, sd] of [['L', 1], ['R', -1]]) {
        R('leg' + L, (0.5 + 0.10 * sn(t * 1.3 + sd)) * f, 0, 0.42 * sd * f); R('foot' + L, -0.55 * f);
      }
      R('tail1', 0.10 * f, sn(t * 0.7) * 0.22 * f); R('tail2', 0, sn(t * 0.7 - 0.8) * 0.25 * f);
    }
    // What the hands and head are up to
    { const want = gesture(w.dance > 0.5 ? 'dance' : w.lie > 0.5 || s.lie ? 'pillow' : s.eat ? 'eat' : s.gest ?? 'rest', t, this.gt), kg = damp(11, dt), g = this.g; for (let i = 0; i < 25; i++) g[i] += (want[i] - g[i]) * kg; }
    // Curled up asleep
    if (w.lie > 0.01) {
      const l = w.lie, br = sn(t * 1.25) * 0.5 + 0.5; b.hips.position.y -= 0.102 * l; R('hips', 0.02 * l, 0, 0.10 * l); R('spine', (0.02 - 0.02 * br) * l, 0.52 * l); R('chest', 0.06 * l, 0.55 * l); R('neck', 0.50 * l, 0.62 * l); R('head', -0.22 * l, 0.42 * l, 0.14 * l);
      R('tail1', -0.04 * l, -0.75 * l); R('tail2', 0.02 * l, -0.85 * l); R('tail3', 0, -0.75 * l);
    }
    // Sitting up on the haunches (waiting, waving, dancing)
    const up = Math.max(w.sit, w.dance) * (1 - w.lie);
    if (up > 0.01) {
      const d = w.dance, bt = t * 7.5;
      b.hips.position.y -= 0.075 * up; b.hips.position.z += 0.05 * up;
      R('hips', -0.95 * up, sn(bt * 0.5) * 0.25 * d, sn(bt * 0.5) * 0.12 * d); R('spine', -0.20 * up, 0, -sn(bt * 0.5) * 0.14 * d); R('chest', -0.02 * up); R('neck', 0.52 * up); R('head', 0.55 * up + 0.12 * sn(bt) * d, 0, 0.18 * sn(bt * 0.5) * d);
      const g = this.g; R('spine', g[23] * up); R('neck', g[20] * 0.5 * up, g[21] * 0.45 * up); R('head', g[20] * 0.5 * up, g[21] * 0.55 * up, g[22] * up);
      R('tail1', 1.02 * up); R('tail2', 0.10 * up, 0.25 * sn(t * 1.4) * up);
      b.hips.position.y += Math.abs(sn(bt * 0.5)) * (0.05 * d + 0.030 * g[24] * up * (1 - d));
    }
    // Steering bend and gaze
    const tr = this.turn;
    R('chest', 0, tr * 0.18); R('neck', this.lookPitch * -0.35, tr * 0.16 + this.lookYaw * 0.45); R('head', this.lookPitch * -0.55, this.lookYaw * 0.5); R('spine', 0, tr * 0.12); R('tail1', 0, -tr * 0.25); R('tail2', 0, -tr * 0.3); R('tail3', 0, -tr * 0.3);

    this.limbs(Math.max(up, w.float, w.lie), Math.max(up, w.lie)); if (gait) this.placePaws(gait);

    // Spots under the paws and the body, measured from where the bones have ended up
    const dry = 1 - Math.max(w.swim, w.float); this.spots.visible = !!this.close && dry > 0.5;
    if (this.spots.visible) {
      const spot = (i, x, y, z, rx, rz) => { const k = clamp(1 - y / 0.10, 0, 1) * dry * (1 - w.air); this.spots.setMatrixAt(i, _inv.makeScale(rx * k + 1e-5, 1, rz * k + 1e-5).setPosition(x, 0.009, z)); };
      b.hips.updateMatrix(); b.spine.updateMatrix(); b.chest.updateMatrix(); _chest.multiplyMatrices(b.hips.matrix, b.spine.matrix).multiply(b.chest.matrix);
      LEGS.forEach((l, i) => { b[l.up].updateMatrix(); b[l.low].updateMatrix(); _v.copy(b[l.paw].position).applyMatrix4(b[l.low].matrix).applyMatrix4(b[l.up].matrix).applyMatrix4(l.hind ? b.hips.matrix : _chest); spot(i, _v.x, Math.max(0, _v.y - 0.034), _v.z + (l.hind ? 0.045 : 0.022), l.hind ? 0.125 : 0.110, l.hind ? 0.165 : 0.125); });
      const by = b.hips.position.y - 0.125; spot(4, 0, Math.max(0, by) * 0.55, b.hips.position.z + 0.10 * w.lie, lerp(0.17, 0.27, w.lie), lerp(0.20, 0.42, w.lie)); this.spots.instanceMatrix.needsUpdate = true;
    }
    this.pitch += ((s.pitch ?? 0) - this.pitch) * damp(9, dt); this.roll += ((s.roll ?? 0) - this.roll) * damp(7, dt);
    // Rolling belly-up pivots around the middle of the body
    const fl = w.float * Math.PI, c = 0.21;
    _q.setFromEuler(_e.set(this.pitch, 0, this.roll + fl, 'YXZ')); this.tilt.quaternion.copy(_q);
    const pv = c * Math.max(w.swim, w.float); _v.set(0, pv, 0).applyQuaternion(_q); this.tilt.position.set(-_v.x, pv - _v.y, -_v.z);

    this.expression(dt, s.face, t);
    this.u.uDrag.value.set(0, 0, -clamp(s.speed, 0, 9) * 0.05);
  }
}
