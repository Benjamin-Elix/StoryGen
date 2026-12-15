// Måler blinking i bakken og bakgrunnen: hvor mye bildet hopper fram og tilbake når kameraet glir jevnt.
// Bruk:  node scripts/dev/flicker-check.mjs [sted …]      (uten sted: alle)
// Tallet er andel piksler i nedre halvdel som blinker. Sammenlign med tallene før endringen din; de skal ikke øke.
import { R3D } from '../../public/shared/poly/r3d.js';
import { getWorld, drawWorld } from '../../public/shared/poly/worlds.js';
import { PLACE_IDS } from '../../public/shared/poly/data.js';

const W = 640;
const H = 360;
const r = new R3D(W, H);
for (const p of process.argv.length > 2 ? process.argv.slice(2) : PLACE_IDS) {
  const w = getWorld(p, p === 'city' ? 'storm' : null);
  const F = [];
  for (let i = 0; i < 8; i++) {
    const a = 0.2 + i * 0.0018;
    r.setCamera({ eye: [Math.sin(a) * 6.5 - 0.8, 2.1, Math.cos(a) * 6.5], at: [-0.8, 1.2, 0], fov: 0.72 });
    drawWorld(r, w, 1);
    F.push(Uint8ClampedArray.from(r.rgba));
  }
  let bad = 0;
  let n = 0;
  for (let i = 2; i < 8; i++) for (let o = (H / 2) * W * 4; o < W * H * 4; o += 4) { if (Math.abs(F[i][o] - 2 * F[i - 1][o] + F[i - 2][o]) > 40) bad++; n++; }
  console.log(p.padEnd(12), `${((bad / n) * 100).toFixed(2)} %`);
}
