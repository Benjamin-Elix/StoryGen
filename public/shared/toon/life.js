// Liv i tegnefilm-bakgrunnen: skyer som driver, fugler, regn, snø, røyk, gnister, trafikk, lyn osv.
// Tegnes i samme stil som figurene (flate farger, mørk strek). Hva som er med i en scene, leses ut av
// lydplanen og bakgrunnsbeskrivelsen («cars passing by» → biler), eller velges for hånd per scene.
// Lydeffekter med noe som beveger seg («a car speeding past») gir en hendelse: bilen kjører forbi
// akkurat når lyden spilles.
//
// Alt regnes ut fra tiden t og faste tilfeldige tall per scene, så hvert bilde kan tegnes for seg
// (forhåndsvisningen hopper fritt, og serveren tegner bildene i flere tråder samtidig).
import { hash01, hashString, clamp, lerp } from '../rng.js';
import { effectTime } from '../sound.js';
import { INK, CLOTH } from './draw.js';

const TAU = Math.PI * 2;

/** Elementene som kan være i bakgrunnen, i den rekkefølgen de velges (de første går foran). */
export const LIFE_TYPES = ['rain', 'snow', 'storm', 'smoke', 'embers', 'firelight', 'fog', 'cars', 'carts', 'riders', 'planes', 'birds', 'leaves', 'stars', 'clouds', 'dust'];

export const LIFE_LABELS = {
  clouds: '☁️ Skyskygger',
  birds: '🐦 Fugler',
  stars: '⭐ Stjerner',
  rain: '🌧️ Regn',
  snow: '❄️ Snø',
  storm: '⚡ Lyn',
  leaves: '🍂 Løv',
  embers: '🔥 Gnister',
  firelight: '🕯️ Ildlys',
  smoke: '💨 Røyk',
  fog: '🌫️ Tåke',
  dust: '✨ Støv i lyset',
  cars: '🚗 Biler',
  carts: '🐴 Hestekjerrer',
  riders: '🏇 Ryttere',
  planes: '✈️ Fly',
};

export const MAX_LIFE = 4;

// Ord i beskrivelsene (engelsk) som gir hvert element.
const RULES = [
  ['rain', /\b(rain|raining|rainy|downpour|drizzle|rainstorm)\b/],
  ['snow', /\b(snow|snowy|snowfall|snowing|snowstorm|blizzard|snowflakes|winter|wintry)\b/],
  ['storm', /\b(thunder|thunderstorm|lightning)\b/],
  ['smoke', /\b(smoke|smoky|smoking|smoulder\w*|smolder\w*|burning|burned|ruins|chimneys?|battlefield|cannons?)\b/],
  ['embers', /\b(fire|fires|flames?|burning|blaze|blazing|campfire|bonfire|embers|sparks|forge|lava|inferno)\b/],
  ['firelight', /\b(campfire|bonfire|fireplace|hearth|torch|torches|torchlight|candles?|candlelit|lanterns?|oil lamps?|forge|flames?|burning)\b/],
  ['fog', /\b(fog|foggy|mist|misty|haze|hazy|swamp|marsh|moor)\b/],
  ['cars', /\b(cars?|traffic|highway|taxis?|vehicles?|car horns?|engines? (?:roar|hum|passing)|motorway|freeway)\b/],
  ['carts', /\b(carts?|wagons?|carriages?|oxcarts?|cart wheels)\b/],
  // Hester som står og stamper («horses shifting») gir ingen ryttere – bare hester i bevegelse.
  ['riders', /\b(hooves|hoofbeats|gallop\w*|cavalry|riders?|horsemen|chariots?)\b|\bhorses?\b[^.,;]*\b(runs?|running|charg\w*|races?|racing|pass(?:es|ing|ed)?|approach\w*|thunder\w*|trot\w*|rid(?:e|es|ing|ers?)|rode)\b/],
  ['planes', /\b(airplanes?|aeroplanes?|aircraft|jets?|airport|propeller planes?|planes? overhead)\b/],
  ['birds', /\b(birds?|birdsong|seagulls?|gulls?|crows?|ravens?|pigeons?|songbirds?|sparrows?)\b/],
  ['leaves', /\b(autumn|falling leaves|leaves rustling|rustling leaves|leaves blowing)\b/],
  ['stars', /\b(night|nighttime|starry|stars|crickets|owls?|moonlit|midnight)\b/],
  ['clouds', /\b(sky|wind|windy|breeze|fields?|meadows?|grassland|steppes?|plains?|hills?|mountains?|valley|coast|beach|sea|ocean|desert|countryside|farm|harbou?r|village|city|town|square|streets?|road|plaza|courtyard|outdoors?)\b/],
  ['dust', /\b(hall|room|chamber|library|corridor|temple|church|cathedral|tomb|cave|attic|study|office|interior|throne room|tent|dungeon|workshop|kitchen|tavern|museum|classroom|laboratory|palace)\b/],
];
// Innendørs: ingen himmel, trafikk eller vær (men ildlys, gnister og støv i lyset).
// Det som nevnes først i beskrivelsen, avgjør («throne room in the city palace» er inne, «camp with a tent» er ute).
const INDOOR = /\b(hall|room|chamber|library|corridor|tomb|cave|attic|study|office|interior|throne room|dungeon|workshop|kitchen|tavern|museum|classroom|laboratory|indoors|inside)\b/;
const OUTDOOR = /\b(courtyard|outside|outdoors?|garden|square|streets?|roads?|fields?|sky|plaza|camp|steppe|grassland|hills?|mountains?|plains?|desert|forest|beach|coast|sea|ocean|river|lake|village|harbou?r|valley|meadow|battlefield|city gate|outskirts|rooftops?)\b/;
const NOT_INDOOR = new Set(['rain', 'snow', 'storm', 'fog', 'cars', 'carts', 'riders', 'planes', 'birds', 'leaves', 'stars', 'clouds', 'smoke']);
const ONLY_INDOOR = new Set(['dust']);

function indoorOf(text) {
  const i = text.search(INDOOR);
  const o = text.search(OUTDOOR);
  if (i < 0 && o < 0) return null;
  return i >= 0 && (o < 0 || i < o);
}

