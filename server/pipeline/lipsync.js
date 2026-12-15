// Leppesynk for tegnefilm-modus: én munnform per bilde (24 i sekundet) ut fra fortellerstemmen.
// Lyden bestemmer når og hvor mye munnen åpner seg (styrke og klang), teksten bestemmer formene
// som synes best: lukket munn på m/b/p, tenner mot leppa på f/v og spisse lepper på w/oo.
// Formene (som i vanlig tegnefilm-leppesynk):
//   X hvile · A lukket (m/b/p) · B nesten lukket, tenner · C åpen · D vid åpen
//   E litt runde lepper (o) · F spisse lepper (w/oo) · G tenner mot leppa (f/v)
import { decodeAudio } from './ffmpeg.js';
import { TOON_FPS } from '../../public/shared/toon/data.js';

const SR = 16000;
const HOP = 160; // 10 ms per analyseramme
const STEP = HOP / SR;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

// ------------------------------------------------------------------ lydanalyse

/** Båndpassfilter (RBJ, 2. orden, to i serie for brattere kanter). */
function bandpass(f0, q) {
  const w0 = (2 * Math.PI * f0) / SR;
  const alpha = Math.sin(w0) / (2 * q);
  const a0 = 1 + alpha;
  const b0 = alpha / a0;
  const b2 = -alpha / a0;
  const a1 = (-2 * Math.cos(w0)) / a0;
  const a2 = (1 - alpha) / a0;
  let z1 = 0;
  let z2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x) => {
    const y = b0 * x + z1;
    z1 = -a1 * y + z2;
    z2 = b2 * x - a2 * y;
    const o = b0 * y + y1;
    y1 = -a1 * o + y2;
    y2 = b2 * y - a2 * o;
    return o;
  };
}

/** Styrke, nullgjennomganger og energi i tre frekvensbånd for hver 10 ms. */
export function analyze(pcm) {
  const n = Math.floor(pcm.length / HOP);
  const e = new Float32Array(n);
  const lo = new Float32Array(n);
  const mid = new Float32Array(n);
  const hi = new Float32Array(n);
  const zcr = new Float32Array(n);
  // Grunntone + første formant (åpen munn), andre formant (spredte lepper), susing (s, f, sj).
  const fLo = bandpass(370, 0.5);
  const fMid = bandpass(1500, 0.95);
  const fHi = bandpass(3900, 1.1);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    let se = 0;
    let sl = 0;
    let sm = 0;
    let sh = 0;
    let zc = 0;
    for (let j = i * HOP, end = j + HOP; j < end; j++) {
      const x = pcm[j];
      se += x * x;
      const l = fLo(x);
      const m = fMid(x);
      const h = fHi(x);
      sl += l * l;
      sm += m * m;
      sh += h * h;
      if ((x >= 0) !== (prev >= 0)) zc++;
      prev = x;
    }
    e[i] = se / HOP;
    lo[i] = sl / HOP;
    mid[i] = sm / HOP;
    hi[i] = sh / HOP;
    zcr[i] = zc / HOP;
  }
  return { n, e, lo, mid, hi, zcr };
}

function percentile(arr, p) {
  const a = Array.from(arr).sort((x, y) => x - y);
  if (!a.length) return 0;
  return a[Math.min(a.length - 1, Math.floor(p * a.length))];
}

