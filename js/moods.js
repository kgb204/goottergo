// Who everybody is, and how they are feeling. Each otter has habits of its own, wants different
// things from time to time, and shows it with its face, its hands and a bubble over its head.
// Nothing bad happens to an otter that is left alone: after a while the feeling passes.
import * as T from '../vendor/three.bundle.min.js?v=11';
import { U } from './shared.js?v=11';
import { clamp, damp } from './noise.js?v=11';
import * as W from './world.js?v=11';

// Icons, on a 24 by 24 grid: [path, fill, stroke, stroke width]
export const ICONS = {
  hungry: [['M2.500 12c3.500-5.500 10-6.500 14.500-1.600L21.500 6.500v11L17 13.600C12.500 18.500 6 17.500 2.500 12Z', '#4aa3c7'], ['M6.300 11.200a1.100 1.100 0 1 0 2.200 0a1.100 1.100 0 1 0-2.200 0Z', '#10303c'], ['M11.500 9.500c1.400 1.600 1.400 3.500 0 5', null, '#10303c', 1.2]],
  sleepy: [['M3.500 5h7L3.500 14h7', null, '#5a6fb8', 2.4], ['M13.500 11h6.500L13.500 19.500h6.500', null, '#5a6fb8', 2.4]],
  lonely: [['M12 20.500C5 15 2.500 11.700 2.500 8 2.500 5.200 4.600 3.400 7 3.400c2.100 0 4 1.200 5 3.300 1-2.100 2.900-3.300 5-3.300 2.400 0 4.500 1.800 4.500 4.600 0 3.700-2.500 7-9.500 12.500Z', '#e8517a']],
  bored: [['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0Z', '#fff4dc', '#c9583f', 1.3], ['M12 3c-4.500 5-4.500 13 0 18a9 9 0 0 1 0-18Z', '#e8624a'], ['M12 3c4.500 5 4.500 13 0 18a9 9 0 0 0 0-18Z', '#3f9fc0']],
  scared: [['M10 3h4.500l-1 11h-2.500Z', '#e0483a'], ['M10.300 18.500a1.900 1.900 0 1 0 3.800 0a1.900 1.900 0 1 0-3.800 0Z', '#e0483a']],
  happy: [['M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0Z', '#ffc93c', '#c98a12', 1.2], ['M7.300 9.700a1.300 1.300 0 1 0 2.600 0a1.300 1.300 0 1 0-2.600 0ZM14.100 9.700a1.300 1.300 0 1 0 2.600 0a1.300 1.300 0 1 0-2.600 0Z', '#4a3208'], ['M7.500 13.500c1.800 4 7.200 4 9 0', null, '#4a3208', 1.7]],
};
export function iconSvg(k) { return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k].map(([d, f, s, w]) => `<path d="${d}" fill="${f ?? 'none'}"${s ? ` stroke="${s}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"` : ''}/>`).join('')}</svg>`; }
function bubbleMap(k) {
  const c = document.createElement('canvas'), n = 160; c.width = c.height = n; const g = c.getContext('2d');
  g.fillStyle = '#ffffff'; g.strokeStyle = 'rgba(30,50,60,.55)'; g.lineWidth = 5; g.beginPath(); g.ellipse(80, 66, 66, 58, 0, 0.62 * Math.PI, 2.38 * Math.PI); g.lineTo(80, 152); g.closePath(); g.fill(); g.stroke();
  g.translate(37, 23); g.scale(3.6, 3.6); g.lineCap = g.lineJoin = 'round'; for (const [d, f, s, w] of ICONS[k]) { const p = new Path2D(d); if (f) { g.fillStyle = f; g.fill(p); } if (s) { g.strokeStyle = s; g.lineWidth = w; g.stroke(p); } }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; return t;
}

// habits: what they do with their hands when all is well. wants: how often they wish for each thing.
// danger: face and gesture when something is hunting you. pace: how fast they potter about, rove: how often.
export const WHO = {
  mum: { habits: ['clasp', 'groom', 'rest', 'wave', 'scout'], wants: { lonely: 3, hungry: 1, sleepy: 1 }, danger: ['scared', 'clasp'], lost: ['sad', 'scout'], joy: 'clasp', pace: 1.5, rove: 14, bed: 0.75 },
  dad: { habits: ['belly', 'hips', 'laugh', 'stretch', 'rest'], wants: { hungry: 3, bored: 1, sleepy: 1 }, danger: ['brave', 'hips'], lost: ['calm', 'rest'], joy: 'laugh', pace: 1.2, rove: 18, bed: 0.70 },
  willow: { habits: ['scout', 'hips', 'stretch', 'cheer', 'rest'], wants: { bored: 3, hungry: 1.5 }, danger: ['brave', 'scout'], lost: ['brave', 'scout'], joy: 'cheer', pace: 3.3, rove: 7, bed: 0.90, hops: 0.16 },
  finn: { habits: ['salute', 'clap', 'cheer', 'think', 'scout'], wants: { bored: 2, hungry: 1, lonely: 1 }, danger: ['scared', 'shiver'], lost: ['sad', 'shy'], joy: 'clap', pace: 3.7, rove: 5, bed: 0.97, hops: 0.30, dark: true },
  grandpa: { habits: ['nod', 'think', 'nod', 'belly', 'rest'], wants: { sleepy: 3, lonely: 1.5, hungry: 1 }, danger: ['cross', 'hips'], lost: ['sleepy', 'nod'], joy: 'laugh', pace: 0.85, rove: 26, bed: 0.35, faces: { calm: 'sleepy' } },
  pup: { habits: ['shy', 'clap', 'wave', 'shy', 'cheer'], wants: {}, danger: ['scared', 'shiver'], lost: ['sad', 'shiver'], joy: 'cheer', pace: 2.4, rove: 9, bed: 0.55, hops: 0.12 },
};
const who = f => WHO[f.id] ?? WHO.pup;

// What a wish looks like, and what the player can do about it
const WISH = {
  hungry: { face: 'hungry', gest: 'belly', act: f => `Give ${f.name} a clam` }, sleepy: { face: 'sleepy', gest: 'nod', act: f => `Sing to ${f.name}` }, lonely: { face: 'sad', gest: 'droop', act: f => `Hug ${f.name}` },
  bored: { face: 'cheeky', gest: 'clap', act: f => `Tickle ${f.name}` }, scared: { face: 'scared', gest: 'shiver', act: f => `Comfort ${f.name}` },
};
const SAY = {
  mum: {
    hungry: n => `Oh, thank you, ${n}! I was so busy feeding everyone else that I forgot about me.`, sleepy: () => 'What a lovely song. I\'ll just rest my eyes for a minute.', lonely: n => `Come here, ${n}. That was just the hug I needed.`, bored: () => 'Hee hee! Stop it, that tickles!',
    chat: [n => `Have you had enough to eat, ${n}? You look thin.`, () => 'One, two, three, four, five. Good, everybody is here. I do like to count.', n => `Your ears are full of sand, ${n}. Hold still a moment.`, () => 'If you see a shark, swim for the shallows. Promise me.'], night: () => 'It\'s late, my love. The stars are out.',
  },
  dad: {
    hungry: () => 'A clam! You\'re my favourite. Don\'t tell the others.', sleepy: () => 'I\'m not tired at all. I\'m just going to lie down and, and... zzz.', lonely: () => 'Group hug! Well, just two of us. Still counts.', bored: () => 'Ha ha ha! Not the belly! Anything but the belly!',
    chat: [() => 'Why did the clam blush? Because the sea weed! Ha ha ha!', () => 'What do otters say on the phone? Shello!', () => 'I once ate forty clams in one go. Then I had to lie down for two days.', n => `Hey ${n}, what's brown and sticky? A stick! Ha!`], night: () => 'What do you call a sleeping otter? Snot awake! No, wait. I\'ll work on that one.',
  },
  willow: {
    hungry: () => 'Thanks! I need energy. I\'m going to swim all the way round the island tomorrow.', sleepy: () => 'I don\'t need a nap! Well, maybe a tiny one.', lonely: () => 'Okay, one hug. A quick one. Actually, make it a long one.', bored: () => 'Ha! No fair! You\'re quick, but I\'m quicker!',
    chat: [() => 'I bet I can hold my breath longer than you can.', () => 'I climbed the lighthouse again. You can see the whole world from up there!', n => `Race you to the water, ${n}! Ready, steady... I already won.`, () => 'I\'m not scared of bears. I just run away from them very bravely.'], night: () => 'Shh. I\'m keeping watch tonight.',
  },
  finn: {
    hungry: n => `Food for the crew! Thank you, Captain ${n}!`, sleepy: () => 'Even pirates need a nap. Aye, aye.', lonely: () => 'Squeeze me tighter, Captain! Tighter! Too tight!', bored: () => 'Hee hee hee! Mercy, Captain! I give up!', scared: () => 'I thought I saw a sea monster. It was only my tail. Thank you for staying with me.',
    chat: [() => 'Arr! There\'s gold under this beach. I can smell it. Or maybe that\'s Dad.', n => `Captain ${n}! Nothing to report, Captain!`, () => 'When I grow up I\'m going to have a ship, a hat and a parrot. Or a puffin.', () => 'I named a crab Kevin. He pinched me. We\'re still friends.'], night: () => 'It\'s very dark, isn\'t it? I\'m not scared. Will you stay here, though?',
  },
  grandpa: {
    hungry: () => 'Ah, a soft one. Very kind. My teeth aren\'t what they were.', sleepy: () => 'My mother used to sing that one. Goodnight, little one.', lonely: n => `You're a good otter, ${n}. This old heart feels ten years younger.`, bored: () => 'Ho ho! Careful with these old ribs!',
    chat: [() => 'Hmm? What? I wasn\'t asleep. I was listening to the sea.', () => 'When I was a pup, the clams were as big as boats. Or perhaps I was very small.', () => 'Red sky at night, otters\' delight. That means a fine day tomorrow.', () => 'The young ones never sit still. Come and sit with me for a while.'], night: () => 'Zzz... hmm? Oh, it\'s you. Is it morning already?',
  },
};
const any = a => a[Math.floor(Math.random() * a.length)], up = (f, k) => f.y + f.size * k;

