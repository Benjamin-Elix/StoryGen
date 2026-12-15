// Animasjon for tegnefilmfigurene: regner ut posituren (ledd, ansikt, munn) for et tidspunkt t.
//
// Alt er rene funksjoner av t – bildene rendres i vilkårlig rekkefølge i flere tråder. Derfor lages
// en «plan» per scene (bildeutsnitt, gange, gester i takt med ordene, blunk, blikk) én gang, og
// posituren for hvert bilde regnes ut fra planen.
//
// Gestene beskrives «kanonisk»: figuren vender mot høyre (+x). Armen som gestikulerer («g») er på
// +x-siden, den andre armen («k», som bærer en eventuell rekvisitt) på −x-siden. Alt speilvendes
// når figuren vender mot venstre.
import { hashString, hash01, mulberry32, clamp, lerp, easeInOutSine, easeOutCubic } from '../rng.js';
import { prepareLook } from './draw.js';
import { TOON_FPS, SETS } from './data.js';
import { TABLE_H, PODIUM_H, isSeat } from './sets.js';

const TAU = Math.PI * 2;
const HP = Math.PI / 2;
const BLEND = 0.26; // sekunder fra én gest til den neste
const FACE_BLEND = 0.3;
const frac = (v) => v - Math.floor(v);

// Litt «sprett» forbi målet når en gest settes (gir liv).
const backOut = (u) => {
  const c1 = 1.25;
  const v = u - 1;
  return 1 + (c1 + 1) * v * v * v + c1 * v * v;
};

// ------------------------------------------------------------------ bildeutsnitt

/** Figurens størrelse (piksler per figur-enhet, som andel av bildehøyden) og hvor bakken er, per utsnitt. */
export const SHOT_LAYOUT = {
  landscape: {
    wide: { scale: 0.62, ground: 0.95, zoom: 1.04 },
    medium: { scale: 0.95, ground: 1.25, zoom: 1.12 },
    close: { scale: 1.48, ground: 1.7, zoom: 1.22 },
  },
  portrait: {
    wide: { scale: 0.4, ground: 0.84, zoom: 1.04 },
    medium: { scale: 0.6, ground: 1.0, zoom: 1.12 },
    close: { scale: 0.95, ground: 1.25, zoom: 1.22 },
  },
};

export function shotLayout(portrait, type, n = 1) {
  const L = SHOT_LAYOUT[portrait ? 'portrait' : 'landscape'][type] || SHOT_LAYOUT.landscape.wide;
  if (type !== 'wide' || n <= 1) return L;
  // Flere figurer i bildet: litt mindre, så de får plass ved siden av hverandre.
  const k = portrait ? (n === 2 ? 0.86 : 0.7) : n === 2 ? 1 : 0.9;
  return { ...L, scale: L.scale * k };
}

// ------------------------------------------------------------------ munnformer

// Hvor åpen munnen er for hver munnform (brukes til hodenikk og pust i takt med talen).
const VIS_E = { X: 0, A: 0.08, B: 0.32, C: 0.62, D: 1, E: 0.7, F: 0.45, G: 0.3, H: 0.5 };
const CH_VIS = {
  a: 'D', e: 'C', i: 'C', o: 'E', u: 'F', y: 'C', w: 'F', q: 'F',
  m: 'A', b: 'A', p: 'A', f: 'G', v: 'G',
  l: 'C', h: 'C', r: 'B', s: 'B', z: 'B', t: 'B', d: 'B', n: 'B', k: 'B', g: 'B', c: 'B', j: 'B', x: 'B',
};

/** Munnform ut fra teksten (når lydanalysen mangler): 12 former i sekundet, vokaler vinner. */
function wordViseme(words, t) {
  let lo = 0;
  let hi = words.length - 1;
  let w = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const x = words[mid];
    if (t < x.start) hi = mid - 1;
    else if (t >= x.end) lo = mid + 1;
    else {
      w = x;
      break;
    }
  }
  if (!w) return 'X';
  const letters = String(w.text).toLowerCase().replace(/[^a-z]/g, '');
  if (!letters) return 'C';
  const n = Math.max(1, Math.round((w.end - w.start) * 12));
  const k = Math.min(n - 1, Math.floor((t - w.start) * 12));
  const a = Math.floor((k / n) * letters.length);
  const b = Math.max(a + 1, Math.floor(((k + 1) / n) * letters.length));
  const slice = letters.slice(a, b);
  for (const ch of slice) if ('aeiouy'.includes(ch)) return CH_VIS[ch];
  return CH_VIS[slice[0]] || 'B';
}

function visemeAt(A, t) {
  if (!A.talk || t < A.a0 || t >= A.a1) return 'X';
  if (A.mouth) {
    const ch = A.mouth[Math.floor((t - A.a0) * TOON_FPS)];
    return ch && VIS_E[ch] !== undefined ? ch : 'X';
  }
  return A.words ? wordViseme(A.words, t) : 'X';
}

function talkEnergy(A, t) {
  if (!A.talk || t < A.a0 - 0.1 || t > A.a1 + 0.1) return 0;
  const f = 1 / TOON_FPS;
  return (VIS_E[visemeAt(A, t - f)] + 2 * VIS_E[visemeAt(A, t)] + VIS_E[visemeAt(A, t + f)]) / 4;
}

// ------------------------------------------------------------------ ledd (2-ledds IK)

/** Albue (kne) og håndledd (ankel): fra skulder S mot målet, albuen bøyes mot (px, py). */
function solveLimb(sx, sy, tx, ty, a, b, px, py) {
  let dx = tx - sx;
  let dy = ty - sy;
  let d = Math.hypot(dx, dy);
  if (d < 1e-6) {
    dx = 0;
    dy = 1;
    d = 1;
  }
  const dd = clamp(d, Math.abs(a - b) + 0.02, (a + b) * 0.995);
  const ux = dx / d;
  const uy = dy / d;
  const wx = sx + ux * dd;
  const wy = sy + uy * dd;
  const A = Math.acos(clamp((a * a + dd * dd - b * b) / (2 * a * dd), -1, 1));
  const base = Math.atan2(uy, ux);
  const e1x = sx + a * Math.cos(base + A);
  const e1y = sy + a * Math.sin(base + A);
  const e2x = sx + a * Math.cos(base - A);
  const e2y = sy + a * Math.sin(base - A);
  const mx = (sx + wx) / 2;
  const my = (sy + wy) / 2;
  const d1 = (e1x - mx) * px + (e1y - my) * py;
  const d2 = (e2x - mx) * px + (e2y - my) * py;
  return d1 >= d2 ? { ex: e1x, ey: e1y, wx, wy } : { ex: e2x, ey: e2y, wx, wy };
}

function lerpAngle(a, b, u) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return a + d * u;
}

/** Glir mellom to armstillinger og beholder armlengdene. */
function blendArm(S, P, Q, u, a, b) {
  if (u >= 1 && u <= 1) return Q;
  let ex = lerp(P.ex, Q.ex, u);
  let ey = lerp(P.ey, Q.ey, u);
  let wx = lerp(P.wx, Q.wx, u);
  let wy = lerp(P.wy, Q.wy, u);
  let dx = ex - S[0];
  let dy = ey - S[1];
  let d = Math.hypot(dx, dy) || 1;
  ex = S[0] + (dx / d) * a;
  ey = S[1] + (dy / d) * a;
  dx = wx - ex;
  dy = wy - ey;
  d = Math.hypot(dx, dy) || 1;
  wx = ex + (dx / d) * b;
  wy = ey + (dy / d) * b;
  const pa = P.pa == null ? Q.pa : Q.pa == null ? P.pa : lerpAngle(P.pa, Q.pa, clamp(u, 0, 1));
  return { ex, ey, wx, wy, hand: u < 0.5 ? P.hand : Q.hand, front: u < 0.5 ? P.front : Q.front, pa };
}

const mirrorArm = (a) => ({ ex: -a.ex, ey: a.ey, wx: -a.wx, wy: a.wy, hand: a.hand, front: a.front, pa: a.pa == null ? null : Math.PI - a.pa });

/** Kanoniske armer (g, k) → armer på skjermen (L, R). */
const toScreen = (g, k, dir) => (dir > 0 ? { L: k, R: g } : { L: mirrorArm(g), R: mirrorArm(k) });

// ------------------------------------------------------------------ gester

// Mål for hånden: relativt til egen skulder (i armlengder, x utover), til hodet (i hoderadier),
// eller til kroppen (figur-enheter). (ex, ey): hvor albuen skal peke. pa: rekvisittens vinkel.
const at = (c, s, dx, dy, ex, ey, h = 'open', f = null, pa) => {
  const S = s > 0 ? c.Sg : c.Sk;
  return { x: S[0] + s * dx * c.R, y: S[1] + dy * c.R, px: s * ex, py: ey, h, f, pa };
};
const atFace = (c, s, dx, dy, ex, ey, h = 'open', f = 'face', pa) => ({ x: c.head[0] + s * dx * c.r, y: c.head[1] + dy * c.r, px: s * ex, py: ey, h, f, pa });
const atBody = (c, s, x, dy, ex, ey, h = 'open', f = null, pa) => ({ x: s * x, y: c.m.shY + dy, px: s * ex, py: ey, h, f, pa });

const rest = (c, s) => at(c, s, 0.12, 0.95, 0.6, 1);
const hips = (c, s) => ({ x: s * (c.m.hipW / 2 + c.m.belly + 0.035), y: c.m.hipY - 0.035, px: s, py: -0.15, h: 'fist', f: null });
// Rister (redd) – samme for alle bilder med samme tid.
const shiver = (c, s, k = 0.012) => (hash01(Math.floor(c.t * 24) * 31 + (s > 0 ? 7 : 3)) - 0.5) * k;

/**
 * g/k: armmål for armen som gestikulerer / den andre armen. both: tohånds-gest (en liten rekvisitt
 * følger med). body: endringer på kroppen. face: hvor mye figuren snur seg (kanonisk, mot +x).
 */
