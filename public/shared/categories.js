// Kategorier: brukes både av nettsiden (valg, eksempler) og serveren (manus, stemme, stil, musikk).
// `brief` og `imageStyle` er på engelsk fordi de går rett til AI-modellene.

import { narratorFor } from './voices.js';

export const CATEGORIES = [
  {
    id: 'what-if',
    name: 'What If',
    emoji: '🤔',
    color: '#8b5cf6',
    blurb: 'Hypotetiske scenarioer – hva skjer hvis…?',
    brief:
      'A hypothetical "What if…" scenario. Explore it step by step with escalating consequences: the first seconds, hours, days, years and centuries. Ground every step in real science, physics, biology or economics where possible, and mention surprising chain reactions. Open with a gripping hook question and end with a thought-provoking twist or conclusion.',
    imageStyle:
      'epic cinematic concept art, dramatic volumetric lighting, highly detailed, wide angle, rich colors',
    theme: 'cosmic',
    music: 'mystery',
    gender: 'male',
    voice: 'en-US-AndrewNeural',
    rate: 4,
    examples: {
      en: [
        'What if the Moon disappeared tonight?',
        'What if humans could breathe underwater?',
        'What if the internet shut down for a whole year?',
        'What if dinosaurs never went extinct?',
        'What if Earth stopped spinning for one second?',
        'What if everyone on Earth jumped at the same time?',
        'What if we could live for 500 years?',
        'What if gravity was twice as strong?',
      ],
      no: [
        'Hva om Månen forsvant i natt?',
        'Hva om mennesker kunne puste under vann?',
        'Hva om internett ble borte i et helt år?',
        'Hva om dinosaurene aldri hadde dødd ut?',
        'Hva om Norge lå ved ekvator?',
      ],
    },
  },
  {
    id: 'history',
    name: 'History',
    emoji: '🏛️',
    color: '#d97706',
    blurb: 'Historiske hendelser, imperier, kriger og vendepunkter',
    brief:
      'A historical documentary narration. Tell it as a story with real dates, people and places, build tension toward the turning point, and explain why it still matters today. Stay historically accurate; when historians disagree or facts are uncertain, say so briefly. Never invent quotes.',
    imageStyle:
      'historical oil painting, dramatic chiaroscuro lighting, rich textured brushstrokes, museum quality, period accurate details',
    theme: 'sepia',
    music: 'epic',
    gender: 'male',
    voice: 'en-GB-RyanNeural',
    rate: 0,
    examples: {
      en: [
        'The fall of the Roman Empire',
        'How the Vikings reached America 500 years before Columbus',
        'The day the Titanic sank',
        'The rise and fall of Genghis Khan',
        'How the Black Death changed Europe forever',
        'The mystery of the pyramids: how were they built?',
        'The Cuban Missile Crisis: 13 days from nuclear war',
      ],
      no: [
        'Vikingtiden: Hvordan nordmenn erobret havene',
        'Svartedauden i Norge',
        'Tungtvannsaksjonen på Vemork',
        'Hvordan Norge ble selvstendig i 1905',
        'Romerrikets fall',
      ],
    },
  },
  {
    id: 'mysteries',
    name: 'Mysteries',
    emoji: '🕵️',
    color: '#0d9488',
    blurb: 'Uløste mysterier, forsvinninger og gåter',
    brief:
      'An unsolved mystery told like a suspenseful investigation. Present the known facts, the strange details and the main theories, and let the viewer judge. Be respectful toward any real people involved, separate facts from speculation clearly, and never present speculation as fact.',
    imageStyle:
      'dark moody cinematic photograph, fog, mysterious atmosphere, film noir lighting, muted teal and amber tones',
    theme: 'noir',
    music: 'tension',
    gender: 'male',
    voice: 'en-US-ChristopherNeural',
    rate: -4,
    examples: {
      en: [
        'The Bermuda Triangle: what really happens there?',
        'The disappearance of flight MH370',
        'The Voynich Manuscript: a book no one can read',
        'The Dyatlov Pass incident',
        'The lost colony of Roanoke',
        'The Wow! signal from deep space',
      ],
      no: [
        'Isdalskvinnen – Norges største mysterium',
        'Bermudatriangelet: hva skjer egentlig der?',
        'Voynich-manuskriptet: boka ingen kan lese',
      ],
    },
  },
  {
    id: 'space',
    name: 'Space',
    emoji: '🚀',
    color: '#3b82f6',
    blurb: 'Universet, planeter, sorte hull og romfart',
    brief:
      'A space and astronomy explainer full of awe. Use concrete numbers and vivid comparisons so huge scales feel real, explain the science simply, and keep a sense of wonder. Stay scientifically accurate.',
    imageStyle:
      'breathtaking space art, NASA style astrophotography, nebula colors, ultra detailed, cinematic lighting, 8k',
    theme: 'space',
    music: 'space',
    gender: 'male',
    voice: 'en-US-BrianNeural',
    rate: 0,
    examples: {
      en: [
        'What is inside a black hole?',
        'How big is the universe, really?',
        'What would happen if you fell into Jupiter?',
        'The James Webb telescope’s strangest discoveries',
        'Could we ever live on Mars?',
        'What happens when the Sun dies?',
      ],
      no: [
        'Hva er inni et sort hull?',
        'Hvor stort er universet egentlig?',
        'Kan vi bo på Mars?',
      ],
    },
  },
  {
    id: 'science',
    name: 'Science',
    emoji: '🔬',
    color: '#06b6d4',
    blurb: 'Vitenskap forklart enkelt og spennende',
    brief:
      'A clear, fun science explainer for curious people. Explain one concept at a time using everyday analogies, surprising facts and "imagine this" moments. Stay accurate and avoid jargon unless you explain it.',
    imageStyle:
      'clean modern 3d render, scientific illustration, soft studio lighting, vibrant colors, highly detailed',
    theme: 'clean',
    music: 'curious',
    gender: 'female',
    voice: 'en-US-EmmaNeural',
    rate: 3,
    examples: {
      en: [
        'Why do we dream?',
        'How does your brain decide what to remember?',
        'What would happen if you never slept?',
        'How do vaccines actually work?',
        'Why is the ocean salty?',
      ],
      no: [
        'Hvorfor drømmer vi?',
        'Hvordan fungerer hjernen når vi lærer?',
        'Hvorfor er havet salt?',
      ],
    },
  },
  {
    id: 'horror',
    name: 'Scary Stories',
    emoji: '👻',
    color: '#dc2626',
    blurb: 'Grøssere og skumle historier (uten gørr)',
    brief:
      'An original creepy short story told in first person, building dread slowly with small unsettling details and ending with a chilling twist. Suspense over gore: keep it suitable for a general YouTube audience (no graphic violence). The story must be clearly fictional.',
    imageStyle:
      'eerie dark horror atmosphere, cinematic photograph, low key lighting, fog, desaturated, unsettling, film grain',
    theme: 'horror',
    music: 'dark',
    gender: 'male',
    voice: 'en-US-ChristopherNeural',
    rate: -8,
    examples: {
      en: [
        'The night shift at an abandoned hospital',
        'The voice on the baby monitor',
        'I found a door in my basement that was not there yesterday',
        'The last bus never stops at my station',
        'My neighbor waves at me every night at 3 AM',
      ],
      no: [
        'Nattevakt på et forlatt sykehus',
        'Hytta i skogen der klokka alltid stopper kl. 03:00',
        'Stemmen på babycallen',
      ],
    },
  },
  {
    id: 'facts',
    name: 'Top 10 & Facts',
    emoji: '💡',
    color: '#eab308',
    blurb: 'Topplister og sjokkerende fakta',
    brief:
      'A fast-paced countdown or list of surprising facts. Each item gets a punchy setup and a "wow" payoff. Number the items in the narration ("Number 5…"), save the best for last and keep the energy high. All facts must be true.',
    imageStyle:
      'vibrant high contrast photograph, bold colors, sharp focus, dramatic lighting, eye catching',
    theme: 'pop',
    music: 'upbeat',
    gender: 'male',
    voice: 'en-US-AndrewNeural',
    rate: 8,
    examples: {
      en: [
        '10 facts about the human body that sound fake',
        'The 7 most dangerous animals on Earth',
        '5 inventions that changed the world by accident',
        'The deepest places on Earth',
        '8 ancient inventions that were ahead of their time',
      ],
      no: [
        '10 fakta om kroppen som høres falske ut',
        'De 7 farligste dyrene i verden',
        '5 oppfinnelser som ble laget ved et uhell',
      ],
    },
  },
  {
    id: 'nature',
    name: 'Animals & Nature',
    emoji: '🐾',
    color: '#16a34a',
    blurb: 'Dyr, natur og ekstreme miljøer',
    brief:
      'A nature documentary narration with warmth and wonder. Describe behaviors, adaptations and survival strategies with vivid detail and accurate biology.',
    imageStyle:
      'award winning wildlife photography, national geographic style, golden hour light, shallow depth of field, ultra detailed',
    theme: 'nature',
    music: 'calm',
    gender: 'male',
    voice: 'en-GB-ThomasNeural',
    rate: -2,
    examples: {
      en: [
        'The octopus: an alien on our planet',
        'How animals survive the Arctic winter',
        'The secret life of the deep sea',
        'Why crows are smarter than you think',
      ],
      no: [
        'Blekkspruten: et romvesen på vår egen planet',
        'Hvordan dyr overlever vinteren i Arktis',
        'Livet i dyphavet',
      ],
    },
  },
  {
    id: 'biography',
    name: 'Biography',
    emoji: '👤',
    color: '#f59e0b',
    blurb: 'Kjente personers liv og historie',
    brief:
      'A biographical mini-documentary. Cover the person’s early life, defining struggle, breakthrough and legacy as a narrative arc. Be factual and respectful, use real dates, and never invent quotes or private details.',
    imageStyle:
      'cinematic portrait style painting, dramatic rim lighting, period accurate setting, painterly, rich detail',
    theme: 'gold',
    music: 'inspire',
    gender: 'female',
    voice: 'en-US-AvaNeural',
    rate: 0,
    examples: {
      en: [
        'Nikola Tesla: the genius the world forgot',
        'Marie Curie: the woman who glowed in the dark',
        'Leonardo da Vinci’s greatest ideas',
        'Roald Amundsen and the race to the South Pole',
      ],
      no: [
        'Roald Amundsen og kappløpet til Sydpolen',
        'Nikola Tesla: geniet verden glemte',
        'Fridtjof Nansen: eventyreren som reddet tusenvis',
      ],
    },
  },
  {
    id: 'mythology',
    name: 'Myths & Legends',
    emoji: '⚡',
    color: '#ca8a04',
    blurb: 'Norrøn, gresk og egyptisk mytologi',
    brief:
      'Retell a myth or legend as an epic story with gods, heroes and monsters. Keep the original myth’s key events accurate, make it dramatic and vivid, and briefly mention the culture it comes from.',
    imageStyle:
      'epic mythological fantasy painting, dramatic stormy sky, god rays, highly detailed, heroic composition',
    theme: 'myth',
    music: 'epic',
    gender: 'male',
    voice: 'en-GB-RyanNeural',
    rate: -2,
    examples: {
      en: [
        'Ragnarök: the end of the Norse gods',
        'How Thor got his hammer',
        'The 12 labors of Hercules',
        'Anubis and the weighing of the heart',
        'The legend of the Kraken',
      ],
      no: [
        'Ragnarok: gudenes undergang',
        'Hvordan Tor fikk hammeren sin',
        'Fenrisulven og lenken Gleipne',
      ],
    },
  },
  {
    id: 'motivation',
    name: 'Motivation',
    emoji: '🔥',
    color: '#f97316',
    blurb: 'Motiverende historier og leksjoner',
    brief:
      'A powerful motivational narration. Use a short real or clearly hypothetical story, a clear lesson and a call to action. Short punchy sentences, emotional build-up, avoid clichés where possible.',
    imageStyle:
      'cinematic photograph, sunrise, silhouette, epic landscape, inspirational mood, warm golden light, lens flare',
    theme: 'sunrise',
    music: 'inspire',
    gender: 'male',
    voice: 'en-US-GuyNeural',
    rate: 0,
    examples: {
      en: [
        'Why discipline beats motivation',
        'The 1% rule that changes your life',
        'What successful people do before 8 AM',
        'Failure is the best teacher',
      ],
      no: [
        'Hvorfor disiplin slår motivasjon',
        '1 %-regelen som endrer livet ditt',
        'Ikke gi opp – historien om …',
      ],
    },
  },
  {
    id: 'story',
    name: 'Stories & Fairy Tales',
    emoji: '📖',
    color: '#ec4899',
    blurb: 'Eventyr, fabler og fine fortellinger',
    brief:
      'An original, heartwarming story or fairy tale with a clear beginning, middle and end, likeable characters, a bit of magic or adventure and a gentle lesson. Family friendly.',
    imageStyle:
      'whimsical storybook illustration, soft magical lighting, pastel colors, highly detailed, studio ghibli inspired watercolor style',
    theme: 'fairytale',
    music: 'whimsical',
    gender: 'female',
    voice: 'en-GB-SoniaNeural',
    rate: -3,
    examples: {
      en: [
        'The little robot who wanted to see the stars',
        'The fox who borrowed the moon',
        'The lighthouse keeper and the sea dragon',
        'A dragon who was afraid of fire',
      ],
      no: [
        'Den lille roboten som ville se stjernene',
        'Fyrvokteren og sjødragen',
        'Trollet som ikke tålte mørket',
      ],
    },
  },
  {
    id: 'future',
    name: 'Future & Tech',
    emoji: '🤖',
    color: '#22d3ee',
    blurb: 'Teknologi, AI og hvordan fremtiden blir',
    brief:
      'A forward-looking tech explainer. Describe how a technology works today, where it is heading in 10, 50 and 100 years, and the exciting and worrying sides. Separate today’s facts from predictions clearly.',
    imageStyle:
      'futuristic sci-fi concept art, neon lights, sleek technology, cinematic, highly detailed, blade runner color palette',
    theme: 'neon',
    music: 'synth',
    gender: 'female',
    voice: 'en-US-AriaNeural',
    rate: 3,
    examples: {
      en: [
        'What will cities look like in 2100?',
        'Will robots take our jobs?',
        'How quantum computers will change everything',
        'Life in the year 3000',
      ],
      no: [
        'Hvordan ser byene ut i år 2100?',
        'Kommer roboter til å ta jobbene våre?',
        'Livet i år 3000',
      ],
    },
  },
  {
    id: 'custom',
    name: 'Fritt valg',
    emoji: '✨',
    color: '#a3e635',
    blurb: 'Hva som helst – du bestemmer helt selv',
    brief:
      'An engaging faceless YouTube narration on the given topic. Pick the most fitting tone, hook the viewer immediately, keep it interesting throughout and end with a satisfying conclusion.',
    imageStyle: 'cinematic photograph, dramatic lighting, highly detailed, beautiful composition',
    theme: 'cinematic',
    music: 'calm',
    gender: 'male',
    voice: 'en-US-AndrewNeural',
    rate: 0,
    examples: {
      en: [
        'The most beautiful places on Earth',
        'How coffee conquered the world',
        'Why the Norwegian fjords are so deep',
      ],
      no: ['Hvorfor fjordene i Norge er så dype', 'Hvordan kaffen erobret verden'],
    },
  },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

export function getCategory(id) {
  return CATEGORY_MAP[id] || CATEGORY_MAP.custom;
}

// Lengder på videoen. `words` = mål for antall ord i manus, `scenes` = antall bilder/scener.
// Lange videoer (`long`) skrives kapittel for kapittel: `chapters` kapitler med ca. WORDS_PER_LONG_SCENE ord per scene.
// Stemmene leser ca. 140–170 ord i minuttet, så ordmålet er satt litt under 150 ord/min (pauser mellom scenene kommer i tillegg).
export const LENGTHS = [
  { id: 'short', label: 'Kort', hint: '≈ 1 min', minutes: 1, words: 135, scenes: [6, 8] },
  { id: 'medium', label: 'Medium', hint: '≈ 3 min', minutes: 3, words: 450, scenes: [13, 16] },
  { id: 'long', label: 'Lang', hint: '≈ 6 min', minutes: 6, words: 900, scenes: [22, 26] },
  { id: 'xl', label: 'Ekstra lang', hint: '≈ 10 min', minutes: 10, words: 1500, scenes: [32, 38] },
  { id: 'm20', label: '20 min', hint: '5 kapitler', minutes: 20, words: 2850, chapters: 5, long: true },
  { id: 'm30', label: '30 min', hint: '6 kapitler', minutes: 30, words: 4250, chapters: 6, long: true },
  { id: 'm45', label: '45 min', hint: '8 kapitler', minutes: 45, words: 6400, chapters: 8, long: true },
  { id: 'h1', label: '1 time', hint: '10 kapitler', minutes: 60, words: 8500, chapters: 10, long: true },
  { id: 'h1_5', label: '1,5 time', hint: '14 kapitler', minutes: 90, words: 12750, chapters: 14, long: true },
  { id: 'h2', label: '2 timer', hint: '18 kapitler', minutes: 120, words: 17000, chapters: 18, long: true },
];

// Ord per scene (ett bilde) i lange videoer – ca. 15–18 sekunder per bilde.
export const WORDS_PER_LONG_SCENE = 40;

export function getLength(id) {
  return LENGTHS.find((l) => l.id === id) || LENGTHS[0];
}

/** Omtrentlig antall scener (bilder) for en lengde. */
export function sceneEstimate(L) {
  return L.long ? Math.round(L.words / WORDS_PER_LONG_SCENE) : (L.scenes[0] + L.scenes[1]) / 2;
}

// Den gratis tekst-AI-en svarer med høyst ca. 1500 tokens – omtrent 550 ord manus med bildebeskrivelser.
// Lengre manus skrives derfor i deler på høyst så mange ord (kortere manus skrives i ett svar).
export const FREE_AI_PART_WORDS = 440;
export const FREE_AI_SINGLE_MAX_WORDS = 300;

/** Antall kapitler (lange videoer) eller deler (lengre vanlige videoer med gratis AI). 0 = manuset skrives i ett svar. */
export function scriptSections(L, { claude = false } = {}) {
  if (L.long) return L.chapters;
  if (claude || L.words <= FREE_AI_SINGLE_MAX_WORDS) return 0;
  return Math.max(2, Math.ceil(L.words / FREE_AI_PART_WORDS));
}

/** Omtrentlig antall AI-svar for å skrive manuset (plan + ett svar per kapittel, eller flere med gratis AI). */
export function scriptCalls(L, { claude = false } = {}) {
  const n = scriptSections(L, { claude });
  if (!n) return 1;
  if (claude) return n + 1;
  return 1 + (n > 10 ? 1 : 0) + n * Math.ceil(L.words / n / FREE_AI_PART_WORDS);
}

export const FORMATS = [
  { id: 'landscape', label: 'YouTube-video', hint: '16:9 · 1920×1080', width: 1920, height: 1080 },
  { id: 'shorts', label: 'Shorts / TikTok', hint: '9:16 · 1080×1920', width: 1080, height: 1920 },
];

// Videoene lages alltid på engelsk (idéen kan skrives på hvilket som helst språk, f.eks. norsk).
export const VIDEO_LANGUAGE = 'en';

export const LANGUAGES = [
  { id: 'en', label: 'English', llm: 'English' },
  { id: 'no', label: 'Norsk', llm: 'Norwegian (Bokmål)' },
  { id: 'sv', label: 'Svenska', llm: 'Swedish' },
  { id: 'da', label: 'Dansk', llm: 'Danish' },
  { id: 'de', label: 'Deutsch', llm: 'German' },
  { id: 'es', label: 'Español', llm: 'Spanish' },
  { id: 'fr', label: 'Français', llm: 'French' },
];

// Utvalgte gratis Edge-stemmer (Microsoft neural). id = ShortName.
export const VOICES = [
  { id: 'en-US-AndrewNeural', lang: 'en', gender: 'male', label: 'Andrew – varm og trygg (US)' },
  { id: 'en-US-BrianNeural', lang: 'en', gender: 'male', label: 'Brian – avslappet (US)' },
  { id: 'en-US-ChristopherNeural', lang: 'en', gender: 'male', label: 'Christopher – dyp og mørk (US)' },
  { id: 'en-US-GuyNeural', lang: 'en', gender: 'male', label: 'Guy – nyhetsoppleser (US)' },
  { id: 'en-US-EricNeural', lang: 'en', gender: 'male', label: 'Eric – rolig (US)' },
  { id: 'en-US-RogerNeural', lang: 'en', gender: 'male', label: 'Roger – moden (US)' },
  { id: 'en-US-SteffanNeural', lang: 'en', gender: 'male', label: 'Steffan – klar (US)' },
  { id: 'en-GB-RyanNeural', lang: 'en', gender: 'male', label: 'Ryan – dokumentar (UK)' },
  { id: 'en-GB-ThomasNeural', lang: 'en', gender: 'male', label: 'Thomas – britisk (UK)' },
  { id: 'en-US-AvaNeural', lang: 'en', gender: 'female', label: 'Ava – uttrykksfull (US)' },
  { id: 'en-US-EmmaNeural', lang: 'en', gender: 'female', label: 'Emma – blid (US)' },
  { id: 'en-US-AriaNeural', lang: 'en', gender: 'female', label: 'Aria – selvsikker (US)' },
  { id: 'en-US-JennyNeural', lang: 'en', gender: 'female', label: 'Jenny – vennlig (US)' },
  { id: 'en-US-MichelleNeural', lang: 'en', gender: 'female', label: 'Michelle – rolig (US)' },
  { id: 'en-GB-SoniaNeural', lang: 'en', gender: 'female', label: 'Sonia – forteller (UK)' },
  { id: 'en-GB-LibbyNeural', lang: 'en', gender: 'female', label: 'Libby – lys (UK)' },
  { id: 'en-US-AnaNeural', lang: 'en', gender: 'female', label: 'Ana – barnestemme (US)' },
  { id: 'nb-NO-FinnNeural', lang: 'no', gender: 'male', label: 'Finn – norsk mann' },
  { id: 'nb-NO-PernilleNeural', lang: 'no', gender: 'female', label: 'Pernille – norsk kvinne' },
  { id: 'sv-SE-MattiasNeural', lang: 'sv', gender: 'male', label: 'Mattias – svensk mann' },
  { id: 'sv-SE-SofieNeural', lang: 'sv', gender: 'female', label: 'Sofie – svensk kvinne' },
  { id: 'da-DK-JeppeNeural', lang: 'da', gender: 'male', label: 'Jeppe – dansk mann' },
  { id: 'da-DK-ChristelNeural', lang: 'da', gender: 'female', label: 'Christel – dansk kvinne' },
  { id: 'de-DE-ConradNeural', lang: 'de', gender: 'male', label: 'Conrad – tysk mann' },
  { id: 'de-DE-KatjaNeural', lang: 'de', gender: 'female', label: 'Katja – tysk kvinne' },
  { id: 'es-ES-AlvaroNeural', lang: 'es', gender: 'male', label: 'Álvaro – spansk mann' },
  { id: 'es-ES-ElviraNeural', lang: 'es', gender: 'female', label: 'Elvira – spansk kvinne' },
  { id: 'fr-FR-HenriNeural', lang: 'fr', gender: 'male', label: 'Henri – fransk mann' },
  { id: 'fr-FR-DeniseNeural', lang: 'fr', gender: 'female', label: 'Denise – fransk kvinne' },
];

export function defaultVoiceFor(categoryId, lang) {
  const cat = getCategory(categoryId);
  // Engelsk: de naturlige lokale stemmene. (cat.voice er nettstemmen som ble brukt før.)
  if (lang === 'en') return narratorFor(cat.id);
  const list = VOICES.filter((v) => v.lang === lang);
  return (list.find((v) => v.gender === cat.gender) || list[0] || VOICES[0]).id;
}

export const CAPTION_STYLES = [
  { id: 'pop', label: 'Pop', hint: 'Store, fete ord – aktivt ord lyser opp' },
  { id: 'karaoke', label: 'Karaoke', hint: 'Ordene fylles med farge mens de leses' },
  { id: 'clean', label: 'Dokumentar', hint: 'Rolig tekst i boks nederst' },
  { id: 'minimal', label: 'Minimal', hint: 'Enkel hvit tekst med skygge' },
  { id: 'none', label: 'Ingen', hint: 'Ingen innbrent tekst (kun .srt-fil)' },
];

// Tekster i selve videoen per språk (intro/outro).
export const VIDEO_TEXT = {
  en: { subscribe: 'SUBSCRIBE', thanks: 'Thanks for watching', more: 'for more videos like this', chapter: 'CHAPTER' },
  no: { subscribe: 'ABONNER', thanks: 'Takk for at du så på', more: 'for flere videoer som dette', chapter: 'KAPITTEL' },
  sv: { subscribe: 'PRENUMERERA', thanks: 'Tack för att du tittade', more: 'för fler videor som denna', chapter: 'KAPITEL' },
  da: { subscribe: 'ABONNER', thanks: 'Tak fordi du så med', more: 'for flere videoer som denne', chapter: 'KAPITEL' },
  de: { subscribe: 'ABONNIEREN', thanks: 'Danke fürs Zuschauen', more: 'für mehr Videos wie dieses', chapter: 'KAPITEL' },
  es: { subscribe: 'SUSCRÍBETE', thanks: 'Gracias por ver', more: 'para más vídeos como este', chapter: 'CAPÍTULO' },
  fr: { subscribe: "S'ABONNER", thanks: 'Merci d’avoir regardé', more: 'pour plus de vidéos comme celle-ci', chapter: 'CHAPITRE' },
};
