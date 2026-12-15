// Verdenene i 3D-stilen: bakke, himmel, lys, tåke, ting i bakgrunnen og liv (skyer, biler, bølger,
// fugler, vær). Figurene og tingene står rundt (0, 0, 0), og kameraet ser mest mot −z.
import { model, rgb, mix } from './r3d.js';
import { mat, tex } from './textures.js';
import { MODELS } from './things.js';
import { horizon, LIFE } from './life3d.js';
import { buildIsland, liveIsland, buildStrait, liveStrait, buildVillage, liveVillage } from './island.js';
import { buildLighthouse, liveLighthouse, lightning, drawBolt } from './lighthouse.js';
import { mulberry32, hashString, hash01, clamp } from '../rng.js';

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;
const C = (a) => a.map(([p, c]) => [p, rgb(c)]);

// ------------------------------------------------------------------ himmel og lys

const SKIES = {
  day: { sky: C([[0, '#dff1fb'], [0.3, '#8fcdf2'], [1, '#3f8fe0']]), fog: '#cfe8f7', amb: [0.56, 0.58, 0.64], sun: [0.72, 0.68, 0.56], cloud: '#ffffff' },
  sunset: { sky: C([[0, '#ffd09a'], [0.2, '#f79ab0'], [0.5, '#a884d8'], [1, '#4a5cc0']]), fog: '#f0b3b4', amb: [0.56, 0.48, 0.58], sun: [0.8, 0.6, 0.42], cloud: '#ffe3dc', dir: [0.75, 0.45, 0.5] },
  night: { sky: C([[0, '#3d4a86'], [0.3, '#242c62'], [1, '#0d1030']]), fog: '#2c3568', amb: [0.42, 0.44, 0.66], sun: [0.42, 0.46, 0.62], cloud: '#5a669c', stars: 1 },
  storm: { sky: C([[0, '#8b97a4'], [0.3, '#5c6878'], [1, '#2d3542']]), fog: '#7a8694', amb: [0.5, 0.52, 0.58], sun: [0.36, 0.37, 0.42], cloud: '#6c7684', storm: 1 },
};

// ------------------------------------------------------------------ byggeklosser til bakgrunnen

const pine = (b, x, z, s, c = '#2f7a4a', snow = false) => b.at(x, 0, z, (q) => {
  q.cyl(0, 0, 0, 0.16, 0.7, mat('#6b4126', 'bark'), { n: 5 });
  for (let i = 0; i < 3; i++) q.at(0, 0.5 + i * 0.75, 0, (w) => w.lathe([[1.05 - i * 0.28, 0], [0, 1.25 - i * 0.12]], 6, mat(snow && i > 0 ? '#e8f2f6' : c, 'leaves'), { phase: i }));
}, { s });
const oak = (b, x, z, s, c = '#4f9a44') => b.at(x, 0, z, (q) => {
  q.cyl(0, 0, 0, 0.2, 1.2, mat('#7a4f30', 'bark'), { n: 5, r2: 0.15 });
  for (const [a, y, d, r] of [[0, 1.9, 0, 0.9], [-0.55, 1.5, 0.15, 0.55], [0.55, 1.6, -0.1, 0.55]]) q.ball(a, y, d, r, mat(c, 'leaves'), { n: 6, k: 4 });
}, { s });
const rock = (b, x, z, s, c = '#8d8a92') => b.at(x, 0.1 * s, z, (q) => q.ball(0, 0, 0, 0.6, mat(c, 'stone'), { n: 6, k: 4, sy: 0.7 }), { s, ry: x * 3 + z });
const peak = (b, x, z, r, h, c, cap) => b.at(x, 0, z, (q) => q.lathe([[r, 0], [r * 0.62, h * 0.42], [r * 0.28, h * 0.74], [0, h]], 7, [mat(c, 'stone'), mat(c, 'stone'), cap || mat(c, 'stone')], { phase: x, rep: 3 }));
const tower = (b, x, z, w, h, c, night) => b.at(x, h / 2, z, (q) => {
  const m = night ? { c, tex: tex('windowsNight'), em: 0.5 } : mat(c, 'windows');
  q.box(0, 0, 0, w, h, w, m, { rep: 1.6, faces: { top: mix(rgb(c), [0, 0, 0], 0.35) } });
}, { ry: 0 });
const thing = (b, id, x, y, z, s = 1, ry = 0) => b.at(x, y, z, (q) => MODELS[id].build(q), { s, ry });
const tuft = (b, x, z, s, c) => b.at(x, 0, z, (q) => {
  for (let i = 0; i < 3; i++) q.at((i - 1) * 0.07, 0, 0, (w) => w.tri([-0.05, 0, 0], [0.05, 0, 0], [(i - 1) * 0.1, 0.3 + (i % 2) * 0.12, 0], { c, ds: true }));
}, { s, ry: x * 5 });

/** Spredte ting i en halvring bak og på sidene av scenen. fn(x, z, i, r) */
function ring(r, n, r0, r1, fn, spread = 1.15) {
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + ((i + 0.5 + (r() - 0.5) * 0.7) / n - 0.5) * Math.PI * spread * 1.15;
    const d = r0 + r() * (r1 - r0);
    fn(cos(a) * d, sin(a) * d, i, r);
  }
}
const scatter = (r, n, fn, R = 9) => {
  for (let i = 0; i < n; i++) {
    const a = r() * TAU;
    const d = 2.9 + r() * (R - 2.9);
    // Ikke noe stort rett foran kameraet.
    const z = cos(a) * d;
    fn(sin(a) * d * (z > 1.5 ? 1.6 : 1), z > 1.5 ? z * 0.35 : z, i);
  }
};

// ------------------------------------------------------------------ verdenene

