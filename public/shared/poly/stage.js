// 3D-scenen: setter sammen verden, figurer, ting, kamera og effekter til ett bilde.
// Har samme grensesnitt som ToonStage, så VideoRenderer kan bruke den på samme måte.
import { R3D, apply, rgb, model } from './r3d.js';
import { getWorld, drawWorld, drawWeather } from './worlds.js';
import { buildActor, drawActor, addMotion, POSE_N, POSES, mixFeel, weaponAt } from './actor.js';
import { applyFight, fightCamera, fightState } from './fight.js';
import { tex } from './textures.js';
import { drawThing, coreColors, getThing } from './things.js';
import { ride, actThing, floodAt } from './ride.js';
import { getGear } from './gear.js';
import { planScene3d, poseOf, span, sceneSfx } from './director.js';
import { mouthAt, MOUTHS } from './actor.js';
import { bob } from './island.js';
import { COSTUMES, normalizeCast3d, defaultCast3d, resolveStages3d, GROUNDED_THINGS } from './data.js';
import { clamp, lerp, hash01, hashString, easeOutCubic, easeInOutCubic, easeOutBack, easeInOutSine } from '../rng.js';

const TAU = Math.PI * 2;
const sin = Math.sin;
const cos = Math.cos;
const ease = easeInOutCubic;
const spring = (k) => 1 - Math.exp(-6.5 * k) * cos(k * 9);

/** Temaet i 3D: bare fargen på teksten og fargetonen beholdes, resten lages av 3D-motoren. */
export function polyTheme(th) {
  return { ...th, desat: 0, grade: null, vignette: 0.22, grain: 0, flicker: 0, fog: false, leak: false, scanlines: false, particles: { type: 'none' }, transition: 'cut' };
}

/** Snur en positur mot siden tingen står på (side −1 = speilvendt). */
function orient(p, side) {
  if (side !== -1) return p;
  const q = [...p.slice(4, 8), ...p.slice(0, 4), p[8], -p[9], -p[10], p[11], -p[12], -p[13], p[14], p[17], p[18], p[15], p[16], p[19]];
  return q;
}

const RAISED = new Set(['point', 'hero', 'up', 'pointup', 'fists', 'present', 'shock', 'kick', 'wide']);
const ARMED = { think: 'open', shrug: 'open', facepalm: 'slump', one: 'present', hips: 'rest', cower: 'shock', fists: 'point', lookup: 'open', leanin: 'rest', pointup: 'present' };

export class PolyStage {
  constructor({ width, height, portrait, timeline, createCanvas }) {
    this.W = width;
    this.H = height;
    this.portrait = portrait;
    this.tl = timeline;
    this.seed = timeline.seed ?? hashString(timeline.title || 'storygen');
    this.createCanvas = createCanvas;
    // Innvendig oppløsning: store, tydelige piksler (som gamle 3D-spill), men skarpt nok til å lese ansiktene.
    const px = { sharp: 720, fine: 540, normal: 360, retro: 270 }[timeline.poly?.pixels] || 360;
    const k = px / Math.min(width, height);
    this.w = Math.round((width * k) / 2) * 2;
    this.h = Math.round((height * k) / 2) * 2;
    this.r = new R3D(this.w, this.h);
    this.levels = px >= 540 ? 72 : 40;
    this.canvas = createCanvas(this.w, this.h);
    this.g = this.canvas.getContext('2d');
    this.img = this.g.createImageData(this.w, this.h);
    this.plans = new Map();
    this.setCartoon(null);
  }

  /** Rolleliste og regi. null = det som står i tidslinjen (ellers fra redigeringen i nettleseren). */
  setCartoon(o) {
    const tl = this.tl;
    let cast = normalizeCast3d(o?.cast || tl.poly?.cast || []);
    if (!cast.length) cast = defaultCast3d(tl.categoryId);
    this.cast = cast;
    const given = o?.stages || tl.scenes.map((s) => s.stage3d || null);
    this.stages = resolveStages3d(
      tl.scenes.map((s, i) => ({ id: s.id, narration: (s.words || []).map((w) => w.text).join(' '), speakers: (s.words || []).map((w) => w.who).filter(Boolean), hint: s.hint || '', stage3d: given[i] || null })),
      cast,
      { categoryId: tl.categoryId, seed: this.seed, title: tl.title || '' },
    );
    this.plans.clear();
  }

  plan(i) {
    let p = this.plans.get(i);
    if (p) return p;
    const tl = this.tl;
    p = planScene3d({ scene: tl.scenes[i], stage: this.stages[i], prev: this.stages[i - 1], next: this.stages[i + 1], portrait: this.portrait, seed: this.seed, outro: i === tl.scenes.length - 1 ? tl.outro : null, index: i, cast: this.cast });
    if (this.plans.size > 24) this.plans.delete(this.plans.keys().next().value);
    this.plans.set(i, p);
    return p;
  }

  /** Alle lydeffektene i videoen, i takt med det som skjer. */
  sfx() {
    return this.tl.scenes.flatMap((_, i) => sceneSfx(this.plan(i)));
  }

  // ---------------------------------------------------------------- figurene