/**
 * Inne eller ute (ut fra bakgrunnsbeskrivelsen, ellers bakgrunnslyden): 'indoor' | 'outdoor' | null (vet ikke).
 * @param {object} s  scene fra manuset
 */
export function sceneSetting(s) {
  const v = indoorOf(String(s?.imagePrompt || '').toLowerCase()) ?? indoorOf(String(s?.sound?.ambience || '').toLowerCase());
  return v === null ? null : v ? 'indoor' : 'outdoor';
}

/**
 * Hva som beveger seg i bakgrunnen, ut fra lydplanen (bakgrunnslyden) og bakgrunnsbeskrivelsen.
 * @param {string} [ambience]    bakgrunnslyden (engelsk)
 * @param {string} [background]  bakgrunnsbeskrivelsen (imagePrompt, engelsk)
 * @returns {{types: string[], indoor: boolean}}
 */
export function deriveLife(ambience, background) {
  const a = String(ambience || '').toLowerCase();
  const b = String(background || '').toLowerCase();
  const s = [a, b].filter(Boolean).join(' . ');
  const indoor = indoorOf(b) ?? indoorOf(a) ?? false;
  const types = [];
  for (const [type, re] of RULES) {
    if (!re.test(s)) continue;
    if (indoor && NOT_INDOOR.has(type)) continue;
    if (!indoor && ONLY_INDOOR.has(type)) continue;
    types.push(type);
  }
  // Natt: stjerner i stedet for skyer og fugler. Regn/snø/lyn: ingen stjerner.
  let out = types;
  if (out.includes('stars')) out = out.filter((x) => x !== 'clouds' && x !== 'birds');
  if (out.some((x) => x === 'rain' || x === 'snow' || x === 'storm')) out = out.filter((x) => x !== 'stars');
  if (out.includes('storm') && !out.includes('rain') && !out.includes('snow')) out.splice(out.indexOf('storm'), 0, 'rain');
  return { types: out.slice(0, MAX_LIFE), indoor };
}

/** Rydder et håndvalgt utvalg (fra appen). */
export function cleanLife(list) {
  if (!Array.isArray(list)) return null;
  return [...new Set(list.filter((x) => LIFE_TYPES.includes(x)))].slice(0, 6);
}

// Lydeffekter som også synes i bildet (noe som kjører, rir eller flyr forbi, lyn, eksplosjoner).
// Tredje ledd: ord som betyr at lyden ikke er noe som beveger seg forbi («car door slams»).
const EVENT_RULES = [
  ['lightning', /\b(thunder\w*|lightning)\b/],
  ['explosion', /\b(explosions?|explod\w*|blast|bombs?|cannons?|detonat\w*|grenades?|gunpowder)\b/],
  ['car', /\b(cars?|trucks?|vehicles?|motorcycles?|bus|taxi|engines? roar\w*|tires screech\w*)\b/, /\b(doors?|alarms?|keys?|radio|seat ?belts?|ignition|starts?|starting)\b/],
  ['cart', /\b(carts?|wagons?|carriages?)\b/],
  ['rider', /\b(hooves|hoofbeats|gallop\w*|cavalry|riders?|horsemen|chariots?)\b|\bhorses?\b[^.,;]*\b(runs?|running|charg\w*|races?|racing|pass(?:es|ing|ed)?|approach\w*|thunder\w*|trot\w*|rid(?:e|es|ing|ers?)|rode)\b/],
  ['plane', /\b(planes?|airplanes?|aircraft|jets?|airliners?|propellers?)\b/],
  ['birds', /\b(birds?|pigeons?|crows?|doves?|flock)\b[^.,;]*\b(fly|flies|flying|flap\w*|scatter\w*|take off|takes off|flutter\w*|wings)\b|\bwings flap\w*\b/],
];

/** Hendelsen en lydeffekt gir i bildet, eller null. */
export function effectVisual(text) {
  const s = String(text || '').toLowerCase();
  for (const [type, re, not] of EVENT_RULES) if (re.test(s) && !(not && not.test(s))) return type;
  return null;
}

/**
 * Livet i én scene til tidslinjen: håndvalgt (scene.life) eller lest ut av bakgrunnslyden og
 * bakgrunnsbeskrivelsen, pluss hendelser fra lydeffektene (på samme tid som lyden spilles).
 * @param {object} s   scenen i manuset (life, sound, imagePrompt)
 * @param {object} ts  scenen i tidslinjen (audioStart og ord med tider)
 * @param {object} [style]
 * @returns {{types:string[], events?:{type:string, at:number}[], indoor?:boolean} | null}
 */
export function sceneLife(s, ts, style) {
  if (!s || !ts || style?.life === false) return null;
  const manual = cleanLife(s.life);
  const auto = manual ? null : deriveLife(s.sound?.ambience, s.imagePrompt);
  const types = manual || auto.types;
  const events = [];
  for (const e of s.sound?.effects || []) {
    const type = effectVisual(e.sound);
    if (type) events.push({ type, at: effectTime(ts, e) });
  }
  if (!types.length && !events.length) return null;
  return { types, ...(events.length ? { events } : {}), ...(auto?.indoor ? { indoor: true } : {}) };
}

// Hvor lenge en kryssing varer (sekunder over hele bildet) og hvor ofte det kommer en ny.
const PASS = {
  car: { dur: 3.2, every: 6.5 },
  cart: { dur: 9, every: 12 },
  rider: { dur: 4.2, every: 9 },
  plane: { dur: 11, every: 16 },
  birds: { dur: 6.5, every: 10 },
};
const KIND_OF = { cars: 'car', carts: 'cart', riders: 'rider', planes: 'plane', birds: 'birds' };

// ------------------------------------------------------------------ hjelpere

function seedOf(sc) {
  return hashString(`${sc.id || sc.index}:life`);
}
function rnd(sd, a, b = 0) {
  return hash01((sd + Math.imul(a + 1, 0x9e3779b1) + Math.imul(b + 7, 0x85ebca77)) | 0);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function fillStroke(ctx, fill) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.stroke();
}