// g: bakkens farge og tekstur, t: vanlig tid på døgnet, build: det som står stille, live: det som beveger seg,
// weather: partikler i lufta, clouds/birds: antall.
const W = {
  meadow: {
    g: ['#7cc04a', 'ground'], clouds: 6, birds: 4,
    build(b, r) {
      for (const [x, z, R, c] of [[-14, -26, 12, '#6fb24a'], [4, -30, 15, '#63a648'], [20, -24, 11, '#78b850']]) b.ball(x, -3.5, z, R, mat(c, 'ground'), { n: 12, k: 8, sy: 0.6 });
      ring(r, 12, 9, 17, (x, z, i) => oak(b, x, z, 0.8 + r() * 0.8, i % 3 ? '#4f9a44' : '#6aa83c'));
      scatter(r, 26, (x, z, i) => (i % 3 ? tuft(b, x, z, 1 + r(), '#4f9434') : b.ball(x, 0.18, z, 0.08, ['#ffd84a', '#f27aa8', '#ffffff'][i % 3 + (i % 2)] || '#ffffff', { n: 5, k: 3 })));
      scatter(r, 4, (x, z) => rock(b, x * 1.1, z - 2, 0.6 + r() * 0.5));
    },
  },
  farm: {
    g: ['#93c04c', 'ground'], clouds: 5, birds: 4,
    build(b, r) {
      b.box(-5.5, 1.5, -9, 4.2, 3, 3.6, mat('#b8402f', 'planks'), { rep: 1.4 }).at(-5.5, 3, -9, (q) => q.extrude([[-2.4, 0], [2.4, 0], [1.4, 1.3], [0, 1.9], [-1.4, 1.3]], 3.8, mat('#b8402f', 'planks'), mat('#7a6a64', 'roof')));
      b.box(-5.5, 1, -7.17, 1.4, 2, 0.08, '#f2ead8');
      for (let k = 0; k < 7; k++) for (let i = 0; i < 12; i++) b.box(1.5 + i * 0.75, 0.35, -6.5 - k * 1.1, 0.5, 0.7, 0.18, mat('#e6c04a', 'bark'), { top: 0.7 });
      for (let i = -7; i < 8; i++) b.box(i * 1.5, 0.45, -4.4, 0.12, 0.9, 0.12, '#f2ead8').box(i * 1.5 + 0.75, 0.62, -4.4, 1.5, 0.1, 0.06, '#f2ead8').box(i * 1.5 + 0.75, 0.32, -4.4, 1.5, 0.1, 0.06, '#f2ead8');
      ring(r, 6, 15, 20, (x, z) => oak(b, x, z, 1.3));
      b.cyl(5.8, 0, -13, 0.9, 4.4, mat('#e9e2d4', 'blocks'), { n: 8, r2: 0.6 }).cone(5.8, 4.4, -13, 0.8, 1, mat('#b8402f', 'roof'), 8);
    },
    live(r, t, o, M) { r.with(() => r.mesh(M.sails, o), 5.8, 4.3, -12.1, 0, 0, t * 1.2); },
    parts: { sails: (b) => { for (let i = 0; i < 4; i++) b.at(0, 0, 0, (q) => q.box(0.1, 1.4, 0, 0.6, 2.4, 0.05, mat('#f2ead8', 'tiles')).box(0, 1.2, 0.04, 0.09, 2.6, 0.06, '#7a4f30'), { rz: (i / 4) * TAU }); } },
  },
  forest: {
    g: ['#5d8f3e', 'ground'], fogA: 9, fogB: 46, fog: { day: '#a9cdb4' }, clouds: 2, birds: 3,
    build(b, r) {
      ring(r, 16, 6, 10, (x, z) => pine(b, x, z, 1.1 + r() * 0.7), 1.25);
      ring(r, 18, 11, 19, (x, z) => pine(b, x, z, 1.5 + r(), '#28693f'));
      scatter(r, 20, (x, z) => tuft(b, x, z, 1.2 + r(), '#3f7a34'));
      scatter(r, 6, (x, z) => b.at(x, 0, z, (q) => q.cyl(0, 0, 0, 0.06, 0.2, '#f1e6d0', { n: 5 }).cone(0, 0.17, 0, 0.17, 0.16, '#d9442f', 6)));
      b.rod([-4.6, 0.3, -3.6], [-2.6, 0.34, -4.8], 0.3, mat('#6b4126', 'bark'), 7);
      scatter(r, 5, (x, z) => rock(b, x, z - 1.5, 0.7));
    },
    weather: 'leaf',
  },
  city: {
    g: ['#8b909c', 'asphalt'], clouds: 4, birds: 3,
    build(b, r, T) {
      const n = T === 'night';
      b.box(0, -0.045, 1.2, 60, 0.1, 8.4, { ...mat('#b9bcc4', 'tiles'), lod: 12 }, { rep: 3 });
      // Veistripene ligger oppå asfalten og vinner alltid over den (ellers blinker de).
      for (let i = -10; i < 11; i++) b.box(i * 2.4, 0.015, -6, 1.1, 0.02, 0.18, { c: '#f2efe0', bias: 0.004 });
      let x = -19;
      while (x < 19) { const w = 2.4 + r() * 1.6; tower(b, x + w / 2, -11.5 - r() * 2, w, 5 + r() * 8, ['#c9a08a', '#9fb2cc', '#c2c6d0', '#b98a78', '#8fa4b8'][Math.floor(r() * 5)], n); x += w + 0.25; }
      for (let i = 0; i < 9; i++) tower(b, -20 + i * 5 + r() * 2, -21 - r() * 4, 3.5, 12 + r() * 10, '#8896ac', n);
      for (const i of [-6.5, -3.6, 4, 7]) {
        b.rod([i, 0.1, -3.4], [i, 3.1, -3.4], 0.07, '#3a4050', 5).rod([i, 3.1, -3.4], [i + 0.6, 3.2, -3.4], 0.05, '#3a4050', 4).ball(i + 0.65, 3.12, -3.4, 0.14, { c: '#ffe9a0', em: n ? 1 : 0.5 }, { n: 6, k: 4 });
      }
      for (const i of [-8.5, 5.6, 9]) oak(b, i, -3.1, 0.9);
      b.box(-4.9, 0.45, -3.2, 0.5, 0.75, 0.5, '#2f7a4a');
    },
    live(r, t, o, M) {
      for (let i = 0; i < 5; i++) {
        const d = i % 2 ? 1 : -1;
        const x = ((((t * (3.4 + (i % 3)) + i * 9) % 40) + 40) % 40) - 20;
        r.with(() => r.mesh(M[`car${i % 3}`], o), x * d, 0, d > 0 ? -5.1 : -7, 0, d > 0 ? 0 : Math.PI, 0, 0.9);
      }
    },
    parts: Object.fromEntries(['#3f74cc', '#f0c030', '#e8ebf0'].map((c, i) => [`car${i}`, (b) => {
      b.box(0, 0.5, 0, 2.5, 0.46, 1.1, c, { top: 0.96 }).box(-0.1, 0.92, 0, 1.4, 0.42, 0.96, '#5d83a0', { top: 0.74 }).box(-0.1, 1.14, 0, 1, 0.05, 0.8, c);
      for (const x of [-0.8, 0.8]) for (const z of [-0.5, 0.5]) b.at(x, 0.27, z, (q) => q.cyl(0, -0.08, 0, 0.27, 0.16, '#26252d', { n: 8 }), { rx: Math.PI / 2 });
      b.box(1.26, 0.55, 0, 0.03, 0.12, 0.9, { c: '#fff2b0', em: 1 });
    }])),
  },
  suburb: {
    g: ['#74bb48', 'ground'], clouds: 6, birds: 4,
    build(b, r) {
      thing(b, 'house', -6, 0, -8, 1.7, 0.35);
      thing(b, 'house', 6.4, 0, -9.5, 1.8, -0.3);
      thing(b, 'house', 0.4, 0, -15, 1.9, 0);
      for (let i = -9; i < 10; i++) if (Math.abs(i) > 0) b.box(i * 0.75, 0.5, -4.9, 0.5, 1, 0.08, mat('#f4f1e8', 'bark'), { top: 1 }).at(i * 0.75, 1, -4.9, (q) => q.extrude([[-0.25, 0], [0.25, 0], [0, 0.22]], 0.08, '#f4f1e8'));
      b.box(0, 0.7, -4.95, 14.6, 0.09, 0.05, '#dcd8cc').box(0, 0.3, -4.95, 14.6, 0.09, 0.05, '#dcd8cc');
      for (const [x, z, s] of [[-9.5, -5.5, 1.1], [3.2, -7.2, 1], [10, -6, 1.2], [-2.7, -10, 1.2]]) oak(b, x, z, s);
      for (const x of [-4.4, 4.6]) b.ball(x, 0.35, -4.2, 0.6, mat('#3f8a3a', 'leaves'), { n: 7, k: 4 });
      b.rod([-3.2, 0, -3.8], [-3.2, 0.85, -3.8], 0.06, '#7a4f30', 4).box(-3.2, 1, -3.8, 0.3, 0.28, 0.5, '#3f74cc');
      scatter(r, 18, (x, z) => tuft(b, x, z, 1 + r(), '#4f9434'));
    },
  },
  desert: {
    g: ['#ecc77c', 'sand'], fog: { day: '#f4dfb4' }, skyMix: ['#f7e3b8', 0.35], clouds: 2,
    build(b, r) {
      for (const [x, z, R] of [[-15, -22, 9], [3, -26, 11], [17, -20, 9], [-6, -15, 5]]) b.ball(x, -1.6, z, R, mat('#e0b768', 'sand'), { n: 12, k: 6, sy: 0.42 });
      thing(b, 'pyramid', -8, 0, -18, 2.6, 0.6);
      thing(b, 'pyramid', 8.5, 0, -22, 3.2, 0.3);
      ring(r, 7, 6, 11, (x, z, i) => b.at(x, 0, z, (q) => {
        q.rod([0, 0, 0], [0, 2, 0], 0.24, mat('#4f9450', 'bark'), 7).ball(0, 2, 0, 0.24, mat('#4f9450', 'bark'), { n: 7, k: 4 });
        for (const s of [-1, 1]) if ((i + s) % 3) q.rod([0, 0.9 + s * 0.15, 0], [s * 0.55, 1 + s * 0.15, 0], 0.15, mat('#4f9450', 'bark'), 6).rod([s * 0.55, 0.95 + s * 0.15, 0], [s * 0.55, 1.6 + s * 0.15, 0], 0.15, mat('#4f9450', 'bark'), 6);
      }, { s: 0.8 + r() * 0.5, ry: r() * 0.6 }));
      scatter(r, 7, (x, z) => rock(b, x, z - 1, 0.5 + r() * 0.5, '#c79a5c'));
    },
    weather: 'sand',
  },
  beach: {
    g: ['#f2dba0', 'sand'], clouds: 6, birds: 5,
    build(b, r) {
      for (const [x, z, h] of [[-5.6, -3.4, 3.6], [6, -3.8, 4], [-8.5, -1.5, 3]]) {
        let px = x;
        let y = 0;
        for (let i = 0; i < 5; i++) { const nx = px + 0.1 * i * (x < 0 ? 1 : -1); b.rod([px, y, z], [nx, y + h / 5, z], 0.2 - i * 0.02, mat('#a3754a', 'bark'), 6, 0.18 - i * 0.02); px = nx; y += h / 5; }
        for (let i = 0; i < 7; i++) b.at(px, y, z, (q) => q.quad([-0.2, 0, 0], [0.2, 0, 0], [0.26, 0.2, 1.1], [-0.26, 0.2, 1.1], { c: '#3f9a48', ds: true }).tri([-0.26, 0.2, 1.1], [0.26, 0.2, 1.1], [0, -0.5, 2], { c: '#57b052', ds: true }), { ry: (i / 7) * TAU });
        for (let i = 0; i < 3; i++) b.ball(px + sin(i * 2) * 0.2, y - 0.15, z + cos(i * 2) * 0.2, 0.15, '#6b4126', { n: 6, k: 4 });
      }
      b.at(3.6, 0, -3.1, (q) => q.rod([0, 0, 0], [0.2, 2, 0], 0.05, '#f4f1e8', 4).at(0.2, 1.75, 0, (w) => { for (let i = 0; i < 8; i++) w.tri([0, 0.5, 0], [sin((i / 8) * TAU) * 1.3, 0, cos((i / 8) * TAU) * 1.3], [sin(((i + 1) / 8) * TAU) * 1.3, 0, cos(((i + 1) / 8) * TAU) * 1.3], { c: i % 2 ? '#d2402f' : '#fbf6e8', ds: true }); }));
      scatter(r, 6, (x, z) => b.ball(x, 0.04, Math.max(-3, z), 0.12, ['#f27aa8', '#fbf6e8', '#e8a04a'][Math.floor(r() * 3)], { n: 5, k: 2, sy: 0.4 }));
      b.ball(-13, -1, -34, 6, mat('#5a9a5a', 'leaves'), { n: 9, k: 6, sy: 0.6 });
    },
    sea: [-4.6, '#2f9ad0'],
  },
  underwater: {
    g: ['#d9cb94', 'sand'], only: 'deep', fogA: 6, fogB: 34,
    build(b, r) {
      ring(r, 12, 5.5, 12, (x, z, i) => {
        if (i % 3 === 0) rock(b, x, z, 1.6 + r(), '#4a6a80');
        else b.at(x, 0, z, (q) => { for (let k = 0; k < 6; k++) { const a = (k / 6) * TAU; q.rod([0, 0, 0], [sin(a) * 0.5, 0.9 + r() * 0.5, cos(a) * 0.5], 0.13, mat(['#f0706a', '#f2a03a', '#c06ad0'][i % 3], 'stone'), 5, 0.08); } }, { s: 0.8 + r() * 0.7 });
      });
      b.at(6.5, 0, -8.5, (q) => MODELS.ship.build(q), { s: 1.5, rz: 0.4, ry: 0.6 });
    },
    live(r, t, o, M) {
      for (let i = 0; i < 9; i++) for (let k = 0; k < 4; k++) r.with(() => r.mesh(M.weed, o), -7 + i * 1.8 + sin(i * 3) * 0.6 + sin(t * 1.4 + i + k * 0.7) * 0.1 * k, k * 0.6, -4.6 - (i % 3), 0.1, i, 0.12 * sin(t * 1.4 + i + k * 0.7));
      for (let i = 0; i < 9; i++) { const d = i % 2 ? 1 : -1; const x = ((((t * (0.8 + hash01(i)) + i * 5) % 20) + 20) % 20) - 10; r.with(() => r.mesh(M.fish, o), x * d, 1.4 + hash01(i * 3) * 3 + 0.15 * sin(t * 2 + i), -4.5 - hash01(i * 7) * 5, 0, d > 0 ? 0 : Math.PI, 0, 0.28 + hash01(i) * 0.2); }
    },
    parts: { weed: (b) => b.box(0, 0.3, 0, 0.16, 0.62, 0.05, '#3f9a5c'), fish: (b) => MODELS.fish.build(b) },
    weather: 'bubble',
  },
  arctic: {
    g: ['#f2f8fc', 'sand'], fog: { day: '#dcecf6' }, clouds: 4,
    build(b, r) {
      ring(r, 7, 17, 25, (x, z) => peak(b, x, z, 4 + r() * 2, 5 + r() * 4, '#a9c6dc', '#ffffff'));
      ring(r, 10, 8, 14, (x, z) => pine(b, x, z, 0.9 + r() * 0.7, '#3f7a6a', true));
      b.at(-5, 0, -5.2, (q) => q.ball(0, 0, 0, 1.6, mat('#eef8fe', 'blocks'), { n: 10, k: 8 }).at(0, 0, 1.3, (w) => w.cyl(0, 0, 0, 0.6, 0.5, '#31485c', { n: 8 }), { rx: Math.PI / 2 }));
      b.at(5.2, 0, -4.4, (q) => q.ball(0, 0.5, 0, 0.6, '#ffffff', { n: 8, k: 6 }).ball(0, 1.3, 0, 0.42, '#ffffff', { n: 8, k: 6 }).ball(0, 1.9, 0, 0.3, '#ffffff', { n: 8, k: 6 }).at(0, 1.9, 0.28, (w) => w.cone(0, 0, 0, 0.07, 0.35, '#f08a2c', 5), { rx: Math.PI / 2 }).ball(0.1, 2, 0.26, 0.04, '#22242c', { n: 4, k: 3 }).ball(-0.1, 2, 0.26, 0.04, '#22242c', { n: 4, k: 3 }).cyl(0, 2.12, 0, 0.3, 0.05, '#2a2c38', { n: 8 }).cyl(0, 2.15, 0, 0.2, 0.3, '#2a2c38', { n: 8 }));
    },
    weather: 'snow',
  },
  mountains: {
    g: ['#86ad58', 'ground'], clouds: 7, birds: 3,
    build(b, r) {
      ring(r, 8, 18, 28, (x, z) => peak(b, x, z, 6 + r() * 3, 9 + r() * 7, '#8a8794', '#ffffff'));
      ring(r, 6, 12, 15, (x, z) => peak(b, x, z, 3, 3 + r() * 2, '#7d8a6a'));
      ring(r, 14, 7, 12, (x, z) => pine(b, x, z, 0.8 + r() * 0.5));
      scatter(r, 10, (x, z) => rock(b, x, z - 1, 0.6 + r() * 0.9));
    },
  },
  volcano: {
    g: ['#5a4a4a', 'stone'], t: 'sunset', fog: { sunset: '#b8604a', night: '#5a2a30' }, skyMix: ['#a83a2a', 0.4], clouds: 4,
    build(b, r) {
      b.at(-7, 0, -17, (q) => MODELS.volcano.build(q), { s: 3 });
      b.at(11, 0, -22, (q) => MODELS.volcano.build(q), { s: 3.4, ry: 1 });
      ring(r, 12, 5.5, 13, (x, z) => b.at(x, 0, z, (q) => q.lathe([[0.7, 0], [0.4, 0.9], [0, 1.9]], 5, mat('#443838', 'stone')), { s: 0.6 + r() * 0.9, ry: r() * 6 }));
      for (const [x, z, w] of [[-4, -4.5, 1.4], [5, -5.6, 1.8], [0.6, -7.5, 2]]) b.cyl(x, 0, z, w, 0.03, { c: '#ffffff', tex: tex('lava'), em: 1 }, { n: 10 });
    },
    weather: 'ember',
    glow: [[-4, 0.4, -4.5], [5, 0.4, -5.6]],
  },
  rowboat: { g: null, only: 'dawn', fogA: 14, fogB: 58, clouds: 4, sea: [26, '#5f97a0'], seaRows: 17, build: buildStrait, live: liveStrait },
  fishing: { g: ['#a08a68', 'sand'], only: 'dawn', fogA: 13, fogB: 60, clouds: 3, sea: [-6.5, '#5f97a0'], build: buildVillage, live: liveVillage },
  island: { g: ['#ad9775', 'sand'], only: 'dawn', fogA: 12, fogB: 60, clouds: 4, sea: [-5.2, '#5f97a0'], build: buildIsland, live: liveIsland },
  lighthouse: { g: null, only: 'lamp', fogA: 13, fogB: 62, clouds: 0, build: buildLighthouse, live: (r, t, o) => { drawBolt(r, t); liveLighthouse(r, t, o); } },
  space: {
    g: null, only: 'space',
    build(b, r) {
      ring(r, 20, 8, 22, (x, z) => b.at(x, -3 + r() * 11, z, (q) => q.ball(0, 0, 0, 0.5, mat('#8a7a70', 'crater'), { n: 6, k: 4 }), { s: 0.4 + r() * 1.1, ry: r() * 6 }), 1.3);
      b.at(-11, 5.5, -25, (q) => MODELS.saturn.build(q), { s: 2.6 });
      b.at(13, 2, -28, (q) => q.ball(0, 0, 0, 3.4, mat('#6a7ae0', 'cloth'), { n: 14, k: 9 }));
      // Plattformen figurene står på
      b.lathe([[0, -0.9], [1.6, -0.7], [4.2, 0]], 14, mat('#6b7482', 'metal'), { rep: 4 });
      b.lathe([[4.2, 0], [0, 0.004]], 14, mat('#aab4c4', 'tiles'), { rep: 8, open: true });
      for (let i = 0; i < 14; i++) b.box(sin((i / 14) * TAU) * 4.05, 0.05, cos((i / 14) * TAU) * 4.05, 0.2, 0.1, 0.2, { c: i % 2 ? '#5ff2ff' : '#ff8ad0', em: 1 });
    },
  },
  moon: {
    g: ['#c4c4cc', 'stone'], only: 'spaceground',
    build(b, r) {
      ring(r, 9, 15, 24, (x, z) => b.ball(x, -1, z, 4 + r() * 2, mat('#a9a9b4', 'crater'), { n: 9, k: 6, sy: 0.6 }));
      scatter(r, 9, (x, z) => b.at(x * 1.2, 0, z - 2, (q) => q.lathe([[1, 0], [0.8, 0.2], [0.6, 0.02]], 10, { ...mat('#b4b4be', 'stone'), ds: true }), { s: 0.6 + r() * 0.8 }));
      b.at(5.4, 0, -6, (q) => { q.box(0, 1.3, 0, 1.6, 1.1, 1.6, mat('#d8b34a', 'metal')).box(0, 2.2, 0, 1.1, 0.9, 1.1, '#d9dee6', { top: 0.7 }); for (let i = 0; i < 4; i++) q.rod([sin(i * 1.57 + 0.78) * 0.9, 1, cos(i * 1.57 + 0.78) * 0.9], [sin(i * 1.57 + 0.78) * 1.7, 0.05, cos(i * 1.57 + 0.78) * 1.7], 0.06, '#8a90a0', 4); });
      b.at(-3.6, 0, -4, (q) => q.rod([0, 0, 0], [0, 2.4, 0], 0.04, '#e8ebf0', 4).box(0.62, 2, 0, 1.2, 0.7, 0.03, '#f08a3a'));
      b.at(-9, 9, -30, (q) => MODELS.earth.build(q), { s: 2.2 });
    },
  },
  mars: {
    g: ['#cf7647', 'sand'], only: 'marssky', clouds: 0,
    build(b, r) {
      ring(r, 9, 15, 24, (x, z, i) => (i % 2 ? b.at(x, 0, z, (q) => q.lathe([[3, 0], [2.3, 2.2], [2.2, 3.6], [0, 3.7]], 8, mat('#b05a36', 'stone'), { rep: 3 })) : b.ball(x, -1, z, 5, mat('#bf6a40', 'sand'), { n: 10, k: 6, sy: 0.5 })));
      scatter(r, 14, (x, z) => rock(b, x, z - 1, 0.4 + r() * 0.7, '#a85a38'));
      b.at(5.6, 0, -5, (q) => { q.box(0, 0.75, 0, 1.6, 0.35, 1, '#e8ebf0').rod([0.5, 0.9, 0], [0.5, 1.7, 0], 0.06, '#8a90a0', 4).box(0.5, 1.75, 0, 0.4, 0.2, 0.2, '#26252d'); for (const x of [-0.7, 0, 0.7]) for (const z of [-0.6, 0.6]) q.at(x, 0.28, z, (w) => w.cyl(0, -0.1, 0, 0.28, 0.2, '#3a3c48', { n: 8 }), { rx: Math.PI / 2 }); });
      b.at(-5.6, 0, -6.5, (q) => q.ball(0, 0, 0, 1.8, { c: '#dff4ff', em: 0.1 }, { n: 10, k: 8 }).lathe([[1.9, 0], [1.9, 0.3]], 10, '#aab4c4'));
    },
    weather: 'sand',
  },
  castle: {
    g: ['#7fae4e', 'ground'], clouds: 5, birds: 4,
    build(b, r) {
      thing(b, 'castle', 0.5, 0, -15, 3.1, 0.1);
      const S = mat('#a8a49c', 'blocks');
      for (const x of [-9, 9.5]) b.box(x, 1.5, -12, 9, 3, 1, S, { rep: 2 });
      for (let i = 0; i < 18; i++) b.box(-13.2 + i * 1.02 + (i > 8 ? 9.4 : 0), 3.25, -11.7, 0.55, 0.5, 0.4, S);
      for (const x of [-3.6, 4.2]) b.rod([x, 0, -5], [x, 3.4, -5], 0.06, '#6b4126', 4).at(x + 0.5, 2.7, -5, (q) => q.extrude([[-0.45, -0.7], [0, -0.45], [0.45, -0.7], [0.45, 0.6], [-0.45, 0.6]], 0.04, mat(x < 0 ? '#b8322a' : '#2f5fb8', 'cloth')).box(0, 0.05, 0.03, 0.24, 0.5, 0.03, '#f0c030'));
      ring(r, 8, 18, 25, (x, z) => pine(b, x, z, 1.5));
      for (const x of [-6, 6.6]) b.at(x, 0, -6, (q) => q.lathe([[1.3, 0], [0.9, 1.1], [0, 2.1]], 8, [mat('#e8ddc4', 'cloth'), mat('#b8322a', 'cloth')]));
      scatter(r, 14, (x, z) => tuft(b, x, z, 1 + r(), '#4f9434'));
    },
  },
  rome: {
    g: ['#d9c49a', 'tiles'], clouds: 4, birds: 3,
    build(b, r) {
      thing(b, 'temple', -7, 0, -13, 2.4, 0.35);
      thing(b, 'temple', 7.5, 0, -15, 2.6, -0.3);
      const m = mat('#efe8d8', 'stone');
      for (const [x, z, h] of [[-4.4, -4.4, 3.4], [4.8, -4.8, 3.6], [-2.2, -7.5, 3.8], [2.6, -7.8, 1.6], [8, -5, 2.2]]) b.cyl(x, 0, z, 0.5, 0.25, m, { n: 8 }).cyl(x, 0.25, z, 0.36, h, m, { n: 9, r2: 0.3, rep: 2 }).box(x, h + 0.35, z, 0.9, 0.22, 0.9, m);
      ring(r, 8, 18, 24, (x, z) => b.at(x, 0, z, (q) => q.lathe([[0.15, 0], [0.8, 1], [0.6, 3.4], [0, 5.4]], 6, mat('#3f7a48', 'leaves'))));
      for (const x of [-3.3, 3.5]) b.cyl(x, 0, -3.5, 0.3, 0.6, '#c9714a', { n: 8, r2: 0.42 }).ball(x, 0.85, -3.5, 0.45, mat('#4f9a44', 'leaves'), { n: 6, k: 4 });
    },
  },
  graveyard: {
    g: ['#4f6a4a', 'ground'], t: 'night', fogA: 8, fogB: 44, fog: { night: '#39406a' }, clouds: 3, moon: 1,
    build(b, r) {
      for (let k = 0; k < 3; k++) for (let i = 0; i < 7; i++) b.at(-7.6 + i * 2.5 + (r() - 0.5) * 0.7 + k * 0.6, 0, -4.4 - k * 2.7, (q) => (i + k) % 3 === 2 ? q.box(0, 0.8, 0, 0.2, 1.6, 0.18, mat('#8a8a98', 'stone')).box(0, 1.1, 0, 0.85, 0.2, 0.18, mat('#8a8a98', 'stone')) : q.extrude([[-0.45, 0], [0.45, 0], [0.45, 0.95], [0.3, 1.25], [0, 1.4], [-0.3, 1.25], [-0.45, 0.95]], 0.25, mat('#9a9aa8', 'stone')), { rz: (r() - 0.5) * 0.25, ry: (r() - 0.5) * 0.4 });
      for (const [x, z, s] of [[-6, -6.6, 1.2], [6.6, -5.6, 1.35], [1, -13, 1.6]]) b.at(x, 0, z, (q) => {
        const m = mat('#4a3a38', 'bark');
        q.rod([0, 0, 0], [0.1, 1.7, 0], 0.26, m, 6, 0.18);
        for (const [a, y, l] of [[0.5, 1.3, 1.2], [2.5, 1.6, 1.3], [4.4, 1.5, 1], [1.6, 1.8, 1.1]]) { const e = [0.1 + sin(a) * l * 0.7, y + l * 0.75, cos(a) * l * 0.5]; q.rod([0.08, y, 0], e, 0.1, m, 5, 0.05).rod(e, [e[0] + sin(a + 1) * 0.5, e[1] + 0.35, e[2]], 0.05, m, 4, 0.01); }
      }, { s });
      for (let i = -12; i < 13; i++) b.rod([i * 0.9, 0, -12.5], [i * 0.9, 1.8, -12.5], 0.05, '#22222e', 3).cone(i * 0.9, 1.8, -12.5, 0.1, 0.25, '#22222e', 4);
      b.box(0, 1.5, -12.5, 23, 0.07, 0.07, '#22222e').box(0, 0.4, -12.5, 23, 0.07, 0.07, '#22222e');
    },
    weather: 'firefly',
  },
  lab: {
    g: ['#c9d6e0', 'tiles'], indoor: ['#b9cad8', '#dfe9f0'],
    build(b, r) {
      for (const x of [-4.6, 4.8]) {
        b.box(x, 0.5, -4.5, 3.2, 1, 1.1, '#eef2f6').box(x, 1.03, -4.5, 3.3, 0.08, 1.2, '#5d7488');
        for (let i = 0; i < 4; i++) { const c = ['#62e07a', '#5ad0ff', '#f27aa8', '#ffd04a'][i]; b.at(x - 1.2 + i * 0.75, 1.07, -4.5 + (r() - 0.5) * 0.4, (q) => q.lathe([[0.2, 0], [0.2, 0.3], [0.06, 0.48], [0.06, 0.66]], 7, [{ c, em: 0.6 }, { c, em: 0.6 }, '#e4f2fa'])); }
      }
      b.box(0, 1.9, -6.8, 3.6, 1.9, 0.12, '#2a3a4a').box(0, 1.9, -6.72, 3.3, 1.6, 0.02, { c: '#1a4a5a', em: 0.6 });
      for (let i = 0; i < 12; i++) b.box(-1.4 + i * 0.255, 1.3 + (0.2 + r() * 1) / 2, -6.7, 0.16, 0.2 + r() * 1, 0.02, { c: '#5ff2c8', em: 1 });
      for (const x of [-6.8, 7]) b.box(x, 1.7, -6.4, 1.8, 3.4, 0.9, mat('#aab8c4', 'metal'));
      for (let i = 0; i < 3; i++) b.box(-5 + i * 5, 4.8, -3, 2.4, 0.08, 0.6, { c: '#ffffff', em: 1 });
    },
  },
  room: {
    g: ['#b07a4a', 'planks'], indoor: ['#e2c79a', '#f2e2c4'],
    build(b) {
      b.cyl(0, 0.005, 0.2, 2.9, 0.02, mat('#b8483a', 'cloth'), { n: 16 });
      b.box(0, 2.5, -6.9, 2.6, 2, 0.1, '#f7f2e6').box(0, 2.5, -6.84, 2.3, 1.7, 0.02, { c: '#9fd8f7', em: 0.9 }).box(0, 2.5, -6.81, 0.08, 1.7, 0.04, '#f7f2e6').box(0, 2.5, -6.81, 2.3, 0.08, 0.04, '#f7f2e6');
      for (const s of [-1, 1]) b.box(s * 1.6, 2.4, -6.75, 0.7, 2.6, 0.12, mat('#c8542f', 'bark'));
      b.box(-5, 1.8, -6.3, 2.6, 3.6, 0.8, mat('#7a4a2a', 'planks'));
      for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) b.box(-6.05 + i * 0.26, 0.55 + k * 0.85 + (i % 3) * 0.03, -5.88, 0.2, 0.55 + (i % 3) * 0.06, 0.1, ['#d2402f', '#3f74cc', '#f0c030', '#3f9a48', '#8a5ac0'][(i * 3 + k) % 5]);
      b.box(5, 0.6, -5.6, 2.8, 0.7, 1.3, mat('#3f7a8a', 'cloth')).box(5, 1.2, -6.2, 2.8, 1.1, 0.4, mat('#3f7a8a', 'cloth'));
      b.rod([7.1, 0, -5.4], [7.1, 2.4, -5.4], 0.05, '#3a3040', 4).at(7.1, 2.3, -5.4, (q) => q.lathe([[0.55, 0], [0.3, 0.6]], 9, { c: '#ffe3a0', em: 0.9, ds: true }));
      b.cyl(-2.7, 0, -5.6, 0.35, 0.6, '#c9714a', { n: 8, r2: 0.45 }).ball(-2.7, 1.2, -5.6, 0.65, mat('#4f9a44', 'leaves'), { n: 7, k: 5 });
    },
  },
  studio: {
    g: ['#4a4a8c', 'cloth'], only: 'studio',
    build(b) {
      for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + ((i - 3) / 3) * 1.2; const c = ['#ff6a8a', '#ffb84a', '#5be0c0', '#7a8aff', '#ff8ad0', '#ffe14a', '#5ad0ff'][i]; b.at(cos(a) * 8.5, 0, sin(a) * 8.5, (q) => (i % 2 ? q.box(0, 1.3 + (i % 3) * 0.5, 0, 1.3, 2.6 + (i % 3), 1.3, mat(c, 'cloth')) : q.ball(0, 1.5, 0, 1.5, mat(c, 'cloth'), { n: 10, k: 7 })), { ry: i }); }
      b.cyl(0, 0.005, 0, 3.6, 0.03, mat('#6a6ac0', 'cloth'), { n: 20 }).at(0, 0.04, 0, (q) => q.ring(3.6, 0.06, { c: '#ffd84a', em: 1 }, { n: 24, k: 4 }));
    },
    live(r, t, o, M) { for (let i = 0; i < 6; i++) r.with(() => r.mesh(M[i % 2 ? 'a' : 'b'], o), -7 + i * 2.8, 4.2 + sin(t * 1.1 + i * 2) * 0.5, -7 - (i % 3), t * 0.6 + i, t * 0.7, 0, 0.5); },
    parts: { a: (b) => b.ring(0.8, 0.28, '#ff8ad0', { n: 10, k: 5 }), b: (b) => b.lathe([[0, -0.8], [0.8, 0], [0, 0.8]], 4, '#5be0c0') },
  },
  harbor: {
    g: ['#a3764a', 'planks'], clouds: 5, birds: 6,
    build(b, r) {
      for (const [x, z] of [[-4.6, -3.6], [-5.5, -3.2], [4.9, -3.5]]) b.box(x, 0.5, z, 0.95, 1, 0.95, mat('#b98a52', 'planks'));
      b.box(-5, 1.4, -3.4, 0.85, 0.8, 0.85, mat('#a3754a', 'planks'));
      for (const [x, z] of [[3.6, -3.6], [6, -3.2], [-3.4, -3.9]]) b.lathe([[0, 0]], 3, '#000000').at(x, 0, z, (q) => q.lathe([[0.36, 0], [0.46, 0.5], [0.36, 1], [0, 1]], 9, mat('#8a5630', 'bark')));
      for (let i = -4; i < 5; i++) b.cyl(i * 2.3, -0.4, -4.4, 0.18, 1.3, mat('#6b4126', 'bark'), { n: 6 });
      b.at(13, 0, -26, (q) => q.cyl(0, 0, 0, 1.5, 8, mat('#f4f1e8', 'blocks'), { n: 9, r2: 0.95 }).cyl(0, 3, 0, 1.3, 1.6, '#d2402f', { n: 9, r2: 1.15 }).cyl(0, 8, 0, 0.8, 1, { c: '#ffe9a0', em: 1 }, { n: 8 }).cone(0, 9, 0, 1.1, 1, '#d2402f', 9));
      void r;
    },
    live(r, t, o, M) {
      r.with(() => r.mesh(M.ship, o), -7 + sin(t * 0.12) * 2, -0.35 + 0.12 * sin(t * 1.1), -13, 0, 0.5, 0.04 * sin(t * 1.3), 2.3);
      r.with(() => r.mesh(M.ship, o), 8, -0.3 + 0.1 * sin(t * 1.3 + 2), -20, 0, 2.6, 0.05 * sin(t), 2);
    },
    parts: { ship: (b) => MODELS.ship.build(b) },
    sea: [-4.7, '#2b7fae'],
  },
  prehistoric: {
    g: ['#6f9a40', 'ground'], t: 'day', clouds: 4, skyMix: ['#f7dca0', 0.25],
    build(b, r) {
      b.at(-9, 0, -20, (q) => MODELS.volcano.build(q), { s: 2.9 });
      ring(r, 11, 6, 13, (x, z, i) => b.at(x, 0, z, (q) => {
        q.rod([0, 0, 0], [0.2, 2.2, 0], 0.2, mat('#7a5a34', 'bark'), 6, 0.15);
        for (let k = 0; k < 7; k++) q.at(0.2, 2.2, 0, (w) => w.tri([-0.2, 0, 0], [0.2, 0, 0], [0, 0.5, 1], { c: '#4f9a3a', ds: true }).tri([-0.22, 0.46, 0.96], [0.22, 0.46, 0.96], [0, -0.1, 1.9], { c: '#69b048', ds: true }), { ry: (k / 7) * TAU + i });
      }, { s: 0.9 + r() * 0.8 }));
      scatter(r, 16, (x, z) => tuft(b, x, z, 2 + r(), '#4a8a34'));
      scatter(r, 6, (x, z) => rock(b, x, z - 1, 0.7 + r() * 0.6));
      b.at(8.5, 0, -15, (q) => { const m = mat('#7a8a5c', 'stone'); q.ball(0, 2.2, 0, 1.3, m, { n: 8, k: 6, sx: 1.6 }).rod([1.6, 2.6, 0], [3, 5.2, 0], 0.5, m, 7, 0.28).box(3.3, 5.35, 0, 0.9, 0.45, 0.5, m, { top: 0.8 }).rod([-1.6, 2.2, 0], [-3.8, 1.4, 0], 0.45, m, 6, 0.06); for (const x of [-1, 1]) for (const z of [-0.6, 0.6]) q.rod([x, 1.8, z], [x, 0, z], 0.38, m, 6); });
    },
    birds: 4,
  },
  future: {
    g: ['#3a3f5c', 'tiles'], t: 'night', only: 'neon',
    build(b, r) {
      let x = -18;
      while (x < 18) { const w = 2 + r() * 1.6; const h = 6 + r() * 11; const c = ['#5ff2ff', '#ff5ad0', '#ffd84a', '#7a8aff'][Math.floor(r() * 4)]; tower(b, x + w / 2, -12 - r() * 5, w, h, '#4a5078', true); b.box(x + w / 2, h * 0.6, -12 + w * 0.5 - 2.4, 0.16, h * 0.7, 0.1, { c, em: 1 }).box(x + w / 2, h + 0.1, -13.5, w, 0.12, 0.2, { c, em: 1 }); x += w + 0.3; }
      for (let i = -5; i < 6; i++) b.box(i * 1.6, 0.02, -3.9, 1.2, 0.03, 0.08, { c: '#5ff2ff', em: 1 });
      for (const s of [-5.6, 5.8]) b.rod([s, 0, -4.6], [s, 3.6, -4.6], 0.1, '#5a6080', 5).box(s, 3, -4.5, 1.6, 1, 0.08, { c: s < 0 ? '#ff5ad0' : '#5ff2ff', em: 1 }).box(s, 3, -4.45, 1.3, 0.7, 0.04, '#1c1e38');
    },
    live(r, t, o, M) { for (let i = 0; i < 7; i++) { const d = i % 2 ? 1 : -1; const x = ((((t * (4 + (i % 3) * 1.5) + i * 7) % 44) + 44) % 44) - 22; r.with(() => r.mesh(M.hover, o), x * d, 3.6 + (i % 4) * 1.4, -8.5 - (i % 2) * 1.2, 0, d > 0 ? 0 : Math.PI, 0, 0.75); } },
    parts: { hover: (b) => b.box(0, 0.3, 0, 2.2, 0.4, 1, '#c9d0e4', { top: 0.8 }).box(-0.1, 0.62, 0, 1.1, 0.3, 0.8, { c: '#5ff2ff', em: 0.7 }, { top: 0.6 }).box(0, 0.06, 0, 1.8, 0.08, 0.7, { c: '#ff5ad0', em: 1 }).box(1.1, 0.3, 0, 0.04, 0.12, 0.8, { c: '#ffffff', em: 1 }) },
  },
};

