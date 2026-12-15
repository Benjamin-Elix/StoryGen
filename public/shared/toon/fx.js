// Tegnefilm-effekter rundt figurene: treff i slåsskamper («POW!»-smell, gnister, piler), støvskyer når
// figurene løper og lander, fartsstreker, kamerarist og rask innzooming på dramatiske øyeblikk.
// Alt regnes ut fra tiden t og planen for scenen (anim.js), så hvert bilde kan tegnes for seg.
import { clamp, lerp, hash01, easeOutCubic } from '../rng.js';
import { INK } from './draw.js';
import { fontStack } from '../fonts.js';

const TAU = Math.PI * 2;
const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a));
  return u * u * (3 - 2 * u);
};

/** Kamerarist (piksler) fra treff og smell i planen. */
export function planShake(plan, t, H) {
  let x = 0;
  let y = 0;
  for (const s of plan.shakes || []) {
    const d = t - s.t;
    if (d < 0 || d > s.dur) continue;
    const k = 1 - d / s.dur;
    const m = H * 0.006 * s.amp * k * k;
    x += Math.sin(d * 83 + s.t) * m;
    y += Math.cos(d * 67 + s.t * 1.7) * m;
  }
  return x || y ? { x, y } : null;
}

/** Rask innzooming (andel) på dramatiske øyeblikk: kjapt inn, rolig ut igjen. */
export function planPunch(plan, t) {
  let z = 0;
  for (const p of plan.punches || []) {
    const d = t - p.t;
    if (d < 0 || d > 1.6) continue;
    const v = d < 0.12 ? easeOutCubic(d / 0.12) : 1 - smooth(0.35, 1.6, d);
    z = Math.max(z, p.amp * v);
  }
  return z;
}

// ------------------------------------------------------------------ hjelpere