/** En tykk strek med mørk kant (bein, armer, sjakler). */
function inkLine(ctx, pts, width, color, w) {
  ctx.beginPath();
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]);
  ctx.lineWidth = width + w * 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = w;
}

/**
 * Kryssinger som er i gang ved tid t: faste (fra listen over hva som er i bakgrunnen) og hendelser
 * fra lydeffekter. p = 0–1 gjennom bildet.
 */
function crossings(life, sc, t, sd, kind) {
  const out = [];
  const spec = PASS[kind];
  const plural = Object.keys(KIND_OF).find((k) => KIND_OF[k] === kind);
  if (plural && life.types.includes(plural)) {
    const id = LIFE_TYPES.indexOf(plural) + 1;
    const t0 = sc.start + 0.6 * rnd(sd, id, 1);
    const k0 = Math.max(0, Math.floor((t - spec.dur - t0) / spec.every) - 1);
    for (let k = k0; k < k0 + 6; k++) {
      const st = t0 + k * spec.every + rnd(sd, id * 97 + k, 2) * spec.every * 0.45;
      if (st > t || st > sc.end) break;
      if (t < st + spec.dur) out.push({ p: (t - st) / spec.dur, dir: rnd(sd, id * 97 + k, 3) < 0.5 ? 1 : -1, r: rnd(sd, id * 97 + k, 4), k });
    }
  }
  for (const [i, e] of (life.events || []).entries()) {
    if (e.type !== kind) continue;
    // Midt i bildet litt etter at lyden starter (da er lyden som regel sterkest).
    const st = e.at + 0.9 - spec.dur / 2;
    if (t >= st && t < st + spec.dur) out.push({ p: (t - st) / spec.dur, dir: rnd(sd, 500 + i, 3) < 0.5 ? 1 : -1, r: rnd(sd, 500 + i, 4), k: 1000 + i });
  }
  return out;
}

// ------------------------------------------------------------------ himmel

/**
 * Skyskygger: store, myke skygger som driver sakte over landskapet. De malte bakgrunnene har allerede
 * egne skyer på himmelen; skyggene gir følelsen av at skyene beveger seg, uten å dekke over bildet.
 */
