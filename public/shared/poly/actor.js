// 3D-figurene: dyr, mennesker og roboter bygget av få trekanter, med ansikt tegnet på en 64-pikslers
// tekstur. Her lages modellene, posene (arm- og beinvinkler) og tegningen av én figur i ett bilde.
import { model, rgb, mix, mul, trs, apply } from './r3d.js';
import { tex, mat, paint } from './textures.js';
import { COLORS, COSTUMES, bodyOf } from './data.js';
import { SUITS, getGear } from './gear.js';
import { clamp } from '../rng.js';

// ------------------------------------------------------------------ arter

// fur: hovedfarge, belly: lys farge (kinn, mage), dark: ører/poter, eye: iris
const KIND = {
  fox: { fur: '#e07a2c', belly: '#f7ead8', dark: '#43302c', eye: '#5c8f3a', ears: 'point', snout: 'long', tail: 'bushy' },
  bear: { fur: '#8f5f3c', belly: '#d8b48a', dark: '#5f3c26', eye: '#4a2f1c', ears: 'round', snout: 'wide', tail: 'stub' },
  rabbit: { fur: '#d9d3cc', belly: '#fbf7f2', dark: '#e7a5ac', eye: '#8a4b5a', ears: 'long', snout: 'small', tail: 'puff' },
  cat: { fur: '#5d6472', belly: '#e9e6e2', dark: '#3d4250', eye: '#e0b63a', ears: 'point', snout: 'small', tail: 'thin' },
  frog: { fur: '#5fb04a', belly: '#e2efb0', dark: '#3f8434', eye: '#d99a2b', ears: 'frog', snout: 'none', tail: 'none' },
  penguin: { fur: '#2f3850', belly: '#f6f4ee', dark: '#e79a2c', eye: '#3b3b46', ears: 'none', snout: 'beak', tail: 'none' },
  wolf: { fur: '#7d8796', belly: '#e8ebf0', dark: '#4b5362', eye: '#d9a72e', ears: 'point', snout: 'long', tail: 'bushy' },
  pig: { fur: '#f0a3a8', belly: '#f9ccd0', dark: '#c9737c', eye: '#4b3a3a', ears: 'flop', snout: 'pig', tail: 'curl' },
  monkey: { fur: '#7c5134', belly: '#e8bd92', dark: '#5a3822', eye: '#5a3a1e', ears: 'side', snout: 'wide', tail: 'thin' },
  lion: { fur: '#dda447', belly: '#f6e2b4', dark: '#9a5424', eye: '#6d4a1c', ears: 'round', snout: 'wide', tail: 'tuft', mane: true },
  robot: { fur: '#aeb9c6', belly: '#2b3442', dark: '#5d6b7c', eye: '#5ff2ff', ears: 'antenna', snout: 'none', tail: 'none', robot: true },
  alien: { fur: '#8fd67a', belly: '#c8f2b2', dark: '#4d9a52', eye: '#16161e', ears: 'stalk', snout: 'none', tail: 'none' },
  skeleton: { fur: '#ece6d4', belly: '#ece6d4', dark: '#b9b19a', eye: '#ffb13b', ears: 'none', snout: 'none', tail: 'none', bone: true },
  man: { fur: '#e6ab82', belly: '#e6ab82', dark: '#4a3020', eye: '#4b6f8f', ears: 'human', snout: 'nose', tail: 'none', human: true, hair: 'short' },
  woman: { fur: '#d99a74', belly: '#d99a74', dark: '#7a3420', eye: '#4d7a4a', ears: 'human', snout: 'nose', tail: 'none', human: true, hair: 'long' },
};

// Egne ansikt for mennesker i historiske kostymer: hud, hår og øyne (COSTUMES[…].person i data.js).
const PERSON = {
  ronin: { fur: '#c9915f', belly: '#c9915f', dark: '#1d1a1f', eye: '#4a2f1c', hair: 'wild', stubble: true },
  boatman: { fur: '#b9824f', belly: '#b9824f', dark: '#8d8a86', eye: '#3a2c22', hair: 'short', stubble: true },
  swordsman: { fur: '#e2b48c', belly: '#e2b48c', dark: '#17151b', eye: '#3b2a22', hair: 'topknot' },
};
for (const [id, p] of Object.entries(PERSON)) KIND[`man#${id}`] = { ...KIND.man, ...p };

const HW = 0.92; // hodets bredde
const HH = 0.8;

// ------------------------------------------------------------------ ansiktet (64×64)

const faces = new Map();
const FS = 128;

// Et uttrykk er tall, så ett uttrykk kan gli over i et annet:
// up: hvor langt øvre lokk er nede (0 = helt åpent, 1 = lukket), tilt: lokket skråner (+ = sint, inn mot nesa; − = trist),
// low: nedre lokk oppe (smil, mysing), pu: pupill, ir: iris, big: øyestørrelse, br: brynhøyde, bt: brynvinkel (+ sint, − trist),
// asym: ett bryn høyere enn det andre, wet: blanke øyne, tear: tåre som renner, red: rødt rundt øyet.
const E = (up, tilt, low, pu, ir, big, br, bt, o = {}) => ({ up, tilt, low, pu, ir, big, br, bt, asym: 0, wet: 0, tear: 0, red: 0, ...o });
export const FEEL = {
  open: E(0.1, 0.05, 0, 1, 1, 1, 0, 0.05),
  wide: E(0, 0, 0, 0.62, 0.86, 1.2, 1, -0.12),
  scared: E(0, -0.12, 0.05, 0.42, 0.72, 1.24, 0.85, -0.75, { wet: 0.5 }),
  half: E(0.42, 0.05, 0.12, 0.95, 1, 1, -0.15, 0.1, { asym: 0.75 }),
  think: E(0.22, 0.05, 0.12, 0.95, 1, 1, 0.1, 0.12, { asym: 1 }),
  happy: E(0.06, -0.05, 0.5, 1.22, 1.08, 1.04, 0.55, -0.2, { wet: 0.5 }),
  joy: E(0.0, 0, 0.94, 1.2, 1.1, 1.02, 0.7, -0.2),
  angry: E(0.24, 0.62, 0.22, 0.68, 0.92, 1, -0.75, 0.95),
  rage: E(0.1, 0.8, 0.3, 0.4, 0.78, 1.14, -0.85, 1.15, { red: 0.7 }),
  determined: E(0.24, 0.34, 0.2, 0.86, 1, 1, -0.55, 0.6),
  sad: E(0.26, -0.5, 0.06, 1.2, 1.08, 1.02, 0.3, -0.95, { wet: 1 }),
  cry: E(0.36, -0.6, 0.24, 1.2, 1.08, 1.02, 0.35, -1.1, { wet: 1, tear: 1, red: 0.4 }),
  pain: E(0.66, 0.5, 0.55, 0.7, 0.95, 1, -0.7, 0.85, { red: 0.3 }),
  awe: E(0, -0.1, 0, 1.3, 1.12, 1.18, 0.9, -0.35, { wet: 1 }),
  closed: E(1, 0, 0, 1, 1, 1, 0, 0),
};
const FK = Object.keys(FEEL.open);

/** Blander to uttrykk (k = 0…1). */
export function mixFeel(a, b, k) {
  const A = typeof a === 'string' ? FEEL[a] || FEEL.open : a;
  const B = typeof b === 'string' ? FEEL[b] || FEEL.open : b;
  if (k <= 0) return A;
  if (k >= 1) return B;
  const o = {};
  for (const q of FK) o[q] = A[q] + (B[q] - A[q]) * k;
  return o;
}

/**
 * Ansiktet som tekstur (128 × 128). feel: navn eller tallene over, gaze: [x, y] −1…1,
 * mouth: { o: åpning, w: bredde, r: runde lepper, t: tenner, g: tenner mot leppa }, alle 0–1
 * (bare arter uten snute har munnen på teksturen).
 */
