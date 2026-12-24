// Frame pipeline: opaque scene → water (reads scene colour + depth) → bloom → grade.
import * as T from '../vendor/three.bundle.min.js?v=10';
import { U } from './shared.js?v=10';

const FS_VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

export const QUALITY = {
  low:    { name: 'Low',    scale: 0.7,  dpr: 1,   msaa: 0, shadow: 1024, range: 34, grass: 14000, grassR: 26, fur: 10, ssr: 0, lod: 1.9, trees: 45,  bloom: 0, rays: 0 },
  medium: { name: 'Medium', scale: 1,    dpr: 1.25, msaa: 4, shadow: 2048, range: 46, grass: 34000, grassR: 38, fur: 18, ssr: 1, lod: 1.2, trees: 75, bloom: 1, rays: 1 },
  high:   { name: 'High',   scale: 1,    dpr: 2,   msaa: 4, shadow: 4096, range: 60, grass: 80000, grassR: 52, fur: 28, ssr: 1, lod: 1,   trees: 115, bloom: 1, rays: 1 },
};

export class Pipeline {
  constructor(renderer, scene, camera, water) {
    Object.assign(this, { renderer, scene, camera, water });
    this.auto = 1;              // dynamic resolution factor
    this.quadScene = new T.Scene(); this.quadCam = new T.Camera();
    this.quad = new T.Mesh(new T.PlaneGeometry(2, 2)); this.quad.frustumCulled = false;
    this.quadScene.add(this.quad);
    this.copy = new T.ShaderMaterial({ uniforms: { t: { value: null } }, vertexShader: FS_VS, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb,1.); }', depthTest: false, depthWrite: false });
    this.grade = new T.ShaderMaterial({
      depthTest: false, depthWrite: false, defines: { RAYS: 1 },
      uniforms: { t: { value: null }, d: { value: null }, uExp: { value: 1 }, uTime: U.uTime, uUnder: { value: 0 }, uHurt: { value: 0 }, uFade: { value: 0 }, uAspect: { value: 1 }, uSunUV: { value: new T.Vector3() }, uRayCol: { value: new T.Color() }, uSpeed: { value: 0 } },
      vertexShader: FS_VS,
      fragmentShader: /* glsl */`
        varying vec2 vUv; uniform sampler2D t,d; uniform float uExp,uTime,uUnder,uHurt,uFade,uAspect,uSpeed; uniform vec3 uSunUV,uRayCol;
        vec3 agx(vec3 v){ // AgX tone curve (Troy Sobotka), fitted by Benjamin Wrensch
          const mat3 m=mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104);
          const mat3 mi=mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116);
          v=m*v; v=clamp((log2(max(v,1e-10))+12.47393)/16.5,0.,1.); vec3 a=v*v,b=a*a; v=15.5*b*a-40.14*b*v+31.96*b-6.868*a*v+.4298*a+.1191*v-.00232;
          float l=dot(v,vec3(.2126,.7152,.0722)); v=pow(max(v,0.),vec3(1.22)); v=l+(v-l)*1.34; return clamp(mi*v,0.,1.); }
        void main(){
          vec2 u=vUv; if(uUnder>.5) u+=vec2(sin(u.y*13.+uTime*1.7),cos(u.x*11.+uTime*1.4))*.0022;
          vec3 c=texture2D(t,u).rgb;
          #ifdef RAYS
          if(uSunUV.z>.01){ vec2 st=(uSunUV.xy-u)/20.; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5); vec2 q=u+st*j; float a=0.; for(int i=0;i<20;i++){ if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.) a+=step(.99999,texture2D(d,q).x)*(1.-float(i)/26.); q+=st; }
            vec2 sd=(uSunUV.xy-u)*vec2(uAspect,1.); c+=uRayCol*a/20.*uSunUV.z*exp(-dot(sd,sd)*2.2); }
          #endif
          vec2 v=(vUv-.5)*vec2(min(uAspect,1.6),1.); float r=dot(v,v);
          c*=uExp*(1.-r*(uUnder>.5?.75:.42)); c=agx(c*1.36);
          c=mix(c,vec3(.62,.06,.04),uHurt*smoothstep(.12,.85,r)*.8);
          c=c*(1.-uFade)+vec3(.02,.035,.045)*uFade; c+=(fract(sin(dot(gl_FragCoord.xy+uTime,vec2(12.9898,78.233)))*43758.5)-.5)/200.;
          gl_FragColor=vec4(c,1.); }`,
    });
    this.tmp = new T.Vector3();
  }

