// Komponisten: skriver ny, original filmmusikk til hver video ut fra musikkregien i cues.js, og spiller den med
// ekte innspilte instrumenter (assets/orchestra, CC0 – ingen opphavsrett-krav på YouTube).
//
// Hver video får sitt eget hovedtema. Det går igjen i ulike drakter: langsomt og alene i triste scener, i hornene når
// noe stort skjer, og i biter under kampene. Ingen takter spilles to ganger likt.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.js';
import { decodeInto } from './ffmpeg.js';
import { reverb } from './music.js';
import { mulberry32 } from '../../public/shared/rng.js';

const OUT = 1; // samlet styrke før den myke begrenseren
const DIR = path.join(ROOT, 'assets', 'orchestra');
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));

let pack = null;
export const orchestraInstalled = () => fs.existsSync(path.join(DIR, 'orchestra.ogg')) && fs.existsSync(path.join(DIR, 'orchestra.json'));
async function loadPack(check) {
  if (!pack) {
    pack = (async () => {
      const index = JSON.parse(fs.readFileSync(path.join(DIR, 'orchestra.json'), 'utf8'));
      const pcm = new Int16Array((index.length + 4) * 2);
      await decodeInto(path.join(DIR, 'orchestra.ogg'), pcm, index.sampleRate, 2);
      return { ...index, pcm };
    })();
    pack.catch(() => { pack = null; });
  }
  check?.();
  return pack;
}

// ------------------------------------------------------------------ toner

// Skalaer i halvtoner fra grunntonen: moll (vanlig), dur (lys) og mørk.
const PALETTES = {
  modern: { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 11], dark: [0, 1, 3, 5, 7, 8, 10], tune: [0, 2, 3, 5, 7, 10], tuneMaj: [0, 2, 4, 7, 9], lead: ['piano', 'violin', 'oboe'], soft: ['violin', 'oboe'], pluck: ['piano', 'harp'], drum: ['tom', 'bassDrum'], tick: 'frameSmall' },
  japan: { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 5, 7, 9], dark: [0, 1, 5, 7, 8], tune: [0, 2, 3, 7, 8], tuneMaj: [0, 2, 5, 7, 9], open: true, lead: ['recorder', 'zitherVib', 'violin'], soft: ['recorder', 'zitherVib'], pluck: ['zither', 'zitherVib'], drum: ['taiko', 'taikoStick'], tick: 'wood', gliss: true },
  north: { minor: [0, 2, 3, 5, 7, 9, 10], major: [0, 2, 4, 5, 7, 9, 10], dark: [0, 1, 3, 5, 7, 8, 10], tune: [0, 2, 3, 5, 7, 10], tuneMaj: [0, 2, 4, 7, 9], lead: ['violin', 'flute', 'horn'], soft: ['flute', 'violin'], pluck: ['harp'], drum: ['tom', 'taiko'], tick: 'frame' },
  antique: { minor: [0, 2, 3, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 10], dark: [0, 1, 3, 5, 7, 8, 10], tune: [0, 2, 3, 5, 7, 10], tuneMaj: [0, 2, 4, 7, 9], lead: ['oboe', 'horn', 'violin'], soft: ['oboe', 'violin'], pluck: ['harp'], drum: ['taiko', 'bassDrum'], tick: 'frame' },
  desert: { minor: [0, 1, 4, 5, 7, 8, 10], major: [0, 2, 4, 5, 7, 9, 10], dark: [0, 1, 4, 5, 7, 8, 10], tune: [0, 1, 4, 5, 7, 8], tuneMaj: [0, 2, 4, 7, 9], open: true, oct: true, lead: ['oboe', 'zitherVib', 'violin'], soft: ['oboe', 'recorder'], pluck: ['zither', 'harp'], drum: ['frame', 'taiko'], tick: 'frameSmall' },
  space: { minor: [0, 2, 3, 5, 7, 9, 10], major: [0, 2, 4, 6, 7, 9, 11], dark: [0, 1, 3, 5, 7, 8, 10], tune: [0, 2, 3, 7, 10], tuneMaj: [0, 2, 4, 7, 9], lead: ['violin', 'vibes', 'horn'], soft: ['vibes', 'violin'], pluck: ['harp', 'pianoSoft'], drum: ['tom', 'bassDrum'], tick: 'frameSmall' },
};

// Akkordrekker (trinn i skalaen, 0 = grunntonen). Velges per åttetaktsperiode.
const PROG = {
  minor: [[0, 5, 2, 6], [0, 3, 5, 4], [0, 6, 5, 6], [0, 2, 5, 3], [0, 5, 3, 4]],
  major: [[0, 4, 5, 3], [0, 3, 5, 4], [0, 5, 3, 4], [0, 2, 3, 4]],
  still: [[0, 0, 5, 5], [0, 0, 3, 0], [0, 5, 0, 3], [0, 6, 0, 5]],
  dark: [[0, 0, 1, 0], [0, 5, 1, 0], [0, 1, 0, 6]],
  drive: [[0, 0, 5, 6], [0, 0, 3, 4], [0, 5, 6, 0], [0, 0, 2, 6]],
};

