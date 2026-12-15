// Detaljerte rustninger og våpen (egne design). Platene bygges i lag: mørk drakt innerst, buede plater over,
// lister og nagler ytterst. Kroppen: hofta er y = 0, skuldrene y ≈ 0,5, halsen y ≈ 0,58, fram er +z.
import { rgb, mix } from './r3d.js';
import { mat } from './textures.js';

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;
const dark = (c, k = 0.35) => mix(rgb(c), [0, 0, 0], k);
const light = (c, k = 0.3) => mix(rgb(c), [255, 255, 255], k);
const metal = (c, spec = 0.7) => ({ ...mat(c, 'plate'), spec });
const BRASS = metal('#c8943c', 0.9);
const IRON = metal('#59616e', 0.75);

/** Nagler i en bue rundt kroppen. */
const rivets = (b, y, R, n, m, { sz = 0.82, from = -1.1, to = 1.1, r = 0.018 } = {}) => {
  for (let i = 0; i < n; i++) { const a = from + (i / (n - 1)) * (to - from); b.ball(sin(a) * R, y, cos(a) * R * sz, r, m, { n: 5, k: 3 }); }
};
/** Skjørt av overlappende plater eller tøystykker rundt hofta. */
const skirt = (b, { n, R, y, h, m, trim, from = 0, to = TAU, flare = 0.16, w = 1.15, sz = 0.84, cloth = false }) => {
  for (let i = 0; i < n; i++) {
    const a = from + ((i + 0.5) / n) * (to - from);
    const W = ((to - from) / n) * R * w;
    b.at(sin(a) * R, y, cos(a) * R * sz, (q) => {
      if (cloth) {
        // Tøy: brettet i to flater, litt ujevn kant
        const l = h * (0.92 + 0.12 * sin(i * 2.7));
        q.quad([-W / 2, -l, flare + 0.03], [0, -l - 0.02, flare - 0.03], [0, 0, 0.012], [-W / 2, 0, 0], { ...m, ds: true }, 1, 2);
        q.quad([0, -l - 0.02, flare - 0.03], [W / 2, -l + 0.02, flare + 0.03], [W / 2, 0, 0], [0, 0, 0.012], { ...m, ds: true }, 1, 2);
      } else q.at(0, 0, 0, (w2) => {
        w2.extrude([[-W / 2, 0], [-W / 2, -h * 0.72], [0, -h], [W / 2, -h * 0.72], [W / 2, 0]], 0.035, m);
        if (trim) w2.at(0, 0, 0.012, (e) => e.extrude([[-W / 2, -h * 0.64], [-W / 2, -h * 0.74], [0, -h * 1.02], [W / 2, -h * 0.74], [W / 2, -h * 0.64], [0, -h * 0.9]], 0.03, trim));
      }, { rx: -flare });
    }, { ry: a });
  }
};
/** Skulder: lag på lag med buede plater. */
const pauldron = (b, s, { r, m, trim, lames = 2, sy = 0.82 }) => {
  for (let i = lames; i >= 1; i--) b.at(s * 0.045, -0.045 * i - 0.05, 0, (q) => q.lathe([[r * (1.02 - i * 0.08), -0.075], [r * (1.04 - i * 0.06), 0.02], [r * 0.5, 0.06]], 10, i % 2 ? m : trim, { sz: 1.08 }), { rz: s * (0.16 + i * 0.1) });
  b.at(s * 0.05, 0.01, 0, (q) => {
    q.lathe([[r * 1.02, -0.05], [r * 1.03, 0.03], [r * 0.84, r * 0.52 * sy], [r * 0.45, r * 0.86 * sy], [0, r * 0.95 * sy]], 12, m, { sz: 1.08 });
    q.lathe([[r * 1.06, -0.062], [r * 1.09, -0.02], [r * 1.06, 0.022]], 12, trim, { sz: 1.08 });
  }, { rz: s * 0.16 });
};

