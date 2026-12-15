// Kostymer og utstyr til 3D-figurene. Et kostyme er hele antrekket (rustning, toga, romdrakt …) med noe på
// ryggen og i hånden, mens figuren beholder sitt eget hode, så ansiktet alltid synes. Utstyr er ting figuren
// tar på seg når verden krever det: badering når bølgen kommer, skjerf i kulda, paraply i regnet.
import { model, rgb, mix } from './r3d.js';
import { mat } from './textures.js';
import { MODELS } from './things.js';
import { ARMOR, WEAPONS, HOLDS } from './armor.js';

const TAU = Math.PI * 2;
const GOLD = { c: '#e6b52c', em: 0.15 };
const steel = (c = '#b4bec9') => mat(c, 'metal');
const dark = (c, k = 0.35) => mix(rgb(c), [0, 0, 0], k);
const light = (c, k = 0.3) => mix(rgb(c), [255, 255, 255], k);

// ------------------------------------------------------------------ kroppen i kostymene
// Hver funksjon tegner overkroppen (hofta er y = 0, skuldrene y ≈ 0,5). `limb` gir farge og tykkelse på armer og bein.

const robeProf = [[0, -0.42], [0.46, -0.42], [0.4, -0.1], [0.34, 0.26], [0.23, 0.56], [0, 0.58]];
const bodyProf = [[0, -0.05], [0.31, -0.05], [0.38, 0.12], [0.35, 0.34], [0.22, 0.57], [0, 0.6]];
const torso = (b, m, prof = bodyProf, sz = 0.8) => b.lathe(prof, 8, m, { phase: Math.PI / 8, sz, rep: 2 });
const belt = (b, m = '#4a3020', y = 0.02, R = 0.385) => b.at(0, y, 0, (q) => q.lathe([[0, 0], [R, 0], [R, 0.09], [0, 0.09]], 8, m, { phase: Math.PI / 8, sz: 0.82 }));