// Grunnoppskriften for hver type: tempo, styrke, skala, akkorder.
const STYLE = {
  calm: { bpm: 68, lv: 0.391, mode: 'minor', prog: 'minor' },
  mystery: { bpm: 60, lv: 0.48, mode: 'minor', prog: 'still' },
  wonder: { bpm: 70, lv: 0.539, mode: 'major', prog: 'major' },
  playful: { bpm: 104, lv: 0.936, mode: 'major', prog: 'major' },
  tension: { bpm: 88, lv: 0.905, mode: 'minor', prog: 'still' },
  standoff: { bpm: 50, lv: 0.445, mode: 'dark', prog: 'still' },
  action: { bpm: 138, lv: 1.184, mode: 'minor', prog: 'drive' },
  heroic: { bpm: 92, lv: 0.744, mode: 'minor', prog: 'minor' },
  triumph: { bpm: 96, lv: 0.78, mode: 'major', prog: 'major' },
  aftermath: { bpm: 46, lv: 0.521, mode: 'minor', prog: 'still' },
  sad: { bpm: 52, lv: 0.323, mode: 'minor', prog: 'minor' },
  tender: { bpm: 60, lv: 0.409, mode: 'major', prog: 'major' },
  dark: { bpm: 54, lv: 0.804, mode: 'dark', prog: 'dark' },
};

/** Hovedtemaet: to takter spørsmål, to takter svar. [{ b: slag, d: lengde, s: trinn i melodiskalaen }] */
function makeTheme(rnd) {
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const R = [[1.5, 0.5, 2], [2, 1, 1], [1, 1, 2], [3, 1], [1.5, 0.5, 1, 1], [2, 2]];
  const r1 = pick(R);
  const r2 = pick(R.filter((r) => r !== r1));
  const bars = [r1, r2, r1, [2, 2]];
  let s = pick([0, 2, 3]);
  const out = [];
  bars.forEach((r, i) => {
    let b = 0;
    r.forEach((d, k) => {
      if (k || i) {
        const leap = k === 0 && i === 2 ? pick([2, 3]) : rnd() < 0.22 ? 2 : 1;
        const dir = s >= 6 ? -1 : s <= -1 ? 1 : i === 3 ? -1 : rnd() < 0.55 ? 1 : -1;
        s += dir * leap;
      }
      if (i === 3 && k === r.length - 1) s = Math.round(s / 5) * 5; // ender på grunntonen
      if (i === 1 && k === r.length - 1) s = pick([2, 3]); // spørsmålet henger åpent
      out.push({ b: i * 4 + b, d, s });
      b += d;
    });
  });
  return out;
}

// ------------------------------------------------------------------ komposisjon

/**
 * Skriver partituret: { notes: [{ i, m, t, d, v, v1, p, s, a, r }], dur }.
 * m = midi-tone (mangler for slagverk), v = styrke, v1 = styrken den vokser eller synker til, p = plass i stereo, s = klang.
 */