/** Klassifiserer hver 10 ms-ramme: stille, susing, hvor åpen munnen er og om leppene er runde. */
function frameFeatures(A) {
  const voiced = [];
  for (let i = 0; i < A.n; i++) if (A.e[i] > 1e-8) voiced.push(A.e[i]);
  const ref = percentile(voiced, 0.95) || 1e-6;
  const dB = new Float32Array(A.n);
  const silent = new Uint8Array(A.n);
  const fric = new Uint8Array(A.n);
  const open = new Float32Array(A.n);
  const q = new Float32Array(A.n);
  let inSil = true;
  for (let i = 0; i < A.n; i++) {
    const d = 10 * Math.log10(A.e[i] / ref + 1e-12);
    dB[i] = d;
    // Litt hysterese, så stillhet ikke blafrer av og på i overgangene.
    inSil = inSil ? d < -30 : d < -36;
    silent[i] = inSil ? 1 : 0;
    const tot = A.lo[i] + A.mid[i] + A.hi[i] + 1e-12;
    fric[i] = !inSil && ((A.hi[i] / tot > 0.45 && A.zcr[i] > 0.16) || A.zcr[i] > 0.34) ? 1 : 0;
    q[i] = A.mid[i] / (A.lo[i] + 1e-12);
  }
  // Hvor åpen munnen er: hvor sterk lyden er, og hvor langt under nærmeste stavelsestopp den
  // ligger (konsonanter mellom vokaler gir en dupp, så munnen lukker seg litt mellom stavelsene).
  const sm = new Float32Array(A.n);
  for (let i = 0; i < A.n; i++) sm[i] = (dB[Math.max(0, i - 1)] + 2 * dB[i] + dB[Math.min(A.n - 1, i + 1)]) / 4;
  const R = 10; // ±100 ms
  for (let i = 0; i < A.n; i++) {
    if (silent[i]) continue;
    let mx = -60;
    let mn = 0;
    for (let j = Math.max(0, i - R), end = Math.min(A.n - 1, i + R); j <= end; j++) {
      const v = Math.max(-34, sm[j]);
      if (v > mx) mx = v;
      if (v < mn) mn = v;
    }
    const rel = 1 - (mx - sm[i]) / Math.max(8, mx - mn);
    open[i] = clamp(0.45 * clamp((sm[i] + 22) / 20) + 0.55 * clamp(rel));
  }
  // Runde lepper (o, u, w): lite energi i 2. formant-båndet sammenlignet med stemmen ellers.
  const qs = [];
  for (let i = 0; i < A.n; i++) if (!silent[i] && !fric[i] && dB[i] > -20) qs.push(q[i]);
  const qMed = percentile(qs, 0.5) || 1;
  const round = new Uint8Array(A.n);
  for (let i = 0; i < A.n; i++) round[i] = !silent[i] && !fric[i] && q[i] < qMed * 0.42 ? 1 : 0;
  return { n: A.n, e: A.e, dB, silent, fric, open, round };
}

// ------------------------------------------------------------------ teksten

// Bokstavgrupper som leses som én lyd. kind: lab (m/b/p) · dent (f/v) · pucker (w/oo) · round (o/u)
// · front (e/i, spredte lepper) · open (a) · cons (andre konsonanter) · fric (s, sj, tsj)
const UNITS = [
  ['tch', 'fric'],
  ['ph', 'dent'],
  ['wh', 'pucker'],
  ['qu', 'pucker'],
  ['th', 'cons'],
  ['sh', 'fric'],
  ['ch', 'fric'],
  ['ck', 'cons'],
  ['ng', 'cons'],
  ['oo', 'pucker'],
  ['ew', 'pucker'],
  ['ue', 'pucker'],
  ['ou', 'round'],
  ['ow', 'round'],
  ['oa', 'round'],
  ['oe', 'round'],
  ['au', 'round'],
  ['aw', 'round'],
  ['oi', 'round'],
  ['oy', 'round'],
  ['ee', 'front'],
  ['ea', 'front'],
  ['ie', 'front'],
  ['ei', 'front'],
  ['ey', 'front'],
  ['ai', 'front'],
  ['ay', 'front'],
];
const SINGLE = {
  a: 'open',
  e: 'front',
  i: 'front',
  y: 'front',
  o: 'round',
  u: 'round',
  w: 'pucker',
  m: 'lab',
  b: 'lab',
  p: 'lab',
  f: 'dent',
  v: 'dent',
  s: 'fric',
  z: 'fric',
  j: 'fric',
  c: 'cons',
  x: 'cons',
};
const VOWELISH = new Set(['open', 'front', 'round', 'pucker']);