  _actor(plan, A, t) {
    const look = this.cast.find((c) => c.id === A.id)?.look3d || this.cast[0].look3d;
    // Positur: myk overgang med litt oversving fra forrige nøkkel til den neste.
    const keys = A.keys;
    let i = 0;
    while (i < keys.length - 1 && t >= keys[i + 1].t) i++;
    // Med noe i hånden: positurer der hånden ikke havner foran ansiktet.
    const armed = this._gear(look, A, t).some((w) => ['hand'].includes(getGear(w.id).at));
    const pose = (n) => poseOf((armed && ARMED[n]) || n);
    const b = orient(pose(keys[i].pose), keys[i].side);
    const a = i ? orient(pose(keys[i - 1].pose), keys[i - 1].side) : POSES.rest;
    const k = spring(clamp((t - keys[i].t) / 0.5) * 1.1);
    const p = new Array(POSE_N);
    for (let q = 0; q < POSE_N; q++) p[q] = a[q] + (b[q] - a[q]) * (t - keys[i].t > 0.9 ? 1 : k);
    const s = { x: A.x, y: 0, z: A.z, yaw: 0, side: 1, p, eyes: A.eyes, gaze: 0, mouth: 'X', sq: 0, scale: 1, t, wind: plan.time === 'storm' ? 1 : 0 };
    // Følelsene glir over i hverandre i stedet for å hoppe.
    let mi = 0;
    while (mi < A.moods.length - 1 && t >= A.moods[mi + 1].t) mi++;
    const feelOf = (j) => A.moods[j]?.eyes || A.eyes;
    s.eyes = mixFeel(feelOf(Math.max(0, mi - 1)), feelOf(mi), mi ? clamp((t - A.moods[mi].t) / 0.28) : 1);
    if (plan.fight && A.k < 2) return this._fighter(plan, A, t, look, s);

    // Snakking: munnen følger stemmen, og kroppen duver på ordene.
    const word = this._word(plan, t);
    const speaks = plan.dialog ? word?.who === A.id : A.main;
    if (speaks && t < plan.speakEnd + 0.1) {
      s.mouth = this._mouth(plan, t, word);
      s.mouthP = this._mouthP(plan, t, word, s.mouth);
      if (word) {
        const w = clamp((t - word.start) / 0.22);
        const bob = sin(w * Math.PI);
        p[11] += 0.07 * bob;
        p[13] += 0.05 * bob * (word.i % 2 ? 1 : -1);
        for (const q of [0, 4]) p[q] += 0.16 * bob * (word.i % 2 === (q ? 1 : 0) ? 1 : 0.2);
        s.y += 0.018 * bob;
      }
    }
    // Pust
    p[8] += 0.018 * sin(t * 2.6 + A.k);
    p[14] += 0.008 + 0.008 * sin(t * 2.6 + A.k);

    // Se på tingen når den kommer
    for (const l of A.looks) {
      // Midt i en samtale er det bare et raskt blikk, så ansiktet fortsatt synes.
      const v = Math.min(span(t, l.t0, l.t0 + 0.22), 1 - span(t, l.t1, l.t1 + 0.3)) * (plan.dialog && plan.actors.length > 1 ? 0.35 : 1);
      if (v > 0) {
        const d = Math.sign(l.x - A.x) || 1;
        s.yaw += d * 0.42 * v;
        p[12] += 0.35 * v * d;
        s.gaze = v > 0.5 ? d : 0;
        if (t - l.t0 < 0.8 && !['angry', 'rage'].includes(feelOf(mi))) s.eyes = mixFeel(s.eyes, 'wide', clamp((t - l.t0) / 0.15) * (1 - span(t, l.t0 + 0.5, l.t0 + 0.8)));
      }
    }
    if (plan.dialog && plan.actors.length > 1) {
      // Samtale: alle ser på den som snakker, og den som snakker ser på den han snakker til.
      let i = plan.turns.length - 1;
      while (i > 0 && t < plan.turns[i].t) i--;
      const to = (j) => {
        const w = plan.turns[j]?.who;
        const others = plan.actors.filter((x) => x !== A);
        const sp = plan.actors.find((x) => x.id === w);
        if (!sp) return 0.2 * Math.sign(others[0].x - A.x);
        const tg = sp === A ? plan.actors.find((x) => x !== A && x.id === plan.turns[j - 1]?.who) || others[0] : sp;
        return Math.atan2(tg.x - A.x, Math.abs(tg.z - A.z) + (sp === A ? 1.5 : 0.75));
      };
      const v = ease(span(t, plan.turns[i].t, plan.turns[i].t + 0.35));
      const y = i ? lerp(to(i - 1), to(i), v) : to(i);
      // Den som snakker, skal ha ansiktet mot oss, ikke bare mot den andre.
      if (speaks) { p[10] *= 0.4; p[12] *= 0.35; }
      s.yaw += y * 0.8;
      p[12] += y * 0.3 * A.keys[0].side * 0;
      if (Math.abs(y) > 0.3) s.gaze = Math.sign(y) * (speaks ? 0 : 1);
      // Den som lytter, nikker litt.
      if (!speaks) p[11] += 0.06 * Math.max(0, sin(t * 2.2 + A.k * 2)) ** 6;
    } else if (!A.main) {
      s.yaw += 0.5 * (this.portrait ? -1 : A.x < 0 ? 1 : -1);
      s.gaze = A.x < 0 ? 1 : -1;
    }

    // Inngang
    if (A.path && t < A.path.t1 + 0.25) {
      const u = span(t, A.path.t0, A.path.t1);
      s.x = lerp(A.path.x0, A.path.x1, u < 1 ? 1 - (1 - u) ** 1.35 : 1);
      const v = 1 - span(t, A.path.t1 - 0.1, A.path.t1 + 0.2);
      addMotion(p, A.path.kind, t, v);
      s.yaw += 1.2 * v;
      s.y += Math.abs(sin(t * (A.path.kind === 'run' ? 15 : 9))) * 0.06 * v;
    }

    // Handlinger som varer
    const u = t - plan.t0;
    const on = clamp(u / 0.3) * (1 - span(t, plan.beats[0].t1 + 0.6, plan.beats[0].t1 + 1));
    if (A.main && on > 0) {
      if (A.action === 'wave') addMotion(p, 'wave', t, on);
      else if (A.action === 'rage' || A.action === 'fight') addMotion(p, 'shake', t, on);
      else if (A.action === 'dance') addMotion(p, 'dance', t, on);
      else if (A.action === 'cheer' || A.action === 'jump') {
        const j = Math.abs(sin(u * 5.2));
        s.y += 0.42 * j * on;
        s.sq += 0.14 * (1 - j) ** 4 * on;
      }
    }
    if (A.main && A.action === 'fly') {
      const v = clamp(u / 1.2);
      s.y += (0.7 + 0.18 * sin(t * 2)) * ease(v);
      s.roll = 0.18 * sin(t * 1.4) * v;
      addMotion(p, 'flail', t * 0.35, 0.5 * v);
    }
    if (A.main && A.action === 'fall') {
      const c = plan.beats[0].t1 - 0.4;
      const v = span(t, c, c + 0.45) * (1 - span(t, c + 1.3, c + 1.7));
      s.pitch = -1.45 * easeOutCubic(v);
      s.y += 0.18 * v;
      if (v > 0.5) s.eyes = 'pain';
    }
    if (A.mood === 'scared') addMotion(p, 'tremble', t, 1);

    // Verden griper inn: bølgen, tornadoen, UFO-en …
    const R = ride(plan, A, t);
    if (R !== null) {
      s.x += R.dx;
      s.y += R.dy;
      s.z += R.dz;
      s.roll = (s.roll || 0) + R.roll;
      s.pitch = (s.pitch || 0) + R.pitch;
      s.yaw += R.yaw;
      if (R.flail > 0.02) addMotion(p, 'flail', t, R.flail);
      if (R.wide) s.eyes = 'scared';
      if (R.wide && R.on && !speaks) s.mouth = 'D';
    }
    // Stedet merkes på kroppen: kulde, vind, vann og lav tyngdekraft.
    if (plan.place === 'arctic') {
      addMotion(p, 'tremble', t, 0.55 + 0.45 * sin(t * 1.3));
      s.sq += 0.012 * sin(t * 38);
    } else if (plan.place === 'underwater') {
      s.y += 0.28 + 0.1 * sin(t * 1.5 + A.k);
      s.roll = (s.roll || 0) + 0.06 * sin(t * 1.1 + A.k);
      p[15] += 0.45 * sin(t * 4.2);
      p[17] -= 0.45 * sin(t * 4.2);
      p[16] += 0.3;
      p[18] += 0.3;
    } else if (plan.place === 'space') {
      s.y += 0.16 + 0.09 * sin(t * 1.2 + A.k * 2);
      s.roll = (s.roll || 0) + 0.05 * sin(t * 0.8);
      p[16] += 0.35;
      p[18] += 0.25;
    } else if (plan.place === 'moon' || plan.place === 'mars') s.y += 0.2 * Math.max(0, sin(t * 1.4 + A.k * 2)) ** 2;
    if (s.wind && !getWorld(plan.place, plan.time).indoor) {
      const g = 0.6 + 0.4 * sin(t * 2.7) * sin(t * 1.1);
      p[8] += 0.14 * g;
      s.roll = (s.roll || 0) + 0.07 * g;
      s.x += 0.05 * sin(t * 3.3) * g;
    }

    // Reaksjoner
    for (const q of A.reacts) {
      const d = t - q.t;
      if (d < 0 || d > q.d + 0.3) continue;
      if (q.type === 'land') { s.sq += 0.26 * Math.exp(-d * 7) * cos(d * 20); s.eyes = 'pain'; } else if (q.type === 'stagger' && d < q.d) {
        const v = 1 - d / q.d;
        s.roll = (s.roll || 0) + 0.13 * sin(d * 19) * v;
        s.x += 0.06 * sin(d * 23) * v;
        s.y += 0.05 * Math.abs(sin(d * 27)) * v;
      } else if (q.type === 'jump' && d < 0.5) {
        s.y += sin((d / 0.5) * Math.PI) * 0.34;
        s.sq += d > 0.42 ? 0.1 : 0;
        s.eyes = 'wide';
      } else if (q.type === 'blast' || q.type === 'tumble') {
        const v = clamp(d / 0.65);
        const back = 1 - span(d, q.d - 0.35, q.d + 0.2);
        const dir = q.type === 'tumble' ? 1 : -A.side;
        s.x += dir * 0.95 * easeOutCubic(v) * back;
        s.y += sin(v * Math.PI) * (q.type === 'tumble' ? 1.1 : 0.7);
        s.roll = (s.roll || 0) - dir * (v < 1 ? TAU * easeInOutSine(v) : 0);
        s.eyes = 'wide';
        if (v < 1) {
          s.y += 0.5 * sin(v * Math.PI);
          addMotion(p, 'flail', t, 1);
          s.mouth = 'D';
        }
      }
    }

    // Blikket flytter seg i små rykk, og kroppen holder våpenet.
    const gz = Math.floor(t * 0.9 + A.k * 0.37);
    const gk = [(hash01(gz * 13 + A.k) - 0.5) * 0.7, (hash01(gz * 17 + A.k) - 0.5) * 0.4];
    s.gaze = Array.isArray(s.gaze) ? s.gaze : s.gaze ? [s.gaze, 0] : hash01(gz * 5 + A.k) > 0.55 ? gk : [0, 0];
    if (feelOf(mi) === 'think') s.gaze = [0.7, -0.8];
    if (feelOf(mi) === 'sad' || feelOf(mi) === 'cry') s.gaze = [s.gaze[0] * 0.5, 0.6];
    // Blunking
    const c = t * 0.31 + A.k * 0.37 + (plan.seed % 7) * 0.13;
    const bl = (c - Math.floor(c)) / 0.06;
    if (bl < 1) s.eyes = mixFeel(s.eyes, 'closed', sin(bl * Math.PI) ** 0.6);
    // Glad: øynene smiler helt igjen av og til.
    if (feelOf(mi) === 'happy') s.eyes = mixFeel(s.eyes, 'joy', clamp((sin(t * 1.3 + A.k) - 0.55) * 5));
    // Øynene følger stemmen: brynene løftes (eller trekkes sammen) på trykket, og blikket søker litt før en ny setning.
    if (plan.dialog || speaks) {
      const e = this._stress(plan, t, word);
      const own = speaks && t < plan.speakEnd + 0.1;
      const f = typeof s.eyes === 'string' ? mixFeel(s.eyes, 'open', 0.0001) : { ...s.eyes };
      const hard = f.bt > 0.45;
      const g = own ? e : word?.who && word.who !== 'narrator' ? e * 0.35 : 0;
      f.br += (hard ? -0.28 : 0.75) * g;
      f.bt += (hard ? 0.3 : f.bt < -0.3 ? -0.25 : 0) * g;
      f.up = clamp(f.up + (hard ? 0.02 : -0.12) * g);
      f.low = clamp(f.low + (hard ? 0.2 : 0.06) * g);
      f.pu *= 1 + 0.1 * g;
      f.asym = (f.asym || 0) + (own && word ? 0.35 * g * (word.i % 3 === 0 ? 1 : 0) : 0);
      s.eyes = f;
      if (own && word) {
        const prev = plan.words[word.i - 1];
        const stop = !prev || /[.!?,;:]["”']?$/.test(prev.text) || prev.who !== word.who;
        const d = t - word.start;
        // Et lite sideblikk idet en ny setning begynner, så rett på den han snakker til.
        if (stop && d < 0.42) s.gaze = [s.gaze[0] * 0.4 + 0.6 * (word.i % 2 ? 1 : -1) * sin(clamp(d / 0.42) * Math.PI), s.gaze[1] - 0.35 * sin(clamp(d / 0.42) * Math.PI)];
        // Folk blunker gjerne når en setning er ferdig.
        if (/[.!?]["”']?$/.test(word.text) && t > word.end - 0.06 && t < word.end + 0.12) s.eyes = mixFeel(s.eyes, 'closed', sin(((t - word.end + 0.06) / 0.18) * Math.PI) ** 0.6);
      }
    }
    const gear = this._gear(look, A, t);
    s.gear = gear;
    if (plan.face === 'away') { s.yaw = Math.PI - 0.25; s.gaze = [0, 0]; }
    // I robåten: den ene sitter, den andre står bakerst og ror. Begge følger gyngingen.
    if (plan.place === 'rowboat') {
      const B = bob(t);
      const sits = A.k !== 1;
      s.y += B.y + s.x * B.roll + (sits ? -0.5 * buildActor(look).scale + 0.2 : -0.42);
      s.roll = (s.roll || 0) + B.roll;
      s.deep = true;
      if (sits && !gear.some((w) => w.id === 'oarsword')) { const g = speaks ? 0.3 : 0.08; const base = [0.62, 0.2, 0.55, 0.15, 0.62, 0.2, 0.55, 0.15]; for (let q = 0; q < 8; q++) p[q] = base[q] + (p[q] - base[q]) * g; }
      if (sits) { p[14] = 0; p[15] = 1.1; p[16] = 2.0; p[17] = 1.04; p[18] = 1.95; p[19] = 0.16; }
      if (!sits && !plan.turns.some((q) => q.who === A.id)) s.yaw += 0.7;
    }
    // Våpenet: hvile eller hevet etter posituren, med myk overgang. Armene følger etter.
    const held = gear.map((w) => [w, getGear(w.id)]).find(([, G]) => G.holds);
    if (held) {
      const [w, G] = held;
      const of = (n) => (RAISED.has(n) ? G.holds.up : G.holds.rest);
      const ha = of(i ? keys[i - 1].pose : 'rest');
      const hb = of(keys[i].pose);
      const v = t - keys[i].t > 0.9 ? 1 : k;
      const m3 = (p0, q0) => p0.map((x0, n) => x0 + (q0[n] - x0) * v);
      const sway = [0.01 * sin(t * 1.9 + A.k), 0.012 * sin(t * 2.6 + A.k), 0];
      s.hold = { id: w.id, g: m3(ha.g, hb.g).map((x0, n) => x0 + sway[n]), d: m3(ha.d, hb.d).map((x0, n) => x0 + sway[n] * 2), two: hb.two, k: w.k };
      if (G.second) s.hold2 = { id: G.second, g: [-s.hold.g[0], s.hold.g[1], s.hold.g[2]], d: [-s.hold.d[0], s.hold.d[1], s.hold.d[2]] };
      if (plan.place === 'rowboat' && w.id === 'oarsword') {
        // Spikker: åren ligger over fanget, og kniven går fram og tilbake langs den
        const c = (t * 1.15) % 1;
        const u = c < 0.62 ? easeInOutSine(c / 0.62) : 1 - easeInOutSine((c - 0.62) / 0.38);
        s.hold = { id: w.id, g: [0.36, -0.02 + 0.008 * sin(t * 7), 0.44], d: [-0.95, 0.2, 0.22], two: 0.36 + 0.3 * u, tool: { d: [-0.5, 0.35, -0.8] }, k: w.k };
        s.chips = true;
        if (!(speaks && word)) { p[11] = 0.28; s.gaze = [-0.2, 0.9]; }
      }
      // I en samtale skal ikke våpenet stå inn i den han snakker med.
      const near = plan.actors.filter((q) => q !== A).sort((q, v) => Math.abs(q.x - A.x) - Math.abs(v.x - A.x))[0];
      if (near && plan.place !== 'rowboat') s.foe = { x: near.x, y: 0, z: near.z, k: 1.25 };
      if (w.id === 'scull') { const q = sin(t * 1.9); s.hold.g = [s.hold.g[0], s.hold.g[1] + 0.05 * q, s.hold.g[2] - 0.03 * q]; s.hold.d = [0.62, -0.7, -0.2 + 0.2 * q]; s.hold.two = -0.42; p[8] += 0.06 * q; }
    }
    return { A: buildActor(look, gear.some((w) => w.hat && w.k > 0.05)), s, speaks: Boolean(speaks), look };
  }

  /** Figuren midt i en kamp: alt styres av koreografien (fight.js), men munnen følger stemmen når han snakker. */
  _fighter(plan, A, t, look, s) {
    const cut = plan.fight.ev.find((e) => e.type === 'band' && e.d === A.k);
    const gear = this._gear(look, A, t).filter((w) => !(w.id === 'headband' && (cut ? t > cut.t : false)));
    const held = gear.find((w) => getGear(w.id).holds);
    const built = buildActor(look, gear.some((w) => w.hat && w.k > 0.05));
    applyFight(plan.fight, A.k, t, s, held ? held.id : 'sword', mixFeel);
    const word = this._word(plan, t);
    const speaks = plan.dialog && word?.who === A.id && t < plan.speakEnd + 0.1;
    if (speaks) { s.mouth = this._mouth(plan, t, word); s.mouthP = this._mouthP(plan, t, word, s.mouth); }
    s.gear = gear;
    return { A: built, s, speaks, look };
  }

  /** Det figuren har på seg nå: kostymets ting og det scenen krever. Det siste vinner når to ting skal på samme sted. */
  _gear(look, A, t) {
    const slots = new Map();
    const add = (id, at) => {
      const G = getGear(id);
      if (!G || t < at) return;
      slots.set(G.at === 'head' ? `head${G.hat ? 1 : 0}` : G.at === 'body' ? id : G.at, { id, hat: Boolean(G.hat), k: easeOutBack(clamp((t - at) / 0.3)) });
    };
    for (const id of buildActor(look).wears) add(id, -99);
    for (const w of A.wear) add(w.id, w.t);
    return [...slots.values()].filter((w) => !(A.drop || []).includes(w.id) && (w.id !== 'backsword' || COSTUMES[look.costume]?.gear?.includes('nodachi')) && (w.id !== 'daisho' || look.costume !== 'boatman'));
  }

  _word(plan, t) {
    const ws = plan.words;
    let hit = null;
    for (let i = 0; i < ws.length; i++) {
      if (ws[i].start > t) break;
      hit = i;
    }
    return hit === null ? null : { ...ws[hit], i: hit };
  }

  /** Munnen som tall, glidende mellom bildene i munnsporet, så den følger stemmen mykt. */
  _mouthP(plan, t, word, c) {
    const sc = this._sc;
    const pos = (t - sc.audioStart) * 24 - 0.35;
    const m = sc.mouth ? (pos < 0 || pos > sc.mouth.length ? { ...MOUTHS.X } : mouthAt(sc.mouth, pos)) : { ...(MOUTHS[c] || MOUTHS.X) };
    // Trykksterke ord og utrop åpner munnen mer.
    const e = this._stress(plan, t, word);
    m.o = clamp(m.o * (0.92 + 0.3 * e));
    m.w = clamp(m.w * (1 + 0.08 * e));
    return m;
  }

  /** Hvor mye trykk det er på ordet akkurat nå (0–1): lange ord, slutten av en setning og utrop. */
  _stress(plan, t, word) {
    if (!word || t > word.end + 0.12) return 0;
    const txt = word.text || '';
    const a = /!/.test(txt) ? 1 : /[.?]["”']?$/.test(txt) ? 0.8 : txt.replace(/[^a-z]/gi, '').length >= 6 ? 0.65 : /[,;:]$/.test(txt) ? 0.5 : 0.12;
    return a * sin(clamp((t - word.start + 0.05) / Math.max(0.28, word.end - word.start + 0.15)) * Math.PI);
  }

  _mouth(plan, t, word) {
    const sc = this._sc;
    if (sc.mouth) {
      const i = Math.floor((t - sc.audioStart) * 24);
      return i >= 0 && i < sc.mouth.length ? sc.mouth[i] : 'X';
    }
    if (!word || t > word.end) return 'X';
    return 'BDCEBC'[Math.floor((t - word.start) * 11 + word.i) % 6];
  }

  // ---------------------------------------------------------------- tingene

  /** Tilstanden til en ting ved tid t, eller null når den ikke er i bildet. */
  _thing(o, t) {
    if (t < o.at || t > o.out + 0.22) return null;
    const { T } = o;
    const e = t - o.at;
    const s = { x: o.x, y: T.y, z: o.z, k: o.k, sx: 1, sy: 1, ry: -0.18 * Math.sign(o.x), rz: 0, rx: 0, boom: 0, o: {}, spin: 0, e };
    const view = T.def.view;
    if (view) s.ry = -view * (o.x > 0 ? 1 : -1) * 0.8;
    if (o.event?.type === 'fire') s.ry = o.x > 0 ? Math.PI + 0.12 : -0.12; // munningen mot figurene
    const idle = T.def.idle;
    if (idle === 'spin') s.spin = e * 0.8;
    else if (idle === 'bob') { s.y += 0.1 * sin(t * 2.2); s.ry += 0.22 * sin(t * 1.1); }
    else if (idle === 'drive') { s.y += 0.035 * Math.abs(sin(t * 17)); s.rz = 0.018 * sin(t * 13); s.x += 0.16 * sin(t * 1.5); }
    else if (idle === 'sway') s.rz = 0.035 * sin(t * 2.1 + o.seed);

    if (o.enter === 'pop') { const v = easeOutBack(clamp(e / 0.38)); s.k *= Math.max(0.01, v); s.ry += (1 - clamp(e / 0.5)) * 2.4; }
    else if (o.enter === 'drop') {
      const f = clamp(e / 0.34);
      s.y += (1 - f * f) * 7;
      const q = e - 0.34;
      if (q > 0) { const d = Math.exp(-q * 8) * cos(q * 24); s.sy = 1 - 0.3 * d; s.sx = 1 + 0.2 * d; }
      else s.sy = 1.15;
    } else if (o.enter === 'rise') { const v = spring(clamp(e / 0.9)); s.y -= (T.h + 0.4) * (1 - Math.min(1.04, v)); s.x += 0.04 * sin(e * 60) * (1 - clamp(e / 0.7)); }
    else if (o.enter === 'build') { s.boom = 1.5 * (1 - easeOutCubic(clamp(e / 0.7))); if (s.boom < 0.01) s.boom = 0; }
    else if (o.enter === 'fly') {
      const v = easeOutCubic(clamp(e / 0.75));
      const d = Math.sign(o.x) || 1;
      s.x += (1 - v) * 7 * d;
      if (T.y > 0.4) s.y += (1 - v) * 2.5;
      const st = e - 0.7;
      s.rz += d * 0.16 * (st < 0 ? clamp(e / 0.2) * (1 - v) * 1.5 : -Math.exp(-st * 6) * sin(st * 16) * 0.6);
    }
    if (t > o.out) s.k *= Math.max(0.01, 1 - span(t, o.out, o.out + 0.2));

    const ev = o.event;
    if (ev && t >= ev.t) {
      const d = t - ev.t;
      s.ev = ev.type;
      s.d = d;
      switch (ev.type) {
        case 'explode':
          if (d < 0.22) { s.k *= 1 + d * 1.1; s.o.flash = [[255, 240, 200], d / 0.22]; s.x += 0.05 * sin(d * 90); }
          else s.boom = (d - 0.22) * 2.6;
          break;
        case 'split': s.split = easeOutBack(clamp(d / 0.55)) * T.w * 0.36; s.spin *= 0; s.ry = 0; s.rz = 0; break;
        case 'fire': { const v = d < 0.07 ? d / 0.07 : Math.exp(-(d - 0.07) * 3.2); s.x += Math.sign(o.x) * 0.55 * v; s.rz += Math.sign(o.x) * 0.1 * v; s.y += 0.1 * v; break; }
        case 'spin': { const v = Math.min(1, d / 0.5) * (d < 2 ? 1 : Math.max(0, 1 - (d - 2) / 0.6)); s.spin += d * 12 * v; s.o.fast = true; break; }
        case 'stop': { const v = Math.exp(-d * 5) * sin(d * 22); s.rz += 0.22 * v; s.x += 0.14 * v; break; }
        case 'shake': { const v = 1 - span(d, 1, 1.6); s.x += 0.1 * sin(d * 61) * v; s.rz += 0.07 * sin(d * 47) * v; s.y += 0.05 * Math.abs(sin(d * 53)) * v; break; }
        case 'grow': s.k *= 1 + 0.6 * spring(clamp(d / 0.9)); break;
        case 'shrink': s.k *= 1 - 0.68 * easeOutBack(clamp(d / 0.6)); break;
        case 'burn': s.o.flash = [[255, 120, 30], 0.28 + 0.14 * sin(t * 19)]; break;
        case 'freeze': s.o.flash = [[170, 222, 250], 0.72 * clamp(d / 0.35)]; s.spin = (ev.t - o.at) * 0.8; s.rz = 0; s.frozen = clamp(d / 0.35); break;
        case 'launch': s.o.active = true; s.y += d < 0.45 ? 0.05 * Math.abs(sin(d * 60)) : (d - 0.45) ** 2 * 6; break;
        case 'fallover': { const v = clamp(d / 0.5); const q = d - 0.5; s.rz += -Math.sign(o.x) * -1 * (Math.PI / 2) * (v * v - (q > 0 ? Math.exp(-q * 7) * Math.abs(sin(q * 14)) * 0.14 : 0)); s.y += 0.3 * v; break; }
        case 'multiply': s.copies = clamp(d / 0.9); break;
        default:
      }
      if (o.act) actThing(s, o.act, t);
    } else if (ev && ev.type === 'stop') s.spin += (t - o.at) * 5;
    if (ev?.type === 'stop' && t >= ev.t) s.spin = (ev.t - o.at) * 5.8;
    // Løse ting flyter når vannet kommer.
    if (this._flood > 0.05 && !o.act && !GROUNDED_THINGS.has(o.id)) { s.y += this._flood * 0.75 + 0.07 * sin(t * 2 + o.seed); s.rz += 0.12 * sin(t * 1.4 + o.seed); }
    return s;
  }

  _drawThing(o, s, t, shadow) {
    const { r } = this;
    const { T } = o;
    const op = { ...s.o, shadow, boom: s.boom };
    const tt = s.ev === 'freeze' ? o.event.t : t - Math.max(0, o.at);
    const put = (x, y, z, k, rot = 0) => r.with(() => drawThing(r, T, tt, op), x, y, z, s.rx, s.ry + s.spin + rot, s.rz, k * s.sx, k * s.sy, k * s.sx);
    if (s.split) {
      const cols = coreColors(T.id) || [[255, 176, 70]];
      for (const d of [1, -1]) r.with(() => {
        drawThing(r, T, tt, { ...op, cut: { s: d, c: cols[0] } });
        // Lagene innover (jordas mantel og kjerne)
        if (!shadow && coreColors(T.id)) cols.forEach((c, i) => r.with(() => r.mesh(this._disc(i), { em: 0.9, flash: [c, 1], nofog: true }), d * (0.05 - i * 0.022), T.h / 2, 0, 0, (d * Math.PI) / 2, 0, (T.h / 2) * [0.95, 0.66, 0.34][i]));
      }, s.x + d * s.split, s.y, s.z, 0, d * (1.12 + 0.06 * sin(t * 1.7)), 0, s.k);
      return;
    }
    put(s.x, s.y, s.z, s.k);
    if (s.copies) for (let i = 0; i < 9; i++) {
      const v = easeOutBack(clamp(s.copies * 3 - i * 0.22));
      if (v <= 0.01) continue;
      const a = -Math.PI / 2 + (i / 8 - 0.5) * 2.3;
      put(cos(a) * (4.3 + (i % 2) * 1.2), T.y + 0.2 * Math.abs(sin(t * 5 + i)), sin(a) * (4 + (i % 2) * 1.5) + 0.6, s.k * 0.55 * v, i);
    }
  }

  _disc(i) {
    if (!this._discs) this._discs = [];
    return (this._discs[i] = this._discs[i] || discMesh());
  }

  // ---------------------------------------------------------------- kamera

  _fightBlade(plan, t) {
    const q = plan.fight.shots;
    let i = 0;
    while (i < q.length - 1 && t >= q[i + 1].t) i++;
    return q[i].type === 'blade' ? this._blade(plan, t, Math.max(plan.t0, q[i].t), q[i].t1, q[i].d) : null;
  }

  _camera(plan, t) {
    let i = 0;
    while (i < plan.shots.length - 1 && t >= plan.shots[i + 1].t0) i++;
    const S = plan.shots[i];
    let c = plan.fight ? (this._fightBlade(plan, t) || fightCamera(plan.fight, t, this.portrait)) : this._shot(plan, S, t);
    // Noen klipp er raske panoreringer i stedet for harde klipp.
    if (!plan.fight && S.whip && i > 0 && t < S.t0 + 0.24) {
      const p = this._shot(plan, plan.shots[i - 1], S.t0);
      const k = ease(span(t, S.t0, S.t0 + 0.24));
      c = { eye: c.eye.map((v, q) => lerp(p.eye[q], v, k)), at: c.at.map((v, q) => lerp(p.at[q], v, k)), fov: lerp(p.fov, c.fov, k), roll: c.roll * k };
    }
    // Risting ved smell
    let sx = 0;
    let sy = 0;
    for (const h of plan.hits) {
      const d = t - h.t;
      const dur = h.dur || 0.45;
      if (!h.amp || d < 0 || d > dur) continue;
      const a = h.amp * 0.09 * (1 - d / dur);
      sx += a * sin(d * 71 + 1);
      sy += a * sin(d * 83);
    }
    // Håndholdt: ørsmå bevegelser
    sx += 0.012 * sin(t * 1.3) + 0.008 * sin(t * 2.9);
    sy += 0.01 * sin(t * 1.7 + 1);
    c.at = [c.at[0] + sx, c.at[1] + sy, c.at[2]];
    c.eye = [c.eye[0] + sx * 0.5, Math.max(0.35 + floodAt(plan, t), c.eye[1] + sy * 0.5), c.eye[2]];
    return c;
  }

  /** Kameraet glir langs våpenet, fra hånden til tuppen. */
  _blade(plan, t, t0, t1, d = 1.6) {
    const a = this._actor(plan, plan.actors[0], t);
    const w = weaponAt(a.A, a.s);
    if (!w) return null;
    const k = easeInOutSine(span(t, t0 + 0.25, t1 - 0.2));
    const at = [0, 1, 2].map((i) => lerp(w.hand[i], w.tip[i], lerp(0.02, 0.86, k)));
    return { eye: [at[0] + lerp(0.5, -0.25, k), at[1] + 0.22, at[2] + d * lerp(0.95, 1.15, k)], at: [at[0], at[1] - 0.06, at[2]], fov: 0.66, roll: lerp(0.04, -0.03, k) };
  }

  _shot(plan, S, t) {
    if (S.type === 'blade') { const b = this._blade(plan, t, S.t0, S.t1); if (b) return b; }
    if (S.type === 'view') {
      // Utsikt: en rolig kjøring gjennom stedet mens fortelleren snakker.
      const [e0, e1, a0, a1, fov] = S.view;
      const k = easeInOutSine(span(t, S.t0, S.t1)) * 0.9 + 0.05;
      const q = (a, b) => a.map((v, i) => lerp(v, b[i], k));
      return { eye: q(e0, e1), at: q(a0, a1), fov: (fov || 0.8) * (this.portrait ? 1.25 : 1), roll: 0 };
    }
    const P = this.portrait;
    const asp = this.w / this.h;
    const A0 = plan.actors[S.who || 0] || plan.actors[0];
    // Kameraet følger figuren når verden tar ham med seg.
    const R = ride(plan, A0, t);
    const A = { ...A0, x: A0.x + R.dx, z: A0.z + R.dz * 0.4 };
    const lift = Math.max(0, R.dy);
    const big = (id) => buildActor((this.cast.find((c) => c.id === id) || this.cast[0]).look3d).scale;
    const K0 = big(A0.id);
    const KX = Math.max(...plan.actors.map((q) => big(q.id)));
    const others = plan.actors.filter((q) => q !== A0).map((q) => ({ x: q.x + ride(plan, q, t).dx }));
    const B = plan.dialog && ['close', 'medium'].includes(S.type) ? null : others[0];
    let fov = 0.72;
    let x0;
    let x1;
    let y0 = 0;
    let y1 = 2.3;
    let z = A.z;
    const o = S.o;
    const tall = o ? (o.T.h + o.T.y) * o.k * (o.event?.type === 'grow' && t > o.event.t ? 1.5 : 1) : 0;
    const wide = o ? o.T.w * o.k : 0;
    switch (S.type) {
      case 'close': x0 = A.x - 0.75; x1 = A.x + 0.75; y0 = 0.95; y1 = 2.3; fov = 0.6; break;
      case 'float': x0 = A.x - 1; x1 = A.x + 1; y0 = 0.3; y1 = 2.25; break;
      case 'ride': x0 = Math.min(A.x, ...others.map((q) => q.x)) - 1.35; x1 = Math.max(A.x, ...others.map((q) => q.x)) + 1.35; y1 = 2.7; break;
      case 'group': x0 = Math.min(A.x, ...others.map((q) => q.x)) - 0.75; x1 = Math.max(A.x, ...others.map((q) => q.x)) + 0.75; y1 = 2.35; break;
      case 'profile': x0 = A.x - 0.85; x1 = A.x + 0.85; y0 = 0.6; y1 = 2.35; break;
      case 'back': x0 = A.x - 0.9; x1 = A.x + 0.9; y0 = 0.7; y1 = 2.5; break;
      case 'hands': x0 = A.x - 0.7; x1 = A.x + 0.7; y0 = 0.3; y1 = 1.35; fov = 0.6; break;
      case 'low': case 'full': case 'top': x0 = A.x - 1; x1 = A.x + 1; y0 = -0.05; y1 = 2.4; break;
      case 'medium': x0 = A.x - 1.05; x1 = A.x + (B ? B.x - A.x + 1 : 1.05); y0 = P ? 0.1 : 0.35; y1 = 2.35; break;
      case 'thing': x0 = o.x - wide / 2 - 0.1; x1 = o.x + wide / 2 + 0.1; y0 = 0; y1 = Math.max(1.8, tall + 0.1); z = o.z; break;
      case 'intro': case 'duo': case 'all': default: {
        x0 = A.x - 0.8; x1 = A.x + 0.8; y0 = -0.05;
        if (S.type === 'all') for (const q of plan.things) if (q.at < S.t1 - 0.3 && q.out > S.t1) { x0 = Math.min(x0, q.x - (q.T.w * q.k) / 2); x1 = Math.max(x1, q.x + (q.T.w * q.k) / 2); y1 = Math.max(y1, (q.T.h + q.T.y) * q.k + 0.1); }
        if (o) { x0 = Math.min(x0, o.x - wide / 2); x1 = Math.max(x1, o.x + wide / 2); y1 = Math.max(y1, tall + 0.15); z = P && others.length ? A.z : (A.z + o.z) / 2; }
        for (const q of others) { x0 = Math.min(x0, q.x - 0.7); x1 = Math.max(x1, q.x + 0.7); }
      }
    }
    if (o?.event?.type === 'split' && t > o.event.t && S.type !== 'close' && S.type !== 'medium') { x0 = Math.min(x0, o.x - wide * 0.85); x1 = Math.max(x1, o.x + wide * 0.85); }
    if (['close', 'medium', 'float', 'profile', 'back', 'hands', 'low', 'full', 'top'].includes(S.type)) { y0 *= K0; y1 *= K0; x0 = A.x - (A.x - x0) * K0; x1 = A.x + (x1 - A.x) * K0; } else if (S.type !== 'thing') { y1 = Math.max(y1, 2.35 * KX); x0 -= (KX - 1) * 0.6; x1 += (KX - 1) * 0.6; }
    if (S.type !== 'thing') { y0 += lift * (S.type === 'close' ? 1 : 0.45); y1 += lift * (S.type === 'close' ? 1 : 0.85); }
    const u = easeInOutSine(span(t, S.t0, S.t1));
    const h = y1 - y0;
    const w = x1 - x0;
    const T = Math.tan(fov / 2);
    // Plass til teksten nederst (og tittelen øverst i stående format).
    const fill = P ? (S.type === 'close' ? 0.5 : 0.6) : S.type === 'close' ? 0.82 : 0.76;
    let d = Math.max(h / 2 / T / fill, w / 2 / (T * asp) / 0.93);
    if (S.type === 'intro') d *= lerp(1.7, 1.02, easeOutCubic(span(t, S.t0, S.t0 + 1.5)));
    else d *= lerp(1.06, 1.06 * S.push, u);
    const az = S.az + S.orbit * (u - 0.5) * 2;
    const el = S.type === 'intro' ? lerp(0.5, 0.12, easeOutCubic(span(t, S.t0, S.t0 + 1.5))) : S.el;
    // Nærbilde av en ting: se litt bort fra figuren, så den ikke blir stående halvt inne i bildet.
    const off = S.type === 'thing' && !P ? Math.sign(o.x - A.x) * wide * 0.22 : 0;
    const at = [(x0 + x1) / 2 + off, (y0 + y1) / 2 - (P ? h * 0.1 : h * 0.1), z];
    // Følg en ting som skytes opp
    if (o?.event?.type === 'launch' && t > o.event.t + 0.45 && S.type !== 'close') at[1] += Math.min(3.2, (t - o.event.t - 0.45) ** 2 * 2.4);
    const eye = [at[0] + sin(az) * cos(el) * d, Math.max(0.4 + floodAt(plan, t), at[1] + sin(el) * d), at[2] + cos(az) * cos(el) * d];
    if (plan.place === 'rowboat') { at[1] -= 0.36; eye[1] = Math.max(0.12, eye[1] - 0.36); }
    if (getWorld(plan.place, plan.time).indoor) eye[0] = clamp(eye[0], -8.4, 8.4);
    return { eye, at, fov, roll: S.roll };
  }

  // ---------------------------------------------------------------- ett bilde

  drawScene(ctx, idx, t) {
    const { r } = this;
    const plan = this.plan(idx);
    this._sc = this.tl.scenes[idx];
    const world = getWorld(plan.place, plan.time);
    r.m = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
    r.stack.length = 0;
    r.setCamera(this._camera(plan, t));
    r.points = [];
    // Stedet «island»: båten med passasjeren og sliren i vannet vises bare når de hører hjemme i fortellingen.
    const landed = (plan.actors || []).some((A) => this.cast.find((c) => c.id === A.id)?.look3d?.costume === 'ronin');
    const shot = plan.shots?.filter((s) => s.t0 <= t).pop();
    const ronin = plan.actors.find((A) => this.cast.find((c) => c.id === A.id)?.look3d?.costume === 'ronin');
    r.story = {
      boat: shot?.viewId === 5 && !plan.fight,
      saya: landed && !plan.actors.some((A) => A.wear.some((w) => w.id === 'backsword')),
      thrown: shot?.saya ? t - shot.t0 : 9,
      swords: Boolean(ronin),
    };
    drawWorld(r, world, t);

    this._flood = floodAt(plan, t);
    const ths = [];
    for (const o of plan.things) { const s = this._thing(o, t); if (s) ths.push([o, s]); }
    const acts = shot?.only && !plan.fight ? [] : plan.actors.map((A) => this._actor(plan, A, t));

    // Lys fra tingene (bål, vulkan, lyspære, eksplosjon)
    for (const [o, s] of ths) {
      const L = o.T.def.light;
      if (L && s.boom < 0.3) { const c = rgb(L[0]).map((v) => v / 255); r.points.push({ p: [s.x, s.y + o.T.h * 0.6 * s.k, s.z + 0.8], r: L[1], c, i: L[2] * (0.9 + 0.12 * sin(t * 13)) }); }
      if (s.ev === 'explode' && s.d > 0.15 && s.d < 1.2) r.points.push({ p: [s.x, 1.2, s.z + 0.6], r: 12, c: [1, 0.7, 0.3], i: 2.4 * (1.2 - s.d) });
      if (s.ev === 'burn' || s.o.active) r.points.push({ p: [s.x, 0.7, s.z + 1], r: 7, c: [1, 0.55, 0.2], i: 1 + 0.2 * sin(t * 17) });
    }

    for (const a of acts) { const w = weaponAt(a.A, a.s); if (w?.G.light) r.points.push({ p: w.tip, r: 4.5, c: w.G.light, i: 0.75 + 0.12 * sin(t * 11) }); }
    if (plan.fight) for (const e of plan.fight.ev) { const d = t - e.t; if (d >= 0 && d < 0.3 && ['clash', 'hit', 'finish', 'grind'].includes(e.type)) { const p = this._contact(plan, e); r.points.push({ p: [p[0], p[1], p[2] + 0.5], r: e.type === 'finish' ? 14 : 6, c: [1, 0.78, 0.5], i: (e.type === 'grind' ? 0.45 : 1.15) * (1 - d / 0.3) }); } }
    // Skygger
    if (plan.place !== 'space') {
      for (const a of acts) drawActor(r, a.A, a.s, { shadow: true });
      for (const [o, s] of ths) if (s.boom < 0.6) this._drawThing(o, s, t, true);
      r.applyShadows(world.indoor ? 0.74 : 0.64);
    } else {
      for (const a of acts) drawActor(r, a.A, a.s, { shadow: true });
      r.applyShadows(0.7);
    }
    // Figurene får litt ekstra lys, så ansiktene er lette å lese også om natten.
    const amb = r.light.amb;
    r.light.amb = amb.map((v) => v + (v < 0.5 ? 0.16 : 0.06));
    for (const a of acts) drawActor(r, a.A, a.s);
    r.light.amb = amb.map((v) => v + 0.05);
    for (const [o, s] of ths) if (s.boom < 4.5) this._drawThing(o, s, t, false);
    r.light.amb = amb;
    for (const [o, s] of ths) this._dots(o, s, t);
    this._touch(plan, acts, t);
    if (plan.fight) this._fightFx(plan, acts, t);
    for (const a of acts) if (a.s.chips) {
      // Fliser fra spikkingen
      const w = weaponAt(a.A, a.s);
      const n0 = Math.floor(t * 1.15);
      for (let i = 0; i < 9; i++) { const d = t - (n0 - Math.floor(i / 5)) / 1.15 - 0.16 - (i % 5) * 0.05; if (d < 0 || d > 0.8) continue; const h = hash01(n0 * 7 + i * 3); r.dot([lerp(w.hand[0], w.tip[0], 0.34) + (h - 0.6) * d * 1.2, lerp(w.hand[1], w.tip[1], 0.34) + 0.08 + d * 0.9 - 2.6 * d * d, lerp(w.hand[2], w.tip[2], 0.34) + 0.08 + d * (0.3 + h * 0.5)], 0.022 + 0.015 * h, [222, 184, 130], 1); }
    }
    this._emotes(plan, acts, t);
    drawWeather(r, world, t);

    // Lysglimt ved eksplosjon, og litt hvitt ved stedsbytte
    let flash = 0;
    for (const h of plan.hits) if (h.fx === 'explode') { const d = t - h.t - 0.2; if (d > -0.04 && d < 0.22) flash = Math.max(flash, 0.8 * (1 - Math.abs(d) / 0.22)); }
    if (plan.fight) for (const e of plan.fight.ev) if (e.type === 'finish') { const d = t - e.t; if (d > -0.02 && d < 0.16) flash = Math.max(flash, 0.55 * (1 - d / 0.16)); }
    // Dybde: kontaktskygger i hjørnene, og glød rundt det som lyser.
    r.occlude(world.indoor ? 0.5 : 0.55);
    r.bloom((world.T === 'night' || world.def.only) && !world.S.soft ? 0.55 : world.S.soft ? 0.16 : 0.28, (world.T === 'night' || world.def.only) && !world.S.soft ? 196 : 236);
    r.finish(this.levels, flash);
    this._present(ctx, plan, t);
    this._labels(ctx, ths, t);
    if (plan.measure) this._measure(ctx, plan, acts, t);
  }

  /** Bakgrunnen til miniatyrbildet: figuren i sjokk foran tingen i scenen, med plass til teksten. */
  drawThumb(ctx, idx) {
    const { r } = this;
    const plan = this.plan(idx);
    const P = this.portrait;
    const world = getWorld(plan.place, plan.time);
    const o = plan.things.find((x) => !['question', 'exclaim', 'book', 'clock', 'calendar'].includes(x.id)) || plan.things[0];
    r.m = new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]);
    r.setCamera(P ? { eye: [0.3, 1.5, 7.4], at: [0, 0.7, 0], fov: 0.72 } : { eye: [-1.1, 1.35, 4.5], at: [-1.2, 1.3, 0], fov: 0.66 });
    drawWorld(r, world, 1.3);
    const s = { x: P ? -0.5 : 0.15, y: 0, z: 0.7, yaw: P ? 0.15 : -0.12, p: [...poseOf('shock')], eyes: 'wide', mouth: 'D', side: 1 };
    const A = buildActor((this.cast.find((c) => c.id === plan.actors[0]?.id) || this.cast[0]).look3d);
    const th = o ? { x: P ? 1 : 1.25, y: o.T.y, z: P ? -1.6 : -1.7, k: Math.min(1.3, 3 / o.T.w, 3.2 / o.T.h), sx: 1, sy: 1, ry: -0.2 - (o.T.def.view || 0), rx: 0, rz: 0, spin: 0, boom: 0, o: {}, e: 9 } : null;
    drawActor(r, A, s, { shadow: true });
    if (th) this._drawThing(o, th, 1.2, true);
    r.applyShadows();
    r.light.amb = r.light.amb.map((v) => Math.max(v, 0.62));
    if (th) this._drawThing(o, th, 1.2, false);
    drawActor(r, A, s);
    if (th) this._dots(o, th, 1.2);
    r.occlude(0.5);
    r.bloom(0.35, 220);
    r.finish(72);
    this.img.data.set(r.rgba);
    this.g.putImageData(this.img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.canvas, 0, 0, this.w, this.h, 0, 0, this.W, this.H);
    ctx.imageSmoothingEnabled = true;
  }

  _present(ctx, plan, t) {
    const { W, H, w, h, r, g } = this;
    this.img.data.set(r.rgba);
    g.putImageData(this.img, 0, 0);
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;
    // Stedsbytte: bildet løser seg opp i store ruter i noen hundredels sekunder.
    const a = !plan.samePlace && plan.t0 > 0.5 ? 1 - span(t, plan.t0, plan.t0 + 0.2) : 0;
    const b = !plan.endsPlace || plan.outro ? 0 : span(t, plan.end - 0.16, plan.end);
    const m = Math.max(a, b);
    if (m > 0.05) {
      const q = Math.pow(2, Math.round(m * 4));
      const mw = Math.max(8, Math.round(w / q));
      const mh = Math.max(8, Math.round(h / q));
      if (!this._mos) { this._mos = this.createCanvas(w, h); this._mg = this._mos.getContext('2d'); }
      this._mg.imageSmoothingEnabled = true;
      this._mg.clearRect(0, 0, w, h);
      this._mg.drawImage(this.canvas, 0, 0, w, h, 0, 0, mw, mh);
      ctx.drawImage(this._mos, 0, 0, mw, mh, 0, 0, W, H);
    } else ctx.drawImage(this.canvas, 0, 0, w, h, 0, 0, W, H);
    ctx.imageSmoothingEnabled = true;
  }

  /** Partiklene til tingen, støv når den lander, ild, is, røyk og gnister. */
  _dots(o, s, t) {
    const { r } = this;
    const { T } = o;
    const c = cos(s.ry);
    const n = sin(s.ry);
    const local = (x, y, z, size, col, a) => {
      const k = s.k;
      r.dot([s.x + (x * c + z * n) * k, s.y + y * k, s.z + (-x * n + z * c) * k], size * k, col, a);
    };
    if (T.def.dots && s.boom < 0.05 && !s.split && s.k > 0.3 && s.ev !== 'freeze') T.def.dots(r, t, local);
    const W2 = (T.w / 2) * o.k;
    const burst = (d, n2, R, col, size, up = 1) => {
      if (d < 0 || d > 0.8) return;
      for (let i = 0; i < n2; i++) { const a = (i / n2) * TAU + hash01(i) * 0.4; const v = easeOutCubic(d / 0.8) * R * (0.6 + hash01(i * 3) * 0.6); r.dot([s.x + sin(a) * (W2 * 0.7 + v), 0.1 + up * hash01(i * 7) * v * 0.6, s.z + cos(a) * (W2 * 0.5 + v)], size * (1 - d), col, 0.9 * (1 - d / 0.8)); }
    };
    if (T.def.idle === 'drive' && s.boom < 0.1) for (let i = 0; i < 14; i++) { const q = t * 2.2 + i / 14; const k = q - Math.floor(q); local(-T.w * 0.48 - k * 1.3, 0.12 + k * 0.5 * hash01(i), (hash01(i * 3) - 0.5) * 1, 0.1 + k * 0.2, [226, 220, 208], 0.7 * (1 - k)); }
    if (o.enter === 'drop') burst(s.e - 0.34, 26, 1.3, [232, 226, 214], 0.3);
    if (o.enter === 'rise') for (let i = 0; i < 3; i++) burst(s.e - i * 0.2, 18, 0.9, [150, 112, 78], 0.2, 2);
    if (o.enter === 'pop') burst(s.e - 0.1, 14, 1, [255, 244, 170], 0.16, 2.5);
    if (s.ev === 'fire') {
      // Munningsild, kanonkule i bue, og nedslaget foran figurene
      const dir = Math.sign(o.x) || 1;
      const m = [o.x - dir * 1.25 * o.k, 1.2 * o.k, o.z];
      const hit = [o.x - dir * 2.3, 0.1, 0.1];
      const d = s.d;
      if (d < 0.2) for (let i = 0; i < 40; i++) { const q = hash01(i); const w = d / 0.2; r.dot([m[0] - dir * (q * 1.7 * (0.3 + w)), m[1] + (hash01(i * 3) - 0.5) * q * 0.9, m[2] + (hash01(i * 5) - 0.5) * q * 0.8], 0.34 * (1 - w * 0.7) * (1.2 - q), q < 0.4 ? [255, 250, 214] : [255, 176, 60], 1); }
      for (let i = 0; i < 26; i++) { const q = clamp(d / (0.9 + hash01(i))); if (q < 1) r.dot([m[0] - dir * (0.3 + easeOutCubic(q) * (0.6 + hash01(i * 3) * 1.6)), m[1] + (hash01(i * 5) - 0.4) * q * 1.6, m[2] + (hash01(i * 7) - 0.5) * q * 1.5], 0.3 + q * 0.5, [206, 204, 206], 0.62 * (1 - q)); }
      if (d < 0.26) { const w = d / 0.26; r.with(() => r.mesh(this._ball || (this._ball = model((b) => b.ball(0, 0, 0, 0.17, '#23252e', { n: 9, k: 6 }))), {}), lerp(m[0], hit[0], w), lerp(m[1], hit[1], w * w) + 0.25 * sin(w * Math.PI), lerp(m[2], hit[2], w)); }
      else if (d < 1.9) {
        const e = d - 0.26;
        for (let i = 0; i < 70; i++) {
          const a = hash01(i) * TAU;
          const v = 1 + hash01(i * 3) * 3.2;
          const y = 0.1 + (1.5 + hash01(i * 5) * 4.4) * e - 5 * e * e;
          if (y < 0) continue;
          const fire = i % 3 === 0 && e < 0.35;
          r.dot([hit[0] + sin(a) * v * e, y, hit[2] + cos(a) * v * e], fire ? 0.4 : 0.09 + hash01(i * 7) * 0.14, fire ? (e < 0.14 ? [255, 246, 200] : [255, 160, 50]) : i % 2 ? [92, 70, 50] : [64, 52, 44], 1);
        }
        for (let i = 0; i < 18; i++) { const a = (i / 18) * TAU; const q = clamp(e / 1.5); r.dot([hit[0] + sin(a) * (0.3 + q * 1.5), 0.3 + q * (0.5 + hash01(i) * 1.3), hit[2] + cos(a) * (0.3 + q)], 0.3 + q * 0.6, [150, 138, 126], 0.5 * (1 - q)); }
      }
    }
    if (s.ev === 'explode' && s.d > 0.18) {
      const d = s.d - 0.18;
      for (let i = 0; i < 70; i++) {
        const a = hash01(i) * TAU;
        const e = hash01(i * 3) * 1.5;
        const v = (1.2 + hash01(i * 5) * 4) * easeOutCubic(clamp(d / 1.1));
        const q = clamp(d / (0.7 + hash01(i * 7) * 0.8));
        if (q >= 1) continue;
        r.dot([s.x + sin(a) * cos(e) * v, 1.1 + sin(e) * v * 0.9, s.z + cos(a) * cos(e) * v], (0.5 - q * 0.2) * (0.5 + hash01(i * 11)), q < 0.2 ? [255, 250, 214] : q < 0.45 ? [255, 190, 60] : q < 0.7 ? [240, 92, 36] : [92, 80, 84], 1 - q * 0.6);
      }
    }
    if (s.ev === 'burn' || s.o.active) {
      const top = s.o.active ? 0.3 : T.h;
      for (let i = 0; i < 46; i++) { const q = t * 1.3 + i / 46; const k = q - Math.floor(q); const x = (hash01(i * 3) - 0.5) * T.w * 0.8; local(x * (1 - k * 0.5), s.o.active ? -k * 1.6 : hash01(i * 7) * top * 0.6 + k * 1.2, (hash01(i * 5) - 0.2) * T.w * 0.5, 0.28 * (1 - k), k < 0.35 ? [255, 232, 120] : k < 0.7 ? [255, 140, 40] : [214, 60, 26], 0.95); }
    }
    if (s.frozen) for (let i = 0; i < 26; i++) { const a = hash01(i) * TAU; local(sin(a) * T.w * 0.5, hash01(i * 3) * T.h, cos(a) * T.w * 0.5, 0.07 + 0.05 * sin(t * 5 + i), [255, 255, 255], 0.95 * s.frozen); }
  }

  /** Der våpnene møtes i et treff (verdenskoordinater). Regnes ut én gang per treff. */
  _contact(plan, e) {
    if (e.p) return e.p;
    const F = plan.fight;
    const a = fightState(F, 0, e.t);
    const b = fightState(F, 1, e.t);
    const big = (F.scale[0] + F.scale[1]) / 2;
    if (e.type === 'slam') return (e.p = [e.x, 0.05, F.z]);
    if (e.type === 'skid') { const q = e.d ? b : a; return (e.p = [q.x, 0.05, q.z]); }
    if (e.type === 'band') { const q = e.d ? b : a; return (e.p = [q.x, 1.62 + q.y, q.z]); }
    if (e.type === 'hit') { const q = e.d ? b : a; const o = e.d ? a : b; return (e.p = [lerp(q.x, o.x, 0.25), 0.95 * big + q.y, q.z + 0.35]); }
    return (e.p = [(a.x + b.x) / 2, (e.type === 'grind' || e.type === 'clash' ? 1.15 : 1.35) * big + (a.y + b.y) / 2, F.z + 0.3]);
  }

  /** Spor etter våpnene, gnister, trykkbølger, sprekker i gulvet og støv. */
  _fightFx(plan, acts, t) {
    const { r } = this;
    const F = plan.fight;
    acts.slice(0, 2).forEach((act, i) => {
      // Sporet: våpenets plass de siste hundredelene. Synes bare når det går fort.
      const N = 9;
      const pts = [];
      for (let k = 0; k < N; k++) {
        const s = { p: new Array(POSE_N).fill(0), scale: 1, side: 1 };
        applyFight(F, i, t - k * 0.013, s, act.s.hold.id, mixFeel);
        const w = weaponAt(act.A, s);
        if (w) pts.push(w);
      }
      if (pts.length < N) return;
      const c = pts[0].G.trail || [226, 238, 255];
      for (let k = 0; k < N - 1; k++) {
        const v = Math.hypot(...[0, 1, 2].map((q) => pts[k].tip[q] - pts[k + 1].tip[q])) / 0.013;
        const a = clamp((v - 5) / 9) * 0.62 * (1 - k / (N - 1)) ** 1.3;
        if (a > 0.02) r.sheet([pts[k].tip, pts[k + 1].tip, pts[k + 1].mid, pts[k].mid], c, a);
      }
    });
    for (const e of F.ev) if (e.type === 'swallow') {
      const u = t - e.t;
      if (u > -1.9 && u < 0) { const k = 1 + u / 1.9; const f = sin(t * 26) * (k < 0.7 ? 1 : 0.3); const p = [e.x + (1 - k) * 4.4, 2.0 + 1.5 * (1 - k) ** 2 + 0.25 * sin(k * 9) * (1 - k), F.z - 1.2 * (1 - k)]; r.with(() => r.mesh(SWALLOW(), {}), ...p, 0.2, -1.45, 0.35 * sin(k * 7), 1, 1, 1); r.with(() => r.mesh(SWING(), {}), ...p, 0, -1.45, 0, 1, f, 1); }
    }
    for (const e of F.ev) {
      const d = t - e.t;
      if (d < 0 || d > 6) continue;
      const p = this._contact(plan, e);
      if (e.type === 'swallow') {
        // Svalen kom inn i en bue før hugget, og noen fjær daler ned etterpå
        for (let i = 0; i < 7; i++) { const w = Math.min(d, 2.6); r.dot([e.x + 0.35 * (hash01(i) - 0.5) + 0.22 * sin(w * 3 + i * 2) + w * 0.15, 2.0 + 0.3 * (hash01(i * 3) - 0.5) - w * (0.32 + 0.2 * hash01(i * 5)), F.z + 0.3 * (hash01(i * 7) - 0.5)], 0.035, i % 2 ? [40, 46, 66] : [238, 238, 240], 1); }
        continue;
      }
      if (e.type === 'band') {
        // Pannebåndet kuttes og flagrer ned i to biter
        for (const s of [-1, 1]) { const w = Math.min(d, 1.9); const y = Math.max(0.03, p[1] + 0.9 * w - 1.15 * w * w); const c = [p[0] + s * 0.5 * w + 0.12 * sin(w * 7 + s), y, p[2] + 0.1 + 0.25 * w]; const q = w * 5 * s; const u = [0.24 * cos(q), 0.09 * sin(q * 1.3), 0.14 * sin(q)]; r.sheet([[c[0] - u[0], c[1] - u[1], c[2] - u[2]], [c[0] + u[0], c[1] + u[1], c[2] + u[2]], [c[0] + u[0], c[1] + u[1] + 0.07, c[2] + u[2] + 0.03], [c[0] - u[0], c[1] - u[1] + 0.07, c[2] - u[2] + 0.03]], [196, 88, 48], 0.99); }
        continue;
      }
      const big = e.type === 'finish' ? 1.9 : e.type === 'hit' ? 1.2 : e.type === 'grind' ? 0.45 : 1;
      if (['clash', 'hit', 'finish', 'grind'].includes(e.type) && d < 0.8) {
        const n = e.type === 'grind' ? 12 : Math.round(34 * big);
        for (let q = 0; q < n; q++) {
          const s = e.t * 100 + q * 7;
          const a = hash01(s) * TAU;
          const u = (hash01(s + 1) - 0.3) * 1.5;
          const v = (2.2 + hash01(s + 2) * 5) * Math.sqrt(big);
          const life = 0.3 + hash01(s + 3) * 0.5;
          if (d > life) continue;
          const at = (w) => [p[0] + cos(a) * v * w, p[1] + u * v * 0.6 * w - 5.5 * w * w, p[2] + sin(a) * v * 0.6 * w];
          for (let k = 0; k < 4; k++) { const w = Math.max(0, d - k * 0.012); r.dot(at(w), 0.05 * (1 - d / life) + 0.014, k < 2 ? [255, 244, 196] : [255, 176, 70], 1 - k * 0.2); }
        }
        // Stjerneglimt i selve treffet
        if (d < 0.1 && e.type !== 'grind') for (let q = 0; q < 6; q++) { const a = (q / 6) * TAU + e.t * 9; const L = (0.5 + (q % 2) * 0.5) * big * (0.6 + d * 7); const w = 0.05 * big * (1 - d * 8); const R0 = r.cam.r; const U = r.cam.u; const V = (x, y) => [0, 1, 2].map((k) => p[k] + R0[k] * x + U[k] * y); r.sheet([V(cos(a) * L, sin(a) * L), V(-sin(a) * w, cos(a) * w), V(0, 0), V(sin(a) * w, -cos(a) * w)], [255, 250, 226], 0.95, true); }
      }
      if (['slam', 'finish', 'clash'].includes(e.type) && d < 0.6) {
        // Trykkbølge langs gulvet
        const k = easeOutCubic(d / 0.6);
        const R1 = (e.type === 'clash' ? 1.5 : 3.6) * k;
        const a = 0.5 * (1 - d / 0.6) * (e.type === 'clash' ? 0.45 : 1);
        for (let q = 0; q < 26; q++) { const a0 = (q / 26) * TAU; const a1 = ((q + 1) / 26) * TAU; const at = (w, rr) => [p[0] + sin(w) * rr, 0.05, p[2] + cos(w) * rr]; r.sheet([at(a0, R1), at(a1, R1), at(a1, R1 * 0.86), at(a0, R1 * 0.86)], [255, 238, 208], a); }
      }
      if (e.type === 'slam') {
        // Sprekker i gulvet, og steinbiter som spretter opp
        const g = easeOutCubic(clamp(d / 0.16));
        for (let q = 0; q < 9; q++) { let a = (q / 9) * TAU + hash01(q + e.t) * 0.5; let o = [p[0], 0.022, p[2]]; for (let k = 0; k < 3; k++) { const L = (0.34 + hash01(q * 3 + k) * 0.34) * g; const n2 = [o[0] + sin(a) * L, 0.022, o[2] + cos(a) * L]; const w = 0.05 * (1 - k / 3.4); const x = [cos(a) * w, 0, -sin(a) * w]; r.sheet([[o[0] + x[0], 0.022, o[2] + x[2]], [o[0] - x[0], 0.022, o[2] - x[2]], n2, n2], [16, 18, 26], 0.8 * (1 - span(d, 4, 6))); o = n2; a += (hash01(q * 5 + k) - 0.5) * 1.1; } }
        if (d < 1.1) for (let q = 0; q < 26; q++) { const a = hash01(q * 3) * TAU; const v = 1 + hash01(q * 5) * 2.4; const y = 0.05 + (2.2 + hash01(q * 7) * 3) * d - 5.5 * d * d; if (y > 0) r.dot([p[0] + sin(a) * v * d, y, p[2] + cos(a) * v * d], 0.07 + hash01(q) * 0.09, q % 3 ? [112, 120, 134] : [74, 80, 94], 1); }
      }
      if (['slam', 'skid', 'finish', 'hit'].includes(e.type) && d < 1.1) for (let q = 0; q < 24; q++) { const a = (q / 24) * TAU + hash01(q); const v = easeOutCubic(d / 1.1) * (0.8 + hash01(q * 3) * 1.4) * (e.type === 'hit' ? 0.5 : 1); r.dot([p[0] + sin(a) * v, 0.12 + hash01(q * 5) * 0.5 * d, p[2] + cos(a) * v * 0.7], 0.22 + d * 0.3, [176, 186, 200], 0.34 * (1 - d / 1.1)); }
    }
  }

  /** Det en ser på figuren av verden: vannet rundt ham, frostrøyk, svette, sprut, flammen på fakkelen. */
  _touch(plan, acts, t) {
    const { r } = this;
    if (this._flood > 0.01) {
      const m = this._sea || (this._sea = floodMesh());
      const cx = acts[0].s.x;
      for (const [y, a] of [[0, 0.95]]) r.with(() => r.mesh(m, { a }), Math.round(cx / 4) * 4, this._flood + y - 0.02 + 0.03 * sin(t * 1.7), 0);
      for (const { s } of acts) for (let i = 0; i < 16; i++) { const an = (i / 16) * TAU; const k = (t * 0.6 + (i % 2) * 0.5) % 1; r.dot([s.x + sin(an) * (0.62 + k * 0.7), this._flood + 0.03, s.z + cos(an) * (0.62 + k * 0.7)], 0.11 * (1 - k), [244, 252, 255], 0.9 * (1 - k)); }
    }
    for (const a of plan.acts) {
      const d = t - a.t;
      if (a.type === 'sweep' && d > 0 && d < 1.8) for (let i = 0; i < 60; i++) {
        const s = acts[i % acts.length].s;
        const k = (d * 1.5 + hash01(i)) % 1;
        const an = hash01(i * 3) * TAU;
        if (d > 0.4) r.dot([s.x + sin(an) * k * 1.9, 0.6 + sin(k * Math.PI) * (0.8 + hash01(i * 7) * 1.2), s.z + cos(an) * k * 1.5], 0.2 * (1 - k * 0.6), i % 3 ? [236, 249, 255] : [130, 200, 236], 1 - k * 0.5);
      }
      if (a.type === 'pull' && d > 0 && d < a.d + 0.4) for (let i = 0; i < 40; i++) { const k = (t * 0.9 + hash01(i)) % 1; const { s } = acts[0]; r.dot([lerp(s.x - 1 + hash01(i * 3) * 2, a.x, k * k), lerp(0.3 + hash01(i * 5) * 2, 1.3, k), lerp(0.6, a.z, k)], 0.09 * (1 - k), [214, 190, 255], 0.9); }
    }
    for (const { s } of acts) {
      const hx = s.x;
      const hy = s.y + 1.5;
      const f = [sin(s.yaw), cos(s.yaw)];
      if (plan.place === 'arctic') for (let i = 0; i < 7; i++) { const k = (t * 0.55 + i / 7) % 1; if (sin(t * 3.4) > -0.5) r.dot([hx + f[0] * (0.5 + k * 0.6), hy - 0.1 + k * 0.3, s.z + f[1] * (0.5 + k * 0.6)], 0.09 + k * 0.16, [244, 250, 255], 0.5 * (1 - k)); }
      if (['desert', 'volcano'].includes(plan.place)) for (let i = 0; i < 3; i++) { const k = (t * 0.8 + i / 3) % 1; const sd = i % 2 ? 1 : -1; r.dot([hx + sd * (0.42 + k * 0.28), hy + 0.3 + sin(k * Math.PI) * 0.16 - k * k * 0.7, s.z + 0.25], 0.085 * (1 - k * 0.4), [150, 214, 255], 1); }
      if (plan.place === 'underwater') for (let i = 0; i < 6; i++) { const k = (t * 0.5 + i / 6) % 1; r.dot([hx + f[0] * 0.5 + 0.12 * sin(k * 9 + i), hy + 0.1 + k * 1.7, s.z + f[1] * 0.5], 0.05 + k * 0.05, [222, 248, 255], 0.8 * (1 - k)); }
      for (const w of s.gear || []) if (w.id === 'torch') {
        const h = [s.x + (s.side || 1) * 0.5, s.y + 1.25, s.z + 0.3];
        r.points.push({ p: h, r: 5, c: [1, 0.6, 0.25], i: 0.9 + 0.15 * sin(t * 15) });
      }
    }
  }

  /** Utropstegn og spørsmålstegn over hodet på sterke ord. */
  _emotes(plan, acts, t) {
    const { r } = this;
    const w = this._word(plan, t);
    const sp = plan.dialog ? plan.actors.findIndex((x) => x.id === w?.who) : 0;
    // I en fortalt historie viser ansiktet følelsen; utropstegn i lufta hører til de muntre videoene.
    if (plan.dialog || !w || !acts[sp] || t - w.start > 0.9) return;
    let hit = null;
    for (let i = w.i; i >= Math.max(0, w.i - 2); i--) {
      const q = plan.words[i];
      if (t - q.start > 0.9) break;
      const s = q.text.toLowerCase();
      if (/^(suddenly|shocking\w*|boom|instantly|unbelievabl\w*|wait|stop\w*|never)\b/.test(s) || /!["”]?$/.test(s)) hit = ['exclaim', q.start];
      else if (!plan.dialog && /\?["”]?$/.test(s)) hit = ['question', q.start];
      if (hit) break;
    }
    if (!hit) return;
    const d = t - hit[1];
    const k = easeOutBack(clamp(d / 0.18)) * (1 - span(d, 0.7, 0.9)) * 0.32;
    if (k <= 0.01) return;
    const a = acts[sp].s;
    r.with(() => drawThing(r, getThing(hit[0]), t, { em: 0.5, nofog: true }), a.x - 0.62 * plan.actors[sp].side, a.y + 1.9, a.z + 0.2, 0, 0.3 * sin(t * 6), 0.16, k);
  }

  /** Navnelapper ved tingene, i full oppløsning. */
  /** Målestrek ved siden av figurene, fra bakken til issen, med høyden skrevet på. */
  _measure(ctx, plan, acts, t) {
    const u = Math.min(this.W, this.H);
    acts.forEach((a, i) => {
      const text = plan.measure[plan.actors[i].id];
      const k = easeOutCubic(span(t, plan.t0 + 0.35 + i * 0.45, plan.t0 + 1.2 + i * 0.45));
      if (!text || k <= 0) return;
      const K = (a.A.scale || 1) * a.s.scale;
      const x = a.s.x + (i % 2 ? 0.86 : -0.86) * K;
      const top = 0.5 * K + (0.92 + 0.52 * (K > 1 ? K ** -0.55 : 1)) * K;
      const P = (y) => { const q = this.r.project([x, y, a.s.z]); return [(q.x / this.w) * this.W, (q.y / this.h) * this.H, q.z]; };
      const p0 = P(0.02);
      const p1 = P(top * k);
      if (p0[2] < 0.5) return;
      ctx.save();
      ctx.lineCap = 'round';
      for (const [w, c] of [[u * 0.012, '#1d1420'], [u * 0.0055, '#ffd94a']]) {
        ctx.lineWidth = w;
        ctx.strokeStyle = c;
        ctx.beginPath();
        ctx.moveTo(p0[0], p0[1]);
        ctx.lineTo(p1[0], p1[1]);
        for (const q of [p0, p1]) { ctx.moveTo(q[0] - u * 0.022, q[1]); ctx.lineTo(q[0] + u * 0.022, q[1]); }
        ctx.stroke();
      }
      const size = Math.round(u * 0.052);
      ctx.font = `${size}px "SG Luckiest", "SG Montserrat Black", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.26;
      ctx.strokeStyle = '#1d1420';
      ctx.globalAlpha = k;
      const half = ctx.measureText(text.toUpperCase()).width / 2 + size * 0.4;
      const tx = clamp(p1[0], half, this.W - half);
      const ty = Math.max(size, p1[1] - u * 0.05);
      ctx.strokeText(text.toUpperCase(), tx, ty);
      ctx.fillStyle = '#ffd94a';
      ctx.fillText(text.toUpperCase(), tx, ty);
      ctx.restore();
    });
  }

  _labels(ctx, ths, t) {
    // Navnelapper på deler av en ting (for eksempel to sverd ved siden av hverandre)
    for (const [o, s] of ths) for (const [i, [x, y, z, text]] of (o.T.def.tags || []).entries()) {
      const k = easeOutBack(clamp((s.e - 0.5 - i * 0.35) / 0.25));
      if (k <= 0.01) continue;
      const q = this.r.project([s.x + x * s.k * cos(s.ry || 0), s.y + y * s.k, s.z + z * s.k - x * s.k * sin(s.ry || 0)]);
      if (q.z < 0.5) continue;
      const u = Math.min(this.W, this.H);
      const size = Math.round(clamp((u * 0.3) / q.z, u * 0.04, u * 0.052) * k);
      ctx.save();
      ctx.font = `${size}px "SG Luckiest", "SG Montserrat Black", sans-serif`;
      ctx.textAlign = i % 2 ? 'left' : 'right';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.26;
      ctx.strokeStyle = '#1d1420';
      const X = (q.x / this.w) * this.W + (i % 2 ? -1 : 1) * size * 1.2;
      const Y = (q.y / this.h) * this.H;
      ctx.strokeText(text.toUpperCase(), X, Y);
      ctx.fillStyle = '#ffd94a';
      ctx.fillText(text.toUpperCase(), X, Y);
      ctx.restore();
    }
    for (const [o, s] of ths) {
      if (!o.label || s.boom > 0.1 || t > o.out) continue;
      const k = easeOutBack(clamp((s.e - 0.35) / 0.25));
      if (k <= 0.01) continue;
      const q = this.r.project([s.x, s.y + o.T.h * s.k + 0.22, s.z]);
      if (q.z < 0.5) continue;
      const u = Math.min(this.W, this.H);
      const size = Math.round(clamp((u * 0.36) / q.z, u * 0.04, u * 0.075) * k);
      const text = o.label.toUpperCase();
      ctx.save();
      ctx.font = `${size}px "SG Luckiest", "SG Montserrat Black", sans-serif`;
      const half = ctx.measureText(text).width / 2 + size * 0.2;
      ctx.translate(clamp((q.x / this.w) * this.W, half, this.W - half), clamp((q.y / this.h) * this.H, u * 0.09, this.H * 0.7));
      ctx.rotate(0.02 * sin(t * 2.4) - 0.03);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = size * 0.26;
      ctx.strokeStyle = '#1d1420';
      ctx.strokeText(text, 0, 0);
      ctx.fillStyle = '#ffd94a';
      ctx.fillText(text, 0, 0);
      ctx.restore();
    }
  }
}

/** Vannflaten som dekker bakken etter bølgen. */
const floodMesh = () => model((b) => { const m = { c: '#3f9fd8', tex: tex('water'), a: 0.8 }; for (let x = -14; x < 14; x += 2) for (let z = -14; z < 10; z += 2) b.quad([x * 2, 0, z * 2 + 4], [x * 2 + 4, 0, z * 2 + 4], [x * 2 + 4, 0, z * 2], [x * 2, 0, z * 2], { ...m, ds: true }, 4, 4); });

let swallowM = null;
const SWALLOW = () => (swallowM = swallowM || model((b) => b.ball(0, 0, 0, 0.1, '#26304e', { n: 8, k: 5, sz: 2.1, sy: 0.85 }).ball(0, -0.025, 0.04, 0.085, '#efe9df', { n: 8, k: 5, sz: 1.8, sy: 0.75 }).ball(0, 0.02, 0.2, 0.075, '#26304e', { n: 7, k: 5 }).ball(0, -0.02, 0.235, 0.045, '#a4452e', { n: 6, k: 4 }).cone(0, 0, 0.26, 0.018, 0.06, '#1a1a1e', 4).tri([-0.03, 0, -0.16], [0.03, 0, -0.16], [0.13, 0, -0.5], { c: '#1d2540', ds: true }).tri([-0.03, 0, -0.16], [0.03, 0, -0.16], [-0.13, 0, -0.5], { c: '#1d2540', ds: true })));
let swingM = null;
const SWING = () => (swingM = swingM || model((b) => { for (const s of [-1, 1]) b.tri([s * 0.06, 0, 0.1], [s * 0.06, 0, -0.1], [s * 0.36, 0.16, 0.02], { c: '#26304e', ds: true }).tri([s * 0.36, 0.16, 0.02], [s * 0.06, 0, -0.1], [s * 0.62, 0.2, -0.22], { c: '#1d2540', ds: true }); }));
const discMesh = () => model((b) => b.at(0, 0, 0, (q) => q.lathe([[1, 0], [0, 0.0001]], 22, { c: '#ffffff', ds: true, em: 1 }), { rx: Math.PI / 2 }));

/** Regien for hver scene (til musikken): det samme som bildet bruker, pluss scenens valg i `stage`. */
export function polyPlans(tl) {
  const s = Object.create(PolyStage.prototype);
  s.tl = tl;
  s.seed = tl.seed ?? hashString(tl.title || 'storygen');
  s.portrait = tl.format === 'shorts';
  s.plans = new Map();
  s.setCartoon(null);
  return tl.scenes.map((_, i) => ({ ...s.plan(i), stage: s.stages[i] }));
}

/** Lydeffektene til en hel tidslinje (brukes av lydmiksen på serveren, uten å tegne noe). */
export function polySfx(tl) {
  const s = Object.create(PolyStage.prototype);
  s.tl = tl;
  s.seed = tl.seed ?? hashString(tl.title || 'storygen');
  s.portrait = tl.format === 'shorts';
  s.plans = new Map();
  s.setCartoon(null);
  return s.sfx();
}

/** Tegner bare figuren (til forhåndsvisning i menyer og til miniatyrbildet). */
export function drawPortrait3d(createCanvas, look, { w = 160, h = 160, pose = 'open', eyes = 'open', mouth = 'C', yaw = 0.3, close = false, t = 0, scale = 1 } = {}) {
  const r = new R3D(w, h);
  r.setCamera(close ? { eye: [0, 1.75, 3.2], at: [0, 1.55, 0], fov: 0.62 } : { eye: [0, 1.5, 5.2], at: [0, 1.2, 0], fov: 0.56 });
  r.light.amb = [0.62, 0.62, 0.66];
  r.rgba.fill(0);
  r.z.fill(0);
  drawActor(r, buildActor(look), { x: 0, y: 0, z: 0, yaw, p: [...poseOf(pose)], eyes, mouth, side: 1, scale, roll: 0.02 * sin(t) });
  const c = createCanvas(w, h);
  const g = c.getContext('2d');
  const im = g.createImageData(w, h);
  im.data.set(r.rgba);
  g.putImageData(im, 0, 0);
  return c;
}

/** Tegner bare en ting (til valgmenyen). */
export function drawThingIcon(createCanvas, id, { w = 96, h = 96, t = 0.8, custom = null } = {}) {
  const r = new R3D(w, h);
  const T = getThing(id, custom);
  const m = Math.max(T.w, (T.h + T.y) * 1.05, 1.8);
  r.setCamera({ eye: [m * 0.5, m * 0.95, m * 1.75], at: [0, (T.h + T.y) / 2, 0], fov: 0.74 });
  r.light.amb = [0.62, 0.62, 0.66];
  r.rgba.fill(0);
  r.z.fill(0);
  r.push();
  r.move(0, T.y, 0, 0, T.def.view ? -T.def.view * 0.5 : 0.2);
  drawThing(r, T, t);
  const m4 = r.m;
  if (T.def.dots) T.def.dots(r, t, (x, y, z, s, c, a) => r.dot(apply(m4, x, y, z), s, c, a));
  r.pop();
  const c = createCanvas(w, h);
  const g = c.getContext('2d');
  const im = g.createImageData(w, h);
  im.data.set(r.rgba);
  g.putImageData(im, 0, 0);
  return c;
}