export const ARMOR = {
  // Fyrvokteren: slank, lagdelt plate i dyp blå emalje med messinglister, rustrødt skjørt og en lykt i beltet
  keeper: {
    limb: (c) => ({ m: metal(dark(c, 0.15)), joint: '#1b1e2b', k: 1.1, shoe: metal(dark(c, 0.35)), hand: '#3a2a22' }),
    body(b, c) {
      const P = metal(c, 0.8);
      const D = metal(dark(c, 0.3));
      b.lathe([[0, -0.08], [0.27, -0.08], [0.3, 0.1], [0.27, 0.3], [0.2, 0.6], [0, 0.6]], 10, mat('#23263a', 'cloth'), { sz: 0.8 });
      b.lathe([[0.28, 0.09], [0.335, 0.2], [0.385, 0.35], [0.36, 0.47], [0.25, 0.575], [0.19, 0.58]], 14, P, { sz: 0.84, rep: 2 });
      b.lathe([[0.285, 0.07], [0.325, 0.085], [0.34, 0.13]], 14, BRASS, { sz: 0.85 });
      for (const [y, R] of [[0.02, 0.315], [-0.045, 0.335]]) b.lathe([[R - 0.02, y - 0.04], [R, y - 0.035], [R - 0.012, y + 0.05]], 12, D, { sz: 0.84 });
      // Brystet: en rygg i midten og bølgelinjer i messing
      b.at(0, 0.32, 0.318, (q) => q.extrude([[0, -0.2], [0.035, 0], [0.02, 0.17], [-0.02, 0.17], [-0.035, 0]], 0.04, BRASS), { rx: 0.06 });
      for (let k = 0; k < 3; k++) for (const s of [-1, 1]) b.rod([s * 0.05, 0.41 - k * 0.085, 0.322 - k * 0.002], [s * 0.2, 0.455 - k * 0.085, 0.272], 0.0105, BRASS, 4).rod([s * 0.2, 0.455 - k * 0.085, 0.272], [s * 0.29, 0.42 - k * 0.085, 0.2], 0.0105, BRASS, 4);
      // Halskrage
      b.lathe([[0.235, 0.545], [0.275, 0.56], [0.285, 0.64], [0.265, 0.64], [0.23, 0.56]], 14, [BRASS, P, BRASS, D], { sz: 0.9 });
      // Belte, lykt og skjørt
      b.lathe([[0.33, -0.1], [0.35, -0.09], [0.35, -0.03], [0.33, -0.02]], 12, '#5a3722', { sz: 0.86 }).box(0, -0.06, 0.305, 0.12, 0.1, 0.04, BRASS).box(0, -0.06, 0.328, 0.06, 0.05, 0.01, '#5a3722');
      skirt(b, { n: 5, R: 0.35, y: -0.08, h: 0.46, m: mat('#a8432a', 'cloth'), from: 0.95, to: TAU - 0.95, cloth: true, flare: 0.14 });
      skirt(b, { n: 4, R: 0.335, y: -0.07, h: 0.23, m: P, trim: BRASS, from: -1.15, to: 1.15, flare: 0.18 });
      b.at(0.36, -0.2, 0.14, (q) => {
        q.rod([0, 0.1, 0], [0, 0.17, 0], 0.012, IRON, 4).cyl(0, 0.07, 0, 0.06, 0.03, BRASS, { n: 7, r2: 0.03 }).cyl(0, -0.08, 0, 0.058, 0.025, BRASS, { n: 7 }).cyl(0, -0.055, 0, 0.042, 0.125, { c: '#ffc65a', em: 1 }, { n: 7 });
        for (let i = 0; i < 4; i++) q.rod([sin(i * 1.57) * 0.052, -0.06, cos(i * 1.57) * 0.052], [sin(i * 1.57) * 0.052, 0.07, cos(i * 1.57) * 0.052], 0.007, IRON, 3);
      });
    },
    shoulder: (b, c, s) => pauldron(b, s, { r: 0.185, m: metal(c, 0.8), trim: BRASS, lames: 3 }),
    fore(b, c) {
      b.lathe([[0.098, -0.2], [0.112, -0.17], [0.122, -0.02], [0.108, 0.02]], 9, metal(c, 0.8)).lathe([[0.104, -0.215], [0.12, -0.2], [0.112, -0.175]], 9, BRASS).ball(0, 0.005, -0.055, 0.07, BRASS, { n: 7, k: 4, sz: 0.7 });
    },
    thigh: (b, c) => b.box(0, -0.1, 0.075, 0.2, 0.24, 0.1, metal(c, 0.8), { top: 1.05, topZ: 0.8 }),
    shin(b, c) {
      b.box(0, -0.07, 0.075, 0.2, 0.2, 0.1, metal(c, 0.8), { top: 1.12 }).at(0, 0.04, 0.1, (q) => q.lathe([[0.1, -0.05], [0.085, 0.04], [0, 0.09]], 7, BRASS, { sz: 0.7 })).rod([0, -0.16, 0.13], [0, 0.02, 0.135], 0.011, BRASS, 4);
    },
  },
  // Vrakherren: en svær dykkerrustning av irret kobber, klinket og overgrodd, med tare over skuldrene
  wrecker: {
    limb: () => ({ m: metal('#3c7f73', 0.5), joint: '#1d2624', k: 1.4, shoe: metal('#7d4a2c', 0.7), hand: metal('#4b5560', 0.7) }),
    body(b) {
      const CU = metal('#469184', 0.55);
      const OLD = metal('#2f675e', 0.45);
      const RUST = metal('#a85f34', 0.8);
      b.lathe([[0, -0.16], [0.34, -0.16], [0.4, 0.04], [0.36, 0.3], [0.2, 0.62], [0, 0.62]], 10, '#1f2a2a', { sz: 0.86 });
      // Tønneformet bryst av klinkede ringer
      const ring = (y0, y1, r0, r1, m) => b.lathe([[r0 - 0.03, y0 - 0.012], [r0, y0], [(r0 + r1) / 2 + 0.022, (y0 + y1) / 2], [r1, y1], [r1 - 0.04, y1 + 0.012]], 14, m, { sz: 0.9 });
      ring(-0.1, 0.06, 0.42, 0.455, OLD);
      ring(0.05, 0.22, 0.455, 0.49, CU);
      ring(0.21, 0.39, 0.495, 0.485, CU);
      b.lathe([[0.49, 0.38], [0.47, 0.47], [0.36, 0.57], [0.27, 0.6], [0.2, 0.6]], 14, CU, { sz: 0.9 });
      for (const [y, r] of [[0.055, 0.47], [0.215, 0.507], [0.385, 0.5]]) { b.lathe([[r - 0.02, y - 0.022], [r + 0.008, y - 0.012], [r + 0.008, y + 0.012], [r - 0.02, y + 0.022]], 14, RUST, { sz: 0.9 }); rivets(b, y, r + 0.014, 13, metal('#e0a060', 1), { sz: 0.9, from: -1.5, to: 1.5 }); }
      // Koøye i brystet med sprukket glass
      b.at(0.02, 0.3, 0.43, (q) => {
        q.cyl(0, 0, 0, 0.155, 0.05, RUST, { n: 12 }).cyl(0, 0.04, 0, 0.118, 0.018, { c: '#12302e', spec: 1 }, { n: 12 });
        for (let i = 0; i < 8; i++) q.ball(sin((i / 8) * TAU) * 0.135, 0.05, cos((i / 8) * TAU) * 0.135, 0.017, metal('#e0a060', 1), { n: 5, k: 3 });
        for (const [x, z] of [[0.07, 0.06], [-0.08, 0.02], [0.02, -0.09], [-0.03, 0.08]]) q.rod([0, 0.06, 0], [x, 0.06, z], 0.005, '#8fe0cc', 3);
      }, { rx: Math.PI / 2 });
      // Krage som en dykkerhjelm-ring
      b.at(0, 0.585, 0, (q) => q.ring(0.31, 0.062, RUST, { n: 14, k: 6 }));
      for (let i = 0; i < 6; i++) b.at(sin((i / 6) * TAU + 0.5) * 0.36, 0.6, cos((i / 6) * TAU + 0.5) * 0.34, (q) => q.cyl(0, -0.03, 0, 0.03, 0.07, IRON, { n: 6 }));
      // Rur
      for (const [a, y, s] of [[-0.9, 0.12, 1], [-0.75, 0.05, 0.7], [-1.05, 0.03, 0.8], [1.1, 0.33, 0.9], [1.25, 0.26, 0.7], [2.4, 0.2, 1.1], [2.7, 0.1, 0.8], [-2.3, 0.3, 1]]) b.at(sin(a) * 0.49, y, cos(a) * 0.44, (q) => q.lathe([[0.055, 0], [0.03, 0.055], [0.018, 0.04], [0, 0.03]], 6, ['#cfc8b4', '#8a8270', '#2a2622']), { rx: Math.PI / 2, ry: a, s });
      // Tau og kjetting om livet
      for (const y of [-0.09, -0.135]) b.at(0, y, 0, (q) => q.ring(0.415, 0.03, mat('#b39a68', 'bark'), { n: 16, k: 5 }), { rx: 0.04 });
      for (let i = 0; i < 7; i++) b.at(-0.3 + i * 0.07, -0.16 - sin((i / 6) * Math.PI) * 0.11, 0.39 - Math.abs(i - 3) * 0.02, (q) => q.ring(0.034, 0.011, IRON, { n: 7, k: 4 }), { rx: i % 2 ? Math.PI / 2 : 0.3, ry: i % 2 ? 0 : 1.2 });
      skirt(b, { n: 9, R: 0.4, y: -0.13, h: 0.27, m: OLD, trim: RUST, flare: 0.2, sz: 0.88 });
      // Tare over skuldrene og ryggen
      for (let i = 0; i < 17; i++) {
        const a = 1.15 + (i / 16) * (TAU - 2.3);
        const l = 0.42 + 0.26 * Math.abs(sin(i * 2.3));
        const w = 0.07;
        const c = ['#3f5a2c', '#56702f', '#2e4628'][i % 3];
        b.at(sin(a) * 0.33, 0.6, cos(a) * 0.31, (q) => {
          q.quad([-w, -l * 0.42, 0.2], [w, -l * 0.42, 0.2], [w * 0.7, 0.02, 0], [-w * 0.7, 0.02, 0], { c, ds: true });
          q.tri([-w, -l * 0.42, 0.2], [0.03 * sin(i), -l, 0.2 + 0.03 * cos(i)], [w, -l * 0.42, 0.2], { c: dark(c, 0.2), ds: true });
        }, { ry: a });
      }
    },
    shoulder(b, c, s) {
      if (s > 0) {
        pauldron(b, s, { r: 0.25, m: metal('#469184', 0.55), trim: metal('#a85f34', 0.8), lames: 2, sy: 0.95 });
        for (let i = 0; i < 7; i++) b.ball(s * 0.05 + sin((i / 7) * TAU) * 0.262, 0, cos((i / 7) * TAU) * 0.28, 0.02, metal('#e0a060', 1), { n: 5, k: 3 });
      } else {
        // Den andre skulderen er lappet med planker fra et skrog
        for (let i = 0; i < 3; i++) b.at(s * (0.05 + i * 0.05), 0.12 - i * 0.1, 0, (q) => q.box(0, 0, 0, 0.3, 0.055, 0.5 - i * 0.05, mat(['#7a5636', '#694829', '#5a3d24'][i], 'planks')).box(s * 0.1, 0.034, 0.15, 0.04, 0.02, 0.04, IRON).box(s * 0.1, 0.034, -0.15, 0.04, 0.02, 0.04, IRON), { rz: s * (0.2 + i * 0.3) });
      }
    },
    fore(b) {
      b.lathe([[0.12, -0.2], [0.16, -0.18], [0.165, -0.03], [0.13, 0.02]], 9, metal('#469184', 0.55)).lathe([[0.15, -0.205], [0.175, -0.19], [0.168, -0.16]], 9, metal('#a85f34', 0.8)).lathe([[0.158, -0.045], [0.176, -0.03], [0.15, 0]], 9, metal('#a85f34', 0.8));
    },
    thigh: (b) => b.box(0, -0.09, 0.07, 0.28, 0.24, 0.16, metal('#2f675e', 0.45), { top: 1.05, topZ: 0.8 }),
    shin(b) {
      b.lathe([[0.16, -0.16], [0.165, -0.02], [0.14, 0.03]], 8, metal('#469184', 0.55)).at(0, 0.03, 0.12, (q) => q.lathe([[0.1, -0.06], [0.09, 0.03], [0, 0.08]], 7, metal('#a85f34', 0.8), { sz: 0.7 }));
    },
  },
  // Kraftdrakt: glatte skall over en mørk drakt, med smale lysstriper
  mech: {
    limb: (c) => ({ m: mat('#2b2f3b', 'cloth'), joint: '#191b23', k: 1.16, shoe: metal(c), hand: '#23262f' }),
    body(b, c) {
      const P = metal(c, 0.75);
      const W = metal('#d7dce4', 0.7);
      const L = { c: '#8feaff', em: 1 };
      b.lathe([[0, -0.08], [0.28, -0.08], [0.29, 0.12], [0.3, 0.3], [0.19, 0.6], [0, 0.6]], 12, mat('#2b2f3b', 'cloth'), { sz: 0.82 });
      b.lathe([[0.3, 0.2], [0.4, 0.28], [0.43, 0.38], [0.38, 0.49], [0.26, 0.58], [0.2, 0.58]], 14, P, { sz: 0.86 });
      for (const s of [-1, 1]) b.at(s * 0.16, 0.36, 0.3, (q) => q.extrude([[-0.11, -0.12], [0.1, -0.08], [0.12, 0.08], [-0.02, 0.13], [-0.12, 0.08]].map(([x, y]) => [x * s, y]), 0.07, W), { ry: s * 0.42, rx: -0.08 });
      b.box(0, 0.36, 0.345, 0.035, 0.2, 0.05, '#1b1e28').box(0, 0.36, 0.372, 0.014, 0.16, 0.01, L);
      for (let i = 0; i < 3; i++) b.lathe([[0.27, 0.0 + i * 0.065], [0.31, 0.012 + i * 0.065], [0.31, 0.045 + i * 0.065], [0.28, 0.06 + i * 0.065]], 12, i % 2 ? W : metal('#4a5060'), { sz: 0.84 });
      b.lathe([[0.3, -0.1], [0.345, -0.09], [0.345, -0.03], [0.3, -0.01]], 12, metal('#3a3f4d'), { sz: 0.86 }).box(0, -0.06, 0.3, 0.13, 0.09, 0.05, W);
      skirt(b, { n: 6, R: 0.33, y: -0.07, h: 0.2, m: P, from: -1.9, to: 1.9, flare: 0.22 });
      b.at(0, 0.56, 0, (q) => q.lathe([[0.22, 0], [0.29, 0.01], [0.3, 0.07], [0.26, 0.07], [0.23, 0.01]], 14, [P, W, P, '#1b1e28']));
      // Ryggen: smal pakke med to dyser
      b.box(0, 0.32, -0.36, 0.36, 0.36, 0.16, W, { top: 0.82 }).box(0, 0.32, -0.45, 0.05, 0.26, 0.02, L);
      for (const s of [-1, 1]) b.at(s * 0.19, 0.16, -0.38, (q) => q.lathe([[0.05, -0.12], [0.075, -0.06], [0.07, 0.16], [0, 0.24]], 9, [metal('#3a3f4d'), P, P]));
    },
    shoulder(b, c, s) {
      pauldron(b, s, { r: 0.19, m: metal(c, 0.75), trim: metal('#d7dce4', 0.7), lames: 1 });
      b.at(s * 0.05, 0.02, 0, (q) => q.lathe([[0.19, 0.035], [0.194, 0.045], [0.183, 0.055]], 12, { c: '#8feaff', em: 0.9 }, { sz: 1.08 }), { rz: s * 0.16 });
    },
    fore: (b, c) => b.lathe([[0.1, -0.2], [0.13, -0.17], [0.125, -0.04], [0.1, 0.01]], 9, metal(c, 0.75)).box(0, -0.1, 0.122, 0.03, 0.1, 0.02, { c: '#8feaff', em: 1 }),
    thigh: (b, c) => b.box(0, -0.1, 0.07, 0.2, 0.22, 0.12, metal(c, 0.75), { top: 1.08, topZ: 0.8 }),
    shin: (b, c) => b.box(0, -0.07, 0.07, 0.2, 0.2, 0.12, metal(c, 0.75), { top: 1.14 }).ball(0, 0.03, 0.1, 0.085, metal('#d7dce4', 0.7), { n: 8, k: 5, sz: 0.7 }),
  },
};

