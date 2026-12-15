// Rendrer ferdig MP4: tegner hvert bilde med samme motor som forhåndsvisningen
// (@napi-rs/canvas) og strømmer rå piksler inn i ffmpeg (NVIDIA NVENC eller x264).
//
// Scenebildene lastes inn etter hvert som videoen tegnes (bare noen få er i minnet om gangen).
// Lange videoer (over 15 min) rendres i deler på 5 minutter som settes sammen til slutt.
// Ferdige deler beholdes, så en avbrutt rendering fortsetter der den stoppet.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { Worker } from 'node:worker_threads';
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { FONTS_DIR } from '../config.js';
import { FONTS } from '../../public/shared/fonts.js';
import { VideoRenderer } from '../../public/shared/renderer.js';
import { findFfmpeg, videoEncoderArgs, runFfmpeg } from './ffmpeg.js';
import { CancelledError } from '../jobs.js';
import { hash } from '../store.js';

let fontsReady = false;
export function registerFonts() {
  if (fontsReady) return;
  for (const f of FONTS) {
    const file = path.join(FONTS_DIR, f.file);
    if (fs.existsSync(file)) GlobalFonts.registerFromPath(file, f.family);
  }
  fontsReady = true;
}

export function outputSize(format, resolution = '1080') {
  const portrait = format === 'shorts';
  const short = resolution === '720' ? 720 : 1080;
  const long = resolution === '720' ? 1280 : 1920;
  return portrait ? { width: short, height: long } : { width: long, height: short };
}

// Videoer lenger enn dette rendres i deler (og med lavere bitrate, se ffmpeg.js).
export const LONG_VIDEO_SECS = 15 * 60;
const SEGMENT_SECS = 5 * 60;

/**
 * Scenebildene (og dybdekartene), lastet inn ved behov: bare scenen som vises og naboene ligger i minnet.
 * `list` og `depths` gis til VideoRenderer; kall `prepare(t)` før hvert bilde tegnes.
 */
export class SceneImages {
  constructor(projectDir, timeline, style) {
    this.dir = projectDir;
    this.scenes = timeline.scenes || [];
    this.list = new Array(this.scenes.length).fill(null);
    this.depths = new Array(this.scenes.length).fill(null);
    // Dybdekart trengs bare når dybdeeffekten er på (den følger også kamerabevegelsen; tegnefilm har eget kamera).
    this.useDepth = (style?.depth ?? 1) > 0 && (Boolean(timeline.cartoon) || (style?.motion ?? 1) > 0);
    this.have = new Set();
  }

