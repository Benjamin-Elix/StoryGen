// Bilder til scenene. Leverandører:
//   local        – eget NVIDIA-skjermkort (gpu/server.py, DreamShaper XL Lightning). Raskest og best.
//   pollinations – gratis på nett (uten nøkkel: 1 bilde per ~45 sek). Med nøkkel: raskere.
//   procedural   – generert abstrakt landskapskunst (offline, umiddelbart).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createCanvas } from '@napi-rs/canvas';
import { GPU_DIR } from '../config.js';
import { mulberry32 } from '../../public/shared/rng.js';
import { getTheme } from '../../public/shared/themes.js';

const GPU_PORT = Number(process.env.STORYGEN_GPU_PORT || 7861);
const GPU_URL = `http://127.0.0.1:${GPU_PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ------------------------------------------------------------------ lokal GPU

let gpuProc = null;
const gpuLog = [];

export function gpuPython() {
  const win = path.join(GPU_DIR, '.venv', 'Scripts', 'python.exe');
  const nix = path.join(GPU_DIR, '.venv', 'bin', 'python');
  if (fs.existsSync(win)) return win;
  if (fs.existsSync(nix)) return nix;
  return null;
}

export function gpuInstalled() {
  return Boolean(gpuPython());
}

export async function gpuHealth() {
  try {
    const r = await fetch(`${GPU_URL}/health`, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

export function gpuStatus() {
  return { installed: gpuInstalled(), running: Boolean(gpuProc && gpuProc.exitCode === null), log: gpuLog.slice(-12) };
}

export function startGpuProcess() {
  if (gpuProc && gpuProc.exitCode === null) return;
  const py = gpuPython();
  if (!py) throw new Error('Lokal GPU er ikke installert (kjør install-gpu.bat).');
  gpuProc = spawn(py, [path.join(GPU_DIR, 'server.py')], {
    cwd: GPU_DIR,
    windowsHide: true,
    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUNBUFFERED: '1', STORYGEN_GPU_PORT: String(GPU_PORT) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  // Les linje for linje (data kan komme i biter midt i en linje).
  const lineReader = () => {
    let rest = '';
    return (d) => {
      rest += d.toString();
      const lines = rest.split(/\r?\n|\r/);
      rest = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim() || /FutureWarning|deprecate\(|kept in float32|it\/s\]|Loading (weights|pipeline)/.test(line)) continue;
        gpuLog.push(line.slice(0, 300));
        if (gpuLog.length > 200) gpuLog.shift();
        if (line.startsWith('[gpu]')) console.log(line);
      }
    };
  };
  gpuProc.stdout.on('data', lineReader());
  gpuProc.stderr.on('data', lineReader());
  gpuProc.on('exit', (code) => {
    gpuLog.push(`GPU-serveren avsluttet (kode ${code})`);
  });
}

export function stopGpu() {
  if (gpuProc && gpuProc.exitCode === null) {
    try {
      gpuProc.kill();
    } catch {
      /* ignorer */
    }
  }
}

process.on('exit', stopGpu);

export async function ensureGpu(ctx, timeoutMs = 20 * 60 * 1000) {
  let h = await gpuHealth();
  if (h?.ready) return true;
  if (!h) {
    if (!gpuInstalled()) return false;
    ctx?.log('Starter lokal bildegenerator på skjermkortet …');
    startGpuProcess();
  }
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    ctx?.check();
    await sleep(1500);
    h = await gpuHealth();
    if (h?.ready) {
      ctx?.log(`Lokal GPU klar (${h.device || 'NVIDIA'}).`);
      return true;
    }
    if (h?.error) throw new Error(`Lokal GPU: ${h.error}`);
    if (gpuProc && gpuProc.exitCode !== null) throw new Error(`GPU-serveren stoppet: ${gpuLog.slice(-3).join(' | ')}`);
    const secs = Math.round((Date.now() - t0) / 1000);
    ctx?.progress(undefined, undefined, h ? `Lokal GPU laster bildemodellen … (${secs} s)` : `Starter lokal GPU … (${secs} s)`);
  }
  throw new Error('Lokal GPU startet ikke i tide');
}

// ------------------------------------------------------------------ dybdekart

/**
 * Sørger for at GPU-serveren svarer (uten å vente på at bildemodellen er ferdig lastet –
 * dybdemodellen er liten og lastes for seg). Returnerer false hvis lokal GPU ikke kan brukes.
 */
export async function ensureGpuServer(ctx, settings, timeoutMs = 3 * 60 * 1000) {
  const h = await gpuHealth();
  if (h && 'depth' in h && 'sound' in h) return true;
  if (h) {
    // En eldre GPU-server (fra før dybdekart/lyd kom) kjører fortsatt. Er det vår egen, startes den på nytt.
    if (!(gpuProc && gpuProc.exitCode === null)) {
      ctx?.log('GPU-serveren som kjører, er en eldre versjon (uten dybdekart eller lyd). Start StoryGen på nytt for å få alt med.');
      return 'depth' in h;
    }
    ctx?.log('Starter GPU-serveren på nytt (ny versjon med dybdekart og lyd) …');
    const proc = gpuProc;
    const exited = new Promise((resolve) => proc.once('exit', resolve));
    stopGpu();
    await Promise.race([exited, sleep(15000)]);
    for (let i = 0; i < 20 && (await gpuHealth()); i++) await sleep(500);
  }
  if (!gpuInstalled() || (settings?.autoStartGpu === false && !h)) return false;
  ctx?.log('Starter lokal GPU for dybdekart …');
  startGpuProcess();
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    ctx?.check();
    await sleep(1000);
    if (await gpuHealth()) return true;
    if (gpuProc && gpuProc.exitCode !== null) throw new Error(`GPU-serveren stoppet: ${gpuLog.slice(-3).join(' | ')}`);
  }
  throw new Error('GPU-serveren startet ikke i tide');
}

/** Lager dybdekart (PNG i gråtoner, lyst = nært) for et bilde med lokal GPU. */
export async function depthMap({ file, outFile, ctx }) {
  ctx?.check();
  const res = await fetch(`${GPU_URL}/depth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: fs.readFileSync(file),
    signal: AbortSignal.timeout(180000),
  });
  if (res.status === 404) throw new Error('GPU-serveren er en eldre versjon uten dybdekart – start den på nytt (Innstillinger → Lokal GPU)');
  if (!res.ok) throw new Error(`Lokal GPU svarte ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 100) throw new Error('tomt dybdekart');
  fs.writeFileSync(outFile, buf);
}

// ------------------------------------------------------------------ lyd (MOSS-SoundEffect på lokal GPU)

/** Er lydmodellen installert her (GPU-miljøet og lydkoden finnes)? Sjekker bare filer, så det går raskt. */
export function soundInstalled() {
  return gpuInstalled() && fs.existsSync(path.join(GPU_DIR, 'moss_soundeffect_v2', 'pipeline_moss_soundeffect.py'));
}

/**
 * Sørger for at lydmodellen er lastet i GPU-serveren (startes ved behov; første gang lastes ca. 11 GB ned).
 * Bildemodellen tas ut av skjermkortminnet så lenge – den lastes inn igjen av seg selv når neste bilde lages.
 * Returnerer false hvis lyd ikke kan lages her.
 */
export async function ensureSoundModel(ctx, settings, timeoutMs = 60 * 60 * 1000) {
  if (!(await ensureGpuServer(ctx, settings))) return false;
  let h = await gpuHealth();
  if (!h || !('sound' in h)) return false;
  if (!h.sound.installed) {
    ctx?.log('Lydmodellen er ikke installert – kjør install-gpu.bat på nytt for å få stemningslyd og lydeffekter.');
    return false;
  }
  if (h.sound.loaded) return true;
  const res = await fetch(`${GPU_URL}/sound/load`, { method: 'POST', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Lokal GPU svarte ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    ctx?.check();
    await sleep(1500);
    h = await gpuHealth();
    if (!h) throw new Error('GPU-serveren svarer ikke');
    const st = h.sound || {};
    if (st.loaded) {
      ctx?.log(`Lydmodellen er klar (${Math.round((Date.now() - t0) / 1000)} s).`);
      return true;
    }
    if (st.stage === 'error') throw new Error(`Lydmodellen: ${st.error}`);
    if (gpuProc && gpuProc.exitCode !== null) throw new Error(`GPU-serveren stoppet: ${gpuLog.slice(-3).join(' | ')}`);
    const secs = Math.round((Date.now() - t0) / 1000);
    const what =
      st.stage === 'downloading'
        ? 'Laster ned lydmodellen (ca. 11 GB, bare første gang)'
        : st.stage === 'loading'
          ? 'Laster lydmodellen inn på skjermkortet'
          : 'Venter på skjermkortet';
    ctx?.progress(undefined, undefined, `${what} … (${secs} s)`);
  }
  throw new Error('Lydmodellen ble ikke klar i tide');
}

/** Lager én lyd med lokal GPU og lagrer den som WAV (48 kHz mono). */
export async function generateSound({ prompt, seconds, seed = 0, steps = 40, negative = '', outFile, ctx }) {
  ctx?.check();
  const abort = new AbortController();
  ctx?.onCancel?.(() => abort.abort());
  const res = await fetch(`${GPU_URL}/sound`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, seconds, seed, steps, negative }),
    // Første lyd kan måtte vente på at lydmodellen lastes inn igjen.
    signal: AbortSignal.any([abort.signal, AbortSignal.timeout(10 * 60 * 1000)]),
  });
  if (!res.ok) throw new Error(`Lokal GPU svarte ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 1000) throw new Error('tom lyd');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, buf);
}

