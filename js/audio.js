// All sound is synthesised: music (the original game's five melodies, re-voiced),
// effects, and an ambient bed of surf, wind, birds and crickets.
let ac = null, master, music, sfx, amb, wetBus, tone, surf, wind, deep;
const vol = { music: 0.7, sfx: 0.8 };

const midi = m => 440 * Math.pow(2, (m - 69) / 12);
const TRACKS = {
  day:    { bpm: 92, voice: 'pluck', chords: [[48, 55, 64], [45, 52, 60], [41, 48, 57], [43, 50, 59]], melody: [[64,1],[67,1],[69,1],[67,1],[72,2],[69,1],[67,1],[64,2],[62,1],[64,1],[60,3],[0,1],[67,1],[69,1],[72,1],[69,1],[74,2],[72,1],[69,1],[67,2],[64,1],[62,1],[60,3],[0,5]] },
  sunset: { bpm: 78, voice: 'flute', chords: [[45, 52, 60], [41, 48, 57], [43, 50, 59], [45, 52, 60]], melody: [[57,2],[60,1],[62,1],[64,3],[62,1],[60,2],[62,1],[60,1],[57,3],[0,1],[64,2],[67,1],[69,1],[67,3],[64,1],[62,2],[60,1],[62,1],[57,4],[0,4]] },
  forest: { bpm: 100, voice: 'pluck', chords: [[43, 50, 59], [38, 50, 57], [40, 47, 55], [43, 50, 59]], melody: [[67,.5],[71,.5],[74,1],[76,2],[74,1],[71,1],[69,2],[67,.5],[69,.5],[71,1],[74,2],[71,1],[69,1],[67,2],[0,4]] },
  dusk:   { bpm: 70, voice: 'flute', chords: [[40, 47, 55], [36, 48, 55], [38, 50, 57], [40, 47, 55]], melody: [[64,2],[67,2],[71,3],[69,1],[67,2],[64,2],[62,2],[64,3],[0,3],[67,2],[69,2],[74,3],[71,1],[69,2],[67,2],[64,2],[62,3],[0,4]] },
  night:  { bpm: 60, voice: 'bell', chords: [[45, 52, 57], [41, 48, 57], [43, 50, 55], [45, 52, 57]], melody: [[57,2],[64,2],[62,2],[60,2],[57,4],[0,2],[60,2],[64,2],[62,2],[59,2],[57,4],[0,4]] },
  deep:   { bpm: 54, voice: 'bell', chords: [[40, 47, 54], [43, 50, 57], [38, 45, 52], [40, 47, 54]], melody: [[71,3],[0,1],[74,2],[66,4],[0,2],[69,3],[67,1],[62,4],[0,6]] },
};

function noiseBuf(sec, brown) {
  const b = ac.createBuffer(1, ac.sampleRate * sec, ac.sampleRate), d = b.getChannelData(0); let l = 0;
  for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; l = brown ? (l + 0.03 * w) / 1.03 : w; d[i] = brown ? l * 3 : w; }
  const f = Math.floor(ac.sampleRate * 0.4); for (let i = 0; i < f; i++) { const t = i / f; d[i] = d[i] * t + d[d.length - f + i] * (1 - t); }
  return b;
}
const G = (v, to) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; };

export function start() {
  if (ac) { ac.resume(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  const comp = ac.createDynamicsCompressor(); comp.connect(ac.destination); master = G(0.9, comp);
  tone = ac.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 18000; tone.connect(master);
  music = G(vol.music, tone); sfx = G(vol.sfx, master); amb = G(vol.sfx, master);
  const conv = ac.createConvolver(), n = ac.sampleRate * 2.6, ir = ac.createBuffer(2, n, ac.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2.8); }
  conv.buffer = ir; conv.connect(G(0.30, music)); wetBus = G(1, conv);
  const loop = (buf, type, freq, q = 0.5) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q; const g = G(0, amb); s.connect(f); f.connect(g); s.start(); return { g, f }; };
  const w = noiseBuf(5, false), br = noiseBuf(6, true);
  surf = loop(w, 'lowpass', 650); wind = loop(w, 'bandpass', 420, 0.7); deep = loop(br, 'lowpass', 210);
  const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.13; lg.gain.value = 320; lfo.connect(lg); lg.connect(surf.f.frequency); lfo.start();
  setInterval(schedule, 200);
}
export function setVolume(k, v) { vol[k] = v; if (!ac) return; const t = ac.currentTime; if (k === 'music') music.gain.setTargetAtTime(v, t, 0.1); else { sfx.gain.setTargetAtTime(v, t, 0.1); amb.gain.setTargetAtTime(v, t, 0.1); } }
export function suspend(on) { if (ac) on ? ac.suspend() : ac.resume(); }

