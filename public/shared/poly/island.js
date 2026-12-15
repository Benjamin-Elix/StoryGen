// «Japansk øy ved daggry»: en lav sandøy i et trangt sund tidlig på 1600-tallet. Lag i dybden: våt sand og bølger,
// svarte steiner, krokete furuer, tøyvegger med vitner, en robåt, og åsrygger i morgendis på den andre siden.
import { model } from './r3d.js';
import { mat } from './textures.js';
import { hash01 } from '../rng.js';
import { buildActor, drawActor, POSES } from './actor.js';

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;
const cache = {};
const M = (k, f) => (cache[k] = cache[k] || model(f));
const CLOTH = (c) => ({ ...mat(c, 'cloth'), ds: true });

/** Krokete furu med flate nålepurer. */
const pine = (b, x, z, s, bend) => b.at(x, 0, z, (q) => {
  const bark = mat('#5d4030', 'bark');
  let p = [0, -0.1, 0];
  for (let i = 0; i < 6; i++) {
    const n = [p[0] + bend * (0.28 + 0.14 * sin(i * 1.7)), p[1] + 0.62, p[2] + 0.12 * sin(i * 2.3)];
    q.rod(p, n, 0.2 - i * 0.024, bark, 7, 0.176 - i * 0.024);
    if (i > 1) {
      const a = i * 2.1;
      const e = [n[0] + cos(a) * (1.25 - i * 0.1), n[1] + 0.2, n[2] + sin(a) * 0.9];
      q.rod(n, e, 0.07, bark, 5, 0.035);
      for (const [dx, dz, r] of [[0, 0, 0.74], [0.5, 0.2, 0.5], [-0.45, 0.25, 0.52], [0.1, -0.4, 0.46]]) q.at(e[0] + dx, e[1] + 0.12 + 0.08 * sin(dx * 9), e[2] + dz, (w) => w.lathe([[0, -0.07], [r, -0.02], [r * 0.82, 0.14], [r * 0.3, 0.27], [0, 0.29]], 8, [mat('#22402f', 'leaves'), mat('#356043', 'leaves'), mat('#457550', 'leaves'), mat('#4f8258', 'leaves')]));
    }
    p = n;
  }
  q.at(p[0], p[1] + 0.1, p[2], (w) => w.lathe([[0, -0.1], [0.8, 0], [0.6, 0.2], [0, 0.4]], 8, mat('#457550', 'leaves')));
}, { s });

const rock = (b, x, z, s, k) => b.at(x, 0, z, (q) => q.lathe([[1, -0.2], [0.95, 0.24], [0.62, 0.66 + 0.2 * sin(k)], [0, 0.86 + 0.25 * sin(k * 2)]], 7, [mat('#3c4046', 'stone'), mat('#4d5258', 'stone'), mat('#5d6266', 'stone')], { phase: k }), { s, ry: k });

