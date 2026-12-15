// Tegnefilm-modus: valgene for figurenes utseende, humør og handlinger, standardfigurer per kategori
// og automatisk «regi» (hvem som er med i hver scene, humør og handling) når manuset mangler det.
// Brukes av manus-AI-en (skjema), serveren (tidslinje) og nettsiden (redigering av figurer).
import { hashString } from '../rng.js';

// Tegnefilm lages i 24 bilder per sekund (som tegnefilm og kino).
export const TOON_FPS = 24;

// Bildestil for bakgrunnene (går til bildemodellen; maks ca. 16 ord, se trimPrompt).
export const TOON_BG_STYLE = 'flat 2D cartoon background illustration, bold black outlines, simple shapes, flat vibrant colors, no people';
export const TOON_BG_NEGATIVE =
  'people, person, human, man, woman, child, crowd, character, face, figure, body, portrait, animal, creature, text, watermark, logo, letters, words, signature, photo, photorealistic, 3d render, blurry, lowres, jpeg artifacts, frame, border, nsfw';

export const MOODS = ['neutral', 'happy', 'excited', 'sad', 'angry', 'scared', 'surprised', 'thinking', 'smug', 'determined'];
export const MOOD_LABELS = {
  neutral: 'Nøytral',
  happy: 'Glad',
  excited: 'Ivrig',
  sad: 'Lei seg',
  angry: 'Sint',
  scared: 'Redd',
  surprised: 'Overrasket',
  thinking: 'Tenksom',
  smug: 'Lur',
  determined: 'Bestemt',
};

export const ACTIONS = ['talk', 'point', 'walk', 'run', 'cheer', 'shrug', 'think', 'fight', 'cower', 'wave', 'bow', 'facepalm', 'read', 'sneak', 'slump', 'rage'];
export const ACTION_LABELS = {
  talk: 'Snakker',
  point: 'Peker',
  walk: 'Går inn',
  run: 'Løper inn',
  cheer: 'Jubler',
  shrug: 'Trekker på skuldrene',
  think: 'Tenker',
  fight: 'Slåss',
  cower: 'Dukker seg (redd)',
  wave: 'Vinker',
  bow: 'Bukker',
  facepalm: 'Tar seg til hodet',
  read: 'Leser',
  sneak: 'Sniker seg inn',
  slump: 'Henger med hodet',
  rage: 'Rister med knyttneven',
};

// Ting i scenen som figurene bruker (tegnes foran bakgrunnen, se sets.js).
export const SETS = ['none', 'campfire', 'table', 'throne', 'rock', 'crates', 'podium'];
export const SET_LABELS = {
  none: 'Ingen',
  campfire: 'Bål',
  table: 'Bord',
  throne: 'Trone',
  rock: 'Stein å sitte på',
  crates: 'Kasser og tønner',
  podium: 'Talerstol',
};