function faceTex(sp, feel, gaze, mouth) {
  const F = typeof feel === 'string' ? FEEL[feel] || FEEL.open : feel;
  const G = Array.isArray(gaze) ? gaze : [gaze || 0, 0];
  const gq = [Math.round(G[0] * 4) / 4, Math.round(G[1] * 3) / 3];
  // Avrundes litt, så de samme bildene kan brukes om igjen.
  const q = (v) => Math.round(v * 10);
  const key = `${sp}|${FK.map((k) => q(F[k])).join(',')}|${gq}|${[Math.round(mouth.o * 8), Math.round(mouth.w * 6), Math.round(mouth.r * 3), Math.round(mouth.t * 2), Math.round(mouth.g * 2)]}`;
  let t = faces.get(key);
  if (t) return t;
  const K = KIND[sp];
  const fur = rgb(K.fur);
  const belly = rgb(K.belly);
  const dark = rgb(K.dark);
  const iris = rgb(K.eye);
  const furT = tex(K.robot ? 'metal' : 'fur').d;
  const ey = K.snout === 'none' ? 28 : 31;
  const ex = sp === 'frog' ? 17 : sp === 'alien' ? 14 : 15;
  const R = (sp === 'alien' ? 11 : K.bone ? 10 : K.human ? 7.4 : 9) * F.big;
  const ink = [30, 19, 24];
  const lidC = K.human ? mix(fur, [150, 80, 60], 0.22) : mix(fur, dark, 0.3);
  t = paint((X, Y) => {
    const x = X / 2;
    const y = Y / 2;
    const ax = Math.abs(x + 0.25 - 32);
    const side = x + 0.25 < 32 ? -1 : 1;
    const shade = K.robot ? 1 : (furT[(Y & 63) * 64 + (X & 63)] & 255) / 255;
    let c = fur;
    if (!K.human && !K.robot && !K.bone) {
      // Mønsteret i pelsen: lyse kinn, mørk strek eller maske etter art
      if (K.snout === 'long') {
        if (y > 33 && ax > 7 && y > 64 - ax * 1.5) c = belly;
        if (y < 18 && ax < 4) c = mix(fur, dark, 0.35);
      } else if (sp === 'monkey') {
        if (Math.hypot(ax - 12, y - 31) < 15 || (y > 34 && ax < 24)) c = belly;
      } else if (sp === 'penguin') {
        if (Math.hypot(ax - 13, y - 34) < 15 || (y > 34 && ax < 26)) c = belly;
      } else if (sp === 'cat') {
        if (y > 42 && ax < 16) c = belly;
        if (y < 20 && (ax < 3 || (ax > 8 && ax < 11))) c = dark;
      } else if (sp === 'frog') {
        if (y > 40) c = belly;
      } else if (y > 38 && ax < 18) c = belly;
    }
    if (K.robot) {
      c = y > 14 && y < 52 && ax < 26 ? [30, 38, 52] : fur;
      if ((Math.abs(y - 14) < 0.6 || Math.abs(y - 51) < 0.6) && ax < 26) c = dark;
    }
    let out = c.map((v) => v * shade);
    if ((sp === 'pig' || K.human || sp === 'rabbit') && Math.hypot(ax - 22, y - 42) < 5) out = mix(out, [240, 110, 110], 0.35);
    if (K.stubble && y > 44 + Math.max(0, 8 - ax) * 0.25 && (Math.floor(X) * 7 + Math.floor(Y) * 13) % 5 < 3) out = mix(out, dark, 0.3);
    const dx = ax - ex; // + er ut mot siden av ansiktet
    const dy = y + 0.25 - ey;
    const d = Math.hypot(dx, dy * 0.96);
    // Øvre og nedre lokk i dette punktet (dy-verdier).
    const bow = (dx * dx) / (R * R);
    const top = -R + F.up * R * 1.75 + F.tilt * (-dx) * 0.62 + bow * R * 0.22;
    const bot = R - F.low * R * 1.12 - bow * R * 0.5 * F.low;
    const px = (x + 0.25 - 32) - side * ex - gq[0] * 3.1;
    const py = dy - 0.4 - gq[1] * 2.6;
    if (K.robot) {
      const r = R * 0.8;
      if (F.up > 0.9 ? Math.abs(dy) < 1.2 && Math.abs(dx) < 7 : d < r && dy > top * 0.85 && dy < bot * 0.85) out = mix(iris, [255, 255, 255], d < r * 0.45 ? 0.4 : 0);
    } else if (K.bone) {
      if (d < R) out = dy > top && dy < bot && Math.hypot(px, py) < 3.4 * F.ir * (F.pu < 0.7 ? 0.8 : 1) ? iris : [32, 26, 34];
    } else if (sp === 'alien') {
      if (Math.hypot(dx * 0.9, dy * 0.85) < R && dy > top && dy < bot) out = Math.hypot(dx + 3, dy + 4) < 2.6 ? [240, 250, 255] : Math.hypot(dx - 2, dy - 4) < 1.2 ? [150, 170, 190] : iris;
    } else {
      // Hud og pels rundt øyet
      if (d < R + 3.4 && d >= R) out = mix(out, F.red > 0 ? [196, 70, 70] : mix(fur, ink, 0.5), (F.red * 0.5 + 0.16) * (1 - (d - R) / 3.4));
      // Pose under øyet når det nedre lokket presses opp
      if (F.low > 0.3 && Math.abs(dy - bot - 2.4 + bow * 1.8) < 0.7 && Math.abs(dx) < R * 0.75) out = mix(out, ink, 0.3);
      if (d < R + 1) {
        const open = dy > top && dy < bot;
        if (!open || d >= R) {
          out = lidC.map((v) => v * (0.9 + 0.1 * shade));
          // Streken der lokket møter øyet (tykkest ytterst, som vipper)
          const w = 1.15 + Math.max(0, dx) * 0.09;
          if (!K.human && d < R + 1 && d >= R - 0.1 && F.up < 0.85) out = mix(fur, ink, 0.85);
          if (bot <= top + 0.6 ? Math.abs(dy - Math.min(bot, top) - 0.2) < 1.05 : (dy <= top && dy > top - w * 1.4) || (dy >= bot && dy < bot + 0.9)) out = ink;
          if (dy <= top - w * 1.4 && Math.abs(dy - top + R * 0.42) < 0.5 && F.up < 0.9) out = mix(lidC, ink, 0.35);
        } else {
          // Det hvite: skygge under lokket, litt rosa i kroken
          const sh = Math.max(0, 1 - (dy - top) / 3.2) * 0.3 + Math.max(0, d / R - 0.75) * 0.5;
          out = mix(mix([254, 252, 247], [246, 190, 180], F.red * 0.5), [120, 120, 150], sh);
          const p = Math.hypot(px, py);
          const ri = 5.5 * F.ir;
          const rp = 3 * F.pu;
          if (p < ri) {
            // Iris: mørk kant, lysere nederst, fine striper
            const ray = 0.08 * Math.sin(Math.atan2(py, px) * 11);
            out = mix(mix(iris, [255, 255, 230], Math.max(0, py / ri) * 0.42 + ray), ink, p > ri - 1 ? 0.6 : Math.max(0, -py / ri) * 0.3);
            if (p < rp) out = [17, 13, 19];
          }
          if (Math.hypot(px + 2.1, py + 2.4) < 1.75) out = [255, 255, 255];
          if (Math.hypot(px - 1.9, py - 2.1) < 0.85 + F.wet * 0.7) out = mix(out, [255, 255, 255], 0.75);
          // Blanke øyne: vann langs nedre lokk
          if (F.wet > 0.3 && bot - dy < 1.1 + F.wet * 1.1) out = mix(out, [206, 236, 255], 0.75 * F.wet);
        }
      }
      if (F.tear > 0.3) {
        const tx = dx - 3.2;
        const ty = dy - R;
        if (ty > -1 && ty < 13 * F.tear && Math.abs(tx) < 1.1) out = mix(out, [150, 214, 255], 0.7);
        if (Math.hypot(tx, (ty - 13 * F.tear) * 0.75) < 2) out = Math.hypot(tx + 0.6, ty - 13 * F.tear + 0.6) < 0.7 ? [255, 255, 255] : [140, 206, 252];
      }
    }
    // Bryn: tykke, formet, og skråner etter følelsen
    if (!K.robot && sp !== 'alien' && !K.bone && F.up < 0.97) {
      const lift = F.br * 3.6 + F.asym * (side > 0 ? 2.6 : -1.1);
      const by = -R - 2.6 - lift - F.bt * dx * 0.46 + (F.bt > 0 ? 1.6 * F.bt : 0) - (1 - bow) * 0.9 * (1 - Math.min(1, Math.abs(F.bt)));
      const half = 1.65 - Math.max(0, dx) * 0.11 + Math.max(0, -dx) * 0.02;
      if (Math.abs(dx) < 8 && Math.abs(dy - by) < half) out = K.human ? dark : mix(fur, ink, 0.78);
      // Rynker mellom brynene når figuren er sint
      if (F.bt > 0.5 && ax > 1.2 && ax < 2.4 && dy < -4 && dy > -11) out = mix(out, ink, 0.45);
    }
    // Munn på ansikter uten snute
    if (K.snout === 'none' || K.snout === 'nose') {
      const M = mouth;
      const W = K.robot ? 5 + 5 * M.w : 3.2 + 7.4 * M.w;
      const H = 0.75 + (K.robot ? 5 : 7) * M.o;
      // Overleppa står nesten stille, og det er underkjeven som går ned.
      const my = (K.robot ? 43 : 49) + M.o * 3.6;
      // Munnvikene følger følelsen: ned når han er sint eller trist, opp når han smiler.
      const mood = F.bt > 0.5 ? -0.7 : F.bt < -0.5 ? -1 : F.low > 0.4 ? 1.2 : 0.45;
      const yy = y + 0.25 - my + mood * (1.9 * (ax / W) ** 2 - 0.8) * (1 - M.r * 0.8);
      const inn = Math.abs(ax / W) ** (2 + M.r * 0.2) + (yy / H) ** 2;
      if (K.bone) {
        if (y > 46 && y < 58 && ax < 15) out = (Math.floor(x) % 5 === 0 || Math.abs(y - 52) < 1 + M.o * 4) ? [40, 32, 38] : out;
      } else if (K.robot) {
        if (inn < 1) out = iris;
      } else {
        const lip = mix(fur, [158, 52, 52], 0.52);
        const rim = (ax / (W + 1.2)) ** 2 + ((yy - 0.25) / (H + 1 + M.r * 0.5)) ** 2;
        if (rim < 1) out = yy > 0 ? mix(lip, [255, 200, 180], 0.14) : lip;
        if (inn < 1) {
          if (M.o < 0.1) out = [92, 34, 38];
          else {
            out = [66, 16, 24];
            // Tunga, og tennene oppe og nede
            if (M.o > 0.3 && yy > H * 0.3 && (ax / (W * 0.72)) ** 2 + ((yy - H * 0.95) / (H * 0.72)) ** 2 < 1) out = yy > H * 0.55 ? [222, 104, 108] : [196, 82, 90];
            if (M.t > 0.3 && yy < -H + 1.1 + H * 0.5 * Math.min(1, M.t)) out = Math.abs((ax % 3) - 1.5) < 0.2 ? [214, 208, 200] : [250, 247, 238];
            if (M.t > 0.75 && M.g < 0.5 && M.o < 0.45 && yy > H * 0.35) out = [236, 230, 220];
          }
        }
        // f og v: fortennene hviler på underleppa
        if (M.g > 0.5 && ax < W * 0.62 && yy > -0.9 && yy < 1.5) out = ax < 0.35 ? [206, 200, 192] : [250, 247, 238];
        // Smilerynke og spent kjeve
        if (M.o > 0.35 && Math.abs(ax - W - 3.2) < 0.45 && Math.abs(yy + 0.6) < 2.6) out = mix(out, ink, 0.13);
      }
    }
    return out;
  }, FS);
  if (faces.size > 900) faces.clear();
  faces.set(key, t);
  return t;
}