export const GESTURES = {
  rest: { g: rest, k: rest },
  hips: { g: hips, k: hips, both: true },
  explain: { g: (c, s) => at(c, s, 0.42, 0.55, 0.3, 1) },
  explainLow: { g: (c, s) => at(c, s, 0.3, 0.75, 0.4, 1) },
  both: { g: (c, s) => at(c, s, 0.45, 0.5, 0.3, 1), k: (c, s) => at(c, s, 0.45, 0.53, 0.3, 1), both: true },
  wide: { g: (c, s) => at(c, s, 0.8, 0.12, 0.1, 1), k: (c, s) => at(c, s, 0.78, 0.15, 0.1, 1), both: true, face: 0.12, brows: { y: 0.06 } },
  present: { g: (c, s) => at(c, s, 0.9, 0.24, 0, 1), face: 0.6 },
  point: { g: (c, s) => at(c, s, 0.96, -0.16, 0, 1, 'point'), k: hips, face: 0.62 },
  // Pekefinger i været: albuen ut til siden, underarmen rett opp.
  pointUp: { g: (c, s) => at(c, s, 0.55, -0.45, 1, 1, 'point', 'face'), brows: { y: 0.08 } },
  cheer: { g: (c, s) => at(c, s, 0.42, -0.9, 1, 0, 'fist', 'face'), k: (c, s) => at(c, s, 0.4, -0.88, 1, 0, 'fist', 'face'), both: true, raise: true, face: 0.1 },
  shrug: {
    g: (c, s) => at(c, s, 0.66, 0.42, 0.2, 1),
    k: (c, s) => at(c, s, 0.64, 0.44, 0.2, 1),
    both: true,
    body: { shoulder: 0.035, headTilt: 0.1 },
    brows: { y: 0.12, inner: -0.25 },
    face: 0.12,
  },
  cross: { g: (c, s) => atBody(c, s, -0.07, 0.14, 1, 0.5, 'fist', 'chest'), k: (c, s) => atBody(c, s, -0.075, 0.16, 1, 0.5, 'fist', 'chest'), both: true },
  chin: {
    g: (c, s) => atFace(c, s, 0.12, 1.08, 0.2, 1, 'fist', 'face'),
    k: (c, s) => atBody(c, s, -0.03, 0.2, 1, 0.6, 'fist', 'chest'),
    eyes: { lx: 0.35, ly: -0.55 },
    brows: { asym: 0.12 },
  },
  cower: {
    g: (c, s) => {
      const q = atFace(c, s, 0.82, 0.78, 0.5, 1, 'open', 'face');
      q.x += shiver(c, s);
      return q;
    },
    k: (c, s) => {
      const q = atFace(c, s, 0.82, 0.78, 0.5, 1, 'open', 'face');
      q.x += shiver(c, s);
      return q;
    },
    both: true,
    body: { crouch: 0.07, lean: -0.09, shoulder: 0.03 },
    face: 0.22,
  },
  fistUp: {
    g: (c, s) => {
      const q = at(c, s, 0.5, -0.78, 1, 0.2, 'fist', 'face');
      q.x += Math.sin(c.t * TAU * 4.5) * 0.02;
      q.y += Math.sin(c.t * TAU * 9) * 0.012;
      return q;
    },
    k: (c, s) => at(c, s, 0.3, 0.72, 0.6, 1, 'fist'),
    raise: true,
    body: { lean: 0.03 },
    face: 0.3,
  },
  wave: {
    g: (c, s) => {
      const q = at(c, s, 0.5, -0.62, 1, 0.6, 'open', 'face');
      const w = Math.sin(c.t * TAU * 2.3) * 0.11 * c.R;
      q.x += w;
      q.y += Math.abs(w) * 0.25;
      return q;
    },
    face: 0.18,
    brows: { y: 0.05 },
  },
  facepalm: {
    g: (c, s) => atFace(c, s, -0.05, -0.18, 0.6, 1, 'open', 'face'),
    body: { headY: 0.012, headTilt: -0.07 },
    eyes: { open: 0 },
    brows: { inner: -0.3 },
  },
  hold: {
    g: (c, s) => atBody(c, s, 0.055, 0.2, 1, 0.6, 'fist', 'chest'),
    k: (c, s) => atBody(c, s, 0.055, 0.21, 1, 0.6, 'fist', 'chest'),
    both: true,
    body: { headY: 0.012, headTilt: 0.04 },
    eyes: { ly: 0.75 },
    face: 0.15,
  },
  guard: { g: (c, s) => at(c, s, 0.32, 0.3, 0.3, 1, 'fist'), k: (c, s) => at(c, s, 0.3, 0.32, 0.3, 1, 'fist'), both: true },
  chest: { g: (c, s) => atBody(c, s, 0.05, 0.13, 1, 1, 'open', 'chest'), face: 0.18 },
  fist: { g: (c, s) => at(c, s, 0.36, 0.32, 0.4, 1, 'fist'), brows: { inner: 0.25 } },
  clutch: { g: (c, s) => atBody(c, s, 0.03, 0.15, 1, 1, 'fist', 'chest'), k: (c, s) => atBody(c, s, 0.03, 0.16, 1, 1, 'fist', 'chest'), both: true, body: { shoulder: 0.02 } },
  handsUp: { g: (c, s) => at(c, s, 0.62, -0.22, 1, 0.5, 'open', 'face'), k: (c, s) => at(c, s, 0.6, -0.2, 1, 0.5, 'open', 'face'), both: true, body: { lean: -0.04 }, brows: { y: 0.12 } },
  cheeks: { g: (c, s) => atFace(c, s, 0.98, 0.42, 0.3, 1, 'open', 'face'), k: (c, s) => atFace(c, s, 0.98, 0.42, 0.3, 1, 'open', 'face'), both: true, brows: { y: 0.14 } },
  shh: { g: (c, s) => atFace(c, s, 0.08, 0.98, 0.3, 1, 'point', 'face'), body: { crouch: 0.03, lean: 0.06 }, face: 0.25 },
  slump: { g: (c, s) => at(c, s, 0.06, 0.97, 0.3, 1), k: (c, s) => at(c, s, 0.06, 0.97, 0.3, 1), both: true, body: { shoulder: -0.025, headY: 0.018, lean: 0.05 }, eyes: { ly: 0.6 } },
  bow: { g: (c, s) => atBody(c, s, 0.03, 0.13, 1, 1, 'open', 'chest'), body: { lean: 0.5, headY: 0.012 }, eyes: { open: 0 }, face: 0.6 },
  sneak: { g: (c, s) => at(c, s, 0.42, 0.3, 0.4, 1), k: (c, s) => at(c, s, 0.4, 0.32, 0.4, 1), both: true, body: { crouch: 0.05, lean: 0.1 }, face: 0.5 },
  // Ler: hendene på magen, kroppen rister.
  laugh: {
    g: (c, s) => {
      const q = atBody(c, s, 0.07, 0.3, 1, 0.4, 'open', 'chest');
      q.y += Math.sin(c.t * TAU * 5) * 0.008;
      return q;
    },
    k: (c, s) => {
      const q = atBody(c, s, 0.07, 0.31, 1, 0.4, 'open', 'chest');
      q.y += Math.sin(c.t * TAU * 5) * 0.008;
      return q;
    },
    both: true,
    body: { lean: -0.07, headTilt: -0.12 },
    eyes: { open: 0.15 },
    face: 0.2,
  },
  // Gisper: hendene mot munnen.
  gasp: { g: (c, s) => atFace(c, s, 0.32, 0.86, 0.4, 1, 'open', 'face'), k: (c, s) => atFace(c, s, 0.34, 0.88, 0.4, 1, 'open', 'face'), both: true, body: { lean: -0.06 }, brows: { y: 0.16 } },
  // Roper: lener seg fram, knyttnevene ned og bak.
  shout: { g: (c, s) => at(c, s, 0.2, 0.92, -0.4, 1, 'fist'), k: (c, s) => at(c, s, 0.2, 0.92, -0.4, 1, 'fist'), both: true, body: { lean: 0.1, headTilt: 0.05 }, brows: { inner: 0.5 }, face: 0.35 },
  // Ved bordet / talerstolen: hendene på platen, og slår i bordet. Ved bålet: varmer hendene.
  lean: {
    g: (c, s) => atBody(c, s, 0.19, -c.tab - c.m.shY - 0.044, 0.8, 0.5, 'open'),
    k: (c, s) => atBody(c, s, 0.16, -c.tab - c.m.shY - 0.02, 0.8, 0.5, 'open'),
    both: true,
    body: { lean: 0.07, headY: 0.006 },
    face: 0.2,
  },
  // Slår i bordet: knyttneven løftes først (slamUp), så ned i platen (slam).
  slamUp: {
    g: (c, s) => at(c, s, 0.3, -0.62, 1, 0.2, 'fist'),
    k: (c, s) => atBody(c, s, 0.17, -c.tab - c.m.shY - 0.02, 0.8, 0.5, 'open'),
    both: true,
    body: { lean: -0.03, headTilt: -0.04 },
    brows: { inner: 0.6 },
    face: 0.3,
  },
  slam: {
    g: (c, s) => atBody(c, s, 0.16, -c.tab - c.m.shY - 0.05, 0.9, 0.2, 'fist'),
    k: (c, s) => atBody(c, s, 0.19, -c.tab - c.m.shY - 0.006, 0.8, 0.5, 'open'),
    both: true,
    body: { lean: 0.13, headTilt: 0.05 },
    brows: { inner: 0.6 },
    face: 0.3,
  },
  warm: { g: (c, s) => at(c, s, 0.78, 0.42, 0.3, 1, 'open'), k: (c, s) => at(c, s, -0.32, 0.52, 0.3, 1, 'open'), both: true, body: { lean: 0.06 }, eyes: { ly: 0.35 }, face: 0.5 },
  // Slåsskamp: blokkerer med armene foran ansiktet, blir truffet, dukker unna.
  block: { g: (c, s) => atFace(c, s, 0.75, 0.5, 0.6, 1, 'fist', 'face'), k: (c, s) => atFace(c, s, 0.5, 0.75, 0.6, 1, 'fist', 'face'), both: true, body: { lean: -0.05 }, eyes: { open: 0.5 }, face: 0.6 },
  recoil: { g: (c, s) => at(c, s, 0.75, -0.25, 0.6, 0.6, 'open'), k: (c, s) => at(c, s, 0.7, 0.05, 0.6, 1, 'open'), both: true, face: 0.6 },
  lookGlass: { g: rest, kProp: (c, s) => at(c, s, 0.5, -0.32, 1, 0.5, 'fist', 'face', -HP + s * 0.25), eyes: { lx: -0.4, ly: -0.2 }, brows: { asym: 0.14 } },
  holdUp: { g: (c, s) => at(c, s, 0.42, 0.55, 0.3, 1), kProp: (c, s) => at(c, s, 0.35, -0.72, 1, 0.3, 'fist', 'face', -HP + s * 0.1), face: 0.2 },
};

// Rekvisitter: hvordan de bæres i hånden.
const PROP_CLASS = {
  spear: 'long',
  staff: 'long',
  flag: 'long',
  sword: 'sword',
  axe: 'heavy',
  hammer: 'heavy',
  pickaxe: 'heavy',
  torch: 'torch',
  lantern: 'lantern',
  bow: 'bow',
  shield: 'shield',
  scroll: 'small',
  book: 'small',
  map: 'small',
  goblet: 'small',
  'coin-bag': 'small',
  flask: 'small',
  phone: 'small',
  quill: 'tool',
  telescope: 'tool',
  microphone: 'tool',
  magnifier: 'tool',
  wrench: 'tool',
};
// Store ting holdes fast (armen gestikulerer ikke med dem).
const HEAVY = new Set(['long', 'sword', 'heavy', 'torch', 'bow', 'shield']);
const CARRY = {
  long: (c, s) => at(c, s, 0.5, 0.45, 1, 0.5, 'fist', null, -HP),
  sword: (c, s) => at(c, s, 0.56, 0.45, 1, 0.6, 'fist', null, -HP + s * 0.15),
  heavy: (c, s) => at(c, s, 0.55, 0.5, 1, 0.7, 'fist', null, -HP - s * 0.15),
  torch: (c, s) => at(c, s, 0.45, 0.55, 1, 0.8, 'fist', null, -HP + s * 0.12),
  lantern: (c, s) => at(c, s, 0.42, 0.62, 0.8, 1, 'fist'),
  bow: (c, s) => at(c, s, 0.38, 0.6, 0.8, 1, 'fist', null, s > 0 ? 0 : Math.PI),
  small: (c, s) => at(c, s, 0.45, 0.72, 0.7, 1, 'fist'),
  tool: (c, s) => at(c, s, 0.4, 0.62, 0.8, 1, 'fist', null, -HP + s * 0.45),
  shield: (c, s) => at(c, s, 0.42, 0.42, 0.4, 1, 'fist'),
};
const RAISE = (c, s, pc) => at(c, s, 0.4, -0.88, 1, 0, 'fist', 'face', pc === 'bow' ? (s > 0 ? 0 : Math.PI) : -HP + s * 0.25);
const MIC = (c, s) => atFace(c, s, 0.15, 1.22, 0.4, 1, 'fist', 'face', -HP - s * 0.15);
const WEAPONS = new Set(['sword', 'axe', 'hammer', 'pickaxe', 'spear', 'staff', 'flag', 'torch', 'bow']);

/** Kanonisk kontekst for armmålene: skuldre, hode, armlengde. */
function ctxFor(A, shoulder, headX, headY, t) {
  const m = A.m;
  const sxs = m.shW * (A.P.o.bulky ? 1.1 : 1) * 0.5 - 0.022;
  const sy = m.shY + 0.045 - shoulder;
  return { m, R: A.R, r: A.r, t, tab: A.tableH || TABLE_H, Sg: [sxs, sy], Sk: [-sxs, sy], head: [headX, m.shY - 0.03 - shoulder * 0.6 + headY - 0.83 * m.headR] };
}

function solveSpec(A, S, q) {
  const r = solveLimb(S[0], S[1], q.x, q.y, A.m.upArm, A.m.foreArm, q.px, q.py);
  r.hand = q.h || 'open';
  r.front = q.f || null;
  r.pa = q.pa;
  return r;
}

/** Begge armene (kanonisk) for en gest. */
function armsFor(A, name, c, t, key, plan) {
  if (name === 'fight') return A.duel && plan?.duel ? duelArms(A, c, t, plan) : fightArms(A, c, t, key);
  const G = GESTURES[name] || GESTURES.rest;
  const gq = (G.g || rest)(c, 1);
  let kq;
  const pc = A.pclass;
  if (pc && !A.propOnG && pc !== 'shield') {
    const special = G.kProp ? G.kProp(c, -1, A) : null;
    if (special && (G === GESTURES.lookGlass ? A.prop === 'magnifier' || A.prop === 'telescope' : true)) kq = special;
    else if (HEAVY.has(pc)) kq = G.raise && name === 'cheer' ? RAISE(c, -1, pc) : CARRY[pc](c, -1);
    else if (G.k && G.both) kq = G.k(c, -1);
    else kq = CARRY[pc](c, -1);
    if (A.prop === 'microphone' && A.talk && !G.both && !G.kProp) kq = MIC(c, -1);
  } else if (pc === 'shield') {
    kq = G.k && G.both ? G.k(c, -1) : CARRY.shield(c, -1);
  } else {
    kq = (G.k || rest)(c, -1);
  }
  const g = solveSpec(A, c.Sg, gq);
  const k = solveSpec(A, c.Sk, kq);
  if (k.pa === undefined && pc && !A.propOnG) k.pa = null;
  return { g, k };
}

