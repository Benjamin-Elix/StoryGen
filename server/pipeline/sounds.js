// Stemningslyd og lydeffekter: hvilke lyder et prosjekt trenger, hvor de ligger, og når de spilles.
// Selve lydene lages på skjermkortet (MOSS-SoundEffect, se gpu/server.py) og mikses inn i audio.js.
//
// Hver ulike beskrivelse lages én gang og gjenbrukes (samme bakgrunnslyd i flere scener, samme effekt
// flere steder). Filene ligger i prosjektmappen under sounds/ og er registrert i project.assets.sounds.
import fs from 'node:fs';
import path from 'node:path';
import { hash } from '../store.js';
import { effectTime } from '../../public/shared/sound.js';

export const SOUND_VERSION = 'moss2-1';
// Lydmodellen lager uansett 30 sekunder om gangen; en lang bakgrunnslyd gir minst merkbar gjentakelse.
export const AMBIENCE_SECS = 30;
export const EFFECT_SECS = 5;
export const SOUND_STEPS = 40;
export const AMBIENCE_NEGATIVE = 'music, melody, singing, narration, clear speech';
export const EFFECT_NEGATIVE = 'music, melody, singing, narration, speech';

const norm = (t) => String(t || '').toLowerCase().replace(/\s+/g, ' ').trim();

export const soundKey = (kind, text) => hash(kind, norm(text), SOUND_VERSION);

/** Er stemningslyd slått på for prosjektet? */
export const soundOn = (p) => p?.style?.ambience !== false;

/**
 * Hvor mange ulike lyder en video får (bakgrunnslyder går foran effekter). Hver lyd tar noen sekunder
 * på skjermkortet, så lange videoer får færre effekter per minutt.
 */
export function soundBudget(minutes) {
  return Math.round(24 + 3 * Math.max(0, minutes));
}

/**
 * Alle ulike lyder prosjektet trenger, i den rekkefølgen de bør lages:
 * først bakgrunnslydene (scene for scene), så effektene, til budsjettet er brukt opp.
 * @returns {{key:string, kind:'amb'|'sfx', text:string, seconds:number}[]}
 */
export function soundRequests(p, minutes) {
  const scenes = p.script?.scenes || [];
  const seen = new Set();
  const amb = [];
  const sfx = [];
  for (const s of scenes) {
    const snd = s.sound;
    if (!snd) continue;
    if (snd.ambience) {
      const key = soundKey('amb', snd.ambience);
      if (!seen.has(key)) {
        seen.add(key);
        amb.push({ key, kind: 'amb', text: snd.ambience, seconds: AMBIENCE_SECS });
      }
    }
    for (const e of snd.effects || []) {
      const key = soundKey('sfx', e.sound);
      if (!seen.has(key)) {
        seen.add(key);
        sfx.push({ key, kind: 'sfx', text: e.sound, seconds: EFFECT_SECS });
      }
    }
  }
  const max = soundBudget(minutes ?? videoMinutes(p));
  return [...amb, ...sfx].slice(0, max);
}

/** Omtrentlig lengde på videoen i minutter (fra stemmeklippene, eller ordtellingen før stemmen er laget). */
export function videoMinutes(p) {
  if (p.timeline?.duration) return p.timeline.duration / 60;
  const scenes = p.script?.scenes || [];
  let secs = 0;
  for (const s of scenes) {
    const a = p.assets?.scenes?.[s.id];
    secs += a?.duration || String(s.narration || '').split(/\s+/).filter(Boolean).length / 2.5;
  }
  return secs / 60;
}

/** Relativ sti til en ferdig lyd, eller null hvis den ikke er laget (eller filen er borte). */
export function soundFile(p, key, dir) {
  const rel = p.assets?.sounds?.[key];
  if (!rel) return null;
  if (dir) {
    try {
      if (!(fs.statSync(path.join(dir, rel)).size > 44)) return null;
    } catch {
      return null;
    }
  }
  return rel;
}

/** Antall lyder som mangler (for «må lages på nytt»-meldingene). */
export function missingSounds(p, dir, minutes) {
  if (!soundOn(p)) return 0;
  return soundRequests(p, minutes).filter((r) => !soundFile(p, r.key, dir)).length;
}

/** Scener uten lydplan ennå. */
export const unplannedScenes = (p) => (p.script?.scenes || []).filter((s) => !s.sound);

/**
 * Plasserer lydene i tid for miksen.
 * beds:    bakgrunnslyd per sted – scener på rad med samme bakgrunnslyd deler ett sammenhengende spor.
 * effects: hver effekt starter på ordet den hører til (eller rett etter at scenen begynner).
 * Bare lyder som finnes som filer, tas med.
 */
export function soundLayout(timeline, p, dir) {
  if (!soundOn(p)) return { beds: [], effects: [] };
  const byId = new Map((p.script?.scenes || []).map((s) => [s.id, s]));
  const beds = [];
  const effects = [];
  const last = timeline.scenes[timeline.scenes.length - 1];
  const bedEnd = last ? Math.min(timeline.duration, last.audioEnd + 3) : timeline.duration;
  for (const ts of timeline.scenes) {
    const snd = byId.get(ts.id)?.sound;
    const key = snd?.ambience ? soundKey('amb', snd.ambience) : null;
    const file = key ? soundFile(p, key, dir) : null;
    const prev = beds[beds.length - 1];
    if (file && prev && prev.key === key && Math.abs(prev.end - ts.start) < 0.01) {
      prev.end = ts.end;
    } else if (file) {
      beds.push({ key, file, start: ts.start, end: ts.end });
    }
    for (const e of snd?.effects || []) {
      const ek = soundKey('sfx', e.sound);
      const ef = soundFile(p, ek, dir);
      if (!ef) continue;
      effects.push({ key: ek, file: ef, at: effectTime(ts, e) });
    }
  }
  for (const b of beds) b.end = Math.min(b.end, bedEnd);
  return { beds: beds.filter((b) => b.end - b.start > 0.5), effects };
}
