// Valgene i 3D-stilen (low-poly): figurer, steder, ting, handlinger og effekter – med norske navn til
// nettsiden og nøkkelord som gjør at StoryGen selv finner ting i fortellingen. Ingen tegning her, så
// både manus-AI-en (skjema), serveren og nettsiden kan bruke filen.
import { MOODS, guessMood } from '../toon/data.js';
import { normWord } from '../sound.js';
import { validVoice, VOICE_STYLES } from '../voices.js';

export { MOODS };
export const POLY_FPS = 30;

// ------------------------------------------------------------------ figurer

export const SPECIES = {
  fox: 'Rev', bear: 'Bjørn', rabbit: 'Kanin', cat: 'Katt', frog: 'Frosk', penguin: 'Pingvin', wolf: 'Ulv', pig: 'Gris', monkey: 'Ape', lion: 'Løve',
  robot: 'Robot', alien: 'Romvesen', skeleton: 'Skjelett', man: 'Mann', woman: 'Kvinne',
};
export const HATS = {
  none: 'Ingen', cap: 'Caps', tophat: 'Flosshatt', crown: 'Krone', safari: 'Safarihatt', wizard: 'Trollmannshatt', hardhat: 'Vernehjelm', viking: 'Vikinghjelm',
  knight: 'Ridderhjelm', space: 'Romhjelm', cowboy: 'Cowboyhatt', headphones: 'Hodetelefoner', chef: 'Kokkelue', laurel: 'Laurbærkrans', pirate: 'Pirathatt', beanie: 'Topplue',
};
export const OUTFITS = { suit: 'Dress med slips', hoodie: 'Hettegenser', labcoat: 'Labfrakk', armor: 'Rustning', robe: 'Kappe', vest: 'Vest', spacesuit: 'Romdrakt', shirt: 'T-skjorte' };
export const COLORS = {
  teal: ['Blågrønn', '#1f9e94'], red: ['Rød', '#d2402f'], blue: ['Blå', '#2f6fd0'], green: ['Grønn', '#3f9a48'], purple: ['Lilla', '#7d4cc2'], orange: ['Oransje', '#e27a26'],
  pink: ['Rosa', '#e0669c'], navy: ['Marineblå', '#2b3a6e'], white: ['Hvit', '#e6e8ee'], black: ['Svart', '#33353f'], brown: ['Brun', '#86573a'], gold: ['Gull', '#d9a428'], grey: ['Grå', '#8a90a0'],
};

// Kostymer: figuren kles ut som det videoen handler om, men beholder hodet sitt. suit = antrekket (gear.js),
// hat = hodeplagg som ikke dekker ansiktet, gear = det figuren har med seg, words = når det velges automatisk.
export const COSTUMES = {
  none: { label: 'Egne klær' },
  mech: { label: 'Kraftdrakt (sci-fi-rustning)', suit: 'mech', gear: ['blaster'], words: 'mech exosuit supersoldier starship galactic cyborg futuristic-war' },
  keeper: { label: 'Fyrvokter (blå platerustning)', suit: 'keeper', gear: ['glaive'], words: 'lighthouse guardian sentinel paladin' },
  wrecker: { label: 'Vrakherre (dykkerrustning)', suit: 'wrecker', gear: ['anchor'], scale: 1.3, words: 'shipwreck drowned warlord kraken abyss' },
  knight: { label: 'Ridder', suit: 'knight', hat: 'knight', gear: ['sword', 'shield'], words: 'knight medieval crusade crusader camelot joust templar' },
  roman: { label: 'Romersk soldat', suit: 'roman', hat: 'laurel', gear: ['sword', 'shield', 'cape'], words: 'rome roman gladiator legion legionary caesar sparta spartan' },
  toga: { label: 'Toga', suit: 'toga', hat: 'laurel', words: 'greek greece philosopher senate athens socrates plato zeus olympus' },
  viking: { label: 'Viking', suit: 'viking', hat: 'viking', gear: ['axe'], words: 'viking vikings norse odin thor ragnar valhalla' },
  king: { label: 'Konge', suit: 'king', hat: 'crown', gear: ['cape'], words: 'king kings queen emperor monarch royal throne' },
  wizard: { label: 'Trollmann', suit: 'wizard', hat: 'wizard', gear: ['staff'], words: 'wizard magic witch spell sorcerer merlin fairy' },
  samurai: { label: 'Samurai', suit: 'samurai', gear: ['sword'], words: 'samurai shogun japan ronin katana' },
  ronin: { label: 'Vandrende sverdmann (Japan)', suit: 'ronin', person: 'ronin', gear: ['headband', 'oarsword'], words: 'ronin musashi wandering-swordsman' },
  swordsman: { label: 'Sverdmester i skarlagen (Japan)', suit: 'swordsman', person: 'swordsman', gear: ['nodachi'], words: 'kojiro swordmaster' },
  boatman: { label: 'Ferjemann (Japan)', suit: 'boatman', person: 'boatman', gear: ['strawhat', 'scull'], words: 'boatman ferryman' },
  pirate: { label: 'Pirat', suit: 'pirate', hat: 'pirate', gear: ['sword'], words: 'pirate pirates blackbeard treasure buccaneer' },
  astronaut: { label: 'Astronaut', suit: 'astronaut', gear: ['helmet'], words: 'astronaut space nasa apollo moon mars orbit galaxy planet universe rocket' },
  cowboy: { label: 'Cowboy', suit: 'cowboy', hat: 'cowboy', words: 'cowboy western outlaw sheriff saloon' },
  ninja: { label: 'Ninja', suit: 'ninja', gear: ['sword'], words: 'ninja ninjas assassin stealth' },
  hero: { label: 'Superhelt', suit: 'hero', gear: ['cape'], words: 'superhero superpower superpowers hero' },
  explorer: { label: 'Oppdager', suit: 'explorer', hat: 'safari', gear: ['backpack'], words: 'explorer jungle amazon expedition safari archaeologist tomb dinosaur dinosaurs' },
  caveman: { label: 'Steinaldermann', suit: 'caveman', gear: ['club'], words: 'caveman neanderthal prehistoric stone-age mammoth' },
  pharaoh: { label: 'Farao', suit: 'pharaoh', gear: ['staff'], words: 'pharaoh egypt egyptian cleopatra tutankhamun pyramid pyramids' },
  soldier: { label: 'Soldat', suit: 'soldier', hat: 'hardhat', gear: ['backpack'], words: 'soldier army war military tank trench d-day' },
  angel: { label: 'Engel', suit: 'angel', gear: ['wings', 'halo'], words: 'angel angels heaven' },
  doctor: { label: 'Lege / forsker', suit: 'doctor', gear: ['goggles'], words: 'doctor disease virus plague medicine scientist laboratory atom chemistry' },
  swimmer: { label: 'Badetøy', suit: 'swimmer', gear: ['sunglasses'], words: 'beach swim swimming surfing' },
};
// Utstyr figuren kan ta på seg i en scene.
export const GEAR = {
  swimring: 'Badering', snorkel: 'Dykkermaske og snorkel', scarf: 'Skjerf', beanie: 'Topplue', umbrella: 'Paraply', sunglasses: 'Solbriller', helmet: 'Romhjelm', torch: 'Fakkel', goggles: 'Vernebriller',
  hardhat: 'Vernehjelm', sword: 'Sverd', shield: 'Skjold', axe: 'Øks', spear: 'Spyd', staff: 'Stav', club: 'Klubbe', blaster: 'Strålegevær', glaive: 'Lyktglaive', nodachi: 'Langsverd (nodachi)', oarsword: 'Tresverd av en åre', headband: 'Pannebånd', katana: 'To sverd (katana og wakizashi)', daisho: 'To sverd i beltet', strawhat: 'Stråhatt', scull: 'Lang åre', backsword: 'Langsverd i slire på ryggen', anchor: 'Anker på skaft', book: 'Bok', cape: 'Kappe', wings: 'Vinger', jetpack: 'Jetpack', backpack: 'Ryggsekk', halo: 'Glorie',
};
// Utstyr som hører til stedet eller været, og til ting som dukker opp: [utstyr …]
const PLACE_GEAR = { underwater: ['snorkel'], arctic: ['scarf', 'beanie'], desert: ['sunglasses'], beach: ['sunglasses'], space: ['helmet'], moon: ['helmet'], mars: ['helmet'], graveyard: ['torch'], lab: ['goggles'] };
const THING_GEAR = { wave: ['swimring', 'snorkel'], iceberg: ['scarf'], volcano: ['hardhat'], meteor: ['hardhat'], shark: ['swimring'], sun: ['sunglasses'], submarine: ['snorkel'], bomb: ['hardhat'], cloud: ['umbrella'] };