function voice(type, m, t, dur, v) {
  if (!m) return;
  const g = ac.createGain(); g.connect(bus);
  const o = (wave, mul, amp, cents = 0) => { const s = ac.createOscillator(); s.type = wave; s.frequency.value = midi(m) * mul; s.detune.value = cents; s.connect(G(amp, g)); s.start(t); s.stop(t + dur + 1.6); };
  const e = g.gain; e.setValueAtTime(0, t);
  if (type === 'pluck') { o('triangle', 1, 0.8); o('sine', 2, 0.25); o('triangle', 1, 0.4, 6); e.linearRampToValueAtTime(v, t + 0.008); e.exponentialRampToValueAtTime(0.0008, t + dur + 0.9); }
  else if (type === 'flute') { o('sine', 1, 0.8); o('triangle', 1, 0.28, 5); o('sine', 3, 0.05); e.linearRampToValueAtTime(v * 0.8, t + 0.09); e.setValueAtTime(v * 0.8, t + dur * 0.75); e.linearRampToValueAtTime(0.0001, t + dur + 0.35); }
  else if (type === 'bell') { o('sine', 1, 0.7); o('sine', 2.76, 0.12); o('sine', 2, 0.2, 4); e.linearRampToValueAtTime(v * 0.9, t + 0.01); e.exponentialRampToValueAtTime(0.0008, t + dur + 1.4); }
  else { o('sine', 1, 0.6); o('triangle', 1, 0.25, -7); o('triangle', 1, 0.25, 7); e.linearRampToValueAtTime(v, t + dur * 0.35); e.linearRampToValueAtTime(0.0001, t + dur + 1.2); }
}
let cur = null, want = 'day', mp = 0, mt = 0, cp = 0, ct = 0;
export function setMood(m) { want = m; }

