// Tale (TTS). Standard: Microsoft Edge sine gratis nevrale stemmer (krever internett),
// med tidsstempel per ord. Reserve: Windows' innebygde stemme (offline, estimerte tider).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import { CACHE_DIR } from '../config.js';
import { hash } from '../store.js';

const escapeXml = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

const pct = (n) => `${n >= 0 ? '+' : ''}${Math.round(n)}%`;
const hz = (n) => `${n >= 0 ? '+' : ''}${Math.round(n)}Hz`;

// Rydder tekst før opplesning (fjerner markdown, emoji osv.)
export function cleanForSpeech(text) {
  return String(text || '')
    .replace(/\*\*|__|[*_#`>]/g, '')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function edgeOnce({ text, voice, rate = 0, pitch = 0 }) {
  const tts = new MsEdgeTTS({ connectionTimeoutMs: 15000, synthesisTimeoutMs: 60000 });
  try {
    await tts.setMetadata(voice, OUTPUT_FORMAT.AUDIO_24KHZ_96KBITRATE_MONO_MP3, { wordBoundaryEnabled: true });
    const { audioStream, metadataStream } = tts.toStream(escapeXml(text), { rate: pct(rate), pitch: hz(pitch) });
    const audio = [];
    const boundaries = [];
    const metaDone = new Promise((resolve) => {
      if (!metadataStream) return resolve();
      metadataStream.on('data', (d) => {
        try {
          const j = JSON.parse(d.toString());
          for (const m of j.Metadata || []) {
            if (m.Type === 'WordBoundary' && m.Data?.text?.Text) {
              boundaries.push({
                text: m.Data.text.Text,
                start: m.Data.Offset / 1e7,
                end: (m.Data.Offset + m.Data.Duration) / 1e7,
              });
            }
          }
        } catch {
          /* ignorer ufullstendig metadata */
        }
      });
      metadataStream.on('end', resolve);
      metadataStream.on('close', resolve);
      metadataStream.on('error', resolve);
    });
    await new Promise((resolve, reject) => {
      audioStream.on('data', (c) => audio.push(c));
      audioStream.on('end', resolve);
      audioStream.on('error', reject);
    });
    await Promise.race([metaDone, new Promise((r) => setTimeout(r, 2500))]);
    const buf = Buffer.concat(audio);
    if (buf.length < 1000) throw new Error('Tom lyd fra Edge TTS');
    boundaries.sort((a, b) => a.start - b.start);
    return { audio: buf, boundaries };
  } finally {
    try {
      tts.close();
    } catch {
      /* ignorer */
    }
  }
}

// Edge-tjenesten avviser av og til første forsøk på en ny tekst (lukker etter ~3 s uten lyd),
// men lykkes ofte noen sekunder senere. Derfor flere forsøk med økende pauser.
const EDGE_RETRY_DELAYS = [700, 1500, 2500, 3500, 5000, 6500, 8000];

export async function synthEdge(opts, { check, delays = EDGE_RETRY_DELAYS } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= delays.length; attempt++) {
    check?.();
    try {
      return await edgeOnce(opts);
    } catch (e) {
      lastErr = e;
      if (attempt < delays.length) await new Promise((r) => setTimeout(r, delays[attempt] + Math.random() * 400));
    }
  }
  throw new Error(`Edge-stemme feilet: ${lastErr?.message || lastErr}`);
}

// ---------------- Windows offline-stemme (reserve) ----------------

export function synthSapi({ text, outFile, lang = 'en', rate = 0 }) {
  const ps = `
Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$culture = $env:SG_LANG
$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.TwoLetterISOLanguageName -eq $culture } | Select-Object -First 1
if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }
$s.Rate = [int]$env:SG_RATE
$s.SetOutputToWaveFile($env:SG_OUT)
$s.Speak([IO.File]::ReadAllText($env:SG_TEXT, [Text.Encoding]::UTF8))
$s.Dispose()
`;
  const textFile = `${outFile}.txt`;
  fs.writeFileSync(textFile, text, 'utf8');
  const twoLetter = lang === 'no' ? 'nb' : lang;
  return new Promise((resolve, reject) => {
    const p = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], {
      windowsHide: true,
      env: { ...process.env, SG_OUT: outFile, SG_TEXT: textFile, SG_LANG: twoLetter, SG_RATE: String(Math.round(rate / 10)) },
    });
    let err = '';
    p.stderr.on('data', (d) => {
      err += d.toString();
    });
    p.on('error', reject);
    p.on('close', (code) => {
      try {
        fs.unlinkSync(textFile);
      } catch {
        /* ignorer */
      }
      if (code === 0 && fs.existsSync(outFile)) resolve({ boundaries: [] });
      else reject(new Error(`Windows-stemme feilet: ${err.slice(-300)}`));
    });
  });
}