// ------------------------------------------------------------------ modellene

function buildHat(b, hat) {
  const top = HH / 2;
  const M = (c, t) => mat(c, t);
  switch (hat) {
    case 'cap':
      b.at(0, top - 0.16, 0, (q) => q.lathe([[0.47, 0], [0.42, 0.18], [0.2, 0.28], [0, 0.3]], 8, M('#d2402f', 'cloth'), { sz: 0.86 }));
      b.box(0, top - 0.14, 0.5, 0.5, 0.05, 0.36, M('#a82c20', 'cloth'));
      break;
    case 'tophat':
      b.cyl(0, top - 0.06, 0, 0.56, 0.05, M('#2a2a38', 'cloth'), { n: 10 });
      b.cyl(0, top - 0.02, 0, 0.36, 0.14, '#b8322a', { n: 10 });
      b.cyl(0, top + 0.1, 0, 0.36, 0.36, M('#2a2a38', 'cloth'), { n: 10, r2: 0.4 });
      break;
    case 'crown':
      b.at(0, top - 0.08, 0, (q) => {
        q.lathe([[0.36, 0], [0.38, 0.16]], 8, { c: '#f2c531', ds: true, em: 0.25 });
        for (let i = 0; i < 8; i++) {
          const a = ((i + 0.5) / 8) * Math.PI * 2;
          q.cone(Math.sin(a) * 0.36, 0.14, Math.cos(a) * 0.36, 0.1, 0.22, { c: '#f2c531', em: 0.25 }, 4);
        }
        q.ball(0, 0.09, 0.39, 0.05, { c: '#e03a4c', em: 0.4 }, { n: 5, k: 3 });
      });
      break;
    case 'safari':
    case 'cowboy': {
      const c = hat === 'safari' ? '#cdb37a' : '#8a5630';
      b.at(0, top - 0.1, 0, (q) => {
        q.lathe([[0, 0.01], [0.4, 0.01], [0.66, hat === 'cowboy' ? 0.1 : -0.02], [0.66, hat === 'cowboy' ? 0.14 : 0.02], [0.4, 0.06], [0.34, 0.26], [0.2, 0.32], [0, 0.28]], 10, M(c, 'cloth'));
        q.lathe([[0.41, 0.06], [0.39, 0.13]], 10, '#4d3524');
      });
      break;
    }
    case 'wizard':
      b.cyl(0, top - 0.1, 0, 0.64, 0.05, M('#4b3aa8', 'cloth'), { n: 10 });
      b.at(0, top - 0.05, 0, (q) => q.lathe([[0.42, 0], [0.28, 0.34], [0.12, 0.66]], 8, M('#4b3aa8', 'cloth')));
      b.at(0.02, top + 0.6, -0.03, (q) => q.cone(0, 0, 0, 0.13, 0.3, M('#4b3aa8', 'cloth'), 6), { rz: -0.5 });
      b.ball(0.1, top + 0.18, 0.34, 0.07, { c: '#ffd94a', em: 0.8 }, { n: 4, k: 2 });
      break;
    case 'hardhat':
      b.at(0, top - 0.14, 0, (q) => q.lathe([[0.62, 0], [0.48, 0.04], [0.42, 0.22], [0.22, 0.34], [0, 0.36]], 10, '#f4c22b', { sz: 0.95 }));
      b.box(0, top + 0.1, 0, 0.1, 0.3, 0.8, '#ffd95c');
      break;
    case 'viking':
    case 'knight':
      b.at(0, top - 0.2, 0, (q) => q.lathe([[0.51, 0], [0.49, 0.1], [0.4, 0.28], [0.2, 0.4], [0, 0.44]], 8, M('#a9b4c2', 'metal'), { sz: 0.9 }));
      b.at(0, top - 0.2, 0, (q) => q.lathe([[0.53, -0.01], [0.53, 0.08]], 8, '#c99a3a', { sz: 0.9 }));
      if (hat === 'viking')
        for (const s of [-1, 1]) {
          b.rod([s * 0.42, top - 0.04, 0], [s * 0.68, top + 0.06, 0], 0.1, '#efe4c8', 5, 0.08);
          b.rod([s * 0.68, top + 0.06, 0], [s * 0.74, top + 0.36, 0], 0.08, '#efe4c8', 5, 0.01);
        }
      else {
        b.box(0, top - 0.02, 0.45, 0.08, 0.42, 0.08, '#c99a3a');
        b.at(0, top + 0.2, -0.1, (q) => q.lathe([[0.04, 0], [0.12, 0.16], [0.02, 0.42]], 5, M('#d2402f', 'leaves')), { rx: -0.4 });
      }
      break;
    case 'space':
      b.at(0, 0.02, 0, (q) => q.ring(0.6, 0.06, '#dfe5ec', { n: 12, k: 4 }), { rx: Math.PI / 2 - 0.05 });
      b.at(0, 0, 0, (q) => q.lathe([[0.44, -0.44], [0.62, -0.2], [0.64, 0.1], [0.5, 0.4], [0.26, 0.58], [0, 0.63]], 12, { c: '#dff4ff', a: 0.16 }));
      b.at(0, -0.42, 0, (q) => q.ring(0.42, 0.07, '#c6ced8', { n: 12, k: 4 }));
      break;
    case 'headphones':
      b.at(0, 0.02, 0, (q) => q.ring(0.5, 0.045, '#33353f', { n: 10, k: 4, arc: 0.5 }), { rz: Math.PI / 2, rx: 0, ry: 0 });
      for (const s of [-1, 1]) b.at(s * 0.49, 0, 0, (q) => q.cyl(0, -0.07, 0, 0.17, 0.14, '#d2402f', { n: 8 }), { rz: Math.PI / 2 });
      break;
    case 'chef':
      b.cyl(0, top - 0.08, 0, 0.38, 0.22, '#f4f4f0', { n: 8 });
      b.ball(0, top + 0.26, 0, 0.44, M('#ffffff', 'cloth'), { n: 8, k: 4, sy: 0.55 });
      break;
    case 'laurel':
      for (let i = 0; i < 12; i++) {
        const a = ((i + 0.5) / 12) * Math.PI * 2;
        if (Math.cos(a) > 0.92) continue;
        b.at(Math.sin(a) * 0.46, top - 0.14, Math.cos(a) * 0.4, (q) => q.cone(0, -0.02, 0, 0.07, 0.2, i % 2 ? '#e0b93a' : '#b9952a', 4), { rz: -Math.sin(a) * 0.7, rx: Math.cos(a) * 0.7 });
      }
      break;
    case 'pirate':
      b.at(0, top - 0.04, 0.06, (q) => q.extrude([[-0.72, 0.1], [-0.4, -0.06], [0.4, -0.06], [0.72, 0.1], [0.36, 0.34], [0, 0.44], [-0.36, 0.34]], 0.42, M('#26262f', 'cloth'), '#d9a428'));
      b.ball(0, top + 0.16, 0.3, 0.1, '#f0ece0', { n: 6, k: 4 });
      break;
    case 'beanie':
      b.at(0, top - 0.18, 0, (q) => q.lathe([[0.5, 0], [0.5, 0.12], [0.44, 0.13], [0.32, 0.34], [0, 0.42]], 8, ['#e8e2d0', '#e8e2d0', M('#2f6fd0', 'cloth')], { sz: 0.9 }));
      b.ball(0, top + 0.26, 0, 0.11, M('#e8e2d0', 'fur'), { n: 6, k: 4 });
      break;
    default:
  }
}

