// Falsk GPU-server for testing: svarer som gpu/server.py (/health, /depth, /sound), men uten AI-modeller.
// Bruk: node scripts/dev/mock-gpu.mjs [port=7871] [loggfil]  – og start StoryGen med STORYGEN_GPU_PORT=7871.
// /sound lager støy/pip; /generate finnes ikke (bruk bildekilden «procedural» eller ekte GPU for bilder).
import http from 'node:http';
import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';

const PORT = Number(process.argv[2] || 7871);
const LOG = process.argv[3];
let loaded = false;
let stage = 'idle';
const log = (o) => LOG && fs.appendFileSync(LOG, `${JSON.stringify(o)}\n`);

function wav(seconds, kind, seed) {
  const sr = 48000;
  const n = Math.round(seconds * sr);
  const pcm = Buffer.alloc(44 + n * 2);
  pcm.write('RIFF', 0);
  pcm.writeUInt32LE(36 + n * 2, 4);
  pcm.write('WAVE', 8);
  pcm.write('fmt ', 12);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(sr, 24);
  pcm.writeUInt32LE(sr * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36);
  pcm.writeUInt32LE(n * 2, 40);
  let s = seed >>> 0 || 1;
  let b = 0;
  for (let i = 0; i < n; i++) {
    s = (s * 1664525 + 1013904223) >>> 0;
    const white = s / 2 ** 32 - 0.5;
    b = 0.98 * b + 0.02 * white * 8;
    let v;
    if (kind === 'amb') v = b * 0.5 * (0.8 + 0.2 * Math.sin((i / sr) * 0.7));
    else {
      const t = i / sr - 0.3; // 0,3 s stillhet først (skal klippes bort)
      v = t > 0 && t < 0.6 ? Math.sin(2 * Math.PI * 440 * t) * Math.exp(-t * 6) * 0.5 : 0;
    }
    pcm.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(v * 32767))), 44 + i * 2);
  }
  return pcm;
}

http
  .createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      if (req.method === 'GET' && req.url.startsWith('/health')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ ready: true, stage: 'ready', error: null, model: 'mock', device: 'Mock GPU', depth: true, sound: { installed: true, downloaded: true, loaded, stage, error: null } }));
      }
      if (req.url.startsWith('/depth')) {
        // Falskt dybdekart: øverst langt unna (mørkt), nederst nært (lyst).
        const c = createCanvas(512, 288);
        const g = c.getContext('2d');
        const gr = g.createLinearGradient(0, 0, 0, 288);
        gr.addColorStop(0, '#000');
        gr.addColorStop(0.55, '#404040');
        gr.addColorStop(1, '#fff');
        g.fillStyle = gr;
        g.fillRect(0, 0, 512, 288);
        const buf = c.toBuffer('image/png');
        log({ t: Date.now(), depth: true });
        res.writeHead(200, { 'Content-Type': 'image/png', 'Content-Length': buf.length });
        return res.end(buf);
      }
      if (req.url.startsWith('/sound/load')) {
        stage = 'loading';
        setTimeout(() => {
          loaded = true;
          stage = 'ready';
        }, 2500);
        log({ t: Date.now(), load: true });
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify({ stage }));
      }
      if (req.url.startsWith('/sound')) {
        const j = JSON.parse(body || '{}');
        log({ t: Date.now(), ...j });
        if (!loaded) {
          res.writeHead(500);
          return res.end('not loaded');
        }
        const kind = j.seconds >= 20 ? 'amb' : 'sfx';
        setTimeout(() => {
          const buf = wav(j.seconds, kind, j.seed);
          res.writeHead(200, { 'Content-Type': 'audio/wav', 'Content-Length': buf.length });
          res.end(buf);
        }, 150);
        return;
      }
      res.writeHead(404);
      res.end('{}');
    });
  })
  .listen(PORT, '127.0.0.1', () => console.log(`mock gpu på ${PORT}`));
