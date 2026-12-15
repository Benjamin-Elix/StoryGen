// Naturlige stemmer som kjører på din egen PC: Kokoro-82M (Apache-2.0) med ONNX Runtime, uten Python og uten
// skjermkort. Modellen (ca. 350 MB) lastes ned én gang til mappen voices\ første gang den trengs.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../config.js';
import { hash01 } from '../../public/shared/rng.js';
import { localVoice, DELIVERY } from '../../public/shared/voices.js';

const DIR = process.env.STORYGEN_VOICES ? path.resolve(process.env.STORYGEN_VOICES) : path.join(ROOT, 'voices');
const BASE = 'https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/';
const FILES = [
  { name: 'kokoro-v1.0.onnx', size: 325532387 },
  { name: 'voices-v1.0.bin', size: 28214398 },
];
export const KOKORO_SR = 24000;
const FRAME = 600; // lydprøver per varighetsenhet i modellen (25 ms)
const DUR = '/encoder/Clip_output_0'; // lengden på hver lyd (fonem), gir nøyaktig tid per ord
const MAX_TOKENS = 480;

const VOCAB = new Map(Object.entries({ ';': 1, ':': 2, ',': 3, '.': 4, '!': 5, '?': 6, '—': 9, '…': 10, '"': 11, '(': 12, ')': 13, '“': 14, '”': 15, ' ': 16, A: 24, I: 25, O: 31, Q: 33, S: 35, T: 36, W: 39, Y: 41, ᵊ: 42, a: 43, b: 44, c: 45, d: 46, e: 47, f: 48, h: 50, i: 51, j: 52, k: 53, l: 54, m: 55, n: 56, o: 57, p: 58, q: 59, r: 60, s: 61, t: 62, u: 63, v: 64, w: 65, x: 66, y: 67, z: 68, ɑ: 69, ɐ: 70, ɒ: 71, æ: 72, β: 75, ɔ: 76, ɕ: 77, ç: 78, ɖ: 80, ð: 81, ʤ: 82, ə: 83, ɚ: 85, ɛ: 86, ɜ: 87, ɟ: 90, ɡ: 92, ɥ: 99, ɨ: 101, ɪ: 102, ʝ: 103, ɯ: 110, ɰ: 111, ŋ: 112, ɳ: 113, ɲ: 114, ɴ: 115, ø: 116, ɸ: 118, θ: 119, œ: 120, ɹ: 123, ɾ: 125, ɻ: 126, ʁ: 128, ɽ: 129, ʂ: 130, ʃ: 131, ʈ: 132, ʧ: 133, ʊ: 135, ʋ: 136, ʌ: 138, ɣ: 139, ɤ: 140, χ: 142, ʎ: 143, ʒ: 147, ʔ: 148, 'ˈ': 156, 'ˌ': 157, 'ː': 158, 'ʰ': 162, 'ʲ': 164, ᵻ: 177 }));

const fileOf = (f) => path.join(DIR, f.name);
const sizeOf = (f) => {
  try {
    return fs.statSync(fileOf(f)).size;
  } catch {
    return 0;
  }
};

/** Er stemmene lastet ned? */
export const kokoroInstalled = () => FILES.every((f) => sizeOf(f) === f.size);

let downloading = null;
/** Laster ned modellen hvis den mangler. Avbrutte nedlastinger fortsetter der de stoppet. */
export function ensureKokoro(ctx) {
  if (kokoroInstalled()) return Promise.resolve();
  if (!downloading) {
    downloading = download(ctx).finally(() => {
      downloading = null;
    });
  }
  return downloading;
}