function burst(ctx, x, y, R, spikes, rot, seed, colors, lw) {
  ctx.lineJoin = 'miter';
  for (const [k, col] of colors) {
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = rot + (i / (spikes * 2)) * TAU;
      const rr = R * k * (i % 2 ? 0.5 + 0.12 * hash01(seed + i) : 0.85 + 0.3 * hash01(seed + i * 7));
      const px = x + Math.cos(a) * rr;
      const py = y + Math.sin(a) * rr;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = col;
    ctx.fill();
    if (k === colors[0][0]) {
      ctx.lineWidth = lw;
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
  }
  ctx.lineJoin = 'round';
}

function comicText(ctx, text, x, y, size, rot, fill, lw, pop) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(pop, pop);
  ctx.font = `${Math.round(size)}px ${fontStack('SG Luckiest')}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lw * 2.6;
  ctx.strokeStyle = INK;
  ctx.strokeText(text, 0, 0);
  ctx.fillStyle = fill;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function speedLines(ctx, x, y, R, rot, spread, n, seed, lw, alpha) {
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.lineCap = 'round';
  for (let i = 0; i < n; i++) {
    const a = rot + (hash01(seed + i * 13) - 0.5) * spread;
    const r0 = R * (0.9 + 0.3 * hash01(seed + i * 29));
    const r1 = r0 + R * (0.35 + 0.4 * hash01(seed + i * 31));
    ctx.beginPath();
    ctx.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
    ctx.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
    ctx.stroke();
  }
  ctx.restore();
}

// En liten støvsky: tre runde klumper i hverandre, lys oppe og litt mørkere nede.
function puff(ctx, x, y, r, alpha, lw, color = '#efe4d0') {
  if (alpha <= 0.01 || r <= 0.5) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const blobs = [
    [x - r * 0.55, y + r * 0.15, r * 0.7],
    [x + r * 0.5, y + r * 0.2, r * 0.62],
    [x, y - r * 0.15, r * 0.85],
  ];
  ctx.beginPath();
  for (const [bx, by, br] of blobs) {
    ctx.moveTo(bx + br, by);
    ctx.arc(bx, by, br, 0, TAU);
  }
  // Omrisset først (tykt), så fyllet oppå: bare ytterkanten synes.
  ctx.lineWidth = lw * 2;
  ctx.strokeStyle = 'rgba(70,55,45,0.55)';
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.45, r * 0.9, r * 0.3, 0, 0, TAU);
  ctx.fillStyle = 'rgba(120,100,80,0.18)';
  ctx.fill();
  ctx.restore();
}

const HIT_WORDS = ['POW!', 'BAM!', 'WHAM!', 'THWACK!', 'BONK!', 'SMACK!', 'KAPOW!'];

// ------------------------------------------------------------------ offentlig

/**
 * Hvor figurene står på skjermen: { k → { x, gy, scale, dir, A, pose } }.
 * @param {Array} poses   fra scenePoses ({ A, x, pose })
 * @param {(x:number)=>number} screenX  plass i bildet (andel) → piksler
 */
export function actorSpots(poses, screenX, gy, scale) {
  const out = new Map();
  for (const q of poses) out.set(q.A.k, { x: screenX(q.x) + (q.pose.x || 0) * scale, gy: gy - (q.pose.y || 0) * scale, ground: gy, scale, A: q.A, pose: q.pose });
  return out;
}

/**
 * Støv og fartsstreker bak figurene (tegnes før figurene).
 * @param {object} o { plan, t, spots, W, H, k (strek-skala), screenX }
 */
export function drawBehind(ctx, o) {
  const { plan, t, spots, lw, screenX } = o;
  for (const A of plan.actors) {
    const sp = spots.get(A.k);
    if (!sp) continue;
    const S = sp.scale;
    // Fartsstreker bak en figur som løper.
    for (const p of A.path) {
      if (p.mode !== 'run' || t < p.t0 || t > p.t1) continue;
      const dir = Math.sign(p.x1 - p.x0) || 1;
      const a = clamp(Math.min(t - p.t0, p.t1 - t) / 0.15);
      ctx.save();
      ctx.globalAlpha *= 0.8 * a;
      ctx.lineWidth = lw * 1.1;
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      for (let i = 0; i < 5; i++) {
        const yy = sp.gy - S * (0.14 + 0.12 * i + 0.03 * hash01(i * 7 + Math.floor(t * 12)));
        const len = S * (0.18 + 0.2 * hash01(i * 11 + Math.floor(t * 12)));
        const x0 = sp.x - dir * S * (0.2 + 0.04 * (i % 3));
        ctx.beginPath();
        ctx.moveTo(x0, yy);
        ctx.lineTo(x0 - dir * len, yy);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Støvskyer: når figuren setter av / stopper (løping) og lander etter et hopp.
    const clouds = [];
    for (const d of A.dust || []) clouds.push({ t: d.t, x: screenX(d.x), dir: d.dir, big: d.stop });
    for (const j of A.jumps || []) clouds.push({ t: j + 0.5, x: sp.x, dir: 0, big: false });
    for (const c of clouds) {
      const age = t - c.t;
      if (age < 0 || age > 0.75) continue;
      const u = age / 0.75;
      const n = c.big ? 5 : 3;
      for (let i = 0; i < n; i++) {
        const side = c.dir ? -c.dir : i % 2 ? 1 : -1;
        const spread = (0.15 + 0.5 * u) * S * (0.5 + 0.5 * hash01(i * 17 + c.t * 10));
        const x = c.x + side * spread * (0.6 + 0.4 * (i / n)) + (c.dir ? -c.dir * S * 0.05 * i : 0);
        const y = sp.ground - S * (0.02 + 0.06 * u + 0.025 * i * u);
        puff(ctx, x, y, S * (0.035 + 0.05 * u) * (c.big ? 1.2 : 1), (1 - u) * 0.9, lw * 0.6);
      }
    }
    // Glir bakover etter et kraftig treff: støv ved føttene.
    for (const f of plan.fx || []) {
      if (f.type !== 'big' || f.def !== A.k) continue;
      const age = t - f.t;
      if (age < 0.05 || age > 0.7) continue;
      const u = age / 0.7;
      for (let i = 0; i < 3; i++) puff(ctx, sp.x + (i - 1) * S * 0.08, sp.ground - S * 0.03 * (1 + u), S * (0.03 + 0.04 * u), (1 - u) * 0.8, lw * 0.6);
    }
  }
}

/**
 * Treff, blokkeringer, unnvikelser og piler i slåsskampen (tegnes foran figurene).
 * @param {object} o { plan, t, spots, lw, H }
 */
export function drawFront(ctx, o) {
  const { plan, t, spots, lw } = o;
  for (const [n, f] of (plan.fx || []).entries()) {
    const att = spots.get(f.att);
    const def = spots.get(f.def);
    if (!att || !def) continue;
    const age = t - f.t;
    const S = def.scale;
    const dir = Math.sign(def.x - att.x) || 1;
    const chestY = def.gy + S * (def.A.m.shY + 0.05);
    const headY = def.gy + S * (def.A.m.shY - 0.03 - 0.83 * def.A.m.headR);
    const cx = def.x - dir * S * 0.12;
    const cy = lerp(chestY, headY, f.type === 'big' ? 0.7 : 0.45);
    // Pil i lufta (bue).
    if (f.bow) {
      const t0 = f.start + f.w;
      if (t >= t0 && t < f.t) {
        const u = (t - t0) / (f.t - t0);
        const sx = att.x + dir * S * 0.4;
        const sy = att.gy + S * (att.A.m.shY + 0.03);
        const x = lerp(sx, cx, u);
        const y = lerp(sy, cy, u) - Math.sin(u * Math.PI) * S * 0.05;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(cy - sy, cx - sx));
        ctx.lineCap = 'round';
        ctx.lineWidth = lw * 2.6;
        ctx.strokeStyle = INK;
        ctx.beginPath();
        ctx.moveTo(-S * 0.28, 0);
        ctx.lineTo(0, 0);
        ctx.stroke();
        ctx.lineWidth = lw * 1.1;
        ctx.strokeStyle = '#b07a45';
        ctx.stroke();
        // Fjær bak
        ctx.lineWidth = lw * 0.9;
        ctx.strokeStyle = INK;
        ctx.fillStyle = '#e8e2d6';
        for (const sgn of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(-S * 0.27, 0);
          ctx.lineTo(-S * 0.31, sgn * S * 0.03);
          ctx.lineTo(-S * 0.23, sgn * S * 0.012);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.moveTo(0, -S * 0.028);
        ctx.lineTo(S * 0.06, 0);
        ctx.lineTo(0, S * 0.028);
        ctx.closePath();
        ctx.fillStyle = '#b8c0c8';
        ctx.fill();
        ctx.lineWidth = lw;
        ctx.stroke();
        ctx.globalAlpha *= 0.6;
        speedLines(ctx, -S * 0.3, 0, S * 0.05, Math.PI, 0.5, 3, n * 31, lw * 0.6, 1);
        ctx.restore();
      }
    }
    if (age < 0 || age > 0.5) continue;
    const seed = n * 101 + 7 + (plan.index || 0) * 977;
    if (f.type === 'hit' || f.type === 'big') {
      const big = f.type === 'big';
      const grow = age < 0.05 ? age / 0.05 : 1 - smooth(0.12, 0.32, age) * 0.85;
      const R = S * (big ? 0.2 : 0.13) * grow;
      if (age < 0.32) {
        burst(ctx, cx, cy, R, big ? 14 : 10, hash01(seed) * TAU, seed, [
          [1, '#ffffff'],
          [0.78, '#ffd23f'],
          [0.45, '#ff8a2a'],
        ], lw * 1.2);
        speedLines(ctx, cx, cy, R * 1.05, dir > 0 ? 0 : Math.PI, TAU * 0.9, big ? 12 : 8, seed, lw * 0.9, 1 - age / 0.32);
      }
      // Tekst («POW!») på de fleste treff.
      if (big || hash01(seed + 3) < 0.6) {
        const pop = age < 0.08 ? 0.4 + 0.75 * easeOutCubic(age / 0.08) : 1.15 - 0.15 * smooth(0.08, 0.2, age);
        const a = 1 - smooth(0.36, 0.5, age);
        ctx.save();
        ctx.globalAlpha *= a;
        const word = HIT_WORDS[Math.floor(hash01(seed + 5) * HIT_WORDS.length)];
        comicText(ctx, word, cx + dir * S * 0.08, cy - S * (big ? 0.32 : 0.24), S * (big ? 0.2 : 0.14), (hash01(seed + 9) - 0.5) * 0.5, big ? '#ff4d3d' : '#ffd23f', lw * 1.3, pop);
        ctx.restore();
      }
    } else if (f.type === 'block') {
      // Gnister (våpen mot våpen/skjold) eller et lite smell.
      const u = age / 0.35;
      if (age < 0.35) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 0; i < 9; i++) {
          const a = (dir > 0 ? Math.PI : 0) + (hash01(seed + i) - 0.5) * 2.6;
          const r0 = S * (0.02 + 0.1 * u);
          const r1 = r0 + S * 0.06 * (1 - u) + S * 0.02;
          ctx.globalAlpha = 1 - u;
          ctx.lineWidth = lw * 1.4;
          ctx.strokeStyle = f.armed ? '#ffe680' : '#ffffff';
          ctx.beginPath();
          ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
          ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
          ctx.stroke();
        }
        ctx.restore();
        if (age < 0.12) burst(ctx, cx, cy, S * 0.06 * (1 - age / 0.12), 8, seed, seed, [[1, f.armed ? '#fff6c0' : '#ffffff']], lw);
      }
      if (f.armed && age < 0.45) {
        const pop = age < 0.07 ? 0.5 + 0.6 * easeOutCubic(age / 0.07) : 1.1 - 0.1 * smooth(0.07, 0.2, age);
        ctx.save();
        ctx.globalAlpha *= 1 - smooth(0.3, 0.45, age);
        comicText(ctx, 'CLANG!', cx, cy - S * 0.22, S * 0.11, (hash01(seed + 9) - 0.5) * 0.4, '#cfe3ff', lw * 1.2, pop);
        ctx.restore();
      }
    } else if (f.type === 'dodge') {
      // «Vsjjj»: fartsbuer der slaget gikk.
      if (age < 0.3) {
        ctx.save();
        ctx.globalAlpha *= 1 - age / 0.3;
        ctx.lineWidth = lw * 1.1;
        ctx.strokeStyle = INK;
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          const r = S * (0.14 + i * 0.05);
          ctx.arc(cx - dir * S * 0.05, cy - S * 0.05, r, dir > 0 ? -1.2 : Math.PI - 0.3, dir > 0 ? 0.3 : Math.PI + 1.2);
          ctx.stroke();
        }
        ctx.restore();
      }
      if (age < 0.4 && hash01(seed + 4) < 0.55) {
        ctx.save();
        ctx.globalAlpha *= 1 - smooth(0.28, 0.4, age);
        comicText(ctx, 'MISS!', cx, cy - S * 0.28, S * 0.1, (hash01(seed + 9) - 0.5) * 0.4, '#ffffff', lw * 1.1, 1);
        ctx.restore();
      }
    }
  }
}