export class Moods {
  // g: the game's own helpers. player, family, guests, busy(), threat(), purse(), pay(), heal(), say, alert, snd, parts, den, hud(), name(), hero(gesture, face, seconds)
  constructor(scene, g) {
    this.g = g; this.scene = scene; this.maps = {}; this.t = 0; this.cheered = 0; for (const f of g.family) this.join(f);
  }
  join(f) {
    const mat = new T.SpriteMaterial({ transparent: false, alphaTest: 0.5, alphaToCoverage: true, fog: false }), s = new T.Sprite(mat); s.center.set(0.5, 0.05); s.visible = false; s.renderOrder = 5; this.scene.add(s);
    f.m = { wish: null, age: 0, next: 45 + Math.random() * 90, joy: 0, nap: 0, eat: 0, habit: 'rest', ht: Math.random() * 4, bubble: s, show: 0, icon: null, rove: 4 + Math.random() * 12, spot: null, hop: 0, hv: 0, line: Math.floor(Math.random() * 4) };
  }
  reset() { for (const f of [...this.g.family, ...this.g.guests]) if (f.m) Object.assign(f.m, { wish: null, joy: 0, nap: 0, eat: 0, next: 45 + Math.random() * 90, spot: null, show: 0, hop: 0, hv: 0 }); }
  icon(f) { return f.m?.wish ?? null; }

