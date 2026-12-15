// Stemmene: de naturlige lokale stemmene (Kokoro, kjører på din egen PC) og valget av stemme til hver figur.
//
// En lokal stemme har id «k:<navn>». Noen er blandinger av to grunnstemmer med litt annen tonehøyde, så
// en bjørn høres ut som en bjørn. `mix`: { grunnstemme: andel }, `tone`: 1 = som grunnstemmen (endres inne i modellen,
// så klangen ikke forvrenges), `speed`: tempo.

const V = (id, label, gender, mix, o = {}) => ({ id: `k:${id}`, label, gender, lang: 'en', local: true, mix: typeof mix === 'string' ? { [mix]: 1 } : mix, tone: 1, speed: 1, gb: false, ...o });

// Blandingene er valgt etter måling av hvor naturlig de høres ut, også på helt korte replikker.
export const LOCAL_VOICES = [
  // Fortellere
  V('heart', 'Heart – varm og levende (kvinne, US)', 'female', 'af_heart', { tag: 'narrator' }),
  V('bella', 'Bella – uttrykksfull og nær (kvinne, US)', 'female', { af_heart: 0.6, af_bella: 0.4 }, { tag: 'narrator' }),
  V('michael', 'Michael – trygg forteller (mann, US)', 'male', { am_fenrir: 0.5, am_michael: 0.5 }, { tag: 'narrator', tone: 0.95 }),
  V('fenrir', 'Fenrir – energisk YouTube-stemme (mann, US)', 'male', 'am_fenrir', { tag: 'narrator', speed: 1.04 }),
  V('george', 'George – rolig dokumentar (mann)', 'male', { am_fenrir: 0.7, bm_george: 0.3 }, { tag: 'narrator', tone: 0.9 }),
  V('emma', 'Emma – britisk forteller (kvinne, UK)', 'female', { af_heart: 0.45, bf_emma: 0.55 }, { tag: 'narrator', gb: true }),
  // Figurstemmer
  V('puck', 'Puck – leken og rask (mann, US)', 'male', 'am_puck', { tag: 'character', speed: 1.05 }),
  V('fable', 'Fable – eventyrforteller (mann, UK)', 'male', { am_puck: 0.5, bm_fable: 0.5 }, { tag: 'character', gb: true }),
  V('lewis', 'Lewis – mørk og alvorlig (mann, UK)', 'male', { am_fenrir: 0.5, bm_lewis: 0.5 }, { tag: 'character', gb: true, tone: 0.8 }),
  V('onyx', 'Onyx – dyp (mann, US)', 'male', { am_fenrir: 0.65, am_onyx: 0.35 }, { tag: 'character', tone: 0.76 }),
  V('warlord', 'Krigsherre – svært dyp og tung (mann, UK)', 'male', { am_fenrir: 0.4, bm_lewis: 0.3, am_onyx: 0.3 }, { tag: 'character', gb: true, tone: 0.64, speed: 0.93 }),
  V('hero', 'Helt – edel og sterk (mann, UK)', 'male', { am_adam: 0.5, bm_fable: 0.5 }, { tag: 'character', gb: true, tone: 0.95 }),
  V('villain', 'Skurk – kald og slesk (mann, UK)', 'male', { am_fenrir: 0.55, bm_daniel: 0.45 }, { tag: 'character', gb: true, tone: 0.78, speed: 0.9 }),
  V('grandpa', 'Gammel mann – rolig og hes (mann)', 'male', { bm_fable: 0.6, am_santa: 0.2, am_puck: 0.2 }, { tag: 'character', tone: 0.86, speed: 0.88 }),
  V('bear', 'Bamse – stor og godmodig (mann, US)', 'male', { am_onyx: 0.5, am_fenrir: 0.5 }, { tag: 'character', tone: 0.68 }),
  V('sly', 'Luring – kvikk og frekk (mann, US)', 'male', { am_puck: 0.6, am_fenrir: 0.4 }, { tag: 'character', tone: 1.12, speed: 1.06 }),
  V('critter', 'Krabat – lys og ivrig (mann, US)', 'male', { am_puck: 0.7, af_sky: 0.3 }, { tag: 'character', tone: 1.35 }),
  V('queen', 'Dronning – verdig (kvinne, UK)', 'female', { af_heart: 0.65, bf_emma: 0.35 }, { tag: 'character', gb: true, tone: 0.9, speed: 0.94 }),
  V('nicole', 'Nicole – hviskende og mystisk (kvinne, US)', 'female', 'af_nicole', { tag: 'character', speed: 1.12 }),
  V('sarah', 'Sarah – rolig og klok (kvinne, US)', 'female', { af_sarah: 0.6, af_heart: 0.4 }, { tag: 'character' }),
  V('nova', 'Nova – klar og moderne (kvinne, US)', 'female', { af_nova: 0.5, af_heart: 0.5 }, { tag: 'character' }),
  V('bunny', 'Liten og søt (kvinne, US)', 'female', { af_heart: 0.7, af_sky: 0.3 }, { tag: 'character', tone: 1.25 }),
  V('witch', 'Heks – skarp og rar (kvinne, UK)', 'female', { bf_lily: 0.4, af_heart: 0.6 }, { tag: 'character', gb: true, tone: 1.1 }),
];

