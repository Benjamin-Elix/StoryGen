// Tingene som kan dukke opp i 3D-scenene: planeter, vulkaner, skip, dyr, oppfinnelser …
// Hver ting er bygget av enkle former, står på bakken (y = 0) og er ca. 1,5–3 enheter høy.
//   w, h   omtrentlig bredde og høyde (kameraet rammer inn etter dette)
//   y      svever så høyt over bakken (mangler = står på bakken)
//   idle   rolig bevegelse: spin (snurrer sakte), bob (vugger), sway (svaier), still
//   build  lager modellen – eller flere navngitte modeller, som draw() setter sammen og animerer
import { model, rgb, triangulate } from './r3d.js';
import { mat, earthTex, tex } from './textures.js';
import { hash01 } from '../rng.js';

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;
const steel = () => mat('#aeb8c6', 'metal');
const wood = (c = '#a3683c') => mat(c, 'planks');
const stone = (c = '#a9a59c') => mat(c, 'stone');
const block = (c) => mat(c, 'blocks');
const glow = (c, em = 0.9) => ({ c, em });
const GOLD = { c: '#f0c030', em: 0.18 };

const heartPts = (s = 1) => {
  const out = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU;
    out.push([-(16 * sin(a) ** 3) * 0.06 * s, (13 * cos(a) - 5 * cos(2 * a) - 2 * cos(3 * a) - cos(4 * a)) * 0.06 * s]);
  }
  return out;
};
// Sverd i riktig målestokk, side om side: 1 cm = 0,022. hilt = skjeftet i cm, 0 = tresverd.
const CM = 0.022;
const standing = (b, x, cm, hilt, wrap) => b.at(x, 0.2, 0, (q) => {
  const L = cm * CM;
  const h = hilt * CM;
  const e = [];
  const N = 10;
  const bend = (u) => -0.16 * u * u;
  if (!hilt) {
    const w = (u) => 0.045 + 0.045 * u + (u > 0.55 ? 0.03 * sin((u - 0.55) * 7) : 0);
    for (let i = 0; i <= N; i++) e.push([bend(i / N) * 0.5 + w(i / N), (L * i) / N]);
    for (let i = N; i >= 0; i--) e.push([bend(i / N) * 0.5 - w(i / N), (L * i) / N]);
    q.extrude(e, 0.09, mat('#9a7046', 'planks'), mat('#c49a66', 'planks'));
    return;
  }
  for (let i = 0; i <= N; i++) e.push([bend(i / N) + (i === N ? -0.02 : 0.045), h + ((L - h) * i) / N]);
  for (let i = N; i >= 0; i--) e.push([bend(i / N) - 0.035, h + ((L - h) * i) / N]);
  q.extrude(e, 0.03, { ...mat('#dfe7ef', 'plate'), spec: 1 }, { ...mat('#f6fafe', 'plate'), spec: 1 });
  q.cyl(0, h - 0.02, 0, 0.11, 0.03, '#2f2a2a', { n: 12 }).cyl(0, 0, 0, 0.045, h, mat(wrap, 'cloth'), { n: 8 });
  for (let i = 0; i < 6; i++) q.at(0, 0.05 + (i * (h - 0.06)) / 6, 0, (w) => w.box(0, 0, 0, 0.06, 0.04, 0.095, '#e6dcc4'), { rx: 0.78 });
});
const rack = (b) => b.box(0, 0.1, 0, 1.5, 0.2, 0.42, mat('#4a3222', 'planks'), { top: 0.92 }).box(0, 0.235, 0, 1.2, 0.05, 0.26, mat('#6b4a30', 'planks'));
const starPts = (R, r, n = 5) => Array.from({ length: n * 2 }, (_, i) => {
  const a = (i / (n * 2)) * TAU;
  const q = i % 2 ? r : R;
  return [-sin(a) * q, cos(a) * q];
});
const boltPts = (s = 1) => [[0.1, 1.5], [-0.62, 0.55], [-0.12, 0.6], [-0.42, -0.2], [0, -0.14], [-0.18, -1.1], [0.62, 0.22], [0.14, 0.2], [0.55, 1.5]].map(([x, y]) => [x * s, y * s]);

// Hjul
const wheel = (b, x, y, z, r, d = 0.16) => b.at(x, y, z, (q) => {
  q.cyl(0, -d / 2, 0, r, d, '#26252d', { n: 9 });
  q.cyl(0, -d / 2 - 0.01, 0, r * 0.5, d + 0.02, '#c9cfd8', { n: 6 });
}, { rx: Math.PI / 2 });

// Firbeint dyr som ser mot −x … +x (hodet mot +x)
const beast = (b, o) => {
  const { c, leg = c, L = 1.5, H = 1, r = 0.42, lw = 0.13 } = o;
  b.at(0, H, 0, (q) => q.lathe([[0, -L / 2], [r * 0.85, -L * 0.42], [r, 0], [r * 0.9, L * 0.4], [0, L / 2]], 8, c, { rep: 2 }), { rz: -Math.PI / 2 });
  for (const x of [-L * 0.34, L * 0.34]) for (const z of [-r * 0.6, r * 0.6]) {
    b.rod([x, H - r * 0.4, z], [x, 0.12, z], lw, leg, 6, lw * 0.8);
    b.box(x + 0.03, 0.07, z, lw * 2.3, 0.14, lw * 2, o.hoof || '#3a3030');
  }
};

const eyeDot = (b, x, y, z, r = 0.07) => {
  b.ball(x, y, z, r, '#fbfaf4', { n: 6, k: 4 });
  b.ball(x + r * 0.35, y, z + Math.sign(z) * r * 0.6, r * 0.6, '#16141a', { n: 5, k: 3 });
};

