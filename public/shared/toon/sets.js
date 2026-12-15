// Ting i tegnefilm-scenen som figurene bruker: bål (varmer hendene), bord og talerstol (lener seg på,
// slår i), trone, stein og kasser (sitter på, gjemmer seg bak). Tegnes i samme strek som figurene.
// Mål i figur-enheter (S = figurens skala i piksler), y oppover er negativt.
import { hash01 } from '../rng.js';
import { INK } from './draw.js';

const TAU = Math.PI * 2;

// Høyden på bordplaten og talerstolen (figur-enheter over bakken).
export const TABLE_H = 0.36;
export const PODIUM_H = 0.46;

/** Tegnes foran figurene (bord, talerstol, kasser å gjemme seg bak) eller bak dem. */
export function setInFront(plan) {
  return plan.set === 'table' || plan.set === 'podium' || (plan.set === 'crates' && plan.hide);
}

function inkFill(g, fill, lw) {
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = lw;
  g.strokeStyle = INK;
  g.stroke();
}

function rrect(g, x, y, w, h, r) {
  const q = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  g.beginPath();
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

// ------------------------------------------------------------------ bål

function flame(g, x, base, w, h, sway, color) {
  g.beginPath();
  g.moveTo(x - w, base);
  g.bezierCurveTo(x - w * 1.1, base - h * 0.45, x - w * 0.2 + sway * 0.5, base - h * 0.7, x + sway, base - h);
  g.bezierCurveTo(x + w * 0.3 + sway * 0.5, base - h * 0.65, x + w * 1.1, base - h * 0.4, x + w, base);
  g.closePath();
  g.fillStyle = color;
  g.fill();
}

function campfire(g, x, gy, S, t, lw) {
  // Steiner i ring
  for (let i = 0; i < 7; i++) {
    const a = Math.PI + (i / 6) * Math.PI;
    const sx = x + Math.cos(a) * S * 0.2;
    const sy = gy - S * 0.012 + Math.sin(a) * S * 0.03;
    g.beginPath();
    g.ellipse(sx, sy, S * 0.045, S * 0.028, 0, 0, TAU);
    inkFill(g, i % 2 ? '#8b8f96' : '#a3a7ad', lw * 0.8);
  }
  // Vedkubber i kryss
  g.save();
  for (const [rot, col] of [
    [-0.32, '#7a4a28'],
    [0.32, '#8a5630'],
  ]) {
    g.save();
    g.translate(x, gy - S * 0.035);
    g.rotate(rot);
    rrect(g, -S * 0.17, -S * 0.026, S * 0.34, S * 0.052, S * 0.024);
    inkFill(g, col, lw);
    g.beginPath();
    g.ellipse(S * 0.17, 0, S * 0.012, S * 0.024, 0, 0, TAU);
    inkFill(g, '#c99a62', lw * 0.6);
    g.restore();
  }
  g.restore();
  // Flammer (tre lag som flakker i ulikt tempo)
  const base = gy - S * 0.05;
  const f1 = Math.sin(t * 9.1) * 0.5 + Math.sin(t * 14.3 + 1) * 0.3 + Math.sin(t * 23 + 2) * 0.2;
  const f2 = Math.sin(t * 11.7 + 3) * 0.5 + Math.sin(t * 17.9) * 0.5;
  const H0 = S * (0.3 + 0.03 * f1);
  g.save();
  g.lineJoin = 'round';
  // Ytterste flamme med strek
  g.beginPath();
  const w0 = S * 0.11;
  const sw0 = S * 0.03 * f2;
  g.moveTo(x - w0, base);
  g.bezierCurveTo(x - w0 * 1.15, base - H0 * 0.45, x - w0 * 0.25 + sw0 * 0.5, base - H0 * 0.72, x + sw0, base - H0);
  g.bezierCurveTo(x + w0 * 0.3 + sw0 * 0.5, base - H0 * 0.65, x + w0 * 1.15, base - H0 * 0.4, x + w0, base);
  g.closePath();
  inkFill(g, '#ff5a1f', lw);
  // Sideflammer
  flame(g, x - S * 0.06, base, S * 0.05, S * (0.17 + 0.03 * f2), -S * 0.03, '#ff7a24');
  flame(g, x + S * 0.065, base, S * 0.05, S * (0.15 + 0.03 * f1), S * 0.03, '#ff7a24');
  flame(g, x, base, S * 0.07, H0 * 0.72, S * 0.02 * f1, '#ffa52e');
  flame(g, x, base, S * 0.035, H0 * 0.42, S * 0.012 * f2, '#ffe27a');
  g.restore();
  // Gnister som stiger
  for (let i = 0; i < 6; i++) {
    const period = 1.1 + hash01(i * 13) * 0.9;
    const ph = (t / period + hash01(i * 7)) % 1;
    const ex = x + (hash01(i * 31) - 0.5) * S * 0.14 + Math.sin(t * 3 + i) * S * 0.02 * ph;
    const ey = base - H0 * 0.6 - ph * S * 0.5;
    g.globalAlpha = (1 - ph) * 0.9;
    g.fillStyle = ph < 0.5 ? '#ffd23f' : '#ff8a2a';
    g.beginPath();
    g.arc(ex, ey, S * 0.008 * (1 - ph * 0.5), 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
}

/** Varmt, flakkende lys fra bålet over figurene (tegnes etter dem). */
export function drawSetLight(ctx, o) {
  const { plan, t, S, gy, screenX } = o;
  if (plan.set !== 'campfire' || plan.setX == null) return;
  const x = screenX(plan.setX);
  const f = 0.5 + 0.25 * Math.sin(t * 7.3 + 1) + 0.15 * Math.sin(t * 13.1 + 2) + 0.1 * Math.sin(t * 23.7);
  const R = S * 1.25;
  const g = ctx.createRadialGradient(x, gy - S * 0.15, S * 0.05, x, gy - S * 0.15, R);
  g.addColorStop(0, `rgba(255,170,70,${(0.2 + 0.08 * f).toFixed(3)})`);
  g.addColorStop(0.45, `rgba(255,130,50,${(0.08 + 0.04 * f).toFixed(3)})`);
  g.addColorStop(1, 'rgba(255,110,40,0)');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.fillStyle = g;
  ctx.fillRect(x - R, gy - S * 0.15 - R, R * 2, R * 2);
  ctx.restore();
}

// ------------------------------------------------------------------ bord og talerstol

function hopAt(hits, t) {
  let y = 0;
  for (const h of hits || []) {
    const d = t - h;
    if (d < 0 || d > 0.45) continue;
    y = Math.max(y, Math.sin((d / 0.45) * Math.PI) * (1 - d / 0.45));
  }
  return y;
}

function table(g, cx, gy, w, S, t, lw, hits, solo) {
  const top = gy - S * TABLE_H;
  const depth = S * 0.1; // platen sett litt ovenfra
  const th = S * 0.05;
  const x0 = cx - w / 2;
  // Bein
  for (const lx of [x0 + S * 0.06, x0 + w - S * 0.11]) {
    rrect(g, lx, top + th - 2, S * 0.05, gy - top - th + 2, S * 0.01);
    inkFill(g, '#6b4226', lw);
  }
  // Ting på bordet (hopper når noen slår i bordet)
  const hop = hopAt(hits, t) * S * 0.05;
  // Ting på bordet der hendene ikke er: alene ved bordet → kartet mellom hendene, lys og beger ytterst;
  // to ved bordet → alt i midten mellom dem.
  const mx = solo ? cx : cx - w * 0.02;
  // Platen (oversiden og forkanten)
  g.beginPath();
  g.moveTo(x0, top);
  g.lineTo(x0 + S * 0.05, top - depth);
  g.lineTo(x0 + w - S * 0.05, top - depth);
  g.lineTo(x0 + w, top);
  g.closePath();
  g.fillStyle = '#a87444';
  g.fill();
  // (kartet ligger oppå platen: tegn det på nytt over)
  g.save();
  g.beginPath();
  g.moveTo(mx - S * 0.2, top - depth * 0.15 - hop * 0.3);
  g.lineTo(mx + S * 0.16, top - depth * 0.15 - hop * 0.3);
  g.lineTo(mx + S * 0.2, top - depth * 0.85 - hop * 0.3);
  g.lineTo(mx - S * 0.14, top - depth * 0.85 - hop * 0.3);
  g.closePath();
  inkFill(g, '#ecd9a8', lw * 0.8);
  g.strokeStyle = '#c0392b';
  g.lineWidth = lw * 0.7;
  g.setLineDash([S * 0.012, S * 0.01]);
  g.beginPath();
  g.moveTo(mx - S * 0.09, top - depth * 0.4 - hop * 0.3);
  g.quadraticCurveTo(mx, top - depth * 0.8 - hop * 0.3, mx + S * 0.09, top - depth * 0.5 - hop * 0.3);
  g.stroke();
  g.setLineDash([]);
  g.restore();
  // Omriss av oversiden
  g.beginPath();
  g.moveTo(x0, top);
  g.lineTo(x0 + S * 0.05, top - depth);
  g.lineTo(x0 + w - S * 0.05, top - depth);
  g.lineTo(x0 + w, top);
  g.lineWidth = lw;
  g.strokeStyle = INK;
  g.stroke();
  // Forkanten
  rrect(g, x0 - S * 0.01, top - 1, w + S * 0.02, th, S * 0.012);
  inkFill(g, '#8a5a33', lw);
  // Lys i stake og et beger
  const cxL = solo ? cx + w * 0.36 : cx + w * 0.1;
  const cy = top - depth * 0.5 - hop;
  rrect(g, cxL - S * 0.03, cy - S * 0.012, S * 0.06, S * 0.018, S * 0.008);
  inkFill(g, '#c9a227', lw * 0.8);
  rrect(g, cxL - S * 0.014, cy - S * 0.1, S * 0.028, S * 0.09, S * 0.006);
  inkFill(g, '#f3ead8', lw * 0.8);
  const fl = Math.sin(t * 12) * S * 0.004;
  g.beginPath();
  g.ellipse(cxL + fl, cy - S * 0.122, S * 0.012, S * 0.022, 0, 0, TAU);
  g.fillStyle = '#ffb02e';
  g.fill();
  g.beginPath();
  g.ellipse(cxL + fl, cy - S * 0.116, S * 0.006, S * 0.012, 0, 0, TAU);
  g.fillStyle = '#fff2a8';
  g.fill();
  const gx = solo ? cx - w * 0.38 : cx - w * 0.11;
  const gy2 = top - depth * 0.45 - hop * 1.4;
  g.beginPath();
  g.moveTo(gx - S * 0.03, gy2 - S * 0.085);
  g.lineTo(gx + S * 0.03, gy2 - S * 0.085);
  g.quadraticCurveTo(gx + S * 0.028, gy2 - S * 0.035, gx + S * 0.006, gy2 - S * 0.03);
  g.lineTo(gx + S * 0.006, gy2 - S * 0.008);
  g.lineTo(gx + S * 0.025, gy2);
  g.lineTo(gx - S * 0.025, gy2);
  g.lineTo(gx - S * 0.006, gy2 - S * 0.008);
  g.lineTo(gx - S * 0.006, gy2 - S * 0.03);
  g.quadraticCurveTo(gx - S * 0.028, gy2 - S * 0.035, gx - S * 0.03, gy2 - S * 0.085);
  g.closePath();
  inkFill(g, '#d4a537', lw * 0.8);
}

function podium(g, cx, gy, S, t, lw, hits) {
  const h = S * PODIUM_H;
  const wB = S * 0.36;
  const wT = S * 0.46;
  const hop = hopAt(hits, t) * S * 0.015;
  // Kropp (smalner nedover)
  g.beginPath();
  g.moveTo(cx - wB / 2, gy);
  g.lineTo(cx + wB / 2, gy);
  g.lineTo(cx + wT / 2 - S * 0.02, gy - h + S * 0.04);
  g.lineTo(cx - wT / 2 + S * 0.02, gy - h + S * 0.04);
  g.closePath();
  inkFill(g, '#7a4a2a', lw);
  // Panel med emblem
  rrect(g, cx - wB * 0.32, gy - h * 0.72, wB * 0.64, h * 0.42, S * 0.015);
  inkFill(g, '#8f5a34', lw * 0.8);
  g.beginPath();
  g.arc(cx, gy - h * 0.51, S * 0.045, 0, TAU);
  inkFill(g, '#d4a537', lw * 0.8);
  g.beginPath();
  g.moveTo(cx, gy - h * 0.51 - S * 0.028);
  g.lineTo(cx + S * 0.024, gy - h * 0.51 + S * 0.016);
  g.lineTo(cx - S * 0.024, gy - h * 0.51 + S * 0.016);
  g.closePath();
  g.fillStyle = '#9b6f1c';
  g.fill();
  // Skrå plate øverst (med papir)
  g.beginPath();
  g.moveTo(cx - wT / 2, gy - h + S * 0.045 - hop);
  g.lineTo(cx + wT / 2, gy - h + S * 0.045 - hop);
  g.lineTo(cx + wT / 2 - S * 0.03, gy - h - S * 0.02 - hop);
  g.lineTo(cx - wT / 2 + S * 0.03, gy - h - S * 0.02 - hop);
  g.closePath();
  inkFill(g, '#9b6a3e', lw);
  g.beginPath();
  g.moveTo(cx - S * 0.1, gy - h + S * 0.03 - hop);
  g.lineTo(cx + S * 0.08, gy - h + S * 0.03 - hop);
  g.lineTo(cx + S * 0.065, gy - h - S * 0.008 - hop);
  g.lineTo(cx - S * 0.085, gy - h - S * 0.008 - hop);
  g.closePath();
  inkFill(g, '#f4efe2', lw * 0.6);
  // Fot
  rrect(g, cx - wB * 0.62, gy - S * 0.03, wB * 1.24, S * 0.035, S * 0.01);
  inkFill(g, '#5e3920', lw);
}

// ------------------------------------------------------------------ sitteplasser

function throne(g, cx, gy, S, seat, lw) {
  const w = S * 0.5;
  const back = S * 1.02;
  // Ryggen (høy, med spisser)
  g.beginPath();
  g.moveTo(cx - w * 0.42, gy - seat);
  g.lineTo(cx - w * 0.42, gy - back + S * 0.08);
  g.lineTo(cx - w * 0.3, gy - back);
  g.lineTo(cx - w * 0.15, gy - back + S * 0.06);
  g.lineTo(cx, gy - back - S * 0.06);
  g.lineTo(cx + w * 0.15, gy - back + S * 0.06);
  g.lineTo(cx + w * 0.3, gy - back);
  g.lineTo(cx + w * 0.42, gy - back + S * 0.08);
  g.lineTo(cx + w * 0.42, gy - seat);
  g.closePath();
  inkFill(g, '#b8862b', lw);
  // Rød pute i ryggen
  rrect(g, cx - w * 0.3, gy - back + S * 0.14, w * 0.6, back - seat - S * 0.18, S * 0.04);
  inkFill(g, '#a8243a', lw * 0.9);
  g.beginPath();
  g.arc(cx, gy - back - S * 0.06, S * 0.035, 0, TAU);
  inkFill(g, '#3fa7d6', lw * 0.8);
  // Setet og beina
  for (const lx of [cx - w * 0.46, cx + w * 0.46 - S * 0.06]) {
    rrect(g, lx, gy - seat, S * 0.06, seat, S * 0.012);
    inkFill(g, '#9a6f22', lw);
  }
  rrect(g, cx - w * 0.52, gy - seat - S * 0.02, w * 1.04, S * 0.06, S * 0.02);
  inkFill(g, '#c8962f', lw);
  // Armlener
  for (const s of [-1, 1]) {
    rrect(g, cx + s * w * 0.5 - S * 0.04, gy - seat - S * 0.14, S * 0.08, S * 0.13, S * 0.02);
    inkFill(g, '#b8862b', lw);
    g.beginPath();
    g.arc(cx + s * w * 0.5, gy - seat - S * 0.145, S * 0.03, 0, TAU);
    inkFill(g, '#d9a93c', lw * 0.8);
  }
}

function rock(g, cx, gy, S, seat, lw) {
  const w = S * 0.62;
  g.beginPath();
  g.moveTo(cx - w / 2, gy);
  g.bezierCurveTo(cx - w * 0.56, gy - seat * 0.7, cx - w * 0.34, gy - seat * 1.08, cx - w * 0.05, gy - seat * 1.04);
  g.bezierCurveTo(cx + w * 0.2, gy - seat * 1.12, cx + w * 0.52, gy - seat * 0.95, cx + w / 2, gy);
  g.closePath();
  const gr = g.createLinearGradient(cx - w / 2, gy - seat, cx + w / 2, gy);
  gr.addColorStop(0, '#a9adb3');
  gr.addColorStop(1, '#7c8188');
  g.fillStyle = gr;
  g.fill();
  g.lineWidth = lw;
  g.strokeStyle = INK;
  g.stroke();
  // Sprekker og mose
  g.lineWidth = lw * 0.6;
  g.beginPath();
  g.moveTo(cx + w * 0.15, gy - seat * 0.85);
  g.lineTo(cx + w * 0.22, gy - seat * 0.5);
  g.lineTo(cx + w * 0.17, gy - seat * 0.25);
  g.stroke();
  g.beginPath();
  g.ellipse(cx - w * 0.22, gy - seat * 0.98, w * 0.12, seat * 0.08, -0.1, 0, TAU);
  g.fillStyle = '#6f8f4a';
  g.fill();
}

function crate(g, x, y, w, h, lw) {
  rrect(g, x, y, w, h, Math.min(w, h) * 0.06);
  inkFill(g, '#b07a45', lw);
  g.lineWidth = lw * 0.8;
  g.strokeStyle = INK;
  g.beginPath();
  g.moveTo(x + w * 0.08, y + h * 0.08);
  g.lineTo(x + w * 0.92, y + h * 0.92);
  g.moveTo(x + w * 0.92, y + h * 0.08);
  g.lineTo(x + w * 0.08, y + h * 0.92);
  g.stroke();
  g.beginPath();
  g.rect(x + w * 0.06, y + h * 0.06, w * 0.88, h * 0.88);
  g.stroke();
}

function barrel(g, x, gy, w, h, lw) {
  g.beginPath();
  g.moveTo(x - w * 0.42, gy);
  g.quadraticCurveTo(x - w * 0.56, gy - h / 2, x - w * 0.42, gy - h);
  g.lineTo(x + w * 0.42, gy - h);
  g.quadraticCurveTo(x + w * 0.56, gy - h / 2, x + w * 0.42, gy);
  g.closePath();
  inkFill(g, '#9a6234', lw);
  g.lineWidth = lw * 0.9;
  for (const k of [0.22, 0.78]) {
    g.beginPath();
    g.moveTo(x - w * 0.5, gy - h * k);
    g.lineTo(x + w * 0.5, gy - h * k);
    g.strokeStyle = '#4a4f57';
    g.stroke();
  }
  g.beginPath();
  g.ellipse(x, gy - h, w * 0.42, h * 0.06, 0, 0, TAU);
  inkFill(g, '#b5814f', lw * 0.8);
}

function crates(g, cx, gy, S, seat, lw, hide, side) {
  if (hide) {
    // Stabel å gjemme seg bak
    barrel(g, cx + side * S * 0.46, gy, S * 0.22, S * 0.36, lw);
    crate(g, cx - S * 0.34, gy - S * 0.32, S * 0.36, S * 0.32, lw);
    crate(g, cx + S * 0.02, gy - S * 0.29, S * 0.32, S * 0.29, lw);
    crate(g, cx - S * 0.2 + side * S * 0.04, gy - S * 0.56, S * 0.32, S * 0.25, lw);
    return;
  }
  barrel(g, cx - side * S * 0.3, gy, S * 0.22, S * 0.36, lw);
  crate(g, cx - S * 0.2, gy - seat, S * 0.4, seat, lw);
}

/**
 * Tegner tingen i scenen.
 * @param {'back'|'front'} layer  bak eller foran figurene
 * @param {object} o { plan, t, S (figurskala px), gy (bakken), lw, screenX(x)→px, seat (setehøyde, figur-enheter) }
 */
export function drawSet(ctx, layer, o) {
  const { plan, t, S, gy, lw, screenX } = o;
  if (!plan.set || plan.setX == null) return;
  const front = setInFront(plan);
  if ((layer === 'front') !== front) return;
  const x = screenX(plan.setX);
  const seat = (plan.seat || 0.17) * S;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  switch (plan.set) {
    case 'campfire':
      campfire(ctx, x, gy, S, t, lw);
      break;
    case 'table': {
      const w = Math.max(S * 0.7, Math.abs(screenX(plan.setX + plan.setW / 2) - screenX(plan.setX - plan.setW / 2)));
      table(ctx, x, gy, w, S, t, lw, plan.setHits, plan.n === 1);
      break;
    }
    case 'podium':
      podium(ctx, x, gy, S, t, lw, plan.setHits);
      break;
    case 'throne':
      throne(ctx, x, gy, S, seat, lw);
      break;
    case 'rock':
      rock(ctx, x, gy, S, seat, lw);
      break;
    case 'crates':
      crates(ctx, x, gy, S, seat, lw, plan.hide, plan.setSide || 1);
      break;
    default:
      break;
  }
  ctx.restore();
}

/** Er dette en sitteplass? */
export const isSeat = (set) => set === 'throne' || set === 'rock' || set === 'crates';
