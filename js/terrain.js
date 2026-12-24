// Terrain mesh: 64 m chunks with four detail levels, and the layered ground shader.
import * as T from '../vendor/three.bundle.min.js?v=10';
import { U, patch } from './shared.js?v=10';
import { SIZE, N, height, normals, biome, BIO } from './world.js?v=10';

const C = 64, HALF = SIZE / 2, GRID = SIZE / C;

export function dataTextures() {
  const half = new Uint16Array(N * N);
  for (let i = 0; i < half.length; i++) half[i] = T.DataUtils.toHalfFloat(height[i]);
  const mk = (d, n, fmt, type) => {
    const t = new T.DataTexture(d, n, n, fmt, type);
    t.minFilter = t.magFilter = T.LinearFilter; t.needsUpdate = true; return t;
  };
  U.uHeight.value = mk(half, N, T.RedFormat, T.HalfFloatType);
  U.uTerrainN.value = mk(normals, N, T.RGBAFormat, T.UnsignedByteType);
  U.uTerrainN.value.generateMipmaps = true; U.uTerrainN.value.minFilter = T.LinearMipmapLinearFilter;
  U.uBiome.value = mk(biome, BIO, T.RGBAFormat, T.UnsignedByteType);
}

// Underwater light: moving caustics that fade with depth
export const CAUSTIC_GLSL = /* glsl */`
float caustic(vec3 p){ float d=max(-p.y,0.); float a=texture2D(uNoise,p.xz*.085+vec2(uTime*.011,uTime*.007)).b, b=texture2D(uNoise,p.xz*.071-vec2(uTime*.009,-uTime*.012)+.4).b; return min(a,b)*smoothstep(.05,.7,d)*exp(-d*.13); }
`;

function material(tex) {
  const t = n => ({ value: tex[n] });
  return patch(new T.MeshStandardMaterial({ roughness: 0.95, metalness: 0 }), {
    key: 'terrain',
    uniforms: { tSand: t('sand'), tSandN: t('sandN'), tGrass: t('grass'), tGrassN: t('grassN'), tRock: t('rock'), tRockN: t('rockN'), tForest: t('forest'), tForestN: t('forestN'), uNoise: U.uNoise, uTerrainN: U.uTerrainN, uBiome: U.uBiome, uTime: U.uTime },
    vPars: 'varying vec3 vW;',
    v: { begin_vertex: 'vW=position;' },
    fPars: /* glsl */`
      varying vec3 vW; uniform sampler2D tSand,tSandN,tGrass,tGrassN,tRock,tRockN,tForest,tForestN,uNoise,uTerrainN,uBiome; uniform float uTime;
      ${CAUSTIC_GLSL}
      vec3 gWN; float gRough;
      // Two scales blended together hide the tiling
      vec4 tap(sampler2D t,vec2 u,float far){ return mix(texture2D(t,u),texture2D(t,u*.23+.37),.25+.6*far); }`,
    f: {
      map_fragment: /* glsl */`
        vec4 tn=texture2D(uTerrainN,(vW.xz+512.5)/1025.); vec3 wn=normalize(vec3(tn.x*2.-1.,tn.y,tn.z*2.-1.));
        vec4 bio=texture2D(uBiome,vW.xz/1024.+.5);
        float dist=length(vW-cameraPosition), far=smoothstep(12.,110.,dist);
        vec3 nz=texture2D(uNoise,vW.xz*.021).rgb; float nz2=texture2D(uNoise,vW.xz*.13).g;
        vec4 sa=tap(tSand,vW.xz*.23,far), gr=tap(tGrass,vW.xz*.36,far), fo=tap(tForest,vW.xz*.31,far);
        vec3 sn=tap(tSandN,vW.xz*.23,far).xyz*2.-1., gn=tap(tGrassN,vW.xz*.36,far).xyz*2.-1., fn=tap(tForestN,vW.xz*.31,far).xyz*2.-1.;
        vec3 bw=pow(abs(wn),vec3(5.)); bw/=bw.x+bw.y+bw.z; vec3 rp=vW*.15;
        vec4 ro=tap(tRock,rp.zy,far)*bw.x+tap(tRock,rp.xz,far)*bw.y+tap(tRock,rp.xy,far)*bw.z;
        vec3 rx=tap(tRockN,rp.zy,far).xyz*2.-1., ry=tap(tRockN,rp.xz,far).xyz*2.-1., rz=tap(tRockN,rp.xy,far).xyz*2.-1.;
        vec3 rn=normalize(vec3(0.,rx.y,rx.x)*bw.x+vec3(ry.x,0.,ry.y)*bw.y+vec3(rz.x,rz.y,0.)*bw.z+wn);
        // Layer weights, sharpened by each texture's own height for natural edges
        float steep=smoothstep(.83,.66,wn.y+(nz.x-.5)*.22);
        float wR=steep, wG=max(bio.g,bio.r)*(1.-steep), wF=bio.r*(1.-steep);
        wG=smoothstep(.25,.75,wG+(gr.a-.5)*.55+(nz2-.5)*.3); wF=smoothstep(.3,.7,wF+(fo.a-.5)*.5+(nz.y-.5)*.35); wR=smoothstep(.3,.7,wR+(ro.a-.5)*.55);
        vec3 col=sa.rgb*sa.rgb; vec3 n=normalize(vec3(wn.xz+sn.xy*.55,wn.y)).xzy; float rough=.93;
        vec3 seabed=col*mix(vec3(1.),vec3(.72,.78,.66),smoothstep(-2.,-9.,vW.y)); col=vW.y<0.?seabed:col;
        vec3 gc=gr.rgb*gr.rgb*mix(vec3(.85,1.02,.72),vec3(1.35,1.22,.78),smoothstep(.35,.7,nz.x));
        col=mix(col,gc,wG); n=normalize(mix(n,normalize(vec3(wn.xz+gn.xy*.8,wn.y)).xzy,wG));
        col=mix(col,fo.rgb*fo.rgb,wF); n=normalize(mix(n,normalize(vec3(wn.xz+fn.xy*.8,wn.y)).xzy,wF));
        vec3 rc=ro.rgb*ro.rgb; rc=mix(rc,rc*vec3(.62,.70,.48),smoothstep(.55,.95,wn.y)*smoothstep(3.,10.,vW.y)*.6);
        col=mix(col,rc,wR); n=normalize(mix(n,rn,wR));
        // Snow dusting on the summit
        float sno=smoothstep(47.,58.,vW.y+(nz.x-.5)*16.)*smoothstep(.62,.80,n.y); col=mix(col,vec3(.80,.84,.90),sno); rough=mix(rough,.6,sno);
        col*=mix(.78,1.16,nz.x)*mix(1.,tn.w*1.2,.75);
        // Wet band where waves wash the shore, and algae-dark rock below it
        float swash=.42+.22*sin(uTime*.55+nz.x*9.+vW.x*.05); float wet=smoothstep(swash+.35,swash-.15,vW.y+(nz2-.5)*.25);
        col*=mix(1.,.52,wet); rough=mix(rough,.28,wet*(1.-smoothstep(0.,-.4,vW.y)*.6)); col=mix(col,col*vec3(.55,.75,.45),wR*smoothstep(.9,-.5,vW.y)*.7);
        col*=1.+caustic(vW)*3.2;
        diffuseColor.rgb=col; gWN=n; gRough=rough;`,
      roughnessmap_fragment: 'roughnessFactor=gRough;',
      normal_fragment_maps: 'normal=normalize((viewMatrix*vec4(gWN,0.)).xyz);',
    },
  });
}

