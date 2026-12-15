// Prosedyrisk bakgrunnsmusikk – komponeres på nytt for hver video, så den er 100 % original
// og trygg å bruke på YouTube (ingen opphavsrett-krav).
// Lyden lages med enkle synth-teknikker: bølgetabeller, filtre, klokker, trommer og romklang.

import { mulberry32 } from '../../public/shared/rng.js';

const TS = 4096; // bølgetabell-størrelse

function makeTable(partials) {
  const t = new Float32Array(TS + 1);
  let max = 0;
  for (let i = 0; i < TS; i++) {
    let v = 0;
    for (const [h, a] of partials) v += a * Math.sin((2 * Math.PI * h * i) / TS);
    t[i] = v;
    max = Math.max(max, Math.abs(v));
  }
  for (let i = 0; i < TS; i++) t[i] /= max || 1;
  t[TS] = t[0];
  return t;
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
const TABLES = {
  saw: makeTable(range(1, 40).map((h) => [h, 1 / h])),
  saw16: makeTable(range(1, 16).map((h) => [h, 1 / h])),
  warm: makeTable([
    [1, 1],
    [2, 0.42],
    [3, 0.22],
    [4, 0.12],
    [5, 0.07],
    [6, 0.04],
    [7, 0.025],
  ]),
  hollow: makeTable([
    [1, 1],
    [3, 0.33],
    [5, 0.18],
    [7, 0.1],
    [9, 0.06],
  ]),
  sine: makeTable([[1, 1]]),
};
const SINE = TABLES.sine;

const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Akkorder (halvtoner relativt til grunntonen i tonearten)
const CHORDS = {
  i: [0, 3, 7],
  III: [3, 7, 10],
  iv: [5, 8, 12],
  v: [7, 10, 14],
  VI: [-4, 0, 3],
  VII: [-2, 2, 5],
  bII: [1, 5, 8],
  bVI: [-4, 0, 3],
  I: [0, 4, 7],
  ii: [2, 5, 9],
  IV: [5, 9, 12],
  V: [7, 11, 14],
  vi: [-3, 0, 4],
  Imaj7: [0, 4, 7, 11],
  IVmaj7: [5, 9, 12, 16],
  vi7: [-3, 0, 4, 7],
  iadd9: [0, 3, 7, 14],
};
const ROOT = { i: 0, III: 3, iv: 5, v: 7, VI: -4, VII: -2, bII: 1, bVI: -4, I: 0, ii: 2, IV: 5, V: 7, vi: -3, Imaj7: 0, IVmaj7: 5, vi7: -3, iadd9: 0 };

export const MOODS = {
  mystery: { label: 'Mystisk', bpm: 68, key: 57, prog: ['i', 'VI', 'III', 'VII'], bars: 2, pad: ['warm', 1100], bass: 'sustain', arp: 'bells', drums: null },
  epic: { label: 'Episk', bpm: 84, key: 50, prog: ['i', 'VI', 'III', 'VII'], bars: 1, pad: ['saw', 1500], bass: 'sustain', arp: 'ostinato', drums: 'taiko' },
  tension: { label: 'Spenning', bpm: 64, key: 52, prog: ['i', 'i', 'VI', 'v'], bars: 2, pad: ['hollow', 850], bass: 'pulse8', arp: 'bells', drums: 'heartbeat' },
  space: { label: 'Verdensrom', bpm: 60, key: 48, prog: ['Imaj7', 'IVmaj7', 'vi7', 'IVmaj7'], bars: 2, pad: ['warm', 1700], bass: 'sustain', arp: 'bells', drums: null, shimmer: true },
  curious: { label: 'Nysgjerrig', bpm: 100, key: 55, prog: ['I', 'V', 'vi', 'IV'], bars: 1, pad: ['warm', 1300], bass: 'pulse4', arp: 'pluck8', drums: 'light' },
  dark: { label: 'Mørk / skrekk', bpm: 50, key: 45, prog: ['i', 'bII', 'i', 'bVI'], bars: 2, pad: ['hollow', 650], bass: 'drone', arp: 'eerie', drums: 'heartbeat' },
  upbeat: { label: 'Energisk', bpm: 112, key: 52, prog: ['I', 'V', 'vi', 'IV'], bars: 1, pad: ['warm', 1900], bass: 'pulse8', arp: 'pluck8', drums: 'pop' },
  calm: { label: 'Rolig', bpm: 72, key: 53, prog: ['I', 'V', 'vi', 'IV'], bars: 2, pad: ['warm', 1150], bass: 'sustain', arp: 'pluckSparse', drums: null },
  inspire: { label: 'Inspirerende', bpm: 88, key: 48, prog: ['vi', 'IV', 'I', 'V'], bars: 1, pad: ['warm', 1550], bass: 'pulse4', arp: 'pluck8', drums: 'build' },
  whimsical: { label: 'Eventyrlig', bpm: 104, key: 60, prog: ['I', 'vi', 'IV', 'V'], bars: 1, pad: ['warm', 1250], bass: 'pizz', arp: 'musicbox', drums: null },
  synth: { label: 'Synthwave', bpm: 100, key: 45, prog: ['i', 'VI', 'III', 'VII'], bars: 1, pad: ['saw', 1400], bass: 'pulse8', arp: 'saw16', drums: 'synthwave' },
};

export const MOOD_LIST = Object.entries(MOODS).map(([id, m]) => ({ id, label: m.label }));

// ------------------------------------------------------------------ instrumenter

function addTone(bus, o) {
  const { L, R, S, sr } = bus;
  const start = Math.floor(o.t * sr);
  if (start >= L.length) return;
  const att = Math.max(1, Math.floor((o.a ?? 0.01) * sr));
  const sus = Math.max(att, Math.floor(o.dur * sr));
  const rel = Math.max(1, Math.floor((o.r ?? 0.3) * sr));
  const len = sus + rel;
  const dets = o.det || [0];
  const tab = TABLES[o.tab || 'warm'];
  const send = o.send ?? 0.3;
  const vib = o.vib || 0;
  for (let v = 0; v < dets.length; v++) {
    const pan = clamp((o.pan ?? 0) + (dets.length > 1 ? (v / (dets.length - 1) - 0.5) * (o.spread ?? 0.7) : 0), -1, 1);
    const gl = Math.cos(((pan + 1) * Math.PI) / 4);
    const gr = Math.sin(((pan + 1) * Math.PI) / 4);
    const baseInc = (o.f * Math.pow(2, dets[v] / 1200) * TS) / sr;
    let ph = bus.rand() * TS;
    let l1 = 0;
    let l2 = 0;
    let a = 1 - Math.exp((-2 * Math.PI * (o.cut || 2000)) / sr);
    const amp = o.amp / Math.sqrt(dets.length);
    for (let i = 0; i < len; i++) {
      const n = start + i;
      if (n >= L.length) break;
      if (o.cutEnd !== undefined && (i & 31) === 0) {
        const fc = o.cutEnd + (o.cut - o.cutEnd) * Math.exp(-i / sr / (o.cutTime || 0.15));
        a = 1 - Math.exp((-2 * Math.PI * fc) / sr);
      }
      let env;
      if (i < att) env = i / att;
      else if (i < sus) env = o.decay ? Math.exp(-(i - att) / sr / o.decay) : 1;
      else {
        const x = (i - sus) / rel;
        env = (o.decay ? Math.exp(-(sus - att) / sr / o.decay) : 1) * (1 - x) * (1 - x);
      }
      const ip = ph | 0;
      const fr = ph - ip;
      const s = tab[ip] + (tab[ip + 1] - tab[ip]) * fr;
      ph += vib ? baseInc * (1 + vib * Math.sin((2 * Math.PI * 5.2 * i) / sr)) : baseInc;
      if (ph >= TS) ph -= TS;
      l1 += a * (s - l1);
      l2 += a * (l1 - l2);
      const out = l2 * env * amp;
      L[n] += out * gl;
      R[n] += out * gr;
      S[n] += out * send;
    }
  }
}

function addBell(bus, { t, f, amp, decay = 2, pan = 0, send = 0.6 }) {
  const { L, R, S, sr } = bus;
  const start = Math.floor(t * sr);
  const partials = [
    [1, 1, 1],
    [2, 0.4, 0.55],
    [2.76, 0.28, 0.38],
    [5.4, 0.1, 0.2],
  ];
  const len = Math.floor(decay * 4 * sr);
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  for (const [ratio, pa, dm] of partials) {
    const fr = f * ratio;
    if (fr > sr / 2.2) continue;
    const inc = (fr * TS) / sr;
    let ph = 0;
    const k = 1 / (decay * dm * sr);
    for (let i = 0; i < len; i++) {
      const n = start + i;
      if (n >= L.length) break;
      const env = Math.exp(-i * k) * (i < 200 ? i / 200 : 1);
      if (env < 0.0005) break;
      const ip = ph | 0;
      const s = SINE[ip] + (SINE[ip + 1] - SINE[ip]) * (ph - ip);
      ph += inc;
      if (ph >= TS) ph -= TS;
      const out = s * env * amp * pa;
      L[n] += out * gl;
      R[n] += out * gr;
      S[n] += out * send;
    }
  }
}

function addKick(bus, t, amp, { low = 45, high = 150, decay = 0.16, send = 0.08 } = {}) {
  const { L, R, S, sr } = bus;
  const start = Math.floor(t * sr);
  const len = Math.floor(0.5 * sr);
  let ph = 0;
  for (let i = 0; i < len; i++) {
    const n = start + i;
    if (n >= L.length) break;
    const tt = i / sr;
    const f = low + (high - low) * Math.exp(-tt / 0.035);
    ph += (2 * Math.PI * f) / sr;
    const s = Math.sin(ph) * Math.exp(-tt / decay) + (bus.rand() - 0.5) * 0.4 * Math.exp(-tt / 0.003);
    const out = s * amp;
    L[n] += out;
    R[n] += out;
    S[n] += out * send;
  }
}

function addNoiseHit(bus, t, amp, { decay = 0.12, tone = 0, toneDecay = 0.08, hp = 0.6, lp = 0.5, pan = 0, send = 0.25, len = 0.5 }) {
  const { L, R, S, sr } = bus;
  const start = Math.floor(t * sr);
  const N = Math.floor(len * sr);
  const gl = Math.cos(((pan + 1) * Math.PI) / 4);
  const gr = Math.sin(((pan + 1) * Math.PI) / 4);
  let prev = 0;
  let lpv = 0;
  let ph = 0;
  for (let i = 0; i < N; i++) {
    const n = start + i;
    if (n >= L.length) break;
    const tt = i / sr;
    const w = bus.rand() * 2 - 1;
    const h = w - prev * hp;
    prev = w;
    lpv += lp * (h - lpv);
    let s = lpv * Math.exp(-tt / decay);
    if (tone) {
      ph += (2 * Math.PI * tone) / sr;
      s += Math.sin(ph) * Math.exp(-tt / toneDecay) * 0.6;
    }
    const out = s * amp;
    L[n] += out * gl;
    R[n] += out * gr;
    S[n] += out * send;
  }
}

// ------------------------------------------------------------------ romklang (Freeverb-variant)

export function reverb(input, sr, { room = 0.84, damp = 0.28 } = {}) {
  const scale = sr / 44100;
  const combs = [1116, 1188, 1277, 1356, 1422, 1491];
  const aps = [556, 441, 341];
  const make = (spread) => ({
    c: combs.map((d) => ({ buf: new Float32Array(Math.floor((d + spread) * scale)), i: 0, f: 0 })),
    a: aps.map((d) => ({ buf: new Float32Array(Math.floor((d + spread) * scale)), i: 0 })),
  });
  const chans = [make(0), make(23)];
  const outs = [new Float32Array(input.length), new Float32Array(input.length)];
  for (let ch = 0; ch < 2; ch++) {
    const { c, a } = chans[ch];
    const out = outs[ch];
    for (let n = 0; n < input.length; n++) {
      const x = input[n] * 0.12;
      let acc = 0;
      for (let k = 0; k < c.length; k++) {
        const cb = c[k];
        const y = cb.buf[cb.i];
        cb.f = y * (1 - damp) + cb.f * damp;
        cb.buf[cb.i] = x + cb.f * room;
        if (++cb.i >= cb.buf.length) cb.i = 0;
        acc += y;
      }
      for (let k = 0; k < a.length; k++) {
        const ap = a[k];
        const b = ap.buf[ap.i];
        const y = -acc + b;
        ap.buf[ap.i] = acc + b * 0.5;
        if (++ap.i >= ap.buf.length) ap.i = 0;
        acc = y;
      }
      out[n] = acc;
    }
  }
  return outs;
}

// ------------------------------------------------------------------ komponist

function intensityAt(p, short) {
  if (short) return p < 0.12 ? 0 : p < 0.3 ? 1 : p < 0.94 ? 2 : 1;
  if (p < 0.08) return 0;
  if (p < 0.33) return 1;
  if (p < 0.68) return 2;
  if (p < 0.76) return 1;
  if (p < 0.95) return 2;
  return 1;
}

/**
 * Lager musikk. Returnerer { left, right, sampleRate } (Float32Array).
 */
export function generateMusic({ mood = 'calm', duration = 60, sampleRate = 44100, seed = 1 } = {}) {
  const M = MOODS[mood] || MOODS.calm;
  const sr = sampleRate;
  const total = Math.ceil((duration + 1) * sr);
  const bus = {
    L: new Float32Array(total),
    R: new Float32Array(total),
    S: new Float32Array(total),
    sr,
    rand: mulberry32(seed),
  };
  const rnd = bus.rand;
  const beat = 60 / M.bpm;
  const bar = beat * 4;
  const chordDur = bar * M.bars;
  const nChords = Math.ceil(duration / chordDur) + 1;
  const key = M.key;
  const short = duration < 75;
  // litt variasjon i progresjonen
  const prog = rnd() < 0.3 ? [...M.prog.slice(2), ...M.prog.slice(0, 2)] : M.prog;
  const [padTab, padCut] = M.pad;

  for (let c = 0; c < nChords; c++) {
    const t0 = c * chordDur;
    if (t0 > duration) break;
    const name = prog[c % prog.length];
    const chord = CHORDS[name];
    const root = ROOT[name];
    const p = t0 / duration;
    const inten = intensityAt(p, short);

    // Pute (pad)
    for (const off of chord) {
      addTone(bus, {
        t: t0,
        dur: chordDur,
        f: midiHz(key + off),
        tab: padTab,
        amp: 0.085,
        a: Math.min(1.4, chordDur * 0.35),
        r: Math.min(1.8, chordDur * 0.5),
        det: [-8, 7],
        spread: 0.9,
        cut: padCut * (0.8 + 0.25 * inten),
        send: 0.55,
      });
    }
    if (inten >= 1) {
      addTone(bus, {
        t: t0,
        dur: chordDur,
        f: midiHz(key + chord[chord.length - 1] + 12),
        tab: padTab,
        amp: 0.035,
        a: chordDur * 0.4,
        r: 1.5,
        det: [-5, 6],
        cut: padCut * 1.2,
        send: 0.6,
      });
    }
    if (M.shimmer) {
      for (const off of chord.slice(0, 3)) {
        addTone(bus, { t: t0, dur: chordDur, f: midiHz(key + off + 24), tab: 'sine', amp: 0.018, a: chordDur * 0.5, r: 2, det: [-3, 4], send: 0.9, cut: 6000, vib: 0.002 });
      }
    }

    // Bass
    const bf = midiHz(key - 12 + root);
    if (M.bass === 'sustain' && inten >= 1) {
      addTone(bus, { t: t0, dur: chordDur * 0.97, f: bf, tab: 'warm', amp: 0.16, a: 0.08, r: 0.6, cut: 380, send: 0.1 });
    } else if (M.bass === 'drone' && c === 0) {
      addTone(bus, { t: 0, dur: duration, f: midiHz(key - 12), tab: 'warm', amp: 0.13, a: 4, r: 3, cut: 260, det: [-4, 4], send: 0.25 });
      addTone(bus, { t: 0, dur: duration, f: midiHz(key - 24), tab: 'sine', amp: 0.12, a: 5, r: 3, cut: 200, send: 0.1 });
    } else if ((M.bass === 'pulse8' || M.bass === 'pulse4') && inten >= 1) {
      const step = M.bass === 'pulse8' ? beat / 2 : beat;
      for (let k = 0; k * step < chordDur - 0.01; k++) {
        addTone(bus, { t: t0 + k * step, dur: step * 0.55, f: bf, tab: 'saw16', amp: 0.11, a: 0.004, r: 0.08, cut: 700, cutEnd: 260, cutTime: 0.09, send: 0.06 });
      }
    } else if (M.bass === 'pizz' && inten >= 1) {
      for (let k = 0; k * beat < chordDur - 0.01; k++) {
        const off = k % 2 === 0 ? 0 : 7;
        addTone(bus, { t: t0 + k * beat, dur: 0.12, f: midiHz(key - 12 + root + off), tab: 'warm', amp: 0.14, a: 0.003, r: 0.25, cut: 1200, cutEnd: 300, cutTime: 0.08, send: 0.15 });
      }
    }

    // Melodiske figurer
    const tones = chord.map((o) => key + o);
    if (inten >= 1) {
      if (M.arp === 'pluck8' || M.arp === 'pluckSparse' || M.arp === 'ostinato' || M.arp === 'saw16') {
        const step = M.arp === 'saw16' ? beat / 4 : M.arp === 'pluckSparse' ? beat : beat / 2;
        const pattern = M.arp === 'ostinato' ? [0, 0, 2, 0, 1, 0, 2, 1] : [0, 1, 2, 1, 0, 2, 1, 2];
        const oct = M.arp === 'ostinato' ? 0 : 12;
        for (let k = 0; k * step < chordDur - 0.01; k++) {
          const idx = pattern[k % pattern.length] % tones.length;
          const up = M.arp === 'saw16' && k % 4 === 3 ? 12 : 0;
          addTone(bus, {
            t: t0 + k * step,
            dur: step * 0.6,
            f: midiHz(tones[idx] + oct + up),
            tab: M.arp === 'ostinato' || M.arp === 'saw16' ? 'saw16' : 'warm',
            amp: M.arp === 'pluckSparse' ? 0.06 : M.arp === 'saw16' ? 0.045 : 0.055,
            a: 0.003,
            r: 0.22,
            cut: M.arp === 'saw16' ? 3200 : 2600,
            cutEnd: 500,
            cutTime: 0.12,
            pan: (k % 2 ? 0.35 : -0.35) * (M.arp === 'ostinato' ? 0.5 : 1),
            send: 0.35,
          });
        }
      } else if (M.arp === 'bells') {
        for (let b = 0; b < M.bars; b++) {
          if (rnd() < 0.55) {
            const tt = t0 + b * bar + beat * Math.floor(rnd() * 4);
            const f = midiHz(tones[Math.floor(rnd() * tones.length)] + 24);
            addBell(bus, { t: tt, f, amp: 0.05, decay: 2.2, pan: rnd() * 1.2 - 0.6, send: 0.7 });
            addBell(bus, { t: tt + beat * 0.75, f, amp: 0.02, decay: 1.8, pan: -0.4, send: 0.8 });
          }
        }
      } else if (M.arp === 'musicbox') {
        const pattern = [2, 1, 0, 1, 2, 2, 1, 0];
        for (let k = 0; k * (beat / 2) < chordDur - 0.01; k++) {
          if (k % 8 === 7 && rnd() < 0.5) continue;
          const f = midiHz(tones[pattern[k % pattern.length] % tones.length] + 24);
          addBell(bus, { t: t0 + (k * beat) / 2, f, amp: 0.04, decay: 0.55, pan: k % 2 ? 0.3 : -0.3, send: 0.45 });
        }
      } else if (M.arp === 'eerie') {
        if (rnd() < 0.5) {
          const dis = [1, 6, 11, 13][Math.floor(rnd() * 4)];
          addTone(bus, { t: t0 + rnd() * bar, dur: 2.5, f: midiHz(key + 24 + dis), tab: 'sine', amp: 0.035, a: 1.2, r: 1.5, vib: 0.006, cut: 5000, send: 0.9, pan: rnd() - 0.5 });
        }
      }
    }

    // Trommer
    if (M.drums && inten >= 2) {
      for (let b = 0; b < M.bars; b++) {
        const tb = t0 + b * bar;
        if (tb > duration - 1) break;
        switch (M.drums) {
          case 'taiko':
            addKick(bus, tb, 0.42, { low: 55, high: 120, decay: 0.38, send: 0.45 });
            addKick(bus, tb + beat * 2, 0.32, { low: 60, high: 130, decay: 0.32, send: 0.45 });
            if ((c * M.bars + b) % 4 === 3) {
              addKick(bus, tb + beat * 3, 0.25, { low: 70, high: 140, decay: 0.2, send: 0.4 });
              addKick(bus, tb + beat * 3.5, 0.3, { low: 70, high: 140, decay: 0.2, send: 0.4 });
            }
            break;
          case 'heartbeat':
            for (let k = 0; k < 4; k += 2) {
              addKick(bus, tb + beat * k, 0.28, { low: 38, high: 80, decay: 0.12, send: 0.15 });
              addKick(bus, tb + beat * k + 0.26, 0.2, { low: 36, high: 70, decay: 0.12, send: 0.15 });
            }
            break;
          case 'light':
            addKick(bus, tb, 0.26);
            addKick(bus, tb + beat * 2, 0.22);
            for (let k = 0; k < 8; k++) addNoiseHit(bus, tb + (k * beat) / 2, k % 2 ? 0.035 : 0.02, { decay: 0.02, hp: 0.95, lp: 0.9, pan: 0.3, send: 0.05, len: 0.08 });
            break;
          case 'build':
          case 'pop': {
            const full = M.drums === 'pop' || p > 0.55;
            for (let k = 0; k < 4; k++) if (full || k % 2 === 0) addKick(bus, tb + beat * k, 0.3);
            if (full) {
              addNoiseHit(bus, tb + beat, 0.12, { decay: 0.1, tone: 190, hp: 0.7, lp: 0.6, send: 0.25 });
              addNoiseHit(bus, tb + beat * 3, 0.12, { decay: 0.1, tone: 190, hp: 0.7, lp: 0.6, send: 0.25 });
            }
            for (let k = 0; k < 8; k++) if (k % 2) addNoiseHit(bus, tb + (k * beat) / 2, 0.04, { decay: 0.025, hp: 0.95, lp: 0.9, pan: 0.25, send: 0.05, len: 0.08 });
            break;
          }
          case 'synthwave':
            addKick(bus, tb, 0.34);
            addKick(bus, tb + beat * 2, 0.34);
            addNoiseHit(bus, tb + beat, 0.15, { decay: 0.16, tone: 170, hp: 0.6, lp: 0.55, send: 0.6 });
            addNoiseHit(bus, tb + beat * 3, 0.15, { decay: 0.16, tone: 170, hp: 0.6, lp: 0.55, send: 0.6 });
            for (let k = 0; k < 8; k++) addNoiseHit(bus, tb + (k * beat) / 2, 0.03, { decay: 0.02, hp: 0.95, lp: 0.9, pan: -0.2, send: 0.05, len: 0.06 });
            break;
          default:
            break;
        }
      }
    }
  }

  // Romklang og mastering
  const [wl, wr] = reverb(bus.S, sr, { room: 0.86, damp: 0.3 });
  const left = bus.L;
  const right = bus.R;
  let peak = 0;
  for (let n = 0; n < total; n++) {
    left[n] += wl[n] * 0.9;
    right[n] += wr[n] * 0.9;
    peak = Math.max(peak, Math.abs(left[n]), Math.abs(right[n]));
  }
  const fadeIn = Math.floor(1.5 * sr);
  const end = Math.floor(duration * sr);
  const fadeOut = Math.floor(Math.min(3.5, duration * 0.15) * sr);
  const g = peak > 0 ? 0.7 / peak : 1;
  const sat = Math.tanh(1.3);
  for (let n = 0; n < total; n++) {
    let env = 1;
    if (n < fadeIn) env = n / fadeIn;
    if (n > end - fadeOut) env *= clamp((end - n) / fadeOut, 0, 1);
    left[n] = (Math.tanh(left[n] * g * 1.3) / sat) * env * 0.85;
    right[n] = (Math.tanh(right[n] * g * 1.3) / sat) * env * 0.85;
  }
  return { left, right, sampleRate: sr };
}

// ------------------------------------------------------------------ lydeffekter

/** "Whoosh" – overgangslyd (stereo, panorerer fra venstre til høyre). */
export function sfxWhoosh(sr = 44100, dur = 0.9, seed = 7) {
  const n = Math.floor(dur * sr);
  const L = new Float32Array(n);
  const R = new Float32Array(n);
  const rnd = mulberry32(seed);
  let low = 0;
  let band = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const fc = 300 + 2600 * Math.sin(Math.PI * Math.pow(p, 0.8));
    const f = 2 * Math.sin((Math.PI * fc) / sr);
    const q = 0.6;
    const x = rnd() * 2 - 1;
    low += f * band;
    const high = x - low - q * band;
    band += f * high;
    const env = Math.pow(Math.sin(Math.PI * Math.min(1, p * 1.15)), 2);
    const s = band * env * 0.5;
    const pan = -0.8 + 1.6 * p;
    L[i] = s * Math.cos(((pan + 1) * Math.PI) / 4);
    R[i] = s * Math.sin(((pan + 1) * Math.PI) / 4);
  }
  return { L, R };
}

/** Dypt "boom" – til tittelen i starten. */
export function sfxImpact(sr = 44100, seed = 3) {
  const n = Math.floor(2.2 * sr);
  const out = new Float32Array(n);
  const rnd = mulberry32(seed);
  let ph = 0;
  let lp = 0;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = 36 + 40 * Math.exp(-t / 0.12);
    ph += (2 * Math.PI * f) / sr;
    lp += 0.08 * (rnd() * 2 - 1 - lp);
    out[i] = Math.sin(ph) * Math.exp(-t / 0.7) * 0.8 + lp * Math.exp(-t / 0.15) * 1.2;
  }
  return out;
}
