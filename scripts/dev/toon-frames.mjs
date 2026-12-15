// Testark for tegnefilm-scenene: tegner bilder rett fra tidslinjen uten server og nettleser.
// Leser bare prosjektmappa (skriver aldri dit), så den kan brukes på en kopi eller et ekte prosjekt.
//
// Bruk:  node scripts/dev/toon-frames.mjs <prosjektmappe> <utmappe> [scene ...]
//
// Prosjektet må være laget i tegnefilm-modus (animation: cartoon) og ha bakgrunnsbilder.
// Uten valg overstyres scenene med slåsskamper (scene 1–4) og reaksjonsord (scene 5–6).
// Miljøvariabler:
//   KEEP=1        behold prosjektets egne scener (ingen overstyring)
//   SETS=1        ting i scenen (talerstol, bål, trone, stein, kasser, bord) i stedet for slåsskamper
//   WALK=1        (med SETS) figuren i scene 2 går inn og setter seg på tronen
//   PORTRAIT=1    stående format 1080×1920
//   AT=12.9,13.0  bare disse tidspunktene i full størrelse (CROP=x,y,b,h for utsnitt)
//   NOLIGHT=1     uten lys/fargetone på figurene   NOARMS=1  uten armer over bordplata
//   WORDS=1       skriv ordene med tider for hver scene
// Ut: s<n>-a.jpg / s<n>-b.jpg (rutenett, hvert 2. bilde ved 24 fps), fx-bilder ved treff, og ms per bilde.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const ROOT = new URL('../../', import.meta.url);
const { buildTimeline } = await import(new URL('server/pipeline/timeline.js', ROOT).href);
const { VideoRenderer } = await import(new URL('public/shared/renderer.js', ROOT).href);
const { registerFonts } = await import(new URL('server/pipeline/render.js', ROOT).href);
registerFonts();

const [dir, out, ...rest] = process.argv.slice(2);
if (!dir || !out) {
  console.error('Bruk: node scripts/dev/toon-frames.mjs <prosjektmappe> <utmappe> [scene ...]');
  process.exit(1);
}
fs.mkdirSync(out, { recursive: true });
const only = rest.map(Number);
const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
const portrait = process.env.PORTRAIT === '1';

// Prosjektets to første figurer (A = forteller/vert, B = hovedperson) + ekstra testfigurer.
const ids = p.script.cast.map((c) => c.id);
const A = ids[0];
const B = ids[1] ?? ids[0];
const uniq = (xs) => [...new Set(xs)];
p.script.cast.push(
  { id: 'rival', name: 'Rival', role: 'character', look: { gender: 'male', age: 'adult', body: 'heavy', skin: 'light', head: 'square', hair: 'short', hairColor: 'brown', facialHair: 'beard', outfit: 'armor', color: 'red', prop: 'sword' } },
  { id: 'guard', name: 'Guard', role: 'character', look: { gender: 'female', age: 'adult', body: 'slim', skin: 'dark', head: 'oval', hair: 'ponytail', hairColor: 'black', outfit: 'armor', color: 'blue', prop: 'shield' } },
  { id: 'brawler', name: 'Brawler', role: 'character', look: { gender: 'male', age: 'young', body: 'average', skin: 'tan', head: 'round', hair: 'spiky', hairColor: 'blond', outfit: 'shirt', color: 'green', prop: 'none' } },
  { id: 'lancer', name: 'Lancer', role: 'character', look: { gender: 'male', age: 'adult', body: 'slim', skin: 'light', head: 'egg', hair: 'short', hairColor: 'red', outfit: 'armor', color: 'olive', prop: 'spear' } },
);

