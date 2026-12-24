// All textures are generated at load time: tiling ground materials are baked on
// the GPU, foliage is painted on a 2D canvas. Nothing is downloaded.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { mkRng } from './noise.js?v=11';

const NOISE_GLSL = /* glsl */`
precision highp float; precision highp int;
varying vec2 vUv;
uvec2 pcg(uvec2 v){ v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; return v; }
vec2 h2(vec2 p){ return vec2(pcg(uvec2(ivec2(p)+32768)))*(1.0/4294967295.0); }
float h1(vec2 p){ return h2(p).x; }
vec2 gr(vec2 i,vec2 per,float sd){ float a=6.28318*h1(mod(i,per)+sd*131.0); return vec2(cos(a),sin(a)); }
// Tiling gradient noise: p covers 0..per across the texture
float pn(vec2 p,vec2 per,float sd){ vec2 i=floor(p),f=p-i,u=f*f*f*(f*(f*6.-15.)+10.);
  return 1.5*mix(mix(dot(gr(i,per,sd),f),dot(gr(i+vec2(1,0),per,sd),f-vec2(1,0)),u.x),
             mix(dot(gr(i+vec2(0,1),per,sd),f-vec2(0,1)),dot(gr(i+vec2(1,1),per,sd),f-vec2(1,1)),u.x),u.y); }
float pn(vec2 p,float per,float sd){ return pn(p,vec2(per),sd); }
float fbm(vec2 uv,float per,int oct,float sd){ float s=0.,a=.5; for(int i=0;i<oct;i++){ s+=a*pn(uv*per,per,sd+float(i)); per*=2.; a*=.5; } return s; }
float ridged(vec2 uv,float per,int oct,float sd){ float s=0.,a=.5; for(int i=0;i<oct;i++){ float n=1.-abs(pn(uv*per,per,sd+float(i))); s+=a*n*n; per*=2.; a*=.5; } return s; }
// x: nearest distance, y: edge distance, z: cell id
vec3 voro(vec2 uv,float per,float sd){ vec2 p=uv*per,i=floor(p),f=p-i; float d1=9.,d2=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ vec2 g=vec2(x,y),c=mod(i+g,per)+sd*57.; vec2 r=g+h2(c)-f; float d=dot(r,r); if(d<d1){d2=d1;d1=d;id=h1(c+7.);}else if(d<d2)d2=d; }
  return vec3(sqrt(d1),sqrt(d2)-sqrt(d1),id); }
vec4 layer(vec2 uv);
void main(){ gl_FragColor=layer(vUv); }
`;