/** Deler et ord i lyder med omtrentlig lengde (vokaler varer lenger enn konsonanter). */
export function wordUnits(text) {
  let s = String(text || '')
    .toLowerCase()
    .replace(/[^a-z]/g, '');
  if (!s) return [];
  // Stumme bokstaver: «climb», «psychology», «knight», «write», stum e på slutten.
  s = s.replace(/mb$/, 'm').replace(/^ps/, 's').replace(/^pn/, 'n').replace(/^kn/, 'n').replace(/^wr/, 'r').replace(/gh/g, 'h');
  if (s.length > 3 && /[^aeiouy]e$/.test(s) && !/le$/.test(s)) s = s.slice(0, -1);
  // Doble bokstaver er én lyd.
  s = s.replace(/([b-df-hj-np-tv-z])\1/g, '$1');
  const out = [];
  let i = 0;
  while (i < s.length) {
    let hit = null;
    for (const [g, kind] of UNITS) {
      if (s.startsWith(g, i)) {
        hit = [g, kind];
        break;
      }
    }
    if (!hit) {
      const ch = s[i];
      // «y» først i ordet er en konsonant (yes, you).
      const kind = ch === 'y' && i === 0 ? 'cons' : SINGLE[ch] || 'cons';
      hit = [ch, kind];
    }
    const [g, kind] = hit;
    out.push({ g, kind, w: VOWELISH.has(kind) ? 1.8 : kind === 'fric' ? 1.2 : 1 });
    i += g.length;
  }
  return out;
}

/** Ordene med lydene fordelt utover ordets varighet. */
function timedUnits(words) {
  const res = [];
  for (const w of words || []) {
    const s = Number(w.start);
    const e = Number(w.end);
    if (!(e > s)) continue;
    const units = wordUnits(w.text);
    const total = units.reduce((a, u) => a + u.w, 0) || 1;
    let t = s;
    const timed = units.map((u) => {
      const d = ((e - s) * u.w) / total;
      const o = { ...u, t0: t, t1: t + d };
      t += d;
      return o;
    });
    res.push({ start: s, end: e, units: timed });
  }
  res.sort((a, b) => a.start - b.start);
  return res;
}

function findAt(list, t, key0 = 'start', key1 = 'end') {
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (t < list[m][key0]) hi = m - 1;
    else if (t >= list[m][key1]) lo = m + 1;
    else return list[m];
  }
  return null;
}

// ------------------------------------------------------------------ munnformer

// Hvor åpen hver form er (brukes for å glatte ut små hopp).
const LEVEL = { X: 0, A: 0, B: 1, G: 1, F: 2, C: 2, E: 3, D: 4 };

function openShape(open, cap = 'D') {
  const s = open > 0.84 ? 'D' : open > 0.5 ? 'C' : 'B';
  return LEVEL[s] > LEVEL[cap] ? cap : s;
}

/** Vokalen i ordet som ligger nærmest tidspunktet t (bestemmer leppeformen: spredt, rund eller spiss). */
function nearestVowel(word, t) {
  let best = null;
  let bd = Infinity;
  for (const u of word.units) {
    if (!VOWELISH.has(u.kind)) continue;
    const d = t < u.t0 ? u.t0 - t : t >= u.t1 ? t - u.t1 : 0;
    if (d < bd) {
      bd = d;
      best = u;
    }
  }
  return best;
}

/**
 * Lager munnsporet for én scene.
 * @param {object} o
 * @param {Float32Array} o.pcm   mono, 16 kHz
 * @param {Array<{text,start,end}>} o.words  ordene med tider (sekunder fra lydens start)
 * @param {number} o.duration
 * @returns {string} én bokstav per bilde (24 i sekundet), fra lydens start
 */
