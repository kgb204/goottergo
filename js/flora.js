// Trees, rocks, grass, ferns, flowers, kelp and driftwood.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { U, patch } from './shared.js?v=11';
import { CAUSTIC_GLSL } from './terrain.js?v=11';
import { mkRng, noise3, noise2, clamp, smooth } from './noise.js?v=11';
import * as W from './world.js?v=11';

const M = new T.Matrix4(), Q = new T.Quaternion(), E = new T.Euler(), P = new T.Vector3(), S = new T.Vector3();

// ─── Geometry helpers ────────────────────────────────────────────────────────
class Builder {
  constructor() { this.p = []; this.n = []; this.u = []; this.i = []; this.c = []; }
  v(x, y, z, nx, ny, nz, u, v, c = 1) { this.p.push(x, y, z); this.n.push(nx, ny, nz); this.u.push(u, v); this.c.push(c, c, c); return this.p.length / 3 - 1; }
  // Card strip along a path of points, `side` is the half-width vector
  strip(pts, side, normal, u0 = 0, u1 = 1, along = 'v', shade = null) {
    let a, b;
    pts.forEach((q, k) => {
      const t = k / (pts.length - 1), n = normal(q, t), w = side(t), c = shade ? shade(t) : 1;
      const uv = along === 'v' ? [[u0, t], [u1, t]] : [[t, 0], [t, 1]];
      const l = this.v(q.x - w.x, q.y - w.y, q.z - w.z, n.x, n.y, n.z, ...uv[0], c);
      const r = this.v(q.x + w.x, q.y + w.y, q.z + w.z, n.x, n.y, n.z, ...uv[1], c);
      if (k) this.i.push(a, b, l, b, r, l);
      a = l; b = r;
    });
  }
  tube(pts, rad, seg = 8, vScale = 1) {
    let prev = -1, len = 0;
    pts.forEach((q, k) => {
      const nxt = pts[Math.min(k + 1, pts.length - 1)], prv = pts[Math.max(k - 1, 0)];
      const d = new T.Vector3().subVectors(nxt, prv).normalize();
      const x = new T.Vector3(0, 0, 1).cross(d); if (x.lengthSq() < 1e-3) x.set(1, 0, 0); x.normalize();
      const z = new T.Vector3().crossVectors(x, d), r = rad(k / (pts.length - 1));
      if (k) len += q.distanceTo(prv);
      const base = this.p.length / 3;
      for (let s = 0; s <= seg; s++) {
        const a = s / seg * Math.PI * 2, cx = Math.cos(a), cz = Math.sin(a);
        const n = x.clone().multiplyScalar(cx).addScaledVector(z, cz);
        this.v(q.x + n.x * r, q.y + n.y * r, q.z + n.z * r, n.x, n.y, n.z, s / seg, len * vScale);
      }
      if (prev >= 0) for (let s = 0; s < seg; s++) this.i.push(prev + s, base + s, prev + s + 1, prev + s + 1, base + s, base + s + 1);
      prev = base;
    });
  }
  geo() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3));
    g.setIndex(this.i); return g;
  }
}
const V = (x, y, z) => new T.Vector3(x, y, z);

// ─── Materials ───────────────────────────────────────────────────────────────
export function solidMaterial(tex, name, { scale = 0.4, tint = [1, 1, 1], uv = false, rough = 0.9, wet = true, moss = 0, bump = 0.9 } = {}) {
  return patch(new T.MeshStandardMaterial({ roughness: rough }), {
    key: `solid-${name}-${uv}-${scale}-${tint}-${wet}-${moss}-${bump}`,
    uniforms: { tA: { value: tex[name] }, tN: { value: tex[name + 'N'] }, uNoise: U.uNoise, uTime: U.uTime },
    vPars: 'varying vec3 vWp,vLp,vLn; varying vec2 vUU;',
    v: { begin_vertex: `vLp=position; vLn=normal; vUU=uv; vec4 wq=vec4(position,1.);
      #ifdef USE_INSTANCING
        wq=instanceMatrix*wq; vLp*=length(instanceMatrix[0].xyz);
      #endif
      vWp=(modelMatrix*wq).xyz;` },
    fPars: `varying vec3 vWp,vLp,vLn; varying vec2 vUU; uniform sampler2D tA,tN,uNoise; uniform float uTime; vec3 gN; float gH; ${CAUSTIC_GLSL}`,
    f: {
      map_fragment: uv ? `vec4 a=texture2D(tA,vUU*vec2(1.,${scale.toFixed(3)})); gN=texture2D(tN,vUU*vec2(1.,${scale.toFixed(3)})).xyz*2.-1.; gH=a.a; diffuseColor.rgb*=a.rgb*a.rgb*vec3(${tint});`
        : `vec3 q=vLp*${scale.toFixed(3)}, bw=pow(abs(normalize(vLn)),vec3(4.)); bw/=bw.x+bw.y+bw.z;
          vec4 a=texture2D(tA,q.zy)*bw.x+texture2D(tA,q.xz)*bw.y+texture2D(tA,q.xy)*bw.z; gH=a.a;
          vec3 n1=texture2D(tN,q.zy).xyz*2.-1.,n2=texture2D(tN,q.xz).xyz*2.-1.,n3=texture2D(tN,q.xy).xyz*2.-1.;
          gN=vec3(0.,n1.y,n1.x)*bw.x+vec3(n2.x,0.,n2.y)*bw.y+vec3(n3.x,n3.y,0.)*bw.z;
          vec3 c=a.rgb*a.rgb*vec3(${tint}); ${moss ? `float mo=smoothstep(.45,.85,normalize(vLn).y+(a.a-.5)*.8)*smoothstep(2.5,7.,vWp.y)*${moss.toFixed(2)}; c=mix(c,vec3(.075,.10,.028)*(.6+a.a),mo);` : ''} diffuseColor.rgb*=c;`,
      roughnessmap_fragment: wet ? `float we=smoothstep(.85,.35,vWp.y+(gH-.5)*.5); diffuseColor.rgb*=mix(1.,.5,we); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.55,.75,.42),smoothstep(.6,-.6,vWp.y)*.7); diffuseColor.rgb*=1.+caustic(vWp)*3.; roughnessFactor=mix(roughnessFactor,.32,we*step(-.2,vWp.y));` : '',
      normal_fragment_maps: uv
        ? `vec3 tx=normalize(dFdx(-vViewPosition)*dFdy(vUU).y-dFdy(-vViewPosition)*dFdx(vUU).y); vec3 ty=cross(normal,tx); normal=normalize(normal+(tx*gN.x+ty*gN.y)*${bump.toFixed(2)}*step(.5,dot(tx,tx)));`
        : `vec3 wl=gN*${bump.toFixed(2)}; 
          #ifdef USE_INSTANCING_COLOR
          #endif
          vec3 dpx=dFdx(-vViewPosition),dpy=dFdy(-vViewPosition),dlx=dFdx(vLp),dly=dFdy(vLp); 
          // Carry the object-space bump into view space using screen derivatives
          vec3 nl=normalize(vLn); vec3 t=wl-nl*dot(wl,nl); float a11=dot(dlx,dlx),a12=dot(dlx,dly),a22=dot(dly,dly),b1=dot(t,dlx),b2=dot(t,dly),de=a11*a22-a12*a12;
          if(abs(de)>1e-20){ vec2 k=vec2(b1*a22-b2*a12,b2*a11-b1*a12)/de; vec3 tv=dpx*k.x+dpy*k.y; float tl=length(tv); normal=normalize(normal+tv*min(1.,1.2/max(tl,.001))); }`,
    },
  });
}