export const MODELS = {
  // ---------------------------------------------------------------- verdensrommet
  earth: { w: 2.3, h: 2.3, y: 0.35, idle: 'spin', view: 0.2, build: (b) => b.ball(0, 1.15, 0, 1.12, { c: '#ffffff', tex: earthTex(), em: 0.12 }, { n: 20, k: 12 }) },
  moon: { w: 2, h: 2, y: 0.5, idle: 'spin', build: (b) => b.ball(0, 1, 0, 1, mat('#dcdad2', 'crater'), { n: 16, k: 10 }) },
  mars: { w: 2.1, h: 2.1, y: 0.45, idle: 'spin', build: (b) => b.ball(0, 1.05, 0, 1.05, mat('#d8693c', 'crater'), { n: 16, k: 10 }) },
  sun: {
    w: 2.6, h: 2.6, y: 0.4, idle: 'spin', light: ['#ffc04a', 9, 0.9],
    build: (b) => {
      b.ball(0, 1.3, 0, 1, { c: '#ffffff', tex: tex('lava'), em: 1, nf: true }, { n: 14, k: 9 });
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * TAU;
        b.at(sin(a) * 1.02, 1.3 + cos(a) * 1.02, 0, (q) => q.cone(0, 0, 0, 0.17, i % 2 ? 0.3 : 0.46, glow('#ffb52e', 1), 4), { rz: -a });
      }
    },
  },
  saturn: {
    w: 3.2, h: 2, y: 0.55, idle: 'spin',
    build: (b) => b.at(0, 1.05, 0, (q) => {
      q.lathe([[0, -0.85], [0.45, -0.7], [0.75, -0.36], [0.84, 0], [0.75, 0.36], [0.45, 0.7], [0, 0.85]], 14, ['#c89a5c', '#dcb274', '#ecd09a', '#d9a868', '#e9c88c', '#c89a5c']);
      q.lathe([[1.05, 0.01], [1.3, 0.01]], 22, { c: '#e7d3a2', ds: true });
      q.lathe([[1.36, 0.01], [1.62, 0.01]], 22, { c: '#b99c74', ds: true });
    }, { rz: 0.32, rx: 0.16 }),
  },
  blackhole: {
    w: 3.4, h: 2.4, y: 0.4, idle: 'still',
    models: {
      disc: (b) => {
        b.lathe([[0.9, 0], [1.15, 0.03]], 24, { c: '#fff2c4', ds: true, em: 1 });
        b.lathe([[1.15, 0.03], [1.45, 0.01]], 24, { c: '#ffac3a', ds: true, em: 1 });
        for (let i = 0; i < 24; i += 2) b.at(0, 0, 0, (q) => q.tri([1.4, 0.02, -0.16], [1.4, 0.02, 0.16], [1.85, 0, 0.3], { c: '#e0521e', ds: true, em: 0.9 }), { ry: (i / 24) * TAU });
      },
      hole: (b) => b.ball(0, 0, 0, 0.82, { c: '#020207', em: 1, nf: true }, { n: 16, k: 10 }),
      halo: (b) => b.lathe([[0.84, 0], [0.98, 0]], 24, { c: '#ffd98a', ds: true, em: 1 }),
    },
    draw(r, M, t, o) {
      r.with(() => {
        r.mesh(M.hole, o);
        r.with(() => r.mesh(M.halo, o), 0, 0, 0, Math.PI / 2);
        r.with(() => r.mesh(M.disc, o), 0, 0, 0, 0.24, t * 1.5, 0);
      }, 0, 1.2, 0, 0, 0, 0.2);
    },
  },
  galaxy: {
    w: 3.2, h: 1.8, y: 0.5, idle: 'still',
    models: {
      g: (b) => {
        b.ball(0, 0, 0, 0.3, glow('#fff0c0', 1), { n: 8, k: 5, sy: 0.6 });
        for (let a = 0; a < 2; a++) for (let i = 0; i < 46; i++) {
          const k = i / 46;
          const an = a * Math.PI + k * 5.2 + (hash01(i * 7 + a) - 0.5) * 0.5;
          const R = 0.3 + k * 1.3;
          b.ball(sin(an) * R, (hash01(i + 90) - 0.5) * 0.12, cos(an) * R, 0.035 + hash01(i * 3) * 0.05, glow(['#bcd4ff', '#ff9fd0', '#ffffff', '#8fb0ff'][i % 4], 1), { n: 4, k: 2 });
        }
      },
    },
    draw: (r, M, t, o) => r.with(() => r.mesh(M.g, o), 0, 1.2, 0, 0.5, t * 0.8, 0.15),
  },
  star: { w: 2, h: 2, y: 0.6, idle: 'bob', build: (b) => b.at(0, 1, 0, (q) => q.extrude(starPts(1.05, 0.45), 0.34, glow('#ffd83a', 0.55), '#d99a1c')) },
  meteor: {
    w: 2.4, h: 2.2, y: 0.6, idle: 'bob', light: ['#ff8a3a', 5, 0.8],
    models: {
      rock: (b) => b.ball(0, 0, 0, 0.72, mat('#7d6656', 'crater'), { n: 7, k: 5 }),
      fl: (b) => { b.at(0, 0, 0, (q) => q.lathe([[0.78, 0], [0.62, 0.5], [0, 1.7]], 7, [glow('#ff7a1e'), glow('#ffc23a')])); },
    },
    draw(r, M, t, o) {
      r.with(() => {
        r.with(() => r.mesh(M.rock, o), 0, 0, 0, t * 2, t);
        r.with(() => r.mesh(M.fl, { ...o, a: 0.75 }), 0, 0, 0, 0, t * 6, 0, 1, 0.9 + 0.16 * sin(t * 21), 1);
      }, -0.3, 0.9, 0, 0, 0, -0.75);
    },
  },
  rocket: {
    w: 1.6, h: 3.1, idle: 'still',
    models: {
      body: (b) => {
        b.at(0, 0.5, 0, (q) => q.lathe([[0, 0], [0.3, 0], [0.44, 0.45], [0.44, 1.4], [0.3, 1.95], [0, 2.5]], 10, ['#c9ced6', '#eef0f4', '#eef0f4', '#d2402f', '#d2402f']));
        b.at(0, 1.75, 0.4, (q) => q.ball(0, 0, 0, 0.17, glow('#7fd0ff', 0.4), { n: 8, k: 4 }));
        for (let i = 0; i < 3; i++) b.at(0, 0.5, 0, (q) => q.extrude([[0.3, 0.05], [0.8, -0.35], [0.8, 0.12], [0.42, 0.72]], 0.08, '#d2402f'), { ry: (i / 3) * TAU + 0.5 });
        b.cyl(0, 0.34, 0, 0.26, 0.18, '#4a4e58', { n: 8, r2: 0.2 });
      },
      fl: (b) => b.lathe([[0, -0.95], [0.2, -0.3], [0.2, 0]], 7, [glow('#ffc23a', 1), glow('#ff7a1e', 1)]),
    },
    draw(r, M, t, o) {
      r.mesh(M.body, o);
      if (o.active) r.with(() => r.mesh(M.fl, o), 0, 0.36, 0, 0, t * 9, 0, 1, 0.9 + 0.3 * sin(t * 37), 1);
    },
  },
  satellite: {
    w: 3, h: 1.6, y: 0.8, idle: 'spin',
    build: (b) => b.at(0, 0.8, 0, (q) => {
      q.box(0, 0, 0, 0.6, 0.7, 0.6, mat('#d8b34a', 'metal'));
      for (const s of [-1, 1]) {
        q.rod([s * 0.3, 0, 0], [s * 0.55, 0, 0], 0.05, '#8a90a0', 4);
        q.box(s * 1.02, 0, 0, 0.94, 0.56, 0.05, mat('#3560b8', 'tiles'));
      }
      q.at(0, 0.36, 0, (w) => w.lathe([[0.05, 0], [0.36, 0.22]], 9, { c: '#e8ecf2', ds: true }), { rx: 0.5 });
    }, { rz: 0.25 }),
  },
  ufo: {
    w: 2.6, h: 2.2, y: 0.2, idle: 'bob', light: ['#7dffb0', 4, 0.5],
    models: {
      s: (b) => {
        b.at(0, 1.7, 0, (q) => {
          q.lathe([[0, -0.2], [0.5, -0.18], [1.25, 0.02], [0.6, 0.24], [0, 0.26]], 14, mat('#9aa6b8', 'metal'));
          q.lathe([[0.55, 0.22], [0.48, 0.46], [0.26, 0.64], [0, 0.7]], 10, { c: '#9ff0ff', em: 0.45 });
          for (let i = 0; i < 8; i++) q.ball(sin((i / 8) * TAU) * 1.02, -0.06, cos((i / 8) * TAU) * 1.02, 0.09, glow(i % 2 ? '#ff5a6a' : '#ffe14a', 1), { n: 5, k: 3 });
        });
      },
      beam: (b) => b.lathe([[0.95, 0], [0.4, 1.5]], 12, { c: '#9dffc4', a: 0.3, ds: true, em: 1 }),
    },
    draw(r, M, t, o) {
      r.with(() => r.mesh(M.s, o), 0, 0, 0, 0, t * 1.8);
      if (!o.shadow && !o.boom && !(o.beam < 0)) r.with(() => r.mesh(M.beam, { ...o, a: 0.75 + 0.25 * sin(t * 12) }), 0, -(o.beam || 0), 0, 0, 0, 0, 1.1, (1.5 + (o.beam || 0)) / 1.5, 1.1);
    },
  },
  // ---------------------------------------------------------------- naturen
  volcano: {
    w: 3.6, h: 2.7, idle: 'still', light: ['#ff7a2a', 7, 0.9],
    build: (b) => {
      b.lathe([[1.9, 0], [1.35, 0.65], [0.95, 1.3], [0.55, 2]], 11, [mat('#6b4c40', 'stone'), mat('#7a5244', 'stone'), mat('#8a5a46', 'stone')], { open: true });
      b.lathe([[0.55, 2], [0.42, 1.86], [0, 1.84]], 11, ['#4a2f28', { c: '#ffffff', tex: tex('lava'), em: 1 }], { open: true });
      for (const a of [0.15, 2.2, 4.1]) b.at(0, 0, 0, (q) => {
        q.quad([-0.1, 2.02, 0.54], [0.1, 2.02, 0.54], [0.12, 2.0, 0.6], [-0.12, 2.0, 0.6], { c: '#ff9a2e', em: 1, ds: true });
        q.quad([-0.2, 0.66, 1.4], [0.2, 0.66, 1.4], [0.13, 1.99, 0.6], [-0.13, 1.99, 0.6], { c: '#ffffff', tex: tex('lava'), em: 1, ds: true });
        q.quad([-0.42, 0.02, 2.02], [0.42, 0.02, 2.02], [0.2, 0.67, 1.42], [-0.2, 0.67, 1.42], { c: '#ffffff', tex: tex('lava'), em: 1, ds: true });
      }, { ry: a });
    },
    dots(r, t, put) {
      for (let i = 0; i < 44; i++) {
        const T = 1.3;
        const c = t / T + i / 44;
        const k = c - Math.floor(c);
        const h = hash01(i * 91 + Math.floor(c) * 13);
        const h2 = hash01(i * 37 + Math.floor(c) * 7);
        const x = (h - 0.5) * 2.6 * k;
        const z = (h2 - 0.5) * 2.6 * k;
        put(x, 2 + k * (2.4 + h * 2) - k * k * 3.4, z, 0.11 * (1.2 - k * 0.6), k < 0.35 ? [255, 236, 130] : k < 0.7 ? [255, 150, 40] : [220, 70, 30], 1);
      }
      smoke(put, t, 0, 2.2, 0, 10, [92, 80, 84], 1.2);
    },
  },
  tornado: {
    w: 2.6, h: 3.3, idle: 'still',
    models: { ring: (b) => { b.lathe([[0.82, 0], [1, 0.34]], 10, { ...mat('#aab2c0', 'cloth'), ds: true }); } },
    draw(r, M, t, o) {
      for (let i = 0; i < 11; i++) {
        const k = i / 10;
        const R = 0.14 + k ** 1.5 * 1.15;
        r.with(() => r.mesh(M.ring, { ...o, flash: i % 2 ? [[70, 78, 96], 0.22] : o.flash }), sin(t * 3.1 + k * 4) * 0.22 * (1 - k * 0.4), k * 2.95, cos(t * 2.6 + k * 4) * 0.18, 0.06, t * (11 - k * 6) + i, 0.07 * sin(t * 4 + i), R, 1, R);
      }
    },
    dots(r, t, put) {
      for (let i = 0; i < 26; i++) {
        const k = (hash01(i) + t * 0.35) % 1;
        const a = t * 9 + i * 2.4;
        const R = 0.5 + k * 1.3;
        put(sin(a) * R, k * 3, cos(a) * R, 0.08 + hash01(i * 5) * 0.08, i % 3 ? [120, 92, 64] : [92, 132, 70], 1);
      }
    },
  },
  wave: {
    w: 4.2, h: 2.7, idle: 'still',
    models: {
      // Massiv bølge: et lukket tverrsnitt (krummer seg mot +x) trukket sidelengs, lavere i endene.
      w: (b) => {
        const blue = mat('#2f86c9', 'water');
        const deep = mat('#256fae', 'water');
        const light = mat('#58b0e2', 'water');
        const foam = mat('#f4fbff', 'cloth');
        // [x, y, farge på flaten fra dette punktet til det neste] – mot klokka
        const prof = [[-2.1, -0.25, deep], [1.15, -0.25, light], [0.62, 0.35, light], [0.42, 1, light], [0.6, 1.62, blue], [1.1, 1.82, foam], [1.5, 1.6, foam], [1.62, 1.95, foam], [1.3, 2.4, foam], [0.62, 2.62, foam], [-0.2, 2.3, blue], [-1.05, 1.25, blue], [-1.7, 0.3, blue]];
        const n = 12;
        const Z = 2.5;
        const at = (i) => {
          const z = -Z + (i / n) * 2 * Z;
          const k = 0.42 + 0.58 * cos((z / Z) * 1.25) + 0.05 * sin(i * 2.4);
          const dx = 0.1 * sin(i * 1.7) - 0.5 * (z / Z) ** 2;
          return prof.map(([x, y]) => [x * (0.6 + 0.4 * k) + dx, y < 0 ? y : y * k, z]);
        };
        for (let i = 0; i < n; i++) {
          const A = at(i);
          const B = at(i + 1);
          for (let k = 0; k < prof.length; k++) {
            const q = (k + 1) % prof.length;
            b.quad(B[k], A[k], A[q], B[q], prof[k][2], 0.5, 0.5);
          }
        }
        for (const [i, s] of [[n, 1], [0, -1]]) {
          const P = at(i);
          for (const [p, q, w] of triangulate(P)) {
            const v = (c) => [c[0], c[1], P[0][2]];
            if (s > 0) b.tri(v(p), v(q), v(w), blue);
            else b.tri(v(w), v(q), v(p), blue);
          }
        }
        // Skum ved foten
        for (let i = 0; i < 13; i++) b.ball(1.05 + 0.2 * sin(i * 3) - 0.5 * ((i - 6) / 6) ** 2, 0.04, -2.2 + i * 0.37, 0.2 + 0.08 * sin(i * 5), foam, { n: 6, k: 4, sy: 0.6 });
      },
    },
    draw: (r, M, t, o) => r.with(() => r.mesh(M.w, o), 0, 0, 0, 0, Math.PI - 0.35, 0.03 * sin(t * 2.1), 1 + 0.03 * sin(t * 3), 1 + 0.06 * sin(t * 2.3), 1),
    dots(r, t, put) {
      for (let i = 0; i < 46; i++) {
        const c = t * 0.9 + i / 46;
        const k = c - Math.floor(c);
        const h = hash01(i * 17 + Math.floor(c));
        put(-1.1 - k * 1.3, 2.35 + sin(k * 3) * 0.5 - k * k * 2.2, (h - 0.5) * 3.6, 0.05 + 0.06 * hash01(i), [240, 250, 255], 0.95);
      }
    },
  },
  lightning: {
    w: 1.5, h: 2.8, y: 0.3, idle: 'bob', light: ['#ffe98a', 6, 0.8],
    build: (b) => b.at(0, 1.2, 0, (q) => q.extrude(boltPts(0.95), 0.32, glow('#ffe23a', 0.8), '#e09a1a')),
  },
  cloud: {
    w: 2.6, h: 1.5, y: 1.1, idle: 'bob',
    build: (b) => { for (const [x, y, z, s] of [[0, 0.5, 0, 0.62], [-0.65, 0.38, 0.05, 0.44], [0.66, 0.4, 0, 0.48], [0.22, 0.75, -0.05, 0.46], [-0.3, 0.72, 0.1, 0.4]]) b.ball(x, y, z, s, mat('#dfe6f0', 'cloth'), { n: 8, k: 5, sy: 0.8 }); },
    dots(r, t, put) {
      for (let i = 0; i < 40; i++) {
        const c = t * 1.5 + hash01(i);
        const k = c - Math.floor(c);
        put((hash01(i * 3) - 0.5) * 1.9, 0.1 - k * 1.2, (hash01(i * 7) - 0.5) * 0.8, 0.045, [110, 170, 240], 1);
      }
    },
  },
  mountain: {
    w: 3.4, h: 2.7, idle: 'still',
    build: (b) => {
      const P = (x, z, R, h) => b.at(x, 0, z, (q) => q.lathe([[R, 0], [R * 0.62, h * 0.42], [R * 0.3, h * 0.74], [0, h]], 7, [mat('#7d7a86', 'stone'), mat('#8d8a96', 'stone'), '#f3f7fc'], { phase: x }));
      P(0, 0, 1.5, 2.7);
      P(-1.1, 0.3, 0.9, 1.5);
      P(1.15, 0.25, 0.85, 1.75);
    },
  },
  iceberg: { w: 2.8, h: 2.2, idle: 'sway', build: (b) => { b.lathe([[1.3, 0], [1.05, 0.6], [0.5, 1.6], [0, 2.1]], 6, mat('#bfe4f6', 'ice')); b.at(0.75, 0, 0.2, (q) => q.lathe([[0.6, 0], [0.4, 0.7], [0, 1.2]], 5, mat('#d6f0fb', 'ice'))); } },
  fire: {
    w: 1.8, h: 2, idle: 'still', light: ['#ff9a3a', 6, 1],
    models: {
      log: (b) => { for (let i = 0; i < 5; i++) b.at(0, 0, 0, (q) => q.rod([0.75, 0.08, 0], [0.05, 0.36, 0], 0.11, mat('#6b4126', 'bark'), 6), { ry: (i / 5) * TAU }); },
      f1: (b) => b.lathe([[0.5, 0.1], [0.56, 0.45], [0.26, 1.1], [0, 1.75]], 6, glow('#ff6a1e', 1)),
      f2: (b) => b.lathe([[0.36, 0.1], [0.4, 0.4], [0.16, 0.85], [0, 1.25]], 6, glow('#ffd23a', 1)),
    },
    draw(r, M, t, o) {
      r.mesh(M.log, o);
      if (o.shadow) return;
      r.with(() => r.mesh(M.f1, { ...o, a: 0.8 }), 0, 0, 0, 0.06 * sin(t * 9), t * 2.2, 0.08 * sin(t * 11), 1, 1 + 0.16 * sin(t * 17), 1);
      r.with(() => r.mesh(M.f2, o), 0, 0, 0.12, 0.05 * sin(t * 13), -t * 3, 0.06 * sin(t * 8), 1, 1 + 0.2 * sin(t * 23 + 1), 1);
    },
    dots: (r, t, put) => sparks(put, t, 0, 0.6, 0, 22, 1.1),
  },
  tree: {
    w: 2.2, h: 2.9, idle: 'sway',
    build: (b) => {
      b.cyl(0, 0, 0, 0.2, 1.1, mat('#7a4f30', 'bark'), { n: 6, r2: 0.15 });
      for (const [x, y, z, s] of [[0, 1.75, 0, 0.82], [-0.5, 1.4, 0.15, 0.5], [0.52, 1.5, 0, 0.52], [0.1, 2.35, 0, 0.5]]) b.ball(x, y, z, s, mat('#4f9a44', 'leaves'), { n: 7, k: 5 });
    },
  },
  flower: {
    w: 1.6, h: 2.5, idle: 'sway',
    build: (b) => {
      b.rod([0, 0, 0], [0.05, 1.7, 0], 0.07, '#4a9a44', 5);
      for (const s of [-1, 1]) b.at(0, 0.6, 0, (q) => q.ball(0.34, 0, 0, 0.34, '#57ad4e', { n: 6, k: 3, sy: 0.2, sz: 0.5 }), { ry: s > 0 ? 0 : Math.PI, rz: 0.4 });
      b.at(0.05, 1.85, 0.05, (q) => {
        for (let i = 0; i < 8; i++) q.at(0, 0, 0, (w) => w.ball(0, 0.46, 0, 0.27, i % 2 ? '#f27aa8' : '#f494ba', { n: 6, k: 4, sx: 0.75, sz: 0.4 }), { rz: (i / 8) * TAU });
        q.ball(0, 0, 0.08, 0.28, mat('#f6c83a', 'fur'), { n: 8, k: 4, sz: 0.6 });
      }, { rx: 0.15 });
    },
  },
  mushroom: {
    w: 2, h: 2, idle: 'sway',
    build: (b) => {
      b.lathe([[0.42, 0], [0.3, 0.5], [0.34, 1]], 8, mat('#f1e6d0', 'fur'));
      b.at(0, 0.9, 0, (q) => q.lathe([[0.3, 0.06], [1, 0], [0.92, 0.4], [0.5, 0.85], [0, 0.98]], 10, ['#e0cdb0', '#cf3a2c', '#d9442f', '#d9442f']));
      for (const [a, y, R] of [[0.2, 1.4, 0.88], [1.6, 1.3, 0.94], [3, 1.45, 0.84], [4.6, 1.32, 0.92], [5.5, 1.62, 0.62], [0.9, 1.7, 0.5]]) b.ball(sin(a) * R, y, cos(a) * R, 0.13, '#fff8ec', { n: 6, k: 3 });
    },
  },
  // ---------------------------------------------------------------- bygninger
  pyramid: {
    w: 3.4, h: 2.3, idle: 'still',
    build: (b) => {
      const n = 7;
      for (let i = 0; i < n; i++) b.box(0, 0.16 + i * 0.32, 0, 3.2 * (1 - i / n), 0.32, 3.2 * (1 - i / n), block('#e0b865'), { rep: 1.4 });
      b.box(0, 0.22, 1.6, 0.42, 0.44, 0.06, '#4a3420');
    },
  },
  castle: {
    w: 3.2, h: 3, idle: 'still',
    build: (b) => {
      const S = block('#b4b0a8');
      b.box(0, 0.7, 0, 2.2, 1.4, 1.2, S, { rep: 1 });
      for (const x of [-0.8, -0.4, 0, 0.4, 0.8]) b.box(x, 1.5, 0.52, 0.22, 0.2, 0.16, S);
      for (const x of [-1.15, 1.15]) {
        b.cyl(x, 0, 0.4, 0.42, 2, S, { n: 8, rep: 2 });
        b.cyl(x, 2, 0.4, 0.5, 0.16, S, { n: 8 });
        b.cone(x, 2.16, 0.4, 0.52, 0.75, mat('#b8402f', 'roof'), 8);
        b.rod([x, 2.85, 0.4], [x, 3.2, 0.4], 0.02, '#4d3524', 3);
        b.box(x + 0.15, 3.1, 0.4, 0.28, 0.18, 0.02, '#e8c03a');
        b.box(x, 1.35, 0.81, 0.12, 0.3, 0.04, '#2b2a34');
      }
      b.box(0, 0.42, 0.61, 0.6, 0.84, 0.06, wood('#6f4527'));
      b.box(0, 1.9, -0.2, 0.8, 1.2, 0.8, S, { rep: 1 });
      b.at(0, 2.5, -0.2, (q) => q.lathe([[0.68, 0], [0, 0.7]], 4, mat('#b8402f', 'roof'), { phase: Math.PI / 4 }));
    },
  },
  temple: {
    w: 3.2, h: 2.4, idle: 'still',
    build: (b) => {
      const m = stone('#efe8d8');
      b.box(0, 0.09, 0, 3.1, 0.18, 2, m).box(0, 0.26, 0, 2.8, 0.18, 1.8, m);
      for (let i = 0; i < 5; i++) for (const z of [0.68, -0.68]) {
        b.cyl(-1.16 + i * 0.58, 0.35, z, 0.15, 1.2, m, { n: 8, r2: 0.12 });
        b.box(-1.16 + i * 0.58, 1.58, z, 0.34, 0.08, 0.34, m);
      }
      b.box(0, 1.72, 0, 2.9, 0.22, 1.8, m);
      b.at(0, 1.83, 0, (q) => q.extrude([[-1.5, 0], [1.5, 0], [0, 0.6]], 1.8, m, mat('#c9714a', 'roof')));
    },
  },
  house: {
    w: 2.8, h: 2.6, idle: 'still',
    build: (b) => {
      b.box(0, 0.75, 0, 2.1, 1.5, 1.7, mat('#e9d6b0', 'planks'), { rep: 1.5 });
      b.at(0, 1.5, 0, (q) => q.extrude([[-1.25, 0], [1.25, 0], [0, 0.95]], 1.9, mat('#e9d6b0', 'planks'), mat('#b8483a', 'roof')));
      b.box(0.7, 2.2, -0.3, 0.28, 0.75, 0.28, mat('#a8503c', 'brick'));
      b.box(-0.45, 0.48, 0.87, 0.48, 0.96, 0.06, wood('#7a4a2a'));
      b.ball(-0.3, 0.46, 0.93, 0.035, '#f0c030', { n: 4, k: 3 });
      b.box(0.45, 0.85, 0.86, 0.6, 0.5, 0.04, '#fff6de').box(0.45, 0.85, 0.885, 0.5, 0.4, 0.02, glow('#8fd0f0', 0.2)).box(0.45, 0.85, 0.9, 0.04, 0.4, 0.02, '#fff6de').box(0.45, 0.85, 0.9, 0.5, 0.04, 0.02, '#fff6de');
    },
  },
  skyscraper: {
    w: 1.9, h: 3.6, idle: 'still',
    build: (b) => {
      const g = mat('#9fb2cc', 'windows');
      b.box(0, 0.9, 0, 1.5, 1.8, 1.3, g, { rep: 1 });
      b.box(0, 2.3, 0, 1.1, 1, 1, g, { rep: 1 });
      b.box(0, 3, 0, 0.7, 0.4, 0.7, '#7d8da6');
      b.rod([0, 3.2, 0], [0, 3.8, 0], 0.03, '#59657a', 4);
      b.ball(0, 3.82, 0, 0.06, glow('#ff4a3a', 1), { n: 5, k: 3 });
    },
  },
  bridge: {
    w: 4, h: 2.2, idle: 'still',
    build: (b) => {
      b.box(0, 0.75, 0, 4.2, 0.14, 0.9, mat('#6a7080', 'asphalt'));
      for (const x of [-1.1, 1.1]) for (const z of [-0.42, 0.42]) b.box(x, 1.05, z, 0.16, 2.1, 0.14, '#c8462f');
      for (const x of [-1.1, 1.1]) b.box(x, 1.95, 0, 0.14, 0.14, 0.9, '#c8462f');
      for (const z of [-0.42, 0.42]) for (let i = 0; i < 12; i++) {
        const f = (x) => (Math.abs(x) < 1.1 ? 0.95 + (x / 1.1) ** 2 * 1.1 : 2.05 - (Math.abs(x) - 1.1) * 1.2);
        const x0 = -2.1 + i * 0.35;
        b.rod([x0, Math.max(0.85, f(x0)), z], [x0 + 0.35, Math.max(0.85, f(x0 + 0.35)), z], 0.03, '#c8462f', 3);
        b.rod([x0, 0.8, z], [x0, Math.max(0.85, f(x0)), z], 0.015, '#d9d9e0', 3);
      }
    },
  },
  factory: {
    w: 3.2, h: 2.6, idle: 'still',
    build: (b) => {
      const m = mat('#b5674e', 'brick');
      b.box(0, 0.55, 0, 3, 1.1, 1.5, m, { rep: 1.2 });
      for (let i = 0; i < 3; i++) b.at(-1 + i * 1, 1.1, 0, (q) => q.extrude([[-0.5, 0], [0.5, 0], [-0.5, 0.45]], 1.5, m, '#7d8da6'));
      for (const x of [0.75, 1.2]) b.cyl(x, 1.1, -0.45, 0.17, 1.4, mat('#c9c2b8', 'brick'), { n: 8, r2: 0.13, cap: '#3a3030' });
      for (let i = 0; i < 4; i++) b.box(-1.1 + i * 0.7, 0.6, 0.76, 0.42, 0.36, 0.03, glow('#ffe08a', 0.4));
    },
    dots(r, t, put) { for (const x of [0.75, 1.2]) smoke(put, t + x, x, 2.55, -0.45, 8, [128, 124, 130], 0.9); },
  },
  // ---------------------------------------------------------------- kjøretøy
  ship: {
    w: 3.2, h: 3, idle: 'sway', view: 0.8,
    build: (b) => {
      const m = { ...wood('#8a5630'), ds: true };
      const H = (x, w, y) => [[x, y, w], [x, y, -w]];
      const top = [[-1.5, 0.35, 1.05], [-0.8, 0.5, 0.85], [0.5, 0.5, 0.8], [1.2, 0.3, 0.92], [1.7, 0.02, 1.15]];
      const bot = [[-1.25, 0.18, 0.15], [-0.8, 0.28, 0.05], [0.5, 0.28, 0.05], [1.1, 0.14, 0.12], [1.5, 0.01, 0.35]];
      for (let i = 0; i < 4; i++) {
        const [a, a2] = H(...[top[i][0], top[i][1], top[i][2]]);
        const [c, c2] = H(...[top[i + 1][0], top[i + 1][1], top[i + 1][2]]);
        const [d, d2] = H(...[bot[i][0], bot[i][1], bot[i][2]]);
        const [e, e2] = H(...[bot[i + 1][0], bot[i + 1][1], bot[i + 1][2]]);
        b.quad(d, e, c, a, m).quad(e2, d2, a2, c2, m).quad(a, c, c2, a2, { ...wood('#c08a52'), ds: true });
      }
      b.quad([-1.25, 0.15, -0.18], [-1.25, 0.15, 0.18], [-1.5, 1.05, 0.35], [-1.5, 1.05, -0.35], m);
      b.box(-1.15, 1.15, 0, 0.6, 0.4, 0.68, wood('#a3683c'));
      for (const [x, h] of [[-0.35, 2.9], [0.75, 2.5]]) {
        b.rod([x, 0.7, 0], [x, h, 0], 0.05, '#6b4126', 5);
        b.box(x + 0.06, h - 0.35, 0, 0.05, 0.05, 1.5, '#6b4126');
        const z = [-0.72, -0.24, 0.24, 0.72];
        for (let i = 0; i < 3; i++) {
          const bulge = (q) => 0.1 + 0.28 * cos((q / 0.72) * 1.2);
          b.quad([x + bulge(z[i + 1]) + 0.1, 1.15, z[i + 1]], [x + bulge(z[i]) + 0.1, 1.15, z[i]], [x + 0.08, h - 0.35, z[i]], [x + 0.08, h - 0.35, z[i + 1]], { ...mat('#f3ead4', 'cloth'), ds: true });
        }
      }
      b.box(-0.2, 2.98, 0, 0.3, 0.18, 0.02, '#26262f');
    },
  },
  liner: {
    w: 3.8, h: 2.3, idle: 'sway',
    build: (b) => {
      const pts = [[-1.8, 0.75], [-1.65, 0.05], [1.55, 0.05], [2, 0.85], [1.5, 0.75]];
      b.extrude([pts[0], pts[1], pts[2], pts[3], pts[4]], 0.8, '#26262f', '#2f2f3a');
      b.box(-0.05, 0.1, 0, 3.2, 0.12, 0.84, '#a8342a');
      b.box(-0.15, 0.95, 0, 2.8, 0.3, 0.66, mat('#f4f1e8', 'windows')).box(-0.15, 1.2, 0, 2.3, 0.22, 0.54, '#f7f4ec');
      for (let i = 0; i < 4; i++) b.at(-1 + i * 0.58, 1.3, 0, (q) => q.lathe([[0.15, 0], [0.15, 0.45], [0.15, 0.6], [0, 0.6]], 8, ['#e0a03a', '#26262f', '#26262f']), { rz: 0.12 });
      for (const x of [-1.5, 1.45]) b.rod([x, 0.8, 0], [x, 2.1, 0], 0.025, '#8a6a3a', 4);
      for (let i = 0; i < 11; i++) b.box(-1.4 + i * 0.28, 0.56, 0.41, 0.07, 0.07, 0.02, glow('#ffe9a0', 0.7));
    },
    dots(r, t, put) { for (let i = 0; i < 3; i++) smoke(put, t + i, -1 + i * 0.58, 1.95, 0, 5, [90, 88, 96], 0.6, -0.5); },
  },
  submarine: {
    w: 3.2, h: 1.9, y: 0.5, idle: 'bob',
    build: (b) => {
      b.at(0, 0.7, 0, (q) => q.lathe([[0, -1.5], [0.3, -1.35], [0.58, -0.6], [0.6, 0.6], [0.4, 1.2], [0, 1.45]], 10, '#f2c22e'), { rz: -Math.PI / 2 });
      b.box(0.1, 1.4, 0, 0.75, 0.45, 0.4, '#f2c22e', { top: 0.8 });
      b.rod([0.2, 1.6, 0], [0.2, 2, 0], 0.05, '#8a90a0', 5).rod([0.2, 2, 0], [0.42, 2, 0], 0.05, '#8a90a0', 5);
      for (const x of [-0.5, 0.05, 0.6]) b.at(x, 0.75, 0.55, (q) => q.cyl(0, 0, 0, 0.17, 0.08, '#8a5a1e', { n: 8, cap: glow('#9fe4ff', 0.5) }), { rx: Math.PI / 2 });
      for (const a of [0, 1, 2, 3]) b.at(-1.55, 0.7, 0, (q) => q.box(0, 0.26, 0, 0.06, 0.4, 0.16, '#8a5a1e'), { rx: (a / 4) * TAU });
    },
    dots(r, t, put) { for (let i = 0; i < 14; i++) { const c = t * 0.7 + i / 14; const k = c - Math.floor(c); put(-1.6 - k, 0.7 + k * 1.4, (hash01(i) - 0.5) * 0.5, 0.06, [220, 244, 255], 0.8); } },
  },
  car: {
    w: 2.9, h: 1.4, idle: 'drive',
    build: (b) => {
      b.box(0, 0.5, 0, 2.6, 0.46, 1.16, '#d2402f', { top: 0.96 });
      b.box(-0.1, 0.94, 0, 1.45, 0.44, 1.02, glow('#8fc4e4', 0.1), { top: 0.72, topZ: 0.86 });
      b.box(-0.1, 1.17, 0, 1.04, 0.06, 0.9, '#b8322a');
      for (const x of [-0.82, 0.82]) for (const z of [-0.54, 0.54]) wheel(b, x, 0.29, z, 0.29);
      for (const z of [-0.38, 0.38]) b.box(1.29, 0.55, z, 0.05, 0.14, 0.2, glow('#fff2b0', 0.9)).box(-1.29, 0.55, z, 0.05, 0.14, 0.2, glow('#ff3a2a', 0.6));
    },
  },
  train: {
    w: 3.5, h: 1.9, idle: 'drive',
    build: (b) => {
      b.at(0.35, 0.95, 0, (q) => q.cyl(0, -0.95, 0, 0.45, 1.9, '#2f5a44', { n: 10, cap: '#26252d' }), { rz: -Math.PI / 2 });
      b.box(-1.1, 1.1, 0, 0.95, 1.3, 1.1, '#2f5a44').box(-1.1, 1.82, 0, 1.15, 0.12, 1.25, '#b8322a').box(-1.1, 1.35, 0, 0.5, 0.4, 1.12, glow('#ffe08a', 0.4));
      b.box(0, 0.5, 0, 3.3, 0.16, 0.9, '#b8322a');
      b.cyl(1, 1.35, 0, 0.14, 0.5, '#26252d', { n: 8, r2: 0.22 }).ball(0.4, 1.42, 0, 0.17, GOLD, { n: 8, k: 4 });
      for (const x of [-1.2, -0.45, 0.3, 1.05]) for (const z of [-0.48, 0.48]) wheel(b, x, 0.32, z, 0.32, 0.12);
      b.ball(1.34, 0.95, 0, 0.15, glow('#fff2b0', 1), { n: 6, k: 4 });
      b.at(1.6, 0.22, 0, (q) => q.box(0, 0, 0, 0.4, 0.4, 0.9, '#26252d', { top: 0.2, topZ: 0.9 }));
    },
    dots: (r, t, put) => smoke(put, t * 1.6, 1, 1.9, 0, 9, [214, 214, 220], 0.9, -0.8),
  },
  plane: {
    w: 3.3, h: 1.6, y: 1, idle: 'bob',
    build: (b) => {
      b.at(0, 0.6, 0, (q) => q.lathe([[0, -1.5], [0.12, -1.4], [0.32, -0.4], [0.34, 0.8], [0.22, 1.3], [0, 1.5]], 9, '#eef1f6'), { rz: -Math.PI / 2 });
      b.at(0.1, 0.52, 0, (q) => q.extrude([[-0.35, 0], [0.35, 0], [0.05, 1.5], [-0.25, 1.5]], 0.07, '#3f74cc'), { rx: Math.PI / 2 });
      b.at(0.1, 0.52, 0, (q) => q.extrude([[-0.35, 0], [-0.25, -1.5], [0.05, -1.5], [0.35, 0]], 0.07, '#3f74cc'), { rx: Math.PI / 2 });
      b.at(-1.25, 0.66, 0, (q) => q.extrude([[-0.22, 0], [0.3, 0], [-0.08, 0.66], [-0.3, 0.66]], 0.07, '#3f74cc'));
      b.at(-1.25, 0.66, 0, (q) => q.extrude([[-0.2, -0.55], [0.06, -0.55], [0.2, 0], [0.06, 0.55], [-0.2, 0.55]], 0.06, '#3f74cc'), { rx: Math.PI / 2 });
      b.box(1.05, 0.78, 0, 0.3, 0.14, 0.34, '#2b3a5a');
      for (const s of [-1, 1]) b.at(0.15, 0.36, s * 0.65, (q) => q.cyl(0, -0.25, 0, 0.13, 0.5, '#8a93a4', { n: 7 }), { rz: -Math.PI / 2 });
      for (let i = 0; i < 7; i++) b.box(-0.7 + i * 0.22, 0.7, 0.31, 0.08, 0.1, 0.03, '#2b3a5a');
    },
  },
  tank: {
    w: 3, h: 1.6, idle: 'drive',
    build: (b) => {
      const m = mat('#6d7a48', 'stone');
      for (const z of [-0.55, 0.55]) {
        b.box(0, 0.32, z, 2.5, 0.56, 0.36, '#33353a', { top: 1 });
        for (let i = 0; i < 5; i++) wheel(b, -0.95 + i * 0.48, 0.3, z * 1.28, 0.2, 0.1);
      }
      b.box(0, 0.72, 0, 2.4, 0.36, 1.3, m, { top: 0.86 });
      b.at(-0.1, 0.9, 0, (q) => q.lathe([[0.62, 0], [0.5, 0.42], [0, 0.46]], 8, m));
      b.rod([0.35, 1.15, 0], [1.75, 1.22, 0], 0.09, '#59643a', 6).rod([1.6, 1.21, 0], [1.8, 1.22, 0], 0.13, '#45502c', 6);
      b.cyl(-0.2, 1.34, 0, 0.17, 0.08, '#45502c', { n: 7 });
    },
  },
  // ---------------------------------------------------------------- dyr
  dinosaur: {
    w: 3.4, h: 2.8, idle: 'sway', view: 0.5,
    build: (b) => {
      const m = mat('#5e9a4a', 'stone');
      const d = mat('#477a38', 'stone');
      b.at(-0.1, 1.25, 0, (q) => q.lathe([[0, -0.85], [0.42, -0.6], [0.58, 0], [0.42, 0.6], [0.26, 0.85]], 8, m), { rz: -0.85 });
      b.rod([-0.6, 1, 0], [-1.35, 0.75, 0], 0.36, m, 7, 0.2).rod([-1.35, 0.75, 0], [-2.1, 0.95, 0], 0.2, m, 6, 0.03);
      b.rod([0.4, 1.7, 0], [0.75, 2.2, 0], 0.32, m, 7, 0.27);
      b.box(1.02, 2.42, 0, 1, 0.42, 0.56, m, { top: 0.82 });
      b.at(1.12, 2.14, 0, (q) => q.box(0, 0, 0, 0.86, 0.14, 0.46, d), { rz: -0.2 });
      for (let i = 0; i < 5; i++) for (const z of [-0.23, 0.23]) b.at(0.78 + i * 0.17, 2.22, z, (q) => q.cone(0, 0, 0, 0.045, 0.14, '#fffdf2', 4), { rx: Math.PI });
      eyeDot(b, 0.92, 2.56, 0.27, 0.09);
      eyeDot(b, 0.92, 2.56, -0.27, 0.09);
      for (const z of [-0.36, 0.36]) {
        b.rod([-0.15, 1.1, z], [0.1, 0.55, z], 0.28, m, 6, 0.17).rod([0.1, 0.55, z], [-0.08, 0.12, z], 0.15, m, 6, 0.1);
        b.box(0.08, 0.08, z, 0.52, 0.16, 0.3, d);
        b.rod([0.5, 1.5, z * 0.8], [0.8, 1.3, z], 0.07, m, 4).rod([0.8, 1.3, z], [0.92, 1.42, z], 0.05, d, 4);
      }
      for (let i = 0; i < 7; i++) b.at(0.35 - i * 0.28, 2.02 - i * 0.2 + (i > 4 ? 0.12 : 0), 0, (q) => q.cone(0, 0, 0, 0.1, 0.2, '#d9a43a', 4));
    },
  },
  whale: {
    w: 3.6, h: 2, y: 0.5, idle: 'bob', view: 0.4,
    build: (b) => {
      b.at(0.2, 0.8, 0, (q) => q.lathe([[0.1, -1.8], [0.3, -1.1], [0.72, 0], [0.78, 0.8], [0.5, 1.3], [0, 1.5]], 10, mat('#3f6f9f', 'cloth')), { rz: -Math.PI / 2 });
      b.at(0.5, 0.5, 0, (q) => q.ball(0, 0, 0, 0.72, '#dce8f0', { n: 8, k: 5, sx: 1.5, sy: 0.62, sz: 0.96 }));
      for (const s of [-1, 1]) {
        b.at(-1.65, 0.85, 0, (q) => q.extrude([[-0.35, 0.05], [0.15, 0], [0.05, 0.12], [-0.4, 0.75]], 0.1, '#35608c'), { rx: s * Math.PI / 2 });
        b.at(0.5, 0.35, s * 0.7, (q) => q.extrude([[0, 0], [0.4, 0], [-0.1, 0.8], [-0.3, 0.75]], 0.08, '#35608c'), { rx: s * 2 });
        eyeDot(b, 1.22, 0.82, s * 0.62, 0.08);
      }
    },
    dots(r, t, put) { for (let i = 0; i < 26; i++) { const c = t * 0.8 + i / 26; const k = c - Math.floor(c); const h = hash01(i * 9); put(0.7 + (h - 0.5) * k * 1.2, 1.5 + k * 1.7 - k * k * 1.2, (hash01(i) - 0.5) * k, 0.07, [214, 240, 255], 0.9); } },
  },
  shark: {
    w: 3.4, h: 1.9, y: 0.6, idle: 'bob', view: 0.45,
    build: (b) => {
      b.at(0, 0.8, 0, (q) => q.lathe([[0.06, -1.6], [0.24, -0.9], [0.5, 0.1], [0.46, 0.8], [0.2, 1.35], [0, 1.5]], 9, mat('#6c8399', 'cloth')), { rz: -Math.PI / 2 });
      b.at(0.3, 0.62, 0, (q) => q.ball(0, 0, 0, 0.42, '#eef3f6', { n: 8, k: 5, sx: 2, sy: 0.75 }));
      b.at(0, 1.2, 0, (q) => q.extrude([[-0.3, 0], [0.35, 0], [-0.25, 0.7]], 0.08, '#566d84'));
      b.at(-1.55, 0.8, 0, (q) => q.extrude([[0.1, -0.06], [0.14, 0.08], [-0.4, 0.75], [-0.22, 0.1], [-0.32, -0.45]], 0.08, '#566d84'));
      for (const s of [-1, 1]) {
        b.at(0.35, 0.55, s * 0.4, (q) => q.extrude([[-0.2, 0], [0.25, 0], [-0.35, 0.75]], 0.07, '#566d84'), { rx: s * 2 });
        eyeDot(b, 1.02, 0.92, s * 0.33, 0.065);
      }
      b.box(1.02, 0.55, 0, 0.5, 0.06, 0.5, '#8a2430');
      for (let i = 0; i < 5; i++) for (const s of [-1, 1]) b.at(0.82 + i * 0.1, 0.6, s * 0.22, (q) => q.cone(0, 0, 0, 0.04, 0.11, '#ffffff', 4), { rx: Math.PI });
    },
  },
  fish: {
    w: 2.2, h: 1.5, y: 0.8, idle: 'bob', view: 0.35,
    build: (b) => {
      b.ball(0.1, 0.7, 0, 0.62, mat('#f08a2c', 'roof'), { n: 9, k: 6, sx: 1.35, sz: 0.5 });
      b.at(-0.85, 0.7, 0, (q) => q.extrude([[0.12, 0], [-0.45, 0.5], [-0.3, 0], [-0.45, -0.5]], 0.08, '#f4b43a'));
      b.at(0.05, 1.25, 0, (q) => q.extrude([[-0.4, -0.05], [0.4, -0.05], [-0.1, 0.35], [-0.4, 0.28]], 0.06, '#f4b43a'));
      for (const s of [-1, 1]) eyeDot(b, 0.62, 0.82, s * 0.24, 0.1);
    },
  },
  octopus: {
    w: 2.8, h: 2.4, y: 0.1, idle: 'still',
    models: {
      head: (b) => {
        b.ball(0, 1.6, 0, 0.75, mat('#b8456e', 'cloth'), { n: 10, k: 7, sy: 1.1 });
        for (const s of [-1, 1]) {
          b.ball(s * 0.28, 1.35, 0.6, 0.18, '#fbfaf4', { n: 8, k: 5 });
          b.ball(s * 0.28, 1.35, 0.72, 0.09, '#16141a', { n: 6, k: 4 });
        }
      },
      seg: (b) => b.rod([0, 0, 0], [0, 0, 0.5], 1, '#a83c62', 6, 0.82),
    },
    draw(r, M, t, o) {
      r.mesh(M.head, o);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + 0.2;
        r.push();
        r.move(sin(a) * 0.35, 1, cos(a) * 0.35, 0.7, a, 0);
        for (let k = 0; k < 5; k++) {
          const w = 0.2 - k * 0.034;
          r.push();
          r.move(0, 0, 0, 0, 0, 0, w, w, 1);
          r.mesh(M.seg, o);
          r.pop();
          r.move(0, 0, 0.46, -0.28 + 0.3 * sin(t * 3 + i * 1.3 - k * 0.9), 0.2 * sin(t * 2 + i), 0);
        }
        r.pop();
      }
    },
  },
  spider: {
    w: 3, h: 1.6, idle: 'still',
    models: {
      body: (b) => {
        b.ball(-0.5, 0.95, 0, 0.6, mat('#3a2f3e', 'fur'), { n: 8, k: 6, sx: 1.15 }).ball(0.32, 0.8, 0, 0.38, mat('#4a3c4e', 'fur'), { n: 7, k: 5 });
        for (const s of [-1, 1]) {
          b.ball(0.62, 0.92, s * 0.13, 0.1, glow('#ff4a3a', 0.8), { n: 6, k: 4 }).ball(0.55, 1.08, s * 0.1, 0.06, glow('#ff4a3a', 0.8), { n: 5, k: 3 });
          b.rod([0.62, 0.7, s * 0.1], [0.75, 0.45, s * 0.06], 0.05, '#f0ece0', 4, 0.01);
        }
        b.at(-0.5, 1.54, 0, (q) => q.ball(0, 0, 0, 0.2, '#d2402f', { n: 4, k: 2, sy: 0.2 }));
      },
      leg: (b) => b.rod([0, 0, 0], [0.75, 0.65, 0], 0.065, '#3a2f3e', 5, 0.05).rod([0.75, 0.65, 0], [1.25, -0.75, 0], 0.05, '#2c2430', 5, 0.015),
    },
    draw(r, M, t, o) {
      r.with(() => {
        r.mesh(M.body, o);
        for (const s of [-1, 1]) for (let i = 0; i < 4; i++) r.with(() => r.mesh(M.leg, o), 0.2 - i * 0.14, 0.78, s * 0.22, 0, -s * (Math.PI / 2) + s * (i - 1.5) * 0.42, 0.12 * Math.max(0, sin(t * 7 + i * 2 + s)));
      }, 0, 0, 0, 0, -0.7);
    },
  },
  snake: {
    w: 2.4, h: 2.2, idle: 'still',
    models: {
      seg: (b) => b.ball(0, 0, 0, 0.24, mat('#5fa044', 'roof'), { n: 7, k: 4 }),
      head: (b) => {
        b.box(0.12, 0, 0, 0.62, 0.26, 0.46, mat('#5fa044', 'roof'), { top: 0.75 });
        for (const s of [-1, 1]) eyeDot(b, 0.14, 0.15, s * 0.17, 0.08);
        b.box(0.55, -0.08, 0, 0.36, 0.02, 0.05, '#e0344a');
      },
    },
    draw(r, M, t, o) {
      for (let i = 0; i < 26; i++) {
        const a = i * 0.52;
        const R = 0.85 - i * 0.015;
        if (i < 17) r.with(() => r.mesh(M.seg, o), sin(a) * R, 0.22 + i * 0.028, cos(a) * R, 0, 0, 0, 0.6 + Math.min(1, i / 6) * 0.45);
        else {
          const k = (i - 16) / 10;
          r.with(() => r.mesh(M.seg, o), 0.25 * sin(t * 2 + k * 2) * k + 0.1, 0.65 + k * 1.2, 0.3 - k * 0.1, 0, 0, 0, 1.05 - k * 0.25);
        }
      }
      r.with(() => r.mesh(M.head, o), 0.25 * sin(t * 2 + 2) + 0.12, 1.95, 0.22, 0, -0.9 + 0.25 * sin(t * 1.7), 0.1 * sin(t * 3));
    },
  },
  bird: {
    w: 2.6, h: 1.6, y: 1, idle: 'bob',
    models: {
      body: (b) => {
        b.ball(0, 0.6, 0, 0.34, mat('#7d5438', 'fur'), { n: 8, k: 5, sx: 1.7 }).ball(0.62, 0.85, 0, 0.25, mat('#f2efe6', 'fur'), { n: 7, k: 5 });
        b.at(0.82, 0.82, 0, (q) => q.cone(0, 0, 0, 0.1, 0.3, '#f0a92c', 5), { rz: -1.75 });
        b.at(-0.6, 0.6, 0, (q) => q.box(-0.2, 0, 0, 0.5, 0.06, 0.4, '#f2efe6'));
        for (const s of [-1, 1]) eyeDot(b, 0.72, 0.92, s * 0.2, 0.05);
      },
      wing: (b) => b.extrude([[-0.35, 0], [0.35, 0], [0.2, 0.75], [-0.1, 1.25], [-0.45, 0.8]], 0.07, mat('#6b452c', 'fur')),
    },
    draw(r, M, t, o) {
      r.with(() => {
        r.mesh(M.body, o);
        for (const s of [-1, 1]) r.with(() => r.mesh(M.wing, o), 0, 0.72, s * 0.18, s * (Math.PI / 2 - 0.55 * sin(t * 9)));
      }, 0, 0, 0, 0, -0.5);
    },
  },
  elephant: {
    w: 3.2, h: 2.4, idle: 'sway', view: 0.5,
    build: (b) => {
      const m = mat('#8f97a6', 'stone');
      beast(b, { c: m, L: 2.1, H: 1.35, r: 0.72, lw: 0.24, hoof: '#6b7280' });
      b.ball(1.2, 1.85, 0, 0.52, m, { n: 8, k: 6 });
      const tr = [[1.6, 1.75, 0], [1.92, 1.3, 0], [1.95, 0.8, 0], [2.15, 0.5, 0]];
      for (let i = 0; i < 3; i++) b.rod(tr[i], tr[i + 1], 0.2 - i * 0.045, m, 6, 0.155 - i * 0.045);
      for (const s of [-1, 1]) {
        b.at(1.05, 1.9, s * 0.45, (q) => q.ball(0, 0, 0, 0.52, mat('#a7afbd', 'stone'), { n: 8, k: 4, sx: 0.9, sz: 0.14 }), { ry: s * -0.6 });
        b.rod([1.5, 1.55, s * 0.22], [2.05, 1.4, s * 0.3], 0.07, '#fbf5e4', 5, 0.01);
        eyeDot(b, 1.55, 2, s * 0.32, 0.06);
      }
    },
  },
  horse: {
    w: 2.9, h: 2.4, idle: 'sway', view: 0.5,
    build: (b) => {
      const m = mat('#8a5630', 'fur');
      beast(b, { c: m, L: 1.7, H: 1.25, r: 0.4, lw: 0.11 });
      b.rod([0.65, 1.45, 0], [1.1, 2.05, 0], 0.27, m, 7, 0.19);
      b.at(1.28, 2.06, 0, (q) => q.box(0.08, 0, 0, 0.68, 0.3, 0.28, m, { top: 0.85 }), { rz: -0.45 });
      for (const s of [-1, 1]) {
        b.at(1.05, 2.25, s * 0.1, (q) => q.cone(0, 0, 0, 0.07, 0.2, m, 4));
        eyeDot(b, 1.25, 2.16, s * 0.14, 0.05);
      }
      for (let i = 0; i < 6; i++) b.box(0.52 + i * 0.1, 1.72 + i * 0.11, 0, 0.2, 0.26, 0.1, '#33221a');
      b.rod([-0.82, 1.4, 0], [-1.15, 0.65, 0], 0.11, '#33221a', 5, 0.04);
    },
  },
  cow: {
    w: 2.8, h: 2, idle: 'sway', view: 0.5,
    build: (b) => {
      const m = '#f4f1ea';
      beast(b, { c: m, L: 1.8, H: 1.05, r: 0.5, lw: 0.12 });
      for (const [x, y, z, s] of [[-0.4, 1.2, 0.44, 0.3], [0.35, 1, 0.48, 0.24], [0, 1.45, 0.15, 0.3], [-0.2, 1.1, -0.46, 0.3]]) b.ball(x, y, z, s, '#2d2a30', { n: 6, k: 4, sz: 0.35 });
      b.box(1.1, 1.45, 0, 0.56, 0.48, 0.44, m, { top: 0.9 }).box(1.36, 1.32, 0, 0.2, 0.26, 0.4, '#eeb0aa');
      for (const s of [-1, 1]) {
        b.rod([1, 1.66, s * 0.16], [1.02, 1.88, s * 0.28], 0.05, '#d9cfae', 4, 0.01);
        b.ball(0.95, 1.55, s * 0.32, 0.13, '#2d2a30', { n: 5, k: 3, sy: 0.6 });
        eyeDot(b, 1.26, 1.56, s * 0.22, 0.06);
      }
      b.ball(-0.25, 0.6, 0, 0.2, '#eeb0aa', { n: 6, k: 4 });
    },
  },
  // ---------------------------------------------------------------- kropp, død og mystikk
  skull: {
    w: 1.9, h: 2, y: 0.3, idle: 'bob',
    build: (b) => {
      const m = mat('#eee6d0', 'stone');
      b.ball(0, 1.25, 0, 0.78, m, { n: 10, k: 7, sz: 0.95 }).box(0, 0.6, 0.18, 0.86, 0.5, 0.8, m, { top: 1.15 });
      for (const s of [-1, 1]) b.ball(s * 0.32, 1.15, 0.6, 0.24, '#1d181e', { n: 8, k: 5, sz: 0.6 });
      b.at(0, 0.86, 0.72, (q) => q.cone(0, 0, 0, 0.12, 0.22, '#1d181e', 3));
      for (let i = 0; i < 5; i++) b.box(-0.32 + i * 0.16, 0.44, 0.58, 0.13, 0.24, 0.07, '#fffbee');
    },
  },
  ghost: {
    w: 1.9, h: 2.3, y: 0.35, idle: 'bob', light: ['#a8d8ff', 4, 0.4],
    build: (b) => {
      b.lathe([[0.82, 0.12], [0.72, 0.8], [0.66, 1.35], [0.42, 1.85], [0, 2.05]], 10, { c: '#eef6ff', em: 0.4, a: 0.88 });
      for (let i = 0; i < 10; i += 1) b.at(sin(((i + 0.5) / 10) * TAU) * 0.74, 0.14, cos(((i + 0.5) / 10) * TAU) * 0.74, (q) => q.cone(0, 0, 0, 0.2, 0.28, { c: '#eef6ff', em: 0.4 }, 4), { rx: Math.PI });
      for (const s of [-1, 1]) {
        b.ball(s * 0.24, 1.42, 0.56, 0.13, '#1d1b2a', { n: 7, k: 5, sy: 1.4, sz: 0.5 });
        b.ball(s * 0.78, 1.02, 0.25, 0.2, { c: '#eef6ff', em: 0.4 }, { n: 6, k: 4 });
      }
      b.ball(0, 1.08, 0.64, 0.14, '#1d1b2a', { n: 7, k: 5, sz: 0.5 });
    },
  },
  zombiehand: {
    w: 1.6, h: 2, idle: 'sway',
    build: (b) => {
      const m = mat('#7fa86a', 'stone');
      b.at(0, 0, 0, (q) => q.lathe([[0.9, 0], [0.6, 0.2], [0, 0.26]], 8, mat('#6b4a32', 'ground')));
      b.rod([0, 0.1, 0], [0.08, 1.1, 0], 0.2, m, 7, 0.17).box(0.1, 1.28, 0, 0.5, 0.42, 0.2, m);
      for (let i = 0; i < 4; i++) b.rod([-0.1 + i * 0.14, 1.46, 0], [-0.2 + i * 0.2, 1.78, 0.02], 0.065, m, 5).rod([-0.2 + i * 0.2, 1.78, 0.02], [-0.2 + i * 0.21, 1.98, 0.16], 0.055, m, 5, 0.03);
      b.rod([-0.12, 1.2, 0], [-0.42, 1.45, 0.06], 0.07, m, 5, 0.04);
    },
  },
  brain: {
    w: 2.2, h: 1.8, y: 0.5, idle: 'spin',
    build: (b) => {
      const m = mat('#ee9aa6', 'cloth');
      for (const s of [-1, 1]) for (const [x, y, z, r] of [[0.36, 1, 0.5, 0.44], [0.4, 1.12, -0.05, 0.5], [0.36, 0.96, -0.58, 0.42], [0.55, 0.72, 0.25, 0.4], [0.55, 0.72, -0.3, 0.4], [0.28, 1.3, 0.25, 0.34], [0.28, 1.28, -0.35, 0.34]]) b.ball(s * x, y, z, r, (Math.round(z * 10) & 1) ? m : mat('#e48594', 'cloth'), { n: 7, k: 5 });
      b.ball(0, 0.5, -0.62, 0.34, '#d9707f', { n: 7, k: 5, sx: 1.4 }).rod([0, 0.6, -0.2], [0, 0.1, -0.4], 0.16, '#d9a0a0', 6, 0.1);
    },
  },
  heart: {
    w: 2, h: 2, y: 0.5, idle: 'still',
    models: { h: (b) => b.extrude(heartPts(), 0.55, { c: '#e2324a', em: 0.15 }, '#b01f36') },
    draw(r, M, t, o) {
      const c = (t * 1.25) % 1;
      const k = 1 + 0.14 * Math.max(0, sin(c * 12)) * (c < 0.52 ? 1 : 0);
      r.with(() => r.mesh(M.h, o), 0, 1, 0, 0, 0.35 * sin(t * 1.3), 0, k);
    },
  },
  eye: {
    w: 2, h: 2, y: 0.5, idle: 'still',
    models: {
      e: (b) => {
        b.ball(0, 0, 0, 0.95, '#f8f5ee', { n: 14, k: 9 });
        b.at(0, 0, 0.72, (q) => q.cyl(0, 0, 0, 0.52, 0.17, '#2f86c9', { n: 12, r2: 0.42 }), { rx: Math.PI / 2 });
        b.at(0, 0, 0.88, (q) => q.cyl(0, 0, 0, 0.24, 0.06, '#0e0c14', { n: 10 }), { rx: Math.PI / 2 });
        b.ball(0.14, 0.17, 0.95, 0.07, glow('#ffffff', 1), { n: 5, k: 3 });
      },
    },
    draw: (r, M, t, o) => r.with(() => r.mesh(M.e, o), 0, 1, 0, 0.25 * sin(t * 1.9), 0.6 * sin(t * 1.3) + 0.2 * sin(t * 3.7)),
  },
  dna: {
    w: 1.5, h: 3, y: 0.15, idle: 'still',
    models: {
      d: (b) => {
        for (let i = 0; i < 16; i++) {
          const a = i * 0.5;
          const y = i * 0.185 + 0.08;
          const p = [sin(a) * 0.6, y, cos(a) * 0.6];
          const q = [-p[0], y, -p[2]];
          b.ball(...p, 0.13, '#3f8fe0', { n: 6, k: 4 }).ball(...q, 0.13, '#e2465a', { n: 6, k: 4 });
          const c = i % 2 ? ['#f4c53a', '#5bc46a'] : ['#b06ae0', '#f08a3a'];
          b.rod(p, [0, y, 0], 0.045, c[0], 4).rod([0, y, 0], q, 0.045, c[1], 4);
        }
      },
    },
    draw: (r, M, t, o) => r.with(() => r.mesh(M.d, o), 0, 0, 0, 0, t * 1.4),
  },
  virus: {
    w: 2.2, h: 2.2, y: 0.5, idle: 'spin',
    build: (b) => {
      b.ball(0, 1.05, 0, 0.72, mat('#7ac043', 'stone'), { n: 10, k: 7 });
      for (let i = 0; i < 22; i++) {
        const y = 1 - (2 * (i + 0.5)) / 22;
        const a = i * 2.39996;
        const q = Math.sqrt(1 - y * y);
        const d = [sin(a) * q, y, cos(a) * q];
        b.rod([d[0] * 0.7, 1.05 + d[1] * 0.7, d[2] * 0.7], [d[0] * 0.98, 1.05 + d[1] * 0.98, d[2] * 0.98], 0.045, '#c0392f', 4);
        b.ball(d[0] * 1.02, 1.05 + d[1] * 1.02, d[2] * 1.02, 0.1, '#e2553f', { n: 5, k: 3 });
      }
    },
  },
  atom: {
    w: 2.5, h: 2.5, y: 0.3, idle: 'still', light: ['#8fd0ff', 4, 0.4],
    models: {
      n: (b) => { for (let i = 0; i < 9; i++) { const y = 1 - (2 * (i + 0.5)) / 9; const a = i * 2.4; const q = Math.sqrt(1 - y * y); b.ball(sin(a) * q * 0.24, y * 0.24, cos(a) * q * 0.24, 0.2, i % 2 ? '#e2465a' : '#f0ece0', { n: 7, k: 5 }); } },
      o: (b) => b.ring(1.1, 0.022, glow('#8fd0ff', 0.8), { n: 24, k: 3 }),
      e: (b) => b.ball(0, 0, 0, 0.12, glow('#4ad0ff', 1), { n: 6, k: 4 }),
    },
    draw(r, M, t, o) {
      r.with(() => {
        r.with(() => r.mesh(M.n, o), 0, 0, 0, t, t * 1.3);
        for (let i = 0; i < 3; i++) r.with(() => {
          r.mesh(M.o, o);
          r.with(() => r.mesh(M.e, o), sin(t * 4 + i * 2) * 1.1, 0, cos(t * 4 + i * 2) * 1.1);
        }, 0, 0, 0, 1.15, 0, (i / 3) * Math.PI);
      }, 0, 1.2, 0);
    },
  },
  // ---------------------------------------------------------------- oppfinnelser og ting
  flask: {
    w: 1.7, h: 2.3, idle: 'still',
    build: (b) => {
      b.lathe([[0, 0.02], [0.72, 0.04], [0.5, 0.75]], 10, { c: '#62e07a', em: 0.5 });
      b.lathe([[0.5, 0.75], [0, 0.76]], 10, { c: '#9ff5ae', em: 0.6 });
      b.lathe([[0, 0], [0.8, 0], [0.22, 1.35], [0.22, 2], [0.3, 2.05]], 10, { c: '#d6f0ff', a: 0.32, ds: true });
    },
    dots(r, t, put) { for (let i = 0; i < 18; i++) { const c = t * 0.6 + i / 18; const k = c - Math.floor(c); put((hash01(i) - 0.5) * 0.5 * (1 - k * 0.5) + (k > 0.6 ? sin(t * 3 + i) * 0.2 : 0), 0.2 + k * 2.6, (hash01(i + 40) - 0.5) * 0.4, 0.09 * (1.2 - k * 0.6), [150, 255, 170], 0.9); } },
  },
  microscope: {
    w: 1.8, h: 2.4, idle: 'still', view: 0.6,
    build: (b) => {
      b.box(0, 0.1, 0, 1.3, 0.2, 0.9, '#3b4254').box(-0.42, 0.85, 0, 0.22, 1.4, 0.3, '#e4e8ee').box(0.1, 0.72, 0, 0.9, 0.1, 0.7, '#3b4254');
      b.at(0.05, 1.5, 0, (q) => q.cyl(0, -0.55, 0, 0.17, 1.2, '#e4e8ee', { n: 8 }).cyl(0, 0.6, 0, 0.13, 0.3, '#26252d', { n: 8 }).cyl(0, -0.72, 0, 0.09, 0.2, '#c9a23a', { n: 7 }), { rz: 0.18 });
      b.box(-0.2, 1.4, 0, 0.5, 0.2, 0.26, '#e4e8ee').at(-0.42, 0.95, 0.24, (q) => q.cyl(0, 0, 0, 0.15, 0.12, '#26252d', { n: 8 }), { rx: Math.PI / 2 });
      b.ball(0.1, 0.8, 0, 0.1, glow('#7ae08a', 0.8), { n: 6, k: 3, sy: 0.4 });
    },
  },
  telescope: {
    w: 2.3, h: 2.4, idle: 'sway',
    build: (b) => {
      for (let i = 0; i < 3; i++) b.rod([0, 1.2, 0], [sin((i / 3) * TAU) * 0.7, 0, cos((i / 3) * TAU) * 0.7], 0.05, '#8a5630', 5);
      b.at(0, 1.4, 0, (q) => q.cyl(0, -0.75, 0, 0.17, 0.7, '#c9a23a', { n: 9 }).cyl(0, -0.1, 0, 0.23, 1.2, '#2f4a7a', { n: 9 }).cyl(0, 1.05, 0, 0.28, 0.12, '#c9a23a', { n: 9, cap: glow('#9fd8f4', 0.4) }), { rz: -0.9 });
    },
  },
  bulb: {
    w: 1.5, h: 2.4, y: 0.4, idle: 'bob', light: ['#ffe08a', 7, 0.9],
    build: (b) => {
      b.lathe([[0.28, 0.6], [0.4, 0.85], [0.68, 1.4], [0.56, 1.85], [0.3, 2.08], [0, 2.14]], 10, { c: '#ffe36a', em: 0.85 });
      for (let i = 0; i < 4; i++) b.cyl(0, 0.14 + i * 0.12, 0, 0.27, 0.1, i % 2 ? '#8a90a0' : '#b9c0cc', { n: 9 });
      b.cyl(0, 0.02, 0, 0.14, 0.12, '#3a3a44', { n: 7 });
    },
    dots(r, t, put) { for (let i = 0; i < 10; i++) { const a = (i / 10) * TAU; const q = 1 + 0.12 * ((Math.floor(t * 6) + i) % 2); for (let k = 0; k < 3; k++) put(sin(a) * (q + k * 0.09), 1.4 + cos(a) * (q + k * 0.09), 0, 0.07, [255, 226, 110], 1); } },
  },
  magnet: {
    w: 1.9, h: 2, y: 0.4, idle: 'sway',
    build: (b) => {
      for (let i = 0; i < 8; i++) {
        const a0 = (i / 8) * Math.PI;
        const a1 = ((i + 1) / 8) * Math.PI;
        b.rod([cos(a0) * 0.6, 0.75 - sin(a0) * 0.6, 0], [cos(a1) * 0.6, 0.75 - sin(a1) * 0.6, 0], 0.22, '#d2402f', 6);
      }
      for (const s of [-1, 1]) b.rod([s * 0.6, 0.75, 0], [s * 0.6, 1.3, 0], 0.22, '#d2402f', 6).rod([s * 0.6, 1.3, 0], [s * 0.6, 1.65, 0], 0.225, '#e8ebf0', 6);
    },
    dots(r, t, put) { for (let i = 0; i < 24; i++) { const c = t * 0.8 + i / 24; const k = c - Math.floor(c); const a = k * Math.PI; const q = 0.6 + (i % 3) * 0.22; put(cos(a) * q, 1.7 + sin(a) * q, 0, 0.06, [130, 200, 255], 1); } },
  },
  robot: {
    w: 2, h: 2.7, idle: 'sway',
    build: (b) => {
      const m = steel();
      b.box(0, 1.15, 0, 1.1, 1, 0.75, m).box(0, 2.05, 0, 0.8, 0.62, 0.62, m).cyl(0, 1.64, 0, 0.14, 0.12, '#4a4e58', { n: 6 });
      for (const s of [-1, 1]) {
        b.ball(s * 0.18, 2.1, 0.32, 0.13, glow('#ff5a4a', 1), { n: 7, k: 4 });
        b.rod([s * 0.6, 1.5, 0], [s * 0.86, 0.95, 0.1], 0.11, '#6b7482', 6).rod([s * 0.86, 0.95, 0.1], [s * 0.8, 0.6, 0.35], 0.1, '#6b7482', 6).box(s * 0.8, 0.52, 0.4, 0.24, 0.16, 0.24, '#d9a428');
        b.box(s * 0.28, 0.4, 0, 0.26, 0.55, 0.3, '#6b7482').box(s * 0.28, 0.08, 0.08, 0.36, 0.16, 0.52, '#4a4e58');
      }
      b.box(0, 1.2, 0.385, 0.6, 0.44, 0.03, '#26303e').box(-0.14, 1.28, 0.41, 0.2, 0.12, 0.02, glow('#5ff2ff', 1)).box(0.14, 1.12, 0.41, 0.2, 0.06, 0.02, glow('#ffd94a', 1));
      b.box(0, 1.88, 0.32, 0.4, 0.07, 0.03, '#26303e').rod([0, 2.35, 0], [0, 2.62, 0], 0.03, '#4a4e58', 4).ball(0, 2.67, 0, 0.09, glow('#ffd94a', 1), { n: 6, k: 4 });
    },
  },
  computer: {
    w: 2.1, h: 2, idle: 'still',
    build: (b) => {
      b.box(0, 1.15, 0, 1.7, 1.2, 0.5, '#d9d4c4', { topZ: 0.9, top: 0.98 }).box(0, 1.18, 0.25, 1.36, 0.88, 0.04, '#16202a');
      for (let i = 0; i < 6; i++) b.box(-0.5 + (hash01(i) * 0.5) / 2, 1.5 - i * 0.12, 0.28, 0.3 + hash01(i * 3) * 0.6, 0.05, 0.01, glow('#5cf28a', 1));
      b.box(0, 0.45, 0, 0.5, 0.2, 0.4, '#b9b4a4').box(0, 0.3, 0, 1, 0.1, 0.7, '#d9d4c4').box(0, 0.06, 0.85, 1.5, 0.1, 0.5, '#d9d4c4');
      for (let k = 0; k < 3; k++) for (let i = 0; i < 9; i++) b.box(-0.6 + i * 0.15, 0.13, 0.7 + k * 0.14, 0.11, 0.05, 0.1, '#8a8678');
    },
  },
  phone: {
    w: 1.3, h: 2.3, y: 0.35, idle: 'sway',
    build: (b) => {
      b.box(0, 1.1, 0, 1.06, 2.1, 0.14, '#2a2c36').box(0, 1.12, 0.075, 0.94, 1.8, 0.02, glow('#3a66c8', 0.7)).box(0, 2.06, 0.08, 0.24, 0.05, 0.01, '#0e0f14');
      const C = ['#ff5a5a', '#ffd04a', '#5be07a', '#5ad0ff', '#c07aff', '#ff9a4a', '#ffffff', '#ff7ab0', '#7affd8'];
      for (let i = 0; i < 9; i++) b.box(-0.28 + (i % 3) * 0.28, 1.72 - Math.floor(i / 3) * 0.32, 0.1, 0.2, 0.2, 0.03, glow(C[i], 0.8));
      b.box(0, 0.4, 0.1, 0.78, 0.22, 0.02, glow('#dfe8ff', 0.7));
    },
  },
  clock: {
    w: 2, h: 2, y: 0.45, idle: 'still',
    models: {
      c: (b) => {
        b.at(0, 0, -0.12, (q) => q.cyl(0, 0, 0, 1, 0.24, '#d2402f', { n: 18, cap: '#b8322a' }), { rx: Math.PI / 2 });
        b.at(0, 0, 0.12, (q) => q.cyl(0, 0, 0, 0.86, 0.02, '#fbf6e8', { n: 18 }), { rx: Math.PI / 2 });
        for (let i = 0; i < 12; i++) b.at(0, 0, 0.15, (q) => q.box(0, 0.7, 0, i % 3 ? 0.05 : 0.1, i % 3 ? 0.12 : 0.18, 0.02, '#2a2a38'), { rz: (i / 12) * TAU });
        for (const s of [-1, 1]) b.at(s * 0.55, 0.95, 0, (q) => q.ball(0, 0, 0, 0.26, GOLD, { n: 8, k: 4, sy: 0.7 }), { rz: -s * 0.5 });
      },
      m: (b) => b.box(0, 0.32, 0, 0.07, 0.68, 0.03, '#2a2a38'),
      h: (b) => b.box(0, 0.2, 0, 0.1, 0.46, 0.03, '#2a2a38'),
    },
    draw(r, M, t, o) {
      const q = o.fast ? t * 9 : t * 1.6;
      r.with(() => {
        r.mesh(M.c, o);
        r.with(() => r.mesh(M.m, o), 0, 0, 0.17, 0, 0, -q);
        r.with(() => r.mesh(M.h, o), 0, 0, 0.19, 0, 0, -q / 12 - 1);
      }, 0, 1, 0, 0, 0.16 * sin(t * 1.2), 0.04 * sin(t * 2));
    },
  },
  hourglass: {
    w: 1.5, h: 2.5, y: 0.15, idle: 'still',
    build: (b) => {
      for (const y of [0.06, 2.24]) b.cyl(0, y - 0.06, 0, 0.75, 0.14, wood('#8a5630'), { n: 8 });
      for (let i = 0; i < 3; i++) b.rod([sin((i / 3) * TAU) * 0.62, 0.1, cos((i / 3) * TAU) * 0.62], [sin((i / 3) * TAU) * 0.62, 2.2, cos((i / 3) * TAU) * 0.62], 0.05, '#8a5630', 5);
      b.lathe([[0.48, 0.14], [0.2, 0.62], [0, 0.82]], 9, mat('#f0c766', 'sand')).lathe([[0.06, 1.2], [0.36, 1.62], [0, 1.66]], 9, mat('#f0c766', 'sand'));
      b.lathe([[0.52, 0.14], [0.5, 0.6], [0.07, 1.15], [0.5, 1.7], [0.52, 2.16]], 9, { c: '#d6f0ff', a: 0.28, ds: true });
    },
    dots(r, t, put) { for (let i = 0; i < 12; i++) { const k = (t * 1.5 + i / 12) % 1; put(0, 1.2 - k * 0.5, 0, 0.05, [240, 199, 102], 1); } },
  },
  calendar: {
    w: 1.7, h: 2, y: 0.4, idle: 'sway',
    build: (b) => {
      b.box(0, 0.9, 0, 1.6, 1.7, 0.16, '#fbf6e8').box(0, 1.62, 0.02, 1.62, 0.36, 0.18, '#d2402f');
      for (const s of [-1, 1]) b.at(s * 0.42, 1.8, 0, (q) => q.ring(0.11, 0.035, '#8a90a0', { n: 8, k: 4 }), { rz: Math.PI / 2 });
      for (let y = 0; y < 4; y++) for (let x = 0; x < 5; x++) b.box(-0.56 + x * 0.28, 1.2 - y * 0.28, 0.09, 0.18, 0.18, 0.02, x + y * 5 === 12 ? '#d2402f' : '#c9c2ae');
    },
  },
  coins: {
    w: 2.2, h: 1.9, idle: 'still',
    models: {
      pile: (b) => {
        for (const [x, z, n] of [[0, 0, 11], [-0.72, 0.15, 7], [0.72, 0.1, 5], [0.28, 0.62, 3], [-0.35, 0.66, 2]]) for (let i = 0; i < n; i++) b.cyl(x + (hash01(i * 7 + n) - 0.5) * 0.06, i * 0.125, z + (hash01(i + n * 3) - 0.5) * 0.06, 0.34, 0.11, { c: i % 2 ? '#e0a820' : '#f5cb3a', em: 0.12 }, { n: 10 });
      },
      coin: (b) => b.at(0, 0, 0, (q) => q.cyl(0, -0.05, 0, 0.3, 0.1, { c: '#ffd84a', em: 0.3 }, { n: 10, cap: { c: '#f5c32e', em: 0.3 } }), { rx: Math.PI / 2 }),
    },
    draw(r, M, t, o) {
      r.mesh(M.pile, o);
      for (let i = 0; i < 5; i++) {
        const c = t * 0.8 + i / 5;
        const k = c - Math.floor(c);
        const h = hash01(i * 31 + Math.floor(c));
        r.with(() => r.mesh(M.coin, o), (h - 0.5) * 1.6, 3.2 - k * k * 2.6, (hash01(i + Math.floor(c) * 3) - 0.5) * 0.8, 0, t * 8 + i, 0);
      }
    },
  },
  chest: {
    w: 2.1, h: 1.7, idle: 'still', light: ['#ffd24a', 3.5, 0.8],
    build: (b) => {
      const m = wood('#8a5630');
      b.box(0, 0.42, 0, 1.7, 0.84, 1.1, m);
      b.at(0, 0.84, -0.5, (q) => q.box(0, 0.12, 0.5, 1.7, 0.34, 1.1, m, { top: 1, topZ: 0.6 }), { rx: -0.95 });
      for (const x of [-0.7, 0.7]) b.box(x, 0.42, 0, 0.12, 0.88, 1.14, GOLD);
      b.box(0, 0.7, 0.57, 0.26, 0.3, 0.06, GOLD);
      for (let i = 0; i < 18; i++) b.at(-0.65 + hash01(i) * 1.3, 0.84 + hash01(i * 3) * 0.2, -0.35 + hash01(i * 5) * 0.75, (q) => q.cyl(0, 0, 0, 0.17, 0.05, { c: '#ffd23a', em: 0.4 }, { n: 8 }), { rx: hash01(i * 7) * 1.4, rz: hash01(i * 11) - 0.5 });
      b.ball(-0.3, 1.06, 0.12, 0.14, glow('#e0344a', 0.5), { n: 5, k: 3 }).ball(0.35, 1.04, 0, 0.13, glow('#4ad0ff', 0.5), { n: 5, k: 3 });
    },
    dots: (r, t, put) => twinkle(put, t, 0, 1.3, 0, 1, 8, [255, 240, 150]),
  },
  diamond: {
    w: 1.8, h: 1.8, y: 0.6, idle: 'spin',
    build: (b) => b.lathe([[0, 0], [0.9, 1.05], [0.56, 1.5], [0, 1.5]], 8, [glow('#6fd8f4', 0.35), glow('#b4f0ff', 0.4), glow('#e0faff', 0.5)]),
    dots: (r, t, put) => twinkle(put, t, 0, 0.9, 0, 1.1, 8, [255, 255, 255]),
  },
  crown: {
    w: 2, h: 1.6, y: 0.7, idle: 'spin',
    build: (b) => {
      b.lathe([[0.86, 0], [0.9, 0.5]], 10, { ...GOLD, ds: true }).lathe([[0.9, 0], [0.94, 0.12]], 10, { c: '#c9942a', ds: true });
      for (let i = 0; i < 10; i++) {
        const a = ((i + 0.5) / 10) * TAU;
        b.at(sin(a) * 0.88, 0.46, cos(a) * 0.88, (q) => q.cone(0, 0, 0, 0.2, i % 2 ? 0.5 : 0.75, GOLD, 4));
        b.ball(sin(a) * 0.9, i % 2 ? 1 : 1.26, cos(a) * 0.9, 0.08, GOLD, { n: 5, k: 3 }).ball(sin(a) * 0.92, 0.28, cos(a) * 0.92, 0.1, glow(i % 2 ? '#e0344a' : '#3a8ae0', 0.5), { n: 5, k: 3 });
      }
    },
  },
  swordpair: {
    w: 2.6, h: 3.25, idle: 'still', tags: [[-0.5, 2.5, 0, 'Ordinary: 70 cm blade'], [0.5, 2.92, 0, 'Drying Pole: 90 cm']],
    build: (b) => { standing(b, -0.5, 95, 25, '#26304a'); standing(b, 0.5, 114, 24, '#7a1f2c'); rack(b); },
  },
  oarpair: {
    w: 2.6, h: 3.5, idle: 'still', tags: [[-0.5, 2.92, 0, 'Drying Pole'], [0.5, 3.2, 0, 'Musashi: 127 cm']],
    build: (b) => { standing(b, -0.5, 114, 24, '#7a1f2c'); standing(b, 0.5, 127, 0); rack(b); },
  },
  sword: {
    w: 1.2, h: 2.9, y: 0.1, idle: 'sway',
    build: (b) => {
      b.extrude([[-0.15, 0.8], [0.15, 0.8], [0.13, 2.5], [0, 2.8], [-0.13, 2.5]], 0.07, '#dfe6ee', '#aab4c2').box(0, 1.65, 0, 0.04, 1.6, 0.1, '#b9c4d0');
      b.box(0, 0.76, 0, 0.8, 0.12, 0.17, GOLD).cyl(0, 0.28, 0, 0.07, 0.46, mat('#6b3a24', 'cloth'), { n: 6 }).ball(0, 0.22, 0, 0.12, GOLD, { n: 6, k: 4 });
    },
  },
  shield: {
    w: 1.8, h: 2.1, y: 0.3, idle: 'sway',
    build: (b) => {
      const pts = (s) => [[0, -1.05], [0.6, -0.5], [0.85, 0.2], [0.85, 0.9], [0, 1.02], [-0.85, 0.9], [-0.85, 0.2], [-0.6, -0.5]].map(([x, y]) => [x * s, y * s + 1.05]);
      b.extrude(pts(1), 0.16, GOLD).at(0, 0.08, 0.06, (q) => q.extrude(pts(0.88), 0.14, '#2f5fb8'));
      b.box(0, 1.1, 0.15, 0.2, 1.5, 0.05, '#f2efe6').box(0, 1.28, 0.15, 1.25, 0.2, 0.05, '#f2efe6').ball(0, 1.28, 0.18, 0.17, GOLD, { n: 7, k: 4 });
    },
  },
  cannon: {
    w: 2.7, h: 1.6, idle: 'still', view: 0.4,
    build: (b) => {
      b.at(0.1, 0.85, 0, (q) => q.lathe([[0, -1], [0.3, -0.9], [0.32, -0.3], [0.24, 1.1], [0.3, 1.2], [0.3, 1.3], [0.17, 1.3], [0.15, 0.8], [0, 0.8]], 10, ['#3a3c48', '#3a3c48', '#3a3c48', '#3a3c48', '#3a3c48', '#3a3c48', '#15161c', '#0c0c10']), { rz: -1.35 });
      b.box(-0.35, 0.5, 0, 1.4, 0.24, 0.5, wood('#8a5630'));
      for (const z of [-0.42, 0.42]) wheel(b, 0, 0.48, z, 0.48, 0.12);
      for (const [x, y, z] of [[1.3, 0.16, 0.6], [1.6, 0.16, 0.45], [1.42, 0.16, 0.9], [1.44, 0.42, 0.64]]) b.ball(x, y, z, 0.17, '#2a2c36', { n: 7, k: 5 });
    },
  },
  bomb: {
    w: 1.8, h: 2, idle: 'still',
    build: (b) => {
      b.ball(0, 0.8, 0, 0.8, '#2a2c38', { n: 12, k: 8 }).ball(-0.3, 1.1, 0.6, 0.13, '#5c6274', { n: 6, k: 4 });
      b.at(0.2, 1.48, 0, (q) => q.cyl(0, 0, 0, 0.2, 0.18, '#5c6274', { n: 8 }), { rz: -0.3 });
      b.rod([0.27, 1.65, 0], [0.42, 1.88, 0], 0.035, '#d9c49a', 4).rod([0.42, 1.88, 0], [0.66, 1.94, 0], 0.035, '#d9c49a', 4);
    },
    dots: (r, t, put) => sparks(put, t * 2, 0.68, 1.95, 0, 14, 0.35),
  },
  book: {
    w: 2.4, h: 1.6, y: 0.5, idle: 'still',
    models: {
      b: (b) => {
        for (const s of [-1, 1]) b.at(0, 0, 0, (q) => {
          q.box(s * 0.58, -0.03, 0, 1.12, 0.06, 1.5, '#b8322a').box(s * 0.55, 0.07, 0, 1.02, 0.14, 1.36, '#f6edd6');
          for (let i = 0; i < 7; i++) q.box(s * 0.56, 0.145, -0.5 + i * 0.16, 0.76 - hash01(i + s) * 0.25, 0.01, 0.05, '#8a7c66');
        }, { rz: s * 0.16 });
      },
      p: (b) => b.quad([0, 0, 0.66], [0.96, 0.02, 0.66], [0.96, 0.02, -0.66], [0, 0, -0.66], { c: '#fff8e4', ds: true }),
    },
    draw(r, M, t, o) {
      r.with(() => {
        r.mesh(M.b, o);
        for (let i = 0; i < 2; i++) { const k = (t * 0.7 + i * 0.5) % 1; r.with(() => r.mesh(M.p, o), 0, 0.15, 0, 0, 0, 0.16 + k * 2.8); }
      }, 0, 0.5, 0, 0.75);
    },
    dots: (r, t, put) => twinkle(put, t, 0, 1.3, 0, 0.9, 8, [255, 236, 150]),
  },
  scroll: {
    w: 2, h: 2, y: 0.4, idle: 'sway',
    build: (b) => {
      b.box(0, 1, 0, 1.4, 1.6, 0.04, mat('#eedcae', 'cloth'));
      for (const y of [0.15, 1.85]) b.at(0, y, 0.04, (q) => q.cyl(0, -0.85, 0, 0.14, 1.7, '#e0c88c', { n: 8 }).cyl(0, -1, 0, 0.06, 2, '#8a5630', { n: 6 }), { rz: Math.PI / 2 });
      for (let i = 0; i < 7; i++) b.box(-0.05 * (i % 3), 1.5 - i * 0.16, 0.03, 1 - hash01(i) * 0.3, 0.045, 0.02, '#7a5c38');
      b.ball(0.42, 0.42, 0.04, 0.14, '#c8342c', { n: 8, k: 3, sz: 0.4 });
    },
  },
  camera: {
    w: 2.2, h: 2, idle: 'sway', view: -0.3,
    build: (b) => {
      for (let i = 0; i < 3; i++) b.rod([0, 0.95, 0], [sin((i / 3) * TAU + 0.5) * 0.6, 0, cos((i / 3) * TAU + 0.5) * 0.6], 0.04, '#3a3c48', 4);
      b.box(0, 1.3, 0, 1.3, 0.75, 0.6, '#3a3c48');
      b.at(0, 1.28, 0.3, (q) => q.cyl(0, 0, 0, 0.32, 0.3, '#26252d', { n: 10, cap: glow('#5aa0e0', 0.5) }), { rx: Math.PI / 2 });
      for (const x of [-0.3, 0.32]) b.at(x, 1.95, 0, (q) => q.cyl(0, -0.08, 0, 0.3, 0.16, '#5c6274', { n: 10 }), { rx: Math.PI / 2 });
      b.ball(0.5, 1.5, 0.31, 0.06, glow('#ff3a2a', 1), { n: 5, k: 3 });
    },
  },
  guitar: {
    w: 1.4, h: 2.8, y: 0.15, idle: 'sway',
    build: (b) => {
      b.at(0, 0.6, 0, (q) => q.cyl(0, -0.12, 0, 0.6, 0.24, '#c8742c', { n: 12, cap: '#e09a4a' }), { rx: Math.PI / 2 }).at(0, 1.25, 0, (q) => q.cyl(0, -0.12, 0, 0.44, 0.24, '#c8742c', { n: 12, cap: '#e09a4a' }), { rx: Math.PI / 2 });
      b.at(0, 0.95, 0.125, (q) => q.cyl(0, 0, 0, 0.17, 0.01, '#2a1c14', { n: 10 }), { rx: Math.PI / 2 }).box(0, 2, 0.08, 0.16, 1.4, 0.1, '#5c3620').box(0, 2.78, 0.06, 0.26, 0.32, 0.08, '#8a4a24').box(0, 0.5, 0.14, 0.4, 0.07, 0.04, '#2a1c14');
      for (let i = 0; i < 4; i++) b.box(-0.05 + i * 0.034, 1.6, 0.145, 0.008, 2.2, 0.01, '#f4f0e0');
    },
    dots(r, t, put) { for (let i = 0; i < 6; i++) { const c = t * 0.6 + i / 6; const k = c - Math.floor(c); const x = 0.6 + k * 0.9 + sin(t * 4 + i) * 0.1; const y = 0.9 + k * 1.6; put(x, y, 0.2, 0.15, [60, 40, 110], 1); for (let q = 1; q < 5; q++) put(x + 0.06, y + q * 0.07, 0.2, 0.05, [60, 40, 110], 1); } },
  },
  ball: {
    w: 1.7, h: 1.7, idle: 'still',
    models: {
      b: (b) => {
        b.ball(0, 0, 0, 0.78, '#f8f8f4', { n: 14, k: 9 });
        for (let i = 0; i < 12; i++) { const y = 1 - (2 * (i + 0.5)) / 12; const a = i * 2.4; const q = Math.sqrt(1 - y * y); b.ball(sin(a) * q * 0.64, y * 0.64, cos(a) * q * 0.64, 0.23, '#26252d', { n: 5, k: 4 }); }
      },
    },
    draw(r, M, t, o) { const k = Math.abs(sin(t * 3.4)); r.with(() => r.mesh(M.b, o), 0, 0.78 + k * 0.9, 0, t * 2, t, 0, 1 + 0.1 * (1 - k) ** 6, 1 - 0.18 * (1 - k) ** 6, 1); },
  },
  trophy: {
    w: 1.9, h: 2.4, idle: 'still',
    build: (b) => {
      b.box(0, 0.2, 0, 0.9, 0.4, 0.9, '#3a2a30').box(0, 0.22, 0.46, 0.5, 0.18, 0.02, GOLD);
      b.lathe([[0.36, 0.4], [0.12, 0.6], [0.12, 0.85], [0.46, 1.2], [0.66, 2.1], [0.56, 2.1], [0.3, 1.4]], 10, { ...GOLD, ds: true });
      for (const s of [-1, 1]) b.rod([s * 0.6, 1.95, 0], [s * 0.92, 1.85, 0], 0.06, GOLD, 5).rod([s * 0.92, 1.85, 0], [s * 0.86, 1.4, 0], 0.06, GOLD, 5).rod([s * 0.86, 1.4, 0], [s * 0.48, 1.3, 0], 0.06, GOLD, 5);
      b.at(0, 1.66, 0.6, (q) => q.extrude(starPts(0.24, 0.1), 0.06, glow('#fff4c0', 0.6)));
    },
    dots: (r, t, put) => twinkle(put, t, 0, 1.6, 0, 1.1, 10, [255, 244, 170]),
  },
  pizza: {
    w: 2.2, h: 1.9, y: 0.4, idle: 'sway',
    build: (b) => b.at(0, 1, 0, (q) => {
      q.extrude([[0, -1.05], [0.85, 0.65], [-0.85, 0.65]], 0.14, '#f5c53a', '#d99a4a').rod([-0.95, 0.72, 0], [0.95, 0.72, 0], 0.17, mat('#d99a52', 'stone'), 7);
      for (const [x, y] of [[0, 0.3], [-0.38, 0.36], [0.36, 0.42], [0.1, -0.2], [-0.1, -0.6]]) q.at(x, y, 0.07, (w) => w.cyl(0, 0, 0, 0.15, 0.05, '#c8342c', { n: 8 }), { rx: Math.PI / 2 });
      for (const [x, y] of [[0.2, 0.1], [-0.2, 0], [0, -0.42]]) q.box(x, y, 0.1, 0.1, 0.05, 0.03, '#3f8a3a');
    }),
  },
  burger: {
    w: 2.1, h: 1.8, y: 0.2, idle: 'bob',
    build: (b) => {
      b.lathe([[0.75, 0.05], [0.86, 0.14], [0.86, 0.34], [0, 0.35]], 12, mat('#d9923f', 'cloth')).cyl(0, 0.36, 0, 0.92, 0.22, mat('#6b3a24', 'stone'), { n: 12 });
      b.box(0, 0.62, 0, 1.5, 0.06, 1.5, '#f5c53a').cyl(0, 0.66, 0, 0.95, 0.08, '#5fb04a', { n: 9 }).cyl(0, 0.75, 0, 0.82, 0.1, '#d2402f', { n: 12 });
      b.lathe([[0.9, 0.86], [0.92, 1.05], [0.7, 1.4], [0.35, 1.56], [0, 1.6]], 12, mat('#e09a45', 'cloth'));
      for (let i = 0; i < 14; i++) { const a = i * 2.4; const R = 0.15 + (i / 14) * 0.6; b.ball(sin(a) * R, 1.6 - R * R * 0.42, cos(a) * R, 0.05, '#fff4d6', { n: 4, k: 2 }); }
    },
  },
  coffee: {
    w: 1.9, h: 1.8, idle: 'still',
    build: (b) => {
      b.cyl(0, 0, 0, 0.95, 0.08, '#f2efe8', { n: 12 }).lathe([[0.42, 0.1], [0.62, 0.3], [0.7, 1.15], [0.62, 1.15], [0.6, 0.98], [0, 0.97]], 12, ['#f2efe8', '#d2402f', '#f2efe8', '#f2efe8', '#5c3420']);
      for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI; const c = ((i + 1) / 5) * Math.PI; b.rod([0.66 + sin(a) * 0.3, 0.65 + cos(a) * 0.28, 0], [0.66 + sin(c) * 0.3, 0.65 + cos(c) * 0.28, 0], 0.07, '#f2efe8', 5); }
    },
    dots(r, t, put) { for (let i = 0; i < 18; i++) { const c = t * 0.4 + i / 18; const k = c - Math.floor(c); put(sin(k * 7 + (i % 3) * 2) * 0.12 + ((i % 3) - 1) * 0.25, 1.1 + k * 1.1, 0, 0.1, [240, 240, 246], 0.6 * (1 - k)); } },
  },
  apple: {
    w: 1.7, h: 1.9, y: 0.3, idle: 'spin',
    build: (b) => {
      b.lathe([[0, 0.12], [0.36, 0.02], [0.72, 0.45], [0.78, 0.95], [0.5, 1.35], [0.2, 1.36], [0, 1.2]], 10, '#d6352c');
      b.rod([0, 1.22, 0], [0.08, 1.65, 0], 0.04, '#5c3620', 4).at(0.1, 1.5, 0, (q) => q.ball(0.22, 0.06, 0, 0.24, '#5fb04a', { n: 6, k: 3, sy: 0.35, sz: 0.55 }), { rz: 0.4 });
    },
  },
  bed: {
    w: 2.7, h: 1.5, idle: 'still', view: -0.6,
    build: (b) => {
      const m = wood('#8a5630');
      b.box(0, 0.35, 0, 2.4, 0.22, 1.5, m).box(-1.2, 0.8, 0, 0.14, 1.4, 1.6, m).box(1.2, 0.5, 0, 0.14, 0.8, 1.6, m).box(0, 0.55, 0, 2.3, 0.24, 1.4, '#f6f2ea');
      b.box(0.35, 0.68, 0, 1.6, 0.16, 1.46, mat('#4a6fc0', 'tiles')).box(-0.85, 0.76, 0, 0.46, 0.2, 1, '#ffffff', { top: 0.8 });
    },
    dots(r, t, put) { for (let i = 0; i < 3; i++) { const k = (t * 0.45 + i / 3) % 1; const s = 0.1 + k * 0.16; const x = -0.6 + k * 0.6; const y = 1.2 + k * 1.2; for (let q = 0; q < 4; q++) { put(x + q * s * 0.4, y + s * 1.2, 0.3, s * 0.35, [235, 240, 255], 1); put(x + q * s * 0.4, y, 0.3, s * 0.35, [235, 240, 255], 1); put(x + q * s * 0.4, y + q * s * 0.4, 0.3, s * 0.35, [235, 240, 255], 1); } } },
  },
  door: {
    w: 1.7, h: 2.6, idle: 'still', light: ['#ffe6a0', 4, 0.8],
    models: {
      f: (b) => {
        const m = stone('#8f8a94');
        b.box(-0.75, 1.2, 0, 0.26, 2.4, 0.4, m).box(0.75, 1.2, 0, 0.26, 2.4, 0.4, m).box(0, 2.48, 0, 1.8, 0.26, 0.44, m).box(0, 1.2, -0.1, 1.24, 2.4, 0.02, glow('#fff0b8', 1));
      },
      d: (b) => b.box(0.62, 1.18, 0, 1.22, 2.34, 0.1, wood('#8a3f2c')).ball(1.08, 1.15, 0.08, 0.08, GOLD, { n: 6, k: 4 }),
    },
    draw(r, M, t, o) { r.mesh(M.f, o); r.with(() => r.mesh(M.d, o), -0.62, 0, 0.06, 0, -0.5 - 0.45 * sin(t * 1.1)); },
  },
  key: {
    w: 1.2, h: 2.4, y: 0.4, idle: 'spin',
    build: (b) => b.at(0, 1.85, 0, (q) => q.ring(0.42, 0.12, GOLD, { n: 12, k: 5 }), { rx: Math.PI / 2 }).rod([0, 1.4, 0], [0, 0.1, 0], 0.1, GOLD, 6).box(0.22, 0.22, 0, 0.36, 0.14, 0.12, GOLD).box(0.17, 0.52, 0, 0.26, 0.14, 0.12, GOLD),
  },
  question: {
    w: 1.6, h: 2.5, y: 0.3, idle: 'sway',
    build: (b) => {
      const m = glow('#ffcf3a', 0.35);
      const p = [[-0.55, 1.65], [-0.4, 2.05], [0, 2.22], [0.42, 2.05], [0.55, 1.65], [0.4, 1.3], [0.1, 1.08], [0, 0.72]];
      for (let i = 0; i < p.length - 1; i++) b.rod([...p[i], 0], [...p[i + 1], 0], 0.2, m, 7).ball(p[i][0], p[i][1], 0, 0.2, m, { n: 7, k: 4 });
      b.ball(0, 0.22, 0, 0.24, m, { n: 8, k: 5 });
    },
  },
  exclaim: { w: 1.1, h: 2.4, y: 0.3, idle: 'sway', build: (b) => b.at(0, 0.75, 0, (q) => q.lathe([[0.14, 0], [0.32, 1.35], [0, 1.5]], 8, glow('#ff4a3a', 0.3))).ball(0, 0.28, 0, 0.26, glow('#ff4a3a', 0.3), { n: 8, k: 5 }) },
  arrow: { w: 1.8, h: 2.5, y: 0.3, idle: 'bob', build: (b) => b.extrude([[-0.3, 0], [0.3, 0], [0.3, 1.2], [0.8, 1.2], [0, 2.2], [-0.8, 1.2], [-0.3, 1.2]], 0.4, glow('#4fd06a', 0.2), '#2f9a48') },
  thermometer: {
    w: 1, h: 2.7, y: 0.15, idle: 'still',
    models: {
      t: (b) => { b.ball(0, 0.4, 0, 0.4, glow('#e0344a', 0.4), { n: 10, k: 6 }).rod([0, 0.6, 0], [0, 2.5, 0], 0.2, { c: '#eaf6ff', a: 0.4 }, 8); for (let i = 0; i < 8; i++) b.box(0.26, 0.95 + i * 0.19, 0, i % 2 ? 0.12 : 0.2, 0.03, 0.05, '#2a2a38'); },
      m: (b) => b.cyl(0, 0, 0, 0.12, 1, glow('#ff4a5a', 0.6), { n: 7 }),
    },
    draw(r, M, t, o) { r.with(() => r.mesh(M.m, o), 0, 0.6, 0, 0, 0, 0, 1, 1.05 + 0.7 * sin(t * 1.4), 1); r.mesh(M.t, o); },
  },
  tombstone: {
    w: 1.6, h: 2, idle: 'still',
    build: (b) => {
      b.at(0, 0, 0, (q) => q.extrude([[-0.6, 0], [0.6, 0], [0.6, 1.3], [0.42, 1.68], [0, 1.85], [-0.42, 1.68], [-0.6, 1.3]], 0.34, stone('#9a9aa6')));
      b.box(0, 0.08, 0.5, 1.7, 0.16, 1.5, mat('#6b4a32', 'ground')).box(0, 1.2, 0.18, 0.1, 0.55, 0.03, '#5c5c68').box(0, 1.3, 0.18, 0.36, 0.1, 0.03, '#5c5c68');
    },
  },
  bell: {
    w: 1.8, h: 2, y: 0.5, idle: 'still',
    models: { b: (b) => b.lathe([[0.86, -1.5], [0.7, -1.2], [0.52, -0.5], [0.3, -0.15], [0, -0.05]], 10, { ...GOLD, ds: true }).ball(0, -1.55, 0, 0.19, '#c9942a', { n: 7, k: 4 }).at(0, 0.05, 0, (q) => q.ring(0.14, 0.05, GOLD, { n: 8, k: 4 }), { rx: Math.PI / 2 }) },
    draw: (r, M, t, o) => r.with(() => r.mesh(M.b, o), 0, 1.8, 0, 0, 0.3, 0.4 * sin(t * 8)),
  },
  speech: {
    w: 2.1, h: 1.9, y: 0.6, idle: 'bob',
    build: (b) => { b.box(0, 1, 0, 1.9, 1.15, 0.3, '#fbfbf6').at(-0.4, 0.45, 0, (q) => q.extrude([[-0.2, 0.02], [0.25, 0.02], [-0.25, -0.42]], 0.28, '#fbfbf6')); for (const x of [-0.5, 0, 0.5]) b.ball(x, 1, 0.17, 0.14, '#2f6fd0', { n: 8, k: 4 }); },
  },
};

