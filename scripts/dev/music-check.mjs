// Sjekker musikken uten å høre den.
// Bruk:  node scripts/dev/music-check.mjs                      fire ulike historier: hvilken stemning velges når?
//        node scripts/dev/music-check.mjs <prosjektmappe> [ut.wav]   ett prosjekt: stemninger, slag, styrke per del (og lydfil uten tale)
//        node scripts/dev/music-check.mjs --lyd                harmoni (rare sammenstøt), ugyldige prøver og for høye topper i alle klanger
// Bestått: de fire historiene skifter stemning med handlingen, harmoni stort sett under 3 % (spenning er med vilje høyere), 0 ugyldige prøver.
import fs from 'node:fs';
import path from 'node:path';
import { buildTimeline } from '../../server/pipeline/timeline.js';
import { polyPlans } from '../../public/shared/poly/stage.js';
import { CUES, planCues, paletteFor } from '../../server/pipeline/cues.js';
import { ScoreStream, compose } from '../../server/pipeline/score.js';
import { writeWav, SR } from '../../server/pipeline/audio.js';

const [arg, out] = process.argv.slice(2);
const row = (c, scenes) => `${c.t0.toFixed(1).padStart(6)}–${c.t1.toFixed(1).padEnd(6)} ${c.type.padEnd(10)} ${scenes.filter((s) => s.start >= c.t0 - 0.1 && s.start < c.t1 - 0.1).map((s) => (s.narration || '').slice(0, 44)).join(' / ').slice(0, 150)}`;

const STORIES = {
  'What if the Moon disappeared tonight? (what-if)': ['Imagine you look up tonight, and the Moon is simply gone.', 'At first, nothing happens. People post jokes online.', 'Then the tides stop. The oceans begin to change.', 'Without the Moon, our planet starts to wobble. The danger grows every year.', 'Storms explode across the planet. Cities are attacked by floods.', 'Billions of animals lost their way and died.', 'But humans survived. We always find hope.'],
  'The haunted lighthouse (horror)': ['Nobody has lived here for sixty years.', 'Every night, at three, the light turns on.', 'One night a fisherman climbed the stairs. He heard a scream.', 'Something was hiding in the shadow behind the door.', 'It ran at him. He fought back and fell.', 'They never found his body. Only blood on the glass.'],
  'Five weird facts about cats (facts)': ['Cats are weird. Here are five funny facts.', 'Number one: a cat sleeps seventy percent of its life. Professional nap.', 'Number two: an orange cat was mayor of a town in Alaska for twenty years.', 'Number three: cats cannot taste sweet. Poor things.', 'Number four: ancient Egyptians shaved their eyebrows in grief when their cat died.', 'Number five: your cat thinks you are a big, clumsy cat. And it loves you.'],
  'The last stand of the Spartans (history)': ['Three hundred Spartans stood in a narrow pass in Greece.', 'The Persian army was enormous. Nobody knows how big.', 'King Leonidas was a legendary warrior.', 'Then the attack came. Wave after wave, the battle raged for two days.', 'On the third day they were betrayed. They were surrounded.', 'They fought to the last man. All of them died.', 'But Greece survived. Their courage saved it.'],
};

if (!arg) {
  for (const [title, lines] of Object.entries(STORIES)) {
    let t = 0;
    const scenes = lines.map((x) => { const s = { start: t, narration: x, words: [] }; t += x.split(' ').length * 0.4 + 1; s.end = t; return s; });
    const tl = { scenes, duration: t + 3, title };
    console.log(`\n${title}  klang: ${paletteFor({ timeline: tl, title })}`);
    for (const c of planCues({ timeline: tl, categoryId: title.match(/\((.*)\)/)[1] }).cues) console.log(row(c, scenes));
  }
} else if (arg === '--lyd') {
  const pals = ['modern', 'japan', 'north', 'antique', 'desert', 'space'];
  for (const type of Object.keys(CUES).filter((x) => !['none', 'mystery', 'dark', 'standoff', 'aftermath'].includes(x))) {
    const res = pals.map((palette) => {
      let all = 0;
      let bad = 0;
      for (let seed = 1; seed <= 8; seed++) {
        const N = compose({ cues: [{ type, t0: 0, t1: 40 }], hits: [], palette, seed, duration: 44 }).filter((x) => x.m !== undefined && x.d > 0.25);
        for (let t = 1; t < 40; t += 0.25) {
          const on = N.filter((x) => x.t <= t && x.t + Math.min(x.d, 2) > t);
          for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
            const d = Math.abs(on[i].m - on[j].m);
            all++;
            if (d < 16 && (d % 12 === 1 || d % 12 === 11)) bad++;
          }
        }
      }
      return `${palette} ${((bad / all) * 100).toFixed(1)}%`;
    });
    console.log('sammenstøt', type.padEnd(9), res.join('  '));
  }
  let invalid = 0;
  const K = Object.keys(CUES);
  for (const palette of pals) {
    const cues = [];
    let t = 0;
    for (let k = 0; k < 26; k++) { const d = [0.6, 1.3, 2.5, 4, 7, 12][(k * 7) % 6]; cues.push({ type: K[k % K.length], t0: t, t1: t + d, part: k % 3 }); t += d; }
    const S = await ScoreStream.create({ cues, hits: [{ t: 3, k: 1 }, { t: 9, k: 0.5 }], palette, seed: 1, duration: t });
    const n = Math.ceil(t * SR);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    S.read(0, n, L, R);
    let peak = 0;
    for (const x of L) { if (!Number.isFinite(x)) invalid++; peak = Math.max(peak, Math.abs(x)); }
    console.log('topp', palette.padEnd(8), peak.toFixed(2), peak > 1 ? 'FOR HØY' : '');
  }
  console.log('ugyldige prøver:', invalid);
  if (invalid) process.exitCode = 1;
} else {
  const p = JSON.parse(fs.readFileSync(path.join(arg, 'project.json'), 'utf8'));
  const tl = buildTimeline(p);
  tl.scenes.forEach((s, i) => { s.narration = p.script.scenes[i].narration; });
  const plans = p.animation === 'lowpoly' ? polyPlans(tl) : null;
  const C = planCues({ timeline: tl, plans, categoryId: tl.categoryId });
  const palette = paletteFor({ timeline: tl, plans, title: tl.title });
  console.log('klang:', palette);
  for (const c of C.cues) console.log(row(c, tl.scenes));
  console.log('slag:', C.hits.map((h) => `${h.t.toFixed(2)}×${h.k}`).join(' '));
  if (out) {
    const S = await ScoreStream.create({ ...C, palette, seed: tl.seed || 1, duration: tl.duration });
    const n = Math.ceil(tl.duration * SR);
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    S.read(0, n, L, R);
    for (const c of C.cues) {
      let s = 0;
      let k = 0;
      for (let i = Math.floor(c.t0 * SR); i < Math.min(n, c.t1 * SR); i++) { s += L[i] * L[i]; k++; }
      console.log(c.type.padEnd(10), `${(20 * Math.log10(Math.sqrt(s / k) + 1e-6)).toFixed(1)} dB`);
    }
    writeWav(out, L, R);
  }
}
