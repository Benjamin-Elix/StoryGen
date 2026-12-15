// Horisonten og livet i 3D-verdenene. Ingen verden skal ende i tomhet: `horizon` bygger lag på lag med
// åser, fjell, skyline, øyer … hele veien rundt. `LIFE` er alt som lever og beveger seg på hvert sted.
import { model, rgb, mix } from './r3d.js';
import { mat, tex } from './textures.js';
import { getThing, drawThing } from './things.js';
import { hash01 } from '../rng.js';

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;
const wrap = (v, L) => ((((v + L) % (2 * L)) + 2 * L) % (2 * L)) - L;

// ------------------------------------------------------------------ horisonten

/** Ting jevnt fordelt i en hel ring rundt scenen: fn(x, z, vinkel, nummer, tilfeldig) */
function around(r, n, R, fn, jitter = 0.35) {
  for (let i = 0; i < n; i++) {
    const a = ((i + (r() - 0.5) * jitter) / n) * TAU;
    const d = R * (0.94 + r() * 0.12);
    fn(sin(a) * d, cos(a) * d, a, i, r);
  }
}

const LAYERS = {
  // Grønne åser i to lag, med trær og små hus på
  hills(b, r, [c1, c2, tree]) {
    around(r, 15, 43, (x, z) => b.ball(x, -5, z, 15 + r() * 4, mat(c1, 'ground'), { n: 9, k: 6, sy: 0.75 }));
    around(r, 17, 30, (x, z) => b.ball(x, -4.2, z, 8.5 + r() * 2.4, mat(c2, 'ground'), { n: 9, k: 6, sy: 0.66 }));
    if (tree) around(r, 44, 25.5, (x, z, a, i) => b.at(x, 0.4 + r() * 0.7, z, (q) => (i % 3 ? q.ball(0, 1.2, 0, 1.2 + r() * 0.6, mat(tree, 'leaves'), { n: 6, k: 4 }) : q.cone(0, 0, 0, 1.2, 3.4 + r(), mat(tree, 'leaves'), 6))), 0.8);
  },
  mountains(b, r, [c, cap, c2]) {
    around(r, 15, 42, (x, z) => { const h = 11 + r() * 9; b.at(x, -0.5, z, (q) => q.lathe([[10, 0], [6, h * 0.42], [2.7, h * 0.74], [0, h]], 6, [mat(c, 'stone'), mat(c, 'stone'), cap || mat(c, 'stone')], { phase: x, rep: 3 })); });
    around(r, 17, 31, (x, z) => { const h = 4 + r() * 4; b.at(x, -0.4, z, (q) => q.lathe([[6.4, 0], [3.6, h * 0.5], [0, h]], 6, mat(c2 || c, 'stone'), { phase: z, rep: 2 })); });
  },
  forest(b, r, [c1, c2, trunk]) {
    around(r, 46, 25, (x, z) => { const s = 2.2 + r() * 1.3; b.at(x, 0, z, (q) => { q.cyl(0, 0, 0, 0.18, 0.8, trunk, { n: 4 }); for (let i = 0; i < 2; i++) q.at(0, 0.5 + i * 1, 0, (w) => w.cone(0, 0, 0, 1.15 - i * 0.35, 1.9, mat(c1, 'leaves'), 5)); }, { s }); });
    around(r, 40, 19, (x, z) => { const s = 1.7 + r(); b.at(x, 0, z, (q) => { q.cyl(0, 0, 0, 0.18, 0.8, trunk, { n: 4 }); for (let i = 0; i < 2; i++) q.at(0, 0.5 + i * 1, 0, (w) => w.cone(0, 0, 0, 1.1 - i * 0.35, 1.8, mat(c2, 'leaves'), 5)); }, { s }); }, 0.7);
  },
  skyline(b, r, [cols, night]) {
    const m = (c) => (night ? { c, tex: tex('windowsNight'), em: 0.5 } : mat(c, 'windows'));
    const put = (x, z, a, w, h, c) => b.at(x, h / 2, z, (q) => {
      q.box(0, 0, 0, w, h, w, m(c), { rep: 2.2, faces: { top: mix(rgb(c), [0, 0, 0], 0.4) } });
      if (h > 13) q.box(0, h / 2 + 0.7, 0, w * 0.5, 1.4, w * 0.5, mix(rgb(c), [0, 0, 0], 0.2)).rod([0, h / 2 + 1.4, 0], [0, h / 2 + 3.6, 0], 0.08, '#4a5366', 4);
    }, { ry: a });
    around(r, 40, 37, (x, z, a) => put(x, z, a, 4.6 + r() * 1.6, 9 + r() * 15, cols[Math.floor(r() * cols.length)]));
    around(r, 34, 25, (x, z, a) => put(x, z, a, 3.6 + r() * 1.2, 4 + r() * 8, cols[Math.floor(r() * cols.length)]));
  },
  dunes(b, r, [c1, c2, rock]) {
    around(r, 15, 42, (x, z) => b.ball(x, -3.5, z, 14 + r() * 4, mat(c1, 'sand'), { n: 10, k: 6, sy: 0.55 }));
    around(r, 16, 29, (x, z) => b.ball(x, -2.4, z, 8 + r() * 2.5, mat(c2, 'sand'), { n: 10, k: 6, sy: 0.5 }));
    if (rock) around(r, 9, 35, (x, z) => { const h = 5 + r() * 5; b.at(x, 0, z, (q) => q.lathe([[3.6, 0], [2.8, h * 0.6], [2.6, h], [0, h]], 7, mat(rock, 'stone'), { rep: 3, phase: x })); }, 0.9);
  },
  ice(b, r) {
    around(r, 16, 42, (x, z) => { const h = 8 + r() * 8; b.at(x, -0.5, z, (q) => q.lathe([[9, 0], [5, h * 0.45], [0, h]], 6, [mat('#a9c6dc', 'stone'), '#ffffff'], { phase: x, rep: 3 })); });
    around(r, 18, 29, (x, z) => b.ball(x, -3, z, 7 + r() * 2.5, mat('#eaf4fa', 'sand'), { n: 9, k: 6, sy: 0.62 }));
  },
  craters(b, r, [c]) {
    around(r, 17, 40, (x, z) => b.ball(x, -3, z, 10 + r() * 4, mat(c, 'crater'), { n: 9, k: 6, sy: 0.6 }));
    around(r, 16, 27, (x, z, a, i) => (i % 2 ? b.ball(x, -1.5, z, 5 + r() * 2, mat(c, 'crater'), { n: 8, k: 5, sy: 0.55 }) : b.at(x, 0, z, (q) => q.lathe([[4, 0], [2.8, 1.5], [2.3, 1.5], [1.6, 0.3], [0, 0.2]], 9, mat(c, 'stone')))));
  },
  // Åpent hav med øyer, fjell i det fjerne og land bak kameraet
  coast(b, r, [c, rockc]) {
    around(r, 18, 43, (x, z, a) => (z < -8 ? b.at(x, -1, z, (q) => { const h = 5 + r() * 7; q.lathe([[9, 0], [5, h * 0.5], [0, h]], 7, [mat(rockc, 'stone'), mat(c, 'leaves')], { phase: x }); }) : b.ball(x, -4, z, 13 + r() * 3, mat(c, 'ground'), { n: 9, k: 6, sy: 0.7 })));
    for (const [x, z, s] of [[-19, -24, 3], [14, -27, 3.8], [27, -20, 2.8], [2, -33, 3.2]]) b.at(x, -0.8, z, (q) => { q.ball(0, 0, 0, 1, mat('#e6cf94', 'sand'), { n: 9, k: 5, sy: 0.4, sx: 1.5 }).ball(0.1, 0.2, 0, 0.75, mat(c, 'leaves'), { n: 8, k: 5, sy: 0.9, sx: 1.2 }).ball(-0.6, 0.15, 0.1, 0.4, mat(rockc, 'stone'), { n: 6, k: 4 }); }, { s });
  },
  reef(b, r) {
    around(r, 17, 24, (x, z) => { const h = 4 + r() * 6; b.at(x, -0.4, z, (q) => q.lathe([[4.4, 0], [3.2, h * 0.5], [1.8, h * 0.85], [0, h]], 7, mat('#3a6a86', 'stone'), { phase: x, rep: 2 })); });
    around(r, 26, 15, (x, z, a, i) => { if (z < 6) b.at(x, 0, z, (q) => { for (let k = 0; k < 5; k++) { const e = (k / 5) * TAU + i; q.rod([0, 0, 0], [sin(e) * 0.6, 1.2 + r() * 1.2, cos(e) * 0.6], 0.16, mat(['#f0706a', '#f2a03a', '#c06ad0', '#5ad0b0'][i % 4], 'stone'), 5, 0.1); } }); }, 0.8);
  },
  lava(b, r) {
    around(r, 16, 41, (x, z) => { const h = 9 + r() * 8; b.at(x, -0.5, z, (q) => q.lathe([[9, 0], [5.4, h * 0.45], [2, h * 0.9], [0, h * 0.86]], 7, [mat('#4e3a38', 'stone'), mat('#5c4340', 'stone'), { c: '#ffffff', tex: tex('lava'), em: 1 }], { phase: x, rep: 3 })); });
    around(r, 24, 25, (x, z) => { const h = 3 + r() * 4; b.at(x, 0, z, (q) => q.lathe([[2.6, 0], [1.4, h * 0.5], [0, h]], 5, mat('#3d3132', 'stone'), { phase: z })); }, 0.8);
  },
  // Rom og plattform: et fargerikt belte av planeter, asteroider og stasjoner hele veien rundt
  cosmos(b, r) {
    around(r, 46, 30, (x, z) => b.at(x, -9 + r() * 24, z, (q) => q.ball(0, 0, 0, 0.8 + r() * 1.3, mat(['#8a7a70', '#6f6a86', '#a08468'][Math.floor(r() * 3)], 'crater'), { n: 6, k: 4 }), { ry: r() * 6 }), 0.9);
    for (const [a, y, d, R, c] of [[2.4, 7, 34, 4.4, '#e08a5a'], [0.9, -2, 36, 5, '#5fb6a8'], [3.9, 12, 38, 3, '#c48ae0'], [5.2, 3, 36, 4.2, '#e0c05a'], [0.1, 8, 34, 3.6, '#6a8ae0'], [1.6, 13, 38, 2.6, '#f0a0b0']]) b.at(sin(a) * d, y, cos(a) * d, (q) => q.ball(0, 0, 0, R, mat(c, 'cloth'), { n: 12, k: 8 }).ball(0, 0, 0, R * 1.02, { c, em: 0.2, a: 0.25 }, { n: 12, k: 8 }));
    // Stjernetåke: store, svake skyer
    around(r, 14, 44, (x, z, a, i) => b.at(x, -6 + r() * 22, z, (q) => q.ball(0, 0, 0, 7 + r() * 4, { c: ['#7a3ac0', '#2a5ac8', '#c03a8a', '#2a9aa8'][i % 4], em: 1, a: 0.16, nf: true }, { n: 8, k: 5, sy: 0.6 })), 0.9);
  },
  backdrop(b, r, [cols]) {
    around(r, 22, 18, (x, z, a, i) => { const c = cols[i % cols.length]; b.at(x, 0, z, (q) => (i % 3 === 0 ? q.ball(0, 2.6, 0, 2.8, mat(c, 'cloth'), { n: 9, k: 6 }) : i % 3 === 1 ? q.box(0, 2.6 + (i % 4), 0, 3, 5.4 + (i % 4) * 2, 3, mat(c, 'cloth')) : q.cone(0, 0, 0, 2.6, 6.4, mat(c, 'cloth'), 5)), { ry: i }); }, 0.3);
    around(r, 18, 27, (x, z, a, i) => b.box(x, 5, z, 6, 10 + (i % 5) * 2.4, 6, mat(cols[(i + 2) % cols.length], 'cloth')), 0.3);
  },
};

