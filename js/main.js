// Go Otter Go! — game loop, player, family, camera and interface.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { U, waveAt } from './shared.js?v=11';
import * as W from './world.js?v=11';
import { clamp, lerp, damp, smooth, angDiff } from './noise.js?v=11';
import { bakeTextures, paintFoliage } from './textures.js?v=11';
import { Sky } from './sky.js?v=11';
import { Terrain, dataTextures } from './terrain.js?v=11';
import { Water } from './water.js?v=11';
import { Pipeline, QUALITY } from './render.js?v=11';
import { Flora } from './flora.js?v=11';
import { Beacon, Props, Clams, Particles } from './props.js?v=11';
import { Wildlife } from './animals.js?v=11';
import { Otter, COATS } from './otter.js?v=11';
import { Shack, wearHat } from './shack.js?v=11';
import { Adventures } from './adventures.js?v=11';
import { Moods, heroMood, iconSvg } from './moods.js?v=11';
import { Input } from './input.js?v=11';
import * as Snd from './audio.js?v=11';

const $ = id => document.getElementById(id);
const show = (id, on = true) => $(id).classList.toggle('hidden', !on);
const screen = id => { for (const s of document.querySelectorAll('#screens section')) s.classList.toggle('hidden', s.id !== id); };
const SIZE_P = 0.82, AIR = 38;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } } };
const opts = Object.assign({ quality: null, music: 0.7, sfx: 0.8, sens: 1 }, store.get('otter2Options', {}));

const maxHearts = () => 5 + (save?.extra ?? 0);
let shack, adv, moods; const guests = [];   // guests: lost pups that Grandpa sends you to fetch
let renderer, scene, camera, sky, terrain, water, flora, props, clams, wild, parts, pipe, input, hero;
let state = 'loading', save = null, time = 0, shake = 0, hurt = 0, fade = 1, fadeTo = 0, afterFade = null;
const cam = { yaw: Math.PI, pitch: 0.24, dist: 3.9, pos: new T.Vector3(), look: new T.Vector3(), under: false };

// ─── Family ──────────────────────────────────────────────────────────────────
const FAMILY = [
  { id: 'mum', name: 'Mum', coat: 0, size: 1.02, col: '#7d5638', say: n => `${n}! I followed the river inland, hoping you'd do the same. Stay close to me now.` },
  { id: 'dad', name: 'Dad', coat: 3, size: 1.1, col: '#4b3122', say: n => `There you are, ${n}. I wrapped myself in kelp so I wouldn't drift away. Sharks never come in here, you know.` },
  { id: 'willow', name: 'Willow', coat: 2, size: 0.8, col: '#a87a3f', say: n => `${n}! I climbed up to the lighthouse so I could spot you. It took you ages!` },
  { id: 'finn', name: 'Finn', coat: 0, size: 0.72, col: '#6a4a33', say: n => `Captain ${n}, permission to come ashore? This is the best shipwreck ever.` },
  { id: 'grandpa', name: 'Grandpa', coat: 1, size: 1.0, col: '#77746f', say: n => `Well, ${n}, I've been counting seabirds up here since the storm. Shall we go home?` },
];
let homeLight;
function buildFamily() {
  const p = W.places;
  homeLight = new Beacon(water, [0.30, 1, 0.45], 90);
  const spots = { mum: [p.pond.x, p.pond.z, 'float'], dad: [p.kelp.x + 6, p.kelp.z - 4, 'float'], willow: [props.sisterSpot.x, props.sisterSpot.z, 'sit'], finn: [props.brotherSpot.x, props.brotherSpot.z, 'sit'], grandpa: [p.stacks.x, p.stacks.z, 'sit'] };
  FAMILY.forEach((f, i) => {
    f.o = new Otter(scene, { coat: COATS[f.coat], size: f.size, headScale: f.size < 0.85 ? 1.12 : 1 });
    [f.x, f.z, f.pose] = spots[f.id]; f.lost = { x: f.x, z: f.z }; f.yaw = i; f.status = 'lost'; f.speed = 0; f.y = W.surfaceAt(f.x, f.z); f.beacon = new Beacon(water);
    const a = -0.35 + i * 0.5; f.nest = { x: props.den.x + Math.sin(a) * 3.1, z: props.den.z + Math.cos(a) * 3.1, yaw: a + 0.2 };
  });
}

// ─── Player ──────────────────────────────────────────────────────────────────
const P = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, hearts: 5, air: AIR, inv: 0, turbo: 0, ground: true, swim: false, dive: false, idle: 0, floatOn: false, coyote: 0, turn: 0, combo: 0, comboT: 0, stepT: 0, kelp: false, kelpT: 0, wetT: 0, eat: 0, gest: null, gestT: 0, lying: false, held: 0, shaken: 0 };
let trail = [];
const waterAt = (x, z) => waveAt(x, z, time, -W.heightAt(x, z));

function place(x, z, yaw) {
  Object.assign(P, { x, z, y: W.surfaceAt(x, z), vx: 0, vy: 0, vz: 0, yaw, ground: true, swim: false, dive: false, idle: 0, floatOn: false, air: AIR, kx: 0, kz: 0 });
  cam.yaw = yaw + Math.PI; cam.pitch = 0.22; cam.snap = true; trail = [];
  for (let i = 0; i < 60; i++) trail.push({ x: x - Math.sin(yaw) * i * 0.2, z: z - Math.cos(yaw) * i * 0.2, y: null, yaw, wet: 0, dive: 0 });
}
const goHome = () => { const h = W.places.home; place(h.x + 1, h.z + 1, 0.12); };

function tryMove(dx, dz) {
  const step = (mx, mz) => {
    const nx = P.x + mx, nz = P.z + mz, d = Math.hypot(mx, mz); if (d < 1e-6) return true;
    const g = W.surfaceAt(nx, nz, P.y), up = g - P.y;
    if (up > (P.swim ? 0.30 : 0.24) + d * 0.4 || (P.ground && !P.swim && up > d * 1.75 && up > 0.03 + d && g - W.surfaceAt(P.x, P.z, P.y) > d * 1.75 && up > 0.12)) return false;
    P.x = nx; P.z = nz; return true;
  };
  if (step(dx, dz)) return true;
  const a = step(dx, 0), b = step(0, dz); if (!a) P.vx *= 0.3; if (!b) P.vz *= 0.3; return a || b;
}