// Egne himler for steder uten vanlig vær.
const ONLY = {
  dawn: { sky: C([[0, '#f6cfa2'], [0.12, '#eeb08a'], [0.36, '#b497b0'], [1, '#54749e']]), fog: '#dcb9a4', amb: [0.46, 0.47, 0.57], sun: [0.66, 0.5, 0.35], dir: [0.62, 0.5, 0.45], rim: [255, 214, 150, 0.6], cloud: '#ffdcb8', soft: true },
  lamp: { sky: C([[0, '#5d7385'], [0.18, '#3d5066'], [0.5, '#232f45'], [1, '#131a2b']]), fog: '#42566a', amb: [0.36, 0.41, 0.54], sun: [0.46, 0.52, 0.66], dir: [0.55, 0.75, 0.6], rim: [255, 190, 110, 0.75], lightning: true },
  space: { sky: C([[0, '#2a1a4c'], [0.4, '#171234'], [1, '#080818']]), fog: '#171234', amb: [0.5, 0.48, 0.64], sun: [0.72, 0.68, 0.74], stars: 1.6, all: true },
  spaceground: { sky: C([[0, '#11142c'], [0.3, '#0a0c20'], [1, '#05060f']]), fog: '#1a1d34', amb: [0.42, 0.42, 0.5], sun: [0.82, 0.8, 0.74], stars: 1.6 },
  marssky: { sky: C([[0, '#f0b98a'], [0.4, '#d9906a'], [1, '#a8604c']]), fog: '#e6a67c', amb: [0.56, 0.48, 0.46], sun: [0.7, 0.6, 0.5] },
  deep: { sky: C([[0, '#1f7fa8'], [0.4, '#2a9cc4'], [1, '#7fe0ee']]), fog: '#1f7fa8', amb: [0.42, 0.62, 0.72], sun: [0.42, 0.56, 0.56] },
  studio: { sky: C([[0, '#8a7ae0'], [0.4, '#6a6ad8'], [1, '#3f4ab0']]), fog: '#8a7ae0', amb: [0.62, 0.6, 0.68], sun: [0.6, 0.56, 0.5] },
  neon: { sky: C([[0, '#8a3a90'], [0.25, '#4a2a78'], [1, '#12102c']]), fog: '#5a2f80', amb: [0.48, 0.44, 0.66], sun: [0.46, 0.44, 0.6], stars: 0.5 },
};