/**
 * Fremføringen for hver følelse: range = hvor mye melodien svinger, tone = lysere/mørkere, speed = tempo,
 * force = trykk, pause = hvor lenge stemmen hviler mellom setningene.
 */
export const DELIVERY = {
  neutral: { range: 1.12, tone: 1, speed: 1, force: 1, pause: 1 },
  happy: { range: 1.3, tone: 1.05, speed: 1.02, force: 1.03, pause: 0.85 },
  excited: { range: 1.42, tone: 1.1, speed: 1.06, force: 1.08, pause: 0.6 },
  sad: { range: 0.88, tone: 0.95, speed: 0.9, force: 0.93, pause: 1.6 },
  angry: { range: 1.38, tone: 1.05, speed: 1.04, force: 1.12, pause: 0.65 },
  scared: { range: 1.3, tone: 1.12, speed: 1.1, force: 0.97, pause: 0.7 },
  surprised: { range: 1.5, tone: 1.1, speed: 1.03, force: 1.05, pause: 0.8 },
  thinking: { range: 1.12, tone: 0.98, speed: 0.93, force: 0.97, pause: 1.5 },
  smug: { range: 1.3, tone: 0.97, speed: 0.94, force: 1, pause: 1.2 },
  determined: { range: 1.15, tone: 0.96, speed: 0.96, force: 1.06, pause: 1.1 },
};


/** Forslag til hovedstemme for hver kategori (brukes til du har valgt din egen faste stemme). */
const NARRATOR = { 'what-if': 'fenrir', history: 'george', mysteries: 'michael', horror: 'michael', space: 'michael', science: 'heart', facts: 'fenrir', nature: 'emma', biography: 'george', mythology: 'george', motivation: 'michael', story: 'heart', future: 'bella', custom: 'michael' };
export const narratorFor = (categoryId) => `k:${NARRATOR[categoryId] || 'michael'}`;

const BY_ID = new Map(LOCAL_VOICES.map((v) => [v.id, v]));
export const localVoice = (id) => BY_ID.get(id) || null;
export const isLocalVoice = (id) => BY_ID.has(id);
export const validVoice = (id) => BY_ID.has(id) || /^[a-z]{2,3}-[A-Z]{2,4}(-[A-Za-z]+)?-[A-Za-z]+Neural$/.test(String(id || ''));

/** Nettstemmen (Edge) som ligner mest, hvis de lokale stemmene ikke er installert. [id, tonehøyde i Hz] */
export function edgeTwin(id) {
  const v = BY_ID.get(id);
  if (!v) return { id, pitch: 0 };
  const pool = { narrator: { male: 'en-US-AndrewMultilingualNeural', female: 'en-US-AvaMultilingualNeural' }, character: { male: v.gb ? 'en-GB-RyanNeural' : 'en-US-BrianMultilingualNeural', female: v.gb ? 'en-GB-SoniaNeural' : 'en-US-EmmaMultilingualNeural' } };
  return { id: pool[v.tag][v.gender], pitch: Math.round((v.tone - 1) * 120) };
}

