// Forgrunn i tegnefilm-scener ute: uskarpe gresstuster, busker og steiner nederst i hjørnene, foran figurene.
// De glir litt mer enn bakgrunnen når kameraet beveger seg (som et lag nærmere kameraet) og vaier i vinden.
// Fargene hentes fra bakken i bakgrunnsbildet, så forgrunnen hører hjemme i bildet.
import { clamp, lerp, hash01, mulberry32 } from '../rng.js';

const TAU = Math.PI * 2;

/** Gjennomsnittsfargen nederst i bildet (bakken). */
function groundColor(createCanvas, img, crop) {
  const cw = 16;
  const ch = 6;
  const c = createCanvas(cw, ch);
  const g = c.getContext('2d');
  const sx = crop.x * img.width;
  const sy = (crop.y + crop.h * 0.72) * img.height;
  g.drawImage(img, sx, sy, crop.w * img.width, crop.h * 0.28 * img.height, 0, 0, cw, ch);
  const d = g.getImageData(0, 0, cw, ch).data;
  let r = 0;
  let gg = 0;
  let b = 0;
  for (let i = 0; i < d.length; i += 4) {
    r += d[i];
    gg += d[i + 1];
    b += d[i + 2];
  }
  const n = d.length / 4;
  return [r / n, gg / n, b / n];
}

const rgb = (v, a = 1) => `rgba(${v.map((x) => Math.round(clamp(x, 0, 255))).join(',')},${a})`;
const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

function tuft(g, x, base, h, n, rand, col, tip, lean) {
  for (let i = 0; i < n; i++) {
    const u = n > 1 ? i / (n - 1) - 0.5 : 0;
    const bh = h * (0.55 + 0.45 * rand()) * (1 - Math.abs(u) * 0.5);
    const bw = h * (0.07 + 0.05 * rand());
    const bx = x + u * h * 0.5 + (rand() - 0.5) * h * 0.08;
    const bend = (u * 0.9 + lean + (rand() - 0.5) * 0.4) * bh * 0.45;
    const gr = g.createLinearGradient(0, base, 0, base - bh);
    gr.addColorStop(0, rgb(col));
    gr.addColorStop(1, rgb(mixc(col, tip, 0.2 + 0.25 * rand())));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(bx - bw / 2, base);
    g.quadraticCurveTo(bx - bw * 0.2 + bend * 0.35, base - bh * 0.6, bx + bend, base - bh);
    g.quadraticCurveTo(bx + bw * 0.2 + bend * 0.35, base - bh * 0.6, bx + bw / 2, base);
    g.closePath();
    g.fill();
  }
}

function rock(g, x, base, w, h, rand, col, light) {
  const pts = [];
  const N = 9;
  for (let i = 0; i < N; i++) {
    const a = Math.PI + (i / (N - 1)) * Math.PI; // øvre halvdel (fra venstre til høyre over toppen)
    const rr = 0.82 + 0.3 * rand();
    pts.push([x + Math.cos(a) * w * 0.5 * rr, base + Math.sin(a) * h * rr]);
  }
  g.beginPath();
  g.moveTo(x - w * 0.55, base + 2);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[i + 1];
    g.quadraticCurveTo(ax, ay, (ax + bx) / 2, (ay + by) / 2);
  }
  g.lineTo(x + w * 0.55, base + 2);
  g.closePath();
  const gr = g.createLinearGradient(x - w * 0.3, base - h, x + w * 0.2, base);
  gr.addColorStop(0, rgb(light));
  gr.addColorStop(0.55, rgb(col));
  gr.addColorStop(1, rgb(mixc(col, [0, 0, 0], 0.35)));
  g.fillStyle = gr;
  g.fill();
}

function bush(g, x, base, w, h, rand, col, light) {
  const n = 6;
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) - 0.5;
    const r = h * (0.32 + 0.18 * rand()) * (1 - Math.abs(u) * 0.6);
    const cx = x + u * w * 0.8;
    const cy = base - r * 0.7 - (1 - Math.abs(u) * 1.6) * h * 0.35;
    const gr = g.createRadialGradient(cx - r * 0.3, cy - r * 0.4, r * 0.1, cx, cy, r);
    gr.addColorStop(0, rgb(light));
    gr.addColorStop(1, rgb(col));
    g.fillStyle = gr;
    g.beginPath();
    g.arc(cx, cy, r, 0, TAU);
    g.fill();
  }
}

