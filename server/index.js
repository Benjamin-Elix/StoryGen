// StoryGen Studio – webserver.
// Start: npm start  (eller dobbeltklikk start.bat)  ->  http://localhost:3000
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { ROOT, PUBLIC_DIR, PROJECTS_DIR, PORT, HOST } from './config.js';
import { getSettings, saveSettings, publicSettings } from './settings.js';
import { createProject, getProject, saveProject, listProjects, deleteProject, projectDir, projectPath, summary, slugify, validId, hash } from './store.js';
import { startJob, getJob, cancelJob, isRunning } from './jobs.js';
import { runAuto, runScript, runAssets, runRender, runRegenImage, voiceKey, projectVoices, imageKey, mixKey, isCartoon, isPoly, hasActors, hasMouth } from './pipeline/build.js';
import { buildTimeline } from './pipeline/timeline.js';
import { generateIdeas, claudeEnabled } from './pipeline/script.js';
import { voicePreview, listEdgeVoices, cleanForSpeech } from './pipeline/tts.js';
import { gpuHealth, gpuStatus, gpuInstalled, startGpuProcess, stopGpu, soundInstalled } from './pipeline/images.js';
import { missingSounds, unplannedScenes, soundOn } from './pipeline/sounds.js';
import { findFfmpeg, detectEncoders } from './pipeline/ffmpeg.js';
import { MOOD_LIST } from './pipeline/music.js';
import { CUES, CUE_LIST } from './pipeline/cues.js';
import {
  CATEGORIES,
  LENGTHS,
  FORMATS,
  VOICES,
  CAPTION_STYLES,
  getCategory,
  defaultVoiceFor,
  VIDEO_LANGUAGE,
} from '../public/shared/categories.js';
import { THEME_LIST } from '../public/shared/themes.js';
import { normalizeCast, cleanStage } from '../public/shared/toon/data.js';
import { isLocalVoice, validVoice } from '../public/shared/voices.js';
import { normalizeCast3d, cleanStage3d, cleanDialogue } from '../public/shared/poly/data.js';
import { cleanSound } from '../public/shared/sound.js';
import { cleanLife } from '../public/shared/toon/life.js';

// Animasjonsstil: bilder med 3D-dybde (standard) eller tegnefilm med snakkende figurer.
const ANIMATIONS = ['images', 'cartoon', 'lowpoly'];

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '25mb' }));

// Bare lokale forespørsler (appen er ment å kjøre på din egen maskin).
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)) {
    return res.status(403).json({ error: 'Ikke tillatt' });
  }
  next();
});

app.use(express.static(PUBLIC_DIR, { extensions: ['html'], maxAge: 0 }));
app.use('/files', express.static(PROJECTS_DIR, { maxAge: '1h', fallthrough: false }));

const wrap = (fn) => (req, res) => {
  Promise.resolve(fn(req, res)).catch((e) => {
    console.error(e);
    res.status(e.status || 500).json({ error: e.message || String(e) });
  });
};

function httpError(status, msg) {
  const e = new Error(msg);
  e.status = status;
  return e;
}

function mustProject(id) {
  if (!validId(id)) throw httpError(400, 'Ugyldig id');
  const p = getProject(id);
  if (!p) throw httpError(404, 'Fant ikke prosjektet');
  return p;
}

// ------------------------------------------------------------------ meta / status

app.get(
  '/api/meta',
  wrap(async (req, res) => {
    res.json({
      categories: CATEGORIES,
      lengths: LENGTHS,
      formats: FORMATS,
      voices: VOICES,
      captionStyles: CAPTION_STYLES,
      themes: THEME_LIST,
      moods: MOOD_LIST,
      cues: CUE_LIST,
      settings: publicSettings(),
    });
  }),
);

