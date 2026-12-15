// Måler om våpen går gjennom egen kropp eller motstanderen gjennom hele videoen.
// Bruk:  node scripts/dev/weapon-check.mjs <prosjektmappe>
// Bestått: «etter retting» er 0 for egen kropp, og motstanderen bare berøres i selve treffet.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas } from '@napi-rs/canvas';
import { buildTimeline } from '../../server/pipeline/timeline.js';
import { PolyStage } from '../../public/shared/poly/stage.js';
import { weaponAt, clearHold } from '../../public/shared/poly/actor.js';
import { VideoRenderer } from '../../public/shared/renderer.js';

const dir = process.argv[2];
if (!dir) { console.error('Bruk: node scripts/dev/weapon-check.mjs <prosjektmappe>'); process.exit(1); }
const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
const tl = buildTimeline(p);
const R = new VideoRenderer({ width: 1920, height: 1080, timeline: tl, images: [], createCanvas, style: p.style });
const st = Object.values(R).find((x) => x instanceof PolyStage);
const BODY = [[[0, -0.05, 0], [0, 0.46, 0], 0.33], [[0, 0.95, 0.02], [0, 1.02, 0.02], 0.46]]; // kropp og hode som kapsler
const dist = (P, a, b) => {
  const ab = b.map((v, i) => v - a[i]);
  const k = Math.min(1, Math.max(0, ab.reduce((s, v, i) => s + v * (P[i] - a[i]), 0) / (ab.reduce((s, v) => s + v * v, 0) || 1)));
  return Math.hypot(...P.map((v, i) => v - a[i] - ab[i] * k));
};
const depth = (h) => {
  let m = 0;
  const l = Math.hypot(...h.d);
  for (let k = 0.2; k < 1.5; k += 0.08) for (const [x, y, r] of BODY) m = Math.max(m, r - dist(h.g.map((v, q) => v + (h.d[q] / l) * k), x, y));
  return m;
};
let n = 0;
let before = 0;
let after = 0;
const worst = {};
tl.scenes.forEach((sc, i) => {
  const plan = st.plan(i);
  st._sc = sc;
  for (let t = sc.start; t < sc.end; t += 0.1) for (const A of plan.actors) {
    const a = st._actor(plan, A, t);
    if (!a.s.hold) continue;
    n++;
    if (depth({ ...a.s.hold }) > 0.03) before++;
    const d = depth(clearHold(a.A, a.s));
    if (d > 0.03) { after++; worst[`scene ${i + 1} ${A.id}`] = Math.max(worst[`scene ${i + 1} ${A.id}`] || 0, +d.toFixed(2)); }
  }
  if (plan.actors.length < 2 || plan.place === 'rowboat') return;
  let f = 0;
  let hit = 0;
  for (let t = sc.start; t < sc.end; t += 0.033) {
    const a = plan.actors.map((A) => st._actor(plan, A, t));
    a.slice(0, 2).forEach((x, k) => {
      const w = weaponAt(x.A, x.s);
      const o = a[1 - k].s;
      if (!w || o.pitch < -0.3) return;
      f++;
      for (let u = 0.25; u <= 1; u += 0.05) {
        const q = [0, 1, 2].map((j) => w.hand[j] + (w.tip[j] - w.hand[j]) * u);
        if (q[1] > o.y && q[1] < o.y + 1.5 && Math.hypot(q[0] - o.x, q[2] - o.z) < 0.24) { hit++; break; }
      }
    });
  }
  if (hit) console.log(`scene ${i + 1}: våpenet er i motstanderen i ${hit} av ${f} bilder`);
});
console.log(`egen kropp: ${n} målinger, ${before} før retting, ${after} etter retting`, worst);
if (after) process.exitCode = 1;