const built = new Map();

/** Modellene til en figur (hode, kropp, armer, bein, hale). Lages én gang per utseende. */
export function buildActor(look, bare = false) {
  const key = `${JSON.stringify(look)}|${bare}`;
  if (built.has(key)) return built.get(key);
  const who = COSTUMES[look.costume]?.person;
  const sp = who && look.species === 'man' && KIND[`man#${who}`] ? `man#${who}` : KIND[look.species] ? look.species : 'fox';
  const K = KIND[sp];
  const col = COLORS[look.color]?.[1] || '#1f9e94';
  // Kostymet bytter ut klærne (og hodeplagget, hvis figuren ikke har valgt et eget). Hodet er alltid figurens eget.
  const cos = COSTUMES[look.costume] || null;
  const suit = cos ? SUITS[cos.suit] : null;
  const hat = look.hat !== 'none' ? look.hat : cos?.hat || 'none';
  const fur = K.robot ? mat(K.fur, 'metal') : K.human ? K.fur : mat(K.fur, K.bone ? 'stone' : 'fur');
  const belly = K.robot || K.human ? K.belly : mat(K.belly, 'fur');
  const dark = K.human ? mat(K.dark, 'fur') : K.dark;
  const faceMat = { c: '#ffffff', tex: null, em: K.robot ? 0.35 : 0 };
  const inner = K.bone || K.robot ? K.dark : '#e8a39a';

  // Hodet: avrundet boks med ansiktet projisert på forsiden
  const head = model((b) => {
    const ny = 5;
    const ring = [];
    const prof = K.human ? [[0.3, -0.5], [0.42, -0.32], [0.46, 0], [0.45, 0.25], [0.3, 0.46], [0, 0.52]] : [[0.22, -0.48], [0.44, -0.3], [0.5, 0], [0.44, 0.28], [0.26, 0.47], [0, 0.5]];
    const N = 10;
    for (let k = 0; k <= ny; k++) {
      const [r, y] = prof[k];
      const row = [];
      for (let i = 0; i <= N; i++) {
        const a = ((i - 0.5) / N) * Math.PI * 2;
        // Litt firkantet omriss, så ansiktet blir en stor, lesbar flate.
        const q = 1 / Math.max(Math.abs(Math.sin(a)) * 0.82 + Math.abs(Math.cos(a)) * 0.42, 0.74);
        row.push([Math.sin(a) * r * HW * Math.min(1.16, q), y * HH, Math.cos(a) * r * 0.84 * Math.min(1.12, q)]);
      }
      ring.push(row);
    }
    const uv = (p) => [clamp(p[0] / (HW * 1.02) + 0.5, 0.01, 0.99), clamp(0.5 - p[1] / (HH * 1.02), 0.01, 0.99)];
    const put = (p, q, r) => {
      const cz = (p[2] + q[2] + r[2]) / 3;
      if (cz > 0.12) b.tri(p, q, r, faceMat, uv(p), uv(q), uv(r));
      else b.tri(p, q, r, K.human && (p[1] + q[1] + r[1]) / 3 > (K.hair === 'wild' || K.hair === 'topknot' ? (cz > -0.12 ? 0.22 : -0.2) : -0.22) ? dark : fur, [p[0] + 0.5, 0.5 - p[1]], [q[0] + 0.5, 0.5 - q[1]], [r[0] + 0.5, 0.5 - r[1]]);
    };
    for (let k = 0; k < ny; k++)
      for (let i = 0; i < N; i++) {
        const A = ring[k];
        const B = ring[k + 1];
        if (k === 0) b.tri([0, prof[0][1] * HH, 0], A[i + 1], A[i], fur);
        put(A[i], A[i + 1], B[i + 1]);
        if (k < ny - 1) put(A[i], B[i + 1], B[i]);
      }
    // Ører
    const EAR = K.ears;
    for (const s of [-1, 1]) {
      if (EAR === 'point')
        b.at(s * 0.28, 0.3, -0.02, (q) => {
          q.lathe([[0.17, 0], [0, 0.42]], 4, fur, { phase: Math.PI / 4, sz: 0.6 });
          q.tri([-0.09, 0.03, 0.085], [0.09, 0.03, 0.085], [0, 0.32, 0.03], inner);
        }, { rz: -s * 0.28 });
      else if (EAR === 'round') b.ball(s * 0.36, 0.36, -0.04, 0.16, fur, { n: 7, k: 4, sz: 0.6 }).ball(s * 0.36, 0.36, 0.03, 0.1, inner, { n: 6, k: 4, sz: 0.5 });
      else if (EAR === 'long')
        b.at(s * 0.18, 0.34, -0.04, (q) => {
          q.lathe([[0.07, 0], [0.13, 0.3], [0.1, 0.56], [0, 0.7]], 6, fur, { sz: 0.5 });
          q.lathe([[0.03, 0.06], [0.08, 0.3], [0.05, 0.54]], 5, dark, { sz: 0.5 });
          q.box(0, 0.3, 0.06, 0.1, 0.42, 0.02, dark);
        }, { rz: -s * 0.16 });
      else if (EAR === 'flop') b.at(s * 0.32, 0.34, 0.08, (q) => q.extrude([[-0.14, 0.04], [0, -0.2], [0.14, 0.04], [0, 0.12]], 0.05, fur), { rx: 0.5, rz: -s * 0.3 });
      else if (EAR === 'side' || EAR === 'human') b.ball(s * (EAR === 'side' ? 0.53 : 0.48), -0.02, -0.04, EAR === 'side' ? 0.17 : 0.09, EAR === 'side' ? belly : fur, { n: 7, k: 4, sx: 0.45 });
      else if (EAR === 'frog') b.ball(s * 0.25, 0.3, 0.08, 0.17, fur, { n: 7, k: 4 });
      else if (EAR === 'stalk') {
        b.rod([s * 0.14, 0.34, 0], [s * 0.26, 0.64, 0], 0.025, fur, 4);
        b.ball(s * 0.26, 0.67, 0, 0.07, { c: '#f2f27a', em: 0.6 }, { n: 5, k: 3 });
      }
    }
    if (EAR === 'antenna') {
      b.rod([0, 0.36, 0], [0, 0.62, 0], 0.025, K.dark, 4);
      b.ball(0, 0.66, 0, 0.08, { c: '#ff5a4a', em: 0.8 }, { n: 6, k: 4 });
      for (const s of [-1, 1]) b.at(s * 0.48, 0, 0, (q) => q.cyl(0, -0.06, 0, 0.12, 0.12, K.dark, { n: 6 }), { rz: Math.PI / 2 });
    }
    if (K.mane) for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2;
      b.at(Math.sin(a) * 0.47, Math.cos(a) * 0.4, -0.06, (q) => q.cone(0, 0, 0, 0.17, 0.3, mat(K.dark, 'fur'), 5), { rz: -a });
    }
    if (K.hair === 'short') b.at(0, 0.2, -0.04, (q) => q.lathe([[0.5, -0.06], [0.5, 0.1], [0.32, 0.26], [0, 0.31]], 8, dark, { sz: 0.9 }));
    if (K.hair === 'wild') {
      // Uregjerlig hår samlet i en løs hestehale
      b.at(0, 0.2, -0.05, (q) => q.lathe([[0.49, -0.1], [0.51, 0.08], [0.34, 0.27], [0, 0.33]], 9, dark, { sz: 0.9 }));
      b.box(0, -0.06, -0.34, 0.74, 0.46, 0.16, dark, { top: 1.1 });
      for (let i = 0; i < 15; i++) { const a = -1.9 + (i / 14) * 3.8 + Math.PI; b.at(Math.sin(a) * 0.4, 0.3 - Math.abs(i - 7) * 0.02, Math.cos(a) * 0.36, (q) => q.cone(0, 0, 0, 0.09, 0.22 + 0.1 * Math.abs(Math.sin(i * 2.3)), dark, 4), { rx: -Math.cos(a) * -1.25, rz: -Math.sin(a) * 1.25 }); }
      for (const [x, l, z] of [[-0.3, 0.22, 0.28], [-0.2, 0.16, 0.34], [0.28, 0.2, 0.3], [0.06, 0.12, 0.38]]) b.at(x, 0.36, z, (q) => q.cone(0, 0, 0, 0.07, l, dark, 4), { rx: Math.PI * 0.86, rz: x * 0.8 });
      b.at(0, 0.36, -0.36, (q) => { q.ball(0, 0, 0, 0.1, '#8a5a34', { n: 6, k: 4, sy: 0.5 }); for (let i = 0; i < 6; i++) q.at((i - 2.5) * 0.035, 0.02, -0.04, (w) => w.cone(0, 0, 0, 0.06, 0.42 + 0.08 * Math.sin(i * 2), dark, 4), { rx: -1.9 - i * 0.07, rz: (i - 2.5) * 0.16 }); });
    }
    if (K.hair === 'topknot') {
      // Glatt hår, samlet stramt i en liten knute
      b.at(0, 0.24, -0.05, (q) => q.lathe([[0.5, -0.1], [0.5, 0.06], [0.34, 0.23], [0, 0.28]], 12, { c: K.dark, spec: 0.5 }, { sz: 0.88 }));
      b.box(0, -0.02, -0.33, 0.68, 0.4, 0.14, { c: K.dark, spec: 0.4 }, { top: 1.05 });
      b.ball(0, 0.5, -0.14, 0.075, '#e9e2d2', { n: 7, k: 4, sy: 0.7 }).at(0, 0.55, -0.12, (q) => q.lathe([[0.05, 0], [0.085, 0.1], [0.04, 0.2], [0, 0.21]], 7, { c: K.dark, spec: 0.5 }), { rx: -0.5 });
      for (const s of [-1, 1]) b.box(s * 0.425, 0.02, 0.1, 0.05, 0.3, 0.1, dark, { top: 1.1 });
    }
    if (K.hair === 'long') {
      b.at(0, 0.16, -0.05, (q) => q.lathe([[0.53, -0.02], [0.52, 0.14], [0.34, 0.31], [0, 0.36]], 8, dark, { sz: 0.92 }));
      b.box(0, -0.2, -0.36, 0.86, 0.74, 0.2, dark, { top: 1 });
      for (const s of [-1, 1]) b.box(s * 0.47, -0.16, -0.06, 0.13, 0.66, 0.34, dark);
    }
    // Snute (overkjeven; underkjeven er en egen modell som åpner seg)
    const z = 0.4;
    if (K.snout === 'long') {
      b.at(0, -0.14, z, (q) => q.box(0, 0, 0.12, 0.36, 0.17, 0.3, belly, { top: 0.72, topZ: 0.9 }));
      b.box(0, -0.12, z + 0.3, 0.2, 0.1, 0.08, belly, { top: 0.8 });
      b.ball(0, -0.06, z + 0.33, 0.07, '#231c22', { n: 6, k: 4, sx: 1.2 });
    } else if (K.snout === 'wide') {
      b.box(0, -0.14, z + 0.05, 0.42, 0.18, 0.2, belly, { top: 0.74, topZ: 0.8 });
      b.ball(0, -0.06, z + 0.15, 0.075, '#33211c', { n: 6, k: 4, sx: 1.3 });
    } else if (K.snout === 'small') {
      b.box(0, -0.15, z + 0.02, 0.28, 0.12, 0.1, belly, { top: 0.7 });
      b.ball(0, -0.09, z + 0.07, 0.045, K.ears === 'long' ? '#d9707c' : '#3a2a30', { n: 5, k: 3, sx: 1.3 });
    } else if (K.snout === 'pig') {
      b.at(0, -0.11, z, (q) => q.cyl(0, 0, 0, 0.17, 0.16, fur, { n: 8, cap: K.dark }), { rx: Math.PI / 2 });
      for (const s of [-1, 1]) b.box(s * 0.06, -0.11, z + 0.165, 0.045, 0.08, 0.01, '#8a3f49');
    } else if (K.snout === 'beak') b.at(0, -0.1, z, (q) => q.lathe([[0.15, 0], [0.1, 0.16], [0, 0.3]], 6, K.dark, { sx: 1.1, sz: 0.6 }), { rx: Math.PI / 2 });
    else if (K.snout === 'nose') b.box(0, -0.05, 0.43, 0.09, 0.14, 0.1, mix(rgb(K.fur), [200, 90, 60], 0.15), { top: 0.5 });
    if (!bare) buildHat(b, hat);
  });

  // Underkjeven (åpnes etter munnformen), med rød munn inni
  const JAW = { long: [0.3, 0.24, 0.5], wide: [0.36, 0.16, 0.42], small: [0.22, 0.09, 0.4], pig: [0.28, 0.1, 0.4], beak: [0.22, 0.2, 0.4] }[K.snout];
  const jaw = JAW
    ? model((b) => {
        b.box(0, -0.035, JAW[1] / 2, JAW[0], 0.07, JAW[1], K.snout === 'beak' ? K.dark : belly, { faces: { top: '#b5303c' } });
        b.box(0, 0.008, JAW[1] * 0.55, JAW[0] * 0.5, 0.02, JAW[1] * 0.6, '#ee7d86');
      })
    : null;
  const throat = JAW ? model((b) => b.box(0, -0.25, -0.1, JAW[0] * 0.84, 0.5, 0.2, '#5a1620')) : null;

  // Kroppen etter klærne
  const O = look.outfit;
  const coat = O === 'labcoat' ? '#eef0f4' : O === 'armor' ? mat('#aab4c2', 'metal') : O === 'spacesuit' ? '#e9edf2' : mat(col, 'cloth');
  const coatD = O === 'labcoat' ? '#c9ced8' : O === 'spacesuit' ? col : mix(rgb(col), [0, 0, 0], 0.28);
  const legs = O === 'spacesuit' ? '#e9edf2' : O === 'armor' ? '#78828f' : O === 'robe' ? coat : mat(O === 'suit' ? '#39405c' : '#4a5d86', 'cloth');
  const shoe = O === 'spacesuit' ? col : O === 'robe' ? '#5c4030' : '#2a2730';
  const skinM = K.robot || K.human ? K.fur : fur;
  const limb = suit ? suit.limb(col, skinM) : null;
  const body = model((b) => {
    if (suit) {
      suit.body(b, col, skinM);
      tail(b);
      return;
    }
    const prof = O === 'robe' ? [[0, -0.42], [0.44, -0.42], [0.38, -0.1], [0.33, 0.26], [0.22, 0.56], [0, 0.58]] : [[0, -0.04], [0.28, -0.04], [0.36, 0.12], [0.33, 0.34], [0.2, 0.57], [0, 0.6]];
    b.at(0, 0, 0, (q) => q.lathe(prof, 8, coat, { phase: Math.PI / 8, sz: 0.78, rep: 2 }));
    const front = 0.262;
    if (O === 'suit' || O === 'labcoat') {
      b.at(0, 0.36, front - 0.04, (q) => {
        q.tri([0, -0.2, 0.06], [0.13, 0.2, -0.03], [-0.13, 0.2, -0.03], '#f6f4ee');
        q.tri([0, -0.15, 0.075], [0.04, 0.12, 0.01], [-0.04, 0.12, 0.01], O === 'labcoat' ? col : '#c8342c');
        q.tri([-0.035, -0.12, 0.074], [0, -0.2, 0.08], [0.035, -0.12, 0.074], O === 'labcoat' ? col : '#c8342c');
      }, { rx: -0.22 });
      for (const y of [0.06, 0.15]) b.ball(0, y, front + 0.005, 0.02, coatD, { n: 4, k: 2 });
    } else if (O === 'hoodie') {
      b.at(0, 0.5, -0.04, (q) => q.ring(0.24, 0.07, coatD, { n: 8, k: 4 }), { rx: 0.3 });
      b.box(0, 0.08, front, 0.3, 0.14, 0.05, coatD, { top: 0.75 });
      for (const s of [-1, 1]) b.rod([s * 0.06, 0.42, 0.2], [s * 0.07, 0.24, 0.27], 0.012, '#f4f1e6', 3);
    } else if (O === 'vest') {
      b.at(0, 0, 0, (q) => q.lathe([[0.37, 0.1], [0.345, 0.34], [0.22, 0.55]], 8, mat('#f1ead8', 'cloth'), { phase: Math.PI / 8, sz: 0.7 }));
      for (const s of [-1, 1]) b.box(s * 0.16, 0.14, front + 0.01, 0.13, 0.11, 0.04, coatD);
    } else if (O === 'armor') {
      b.box(0, 0.3, 0.24, 0.1, 0.4, 0.1, '#d9a428');
      for (const s of [-1, 1]) b.ball(s * 0.33, 0.5, 0, 0.16, mat('#c6ced8', 'metal'), { n: 6, k: 4 });
    } else if (O === 'robe') {
      b.at(0, 0.02, 0, (q) => q.lathe([[0.385, 0], [0.375, 0.09]], 8, '#d9a428', { phase: Math.PI / 8, sz: 0.8 }));
      b.at(0, 0.5, -0.03, (q) => q.ring(0.25, 0.07, coatD, { n: 8, k: 4 }), { rx: 0.2 });
    } else if (O === 'spacesuit') {
      b.box(0, 0.28, -0.34, 0.46, 0.5, 0.2, '#c3cad4');
      b.box(0, 0.24, front, 0.24, 0.16, 0.05, coatD);
      for (const [x, c] of [[-0.07, '#ff5a4a'], [0, '#ffd94a'], [0.07, '#5be07a']]) b.box(x, 0.26, front + 0.03, 0.04, 0.04, 0.02, { c, em: 0.9 });
    } else b.box(0, 0.3, front - 0.02, 0.16, 0.16, 0.04, coatD, { top: 0.6 });
    tail(b);
  });
  function tail(b) {
    const T = K.tail;
    if (T === 'bushy')
      b.at(0, 0.06, -0.22, (q) => {
        q.lathe([[0.05, 0], [0.14, 0.18], [0.17, 0.4]], 6, fur);
        q.lathe([[0.17, 0.4], [0.1, 0.58], [0, 0.68]], 6, belly);
      }, { rx: -0.95 });
    else if (T === 'puff' || T === 'stub') b.ball(0, 0.04, -0.3, T === 'puff' ? 0.13 : 0.08, belly, { n: 6, k: 4 });
    else if (T === 'thin' || T === 'tuft' || T === 'curl') {
      b.rod([0, 0.04, -0.24], [0.1, 0.06, -0.5], 0.04, fur, 5);
      b.rod([0.1, 0.06, -0.5], [0.16, 0.36, -0.6], 0.04, fur, 5, 0.03);
      if (T === 'tuft') b.ball(0.16, 0.4, -0.6, 0.09, K.dark, { n: 5, k: 3 });
    }
  }

  const sleeve = O === 'vest' ? mat('#f1ead8', 'cloth') : O === 'shirt' ? fur : coat;
  const lk = limb?.k || 1;
  const upperOf = (s) => model((b) => {
    b.rod([0, 0.03, 0], [0, -0.27, 0], 0.105 * lk, limb ? limb.m : coat, 6, 0.09 * lk);
    if (suit?.shoulder) suit.shoulder(b, col, s);
  });
  const upper = upperOf(1);
  const upperL = suit?.shoulder ? upperOf(-1) : upper;
  const hand = limb?.hand ? limb.hand : K.robot ? K.dark : K.human ? K.fur : K.snout === 'beak' ? K.fur : O === 'spacesuit' ? col : K.ears === 'point' ? K.dark : K.fur;
  const lower = model((b) => {
    b.rod([0, 0.02, 0], [0, -0.21, 0], 0.088 * lk, limb ? limb.m : sleeve, 6, 0.082 * lk);
    if (limb && lk > 1.3) b.ball(0, 0.01, 0, 0.1, limb.joint, { n: 6, k: 4 });
    if (suit?.fore) suit.fore(b, col);
    b.box(0, -0.29, 0.01, 0.17, 0.17, 0.15, hand, { top: 0.82 });
    b.box(0.1, -0.26, 0.04, 0.06, 0.09, 0.07, hand);
  });
  const thigh = model((b) => {
    b.rod([0, 0.02, 0], [0, -0.24, 0], 0.125 * Math.min(lk, 1.3), limb ? limb.m : legs, 6, 0.11 * Math.min(lk, 1.3));
    if (suit?.thigh) suit.thigh(b, col);
  });
  const shin = model((b) => {
    const w = Math.min(lk, 1.35);
    b.rod([0, 0.02, 0], [0, -0.17, 0], 0.11 * w, limb ? limb.m : legs, 6, 0.1 * w);
    if (suit?.shin) suit.shin(b, col);
    else if (lk > 1.3) b.box(0, 0, 0.1, 0.2, 0.2, 0.1, limb.joint, { top: 0.7 });
    b.box(0, -0.2, 0.05, 0.21 * w, 0.12 * (w > 1.2 ? 1.3 : 1), 0.34 * w, limb ? limb.shoe : shoe, { top: 0.85, topZ: 0.8 });
  });
  const R = { K, sp, head, jaw, throat, jawZ: JAW?.[2] ?? 0.4, body, upper, upperL, lower, thigh, shin, faceIdx: head.mats.findIndex((m) => m.tex === null && m.em === faceMat.em && m.c[0] === 255 && m.c[1] === 255 && m.c[2] === 255), robe: suit ? Boolean(suit.robe) : O === 'robe', wears: cos?.gear || [], beak: K.snout === 'beak', ...bodyOf(look) };
  if (built.size > 60) built.clear();
  built.set(key, R);
  return R;
}

