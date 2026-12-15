// Koreograferte kamper mellom to figurer med våpen. En kamp er en rekke trekk (hugg og parering, overhånds-
// slag, lavt sveip, unnamanøver, låste våpen, siste stormløp …). Hvert trekk er nøkkelbilder for begge, så de
// flytter seg, tar sats, treffer og gir etter. Treffene får en brøkdels stopp, og de store øyeblikkene går i sakte film.
// Alt er rene funksjoner av tiden, så kameraet kan følge med og forhåndsvisningen kan spole fritt.
import { clamp, lerp, mulberry32, easeInOutSine } from '../rng.js';
import { FEEL } from './actor.js';

const sin = Math.sin;
const cos = Math.cos;
const TAU = Math.PI * 2;

// Grep i overkroppens rom: g = hånden, d = retningen våpenet peker (+z er mot motstanderen).
const HOLD = {
  guard: [0.2, 0.12, 0.4, -0.3, 0.82, 0.5],
  guardLow: [0.26, 0.02, 0.34, -0.35, 0.35, 0.87],
  wind: [0.36, 0.5, 0.02, 0.42, 0.62, -0.66],
  mid: [0.1, 0.3, 0.48, -0.1, 0.42, 0.9],
  cut: [-0.12, 0.02, 0.44, -0.78, -0.18, 0.6],
  back: [-0.16, 0.3, 0.34, -0.72, 0.45, -0.5],
  over: [0.12, 0.84, 0.06, 0.05, 0.35, -0.93],
  overMid: [0.1, 0.62, 0.4, 0, 0.75, 0.66],
  smash: [0.08, -0.06, 0.46, 0, -0.42, 0.9],
  block: [0.3, 0.56, 0.36, -0.97, 0.16, 0.16],
  blockS: [0.16, 0.1, 0.44, -0.16, 0.97, 0.16],
  low: [0.3, -0.08, 0.28, 0.8, -0.3, 0.5],
  lowMid: [0.1, -0.1, 0.44, 0.1, -0.28, 0.95],
  lowEnd: [-0.12, -0.08, 0.38, -0.85, -0.2, 0.45],
  thrustW: [0.36, 0.14, 0.06, -0.1, 0.06, 0.99],
  thrust: [0.14, 0.2, 0.5, -0.02, 0.03, 1],
  lock: [0.1, 0.12, 0.5, -0.3, 0.93, 0.2],
  droop: [0.34, -0.02, 0.26, 0.15, -0.62, 0.77],
  plant: [0.36, 0.16, 0.34, 0.02, 1, 0.1],
  trail: [0.34, -0.04, 0.02, 0.35, -0.3, -0.88],
  side: [0.3, 0.34, 0.16, 0.2, 0.9, -0.35],
  up2: [0.06, 0.44, 0.42, 0.34, 0.9, 0.2],
  across: [0.22, 0.2, 0.44, -0.96, 0.26, 0.08],
  tall: [0.46, 0.2, 0.34, 0.06, 0.99, 0.12],
  tipOut: [0.24, 0.2, 0.4, 0.5, 0.5, 0.7],
  wing: [0.5, 0.36, 0.22, 0.72, 0.62, 0.3],
  in: [0.2, 0.3, 0.46, -0.3, 0.85, 0.42],
  stab: [0.22, 0.26, 0.5, -0.06, 0.08, 1],
  high: [-0.02, 0.56, 0.42, -0.3, 0.5, 0.82],
  drop: [0.5, 0, 0.1, 0.75, -0.2, 0.5],
};
// Beinstillinger: [fram, kne] for begge bein, hvor lavt han står, og hvor bredt.
const LEGS = {
  stance: [0.42, 0.4, -0.38, 0.3, 0.06, 0.14],
  lunge: [0.85, 0.85, -0.62, 0.22, 0.13, 0.12],
  wide: [0.55, 0.7, -0.5, 0.45, 0.12, 0.2],
  deep: [1.15, 1.45, -0.75, 0.95, 0.22, 0.18],
  air: [1.0, 1.5, 0.25, 1.25, 0, 0.08],
  tuck: [1.5, 2.0, 1.35, 2.0, 0.05, 0.08],
  kneel: [1.35, 1.5, -0.35, 1.25, 0.24, 0.12],
  stand: [0.12, 0.08, -0.1, 0.06, 0.01, 0.1],
};
const BASE = { x: 0, z: 0, y: 0, yaw: 0, roll: 0, pitch: 0, lean: 0.12, side: 0, twist: 0.18, hp: -0.05, hy: 0, shake: 0, lie: 0 };
const NUM = Object.keys(BASE);

const E = {
  smooth: easeInOutSine,
  in: (k) => k * k * k,
  snap: (k) => (k < 0.5 ? 8 * k ** 4 : 1 - (-2 * k + 2) ** 4 / 2),
  out: (k) => 1 - (1 - k) ** 3,
  lin: (k) => k,
};

/** Samler nøkkelbildene for begge. Plassen er langs kampaksen x, og f[i] er retningen figuren vender. */
class Score {
  constructor(home, z, scale) {
    this.z0 = z;
    this.sc = scale;
    this.tr = [0, 1].map((i) => [{ t: -9, ...BASE, x: home[i], z, hold: HOLD.guard, legs: LEGS.stance, feel: 'determined', e: 'smooth' }]);
    this.f = [1, -1];
    this.ev = [];
    this.shots = [];
    this.slow = [];
    this.mid = (home[0] + home[1]) / 2;
  }
  last(i) { return this.tr[i][this.tr[i].length - 1]; }
  key(i, t, o, e = 'smooth') {
    const p = this.last(i);
    const q = { ...p, yaw: 0, roll: 0, pitch: 0, y: 0, shake: 0, ...o, t, e };
    if (o.lie === undefined) q.lie = p.lie;
    if (o.hold) q.hold = HOLD[o.hold];
    if (o.left) { const h = HOLD[o.left]; q.left = [-h[0], h[1], h[2], -h[3], h[4], h[5]]; if (!p.left) p.left = q.left; }
    if (o.legs) q.legs = LEGS[o.legs];
    if (q.t <= p.t) q.t = p.t + 0.01;
    // Full runde: neste nøkkel starter fra null igjen.
    q.spin = { yaw: o.yaw || 0, roll: o.roll || 0, pitch: o.pitch || 0 };
    this.tr[i].push(q);
  }
  hit(t, type, amp, at) { this.ev.push({ t, type, amp, ...at }); }
  shot(t, type, o = {}) { this.shots.push({ t, type, ...o }); }
}