const HORIZON = {
  meadow: ['hills', '#69a84c', '#78b94e', '#4b9143'], farm: ['hills', '#8fb04a', '#a3bd52', '#5f9a44'], forest: ['forest', '#2b6b45', '#347b4b', '#5a4030'], suburb: ['hills', '#5fa04a', '#70b24c', '#468a42'],
  city: ['skyline', ['#c9a08a', '#9fb2cc', '#c2c6d0', '#b98a78', '#8fa4b8']], desert: ['dunes', '#d9ad62', '#e4bb70', '#c08a50'], beach: ['coast', '#4f9350', '#8a8478'], underwater: ['reef'], arctic: ['ice'],
  mountains: ['mountains', '#868394', '#ffffff', '#6d8a5c'], volcano: ['lava'], space: ['cosmos'], moon: ['craters', '#a5a5b2'], mars: ['dunes', '#b9623c', '#c56f45', '#a3502f'],
  castle: ['hills', '#5f9a4a', '#73ad4e', '#3f8040'], rome: ['hills', '#a9b060', '#bdbb70', '#4a7d48'], graveyard: ['forest', '#22304a', '#2a3a50', '#2a2430'], studio: ['backdrop', ['#ff6a8a', '#ffb84a', '#5be0c0', '#7a8aff', '#ff8ad0', '#ffe14a', '#5ad0ff']],
  harbor: ['coast', '#5a8f58', '#8d877c'], prehistoric: ['mountains', '#7a7a5c', null, '#5f9040'], future: ['skyline', ['#4a5078', '#565a8c', '#3f466c', '#5a4a80'], true],
};

/** Bygger horisonten for et sted inn i modellen av det som står stille. */
export function horizon(b, rnd, place, time) {
  const h = HORIZON[place];
  if (!h) return;
  const [kind, ...args] = h;
  LAYERS[kind](b, rnd, kind === 'skyline' ? [args[0], args[1] || time === 'night'] : args);
}

// ------------------------------------------------------------------ små modeller som går igjen

const cache = new Map();
const M = (key, fn) => {
  let m = cache.get(key);
  if (!m) {
    m = model(fn);
    cache.set(key, m);
  }
  return m;
};

/** En liten person som går: { c: klær, skin, hat } */
function walker(r, o, t, x, y, z, yaw, s, c, hat, skin = '#e0a880') {
  const body = M(`w|${c}|${hat}|${skin}`, (b) => {
    b.box(0, 1.02, 0, 0.5, 0.72, 0.3, mat(c, 'cloth'), { top: 0.8 }).ball(0, 1.6, 0, 0.25, skin, { n: 7, k: 5 });
    if (hat === 'helmet') b.at(0, 1.6, 0, (q) => q.lathe([[0.29, 0], [0.26, 0.14], [0, 0.32]], 7, mat('#a9b4c2', 'metal')));
    else if (hat === 'toga') b.box(0.12, 0.9, 0.05, 0.34, 1, 0.34, '#f4f0e4', { top: 0.6 }).ball(0, 1.68, -0.04, 0.25, '#5a3a24', { n: 6, k: 4 });
    else if (hat === 'worker') b.at(0, 1.62, 0, (q) => q.lathe([[0.33, 0], [0.26, 0.05], [0, 0.26]], 7, '#f4c22b'));
    else b.ball(0, 1.7, -0.05, 0.25, hat || '#4a3020', { n: 6, k: 4 });
  });
  const leg = M(`l|${c}`, (b) => b.box(0, -0.33, 0, 0.17, 0.68, 0.2, hat === 'toga' ? skin : '#3a4460').box(0, -0.64, 0.05, 0.18, 0.1, 0.3, '#2a2730'));
  const arm = M(`a|${c}|${skin}`, (b) => b.box(0, -0.22, 0, 0.14, 0.46, 0.16, mat(c, 'cloth')).box(0, -0.5, 0, 0.13, 0.13, 0.14, skin));
  const w = t * 7 + x;
  r.with(() => {
    r.mesh(body, o);
    for (const d of [-1, 1]) {
      r.with(() => r.mesh(leg, o), d * 0.13, 0.68, 0, sin(w) * 0.6 * d);
      r.with(() => r.mesh(arm, o), d * 0.31, 1.3, 0, -sin(w) * 0.5 * d);
    }
  }, x, y + Math.abs(sin(w)) * 0.04, z, 0, yaw, 0, s);
}

/** En ting fra biblioteket (fugl, ku, skip …) på et sted. */
const put = (r, id, t, o, x, y, z, yaw, s, rz = 0) => r.with(() => drawThing(r, getThing(id), t, o), x, y, z, 0, yaw, rz, s);

