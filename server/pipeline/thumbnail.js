// Miniatyrbilde (thumbnail) til YouTube: 1280×720 med stor, tydelig tekst.
// For Shorts lages i tillegg et 1080×1920 forsidebilde.
import fs from 'node:fs';
import path from 'node:path';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { registerFonts } from './render.js';
import { getTheme } from '../../public/shared/themes.js';
import { fontStack } from '../../public/shared/fonts.js';
import { standalonePose } from '../../public/shared/toon/anim.js';
import { drawToon } from '../../public/shared/toon/draw.js';
import { PolyStage } from '../../public/shared/poly/stage.js';
import { normalizeCast, defaultCast, resolveStages } from '../../public/shared/toon/data.js';

/** Tegnefilm: figuren som snakker i scenen (samme valg som i videoen). */
function thumbCharacter(timeline, pick) {
  let cast = normalizeCast(timeline.cartoon?.cast);
  if (!cast.length) cast = defaultCast(timeline.categoryId);
  const scenes = timeline.scenes.map((s) => ({ id: s.id, narration: (s.words || []).map((w) => w.text).join(' '), ...(s.stage ? { stage: s.stage } : {}) }));
  const st = resolveStages(scenes, cast, timeline.seed ?? 0)[pick];
  return cast.find((c) => c.id === st?.cast?.[0]) || cast.find((c) => c.role === 'narrator') || cast[0];
}

/** Tegner figuren stort, med overrasket ansikt og lys kant, så den skiller seg ut fra bakgrunnen. */
function drawThumbCharacter(g, who, width, height, portrait) {
  const layer = createCanvas(width, height);
  const lg = layer.getContext('2d');
  const scale = portrait ? height * 0.4 : height * 1.02;
  const x = portrait ? width * 0.5 : width * 0.79;
  const ground = portrait ? height * 0.47 : height * 1.16;
  const { prep, pose } = standalonePose(who.look, { gesture: 'present', mood: 'surprised', mouth: 'D', face: 0.45, dir: portrait ? 1 : -1, t: 0.6 });
  drawToon(lg, prep, pose, { x, y: ground, scale, line: Math.max(4, scale * 0.012), boil: 0 });
  const u = Math.min(width, height);
  g.save();
  g.shadowColor = 'rgba(255,255,255,0.95)';
  g.shadowBlur = u * 0.025;
  g.drawImage(layer, 0, 0);
  g.shadowColor = 'rgba(0,0,0,0.55)';
  g.shadowBlur = u * 0.04;
  g.shadowOffsetY = u * 0.012;
  g.drawImage(layer, 0, 0);
  g.restore();
}