/** Slåsskamp: svinger våpenet / slår, i en fast rytme. */
function fightArms(A, c, t, key) {
  const T = 0.95;
  const cyc = key?.burst ? (t - key.t0) / T : (t - A.fightT0) / T + A.fightOff;
  const ph = frac(cyc);
  const pc = A.pclass;
  const shield = pc === 'shield';
  const armed = A.propOnG;
  let g;
  let k;
  let lean;
  let lunge;
  if (armed && A.prop !== 'bow') {
    // Opp og bak → hogg fremover.
    const kk = ph < 0.5 ? 1 - easeInOutSine(ph / 0.5) : ph < 0.62 ? easeOutCubic((ph - 0.5) / 0.12) : 1;
    let U;
    let D;
    if (A.prop === 'spear') {
      U = at(c, 1, 0.18, 0.42, 0.2, 1, 'fist', null, -0.12);
      D = at(c, 1, 0.97, 0.14, 0, 1, 'fist', null, -0.06);
    } else {
      U = at(c, 1, 0.12, -0.8, 1, 0.2, 'fist', 'face', -HP - 0.85);
      D = at(c, 1, 0.86, 0.3, 0, 1, 'fist', null, 0.55);
    }
    const u = solveSpec(A, c.Sg, U);
    const d = solveSpec(A, c.Sg, D);
    g = blendArm(c.Sg, u, d, kk, A.m.upArm, A.m.foreArm);
    g.pa = lerp(U.pa, D.pa, kk);
    g.front = kk < 0.3 ? 'face' : null;
    if (ph > 0.5 && ph < 0.7) return { g, k: solveSpec(A, c.Sk, shield ? CARRY.shield(c, -1) : at(c, -1, 0.35, 0.32, 0.3, 1, 'fist')), lean: lerp(-0.06, 0.13, kk), lunge: 0.03 * kk, trail: { from: U.pa, to: g.pa, fade: ph < 0.62 ? 1 : 1 - (ph - 0.62) / 0.08 } };
    k = solveSpec(A, c.Sk, shield ? CARRY.shield(c, -1) : at(c, -1, 0.35, 0.32, 0.3, 1, 'fist'));
    lean = lerp(-0.06, 0.13, kk);
    lunge = 0.03 * kk;
  } else if (armed && A.prop === 'bow') {
    // Spenner buen og skyter.
    const kk = ph < 0.6 ? 0 : clamp((ph - 0.6) / 0.08);
    g = solveSpec(A, c.Sg, at(c, 1, 0.95, -0.08, 0, 1, 'fist', null, 0));
    const drawn = solveSpec(A, c.Sk, { x: c.Sg[0] - 0.03, y: c.Sg[1] + 0.02, px: 0, py: 1, h: 'fist', f: 'chest' });
    const loose = solveSpec(A, c.Sk, at(c, -1, 0.4, 0.2, 0.3, 1, 'open'));
    k = blendArm(c.Sk, drawn, loose, kk, A.m.upArm, A.m.foreArm);
    lean = 0.04 - 0.04 * kk;
    lunge = -0.01 * kk;
  } else {
    // Knyttnever: annenhver arm (bare den ene med skjold).
    const kk = ph > 0.45 && ph < 0.75 ? Math.sin(((ph - 0.45) / 0.3) * Math.PI) : 0;
    const useK = !shield && Math.floor(cyc) % 2 === 1;
    const gGuard = solveSpec(A, c.Sg, at(c, 1, 0.32, 0.3, 0.3, 1, 'fist'));
    const kGuard = solveSpec(A, c.Sk, shield ? CARRY.shield(c, -1) : at(c, -1, 0.3, 0.32, 0.3, 1, 'fist'));
    if (useK) {
      const hit = solveSpec(A, c.Sk, { x: c.Sg[0] + 0.62 * c.R, y: c.Sg[1] + 0.05, px: 0, py: 1, h: 'fist', f: 'chest' });
      k = blendArm(c.Sk, kGuard, hit, kk, A.m.upArm, A.m.foreArm);
      g = gGuard;
    } else {
      const hit = solveSpec(A, c.Sg, at(c, 1, 0.98, 0.05, 0, 1, 'fist'));
      g = blendArm(c.Sg, gGuard, hit, kk, A.m.upArm, A.m.foreArm);
      k = kGuard;
    }
    lean = 0.08 * kk;
    lunge = 0.02 * kk;
  }
  return { g, k, lean, lunge };
}

// ------------------------------------------------------------------ gange

const GAIT = {
  walk: { stride: 0.5, amp: 0.09, lift: 0.05, bob: 0.014, lean: 0.05, crouch: 0, speed: 0.85 },
  run: { stride: 0.95, amp: 0.14, lift: 0.1, bob: 0.03, lean: 0.16, crouch: 0.02, speed: 2.0 },
  sneak: { stride: 0.42, amp: 0.08, lift: 0.08, bob: 0.01, lean: 0.12, crouch: 0.055, speed: 0.55 },
};

function walkArms(A, c, ph, mode, dirMove, t) {
  const thL = TAU * ph;
  const thR = thL + Math.PI;
  const pc = A.pclass;
  let g;
  let k;
  if (mode === 'sneak') {
    const bob = Math.sin(thL * 2) * 0.01;
    const gq = GESTURES.sneak.g(c, 1);
    gq.y += bob;
    g = solveSpec(A, c.Sg, gq);
    const kq = pc && !A.propOnG ? (pc === 'shield' ? CARRY.shield(c, -1) : CARRY[pc](c, -1)) : GESTURES.sneak.k(c, -1);
    if (!pc) kq.y += bob;
    k = solveSpec(A, c.Sk, kq);
  } else {
    const run = mode === 'run';
    const arm = (s, swing) => {
      if (run) {
        const S = s > 0 ? c.Sg : c.Sk;
        return { x: S[0] + s * 0.1 * c.R + 0.25 * c.R * swing, y: S[1] + 0.52 * c.R - 0.1 * c.R * Math.abs(swing), px: -1, py: 0.4, h: 'fist', f: null };
      }
      const q = at(c, s, 0.1, 0.94, 0, 1);
      q.x += 0.32 * c.R * swing;
      q.px = -0.4;
      return q;
    };
    g = solveSpec(A, c.Sg, arm(1, Math.sin(thL)));
    const carry = pc && (!A.propOnG || pc === 'shield');
    k = solveSpec(A, c.Sk, carry ? (pc === 'shield' ? CARRY.shield(c, -1) : CARRY[pc](c, -1)) : arm(-1, Math.sin(thR)));
    if (A.propOnG && pc && pc !== 'shield') {
      // Våpenet i den andre hånden under gange (slåsskamp): bæres som vanlig.
      g = solveSpec(A, c.Sg, CARRY[pc](c, 1));
    }
  }
  if (k.pa === undefined && pc && !A.propOnG) k.pa = null;
  return toScreen(g, k, dirMove);
}

/** Beina mens figuren går (skjermkoordinater). */
function walkLegs(A, ph, mode, dirMove, y) {
  const m = A.m;
  const G = GAIT[mode] || GAIT.walk;
  const out = {};
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const th = TAU * ph + (side === 'L' ? 0 : Math.PI);
    const hx = s * m.hipW * 0.27;
    const lift = Math.max(0, Math.cos(th)) * G.lift;
    const ax = hx * 0.6 + dirMove * G.amp * Math.sin(th);
    // Bakken ligger på y (kroppen hever/senker seg i takt med skrittene, føttene blir på bakken).
    const ay = y - m.ankle - lift;
    const r = solveLimb(hx, m.hipY, ax, ay, m.thigh, m.shin, dirMove, -0.25);
    out[side] = { kx: r.ex, ky: r.ey, ax: r.wx, ay: r.wy };
  }
  return out;
}

function standLegs(A, y, face, lean) {
  const m = A.m;
  const out = {};
  const air = y > 0 ? clamp(y / 0.14) : 0;
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const hx = s * m.hipW * 0.27 * Math.cos(lean);
    const hy = m.hipY + s * m.hipW * 0.27 * Math.sin(lean);
    const ax = s * (m.hipW * 0.3 + 0.012 + m.belly * 0.3) * (1 - air * 0.25);
    const ay = (y < 0 ? y : 0) - m.ankle - air * 0.05;
    const turned = Math.abs(face) > 0.3;
    const r = solveLimb(hx, hy, ax, ay, m.thigh, m.shin, turned ? Math.sign(face) : s * 0.8, turned ? -0.15 : 0);
    out[side] = { kx: r.ex, ky: r.ey, ax: r.wx, ay: r.wy };
  }
  return out;
}

/** Beina når figuren sitter (lårene fram, leggene ned til bakken). y = bakken (lokalt). */
function sitLegs(A, y, face, dir, lean) {
  const m = A.m;
  const fwd = dir * clamp(0.32 + Math.abs(face) * 0.8, 0.38, 0.86);
  const out = {};
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const hx = s * m.hipW * 0.27 * Math.cos(lean);
    const hy = m.hipY + s * m.hipW * 0.27 * Math.sin(lean);
    const kx = hx * 1.5 + fwd * m.thigh;
    const ky = hy + 0.014;
    out[side] = { kx, ky, ax: kx + fwd * 0.04 + s * 0.006, ay: y - m.ankle };
  }
  return out;
}

function blendLegs(A, P, Q, u, lean, pref) {
  if (u <= 0) return P;
  if (u >= 1) return Q;
  const m = A.m;
  const out = {};
  for (const side of ['L', 'R']) {
    const s = side === 'L' ? -1 : 1;
    const hx = s * m.hipW * 0.27 * Math.cos(lean);
    const hy = m.hipY + s * m.hipW * 0.27 * Math.sin(lean);
    const r = solveLimb(hx, hy, lerp(P[side].ax, Q[side].ax, u), lerp(P[side].ay, Q[side].ay, u), m.thigh, m.shin, pref, -0.2);
    out[side] = { kx: r.ex, ky: r.ey, ax: r.wx, ay: r.wy };
  }
  return out;
}

function blendScreenArms(A, c, P, Q, u) {
  if (u <= 0) return P;
  if (u >= 1) return Q;
  const SL = [-c.Sg[0], c.Sg[1]];
  const SR = [c.Sg[0], c.Sg[1]];
  return { L: blendArm(SL, P.L, Q.L, u, A.m.upArm, A.m.foreArm), R: blendArm(SR, P.R, Q.R, u, A.m.upArm, A.m.foreArm) };
}

// ------------------------------------------------------------------ uttrykk

const MOOD_FACE = {
  neutral: { eyes: {}, brows: {}, fx: {} },
  happy: { eyes: { squint: 0.25 }, brows: { y: 0.04, inner: -0.12 }, fx: { blush: 0.25 } },
  excited: { eyes: { size: 1.12, pupil: 0.9, squint: 0.1 }, brows: { y: 0.1, inner: -0.1 }, fx: { blush: 0.35 } },
  sad: { eyes: { lid: 0.25, ly: 0.35 }, brows: { y: 0.02, inner: -0.65 }, fx: {} },
  angry: { eyes: { lid: 0.12 }, brows: { y: -0.05, inner: 0.85 }, fx: {} },
  scared: { eyes: { size: 1.15, pupil: 0.62 }, brows: { y: 0.12, inner: -0.55 }, fx: { sweat: 0.8 } },
  surprised: { eyes: { size: 1.22, pupil: 0.7 }, brows: { y: 0.2 }, fx: {} },
  thinking: { eyes: { lid: 0.12, lx: 0.35, ly: -0.5 }, brows: { asym: 0.12, inner: 0.15 }, fx: {} },
  smug: { eyes: { lid: 0.38 }, brows: { asym: 0.1, inner: 0.25 }, fx: {} },
  determined: { eyes: { lid: 0.15 }, brows: { y: -0.03, inner: 0.5 }, fx: {} },
};

/** Ansiktet midt mellom to humør (u = 0 → a, 1 → b). */
function blendFace(a, b, u) {
  if (u <= 0) return a;
  if (u >= 1) return b;
  const part = (x, y) => {
    const o = {};
    for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const def = key === 'size' || key === 'pupil' ? 1 : 0;
      o[key] = lerp(x[key] ?? def, y[key] ?? def, u);
    }
    return o;
  };
  return { eyes: part(a.eyes, b.eyes), brows: part(a.brows, b.brows), fx: part(a.fx, b.fx) };
}

/** Humøret ved tid t (reaksjoner endrer det en kort stund). */
function moodAt(A, t) {
  const K = A.moodKeys;
  const i = keyIndex(K, t);
  const cur = K[i];
  const prev = i > 0 ? K[i - 1] : cur;
  const u = cur === prev ? 1 : easeInOutSine(clamp((t - cur.t) / 0.22));
  const fa = MOOD_FACE[prev.mood] || MOOD_FACE.neutral;
  const fb = MOOD_FACE[cur.mood] || MOOD_FACE.neutral;
  return { mood: u < 0.5 ? prev.mood : cur.mood, MF: blendFace(fa, fb, u) };
}

/** Symbolet over hodet ved tid t, eller null. */
function emoteAt(A, t) {
  let e = null;
  for (const x of A.emotes || []) {
    if (x.t > t) break;
    if (t - x.t < EMOTE_DUR) e = x;
  }
  return e ? { type: e.type, age: t - e.t, dur: EMOTE_DUR } : null;
}