// Alpha-tested foliage: swaying in the wind, soft-lit, glowing when back-lit
export function leafMaterial(map, { sway = 0.05, water = false, alpha = 0.42, trans = 0.55, tint = 0xffffff, key }) {
  const m = new T.MeshStandardMaterial({ map, alphaTest: alpha, side: T.DoubleSide, roughness: 0.78, vertexColors: true, color: tint, alphaToCoverage: true });
  return patch(m, {
    key: 'leaf-' + key,
    uniforms: { uTime: U.uTime, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uNoise: U.uNoise },
    vPars: 'uniform float uTime; varying vec3 vWp; varying float vTint;',
    v: {
      begin_vertex: `
        #ifdef USE_INSTANCING
          vec3 io=instanceMatrix[3].xyz; float ih=length(instanceMatrix[1].xyz);
        #else
          vec3 io=vec3(0.); float ih=1.;
        #endif
        vTint=fract(sin(dot(io.xz,vec2(12.98,78.23)))*4375.5);
        ${water
          ? `float k=position.y*position.y; float ph=io.x*.21+io.z*.17; vec2 sw=vec2(sin(uTime*.55+ph+position.y*5.),cos(uTime*.43+ph*1.3+position.y*4.))*${sway.toFixed(3)}*k; transformed.xz+=sw; transformed.x+=sin(uTime*1.3+position.y*40.+position.z*9.)*.05*k;`
          : `float hh=max(position.y,0.); float gust=.55+.45*sin(uTime*.5+io.x*.03+io.z*.02); float ph=io.x*.4+io.z*.3; transformed.x+=(sin(uTime*1.1+ph)*.6+sin(uTime*2.7+position.y*1.7+position.z*2.)*.4)*${sway.toFixed(3)}*hh*gust; transformed.z+=cos(uTime*.9+ph+position.x*2.)*${sway.toFixed(3)}*.7*hh*gust;`}`,
      project_vertex: `{ vec4 q=vec4(transformed,1.);
        #ifdef USE_INSTANCING
          q=instanceMatrix*q;
        #endif
        vWp=(modelMatrix*q).xyz; }`,
    },
    fPars: `uniform vec3 uSunDir,uSunCol; uniform float uTime; uniform sampler2D uNoise; varying vec3 vWp; varying float vTint; ${water ? CAUSTIC_GLSL : ''}`,
    f: {
      map_fragment: { replace: `vec4 tc=texture2D(map,vMapUv); vec2 dx=dFdx(vMapUv*256.),dy=dFdy(vMapUv*256.); float mip=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); tc.a*=1.+mip*.28; diffuseColor*=tc; diffuseColor.rgb*=mix(vec3(.70,.76,.66),vec3(1.12,1.02,.86),vTint);${water ? 'diffuseColor.rgb*=1.+caustic(vWp)*2.5;' : ''}` },
      normal_fragment_begin: 'if(!gl_FrontFacing) normal=-normal;',   // keep the painted-on soft normals on both faces
      lights_fragment_end: `{ vec3 vv=normalize(vWp-cameraPosition); float back=pow(max(dot(vv,uSunDir),0.),3.)*.8+.22; 
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
          back*=getShadowMask0();
        #endif
        reflectedLight.directDiffuse+=diffuseColor.rgb*uSunCol*vec3(.85,1.,.42)*back*${trans.toFixed(2)}*.32; }`,
    },
  });
}
// three has no per-light shadow accessor in standard materials, so provide a cheap stand-in
const SHADOW_STUB = 'float getShadowMask0(){ return .8; }';
T.ShaderChunk.lights_physical_pars_fragment = SHADOW_STUB + '\n' + T.ShaderChunk.lights_physical_pars_fragment;