export const LOOK3D = { species: Object.keys(SPECIES), costume: Object.keys(COSTUMES), hat: Object.keys(HATS), outfit: Object.keys(OUTFITS), color: Object.keys(COLORS) };
export const LOOK3D_LABELS = { species: ['Figur', SPECIES], costume: ['Kostyme', Object.fromEntries(Object.entries(COSTUMES).map(([k, v]) => [k, v.label]))], outfit: ['Klær', OUTFITS], color: ['Farge', Object.fromEntries(Object.entries(COLORS).map(([k, v]) => [k, v[0]]))], hat: ['Hodeplagg', HATS] };

const HOSTS3D = {
  'what-if': ['Rusty', 'fox', 'hoodie', 'teal', 'none'],
  history: ['Professor Bruno', 'bear', 'suit', 'brown', 'none'],
  mysteries: ['Detective Grey', 'wolf', 'suit', 'navy', 'tophat'],
  space: ['Captain Bun', 'rabbit', 'spacesuit', 'orange', 'space'],
  science: ['Dr. Pip', 'frog', 'labcoat', 'purple', 'none'],
  horror: ['Bones', 'skeleton', 'robe', 'purple', 'none'],
  facts: ['Momo', 'monkey', 'hoodie', 'red', 'cap'],
  nature: ['Ranger Leo', 'lion', 'vest', 'green', 'safari'],
  biography: ['Clara', 'woman', 'suit', 'red', 'none'],
  mythology: ['Old Howl', 'wolf', 'robe', 'blue', 'laurel'],
  motivation: ['Coach Tusk', 'bear', 'hoodie', 'red', 'headphones'],
  story: ['Hazel', 'rabbit', 'robe', 'pink', 'none'],
  future: ['Unit B-7', 'robot', 'vest', 'teal', 'none'],
  custom: ['Rusty', 'fox', 'hoodie', 'blue', 'none'],
};

const slug = (v) => String(v ?? '').trim().toLowerCase().replace(/[_\s]+/g, '-').replace(/[^a-z0-9-]/g, '');

const SPECIES_SYN = { human: 'man', person: 'man', boy: 'man', male: 'man', king: 'man', girl: 'woman', female: 'woman', queen: 'woman', dog: 'wolf', bunny: 'rabbit', android: 'robot', toad: 'frog', ape: 'monkey', gorilla: 'monkey', tiger: 'lion', panda: 'bear', martian: 'alien' };

// Kroppsbygning: [norsk navn, bredde]
export const BUILDS = { slim: ['Slank', 0.9], normal: ['Vanlig', 1], strong: ['Kraftig', 1.13], heavy: ['Tung', 1.27] };

/** Størrelsen figuren skal ha i verden. 165 cm er vanlig figurhøyde; uten oppgitt høyde brukes kostymets egen. */
export function bodyOf(look) {
  const c = COSTUMES[look?.costume];
  return { scale: look?.height ? look.height / 165 : c?.scale || 1, wide: BUILDS[look?.build]?.[1] || 1 };
}

