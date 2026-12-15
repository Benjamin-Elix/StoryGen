// Produksjonsløypa: manus -> stemme -> bilder -> tidslinje/lydmiks -> video + miniatyrbilde + undertekster.
// Alt mellomlagres per scene (hash av innhold), så bare det du endrer lages på nytt.
import fs from 'node:fs';
import path from 'node:path';
import { getProject, saveProject, projectDir, hash, slugify } from '../store.js';
import { getSettings } from '../settings.js';
import { generateScript, claudeEnabled, planSounds } from './script.js';
import { room, ensureKokoro, kokoroInstalled, speak, writeMonoWav, KOKORO_SR } from './kokoro.js';
import { castVoices, isLocalVoice, edgeTwin, localVoice } from '../../public/shared/voices.js';
import { normalizeCast3d, defaultCast3d } from '../../public/shared/poly/data.js';
import { decodeAudio } from './ffmpeg.js';
import { synthEdge, synthSapi, alignWords, estimateWords } from './tts.js';
import { resolveImageProvider, generateImage, ensureGpuServer, depthMap, gpuInstalled, gpuHealth, soundInstalled, ensureSoundModel, generateSound } from './images.js';
import { soundOn, soundRequests, soundFile, soundLayout, unplannedScenes, AMBIENCE_NEGATIVE, EFFECT_NEGATIVE, SOUND_STEPS } from './sounds.js';
import { audioDuration, buildMix } from './audio.js';
import { buildTimeline } from './timeline.js';
import { renderVideo, formatSecs } from './render.js';
import { renderThumbnail } from './thumbnail.js';
import { toSRT, toVTT } from '../../public/shared/captions.js';
import { getCategory, getLength, sceneEstimate, scriptCalls } from '../../public/shared/categories.js';
import { descriptionWithChapters } from '../../public/shared/chapters.js';
import { hashString } from '../../public/shared/rng.js';
import { TOON_BG_STYLE, TOON_BG_NEGATIVE } from '../../public/shared/toon/data.js';
import { lipSync, mouthKey } from './lipsync.js';
import { polySfx } from '../../public/shared/poly/stage.js';

/** Tegnefilm-modus: figurer som snakker foran enkle tegnede bakgrunner (i stedet for bilder med 3D-dybde). */
export const isCartoon = (p) => p?.animation === 'cartoon';

/** 3D-modus (low-poly): alt bygges og animeres i 3D, så det trengs verken bilder eller dybdekart. */
export const isPoly = (p) => p?.animation === 'lowpoly';

/** Figurer som snakker (munnen følger stemmen). */
export const hasActors = (p) => isCartoon(p) || isPoly(p);

const fileOk = (f) => {
  try {
    return fs.statSync(f).size > 0;
  } catch {
    return false;
  }
};

// Lager en "under-ctx" som mapper fremdrift 0–1 til [from, to] av totalen.
function sub(ctx, from, to) {
  return {
    ...ctx,
    progress: (p, stage, detail) => ctx.progress(typeof p === 'number' ? from + (to - from) * p : undefined, stage, detail),
    log: ctx.log,
    check: ctx.check,
    onCancel: ctx.onCancel,
  };
}

function load(id) {
  const p = getProject(id);
  if (!p) throw new Error('Prosjektet finnes ikke');
  p.assets = p.assets || {};
  p.assets.scenes = p.assets.scenes || {};
  p.outputs = p.outputs || {};
  return p;
}

// Lagrer endringer i assets uten å overskrive samtidige redigeringer av manus/stil.
function patchProject(id, fn) {
  const p = load(id);
  fn(p);
  saveProject(p);
  return p;
}

function cleanupFiles(id) {
  const p = load(id);
  const dir = projectDir(id);
  const keep = new Set();
  for (const s of Object.values(p.assets.scenes)) {
    if (s.audio) keep.add(s.audio.replace(/\\/g, '/'));
    if (s.image) keep.add(s.image.replace(/\\/g, '/'));
    if (s.depth) keep.add(s.depth.replace(/\\/g, '/'));
  }
  // Lyder beholdes så lenge en scene fortsatt bruker dem (de er dyre å lage på nytt).
  const usedSounds = new Set(soundRequests(p, Infinity).map((r) => r.key));
  for (const [key, rel] of Object.entries(p.assets.sounds || {})) if (usedSounds.has(key)) keep.add(rel);
  for (const sub of ['audio', 'images', 'sounds']) {
    let files = [];
    try {
      files = fs.readdirSync(path.join(dir, sub));
    } catch {
      files = [];
    }
    for (const f of files) {
      if (!keep.has(`${sub}/${f}`)) {
        try {
          fs.unlinkSync(path.join(dir, sub, f));
        } catch {
          /* ignorer */
        }
      }
    }
  }
}

// ------------------------------------------------------------------ manus

// Nøkkel for et halvferdig manus (lange videoer): byttes idé, kategori eller lengde, starter manuset på nytt.
export function draftKey(p) {
  return hash(p.idea, p.extra || '', p.categoryId, p.length, p.format, p.language, 'draft1', ...(isCartoon(p) ? ['toon'] : isPoly(p) ? (p.storytelling === 'story' ? ['poly', 'story'] : ['poly']) : []));
}

export async function stepScript(id, ctx, { fresh = false } = {}) {
  const p = load(id);
  ctx.progress(0.02, 'Skriver manus …', '');
  const key = draftKey(p);
  const draft = !fresh && p.scriptDraft?.key === key ? p.scriptDraft : null;
  const script = await generateScript(
    { idea: p.idea, categoryId: p.categoryId, language: p.language, format: p.format, length: p.length, extra: p.extra, animation: p.animation, storytelling: p.storytelling },
    getSettings(),
    ctx,
    {
      draft,
      // Lagres etter hvert kapittel, så en avbrutt eller feilet jobb kan fortsette der den stoppet.
      saveDraft: (d) =>
        patchProject(id, (q) => {
          q.scriptDraft = { ...d, key, savedAt: new Date().toISOString() };
        }),
    },
  );
  ctx.check();
  patchProject(id, (q) => {
    q.script = script;
    delete q.scriptDraft;
    q.status = 'scripted';
    q.timeline = null;
    q.outputs = {};
  });
  ctx.progress(1, 'Manus ferdig');
}

