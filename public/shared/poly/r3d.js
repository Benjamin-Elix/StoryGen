// Liten 3D-motor i ren JavaScript (uten WebGL), så den samme koden tegner 3D-verdenen både i
// nettleserens forhåndsvisning og i arbeidertrådene på serveren. Tegner trekanter med z-buffer,
// 64-pikslers teksturer, flatt lys, tåke og skygger i lav oppløsning – og skalerer opp uten utjevning.
//
// Koordinater: y opp, bakken er y = 0, z mot kameraet. Figurene er ca. 2 enheter høye.

// ------------------------------------------------------------------ matriser (3×4, rad for rad)

export const identity = () => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);

function mulInto(o, a, b) {
  for (let r = 0; r < 3; r++) {
    const i = r * 4;
    const a0 = a[i];
    const a1 = a[i + 1];
    const a2 = a[i + 2];
    o[i] = a0 * b[0] + a1 * b[4] + a2 * b[8];
    o[i + 1] = a0 * b[1] + a1 * b[5] + a2 * b[9];
    o[i + 2] = a0 * b[2] + a1 * b[6] + a2 * b[10];
    o[i + 3] = a0 * b[3] + a1 * b[7] + a2 * b[11] + a[i + 3];
  }
  return o;
}

export const mul = (a, b) => mulInto(new Float64Array(12), a, b);

/** Flytting + rotasjon (Y, så X, så Z) + skalering som én matrise. */
export function trs(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  const cx = Math.cos(rx);
  const snx = Math.sin(rx);
  const cy = Math.cos(ry);
  const sny = Math.sin(ry);
  const cz = Math.cos(rz);
  const snz = Math.sin(rz);
  const m = new Float64Array(12);
  m[0] = (cy * cz + sny * snx * snz) * sx;
  m[1] = (-cy * snz + sny * snx * cz) * sy;
  m[2] = sny * cx * sz;
  m[3] = x;
  m[4] = cx * snz * sx;
  m[5] = cx * cz * sy;
  m[6] = -snx * sz;
  m[7] = y;
  m[8] = (-sny * cz + cy * snx * snz) * sx;
  m[9] = (sny * snz + cy * snx * cz) * sy;
  m[10] = cy * cx * sz;
  m[11] = z;
  return m;
}

export const apply = (m, x, y, z) => [m[0] * x + m[1] * y + m[2] * z + m[3], m[4] * x + m[5] * y + m[6] * z + m[7], m[8] * x + m[9] * y + m[10] * z + m[11]];

// ------------------------------------------------------------------ farger

