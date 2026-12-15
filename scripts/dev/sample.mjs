// Lager et ferdig prøveprosjekt med stemme og munnbevegelser, så du kan teste uten manus-AI.
// Bruk:  STORYGEN_DATA=tmp/sgdata node scripts/dev/sample.mjs <musashi|harrowmere> [mix]
//        «mix» lager også lydmiksen (stemme + musikk + lyder). Skriver ut prosjektmappa.
// Nekter å kjøre mot brukerens egen data-mappe.
import fs from 'node:fs';
import path from 'node:path';

if (!process.env.STORYGEN_DATA) {
  console.error('Sett STORYGEN_DATA til en egen testmappe først, f.eks. tmp/sgdata. Da røres ikke prosjektene til brukeren.');
  process.exit(1);
}
const { DATA_DIR, ROOT } = await import('../../server/config.js');
if (path.resolve(DATA_DIR) === path.join(ROOT, 'data')) {
  console.error('STORYGEN_DATA peker på brukerens data-mappe. Velg en annen mappe.');
  process.exit(1);
}
const name = process.argv[2];
const file = new URL(`./samples/${name}.mjs`, import.meta.url);
if (!name || !fs.existsSync(file)) {
  console.error('Bruk: node scripts/dev/sample.mjs <musashi|harrowmere> [mix]');
  process.exit(1);
}
const { raw, voices, setup } = await import(file.href);
const { projectDir, saveProject } = await import('../../server/store.js');
const { normalizeScript } = await import('../../server/pipeline/script.js');
const { stepVoice, stepMouth, stepMix } = await import('../../server/pipeline/build.js');

const script = normalizeScript(raw, { idea: raw.title, animation: 'lowpoly', categoryId: setup.categoryId });
script.scenes.forEach((s, i) => { if (raw.scenes[i].hold) s.hold = raw.scenes[i].hold; });
voices.forEach((v, i) => { if (script.cast3d[i]) script.cast3d[i].voice = v; });
// Fast id, så musikken (som bruker id-en som frø) blir lik fra gang til gang og kan sammenlignes.
const id = { musashi: '20260101-000000-aa0001', harrowmere: '20260101-000000-aa0002' }[name] || '20260101-000000-aa00ff';
const dir = projectDir(id);
fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
saveProject({
  id, createdAt: new Date().toISOString(), status: 'draft', idea: raw.title, language: 'en', format: process.env.FORMAT || 'landscape', length: 'short', animation: 'lowpoly', ...setup,
  style: { captionStyle: 'pop', captionPos: 'auto', themeId: null, accent: null, titleCard: true, outro: true, music: true, musicAuto: true, musicVolume: 0.6, sfx: true, ambience: true, particles: 1, motion: 1, depth: 1, grain: 1, thumbScene: 0, pixels: 'sharp' },
  script, assets: { scenes: {} }, outputs: {},
});
const ctx = { progress() {}, log: console.log, check() {}, onCancel() {} };
await stepVoice(id, ctx);
await stepMouth(id, ctx);
if (process.argv[3] === 'mix') await stepMix(id, ctx);
console.log(dir);
process.exit(0);