// Utsnitt en regissør kan be om ved navn i stage3d.views (ellers: tall = stedets egne utsikter, -1 = velg selv).
export const SHOTS3D = ['close', 'medium', 'full', 'profile', 'back', 'low', 'top', 'hands', 'blade', 'thing', 'group', 'all'];

export function normalizeLook3d(look, i = 0) {
  const s = look && typeof look === 'object' ? look : {};
  const pick = (f, d) => {
    const v = slug(s[f]);
    if (LOOK3D[f].includes(v)) return v;
    if (f === 'species' && SPECIES_SYN[v]) return SPECIES_SYN[v];
    return d;
  };
  const cm = Math.round(Number(s.height ?? s.heightCm));
  const build = slug(s.build);
  return { ...(cm >= 80 && cm <= 260 ? { height: cm } : {}), ...(BUILDS[build] && build !== 'normal' ? { build } : {}), species: pick('species', ['fox', 'bear', 'rabbit', 'wolf'][i % 4]), outfit: pick('outfit', 'shirt'), color: pick('color', ['teal', 'red', 'blue', 'purple'][i % 4]), hat: pick('hat', 'none'), costume: pick('costume', 'none') };
}

/** Kostymet som passer til emnet (tittel, idé, manus), eller 'none'. */
export function costumeFor(text) {
  const t = ` ${String(text || '').toLowerCase().replace(/[^a-z0-9-]+/g, ' ')} `;
  let best = 'none';
  let top = 0;
  for (const [id, c] of Object.entries(COSTUMES)) {
    let n = 0;
    for (const w of (c.words || '').split(' ')) if (w && t.includes(` ${w.replace(/-/g, ' ')} `)) n += t.split(` ${w.replace(/-/g, ' ')} `).length - 1;
    if (n > top) {
      top = n;
      best = id;
    }
  }
  // Ett tilfeldig ord er ikke nok: emnet må være i tittelen eller gå igjen i teksten.
  return top >= 3 ? best : 'none';
}

const cleanId = (v) => slug(v).replace(/^-+|-+$/g, '').slice(0, 20);

/** Retter rollelisten: høyst 5 figurer, unike id-er, gyldig utseende. Den første er programlederen. */
export function normalizeCast3d(cast) {
  const out = [];
  for (const c of Array.isArray(cast) ? cast : []) {
    if (!c || typeof c !== 'object') continue;
    let id = cleanId(c.id || c.name) || `c${out.length + 1}`;
    while (out.some((x) => x.id === id)) id = `${id}-${out.length + 1}`;
    out.push({ id, name: String(c.name || id).trim().slice(0, 40) || id, role: out.length ? 'character' : 'narrator', look3d: normalizeLook3d(c.look3d || c.look || c, out.length), ...(validVoice(c.voice) ? { voice: c.voice } : {}), ...(VOICE_STYLES[slug(c.voiceStyle)] ? { voiceStyle: slug(c.voiceStyle) } : {}) });
    if (out.length >= 5) break;
  }
  return out;
}

export function defaultCast3d(categoryId) {
  const [name, species, outfit, color, hat] = HOSTS3D[categoryId] || HOSTS3D.custom;
  return [{ id: 'host', name, role: 'narrator', look3d: { species, outfit, color, hat, costume: 'none' } }];
}

// ------------------------------------------------------------------ steder

// [norsk navn, nøkkelord i fortelling/bakgrunnsbeskrivelse]
export const PLACES = {
  meadow: ['Eng', 'meadow field grass hill countryside park garden village nature'],
  farm: ['Gård', 'farm barn farmer crops wheat cow harvest'],
  forest: ['Skog', 'forest woods jungle rainforest trees wild'],
  city: ['By', 'city street town traffic downtown building skyscraper office urban'],
  suburb: ['Hage og hus', 'house home backyard neighborhood suburb family'],
  desert: ['Ørken', 'desert sahara dune egypt pyramid sand camel drought dry'],
  beach: ['Strand', 'beach island coast shore tropical palm ocean sea wave tsunami'],
  underwater: ['Under vann', 'underwater seabed deep diving reef fish shark whale submarine'],
  arctic: ['Is og snø', 'arctic antarctic snow ice frozen winter glacier polar cold freeze'],
  mountains: ['Fjell', 'mountain mountains cliff valley alps everest peak climb'],
  volcano: ['Vulkanland', 'volcano lava eruption magma hell ash'],
  space: ['Verdensrommet', 'space galaxy star stars orbit universe planet planets solar asteroid comet nebula cosmos sun'],
  moon: ['Månen', 'moon lunar crater astronaut apollo'],
  mars: ['Mars', 'mars martian rover'],
  castle: ['Borg', 'castle king queen medieval knight kingdom throne siege battle war army empire'],
  rome: ['Antikken', 'rome roman greek greece ancient temple senate gladiator athens zeus gods'],
  graveyard: ['Kirkegård', 'graveyard cemetery ghost haunted grave death dead tomb zombie vampire'],
  lab: ['Laboratorium', 'lab laboratory scientist experiment science chemical test research atom cell virus brain body'],
  room: ['Rom', 'room indoor kitchen bedroom school classroom museum library'],
  lighthouse: ['Fyrtårn i storm', 'lighthouse beacon lantern keeper reef shipwreck'],
  island: ['Japansk øy ved daggry', 'ganryujima musashi kojiro strait'],
  rowboat: ['Robåt i sundet', 'rowboat ferry strait'],
  fishing: ['Japansk fiskevær', 'fishing-village edo'],
  studio: ['Studio', 'idea think money business number'],
  harbor: ['Havn', 'harbor harbour port ship dock sail pirate titanic'],
  prehistoric: ['Urtiden', 'dinosaur dinosaurs prehistoric jurassic extinct extinction mammoth caveman'],
  future: ['Framtidsby', 'future futuristic robot robots cyber technology ai neon hologram'],
};
export const PLACE_IDS = Object.keys(PLACES);