// Each layer returns display-space albedo in rgb and surface height in a.
const LAYERS = {
  sand: /* glsl */`vec4 layer(vec2 uv){
    float big=fbm(uv,3.,4,1.), w=fbm(uv,4.,3,5.);
    float rip=sin((uv.y*18.+w*2.6)*6.28318)*.5+.5; rip=pow(rip,1.6)*(.55+.45*smoothstep(-.25,.3,big));
    float gr=h1(floor(uv*1024.)), g2=h1(floor(uv*512.)+91.);
    vec3 c=mix(vec3(.76,.66,.50),vec3(.86,.77,.61),.5+big*.9);
    c*=.90+.12*rip; c*=.90+.16*gr; c=mix(c,vec3(.42,.34,.27),step(.985,g2)*.55); c=mix(c,vec3(.97,.94,.88),step(.992,gr)*.6);
    vec3 v=voro(uv,34.,3.); float peb=smoothstep(.20,.12,v.x)*step(.93,v.z); c=mix(c,mix(vec3(.5,.45,.4),vec3(.93,.88,.8),fract(v.z*97.)),peb*.85);
    return vec4(c,.35*rip+.2*big+.09*gr+peb*.45+.2); }`,
  grass: /* glsl */`vec4 layer(vec2 uv){
    float big=fbm(uv,4.,4,2.), s=0.;
    // Overlapping tufts, each combed in its own direction
    for(int k=0;k<4;k++){ float fk=float(k); vec3 t=voro(uv+fk*.137,26.+fk*7.,fk+3.); float a=t.z*40.; vec2 d=vec2(cos(a),sin(a)); float l=pn(vec2(dot(uv,d)*230.,dot(uv,vec2(-d.y,d.x))*34.)+t.z*90.,997.,fk+20.); s=max(s,(l*.75+.18)*smoothstep(.75,.25,t.x)*(.7+.3*fk/3.)); }
    vec3 c=mix(vec3(.20,.25,.10),vec3(.38,.44,.18),clamp(.45+big*.8+s*.4,0.,1.));
    c=mix(c,vec3(.45,.40,.24),smoothstep(.12,.5,fbm(uv,9.,3,6.))*.6); c*=.8+.35*clamp(s+.4,0.,1.);
    return vec4(c,.4+.35*s+.25*big); }`,
  rock: /* glsl */`vec4 layer(vec2 uv){
    vec2 q=uv+.07*vec2(fbm(uv,4.,5,1.),fbm(uv,4.,5,2.));
    float r=ridged(q,4.,6,3.), f=fbm(q,8.,6,4.); vec3 v=voro(q*vec2(1.,1.),3.,5.); float crack=mix(1.,smoothstep(.0,.05,v.y+.05*fbm(uv,16.,3,8.)),.55)*(1.-.5*smoothstep(.90,.99,1.-abs(pn(q*vec2(5.,9.),vec2(5.,9.),21.))));
    float strata=pn(vec2(q.x*4.,q.y*28.),vec2(4.,28.),6.);
    float h=.45*r+.35*f+.26*strata+.07*v.z; h*=mix(.55,1.,crack);
    vec3 c=mix(vec3(.30,.29,.28),vec3(.56,.53,.48),clamp(h*1.25+.1,0.,1.)); c=mix(c,vec3(.50,.42,.33),smoothstep(.0,.45,fbm(uv,3.,3,9.))*.45);
    float li=smoothstep(.16,.4,fbm(uv,11.,4,12.)); c=mix(c,vec3(.62,.63,.50),li*.32); c*=mix(.6,1.,crack); c*=.92+.14*h1(floor(uv*1024.));
    return vec4(c,clamp(h,0.,1.)); }`,
  forest: /* glsl */`vec4 layer(vec2 uv){
    float big=fbm(uv,4.,4,3.); float n=0.; 
    for(int k=0;k<3;k++){ float fk=float(k); vec2 u=uv+.04*fbm(uv,5.,2,fk+20.); vec2 st=k==0?vec2(150.,26.):k==1?vec2(26.,150.):vec2(90.,90.); n=max(n,abs(pn(u*st,st,fk+3.))*.9); }
    vec3 lf=voro(uv,22.,6.); float leaf=smoothstep(.42,.25,lf.x)*step(.72,lf.z);
    vec3 c=mix(vec3(.17,.12,.08),vec3(.40,.29,.19),clamp(n*1.1+big*.4,0.,1.)); c=mix(c,mix(vec3(.45,.27,.12),vec3(.38,.34,.14),fract(lf.z*31.)),leaf*.75);
    float moss=smoothstep(.0,.35,fbm(uv,5.,4,14.)); c=mix(c,vec3(.23,.29,.10)*(.8+n*.5),moss*.75);
    return vec4(c,.3+.4*n+.22*big+leaf*.2); }`,
  bark: /* glsl */`vec4 layer(vec2 uv){
    vec2 q=uv+vec2(.025*fbm(uv,6.,3,1.),0.); float r=1.-abs(pn(q*vec2(16.,4.),vec2(16.,4.),2.)); r=min(r,1.-.7*abs(pn(q*vec2(32.,8.),vec2(32.,8.),3.))); float f=fbm(uv,24.,4,4.);
    float h=clamp(1.-pow(r,5.)*.95+f*.25,0.,1.); vec3 c=mix(vec3(.13,.10,.08),vec3(.45,.37,.30),h); c=mix(c,vec3(.36,.40,.22),smoothstep(.1,.45,fbm(uv,4.,4,8.))*.5); return vec4(c,h); }`,
  wood: /* glsl */`vec4 layer(vec2 uv){
    float pl=floor(uv.x*6.), e=abs(fract(uv.x*6.)-.5); float o=h1(vec2(pl,3.));
    float g=pn(vec2(uv.x*96.,uv.y*6.+o*6.),vec2(96.,6.),2.+pl)*.6+pn(vec2(uv.x*192.,uv.y*16.),vec2(192.,16.),9.)*.4; float gap=smoothstep(.5,.465,e);
    float h=(.55+.4*g)*gap; vec3 c=mix(vec3(.24,.19,.15),vec3(.60,.52,.43),clamp(.5+g*.6+(o-.5)*.35,0.,1.)); c*=mix(.25,1.,gap); return vec4(c,h); }`,
  // Data textures (not colours)
  noise: /* glsl */`vec4 layer(vec2 uv){ vec3 a=voro(uv+.03*vec2(fbm(uv,5.,2,1.),fbm(uv,5.,2,2.)),9.,2.);
    return vec4(.5+.75*fbm(uv,5.,7,1.), .5+.75*fbm(uv,16.,5,7.), pow(clamp(1.-a.y*1.55,0.,1.),5.), h1(floor(uv*512.))); }`,
  ripple: /* glsl */`vec4 layer(vec2 uv){ float h=.5+.42*(ridged(uv,5.,3,2.)-.45)+.30*fbm(uv,9.,5,5.); return vec4(vec3(h),h); }`,
};

