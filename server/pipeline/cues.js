// Musikkregien: leser historien og bestemmer hva slags musikk hver del trenger.
// Virker for alle videoer og stiler: scenens humør og handling når de finnes, ellers ordene i teksten.
// Resultatet er en liste av «cues» ({ type, t0, t1, level }) og «hits» (slag som skal treffe en hendelse nøyaktig).

/** Typene musikk. [norsk navn, beskrivelse til manus-AI-en] */
export const CUES = {
  calm: ['Rolig fortelling', 'quiet storytelling, facts, set-up'],
  mystery: ['Mystisk', 'an open question, a secret, a legend, something unknown'],
  wonder: ['Storslått undring', 'vast, beautiful or awe-inspiring'],
  playful: ['Lett og morsom', 'a joke, something odd or charming'],
  tension: ['Spenning som bygger seg opp', 'danger is coming, waiting, conflict, a threat'],
  standoff: ['Stille før stormen', 'the last silent seconds before something happens'],
  action: ['Kamp og fart', 'fight, chase, battle, disaster as it happens'],
  heroic: ['Heltemodig', 'courage, skill, a hero or a great power is presented'],
  triumph: ['Seier', 'victory, success, a happy ending'],
  aftermath: ['Etterpå', 'the silence right after something terrible'],
  sad: ['Trist', 'loss, death, regret, loneliness'],
  tender: ['Varm og nær', 'love, hope, friendship, a gentle ending'],
  dark: ['Mørk og uhyggelig', 'horror, betrayal, something evil'],
  none: ['Ingen musikk', 'complete silence for effect'],
};
export const CUE_LIST = Object.entries(CUES).map(([id, [label]]) => ({ id, label }));

const MOOD = {
  neutral: { calm: 0.2 }, happy: { playful: 0.5, triumph: 0.45, tender: 0.3 }, excited: { heroic: 0.7, triumph: 0.35 }, sad: { sad: 1.1 }, angry: { tension: 1 }, scared: { dark: 0.8, tension: 0.6 },
  surprised: { mystery: 0.6, tension: 0.2 }, thinking: { mystery: 0.65 }, smug: { playful: 0.45, tension: 0.25 }, determined: { tension: 0.3, heroic: 0.22, calm: 0.15 },
};
const ACTION = { fight: { action: 2 }, cheer: { triumph: 0.8 }, dance: { playful: 0.8 }, cower: { dark: 0.6 }, rage: { tension: 0.8 }, run: { action: 0.5, tension: 0.4 }, fall: { tension: 0.5 }, facepalm: { playful: 0.4 }, fly: { wonder: 0.7 } };
// Ord i teksten. Stammer: «kill» tar også kills, killed, killing.
const WORDS = {
  sad: 'died dead death dying grief mourn tears cried wept lost loss alone lonely funeral grave goodbye regret tragic tragedy suffer victim orphan never-returned buried sorrow last-man extinct abandoned mourning heartbroken',
  dark: 'darker evil horror ghost haunted curse demon monster blood murder poison betray plague corpse nightmare scream creepy hiding torture killed cruel shadow scream nobody-has-lived every-night body hiding',
  tension: 'waiting danger threat warning fear enemy duel trap storm late angry deadly weapon risk poised tension suddenly before-it countdown escape cornered trembling nobody-spoke closer pressure surrounded trapped stops wobble grows-every unstable broke surround betrayed',
  action: 'battle war attack charge explode explosion crash fight fought-back chase raid siege strike collapsed erupted burst swarm invasion clash raged storms flood floods earthquake fire flames ran-at escaped',
  mystery: 'mystery secret unknown nobody-knows no-one-knows legend strange vanished disappeared why question riddle hidden ancient clue unexplained missing perhaps rumor myth curious what-if',
  wonder: 'universe stars galaxy vast beautiful magnificent miracle enormous giant breathtaking infinite ocean heaven gigantic majestic wonder incredible light-years spectacular',
  heroic: 'hero brave courage famous master champion warrior legendary king conquered greatest strongest undefeated never-lost powerful unstoppable victory-march army skill',
  triumph: 'won victory saved succeeded triumph celebrated free freedom survived finally-won celebrate peace-at-last dream-came-true',
  playful: 'funny joke silly laundry weird ridiculous oops banana pizza cat dog chicken hilarious awkward clumsy snack nap poop toilet cheese',
  tender: 'love friend friendship family mother child hope home together kind gentle heart hug promise forgive warm remember',
};
const RE = Object.fromEntries(Object.entries(WORDS).map(([k, v]) => [k, v.split(' ').map((w) => new RegExp(`\\b${w.replace(/-/g, '[ -]')}${w.includes('-') ? '' : '(s|es|ed|d|ing|ly)?'}\\b`, 'gi'))]));
const CATEGORY = { horror: { dark: 0.28 }, mysteries: { mystery: 0.35 }, space: { wonder: 0.35 }, motivation: { heroic: 0.35 }, facts: { playful: 0.2 }, 'what-if': { mystery: 0.2, playful: 0.1 }, nature: { wonder: 0.2, calm: 0.15 }, mythology: { heroic: 0.2 }, future: { wonder: 0.2 } };
const BOOM = new Set(['explode', 'fire', 'stop', 'split', 'fallover', 'launch', 'sweep', 'lunge', 'lift', 'pull']);