const STEPS = [1, 2, 4, 8];
const indexCache = STEPS.map(step => {
  const n = C / step, w = n + 1, idx = [];
  const q = (a, b, c, d) => idx.push(a, c, b, b, c, d);      // split b–c, as in world.heightAt
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) q(j * w + i, j * w + i + 1, (j + 1) * w + i, (j + 1) * w + i + 1);
  // Skirts hide hairline cracks between neighbouring detail levels
  const base = w * w;
  const edge = [k => k, k => (w - 1) * w + k, k => k * w, k => k * w + w - 1];
  edge.forEach((e, s) => { for (let k = 0; k < n; k++) { const a = e(k), b = e(k + 1), c = base + s * w + k, d = c + 1; idx.push(a, b, c, b, d, c, a, c, b, b, c, d); } });
  return new T.BufferAttribute(new Uint16Array(idx), 1);
});

function chunkGeometry(ci, cj, lod) {
  const step = STEPS[lod], n = C / step, w = n + 1, count = w * w + 4 * w;
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3);
  const put = (k, i, j, drop) => {
    const gi = ci * C + i * step, gj = cj * C + j * step, h = gj * N + gi;
    pos[k * 3] = gi - HALF; pos[k * 3 + 1] = height[h] - drop; pos[k * 3 + 2] = gj - HALF;
    nor[k * 3] = normals[h * 4] / 127.5 - 1; nor[k * 3 + 1] = normals[h * 4 + 1] / 255; nor[k * 3 + 2] = normals[h * 4 + 2] / 127.5 - 1;
  };
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) put(j * w + i, i, j, 0);
  const drop = step * 0.9;
  for (let k = 0; k < w; k++) { put(w * w + k, k, 0, drop); put(w * w + w + k, k, n, drop); put(w * w + 2 * w + k, 0, k, drop); put(w * w + 3 * w + k, n, k, drop); }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setAttribute('normal', new T.BufferAttribute(nor, 3));
  g.setIndex(indexCache[lod]); g.computeBoundingSphere();
  return g;
}

export class Terrain {
  constructor(scene, tex) {
    this.mat = material(tex); this.chunks = [];
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const m = new T.Mesh(new T.BufferGeometry(), this.mat);
      m.receiveShadow = true; m.matrixAutoUpdate = false;
      scene.add(m);
      this.chunks.push({ i, j, m, geo: [], lod: -1, x: (i + 0.5) * C - HALF, z: (j + 0.5) * C - HALF });
    }
  }
  update(cam, bias = 1) {
    for (const c of this.chunks) {
      const d = Math.max(Math.abs(cam.x - c.x), Math.abs(cam.z - c.z)) * bias;
      const lod = d < 100 ? 0 : d < 190 ? 1 : d < 330 ? 2 : 3;
      if (lod === c.lod) continue;
      c.lod = lod;
      c.m.geometry = c.geo[lod] ??= chunkGeometry(c.i, c.j, lod);
      c.m.castShadow = lod === 0;
    }
  }
}