app.get(
  '/api/status',
  wrap(async (req, res) => {
    let ffmpeg = null;
    let encoders = null;
    try {
      ffmpeg = findFfmpeg();
      encoders = detectEncoders();
    } catch (e) {
      ffmpeg = null;
    }
    const health = await gpuHealth();
    const s = getSettings();
    res.json({
      ffmpeg: Boolean(ffmpeg),
      encoders,
      gpu: { ...gpuStatus(), health },
      // Stemningslyd (lyd-AI på skjermkortet) er installert.
      sound: soundInstalled(),
      claude: claudeEnabled(s),
      claudeKey: Boolean(s.anthropicApiKey),
      scriptProvider: s.scriptProvider,
      imageProvider: s.imageProvider,
      pollinationsKey: Boolean(s.pollinationsKey),
      dataDir: PROJECTS_DIR,
    });
  }),
);

app.post(
  '/api/gpu/start',
  wrap(async (req, res) => {
    if (!gpuInstalled()) throw httpError(400, 'Lokal GPU er ikke installert. Kjør install-gpu.bat først.');
    startGpuProcess();
    res.json({ ok: true });
  }),
);

app.post(
  '/api/gpu/stop',
  wrap(async (req, res) => {
    stopGpu();
    res.json({ ok: true });
  }),
);

// ------------------------------------------------------------------ innstillinger

app.get('/api/settings', (req, res) => res.json(publicSettings()));
app.put(
  '/api/settings',
  wrap(async (req, res) => {
    saveSettings(req.body || {});
    res.json(publicSettings());
  }),
);

// ------------------------------------------------------------------ stemmer og idéer

app.get(
  '/api/voices',
  wrap(async (req, res) => {
    const lang = String(req.query.lang || 'en');
    const curated = VOICES.filter((v) => v.lang === lang);
    let all = [];
    try {
      const prefix = lang === 'no' ? 'nb-' : `${lang}-`;
      all = (await listEdgeVoices()).filter((v) => v.locale.toLowerCase().startsWith(prefix.toLowerCase()));
    } catch {
      all = [];
    }
    res.json({ curated, all });
  }),
);

app.get(
  '/api/voices/preview',
  wrap(async (req, res) => {
    const voice = String(req.query.voice || '');
    if (!validVoice(voice)) throw httpError(400, 'Ugyldig stemme');
    // De lokale stemmene har ferdige lydprøver, så de kan høres før modellen er lastet ned.
    if (isLocalVoice(voice)) return res.sendFile(path.join(ROOT, 'public', 'voices', `${voice.slice(2)}.mp3`));
    const rate = Math.max(-50, Math.min(50, Number(req.query.rate || 0)));
    const file = await voicePreview(voice, rate, String(req.query.lang || 'en'));
    res.type('audio/mpeg').sendFile(file);
  }),
);

app.post(
  '/api/ideas',
  wrap(async (req, res) => {
    const { categoryId, topic } = req.body || {};
    const ideas = await generateIdeas({ categoryId, language: VIDEO_LANGUAGE, topic: String(topic || '').slice(0, 200), count: 6 }, getSettings());
    res.json({ ideas });
  }),
);

// ------------------------------------------------------------------ prosjekter

const STYLE_KEYS = [
  'pixels',
  'captionStyle',
  'captionPos',
  'themeId',
  'accent',
  'titleCard',
  'outro',
  'progressBar',
  'watermark',
  'music',
  'musicMood',
  'musicAuto',
  'musicVolume',
  'sfx',
  'particles',
  'motion',
  'depth',
  'grain',
  'thumbScene',
  'ambience',
  'ambienceVolume',
  'life',
];

function defaultStyle(cat, settings, body = {}) {
  return {
    captionStyle: body.captionStyle || settings.defaultCaptionStyle || 'pop',
    captionPos: 'auto',
    themeId: null,
    accent: null,
    titleCard: true,
    outro: true,
    progressBar: false,
    watermark: settings.channelName || '',
    music: body.music !== false,
    musicMood: cat.music,
    // Musikken følger historien scene for scene (false = én stemning i hele videoen).
    musicAuto: true,
    musicVolume: 0.6,
    sfx: true,
    // Stemningslyd og lydeffekter laget av lyd-AI-en på skjermkortet (når den er installert).
    ambience: true,
    ambienceVolume: 1,
    // Tegnefilm: liv i bakgrunnen (skyer, fugler, vær, trafikk) i takt med lydeffektene.
    life: true,
    particles: 1,
    motion: 1,
    depth: 1,
    grain: 1,
    thumbScene: 0,
    // 3D-stilen: hvor store pikslene er (sharp | fine | normal | retro)
    pixels: 'fine',
  };
}