export const TIMES = { auto: 'Automatisk', day: 'Dag', sunset: 'Solnedgang', night: 'Natt', storm: 'Uvær' };

// ------------------------------------------------------------------ handlinger og effekter

export const ACTIONS3D = {
  explain: 'Forklarer', point: 'Peker', walk: 'Går inn', run: 'Løper inn', jump: 'Hopper', cheer: 'Jubler', shrug: 'Trekker på skuldrene', think: 'Tenker', cower: 'Dukker seg',
  wave: 'Vinker', facepalm: 'Tar seg til hodet', dance: 'Danser', rage: 'Er rasende', fall: 'Faller om', fly: 'Svever', fight: 'Slåss', lookup: 'Ser opp',
};
/** Trekkene i en kamp (se fight.js). */
export const FIGHT_MOVES = { circle: 'Sirkler', slash: 'Hugg og parering', smash: 'Hopper og slår i bakken', sweep: 'Lavt sveip', duck: 'Dukker og kommer bak', lock: 'Låste våpen', charge: 'Siste stormløp', stare: 'Stirrer hverandre ned', feint: 'Raske hugg som bommer', onestrike: 'Ett avgjørende slag', show: 'Viser fram våpenet (alene)', swallow: 'Lynraskt hugg i lufta (alene)', twin: 'To sverd samtidig (alene)' };
export const EFFECTS3D = {
  auto: 'Automatisk', pop: 'Spretter fram', drop: 'Faller ned', rise: 'Vokser opp av bakken', build: 'Settes sammen', fly: 'Flyr inn',
  fire: 'Skyter (kanon)', explode: 'Eksploderer', split: 'Deles i to', spin: 'Snurrer fort', stop: 'Snurrer og bråstopper', shake: 'Rister', grow: 'Blir kjempestor', shrink: 'Krymper', burn: 'Tar fyr', freeze: 'Fryser til is', launch: 'Skytes opp', sweep: 'Skyller figuren med seg', lift: 'Suger figuren opp i lufta', lunge: 'Går til angrep', abduct: 'Stråler figuren opp', pull: 'Trekker figuren til seg',  fallover: 'Velter', multiply: 'Blir til mange',
};
// Effekter der tingen allerede er der når ordet sies (de andre er måter å dukke opp på).
export const ENTER_FX = ['pop', 'drop', 'rise', 'build', 'fly'];
export const EVENT_FX = ['fire', 'explode', 'split', 'spin', 'stop', 'shake', 'grow', 'shrink', 'burn', 'freeze', 'launch', 'fallover', 'multiply', 'sweep', 'lift', 'lunge', 'abduct', 'pull'];
// Det tingene gjør med figuren av seg selv når de er på plass (verden skal alltid påvirke figuren).
// Ting som står fast i bakken (de flyter ikke når vannet kommer).
export const GROUNDED_THINGS = new Set(['volcano', 'mountain', 'pyramid', 'castle', 'temple', 'house', 'skyscraper', 'factory', 'tree', 'flower', 'mushroom', 'tombstone', 'zombiehand', 'door', 'bridge', 'iceberg']);
export const THING_ACT = { wave: 'sweep', tornado: 'lift', ufo: 'abduct', blackhole: 'pull', shark: 'lunge', dinosaur: 'lunge', snake: 'lunge', spider: 'lunge', octopus: 'lunge', ghost: 'lunge', zombiehand: 'lunge' };

const FX_WORDS = [
  ['explode', /^(explo\w*|blow\w*|blew|blast\w*|shatter\w*|detonat\w*|destroy\w*|obliterat\w*|smash\w*|demolish\w*)$/],
  ['split', /^(split\w*|slic\w*|crack\w*|inside|core|half|halves|tore|torn|apart|divid\w*|layers?|cut)$/],
  ['stop', /^(stops|stopped|halt\w*|brakes?|froze)$/],
  ['spin', /^(spin\w*|spun|rotat\w*|turns|turning|twist\w*|whirl\w*|orbit\w*)$/],
  ['shake', /^(shak\w*|shook|trembl\w*|earthquake\w*|rumbl\w*|vibrat\w*|quak\w*)$/],
  ['grow', /^(grow\w*|grew|bigger|huge|giant|massive|enormous|expand\w*|swell\w*|gigantic|larger|towering)$/],
  ['shrink', /^(shr[aiu]nk\w*|smaller|tiny|vanish\w*|disappear\w*|collaps\w*|microscopic)$/],
  ['burn', /^(burn\w*|fire|flames?|ignit\w*|scorch\w*|boil\w*|melt\w*|hot|hottest)$/],
  ['freeze', /^(freez\w*|frozen|ice|icy|cold|colder|coldest)$/],
  ['launch', /^(launch\w*|fl(y|ew|ies|ying|ung)|soar\w*|thrown|hurl\w*|lift\w*|shot|rocket\w*|escape\w*|float\w*)$/],
  ['fallover', /^(fell|falls?|falling|topple\w*|crumbl\w*|died|dies|defeat\w*)$/],
  ['multiply', /^(multipl\w*|millions?|billions?|thousands?|hundreds?|everywhere|spread\w*|dozens|many|all)$/],
];
export const fxOfWord = (w) => FX_WORDS.find(([, re]) => re.test(w))?.[0] || null;

// ------------------------------------------------------------------ ting