// Avstanden mellom dem når våpnene møtes.
const gapOf = (S) => 1.62 * (S.sc[0] + S.sc[1]) / 2 + 0.1;

// Hvert trekk: fn(S, t0, a, d, rnd) → lengden. a angriper, d forsvarer.
const MOVES = {
  circle(S, t, a, d) {
    const T = 1.5;
    S.shot(t, 'wide', { az: 0.25, orbit: 0.35, d: 5.6 });
    for (const [i, s] of [[a, 1], [d, -1]]) {
      S.key(i, t + 0.1, { hold: 'guardLow', legs: 'stance', feel: 'determined' });
      S.key(i, t + T * 0.55, { z: S.z0 + s * 0.45, hold: 'guard', legs: 'wide', twist: 0.3 });
      S.key(i, t + T, { z: S.z0 + s * 0.2, hold: 'guardLow', legs: 'stance' });
    }
    return T;
  },
  slash(S, t, a, d) {
    const f = S.f[a];
    const G = gapOf(S);
    const X = S.last(d).x;
    S.shot(t, 'over', { who: a, d: 3.7 });
    S.shot(t + 0.46, 'side', { d: 3.9, az: 0.35 * f, el: 0.06, push: 0.9 });
    S.key(a, t + 0.3, { x: X - f * (G + 1.1), hold: 'wind', legs: 'stance', twist: -0.75, lean: -0.05, feel: 'angry' });
    S.key(d, t + 0.4, { z: S.z0, hold: 'guard', legs: 'stance', feel: 'wide' });
    S.key(a, t + 0.56, { x: X - f * G, z: S.z0, hold: 'mid', legs: 'lunge', twist: 0.25, lean: 0.3, feel: 'rage' }, 'in');
    S.key(d, t + 0.55, { hold: 'blockS', legs: 'wide', twist: 0.3, lean: -0.02, feel: 'determined' }, 'snap');
    S.hit(t + 0.56, 'clash', 1, { a, d });
    S.key(a, t + 0.78, { x: X - f * (G - 0.12), hold: 'cut', legs: 'lunge', twist: 0.75, lean: 0.34 }, 'out');
    S.key(d, t + 0.8, { x: X + f * 0.42, hold: 'blockS', legs: 'wide', lean: -0.2, twist: 0.1, feel: 'pain' }, 'out');
    S.key(a, t + 1.12, { x: X - f * (G + 0.25), hold: 'guard', legs: 'stance', feel: 'determined' });
    S.key(d, t + 1.14, { hold: 'guard', legs: 'stance', feel: 'angry' });
    return 1.14;
  },
  smash(S, t, a, d) {
    const f = S.f[a];
    const G = gapOf(S);
    const X = S.last(d).x;
    S.shot(t, 'low', { who: d, d: 3.4 });
    S.shot(t + 0.92, 'top', { d: 5.4, el: 0.5, az: 0.5 * f });
    S.key(a, t + 0.34, { hold: 'over', legs: 'deep', lean: 0.1, twist: 0, feel: 'rage' });
    S.key(a, t + 0.68, { x: X - f * (G + 0.15), y: 0.85, hold: 'over', legs: 'air', lean: -0.28, twist: 0, feel: 'rage' }, 'out');
    S.key(a, t + 0.9, { x: X - f * (G - 0.25), hold: 'smash', legs: 'deep', lean: 0.6, twist: 0, feel: 'rage' }, 'in');
    S.hit(t + 0.9, 'slam', 1.7, { a, d, x: X + f * 0.1 });
    S.key(d, t + 0.5, { hold: 'guard', legs: 'deep', lean: 0.2, feel: 'scared' });
    S.key(d, t + 0.72, { hold: 'guardLow', legs: 'deep', lean: 0.2, feel: 'scared' });
    S.key(d, t + 1.14, { x: X + f * 0.5, z: S.z0 + 1.15, y: 0, hold: 'guardLow', legs: 'tuck', roll: -f * TAU, lean: 0.5, feel: 'pain' }, 'smooth');
    S.key(d, t + 1.34, { hold: 'guardLow', legs: 'deep', lean: 0.2, feel: 'angry' }, 'out');
    S.key(a, t + 1.3, { hold: 'smash', legs: 'deep', lean: 0.55, twist: 0, feel: 'angry' });
    S.key(a, t + 1.62, { hold: 'guardLow', legs: 'wide', feel: 'angry' });
    S.key(d, t + 1.66, { z: S.z0 + 0.5, hold: 'guard', legs: 'stance', feel: 'determined' });
    return 1.66;
  },
  sweep(S, t, a, d) {
    const f = S.f[a];
    const G = gapOf(S);
    const X = S.last(d).x;
    S.shot(t, 'side', { d: 4.4, az: -0.3 * f, el: 0.02, push: 0.86 });
    S.shot(t + 0.94, 'low', { who: a, d: 3.3 });
    S.key(a, t + 0.28, { x: X - f * (G + 0.4), hold: 'low', legs: 'deep', twist: -0.7, lean: 0.35, feel: 'angry' });
    S.key(a, t + 0.66, { x: X - f * (G - 0.1), hold: 'lowEnd', legs: 'deep', yaw: -TAU, twist: 0.6, lean: 0.4, feel: 'rage' });
    S.hit(t + 0.5, 'swing', 0, { a, d });
    S.key(d, t + 0.32, { hold: 'guard', legs: 'deep', lean: 0.2, feel: 'wide' });
    S.key(d, t + 0.6, { y: 1.0, z: S.z0, hold: 'over', legs: 'tuck', lean: -0.1, twist: 0, feel: 'determined' }, 'out');
    S.key(a, t + 0.9, { hold: 'block', legs: 'deep', twist: 0, lean: -0.12, feel: 'wide' }, 'snap');
    S.key(d, t + 0.95, { x: X - f * 0.2, hold: 'overMid', legs: 'lunge', lean: 0.35, twist: 0, feel: 'rage' }, 'in');
    S.hit(t + 0.95, 'clash', 1.3, { a: d, d: a });
    S.key(d, t + 1.2, { x: X + f * 0.2, hold: 'mid', legs: 'lunge', lean: 0.2 }, 'out');
    S.key(a, t + 1.22, { x: X - f * (G + 0.35), hold: 'block', legs: 'deep', lean: -0.25, feel: 'pain' }, 'out');
    S.key(a, t + 1.5, { hold: 'guard', legs: 'stance', feel: 'angry' });
    S.key(d, t + 1.5, { hold: 'guard', legs: 'stance', feel: 'determined' });
    return 1.5;
  },
  // Forsvareren dukker under et vannrett hugg, glir forbi og treffer rustningen bakfra. De bytter side.
  duck(S, t, a, d) {
    const f = S.f[a];
    const G = gapOf(S);
    const X = S.last(d).x;
    const ax = X - f * G;
    S.shot(t, 'over', { who: d, d: 3.9 });
    S.shot(t + 0.44, 'side', { d: 3.8, az: 0.2 * f, el: 0.04, push: 0.95 });
    S.key(a, t + 0.32, { x: ax - f * 0.3, z: S.z0 - 0.15, hold: 'wind', legs: 'wide', twist: -0.9, lean: 0, feel: 'rage' });
    S.key(a, t + 0.62, { x: ax, hold: 'cut', legs: 'lunge', twist: 0.95, lean: 0.25, feel: 'rage' }, 'snap');
    S.hit(t + 0.5, 'swing', 0, { a, d });
    S.key(d, t + 0.36, { hold: 'guardLow', legs: 'stance', feel: 'determined' });
    S.key(d, t + 0.54, { x: X - f * 0.5, z: S.z0 + 0.6, hold: 'low', legs: 'deep', lean: 0.85, twist: -0.4, hp: -0.4, feel: 'wide' }, 'snap');
    S.key(d, t + 0.84, { x: ax - f * 0.75, z: S.z0 + 0.4, hold: 'wind', legs: 'wide', yaw: -f * Math.PI * 0.75, twist: -0.6, lean: 0.2, feel: 'angry' }, 'smooth');
    S.f[a] = -f;
    S.f[d] = f;
    S.key(d, t + 1.02, { x: ax - f * 0.95, z: S.z0 + 0.1, hold: 'cut', legs: 'lunge', twist: 0.7, lean: 0.3, feel: 'rage', turn: true }, 'in');
    S.hit(t + 0.98, 'hit', 1.1, { a: d, d: a });
    S.key(a, t + 0.96, { hold: 'cut', legs: 'lunge', twist: 0.5, lean: 0.4, feel: 'wide' });
    S.key(a, t + 1.22, { x: ax + f * 0.55, z: S.z0, hold: 'low', legs: 'deep', lean: 0.55, yaw: 0, feel: 'pain', turn: true }, 'out');
    S.key(a, t + 1.6, { x: ax + f * 0.7, hold: 'guard', legs: 'stance', feel: 'angry' });
    S.key(d, t + 1.6, { x: ax + f * 0.7 - f * (G + 0.6), z: S.z0, hold: 'guard', legs: 'stance', feel: 'determined' });
    return 1.6;
  },
  // Våpnene låses, ansikt mot ansikt, til den ene kaster den andre bakover.
  lock(S, t, a, d) {
    const f = S.f[a];
    const M = clamp((S.last(a).x + S.last(d).x) / 2, -1, 1);
    const h = gapOf(S) * 0.6;
    S.shot(t, 'side', { d: 5, az: 0, el: 0.08, push: 0.8 });
    S.shot(t + 0.5, 'lock', { d: 2.75 });
    S.shot(t + 1.86, 'side', { d: 5.2, az: 0.3 * f, el: 0.05, push: 1.06 });
    for (const [i, s] of [[a, -f], [d, f]]) {
      S.key(i, t + 0.26, { hold: 'wind', legs: 'deep', z: S.z0, twist: -0.6, lean: 0.1, feel: 'rage' });
      S.key(i, t + 0.5, { x: M + s * h, hold: 'lock', legs: 'lunge', twist: 0.1, lean: 0.34, feel: 'rage' }, 'in');
      S.key(i, t + 1.0, { x: M + s * h + f * 0.12, hold: 'lock', legs: 'lunge', twist: 0.05, lean: 0.4, shake: 1, hp: -0.2, feel: i === a ? 'rage' : 'determined' });
      S.key(i, t + 1.6, { x: M + s * h + f * 0.42, hold: 'lock', legs: 'lunge', twist: i === a ? 0.2 : 0, lean: i === a ? 0.5 : 0.08, shake: 1.2, hp: -0.1, feel: i === a ? 'rage' : 'scared' });
    }
    S.hit(t + 0.5, 'clash', 1.6, { a, d });
    for (let k = 0; k < 7; k++) S.hit(t + 0.64 + k * 0.15, 'grind', 0.12, { a, d });
    S.slow.push([t + 0.52, t + 1.5, 0.62]);
    S.key(a, t + 1.84, { x: M + f * 0.35, hold: 'cut', legs: 'lunge', twist: 0.9, lean: 0.4, feel: 'rage' }, 'in');
    S.hit(t + 1.82, 'hit', 1.5, { a, d });
    S.key(d, t + 2.02, { x: M + f * 1.6, y: 0.5, hold: 'block', legs: 'air', lean: -0.4, pitch: -0.35, feel: 'pain' }, 'out');
    S.key(d, t + 2.5, { x: M + f * 2.9, hold: 'low', legs: 'kneel', lean: 0.45, feel: 'pain' }, 'out');
    S.hit(t + 2.24, 'skid', 0.6, { a, d });
    S.key(a, t + 2.5, { x: M + f * 0.5, hold: 'guardLow', legs: 'wide', feel: 'angry' });
    S.key(d, t + 2.85, { x: M + f * 2.8, hold: 'guard', legs: 'stance', lean: 0.2, feel: 'angry' });
    return 2.85;
  },
  // Alene: løfter våpenet, og kameraet følger klingen fra skjeftet til tuppen.
  show(S, t) {
    S.solo = 0.3;
    S.flat = true;
    const x = S.last(0).x;
    S.key(0, t + 0.05, { x, hold: 'across', legs: 'stand', lean: 0, twist: 0, feel: 'determined' });
    S.key(0, t + 2.9, { x, hold: 'across', legs: 'stand', lean: 0, twist: 0, feel: 'determined' });
    S.key(0, t + 3.7, { x, hold: 'tall', legs: 'wide', lean: 0, twist: 0, feel: 'determined' });
    S.key(0, t + 5.4, { x, hold: 'tall', legs: 'wide', lean: 0.02, twist: 0, feel: 'determined' });
    S.shot(t, 'blade', { d: 1.95 });
    S.shot(t + 2.95, 'solo', { from: [2.2, 0.45, 4.2], to: [0.9, 0.4, 4.7], at: [0, 1.75, 0] });
    return 5.5;
  },
  // Alene: en svale stuper forbi, og sverdet går ned og opp igjen raskere enn øyet rekker å følge.
  swallow(S, t) {
    S.solo = 0.95;
    const x = S.last(0).x;
    S.key(0, t + 0.05, { x, hold: 'over', legs: 'stance', lean: -0.04, twist: 0, feel: 'determined' });
    S.key(0, t + 1.5, { x, hold: 'over', legs: 'wide', lean: 0, twist: -0.1, feel: 'determined' });
    S.key(0, t + 1.66, { x: x + 0.25, hold: 'smash', legs: 'lunge', lean: 0.34, twist: 0.1, feel: 'rage' }, 'in');
    S.key(0, t + 1.86, { x: x + 0.45, hold: 'up2', legs: 'lunge', lean: -0.05, twist: -0.3, feel: 'rage' }, 'snap');
    S.slow.push([t + 1.5, t + 1.95, 0.45]);
    S.hit(t + 1.56, 'swing', 0, { a: 0 });
    S.hit(t + 1.76, 'swing', 0, { a: 0 });
    S.hit(t + 1.8, 'swallow', 0, { a: 0, x: x + 1.5 });
    S.key(0, t + 3.0, { x: x + 0.45, hold: 'up2', legs: 'lunge', lean: -0.02, twist: -0.3, feel: 'determined' });
    S.key(0, t + 3.6, { x: x + 0.3, hold: 'guardLow', legs: 'stance', lean: 0.05, twist: 0, feel: 'determined' });
    S.shot(t, 'solo', { from: [1.6, 1.0, 5.4], to: [1.2, 1.2, 4.6], at: [0.7, 1.45, 0] });
    return 3.7;
  },
  // Alene: ett sverd i hver hånd.
  twin(S, t) {
    S.solo = 0.25;
    const x = S.last(0).x;
    const k = (d, hold, left, o = {}, e = 'snap') => S.key(0, t + d, { x, hold, left, legs: 'wide', lean: 0.06, twist: 0, feel: 'determined', ...o }, e);
    k(0.05, 'wing', 'wing', { legs: 'stand' });
    k(1.0, 'in', 'in', {}, 'smooth');
    k(1.6, 'in', 'in', {}, 'smooth');
    k(1.85, 'cut', 'wing', { twist: 0.45, legs: 'lunge', feel: 'rage', x: x + 0.12 });
    k(2.2, 'wing', 'cut', { twist: -0.45, legs: 'lunge', feel: 'rage', x: x + 0.24 });
    k(2.55, 'stab', 'in', { twist: 0.3, legs: 'deep', feel: 'rage', x: x + 0.3 });
    k(2.95, 'in', 'stab', { twist: -0.3, legs: 'deep', feel: 'rage', x: x + 0.3 });
    k(3.6, 'wing', 'wing', { lean: -0.02 }, 'smooth');
    k(4.8, 'wing', 'wing', { lean: 0.02 }, 'smooth');
    for (const d of [1.76, 2.1, 2.46, 2.86]) S.hit(t + d, 'swing', 0, { a: 0 });
    S.shot(t, 'solo', { from: [-1.5, 1.3, 3.1], to: [0.2, 1.2, 4.3], at: [0, 1.25, 0] });
    S.shot(t + 1.65, 'solo', { from: [2.6, 0.7, 4.1], to: [1.6, 0.8, 3.9], at: [0.1, 1.2, 0] });
    S.shot(t + 3.3, 'solo', { from: [0, 0.5, 3.9], to: [0, 0.6, 4.8], at: [0, 1.35, 0] });
    return 4.9;
  },
  // De måler hverandre: nesten helt stille, bare føttene og øynene beveger seg.
  stare(S, t, a, d) {
    S.shot(t, 'wide', { az: -0.5, orbit: 0.5, d: 6.6, el: 0.07 });
    S.shot(t + 1.5, 'face', { who: d, d: 2.35 });
    S.shot(t + 2.5, 'face', { who: a, d: 2.35 });
    S.shot(t + 3.5, 'low', { who: a, d: 4.2 });
    for (const [i, s, h] of [[a, -S.f[a], 'trail'], [d, S.f[a], 'side']]) {
      S.key(i, t + 0.1, { x: s * 2.3, hold: h, legs: 'stand', lean: 0.04, twist: 0.1, feel: i === a ? 'half' : 'angry' });
      S.key(i, t + 1.6, { x: s * 2.15, z: S.z0 - s * 0.14, hold: h, legs: 'stance', lean: 0.1, feel: i === a ? 'determined' : 'angry' });
      S.key(i, t + 3.2, { x: s * 2.0, z: S.z0, hold: h, legs: 'wide', lean: 0.16, feel: i === a ? 'determined' : 'rage' });
      S.key(i, t + 4.6, { x: s * 1.9, hold: h, legs: 'wide', lean: 0.2, feel: i === a ? 'determined' : 'rage' });
    }
    return 4.6;
  },
  // To lynraske hugg, ned og opp igjen, som bommer med en hårsbredd.
  feint(S, t, a, d) {
    const f = S.f[a];
    const G = gapOf(S) + 0.25;
    const X = S.last(d).x;
    S.shot(t, 'side', { d: 4.7, az: 0.25 * f, el: 0.03, push: 0.86 });
    S.shot(t + 1.02, 'over', { who: d, d: 3.9 });
    S.key(a, t + 0.34, { x: X - f * (G + 0.9), hold: 'over', legs: 'stance', lean: 0, twist: 0, feel: 'angry' });
    S.key(a, t + 0.54, { x: X - f * G, hold: 'smash', legs: 'lunge', lean: 0.36, twist: 0.1, feel: 'rage' }, 'in');
    S.hit(t + 0.46, 'swing', 0, { a, d });
    S.key(d, t + 0.38, { hold: 'trail', legs: 'stance', lean: 0.05, feel: 'determined' });
    S.key(d, t + 0.56, { x: X + f * 0.34, hold: 'trail', legs: 'wide', lean: -0.36, hp: -0.15, feel: 'wide' }, 'snap');
    S.key(a, t + 0.76, { x: X - f * (G - 0.4), hold: 'up2', legs: 'lunge', lean: -0.05, twist: -0.3, feel: 'rage' }, 'snap');
    S.hit(t + 0.7, 'swing', 0, { a, d });
    S.key(d, t + 0.8, { x: X + f * 0.8, z: S.z0 + 0.4, hold: 'trail', legs: 'deep', lean: -0.2, side: 0.2, feel: 'wide' }, 'snap');
    S.key(a, t + 1.5, { x: X - f * (G - 0.2), hold: 'side', legs: 'wide', lean: 0.1, feel: 'angry' });
    S.key(d, t + 1.5, { x: X + f * 1.1, z: S.z0, hold: 'trail', legs: 'stance', lean: 0.1, feel: 'determined' });
    return 1.5;
  },
  // Ett avgjørende slag: begge slår samtidig. Langsverdet tar pannebåndet, tresverdet treffer.
  onestrike(S, t, a, d) {
    const f = S.f[a];
    const M = 0;
    S.shot(t, 'side', { d: 6, az: 0.1, el: 0.02, push: 0.66 });
    S.shot(t + 2.1, 'low', { who: d, d: 4 });
    S.shot(t + 3.3, 'wide', { az: 0.5, orbit: 0.3, d: 5.4, el: 0.12 });
    S.key(d, t + 0.5, { x: M + f * 1.95, hold: 'wind', legs: 'deep', lean: 0.3, twist: -0.5, feel: 'rage' });
    S.key(a, t + 0.5, { x: M - f * 1.95, hold: 'trail', legs: 'deep', lean: 0.3, twist: -0.2, feel: 'determined' });
    S.key(d, t + 1.0, { x: M + f * 0.95, hold: 'wind', legs: 'lunge', lean: 0.2, twist: -0.7, feel: 'rage' }, 'in');
    S.key(a, t + 1.0, { x: M - f * 0.85, y: 0.62, hold: 'over', legs: 'air', lean: -0.12, twist: 0, feel: 'rage' }, 'out');
    S.key(d, t + 1.11, { x: M + f * 0.86, hold: 'high', legs: 'lunge', lean: 0.22, twist: 0.3, feel: 'rage' }, 'lin');
    S.key(d, t + 1.24, { x: M + f * 0.8, hold: 'cut', legs: 'lunge', lean: 0.25, twist: 0.9, feel: 'rage' }, 'in');
    S.key(a, t + 1.22, { x: M - f * 0.62, y: 0.42, hold: 'smash', legs: 'air', lean: 0.4, twist: 0, feel: 'rage' }, 'in');
    S.slow.push([t + 0.96, t + 1.34, 0.26]);
    S.hit(t + 1.12, 'band', 0, { a: d, d: a });
    S.hit(t + 1.22, 'hit', 1.7, { a, d, snd: 'thud' });
    S.key(a, t + 1.5, { x: M - f * 0.7, y: 0, hold: 'smash', legs: 'deep', lean: 0.4, feel: 'determined' }, 'in');
    S.key(d, t + 1.5, { x: M + f * 0.95, hold: 'drop', legs: 'stance', lean: -0.1, twist: 0.2, hp: -0.2, feel: 'wide' }, 'out');
    S.key(d, t + 2.1, { x: M + f * 1.0, hold: 'drop', legs: 'kneel', lean: 0.1, feel: 'pain', twist: 0 });
    S.key(d, t + 2.5, { hold: 'drop', legs: 'kneel', lean: 0.15, feel: 'pain' });
    S.key(d, t + 3.1, { x: M + f * 1.15, hold: 'drop', legs: 'stand', lean: 0, twist: 0, hp: 0, lie: 1, feel: 'closed' }, 'in');
    S.hit(t + 3.04, 'skid', 0.7, { a, d });
    S.key(a, t + 2.6, { hold: 'guardLow', legs: 'wide', lean: 0.2, feel: 'determined' });
    S.key(a, t + 4.4, { hold: 'trail', legs: 'stand', lean: 0.02, hp: 0.12, feel: 'sad' });
    S.key(d, t + 4.5, { feel: 'closed' });
    return 4.6;
  },
  // Siste stormløp: de springer mot hverandre, krysser i lufta, og blir stående med ryggen til.
  charge(S, t, a, d) {
    const f = S.f[a];
    S.shot(t, 'face', { who: a, d: 2.5 });
    S.shot(t + 0.5, 'face', { who: d, d: 2.5 });
    S.shot(t + 1, 'side', { d: 6.4, az: 0, el: 0.05, push: 0.62 });
    S.shot(t + 2.2, 'wide', { az: 0.3, orbit: 0.2, d: 5.2, el: 0.1 });
    for (const [i, s] of [[a, -f], [d, f]]) {
      S.key(i, t + 0.7, { x: s * 2.7, z: S.z0 + s * 0.12 * f, hold: s > 0 ? 'guard' : 'wind', legs: 'deep', lean: 0.25, twist: s > 0 ? 0.1 : -0.7, feel: i === a ? 'determined' : 'rage' });
      S.key(i, t + 1.06, { hold: 'wind', legs: 'deep', lean: 0.5, twist: -0.8, feel: 'rage' });
      S.key(i, t + 1.5, { x: s * 0.95, y: 0.45, hold: 'wind', legs: 'air', lean: 0.2, twist: -0.8, feel: 'rage' }, 'in');
      S.key(i, t + 1.64, { x: s * 0.1, y: 0.55, hold: 'mid', legs: 'air', lean: 0.3, twist: 0.2, feel: 'rage' }, 'lin');
      S.key(i, t + 1.8, { x: -s * 0.95, y: 0.35, hold: 'cut', legs: 'air', lean: 0.3, twist: 0.9, feel: 'rage' }, 'lin');
      S.key(i, t + 2.15, { x: -s * 2.1, y: 0, hold: 'cut', legs: 'deep', lean: 0.45, twist: 0.8, feel: 'determined' }, 'out');
    }
    S.slow.push([t + 1.46, t + 1.82, 0.3]);
    S.hit(t + 1.64, 'finish', 2.2, { a, d });
    S.hit(t + 1.98, 'skid', 0.5, { a, d });
    S.key(a, t + 3.0, { hold: 'cut', legs: 'deep', lean: 0.4, twist: 0.7, feel: 'determined' });
    S.key(d, t + 2.9, { hold: 'cut', legs: 'deep', lean: 0.4, twist: 0.7, feel: 'wide' });
    S.key(d, t + 3.35, { hold: 'droop', legs: 'kneel', lean: 0.5, twist: 0, feel: 'pain', hp: 0.3 });
    S.hit(t + 3.3, 'skid', 0.5, { a, d });
    S.shot(t + 3.15, 'low', { who: a, d: 3.6 });
    S.key(a, t + 3.6, { hold: 'plant', legs: 'stand', lean: 0.02, twist: 0.3, hp: 0, feel: 'sad' });
    S.key(d, t + 4, { hold: 'droop', legs: 'kneel', lean: 0.55, twist: 0, feel: 'sad', hp: 0.35 });
    S.crossed = true;
    return 4;
  },
};

