// Finner hull i 3D-modellene: ser på hver ting, hver figur (med alle hodeplagg og klær) og hvert sted fra
// mange vinkler, og måler hvor mye av innsiden som synes. Magenta = hull, cyan = tynn flate sett bakfra.
// Bruk:  node scripts/dev/poly-check.mjs [ut.jpg] [--ds]     (--ds tar med tynne, tosidige flater)
// Avslutter med feilkode 1 hvis noe har hull. Kjør den etter hver ny eller endret modell.
import fs from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { R3D, identity } from '../../public/shared/poly/r3d.js';
import { MODELS, getThing, drawThing } from '../../public/shared/poly/things.js';
import { buildActor, drawActor, POSES } from '../../public/shared/poly/actor.js';
import { LOOK3D } from '../../public/shared/poly/data.js';
import { getWorld } from '../../public/shared/poly/worlds.js';

const out = process.argv[2]?.startsWith('--') ? null : process.argv[2];
const ds = process.argv.includes('--ds');
const W = 200;
const r = new R3D(W, W);
r.holes = true;
const bad = [];

// Antall hullpiksler. Enkeltpiksler langs kantene er avrunding, så bare flater på minst 2×2 teller.
function holes() {
  const is = (i) => {
    const c = r.buf[i] & 0xffffff;
    return c === 0xff00ff || (ds && c === 0xffff00);
  };
  let n = 0;
  for (let y = 0; y < W - 1; y++) for (let x = 0; x < W - 1; x++) { const i = y * W + x; if (is(i) && is(i + 1) && is(i + W) && is(i + W + 1)) n++; }
  return n;
}

function look(name, w, h, cy, draw, views, limit = 0.0008) {
  let worst = 0;
  let shot = null;
  for (const [az, el] of views) {
    const m = Math.max(w, h) * 1.75;
    r.m = identity();
    r.setCamera({ eye: [Math.sin(az) * Math.cos(el) * m, cy + Math.sin(el) * m, Math.cos(az) * Math.cos(el) * m], at: [0, cy, 0], fov: 0.72 });
    r.sky([[0, [20, 20, 24]], [1, [20, 20, 24]]]);
    r.fog = { c: [0, 0, 0], a: 900, b: 999 };
    draw();
    let all = 0;
    for (let i = 0; i < r.buf.length; i++) if (r.z[i] > 0) all++;
    const hole = holes();
    const k = hole / Math.max(1, all);
    if (k > worst) {
      worst = k;
      shot = Uint8ClampedArray.from(r.rgba);
    }
  }
  if (worst > limit) bad.push({ name, worst, shot });
}

const round = (els) => els.flatMap((e) => Array.from({ length: 10 }, (_, i) => [(i / 10) * Math.PI * 2 + 0.17, e]));
const views = round([0.04, 0.45]);
for (const id of Object.keys(MODELS)) {
  const T = getThing(id);
  look(`ting: ${id}`, T.w, T.h, T.h / 2, () => drawThing(r, T, 1.3, {}), views);
}
const base = { species: 'fox', outfit: 'shirt', color: 'teal', hat: 'none' };
for (const [field, list] of Object.entries(LOOK3D)) {
  if (field === 'color') continue;
  for (const v of list) {
    const A = buildActor({ ...base, [field]: v });
    for (const [pose, mouth] of [['open', 'X'], ['up', 'D']]) look(`figur: ${field}=${v} (${pose})`, 1.8, 2.5, 1.2, () => drawActor(r, A, { p: [...POSES[pose]], eyes: 'open', mouth, side: 1 }), views);
  }
}
const { PLACE_IDS } = await import('../../public/shared/poly/data.js');
for (const p of PLACE_IDS) {
  const w = getWorld(p, null);
  // Stedet ses fra der kameraet faktisk står.
  for (const [i, [x, y, z]] of [[0, 1.6, 7], [5, 2.6, 5], [-5, 1.2, 5]].entries()) {
    r.m = identity();
    r.setCamera({ eye: [x, y, z], at: [0, 1.4, 0], fov: 0.8 });
    r.sky([[0, [20, 20, 24]], [1, [20, 20, 24]]]);
    r.fog = { c: [0, 0, 0], a: 900, b: 999 };
    r.mesh(w.stat, {});
    const hole = holes();
    if (hole > 3) bad.push({ name: `sted: ${p} #${i}`, worst: hole / r.buf.length, shot: Uint8ClampedArray.from(r.rgba) });
  }
}

bad.sort((a, b) => b.worst - a.worst);
for (const b of bad) console.log(`${(b.worst * 100).toFixed(1).padStart(5)} %  ${b.name}`);
console.log(bad.length ? `${bad.length} modeller har synlige hull.` : 'Ingen hull i noen av modellene.');
if (out && bad.length) {
  const n = 9;
  const c = createCanvas(W * n, W * Math.ceil(bad.length / n));
  const g = c.getContext('2d');
  bad.forEach((b, i) => {
    const im = g.createImageData(W, W);
    im.data.set(b.shot);
    g.putImageData(im, (i % n) * W, Math.floor(i / n) * W);
    g.fillStyle = '#fff';
    g.font = '11px sans-serif';
    g.fillText(b.name, (i % n) * W + 4, Math.floor(i / n) * W + 12);
  });
  fs.writeFileSync(out, c.toBuffer('image/jpeg', 88));
}
process.exitCode = bad.length ? 1 : 0;
