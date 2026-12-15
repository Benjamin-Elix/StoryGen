// Lydmiks: fortellerstemme + bakgrunnsmusikk (dempes automatisk når stemmen snakker)
// + overgangslyder. Normaliseres til YouTube-nivå (-14 LUFS) med ffmpeg loudnorm.
//
// Miksen lages i biter på noen sekunder og skrives rett til en WAV-fil, så minnebruken er lav
// også for videoer på flere timer. Lange videoer får musikk satt sammen av flere stykker
// (samme stemning, ny melodi) som glir over i hverandre.
import fs from 'node:fs';
import { decodeAudio, runFfmpeg } from './ffmpeg.js';
import { generateMusic, sfxWhoosh, sfxImpact } from './music.js';
import { Sfx3d } from './sfx3d.js';
import { planCues, paletteFor } from './cues.js';
import { ScoreStream, orchestraInstalled } from './score.js';
import { polySfx, polyPlans } from '../../public/shared/poly/stage.js';

export const SR = 44100;

function wavHeader(frames, ch = 2, sr = SR) {
  const bytes = frames * ch * 2;
  const buf = Buffer.alloc(44);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + bytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(ch, 22);
  buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * ch * 2, 28);
  buf.writeUInt16LE(ch * 2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(bytes, 40);
  return buf;
}

export function writeWav(file, left, right, sr = SR) {
  const n = left.length;
  const ch = right ? 2 : 1;
  const data = new Int16Array(n * ch);
  for (let i = 0, o = 0; i < n; i++) {
    data[o++] = Math.round(Math.max(-1, Math.min(1, left[i])) * 32767);
    if (right) data[o++] = Math.round(Math.max(-1, Math.min(1, right[i])) * 32767);
  }
  fs.writeFileSync(file, Buffer.concat([wavHeader(n, ch, sr), Buffer.from(data.buffer)]));
}

/** Varighet (sek) av en lydfil, målt ved å dekode den. */
export async function audioDuration(file) {
  const pcm = await decodeAudio(file, 16000, 1);
  return pcm.length / 16000;
}

// Opptil ca. 7 minutter: ett musikkstykke for hele videoen. Lengre: stykker på ca. 5 minutter
// (ulik melodi, samme stemning) som overlapper med noen sekunder.
const ONE_PIECE_MAX = 420;
const PIECE_LEN = 300;
const PIECE_OVERLAP = 4;

export function musicPieces(duration, seed) {
  if (duration <= ONE_PIECE_MAX) return [{ start: 0, dur: duration, seed }];
  const count = Math.ceil(duration / PIECE_LEN);
  const step = duration / count;
  return Array.from({ length: count }, (_, k) => ({
    start: k * step,
    dur: step + (k < count - 1 ? PIECE_OVERLAP : 0),
    seed: (seed + 7919 * (k + 1)) >>> 0,
  }));
}

/** Leverer musikk for et vilkårlig utsnitt; stykkene komponeres først når de trengs. */
class MusicStream {
  constructor({ mood, duration, seed, sr = SR }) {
    this.mood = mood;
    this.sr = sr;
    this.pieces = musicPieces(duration, seed).map((p) => ({ ...p, a: Math.round(p.start * sr), len: Math.ceil((p.dur + 1) * sr) }));
    this.cache = new Map();
  }

  /** Legger musikk for samplene [b0, b0+n) inn i L/R. */
  read(b0, n, L, R) {
    const b1 = b0 + n;
    for (let k = 0; k < this.pieces.length; k++) {
      const p = this.pieces[k];
      if (p.a >= b1 || p.a + p.len <= b0) continue;
      let m = this.cache.get(k);
      if (!m) {
        m = generateMusic({ mood: this.mood, duration: p.dur, sampleRate: this.sr, seed: p.seed });
        this.cache.set(k, m);
      }
      const from = Math.max(b0, p.a);
      const to = Math.min(b1, p.a + m.left.length);
      for (let i = from; i < to; i++) {
        L[i - b0] += m.left[i - p.a];
        R[i - b0] += m.right[i - p.a];
      }
    }
    for (const k of this.cache.keys()) {
      const p = this.pieces[k];
      if (p.a + p.len <= b1) this.cache.delete(k);
    }
  }
}

// ------------------------------------------------------------------ stemningslyd og lydeffekter