/**
 * @param {object} o { t0, t1, home: [x, x], z, scale: [a, b], moves, win (0 | 1), seed }
 */
export function planFight({ t0, t1, home, z = 0.2, scale = [1, 1], moves = null, win = 0, seed = 1 }) {
  const rnd = mulberry32(seed);
  const S = new Score(home, z, scale);
  const T = t1 - t0;
  let list = (moves || []).filter((m) => MOVES[m]);
  if (!list.length) {
    // Fyll tiden: variasjon i midten, og låste våpen eller stormløp mot slutten når det er plass.
    const pool = ['slash', 'smash', 'sweep', 'duck'].sort(() => rnd() - 0.5);
    let left = T - 0.2;
    const tail = left > 7.5 ? 'charge' : left > 4.4 ? 'lock' : null;
    if (tail) left -= tail === 'charge' ? 4.4 : 3.2;
    for (let i = 0; left > 0.8 && i < 12; i++) { const m = pool[i % pool.length]; list.push(m); left -= 1.55; }
    if (tail) list.push(tail);
  }
  let t = 0.15;
  let who = list.length === 1 ? win : 1 - win;
  for (const m of list) {
    const a = m === 'feint' ? 1 - win : m === 'charge' || m === 'stare' || m === 'onestrike' || (m === 'lock' && m === list[list.length - 1]) ? win : who;
    t += MOVES[m](S, t, a, 1 - a, rnd);
    who = 1 - who;
  }
  // Treffene: en brøkdels stopp. Sakte film: egne biter. q(ekte tid) → tiden i koreografien.
  const segs = [...S.slow.map(([a, b, r]) => [a, b, r])];
  for (const e of S.ev) if (['clash', 'hit', 'finish'].includes(e.type)) segs.push([e.t, e.t + 0.012, 0.16]);
  segs.sort((a, b) => a[0] - b[0]);
  const warped = [];
  let at = 0;
  let real = 0;
  for (const [a, b, r] of segs) {
    const s = Math.max(a, at);
    if (s >= b) continue;
    if (s > at) { warped.push([real, at, 1]); real += s - at; }
    warped.push([real, s, r]);
    real += (b - s) / r;
    at = b;
  }
  warped.push([real, at, 1]);
  real += t - at;
  // Passer ikke trekkene helt med tiden, spilles de litt raskere eller saktere.
  const rate = clamp(real / Math.max(1, T), 0.8, 1.3);
  const toFight = (x) => { const r = (x - t0) * rate; let i = warped.length - 1; while (i > 0 && r < warped[i][0]) i--; return warped[i][1] + (r - warped[i][0]) * warped[i][2]; };
  const toReal = (q) => { let i = warped.length - 1; while (i > 0 && q < warped[i][1]) i--; return t0 + (warped[i][0] + (q - warped[i][1]) / warped[i][2]) / rate; };
  const ev = S.ev.map((e) => ({ ...e, q: e.t, t: toReal(e.t) })).sort((a, b) => a.t - b.t);
  const shots = S.shots.map((s) => ({ ...s, t: toReal(s.t) })).sort((a, b) => a.t - b.t);
  shots.forEach((s, i) => { s.t1 = shots[i + 1]?.t ?? t1; });
  if (shots.length) shots[0].t = t0 - 1;
  return { t0, t1, S, ev, shots, toFight, toReal, z, scale, len: t };
}