// id: [norsk navn, nøkkelord (entall – flertall finnes automatisk), vekt]. Høyere vekt vinner når flere ting nevnes.
export const THINGS = {
  earth: ['Jordkloden', 'earth world globe planet', 3],
  moon: ['Månen', 'moon lunar', 3],
  sun: ['Sola', 'sun solar sunlight', 3],
  saturn: ['Saturn', 'saturn ring jupiter', 3],
  mars: ['Mars', 'mars', 3],
  blackhole: ['Svart hull', 'blackhole gravity singularity', 4],
  galaxy: ['Galakse', 'galaxy universe cosmos milky', 3],
  star: ['Stjerne', 'star supernova famous celebrity', 2],
  meteor: ['Meteor', 'meteor asteroid comet meteorite impact', 4],
  rocket: ['Rakett', 'rocket spacecraft spaceship nasa missile', 4],
  satellite: ['Satellitt', 'satellite gps signal', 3],
  ufo: ['UFO', 'ufo alien aliens abduct', 4],
  volcano: ['Vulkan', 'volcano erupt eruption lava magma', 5],
  tornado: ['Tornado', 'tornado wind hurricane cyclone storm gust', 4],
  wave: ['Kjempebølge', 'tsunami wave flood ocean sea water', 3],
  lightning: ['Lyn', 'lightning thunder electric electricity power energy', 3],
  cloud: ['Sky', 'cloud rain weather atmosphere air oxygen', 2],
  mountain: ['Fjell', 'mountain everest peak hill rock', 2],
  iceberg: ['Isfjell', 'iceberg glacier ice', 4],
  fire: ['Bål', 'fire flame burn burning bonfire heat', 2],
  tree: ['Tre', 'tree forest wood plant', 2],
  flower: ['Blomst', 'flower bloom rose bee garden', 2],
  mushroom: ['Sopp', 'mushroom fungus fungi', 4],
  pyramid: ['Pyramide', 'pyramid egypt pharaoh cleopatra giza', 5],
  castle: ['Borg', 'castle fortress kingdom medieval', 4],
  temple: ['Tempel', 'temple rome roman greek athens senate parthenon empire', 3],
  house: ['Hus', 'house home family village', 2],
  skyscraper: ['Skyskraper', 'skyscraper building city tower', 2],
  bridge: ['Bro', 'bridge', 3],
  factory: ['Fabrikk', 'factory industry industrial pollution machine', 3],
  ship: ['Seilskip', 'ship sail pirate columbus viking voyage boat fleet', 4],
  liner: ['Dampskip', 'titanic liner cruise steamship', 5],
  submarine: ['Ubåt', 'submarine', 5],
  car: ['Bil', 'car drive driver road traffic vehicle', 2],
  train: ['Tog', 'train railway locomotive', 4],
  plane: ['Fly', 'plane airplane aircraft flight jet pilot', 4],
  tank: ['Stridsvogn', 'tank military', 3],
  dinosaur: ['Dinosaur', 'dinosaur trex tyrannosaurus jurassic extinct extinction', 5],
  whale: ['Hval', 'whale', 5],
  shark: ['Hai', 'shark megalodon predator', 5],
  fish: ['Fisk', 'fish', 3],
  octopus: ['Blekksprut', 'octopus kraken squid tentacle', 5],
  spider: ['Edderkopp', 'spider web', 5],
  snake: ['Slange', 'snake serpent venom cobra python', 5],
  bird: ['Fugl', 'bird eagle pigeon crow', 3],
  elephant: ['Elefant', 'elephant mammoth', 5],
  horse: ['Hest', 'horse cavalry gallop rider', 4],
  cow: ['Ku', 'cow cattle milk', 4],
  skull: ['Hodeskalle', 'skull death dead die died kill deadly poison skeleton bone', 2],
  ghost: ['Spøkelse', 'ghost haunted spirit', 4],
  zombiehand: ['Hånd fra grava', 'zombie grave undead', 4],
  brain: ['Hjerne', 'brain mind memory intelligence smart', 3],
  heart: ['Hjerte', 'heart love blood pulse', 2],
  eye: ['Øye', 'eye see vision sight look', 2],
  dna: ['DNA', 'dna gene genetic genome', 5],
  virus: ['Virus', 'virus disease plague bacteria infection pandemic germ', 4],
  atom: ['Atom', 'atom atomic nuclear particle electron physics quantum', 4],
  flask: ['Kolbe', 'chemical experiment science scientist potion laboratory lab', 3],
  microscope: ['Mikroskop', 'microscope research study', 3],
  telescope: ['Teleskop', 'telescope astronomer observe galileo', 3],
  bulb: ['Lyspære', 'idea bulb light invention invent inventor edison discover', 2],
  magnet: ['Magnet', 'magnet magnetic field', 4],
  robot: ['Robot', 'robot android machine', 4],
  computer: ['Datamaskin', 'computer internet software data code ai online', 3],
  phone: ['Mobil', 'phone smartphone app', 3],
  clock: ['Klokke', 'clock time hour minute second seconds century year years moment', 1],
  hourglass: ['Timeglass', 'hourglass wait waited', 2],
  calendar: ['Kalender', 'calendar day week month date', 1],
  coins: ['Mynter', 'money coin rich gold dollar wealth cost pay price tax bank billion', 2],
  chest: ['Skattekiste', 'treasure chest fortune loot', 4],
  diamond: ['Diamant', 'diamond gem jewel crystal', 4],
  crown: ['Krone', 'crown king queen emperor ruler royal caesar monarch throne', 3],
  swordpair: ['Vanlig sverd og langsverd', 'swordpair', 2],
  oarpair: ['Langsverd og tresverd', 'oarpair', 2],
  sword: ['Sverd', 'sword battle fight knight warrior attack gladiator soldier army war', 3],
  shield: ['Skjold', 'shield protect defend defense armor', 3],
  cannon: ['Kanon', 'cannon artillery gunpowder siege', 4],
  bomb: ['Bombe', 'bomb explosion explode nuclear weapon dynamite', 4],
  book: ['Bok', 'book story history write written read library legend', 1],
  scroll: ['Skriftrull', 'scroll letter law treaty document map', 2],
  camera: ['Kamera', 'camera photo film video movie', 2],
  guitar: ['Gitar', 'music guitar song band', 3],
  ball: ['Fotball', 'football soccer ball sport game goal', 3],
  trophy: ['Pokal', 'trophy win winner victory champion success record best', 2],
  pizza: ['Pizza', 'pizza', 5],
  burger: ['Burger', 'burger food eat hungry meal', 2],
  coffee: ['Kaffe', 'coffee caffeine tea drink cup', 3],
  apple: ['Eple', 'apple fruit newton healthy', 3],
  bed: ['Seng', 'bed sleep dream asleep night', 2],
  door: ['Dør', 'door gate enter secret unknown mystery', 1],
  key: ['Nøkkel', 'key lock unlock', 2],
  question: ['Spørsmålstegn', 'question why what how wonder mystery unknown guess', 1],
  exclaim: ['Utropstegn', 'warning danger dangerous alert surprising', 1],
  arrow: ['Pil', 'rise increase faster speed grow higher', 1],
  thermometer: ['Termometer', 'temperature degrees celsius fever heat', 3],
  tombstone: ['Gravstein', 'grave tomb buried funeral tombstone', 3],
  bell: ['Bjelle', 'subscribe notification bell', 3],
  speech: ['Snakkeboble', 'comment tell say said speak language talk', 1],
};
export const THING_IDS = Object.keys(THINGS);