// ------------------------------------------------------------------ japanske drakter, tidlig 1600-tall
const SILK = (c, o) => ({ ...mat(c, 'cloth'), ...o });
/** Kimono: kropp, kryssede krager, belte og vide bukser (hakama) sammen med thigh/shin under. */
const kimono = (b, { main, under, sash, trim, hakama }) => {
  b.lathe([[0, -0.1], [0.3, -0.1], [0.33, 0.12], [0.36, 0.34], [0.27, 0.54], [0.17, 0.6], [0, 0.6]], 12, SILK(main), { sz: 0.8, rep: 2 });
  for (const [c, w, z, k] of [[under, 0.062, 0.268, 0.016], [trim, 0.07, 0.282, 0]]) for (const s of [1, -1]) b.at(s * 0.1, 0.36, z - (s < 0 ? 0.01 : 0), (q) => q.box(0, 0, 0, w, 0.5, 0.035, SILK(c)), { rz: s * 0.46, rx: -0.2 + k });
  b.lathe([[0.31, -0.06], [0.335, -0.04], [0.34, 0.08], [0.32, 0.1]], 12, SILK(sash), { sz: 0.84 });
  b.box(0.05, 0.02, 0.29, 0.13, 0.1, 0.06, SILK(sash)).at(0.1, -0.12, 0.3, (q) => q.box(0, 0, 0, 0.05, 0.24, 0.025, SILK(sash)), { rz: 0.14 }).at(0.01, -0.11, 0.3, (q) => q.box(0, 0, 0, 0.05, 0.2, 0.025, SILK(sash)), { rz: -0.1 });
  skirt(b, { n: 8, R: 0.3, y: -0.05, h: 0.2, m: SILK(hakama), cloth: true, flare: 0.07, sz: 0.86 });
};
const hakamaLeg = (c) => ({
  thigh: (b) => b.lathe([[0.17, -0.3], [0.165, -0.12], [0.14, 0.04]], 9, SILK(c, { ds: true })),
  shin(b, short) {
    b.lathe([[short ? 0.15 : 0.215, short ? -0.06 : -0.19], [0.17, 0.02], [0.15, 0.05]], 9, SILK(c, { ds: true }));
    for (let i = 0; i < 4; i++) b.at(0, -0.02, 0, (q) => q.box(0, -0.06, 0.17, 0.012, 0.16, 0.01, SILK(dark(c, 0.3))), { ry: -0.7 + i * 0.45 });
    if (short) b.lathe([[0.095, -0.17], [0.11, -0.06]], 8, SILK('#8a7f6c'));
    b.box(0, -0.245, 0.055, 0.2, 0.035, 0.36, mat('#c2a264', 'bark')).rod([0, -0.2, 0.2], [0.08, -0.15, 0.02], 0.013, '#8d6f3c', 4).rod([0, -0.2, 0.2], [-0.08, -0.15, 0.02], 0.013, '#8d6f3c', 4);
  },
});
const sleeve = (c, l) => (b) => b.lathe([[0.2, -l], [0.185, -0.12], [0.12, 0.02]], 9, SILK(c, { ds: true }), { sz: 0.8 });