// ------------------------------------------------------------------ partikler

function smoke(put, t, x, y, z, n, c, size, drift = 0.25) {
  for (let i = 0; i < n; i++) {
    const q = t * 0.45 + i / n;
    const k = q - Math.floor(q);
    const h = hash01(i * 53 + Math.floor(q) * 11);
    put(x + (h - 0.5) * k * 0.9 + drift * k, y + k * 1.9, z + (hash01(i * 7) - 0.5) * k * 0.6, (0.14 + k * 0.34) * size, c, 0.75 * (1 - k * k));
  }
}

function sparks(put, t, x, y, z, n, R) {
  for (let i = 0; i < n; i++) {
    const q = t * 0.9 + i / n;
    const k = q - Math.floor(q);
    const a = hash01(i * 13 + Math.floor(q) * 5) * TAU;
    put(x + sin(a) * R * k * 0.7, y + k * 1.6 * R + 0.1, z + cos(a) * R * k * 0.7, 0.06, k < 0.5 ? [255, 226, 110] : [255, 130, 50], 1);
  }
}

function twinkle(put, t, x, y, z, R, n, c) {
  for (let i = 0; i < n; i++) {
    const q = t * 1.1 + i / n;
    const k = q - Math.floor(q);
    const s = i * 17 + Math.floor(q) * 3;
    const a = hash01(s) * TAU;
    const e = hash01(s + 1) * 2 - 1;
    const px = x + sin(a) * R;
    const py = y + e * R * 0.8;
    const pz = z + cos(a) * R * 0.6;
    const g = sin(k * Math.PI) * 0.07;
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) put(px + dx * g, py + dy * g, pz, g, c, 1);
  }
}