export function compose({ cues, hits = [], palette = 'modern', seed = 1, duration }) {
  const P = PALETTES[palette] || PALETTES.modern;
  const rnd = mulberry32(seed);
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const theme = makeTheme(rnd);
  const home = 48 + pick([0, 2, 3, 5, 7, 9]) - 5; // grunntonen i bassregisteret (G2–E3)
  const notes = [];
  const N = (i, m, t, d, v, o = {}) => { if (t < duration && d > 0.02 && v > 0.004) notes.push({ i, m, t: Math.max(0, t), d, v, p: 0, s: 0.35, ...o }); };
  const H = (i, t, v, o = {}) => N(i, undefined, t, 9, v, { k: Math.floor(rnd() * 8), s: 0.4, ...o });
  const hum = (x = 0.012) => (rnd() - 0.5) * 2 * x;

  cues.forEach((c, ci) => {
    const st = STYLE[c.type];
    if (!st) return; // «none»: stille
    const prev = cues[ci - 1];
    const next = cues[ci + 1];
    const len = c.t1 - c.t0;
    // Ny toneart når stemningen snur, samme når delen fortsetter.
    const lift = c.type === 'triumph' || c.type === 'heroic' ? pick([0, 2]) : c.type === 'sad' || c.type === 'aftermath' ? pick([0, -3]) : c.part ? pick([2, 3, -2]) : 0;
    const key = home + lift;
    const scale = P[st.mode];
    const tune = st.mode === 'major' ? P.tuneMaj : st.mode === 'dark' ? P.dark : P.tune;
    const bars = Math.max(1, Math.round(len / (240 / st.bpm)));
    const bar = len / bars;
    const beat = bar / 4;
    const lv = st.lv;
    const degree = (d, sc = scale) => key + sc[((d % sc.length) + sc.length) % sc.length] + 12 * Math.floor(d / sc.length);
    const progs = [];
    for (let b = 0; b < bars; b += 4) progs.push(pick(PROG[st.prog]));
    const seven = scale.length >= 7 ? scale : P.minor.length >= 7 && st.mode !== 'major' ? P.minor : [0, 2, 4, 5, 7, 9, 11];
    /** Akkorden i takt b: { root, tones } i midi. Åpne klanger (uten ters) for japansk og arabisk farge. */
    const chord = (b) => {
      const last = b === bars - 1 && !['tension', 'standoff', 'action'].includes(c.type);
      const d = last ? 0 : progs[Math.floor(b / 4)][b % 4];
      const at = (k) => key + seven[((d + k) % 7 + 7) % 7] + 12 * Math.floor((d + k) / 7);
      const root = at(0);
      const fifth = root + 7;
      return { d, root, tones: P.open ? [root, fifth, P.oct ? root + 12 : at(1) + 12 > fifth ? at(1) + 12 : fifth + 5] : [root, at(2), at(4)] };
    };
    // Akkordtonene lagt så nær forrige grep som mulig, rundt ønsket register.
    let grip = null;
    const voicing = (tones, centre, n = 3) => {
      const out = tones.slice(0, n).map((m, k) => { let x = m; const want = grip?.[k] ?? centre + (k - 1) * 5; while (x < want - 6) x += 12; while (x > want + 6) x -= 12; return x; });
      grip = out;
      return out;
    };
    const near = (m, centre) => { while (m < centre - 6) m += 12; while (m > centre + 6) m -= 12; return m; };
    const swell = (b) => 0.75 + 0.25 * Math.sin((Math.PI * (b + 0.5)) / Math.max(2, bars)) ;
    const fadeIn = prev ? Math.min(1.2, bar * 0.4) : 2.2;
    /** Strykerteppe. */
    const pad = (from, to, inst, centre, v, n = 3, o = {}) => {
      for (let b = from; b < to; b++) {
        const C = chord(b);
        voicing(C.tones, centre, n).forEach((m, k) => N(inst[k % inst.length], m, c.t0 + b * bar + hum(0.02), bar + 0.25, v * swell(b), { p: -0.5 + (1 * k) / Math.max(1, n - 1), a: b === from ? fadeIn : 0.35, r: 0.9, s: 0.5, ...o }));
      }
    };
    const bassLine = (from, to, inst, v, o = {}) => { for (let b = from; b < to; b++) N(inst, near(chord(b).root, 36), c.t0 + b * bar, bar + 0.2, v, { a: 0.3, r: 0.8, s: 0.25, ...o }); };
    /** Temaet på et soloinstrument. rate 1 = fire takter. ext = strekk (2 = dobbelt så langsomt). */
    const melody = (from, inst, centre, v, { ext = 1, part = [0, 4], o = {}, vary = 0.2 } = {}) => {
      const leadIn = inst === 'recorder' || inst === 'flute' || inst === 'oboe' || inst === 'violin' ? 0.12 : 0.01;
      for (const q of theme) {
        if (q.b < part[0] * 4 || q.b >= part[1] * 4) continue;
        const b = from * 4 + (q.b - part[0] * 4) * ext;
        if (b >= bars * 4 - 0.5) break;
        let s = q.s;
        if (rnd() < vary && q.b % 4 !== 0) s += rnd() < 0.5 ? 1 : -1;
        const C = chord(Math.min(bars - 1, Math.floor(b / 4)));
        let m = near(degree(s, tune), centre);
        // Lange toner på tunge slag skal klinge sammen med akkorden.
        if (q.d * ext >= 1.5 && b % 2 === 0) { const ok = C.tones.map((x) => near(x, m)).filter((x) => tune.includes((((x - key) % 12) + 12) % 12)); if (ok.length && !ok.some((x) => x === m)) m = ok.sort((x, y) => Math.abs(x - m) - Math.abs(y - m))[0]; }
        const d = Math.min(q.d * ext, bars * 4 - b) * beat;
        const t = c.t0 + b * beat + hum(0.025);
        N(inst, m, t, d * 1.04, v * (0.85 + 0.3 * rnd()), { a: leadIn, r: 0.45, s: 0.55, v1: d > 1.2 ? v * 0.75 : undefined, ...o });
        // Forslag nedenfra: tonen «finner» plassen sin, slik fløyte og siter gjerne spilles.
        if (P.open && d > 0.9 && rnd() < 0.4) N(inst, near(degree(s - 1, tune), m), t - 0.14, 0.15, v * 0.5, { a: 0.02, r: 0.08, s: 0.5, ...o });
      }
    };
    /** Brutte akkorder med luft, ulikt mønster i hver takt. */
    const arp = (from, to, inst, centre, v, dens = 0.6, step = 0.5) => {
      for (let b = from; b < to; b++) {
        const C = chord(b);
        const pool = [0, 1, 2, 1, 2, 0].map((k) => near(C.tones[k], centre + (k === 2 ? 5 : k === 1 ? 2 : -4)));
        let k0 = Math.floor(rnd() * 3);
        for (let q = 0; q < 4; q += step) if (q === 0 || rnd() < dens) N(inst, pool[k0++ % pool.length] + (rnd() < 0.12 ? 12 : 0), c.t0 + b * bar + q * beat + hum(0.015), 2.2, v * (q % 2 === 0 ? 1 : 0.72) * (0.85 + 0.3 * rnd()), { p: (rnd() - 0.5) * 0.7, r: 0.8, s: 0.45 });
      }
    };
    const lead = P.lead[(ci + (c.part || 0)) % P.lead.length];
    const soft = P.soft[(ci + (c.part || 0)) % P.soft.length];
    const pl = P.pluck[(c.part || 0) % P.pluck.length];
    const leadAt = (i) => (['violin', 'flute', 'recorder'].includes(i) ? 74 : i === 'horn' ? 55 : i === 'oboe' ? 72 : 67);

    switch (c.type) {
      case 'calm': {
        pad(0, bars, ['violas', 'violins', 'violins'], 62, 0.36 * lv);
        bassLine(0, bars, 'cellos', 0.34 * lv);
        arp(prev ? 0 : 1, bars, pl, 62, 0.42 * lv, 0.45, bars > 6 ? 0.5 : 1);
        for (let b = Math.min(2, bars - 1); b < bars - 1; b += 6) melody(b, b % 12 < 6 ? lead : soft, leadAt(lead), 0.5 * lv);
        break;
      }
      case 'mystery': {
        N('bass', near(key, 33), c.t0, len + 0.8, 0.36 * lv, { a: fadeIn + 0.8, r: 1.5 });
        N('cellos', near(key + 7, 43), c.t0 + 0.5, len, 0.26 * lv, { a: 2, r: 1.5 });
        for (let b = 0; b < bars; b += 2) { N(b % 4 ? 'glass' : 'vibes', near(chord(b).tones[b % 4 ? 1 : 0], 76), c.t0 + b * bar + 0.3, bar * 2, 0.3 * lv, { a: 1.2, r: 1.5, s: 0.7, p: b % 4 ? 0.5 : -0.5 }); }
        for (let b = 0; b < bars; b++) { const C = chord(b); const q = pick([[0, 1.5], [0, 2.5, 3], [1, 2], [0.5, 2]]); for (const x of q) N(pl, near(pick([...C.tones, degree(pick([0, 2, 4]), tune)]), 66), c.t0 + (b * 4 + x) * beat + hum(0.03), 2.8, (0.3 + 0.2 * rnd()) * lv, { p: (rnd() - 0.5) * 0.9, s: 0.65 }); }
        if (bars >= 4) melody(Math.floor(bars / 4), soft, leadAt(soft), 0.44 * lv, { part: [0, 2], o: { s: 0.75 } });
        if (rnd() < 0.7) H('bells', c.t0 + pick([0.2, beat * 2]), 0.16 * lv, { s: 0.8 });
        break;
      }
      case 'wonder': {
        pad(0, bars, ['cellos', 'violas', 'violins', 'violins'], 64, 0.46 * lv, 3, { s: 0.6 });
        pad(Math.floor(bars / 2), bars, ['violins'], 76, 0.3 * lv, 2, { s: 0.65 });
        bassLine(0, bars, 'bass', 0.42 * lv);
        arp(0, bars, 'harp', 69, 0.4 * lv, 0.85, 0.5);
        if (bars > 2) melody(Math.min(2, bars - 2), 'horn', 57, 0.46 * lv);
        if (bars > 7) melody(6, 'violin', 76, 0.4 * lv);
        H('cymbalSoft', c.t0 + 0.05, 0.14 * lv);
        break;
      }
      case 'playful': {
        for (let b = 0; b < bars; b++) {
          const C = chord(b);
          for (let q = 0; q < 4; q++) N('bassPizz', near(q % 2 ? C.root + 7 : C.root, 36), c.t0 + (b * 4 + q) * beat + hum(), 0.7, (q ? 0.42 : 0.55) * lv, { s: 0.2 });
          for (const q of pick([[0.5, 1.5, 2.5, 3.5], [0.5, 1.5, 2.5], [1.5, 2, 3.5]])) C.tones.slice(0, 2).forEach((m, k) => N('cellosPizz', near(m, 57), c.t0 + (b * 4 + q) * beat + hum(), 0.5, 0.36 * lv, { p: k ? 0.4 : -0.4, s: 0.25 }));
          if (b % 2) H('wood', c.t0 + (b * 4 + pick([3, 3.5])) * beat, 0.2 * lv, { p: 0.3 });
        }
        for (let b = 1; b < bars; b += 5) melody(b, palette === 'japan' ? 'zither' : pick(['flute', 'oboe']), 74, 0.5 * lv, { vary: 0.3, o: { r: 0.15 } });
        break;
      }
      case 'tension': {
        // Den dype tonen flytter seg hver andre takt, og vokser mot slutten.
        for (let b = 0; b < bars; b += 2) {
          const g = 0.4 + 0.2 * (b / bars);
          const m = chord(b).root;
          const d = Math.min(2, bars - b) * bar;
          N('bass', near(m, 33), c.t0 + b * bar, d + 0.3, g * lv, { a: b ? 0.5 : fadeIn, r: 0.8 });
          N('cellosTrem', near(b % 4 ? m + 7 : m, 42), c.t0 + b * bar, d + 0.2, (0.2 + 0.3 * (b / bars)) * lv, { a: b ? 0.6 : 1.5, r: 0.6 });
        }
        N('violinsTrem', near(degree(1), 79), c.t0 + len * 0.35, len * 0.65, 0.08 * lv, { a: 2, r: 0.4, v1: 0.3 * lv, s: 0.5 });
        N('violinsTrem', near(degree(0), 74), c.t0 + len * 0.55, len * 0.45, 0.08 * lv, { a: 1.5, r: 0.4, v1: 0.28 * lv, p: 0.4, s: 0.5 });
        for (let b = 0; b < bars; b++) {
          const g = 0.45 + 0.55 * (b / Math.max(1, bars - 1));
          const C = chord(b);
          for (let q = 0; q < 4; q += 0.5) {
            const on = q % 1 === 0 || rnd() < 0.35 + 0.5 * g;
            if (b && on) N('cellosSpic', near(q === 3.5 || (q === 1.5 && rnd() < 0.4) ? C.root + (P.dark[1] || 1) : C.root, 43), c.t0 + (b * 4 + q) * beat + hum(0.008), 0.4, (q % 2 === 0 ? 0.55 : 0.36) * g * lv, { s: 0.3, p: -0.2 });
          }
          H('taikoSoft', c.t0 + b * bar, 0.45 * g * lv);
          H('taikoSoft', c.t0 + (b * 4 + 0.75) * beat, 0.28 * g * lv);
          if (g > 0.7) for (const q of [2, 3, 3.5]) if (rnd() < 0.7) H(P.tick, c.t0 + (b * 4 + q) * beat, 0.2 * g * lv, { p: 0.35 });
        }
        if (bars > 3) melody(Math.floor(bars / 2), palette === 'japan' ? 'zitherVib' : soft, 67, 0.36 * lv, { part: [0, 1], ext: 1 });
        break;
      }
      case 'standoff': {
        // Nesten stille: en dyp tone, et hjerte som slår saktere, og enkle klikk.
        N('bass', near(key, 31), c.t0, len + 0.2, 0.34 * lv, { a: 0.8, r: 0.5, v1: 0.5 * lv });
        N('violinsTrem', near(degree(1) + 24, 86), c.t0 + 0.6, len - 0.4, 0.05 * lv, { a: 1.5, r: 0.2, v1: 0.2 * lv, s: 0.6 });
        for (let t = 0.3, gap = 1.05; t < len - 0.25; t += gap, gap = Math.min(1.7, gap * 1.12)) { H('bassDrum', c.t0 + t, 0.34 * lv, { k: 1, s: 0.25 }); H('bassDrum', c.t0 + t + 0.28, 0.2 * lv, { k: 1, s: 0.25 }); }
        for (const u of [0.22, 0.58, 0.83]) if (len > 2) H(P.tick, c.t0 + len * u, 0.22 * lv, { s: 0.9, p: rnd() - 0.5 });
        if (P.gliss) N('zitherVib', near(degree(1, P.dark), 62), c.t0 + len * 0.42, 3, 0.4 * lv, { s: 0.7 });
        else N('glass', near(degree(1), 80), c.t0 + len * 0.3, len * 0.6, 0.2 * lv, { a: 1, r: 0.6, s: 0.8 });
        break;
      }
      case 'action': {
        const sub = beat / 2;
        for (let b = 0; b < bars; b++) {
          const C = chord(b);
          const g = 0.72 + 0.28 * (b / Math.max(1, bars - 1));
          const t = c.t0 + b * bar;
          const fill = b % 4 === 3 || b === bars - 1;
          // Trommene: grunnslag, synkoper som skifter, og et løp i hver fjerde takt
          const pat = fill ? [0, 1, 2, 2.5, 3, 3.25, 3.5, 3.75] : pick([[0, 1.5, 2, 3], [0, 0.75, 1.5, 2.5, 3], [0, 1.5, 2.5, 3.5], [0, 1, 1.5, 2.5, 3.5]]);
          pat.forEach((q, k) => H(q === 0 ? P.drum[0] : fill && q >= 3 ? 'taikoStick' : pick(P.drum), t + q * beat + hum(0.006), (q === 0 ? 0.85 : 0.5 + 0.25 * rnd()) * g * lv, { p: q === 0 ? 0 : k % 2 ? 0.3 : -0.3, s: 0.3 }));
          if (b % 2 === 0) H('bassDrum', t, 0.6 * g * lv, { k: 0 });
          for (let q = 0; q < 4; q += 0.5) if (q % 1 || rnd() < 0.5) H('taikoRim', t + q * beat, 0.16 * g * lv, { p: 0.45, s: 0.2 });
          // Strykere i åttedeler: trinnvis figur rundt grunntonen
          const fig = pick([[0, 0, 1, 0, 2, 0, 1, 0], [0, 0, 0, 1, 0, 0, 2, 1], [0, 2, 0, 1, 0, 2, 1, 2]]);
          fig.forEach((f, k) => { const m = f === 0 ? C.root : C.tones[f]; N('cellosSpic', near(m, 45), t + k * sub + hum(0.005), 0.35, (k % 4 === 0 ? 0.75 : 0.5) * g * lv, { p: -0.3, s: 0.25 }); if (b >= bars * 0.3) N('violinsSpic', near(m, 69), t + k * sub + hum(0.005), 0.3, (k % 4 === 0 ? 0.55 : 0.36) * g * lv, { p: 0.35, s: 0.3 }); });
          N('trombone', near(C.root, 41), t, beat * (fill ? 1 : 2.6), 0.5 * g * lv, { a: 0.03, r: 0.3, s: 0.35, v1: 0.3 * lv });
          if (b % 2 === 1) N('horn', near(C.tones[1], 53), t + beat * 2, beat * 1.8, 0.5 * g * lv, { a: 0.04, r: 0.3, p: 0.25, s: 0.4 });
          N('bass', near(C.root, 33), t, bar, 0.5 * g * lv, { a: 0.02, r: 0.2, s: 0.15 });
        }
        for (let b = Math.min(2, Math.floor(bars / 3)); b < bars - 1; b += 4) { melody(b, 'horn', 57, 0.62 * lv, { part: [0, 2], o: { a: 0.03 } }); if (b + 2 < bars) melody(b + 2, 'violinsF', 74, 0.4 * lv, { part: [2, 4], o: { a: 0.05 } }); }
        break;
      }
      case 'heroic': case 'triumph': {
        pad(0, bars, ['violas', 'violinsF', 'violinsF'], 64, 0.42 * lv, 3, { a: 0.15 });
        bassLine(0, bars, 'cellosF', 0.46 * lv, { a: 0.08 });
        bassLine(0, bars, 'bass', 0.4 * lv, { a: 0.08 });
        for (let b = 0; b < bars; b++) {
          const C = chord(b);
          const t = c.t0 + b * bar;
          H(P.drum[0], t, (b % 2 ? 0.45 : 0.68) * lv);
          for (const q of pick([[2], [2, 3.5], [1.5, 2, 3], [2.5, 3, 3.5]])) H(pick(P.drum), t + q * beat + hum(0.006), 0.36 * lv, { p: rnd() * 0.6 - 0.3 });
          for (let q = 0; q < 4; q += 0.5) N('cellosSpic', near(q % 1.5 === 0 ? C.root : C.tones[q % 1 ? 2 : 1], 50), t + q * beat + hum(0.006), 0.35, (q % 2 ? 0.28 : 0.42) * lv, { s: 0.3, p: -0.25 });
        }
        const solo = P.open ? lead : 'horn';
        for (let b = 0; b < bars; b += 4) { melody(b, b % 8 ? 'violinsF' : 'horn', b % 8 ? 74 : 57, 0.6 * lv, { o: { a: 0.05 } }); if (solo !== 'horn') melody(b, solo, leadAt(solo), 0.5 * lv, { vary: 0 }); }
        H('cymbal', c.t0, 0.2 * lv);
        if (P.gliss && len > 4) H('glissUp', Math.max(0, c.t0 - 0.1), 0.22 * lv, { s: 0.5 });
        break;
      }
      case 'aftermath': {
        // Luft først. Så én lav tone, og soloinstrumentet alene.
        const wait = Math.min(1.5, len * 0.3);
        N('bass', near(key, 31), c.t0 + wait * 0.5, len - wait * 0.5 + 1.5, 0.36 * lv, { a: 1.6, r: 2 });
        H('gongSoft', c.t0 + wait * 0.4, 0.22 * lv, { s: 0.8 });
        if (len > 3.5) melody(wait / bar, soft, leadAt(soft), 0.5 * lv, { part: [0, 2], vary: 0, o: { s: 0.8, a: 0.25 } });
        break;
      }
      case 'sad': {
        pad(prev ? 0 : 1, bars, ['cellos', 'violas', 'violins'], 58, 0.36 * lv, 3, { s: 0.6, a: 0.8 });
        bassLine(0, bars, 'cellos', 0.4 * lv, { a: 0.6 });
        for (let b = 0; b < bars; b++) { const C = chord(b); for (const [q, k] of pick([[[0, 0], [2, 1]], [[0, 0], [1, 1], [3, 2]], [[0, 0], [2.5, 2]]])) N(P.open ? pl : 'pianoSoft', near(C.tones[k], 62), c.t0 + (b * 4 + q) * beat + hum(0.03), 3, 0.36 * lv, { s: 0.6, p: k * 0.2 - 0.2 }); }
        melody(0, P.open ? soft : 'violin', P.open ? leadAt(soft) : 69, 0.58 * lv, { vary: 0.05, o: { s: 0.65, a: 0.18 } });
        for (let b = 4; b < bars - 1; b += 4) melody(b, b % 8 ? 'cellosF' : soft, b % 8 ? 57 : leadAt(soft), 0.46 * lv, { vary: 0.15, o: { s: 0.65, a: 0.2 } });
        break;
      }
      case 'tender': {
        pad(0, bars, ['violas', 'violins', 'violins'], 64, 0.34 * lv, 3, { s: 0.55 });
        bassLine(0, bars, 'cellos', 0.34 * lv);
        arp(0, bars, P.open ? pl : 'pianoSoft', 64, 0.42 * lv, 0.6, 0.5);
        for (let b = 0; b < bars; b += 4) melody(b, soft, leadAt(soft), 0.48 * lv, { vary: 0.1 });
        break;
      }
      case 'dark': {
        N('bass', near(key, 31), c.t0, len + 1, 0.48 * lv, { a: fadeIn + 0.5, r: 1.5 });
        N('cellosTrem', near(key + 1, 38), c.t0 + len * 0.25, len * 0.75, 0.1 * lv, { a: 2.5, r: 1, v1: 0.34 * lv });
        N('trombone', near(key, 34), c.t0, Math.min(len, 6), 0.26 * lv, { a: 1.5, r: 1.5, s: 0.5 });
        for (let b = 0; b < bars; b++) {
          if (b % 2 === 0) N(b % 4 ? 'glass' : 'violinsTrem', near(degree(b % 4 ? 1 : 4, P.dark), 80), c.t0 + b * bar + bar * 0.4, bar * 1.6, 0.16 * lv, { a: 1.6, r: 1.2, s: 0.8, p: rnd() - 0.5 });
          if (rnd() < 0.75) N(pl, near(degree(pick([0, 1, 3, 4]), P.dark), 50), c.t0 + (b * 4 + pick([0, 1, 2.5])) * beat, 3, 0.42 * lv, { s: 0.7, p: rnd() - 0.5 });
          if (b % 2 === 1) H('taikoSoft', c.t0 + b * bar, 0.34 * lv, { s: 0.7 });
        }
        H('gongSoft', c.t0 + 0.1, 0.24 * lv, { s: 0.7 });
        if (bars > 3) melody(1, 'cellosF', 50, 0.36 * lv, { part: [0, 2], vary: 0.1, o: { s: 0.6 } });
        break;
      }
      default:
    }
    // Overgangen: bygg opp mot neste del når det smeller.
    if (next && ['action', 'heroic', 'triumph'].includes(next.type) && c.type !== next.type && c.type !== 'standoff' && len > 3) N('cymbalRise', undefined, next.t0, 9, 0.3 * (STYLE[next.type].lv), { peak: true, s: 0.35 });
    if (next?.type === 'action' && c.type === 'standoff') N('cymbalRiseShort', undefined, next.t0, 6, 0.26, { peak: true, s: 0.35 });
  });

  // Slagene som skal sitte nøyaktig på hendelsen
  let lastRise = -9;
  for (const h of hits) {
    if (h.k < 0.3) { H('taikoRim', h.t, 0.3, { s: 0.3, p: rnd() - 0.5 }); continue; }
    H('taiko', h.t, 0.75 * h.k, { s: 0.45 });
    H('bassDrum', h.t, 0.7 * h.k, { k: 0, s: 0.45 });
    if (h.k > 0.8) {
      H('gong', h.t, 0.42, { k: 0, s: 0.5 });
      for (const [i, m, v] of [['trombone', home - 12, 0.55], ['hornF', home + 7, 0.4], ['cellosF', home, 0.5]]) N(i, m < 34 ? m + 12 : m, h.t, 0.9, v, { a: 0.01, r: 1.2, s: 0.55, v1: 0.1 });
    }
    if (h.k > 0.45 && h.t - lastRise > 8 && h.t > 2) { N('cymbalRiseShort', undefined, h.t, 6, 0.2 * h.k, { peak: true, s: 0.3 }); lastRise = h.t; }
  }
  return notes.sort((a, b) => a.t - b.t);
}