async function download(ctx) {
  fs.mkdirSync(DIR, { recursive: true });
  const total = FILES.reduce((a, f) => a + f.size, 0);
  ctx?.log?.('Laster ned de naturlige stemmene (ca. 350 MB, bare første gang) …');
  let before = 0;
  for (const f of FILES) {
    if (sizeOf(f) === f.size) {
      before += f.size;
      continue;
    }
    const part = `${fileOf(f)}.part`;
    let have = fs.existsSync(part) ? fs.statSync(part).size : 0;
    if (have > f.size) have = 0;
    if (have < f.size) {
      const res = await fetch(BASE + f.name, { headers: have ? { Range: `bytes=${have}-` } : {} });
      if (!res.ok) throw new Error(`Kunne ikke laste ned stemmene (HTTP ${res.status})`);
      if (have && res.status !== 206) have = 0;
      const fd = fs.openSync(part, have ? 'a' : 'w');
      try {
        for await (const chunk of res.body) {
          ctx?.check?.();
          fs.writeSync(fd, chunk);
          have += chunk.length;
          ctx?.progress?.(undefined, 'Laster ned naturlige stemmer …', `${Math.round(((before + have) / total) * 100)} % av 350 MB (bare første gang)`);
        }
      } finally {
        fs.closeSync(fd);
      }
    }
    if (have !== f.size) throw new Error('Nedlastingen av stemmene ble avbrutt – prøv igjen, så fortsetter den der den slapp.');
    fs.renameSync(part, fileOf(f));
    before += f.size;
  }
  ctx?.log?.('De naturlige stemmene er klare.');
}

// ------------------------------------------------------------------ modellen

const F0 = '/encoder/Squeeze_output_0'; // tonekurven (Hz)
const NRG = '/encoder/Squeeze_1_output_0'; // styrken
/**
 * Legger til to ting i ONNX-filen (protobuf: samme felt to ganger slås sammen):
 * «lengden på hver lyd» som ekstra utdata, og fire tall inn som former setningsmelodien og trykket:
 *   tone = f0k · tone^f0r   styrke = styrke · nk + nb
 * f0r > 1 gir større utslag (sinne, iver), f0r < 1 flatere (sorg, ro). Selve stemmeklangen røres ikke.
 */
function withControls(buf) {
  const varint = (n) => {
    const out = [];
    while (n > 127) {
      out.push((n & 127) | 128);
      n >>>= 7;
    }
    out.push(n);
    return Buffer.from(out);
  };
  const field = (no, body) => Buffer.concat([varint((no << 3) | 2), varint(body.length), body]);
  const type = field(2, field(1, Buffer.from([0x08, 0x01]))); // tensor(float)
  const info = Buffer.concat([field(1, Buffer.from(DUR)), type]);
  // Noden som lager tonekurven, får et nytt navn på utdata, og våre noder lager det gamle navnet av det.
  const S = (no, s) => field(no, Buffer.from(s));
  const rename = (out, node) => {
    const at = buf.indexOf(Buffer.concat([S(2, out), S(3, node)]));
    if (at < 0) throw new Error('Ukjent versjon av stemmemodellen');
    buf[at + 2 + out.length - 1] = 0x78; // …_output_0 → …_output_x
    return `${out.slice(0, -1)}x`;
  };
  const f = rename(F0, '/encoder/Squeeze');
  const e = rename(NRG, '/encoder/Squeeze_1');
  const node = (op, ins, out) => field(1, Buffer.concat([...ins.map((i) => S(1, i)), S(2, out), S(3, `sg_${out}`), S(4, op)]));
  const shape = field(2, field(1, Buffer.from([0x08, 0x01])));
  const scalar = (name) => field(11, Buffer.concat([S(1, name), field(2, field(1, Buffer.concat([Buffer.from([0x08, 0x01]), shape])))]));
  const graph = Buffer.concat([
    node('Relu', [f], 'sg_f0'), node('Pow', ['sg_f0', 'f0r'], 'sg_f1'), node('Mul', ['sg_f1', 'f0k'], F0),
    node('Mul', [e, 'nk'], 'sg_n1'), node('Add', ['sg_n1', 'nb'], NRG),
    ...['f0r', 'f0k', 'nk', 'nb'].map(scalar), field(12, info),
  ]);
  return Buffer.concat([buf, field(7, graph)]);
}

/** Leser stemmefilen (npz: ukomprimert zip med npy-filer). */
function readVoices(buf) {
  const out = new Map();
  let p = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const n = buf.readUInt16LE(p + 10);
  p = buf.readUInt32LE(p + 16);
  for (let i = 0; i < n; i++) {
    const nameLen = buf.readUInt16LE(p + 28);
    const skip = buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    const at = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen).replace(/\.npy$/, '');
    const method = buf.readUInt16LE(p + 10);
    if (method === 0) {
      const data = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
      const head = data + (buf[data + 6] === 1 ? 10 + buf.readUInt16LE(data + 8) : 12 + buf.readUInt32LE(data + 8));
      const ab = new ArrayBuffer(510 * 256 * 4);
      buf.copy(Buffer.from(ab), 0, head, head + ab.byteLength);
      out.set(name, new Float32Array(ab));
    }
    p += 46 + nameLen + skip;
  }
  return out;
}

