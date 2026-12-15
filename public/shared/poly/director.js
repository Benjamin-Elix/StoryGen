// Regissøren i 3D-stilen: lager en plan for hver scene ut fra regien (data.js) og når ordene sies.
// Fortellingen deles i korte biter. For hver bit får figuren en ny positur og kameraet et nytt utsnitt,
// og tingene dukker opp – og eksploderer, deles, snurrer … – på ordet de hører til.
import { POSES } from './actor.js';
import { getThing } from './things.js';
import { bodyOf, SHOTS3D, COSTUMES, ENTER_FX, EVENT_FX, THING_ACT, GROUNDED_THINGS as GROUNDED, fxOfWord } from './data.js';
import { ACTS, hitDelay } from './ride.js';
import { planFight } from './fight.js';
import { normWord } from '../sound.js';
import { hashString, mulberry32, clamp } from '../rng.js';

const DRIVERS = new Set(['car', 'train', 'tank', 'ship', 'liner', 'horse', 'cow', 'elephant', 'dinosaur', 'cannon', 'spider', 'shark', 'whale', 'submarine', 'plane', 'bird', 'ufo', 'fish', 'wave', 'tornado']);

// Utsikter per sted: [kamera fra, kamera til, ser mot (fra), ser mot (til), synsfelt].
const VIEWS = {
  rowboat: [
    [[-6.5, 2.1, 7.4], [-2.6, 1.15, 5.6], [1.2, 0.4, -3], [0.3, 0.5, -0.6], 0.8],
    [[-4.6, 1.5, 3.4], [-5.2, 1.7, 4.2], [4, 0.6, -6], [5, 0.7, -8], 0.82],
    [[2.6, 0.75, 4.2], [1.5, 0.9, 3.9], [-0.1, 0.5, 0], [0.1, 0.5, 0], 0.72],
  ],
  fishing: [
    [[-8, 4, 10.5], [-3.5, 2.5, 8.5], [1, 1.2, -3], [0.6, 1.3, -2], 0.84],
    [[2.1, 1.35, 2.2], [3.3, 1.45, 1.7], [2.95, 1.25, -2.2], [3.0, 1.25, -2.2], 0.76],
  ],
  island: [
    [[-9, 5.2, 11], [-2.5, 2.4, 8], [2, 1.2, -6], [0.5, 1.4, -3], 0.82],
    [[-5.2, 1.5, -5.2], [-4.2, 1.35, -6.6], [-7.6, 0.6, -12], [-7.2, 0.6, -12], 0.62],
    [[1.2, 1.3, -3.4], [2.0, 1.0, -3.9], [2.5, 0, -6], [2.5, 0.05, -6.2], 0.7],
    [[6.5, 2.4, 5.5], [3.2, 1.8, 6.4], [-3, 2.2, -8], [-2, 2.4, -10], 0.8],
    [[2.6, 1.5, 1.6], [3.6, 1.35, 0.9], [6, 0.9, -2], [6.6, 0.9, -1.6], 0.7],
    [[-3.6, 1.0, 1.2], [-3.2, 2.6, 0.4], [-9, 2.4, -6], [-9, 2.8, -12], 0.86],
    [[0, 9, 14], [0, 13, 17], [0, 0, -4], [0, 0, -6], 0.86],
    [[-4.2, 0.12, -10.5], [-2.4, 0.3, -9], [0.4, 1.3, 0], [0.2, 1.2, 0], 0.6],
    [[1.9, 1.75, 4.9], [1.3, 1.7, 4.1], [-0.2, 1.05, -6], [-0.4, 1.0, -6], 0.74],
    [[-1.4, 1.5, 2.4], [-2, 1.25, 1.5], [-4.8, 0.3, -3.8], [-4.8, 0.35, -3.6], 0.74],
  ],
  lighthouse: [
    [[13.5, 7.2, 13], [5.6, 2.9, 7.6], [0, 3.2, -4], [0, 1.9, -1], 0.86],
    [[2.4, 0.9, -0.6], [3.4, 4.3, 0.9], [0, 2.6, -5.4], [0, 3.5, -5.4], 0.9],
    [[-2.6, 1.6, 4.6], [1.6, 2.1, 5.2], [-5.5, 1.8, -6], [0, 1.4, -0.5], 0.84],
    [[6.2, 2.6, -1.5], [8.7, 3.0, -4.4], [15, -3.5, -15], [16.5, -6.2, -17], 0.82],
  ],
};