const QUAD_VS = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

export function bakeTextures(renderer, size, aniso) {
  const scene = new T.Scene(), cam = new T.Camera();
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2));
  quad.frustumCulled = false; scene.add(quad);
  const target = () => {
    const rt = new T.WebGLRenderTarget(size, size, {
      wrapS: T.RepeatWrapping, wrapT: T.RepeatWrapping, generateMipmaps: true, depthBuffer: false,
      minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, anisotropy: aniso,
    });
    return rt;
  };
  const run = (mat, rt) => { quad.material = mat; renderer.setRenderTarget(rt); renderer.render(scene, cam); mat.dispose(); };
  const out = {};
  for (const [name, frag] of Object.entries(LAYERS)) {
    const rt = target();
    run(new T.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader: NOISE_GLSL + frag, depthTest: false, blending: T.NoBlending }), rt);
    out[name] = rt.texture;
    if (name === 'noise') continue;
    const strength = { sand: 1.5, grass: 3.2, rock: 5, forest: 3.5, bark: 4, wood: 2.5, ripple: 6 }[name] * (size / 1024);
    const nrt = target();
    run(new T.ShaderMaterial({
      vertexShader: QUAD_VS, depthTest: false, blending: T.NoBlending,
      uniforms: { t: { value: rt.texture }, px: { value: 1 / size }, s: { value: strength } },
      fragmentShader: `varying vec2 vUv; uniform sampler2D t; uniform float px,s;
        float H(float x,float y){ return textureLod(t,vUv+vec2(x,y)*px,0.).a; }
        void main(){ float dx=H(1.,0.)-H(-1.,0.)+.5*(H(2.,0.)-H(-2.,0.)), dy=H(0.,1.)-H(0.,-1.)+.5*(H(0.,2.)-H(0.,-2.));
          gl_FragColor=vec4(normalize(vec3(-dx*s,-dy*s,1.))*.5+.5,H(0.,0.)); }`,
    }), nrt);
    out[name + 'N'] = nrt.texture;
  }
  renderer.setRenderTarget(null);
  quad.geometry.dispose();
  return out;
}

// ─── Painted foliage ─────────────────────────────────────────────────────────
function canvasTex(w, h, paint, aniso) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d', { willReadFrequently: true });
  paint(g, w, h);
  const src = g.getImageData(0, 0, w, h).data;
  // Fill transparent texels with the average colour so mipmaps don't get dark halos
  let r = 0, gg = 0, b = 0, n = 0;
  for (let i = 0; i < src.length; i += 4) if (src[i + 3] > 128) { r += src[i]; gg += src[i + 1]; b += src[i + 2]; n++; }
  r /= n || 1; gg /= n || 1; b /= n || 1;
  const data = new Uint8Array(src.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = ((h - 1 - y) * w + x) * 4, d = (y * w + x) * 4, a = src[s + 3] / 255;
    const k = a > 0.5 ? 1 : a * 2;
    data[d] = src[s] * k + r * (1 - k); data[d + 1] = src[s + 1] * k + gg * (1 - k); data[d + 2] = src[s + 2] * k + b * (1 - k);
    data[d + 3] = src[s + 3];
  }
  const t = new T.DataTexture(data, w, h);
  t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = true;
  t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}