export const LOOK_OPTIONS = {
  gender: ['male', 'female'],
  age: ['child', 'young', 'adult', 'old'],
  body: ['average', 'slim', 'heavy', 'short', 'tall'],
  skin: ['pale', 'light', 'tan', 'brown', 'dark', 'grey', 'green', 'blue'],
  head: ['round', 'oval', 'square', 'egg'],
  hair: ['none', 'short', 'messy', 'spiky', 'side-part', 'curly', 'long', 'ponytail', 'bun', 'braids', 'mohawk', 'bald-sides'],
  hairColor: ['black', 'brown', 'blonde', 'red', 'grey', 'white', 'blue', 'pink'],
  facialHair: ['none', 'stubble', 'mustache', 'goatee', 'beard', 'long-beard'],
  eyewear: ['none', 'glasses', 'round-glasses', 'sunglasses', 'monocle', 'eyepatch'],
  headwear: [
    'none',
    'crown',
    'knight-helmet',
    'roman-helmet',
    'viking-helmet',
    'army-helmet',
    'samurai-helmet',
    'space-helmet',
    'top-hat',
    'bowler-hat',
    'fedora',
    'cowboy-hat',
    'tricorn',
    'wizard-hat',
    'safari-hat',
    'chef-hat',
    'cap',
    'beret',
    'hood',
    'turban',
    'laurel',
    'pharaoh',
    'headscarf',
    'bandana',
    'fez',
    'antenna',
  ],
  outfit: [
    'shirt',
    'suit',
    'sweater',
    'hoodie',
    'jacket',
    'dress',
    'armor',
    'chainmail',
    'toga',
    'tunic',
    'robe',
    'royal-robe',
    'peasant',
    'uniform',
    'lab-coat',
    'spacesuit',
    'kimono',
    'viking',
    'pirate-coat',
    'prisoner',
    'scrubs',
    'overalls',
  ],
  color: ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'brown', 'black', 'white', 'grey', 'gold', 'teal', 'pink', 'navy', 'maroon', 'olive'],
  prop: [
    'none',
    'sword',
    'spear',
    'axe',
    'hammer',
    'shield',
    'bow',
    'staff',
    'scroll',
    'book',
    'quill',
    'torch',
    'lantern',
    'flag',
    'goblet',
    'coin-bag',
    'map',
    'telescope',
    'flask',
    'phone',
    'microphone',
    'magnifier',
    'pickaxe',
    'wrench',
  ],
};

export const LOOK_DEFAULTS = {
  gender: 'male',
  age: 'adult',
  body: 'average',
  skin: 'light',
  head: 'round',
  hair: 'short',
  hairColor: 'brown',
  facialHair: 'none',
  eyewear: 'none',
  headwear: 'none',
  outfit: 'shirt',
  color: 'blue',
  prop: 'none',
};

// Norske navn i figur-redigeringen.
export const LOOK_FIELD_LABELS = {
  gender: 'Kjønn',
  age: 'Alder',
  body: 'Kropp',
  skin: 'Hudfarge',
  head: 'Hodeform',
  hair: 'Hår',
  hairColor: 'Hårfarge',
  facialHair: 'Skjegg',
  eyewear: 'Briller',
  headwear: 'Hodeplagg',
  outfit: 'Klær',
  color: 'Farge på klærne',
  prop: 'I hånden',
};