// Hvilken stemme en figur får når ingen er valgt. Flere forslag, så to bjørner ikke høres like ut.
const BY_SPECIES = {
  fox: ['sly', 'fenrir', 'puck'], bear: ['bear', 'onyx', 'grandpa'], rabbit: ['bunny', 'critter', 'nova'], cat: ['nova', 'queen', 'villain'], frog: ['critter', 'puck', 'fable'],
  penguin: ['critter', 'fable', 'bunny'], wolf: ['villain', 'lewis', 'warlord'], pig: ['puck', 'grandpa', 'critter'], monkey: ['puck', 'sly', 'critter'], lion: ['hero', 'warlord', 'george'],
  robot: ['nova', 'villain', 'michael'], alien: ['nicole', 'critter', 'witch'], skeleton: ['grandpa', 'lewis', 'witch'], man: ['michael', 'hero', 'fenrir'], woman: ['sarah', 'emma', 'bella'],
};
const BY_COSTUME = { ronin: ['onyx', 'lewis'], swordsman: ['hero', 'george'], mech: ['warlord', 'hero', 'lewis'], knight: ['hero', 'lewis', 'warlord'], king: ['hero', 'warlord', 'grandpa'], wizard: ['grandpa', 'fable'], viking: ['warlord', 'bear'], pirate: ['grandpa', 'sly'], roman: ['hero', 'lewis'], samurai: ['lewis', 'hero'], hero: ['hero', 'michael'], angel: ['hero', 'queen'], pharaoh: ['lewis', 'queen'], caveman: ['bear', 'warlord'], soldier: ['onyx', 'fenrir'] };
// Ord AI-en (eller brukeren) kan bruke om stemmen.
export const VOICE_STYLES = {
  deep: ['warlord', 'onyx', 'lewis'], heroic: ['hero', 'george', 'michael'], evil: ['villain', 'lewis', 'warlord'], old: ['grandpa', 'fable'], funny: ['puck', 'sly', 'critter'], cute: ['bunny', 'critter'],
  calm: ['michael', 'george', 'sarah'], energetic: ['fenrir', 'puck', 'bella'], royal: ['hero', 'queen', 'george'], mysterious: ['nicole', 'villain', 'witch'], warm: ['heart', 'bear', 'michael'], female: ['sarah', 'nova', 'emma'],
};

/** Finner en stemme som passer til figuren og ikke er brukt av en annen. */
export function matchVoice(c, taken = []) {
  const L = c?.look3d || {};
  const female = L.species === 'woman' || /\b(queen|princess|mother|lady|girl|witch|empress|sister|goddess)\b/i.test(c?.name || '');
  let list = [...(VOICE_STYLES[c?.voiceStyle] || []), ...(BY_COSTUME[L.costume] || []), ...(BY_SPECIES[L.species] || [])].filter((x, i, a) => a.indexOf(x) === i).map((x) => `k:${x}`);
  if (female) list = [...list, 'k:sarah', 'k:emma', 'k:queen', 'k:nova', 'k:bella'].filter((id) => BY_ID.get(id).gender === 'female');
  const rest = LOCAL_VOICES.filter((v) => !female || v.gender === 'female').map((v) => v.id);
  return [...list, ...rest].find((id) => !taken.includes(id)) || list[0] || 'k:michael';
}

/** Stemmen til hver figur i rollelisten: { id: stemme }. Egne valg (c.voice) går foran. */
export function castVoices(cast, narrator) {
  const out = {};
  const taken = [narrator];
  for (const c of cast || []) if (validVoice(c.voice)) { out[c.id] = c.voice; taken.push(c.voice); }
  for (const c of cast || []) if (!out[c.id]) { out[c.id] = matchVoice(c, taken); taken.push(out[c.id]); }
  return out;
}