/** Tilstanden til figur i (0 | 1) ved ekte tid t: plass, kroppsvinkler, våpen og uttrykk. */
export function fightState(F, i, t) {
  const q = F.toFight(t);
  const tr = F.S.tr[i];
  let k = 0;
  while (k < tr.length - 1 && q >= tr[k + 1].t) k++;
  const A = tr[k];
  const B = tr[Math.min(tr.length - 1, k + 1)];
  // Første nøkkel ligger langt tilbake: gli bare inn det siste lille stykket.
  const from = Math.max(A.t, B.t - 1.2);
  const u = B === A ? 1 : clamp((q - from) / Math.max(0.01, B.t - from));
  const e = (E[B.e] || E.smooth)(u);
  const s = {};
  for (const n of NUM) s[n] = lerp(['yaw', 'roll', 'pitch'].includes(n) ? 0 : A[n], B[n], e);
  if (B === A) { s.yaw = 0; s.roll = 0; s.pitch = 0; } // ferdig: en hel runde er null igjen
  const h = A.hold.map((v, n) => lerp(v, B.hold[n], e));
  const left = A.left && B.left ? A.left.map((v, n) => lerp(v, B.left[n], e)) : null;
  const L = A.legs.map((v, n) => lerp(v, B.legs[n], e));
  // Skritt: beina løper med farten framover.
  const dt = 0.04;
  const at = (w) => { let j = 0; while (j < tr.length - 1 && w >= tr[j + 1].t) j++; const a = tr[j]; const b = tr[Math.min(tr.length - 1, j + 1)]; const f0 = Math.max(a.t, b.t - 1.2); const v = b === a ? 1 : (E[b.e] || E.smooth)(clamp((w - f0) / Math.max(0.01, b.t - f0))); return [lerp(a.x, b.x, v), lerp(a.z, b.z, v)]; };
  const p1 = at(q + dt);
  const p0 = at(q - dt);
  const speed = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) / (2 * dt);
  const run = clamp((speed - 0.5) / 2.2) * clamp(1 - s.y * 5) * (Math.abs(s.roll) > 0.1 ? 0 : 1);
  const ph = (s.x * 4.6 + s.z * 3) * (i ? -1 : 1);
  L[0] = lerp(L[0], 0.75 * sin(ph), run * 0.8);
  L[2] = lerp(L[2], -0.75 * sin(ph), run * 0.8);
  L[1] = lerp(L[1], 0.35 + 0.7 * Math.max(0, cos(ph)), run * 0.8);
  L[3] = lerp(L[3], 0.35 + 0.7 * Math.max(0, -cos(ph)), run * 0.8);
  if (s.shake) { s.x += 0.014 * sin(t * 61 + i * 2) * s.shake; h[1] += 0.012 * sin(t * 73) * s.shake; }
  // Pust
  s.lean += 0.02 * sin(t * 3.1 + i * 2);
  const fe = clamp(u * 2.2);
  return { ...s, h, left, legs: L, speed, a: A.feel, b: B.feel, fe, strike: B.e === 'in' || B.e === 'snap', q };
}