function staleInfo(p) {
  const out = { voice: 0, images: 0, voiceIds: [], imageIds: [], depth: 0, mouth: 0, sound: 0, timeline: false, mix: false, video: false };
  const scenes = p.script?.scenes || [];
  if (!scenes.length) return out;
  const assets = p.assets?.scenes || {};
  // Dybdekart (3D-effekten) lages med lokal GPU – bare aktuelt når den er installert og effekten er på.
  // Tegnefilm får svak dybde i bakgrunnene og munnbevegelser (leppesynk) for hver scene.
  // Tegnefilm har eget kamera, så dybden følger ikke «Kamerabevegelse» der.
  const cartoon = isCartoon(p);
  const poly = isPoly(p);
  const voices = projectVoices(p);
  const wantDepth = !poly && gpuInstalled() && (p.style?.depth ?? 1) > 0 && (cartoon || (p.style?.motion ?? 1) > 0);
  for (const s of scenes) {
    const a = assets[s.id];
    if (!a?.audio || a.audioHash !== voiceKey(s, p, voices) || a.voice === 'windows') {
      out.voice++;
      out.voiceIds.push(s.id);
    }
    if (poly) {
      // 3D-stilen bruker ingen bilder.
    } else if (!a?.image || a.imageHash !== imageKey(s, { ...p, assets: { scenes: assets } })) {
      out.images++;
      out.imageIds.push(s.id);
    } else if (wantDepth && !(a.depth && a.depthOf === a.image)) {
      out.depth++;
    }
    if (hasActors(p) && a?.audio && !out.voiceIds.includes(s.id) && !hasMouth(a)) out.mouth++;
  }
  // Stemningslyd som ikke er laget ennå (og scener uten lydplan). Som dybdekartene gjør ikke dette videoen
  // «utdatert» – lydene lages neste gang du lager forhåndsvisning eller video.
  if (soundOn(p) && soundInstalled()) out.sound = missingSounds(p, projectDir(p.id)) + unplannedScenes(p).length;
  if (!out.voice) {
    try {
      const tl = buildTimeline(p);
      // Temaet vises live i forhåndsvisningen og tas med ved rendering – ikke regn det som en endring her.
      const norm = (x) => JSON.stringify({ ...x, themeId: null });
      out.timeline = !p.timeline || norm(tl) !== norm(p.timeline);
      out.mix = !p.assets?.mix || mixKey(tl, p) !== p.assets.mixHash;
    } catch {
      out.timeline = true;
      out.mix = true;
    }
  } else {
    out.timeline = true;
    out.mix = true;
  }
  out.video =
    !p.outputs?.video ||
    out.voice > 0 ||
    out.images > 0 ||
    out.mouth > 0 ||
    out.timeline ||
    out.mix ||
    p.outputs.renderKey !== hash(p.timeline, p.style, p.assets?.mixHash);
  return out;
}

function fullProject(p) {
  // caps: hva denne maskinen kan lage (lydfeltene vises bare når lyd-AI-en er installert).
  return { project: p, job: getJob(p.id), stale: staleInfo(p), caps: { sound: soundInstalled() } };
}

app.get('/api/projects', (req, res) => res.json({ projects: listProjects() }));