// ── Danger. Level 1: something is stalking you (a creeping bass and a heartbeat). Level 2: it is
// attacking (fast, with drums and stabbing strings). It cuts in at once instead of waiting for the
// tune to finish, and afterwards the tune carries on from where it was.
let bus = null, danger = 0, playing = 0, away = null, dt0 = 0, dn = 0;
export function setDanger(n) { danger = n; if (ac && (n > 0) !== (playing > 0)) schedule(); }
export const nowPlaying = () => (playing ? `danger ${playing}` : cur);
function newBus(fadeIn, fadeOut, loud = 1) {
  const t = ac.currentTime, old = bus; bus = G(0, music); bus.connect(wetBus); bus.gain.setValueAtTime(0, t); bus.gain.linearRampToValueAtTime(loud, t + fadeIn); bus.loud = loud;
  if (old) { old.gain.cancelScheduledValues(t); old.gain.setValueAtTime(old.loud, t); old.gain.linearRampToValueAtTime(0, t + fadeOut); setTimeout(() => old.disconnect(), (fadeOut + 0.2) * 1000); }
}
function saw(m, t, dur, v, cut) {
  const g = ac.createGain(), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(cut, t); f.frequency.exponentialRampToValueAtTime(cut * 0.4, t + dur); f.connect(g); g.connect(bus);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
  for (const c of [-9, 9]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = midi(m); o.detune.value = c; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
}
function drum(f, t, dur, v) {
  const o = ac.createOscillator(), g = ac.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(f * 2.2, t); o.frequency.exponentialRampToValueAtTime(f, t + 0.07); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur); o.connect(g); g.connect(bus); o.start(t); o.stop(t + dur + 0.02);
}
const CREEP = [38, 0, 38, 39, 0, 0, 38, 0, 38, 0, 38, 41, 0, 39, 0, 0], RUN = [38, 38, 39, 38, 44, 38, 39, 38, 38, 38, 39, 38, 45, 44, 41, 39];
function dangerBeat() {
  const i = dn % 16, t = dt0, bar = Math.floor(dn / 16) % 4;
  if (playing === 1) {
    const len = 0.27, n = CREEP[i]; if (n) { saw(n, t, 0.42, 0.070, 700); saw(n + 12, t, 0.36, 0.075, 1500); }
    if (i % 8 === 0) { drum(62, t, 0.24, 0.26); drum(56, t + 0.20, 0.26, 0.18); }                 // heartbeat
    if (i === 0 && bar % 2) for (const m of [74, 75]) voice('pad', m, t, 2.6, 0.075); dt0 += len;
  } else {
    const len = 60 / 148 / 2, n = RUN[i]; saw(n, t, 0.20, 0.10, 1200); saw(n + 12, t, 0.18, 0.13, 2400); saw(n + 24, t, 0.13, 0.05, 3200);
    if (i % 4 === 0) drum(66, t, 0.26, 0.36); if (i % 8 === 6 || i === 15) drum(98, t, 0.18, 0.28); if (i === 11 || i === 14) drum(146, t, 0.14, 0.24);
    if (i === 0 || i === 6 || (bar === 3 && i === 12)) for (const m of bar % 2 ? [63, 69, 74] : [62, 68, 75]) saw(m, t, 0.36, 0.115, 4200);   // strings
    if (bar >= 2) saw(i % 2 ? 87 : 86, t, 0.12, 0.040, 6000); dt0 += len;                                                                   // nervous trill
  }
  dn++;
}
function schedule() {
  if (!ac || ac.state !== 'running') return;
  const now = ac.currentTime; if (!bus) newBus(0.05, 0);
  if (danger && !playing) { away = cur && { mp, cp, m: mt - now, c: ct - now }; playing = danger; newBus(0.02, 0.35, 1.4); dt0 = now + 0.05; dn = 0; }
  else if (!danger && playing) { playing = 0; newBus(1.4, 1.2); if (away) { mp = away.mp; cp = away.cp; mt = now + 0.5 + Math.max(0, away.m); ct = now + 0.5 + Math.max(0, away.c); } }
  if (playing) { if (danger !== playing && dn % 4 === 0) { playing = danger; dn = 0; } if (dt0 < now - 0.5) dt0 = now + 0.05; while (dt0 < now + 0.45) { dangerBeat(); if (danger !== playing && dn % 4 === 0) { playing = danger; dn = 0; } } return; }
  // Change track at a phrase boundary, or right away for a new place after a pause
  if (!cur || (cur !== want && mp === 0)) { cur = want; mp = cp = 0; mt = ct = Math.max(now + 0.3, mt + 0.6); }
  const tr = TRACKS[cur], spb = 60 / tr.bpm;
  if (mt < now - 1) { mt = ct = now + 0.1; }
  while (mt < now + 0.9) { const [n, b] = tr.melody[mp]; voice(tr.voice, n, mt, b * spb, 0.12); mt += b * spb; mp = (mp + 1) % tr.melody.length; if (mp === 0 && cur !== want) return; }
  while (ct < now + 0.9) { for (const n of tr.chords[cp]) voice('pad', n, ct, 4 * spb, 0.030); voice('pluck', tr.chords[cp][0], ct, spb, 0.06); voice('pluck', tr.chords[cp][1], ct + 2 * spb, spb, 0.045); ct += 4 * spb; cp = (cp + 1) % tr.chords.length; }
}

// Called every frame with { shore, wind, under, forest, night }
let nextBird = 0;
export function ambient(a) {
  if (!ac) return; const t = ac.currentTime, set = (p, v) => p.setTargetAtTime(v, t, 0.35);
  set(surf.g.gain, a.under ? 0 : a.shore * 0.13); set(wind.g.gain, a.under ? 0 : 0.012 + a.wind * 0.05); set(deep.g.gain, a.under ? 0.42 : 0); set(tone.frequency, a.under ? 900 : 18000);
  if (t > nextBird && !a.under) {
    nextBird = t + 0.6 + Math.random() * (a.forest > 0.3 ? 2.5 : 6);
    if (a.night > 0.6) { if (a.shore < 0.7) for (let i = 0; i < 4; i++) beep(4300 + Math.random() * 200, 'sine', 0.035, 0.012, null, i * 0.07, amb); }
    else if (a.forest > 0.25) { const f = 2300 + Math.random() * 1900, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) beep(f * (1 + Math.random() * 0.12), 'sine', 0.09, 0.022 * a.forest + 0.008, f * (0.8 + Math.random() * 0.5), i * 0.13, amb); }
    else if (a.shore > 0.3 && Math.random() < 0.5) for (let i = 0; i < 3; i++) beep(1250 - i * 60, 'sawtooth', 0.22, 0.010, 820, i * 0.3, amb);
  }
}