const add = (s, o, k = 1) => { for (const [n, v] of Object.entries(o || {})) s[n] = (s[n] || 0) + v * k; };

function feel(sc, plan, i, n, categoryId) {
  const s = { calm: 0.32 };
  const stage = plan?.stage || sc.stage3d || sc.toon || sc.stage || {};
  add(s, MOOD[stage.mood]);
  add(s, ACTION[stage.action]);
  const moods = (sc.words || []).map((w) => w.mood).filter(Boolean);
  for (const m of new Set(moods)) if (m !== stage.mood) add(s, MOOD[m], 0.7 * (moods.filter((x) => x === m).length / moods.length));
  const text = ` ${sc.narration || (sc.words || []).map((w) => w.text).join(' ')} `;
  const len = Math.max(8, text.split(/\s+/).length);
  for (const [k, list] of Object.entries(RE)) {
    let c = 0;
    for (const r of list) c += (text.match(r) || []).length;
    if (c) add(s, { [k]: Math.min(1.1, (c * 0.55) * Math.min(1.25, 16 / len + 0.4)) });
  }
  add(s, CATEGORY[categoryId]);
  if (plan?.hits?.some((h) => BOOM.has(h.fx) && h.amp > 0.8)) add(s, { action: 0.7, tension: 0.3 });
  if (stage.time === 'storm') add(s, { tension: 0.3, dark: 0.1 });
  if (stage.time === 'night') add(s, { mystery: 0.15, dark: 0.1 });
  if (i === 0) add(s, { mystery: 0.55, wonder: 0.3, heroic: -0.3, playful: -0.2 });
  if (i === n - 1) add(s, { tender: 0.3, sad: s.sad ? 0.15 : 0, action: -0.5 });
  return s;
}

const TYPES = ['calm', 'mystery', 'wonder', 'playful', 'tension', 'action', 'heroic', 'triumph', 'sad', 'tender', 'dark'];
const SWITCH = 1.5; // hvor mye en ny stemning må «lønne seg» (poeng × sekunder), så musikken ikke skifter i utide
// Overganger som er naturlige i en fortelling, er billigere.
const EASY = new Set(['tension>action', 'mystery>tension', 'calm>tension', 'action>sad', 'action>triumph', 'sad>tender', 'dark>tension', 'tension>dark', 'sad>triumph', 'mystery>dark']);

/**
 * Velger stemningen for alle scenene samtidig: den rekken som passer best til historien som helhet.
 * Da vinner et tydelig vendepunkt over naboene, mens et enkelt tilfeldig ord ikke gjør det.
 */
