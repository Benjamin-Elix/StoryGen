// Tegner én tegnefilmfigur: vektortegning med tykk strek, enkel skyggelegging (cel shading)
// og litt «levende» strek (håndtegnet preg). Samme kode i nettleseren og på serveren.
//
// Koordinater: origo midt mellom føttene på bakken, y nedover, 1 enhet ≈ høyden på en voksen figur.
// Posituren (leddene, ansiktet) regnes ut i anim.js; her tegnes den bare.
import { hash01, clamp, lerp } from '../rng.js';
import { normalizeLook } from './data.js';

export const INK = '#1d1a22';

export const SKIN = { pale: '#fde3cf', light: '#f6caa5', tan: '#dca274', brown: '#ad7149', dark: '#704529', grey: '#b8c2cc', green: '#a2d06c', blue: '#90b7f4' };
export const HAIR = { black: '#2b2424', brown: '#6f4427', blonde: '#f1c45b', red: '#c64f27', grey: '#a6a6ac', white: '#f2f2f2', blue: '#4c79d7', pink: '#f190b6' };
export const CLOTH = {
  red: '#d83b3b',
  blue: '#3170d8',
  green: '#3f9d51',
  yellow: '#f3c331',
  purple: '#7f4ccb',
  orange: '#ef8a26',
  brown: '#8c5b37',
  black: '#35343b',
  white: '#f2f2ee',
  grey: '#8f969d',
  gold: '#e2b13d',
  teal: '#1d9f9a',
  pink: '#ec70a7',
  navy: '#273b73',
  maroon: '#7c2535',
  olive: '#707e30',
};
const STEEL = '#b4bdc7';
const GOLD = '#e8b93f';
const DENIM = '#46679c';
const SHADOW = 'rgba(48,22,78,0.2)';
const MOUTH = '#5b1f27';
const TONGUE = '#e8737d';

// ------------------------------------------------------------------ farger

const rgbCache = new Map();
function rgb(hex) {
  let v = rgbCache.get(hex);
  if (!v) {
    const h = hex.replace('#', '');
    v = [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
    rgbCache.set(hex, v);
  }
  return v;
}
const mixCache = new Map();
export function mix(a, b, k) {
  const key = `${a}${b}${k}`;
  let out = mixCache.get(key);
  if (!out) {
    const A = rgb(a);
    const B = rgb(b);
    out = `#${A.map((v, i) => Math.round(v + (B[i] - v) * k).toString(16).padStart(2, '0')).join('')}`;
    mixCache.set(key, out);
  }
  return out;
}
export const shade = (c, k = 0.25) => mix(c, '#2a1840', k);
export const tint = (c, k = 0.35) => mix(c, '#ffffff', k);

// ------------------------------------------------------------------ mål

/** Kroppens mål (i figur-enheter) ut fra utseendet. */
export function metrics(look) {
  let headR = 0.19;
  let shW = 0.29;
  let hipW = 0.25;
  let torsoH = 0.29;
  let legL = 0.275;
  let upArm = 0.15;
  let foreArm = 0.14;
  let limb = 0.056;
  let hand = 0.044;
  let belly = 0;
  switch (look.body) {
    case 'slim':
      shW = 0.25;
      hipW = 0.21;
      limb = 0.047;
      break;
    case 'heavy':
      shW = 0.34;
      hipW = 0.33;
      limb = 0.066;
      hand = 0.048;
      belly = 0.05;
      break;
    case 'short':
      legL = 0.22;
      torsoH = 0.26;
      shW = 0.31;
      hipW = 0.29;
      limb = 0.06;
      break;
    case 'tall':
      legL = 0.33;
      torsoH = 0.32;
      headR = 0.18;
      upArm = 0.165;
      foreArm = 0.155;
      break;
    default:
      break;
  }
  if (look.age === 'child') {
    headR = 0.215;
    shW *= 0.84;
    hipW *= 0.84;
    torsoH *= 0.78;
    legL *= 0.74;
    upArm *= 0.78;
    foreArm *= 0.78;
    limb *= 0.88;
    hand *= 0.88;
    belly *= 0.5;
  }
  const ankle = 0.035;
  const hipY = -(ankle + legL);
  const shY = hipY - torsoH;
  const headY = shY - headR * 0.86;
  return {
    headR,
    shW,
    hipW,
    torsoH,
    legL,
    thigh: legL * 0.51,
    shin: legL * 0.49,
    upArm,
    foreArm,
    limb,
    hand,
    belly,
    ankle,
    hipY,
    shY,
    headY,
    top: headY - headR,
  };
}

// Klær: ermer, bukser, sko, skjørt og detaljer.
const OUTFITS = {
  shirt: { sleeve: 'short', pants: 'denim', shoes: 'brown' },
  suit: { sleeve: 'long', pants: 'main', shoes: 'black' },
  sweater: { sleeve: 'long', pants: 'khaki', shoes: 'brown' },
  hoodie: { sleeve: 'long', pants: 'denim', shoes: 'white' },
  jacket: { sleeve: 'long', pants: 'dark', shoes: 'black' },
  dress: { sleeve: 'short', pants: 'skin', shoes: 'dark', skirt: 'knee' },
  armor: { sleeve: 'long', sleeveColor: STEEL, pants: 'steel', shoes: 'steel', torso: STEEL, gloves: STEEL, pauldron: true, skirt: 'hip' },
  chainmail: { sleeve: 'long', sleeveColor: '#9aa3ad', pants: 'brown', shoes: 'brown', torso: '#9aa3ad', skirt: 'thigh' },
  toga: { sleeve: 'none', pants: 'skin', shoes: 'sandal', torso: '#f3ead2', skirt: 'knee' },
  tunic: { sleeve: 'long', pants: 'brown', shoes: 'brown', skirt: 'thigh' },
  robe: { sleeve: 'wide', pants: 'none', shoes: 'brown', skirt: 'ankle' },
  'royal-robe': { sleeve: 'wide', pants: 'none', shoes: 'black', skirt: 'ankle' },
  peasant: { sleeve: 'short', pants: 'brown', shoes: 'brown', skirt: 'thigh' },
  uniform: { sleeve: 'long', pants: 'main', shoes: 'black' },
  'lab-coat': { sleeve: 'long', sleeveColor: '#f4f6f8', pants: 'grey', shoes: 'black', torso: '#f4f6f8', skirt: 'knee', open: true },
  spacesuit: { sleeve: 'long', sleeveColor: '#eef1f4', pants: 'white', shoes: 'grey', torso: '#eef1f4', gloves: '#eef1f4', bulky: true },
  kimono: { sleeve: 'wide', pants: 'none', shoes: 'sandal', skirt: 'ankle' },
  viking: { sleeve: 'long', pants: 'brown', shoes: 'brown', skirt: 'thigh' },
  'pirate-coat': { sleeve: 'long', pants: 'dark', shoes: 'black', skirt: 'knee', open: true },
  prisoner: { sleeve: 'short', pants: 'stripes', shoes: 'black' },
  scrubs: { sleeve: 'short', pants: 'main', shoes: 'white' },
  overalls: { sleeve: 'short', pants: 'denim', shoes: 'brown' },
};

// Utseende → ferdig utregnede farger og mål (huskes per utseende).
const prepCache = new Map();
export function prepareLook(lookIn) {
  const key = JSON.stringify(lookIn || {});
  let P = prepCache.get(key);
  if (P) return P;
  const look = normalizeLook(lookIn);
  const m = metrics(look);
  const o = OUTFITS[look.outfit] || OUTFITS.shirt;
  const main = CLOTH[look.color] || CLOTH.blue;
  const skin = SKIN[look.skin] || SKIN.light;
  const hair = HAIR[look.hairColor] || HAIR.brown;
  const pantsMap = {
    main: shade(main, 0.15),
    denim: DENIM,
    khaki: '#b49a6a',
    dark: '#3b3d45',
    brown: '#6b4a31',
    grey: '#70767e',
    white: '#e7eaee',
    steel: '#8e98a3',
    stripes: '#e9e9e4',
    skin,
    none: skin,
  };
  const shoeMap = { brown: '#5a3a22', black: '#26252b', white: '#eef0f2', grey: '#7d848c', steel: '#7f8994', dark: shade(main, 0.5), sandal: '#8a5a33' };
  let torso = o.torso || main;
  if (look.outfit === 'prisoner' && look.color !== 'orange') torso = '#f0f0ea';
  if (look.outfit === 'prisoner' && look.color === 'orange') torso = CLOTH.orange;
  const c = {
    skin,
    skinDark: shade(skin, 0.18),
    hair,
    hairDark: shade(hair, 0.3),
    brow: look.hairColor === 'white' || look.hairColor === 'grey' ? '#8d8d93' : look.hairColor === 'blonde' ? '#b3863a' : shade(hair, 0.25),
    main,
    torso,
    sleeve: o.sleeveColor || (o.sleeve === 'none' ? skin : look.outfit === 'overalls' ? main : torso),
    pants: pantsMap[o.pants] || DENIM,
    shoes: shoeMap[o.shoes] || '#5a3a22',
    gloves: o.gloves || null,
  };
  if (look.outfit === 'prisoner' && look.color === 'orange') c.pants = CLOTH.orange;
  // Ansiktstrekk som varierer litt fra figur til figur.
  const h = hash01(key.length * 131 + key.charCodeAt(key.length >> 1) * 7);
  const nose = look.skin === 'grey' ? 'none' : ['button', 'round', 'round', 'long'][Math.floor(h * 4)];
  P = { look, m, o, c, nose, id: key };
  if (prepCache.size > 200) prepCache.clear();
  prepCache.set(key, P);
  return P;
}

// ------------------------------------------------------------------ hjelpere

/** Myk lukket kurve gjennom punktene (Catmull-Rom). Starter ikke ny sti. */
function curve(g, pts, closed = true) {
  const n = pts.length;
  if (n < 2) return;
  g.moveTo(pts[0][0], pts[0][1]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const p0 = pts[(i - 1 + n) % n];
    const p1 = pts[i];
    const p2 = pts[(i + 1) % n];
    const p3 = pts[(i + 2) % n];
    const q0 = !closed && i === 0 ? p1 : p0;
    const q3 = !closed && i === n - 2 ? p2 : p3;
    g.bezierCurveTo(p1[0] + (p2[0] - q0[0]) / 6, p1[1] + (p2[1] - q0[1]) / 6, p2[0] - (q3[0] - p1[0]) / 6, p2[1] - (q3[1] - p1[1]) / 6, p2[0], p2[1]);
  }
  if (closed) g.closePath();
}

function ell(g, x, y, rx, ry, rot = 0) {
  g.moveTo(x + rx * Math.cos(rot), y + rx * Math.sin(rot));
  g.ellipse(x, y, Math.max(1e-4, rx), Math.max(1e-4, ry), rot, 0, Math.PI * 2);
}

function rr(g, x, y, w, h, r) {
  const q = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  g.moveTo(x + q, y);
  g.lineTo(x + w - q, y);
  g.quadraticCurveTo(x + w, y, x + w, y + q);
  g.lineTo(x + w, y + h - q);
  g.quadraticCurveTo(x + w, y + h, x + w - q, y + h);
  g.lineTo(x + q, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - q);
  g.lineTo(x, y + q);
  g.quadraticCurveTo(x, y, x + q, y);
  g.closePath();
}

/** Punkt på hodets omriss (vinkel a: 0 = høyre, π/2 = ned). */
function headPt(shape, r, a, k = 1) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  let x;
  let y;
  switch (shape) {
    case 'oval':
      x = 0.88 * r * c * (s > 0 ? 1 - 0.1 * s : 1);
      y = 1.08 * r * s;
      break;
    case 'square': {
      const n = 3.4;
      x = 1.0 * r * Math.sign(c) * Math.pow(Math.abs(c), 2 / n);
      y = 0.98 * r * Math.sign(s) * Math.pow(Math.abs(s), 2 / n);
      break;
    }
    case 'egg':
      x = r * c * (0.94 + 0.13 * s);
      y = r * s * (s > 0 ? 1.02 : 0.98);
      break;
    default:
      x = r * c * (s > 0 ? 1 - 0.07 * s : 1.0);
      y = r * s * 0.98;
  }
  return [x * k, y * k];
}

// ------------------------------------------------------------------ tegning

/**
 * Tegner figuren.
 * @param g      canvas-kontekst
 * @param prep   prepareLook(look)
 * @param pose   positur fra anim.js
 * @param o      { x, y, scale, line (strektykkelse i piksler), boil (0–1), alpha }
 */
export function drawToon(g, prep, pose, o) {
  const p = new Painter(g, prep, pose, o);
  p.draw();
}

// Hvor langt fra hånden fartssporet går (figur-enheter).
const TRAIL_LEN = { sword: 0.42, spear: 0.62, axe: 0.36, hammer: 0.36, pickaxe: 0.36, staff: 0.58, flag: 0.58, torch: 0.3, wrench: 0.22 };

const popOut = (u) => {
  const c1 = 1.7;
  const v = u - 1;
  return 1 + (c1 + 1) * v * v * v + c1 * v * v;
};

class Painter {
  constructor(g, P, pose, o) {
    this.g = g;
    this.P = P;
    this.m = P.m;
    this.c = P.c;
    this.look = P.look;
    this.p = pose;
    this.s = o.scale;
    this.lw = (o.line || 3) / o.scale;
    this.bo = (o.boil ?? 1) * 0.0026;
    this.key = (pose.boilKey | 0) * 7919;
    this.o = o;
  }

  // Liten, stabil «skjelving» i streken som byttes noen ganger i sekundet (håndtegnet preg).
  j(i) {
    if (!this.bo) return 0;
    return (hash01(this.key + i * 104729) - 0.5) * 2 * this.bo;
  }

  jit(pts, base) {
    if (!this.bo) return pts;
    return pts.map((q, i) => [q[0] + this.j(base + i * 2), q[1] + this.j(base + i * 2 + 1)]);
  }

  ink(w = 1) {
    this.g.lineWidth = this.lw * w;
    this.g.strokeStyle = INK;
    this.g.stroke();
  }

  fill(color) {
    this.g.fillStyle = color;
    this.g.fill();
  }

  /** Fyll + strek. */
  fs(color, w = 1) {
    this.fill(color);
    this.ink(w);
  }

  /** Skygge på siden bort fra lyset (lyset kommer oppe fra venstre). trace(g) tegner formen uten beginPath. */
  crescent(trace, dx, dy, color = SHADOW) {
    const g = this.g;
    g.save();
    g.beginPath();
    trace(g);
    g.clip();
    g.beginPath();
    g.rect(-3, -3, 6, 6);
    g.save();
    g.translate(-dx, -dy);
    trace(g);
    g.restore();
    g.fillStyle = color;
    g.fill('evenodd');
    g.restore();
  }

  draw() {
    const { g, p, m } = this;
    g.save();
    if (this.o.alpha !== undefined && this.o.alpha < 1) g.globalAlpha *= this.o.alpha;
    g.translate(this.o.x, this.o.y);
    g.scale(this.s, this.s);
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.translate(p.x || 0, -(p.y || 0));
    // Vingling, knockback og fall: hele figuren roterer rundt føttene.
    if (p.rot) g.rotate(p.rot);
    // Klem/strekk (hopp og landing) skjer rundt føttene.
    if ((p.sx ?? 1) !== 1 || (p.sy ?? 1) !== 1) g.scale(p.sx ?? 1, p.sy ?? 1);
    const f = clamp(p.face || 0, -1, 1);
    const near = f > 0.25 ? 'L' : f < -0.25 ? 'R' : null;
    const far = near === 'L' ? 'R' : near === 'R' ? 'L' : null;
    const front = p.front || {};
    const late = []; // armer som tegnes over hodet (hånd foran ansiktet)
    // Overkroppen lener seg fra hoftene; beina står igjen på bakken.
    const upper = (fn) => {
      g.save();
      if (p.lean) {
        g.translate(0, m.hipY);
        g.rotate(p.lean);
        g.translate(0, -m.hipY);
      }
      fn();
      g.restore();
    };
    if (this.o.only) {
      // Bare armene (hender oppå et bord tegnes på nytt over bordplaten).
      upper(() => {
        for (const side of this.o.only) this.arm(side);
      });
      g.restore();
      return;
    }

    upper(() => {
      this.headLayer('back');
      if (far && !front[far]) this.arm(far);
    });
    this.legs();
    upper(() => {
      this.torso();
      for (const side of ['L', 'R']) {
        if (side === far && !front[far]) continue;
        if (front[side] === 'face') late.push(side);
        else this.arm(side);
      }
      this.headLayer('front');
      for (const side of late) this.arm(side);
      this.offhandShield();
    });
    g.restore();
  }