  _index(t) {
    const sc = this.scenes;
    let lo = 0;
    let hi = sc.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if ((sc[mid].start ?? 0) <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  }

  async prepare(t) {
    const n = this.scenes.length;
    if (!n) return;
    const i = this._index(t);
    const lo = Math.max(0, i - 1);
    const hi = Math.min(n - 1, i + 2);
    for (let k = lo; k <= hi; k++) {
      if (this.have.has(k)) continue;
      this.have.add(k);
      const s = this.scenes[k];
      this.list[k] = s.image ? await loadImage(path.join(this.dir, s.image)).catch(() => null) : null;
      this.depths[k] = this.useDepth && s.depth ? await loadImage(path.join(this.dir, s.depth)).catch(() => null) : null;
    }
    for (const k of this.have) {
      if (k < lo - 1 || k > hi + 1) {
        this.list[k] = null;
        this.depths[k] = null;
        this.have.delete(k);
      }
    }
  }
}

// Antall tråder som tegner bilder samtidig (hovedtråden og ffmpeg trenger også CPU).
export function renderThreads() {
  const env = Number(process.env.STORYGEN_RENDER_THREADS);
  if (Number.isFinite(env) && env >= 1) return Math.min(8, Math.floor(env));
  const cpus = typeof os.availableParallelism === 'function' ? os.availableParallelism() : os.cpus().length;
  return Math.max(1, Math.min(6, cpus - 2));
}

// Én tråd: tegner bildene direkte i hovedtråden.
async function serialSource({ projectDir, timeline, style, width, height, fps }) {
  const imgs = new SceneImages(projectDir, timeline, style);
  const canvas = createCanvas(width, height);
  const g = canvas.getContext('2d');
  const renderer = new VideoRenderer({ width, height, timeline, images: imgs.list, depths: imgs.depths, createCanvas, style });
  return {
    threads: 1,
    async frame(f) {
      await imgs.prepare(f / fps);
      renderer.render(g, f / fps);
      return canvas.data();
    },
    close() {},
  };
}

// Flere tråder: hver arbeidertråd tegner hvert N-te bilde; bildene leveres i riktig rekkefølge.
async function parallelSource({ projectDir, timeline, style, width, height, fps, threads, f0, f1 }) {
  const workers = [];
  const waiting = new Map();
  const arrived = new Map();
  const window = threads * 3;
  let requested = f0;
  let failed = null;
  let closing = false;
  const fail = (err) => {
    if (failed) return;
    failed = err;
    for (const w of waiting.values()) w.reject(err);
    waiting.clear();
  };
  const ready = [];
  for (let i = 0; i < threads; i++) {
    const w = new Worker(new URL('./render-worker.js', import.meta.url), {
      workerData: { projectDir, timeline, style, width, height, fps },
    });
    ready.push(
      new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('arbeidertråd startet ikke')), 90000);
        w.on('message', (m) => {
          if (m.type === 'ready') {
            clearTimeout(timer);
            resolve();
          } else if (m.type === 'frame') {
            const buf = Buffer.from(m.buf);
            const p = waiting.get(m.f);
            if (p) {
              waiting.delete(m.f);
              p.resolve(buf);
            } else arrived.set(m.f, buf);
          } else if (m.type === 'error') {
            clearTimeout(timer);
            const e = new Error(m.message);
            reject(e);
            fail(e);
          }
        });
        w.on('error', (e) => {
          clearTimeout(timer);
          reject(e);
          fail(e);
        });
        w.on('exit', (code) => {
          if (closing) return;
          const e = new Error(`arbeidertråd stoppet (kode ${code})`);
          clearTimeout(timer);
          reject(e);
          fail(e);
        });
      }),
    );
    workers.push(w);
  }
  // Venter til trådene faktisk er stoppet, så minnet er frigjort før neste del starter.
  const close = () => {
    closing = true;
    return Promise.all(workers.map((w) => w.terminate().catch(() => {})));
  };
  try {
    await Promise.all(ready);
  } catch (e) {
    close();
    throw e;
  }
  const request = (f) => workers[f % threads].postMessage({ type: 'frame', f });
  return {
    threads,
    frame(f) {
      if (failed) return Promise.reject(failed);
      while (requested < Math.min(f + window, f1)) request(requested++);
      if (arrived.has(f)) {
        const b = arrived.get(f);
        arrived.delete(f);
        return Promise.resolve(b);
      }
      return new Promise((resolve, reject) => waiting.set(f, { resolve, reject }));
    },
    close,
  };
}

async function makeSource(base, { f0, f1, ctx, preferSerial = false }) {
  const threads = preferSerial ? 1 : renderThreads();
  if (threads > 1) {
    try {
      return await parallelSource({ ...base, threads, f0, f1 });
    } catch (e) {
      ctx?.log(`Parallell rendering er ikke tilgjengelig (${e.message}) – bruker én tråd.`);
    }
  }
  return serialSource(base);
}