// SDXL leser bare ~77 tokens per prompt – kort ned så stilbeskrivelsen ikke kuttes bort.
export function trimPrompt(subject, style, maxWords = 58) {
  const s = String(subject).split(/\s+/).filter(Boolean);
  const st = String(style || '').split(/\s+/).filter(Boolean);
  const styleWords = Math.min(st.length, 16);
  const subjWords = Math.max(20, maxWords - styleWords);
  const subj = s.slice(0, subjWords).join(' ').replace(/[,.;:\s]+$/, '');
  return st.length ? `${subj}, ${st.slice(0, styleWords).join(' ')}` : subj;
}

async function localImage({ prompt, negative, width, height, seed, hires = 1, ctx }) {
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    ctx?.check();
    try {
      const res = await fetch(`${GPU_URL}/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        // hires: bildet forstørres og modellen tegner inn ekte detaljer (skarpere bakgrunner).
        body: JSON.stringify({ prompt, negative, width, height, seed, steps: 6, guidance: 2.0, ...(hires > 1 ? { hires } : {}) }),
        signal: AbortSignal.timeout(attempt === 0 ? 150000 : 240000),
      });
      if (!res.ok) throw new Error(`Lokal GPU svarte ${res.status}: ${(await res.text()).slice(0, 200)}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (e) {
      lastErr = e;
      ctx?.log(`Lokal GPU brukte for lang tid (${e.message}). Er skjermkortminnet fullt? Lukk gjerne spill/opptaksprogrammer. Prøver igjen …`);
      const h = await gpuHealth();
      if (!h) throw new Error('GPU-serveren svarer ikke');
    }
  }
  throw lastErr;
}

// ------------------------------------------------------------------ Pollinations

let lastPollinations = 0;
const ANON_GAP_MS = 46000;

async function pollinationsImage({ prompt, width, height, seed, key, ctx }) {
  const enc = encodeURIComponent(prompt.slice(0, 900));
  for (let attempt = 0; attempt < 8; attempt++) {
    ctx?.check();
    if (!key) {
      const wait = lastPollinations + ANON_GAP_MS - Date.now();
      if (wait > 0) await waitWithStatus(wait, ctx);
    }
    lastPollinations = Date.now();
    const url = key
      ? `https://gen.pollinations.ai/image/${enc}?width=${width}&height=${height}&seed=${seed}&nologo=true&key=${encodeURIComponent(key)}`
      : `https://image.pollinations.ai/prompt/${enc}?width=${width}&height=${height}&seed=${seed}&nologo=true`;
    let res;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(150000) });
    } catch (e) {
      ctx?.log(`Bilde-nettverksfeil: ${e.message}`);
      await sleep(4000);
      continue;
    }
    const type = res.headers.get('content-type') || '';
    if (res.ok && type.startsWith('image/')) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > 5000) return buf;
    }
    const body = await res.text().catch(() => '');
    const m = /retry after (\d+)/i.exec(body);
    const retry = m ? Number(m[1]) * 1000 + 1500 : res.status === 402 || res.status === 429 ? ANON_GAP_MS : 5000;
    if (key && (res.status === 401 || res.status === 403)) {
      ctx?.log('Pollinations-nøkkelen ble avvist – bruker gratisvarianten.');
      key = '';
      continue;
    }
    ctx?.log(`Gratis bildetjeneste: HTTP ${res.status} – prøver igjen om ${Math.round(retry / 1000)} s`);
    lastPollinations = Date.now() + retry - ANON_GAP_MS;
    await waitWithStatus(retry, ctx);
  }
  throw new Error('Gratis bildetjeneste svarte ikke');
}