const BED_FADE = 1.6; // sekunder: inn/ut, og overgangen når stedet (bakgrunnslyden) skifter
const BED_LOOP_X = 2.0; // sekunder overlapp når en bakgrunnslyd går i loop
const BED_WIDTH_DELAY = 0.019; // sekunder: forsinket «side»-signal gir stereobredde uten å endre lyden i mono
const BED_RMS = 0.1; // bakgrunnslydene jevnes ut til samme styrke før miksen
const FX_PEAK = 0.7;

/** Stemningslyd (bakgrunnsspor per sted) og lydeffekter (på bestemte tidspunkter), lest bit for bit. */
class SoundLayer {
  constructor({ beds, effects, sr = SR }) {
    this.sr = sr;
    const F = Math.round((BED_FADE / 2) * sr);
    this.beds = beds
      .map((b, k) => ({ ...b, a: Math.max(0, Math.round(b.start * sr) - (b.start > 0.05 ? F : 0)), z: Math.round(b.end * sr) + F, k }))
      .sort((x, y) => x.a - y.a);
    this.effects = effects.map((e) => ({ ...e, a: Math.round(e.at * sr) })).sort((x, y) => x.a - y.a);
    this.clips = new Map(); // fil -> Float32Array (ferdig utjevnet)
    this.failed = new Set();
  }

  async load(file, kind) {
    if (this.clips.has(file) || this.failed.has(file)) return;
    let x;
    try {
      x = await decodeAudio(file, this.sr, 1);
    } catch {
      this.failed.add(file);
      return;
    }
    if (!x?.length) {
      this.failed.add(file);
      return;
    }
    this.clips.set(file, kind === 'bed' ? prepBed(x) : prepEffect(x, this.sr));
  }

  /** Dekoder lydene som trengs i [b0, b1) og glemmer dem som er ferdigspilt. */
  async prepare(b0, b1) {
    const need = new Map();
    for (const b of this.beds) if (b.a < b1 && b.z > b0) need.set(b.file, 'bed');
    for (const e of this.effects) if (e.a < b1 && e.a + this.sr * 30 > b0) need.set(e.file, 'fx');
    for (const [file, kind] of need) await this.load(file, kind);
    for (const file of this.clips.keys()) if (!need.has(file)) this.clips.delete(file);
  }

  /** Legger bakgrunnslyd (stereo) i bL/bR og effekter (mono) i fx for samplene [b0, b0+n). */
  read(b0, n, bL, bR, fx) {
    const sr = this.sr;
    const b1 = b0 + n;
    const F = BED_FADE * sr;
    const D = Math.round(BED_WIDTH_DELAY * sr);
    for (const b of this.beds) {
      if (b.a >= b1 || b.z <= b0) continue;
      const x = this.clips.get(b.file);
      if (!x) continue;
      const Lc = x.length;
      const X = Math.min(Math.round(BED_LOOP_X * sr), Math.floor(Lc / 4));
      const P = Lc - X;
      // Gjenbrukt bakgrunnslyd starter et nytt sted i klippet hver gang, så den ikke låter likt.
      const off = (b.k * 7919 * 131) % Math.max(1, P);
      const at = (p) => {
        if (p < 0) p = 0;
        const k = Math.floor(p / P);
        const q = p - k * P;
        if (k > 0 && q < X) {
          const t = (q / X) * (Math.PI / 2);
          return x[q] * Math.sin(t) + x[q + P] * Math.cos(t);
        }
        return x[q];
      };
      const from = Math.max(b0, b.a);
      const to = Math.min(b1, b.z);
      for (let i = from; i < to; i++) {
        const lin = Math.max(0, Math.min(1, (i - b.a) / F, (b.z - i) / F));
        // Lik effekt-kurve: to steder som glir over i hverandre, holder samme lydstyrke hele veien.
        const env = Math.sin((lin * Math.PI) / 2);
        const p = i - b.a + off;
        const v = at(p) * env;
        const s = 0.28 * at(p - D) * env;
        bL[i - b0] += v + s;
        bR[i - b0] += v - s;
      }
    }
    for (const e of this.effects) {
      const x = this.clips.get(e.file);
      if (!x || e.a >= b1 || e.a + x.length <= b0) continue;
      const from = Math.max(b0, e.a);
      const to = Math.min(b1, e.a + x.length);
      for (let i = from; i < to; i++) fx[i - b0] += x[i - e.a];
    }
  }
}

/** Bakgrunnslyd: jevnes ut til samme styrke (RMS), så alle steder ligger likt i miksen. */
function prepBed(x) {
  let s = 0;
  for (let i = 0; i < x.length; i++) s += x[i] * x[i];
  const rms = Math.sqrt(s / x.length);
  const g = rms > 1e-5 ? Math.min(8, BED_RMS / rms) : 0;
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = x[i] * g;
  return y;
}

