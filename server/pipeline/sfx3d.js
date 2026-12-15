// Lydeffektene i 3D-stilen: korte, syntetiske lyder (plopp, dunk, smell, knus …) som spilles akkurat når
// tingene dukker opp, lander eller eksploderer. Lages her, så de er frie for opphavsrett og krever ingen GPU.
import { mulberry32 } from '../../public/shared/rng.js';
import { sfxWhoosh, sfxImpact } from './music.js';

const TAU = Math.PI * 2;

// [lengde i sekunder, styrke]
const SPEC = {
  pop: [0.22, 0.5], thud: [0.5, 0.7], rumble: [1.1, 0.5], build: [0.75, 0.32], boom: [2.2, 0.75], crack: [0.6, 0.55], launch: [2, 0.45],
  rise: [0.8, 0.28], fall: [0.7, 0.3], fire: [1.6, 0.35], freeze: [1, 0.3], splash: [2.4, 0.62], wind: [3.4, 0.42], beam: [2.4, 0.26], growl: [0.9, 0.5], clang: [1.1, 0.5], scrape: [0.3, 0.2],
};

function synth(type, sr) {
  const [len] = SPEC[type];
  const n = Math.floor(len * sr);
  const out = new Float32Array(n);
  const rnd = mulberry32(type.length * 977 + type.charCodeAt(0));
  let ph = 0;
  let lp = 0;
  let lp2 = 0;
  const noise = (k) => (lp += k * (rnd() * 2 - 1 - lp));
  if (type === 'boom') {
    const imp = sfxImpact(sr, 11);
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      lp2 += (0.35 * Math.exp(-t * 3) + 0.015) * (rnd() * 2 - 1 - lp2);
      out[i] = (imp[i] || 0) * 0.8 + lp2 * Math.exp(-t * 2.4) * 1.5;
    }
    return out;
  }
  if (type === 'build' || type === 'freeze') {
    // Mange små klikk / klirr
    const grains = type === 'build' ? 13 : 16;
    for (let g = 0; g < grains; g++) {
      const at = Math.floor(((g + rnd() * 0.5) / grains) * n * 0.85);
      const f = type === 'build' ? 320 + g * 45 + rnd() * 120 : 1900 + rnd() * 2600;
      const d = type === 'build' ? 45 : 14;
      for (let i = at; i < Math.min(n, at + sr * 0.25); i++) {
        const t = (i - at) / sr;
        out[i] += Math.sin(TAU * f * t) * Math.exp(-t * d) * (type === 'build' ? 0.55 : 0.28);
      }
    }
    return out;
  }
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const p = i / n;
    const fade = Math.min(1, (n - i) / (sr * 0.03));
    let v = 0;
    switch (type) {
      case 'pop': ph += (TAU * (260 + 620 * Math.min(1, t / 0.06))) / sr; v = Math.sin(ph) * Math.exp(-t * 22); break;
      case 'thud': ph += (TAU * (48 + 90 * Math.exp(-t / 0.035))) / sr; v = Math.sin(ph) * Math.exp(-t * 9) + noise(0.25) * Math.exp(-t * 30) * 1.2; break;
      case 'rumble': v = noise(0.035) * 3.2 * Math.sin(Math.PI * Math.min(1, p * 1.05)) * (0.75 + 0.25 * Math.sin(t * 70)); break;
      case 'crack': v = (rnd() < 0.02 + 0.16 * Math.exp(-t * 9) ? rnd() * 2 - 1 : 0) * Math.exp(-t * 5) + noise(0.4) * Math.exp(-t * 26); break;
      case 'launch': v = noise(0.12 + 0.25 * p) * 1.6 * Math.min(1, t * 5) * (1 - p * p); break;
      case 'rise': ph += (TAU * (170 + 520 * p * p)) / sr; v = (Math.sin(ph) + 0.3 * Math.sin(ph * 2)) * 0.6 * Math.sin(Math.PI * p); break;
      case 'fall': ph += (TAU * (760 - 560 * Math.sqrt(p))) / sr; v = Math.sin(ph + 0.6 * Math.sin(t * 60)) * 0.7 * Math.sin(Math.PI * Math.min(1, p * 1.1)); break;
      case 'clang': { let q = 0; for (const [f, a, d] of [[611, 0.5, 7], [1433, 0.6, 9], [2287, 0.5, 13], [3391, 0.4, 18], [4703, 0.25, 26]]) q += Math.sin(TAU * f * t) * a * Math.exp(-t * d); v = q * 0.6 + (rnd() * 2 - 1) * Math.exp(-t * 70) * 1.1; break; }
      case 'scrape': v = (rnd() * 2 - 1) * 0.5 * Math.sin(Math.PI * p) * (0.5 + 0.5 * Math.sin(t * 410)) + Math.sin(TAU * 2900 * t) * 0.15 * Math.sin(Math.PI * p); break;
      case 'splash': v = noise(0.08 + 0.3 * Math.exp(-t * 1.6)) * 2 * Math.min(1, t * 6) * Math.exp(-t * 1.3) * (1 + 0.25 * Math.sin(t * 31)); break;
      case 'wind': v = noise(0.05 + 0.05 * Math.sin(t * 3.1) ** 2) * 2.6 * Math.sin(Math.PI * p) * (0.8 + 0.2 * Math.sin(t * 17)); break;
      case 'beam': ph += (TAU * (420 + 130 * Math.sin(t * 9))) / sr; v = (Math.sin(ph) + 0.4 * Math.sin(ph * 1.5)) * 0.6 * Math.sin(Math.PI * p); break;
      case 'growl': ph += (TAU * (70 + 26 * Math.sin(p * Math.PI))) / sr; v = (((ph / Math.PI) % 2) - 1) * 0.5 * Math.sin(Math.PI * p) * (0.7 + 0.3 * Math.sin(t * 150)) + noise(0.2) * 0.8 * Math.sin(Math.PI * p); break;
      case 'fire': v = noise(0.1) * 1.1 * Math.sin(Math.PI * p) + (rnd() < 0.0012 ? rnd() * 1.4 - 0.7 : 0); break;
      default:
    }
    out[i] = v * fade;
  }
  return out;
}

/** Legger lydene { t, type } inn i lydmiksen, blokk for blokk. */
export class Sfx3d {
  constructor(events, sr) {
    this.sr = sr;
    this.cache = new Map();
    this.list = events
      .map((e) => ({ ...this._get(e.type), at: Math.max(0, Math.round((e.t - (e.type === 'whoosh' ? 0.15 : 0)) * sr)) }))
      .filter((e) => e.L)
      .sort((a, b) => a.at - b.at);
  }

  _get(type) {
    if (!this.cache.has(type)) {
      if (type === 'whoosh') {
        const w = sfxWhoosh(this.sr, 0.7, 21);
        this.cache.set(type, { L: w.L, R: w.R, g: 0.3 });
      } else if (SPEC[type]) {
        const s = synth(type, this.sr);
        this.cache.set(type, { L: s, R: s, g: SPEC[type][1] * 0.55 });
      } else this.cache.set(type, {});
    }
    return this.cache.get(type);
  }

  add(L, R, b0, n) {
    for (const e of this.list) {
      if (e.at >= b0 + n) break;
      const to = Math.min(b0 + n, e.at + e.L.length);
      for (let i = Math.max(b0, e.at); i < to; i++) {
        L[i - b0] += e.L[i - e.at] * e.g;
        R[i - b0] += e.R[i - e.at] * e.g;
      }
    }
  }
}