const CLOUD = [0, 1, 2].map((k) => (c) => model((b) => { for (let i = 0; i < 3 + k; i++) b.box(i * 1.1 - 1.6, (i % 2) * 0.28, (i % 3) * 0.3, 1.9 - (i % 2) * 0.4, 0.42, 1.1, { c, nf: true, em: 0.45 }); }));
const cache = new Map();

/** Verdenen ferdig bygget for et sted og en tid på døgnet. */
export function getWorld(place, time) {
  const def = W[place] || W.meadow;
  const T = def.only ? 'day' : SKIES[time] ? time : def.t || 'day';
  const key = `${place}|${T}`;
  let w = cache.get(key);
  if (w) return w;
  const S = def.only ? ONLY[def.only] : SKIES[T];
  let sky = S.sky;
  if (def.skyMix && T !== 'night') sky = sky.map(([p, c]) => [p, mix(c, rgb(def.skyMix[0]), def.skyMix[1] * (1 - p * 0.5))]);
  let fog = rgb(def.fog?.[T] || S.fog);
  if (def.indoor) {
    sky = [[0, rgb(def.indoor[0])], [1, rgb(def.indoor[1])]];
    fog = rgb(def.indoor[0]);
  }
  const rnd = mulberry32(hashString(place));
  const stat = model((b) => {
    if (def.g) {
      // Bakken: rutene nærmest er små, så skygger og tekstur blir riktige helt inn til kameraet.
      const m = { ...mat(def.g[0], def.g[1]), lod: 7, bias: -0.008 };
      const z0 = def.sea ? def.sea[0] : -46;
      const z1 = 22;
      b.quad([-46, 0, z1], [46, 0, z1], [46, 0, z0], [-46, 0, z0], m, 92 / 2.6, (z1 - z0) / 2.6);
      if (def.sea) b.quad([-46, -0.5, z0], [46, -0.5, z0], [46, 0, z0], [-46, 0, z0], mat(def.g[0], def.g[1]), 30, 0.3);
    }
    if (def.indoor) {
      const m = mat(def.indoor[0], place === 'lab' ? 'tiles' : 'cloth');
      b.quad([-9, 0, -7], [9, 0, -7], [9, 6, -7], [-9, 6, -7], m, 8, 3);
      b.quad([-9, 0, 12], [-9, 0, -7], [-9, 6, -7], [-9, 6, 12], m, 8, 3);
      b.quad([9, 0, -7], [9, 0, 12], [9, 6, 12], [9, 6, -7], m, 8, 3);
      b.box(0, 0.12, -6.96, 18, 0.24, 0.08, mix(rgb(def.indoor[0]), [40, 30, 30], 0.45));
    }
    def.build(b, rnd, T);
    if (!def.indoor) horizon(b, mulberry32(hashString(`${place}:horisont`)), place, T);
  });
  const parts = {};
  for (const [k, fn] of Object.entries(def.parts || {})) parts[k] = model(fn);
  const sea = def.sea ? model((b) => {
    // Midt ute på vannet er rutene små, så teksturen er like skarp i naboruter.
    if (def.seaRows) { const m = { ...mat(def.sea[1], 'water'), lod: 60 }; for (let x = -42; x < 42; x += 2) for (let z = def.sea[0]; z > def.sea[0] - 4 * def.seaRows; z -= 2) b.quad([x, 0, z], [x + 2, 0, z], [x + 2, 0, z - 2], [x, 0, z - 2], m, 1, 1); return; }
    for (let i = 0; i < 12; i++) for (let k = 0; k < (def.seaRows || 10); k++) { const x = -42 + i * 7; const z = def.sea[0] - k * 4; b.quad([x, 0, z], [x + 7, 0, z], [x + 7, 0, z - 4], [x, 0, z - 4], { ...mat(def.sea[1], 'water'), lod: def.seaRows ? 60 : 12 }, 2, 1.2); }
  }) : null;
  w = { place, T, def, S, sky, fog, stat, parts, sea, clouds: def.clouds ? CLOUD.map((f) => f(S.cloud || '#ffffff')) : null, indoor: Boolean(def.indoor), storm: Boolean(S.storm) };
  if (cache.size > 24) cache.delete(cache.keys().next().value);
  cache.set(key, w);
  return w;
}