// ─── Distance-culled instancing ──────────────────────────────────────────────
class Scatter {
  constructor(scene, geo, mat, items, { max, min = 0, shadow = false, receive = true }) {
    this.items = items; this.max = max; this.min = min;
    this.mesh = new T.InstancedMesh(geo, mat, Math.max(1, items.length));
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.castShadow = shadow; this.mesh.receiveShadow = receive;
    scene.add(this.mesh);
  }
  refresh(cam) {
    let n = 0; const a = this.mesh.instanceMatrix.array, hi = this.max * this.max, lo = this.min * this.min;
    for (const it of this.items) {
      const dx = it.x - cam.x, dz = it.z - cam.z, d = dx * dx + dz * dz;
      if (d < hi && d >= lo) a.set(it.m, n++ * 16);
    }
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceMatrix.needsUpdate = true;
  }
}
// Rest a log of half-length `l` along the slope: returns [height, pitch, slope]
export function lay(x, z, a, l) {
  const f = W.heightAt(x + Math.sin(a) * l, z + Math.cos(a) * l), b = W.heightAt(x - Math.sin(a) * l, z - Math.cos(a) * l), s = (f - b) / (2 * l);
  return [Math.min((f + b) / 2, W.heightAt(x, z) + 0.12), -Math.atan(s), s];
}
function item(x, y, z, rot, sx, sy = sx, tilt = 0) {
  Q.setFromEuler(E.set(tilt, rot, tilt * 0.6)); M.compose(P.set(x, y, z), Q, S.set(sx, sy, sx));
  return { x, y, z, m: M.toArray() };
}

// ─── Tree models ─────────────────────────────────────────────────────────────
function spruceModel(seed) {
  const r = mkRng(seed), R = (a, b) => a + r() * (b - a), trunk = new Builder(), leaf = new Builder(), H = 13;
  const bend = R(-0.25, 0.25);
  const at = t => V(Math.sin(t * 2) * bend, t * H, Math.cos(t * 1.7) * bend * 0.5);
  trunk.tube([-0.05, 0.015, 0.05, 0.12, 0.3, 0.55, 0.8, 1].map(at), t => 0.27 * Math.pow(1 - t, 0.8) + 0.014 + (t < 0.2 ? 0.16 * Math.pow(1 - t / 0.2, 2) : 0), 9, 0.35);
  const whorls = 25;
  for (let w = 0; w < whorls; w++) {
    const t = 0.10 + Math.pow(w / whorls, 0.92) * 0.88, c = at(t), n = w < 3 ? 3 : 5;
    const L = (3.0 * Math.pow(1 - t, 0.72) + 0.28) * (w < 3 ? R(0.35, 0.75) : 1), off = R(0, 6.28);
    for (let k = 0; k < n; k++) {
      const a = off + k / n * 6.283 + R(-0.3, 0.3), l = L * R(0.78, 1.12), dx = Math.cos(a), dz = Math.sin(a);
      const up = 0.28 * t + 0.04, droop = 0.30 * (1 - t) + 0.10;
      const pts = [0, 0.36, 0.72, 1].map(s => V(c.x + dx * l * s, c.y + l * (up * s * 2 - droop * s * s * 2.1) + (s === 1 ? 0.05 : 0), c.z + dz * l * s));
      const wd = l * 0.33 + 0.10, roll = R(-0.35, 0.35);
      leaf.strip(pts, () => V(-dz * wd, roll * wd, dx * wd), (q, s) => V(dx * (0.35 + s * 0.4), 0.75, dz * (0.35 + s * 0.4)).normalize(), 0, 1, 'u', s => 0.42 + 0.62 * s);
    }
  }
  for (let k = 0; k < 3; k++) { const a = k / 3 * 3.14; leaf.strip([V(0, H * 0.93, 0).add(V(at(1).x, 0, at(1).z)), V(at(1).x, H * 1.045, at(1).z)], () => V(Math.cos(a) * 0.24, 0, Math.sin(a) * 0.24), () => V(0, 1, 0), 0, 1, 'u'); }
  return { trunk: trunk.geo(), leaf: leaf.geo(), h: H * 1.06, w: 6.4 };
}
function alderModel(seed) {
  const r = mkRng(seed), R = (a, b) => a + r() * (b - a), trunk = new Builder(), leaf = new Builder();
  const top = V(R(-0.5, 0.5), 5.4, R(-0.5, 0.5));
  trunk.tube([V(0, -0.4, 0), V(0, 0.15, 0), V(top.x * 0.15, 1.5, 0.05), V(top.x * 0.5, 3.4, top.z * 0.5), top], t => 0.24 * (1 - t * 0.72) + (t < 0.25 ? 0.12 * (1 - t * 4) : 0), 9, 0.4);
  const blobs = [];
  for (let k = 0; k < 9; k++) {
    const a = k / 9 * 6.283 + R(-0.4, 0.4), y = 3.3 + (k % 3) * 1.25 + R(-0.2, 0.3), d = k < 8 ? R(1.0, 1.9) : 0.1;
    const c = V(top.x * 0.7 + Math.cos(a) * d, k === 8 ? 6.6 : y, top.z * 0.7 + Math.sin(a) * d);
    blobs.push([c, R(1.15, 1.55)]);
    trunk.tube([V(top.x * 0.4, 2.2 + (k % 3) * 0.9, top.z * 0.4), c.clone().lerp(V(0, 3, 0), 0.4).add(V(0, 0.3, 0)), c], t => 0.085 * (1 - t * 0.8), 5, 0.6);
  }
  const mid = V(top.x * 0.7, 4.6, top.z * 0.7);
  for (const [c, rad] of blobs) for (let k = 0; k < 26; k++) {
    const d = V(R(-1, 1), R(-0.75, 1), R(-1, 1)).normalize(), p = c.clone().addScaledVector(d, rad * R(0.55, 1));
    const s = R(0.42, 0.68), x = V(R(-1, 1), R(-1, 1), R(-1, 1)).cross(d).normalize(), y = d.clone().cross(x).applyAxisAngle(x, R(-0.7, 0.7));
    const n = p.clone().sub(mid).normalize().add(V(0, 0.45, 0)).normalize(), sh = clamp(0.18 + p.clone().sub(mid).length() * 0.24 + (p.y - mid.y) * 0.07, 0.28, 1.08);
    leaf.strip([p.clone().addScaledVector(y, -s), p.clone().addScaledVector(y, s)], () => x.clone().multiplyScalar(s), () => n, 0, 1, 'v', () => sh);
  }
  return { trunk: trunk.geo(), leaf: leaf.geo(), h: 8.4, w: 7 };
}