export const LOOK_LABELS = {
  gender: { male: 'Mann', female: 'Kvinne' },
  age: { child: 'Barn', young: 'Ung', adult: 'Voksen', old: 'Gammel' },
  body: { average: 'Vanlig', slim: 'Tynn', heavy: 'Kraftig', short: 'Lav og bred', tall: 'Høy' },
  skin: { pale: 'Blek', light: 'Lys', tan: 'Solbrun', brown: 'Brun', dark: 'Mørk', grey: 'Grå (robot)', green: 'Grønn', blue: 'Blå' },
  head: { round: 'Rund', oval: 'Oval', square: 'Firkantet', egg: 'Pæreformet' },
  hair: {
    none: 'Skallet',
    short: 'Kort',
    messy: 'Rufsete',
    spiky: 'Piggete',
    'side-part': 'Sideskill',
    curly: 'Krøllete',
    long: 'Langt',
    ponytail: 'Hestehale',
    bun: 'Knute',
    braids: 'Fletter',
    mohawk: 'Hanekam',
    'bald-sides': 'Måke (hår på sidene)',
  },
  hairColor: { black: 'Svart', brown: 'Brun', blonde: 'Blond', red: 'Rød', grey: 'Grå', white: 'Hvit', blue: 'Blå', pink: 'Rosa' },
  facialHair: { none: 'Ingen', stubble: 'Skjeggstubb', mustache: 'Bart', goatee: 'Fippskjegg', beard: 'Skjegg', 'long-beard': 'Langt skjegg' },
  eyewear: { none: 'Ingen', glasses: 'Briller', 'round-glasses': 'Runde briller', sunglasses: 'Solbriller', monocle: 'Monokkel', eyepatch: 'Øyelapp' },
  headwear: {
    none: 'Ingen',
    crown: 'Krone',
    'knight-helmet': 'Ridderhjelm',
    'roman-helmet': 'Romersk hjelm',
    'viking-helmet': 'Vikinghjelm',
    'army-helmet': 'Soldathjelm',
    'samurai-helmet': 'Samuraihjelm',
    'space-helmet': 'Romhjelm',
    'top-hat': 'Flosshatt',
    'bowler-hat': 'Bowlerhatt',
    fedora: 'Fedora',
    'cowboy-hat': 'Cowboyhatt',
    tricorn: 'Trekantet hatt',
    'wizard-hat': 'Trollmannshatt',
    'safari-hat': 'Safarihatt',
    'chef-hat': 'Kokkelue',
    cap: 'Caps',
    beret: 'Alpelue',
    hood: 'Hette',
    turban: 'Turban',
    laurel: 'Laurbærkrans',
    pharaoh: 'Faraohodeplagg',
    headscarf: 'Skaut',
    bandana: 'Bandana',
    fez: 'Fez',
    antenna: 'Antenne',
  },
  outfit: {
    shirt: 'T-skjorte',
    suit: 'Dress',
    sweater: 'Genser',
    hoodie: 'Hettegenser',
    jacket: 'Jakke',
    dress: 'Kjole',
    armor: 'Rustning',
    chainmail: 'Ringbrynje',
    toga: 'Toga',
    tunic: 'Tunika',
    robe: 'Kappe',
    'royal-robe': 'Kongekappe',
    peasant: 'Bondeklær',
    uniform: 'Uniform',
    'lab-coat': 'Labfrakk',
    spacesuit: 'Romdrakt',
    kimono: 'Kimono',
    viking: 'Vikingklær',
    'pirate-coat': 'Piratfrakk',
    prisoner: 'Fangedrakt',
    scrubs: 'Sykehusklær',
    overalls: 'Snekkerbukse',
  },
  color: {
    red: 'Rød',
    blue: 'Blå',
    green: 'Grønn',
    yellow: 'Gul',
    purple: 'Lilla',
    orange: 'Oransje',
    brown: 'Brun',
    black: 'Svart',
    white: 'Hvit',
    grey: 'Grå',
    gold: 'Gull',
    teal: 'Blågrønn',
    pink: 'Rosa',
    navy: 'Marineblå',
    maroon: 'Vinrød',
    olive: 'Oliven',
  },
  prop: {
    none: 'Ingenting',
    sword: 'Sverd',
    spear: 'Spyd',
    axe: 'Øks',
    hammer: 'Hammer',
    shield: 'Skjold',
    bow: 'Bue',
    staff: 'Stav',
    scroll: 'Skriftrull',
    book: 'Bok',
    quill: 'Fjærpenn',
    torch: 'Fakkel',
    lantern: 'Lykt',
    flag: 'Flagg',
    goblet: 'Pokal',
    'coin-bag': 'Pengepung',
    map: 'Kart',
    telescope: 'Kikkert',
    flask: 'Kolbe',
    phone: 'Mobil',
    microphone: 'Mikrofon',
    magnifier: 'Forstørrelsesglass',
    pickaxe: 'Hakke',
    wrench: 'Skiftenøkkel',
  },
};

