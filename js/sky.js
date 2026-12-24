// Sky dome, day/night cycle, sun/moon light and image-based ambient light.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { U, SKY_GLSL, CLOUD_GLSL } from './shared.js?v=11';
import { clamp, lerp, smooth } from './noise.js?v=11';

// Keyframes by sun elevation (sine): colours are linear light
const KEYS = [
  { e: -0.35, zen: [0.006, 0.012, 0.035], hor: [0.022, 0.036, 0.075], glow: [0, 0, 0], sun: [0.30, 0.42, 0.72], lit: [0.045, 0.06, 0.10], dark: [0.012, 0.018, 0.035], water: [0.004, 0.018, 0.034] },
  { e: -0.10, zen: [0.018, 0.028, 0.09], hor: [0.20, 0.12, 0.17], glow: [0.5, 0.16, 0.08], sun: [0.20, 0.24, 0.42], lit: [0.30, 0.16, 0.20], dark: [0.05, 0.045, 0.09], water: [0.012, 0.035, 0.06] },
  { e: 0.02, zen: [0.085, 0.125, 0.26], hor: [0.88, 0.47, 0.30], glow: [2.2, 0.8, 0.25], sun: [2.6, 1.20, 0.60], lit: [1.35, 0.62, 0.40], dark: [0.24, 0.17, 0.24], water: [0.03, 0.075, 0.10] },
  { e: 0.20, zen: [0.10, 0.23, 0.52], hor: [0.80, 0.62, 0.46], glow: [1.7, 0.95, 0.42], sun: [4.0, 2.65, 1.55], lit: [1.45, 1.15, 0.88], dark: [0.38, 0.36, 0.42], water: [0.018, 0.115, 0.14] },
  { e: 0.50, zen: [0.085, 0.24, 0.60], hor: [0.52, 0.67, 0.82], glow: [1.0, 0.85, 0.6], sun: [4.5, 3.9, 3.1], lit: [1.40, 1.36, 1.28], dark: [0.46, 0.52, 0.62], water: [0.014, 0.14, 0.17] },
  { e: 1.00, zen: [0.075, 0.23, 0.60], hor: [0.47, 0.66, 0.85], glow: [0.9, 0.85, 0.7], sun: [4.7, 4.2, 3.5], lit: [1.42, 1.40, 1.36], dark: [0.50, 0.56, 0.66], water: [0.012, 0.15, 0.18] },
];