let stages = {
  1: { cast: [B, 'rival'], mood: 'angry', action: 'fight' },
  2: { cast: ['guard', 'rival'], mood: 'determined', action: 'fight' },
  3: { cast: ['brawler', A], mood: 'angry', action: 'fight' },
  4: { cast: ['lancer', 'rival', A], mood: 'determined', action: 'fight' },
  5: { cast: uniq([A, B]), mood: 'neutral', action: 'talk' },
  6: { cast: [A], mood: 'neutral', action: 'talk' },
};
let say = {
  5: 'Suddenly a huge explosion shook the camp! Everyone screamed in terror. He laughed out loud, then he had an idea. He was furious and shouted orders. Why did nobody see it coming? Oops, the tent collapsed. Victory at last!',
  6: 'I love this part. But then, tragically, the old king died. Wait, what? Suddenly he jumped up and ran across the camp, then tripped and fell. Ha ha, what a mess. Imagine that idea!',
};
if (process.env.SETS) {
  stages = {
    0: { cast: [A], mood: 'determined', action: 'talk', set: 'podium' },
    1: { cast: uniq([A, B]), mood: 'neutral', action: 'talk', set: 'campfire' },
    2: { cast: [B], mood: 'smug', action: process.env.WALK ? 'walk' : 'talk', set: 'throne' },
    3: { cast: [A], mood: 'neutral', action: 'talk', set: 'rock' },
    4: { cast: ['brawler'], mood: 'scared', action: 'cower', set: 'crates' },
    5: { cast: ['guard', A], mood: 'neutral', action: 'talk', set: 'crates' },
    6: { cast: uniq([B, A]), mood: 'angry', action: 'talk', set: 'table' },
    7: { cast: [A], mood: 'neutral', action: 'talk', set: 'table' },
  };
  say = {
    0: 'Friends! Today I speak of the great king. Listen carefully, this matters. Nobody believed him. That is unacceptable! He changed the world forever.',
    6: 'Enough of this! We ride at dawn. Listen to me, all of you. The map shows the way. We must strike now! Nobody refuses me. Is that clear?',
  };
}
if (process.env.KEEP) {
  stages = {};
  say = {};
}
for (const [i, st] of Object.entries(stages)) if (p.script.scenes[i]) p.script.scenes[i].stage = st;
p.style = { ...p.style, depth: 1 };
const tl = buildTimeline(p);
// Nye ord på de samme tidene, så reaksjonene kan testes uten ny stemme.
for (const [i, text] of Object.entries(say)) {
  if (!tl.scenes[i]) continue;
  const ws = tl.scenes[i].words;
  const tok = text.split(/\s+/);
  for (let k = 0; k < ws.length; k++) ws[k] = { ...ws[k], text: tok[k % tok.length] };
  tl.scenes[i].narration = ws.map((w) => w.text).join(' ');
}

const images = await Promise.all(tl.scenes.map((s) => (s.image ? loadImage(path.join(dir, s.image)) : null)));
const depths = await Promise.all(tl.scenes.map((s) => (s.depth ? loadImage(path.join(dir, s.depth)) : null)));
const W = portrait ? 1080 : 1920;
const H = portrait ? 1920 : 1080;
const canvas = createCanvas(W, H);
const g = canvas.getContext('2d');
const r = new VideoRenderer({ width: W, height: H, timeline: tl, images, depths, createCanvas, style: p.style });
const stage = r.toon;
if (!stage) {
  console.error('Prosjektet er ikke i tegnefilm-modus (ingen ToonStage).');
  process.exit(1);
}
if (process.env.NOLIGHT) stage.createCanvas = null;
if (process.env.NOARMS) stage._armsOnTable = () => {};

if (process.env.AT && process.env.AT !== '0') {
  const crop = process.env.CROP ? process.env.CROP.split(',').map(Number) : null;
  for (const t of process.env.AT.split(',').map(Number)) {
    r.render(g, t);
    let c = canvas;
    if (crop) {
      c = createCanvas(crop[2], crop[3]);
      c.getContext('2d').drawImage(canvas, crop[0], crop[1], crop[2], crop[3], 0, 0, crop[2], crop[3]);
    }
    fs.writeFileSync(path.join(out, `at-${t.toFixed(2)}.jpg`), c.toBuffer('image/jpeg', 88));
  }
  process.exit(0);
}