function cover(g, img, W, H, crop, zoom = 1.06) {
  const c = crop || { x: 0, y: 0, w: 1, h: 1 };
  const sx = c.x * img.width;
  const sy = c.y * img.height;
  const sw = c.w * img.width;
  const sh = c.h * img.height;
  const k = Math.max(W / sw, H / sh) * zoom;
  const dw = sw * k;
  const dh = sh * k;
  g.drawImage(img, sx, sy, sw, sh, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

function fit(g, text, family, size, maxW, maxLines) {
  const words = text.split(/\s+/).filter(Boolean);
  let s = size;
  for (let a = 0; a < 14; a++) {
    g.font = `${Math.round(s)}px ${fontStack(family)}`;
    const lines = [];
    let cur = '';
    let tooWide = false;
    for (const w of words) {
      if (g.measureText(w).width > maxW) tooWide = true;
      const test = cur ? `${cur} ${w}` : w;
      if (cur && g.measureText(test).width > maxW) {
        lines.push(cur);
        cur = w;
      } else cur = test;
    }
    if (cur) lines.push(cur);
    if ((lines.length <= maxLines && !tooWide) || a === 13) return { size: s, lines };
    s *= 0.92;
  }
  return { size: s, lines: [text] };
}

/**
 * Lager miniatyrbilde. Returnerer filnavnet.
 */
export async function renderThumbnail({ projectDir, timeline, script, style, outFile, width = 1280, height = 720 }) {
  registerFonts();
  const theme = getTheme(style?.themeId || timeline.themeId);
  const accent = style?.accent || theme.accent;
  const c = createCanvas(width, height);
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, width, height);

  // Velg bilde: valgt scene, ellers scene 1.
  const pick = Math.min(timeline.scenes.length - 1, Math.max(0, style?.thumbScene ?? 0));
  const sc = timeline.scenes[pick];
  if (timeline.poly) {
    new PolyStage({ width, height, portrait: height > width, timeline: { ...timeline, poly: { ...timeline.poly, pixels: 'fine' } }, createCanvas }).drawThumb(g, pick);
  } else if (sc?.image) {
    try {
      const img = await loadImage(path.join(projectDir, sc.image));
      cover(g, img, width, height, sc.crop);
    } catch {
      /* uten bilde */
    }
  }
  // Fargekorrigering + kontrast
  g.globalCompositeOperation = 'soft-light';
  g.globalAlpha = timeline.poly ? 0 : 0.35;
  g.fillStyle = theme.grade?.color || '#334155';
  g.fillRect(0, 0, width, height);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;

  const portrait = height > width;
  const text = String(script.thumbnailText || script.title || '').toUpperCase();
  const u = Math.min(width, height);
  const toon = Boolean(timeline.cartoon);
  const poly = Boolean(timeline.poly);

  // Mørk gradient bak teksten
  const grad = portrait ? g.createLinearGradient(0, height, 0, height * 0.35) : g.createLinearGradient(0, 0, width * 0.75, 0);
  grad.addColorStop(0, `rgba(0,0,0,${timeline.poly ? 0.6 : 0.85})`);
  grad.addColorStop(0.55, `rgba(0,0,0,${timeline.poly ? 0.28 : 0.45})`);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, width, height);
  // Vignett
  const vg = g.createRadialGradient(width / 2, height / 2, u * 0.3, width / 2, height / 2, Math.hypot(width, height) / 2);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, `rgba(0,0,0,${timeline.poly ? 0.25 : 0.6})`);
  g.fillStyle = vg;
  g.fillRect(0, 0, width, height);
  if (toon) {
    try {
      const who = thumbCharacter(timeline, pick);
      if (who) drawThumbCharacter(g, who, width, height, portrait);
    } catch {
      /* uten figur */
    }
  }

  const family = 'SG Montserrat Black';
  const maxW = portrait ? width * 0.86 : width * (poly ? 0.5 : toon ? 0.55 : 0.58);
  const L = fit(g, text, family, u * (portrait ? 0.15 : 0.2), maxW, 3);
  g.font = `${Math.round(L.size)}px ${fontStack(family)}`;
  g.textBaseline = 'middle';
  g.textAlign = portrait ? 'center' : 'left';
  const lh = L.size * 1.02;
  const total = lh * L.lines.length;
  const x = portrait ? width / 2 : width * 0.055;
  const y0 = portrait ? height * 0.7 - total / 2 : height / 2 - total / 2 + lh / 2;
  L.lines.forEach((line, i) => {
    const y = y0 + i * lh;
    g.lineJoin = 'round';
    g.lineWidth = L.size * 0.16;
    g.strokeStyle = '#000';
    g.shadowColor = 'rgba(0,0,0,0.7)';
    g.shadowBlur = L.size * 0.3;
    g.strokeText(line, x, y);
    g.shadowBlur = 0;
    g.shadowColor = 'rgba(0,0,0,0)';
    g.fillStyle = i === L.lines.length - 1 && L.lines.length > 1 ? accent : '#ffffff';
    g.fillText(line, x, y);
  });
  // Kategori-merke
  const tag = (timeline.categoryName || '').toUpperCase();
  if (tag) {
    g.font = `${Math.round(u * 0.045)}px ${fontStack('SG Montserrat Black')}`;
    const tw = g.measureText(tag).width;
    const px = u * 0.025;
    const bx = portrait ? width / 2 - tw / 2 - px : x;
    const by = portrait ? y0 - lh * 0.5 - u * 0.12 : y0 - lh * 0.5 - u * 0.11;
    g.fillStyle = accent;
    g.beginPath();
    g.roundRect ? g.roundRect(bx, by, tw + px * 2, u * 0.075, u * 0.015) : g.rect(bx, by, tw + px * 2, u * 0.075);
    g.fill();
    g.fillStyle = '#111';
    g.textAlign = 'left';
    g.fillText(tag, bx + px, by + u * 0.0385);
  }
  fs.writeFileSync(outFile, c.toBuffer('image/jpeg', 92));
  return outFile;
}
