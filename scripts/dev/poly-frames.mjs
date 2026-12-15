// Testark for 3D-stilen: tegner bilder rett fra et prosjekt uten server og nettleser. Skriver aldri til prosjektet.
// Bruk:  node scripts/dev/poly-frames.mjs <prosjektmappe> <ut.jpg> [steg i sekunder, eller tidspunkter 1.5,2.0] [kolonner] [bredde]
//        FORMAT=shorts gir stående format. AUTO=1 fjerner regien, så du ser hva StoryGen velger ut fra teksten alene.
// Prosjektet må ha stemme (assets.scenes med duration og words). Skriver også ms per bilde.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';

const ROOT = new URL('../../', import.meta.url);
const { buildTimeline } = await import(new URL('server/pipeline/timeline.js', ROOT).href);
const { VideoRenderer } = await import(new URL('public/shared/renderer.js', ROOT).href);
const { registerFonts } = await import(new URL('server/pipeline/render.js', ROOT).href);
registerFonts();
const [dir, out, step = '1', cols = '6', tw = '320'] = process.argv.slice(2);
if (!dir || !out) {
  console.error('Bruk: node scripts/dev/poly-frames.mjs <prosjektmappe> <ut.jpg> [steg|tider] [kolonner] [bredde]');
  process.exit(1);
}
const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
p.animation = 'lowpoly';
if (process.env.FORMAT) p.format = process.env.FORMAT;
if (process.env.AUTO) for (const s of p.script.scenes) delete s.stage3d;
const tl = buildTimeline(p);
const { width, height } = tl;
const r = new VideoRenderer({ width, height, timeline: tl, images: [], createCanvas, style: p.style });
const c = createCanvas(width, height);
const g = c.getContext('2d');
const ts = step.includes(',') ? step.split(',').map(Number) : Array.from({ length: Math.ceil(tl.duration / Number(step)) }, (_, i) => i * Number(step));
const w = Number(tw);
const h = Math.round((w * height) / width);
const n = Number(cols);
const sheet = createCanvas(w * n, h * Math.ceil(ts.length / n));
const q = sheet.getContext('2d');
let ms = 0;
ts.forEach((t, i) => {
  const a = performance.now();
  r.render(g, t);
  ms += performance.now() - a;
  q.drawImage(c, (i % n) * w, Math.floor(i / n) * h, w, h);
  q.fillStyle = '#ffee55';
  q.font = '13px sans-serif';
  q.fillText(t.toFixed(1), (i % n) * w + 5, Math.floor(i / n) * h + 14);
});
fs.writeFileSync(out, sheet.toBuffer('image/jpeg', 84));
console.log(`${ts.length} bilder, ${tl.duration.toFixed(1)} s video, ${(ms / ts.length).toFixed(1)} ms per bilde`);