// ------------------------------------------------------------------ poser
//
// T = armen på siden mot tingen figuren snakker om, O = den andre. Hver arm: [fram, ut, albue, albue inn].
// Resten: lean (fram), side (til siden), twist (vri), head [ned, vri, tipp], crouch, bein [fram, kne].

const P = (T, O, o = {}) => [...T, ...O, o.lean || 0, o.side || 0, o.twist || 0, ...(o.head || [0, 0, 0]), o.crouch || 0, ...(o.LT || [0, 0]), ...(o.LO || [0, 0]), o.spread ?? 0.06];

export const POSES = {
  rest: P([0.05, 0.18, 0.15, 0], [0.05, 0.18, 0.15, 0]),
  present: P([0.35, 1.25, 0.35, 0.1], [0.1, 0.35, 0.5, 0.2], { side: -0.06, twist: 0.2, head: [0, 0.35, 0.08] }),
  point: P([0.3, 1.62, 0.02, 0], [0.1, 0.55, 1.5, 0.6], { side: 0.08, twist: 0.3, head: [0, 0.5, 0] }),
  pointup: P([0.1, 2.75, 0, 0], [0.1, 0.5, 1.4, 0.6], { head: [-0.25, 0.1, 0.05] }),
  open: P([0.75, 0.75, 0.75, -0.25], [0.75, 0.75, 0.75, -0.25], { lean: -0.04 }),
  shrug: P([0.5, 0.85, 1.15, -0.9], [0.5, 0.85, 1.15, -0.9], { head: [0.05, 0, 0.22], lean: -0.05 }),
  think: P([1.05, 0.05, 1.95, 0.35], [0.75, 0.1, 1.35, 0.9], { head: [-0.08, 0.2, 0.14], side: 0.04 }),
  hips: P([-0.15, 0.95, 0.35, 1.5], [-0.15, 0.95, 0.35, 1.5], { lean: -0.06, spread: 0.16 }),
  up: P([0.1, 2.6, 0.15, 0], [0.1, 2.6, 0.15, 0], { lean: -0.08, head: [-0.15, 0, 0], spread: 0.16 }),
  one: P([1.5, 0.3, 1.35, 0], [0.1, 0.55, 1.3, 0.6], { head: [0, 0, -0.08], lean: 0.05 }),
  fists: P([0.95, 0.3, 1.5, 0.3], [0.95, 0.3, 1.5, 0.3], { lean: 0.12, spread: 0.14 }),
  facepalm: P([1.65, 0, 1.75, 0.55], [0.1, 0.2, 0.2, 0], { lean: 0.16, head: [0.32, -0.1, 0.08] }),
  cower: P([2.2, 0.5, 1.6, 0.5], [2.2, 0.5, 1.6, 0.5], { lean: 0.4, head: [0.25, 0, 0], crouch: 0.2, LT: [0.95, 1.5], LO: [0.95, 1.5], spread: 0.16 }),
  lookup: P([2.15, 0.35, 1.25, 0.5], [0.1, 0.5, 1.2, 0.8], { lean: -0.12, head: [-0.45, 0.35, 0] }),
  wide: P([0.2, 1.7, 0.25, 0], [0.2, 1.7, 0.25, 0], { lean: -0.06, spread: 0.2 }),
  leanin: P([0.5, 0.35, 1.1, 0.2], [-0.35, 0.4, 0.25, 0], { lean: 0.26, head: [-0.2, 0.1, 0.12], LT: [0.35, 0.1], LO: [-0.3, 0.1] }),
  hero: P([2.1, 0.5, 0.05, 0], [-0.15, 0.95, 0.35, 1.5], { lean: -0.05, head: [-0.2, 0.2, 0], spread: 0.2 }),
  slump: P([0.35, 0.08, 0.1, 0], [0.35, 0.08, 0.1, 0], { lean: 0.16, head: [0.2, 0, 0.08], crouch: 0.02 }),
  shock: P([1.3, 0.95, 1.95, 0.25], [1.3, 0.95, 1.95, 0.25], { lean: -0.2, head: [-0.08, 0, 0], spread: 0.16 }),
  kick: P([0.5, 0.9, 0.8, 0], [0.9, 0.4, 1.4, 0.3], { lean: -0.2, LT: [1.35, 0.15], twist: 0.3 }),
  flat: P([0.1, 1.4, 0.1, 0], [0.1, 1.5, 0.1, 0], { head: [0, 0.2, 0.1], spread: 0.2 }),
};
export const POSE_N = POSES.rest.length;