// ------------------------------------------------------------------ stemme

/** «1 scene» / «3 scener» */
const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/** Er scenen delt i replikker som sies av ulike stemmer? (bare 3D-stilen) */
const spokenLines = (scene, p) => (isPoly(p) && Array.isArray(scene.dialogue) && scene.dialogue.length ? scene.dialogue : null);

/** Stemmen til hver figur i prosjektet. */
export function projectVoices(p) {
  const cast = normalizeCast3d(p.script?.cast3d);
  return castVoices(cast.length ? cast : defaultCast3d(p.categoryId), p.voice?.id);
}

/** Humøret i scenen når det er oppgitt (3D og tegnefilm). Brukes til fremføringen av fortellerstemmen. */
const sceneMood = (s) => s.stage3d?.mood || s.stage?.mood || 'neutral';
// Rommet figurene snakker i. Fortelleren står alltid nær og nesten tørt.
const ROOMS = { castle: [0.6, 0.16], rome: [0.5, 0.14], lab: [0.35, 0.12], room: [0.25, 0.12], graveyard: [0.3, 0.1], lighthouse: [0.35, 0.12], underwater: [0.5, 0.2], space: [0.5, 0.14], city: [0.25, 0.1] };

export function voiceKey(scene, p, voices = projectVoices(p)) {
  const v = p.voice || {};
  const lines = spokenLines(scene, p);
  if (!lines) return hash(scene.narration, v.id, v.rate || 0, v.pitch || 0, sceneMood(scene), scene.stage3d?.place || '', 'v3');
  return hash(lines.map((l) => [l.who, l.text, l.mood || '', l.who === 'narrator' ? v.id : voices[l.who] || v.id]), v.rate || 0, v.pitch || 0, sceneMood(scene), scene.stage3d?.place || '', 'd2');
}

// Pause mellom replikker (sekunder): kort når noen svarer, litt lengre når fortelleren tar over.
/** Følelsen en replikk leses med: sin egen, ellers scenens (fortelleren bruker den dempet, se NARRATE). */
const NARRATE = { angry: 'determined', rage: 'determined', scared: 'thinking', smug: 'neutral', surprised: 'excited', happy: 'happy', excited: 'excited', sad: 'sad', thinking: 'thinking', determined: 'determined' };
const delivery = (l, s) => (l.who && l.who !== 'narrator' ? l.mood || sceneMood(s) : (l.mood && l.mood !== 'neutral' ? l.mood : NARRATE[sceneMood(s)]) || 'neutral');
const lineGap = (a, b) => (a.who === b.who ? 0.16 : a.who === 'narrator' || b.who === 'narrator' ? 0.34 : 0.2);