/** Setter figurens tilstand (s) fra kampen. other = motstanderens tilstand. */
export function applyFight(F, i, t, s, weapon, mixFeel) {
  const c = fightState(F, i, t);
  const o = fightState(F, 1 - i, t);
  const H = 0.85 * F.scale[i];
  // Kast og ruller går rundt midten av kroppen, ikke føttene.
  const face = F.S.solo !== undefined ? F.S.solo : Math.atan2(o.x - c.x, (o.z - c.z) * 0.9);
  const cross = F.S.crossed && c.q > F.S.ev.find((e) => e.type === 'finish')?.t;
  // Etter siste stormløp står de med ryggen til hverandre.
  const yaw = cross ? Math.sign(c.x) * 1.35 : face;
  s.x = c.x + sin(c.roll) * H;
  s.y = c.y + H * (1 - cos(c.roll)) + H * (1 - cos(c.pitch)) * 0.5;
  s.z = c.z;
  s.yaw = yaw * 0.94 + c.yaw;
  s.roll = c.roll;
  s.pitch = c.pitch;
  if (c.lie > 0) { s.pitch -= 1.5 * c.lie; s.y += 0.2 * c.lie; }
  const p = s.p;
  p.fill(0);
  p[0] = 0.4; p[1] = 0.5; p[2] = 1; p[4] = 0.4; p[5] = 0.6; p[6] = 1;
  p[8] = c.lean; p[9] = c.side; p[10] = c.twist;
  p[11] = c.hp - c.lean * 0.55; p[12] = c.hy - c.twist * 0.7; p[13] = 0;
  p[14] = c.legs[4]; p[15] = c.legs[0]; p[16] = c.legs[1]; p[17] = c.legs[2]; p[18] = c.legs[3]; p[19] = c.legs[5];
  s.hold = { id: weapon, g: c.h.slice(0, 3), d: c.h.slice(3), e: F.S.flat ? [0.7, 0.7, 0.1] : [0, 0, 1] };
  if (c.left) s.hold2 = { id: 'wakizashi', g: c.left.slice(0, 3), d: c.left.slice(3) };
  // Våpenet stopper mot motstanderen i stedet for å gå gjennom ham.
  s.foe = F.S.solo === undefined && !(o.lie > 0.2) ? { x: o.x, y: o.y, z: o.z, k: F.scale[1 - i] } : null;
  s.eyes = mixFeel(FEEL[c.a] ? c.a : 'open', FEEL[c.b] ? c.b : 'open', c.fe);
  s.mouth = ['rage', 'pain', 'scared'].includes(c.b) ? (c.strike ? 'D' : 'C') : 'X';
  s.gaze = [0, 0];
  return c;
}