// Render a tree to a texture for use as a distant billboard
function impostor(renderer, model, barkMat, leafMat, aniso) {
  const rt = new T.WebGLRenderTarget(256, 512, { generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, anisotropy: aniso });
  const s = new T.Scene(), cam = new T.OrthographicCamera(-model.w / 2, model.w / 2, model.h, 0, 0.1, 60);
  cam.position.set(0, 0, 25);
  const flat = (map, col) => new T.ShaderMaterial({
    side: T.DoubleSide, vertexColors: true, uniforms: { map: { value: map }, c: { value: col } },
    vertexShader: 'varying vec2 vU; varying vec3 vC; void main(){ vU=uv; vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: map ? 'varying vec2 vU; varying vec3 vC; uniform sampler2D map; void main(){ vec4 t=texture2D(map,vU); if(t.a<.4) discard; gl_FragColor=vec4(sqrt(t.rgb*vC),1.); }' : 'uniform vec3 c; void main(){ gl_FragColor=vec4(sqrt(c),1.); }',
  });
  s.add(new T.Mesh(model.trunk, flat(null, new T.Color(0.10, 0.08, 0.06))), new T.Mesh(model.leaf, flat(leafMat.map)));
  const old = renderer.getClearColor(new T.Color()), oa = renderer.getClearAlpha();
  renderer.setClearColor(new T.Color(0.2, 0.26, 0.13), 0); renderer.setRenderTarget(rt); renderer.clear(); renderer.render(s, cam); renderer.setRenderTarget(null); renderer.setClearColor(old, oa);
  const b = new Builder(), hw = model.w / 2;
  for (const a of [0, Math.PI / 2]) { const dx = Math.cos(a) * hw, dz = Math.sin(a) * hw; b.strip([V(0, 0, 0), V(0, model.h, 0)], () => V(dx, 0, dz), () => V(0.0, 0.85, 0.5).normalize(), 0, 1, 'v'); }
  const mat = patch(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.95 }), {
    key: 'impostor', uniforms: { tI: { value: rt.texture } },
    vPars: 'varying vec2 vU; varying float vTn;', v: { begin_vertex: 'vU=uv; vTn=fract(sin(dot(instanceMatrix[3].xz,vec2(12.98,78.23)))*4375.5);' },
    fPars: 'varying vec2 vU; varying float vTn; uniform sampler2D tI;',
    f: { map_fragment: 'vec4 t=texture2D(tI,vU); if(t.a<.33) discard; diffuseColor.rgb=t.rgb*t.rgb*mix(vec3(.78,.86,.7),vec3(1.2,1.12,.9),vTn)*.92;', normal_fragment_begin: 'if(!gl_FrontFacing) normal=-normal;' },
  });
  return { geo: b.geo(), mat };
}