const KEYWORDS = new Map();
for (const [id, [, words, weight]] of Object.entries(THINGS)) for (const w of words.split(' ')) if (!KEYWORDS.has(w) || KEYWORDS.get(w).weight < weight) KEYWORDS.set(w, { id, weight });

/** Grunnformer av et ord: «volcanoes» → volcano, «erupted» → erupt, «cities» → city. */
function stems(w) {
  const out = [w];
  const base = w.replace(/'s$/, '');
  if (base !== w) out.push(base);
  for (const [re, to] of [[/ies$/, 'y'], [/es$/, ''], [/s$/, ''], [/ing$/, ''], [/ing$/, 'e'], [/ed$/, ''], [/ed$/, 'e'], [/ning$/, 'n'], [/ged$/, 'g']]) if (re.test(base) && base.length > 4) out.push(base.replace(re, to));
  return out;
}

export function thingOfWord(word) {
  const w = normWord(word);
  for (const s of stems(w)) if (KEYWORDS.has(s)) return KEYWORDS.get(s);
  return null;
}

const THING_SYN = { planet: 'earth', globe: 'earth', rings: 'saturn', asteroid: 'meteor', comet: 'meteor', spaceship: 'rocket', tsunami: 'wave', ocean: 'wave', storm: 'tornado', hurricane: 'tornado', boat: 'ship', titanic: 'liner', airplane: 'plane', building: 'skyscraper', city: 'skyscraper', money: 'coins', gold: 'coins', treasure: 'chest', gem: 'diamond', lightbulb: 'bulb', idea: 'bulb', laptop: 'computer', smartphone: 'phone', football: 'ball', grave: 'tombstone', campfire: 'fire', trex: 'dinosaur', potion: 'flask', cup: 'coffee', map: 'scroll', 'black-hole': 'blackhole', 'question-mark': 'question' };

export function pickThing(v) {
  const s = slug(v);
  if (!s) return null;
  if (THINGS[s]) return s;
  if (THING_SYN[s]) return THING_SYN[s];
  if (THINGS[s.replace(/e?s$/, '')]) return s.replace(/e?s$/, '');
  const hits = s.split('-').map((w) => thingOfWord(w)).filter(Boolean).sort((a, b) => b.weight - a.weight);
  return hits[0]?.id || null;
}

// ------------------------------------------------------------------ egne ting fra AI-en

export const SHAPES = ['box', 'ball', 'cylinder', 'cone', 'ring', 'pyramid'];
const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Number(v))) : d);
const tri = (a, d, lo, hi) => [0, 1, 2].map((i) => Math.round(num(Array.isArray(a) ? a[i] : undefined, Array.isArray(d) ? d[i] : d, lo, hi) * 1000) / 1000);

/** En ting AI-en har tegnet selv av enkle former (når ingen av de ferdige passer). */
export function cleanCustom(c) {
  const parts = (Array.isArray(c?.parts) ? c.parts : [])
    .slice(0, 40)
    .filter((p) => p && SHAPES.includes(slug(p.shape)))
    .map((p) => ({
      shape: slug(p.shape),
      color: /^#[0-9a-f]{6}$/i.test(p.color) ? p.color.toLowerCase() : '#b8bcc8',
      size: tri(p.size, 0.5, 0.02, 4),
      pos: tri(p.pos, 0, -4, 5),
      rot: tri(p.rot, 0, -360, 360),
      ...(p.glow ? { glow: true } : {}),
    }));
  return parts.length >= 2 ? { name: String(c.name || 'thing').slice(0, 40), parts } : null;
}

// ------------------------------------------------------------------ regi per scene

/**
 * Regien slik den lagres i manuset – bare det som er valgt (resten velger StoryGen ut fra teksten).
 * { place, time, cast: [id], mood, action, show: [{ thing | custom, word, effect, label }] }
 */
/** Replikkene i en scene: [{ who: figur-id | 'narrator', text, mood? }], eller null når scenen har vanlig fortellertekst. */
export function cleanDialogue(lines, cast, clean = (s) => String(s).replace(/\s+/g, ' ').trim()) {
  if (!Array.isArray(lines)) return null;
  const known = new Map();
  for (const c of cast || []) {
    known.set(c.id, c.id);
    known.set(cleanId(c.name), c.id);
  }
  const out = [];
  for (const l of lines) {
    const text = clean(String(l?.text || '')).slice(0, 600);
    if (!text) continue;
    const who = known.get(cleanId(l?.who)) || 'narrator';
    const mood = MOODS.includes(slug(l?.mood)) ? slug(l.mood) : null;
    const last = out[out.length - 1];
    if (last && last.who === who && (last.mood || null) === mood) last.text += ` ${text}`;
    else out.push({ who, text, ...(mood && who !== 'narrator' ? { mood } : {}) });
    if (out.length >= 12) break;
  }
  return out.length ? out : null;
}