// Strømmer bildene [f0, f1) fra en kilde inn i ffmpeg. Uten `audioFile` blir det bare video.
async function encode({ source, width, height, fps, f0, f1, enc, audioFile, tmpOut, ctx, onFrame }) {
  const args = ['-hide_banner', '-nostdin', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(fps), '-i', 'pipe:0'];
  if (audioFile) args.push('-i', audioFile, '-map', '0:v:0', '-map', '1:a:0');
  args.push(
    '-vf',
    'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    ...enc.args,
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
  );
  // Hele videoen med lyd: «faststart» så den kan spilles av i nettleseren. Deler av lange videoer: bare bilde.
  if (audioFile) args.push('-c:a', 'copy', '-shortest', '-movflags', '+faststart');
  else args.push('-an');
  args.push(tmpOut);
  const ff = spawn(findFfmpeg(), args, { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'] });
  let stderr = '';
  ff.stderr.on('data', (d) => {
    stderr += d.toString();
    if (stderr.length > 100000) stderr = stderr.slice(-50000);
  });
  const done = new Promise((resolve, reject) => {
    ff.on('error', reject);
    ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg feilet (${code}): ${stderr.split('\n').slice(-5).join(' ')}`))));
  });
  done.catch(() => {});
  let cancelled = Boolean(ctx?.cancelled);
  ctx?.onCancel(() => {
    cancelled = true;
    try {
      ff.kill('SIGKILL');
    } catch {
      /* ignorer */
    }
  });
  let pipeError = null;
  ff.stdin.on('error', (e) => {
    pipeError = e;
  });
  const t0 = Date.now();
  try {
    for (let f = f0; f < f1; f++) {
      if (cancelled || pipeError) break;
      const buf = await source.frame(f);
      if (cancelled || pipeError) break;
      if (!ff.stdin.write(buf)) {
        await new Promise((resolve) => {
          const onDrain = () => {
            ff.stdin.off('close', onDrain);
            resolve();
          };
          ff.stdin.once('drain', onDrain);
          ff.stdin.once('close', onDrain);
        });
      }
      if (f % 15 === 0) onFrame?.(f);
    }
  } catch (e) {
    try {
      ff.kill('SIGKILL');
    } catch {
      /* ignorer */
    }
    await done.catch(() => {});
    throw e;
  }
  try {
    ff.stdin.end();
  } catch {
    /* ignorer */
  }
  if (cancelled) {
    await done.catch(() => {});
    throw new CancelledError();
  }
  await done;
  return (Date.now() - t0) / 1000;
}

/** Rendrer bildene [f0, f1) til `outFile`. Faller tilbake til én tråd hvis arbeidertrådene feiler. */
async function renderRange(base, { f0, f1, enc, audioFile, outFile, ctx, onFrame }) {
  const tmpOut = `${outFile}.part.mp4`;
  const cleanup = () => {
    try {
      fs.unlinkSync(tmpOut);
    } catch {
      /* ignorer */
    }
  };
  let source = await makeSource(base, { f0, f1, ctx });
  const threads = source.threads;
  const run = () => encode({ source, width: base.width, height: base.height, fps: base.fps, f0, f1, enc, audioFile, tmpOut, ctx, onFrame });
  try {
    await run();
  } catch (e) {
    await source.close();
    if (e?.cancelled || source.threads === 1) {
      cleanup();
      throw e;
    }
    // En arbeidertråd feilet underveis – prøv på nytt med én tråd.
    ctx?.log(`Parallell rendering feilet (${e.message}) – prøver på nytt med én tråd.`);
    source = await makeSource(base, { f0, f1, ctx, preferSerial: true });
    try {
      await run();
    } catch (e2) {
      await source.close();
      cleanup();
      throw e2;
    }
  }
  await source.close();
  fs.renameSync(tmpOut, outFile);
  return threads;
}

/** Ledig plass (bytes) på disken der `dir` ligger, eller null hvis det ikke kan måles. */
function freeBytes(dir) {
  try {
    const s = fs.statfsSync(dir);
    return Number(s.bavail) * Number(s.bsize);
  } catch {
    return null;
  }
}

const GB = 1024 ** 3;

/**
 * @returns {Promise<{encoder:string, frames:number, seconds:number, width:number, height:number, fps:number, threads:number}>}
 */
export async function renderVideo({ projectDir, timeline, style, audioFile, outFile, settings, ctx, onProgress }) {
  registerFonts();
  const { width, height } = outputSize(timeline.format, settings.resolution);
  // Tegnefilm har egen bildefrekvens i tidslinjen (24, som tegnefilm og kino).
  const fps = Number(timeline.fps) || Number(settings.fps) || 30;
  const long = timeline.duration > LONG_VIDEO_SECS;
  const enc = videoEncoderArgs(settings.encoder, { fps, height, long });
  const totalFrames = Math.ceil(timeline.duration * fps);
  const base = { projectDir, timeline, style, width, height, fps };
  const t0 = Date.now();

  // Lange videoer deles i biter på 5 minutter.
  const segFrames = long ? SEGMENT_SECS * fps : totalFrames;
  const segments = [];
  for (let f = 0; f < totalFrames; f += segFrames) segments.push([f, Math.min(totalFrames, f + segFrames)]);

  // Nok plass på disken? (delene og den ferdige filen ligger på disken samtidig en kort stund)
  const free = freeBytes(projectDir);
  const estimate = (timeline.duration * enc.maxBitrate) / 8;
  const need = (segments.length > 1 ? 2.1 : 1.1) * estimate + 0.3 * GB;
  if (free !== null && free < need) {
    throw new Error(
      `Ikke nok ledig plass på disken: videoen trenger opptil ${(need / GB).toFixed(1)} GB, men bare ${(free / GB).toFixed(1)} GB er ledig. Frigjør plass og prøv igjen.`,
    );
  }

  let skipped = 0; // bilder som var ferdige fra en tidligere, avbrutt kjøring
  let threads = 1;
  // Med deler holdes de siste prosentene av til sammensettingen, så linjen ikke går bakover.
  const scale = segments.length > 1 ? 0.98 : 1;
  const report = (doneFrames, label) => {
    const el = (Date.now() - t0) / 1000;
    const drawn = Math.max(1, doneFrames - skipped);
    const rate = drawn / Math.max(0.001, el);
    const left = (totalFrames - doneFrames) / Math.max(1, rate);
    onProgress?.((scale * doneFrames) / totalFrames, `${label}${Math.round(rate)} bilder/s · ca. ${formatSecs(left)} igjen`);
  };

  if (segments.length === 1) {
    ctx?.log(`Rendrer ${totalFrames} bilder i ${width}×${height} @ ${fps} fps med ${enc.name} …`);
    threads = await renderRange(base, { f0: 0, f1: totalFrames, enc, audioFile, outFile, ctx, onFrame: (f) => report(f, '') });
  } else {
    const partsDir = path.join(projectDir, 'render-parts');
    const key = hash(timeline, style, width, height, fps, enc.name, enc.args, segFrames, 'parts1');
    const keyFile = path.join(partsDir, 'key.txt');
    let oldKey = null;
    try {
      oldKey = fs.readFileSync(keyFile, 'utf8').trim();
    } catch {
      oldKey = null;
    }
    if (oldKey !== key) fs.rmSync(partsDir, { recursive: true, force: true });
    fs.mkdirSync(partsDir, { recursive: true });
    fs.writeFileSync(keyFile, key);
    for (const f of fs.readdirSync(partsDir)) if (f.endsWith('.part.mp4')) fs.rmSync(path.join(partsDir, f), { force: true });
    const partName = (i) => `part-${String(i + 1).padStart(4, '0')}.mp4`;
    const isDone = (i) => {
      try {
        return fs.statSync(path.join(partsDir, partName(i))).size > 0;
      } catch {
        return false;
      }
    };
    const already = segments.map((_, i) => isDone(i));
    skipped = segments.reduce((a, [a0, a1], i) => a + (already[i] ? a1 - a0 : 0), 0);
    const nDone = already.filter(Boolean).length;
    ctx?.log(
      `Rendrer ${formatSecs(timeline.duration)} video (${totalFrames} bilder) i ${segments.length} deler, ${width}×${height} @ ${fps} fps med ${enc.name} …` +
        (nDone ? ` ${nDone} av delene er ferdige fra før og hoppes over.` : ''),
    );
    let doneFrames = skipped;
    for (let i = 0; i < segments.length; i++) {
      ctx?.check();
      if (already[i]) continue;
      const [f0, f1] = segments[i];
      const label = `Del ${i + 1} av ${segments.length} · `;
      const partStart = Date.now();
      threads = await renderRange(base, {
        f0,
        f1,
        enc,
        audioFile: null,
        outFile: path.join(partsDir, partName(i)),
        ctx,
        onFrame: (f) => report(doneFrames + (f - f0), label),
      });
      doneFrames += f1 - f0;
      ctx?.log(`Del ${i + 1} av ${segments.length} ferdig (${formatSecs((Date.now() - partStart) / 1000)}).`);
    }
    // Sett sammen delene og legg på lyden (ingen ny koding, så det går raskt).
    ctx?.check();
    onProgress?.(0.985, 'Setter sammen delene og legger på lyd …');
    ctx?.log('Setter sammen delene og legger på lyd …');
    const listFile = path.join(partsDir, 'list.txt');
    fs.writeFileSync(listFile, segments.map((_, i) => `file '${partName(i)}'`).join('\n'), 'utf8');
    const tmpOut = `${outFile}.part.mp4`;
    try {
      await runFfmpeg(
        ['-f', 'concat', '-safe', '0', '-i', listFile, '-i', audioFile, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', '-shortest', '-movflags', '+faststart', tmpOut],
        { ctx },
      );
    } catch (e) {
      try {
        fs.unlinkSync(tmpOut);
      } catch {
        /* ignorer */
      }
      throw e;
    }
    fs.renameSync(tmpOut, outFile);
    fs.rmSync(partsDir, { recursive: true, force: true });
  }
  const secs = (Date.now() - t0) / 1000;
  const drawn = totalFrames - skipped;
  ctx?.log(`Video ferdig på ${formatSecs(secs)} (${Math.round(drawn / Math.max(0.001, secs))} bilder/s).`);
  return { encoder: enc.name, frames: totalFrames, seconds: secs, width, height, fps, threads };
}

export function formatSecs(s) {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return m ? `${h} t ${m} min` : `${h} t`;
  return m ? `${m} min ${r} s` : `${r} s`;
}
