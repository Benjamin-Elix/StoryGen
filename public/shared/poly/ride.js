// Hvordan verden griper inn i figuren: bølgen skyller ham med seg, tornadoen suger ham opp, UFO-en stråler ham
// om bord, hullet trekker, og dyr går til angrep. `ride` gir forskyvningen av figuren, `actThing` av tingen.
// Begge er rene funksjoner av tiden, så kameraet kan følge etter og forhåndsvisningen kan spole fritt.
import { clamp, lerp, easeInOutCubic, easeOutCubic } from '../rng.js';

const sin = Math.sin;
const cos = Math.cos;
const TAU = Math.PI * 2;
export const ACTS = new Set(['sweep', 'lift', 'abduct', 'pull', 'lunge']);
export const FLOOD = 0.85; // hvor høyt vannet står etter bølgen

const waveAt = (d) => 1.2 * d + 2.6 * d * d;
const FALL = 0.5;
const REST = { dx: 0, dy: 0, dz: 0, roll: 0, pitch: 0, yaw: 0, flail: 0, wide: false, on: false };

/** Sekunder fra bølgen starter til den treffer figuren. */
export const hitDelay = (a, A) => {
  const D = Math.max(0.15, Math.abs(a.x - A.x) - 1.1);
  return (-1.2 + Math.sqrt(1.44 + 10.4 * D)) / 5.2;
};

/** Hvor høyt vannet står ved tid t. */
export function floodAt(plan, t) {
  const a = plan.acts.find((x) => x.type === 'sweep');
  return a ? FLOOD * easeOutCubic(clamp((t - a.t - 0.35) / 1.1)) : 0;
}

/** Forskyvningen av figur A ved tid t. */
export function ride(plan, A, t) {
  let out = REST;
  for (const a of plan.acts) {
    const d = t - a.t;
    if (d < 0) continue;
    const dir = Math.sign(a.x - A.x) || 1;
    const k = A.k * 0.5;
    if (a.type === 'sweep') {
      const dir = Math.sign(a.x - a.cx) || 1; // alle skylles samme vei
      const e = d - hitDelay(a, A);
      if (e < 0) continue;
      const fly = clamp(e / 1.15);
      const calm = clamp((e - 0.9) / 0.8);
      out = {
        dx: -dir * (2.5 * (1 - Math.exp(-1.7 * e)) + 0.3 * k) + (A.x - a.cx) * 0.4 * calm + 0.18 * sin(e * 0.9 + k) * calm,
        dy: 0.95 * sin(fly * Math.PI) + (FLOOD - 0.47 + 0.06 * sin(t * 2.3 + k * 4)) * clamp(e / 0.7),
        dz: 0.1 * sin(e * 0.7) * calm,
        roll: dir * TAU * easeInOutCubic(clamp(e / 1.05)) + 0.1 * sin(t * 1.9 + k) * calm,
        pitch: -0.12 * calm + 0.05 * sin(t * 1.5) * calm,
        yaw: 0.3 * sin(t * 0.8 + k) * calm,
        flail: 1 - 0.8 * calm, wide: e < 1.3, on: true, float: calm,
      };
    } else if (a.type === 'lift') {
      const up = easeInOutCubic(clamp(d / 1.1));
      const e = d - a.d;
      if (e > FALL + 0.5) continue;
      const f = clamp(e / FALL);
      const an = d * 5.4 + A.k * Math.PI;
      const on = up * (1 - f);
      out = { dx: (a.cx - A.x) * on + sin(an) * 1.15 * on, dy: 2 * up * (1 - f * f) + 0.15 * sin(d * 7) * on, dz: cos(an) * 0.95 * on + 0.1, roll: 0.5 * sin(d * 4.2) * on, pitch: 0, yaw: 0.8 * sin(an + 0.8) * on, flail: on, wide: on > 0.1 || e < 0.5, on: e < FALL };
    } else if (a.type === 'abduct') {
      const up = easeInOutCubic(clamp((d - 0.5) / 1.5));
      const e = d - a.d;
      if (e > FALL + 0.5) continue;
      const f = clamp(e / FALL);
      const on = up * (1 - f);
      out = { dx: 0, dy: (1.05 + 0.09 * sin(t * 2.6)) * up * (1 - f * f), dz: 0, roll: 0.16 * sin(t * 1.7) * on, pitch: -0.12 * on, yaw: 0.5 * sin(t * 1.1) * on, flail: 0.55 * on, wide: up > 0.05 && e < 0.4, on: e < FALL };
    } else if (a.type === 'pull') {
      const e = clamp((d - a.d) / 0.5);
      if (e >= 1) continue;
      const v = easeInOutCubic(clamp(d / 1.2)) * (1 - e);
      out = { dx: dir * (0.75 + 0.1 * sin(t * 3.1)) * v, dy: (0.28 + 0.07 * sin(t * 4.3)) * v, dz: 0, roll: -dir * (0.55 + 0.08 * sin(t * 5)) * v, pitch: 0, yaw: -dir * 0.3 * v, flail: 0.8 * v, wide: true, on: true };
    } else if (a.type === 'lunge') {
      const e = d - 0.22;
      if (e < 0 || e > 1.7) continue;
      const j = clamp(e / 0.5);
      const back = easeOutCubic(j) * (1 - easeInOutCubic(clamp((e - 1.1) / 0.6)));
      out = { dx: -dir * 0.6 * back, dy: 0.75 * sin(j * Math.PI), dz: 0, roll: dir * 0.2 * sin(j * Math.PI), pitch: 0, yaw: dir * 0.3 * back, flail: 1 - j, wide: e < 1, on: j < 1 };
    }
  }
  return out;
}