// ------------------------------------------------------------------ avspilling

/** Legger én tone inn i bussene. t0 = starten på utsnittet i prøver. */
function play(B, pk, x, o0) {
  const I = pk.instruments[x.i];
  if (!I?.z.length) return;
  const sr = pk.sampleRate;
  const { pcm } = pk;
  let z;
  let rate = 1;
  if (x.m === undefined) z = I.z[(x.k || 0) % I.z.length];
  else {
    z = I.z[0];
    for (const q of I.z) if (Math.abs(q.m - x.m) < Math.abs(z.m - x.m)) z = q;
    rate = 2 ** ((x.m - z.m) / 12);
  }
  const start = Math.round((x.t - (x.peak ? (I.rise || 0) / sr : 0)) * sr) - o0;
  const loop = I.loop;
  const att = Math.max(40, Math.round((x.a ?? 0.004) * sr));
  const rel = Math.round((x.r ?? 0.35) * sr);
  const natural = Math.floor((z.n - 2) / rate);
  const sus = loop ? Math.round(x.d * sr) : Math.min(natural, Math.round(x.d * sr));
  const total = loop ? sus + rel : Math.min(natural, sus + rel);
  // Sløyfe midt i opptaket med lang overtoning, så lange toner ikke pulserer.
  const la = Math.floor(z.n * 0.3);
  const lb = Math.floor(z.n * 0.84);
  const X = Math.floor((lb - la) * 0.35);
  const D = lb - la - X;
  const gl = Math.cos(((clamp(x.p, -1, 1) + 1) * Math.PI) / 4) * 1.414;
  const gr = Math.sin(((clamp(x.p, -1, 1) + 1) * Math.PI) / 4) * 1.414;
  const v1 = x.v1 ?? x.v;
  const { L, R, S } = B;
  const i0 = Math.max(0, -start);
  const i1 = Math.min(total, L.length - start);
  const a0 = z.a;
  for (let i = i0; i < i1; i++) {
    const p = i * rate;
    let env = i < att ? i / att : 1;
    if (i > sus) { const q = 1 - (i - sus) / rel; env *= q > 0 ? q * q : 0; } else if (!loop && i > total - 400) env *= (total - i) / 400;
    const g = (1 / 32768) * (x.v + (v1 - x.v) * Math.min(1, i / Math.max(1, sus))) * env * x.g;
    let l;
    let r;
    const rd = (q) => {
      const j = q | 0;
      const f = q - j;
      const n = (a0 + j) * 2;
      l = pcm[n] + (pcm[n + 2] - pcm[n]) * f;
      r = pcm[n + 1] + (pcm[n + 3] - pcm[n + 1]) * f;
    };
    if (loop && p >= lb - X) {
      const u = (p - (lb - X)) % D;
      rd(la + u);
      if (u < X) { // gli fra slutten av sløyfen til starten
        const k = u / X; const l1 = l; const r1 = r; rd(lb - X + u);
        const c0 = Math.sqrt(1 - k); const c1 = Math.sqrt(k);
        l = l * c0 + l1 * c1; r = r * c0 + r1 * c1;
      }
    } else rd(p);
    const n = start + i;
    const y0 = l * g * gl;
    const y1 = r * g * gr;
    L[n] += y0;
    R[n] += y1;
    S[n] += (y0 + y1) * 0.5 * x.s;
  }
}