const BIRD = model((b) => b.tri([-0.5, 0.14, 0], [0, 0, -0.14], [0, 0, 0.14], { c: '#2a2c3a', ds: true, em: 0.2 }).tri([0.5, 0.14, 0], [0, 0, 0.14], [0, 0, -0.14], { c: '#2a2c3a', ds: true, em: 0.2 }));
const MOON = model((b) => b.ball(0, 0, 0, 1, { c: '#fff3cf', em: 1, nf: true }, { n: 12, k: 8 }));

/** Himmel, lys, bakke, bakgrunn og liv. Kalles først i hvert bilde (før skyggene og figurene). */
export function drawWorld(r, w, t) {
  const { def, S } = w;
  r.light.amb = S.amb;
  r.light.sun = w.indoor ? [0.5, 0.48, 0.42] : S.sun;
  r.light.dir = S.dir || [0.5, 0.85, 0.5];
  r.rim = S.rim || null;
  if (S.lightning) { const k = lightning(t); r.light.amb = S.amb.map((v) => v + 0.2 * k); r.light.sun = S.sun.map((v) => v + 0.2 * k); }
  r.fog.c = w.fog;
  r.fog.a = w.indoor ? 60 : def.fogA || 15;
  r.fog.b = w.indoor ? 90 : def.fogB || 74;
  if (w.storm && !w.indoor) {
    // Lynglimt
    const s = Math.floor(t / 2.7);
    const l = t - s * 2.7 - hash01(s * 7) * 1.6;
    if (l > 0 && l < 0.28 && (l < 0.07 || l > 0.15)) r.light.amb = [0.78, 0.8, 0.92];
  }
  r.sky(w.sky);
  if (S.stars) stars(r, t, S.stars, S.all);
  if (w.T === 'night' && !def.only) r.with(() => r.mesh(MOON, { nofog: true }), 10, 15, -38, 0, 0, 0, 2.2);
  const o = {};
  if (w.clouds) for (let i = 0; i < def.clouds; i++) { const x = ((((t * (0.25 + hash01(i) * 0.3) + i * 11) % 64) + 64) % 64) - 32; r.with(() => r.mesh(w.clouds[i % 3], { nofog: true }), x, 8 + hash01(i * 5) * 7, -24 - hash01(i * 9) * 12, 0, 0, 0, 1.4 + hash01(i * 3)); }
  r.mesh(w.stat, o);
  if (w.sea) {
    for (let k = 0; k < 2; k++) r.with(() => r.mesh(w.sea, o), sin(t * 0.5) * 0.5, -0.34 + 0.07 * sin(t * 1.3), k * 0.0 + 0.3 * sin(t * 0.9));
  }
  r.points = [];
  if (def.live) def.live(r, t, o, w.parts);
  LIFE[w.place]?.(r, t, o, w.T === 'night');
  if (def.birds && w.T !== 'night') for (let i = 0; i < def.birds; i++) { const x = ((((t * 2.1 + i * 1.6 + hash01(i) * 2) % 46) + 46) % 46) - 23; r.with(() => r.mesh(BIRD, { nofog: true }), x, 6.5 + hash01(i * 3) * 2.5 + 0.2 * sin(t * 2 + i), -15 - hash01(i * 7) * 4, 0, Math.PI / 2, 0, 1, Math.max(-1, 1.6 * sin(t * 11 + i * 2)), 1); }
  if (def.glow) for (const p of def.glow) r.points.push({ p, r: 7, c: [1, 0.45, 0.15], i: 0.8 + 0.15 * sin(t * 5 + p[0]) });
}

