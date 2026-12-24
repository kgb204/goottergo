// What to do once everyone is home: each member of the family has a game with three stars to win.
// Mum gathers supper, Dad races, Willow plays hide and seek, Finn hunts treasure and Grandpa
// sends you to rescue lost pups. Finished games can be played again for more clams.
import * as T from '../vendor/three.bundle.min.js?v=10';
import { mkRng, clamp, damp, angDiff } from './noise.js?v=10';
import { Beacon } from './props.js?v=10';
import { Otter, COATS } from './otter.js?v=10';
import * as W from './world.js?v=10';

const PAY = [10, 15, 20], AGAIN = 8;
export const GAMES = {
  mum: { title: 'Supper time', ask: ['Everyone is hungry! Could you dive for 5 sea urchins? The purple dots on your map show where they are.', 'More supper, please! We need 8 sea urchins this time.', 'It\'s a feast tonight! Can you find 12 sea urchins?'] },
  dad: { title: 'Ring race', ask: ['Want to race? Swim through all the rings before time runs out. The clock starts at the first ring.', 'You\'re getting fast! This race is longer, and some rings are under water.', 'The champion\'s race! Hold sprint all the way and don\'t miss a ring.'] },
  willow: { title: 'Hide and seek', ask: ['Let\'s play hide and seek! Close your eyes and count, and I\'ll hide.', 'Finn wants to hide too! Can you find us both?', 'Finn and Grandpa are both playing. Find all three of us!'] },
  finn: { title: 'Treasure hunt', ask: ['Captain! I buried a treasure chest. Look inside the circle on your map. I\'ll tell you when you\'re getting warm.', 'Two chests this time, and one is at the bottom of the sea!', 'Three chests, Captain! Only a real pirate can find them all.'] },
  grandpa: { title: 'Lost pups', ask: ['A little pup is lost by the pond in the hills. Could you bring the pup home?', 'Two pups drifted off in the last storm. Will you bring them both home?', 'Three pups are lost, and they\'re far away. Take something useful from the shack with you!'] },
};
const PUPS = ['Pebble', 'Kelpie', 'Bubbles'];
const at = (x, z) => ({ x, z, y: W.surfaceAt(x, z) });
const paint = (hex, o) => new T.MeshStandardMaterial({ color: hex, roughness: 0.6, ...o });