/** Kjører/går/flyr på tvers av scenen i løkke. */
const pass = (r, id, t, o, { v = 2, L = 24, y = 0, z = -14, s = 0.6, off = 0, bob = 0, hop = 0 }) => {
  const x = wrap(t * v + off, L);
  put(r, id, t, o, x, y + (hop ? Math.abs(sin(t * hop)) * 0.35 * s : 0) + bob * sin(t * 1.7 + off), z, v > 0 ? 0 : Math.PI, s);
};

const balloon = (c1, c2) => (b) => {
  b.lathe([[0.3, 1.2], [0.95, 2.2], [1.3, 3.2], [1.1, 4.1], [0.5, 4.7], [0, 4.8]], 10, [c1, c2, c1, c2, c1]).box(0, 0.3, 0, 0.6, 0.5, 0.6, mat('#a3754a', 'planks'));
  for (const [x, z] of [[-0.25, -0.25], [0.25, -0.25], [-0.25, 0.25], [0.25, 0.25]]) b.rod([x, 0.5, z], [x, 1.3, z], 0.02, '#4a3020', 3);
};
const flap = (c) => (b) => b.tri([-0.5, 0.1, 0.06], [0, 0, -0.14], [0, 0, 0.2], { c, ds: true, em: 0.25 }).tri([0.5, 0.1, 0.06], [0, 0, 0.2], [0, 0, -0.14], { c, ds: true, em: 0.25 });

/** Fugler, flaggermus, sommerfugler … i bue: */
function flock(r, o, t, n, { c = '#2a2c3a', y = 6, z = -13, s = 0.8, v = 2.4, L = 22, wing = 11, spread = 4, seed = 0 }) {
  const m = M(`f|${c}`, flap(c));
  for (let i = 0; i < n; i++) {
    const h = hash01(i * 7 + seed);
    r.with(() => r.mesh(m, o), wrap(t * v + i * 1.5 + h * 3, L), y + (h - 0.5) * spread + 0.4 * sin(t * 1.3 + i), z - hash01(i * 3 + seed) * 5, 0, Math.PI / 2 + (v < 0 ? Math.PI : 0), 0, s, s * 1.7 * sin(t * wing + i * 2), s);
  }
}

const CLOTHES = ['#d2402f', '#3f74cc', '#e0a82e', '#3f9a5a', '#8a5ac0', '#e07a9a', '#e8e4da'];

/** Små prikker: fn(put) i verdenskoordinater. */
const rise = (r, t, n, x, y, z, w, hgt, c, size, speed = 0.5, a = 0.7) => {
  for (let i = 0; i < n; i++) {
    const q = t * speed + i / n;
    const k = q - Math.floor(q);
    const h = hash01(i * 31 + Math.floor(q) * 7);
    r.dot([x + (h - 0.5) * w * (0.4 + k), y + k * hgt, z + (hash01(i * 5) - 0.5) * w * 0.6], size * (0.6 + k), c, a * (1 - k));
  }
};

// ------------------------------------------------------------------ livet på hvert sted