  // Now and then somebody wishes for something. Never more than two at once, and never in the middle of a game or a chase
  wishes(dt, f) {
    const m = f.m, w = who(f), { g } = this, here = f.status === 'with' || f.status === 'home';
    if (m.wish) { m.age += dt; if (!here || m.age > 170) { m.wish = null; m.next = 60 + Math.random() * 90; g.hud(); } return; }
    if (!here || f.guest || g.busy() || m.joy > 0 || m.nap > 0) return; m.next -= dt; if (m.next > 0) return;
    if (g.family.filter(q => q.m.wish).length >= 2) { m.next = 15; return; }
    const night = U.uNight.value > 0.6, bag = Object.entries(w.wants).map(([k, v]) => [k, k === 'sleepy' && night ? v * 2 : k === 'bored' && night ? 0 : v]); if (w.dark && night) bag.push(['scared', 5]);
    let r = Math.random() * bag.reduce((a, b) => a + b[1], 0); for (const [k, v] of bag) if ((r -= v) <= 0) { this.wish(f, k); break; }
  }
  wish(f, k) { f.m.wish = k; f.m.age = 0; f.m.spot = null; this.g.hud(); this.g.wished(f, k); }

  // What the player could do for this otter right now, for the action button
  offer(f) {
    const { g } = this, k = f.m?.wish; if (!k || (k === 'hungry' && g.purse() < 1)) return null;
    return { text: WISH[k].act(f), go: () => this.help(f) };
  }
  help(f) {
    const { g } = this, m = f.m, k = m.wish, voice = 1.2 - f.size * 0.3; if (!k) return; m.wish = null; m.next = 100 + Math.random() * 120; m.joy = 7; m.spot = null; g.say(f.name, SAY[f.id][k](g.name()));
    if (k === 'hungry') { g.pay(1); m.eat = 3.2; g.snd.gulp(); } else if (k === 'sleepy') { m.nap = 45; m.joy = 0; g.snd.lullaby(); g.hero('clasp', 'happy', 5); } else if (k === 'bored') { g.snd.giggle(1, voice); g.hero('clap', 'laugh', 4); } else { g.snd.heart(); g.hero('clasp', 'happy', 4); }
    for (let i = 0; i < 14; i++) g.parts.add({ x: f.x + (Math.random() - 0.5) * 0.7, y: up(f, 0.5) + Math.random() * 0.4, z: f.z + (Math.random() - 0.5) * 0.7, vy: 0.5 + Math.random() * 0.6, life: 1.6, size: 0.10, kind: 2, r: 1.7, gr: 0.5, b: 0.75 });
    g.heal(1); g.hud(); if (++this.cheered % 5 === 0) g.thanks();
  }
  // A few words when there is nothing else to do
  chat(f) {
    const { g } = this, s = SAY[f.id], m = f.m, k = m.wish; m.joy = Math.max(m.joy, 3); m.nap = 0;
    g.say(f.name, k === 'hungry' ? 'My tummy is rumbling. Could you bring me a clam?' : U.uNight.value > 0.6 && Math.random() < 0.4 ? s.night(g.name()) : s.chat[m.line++ % s.chat.length](g.name())); g.hero('wave', 'happy', 2.5);
  }