/** Lydeffekt: stillhet før og etter klippes bort (så den treffer ordet), toppen jevnes ut, mykt inn og ut. */
function prepEffect(x, sr) {
  let peak = 0;
  for (let i = 0; i < x.length; i++) peak = Math.max(peak, Math.abs(x[i]));
  if (peak < 1e-4) return new Float32Array(0);
  const on = peak * 0.016; // -36 dB
  const off = peak * 0.0056; // -45 dB
  let a = 0;
  while (a < x.length && Math.abs(x[a]) < on) a++;
  a = Math.max(0, a - Math.round(0.01 * sr));
  let z = x.length - 1;
  while (z > a && Math.abs(x[z]) < off) z--;
  z = Math.min(x.length, z + Math.round(0.15 * sr));
  const g = Math.min(6, FX_PEAK / peak);
  const y = new Float32Array(Math.max(0, z - a));
  const fi = Math.round(0.005 * sr);
  const fo = Math.min(Math.round(0.08 * sr), Math.floor(y.length / 2));
  for (let i = 0; i < y.length; i++) {
    let e = 1;
    if (i < fi) e = i / fi;
    if (i > y.length - fo) e = Math.min(e, (y.length - i) / fo);
    y[i] = x[a + i] * g * e;
  }
  return y;
}

const softLimit = (x) => (Math.abs(x) > 0.8 ? Math.sign(x) * (0.8 + 0.2 * Math.tanh((Math.abs(x) - 0.8) / 0.2)) : x);

// Faste stemninger (når brukeren har valgt én for hele videoen) → typen i musikkregien.
const FIXED = { mystery: 'mystery', epic: 'heroic', tension: 'tension', space: 'wonder', curious: 'mystery', dark: 'dark', upbeat: 'triumph', calm: 'calm', inspire: 'wonder', whimsical: 'playful' };

/** Filmmusikken: skrevet etter historien og spilt med ekte instrumenter. «synth» og reserven er den gamle synthmusikken. */
async function makeMusic({ timeline, style, seed, ctx }) {
  const auto = style.musicAuto !== false;
  if (orchestraInstalled() && (auto || FIXED[style.musicMood])) {
    try {
      const plans = timeline.poly ? polyPlans(timeline) : null;
      const palette = paletteFor({ timeline, plans, title: timeline.title });
      const score = planCues({ timeline, plans, categoryId: timeline.categoryId, fixed: auto ? null : FIXED[style.musicMood] });
      ctx?.log(`Komponerer musikk til historien (${score.cues.length} deler: ${[...new Set(score.cues.map((c) => c.type))].join(', ')}) …`);
      return await ScoreStream.create({ ...score, palette, seed, duration: timeline.duration, check: ctx?.check });
    } catch (e) {
      if (e?.cancelled) throw e;
      ctx?.log(`Orkesteret kunne ikke brukes (${e.message}) – lager enkel musikk i stedet.`);
    }
  }
  ctx?.log(`Komponerer bakgrunnsmusikk (${style.musicMood}) …`);
  return new MusicStream({ mood: style.musicMood, duration: timeline.duration, seed });
}

/**
 * Lager hele lydsporet.
 * @param {object} o
 * @param {object} o.timeline
 * @param {Array<{file:string, start:number}>} o.clips  fortellerklipp
 * @param {{beds: Array<{file:string,start:number,end:number}>, effects: Array<{file:string,at:number}>}} [o.sounds]
 *        stemningslyd per sted og lydeffekter (fra sounds.js / lyd-AI-en)
 * @param {object} o.style   { music, musicVolume, musicMood, sfx, titleCard, ambienceVolume }
 * @param {string} o.wavFile
 * @param {string} o.outFile  .m4a
 * @param {(fraction:number, detail?:string)=>void} [o.onProgress]
 */