export function cleanStage3d(st, cast) {
  if (!st || typeof st !== 'object') return null;
  const out = {};
  const place = slug(st.place);
  if (PLACES[place]) out.place = place;
  if (st.time && st.time !== 'auto' && TIMES[slug(st.time)]) out.time = slug(st.time);
  const ids = (cast || []).map((c) => c.id);
  const who = (Array.isArray(st.cast) ? st.cast : typeof st.cast === 'string' ? [st.cast] : []).map(cleanId).filter((x, i, a) => ids.includes(x) && a.indexOf(x) === i);
  if (who.length) out.cast = who.slice(0, 3);
  if (MOODS.includes(slug(st.mood))) out.mood = slug(st.mood);
  if (ACTIONS3D[slug(st.action)]) out.action = slug(st.action);
  if (Array.isArray(st.moves)) { const mv = st.moves.map(slug).filter((x) => FIGHT_MOVES[x]).slice(0, 10); if (mv.length) out.moves = mv; }
  if (ids.includes(cleanId(st.win))) out.win = cleanId(st.win);
  // Styrt fortelling: hvilke utsikter fortelleren skal vise (-1 = figurene), og hva av kostymet som er borte nå.
  if (Array.isArray(st.views)) { const v = st.views.map((x) => (SHOTS3D.includes(x) ? x : Math.round(Number(x)))).filter((x) => typeof x === 'string' || (x >= -1 && x < 40)).slice(0, 16); if (v.length) out.views = v; }
  if (st.face === 'away') out.face = 'away';
  if (st.measure && typeof st.measure === 'object') { const m = Object.fromEntries(Object.entries(st.measure).filter(([k, v]) => ids.includes(cleanId(k)) && typeof v === 'string' && v.trim()).map(([k, v]) => [cleanId(k), v.trim().slice(0, 28)])); if (Object.keys(m).length) out.measure = m; }
  if (Array.isArray(st.drop)) { const d = st.drop.map(slug).filter((x) => GEAR[x]).slice(0, 4); if (d.length) out.drop = d; }
  if (Array.isArray(st.wear)) {
    const wear = [...new Set(st.wear.map(slug).filter((x) => GEAR[x]))].slice(0, 3);
    if (wear.length || st.wear.length === 0) out.wear = wear;
  }
  if (Array.isArray(st.show)) {
    const show = [];
    for (const s of st.show) {
      if (!s) continue;
      const custom = s.custom ? cleanCustom(s.custom) : null;
      const thing = custom ? 'custom' : pickThing(typeof s === 'string' ? s : s.thing);
      if (!thing) continue;
      const effect = slug(s.effect);
      show.push({
        thing,
        ...(custom ? { custom } : {}),
        word: normWord(String(s.word || '').split(/\s+/)[0]),
        ...(EFFECTS3D[effect] && effect !== 'auto' ? { effect } : {}),
        ...(typeof s.label === 'string' && s.label.trim() ? { label: s.label.trim().slice(0, 24) } : {}),
      });
      if (show.length >= 3) break;
    }
    // En tom liste betyr «ingen ting», og beholdes bare når brukeren har valgt det selv.
    if (show.length || st.none) out.show = show;
    if (st.none && !show.length) out.none = true;
  }
  return Object.keys(out).length ? out : null;
}

// Automatiske valg i historiske og eventyrlige kategorier: ikke skyskrapere og biler i oldtiden.
const OLD_WORLD = new Set(['history', 'mythology', 'story']);
const OLD_THING = { skyscraper: 'castle', car: 'horse', phone: 'scroll', computer: 'book', robot: 'sword', calendar: 'hourglass', camera: 'scroll' };
const OLD_PLACE = { city: 'rome', suburb: 'meadow', studio: 'rome', future: 'castle', lab: 'room' };

const PLACE_WORDS = new Map();
for (const [id, [, words]] of Object.entries(PLACES)) for (const w of words.split(' ')) PLACE_WORDS.set(w, id);

const CATEGORY_PLACES = {
  'what-if': ['meadow', 'city', 'suburb', 'mountains'], history: ['castle', 'rome', 'meadow', 'harbor'], mysteries: ['graveyard', 'forest', 'city'], space: ['space', 'moon', 'mars'],
  science: ['lab', 'studio', 'meadow'], horror: ['graveyard', 'forest'], facts: ['studio', 'city', 'meadow'], nature: ['forest', 'meadow', 'beach'], biography: ['room', 'city', 'studio'],
  mythology: ['rome', 'mountains', 'forest'], motivation: ['mountains', 'city', 'studio'], story: ['forest', 'castle', 'meadow'], future: ['future', 'lab', 'space'], custom: ['meadow', 'city', 'studio'],
};

const ACTION_BY_MOOD = {
  neutral: ['explain', 'point', 'explain'], happy: ['wave', 'explain', 'cheer'], excited: ['jump', 'cheer', 'point'], sad: ['facepalm', 'explain'], angry: ['rage', 'point'],
  scared: ['cower', 'run'], surprised: ['jump', 'lookup', 'cower'], thinking: ['think', 'shrug'], smug: ['explain', 'point'], determined: ['walk', 'point'],
};