// Gester å velge mellom mens figuren snakker, etter humør.
const TALK = {
  neutral: ['explain', 'both', 'present', 'pointUp', 'chest', 'rest', 'hips', 'explain'],
  happy: ['both', 'wide', 'explain', 'present', 'chest', 'explain'],
  excited: ['both', 'handsUp', 'pointUp', 'fist', 'wide', 'explain'],
  sad: ['chest', 'rest', 'explainLow', 'slump', 'clutch'],
  angry: ['fist', 'point', 'hips', 'cross', 'fistUp', 'explain'],
  scared: ['clutch', 'handsUp', 'cower', 'explain', 'cheeks'],
  surprised: ['handsUp', 'cheeks', 'both', 'point', 'wide'],
  thinking: ['chin', 'pointUp', 'explain', 'cross', 'chin'],
  smug: ['hips', 'cross', 'pointUp', 'present', 'chest'],
  determined: ['fist', 'point', 'hips', 'explain', 'both'],
};
// Hva de som ikke snakker gjør.
const IDLE = {
  neutral: ['rest', 'hips', 'cross', 'rest'],
  happy: ['rest', 'hips', 'chest'],
  excited: ['both', 'rest', 'fist'],
  sad: ['slump', 'clutch', 'rest'],
  angry: ['cross', 'hips', 'fist'],
  scared: ['clutch', 'cower'],
  surprised: ['handsUp', 'rest', 'cheeks'],
  thinking: ['chin', 'cross', 'rest'],
  smug: ['cross', 'hips'],
  determined: ['hips', 'cross', 'fist'],
};
// Ord som passer til bestemte gester.
const CUES = [
  [/\b(look|see|there|here|this|these|behold|meet)\b/i, ['present', 'point']],
  [/\b(i|me|my|myself|we|our|us)\b/i, ['chest']],
  [/\b(up|above|sky|heaven|high|rise|rose|top|stars?)\b/i, ['pointUp']],
  [/\b(no|never|not|nothing|stop|refused?)\b/i, ['cross', 'fist']],
  [/\b(huge|massive|enormous|giant|everything|whole|entire|vast|millions?|thousands?|empire)\b/i, ['wide']],
  [/\b(think|idea|remember|imagine|wonder|perhaps|maybe|why|how)\b/i, ['pointUp', 'chin']],
  [/\?["'”’)]*$/, ['shrug']],
  [/!["'”’)]*$/, ['fist', 'both']],
];

// ------------------------------------------------------------------ reaksjoner og handlinger midt i scenen

// Ord i fortellingen som gir en kort reaksjon: et symbol over hodet, et annet ansiktsuttrykk og en gest.
// hop: skvetter, jump: hopper av glede, shake: kamerarist, punch: rask innzooming, all: alle i bildet reagerer
// likt, other: hvordan de andre i bildet reagerer (ellers bare den som snakker).
const REACTIONS = [
  { re: /\b(explod\w*|explosions?|boom|blasts?|bombs?|bombard\w*|erupt\w*|earthquakes?)\b/i, mood: 'scared', emote: 'shock', gest: 'cower', hop: true, shake: 1.2, punch: 0.07, all: true },
  { re: /\b(suddenly|shock\w*|surpris\w*|unexpected\w*|gasp\w*|astonish\w*|believe it or not|out of nowhere|stunn\w*|incredibl\w*|unbelievabl\w*)\b/i, mood: 'surprised', emote: 'exclaim', gest: 'gasp', hop: true, punch: 0.05, all: true },
  { re: /\b(terrif\w*|horrif\w*|afraid|fear\w*|panic\w*|danger\w*|monsters?|ghosts?|scream\w*|deadly|haunt\w*|nightmares?)\b/i, mood: 'scared', emote: 'shock', gest: 'cower', all: true },
  { re: /\b(furious|fury|rage|enraged|angr\w*|betray\w*|revenge|hated?|outrag\w*|insult\w*)\b/i, mood: 'angry', emote: 'steam', gest: 'fistUp', other: { mood: 'scared', emote: 'sweatdrop', gest: null, hop: true } },
  { re: /\b(laugh\w*|funny|jokes?|joked|hilarious|giggl\w*|ridiculous|absurd)\b/i, mood: 'happy', emote: 'laugh', gest: 'laugh', all: true },
  { re: /\b(shout\w*|yell\w*|roar\w*|bellow\w*|cried out|commanded|ordered|demanded)\b/i, mood: 'angry', emote: 'shout', gest: 'shout', punch: 0.04, other: { mood: 'surprised', emote: 'exclaim', gest: null, hop: true } },
  { re: /\b(ideas?|realiz\w*|realis\w*|discover\w*|invent\w*|figured out|solution|eureka|brilliant|genius)\b/i, mood: 'excited', emote: 'idea', gest: 'pointUp' },
  { re: /\b(love[ds]?|loving|beloved|romance|romantic|married|marry|kiss\w*|adore\w*)\b/i, mood: 'happy', emote: 'heart', gest: 'chest', other: { mood: 'happy', emote: null, gest: null } },
  { re: /\b(victor\w*|triumph\w*|won|wins|glory|glorious|celebrat\w*|treasure|riches|fortune|legendary|champions?)\b/i, mood: 'excited', emote: 'sparkle', gest: 'cheer', jump: true, all: true },
  { re: /\b(died|dies|death|dead|tragic\w*|tragedy|mourn\w*|grief|weep\w*|wept|lonely|defeated|ruined|starv\w*|plague|heartbroken)\b/i, mood: 'sad', emote: 'gloom', gest: 'slump', other: { mood: 'sad', emote: null, gest: null } },
  { re: /\b(oops|embarrass\w*|awkward\w*|mistakes?|blunder\w*|whoops|failed|failure|disaster\w*)\b/i, mood: 'surprised', emote: 'sweatdrop', gest: 'shrug', other: { mood: 'happy', emote: 'laugh', gest: null } },
  { re: /\b(why|how come|what if|myster\w*|wonder\w*|strange\w*|puzzl\w*|confus\w*|riddles?|unknown|secrets?)\b/i, mood: 'thinking', emote: 'question', gest: 'chin', other: { mood: 'thinking', emote: 'question', gest: null } },
];
// Handlinger i fortellingen som figuren gjør: hopper, løper, slår (i lufta) eller snubler.
const MOVES = [
  { re: /\b(jump\w*|leap\w*|leapt|sprang|hopp\w*)\b/i, move: 'jump' },
  { re: /\b(ran|runs?|running|fled|flee\w*|chas\w*|rush\w*|dash\w*|sprint\w*|escap\w*|raced)\b/i, move: 'run' },
  { re: /\b(punch\w*|hit|hits|struck|strikes?|striking|attack\w*|fought|fights?|fighting|battl\w*|slash\w*|stab\w*|kick\w*|smash\w*|swung|swing\w*|clash\w*|duel\w*)\b/i, move: 'strike' },
  { re: /\b(fell|falls?|falling|collaps\w*|faint\w*|tripp?\w*|stumbl\w*|slipp?\w*|knocked)\b/i, move: 'stumble' },
];
// Hvor lenge et symbol over hodet vises.
export const EMOTE_DUR = 1.7;

/** Alle handlinger i en setning, i rekkefølge: [{ r, t }]. */
function matchAll(ph, list) {
  const text = ph.words.map((w) => w.text).join(' ');
  const hits = [];
  for (const r of list) {
    const re = new RegExp(r.re.source, 'gi');
    let m;
    while ((m = re.exec(text))) hits.push({ r, idx: m.index });
  }
  hits.sort((p, q) => p.idx - q.idx);
  return hits.map((h) => {
    let pos = 0;
    for (const w of ph.words) {
      if (pos + w.text.length >= h.idx) return { r: h.r, t: w.start };
      pos += w.text.length + 1;
    }
    return { r: h.r, t: ph.t0 };
  });
}

/** Tvinger et bildeutsnitt i tidsrommet [a, b] (f.eks. helbilde når figuren løper). */
function forceShot(plan, a, b, type) {
  const out = [];
  for (const s of plan.shots) {
    if (s.t1 <= a || s.t0 >= b) out.push(s);
    else {
      if (s.t0 < a) out.push({ ...s, t1: a });
      if (s.t1 > b) out.push({ ...s, t0: b });
    }
  }
  out.push({ t0: a, t1: b, type });
  out.sort((p, q) => p.t0 - q.t0);
  // Korte rester og like naboer slås sammen.
  const merged = [];
  for (const s of out) {
    const prev = merged[merged.length - 1];
    if (prev && (prev.type === s.type || s.t1 - s.t0 < 1.2)) prev.t1 = s.t1;
    else if (prev && prev.t1 - prev.t0 < 1.2 && prev.type !== type) {
      prev.type = s.type;
      prev.t1 = s.t1;
    } else merged.push({ ...s });
  }
  plan.shots.length = 0;
  plan.shots.push(...merged);
}

/** Første treff i en setning: hvilket ord (tid) og hvilken regel. */
function matchIn(ph, list) {
  const text = ph.words.map((w) => w.text).join(' ');
  let best = null;
  for (const r of list) {
    const m = r.re.exec(text);
    if (!m) continue;
    if (best && best.idx <= m.index) continue;
    best = { r, idx: m.index };
  }
  if (!best) return null;
  let pos = 0;
  for (const w of ph.words) {
    if (pos + w.text.length >= best.idx) return { r: best.r, t: w.start };
    pos += w.text.length + 1;
  }
  return { r: best.r, t: ph.t0 };
}

/** Bytter gest i et tidsrom (reaksjon) og går tilbake til det figuren gjorde etterpå. */
function setGesture(A, t, g, dur, extra) {
  const G = A.gest;
  const back = G[keyIndex(G, t + dur)];
  for (let i = G.length - 1; i >= 0; i--) {
    const k = G[i];
    if (k.t > t - 0.25 && k.t < t + dur + 0.1 && !k.lock) G.splice(i, 1);
  }
  G.push({ t, g, ...extra });
  if (back && back.g !== g) G.push({ t: t + dur, g: back.g, face: back.face });
  G.sort((p, q) => p.t - q.t);
}

// Gester der hendene ligger på bordet (g = armen som gestikulerer, k = den andre).
const ON_TABLE = { lean: 'gk', slam: 'gk', slamUp: 'k' };
// Ord som får figuren til å slå i bordet (sinne, krav, nei!).
const SLAM_RE = /\b(enough|never|listen|silence|demand\w*|refus\w*|furious|outrag\w*|must|impossible|unacceptable|immediately)\b/i;
// Rolige gester som byttes ut med å lene seg på bordet eller varme hendene ved bålet.
const CALM = new Set(['rest', 'hips', 'slump', 'cross', 'clutch', 'explainLow', 'chest']);

/** Figurene bruker tingen i scenen: lener seg på bordet, slår i det, varmer hendene ved bålet. */
function planSet(plan, phrases) {
  const lead = plan.actors[0];
  const rand = mulberry32(hashString(`${plan.index}|${lead.id}|set`));
  const swap = (A, to, p) => {
    for (const k of A.gest) if (!k.lock && CALM.has(k.g) && !(A.talk && k.g === 'chest') && rand() < p) k.g = to;
  };
  if (plan.set === 'table' || plan.set === 'podium') {
    for (const A of plan.actors) if (A.tableH && !A.duel) swap(A, 'lean', A.talk ? 1 : 0.75);
    // Slår i bordet på utrop og sinte ord (høyst tre ganger, ikke tett).
    let last = -9;
    let count = 0;
    const start = (lead.enterEnd || plan.t0) + 0.6;
    for (const ph of phrases) {
      if (count >= 3 || ph.t0 < start) continue;
      const text = ph.words.map((w) => w.text).join(' ');
      const hit = matchIn(ph, [{ re: SLAM_RE }]);
      let t = hit ? hit.t : null;
      if (t === null && /!["'”’)]*$/.test(text) && ph.words.length) t = ph.words[ph.words.length - 1].start;
      if (t === null || t - last < 3 || t > plan.t1 - 0.9 || t < start) continue;
      if (!hit && !['angry', 'determined', 'excited'].includes(lead.mood) && rand() < 0.45) continue;
      last = t;
      count++;
      setGesture(lead, t - 0.52, 'slamUp', 0.3);
      setGesture(lead, t - 0.2, 'slam', 0.85);
      plan.setHits.push(t + 0.04);
      plan.shakes.push({ t: t + 0.04, amp: 0.5, dur: 0.32 });
      for (const B of plan.actors) {
        if (B === lead || B.duel) continue;
        B.hops.push(t + 0.08);
        if (rand() < 0.5) B.emotes.push({ t: t + 0.1, type: 'exclaim' });
      }
    }
  } else if (plan.set === 'campfire') {
    for (const A of plan.actors) if (!A.duel) swap(A, 'warm', A.talk ? 0.8 : 0.7);
  }
  for (const A of plan.actors) {
    // Like gester etter hverandre slås sammen.
    A.gest = A.gest.filter((k, i, G) => i === 0 || k.lock || k.g !== G[i - 1].g);
  }
}

function planReactions(plan, phrases) {
  const lead = plan.actors[0];
  if (!lead || !phrases.length) return;
  const rand = mulberry32(hashString(`${plan.index}|${lead.id}|react`));
  const whole = (A) => ['fight', 'cower', 'read', 'slump'].includes(A.action) || A.duel;
  // Sitter, står bak bordet eller gjemmer seg: ingen hopp eller løping.
  const planted = (A) => whole(A) || A.sit || Boolean(A.tableH) || (plan.hide && A === lead);
  let lastR = -9;
  let lastM = -9;
  for (const ph of phrases) {
    if (ph.t0 < (lead.enterEnd || plan.t0) + 0.2) continue;
    const hit = matchIn(ph, REACTIONS);
    if (hit && hit.t - lastR > 2.8 && rand() < 0.85) {
      lastR = hit.t;
      const dur = clamp(ph.t1 - hit.t + 0.5, 1.4, 2.6);
      for (const A of plan.actors) {
        const me = A === lead;
        let r = hit.r;
        if (!me && !r.all) {
          // De andre reagerer på sin måte (redd når den andre raser, ler når den andre dummer seg ut …).
          if (!r.other || rand() < 0.3) continue;
          r = { ...r, ...r.other, punch: 0, shake: 0 };
        }
        const t = hit.t - 0.06 + (me ? 0 : 0.2 + rand() * 0.15);
        if (r.emote) A.emotes.push({ t, type: r.emote });
        if (!A.duel) A.moodKeys.push({ t, mood: r.mood }, { t: t + dur, mood: A.mood });
        if (r.gest && !whole(A) && !(A.repoEnd && t < A.repoEnd + 0.3 && t > A.repoEnd - 2.5)) setGesture(A, t - 0.08, r.gest, Math.min(dur, 1.5));
        if (r.hop && !A.duel && !A.sit) A.hops.push(t + 0.02);
        if (r.jump && !planted(A) && rand() < 0.7) A.jumps.push(t + 0.25);
      }
      if (hit.r.shake) plan.shakes.push({ t: hit.t, amp: hit.r.shake, dur: 0.55 });
      if (hit.r.punch) plan.punches.push({ t: hit.t - 0.04, amp: hit.r.punch });
    }
    for (const mv of matchAll(ph, MOVES)) {
      // Det som står i teksten skjer alltid (bare ikke for tett).
      if (mv.t - lastM < 0.9 || planted(lead)) continue;
      const t = mv.t;
      // Ikke midt i en gange (inn i bildet eller et stykke til siden).
      if (lead.path.some((p) => t > p.t0 - 0.4 && t < p.t1 + 0.4)) continue;
      if (t > plan.t1 - 0.8) continue;
      lastM = t;
      switch (mv.r.move) {
        case 'jump':
          lead.jumps.push(t + 0.05);
          break;
        case 'run': {
          if (plan.n !== 1 || lead.path.some((p) => p.t0 > t)) break;
          const x = locoAt(lead, t).x;
          const to = x < 0.5 ? Math.min(0.72, x + 0.3) : Math.max(0.28, x - 0.3);
          const d = clamp((Math.abs(to - x) * lead.upx) / GAIT.run.speed, 0.55, 1.2);
          lead.path.push({ t0: t, t1: t + d, x0: x, x1: to, mode: 'run' });
          lead.path.sort((p, q) => p.t0 - q.t0);
          lead.dirKeys.push({ t: t + d, dir: to < 0.5 ? 1 : -1 });
          lead.dirKeys.sort((p, q) => p.t - q.t);
          lead.dust.push({ t, x, dir: Math.sign(to - x) }, { t: t + d - 0.05, x: to, dir: Math.sign(to - x), stop: true });
          // Kameraet klipper til helbilde mens figuren løper.
          if (shotAt(plan, t).type !== 'wide' || shotAt(plan, t + d).type !== 'wide') forceShot(plan, t - 0.12, Math.min(plan.t1, t + d + 1.8), 'wide');
          lastM = t + d - 0.6;
          break;
        }
        case 'strike':
          setGesture(lead, t - 0.3, 'fight', 1.25, { t0: t - 0.3, burst: true });
          break;
        case 'stumble':
          lead.stumbles.push(t);
          lead.emotes.push({ t: t + 0.1, type: 'sweatdrop' });
          break;
        default:
          break;
      }
    }
  }
  for (const A of plan.actors) {
    A.moodKeys.sort((p, q) => p.t - q.t);
    A.emotes.sort((p, q) => p.t - q.t);
    A.jumps.sort((p, q) => p - q);
  }
}

// ------------------------------------------------------------------ slåsskamp mellom to figurer
//
// Kampen er en rekke «utvekslinger»: den ene slår (løfter våpenet, hogger, trekker seg tilbake), den
// andre blir truffet (rygger og grimaserer), blokkerer eller dukker unna. Hvem som angriper veksler.

function planDuel(plan, rand) {
  const [A, B] = plan.actors;
  const start = Math.max(A.enterEnd || plan.t0, B.enterEnd || plan.t0, plan.t0) + 0.4;
  const end = plan.t1 - 0.45;
  const ex = [];
  let t = start;
  let att = 0;
  while (t + 1.05 < end) {
    const a = plan.actors[att];
    const d = plan.actors[1 - att];
    const r = rand();
    const blockP = d.prop === 'shield' ? 0.42 : 0.24;
    const outcome = r < blockP ? 'block' : r < blockP + 0.16 ? 'dodge' : 'hit';
    const big = outcome === 'hit' && rand() < 0.24;
    const bow = a.prop === 'bow' && a.propOnG;
    const w = (big ? 0.44 : 0.3) + rand() * 0.06;
    const sDur = bow ? 0.2 : 0.1;
    const rec = big ? 0.95 : 0.6;
    const impact = t + w + sDur;
    const e = { i: ex.length, t, att, def: 1 - att, outcome, big, w, s: sDur, impact, end: impact + rec };
    if (e.end > end + 0.3) break;
    ex.push(e);
    t = e.end + (rand() < 0.35 ? 0.4 + rand() * 0.45 : 0.04);
    att = rand() < 0.7 ? 1 - att : att;
  }
  for (const e of ex) {
    plan.fx.push({ t: e.impact, type: e.outcome === 'hit' ? (e.big ? 'big' : 'hit') : e.outcome, att: e.att, def: e.def, armed: plan.actors[e.att].propOnG, bow: plan.actors[e.att].prop === 'bow' && plan.actors[e.att].propOnG, w: e.w, s: e.s, start: e.t });
    if (e.outcome === 'hit') plan.shakes.push({ t: e.impact, amp: e.big ? 1.6 : 0.7, dur: e.big ? 0.45 : 0.28 });
    if (e.outcome === 'block') plan.shakes.push({ t: e.impact, amp: 0.3, dur: 0.2 });
    if (e.big) plan.punches.push({ t: e.impact - 0.05, amp: 0.06 });
    if (e.big) plan.actors[e.def].emotes.push({ t: e.impact + 0.3, type: 'dizzy' });
  }
  return { ex };
}

/** Tid for slåsskampen med «treff-frys»: bildet står et øyeblikk stille i treffet, og tar det igjen etterpå. */
function duelTime(D, t) {
  for (const e of D.ex) {
    if (e.outcome !== 'hit') continue;
    const hs = e.big ? 0.1 : 0.055;
    const d = t - e.impact;
    if (d < 0 || d > hs + 0.3) continue;
    if (d <= hs) return e.impact;
    return t - hs * (1 - (d - hs) / 0.3);
  }
  return t;
}

function exchangeAt(D, t) {
  for (const e of D.ex) {
    if (t < e.t) return null;
    if (t < e.end + 0.02) return e;
  }
  return null;
}

const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** Armer og kropp for en figur i en slåsskamp mellom to (kanonisk, vendt mot motstanderen). */
function duelArms(A, c, tReal, plan) {
  const D = plan.duel;
  const t = duelTime(D, tReal);
  const me = A.k;
  const armed = A.propOnG;
  const spear = A.prop === 'spear';
  const bow = armed && A.prop === 'bow';
  const out = { lean: 0, lunge: 0, crouch: 0, y: 0, rot: 0, flinch: 0, headTilt: 0 };
  // Klar-stilling: lett på tå (spretter), våpenet opp.
  const bounce = Math.abs(Math.sin((t + A.ph) * Math.PI * 2.1));
  const Gg = armed
    ? bow
      ? at(c, 1, 0.9, 0.1, 0, 1, 'fist', null, 0)
      : spear
        ? at(c, 1, 0.42, 0.3, 0.3, 1, 'fist', null, -0.95)
        : at(c, 1, 0.42, 0.22, 0.4, 1, 'fist', null, -HP + 0.55)
    : at(c, 1, 0.42, 0.2, 0.4, 1, 'fist');
  const Gk = A.prop === 'shield' ? CARRY.shield(c, -1) : bow ? { x: c.Sg[0] - 0.05, y: c.Sg[1] + 0.03, px: 0, py: 1, h: 'fist', f: 'chest' } : at(c, -1, 0.32, 0.28, 0.3, 1, 'fist');
  const guardG = solveSpec(A, c.Sg, Gg);
  const guardK = solveSpec(A, c.Sk, Gk);
  guardG.pa = Gg.pa;
  out.y = 0.009 * bounce;
  out.crouch = 0.025;
  out.lunge = 0.015 * Math.sin((t + A.ph) * 1.4);
  let g = guardG;
  let k = guardK;
  const e = exchangeAt(D, t);
  if (e && e.att === me) {
    const tau = t - e.t;
    const w = e.w;
    const s = e.s;
    // Hvor langt fram figuren må for å nå motstanderen.
    const other = plan.actors[e.def];
    const gap = Math.abs(other.x0 - A.x0) * A.upx;
    // Rekkevidde: armen (+ våpenet) fra egen skulder til motstanderens kropp (ikke midten av den).
    const reach = (armed && !bow ? (spear ? 0.55 : 0.38) : 0) + A.R * 0.95 + A.m.shW * 0.5 + other.m.shW * 0.5 + (other.m.belly || 0);
    const L = bow ? 0 : clamp(gap - reach - 0.04, 0.03, armed ? 0.62 : 0.75);
    let U;
    let Dn;
    if (bow) {
      U = Gg;
      Dn = Gg;
    } else if (armed && spear) {
      U = at(c, 1, 0.12, 0.42, 0.2, 1, 'fist', null, -0.2);
      Dn = at(c, 1, 0.98, 0.14, 0, 1, 'fist', null, -0.03);
    } else if (armed) {
      U = at(c, 1, 0.1, -0.85, 1, 0.2, 'fist', 'face', -HP - 0.9);
      Dn = at(c, 1, 0.88, 0.32, 0, 1, 'fist', null, 0.6);
    } else {
      U = at(c, 1, 0.12, 0.3, 0.6, 1, 'fist');
      Dn = at(c, 1, 1.0, 0.02, 0, 1, 'fist');
    }
    const cross = !armed && e.i % 2 === 1;
    let kk;
    let phase;
    if (tau < w) {
      kk = easeInOutSine(tau / w);
      phase = 'wind';
    } else if (tau < w + s) {
      kk = easeOutCubic((tau - w) / s);
      phase = 'strike';
    } else {
      kk = 1 - smooth(w + s + 0.12, e.end - e.t, tau);
      phase = 'back';
    }
    if (bow) {
      // Spenner buen (vindu), slipper pila (treff), senker buen.
      const drawn = solveSpec(A, c.Sk, { x: c.Sg[0] - 0.33 * c.R, y: c.Sg[1] + 0.02, px: 0, py: 1, h: 'fist', f: 'chest' });
      const loose = solveSpec(A, c.Sk, at(c, -1, 0.4, 0.2, 0.3, 1, 'open'));
      k = phase === 'wind' ? blendArm(c.Sk, guardK, drawn, kk, A.m.upArm, A.m.foreArm) : blendArm(c.Sk, loose, guardK, phase === 'back' ? 1 - kk : 0, A.m.upArm, A.m.foreArm);
      out.lean = phase === 'wind' ? -0.04 * kk : 0;
    } else if (cross) {
      // Slag med den andre hånden (rett fram, over kroppen).
      const hitK = solveSpec(A, c.Sk, { x: c.Sg[0] + 0.62 * c.R, y: c.Sg[1] + 0.02, px: 0, py: 1, h: 'fist', f: 'chest' });
      const pull = solveSpec(A, c.Sk, at(c, -1, 0.45, 0.25, 0.3, 1, 'fist'));
      if (phase === 'wind') k = blendArm(c.Sk, guardK, pull, kk, A.m.upArm, A.m.foreArm);
      else if (phase === 'strike') k = blendArm(c.Sk, pull, hitK, kk, A.m.upArm, A.m.foreArm);
      else k = blendArm(c.Sk, guardK, hitK, kk, A.m.upArm, A.m.foreArm);
    } else {
      const u = solveSpec(A, c.Sg, U);
      const d = solveSpec(A, c.Sg, Dn);
      u.pa = U.pa;
      d.pa = Dn.pa;
      if (phase === 'wind') {
        g = blendArm(c.Sg, guardG, u, kk, A.m.upArm, A.m.foreArm);
        g.pa = lerp(Gg.pa ?? U.pa ?? 0, U.pa ?? 0, kk);
      } else if (phase === 'strike') {
        g = blendArm(c.Sg, u, d, kk, A.m.upArm, A.m.foreArm);
        g.pa = lerp(U.pa ?? 0, Dn.pa ?? 0, kk);
        if (armed) out.trail = { from: U.pa, to: g.pa };
      } else {
        g = blendArm(c.Sg, guardG, d, kk, A.m.upArm, A.m.foreArm);
        g.pa = lerp(Gg.pa ?? 0, Dn.pa ?? 0, kk);
        if (armed && tau < w + s + 0.08) out.trail = { from: U.pa, to: g.pa, fade: 1 - (tau - w - s) / 0.08 };
      }
      if (!armed) g.pa = undefined;
    }
    const strikeK = phase === 'wind' ? -0.25 * kk : phase === 'strike' ? lerp(-0.25, 1, kk) : kk;
    out.lean = bow ? out.lean : strikeK > 0 ? 0.16 * strikeK : 0.08 * strikeK;
    // Steget fram: mesteparten under oppladningen, resten i slaget, og tilbake etterpå.
    const step = phase === 'wind' ? 0.6 * easeInOutSine(tau / w) : phase === 'strike' ? 0.6 + 0.4 * kk : kk;
    out.lunge = L * step;
    out.crouch = 0.025 + 0.02 * Math.max(0, strikeK);
    out.y = 0;
  } else if (e && e.def === me) {
    const ti = t - e.impact;
    if (e.outcome === 'hit') {
      const kk = ti < 0 ? 0 : ti < 0.06 ? ti / 0.06 : 1 - smooth(0.06, (e.end - e.impact) * 0.85, ti);
      const rec = solveSpec(A, c.Sg, GESTURES.recoil.g(c, 1));
      const recK = solveSpec(A, c.Sk, GESTURES.recoil.k(c, -1));
      g = blendArm(c.Sg, guardG, rec, kk, A.m.upArm, A.m.foreArm);
      k = blendArm(c.Sk, guardK, recK, kk, A.m.upArm, A.m.foreArm);
      if (armed) g.pa = lerp(Gg.pa ?? 0, -HP - 0.6, kk);
      const big = e.big ? 1 : 0;
      out.lean = -(0.3 + 0.2 * big) * kk;
      out.lunge = -(0.13 + 0.17 * big) * kk;
      out.rot = -0.22 * big * kk;
      out.headTilt = -0.18 * kk;
      out.flinch = ti >= 0 ? kk : 0;
      out.y = big && ti > 0 && ti < 0.4 ? 0.07 * Math.sin((ti / 0.4) * Math.PI) : 0;
      out.crouch = 0.02 * (1 - kk);
    } else if (e.outcome === 'block') {
      const kk = smooth(-0.22, -0.08, ti) * (1 - smooth(0.2, 0.45, ti));
      const bg = solveSpec(A, c.Sg, GESTURES.block.g(c, 1));
      const shield = A.prop === 'shield';
      // Med skjold: skjoldet opp foran ansiktet, den andre hånden klar til motangrep.
      const bk = solveSpec(A, c.Sk, shield ? at(c, -1, -0.8, -0.2, 0.5, 0.6, 'fist') : GESTURES.block.k(c, -1));
      if (shield) g = guardG;
      else if (armed) {
        // Parerer med våpenet på tvers.
        const pg = solveSpec(A, c.Sg, at(c, 1, 0.55, -0.05, 0.6, 1, 'fist', 'face', -HP - 0.35));
        g = blendArm(c.Sg, guardG, pg, kk, A.m.upArm, A.m.foreArm);
        g.pa = lerp(Gg.pa ?? 0, -HP - 0.35, kk);
      } else g = blendArm(c.Sg, guardG, bg, kk, A.m.upArm, A.m.foreArm);
      k = blendArm(c.Sk, guardK, bk, kk, A.m.upArm, A.m.foreArm);
      if (shield && kk > 0.3) k.front = 'chest';
      const push = ti > 0 ? Math.sin(clamp(ti / 0.3) * Math.PI) : 0;
      out.lean = -0.06 * kk - 0.06 * push;
      out.lunge = -0.06 * push;
      out.flinch = 0.35 * push;
    } else {
      // Dukker unna: ned og bakover.
      const kk = smooth(-0.24, -0.06, ti) * (1 - smooth(0.15, 0.45, ti));
      out.crouch = 0.025 + 0.1 * kk;
      out.lean = -0.16 * kk;
      out.lunge = -0.1 * kk;
      out.y = 0;
    }
  }
  return { g, k, ...out };
}

// ------------------------------------------------------------------ plan for en scene

const PUNCT = /[,.;:!?…]["'”’)]*$/;

function phrasesOf(words) {
  const out = [];
  let cur = null;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const prev = words[i - 1];
    if (!cur || w.start - prev.end > 0.28 || PUNCT.test(prev.text)) {
      cur = { t0: w.start, t1: w.end, words: [w] };
      out.push(cur);
    } else {
      cur.t1 = w.end;
      cur.words.push(w);
    }
  }
  // Korte biter slås sammen med neste, så hendene ikke farer rundt.
  for (let i = out.length - 2; i >= 0; i--) {
    const a = out[i];
    const b = out[i + 1];
    if (a.t1 - a.t0 < 0.6 && b.t0 - a.t1 < 0.35) {
      a.t1 = b.t1;
      a.words = a.words.concat(b.words);
      out.splice(i + 1, 1);
    }
  }
  for (const p of out) p.text = p.words.map((w) => w.text).join(' ');
  return out;
}

const isEmph = (w, i) => {
  const s = String(w.text).replace(/[^A-Za-z0-9']/g, '');
  return i === 0 || s.length >= 7 || /!/.test(w.text) || /^\d/.test(s) || (s.length > 1 && s === s.toUpperCase() && /[A-Z]/.test(s));
};

function keyIndex(keys, t) {
  let lo = 0;
  let hi = keys.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (keys[mid].t <= t) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

function bumps(list, t, dur) {
  let v = 0;
  for (const b of list) {
    const d = t - b;
    if (d > 0 && d < dur) v = Math.max(v, Math.sin((d / dur) * Math.PI));
    if (b > t) break;
  }
  return v;
}

/**
 * Lager planen for én scene.
 * @param {object} o
 * @param {object} o.scene     scenen fra tidslinjen (index, start, end, audioStart, audioEnd, words, stage, mouth, onScreenText)
 * @param {Array}  o.cast      rollelisten [{ id, name, role, look }]
 * @param {boolean} o.portrait
 * @param {number} [o.aspect]  bredde / høyde
 * @param {number} [o.seed]
 * @param {object} [o.outro]   { start } når scenen går over i avslutningen (figuren vinker)
 */
export function planScene(o) {
  const sc = o.scene;
  const st = sc.stage || {};
  const byId = new Map((o.cast || []).map((c) => [c.id, c]));
  // Stående format: bare to i en slåsskamp (ellers blir det for trangt).
  const maxN = o.portrait && st.action === 'fight' ? 2 : 3;
  const ids = (st.cast || []).filter((id) => byId.has(id)).slice(0, maxN);
  const n = ids.length;
  const mood = MOOD_FACE[st.mood] ? st.mood : 'neutral';
  const action = st.action || 'talk';
  const seedBase = o.seed || 0;
  const seed = hashString(`${seedBase}|${sc.index}|${ids.join(',')}|${mood}|${action}`);
  const rand = mulberry32(seed);
  const t0 = sc.start;
  const t1 = sc.end;
  const a0 = sc.audioStart ?? t0;
  const a1 = sc.audioEnd ?? t1;
  const words = sc.words || [];
  const phrases = phrasesOf(words);
  const portrait = Boolean(o.portrait);
  const aspect = o.aspect || (portrait ? 9 / 16 : 16 / 9);
  const plan = { index: sc.index, t0, t1, a0, a1, n, mood, action, portrait, shots: [], actors: [], fx: [], shakes: [], punches: [] };
  if (!n) {
    plan.shots.push({ t0, t1, type: 'wide' });
    return plan;
  }

  // Hvor figurene står (andel av bildebredden) og hvilken vei de vender.
  let xs;
  if (n === 1) {
    const opts = portrait ? [0.5, 0.46, 0.54] : sc.onScreenText ? [0.64, 0.66, 0.62] : [0.36, 0.64, 0.5, 0.62, 0.38];
    xs = [opts[(sc.index + (seedBase % 5)) % opts.length]];
  } else {
    const fight = action === 'fight';
    const base = n === 2 ? (portrait ? [0.27, 0.73] : [0.3, 0.7]) : portrait ? [0.19, 0.5, 0.81] : [0.22, 0.5, 0.78];
    // Samme figurer står på samme plass fra scene til scene.
    const rank = [...ids].sort((p, q) => hashString(`${p}|${seedBase}`) - hashString(`${q}|${seedBase}`));
    xs = ids.map((id) => base[rank.indexOf(id)]);
    if (fight) {
      // Slåsskamp: de to kjemper med god avstand (plass til å storme fram og bli slått tilbake). Har en av
      // dem bue, står de lenger fra hverandre. En tredje ser på fra siden.
      const bow = ids.slice(0, 2).some((id) => byId.get(id)?.look?.prop === 'bow');
      const gap = portrait ? (bow ? 0.52 : 0.46) : bow ? 0.46 : 0.36;
      const left = rank.indexOf(ids[0]) <= rank.indexOf(ids[1]);
      let mid = 0.5;
      if (n === 3) {
        const specLeft = hashString(`${ids[2]}|${seedBase}|side`) & 1;
        xs[2] = specLeft ? (portrait ? 0.12 : 0.11) : portrait ? 0.88 : 0.89;
        mid = specLeft ? (portrait ? 0.6 : 0.58) : portrait ? 0.4 : 0.42;
      }
      const g2 = n === 3 ? gap * 0.9 : gap;
      xs[0] = mid + (left ? -g2 / 2 : g2 / 2);
      xs[1] = mid + (left ? g2 / 2 : -g2 / 2);
    }
  }
  const dirs = xs.map((x, k) => {
    if (n === 1) return x < 0.49 ? 1 : x > 0.51 ? -1 : rand() < 0.5 ? 1 : -1;
    if (k === 0) {
      const avg = xs.reduce((s, v, j) => (j ? s + v : s), 0) / (n - 1);
      return avg > x ? 1 : avg < x ? -1 : rand() < 0.5 ? 1 : -1;
    }
    return xs[0] > x ? 1 : -1;
  });
  // I slåsskamper er figurene litt mindre, så det blir plass til bevegelsene.
  plan.scaleK = action === 'fight' && n >= 2 ? (portrait ? 0.9 : 0.86) : 1;
  const wideL = shotLayout(portrait, 'wide', n);
  const upx = aspect / (wideL.scale * plan.scaleK); // figur-enheter per bildebredde (helbilde)
  const enter = action === 'walk' || action === 'run' || action === 'sneak';
  const enterAt = Math.max(t0, a0 - 0.55);
  const mode = action === 'run' ? 'run' : action === 'sneak' ? 'sneak' : 'walk';

  // ---- figurene
  let enterEnd = t0;
  for (let k = 0; k < n; k++) {
    const c = byId.get(ids[k]);
    const P = prepareLook(c.look);
    const A = {
      k,
      id: c.id,
      name: c.name,
      talk: k === 0,
      P,
      m: P.m,
      R: P.m.upArm + P.m.foreArm,
      r: P.m.headR,
      prop: P.look.prop,
      pclass: PROP_CLASS[P.look.prop] || null,
      x0: xs[k],
      upx,
      mood,
      action: k === 0 ? action : ['fight', 'cheer', 'cower', 'walk', 'run', 'sneak'].includes(action) && !(action === 'fight' && k >= 2) ? action : 'listen',
      path: [],
      dirKeys: [{ t: -Infinity, dir: dirs[k] }],
      gest: [],
      beats: [],
      nods: [],
      blinks: [],
      glances: [],
      jumps: [],
      hops: [],
      stumbles: [],
      dust: [],
      emotes: [],
      moodKeys: [{ t: -Infinity, mood }],
      a0,
      a1,
      words: k === 0 ? words : null,
      mouth: k === 0 && typeof sc.mouth === 'string' && sc.mouth.length ? sc.mouth : null,
      propOnG: false,
      fightT0: t0,
      fightOff: k % 2 ? 0.5 : 0,
      baseFace: k === 0 ? (n > 1 ? 0.4 : 0.3) : 0.5,
      outroAt: o.outro ? o.outro.start : Infinity,
    };
    A.seed = hashString(`${seed}|${c.id}|${k}`);
    A.rand = mulberry32(A.seed);
    A.ph = A.rand() * TAU;
    if (action === 'fight' && WEAPONS.has(A.prop) && k < 2) A.propOnG = true;
    // Den tredje i en slåsskamp ser på (redd eller ivrig).
    if (action === 'fight' && k >= 2) A.mood = rand() < 0.5 ? 'scared' : 'excited';
    if (enter) {
      const margin = 0.62 / upx + 0.02;
      const from = A.x0 < 0.5 || (A.x0 === 0.5 && dirs[k] > 0) ? -margin : 1 + margin;
      const dist = Math.abs(A.x0 - from) * upx;
      const dur = clamp(dist / GAIT[mode].speed, 0.6, mode === 'sneak' ? 3.2 : 2.6);
      const s0 = enterAt + k * 0.3;
      A.path.push({ t0: s0, t1: s0 + dur, x0: from, x1: A.x0, mode });
      A.enterEnd = s0 + dur;
      enterEnd = Math.max(enterEnd, A.enterEnd);
    }
    plan.actors.push(A);
  }

  // ---- ting i scenen (bål, bord, trone …): hvor den står
  const setName = typeof st.set === 'string' && SETS.includes(st.set) && st.set !== 'none' && action !== 'fight' ? st.set : null;
  if (setName) {
    plan.set = setName;
    const u = 1 / upx; // andel av bildebredden per figur-enhet
    const d0 = dirs[0];
    plan.seat = plan.actors[0].m.shin + plan.actors[0].m.ankle;
    plan.setSide = d0;
    plan.setHits = [];
    switch (setName) {
      case 'campfire': {
        if (n === 1) {
          plan.setX = clamp(xs[0] + d0 * 0.55 * u, 0.08, 0.92);
          break;
        }
        // Midt i det største mellomrommet mellom figurene (ikke under noen av dem).
        const sx = [...xs].sort((p, q) => p - q);
        let best = 0;
        for (let i = 1; i < sx.length - 1; i++) if (sx[i + 1] - sx[i] > sx[best + 1] - sx[best]) best = i;
        plan.setX = (sx[best] + sx[best + 1]) / 2;
        break;
      }
      case 'table': {
        const px = xs.slice(0, Math.min(n, 2));
        const lo = Math.min(...px);
        const hi = Math.max(...px);
        plan.setX = (lo + hi) / 2;
        plan.setW = hi - lo + 1.0 * u;
        break;
      }
      case 'podium':
        plan.setX = xs[0] + d0 * 0.05 * u;
        break;
      case 'crates':
        plan.hide = action === 'cower';
        plan.setX = plan.hide ? xs[0] + d0 * 0.03 * u : xs[0];
        break;
      default:
        plan.setX = xs[0];
    }
    // Sitter på tronen, steinen eller kassene (ikke når figuren kommer inn, slåss, jubler eller gjemmer seg).
    if (isSeat(setName) && !plan.hide && !['run', 'fight', 'cheer', 'cower'].includes(action)) {
      const L0 = plan.actors[0];
      L0.sit = true;
      // Går inn først og setter seg når den er fremme.
      if (L0.enterEnd) L0.sitAt = L0.enterEnd + 0.25;
      plan.sitLift = -L0.m.hipY - plan.seat - 0.02;
    }
    if (setName === 'table') for (const A of plan.actors.slice(0, 2)) A.tableH = TABLE_H;
    if (setName === 'podium') plan.actors[0].tableH = PODIUM_H;
  }

  // ---- bildeutsnitt
  // Med en ting i scenen (bord, trone …) ikke nærbilde – da synes ikke tingen.
  // Stående format med to: bare helbilde (i halvnære bilder står de oppå hverandre).
  const allowed = n === 1 ? (plan.set ? ['medium', 'wide'] : ['medium', 'wide', 'close']) : n === 2 && !portrait ? ['wide', 'medium'] : ['wide'];
  let base = allowed[(sc.index + (seedBase % 7)) % allowed.length];
  if (action === 'fight') base = 'wide';
  const first = enter || action === 'fight' ? 'wide' : base;
  const shots = plan.shots;
  shots.push({ t0, type: first });
  const cutAt = (target, lo, hi) => {
    let best = null;
    for (const ph of phrases) if (ph.t0 >= lo && ph.t0 <= hi && (best === null || Math.abs(ph.t0 - target) < Math.abs(best - target))) best = ph.t0;
    return best;
  };
  let lastCut = t0;
  let lastType = first;
  if (enter && base !== 'wide' && n <= 2) {
    const ct = cutAt(enterEnd + 0.7, enterEnd + 0.25, enterEnd + 3);
    if (ct !== null && t1 - ct > 3) {
      shots.push({ t0: ct - 0.08, type: base });
      lastCut = ct;
      lastType = base;
    }
  }
  if (allowed.length > 1 && action !== 'fight') {
    let target = Math.max(lastCut, enterEnd) + 6 + rand() * 3;
    while (target < t1 - 3.5) {
      const ct = cutAt(target, target - 2, target + 2);
      if (ct === null) {
        target += 2;
        continue;
      }
      const choices = allowed.filter((x) => x !== lastType);
      const type = choices[Math.floor(rand() * choices.length)];
      shots.push({ t0: ct - 0.08, type });
      lastType = type;
      lastCut = ct;
      target = ct + 6 + rand() * 3;
    }
  }
  shots.forEach((s, i) => {
    s.t1 = i + 1 < shots.length ? shots[i + 1].t0 : t1;
  });

  // ---- én figur i et langt helbilde: går et stykke midt i scenen
  const lead = plan.actors[0];
  if (n === 1 && !plan.set && !['fight', 'cower', 'read', 'slump', 'think'].includes(action)) {
    for (const s of shots) {
      if (s.type !== 'wide' || s.t1 - s.t0 < 7) continue;
      const lo = Math.max(s.t0 + 2.2, enterEnd + 1.5);
      const hi = s.t1 - 3;
      if (hi <= lo) continue;
      const ct = cutAt((lo + hi) / 2, lo, hi);
      if (ct === null) continue;
      const to = lead.x0 < 0.5 ? lead.x0 + 0.28 : lead.x0 - 0.28;
      const dur = clamp((Math.abs(to - lead.x0) * upx) / GAIT.walk.speed, 0.8, 2);
      const w0 = ct - 0.1;
      lead.path.push({ t0: w0, t1: w0 + dur, x0: lead.x0, x1: to, mode: 'walk' });
      lead.dirKeys.push({ t: w0 + dur, dir: to < 0.5 ? 1 : -1 });
      lead.repoEnd = w0 + dur;
      break;
    }
  }

  // ---- slåsskamp mellom to: utvekslinger med treff, blokkering og unnvikelser
  if (action === 'fight' && n >= 2) {
    plan.duel = planDuel(plan, rand);
    plan.actors[0].duel = true;
    plan.actors[1].duel = true;
  }

  // ---- gester, blikk og blunk
  for (const A of plan.actors) {
    if (A.talk) planSpeaker(A, plan, phrases);
    else planListener(A, plan, plan.actors[0]);
    planEyes(A, plan);
  }
  // ---- ting i scenen: lener seg på bordet, slår i det, varmer hendene ved bålet
  if (plan.set) planSet(plan, phrases);
  // ---- reaksjoner på det som blir sagt (følelser, symboler, hopp, løping, slag)
  planReactions(plan, phrases);
  // Støvskyer når figurene løper inn eller stopper.
  for (const A of plan.actors) {
    for (const p of A.path) {
      if (p.mode !== 'run') continue;
      if (!A.dust.some((d) => Math.abs(d.t - p.t1) < 0.2)) A.dust.push({ t: p.t1 - 0.05, x: p.x1, dir: Math.sign(p.x1 - p.x0), stop: true });
    }
  }
  return plan;
}

function pickFrom(A, list, avoid) {
  let g = list[Math.floor(A.rand() * list.length)];
  for (let i = 0; i < 4 && g === avoid; i++) g = list[Math.floor(A.rand() * list.length)];
  return g;
}

function planSpeaker(A, plan, phrases) {
  const G = A.gest;
  const mood = A.mood;
  const add = (t, g, extra) => G.push({ t, g, ...extra });
  const pool = TALK[mood] || TALK.neutral;
  const idle = { sad: 'slump', angry: 'hips', smug: 'hips', thinking: 'rest', scared: 'clutch' }[mood] || 'rest';
  const start = A.enterEnd ? A.enterEnd + 0.08 : Math.max(plan.t0, plan.a0 - 0.35);
  const hasProp = (list) => list.includes(A.prop);
  let busy = start;
  let whole = null; // handling som varer hele scenen
  const opening = { cower: 'cower', slump: 'slump', fight: A.enterEnd ? 'guard' : 'fight' }[A.action];
  add(-Infinity, opening || (A.action === 'read' && hasProp(['book', 'scroll', 'map']) ? 'hold' : idle));
  switch (A.action) {
    case 'point':
      add(start, 'point');
      busy = start + 1.8;
      break;
    case 'wave':
      add(start, 'wave');
      busy = start + 1.9;
      break;
    case 'bow':
      add(start, 'bow');
      add(start + 1.1, idle);
      busy = start + 1.35;
      break;
    case 'facepalm':
      add(start, 'facepalm');
      busy = start + 1.7;
      break;
    case 'shrug':
      add(start, 'shrug');
      busy = start + 1.3;
      break;
    case 'think':
      add(start, hasProp(['magnifier', 'telescope']) ? 'lookGlass' : 'chin');
      busy = start + 2.6;
      break;
    case 'cheer':
      add(start, 'cheer');
      A.jumps.push(start + 0.22, start + 0.82);
      busy = start + 1.5;
      if (plan.t1 - start > 8) {
        const tc = plan.t1 - 2.4;
        add(tc, 'cheer', { lock: true });
        A.jumps.push(tc + 0.2);
        add(tc + 1.4, idle, { lock: true });
      }
      break;
    case 'rage':
      add(start, 'fistUp');
      busy = start + 2.2;
      break;
    case 'sneak':
      add(start, 'shh');
      busy = start + 1.6;
      break;
    case 'fight':
      if (A.enterEnd) add(start, 'fight');
      whole = ['fight'];
      break;
    case 'cower':
      whole = ['cower', 'clutch', 'cower', 'cheeks'];
      break;
    case 'read':
      whole = hasProp(['book', 'scroll', 'map']) ? ['hold'] : ['chin', 'explain', 'pointUp'];
      break;
    case 'slump':
      whole = ['slump', 'slump', 'explainLow', 'chest'];
      break;
    default:
      break;
  }
  // Går inn og hilser («Welcome back …»): vinker når den er fremme.
  if ((A.action === 'walk' || A.action === 'run') && A.enterEnd) {
    const hello = phrases.find((p) => p.t1 > start - 1.5 && p.t0 < start + 2.5 && /\b(hello|hi|hey|welcome|greetings|good (morning|evening|day))\b/i.test(p.text));
    if (hello || plan.index === 0) {
      add(start, 'wave', { face: 0.15 });
      busy = start + 1.6;
    }
  }
  let last = G[G.length - 1].g;
  let faceToggle = false;
  for (let i = 0; i < phrases.length; i++) {
    const ph = phrases[i];
    // Setninger som startet under en åpningshandling (gå inn, vinke …) får gest når handlingen er ferdig.
    if (ph.t1 < busy + 0.7) continue;
    if (G.some((k) => k.lock && Math.abs(k.t - ph.t0) < 1.5)) continue;
    const short = ph.t1 - ph.t0 < 1.1;
    let g;
    if (whole) g = whole.length === 1 ? whole[0] : pickFrom(A, whole, last);
    else {
      const cue = CUES.find(([re]) => re.test(ph.text));
      if (cue && A.rand() < 0.55) g = cue[1][Math.floor(A.rand() * cue[1].length)];
      else if (short && A.rand() < 0.3) g = idle;
      else g = pickFrom(A, pool, last);
      if (g === last && g !== idle) g = pickFrom(A, pool, last);
    }
    // To figurer: snur seg annenhver gang mot den andre og mot kameraet.
    const extra = {};
    if (plan.n > 1 && !whole) {
      faceToggle = !faceToggle;
      extra.face = faceToggle ? 0.55 : 0.22;
    }
    if (g !== last || whole?.length === 1) {
      if (!(whole && whole.length === 1 && g === last)) add(Math.max(busy, ph.t0 - 0.18), g, extra);
    }
    last = g;
    const mid = Math.max(ph.t0 + (ph.t1 - ph.t0) * 0.5, busy + 1.4);
    if (!whole && ph.t1 - ph.t0 > 3.4 && mid < ph.t1 - 1) {
      const g2 = pickFrom(A, pool, g);
      add(mid, g2);
      last = g2;
    }
    const next = phrases[i + 1];
    if (!whole && (!next || next.t0 - ph.t1 > 0.9) && last !== idle) {
      add(ph.t1 + 0.3, idle);
      last = idle;
    }
    // Ettertrykk: hånden «slår takten» på viktige ord.
    let lb = -9;
    ph.words.forEach((w, wi) => {
      if (isEmph(w, wi) && w.start - lb > 0.42) {
        A.beats.push(w.start);
        lb = w.start;
      }
    });
  }
  // Rolig igjen når talen er ferdig – og vinker farvel i avslutningen.
  if (!whole && G[G.length - 1].g !== idle && plan.a1 + 0.4 < plan.t1) add(plan.a1 + 0.4, idle);
  if (A.outroAt < plan.t1) {
    add(A.outroAt + 0.35, 'wave', { face: 0.12, lock: true });
    add(A.outroAt + 2.6, 'rest', { lock: true });
  }
  // Etter at figuren har gått et stykke: rolig først, så fortsetter gestene.
  if (A.repoEnd) add(A.repoEnd + 0.02, idle);
  G.sort((p, q) => p.t - q.t);
}

function planListener(A, plan, speaker) {
  const G = A.gest;
  const add = (t, g, extra) => G.push({ t, g, ...extra });
  const pool = IDLE[A.mood] || IDLE.neutral;
  const start = A.enterEnd ? A.enterEnd + 0.08 : plan.t0;
  switch (A.action) {
    case 'fight':
      add(-Infinity, A.enterEnd ? 'guard' : 'fight');
      if (A.enterEnd) add(start, 'fight');
      return;
    case 'cower':
      add(-Infinity, 'cower');
      break;
    case 'cheer':
      add(-Infinity, 'rest');
      add(start + 0.15, 'cheer');
      A.jumps.push(start + 0.37, start + 0.97);
      add(start + 1.6, pool[0]);
      break;
    default:
      add(-Infinity, pool[Math.floor(A.rand() * pool.length)]);
  }
  // Bytter stilling av og til.
  let t = Math.max(start + 1.8, plan.t0 + 2.5 + A.rand() * 2);
  let last = G[G.length - 1].g;
  while (t < plan.t1 - 1) {
    const g = A.action === 'cower' ? pickFrom(A, ['cower', 'clutch'], last) : pickFrom(A, pool, last);
    if (g !== last) add(t, g);
    last = g;
    t += 3 + A.rand() * 3.5;
  }
  // Nikker av og til når den som snakker legger trykk på noe.
  let ln = -9;
  for (const b of speaker.beats) {
    if (b - ln > 1.4 && A.rand() < 0.35) {
      A.nods.push(b + 0.12);
      ln = b;
    }
  }
  if (A.outroAt < plan.t1) add(A.outroAt + 0.5, 'wave', { face: 0.15 });
  G.sort((p, q) => p.t - q.t);
}

function planEyes(A, plan) {
  let tb = plan.t0 + 0.3 + A.rand() * 2;
  while (tb < plan.t1) {
    A.blinks.push(tb);
    if (A.rand() < 0.12) A.blinks.push(tb + 0.3);
    tb += 1.8 + A.rand() * 3.4;
  }
  A.glances.push({ t: -Infinity, lx: 0, ly: 0 });
  let tg = plan.t0 + 0.8 + A.rand() * 1.5;
  while (tg < plan.t1) {
    if (A.talk) A.glances.push({ t: tg, lx: (A.rand() - 0.5) * 0.35, ly: (A.rand() - 0.6) * 0.25 });
    else A.glances.push({ t: tg, lx: 0.35 + (A.rand() - 0.5) * 0.45, ly: (A.rand() - 0.5) * 0.25 });
    tg += 1.3 + A.rand() * 2.8;
  }
}

// ------------------------------------------------------------------ posituren for et tidspunkt

function locoAt(A, t) {
  const segs = A.path;
  if (!segs.length) return { x: A.x0, w: 0 };
  let x = segs[0].x0;
  let after = null;
  for (const s of segs) {
    if (t < s.t0) break;
    if (t <= s.t1) {
      const u = (t - s.t0) / Math.max(0.01, s.t1 - s.t0);
      const e = u - (0.3 * Math.sin(TAU * u)) / TAU; // myk start og stopp
      const xx = lerp(s.x0, s.x1, e);
      return { x: xx, seg: s, dist: Math.abs(xx - s.x0) * A.upx, dirMove: Math.sign(s.x1 - s.x0) || 1, w: clamp((t - s.t0) / 0.15) };
    }
    x = s.x1;
    after = s;
  }
  if (after && t - after.t1 < 0.22) {
    return { x, seg: after, dist: Math.abs(after.x1 - after.x0) * A.upx, dirMove: Math.sign(after.x1 - after.x0) || 1, w: 1 - clamp((t - after.t1) / 0.22) };
  }
  return { x, w: 0 };
}

function dirAt(A, t) {
  let d = A.dirKeys[0].dir;
  for (const k of A.dirKeys) if (k.t <= t) d = k.dir;
  return d;
}

function jumpAt(A, t) {
  for (const j of A.jumps) {
    const d = t - j;
    if (d < -0.12 || d > 0.62) continue;
    if (d < 0) {
      const k = (d + 0.12) / 0.12;
      return { y: -0.035 * Math.sin((k * Math.PI) / 2), sx: 1 + 0.06 * k, sy: 1 - 0.08 * k };
    }
    if (d < 0.5) {
      const u = d / 0.5;
      return { y: 0.15 * 4 * u * (1 - u), sx: 0.96, sy: 1.06 };
    }
    const k = Math.sin(((d - 0.5) / 0.12) * Math.PI);
    return { y: -0.02 * k, sx: 1 + 0.05 * k, sy: 1 - 0.07 * k };
  }
  return null;
}

/**
 * Posituren til én figur ved tid t.
 * @returns {{ x: number, pose: object }} x = plass i bildet (andel av bredden)
 */
export function actorPose(A, plan, t, shotType = 'medium') {
  const m = A.m;
  const loco = locoAt(A, t);
  const dir = dirAt(A, t);
  const gi = keyIndex(A.gest, t);
  const cur = A.gest[gi] || { t: -Infinity, g: 'rest' };
  const prev = gi > 0 ? A.gest[gi - 1] : cur;
  const u = cur === prev ? 1 : clamp((t - cur.t) / BLEND);
  const ue = u >= 1 ? 1 : backOut(u);
  const ub = easeInOutSine(u);
  const Gc = GESTURES[cur.g] || GESTURES.rest;
  const Gp = GESTURES[prev.g] || GESTURES.rest;
  const bc = Gc.body || {};
  const bp = Gp.body || {};
  const mix = (key) => lerp(bp[key] || 0, bc[key] || 0, ub);
  const tt = t + A.ph;
  const md = t >= A.outroAt ? { mood: 'happy', MF: MOOD_FACE.happy } : A.moodKeys ? moodAt(A, t) : { mood: A.mood, MF: MOOD_FACE[A.mood] || MOOD_FACE.neutral };
  const mood = md.mood;
  const MF = md.MF;

  // ---- kropp
  const energy = talkEnergy(A, t);
  const beat = A.talk ? bumps(A.beats, t, 0.24) : 0;
  const nod = bumps(A.nods, t, 0.4);
  let crouch = mix('crouch');
  let lean = mix('lean') + 0.012 * Math.sin((tt * TAU) / 4.9) + 0.012 * energy;
  let shoulder = mix('shoulder') + 0.004 * Math.sin((tt * TAU) / 3.3);
  let headY = mix('headY') - 0.005 * energy + 0.007 * beat + 0.012 * nod;
  let headTilt = mix('headTilt') + 0.03 * Math.sin((tt * TAU) / 3.7) + 0.02 * beat * (Math.sin(t * 7.3) > 0 ? 1 : -1);
  const headX = 0.005 * Math.sin((tt * TAU) / 5.3);
  let y = 0;
  let sx = 1;
  let sy = 1;
  let xOff = 0;
  if (mood === 'sad') {
    shoulder -= 0.01;
    headY += 0.008;
  }
  if (mood === 'angry') lean += 0.02;
  if (cur.g === 'cower' || prev.g === 'cower' || mood === 'scared') xOff += (hash01(Math.floor(t * 24) * 13 + A.k * 101) - 0.5) * (cur.g === 'cower' ? 0.008 : 0.003);
  const J = jumpAt(A, t);
  if (J) {
    y += J.y;
    sx *= J.sx;
    sy *= J.sy;
  }
  let rot = 0;
  for (const h of A.hops || []) {
    const d = t - h;
    if (d < 0 || d > 0.32) continue;
    // Skvetter: et lite hopp bakover med strekk.
    const u2 = d / 0.32;
    y += 0.055 * Math.sin(u2 * Math.PI);
    xOff -= 0.035 * Math.sin(u2 * Math.PI);
    sy *= 1 + 0.06 * Math.sin(u2 * Math.PI);
    sx *= 1 - 0.04 * Math.sin(u2 * Math.PI);
  }
  for (const st of A.stumbles || []) {
    const d = t - st;
    if (d < 0 || d > 1.1) continue;
    // Snubler: vingler bakover og tilbake, armene ut.
    const env = Math.sin((d / 1.1) * Math.PI);
    rot += -0.2 * env * Math.sin(d * 14);
    xOff -= 0.04 * env;
  }

  // ---- armer (kanonisk → skjerm)
  const c = ctxFor(A, shoulder, headX, headY, t);
  let fightBody = null;
  const armsC = armsFor(A, cur.g, c, t, cur, plan);
  if (cur.g === 'fight') fightBody = armsC;
  let ag = armsC.g;
  let ak = armsC.k;
  if (u < 1) {
    const armsP = armsFor(A, prev.g, c, t, prev, plan);
    ag = blendArm(c.Sg, armsP.g, armsC.g, ue, m.upArm, m.foreArm);
    ak = blendArm(c.Sk, armsP.k, armsC.k, ue, m.upArm, m.foreArm);
    if (prev.g === 'fight' && !fightBody) fightBody = { lean: (armsP.lean || 0) * (1 - ub), lunge: (armsP.lunge || 0) * (1 - ub) };
  }
  let flinch = 0;
  let trail = null;
  if (fightBody) {
    const w = cur.g === 'fight' ? ub : 1;
    lean += (fightBody.lean || 0) * w;
    xOff += (fightBody.lunge || 0) * w;
    crouch += (fightBody.crouch || 0) * w;
    y += (fightBody.y || 0) * w;
    rot += (fightBody.rot || 0) * w;
    headTilt += (fightBody.headTilt || 0) * w;
    flinch = (fightBody.flinch || 0) * w;
    if (fightBody.trail) trail = fightBody.trail;
  }
  let arms = toScreen(ag, ak, dir);
  const propCanonG = A.propOnG || A.pclass === 'shield';
  let dirEff = dir;

  // ---- ansiktet vender
  const faceOf = (key, G) => key.face ?? (key.g === 'fight' ? 0.7 : G.face) ?? A.baseFace;
  let face = dir * lerp(faceOf(prev, Gp), faceOf(cur, Gc), easeInOutSine(clamp((t - cur.t) / FACE_BLEND)));
  if (shotType === 'close') face *= 0.65;

  // ---- stå / gå (fra her i skjermkoordinater)
  let yS = y - crouch;
  let leanS = dir * lean;
  let legs = standLegs(A, yS, face, leanS);
  if (A.sit) {
    // Sitter: hoftene ned på setet (tronen, steinen, kassen). Har figuren gått inn, setter den seg først nå.
    const sw = A.sitAt ? easeInOutSine(clamp((t - A.sitAt) / 0.45)) : 1;
    if (sw > 0) {
      const ySit = -(-m.hipY - (plan.seat ?? m.shin + m.ankle) - 0.02);
      const sl = sitLegs(A, ySit, face, dir, leanS);
      yS = lerp(yS, ySit, sw);
      if (sw >= 1) legs = sl;
      else {
        const mixLeg = (a, b) => ({ kx: lerp(a.kx, b.kx, sw), ky: lerp(a.ky, b.ky, sw), ax: lerp(a.ax, b.ax, sw), ay: lerp(a.ay, b.ay, sw) });
        legs = { L: mixLeg(legs.L, sl.L), R: mixLeg(legs.R, sl.R) };
      }
    }
  }
  if (loco.w > 0) {
    const gait = GAIT[loco.seg.mode] || GAIT.walk;
    const ph = loco.dist / gait.stride;
    const wy = -gait.crouch + gait.bob * 0.5 * Math.cos(2 * TAU * ph);
    const wl = walkLegs(A, ph, loco.seg.mode, loco.dirMove, wy);
    const wa = walkArms(A, c, ph, loco.seg.mode, loco.dirMove, t);
    const w = easeInOutSine(loco.w);
    arms = blendScreenArms(A, c, arms, wa, w);
    yS = lerp(yS, wy, w);
    leanS = lerp(leanS, gait.lean * loco.dirMove, w);
    legs = blendLegs(A, legs, wl, w, leanS, loco.dirMove);
    face = lerp(face, loco.dirMove * 0.85, w);
    headTilt *= 1 - w * 0.6;
    if (w > 0.5) dirEff = loco.dirMove;
  }

  // ---- øyne, bryn, munn
  const ge = Gc.eyes || {};
  const gb = Gc.brows || {};
  const gi2 = keyIndex(A.glances, t);
  const gl = A.glances[gi2];
  const glP = gi2 > 0 ? A.glances[gi2 - 1] : gl;
  const gu = clamp((t - gl.t) / 0.08);
  let lx = lerp(glP.lx, gl.lx, gu);
  let ly = lerp(glP.ly, gl.ly, gu);
  const eyes = {
    open: 1,
    lx: 0,
    ly: 0,
    size: MF.eyes.size || 1,
    pupil: MF.eyes.pupil || 1,
    lid: MF.eyes.lid || 0,
    squint: MF.eyes.squint || 0,
    happy: mood === 'happy' || mood === 'excited',
  };
  lx += MF.eyes.lx || 0;
  ly += MF.eyes.ly || 0;
  if (u > 0.5) {
    if (ge.lx !== undefined) lx = ge.lx;
    if (ge.ly !== undefined) ly = ge.ly;
    if (ge.open !== undefined) eyes.open = ge.open;
  }
  if (cur.g === 'hold' && A.talk && bumps(A.beats, t, 0.9) > 0.3) ly = -0.1; // ser opp fra boka innimellom
  for (const b of A.blinks) {
    const d = t - b;
    if (d >= 0 && d < 0.17) {
      eyes.open = Math.min(eyes.open, d < 0.045 ? 0.4 : d < 0.12 ? 0 : 0.45);
      break;
    }
    if (b > t) break;
  }
  if (flinch > 0.05) {
    // Blir truffet: knipe øynene igjen.
    eyes.open = Math.min(eyes.open, 1 - flinch);
    eyes.squint = Math.max(eyes.squint, flinch * 0.6);
  }
  eyes.lx = clamp(dir * lx, -1, 1);
  eyes.ly = clamp(ly, -1, 1);
  const brows = {
    y: (MF.brows.y || 0) + (u > 0.3 ? gb.y || 0 : 0) + 0.035 * energy + 0.05 * beat + 0.08 * flinch,
    inner: (MF.brows.inner || 0) + (u > 0.3 ? gb.inner || 0 : 0) - 0.6 * flinch,
    asym: dir * ((MF.brows.asym || 0) + (u > 0.3 ? gb.asym || 0 : 0)),
  };
  const fx = {
    sweat: MF.fx.sweat || 0,
    blush: MF.fx.blush || 0,
    anger: A.action === 'rage' || (A.action === 'fight' && mood === 'angry') || (mood === 'angry' && cur.g === 'fistUp') ? 1 : 0,
    tears: (A.action === 'slump' && mood === 'sad') || (mood === 'sad' && emoteAt(A, t)?.type === 'gloom') ? 0.7 : 0,
    emote: emoteAt(A, t),
  };

  // Ikke ut av bildet (tilbakeslag, hopp bakover): hold figuren innenfor kantene.
  if (xOff && A.upx) {
    const fx = loco.x + (xOff * dir) / A.upx;
    const mg = Math.max(0.06, (plan.portrait ? 0.42 : 0.3) / A.upx);
    const lim = clamp(fx, Math.min(mg, loco.x), Math.max(1 - mg, loco.x));
    if (lim !== fx) xOff = (lim - loco.x) * A.upx * dir;
  }

  // ---- rekvisitt
  const propSide = propCanonG === dirEff > 0 ? 'R' : 'L';
  const pa = arms[propSide]?.pa;
  const front = { L: arms.L.front || undefined, R: arms.R.front || undefined };
  const pose = {
    x: xOff * dir,
    y: yS,
    lean: leanS,
    sx,
    sy,
    shoulder,
    face: clamp(face, -1, 1),
    headX: dir * headX,
    headY,
    headTilt: dir * headTilt,
    arms: { L: arms.L, R: arms.R },
    legs,
    front,
    eyes,
    brows,
    mouth: flinch > 0.4 ? 'E' : visemeAt(A, t),
    expr: mood,
    fx,
    propSide,
    propAngle: pa == null ? undefined : pa,
    rot: rot * dir,
    trail: trail && propCanonG ? (dir > 0 ? trail : { from: Math.PI - trail.from, to: Math.PI - trail.to, fade: trail.fade }) : null,
    time: t,
    boilKey: Math.floor(t * 12) * 3 + A.k,
  };
  // Hender som ligger på bordet / talerstolen (tegnes over platen).
  if (A.tableH) {
    const tg = ON_TABLE[(u < 0.5 ? prev : cur).g];
    if (tg) pose.onTable = { [dir > 0 ? 'R' : 'L']: tg.includes('g'), [dir > 0 ? 'L' : 'R']: tg.includes('k') };
  }
  return { x: loco.x, pose };
}

/** Bildeutsnittet ved tid t. */
export function shotAt(plan, t) {
  const s = plan.shots;
  let i = 0;
  while (i + 1 < s.length && s[i + 1].t0 <= t) i++;
  return s[i];
}

/** Alle figurene i scenen ved tid t (den som snakker sist, så den står foran). */
export function scenePoses(plan, t, shotType) {
  const out = [];
  for (let i = plan.actors.length - 1; i >= 0; i--) {
    const A = plan.actors[i];
    const r = actorPose(A, plan, t, shotType);
    out.push({ A, x: r.x, pose: r.pose });
  }
  return out;
}

/**
 * Positur uten scene (forhåndsvisning av figurer, miniatyrbilde, testark).
 * @param {object} look
 * @param {object} [o] { gesture, mood, face (−1..1), mouth, t, dir }
 */
export function standalonePose(look, o = {}) {
  const P = prepareLook(look);
  const dir = o.dir ?? 1;
  const A = {
    k: 0,
    talk: false,
    P,
    m: P.m,
    R: P.m.upArm + P.m.foreArm,
    r: P.m.headR,
    prop: P.look.prop,
    pclass: PROP_CLASS[P.look.prop] || null,
    x0: 0.5,
    upx: 1,
    mood: o.mood || 'happy',
    action: o.gesture === 'fight' ? 'fight' : 'talk',
    path: [],
    dirKeys: [{ t: -Infinity, dir }],
    gest: [{ t: -Infinity, g: o.gesture || 'rest', face: o.face ?? 0.3 }],
    beats: [],
    nods: [],
    blinks: [],
    glances: [{ t: -Infinity, lx: o.lx || 0, ly: o.ly || 0 }],
    jumps: [],
    a0: 0,
    a1: 0,
    words: null,
    mouth: null,
    propOnG: o.gesture === 'fight' && WEAPONS.has(P.look.prop),
    fightT0: 0,
    fightOff: 0,
    baseFace: o.face ?? 0.3,
    outroAt: Infinity,
    ph: 0,
  };
  const { pose } = actorPose(A, null, o.t ?? 0.6, 'medium');
  if (o.mouth) pose.mouth = o.mouth;
  return { prep: P, pose };
}

export const GESTURE_NAMES = Object.keys(GESTURES);