const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`;

export function paintFoliage(aniso) {
  const rng = mkRng(4242);
  const R = (a, b) => a + rng() * (b - a);

  // Spruce bough: base at left-centre, tip to the right
  const spruce = canvasTex(512, 256, (g, w, h) => {
    const needles = (x0, y0, x1, y1, len) => {
      const n = Math.hypot(x1 - x0, y1 - y0) / 1.5, ang = Math.atan2(y1 - y0, x1 - x0);
      for (let i = 0; i < n; i++) {
        const t = i / n, x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, l = len * (1 - t * 0.55) * R(0.7, 1.15);
        for (const s of [-1, 1]) {
          const a = ang + s * R(0.5, 1.05);
          g.strokeStyle = hsl(R(95, 135), R(24, 40), R(15, 34) + t * 7); g.lineWidth = R(1.3, 2.4);
          g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
        }
      }
    };
    g.lineCap = 'round';
    g.strokeStyle = '#4a3626'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w * 0.9, h / 2); g.stroke();
    for (let i = 0; i < 15; i++) {
      const t = 0.03 + i / 15 * 0.86, x = w * t, L = (1 - t) * 118 + 24;
      for (const s of [-1, 1]) {
        const a = s * R(0.55, 0.85), ex = x + Math.cos(a) * L, ey = h / 2 + Math.sin(a) * L;
        g.strokeStyle = '#4a3626'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, h / 2); g.lineTo(ex, ey); g.stroke();
        needles(x, h / 2, ex, ey, 19);
      }
    }
    needles(0, h / 2, w * 0.95, h / 2, 25);
  }, aniso);

  const leafShape = (g, x, y, a, l, wd) => {
    g.save(); g.translate(x, y); g.rotate(a);
    g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(l * 0.3, -wd, l * 0.75, -wd * 0.8, l, 0); g.bezierCurveTo(l * 0.75, wd * 0.8, l * 0.3, wd, 0, 0); g.fill();
    g.globalAlpha = 0.35; g.strokeStyle = '#d8e090'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(l * 0.9, 0); g.stroke();
    g.restore();
  };
  // Broadleaf spray
  const leaves = canvasTex(256, 256, (g, w) => {
    for (let i = 0; i < 125; i++) {
      const a = R(0, 6.28), r = Math.sqrt(rng()) * w * 0.38;
      g.fillStyle = hsl(R(72, 104), R(28, 44), R(17, 24) + i * 0.12);
      leafShape(g, w / 2 + Math.cos(a) * r, w / 2 + Math.sin(a) * r, a + R(-1, 1), R(22, 34), R(8, 12));
    }
  }, aniso);
  // Fern frond, base at the bottom
  const fern = canvasTex(128, 256, (g, w, h) => {
    g.strokeStyle = '#4c5a26'; g.lineWidth = 3; g.beginPath(); g.moveTo(w / 2, h); g.lineTo(w / 2, 8); g.stroke();
    for (let i = 0; i < 26; i++) {
      const t = i / 26, y = h - 14 - t * (h - 26), L = Math.sin(Math.PI * Math.pow(t * 0.93 + 0.07, 0.7)) * 58 + 4;
      for (const s of [-1, 1]) { g.fillStyle = hsl(R(82, 104), R(40, 55), R(22, 38)); leafShape(g, w / 2, y, s > 0 ? -0.35 : Math.PI + 0.35, L, 5.2); }
    }
  }, aniso);
  // Kelp blade, base at the bottom
  const kelp = canvasTex(64, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#5e4c17'); gr.addColorStop(0.5, '#8a7422'); gr.addColorStop(1, '#a88f35');
    g.fillStyle = gr; g.beginPath(); g.moveTo(w / 2, h);
    for (let i = 0; i <= 40; i++) { const t = i / 40; g.lineTo(w / 2 - Math.sin(Math.PI * Math.pow(t, 0.6)) * 25 - Math.sin(t * 40) * 2.5, h - t * h); }
    for (let i = 40; i >= 0; i--) { const t = i / 40; g.lineTo(w / 2 + Math.sin(Math.PI * Math.pow(t, 0.6)) * 25 + Math.sin(t * 37) * 2.5, h - t * h); }
    g.fill();
    for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(50,38,8,${R(0.08, 0.3)})`; g.lineWidth = R(1, 3); const x = R(12, 52); g.beginPath(); g.moveTo(w / 2, h); g.quadraticCurveTo(x, h * 0.6, x, h * 0.1); g.stroke(); }
    g.globalCompositeOperation = 'source-atop';
  }, aniso);
  // Wildflower: 4 variants in a strip
  const flower = canvasTex(256, 128, (g) => {
    ['#f4f0e4', '#e8b820', '#8d63c4', '#e0709a'].forEach((col, k) => {
      const ox = k * 64 + 32;
      g.strokeStyle = '#4c6a28'; g.lineWidth = 3; g.beginPath(); g.moveTo(ox, 128); g.quadraticCurveTo(ox + 5, 80, ox, 34); g.stroke();
      g.fillStyle = '#4c6a28'; leafShape(g, ox, 104, -0.7, 22, 5); leafShape(g, ox, 92, Math.PI + 0.7, 20, 5);
      const n = [13, 8, 6, 5][k];
      for (let i = 0; i < n; i++) { g.fillStyle = col; leafShape(g, ox, 32, i / n * 6.283, 25, [4, 7, 8, 9][k]); }
      g.fillStyle = k === 1 ? '#7a4a10' : '#e0a81c'; g.beginPath(); g.arc(ox, 32, 6, 0, 7); g.fill();
    });
  }, aniso);
  return { spruce, leaves, fern, kelp, flower };
}
