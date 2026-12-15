// Røyktest: lager en hel video fra idé til MP4 uten nettleser.
// Bruk:  node scripts/smoke-test.js [--idea "..."] [--category what-if] [--format shorts|landscape]
//        [--length short|medium] [--images auto|local|pollinations|procedural] [--animation images|cartoon|lowpoly] [--delete]
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { createProject, getProject, deleteProject, projectDir } from '../server/store.js';
import { runAuto } from '../server/pipeline/build.js';
import { findFfmpeg } from '../server/pipeline/ffmpeg.js';
import { stopGpu } from '../server/pipeline/images.js';
import { getCategory, defaultVoiceFor, VIDEO_LANGUAGE } from '../public/shared/categories.js';

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : def;
};

const categoryId = arg('category', 'what-if');
const cat = getCategory(categoryId);
const language = VIDEO_LANGUAGE;
const format = arg('format', 'shorts');
const p = createProject({
  idea: arg('idea', cat.examples[language]?.[0] || cat.examples.en[0]),
  extra: '',
  categoryId: cat.id,
  language,
  format,
  length: arg('length', 'short'),
  voice: { id: defaultVoiceFor(cat.id, language), rate: cat.rate, pitch: 0 },
  imageProvider: arg('images', 'auto'),
  animation: ['cartoon', 'lowpoly'].includes(arg('animation', 'images')) ? arg('animation') : 'images',
  style: {
    captionStyle: arg('captions', 'pop'),
    captionPos: 'auto',
    themeId: null,
    accent: null,
    titleCard: true,
    outro: true,
    progressBar: false,
    watermark: arg('watermark', ''),
    music: true,
    musicMood: cat.music,
    musicVolume: 0.6,
    sfx: true,
    particles: 1,
    motion: 1,
    grain: 1,
    thumbScene: 0,
  },
  script: null,
  assets: { scenes: {} },
  outputs: {},
});
console.log(`Prosjekt ${p.id}: «${p.idea}» (${cat.name}, ${format}${p.animation === 'cartoon' ? ', tegnefilm' : ''})`);

let lastStage = '';
const t0 = Date.now();
const ctx = {
  progress(prog, stage, detail) {
    const s = `${typeof prog === 'number' ? `${Math.round(prog * 100)}%` : ''} ${stage || ''} ${detail || ''}`.trim();
    if (stage && stage !== lastStage) {
      lastStage = stage;
      console.log(`  → ${s}`);
    }
  },
  log: (m) => console.log(`    ${m}`),
  check() {},
  onCancel() {},
  cancelled: false,
};

try {
  await runAuto(p.id, ctx);
  const done = getProject(p.id);
  const dir = projectDir(p.id);
  const video = path.join(dir, done.outputs.video);
  console.log(`\nFerdig på ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log(`Tittel: ${done.script.title}`);
  console.log(`Scener: ${done.script.scenes.length}, lengde: ${done.timeline.duration.toFixed(1)} s`);
  console.log(`Video: ${video}`);
  const r = spawnSync(findFfmpeg(), ['-hide_banner', '-i', video], { encoding: 'utf8' });
  console.log((r.stderr || '').split('\n').filter((l) => /Duration|Stream/.test(l)).join('\n'));
  if (process.argv.includes('--delete')) deleteProject(p.id);
} catch (e) {
  console.error('FEIL:', e);
  process.exitCode = 1;
} finally {
  stopGpu();
}