/** '#rrggbb' → [r, g, b] (0–255) */
export function rgb(hex) {
  if (Array.isArray(hex)) return hex;
  const n = parseInt(String(hex).slice(1), 16) || 0;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

// ------------------------------------------------------------------ 3D-modeller

const area2 = (p) => p.reduce((s, a, i) => s + a[0] * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * a[1], 0);

/** Deler en mangekant (mot klokka, gjerne med innhakk) i trekanter. */
export function triangulate(pts) {
  const idx = pts.map((_, i) => i);
  const out = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  let guard = 0;
  while (idx.length > 3 && guard++ < 500) {
    let cut = -1;
    for (let k = 0; k < idx.length; k++) {
      const a = pts[idx[(k + idx.length - 1) % idx.length]];
      const b = pts[idx[k]];
      const c = pts[idx[(k + 1) % idx.length]];
      if (cross(a, b, c) <= 1e-9) continue;
      if (idx.some((q) => pts[q] !== a && pts[q] !== b && pts[q] !== c && cross(a, b, pts[q]) >= 0 && cross(b, c, pts[q]) >= 0 && cross(c, a, pts[q]) >= 0)) continue;
      out.push([a, b, c]);
      cut = k;
      break;
    }
    if (cut < 0) cut = 0;
    idx.splice(cut, 1);
  }
  if (idx.length === 3) out.push(idx.map((q) => pts[q]));
  return out;
}

/**
 * Bygger en modell av enkle former. Hver form får materialet `m`:
 * '#farge' eller { c: '#farge', tex, em (lyser selv 0–1), a (gjennomsiktighet), ds (tosidig) }.
 */
export class Builder {
  constructor() {
    this.P = [];
    this.UV = [];
    this.M = [];
    this.mats = [];
    this._keys = new Map();
    this.m = identity();
    this.stack = [];
  }

  /** Kjører fn med en flytting/rotasjon/skalering lagt på. */
  at(x, y, z, fn, r = {}) {
    this.stack.push(this.m);
    this.m = mul(this.m, trs(x, y, z, r.rx || 0, r.ry || 0, r.rz || 0, r.sx ?? r.s ?? 1, r.sy ?? r.s ?? 1, r.sz ?? r.s ?? 1));
    fn(this);
    this.m = this.stack.pop();
    return this;
  }

  _mat(m) {
    if (this._keys.has(m)) return this._keys.get(m);
    const o = typeof m === 'string' || Array.isArray(m) ? { c: m } : m;
    this.mats.push({ c: rgb(o.c || '#ffffff'), tex: o.tex || null, em: o.em || 0, a: o.a ?? 1, ds: Boolean(o.ds), nf: Boolean(o.nf), lod: o.lod || 0, bias: o.bias || 0, spec: o.spec || 0 });
    const i = this.mats.length - 1;
    this._keys.set(m, i);
    return i;
  }

  tri(a, b, c, m, ua = [0, 0], ub = [1, 0], uc = [1, 1]) {
    const mi = this._mat(m);
    for (const p of [a, b, c]) this.P.push(...apply(this.m, p[0], p[1], p[2]));
    this.UV.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
    this.M.push(mi);
    return this;
  }

  /** Firkant a-b-c-d mot klokka sett forfra. Teksturen gjentas su × sv ganger. */
  quad(a, b, c, d, m, su = 1, sv = 1) {
    this.tri(a, b, c, m, [0, sv], [su, sv], [su, 0]);
    return this.tri(a, c, d, m, [0, sv], [su, 0], [0, 0]);
  }

  /** Boks med sentrum i (x, y, z). `top` (0–1…) skalerer toppen, så den blir skrå. */
  box(x, y, z, w, h, d, m, { top = 1, topZ = top, faces = {}, rep = 0 } = {}) {
    const X = w / 2;
    const Y = h / 2;
    const Z = d / 2;
    const T = X * top;
    const U = Z * topZ;
    const p = (a, b, c) => [x + a, y + b, z + c];
    const s = (v) => (rep ? Math.max(0.25, Math.round((v / rep) * 4) / 4) : 1);
    const f = (n) => faces[n] || m;
    this.quad(p(-X, -Y, Z), p(X, -Y, Z), p(T, Y, U), p(-T, Y, U), f('front'), s(w), s(h));
    this.quad(p(X, -Y, -Z), p(-X, -Y, -Z), p(-T, Y, -U), p(T, Y, -U), f('back'), s(w), s(h));
    this.quad(p(X, -Y, Z), p(X, -Y, -Z), p(T, Y, -U), p(T, Y, U), f('right'), s(d), s(h));
    this.quad(p(-X, -Y, -Z), p(-X, -Y, Z), p(-T, Y, U), p(-T, Y, -U), f('left'), s(d), s(h));
    if (top > 0.001) this.quad(p(-T, Y, U), p(T, Y, U), p(T, Y, -U), p(-T, Y, -U), f('top'), s(w), s(d));
    return this.quad(p(-X, -Y, -Z), p(X, -Y, -Z), p(X, -Y, Z), p(-X, -Y, Z), f('bottom'), s(w), s(d));
  }

  /**
   * Dreid form (sylinder, kjegle, vase, rakett …): `prof` er [radius, y]-punkter nedenfra og opp.
   * `m` kan være én farge eller en liste med én farge per ledd.
   */
  lathe(prof, n, m, { phase = 0, sx = 1, sz = 1, rep = 1, open = false } = {}) {
    // Åpne ender lukkes av seg selv, så ingen modell får hull. (Tynne, tosidige flater og glass holdes åpne.)
    const list = Array.isArray(m) && typeof m[0] !== 'number' ? m : [m];
    const thin = (q) => !q || (typeof q === 'object' && !Array.isArray(q) && (q.ds || (q.a ?? 1) < 1));
    if (!open && !list.some(thin)) {
      const first = prof[0];
      const last = prof[prof.length - 1];
      const col = list.slice(0, prof.length - 1);
      while (col.length < prof.length - 1) col.push(list[list.length - 1]);
      if (last[0] > 0.0001) {
        prof = [...prof, [0, last[1]]];
        col.push(col[col.length - 1]);
      }
      if (first[0] > 0.0001) {
        prof = [[0, first[1]], ...prof];
        col.unshift(col[0]);
      }
      m = col;
    }
    const ring = (r, y) => {
      const out = [];
      for (let i = 0; i <= n; i++) {
        const a = phase + (i / n) * Math.PI * 2;
        out.push([Math.sin(a) * r * sx, y, Math.cos(a) * r * sz]);
      }
      return out;
    };
    for (let k = 0; k < prof.length - 1; k++) {
      const A = ring(prof[k][0], prof[k][1]);
      const B = ring(prof[k + 1][0], prof[k + 1][1]);
      const mk = Array.isArray(m) && (typeof m[0] !== 'number') ? m[Math.min(k, m.length - 1)] : m;
      if (!mk) continue;
      const v0 = 1 - k / (prof.length - 1);
      const v1 = 1 - (k + 1) / (prof.length - 1);
      for (let i = 0; i < n; i++) {
        const u0 = (i / n) * rep;
        const u1 = ((i + 1) / n) * rep;
        if (prof[k][0] > 0.0001) this.tri(A[i], A[i + 1], B[i + 1], mk, [u0, v0], [u1, v0], [u1, v1]);
        if (prof[k + 1][0] > 0.0001) this.tri(A[i], B[i + 1], B[i], mk, [u0, v0], [u1, v1], [u0, v1]);
      }
    }
    return this;
  }

  /** Sylinder/kjegle stående på (x, y, z). */
  cyl(x, y, z, r, h, m, { n = 8, r2 = r, cap = m, base = cap, phase = 0, rep = 1 } = {}) {
    return this.at(x, y, z, (b) => b.lathe([[0, 0], [r, 0], [r2, h], [0, h]], n, [base, m, cap], { phase, rep }));
  }

  cone(x, y, z, r, h, m, n = 8) {
    return this.at(x, y, z, (b) => b.lathe([[0, 0], [r, 0], [0, h]], n, m));
  }

  ball(x, y, z, r, m, { n = 10, k = 6, sx = 1, sy = 1, sz = 1 } = {}) {
    const prof = [];
    for (let i = 0; i <= k; i++) {
      const a = -Math.PI / 2 + (i / k) * Math.PI;
      prof.push([Math.max(0, Math.cos(a)) * r, Math.sin(a) * r * sy]);
    }
    return this.at(x, y, z, (b) => b.lathe(prof, n, m, { sx, sz }));
  }

  /** Flat polygon i xy-planet, trukket ut i dybden (lyn, stjerner, hjerter, flammer …). Punkter mot klokka. */
  extrude(pts, d, m, side = m) {
    if (area2(pts) < 0) pts = [...pts].reverse();
    const n = pts.length;
    for (const [a, b, c] of triangulate(pts)) {
      const uv = (p) => [p[0] + 0.5, 0.5 - p[1]];
      this.tri([a[0], a[1], d / 2], [b[0], b[1], d / 2], [c[0], c[1], d / 2], m, uv(a), uv(b), uv(c));
      this.tri([c[0], c[1], -d / 2], [b[0], b[1], -d / 2], [a[0], a[1], -d / 2], m, uv(c), uv(b), uv(a));
    }
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      this.quad([a[0], a[1], d / 2], [a[0], a[1], -d / 2], [b[0], b[1], -d / 2], [b[0], b[1], d / 2], side);
    }
    return this;
  }

  /** Ring (torus) i xz-planet. */
  ring(R, r, m, { n = 14, k = 5, arc = 1 } = {}) {
    const pt = (i, j) => {
      const a = (i / n) * Math.PI * 2 * arc;
      const b = (j / k) * Math.PI * 2;
      const q = R + Math.cos(b) * r;
      return [Math.sin(a) * q, Math.sin(b) * r, Math.cos(a) * q];
    };
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) this.quad(pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1), m);
    return this;
  }

  /** Stav mellom to punkter. */
  rod(a, b, r, m, n = 5, r2 = r) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(...d) || 0.001;
    const up = [d[0] / L, d[1] / L, d[2] / L];
    const h = Math.abs(up[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    let s = [up[1] * h[2] - up[2] * h[1], up[2] * h[0] - up[0] * h[2], up[0] * h[1] - up[1] * h[0]];
    const sl = Math.hypot(...s);
    s = s.map((v) => v / sl);
    const f = [up[1] * s[2] - up[2] * s[1], up[2] * s[0] - up[0] * s[2], up[0] * s[1] - up[1] * s[0]];
    const P = (o, i, q) => {
      const g = (i / n) * Math.PI * 2;
      const c = Math.cos(g) * q;
      const e = Math.sin(g) * q;
      return [o[0] + s[0] * c + f[0] * e, o[1] + s[1] * c + f[1] * e, o[2] + s[2] * c + f[2] * e];
    };
    for (let i = 0; i < n; i++) {
      this.quad(P(a, i, r), P(a, i + 1, r), P(b, i + 1, r2), P(b, i, r2), m);
      this.tri(b, P(b, i, r2), P(b, i + 1, r2), m);
      this.tri(a, P(a, i + 1, r), P(a, i, r), m);
    }
    return this;
  }

  mesh() {
    const P = new Float32Array(this.P);
    const n = P.length / 9;
    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i++) {
      const k = i % 3;
      if (P[i] < min[k]) min[k] = P[i];
      if (P[i] > max[k]) max[k] = P[i];
    }
    return { P, UV: new Float32Array(this.UV), M: new Uint16Array(this.M), mats: this.mats, n, min, max };
  }
}