let engine = null;
async function load() {
  if (!engine) {
    engine = (async () => {
      const ort = (await import('onnxruntime-node')).default;
      const { phonemize } = await import('phonemizer');
      const session = await ort.InferenceSession.create(withControls(fs.readFileSync(fileOf(FILES[0]))), { graphOptimizationLevel: 'all', logSeverityLevel: 3 });
      return { ort, phonemize, session, voices: readVoices(fs.readFileSync(fileOf(FILES[1]))) };
    })();
    engine.catch(() => {
      engine = null;
    });
  }
  return engine;
}

// ------------------------------------------------------------------ tekst → lyder

// eSpeak-lyder → lydene modellen er trent på.
const COMMON = [[/ʔˌ?n̩/g, 'tᵊn'], [/ʔ/g, 't'], [/aɪ/g, 'I'], [/aʊ/g, 'W'], [/dʒ/g, 'ʤ'], [/eɪ/g, 'A'], [/tʃ/g, 'ʧ'], [/ɔɪ/g, 'Y'], [/əl(?=$|\s|[^\p{L}])/gu, 'ᵊl'], [/ʲ/g, ''], [/ɚ/g, 'əɹ'], [/r/g, 'ɹ'], [/[xç]/g, 'k'], [/ɐ/g, 'ə'], [/ɬ/g, 'l'], [/̃/g, ''], [/g/g, 'ɡ']];
const US = [[/oʊ/g, 'O'], [/ɜːɹ?/g, 'ɜɹ'], [/ɪə/g, 'iə'], [/ː/g, ''], [/ɾ/g, 'T']];
const GB = [[/eə/g, 'ɛː'], [/iə/g, 'ɪə'], [/əʊ/g, 'Q']];
const toModel = (s, gb) => {
  for (const [a, b] of [...COMMON, ...(gb ? GB : US)]) s = s.replace(a, b);
  return s.replace(/(\S)̩/g, 'ᵊ$1').replace(/[ˈˌ]+(?=[ˈˌ])/g, '');
};

const PUNCT = /[;:,.!?—…]/;