/** Krum klinge med parerskive og tvunnet skjefte. */
const blade = (b, L, hilt, wrap) => {
  const N = 8;
  const e = [];
  const P = (i, w) => { const u = i / N; return [-0.07 * L * u * u + w, 0.12 + u * L]; };
  for (let i = 0; i <= N; i++) e.push(P(i, i === N ? -0.01 : 0.03));
  for (let i = N; i >= 0; i--) e.push(P(i, -0.024));
  b.extrude(e, 0.02, metal('#dfe7ef', 1), metal('#f6fafe', 1));
  b.cyl(0, 0.09, 0, 0.072, 0.02, metal('#2f2a2a', 0.8), { n: 12 }).cyl(0, 0.11, 0, 0.032, 0.03, BRASS, { n: 8 }).cyl(0, 0.1 - hilt, 0, 0.03, hilt, SILK(wrap), { n: 8 });
  for (let i = 0; i < hilt / 0.06 - 1; i++) b.at(0, 0.13 - hilt + i * 0.058, 0, (q) => q.box(0, 0, 0, 0.042, 0.03, 0.064, SILK('#e6dcc4')), { rx: 0.78 });
};

Object.assign(ARMOR, {
  // Ferjemannen: kort, slitt jakke, bare legger
  boatman: {
    limb: (c, skin) => ({ m: skin, joint: skin, k: 1, shoe: skin, hand: skin }),
    body: (b) => kimono(b, { main: '#7b6a55', under: '#cfc4ac', sash: '#3c3a40', trim: '#5d4f3f', hakama: '#6a5c4a' }),
    shoulder: (b, c, s) => sleeve('#7b6a55', 0.22)(b, s),
    thigh: hakamaLeg('#6a5c4a').thigh,
  },
  // Den vandrende sverdmannen: slitt blågrå kimono, lappet, med ermene bundet opp
  ronin: {
    limb: (c, skin) => ({ m: skin, joint: skin, k: 1.02, shoe: skin, hand: skin }),
    body(b) {
      kimono(b, { main: '#44506a', under: '#b8ab92', sash: '#6f4a32', trim: '#2f3950', hakama: '#55503f' });
      for (const [x, y, z, a] of [[0.2, 0.2, 0.275, 0.2], [-0.22, 0.12, 0.262, -0.15]]) b.at(x, y, z, (q) => q.box(0, 0, 0, 0.1, 0.09, 0.02, SILK('#6a6f7c')), { ry: x * 1.5, rz: a });
      // Båndet som holder ermene unna, krysset over ryggen
      for (const s of [-1, 1]) b.rod([s * 0.3, 0.52, 0.1], [s * 0.34, 0.3, 0.0], 0.024, SILK('#d9cdb2'), 5).rod([s * 0.3, 0.54, -0.2], [-s * 0.24, 0.16, -0.34], 0.024, SILK('#d9cdb2'), 5);
    },
    shoulder: (b, c, s) => sleeve('#44506a', 0.2)(b, s),
    fore: (b) => b.lathe([[0.1, -0.2], [0.102, -0.1]], 8, SILK('#8a7f6c')),
    thigh: hakamaLeg('#55503f').thigh,
    shin: (b) => hakamaLeg('#55503f').shin(b, true),
  },
  // Sverdmesteren: lys silke, skarlagenrød ermeløs kappe og lærbrune bukser
  swordsman: {
    limb: (c, skin) => ({ m: SILK('#e9e1cf'), joint: skin, k: 1.04, shoe: '#ece6d8', hand: skin }),
    body(b) {
      kimono(b, { main: '#e9e1cf', under: '#ffffff', sash: '#3a2a3c', trim: '#cbbf9f', hakama: '#8a6442' });
      const RED = SILK('#b3242c', { ds: true });
      // Kappen: åpen foran, stive skuldre, gullkant
      for (const s of [-1, 1]) {
        b.quad(...(s > 0 ? [[0.13, -0.3, 0.33], [0.37, -0.3, 0.14], [0.39, 0.5, 0.12], [0.13, 0.57, 0.23]] : [[-0.37, -0.3, 0.14], [-0.13, -0.3, 0.33], [-0.13, 0.57, 0.23], [-0.39, 0.5, 0.12]]), RED, 1, 2);
        b.quad(...(s > 0 ? [[0.37, -0.3, 0.14], [0.34, -0.34, -0.37], [0.36, 0.5, -0.3], [0.39, 0.5, 0.12]] : [[-0.34, -0.34, -0.37], [-0.37, -0.3, 0.14], [-0.39, 0.5, 0.12], [-0.36, 0.5, -0.3]]), RED, 1, 2);
        b.box(s * 0.31, 0.545, -0.06, 0.34, 0.035, 0.5, SILK('#b3242c'), { top: 0.9 });
        b.rod([s * 0.13, -0.3, 0.337], [s * 0.13, 0.57, 0.237], 0.014, metal('#d9a94e', 0.9), 5).rod([s * 0.13, -0.3, 0.337], [s * 0.37, -0.3, 0.147], 0.012, metal('#d9a94e', 0.9), 5);
      }
      b.quad([-0.34, -0.34, -0.37], [0.34, -0.34, -0.37], [0.36, 0.5, -0.3], [-0.36, 0.5, -0.3], RED, 2, 2);
      // Et svaleformet merke på ryggen
      b.at(0, 0.2, -0.345, (q) => q.extrude([[0, -0.05], [0.16, 0.08], [0.05, 0.03], [0.05, -0.12], [0, -0.06], [-0.05, -0.12], [-0.05, 0.03], [-0.16, 0.08]], 0.02, metal('#e2bd6a', 0.8)), { ry: Math.PI, rx: 0.06 });
    },
    shoulder: (b, c, s) => sleeve('#e9e1cf', 0.27)(b, s),
    fore: (b) => b.lathe([[0.19, -0.16], [0.15, 0.02]], 9, SILK('#e9e1cf', { ds: true }), { sz: 0.7 }),
    thigh: hakamaLeg('#8a6442').thigh,
    shin: (b) => hakamaLeg('#8a6442').shin(b, false),
  },
});

