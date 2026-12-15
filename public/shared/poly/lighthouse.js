// «Fyrtårn i storm»: lykterommet øverst i et enormt gammelt fyr, åpent mot havet på alle sider.
// Dybde i lag: gulvet med kompassrose, buene med statuer, fyrlinsen med tannhjul, skipsbaugen som har brutt
// seg inn, og langt der nede bølger, skjær, vrak og andre fyr i regnet.
import { model } from './r3d.js';
import { mat } from './textures.js';
import { MODELS } from './things.js';
import { hash01 } from '../rng.js';

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;
const metal = (c, spec = 0.7) => ({ ...mat(c, 'plate'), spec });
const BRASS = metal('#b9853a', 0.9);
const IRON = metal('#4d5664', 0.7);
const STONE = mat('#8b94a3', 'blocks');
const DARK = mat('#5f6878', 'blocks');
const R = 9.6;
const ARCHES = 12;

/** En fyrvokter i stein med en lykt foran seg. */
const statue = (b) => {
  const S = mat('#7c8696', 'stone');
  b.box(0, 0.45, 0, 1.15, 0.9, 1.15, DARK, { top: 0.86 }).box(0, 0.94, 0, 0.9, 0.12, 0.9, S);
  b.lathe([[0.4, 1], [0.34, 1.5], [0.3, 2.1], [0.36, 2.5], [0.2, 2.78], [0, 2.8]], 9, S, { sz: 0.75 });
  b.lathe([[0.2, 2.72], [0.24, 2.95], [0.17, 3.2], [0, 3.32]], 8, S).lathe([[0.31, 2.62], [0.33, 2.95], [0.22, 3.3], [0, 3.46]], 8, { ...S, ds: true }, { open: true });
  for (const s of [-1, 1]) b.rod([s * 0.33, 2.45, 0.02], [s * 0.3, 1.95, 0.26], 0.1, S, 6, 0.085).rod([s * 0.3, 1.95, 0.26], [s * 0.07, 2.02, 0.5], 0.085, S, 6, 0.07);
  b.cyl(0, 1.84, 0.52, 0.11, 0.05, IRON, { n: 7 }).cyl(0, 1.89, 0.52, 0.08, 0.2, { c: '#ffbf5e', em: 1 }, { n: 7 }).cyl(0, 2.09, 0.52, 0.12, 0.09, IRON, { n: 7, r2: 0.03 });
};

const gear = (b, r, n, w, m) => {
  b.cyl(0, -w / 2, 0, r * 0.86, w, m, { n: 18 }).cyl(0, -w * 0.7, 0, r * 0.24, w * 1.4, BRASS, { n: 10 });
  for (let i = 0; i < n; i++) b.at(0, 0, 0, (q) => q.box(0, 0, r * 0.93, (TAU * r) / n / 2, w, r * 0.22, m, { topZ: 1 }), { ry: (i / n) * TAU });
  for (let i = 0; i < 5; i++) b.at(0, w / 2 + 0.005, 0, (q) => q.cyl(0, 0, r * 0.55, r * 0.15, 0.012, '#1d222b', { n: 8 }), { ry: (i / 5) * TAU });
};

