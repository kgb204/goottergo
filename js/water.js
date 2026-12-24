// The sea: shares its waves with the physics, refracts and absorbs whatever is
// below it, and reflects the scene (screen-space rays, falling back to the sky).
import * as T from '../vendor/three.bundle.min.js?v=11';
import { U, SKY_GLSL, CLOUD_GLSL, WAVE_GLSL } from './shared.js?v=11';

function radialGrid() {
  const rings = 130, seg = 160, pos = new Float32Array((rings * seg + 1) * 3), idx = [];
  for (let r = 0; r < rings; r++) {
    const rad = 0.6 * Math.pow(1.0635, r) + r * 0.22 - 0.3;
    for (let s = 0; s < seg; s++) {
      const a = s / seg * Math.PI * 2, k = (r * seg + s + 1) * 3;
      pos[k] = Math.cos(a) * rad; pos[k + 2] = Math.sin(a) * rad;
      const n = (s + 1) % seg;
      if (r === 0) idx.push(0, 1 + n, 1 + s);
      else { const a0 = (r - 1) * seg + 1; idx.push(a0 + s, a0 + n, r * seg + 1 + s, a0 + n, r * seg + 1 + n, r * seg + 1 + s); }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.BufferAttribute(pos, 3)); g.setIndex(idx);
  return g;
}

export class Water {
  constructor() {
    this.scene = new T.Scene();
    this.mat = new T.ShaderMaterial({
      side: T.DoubleSide, defines: { SSR: 1 },
      uniforms: {
        uTrueSun: U.uTrueSun, uMoonDir: U.uMoonDir, uZenith: U.uZenith, uHorizon: U.uHorizon, uGlow: U.uGlow, uCloudLit: U.uCloudLit, uCloudDark: U.uCloudDark, uNight: U.uNight, uCloudCover: U.uCloudCover,
        uNoise: U.uNoise, uTime: U.uTime, uHeight: U.uHeight, uRippleN: U.uRippleN, uSunDir: U.uSunDir, uSunCol: U.uSunCol, uFogCol: U.uFogCol, uFogDen: U.uFogDen, uWaterLit: U.uWaterLit, uPlayer: U.uPlayer,
        tScene: { value: null }, tDepth: { value: null }, uNear: { value: 0.1 }, uFar: { value: 1000 }, uVP: { value: new T.Matrix4() }, uWake: { value: 0 },
      },
      vertexShader: WAVE_GLSL + /* glsl */`
        varying vec3 vP; varying vec4 vC; varying float vDep; uniform float uTime;
        void main(){ vec3 p=(modelMatrix*vec4(position,1.)).xyz; float d=abs(p.x)>512.||abs(p.z)>512.?30.:-terrainH(p.xz); vDep=d; float r=length(p.xz-cameraPosition.xz);
          p.y=waves(p.xz,uTime).x*waveAmp(d)*smoothstep(420.,120.,r); vP=p; vC=projectionMatrix*viewMatrix*vec4(p,1.); gl_Position=vC; }`,
      fragmentShader: SKY_GLSL + CLOUD_GLSL + WAVE_GLSL + /* glsl */`
        varying vec3 vP; varying vec4 vC; varying float vDep;
        uniform sampler2D tScene,tDepth,uRippleN; uniform float uNear,uFar,uFogDen,uWake; uniform vec3 uSunDir,uSunCol,uFogCol,uWaterLit,uPlayer; uniform mat4 uVP;
        float lin(float d){ return uNear*uFar/(uFar-d*(uFar-uNear)); }
        float dep(vec2 u){ return lin(texture2D(tDepth,u).x); }
        vec3 rip(vec2 u){ return texture2D(uRippleN,u).xyz*2.-1.; }
        vec4 ssr(vec3 P,vec3 R,float jit){
          #ifdef SSR
          float st=.35; vec3 q=P; float t=st*jit;
          for(int i=0;i<26;i++){ q=P+R*t; vec4 c=uVP*vec4(q,1.); if(c.w<uNear) break; vec2 u=c.xy/c.w*.5+.5; if(u.x<0.||u.x>1.||u.y>1.||u.y<0.) break;
            float z=dep(u); if(z<c.w&&c.w-z<st*1.6+.4){ float a=0.,b=1.; vec3 q0=P+R*(t-st); for(int k=0;k<5;k++){ float m=(a+b)*.5; c=uVP*vec4(mix(q0,q,m),1.); u=c.xy/c.w*.5+.5; if(dep(u)<c.w) b=m; else a=m; }
              vec2 e=smoothstep(vec2(0.),vec2(.12),u)*smoothstep(vec2(0.),vec2(.12),1.-u); return vec4(min(texture2D(tScene,u).rgb,vec3(8.)),e.x*smoothstep(1.,.88,u.y)); }
            st*=1.2; t+=st; }
          #endif
          return vec4(0.); }
        void main(){
          vec2 uv=vC.xy/vC.w*.5+.5; float wz=vC.w, sz=dep(uv);
          if(sz<wz-.002) discard;
          vec3 V=vP-cameraPosition; float dist=length(V); V/=dist; bool under=!gl_FrontFacing;
          vec3 w=waves(vP.xz,uTime); float amp=waveAmp(vDep); float calm=mix(.45,1.,smoothstep(.5,8.,vDep));
          vec2 g=w.yz*amp; float lod=1./(1.+dist*.02);
          vec3 r1=rip(vP.xz*.11+uTime*vec2(.016,.011)), r2=rip(vP.xz*.29-uTime*vec2(.021,-.017)), r3=rip(vP.xz*.031+uTime*vec2(-.004,.006));
          vec2 rp=(r1.xy*.5+r2.xy*.42*lod+r3.xy*.7)*.21*calm;
          // Rings spreading from the swimming otter
          vec2 pd=vP.xz-uPlayer.xz; float pr=length(pd); float ring=sin(pr*7.-uTime*9.)*exp(-pr*.85)*uWake; rp+=pd/max(pr,.05)*ring*.30;
          vec3 N=normalize(vec3(-g.x-rp.x,1.,-g.y-rp.y));
          vec3 col;
          if(under){
            vec3 rf=refract(V,-N,1.33); vec3 deep=uFogCol;
            if(dot(rf,rf)<.01) col=deep*1.25+uWaterLit*.3; else { vec4 k=clouds(rf,0); vec3 s=mix(skyBase(rf),k.rgb,k.a); s+=uSunCol*pow(max(dot(rf,uSunDir),0.),90.)*2.5; float F=pow(1.-max(dot(V,N),0.),4.); col=mix(s*vec3(.62,.92,.95),deep,clamp(F*1.4,0.,1.)); }
            col=mix(uFogCol,col,exp(-dist*dist*uFogDen*uFogDen)); gl_FragColor=vec4(col,1.); return; }
          float NV=max(dot(-V,N),.001);
          // What lies beneath, bent by the surface
          float path=sz-wz; vec2 ru=uv+N.xz*vec2(1.,-1.)*.055*clamp(path*.5,0.,1.)/(1.+dist*.05); float rz=dep(ru); if(rz<wz){ ru=uv; rz=sz; }
          path=max(rz-wz,0.)*dist/wz; vec3 below=texture2D(tScene,ru).rgb;
          vec3 light=uWaterLit*(1.+.35*max(dot(V,uSunDir),0.)); 
          vec3 body=below*exp(-path*vec3(.42,.105,.085))+light*(1.-exp(-path*.20))+uSunCol*vec3(.004,.030,.026)*(1.-exp(-path*.5))*exp(-path*.10);
          // Sunlight glowing through wave crests
          body+=uSunCol*vec3(.004,.035,.03)*max(w.x*amp+.1,0.)*pow(max(dot(V,uSunDir),0.),3.)*3.;
          vec3 R=reflect(V,N); R.y=abs(R.y)+.004; R=normalize(R); vec4 k=clouds(R,0); vec3 sky=mix(skyBase(R),k.rgb,k.a);
          vec4 sr=dist<260.?ssr(vP,R,.6+.7*fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)):vec4(0.); sky=mix(sky,sr.rgb,sr.a);
          float F=.02+.98*pow(1.-NV,5.); F*=mix(1.,.62,smoothstep(20.,300.,dist));
          col=mix(body,sky,F);
          vec3 H=normalize(uSunDir-V); float nh=max(dot(N,H),0.); col+=uSunCol*(pow(nh,1400.)*5.+pow(nh,220.)*.10)*(.3+F)*smoothstep(-.02,.05,uSunDir.y);
          // Foam: lapping lines at the shore, a rim around objects, whitecaps offshore
          float hT=vDep; vec3 fn=texture2D(uNoise,vP.xz*.16+N.xz*.25+uTime*.006).rgb; float brk=texture2D(uNoise,vP.xz*.9+N.xz*.5+uTime*.01).g; float fn2=texture2D(uNoise,vP.xz*.83+(fn.xy-.5)*.35-uTime*.012).b*.62+texture2D(uNoise,vP.xz*.47+(fn.yx-.5)*.4+uTime*.008).b*.5+smoothstep(.35,.8,brk)*.5-.08;
          float sh=smoothstep(1.35,.0,hT); float lines=smoothstep(.55,1.,sin(hT*5.2+uTime*.85+fn.x*5.))*sh; float edge=smoothstep(.16,.02,hT+(fn.y-.5)*.14);
          float foam=clamp(lines*.75+edge*.9,0.,1.)*smoothstep(.18,.75,fn2+edge*.4); foam+=smoothstep(.10,.0,path)*.35*smoothstep(.3,.8,fn2)*step(.3,hT);
          foam+=smoothstep(.36,.60,w.x*amp+(fn.x-.5)*.30)*smoothstep(.45,1.1,fn2+fn.y*.4)*smoothstep(13.,24.,vDep)*.55;
          foam+=uWake*smoothstep(1.1,.2,pr)*smoothstep(.35,.9,fn2)*.55;
          col=mix(col,(uSunCol*.24*max(uSunDir.y+.25,.2)+uHorizon*.62),clamp(foam,0.,.92));
          float fog=1.-exp(-dist*dist*uFogDen*uFogDen); col=mix(col,uFogCol,clamp(fog,0.,1.));
          gl_FragColor=vec4(col,1.); }`,
    });
    this.mesh = new T.Mesh(radialGrid(), this.mat);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }
}