export function mouthTrack({ pcm, words, duration }) {
  const fps = TOON_FPS;
  const nOut = Math.max(1, Math.ceil((duration || pcm.length / SR) * fps));
  const F = frameFeatures(analyze(pcm));
  const out = new Array(nOut).fill('X');
  if (!F.n) return out.join('');
  const W = timedUnits(words);
  const fr = (t) => clamp(Math.floor(t / STEP), 0, Math.max(0, F.n - 1));

  for (let i = 0; i < nOut; i++) {
    const t0 = i / fps;
    const t1 = (i + 1) / fps;
    const a = fr(t0);
    const b = Math.max(a + 1, Math.min(F.n, Math.ceil(t1 / STEP)));
    let sil = 0;
    let fri = 0;
    let rnd = 0;
    let open = 0;
    let cnt = 0;
    for (let j = a; j < b; j++) {
      cnt++;
      if (F.silent[j]) sil++;
      else {
        if (F.fric[j]) fri++;
        if (F.round[j]) rnd++;
        open = Math.max(open, F.open[j]);
      }
    }
    if (!cnt) continue;
    const voiced = cnt - sil;
    const tc = (t0 + t1) / 2;
    const word = findAt(W, tc);
    if (!word) {
      // Utenfor ordene: hvile, med mindre det faktisk høres stemme (ordtidene er ikke helt nøyaktige).
      if (voiced * 2 > cnt) out[i] = fri * 2 > voiced ? 'B' : openShape(open, 'C');
      continue;
    }
    // Kort stillhet midt i et ord (lukket «p», «t», «k»): nesten lukket. M/b/p lukkes nedenfor.
    if (voiced * 2 <= cnt) {
      out[i] = 'B';
      continue;
    }
    // Lyden bestemmer åpningen; teksten bare leppeformen (tidene inni et ord er omtrentlige).
    const u = findAt(word.units, tc, 't0', 't1');
    const v = nearestVowel(word, tc);
    if (fri * 2 > voiced) out[i] = u?.kind === 'dent' ? 'G' : 'B';
    else if (u?.kind === 'pucker' || (v?.kind === 'pucker' && rnd)) out[i] = open > 0.9 ? 'E' : 'F';
    else if (v?.kind === 'round' && rnd * 2 >= voiced) out[i] = open > 0.62 ? 'E' : 'F';
    else if (v?.kind === 'front') out[i] = openShape(open, 'C');
    else out[i] = openShape(open);
  }

  // Hver m/b/p og f/v får sin form der lyden faktisk er: m/b/p i det svakeste punktet nær der
  // teksten sier lyden er (leppene er lukket), f/v der det suser.
  for (const word of W) {
    for (const u of word.units) {
      if (u.kind !== 'lab' && u.kind !== 'dent') continue;
      const tc = (u.t0 + u.t1) / 2;
      const ja = fr(Math.max(word.start - 0.05, tc - 0.08));
      const jb = fr(Math.min(word.end + 0.02, tc + 0.08));
      let best = fr(tc);
      if (u.kind === 'lab') {
        for (let j = ja; j <= jb; j++) if (F.e[j] < F.e[best]) best = j;
      } else {
        let bd = Infinity;
        for (let j = ja; j <= jb; j++) {
          const d = Math.abs(j * STEP - tc);
          if (F.fric[j] && d < bd) {
            bd = d;
            best = j;
          }
        }
      }
      const k = clamp(Math.floor((best + 0.5) * STEP * fps), 0, nOut - 1);
      out[k] = u.kind === 'lab' ? 'A' : 'G';
      // Lang lukking (f.eks. «mm»): to bilder.
      if (u.kind === 'lab' && k + 1 < nOut && F.dB[Math.min(F.n - 1, best + 3)] < F.dB[best] + 3 && u.t1 - u.t0 > 0.09) out[k + 1] = 'A';
    }
  }

  // Korte pauser mellom ord (under 0,12 s): munnen lukkes, men går ikke i hvile.
  const maxGap = Math.round(0.12 * fps);
  for (let i = 0; i < nOut; ) {
    if (out[i] !== 'X') {
      i++;
      continue;
    }
    let j = i;
    while (j < nOut && out[j] === 'X') j++;
    if (i > 0 && j < nOut && j - i <= maxGap) for (let k = i; k < j; k++) out[k] = 'A';
    i = j;
  }

  // Enkeltbilder som nesten ikke skiller seg fra naboene glattes bort (mindre blafring).
  for (let i = 1; i < nOut - 1; i++) {
    const p = out[i - 1];
    const c = out[i];
    if (p !== out[i + 1] || c === p || c === 'A' || c === 'G' || c === 'X' || p === 'X') continue;
    if (Math.abs(LEVEL[c] - LEVEL[p]) <= 1) out[i] = p;
  }
  return out.join('');
}

/** Leser lydfilen og lager munnsporet (se mouthTrack). */
export async function lipSync({ file, words, duration }) {
  const pcm = await decodeAudio(file, SR, 1);
  return mouthTrack({ pcm, words, duration });
}

// Versjon av analysen: økes når metoden endres, så munnsporene lages på nytt.
export const LIPSYNC_VERSION = 'lip1';

/** Nøkkel for munnsporet til en scene: lyden den hører til + analysemetoden. */
export const mouthKey = (a) => `${a?.audioHash || ''}:${LIPSYNC_VERSION}`;