app.post(
  '/api/projects',
  wrap(async (req, res) => {
    const b = req.body || {};
    const idea = String(b.idea || '').trim().slice(0, 1000);
    if (idea.length < 3) throw httpError(400, 'Skriv inn en idé først');
    const settings = getSettings();
    const cat = getCategory(b.categoryId);
    const language = VIDEO_LANGUAGE;
    const format = FORMATS.some((f) => f.id === b.format) ? b.format : 'landscape';
    const length = format === 'shorts' ? 'short' : LENGTHS.some((l) => l.id === b.length) ? b.length : 'medium';
    const voiceOk = isLocalVoice(b.voice) || /^en-[A-Z]{2}-\w+Neural$/.test(String(b.voice || ''));
    const voiceId = voiceOk ? b.voice : settings.defaultVoice || defaultVoiceFor(cat.id, language);
    const p = createProject({
      idea,
      extra: String(b.extra || '').slice(0, 1000),
      categoryId: cat.id,
      language,
      format,
      length,
      voice: { id: voiceId, rate: Number.isFinite(Number(b.rate)) ? Number(b.rate) : cat.rate, pitch: 0 },
      imageProvider: ['auto', 'local', 'pollinations', 'procedural'].includes(b.imageProvider) ? b.imageProvider : 'auto',
      animation: ANIMATIONS.includes(b.animation) ? b.animation : 'images',
      storytelling: b.storytelling === 'story' ? 'story' : 'host',
      style: defaultStyle(cat, settings, b),
      script: null,
      assets: { scenes: {} },
      outputs: {},
    });
    const mode = b.mode === 'script' ? 'script' : 'auto';
    startJob(p.id, mode, (ctx) => (mode === 'auto' ? runAuto(p.id, ctx) : runScript(p.id, ctx)), { heavy: mode === 'auto' });
    res.json(fullProject(getProject(p.id)));
  }),
);

app.get(
  '/api/projects/:id',
  wrap(async (req, res) => {
    const p = mustProject(req.params.id);
    // Nettleseren spør ofte mens en jobb kjører. Er prosjektet uendret, sendes bare jobbstatusen
    // (lange videoer har store prosjektfiler).
    if (req.query.since && req.query.since === p.updatedAt) {
      return res.json({ unchanged: true, updatedAt: p.updatedAt, job: getJob(p.id) });
    }
    res.json(fullProject(p));
  }),
);

const sid = () => `s${crypto.randomBytes(4).toString('hex')}`;
const cleanStr = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