export class Adventures {
  // g: the game's own helpers: player, family, guests, say, alert, reward, sounds, particles, den
  constructor(scene, water, g) {
    this.g = g; this.scene = scene; this.on = null; this.light = new Beacon(water, [1, 0.70, 0.20], 40); this.t = 0;
    const home = W.places.home; let sx = home.x, sz = home.z; while (W.heightAt(sx, sz) > -2.4) { sx += 0.12; sz += 0.99; } this.sea = { x: sx, z: sz };
    // Race rings, striped like life belts
    const belt = new T.TorusGeometry(1.75, 0.17, 12, 48), c = new Float32Array(belt.attributes.position.count * 3), A = new T.Color(0xe8482c), B = new T.Color(0xfff2d8), p = belt.attributes.position;
    for (let i = 0; i < p.count; i++) { const q = Math.floor((Math.atan2(p.getY(i), p.getX(i)) / 6.2832 + 1) * 12) % 2 ? A : B; c.set([q.r, q.g, q.b], i * 3); } belt.setAttribute('color', new T.BufferAttribute(c, 3));
    this.rings = Array.from({ length: 14 }, () => { const m = new T.Mesh(belt, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: 0xff9a30, emissiveIntensity: 0 })); m.castShadow = true; m.visible = false; scene.add(m); return m; });
    // Sea urchins
    const spikes = [new T.SphereGeometry(0.10, 14, 10).scale(1, 0.75, 1).toNonIndexed()], up = new T.Vector3(0, 1, 0), q = new T.Quaternion(), d = new T.Vector3();
    for (let i = 0; i < 90; i++) { const yy = 1 - i / 89 * 1.5, r = Math.sqrt(Math.max(0, 1 - yy * yy)), a = i * 2.39996; d.set(Math.cos(a) * r, yy, Math.sin(a) * r).normalize(); spikes.push(new T.ConeGeometry(0.0085, 0.15, 5).translate(0, 0.15, 0).applyQuaternion(q.setFromUnitVectors(up, d)).toNonIndexed()); }
    const ug = T.mergeGeometries(spikes), um = paint(0x7a3fa8, { emissive: 0x5a20a0, emissiveIntensity: 0.35 }); this.urchins = Array.from({ length: 12 }, () => { const m = new T.Mesh(ug, um); m.visible = false; m.scale.setScalar(1.5); scene.add(m); return m; });
    // Treasure chests with a lid that swings open
    const wood = paint(0x7a4a24, { roughness: 0.85, side: T.DoubleSide }), gold = paint(0xffbe3a, { roughness: 0.3, metalness: 0.5, emissive: 0x4a2c00, side: T.DoubleSide });
    this.chests = [0, 1, 2].map(() => {
      const g2 = new T.Group(), lid = new T.Group(), add = (to, geo, m, x, y, z) => { const o = new T.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; to.add(o); };
      add(g2, new T.BoxGeometry(0.72, 0.34, 0.46), wood, 0, 0.17, 0); for (const x of [-0.27, 0.27]) add(g2, new T.BoxGeometry(0.06, 0.36, 0.48), gold, x, 0.17, 0); lid.position.set(0, 0.34, -0.23); g2.add(lid);
      add(lid, new T.CylinderGeometry(0.23, 0.23, 0.72, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), wood, 0, 0, 0.23); for (const x of [-0.27, 0.27]) add(lid, new T.CylinderGeometry(0.24, 0.24, 0.06, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), gold, x, 0, 0.23); add(lid, new T.BoxGeometry(0.10, 0.12, 0.03), gold, 0, -0.02, 0.475);
      for (let i = 0; i < 22; i++) add(g2, new T.SphereGeometry(0.052, 8, 6).scale(1, 0.4, 1), gold, Math.sin(i * 2.4) * 0.28 * Math.sqrt(i / 22), 0.335 + (1 - i / 22) * 0.06, Math.cos(i * 2.4) * 0.17 * Math.sqrt(i / 22));
      g2.visible = false; g2.lid = lid; scene.add(g2); return g2;
    });
  }

  stars(id) { return clamp(this.g.save().stars?.[id] ?? 0, 0, 3); }
  get total() { return Object.keys(GAMES).reduce((n, id) => n + this.stars(id), 0); }
  // Sharks and the rest keep out of the way of a race
  get calm() { return this.on?.id === 'dad'; }
  offer(id) { const s = this.stars(id), l = Math.min(s, 2); return { title: GAMES[id].title, text: s < 3 ? GAMES[id].ask[l] : 'That was fun! Shall we do it again?', pay: s < 3 ? PAY[l] : AGAIN, stars: s }; }

  // Somewhere to put things: dry and open, or on the sea bed, within reach of the cove
  spot(rng, r0, r1, sea, avoid = [], gap = 14) {
    const c = sea ? this.sea : W.places.home;
    for (let i = 0; i < 4000; i++) {
      const a = rng() * 6.2832, r = r0 + rng() * (r1 - r0), x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r, h = W.heightAt(x, z);
      if ((sea ? h > -1.6 || h < -9 : h < 0.9 || h > 45) || W.normalUp(x, z) < 0.86 || Math.abs(W.surfaceAt(x, z) - h) > 0.05 || avoid.some(q => Math.hypot(q.x - x, q.z - z) < gap)) continue;
      if (!sea && [0, 1, 2, 3].some(k => W.heightAt(x + Math.cos(k * 1.57) * 4, z + Math.sin(k * 1.57) * 4) < 0.3)) continue;
      if (!sea && this.g.danger(x, z)) continue;
      return { x, z, y: h };
    }
    return { ...(sea ? this.sea : W.places.home), y: 0 };
  }
  // A loop of rings through open water that comes back round towards the cove. The same every time, so
  // best times can be compared; the first layout with enough water everywhere wins.
  course(l) {
    const n = [8, 11, 14][l], S = this.sea, rad = [30, 40, 52][l], need = l ? 3 : 2.4; let best = null;
    for (let seed = 1; seed < 700; seed++) {
      const rng = mkRng(900 + l * 1000 + seed), out = [], far = rad * (0.9 + rng() * 0.7), way = (rng() - 0.5) * 2.4, cx = S.x + Math.sin(way) * far, cz = S.z + Math.cos(way) * far, sq = 0.7 + rng() * 0.5, turn = seed % 2 ? 1 : -1, from = Math.atan2(S.x - cx, S.z - cz); let bad = 0;
      for (let i = 0; i < n; i++) { const a = from + turn * (i + 0.4) / n * 6.2832, r = rad * (0.82 + rng() * 0.36), x = cx + Math.sin(a) * r * sq, z = cz + Math.cos(a) * r; out.push({ x, z, y: 0.15 }); bad += Math.max(0, W.heightAt(x, z) + need); }
      out.forEach((q, i) => { const e = out[Math.min(i + 1, n - 1)], b = out[Math.max(i - 1, 0)]; q.yaw = Math.atan2(e.x - b.x, e.z - b.z); if (l && i % (l === 1 ? 4 : 3) === 2 && W.heightAt(q.x, q.z) < -5.4) q.y = -2.9; if (i) for (let k = 1; k < 8; k++) bad += Math.max(0, W.surfaceAt(b.x + (q.x - b.x) * k / 8, b.z + (q.z - b.z) * k / 8) + 1.6); });
      if (l) bad += Math.max(0, l + 1 - out.filter(q => q.y < 0).length); if (!best || bad < best.bad) best = { bad, out }; if (!bad) break;
    }
    let len = 0; best.out.forEach((q, i) => { if (i) { const b = best.out[i - 1]; len += Math.hypot(q.x - b.x, q.z - b.z, (q.y - b.y) * 2.5); } }); return { list: best.out, len, bad: best.bad };
  }

  start(id) {
    this.stop(); const { g } = this, l = Math.min(this.stars(id), 2), rng = mkRng(Math.floor(Math.random() * 1e9)), on = this.on = { id, l, done: 0, t: 0, again: this.stars(id) >= 3 };
    if (id === 'mum') {
      on.n = [5, 8, 12][l]; on.list = []; for (let i = 0; i < on.n; i++) on.list.push(this.spot(rng, 4, 45 + l * 22, true, on.list, 9));
      on.list.forEach((q, i) => { const m = this.urchins[i]; m.position.set(q.x, q.y + 0.12, q.z); m.rotation.y = i; m.visible = true; q.m = m; }); g.alert('Dive down and collect the purple sea urchins!');
    } else if (id === 'dad') {
      const c = this.course(l); on.list = c.list; on.n = c.list.length; on.limit = Math.ceil(c.len / [3.4, 4.2, 4.9][l] + 4); on.list.forEach((q, i) => { const m = this.rings[i]; m.position.set(q.x, q.y, q.z); m.rotation.y = q.yaw; m.visible = true; q.m = m; });
      g.alert(`You have ${on.limit} seconds. Swim through the glowing ring to start!`);
    } else if (id === 'willow') {
      on.list = ['willow', 'finn', 'grandpa'].slice(0, l + 1).map(n => g.family.find(f => f.id === n)); on.n = on.list.length; on.wait = true;
      g.fade(() => { if (this.on !== on) return; const used = []; for (const f of on.list) { const q = this.spot(rng, 16 + l * 6, 42 + l * 20, false, used, 18); used.push(q); Object.assign(f, { x: q.x, z: q.z, y: q.y, status: 'hide', yaw: rng() * 6, speed: 0, near: false }); } on.wait = false; g.alert('Ready or not, here I come! Listen for giggles.'); g.hud(); });
    } else if (id === 'finn') {
      on.n = l + 1; on.list = []; for (let i = 0; i < on.n; i++) { const q = this.spot(rng, 24, 62 + l * 26, i === 1, on.list, 30), a = rng() * 6.28, r = rng() * 20; on.list.push({ ...q, cx: q.x + Math.cos(a) * r, cz: q.z + Math.sin(a) * r }); }
      g.alert('Search inside the circle on your map!');
    } else {
      const p = W.places, far = [[p.pond.x, p.pond.z], [p.sandbar.x, p.sandbar.z], [p.kelp.x - 10, p.kelp.z + 14], [p.wreck.x + 6, p.wreck.z + 14], [p.stacks.x + 3, p.stacks.z + 3], [p.lighthouse.x + 6, p.lighthouse.z + 7]], pick = l === 0 ? [0] : l === 1 ? [1, 2] : on.again ? [0, 1, 2, 3, 4, 5].sort(() => rng() - 0.5).slice(0, 3) : [3, 4, 5];
      on.n = pick.length; on.list = pick.map((k, i) => this.pup(i, ...far[k])); g.alert(on.n > 1 ? 'The pups are the question marks on your map.' : 'The pup is the question mark on your map.'); g.hud();
    }
    g.snd.found();
  }
  pup(i, x, z) {
    const { guests, den } = this.g; let f = guests[i];
    if (!f) { f = guests[i] = { id: 'pup' + i, guest: true, name: PUPS[i], size: 0.52, col: ['#a87a3f', '#6a4a33', '#8a8580'][i], o: new Otter(this.scene, { coat: COATS[[2, 0, 1][i]], size: 0.52, headScale: 1.24 }), beacon: new Beacon(this.g.water) }; const a = -0.62 + i * 0.62; f.nest = { x: den.x + Math.sin(a + 0.78) * 1.9, z: den.z + Math.cos(a + 0.78) * 1.9, yaw: a + 0.78 }; }
    Object.assign(f, { x, z, lost: { x, z }, y: W.surfaceAt(x, z), pose: W.heightAt(x, z) < -0.35 ? 'float' : 'sit', status: 'lost', speed: 0, yaw: 0, near: false }); return f;
  }
  // Called when somebody is found, or gets back to the holt
  found(f) {
    const { on, g } = this; if (!on) return; on.done++; g.snd.found(); g.parts.sparkle(f.x, f.y + 0.6, f.z, 22, true);
    if (f.guest) { g.say(f.name, ['You came for me! Can we go home now?', 'I was so scared. Please don\'t swim too fast!', 'Wow, a grown-up otter! I\'m sticking with you.'][+f.id[3]]); g.alert(on.done < on.n ? `${f.name} is following you. ${on.n - on.done} more to find.` : 'Follow the green light home!'); }
    else { g.say(f.name, { willow: 'You found me! I was being so quiet!', finn: 'Aw, how did you see me?', grandpa: 'Ho ho! These old bones can still hide.' }[f.id]); if (on.done >= on.n) this.win(); else g.alert(`Found ${f.name}! ${on.n - on.done} still hiding.`); }
  }
  home() { const { on, g } = this; if (on?.id === 'grandpa' && g.guests.filter(f => on.list.includes(f)).every(f => f.status === 'nesting' || f.status === 'home')) this.win(); }

  win() {
    const { on, g } = this, l = on.l, pay = on.again ? AGAIN : PAY[l], s = g.save(); s.stars ??= {}; if (!on.again) s.stars[on.id] = l + 1; if (on.id === 'dad') { s.best ??= {}; s.best[l] = Math.min(s.best[l] ?? 1e9, Math.round(on.t * 10) / 10); }
    this.stop(true); g.reward(pay, on.again ? null : { id: on.id, n: l + 1, total: this.total, time: on.id === 'dad' ? on.t : 0 });
  }
  lose(t) { this.stop(); this.g.snd.bonk(); this.g.alert(t); }
  // Put everything away. Whoever is still hiding or lost goes home by themselves.
  stop(won) {
    const { on, g } = this; this.on = null; for (const m of [...this.rings, ...this.urchins]) m.visible = false; if (!won || on?.id !== 'finn') this.chests.forEach(c => { c.visible = false; }); if (!on) return;
    for (const f of g.family) if (f.status === 'hide') Object.assign(f, { status: 'home', x: f.nest.x, z: f.nest.z });
    if (!won) for (const f of g.guests) if (f.status !== 'home') f.status = 'gone'; g.hud();
  }
  fainted() { if (this.on?.id === 'dad') this.lose('The race is over. Talk to Dad to try again.'); }

  warmth(d) { return d < 7 ? ['Boiling hot!', 4] : d < 15 ? ['Hot!', 3] : d < 28 ? ['Warm', 2] : d < 46 ? ['Cold', 1] : ['Freezing', 0]; }
  nearest(list) { const { p } = this.g; let best = null, bd = 1e9; for (const q of list) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < bd) { bd = d; best = q; } } return [best, bd]; }

  // The line under the map: { text, to: {x,z} for an arrow, heat: 0-4 }
  hudLine() {
    const { on, g } = this; if (!on) return null;
    if (on.id === 'mum') return on.done < on.n ? { text: `Urchins ${on.done} of ${on.n}`, to: this.nearest(on.list.filter(q => !q.got))[0] } : { text: 'Take them to Mum', to: g.den };
    if (on.id === 'dad') return { text: on.done ? `Ring ${on.done} of ${on.n}, ${Math.max(0, Math.ceil(on.limit - on.t))} s left` : 'Go to the start', to: on.list[on.done] };
    if (on.id === 'willow') { if (on.wait) return { text: 'Counting to ten' }; const [t, heat] = this.warmth(this.nearest(on.list.filter(f => f.status === 'hide'))[1]); return { text: t, heat }; }
    if (on.id === 'finn') { const q = on.list[on.done]; if (!q) return null; const d = Math.hypot(q.x - g.p.x, q.z - g.p.z), out = Math.hypot(q.cx - g.p.x, q.cz - g.p.z) > 34; if (out) return { text: `Chest ${on.done + 1} of ${on.n}`, to: { x: q.cx, z: q.cz } }; const [t, heat] = this.warmth(d); return { text: this.canDig() ? 'Dig here!' : t, heat }; }
    const lost = on.list.filter(f => f.status === 'lost'); return lost.length ? { text: `Pups ${on.done} of ${on.n}`, to: this.nearest(lost)[0] } : null;
  }
  canDig() { const { on, g } = this; if (on?.id !== 'finn' || on.dig) return false; const q = on.list[on.done]; return !!q && Math.hypot(q.x - g.p.x, q.z - g.p.z) < 2.3 && g.p.y - q.y < 2.2 && (g.p.ground || g.p.dive); }
  dig() { if (this.canDig()) { this.on.dig = 0.001; this.g.snd.step(3); } }

  update(dt) {
    const { on, g } = this, { p } = g; this.t += dt; const line = on && this.hudLine(), to = on && on.id !== 'grandpa' && line?.to && line.to !== g.den ? line.to : null;
    if (to) this.lx = to; if (this.lx) this.light.update(dt, this.lx.x, Math.max(0, W.heightAt(this.lx.x, this.lx.z)), this.lx.z, Math.hypot(this.lx.x - p.x, this.lx.z - p.z), !!to);
    this.chests.forEach(c => { if (c.visible && c.open != null) { c.open = Math.min(1, c.open + dt * 1.1); const k = 1 - Math.pow(1 - c.open, 3); c.position.y = c.y0 - 0.5 * (1 - Math.min(1, k * 1.5)); c.lid.rotation.x = -1.9 * clamp(k * 1.6 - 0.6, 0, 1); } });
    if (!on || !g.playing()) return;
    if (on.id === 'mum') {
      for (const q of on.list) if (!q.got) { q.m.rotation.y += dt * 0.5; if (Math.hypot(q.x - p.x, q.z - p.z) < 1.15 && Math.abs(q.y + 0.1 - p.y) < 1.1) { q.got = true; q.m.visible = false; on.done++; g.snd.clam(on.done % 6); g.parts.sparkle(q.x, q.y + 0.2, q.z, 12); if (on.done === on.n) g.alert('That\'s enough for supper! Take them home to Mum.'); } }
      if (on.done >= on.n && Math.hypot(p.x - g.den.x, p.z - g.den.z) < 8) this.win();
    } else if (on.id === 'dad') {
      if (on.done) { on.t += dt; if (on.t > on.limit) { this.lose('Time\'s up! So close. Talk to Dad to try again.'); return; } }
      on.list.forEach((q, i) => { const next = i === on.done; q.m.visible = i >= on.done; q.m.material.emissiveIntensity += ((next ? 0.75 + 0.35 * Math.sin(this.t * 6) : 0.05) - q.m.material.emissiveIntensity) * damp(8, dt); q.m.position.y = q.y + (q.y > 0 ? Math.sin(this.t * 1.3 + i) * 0.12 : 0); });
      const q = on.list[on.done]; if (Math.hypot(q.x - p.x, q.z - p.z) < 1.9 && Math.abs(p.y + 0.15 - q.y) < 1.9) { on.done++; g.snd.clam(on.done % 6); g.parts.sparkle(q.x, Math.max(q.y, p.y) + 0.3, q.z, 20, true); if (on.done === 1) g.alert('Go! Swim fast!'); if (on.done >= on.n) this.win(); }
    } else if (on.id === 'willow' && !on.wait) {
      const [f, d] = this.nearest(on.list.filter(q => q.status === 'hide')); on.t -= dt; if (f && d < 60 && on.t < 0) { on.t = clamp(d * 0.12, 1.6, 7); g.snd.giggle(clamp(1.2 - d / 60, 0.15, 1), 1.35 - f.size * 0.4); }
    } else if (on.id === 'finn') {
      const q = on.list[on.done], [, h] = this.warmth(Math.hypot(q.x - p.x, q.z - p.z)); if (h > (on.heat ?? 0) && h > 2) g.snd.bubble(); on.heat = h;
      if (on.dig) { on.dig += dt; if (Math.random() < dt * 22) g.parts.dust(q.x, q.y + 0.1, q.z, 5, [0.8, 0.7, 0.5]); if (Math.floor(on.dig * 4) !== Math.floor((on.dig - dt) * 4)) g.snd.step(2.5);
        if (on.dig > 1.3) { const c = this.chests[on.done]; on.dig = 0; on.heat = 0; on.done++; c.visible = true; c.open = 0; c.y0 = q.y; c.position.set(q.x, q.y - 0.5, q.z); c.rotation.y = Math.atan2(p.x - q.x, p.z - q.z); g.snd.gold(); g.parts.sparkle(q.x, q.y + 0.6, q.z, 30, true); if (on.done >= on.n) this.win(); else g.alert(`Treasure! ${on.n - on.done} more to find.`); } }
    }
  }
}