async function waitWithStatus(ms, ctx) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    ctx?.check();
    const left = Math.ceil((end - Date.now()) / 1000);
    ctx?.progress(undefined, undefined, `Gratis bildekø: venter ${left} s (tips: lokal GPU er mye raskere)`);
    await sleep(Math.min(1000, end - Date.now()));
  }
}

// ------------------------------------------------------------------ prosedyrisk kunst

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function proceduralImage({ width, height, seed, themeId }) {
  const th = getTheme(themeId);
  const c = createCanvas(width, height);
  const g = c.getContext('2d');
  const r = mulberry32(seed);
  const [c1, c2] = th.bg;
  const acc = hexToRgb(th.accent);
  const sky = g.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, c1);
  sky.addColorStop(0.65, c2);
  sky.addColorStop(1, `rgb(${acc.map((v) => Math.round(v * 0.55)).join(',')})`);
  g.fillStyle = sky;
  g.fillRect(0, 0, width, height);
  // Stjerner
  for (let i = 0; i < 180; i++) {
    g.fillStyle = `rgba(255,255,255,${(r() * 0.7).toFixed(2)})`;
    const s = r() * 2.2;
    g.fillRect(r() * width, r() * height * 0.6, s, s);
  }
  // Sol / måne
  const sx = width * (0.2 + r() * 0.6);
  const sy = height * (0.2 + r() * 0.25);
  const sr = Math.min(width, height) * (0.06 + r() * 0.08);
  const glow = g.createRadialGradient(sx, sy, 0, sx, sy, sr * 5);
  glow.addColorStop(0, `rgba(${acc.join(',')},0.55)`);
  glow.addColorStop(1, `rgba(${acc.join(',')},0)`);
  g.fillStyle = glow;
  g.fillRect(0, 0, width, height);
  g.fillStyle = `rgba(${acc.map((v) => Math.min(255, v + 60)).join(',')},0.95)`;
  g.beginPath();
  g.arc(sx, sy, sr, 0, Math.PI * 2);
  g.fill();
  // Fjellag
  const layers = 4;
  for (let l = 0; l < layers; l++) {
    const base = height * (0.5 + l * 0.12);
    const dark = 0.75 - l * 0.17;
    g.fillStyle = `rgba(${Math.round(acc[0] * 0.12 * dark)},${Math.round(acc[1] * 0.12 * dark)},${Math.round(acc[2] * 0.15 * dark + 10)},${(0.55 + l * 0.15).toFixed(2)})`;
    g.beginPath();
    g.moveTo(0, height);
    let y = base;
    const step = width / 60;
    const amp = height * (0.12 - l * 0.02);
    const f1 = 1 + r() * 3;
    const f2 = 4 + r() * 6;
    const ph = r() * 10;
    for (let x = 0; x <= width + step; x += step) {
      const u = x / width;
      y = base - amp * (0.6 * Math.sin(u * f1 * Math.PI + ph) + 0.3 * Math.sin(u * f2 * Math.PI + ph * 2) + 0.1 * (r() - 0.5));
      g.lineTo(x, y);
    }
    g.lineTo(width, height);
    g.closePath();
    g.fill();
    // tåke mellom lagene
    const fog = g.createLinearGradient(0, base - amp, 0, base + height * 0.1);
    fog.addColorStop(0, 'rgba(255,255,255,0)');
    fog.addColorStop(1, `rgba(255,255,255,${(0.05 + 0.02 * l).toFixed(3)})`);
    g.fillStyle = fog;
    g.fillRect(0, base - amp, width, height * 0.25);
  }
  return c.toBuffer('image/jpeg', 92);
}