  // Where an otter that lives at home would like to be. Everyone potters about the cove at their own speed
  rove(dt, f) {
    const m = f.m, w = who(f), { g } = this, p = g.player, near = Math.hypot(p.x - f.x, p.z - f.z) < 3; if (g.busy() || m.wish || near || m.nap > 0 || m.sleeping) { if (g.busy()) m.spot = null; return near ? null : m.spot && !m.wish && !m.nap && !m.sleeping ? m.spot : null; }
    if ((m.rove -= dt) > 0) return m.spot; m.rove = w.rove * (0.6 + Math.random() * 0.8);
    for (let i = 0; i < 12; i++) {
      const a = -0.5 + Math.random() * 2.3, r = 2.7 + Math.random() * 3.6, x = g.den.x + Math.sin(a) * r, z = g.den.z + Math.cos(a) * r; if (W.heightAt(x, z) < 1.1 || [...g.family, ...g.guests].some(q => q !== f && q.m && Math.hypot((q.m.spot?.x ?? q.x) - x, (q.m.spot?.z ?? q.z) - z) < 1.4)) continue;
      // The way there has to be free of posts and logs. Low rocks are fine to climb over, but not to stop on
      const n = Math.ceil(Math.hypot(x - f.x, z - f.z) / 0.2); let ok = Math.abs(W.surfaceAt(x, z) - W.heightAt(x, z)) < 0.05, h = W.surfaceAt(f.x, f.z);
      for (let k = 1; k <= n && ok; k++) { const qx = f.x + (x - f.x) * k / n, qz = f.z + (z - f.z) * k / n, y = W.surfaceAt(qx, qz), q = { x: qx, y, z: qz }; W.pushOut(q, 0.25); ok = Math.hypot(q.x - qx, q.z - qz) < 0.01 && Math.abs(y - h) < 0.22 && Math.hypot(qx - g.den.x, qz - g.den.z) > 1.9; h = y; }
      if (ok) { m.spot = { x, z, yaw: Math.atan2(p.x - x, p.z - z) + (Math.random() - 0.5) * 2 }; break; }
    }
    return m.spot;
  }
  pace(f) { return who(f).pace; }