  setQuality(q) {
    this.q = q;
    this.water.mat.defines = q.ssr ? { SSR: 1 } : {}; this.water.mat.needsUpdate = true;
    this.grade.defines = q.rays ? { RAYS: 1 } : {}; this.grade.needsUpdate = true;
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight, q = this.q;
    const pr = Math.min(devicePixelRatio || 1, q.dpr) * q.scale;
    this.renderer.setPixelRatio(pr); this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.fov = w < h ? 74 : 58; this.camera.updateProjectionMatrix();
    const W = Math.max(2, Math.round(w * pr * this.auto)), H = Math.max(2, Math.round(h * pr * this.auto));
    this.a?.depthTexture.dispose(); this.a?.dispose(); this.b?.dispose(); this.bloom?.dispose();
    this.a = new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType, samples: q.msaa, depthTexture: new T.DepthTexture(W, H, T.UnsignedIntType) });
    this.b = new T.WebGLRenderTarget(W, H, { type: T.HalfFloatType, depthBuffer: true });
    this.bloom = q.bloom ? new T.UnrealBloomPass(new T.Vector2(W, H), 0.22, 0.7, 1.15) : null;
    this.bloom?.setSize(W, H);
    this.grade.uniforms.uAspect.value = w / h;
  }

  fullscreen(mat, target) { this.quad.material = mat; this.renderer.setRenderTarget(target); this.renderer.render(this.quadScene, this.quadCam); }

  render(exposure) {
    const { renderer: r, camera: cam } = this, wu = this.water.mat.uniforms, g = this.grade.uniforms;
    r.autoClear = true;
    r.setRenderTarget(this.a); r.render(this.scene, cam);
    this.copy.uniforms.t.value = this.a.texture;
    this.fullscreen(this.copy, this.b);
    wu.tScene.value = this.a.texture; wu.tDepth.value = this.a.depthTexture;
    wu.uNear.value = cam.near; wu.uFar.value = cam.far; wu.uVP.value.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    this.water.mesh.position.set(cam.position.x, 0, cam.position.z);
    r.autoClear = false;
    r.setRenderTarget(this.b); r.render(this.water.scene, cam);
    this.bloom?.render(r, null, this.b, 0, false);
    // Where the sun is on screen, for light shafts
    const s = this.tmp.copy(U.uTrueSun.value).multiplyScalar(500).add(cam.position).project(cam);
    const vis = s.z < 1 && U.uTrueSun.value.y > -0.03 && !U.uCamUnder.value ? Math.max(0, 1 - Math.max(Math.abs(s.x), Math.abs(s.y)) * 0.62) : 0;
    g.uSunUV.value.set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5, vis);
    g.uRayCol.value.copy(U.uGlow.value).multiplyScalar(0.34);
    g.t.value = this.b.texture; g.d.value = this.a.depthTexture; g.uExp.value = exposure; g.uUnder.value = U.uCamUnder.value;
    this.fullscreen(this.grade, null);
    r.autoClear = true;
  }

  // Nudge resolution to hold a smooth frame rate
  adapt(ms) {
    // Creep back up when there is room, but not past a level that already failed
    this.calm = ms < 17.6 ? (this.calm ?? 0) + 1 : 0;
    let v = this.auto;
    if (ms > 23) { this.cap = Math.max(0.5, this.auto - 0.02); v = Math.max(0.5, this.auto * (ms > 40 ? 0.7 : 0.86)); this.calm = 0; }
    else if (this.calm > 6 && this.auto < (this.cap ?? 1) - 0.05) { v = Math.min(this.cap ?? 1, this.auto * 1.12); this.calm = 0; }
    if (v !== this.auto) { this.auto = v; this.resize(); }
    return this.auto <= 0.5 && ms > 30;   // true: even the lowest resolution is too slow
  }
}
