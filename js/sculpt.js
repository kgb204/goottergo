// Organic modelling: describe a body as smoothly-blended primitives, extract a
// mesh with surface nets, and derive skin weights from the same primitives.
import * as T from '../vendor/three.bundle.min.js?v=10';

// Primitive: { a:[x,y,z], b:[x,y,z], r1, r2, bone, k, sq:[sx,sy,sz] } — a round cone,
// or an ellipsoid when `e` (radii) is given instead of b.
function dist(p, x, y, z) {
  if (p.chain) return chainDist(p, x, y, z);
  if (p.e) {
    let dx = x - p.a[0], dy = y - p.a[1], dz = z - p.a[2];
    if (p.rx) { const c = Math.cos(p.rx), s = Math.sin(p.rx), t = dy * c - dz * s; dz = dy * s + dz * c; dy = t; }
    const kx = dx / p.e[0], ky = dy / p.e[1], kz = dz / p.e[2], k0 = Math.hypot(kx, ky, kz);
    const k1 = Math.hypot(kx / p.e[0], ky / p.e[1], kz / p.e[2]);
    return k1 < 1e-6 ? -Math.min(...p.e) : k0 * (k0 - 1) / k1;
  }
  const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2];
  const px = x - p.a[0], py = y - p.a[1], pz = z - p.a[2];
  const t = Math.max(0, Math.min(1, (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)));
  const f = p.flat || 1;
  return Math.hypot(px - bx * t, (py - by * t) / f, pz - bz * t) * (f < 1 ? 0.5 + f * 0.5 : 1) - (p.r1 + (p.r2 - p.r1) * t);
}

// A continuous body axis: points are [x, y, z, radius, bone, flatness], splined so
// there are no bulges where segments meet.
function chainPrep(p) {
  const c = p.chain, cr = (a, b, d, e, t) => 0.5 * ((2 * b) + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
  p.pts = [];
  for (let i = 0; i < c.length - 1; i++) for (let s = 0; s < 4; s++) {
    const A = c[Math.max(0, i - 1)], B = c[i], C = c[i + 1], D = c[Math.min(c.length - 1, i + 2)], t = s / 4;
    p.pts.push([0, 1, 2, 3, 5].map(q => cr(A[q], B[q], C[q], D[q], t)).concat(i + t));
  }
  const l = c[c.length - 1]; p.pts.push([l[0], l[1], l[2], l[3], l[5], c.length - 1]);
}
function chainDist(p, x, y, z) {
  const P = p.pts; let best = 1e9, at = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const a = P[i], b = P[i + 1], dy = b[1] - a[1], dz = b[2] - a[2], py = y - a[1], pz = z - a[2];
    let t = (py * dy + pz * dz) / (dy * dy + dz * dz); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const f = a[4] + (b[4] - a[4]) * t, qy = (py - dy * t) / f, qz = pz - dz * t, d = Math.sqrt(x * x + qy * qy + qz * qz) - (a[3] + (b[3] - a[3]) * t);
    if (d < best) { best = d; at = a[5] + (b[5] - a[5]) * t; }
  }
  p.at = at; return best;
}

function field(prims) {
  return (x, y, z) => {
    let d = 1e9;
    for (const p of prims) {
      const e = dist(p, x, y, z), k = p.k ?? 0.03;
      if (p.cut) { const h = Math.max(k - Math.abs(-e - d), 0) / k; d = Math.max(d, -e) + h * h * k * 0.25; continue; }
      const h = Math.max(k - Math.abs(d - e), 0) / k;
      d = Math.min(d, e) - h * h * k * 0.25;
    }
    return d;
  };
}