// Ord AI-en ofte bruker i stedet for de faste valgene.
const SYNONYMS = {
  gender: { man: 'male', boy: 'male', woman: 'female', girl: 'female', lady: 'female', f: 'female', m: 'male' },
  age: { kid: 'child', teen: 'young', teenager: 'young', youth: 'young', elderly: 'old', senior: 'old', aged: 'old', 'middle-aged': 'adult' },
  body: { normal: 'average', medium: 'average', thin: 'slim', skinny: 'slim', fat: 'heavy', large: 'heavy', big: 'heavy', stocky: 'short', muscular: 'heavy', small: 'short' },
  skin: { white: 'light', fair: 'light', olive: 'tan', black: 'dark', 'dark-brown': 'dark', robot: 'grey', metal: 'grey', gray: 'grey', silver: 'grey' },
  head: { circle: 'round', long: 'oval', box: 'square', jowly: 'egg', pear: 'egg' },
  hair: { bald: 'none', shaved: 'none', buzz: 'short', crew: 'short', wavy: 'curly', afro: 'curly', ponytails: 'ponytail', bun: 'bun', 'bald-top': 'bald-sides', receding: 'bald-sides', balding: 'bald-sides', braid: 'braids', 'side-parted': 'side-part', spikes: 'spiky' },
  hairColor: { gray: 'grey', silver: 'grey', blond: 'blonde', golden: 'blonde', ginger: 'red', auburn: 'red', 'dark-brown': 'brown', 'light-brown': 'brown' },
  facialHair: { moustache: 'mustache', full: 'beard', 'full-beard': 'beard', 'short-beard': 'beard', 'white-beard': 'long-beard', 'wizard-beard': 'long-beard', stubbles: 'stubble' },
  eyewear: { spectacles: 'round-glasses', specs: 'glasses', shades: 'sunglasses', patch: 'eyepatch' },
  headwear: {
    helmet: 'knight-helmet',
    'iron-helmet': 'knight-helmet',
    'steel-helmet': 'army-helmet',
    'soldier-helmet': 'army-helmet',
    'combat-helmet': 'army-helmet',
    'legionary-helmet': 'roman-helmet',
    galea: 'roman-helmet',
    'horned-helmet': 'viking-helmet',
    kabuto: 'samurai-helmet',
    'astronaut-helmet': 'space-helmet',
    tophat: 'top-hat',
    bowler: 'bowler-hat',
    'derby-hat': 'bowler-hat',
    hat: 'fedora',
    'trilby': 'fedora',
    'detective-hat': 'fedora',
    stetson: 'cowboy-hat',
    'pirate-hat': 'tricorn',
    tricorne: 'tricorn',
    'witch-hat': 'wizard-hat',
    'pith-helmet': 'safari-hat',
    'explorer-hat': 'safari-hat',
    toque: 'chef-hat',
    'baseball-cap': 'cap',
    'baseball': 'cap',
    cowl: 'hood',
    'laurel-wreath': 'laurel',
    wreath: 'laurel',
    nemes: 'pharaoh',
    headdress: 'pharaoh',
    hijab: 'headscarf',
    scarf: 'headscarf',
    kerchief: 'bandana',
    tiara: 'crown',
    diadem: 'crown',
    antennae: 'antenna',
  },
  outfit: {
    't-shirt': 'shirt',
    tshirt: 'shirt',
    'button-shirt': 'shirt',
    'business-suit': 'suit',
    tuxedo: 'suit',
    blazer: 'suit',
    jumper: 'sweater',
    pullover: 'sweater',
    cardigan: 'sweater',
    coat: 'jacket',
    'trench-coat': 'jacket',
    gown: 'dress',
    armour: 'armor',
    'plate-armor': 'armor',
    'knight-armor': 'armor',
    mail: 'chainmail',
    'chain-mail': 'chainmail',
    robes: 'robe',
    cloak: 'robe',
    'monk-robe': 'robe',
    'wizard-robe': 'robe',
    'royal-robes': 'royal-robe',
    'king-robe': 'royal-robe',
    rags: 'peasant',
    'military-uniform': 'uniform',
    military: 'uniform',
    labcoat: 'lab-coat',
    'lab coat': 'lab-coat',
    'space-suit': 'spacesuit',
    astronaut: 'spacesuit',
    'pirate': 'pirate-coat',
    'prison-uniform': 'prisoner',
    jumpsuit: 'overalls',
    'work-clothes': 'overalls',
  },
  color: { gray: 'grey', silver: 'grey', crimson: 'red', scarlet: 'red', violet: 'purple', beige: 'brown', tan: 'brown', khaki: 'olive', cyan: 'teal', turquoise: 'teal', golden: 'gold', 'dark-blue': 'navy', 'dark-red': 'maroon', burgundy: 'maroon', 'light-blue': 'blue', 'dark-green': 'green' },
  prop: {
    blade: 'sword',
    lance: 'spear',
    pike: 'spear',
    javelin: 'spear',
    trident: 'spear',
    hatchet: 'axe',
    mallet: 'hammer',
    'war-hammer': 'hammer',
    buckler: 'shield',
    'bow-and-arrow': 'bow',
    cane: 'staff',
    'walking-stick': 'staff',
    wand: 'staff',
    letter: 'scroll',
    parchment: 'scroll',
    document: 'scroll',
    diary: 'book',
    pen: 'quill',
    candle: 'torch',
    lamp: 'lantern',
    banner: 'flag',
    cup: 'goblet',
    chalice: 'goblet',
    money: 'coin-bag',
    gold: 'coin-bag',
    coins: 'coin-bag',
    spyglass: 'telescope',
    binoculars: 'telescope',
    'test-tube': 'flask',
    potion: 'flask',
    beaker: 'flask',
    smartphone: 'phone',
    mic: 'microphone',
    'magnifying-glass': 'magnifier',
    tool: 'wrench',
    spanner: 'wrench',
  },
};

