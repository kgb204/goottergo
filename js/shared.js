// Uniforms and GLSL shared by every shader, plus the small helper used to extend
// Three's standard material.
import * as T from '../vendor/three.bundle.min.js?v=11';

export const U = {
  uTime: { value: 0 },
  uSunDir: { value: new T.Vector3(0, 1, 0) },     // direction to whichever of sun/moon lights the scene
  uSunCol: { value: new T.Color(1, 1, 1) },
  uTrueSun: { value: new T.Vector3(0, 1, 0) },
  uMoonDir: { value: new T.Vector3(0, -1, 0) },
  uZenith: { value: new T.Color() },
  uHorizon: { value: new T.Color() },
  uGlow: { value: new T.Color() },
  uCloudLit: { value: new T.Color() },
  uCloudDark: { value: new T.Color() },
  uNight: { value: 0 },
  uCloudCover: { value: 0.5 },
  uNoise: { value: null },
  uRippleN: { value: null },
  uHeight: { value: null },
  uBiome: { value: null },
  uTerrainN: { value: null },
  uFogCol: { value: new T.Color() },
  uFogDen: { value: 0.0016 },
  uPlayer: { value: new T.Vector3() },
  uWaterLit: { value: new T.Color() },            // light scattered back by deep water
  uCamUnder: { value: 0 },
};

export const SKY_GLSL = /* glsl */`
uniform vec3 uTrueSun,uMoonDir,uZenith,uHorizon,uGlow,uCloudLit,uCloudDark; uniform float uNight,uCloudCover; 
vec3 skyBase(vec3 d){
  float y=max(d.y,0.); float s=max(dot(d,uTrueSun),0.);
  vec3 c=mix(uHorizon,uZenith,1.-exp(-y*3.4)); 
  float low=exp(-y*4.5);
  c+=uGlow*(pow(s,5.)*.35*low+pow(s,40.)*.5+pow(s,350.)*1.4);
  return c;
}
`;
export const CLOUD_GLSL = /* glsl */`
uniform sampler2D uNoise; uniform float uTime;
float cloudD(vec2 p,int hi){ float a=texture2D(uNoise,p*.5+uTime*.00035).r, b=texture2D(uNoise,p*1.7-uTime*.0006).r; float d=a*.68+b*.32; if(hi==1) d+=(texture2D(uNoise,p*5.3+uTime*.001).g-.5)*.13; return smoothstep(.80-uCloudCover*.42,1.02-uCloudCover*.30,d); }
vec4 clouds(vec3 d,int hi){
  if(d.y<.015) return vec4(0.);
  vec2 p=d.xz/(d.y+.16)*.17; float den=cloudD(p,hi);
  if(den<.004) return vec4(0.);
  vec2 l=normalize(uTrueSun.xz+vec2(1e-4))*.022; float sh=cloudD(p+l,0)*.6+cloudD(p+l*2.4,0)*.4;
  float s=max(dot(d,uTrueSun),0.);
  vec3 c=mix(uCloudLit,uCloudDark,clamp(sh*.85+den*.25,0.,1.)); c+=uGlow*pow(s,7.)*(1.-den*.75)*.9;
  return vec4(c,den*smoothstep(.015,.16,d.y)*.94);
}
`;

// Ocean waves: pure vertical sines so the CPU can evaluate exactly the same surface
const WAVES = [[0.13, 0.115, 0.92, 0.39], [0.10, 0.19, 0.42, 0.91], [0.065, 0.33, -0.55, 0.83], [0.035, 0.61, 0.98, -0.2], [0.022, 1.02, -0.2, 0.98]]
  .map(([a, k, dx, dz]) => { const l = Math.hypot(dx, dz); return { a, kx: k * dx / l, kz: k * dz / l, w: Math.sqrt(9.8 * k) }; });
export function waveAt(x, z, t, depth) {
  let h = 0;
  for (const w of WAVES) h += w.a * Math.sin(w.kx * x + w.kz * z + w.w * t);
  return h * waveAmp(depth);
}
const waveAmp = d => { const t = Math.min(1, Math.max(0, (d - 0.5) / 13.5)); return 0.12 + 1.25 * t * t * (3 - 2 * t); };
const f = n => n.toFixed(5);
export const WAVE_GLSL = /* glsl */`
uniform sampler2D uHeight; 
float terrainH(vec2 p){ return texture2D(uHeight,(p+512.5)/1025.).r; }
float waveAmp(float d){ return .12+1.25*smoothstep(.5,14.,d); }
vec3 waves(vec2 p,float t){ float h=0.; vec2 g=vec2(0.); float q; 
${WAVES.map(w => `  q=${f(w.kx)}*p.x+${f(w.kz)}*p.y+${f(w.w)}*t; h+=${f(w.a)}*sin(q); g+=${f(w.a)}*cos(q)*vec2(${f(w.kx)},${f(w.kz)});`).join('\n')}
  return vec3(h,g); }
`;

// Add code to a built-in material. `edits` maps "#include <chunk>" names to GLSL
// placed after the chunk (or replacing it when the value is {replace}).
export function patch(mat, { uniforms = {}, vPars = '', fPars = '', v = {}, f = {}, key }) {
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, uniforms);
    const apply = (src, edits, stage) => {
      for (const [chunk, code] of Object.entries(edits)) {
        const tag = `#include <${chunk}>`;
        if (!src.includes(tag)) throw new Error(`${stage} chunk ${chunk} not found`);
        src = src.replace(tag, () => (typeof code === 'string' ? tag + '\n' + code : code.replace));
      }
      return src;
    };
    sh.vertexShader = vPars + '\n' + apply(sh.vertexShader, v, 'vertex');
    sh.fragmentShader = fPars + '\n' + apply(sh.fragmentShader, f, 'fragment');
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}