/** Deler teksten i fraser ved tegnsetting og gjør dem om til lyder. Returnerer [{ word (nummer) | null, p }]. */
async function toPhonemes(E, words, gb) {
  const lang = gb ? 'en-gb' : 'en-us';
  const out = [];
  let i = 0;
  while (i < words.length) {
    const from = i;
    while (i < words.length - 1 && !/[;:,.!?—…–]["'”’)]*$/.test(words[i])) i++;
    i++;
    const part = words.slice(from, i);
    const clean = part.map((w) => w.replace(/[“”"()[\]*_]/g, '').replace(/[’‘]/g, "'").replace(/[;:,.!?—…–]+$/g, '').trim());
    const say = clean.filter(Boolean);
    let ph = [];
    if (say.length) {
      const joined = (await E.phonemize(say.join(' '), lang)).join(' ').trim().split(/\s+/);
      const solo = [];
      for (const w of say) solo.push((await E.phonemize(w, lang)).join(' ').trim());
      const counts = solo.map((s) => s.split(/\s+/).length);
      const total = counts.reduce((a, b) => a + b, 0);
      if (joined.length === total) {
        let k = 0;
        ph = counts.map((c) => joined.slice(k, (k += c)).join(' '));
      } else if (joined.length < total) {
        // eSpeak slår noen småord sammen («of the»): finn skillene ut fra lengden på hvert ord alene.
        const len = (s) => s.replace(/[ˈˌː\s]/g, '').length || 1;
        let k = 0;
        for (let q = 0; q < solo.length; q++) {
          const left = solo.length - q;
          const room = joined.length - k;
          if (room <= 0) ph.push('');
          else if (room >= left) {
            const c = Math.min(counts[q], room - left + 1);
            ph.push(joined.slice(k, (k += c)).join(' '));
          } else {
            // Dette og neste ord deler én lydgruppe.
            const g = joined[k++];
            const a = len(solo[q]);
            const b = len(solo[q + 1] || '');
            const cut = Math.max(1, Math.round((g.length * a) / (a + b)));
            ph.push(g.slice(0, cut), g.slice(cut));
            q++;
          }
        }
      } else ph = solo;
    }
    let k = 0;
    part.forEach((w, q) => {
      const tail = w.match(/[;:,.!?—…–]+(?=["'”’)]*$)/)?.[0] || '';
      const p = clean[q] ? toModel(ph[k++] || '', gb) : '';
      out.push({ word: from + q, p });
      if (tail) out.push({ word: null, p: tail.includes('…') || tail.startsWith('..') ? '…' : tail.includes('?') ? '?' : tail.includes('!') ? '!' : PUNCT.test(tail[0]) ? tail[0] : '—' });
      if (from + q < words.length - 1) out.push({ word: null, p: ' ' });
    });
  }
  return out;
}

// ------------------------------------------------------------------ tale

let queue = Promise.resolve();

/**
 * Leser opp en tekst. Returnerer { pcm (Float32Array, 24 kHz), duration, words: [{ text, start, end }] }.
 * `rate` er tempoet i prosent, som for nettstemmene. Kjøringene tas én om gangen (modellen bruker alle kjernene).
 */
export function speak(opts) {
  const run = queue.then(() => speakNow(opts));
  queue = run.catch(() => {});
  return run;
}

async function speakNow({ text, voice, rate = 0, pitch = 0, mood = 'neutral', check }) {
  const spec = localVoice(voice);
  if (!spec) throw new Error(`Ukjent stemme: ${voice}`);
  const E = await load();
  check?.();
  const raw = String(text).split(/\s+/).filter(Boolean);
  const words = [];
  for (const w of raw) {
    // Frittstående tegn («–», «...») hører til ordet foran.
    if (!/[\p{L}\p{N}]/u.test(w) && words.length) words[words.length - 1] += ` ${w}`;
    else words.push(w);
  }
  if (!words.length) throw new Error('Ingen tekst å lese');
  const units = await toPhonemes(E, words.map((w) => w.replace(/\s+/g, '')), spec.gb);
  // Setningene leses hver for seg når teksten er lang (modellen er best på 1–3 setninger om gangen).
  const chunks = [[]];
  let n = 0;
  for (const u of units) {
    const len = [...u.p].length;
    const cur = chunks[chunks.length - 1];
    const prev = cur[cur.length - 1];
    if (cur.length && ((n > 170 && prev && /[.!?…]/.test(prev.p)) || (n > 330 && prev && /[,;:—]/.test(prev.p)) || n + len > MAX_TOKENS - 20)) {
      chunks.push([]);
      n = 0;
      if (u.p === ' ') continue;
    }
    chunks[chunks.length - 1].push(u);
    n += len;
  }
  const style = (len) => {
    const s = new Float32Array(256);
    const at = Math.min(509, Math.max(0, len)) * 256;
    for (const [name, k] of Object.entries(spec.mix)) {
      const v = E.voices.get(name);
      if (!v) throw new Error(`Mangler grunnstemmen ${name}`);
      for (let i = 0; i < 256; i++) s[i] += v[at + i] * k;
    }
    return s;
  };
  const D = DELIVERY[mood] || DELIVERY.neutral;
  const speed = Math.max(0.6, Math.min(1.7, spec.speed * D.speed * (1 + rate / 100)));
  // Tonekurven: en fast grunntone for stemmen, og større eller mindre utslag rundt den.
  const hz = spec.gender === 'female' ? 195 : 135;
  const f0r = D.range;
  const f0k = hz ** (1 - f0r) * spec.tone * D.tone * (1 + pitch / 150);
  const pieces = [];
  const times = words.map(() => null);
  let offset = 0; // i prøver etter tonehøyde-endringen
  for (const [ci, ch] of chunks.entries()) {
    check?.();
    const ids = [0];
    const owner = [null];
    const sign = [''];
    for (const u of ch) for (const c of u.p) {
      const id = VOCAB.get(c);
      if (id === undefined) continue;
      ids.push(id);
      owner.push(u.word);
      sign.push(c);
    }
    ids.push(0);
    owner.push(null);
    if (ids.length < 3) continue;
    const { ort, session } = E;
    const res = await session.run({
      tokens: new ort.Tensor('int64', BigInt64Array.from(ids.map(BigInt)), [1, ids.length]),
      style: new ort.Tensor('float32', style(ids.length - 2), [1, 256]),
      speed: new ort.Tensor('float32', Float32Array.from([speed]), [1]),
      f0r: new ort.Tensor('float32', [f0r], [1]), f0k: new ort.Tensor('float32', [f0k], [1]), nk: new ort.Tensor('float32', [D.force], [1]), nb: new ort.Tensor('float32', [0], [1]),
    });
    let pcm = res.audio.data;
    const dur = res[DUR]?.data;
    // Klipp stillheten i endene, men behold litt luft.
    let a = 0;
    let b = pcm.length;
    while (a < b && Math.abs(pcm[a]) < 0.004) a++;
    while (b > a && Math.abs(pcm[b - 1]) < 0.004) b--;
    a = Math.max(0, a - 900);
    b = Math.min(pcm.length, b + 1500);
    if (dur) {
      let f = 0;
      for (let i = 0; i < ids.length; i++) {
        const s0 = f;
        f += dur[i];
        const w = owner[i];
        if (w === null) continue;
        const t0 = (offset + s0 * FRAME - a) / KOKORO_SR;
        const t1 = (offset + f * FRAME - a) / KOKORO_SR;
        if (!times[w]) times[w] = [t0, t1];
        else times[w][1] = t1;
      }
    }
    pcm = pcm.slice(a, b);
    // Pust: litt ekstra stillhet etter hver setning, der lyden er svakest. Lengden varierer, som når folk snakker.
    if (dur) {
      let f = 0;
      const rests = [];
      for (let i = 0; i < ids.length - 2; i++) {
        const mid = (f + dur[i] * 0.6) * FRAME - a;
        f += dur[i];
        const rest = { '.': 0.2, '!': 0.16, '?': 0.22, '…': 0.38, '—': 0.12, ';': 0.12, ':': 0.12 }[sign[i]];
        if (rest) rests.push([mid, rest * D.pause * (0.8 + 0.4 * hash01(i + text.length * 7))]);
      }
      const out = breathe(pcm, rests);
      pcm = out.pcm;
      for (const t of times) if (t && t[1] > offset / KOKORO_SR) { t[0] = out.map(t[0] * KOKORO_SR - offset) / KOKORO_SR + offset / KOKORO_SR; t[1] = out.map(t[1] * KOKORO_SR - offset) / KOKORO_SR + offset / KOKORO_SR; }
    }
    pieces.push(pcm);
    offset += pcm.length;
    if (ci < chunks.length - 1) {
      const gap = new Float32Array(Math.round(KOKORO_SR * 0.24 * D.pause));
      pieces.push(gap);
      offset += gap.length;
    }
  }
  const pcm = new Float32Array(offset);
  let at = 0;
  for (const p of pieces) {
    pcm.set(p, at);
    at += p.length;
  }
  polish(pcm);
  level(pcm);
  const duration = offset / KOKORO_SR;
  let last = 0;
  const out = words.map((w, i) => {
    const t = times[i] || [last, last + 0.12];
    const start = Math.max(last, Math.min(duration - 0.06, t[0]));
    const end = Math.min(duration, Math.max(start + 0.06, t[1]));
    last = start;
    return { text: w, start: r3(start), end: r3(end) };
  });
  return { pcm, duration, words: out };
}

const r3 = (x) => Math.round(x * 1000) / 1000;

/** Samme lydstyrke på alle stemmene (−20 dB i snitt der det snakkes), uten at toppene klipper. */
function level(pcm) {
  const N = 1200;
  const e = [];
  let peak = 0;
  for (let i = 0; i + N <= pcm.length; i += N) {
    let s = 0;
    for (let j = i; j < i + N; j++) {
      s += pcm[j] * pcm[j];
      const v = Math.abs(pcm[j]);
      if (v > peak) peak = v;
    }
    e.push(s / N);
  }
  const top = Math.max(0, ...e);
  const on = e.filter((x) => x > top * 0.01);
  if (!on.length) return;
  const rms = Math.sqrt(on.reduce((a, b) => a + b, 0) / on.length);
  const g = Math.min(0.1 / rms, 0.92 / peak);
  for (let i = 0; i < pcm.length; i++) pcm[i] *= g;
}

/** Setter inn stillhet ved rests = [[sted, sekunder]], i det svakeste punktet i nærheten. map(x) gir det nye stedet. */
function breathe(x, rests) {
  const cuts = [];
  const W = 240;
  for (const [mid, sec] of rests) {
    let best = -1;
    let low = Infinity;
    for (let p = Math.max(W, Math.round(mid - 3400)); p < Math.min(x.length - W, mid + 3400); p += 120) {
      let e = 0;
      for (let i = p - W; i < p + W; i += 2) e += x[i] * x[i];
      e *= 1 + Math.abs(p - mid) / 9000;
      if (e < low) { low = e; best = p; }
    }
    if (best > 0 && low < 0.02 && (!cuts.length || best > cuts[cuts.length - 1][0] + 1200)) cuts.push([best, Math.round(sec * KOKORO_SR)]);
  }
  const y = new Float32Array(x.length + cuts.reduce((a, c) => a + c[1], 0));
  let from = 0;
  let at = 0;
  for (const [p, n] of cuts) { y.set(x.subarray(from, p), at); at += p - from + n; from = p; }
  y.set(x.subarray(from), at);
  return { pcm: y, map: (q) => q + cuts.reduce((a, c) => a + (q > c[0] ? c[1] : 0), 0) };
}

/** Studiolyd: litt varme, litt nærvær, og en rolig kompressor så stemmen ligger jevnt foran musikken. */
function polish(x) {
  const sr = KOKORO_SR;
  const run = ([b0, b1, b2, a1, a2]) => { let z1 = 0; let z2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i]; const y = b0 * v + z1; z1 = b1 * v - a1 * y + z2; z2 = b2 * v - a2 * y; x[i] = y; } };
  const peak = (f, q, db) => { const A = 10 ** (db / 40); const w = (2 * Math.PI * f) / sr; const al = Math.sin(w) / (2 * q); const c = Math.cos(w); const a0 = 1 + al / A; return [(1 + al * A) / a0, (-2 * c) / a0, (1 - al * A) / a0, (-2 * c) / a0, (1 - al / A) / a0]; };
  const high = (f) => { const w = (2 * Math.PI * f) / sr; const al = Math.sin(w) / 1.414; const c = Math.cos(w); const a0 = 1 + al; return [(1 + c) / 2 / a0, -(1 + c) / a0, (1 + c) / 2 / a0, (-2 * c) / a0, (1 - al) / a0]; };
  for (const f of [high(62), peak(190, 0.8, 1.6), peak(420, 1.1, -1.4), peak(3400, 0.9, 1.6), peak(7200, 1.4, -1.2)]) run(f);
  let env = 0;
  const at = 1 - Math.exp(-1 / (0.006 * sr));
  const re = 1 - Math.exp(-1 / (0.14 * sr));
  for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); env += (v > env ? at : re) * (v - env); if (env > 0.12) x[i] *= (0.12 / env) ** 0.35; }
}

/**
 * Rommet rundt stemmen: noen få tidlige refleksjoner og en kort hale. size 0 = helt tørt studio, 1 = stor sal.
 * Uten dette står stemmen utenfor bildet og låter kunstig.
 */
export function room(x, size = 0.15, wet = 0.1) {
  const sr = KOKORO_SR;
  const n = x.length + Math.round(sr * (0.1 + 0.5 * size));
  const y = new Float32Array(n);
  y.set(x);
  for (const [ms, g] of [[7, 0.5], [11.5, -0.42], [17, 0.36], [23.5, 0.3], [31, -0.24], [43, 0.2]]) {
    const d = Math.round((ms * (0.6 + 1.8 * size) * sr) / 1000);
    let lp = 0;
    for (let i = 0; i < x.length; i++) { lp += 0.45 * (x[i] - lp); y[i + d] += lp * g * wet; }
  }
  if (size > 0.08) for (const ms of [29.7, 37.1, 41.1, 43.7]) {
    const d = Math.round((ms * sr) / 1000);
    const buf = new Float32Array(d);
    const fb = 0.35 + 0.45 * size;
    let lp = 0;
    for (let i = 0, j = 0; i < n; i++) { const v = buf[j]; lp += 0.4 * (v - lp); buf[j] = (i < x.length ? x[i] : 0) + lp * fb; y[i] += v * wet * 0.3; if (++j === d) j = 0; }
  }
  return y.subarray(0, n);
}

/** Skriver mono 16-bits WAV. */
export function writeMonoWav(file, pcm, sr = KOKORO_SR) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + pcm.length * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
}