// ---------------- Ord-justering ----------------

const norm = (s) =>
  String(s)
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '');

/**
 * Kobler ordene i originalteksten (med tegnsetting) til tidsstemplene fra TTS.
 * Returnerer [{text, start, end}] i sekunder relativt til lydklippets start.
 */
export function alignWords(text, boundaries, duration) {
  const raw = String(text).split(/\s+/).filter(Boolean);
  // Slå sammen rene tegnsettings-"ord" (— … -) med nabo-ordet
  const tokens = [];
  for (const r of raw) {
    if (!norm(r)) {
      if (tokens.length) tokens[tokens.length - 1].text += ` ${r}`;
      else tokens.push({ text: r, n: '', lead: true });
      continue;
    }
    if (tokens.length && tokens[tokens.length - 1].lead) {
      const lead = tokens.pop();
      tokens.push({ text: `${lead.text} ${r}`, n: norm(r) });
    } else tokens.push({ text: r, n: norm(r) });
  }
  for (const t of tokens) {
    t.start = null;
    t.end = null;
  }

  const B = (boundaries || []).map((b) => ({ ...b, n: norm(b.text) })).filter((b) => b.n);
  let bi = 0;
  for (let ti = 0; ti < tokens.length && bi < B.length; ti++) {
    const tok = tokens[ti];
    if (!tok.n) continue;
    let rem = tok.n;
    let guard = 0;
    while (rem.length && bi < B.length && guard++ < 30) {
      const b = B[bi];
      if (rem.startsWith(b.n)) {
        if (tok.start === null) tok.start = b.start;
        tok.end = b.end;
        rem = rem.slice(b.n.length);
        bi++;
        continue;
      }
      if (b.n.startsWith(rem) && tok.start !== null) {
        tok.end = b.end;
        rem = '';
        bi++;
        break;
      }
      // Ute av takt: finn igjen tråden.
      let tokAhead = -1;
      for (let k = ti + 1; k < Math.min(tokens.length, ti + 5); k++) {
        if (tokens[k].n && tokens[k].n.startsWith(b.n)) {
          tokAhead = k;
          break;
        }
      }
      if (tokAhead >= 0 && tok.start === null) break; // dette ordet ble ikke lest separat
      let bAhead = -1;
      for (let k = bi + 1; k < Math.min(B.length, bi + 5); k++) {
        if (rem.startsWith(B[k].n)) {
          bAhead = k;
          break;
        }
      }
      if (bAhead >= 0) {
        bi = bAhead;
        continue;
      }
      if (tok.start === null) tok.start = b.start;
      tok.end = b.end;
      bi++;
      rem = '';
    }
  }

  const timed = tokens.filter((t) => t.start !== null);
  if (!timed.length) return estimateWords(tokens.map((t) => t.text), duration);

  // Fyll inn hull ved interpolasjon
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].start !== null) continue;
    let j = i;
    while (j < tokens.length && tokens[j].start === null) j++;
    const prevEnd = i > 0 ? tokens[i - 1].end : Math.max(0, (tokens[j]?.start ?? duration) - 0.3 * (j - i));
    const nextStart = j < tokens.length ? tokens[j].start : Math.max(prevEnd + 0.25 * (j - i), duration - 0.05);
    const span = Math.max(0.05 * (j - i), nextStart - prevEnd);
    const weights = tokens.slice(i, j).map((t) => Math.max(1, t.text.length));
    const total = weights.reduce((a, b) => a + b, 0);
    let acc = prevEnd;
    for (let k = i; k < j; k++) {
      const d = (span * weights[k - i]) / total;
      tokens[k].start = acc;
      tokens[k].end = acc + d;
      acc += d;
    }
    i = j - 1;
  }
  // Monotont og minst 60 ms per ord
  let last = 0;
  for (const t of tokens) {
    t.start = Math.max(t.start, last);
    t.end = Math.max(t.end, t.start + 0.06);
    last = t.start;
  }
  return tokens.map((t) => ({ text: t.text, start: round3(t.start), end: round3(t.end) }));
}