app.put(
  '/api/projects/:id',
  wrap(async (req, res) => {
    const p = mustProject(req.params.id);
    const b = req.body || {};
    if (ANIMATIONS.includes(b.animation)) p.animation = b.animation;
    if (['host', 'story'].includes(b.storytelling)) p.storytelling = b.storytelling;
    if (b.script && typeof b.script === 'object') {
      const s = b.script;
      const scenes = Array.isArray(s.scenes) ? s.scenes : p.script?.scenes || [];
      // Tegnefilm: figurene (utseende fra faste valg) og regien per scene.
      const cast = Array.isArray(s.cast) ? normalizeCast(s.cast) : p.script?.cast;
      const cast3d = Array.isArray(s.cast3d) ? normalizeCast3d(s.cast3d) : p.script?.cast3d;
      // Lydplanen per scene: beholdes når den ikke er med i forespørselen (f.eks. planlagt mens appen var åpen).
      const prevSound = new Map((p.script?.scenes || []).filter((x) => x.sound).map((x) => [x.id, x.sound]));
      p.script = {
        ...(p.script || {}),
        title: cleanStr(s.title ?? p.script?.title, 120) || p.idea,
        description: cleanStr(s.description ?? p.script?.description, 5000),
        tags: Array.isArray(s.tags) ? s.tags.map((t) => String(t).trim().slice(0, 60)).filter(Boolean).slice(0, 30) : p.script?.tags || [],
        thumbnailText: cleanStr(s.thumbnailText ?? p.script?.thumbnailText, 60),
        ...(cast ? { cast } : {}),
        ...(cast3d ? { cast3d } : {}),
        scenes: scenes
          .map((x) => ({
            id: typeof x.id === 'string' && /^s[0-9a-f]{8}$/.test(x.id) ? x.id : sid(),
            narration: cleanForSpeech(cleanStr(x.narration, 3000)),
            imagePrompt: cleanStr(x.imagePrompt, 800),
            onScreenText: cleanStr(x.onScreenText, 60),
            ...(Number(x.hold) > 0 ? { hold: Math.min(8, Math.round(Number(x.hold) * 10) / 10) } : {}),
            ...(CUES[x.music] ? { music: x.music } : {}),
            ...(x.motion ? { motion: cleanStr(x.motion, 20) } : {}),
            ...(typeof x.chapter === 'string' && x.chapter.trim() ? { chapter: x.chapter.trim().slice(0, 80) } : {}),
            ...(() => {
              const st = cleanStage(x.stage, cast || []);
              return st ? { stage: st } : {};
            })(),
            ...(() => {
              const st = cleanStage3d(x.stage3d, cast3d || []);
              return st ? { stage3d: st } : {};
            })(),
            // Fortelling: replikkene. Fortellerteksten er alltid det samme som replikkene til sammen.
            ...(() => {
              const d = cleanDialogue(x.dialogue, cast3d || [], cleanForSpeech);
              return d ? { dialogue: d, narration: d.map((l) => l.text).join(' ') } : {};
            })(),
            ...(() => {
              if (!('sound' in x)) return prevSound.has(x.id) ? { sound: prevSound.get(x.id) } : {};
              const snd = cleanSound(x.sound);
              return snd ? { sound: snd } : {};
            })(),
            // Tegnefilm: håndvalgt liv i bakgrunnen (mangler = automatisk ut fra lyd og bakgrunn).
            ...(() => {
              const life = cleanLife(x.life);
              return life ? { life } : {};
            })(),
          }))
          // Videoer på 2 timer har flere hundre scener.
          .slice(0, 3000),
      };
      if (p.status === 'draft') p.status = 'scripted';
    }
    if (b.style && typeof b.style === 'object') {
      p.style = { ...(p.style || {}) };
      for (const k of STYLE_KEYS) if (k in b.style) p.style[k] = b.style[k];
    }
    if (b.voice && typeof b.voice === 'object') {
      p.voice = {
        id: validVoice(b.voice.id) ? String(b.voice.id) : p.voice.id,
        rate: Math.max(-50, Math.min(50, Number(b.voice.rate ?? p.voice.rate) || 0)),
        pitch: Math.max(-30, Math.min(30, Number(b.voice.pitch ?? p.voice.pitch) || 0)),
      };
    }
    if (['auto', 'local', 'pollinations', 'procedural'].includes(b.imageProvider)) p.imageProvider = b.imageProvider;
    if (b.categoryId) p.categoryId = getCategory(b.categoryId).id;
    if (typeof b.idea === 'string' && b.idea.trim().length > 2) p.idea = b.idea.trim().slice(0, 1000);
    if (typeof b.extra === 'string') p.extra = b.extra.slice(0, 1000);
    if (FORMATS.some((f) => f.id === b.format)) p.format = b.format;
    if (LENGTHS.some((l) => l.id === b.length)) p.length = p.format === 'shorts' ? 'short' : b.length;
    saveProject(p);
    res.json(fullProject(p));
  }),
);

app.delete(
  '/api/projects/:id',
  wrap(async (req, res) => {
    mustProject(req.params.id);
    if (isRunning(req.params.id)) cancelJob(req.params.id);
    await new Promise((r) => setTimeout(r, 300));
    deleteProject(req.params.id);
    res.json({ ok: true });
  }),
);

function jobRoute(kind, fn, opts) {
  return wrap(async (req, res) => {
    const p = mustProject(req.params.id);
    if (kind !== 'script' && kind !== 'auto' && !p.script?.scenes?.length) throw httpError(400, 'Lag manus først');
    if (kind !== 'script' && p.script?.scenes?.length) {
      const empty = p.script.scenes.findIndex((s) => !String(s.narration || '').trim());
      if (empty >= 0) throw httpError(400, `Scene ${empty + 1} mangler fortellertekst. Skriv noe eller slett scenen.`);
    }
    startJob(p.id, kind, (ctx) => fn(p.id, ctx, req), opts);
    res.json(fullProject(getProject(p.id)));
  });
}