export function buildLighthouse(b, r) {
  // Gulvet: steinheller, ringer og kompassrose i messing
  const tile = { ...mat('#7d8797', 'tiles'), lod: 12, bias: -0.006 };
  b.at(0, 0, 0, (q) => q.lathe([[R + 0.6, 0], [0, 0.0005]], 36, tile, { open: true, rep: 9 }));
  const inlay = { ...metal('#b98a3c', 0.95), bias: 0.004 };
  const navy = { ...mat('#3c4a66', 'stone'), bias: 0.002 };
  const ringf = (r0, r1, m, y) => { for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU; const c = ((i + 1) / 48) * TAU; b.quad([sin(a) * r1, y, cos(a) * r1], [sin(c) * r1, y, cos(c) * r1], [sin(c) * r0, y, cos(c) * r0], [sin(a) * r0, y, cos(a) * r0], m); } };
  ringf(4.25, 4.35, inlay, 0.012);
  ringf(3.2, 4.25, navy, 0.008);
  ringf(3.12, 3.2, inlay, 0.012);
  ringf(6.9, 6.97, inlay, 0.01);
  for (let i = 0; i < 16; i++) {
    const big = i % 4 === 0;
    const l = big ? 3.1 : i % 2 ? 1.5 : 2.4;
    const w = big ? 0.42 : i % 2 ? 0.16 : 0.3;
    b.at(0, 0.014 + (big ? 0.004 : 0), 0, (q) => { q.tri([0, 0, 0], [w, 0, l * 0.22], [0, 0, l], { ...inlay, ds: true, bias: big ? 0.007 : 0.005 }).tri([0, 0, 0], [0, 0, l], [-w, 0, l * 0.22], { ...mat(big ? '#6d4a22' : '#59616e', 'stone'), ds: true, bias: big ? 0.007 : 0.005 }); }, { ry: (i / 16) * TAU });
  }
  for (let i = 0; i < 24; i++) b.at(0, 0.013, 0, (q) => q.box(0, 0, 3.72, 0.07, 0.004, 0.6, inlay), { ry: ((i + 0.5) / 24) * TAU });
  // Kanten av gulvet
  b.lathe([[0, -3], [R - 0.6, -3], [R + 0.6, -0.6], [R + 0.6, 0]], 36, DARK, { rep: 12 });

  // Buene: søyler, buer og rekkverk rundt hele rommet. Den bak til venstre er knust av et skip.
  const post = (a, f) => b.at(sin(a) * R, 0, cos(a) * R, f, { ry: a });
  for (let i = 0; i < ARCHES; i++) {
    const a = ((i + 0.5) / ARCHES) * TAU;
    const gone = i === 7;
    post(a, (q) => {
      q.box(0, 0.35, 0, 1.15, 0.7, 1.15, DARK, { top: 0.88 }).box(0, 0.74, 0, 0.98, 0.1, 0.98, STONE);
      const h = gone ? 2.3 : 4.6;
      for (const [x, z] of [[-0.24, 0.2], [0.24, 0.2], [0, -0.22]]) q.cyl(x, 0.78, z, 0.2, h - 0.8, STONE, { n: 9, r2: 0.17 });
      if (!gone) q.box(0, 4.72, 0, 1.0, 0.18, 1.0, STONE).box(0, 4.95, 0, 1.2, 0.3, 1.15, DARK).box(0, 2.6, 0, 0.78, 0.12, 0.78, BRASS);
      else q.at(0, h - 0.1, 0, (w) => w.ball(0, 0, 0, 0.45, STONE, { n: 6, k: 4, sy: 0.5 }));
    });
    // Buen over åpningen
    const a0 = (i / ARCHES) * TAU + TAU / ARCHES / 2;
    const am = a0 + TAU / ARCHES / 2;
    if (i === 6 || i === 7) continue;
    b.at(0, 0, 0, (q) => {
      const n = 7;
      const span = TAU / ARCHES / 2 - 0.05;
      for (let k = 0; k < n; k++) {
        const u0 = -1 + (k / n) * 2;
        const u1 = -1 + ((k + 1) / n) * 2;
        const P = (u, dr, dy) => { const w = am + u * span; return [sin(w) * (R + dr), 4.9 + Math.sqrt(Math.max(0, 1 - u * u)) * 1.65 + dy, cos(w) * (R + dr)]; };
        for (const [dr, s] of [[-0.34, 1], [0.34, -1]]) { const A = [P(u0, dr, 0), P(u1, dr, 0), P(u1, dr, 0.55), P(u0, dr, 0.55)]; if (s > 0) q.quad(A[1], A[0], A[3], A[2], STONE, 1, 0.6); else q.quad(...A, STONE, 1, 0.6); }
        q.quad(P(u0, -0.34, 0), P(u1, -0.34, 0), P(u1, 0.34, 0), P(u0, 0.34, 0), { ...DARK, ds: true }, 1, 0.6);
      }
    });
    // Rekkverk av smijern
    for (const y of [0.55, 1.05]) { const e0 = a0 + 0.07; const e1 = a0 + TAU / ARCHES - 0.07; for (let k = 0; k < 4; k++) { const w0 = e0 + ((e1 - e0) * k) / 4; const w1 = e0 + ((e1 - e0) * (k + 1)) / 4; b.rod([sin(w0) * R, y, cos(w0) * R], [sin(w1) * R, y, cos(w1) * R], 0.035, IRON, 5); } }
    for (let k = 1; k < 9; k++) { const w = a0 + (k / 9) * (TAU / ARCHES); b.rod([sin(w) * R, 0, cos(w) * R], [sin(w) * R, 1.05, cos(w) * R], 0.02, IRON, 4); }
  }
  // Ringen over buene og ribbene som holder kuppelen
  for (let i = 0; i < 36; i++) { const a = (i / 36) * TAU; const c = ((i + 1) / 36) * TAU; const P = (w, rr, y) => [sin(w) * rr, y, cos(w) * rr]; b.quad(P(c, R - 0.5, 6.9), P(a, R - 0.5, 6.9), P(a, R - 0.5, 7.6), P(c, R - 0.5, 7.6), STONE, 1, 0.5).quad(P(a, R - 0.5, 6.9), P(c, R - 0.5, 6.9), P(c, R + 0.5, 6.9), P(a, R + 0.5, 6.9), DARK, 1, 0.5); }
  for (let i = 0; i < ARCHES; i++) {
    const a = ((i + 0.5) / ARCHES) * TAU;
    let p = [sin(a) * (R - 0.4), 7.4, cos(a) * (R - 0.4)];
    for (let k = 1; k <= 5; k++) { const u = (k / 5) * Math.PI * 0.46; const q = [sin(a) * (R - 0.4) * cos(u), 7.4 + sin(u) * 5, cos(a) * (R - 0.4) * cos(u)]; b.rod(p, q, 0.15, BRASS, 5); p = q; }
  }
  for (const [rr, y] of [[7.6, 9.8], [4.6, 11.6]]) b.at(0, y, 0, (q) => q.ring(rr, 0.09, IRON, { n: 30, k: 4 }));

  // Statuer mellom søylene
  for (const i of [4, 5, 8, 9]) { const a = (i / ARCHES) * TAU + TAU / ARCHES / 2 + (i < 6 ? 0.26 : 0.0); b.at(sin(a) * 8.1, 0, cos(a) * 8.1, statue, { ry: a + Math.PI, s: 1.08 }); }

  // Sokkelen til fyrlinsen, med trapp
  b.at(0, 0, -5.4, (q) => {
    for (let k = 0; k < 4; k++) q.cyl(0, k * 0.17, 0, 2.75 - k * 0.3, 0.17, k % 2 ? STONE : DARK, { n: 20, rep: 8 });
    q.lathe([[1.5, 0.68], [1.15, 0.86], [0.8, 1.5], [0.95, 1.78], [1.35, 1.9], [1.35, 2.02], [0, 2.02]], 18, [BRASS, IRON, BRASS, BRASS, IRON, IRON]);
    for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; q.rod([sin(a) * 1.28, 2, cos(a) * 1.28], [sin(a) * 1.5, 4.9, cos(a) * 1.5], 0.05, BRASS, 5); }
    q.at(0, 4.95, 0, (w) => w.lathe([[1.62, 0], [1.66, 0.12], [1.2, 0.4], [0.5, 0.78], [0.12, 1.0], [0, 1.0]], 18, [BRASS, metal('#3c7a6c', 0.5), metal('#3c7a6c', 0.5), BRASS, BRASS]));
    q.rod([0, 5.9, 0], [0, 12, 0], 0.07, IRON, 5);
    // Løvetann av kobberrør ned i gulvet
    for (const s of [-1, 1]) q.rod([s * 1.1, 1.1, 0.5], [s * 2.1, 0.95, 0.9], 0.12, metal('#a85f34', 0.8), 8).rod([s * 2.1, 0.95, 0.9], [s * 2.6, 0.2, 1.1], 0.12, metal('#a85f34', 0.8), 8).ball(s * 2.1, 0.95, 0.9, 0.17, BRASS, { n: 8, k: 5 }).ball(s * 2.6, 0.2, 1.1, 0.2, BRASS, { n: 8, k: 5 });
  });

  // Skipsbaugen som har brutt seg gjennom buen bak til venstre
  b.at(-7.4, 0.2, -6.2, (q) => {
    const W = mat('#5f412b', 'planks');
    const W2 = mat('#4a3222', 'planks');
    const prof = (z) => { const k = Math.min(1, (z + 0.2) / 4.6); return [1.75 * Math.sqrt(k), -1.2 + (1 - k) * 1.0, 2.6 + (1 - k) * 0.9]; };
    for (let i = 0; i < 7; i++) {
      const z0 = i * 0.8;
      const z1 = z0 + 0.8;
      const [w0, l0, h0] = i ? prof(z0) : [0.04, 0.2, 3.4];
      const [w1, l1, h1] = prof(z1);
      for (const s of [-1, 1]) {
        const A = [[s * w0 * 0.3, l0, -z0], [s * w1 * 0.3, l1, -z1], [s * w1, (l1 + h1) / 2, -z1], [s * w0, (l0 + h0) / 2, -z0], [s * w1 * 1.12, h1, -z1], [s * w0 * 1.12, h0, -z0]];
        const f = (a, c, d, e, m) => (s > 0 ? q.quad(a, c, d, e, m, 1.5, 1) : q.quad(c, a, e, d, m, 1.5, 1));
        f(A[0], A[1], A[2], A[3], { ...W2, ds: true });
        f(A[3], A[2], A[4], A[5], { ...W, ds: true });
        q.rod([s * w0 * 1.14, h0, -z0], [s * w1 * 1.14, h1, -z1], 0.08, BRASS, 5);
      }
      q.quad([-w0 * 1.1, h0 - 0.25, -z0], [w0 * 1.1, h0 - 0.25, -z0], [w1 * 1.1, h1 - 0.25, -z1], [-w1 * 1.1, h1 - 0.25, -z1], { ...W2, ds: true }, 2, 1);
    }
    q.rod([0, 3.3, 0.1], [0, 4.9, 2.2], 0.11, W, 7, 0.05);
    q.rod([0, 2.6, -3.2], [0.5, 7.6, -4.4], 0.16, W, 7, 0.1).rod([-1.8, 5.6, -3.6], [2.6, 5.9, -4.2], 0.08, W, 6);
    for (let k = 0; k < 5; k++) q.quad([-1.6 + k * 0.8, 5.7, -3.8], [-0.8 + k * 0.8, 5.72, -3.85], [-0.85 + k * 0.8, 4.4 - (k % 3) * 0.5, -3.5], [-1.5 + k * 0.8, 4.2 - (k % 2) * 0.6, -3.45], { c: '#a59c86', ds: true });
  }, { ry: 0.85, rx: -0.12, s: 0.92 });
  // Steinblokker og planker etter sammenstøtet
  for (let i = 0; i < 18; i++) { const x = -7.6 + r() * 4; const z = -5.6 + r() * 3.4; if (Math.hypot(x, z + 5.4) < 3) continue; b.at(x, 0.12 + r() * 0.1, z, (q) => (i % 3 ? q.box(0, 0, 0, 0.3 + r() * 0.5, 0.25 + r() * 0.25, 0.3 + r() * 0.4, STONE) : q.box(0, 0, 0, 1.3, 0.07, 0.2, mat('#5f412b', 'planks'))), { ry: r() * 6, rz: (r() - 0.5) * 0.5 }); }
  // Høyre side: tauverk, kasser, ekstra linseringer og verktøy
  b.at(6.3, 0, -3.9, (q) => {
    q.box(0, 0.45, 0, 0.95, 0.9, 0.95, mat('#8a5f3a', 'planks')).box(0.95, 0.35, 0.35, 0.7, 0.7, 0.7, mat('#79522f', 'planks')).box(0.2, 1.2, -0.05, 0.62, 0.6, 0.62, mat('#8a5f3a', 'planks'));
    for (let k = 0; k < 4; k++) q.at(-1.1, 0.07 + k * 0.1, 0.5, (w) => w.ring(0.42 - k * 0.03, 0.06, mat('#b39a68', 'bark'), { n: 14, k: 5 }));
    q.at(1.1, 1.0, -0.7, (w) => w.ring(0.95, 0.1, { c: '#b9d8d2', spec: 1 }, { n: 20, k: 5 }), { rx: 1.25 });
  }, { ry: -0.5 });
  // Faner mellom buene bak
  for (const [a, c] of [[0.36, '#7c2f2a'], [0.64, '#2f4f6a']]) { const w = (a + 0.0) * TAU; b.at(sin(w) * 8.7, 6.5, cos(w) * 8.7, (q) => { q.rod([-0.75, 0, 0], [0.75, 0, 0], 0.05, BRASS, 5); for (let k = 0; k < 4; k++) q.quad([-0.6 + k * 0.3, -2.4 - (k % 2) * 0.35, 0.06 * (k % 2)], [-0.3 + k * 0.3, -2.4 - ((k + 1) % 2) * 0.35, 0.06 * ((k + 1) % 2)], [-0.3 + k * 0.3, 0, 0], [-0.6 + k * 0.3, 0, 0], { ...mat(c, 'cloth'), ds: true }); q.at(0, -1.1, 0.07, (e) => e.extrude([[0, -0.36], [0.2, 0], [0, 0.36], [-0.2, 0]], 0.02, { c: '#d9a94e', ds: true })); }, { ry: w + Math.PI }); }

  // ---- langt borte: skjær, vrak og klipper i havet
  for (let i = 0; i < 26; i++) { const a = (i / 26) * TAU + r() * 0.2; const d = 26 + r() * 26; b.at(sin(a) * d, -10, cos(a) * d, (q) => q.lathe([[2.6, 0], [1.7, 3], [0.8, 5.5 + r() * 5], [0, 7 + r() * 6]], 6, mat('#39424f', 'stone'), { phase: i })); }
  for (const [a, d, s] of [[2.75, 40, 1.4], [3.75, 46, 1.7], [2.2, 52, 1.6]]) b.at(sin(a) * d, -9, cos(a) * d, (q) => { q.lathe([[4, 0], [3, 2.5], [0, 3.4]], 7, mat('#39424f', 'stone')).cyl(0, 2, 0, 0.9, 8, mat('#7d8797', 'blocks'), { n: 9, r2: 0.6 }).cyl(0, 10, 0, 0.6, 1, { c: '#ffcf7a', em: 1, nf: true }, { n: 8 }).cone(0, 11, 0, 0.9, 1, '#5c2f2a', 8); }, { s });
}