function bestPath(rows) {
  let best = TYPES.map((t) => ({ v: 0, path: [], t }));
  rows.forEach((r, i) => {
    best = TYPES.map((t) => {
      let top = null;
      for (const p of best) {
        const cost = !i || p.t === t ? 0 : EASY.has(`${p.t}>${t}`) ? SWITCH * 0.7 : SWITCH;
        // En stemning som har vart lenge, blir gradvis mindre verdt.
        let run = 0;
        for (let k = p.path.length - 1; k >= 0 && p.path[k] === t; k--) run += rows[k].sec;
        const tired = p.t === t ? Math.min(0.35, Math.max(0, run - 22) * 0.015) : 0;
        const v = p.v - cost + ((r.only ? (r.only === t ? 9 : 0) : r.s[t] || 0) - tired) * Math.min(9, r.sec);
        if (!top || v > top.v) top = { v, path: [...p.path, t], t };
      }
      return top;
    });
  });
  return best.sort((a, b) => b.v - a.v)[0].path;
}

/**
 * @param {object} o { timeline, plans: regien per scene (fra 3D-stilen) eller null, categoryId, fixed: én stemning for hele videoen }
 * Returnerer { cues: [{ type, t0, t1, from, to }], hits: [{ t, k }] }
 */
export function planCues({ timeline, plans = null, categoryId = '', fixed = null }) {
  const scenes = timeline.scenes;
  const end = timeline.duration;
  let list = [];
  const hits = [];
  const path = fixed ? scenes.map(() => fixed) : bestPath(scenes.map((sc, i) => ({ s: feel(sc, plans?.[i] || null, i, scenes.length, categoryId), sec: (i === scenes.length - 1 ? end : scenes[i + 1].start) - (i ? sc.start : 0), only: TYPES.includes(sc.music) ? sc.music : null })));
  scenes.forEach((sc, i) => {
    const plan = plans?.[i] || null;
    const t0 = i ? sc.start : 0;
    const t1 = i === scenes.length - 1 ? end : scenes[i + 1].start;
    const own = CUES[sc.music] ? sc.music : null;
    const c = { type: own || path[i], t0, t1, strong: Boolean(own) };
    const F = plan?.fight;
    if (F && !own) {
      // Kamper: stillheten før, selve slagene, og øyeblikket etter det avgjørende treffet får hver sin musikk.
      const moves = plan.stage?.moves || [];
      const last = [...F.ev].reverse().find((e) => ['finish', 'hit'].includes(e.type) && e.amp > 1.2);
      for (const e of F.ev) if (['clash', 'hit', 'finish', 'slam'].includes(e.type)) hits.push({ t: e.t, k: e.type === 'finish' || e === last ? 1 : 0.55 });
      else if (e.type === 'swing') hits.push({ t: e.t, k: 0.2 });
      if (plan.solo) { c.type = 'heroic'; c.strong = true; } else if (moves.length === 1 && moves[0] === 'stare') { c.type = 'standoff'; c.strong = true; } else {
        c.type = 'action'; c.strong = true;
        if (last && t1 - last.t > 1.2) { c.t1 = last.t; list.push(c); list.push({ type: 'aftermath', t0: last.t, t1, strong: true }); return; }
      }
    } else for (const h of plan?.hits || []) if (BOOM.has(h.fx) && h.amp >= 0.9) hits.push({ t: h.t, k: Math.min(1, h.amp / 2) });
    list.push(c);
  });
  // Et gulp av stillhet rett før kampen også når manuset ikke ber om det: spenningen får bygge seg opp.
  list.forEach((c, i) => { if (list[i + 1]?.type === 'action' && ['calm', 'mystery', 'heroic'].includes(c.type) && !c.strong) c.type = 'tension'; });
  // Slå sammen like naboer. Bare helt korte glimt følger naboen, så musikken rekker å si noe.
  const merge = () => { const o = []; for (const c of list) { const p = o[o.length - 1]; if (p && p.type === c.type) { p.t1 = c.t1; p.strong = p.strong || c.strong; } else if (c.t1 - c.t0 > 0.05) o.push({ ...c }); } list = o; };
  merge();
  for (let pass = 0; pass < 40; pass++) {
    const i = list.findIndex((c) => !c.strong && c.t1 - c.t0 < 3.4);
    if (i < 0 || list.length < 2) break;
    const to = [list[i - 1], list[i + 1]].filter((x) => x && !['action', 'standoff', 'aftermath', 'none'].includes(x.type)).sort((p, q) => q.t1 - q.t0 - (p.t1 - p.t0))[0];
    if (to) list[i].type = to.type; else list[i].strong = true;
    merge();
  }
  // Lange strekk med samme stemning deles, så musikken fornyer seg (nytt instrument, ny form) i stedet for å gå i ring.
  const out = [];
  for (const c of list) {
    const parts = Math.max(1, Math.round((c.t1 - c.t0) / 34));
    const cuts = [c.t0];
    for (let k = 1; k < parts; k++) {
      const want = c.t0 + ((c.t1 - c.t0) * k) / parts;
      const near = scenes.map((s) => s.start).filter((t) => t > cuts[cuts.length - 1] + 10 && t < c.t1 - 10).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0];
      if (near) cuts.push(near);
    }
    cuts.push(c.t1);
    for (let k = 0; k < cuts.length - 1; k++) out.push({ type: c.type, t0: cuts[k], t1: cuts[k + 1], part: k });
  }
  return { cues: out, hits: hits.sort((a, b) => a.t - b.t) };
}