export const SUITS = {
  knight: {
    limb: () => ({ m: steel(), joint: '#5a6270', k: 1.12, shoe: steel('#8a94a2'), hand: steel('#8a94a2') }),
    body(b, c) {
      torso(b, steel());
      b.box(0, 0.24, 0.3, 0.46, 0.62, 0.06, mat(c, 'cloth'), { top: 0.9 }).box(0, 0.3, 0.335, 0.07, 0.36, 0.01, GOLD).box(0, 0.36, 0.336, 0.26, 0.07, 0.01, GOLD);
      belt(b);
    },
    shoulder: (b, c, s) => b.ball(s * 0.02, 0.02, 0, 0.18, steel('#c6ced8'), { n: 7, k: 5 }),
  },
  roman: {
    limb: (c, skin) => ({ m: skin, joint: skin, k: 1, shoe: '#7a4a2a', hand: skin }),
    body(b, c) {
      torso(b, steel('#d0a850'));
      for (const y of [0.16, 0.28, 0.4]) belt(b, steel('#b88c38'), y, 0.375 - (y - 0.1) * 0.16);
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; b.at(Math.sin(a) * 0.32, -0.14, Math.cos(a) * 0.27, (q) => q.box(0, 0, 0, 0.16, 0.26, 0.04, i % 2 ? mat(c, 'cloth') : '#8a5630'), { ry: a }); }
    },
    shoulder: (b, c, s) => b.box(s * 0.03, 0.02, 0, 0.24, 0.12, 0.3, steel('#d0a850'), { top: 0.8 }),
  },
  viking: {
    limb: () => ({ m: mat('#7a6248', 'cloth'), joint: '#5a4630', k: 1.1, shoe: '#4a3424', hand: null }),
    body(b, c) {
      torso(b, steel('#8d97a3'));
      b.at(0, 0.5, -0.02, (q) => q.ring(0.3, 0.13, mat('#8a6a4a', 'fur'), { n: 9, k: 5 }));
      belt(b, '#5a3a22').box(0, 0.06, 0.33, 0.14, 0.14, 0.05, GOLD);
      b.box(0, -0.16, 0, 0.62, 0.22, 0.5, mat(c, 'cloth'), { top: 0.94 });
    },
  },
  king: {
    limb: (c) => ({ m: mat(c, 'cloth'), joint: dark(c), k: 1.05, shoe: '#6b2a2a', hand: null }),
    body(b, c) {
      torso(b, mat(c, 'cloth'), robeProf);
      b.box(0, 0.06, 0.28, 0.16, 0.94, 0.14, '#f7f2e6', { top: 0.7 });
      b.at(0, 0.5, -0.02, (q) => q.ring(0.29, 0.12, '#f7f2e6', { n: 9, k: 5 }));
      b.at(0, 0.26, 0.31, (q) => q.ball(0, 0, 0, 0.08, GOLD, { n: 6, k: 4 }).ball(0, 0, 0.06, 0.04, { c: '#e0344a', em: 0.5 }, { n: 5, k: 3 }));
    },
    robe: true,
  },
  toga: {
    limb: (c, skin) => ({ m: skin, joint: skin, k: 1, shoe: '#8a5a34', hand: skin }),
    body(b, c) {
      torso(b, mat('#f6f2e6', 'cloth'), robeProf);
      b.at(0, 0.16, 0, (q) => q.box(0, 0, 0.27, 0.16, 0.9, 0.1, mat(c, 'cloth')), { rz: 0.5 });
      belt(b, GOLD, -0.02, 0.4);
    },
    robe: true,
  },
  wizard: {
    limb: (c) => ({ m: mat(c, 'cloth'), joint: dark(c), k: 1.18, shoe: '#4a3424', hand: null }),
    body(b, c) {
      torso(b, mat(c, 'cloth'), robeProf);
      belt(b, '#8a5630', 0.02, 0.4);
      for (const [x, y, z] of [[-0.2, 0.28, 0.28], [0.17, 0.12, 0.33], [-0.08, -0.22, 0.38], [0.24, -0.3, 0.33]]) b.at(x, y, z, (q) => q.box(0, 0, 0, 0.07, 0.07, 0.02, { c: '#ffe14a', em: 0.8 }), { rz: 0.78 });
    },
    robe: true,
  },
  samurai: {
    limb: (c) => ({ m: mat(dark(c, 0.1), 'roof'), joint: '#26242c', k: 1.16, shoe: '#2a2730', hand: null }),
    body(b, c) {
      torso(b, mat(c, 'roof'));
      for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; b.at(Math.sin(a) * 0.32, -0.16, Math.cos(a) * 0.26, (q) => q.box(0, 0, 0, 0.34, 0.3, 0.06, mat(c, 'roof')), { ry: a, rx: 0 }); }
      belt(b, '#f2ead8');
    },
    shoulder: (b, c, s) => b.at(s * 0.06, -0.02, 0, (q) => q.box(0, 0, 0, 0.08, 0.34, 0.36, mat(c, 'roof')), { rz: -s * 0.35 }),
  },
  pirate: {
    limb: (c) => ({ m: mat(c, 'cloth'), joint: dark(c), k: 1.1, shoe: '#2a2022', hand: null }),
    body(b, c) {
      torso(b, mat(c, 'cloth'));
      b.box(0, 0.26, 0.26, 0.2, 0.56, 0.08, '#f6f0e0').at(0, 0.5, 0, (q) => q.ring(0.22, 0.06, '#f6f0e0', { n: 8, k: 4 }));
      for (const y of [0.1, 0.24, 0.38]) for (const s of [-1, 1]) b.ball(s * 0.15, y, 0.29, 0.03, GOLD, { n: 5, k: 3 });
      belt(b, '#3a2418').box(0, 0.06, 0.33, 0.16, 0.14, 0.05, GOLD);
      b.box(0, -0.16, -0.06, 0.66, 0.26, 0.42, mat(c, 'cloth'), { top: 0.9 });
    },
  },
  astronaut: {
    limb: (c) => ({ m: '#eceff4', joint: '#b9c0cc', k: 1.2, shoe: c, hand: c }),
    body(b, c) {
      torso(b, '#eceff4');
      b.box(0, 0.28, -0.36, 0.52, 0.56, 0.22, '#c3cad4').box(0, 0.22, 0.3, 0.28, 0.2, 0.07, dark(c));
      for (const [x, e] of [[-0.08, '#ff5a4a'], [0, '#ffd94a'], [0.08, '#5be07a']]) b.box(x, 0.25, 0.345, 0.05, 0.05, 0.02, { c: e, em: 1 });
      b.at(0, 0.56, 0, (q) => q.ring(0.28, 0.06, '#b9c0cc', { n: 9, k: 4 }));
      for (const s of [-1, 1]) b.box(s * 0.28, 0.36, 0.22, 0.1, 0.1, 0.02, c);
    },
  },
  cowboy: {
    limb: (c) => ({ m: mat(c, 'cloth'), joint: dark(c), k: 1, shoe: '#6b3f24', hand: null }),
    body(b, c) {
      torso(b, mat(c, 'cloth'));
      for (const s of [-1, 1]) b.box(s * 0.2, 0.26, 0.2, 0.18, 0.56, 0.2, mat('#8a5630', 'cloth'), { top: 0.8 });
      b.at(0, 0.52, 0.04, (q) => q.ring(0.22, 0.06, '#d2402f', { n: 8, k: 4 }), { rx: 0.2 }).at(0, 0.42, 0.28, (q) => q.cone(0, 0, 0, 0.12, 0.2, '#d2402f', 3), { rx: Math.PI });
      belt(b, '#5a3a22').box(0, 0.06, 0.33, 0.15, 0.13, 0.05, GOLD);
    },
  },
  ninja: {
    limb: () => ({ m: '#2a2c38', joint: '#1c1e28', k: 1, shoe: '#1c1e28', hand: '#1c1e28' }),
    body(b, c) {
      torso(b, mat('#2a2c38', 'cloth'));
      b.at(0, 0.3, 0.26, (q) => q.box(0, 0, 0, 0.09, 0.6, 0.04, '#3c4052'), { rz: 0.5 }).at(0, 0.3, 0.27, (q) => q.box(0, 0, 0, 0.09, 0.6, 0.04, '#3c4052'), { rz: -0.5 });
      belt(b, mat(c, 'cloth')).at(0.2, -0.06, 0.28, (q) => q.box(0, -0.12, 0, 0.09, 0.34, 0.03, mat(c, 'cloth')), { rz: 0.2 });
    },
  },
  hero: {
    limb: (c) => ({ m: mat(c, 'cloth'), joint: dark(c), k: 1.08, shoe: GOLD, hand: GOLD }),
    body(b, c) {
      torso(b, mat(c, 'cloth'), [[0, -0.05], [0.28, -0.05], [0.36, 0.14], [0.42, 0.38], [0.24, 0.57], [0, 0.6]]);
      b.at(0, 0.34, 0.33, (q) => q.cyl(0, 0, 0, 0.15, 0.03, GOLD, { n: 5 }), { rx: Math.PI / 2 - 0.1 });
      belt(b, GOLD, 0.0, 0.34);
    },
  },
  explorer: {
    limb: () => ({ m: mat('#cdb37a', 'cloth'), joint: '#a08a58', k: 1, shoe: '#6b4126', hand: null }),
    body(b, c) {
      torso(b, mat('#cdb37a', 'cloth'));
      for (const s of [-1, 1]) b.box(s * 0.17, 0.34, 0.27, 0.15, 0.15, 0.05, '#b39a62').box(s * 0.17, 0.12, 0.31, 0.16, 0.15, 0.05, '#b39a62');
      belt(b, '#6b4126').at(0, 0.5, 0.03, (q) => q.ring(0.21, 0.05, mat(c, 'cloth'), { n: 8, k: 4 }), { rx: 0.2 });
    },
  },
  caveman: {
    limb: (c, skin) => ({ m: skin, joint: skin, k: 1.05, shoe: '#6b4a30', hand: skin }),
    body(b) {
      torso(b, mat('#c88a44', 'fur'));
      for (let i = 0; i < 9; i++) { const a = (i / 9) * TAU; b.at(Math.sin(a) * 0.33, -0.06, Math.cos(a) * 0.28, (q) => q.cone(0, 0, 0, 0.12, 0.24, mat('#c88a44', 'fur'), 4), { rx: Math.PI }); }
      for (const [x, y, z] of [[-0.18, 0.3, 0.3], [0.14, 0.14, 0.33], [0.2, 0.4, 0.22], [-0.12, 0.08, 0.34]]) b.ball(x, y, z, 0.05, '#4a2e18', { n: 5, k: 3, sz: 0.4 });
      for (let i = 0; i < 5; i++) b.at(-0.16 + i * 0.08, 0.46 - Math.abs(i - 2) * -0.02, 0.2 + (2 - Math.abs(i - 2)) * 0.02, (q) => q.cone(0, 0, 0, 0.03, 0.1, '#f6f0dc', 4), { rx: Math.PI });
    },
  },
  pharaoh: {
    limb: (c, skin) => ({ m: skin, joint: skin, k: 1, shoe: GOLD, hand: skin }),
    body(b, c) {
      torso(b, mat('#f6f2e6', 'cloth'), robeProf);
      b.at(0, 0.42, 0, (q) => q.lathe([[0.42, -0.06], [0.24, 0.16], [0, 0.17]], 12, [GOLD, GOLD]).lathe([[0.36, -0.015], [0.26, 0.13]], 12, mat(c, 'cloth')));
      belt(b, GOLD, -0.02, 0.4).box(0, -0.2, 0.36, 0.14, 0.4, 0.05, mat(c, 'cloth'));
    },
    robe: true,
  },
  soldier: {
    limb: () => ({ m: mat('#66704a', 'leaves'), joint: '#4a5236', k: 1.06, shoe: '#2c2824', hand: null }),
    body(b) {
      torso(b, mat('#66704a', 'leaves'));
      b.box(0, 0.28, 0.03, 0.74, 0.46, 0.62, '#4c5438', { top: 0.86 });
      for (const x of [-0.2, 0, 0.2]) b.box(x, 0.18, 0.35, 0.15, 0.18, 0.08, '#5a6344');
      belt(b, '#3a3a2c');
    },
  },
  king_old: null,
  angel: {
    limb: () => ({ m: mat('#f8f6ee', 'cloth'), joint: '#e0dccc', k: 1.1, shoe: GOLD, hand: null }),
    body(b) {
      torso(b, mat('#f8f6ee', 'cloth'), robeProf);
      belt(b, GOLD, 0, 0.4);
    },
    robe: true,
  },
  doctor: {
    limb: () => ({ m: '#f2f5f8', joint: '#d6dde4', k: 1.02, shoe: '#3a4460', hand: null }),
    body(b, c) {
      torso(b, '#f2f5f8');
      b.box(0, 0.4, 0.22, 0.2, 0.3, 0.1, mat(c, 'cloth')).at(0, 0.38, 0.14, (q) => q.ring(0.2, 0.025, '#2a2c36', { n: 10, k: 3 }), { rx: 1.1 }).ball(0, 0.16, 0.34, 0.06, steel(), { n: 6, k: 3, sz: 0.4 });
    },
  },
  swimmer: {
    limb: (c, skin) => ({ m: skin, joint: skin, k: 1, shoe: skin, hand: skin }),
    body(b, c, skin) {
      torso(b, skin);
      b.at(0, -0.02, 0, (q) => q.lathe([[0, -0.04], [0.32, -0.04], [0.385, 0.12], [0, 0.12]], 8, mat(c, 'tiles'), { phase: Math.PI / 8, sz: 0.82 }));
    },
  },
};
delete SUITS.king_old;
Object.assign(SUITS, ARMOR);