/** Linsen som snur seg: glassringer rundt en glødende kjerne. */
const LENS = (b) => {
  b.ball(0, 0, 0, 0.42, { c: '#fff0c0', em: 1, nf: true }, { n: 12, k: 8 });
  for (let i = 0; i < 4; i++) b.at(0, 0, 0, (q) => {
    for (const [rr, w] of [[0.28, 0.12], [0.52, 0.1], [0.76, 0.09], [0.98, 0.08]]) q.at(0, 0, 1.02, (e) => e.ring(rr, w * 0.5, { c: rr < 0.4 ? '#ffe9a8' : '#ffcb6a', em: 0.75 }, { n: 22, k: 4 }), { rx: Math.PI / 2 });
    for (let k = 0; k < 8; k++) { const a = (k / 8) * TAU; q.rod([sin(a) * 0.2, cos(a) * 0.2, 1.02], [sin(a) * 1.05, cos(a) * 1.05, 1.02], 0.018, BRASS, 4); }
  }, { ry: (i / 4) * TAU });
  for (const y of [-1.18, 1.18]) b.cyl(0, y - 0.05, 0, 1.22, 0.1, BRASS, { n: 20 });
  for (let i = 0; i < 4; i++) { const a = ((i + 0.5) / 4) * TAU; b.rod([sin(a) * 1.3, -1.2, cos(a) * 1.3], [sin(a) * 1.3, 1.2, cos(a) * 1.3], 0.06, BRASS, 5); }
};
const cache = {};
const M = (k, f) => (cache[k] = cache[k] || model(f));
const beam = (b) => { for (const [w, a] of [[1, 0.035], [0.6, 0.05]]) for (let i = 0; i < 8; i++) { const p = (k, r2, z) => [sin((k / 8) * TAU) * r2 * w, cos((k / 8) * TAU) * r2 * w, z]; b.quad(p(i, 0.75, 1.1), p(i + 1, 0.75, 1.1), p(i + 1, 4.6, 34), p(i, 4.6, 34), { c: '#ffdf9a', em: 1, a, ds: true, nf: true }); } };