function updatePlayer(dt) {
  if ((P.held -= dt) > 0) { P.speed = 2; P.stepT = 1; return; }   // in a shark's jaws
  const m = input.move(), run = input.held('run'), jumpHeld = input.held('jump'), jump = input.take('jump'), wantDive = input.held('dive');
  const sy = Math.sin(cam.yaw), cy = Math.cos(cam.yaw);
  let wx = -sy * m.y + cy * m.x, wz = -cy * m.y - sy * m.x;
  const boost = P.turbo > 0 ? 1.45 : 1, prevYaw = P.yaw;
  P.inv -= dt; P.turbo -= dt; P.comboT -= dt; P.eat -= dt;

  let wl = waterAt(P.x, P.z), g = W.surfaceAt(P.x, P.z, P.y);
  const was = P.swim;
  P.swim = P.swim ? wl - g > 0.24 && P.y < wl + 0.05 : wl - g > 0.32 && P.y < wl - 0.24;
  if (P.swim && !was) {
    const k = clamp(-P.vy / 6, 0.12, 1.3); if (P.vy < -1.2) { parts.splash(P.x, P.z, wl, k * 1.3); Snd.fx.splash(k); } P.ground = false; P.vy *= 0.45;
  }
  if (P.swim) {
    P.dive = P.y < wl - 0.62; const top = (run ? 6.7 : 4.3) * boost, k = damp(m.l ? 3.4 : 1.6, dt);
    // Under water, look where you want to go
    let vyT = P.dive ? 0.55 : 0; if (P.dive && m.l) vyT = -Math.sin(cam.pitch - 0.16) * top * m.y; const flat = P.dive ? Math.max(0.35, Math.cos(cam.pitch - 0.16)) : 1;
    if (wantDive) vyT = -3.4; if (jumpHeld) vyT = 3.9;
    P.vx += (wx * top * flat - P.vx) * k; P.vz += (wz * top * flat - P.vz) * k;
    if (P.dive || wantDive) P.vy += (vyT - P.vy) * damp(4, dt);
    else { const rest = wl - 0.21 * SIZE_P - 0.055; P.vy += ((rest - P.y) * 46 - P.vy * 7.5) * dt; if (jump) { P.vy = run ? 6.4 : 4.9; P.swim = false; P.y = wl - 0.1; P.leap = 1; parts.splash(P.x, P.z, wl, 0.7); Snd.fx.splash(0.45); Snd.fx.jump(); } }
    if (P.dive && P.y + P.vy * dt > wl - 0.62 && P.vy > 2.4 && run) { P.vy = 6.6; P.y = wl - 0.05; P.swim = false; parts.splash(P.x, P.z, wl, 1.2); Snd.fx.splash(0.7); }
    P.ground = false;
  } else {
    P.dive = false; const wade = wl > g + 0.08 && P.ground ? 0.72 : 1, top = (run ? 7.4 : 4.3) * boost * wade, k = damp(P.ground ? (m.l ? 9 : 11) : 1.8, dt);
    P.vx += (wx * top - P.vx) * k; P.vz += (wz * top - P.vz) * k;
    P.coyote = P.ground ? 0.12 : P.coyote - dt; if (jump) P.jbuf = 0.13; P.jbuf = (P.jbuf ?? 0) - dt;
    if (P.jbuf > 0 && P.coyote > 0) { P.vy = 6.5; P.ground = false; P.coyote = 0; P.jbuf = 0; Snd.fx.jump(); parts.dust(P.x, P.y, P.z, 7, [0.8, 0.72, 0.58]); }
    P.vy -= (P.vy > 0 && jumpHeld ? 14 : 21) * dt;
  }
  // Knock-back, and a current that keeps you inside the archipelago
  P.kx = (P.kx ?? 0) * Math.exp(-3 * dt); P.kz = (P.kz ?? 0) * Math.exp(-3 * dt);
  const far = Math.max(Math.abs(P.x), Math.abs(P.z)) - 455; if (far > 0) { const l = Math.hypot(P.x, P.z); P.kx -= P.x / l * far * 0.9 * dt; P.kz -= P.z / l * far * 0.9 * dt; if (far > 6) alertMsg('The open ocean goes on forever. Better turn back.'); }
  const n = Math.max(1, Math.ceil(Math.hypot(P.vx + P.kx, P.vz + P.kz) * dt / 0.12)); for (let i = 0; i < n; i++) tryMove((P.vx + P.kx) * dt / n, (P.vz + P.kz) * dt / n);
  W.pushOut(P, 0.17);
  P.y += P.vy * dt; g = W.surfaceAt(P.x, P.z, P.y); wl = waterAt(P.x, P.z);
  if (P.swim) { if (P.y < g + 0.02) { P.y = g + 0.02; P.vy = Math.max(0, P.vy); } }
  else if (P.y <= g || (P.ground && P.vy <= 0 && P.y - g < 0.34)) {
    if (!P.ground && P.vy < -4) { parts.dust(P.x, g, P.z, 10, [0.8, 0.72, 0.58]); Snd.fx.step(3); }
    P.y = g; P.vy = 0; P.ground = true;
  } else P.ground = false;

  // Facing
  const hs = Math.hypot(P.vx, P.vz); if (m.l) { const want = Math.atan2(wx, wz); P.yaw += angDiff(want, P.yaw) * damp(P.swim ? 5 : 9, dt); }
  P.turn = clamp(angDiff(P.yaw, prevYaw) / Math.max(dt, 1e-3) * 0.28, -1, 1); P.speed = hs;
  P.idle = m.l || jump || wantDive || P.dive ? 0 : P.idle + dt; P.floatOn = P.swim && P.idle > 2.6; P.sit = P.ground && P.idle > 7;

  // Breath
  if (P.dive) { P.air -= dt; if (Math.random() < dt * (2 + hs)) parts.bubble(P.x + Math.sin(P.yaw) * 0.4, P.y + 0.28, P.z + Math.cos(P.yaw) * 0.4); if (P.air < 9 && P.air + dt >= 9) alertMsg('Running out of breath. Swim up!', true); if (P.air < 0) { P.air = 4; damage('air', P.x, P.z); } } else P.air = Math.min(AIR, P.air + dt * 22);

  // Footsteps, paddling, wake
  P.stepT -= dt * hs; if (P.stepT < 0 && hs > 0.6) { P.stepT = P.swim ? 4.2 : hero.strideLen; if (P.swim) { if (!P.dive) Snd.fx.paddle(); } else if (P.ground) { Snd.fx.step(run ? 1.3 : 0.8); if (wl > g + 0.03) { parts.splash(P.x, P.z, wl, 0.25); } else if (run) parts.dust(P.x - Math.sin(P.yaw) * 0.3, P.y, P.z - Math.cos(P.yaw) * 0.3, 2, W.heightAt(P.x, P.z) < 2.4 ? [0.85, 0.76, 0.6] : [0.4, 0.36, 0.24]); } }
  water.mat.uniforms.uWake.value += ((P.swim && !P.dive ? 0.25 + clamp(hs / 6, 0, 0.75) : 0) - water.mat.uniforms.uWake.value) * damp(4, dt);
  P.kelpT -= dt; if (P.kelpT < 0) { P.kelpT = 0.3; P.kelp = P.swim && flora.kelp.some(k => Math.abs(k.x - P.x) < 5 && Math.abs(k.z - P.z) < 5); }
  P.wetT = P.swim ? 1 : 0;

  // Leave a trail for the family to follow
  const last = trail[0]; if (Math.hypot(P.x - last.x, P.z - last.z, (P.y - (last.y ?? P.y))) > 0.2) { trail.unshift({ x: P.x, y: P.y, z: P.z, yaw: P.yaw, wet: P.swim ? 1 : 0, dive: P.dive ? 1 : 0, air: !P.ground && !P.swim }); if (trail.length > 90) trail.pop(); }
}

const slope = (x, y, z, yaw, s) => {
  const sn = Math.sin(yaw), cs = Math.cos(yaw), a = 0.30 * s, b = 0.12 * s, H = (dx, dz) => { const h = W.surfaceAt(x + dx, z + dz, y); return clamp(h - y, -0.35, 0.35); };
  return [-Math.atan2(H(sn * a, cs * a) - H(-sn * a, -cs * a), 2 * a), Math.atan2(H(cs * b, -sn * b) - H(-cs * b, sn * b), 2 * b)];
};

function poseHero(dt) {
  let pitch, roll = 0; const hs = P.speed || 0;
  if (P.swim) { pitch = P.dive ? clamp(-Math.atan2(P.vy, hs + 0.4), -1.15, 1.15) : -0.10 + clamp(-P.vy * 0.05, -0.2, 0.2); roll = -P.turn * 0.4; }
  else if (P.ground) [pitch, roll] = slope(P.x, P.y, P.z, P.yaw, SIZE_P); else pitch = clamp(-Math.atan2(P.vy, hs + 2.5), -0.8, 0.9);
  if (P.held > 0) { pitch = 0.15; roll = P.shaken * 0.7; }   // dangling from somebody's jaws
  // Glance at the nearest thing of interest
  let look = [0, 0], best = 7; for (const f of FAMILY) if (f.status !== 'home') { const d = Math.hypot(f.x - P.x, f.z - P.z); if (d < best && f.status === 'lost') { best = d; look = [clamp(angDiff(Math.atan2(f.x - P.x, f.z - P.z), P.yaw), -1.1, 1.1), 0]; } }
  P.gestT -= dt; if (P.idle < 0.05) P.gestT = 0; const [gest0, face0, nap] = heroMood(P, { won: state === 'won', threat: scare, hearts: P.hearts, night: U.uNight.value, act: P.gestT > 0 ? P.gest : null }); P.lying = !!nap && P.ground;
  hero.root.position.set(P.x, P.y, P.z); hero.root.rotation.y = P.yaw;
  hero.animate(dt, { speed: hs, swim: P.swim, dive: P.dive, float: P.floatOn, air: !P.ground && !P.swim, vy: P.vy, sit: P.sit || (P.gestT > 0 && P.ground && !P.lying), lie: P.lying, dance: state === 'won', pitch, roll, turn: P.turn, look, wet: P.wetT, eat: P.eat > 0, gest: gest0, face: face0 });
  hero.root.visible = !(P.inv > 0 && P.inv < 2.2 && Math.sin(P.inv * 28) > 0.45);
  hero.lod(camera.position.distanceTo(hero.root.position), pipe.q.fur);
  U.uPlayer.value.set(P.x, P.y, P.z);
}