const slug = (v) =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[_\s]+/g, '-')
    .replace(/[^a-z-]/g, '');

/** Finner nærmeste gyldige valg for et felt (nøyaktig, synonym, eller et valg som står i teksten). */
export function pickOption(field, value) {
  const list = LOOK_OPTIONS[field];
  const v = slug(value);
  if (!v) return null;
  if (list.includes(v)) return v;
  const syn = SYNONYMS[field]?.[v];
  if (syn) return syn;
  // «long white beard» → long-beard; «steel knight helmet» → knight-helmet
  let best = null;
  for (const o of list) {
    if (o === 'none') continue;
    if (v.includes(o) && (!best || o.length > best.length)) best = o;
  }
  if (best) return best;
  for (const [k, o] of Object.entries(SYNONYMS[field] || {})) if (v.includes(k)) return o;
  if (/^(no|none|nothing|without)/.test(v) && list.includes('none')) return 'none';
  return null;
}

/** Fyller ut og retter et utseende, så det alltid kan tegnes. */
export function normalizeLook(look) {
  const src = look && typeof look === 'object' ? look : {};
  const out = {};
  for (const field of Object.keys(LOOK_OPTIONS)) out[field] = pickOption(field, src[field]) || null;
  const female = out.gender === 'female';
  for (const [field, def] of Object.entries(LOOK_DEFAULTS)) {
    if (out[field]) continue;
    if (field === 'hair') out.hair = female ? 'long' : def;
    else if (field === 'hairColor') out.hairColor = out.age === 'old' ? 'grey' : def;
    else out[field] = def;
  }
  // Barn har ikke skjegg.
  if (out.age === 'child') out.facialHair = 'none';
  return out;
}

const cleanId = (v) =>
  String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 20);

/** Retter en rolleliste: høyst 6 figurer, unike id-er, gyldig utseende. */
export function normalizeCast(cast) {
  const list = Array.isArray(cast) ? cast : [];
  const out = [];
  const seen = new Set();
  for (const c of list) {
    if (!c || typeof c !== 'object') continue;
    let id = cleanId(c.id || c.name) || `c${out.length + 1}`;
    while (seen.has(id)) id = `${id}-${out.length + 1}`;
    seen.add(id);
    const name = String(c.name || id).trim().slice(0, 40) || id;
    const role = /narrat|host|presenter|storyteller/i.test(String(c.role || '')) ? 'narrator' : 'character';
    out.push({ id, name, role, look: normalizeLook(c.look || c) });
    if (out.length >= 6) break;
  }
  if (out.length && !out.some((c) => c.role === 'narrator')) out[0].role = 'narrator';
  return out;
}