/** Bevegelsen til tingen som gjør noe med figuren. Endrer tilstanden `s`. */
export function actThing(s, a, t) {
  const d = t - a.t;
  if (d < 0) return;
  const dir = Math.sign(a.x - a.cx) || 1;
  if (a.type === 'sweep') {
    const w = waveAt(d);
    s.x -= dir * w;
    s.k *= 1 + 0.25 * clamp(d / 0.6);
    s.z = lerp(s.z, a.cz + 0.05, clamp(d / 0.5));
    if (dir < 0) s.flip = true;
  } else if (a.type === 'lift') {
    const v = easeInOutCubic(clamp(d / 0.8));
    const e = Math.max(0, d - a.d);
    s.x = lerp(s.x, a.cx, v) + dir * e * e * 3;
    s.z = lerp(s.z, a.cz - 0.1, v);
    s.k *= 1 + 0.2 * v;
  } else if (a.type === 'abduct') {
    const v = easeInOutCubic(clamp(d / 0.7));
    const e = Math.max(0, d - a.d - 0.3);
    const up = 1.75 * v + e * e * 5;
    s.x = lerp(s.x, a.cx, v) + dir * e * 2;
    s.z = lerp(s.z, a.cz, v);
    s.y += up;
    s.ry *= 1 - v;
    s.o.beam = e > 0 ? -1 : (s.y / s.k) * v;
  } else if (a.type === 'pull') {
    const v = clamp(d / 0.8) * (1 - clamp((d - a.d) / 0.5));
    s.k *= 1 + 0.18 * v + 0.04 * sin(t * 9) * v;
  } else if (a.type === 'lunge') {
    const D = Math.max(0, Math.abs(a.x - a.cx) - 1);
    const v = d < 0.2 ? -0.18 * sin((d / 0.2) * Math.PI * 0.5) : d < 0.42 ? lerp(-0.18, 1, easeOutCubic((d - 0.2) / 0.22)) : 1 - easeInOutCubic(clamp((d - 0.95) / 0.6));
    s.x -= dir * D * v;
    s.z = lerp(s.z, a.cz + 0.1, Math.max(0, v));
    s.y += 0.35 * Math.max(0, sin(clamp((d - 0.2) / 0.4) * Math.PI));
    s.rz += dir * 0.16 * v + (d > 0.4 && d < 1 ? 0.08 * sin(d * 50) : 0);
    s.k *= 1 + 0.12 * Math.max(0, v);
  }
}
