// Landmarks (lighthouse, shipwreck, pier, home holt), clams and particles.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { U, patch } from './shared.js?v=11';
import { Builder, V, solidMaterial, lay } from './flora.js?v=11';
import { mkRng, noise2, noise3, clamp, lerp, damp, smooth } from './noise.js?v=11';
import * as W from './world.js?v=11';

export class Props {
  constructor(scene, water, tex, flora) {
    this.scene = scene; const pl = W.places, rng = mkRng(2025), R = (a, b) => a + rng() * (b - a);
    const wood = solidMaterial(tex, 'wood', { uv: true, scale: 1, bump: 0.8 }), woodBox = solidMaterial(tex, 'wood', { scale: 0.55, bump: 0.7 }), grey = solidMaterial(tex, 'wood', { scale: 0.5, tint: [0.55, 0.52, 0.5], bump: 1 });
    wood.side = T.DoubleSide;
    const add = (g, m, x = 0, y = 0, z = 0, ry = 0, sh = true) => { const o = new T.Mesh(g, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = sh; scene.add(o); return o; };
    this.lamps = []; this.lanterns = [];
    const glow = (x, y, z, size, col) => {
      const m = new T.Mesh(new T.PlaneGeometry(1, 1), fxMaterial(water, col, 'glow')); m.position.set(x, y, z); m.scale.setScalar(size); m.renderOrder = 5; water.scene.add(m);
      m.onBeforeRender = (r, s, cam) => { m.quaternion.copy(cam.quaternion); m.updateMatrixWorld(); m.modelViewMatrix.multiplyMatrices(cam.matrixWorldInverse, m.matrixWorld); };
      this.lamps.push(m); return m;
    };
    this.glow = glow;

    // ── Lighthouse
    {
      const { x, z } = pl.lighthouse; let y = 1e9; for (let a = 0; a < 12; a++) y = Math.min(y, W.heightAt(x + Math.cos(a) * 2.8, z + Math.sin(a) * 2.8));
      const plaster = solidMaterial(tex, 'rock', { scale: 0.5, tint: [3.0, 2.95, 2.8], bump: 0.25, wet: false }), red = solidMaterial(tex, 'rock', { scale: 0.6, tint: [2.1, 0.30, 0.20], bump: 0.25, wet: false, rough: 0.6 }), iron = new T.MeshStandardMaterial({ color: 0x1a1d1f, roughness: 0.55, metalness: 0.5 });
      const lathe = p => new T.LatheGeometry(p.map(q => new T.Vector2(...q)), 40), rad = h => 2.5 - h * 0.062;
      add(new T.CylinderGeometry(3.4, 3.7, 1.6, 36), solidMaterial(tex, 'rock', { scale: 0.4, wet: false }), x, y + 0.1, z);
      add(lathe([[rad(0), 0], [rad(5), 5]]), plaster, x, y + 0.8, z); add(lathe([[rad(5), 5], [rad(8), 8]]), red, x, y + 0.8, z); add(lathe([[rad(8), 8], [rad(12.5), 12.5], [2.35, 13.2], [2.35, 13.4], [0, 13.4]]), plaster, x, y + 0.8, z);
      add(lathe([[1.35, 13.4], [1.35, 14.1]]), red, x, y + 0.8, z); add(lathe([[1.62, 16.0], [1.55, 16.2], [0.9, 16.9], [0.25, 17.25], [0.12, 17.7], [0, 17.75]]), red, x, y + 0.8, z);
      const rail = new Builder(); for (let k = 0; k < 20; k++) { const a = k / 20 * 6.283; rail.tube([V(Math.cos(a) * 2.25, 13.4, Math.sin(a) * 2.25), V(Math.cos(a) * 2.25, 14.35, Math.sin(a) * 2.25)], () => 0.022, 5); }
      for (const h of [13.9, 14.35]) rail.tube(Array.from({ length: 41 }, (_, k) => V(Math.cos(k / 40 * 6.283) * 2.25, h, Math.sin(k / 40 * 6.283) * 2.25)), () => 0.025, 5);
      for (let k = 0; k < 10; k++) { const a = k / 10 * 6.283; rail.tube([V(Math.cos(a) * 1.33, 14.1, Math.sin(a) * 1.33), V(Math.cos(a) * 1.33, 16.05, Math.sin(a) * 1.33)], () => 0.035, 5); }
      add(rail.geo(), iron, x, y + 0.8, z);
      add(new T.CylinderGeometry(1.3, 1.3, 1.95, 28, 1, true), new T.MeshStandardMaterial({ color: 0x9fc4cc, roughness: 0.05, metalness: 0.6, side: T.DoubleSide, wireframe: false, alphaTest: 0 }), x, y + 15.88, z).visible = false;
      this.lensMat = new T.MeshStandardMaterial({ color: 0xfff0c8, emissive: 0xffd890, emissiveIntensity: 0, roughness: 0.1 }); add(new T.SphereGeometry(0.55, 20, 14), this.lensMat, x, y + 15.9, z);
      const dw = Math.atan2(-x, -z); add(new T.BoxGeometry(1.0, 1.9, 0.3), grey, x + Math.sin(dw) * 2.42, y + 1.7, z + Math.cos(dw) * 2.42, dw); add(new T.BoxGeometry(1.4, 0.8, 1.6), solidMaterial(tex, 'rock', { scale: 0.4, wet: false }), x + Math.sin(dw) * 3.9, y + 0.0, z + Math.cos(dw) * 3.9, dw);
      for (const h of [4.2, 7.4, 10.4]) add(new T.BoxGeometry(0.55, 0.85, 0.3), iron, x + Math.sin(dw) * (rad(h) - 0.06), y + 0.8 + h, z + Math.cos(dw) * (rad(h) - 0.06), dw);
      W.addPost(x, z, 2.55, y + 14); for (let k = 0; k < 8; k++) W.addDeck(x, y + 0.9, z, k * Math.PI / 8, 3.35, 1.35, 1.6);
      W.addDeck(x + Math.sin(dw) * 3.9, y + 0.4, z + Math.cos(dw) * 3.9, dw, 0.7, 0.8, 0.8);
      glow(x, y + 15.9, z, 9, [1, 0.82, 0.5]);
      this.beam = new T.Group(); this.beam.position.set(x, y + 15.9, z); water.scene.add(this.beam);
      for (const s of [0, Math.PI]) { const g = new T.CylinderGeometry(6.5, 0.45, 120, 24, 1, true).translate(0, 60, 0).rotateX(Math.PI / 2 - 0.02).rotateY(s); const m = new T.Mesh(g, fxMaterial(water, [1, 0.86, 0.6], 'beam')); m.frustumCulled = false; m.renderOrder = 4; this.beam.add(m); }
      this.sisterSpot = { x: x + Math.sin(dw + 0.75) * 5.2, z: z + Math.cos(dw + 0.75) * 5.2 };
    }

    // ── Shipwreck: a lofted hull with sprung planks, half buried on the cay
    {
      const { x, z } = pl.wreck, L = 9.5, sec = t => { const f = 1 - Math.pow(Math.abs(t * 1.02 - 0.08), 2.6); return { w: 2.7 * Math.pow(Math.max(f, 0.0), 0.62) + 0.05, h: 2.5 + 1.5 * t * t + (t > 0 ? 0.5 * t : 0), keel: -0.2 + 0.9 * Math.pow(Math.max(0, t), 4) }; };
      const at = (t, v, s) => { const c = sec(t), a = v * 1.42; return V(s * c.w * Math.pow(Math.sin(a), 0.72), c.keel + c.h * (1 - Math.cos(a)) * 1.02, t * L); };
      const b = new Builder(), pl2 = 13;
      for (const s of [1, -1]) for (let k = 0; k < pl2; k++) {
        const cuts = [[-0.97, s > 0 && k > 6 ? R(-0.25, 0.05) : R(0.2, 0.5)], [R(0.52, 0.6), k > 8 && s < 0 ? 0.75 : 0.985]]; if (rng() < 0.12) cuts.shift();
        for (const [a, e] of cuts) {
          const n = 12, sp = rng() < 0.2 ? R(0.15, 0.5) : 0; let pa, pb;
          for (let i = 0; i <= n; i++) {
            const t = lerp(a, e, i / n), o = i === n || i === 0 ? sp : 0, A = at(t, k / pl2, s), B2 = at(t, (k + 0.93) / pl2, s), nn = V(s, 0.25, 0); A.x += s * o; B2.x += s * o;
            const q = b.v(A.x, A.y, A.z, nn.x, nn.y, nn.z, (k % 6) / 6 + 0.012, t * 5 + k), w = b.v(B2.x, B2.y, B2.z, nn.x, nn.y, nn.z, (k % 6) / 6 + 0.155, t * 5 + k);
            if (i) b.i.push(pa, pb, q, pb, w, q); pa = q; pb = w;
          }
        }
      }
      for (let i = 0; i < 17; i++) { const t = -0.92 + i * 0.112; for (const s of [1, -1]) b.tube(Array.from({ length: 9 }, (_, k) => { const p = at(t, k / 8 * R(0.95, 1.06), s); p.x *= 0.95; return p; }), () => 0.085, 5, 0.4); }
      b.tube(Array.from({ length: 13 }, (_, i) => { const t = -1 + i / 6, c = sec(t); return V(0, c.keel - 0.1, t * L); }), () => 0.17, 6, 0.3); b.tube([V(0, 0.5, L * 0.99), V(0, 2.8, L * 1.05), V(0, 4.6, L * 1.12)], () => 0.17, 6, 0.3);
      for (let i = 0; i < 12; i++) { const zc = -8 + i * 0.62, w = sec(zc / L).w * 0.90; b.strip([V(-w, 1.75, zc), V(0, 1.82, zc), V(w, 1.75, zc)], () => V(0, 0, 0.27), () => V(0, 1, 0), (i % 6) / 6 + 0.01, (i % 6) / 6 + 0.156, 'v'); }
      b.tube([V(0.1, 0.4, 0.8), V(0.5, 4, 0.6), V(1.1, 8.2, 0.2)], t => 0.24 - t * 0.07, 10, 0.3); b.tube([V(-2.2, 6.3, 1.4), V(0.85, 6.6, 0.35), V(3.4, 6.0, -0.8)], () => 0.09, 6, 0.3);
      const g = b.geo(), yaw = 2.35, roll = 0.24; g.computeVertexNormals(); g.rotateZ(roll); g.rotateX(-0.05);
      const y = W.heightAt(x, z) - 0.65; add(g, solidMaterial(tex, 'wood', { uv: true, scale: 1, tint: [0.72, 0.66, 0.60], bump: 1, moss: 0 }), x, y, z, yaw).material.side = T.DoubleSide;
      // Collide with hull, ribs and deck but not mast
      const solid = { n: 81, r: 11, h: new Float32Array(81 * 81).fill(-100) }, p = g.attributes.position, ix = g.index.array, gx = v => (v / 11 * 0.5 + 0.5) * 80;
      for (let i = 0; i < ix.length; i += 3) { let my = 0; for (let k = 0; k < 3; k++) my = Math.max(my, p.getY(ix[i + k])); if (my > 4.9) continue; for (let u = 0; u <= 6; u++) for (let v = 0; v <= 6 - u; v++) { const a = u / 6, c = v / 6, d = 1 - a - c, X = p.getX(ix[i]) * a + p.getX(ix[i + 1]) * c + p.getX(ix[i + 2]) * d, Y = p.getY(ix[i]) * a + p.getY(ix[i + 1]) * c + p.getY(ix[i + 2]) * d, Z = p.getZ(ix[i]) * a + p.getZ(ix[i + 1]) * c + p.getZ(ix[i + 2]) * d; const I = Math.round(gx(X)), J2 = Math.round(gx(Z)); if (I >= 0 && J2 >= 0 && I < 81 && J2 < 81) solid.h[J2 * 81 + I] = Math.max(solid.h[J2 * 81 + I], Y); } }
      W.addRock(x, y, z, yaw, 1, solid);
      for (const [dx, dz, s] of [[6, 3, 0.55], [7.2, 2, 0.45], [-5, -7, 0.6]]) { const X = x + dx, Z = z + dz, H = W.heightAt(X, Z); add(new T.BoxGeometry(s * 1.6, s * 1.6, s * 1.6), woodBox, X, H + s * 0.6, Z, R(0, 3)); W.addDeck(X, H + s * 1.4, Z, 0, s * 0.8, s * 0.8, 2); }
      // Finn waits on open sand beside the hull: pick the spot with the clearest view all round
      const clear = (X, Z) => { const h = W.heightAt(X, Z); return W.surfaceAt(X, Z) < h + 0.05 ? h : -9; }; let best = -1;
      for (let q = 5; q <= 13; q += 0.5) for (let i = 0; i < 32; i++) {
        const an = i / 32 * Math.PI * 2, X = x + Math.cos(an) * q, Z = z + Math.sin(an) * q, h = clear(X, Z); if (h < 0.5 || h > 2) continue;
        let open = 0, room = true;
        for (let k = 0; k < 16; k++) { const c = Math.cos(k * 0.3927), n = Math.sin(k * 0.3927); if (clear(X + c * 1.4, Z + n * 1.4) < 0.3) { room = false; break; } let d = 1.4; while (d < 9 && clear(X + c * d, Z + n * d) > -9) d += 0.4; open += Math.min(d, 9); }
        const score = open - q * 3; if (room && score > best) { best = score; this.brotherSpot = { x: X, z: Z }; }
      }
    }

    // ── Pier
    {
      const s = pl.pier, a = 0.12, dx = Math.sin(a), dz = Math.cos(a), b = new Builder(), LN = 26, y = 1.45; let n = 0;
      const planks = [], box = (w, h, d, x, yy, z, rx = 0) => { const g = new T.BoxGeometry(w, h, d); g.rotateY(rx); g.translate(x, yy, z); planks.push(g); };
      for (let i = 0; i < LN / 0.3; i++) if (rng() > 0.03) box(2.1 + R(-0.06, 0.06), 0.07, 0.26, R(-0.03, 0.03), y - 0.035 + R(-0.008, 0.008), i * 0.3, R(-0.02, 0.02));
      box(0.14, 0.2, LN, -0.8, y - 0.17, LN / 2); box(0.14, 0.2, LN, 0.8, y - 0.17, LN / 2);
      const wx = (lx, lz) => [s.x + lx * dz + lz * dx, s.z - lx * dx + lz * dz];
      for (let i = 0; i <= 8; i++) for (const sd of [-1, 1]) { const lz = i * 3.2 + 0.3, [X, Z] = wx(sd * 1.0, lz), g = W.heightAt(X, Z), tp = i % 2 ? y + 0.05 : y + 0.75; planks.push(new T.CylinderGeometry(0.11, 0.13, tp - g + 1, 10).translate(sd * 1.0, (tp + g - 1) / 2, lz)); W.addPost(X, Z, 0.13, tp); }
      add(T.mergeGeometries(planks), woodBox, s.x, 0, s.z, a); W.addDeck(s.x + dx * LN / 2, y, s.z + dz * LN / 2, a, 1.05, LN / 2, 0.3); W.addDeck(s.x - dx * 1.2, y - 0.2, s.z - dz * 1.2, a, 1.05, 1.3, 1.5, 0.15);
      add(new T.BoxGeometry(2.1, 0.12, 2.7), woodBox, s.x - dx * 1.2, y - 0.26, s.z - dz * 1.2, a).rotation.x = -0.15;
      const [lx, lz] = wx(-1.0, 25.9); this.lanternMat = new T.MeshStandardMaterial({ color: 0xffe0a0, emissive: 0xffa040, emissiveIntensity: 0 }); add(new T.CylinderGeometry(0.09, 0.09, 0.22, 10), this.lanternMat, lx, y + 0.95, lz); add(new T.ConeGeometry(0.15, 0.12, 10), new T.MeshStandardMaterial({ color: 0x222222, roughness: 0.5, metalness: 0.6 }), lx, y + 1.12, lz); glow(lx, y + 0.95, lz, 2.2, [1, 0.55, 0.2]);
    }

    // ── Home holt: a driftwood den with a nest of dry grass
    {
      const h = pl.home, cx = h.x - 6, cz = h.z - 6, y = W.heightAt(cx, cz);
      for (let i = 0; i < 11; i++) { const a = -2.5 + i / 10 * 3.3, o = new T.Mesh(flora.logGeo, flora.driftMat); o.scale.set(0.8, 0.8, 0.88); o.position.set(cx + Math.sin(a) * 1.35, y + 1.05, cz + Math.cos(a) * 1.35); o.rotation.order = 'YXZ'; o.rotation.set(0.96, a, 0); o.castShadow = o.receiveShadow = true; scene.add(o); }
      for (let i = 0; i < 4; i++) { const g = new T.Mesh(flora.logGeo, flora.driftMat); const X = h.x + [5, -11, 9, -1][i], Z = h.z + [-7, 1, 2, -13][i], A = [0.5, 1.9, 2.6, 1.3][i]; const [h2, pt, sl] = lay(X, Z, A, 1.95); g.position.set(X, h2 + 0.10, Z); g.rotation.order = 'YXZ'; g.rotation.set(pt, A, 0); g.scale.setScalar(1.15); g.castShadow = g.receiveShadow = true; scene.add(g); W.addDeck(X, h2 + 0.29, Z, A, 0.24, 2.2, 0.5, sl); }
      const n = new Builder(); for (let i = 0; i < 420; i++) { const a = R(0, 6.28), r = R(0.35, 1.0), l = R(0.25, 0.5), t = a + 1.5 + R(-0.5, 0.5), p = V(cx + Math.cos(a) * r, y + 0.03 + r * r * 0.13 + R(0, 0.07), cz + Math.sin(a) * r); n.strip([p, V(p.x + Math.cos(t) * l, p.y + R(-0.02, 0.10), p.z + Math.sin(t) * l)], () => V(0.007, 0.004, 0.007), () => V(0, 1, 0)); }
      const m = new T.MeshStandardMaterial({ color: 0xa8843f, roughness: 0.9, side: T.DoubleSide }); add(n.geo(), m);
      W.addPost(cx - 0.6, cz - 0.9, 0.9, y + 2.2); this.den = { x: cx, z: cz, y };
    }
  }

  update(dt, cam) {
    const n = U.uNight.value, on = smooth(0.05, 0.5, n) ;
    this.lensMat.emissiveIntensity = on * 9; this.lanternMat.emissiveIntensity = on * 6; for (const m of this.lanterns) m.emissiveIntensity = on * 2.2; this.beam.rotation.y += dt * 0.55; this.beam.visible = on > 0.01;
    this.beam.children.forEach(b => { b.material.uniforms.uI.value = on * 0.16; });
    for (const l of this.lamps) { l.visible = on > 0.01; l.material.uniforms.uI.value = on * 0.8; }
  }
}

// A soft shaft of light: golden over a lost otter, green over the cove when it is time to go home
export class Beacon {
  constructor(water, col = [1, 0.70, 0.20], tall = 26) {
    this.mat = fxMaterial(water, col, 'beam'); this.i = 0;
    this.mesh = new T.Mesh(new T.CylinderGeometry(0.75, 0.55, tall, 20, 1, true).translate(0, tall / 2, 0), this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; water.scene.add(this.mesh);
  }
  // Fades out as you arrive, so it never hides the otter itself
  update(dt, x, y, z, dist, on) {
    const want = on ? smooth(4, 16, dist) * lerp(0.75, 0.30, U.uNight.value) : 0; this.i += (want - this.i) * damp(3, dt);
    this.mesh.visible = this.i > 0.01; this.mesh.position.set(x, y, z); this.mesh.scale.set(1 + dist * 0.012, 1, 1 + dist * 0.012); this.mat.uniforms.uI.value = this.i;
  }
}

// Glows and light beams, drawn after the water and depth-tested by hand
function fxMaterial(water, col, kind) {
  const wu = water.mat.uniforms;
  return new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide,
    uniforms: { uI: { value: 0 }, uC: { value: new T.Color(...col) }, tDepth: wu.tDepth, uNear: wu.uNear, uFar: wu.uFar },
    vertexShader: 'varying vec2 vU; varying vec4 vC; varying vec3 vN,vV; void main(){ vU=uv; vN=normalMatrix*normal; vec4 m=modelViewMatrix*vec4(position,1.); vV=m.xyz; vC=projectionMatrix*m; gl_Position=vC; }',
    fragmentShader: `varying vec2 vU; varying vec4 vC; varying vec3 vN,vV; uniform float uI,uNear,uFar; uniform vec3 uC; uniform sampler2D tDepth;
      void main(){ float z=texture2D(tDepth,vC.xy/vC.w*.5+.5).x; z=uNear*uFar/(uFar-z*(uFar-uNear)); float soft=clamp((z-vC.w)*.8+.6,0.,1.);
        ${kind === 'glow' ? 'float r=length(vU-.5)*2.; float a=pow(max(1.-r,0.),2.6);' : 'float a=pow(abs(dot(normalize(vN),normalize(vV))),2.)*pow(1.-vU.y,1.6);'} gl_FragColor=vec4(uC*a*uI*soft,1.); }`,
  });
}