export class Sky {
  constructor(renderer, scene) {
    this.renderer = renderer; this.scene = scene;
    const mat = new T.ShaderMaterial({
      uniforms: { uTrueSun: U.uTrueSun, uMoonDir: U.uMoonDir, uZenith: U.uZenith, uHorizon: U.uHorizon, uGlow: U.uGlow, uCloudLit: U.uCloudLit, uCloudDark: U.uCloudDark, uNight: U.uNight, uCloudCover: U.uCloudCover, uNoise: U.uNoise, uTime: U.uTime, uEnv: { value: 0 }, uFogCol: U.uFogCol, uCamUnder: U.uCamUnder },
      side: T.BackSide, depthWrite: false,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(modelViewMatrix)*position,1.); gl_Position=p.xyww; }',
      fragmentShader: SKY_GLSL + CLOUD_GLSL + /* glsl */`
        varying vec3 vD; uniform float uEnv,uCamUnder; uniform vec3 uFogCol;
        float hash(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
        void main(){
          vec3 d=normalize(vD); vec3 c=skyBase(d);
          if(uEnv>.5){ if(d.y<0.) c=mix(c,uHorizon*vec3(.30,.32,.26),smoothstep(0.,-.25,d.y)); vec4 k=clouds(d,0); gl_FragColor=vec4(min(mix(c,k.rgb,k.a*.8),vec3(6.)),1.); return; }
          if(uCamUnder>.5){ gl_FragColor=vec4(uFogCol,1.); return; }
          // Stars
          if(uNight>.01&&d.y>0.){ vec3 g=d*190.; vec3 id=floor(g); float r=hash(id); float st=smoothstep(.45,.0,length(fract(g)-.5))*step(.9925,r); float tw=.65+.35*sin(uTime*2.5+r*900.); c+=st*tw*uNight*mix(vec3(.75,.85,1.3),vec3(1.3,1.05,.8),fract(r*917.))*1.6*smoothstep(0.,.25,d.y);
            float mw=texture2D(uNoise,d.xz*.45+d.y*.2).r; float band=exp(-pow(dot(d,normalize(vec3(.6,.35,-.7)))*3.,2.)); c+=band*pow(mw,2.)*vec3(.05,.06,.10)*uNight; }
          // Sun and moon discs
          float s=dot(d,uTrueSun); c+=uGlow*smoothstep(.99955,.99985,s)*22.;
          float m=dot(d,uMoonDir); if(m>.999){ vec3 u=normalize(cross(uMoonDir,vec3(0,1,0))),v=cross(u,uMoonDir); vec2 q=vec2(dot(d,u),dot(d,v))*20.; float cr=texture2D(uNoise,q*.35+.3).r; c+=smoothstep(.99955,.99972,m)*(.75+.7*cr)*vec3(1.5,1.55,1.6)*uNight; }
          c+=pow(max(m,0.),260.)*vec3(.10,.13,.2)*uNight;
          vec4 k=clouds(d,1); c=mix(c,k.rgb,k.a);
          c=mix(uFogCol,c,smoothstep(-.01,.10,d.y));
          gl_FragColor=vec4(c,1.);
        }`,
    });
    this.dome = new T.Mesh(new T.SphereGeometry(1, 48, 24), mat);
    this.dome.frustumCulled = false; this.dome.renderOrder = 10;
    scene.add(this.dome);

    this.sun = new T.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.0002; this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);
    this.fill = new T.HemisphereLight(0xffffff, 0x887755, 0.0);
    scene.add(this.fill);

    this.envMat = new T.ShaderMaterial({ side: T.BackSide, depthWrite: false, fragmentShader: mat.fragmentShader, uniforms: { ...mat.uniforms, uEnv: { value: 1 } } });
    this.envMat.vertexShader = 'varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }';
    this.envScene = new T.Scene();
    this.envScene.add(new T.Mesh(new T.SphereGeometry(10, 32, 16), this.envMat));
    this.pmrem = new T.PMREMGenerator(renderer);
    this.envAge = 1e9; this.lastSun = new T.Vector3();
    this.time = 0.34;            // 0 = midnight, 0.25 = sunrise, 0.5 = noon
    this.dayLength = 900;        // seconds
  }

  setShadow(size, range) {
    const c = this.sun.shadow.camera;
    this.range = range;
    c.left = c.bottom = -range; c.right = c.top = range; c.near = 1; c.far = 260; c.updateProjectionMatrix();
    this.sun.shadow.mapSize.set(size, size);
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
  }

  update(dt, focus) {
    // Nights pass a little faster than days
    const night = this.time < 0.22 || this.time > 0.80;
    this.time = (this.time + dt / this.dayLength * (night ? 1.7 : 1)) % 1;
    const a = (this.time - 0.25) * Math.PI * 2;
    const S = U.uTrueSun.value.set(Math.cos(a) * 0.88, Math.sin(a), Math.sin(a) * 0.42 + 0.34).normalize();
    U.uMoonDir.value.set(-S.x, -S.y * 0.9 + 0.12, -0.42).normalize();
    const e = S.y;
    this.elev = e;
    let i = 0; while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const A = KEYS[i], B = KEYS[i + 1], t = clamp((e - A.e) / (B.e - A.e), 0, 1);
    const mix = (c, k) => c.setRGB(lerp(A[k][0], B[k][0], t), lerp(A[k][1], B[k][1], t), lerp(A[k][2], B[k][2], t), T.LinearSRGBColorSpace);
    mix(U.uZenith.value, 'zen'); mix(U.uHorizon.value, 'hor'); mix(U.uGlow.value, 'glow'); mix(U.uSunCol.value, 'sun');
    mix(U.uCloudLit.value, 'lit'); mix(U.uCloudDark.value, 'dark'); mix(U.uWaterLit.value, 'water');
    U.uNight.value = smooth(-0.02, -0.22, e);
    U.uCloudCover.value = 0.50 + 0.14 * Math.sin(this.time * 19);
    // The light swaps from sun to moon while both are dim
    const swap = smooth(-0.13, -0.07, e);
    const D = U.uSunDir.value.copy(e > -0.1 ? S : U.uMoonDir.value);
    if (e > -0.1) D.y = Math.max(D.y, 0.045);
    D.normalize();
    const dim = Math.min(1, Math.abs(e + 0.1) / 0.05) * (e > -0.1 ? swap : 1);
    this.sun.color.copy(U.uSunCol.value);
    this.sun.intensity = dim * (e > -0.1 ? 1 : 2.1);
    this.exposure = lerp(1.0, 3.1, U.uNight.value) + 0.75 * Math.exp(-Math.pow((e - 0.0) / 0.13, 2));
    this.scene.environmentIntensity = 1.35;

    // Shadow camera follows in whole texels so edges don't shimmer
    const texel = 2 * this.range / this.sun.shadow.mapSize.x;
    const R = new T.Matrix4().lookAt(D, new T.Vector3(), new T.Vector3(0, 1, 0)), inv = R.clone().invert();
    const p = focus.clone().applyMatrix4(inv);
    p.x = Math.round(p.x / texel) * texel; p.y = Math.round(p.y / texel) * texel;
    p.applyMatrix4(R);
    this.sun.target.position.copy(p);
    this.sun.position.copy(p).addScaledVector(D, 130);

    this.envAge += dt;
    if (this.envAge > 1.5 && this.lastSun.distanceToSquared(S) > 0.0004) this.bakeEnv(S);
  }

  bakeEnv(S) {
    const rt = this.pmrem.fromScene(this.envScene, 0.02, 0.1, 100, { size: 64 });
    this.scene.environment = rt.texture;
    this.envRT?.dispose(); this.envRT = rt;
    this.envAge = 0; this.lastSun.copy(S);
  }
}