// ─── Rocks ───────────────────────────────────────────────────────────────────
function rockGeo(seed, detail, shape) {
  let g = new T.IcosahedronGeometry(1, detail); g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = T.mergeVertices(g, 1e-4);
  const p = g.attributes.position, o = seed * 13.7;
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const k = shape === 'stack' ? 0.16 : 0.34;
    let d = 1 + k * noise3(x * 1.1 + o, y * 1.1, z * 1.1) + k * 0.45 * noise3(x * 2.6, y * 2.6 + o, z * 2.6) + k * 0.2 * noise3(x * 6 + o, y * 6, z * 6);
    if (shape === 'stack') {
      // A sea stack: near-vertical ribbed walls, flat grassy cap
      const a = Math.hypot(x, z) || 1e-4, ny = clamp(y * 1.35, -1, 1), ux = x / a, uz = z / a, up = ny * 0.5 + 0.5;
      const lobes = 0.30 * noise2(ux * 1.3 + o, uz * 1.3 + ny * 0.5) + 0.16 * noise2(ux * 3.4 + o, uz * 3.4 - ny * 0.8) + 0.06 * noise2(ux * 9, uz * 9 + ny * 2 + o);
      const ledge = 0.07 * noise2(ny * 5.5 + o, 2) + 0.05 * noise2(ny * 13 + o, ux * 0.8), rr = Math.min(1, a * 1.55) * (1 - 0.40 * Math.pow(up, 1.4)) * (1 + lobes + ledge);
      x = ux * rr + up * 0.10 * Math.sin(o); z = uz * rr + up * 0.10 * Math.cos(o); y = ny - (ny > 0.55 ? 0.16 * Math.max(0, a - 0.05) + 0.14 * (noise2(x * 2.2 + o, z * 2.2) * 0.5 + 0.5) : 0); d = 1;
    } else y *= 0.72;
    p.setXYZ(i, x * d, y * d, z * d);
  }
  g.computeVertexNormals();
  g.setAttribute('uv', new T.BufferAttribute(new Float32Array(p.count * 2), 2));
  return g;
}
// Rasterise the top surface of a mesh into a grid for collision
function topField(g, sy = 1, n = 33) {
  const p = g.attributes.position, ix = g.index.array; let r = 0;
  for (let i = 0; i < p.count; i++) r = Math.max(r, Math.abs(p.getX(i)), Math.abs(p.getZ(i)));
  r *= 1.02; const h = new Float32Array(n * n).fill(-100);
  const gx = v => (v / r * 0.5 + 0.5) * (n - 1);
  for (let t = 0; t < ix.length; t += 3) {
    const [a, b, c] = [ix[t], ix[t + 1], ix[t + 2]];
    const ax = gx(p.getX(a)), az = gx(p.getZ(a)), bx = gx(p.getX(b)), bz = gx(p.getZ(b)), cx = gx(p.getX(c)), cz = gx(p.getZ(c));
    const det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz); if (Math.abs(det) < 1e-9) continue;
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= Math.min(n - 1, Math.max(az, bz, cz)); j++)
      for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= Math.min(n - 1, Math.max(ax, bx, cx)); i++) {
        const u = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / det, v = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / det, w = 1 - u - v;
        if (u < -1e-4 || v < -1e-4 || w < -1e-4) continue;
        const y = (u * p.getY(a) + v * p.getY(b) + w * p.getY(c)) * sy;
        if (y > h[j * n + i]) h[j * n + i] = y;
      }
  }
  return { n, r, h };
}

// ─── Grass ───────────────────────────────────────────────────────────────────
// A fixed set of tufts wraps around the camera; the shader plants each on the
// terrain and hides it where the biome map says nothing grows.
function grassMesh(count, radius) {
  const r = mkRng(99), b = new Builder(), blades = 5;
  for (let k = 0; k < blades; k++) {
    const a = r() * 6.28, ox = (r() - 0.5) * 0.30, oz = (r() - 0.5) * 0.30, h = 0.7 + r() * 0.5, lx = Math.cos(a), lz = Math.sin(a), lean = 0.12 + r() * 0.3;
    const pts = [0, 0.55, 1].map(t => V(ox + lz * lean * t * t, h * t * (1 - 0.12 * t), oz - lx * lean * t * t));
    b.strip(pts, t => V(lx, 0, lz).multiplyScalar(0.0125 * (1 - t * t * 0.94)), () => V(lz * 0.25, 1, -lx * 0.25).normalize(), 0, 1, 'v');
  }
  const src = b.geo(), g = new T.InstancedBufferGeometry();
  for (const k of ['position', 'normal', 'uv']) g.setAttribute(k, src.attributes[k]);
  g.setIndex(src.index);
  const off = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) { off[i * 4] = r(); off[i * 4 + 1] = r(); off[i * 4 + 2] = r() * 6.28; off[i * 4 + 3] = r(); }
  g.setAttribute('aO', new T.InstancedBufferAttribute(off, 4)); g.instanceCount = count;
  const mat = patch(new T.MeshStandardMaterial({ side: T.DoubleSide, roughness: 0.72 }), {
    key: 'grass', uniforms: { uTime: U.uTime, uHeight: U.uHeight, uBiome: U.uBiome, uTerrainN: U.uTerrainN, uNoise: U.uNoise, uPlayer: U.uPlayer, uR: { value: radius }, uSunDir: U.uSunDir, uSunCol: U.uSunCol },
    vPars: `attribute vec4 aO; uniform float uTime,uR; uniform sampler2D uHeight,uBiome,uTerrainN,uNoise; uniform vec3 uPlayer; varying vec3 vCol; varying vec3 vWp; varying float vT;
      // Interpolate exactly like the terrain triangles do
      float tH(vec2 p){ vec2 q=p+512.; vec2 i=floor(q),f=q-i; ivec2 k=ivec2(i); float b=texelFetch(uHeight,k+ivec2(1,0),0).r,c=texelFetch(uHeight,k+ivec2(0,1),0).r; if(f.x+f.y<1.){ float a=texelFetch(uHeight,k,0).r; return a+f.x*(b-a)+f.y*(c-a);} float d=texelFetch(uHeight,k+ivec2(1),0).r; return d+(1.-f.x)*(c-d)+(1.-f.y)*(b-d); }`,
    v: {
      beginnormal_vertex: `
        vec2 cell=aO.xy*uR*2.; vec2 wp=mod(cell-cameraPosition.xz,uR*2.)-uR+cameraPosition.xz; vec4 bio=texture2D(uBiome,wp/1024.+.5); vec3 tn=texture2D(uTerrainN,(wp+512.5)/1025.).xyz; tn=vec3(tn.x*2.-1.,tn.y,tn.z*2.-1.);
        vec3 nz=texture2D(uNoise,wp*.021).rgb; float hgt=tH(wp); float cr=cos(aO.z),sr=sin(aO.z); mat2 rot=mat2(cr,sr,-sr,cr);
        bool sea=hgt<-.6; float dens=sea?bio.b:bio.g; float edge=1.-smoothstep(uR*.6,uR*.98,length(wp-cameraPosition.xz)); float grow=smoothstep(aO.w*.8,aO.w*.8+.22,dens)*edge*smoothstep(.7,2.,length(vec3(wp.x,hgt+.2,wp.y)-cameraPosition)); 
        objectNormal=normalize(vec3(rot*objectNormal.xz*.6,objectNormal.y).xzy+tn*1.2);`,
      begin_vertex: `
        float hs=(sea?.55+.5*aO.w:mix(.13,.46,nz.x*nz.x*1.5)*(.65+.6*fract(aO.w*7.3)))*grow; float wd=(sea?1.5:1.)*(1.+smoothstep(8.,40.,length(wp-cameraPosition.xz))*1.8)*step(.02,grow);
        vT=uv.y; transformed=vec3(rot*(position.xz*vec2(wd)),position.y*hs).xzy;
        float wv=texture2D(uNoise,wp*.012+uTime*vec2(.022,.013)).r-.42; float k=position.y*position.y; 
        if(sea) transformed.xz+=vec2(sin(uTime*.9+wp.x*.5+position.y*2.),cos(uTime*.7+wp.y*.4))*.20*k*hs; else transformed.xz+=(vec2(.9,.45)*wv*1.5+vec2(sin(uTime*3.+aO.z*5.),cos(uTime*2.6+aO.z*3.))*.06)*k*hs;
        vec2 pd=wp-uPlayer.xz; float pl=length(pd); float push=smoothstep(.75,.15,pl)*step(abs(uPlayer.y-hgt),.7); transformed.xz+=pd/max(pl,.05)*push*.28*k; transformed.y*=1.-push*.6;
        transformed+=vec3(wp.x,hgt-.03,wp.y); vWp=transformed;
        vec3 dry=vec3(.30,.27,.09),lush=vec3(.085,.17,.03); vCol=sea?mix(vec3(.03,.10,.03),vec3(.10,.19,.04),aO.w):mix(lush,dry,smoothstep(.38,.75,nz.x+(aO.w-.5)*.35)); vCol*=mix(.38,1.25,uv.y)*(.8+.4*fract(aO.w*13.7));`,
    },
    fPars: 'varying vec3 vCol; varying vec3 vWp; varying float vT; uniform vec3 uSunDir,uSunCol;',
    f: { map_fragment: 'diffuseColor.rgb=vCol;', normal_fragment_begin: 'if(!gl_FrontFacing) normal=-normal;',
      lights_fragment_end: 'reflectedLight.directDiffuse+=diffuseColor.rgb*uSunCol*(pow(max(dot(normalize(vWp-cameraPosition),uSunDir),0.),4.)*.5*vT)*step(-.5,vWp.y);' },
  });
  const m = new T.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true;
  return m;
}