function beep(f, type, dur, v, f2, delay = 0, to = sfx) {
  if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); o.connect(g); g.connect(to); o.start(t); o.stop(t + dur + 0.02);
}
let hiss = null;
function burst(freq, q, dur, v, f2, type = 'bandpass') {
  if (!ac) return; hiss ??= noiseBuf(1.5, false); const t = ac.currentTime, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = hiss; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(freq, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
  g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0005, t + dur); s.connect(f); f.connect(g); g.connect(sfx); s.start(t, Math.random() * 0.5); s.stop(t + dur);
}
export const fx = {
  jump: () => beep(300, 'sine', 0.16, 0.12, 560),
  step: (k = 1) => burst(900 + Math.random() * 500, 0.8, 0.06, 0.035 * k),
  splash: k => { burst(1600, 0.4, 0.55, 0.28 * k, 380); burst(420, 0.6, 0.35, 0.22 * k, 160); },
  paddle: () => burst(700, 0.7, 0.22, 0.035, 330),
  clam: n => { const s = [72, 74, 76, 79, 81, 84][Math.min(n, 5)]; beep(midi(s), 'triangle', 0.22, 0.16); beep(midi(s + 7), 'sine', 0.4, 0.10, null, 0.07); },
  gold: () => [72, 76, 79, 84, 88].forEach((n, i) => beep(midi(n), 'triangle', 0.5, 0.13, null, i * 0.08)),
  heart: () => { beep(660, 'sine', 0.25, 0.16, 880); beep(990, 'sine', 0.35, 0.10, null, 0.12); },
  hit: () => { beep(190, 'sawtooth', 0.28, 0.16, 70); burst(300, 0.7, 0.25, 0.3, 90); },
  bonk: () => { beep(520, 'square', 0.08, 0.07, 220); beep(780, 'triangle', 0.14, 0.12, 1100, 0.06); },
  shark: () => { for (let i = 0; i < 4; i++) beep(i % 2 ? 58 : 55, 'triangle', 0.32, 0.4, null, i * 0.38); },
  eagle: () => { beep(2600, 'sawtooth', 0.5, 0.045, 1500); beep(2350, 'sawtooth', 0.4, 0.035, 1400, 0.42); },
  snarl: () => { burst(330, 1.6, 0.35, 0.16, 190); beep(130, 'sawtooth', 0.35, 0.06, 88); },
  chomp: () => { burst(1900, 1.5, 0.05, 0.40, 700); burst(240, 0.8, 0.22, 0.45, 80); beep(120, 'square', 0.12, 0.14, 48); },
  bear: () => { beep(82, 'sawtooth', 0.9, 0.10, 58); burst(210, 1.2, 0.85, 0.16, 110); },
  wolf: () => [0, 0.55, 1.3].forEach((d, i) => { beep(310 + i * 38, 'sine', 0.55, 0.045, 520 + i * 30, d); beep(520 + i * 30, 'sine', 1.7, 0.050, 400 + i * 25, d + 0.5); }),
  orca: () => { beep(900, 'sine', 0.35, 0.040, 1900); beep(1900, 'sine', 0.45, 0.035, 1250, 0.36); beep(1300, 'triangle', 0.5, 0.020, 2300, 0.95); },
  found: () => [60, 64, 67, 72, 76, 79].forEach((n, i) => { beep(midi(n), 'triangle', 0.7, 0.13, null, i * 0.11); beep(midi(n + 12), 'sine', 0.8, 0.06, null, i * 0.11 + 0.03); }),
  squeak: (p = 1) => { beep(1150 * p, 'sine', 0.13, 0.10, 1750 * p); beep(1350 * p, 'sine', 0.18, 0.09, 1050 * p, 0.17); },
  bubble: () => beep(300 + Math.random() * 300, 'sine', 0.09, 0.035, 900),
  giggle: (v = 1, p = 1) => [0, 0.11, 0.22, 0.35].forEach((d, i) => beep((1250 - i * 90) * p, 'sine', 0.09, 0.09 * v, (1600 - i * 120) * p, d)),
  lullaby: () => [67, 64, 67, 0, 67, 64, 67, 0, 64, 67, 72, 71, 69, 69, 67].forEach((n, i) => { if (n) { beep(midi(n), 'sine', 0.62, 0.10, null, i * 0.34); beep(midi(n - 12), 'triangle', 0.7, 0.035, null, i * 0.34 + 0.02); } }),
  coins: () => [0, 0.07, 0.15].forEach((d, i) => beep([1568, 1976, 2637][i], 'triangle', 0.18, 0.09, null, d)),
  gulp: () => { beep(260, 'sine', 0.12, 0.16, 420); beep(300, 'sine', 0.14, 0.16, 520, 0.15); },
  nope: () => beep(220, 'triangle', 0.22, 0.12, 165),
  click: () => beep(620, 'triangle', 0.06, 0.08, 780),
};