// Hvor sterkt hvert instrument ligger i miksen (tonene er målt til samme styrke i pakken).
const GAIN = { violins: 1.1, violinsF: 1.15, violinsTrem: 1.1, violas: 1.1, cellos: 1.2, cellosF: 1.2, cellosTrem: 1.2, bass: 1.3, violin: 1.42, horn: 1.15, hornF: 1.15, trombone: 1.0, flute: 1.27, oboe: 1.05, recorder: 1.2, glass: 1.5, vibes: 1.7, zitherTrem: 1.6, violinsSpic: 0.65, cellosSpic: 0.9, cellosPizz: 0.95, bassPizz: 1.1, harp: 0.75, zither: 0.7, zitherVib: 0.75, piano: 0.75, pianoSoft: 0.75, taiko: 0.95, bassDrum: 0.95, gong: 0.7, taikoSoft: 0.85 };

/** Musikk for et vilkårlig utsnitt av videoen, spilt i stykker på et halvt minutt så minnebruken er lav. */
export class ScoreStream {
  constructor({ notes, duration, pk }) {
    this.pk = pk;
    this.sr = pk.sampleRate;
    this.notes = notes.map((x) => ({ ...x, g: GAIN[x.i] ?? 0.8 }));
    this.dur = duration;
    this.cache = new Map();
    this.LEN = 30;
    this.PRE = 5;
  }