// ------------------------------------------------------------------ hoved

export async function resolveImageProvider(pref, settings, ctx) {
  const want = pref && pref !== 'auto' ? pref : settings.imageProvider || 'auto';
  if (want === 'procedural') return 'procedural';
  if (want === 'pollinations') return 'pollinations';
  // auto eller local
  if (gpuInstalled() || (await gpuHealth())) {
    try {
      if (settings.autoStartGpu !== false || want === 'local' || (await gpuHealth())) {
        if (await ensureGpu(ctx)) return 'local';
      }
    } catch (e) {
      ctx?.log(`Lokal GPU feilet: ${e.message}`);
      if (want === 'local') throw e;
    }
  } else if (want === 'local') {
    throw new Error('Lokal GPU er ikke installert. Kjør install-gpu.bat i StoryGen-mappen først.');
  }
  return 'pollinations';
}

export function imageSize(provider, format) {
  const portrait = format === 'shorts';
  if (provider === 'local') return portrait ? [768, 1344] : [1344, 768];
  if (provider === 'pollinations') return portrait ? [720, 1280] : [1280, 720];
  return portrait ? [1080, 1920] : [1920, 1080];
}

const NEGATIVE =
  'text, watermark, logo, signature, caption, subtitles, letters, words, blurry, lowres, jpeg artifacts, deformed, disfigured, bad anatomy, extra fingers, extra limbs, mutated hands, ugly, duplicate, cropped, frame, border, nsfw';