// ------------------------------------------------------------------ våpen
// Grepet er i (0, 0, 0) og våpenet peker langs +y, med eggen mot +x. len: tuppen, two: hvor den andre hånden holder.

const WOOD = mat('#6e4a2e', 'bark');
const STEEL = metal('#c9d2dc', 1);

export const WEAPONS = {
  sword: { len: 1.02, two: 0, build: (b) => b.extrude([[-0.052, 0.12], [0.052, 0.12], [0.047, 0.86], [0, 1.02], [-0.047, 0.86]], 0.026, STEEL).box(0, 0.46, 0, 0.016, 0.62, 0.04, metal('#8e99a6', 1)).box(0, 0.1, 0, 0.3, 0.045, 0.06, BRASS).cyl(0, -0.1, 0, 0.026, 0.19, mat('#5a3722', 'cloth'), { n: 6 }).ball(0, -0.13, 0, 0.042, BRASS, { n: 6, k: 4 }) },
  axe: { len: 0.95, two: 0.34, build: (b) => b.rod([0, -0.3, 0], [0, 0.96, 0], 0.027, WOOD, 6).at(0, 0.74, 0, (q) => q.extrude([[0.02, -0.1], [0.2, -0.2], [0.31, -0.24], [0.36, 0], [0.31, 0.24], [0.2, 0.2], [0.02, 0.1]], 0.04, STEEL).box(-0.05, 0, 0, 0.12, 0.14, 0.07, IRON)).cyl(0, 0.93, 0, 0.035, 0.05, BRASS, { n: 6 }) },
  spear: { len: 1.5, two: 0.42, build: (b) => b.rod([0, -0.72, 0], [0, 1.2, 0], 0.024, WOOD, 6).at(0, 1.18, 0, (q) => q.extrude([[-0.02, 0], [-0.075, 0.08], [0, 0.34], [0.075, 0.08], [0.02, 0]], 0.03, STEEL)).cyl(0, 1.12, 0, 0.034, 0.07, BRASS, { n: 6 }) },
  staff: { len: 1.2, two: 0, light: [0.4, 0.8, 1], build: (b) => { b.rod([0, -0.72, 0], [0, 1, 0], 0.032, mat('#6b4126', 'bark'), 6).ball(0, 1.11, 0, 0.105, { c: '#7fe0ff', em: 1 }, { n: 8, k: 6 }); for (let i = 0; i < 4; i++) { const a = i * 1.57; b.rod([0, 0.96, 0], [sin(a) * 0.12, 1.06, cos(a) * 0.12], 0.02, '#5a3722', 4).rod([sin(a) * 0.12, 1.06, cos(a) * 0.12], [sin(a) * 0.07, 1.22, cos(a) * 0.07], 0.016, '#5a3722', 4); } } },
  club: { len: 0.8, two: 0, build: (b) => b.lathe([[0.03, -0.12], [0.045, 0.2], [0.12, 0.58], [0.1, 0.74], [0, 0.8]], 8, mat('#8a5a34', 'bark')) },
  torch: { len: 0.6, two: 0, light: [1, 0.6, 0.25], build: (b) => b.cyl(0, -0.2, 0, 0.04, 0.66, mat('#7a4f30', 'bark'), { n: 6, r2: 0.055 }).cyl(0, 0.42, 0, 0.085, 0.12, '#3a2a24', { n: 7 }) },
  umbrella: { len: 1.6, two: 0, build: (b) => { b.rod([0, -0.16, 0], [0, 1.58, 0], 0.02, '#4a3020', 5).ball(0, -0.18, 0, 0.035, '#8a5630', { n: 5, k: 3 }); for (let i = 0; i < 10; i++) { const p = (k, R, y) => [sin((k / 10) * TAU) * R, y, cos((k / 10) * TAU) * R]; const m = { c: i % 2 ? '#ffd23a' : '#e8622c', ds: true }; b.tri([0, 1.56, 0], p(i, 0.62, 1.42), p(i + 1, 0.62, 1.42), m).quad(p(i, 1.1, 1.12), p(i + 1, 1.1, 1.12), p(i + 1, 0.62, 1.42), p(i, 0.62, 1.42), m); } } },
  blaster: { len: 0.72, two: 0.33, build: (b) => {
    b.box(0.02, 0.2, 0, 0.13, 0.5, 0.1, metal('#39404e')).box(-0.065, 0.12, 0, 0.06, 0.2, 0.07, '#22252e').box(0, -0.06, 0, 0.07, 0.14, 0.06, '#22252e');
    b.box(0.1, 0.2, 0, 0.04, 0.3, 0.05, metal('#8a94a4')).cyl(0.02, 0.44, 0, 0.045, 0.2, metal('#8a94a4'), { n: 8 }).cyl(0.02, 0.62, 0, 0.055, 0.07, metal('#39404e'), { n: 8 }).cyl(0.02, 0.69, 0, 0.032, 0.012, { c: '#8feaff', em: 1 }, { n: 8 });
    for (let i = 0; i < 3; i++) b.box(0.02, 0.12 + i * 0.1, 0.054, 0.08, 0.04, 0.01, { c: '#8feaff', em: 0.9 });
  } },
  // Langsverdet: smalt, svakt krummet, nesten like langt som mannen er høy
  nodachi: { len: 1.62, two: -0.2, trail: [226, 240, 255], build: (b) => {
    const N = 10;
    const P = (i, w) => { const u = i / N; return [-0.17 * (u * u) + w, 0.13 + u * 1.49]; };
    const edge = [];
    for (let i = 0; i <= N; i++) edge.push(P(i, i === N ? -0.01 : 0.032));
    for (let i = N; i >= 0; i--) edge.push(P(i, -0.026));
    b.extrude(edge, 0.02, metal('#dfe7ef', 1), metal('#f6fafe', 1));
    b.cyl(0, 0.1, 0, 0.078, 0.02, metal('#2f2a2a', 0.8), { n: 12 }).cyl(0, 0.12, 0, 0.034, 0.035, BRASS, { n: 8 });
    b.cyl(0, -0.34, 0, 0.031, 0.44, SILK('#26304a'), { n: 8 });
    for (let i = 0; i < 7; i++) b.at(0, -0.3 + i * 0.058, 0, (q) => q.box(0, 0, 0, 0.044, 0.03, 0.066, SILK('#e6dcc4')), { ry: 0, rx: 0.78 });
    b.cyl(0, -0.36, 0, 0.037, 0.03, BRASS, { n: 8 });
  } },
  // Vanlig katana og den korte wakizashien, som ble båret sammen
  katana: { len: 1.2, second: 'wakizashi', trail: [226, 240, 255], build: (b) => blade(b, 1.08, 0.3, '#26304a') },
  wakizashi: { len: 0.8, trail: [226, 240, 255], build: (b) => blade(b, 0.7, 0.22, '#5a2430') },
  // Ferjemannens lange åre
  scull: { len: 2.1, two: -0.42, build: (b) => { b.cyl(0, -0.6, 0, 0.034, 2.2, mat('#6b4a30', 'planks'), { n: 7 }).box(0, 1.85, 0, 0.2, 0.7, 0.035, mat('#5c3f28', 'planks'), { top: 0.8 }); } },
  // Tresverdet: grovt tilskåret av en åre, med litt av åreblad igjen mot tuppen
  oarsword: { len: 1.66, two: -0.2, trail: [224, 190, 138], build: (b) => {
    const O = mat('#9a7046', 'planks');
    const N = 9;
    const P = (i, s) => { const u = i / N; const w = 0.034 + 0.034 * u + (u > 0.55 ? 0.022 * sin((u - 0.55) * 7) : 0); return [-0.09 * u * u + s * w, 0.06 + u * 1.6]; };
    const e = [];
    for (let i = 0; i <= N; i++) e.push(P(i, 1));
    for (let i = N; i >= 0; i--) e.push(P(i, -1));
    b.extrude(e, 0.062, O, mat('#c49a66', 'planks'));
    b.cyl(0, -0.36, 0, 0.034, 0.46, mat('#82592f', 'bark'), { n: 7 });
    for (let i = 0; i < 4; i++) b.cyl(0, -0.3 + i * 0.1, 0, 0.039, 0.03, SILK('#cbb994'), { n: 7 });
  } },
  // Lyktglaiven: et langt skaft med halvmåneblad rundt et stykke glødende fyrglass
  glaive: { len: 1.5, two: 0.44, light: [1, 0.72, 0.3], trail: [255, 205, 120], build: (b) => {
    b.rod([0, -0.62, 0], [0, 1.04, 0], 0.026, WOOD, 7);
    for (const y of [-0.6, -0.14, 0.62, 0.96]) b.cyl(0, y, 0, 0.037, 0.05, BRASS, { n: 7 });
    b.cone(0, -0.6, 0, 0.032, -0.12, BRASS, 6);
    b.at(0, 1.02, 0, (q) => {
      q.extrude([[-0.03, -0.02], [0.05, 0.0], [0.17, 0.1], [0.215, 0.26], [0.16, 0.43], [0.02, 0.56], [0.085, 0.38], [0.095, 0.25], [0.05, 0.13], [-0.03, 0.08]], 0.034, STEEL, metal('#eef4fa', 1));
      q.extrude([[-0.03, 0.02], [-0.1, 0.06], [-0.15, 0.17], [-0.085, 0.13], [-0.03, 0.1]], 0.03, BRASS);
      q.ball(0.015, 0.235, 0, 0.066, { c: '#ffbe4a', em: 1 }, { n: 9, k: 7 });
      q.at(0.015, 0.235, 0, (w) => w.ring(0.072, 0.011, BRASS, { n: 12, k: 4 })).at(0.015, 0.235, 0, (w) => w.ring(0.072, 0.011, BRASS, { n: 12, k: 4 }), { rx: Math.PI / 2 });
    });
    for (let i = 0; i < 3; i++) b.at(-0.03, 0.94, 0, (q) => q.quad([-0.025, -0.3 - i * 0.03, 0], [0.02, -0.3, 0], [0.012, 0, 0], [-0.012, 0, 0], { c: '#a8432a', ds: true }), { rz: 0.25 + i * 0.16, ry: i * 0.8 });
  } },
  // Ankeret: et helt skipsanker på skaft, med kjettingstubb
  anchor: { len: 1.3, two: 0.46, trail: [150, 220, 205], build: (b) => {
    const R = metal('#5d6f70', 0.6);
    b.rod([0, -0.44, 0], [0, 1.22, 0], 0.044, R, 8).at(0, -0.5, 0, (q) => q.ring(0.075, 0.018, IRON, { n: 10, k: 5 }), { rx: Math.PI / 2 });
    b.box(0, 0.72, 0, 0.07, 0.07, 0.5, WOOD).box(0, 0.72, 0.19, 0.09, 0.09, 0.04, IRON).box(0, 0.72, -0.19, 0.09, 0.09, 0.04, IRON);
    const arc = [];
    const N = 8;
    for (let i = 0; i <= N; i++) { const a = -1.15 + (i / N) * 2.3; arc.push([sin(a) * 0.43, 0.86 + cos(a) * 0.43]); }
    for (let i = N; i >= 0; i--) { const a = -1.15 + (i / N) * 2.3; const r = 0.36 - 0.07 * cos(a); arc.push([sin(a) * r, 0.86 + cos(a) * r]); }
    b.extrude(arc, 0.1, R);
    for (const s of [-1, 1]) b.at(s * 0.4, 1.02, 0, (q) => q.extrude([[-0.1, 0.06], [0.07, 0.04], [0.045, -0.22], [-0.03, -0.07]].map(([x, y]) => [x * s, y]), 0.2, R), { rz: s * 0.12 });
    b.ball(0, 1.27, 0, 0.065, R, { n: 8, k: 5 });
    for (let i = 0; i < 4; i++) b.at(0.02 * i, -0.6 - i * 0.075, 0, (q) => q.ring(0.034, 0.012, IRON, { n: 7, k: 4 }), { rx: i % 2 ? Math.PI / 2 : Math.PI / 2, rz: i % 2 ? 1.4 : 0 });
    for (const [x, y, z] of [[0.3, 1.12, 0.05], [-0.22, 1.2, 0.05], [0.05, 0.98, 0.05], [-0.36, 1.05, 0.055]]) b.at(x, y, z, (q) => q.lathe([[0.04, 0], [0.022, 0.04], [0, 0.02]], 6, ['#cfc8b4', '#2a2622']), { rx: Math.PI / 2 });
  } },
};