/** Bygger en modell med en funksjon: model((b) => b.box(…)). */
export function model(fn) {
  const b = new Builder();
  fn(b);
  return b.mesh();
}

// ------------------------------------------------------------------ tegning

/** Teksturen i halv, kvart … størrelse (snittet av pikslene). Lages første gang den trengs. */
function mipsOf(t) {
  if (t.mips) return t.mips;
  const out = [t];
  let { d, s } = t;
  while (s > 2) {
    const n = s >> 1;
    const e = new Uint32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const p = [d[y * 2 * s + x * 2], d[y * 2 * s + x * 2 + 1], d[(y * 2 + 1) * s + x * 2], d[(y * 2 + 1) * s + x * 2 + 1]];
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (const v of p) if (v >>> 24 >= 128) { r += v & 255; g += (v >> 8) & 255; b += (v >> 16) & 255; a++; }
      const k = a || 1;
      e[y * n + x] = (((a >= 2 ? 255 : 0) << 24) | (Math.round(b / k) << 16) | (Math.round(g / k) << 8) | Math.round(r / k)) >>> 0;
    }
    out.push({ d: e, s: n, avg: t.avg });
    d = e;
    s = n;
  }
  t.mips = out;
  return out;
}

const BAYER = new Float32Array([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16 - 0.5));
const NEAR = 0.12;

const V = new Float64Array(9);
const TV = new Float64Array(27 * 2); // klippede hjørner: x, y, z, u, v

export class R3D {
  constructor(w, h) {
    this.resize(w, h);
    this.light = { dir: [0.45, 0.8, 0.55], amb: [0.5, 0.5, 0.56], sun: [0.75, 0.72, 0.62] };
    this.fog = { c: [160, 190, 230], a: 14, b: 46 };
    this.points = [];
    this.rim = null; // [r, g, b, styrke]: lys kant på figurene
    this.cam = null;
    this.m = identity();
    this.stack = [];
  }

  resize(w, h) {
    this.w = w;
    this.h = h;
    this.rgba = new Uint8ClampedArray(w * h * 4);
    this.buf = new Uint32Array(this.rgba.buffer);
    this.z = new Float32Array(w * h);
    this.sh = new Uint8Array(w * h);
  }

  /** Kamera: fra `eye` mot `at`. fov er loddrett synsfelt i radianer. */
  setCamera({ eye, at, fov = 0.8, roll = 0 }) {
    let f = [at[0] - eye[0], at[1] - eye[1], at[2] - eye[2]];
    const L = Math.hypot(...f) || 1;
    f = f.map((v) => v / L);
    let r = [-f[2], 0, f[0]];
    const rl = Math.hypot(...r) || 1;
    r = r.map((v) => v / rl);
    let u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
    if (roll) {
      const c = Math.cos(roll);
      const s = Math.sin(roll);
      const r2 = r.map((v, i) => v * c + u[i] * s);
      u = u.map((v, i) => v * c - r[i] * s);
      r = r2;
    }
    const k = this.h / 2 / Math.tan(fov / 2);
    this.cam = { eye, f, r, u, k, fov };
    const V4 = new Float64Array(12);
    const dot = (a) => -(a[0] * eye[0] + a[1] * eye[1] + a[2] * eye[2]);
    V4.set([r[0], r[1], r[2], dot(r), u[0], u[1], u[2], dot(u), f[0], f[1], f[2], dot(f)]);
    this.view = V4;
  }

  /** Verdenspunkt → skjerm (piksler i lav oppløsning) og dybde. */
  project(p) {
    const q = apply(this.view, p[0], p[1], p[2]);
    const z = Math.max(0.01, q[2]);
    return { x: this.w / 2 + (q[0] * this.cam.k) / z, y: this.h / 2 - (q[1] * this.cam.k) / z, z: q[2] };
  }