// ─── Assemble everything ─────────────────────────────────────────────────────
export class Flora {
  constructor(renderer, scene, tex, fol, aniso) {
    this.scene = scene; this.layers = []; this.last = new T.Vector3(1e9, 0, 0); this.trees = [];
    const add = (...a) => { const s = new Scatter(scene, ...a); this.layers.push(s); return s; };
    const rng = mkRng(31337), R = (a, b) => a + rng() * (b - a), pl = W.places;
    const clear = (x, z) => Math.hypot(x - pl.home.x, z - pl.home.z) < 15 || Math.hypot(x - pl.lighthouse.x, z - pl.lighthouse.z) < 11 || Math.hypot(x - pl.pier.x, z - pl.pier.z) < 7;

    // Trees on a jittered grid
    const kinds = [[], [], [], []];
    for (let z = -300; z < 380; z += 5.2) for (let x = -360; x < 360; x += 5.2) {
      const px = x + R(-2.3, 2.3), pz = z + R(-2.3, 2.3), y = W.heightAt(px, pz), f = W.biomeAt(px, pz, 0), roll = rng(), pick = rng(), sc = rng();
      if (y < 2.6 || clear(px, pz) || W.normalUp(px, pz) < 0.74 || roll > f * 0.9 + (y > 4 && W.biomeAt(px, pz, 1) > 0.4 ? 0.012 : 0)) continue;
      const k = pick < 0.36 ? 0 : pick < 0.68 ? 1 : pick < 0.86 ? 2 : 3, s = (k < 2 ? 0.62 + sc * 0.78 : 0.75 + sc * 0.55) * (0.72 + f * 0.33);
      kinds[k].push(item(px, y - 0.1, pz, R(0, 6.28), s, s * R(0.92, 1.12), R(-0.03, 0.03)));
      W.addPost(px, pz, 0.30 * s, y + 6);
    }
    const bark = solidMaterial(tex, 'bark', { uv: true, scale: 1, wet: false, bump: 1 });
    const spMat = leafMaterial(fol.spruce, { sway: 0.012, key: 'spruce', trans: 0.4 }), alMat = leafMaterial(fol.leaves, { sway: 0.018, key: 'alder', trans: 0.5, tint: 0xb9bf9e });
    [spruceModel(1), spruceModel(2), alderModel(3), alderModel(4)].forEach((m, k) => {
      const lm = k < 2 ? spMat : alMat;
      this.trees.push(add(m.trunk, bark, kinds[k], { max: 90, shadow: true }), add(m.leaf, lm, kinds[k], { max: 90, shadow: true }));
      const im = impostor(renderer, m, bark, lm, aniso);
      this.trees.push(add(im.geo, im.mat, kinds[k], { min: 90, max: 1100, receive: false }));
    });

    // Rocks: beach boulders, inland outcrops, underwater reefs
    const rock = solidMaterial(tex, 'rock', { scale: 0.33, moss: 0.85, tint: [0.92, 0.92, 0.92] });
    this.rockMat = rock;
    const geos = [1, 2, 3, 4].map(s => rockGeo(s, 5)), fields = geos.map(g => topField(g));
    const rocks = [[], [], [], []];
    const place = (x, z, s, sink = 0.32) => { const k = Math.floor(rng() * 4), y = W.heightAt(x, z) - s * sink * 0.6, a = R(0, 6.28); rocks[k].push(item(x, y, z, a, s)); W.addRock(x, y, z, a, s, fields[k]); };
    W.randomSpots(5, 170, (x, z, h, r) => h > -3.5 && h < 2.2 && !clear(x, z) && r() < 0.6 && noise2(x * 0.03, z * 0.03) > 0.05).forEach(p => { place(p.x, p.z, R(0.35, 1.7)); if (rng() < 0.6) place(p.x + R(-2, 2), p.z + R(-2, 2), R(0.25, 0.7)); });
    W.randomSpots(6, 95, (x, z, h) => h > 4 && !clear(x, z)).forEach(p => place(p.x, p.z, R(0.4, 2.2), 0.6));
    W.randomSpots(7, 230, (x, z, h) => h < -3 && h > -16).forEach(p => { place(p.x, p.z, R(0.6, 3.2)); if (rng() < 0.7) place(p.x + R(-3, 3), p.z + R(-3, 3), R(0.4, 1.4)); });
    for (let k = 0; k < 9; k++) { const a = k / 9 * 6.283; if (k !== 4) place(pl.home.x - 6 + Math.cos(a) * R(3.4, 4), pl.home.z - 6 + Math.sin(a) * R(3.0, 3.6), R(0.55, 1.05), 0.5); }
    geos.forEach((g, k) => add(g, rock, rocks[k], { max: 260, shadow: true }));

    // Sea stacks around the north-west islet, plus a few along the cliffs
    const sg = [11, 12, 13].map(s => rockGeo(s, 6, 'stack')), sf = sg.map(g => topField(g, 1, 41)), st = [[], [], []];
    this.stackTops = [];
    const stack = (x, z, r, h) => {
      const k = Math.floor(rng() * 3), y0 = Math.min(W.heightAt(x, z), -2) - 1, hh = (h - y0) / 2, a = R(0, 6.28);
      Q.setFromEuler(E.set(0, a, 0)); M.compose(P.set(x, y0 + hh, z), Q, S.set(r, hh, r)); st[k].push({ x, z, m: M.toArray() });
      const f = { n: sf[k].n, r: sf[k].r, h: sf[k].h.map(v => (v > -50 ? v * hh / r : v)) };
      W.addRock(x, y0 + hh, z, a, r, f); this.stackTops.push({ x, z, h });
    };
    [[-372, -300, 9, 19], [-388, -262, 6, 27], [-366, -228, 11, 13], [-350, -335, 7, 23], [-318, -352, 5, 15], [-262, -345, 8, 20], [-395, -330, 5, 12], [-236, -196, 6, 16], [-342, -196, 5, 21], [-90, -292, 6, 18], [-40, -300, 8, 13], [60, -286, 5, 20], [372, -272, 7, 17], [350, -315, 5, 24]].forEach(a => stack(...a));
    sg.forEach((g, k) => add(g, solidMaterial(tex, 'rock', { scale: 0.16, moss: 1, tint: [0.78, 0.76, 0.74] }), st[k], { max: 1500, shadow: true }));

    // Ferns, bushes, flowers
    const card = (n, w, h, lean, u = null) => { const b = new Builder(); for (let k = 0; k < n; k++) { const a = k / n * 6.283, dx = Math.cos(a), dz = Math.sin(a); b.strip([0, 0.45, 0.8, 1].map(t => V(dx * lean * t, h * (t - 0.42 * lean * t * t), dz * lean * t)), () => V(-dz * w, 0, dx * w), (q, t) => V(dx * 0.4, 1, dz * 0.4).normalize(), u ? u(k) : 0, u ? u(k) + 0.25 : 1, 'v', t => 0.5 + 0.55 * t); } return b.geo(); };
    const spots = (seed, n, ch, th, hmin) => W.randomSpots(seed, n, (x, z, h) => h > hmin && W.biomeAt(x, z, ch) > th && !clear(x, z), 40);
    add(card(9, 0.13, 0.75, 0.62), leafMaterial(fol.fern, { sway: 0.05, key: 'fern' }), spots(21, 2600, 0, 0.35, 2.6).map(p => item(p.x, W.heightAt(p.x, p.z) - 0.04, p.z, R(0, 6), R(0.7, 1.7))), { max: 60 });
    const fl = []; W.randomSpots(22, 420, (x, z, h) => h > 3 && W.biomeAt(x, z, 1) > 0.75 && noise2(x * 0.02 + 9, z * 0.02) > -0.05 && !clear(x, z), 40).forEach(p => { for (let k = 0; k < 9; k++) { const x = p.x + R(-2.2, 2.2), z = p.z + R(-2.2, 2.2); fl.push(item(x, W.heightAt(x, z) - 0.03, z, R(0, 6), R(0.7, 1.25))); } });
    const flowers = [0, 0.25, 0.5, 0.75].map(u => card(2, 0.085, 0.42, 0.04, () => u));
    flowers.forEach((g, k) => add(g, leafMaterial(fol.flower, { sway: 0.09, key: 'flower', trans: 0.25 }), fl.filter((_, i) => Math.floor(i / 27) % 4 === k), { max: 65 }));
    const bush = new Builder(); { const r2 = mkRng(8), q = (a, b) => a + r2() * (b - a); for (let k = 0; k < 34; k++) { const d = V(q(-1, 1), q(0, 1), q(-1, 1)).normalize(), p = V(d.x * 0.75, d.y * 0.7 + 0.12, d.z * 0.75).multiplyScalar(q(0.6, 1)), x = V(q(-1, 1), q(-1, 1), q(-1, 1)).cross(d).normalize(), y = d.clone().cross(x), s = q(0.28, 0.42); bush.strip([p.clone().addScaledVector(y, -s), p.clone().addScaledVector(y, s)], () => x.clone().multiplyScalar(s), () => d.clone().add(V(0, 0.4, 0)).normalize(), 0, 1, 'v', () => 0.55 + p.length() * 0.5); } }
    add(bush.geo(), alMat, W.randomSpots(23, 520, (x, z, h, r) => h > 2.8 && h < 40 && W.normalUp(x, z) > 0.8 && !clear(x, z) && (W.biomeAt(x, z, 0) > 0.2 || r() < 0.12), 40).map(p => item(p.x, W.heightAt(p.x, p.z) - 0.05, p.z, R(0, 6), R(0.6, 1.5))), { max: 95, shadow: true });

    // Kelp forest: each plant is one unit tall and stretched from seabed to surface
    const kb = new Builder(), kr = mkRng(12);
    kb.strip([0, 0.25, 0.5, 0.75, 1].map(t => V(0, t, 0)), () => V(0.035, 0, 0), () => V(0, 0.4, 1), 0.45, 0.55, 'v');
    for (let k = 0; k < 30; k++) {
      const t = 0.08 + k / 30 * 0.9, a = kr() * 6.28, l = 0.85 + kr() * 0.6, dx = Math.cos(a), dz = Math.sin(a);
      kb.strip([0, 0.4, 0.75, 1].map(s => V(dx * l * s, t + (0.055 * s - 0.05 * s * s) + (t > 0.9 ? 0.0 : 0.02 * s), dz * l * s)), s => V(-dz * 0.15, 0.004, dx * 0.15), () => V(dx * 0.3, 0.8, dz * 0.3).normalize(), 0, 1, 'v', s => 0.7 + 0.4 * t);
    }
    const kelpItems = [];
    W.randomSpots(41, 900, (x, z, h, r) => { const d = Math.hypot(x - pl.kelp.x, z - pl.kelp.z) / pl.kelp.r; return h < -4 && h > -13 && (d < 1.05 ? r() < 0.9 && noise2(x * 0.05, z * 0.05) > -0.35 : noise2(x * 0.022 + 5, z * 0.022) > 0.42 && r() < 0.4); }, 400)
      .forEach(p => { const h = W.heightAt(p.x, p.z); kelpItems.push(item(p.x, h - 0.1, p.z, R(0, 6), R(0.8, 1.3), -h + R(-0.5, 0.15))); });
    this.kelp = kelpItems;
    add(kb.geo(), leafMaterial(fol.kelp, { sway: 1.5, water: true, key: 'kelp', trans: 0.9 }), kelpItems, { max: 85 });

    // Driftwood logs, which are walkable
    const log = new Builder(), lr = mkRng(5); log.tube([0, 0.03, 0.2, 0.5, 0.8, 0.98, 1].map(t => V(Math.sin(t * 5) * 0.12, Math.sin(t * 3.1) * 0.06, (t - 0.5) * 4)), t => 0.21 * (t < 0.01 || t > 0.99 ? 0.05 : 1 - t * 0.35), 10, 0.35);
    for (let k = 0; k < 3; k++) { const z = -1.2 + k * 1.1, a = lr() * 6; log.tube([V(0, 0, z), V(Math.cos(a) * 0.35, Math.abs(Math.sin(a)) * 0.35, z + 0.2)], t => 0.05 * (1 - t * 0.6), 5, 1); }
    const driftMat = solidMaterial(tex, 'bark', { uv: true, scale: 0.8, tint: [2.0, 1.85, 1.65], bump: 0.8 });
    const logs = W.randomSpots(51, 46, (x, z, h) => h > 0.5 && h < 1.8 && W.normalUp(x, z) > 0.9 && !clear(x, z), 1500).map(p => ({ ...p, a: R(0, 6.28), s: R(0.8, 1.8) }));
    add(log.geo(), driftMat, logs.map(p => { const [h, pt, sl] = lay(p.x, p.z, p.a, 1.7 * p.s), y = h + 0.09 * p.s; W.addDeck(p.x, y + 0.17 * p.s, p.z, p.a, 0.2 * p.s, 1.95 * p.s, 0.4, sl); E.order = 'YXZ'; Q.setFromEuler(E.set(pt, p.a, 0)); E.order = 'XYZ'; M.compose(P.set(p.x, y, p.z), Q, S.setScalar(p.s)); return { x: p.x, z: p.z, m: M.toArray() }; }), { max: 190, shadow: true });
    this.logGeo = log.geo(); this.driftMat = driftMat;
  }

  setQuality(q) {
    if (this.grass) { this.scene.remove(this.grass); this.grass.geometry.dispose(); this.grass.material.dispose(); }
    this.grass = grassMesh(q.grass, q.grassR); this.scene.add(this.grass);
    this.trees.forEach((l, i) => { if (i % 3 === 2) l.min = q.trees; else l.max = q.trees; });
    this.last.set(1e9, 0, 0);
  }

  update(cam) {
    if (Math.hypot(cam.x - this.last.x, cam.z - this.last.z) < 5) return;
    this.last.copy(cam);
    for (const l of this.layers) l.refresh(cam);
  }
}
export { Builder, V, rockGeo };