export function sculpt(prims, cell, { sigma = 0.018, bones = 1 } = {}) {
  for (const p of prims) if (p.chain && !p.pts) chainPrep(p);
  const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const p of prims) if (p.chain) for (const q of p.pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], q[i] - q[3]); hi[i] = Math.max(hi[i], q[i] + q[3]); }
  for (const p of prims) if (!p.cut && !p.chain) for (let i = 0; i < 3; i++) {
    const r = p.e ? Math.max(...p.e) : Math.max(p.r1, p.r2);
    lo[i] = Math.min(lo[i], p.a[i] - r, (p.b || p.a)[i] - r); hi[i] = Math.max(hi[i], p.a[i] + r, (p.b || p.a)[i] + r);
  }
  const pad = cell * 3, o = lo.map(v => v - pad), n = hi.map((v, i) => Math.ceil((v + pad - o[i]) / cell) + 1);
  const f = field(prims), [nx, ny, nz] = n, g = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[(k * ny + j) * nx + i] = f(o[0] + i * cell, o[1] + j * cell, o[2] + k * cell);
  const vid = new Int32Array(nx * ny * nz).fill(-1), pos = [], idx = [];
  const step = [1, nx, nx * ny];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const c = (k * ny + j) * nx + i; let mask = 0;
    for (let q = 0; q < 8; q++) if (g[c + (q & 1) + (q >> 1 & 1) * nx + (q >> 2) * nx * ny] < 0) mask |= 1 << q;
    if (mask === 0 || mask === 255) continue;
    let x = 0, y = 0, z = 0, m = 0;
    for (let q = 0; q < 8; q++) for (const bit of [1, 2, 4]) {
      if (q & bit) continue; const r = q | bit;
      if ((mask >> q & 1) === (mask >> r & 1)) continue;
      const g0 = g[c + (q & 1) + (q >> 1 & 1) * nx + (q >> 2) * nx * ny], g1 = g[c + (r & 1) + (r >> 1 & 1) * nx + (r >> 2) * nx * ny], t = g0 / (g0 - g1);
      x += (q & 1) + (bit === 1 ? t : 0); y += (q >> 1 & 1) + (bit === 2 ? t : 0); z += (q >> 2) + (bit === 4 ? t : 0); m++;
    }
    vid[c] = pos.length / 3; pos.push(o[0] + (i + x / m) * cell, o[1] + (j + y / m) * cell, o[2] + (k + z / m) * cell);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const c = (k * ny + j) * nx + i, s = g[c] < 0;
    for (let ax = 0; ax < 3; ax++) {
      if (s === (g[c + step[ax]] < 0)) continue;
      const u = step[(ax + 1) % 3], v = step[(ax + 2) % 3], a = vid[c - u - v], b = vid[c - v], d = vid[c - u], e = vid[c];
      if (a < 0 || b < 0 || d < 0 || e < 0) continue;
      if (s) idx.push(a, b, d, b, e, d); else idx.push(a, d, b, b, d, e);
    }
  }
  const cnt = pos.length / 3, P = new Float32Array(pos), nor = new Float32Array(cnt * 3), si = new Uint16Array(cnt * 4), sw = new Float32Array(cnt * 4);
  const h = cell * 0.35, w = new Float32Array(bones);
  for (let i = 0; i < cnt; i++) {
    let x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], gx, gy, gz;
    for (let it = 0; it < 3; it++) {   // settle onto the true surface
      gx = f(x + h, y, z) - f(x - h, y, z); gy = f(x, y + h, z) - f(x, y - h, z); gz = f(x, y, z + h) - f(x, y, z - h);
      const l = Math.hypot(gx, gy, gz) || 1; gx /= l; gy /= l; gz /= l;
      const d = Math.max(-cell, Math.min(cell, f(x, y, z))) * 0.8; if (it < 2) { x -= gx * d; y -= gy * d; z -= gz * d; }
    }
    P.set([x, y, z], i * 3); nor.set([gx, gy, gz], i * 3);
    if (bones > 1) {
      w.fill(0);
      for (const p of prims) {
        if (p.chain) { const e = Math.exp(-Math.max(-0.02, dist(p, x, y, z)) / sigma), i0 = Math.min(Math.floor(p.at), p.chain.length - 2); let t = p.at - i0; t = t * t * (3 - 2 * t); w[p.chain[i0][4]] += e * (1 - t); w[p.chain[i0 + 1][4]] += e * t; continue; }
        if (p.cut || p.bone == null) continue;
        const e = Math.exp(-Math.max(-0.02, dist(p, x, y, z)) / sigma);
        if (p.bone2 != null) { // blend along the primitive
          const bx = p.b[0] - p.a[0], by = p.b[1] - p.a[1], bz = p.b[2] - p.a[2];
          let t = ((x - p.a[0]) * bx + (y - p.a[1]) * by + (z - p.a[2]) * bz) / (bx * bx + by * by + bz * bz); t = Math.max(0, Math.min(1, t)); t = t * t * (3 - 2 * t);
          w[p.bone] += e * (1 - t); w[p.bone2] += e * t;
        } else w[p.bone] += e;
      }
      const order = [...w.keys()].sort((a, b) => w[b] - w[a]).slice(0, 4), s = order.reduce((a, b) => a + w[b], 0);
      order.forEach((b, q) => { si[i * 4 + q] = b; sw[i * 4 + q] = w[b] / s; });
    }
  }
  const G = new T.BufferGeometry();
  G.setAttribute('position', new T.BufferAttribute(P, 3)); G.setAttribute('normal', new T.BufferAttribute(nor, 3));
  if (bones > 1) { G.setAttribute('skinIndex', new T.BufferAttribute(si, 4)); G.setAttribute('skinWeight', new T.BufferAttribute(sw, 4)); }
  G.setIndex(cnt > 65535 ? new T.BufferAttribute(new Uint32Array(idx), 1) : new T.BufferAttribute(new Uint16Array(idx), 1));
  return G;
}