export const LIFE = {
  meadow(r, t, o) {
    for (let i = 0; i < 3; i++) put(r, 'cow', t, o, -10 + i * 8 + sin(t * 0.2 + i) * 0.8, 0, -11 - (i % 2) * 3, i * 2.1, 0.62);
    r.with(() => r.mesh(M('bal1', balloon('#e0483a', '#f6c83a')), o), wrap(t * 0.35 - 6, 26), 6.4 + sin(t * 0.5) * 0.4, -20, 0, t * 0.2, 0, 1.1);
    r.with(() => r.mesh(M('bal2', balloon('#3f74cc', '#f4f1e8')), o), wrap(t * 0.28 + 11, 26), 9 + sin(t * 0.4 + 2) * 0.4, -25, 0, t * 0.15, 0, 1.2);
    flock(r, o, t, 4, { c: '#f27aa8', y: 1, z: -3.2, s: 0.26, v: 0.5, L: 6, wing: 16, spread: 0.9 });
    flock(r, o, t, 3, { c: '#ffd84a', y: 1.2, z: -2.8, s: 0.24, v: -0.6, L: 6, wing: 18, spread: 0.9, seed: 9 });
    pass(r, 'plane', t, o, { v: 3, L: 34, y: 13, z: -34, s: 0.8 });
  },
  farm(r, t, o) {
    for (let i = 0; i < 4; i++) put(r, 'cow', t, o, -9.5 + i * 2.6 + sin(t * 0.25 + i * 2) * 0.5, 0, -6 - (i % 2) * 1.2, i * 1.7, 0.5);
    const tr = M('tractor', (b) => { b.box(0.4, 0.8, 0, 1.5, 0.6, 0.8, '#3f9a48').box(-0.6, 1.2, 0, 0.8, 1.3, 0.9, { c: '#9fd0e8', em: 0.1 }).box(-0.6, 1.9, 0, 1, 0.1, 1.1, '#2f7a38').cyl(0.8, 1.1, 0, 0.07, 0.7, '#26252d', { n: 5 }); for (const z of [-0.55, 0.55]) b.at(-0.6, 0.62, z, (q) => q.cyl(0, -0.15, 0, 0.62, 0.3, '#26252d', { n: 9 }), { rx: Math.PI / 2 }).at(0.9, 0.36, z, (q) => q.cyl(0, -0.12, 0, 0.36, 0.24, '#26252d', { n: 8 }), { rx: Math.PI / 2 }); });
    const x = wrap(t * 1.3, 14);
    r.with(() => r.mesh(tr, o), x, 0.04 * Math.abs(sin(t * 14)), -17, 0, 0, 0, 1.2);
    rise(r, t, 8, x + 0.9, 2.2, -17, 0.3, 1.6, [120, 120, 124], 0.16, 1.1);
    const hen = M('hen', (b) => b.ball(0, 0.3, 0, 0.24, '#fbf8f0', { n: 6, k: 4, sx: 1.2 }).ball(0.24, 0.55, 0, 0.13, '#fbf8f0', { n: 5, k: 4 }).cone(0.36, 0.52, 0, 0.05, 0.1, '#f0a92c', 4).box(0.24, 0.7, 0, 0.12, 0.08, 0.04, '#d2402f').box(-0.28, 0.42, 0, 0.16, 0.2, 0.06, '#fbf8f0'));
    for (let i = 0; i < 5; i++) { const a = t * 0.4 + i * 1.9; r.with(() => r.mesh(hen, o), -4.4 + i * 1.6 + sin(a) * 0.8, Math.abs(sin(t * 8 + i)) * 0.05, -3.5 + cos(a) * 0.4, 0, a, 0.3 * Math.max(0, sin(t * 2.6 + i * 2)), 0.9); }
  },
  forest(r, t, o) {
    const deer = M('deer', (b) => { b.box(0, 1, 0, 1.1, 0.5, 0.4, mat('#a8703e', 'fur')).box(0.62, 1.5, 0, 0.24, 0.7, 0.24, mat('#a8703e', 'fur')).box(0.82, 1.86, 0, 0.5, 0.26, 0.24, mat('#a8703e', 'fur')); for (const x of [-0.4, 0.4]) for (const z of [-0.13, 0.13]) b.box(x, 0.4, z, 0.11, 0.8, 0.11, '#7a4f2c'); for (const s of [-1, 1]) b.rod([0.64, 1.98, s * 0.08], [0.5, 2.5, s * 0.36], 0.04, '#d9c49a', 4).rod([0.56, 2.25, s * 0.22], [0.8, 2.5, s * 0.34], 0.03, '#d9c49a', 4); });
    const hop = Math.max(0, sin(t * 0.7));
    r.with(() => r.mesh(deer, o), wrap(t * 0.9 * (hop > 0.1 ? 1 : 0.6), 9), Math.abs(sin(t * 5)) * 0.18 * hop, -6.6, 0, 0, 0.05 * sin(t * 5), 0.85);
    flock(r, o, t, 5, { c: '#6a4a8a', y: 4.4, z: -7, s: 0.5, v: 1.8, L: 13, spread: 2 });
    for (let i = 0; i < 7; i++) { const x = -5 + i * 1.7; r.with(() => r.mesh(M('ray', (b) => b.quad([-0.35, 0, 0], [0.35, 0, 0], [1.6, 9, 0], [0.5, 9, 0], { c: '#fff3b8', em: 1, a: 0.1, ds: true, nf: true })), o), x, 0, -7.5, 0, 0, 0, 1 + 0.1 * sin(t * 0.8 + i)); }
    flock(r, o, t, 3, { c: '#7ac0ff', y: 1.1, z: -3, s: 0.24, v: 0.5, L: 6, wing: 17, spread: 0.8 });
  },
  city(r, t, o, night) {
    for (let i = 0; i < 9; i++) { const d = i % 2 ? 1 : -1; walker(r, o, t, wrap(t * (0.85 + (i % 3) * 0.2) * d + i * 3.7, 15), 0, -3.6 - (i % 3) * 0.28, d > 0 ? Math.PI / 2 : -Math.PI / 2, 0.82, CLOTHES[i % 7], ['#4a3020', '#e0b050', '#26242c'][i % 3], ['#e0a880', '#8a5a3c', '#f0c8a0'][i % 3]); }
    pass(r, 'plane', t, o, { v: 4, L: 36, y: 17, z: -32, s: 0.9 });
    const blimp = M('blimp', (b) => { b.at(0, 0, 0, (q) => q.lathe([[0, -2.4], [0.8, -1.6], [1.1, 0], [0.8, 1.6], [0, 2.3]], 9, ['#e8ebf0', '#d2402f', '#e8ebf0', '#e8ebf0']), { rz: -Math.PI / 2 }).box(0, -1.2, 0, 1, 0.4, 0.5, '#4a5366'); for (const a of [0, 1, 2, 3]) b.at(-2, 0, 0, (q) => q.box(0, 0.7, 0, 0.8, 0.9, 0.08, '#d2402f'), { rx: (a / 4) * TAU }); });
    r.with(() => r.mesh(blimp, o), wrap(t * 0.6 + 8, 28), 12 + 0.3 * sin(t * 0.6), -27, 0, 0, 0, 1.2);
    if (night) for (let i = 0; i < 3; i++) r.with(() => r.mesh(M('beam', (b) => b.lathe([[0.2, 0], [1.6, 26]], 6, { c: '#fff6d0', a: 0.07, em: 1, ds: true, nf: true })), o), -14 + i * 14, 0, -22, 0, 0, 0.5 * sin(t * 0.5 + i * 2));
    rise(r, t, 8, -2.4, 0.1, -4.9, 0.6, 1.8, [226, 228, 234], 0.2, 0.5, 0.5);
  },
  suburb(r, t, o) {
    pass(r, 'car', t, o, { v: 3.2, L: 26, z: -18.5, s: 0.8, off: 4 });
    for (const [x, z] of [[-4.2, -8.3], [8.2, -9.6], [2, -15]]) rise(r, t + x, 7, x, 4.5, z, 0.4, 2.2, [210, 212, 218], 0.24, 0.35, 0.6);
    const dog = M('dog', (b) => { b.box(0, 0.42, 0, 0.7, 0.32, 0.28, '#c98f4e').box(0.45, 0.68, 0, 0.34, 0.3, 0.28, '#c98f4e').box(0.66, 0.62, 0, 0.16, 0.14, 0.16, '#f0e0c4').rod([-0.35, 0.52, 0], [-0.55, 0.78, 0], 0.04, '#c98f4e', 4); for (const x of [-0.24, 0.24]) for (const z of [-0.09, 0.09]) b.box(x, 0.14, z, 0.09, 0.28, 0.09, '#a87038'); });
    const x = wrap(t * 1.6, 5.5);
    r.with(() => r.mesh(dog, o), x, Math.abs(sin(t * 10)) * 0.14, -4.1, 0, 0, 0.12 * sin(t * 10), 0.9);
    walker(r, o, t, wrap(-t * 0.8 + 3, 13), 0, -5.7, -Math.PI / 2, 0.85, '#8a5ac0', '#e0b050');
    walker(r, o, t, wrap(t * 0.7 - 5, 13), 0, -6, Math.PI / 2, 0.6, '#e0a82e', '#4a3020');
    flock(r, o, t, 4, { c: '#ffd84a', y: 1.2, z: -3, s: 0.25, v: 0.5, L: 6, wing: 17, spread: 0.8 });
    r.with(() => r.mesh(M('bal1', balloon('#e0483a', '#f6c83a')), o), wrap(t * 0.35 + 5, 26), 8, -24, 0, t * 0.2, 0, 1.1);
  },
  desert(r, t, o) {
    const camel = M('camel', (b) => { const m = mat('#c99a5c', 'fur'); b.box(0, 1.2, 0, 1.4, 0.6, 0.5, m).ball(0, 1.6, 0, 0.42, m, { n: 6, k: 4 }).rod([0.6, 1.3, 0], [1.15, 2.1, 0], 0.16, m, 5).box(1.34, 2.16, 0, 0.5, 0.26, 0.26, m).box(0, 1.75, 0, 0.7, 0.16, 0.62, '#b8322a'); for (const x of [-0.5, 0.5]) for (const z of [-0.16, 0.16]) b.box(x, 0.5, z, 0.13, 1, 0.13, '#a87a42'); });
    for (let i = 0; i < 4; i++) { const x = wrap(t * 0.5 - i * 2.4, 18); r.with(() => r.mesh(camel, o), x, 0.05 * Math.abs(sin(t * 4 + i)), -12.5, 0, 0, 0.04 * sin(t * 4 + i), 1); if (i % 2 === 0) walker(r, o, t, x + 1.2, 0, -11.9, Math.PI / 2, 0.8, '#e8e4da', '#e8e4da'); }
    const weed = M('tumble', (b) => { for (let i = 0; i < 5; i++) b.at(0, 0, 0, (q) => q.ring(0.36, 0.035, '#a8844a', { n: 7, k: 3 }), { rx: i * 1.3, ry: i * 2.1 }); });
    for (let i = 0; i < 2; i++) r.with(() => r.mesh(weed, o), wrap(t * 2.2 + i * 9, 11), 0.36 + Math.abs(sin(t * 3 + i)) * 0.5, -3.8 - i * 2, 0, 0, -t * 5);
    for (let i = 0; i < 26; i++) { const a = t * 6 + i * 1.3; const k = (i / 26 + t * 0.3) % 1; r.dot([wrap(t * 0.6 + 6, 20) + sin(a) * (0.3 + k * 1.2), k * 5, -15 + cos(a) * (0.3 + k)], 0.3, [232, 204, 150], 0.6); }
    flock(r, o, t, 3, { c: '#2a2420', y: 8, z: -15, s: 1, v: 1, L: 10, wing: 2, spread: 1.5 });
  },
  beach(r, t, o) {
    flock(r, o, t, 7, { c: '#fbfbf8', y: 4.6, z: -8, s: 0.6, v: 2, L: 15, wing: 7, spread: 2.6 });
    put(r, 'ship', t, o, wrap(t * 0.5 + 5, 24), -0.3 + 0.12 * sin(t), -19, 0.3, 1.6, 0.04 * sin(t * 1.1));
    const crab = M('crab', (b) => { b.ball(0, 0.16, 0, 0.2, '#e0553a', { n: 7, k: 4, sy: 0.6, sx: 1.3 }); for (const s of [-1, 1]) { b.ball(s * 0.34, 0.26, 0.12, 0.09, '#e0553a', { n: 5, k: 3 }).rod([s * 0.08, 0.26, 0.12], [s * 0.09, 0.38, 0.14], 0.02, '#e0553a', 3).ball(s * 0.09, 0.4, 0.14, 0.035, '#1a1a20', { n: 4, k: 3 }); for (let i = 0; i < 3; i++) b.rod([s * 0.2, 0.12, -0.1 + i * 0.1], [s * 0.4, 0.01, -0.14 + i * 0.12], 0.025, '#c8442c', 3); } });
    for (let i = 0; i < 3; i++) r.with(() => r.mesh(crab, o), 2.9 * sin(t * 0.5 + i * 2.2), Math.abs(sin(t * 12 + i)) * 0.04, -2.3 - i * 0.4, 0, 0.2 * sin(t * 9 + i), 0, 1.1);
    // Små bølger som slår inn på stranda
    for (let k = 0; k < 3; k++) { const q = (t * 0.28 + k / 3) % 1; r.with(() => r.mesh(M('surf', (b) => { for (let i = 0; i < 22; i++) b.box(-21 + i * 2, 0, sin(i * 1.9) * 0.22, 2.1, 0.07, 0.3, '#f6fcff', { top: 0.7 }); }), { ...o, a: 1 - q * 0.8 }), sin(k * 3) * 0.6, 0.03 - q * 0.02, -6.8 + q * 2.7); }
    const bb = Math.abs(sin(t * 2.4));
    r.with(() => r.mesh(M('bball', (b) => b.ball(0, 0, 0, 0.3, ['#d2402f', '#fbf6e8', '#2f6fd0', '#f6c83a', '#fbf6e8', '#d2402f'], { n: 9, k: 6 })), o), 3.4, 0.3 + bb * 0.9, -2.6, t * 2, t, 0);
  },
  underwater(r, t, o) {
    pass(r, 'whale', t, o, { v: 0.9, L: 20, y: 4.2, z: -15, s: 1.5, bob: 0.4 });
    pass(r, 'shark', t, o, { v: -1.7, L: 17, y: 3, z: -11, s: 0.75, bob: 0.3, off: 7 });
    const jelly = M('jelly', (b) => { b.lathe([[0.5, 0], [0.46, 0.24], [0.26, 0.46], [0, 0.52]], 8, { c: '#f0a0e0', em: 0.7, a: 0.75 }); for (let i = 0; i < 6; i++) b.rod([sin(i) * 0.3, 0, cos(i) * 0.3], [sin(i) * 0.24, -0.9, cos(i) * 0.24], 0.025, { c: '#f8c8f0', em: 0.7 }, 3); });
    for (let i = 0; i < 5; i++) r.with(() => r.mesh(jelly, o), -6 + i * 3 + sin(t * 0.3 + i) * 0.5, 2.4 + (i % 3) + 0.5 * sin(t * 1.1 + i), -5.5 - (i % 2) * 3, 0, 0, 0, 1 + 0.1 * sin(t * 4 + i), 1 - 0.18 * sin(t * 4 + i), 1);
    for (let i = 0; i < 22; i++) { const c = Math.floor(i / 11); r.with(() => r.mesh(M('sardine', (b) => b.ball(0, 0, 0, 0.2, '#cfe4f4', { n: 5, k: 3, sx: 2, sz: 0.5 }).box(-0.42, 0, 0, 0.14, 0.26, 0.04, '#9fc0d8')), o), wrap(t * (1.6 + c * 0.5) + (i % 11) * 0.5, 13), 3 + c * 1.5 + sin(i * 2.3) * 0.5 + 0.15 * sin(t * 3 + i), -7 - sin(i * 1.7) * 0.7, 0, 0, 0.15 * sin(t * 6 + i)); }
    for (let i = 0; i < 5; i++) r.with(() => r.mesh(M('ray', (b) => b.quad([-0.35, 0, 0], [0.35, 0, 0], [1.6, 9, 0], [0.5, 9, 0], { c: '#fff3b8', em: 1, a: 0.1, ds: true, nf: true })), o), -6 + i * 2.7, 0, -8, 0, 0, 0.1 * sin(t * 0.5 + i), 1.3);
    put(r, 'submarine', t, o, wrap(-t * 0.6 + 4, 22), 5.2, -19, Math.PI, 1);
  },
  arctic(r, t, o) {
    const pen = M('penguin', (b) => { b.lathe([[0.2, 0], [0.32, 0.3], [0.24, 0.7], [0.18, 0.9], [0, 1.02]], 8, '#2b3040').ball(0, 0.4, 0.14, 0.24, '#f8f6f0', { n: 7, k: 5, sy: 1.3, sz: 0.8 }).at(0, 0.84, 0.16, (q) => q.cone(0, 0, 0, 0.05, 0.16, '#f0a02c', 4), { rx: Math.PI / 2 }); for (const s of [-1, 1]) b.box(s * 0.12, 0.03, 0.1, 0.16, 0.06, 0.24, '#f0a02c').box(s * 0.33, 0.46, 0, 0.06, 0.44, 0.2, '#2b3040'); });
    for (let i = 0; i < 8; i++) r.with(() => r.mesh(pen, o), wrap(t * 0.55 - i * 0.9, 10), Math.abs(sin(t * 6 + i)) * 0.05, -4.4 - (i % 3) * 0.5, 0, Math.PI / 2, 0.16 * sin(t * 6 + i), 0.85);
    pass(r, 'whale', t, o, { v: 0.5, L: 20, y: -0.9, z: -21, s: 1.1, bob: 0.5 });
    for (let k = 0; k < 3; k++) r.with(() => r.mesh(M(`aur${k}`, (b) => { const c = ['#5af0a8', '#5ac8f0', '#b07af0'][k]; for (let i = 0; i < 14; i++) b.quad([-28 + i * 4, sin(i) * 0.6, 0], [-24 + i * 4, sin(i + 1) * 0.6, 0], [-24 + i * 4, 5 + sin(i + 1), 0], [-28 + i * 4, 5 + sin(i), 0], { c, em: 1, a: 0.16, ds: true, nf: true }); }), o), 3 * sin(t * 0.3 + k * 2), 13 + k * 2.2 + 0.6 * sin(t * 0.5 + k), -38 - k);
    const sled = wrap(t * 1.5 + 9, 20);
    r.with(() => r.mesh(M('sled', (b) => b.box(0, 0.3, 0, 1.5, 0.3, 0.6, mat('#b8483a', 'planks')).box(0, 0.08, 0.26, 1.8, 0.07, 0.07, '#4a3020').box(0, 0.08, -0.26, 1.8, 0.07, 0.07, '#4a3020').box(-0.3, 0.6, 0, 0.6, 0.4, 0.5, '#8a5630')), o), sled, 0, -9.5);
    walker(r, o, t, sled - 1.2, 0, -9.5, Math.PI / 2, 0.8, '#3f74cc', '#e8e4da');
  },
  mountains(r, t, o) {
    flock(r, o, t, 3, { c: '#4a3424', y: 7, z: -11, s: 1.1, v: 1.5, L: 15, wing: 4, spread: 2 });
    const goat = M('goat', (b) => { b.box(0, 0.62, 0, 0.8, 0.44, 0.36, mat('#f2eee6', 'fur')).box(0.5, 0.95, 0, 0.34, 0.3, 0.26, mat('#f2eee6', 'fur')); for (const s of [-1, 1]) b.rod([0.42, 1.1, s * 0.08], [0.2, 1.42, s * 0.14], 0.04, '#8a7a5c', 4); for (const x of [-0.28, 0.28]) for (const z of [-0.1, 0.1]) b.box(x, 0.2, z, 0.09, 0.42, 0.09, '#5c5248'); });
    for (let i = 0; i < 5; i++) r.with(() => r.mesh(goat, o), -7 + i * 3.3 + sin(t * 0.4 + i * 2) * 0.7, Math.abs(sin(t * 3 + i)) * 0.12, -6.2 - (i % 2) * 1.6, 0, i * 1.9, 0, 0.95);
    // Foss og taubane
    for (let i = 0; i < 46; i++) { const k = (t * 0.7 + i / 46) % 1; r.dot([-9 + (hash01(i) - 0.5) * 1.1, 7 - k * k * 7, -16 + k * 1.6], 0.42, [214, 238, 252], 0.85); }
    rise(r, t, 14, -9, 0.1, -14, 3, 1.2, [235, 245, 252], 0.4, 0.8, 0.6);
    const x = 11 * sin(t * 0.18);
    r.with(() => r.mesh(M('wire', (b) => b.rod([-16, 5.2, 0], [16, 11, 0], 0.035, '#3a3c48', 3)), o), 0, 0, -18);
    r.with(() => r.mesh(M('cabin', (b) => b.box(0, 0, 0, 1.3, 1, 0.9, '#d2402f').box(0, 0.1, 0.46, 1, 0.45, 0.02, { c: '#bfe6f8', em: 0.4 }).rod([0, 0.5, 0], [0, 1.5, 0], 0.05, '#3a3c48', 4)), o), x, 8.1 + (x / 16) * 2.9 - 1.4, -18, 0, 0, 0.05 * sin(t * 1.4));
    r.with(() => r.mesh(M('bal2', balloon('#3f74cc', '#f4f1e8')), o), wrap(t * 0.28 + 11, 26), 12, -27, 0, t * 0.15, 0, 1.2);
  },
  volcano(r, t, o) {
    for (const [x, z, k] of [[-7, -17, 3], [11, -22, 3.4]]) getThing('volcano').def.dots(r, t, (px, py, pz, s, c, a) => r.dot([x + px * k, py * k, z + pz * k], s * k, c, a));
    for (const [x, z, w] of [[-4, -4.5, 1.4], [5, -5.6, 1.8], [0.6, -7.5, 2]]) for (let i = 0; i < 5; i++) { const q = (t * 0.7 + i / 5 + x) % 1; const a = i * 2.4; r.dot([x + sin(a) * w * 0.6, 0.05 + sin(q * Math.PI) * 0.7, z + cos(a) * w * 0.5], 0.2, [255, 190, 70], 1); }
    flock(r, o, t, 6, { c: '#2a1a1e', y: 6.5, z: -12, s: 0.8, v: 2.4, L: 18, wing: 9, spread: 3 });
    const rock = M('lrock', (b) => b.ball(0, 0, 0, 0.4, { c: '#ffffff', tex: tex('lava'), em: 0.9 }, { n: 6, k: 4 }));
    for (let i = 0; i < 3; i++) { const q = t * 0.42 + i / 3; const k = q - Math.floor(q); const a = hash01(i * 7 + Math.floor(q)) * 2 - 1; r.with(() => r.mesh(rock, o), -7 + a * 11 * k, 6 + k * 9 - k * k * 15.5, -17 + 7 * k, t * 4, t * 3); }
    rise(r, t, 12, 4, 0, -9, 4, 3.4, [110, 92, 96], 0.6, 0.3, 0.45);
  },
  space(r, t, o) {
    const rock = M('arock', (b) => b.ball(0, 0, 0, 0.6, mat('#8a7a70', 'crater'), { n: 6, k: 4 }));
    for (let i = 0; i < 12; i++) r.with(() => r.mesh(rock, o), wrap(t * (0.5 + hash01(i) * 0.5) + i * 4, 22), -2 + hash01(i * 3) * 9, -9 - hash01(i * 5) * 12, t * 0.5 + i, t * 0.4, 0, 0.5 + hash01(i * 7) * 0.8);
    pass(r, 'ufo', t, { ...o, boom: 0.00001 }, { v: 2.3, L: 24, y: 4.4, z: -15, s: 0.7, bob: 0.4 });
    pass(r, 'satellite', t, o, { v: -0.8, L: 22, y: 6.4, z: -17, s: 0.8, off: 9 });
    const rk = wrap(t * 2.6 + 12, 28);
    r.with(() => drawThing(r, getThing('rocket'), t, { ...o, active: true }), rk, 1 + rk * 0.14, -20, 0, 0, -1.45, 0.9);
    shooting(r, t, 5);
  },
  moon(r, t, o) {
    const x = wrap(t * 0.7, 12);
    r.with(() => r.mesh(M('buggy', (b) => { b.box(0, 0.6, 0, 1.7, 0.16, 1, '#dfe3ea').box(-0.3, 0.9, 0, 0.5, 0.5, 0.8, '#d8b34a').rod([0.6, 0.7, 0], [0.6, 1.8, 0], 0.04, '#8a90a0', 4).at(0.6, 1.8, 0, (q) => q.lathe([[0.04, 0], [0.34, 0.2]], 8, { c: '#e8ecf2', ds: true }), { rz: -0.6 }); for (const a of [-0.6, 0.6]) for (const z of [-0.6, 0.6]) b.at(a, 0.34, z, (q) => q.cyl(0, -0.1, 0, 0.34, 0.2, '#5a6070', { n: 8 }), { rx: Math.PI / 2 }); }), o), x, 0.06 * Math.abs(sin(t * 5)), -8);
    rise(r, t, 8, x - 1, 0.1, -8, 0.8, 0.8, [196, 196, 204], 0.3, 1, 0.5);
    for (let i = 0; i < 2; i++) { const h = Math.abs(sin(t * 1.1 + i * 2)); walker(r, o, t * 0.3, -5 + i * 11 + sin(t * 0.3) * 1.5, h * 0.9, -6.6 - i, 1 + i, 0.95, '#eef1f6', '#dfe8f4', '#dfe8f4'); }
    pass(r, 'ufo', t, { ...o, boom: 0.00001 }, { v: 1.6, L: 26, y: 8, z: -24, s: 0.8, bob: 0.4 });
    pass(r, 'satellite', t, o, { v: -0.9, L: 24, y: 10.5, z: -24, s: 0.8 });
    shooting(r, t, 4);
  },
  mars(r, t, o) {
    for (let k = 0; k < 2; k++) for (let i = 0; i < 24; i++) { const a = t * 6 + i * 1.3; const q = (i / 24 + t * 0.3) % 1; r.dot([wrap(t * (0.5 + k * 0.3) + k * 13, 20) + sin(a) * (0.3 + q * 1.3), q * 6, -14 - k * 5 + cos(a) * (0.3 + q)], 0.34, [222, 138, 92], 0.6); }
    for (let i = 0; i < 2; i++) walker(r, o, t * 0.6, wrap(t * 0.5 + i * 2, 11), 0, -6.4 - i * 0.6, Math.PI / 2, 0.95, '#f2efe8', '#dfe8f4', '#dfe8f4');
    const d = M('drone', (b) => { b.box(0, 0, 0, 0.5, 0.2, 0.4, '#3a3c48').ball(0, -0.1, 0.16, 0.08, { c: '#ff5a4a', em: 1 }, { n: 5, k: 3 }); for (const a of [-1, 1]) for (const z of [-1, 1]) b.rod([0, 0.06, 0], [a * 0.5, 0.14, z * 0.4], 0.03, '#8a90a0', 3).cyl(a * 0.5, 0.15, z * 0.4, 0.26, 0.02, { c: '#dfe6ee', a: 0.5 }, { n: 8 }); });
    r.with(() => r.mesh(d, o), 4 * sin(t * 0.5), 3.4 + 0.3 * sin(t * 2), -5, 0, t, 0, 1.1);
    const s = (t * 0.12) % 1;
    r.with(() => drawThing(r, getThing('rocket'), t, { ...o, active: true }), 14, 16 * (1 - s) * (1 - s), -26, 0, 0, 0, 1.6);
    if (s > 0.6) rise(r, t, 16, 14, 0.2, -25, 5, 2.4, [226, 160, 118], 0.9, 0.8, 0.6);
    shooting(r, t, 6);
  },
  castle(r, t, o) {
    for (let i = 0; i < 6; i++) { const d = i % 2 ? 1 : -1; walker(r, o, t, (i < 3 ? -9 : 9.5) + 3.6 * sin(t * 0.22 * d + i * 2), 3, -12, cos(t * 0.22 * d + i * 2) * d > 0 ? Math.PI / 2 : -Math.PI / 2, 0.75, i < 3 ? '#b8322a' : '#2f5fb8', 'helmet'); }
    const x = wrap(t * 1.8, 17);
    put(r, 'horse', t, o, x, Math.abs(sin(t * 6)) * 0.16, -8.6, 0, 0.75, 0.06 * sin(t * 6));
    walker(r, o, 0, x - 0.05, 0.75 + Math.abs(sin(t * 6)) * 0.16, -8.6, Math.PI / 2, 0.7, '#e0a82e', 'helmet');
    for (let i = 0; i < 3; i++) walker(r, o, t, wrap(-t * 0.8 + i * 1.1, 12), 0, -6.9, -Math.PI / 2, 0.8, '#2f5fb8', 'helmet');
    rise(r, t, 10, -6, 2, -6, 0.5, 2.6, [200, 198, 196], 0.3, 0.35, 0.6);
    flock(r, o, t, 5, { c: '#26242c', y: 9.5, z: -14, s: 0.7, v: 1.6, L: 13, spread: 2 });
    const flag = M('flag', (b) => b.box(0.5, 0, 0, 1, 0.6, 0.03, '#f0c030').box(0.5, 0, 0.02, 0.3, 0.3, 0.02, '#b8322a'));
    for (const fx of [-3.1, 4.1]) r.with(() => r.mesh(flag, o), fx, 9.6, -13.8, 0, 0.35 * sin(t * 5 + fx), 0.06 * sin(t * 7), 1);
  },
  rome(r, t, o) {
    for (let i = 0; i < 8; i++) { const d = i % 2 ? 1 : -1; walker(r, o, t, wrap(t * 0.7 * d + i * 3.1, 13), 0, -5.9 - (i % 4) * 0.8, d > 0 ? Math.PI / 2 : -Math.PI / 2, 0.85, ['#e8e2d2', '#b8322a', '#d9c49a', '#6a5ac0'][i % 4], 'toga'); }
    for (const x of [-5.6, 5.9]) { r.with(() => r.mesh(M('brazier', (b) => b.cyl(0, 0, 0, 0.12, 1.1, mat('#c9942a', 'metal'), { n: 6 }).lathe([[0.15, 1.1], [0.46, 1.36], [0.4, 1.36], [0, 1.24]], 8, mat('#c9942a', 'metal'))), o), x, 0, -3.9); rise(r, t, 16, x, 1.3, -3.9, 0.4, 1, [255, 170, 60], 0.2, 1.6, 1); }
    const x = wrap(t * 2, 18);
    put(r, 'horse', t, o, x, Math.abs(sin(t * 7)) * 0.14, -10.6, 0, 0.75);
    r.with(() => r.mesh(M('chariot', (b) => { b.lathe([[0.5, 0.45], [0.55, 1.1]], 8, { c: '#b8322a', ds: true }).cyl(0, 0.4, 0, 0.5, 0.08, '#c9942a', { n: 8 }).rod([0.4, 0.5, 0], [1.5, 0.6, 0], 0.05, '#8a5630', 4); for (const z of [-0.6, 0.6]) b.at(0, 0.4, z, (q) => q.cyl(0, -0.05, 0, 0.42, 0.1, '#c9942a', { n: 8 }), { rx: Math.PI / 2 }); }), o), x - 1.9, 0, -10.6);
    walker(r, o, 0, x - 1.9, 0.45, -10.6, Math.PI / 2, 0.75, '#b8322a', 'helmet');
    flock(r, o, t, 6, { c: '#fbfbf8', y: 6, z: -10, s: 0.55, v: 1.8, L: 14, spread: 2.4 });
    pass(r, 'bird', t, o, { v: 1.4, L: 18, y: 7.4, z: -16, s: 0.8 });
  },
  graveyard(r, t, o) {
    for (let i = 0; i < 3; i++) put(r, 'ghost', t, { ...o, a: 0.55 }, 8 * sin(t * 0.25 + i * 2.1), 0.8 + 0.4 * sin(t + i), -8.5 - i * 1.7, 0.6 * cos(t * 0.25 + i), 0.62);
    flock(r, o, t, 9, { c: '#14121e', y: 5.2, z: -8, s: 0.5, v: 2.8, L: 15, wing: 15, spread: 3 });
    for (let i = 0; i < 3; i++) { const q = Math.max(0, sin(t * 0.6 + i * 2)); if (q > 0.02) put(r, 'zombiehand', t, o, -5 + i * 5, -1.2 + q * 1.2, -3.8 - (i % 2) * 0.6, i, 0.5, 0.15 * sin(t * 7)); }
    for (let i = 0; i < 34; i++) { const x = wrap(t * 0.3 + i * 1.3, 18); r.dot([x, 0.25 + 0.25 * sin(i * 2.7), -3 - hash01(i) * 8], 1.5, [150, 160, 200], 0.1); }
    r.with(() => r.mesh(M('raven', (b) => b.ball(0, 0.2, 0, 0.16, '#16141e', { n: 6, k: 4, sx: 1.6 }).ball(0.22, 0.36, 0, 0.1, '#16141e', { n: 5, k: 3 }).cone(0.3, 0.34, 0, 0.04, 0.12, '#8a7a3a', 4)), o), 2.4, 1.38, -4.4, 0, 0.5 * sin(t * 0.9), 0.1 * sin(t * 4));
    for (const [x, z] of [[-3.2, -3.4], [3.6, -3.2]]) { r.with(() => r.mesh(M('lant', (b) => b.box(0, 0.2, 0, 0.26, 0.36, 0.26, { c: '#ffd070', em: 1 }).box(0, 0.42, 0, 0.32, 0.08, 0.32, '#26242c').box(0, 0.02, 0, 0.32, 0.06, 0.32, '#26242c')), o), x, 0, z); r.points.push({ p: [x, 0.5, z + 0.3], r: 4.5, c: [1, 0.7, 0.3], i: 0.8 + 0.2 * sin(t * 9 + x) }); }
  },
  lab(r, t, o) {
    for (const x of [-4.6, 4.8]) for (let i = 0; i < 4; i++) rise(r, t * 1.2 + i, 5, x - 1.2 + i * 0.75, 1.6, -4.5, 0.16, 0.9, [[98, 224, 122], [90, 208, 255], [242, 122, 168], [255, 208, 74]][i], 0.09, 0.8, 0.9);
    const x = 4.4 * sin(t * 0.35);
    r.with(() => r.mesh(M('labbot', (b) => b.lathe([[0.34, 0.1], [0.4, 0.5], [0.3, 0.8], [0, 0.86]], 9, ['#e8ecf2', '#e8ecf2', '#5ad0ff']).ball(0, 0.62, 0.3, 0.11, { c: '#5ff2ff', em: 1 }, { n: 6, k: 4 }).cyl(0, 0, 0, 0.3, 0.1, '#2a2c36', { n: 9 })), o), x, 0.02 * Math.abs(sin(t * 9)), -3.1, 0, cos(t * 0.35) > 0 ? 1.3 : -1.3);
    put(r, 'atom', t, o, 0, 2.7, -6, 0, 0.36);
    put(r, 'dna', t, o, -2.9, 1.1, -6, 0, 0.5);
    const a = M('arm', (b) => b.rod([0, 0, 0], [0, -1.1, 0], 0.09, '#f0a02c', 6).ball(0, -1.1, 0, 0.14, '#3a3c48', { n: 6, k: 4 }));
    for (const k of [0, 1]) r.with(() => { r.mesh(a, o); r.with(() => r.mesh(a, o), 0, -1.1, 0, 0, 0, 0.9 * sin(t * 1.3 + k)); }, -2 + k * 4.2, 4.9, -4.2, 0, 0, 0.6 * sin(t * 0.9 + k * 2));
    const spark = Math.floor(t * 5);
    if (hash01(spark) > 0.6) for (let i = 0; i < 12; i++) r.dot([6.9 - hash01(spark + i) * 0.4, 1.4 + i * 0.16, -5.8], 0.08, [150, 220, 255], 1);
    walker(r, o, t, wrap(t * 0.6, 8), 0, -5.9, Math.PI / 2, 0.9, '#f4f6f8', '#4a3020');
  },
  room(r, t, o) {
    const cat = M('rcat', (b) => { b.ball(0, 0.3, 0, 0.3, '#5d6472', { n: 7, k: 5, sy: 1.1 }).ball(0.02, 0.72, 0.08, 0.2, '#5d6472', { n: 7, k: 5 }); for (const s of [-1, 1]) b.cone(s * 0.12, 0.86, 0.06, 0.07, 0.14, '#5d6472', 4).ball(s * 0.08, 0.74, 0.26, 0.035, { c: '#f0d040', em: 0.8 }, { n: 4, k: 3 }); });
    r.with(() => r.mesh(cat, o), 4.6, 0.96, -5.5, 0, 0.4 * sin(t * 0.7), 0.03 * sin(t * 2));
    r.with(() => r.mesh(M('ctail', (b) => b.rod([0, 0, 0], [0.5, 0.1, 0], 0.05, '#5d6472', 5)), o), 4.8, 1.04, -5.55, 0, 0.6 * sin(t * 2.4), 0.3);
    r.with(() => r.mesh(M('pclock', (b) => b.box(0, 0, 0, 0.8, 1.2, 0.2, mat('#6b3f24', 'planks')).at(0, 0.2, 0.1, (q) => q.cyl(0, 0, 0, 0.3, 0.03, '#fbf6e8', { n: 12 }), { rx: Math.PI / 2 })), o), 2.9, 3.2, -6.8);
    r.with(() => r.mesh(M('pend', (b) => b.rod([0, 0, 0], [0, -0.8, 0], 0.025, '#d9a428', 4).ball(0, -0.85, 0, 0.12, '#d9a428', { n: 7, k: 4, sz: 0.4 })), o), 2.9, 2.7, -6.66, 0, 0, 0.45 * sin(t * 3.1));
    r.with(() => r.mesh(M('fplace', (b) => b.box(0, 0.9, 0, 2, 1.8, 0.5, mat('#a8503c', 'brick'), { rep: 1.2 }).box(0, 0.6, 0.24, 1.1, 1, 0.1, '#1c1418').box(0, 1.86, 0.05, 2.3, 0.14, 0.7, mat('#6b3f24', 'planks'))), o), -2.4 + 5 - 2.6, 0, -6.6);
    rise(r, t, 20, 0, 0.2, -6.25, 0.7, 0.9, [255, 160, 50], 0.2, 1.7, 1);
    r.points.push({ p: [0, 0.9, -5.6], r: 6, c: [1, 0.55, 0.2], i: 0.9 + 0.2 * sin(t * 11) });
    for (let i = 0; i < 3; i++) r.with(() => r.mesh(M('wcloud', (b) => b.ball(0, 0, 0, 0.24, { c: '#ffffff', em: 1 }, { n: 6, k: 4, sx: 1.6, sz: 0.1 })), o), wrap(t * 0.12 + i * 0.7, 0.95), 2.9 + (i % 2) * 0.3, -6.83);
    for (let i = 0; i < 14; i++) r.dot([(hash01(i) - 0.5) * 9, 1 + ((hash01(i * 3) * 4 + t * 0.06) % 4), -2 - hash01(i * 5) * 4], 0.03, [255, 240, 200], 0.6);
    put(r, 'ball', t * 0.6, o, -3.8, 0, -3.6, 0, 0.36);
  },
  studio(r, t, o) {
    flock(r, o, t, 5, { c: '#ffe14a', y: 5, z: -9, s: 0.6, v: 1.6, L: 14, wing: 7, spread: 2 });
    for (let i = 0; i < 16; i++) { const k = (t * 0.1 + hash01(i)) % 1; r.dot([(hash01(i * 3) - 0.5) * 16 + sin(t + i) * 0.4, 8 - k * 8, -3 - hash01(i * 7) * 7], 0.14, [[255, 106, 138], [255, 225, 74], [91, 224, 192], [122, 138, 255]][i % 4], 1); }
    for (let i = 0; i < 3; i++) r.with(() => r.mesh(M(`spot${i}`, (b) => b.lathe([[0.12, 0], [2, -9]], 8, { c: ['#ff8ad0', '#ffe14a', '#5ad0ff'][i], a: 0.1, em: 1, ds: true, nf: true })), o), -6 + i * 6, 9, -7, 0.4, 0, 0.45 * sin(t * 0.8 + i * 2));
  },
  harbor(r, t, o) {
    for (let i = 0; i < 4; i++) { const d = i % 2 ? 1 : -1; walker(r, o, t, wrap(t * 0.8 * d + i * 3.3, 9), 0, -3 - (i % 2) * 0.4, d > 0 ? Math.PI / 2 : -Math.PI / 2, 0.8, CLOTHES[i], 'worker'); }
    r.with(() => { r.mesh(M('crane', (b) => { b.box(0, 2.6, 0, 0.5, 5.2, 0.5, mat('#e0a02c', 'metal')).box(1.4, 5.2, 0, 4.6, 0.3, 0.3, mat('#e0a02c', 'metal')).box(-0.9, 4.9, 0, 0.7, 0.7, 0.7, '#5a6070'); }), o); r.with(() => r.mesh(M('load', (b) => b.rod([0, 0, 0], [0, -2, 0], 0.03, '#26252d', 3).box(0, -2.4, 0, 0.9, 0.8, 0.9, mat('#b98a52', 'planks'))), o), 3.2, 5.1, 0, 0, 0, 0.12 * sin(t * 1.4)); }, -8.4, 0, -5.4, 0, 0.5 * sin(t * 0.3));
    flock(r, o, t, 6, { c: '#fbfbf8', y: 4.4, z: -8, s: 0.6, v: 1.9, L: 14, wing: 7, spread: 2.6 });
    const by = M('buoy', (b) => b.lathe([[0.4, -0.2], [0.5, 0.1], [0.14, 1]], 8, ['#d2402f', '#fbf6e8']).ball(0, 1.1, 0, 0.13, { c: '#ffe14a', em: 1 }, { n: 5, k: 3 }));
    r.with(() => r.mesh(by, o), 3, -0.2 + 0.1 * sin(t * 1.6), -8.4, 0, 0, 0.2 * sin(t * 1.3));
    pass(r, 'liner', t, o, { v: 0.5, L: 28, y: -0.4, z: -29, s: 2 });
    pass(r, 'shark', t, o, { v: 1.1, L: 14, y: -1.35, z: -9.5, s: 0.7 });
  },
  prehistoric(r, t, o) {
    const x = wrap(t * 0.8, 18);
    put(r, 'dinosaur', t, o, x, Math.abs(sin(t * 3)) * 0.1, -11, 0, 0.95, 0.04 * sin(t * 3));
    for (let i = 0; i < 4; i++) put(r, 'dinosaur', t, o, wrap(t * 2.2 - i * 1.3, 12), Math.abs(sin(t * 8 + i)) * 0.14, -5.4 - (i % 2) * 0.7, 0, 0.26, 0.08 * sin(t * 8 + i));
    flock(r, o, t, 5, { c: '#8a5a3c', y: 7.4, z: -13, s: 1.9, v: 2, L: 22, wing: 4, spread: 3 });
    getThing('volcano').def.dots(r, t, (px, py, pz, s, c, a) => r.dot([-9 + px * 2.9, py * 2.9, -20 + pz * 2.9], s * 2.9, c, a));
    const egg = M('egg', (b) => b.lathe([[0, 0], [0.22, 0.1], [0.26, 0.34], [0, 0.7]], 8, mat('#f0e6c8', 'stone')));
    for (let i = 0; i < 3; i++) r.with(() => r.mesh(egg, o), 3.4 + i * 0.5, 0, -3.2 - (i % 2) * 0.3, 0, 0, 0.16 * sin(t * 9 + i) * Math.max(0, sin(t * 1.3 + i)));
    flock(r, o, t, 3, { c: '#5ad0ff', y: 1.5, z: -3.4, s: 0.5, v: 0.9, L: 7, wing: 22, spread: 1 });
  },
  future(r, t, o) {
    for (let i = 0; i < 6; i++) { const d = i % 2 ? 1 : -1; walker(r, o, t, wrap(t * 0.9 * d + i * 2.9, 12), 0, -4.4 - (i % 3) * 0.3, d > 0 ? Math.PI / 2 : -Math.PI / 2, 0.85, ['#5a6a9a', '#c8d0e4', '#8a3a90'][i % 3], ['#5ff2ff', '#ff5ad0', '#ffd84a'][i % 3], ['#e0a880', '#aeb9c6'][i % 2]); }
    put(r, 'earth', t, { ...o, flash: [[95, 242, 255], 0.6] }, 8, 4.6, -9, 0, 0.9);
    r.with(() => r.mesh(M('ring1', (b) => b.ring(1.7, 0.05, { c: '#ff5ad0', em: 1 }, { n: 20, k: 3 })), o), 8, 5.6, -9, 0.5, t);
    const d = M('fdrone', (b) => b.lathe([[0, -0.16], [0.4, 0], [0.2, 0.16], [0, 0.18]], 8, '#c9d0e4').ball(0, -0.1, 0.2, 0.08, { c: '#ff5a4a', em: 1 }, { n: 5, k: 3 }));
    for (let i = 0; i < 5; i++) r.with(() => r.mesh(d, o), 5 * sin(t * 0.6 + i * 1.3), 3 + 0.5 * sin(t * 1.4 + i), -5 - i * 0.6, 0, t * 2);
    for (let i = 0; i < 3; i++) r.with(() => r.mesh(M(`fb${i}`, (b) => b.lathe([[0.2, 0], [1.5, 26]], 6, { c: ['#5ff2ff', '#ff5ad0', '#b0a0ff'][i], a: 0.08, em: 1, ds: true, nf: true })), o), -13 + i * 13, 0, -20, 0, 0, 0.45 * sin(t * 0.6 + i * 2));
    const w = wrap(t * 5, 30);
    r.with(() => r.mesh(M('mono', (b) => { for (let i = 0; i < 4; i++) b.box(-i * 2.5, 0, 0, 2.3, 0.8, 0.9, '#dfe4f0', { top: 0.85 }).box(-i * 2.5, 0.08, 0, 2.1, 0.3, 0.94, { c: '#5ff2ff', em: 0.9 }); }), o), w, 5.4, -14);
  },
};

function shooting(r, t, period) {
  const s = Math.floor(t / period);
  const k = (t - s * period) / 0.9;
  if (k > 1) return;
  const x = -16 + hash01(s * 3) * 24;
  const y = 10 + hash01(s * 5) * 7;
  for (let i = 0; i < 16; i++) r.dot([x + (k * 14 - i * 0.4), y - (k * 14 - i * 0.4) * 0.35, -36], 0.36 - i * 0.018, [255, 255, 255], 1 - i / 16);
}