// ------------------------------------------------------------------ utstyr

// at: body | head | hand (på siden mot tingen) | off (den andre hånden) | back
export const GEAR3D = {
  swimring: { at: 'body', build: (b) => b.at(0, 0.02, 0, (q) => { const n = 16; for (let i = 0; i < n; i++) q.at(0, 0, 0, (w) => w.ring(0.5, 0.17, i % 4 < 2 ? '#ff5a4a' : '#fdf8ea', { n: 2, k: 8, arc: 1 / n }), { ry: (i / n) * TAU }); q.ball(0, 0.16, 0.62, 0.13, '#ffd83a', { n: 7, k: 5 }).ball(0, 0.36, 0.66, 0.12, '#ffd83a', { n: 7, k: 5 }).at(0, 0.35, 0.76, (w) => w.cone(0, 0, 0, 0.05, 0.12, '#f08a2c', 4), { rx: Math.PI / 2 }).ball(-0.06, 0.4, 0.75, 0.02, '#1a1a20', { n: 4, k: 3 }).ball(0.06, 0.4, 0.75, 0.02, '#1a1a20', { n: 4, k: 3 }); }) },
  snorkel: { at: 'head', build: (b) => { b.box(0, 0.06, 0.4, 0.78, 0.36, 0.16, { c: '#8fe0ff', a: 0.3 }).box(0, 0.25, 0.4, 0.84, 0.06, 0.2, '#2a6fd0').box(0, -0.13, 0.4, 0.84, 0.06, 0.2, '#2a6fd0').box(-0.41, 0.06, 0.38, 0.06, 0.42, 0.22, '#2a6fd0').box(0.41, 0.06, 0.38, 0.06, 0.42, 0.22, '#2a6fd0'); b.rod([0.52, -0.2, 0.2], [0.54, 0.62, 0.02], 0.05, '#ffb02c', 6).box(0.54, 0.66, 0.02, 0.12, 0.1, 0.12, '#d2402f').rod([0.52, -0.2, 0.2], [0.22, -0.28, 0.5], 0.045, '#ffb02c', 5); } },
  backsword: { at: 'body', build: (b) => b.at(0.1, 0.24, -0.5, (q) => { for (let i = 0; i < 7; i++) q.rod([0.05 * ((i / 7) ** 2), 0.4 - i * 0.2, 0], [0.05 * (((i + 1) / 7) ** 2), 0.2 - i * 0.2, 0], 0.038, { ...mat('#4a1c28', 'plate'), spec: 1 }, 7); q.cyl(0, 0.4, 0, 0.08, 0.02, '#2f2a2a', { n: 10 }).cyl(0, 0.42, 0, 0.033, 0.4, mat('#e6dcc4', 'cloth'), { n: 8 }).cyl(0, 0.82, 0, 0.038, 0.03, '#c8943c', { n: 8 }).rod([0, 0.16, 0.03], [0.1, 0.1, 0.14], 0.018, '#c23b2e', 4); }, { rz: -1.0, s: 1.2 }) },
  daisho: { at: 'body', build: (b) => { for (const [x, y, c, L, o] of [[-0.36, 0.03, '#23262e', 1.35, 0], [-0.31, 0.1, '#4a1c28', 0.95, 0.08]]) b.at(x, y, 0.34 - o, (q) => { for (let i = 0; i < 5; i++) q.rod([-0.012 * i * i, -0.01 * i * i, -i * L * 0.17], [-0.012 * (i + 1) ** 2, -0.01 * (i + 1) ** 2, -(i + 1) * L * 0.17], 0.034, { ...mat(c, 'plate'), spec: 1 }, 7); q.at(0, 0, 0.01, (w) => w.cyl(0, 0, 0, 0.07, 0.02, '#2f2a2a', { n: 10 }).cyl(0, 0.02, 0, 0.03, L * 0.23, mat('#e6dcc4', 'cloth'), { n: 8 }).cyl(0, 0.02 + L * 0.23, 0, 0.035, 0.025, '#c8943c', { n: 8 }), { rx: Math.PI / 2 }); }, { ry: 0.1, rx: -0.12 }); } },
  strawhat: { at: 'head', hat: true, build: (b) => b.at(0, 0.2, 0, (q) => q.lathe([[0.86, -0.08], [0.84, -0.05], [0.4, 0.24], [0.05, 0.42], [0, 0.42]], 14, { ...mat('#cdb070', 'bark'), ds: true })) },
  headband: { at: 'head', build: (b) => { b.at(0, 0.17, 0, (q) => q.lathe([[0.475, -0.05], [0.478, 0.045]], 12, { c: '#b5532f', ds: true }, { sz: 0.94 })); for (const s of [-1, 1]) b.at(s * 0.05, 0.15, -0.46, (q) => q.quad([-0.05, -0.42, -0.1], [0.04, -0.46, -0.1], [0.04, 0, 0], [-0.04, 0, 0], { c: '#a14627', ds: true }), { rz: s * 0.25 }); } },
  scarf: { at: 'body', build: (b) => b.at(0, 0.55, 0.01, (q) => q.ring(0.27, 0.1, mat('#d2402f', 'tiles'), { n: 10, k: 6 })).at(0.16, 0.36, 0.3, (q) => q.box(0, 0, 0, 0.17, 0.42, 0.07, mat('#d2402f', 'tiles')), { rz: 0.15, rx: -0.1 }) },
  beanie: { at: 'head', hat: true, build: (b) => b.at(0, 0.22, 0, (q) => q.lathe([[0.5, 0], [0.52, 0.13], [0.45, 0.14], [0.32, 0.35], [0, 0.43]], 9, ['#f4f0e4', '#f4f0e4', mat('#d2402f', 'cloth'), mat('#d2402f', 'cloth')], { sz: 0.9 }).ball(0, 0.48, 0, 0.12, mat('#f4f0e4', 'fur'), { n: 6, k: 4 })) },
  sunglasses: { at: 'head', build: (b) => { for (const s of [-1, 1]) b.box(s * 0.2, 0.05, 0.44, 0.32, 0.2, 0.06, '#15161e', { top: 1.06 }).box(s * 0.43, 0.09, 0.2, 0.05, 0.05, 0.5, '#15161e').box(s * 0.26, 0.1, 0.475, 0.08, 0.03, 0.01, '#8fa8c8'); b.box(0, 0.1, 0.45, 0.12, 0.04, 0.05, '#15161e'); } },
  helmet: { at: 'head', hat: true, build: (b) => b.lathe([[0.44, -0.46], [0.64, -0.2], [0.68, 0.12], [0.54, 0.46], [0.28, 0.66], [0, 0.71]], 12, { c: '#dff4ff', a: 0.17 }).at(0, -0.44, 0, (q) => q.ring(0.45, 0.075, '#c6ced8', { n: 12, k: 5 })).at(-0.6, 0, 0, (q) => q.cyl(0, -0.06, 0, 0.12, 0.12, '#f08a2c', { n: 7 }), { rz: Math.PI / 2 }) },
  goggles: { at: 'head', build: (b) => { for (const s of [-1, 1]) b.at(s * 0.2, 0.05, 0.42, (q) => q.cyl(0, 0, 0, 0.18, 0.09, '#3a3c48', { n: 9, cap: { c: '#8ff0c8', em: 0.35, a: 0.6 } }), { rx: Math.PI / 2 }); b.at(0, 0.06, 0, (q) => q.lathe([[0.5, -0.05], [0.5, 0.05]], 10, { c: '#6b4126', ds: true }, { sz: 0.84 })); } },
  hardhat: { at: 'head', hat: true, build: (b) => b.at(0, 0.26, 0, (q) => q.lathe([[0.62, 0], [0.62, 0.04], [0.48, 0.05], [0.42, 0.23], [0.22, 0.35], [0, 0.37]], 10, '#f4c22b', { sz: 0.95 })).box(0, 0.5, 0, 0.1, 0.3, 0.8, '#ffd95c') },
  shield: { at: 'off', build: (b) => b.at(0, -0.36, 0.14, (q) => MODELS.shield.build(q), { s: 0.36 }) },
  book: { at: 'off', build: (b) => b.at(0, -0.34, 0.14, (q) => q.box(0, 0, 0, 0.34, 0.06, 0.44, '#b8322a').box(0, 0.045, 0, 0.3, 0.05, 0.4, '#f6edd6'), { rx: 0.3 }) },
  cape: { at: 'back', cloth: true, build: (b) => { const n = 5; for (let i = 0; i < n; i++) { const y0 = 0.54 - i * 0.2; const w = (k) => 0.3 + k * 0.055; const z = (k) => -0.27 - k * 0.07; b.quad([w(i + 1), y0 - 0.2, z(i + 1)], [-w(i + 1), y0 - 0.2, z(i + 1)], [-w(i), y0, z(i)], [w(i), y0, z(i)], { ...mat('#b8283a', 'cloth'), ds: true }); } } },
  wings: { at: 'back', flap: true, build: (b) => { for (const s of [-1, 1]) for (let i = 0; i < 6; i++) b.at(s * 0.14, 0.38, -0.3, (q) => q.extrude([[0, -0.06], [s * (0.62 + i * 0.1), -0.02 - i * 0.02], [s * (0.78 + i * 0.1), -0.16], [s * (0.5 + i * 0.07), -0.2], [0, -0.14]], 0.04, i % 2 ? '#fbf8ee' : '#e9e4d4'), { rz: s * (0.75 - i * 0.28), ry: s * 0.4 }); } },
  jetpack: { at: 'back', build: (b) => { for (const s of [-1, 1]) b.at(s * 0.17, 0.02, -0.42, (q) => q.lathe([[0.1, -0.1], [0.14, 0], [0.14, 0.44], [0, 0.6]], 8, ['#3a3c48', '#d2402f', '#f4f1e8'])); b.box(0, 0.26, -0.36, 0.3, 0.2, 0.1, '#8a90a0'); } },
  backpack: { at: 'back', build: (b) => b.box(0, 0.26, -0.42, 0.5, 0.56, 0.28, mat('#3f7a4a', 'cloth'), { top: 0.9 }).box(0, 0.16, -0.58, 0.34, 0.24, 0.08, '#2f6038').at(0, 0.6, -0.42, (q) => q.cyl(0, -0.28, 0, 0.1, 0.56, '#c9a05a', { n: 7 }), { rz: Math.PI / 2 }) },
  halo: { at: 'head', build: (b) => b.at(0, 0.72, 0, (q) => q.ring(0.34, 0.035, { c: '#ffe36a', em: 1 }, { n: 16, k: 4 })) },
};

// Våpen og ting i hånden: grepet sitter fast i hånden, og armene følger etter (se actor.js).
for (const [id, w] of Object.entries(WEAPONS)) GEAR3D[id] = { at: 'hand', ...w, holds: HOLDS[id] };

const cache = new Map();

/** Modellen til et utstyr: { at, mesh, … } */
export function getGear(id) {
  const g = GEAR3D[id];
  if (!g) return null;
  if (!cache.has(id)) cache.set(id, { id, ...g, mesh: model(g.build) });
  return cache.get(id);
}