  // ------------------------------------------------------------------ kropp

  legs() {
    const { g, p, m, c } = this;
    const covered = this.P.o.pants === 'none';
    const lean = p.lean || 0;
    for (const side of ['L', 'R']) {
      const L = p.legs[side];
      const s = side === 'L' ? -1 : 1;
      // Hofteleddet følger overkroppen når den lener seg.
      const hx = s * m.hipW * 0.27 * Math.cos(lean);
      const hy = m.hipY + s * m.hipW * 0.27 * Math.sin(lean);
      const kx = L.kx + this.j(40 + s);
      const ky = L.ky;
      const ax = L.ax;
      const ay = L.ay;
      const w = m.limb * 1.12;
      if (!covered) {
        g.beginPath();
        g.moveTo(hx, hy);
        g.lineTo(kx, ky);
        g.lineTo(ax, ay);
        g.lineWidth = w + this.lw * 2;
        g.strokeStyle = INK;
        g.stroke();
        g.lineWidth = w;
        g.strokeStyle = c.pants;
        g.stroke();
        if (this.P.o.pants === 'stripes') {
          g.save();
          g.lineWidth = w * 0.98;
          g.strokeStyle = '#2b2b30';
          g.setLineDash([w * 0.45, w * 0.45]);
          g.stroke();
          g.restore();
        }
      }
      this.shoe(ax, ay, s);
    }
  }

  shoe(x, y, s) {
    const { g, p, c } = this;
    const f = p.face || 0;
    const dir = Math.abs(f) > 0.25 ? Math.sign(f) : s * 0.5;
    const len = 0.062;
    const cx = x + dir * 0.022;
    const cy = y + 0.012;
    g.beginPath();
    ell(g, cx, cy, len, 0.03, 0);
    this.fs(c.shoes);
    if (this.P.o.shoes === 'sandal') {
      g.beginPath();
      g.moveTo(cx - len * 0.5, cy - 0.02);
      g.lineTo(cx + len * 0.4, cy - 0.02);
      this.ink(0.7);
    }
  }

  /** Overkroppen (og skjørt/kappe), med klesdetaljer og skygge. */
  torsoPts() {
    const { m, p } = this;
    const o = this.P.o;
    const sh = m.shY - (p.shoulder || 0);
    const hip = m.hipY;
    const w1 = m.shW * (o.bulky ? 1.1 : 1);
    const w2 = m.hipW + m.belly;
    let bottom = hip + 0.03;
    let flare = 0;
    if (o.skirt === 'hip') bottom = hip + 0.05;
    if (o.skirt === 'thigh') {
      bottom = hip + m.thigh * 0.6;
      flare = 0.02;
    }
    if (o.skirt === 'knee') {
      bottom = hip + m.thigh * 1.08;
      flare = 0.05;
    }
    if (o.skirt === 'ankle') {
      bottom = -m.ankle - 0.012;
      flare = 0.07;
    }
    const mid = lerp(sh, hip, 0.55);
    const pts = [
      [-w1 / 2, sh + 0.035],
      [-w1 * 0.28, sh - 0.006],
      [0, sh - 0.012],
      [w1 * 0.28, sh - 0.006],
      [w1 / 2, sh + 0.035],
      [w1 / 2 + m.belly * 0.55, mid],
      [w2 / 2 + flare, bottom - 0.005],
      [0, bottom + 0.006],
      [-(w2 / 2 + flare), bottom - 0.005],
      [-(w1 / 2 + m.belly * 0.55), mid],
    ];
    return { pts: this.jit(pts, 100), sh, hip, bottom, w1, w2, mid };
  }

  torso() {
    const { g, m, c, look, p } = this;
    // Hals
    const sh = m.shY - (p.shoulder || 0);
    g.beginPath();
    rr(g, -0.045, sh - 0.075, 0.09, 0.09, 0.02);
    this.fs(c.skinDark, 0.9);
    const T = this.torsoPts();
    const trace = (gg) => curve(gg, T.pts, true);
    g.beginPath();
    trace(g);
    this.fill(c.torso);
    g.save();
    g.beginPath();
    trace(g);
    g.clip();
    this.outfitDetail(T);
    g.restore();
    this.crescent(trace, 0.045, 0.025);
    g.beginPath();
    trace(g);
    this.ink();
    // Skulderplater på rustning
    if (this.P.o.pauldron) {
      for (const s of [-1, 1]) {
        g.beginPath();
        ell(g, s * (T.w1 / 2 - 0.01), T.sh + 0.03, 0.065, 0.05, s * 0.3);
        this.fs(STEEL);
        g.beginPath();
        g.moveTo(s * (T.w1 / 2 - 0.06), T.sh + 0.05);
        g.quadraticCurveTo(s * (T.w1 / 2), T.sh + 0.075, s * (T.w1 / 2 + 0.05), T.sh + 0.045);
        this.ink(0.6);
      }
    }
    void look;
  }

  outfitDetail(T) {
    const { g, c, look } = this;
    const main = c.main;
    const { sh, hip, bottom, w1, w2 } = T;
    const cx = (this.p.face || 0) * 0.02;
    const line = (pts, w = 0.7, color = null) => {
      g.beginPath();
      curve(g, pts, false);
      if (color) {
        g.lineWidth = this.lw * w;
        g.strokeStyle = color;
        g.stroke();
      } else this.ink(w);
    };
    const belt = (y, color = '#5b3b22', buckle = GOLD) => {
      g.beginPath();
      g.rect(-0.4, y - 0.018, 0.8, 0.036);
      this.fs(color, 0.7);
      g.beginPath();
      rr(g, cx - 0.026, y - 0.024, 0.052, 0.048, 0.008);
      this.fs(buckle, 0.7);
    };
    const neck = (color = this.c.skin, depth = 0.05) => {
      g.beginPath();
      g.moveTo(cx - 0.05, sh - 0.02);
      g.quadraticCurveTo(cx, sh + depth * 1.6, cx + 0.05, sh - 0.02);
      g.closePath();
      this.fs(color, 0.7);
    };
    const vneck = (color, depth = 0.11, w = 0.06) => {
      g.beginPath();
      g.moveTo(cx - w, sh - 0.02);
      g.lineTo(cx, sh + depth);
      g.lineTo(cx + w, sh - 0.02);
      g.closePath();
      this.fs(color, 0.7);
    };
    const buttons = (n, x, y0, y1, color = GOLD, r = 0.011) => {
      for (let i = 0; i < n; i++) {
        g.beginPath();
        ell(g, x, lerp(y0, y1, n === 1 ? 0.5 : i / (n - 1)), r, r);
        this.fs(color, 0.5);
      }
    };
    switch (look.outfit) {
      case 'shirt':
        neck(this.c.skin, 0.035);
        break;
      case 'suit':
        vneck('#f5f5f2', 0.16, 0.07);
        g.beginPath();
        g.moveTo(cx - 0.016, sh + 0.02);
        g.lineTo(cx + 0.016, sh + 0.02);
        g.lineTo(cx + 0.022, sh + 0.13);
        g.lineTo(cx, sh + 0.16);
        g.lineTo(cx - 0.022, sh + 0.13);
        g.closePath();
        this.fs(look.color === 'red' || look.color === 'maroon' ? CLOTH.navy : '#c8283a', 0.6);
        line([
          [cx - 0.075, sh - 0.01],
          [cx - 0.03, sh + 0.17],
        ]);
        line([
          [cx + 0.075, sh - 0.01],
          [cx + 0.03, sh + 0.17],
        ]);
        buttons(2, cx + 0.035, sh + 0.2, sh + 0.25, shade(main, 0.4));
        break;
      case 'sweater':
        neck(this.c.skin, 0.03);
        line(
          [
            [cx - 0.06, sh + 0.0],
            [cx, sh + 0.06],
            [cx + 0.06, sh + 0.0],
          ],
          0.6,
        );
        line(
          [
            [-0.3, hip - 0.0],
            [0.3, hip - 0.0],
          ],
          0.6,
        );
        for (let x = -0.12; x <= 0.12; x += 0.06) {
          line(
            [
              [x, sh + 0.09],
              [x + 0.03, sh + 0.12],
              [x + 0.06, sh + 0.09],
            ],
            0.5,
            shade(main, 0.35),
          );
        }
        break;
      case 'hoodie':
        g.beginPath();
        g.moveTo(cx - 0.11, sh - 0.01);
        g.quadraticCurveTo(cx, sh + 0.1, cx + 0.11, sh - 0.01);
        g.quadraticCurveTo(cx, sh + 0.035, cx - 0.11, sh - 0.01);
        this.fs(shade(main, 0.2), 0.7);
        line([
          [cx - 0.03, sh + 0.04],
          [cx - 0.035, sh + 0.12],
        ]);
        line([
          [cx + 0.03, sh + 0.04],
          [cx + 0.035, sh + 0.12],
        ]);
        g.beginPath();
        rr(g, cx - 0.085, lerp(sh, hip, 0.62), 0.17, 0.075, 0.02);
        this.fs(shade(main, 0.08), 0.7);
        break;
      case 'jacket':
        neck('#e9e6dc', 0.05);
        line(
          [
            [cx, sh + 0.04],
            [cx, bottom],
          ],
          0.7,
        );
        line([
          [cx - 0.07, sh - 0.01],
          [cx - 0.02, sh + 0.08],
        ]);
        line([
          [cx + 0.07, sh - 0.01],
          [cx + 0.02, sh + 0.08],
        ]);
        g.beginPath();
        g.rect(cx - 0.12, lerp(sh, hip, 0.62), 0.07, 0.035);
        g.rect(cx + 0.05, lerp(sh, hip, 0.62), 0.07, 0.035);
        this.ink(0.55);
        break;
      case 'dress':
        neck(this.c.skin, 0.06);
        belt(lerp(sh, hip, 0.62), shade(main, 0.3), shade(main, 0.3));
        for (const x of [-0.07, 0.07]) {
          line(
            [
              [x, hip],
              [x * 1.6, bottom],
            ],
            0.5,
            shade(main, 0.25),
          );
        }
        break;
      case 'armor': {
        // Våpenkjortel i hovedfargen over stålet
        const tw = w1 * 0.36;
        g.beginPath();
        g.moveTo(cx - tw, sh - 0.02);
        g.lineTo(cx + tw, sh - 0.02);
        g.lineTo(cx + tw * 1.05, bottom + 0.02);
        g.lineTo(cx - tw * 1.05, bottom + 0.02);
        g.closePath();
        this.fs(main, 0.8);
        const emb = look.color === 'gold' || look.color === 'yellow' ? '#2b2b33' : GOLD;
        g.beginPath();
        g.rect(cx - 0.012, sh + 0.04, 0.024, 0.12);
        g.rect(cx - 0.05, sh + 0.075, 0.1, 0.024);
        this.fs(emb, 0.5);
        belt(hip - 0.01);
        for (const s of [-1, 1]) {
          line(
            [
              [s * (tw + 0.03), sh + 0.05],
              [s * (tw + 0.035), hip - 0.03],
            ],
            0.5,
          );
        }
        g.beginPath();
        ell(g, -w1 * 0.3, sh + 0.06, 0.03, 0.07, -0.3);
        g.fillStyle = 'rgba(255,255,255,0.35)';
        g.fill();
        break;
      }
      case 'chainmail':
        g.save();
        g.strokeStyle = shade('#9aa3ad', 0.35);
        g.lineWidth = this.lw * 0.45;
        for (let y = sh; y < bottom + 0.02; y += 0.026) {
          for (let x = -0.22; x < 0.22; x += 0.03) {
            g.beginPath();
            g.arc(x + ((Math.round(y / 0.026) % 2) * 0.015), y, 0.011, 0.2, Math.PI - 0.2);
            g.stroke();
          }
        }
        g.restore();
        belt(hip - 0.01);
        break;
      case 'toga':
        g.beginPath();
        g.moveTo(-w1 * 0.5, sh + 0.02);
        g.lineTo(-w1 * 0.2, sh - 0.01);
        g.lineTo(w2 * 0.55, hip + 0.02);
        g.lineTo(w2 * 0.35, hip + 0.07);
        g.closePath();
        this.fs(main, 0.7);
        for (const k of [0.25, 0.5, 0.75]) {
          line(
            [
              [-w1 * 0.45 + k * 0.1, sh + 0.08 + k * 0.05],
              [lerp(-0.1, 0.12, k), lerp(hip, bottom, 0.8)],
            ],
            0.45,
            shade('#f3ead2', 0.3),
          );
        }
        break;
      case 'tunic':
        vneck(this.c.skin, 0.07, 0.035);
        belt(hip - 0.01, '#4a3020', '#c9a04a');
        break;
      case 'robe':
        vneck(shade(main, 0.3), 0.12, 0.055);
        g.beginPath();
        g.moveTo(-0.3, hip - 0.02);
        g.quadraticCurveTo(0, hip + 0.01, 0.3, hip - 0.02);
        g.lineWidth = this.lw * 2.2;
        g.strokeStyle = '#c7a35a';
        g.stroke();
        line(
          [
            [cx + 0.02, hip],
            [cx + 0.03, hip + 0.1],
          ],
          1.6,
          '#c7a35a',
        );
        break;
      case 'royal-robe': {
        g.beginPath();
        g.rect(cx - 0.035, sh, 0.07, bottom - sh + 0.02);
        this.fs(GOLD, 0.6);
        // Hermelinskrage
        g.beginPath();
        g.moveTo(-w1 * 0.62, sh + 0.06);
        g.quadraticCurveTo(0, sh + 0.16, w1 * 0.62, sh + 0.06);
        g.lineTo(w1 * 0.62, sh - 0.03);
        g.quadraticCurveTo(0, sh + 0.02, -w1 * 0.62, sh - 0.03);
        g.closePath();
        this.fs('#f7f5ef', 0.8);
        for (let k = -2; k <= 2; k++) {
          g.beginPath();
          ell(g, k * 0.055, sh + 0.05 + Math.abs(k) * -0.008, 0.008, 0.014);
          this.fill('#26252b');
        }
        belt(hip - 0.01, GOLD, '#c0392b');
        break;
      }
      case 'peasant':
        neck(this.c.skin, 0.04);
        g.beginPath();
        g.rect(-0.1, lerp(sh, hip, 0.55), 0.06, 0.055);
        this.fs(shade(main, 0.25), 0.5);
        g.save();
        g.setLineDash([0.01, 0.008]);
        g.beginPath();
        g.rect(-0.093, lerp(sh, hip, 0.55) + 0.007, 0.046, 0.041);
        this.ink(0.35);
        g.restore();
        g.beginPath();
        g.moveTo(-0.3, hip - 0.01);
        g.lineTo(0.3, hip - 0.01);
        g.lineWidth = this.lw * 2;
        g.strokeStyle = '#a3814f';
        g.stroke();
        break;
      case 'uniform':
        neck(shade(main, 0.25), 0.04);
        buttons(4, cx, sh + 0.05, hip - 0.05);
        belt(hip - 0.02, '#3b2a1d');
        g.beginPath();
        g.rect(-w1 * 0.36, sh + 0.06, 0.07, 0.045);
        g.rect(w1 * 0.36 - 0.07, sh + 0.06, 0.07, 0.045);
        this.ink(0.5);
        for (const s of [-1, 1]) {
          g.beginPath();
          rr(g, s * w1 * 0.5 - 0.04, sh + 0.008, 0.08, 0.025, 0.01);
          this.fs(GOLD, 0.5);
        }
        break;
      case 'lab-coat':
        g.beginPath();
        g.moveTo(cx - 0.06, sh - 0.02);
        g.lineTo(cx + 0.06, sh - 0.02);
        g.lineTo(cx + 0.03, bottom + 0.02);
        g.lineTo(cx - 0.03, bottom + 0.02);
        g.closePath();
        this.fs(main, 0.7);
        line([
          [cx - 0.075, sh - 0.01],
          [cx - 0.032, sh + 0.16],
          [cx - 0.03, bottom],
        ]);
        line([
          [cx + 0.075, sh - 0.01],
          [cx + 0.032, sh + 0.16],
          [cx + 0.03, bottom],
        ]);
        g.beginPath();
        g.rect(cx + 0.06, sh + 0.08, 0.06, 0.05);
        this.ink(0.5);
        g.beginPath();
        g.moveTo(cx + 0.075, sh + 0.08);
        g.lineTo(cx + 0.075, sh + 0.055);
        g.lineWidth = this.lw * 0.9;
        g.strokeStyle = '#2f6fd6';
        g.stroke();
        break;
      case 'spacesuit':
        g.beginPath();
        rr(g, cx - 0.065, sh + 0.06, 0.13, 0.09, 0.015);
        this.fs('#d9dee4', 0.6);
        [CLOTH.red, CLOTH.green, CLOTH.yellow].forEach((col, i) => {
          g.beginPath();
          ell(g, cx - 0.035 + i * 0.035, sh + 0.105, 0.011, 0.011);
          this.fs(col, 0.4);
        });
        g.beginPath();
        g.rect(-0.4, sh - 0.01, 0.8, 0.035);
        this.fs(main, 0.6);
        belt(hip - 0.01, '#9aa3ad', main);
        break;
      case 'kimono':
        g.beginPath();
        g.moveTo(cx - 0.07, sh - 0.02);
        g.lineTo(cx + 0.03, sh + 0.17);
        g.lineTo(cx + 0.07, sh - 0.02);
        g.closePath();
        this.fs('#f4f1e8', 0.6);
        line([
          [cx + 0.075, sh - 0.01],
          [cx - 0.02, sh + 0.18],
        ]);
        g.beginPath();
        g.rect(-0.4, lerp(sh, hip, 0.55), 0.8, 0.075);
        this.fs(look.color === 'red' ? GOLD : '#c8283a', 0.7);
        break;
      case 'viking': {
        neck(this.c.skin, 0.04);
        for (const s of [-1, 1]) {
          const pts = [];
          pts.push([s * w1 * 0.52, sh + 0.02]);
          pts.push([s * 0.05, sh - 0.01]);
          for (let y = sh + 0.03; y < hip + 0.02; y += 0.03) pts.push([s * (0.06 + (Math.round(y * 100) % 2 ? 0.015 : 0)), y]);
          pts.push([s * w2 * 0.55, hip + 0.02]);
          g.beginPath();
          g.moveTo(pts[0][0], pts[0][1]);
          for (const q of pts.slice(1)) g.lineTo(q[0], q[1]);
          g.closePath();
          this.fs('#7a5534', 0.7);
        }
        belt(hip - 0.01, '#3e2a1a', '#b9b9b9');
        break;
      }
      case 'pirate-coat':
        g.beginPath();
        g.moveTo(cx - 0.065, sh - 0.02);
        g.lineTo(cx + 0.065, sh - 0.02);
        g.lineTo(cx + 0.04, bottom + 0.02);
        g.lineTo(cx - 0.04, bottom + 0.02);
        g.closePath();
        this.fs('#f2efe6', 0.7);
        for (let k = 0; k < 3; k++) {
          line(
            [
              [cx - 0.03, sh + 0.02 + k * 0.03],
              [cx, sh + 0.035 + k * 0.03],
              [cx + 0.03, sh + 0.02 + k * 0.03],
            ],
            0.45,
          );
        }
        buttons(3, cx - 0.085, sh + 0.06, hip - 0.04);
        buttons(3, cx + 0.085, sh + 0.06, hip - 0.04);
        g.beginPath();
        g.rect(-0.4, hip - 0.03, 0.8, 0.05);
        this.fs('#b3242f', 0.6);
        break;
      case 'prisoner':
        g.fillStyle = look.color === 'orange' ? shade(CLOTH.orange, 0.15) : '#2b2b30';
        for (let y = sh - 0.02; y < bottom + 0.05; y += 0.06) g.fillRect(-0.5, y, 1, 0.03);
        neck(this.c.skin, 0.03);
        break;
      case 'scrubs':
        vneck(this.c.skin, 0.08, 0.045);
        g.beginPath();
        g.rect(-w1 * 0.38, sh + 0.08, 0.07, 0.05);
        this.ink(0.5);
        break;
      case 'overalls': {
        neck(this.c.skin, 0.035);
        g.beginPath();
        g.moveTo(-w1 * 0.3, lerp(sh, hip, 0.3));
        g.lineTo(w1 * 0.3, lerp(sh, hip, 0.3));
        g.lineTo(w2 * 0.6, bottom + 0.05);
        g.lineTo(-w2 * 0.6, bottom + 0.05);
        g.closePath();
        this.fs(DENIM, 0.8);
        for (const s of [-1, 1]) {
          g.beginPath();
          g.moveTo(s * w1 * 0.28, lerp(sh, hip, 0.3));
          g.lineTo(s * w1 * 0.34, sh - 0.01);
          g.lineWidth = this.lw * 3.2;
          g.strokeStyle = INK;
          g.stroke();
          g.lineWidth = this.lw * 2;
          g.strokeStyle = DENIM;
          g.stroke();
          g.beginPath();
          ell(g, s * w1 * 0.26, lerp(sh, hip, 0.34), 0.012, 0.012);
          this.fs(GOLD, 0.5);
        }
        g.beginPath();
        g.rect(cx - 0.05, lerp(sh, hip, 0.45), 0.1, 0.06);
        this.ink(0.5);
        break;
      }
      default:
        neck(this.c.skin, 0.035);
    }
    void w2;
  }