// ------------------------------------------------------------------ oppslag

const cache = new Map();

const D2R = Math.PI / 180;

function customDef(c) {
  return {
    idle: 'sway',
    build(b) {
      for (const p of c.parts) {
        const m = p.glow ? { c: p.color, em: 0.8 } : p.color;
        const [w, h, d] = p.size;
        b.at(p.pos[0], p.pos[1], p.pos[2], (q) => {
          if (p.shape === 'box') q.box(0, 0, 0, w, h, d, m);
          else if (p.shape === 'ball') q.at(0, 0, 0, (s) => s.ball(0, 0, 0, 0.5, m, { n: 10, k: 6 }), { sx: w, sy: h, sz: d });
          else if (p.shape === 'ring') q.at(0, 0, 0, (s) => s.ring(0.42, 0.08, m, { n: 16, k: 5 }), { sx: w, sy: h, sz: d });
          else q.at(0, -h / 2, 0, (s) => (p.shape === 'cylinder' ? s.cyl(0, 0, 0, 0.5, 1, m, { n: 10 }) : s.lathe([[0, 0], [0.5, 0], [0, 1]], p.shape === 'cone' ? 10 : 4, m, { phase: Math.PI / 4 })), { sx: w, sy: h, sz: d });
        }, { rx: p.rot[0] * D2R, ry: p.rot[1] * D2R, rz: p.rot[2] * D2R });
      }
    },
  };
}