export async function buildMix({ timeline, clips, sounds, style, wavFile, outFile, seed = 1, ctx, onProgress }) {
  const total = Math.ceil((timeline.duration + 0.2) * SR);
  const list = clips.map((c) => ({ file: c.file, at: Math.round(c.start * SR), pcm: null, job: null })).sort((a, b) => a.at - b.at);

  // Dekoder klipp på forhånd (noen få om gangen), så ffmpeg-oppstarten ikke bremser.
  const want = (k) => {
    const c = list[k];
    if (c && !c.job) {
      c.job = decodeAudio(c.file, SR, 1);
      c.job.catch(() => {});
    }
    return c?.job;
  };

  // 1) Stemmens nivå (RMS over talte deler). Lange videoer: et jevnt fordelt utvalg på 60 klipp.
  const sampleIdx = list.length <= 60 ? list.map((_, k) => k) : Array.from({ length: 60 }, (_, k) => Math.floor((k * list.length) / 60));
  let sum = 0;
  let cnt = 0;
  const win = 1024;
  const measure = (pcm) => {
    for (let i = 0; i + win < pcm.length; i += win) {
      let s = 0;
      for (let j = 0; j < win; j++) s += pcm[i + j] * pcm[i + j];
      if (Math.sqrt(s / win) > 0.01) {
        sum += s;
        cnt += win;
      }
    }
  };
  // Seks klipp dekodes om gangen.
  for (let g0 = 0; g0 < sampleIdx.length; g0 += 6) {
    ctx?.check();
    const group = sampleIdx.slice(g0, g0 + 6);
    const pcms = await Promise.all(group.map((k) => (list.length <= 60 ? want(k) : decodeAudio(list[k].file, SR, 1))));
    pcms.forEach(measure);
  }
  const rms = cnt ? Math.sqrt(sum / cnt) : 0.1;
  const vGain = Math.min(6, 0.16 / Math.max(1e-4, rms));

  // 2) Musikk, lydeffekter og ducking – bit for bit, rett til WAV-filen.
  const musicOn = style?.music !== false;
  const music = musicOn ? await makeMusic({ timeline, style, seed, ctx }) : null;
  const vol = Math.max(0, Math.min(1.5, style?.musicVolume ?? 0.6));
  const real = music instanceof ScoreStream;
  const hi = (real ? 1.0 : 0.42) * vol; // uten stemme
  const lo = (real ? 0.36 : 0.13) * vol; // under stemme
  const att = 1 - Math.exp(-1 / (0.03 * SR));
  const rel = 1 - Math.exp(-1 / (0.45 * SR));
  const smooth = 1 - Math.exp(-1 / (0.12 * SR));
  let env = 0;
  let duck = hi;

  // Stemningslyd: dempes til halvparten mens fortelleren snakker, effektene litt mindre.
  const layer = sounds && (sounds.beds?.length || sounds.effects?.length) ? new SoundLayer({ beds: sounds.beds || [], effects: sounds.effects || [] }) : null;
  if (layer) ctx?.log(`Mikser inn stemningslyd (${layer.beds.length} bakgrunnsspor, ${layer.effects.length} lydeffekter) …`);
  const ambVol = Math.max(0, Math.min(2, Number(style?.ambienceVolume ?? 1)));
  const bedLevel = 0.36 * ambVol;
  const fxLevel = 0.62 * ambVol;
  let ambDuck = 1;

  const sfxOn = style?.sfx !== false;
  // 3D-stilen har egne lyder i takt med det som skjer, i stedet for et sus ved hvert sceneskifte.
  const fx3d = sfxOn && timeline.poly ? new Sfx3d(polySfx(timeline), SR) : null;
  const whoosh = sfxOn && !fx3d ? sfxWhoosh(SR, 0.9) : null;
  const whooshAt = whoosh ? timeline.scenes.slice(1).map((s) => Math.round((s.start - 0.45) * SR)) : [];
  const impact = sfxOn && timeline.intro ? sfxImpact(SR) : null;
  const impactAt = Math.round(0.25 * SR);

  const BLOCK = SR * 10;
  const fd = fs.openSync(wavFile, 'w');
  try {
    fs.writeSync(fd, wavHeader(total));
    let next = 0; // neste klipp som ikke er lagt inn ennå
    const active = [];
    let wi = 0; // neste whoosh
    for (let b0 = 0; b0 < total; b0 += BLOCK) {
      ctx?.check();
      const n = Math.min(BLOCK, total - b0);
      const b1 = b0 + n;
      // Stemme
      while (next < list.length && list[next].at < b1) {
        for (let k = next; k < Math.min(list.length, next + 6); k++) want(k);
        const c = list[next++];
        c.pcm = await want(next - 1);
        c.job = null;
        active.push(c);
      }
      const voice = new Float32Array(n);
      for (const c of active) {
        const from = Math.max(b0, c.at);
        const to = Math.min(b1, c.at + c.pcm.length);
        for (let i = from; i < to; i++) voice[i - b0] += c.pcm[i - c.at] * vGain;
      }
      for (let k = active.length - 1; k >= 0; k--) {
        if (active[k].at + active[k].pcm.length <= b1) {
          active[k].pcm = null; // frigjør minnet
          active.splice(k, 1);
        }
      }

      const L = new Float32Array(n);
      const R = new Float32Array(n);
      const mL = music ? new Float32Array(n) : null;
      const mR = music ? new Float32Array(n) : null;
      if (music) music.read(b0, n, mL, mR);
      const bL = layer ? new Float32Array(n) : null;
      const bR = layer ? new Float32Array(n) : null;
      const fx = layer ? new Float32Array(n) : null;
      if (layer) {
        await layer.prepare(b0, b1);
        layer.read(b0, n, bL, bR, fx);
      }
      // Musikk og stemningslyd med ducking (dempes når stemmen snakker)
      for (let i = 0; i < n; i++) {
        const a = Math.abs(voice[i]);
        env += (a > env ? att : rel) * (a - env);
        const talking = env > 0.02;
        let l = voice[i];
        let r = voice[i];
        if (music) {
          duck += smooth * ((talking ? lo : hi) - duck);
          l += mL[i] * duck;
          r += mR[i] * duck;
        }
        if (layer) {
          ambDuck += smooth * ((talking ? 0.5 : 1) - ambDuck);
          const fxg = fx[i] * fxLevel * (0.5 + 0.5 * ambDuck);
          l += bL[i] * bedLevel * ambDuck + fxg;
          r += bR[i] * bedLevel * ambDuck + fxg;
        }
        L[i] = l;
        R[i] = r;
      }
      // Lydeffekter
      if (whoosh) {
        while (wi < whooshAt.length && whooshAt[wi] + whoosh.L.length <= b0) wi++;
        for (let k = wi; k < whooshAt.length && whooshAt[k] < b1; k++) {
          const at = whooshAt[k];
          const from = Math.max(b0, at, 0);
          const to = Math.min(b1, at + whoosh.L.length);
          for (let i = from; i < to; i++) {
            L[i - b0] += whoosh.L[i - at] * 0.16;
            R[i - b0] += whoosh.R[i - at] * 0.16;
          }
        }
      }
      if (impact && impactAt < b1 && impactAt + impact.length > b0) {
        const from = Math.max(b0, impactAt);
        const to = Math.min(b1, impactAt + impact.length);
        for (let i = from; i < to; i++) {
          L[i - b0] += impact[i - impactAt] * 0.35;
          R[i - b0] += impact[i - impactAt] * 0.35;
        }
      }
      if (fx3d) fx3d.add(L, R, b0, n);
      // Myk limiter og 16-bit
      const out = new Int16Array(n * 2);
      for (let i = 0, o = 0; i < n; i++) {
        out[o++] = Math.round(Math.max(-1, Math.min(1, softLimit(L[i]))) * 32767);
        out[o++] = Math.round(Math.max(-1, Math.min(1, softLimit(R[i]))) * 32767);
      }
      fs.writeSync(fd, Buffer.from(out.buffer, out.byteOffset, out.byteLength));
      onProgress?.((b1 / total) * 0.6);
    }
  } finally {
    fs.closeSync(fd);
  }

  // 3) Loudness-normalisering (to pass) og AAC
  ctx?.log('Normaliserer lydnivå for YouTube (-14 LUFS) …');
  const dur = timeline.duration;
  const pass = (from, to) => (sec) => onProgress?.(from + (to - from) * Math.min(1, sec / Math.max(1, dur)));
  let filter = 'loudnorm=I=-14:TP=-1.5:LRA=11';
  try {
    const { stderr } = await runFfmpeg(['-i', wavFile, '-af', `${filter}:print_format=json`, '-f', 'null', '-'], { ctx, onProgress: pass(0.6, 0.8) });
    const j = JSON.parse(stderr.slice(stderr.lastIndexOf('{'), stderr.lastIndexOf('}') + 1));
    if (j.input_i && Number.isFinite(Number(j.input_i)) && Number(j.input_i) > -70) {
      filter += `:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
    }
  } catch (e) {
    if (e?.cancelled) throw e;
    ctx?.log(`Loudness-måling hoppet over: ${e.message}`);
  }
  await runFfmpeg(['-i', wavFile, '-af', filter, '-ar', String(SR), '-c:a', 'aac', '-b:a', '192k', outFile], { ctx, onProgress: pass(0.8, 1) });
  return { duration: timeline.duration };
}