/**
 * Lager forgrunnen for ett bildeutsnitt (tegnes én gang, flyttes per bilde).
 * @param {(w:number,h:number)=>any} createCanvas
 * @param {object} o { W, H, img, crop, seed, portrait, left, right }  left/right: tegn i det hjørnet
 * @returns {{ c:any, w:number, h:number } | null}
 */
export function buildForeground(createCanvas, o) {
  const { W, H, img, seed, portrait } = o;
  if (!img || !img.width || (!o.left && !o.right)) return null;
  const ground = groundColor(createCanvas, img, o.crop || { x: 0, y: 0, w: 1, h: 1 });
  // Forgrunnen er nærmere kameraet og i skyggen: mørkere og litt mettere enn bakken.
  const base = mixc(ground, [12, 16, 12], 0.7);
  const tip = mixc(ground, [255, 240, 200], 0.05);
  const sh = Math.round(H * (portrait ? 0.24 : 0.4));
  const sw = Math.round(W * 1.12);
  const c = createCanvas(sw, sh);
  const g = c.getContext('2d');
  const rand = mulberry32(seed >>> 0);
  const blur = Math.max(1, Math.round(H * 0.0042));
  try {
    g.filter = `blur(${blur}px)`;
  } catch {
    /* uten uskarphet */
  }
  const unit = portrait ? W * 0.16 : H * 0.2;
  const ox = (sw - W) / 2;
  const sides = [];
  if (o.left) sides.push(-1);
  if (o.right) sides.push(1);
  for (const s of sides) {
    const edge = s < 0 ? ox : ox + W;
    const kind = rand();
    const lean = -s * 0.25;
    // En stein eller busk ytterst i hjørnet, gress foran og rundt.
    if (kind < 0.45) {
      rock(g, edge - s * unit * 0.25, sh + 4, unit * (1.3 + 0.6 * rand()), unit * (0.45 + 0.25 * rand()), rand, mixc(base, [30, 30, 34], 0.3), mixc(base, ground, 0.3));
    } else if (kind < 0.8) {
      bush(g, edge - s * unit * 0.2, sh + 4, unit * (1.4 + 0.5 * rand()), unit * (0.9 + 0.3 * rand()), rand, mixc(base, [10, 30, 10], 0.2), mixc(base, ground, 0.28));
    }
    // Gresstuster: høyest ytterst i hjørnet, lavere innover.
    const tufts = 4 + Math.floor(rand() * 3);
    for (let i = 0; i < tufts; i++) {
      const d = (i / tufts) * unit * (1.7 + rand() * 0.5);
      const x = edge - s * (d - unit * 0.35);
      const h = unit * (0.95 + 0.65 * rand()) * (1 - (i / tufts) * 0.55);
      tuft(g, x, sh + 2, h, 10 + Math.floor(rand() * 7), rand, mixc(base, [0, 0, 0], rand() * 0.2), tip, lean);
    }
  }
  try {
    g.filter = 'none';
  } catch {
    /* */
  }
  return { c, w: sw, h: sh };
}

/**
 * Tegner forgrunnen ved tid t.
 * @param {object} o { W, H, t, pan (bakgrunnens forskyvning i piksler), zoom (bakgrunnens ekstra zoom, 1 = ingen), seed }
 */
export function drawForeground(ctx, fg, o) {
  if (!fg) return;
  const { W, H, t } = o;
  // Nærmere kameraet: flytter seg ~1,7 ganger så mye som bakgrunnen.
  const dx = (o.pan || 0) * 1.7;
  const k = 1 + ((o.zoom || 1) - 1) * 1.8;
  const sway = 0.018 * Math.sin(t * 1.15 + (o.seed % 7)) + 0.008 * Math.sin(t * 2.7 + 1);
  ctx.save();
  ctx.translate(W / 2 + dx, H + H * 0.004);
  ctx.scale(k, k);
  ctx.transform(1, 0, -sway, 1, 0, 0);
  ctx.drawImage(fg.c, -fg.w / 2, -fg.h);
  ctx.restore();
}

/** Lite hjelpemiddel: et tall fra 0 til 1 per utsnitt (for variasjon mellom utsnittene). */
export const shotSeed = (seed, idx, k) => Math.floor(hash01(seed * 0.001 + idx * 97 + k * 13) * 2 ** 31);