/** Alt som beveger seg. */
export function liveLighthouse(r, t, o) {
  // Havet langt nede, i tre lag bølger
  const sea = M('sea', (b) => { for (let i = -9; i < 9; i++) for (let k = -9; k < 9; k++) if (Math.hypot(i + 0.5, k + 0.5) < 9.2) { const s = 7; const h = (x, z) => 0.8 * sin(x * 1.7 + z * 0.9) + 0.6 * cos(z * 1.3 - x * 0.6); b.quad([i * s, h(i, k + 1), (k + 1) * s], [(i + 1) * s, h(i + 1, k + 1), (k + 1) * s], [(i + 1) * s, h(i + 1, k), k * s], [i * s, h(i, k), k * s], { ...mat('#2c4a5c', 'water'), lod: 16, spec: 0.5 }, 1.4, 1.4); } });
  r.with(() => r.mesh(sea, o), 2.5 * sin(t * 0.35), -11 + 0.5 * sin(t * 0.7), 3 * cos(t * 0.28), 0.02 * sin(t * 0.5), 0, 0.025 * sin(t * 0.6));
  const crest = M('crest', (b) => { for (let i = 0; i < 9; i++) b.at(i * 1.5 - 6, 0, 0, (q) => q.lathe([[1.1, 0], [0.7, 0.8 + 0.4 * sin(i * 1.9)], [0, 1.5 + 0.5 * sin(i * 1.9)]], 5, i % 3 ? mat('#36586b', 'water') : mat('#cfdfe6', 'water'), { sz: 0.6 })); });
  for (let i = 0; i < 14; i++) { const a = (i / 14) * TAU + 0.4; const d = 22 + (i % 4) * 7 - ((t * 2 + i * 3) % 7); const u = 0.5 + 0.5 * sin(t * 0.9 + i * 1.7); r.with(() => r.mesh(crest, o), sin(a) * d, -11.4 + u * 1.6, cos(a) * d, 0, a, 0, 1 + u * 0.5); }
  // Sprut som slår opp mot skjærene og fyret
  for (let k = 0; k < 4; k++) { const p = (t * 0.32 + k * 0.27) % 1; const s = Math.floor(t * 0.32 + k * 0.27); const a = Math.PI + (hash01(s * 7 + k) - 0.5) * 2.6; if (p < 0.6) for (let i = 0; i < 90; i++) { const h = hash01(i * 3 + k); const u = p / 0.6; const d = 11.5 + hash01(i * 5) * 3; r.dot([sin(a + (h - 0.5) * 0.5) * d, -8 + sin(u * Math.PI) * (6 + h * 6), cos(a + (h - 0.5) * 0.5) * d], 0.1 + h * 0.16, [204, 220, 230], 0.7 * (1 - u)); } }
  // Et skip som leter seg fram mellom skjærene, med lykter i riggen
  const ship = M('ship', (b) => { MODELS.ship.build(b); for (const [x, y] of [[-1.1, 0.95], [0, 2.1], [1.25, 1.0], [0.5, 0.85]]) b.ball(x, y, 0.25, 0.09, { c: '#ffd27a', em: 1, nf: true }, { n: 6, k: 4 }); });
  r.with(() => r.mesh(ship, { em: 0.12 }), 19 - ((t * 0.25) % 8), -9.6 + 0.5 * sin(t * 0.9), -17, 0.06 * sin(t * 1.1), 2.7, 0.1 * sin(t * 0.8), 2.6);
  // Fyrlinsen og tannhjulene
  r.with(() => {
    r.with(() => r.mesh(M('lens', LENS), o), 0, 3.5, 0, 0, t * 0.55);
    for (let i = 0; i < 4; i++) r.with(() => r.mesh(M('beam', beam), o), 0, 3.5, 0, 0.02, t * 0.55 + (i / 4) * TAU);
    r.with(() => r.mesh(M('g1', (b) => gear(b, 1.05, 22, 0.14, BRASS)), o), 0, 1.45, 0, 0, t * 0.55);
    r.with(() => r.mesh(M('g2', (b) => gear(b, 0.62, 13, 0.16, IRON)), o), 1.55, 1.45, 0.45, 0, -t * 0.93);
    r.with(() => r.mesh(M('g3', (b) => gear(b, 0.8, 17, 0.14, metal('#a85f34', 0.8))), o), -1.62, 1.45, 0.6, 0, -t * 0.72);
    r.with(() => r.mesh(M('g2', null), o), -2.1, 1.0, 1.35, Math.PI / 2, 0, t * 0.93);
  }, 0, 0, -5.4);
  const f = 0.92 + 0.08 * sin(t * 9) * sin(t * 5.3);
  // Strålen sveiper over scenen, så lyset lever
  const sw = Math.max(0, cos((t * 0.55 * 4) % TAU)) ** 3;
  r.points.push({ p: [0, 3.5, -3.9], r: 15, c: [1, 0.7, 0.32], i: (1.15 + 0.6 * sw) * f });
  for (const x of [-6.1, 6.1]) r.points.push({ p: [x, 2.2, -4.6], r: 5, c: [1, 0.62, 0.28], i: 0.7 * f });
  // Kjettinger og lamper som svinger i vinden
  for (const [x, z, l, k] of [[-4.6, -1.8, 5.6, 0], [4.9, -2.4, 5.1, 1], [2.6, -7.6, 6.6, 2], [-3, -8.2, 6.2, 3]]) r.with(() => {
    r.mesh(M(`ch${k}`, (b) => { for (let i = 0; i < l / 0.2; i++) b.at(0, -i * 0.2, 0, (q) => q.ring(0.075, 0.022, IRON, { n: 6, k: 4 }), { rx: Math.PI / 2, rz: i % 2 ? 1.57 : 0 }); if (k < 2) b.cyl(0, -l - 0.45, 0, 0.2, 0.42, { c: '#ffc268', em: 1 }, { n: 8 }).cyl(0, -l - 0.5, 0, 0.26, 0.07, BRASS, { n: 8 }).cyl(0, -l - 0.04, 0, 0.28, 0.16, BRASS, { n: 8, r2: 0.06 }); else b.at(0, -l - 0.2, 0, (q) => q.extrude([[-0.05, 0.2], [0.05, 0.2], [0.05, -0.1], [0.22, 0.02], [0.2, -0.16], [0, -0.3], [-0.2, -0.16], [-0.1, -0.12]], 0.07, IRON)); }), o);
  }, x, 10.6, z, 0.07 * sin(t * 1.1 + k), 0, 0.1 * sin(t * 1.3 + k * 2));
  // Måker, og regn som driver forbi åpningene
  for (let i = 0; i < 5; i++) { const a = t * 0.25 + i * 1.3; r.with(() => r.mesh(M('gull', (b) => b.tri([-0.6, 0.12, 0], [0, 0, -0.16], [0, 0, 0.16], { c: '#dfe6ea', ds: true, em: 0.2 }).tri([0.6, 0.12, 0], [0, 0, 0.16], [0, 0, -0.16], { c: '#dfe6ea', ds: true, em: 0.2 })), o), sin(a) * 17, 3 + sin(t + i) * 2, -14 + cos(a) * 8, 0, a, 0, 1, 1.6 * sin(t * 8 + i * 2), 1); }
  for (let i = 0; i < 230; i++) { const a = hash01(i) * TAU; const d = 11 + hash01(i * 3) * 12; const y = 10 - ((hash01(i * 5) + t * (1.5 + hash01(i * 7) * 0.4)) % 1) * 20; for (let k = 0; k < 3; k++) r.dot([sin(a) * d + k * 0.05, y + k * 0.22, cos(a) * d], 0.045, [176, 196, 214], 0.5); }
  // Dis og gnister inne i rommet
  for (let i = 0; i < 26; i++) { const k = (t * (0.05 + hash01(i) * 0.05) + hash01(i * 3)) % 1; const a = hash01(i * 7) * TAU + t * 0.1; const d = 1.5 + hash01(i * 11) * 5.5; r.dot([sin(a) * d, 0.3 + k * 5, -2 + cos(a) * d * 0.8], 0.035, [255, 206, 130], 0.9 * sin(k * Math.PI)); }
}