/** Et vitne: sitter på krakk eller står med spyd. */
const witness = (b, c, stand) => {
  const y = stand ? 0.42 : 0.1;
  if (stand) b.lathe([[0.2, 0], [0.26, 0.1], [0.24, 0.7]], 8, mat('#3a3f4c', 'cloth'));
  else b.box(0, 0.2, -0.02, 0.42, 0.06, 0.34, mat('#6b4a30', 'planks')).rod([-0.18, 0, -0.12], [0.18, 0.2, 0.1], 0.02, '#4a3222', 4).rod([0.18, 0, -0.12], [-0.18, 0.2, 0.1], 0.02, '#4a3222', 4).box(0, 0.3, 0.16, 0.44, 0.16, 0.4, mat('#3a3f4c', 'cloth'), { top: 0.9 });
  b.lathe([[0.25, y + 0.18], [0.28, y + 0.36], [0.23, y + 0.66], [0, y + 0.72]], 8, mat(c, 'cloth'), { sz: 0.8 });
  for (const s of [-1, 1]) b.rod([s * 0.24, y + 0.6, 0], [s * 0.2, y + 0.32, 0.2], 0.085, mat(c, 'cloth'), 6);
  b.ball(0, y + 0.88, 0, 0.17, '#d8a47c', { n: 8, k: 6 }).box(-0.06, y + 0.89, 0.158, 0.045, 0.035, 0.02, '#241c1c').box(0.06, y + 0.89, 0.158, 0.045, 0.035, 0.02, '#241c1c').box(-0.06, y + 0.93, 0.15, 0.07, 0.014, 0.03, '#241c1c').box(0.06, y + 0.93, 0.15, 0.07, 0.014, 0.03, '#241c1c').box(0, y + 0.86, 0.172, 0.03, 0.05, 0.03, '#c9936c').box(0, y + 0.8, 0.15, 0.06, 0.012, 0.02, '#7a3a34').at(0, y + 0.95, -0.01, (q) => q.lathe([[0.176, -0.04], [0.16, 0.06], [0, 0.12]], 8, '#201c20')).box(0, y + 1.08, -0.04, 0.05, 0.05, 0.14, '#201c20');
  if (stand) b.rod([0.3, 0, 0.16], [0.3, 2.3, 0.16], 0.018, '#5a3a26', 5).cone(0.3, 2.28, 0.16, 0.035, 0.26, { ...mat('#c9d2dc', 'plate'), spec: 1 }, 4);
};

const GRASS = ['#7f8a4e', '#979860', '#637a44'].map((c) => ({ c, ds: true }));