export async function stepVoice(id, ctx) {
  const p = load(id);
  if (!p.script?.scenes?.length) throw new Error('Lag manus først');
  const dir = projectDir(id);
  fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
  const voice = p.voice;
  const voices = projectVoices(p);
  const todo = p.script.scenes.filter((s) => {
    const a = p.assets.scenes[s.id];
    return !(a && a.audioHash === voiceKey(s, p, voices) && a.voice !== 'windows' && fileOk(path.join(dir, a.audio)));
  });
  const total = todo.length;
  const all = p.script.scenes.length;
  ctx.progress(
    0,
    'Lager stemme …',
    !total ? 'Alt er klart fra før' : total === all ? count(total, 'scene', 'scener') : `${total} av ${all} scener må lages på nytt`,
  );
  if (!total) return void ctx.progress(1);

  // De naturlige stemmene kjører på PC-en. Går ikke det (f.eks. uten nett første gang), brukes nettstemmen som ligner mest.
  const wanted = new Set(todo.flatMap((s) => (spokenLines(s, p) || [{ who: 'narrator' }]).map((l) => (l.who === 'narrator' ? voice.id : voices[l.who] || voice.id))));
  let localOk = false;
  if ([...wanted].some(isLocalVoice)) {
    try {
      await ensureKokoro(ctx);
      localOk = true;
    } catch (e) {
      if (e?.cancelled) throw e;
      ctx.log(`De naturlige stemmene kunne ikke hentes: ${e.message} Bruker nettstemmer som ligner.`);
    }
    ctx.progress(0, 'Lager stemme …', count(total, 'scene', 'scener'));
  } else localOk = kokoroInstalled();

  let done = 0;
  const results = {};
  const fellBack = [];
  const sceneNo = (s) => p.script.scenes.indexOf(s) + 1;
  // Ferdige scener lagres underveis (lange videoer har hundrevis av scener), så ingenting går tapt ved avbrudd.
  let unsaved = new Set();
  let lastSave = Date.now();
  const flush = () => {
    if (!unsaved.size) return;
    const ids = [...unsaved];
    unsaved = new Set();
    lastSave = Date.now();
    patchProject(id, (q) => {
      for (const sid of ids) q.assets.scenes[sid] = { ...(q.assets.scenes[sid] || {}), ...results[sid] };
    });
  };
  const pitchOf = (vid) => (vid === voice.id ? voice.pitch || 0 : 0);

  /** Én nettstemme. Lykkes den ikke, og de lokale stemmene finnes, leses teksten av en av dem. */
  const edgeLine = async (text, vid, delays) => {
    const tw = edgeTwin(vid);
    return synthEdge({ text, voice: tw.id, rate: voice.rate || 0, pitch: tw.pitch + pitchOf(vid) }, { check: ctx.check, ...(delays ? { delays } : {}) });
  };
  const localLine = async (text, vid, mood) => {
    const r = await speak({ text, voice: vid, mood, rate: voice.rate || 0, pitch: pitchOf(vid), check: ctx.check });
    return { pcm: r.pcm, words: r.words, duration: r.duration };
  };
  let warned = false;
  /** Leser én replikk som rå lyd (24 kHz) med tid per ord. */
  const line = async (text, vid, tmp, mood) => {
    if (isLocalVoice(vid) && localOk) {
      try {
        return await localLine(text, vid, mood);
      } catch (e) {
        if (e?.cancelled) throw e;
        if (!warned) ctx.log(`Lokal stemme feilet (${e.message}) – bruker nettstemme.`);
        warned = true;
      }
    }
    const { audio, boundaries } = await edgeLine(text, vid);
    fs.writeFileSync(tmp, audio);
    try {
      const pcm = await decodeAudio(tmp, KOKORO_SR, 1);
      const duration = pcm.length / KOKORO_SR;
      return { pcm, duration, words: alignWords(text, boundaries, duration) };
    } finally {
      fs.rmSync(tmp, { force: true });
    }
  };

  /** Hele scenen: én fortellertekst, eller alle replikkene etter hverandre. */
  const scene = async (s, key) => {
    const lines = spokenLines(s, p);
    const base = `audio/${s.id}-${key.slice(0, 8)}`;
    if (!lines && !(isLocalVoice(voice.id) && localOk)) {
      const { audio, boundaries } = await edgeLine(s.narration, voice.id);
      const rel = `${base}.mp3`;
      fs.writeFileSync(path.join(dir, rel), audio);
      const duration = await audioDuration(path.join(dir, rel));
      return { audio: rel, audioHash: key, duration, words: alignWords(s.narration, boundaries, duration), voice: voice.id };
    }
    const list = lines || [{ who: null, text: s.narration }];
    const parts = [];
    const words = [];
    let n = 0;
    for (const [i, l] of list.entries()) {
      ctx.check();
      if (i) {
        const gap = new Float32Array(Math.round(KOKORO_SR * lineGap(list[i - 1], l)));
        parts.push(gap);
        n += gap.length;
      }
      const vid = !l.who || l.who === 'narrator' ? voice.id : voices[l.who] || voice.id;
      const r = await line(l.text, vid, path.join(dir, `${base}-${i}.tmp.mp3`), delivery(l, s));
      const [size, wet] = l.who && l.who !== 'narrator' ? ROOMS[s.stage3d?.place] || [0.12, 0.08] : [0.06, 0.045];
      r.pcm = room(r.pcm, size, wet).subarray(0, r.pcm.length + (i < list.length - 1 ? 0 : 99999));
      const at = n / KOKORO_SR;
      for (const w of r.words) words.push({ ...w, start: w.start + at, end: w.end + at, ...(l.who ? { who: l.who } : {}), ...(l.mood ? { mood: l.mood } : {}) });
      parts.push(r.pcm);
      n += r.pcm.length;
    }
    const pcm = new Float32Array(n);
    let at = 0;
    for (const x of parts) {
      pcm.set(x, at);
      at += x.length;
    }
    const rel = `${base}.wav`;
    writeMonoWav(path.join(dir, rel), pcm);
    return { audio: rel, audioHash: key, duration: n / KOKORO_SR, words, voice: voice.id };
  };
  let failed = null;
  const worker = async () => {
    while (todo.length && !failed) {
      try {
        ctx.check();
        const s = todo.shift();
        const key = voiceKey(s, p, voices);
        try {
          results[s.id] = await scene(s, key);
        } catch (e) {
          if (e?.cancelled) throw e;
          ctx.log(`Scene ${sceneNo(s)}: ${e.message} – bruker Windows-stemme midlertidig.`);
          const rel = `audio/${s.id}-${key.slice(0, 8)}.wav`;
          const file = path.join(dir, rel);
          await synthSapi({ text: s.narration, outFile: file, lang: p.language, rate: voice.rate || 0 });
          const duration = await audioDuration(file);
          const words = estimateWords(s.narration.split(/\s+/).filter(Boolean), duration);
          // Replikker: hvem som sier hvert ord, så riktig figur snakker.
          const who = (spokenLines(s, p) || []).flatMap((l) => l.text.split(/\s+/).filter(Boolean).map(() => l));
          if (who.length === words.length) words.forEach((w, i) => Object.assign(w, { who: who[i].who }, who[i].mood ? { mood: who[i].mood } : {}));
          // Egen hash: reservelyd regnes som utdatert, så den riktige stemmen prøves igjen ved neste oppdatering.
          results[s.id] = { audio: rel, audioHash: `${key}-reserve`, duration, words, voice: 'windows' };
          fellBack.push({ s, key });
        }
        unsaved.add(s.id);
        if (unsaved.size >= 20 || Date.now() - lastSave > 30000) flush();
        done++;
        ctx.progress(done / Math.max(1, total), undefined, `Scene ${done} av ${total}`);
      } catch (e) {
        failed = failed || e;
      }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  flush();
  if (failed) throw failed;
  ctx.check();
  // Én ekstra runde for scener som fikk reservestemme – tjenesten svarer ofte etter en liten pause.
  if (fellBack.length) {
    ctx.progress(undefined, 'Prøver stemmen på nytt …', count(fellBack.length, 'scene', 'scener'));
    await new Promise((r) => setTimeout(r, 4000));
    let fixed = 0;
    for (const { s, key } of fellBack) {
      ctx.check();
      try {
        const r = await scene(s, key);
        if (r.audio !== results[s.id].audio) fs.rmSync(path.join(dir, results[s.id].audio), { force: true });
        results[s.id] = r;
        fixed++;
      } catch (e) {
        if (e?.cancelled) throw e;
      }
    }
    if (fixed) ctx.log(`Stemmen lyktes ved nytt forsøk for ${fixed} av ${fellBack.length} scener.`);
    if (fixed < fellBack.length) {
      ctx.log(`${count(fellBack.length - fixed, 'scene', 'scener')} har reservestemme. Trykk «Oppdater forhåndsvisning» senere for å prøve den riktige stemmen igjen.`);
    }
  }
  patchProject(id, (q) => {
    for (const [sid, r] of Object.entries(results)) q.assets.scenes[sid] = { ...(q.assets.scenes[sid] || {}), ...r };
  });
  const names = [...wanted].map((v) => localVoice(v)?.label.split(' – ')[0] || v);
  if (Object.keys(results).length) ctx.log(`Stemme ferdig for ${count(Object.keys(results).length, 'scene', 'scener')} (${names.join(', ')}).`);
  ctx.progress(1);
}

// ------------------------------------------------------------------ bilder

/** Bildestilen: kategoriens stil, eller tegnede bakgrunner uten folk i tegnefilm-modus. */
export function imageStyle(project) {
  return isCartoon(project) ? TOON_BG_STYLE : getCategory(project.categoryId).imageStyle;
}

export function imageKey(scene, project) {
  const a = project.assets.scenes[scene.id] || {};
  return hash(scene.imagePrompt, imageStyle(project), project.format, a.imageNonce || 0, 'i1');
}

export function imagePrompt(scene, project) {
  return `${scene.imagePrompt.replace(/[.\s]+$/, '')}, ${imageStyle(project)}`;
}

export async function stepImages(id, ctx, { only } = {}) {
  const p = load(id);
  if (isPoly(p)) return;
  if (!p.script?.scenes?.length) throw new Error('Lag manus først');
  const dir = projectDir(id);
  const settings = getSettings();
  const scenes = p.script.scenes.filter((s) => !only || only.includes(s.id));
  const needs = (s, provider) => {
    const a = p.assets.scenes[s.id];
    if (!a || !a.image || !fileOk(path.join(dir, a.image))) return true;
    if (a.imageHash !== imageKey(s, p)) return true;
    // Byttet ut reservebilder når en ekte bildekilde er tilgjengelig.
    return a.imageProvider === 'procedural' && provider && provider !== 'procedural';
  };
  if (!scenes.some((s) => needs(s))) {
    ctx.progress(1, 'Bilder er klare');
    return;
  }
  ctx.progress(0, 'Lager bilder …', 'Velger bildekilde');
  const provider = await resolveImageProvider(p.imageProvider, settings, ctx);
  const todo = scenes.filter((s) => needs(s, provider));
  const names = { local: 'lokal GPU', pollinations: 'gratis nett-AI', procedural: 'generert kunst' };
  ctx.log(`Lager ${count(todo.length, 'bilde', 'bilder')} med ${names[provider] || provider} …`);
  const theme = p.style?.themeId || getCategory(p.categoryId).theme;
  let i = 0;
  for (const s of todo) {
    ctx.check();
    i++;
    ctx.progress((i - 1) / todo.length, `Lager bilder (${names[provider]}) …`, `Bilde ${i} av ${todo.length}`);
    const cur = load(id);
    const a = cur.assets.scenes[s.id] || {};
    const key = imageKey(s, cur);
    const ext = 'jpg';
    const rel = `images/${s.id}-${key.slice(0, 8)}.${ext}`;
    const seed = hashString(`${s.id}:${a.imageNonce || 0}`) % 2147483647;
    const r = await generateImage({
      provider,
      subject: s.imagePrompt || s.narration.slice(0, 300),
      style: imageStyle(cur),
      ...(isCartoon(cur) ? { negative: TOON_BG_NEGATIVE } : {}),
      format: cur.format,
      seed,
      outFile: path.join(dir, rel),
      settings,
      themeId: theme,
      ctx,
    });
    patchProject(id, (q) => {
      q.assets.scenes[s.id] = { ...(q.assets.scenes[s.id] || {}), image: rel, imageHash: key, imageProvider: r.provider, crop: r.crop };
    });
  }
  ctx.progress(1, 'Bilder ferdig');
}

// ------------------------------------------------------------------ dybdekart

/** Har scenen et dybdekart som hører til bildet den har nå? */
export function hasDepth(a, dir) {
  return Boolean(a?.image && a.depth && a.depthOf === a.image && fileOk(path.join(dir, a.depth)));
}

/**
 * Dybdekart til 2.5D-dybdeeffekten (forgrunn og bakgrunn beveger seg hver for seg).
 * Lages med lokal GPU (ca. 0,05 s per bilde). Uten lokal GPU hoppes steget over, og
 * videoen får vanlig kamerabevegelse – det er aldri en grunn til at jobben feiler.
 */
export async function stepDepth(id, ctx) {
  const p = load(id);
  if (isPoly(p)) return;
  // Tegnefilm får også (svak) dybde i bakgrunnene. Er effekten slått av, trengs ingen dybdekart.
  if ((p.style?.depth ?? 1) <= 0) return;
  const dir = projectDir(id);
  const todo = (p.script?.scenes || []).filter((s) => {
    const a = p.assets.scenes[s.id];
    return a?.image && fileOk(path.join(dir, a.image)) && !hasDepth(a, dir);
  });
  if (!todo.length) return;
  if (!gpuInstalled() && !(await gpuHealth())) return;
  ctx.progress(0, 'Lager dybdekart …', '');
  try {
    if (!(await ensureGpuServer(ctx, getSettings()))) return;
  } catch (e) {
    if (e?.cancelled) throw e;
    ctx.log(`Dybdekart hoppes over: ${e.message}`);
    return;
  }
  let made = 0;
  let failed = 0;
  for (const [i, s] of todo.entries()) {
    ctx.check();
    ctx.progress(i / todo.length, 'Lager dybdekart …', `Bilde ${i + 1} av ${todo.length}`);
    const a = load(id).assets.scenes[s.id];
    if (!a?.image) continue;
    const rel = `${a.image.replace(/\.[a-z0-9]+$/i, '')}-depth.png`;
    try {
      await depthMap({ file: path.join(dir, a.image), outFile: path.join(dir, rel), ctx });
      made++;
      patchProject(id, (q) => {
        const qa = q.assets.scenes[s.id];
        if (qa && qa.image === a.image) Object.assign(qa, { depth: rel, depthOf: a.image });
      });
    } catch (e) {
      if (e?.cancelled) throw e;
      failed++;
      ctx.log(`Dybdekart feilet for scene ${p.script.scenes.indexOf(s) + 1}: ${e.message}`);
      // Virker det ikke i det hele tatt, er det ingen vits i å prøve resten.
      if (!made && failed >= 2) {
        ctx.log('Hopper over dybdekart – videoen får vanlig kamerabevegelse.');
        break;
      }
    }
  }
  if (made) ctx.log(`Dybdekart ferdig for ${count(made, 'bilde', 'bilder')}.`);
  ctx.progress(1);
}

// ------------------------------------------------------------------ munnbevegelser (tegnefilm)

/** Har scenen et munnspor som hører til lyden den har nå? */
export function hasMouth(a) {
  return Boolean(a?.audio && a.mouth && a.mouthOf === mouthKey(a));
}

/**
 * Leppesynk for tegnefilm-modus: munnformer (24 i sekundet) ut fra fortellerstemmen.
 * Feiler analysen for en scene, beveger munnen seg ut fra teksten i stedet – jobben stopper aldri av det.
 */
export async function stepMouth(id, ctx) {
  const p = load(id);
  if (!hasActors(p)) return;
  const dir = projectDir(id);
  const todo = (p.script?.scenes || []).filter((s) => {
    const a = p.assets.scenes[s.id];
    return a?.audio && !hasMouth(a) && fileOk(path.join(dir, a.audio));
  });
  if (!todo.length) return;
  const total = todo.length;
  ctx.progress(0, 'Lager munnbevegelser …', count(total, 'scene', 'scener'));
  const results = {};
  let unsaved = [];
  let lastSave = Date.now();
  const flush = () => {
    if (!unsaved.length) return;
    const ids = unsaved;
    unsaved = [];
    lastSave = Date.now();
    patchProject(id, (q) => {
      for (const sid of ids) {
        const qa = q.assets.scenes[sid];
        // Bare hvis lyden ikke er byttet ut i mellomtiden.
        if (qa && qa.audioHash === results[sid].audioHash) Object.assign(qa, { mouth: results[sid].mouth, mouthOf: results[sid].mouthOf });
      }
    });
  };
  let done = 0;
  let failed = 0;
  let cancelled = null;
  const worker = async () => {
    while (todo.length && !cancelled) {
      const s = todo.shift();
      try {
        ctx.check();
        const a = p.assets.scenes[s.id];
        const mouth = await lipSync({ file: path.join(dir, a.audio), words: a.words, duration: a.duration });
        results[s.id] = { mouth, mouthOf: mouthKey(a), audioHash: a.audioHash };
        unsaved.push(s.id);
        if (unsaved.length >= 25 || Date.now() - lastSave > 20000) flush();
      } catch (e) {
        if (e?.cancelled) {
          cancelled = e;
          break;
        }
        failed++;
        if (failed <= 3) ctx.log(`Munnbevegelser for scene ${p.script.scenes.indexOf(s) + 1}: ${e.message} – bruker teksten i stedet.`);
      }
      done++;
      ctx.progress(done / total, undefined, `Scene ${done} av ${total}`);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  flush();
  if (cancelled) throw cancelled;
  ctx.progress(1);
}

// ------------------------------------------------------------------ stemningslyd og lydeffekter

/**
 * Lydplan (bakgrunnslyd + effekter) for scener som mangler den, laget av manus-AI-en.
 * Kjøres i bakgrunnen mens stemme og bilder lages – fremdriften vises ikke, bare loggen.
 * Feiler AI-en, får de scenene bare musikk (prøves igjen neste gang). Stopper aldri jobben.
 */
export async function stepSoundPlan(id, ctx) {
  const p = load(id);
  // Tegnefilm bruker planen også til livet i bakgrunnen (regn, fugler, trafikk), selv uten lyd-AI-en.
  const wantSound = soundOn(p) && soundInstalled();
  if (!wantSound && !(isCartoon(p) && p.style?.life !== false)) return;
  const todo = unplannedScenes(p);
  if (!todo.length) return;
  let plans;
  try {
    plans = await planSounds(
      { scenes: todo, title: p.script.title, categoryId: p.categoryId, animation: p.animation },
      getSettings(),
      // Egen fremdrift ville kjempet med stegene som går samtidig – vis bare loggen.
      { ...ctx, progress: () => {} },
    );
  } catch (e) {
    if (e?.cancelled) throw e;
    ctx.log(`Lydplanen feilet (${e.message}) – ${wantSound ? 'videoen får musikk uten stemningslyd denne gangen' : 'livet i bakgrunnen velges ut fra bakgrunnsbeskrivelsene'}.`);
    return;
  }
  if (!plans.size) return;
  patchProject(id, (q) => {
    for (const s of q.script?.scenes || []) if (!s.sound && plans.has(s.id)) s.sound = plans.get(s.id);
  });
  const all = [...plans.values()];
  const places = new Set(all.map((s) => s.ambience).filter(Boolean)).size;
  const fx = all.reduce((a, s) => a + s.effects.length, 0);
  if (wantSound) ctx.log(`Lydplan klar: ${count(places, 'bakgrunnslyd', 'bakgrunnslyder')} og ${count(fx, 'lydeffekt', 'lydeffekter')} for ${count(plans.size, 'scene', 'scener')}.`);
  else ctx.log(`Plan for livet i bakgrunnen klar for ${count(plans.size, 'scene', 'scener')}.`);
}

/** Starter lydplanen i bakgrunnen. Svaret er et løfte som aldri avvises (feil kommer tilbake som verdi). */
function startSoundPlan(id, ctx) {
  return stepSoundPlan(id, ctx).then(
    () => null,
    (e) => e,
  );
}

/** Venter på lydplanen fra startSoundPlan (avbrudd sendes videre). */
async function awaitSoundPlan(plan, ctx) {
  ctx.progress(0, 'Planlegger lyd …', '');
  const err = await plan;
  if (err?.cancelled) throw err;
  if (err) ctx.log(`Lydplanen feilet: ${err.message}`);
}

/**
 * Lager bakgrunnslydene og lydeffektene med lyd-AI-en på skjermkortet (MOSS-SoundEffect).
 * Uten lokal GPU, eller hvis noe feiler, hoppes steget over – videoen får da bare musikk.
 */
export async function stepSounds(id, ctx) {
  const p = load(id);
  if (!soundOn(p) || !soundInstalled()) return;
  const dir = projectDir(id);
  const todo = soundRequests(p).filter((r) => !soundFile(p, r.key, dir));
  if (!todo.length) return;
  ctx.progress(0, 'Lager lyd …', 'Starter lydmodellen');
  try {
    if (!(await ensureSoundModel(ctx, getSettings()))) return;
  } catch (e) {
    if (e?.cancelled) throw e;
    ctx.log(`Stemningslyd hoppes over: ${e.message}`);
    return;
  }
  const amb = todo.filter((r) => r.kind === 'amb').length;
  ctx.log(`Lager ${count(todo.length, 'lyd', 'lyder')} med lokal GPU (${count(amb, 'bakgrunnslyd', 'bakgrunnslyder')}, ${count(todo.length - amb, 'effekt', 'effekter')}) …`);
  let made = 0;
  let failed = 0;
  const t0 = Date.now();
  for (const [i, r] of todo.entries()) {
    ctx.check();
    const eta = made >= 2 ? ` · ca. ${formatSecs(((Date.now() - t0) / made / 1000) * (todo.length - i))} igjen` : '';
    ctx.progress(i / todo.length, 'Lager lyd (lokal GPU) …', `Lyd ${i + 1} av ${todo.length}${eta}`);
    const rel = `sounds/${r.kind}-${r.key.slice(0, 10)}.wav`;
    try {
      await generateSound({
        prompt: r.text,
        seconds: r.seconds,
        seed: hashString(r.key) % 2147483647,
        steps: SOUND_STEPS,
        negative: r.kind === 'amb' ? AMBIENCE_NEGATIVE : EFFECT_NEGATIVE,
        outFile: path.join(dir, rel),
        ctx,
      });
      made++;
      patchProject(id, (q) => {
        q.assets.sounds = { ...(q.assets.sounds || {}), [r.key]: rel };
      });
    } catch (e) {
      if (e?.cancelled) throw e;
      ctx.check(); // et avbrutt kall (jobben stoppet) gir en vanlig nettverksfeil
      failed++;
      if (failed <= 3) ctx.log(`Lyd feilet («${r.text.slice(0, 50)}»): ${e.message}`);
      // Virker det ikke i det hele tatt, er det ingen vits i å prøve resten.
      if (!made && failed >= 2) {
        ctx.log('Hopper over stemningslyden – videoen får bare musikk.');
        break;
      }
    }
  }
  if (made) ctx.log(`Lyd ferdig: ${count(made, 'lyd', 'lyder')} på ${formatSecs((Date.now() - t0) / 1000)}.`);
  ctx.progress(1);
}

// ------------------------------------------------------------------ tidslinje + lyd

export function mixKey(timeline, project, layout = soundLayout(timeline, project, projectDir(project.id))) {
  const st = project.style || {};
  const parts = [
    timeline.duration,
    timeline.scenes.map((s) => [s.audioStart, s.start, project.assets.scenes[s.id]?.audioHash]),
    Boolean(timeline.intro),
    st.music !== false,
    st.musicAuto !== false ? 'auto' : st.musicMood,
    timeline.scenes.map((s) => s.music || ''),
    timeline.poly || timeline.cartoon ? timeline.scenes.map((s) => [s.stage3d, s.stage?.mood, s.stage?.action]) : 0,
    st.musicVolume,
    st.sfx !== false,
    'm3',
  ];
  // 3D: lydene følger det som skjer i scenene (regien).
  if (timeline.poly && st.sfx !== false) parts.push(polySfx(timeline), 'fx3d1');
  // Stemningslyd: hvilke lyder som spilles når, og hvor høyt. (Uten lyd er nøkkelen den samme som før.)
  if (layout.beds.length || layout.effects.length) {
    parts.push(
      layout.beds.map((b) => [b.file, b.start, b.end]),
      layout.effects.map((e) => [e.file, e.at]),
      st.ambienceVolume ?? 1,
      'snd1',
    );
  }
  return hash(...parts);
}

export async function stepMix(id, ctx) {
  const p = load(id);
  const timeline = buildTimeline(p);
  const dir = projectDir(id);
  const cat = getCategory(p.categoryId);
  const layout = soundLayout(timeline, p, dir);
  const key = mixKey(timeline, p, layout);
  const rel = `mix-${key.slice(0, 8)}.m4a`;
  if (!(p.assets.mixHash === key && fileOk(path.join(dir, rel)))) {
    ctx.progress(0.05, 'Mikser lyd og musikk …', '');
    const wav = path.join(dir, 'mix.tmp.wav');
    try {
      await buildMix({
        timeline,
        clips: timeline.scenes.map((s) => ({ file: path.join(dir, p.assets.scenes[s.id].audio), start: s.audioStart })),
        sounds: {
          beds: layout.beds.map((b) => ({ ...b, file: path.join(dir, b.file) })),
          effects: layout.effects.map((e) => ({ ...e, file: path.join(dir, e.file) })),
        },
        style: { ...p.style, musicMood: p.style?.musicMood || cat.music, musicAuto: p.style?.musicAuto !== false },
        wavFile: wav,
        outFile: path.join(dir, rel),
        seed: hashString(p.id),
        ctx,
        onProgress: (f) => ctx.progress(0.05 + 0.93 * f, 'Mikser lyd og musikk …'),
      });
    } finally {
      try {
        fs.unlinkSync(wav);
      } catch {
        /* ignorer */
      }
    }
    for (const f of fs.readdirSync(dir)) {
      if (/^mix-[0-9a-f]{8}\.m4a$/.test(f) && f !== rel) {
        try {
          fs.unlinkSync(path.join(dir, f));
        } catch {
          /* ignorer */
        }
      }
    }
  }
  patchProject(id, (q) => {
    q.timeline = timeline;
    q.assets.mix = rel;
    q.assets.mixHash = key;
    if (q.status !== 'rendered') q.status = 'ready';
  });
  ctx.progress(1, 'Forhåndsvisning klar');
  return timeline;
}

// ------------------------------------------------------------------ video

export async function stepRender(id, ctx) {
  let p = load(id);
  const settings = getSettings();
  const dir = projectDir(id);
  ctx.progress(0, 'Rendrer video …', '');
  const timeline = p.timeline;
  const slug = slugify(p.script.title);
  const videoName = `${slug}.mp4`;
  const info = await renderVideo({
    projectDir: dir,
    timeline,
    style: p.style,
    audioFile: path.join(dir, p.assets.mix),
    outFile: path.join(dir, videoName),
    settings,
    ctx,
    onProgress: (f, detail) => ctx.progress(f * 0.94, 'Rendrer video …', detail),
  });
  ctx.check();
  ctx.progress(0.95, 'Lager miniatyrbilde og undertekster …', '');
  const portrait = timeline.format === 'shorts';
  await renderThumbnail({
    projectDir: dir,
    timeline,
    script: p.script,
    style: p.style,
    outFile: path.join(dir, 'thumbnail.jpg'),
    width: portrait ? 1080 : 1280,
    height: portrait ? 1920 : 720,
  });
  fs.writeFileSync(path.join(dir, 'subtitles.srt'), toSRT(timeline), 'utf8');
  fs.writeFileSync(path.join(dir, 'subtitles.vtt'), toVTT(timeline), 'utf8');
  p = load(id);
  const tags = (p.script.tags || []).join(', ');
  fs.writeFileSync(
    path.join(dir, 'youtube.txt'),
    // Lange videoer: kapitlene (med tidspunkter) står nederst i beskrivelsen, så YouTube lager kapitler.
    `TITTEL:\n${p.script.title}\n\nBESKRIVELSE:\n${descriptionWithChapters(p.script.description, timeline)}\n\nTAGGER:\n${tags}\n`,
    'utf8',
  );
  // Fjern gamle videoer med annet navn
  for (const f of fs.readdirSync(dir)) {
    if (f.endsWith('.mp4') && f !== videoName && !f.includes('.part.')) {
      try {
        fs.unlinkSync(path.join(dir, f));
      } catch {
        /* ignorer */
      }
    }
  }
  const size = fs.statSync(path.join(dir, videoName)).size;
  patchProject(id, (q) => {
    q.outputs = {
      video: videoName,
      thumbnail: 'thumbnail.jpg',
      srt: 'subtitles.srt',
      vtt: 'subtitles.vtt',
      meta: 'youtube.txt',
      renderedAt: new Date().toISOString(),
      encoder: info.encoder,
      width: info.width,
      height: info.height,
      fps: info.fps,
      size,
      renderSeconds: Math.round(info.seconds),
      renderKey: hash(q.timeline, q.style, q.assets.mixHash),
    };
    q.status = 'rendered';
  });
  const sizeText = size >= 1024 ** 3 ? `${(size / 1024 ** 3).toFixed(2)} GB` : `${(size / 1048576).toFixed(1)} MB`;
  ctx.log(`Ferdig! ${videoName} (${sizeText}, ${formatSecs(timeline.duration)}).`);
  ctx.progress(1, 'Video ferdig! 🎉');
}

// ------------------------------------------------------------------ samlede jobber

export async function runScript(id, ctx, opts = {}) {
  await stepScript(id, ctx, opts);
}

/**
 * Hvor stor del av fremdriftslinjen hvert steg får, ut fra hvor lang tid stegene typisk tar.
 * Lange videoer bruker mye tid på manus og rendering, korte mest på bilder.
 */
function stepWeights(p, { script = false, render = true } = {}) {
  const L = getLength(p.format === 'shorts' ? 'short' : p.length);
  const settings = getSettings();
  const claude = claudeEnabled(settings);
  const scenes = p.script?.scenes || [];
  const assets = p.assets?.scenes || {};
  const n = scenes.length || sceneEstimate(L);
  const secs = p.timeline?.duration || L.words / 2.4 + 10;
  const missingAudio = scenes.length ? scenes.filter((s) => !assets[s.id]?.audio).length : n;
  const missingImg = isPoly(p) ? 0 : scenes.length ? scenes.filter((s) => !assets[s.id]?.image).length : n;
  const src = p.imageProvider && p.imageProvider !== 'auto' ? p.imageProvider : settings.imageProvider;
  const perImage = src === 'pollinations' ? 47 : src === 'procedural' ? 0.3 : settings.sharpImages === false ? 3.5 : 6;
  const cartoon = isCartoon(p);
  const poly = isPoly(p);
  const missingDepth = poly || (p.style?.depth ?? 1) <= 0 ? 0 : scenes.length ? scenes.filter((s) => !assets[s.id]?.depth || assets[s.id].depthOf !== assets[s.id].image).length : n;
  const missingMouth = !hasActors(p) ? 0 : scenes.length ? scenes.filter((s) => !hasMouth(assets[s.id])).length : n;
  // Lyder som mangler (scener uten lydplan regnes som nesten én ny lyd hver).
  const wantSound = soundOn(p) && soundInstalled();
  const missingSound = !wantSound
    ? 0
    : scenes.length
      ? soundRequests(p).filter((r) => !soundFile(p, r.key, projectDir(p.id))).length + Math.round(unplannedScenes(p).length * 0.9)
      : Math.round(n * 0.9);
  const w = {
    // Ett AI-svar tar ca. 40 s med Claude og ca. 50 s med gratis AI (uten nøkkel svarer den én gang per 45 s).
    script: script ? (claude ? 40 : 50) * scriptCalls(L, { claude }) : 0,
    voice: 2 + missingAudio * 1.1,
    // Samme rekkefølge som stegene kjøres i (fremdriftslinjen fordeles i denne rekkefølgen).
    mouth: 0.3 + missingMouth * 0.25,
    images: 2 + missingImg * perImage,
    depth: 0.5 + missingDepth * 0.1,
    // Stemningslyd: lydmodellen lastes (ca. 30 s), så noen sekunder per lyd.
    sounds: missingSound ? 25 + missingSound * 10 : 0.2,
    mix: 3 + secs * 0.03,
    // Tegnefilm rendres i 24 bilder i sekundet med enkle bakgrunner (raskere enn 30 med dybdeeffekt).
    render: render ? 5 + secs * (poly ? 0.3 : cartoon ? 0.2 : 0.28) : 0,
  };
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  let acc = 0;
  const out = {};
  for (const [k, v] of Object.entries(w)) {
    out[k] = [acc / total, (acc + v) / total];
    acc += v;
  }
  return out;
}

// Lydplanen (et AI-kall) går i bakgrunnen mens stemme og bilder lages, og er som regel klar før lydsteget.

export async function runAssets(id, ctx) {
  const w = stepWeights(load(id), { render: false });
  const plan = startSoundPlan(id, ctx);
  await stepVoice(id, sub(ctx, ...w.voice));
  await stepMouth(id, sub(ctx, ...w.mouth));
  await stepImages(id, sub(ctx, ...w.images));
  await stepDepth(id, sub(ctx, ...w.depth));
  await awaitSoundPlan(plan, sub(ctx, ...w.sounds));
  await stepSounds(id, sub(ctx, ...w.sounds));
  await stepMix(id, sub(ctx, ...w.mix));
  cleanupFiles(id);
}

export async function runRender(id, ctx) {
  const w = stepWeights(load(id));
  const plan = startSoundPlan(id, ctx);
  await stepVoice(id, sub(ctx, ...w.voice));
  await stepMouth(id, sub(ctx, ...w.mouth));
  await stepImages(id, sub(ctx, ...w.images));
  await stepDepth(id, sub(ctx, ...w.depth));
  await awaitSoundPlan(plan, sub(ctx, ...w.sounds));
  await stepSounds(id, sub(ctx, ...w.sounds));
  await stepMix(id, sub(ctx, ...w.mix));
  cleanupFiles(id);
  await stepRender(id, sub(ctx, ...w.render));
}

export async function runAuto(id, ctx) {
  const p = load(id);
  const needScript = !p.script?.scenes?.length;
  const w0 = stepWeights(p, { script: needScript });
  if (needScript) await stepScript(id, sub(ctx, ...w0.script));
  const plan = startSoundPlan(id, ctx);
  // Resten av linjen fordeles på nytt når manuset (og dermed antall scener) er kjent.
  const start = needScript ? w0.script[1] : 0;
  const w = stepWeights(load(id));
  const span = ([a, b]) => [start + (1 - start) * a, start + (1 - start) * b];
  await stepVoice(id, sub(ctx, ...span(w.voice)));
  await stepMouth(id, sub(ctx, ...span(w.mouth)));
  await stepImages(id, sub(ctx, ...span(w.images)));
  await stepDepth(id, sub(ctx, ...span(w.depth)));
  await awaitSoundPlan(plan, sub(ctx, ...span(w.sounds)));
  await stepSounds(id, sub(ctx, ...span(w.sounds)));
  await stepMix(id, sub(ctx, ...span(w.mix)));
  cleanupFiles(id);
  await stepRender(id, sub(ctx, ...span(w.render)));
}

export async function runRegenImage(id, sceneId, ctx) {
  patchProject(id, (q) => {
    const a = q.assets.scenes[sceneId] || {};
    q.assets.scenes[sceneId] = { ...a, imageNonce: (a.imageNonce || 0) + 1 };
  });
  await stepImages(id, sub(ctx, 0, 0.88), { only: [sceneId] });
  await stepDepth(id, sub(ctx, 0.88, 0.9));
  const p = load(id);
  if (p.script.scenes.every((s) => p.assets.scenes[s.id]?.audio)) await stepMix(id, sub(ctx, 0.9, 1));
  cleanupFiles(id);
}