// Hvor lenge hendelsene varer (sekunder).
export const FX_DUR = { explode: 1.9, split: 99, spin: 2.6, stop: 2.4, shake: 1.6, grow: 99, shrink: 99, burn: 99, freeze: 99, launch: 2.4, fallover: 99, multiply: 99 };
// Hendelser der tingen er borte etterpå.
export const GONE = { explode: 1.5, launch: 2.2 };

const MOOD_POSES = {
  neutral: ['open', 'one', 'present', 'hips', 'leanin'], happy: ['wide', 'open', 'up', 'hips'], excited: ['up', 'hero', 'wide', 'fists'], sad: ['slump', 'shrug', 'facepalm', 'open'],
  angry: ['fists', 'point', 'hips', 'kick'], scared: ['cower', 'shock', 'leanin', 'fists'], surprised: ['shock', 'wide', 'lookup', 'open'], thinking: ['think', 'shrug', 'one', 'open'],
  smug: ['hips', 'one', 'leanin', 'present'], determined: ['hero', 'fists', 'point', 'hips'],
};
const ACTION_POSE = {
  explain: 'open', point: 'point', cheer: 'up', shrug: 'shrug', think: 'think', cower: 'cower', wave: 'pointup', facepalm: 'facepalm', dance: 'wide', rage: 'fists', fight: 'fists', lookup: 'lookup', fly: 'wide', jump: 'up', walk: 'open', run: 'open', fall: 'shock',
};
const MOOD_EYES = { neutral: 'open', happy: 'happy', excited: 'awe', sad: 'sad', angry: 'angry', scared: 'scared', surprised: 'wide', thinking: 'think', smug: 'half', determined: 'determined' };

