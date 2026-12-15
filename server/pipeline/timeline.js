// Bygger tidslinjen for videoen: når hver scene starter/slutter, når hvert ord sies,
// intro/outro osv. Samme tidslinje brukes av forhåndsvisning og ferdig rendering.
import { FORMATS, getCategory } from '../../public/shared/categories.js';
import { pickMotion } from '../../public/shared/renderer.js';
import { hashString } from '../../public/shared/rng.js';
import { TOON_FPS, normalizeCast, defaultCast } from '../../public/shared/toon/data.js';
import { sceneLife, sceneSetting } from '../../public/shared/toon/life.js';
import { POLY_FPS, normalizeCast3d, defaultCast3d } from '../../public/shared/poly/data.js';
import { mouthKey } from './lipsync.js';

const r3 = (x) => Math.round(x * 1000) / 1000;

export function buildTimeline(project) {
  const landscape = project.format !== 'shorts';
  const fmt = FORMATS.find((f) => f.id === project.format) || FORMATS[0];
  const style = project.style || {};
  const cat = getCategory(project.categoryId);
  const titleCard = style.titleCard !== false;
  // Tittelkortet (16:9) toner helt ut før fortellerstemmen starter, så teksting ikke overlapper.
  const introDur = landscape && titleCard ? (project.animation === 'lowpoly' ? 2.6 : 3.4) : 0.35;
  const seed = hashString(project.id);
  // Tegnefilm: figurer med munnbevegelser og regi per scene, 24 bilder i sekundet.
  const cartoon = project.animation === 'cartoon';
  // 3D (low-poly): egne figurer og egen regi, ingen bilder.
  const poly = project.animation === 'lowpoly';
  let t = introDur;
  let chapterNo = 0;
  const scenes = project.script.scenes.map((s, i) => {
    const a = project.assets?.scenes?.[s.id];
    if (!a || !a.audio) throw new Error(`Scene ${i + 1} mangler lyd`);
    const audioStart = t;
    const audioEnd = t + a.duration;
    // Litt lengre pause før et nytt kapittel.
    const chapter = typeof s.chapter === 'string' ? s.chapter.trim() : '';
    if (chapter) chapterNo++;
    const next = project.script.scenes[i + 1];
    const nextChapter = typeof next?.chapter === 'string' && next.chapter.trim();
    const pause = nextChapter ? 0.9 : /[?!]["'”’)]*$/.test(s.narration.trim()) ? 0.45 : 0.3;
    // Ekstra tid uten tale etter replikkene, så kampen (eller stillheten) får plass.
    const hold = poly ? Math.max(0, Math.min(8, Number(s.hold) || 0)) : 0;
    t = audioEnd + pause + hold;
    return {
      ...(chapter ? { chapter, chapterNo } : {}),
      index: i,
      id: s.id,
      ...(hold ? { hold } : {}),
      audioStart: r3(audioStart),
      audioEnd: r3(audioEnd),
      image: poly ? null : a.image || null,
      // Dybdekart til 2.5D-dybdeeffekten (bare når det hører til bildet scenen har nå).
      ...(!poly && a.image && a.depth && a.depthOf === a.image ? { depth: a.depth } : {}),
      crop: a.crop || null,
      motion: s.motion || pickMotion(i, seed),
      focusX: ((seed >> (i % 16)) & 1 ? 1 : -1) * 0.5,
      focusY: ((seed >> ((i + 5) % 16)) & 1 ? 1 : -1) * 0.3,
      onScreenText: s.onScreenText || '',
      ...(s.music ? { music: s.music } : {}),
      words: (a.words || []).map((w) => ({ text: w.text, start: r3(w.start + audioStart), end: r3(w.end + audioStart), ...(w.who ? { who: w.who } : {}), ...(w.mood ? { mood: w.mood } : {}) })),
      ...(cartoon && s.stage ? { stage: s.stage } : {}),
      ...(poly && s.stage3d ? { stage3d: s.stage3d } : {}),
      ...((cartoon || poly) && a.mouth && a.mouthOf === mouthKey(a) ? { mouth: a.mouth } : {}),
    };
  });
  if (!scenes.length) throw new Error('Manuset har ingen scener');
  // Tegnefilm: liv i bakgrunnen (skyer, fugler, regn, trafikk …) og hendelser i takt med lydeffektene.
  if (cartoon) {
    scenes.forEach((ts, i) => {
      const life = sceneLife(project.script.scenes[i], ts, style);
      if (life) ts.life = life;
      // Inne eller ute (forgrunn med gress og steiner bare ute).
      const setting = sceneSetting(project.script.scenes[i]);
      if (setting && style.life !== false) ts.setting = setting;
    });
  }
  const lastAudioEnd = scenes[scenes.length - 1].audioEnd + (scenes[scenes.length - 1].hold || 0);
  const outroOn = style.outro !== false;
  const outroDur = outroOn ? (landscape ? 5.0 : 3.4) : 1.2;
  const duration = r3(lastAudioEnd + 0.5 + outroDur);
  scenes.forEach((s, i) => {
    s.start = i === 0 ? 0 : scenes[i - 1].hold ? r3(s.audioStart - 0.2) : r3((scenes[i - 1].audioEnd + s.audioStart) / 2);
  });
  scenes.forEach((s, i) => {
    s.end = i < scenes.length - 1 ? scenes[i + 1].start : duration;
  });
  let cast = cartoon ? normalizeCast(project.script.cast) : [];
  if (cartoon && !cast.length) cast = defaultCast(cat.id);
  let cast3d = poly ? normalizeCast3d(project.script.cast3d) : [];
  if (poly && !cast3d.length) cast3d = defaultCast3d(cat.id);
  return {
    version: 1,
    ...(cartoon ? { fps: TOON_FPS, seed, cartoon: { cast } } : {}),
    ...(poly ? { fps: POLY_FPS, seed, poly: { cast: cast3d, pixels: style.pixels || 'normal' } } : {}),
    format: landscape ? 'landscape' : 'shorts',
    width: fmt.width,
    height: fmt.height,
    duration,
    title: project.script.title,
    categoryId: cat.id,
    categoryName: cat.name,
    themeId: style.themeId || cat.theme,
    language: project.language,
    intro: landscape && titleCard ? { start: 0, end: r3(introDur - 0.5) } : null,
    outro: outroOn ? { start: r3(lastAudioEnd + 0.5), end: duration } : null,
    scenes,
  };
}