function updateFamily(dt) {
  const crew = [...FAMILY, ...guests], line = crew.filter(f => f.status === 'with');
  for (const f of crew) {
    const o = f.o; let s = { speed: 0 }; if (f.status === 'gone') { o.root.visible = false; if (f.m) f.m.bubble.visible = false; f.beacon.update(dt, f.x, f.y, f.z, 99, false); continue; } f.beacon.update(dt, f.x, f.y, f.z, Math.hypot(P.x - f.x, P.z - f.z), f.status === 'lost' && state === 'play'); const wl = waterAt(f.x, f.z);
    if (f.status === 'lost') {
      const d = Math.hypot(P.x - f.x, P.z - f.z); if (d < 14) f.yaw += angDiff(Math.atan2(P.x - f.x, P.z - f.z), f.yaw) * damp(2, dt);
      if (f.pose === 'float') { f.y = wl - 0.21 * f.size - 0.04; s = { speed: 0, swim: 1, float: 1, wet: 1 }; } else { f.y = W.surfaceAt(f.x, f.z); s = { speed: 0, sit: 1 }; }
      if (d > 3 && d < 60 && Math.random() < dt * 5) parts.add({ x: f.x + (Math.random() - 0.5) * 0.7, y: f.y + 0.7, z: f.z + (Math.random() - 0.5) * 0.7, vy: 1.3 + Math.random() * 0.5, life: 3, size: clamp(d * 0.011, 0.12, 0.75), kind: 2, r: 1.6, gr: 1.0, b: 0.25 });
      if (state === 'play' && d < 32 && !f.near) { f.near = true; alertMsg(`${f.name} is close by! Look for the golden light.`); } else if (d > 60) f.near = false;
      if (d < 30 && Math.random() < dt * 0.22) Snd.fx.squeak(1.2 - f.size * 0.3);
      if (state === 'play' && d < 2.7 && Math.abs(P.y - f.y) < 2.4) { if (f.guest) { f.status = 'with'; adv.found(f); familyHud(); } else foundFamily(f); }
    } else if (f.status === 'hide') {
      const d = Math.hypot(P.x - f.x, P.z - f.z); f.y = W.surfaceAt(f.x, f.z); if (d < 8) f.yaw += angDiff(Math.atan2(P.x - f.x, P.z - f.z), f.yaw) * damp(2, dt); s = { speed: 0, sit: d < 8 };
      if (state === 'play' && d < 2.7 && Math.abs(P.y - f.y) < 2.4) { f.status = 'with'; adv.found(f); }
    } else if (f.status === 'with') {
      const i = line.indexOf(f), want = 1.3 + i * 1.25; let k = Math.min(trail.length - 1, Math.round(want / 0.2)), q = trail[k];
      const side = (i % 2 ? 1 : -1) * 0.75, qx = q.x + Math.cos(q.yaw) * side, qz = q.z - Math.sin(q.yaw) * side, ok = Math.abs(W.surfaceAt(qx, qz, q.y ?? 1e9) - W.surfaceAt(q.x, q.z, q.y ?? 1e9)) < 0.5, px = f.x, pz = f.z, dx = (ok ? qx : q.x) - f.x, dz = (ok ? qz : q.z) - f.z, d = Math.hypot(dx, dz);
      if (d > 26) { f.x = q.x; f.z = q.z; f.y = q.y ?? W.surfaceAt(q.x, q.z); }
      else { const sp = Math.min(d, clamp(d * 4.5, 0, 11) * dt); if (d > 0.04) { f.x += dx / d * sp; f.z += dz / d * sp; } }
      const g = W.surfaceAt(f.x, f.z, (q.y ?? f.y) + 0.3), w2 = waterAt(f.x, f.z), wet = w2 - g > 0.32, rest = w2 - 0.21 * f.size - 0.05, dive = wet && q.dive && P.dive;
      const ty = wet ? Math.max(g, dive ? Math.min(q.y, rest) : rest) : Math.max(g, q.air && q.y ? Math.min(q.y, g + 1.4) : g); f.y = Math.abs(ty - f.y) > 3 ? ty : f.y + (ty - f.y) * damp(wet ? 6 : 16, dt); if (f.y < g) f.y = g;
      const v = Math.hypot(f.x - px, f.z - pz) / Math.max(dt, 1e-3); f.speed += (v - f.speed) * damp(8, dt);
      if (f.speed > 0.25) f.yaw += angDiff(Math.atan2(f.x - px, f.z - pz), f.yaw) * damp(8, dt); else if (d < 0.4) f.yaw += angDiff(Math.atan2(P.x - f.x, P.z - f.z), f.yaw) * damp(1.5, dt);
      f.rest = f.speed < 0.25 ? (f.rest ?? 0) + dt : 0; const sl = wet ? [dive ? clamp((f.y - (q.y ?? f.y)), -0.5, 0.5) : -0.1, 0] : slope(f.x, f.y, f.z, f.yaw, f.size);
      s = { speed: f.speed, swim: wet, dive, float: wet && !dive && f.rest > 3 + i * 0.7, sit: !wet && f.rest > 4 + i, wet, pitch: sl[0], roll: sl[1] };
      // Home at last
      if (state === 'play' && Math.hypot(P.x - props.den.x, P.z - props.den.z) < 11 && !P.swim) { f.status = 'nesting'; f.walk = 0; familyHud(); writeSave(); if (f.guest) { alertMsg(`${f.name} is safe at home!`); adv.home(); } else if (save.won) { /* only back from a game */ } else if (FAMILY.every(a => a.status === 'nesting' || a.status === 'home')) win(); else { const left = FAMILY.filter(a => a.status === 'lost').length; if (left) alertMsg(`${f.name} is safe at home. ${left} still to find.`); } }
    } else {
      const roam = f.status === 'home' && state === 'play' && !f.guest ? moods.rove(dt, f) : null, n = roam ?? (f.status === 'home' && state === 'play' && !f.guest ? { x: f.x, z: f.z, yaw: f.yaw } : f.nest), dx = n.x - f.x, dz = n.z - f.z, d = Math.hypot(dx, dz);
      if (f.status === 'nesting') { const sp = Math.min(d, 3.4 * dt); f.x += dx / (d || 1) * sp; f.z += dz / (d || 1) * sp; f.speed = 3.4; f.yaw += angDiff(Math.atan2(dx, dz), f.yaw) * damp(8, dt); if (d < 0.1) f.status = 'home'; }
      else if (roam && d > 0.12) { const v = moods.pace(f) * clamp(d * 1.4, 0.35, 1), sp = Math.min(d, v * dt); f.x += dx / d * sp; f.z += dz / d * sp; f.speed += (v - f.speed) * damp(8, dt); f.yaw += angDiff(Math.atan2(dx, dz), f.yaw) * damp(7, dt); }
      else { f.speed = 0; const near = !f.m?.sleeping && Math.hypot(P.x - f.x, P.z - f.z) < 5; f.yaw += angDiff(state === 'won' || near ? Math.atan2(P.x - f.x, P.z - f.z) : n.yaw, f.yaw) * damp(3, dt); }
      f.y = W.surfaceAt(f.x, f.z); const sl = f.speed ? slope(f.x, f.y, f.z, f.yaw, f.size) : [0, 0]; s = { speed: f.speed, sit: f.status === 'home' && state !== 'won' && f.speed < 0.2, dance: state === 'won', pitch: sl[0], roll: sl[1] };
    }
    moods.pose(dt, f, s); const hop = f.m.hop;
    const dc = Math.hypot(f.x - camera.position.x, f.z - camera.position.z); o.root.position.set(f.x, f.y + hop, f.z); o.root.rotation.y = f.yaw; o.lod(dc, Math.round(pipe.q.fur * 0.85)); if (state === 'play' && camera.position.distanceTo(o.root.position) < 1.25 * f.size) o.root.visible = false; if (dc < 130) o.animate(dt, s);
  }
}
function foundFamily(f) {
  f.status = 'with'; Snd.fx.found(); parts.sparkle(f.x, f.y + 0.6, f.z, 26, true); speak(f.name, f.say(save.name)); familyHud(); P.hearts = maxHearts(); heartsHud(); writeSave();
  alertMsg(FAMILY.every(a => a.status !== 'lost') ? 'That\'s everyone! Follow the green light home to the cove.' : `You found ${f.name}! Follow the green light to take ${f.name} home.`);
}
function win() {
  clearMessages(); state = 'won'; save.won = true; writeSave(); Snd.fx.found(); setTimeout(Snd.fx.gold, 900); input.enable(false);
  const t = Math.round(save.played); $('won-text').textContent = `${save.name} brought Mum, Dad, Willow, Finn and Grandpa back to the holt in ${Math.floor(t / 60)} min ${t % 60} s, with ${save.clams.length} of ${clams.items.length} clams. Now they all want to play! Talk to each of them for races, treasure hunts and more.`;
  setTimeout(() => screen('won'), 5200);
}