/** Deler scenen i biter på ca. 1,3–3 sekunder, helst ved komma og punktum. */
function beats(sc) {
  const ws = sc.words || [];
  const out = [];
  let a = sc.start;
  let from = 0; // første ord i biten: den som sier det, eier biten
  const add = (t1) => out.push({ t0: a, t1, who: ws[from]?.who || null, mood: ws[from]?.mood || null });
  ws.forEach((w, i) => {
    const next = ws[i + 1];
    const len = w.end - a;
    const stop = /[.!?…]["'”’)]*$/.test(w.text);
    const comma = /[,;:–—]$/.test(w.text);
    const turn = next && (next.who || null) !== (w.who || null);
    if (next && (turn || ((stop && len > 0.9) || (comma && len > 1.3) || len > 2.8) && sc.end - next.start > 1)) {
      add(next.start - 0.06);
      a = next.start - 0.06;
      from = i + 1;
    }
  });
  add(sc.end);
  return out;
}

/** Når sies ordet? (bøyde former går også) */
function timeOf(sc, word, after = -1) {
  if (!word) return null;
  for (const exact of [true, false]) for (const w of sc.words || []) {
    const t = normWord(w.text);
    if (w.start <= after) continue;
    if (exact ? t === word : word.length >= 4 && t.length >= 4 && (t.startsWith(word.slice(0, -1)) || word.startsWith(t))) return w.start;
  }
  return null;
}

/**
 * @param {object} o  { scene (fra tidslinjen), stage (ferdig regi), prev (regien før), portrait, seed, outro, cast }
 */
export function planScene3d({ scene: sc, stage: st, prev, next, portrait, seed, outro, index = 0, cast = [] }) {
  const rnd = mulberry32(hashString(`${seed}:${sc.id}:${index}`));
  const pick = (a) => a[Math.floor(rnd() * a.length)];
  const bs = beats(sc);
  const words = sc.words || [];
  const t0 = sc.start;
  const end = sc.end;
  const speakEnd = words.length ? words[words.length - 1].end : end;
  // Fortelling: ordene er merket med hvem som sier dem. «narrator» er stemmen utenfor bildet.
  const dialog = words.some((w) => w.who);

  // ---- ting: når de kommer, hvordan, og hva som skjer med dem
  const things = [];
  const list = (st.show || []).slice(0, 3);
  list.forEach((s, i) => {
    const T = getThing(s.thing, s.custom);
    // En kanon som «eksploderer» eller «tar fyr», skal skyte – ikke gå i lufta.
    const eff = s.thing === 'cannon' && ['explode', 'burn', 'launch', 'shake'].includes(s.effect) ? 'fire' : s.effect || null;
    let at = timeOf(sc, s.word);
    let enter = ENTER_FX.includes(eff) ? eff : null;
    // «Vokser» eller «snurrer» på en bølge eller tornado er bare opptakten: den tar figuren uansett.
    const act = eff === null || enter || ['grow', 'shake', 'spin', 'stop', 'multiply'].includes(eff) ? THING_ACT[s.thing] : null;
    let event = !act && EVENT_FX.includes(eff) ? { type: eff, t: at ?? t0 + 1.4 } : null;
    if (event) {
      // Hendelsen skjer på ordet – tingen må være på plass litt før.
      // Kommer ordet helt på slutten, skjer det litt før, så vi rekker å se det.
      event.t = Math.max(Math.min(event.t, end - 1), t0 + 1.15);
      at = Math.max(t0 + 0.15, Math.min(event.t - 1.1, i === 0 ? t0 + 0.2 : event.t - 1.1));
    } else {
      at = at ?? t0 + 0.35 + i * 1.6;
      // Bølger, tornadoer, haier … gjør alltid noe med figuren når det er tid til det.
      if (act) {
        at = Math.min(at, Math.max(t0 + 0.2, end - 3));
        if (end - at > 2.6) event = { type: act, t: at + 1.05 };
      }
      // Finn noe i teksten som kan skje med tingen etterpå («… and then it exploded»).
      if (eff === null && !event) for (const w of words) {
        const f = fxOfWord(normWord(w.text));
        if (f && w.start > at + 0.9 && w.start < speakEnd + 0.1) {
          event = { type: s.thing === 'cannon' ? 'fire' : f, t: w.start };
          break;
        }
      }
    }
    if (!enter) enter = GROUNDED.has(s.thing) ? pick(['rise', 'rise', 'drop']) : DRIVERS.has(s.thing) ? 'fly' : pick(['pop', 'drop', 'build', 'pop']);
    // Var tingen der i forrige scene (samme sted), står den der fra start.
    const keep = i === 0 && prev && prev.place === st.place && (prev.show || []).length === 1 && prev.show[0].thing === s.thing && !prev.show[0].effect && !s.custom;
    if (keep) { at = t0 - 5; enter = 'pop'; }
    at = Math.max(keep ? -10 : t0 + 0.08, at - 0.12);
    // Bare én ting om gangen tar tak i figuren.
    if (event && ACTS.has(event.type) && things.some((x) => x.event && ACTS.has(x.event.type))) event = null;
    things.push({ T, id: s.thing, label: s.label || '', at, enter, event, out: Infinity, key: i, seed: hashString(`${sc.id}:${i}`) % 997 });
  });
  things.sort((a, b) => a.at - b.at);

  // ---- plassering
  const n = things.length;
  const ids = (st.cast || []).slice(0, 3);
  const two = ids.length > 1;
  let home = [0, 0];
  if (portrait) {
    home = n ? [-0.72, 0.5] : [0, 0];
    things.forEach((o, i) => {
      const k = Math.min(1, 2.5 / o.T.w, 2.9 / (o.T.h + o.T.y));
      // To eller flere som snakker: de står foran, og tingen ruver bak dem.
      Object.assign(o, two ? { x: 0, z: -2.5, k: Math.min(1.35, 3.6 / o.T.w, 3.9 / (o.T.h + o.T.y)) } : { x: 0.72, z: -1.25, k });
      // Bølgen kommer alltid inn fra siden, så den tar alle med seg samme vei.
      if (two && o.event?.type === 'sweep') Object.assign(o, { x: 2.6, z: -0.5, k: 0.62 });
      // Stående bilde: én ting om gangen.
      if (things[i + 1]) o.out = Math.max(o.at + 0.9, things[i + 1].at - 0.05);
    });
  } else {
    home = n === 1 ? [-1.35, 0.3] : [0, 0.55];
    const W = two ? 0.65 : 0;
    const slots = n === 1 ? [[1.5 + W * 0.5, -0.3]] : [[2.35 + W, -0.5], [-2.45 - W, -0.5], [2.35 + W, -0.5]];
    things.forEach((o, i) => {
      const k = Math.min(1.1, 2.9 / o.T.w, 3 / (o.T.h + o.T.y));
      Object.assign(o, { x: slots[i][0], z: slots[i][1], k });
      if (i === 2) things[0].out = Math.max(things[0].at + 0.9, o.at - 0.1);
    });
  }
  for (const o of things) if (o.event?.type === 'fire') { o.x *= 1.35; o.z -= 0.2; }
  for (const o of things) if (o.event) {
    // En ting som er borte (eksplodert, skutt opp) tegnes ikke mer.
    if (GONE[o.event.type]) o.out = Math.min(o.out, o.event.t + GONE[o.event.type] + 0.4);
    if (o.event.t > o.out - 0.3 && !GONE[o.event.type]) o.event = null;
  }

  // ---- hvor figurene står
  const spots = st.place === 'rowboat' ? [[0.95, 0], [-1.75, 0], [-0.4, 0]]
    : !two ? [home]
    : portrait ? [[-0.64, 0.6], [0.64, 0.6], [0, -0.45]]
    : n === 1 ? [[-0.95, 0.35], [-2.65, 0.3], [-1.8, -0.75]]
    : [[-0.95, 0.5], [0.95, 0.5], [0, -0.6]];

  // ---- det verden gjør med figurene
  const acts = [];
  for (const o of things) if (o.event && ACTS.has(o.event.type)) {
    const a = { type: o.event.type, t: o.event.t, x: o.x, z: o.z, cx: spots[0][0], cz: spots[0][1], d: clamp(end - o.event.t - 1.4, 1.5, 4) };
    acts.push(a);
    if (a.type === 'sweep') o.out = Math.min(o.out, a.t + 2.1);
    if (a.type === 'abduct') o.out = Math.min(o.out, a.t + a.d + 1.6);
    if (a.type === 'lift') o.out = Math.min(o.out, a.t + a.d + 1.8);
    o.act = a;
  }

  // ---- hendelser (risting, lys, lyd)
  const hits = []; // { t, amp, type }
  for (const o of things) {
    const at = o.at;
    if (at > t0) {
      if (o.enter === 'drop') hits.push({ t: at + 0.34, amp: 1, type: 'thud' });
      else if (o.enter === 'rise') hits.push({ t: at, amp: 0.45, dur: 0.6, type: 'rumble' });
      else hits.push({ t: at, amp: 0, type: o.enter === 'fly' ? 'whoosh' : o.enter === 'build' ? 'build' : 'pop' });
    }
    if (o.event) {
      const type = o.event.type;
      const amp = { fire: 1.1, explode: 2.2, stop: 1.6, shake: 0.9, split: 0.7, launch: 1, fallover: 0.9, grow: 0.5, sweep: 1.3, lift: 0.7, abduct: 0.15, pull: 0.45, lunge: 0.8 }[type] || 0;
      const snd = { fire: 'boom', explode: 'boom', stop: 'thud', shake: 'rumble', split: 'crack', launch: 'launch', fallover: 'thud', grow: 'rise', shrink: 'fall', burn: 'fire', freeze: 'freeze', multiply: 'build', spin: 'whoosh', sweep: 'splash', lift: 'wind', abduct: 'beam', pull: 'rumble', lunge: 'growl' }[type];
      // Kula slår ned rett foran figurene et øyeblikk etter skuddet.
      if (type === 'fire') hits.push({ t: o.event.t + 0.1, amp: 2, type: 'boom', fx: 'explode', o });
      hits.push({ t: o.event.t + (type === 'fallover' ? 0.5 : 0), amp, dur: { shake: 1.5, launch: 1.2, sweep: 1.5, lift: 2.6, abduct: 2, pull: 2.4, lunge: 0.7 }[type], type: snd, fx: type, o });
    }
  }
  hits.sort((a, b) => a.t - b.t);

  // ---- kamera: ett utsnitt per bit, og alltid på tingen når noe skjer med den
  const shots = [];
  const visible = (t) => things.filter((o) => t > o.at - 0.15 && t < o.out - 0.2);
  let lastType = '';
  let viewNo = 0;
  bs.forEach((b, i) => {
    const mid = b.t0 + Math.min(0.9, (b.t1 - b.t0) / 2);
    const coming = things.find((o) => o.at >= b.t0 - 0.2 && o.at < b.t1 - 0.2);
    const ev = things.find((o) => o.event && o.event.t >= b.t0 - 0.1 && o.event.t < b.t1 - 0.1);
    const vis = visible(mid);
    const who = Math.max(0, ids.indexOf(b.who));
    const talks = dialog && ids.includes(b.who);
    const grabbed = acts.find((a) => b.t0 > a.t - 0.2 && (a.type === 'sweep' || b.t0 < a.t + a.d));
    let type;
    // Bestilt utsnitt med navn går foran alt annet.
    const named = st.views && (b.who === 'narrator' || !dialog) && SHOTS3D.includes(st.views[Math.min(viewNo, st.views.length - 1)]) ? st.views[Math.min(viewNo, st.views.length - 1)] : null;
    if (named) { type = named; viewNo++; }
    else if (i === 0 && (index === 0 || !prev || prev.place !== st.place)) type = 'intro';
    else if (ev || coming) type = 'duo';
    else if (grabbed) type = lastType === 'ride' && grabbed.type === 'sweep' ? 'float' : 'ride';
    // Samtale: den som snakker i nærbilde, og av og til begge to.
    else if (talks) type = two && (lastType === 'close' && bs[i - 1]?.who === b.who || rnd() < 0.22) ? 'group' : 'close';
    else if (dialog && two && !vis.length) type = 'group';
    else if (vis.length && !(two && portrait) && lastType !== 'thing' && rnd() < 0.5) type = 'thing';
    else if (vis.length && lastType !== 'duo' && rnd() < 0.5) type = 'duo';
    else type = lastType === 'close' ? (vis.length ? 'duo' : 'medium') : 'close';
    // Fortelleren snakker: vis stedet, hvis det har egne utsikter.
    const views = !named && dialog && b.who === 'narrator' && !ev && !coming ? VIEWS[st.place] : null;
    const set = views && st.views ? st.views[Math.min(viewNo, st.views.length - 1)] : null;
    if (set !== null) viewNo++;
    const view = set !== null ? views[set] || null : views && !(i && lastType === 'view' && bs.length < 3) ? views[(viewNo++ + index) % views.length] : null;
    if (view) type = 'view';
    if (outro && i === bs.length - 1) type = 'all';
    const target = ev || coming || vis[vis.length - 1] || (type === 'thing' ? things[0] : null) || null;
    if (type === 'thing' && !target) type = 'medium';
    const side = rnd() < 0.5 ? -1 : 1;
    const shot = {
      t0: b.t0, t1: b.t1, type, o: target, side, who, ...(view ? { view, viewId: views.indexOf(view) } : {}),
      // I en samtale ser kameraet den som snakker litt forfra, fra siden den andre står på.
      az: talks && two && type === 'close' ? Math.sign(spots[who === 0 ? 1 : 0][0] - spots[who][0]) * (0.28 + rnd() * 0.2) : side * (0.1 + rnd() * 0.32) * (type === 'close' ? 0.9 : 1),
      el: type === 'intro' ? 0.2 : type === 'close' ? pick([0.02, 0.08]) : pick([0.02, 0.08, 0.16, 0.3]),
      orbit: (rnd() < 0.5 ? -1 : 1) * (type === 'thing' ? 0.22 + rnd() * 0.14 : 0.06 + rnd() * 0.1), push: 0.9 + rnd() * 0.06, roll: rnd() < 0.2 ? side * 0.05 : 0, whip: i > 0 && rnd() < 0.35,
    };
    // To utsnitt på rad av den samme figuren skal være tydelig forskjellige, ikke bare samme bilde med ny zoom.
    const NAMED = { profile: [1.22, 0.05], back: [2.62, 0.16], low: [0.62, -0.1], top: [0.3, 0.8], full: [-0.5, 0.06], hands: [0.45, 0.12], blade: [0, 0] };
    if (NAMED[type]) { shot.az = NAMED[type][0] * (type === 'full' ? 1 : side); shot.el = NAMED[type][1]; shot.whip = false; }
    else if (['close', 'medium', 'duo'].includes(type) && !view) {
      const p = shots[shots.length - 1];
      if (p && p.who === who && !p.view && p.o === target && ['close', 'medium', 'duo', 'intro', 'low', 'full', 'profile'].includes(p.type) && Math.abs(p.az - shot.az) < 0.6) {
        shot.az = clamp(p.az > 0 ? p.az - 0.95 : p.az + 0.95, -0.85, 0.85);
        shot.el = p.el > 0.1 ? 0.02 : 0.2;
        shot.whip = false;
      }
    }
    if (view && view === VIEWS.island[9]) shot.only = true;
    // Sliren som kastes på sjøen
    if (view && view === VIEWS.island[2]) { shot.saya = true; hits.push({ t: b.t0 + 0.05, amp: 0, type: 'whoosh' }, { t: b.t0 + 0.75, amp: 0, type: 'splash' }); hits.sort((a, c) => a.t - c.t); }
    if (named === 'thing') { shot.only = true; if (target) target.at = Math.min(target.at, t0 - 1); }
    // Samme utsnitt bestilt to ganger på rad er ett langt, rolig klipp, ikke et hopp til samme bilde igjen.
    const same = shots[shots.length - 1];
    if (same && ((view && same.view === view) || (named && same.named === named))) { same.t1 = b.t1; return; }
    if (named) shot.named = named;
    lastType = type;
    shots.push(shot);
    // Mye som skjer i én lang bit: nytt utsnitt på selve hendelsen.
    if (ev && ev.event.t - b.t0 > 1 && b.t1 - ev.event.t > 0.9) {
      const cut = ev.act ? ev.event.t + (ev.act.type === 'sweep' ? 0.1 : 0.45) : ev.event.t - 0.28;
      shot.t1 = cut;
      shots.push({ ...shot, t0: cut, t1: b.t1, type: ev.act && ev.act.type !== 'lunge' ? 'ride' : ['split', 'burn', 'freeze', 'spin'].includes(ev.event.type) ? 'thing' : 'duo', az: ev.act ? shot.az * 0.5 : -shot.az, el: 0.1, whip: false, o: ev });
      lastType = ev.act ? 'ride' : 'duo';
    } else if (ev?.act && ev.event.t - b.t0 <= 1) shot.type = lastType = ev.act.type === 'lunge' ? 'duo' : 'ride';
  });

  // ---- figurene
  // Utstyr: det stedet krever har han på fra start, det tingen krever tar han på når den kommer.
  const wear = (st.wear || []).map((w, i) => {
    const had = prev && prev.place === st.place && (prev.wear || []).some((q) => q.id === w.id && !q.thing);
    const o = w.thing ? things.find((x) => x.id === w.thing) : null;
    return { id: w.id, t: o ? Math.max(t0 + 0.1, o.at + 0.3 + i * 0.12) : had ? t0 - 9 : t0 + 0.3 + i * 0.22 };
  });
  const actors = ids.map((id, k) => {
    const main = k === 0;
    const keys = [];
    let last = '';
    const moods = [];
    bs.forEach((b, i) => {
      const talks = dialog ? b.who === id : main;
      const mood = (talks && b.mood) || st.mood;
      const pool = MOOD_POSES[mood] || MOOD_POSES.neutral;
      moods.push({ t: b.t0 - 0.05, eyes: MOOD_EYES[mood] || 'open' });
      let name = i === 0 && (main || talks) && ACTION_POSE[st.action] ? ACTION_POSE[st.action] : pool[(i + Math.floor(rnd() * 2) + k) % pool.length];
      const coming = things.find((o) => o.at >= b.t0 - 0.1 && o.at < b.t1 - 0.3);
      if (name === last) name = pool[(i + 2) % pool.length];
      if (!talks && (dialog || !main) && !(main && i === 0)) name = st.mood === 'scared' ? pick(['cower', 'shock', 'fists']) : pick(['rest', 'think', 'hips', 'rest']);
      keys.push({ t: i === 0 ? t0 - 1 : b.t0 - 0.08, pose: name });
      // Når tingen dukker opp: pek på den.
      if (coming && coming.at - b.t0 > 0.5 && name !== 'cower') keys.push({ t: coming.at - 0.05, pose: pick(['present', 'point', 'present']) });
      else if (coming && i > 0) keys[keys.length - 1].pose = pick(['present', 'point']);
      last = keys[keys.length - 1].pose;
    });
    const [x, z] = spots[k];
    const reacts = [];
    for (const h of hits) if (h.fx === 'explode' || h.fx === 'stop') {
      keys.push({ t: h.t + 0.02, pose: 'shock', hold: 1.3 });
      reacts.push({ t: h.t + 0.02, type: h.fx === 'stop' ? 'tumble' : 'blast', d: 1.5 });
    } else if (h.type === 'thud' || h.fx === 'split' || h.fx === 'launch' || h.fx === 'grow') reacts.push({ t: h.t, type: 'jump', d: 0.5 });
    for (const a of acts) {
      const at = a.t + (a.type === 'sweep' ? hitDelay(a, { x }) : 0.3);
      keys.push({ t: a.t - 0.45, pose: 'cower' }, { t: at, pose: 'wide', hold: a.type === 'lunge' ? 0.7 : 1.3 });
      if (a.type === 'lift' || a.type === 'abduct') reacts.push({ t: a.t + a.d + 0.5, type: 'land', d: 0.6 });
    }
    for (const h of hits) if (h.type === 'rumble' && !ACTS.has(h.fx)) reacts.push({ t: h.t, type: 'stagger', d: h.dur || 0.8 });
    keys.sort((a, b) => a.t - b.t);
    // Posen etter et sjokk holdes litt.
    for (let i = 0; i < keys.length - 1; i++) if (keys[i].hold && keys[i + 1].t - keys[i].t < keys[i].hold) keys[i + 1].t = Math.min(end, keys[i].t + keys[i].hold);
    // Hver positur vender mot den tingen som er aktuell akkurat da.
    for (const q of keys) {
      const o = things.filter((h) => h.at <= q.t + 0.12).pop() || things[0];
      q.side = o ? Math.sign(o.x - x) || 1 : 1;
    }
    let path = null;
    if ((main || (dialog && !prev)) && (st.action === 'walk' || st.action === 'run')) {
      const d = st.action === 'run' ? 0.75 : 1.15;
      path = { t0: t0 - 0.15, t1: t0 + d, x0: x - (portrait ? 2.4 : 3.6), x1: x, kind: st.action };
    }
    // Første figur ser mot tingen når den kommer, ellers mot kameraet.
    const looks = things.map((o) => ({ t0: o.at - 0.05, t1: Math.min(end, Math.max(o.at + 1, o.event ? o.event.t + 0.9 : 0)), x: o.x }));
    return { id, drop: st.drop || [], k, main, x, z, keys, moods, reacts, path, looks, wear, eyes: MOOD_EYES[st.mood] || 'open', mood: st.mood, action: st.action, side: things[0] ? Math.sign(things[0].x - x) || 1 : 1 };
  });

  // Hvem som snakker når: [{ t, who }] (brukes til blikk og hvem som snur seg mot hvem).
  const turns = [];
  if (dialog) for (const b of bs) if (turns[turns.length - 1]?.who !== b.who) turns.push({ t: b.t0, who: b.who });

  // To figurer som slåss: hele scenen er en koreografert kamp med eget kamera (fight.js).
  let fight = null;
  const SOLO = ['show', 'swallow', 'twin'];
  const solo = st.action === 'fight' && st.moves?.some((m) => SOLO.includes(m));
  if (st.action === 'fight' && (ids.length > 1 || solo)) {
    const sc2 = ids.slice(0, 2).map((id) => bodyOf((cast || []).find((c) => c.id === id)?.look3d).scale);
    if (sc2.length < 2) sc2.push(1);
    const w = ids.indexOf(st.win);
    // Tingene står bak, så de to har plass.
    for (const o of things) { o.z = Math.min(o.z, -2.7); o.x *= 1.15; }
    fight = planFight({ t0, t1: outro ? Math.min(end, outro.start) : end, home: solo ? [0, 4] : [-1.35, 1.35], z: 0.2, scale: sc2, moves: solo ? st.moves.filter((m) => SOLO.includes(m)) : (st.moves || []).filter((m) => !SOLO.includes(m)), win: w === 1 ? 1 : 0, seed: hashString(`${seed}:${sc.id}:kamp`) });
    const snd = { clash: 'clang', hit: 'clang', finish: 'clang', grind: 'scrape', slam: 'boom', band: 'whoosh', swallow: 'whoosh', swing: 'whoosh', skid: 'thud' };
    for (const e of fight.ev) {
      hits.push({ t: e.t, amp: e.amp, dur: e.type === 'slam' || e.type === 'finish' ? 0.7 : 0.3, type: e.snd || snd[e.type] });
      if (['clash', 'hit', 'finish', 'slam'].includes(e.type)) hits.push({ t: Math.max(t0, e.t - 0.16), amp: 0, type: 'whoosh' });
    }
    hits.sort((a, b) => a.t - b.t);
  }

  return { face: st.face || null, measure: st.measure || null, solo, acts, fight, dialog, turns, place: st.place, time: st.time || null, t0, end, speakEnd, beats: bs, things, actors, shots, hits, outro: outro || null, words, samePlace: Boolean(prev && prev.place === st.place), endsPlace: !next || next.place !== st.place, seed: hashString(sc.id) };
}

export const poseOf = (name) => POSES[name] || POSES.rest;

/** Lydene i scenen (til lydmiksen): [{ t, type }] */
export function sceneSfx(plan) {
  return plan.hits.filter((h) => h.type && h.t >= plan.t0 - 0.05 && h.t < plan.end).map((h) => ({ t: Math.round(h.t * 1000) / 1000, type: h.type }));
}

export const span = (t, a, b) => clamp((t - a) / Math.max(0.0001, b - a));