  /** Himmel: fargeovergang fra horisonten og opp (følger kameraets helning). */
  sky(stops) {
    const { w, h, buf, cam } = this;
    const f = cam.f;
    for (let y = 0; y < h; y++) {
      const a = Math.asin(Math.max(-1, Math.min(1, f[1]))) + Math.atan((h / 2 - y) / cam.k);
      const v = Math.max(0, Math.min(1, a / 0.95));
      let i = 0;
      while (i < stops.length - 2 && v > stops[i + 1][0]) i++;
      const [p0, c0] = stops[i];
      const [p1, c1] = stops[i + 1];
      const k = Math.max(0, Math.min(1, (v - p0) / Math.max(0.0001, p1 - p0)));
      const c = mix(c0, c1, k);
      buf.fill(0xff000000 | (c[2] << 16) | (c[1] << 8) | c[0], y * w, y * w + w);
    }
    this.z.fill(0);
    this.sh.fill(0);
  }

  push() {
    this.stack.push(this.m);
    return this;
  }
  pop() {
    this.m = this.stack.pop();
    return this;
  }
  move(...a) {
    this.m = mul(this.m, trs(...a));
    return this;
  }
  with(fn, ...a) {
    this.push();
    this.move(...a);
    fn(this);
    return this.pop();
  }