/** Lynet: hvor kraftig det lyser akkurat nå (0–1). */
export function lightning(t) {
  const s = Math.floor(t / 3.4);
  const l = t - s * 3.4 - 0.4 - hash01(s * 7) * 2;
  return l > 0 && l < 0.5 ? (l < 0.08 ? 1 : l < 0.15 ? 0.25 : l < 0.24 ? 0.85 : Math.max(0, 1 - l * 2) * 0.5) : 0;
}

/** Selve lynet ute over havet. */
export function drawBolt(r, t) {
  const k = lightning(t);
  if (k < 0.2) return;
  const s = Math.floor(t / 3.4);
  const a = Math.PI + (hash01(s * 13) - 0.5) * 1.9;
  let p = [sin(a) * 44, 24, cos(a) * 44];
  const bolt = model((b) => {
    for (let i = 0; i < 9; i++) {
      const q = [p[0] + (hash01(s * 3 + i) - 0.5) * 5, p[1] - 3.8, p[2] + (hash01(s * 5 + i) - 0.5) * 3];
      b.rod(p, q, 0.2, { c: '#eef4ff', em: 1, nf: true }, 4);
      if (i % 3 === 1) b.rod(q, [q[0] + (hash01(i + s) - 0.5) * 9, q[1] - 4, q[2]], 0.1, { c: '#dfe9ff', em: 1, nf: true }, 3);
      p = q;
    }
  });
  r.mesh(bolt, { a: Math.min(1, k * 1.2) });
}