/** Retter «regien» for en scene: hvem som er med (den første snakker), humør og handling. */
export function normalizeStage(stage, castIds) {
  const s = stage && typeof stage === 'object' ? stage : {};
  const ids = new Set(castIds || []);
  const rawCast = Array.isArray(s.cast) ? s.cast : typeof s.cast === 'string' ? s.cast.split(/[,\s]+/) : [];
  const cast = [];
  for (const c of rawCast) {
    const id = cleanId(c);
    if (id && (!castIds || ids.has(id)) && !cast.includes(id)) cast.push(id);
    if (cast.length >= 3) break;
  }
  const mood = MOODS.includes(slug(s.mood)) ? slug(s.mood) : null;
  const action = ACTIONS.includes(slug(s.action)) ? slug(s.action) : null;
  const set = SETS.includes(slug(s.set)) && slug(s.set) !== 'none' ? slug(s.set) : null;
  return { cast, mood, action, set };
}

/**
 * Regien slik den lagres i manuset: bare feltene som er valgt (tomt felt = automatisk).
 * Figurer kan oppgis med id eller navn («Julius Caesar» → «caesar»). Returnerer null når ingenting er valgt.
 */
export function cleanStage(stage, cast) {
  if (!stage || typeof stage !== 'object') return null;
  const list = Array.isArray(cast) ? cast : [];
  const ids = list.map((c) => c.id);
  const byName = new Map();
  for (const c of list) {
    byName.set(cleanId(c.name), c.id);
    for (const w of String(c.name).split(/\s+/)) if (w.length > 2 && !byName.has(cleanId(w))) byName.set(cleanId(w), c.id);
  }
  const raw = Array.isArray(stage.cast) ? stage.cast : typeof stage.cast === 'string' ? stage.cast.split(/[,;]+/) : [];
  const mapped = raw.map((v) => {
    const id = cleanId(v);
    return ids.includes(id) ? id : byName.get(id) || id;
  });
  const st = normalizeStage({ ...stage, cast: mapped }, list.length ? ids : null);
  const out = {};
  if (st.cast.length) out.cast = st.cast;
  if (st.mood) out.mood = st.mood;
  if (st.action) out.action = st.action;
  if (st.set) out.set = st.set;
  return Object.keys(out).length ? out : null;
}