/** Bevegelse oppå posen (gange, løp, vinking, dans …). Endrer vektoren p på stedet. */
export function addMotion(p, kind, t, k = 1) {
  const s = Math.sin;
  switch (kind) {
    case 'walk':
    case 'run': {
      const w = kind === 'run' ? 15 : 9;
      const A = (kind === 'run' ? 1.05 : 0.6) * k;
      const a = s(t * w);
      p[15] += a * A;
      p[17] -= a * A;
      p[16] += Math.max(0, -Math.cos(t * w)) * A * 1.25;
      p[18] += Math.max(0, Math.cos(t * w)) * A * 1.25;
      p[0] += (-a * A * 0.9 - p[0] * 0.8) * k;
      p[4] += (a * A * 0.9 - p[4] * 0.8) * k;
      if (kind === 'run') {
        for (const i of [2, 6]) p[i] += (1.5 - p[i]) * k;
        for (const i of [1, 5]) p[i] += (0.2 - p[i]) * k;
        p[8] += 0.25 * k;
      }
      break;
    }
    case 'wave':
      p[3] += s(t * 13) * 0.5 * k;
      p[1] += s(t * 13) * 0.1 * k;
      break;
    case 'shake':
      p[2] += s(t * 22) * 0.28 * k;
      p[6] -= s(t * 22) * 0.28 * k;
      break;
    case 'dance':
      p[9] += s(t * 7) * 0.2 * k;
      p[10] += s(t * 3.5) * 0.4 * k;
      p[1] += s(t * 7) * 0.6 * k;
      p[5] -= s(t * 7) * 0.6 * k;
      p[15] += Math.max(0, s(t * 7)) * 0.6 * k;
      p[17] += Math.max(0, -s(t * 7)) * 0.6 * k;
      break;
    case 'tremble':
      p[9] += s(t * 46) * 0.03 * k;
      p[13] += s(t * 41) * 0.05 * k;
      break;
    case 'flail':
      p[1] += s(t * 17) * 0.5 * k;
      p[5] += s(t * 17 + 2) * 0.5 * k;
      p[15] += s(t * 14) * 0.5 * k;
      p[17] -= s(t * 14) * 0.5 * k;
      break;
    default:
  }
  return p;
}