  /**
   * Tegner en modell.
   * o.tint/o.flash: fargelegging ([r,g,b], styrke). o.em: lyser selv. o.a: gjennomsiktighet.
   * o.boom: 0 = hel, >0 = trekantene flyr fra hverandre. o.cut: { s: ±1, c } viser bare den ene halvdelen.
   * o.shadow: tegn som skygge på bakken i stedet. o.nofog.
   */
  mesh(me, o = {}) {
    const { P, UV, M, mats, n } = me;
    const m = this.m;
    const vw = this.view;
    const { dir, amb, sun } = this.light;
    const dl = Math.hypot(...dir);
    const Lx = dir[0] / dl;
    const Ly = dir[1] / dl;
    const Lz = dir[2] / dl;
    const boom = o.boom || 0;
    const cut = o.cut || null;
    const eye = this.cam.eye;
    // Grovsortering: er hele modellen bak kameraet eller utenfor bildet, hoppes den over.
    if (!boom && !this._visible(me)) return this;
    for (let i = 0; i < n; i++) {
      const j = i * 9;
      const mat = mats[M[i]];
      for (let k = 0; k < 9; k += 3) {
        const x = P[j + k];
        const y = P[j + k + 1];
        const z = P[j + k + 2];
        V[k] = m[0] * x + m[1] * y + m[2] * z + m[3];
        V[k + 1] = m[4] * x + m[5] * y + m[6] * z + m[7];
        V[k + 2] = m[8] * x + m[9] * y + m[10] * z + m[11];
      }
      let nx = (V[4] - V[1]) * (V[8] - V[2]) - (V[5] - V[2]) * (V[7] - V[1]);
      let ny = (V[5] - V[2]) * (V[6] - V[0]) - (V[3] - V[0]) * (V[8] - V[2]);
      let nz = (V[3] - V[0]) * (V[7] - V[1]) - (V[4] - V[1]) * (V[6] - V[0]);
      const nl = Math.hypot(nx, ny, nz);
      if (nl < 1e-9) continue;
      nx /= nl;
      ny /= nl;
      nz /= nl;
      if (boom > 0.0005) this._scatter(i, boom, nx, ny, nz);
      if (o.shadow) {
        this._shadowTri(Lx, Ly, Lz);
        continue;
      }
      const back = nx * (eye[0] - V[0]) + ny * (eye[1] - V[1]) + nz * (eye[2] - V[2]) <= 0;
      let col = mat.c;
      let tex = mat.tex;
      let em = Math.max(mat.em, o.em || 0);
      if (back) {
        if (cut) {
          col = cut.c;
          tex = cut.tex || null;
          em = Math.max(em, 0.35);
        } else if (this.holes) {
          // Kontrollmodus (scripts/dev/poly-check.mjs): innsider som synes utenfra, er hull i modellen.
          col = mat.ds ? [0, 255, 255] : [255, 0, 255];
          tex = null;
          em = 1;
        } else if (!(mat.ds || boom > 0.0005)) continue;
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const d = Math.max(0, nx * Lx + ny * Ly + nz * Lz);
      // Litt lys nedenfra/ovenfra, så flatene i skyggen også får form.
      const hemi = 0.86 + 0.14 * ny;
      let lr = amb[0] * hemi + sun[0] * d;
      let lg = amb[1] * hemi + sun[1] * d;
      let lb = amb[2] * hemi + sun[2] * d;
      for (const q of this.points) {
        const dx = q.p[0] - (V[0] + V[3] + V[6]) / 3;
        const dy = q.p[1] - (V[1] + V[4] + V[7]) / 3;
        const dz = q.p[2] - (V[2] + V[5] + V[8]) / 3;
        const dd = Math.hypot(dx, dy, dz);
        if (dd > q.r) continue;
        const k = (1 - dd / q.r) ** 2 * q.i * (0.35 + 0.65 * Math.max(0, (nx * dx + ny * dy + nz * dz) / (dd || 1)));
        lr += q.c[0] * k;
        lg += q.c[1] * k;
        lb += q.c[2] * k;
      }
      if (em > 0) {
        lr += (1.08 - lr) * em;
        lg += (1.08 - lg) * em;
        lb += (1.08 - lb) * em;
      }
      let cr = col[0] * lr;
      let cg = col[1] * lg;
      let cb = col[2] * lb;
      if (mat.spec > 0 || this.rim) {
        // Metallglans (solen og lampene speiles), og en lys kant rundt silhuetten.
        let ex = eye[0] - V[0];
        let ey = eye[1] - V[1];
        let ez = eye[2] - V[2];
        const el = Math.hypot(ex, ey, ez) || 1;
        ex /= el; ey /= el; ez /= el;
        if (mat.spec > 0) {
          const shine = (lx, ly, lz) => {
            const hx = ex + lx;
            const hy = ey + ly;
            const hz = ez + lz;
            return Math.max(0, (nx * hx + ny * hy + nz * hz) / (Math.hypot(hx, hy, hz) || 1)) ** 14;
          };
          let k = shine(Lx, Ly, Lz) * 0.8;
          let R0 = sun[0] * k;
          let G0 = sun[1] * k;
          let B0 = sun[2] * k;
          for (const q of this.points) {
            const dx = q.p[0] - V[0];
            const dy = q.p[1] - V[1];
            const dz = q.p[2] - V[2];
            const dd = Math.hypot(dx, dy, dz) || 1;
            if (dd > q.r) continue;
            k = shine(dx / dd, dy / dd, dz / dd) * (1 - dd / q.r) * q.i * 1.3;
            R0 += q.c[0] * k;
            G0 += q.c[1] * k;
            B0 += q.c[2] * k;
          }
          const w0 = 205 * mat.spec;
          cr += R0 * (w0 * 0.6 + col[0] * 0.5 * mat.spec);
          cg += G0 * (w0 * 0.6 + col[1] * 0.5 * mat.spec);
          cb += B0 * (w0 * 0.6 + col[2] * 0.5 * mat.spec);
        }
        if (this.rim) {
          const f = (1 - Math.max(0, nx * ex + ny * ey + nz * ez)) ** 3 * this.rim[3] * (0.5 + 0.5 * ny);
          cr += this.rim[0] * f;
          cg += this.rim[1] * f;
          cb += this.rim[2] * f;
        }
      }
      if (o.flash) {
        const k = o.flash[1];
        const c = o.flash[0];
        cr += (c[0] - cr) * k;
        cg += (c[1] - cg) * k;
        cb += (c[2] - cb) * k;
      }
      // Til kamerarommet
      let cnt = 3;
      for (let k = 0; k < 3; k++) {
        const x = V[k * 3];
        const y = V[k * 3 + 1];
        const z = V[k * 3 + 2];
        const q = k * 6;
        TV[q] = vw[0] * x + vw[1] * y + vw[2] * z + vw[3];
        TV[q + 1] = vw[4] * x + vw[5] * y + vw[6] * z + vw[7];
        TV[q + 2] = vw[8] * x + vw[9] * y + vw[10] * z + vw[11];
        TV[q + 3] = UV[i * 6 + k * 2];
        TV[q + 4] = UV[i * 6 + k * 2 + 1];
        TV[q + 5] = cut ? P[j + k * 3] * cut.s : 1;
      }
      if (cut) cnt = this._clip(cnt, 5, 0);
      if (cnt >= 3) cnt = this._clip(cnt, 2, NEAR);
      if (cnt < 3) continue;
      const alpha = mat.a * (o.a ?? 1);
      for (let k = 1; k < cnt - 1; k++) this._tri(0, k, k + 1, cr, cg, cb, tex, alpha, mat.nf || o.nofog, mat.lod, mat.bias);
    }
    return this;
  }

  _visible(me) {
    const { min, max } = me;
    const m = this.m;
    const cx = (min[0] + max[0]) / 2;
    const cy = (min[1] + max[1]) / 2;
    const cz = (min[2] + max[2]) / 2;
    const c = apply(m, cx, cy, cz);
    const s = Math.max(Math.hypot(m[0], m[4], m[8]), Math.hypot(m[1], m[5], m[9]), Math.hypot(m[2], m[6], m[10]));
    const r = Math.hypot(max[0] - cx, max[1] - cy, max[2] - cz) * s;
    const q = apply(this.view, c[0], c[1], c[2]);
    if (q[2] + r < NEAR) return false;
    const k = this.cam.k;
    const hw = this.w / 2 / k;
    const hh = this.h / 2 / k;
    if (Math.abs(q[0]) - r * Math.hypot(1, hw) > Math.max(0, q[2]) * hw) return false;
    if (Math.abs(q[1]) - r * Math.hypot(1, hh) > Math.max(0, q[2]) * hh) return false;
    return true;
  }

  // Trekant i flyr utover langs normalen og snurrer (b = tid/avstand).
  _scatter(i, b, nx, ny, nz) {
    const h = (k) => {
      const s = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
      return s - Math.floor(s);
    };
    const cx = (V[0] + V[3] + V[6]) / 3;
    const cy = (V[1] + V[4] + V[7]) / 3;
    const cz = (V[2] + V[5] + V[8]) / 3;
    const sp = 1.2 + h(1) * 2.4;
    const dx = (nx + h(2) - 0.5) * sp * b;
    const dy = (ny * 0.6 + h(3) * 0.9) * sp * b - b * b * 1.1;
    const dz = (nz + h(4) - 0.5) * sp * b;
    const a = b * (h(5) - 0.5) * 9;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    for (let k = 0; k < 9; k += 3) {
      const x = V[k] - cx;
      const y = V[k + 1] - cy;
      const z = V[k + 2] - cz;
      V[k] = cx + dx + x * ca - y * sa;
      V[k + 1] = Math.max(0.02, cy + dy + x * sa + y * ca);
      V[k + 2] = cz + dz + z;
    }
  }

  // Klipper mangekanten i TV mot «felt ≥ grense».
  _clip(cnt, f, lim) {
    let all = true;
    for (let k = 0; k < cnt; k++) if (TV[k * 6 + f] < lim) all = false;
    if (all) return cnt;
    const out = [];
    for (let k = 0; k < cnt; k++) {
      const a = k * 6;
      const b = ((k + 1) % cnt) * 6;
      const da = TV[a + f] - lim;
      const db = TV[b + f] - lim;
      if (da >= 0) for (let q = 0; q < 6; q++) out.push(TV[a + q]);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        for (let q = 0; q < 6; q++) out.push(TV[a + q] + (TV[b + q] - TV[a + q]) * t);
      }
    }
    for (let q = 0; q < out.length; q++) TV[q] = out[q];
    return out.length / 6;
  }