const cols = 6;
const rows = 5;
const tw = portrait ? 240 : 400;
const th = Math.round((tw * H) / W);
function sheet(name, t0, step = 2 / 24) {
  const sc = createCanvas(cols * tw, rows * (th + 18));
  const sg = sc.getContext('2d');
  sg.fillStyle = '#111';
  sg.fillRect(0, 0, sc.width, sc.height);
  for (let i = 0; i < cols * rows; i++) {
    const t = t0 + i * step;
    r.render(g, t);
    const x = (i % cols) * tw;
    const y = Math.floor(i / cols) * (th + 18);
    sg.drawImage(canvas, x, y, tw, th);
    sg.fillStyle = '#ddd';
    sg.font = '13px sans-serif';
    sg.fillText(t.toFixed(2), x + 4, y + th + 14);
  }
  fs.writeFileSync(path.join(out, `${name}.jpg`), sc.toBuffer('image/jpeg', 85));
}

const f2 = (x) => x.toFixed(1);
for (const s of tl.scenes) {
  if (only.length && !only.includes(s.index)) continue;
  const plan = stage.plan(s.index);
  if (!plan) continue;
  console.log(`scene ${s.index} [${f2(s.audioStart)}–${f2(s.audioEnd)}] ${JSON.stringify(p.script.scenes[s.index]?.stage || {})}`);
  if (plan.duel) {
    for (const e of plan.duel.ex.slice(0, 40)) console.log(`  ex${e.i} t=${e.t.toFixed(2)} att=${e.att} def=${e.def} ${e.outcome}${e.big ? ' BIG' : ''} impact=${e.impact.toFixed(2)}`);
  }
  for (const Ac of plan.actors) {
    const em = (Ac.emotes || []).map((e) => `${e.type}@${f2(e.t)}`).join(' ');
    if (em) console.log(`  actor ${Ac.k} emotes: ${em}`);
    const mk = (Ac.moodKeys || []).filter((k) => k.t > -1e9).map((k) => `${k.mood}@${f2(k.t)}`).join(' ');
    if (mk) console.log(`  actor ${Ac.k} moods: ${mk}`);
    if (Ac.jumps.length || Ac.path.length || Ac.stumbles.length) console.log(`  actor ${Ac.k} jumps ${Ac.jumps.map(f2)} path ${Ac.path.map((q) => q.mode + '@' + f2(q.t0))} stumbles ${Ac.stumbles.map(f2)}`);
  }
  if (process.env.WORDS) console.log('  ' + s.words.map((w) => w.text + '@' + f2(w.start)).join(' '));
  if (plan.set) console.log(`  set ${plan.set} x=${plan.setX?.toFixed(2)} w=${plan.setW?.toFixed(2) ?? '-'} hits=${(plan.setHits || []).map(f2).join(' ')} sit=${plan.actors.filter((Ac) => Ac.sit).map((Ac) => Ac.k)}`);
  if (plan.shakes.length) console.log(`  shakes: ${plan.shakes.map((x) => f2(x.t)).join(' ')}`);
  if (plan.punches.length) console.log(`  punches: ${plan.punches.map((x) => f2(x.t)).join(' ')}`);
  sheet(`s${s.index}-a`, s.audioStart + 0.6);
  sheet(`s${s.index}-b`, (s.audioStart + s.audioEnd) / 2);
  for (const f of (plan.fx || []).filter((f) => f.type !== 'dodge').slice(0, 3)) {
    r.render(g, f.t + 0.05);
    fs.writeFileSync(path.join(out, `s${s.index}-fx-${f.type}-${f.t.toFixed(2)}.jpg`), canvas.toBuffer('image/jpeg', 88));
  }
}

// Fart: 72 bilder på rad i første valgte scene (eller scene 1).
const sF = tl.scenes[only[0] ?? 1] || tl.scenes[0];
const tA = performance.now();
for (let f = 0; f < 72; f++) r.render(g, sF.audioStart + 2 + f / 24);
console.log(`${((performance.now() - tA) / 72).toFixed(1)} ms per bilde (scene ${sF.index})`);