// Hvordan hvert våpen holdes når figuren bare står og snakker (rest) og når han hever det (up).
// g: hånden, d: retningen våpenet peker (i overkroppens rom). Den andre hånden følger skaftet når `two` er satt.
const H = (g, d, two) => ({ g, d, ...(two === undefined ? {} : { two }) });
export const HOLDS = {
  sword: { rest: H([0.44, 0.02, 0.2], [0.22, -0.34, 0.91]), up: H([0.42, 0.5, 0.28], [0.2, 0.95, 0.2]) },
  axe: { rest: H([0.28, 0.02, 0.3], [-0.72, 0.6, 0.32]), up: H([0.36, 0.42, 0.28], [-0.15, 0.95, 0.1], 0) },
  spear: { rest: H([0.5, 0.1, 0.2], [0.03, 1, 0.04], 0), up: H([0.46, 0.4, 0.26], [0.12, 0.98, 0.14], 0) },
  staff: { rest: H([0.5, 0.1, 0.2], [0.03, 1, 0.04]), up: H([0.46, 0.45, 0.28], [0.1, 0.98, 0.16]) },
  club: { rest: H([0.42, 0.04, 0.2], [0.35, 0.75, 0.2]), up: H([0.42, 0.5, 0.2], [0.3, 0.95, 0]) },
  torch: { rest: H([0.44, 0.24, 0.3], [0.16, 0.96, 0.2]), up: H([0.42, 0.52, 0.28], [0.1, 0.98, 0.16]) },
  umbrella: { rest: H([0.46, 0.2, 0.2], [-0.2, 0.97, -0.08]), up: H([0.46, 0.3, 0.2], [-0.2, 0.97, -0.08]) },
  blaster: { rest: H([0.24, 0.02, 0.3], [-0.78, 0.4, 0.42]), up: H([0.28, 0.3, 0.3], [-0.12, 0.06, 0.99]) },
  nodachi: { rest: H([0.4, 0.06, 0.22], [0.5, -0.12, 0.86], 0), up: H([0.24, 0.3, 0.36], [0.1, 0.86, 0.5]) },
  katana: { rest: H([0.44, 0.02, 0.24], [0.3, -0.3, 0.9]), up: H([0.42, 0.42, 0.3], [0.25, 0.9, 0.3]) },
  wakizashi: { rest: H([0.44, 0.02, 0.24], [0.3, -0.3, 0.9]), up: H([0.42, 0.42, 0.3], [0.25, 0.9, 0.3]) },
  scull: { rest: H([0.4, -0.02, 0.36], [0.62, -0.7, -0.2]), up: H([0.4, -0.02, 0.36], [0.62, -0.7, -0.2]) },
  oarsword: { rest: H([0.4, 0.06, 0.24], [0.3, 0.86, -0.42], 0), up: H([0.24, 0.16, 0.38], [-0.1, 0.6, 0.8]) },
  glaive: { rest: H([0.5, 0.14, 0.2], [0.04, 1, 0.03], 0), up: H([0.44, 0.42, 0.26], [0.1, 0.98, 0.16], 0) },
  anchor: { rest: H([0.4, 0.06, 0.26], [0.2, 0.95, -0.26], 0), up: H([0.34, 0.4, 0.28], [-0.1, 0.98, 0.1]) },
};