// Programleder som passer til kategorien (brukes når manuset ikke har egne figurer).
const HOSTS = {
  'what-if': { name: 'Max', look: { gender: 'male', age: 'young', hair: 'messy', hairColor: 'brown', eyewear: 'glasses', outfit: 'hoodie', color: 'teal' } },
  history: { name: 'Professor Ned', look: { gender: 'male', age: 'old', body: 'heavy', head: 'egg', hair: 'bald-sides', hairColor: 'grey', facialHair: 'mustache', eyewear: 'round-glasses', outfit: 'suit', color: 'brown', prop: 'scroll' } },
  mysteries: { name: 'Detective Sam', look: { gender: 'male', hair: 'short', hairColor: 'black', facialHair: 'stubble', headwear: 'fedora', outfit: 'jacket', color: 'brown', prop: 'magnifier' } },
  space: { name: 'Commander Nova', look: { gender: 'female', skin: 'brown', hair: 'bun', hairColor: 'black', outfit: 'spacesuit', color: 'orange', headwear: 'none' } },
  science: { name: 'Dr. Ada', look: { gender: 'female', hair: 'bun', hairColor: 'red', eyewear: 'glasses', outfit: 'lab-coat', color: 'teal', prop: 'flask' } },
  horror: { name: 'The Keeper', look: { gender: 'male', age: 'old', skin: 'pale', body: 'slim', head: 'oval', hair: 'long', hairColor: 'white', headwear: 'hood', outfit: 'robe', color: 'black', prop: 'lantern' } },
  facts: { name: 'Zack', look: { gender: 'male', age: 'young', skin: 'tan', hair: 'spiky', hairColor: 'black', headwear: 'cap', outfit: 'hoodie', color: 'yellow' } },
  nature: { name: 'Ranger Kim', look: { gender: 'female', skin: 'tan', hair: 'ponytail', hairColor: 'brown', headwear: 'safari-hat', outfit: 'shirt', color: 'olive', prop: 'telescope' } },
  biography: { name: 'Clara', look: { gender: 'female', hair: 'long', hairColor: 'blonde', outfit: 'sweater', color: 'maroon', prop: 'book' } },
  mythology: { name: 'Old Bard', look: { gender: 'male', age: 'old', hair: 'long', hairColor: 'white', facialHair: 'long-beard', headwear: 'hood', outfit: 'robe', color: 'navy', prop: 'staff' } },
  motivation: { name: 'Coach Ray', look: { gender: 'male', skin: 'dark', body: 'heavy', hair: 'none', facialHair: 'goatee', outfit: 'hoodie', color: 'red' } },
  story: { name: 'Granny Rose', look: { gender: 'female', age: 'old', body: 'short', hair: 'bun', hairColor: 'white', eyewear: 'round-glasses', outfit: 'dress', color: 'pink', prop: 'book' } },
  future: { name: 'Unit B-7', look: { gender: 'male', skin: 'grey', head: 'square', hair: 'none', headwear: 'antenna', outfit: 'overalls', color: 'teal' } },
  custom: { name: 'Alex', look: { gender: 'male', hair: 'side-part', hairColor: 'brown', outfit: 'shirt', color: 'blue' } },
};

/** Standard rolleliste for en kategori: én programleder. */
export function defaultCast(categoryId) {
  const h = HOSTS[categoryId] || HOSTS.custom;
  return [{ id: 'host', name: h.name, role: 'narrator', look: normalizeLook(h.look) }];
}

// ------------------------------------------------------------------ automatisk regi

const MOOD_WORDS = [
  ['scared', /\b(terrif\w*|horrif\w*|fear\w*|afraid|scream\w*|panic\w*|nightmare|haunt\w*|creep\w*|ghost\w*|monster\w*|dread\w*|trembl\w*|danger\w*|deadly)\b/i],
  ['angry', /\b(furious|fury|rage|angr\w*|betray\w*|revenge|attack\w*|invad\w*|slaughter\w*|massacre\w*|war|wars|battle\w*|enem\w*|destroy\w*|conquer\w*|brutal\w*|tyrant\w*)\b/i],
  ['sad', /\b(died|dies|death|dead|tragic\w*|tragedy|mourn\w*|grief|griev\w*|lost|loss|alone|lonely|defeat\w*|ruin\w*|starv\w*|plague|sorrow\w*|wept|weep\w*|tears|sadly)\b/i],
  ['surprised', /\b(suddenly|shock\w*|surpris\w*|unexpected\w*|astonish\w*|believe it or not|incredibl\w*|unbelievabl\w*|twist)\b/i],
  ['excited', /\b(victor\w*|triumph\w*|celebrat\w*|amazing|won|wins|win|glory|legendary|epic|record|breakthrough|discover\w*|treasure|fortune|rich\w*)\b/i],
  ['happy', /\b(happy|happi\w*|joy\w*|love\w*|friend\w*|peace\w*|smil\w*|laugh\w*|kind\w*|hope\w*|gift\w*|beautiful|wonderful|delight\w*)\b/i],
  ['thinking', /\b(why|how|perhaps|maybe|might|mystery|myster\w*|wonder\w*|question\w*|theor\w*|puzzl\w*|secret\w*|unknown|imagine)\b/i],
  ['determined', /\b(decided|determin\w*|must|plan\w*|prepar\w*|march\w*|refus\w*|never gave up|ambiti\w*|train\w*|build\w*|built)\b/i],
  ['smug', /\b(clever|trick\w*|outsmart\w*|fool\w*|cunning|of course|genius|scheme\w*)\b/i],
];

