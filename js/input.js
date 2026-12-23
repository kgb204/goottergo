// Keyboard, mouse (pointer-lock or drag), and on-screen touch controls.
export class Input {
  constructor(view, onPause) {
    this.keys = new Set(); this.look = { x: 0, y: 0, idle: 9 }; this.zoom = 0; this.stick = { x: 0, y: 0 }; this.btn = {}; this.pressed = {}; this.on = false; this.sens = 1;
    const map = { arrowup: 'w', arrowdown: 's', arrowleft: 'a', arrowright: 'd', ' ': 'jump', shift: 'run', c: 'dive', control: 'dive', q: 'dive' };
    const key = e => { const k = e.key.toLowerCase(); return map[k] ?? k; };
    addEventListener('keydown', e => {
      if (e.target.matches?.('input[type=text]')) return;
      const k = key(e);
      if (k === 'escape' || k === 'p') { if (!e.repeat) onPause(); return; }
      if (!this.on) return;
      if (['jump', 'w', 'a', 's', 'd'].includes(k)) e.preventDefault();
      if (!e.repeat) this.pressed[k] = true;
      this.keys.add(k);
    });
    addEventListener('keyup', e => this.keys.delete(key(e)));
    addEventListener('blur', () => { this.keys.clear(); this.btn = {}; });

    const add = (dx, dy, k) => { this.look.x += dx * k * this.sens; this.look.y += dy * k * this.sens; this.look.idle = 0; };
    view.addEventListener('click', () => { if (this.on && !this.touch && !document.pointerLockElement) { try { view.requestPointerLock()?.catch?.(() => {}); } catch { /* dragging still works */ } } });
    document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && this.on && this.locked) onPause(true); this.locked = !!document.pointerLockElement; });
    document.addEventListener('mousemove', e => { if (this.on && !this.touch && (document.pointerLockElement === view || e.buttons)) add(e.movementX, e.movementY, 0.0024); });
    view.addEventListener('wheel', e => { e.preventDefault(); this.zoom += Math.sign(e.deltaY); }, { passive: false });

    // Touch: left half is a floating stick, right half looks around
    const nub = document.getElementById('nub'), base = document.getElementById('stick'), ids = {};
    const T = (e, f) => { for (const t of e.changedTouches) f(t); e.preventDefault(); };
    view.addEventListener('touchstart', e => { this.touch = true; document.body.classList.add('touch'); T(e, t => {
      if (t.clientX < innerWidth * 0.45 && ids.move == null) { ids.move = t.identifier; ids.mx = t.clientX; ids.my = t.clientY; base.style.left = t.clientX + 'px'; base.style.top = t.clientY + 'px'; base.classList.add('on'); }
      else if (ids.look == null) { ids.look = t.identifier; ids.lx = t.clientX; ids.ly = t.clientY; } }); }, { passive: false });
    view.addEventListener('touchmove', e => T(e, t => {
      if (t.identifier === ids.move) { let x = (t.clientX - ids.mx) / 52, y = (t.clientY - ids.my) / 52; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick = { x, y }; nub.style.transform = `translate(${x * 34}px,${y * 34}px)`; }
      if (t.identifier === ids.look) { add(t.clientX - ids.lx, t.clientY - ids.ly, 0.0052); ids.lx = t.clientX; ids.ly = t.clientY; } }), { passive: false });
    const end = e => T(e, t => { if (t.identifier === ids.move) { ids.move = null; this.stick = { x: 0, y: 0 }; nub.style.transform = ''; base.classList.remove('on'); base.style.left = base.style.top = ''; } if (t.identifier === ids.look) ids.look = null; });
    view.addEventListener('touchend', end, { passive: false }); view.addEventListener('touchcancel', end, { passive: false });
    for (const b of document.querySelectorAll('[data-key]')) {
      const k = b.dataset.key;
      b.addEventListener('pointerdown', e => { e.preventDefault(); this.btn[k] = true; this.pressed[k] = true; b.classList.add('down'); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic pointer */ } });
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(n, () => { this.btn[k] = false; b.classList.remove('down'); });
    }
    if (matchMedia('(pointer: coarse)').matches) { this.touch = true; document.body.classList.add('touch'); }
  }
  held(k) { return this.keys.has(k) || !!this.btn[k]; }
  take(k) { const v = this.pressed[k]; this.pressed[k] = false; return !!v; }
  move() {
    let x = (this.held('d') ? 1 : 0) - (this.held('a') ? 1 : 0) + this.stick.x, y = (this.held('w') ? 1 : 0) - (this.held('s') ? 1 : 0) - this.stick.y; const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; } return l < 0.12 ? { x: 0, y: 0, l: 0 } : { x, y, l: Math.min(1, l) };
  }
  enable(on) { this.on = on; this.keys.clear(); this.btn = {}; this.pressed = {}; if (!on && document.pointerLockElement) { this.locked = false; document.exitPointerLock(); } }
}