  /** Armens ledd (skulder, albue, håndledd) i figur-enheter. */
  armGeo(side) {
    const { p, m } = this;
    const s = side === 'L' ? -1 : 1;
    const A = p.arms[side];
    const sx = s * (m.shW * (this.P.o.bulky ? 1.1 : 1) * 0.5 - 0.022);
    const sy = m.shY + 0.045 - (p.shoulder || 0);
    return { s, sx, sy, ex: A.ex + this.j(60 + s), ey: A.ey + this.j(62 + s), wx: A.wx, wy: A.wy, hand: A.hand || 'open', A };
  }

  arm(side) {
    const { g, m, c } = this;
    const a = this.armGeo(side);
    const o = this.P.o;
    // Gummislange-arm: en myk kurve som går gjennom albuen.
    const cx = 2 * a.ex - 0.5 * (a.sx + a.wx);
    const cy = 2 * a.ey - 0.5 * (a.sy + a.wy);
    const path = () => {
      g.beginPath();
      g.moveTo(a.sx, a.sy);
      g.quadraticCurveTo(cx, cy, a.wx, a.wy);
    };
    const w = m.limb * (o.bulky ? 1.25 : 1);
    const sleeveW = o.sleeve === 'wide' ? w * 1.55 : w * 1.12;
    path();
    g.lineWidth = w + this.lw * 2;
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = w;
    g.strokeStyle = o.sleeve === 'long' || o.sleeve === 'wide' ? c.sleeve : c.skin;
    g.stroke();
    if (o.sleeve === 'short' || o.sleeve === 'wide') {
      // Ermet dekker den øverste delen av armen.
      const u = o.sleeve === 'wide' ? 0.62 : 0.42;
      const q0x = a.sx;
      const q0y = a.sy;
      const q1x = lerp(a.sx, cx, u);
      const q1y = lerp(a.sy, cy, u);
      const bx = (1 - u) * (1 - u) * a.sx + 2 * (1 - u) * u * cx + u * u * a.wx;
      const by = (1 - u) * (1 - u) * a.sy + 2 * (1 - u) * u * cy + u * u * a.wy;
      g.beginPath();
      g.moveTo(q0x, q0y);
      g.quadraticCurveTo(q1x, q1y, bx, by);
      g.lineWidth = sleeveW + this.lw * 2;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = sleeveW;
      g.strokeStyle = o.sleeve === 'wide' ? c.torso : c.sleeve;
      g.stroke();
    }
    const ang = Math.atan2(a.wy - a.ey, a.wx - a.ex);
    const isProp = this.propSide() === side;
    // Fartsspor bak våpenet når det svinges.
    if (isProp && this.p.trail) this.trail(a, this.p.trail);
    // Rekvisitter bak hånden (f.eks. spydskaftet) tegnes før hånden.
    if (isProp) this.prop(a, ang, 'under');
    this.hand(a.wx, a.wy, ang, a.hand, a.s);
    if (isProp) this.prop(a, ang, 'over');
  }