// ------------------------------------------------------------------ armer som følger våpenet
//
// Når figuren holder noe (s.hold = { id, g: hånden, d: retning, two: avstand til den andre hånden }), regnes
// skulder → albue → hånd ut fra der våpenet er. Da sitter grepet alltid i hånden, uansett positur.

const L1 = 0.26;
const L2 = 0.29;
const unit = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const crossV = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dotV = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Albue og hånd for en arm. sd = +1/−1 (siden). */
function reach(sd, T) {
  const S = [sd * 0.3, 0.5, 0];
  const v = [T[0] - S[0], T[1] - S[1], T[2] - S[2]];
  const L = Math.max(0.12, Math.min(L1 + L2 - 0.004, Math.hypot(...v)));
  const d = unit(v);
  const a = (L1 * L1 - L2 * L2 + L * L) / (2 * L);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  // Albuen peker ut, ned og litt bakover.
  let q = [sd * 0.75, -0.7, -0.35];
  const k = dotV(q, d);
  q = unit([q[0] - d[0] * k, q[1] - d[1] * k, q[2] - d[2] * k]);
  return { S, E: [0, 1, 2].map((i) => S[i] + d[i] * a + q[i] * h), H: [0, 1, 2].map((i) => S[i] + d[i] * L) };
}

/** Matrise med y-aksen langs `y` og x-aksen så nær `x` som mulig. */
function frame(o, y, x) {
  const Y = unit(y);
  let k = dotV(x, Y);
  let X = [x[0] - Y[0] * k, x[1] - Y[1] * k, x[2] - Y[2] * k];
  if (Math.hypot(...X) < 0.05) { k = Y[1]; X = [-Y[0] * k, 1 - Y[1] * k, -Y[2] * k]; }
  X = unit(X);
  const Z = crossV(X, Y);
  return new Float64Array([X[0], Y[0], Z[0], o[0], X[1], Y[1], Z[1], o[1], X[2], Y[2], Z[2], o[2]]);
}
const bone = (a, b) => frame(a, [a[0] - b[0], a[1] - b[1], a[2] - b[2]], [1, 0, 0]);

/** Overkroppen til figuren som matrise (samme som drawActor bruker). */
function torsoOf(A, s) {
  const p = s.p;
  const side = s.side || 1;
  const sc = (s.scale || 1) * (A.scale || 1);
  const sq = s.sq || 0;
  const root = trs(s.x || 0, s.y || 0, s.z || 0, s.pitch || 0, s.yaw || 0, s.roll || 0, sc * (A.wide || 1) * (1 + sq * 0.5), sc * (1 - sq), sc * (A.wide || 1) * (1 + sq * 0.5));
  return mul(root, trs(0, 0.5 - p[14], 0, p[8], p[10] * side, -p[9] * side));
}

// Kroppen som enkle former i overkroppens rom: [fra, til, radius].
const BODY = [[[0, -0.8, 0], [0, -0.05, 0], 0.3], [[0, -0.05, 0], [0, 0.46, 0], 0.4], [[0, 0.95, 0.02], [0, 1.02, 0.02], 0.55]];
const away = (P, a, b, R) => {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const k = Math.min(1, Math.max(0, dotV([P[0] - a[0], P[1] - a[1], P[2] - a[2]], ab) / (dotV(ab, ab) || 1)));
  const v = [0, 1, 2].map((i) => P[i] - a[i] - ab[i] * k);
  const l = Math.hypot(...v);
  return l >= R ? null : l < 1e-4 ? [0, 0, R] : v.map((x) => (x / l) * (R - l));
};
/**
 * Flytter hånden og vrir våpenet akkurat så mye at det ikke går gjennom figurens egen kropp, motstanderen (s.foe)
 * eller bakken. sd = hvilken hånd.
 */
export function clearHold(A, s, hold = s.hold, sd = 1) {
  if (hold.ok) return hold;
  const len = (getGear(hold.id)?.len || 1) * (hold.k ?? 1);
  const M = torsoOf(A, s);
  const g = [...hold.g];
  let d = unit(hold.d);
  for (let it = 0; it < 16; it++) {
    const { H } = reach(sd, g);
    let hit = false;
    for (let n = 0; n <= 10; n++) {
      const k = -0.3 + ((len + 0.3) * n) / 10;
      const P = [H[0] + d[0] * k, H[1] + d[1] * k, H[2] + d[2] * k];
      let c = null;
      for (const [a, b, R] of BODY) { const q = away(P, a, b, R + (k < 0.2 ? -0.06 : 0.03)); if (q && (!c || dotV(q, q) > dotV(c, c))) c = q; }
      const w = apply(M, ...P);
      let o = null;
      if (s.foe && k > 0.25) { const F = s.foe; o = away(w, [F.x, F.y - 0.2, F.z], [F.x, F.y + 1.5 * F.k, F.z], 0.36 * F.k); }
      if (!s.deep && w[1] < 0.04) o = [o?.[0] || 0, 0.04 - w[1] + (o?.[1] || 0), o?.[2] || 0];
      if (o) { const K = (A.scale || 1) ** 2; const L = [0, 1, 2].map((i) => (M[i] * o[0] + M[4 + i] * o[1] + M[8 + i] * o[2]) / K); c = c ? c.map((x, i) => x + L[i]) : L; }
      if (!c) continue;
      hit = true;
      for (let i = 0; i < 3; i++) { g[i] += c[i] * (k < 0.3 ? 0.4 : 0.12); d[i] += (c[i] * k * 0.6) / (len * len); }
      d = unit(d);
    }
    if (!hit) break;
  }
  return { ...hold, g, d, ok: true };
}

/** Der våpenet er i verden: { hand, mid, tip } (til spor, gnister og lys), eller null. */
export function weaponAt(A, s) {
  const G = s.hold && getGear(s.hold.id);
  if (!G) return null;
  const M = torsoOf(A, s);
  const h = (s.hold = clearHold(A, s));
  const { H } = reach(1, h.g);
  const d = unit(h.d);
  const at = (k) => apply(M, H[0] + d[0] * k, H[1] + d[1] * k, H[2] + d[2] * k);
  return { hand: at(0), mid: at(G.len * 0.62), tip: at(G.len), G };
}