function drawClouds(ctx, o) {
  const { T, t, sd } = o;
  const dir = rnd(sd, 40) < 0.5 ? 1 : -1;
  for (let i = 0; i < 3; i++) {
    const rx = T.w * (0.22 + 0.14 * rnd(sd, 20 + i));
    const ry = T.h * (0.1 + 0.06 * rnd(sd, 25 + i));
    const speed = (0.008 + 0.006 * rnd(sd, 30 + i)) * dir;
    const span = 1 + (2 * rx) / T.w + 0.2;
    let u = (rnd(sd, 50 + i) * span + speed * t) % span;
    if (u < 0) u += span;
    const x = T.x + (u - rx / T.w - 0.1) * T.w;
    const y = T.y + T.h * (0.35 + 0.55 * rnd(sd, 60 + i));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, 'rgba(18,22,48,0.17)');
    g.addColorStop(0.55, 'rgba(18,22,48,0.11)');
    g.addColorStop(1, 'rgba(18,22,48,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
}

function drawStars(ctx, o) {
  const { T, t, sd, k } = o;
  ctx.fillStyle = '#fff6cf';
  for (let i = 0; i < 26; i++) {
    const x = T.x + T.w * rnd(sd, 100 + i);
    const y = T.y + T.h * 0.3 * rnd(sd, 140 + i);
    const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * (1.5 + 2 * rnd(sd, 180 + i)) + 6 * rnd(sd, 220 + i)));
    const r = (1.5 + 2.2 * rnd(sd, 260 + i)) * k;
    ctx.globalAlpha = tw;
    ctx.beginPath();
    ctx.moveTo(x, y - r * 2.2);
    ctx.lineTo(x + r * 0.5, y - r * 0.5);
    ctx.lineTo(x + r * 2.2, y);
    ctx.lineTo(x + r * 0.5, y + r * 0.5);
    ctx.lineTo(x, y + r * 2.2);
    ctx.lineTo(x - r * 0.5, y + r * 0.5);
    ctx.lineTo(x - r * 2.2, y);
    ctx.lineTo(x - r * 0.5, y - r * 0.5);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBird(ctx, x, y, s, flap, lw) {
  const f = 0.35 + 0.65 * flap;
  ctx.beginPath();
  ctx.moveTo(x - s, y - s * 0.55 * f);
  ctx.quadraticCurveTo(x - s * 0.45, y - s * 0.75 * f, x, y);
  ctx.quadraticCurveTo(x + s * 0.45, y - s * 0.75 * f, x + s, y - s * 0.55 * f);
  ctx.lineWidth = lw * 1.1;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/**
 * Fugler som skvetter: når noe smeller i scenen (treff, slag i bordet, eksplosjon), letter en flokk fra
 * bakken i bakgrunnen og flyr bort. o: { T (bakgrunnens rektangel), t, lw, times: [s], seed }.
 */
export function drawStartle(ctx, o) {
  const { T, t, lw, times, seed } = o;
  const DUR = 2.6;
  for (const [j, t0] of times.entries()) {
    const d = t - t0;
    if (d < 0 || d > DUR + 0.4) continue;
    const sd = seed + j * 7919;
    const n = 5 + Math.floor(rnd(sd, 1) * 4);
    const side = rnd(sd, 2) < 0.5 ? -1 : 1;
    // Et sted ved horisonten, litt til siden for midten (der figurene står).
    const u0 = 0.5 + side * (0.18 + 0.22 * rnd(sd, 3));
    const v0 = 0.46 + 0.1 * rnd(sd, 4);
    for (let i = 0; i < n; i++) {
      const di = d - 0.25 * rnd(sd, 10 + i);
      if (di < 0 || di > DUR) continue;
      const u = di / DUR;
      const e = 1 - (1 - u) * (1 - u); // rask start, roligere etter hvert
      const vx = side * (0.1 + 0.18 * rnd(sd, 20 + i)) + (rnd(sd, 30 + i) - 0.5) * 0.16;
      const vy = 0.32 + 0.25 * rnd(sd, 40 + i);
      const x = u0 + (rnd(sd, 50 + i) - 0.5) * 0.08 + vx * e;
      const y = v0 + (rnd(sd, 60 + i) - 0.5) * 0.03 - vy * e;
      const flap = 0.5 + 0.5 * Math.sin(t * (17 + 4 * rnd(sd, 70 + i)) + i * 1.9);
      // Små og langt borte: blir litt mindre mens de flyr bort.
      const s = T.h * (0.011 + 0.006 * rnd(sd, 80 + i)) * (1 - 0.3 * u);
      ctx.globalAlpha = u > 0.85 ? (1 - u) / 0.15 : 1;
      drawBird(ctx, T.x + x * T.w, T.y + y * T.h, s, flap, lw);
    }
  }
  ctx.globalAlpha = 1;
}

function drawBirds(ctx, o) {
  const { T, t, sd, lw, life, sc } = o;
  for (const c of crossings(life, sc, t, sd, 'birds')) {
    const n = 3 + Math.floor(c.r * 4);
    const event = c.k >= 1000;
    const v0 = event ? 0.55 : 0.08 + 0.18 * c.r;
    for (let i = 0; i < n; i++) {
      const ox = (rnd(sd, 300 + c.k * 7 + i) - 0.5) * 0.12;
      const oy = (rnd(sd, 330 + c.k * 7 + i) - 0.5) * 0.08;
      const u = (c.dir > 0 ? lerp(-0.15, 1.15, c.p) : lerp(1.15, -0.15, c.p)) + ox;
      // Hendelse (fugler letter): stiger fra bakken og ut av bildet.
      const v = event ? v0 - c.p * 0.55 + oy : v0 + oy + 0.015 * Math.sin(t * 1.7 + i);
      const flap = 0.5 + 0.5 * Math.sin(t * (13 + 3 * rnd(sd, 360 + i)) + i * 1.7);
      drawBird(ctx, T.x + u * T.w, T.y + v * T.h, T.h * (0.014 + 0.007 * rnd(sd, 390 + i)), flap, lw);
    }
  }
}

function drawPlane(ctx, x, y, L, dir, lw) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * L, L);
  const w = lw / L;
  ctx.lineWidth = w;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  // Haleror
  ctx.beginPath();
  ctx.moveTo(-0.38, -0.03);
  ctx.lineTo(-0.5, -0.2);
  ctx.lineTo(-0.44, -0.2);
  ctx.lineTo(-0.26, -0.03);
  ctx.closePath();
  fillStroke(ctx, '#d94a4a');
  // Kropp
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.5, 0.075, 0, 0, TAU);
  fillStroke(ctx, '#f4f6f9');
  // Vinge
  ctx.beginPath();
  ctx.moveTo(0.08, 0.01);
  ctx.lineTo(-0.12, 0.2);
  ctx.lineTo(-0.2, 0.2);
  ctx.lineTo(-0.08, 0.01);
  ctx.closePath();
  fillStroke(ctx, '#c9d2de');
  // Vinduer
  ctx.fillStyle = '#5b8fd6';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.arc(0.3 - i * 0.09, -0.015, 0.014, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlanes(ctx, o) {
  const { T, t, sd, lw, life, sc } = o;
  for (const c of crossings(life, sc, t, sd, 'plane')) {
    const u = c.dir > 0 ? lerp(-0.12, 1.12, c.p) : lerp(1.12, -0.12, c.p);
    const x = T.x + u * T.w;
    const y = T.y + T.h * (0.07 + 0.12 * c.r);
    const L = T.h * 0.05;
    // Kondensstripe bak flyet
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = Math.max(1, L * 0.06);
    ctx.beginPath();
    ctx.moveTo(x - c.dir * L * 0.45, y);
    ctx.lineTo(x - c.dir * L * 4.5, y + L * 0.05);
    ctx.stroke();
    drawPlane(ctx, x, y, L, c.dir, lw);
  }
}

function drawBolt(ctx, x, y0, y1, sd, i, lw) {
  const pts = [x, y0];
  let px = x;
  const n = 7;
  for (let j = 1; j <= n; j++) {
    px += (rnd(sd, 700 + i * 13 + j) - 0.5) * (y1 - y0) * 0.35;
    pts.push(px, lerp(y0, y1, j / n));
  }
  ctx.lineJoin = 'miter';
  inkLine(ctx, pts, lw * 3.2, '#fff6b0', lw * 1.2);
  ctx.lineJoin = 'round';
}

/** Lyn: faste (storm) hvert 8.–14. sekund og hendelser fra lydeffekter (torden). */
function lightningAt(life, sc, t, sd) {
  const hits = [];
  if (life.types.includes('storm')) {
    const every = 8 + 6 * rnd(sd, 800);
    const t0 = sc.start + 1.5 + 3 * rnd(sd, 801);
    const k = Math.floor((t - t0) / every);
    if (k >= 0) {
      const st = t0 + k * every;
      if (t - st < 0.5) hits.push({ age: t - st, i: k });
    }
  }
  for (const [i, e] of (life.events || []).entries()) if (e.type === 'lightning' && t >= e.at && t - e.at < 0.5) hits.push({ age: t - e.at, i: 100 + i });
  return hits;
}

function drawSky(ctx, o) {
  const ty = o.life.types;
  if (o.life.indoor) return;
  if (ty.includes('stars')) drawStars(ctx, o);
  if (ty.includes('clouds')) drawClouds(ctx, o);
  // Lynet slår ned langt borte, ved siden av figurene (aldri rett bak et hode).
  for (const h of lightningAt(o.life, o.sc, o.t, o.sd)) {
    if (h.age < 0.22) drawBolt(ctx, freeSpot(o, 900 + h.i * 7) * o.W, Math.min(o.T.y, 0), o.T.y + o.T.h * (0.28 + 0.08 * rnd(o.sd, 901 + h.i)), o.sd, h.i, o.lw);
  }
  drawPlanes(ctx, o);
  drawBirds(ctx, o);
}

// ------------------------------------------------------------------ midt i bildet (bak figurene)

function drawSmoke(ctx, o) {
  const { T, t, sd } = o;
  const plumes = 1 + Math.floor(rnd(sd, 1000) * 2);
  const life = 6;
  const every = 0.35;
  for (let p = 0; p < plumes; p++) {
    const bx = T.x + T.w * (0.12 + 0.76 * rnd(sd, 1010 + p));
    const by = T.y + T.h * (0.5 + 0.12 * rnd(sd, 1020 + p));
    const wind = (rnd(sd, 1030) - 0.5) * 2;
    const n0 = Math.floor((t - life) / every);
    for (let n = n0; n <= Math.floor(t / every); n++) {
      const age = t - n * every;
      if (age < 0 || age > life) continue;
      const a = age / life;
      const r = T.h * (0.012 + a * 0.045);
      const x = bx + T.h * (wind * a * 0.12 + 0.012 * Math.sin(n * 2.1 + age));
      const y = by - T.h * a * 0.32;
      const alpha = (1 - a) * Math.min(1, age * 3) * 0.75;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#5d5866';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#7d7886';
      ctx.beginPath();
      ctx.arc(x - r * 0.2, y - r * 0.2, r * 0.7, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawFog(ctx, o) {
  const { T, t, sd } = o;
  ctx.fillStyle = '#e8edf5';
  for (let row = 0; row < 2; row++) {
    for (let i = 0; i < 6; i++) {
      const speed = (0.01 + 0.008 * row) * (row ? -1 : 1);
      let u = (rnd(sd, 1100 + row * 10 + i) * 1.6 + speed * t) % 1.6;
      if (u < 0) u += 1.6;
      u -= 0.3;
      ctx.globalAlpha = 0.13;
      ctx.beginPath();
      ctx.ellipse(T.x + u * T.w, T.y + T.h * (0.82 + 0.08 * row), T.h * 0.32, T.h * 0.07, 0, 0, TAU);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawWheel(ctx, x, y, r, ang, w) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  fillStroke(ctx, '#2d2b31');
  ctx.beginPath();
  ctx.arc(x, y, r * 0.45, 0, TAU);
  fillStroke(ctx, '#c6ccd4');
  ctx.beginPath();
  ctx.moveTo(x + Math.cos(ang) * r * 0.45, y + Math.sin(ang) * r * 0.45);
  ctx.lineTo(x - Math.cos(ang) * r * 0.45, y - Math.sin(ang) * r * 0.45);
  ctx.lineWidth = w;
  ctx.stroke();
}

function drawCar(ctx, x, y, L, dir, color, ang, lw) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * L, L);
  const w = lw / L;
  ctx.lineWidth = w;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  // Fartsstreker bak bilen
  ctx.globalAlpha = 0.5;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(-0.62 - i * 0.04, -0.3 + i * 0.09);
    ctx.lineTo(-0.85 - i * 0.08, -0.3 + i * 0.09);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Hytte
  ctx.beginPath();
  ctx.moveTo(-0.32, -0.27);
  ctx.lineTo(-0.2, -0.45);
  ctx.lineTo(0.16, -0.45);
  ctx.lineTo(0.32, -0.27);
  ctx.closePath();
  fillStroke(ctx, color);
  // Vinduer
  ctx.beginPath();
  ctx.moveTo(-0.25, -0.29);
  ctx.lineTo(-0.17, -0.41);
  ctx.lineTo(-0.03, -0.41);
  ctx.lineTo(-0.03, -0.29);
  ctx.closePath();
  fillStroke(ctx, '#bfe3f5');
  ctx.beginPath();
  ctx.moveTo(0.02, -0.29);
  ctx.lineTo(0.02, -0.41);
  ctx.lineTo(0.14, -0.41);
  ctx.lineTo(0.25, -0.29);
  ctx.closePath();
  fillStroke(ctx, '#bfe3f5');
  // Karosseri
  roundRect(ctx, -0.5, -0.29, 1, 0.19, 0.07);
  fillStroke(ctx, color);
  // Lykter
  ctx.beginPath();
  ctx.arc(0.46, -0.22, 0.035, 0, TAU);
  fillStroke(ctx, '#ffe27a');
  ctx.beginPath();
  ctx.arc(-0.47, -0.22, 0.03, 0, TAU);
  fillStroke(ctx, '#e04848');
  drawWheel(ctx, -0.29, -0.1, 0.1, ang, w);
  drawWheel(ctx, 0.29, -0.1, 0.1, ang, w);
  ctx.restore();
}

const CAR_COLORS = [CLOTH.red, CLOTH.blue, CLOTH.yellow, CLOTH.green, CLOTH.teal, CLOTH.orange, CLOTH.white, CLOTH.navy];
const COATS = [
  ['#8c5b37', '#3a2618'],
  ['#5a3a24', '#21150d'],
  ['#2d2a2c', '#111014'],
  ['#e9e2d6', '#9c9387'],
  ['#b07a45', '#5b3a1e'],
];

/** Hest sett fra siden, mot høyre. Origo: midt under hesten på bakken, 1 = høyden over manken. */
function drawHorse(ctx, x, y, size, dir, phase, gallop, coat, rider, lw) {
  const [body, mane] = coat;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * size, size);
  const w = lw / size;
  ctx.lineWidth = w;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  const amp = gallop ? 0.55 : 0.28;
  const bob = gallop ? -Math.abs(Math.sin(phase)) * 0.05 : -Math.abs(Math.sin(phase)) * 0.015;
  ctx.translate(0, bob);
  const legLen = 0.56;
  const off = gallop ? [0, 0.5, Math.PI, Math.PI + 0.5] : [0, Math.PI, Math.PI * 0.5, Math.PI * 1.5];
  const base = [
    [0.3, -0.56],
    [0.36, -0.56],
    [-0.34, -0.58],
    [-0.28, -0.58],
  ];
  const leg = (i, color) => {
    const a = amp * Math.sin(phase + off[i]);
    const lift = Math.max(0, Math.cos(phase + off[i])) * (gallop ? 0.14 : 0.07);
    const [bx, by] = base[i];
    const kx = bx + Math.sin(a) * legLen * 0.5;
    const ky = by + legLen * 0.5;
    const fx = bx + Math.sin(a) * legLen - lift * 0.4;
    const fy = by + legLen - lift - bob;
    inkLine(ctx, [bx, by, kx, ky, fx, Math.min(fy, -0.005)], 0.075, color, w);
  };
  // Bein på baksiden er litt mørkere
  leg(1, mane);
  leg(3, mane);
  // Hale
  const sway = Math.sin(phase * 0.5) * 0.06;
  inkLine(ctx, [-0.44, -0.72, -0.58, -0.6 + sway, -0.64, -0.38 + sway], 0.07, mane, w);
  // Kropp
  ctx.beginPath();
  ctx.ellipse(-0.02, -0.66, 0.47, 0.19, 0, 0, TAU);
  fillStroke(ctx, body);
  // Hals
  ctx.beginPath();
  ctx.moveTo(0.22, -0.78);
  ctx.lineTo(0.47, -1.1);
  ctx.lineTo(0.62, -1.02);
  ctx.lineTo(0.44, -0.58);
  ctx.closePath();
  fillStroke(ctx, body);
  // Hode
  ctx.beginPath();
  ctx.ellipse(0.66, -0.98, 0.18, 0.085, 0.55, 0, TAU);
  fillStroke(ctx, body);
  // Øre
  ctx.beginPath();
  ctx.moveTo(0.5, -1.09);
  ctx.lineTo(0.53, -1.2);
  ctx.lineTo(0.58, -1.08);
  ctx.closePath();
  fillStroke(ctx, body);
  // Manke
  inkLine(ctx, [0.24, -0.82, 0.36, -0.98, 0.49, -1.1], 0.06, mane, w);
  // Øye
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(0.62, -1.02, 0.018, 0, TAU);
  ctx.fill();
  leg(0, body);
  leg(2, body);
  if (rider) {
    const [cloth, skin] = rider;
    inkLine(ctx, [0.0, -0.84, 0.06, -0.6], 0.07, '#3b3440', w);
    inkLine(ctx, [-0.02, -0.82, 0.04, -1.18], 0.14, cloth, w);
    inkLine(ctx, [0.04, -1.08, 0.3, -0.92, 0.48, -0.96], 0.05, cloth, w);
    ctx.beginPath();
    ctx.arc(0.06, -1.3, 0.085, 0, TAU);
    fillStroke(ctx, skin);
    ctx.beginPath();
    ctx.arc(0.06, -1.32, 0.088, Math.PI, 0);
    ctx.closePath();
    fillStroke(ctx, '#8f969d');
  }
  ctx.restore();
}

function drawCart(ctx, x, y, size, dir, ang, lw) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir * size, size);
  const w = lw / size;
  ctx.lineWidth = w;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  // Sjakler mot hesten
  inkLine(ctx, [-0.62, -0.42, -0.2, -0.62], 0.035, '#7a5230', w);
  // Last (sekker)
  ctx.beginPath();
  ctx.ellipse(-1.25, -0.66, 0.16, 0.1, 0, 0, TAU);
  fillStroke(ctx, '#d9c08c');
  ctx.beginPath();
  ctx.ellipse(-0.95, -0.67, 0.18, 0.11, 0, 0, TAU);
  fillStroke(ctx, '#cbb07a');
  // Kasse
  roundRect(ctx, -1.5, -0.62, 0.9, 0.3, 0.03);
  fillStroke(ctx, '#9a6a3e');
  ctx.beginPath();
  ctx.moveTo(-1.5, -0.47);
  ctx.lineTo(-0.6, -0.47);
  ctx.stroke();
  // Hjul med eiker
  const r = 0.22;
  ctx.beginPath();
  ctx.arc(-1.05, -0.22, r, 0, TAU);
  fillStroke(ctx, '#6b4a2b');
  ctx.beginPath();
  ctx.arc(-1.05, -0.22, r * 0.72, 0, TAU);
  fillStroke(ctx, '#9a6a3e');
  for (let i = 0; i < 4; i++) {
    const a = ang + (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(-1.05 + Math.cos(a) * r * 0.72, -0.22 + Math.sin(a) * r * 0.72);
    ctx.lineTo(-1.05 - Math.cos(a) * r * 0.72, -0.22 - Math.sin(a) * r * 0.72);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTraffic(ctx, o) {
  const { T, t, sd, lw, life, sc } = o;
  // Ryttere og kjerrer litt lenger bak enn bilene; alle bak figurene.
  for (const c of crossings(life, sc, t, sd, 'cart')) {
    const u = c.dir > 0 ? lerp(-0.25, 1.25, c.p) : lerp(1.25, -0.25, c.p);
    const size = T.h * 0.075;
    const x = T.x + u * T.w;
    const y = T.y + T.h * (0.69 + 0.03 * c.r);
    const dist = (c.p * 1.5 * T.w) / size;
    const coat = COATS[Math.floor(c.r * COATS.length)];
    drawCart(ctx, x, y, size, c.dir, dist / 0.22, lw);
    drawHorse(ctx, x, y, size, c.dir, dist * 2.4, false, coat, null, lw);
  }
  for (const c of crossings(life, sc, t, sd, 'rider')) {
    const u = c.dir > 0 ? lerp(-0.15, 1.15, c.p) : lerp(1.15, -0.15, c.p);
    const size = T.h * 0.075;
    const coat = COATS[Math.floor(c.r * COATS.length)];
    const cloth = CAR_COLORS[Math.floor(rnd(sd, 1200 + c.k) * CAR_COLORS.length)];
    drawHorse(ctx, T.x + u * T.w, T.y + T.h * (0.71 + 0.03 * c.r), size, c.dir, t * 13 + c.k, true, coat, [cloth, '#dca274'], lw);
  }
  for (const c of crossings(life, sc, t, sd, 'car')) {
    const u = c.dir > 0 ? lerp(-0.15, 1.15, c.p) : lerp(1.15, -0.15, c.p);
    const L = T.h * 0.15;
    const x = T.x + u * T.w;
    const y = T.y + T.h * (0.74 + 0.03 * c.r) + Math.sin(t * 30 + c.k) * L * 0.006;
    const ang = (c.p * 1.3 * T.w) / (L * 0.1);
    drawCar(ctx, x, y, L, c.dir, CAR_COLORS[Math.floor(c.r * CAR_COLORS.length)], ang, lw);
  }
}

/** Eksplosjoner fra lydeffekter: lysglimt, ildkule, røyk og biter som flyr. */
function explosionsAt(life, t) {
  const out = [];
  for (const [i, e] of (life.events || []).entries()) if (e.type === 'explosion' && t >= e.at && t - e.at < 3) out.push({ age: t - e.at, i });
  return out;
}

/** Hvor i bildebredden (0–1) noe kan skje uten å havne bak en figur. */
function freeSpot(o, salt) {
  const cands = [0.5, 0.14, 0.86, 0.32, 0.68];
  const avoid = o.avoid || [];
  let best = cands[0];
  let bestD = -1;
  for (const [i, c] of cands.entries()) {
    const d = avoid.length ? Math.min(...avoid.map((a) => Math.abs(a - c))) : 1;
    const score = d + 0.02 * rnd(o.sd, salt + i);
    if (score > bestD) {
      bestD = score;
      best = c;
    }
  }
  return best;
}

function drawExplosion(ctx, o, ex) {
  const { T, sd, lw, W, H } = o;
  // Langt bak i landskapet, der ingen figur står foran.
  const x = freeSpot(o, 1300 + ex.i * 7) * W;
  const y = clamp(T.y + T.h * 0.6, H * 0.4, H * 0.72);
  const R = T.h * 0.11;
  const a = ex.age;
  // Røyk som stiger etterpå
  for (let j = 0; j < 6; j++) {
    const st = 0.2 + j * 0.12;
    if (a < st) continue;
    const q = (a - st) / 2.4;
    if (q > 1) continue;
    ctx.globalAlpha = (1 - q) * 0.8;
    ctx.fillStyle = j % 2 ? '#5d5866' : '#7d7886';
    ctx.beginPath();
    ctx.arc(x + (rnd(sd, 1310 + j) - 0.5) * R * 1.2, y - q * R * 2.2 - R * 0.3, R * (0.35 + q * 0.6), 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Ildkule (stjerneform) de første 0,6 sekundene
  if (a < 0.6) {
    const g = a < 0.2 ? a / 0.2 : 1 - (a - 0.2) / 0.4;
    const spikes = 12;
    ctx.lineWidth = lw * 1.4;
    ctx.strokeStyle = INK;
    for (const [col, k] of [
      ['#f15a24', 1],
      ['#ffb627', 0.72],
      ['#fff3b0', 0.4],
    ]) {
      ctx.beginPath();
      for (let s = 0; s < spikes * 2; s++) {
        const rr = R * k * g * (s % 2 ? 0.62 : 1) * (0.9 + 0.2 * rnd(sd, 1330 + s));
        const an = (s / (spikes * 2)) * TAU + a * 0.6;
        const px = x + Math.cos(an) * rr;
        const py = y + Math.sin(an) * rr * 0.85;
        if (s) ctx.lineTo(px, py);
        else ctx.moveTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.fill();
      if (k === 1) ctx.stroke();
    }
  }
  // Biter som flyr
  if (a < 1.2) {
    ctx.fillStyle = '#2d2b31';
    for (let j = 0; j < 7; j++) {
      const vx = (rnd(sd, 1350 + j) - 0.5) * 2.2;
      const vy = -1.2 - rnd(sd, 1360 + j) * 1.2;
      const px = x + vx * R * a * 1.6;
      const py = y + (vy * a + 2.2 * a * a) * R;
      const s = R * 0.07;
      ctx.fillRect(px - s / 2, py - s / 2, s, s);
    }
  }
}

function drawMid(ctx, o) {
  const ty = o.life.types;
  if (!o.life.indoor) {
    if (ty.includes('smoke')) drawSmoke(ctx, o);
    drawTraffic(ctx, o);
    for (const ex of explosionsAt(o.life, o.t)) drawExplosion(ctx, o, ex);
    if (ty.includes('fog')) drawFog(ctx, o);
  }
}

// ------------------------------------------------------------------ foran (vær og lys)

function drawRain(ctx, o, heavy) {
  const { W, H, t, sd, k } = o;
  const n = heavy ? 190 : 130;
  ctx.fillStyle = heavy ? 'rgba(30,38,60,0.16)' : 'rgba(30,38,60,0.1)';
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = 'rgba(205,220,240,0.6)';
  ctx.lineWidth = 1.6 * k;
  ctx.beginPath();
  const len = H * 0.045;
  for (let i = 0; i < n; i++) {
    const speed = 1.5 + 0.6 * rnd(sd, 1400 + i);
    const y = (((rnd(sd, 1600 + i) + t * speed) % 1) * 1.15 - 0.08) * H;
    const x = (rnd(sd, 1800 + i) * 1.2 - 0.1) * W + (y / H) * W * 0.06;
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.22, y - len);
  }
  ctx.stroke();
}

function drawSnow(ctx, o) {
  const { W, H, t, sd, k } = o;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 120; i++) {
    // Noen få store, nære fnugg faller fortere.
    const near = i < 14;
    const speed = (near ? 0.14 : 0.06) + 0.06 * rnd(sd, 2000 + i);
    const y = (((rnd(sd, 2100 + i) + t * speed) % 1) * 1.1 - 0.05) * H;
    const x = rnd(sd, 2200 + i) * W + Math.sin(t * (0.6 + rnd(sd, 2300 + i)) + i) * W * 0.015;
    const r = (near ? 7 + 5 * rnd(sd, 2400 + i) : 2.5 + 4 * rnd(sd, 2400 + i)) * k;
    ctx.globalAlpha = near ? 0.7 : 0.9;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawLeaves(ctx, o) {
  const { W, H, t, sd, k, lw } = o;
  const cols = ['#e0702c', '#c9422e', '#e8b33a', '#a8522a'];
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw * 0.8;
  for (let i = 0; i < 14; i++) {
    const speed = 0.08 + 0.05 * rnd(sd, 2500 + i);
    const q = (rnd(sd, 2600 + i) + t * speed) % 1;
    const y = (q * 1.15 - 0.08) * H;
    const x = ((rnd(sd, 2700 + i) + q * 0.35) % 1.1) * W - 0.05 * W + Math.sin(t * 1.3 + i) * W * 0.02;
    const s = (9 + 7 * rnd(sd, 2800 + i)) * k;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * (1 + rnd(sd, 2900 + i) * 2) + i);
    ctx.scale(1, 0.55 + 0.45 * Math.sin(t * 2.3 + i));
    ctx.beginPath();
    ctx.ellipse(0, 0, s, s * 0.5, 0, 0, TAU);
    ctx.fillStyle = cols[i % cols.length];
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
}

function drawEmbers(ctx, o) {
  const { W, H, t, sd, k } = o;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 38; i++) {
    const speed = 0.08 + 0.1 * rnd(sd, 3000 + i);
    const q = (rnd(sd, 3100 + i) + t * speed) % 1;
    const y = H * (1.05 - q * 0.9);
    const x = rnd(sd, 3200 + i) * W + Math.sin(t * (1 + rnd(sd, 3300 + i) * 2) + i) * W * 0.02;
    const r = (2 + 3 * rnd(sd, 3400 + i)) * k * (1 - q * 0.6);
    const a = Math.min(1, q * 6) * (1 - q) * (0.6 + 0.4 * Math.sin(t * 9 + i));
    ctx.globalAlpha = clamp(a, 0, 1);
    ctx.fillStyle = '#ff9a3c';
    ctx.beginPath();
    ctx.arc(x, y, r * 2, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe08a';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

function drawDust(ctx, o) {
  const { W, H, t, sd, k } = o;
  ctx.fillStyle = '#fff4d6';
  for (let i = 0; i < 28; i++) {
    const x = (rnd(sd, 3500 + i) + 0.01 * t * (rnd(sd, 3600 + i) - 0.5)) * W + Math.sin(t * 0.4 + i) * W * 0.01;
    const y = ((rnd(sd, 3700 + i) - 0.008 * t) % 1 + 1) % 1 * H;
    ctx.globalAlpha = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * (0.8 + rnd(sd, 3800 + i)) + i * 2));
    ctx.beginPath();
    ctx.arc(x, y, (2 + 2.5 * rnd(sd, 3900 + i)) * k, 0, TAU);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawFirelight(ctx, o) {
  const { W, H, t, sd } = o;
  // Flakkende varmt lys: flere sinuser i ulikt tempo gir urolig flamme-rytme.
  const f = 0.5 + 0.25 * Math.sin(t * 7.3 + 1) + 0.15 * Math.sin(t * 13.1 + 2 * rnd(sd, 4000)) + 0.1 * Math.sin(t * 23.7);
  const g = ctx.createRadialGradient(W * (0.3 + 0.4 * rnd(sd, 4001)), H * 1.05, 0, W * 0.5, H, Math.max(W, H) * 0.9);
  g.addColorStop(0, `rgba(255,150,60,${(0.1 + 0.08 * f).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'source-over';
}

function drawNear(ctx, o) {
  const ty = o.life.types;
  if (ty.includes('firelight')) drawFirelight(ctx, o);
  if (ty.includes('dust')) drawDust(ctx, o);
  if (ty.includes('embers')) drawEmbers(ctx, o);
  if (!o.life.indoor) {
    if (ty.includes('leaves')) drawLeaves(ctx, o);
    if (ty.includes('snow')) drawSnow(ctx, o);
    if (ty.includes('rain')) drawRain(ctx, o, ty.includes('storm'));
  }
  // Lysglimt fra lyn og eksplosjoner (også innendørs – lyset kommer gjennom vinduene).
  let flash = 0;
  for (const h of lightningAt(o.life, o.sc, o.t, o.sd)) flash = Math.max(flash, h.age < 0.07 ? 0.3 : h.age < 0.13 ? 0.06 : h.age < 0.2 ? 0.24 : 0.24 * (1 - (h.age - 0.2) / 0.3));
  if (flash > 0.01) {
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = `rgba(150,165,210,${clamp(flash, 0, 1).toFixed(3)})`;
    ctx.fillRect(0, 0, o.W, o.H);
    ctx.globalCompositeOperation = 'source-over';
  }
  for (const ex of explosionsAt(o.life, o.t)) {
    if (ex.age < 0.3) {
      ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(255,170,90,${(0.35 * (1 - ex.age / 0.3)).toFixed(3)})`;
      ctx.fillRect(0, 0, o.W, o.H);
      ctx.globalCompositeOperation = 'source-over';
    }
  }
}

// ------------------------------------------------------------------ offentlig

/**
 * Tegner ett lag av livet i scenen.
 * @param {CanvasRenderingContext2D} ctx
 * @param {'sky'|'mid'|'near'} layer  sky/mid tegnes over bakgrunnen og bak figurene, near foran alt
 * @param {object} o
 * @param {{types:string[], events?:{type:string, at:number}[], indoor?:boolean}} o.life
 * @param {object} o.sc  scenen i tidslinjen (id, start, end)
 * @param {number} o.t
 * @param {{x:number,y:number,w:number,h:number}} o.T  hvor bakgrunnsbildet er tegnet på skjermen
 * @param {number} o.W
 * @param {number} o.H
 * @param {number[]} [o.avoid]  hvor figurene står (andel av bildebredden) – eksplosjoner havner ved siden av
 */
export function drawLife(ctx, layer, o) {
  if (!o.life || (!o.life.types?.length && !o.life.events?.length)) return;
  const k = Math.min(o.W, o.H) / 1080;
  const lw = clamp(o.T.h * 0.0026, 1.4 * k, 4.5 * k);
  const q = { ...o, k, lw, sd: seedOf(o.sc) };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  if (layer === 'sky') drawSky(ctx, q);
  else if (layer === 'mid') drawMid(ctx, q);
  else drawNear(ctx, q);
  ctx.restore();
}

/** Kamerarist ved eksplosjoner (i piksler). */
export function lifeShake(life, t, H) {
  if (!life?.events?.length) return null;
  let a = 0;
  for (const ex of explosionsAt(life, t)) if (ex.age < 0.6) a = Math.max(a, 1 - ex.age / 0.6);
  if (a <= 0) return null;
  const m = H * 0.009 * a * a;
  return { x: Math.sin(t * 71) * m, y: Math.cos(t * 53) * m };
}