// Lofted body: elliptical sections along z. rows: [z, y, halfWidth, up, down]
export function loft(rows, seg = 18, sub = 4) {
  const cr = (a, b, c, d, t) => 0.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
  const fine = [];
  for (let i = 0; i < rows.length - 1; i++) for (let s = 0; s < sub; s++) {
    const A = rows[Math.max(0, i - 1)], B = rows[i], C = rows[i + 1], D = rows[Math.min(rows.length - 1, i + 2)];
    fine.push(B.map((_, q) => { const v = cr(A[q], B[q], C[q], D[q], s / sub); return q >= 2 ? Math.max(v, 0.0004) : v; }));
  }
  fine.push(rows[rows.length - 1]);
  const pos = [], uv = [], idx = [];
  fine.forEach(([z, y, w, u, d], i) => {
    for (let s = 0; s <= seg; s++) { const a = s / seg * Math.PI * 2, c = Math.cos(a), n = Math.sin(a); pos.push(c * w, y + n * (n > 0 ? u : d), z); uv.push(s / seg, i / (fine.length - 1)); }
    if (i) for (let s = 0; s < seg; s++) { const a = (i - 1) * (seg + 1) + s, b = a + seg + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  });
  let g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  // Orient outward regardless of which way the rows run
  if (rows[0][0] > rows[rows.length - 1][0]) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } }
  g.computeVertexNormals();
  // Weld the seam normals
  const nn = g.attributes.normal; for (let i = 0; i < fine.length; i++) { const a = i * (seg + 1), b = a + seg; const x = nn.getX(a) + nn.getX(b), y = nn.getY(a) + nn.getY(b), z = nn.getZ(a) + nn.getZ(b), l = Math.hypot(x, y, z) || 1; nn.setXYZ(a, x / l, y / l, z / l); nn.setXYZ(b, x / l, y / l, z / l); }
  return g;
}

// Thin tapered fin / wing from an outline: pts [[along, chordCentre, chordHalf, thickness, lift]]
export function blade(origin, dir, chord, up, pts, seg = 10) {
  const pos = [], uv = [], idx = [], O = new T.Vector3(...origin), D = new T.Vector3(...dir), C = new T.Vector3(...chord), Up = new T.Vector3(...up), v = new T.Vector3();
  pts.forEach(([a, c, h, th, l = 0], i) => {
    for (let s = 0; s <= seg; s++) { const q = s / seg * Math.PI * 2; v.copy(O).addScaledVector(D, a).addScaledVector(C, c + Math.cos(q) * h).addScaledVector(Up, l + Math.sin(q) * th * (0.55 + 0.45 * Math.cos(q))); pos.push(v.x, v.y, v.z); uv.push(s / seg, i / (pts.length - 1)); }
    if (i) for (let s = 0; s < seg; s++) { const p = (i - 1) * (seg + 1) + s, b = p + seg + 1; idx.push(p, b, p + 1, b, b + 1, p + 1); }
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  if (new T.Vector3().crossVectors(C, Up).dot(D) < 0) { for (let i = 0; i < idx.length; i += 3) { const t = idx[i]; idx[i] = idx[i + 1]; idx[i + 1] = t; } }
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function paint(g, fn) {
  const p = g.attributes.position, n = g.attributes.normal, u = g.attributes.uv, c = new Float32Array(p.count * 3), t = new T.Color();
  for (let i = 0; i < p.count; i++) { t.setRGB(...fn(p.getX(i), p.getY(i), p.getZ(i), n.getX(i), n.getY(i), n.getZ(i), u?.getX(i) ?? 0, u?.getY(i) ?? 0)); c.set([t.r, t.g, t.b], i * 3); }
  g.setAttribute('color', new T.BufferAttribute(c, 3));
  return g;
}