// ─── Clams ───────────────────────────────────────────────────────────────────
function clamGeo() {
  const half = up => {
    const pos = [], col = [], idx = [], A = 22, Rr = 7;
    for (const inner of [0, 1]) { const base = pos.length / 3;
      for (let j = 0; j <= Rr; j++) for (let i = 0; i <= A; i++) {
        const t = j / Rr, a = lerp(-1.25, 1.25, i / A) , fan = Math.pow(Math.cos(a * 0.92), 0.35), r = 0.17 * t * (0.78 + 0.22 * fan), rib = Math.sin(i * 2.4) * 0.0035 * t;
        const x = Math.sin(a) * r * 1.05, z = Math.cos(a) * r, dome = 0.052 * Math.sqrt(Math.max(0, 1 - Math.pow(t * 2 - 0.9, 2) / 1.35)) * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) * Math.pow(Math.cos(a * 0.8), 0.6) + (1 - inner) * (0.004 + rib);
        pos.push(x, up * dome, z - 0.08);
        const ring = 0.5 + 0.5 * Math.sin(t * 34 + noise2(i * 0.3, 3) * 2); const c = inner ? [0.86, 0.80, 0.78].map((v, k) => v * lerp([0.75, 0.62, 0.8][k], 1, t)) : [lerp(0.42, 0.80, ring), lerp(0.27, 0.66, ring), lerp(0.18, 0.50, ring)]; col.push(...c);
      }
      for (let j = 0; j < Rr; j++) for (let i = 0; i < A; i++) { const p = base + j * (A + 1) + i, q = p + A + 1; if ((up > 0) !== !!inner) idx.push(p, q, p + 1, p + 1, q, q + 1); else idx.push(p, p + 1, q, p + 1, q + 1, q); } }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g.translate(0, 0, 0.08).rotateX(up > 0 ? -0.62 : 0.05).translate(0, 0, -0.08);
  };
  const pearl = new T.SphereGeometry(0.026, 16, 12).translate(0, 0.006, 0.02); pearl.deleteAttribute('uv'); const n = pearl.attributes.position.count, c = new Float32Array(n * 3).fill(0.95); pearl.setAttribute('color', new T.BufferAttribute(c, 3));
  return T.mergeGeometries([half(1), half(-1), pearl]);
}
const M = new T.Matrix4(), Q = new T.Quaternion(), P = new T.Vector3(), S = new T.Vector3(), E = new T.Euler();