const round3 = (x) => Math.round(x * 1000) / 1000;

/** Estimerer ordtider når TTS ikke gir tidsstempler. */
export function estimateWords(words, duration) {
  const list = words.map((w) => (typeof w === 'string' ? w : w.text));
  const weight = (w) => Math.max(2, w.length) + (/[.!?…]$/.test(w) ? 6 : /[,;:—–]$/.test(w) ? 3 : 0);
  const weights = list.map(weight);
  const total = weights.reduce((a, b) => a + b, 0) || 1;
  const lead = Math.min(0.15, duration * 0.05);
  const span = Math.max(0.1, duration - lead - 0.1);
  let acc = lead;
  return list.map((text, i) => {
    const d = (span * weights[i]) / total;
    const w = { text, start: round3(acc), end: round3(acc + d * 0.85) };
    acc += d;
    return w;
  });
}

// ---------------- Forhåndsvisning av stemmer ----------------

const SAMPLES = {
  en: 'What if everything you knew about the world was about to change? Let me tell you a story.',
  no: 'Hva om alt du visste om verden var i ferd med å forandre seg? La meg fortelle deg en historie.',
  sv: 'Tänk om allt du visste om världen skulle förändras? Låt mig berätta en historia.',
  da: 'Hvad nu hvis alt, du vidste om verden, var ved at ændre sig? Lad mig fortælle dig en historie.',
  de: 'Was wäre, wenn sich alles, was du über die Welt weißt, gleich ändern würde? Lass mich dir eine Geschichte erzählen.',
  es: '¿Y si todo lo que sabías sobre el mundo estuviera a punto de cambiar? Déjame contarte una historia.',
  fr: 'Et si tout ce que vous saviez sur le monde était sur le point de changer ? Laissez-moi vous raconter une histoire.',
};

export async function voicePreview(voice, rate = 0, lang = 'en') {
  const dir = path.join(CACHE_DIR, 'voices');
  fs.mkdirSync(dir, { recursive: true });
  const text = SAMPLES[lang] || SAMPLES.en;
  const file = path.join(dir, `${hash(voice, rate, text)}.mp3`);
  if (!fs.existsSync(file)) {
    const { audio } = await synthEdge({ text, voice, rate });
    fs.writeFileSync(file, audio);
  }
  return file;
}

let voiceListCache = null;
export async function listEdgeVoices() {
  if (voiceListCache) return voiceListCache;
  const tts = new MsEdgeTTS();
  try {
    const v = await tts.getVoices();
    voiceListCache = v.map((x) => ({ id: x.ShortName, locale: x.Locale, gender: x.Gender, name: x.FriendlyName }));
  } finally {
    try {
      tts.close();
    } catch {
      /* ignorer */
    }
  }
  return voiceListCache;
}