  // Dresses up the animation state: face, hands, sleeping, little hops
  pose(dt, f, s) {
    if (!f.m) this.join(f); const m = f.m, w = who(f), { g } = this, d = Math.hypot(g.player.x - f.x, g.player.z - f.z), home = f.status === 'home', with_ = f.status === 'with', still = s.speed < 0.2, threat = with_ ? g.threat() : 0, night = U.uNight.value;
    this.wishes(dt, f); m.joy -= dt; m.nap -= dt; m.eat -= dt; if ((m.ht -= dt) < 0) { m.habit = any(w.habits); m.ht = m.habit === 'nod' ? 9 : 3.5 + Math.random() * 4; }
    let face = w.faces?.calm ?? 'calm', gest = m.habit, icon = null; m.sleeping = false;
    if (f.status === 'lost') { [face, gest] = w.lost; if (d < 14) { face = 'happy'; gest = 'wave'; } else if (d < 34) icon = 'lonely'; }
    else if (f.status === 'hide') { face = 'cheeky'; gest = 'shy'; }
    else if (threat) { [face, gest] = w.danger; if (face === 'scared') icon = 'scared'; }
    else if (m.joy > 0) { face = m.joy > 3 && w.joy === 'laugh' ? 'laugh' : 'happy'; gest = w.joy; icon = m.joy > 2.5 ? 'happy' : null; }
    else if (m.wish) { ({ face, gest } = WISH[m.wish]); icon = m.wish; }
    else if (home && still && !g.busy() && (m.nap > 0 || (night > w.bed && d > 2.8))) { m.sleeping = true; face = 'asleep'; icon = 'sleepy'; s.lie = 1; s.sit = 0; }
    else if (m.habit === 'nod') { face = 'sleepy'; } else if (m.habit === 'laugh') face = 'laugh'; else if (['cheer', 'clap', 'wave', 'salute'].includes(m.habit)) face = 'happy'; else if (d < 5) face = w.faces?.calm ? 'calm' : 'happy';
    if (m.eat > 0) { s.eat = 1; face = 'happy'; } s.face = s.dance ? 'laugh' : face; s.gest = gest;
    // The lively ones can't walk in a straight line for long
    if (w.hops && !s.swim && s.speed > 1.2 && m.hop <= 0 && Math.random() < dt * w.hops * 2) m.hv = 2.3 + Math.random() * 0.8; if (m.hv || m.hop > 0) { m.hop += m.hv * dt; m.hv -= 9.8 * dt; if (m.hop <= 0) m.hop = m.hv = 0; else { s.air = 1; s.vy = m.hv; } }
    this.bubble(dt, f, s, icon, d);
  }
  bubble(dt, f, s, icon, d) {
    const m = f.m, b = m.bubble, on = !!icon && d < 45 && f.status !== 'gone' && this.g.shown(); if (on && m.show < 0.02 && m.icon !== icon) { m.icon = icon; b.material.map = this.maps[icon] ??= bubbleMap(icon); b.material.needsUpdate = true; }
    m.show += ((on && m.icon === icon ? 1 : 0) - m.show) * damp(on ? 7 : 12, dt); b.visible = m.show > 0.02; if (!b.visible) return; this.t += dt;
    const k = m.show * clamp(0.30 + d * 0.022, 0.34, 1.0), l = 1 - 0.72 * U.uNight.value; b.material.color.setScalar(l * 0.92); b.scale.set(k, k, 1); b.position.set(f.x, up(f, s.lie ? 0.52 : s.swim ? 0.62 : 0.98) + m.hop + 0.02 * Math.sin(this.t * 0.6 + f.size * 40), f.z);
  }
  hide() { for (const f of [...this.g.family, ...this.g.guests]) if (f.m) { f.m.bubble.visible = false; f.m.show = 0; } }
}

// The player's own otter has feelings too
export function heroMood(P, o) {
  if (o.won) return ['dance', 'laugh']; if (P.held > 0 || o.threat > 1) return ['shiver', 'scared']; if (o.act) return o.act; if (P.eat > 0) return ['eat', 'happy']; if (o.hearts <= 1) return ['droop', 'sad']; if (o.threat) return ['scout', 'scared'];
  if (P.turbo > 0) return ['cheer', 'cheeky']; const q = Math.floor(P.idle / 6) % 5; if (P.idle > 45) return ['pillow', 'asleep', true]; if (P.idle > 34 || o.night > 0.8) return [q % 2 ? 'stretch' : 'nod', 'sleepy']; return [['rest', 'groom', 'rest', 'scout', 'wave'][q], P.comboT > 0 ? 'happy' : 'calm'];
}