/** Ferdig bygget ting: { def, M: { navn: modell }, w, h, y }. `custom` er en ting AI-en har laget selv. */
export function getThing(id, custom = null) {
  const key = custom ? `c:${JSON.stringify(custom)}` : id;
  let T = cache.get(key);
  if (T) return T;
  const def = custom ? customDef(custom) : MODELS[id] || MODELS.question;
  const M = {};
  if (def.models) for (const [k, fn] of Object.entries(def.models)) M[k] = model(fn);
  else M.main = model(def.build);
  T = { id: custom ? 'custom' : id, def, M, w: def.w, h: def.h, y: def.y || 0, k: 1, oy: 0 };
  if (custom) {
    // AI-ens egne ting: størrelsen justeres, og de settes på bakken.
    const { min, max } = M.main;
    const w = Math.max(0.1, max[0] - min[0], max[2] - min[2]);
    const h = Math.max(0.1, max[1] - min[1]);
    T.k = Math.min(3 / w, 2.5 / h);
    T.oy = -min[1] * T.k;
    T.w = w * T.k;
    T.h = h * T.k;
  }
  if (cache.size > 160) cache.clear();
  cache.set(key, T);
  return T;
}

/** Tegner tingen (i det koordinatsystemet som er satt opp). o: valgene til R3D.mesh + { active, fast }. */
export function drawThing(r, T, t, o = {}) {
  if (T.def.draw) T.def.draw(r, T.M, t, o);
  else if (T.k !== 1 || T.oy) r.with(() => r.mesh(T.M.main, o), 0, T.oy, 0, 0, 0, 0, T.k);
  else r.mesh(T.M.main, o);
}

// Snittet gjennom en ting som deles: lag på lag i kuler (jorda, sola, planetene), ellers én farge.
export const CORE = {
  earth: ['#e8622c', '#ffb03a', '#fff0b0'], moon: ['#8f8c86', '#b0a89a', '#e0a060'], mars: ['#b04a2a', '#d98a4a', '#ffd08a'], sun: ['#ff8a2a', '#ffc83a', '#ffffff'],
};
export const coreColors = (id) => CORE[id]?.map(rgb) || null;