/**
 * Lager ett bilde og lagrer det. Returnerer { provider, crop }.
 * negative: det bildet ikke skal inneholde (bare lokal GPU; tegnefilm-bakgrunner skal være uten folk).
 */
export async function generateImage({ provider, subject, style, negative = NEGATIVE, format, seed, outFile, settings, themeId, ctx }) {
  const [w, h] = imageSize(provider, format);
  let buf;
  let crop = { x: 0, y: 0, w: 1, h: 1 };
  let used = provider;
  try {
    if (provider === 'local') {
      buf = await localImage({ prompt: trimPrompt(subject, style), negative, width: w, height: h, seed, hires: settings?.sharpImages === false ? 1 : 1.5, ctx });
    } else if (provider === 'pollinations') {
      const prompt = `${String(subject).replace(/[.\s]+$/, '')}, ${style}`;
      buf = await pollinationsImage({ prompt, width: w, height: h, seed, key: settings.pollinationsKey, ctx });
      // Skjær bort logoen nederst i høyre hjørne.
      crop = { x: 0.02, y: 0, w: 0.96, h: 0.925 };
    }
  } catch (e) {
    if (e?.cancelled) throw e;
    ctx?.log(`Bilde feilet (${provider}): ${e.message} – bruker generert kunst i stedet.`);
    buf = null;
  }
  if (!buf) {
    used = 'procedural';
    const [pw, ph] = imageSize('procedural', format);
    buf = proceduralImage({ width: pw, height: ph, seed, themeId });
    crop = { x: 0, y: 0, w: 1, h: 1 };
  }
  fs.writeFileSync(outFile, buf);
  return { provider: used, crop };
}