  static async create({ cues, hits, palette, seed, duration, check }) {
    const pk = await loadPack(check);
    return new ScoreStream({ notes: compose({ cues, hits, palette, seed, duration }), duration, pk });
  }

  piece(k) {
    if (this.cache.has(k)) return this.cache.get(k);
    const { sr, LEN, PRE } = this;
    const from = Math.round((k * LEN - PRE) * sr);
    const n = (LEN + PRE) * sr;
    const B = { L: new Float32Array(n), R: new Float32Array(n), S: new Float32Array(n) };
    const a = from / sr;
    const b = a + LEN + PRE;
    for (const x of this.notes) if (x.t < b + 10 && x.t + x.d + (x.r || 0.4) > a - 1) play(B, this.pk, x, from);
    const [wl, wr] = reverb(B.S, sr, { room: 0.9, damp: 0.34 });
    const out = { left: new Float32Array(LEN * sr), right: new Float32Array(LEN * sr) };
    const q = PRE * sr;
    const end = this.dur * sr;
    const fade = 3.2 * sr;
    for (let i = 0; i < LEN * sr; i++) {
      const g = k * LEN * sr + i;
      const f = g > end - fade ? clamp((end - g) / fade) : 1;
      out.left[i] = Math.tanh((B.L[q + i] + wl[q + i] * 1.5) * OUT) * f;
      out.right[i] = Math.tanh((B.R[q + i] + wr[q + i] * 1.5) * OUT) * f;
    }
    this.cache.set(k, out);
    for (const j of this.cache.keys()) if (j < k - 1) this.cache.delete(j);
    return out;
  }

  /** Legger musikk for prøvene [b0, b0+n) inn i L/R. */
  read(b0, n, L, R) {
    const S = this.LEN * this.sr;
    for (let k = Math.floor(b0 / S); k * S < b0 + n; k++) {
      const m = this.piece(k);
      const from = Math.max(b0, k * S);
      const to = Math.min(b0 + n, (k + 1) * S);
      for (let i = from; i < to; i++) { L[i - b0] += m.left[i - k * S]; R[i - b0] += m.right[i - k * S]; }
    }
  }
}