// ?fresh=1: skriv hele manuset på nytt (ellers fortsetter et halvferdig langt manus der det stoppet).
app.post('/api/projects/:id/script', jobRoute('script', (id, ctx, req) => runScript(id, ctx, { fresh: req.query.fresh === '1' }), { heavy: false }));
app.post('/api/projects/:id/assets', jobRoute('assets', (id, ctx) => runAssets(id, ctx)));
app.post('/api/projects/:id/render', jobRoute('render', (id, ctx) => runRender(id, ctx)));
app.post('/api/projects/:id/auto', jobRoute('auto', (id, ctx) => runAuto(id, ctx)));
app.post(
  '/api/projects/:id/scenes/:sid/image',
  jobRoute('image', (id, ctx, req) => runRegenImage(id, String(req.params.sid), ctx)),
);

app.post(
  '/api/projects/:id/cancel',
  wrap(async (req, res) => {
    mustProject(req.params.id);
    res.json({ ok: cancelJob(req.params.id) });
  }),
);

app.get(
  '/api/projects/:id/download/:kind',
  wrap(async (req, res) => {
    const p = mustProject(req.params.id);
    const o = p.outputs || {};
    const base = slugify(p.script?.title || p.idea);
    const map = {
      video: [o.video, `${base}.mp4`],
      thumbnail: [o.thumbnail, `${base}-thumbnail.jpg`],
      srt: [o.srt, `${base}.srt`],
      vtt: [o.vtt, `${base}.vtt`],
      meta: [o.meta, `${base}-youtube.txt`],
    };
    const m = map[req.params.kind];
    if (!m || !m[0]) throw httpError(404, 'Filen finnes ikke ennå');
    res.download(projectPath(p.id, m[0]), m[1]);
  }),
);

app.post(
  '/api/projects/:id/open-folder',
  wrap(async (req, res) => {
    const p = mustProject(req.params.id);
    const dir = projectDir(p.id);
    const target = p.outputs?.video ? path.join(dir, p.outputs.video) : dir;
    if (process.platform === 'win32') {
      spawn('explorer.exe', p.outputs?.video ? [`/select,${target}`] : [dir], { detached: true, stdio: 'ignore' }).unref();
    } else if (process.platform === 'darwin') {
      spawn('open', [dir], { detached: true, stdio: 'ignore' }).unref();
    } else {
      spawn('xdg-open', [dir], { detached: true, stdio: 'ignore' }).unref();
    }
    res.json({ ok: true });
  }),
);

app.get('/api/projects-summary/:id', wrap(async (req, res) => res.json(summary(mustProject(req.params.id)))));

// SPA-fallback
app.get(/^\/(?!api\/|files\/).*/, (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));

app.use((err, req, res, next) => {
  void next;
  if (err && err.status === 404) return res.status(404).json({ error: 'Ikke funnet' });
  console.error(err);
  res.status(500).json({ error: err?.message || 'Serverfeil' });
});

const server = app.listen(PORT, HOST, () => {
  const url = `http://localhost:${PORT}`;
  console.log('');
  console.log('  ███ StoryGen Studio kjører ███');
  console.log(`  Åpne ${url} i nettleseren.`);
  console.log('  Trykk Ctrl+C for å stoppe.');
  console.log('');
  try {
    findFfmpeg();
  } catch (e) {
    console.warn(`  ADVARSEL: ${e.message}`);
  }
  if (process.argv.includes('--open')) openBrowser(url);
});

function openBrowser(url) {
  const cmd = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd[0], cmd[1], { detached: true, stdio: 'ignore' }).unref();
}

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} er opptatt – StoryGen kjører sannsynligvis allerede. Åpne http://localhost:${PORT}`);
    if (process.argv.includes('--open')) openBrowser(`http://localhost:${PORT}`);
    process.exit(1);
  }
  throw e;
});

const shutdown = () => {
  stopGpu();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

// Ryd opp halvferdige filer fra forrige kjøring
try {
  for (const id of fs.readdirSync(PROJECTS_DIR)) {
    if (!validId(id)) continue;
    const dir = path.join(PROJECTS_DIR, id);
    for (const f of fs.readdirSync(dir)) if (f.includes('.part.') || f.endsWith('.tmp.wav')) fs.unlinkSync(path.join(dir, f));
  }
} catch {
  /* ignorer */
}
