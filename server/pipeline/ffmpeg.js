import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { CancelledError } from '../jobs.js';

let ffmpegPath = null;

export function findFfmpeg() {
  if (ffmpegPath) return ffmpegPath;
  const candidates = [process.env.FFMPEG_PATH, 'ffmpeg', 'C:\\ffmpeg\\ffmpeg.exe', 'C:\\ffmpeg\\bin\\ffmpeg.exe'].filter(Boolean);
  for (const c of candidates) {
    try {
      const r = spawnSync(c, ['-hide_banner', '-version'], { windowsHide: true, timeout: 15000 });
      if (r.status === 0) {
        ffmpegPath = c;
        return c;
      }
    } catch {
      /* prøv neste */
    }
  }
  throw new Error(
    'Fant ikke ffmpeg. Installer ffmpeg (https://ffmpeg.org) og legg det i PATH, eller sett FFMPEG_PATH i miljøet.',
  );
}

/**
 * Kjører ffmpeg. Returnerer { code, stderr }. Avvises ved feil.
 */
export function runFfmpeg(args, { ctx, onProgress, stdin, input } = {}) {
  const bin = findFfmpeg();
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['-hide_banner', '-nostdin', '-y', ...args], {
      windowsHide: true,
      stdio: [stdin || input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
    });
    let stderr = '';
    let killed = false;
    if (ctx) ctx.onCancel(() => {
      killed = true;
      p.kill('SIGKILL');
    });
    p.stderr.on('data', (d) => {
      const s = d.toString();
      stderr += s;
      if (stderr.length > 200000) stderr = stderr.slice(-100000);
      if (onProgress) {
        const m = /time=(\d+):(\d+):(\d+\.\d+)/.exec(s);
        if (m) onProgress(Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]));
      }
    });
    p.stdout.on('data', () => {});
    p.on('error', reject);
    p.on('close', (code) => {
      if (killed) return reject(new CancelledError());
      if (code === 0) resolve({ code, stderr });
      else reject(new Error(`ffmpeg feilet (kode ${code}): ${stderr.split('\n').slice(-6).join(' ')}`));
    });
    if (input && p.stdin) {
      p.stdin.end(input);
    }
  });
}

/** Dekoder en lydfil til Float32 PCM (mono eller stereo, interleaved). */
export function decodeAudio(file, sampleRate = 44100, channels = 1) {
  const bin = findFfmpeg();
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['-hide_banner', '-nostdin', '-i', file, '-f', 'f32le', '-acodec', 'pcm_f32le', '-ac', String(channels), '-ar', String(sampleRate), 'pipe:1'], {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    const chunks = [];
    let err = '';
    p.stdout.on('data', (d) => chunks.push(d));
    p.stderr.on('data', (d) => {
      err += d.toString();
    });
    p.on('error', reject);
    p.on('close', (code) => {
      if (code !== 0) return reject(new Error(`Kunne ikke lese lyd (${file}): ${err.split('\n').slice(-3).join(' ')}`));
      const buf = Buffer.concat(chunks);
      const out = new Float32Array(buf.length / 4);
      for (let i = 0; i < out.length; i++) out[i] = buf.readFloatLE(i * 4);
      resolve(out);
    });
  });
}

let encoderCache = null;

/** Finner beste H.264-koder: NVIDIA (h264_nvenc) hvis den virker, ellers libx264. */
export function detectEncoders() {
  if (encoderCache) return encoderCache;
  const bin = findFfmpeg();
  const test = (codec) => {
    try {
      const r = spawnSync(
        bin,
        ['-hide_banner', '-nostdin', '-f', 'lavfi', '-i', 'color=c=black:s=320x240:d=0.2', '-c:v', codec, '-pix_fmt', 'yuv420p', '-f', 'null', '-'],
        { windowsHide: true, timeout: 30000 },
      );
      return r.status === 0;
    } catch {
      return false;
    }
  };
  encoderCache = { nvenc: test('h264_nvenc'), x264: test('libx264') };
  return encoderCache;
}

/**
 * Koderinnstillinger. Lange videoer (`long`) bruker YouTubes anbefalte bitrate (8 Mbit/s for 1080p)
 * i stedet for 16 Mbit/s, så en video på 2 timer blir ca. 7 GB i stedet for 14 GB.
 * `maxBitrate` (bit/s) brukes til å anslå filstørrelsen.
 */
export function videoEncoderArgs(pref = 'auto', { fps = 30, height = 1080, long = false } = {}) {
  const enc = detectEncoders();
  const useNvenc = (pref === 'auto' || pref === 'nvenc') && enc.nvenc;
  const gop = String(Math.round(fps * 2));
  const full = height >= 1080;
  const mbit = long ? (full ? 8 : 5) : full ? 16 : 9;
  const maxrate = `${mbit}M`;
  const bufsize = long ? `${mbit * 2}M` : '24M';
  const q = long ? '21' : '19';
  if (useNvenc) {
    return {
      name: 'NVIDIA NVENC',
      maxBitrate: mbit * 1e6,
      args: ['-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', q, '-b:v', '0', '-maxrate', maxrate, '-bufsize', bufsize, '-profile:v', 'high', '-g', gop, '-bf', '2', '-pix_fmt', 'yuv420p'],
    };
  }
  if (enc.x264 || pref === 'x264') {
    return {
      name: 'libx264 (CPU)',
      maxBitrate: mbit * 1e6,
      args: ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', q, '-maxrate', maxrate, '-bufsize', bufsize, '-profile:v', 'high', '-g', gop, '-pix_fmt', 'yuv420p'],
    };
  }
  return { name: 'mpeg4', maxBitrate: 12e6, args: ['-c:v', 'mpeg4', '-q:v', '3', '-pix_fmt', 'yuv420p'] };
}

export function fileExists(f) {
  try {
    return fs.statSync(f).size > 0;
  } catch {
    return false;
  }
}

/** Dekoder rett inn i en ferdig Int16Array, så store filer ikke trenger mer minne enn selve lyden. */
export function decodeInto(file, out, sampleRate = 44100, channels = 2) {
  const bin = findFfmpeg();
  return new Promise((resolve, reject) => {
    const p = spawn(bin, ['-hide_banner', '-nostdin', '-v', 'error', '-i', file, '-f', 's16le', '-ac', String(channels), '-ar', String(sampleRate), 'pipe:1'], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const to = new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    let at = 0;
    let err = '';
    p.stdout.on('data', (d) => {
      const n = Math.min(d.length, to.length - at);
      if (n > 0) to.set(n === d.length ? d : d.subarray(0, n), at);
      at += n;
    });
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('error', reject);
    p.on('close', (code) => (code ? reject(new Error(`Kunne ikke lese lyd (${file}): ${err.slice(-200)}`)) : resolve(at)));
  });
}