  /** Hvit, halvgjennomsiktig «smøre» langs våpenets bane (tegnefilm-fartsspor). */
  trail(a, tr) {
    // Et halvmåneformet «sus» etter våpenspissen: tykkest ved våpenet, smalner av bakover.
    const { g } = this;
    const len = TRAIL_LEN[this.look.prop] || 0.36;
    let d = (tr.to - tr.from) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    if (Math.abs(d) < 0.08) return;
    const alpha = 0.9 * clamp(tr.fade ?? 1, 0, 1);
    if (alpha < 0.03) return;
    // Bare den siste delen av svingen synes (maks ~110°).
    const span = Math.sign(d) * Math.min(Math.abs(d), 1.9);
    const a1 = tr.from + d;
    const a0 = a1 - span;
    const N = 14;
    const outer = [];
    const inner = [];
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const ang = a0 + span * u;
      const w = Math.pow(u, 1.6) * 0.5;
      outer.push([Math.cos(ang) * len * 1.02, Math.sin(ang) * len * 1.02]);
      inner.push([Math.cos(ang) * len * (1.02 - w), Math.sin(ang) * len * (1.02 - w)]);
    }
    g.save();
    g.translate(a.wx, a.wy);
    g.beginPath();
    outer.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    for (let i = inner.length - 1; i >= 0; i--) g.lineTo(inner[i][0], inner[i][1]);
    g.closePath();
    g.globalAlpha *= alpha;
    g.fillStyle = '#ffffff';
    g.fill();
    g.lineJoin = 'round';
    g.lineWidth = this.lw * 0.9;
    g.strokeStyle = INK;
    g.globalAlpha *= 0.75;
    g.beginPath();
    outer.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    // To korte fartsstreker innenfor.
    for (const k of [0.82, 0.68]) {
      g.beginPath();
      g.arc(0, 0, len * k, a0 + span * 0.45, a0 + span * 0.92, span < 0);
      g.stroke();
    }
    g.restore();
  }

  hand(x, y, ang, shape, s) {
    const { g, m, c } = this;
    const col = c.gloves || c.skin;
    const r = m.hand;
    if (shape === 'open') {
      g.beginPath();
      ell(g, x + Math.cos(ang) * r * 0.25, y + Math.sin(ang) * r * 0.25, r * 1.12, r * 0.92, ang);
      this.fs(col);
      // Tommel
      const ta = ang - s * 1.1;
      g.beginPath();
      ell(g, x + Math.cos(ta) * r * 0.85, y + Math.sin(ta) * r * 0.85, r * 0.42, r * 0.28, ta);
      this.fs(col, 0.8);
      return;
    }
    g.beginPath();
    ell(g, x, y, r, r * 0.95, ang);
    this.fs(col);
    if (shape === 'point') {
      const fx = x + Math.cos(ang) * r * 0.7;
      const fy = y + Math.sin(ang) * r * 0.7;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + Math.cos(ang) * r * 1.1, fy + Math.sin(ang) * r * 1.1);
      g.lineWidth = r * 0.62 + this.lw * 2;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = r * 0.62;
      g.strokeStyle = col;
      g.stroke();
    } else {
      // Knyttneve: fingerlinje
      g.beginPath();
      g.arc(x, y, r * 0.55, ang - 0.9, ang + 0.9);
      this.ink(0.55);
    }
  }

  // ------------------------------------------------------------------ rekvisitter

  propSide() {
    const prop = this.look.prop;
    if (!prop || prop === 'none' || prop === 'shield') return null;
    return this.p.propSide || 'R';
  }

  offhandShield() {
    if (this.look.prop !== 'shield') return;
    const side = (this.p.propSide || 'R') === 'R' ? 'L' : 'R';
    const a = this.armGeo(side);
    const { g } = this;
    const x = lerp(a.ex, a.wx, 0.55);
    const y = lerp(a.ey, a.wy, 0.55);
    const r = 0.12;
    g.beginPath();
    ell(g, x, y, r, r);
    this.fs(this.c.main, 1.1);
    g.beginPath();
    ell(g, x, y, r * 0.78, r * 0.78);
    this.ink(0.5);
    g.beginPath();
    g.moveTo(x - r * 0.75, y);
    g.lineTo(x + r * 0.75, y);
    g.moveTo(x, y - r * 0.75);
    g.lineTo(x, y + r * 0.75);
    g.lineWidth = this.lw * 2.4;
    g.strokeStyle = GOLD;
    g.stroke();
    g.beginPath();
    ell(g, x, y, r * 0.22, r * 0.22);
    this.fs('#c9ced4', 0.8);
  }

  prop(a, ang, layer) {
    const { g, p } = this;
    const prop = this.look.prop;
    const s = a.s;
    // Rekvisittens retning: litt på skrå ut fra hånden (som et grep), eller styrt av posituren.
    const base = p.propAngle ?? ang - s * 1.3;
    g.save();
    g.translate(a.wx, a.wy);
    g.rotate(base);
    // Lokalt: x-aksen peker langs rekvisitten («opp» fra hånden).
    const L = (w) => {
      this.ink(w);
    };
    const longStick = (len, back, color = '#8a5a33') => {
      g.beginPath();
      g.moveTo(-back, 0);
      g.lineTo(len, 0);
      g.lineWidth = 0.026 + this.lw * 2;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 0.026;
      g.strokeStyle = color;
      g.stroke();
    };
    const t = p.time || 0;
    switch (prop) {
      case 'sword':
        if (layer === 'under') break;
        g.beginPath();
        g.moveTo(0.04, -0.017);
        g.lineTo(0.36, -0.017);
        g.lineTo(0.4, 0);
        g.lineTo(0.36, 0.017);
        g.lineTo(0.04, 0.017);
        g.closePath();
        this.fs('#dfe5ea');
        g.beginPath();
        g.moveTo(0.06, 0);
        g.lineTo(0.34, 0);
        g.lineWidth = this.lw * 0.5;
        g.strokeStyle = '#9aa4ad';
        g.stroke();
        g.beginPath();
        rr(g, 0.025, -0.055, 0.026, 0.11, 0.01);
        this.fs(GOLD, 0.8);
        g.beginPath();
        ell(g, -0.045, 0, 0.02, 0.02);
        this.fs(GOLD, 0.7);
        break;
      case 'spear':
        if (layer === 'under') {
          longStick(0.55, 0.38);
          break;
        }
        g.beginPath();
        g.moveTo(0.53, -0.03);
        g.lineTo(0.66, 0);
        g.lineTo(0.53, 0.03);
        g.lineTo(0.5, 0);
        g.closePath();
        this.fs('#cfd6dc');
        break;
      case 'staff':
        if (layer === 'under') {
          longStick(0.5, 0.42, '#7a4f2c');
          break;
        }
        g.beginPath();
        ell(g, 0.53, 0, 0.045, 0.045);
        this.fs('#6fd3ff', 0.9);
        g.beginPath();
        ell(g, 0.52, -0.015, 0.012, 0.012);
        this.fill('rgba(255,255,255,0.8)');
        break;
      case 'flag': {
        if (layer === 'under') {
          longStick(0.6, 0.3, '#8a5a33');
          break;
        }
        const wv = Math.sin(t * 5) * 0.02;
        g.beginPath();
        g.moveTo(0.58, 0);
        g.bezierCurveTo(0.52, 0.06 + wv, 0.46, 0.1 - wv, 0.4, 0.2);
        g.lineTo(0.3, 0.17);
        g.bezierCurveTo(0.36, 0.08 + wv, 0.42, 0.04 - wv, 0.42, 0);
        g.closePath();
        this.fs(this.c.main);
        break;
      }
      case 'axe':
        if (layer === 'under') {
          longStick(0.3, 0.06);
          break;
        }
        g.beginPath();
        g.moveTo(0.22, 0);
        g.quadraticCurveTo(0.24, -0.1, 0.33, -0.12);
        g.quadraticCurveTo(0.3, -0.03, 0.33, 0.06);
        g.quadraticCurveTo(0.25, 0.04, 0.22, 0.02);
        g.closePath();
        this.fs('#cdd4da');
        break;
      case 'hammer':
        if (layer === 'under') {
          longStick(0.3, 0.06);
          break;
        }
        g.beginPath();
        rr(g, 0.25, -0.09, 0.1, 0.18, 0.02);
        this.fs('#8f979f');
        g.beginPath();
        g.rect(0.25, -0.09, 0.1, 0.03);
        this.fill('rgba(255,255,255,0.3)');
        break;
      case 'pickaxe':
        if (layer === 'under') {
          longStick(0.3, 0.06);
          break;
        }
        g.beginPath();
        g.moveTo(0.3, -0.16);
        g.quadraticCurveTo(0.36, 0, 0.3, 0.16);
        g.quadraticCurveTo(0.32, 0, 0.28, -0.16);
        g.closePath();
        this.fs('#9aa3ad');
        break;
      case 'bow':
        if (layer === 'under') break;
        g.beginPath();
        g.moveTo(0.0, -0.24);
        g.quadraticCurveTo(0.16, 0, 0.0, 0.24);
        g.lineWidth = 0.02 + this.lw * 2;
        g.strokeStyle = INK;
        g.stroke();
        g.lineWidth = 0.02;
        g.strokeStyle = '#8a5a33';
        g.stroke();
        g.beginPath();
        g.moveTo(0.0, -0.24);
        g.lineTo(-0.02, 0);
        g.lineTo(0.0, 0.24);
        g.lineWidth = this.lw * 0.5;
        g.strokeStyle = '#f2efe6';
        g.stroke();
        break;
      case 'torch': {
        if (layer === 'under') {
          longStick(0.2, 0.08, '#6b4529');
          break;
        }
        const fl = 1 + Math.sin(t * 13) * 0.12 + Math.sin(t * 7.3) * 0.08;
        g.beginPath();
        g.moveTo(0.19, -0.035);
        g.quadraticCurveTo(0.27 * fl, -0.06, 0.34 * fl, 0.0 + Math.sin(t * 9) * 0.015);
        g.quadraticCurveTo(0.27 * fl, 0.06, 0.19, 0.035);
        g.closePath();
        this.fs('#ffb52e', 0.8);
        g.beginPath();
        g.moveTo(0.2, -0.018);
        g.quadraticCurveTo(0.25 * fl, -0.025, 0.28 * fl, 0);
        g.quadraticCurveTo(0.25 * fl, 0.025, 0.2, 0.018);
        g.closePath();
        this.fill('#fff1a8');
        break;
      }
      case 'quill':
        if (layer === 'under') break;
        g.beginPath();
        g.moveTo(0.0, 0);
        g.quadraticCurveTo(0.12, -0.05, 0.22, -0.01);
        g.quadraticCurveTo(0.12, 0.03, 0.0, 0);
        this.fs('#f4f1e8', 0.7);
        break;
      case 'telescope':
        if (layer === 'under') break;
        g.beginPath();
        rr(g, -0.04, -0.025, 0.2, 0.05, 0.01);
        this.fs('#c9963f', 0.9);
        g.beginPath();
        rr(g, 0.15, -0.032, 0.09, 0.064, 0.012);
        this.fs('#b07f32', 0.9);
        break;
      case 'microphone':
        if (layer === 'under') break;
        g.beginPath();
        rr(g, -0.02, -0.016, 0.11, 0.032, 0.01);
        this.fs('#35343b', 0.8);
        g.beginPath();
        ell(g, 0.12, 0, 0.035, 0.035);
        this.fs('#9aa3ad', 0.8);
        break;
      case 'magnifier':
        if (layer === 'under') break;
        g.beginPath();
        g.moveTo(-0.02, 0);
        g.lineTo(0.1, 0);
        g.lineWidth = 0.022 + this.lw * 2;
        g.strokeStyle = INK;
        g.stroke();
        g.lineWidth = 0.022;
        g.strokeStyle = '#5a3a22';
        g.stroke();
        g.beginPath();
        ell(g, 0.17, 0, 0.07, 0.07);
        this.fs('rgba(190,230,255,0.55)', 1.1);
        g.beginPath();
        g.arc(0.17, 0, 0.045, -2.4, -1.4);
        g.lineWidth = this.lw * 0.8;
        g.strokeStyle = 'rgba(255,255,255,0.9)';
        g.stroke();
        break;
      case 'wrench':
        if (layer === 'under') break;
        g.beginPath();
        rr(g, -0.03, -0.017, 0.2, 0.034, 0.012);
        this.fs('#a9b1b9', 0.8);
        g.beginPath();
        g.moveTo(0.19, -0.045);
        g.arc(0.19, 0, 0.045, -Math.PI / 2, Math.PI / 2, true);
        g.lineTo(0.19, 0.045);
        g.lineTo(0.19, 0.016);
        g.lineTo(0.235, 0.016);
        g.lineTo(0.235, -0.016);
        g.lineTo(0.19, -0.016);
        g.closePath();
        this.fs('#a9b1b9', 0.8);
        break;
      default:
        if (layer === 'under') break;
        this.smallProp(prop, s, ang, base);
    }
    g.restore();
    void L;
  }

  /** Ting som holdes i hånden uten å peke ut fra den (bok, rull, pokal, lykt …). */
  smallProp(prop, s, ang, base) {
    const { g, p } = this;
    // Tilbake til «oppreist»: tegnes rett opp uansett armvinkel.
    g.rotate(-base);
    const t = p.time || 0;
    switch (prop) {
      case 'scroll':
        g.beginPath();
        rr(g, -0.07, -0.11, 0.14, 0.14, 0.01);
        this.fs('#f3e6c3', 0.8);
        g.beginPath();
        rr(g, -0.085, -0.13, 0.17, 0.035, 0.016);
        this.fs('#e5d3a3', 0.8);
        for (let k = 0; k < 3; k++) {
          g.beginPath();
          g.moveTo(-0.045, -0.07 + k * 0.03);
          g.lineTo(0.045, -0.07 + k * 0.03);
          this.ink(0.4);
        }
        break;
      case 'book':
        g.beginPath();
        rr(g, -0.075, -0.12, 0.15, 0.11, 0.012);
        this.fs(shade(this.c.main, 0.2), 0.9);
        g.beginPath();
        g.rect(-0.06, -0.025, 0.12, 0.012);
        this.fill('#f3efe2');
        break;
      case 'map':
        g.beginPath();
        rr(g, -0.1, -0.13, 0.2, 0.14, 0.008);
        this.fs('#efdcab', 0.8);
        g.beginPath();
        g.moveTo(-0.06, -0.04);
        g.bezierCurveTo(-0.02, -0.11, 0.02, -0.02, 0.05, -0.08);
        g.setLineDash?.([0.012, 0.01]);
        this.ink(0.5);
        g.setLineDash?.([]);
        g.beginPath();
        g.moveTo(0.04, -0.1);
        g.lineTo(0.07, -0.07);
        g.moveTo(0.07, -0.1);
        g.lineTo(0.04, -0.07);
        g.lineWidth = this.lw * 0.8;
        g.strokeStyle = '#c0392b';
        g.stroke();
        break;
      case 'goblet':
        g.beginPath();
        g.moveTo(-0.05, -0.13);
        g.quadraticCurveTo(-0.05, -0.05, 0, -0.04);
        g.quadraticCurveTo(0.05, -0.05, 0.05, -0.13);
        g.closePath();
        this.fs(GOLD, 0.8);
        g.beginPath();
        g.rect(-0.01, -0.045, 0.02, 0.05);
        this.fs(GOLD, 0.6);
        break;
      case 'coin-bag':
        g.beginPath();
        g.moveTo(-0.03, -0.02);
        g.bezierCurveTo(-0.12, 0.02, -0.1, 0.13, 0, 0.13);
        g.bezierCurveTo(0.1, 0.13, 0.12, 0.02, 0.03, -0.02);
        g.closePath();
        this.fs('#b48a52', 0.9);
        g.beginPath();
        ell(g, 0, 0.07, 0.03, 0.03);
        this.fs(GOLD, 0.6);
        break;
      case 'lantern': {
        g.beginPath();
        g.moveTo(0, -0.01);
        g.lineTo(0, 0.04);
        this.ink(0.8);
        const glow = 0.85 + 0.15 * Math.sin(t * 6);
        g.beginPath();
        rr(g, -0.05, 0.04, 0.1, 0.12, 0.015);
        this.fs(`rgba(255,${Math.round(196 * glow)},90,0.95)`, 0.9);
        g.beginPath();
        g.rect(-0.06, 0.035, 0.12, 0.02);
        g.rect(-0.06, 0.15, 0.12, 0.02);
        this.fs('#3a3a40', 0.6);
        break;
      }
      case 'flask':
        g.beginPath();
        g.moveTo(-0.018, -0.15);
        g.lineTo(-0.018, -0.09);
        g.quadraticCurveTo(-0.075, -0.06, -0.075, -0.02);
        g.quadraticCurveTo(-0.07, 0.02, 0, 0.02);
        g.quadraticCurveTo(0.07, 0.02, 0.075, -0.02);
        g.quadraticCurveTo(0.075, -0.06, 0.018, -0.09);
        g.lineTo(0.018, -0.15);
        g.closePath();
        this.fs('rgba(220,245,255,0.75)', 0.8);
        g.beginPath();
        g.moveTo(-0.065, -0.03);
        g.quadraticCurveTo(0, -0.045, 0.065, -0.03);
        g.quadraticCurveTo(0.06, 0.015, 0, 0.015);
        g.quadraticCurveTo(-0.06, 0.015, -0.065, -0.03);
        this.fill('#6fe36a');
        for (let k = 0; k < 2; k++) {
          const by = -0.05 - ((t * 0.12 + k * 0.05) % 0.09);
          g.beginPath();
          ell(g, (k ? 0.012 : -0.01), by, 0.008, 0.008);
          this.fill('rgba(255,255,255,0.8)');
        }
        break;
      case 'phone':
        g.beginPath();
        rr(g, -0.04, -0.12, 0.08, 0.14, 0.012);
        this.fs('#25252b', 0.8);
        g.beginPath();
        rr(g, -0.03, -0.11, 0.06, 0.115, 0.008);
        this.fill('#5fc6ff');
        break;
      default:
        break;
    }
    void s;
    void ang;
  }

  // ------------------------------------------------------------------ hode

  headLayer(layer) {
    const { g, p, m } = this;
    const r = m.headR;
    g.save();
    const nx = (p.headX || 0) + this.j(7) * 0.5;
    const ny = m.shY - 0.03 - (p.shoulder || 0) * 0.6 + (p.headY || 0);
    g.translate(nx, ny);
    g.rotate(p.headTilt || 0);
    g.translate(0, -r * 0.83);
    if (layer === 'back') this.headBack(r);
    else this.headFront(r);
    g.restore();
  }

  headTrace(r) {
    const shape = this.look.head;
    const pts = [];
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2;
      pts.push(headPt(shape, r, a));
    }
    return this.jit(pts, 300);
  }

  headBack(r) {
    const { g, c, look } = this;
    const f = this.p.face || 0;
    const hw = look.headwear;
    if (hw === 'hood') {
      g.beginPath();
      curve(
        g,
        this.jit(
          [
            [0, -r * 1.33],
            [r * 1.12, -r * 0.82],
            [r * 1.32, r * 0.25],
            [r * 1.18, r * 1.05],
            [0, r * 1.2],
            [-r * 1.18, r * 1.05],
            [-r * 1.32, r * 0.25],
            [-r * 1.12, -r * 0.82],
          ],
          400,
        ),
      );
      this.fs(shade(c.main, 0.12));
    }
    if (hw === 'pharaoh') {
      g.beginPath();
      g.moveTo(-r * 1.05, -r * 0.4);
      g.lineTo(-r * 1.25, r * 1.35);
      g.lineTo(r * 1.25, r * 1.35);
      g.lineTo(r * 1.05, -r * 0.4);
      g.closePath();
      this.fs('#2f5fb8');
    }
    if (hw === 'headscarf') {
      g.beginPath();
      curve(g, [
        [0, -r * 1.2],
        [r * 1.12, -r * 0.6],
        [r * 1.15, r * 0.5],
        [r * 0.85, r * 1.25],
        [-r * 0.85, r * 1.25],
        [-r * 1.15, r * 0.5],
        [-r * 1.12, -r * 0.6],
      ]);
      this.fs(c.main);
    }
    const hair = look.hair;
    if (hair === 'long' && hw !== 'hood' && hw !== 'headscarf' && hw !== 'pharaoh' && hw !== 'space-helmet') {
      g.beginPath();
      curve(
        g,
        this.jit(
          [
            [0, -r * 1.1],
            [r * 1.08, -r * 0.55],
            [r * 1.2, r * 0.5],
            [r * 1.12, r * 1.4],
            [r * 0.55, r * 1.55],
            [-r * 0.55, r * 1.55],
            [-r * 1.12, r * 1.4],
            [-r * 1.2, r * 0.5],
            [-r * 1.08, -r * 0.55],
          ],
          420,
        ),
      );
      this.fs(c.hair);
    }
    if (hair === 'ponytail' && !['hood', 'headscarf', 'space-helmet'].includes(hw)) {
      const side = f > 0.2 ? -1 : 1;
      g.beginPath();
      curve(g, this.jit([
        [side * r * 0.75, -r * 0.55],
        [side * r * 1.35, -r * 0.35],
        [side * r * 1.5, r * 0.45],
        [side * r * 1.2, r * 0.95],
        [side * r * 1.05, r * 0.2],
        [side * r * 0.85, -r * 0.15],
      ], 440));
      this.fs(c.hair);
    }
    if (hair === 'bun' && !['hood', 'headscarf', 'space-helmet', 'crown', 'top-hat', 'wizard-hat', 'chef-hat', 'turban', 'fez', 'cap'].includes(hw)) {
      g.beginPath();
      ell(g, this.j(9), -r * 1.08, r * 0.36, r * 0.32);
      this.fs(c.hair);
    }
  }

  headFront(r) {
    const { g, c, look, p } = this;
    const f = clamp(p.face || 0, -1, 1);
    const shape = this.headTrace(r);
    const trace = (gg) => curve(gg, shape, true);
    // Ører
    if (!['hood', 'headscarf', 'pharaoh', 'turban', 'knight-helmet', 'samurai-helmet', 'roman-helmet', 'army-helmet', 'viking-helmet'].includes(look.headwear)) {
      for (const side of [-1, 1]) {
        const hide = side * f; // øret på den siden figuren snur seg mot, forsvinner bak hodet
        if (hide > 0.45) continue;
        const ex = side * r * (0.96 - Math.max(0, -hide) * 0.12) - side * Math.max(0, hide) * r * 0.3;
        if (look.skin === 'grey') {
          g.beginPath();
          rr(g, ex - r * 0.1, -r * 0.12, r * 0.2, r * 0.3, r * 0.05);
          this.fs('#9aa4ae');
          continue;
        }
        g.beginPath();
        ell(g, ex, r * 0.06, r * 0.14, r * 0.18);
        this.fs(c.skin);
        g.beginPath();
        g.arc(ex - side * r * 0.01, r * 0.07, r * 0.07, side > 0 ? -1.2 : Math.PI - 1.9, side > 0 ? 1.9 : Math.PI + 1.2);
        this.ink(0.55);
      }
    }
    g.beginPath();
    trace(g);
    this.fill(c.skin);
    this.crescent(trace, r * 0.2, r * 0.13, 'rgba(120,50,60,0.13)');
    g.beginPath();
    trace(g);
    this.ink(1.05);

    if (look.skin === 'grey') this.robotFace(r, f);
    // Ansikt
    this.cheeks(r, f);
    if (look.facialHair === 'beard' || look.facialHair === 'long-beard' || look.facialHair === 'stubble') this.beard(r, f);
    if (look.age === 'old') this.wrinkles(r, f);
    this.nose(r, f);
    this.mouth(r, f);
    if (look.facialHair === 'mustache' || look.facialHair === 'beard' || look.facialHair === 'long-beard') this.mustache(r, f);
    if (look.facialHair === 'goatee') this.goatee(r, f);
    this.eyes(r, f);
    this.hairFront(r, f);
    this.eyewear(r, f);
    this.headwear(r, f);
    // Øyenbrynene tegnes øverst (som i tegnefilm), så uttrykket synes også under hatter og hjelmer.
    this.brows(r, f);
    this.effects(r, f);
  }

  robotFace(r, f) {
    const { g } = this;
    for (const [x, y] of [
      [-0.7, -0.6],
      [0.7, -0.6],
      [-0.7, 0.62],
      [0.7, 0.62],
    ]) {
      g.beginPath();
      ell(g, (x + f * 0.1) * r, y * r, r * 0.04, r * 0.04);
      this.fs('#8b96a1', 0.5);
    }
  }

  cheeks(r, f) {
    const { g, p, look } = this;
    const b = (p.fx?.blush || 0) + (look.age === 'child' ? 0.4 : 0) + (look.gender === 'female' ? 0.25 : 0);
    if (b <= 0.05 || look.skin === 'grey') return;
    g.save();
    g.globalAlpha *= clamp(b, 0, 1) * 0.45;
    for (const side of [-1, 1]) {
      g.beginPath();
      ell(g, side * r * 0.52 * (1 - Math.abs(f) * 0.25) + f * r * 0.3, r * 0.3, r * 0.15, r * 0.09);
      this.fill('#ff7f8e');
    }
    g.restore();
  }

  wrinkles(r, f) {
    const { g } = this;
    const sx = f * r * 0.25;
    g.beginPath();
    g.moveTo(sx - r * 0.25, -r * 0.56);
    g.quadraticCurveTo(sx, -r * 0.6, sx + r * 0.25, -r * 0.56);
    g.moveTo(sx - r * 0.18, -r * 0.48);
    g.quadraticCurveTo(sx, -r * 0.52, sx + r * 0.18, -r * 0.48);
    // Smilerynker ved munnen
    for (const s of [-1, 1]) {
      g.moveTo(sx + s * r * 0.27, r * 0.27);
      g.quadraticCurveTo(sx + s * r * 0.36, r * 0.38, sx + s * r * 0.33, r * 0.49);
    }
    g.lineWidth = this.lw * 0.45;
    g.strokeStyle = 'rgba(29,26,34,0.4)';
    g.stroke();
  }

  nose(r, f) {
    const { g, c } = this;
    const type = this.P.nose;
    if (type === 'none') return;
    const x = f * r * 0.4;
    const y = r * 0.16;
    if (Math.abs(f) > 0.4) {
      // Snudd til siden: nesen stikker ut mot den siden figuren ser.
      const d = Math.sign(f);
      const len = type === 'long' ? 0.3 : 0.2;
      g.beginPath();
      g.moveTo(x - d * r * 0.05, y - r * 0.2);
      g.quadraticCurveTo(x + d * r * len, y - r * 0.02, x + d * r * (len - 0.02), y + r * 0.08);
      g.quadraticCurveTo(x + d * r * 0.05, y + r * 0.13, x - d * r * 0.02, y + r * 0.06);
      this.fs(c.skin, 0.8);
      return;
    }
    const big = type === 'round' ? 1.25 : type === 'long' ? 1.1 : 0.85;
    g.beginPath();
    ell(g, x, y, r * 0.085 * big, r * (type === 'long' ? 0.11 : 0.07) * big);
    this.fill(c.skinDark);
    g.beginPath();
    g.arc(x, y, r * 0.085 * big, 0.35, Math.PI - 0.35);
    this.ink(0.65);
    g.beginPath();
    ell(g, x - r * 0.03, y - r * 0.025, r * 0.025, r * 0.018);
    this.fill('rgba(255,255,255,0.45)');
  }

  /** Hvor øynene sitter (felles for øyne og øyenbryn). */
  eyeLayout(r, f) {
    const e = this.p.eyes || {};
    const size = (e.size || 1) * (this.look.age === 'child' ? 1.12 : 1);
    const rx = r * 0.17 * size;
    const ry = r * 0.215 * size;
    const shift = f * r * 0.27;
    const ey = -r * 0.04;
    return [-1, 1].map((side) => {
      const farSide = Math.sign(f) === side && Math.abs(f) > 0.05;
      const squeeze = farSide ? 1 - Math.abs(f) * 0.38 : 1;
      const cx = side * r * 0.34 * (farSide ? 1 - Math.abs(f) * 0.3 : 1) + shift;
      return { side, cx, ey, rx: rx * squeeze, ry, squeeze };
    });
  }

  eyes(r, f) {
    const e = this.p.eyes || {};
    for (const q of this.eyeLayout(r, f)) this.eye(q.cx, q.ey, q.rx, q.ry, q.side, e);
  }

  brows(r, f) {
    const { g, p, c, look } = this;
    const b = p.brows || {};
    const inner = b.inner || 0; // >0: sint (indre ende ned), <0: trist (indre ende opp)
    for (const q of this.eyeLayout(r, f)) {
      const side = q.side;
      const lift = (b.y || 0) + (side < 0 ? b.asym || 0 : -(b.asym || 0));
      const by = q.ey - q.ry - r * 0.12 - lift * r;
      const hl = r * 0.15 * q.squeeze;
      const ix = q.cx - side * hl;
      const ox = q.cx + side * hl;
      const iy = by + inner * r * 0.17;
      const oy = by - inner * r * 0.06;
      g.beginPath();
      g.moveTo(ix, iy);
      g.quadraticCurveTo(q.cx, Math.min(iy, oy) - r * 0.05 + Math.abs(inner) * r * 0.02, ox, oy);
      g.lineWidth = r * 0.075;
      g.strokeStyle = look.skin === 'grey' ? '#59626c' : c.brow;
      g.stroke();
    }
  }

  eye(cx, cy, rx, ry, side, e) {
    const { g, c, look } = this;
    const open = e.open ?? 1;
    if (open < 0.2) {
      g.beginPath();
      if (e.happy) {
        g.moveTo(cx - rx, cy + ry * 0.15);
        g.quadraticCurveTo(cx, cy - ry * 0.75, cx + rx, cy + ry * 0.15);
      } else {
        g.moveTo(cx - rx, cy + ry * 0.05);
        g.quadraticCurveTo(cx, cy + ry * 0.4, cx + rx, cy + ry * 0.05);
      }
      this.ink(0.85);
      return;
    }
    const h = ry * (0.4 + 0.6 * open);
    const y = cy + (ry - h) * 0.4;
    g.beginPath();
    ell(g, cx, y, rx, h);
    this.fill('#ffffff');
    g.save();
    g.beginPath();
    ell(g, cx, y, rx, h);
    g.clip();
    // Pupill
    const pr = rx * 0.55 * (e.pupil || 1);
    const lx = clamp((e.lx || 0) + (this.p.face || 0) * 0.3, -1, 1);
    const ly = clamp(e.ly || 0, -1, 1);
    const px = cx + lx * (rx - pr * 0.75) * 0.85;
    const py = y + ly * (h - pr * 0.8) * 0.7 + h * 0.06;
    g.beginPath();
    ell(g, px, py, pr, pr * 1.06);
    this.fill(look.skin === 'grey' ? '#1b9cd8' : INK);
    g.beginPath();
    ell(g, px + pr * 0.32, py - pr * 0.36, pr * 0.3, pr * 0.3);
    this.fill('#ffffff');
    // Øvre øyelokk (sint/trøtt/lur) – skrått ved sinne
    const lid = e.lid || 0;
    const slant = (this.p.brows?.inner || 0) * 0.35;
    if (lid > 0.02 || slant > 0.05) {
      const innerX = cx - side * rx;
      const outerX = cx + side * rx;
      const yi = y - h + 2 * h * clamp(lid + Math.max(0, slant), 0, 0.95);
      const yo = y - h + 2 * h * clamp(lid - Math.max(0, slant) * 0.3, 0, 0.95);
      g.beginPath();
      g.moveTo(innerX - side * rx * 0.2, y - h - rx);
      g.lineTo(outerX + side * rx * 0.2, y - h - rx);
      g.lineTo(outerX + side * rx * 0.2, yo);
      g.lineTo(innerX - side * rx * 0.2, yi);
      g.closePath();
      this.fill(c.skin);
      g.beginPath();
      g.moveTo(innerX - side * rx * 0.2, yi);
      g.lineTo(outerX + side * rx * 0.2, yo);
      this.ink(0.85);
    }
    // Nedre øyelokk (smil som presser opp)
    const sq = e.squint || 0;
    if (sq > 0.02) {
      const yb = y + h - 2 * h * clamp(sq, 0, 0.7);
      g.beginPath();
      g.moveTo(cx - rx * 1.2, y + h + rx);
      g.lineTo(cx - rx * 1.2, yb + h * 0.25);
      g.quadraticCurveTo(cx, yb - h * 0.2, cx + rx * 1.2, yb + h * 0.25);
      g.lineTo(cx + rx * 1.2, y + h + rx);
      g.closePath();
      this.fill(c.skin);
      g.beginPath();
      g.moveTo(cx - rx * 1.2, yb + h * 0.25);
      g.quadraticCurveTo(cx, yb - h * 0.2, cx + rx * 1.2, yb + h * 0.25);
      this.ink(0.6);
    }
    g.restore();
    g.beginPath();
    ell(g, cx, y, rx, h);
    this.ink(0.8);
    if (look.gender === 'female' && look.skin !== 'grey') {
      // Vipper
      for (let k = 0; k < 2; k++) {
        const a = -Math.PI / 2 + side * (0.75 + k * 0.32);
        g.beginPath();
        g.moveTo(cx + Math.cos(a) * rx, y + Math.sin(a) * h);
        g.lineTo(cx + Math.cos(a) * (rx + rx * 0.45), y + Math.sin(a) * (h + rx * 0.4));
        this.ink(0.7);
      }
    }
  }

  /** Munnen: form fra leppesynk (viseme) + uttrykk. */
  mouth(r, f) {
    const { g, p, look } = this;
    const v = p.mouth || 'X';
    const expr = p.expr || 'neutral';
    const x = f * r * 0.32;
    const y = r * (look.age === 'child' ? 0.42 : 0.45);
    const smile = { happy: 0.07, excited: 0.08, smug: 0.04, sad: -0.06, angry: -0.03, scared: -0.04, determined: -0.02 }[expr] || 0.015;
    const squeeze = 1 - Math.abs(f) * 0.25;
    const ink = (w = 0.85) => this.ink(w);
    if (v === 'X' || v === 'A') {
      // Lukket munn
      const w = r * (v === 'A' ? 0.26 : expr === 'surprised' ? 0.12 : 0.3) * squeeze;
      if (expr === 'surprised' && v === 'X') {
        g.beginPath();
        ell(g, x, y + r * 0.02, r * 0.08, r * 0.1);
        this.fs(MOUTH, 0.8);
        return;
      }
      if (expr === 'angry' && v === 'X') {
        // Sammenbitte tenner
        g.beginPath();
        rr(g, x - w * 0.55, y - r * 0.05, w * 1.1, r * 0.11, r * 0.03);
        this.fs('#ffffff', 0.8);
        g.beginPath();
        g.moveTo(x - w * 0.55, y + r * 0.005);
        g.lineTo(x + w * 0.55, y + r * 0.005);
        for (let k = -1; k <= 1; k++) {
          g.moveTo(x + k * w * 0.3, y - r * 0.05);
          g.lineTo(x + k * w * 0.3, y + r * 0.06);
        }
        this.ink(0.5);
        return;
      }
      if (expr === 'scared' && v === 'X') {
        g.beginPath();
        g.moveTo(x - w * 0.5, y);
        for (let k = 1; k <= 4; k++) g.lineTo(x - w * 0.5 + (w * k) / 4, y + (k % 2 ? -r * 0.04 : r * 0.02));
        ink(0.85);
        return;
      }
      if (expr === 'smug' && v === 'X') {
        g.beginPath();
        g.moveTo(x - w * 0.45, y + r * 0.02);
        g.quadraticCurveTo(x + w * 0.1, y + r * 0.06, x + w * 0.55, y - r * 0.07);
        ink(0.9);
        return;
      }
      if ((expr === 'happy' || expr === 'excited') && v === 'X') {
        // Stort smil med litt åpen munn
        g.beginPath();
        g.moveTo(x - w * 0.55, y - r * 0.03);
        g.quadraticCurveTo(x, y + r * 0.2, x + w * 0.55, y - r * 0.03);
        g.quadraticCurveTo(x, y + r * 0.04, x - w * 0.55, y - r * 0.03);
        this.fs(MOUTH, 0.85);
        g.save();
        g.beginPath();
        g.moveTo(x - w * 0.55, y - r * 0.03);
        g.quadraticCurveTo(x, y + r * 0.2, x + w * 0.55, y - r * 0.03);
        g.quadraticCurveTo(x, y + r * 0.04, x - w * 0.55, y - r * 0.03);
        g.clip();
        g.beginPath();
        g.rect(x - w, y - r * 0.05, w * 2, r * 0.08);
        this.fill('#ffffff');
        g.restore();
        return;
      }
      g.beginPath();
      g.moveTo(x - w * 0.5, y - smile * r);
      g.quadraticCurveTo(x, y + smile * r * 1.8, x + w * 0.5, y - smile * r);
      ink(0.9);
      return;
    }
    // Åpne munnformer: bredde, høyde (i hode-radier)
    const shapes = {
      B: [0.3, 0.075, 'teeth'],
      C: [0.29, 0.16, 'open'],
      D: [0.34, 0.25, 'open'],
      E: [0.2, 0.19, 'round'],
      F: [0.12, 0.11, 'round'],
      G: [0.27, 0.07, 'lip'],
    };
    const [sw, sh, kind] = shapes[v] || shapes.C;
    const w = sw * r * squeeze * (expr === 'excited' ? 1.12 : 1);
    const h = sh * r * (expr === 'excited' || expr === 'scared' ? 1.15 : 1);
    const lift = smile * r * 0.8;
    const path = () => {
      g.beginPath();
      if (kind === 'round') {
        ell(g, x, y + h * 0.15, w / 2, h / 2);
        return;
      }
      const top = y - h * 0.3;
      const bot = y + h * 0.7;
      g.moveTo(x - w / 2, y - lift);
      g.quadraticCurveTo(x, top - h * 0.15 + lift * 0.3, x + w / 2, y - lift);
      g.quadraticCurveTo(x + w * 0.42, bot + lift * 0.4, x, bot + lift * 0.6);
      g.quadraticCurveTo(x - w * 0.42, bot + lift * 0.4, x - w / 2, y - lift);
      g.closePath();
    };
    path();
    this.fill(MOUTH);
    g.save();
    path();
    g.clip();
    if (kind !== 'round') {
      g.beginPath();
      g.rect(x - w, y - h, w * 2, h * (kind === 'teeth' ? 0.62 : kind === 'lip' ? 0.62 : 0.42));
      this.fill('#ffffff');
      if (kind === 'teeth' || expr === 'angry') {
        g.beginPath();
        g.rect(x - w, y + h * 0.32, w * 2, h);
        this.fill('#ffffff');
      }
      if (kind === 'open') {
        g.beginPath();
        ell(g, x + w * 0.05, y + h * 0.75, w * 0.32, h * 0.32);
        this.fill(TONGUE);
      }
    } else {
      g.beginPath();
      ell(g, x, y + h * 0.55, w * 0.3, h * 0.25);
      this.fill(TONGUE);
    }
    g.restore();
    path();
    this.ink(0.85);
  }

  beard(r, f) {
    const { g, c, look } = this;
    const long = look.facialHair === 'long-beard';
    const stub = look.facialHair === 'stubble';
    const sx = f * r * 0.2;
    const bottom = long ? r * 1.75 : r * 1.12;
    if (stub) {
      // Skjeggstubb: bare en svak skygge langs kjeven og haken.
      g.beginPath();
      curve(g, [
        [-r * 0.86, r * 0.3],
        [-r * 0.55, r * 0.82],
        [sx, r * 0.98],
        [r * 0.55, r * 0.82],
        [r * 0.86, r * 0.3],
        [r * 0.5, r * 0.62],
        [sx, r * 0.72],
        [-r * 0.5, r * 0.62],
      ]);
      g.save();
      g.globalAlpha *= 0.22;
      g.fillStyle = c.hair;
      g.fill();
      g.restore();
      return;
    }
    const pts = [
      [-r * 0.93, -r * 0.02],
      [-r * 0.92, r * 0.42],
      [-r * 0.62, bottom * 0.82],
      [sx, bottom],
      [r * 0.62, bottom * 0.82],
      [r * 0.92, r * 0.42],
      [r * 0.93, -r * 0.02],
      [r * 0.6, r * 0.2],
      [sx + r * 0.3, r * 0.32],
      [sx, r * 0.3],
      [sx - r * 0.3, r * 0.32],
      [-r * 0.6, r * 0.2],
    ];
    g.beginPath();
    curve(g, this.jit(pts, 500), true);
    this.fs(c.hair, 0.9);
    if (long) {
      for (let k = -1; k <= 1; k++) {
        g.beginPath();
        g.moveTo(sx + k * r * 0.25, r * 0.7);
        g.quadraticCurveTo(sx + k * r * 0.35, r * 1.2, sx + k * r * 0.15, r * 1.5);
        g.lineWidth = this.lw * 0.5;
        g.strokeStyle = c.hairDark;
        g.stroke();
      }
    }
  }

  mustache(r, f) {
    const { g, c } = this;
    const x = f * r * 0.36;
    const y = r * 0.3;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(x, y - r * 0.02);
      g.bezierCurveTo(x + s * r * 0.15, y - r * 0.1, x + s * r * 0.36, y - r * 0.04, x + s * r * 0.42, y + r * 0.1);
      g.bezierCurveTo(x + s * r * 0.3, y + r * 0.08, x + s * r * 0.15, y + r * 0.08, x, y + r * 0.05);
      g.closePath();
      this.fs(c.hair, 0.8);
    }
  }

  goatee(r, f) {
    const { g, c } = this;
    const x = f * r * 0.3;
    g.beginPath();
    curve(g, [
      [x - r * 0.18, r * 0.64],
      [x + r * 0.18, r * 0.64],
      [x + r * 0.1, r * 0.92],
      [x, r * 1.04],
      [x - r * 0.1, r * 0.92],
    ]);
    this.fs(c.hair, 0.8);
  }

  hairFront(r, f) {
    const { g, c, look } = this;
    const hw = look.headwear;
    const hair = look.hair;
    const shape = look.head;
    // Hodeplagg som dekker hele håret
    if (['hood', 'headscarf', 'pharaoh', 'space-helmet', 'turban', 'knight-helmet', 'samurai-helmet', 'army-helmet', 'viking-helmet', 'roman-helmet', 'safari-hat', 'chef-hat'].includes(hw) && hair !== 'long') {
      if (hw !== 'space-helmet') return;
    }
    if (hair === 'none') {
      if (!['none', 'antenna', 'laurel'].includes(hw)) return;
      // Glans på skallen
      g.beginPath();
      ell(g, -r * 0.35 + f * r * 0.1, -r * 0.62, r * 0.2, r * 0.09, -0.5);
      this.fill('rgba(255,255,255,0.35)');
      return;
    }
    const sx = f * r * 0.12;
    if (hair === 'bald-sides') {
      for (const side of [-1, 1]) {
        if (side * f > 0.6) continue;
        g.beginPath();
        curve(g, this.jit([
          [side * r * 0.8, -r * 0.42],
          [side * r * 1.08, -r * 0.2],
          [side * r * 1.08, r * 0.28],
          [side * r * 0.86, r * 0.18],
          [side * r * 0.82, -r * 0.12],
        ], 520 + side * 10));
        this.fs(c.hair, 0.85);
      }
      g.beginPath();
      ell(g, -r * 0.3 + f * r * 0.1, -r * 0.66, r * 0.22, r * 0.09, -0.45);
      this.fill('rgba(255,255,255,0.35)');
      return;
    }
    if (hair === 'mohawk') {
      const pts = [[sx - r * 0.12, -r * 0.55]];
      for (let k = 0; k <= 4; k++) {
        const a = -Math.PI / 2 - 0.9 + k * 0.45;
        pts.push([sx + Math.cos(a) * r * 1.38, Math.sin(a) * r * 1.38]);
        pts.push([sx + Math.cos(a + 0.22) * r * 1.05, Math.sin(a + 0.22) * r * 1.05]);
      }
      pts.push([sx + r * 0.12, -r * 0.55]);
      g.beginPath();
      g.moveTo(pts[0][0], pts[0][1]);
      for (const q of this.jit(pts.slice(1), 540)) g.lineTo(q[0], q[1]);
      g.closePath();
      this.fs(c.hair);
      return;
    }
    // Hårhette over toppen av hodet + pannelugg.
    const outer = [];
    const spikes = hair === 'spiky' ? 1.32 : hair === 'messy' ? 1.16 : 1;
    const bumps = hair === 'curly';
    const N = hair === 'spiky' ? 9 : hair === 'messy' ? 11 : bumps ? 14 : 8;
    const a0 = Math.PI + 0.1;
    const a1 = Math.PI * 2 - 0.1;
    for (let i = 0; i <= N; i++) {
      const a = lerp(a0, a1, i / N);
      let k = 1.07;
      if (spikes > 1 && i % 2 === 1 && i < N) k = spikes;
      if (bumps) k = i % 2 ? 1.17 : 1.07;
      const q = headPt(shape, r, a, k);
      outer.push([q[0], q[1] - r * (hair === 'bun' || hair === 'ponytail' ? 0 : 0.02)]);
    }
    // Pannelugg fra høyre tinning til venstre
    let fringe;
    if (hair === 'side-part') {
      fringe = [
        [r * 0.86, -r * 0.3],
        [r * 0.45 + sx, -r * 0.48],
        [-r * 0.1 + sx, -r * 0.6],
        [-r * 0.45 + sx, -r * 0.42],
        [-r * 0.82, -r * 0.2],
      ];
    } else if (hair === 'messy' || hair === 'spiky') {
      fringe = [
        [r * 0.9, -r * 0.2],
        [r * 0.55 + sx, -r * 0.48],
        [r * 0.38 + sx, -r * 0.36],
        [r * 0.1 + sx, -r * 0.52],
        [-r * 0.1 + sx, -r * 0.36],
        [-r * 0.38 + sx, -r * 0.5],
        [-r * 0.55 + sx, -r * 0.34],
        [-r * 0.9, -r * 0.2],
      ];
    } else if (bumps) {
      fringe = [];
      for (let k = 0; k <= 6; k++) {
        const x = lerp(r * 0.92, -r * 0.92, k / 6);
        fringe.push([x + sx * (1 - Math.abs(k - 3) / 3), -r * (0.32 + (k % 2 ? 0.08 : 0.22) * (1 - Math.abs(k - 3) / 5))]);
      }
    } else if (hair === 'long' || hair === 'braids' || hair === 'ponytail' || hair === 'bun') {
      // Midtskill
      fringe = [
        [r * 0.92, -r * 0.08],
        [r * 0.6 + sx, -r * 0.42],
        [sx, -r * 0.66],
        [-r * 0.6 + sx, -r * 0.42],
        [-r * 0.92, -r * 0.08],
      ];
    } else {
      fringe = [
        [r * 0.9, -r * 0.24],
        [r * 0.5 + sx, -r * 0.46],
        [sx, -r * 0.52],
        [-r * 0.5 + sx, -r * 0.46],
        [-r * 0.9, -r * 0.24],
      ];
    }
    const pts = this.jit([...outer, ...fringe.slice(0)], 560);
    const hairPath = () => {
      g.beginPath();
      if (spikes > 1 || bumps) {
        g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.closePath();
      } else curve(g, pts, true);
    };
    hairPath();
    this.fill(c.hair);
    g.save();
    g.clip();
    g.beginPath();
    ell(g, -r * 0.35 + sx, -r * 0.86, r * 0.32, r * 0.1, -0.25);
    this.fill('rgba(255,255,255,0.22)');
    g.restore();
    // Stien er ikke en del av lagret tilstand: tegn omrisset av håret på nytt.
    hairPath();
    this.ink(0.95);
    if (hair === 'long') {
      // Lokker som rammer inn ansiktet
      for (const side of [-1, 1]) {
        if (side * f > 0.55) continue;
        g.beginPath();
        curve(g, this.jit([
          [side * r * 0.95, -r * 0.2],
          [side * r * 1.08, r * 0.5],
          [side * r * 1.05, r * 1.15],
          [side * r * 0.86, r * 0.95],
          [side * r * 0.8, r * 0.2],
        ], 600 + side * 10));
        this.fs(c.hair, 0.85);
      }
    }
    if (hair === 'braids') {
      for (const side of [-1, 1]) {
        if (side * f > 0.55) continue;
        for (let k = 0; k < 5; k++) {
          g.beginPath();
          ell(g, side * r * (0.98 + k * 0.01), r * (0.15 + k * 0.24), r * 0.13, r * 0.14);
          this.fs(c.hair, 0.75);
        }
        g.beginPath();
        ell(g, side * r * 1.03, r * 1.32, r * 0.07, r * 0.05);
        this.fs(CLOTH[this.look.color] || CLOTH.red, 0.6);
      }
    }
  }

  eyewear(r, f) {
    const { g, look } = this;
    const ew = look.eyewear;
    if (ew === 'none') return;
    const shift = f * r * 0.27;
    const ey = -r * 0.04;
    const pos = [-1, 1].map((side) => {
      const farSide = Math.sign(f) === side && Math.abs(f) > 0.05;
      return { side, x: side * r * 0.34 * (farSide ? 1 - Math.abs(f) * 0.3 : 1) + shift, sq: farSide ? 1 - Math.abs(f) * 0.38 : 1 };
    });
    if (ew === 'eyepatch') {
      const q = pos[0];
      g.beginPath();
      g.moveTo(-r * 0.98, -r * 0.45);
      g.lineTo(r * 0.98, r * 0.1);
      this.ink(0.7);
      g.beginPath();
      ell(g, q.x, ey, r * 0.22 * q.sq, r * 0.2);
      this.fs('#1f1d24', 0.8);
      return;
    }
    if (ew === 'monocle') {
      const q = pos[1];
      g.beginPath();
      ell(g, q.x, ey, r * 0.24 * q.sq, r * 0.26);
      this.fs('rgba(210,235,255,0.25)', 0.8);
      g.beginPath();
      g.moveTo(q.x + r * 0.15, ey + r * 0.22);
      g.quadraticCurveTo(q.x + r * 0.35, r * 0.6, q.x + r * 0.2, r * 1.0);
      g.lineWidth = this.lw * 0.5;
      g.strokeStyle = GOLD;
      g.stroke();
      return;
    }
    const round = ew === 'round-glasses';
    const sun = ew === 'sunglasses';
    for (const q of pos) {
      g.beginPath();
      if (round) ell(g, q.x, ey, r * 0.25 * q.sq, r * 0.25);
      else rr(g, q.x - r * 0.25 * q.sq, ey - r * 0.2, r * 0.5 * q.sq, r * 0.38, r * 0.1);
      this.fs(sun ? '#1d2230' : 'rgba(215,236,255,0.22)', 0.8);
      if (sun) {
        g.beginPath();
        g.moveTo(q.x - r * 0.12 * q.sq, ey - r * 0.1);
        g.lineTo(q.x - r * 0.02 * q.sq, ey - r * 0.02);
        g.lineWidth = this.lw * 0.6;
        g.strokeStyle = 'rgba(255,255,255,0.6)';
        g.stroke();
      }
    }
    g.beginPath();
    g.moveTo(pos[0].x + r * 0.22 * pos[0].sq, ey - r * 0.02);
    g.quadraticCurveTo((pos[0].x + pos[1].x) / 2, ey - r * 0.1, pos[1].x - r * 0.22 * pos[1].sq, ey - r * 0.02);
    for (const q of pos) {
      if (q.side * f > 0.3) continue;
      g.moveTo(q.x + q.side * r * 0.25 * q.sq, ey - r * 0.04);
      g.lineTo(q.side * r * 0.95, -r * 0.02);
    }
    this.ink(0.75);
  }

  headwear(r, f) {
    const { g, c, look } = this;
    const hw = look.headwear;
    if (!hw || hw === 'none') return;
    const sx = f * r * 0.1;
    const main = c.main;
    const dome = (k, yCut, color, rimColor = null, rimH = 0.12) => {
      // Kuppel over toppen av hodet ned til yCut.
      const pts = [];
      const N = 12;
      for (let i = 0; i <= N; i++) {
        const a = Math.PI + (i / N) * Math.PI;
        const q = headPt(look.head, r, a, k);
        pts.push([q[0], Math.min(q[1], yCut)]);
      }
      g.beginPath();
      g.moveTo(pts[0][0], yCut);
      for (const q of this.jit(pts, 700)) g.lineTo(q[0], q[1]);
      g.lineTo(pts[N][0], yCut);
      g.closePath();
      this.fill(color);
      g.save();
      g.clip();
      g.beginPath();
      ell(g, -r * 0.45, -r * 0.75, r * 0.22, r * 0.4, -0.6);
      this.fill('rgba(255,255,255,0.3)');
      g.restore();
      g.beginPath();
      g.moveTo(pts[0][0], yCut);
      for (const q of this.jit(pts, 700)) g.lineTo(q[0], q[1]);
      g.lineTo(pts[N][0], yCut);
      g.closePath();
      this.ink();
      if (rimColor) {
        g.beginPath();
        rr(g, -r * k * 1.02, yCut - r * rimH * 0.5, r * k * 2.04, r * rimH, r * 0.05);
        this.fs(rimColor, 0.9);
      }
    };
    switch (hw) {
      case 'crown': {
        const y0 = -r * 0.66;
        const pts = [
          [-r * 0.62, y0],
          [-r * 0.66, y0 - r * 0.48],
          [-r * 0.36, y0 - r * 0.22],
          [-r * 0.16, y0 - r * 0.58],
          [0, y0 - r * 0.25],
          [r * 0.16, y0 - r * 0.58],
          [r * 0.36, y0 - r * 0.22],
          [r * 0.66, y0 - r * 0.48],
          [r * 0.62, y0],
        ].map((q) => [q[0] + sx, q[1]]);
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (const q of pts.slice(1)) g.lineTo(q[0], q[1]);
        g.lineTo(pts[8][0], y0 + r * 0.14);
        g.lineTo(pts[0][0], y0 + r * 0.14);
        g.closePath();
        this.fs(GOLD);
        [[-0.4, CLOTH.red], [0, CLOTH.blue], [0.4, CLOTH.green]].forEach(([x, col]) => {
          g.beginPath();
          ell(g, sx + x * r, y0 + r * 0.06, r * 0.06, r * 0.05);
          this.fs(col, 0.5);
        });
        break;
      }
      case 'knight-helmet':
      case 'viking-helmet':
      case 'army-helmet':
      case 'roman-helmet':
      case 'samurai-helmet': {
        const steel = hw === 'army-helmet' ? '#5f6b3a' : hw === 'roman-helmet' ? '#c9a24a' : hw === 'samurai-helmet' ? '#2d2a33' : STEEL;
        if (hw === 'samurai-helmet') {
          // Nakkebeskyttelse
          for (const side of [-1, 1]) {
            g.beginPath();
            g.moveTo(side * r * 0.85, -r * 0.4);
            g.lineTo(side * r * 1.42, r * 0.25);
            g.lineTo(side * r * 1.1, r * 0.4);
            g.lineTo(side * r * 0.8, 0);
            g.closePath();
            this.fs('#3b3742');
          }
        }
        if (hw === 'knight-helmet' || hw === 'roman-helmet') {
          // Kinnplater
          for (const side of [-1, 1]) {
            if (side * f > 0.6) continue;
            g.beginPath();
            rr(g, side > 0 ? r * 0.72 : -r * 1.0, -r * 0.4, r * 0.28, r * 0.92, r * 0.12);
            this.fs(steel);
          }
        }
        const cut = hw === 'army-helmet' ? -r * 0.36 : hw === 'samurai-helmet' ? -r * 0.4 : -r * 0.36;
        dome(1.12, cut, steel, hw === 'army-helmet' ? shade(steel, 0.1) : null);
        if (hw === 'army-helmet') {
          g.beginPath();
          ell(g, sx, cut + r * 0.02, r * 1.3, r * 0.14);
          this.fs(shade(steel, 0.12));
          g.beginPath();
          g.moveTo(-r * 0.95, cut + r * 0.1);
          g.quadraticCurveTo(-r * 0.6, r * 0.9, sx, r * 1.02);
          g.quadraticCurveTo(r * 0.6, r * 0.9, r * 0.95, cut + r * 0.1);
          g.lineWidth = this.lw * 0.6;
          g.strokeStyle = '#4a3d25';
          g.stroke();
        } else {
          g.beginPath();
          rr(g, -r * 1.08, cut - r * 0.07, r * 2.16, r * 0.14, r * 0.05);
          this.fs(shade(steel, 0.12), 0.9);
        }
        if (hw === 'knight-helmet' || hw === 'viking-helmet') {
          // Neseskjerm
          g.beginPath();
          rr(g, sx * 3.2 - r * 0.07, cut - r * 0.02, r * 0.14, r * 0.5, r * 0.05);
          this.fs(steel, 0.9);
        }
        if (hw === 'viking-helmet') {
          g.beginPath();
          g.moveTo(sx, -r * 1.2);
          g.lineTo(sx, cut);
          g.lineWidth = r * 0.12;
          g.strokeStyle = shade(steel, 0.15);
          g.stroke();
        }
        if (hw === 'knight-helmet') {
          // Fjærbusk i hovedfargen
          g.beginPath();
          curve(g, this.jit([
            [sx, -r * 1.1],
            [sx + r * 0.25, -r * 1.55],
            [sx + r * 0.7, -r * 1.7],
            [sx + r * 0.5, -r * 1.42],
            [sx + r * 0.1, -r * 1.12],
          ], 760));
          this.fs(main, 0.9);
        }
        if (hw === 'roman-helmet') {
          // Hjelmbusk på tvers
          g.beginPath();
          g.moveTo(-r * 0.95, -r * 0.95);
          g.quadraticCurveTo(sx, -r * 1.95, r * 0.95, -r * 0.95);
          g.quadraticCurveTo(sx, -r * 1.45, -r * 0.95, -r * 0.95);
          this.fs('#c8283a', 0.9);
          for (let k = -3; k <= 3; k++) {
            g.beginPath();
            g.moveTo(sx + k * r * 0.22, -r * (1.25 + 0.3 * (1 - Math.abs(k) / 4)));
            g.lineTo(sx + k * r * 0.24, -r * (1.42 + 0.32 * (1 - Math.abs(k) / 4)));
            g.lineWidth = this.lw * 0.5;
            g.strokeStyle = '#8f1c29';
            g.stroke();
          }
        }
        if (hw === 'samurai-helmet') {
          g.beginPath();
          g.moveTo(sx, -r * 0.5);
          g.lineTo(sx - r * 0.55, -r * 1.45);
          g.lineTo(sx - r * 0.42, -r * 1.48);
          g.lineTo(sx, -r * 0.72);
          g.lineTo(sx + r * 0.42, -r * 1.48);
          g.lineTo(sx + r * 0.55, -r * 1.45);
          g.closePath();
          this.fs(GOLD, 0.8);
        }
        break;
      }
      case 'space-helmet': {
        g.beginPath();
        ell(g, 0, -r * 0.08, r * 1.42, r * 1.38);
        g.fillStyle = 'rgba(190,225,255,0.16)';
        g.fill();
        this.ink(1.05);
        g.beginPath();
        g.arc(0, -r * 0.08, r * 1.2, Math.PI * 1.1, Math.PI * 1.42);
        g.lineWidth = this.lw * 1.4;
        g.strokeStyle = 'rgba(255,255,255,0.75)';
        g.stroke();
        g.beginPath();
        rr(g, -r * 1.05, r * 1.05, r * 2.1, r * 0.32, r * 0.12);
        this.fs('#cfd6dd');
        break;
      }
      case 'top-hat':
      case 'bowler-hat':
      case 'fedora':
      case 'cowboy-hat':
      case 'safari-hat': {
        const col = hw === 'cowboy-hat' ? '#8b5a33' : hw === 'safari-hat' ? '#d8c08a' : hw === 'fedora' ? '#5a4636' : '#26252b';
        const brimY = -r * 0.68;
        const brimW = hw === 'cowboy-hat' ? 1.35 : hw === 'fedora' || hw === 'safari-hat' ? 1.18 : 1.0;
        // Pull
        g.beginPath();
        if (hw === 'top-hat') {
          rr(g, sx - r * 0.6, brimY - r * 1.05, r * 1.2, r * 1.08, r * 0.08);
        } else if (hw === 'bowler-hat' || hw === 'safari-hat') {
          g.moveTo(sx - r * 0.75, brimY + r * 0.02);
          g.bezierCurveTo(sx - r * 0.78, brimY - r * 0.82, sx + r * 0.78, brimY - r * 0.82, sx + r * 0.75, brimY + r * 0.02);
          g.closePath();
        } else {
          g.moveTo(sx - r * 0.68, brimY + r * 0.02);
          g.lineTo(sx - r * 0.58, brimY - r * 0.62);
          g.quadraticCurveTo(sx, brimY - r * 0.42, sx + r * 0.58, brimY - r * 0.62);
          g.lineTo(sx + r * 0.68, brimY + r * 0.02);
          g.closePath();
        }
        this.fs(col);
        // Bånd
        g.save();
        g.clip();
        g.beginPath();
        g.rect(sx - r, brimY - r * 0.22, r * 2, r * 0.17);
        this.fill(hw === 'top-hat' ? '#c8283a' : hw === 'safari-hat' ? '#7d6a43' : shade(col, 0.45));
        g.restore();
        // Brem
        g.beginPath();
        if (hw === 'cowboy-hat') {
          g.moveTo(sx - r * brimW, brimY - r * 0.28);
          g.quadraticCurveTo(sx - r * 0.9, brimY + r * 0.12, sx, brimY + r * 0.12);
          g.quadraticCurveTo(sx + r * 0.9, brimY + r * 0.12, sx + r * brimW, brimY - r * 0.28);
          g.quadraticCurveTo(sx + r * 0.9, brimY - r * 0.02, sx, brimY - r * 0.04);
          g.quadraticCurveTo(sx - r * 0.9, brimY - r * 0.02, sx - r * brimW, brimY - r * 0.28);
        } else {
          ell(g, sx, brimY, r * brimW, r * 0.13);
        }
        this.fs(shade(col, 0.08));
        break;
      }
      case 'tricorn': {
        g.beginPath();
        g.moveTo(sx - r * 1.2, -r * 0.62);
        g.quadraticCurveTo(sx - r * 0.6, -r * 1.55, sx, -r * 1.2);
        g.quadraticCurveTo(sx + r * 0.6, -r * 1.55, sx + r * 1.2, -r * 0.62);
        g.quadraticCurveTo(sx + r * 0.6, -r * 0.82, sx, -r * 0.55);
        g.quadraticCurveTo(sx - r * 0.6, -r * 0.82, sx - r * 1.2, -r * 0.62);
        this.fs('#26252b');
        g.beginPath();
        g.moveTo(sx - r * 1.1, -r * 0.68);
        g.quadraticCurveTo(sx - r * 0.6, -r * 1.45, sx, -r * 1.12);
        g.quadraticCurveTo(sx + r * 0.6, -r * 1.45, sx + r * 1.1, -r * 0.68);
        g.lineWidth = this.lw * 0.9;
        g.strokeStyle = GOLD;
        g.stroke();
        break;
      }
      case 'wizard-hat': {
        const col = shade(main, 0.15);
        g.beginPath();
        g.moveTo(sx - r * 0.72, -r * 0.7);
        g.quadraticCurveTo(sx - r * 0.2, -r * 1.7, sx + r * 0.55, -r * 2.25);
        g.quadraticCurveTo(sx + r * 0.25, -r * 1.6, sx + r * 0.72, -r * 0.7);
        g.closePath();
        this.fs(col);
        for (const [x, y] of [
          [-0.25, -1.05],
          [0.2, -1.4],
        ]) {
          g.beginPath();
          for (let k = 0; k < 10; k++) {
            const a = -Math.PI / 2 + (k * Math.PI) / 5;
            const rad = k % 2 ? r * 0.035 : r * 0.085;
            const px = sx + x * r + Math.cos(a) * rad;
            const py = y * r + Math.sin(a) * rad;
            if (k) g.lineTo(px, py);
            else g.moveTo(px, py);
          }
          g.closePath();
          this.fill(GOLD);
        }
        g.beginPath();
        ell(g, sx, -r * 0.7, r * 1.25, r * 0.16);
        this.fs(col);
        break;
      }
      case 'chef-hat': {
        g.beginPath();
        rr(g, sx - r * 0.62, -r * 0.98, r * 1.24, r * 0.34, r * 0.06);
        this.fs('#f7f7f4');
        g.beginPath();
        for (const [x, y, rad] of [
          [-0.45, -1.25, 0.38],
          [0.0, -1.42, 0.45],
          [0.45, -1.25, 0.38],
        ]) ell(g, sx + x * r, y * r, rad * r, rad * r);
        this.fs('#f7f7f4');
        break;
      }
      case 'cap': {
        dome(1.08, -r * 0.42, main);
        const d = Math.abs(f) > 0.3 ? Math.sign(f) : 0;
        g.beginPath();
        if (d) ell(g, d * r * 0.85, -r * 0.42, r * 0.6, r * 0.12, 0);
        else ell(g, sx, -r * 0.4, r * 0.85, r * 0.17);
        this.fs(shade(main, 0.15));
        g.beginPath();
        ell(g, sx, -r * 1.06, r * 0.06, r * 0.04);
        this.fs(shade(main, 0.2), 0.6);
        break;
      }
      case 'beret': {
        g.beginPath();
        ell(g, sx - r * 0.12, -r * 0.88, r * 0.95, r * 0.32, -0.12);
        this.fs(main === CLOTH.black ? main : shade(main, 0.1));
        g.beginPath();
        g.moveTo(sx - r * 0.1, -r * 1.18);
        g.lineTo(sx - r * 0.05, -r * 1.3);
        this.ink(1.2);
        break;
      }
      case 'hood': {
        // Ramme rundt ansiktet (hullet i hetta)
        g.beginPath();
        curve(g, this.jit([
          [0, -r * 1.33],
          [r * 1.12, -r * 0.82],
          [r * 1.32, r * 0.25],
          [r * 1.18, r * 1.05],
          [0, r * 1.2],
          [-r * 1.18, r * 1.05],
          [-r * 1.32, r * 0.25],
          [-r * 1.12, -r * 0.82],
        ], 400));
        ell(g, sx, r * 0.02, r * 0.98, r * 1.05);
        g.fillStyle = shade(main, 0.05);
        g.fill('evenodd');
        this.ink();
        break;
      }
      case 'headscarf': {
        g.beginPath();
        curve(g, [
          [0, -r * 1.2],
          [r * 1.12, -r * 0.6],
          [r * 1.15, r * 0.5],
          [r * 0.85, r * 1.25],
          [-r * 0.85, r * 1.25],
          [-r * 1.15, r * 0.5],
          [-r * 1.12, -r * 0.6],
        ]);
        ell(g, sx, r * 0.06, r * 0.92, r * 0.98);
        g.fillStyle = c.main;
        g.fill('evenodd');
        this.ink();
        break;
      }
      case 'turban': {
        g.beginPath();
        curve(g, this.jit([
          [-r * 1.05, -r * 0.42],
          [-r * 1.1, -r * 0.95],
          [-r * 0.5, -r * 1.42],
          [r * 0.5, -r * 1.42],
          [r * 1.1, -r * 0.95],
          [r * 1.05, -r * 0.42],
          [0, -r * 0.55],
        ], 780));
        this.fs(main);
        for (let k = 0; k < 3; k++) {
          g.beginPath();
          g.moveTo(-r * 0.95, -r * (0.62 + k * 0.25));
          g.quadraticCurveTo(sx, -r * (0.92 + k * 0.25), r * 0.95, -r * (0.62 + k * 0.25));
          g.lineWidth = this.lw * 0.5;
          g.strokeStyle = shade(main, 0.35);
          g.stroke();
        }
        g.beginPath();
        ell(g, sx, -r * 0.8, r * 0.1, r * 0.12);
        this.fs('#2fb36f', 0.6);
        break;
      }
      case 'laurel': {
        for (const side of [-1, 1]) {
          for (let k = 0; k < 6; k++) {
            const a = Math.PI + (side < 0 ? 0.25 + k * 0.22 : Math.PI - 0.25 - k * 0.22);
            const q = headPt(look.head, r, a, 1.0);
            g.beginPath();
            ell(g, q[0], q[1], r * 0.14, r * 0.065, a + Math.PI / 2 + side * 0.5);
            this.fs('#5aa84a', 0.55);
          }
        }
        break;
      }
      case 'pharaoh': {
        dome(1.1, -r * 0.42, '#2f5fb8');
        g.save();
        g.beginPath();
        g.rect(-r * 1.3, -r * 1.5, r * 2.6, r * 1.08);
        g.clip();
        for (let k = 0; k < 4; k++) {
          g.beginPath();
          g.moveTo(-r * 1.3, -r * (0.6 + k * 0.22));
          g.quadraticCurveTo(0, -r * (0.75 + k * 0.22), r * 1.3, -r * (0.6 + k * 0.22));
          g.lineWidth = r * 0.07;
          g.strokeStyle = GOLD;
          g.stroke();
        }
        g.restore();
        g.beginPath();
        rr(g, -r * 1.1, -r * 0.5, r * 2.2, r * 0.13, r * 0.05);
        this.fs(GOLD, 0.8);
        g.beginPath();
        ell(g, sx, -r * 0.62, r * 0.07, r * 0.1);
        this.fs('#d8a63a', 0.6);
        break;
      }
      case 'bandana': {
        g.beginPath();
        g.moveTo(-r * 1.0, -r * 0.4);
        g.quadraticCurveTo(sx, -r * 0.72, r * 1.0, -r * 0.4);
        g.lineTo(r * 0.98, -r * 0.6);
        g.quadraticCurveTo(sx, -r * 0.92, -r * 0.98, -r * 0.6);
        g.closePath();
        this.fs(main, 0.9);
        const side = f > 0 ? -1 : 1;
        g.beginPath();
        g.moveTo(side * r * 0.98, -r * 0.5);
        g.lineTo(side * r * 1.35, -r * 0.3);
        g.lineTo(side * r * 1.25, -r * 0.15);
        g.closePath();
        this.fs(main, 0.8);
        break;
      }
      case 'fez': {
        g.beginPath();
        g.moveTo(sx - r * 0.55, -r * 0.72);
        g.lineTo(sx - r * 0.42, -r * 1.42);
        g.lineTo(sx + r * 0.42, -r * 1.42);
        g.lineTo(sx + r * 0.55, -r * 0.72);
        g.closePath();
        this.fs('#c0262d');
        g.beginPath();
        g.moveTo(sx, -r * 1.42);
        g.quadraticCurveTo(sx + r * 0.45, -r * 1.35, sx + r * 0.42, -r * 0.95);
        g.lineWidth = this.lw * 1.2;
        g.strokeStyle = '#1d1a22';
        g.stroke();
        break;
      }
      case 'antenna': {
        for (const side of [-1, 1]) {
          g.beginPath();
          g.moveTo(side * r * 0.3, -r * 0.9);
          g.lineTo(side * r * 0.55, -r * 1.45);
          this.ink(1.1);
          g.beginPath();
          ell(g, side * r * 0.57, -r * 1.5, r * 0.09, r * 0.09);
          this.fs(this.look.skin === 'grey' ? '#ff5252' : main, 0.8);
        }
        break;
      }
      default:
        break;
    }
  }

  effects(r, f) {
    const { g, p } = this;
    const fx = p.fx || {};
    if (fx.emote) this.emote(r, f, fx.emote);
    if (fx.sweat > 0.05) {
      const t = p.time || 0;
      const k = (t * 0.8) % 1;
      const x = (f > 0 ? -1 : 1) * r * 0.85;
      const y = -r * 0.45 + k * r * 0.4;
      g.save();
      g.globalAlpha *= clamp(fx.sweat, 0, 1) * (1 - k * 0.6);
      g.beginPath();
      g.moveTo(x, y - r * 0.16);
      g.quadraticCurveTo(x + r * 0.09, y, x, y + r * 0.06);
      g.quadraticCurveTo(x - r * 0.09, y, x, y - r * 0.16);
      this.fs('#9fd8ff', 0.6);
      g.restore();
    }
    if (fx.anger > 0.05) {
      const x = (f > 0 ? -1 : 1) * r * 0.55;
      const y = -r * 0.78;
      const s = r * 0.16 * (0.9 + 0.1 * Math.sin((p.time || 0) * 14));
      g.save();
      g.globalAlpha *= clamp(fx.anger, 0, 1);
      g.lineWidth = this.lw * 1.1;
      g.strokeStyle = '#e53935';
      for (const [dx, dy, a] of [
        [-1, -1, 0],
        [1, -1, Math.PI / 2],
        [1, 1, Math.PI],
        [-1, 1, -Math.PI / 2],
      ]) {
        g.beginPath();
        g.arc(x + dx * s * 0.55, y + dy * s * 0.55, s * 0.45, a + 0.2, a + Math.PI / 2 - 0.2);
        g.stroke();
      }
      g.restore();
    }
    if (fx.tears > 0.05) {
      g.save();
      g.globalAlpha *= clamp(fx.tears, 0, 1) * 0.8;
      for (const side of [-1, 1]) {
        const x = side * r * 0.34 + f * r * 0.27;
        g.beginPath();
        g.moveTo(x - r * 0.05, r * 0.15);
        g.quadraticCurveTo(x - r * 0.07, r * 0.5, x - r * 0.02, r * 0.7);
        g.lineTo(x + r * 0.04, r * 0.7);
        g.quadraticCurveTo(x + r * 0.03, r * 0.45, x + r * 0.05, r * 0.15);
        g.closePath();
        this.fill('#8fd0ff');
      }
      g.restore();
    }
  }

  // ------------------------------------------------------------------ symboler over hodet (følelser)

  /** Tegnefilm-symbol over hodet: ! ? lyspære, hjerte, gnister, damp, regnsky, svettedråpe, rop, svimmel. */
  emote(r, f, e) {
    const { g } = this;
    const age = e.age;
    const pop = age < 0.18 ? popOut(age / 0.18) : 1;
    const alpha = clamp((e.dur - age) / 0.35, 0, 1) * clamp(age / 0.05, 0, 1);
    if (alpha <= 0.01 || pop <= 0.01) return;
    const side = f >= 0 ? -1 : 1; // på baksiden av hodet (bort fra den veien figuren ser)
    const t = this.p.time || 0;
    const lw = this.lw;
    g.save();
    g.globalAlpha *= alpha;
    // Nærbilde: symbolet flyttes ned ved siden av hodet hvis det ellers havner utenfor bildet.
    const M = typeof g.getTransform === 'function' ? g.getTransform() : null;
    if (M) {
      const top = M.d * (-1.8 * r) + M.f;
      const minY = (g.canvas?.height || 1080) * 0.05;
      const k = Math.hypot(M.c, M.d) || 1;
      if (top < minY) {
        const dy = Math.min((minY - top) / k, 1.3 * r);
        g.translate(side * dy * 0.5, dy);
      }
    }
    const inkFill = (color, w = 1) => {
      g.fillStyle = color;
      g.fill();
      g.lineWidth = lw * w;
      g.strokeStyle = INK;
      g.stroke();
    };
    const star = (x, y, R, k = 0.38, n = 4) => {
      g.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const a = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2;
        const rr = i % 2 ? R * k : R;
        if (i) g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
        else g.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
      }
      g.closePath();
    };
    const bang = (x, y, sc, rot) => {
      g.save();
      g.translate(x, y);
      g.rotate(rot);
      g.scale(sc, sc);
      g.beginPath();
      g.moveTo(-0.15 * r, -0.62 * r);
      g.lineTo(0.15 * r, -0.62 * r);
      g.lineTo(0.06 * r, 0.1 * r);
      g.lineTo(-0.06 * r, 0.1 * r);
      g.closePath();
      inkFill('#ffd23f', 1.1);
      g.beginPath();
      g.arc(0, 0.3 * r, 0.1 * r, 0, Math.PI * 2);
      inkFill('#ffd23f', 1.1);
      g.restore();
    };
    const foreheadLines = (color, a) => {
      g.save();
      g.globalAlpha *= a;
      g.lineWidth = lw * 1.3;
      g.strokeStyle = color;
      for (let i = -2; i <= 2; i++) {
        const x = i * r * 0.16 + f * r * 0.2;
        g.beginPath();
        g.moveTo(x, -r * 0.78 + Math.abs(i) * r * 0.06);
        g.lineTo(x, -r * 0.36);
        g.stroke();
      }
      g.restore();
    };
    switch (e.type) {
      case 'exclaim':
        bang(side * r * 0.95, -r * 1.25, pop * 1.05, side * -0.22 + Math.sin(t * 18) * 0.04 * (age < 0.5 ? 1 : 0));
        break;
      case 'shock':
        foreheadLines('#4a6fd0', 0.55);
        bang(side * r * 0.85, -r * 1.25, pop * 0.95, side * -0.3);
        bang(side * r * 1.25, -r * 1.15, pop * 0.8, side * -0.45);
        break;
      case 'question': {
        g.save();
        g.translate(side * r * 0.95, -r * 1.3);
        g.scale(pop, pop);
        g.rotate(side * -0.15 + Math.sin(t * 3) * 0.08);
        const path = () => {
          g.beginPath();
          g.moveTo(-0.2 * r, -0.32 * r);
          g.bezierCurveTo(-0.2 * r, -0.66 * r, 0.26 * r, -0.66 * r, 0.24 * r, -0.33 * r);
          g.bezierCurveTo(0.22 * r, -0.12 * r, 0, -0.12 * r, 0, 0.08 * r);
        };
        path();
        g.lineCap = 'round';
        g.lineWidth = 0.15 * r + lw * 2.2;
        g.strokeStyle = INK;
        g.stroke();
        path();
        g.lineWidth = 0.15 * r;
        g.strokeStyle = '#6ec1ff';
        g.stroke();
        g.beginPath();
        g.arc(0, 0.3 * r, 0.095 * r, 0, Math.PI * 2);
        inkFill('#6ec1ff', 1.1);
        g.restore();
        break;
      }
      case 'idea': {
        const x = side * r * 0.2;
        const y = -r * 1.55;
        const glow = 0.5 + 0.5 * Math.sin(t * 9);
        g.save();
        g.translate(x, y);
        g.scale(pop, pop);
        g.lineWidth = lw * 1.1;
        g.strokeStyle = INK;
        for (let i = 0; i < 7; i++) {
          const a = -Math.PI / 2 + (i - 3) * 0.42;
          g.beginPath();
          g.moveTo(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42 - r * 0.05);
          g.lineTo(Math.cos(a) * r * (0.56 + 0.06 * glow), Math.sin(a) * r * (0.56 + 0.06 * glow) - r * 0.05);
          g.stroke();
        }
        g.beginPath();
        g.arc(0, -r * 0.08, r * 0.3, 0, Math.PI * 2);
        inkFill('#fff176', 1.1);
        g.beginPath();
        g.rect(-r * 0.13, r * 0.18, r * 0.26, r * 0.16);
        inkFill('#b0b7c3', 1);
        g.beginPath();
        g.arc(-r * 0.1, -r * 0.17, r * 0.08, 0, Math.PI * 2);
        g.fillStyle = '#ffffff';
        g.fill();
        g.restore();
        break;
      }
      case 'heart': {
        for (const [dx, dy, sc, ph] of [
          [0.95, -1.25, 1, 0],
          [1.35, -0.85, 0.6, 1.3],
        ]) {
          const rise = ((age * 0.35 + ph * 0.1) % 1) * r * 0.3;
          g.save();
          g.translate(side * r * dx, r * dy - rise);
          const k = pop * sc * (1 + 0.08 * Math.sin(t * 10 + ph));
          g.scale(k, k);
          g.beginPath();
          g.moveTo(0, r * 0.28);
          g.bezierCurveTo(-r * 0.5, -r * 0.05, -r * 0.26, -r * 0.48, 0, -r * 0.22);
          g.bezierCurveTo(r * 0.26, -r * 0.48, r * 0.5, -r * 0.05, 0, r * 0.28);
          g.closePath();
          inkFill('#ff4f7b', 1.1);
          g.restore();
        }
        break;
      }
      case 'sparkle': {
        for (const [dx, dy, sc, ph] of [
          [-1.05, -0.95, 0.9, 0],
          [1.1, -1.0, 1, 1.7],
          [0.05, -1.55, 0.75, 3.1],
        ]) {
          const k = pop * sc * (0.65 + 0.35 * Math.abs(Math.sin(t * 7 + ph)));
          star(dx * r, dy * r, r * 0.26 * k, 0.32);
          inkFill('#fff3a0', 0.9);
        }
        break;
      }
      case 'steam': {
        for (const sd of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            const u = (age * 1.6 + i / 3) % 1;
            const x = sd * r * (0.75 + u * 0.35);
            const y = -r * (0.75 + u * 0.75);
            g.save();
            g.globalAlpha *= 1 - u;
            g.beginPath();
            g.arc(x, y, r * (0.1 + u * 0.16), 0, Math.PI * 2);
            inkFill('#f4f4f6', 0.8);
            g.restore();
          }
        }
        break;
      }
      case 'gloom': {
        foreheadLines('#4a5a8a', 0.4);
        const x = side * r * 0.15;
        const y = -r * 1.65;
        g.save();
        g.translate(x, y);
        g.scale(pop, pop);
        g.lineWidth = lw * 0.9;
        g.strokeStyle = '#4f6fb0';
        for (let i = 0; i < 4; i++) {
          const u = (t * 1.8 + i * 0.27) % 1;
          g.beginPath();
          g.moveTo((i - 1.5) * r * 0.18, r * 0.18 + u * r * 0.35);
          g.lineTo((i - 1.5) * r * 0.18 - r * 0.03, r * 0.28 + u * r * 0.35);
          g.stroke();
        }
        g.beginPath();
        g.arc(-r * 0.25, 0, r * 0.2, 0, Math.PI * 2);
        g.arc(r * 0.02, -r * 0.1, r * 0.25, 0, Math.PI * 2);
        g.arc(r * 0.28, 0.01 * r, r * 0.19, 0, Math.PI * 2);
        g.lineWidth = lw * 2.2;
        g.strokeStyle = INK;
        g.stroke();
        g.fillStyle = '#6b6f84';
        g.fill();
        g.restore();
        break;
      }
      case 'sweatdrop': {
        const x = side * r * 0.98;
        const y = -r * 0.62 + Math.min(age, 0.8) * r * 0.25;
        g.save();
        g.translate(x, y);
        g.scale(pop, pop);
        g.beginPath();
        g.moveTo(0, -r * 0.3);
        g.bezierCurveTo(r * 0.2, -r * 0.02, r * 0.17, r * 0.2, 0, r * 0.2);
        g.bezierCurveTo(-r * 0.17, r * 0.2, -r * 0.2, -r * 0.02, 0, -r * 0.3);
        g.closePath();
        inkFill('#9fd8ff', 1);
        g.beginPath();
        g.arc(-r * 0.05, r * 0.06, r * 0.04, 0, Math.PI * 2);
        g.fillStyle = '#ffffff';
        g.fill();
        g.restore();
        break;
      }
      case 'laugh': {
        g.lineWidth = lw * 1.2;
        g.strokeStyle = INK;
        for (const sd of [-1, 1]) {
          for (let i = 0; i < 3; i++) {
            const a = -0.5 + i * 0.5;
            const k = 0.8 + 0.15 * Math.sin(t * 16 + i);
            g.beginPath();
            g.moveTo(sd * r * (1.05 + 0.0 * k) * Math.cos(a), r * 0.95 * Math.sin(a) - r * 0.1);
            g.lineTo(sd * r * (1.05 + 0.3 * k) * Math.cos(a), r * (0.95 + 0.3 * k) * Math.sin(a) - r * 0.1);
            g.stroke();
          }
        }
        break;
      }
      case 'shout': {
        const fs = f >= 0 ? 1 : -1;
        g.lineWidth = lw * 1.3;
        g.strokeStyle = INK;
        for (let i = 0; i < 4; i++) {
          const a = (i - 1.5) * 0.32;
          const k = 0.75 + 0.25 * Math.sin(t * 20 + i * 1.3);
          const x0 = fs * r * 1.05;
          const y0 = r * 0.4;
          g.beginPath();
          g.moveTo(x0 + fs * Math.cos(a) * r * 0.15, y0 + Math.sin(a) * r * 0.15);
          g.lineTo(x0 + fs * Math.cos(a) * r * (0.15 + 0.4 * k * pop), y0 + Math.sin(a) * r * (0.15 + 0.4 * k * pop));
          g.stroke();
        }
        break;
      }
      case 'dizzy': {
        for (let i = 0; i < 3; i++) {
          const a = t * 5 + (i * Math.PI * 2) / 3;
          const x = Math.cos(a) * r * 0.85;
          const y = -r * 1.08 + Math.sin(a) * r * 0.2;
          star(x, y, r * 0.17 * pop, 0.45, 5);
          inkFill('#ffe14a', 0.8);
        }
        break;
      }
      default:
        break;
    }
    g.restore();
  }
}