export function buildIsland(b, r) {
  // Våt, mørk sand ned mot vannet, og ribber etter tidevannet
  for (let i = 0; i < 24; i++) b.quad([-24 + i * 2, 0.02, -2.6 + 0.35 * sin(i * 0.9)], [-22 + i * 2, 0.02, -2.6 + 0.35 * sin((i + 1) * 0.9)], [-22 + i * 2, 0.02, -5.4], [-24 + i * 2, 0.02, -5.4], { ...mat('#8d7a62', 'sand'), bias: 0.02 }, 1, 1.4);
  for (let i = 0; i < 46; i++) { const x = -9 + r() * 18; const z = -2.3 + r() * 6.6; if (Math.hypot(x, z) < 1.2) continue; b.at(x, 0.008, z, (q) => q.ball(0, 0, 0, 0.5, mat('#b8a283', 'sand'), { n: 7, k: 3, sy: 0.045, sz: 0.16 + r() * 0.1 }), { ry: 0.1 + r() * 0.2 }); }
  for (let i = 0; i < 34; i++) { const x = -10 + r() * 20; const z = -3.8 + r() * 5; b.ball(x, 0.01, z, 0.04 + r() * 0.05, ['#e8e0d0', '#8d8f93', '#6b6f74'][i % 3], { n: 5, k: 3, sy: 0.5 }); }
  for (const [x, z, s, k] of [[-5.4, -4.2, 1.1, 1], [-6.8, -3.5, 0.7, 2], [-4.5, -5.3, 0.55, 3], [5.9, -5.2, 0.9, 4], [7.3, -4.4, 1.35, 5], [8.9, -5.4, 0.8, 6], [-9.4, -5.4, 1.5, 7], [3.9, -6.4, 0.5, 8]]) rock(b, x, z, s, k);
  pine(b, -7.6, -1.6, 1.05, 1);
  pine(b, -10.2, 0.4, 1.3, 1);
  pine(b, 9.6, -1.2, 1.2, -1);
  pine(b, -12.5, -3, 1.1, 0.7);
  pine(b, 12.6, 1.2, 1.35, -0.8);
  // Strandgress
  for (let i = 0; i < 70; i++) { const s = r() < 0.5 ? -1 : 1; const x = s * (6 + r() * 6); const z = -2 + r() * 7; b.at(x, 0, z, (q) => { for (let k = 0; k < 5; k++) q.at((k - 2) * 0.05, 0, 0, (w) => w.tri([-0.025, 0, 0], [0.025, 0, 0], [(k - 2) * 0.11, 0.42 + r() * 0.35, 0.05], GRASS[k % 3]), { ry: k }); }); }
  // Tøyvegger rundt dommernes plass, med striper og et enkelt rutemerke
  const wall = (x0, z0, x1, z1) => {
    const n = 8;
    for (let i = 0; i <= n; i += 2) b.rod([x0 + ((x1 - x0) * i) / n, 0, z0 + ((z1 - z0) * i) / n], [x0 + ((x1 - x0) * i) / n, 1.95, z0 + ((z1 - z0) * i) / n], 0.035, '#4a3222', 5);
    const P = (i, y) => { const u = i / n; return [x0 + (x1 - x0) * u, y - (y > 1 ? 0.09 * Math.abs(sin(u * n * 0.5 * Math.PI)) : 0), z0 + (z1 - z0) * u + 0.05 * sin(i * 2)]; };
    for (let i = 0; i < n; i++) for (const [a, c, col] of [[0.18, 0.62, '#ece4d2'], [0.62, 0.86, '#2e3d5e'], [0.86, 1.48, '#ece4d2'], [1.48, 1.86, '#2e3d5e']]) b.quad(P(i, a), P(i + 1, a), P(i + 1, c), P(i, c), CLOTH(col));
  };
  wall(4.1, -2.7, 8.2, -1.6);
  wall(8.2, -1.6, 9.2, 1.4);
  for (const [x, z, c, st, ry] of [[5.0, -1.8, '#6b5a48', 0, -0.7], [5.9, -1.55, '#4f5f55', 0, -0.8], [6.8, -1.3, '#7a6a4e', 0, -0.9], [4.3, -2.15, '#4a4f60', 1, -0.6], [7.8, -0.5, '#4a4f60', 1, -1.1]]) b.at(x, 0, z, (q) => witness(q, c, st), { ry, s: 1.12 });
  // To båter som allerede er trukket opp på land
  b.at(-4.6, 0.12, -3.1, boat, { ry: 0.5, rz: 0.13, s: 1.05 });
  // Åser på den andre siden av sundet, i tre lag som blekner i disen
  for (const [R0, n, h, c, y] of [[30, 17, 5, '#5d7474', -1.2], [40, 15, 8.5, '#7d8e92', -1.4], [52, 13, 12, '#a3aaae', -1.6]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU + R0; const k = 0.7 + r() * 0.6; b.ball(sin(a) * R0, y, cos(a) * R0, h * k, mat(c, 'leaves'), { n: 9, k: 6, sy: 0.55, sx: 1.5 }); }
}

const boat = (b) => {
  const W = mat('#7b5a3c', 'planks');
  const D = mat('#593f2a', 'planks');
  const n = 7;
  const at = (i) => { const u = i / n; const w = 0.42 * Math.sin(Math.PI * (0.12 + u * 0.76)) ** 0.7; return { x: -1.6 + u * 3.4, w, h: 0.42 + 0.3 * (u - 0.45) ** 2 * 2 + (u > 0.8 ? (u - 0.8) * 0.9 : 0) }; };
  for (let i = 0; i < n; i++) {
    const a = at(i);
    const c = at(i + 1);
    for (const s of [-1, 1]) b.quad([a.x, 0, s * a.w * 0.55], [c.x, 0, s * c.w * 0.55], [c.x, c.h, s * c.w], [a.x, a.h, s * a.w], { ...W, ds: true }, 1.5, 1).rod([a.x, a.h, s * a.w], [c.x, c.h, s * c.w], 0.03, D, 5);
    b.quad([a.x, 0.03, a.w * 0.55], [c.x, 0.03, c.w * 0.55], [c.x, 0.03, -c.w * 0.55], [a.x, 0.03, -a.w * 0.55], { ...D, ds: true });
  }
  for (const i of [2, 4, 6]) { const a = at(i); b.box(a.x, a.h * 0.72, 0, 0.18, 0.04, a.w * 1.8, D); }
  const e = at(0);
  b.quad([e.x, 0, -e.w * 0.55], [e.x, 0, e.w * 0.55], [e.x, e.h, e.w], [e.x, e.h, -e.w], { ...W, ds: true });
};

/** Sliren: kastet gjennom lufta (d = sekunder siden kastet), og så flytende. */
const saya = (d, t) => {
  const k = Math.min(1, Math.max(0, d / 0.75));
  const f = k < 1 ? 0 : 1;
  const x = 2.4 + 0.12 * sin(t * 0.7) * f;
  const z = -6 + 0.14 * sin(t * 0.9) * f;
  return [x + (1 - k) * -1.2, 0.05 + 0.04 * sin(t * 1.5) * f + 1.9 * (1 - k) + 1.6 * k * (1 - k) - (k >= 1 ? 0.5 * Math.exp(-(d - 0.75) * 3) * Math.abs(sin((d - 0.75) * 7)) : 0), z + (1 - k) * 3.2, 0.06 * sin(t * 1.3) * f + (1 - k) * 2, 0.5 + 0.12 * sin(t * 0.6) * f + (1 - k) * 7, 0.05 * sin(t * 1.7) * f + (1 - k) * 1.5];
};

/** Gyngingen til robåten (figurene i stage.js følger den samme). */
export const bob = (t) => ({ y: 0.045 * sin(t * 1.35), roll: 0.028 * sin(t * 1.1), pitch: 0.02 * sin(t * 0.9 + 1) });

/** Båten, og sverdene som ligger igjen i den. */
const vessel = (r, t, o) => {
  r.with(() => r.mesh(M('boat', boat), o), 0, -0.5, 0, 0, 0, 0, 1.75);
  if (r.story?.swords) r.with(() => r.mesh(M('left', (b) => { for (const [z, c, L] of [[-0.16, '#23262e', 1.35], [0.02, '#4a1c28', 0.95]]) b.rod([-L * 0.3, 0.02, z], [L * 0.62, 0.05, z - 0.06], 0.04, { ...mat(c, 'plate'), spec: 1 }, 7).at(-L * 0.3, 0.02, z, (q) => q.cyl(0, 0, 0, 0.07, 0.02, '#2f2a2a', { n: 10 }).cyl(0, 0.02, 0, 0.034, L * 0.22, mat('#e6dcc4', 'cloth'), { n: 8 }), { rz: 1.57 }); }), o), -0.5, 0.12, 0.3, 0, 0.08);
};

const crew = (r, t, o) => {
  const W = (look) => buildActor({ species: 'man', outfit: 'robe', color: 'navy', hat: 'none', ...look }, look.costume === 'boatman');
  vessel(r, t, o);
  const sit = [...POSES.rest];
  sit[15] = 1.1; sit[16] = 2; sit[17] = 1.05; sit[18] = 1.95; sit[14] = 0.04;
  drawActor(r, W({ costume: 'ronin', height: 180, build: 'strong' }), { x: 0.95, y: -0.35, z: 0, yaw: 1.2, p: sit, eyes: 'sad', gear: [] });
  drawActor(r, W({ costume: 'boatman', height: 158 }), { x: -1.75, y: -0.42, z: 0, yaw: 1.3, p: [...POSES.rest], eyes: 'open', gear: [{ id: 'strawhat', hat: true, k: 1 }], deep: true, hold: { id: 'scull', g: [0.4, -0.02 + 0.05 * sin(t * 1.9), 0.36], d: [0.62, -0.7, -0.2 + 0.2 * sin(t * 1.9)], two: -0.42 } });
};

const hills = (b, r, near = 30) => { for (const [R0, n, h, c, y] of [[near, 17, 5, '#5d7474', -1.2], [40, 15, 8.5, '#7d8e92', -1.4], [52, 13, 12, '#a3aaae', -1.6]]) for (let i = 0; i < n; i++) { const a = (i / n) * TAU + R0; const k = 0.7 + r() * 0.6; b.ball(sin(a) * R0, y, cos(a) * R0, h * k, mat(c, 'leaves'), { n: 9, k: 6, sy: 0.55, sx: 1.5 }); } };

/** Midt ute i sundet: øya ligger og venter i disen. */
export function buildStrait(b, r) {
  hills(b, r, 34);
  b.at(11, -0.3, -20, (q) => {
    q.ball(0, -0.4, 0, 5, mat('#b5a07c', 'sand'), { n: 12, k: 5, sy: 0.16, sx: 1.5 });
    for (const [x, z, s, k] of [[-4, 1, 0.8, 1], [-2.4, -0.6, 1, 1], [3.4, 0.2, 0.9, -1], [5, 0.8, 0.7, -1]]) q.at(0, 0.2, 0, (w) => pine(w, x, z, s, k));
    for (const [x, s, k] of [[-6.5, 1.2, 1], [6.4, 0.9, 3], [7.6, 0.6, 5]]) rock(q, x, 1, s, k);
    for (let i = 0; i < 5; i++) q.quad([-1 + i * 0.7, 0.4, 2], [-0.3 + i * 0.7, 0.4, 2], [-0.3 + i * 0.7, 1.2, 2], [-1 + i * 0.7, 1.2, 2], CLOTH(i % 2 ? '#2e3d5e' : '#ece4d2'));
  });
  for (const [x, z, s, k] of [[-13, -15, 1.4, 2], [-15, -14, 0.9, 4], [-9, -24, 1.2, 6]]) b.at(0, -0.4, 0, (q) => rock(q, x, z, s, k));
}

/** Glitter, dis og måker over vannet. */
const strait = (r, t, o, z0 = -9) => {
  for (let i = 0; i < 70; i++) { const z = z0 - hash01(i * 3) * 24; const x = 4 + (hash01(i) - 0.5) * (4 + -z * 0.5); const k = sin(t * (2 + hash01(i * 5) * 3) + i * 2.4); if (k > 0.35) r.dot([x, -0.18, z], 0.06 + 0.1 * k, [255, 238, 190], 0.9 * k); }
  for (let i = 0; i < 16; i++) { const x = ((((t * 0.25 + i * 4.1) % 52) + 52) % 52) - 26; r.with(() => r.mesh(M('mist', (b) => b.ball(0, 0, 0, 1, { c: '#ffe9cf', em: 1, a: 0.07, nf: true }, { n: 9, k: 5, sx: 4.5, sy: 0.3 })), o), x, 0.5 + (i % 3) * 0.5, -15 - (i % 5) * 3.4); }
  for (let i = 0; i < 5; i++) { const x = ((((t * 1.3 + i * 5) % 40) + 40) % 40) - 20; r.with(() => r.mesh(M('gull', (b) => b.tri([-0.5, 0.12, 0], [0, 0, -0.13], [0, 0, 0.13], { c: '#f4f1ea', ds: true, em: 0.3 }).tri([0.5, 0.12, 0], [0, 0, 0.13], [0, 0, -0.13], { c: '#f4f1ea', ds: true, em: 0.3 })), o), x, 5 + sin(t * 0.7 + i) * 0.8 + i * 0.4, -13 - i * 1.5, 0, Math.PI / 2, 0, 1, 1.5 * sin(t * 6 + i * 2), 1); }
};

export function liveStrait(r, t, o) {
  const B = bob(t);
  r.with(() => vessel(r, t, o), 0, B.y, 0, 0, 0, B.roll);
  // Kjølvann og krusninger langs skroget
  for (let i = 0; i < 12; i++) { const q = (t * 0.32 + i / 12) % 1; for (const s of [-1, 1]) r.with(() => r.mesh(M('wake', (b) => b.box(0, 0, 0, 0.9, 0.02, 0.07, '#f4f2ea', { top: 0.5 })), { ...o, a: 0.7 * (1 - q) }), 3.1 - q * 6.6, -0.29, s * (0.62 + q * 1.5), 0, s * 0.24); }
  for (let i = 0; i < 26; i++) { const x = ((((hash01(i) * 30 - t * 0.9) % 30) + 30) % 30) - 15; const z = -8 + hash01(i * 7) * 14; if (Math.abs(z) > 1.5) r.with(() => r.mesh(M('rip', (b) => b.box(0, 0, 0, 1.1, 0.015, 0.05, '#cfe0dc', { top: 0.5 })), { ...o, a: 0.35 + 0.3 * sin(t * 2 + i) }), x, -0.29, z); }
  strait(r, t, o, -7);
}

/** Fiskevær på fastlandet: stråtekte hus, tørkestativ med fisk – og en stang med klesvask. */
export function buildVillage(b, r) {
  for (let i = 0; i < 24; i++) b.quad([-24 + i * 2, 0.02, -4 + 0.35 * sin(i * 0.9)], [-22 + i * 2, 0.02, -4 + 0.35 * sin((i + 1) * 0.9)], [-22 + i * 2, 0.02, -6.7], [-24 + i * 2, 0.02, -6.7], { ...mat('#83725c', 'sand'), bias: 0.02 }, 1, 1.2);
  const hut = (x, z, ry, s) => b.at(x, 0, z, (q) => {
    const wall = mat('#8a7458', 'planks');
    q.box(0, 0.85, 0, 3, 1.3, 2.2, wall).box(0, 0.12, 0, 3.3, 0.24, 2.5, mat('#5b4a3a', 'planks'));
    for (const [px, pz] of [[-1.5, -1.1], [1.5, -1.1], [-1.5, 1.1], [1.5, 1.1]]) q.box(px, 0.85, pz, 0.14, 1.4, 0.14, mat('#4a3626', 'bark'));
    q.quad([-0.5, 0.25, 1.12], [0.5, 0.25, 1.12], [0.5, 1.35, 1.12], [-0.5, 1.35, 1.12], mat('#2a221e', 'cloth'));
    for (let i = 0; i < 4; i++) q.box(-0.39 + i * 0.26, 1.2, 1.15, 0.23, 0.36, 0.02, SAIL(i % 2 ? '#2e3d5e' : '#394a70'));
    const R = [mat('#8f7c55', 'bark'), mat('#7d6b48', 'bark')];
    for (const s2 of [-1, 1]) q.quad(...(s2 > 0 ? [[-1.95, 1.3, 1.75], [1.95, 1.3, 1.75], [1.5, 2.75, 0], [-1.5, 2.75, 0]] : [[1.95, 1.3, -1.75], [-1.95, 1.3, -1.75], [-1.5, 2.75, 0], [1.5, 2.75, 0]]), { ...R[0], ds: true }, 3, 2);
    for (const s2 of [-1, 1]) q.tri(...(s2 > 0 ? [[1.95, 1.3, 1.75], [1.95, 1.3, -1.75], [1.5, 2.75, 0]] : [[-1.95, 1.3, -1.75], [-1.95, 1.3, 1.75], [-1.5, 2.75, 0]]), { ...R[1], ds: true });
    q.rod([-1.75, 2.8, 0], [1.75, 2.8, 0], 0.12, mat('#5d4e34', 'bark'), 7);
    for (let i = 0; i < 5; i++) q.at(-1.3 + i * 0.65, 2.82, 0, (w) => w.box(0, 0, 0, 0.08, 0.12, 0.7, mat('#4a3626', 'bark')));
  }, { ry, s });
  hut(-5.6, -2.8, 0.45, 1.1);
  hut(7.9, -2.7, -0.55, 1.15);
  hut(10.5, -1.2, -0.9, 1);
  hut(-10.6, -0.6, 0.9, 1.05);
  pine(b, -8.4, -4.4, 1.2, 1);
  pine(b, 8.6, -5, 1.1, -1);
  pine(b, 13, 1, 1.3, -0.8);
  for (const [x, z, s, k] of [[-3.2, -6.4, 0.6, 2], [2.2, -7, 0.7, 4], [12, -6.8, 1.2, 6]]) rock(b, x, z, s, k);
  // Fisk til tørk
  for (const x of [-2.9, -1.5]) b.rod([x, 0, -3.7], [x, 1.5, -3.7], 0.035, '#5a3a26', 5);
  for (const y of [0.85, 1.4]) { b.rod([-2.95, y, -3.7], [-1.45, y, -3.7], 0.022, '#6b4a30', 5); for (let i = 0; i < 6; i++) b.at(-2.75 + i * 0.22, y - 0.17, -3.7, (q) => q.extrude([[0, 0.16], [0.05, 0.04], [0.02, -0.1], [0.06, -0.17], [-0.06, -0.17], [-0.02, -0.1], [-0.05, 0.04]], 0.03, '#b9a58a')); }
  b.at(2.9, 0.1, -5.4, boat, { ry: 0.35, rz: 0.12, s: 1.25 });
  for (let i = 0; i < 40; i++) { const s = r() < 0.5 ? -1 : 1; const x = s * (4 + r() * 8); const z = -1.5 + r() * 6; b.at(x, 0, z, (q) => { for (let k = 0; k < 5; k++) q.at((k - 2) * 0.05, 0, 0, (w) => w.tri([-0.025, 0, 0], [0.025, 0, 0], [(k - 2) * 0.11, 0.35 + r() * 0.3, 0.05], GRASS[k % 3]), { ry: k }); }); }
  // Stativet til tørkestangen
  for (const x of [1.7, 4.3]) b.rod([x - 0.16, 0, -2.2], [x, 1.95, -2.2], 0.035, '#5a3a26', 5).rod([x + 0.16, 0, -2.2], [x, 1.95, -2.2], 0.035, '#5a3a26', 5);
  b.rod([1.35, 1.92, -2.2], [4.65, 1.92, -2.2], 0.04, '#8a9a58', 8);
  hills(b, r);
}
const SAIL = (c) => ({ ...mat(c, 'cloth'), ds: true });

export function liveVillage(r, t, o) {
  // Klesvasken blafrer på stangen
  for (const [i, x, w, h, c] of [[0, 1.95, 0.62, 0.9, '#e6dcc6'], [1, 2.68, 0.5, 1.15, '#44506a'], [2, 3.28, 0.46, 0.7, '#a64a36'], [3, 3.82, 0.5, 1.0, '#d9cfb6']]) {
    r.with(() => r.mesh(M(`wash${i}`, (b) => { for (let k = 0; k < 5; k++) b.quad([0, -h * (k + 1) / 5, 0.02 * sin(k + 1)], [w, -h * (k + 1) / 5, -0.02 * sin(k + 1)], [w, -h * k / 5, -0.02 * sin(k)], [0, -h * k / 5, 0.02 * sin(k)], SAIL(c), 1, 0.4); }), o), x, 1.93, -2.2, 0.16 + 0.22 * sin(t * 2.1 + i * 0.9) + 0.1 * sin(t * 5.3 + i), 0, 0.03 * sin(t * 2.7 + i));
  }
  for (let k = 0; k < 3; k++) { const q = (t * 0.17 + k / 3) % 1; r.with(() => r.mesh(M('surf', (b) => { for (let i = 0; i < 30; i++) b.box(-22 + i * 1.5, 0, sin(i * 1.9) * 0.22 + sin(i * 0.5) * 0.3, 1.6, 0.05, 0.2 + 0.1 * sin(i * 2.7), '#f4f2ea', { top: 0.6 }); }), { ...o, a: 0.85 * sin(q * Math.PI) }), sin(k * 3) * 0.7, 0.02 - 0.2 * (1 - q), -10.4 + q * 4.4); }
  // Røyk fra et ildsted
  for (let i = 0; i < 9; i++) { const q = (t * 0.16 + i / 9) % 1; r.with(() => r.mesh(M('smoke', (b) => b.ball(0, 0, 0, 0.3, { c: '#d8cdc4', em: 0.5, a: 0.22, nf: true }, { n: 7, k: 5 })), o), -5.6 + q * 1.5 + 0.2 * sin(t + i), 3.2 + q * 3.2, -2.8, 0, 0, 0, 0.5 + q * 1.9); }
  strait(r, t, o, -10);
}

/** Alt som beveger seg. */
export function liveIsland(r, t, o) {
  // Båten med de to om bord, når fortellingen trenger den i det fjerne
  if (r.story?.boat) r.with(() => crew(r, t, o), -7.7 + 0.8 * sin(t * 0.09), 0.05 * sin(t * 1.4), -13, 0.02 * sin(t * 1.1), 0.25, 0.03 * sin(t * 1.3), 0.72);
  // Sliren som driver i vannkanten
  if (r.story?.saya !== false) r.with(() => r.mesh(M('saya', (b) => { for (let i = 0; i < 7; i++) b.rod([-0.85 + i * 0.25, 0.04 * sin((i / 7) * 3), 0], [-0.6 + i * 0.25, 0.04 * sin(((i + 1) / 7) * 3), 0], 0.036, { ...mat('#3a1620', 'plate'), spec: 1 }, 7); b.ball(-0.86, 0, 0, 0.045, '#c8943c', { n: 6, k: 4 }).rod([-0.5, 0.06, 0], [-0.35, 0.07, 0.12], 0.018, '#c23b2e', 4); }), o), ...saya(r.story?.thrown ?? 9, t));
  // Bølger som ruller inn, med skum i kanten
  for (let k = 0; k < 4; k++) { const q = (t * 0.17 + k / 4) % 1; r.with(() => r.mesh(M('surf', (b) => { for (let i = 0; i < 30; i++) b.box(-22 + i * 1.5, 0, sin(i * 1.9) * 0.22 + sin(i * 0.5) * 0.3, 1.6, 0.05, 0.2 + 0.1 * sin(i * 2.7), '#f4f2ea', { top: 0.6 }); }), { ...o, a: 0.85 * sin(q * Math.PI) }), sin(k * 3) * 0.7, 0.02 - 0.2 * (1 - q), -9.2 + q * 4.6); }
  // Solglitter på sundet
  for (let i = 0; i < 70; i++) { const z = -9 - hash01(i * 3) * 24; const x = 4 + (hash01(i) - 0.5) * (4 + -z * 0.5); const k = sin(t * (2 + hash01(i * 5) * 3) + i * 2.4); if (k > 0.35) r.dot([x, -0.18, z], 0.06 + 0.1 * k, [255, 238, 190], 0.9 * k); }
  // Dis over vannet
  for (let i = 0; i < 16; i++) { const x = ((((t * 0.25 + i * 4.1) % 52) + 52) % 52) - 26; r.with(() => r.mesh(M('mist', (b) => b.ball(0, 0, 0, 1, { c: '#ffe9cf', em: 1, a: 0.07, nf: true }, { n: 9, k: 5, sx: 4.5, sy: 0.3 })), o), x, 0.5 + (i % 3) * 0.5, -15 - (i % 5) * 3.4); }
  for (let i = 0; i < 5; i++) { const x = ((((t * 1.3 + i * 5) % 40) + 40) % 40) - 20; r.with(() => r.mesh(M('gull', (b) => b.tri([-0.5, 0.12, 0], [0, 0, -0.13], [0, 0, 0.13], { c: '#f4f1ea', ds: true, em: 0.3 }).tri([0.5, 0.12, 0], [0, 0, 0.13], [0, 0, -0.13], { c: '#f4f1ea', ds: true, em: 0.3 })), o), x, 5 + sin(t * 0.7 + i) * 0.8 + i * 0.4, -13 - i * 1.5, 0, Math.PI / 2, 0, 1, 1.5 * sin(t * 6 + i * 2), 1); }
  // Sandkorn og furunåler i vinden
  for (let i = 0; i < 30; i++) { const x = ((hash01(i) * 18 + t * (1.2 + hash01(i * 3))) % 18) - 9; r.dot([x, 0.1 + hash01(i * 5) * 1.6 + 0.1 * sin(t * 2 + i), -3 + hash01(i * 7) * 5], 0.022, i % 4 ? [240, 220, 180] : [96, 120, 80], 0.7); }
}