// ─── Damage, pickups, messages ───────────────────────────────────────────────
const HURT = { shark: 'Chomp! A shark bit you. Get to shallow water or kelp!', eagle: 'An eagle swooped! Dive, or run under the trees.', crab: 'Pinched! Jump on crabs from above.', air: 'Out of breath! Swim up for air.', bear: 'Chomp! The bear bit you. Give bears plenty of room.', wolf: 'Chomp! A wolf bit you. Wolves stop at the water, and you can outrun them.' };
const WARN = { shark: 'Shark! Swim for shallow water or kelp.', eagle: 'Eagle overhead! Dive or find cover.', bear: 'A bear! Back away before it charges.', wolf: 'Wolves! Sprint away, or get to the water.' };
let calmT = 0, mendT = 0;
function damage(kind, sx, sz) {
  if (P.inv > 0 || state !== 'play') return false;
  if (kind === 'air' && useUp('air')) { P.air = AIR; Snd.fx.bubble(); Snd.fx.gulp(); alertMsg('Your bubble jar gave you a fresh breath!'); return false; }
  if (kind !== 'air' && useUp('shell')) { P.inv = 2.6; calmT = 8; Snd.fx.bonk(); shake = 0.3; parts.sparkle(P.x, P.y + 0.4, P.z, 24); alertMsg('Bonk! Your turtle shell stopped the bite.'); return false; }
  P.hearts = Math.max(0, P.hearts - (kind === 'shark' || kind === 'bear' ? 2 : 1)); P.inv = 2.6; mendT = 0; if (kind !== 'air' && kind !== 'crab') calmT = 6; hurt = 1; shake = 0.5; Snd.fx.hit(); heartsHud(); alertMsg(HURT[kind], true);
  const dx = P.x - sx, dz = P.z - sz, l = Math.hypot(dx, dz) || 1, k = { shark: 0, eagle: 6, crab: 4.5, air: 0, bear: 0, wolf: 0 }[kind]; P.kx = dx / l * k; P.kz = dz / l * k; if (P.ground && k) { P.vy = 3.4; P.ground = false; }
  if (P.hearts <= 0 && useUp('pie')) { P.hearts = maxHearts(); heartsHud(); Snd.fx.heart(); alertMsg('Your fish pie filled up all your hearts!'); }
  if (P.hearts <= 0) { state = 'fainted'; adv.fainted(); fadeOut(() => { P.hearts = maxHearts(); heartsHud(); goHome(); for (const f of [...FAMILY, ...guests]) if (f.status === 'with') { f.x = P.x; f.z = P.z; } state = 'play'; speak(save.name, 'Phew. The tide carried me back home. Let\'s try again.'); }); }
  return true;
}
const hooks = {
  hit: damage,
  warn: k => { if (state !== 'play') return; Snd.fx[k](); alertMsg(WARN[k], true); },
  hold: (x, y, z, yaw, shaken, dt, land) => {
    if ((state !== 'play' && state !== 'fainted') || Math.hypot(x - P.x, z - P.z) > 4) return false;
    if (P.held <= 0) { Snd.fx.chomp(); if (land) parts.dust(x, y, z, 14, [0.42, 0.36, 0.26]); else parts.splash(x, z, 0, 2); P.floatOn = P.sit = P.ground = false; } const k = damp(20, dt); P.x += (x - P.x) * k; P.y += (y - P.y) * k; P.z += (z - P.z) * k; P.yaw += angDiff(yaw + Math.PI / 2, P.yaw) * k;
    P.vx = P.vy = P.vz = P.kx = P.kz = 0; P.held = 0.12; P.shaken = shaken;
    // Swing round to see it
    const turn = angDiff(yaw + (angDiff(cam.yaw, yaw) >= 0 ? 1.05 : -1.05), cam.yaw); cam.yaw += turn * damp(10, dt); cam.pitch += (0.16 - cam.pitch) * damp(6, dt); P.inv = Math.max(P.inv, 2.3); shake = Math.max(shake, 0.28);
    if (land) { if (Math.random() < dt * 3) Snd.fx.snarl(); } else if (Math.random() < dt * 14) { parts.splash(x, z, 0, 0.9); for (let i = 0; i < 4; i++) parts.bubble(x, y, z); if (Math.random() < 0.4) Snd.fx.splash(0.35); } return true;
  },
  release: (yaw, land) => { if (P.held > 0) { P.held = 0; P.kx = Math.cos(yaw) * 7; P.kz = -Math.sin(yaw) * 7; if (land) { P.vy = 2.6; Snd.fx.hit(); } } },
  wake: (x, z) => { if (Math.hypot(x - P.x, z - P.z) < 75) parts.splash(x, z, 0.02, 0.35); },
  sound: k => { if (state === 'play') Snd.fx[k](); },
  meet: () => { if (state === 'play') alertMsg('Orcas! This family eats fish, so you can swim with them. Sharks stay away from them.'); },
  splash: (x, z, y, k) => { const d = Math.hypot(x - P.x, z - P.z); if (d > 130) return; for (let i = 0; i < 3; i++) parts.splash(x + (Math.random() - 0.5) * 2 * k, z + (Math.random() - 0.5) * 2 * k, y, k); if (d < 70 && state === 'play') Snd.fx.splash(clamp(1.6 - d / 45, 0.1, 1.2)); },
  spout: (x, y, z, s) => { if (Math.hypot(x - P.x, z - P.z) < 130) for (let i = 0; i < 26; i++) parts.add({ x, y, z, vx: (Math.random() - 0.5) * 0.9 * s, vy: (2.5 + Math.random() * 3) * s, vz: (Math.random() - 0.5) * 0.9 * s, g: 3.5, life: 1.3, size: 0.09 * s, a: 0.4, drag: 1.2 }); },
  stomp: c => { P.vy = 6.2; P.ground = false; P.inv = Math.max(P.inv, 0.5); Snd.fx.bonk(); parts.sparkle(c.x, c.y + 0.3, c.z, 10); heal(1); alertMsg('Bonk! The crab dropped a snack.'); },
};
function heal(n) { if (P.hearts < maxHearts()) { P.hearts = Math.min(maxHearts(), P.hearts + n); heartsHud(); Snd.fx.heart(); } }
function gotClam(c) {
  save.clams.push(c.i); P.combo = P.comboT > 0 ? P.combo + 1 : 0; P.comboT = 4; P.eat = 4; parts.sparkle(c.x, c.y, c.z, c.gold ? 24 : 9, c.gold);
  if (c.gold) { Snd.fx.gold(); P.turbo = Math.max(P.turbo, 14); heal(9); alertMsg('Golden clam! It\'s worth 5, and gives you super speed.'); } else { Snd.fx.clam(P.combo); if (save.clams.length % 10 === 0) heal(1); }
  if (!save.shopHint && purse() >= 8) { save.shopHint = true; alertMsg('You have enough clams to buy something! Visit the Clam Shack on the beach.'); }
  clamHud(); writeSave();
}
// Messages wait their turn and stay up long enough for a child to read them (about one word
// every three quarters of a second). Warnings jump the queue; whatever they cut off comes back.
const readTime = t => 3 + t.split(/\s+/).length * 0.75;
let alertT = 0, speechT = 0, alertNow = null; const alertQ = [], speechQ = [];
function showAlert(a) { alertNow = a; const e = $('alert'); e.textContent = a.t; e.className = a.danger ? 'show danger' : 'show'; alertT = a.left; }
function alertMsg(t, danger = false) {
  if (alertNow?.t === t) { alertT = Math.max(alertT, 3); return; } if (alertQ.some(a => a.t === t)) return;
  const a = { t, danger, left: readTime(t) };
  if (!alertNow) showAlert(a);
  else if (danger) { if (!alertNow.danger && alertT > 1.5) alertQ.unshift({ ...alertNow, left: Math.max(alertT, 4) }); showAlert(a); }
  else alertQ.push(a);
}
function speak(n, t) { speechQ.push([n, t]); if (speechT <= 0) nextSpeech(); }
function nextSpeech() {
  const s = speechQ.shift(); speechT = 0; show('speech', !!s); if (!s) return;
  $('speech').querySelector('b').textContent = s[0]; $('speech').querySelector('p').textContent = s[1]; speechT = readTime(s[1]) + 2; Snd.fx.squeak();
}
function clearMessages() { alertQ.length = speechQ.length = 0; alertT = speechT = 0; alertNow = null; $('alert').classList.remove('show'); show('speech', false); }
function updateMessages(dt) {
  if (alertNow && (alertT -= dt) <= 0) { alertNow = null; if (alertQ.length) showAlert(alertQ.shift()); else $('alert').classList.remove('show'); }
  if (speechT > 0 && (speechT -= dt) <= 0) nextSpeech();
}