/** Midten mellom dem (glatt), til kameraet. */
function centre(F, t) {
  let x = 0;
  let y = 0;
  let w = 0;
  const p = [[0, 0, 0], [0, 0, 0]];
  for (const d of [-0.16, -0.08, 0, 0.08]) {
    for (const i of [0, 1]) { const c = fightState(F, i, t + d); x += c.x; y += c.y; p[i][0] += c.x / 4; p[i][1] += c.y / 4; p[i][2] += c.z / 4; }
    w += 2;
  }
  return { x: x / w, y: y / w, p, gap: Math.abs(p[0][0] - p[1][0]) };
}

/** Kameraet i kampen. */
export function fightCamera(F, t, portrait) {
  let i = 0;
  while (i < F.shots.length - 1 && t >= F.shots[i + 1].t) i++;
  const S = F.shots[i];
  const u = clamp((t - Math.max(S.t, F.t0)) / Math.max(0.2, S.t1 - Math.max(S.t, F.t0)));
  if (S.type === 'solo') {
    const c = fightState(F, 0, t);
    const K = F.scale[0];
    const v = easeInOutSine(u);
    const m = (a, b) => a.map((q, n) => lerp(q, b[n], v));
    const eye = m(S.from, S.to).map((q) => q * K * (portrait ? 1.35 : 1));
    return { eye: [F.S.tr[0][0].x + eye[0], eye[1], c.z + eye[2]], at: [F.S.tr[0][0].x + S.at[0] * K, S.at[1] * K - 0.12, c.z], fov: 0.74, roll: 0 };
  }
  const C = centre(F, t);
  const P = S.who === undefined ? null : C.p[S.who];
  const O = S.who === undefined ? null : C.p[1 - S.who];
  const K = S.who === undefined ? 1 : F.scale[S.who];
  const big = Math.max(...F.scale);
  let at = [C.x, 0.95 * big + C.y * 0.5, F.z];
  let az = S.az || 0;
  let el = S.el ?? 0.1;
  let d = S.d;
  let fov = 0.74;
  let roll = 0;
  if (S.type === 'wide') { az += (S.orbit || 0) * (u - 0.5); d += C.gap * 0.35; }
  else if (S.type === 'side') { d = d * lerp(1, S.push || 1, easeInOutSine(u)) + Math.max(0, C.gap - 2.2) * 0.7; roll = 0.04 * Math.sign(az || 1) * u; const up = Math.max(C.p[0][1], C.p[1][1]); d += up * 1.5; at[1] += up * 0.35; }
  else if (S.type === 'top') d += C.gap * 0.2;
  else if (S.type === 'lock') { az = lerp(-0.34, 0.3, easeInOutSine(u)); el = 0.03; at = [C.x, 1.22 * big, F.z]; d = (d + 0.75) * lerp(1.14, 0.92, u); fov = 0.66; }
  else if (S.type === 'over') {
    // Over skulderen på den ene, mot den andre
    const s = Math.sign(P[0] - O[0]) || 1;
    at = [lerp(P[0], O[0], 0.72), 1.2 * F.scale[1 - S.who], F.z];
    az = s * 1.02; el = 0.16; d += 0.3 * K; fov = 0.8;
  } else if (S.type === 'low') {
    // Fra bakken og opp: den som angriper ruver
    const s = Math.sign(O[0] - P[0]) || 1;
    at = [lerp(P[0], O[0], 0.5), 1.2 * big + O[1] * 0.75, F.z];
    az = -s * 0.7; el = -0.12; d += 0.5 + C.gap * 0.4 + O[1]; fov = 0.86; roll = -s * 0.07;
  } else if (S.type === 'face') {
    const s = Math.sign(O[0] - P[0]) || 1;
    at = [P[0] + s * 0.26 * K, 1.36 * K + P[1], P[2]];
    az = s * 0.95; el = 0.02; d *= K * lerp(1.12, 0.96, u); fov = 0.62;
  }
  if (portrait) d *= S.type === 'face' ? 1.25 : 1.5;
  const eye = [at[0] + sin(az) * cos(el) * d, Math.max(0.3, at[1] + sin(el) * d), at[2] + cos(az) * cos(el) * d];
  return { eye, at, fov, roll };
}