export class Clams {
  constructor(scene) {
    const pl = W.places, items = [], add = (x, z, y = null, gold = false) => items.push({ x, z, y: (y ?? W.surfaceAt(x, z)) + 0.28, gold, got: false, i: items.length });
    const dry = (x, z, h) => h > 0.7 && h < 45 && W.normalUp(x, z) > 0.8, sea = (x, z, h) => h < -1.5 && h > -13;
    for (let i = 0; i < 5; i++) add(pl.home.x + 1.5 + i * 1.2, pl.home.z + 7 + i * 2.6);          // a trail into the cove
    W.randomSpots(61, 42, dry).forEach(p => add(p.x, p.z)); W.randomSpots(62, 58, sea).forEach(p => add(p.x, p.z));
    for (let i = 0; i < 6; i++) add(pl.pier.x + 0.12 * (4 + i * 3.6), pl.pier.z + 4 + i * 3.6);
    for (let i = 0; i < 9; i++) { const a = i * 2.4; add(pl.kelp.x + Math.cos(a) * i * 6, pl.kelp.z + Math.sin(a) * i * 6); }
    // Golden clams reward exploring
    [[pl.peak.x, pl.peak.z], [pl.sandbar.x, pl.sandbar.z], [pl.pond.x + 3, pl.pond.z - 3], [pl.kelp.x - 30, pl.kelp.z + 22], [pl.meadow.x, pl.meadow.z], [pl.lighthouse.x + 7, pl.lighthouse.z - 7], [pl.wreck.x + 12, pl.wreck.z + 9], [186, -20]].forEach(([x, z]) => add(x, z, null, true));
    this.items = items;
    this.mat = patch(new T.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.28, clearcoat: 0.6, side: T.DoubleSide }), { key: 'clam', vPars: 'varying float vGold;', v: { begin_vertex: 'vGold=instanceColor.r>1.5?1.:0.;' }, fPars: 'varying float vGold;', f: { emissivemap_fragment: 'totalEmissiveRadiance+=diffuseColor.rgb*mix(.10,.42,vGold);' } });
    this.mesh = new T.InstancedMesh(clamGeo(), this.mat, items.length); this.mesh.frustumCulled = false; this.mesh.castShadow = true;
    this.plain = new T.Color(1, 1, 1); this.gold = new T.Color(2.0, 1.05, 0.16); this.mesh.setColorAt(0, this.plain); scene.add(this.mesh);
  }
  update(t, p, cam, onGet) {
    let n = 0;
    this.items.forEach((c, i) => {
      if (!c.got && Math.hypot(p.x - c.x, p.z - c.z) < 0.85 && Math.abs(p.y + 0.2 - c.y) < 0.85) { c.got = true; onGet(c); }
      if (c.got || Math.hypot(c.x - cam.x, c.z - cam.z) > (c.gold ? 220 : 90)) return;
      const s = c.gold ? 1.9 : 1.35; M.compose(P.set(c.x, c.y + Math.sin(t * 1.8 + i) * 0.05, c.z), Q.setFromEuler(E.set(0.35, t * 0.9 + i, 0)), S.setScalar(s)); this.mesh.setColorAt(n, c.gold ? this.gold : this.plain); this.mesh.setMatrixAt(n++, M);
    });
    this.mesh.count = n; this.mesh.visible = n > 0; this.mesh.instanceColor.needsUpdate = this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ─── Particles ───────────────────────────────────────────────────────────────
// Small depth-writing sprites, so they sort correctly against the water pass.
export class Particles {
  constructor(scene, n = 700) {
    this.n = n; this.i = 0; this.d = Array.from({ length: n }, () => ({ life: 0 }));
    const g = this.g = new T.BufferGeometry(); this.pos = new Float32Array(n * 3); this.col = new Float32Array(n * 4); this.siz = new Float32Array(n * 2);
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3)); g.setAttribute('aC', new T.BufferAttribute(this.col, 4)); g.setAttribute('aS', new T.BufferAttribute(this.siz, 2));
    const m = new T.ShaderMaterial({ uniforms: { uSunCol: U.uSunCol, uHorizon: U.uHorizon, uH: { value: 500 }, uFogCol: U.uFogCol, uFogDen: U.uFogDen },
      vertexShader: 'attribute vec4 aC; attribute vec2 aS; varying vec4 vC; varying float vK,vZ; uniform float uH; void main(){ vC=aC; vK=aS.y; vec4 m=modelViewMatrix*vec4(position,1.); vZ=-m.z; gl_Position=projectionMatrix*m; gl_PointSize=aS.x*uH*projectionMatrix[1][1]/max(vZ,.05); }',
      fragmentShader: `varying vec4 vC; varying float vK,vZ; uniform vec3 uSunCol,uHorizon,uFogCol; uniform float uFogDen; void main(){ vec2 q=gl_PointCoord*2.-1.; float r=dot(q,q); 
        if(vK>1.5){ float st=max(0.,1.-abs(q.x)*9.)*(1.-abs(q.y))+max(0.,1.-abs(q.y)*9.)*(1.-abs(q.x))+smoothstep(.12,.0,r); if(st*vC.a<.25) discard; gl_FragColor=vec4(vC.rgb*2.2,1.); return; }
        if(r>1.||fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5)>vC.a) discard; vec3 l=uHorizon*.75+uSunCol*.22; vec3 c=vC.rgb*l; if(vK>.5){ if(r<.55&&length(q-vec2(-.35,-.4))>.24) discard; c*=1.3; }
        float f=1.-exp(-vZ*vZ*uFogDen*uFogDen); gl_FragColor=vec4(mix(c,uFogCol,f),1.); }` });
    this.m = new T.Points(g, m); this.m.frustumCulled = false; scene.add(this.m);
  }
  add(o) { this.i = (this.i + 1) % this.n; Object.assign(this.d[this.i], { vx: 0, vy: 0, vz: 0, g: 0, size: 0.03, kind: 0, r: 1, gr: 1, b: 1, a: 1, drag: 0, max: o.life }, o); }
  burst(n, x, y, z, sp, o) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.283, e = Math.random(), v = sp * (0.4 + Math.random() * 0.8); this.add({ x: x + Math.cos(a) * (o.spread ?? 0.1), y, z: z + Math.sin(a) * (o.spread ?? 0.1), vx: Math.cos(a) * v * (1 - e * 0.6), vy: v * (o.up ?? 1) * (0.4 + e), vz: Math.sin(a) * v * (1 - e * 0.6), ...o, life: o.life * (0.6 + Math.random() * 0.6), size: o.size * (0.6 + Math.random() * 0.8) }); } }
  splash(x, z, y, k) { this.burst(Math.round(26 * k), x, y, z, 2.6 * Math.sqrt(k), { g: 9.8, life: 0.8, size: 0.028, up: 1.4, spread: 0.18 }); }
  dust(x, y, z, n, c) { this.burst(n, x, y + 0.04, z, 0.8, { g: 1.2, life: 0.6, size: 0.05, a: 0.45, r: c[0], gr: c[1], b: c[2], drag: 3 }); }
  sparkle(x, y, z, n, gold) { this.burst(n, x, y, z, 1.6, { g: 1.5, life: 0.9, size: 0.13, kind: 2, r: 1.6, gr: gold ? 1.0 : 1.4, b: gold ? 0.25 : 0.9, drag: 1.5 }); }
  bubble(x, y, z) { this.add({ x: x + (Math.random() - 0.5) * 0.1, y, z: z + (Math.random() - 0.5) * 0.1, vy: 0.7 + Math.random() * 0.5, life: 3.2, size: 0.018 + Math.random() * 0.03, kind: 1, r: 1.5, gr: 1.7, b: 1.7, bubble: 1 }); }
  update(dt, H) {
    this.m.material.uniforms.uH.value = H * 0.5;
    this.d.forEach((p, i) => {
      if (p.life > 0) { p.life -= dt; p.vy -= p.g * dt; const k = Math.exp(-p.drag * dt); p.vx *= k; p.vz *= k; p.vy *= k; if (p.bubble) { p.vx = Math.sin(p.life * 9 + i) * 0.15; if (p.y > -0.05) p.life = 0; } p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; }
      const on = p.life > 0; this.pos.set(on ? [p.x, p.y, p.z] : [0, -999, 0], i * 3); if (on) { this.col.set([p.r, p.gr, p.b, p.a * Math.min(1, p.life / p.max * 2)], i * 4); this.siz.set([p.size, p.kind], i * 2); }
    });
    for (const k in this.g.attributes) this.g.attributes[k].needsUpdate = true;
  }
}