// ─── The Clam Shack, and the bag of things you bought ─────────────────────────
// Ordinary clams are worth one, golden ones five, and games pay extra
const purse = () => save.clams.reduce((n, i) => n + (clams.items[i]?.gold ? 5 : 1), 0) + (save.earned ?? 0) - (save.spent ?? 0);
const GOODS = [
  { id: 'zoom', name: 'Zoom smoothie', price: 8, use: 1, text: 'Super speed for 25 seconds.', art: '<path fill="#ffa03c" d="M6 8h12l-2 13H8z"/><path fill="#fff" d="M5 6h14v3H5z"/><path stroke="#e8624a" stroke-width="2" d="m12 6 4-5"/>' },
  { id: 'stink', name: 'Stinky seaweed', price: 8, use: 1, text: 'Yuck! Animals leave you alone for one minute.', art: '<path fill="none" stroke="#7fc24f" stroke-width="3.4" stroke-linecap="round" d="M7 21c-4-6 3-8 0-14M12 21c-4-7 4-9 0-18M17 21c-4-6 3-8 0-14"/>' },
  { id: 'find', name: 'Clam finder', price: 6, use: 1, text: 'Shows clams on your map for two minutes.', art: '<circle cx="12" cy="12" r="9.500" fill="#f6f1e4" stroke="#c79a5a" stroke-width="2.500"/><path fill="#e8624a" d="m12 4 3 8H9z"/><path fill="#2b8a94" d="m12 20 3-8H9z"/>' },
  { id: 'pie', name: 'Fish pie', price: 10, use: 1, text: 'Fills all your hearts. If they run out, it works by itself.', art: '<path fill="#d9a055" d="M2 12a10 8 0 0 1 20 0z"/><path fill="#9c6a35" d="M2 12h20l-3 7H5z"/><path stroke="#7a4d20" stroke-width="1.500" d="M8 7v3m4-4v3m4-2v3"/>' },
  { id: 'shell', name: 'Turtle shell', price: 10, text: 'Stops one bite. It works by itself.', art: '<path fill="#5f9d4c" d="M2 17a10 11 0 0 1 20 0z"/><path fill="#c9b274" d="M1 16h22v3H1z"/><path fill="none" stroke="#3c6b31" stroke-width="1.500" d="m8 16 1-5h6l1 5M9 11 7 8m8 3 2-3"/>' },
  { id: 'air', name: 'Bubble jar', price: 5, text: 'A new breath when your air runs out. It works by itself.', art: '<circle cx="9" cy="14" r="7" fill="#9fe3ee"/><circle cx="17" cy="7" r="4" fill="#c8f1f6"/><circle cx="7" cy="12" r="2" fill="#fff"/>' },
  { id: 'heart', name: 'Extra heart', price: 40, keep: 2, text: 'One more heart, for ever.', art: '<path fill="#e8624a" d="M12 21C5 15.400 2 11.900 2 7.900 2 5 4.200 3 6.800 3 9 3 11 4.200 12 6.300 13 4.200 15 3 17.200 3 19.800 3 22 5 22 7.900c0 4-3 7.500-10 13.100Z"/><path stroke="#fff" stroke-width="2.200" d="M12 8v7m-3.500-3.500h7"/>' },
  { id: 'flower', name: 'Flower crown', price: 15, hat: 1, text: 'Pretty petals all the way round.', art: '<g fill="#f28fa8"><circle cx="12" cy="6" r="4"/><circle cx="6.500" cy="10.500" r="4"/><circle cx="17.500" cy="10.500" r="4"/><circle cx="8.500" cy="17" r="4"/><circle cx="15.500" cy="17" r="4"/></g><circle cx="12" cy="12" r="3.500" fill="#ffd35c"/>' },
  { id: 'straw', name: 'Sun hat', price: 20, hat: 1, text: 'Just like the one Sandy wears.', art: '<ellipse cx="12" cy="16" rx="11" ry="4" fill="#e3c06d"/><path fill="#d3ab52" d="M6 15c0-12 12-12 12 0z"/><path fill="#e8624a" d="M6 13h12v3H6z"/>' },
  { id: 'pirate', name: 'Pirate hat', price: 30, hat: 1, text: 'For captains only.', art: '<path fill="#23272b" stroke="#f0c24b" stroke-width="1.300" d="M1 18c5-1 5-12 11-12s6 11 11 12c-7 2-15 2-22 0z"/><circle cx="12" cy="13" r="2.600" fill="#fff"/>' },
  { id: 'crown', name: 'Star crown', stars: 15, hat: 1, text: 'A prize for winning all 15 stars.', art: '<path fill="#ffc02e" d="m2 7 5 5 5-8 5 8 5-5-2 13H4z"/><circle cx="12" cy="15" r="1.800" fill="#e8624a"/>' },
];
const CARRY = 5; let stinkT = 0, findT = 0, act = null, bagKey = '';
const icon = (g, cls) => { const s = document.createElement('span'); s.className = cls; s.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${g.art}</svg>`; return s; };   // fixed artwork from the list above
function useUp(id) { if (!(save?.bag?.[id] > 0)) return false; save.bag[id]--; bagHud(); writeSave(); return true; }
function useItem(id) {
  if (state !== 'play' || P.held > 0) return; if (id === 'pie' && P.hearts >= maxHearts()) { alertMsg('Your hearts are already full.'); return; } if (!useUp(id)) return; Snd.fx.gulp();
  if (id === 'zoom') { P.turbo = Math.max(P.turbo, 0) + 25; alertMsg('Zoom! Super speed!'); } else if (id === 'stink') { stinkT = Math.max(stinkT, 0) + 60; alertMsg('Pee-yew! Animals will leave you alone.'); } else if (id === 'find') { findT = Math.max(findT, 0) + 120; alertMsg('Clams near you are on the map now.'); } else heal(9);
}
function bagHud() {
  if (!save) return; const own = GOODS.filter(g => !g.hat && !g.keep && (save.bag[g.id] > 0 || (g.id === 'zoom' && P.turbo > 0 && save.bag.zoom === 0) || (g.id === 'stink' && stinkT > 0) || (g.id === 'find' && findT > 0))); let n = 0;
  $('bag').replaceChildren(...own.map(g => { const b = document.createElement(g.use ? 'button' : 'div'), t = document.createElement('b'), left = { zoom: P.turbo, stink: stinkT, find: findT }[g.id]; b.title = g.name; b.setAttribute('aria-label', `${g.name}, ${save.bag[g.id] ?? 0} left`); b.append(icon(g, 'art')); t.textContent = left > 0 ? `${Math.ceil(left)}s` : `×${save.bag[g.id]}`; b.append(t); if (left > 0) b.className = 'live'; if (g.use) { n++; const k = document.createElement('kbd'), key = n; k.textContent = key; b.append(k); b.dataset.n = key; b.onclick = () => { useItem(g.id); b.blur(); }; } return b; }));
}
function updateBag(dt) {
  if (state !== 'play') return; const usable = GOODS.filter(g => g.use && $('bag').querySelector(`[aria-label^="${g.name}"]`));
  for (let i = 1; i <= 4; i++) if (input.take(String(i)) && usable[i - 1]) useItem(usable[i - 1].id);
  stinkT -= dt; findT -= dt; if (stinkT > 0 && Math.random() < dt * 9) parts.add({ x: P.x + Math.random() * 0.5 - 0.25, y: P.y + 0.4, z: P.z + Math.random() * 0.5 - 0.25, vy: 0.5, life: 1.4, size: 0.07, a: 0.5, r: 0.45, gr: 0.75, b: 0.2, drag: 0.6 });
  const key = [P.turbo, stinkT, findT].map(t => Math.max(0, Math.ceil(t))).join(); if (key !== bagKey) { bagKey = key; bagHud(); }
}
function openScreen(id) { state = 'paused'; input.enable(false); show('act', false); show('hud', false); act = null; screen(id); $(id).scrollTop = 0; }
const shopSay = t => { $('shop-say').textContent = t; };
function openShop() { openScreen('shop'); shopSay('Hello, sunshine! What would you like?'); shopList(); $('shop-close').focus({ preventScroll: true }); Snd.fx.squeak(1.1); }
function shopList() {
  const have = purse(), stars = adv.total; $('shop-purse').textContent = `You have ${have} clam${have === 1 ? '' : 's'}`;
  $('shop-list').replaceChildren(...GOODS.map(g => {
    const b = document.createElement('button'), w = document.createElement('span'), n = document.createElement('b'), t = document.createElement('small'), c = document.createElement('i'), n0 = g.keep ? save.extra ?? 0 : save.bag[g.id] ?? 0, own = g.hat && (save.hats.includes(g.id) || (g.stars && stars >= g.stars)), full = g.keep ? n0 >= g.keep : !g.hat && n0 >= CARRY;
    n.textContent = g.name; t.textContent = g.text; w.append(n, t); c.textContent = own ? save.hat === g.id ? 'Take off' : 'Wear' : full ? g.keep ? 'Got it' : 'Bag full' : g.stars ? `${stars} of ${g.stars} ★` : `${g.price} clams`; b.append(icon(g, 'art'), w, c); if (n0 && !g.hat) { const q = document.createElement('em'); q.textContent = `×${n0}`; b.firstChild.append(q); }
    b.type = 'button'; b.dataset.id = g.id; b.className = own ? 'own' : full || (g.stars ? stars < g.stars : have < g.price) ? 'cant' : '';
    b.onclick = () => {
      const have = purse();
      if (own) { save.hat = save.hat === g.id ? null : g.id; wearHat(hero, save.hat); Snd.fx.click(); shopSay(save.hat ? 'Oh, that looks lovely on you!' : 'Nice ears!'); }
      else if (full) { Snd.fx.nope(); shopSay(g.keep ? 'You have both of those already.' : `You can only carry ${CARRY} of those.`); return; }
      else if (g.stars) { Snd.fx.nope(); shopSay(save.won ? 'Win stars by playing games with your family.' : 'Bring your family home first. Then they\'ll have games for you.'); return; }
      else if (have < g.price) { Snd.fx.nope(); shopSay(`You need ${g.price - have} more clam${g.price - have === 1 ? '' : 's'} for that.`); return; }
      else { save.spent = (save.spent ?? 0) + g.price; if (g.hat) { save.hats.push(g.id); save.hat = g.id; wearHat(hero, g.id); shopSay('Oh, that looks lovely on you!'); } else if (g.keep) { save.extra = n0 + 1; P.hearts = maxHearts(); heartsHud(); shopSay('You look stronger already!'); } else { save.bag[g.id] = n0 + 1; shopSay(g.use ? 'It\'s in your bag. Use it whenever you like!' : 'It\'s in your bag. It works all by itself!'); } Snd.fx.coins(); shack.happy = 4; clamHud(); bagHud(); }
      writeSave(); shopList(); $('shop-list').querySelector(`[data-id=${g.id}]`).focus({ preventScroll: true });
    }; return b;
  }));
}

// ─── Talking to people ───────────────────────────────────────────────────────
function inviteToPlay() { if (adv.total < 15) alertMsg(adv.total ? `You have ${adv.total} of 15 stars. Talk to your family to win more!` : 'Your family wants to play! Walk up to one of them and talk.'); }
function askToPlay(f) {
  const o = adv.offer(f.id); openScreen('ask'); $('ask-who').textContent = f.name; $('ask-what').textContent = o.title; $('ask-text').textContent = o.text; $('ask-pay').textContent = `Prize: ${o.stars < 3 ? 'a star and ' : ''}${o.pay} clams`; $('ask-stars').textContent = '★'.repeat(o.stars) + '☆'.repeat(3 - o.stars);
  $('ask-yes').onclick = () => { pause(); clearMessages(); adv.start(f.id); }; $('ask-yes').focus({ preventScroll: true }); Snd.fx.squeak(1.2 - f.size * 0.3);
}
// What the E key (or the button on a touch screen) would do right now
function updateAct() {
  let a = null;
  if (state === 'play' && P.held <= 0) {
    if (adv.canDig()) a = { text: 'Dig', go: () => adv.dig() };
    else if (Math.hypot(P.x - shack.fx, P.z - shack.fz) < 2.1) a = { text: 'Shop', go: openShop };
    else if (!adv.on && !scare && speechT <= 0) {   // help somebody who needs it, or have a chat; once everyone is home, a chat leads to a game
      let bd = 2.1, who = null; for (const f of FAMILY) if (f.status === 'home' || (f.status === 'with' && P.idle > 0.4 && !P.swim)) { const d = Math.hypot(f.x - P.x, f.z - P.z) - (f.m.wish ? 1.5 : 0), far = f.m.wish ? 0.8 : 2.1; if (d < Math.min(bd, far)) { bd = d; who = f; } }
      if (who) a = moods.offer(who) ?? { text: `Talk to ${who.name}`, go: () => { if (save.won && who.status === 'home' && !who.m.wish) askToPlay(who); else moods.chat(who); } };
    }
  }
  const press = input.take('e'); if (a?.text !== act?.text) { show('act', !!a); if (a) $('act-text').textContent = a.text; } act = a; if (press && a) a.go();
}
function reward(n, star) {
  alertQ.length = 0; alertNow = null;   // the prize matters more than whatever was waiting
  save.earned = (save.earned ?? 0) + n; Snd.fx.gold(); setTimeout(Snd.fx.coins, 500); parts.sparkle(P.x, P.y + 0.8, P.z, 40, true); clamHud(); familyHud(); writeSave();
  if (star?.total >= 15) { save.hat = 'crown'; wearHat(hero, 'crown'); writeSave(); alertMsg('All 15 stars! You won the star crown!'); for (let k = 0; k < 6; k++) setTimeout(() => parts.sparkle(P.x + Math.random() * 6 - 3, P.y + 2 + Math.random() * 2, P.z + Math.random() * 6 - 3, 40, k % 2), k * 450); }
  else alertMsg(`${star ? `You won a star${star.time ? ` in ${star.time.toFixed(1)} seconds` : ''}!` : 'Well done!'} Here are ${n} clams.`);
}

// ─── The way home ────────────────────────────────────────────────────────────
function updateHomeward(dt) {
  const game = state === 'play' ? adv.hudLine() : null, on = state === 'play' && ([...FAMILY, ...guests].some(f => f.status === 'with') || game?.to === props.den), dx = props.den.x - P.x, dz = props.den.z - P.z, d = Math.hypot(dx, dz);
  homeLight.update(dt, props.den.x, W.heightAt(props.den.x, props.den.z), props.den.z, d, on && (!game || game.to === props.den)); show('homeward', on || !!game); if (!on && !game) return;
  const tag = $('homeward'); tag.className = game ? game.heat != null ? `heat${game.heat}` : 'game' : ''; $('home-arrow').classList.toggle('hidden', !!game && !game.to); $('home-name').textContent = game ? game.text : 'Home';
  if (game) { $('home-far').textContent = ''; if (game.to) $('home-arrow').style.transform = `rotate(${(cam.yaw + Math.PI - Math.atan2(game.to.x - P.x, game.to.z - P.z)).toFixed(3)}rad)`; return; }
  $('home-arrow').style.transform = `rotate(${(cam.yaw + Math.PI - Math.atan2(dx, dz)).toFixed(3)}rad)`; $('home-far').textContent = d < 14 ? 'You\'re here!' : `${Math.round(d / 5) * 5} m`;
}
function fadeOut(fn) { fadeTo = 1; afterFade = fn; }

const HEART = 'M12 21C5 15.4 2 11.9 2 7.9 2 5 4.2 3 6.8 3 8.900 3 10.900 4.200 12 6.300 13.100 4.200 15.100 3 17.200 3 19.800 3 22 5 22 7.900 22 11.900 19 15.400 12 21Z';
function heartsHud() { const h = $('hearts'); h.replaceChildren(...Array.from({ length: maxHearts() }, (_, i) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); p.setAttribute('d', HEART); p.setAttribute('fill', i < P.hearts ? '#e8624a' : '#1b3a40'); s.append(p); if (i >= P.hearts) s.setAttribute('class', 'off'); return s; })); }
function clamHud() { $('clam-n').textContent = purse(); $('clam-t').textContent = `clams (found ${save.clams.length} of ${clams.items.length})`; const c = $('clams'); c.classList.remove('pop'); void c.offsetWidth; c.classList.add('pop'); }
function familyHud() { $('family').replaceChildren(...[...FAMILY, ...guests.filter(g => g.status === 'lost' || g.status === 'with')].map(f => { const d = document.createElement('div'), i = document.createElement('i'); i.textContent = f.status === 'lost' ? '?' : f.name[0]; i.style.setProperty('--c', f.col); const mood = f.status !== 'lost' && moods?.icon(f); if (mood) { const e = document.createElement('em'); e.innerHTML = iconSvg(mood); i.append(e); }   // fixed artwork from moods.js
  d.className = f.status === 'lost' ? '' : f.status === 'with' ? 'with' : 'home'; d.append(i, f.name); if (save?.won && !f.guest) { const s = document.createElement('small'), n = adv.stars(f.id); s.textContent = '★'.repeat(n) + '☆'.repeat(3 - n); d.append(s); } return d; })); }

// ─── Minimap ─────────────────────────────────────────────────────────────────
let mapImg;
function drawMapImage() {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * 2 - 512, z = (j + 0.5) * 2 - 512, h = W.heightAt(x, z), k = (j * n + i) * 4; let q;
    if (h < 0) { const t = Math.exp(h / 5); q = [lerp(18, 108, t), lerp(66, 190, t), lerp(84, 188, t)]; } else { const f = W.biomeAt(x, z, 0), gr = W.biomeAt(x, z, 1); q = [222, 205, 160]; q = q.map((v, a) => lerp(v, [138, 158, 88][a], gr)); q = q.map((v, a) => lerp(v, [62, 98, 62][a], f)); if (W.normalUp(x, z) < 0.78) q = [132, 126, 118]; if (h > 52) q = [236, 240, 244]; const l = 1 + (W.heightAt(x - 2, z - 2) - h) * -0.05; q = q.map(v => v * clamp(l, 0.75, 1.2)); }
    im.data.set([...q, 255], k);
  }
  g.putImageData(im, 0, 0); mapImg = c;
}
function drawMap() {
  const c = $('map'), g = c.getContext('2d'), R = c.width / 2, zoom = 1.05; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.width); g.save(); g.beginPath(); g.arc(R, R, R - 5, 0, 7); g.clip(); g.fillStyle = '#12424f'; g.fillRect(0, 0, c.width, c.width);
  g.translate(R, R); g.rotate(cam.yaw); g.scale(zoom, zoom); g.translate(-P.x, -P.z); g.drawImage(mapImg, -512, -512, 1024, 1024); g.restore();
  const mark = (x, z, col, label, ring, size = 13) => { const dx = (x - P.x) * zoom, dz = (z - P.z) * zoom, cs = Math.cos(cam.yaw), sn = Math.sin(cam.yaw); let mx = dx * cs - dz * sn, my = dx * sn + dz * cs; const l = Math.hypot(mx, my), lim = R - 20; if (l > lim) { mx *= lim / l; my *= lim / l; } g.fillStyle = col; g.strokeStyle = ring; g.lineWidth = 3; g.beginPath(); g.arc(R + mx, R + my, size, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#fff'; g.font = '700 16px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(label, R + mx, R + my + 1); };
  if (adv.on?.id === 'finn' && adv.on.list[adv.on.done]) { const q = adv.on.list[adv.on.done], dx = (q.cx - P.x) * zoom, dz = (q.cz - P.z) * zoom, cs = Math.cos(cam.yaw), sn = Math.sin(cam.yaw); g.save(); g.beginPath(); g.arc(R, R, R - 5, 0, 7); g.clip(); g.fillStyle = 'rgba(255,196,60,.28)'; g.strokeStyle = '#ffc43c'; g.lineWidth = 4; g.setLineDash([12, 8]); g.beginPath(); g.arc(R + dx * cs - dz * sn, R + dx * sn + dz * cs, 34 * zoom, 0, 7); g.fill(); g.stroke(); g.restore(); if (Math.hypot(dx, dz) > R - 30) mark(q.cx, q.cz, '#b87a10', '✕', '#ffe0a0'); }
  if (adv.on?.id === 'mum') for (const q of adv.on.list) if (!q.got) mark(q.x, q.z, '#8a45c0', '', '#ecd4ff', 7);
  if (adv.on?.id === 'dad' && adv.on.list[adv.on.done]) { const q = adv.on.list[adv.on.done]; mark(q.x, q.z, '#e8482c', '', '#fff2d8', 10); }
  if (findT > 0) for (const c of clams.items) if (!c.got && Math.hypot(c.x - P.x, c.z - P.z) < 150) mark(c.x, c.z, c.gold ? '#f2b544' : '#e9dcc8', '', '#5b4326', c.gold ? 9 : 6);
  if (Math.hypot(shack.x - P.x, shack.z - P.z) > 4) mark(shack.x, shack.z, '#2b8a94', '$', '#ffe3a1', 12);
  { const home = [...FAMILY, ...guests].some(f => f.status === 'with'); mark(props.den.x, props.den.z, home ? '#2fae5b' : '#2f6d44', '⌂', home ? '#ffffff' : '#dff0d8', home ? 17 + 3 * Math.sin(time * 4) : 13); } for (const f of [...FAMILY, ...guests]) if (f.status === 'lost') mark(f.lost.x, f.lost.z, '#b8472f', '?', '#ffe0a0');
  for (const s of wild.sharks) if (s.state !== 'hunt' && Math.hypot(s.x - P.x, s.z - P.z) < 80) mark(s.x, s.z, '#30343a', '▲', '#c9d2d6', 10);
  for (const s of [...wild.sharks, ...wild.big.bears, ...(wild.big.pack.state === 'roam' ? [] : wild.big.wolves)]) if (s.state === 'hunt' || s.state === 'chase' || s.state === 'watch' || s.i != null) mark(s.x, s.z, '#30343a', '!', '#ff6a50');
  if (Math.hypot(wild.big.pod.x - P.x, wild.big.pod.z - P.z) < 150) mark(wild.big.pod.x, wild.big.pod.z, '#10151a', 'O', '#ffffff');
  g.save(); g.translate(R, R); g.rotate(cam.yaw - P.yaw); g.fillStyle = '#fff'; g.strokeStyle = '#0d2a30'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 13); g.lineTo(9, -10); g.lineTo(0, -5); g.lineTo(-9, -10); g.closePath(); g.stroke(); g.fill(); g.restore();
  g.lineWidth = 5; g.strokeStyle = 'rgba(246,241,228,.75)'; g.beginPath(); g.arc(R, R, R - 4, 0, 7); g.stroke();
  const nx = R - Math.sin(cam.yaw) * -(R - 4) * -1, ny = R - Math.cos(cam.yaw) * (R - 4); g.fillStyle = '#0d2a30'; g.beginPath(); g.arc(clamp(nx, 14, 2 * R - 14), clamp(ny, 14, 2 * R - 14), 13, 0, 7); g.fill(); g.fillStyle = '#f2b544'; g.font = '700 17px Georgia'; g.fillText('N', clamp(nx, 14, 2 * R - 14), clamp(ny, 14, 2 * R - 14) + 1);
}

// ─── Camera ──────────────────────────────────────────────────────────────────
const v1 = new T.Vector3();
function updateCamera(dt) {
  if (state === 'title' || state === 'loading') {
    // Slow drift around the cove behind the title
    const d = props.den, a = time * 0.035 + 0.75; camera.position.set(P.x + Math.sin(a) * 3.3, 0, P.z + Math.cos(a) * 3.3); camera.position.y = Math.max(W.surfaceAt(camera.position.x, camera.position.z), waterAt(camera.position.x, camera.position.z)) + 0.75;
    const left = innerWidth > 900 ? 0.85 : 0; camera.lookAt(P.x - Math.cos(a) * left, P.y + (innerWidth > 900 ? 0.42 : 0.1), P.z + Math.sin(a) * left); U.uCamUnder.value = 0; return;
  }
  const L = input.look; L.idle += dt; cam.yaw -= L.x; cam.pitch = clamp(cam.pitch + L.y, -1.1, 1.25); L.x = L.y = 0;
  cam.dist = clamp(cam.dist + input.zoom * 0.4, 2, 8); input.zoom = 0;
  if (state === 'won') { cam.yaw += dt * 0.12; cam.pitch += (0.28 - cam.pitch) * damp(1, dt); }
  // Swing gently behind the otter when the player isn't steering the camera
  else if (L.idle > 1.6 && P.speed > 1.2) { const d = angDiff(P.yaw + Math.PI, cam.yaw); if (Math.abs(d) < 2.5) cam.yaw += d * damp(0.9, dt); if (!P.dive) cam.pitch += (0.24 - cam.pitch) * damp(0.5, dt); }
  const want = v1.set(P.x, P.y + (P.swim ? 0.34 : 0.52), P.z), kx = damp(cam.snap ? 1e3 : 16, dt), ky = damp(cam.snap ? 1e3 : 9, dt);
  cam.look.x += (want.x - cam.look.x) * kx; cam.look.z += (want.z - cam.look.z) * kx; cam.look.y += (want.y - cam.look.y) * ky; cam.snap = false;
  const D = (state === 'won' ? 7 : cam.dist + FAMILY.filter(f => f.status === 'with').length * 0.45) * (P.turbo > 0 ? 1.12 : 1), cp = Math.cos(cam.pitch), sp = Math.sin(cam.pitch), dx = Math.sin(cam.yaw) * cp, dz = Math.cos(cam.yaw) * cp;
  // Pull in when a hill or rock is in the way
  let r = D; for (let i = 2; i <= 9; i++) { const t = D * i / 9, x = cam.look.x + dx * t, z = cam.look.z + dz * t, y = cam.look.y + sp * t; if (W.surfaceAt(x, z, y) > y - 0.12) { const fix = W.surfaceAt(x, z, y) + 0.14 - y; if (fix > 0.8) { r = Math.max(0.9, t - 0.5); break; } } }
  cam.r = cam.r == null || r < cam.r ? r : cam.r + (r - cam.r) * damp(3, dt);
  let x = cam.look.x + dx * cam.r, y = cam.look.y + sp * cam.r, z = cam.look.z + dz * cam.r; y = Math.max(y, W.surfaceAt(x, z, y) + 0.22);
  // Stay clearly above or clearly below the surface
  const wl = waterAt(x, z), deep = wl - W.heightAt(x, z) > 0.5; if (P.swim && P.dive && P.y < wl - 0.95) cam.under = true; else if (!P.dive || P.y > wl - 0.75) cam.under = false;
  if (deep) y = cam.under ? Math.min(y, wl - 0.32) : Math.max(y, wl + 0.30); else if (y < wl + 0.2) y = wl + 0.2;
  shake = Math.max(0, shake - dt); const s = shake * 0.22; camera.position.set(x + Math.sin(time * 61) * s, y + Math.cos(time * 53) * s, z + Math.sin(time * 47) * s); camera.lookAt(cam.look);
  U.uCamUnder.value = cam.under && deep && y < wl ? 1 : 0;
}

function atmosphere() {
  const fog = U.uFogCol.value;
  if (U.uCamUnder.value) { const d = clamp(-camera.position.y / 16, 0, 1); fog.copy(U.uWaterLit.value).multiplyScalar(lerp(1.25, 0.45, d)); U.uFogDen.value = 0.036;
    // Water filters the light: reds fade first
    const c = sky.sun.color, l = c.r * 0.3 + c.g * 0.5 + c.b * 0.2; c.r = lerp(c.r, l * 0.62, 0.8); c.g = lerp(c.g, l * 1.05, 0.7); c.b = lerp(c.b, l * 1.1, 0.7); } else { fog.copy(U.uHorizon.value).lerp(U.uZenith.value, 0.18); U.uFogDen.value = 0.00135; }
  scene.fog.color.copy(fog); scene.fog.density = U.uFogDen.value;
}

// ─── Frame ───────────────────────────────────────────────────────────────────
// Scary music starts the moment an animal is after you, and hangs on for a little while after it gives up
let scare = 0, scareT = 0;
function updateScare(dt) {
  const n = state === 'play' ? wild.threat(P) : 0; scareT -= dt;
  if (n >= scare) { scare = n; scareT = 2.5; } else if (scareT < 0 || (state !== 'play' && state !== 'fainted')) { scare = n; scareT = 2.5; }
  Snd.setDanger(scare);
}
let last = 0, acc = 0, cnt = 0, mapT = 0, slowN = 0, moodT = 0;
function step(dt) {
  time += dt; U.uTime.value = time; if (state === 'play') { save.played += dt; updatePlayer(dt); } else if (state === 'title') { P.sit = false; P.idle = 0; P.speed = 0; }
  const p = { ...P, cx: camera.position.x, cz: camera.position.z, depth: -W.heightAt(P.x, P.z), cover: W.biomeAt(P.x, P.z, 0) > 0.45 && P.y > 1, day: U.uNight.value < 0.5, calm: calmT > 0 || stinkT > 0 || adv.calm, fur: pipe.q.fur, safe: state !== 'play' || Math.hypot(P.x - props.den.x, P.z - props.den.z) < 22 };
  if (!P.swim) p.depth = 0; calmT -= dt; if (state === 'play' && P.hearts < maxHearts() && (mendT += dt) > 40) { mendT = 0; heal(1); }   // hearts slowly mend
  wild.update(dt, p, hooks); updateFamily(dt); if (save) adv.update(dt); shack.update(dt, P, camera.position, Math.round(pipe.q.fur * 0.85)); updateBag(dt); poseHero(dt); clams.update(time, state === 'play' ? P : { x: 0, y: -99, z: 0 }, camera.position, gotClam);
  updateCamera(dt); camera.updateMatrixWorld();
  sky.update(state === 'title' ? 0 : dt, v1.set(P.x - Math.sin(cam.yaw) * sky.range * 0.45, P.y, P.z - Math.cos(cam.yaw) * sky.range * 0.45));
  atmosphere(); terrain.update(camera.position, pipe.q.lod); flora.update(camera.position); props.update(dt); parts.update(dt, pipe.a.height);
  // Fireflies on warm nights
  if (U.uNight.value > 0.6 && Math.random() < dt * 9 && !U.uCamUnder.value) { const a = Math.random() * 6.28, r = 3 + Math.random() * 14, x = P.x + Math.cos(a) * r, z = P.z + Math.sin(a) * r, h = W.heightAt(x, z); if (h > 2) parts.add({ x, y: h + 0.4 + Math.random() * 1.6, z, vx: Math.random() - 0.5, vy: 0.15, vz: Math.random() - 0.5, life: 3.5, size: 0.09, kind: 2, r: 1.2, gr: 1.5, b: 0.3 }); }
  if (P.turbo > 0 && Math.random() < dt * 24) parts.sparkle(P.x, P.y + 0.25, P.z, 1, true);

  hurt = Math.max(0, hurt - dt * 1.4); fade += (fadeTo - fade) * damp(5, dt); if (fadeTo === 1 && fade > 0.97) { afterFade?.(); afterFade = null; fadeTo = 0; }
  pipe.grade.uniforms.uHurt.value = Math.max(hurt, P.hearts === 1 && state === 'play' ? 0.28 + 0.12 * Math.sin(time * 4) : 0); pipe.grade.uniforms.uFade.value = fade;
  updateMessages(dt); updateHomeward(dt); updateAct(); updateScare(dt);
  const br = $('breath'); br.classList.toggle('hidden', P.air > AIR - 1); br.classList.toggle('low', P.air < 10); br.firstElementChild.style.transform = `scaleX(${clamp(P.air / AIR, 0, 1)})`;
  if ((mapT -= dt) < 0 && state !== 'title') { mapT = 0.05; drawMap(); }
  if ((moodT -= dt) < 0) { moodT = 0.25; const h = W.heightAt(P.x, P.z), f = W.biomeAt(P.x, P.z, 0), e = sky.elev, rising = sky.time < 0.5; Snd.ambient({ shore: clamp(1.1 - Math.abs(h - 0.5) / 14, 0.12, 1), wind: clamp(h / 45, 0, 1), under: !!U.uCamUnder.value, forest: f, night: U.uNight.value }); Snd.setMood(U.uCamUnder.value && P.y < -4 ? 'deep' : U.uNight.value > 0.6 ? 'night' : e < 0.03 ? 'dusk' : e < 0.26 && !rising ? 'sunset' : f > 0.5 && h > 2 ? 'forest' : 'day'); }
}
function frame(now) {
  requestAnimationFrame(frame); const raw = now - last; last = now; if (api.frozen || state === 'paused' || state === 'loading' || document.hidden) return;
  const dt = clamp(raw / 1000, 0.001, 0.05); step(dt); pipe.render(sky.exposure);
  if (raw < 400) { acc += raw; if (++cnt >= 60) { const ms = acc / cnt; acc = cnt = 0; if (api.adapt && pipe.adapt(ms) && ++slowN >= 2 && opts.quality !== 'low') { slowN = 0; setQuality(opts.quality === 'high' ? 'medium' : 'low'); } } }
}

// ─── Settings, saving, menus ─────────────────────────────────────────────────
function setQuality(name) { opts.quality = name; store.set('otter2Options', opts); $('quality').value = name; const q = QUALITY[name]; pipe.auto = 1; pipe.cap = 1; pipe.setQuality(q); sky.setShadow(q.shadow, q.range); flora.setQuality(q); }
function writeSave() { save.family = Object.fromEntries(FAMILY.map(f => [f.id, save.won || f.status === 'nesting' ? 'home' : f.status])); save.time = sky.time; store.set('otter2Save', save); show('resume-save', true); }
function begin(s) {
  clearMessages(); if (adv.on) adv.stop(); guests.forEach(f => { f.status = 'gone'; }); save = s; save.bag ??= {}; save.hats ??= []; save.stars ??= {}; stinkT = findT = 0; moods.reset(); Snd.start(); applyCoat(save.coat); wearHat(hero, save.hat); clams.items.forEach(c => { c.got = save.clams.includes(c.i); }); P.hearts = maxHearts(); P.turbo = 0; P.inv = 0;
  FAMILY.forEach(f => { f.status = save.family?.[f.id] ?? 'lost'; if (f.status === 'home') { f.x = f.nest.x; f.z = f.nest.z; } else { f.x = f.lost.x; f.z = f.lost.z; } f.speed = 0; });
  goHome(); FAMILY.forEach(f => { if (f.status === 'with') { f.x = P.x; f.z = P.z; f.y = P.y; } });
  if (save.time != null) sky.time = save.time; sky.envAge = 1e9; heartsHud(); clamHud(); familyHud(); bagHud(); screen(null); show('hud'); state = 'play'; input.enable(true); input.look.idle = 0; writeSave();
  if (!save.played) speak(save.name, 'Everyone\'s gone! I can follow their scent, though. The red marks on my map must be them. Golden lights will show me where they are.');
  else if (FAMILY.some(f => f.status === 'with')) alertMsg('Follow the green light to take everyone home.');
  else if (save.won) inviteToPlay();
}
function applyCoat(id) { const c = COATS.find(q => q.id === id) ?? COATS[0]; hero.setCoat(c); opts.coat = c.id; for (const b of $('coats').children) b.setAttribute('aria-checked', b.dataset.id === c.id); }
function pause(force) {
  if (state === 'play') { state = 'paused'; input.enable(false); show('stop-game', !!adv.on); screen('paused'); Snd.suspend(true); $('unpause').focus(); } else if (state === 'paused' && force !== true) { state = 'play'; screen(null); show('hud'); input.enable(true); Snd.suspend(false); last = performance.now(); }
}
function toTitle() { if (adv.on) adv.stop(); moods.reset(); moods.hide(); state = 'title'; show('hud', false); screen('title'); Snd.suspend(false); goHome(); sky.time = 0.315; sky.envAge = 1e9; $('play').textContent = 'Begin the journey'; }
function menus() {
  $('speech').onclick = nextSpeech; addEventListener('keydown', e => { if (e.code === 'Enter' && state === 'play' && speechT > 0) nextSpeech(); });
  $('name').value = opts.name ?? '';
  COATS.forEach(c => { const b = document.createElement('button'), i = document.createElement('i'); b.type = 'button'; b.dataset.id = c.id; b.setAttribute('role', 'radio'); i.style.background = `linear-gradient(135deg,${c.back} 50%,${c.belly} 50%)`; b.append(i, c.name); b.onclick = () => { applyCoat(c.id); Snd.fx.click(); }; $('coats').append(b); });
  applyCoat(opts.coat ?? 'brown');
  const fresh = () => ({ name: $('name').value.trim() || 'Otto', coat: opts.coat, clams: [], family: {}, played: 0, time: 0.315 });
  $('play').onclick = () => { const old = store.get('otter2Save', null); if (old && !old.won && old.played > 60 && $('play').dataset.sure !== '1') { $('play').dataset.sure = '1'; $('play').textContent = 'Replace saved journey?'; return; } $('play').dataset.sure = ''; opts.name = $('name').value.trim(); store.set('otter2Options', opts); begin(fresh()); };
  $('resume-save').onclick = () => { const s = store.get('otter2Save', null); if (s) begin(s); };
  const old = store.get('otter2Save', null); if (old) { show('resume-save'); $('resume-save').textContent = `Continue as ${old.name}`; }
  $('unpause').onclick = () => pause(); $('pause-btn').onclick = () => pause(); $('quit').onclick = () => { writeSave(); $('resume-save').textContent = `Continue as ${save.name}`; toTitle(); };
  $('roam').onclick = () => { state = 'play'; screen(null); input.enable(true); familyHud(); inviteToPlay(); };
  $('act').onclick = () => { if (act) act.go(); }; $('shop-close').onclick = $('ask-no').onclick = () => pause(); $('stop-game').onclick = () => { adv.stop(); pause(); alertMsg('Game stopped. Talk to your family to play again.'); }; $('again').onclick = () => begin(fresh());
  $('quality').onchange = e => { slowN = 0; setQuality(e.target.value); };
  for (const [id, k] of [['v-music', 'music'], ['v-sfx', 'sfx'], ['v-sens', 'sens']]) { $(id).value = opts[k]; $(id).oninput = e => { opts[k] = +e.target.value; if (k === 'sens') input.sens = opts.sens; else Snd.setVolume(k, opts[k]); store.set('otter2Options', opts); }; if (k !== 'sens') Snd.setVolume(k, opts[k]); }
  input.sens = opts.sens;
  addEventListener('resize', () => pipe.resize()); document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
}

// Handles used by the automated checks
const api = { get moods() { return moods; }, music: () => Snd.nowPlaying(), get adv() { return adv; }, get shack() { return shack; }, get save() { return save; }, get act() { return act; }, get cam() { return cam; }, guests, purse: () => purse(), openShop: () => openShop(), adapt: true, frozen: false, ready: false, P, W, U, FAMILY, step, get state() { return state; }, get hero() { return hero; }, get wild() { return wild; }, get sky() { return sky; }, get clams() { return clams; }, get input() { return input; }, get pipe() { return pipe; }, camera: () => camera, render: () => pipe.render(sky.exposure), place };
window.otter2 = api;

async function boot() {
  const view = $('view'), test = document.createElement('canvas').getContext('webgl2');
  if (!test) { screen('broken'); return; } test.getExtension('WEBGL_lose_context')?.loseContext();
  const prog = async (f, t) => { $('bar').firstElementChild.style.transform = `scaleX(${f})`; if (t) $('load-text').textContent = t; await new Promise(r => setTimeout(r, 0)); };
  renderer = new T.WebGLRenderer({ canvas: view, antialias: false, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  view.addEventListener('webglcontextlost', e => { e.preventDefault();
    // The graphics driver gave up: drop a quality level and try once more
    opts.quality = opts.quality === 'high' ? 'medium' : 'low'; store.set('otter2Options', opts);
    if (sessionStorage.getItem('otter2Retry')) screen('broken'); else { sessionStorage.setItem('otter2Retry', '1'); location.reload(); }
  });
  scene = new T.Scene(); scene.fog = new T.FogExp2(0xffffff, 0.0016); camera = new T.PerspectiveCamera(58, 1, 0.12, 2400);
  const touch = matchMedia('(pointer: coarse)').matches; opts.quality ??= touch ? 'low' : 'medium';
  await prog(0.02); await W.generate(f => prog(f * 0.4)); W.findPlaces(); dataTextures();
  await prog(0.45, 'Painting the shore'); const an = Math.min(8, renderer.capabilities.getMaxAnisotropy()), tex = bakeTextures(renderer, opts.quality === 'low' ? 512 : 1024, an); U.uNoise.value = tex.noise; U.uRippleN.value = tex.rippleN;
  await prog(0.52, 'Planting the forest'); const fol = paintFoliage(an); sky = new Sky(renderer, scene); terrain = new Terrain(scene, tex); water = new Water(); flora = new Flora(renderer, scene, tex, fol, an);
  await prog(0.68, 'Building the lighthouse'); props = new Props(scene, water, tex, flora); clams = new Clams(scene); parts = new Particles(scene);
  await prog(0.76, 'Waking the wildlife'); wild = new Wildlife(scene);
  await prog(0.84, 'Combing the otters'); hero = new Otter(scene, { size: SIZE_P, headScale: 1.08 }); buildFamily(); drawMapImage(); shack = new Shack(scene, props);
  adv = new Adventures(scene, water, { p: P, family: FAMILY, guests, den: props.den, water, parts, snd: Snd.fx, save: () => save, say: speak, alert: alertMsg, fade: fadeOut, hud: () => { if (save) familyHud(); }, reward, playing: () => state === 'play', danger: (x, z) => [...wild.big.bears, ...wild.big.wolves].some(b => Math.hypot(b.home[0] - x, b.home[1] - z) < 55) });
  moods = new Moods(scene, {
    player: P, family: FAMILY, guests, den: props.den, parts, snd: Snd.fx, heal, purse, name: () => save.name, threat: () => scare, shown: () => state === 'play' || state === 'paused', busy: () => state !== 'play' || !!adv.on || scare > 0, alert: alertMsg, hud: () => { if (save && state !== 'title') familyHud(); },
    say: (n, t) => { speechQ.length = 0; speechT = 0; speak(n, t); }, pay: n => { save.spent = (save.spent ?? 0) + n; clamHud(); writeSave(); }, hero: (gest, face, t) => { P.gest = [gest, face]; P.gestT = t; P.idle = Math.max(P.idle, 0.5); },
    wished: f => { if (save.moodHint) return; save.moodHint = true; writeSave(); alertMsg(`Look, ${f.name} has a thought bubble! It shows how ${f.name} feels. Stand close to help.`); },
    thanks: () => { save.earned = (save.earned ?? 0) + 5; clamHud(); writeSave(); Snd.fx.coins(); alertMsg('You are so kind! Your family found 5 clams for you.'); },
  });
  input = new Input(view, pause); pipe = new Pipeline(renderer, scene, camera, water); setQuality(opts.quality); menus(); save = { name: 'Otto', clams: [], played: 0, family: {} };
  await prog(0.93, 'Letting the light in'); toTitle(); screen('loading'); fade = fadeTo = 0; step(0.016); pipe.render(sky.exposure);
  await prog(1); screen('title'); api.ready = true; requestAnimationFrame(t => { last = t; frame(t); });
}
boot().catch(e => { console.error(e); $('load-text').textContent = 'Something went wrong while loading. Please refresh the page.'; });