export function guessMood(text) {
  const t = String(text || '');
  for (const [mood, re] of MOOD_WORDS) if (re.test(t)) return mood;
  if (/\?\s*$/.test(t.trim())) return 'thinking';
  if (/!\s*$/.test(t.trim())) return 'excited';
  return 'neutral';
}

const MOOD_ACTION = {
  neutral: ['talk', 'point', 'talk', 'shrug'],
  happy: ['talk', 'wave', 'point', 'cheer'],
  excited: ['cheer', 'point', 'talk', 'run'],
  sad: ['slump', 'talk', 'facepalm'],
  angry: ['rage', 'fight', 'talk', 'point'],
  scared: ['cower', 'sneak', 'talk'],
  surprised: ['talk', 'cower', 'point'],
  thinking: ['think', 'talk', 'shrug', 'read'],
  smug: ['talk', 'point', 'think'],
  determined: ['walk', 'point', 'talk', 'fight'],
};

const WEAPONS = new Set(['sword', 'spear', 'axe', 'hammer', 'bow']);

/**
 * Regien for alle scenene: bruker det manuset sier, og fyller ut resten.
 * Returnerer en liste med { cast: [id…], mood, action } (samme rekkefølge som scenene).
 */
export function resolveStages(scenes, cast, seed = 0) {
  const ids = cast.map((c) => c.id);
  const byId = new Map(cast.map((c) => [c.id, c]));
  const host = (cast.find((c) => c.role === 'narrator') || cast[0])?.id || null;
  const chars = cast.filter((c) => c.role !== 'narrator');
  const out = [];
  let prevAction = '';
  scenes.forEach((s, i) => {
    const st = normalizeStage(s.stage || {}, ids);
    let who = st.cast;
    if (!who.length && !(s.stage && Array.isArray(s.stage.cast))) {
      // Ingen regi: ta med figurene som nevnes ved navn, ellers programlederen.
      const text = String(s.narration || '');
      who = chars
        .filter((c) => {
          const first = String(c.name).split(/\s+/).find((w) => w.length > 2 && !/^(the|king|queen|lord|lady|sir|dr|mr|mrs|ms|saint|general|captain|emperor|professor|old)\.?$/i.test(w));
          return first && new RegExp(`\\b${first.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').test(text);
        })
        .slice(0, 2)
        .map((c) => c.id);
      if (!who.length && host) who = [host];
    }
    const mood = st.mood || guessMood(s.narration);
    let action = st.action;
    if (!action) {
      const pool = MOOD_ACTION[mood] || MOOD_ACTION.neutral;
      const h = hashString(`${seed}:${i}:${s.id || ''}`);
      action = i === 0 ? 'walk' : pool[h % pool.length];
      // Ikke samme handling to ganger på rad (unntatt å snakke).
      if (action === prevAction && action !== 'talk') action = 'talk';
      const lead = byId.get(who[0]);
      if (action === 'fight' && !WEAPONS.has(lead?.look?.prop)) action = 'rage';
      if (action === 'read' && !['book', 'scroll', 'map'].includes(lead?.look?.prop)) action = 'think';
      if (/\?\s*$/.test(String(s.narration || '').trim()) && action === 'talk') action = 'shrug';
    }
    prevAction = action;
    out.push({ cast: who, mood, action, ...(st.set ? { set: st.set } : {}) });
  });
  return out;
}