function stars(r, t, k, all) {
  const eye = r.cam.eye;
  const n = Math.round(190 * k);
  for (let i = 0; i < n; i++) {
    const a = hash01(i * 3) * TAU;
    const e = all ? (hash01(i * 7) * 2 - 1) * 1.2 : 0.04 + hash01(i * 7) * 1.1;
    const c = cos(e);
    const b = 0.45 + 0.55 * (0.5 + 0.5 * sin(t * (1 + hash01(i) * 2) + i));
    r.dot([eye[0] + sin(a) * c * 60, eye[1] + sin(e) * 60, eye[2] + cos(a) * c * 60], hash01(i * 11) > 0.9 ? 0.34 : 0.16, i % 7 ? [235, 240, 255] : [255, 222, 170], b);
  }
}

/** Vær og småting i lufta (tegnes etter figurene). */
export function drawWeather(r, w, t) {
  const kind = w.storm && !w.indoor && w.def.weather !== 'snow' ? 'rain' : w.def.weather;
  if (!kind) return;
  const f = (v) => v - Math.floor(v);
  const box = (i) => [(hash01(i * 3) - 0.5) * 18, hash01(i * 5), (hash01(i * 7) - 0.62) * 15];
  const N = { rain: 170, snow: 130, leaf: 26, sand: 50, bubble: 40, ember: 60, firefly: 34 }[kind];
  for (let i = 0; i < N; i++) {
    const [x, y, z] = box(i);
    const h = hash01(i * 13);
    if (kind === 'rain') { const q = 8 - f(y + t * 1.7) * 8; for (let k = 0; k < 4; k++) r.dot([x + k * 0.02, q + k * 0.1, z], 0.035, [190, 208, 232], 0.6); }
    else if (kind === 'snow') r.dot([x + sin(t + i) * 0.5, 7 - f(y + t * (0.1 + h * 0.1)) * 7, z], 0.07 + h * 0.05, [255, 255, 255], 0.95);
    else if (kind === 'leaf') r.dot([x + sin(t * 1.4 + i) * 0.9, 5 - f(y + t * 0.11) * 5, z], 0.1, i % 2 ? [226, 160, 60] : [140, 180, 70], 1);
    else if (kind === 'sand') r.dot([f(h + t * 0.16) * 18 - 9, y * 2.2, z], 0.05, [255, 232, 180], 0.55);
    else if (kind === 'bubble') r.dot([x + sin(t * 2 + i) * 0.15, f(y + t * (0.1 + h * 0.1)) * 7, z], 0.05 + h * 0.07, [214, 246, 255], 0.65);
    else if (kind === 'ember') r.dot([x + sin(t * 1.3 + i) * 0.4, f(y + t * (0.12 + h * 0.14)) * 6, z], 0.06, h > 0.5 ? [255, 190, 70] : [255, 110, 40], 1);
    else { const a = clamp(sin(t * (0.8 + h) + i) * 1.6); r.dot([x + sin(t * 0.5 + i) * 0.7, 0.4 + y * 2.4, z], 0.08, [214, 255, 120], a); }
  }
}