// ------------------------------------------------------------------ klangen: hvilke instrumenter og skalaer

const SETS = {
  japan: 'japan japanese samurai ronin ninja shogun edo kyoto tokyo katana geisha musashi kojiro china chinese korea korean mongol dynasty emperor-of-china shaolin',
  desert: 'egypt egyptian pharaoh desert sahara arab arabia persia persian babylon mesopotamia cleopatra pyramid sultan ottoman baghdad petra',
  north: 'viking norse norway medieval knight castle king queen scotland celtic ireland irish fairy dragon saga crusade england pirate ship sea-captain lighthouse sailor',
  space: 'space planet planets galaxy star stars universe moon mars astronaut robot robots future ai alien aliens quantum black-hole nasa',
  antique: 'rome roman caesar gladiator greek greece sparta athens zeus gods olympus troy hercules alexander',
};
const SETS_RE = Object.entries(SETS).map(([k, v]) => [k, v.split(' ').map((w) => new RegExp(`\\b${w.replace(/-/g, '[ -]')}(n|ns|s)?\\b`, 'gi'))]);
const PLACE_SET = { island: 'japan', rowboat: 'japan', fishing: 'japan', castle: 'north', lighthouse: 'north', harbor: 'north', rome: 'antique', desert: 'desert', space: 'space', moon: 'space', mars: 'space', future: 'space' };

/** Velger klangverden for videoen ut fra sted, tittel og tekst. */
export function paletteFor({ timeline, plans = null, title = '' }) {
  const score = {};
  for (const p of plans || []) if (PLACE_SET[p?.place]) score[PLACE_SET[p.place]] = (score[PLACE_SET[p.place]] || 0) + 1.5;
  const text = `${title} ${title} ${title} ${timeline.scenes.map((s) => s.narration || (s.words || []).map((w) => w.text).join(' ')).join(' ')}`;
  for (const [k, list] of SETS_RE) for (const r of list) score[k] = (score[k] || 0) + (text.match(r) || []).length;
  const top = Object.entries(score).sort((a, b) => b[1] - a[1])[0];
  return top && top[1] >= Math.max(2.5, timeline.scenes.length * 0.12) ? top[0] : 'modern';
}