let knife = null;
const KNIFE = () => (knife = knife || model((b) => b.cyl(0, -0.12, 0, 0.026, 0.2, '#4a2f20', { n: 6 }).extrude([[-0.03, 0.08], [0.03, 0.08], [0.03, 0.26], [-0.02, 0.36]], 0.014, { ...mat('#dde5ec', 'plate'), spec: 1 })));
const MOUTH_OPEN = { X: 0, A: 0, B: 0.28, C: 0.6, D: 1, E: 0.65, F: 0.35, G: 0.22, H: 0.45 };
// Munnformene fra leppesynken som tall, så de kan gli over i hverandre (tegnene er forklart i server/pipeline/lipsync.js).
const mo = (o, w, r, t, g) => ({ o, w, r, t, g });
export const MOUTHS = { X: mo(0, 0.6, 0, 0, 0), A: mo(0, 0.74, 0, 0, 0), B: mo(0.22, 0.9, 0, 1, 0), C: mo(0.55, 0.88, 0, 0.6, 0), D: mo(1, 0.98, 0, 0.6, 0), E: mo(0.7, 0.5, 1, 0, 0), F: mo(0.34, 0.2, 1, 0, 0), G: mo(0.14, 0.74, 0, 1, 1), H: mo(0.45, 0.7, 0, 0.6, 0) };
/** Munnen på et tidspunkt mellom to bilder i munnsporet (pos i bilder). Lukkede lepper (m/b/p) beholdes helt lukket. */
export function mouthAt(track, pos) {
  const i = Math.floor(pos);
  const a = MOUTHS[track[i]] || MOUTHS.X;
  const b = MOUTHS[track[i + 1]] || MOUTHS.X;
  const k = pos - i;
  const v = k * k * (3 - 2 * k);
  const q = {};
  for (const n of ['o', 'w', 'r', 't', 'g']) q[n] = a[n] + (b[n] - a[n]) * v;
  return q;
}
export const mouthOpen = (c) => MOUTH_OPEN[c] ?? 0;

/**
 * Tegner en figur.
 * s: { x, y, z, yaw, scale, sq (sammentrykking), p (positur), eyes, gaze, mouth ('X','A'…), side (+1/−1: hvor tingen er), roll, boom, flash }
 * o: { shadow } tegner skyggen i stedet.
 */
export function drawActor(r, A, s, o = {}) {
  const p = s.p;
  const side = s.side || 1;
  const sq = s.sq || 0;
  const m = { shadow: o.shadow, boom: s.boom || 0, flash: s.flash || null, em: s.em || 0 };
  const M = s.mouthP || MOUTHS[s.mouth] || MOUTHS.X;
  const open = s.mouthP ? M.o : mouthOpen(s.mouth);
  const sc = (s.scale || 1) * (A.scale || 1);
  // Brede figurer er brede i kroppen, ikke i ansiktet, og høye figurer har ikke like mye større hode.
  const W = A.wide || 1;
  const hk = (A.scale || 1) > 1 ? (A.scale || 1) ** -0.55 : 1;
  // Utstyr: [{ id, k (størrelse 0–1 mens det tas på) }]. Ting i hånden holdes loddrett når de skal pekes oppover.
  const gear = (at, swing = 0, out = 0, lean = 0) => {
    for (const w of s.gear || []) {
      const G = getGear(w.id);
      if (!G || G.at !== at || w.k <= 0.01 || (G.holds && s.hold)) continue;
      if (at === 'hand' || at === 'off') {
        const up = G.up ? [swing * 0.75 - lean * 0.6, 0, -out * 0.75] : [0.1, 0, 0];
        r.with(() => r.with(() => r.mesh(G.mesh, m), 0, 0, 0, up[0], 0, up[2], w.k), 0, -0.29, 0.02);
      } else if (G.flap) r.with(() => r.mesh(G.mesh, m), 0, 0, 0, 0, 0, 0, w.k * (1 + 0.1 * Math.sin((s.t || 0) * 5)), w.k * (1 + 0.06 * Math.sin((s.t || 0) * 5)), w.k);
      else if (G.cloth) r.with(() => r.mesh(G.mesh, m), 0, 0.5 * (1 - w.k), 0, 0.12 + (s.wind || 0) * 0.5 + 0.06 * Math.sin((s.t || 0) * 4), 0, 0.05 * Math.sin((s.t || 0) * 3), w.k);
      else r.with(() => r.mesh(G.mesh, m), 0, 0, 0, 0, 0, 0, w.k);
    }
  };
  r.with(
    () => {
      const hip = 0.5 - p[14];
      // Bein
      if (!A.robe)
        for (const sd of [1, -1]) {
          const T = sd === side;
          const f = p[T ? 15 : 17];
          const kn = p[T ? 16 : 18];
          r.with(() => {
            r.mesh(A.thigh, m);
            r.with(() => r.mesh(A.shin, m), 0, -0.24, 0, kn);
          }, sd * 0.17, hip, 0, -f, 0, sd * p[19]);
        }
      // Overkroppen
      r.with(
        () => {
          r.mesh(A.body, m);
          gear('body');
          gear('back');
          const hold = s.hold && getGear(s.hold.id) ? (s.hold = clearHold(A, s)) : null;
          const left = hold && s.hold2 && getGear(s.hold2.id) ? (s.hold2 = clearHold(A, s, s.hold2, -1)) : null;
          const main = hold ? reach(1, hold.g) : null;
          if (hold) {
            r.push();
            r.m = mul(r.m, frame(main.H, hold.d, hold.e || [0, 0, 1]));
            r.move(0, 0, 0, 0, 0, 0, hold.k ?? 1);
            r.mesh(getGear(hold.id).mesh, m);
            r.pop();
          }
          for (const sd of [1, -1]) {
            const i = sd === side ? 0 : 4;
            const two = hold ? hold.two ?? getGear(hold.id).two : 0;
            if (hold && (sd > 0 || two || hold.off || left)) {
              const d = unit(hold.d);
              const j = sd > 0 ? main : left ? reach(-1, left.g) : reach(-1, two ? [main.H[0] + d[0] * two, main.H[1] + d[1] * two, main.H[2] + d[2] * two] : hold.off);
              r.push();
              r.m = mul(r.m, bone(j.S, j.E));
              r.mesh(sd > 0 ? A.upper : A.upperL, m);
              r.pop();
              r.push();
              r.m = mul(r.m, bone(j.E, j.H));
              r.mesh(A.lower, m);
              if (sd < 0) gear('off');
              r.pop();
              if (sd < 0 && (left || hold.tool)) {
                // Våpenet (eller kniven) i den andre hånden
                r.push();
                r.m = mul(r.m, left ? frame(j.H, left.d, [0, 0, 1]) : frame(j.H, hold.tool.d, [0, 0, 1]));
                r.mesh(left ? getGear(left.id).mesh : KNIFE(), m);
                r.pop();
              }
              continue;
            }
            r.with(
              () => {
                r.mesh(sd > 0 ? A.upper : A.upperL, m);
                r.with(() => { r.mesh(A.lower, m); gear(sd === side ? 'hand' : 'off', p[i] + p[i + 2], sd * (p[i + 1] + p[i + 3] * -1), p[8]); }, 0, -0.26, 0, -p[i + 2], 0, -sd * p[i + 3]);
              },
              sd * 0.3,
              0.5,
              0,
              -p[i],
              0,
              sd * p[i + 1],
            );
          }
          r.with(
            () => {
              const ft = faceTex(A.sp, s.eyes || 'open', s.gaze || 0, A.jaw ? MOUTHS.X : M);
              const head = o.shadow ? A.head : { ...A.head, mats: A.head.mats.map((q, i) => (i === A.faceIdx ? { ...q, tex: ft } : q)) };
              r.mesh(head, m);
              gear('head');
              if (A.jaw) {
                const drop = open * 0.42;
                r.with(() => r.mesh(A.jaw, m), 0, A.beak ? -0.14 : -0.225, A.jawZ - 0.02, drop);
                if (open > 0.1 && !o.shadow) r.with(() => r.mesh(A.throat, m), 0, A.beak ? -0.12 : -0.2, A.jawZ + 0.012, 0, 0, 0, 1, open * 0.36, 1);
              }
            },
            0,
            0.92,
            0.02,
            p[11],
            p[12] * side,
            -p[13] * side,
            hk / W ** 0.8,
            hk,
            hk / W ** 0.8,
          );
        },
        0,
        hip,
        0,
        p[8],
        p[10] * side,
        -p[9] * side,
      );
    },
    s.x || 0,
    s.y || 0,
    s.z || 0,
    s.pitch || 0,
    s.yaw || 0,
    s.roll || 0,
    sc * W * (1 + sq * 0.5),
    sc * (1 - sq),
    sc * W * (1 + sq * 0.5),
  );
}