/** Ting som nevnes i scenen: [{ thing, word, i (ordnummer), weight }], viktigst først. */
export function findThings(words) {
  const hits = [];
  words.forEach((w, i) => {
    let h = thingOfWord(w);
    if (normWord(w) === 'hole' && normWord(words[i - 1]) === 'black') h = { id: 'blackhole', weight: 5 };
    if (h && !hits.some((x) => x.thing === h.id)) hits.push({ thing: h.id, word: normWord(w), i, weight: h.weight });
  });
  return hits.sort((a, b) => b.weight - a.weight || a.i - b.i);
}

/**
 * Regien for alle scenene: det manuset sier, og resten ut fra ordene i fortellingen.
 * @param {Array} scenes  [{ id, narration, stage3d, hint }] (hint = bakgrunnsbeskrivelsen, hvis den finnes)
 */
export function resolveStages3d(scenes, cast, { categoryId = 'custom', seed = 0, title = '' } = {}) {
  const host = cast[0]?.id;
  const pool = CATEGORY_PLACES[categoryId] || CATEGORY_PLACES.custom;
  const titleThings = findThings(title.split(/\s+/)).filter((h) => h.weight >= 2);
  let prevPlace = null;
  let same = 0;
  let prevThing = null;
  return scenes.map((s, i) => {
    const st = s.stage3d || {};
    const words = String(s.narration || '').split(/\s+/).filter(Boolean);
    // Sted: valgt → ord i teksten → samme som forrige (noen scener) → kategorien.
    let place = st.place;
    if (!place) {
      const score = new Map();
      const add = (txt, k) => {
        for (const w of String(txt || '').split(/\s+/)) for (const q of stems(normWord(w))) if (PLACE_WORDS.has(q)) score.set(PLACE_WORDS.get(q), (score.get(PLACE_WORDS.get(q)) || 0) + k);
      };
      add(s.narration, 2);
      add(s.hint, 1);
      const best = [...score].sort((a, b) => b[1] - a[1])[0];
      if (best) place = best[0];
      else if (prevPlace && same < 2) place = prevPlace;
      else place = pool[(i + seed) % pool.length];
      if (OLD_WORLD.has(categoryId)) place = OLD_PLACE[place] || place;
    }
    same = place === prevPlace ? same + 1 : 0;
    prevPlace = place;
    const mood = st.mood || guessMood(s.narration);
    let action = st.action;
    if (!action) {
      const a = ACTION_BY_MOOD[mood] || ACTION_BY_MOOD.neutral;
      action = i === 0 ? 'walk' : a[(i + seed) % a.length];
    }
    let show = st.show;
    if (!show && !st.none) {
      // I en samtale er det figurene som bærer scenen: høyst én ting, og bare når den er tydelig.
      const talk = (s.speakers || []).some((x) => x !== 'narrator');
      show = findThings(words).slice(0, talk ? 1 : 3).filter((h, k) => (talk ? h.weight >= 3 : k === 0 || h.weight >= 2)).sort((a, b) => a.i - b.i).map(({ thing, word }) => ({ thing: (OLD_WORLD.has(categoryId) && OLD_THING[thing]) || thing, word })).filter((x, k, a) => a.findIndex((y) => y.thing === x.thing) === k);
      // Nevner scenen ingenting som kan vises, brukes hovedtingen fra tittelen (men ikke to ganger på rad).
      if (!show.length && !talk) {
        const h = titleThings.find((x) => x.thing !== prevThing) || titleThings[0];
        show = h && h.thing !== prevThing ? [{ thing: h.thing, word: '' }] : [{ thing: i % 2 ? 'question' : 'book', word: '' }];
      }
    }
    prevThing = show?.[0]?.thing || null;
    // Utstyr: det stedet, været og tingene krever. [{ id, thing }] – thing = tas på når den tingen kommer.
    const wear = [];
    if (st.wear) for (const id of st.wear) wear.push({ id, thing: null });
    else {
      for (const id of PLACE_GEAR[place] || []) wear.push({ id, thing: null });
      if (st.time === 'storm' && !['space', 'moon', 'underwater', 'lab', 'room', 'studio'].includes(place)) wear.push({ id: 'umbrella', thing: null });
      for (const x of show || []) for (const id of THING_GEAR[x.thing] || []) if (!wear.some((w) => w.id === id)) wear.push({ id, thing: x.thing });
      // Briller og hjelmer sitter på samme sted: det som kommer med tingen, vinner.
      if (wear.some((w) => ['snorkel', 'helmet'].includes(w.id))) for (let k = wear.length - 1; k >= 0; k--) if (wear[k].id === 'sunglasses') wear.splice(k, 1);
      // Under vann trengs dykkermaske, ikke badering.
      if (place === 'underwater') for (let k = wear.length - 1; k >= 0; k--) if (wear[k].id === 'swimring') wear.splice(k, 1);
      if (wear.some((w) => w.id === 'swimring')) for (let k = wear.length - 1; k >= 0; k--) if (wear[k].id === 'umbrella') wear.splice(k, 1);
    }
    if (st.time === 'night') for (let k = wear.length - 1; k >= 0; k--) if (wear[k].id === 'sunglasses' && !st.wear) wear.splice(k, 1);
    // Alle som snakker i scenen, må være med i den.
    const known = cast.map((c) => c.id);
    const speakers = [...new Set(s.speakers || [])].filter((x) => known.includes(x));
    const people = [...new Set([...(st.cast || []), ...speakers])].filter((x) => known.includes(x));
    if (people.length > 3) people.sort((a, b) => speakers.includes(b) - speakers.includes(a));
    return { place, time: st.time || null, ...(st.moves ? { moves: st.moves } : {}), ...(st.win ? { win: st.win } : {}), ...(st.views ? { views: st.views } : {}), ...(st.drop ? { drop: st.drop } : {}), ...(st.face ? { face: st.face } : {}), ...(st.measure ? { measure: st.measure } : {}), cast: people.length ? people.slice(0, 3) : [host], mood, action, show: show || [], wear };
  });
}