  _tri(ia, ib, ic, cr, cg, cb, tex, alpha, nofog, lod, bias = 0) {
    const near = 1 + bias; // flater som ligger oppå hverandre: den med høyest bias vinner alltid
    const { w, h, buf, z: zb } = this;
    const K = this.cam.k;
    const a = ia * 6;
    const b = ib * 6;
    const c = ic * 6;
    const aw = 1 / TV[a + 2];
    const bw = 1 / TV[b + 2];
    const cw = 1 / TV[c + 2];
    // Hjørnene festes til 1/16 piksel. (Halve piksler ga «skjelving» som så ut som blinking.)
    const ax = Math.round((w / 2 + TV[a] * K * aw) * 16) / 16;
    const ay = Math.round((h / 2 - TV[a + 1] * K * aw) * 16) / 16;
    const bx = Math.round((w / 2 + TV[b] * K * bw) * 16) / 16;
    const by = Math.round((h / 2 - TV[b + 1] * K * bw) * 16) / 16;
    const cx = Math.round((w / 2 + TV[c] * K * cw) * 16) / 16;
    const cy = Math.round((h / 2 - TV[c + 1] * K * cw) * 16) / 16;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 0.01) return;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    if (y1 < y0 || Math.max(ax, bx, cx) < 0 || Math.min(ax, bx, cx) > w) return;
    const id = 1 / det;
    const grad = (va, vb, vc) => [((vb - va) * (cy - ay) - (vc - va) * (by - ay)) * id, ((vc - va) * (bx - ax) - (vb - va) * (cx - ax)) * id];
    const [wx, wy] = grad(aw, bw, cw);
    let ux = 0;
    let uy = 0;
    let vx = 0;
    let vy = 0;
    let ua = 0;
    let va = 0;
    let td = null;
    let ts = 0;
    let tm = 0;
    if (tex) {
      td = tex.d;
      ts = tex.s;
      tm = ts - 1;
      ua = TV[a + 3] * aw;
      va = TV[a + 4] * aw;
      [ux, uy] = grad(ua, TV[b + 3] * bw, TV[c + 3] * cw);
      [vx, vy] = grad(va, TV[b + 4] * bw, TV[c + 4] * cw);
    }
    const fc = this.fog.c;
    const fa = this.fog.a;
    const fr = nofog ? 0 : 1 / (this.fog.b - this.fog.a);
    const flat = !tex;
    // Mindre utgaver av teksturen når den er langt unna, så ruter og striper ikke blinker når kameraet glir.
    const mips = tex ? mipsOf(tex) : null;
    let md = td;
    let ms = ts;
    let mm = tm;
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5;
      let xl = Infinity;
      let xr = -Infinity;
      if (ay <= yc !== by <= yc) {
        const x = ax + ((yc - ay) * (bx - ax)) / (by - ay);
        if (x < xl) xl = x;
        if (x > xr) xr = x;
      }
      if (by <= yc !== cy <= yc) {
        const x = bx + ((yc - by) * (cx - bx)) / (cy - by);
        if (x < xl) xl = x;
        if (x > xr) xr = x;
      }
      if (cy <= yc !== ay <= yc) {
        const x = cx + ((yc - cy) * (ax - cx)) / (ay - cy);
        if (x < xl) xl = x;
        if (x > xr) xr = x;
      }
      if (xr <= xl) continue;
      const x0 = Math.max(0, Math.ceil(xl - 0.5));
      const x1 = Math.min(w - 1, Math.ceil(xr - 0.5) - 1);
      if (x1 < x0) continue;
      const dx = x0 + 0.5 - ax;
      const dy = yc - ay;
      let iw = aw + dx * wx + dy * wy;
      let iu = ua + dx * ux + dy * uy;
      let iv = va + dx * vx + dy * vy;
      let o = y * w + x0;
      let left = 0;
      for (let x = x0; x <= x1; x++, o++, iw += wx, iu += ux, iv += vx) {
        if (mips && left-- <= 0) {
          left = 11;
          const q = 1 / iw;
          const u = iu * q;
          const v = iv * q;
          const a = Math.abs((ux - u * wx) * q) + Math.abs((vx - v * wx) * q);
          const b = Math.abs((uy - u * wy) * q) + Math.abs((vy - v * wy) * q);
          const f = (a > b ? a * 0.7 + b * 0.3 : b * 0.7 + a * 0.3) * ts;
          const L = f < 1.15 ? 0 : f < 2.3 ? 1 : f < 4.6 ? 2 : f < 9.2 ? 3 : f < 18 ? 4 : 5;
          const t = mips[L < mips.length ? L : mips.length - 1];
          md = t.d;
          ms = t.s;
          mm = ms - 1;
        }
        const zi = iw * near;
        if (zi <= zb[o]) continue;
        let r = cr;
        let g = cg;
        let bl = cb;
        const zz = 1 / iw;
        if (!flat) {
          const px = md[((Math.floor(iv * zz * ms) & mm) * ms) + (Math.floor(iu * zz * ms) & mm)];
          if (px >>> 24 < 128) continue;
          if (lod && zz > lod) {
            // Langt unna: teksturen viskes ut mot snittet, så bakken ikke flimrer.
            const k = zz > lod * 3 ? 1 : (zz - lod) / (lod * 2);
            const v = ((px & 255) / 255) * (1 - k) + tex.avg * k;
            r *= v;
            g *= v;
            bl *= v;
          } else {
            r *= (px & 255) / 255;
            g *= ((px >> 8) & 255) / 255;
            bl *= ((px >> 16) & 255) / 255;
          }
        }
        if (fr > 0) {
          let f = (zz - fa) * fr;
          if (f > 0) {
            if (f > 1) f = 1;
            r += (fc[0] - r) * f;
            g += (fc[1] - g) * f;
            bl += (fc[2] - bl) * f;
          }
        }
        if (alpha < 1) {
          const q = buf[o];
          r = (q & 255) + (r - (q & 255)) * alpha;
          g = ((q >> 8) & 255) + (g - ((q >> 8) & 255)) * alpha;
          bl = ((q >> 16) & 255) + (bl - ((q >> 16) & 255)) * alpha;
        } else zb[o] = zi;
        buf[o] = 0xff000000 | ((bl > 255 ? 255 : bl) << 16) | ((g > 255 ? 255 : g) << 8) | (r > 255 ? 255 : r);
      }
    }
  }

  // Skyggen: trekanten projiseres langs lyset ned på bakken og legges i en maske.
  _shadowTri(Lx, Ly, Lz) {
    const vw = this.view;
    for (let k = 0; k < 3; k++) {
      const y = Math.max(0, V[k * 3 + 1]);
      const s = y / Math.max(0.35, Ly);
      const x = V[k * 3] - Lx * s;
      const z = V[k * 3 + 2] - Lz * s;
      const yy = 0.015;
      const q = k * 6;
      TV[q] = vw[0] * x + vw[1] * yy + vw[2] * z + vw[3];
      TV[q + 1] = vw[4] * x + vw[5] * yy + vw[6] * z + vw[7];
      TV[q + 2] = vw[8] * x + vw[9] * yy + vw[10] * z + vw[11];
      TV[q + 3] = TV[q + 4] = TV[q + 5] = 1;
    }
    const cnt = this._clip(3, 2, NEAR);
    for (let k = 1; k < cnt - 1; k++) this._maskTri(0, k, k + 1);
  }

  _maskTri(ia, ib, ic) {
    const { w, h, sh, z: zb } = this;
    const K = this.cam.k;
    const X = [];
    for (const i of [ia, ib, ic]) {
      const iw = 1 / TV[i * 6 + 2];
      X.push(w / 2 + TV[i * 6] * K * iw, h / 2 - TV[i * 6 + 1] * K * iw, iw);
    }
    const [ax, ay, aw, bx, by, bw, cx, cy, cw] = X;
    const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(det) < 0.01) return;
    const wx = ((bw - aw) * (cy - ay) - (cw - aw) * (by - ay)) / det;
    const wy = ((cw - aw) * (bx - ax) - (bw - aw) * (cx - ax)) / det;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5));
    const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    for (let y = y0; y <= y1; y++) {
      const yc = y + 0.5;
      let xl = Infinity;
      let xr = -Infinity;
      const e = (x1, yy1, x2, y2) => {
        if (yy1 <= yc !== y2 <= yc) {
          const x = x1 + ((yc - yy1) * (x2 - x1)) / (y2 - yy1);
          if (x < xl) xl = x;
          if (x > xr) xr = x;
        }
      };
      e(ax, ay, bx, by);
      e(bx, by, cx, cy);
      e(cx, cy, ax, ay);
      const x0 = Math.max(0, Math.ceil(xl - 0.5));
      const x1 = Math.min(w - 1, Math.ceil(xr - 0.5) - 1);
      let iw = aw + (x0 + 0.5 - ax) * wx + (yc - ay) * wy;
      for (let o = y * w + x0, x = x0; x <= x1; x++, o++, iw += wx) if (iw * 1.004 > zb[o]) sh[o] = 1;
    }
  }

  /** Legger skyggemasken på bildet (kalles når alle skygger er tegnet). */
  applyShadows(k = 0.62) {
    const { buf, sh } = this;
    for (let i = 0; i < sh.length; i++) {
      if (!sh[i]) continue;
      const q = buf[i];
      buf[i] = 0xff000000 | ((((q >> 16) & 255) * (k + 0.08)) << 16) | ((((q >> 8) & 255) * k) << 8) | ((q & 255) * k);
      sh[i] = 0;
    }
  }

  /** Gjennomsiktig flate med fire hjørner rett i verden (spor etter våpen, trykkbølger, sprekker). */
  sheet(q, c, a, front = false) {
    const vw = this.view;
    for (const f of [[0, 1, 2], [0, 2, 3]]) {
      for (let k = 0; k < 3; k++) {
        const p = q[f[k]];
        TV[k * 6] = vw[0] * p[0] + vw[1] * p[1] + vw[2] * p[2] + vw[3];
        TV[k * 6 + 1] = vw[4] * p[0] + vw[5] * p[1] + vw[6] * p[2] + vw[7];
        TV[k * 6 + 2] = vw[8] * p[0] + vw[9] * p[1] + vw[10] * p[2] + vw[11];
        TV[k * 6 + 3] = TV[k * 6 + 4] = TV[k * 6 + 5] = 1;
      }
      const n = this._clip(3, 2, NEAR);
      for (let k = 1; k < n - 1; k++) this._tri(0, k, k + 1, c[0], c[1], c[2], null, Math.min(0.999, a), true, 0, front ? 0.4 : 0.003);
    }
  }

  /** Kvadrat i skjermrommet ved et verdenspunkt (partikler: gnister, snø, støv). */
  dot(p, size, c, a = 1) {
    const q = this.project(p);
    if (q.z < NEAR) return;
    const s = Math.max(1, (size * this.cam.k) / q.z);
    if (q.x < -s || q.y < -s || q.x > this.w + s || q.y > this.h + s) return;
    const xa = Math.round(q.x - s / 2);
    const ya = Math.round(q.y - s / 2);
    const n = Math.max(1, Math.round(s));
    const x0 = Math.max(0, xa);
    const y0 = Math.max(0, ya);
    const x1 = Math.min(this.w, xa + n);
    const y1 = Math.min(this.h, ya + n);
    const iw = 1 / q.z;
    const { buf, z } = this;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const o = y * this.w + x;
        if (iw <= z[o]) continue;
        const b = buf[o];
        buf[o] = 0xff000000 | ((((b >> 16) & 255) * (1 - a) + c[2] * a) << 16) | ((((b >> 8) & 255) * (1 - a) + c[1] * a) << 8) | ((b & 255) * (1 - a) + c[0] * a);
      }
    }
  }

  /** Kontaktskygger i hjørner og under ting, ut fra dybdebufferen (halv oppløsning). */
  occlude(k = 0.55, R = 0.42) {
    const { w, h, z, buf } = this;
    const W = w >> 1;
    const H = h >> 1;
    if (!this.ao || this.ao.length !== W * H) {
      this.ao = new Float32Array(W * H);
      this.ao2 = new Float32Array(W * H);
    }
    const { ao, ao2 } = this;
    const K = this.cam.k;
    const O = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * 2 * w + x * 2;
      const iw = z[i];
      const p = y * W + x;
      if (iw <= 0.018) { ao[p] = 0; continue; }
      const zz = 1 / iw;
      const rad = Math.min(46, R * K * iw);
      let s = 0;
      const turn = ((x & 1) * 2 + (y & 1)) * 0.25;
      for (let q = 0; q < 4; q++) {
        // Par av motsatte punkter: en flate på skrå gir null, en krok gir skygge.
        const f = rad * (0.35 + 0.65 * ((q * 0.37 + turn) % 1));
        const ox = Math.round(O[q][0] * f);
        const oy = Math.round(O[q][1] * f);
        const at = (sx, sy) => {
          const X = x * 2 + sx;
          const Y = y * 2 + sy;
          if (X < 0 || Y < 0 || X >= w || Y >= h) return NaN;
          const v = z[Y * w + X];
          if (v <= 0) return -1;
          return zz - 1 / v; // >0: nærmere kameraet enn dette punktet
        };
        const a = at(ox, oy);
        const b = at(-ox, -oy);
        const m = a + b;
        if (m > 0.03) s += Math.min(1, m / (R * 0.9)) * (m > R * 3 ? Math.max(0, 1 - (m - R * 3) / (R * 3)) : 1);
      }
      ao[p] = s / 4;
    }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = 0;
      for (let b = 0; b < 2; b++) for (let a = 0; a < 2; a++) s += ao[Math.min(H - 1, y + b) * W + Math.min(W - 1, x + a)];
      ao2[y * W + x] = s / 4;
    }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const v = ao2[Math.min(H - 1, y >> 1) * W + Math.min(W - 1, x >> 1)];
      if (v < 0.02) continue;
      const f = 1 - v * k;
      const o = y * w + x;
      const q = buf[o];
      buf[o] = 0xff000000 | (((q >> 16) & 255) * (f * 0.9 + 0.1)) << 16 | (((q >> 8) & 255) * f) << 8 | (q & 255) * f;
    }
  }

  /** Glød rundt lyse flater (lamper, gnister, metallglans). */
  bloom(k = 0.5, limit = 205) {
    const { w, h, rgba } = this;
    const S = 4;
    const W = Math.ceil(w / S);
    const H = Math.ceil(h / S);
    const n = W * H * 3;
    if (!this.bl || this.bl.length !== n) {
      this.bl = new Float32Array(n);
      this.bt = new Float32Array(n);
    }
    const A = this.bl;
    const T = this.bt;
    for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p += 3) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let q = 0; q < 4; q++) {
        const i = (Math.min(h - 1, y * S + (q >> 1) * 2) * w + Math.min(w - 1, x * S + (q & 1) * 2)) * 4;
        const m = Math.max(rgba[i], rgba[i + 1], rgba[i + 2]);
        if (m <= limit) continue;
        const f = (m - limit) / (255 - limit) / 4;
        r += rgba[i] * f;
        g += rgba[i + 1] * f;
        b += rgba[i + 2] * f;
      }
      A[p] = r;
      A[p + 1] = g;
      A[p + 2] = b;
    }
    const R = Math.max(2, Math.round(h / 130));
    const blur = (src, dst, len, cnt, step, jump) => {
      for (let j = 0; j < cnt; j++) for (let c = 0; c < 3; c++) {
        const o = j * jump + c;
        let s = 0;
        for (let i = -R; i <= R; i++) s += src[o + Math.max(0, Math.min(len - 1, i)) * step];
        for (let i = 0; i < len; i++) {
          dst[o + i * step] = s / (2 * R + 1);
          s += src[o + Math.min(len - 1, i + R + 1) * step] - src[o + Math.max(0, i - R) * step];
        }
      }
    };
    for (let q = 0; q < 2; q++) {
      blur(A, T, W, H, 3, W * 3);
      blur(T, A, H, W, W * 3, 3);
    }
    for (let y = 0, i = 0; y < h; y++) {
      const fy = Math.max(0, Math.min(H - 1.001, (y + 0.5) / S - 0.5));
      const y0 = Math.floor(fy);
      const v = fy - y0;
      const y1 = Math.min(H - 1, y0 + 1);
      for (let x = 0; x < w; x++, i += 4) {
        const fx = Math.max(0, Math.min(W - 1.001, (x + 0.5) / S - 0.5));
        const x0 = Math.floor(fx);
        const u = fx - x0;
        const a = (y0 * W + x0) * 3;
        const b = (y1 * W + x0) * 3;
        for (let c = 0; c < 3; c++) rgba[i + c] += ((A[a + c] * (1 - u) + A[a + 3 + c] * u) * (1 - v) + (A[b + c] * (1 - u) + A[b + 3 + c] * u) * v) * k;
      }
    }
  }

  /** Avslutter bildet: får fargene ned i 32 trinn per kanal med et rutemønster (retro-utseende). */
  finish(levels = 32, flash = 0, flashC = [255, 255, 255]) {
    const { w, h, rgba } = this;
    const step = 255 / (levels - 1);
    for (let y = 0, i = 0; y < h; y++) {
      for (let x = 0; x < w; x++, i += 4) {
        const d = BAYER[(y & 3) * 4 + (x & 3)] * step;
        for (let k = 0; k < 3; k++) {
          let v = rgba[i + k];
          if (flash) v += (flashC[k] - v) * flash;
          rgba[i + k] = Math.round((v + d) / step) * step;
        }
      }
    }
  }
}
