// StoryGen video-motor.
// Tegner ett bilde (frame) av videoen for et gitt tidspunkt t (sekunder).
// Brukes både i nettleseren (forhåndsvisning på <canvas>) og på serveren
// (@napi-rs/canvas -> ffmpeg -> MP4), slik at forhåndsvisning = ferdig video.

import { getTheme } from './themes.js';
import { fontStack } from './fonts.js';
import { CAPTION_PRESETS, buildChunks, displayWord, allWords } from './captions.js';
import { VIDEO_TEXT } from './categories.js';
import { prepareDepth, warpDepth } from './depth.js';
import { ToonStage, cartoonTheme } from './toon/stage.js';
import { PolyStage, polyTheme } from './poly/stage.js';
import {
  mulberry32,
  hashString,
  hash01,
  clamp,
  lerp,
  easeInOutSine,
  easeOutCubic,
  easeOutBack,
} from './rng.js';

export const TRANSITION_DUR = { fade: 0.8, zoom: 0.6, slide: 0.55, flash: 0.45, burn: 0.9, glitch: 0.4, cut: 0 };

// Hvor bred en skrift er (brukes for startstørrelse på titler).
const TITLE_FONT_FACTOR = {
  'SG Bebas': 1,
  'SG Oswald': 0.82,
  'SG Cinzel': 0.7,
  'SG Orbitron': 0.6,
  'SG Luckiest': 0.72,
  'SG Playfair': 0.74,
  'SG Creepster': 0.82,
  'SG Montserrat Black': 0.66,
};

const frac = (v) => v - Math.floor(v);

export const DEFAULT_STYLE = {
  captionStyle: 'pop',
  captionPos: 'auto', // auto | top | middle | bottom
  themeId: null, // null = kategoriens tema
  accent: null, // overstyr uthevingsfarge
  titleCard: true, // tittel i starten (16:9) / tittelbanner (9:16)
  outro: true, // "abonner"-slutt
  progressBar: false,
  watermark: '', // kanalnavn
  particles: 1, // mengde partikler 0–2
  motion: 1, // styrke på kamerabevegelse 0–2
  depth: 1, // 2.5D-dybdeeffekt 0–2 (0 = av; krever dybdekart fra lokal GPU)
  grain: 1, // filmkorn 0–2
};

// Hvor mange scener med ferdig dybdedata som holdes i minnet (to under en overgang + en på vei inn).
const DEPTH_CACHE = 4;
// Dybden i tegnefilm-bakgrunner er svakere enn i bilder (flate tegninger tåler mindre forskyvning).
const TOON_DEPTH = 0.55;

export class VideoRenderer {
  /**
   * @param {object} o
   * @param {number} o.width
   * @param {number} o.height
   * @param {object} o.timeline   tidslinje fra serveren (scener, ord, tider)
   * @param {Array}  o.images     bilde per scene (HTMLImageElement / @napi-rs Image / null)
   * @param {Array}  [o.depths]   dybdekart per scene (samme type som bildene / null)
   * @param {(w:number,h:number)=>any} o.createCanvas
   * @param {object} [o.style]
   */
  constructor({ width, height, timeline, images, depths, createCanvas, style }) {
    this.W = width;
    this.H = height;
    this.u = Math.min(width, height);
    this.tl = timeline;
    this.images = images || [];
    this.depths = depths || [];
    this._depthCache = new Map();
    this.createCanvas = createCanvas;
    this.portrait = timeline.format === 'shorts' || height > width;
    this.formatKey = this.portrait ? 'shorts' : 'landscape';
    this._sceneCache = 0;
    this._chunkCache = 0;
    // Tegnefilm-modus: figurer som snakker og beveger seg foran en stille bakgrunn.
    // 3D-modus (low-poly): hele verdenen tegnes og animeres i 3D, uten bilder.
    const Stage = timeline.poly ? PolyStage : timeline.cartoon ? ToonStage : null;
    this.toon = Stage ? new Stage({ width, height, portrait: this.portrait, timeline, createCanvas }) : null;
    this.setStyle(style || {});
  }

  /** Ny rolleliste/regi i tegnefilm-modus (fra redigering i nettleseren). */
  setCartoon(o) {
    if (this.toon) this.toon.setCartoon(o);
  }

  setImages(images, depths) {
    this.images = images || [];
    if (depths !== undefined) this.depths = depths || [];
  }

  setStyle(style) {
    this.style = { ...DEFAULT_STYLE, ...(this.tl.style || {}), ...style };
    this.theme = getTheme(this.style.themeId || this.tl.themeId);
    if (this.toon) this.theme = this.tl.poly ? polyTheme(this.theme) : cartoonTheme(this.theme);
    this.accent = this.style.accent || this.theme.accent;
    this.texts = VIDEO_TEXT[this.tl.language] || VIDEO_TEXT.en;
    this.transType = this.theme.transition || 'fade';
    this.transDur = TRANSITION_DUR[this.transType] ?? 0.7;
    this._prepare();
  }

  // ------------------------------------------------------------------ oppsett

  _canvas(w, h) {
    const c = this.createCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    return { c, g: c.getContext('2d') };
  }

  _prepare() {
    const { W, H } = this;
    // Vignett
    {
      const { c, g } = this._canvas(W, H);
      const r = Math.hypot(W, H) / 2;
      const grad = g.createRadialGradient(W / 2, H / 2, r * 0.35, W / 2, H / 2, r * 1.02);
      const v = this.theme.vignette ?? 0.5;
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(0.55, `rgba(0,0,0,${(v * 0.25).toFixed(3)})`);
      grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.95, v).toFixed(3)})`);
      g.fillStyle = grad;
      g.fillRect(0, 0, W, H);
      this.vignette = c;
    }
    // Filmkorn (3 varianter i halv oppløsning)
    this.grainFrames = [];
    const grainAmt = (this.theme.grain || 0) * (this.style.grain ?? 1);
    if (grainAmt > 0) {
      const gw = Math.ceil(W / 2);
      const gh = Math.ceil(H / 2);
      const rand = mulberry32(1234);
      for (let k = 0; k < 3; k++) {
        const { c, g } = this._canvas(gw, gh);
        const img = g.createImageData(gw, gh);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const n = 128 + (rand() - 0.5) * 230;
          d[i] = d[i + 1] = d[i + 2] = n;
          d[i + 3] = 255;
        }
        g.putImageData(img, 0, 0);
        this.grainFrames.push(c);
      }
    }
    this.grainAmt = grainAmt;
    // Tåke
    this.fog = null;
    if (this.theme.fog) {
      const { c, g } = this._canvas(W, H);
      const rand = mulberry32(99);
      for (let i = 0; i < 46; i++) {
        const x = rand() * W;
        const y = H * (0.35 + rand() * 0.75);
        const r = this.u * (0.15 + rand() * 0.35);
        const grad = g.createRadialGradient(x, y, 0, x, y, r);
        const a = 0.05 + rand() * 0.08;
        grad.addColorStop(0, `rgba(220,230,235,${a.toFixed(3)})`);
        grad.addColorStop(1, 'rgba(220,230,235,0)');
        g.fillStyle = grad;
        g.fillRect(x - r, y - r, r * 2, r * 2);
        // speilet kopi for sømløs gjentakelse
        g.fillStyle = grad;
        g.save();
        g.translate(x < W / 2 ? W : -W, 0);
        g.fillRect(x - r, y - r, r * 2, r * 2);
        g.restore();
      }
      this.fog = c;
    }
    // Skannelinjer
    this.scan = null;
    if (this.theme.scanlines) {
      const { c, g } = this._canvas(W, H);
      const step = Math.max(2, Math.round(this.u / 270));
      g.fillStyle = 'rgba(0,0,0,0.22)';
      for (let y = 0; y < H; y += step * 2) g.fillRect(0, y, W, step);
      this.scan = c;
    }
    // Partikler
    const P = this.theme.particles || { type: 'none' };
    this.ptype = P.type || 'none';
    const count = Math.round((P.count || 0) * (this.style.particles ?? 1) * (this.portrait ? 1.1 : 1));
    const rand = mulberry32(hashString(this.tl.title || 'storygen') ^ 0x5bd1e995);
    this.parts = [];
    for (let i = 0; i < count; i++) {
      this.parts.push({ x: rand(), y: rand(), z: 0.3 + rand() * 0.7, ph: rand() * Math.PI * 2, f: rand(), i });
    }
    this.sprite = this._glowSprite(P.color || '255,255,255');
    this.whiteSprite = this._glowSprite('255,255,255');
    // Undertekster
    this.capPreset = CAPTION_PRESETS[this.style.captionStyle] || null;
    this.chunks = this.capPreset
      ? buildChunks(allWords(this.tl), {
          maxChars: this.capPreset.maxChars[this.formatKey],
          maxWords: this.capPreset.maxWords[this.formatKey],
        })
      : [];
    this._chunkCache = 0;
    this._layoutCache = new Map();
    this._titleLayout = null;
    this._ostCache = new Map();
    this._measureCtx = this._canvas(8, 8).g;
  }

  _glowSprite(rgb) {
    const s = 64;
    const { c, g } = this._canvas(s, s);
    const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    grad.addColorStop(0, `rgba(${rgb},1)`);
    grad.addColorStop(0.18, `rgba(${rgb},0.85)`);
    grad.addColorStop(0.4, `rgba(${rgb},0.25)`);
    grad.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = grad;
    g.fillRect(0, 0, s, s);
    return c;
  }

  // ------------------------------------------------------------------ hoved

  render(ctx, tIn) {
    const { W, H } = this;
    const dur = this.tl.duration || 0;
    const t = clamp(tIn, 0, Math.max(0, dur - 1 / 60));
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    const si = this._sceneAt(t);
    this._drawBackground(ctx, t, si);
    this._grade(ctx);
    if (this.fog) this._drawFog(ctx, t);
    if (this.theme.leak) this._drawLeak(ctx, t);
    this._drawParticles(ctx, t);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.vignette, 0, 0, W, H);
    if (this.theme.flicker) this._drawFlicker(ctx, t);
    if (this.scan) {
      ctx.globalAlpha = 0.5;
      ctx.drawImage(this.scan, 0, 0, W, H);
      ctx.globalAlpha = 1;
    }
    if (this.grainAmt > 0 && this.grainFrames.length) {
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = clamp(this.grainAmt * 2.2, 0, 0.6);
      ctx.drawImage(this.grainFrames[Math.floor(t * 24) % this.grainFrames.length], 0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }

    const inOutro = this.tl.outro && this.style.outro && t >= this.tl.outro.start;
    if (this.style.titleCard) {
      if (this.portrait) {
        if (!inOutro) this._drawShortsTitle(ctx, t);
      } else this._drawIntro(ctx, t);
    }
    this._drawOnScreenText(ctx, t, si);
    this._drawCaptions(ctx, t);
    if (this.tl.outro && this.style.outro) this._drawOutro(ctx, t);
    if (this.style.watermark) this._drawWatermark(ctx);
    if (this.style.progressBar) this._drawProgress(ctx, t);

    // Inn-/uttoning
    const fadeIn = 1 - clamp(t / 0.35);
    const fadeOut = clamp((t - (dur - 0.7)) / 0.7);
    const black = Math.max(fadeIn, fadeOut);
    if (black > 0.001) {
      ctx.fillStyle = `rgba(0,0,0,${black.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.restore();
  }

  _sceneAt(t) {
    const sc = this.tl.scenes;
    if (!sc.length) return -1;
    let i = clamp(this._sceneCache, 0, sc.length - 1);
    if (t < sc[i].start) {
      while (i > 0 && t < sc[i].start) i--;
    } else {
      while (i < sc.length - 1 && t >= sc[i].end) i++;
    }
    this._sceneCache = i;
    return i;
  }

  // ------------------------------------------------------------------ bakgrunn

  _motion(scene, t) {
    const d = this.transDur;
    const a = scene.start - d / 2;
    const b = scene.end + d / 2;
    const u = easeInOutSine(clamp((t - a) / Math.max(0.001, b - a)));
    const m = this.style.motion ?? 1;
    let s = 1.1;
    let x = 0;
    let y = 0;
    switch (scene.motion) {
      case 'zoom-out':
        s = lerp(1.04 + 0.16 * m, 1.04, u);
        break;
      case 'pan-left':
        s = 1.06 + 0.1 * m;
        x = lerp(0.05, -0.05, u) * m;
        break;
      case 'pan-right':
        s = 1.06 + 0.1 * m;
        x = lerp(-0.05, 0.05, u) * m;
        break;
      case 'pan-up':
        s = 1.06 + 0.1 * m;
        y = lerp(0.04, -0.04, u) * m;
        break;
      case 'pan-down':
        s = 1.06 + 0.1 * m;
        y = lerp(-0.04, 0.04, u) * m;
        break;
      case 'zoom-in':
      default:
        s = lerp(1.04, 1.04 + 0.16 * m, u);
        x = lerp(0, (scene.focusX ?? 0) * 0.04, u) * m;
        y = lerp(0, (scene.focusY ?? 0) * 0.03, u) * m;
    }
    return { s, x, y };
  }

  _drawScene(ctx, idx, t, opt = {}) {
    const scene = this.tl.scenes[idx];
    if (!scene) return;
    const { alpha = 1, scale = 1, dx = 0, dy = 0 } = opt;
    if (alpha <= 0.001) return;
    const img = this.images[idx];
    if (this.toon) {
      this.toon.drawScene(ctx, idx, t, img, (c) => this._drawFallback(c, idx, t), this._toonDepth(idx));
      return;
    }
    ctx.globalAlpha = alpha;
    if (!img || !img.width) {
      this._drawFallback(ctx, idx, t);
      ctx.globalAlpha = 1;
      return;
    }
    const { W, H } = this;
    const { s, x, y } = this._motion(scene, t);
    // Med dybdekart tegnes bildet med 2.5D-forskyvning (forgrunn og bakgrunn glir hver for seg).
    const st = this._depthState(idx);
    // Litt ekstra innzooming med dybde, så kantene (der pikslene er flyttet) aldri synes.
    const over = st ? 1 + 0.012 * this._depthAmount() : 1;
    const crop = scene.crop || { x: 0, y: 0, w: 1, h: 1 };
    const iw = img.width;
    const ih = img.height;
    const sx = crop.x * iw;
    const sy = crop.y * ih;
    const sw = crop.w * iw;
    const sh = crop.h * ih;
    const k = Math.max(W / sw, H / sh) * s * scale * over;
    const dw = sw * k;
    const dh = sh * k;
    const maxX = Math.max(0, (dw - W) / 2);
    const maxY = Math.max(0, (dh - H) / 2);
    const ox = clamp(x * W, -maxX, maxX);
    const oy = clamp(y * H, -maxY, maxY);
    const destX = (W - dw) / 2 + ox + dx;
    const destY = (H - dh) / 2 + oy + dy;
    if (st) {
      const m = this._depthMotion(scene, t, st);
      const params = `${m.sx.toFixed(2)}|${m.sy.toFixed(2)}|${m.zoom.toFixed(5)}`;
      // Bare den delen av bildet som faktisk synes, flyttes (med litt margin). Ved glitch/skyv
      // tegnes samme scene flere ganger forskjøvet – da flyttes hele bildet én gang.
      let rect = null;
      if (!dx && !dy) {
        rect = {
          x0: Math.max(sx, sx + (0 - destX) / k) - 2,
          y0: Math.max(sy, sy + (0 - destY) / k) - 2,
          x1: Math.min(sx + sw, sx + (W - destX) / k) + 2,
          y1: Math.min(sy + sh, sy + (H - destY) / k) + 2,
        };
      }
      const rectKey = rect ? `${rect.x0 | 0},${rect.y0 | 0},${Math.ceil(rect.x1)},${Math.ceil(rect.y1)}` : 'full';
      if (st.params !== params || (st.rectKey !== 'full' && st.rectKey !== rectKey)) {
        warpDepth(st, st.out, m, rect);
        st.g.putImageData(st.imgData, 0, 0);
        st.params = params;
        st.rectKey = rectKey;
      }
      // Samme filtrering som vanlige bilder får på serveren (bilineær) – og raskere enn «high» for en canvas.
      ctx.imageSmoothingQuality = 'low';
      ctx.drawImage(st.canvas, sx, sy, sw, sh, destX, destY, dw, dh);
      ctx.imageSmoothingQuality = 'high';
    } else {
      ctx.drawImage(img, sx, sy, sw, sh, destX, destY, dw, dh);
    }
    ctx.globalAlpha = 1;
  }

  // ------------------------------------------------------------------ dybde (2.5D)

  /**
   * Styrken på dybdeeffekten. Følger kamerabevegelsen: står kameraet stille, er det ingen parallakse.
   * Tegnefilm har eget kamera og flate bakgrunner, så dybden er svakere der.
   */
  _depthAmount() {
    if (this.toon) return clamp(this.style.depth ?? 1, 0, 2) * TOON_DEPTH;
    return clamp(this.style.depth ?? 1, 0, 2) * clamp(this.style.motion ?? 1, 0, 2);
  }

  /** Har scenen dybdekart, og er effekten på? */
  hasDepth(idx) {
    return this._depthAmount() > 0.001 && Boolean(this.tl.scenes[idx]?.depth);
  }

  /**
   * Dybde i tegnefilm-bakgrunnen: ToonStage kaller warp() med kameraets fremdrift i utsnittet
   * (p fra −½ til +½), så nære ting i bakgrunnen glir litt mer enn fjerne mens kameraet kjører inn.
   */
  _toonDepth(idx) {
    const st = this._depthState(idx);
    if (!st) return null;
    const amt = this._depthAmount();
    return {
      over: 1 + 0.012 * amt,
      warp: (d, rect) => {
        const m = { sx: 0.05 * st.w * amt * 0.6 * d.p * d.side, sy: 0, zoom: 0.07 * amt * d.p, cx: d.cx, cy: d.cy };
        const params = `${m.sx.toFixed(2)}|${m.zoom.toFixed(5)}|${Math.round(m.cx)}|${Math.round(m.cy)}`;
        const rectKey = `${rect.x0 | 0},${rect.y0 | 0},${Math.ceil(rect.x1)},${Math.ceil(rect.y1)}`;
        if (st.params !== params || st.rectKey !== rectKey) {
          warpDepth(st, st.out, m, rect);
          st.g.putImageData(st.imgData, 0, 0);
          st.params = params;
          st.rectKey = rectKey;
        }
        return st.canvas;
      },
    };
  }

  /**
   * Ferdig bearbeidet dybdedata for scene idx, eller null (ingen dybdekart / effekten er av).
   * Bygges første gang scenen tegnes (ca. 50 ms) og huskes for de siste scenene.
   */
  _depthState(idx) {
    const amt = this._depthAmount();
    const img = this.images[idx];
    const dimg = this.depths[idx];
    if (amt <= 0.001 || !img || !img.width || !dimg || !dimg.width) return null;
    // Hvor langt pikslene kan flyttes avgjør hvor mye forgrunnen må «utvides» i dybdekartet.
    const reach = Math.round(clamp(0.025 * amt, 0.008, 0.05) * 400) / 400;
    const cache = this._depthCache;
    let st = cache.get(idx);
    if (st && (st.img !== img || st.dimg !== dimg || st.reach !== reach)) st = null;
    if (!st) {
      st = this._buildDepth(img, dimg, reach);
      st.img = img;
      st.dimg = dimg;
      st.reach = reach;
    }
    // Sist brukt havner sist; de eldste kastes.
    cache.delete(idx);
    cache.set(idx, st);
    while (cache.size > DEPTH_CACHE) cache.delete(cache.keys().next().value);
    return st.failed ? null : st;
  }

  /** Trenger scenen oppbygging av dybdedata før den tegnes (bilde og dybdekart er lastet, men ikke bearbeidet)? */
  needsWarm(idx) {
    return this.hasDepth(idx) && Boolean(this.images[idx] && this.depths[idx]) && !this._depthCache.has(idx);
  }

  /** Gjør klar dybdedata for en scene på forhånd (forhåndsvisningen kaller dette når den har tid). */
  warmDepth(idx) {
    if (!this.needsWarm(idx)) return false;
    return Boolean(this._depthState(idx));
  }

  _buildDepth(img, dimg, reach) {
    try {
      const w = img.width;
      const h = img.height;
      const { c, g } = this._canvas(w, h);
      g.drawImage(img, 0, 0, w, h);
      // Kopi: pikslene leses mens det flyttede bildet skrives tilbake i samme canvas.
      const rgba = new Uint8ClampedArray(g.getImageData(0, 0, w, h).data);
      // Dybden bearbeides i halv oppløsning.
      const dw = Math.max(2, Math.round(w / 2));
      const dh = Math.max(2, Math.round(h / 2));
      const d = this._canvas(dw, dh);
      d.g.imageSmoothingEnabled = true;
      d.g.drawImage(dimg, 0, 0, dw, dh);
      const dd = d.g.getImageData(0, 0, dw, dh).data;
      const depth = new Uint8Array(dw * dh);
      for (let i = 0; i < depth.length; i++) depth[i] = dd[i * 4];
      const st = prepareDepth(rgba, w, h, depth, dw, dh, { reach });
      st.canvas = c;
      st.g = g;
      st.imgData = g.createImageData(w, h);
      st.out = new Int32Array(st.imgData.data.buffer, st.imgData.data.byteOffset, w * h);
      st.params = '';
      st.rectKey = '';
      return st;
    } catch (e) {
      return { failed: true, error: e };
    }
  }

  /**
   * Kamerabane for dybdeeffekten, i takt med den vanlige bevegelsen (_motion):
   * panorering gir sideveis parallakse, zoom gir «dolly» (nære ting vokser mer enn fjerne).
   * Bevegelsen går fra −½ til +½ over scenen, så bildet er uforvrengt midt i scenen.
   */
  _depthMotion(scene, t, st) {
    const d = this.transDur;
    const a = scene.start - d / 2;
    const b = scene.end + d / 2;
    const p = easeInOutSine(clamp((t - a) / Math.max(0.001, b - a))) - 0.5;
    const amt = this._depthAmount();
    const A = 0.05 * st.w * amt; // sideveis forskjell mellom nærmest og fjernest over hele scenen (piksler)
    const Z = 0.07 * amt; // dolly: forskjell i skalering mellom nærmest og fjernest
    const side = (scene.focusX ?? 1) < 0 ? -1 : 1;
    let sx = 0;
    let sy = 0;
    let zoom = 0;
    switch (scene.motion) {
      case 'pan-left':
        sx = -A * p;
        break;
      case 'pan-right':
        sx = A * p;
        break;
      case 'pan-up':
        sy = -0.8 * A * p;
        break;
      case 'pan-down':
        sy = 0.8 * A * p;
        break;
      case 'zoom-out':
        zoom = -Z * p;
        sx = -0.35 * A * p * side;
        break;
      case 'zoom-in':
      default:
        zoom = Z * p;
        sx = 0.35 * A * p * side;
    }
    return { sx, sy, zoom, cx: st.w / 2, cy: st.h / 2 };
  }

  // Abstrakt bakgrunn når en scene mangler bilde.
  _drawFallback(ctx, idx, t) {
    const { W, H, u } = this;
    const [c1, c2] = this.theme.bg || ['#111827', '#1f2937'];
    const grad = ctx.createLinearGradient(0, 0, W * 0.3, H);
    grad.addColorStop(0, c1);
    grad.addColorStop(1, c2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    const rand = mulberry32(idx * 977 + 13);
    for (let i = 0; i < 6; i++) {
      const x = W * (rand() + 0.05 * Math.sin(t * 0.3 + i));
      const y = H * (rand() + 0.05 * Math.cos(t * 0.25 + i));
      const r = u * (0.2 + rand() * 0.4);
      const g2 = ctx.createRadialGradient(x, y, 0, x, y, r);
      g2.addColorStop(0, `rgba(255,255,255,${(0.05 + rand() * 0.07).toFixed(3)})`);
      g2.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g2;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }
  }

  _drawBackground(ctx, t, i) {
    if (i < 0) return;
    const scenes = this.tl.scenes;
    const d = this.transDur;
    const next = scenes[i + 1];
    const cur = scenes[i];
    if (next && d > 0 && t > next.start - d / 2) {
      this._transition(ctx, i, i + 1, (t - (next.start - d / 2)) / d, t);
    } else if (i > 0 && d > 0 && t < cur.start + d / 2) {
      this._transition(ctx, i - 1, i, (t - (cur.start - d / 2)) / d, t);
    } else {
      this._drawScene(ctx, i, t);
    }
  }

  _transition(ctx, a, b, pIn, t) {
    const p = clamp(pIn);
    const e = easeInOutSine(p);
    const { W, H } = this;
    switch (this.transType) {
      case 'zoom':
        this._drawScene(ctx, a, t, { scale: 1 + 0.35 * e * e });
        this._drawScene(ctx, b, t, { alpha: e, scale: 1.3 - 0.3 * easeOutCubic(p) });
        break;
      case 'slide': {
        const dir = b % 2 ? 1 : -1;
        this._drawScene(ctx, a, t, { dx: -dir * e * W });
        this._drawScene(ctx, b, t, { dx: dir * (1 - e) * W });
        break;
      }
      case 'flash': {
        this._drawScene(ctx, p < 0.5 ? a : b, t);
        const fa = (1 - Math.abs(p - 0.5) * 2) * 0.92;
        ctx.fillStyle = `rgba(255,255,255,${fa.toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
        break;
      }
      case 'burn': {
        this._drawScene(ctx, a, t);
        this._drawScene(ctx, b, t, { alpha: e });
        const k = Math.sin(p * Math.PI);
        if (k > 0.01) {
          ctx.globalCompositeOperation = 'screen';
          const cx = W * 0.75;
          const cy = H * 0.25;
          const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(W, H) * 0.9);
          g.addColorStop(0, `rgba(255,210,140,${(0.9 * k).toFixed(3)})`);
          g.addColorStop(0.45, `rgba(255,120,40,${(0.5 * k).toFixed(3)})`);
          g.addColorStop(1, 'rgba(0,0,0,0)');
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, W, H);
          ctx.globalCompositeOperation = 'source-over';
        }
        break;
      }
      case 'glitch': {
        const idx = p < 0.5 ? a : b;
        this._drawScene(ctx, idx, t);
        this._glitch(ctx, idx, t, 1 - Math.abs(p - 0.5) * 2);
        break;
      }
      case 'cut':
        this._drawScene(ctx, p < 0.5 ? a : b, t);
        break;
      default:
        this._drawScene(ctx, a, t);
        this._drawScene(ctx, b, t, { alpha: e });
    }
  }

  _glitch(ctx, idx, t, k) {
    if (k <= 0.02) return;
    const { W, H } = this;
    const r = mulberry32(Math.floor(t * 30) * 7919 + idx * 31);
    for (let j = 0; j < 8; j++) {
      const y = r() * H;
      const h = (0.015 + r() * 0.08) * H;
      const dx = (r() - 0.5) * 0.14 * W * k;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, y, W, h);
      ctx.clip();
      this._drawScene(ctx, idx, t, { dx });
      if (r() < 0.6) {
        ctx.globalCompositeOperation = 'screen';
        ctx.fillStyle = r() < 0.5 ? `rgba(255,0,90,${(0.35 * k).toFixed(3)})` : `rgba(0,255,240,${(0.3 * k).toFixed(3)})`;
        ctx.fillRect(0, y, W, h);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------ effekter

  _grade(ctx) {
    const { W, H } = this;
    const th = this.theme;
    if (th.desat > 0) {
      ctx.globalCompositeOperation = 'saturation';
      ctx.globalAlpha = th.desat;
      ctx.fillStyle = '#808080';
      ctx.fillRect(0, 0, W, H);
    }
    if (th.grade && th.grade.alpha > 0) {
      ctx.globalCompositeOperation = th.grade.mode;
      ctx.globalAlpha = th.grade.alpha;
      ctx.fillStyle = th.grade.color;
      ctx.fillRect(0, 0, W, H);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  _drawFog(ctx, t) {
    const { W, H } = this;
    const off = frac(t * 0.012) * W;
    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.55;
    ctx.drawImage(this.fog, -off, 0, W, H);
    ctx.drawImage(this.fog, W - off, 0, W, H);
    const off2 = frac(t * 0.02 + 0.37) * W;
    ctx.globalAlpha = 0.3;
    ctx.drawImage(this.fog, off2, H * 0.08, W, H);
    ctx.drawImage(this.fog, off2 - W, H * 0.08, W, H);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  _drawLeak(ctx, t) {
    const { W, H } = this;
    const a = 0.16 + 0.08 * Math.sin(t * 0.7);
    const x = W * (0.88 + 0.08 * Math.sin(t * 0.23));
    const y = H * (0.12 + 0.08 * Math.cos(t * 0.31));
    const r = Math.max(W, H) * 0.65;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,170,80,${a.toFixed(3)})`);
    g.addColorStop(0.5, `rgba(255,90,40,${(a * 0.35).toFixed(3)})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.globalCompositeOperation = 'screen';
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'source-over';
  }

  _drawFlicker(ctx, t) {
    const s = this.theme.flicker;
    const f = Math.floor(t * 24);
    let a = s * (0.3 + 0.7 * hash01(f));
    if (hash01(f * 13 + 7) > 0.985) a += s * 2.5;
    ctx.fillStyle = `rgba(0,0,0,${clamp(a, 0, 0.45).toFixed(3)})`;
    ctx.fillRect(0, 0, this.W, this.H);
  }

  _spr(ctx, sprite, x, y, size, alpha) {
    if (alpha <= 0.004 || size <= 0) return;
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.drawImage(sprite, x - size / 2, y - size / 2, size, size);
  }

  _drawParticles(ctx, t) {
    const { W, H, u } = this;
    const type = this.ptype;
    if (type === 'none' || !this.parts.length) return;
    const spr = this.sprite;
    ctx.globalCompositeOperation = type === 'bubbles' || type === 'data' ? 'source-over' : 'screen';
    for (const p of this.parts) {
      switch (type) {
        case 'dust': {
          const x = frac(p.x + t * 0.006 * (0.4 + p.f) + 0.01 * Math.sin(t * (0.3 + p.f) + p.ph)) * W;
          const y = frac(p.y - t * 0.005 * p.z) * H;
          const a = (0.15 + 0.4 * (0.5 + 0.5 * Math.sin(t * (0.6 + p.f * 1.4) + p.ph))) * p.z;
          this._spr(ctx, spr, x, y, u * (0.008 + 0.016 * p.z), a);
          break;
        }
        case 'embers': {
          const prog = frac(p.y + t * (0.025 + 0.045 * p.f));
          const y = (1.06 - prog * 1.16) * H;
          const x = (p.x + 0.03 * Math.sin(t * (0.7 + p.f) + p.ph)) * W;
          const fade = clamp(prog / 0.15) * clamp((1 - prog) / 0.35);
          const a = (0.45 + 0.55 * (0.5 + 0.5 * Math.sin(t * (4 + 6 * p.f) + p.ph))) * fade * p.z;
          this._spr(ctx, spr, x, y, u * (0.008 + 0.014 * p.z), a);
          break;
        }
        case 'stars': {
          const x = frac(p.x - t * 0.0025 * p.z) * W;
          const y = p.y * H;
          const a = (0.3 + 0.7 * (0.5 + 0.5 * Math.sin(t * (0.8 + 2.5 * p.f) + p.ph))) * (0.4 + 0.6 * p.z);
          this._spr(ctx, spr, x, y, u * (0.004 + 0.011 * p.z * p.z), a);
          break;
        }
        case 'ash':
        case 'snow': {
          const prog = frac(p.y + t * (0.012 + 0.02 * p.f));
          const y = (prog * 1.1 - 0.05) * H;
          const x = frac(p.x + 0.02 * Math.sin(t * (0.4 + p.f) + p.ph) + t * 0.004) * W;
          const a = (type === 'ash' ? 0.35 : 0.7) * p.z;
          this._spr(ctx, spr, x, y, u * (0.006 + 0.01 * p.z), a);
          break;
        }
        case 'fireflies': {
          const x = (p.x + 0.045 * Math.sin(t * (0.25 + 0.4 * p.f) + p.ph)) * W;
          const y = (0.25 + p.y * 0.75 + 0.035 * Math.cos(t * (0.3 + 0.35 * p.f) + p.ph * 1.3)) * H;
          const pulse = Math.max(0, Math.sin(t * (0.7 + p.f) + p.ph));
          this._spr(ctx, spr, x, y, u * (0.012 + 0.012 * p.z), pulse * pulse * 0.95);
          break;
        }
        case 'sparkles': {
          const T = 1.6 + 2.2 * p.f;
          const c = (t + p.ph) / T;
          const cyc = Math.floor(c);
          const local = c - cyc;
          const x = hash01(p.i * 1013 + cyc * 7) * W;
          const y = hash01(p.i * 2029 + cyc * 13) * H * 0.85;
          const a = Math.pow(Math.sin(local * Math.PI), 2);
          const s = u * (0.012 + 0.02 * p.z) * (0.6 + 0.4 * a);
          this._spr(ctx, spr, x, y, s, a);
          ctx.globalAlpha = a * 0.9;
          ctx.drawImage(this.whiteSprite, x - s * 1.6, y - s * 0.06, s * 3.2, s * 0.12);
          ctx.drawImage(this.whiteSprite, x - s * 0.06, y - s * 1.6, s * 0.12, s * 3.2);
          break;
        }
        case 'bubbles': {
          const prog = frac(p.y + t * (0.018 + 0.03 * p.f));
          const y = (1.08 - prog * 1.18) * H;
          const x = (p.x + 0.015 * Math.sin(t * (1 + 2 * p.f) + p.ph)) * W;
          const r = u * (0.006 + 0.014 * p.z);
          ctx.globalAlpha = 0.35 * clamp(prog / 0.1) * clamp((1 - prog) / 0.2);
          ctx.strokeStyle = `rgba(${this.theme.particles.color},1)`;
          ctx.lineWidth = Math.max(1, u * 0.0018);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = 'rgba(255,255,255,0.6)';
          ctx.beginPath();
          ctx.arc(x - r * 0.35, y - r * 0.35, r * 0.18, 0, Math.PI * 2);
          ctx.fill();
          break;
        }
        case 'data': {
          const prog = frac(p.y + t * (0.035 + 0.06 * p.f));
          const y = (1.05 - prog * 1.1) * H;
          const x = p.x * W;
          const flick = hash01(Math.floor(t * 12) + p.i * 31) > 0.15 ? 1 : 0.2;
          ctx.globalAlpha = 0.28 * p.z * flick * clamp((1 - prog) / 0.3);
          ctx.fillStyle = `rgba(${this.theme.particles.color},1)`;
          ctx.fillRect(x, y, Math.max(1, u * 0.0025), u * (0.01 + 0.035 * p.z));
          break;
        }
        default:
          break;
      }
    }
    // Stjerneskudd
    if (type === 'stars') {
      const slot = Math.floor(t / 5.5);
      const local = t - slot * 5.5;
      if (local < 0.8 && hash01(slot * 97 + 5) > 0.35) {
        const k = local / 0.8;
        const x0 = (0.15 + 0.6 * hash01(slot * 3 + 1)) * W;
        const y0 = (0.05 + 0.3 * hash01(slot * 3 + 2)) * H;
        const len = u * 0.35;
        const x = x0 + len * 1.4 * k;
        const y = y0 + len * 0.6 * k;
        const a = Math.sin(k * Math.PI);
        const g = ctx.createLinearGradient(x, y, x - len * 0.45, y - len * 0.2);
        g.addColorStop(0, `rgba(255,255,255,${(0.9 * a).toFixed(3)})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.globalAlpha = 1;
        ctx.strokeStyle = g;
        ctx.lineWidth = Math.max(1, u * 0.0028);
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - len * 0.45, y - len * 0.2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  // ------------------------------------------------------------------ tekst

  _font(size, family) {
    return `${Math.round(size)}px ${fontStack(family)}`;
  }

  _strokeText(ctx, text, x, y, o) {
    const { fill = '#fff', stroke = '#000', lw = 0, shadow = 0, shadowColor = 'rgba(0,0,0,0.65)', shadowY = 0 } = o;
    if (shadow > 0) {
      ctx.shadowColor = shadowColor;
      ctx.shadowBlur = shadow;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = shadowY;
    }
    if (lw > 0) {
      ctx.lineJoin = 'round';
      ctx.miterLimit = 2;
      ctx.lineWidth = lw;
      ctx.strokeStyle = stroke;
      ctx.strokeText(text, x, y);
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetY = 0;
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
    ctx.shadowColor = 'rgba(0,0,0,0)';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  }

  _roundRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
    ctx.lineTo(x + rr, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
    ctx.lineTo(x, y + rr);
    ctx.quadraticCurveTo(x, y, x + rr, y);
    ctx.closePath();
  }

  // Bryter tekst i linjer og krymper skriften til den passer.
  _fitLines(text, family, size, maxW, maxLines) {
    const m = this._measureCtx;
    const words = String(text).split(/\s+/).filter(Boolean);
    let s = size;
    for (let attempt = 0; attempt < 12; attempt++) {
      m.font = this._font(s, family);
      const space = m.measureText(' ').width;
      const lines = [];
      let cur = [];
      let curW = 0;
      let tooWide = false;
      for (const w of words) {
        const ww = m.measureText(w).width;
        if (ww > maxW) tooWide = true;
        if (cur.length && curW + space + ww > maxW) {
          lines.push({ text: cur.join(' '), w: curW });
          cur = [w];
          curW = ww;
        } else {
          curW += (cur.length ? space : 0) + ww;
          cur.push(w);
        }
      }
      if (cur.length) lines.push({ text: cur.join(' '), w: curW });
      if ((lines.length <= maxLines && !tooWide) || attempt === 11) return { size: s, lines };
      s *= 0.9;
    }
    return { size: s, lines: [{ text, w: maxW }] };
  }

  _titleText() {
    const t = this.tl.title || '';
    return this.theme.titleUpper ? t.toUpperCase() : t;
  }

  _drawIntro(ctx, t) {
    const I = this.tl.intro;
    if (!I) return;
    const end = I.end;
    if (t > end + 0.4) return;
    const { W, H, u } = this;
    const fam = this.theme.titleFont;
    const fadeOut = clamp((end + 0.4 - t) / 0.4);
    ctx.fillStyle = `rgba(0,0,0,${((this.tl.poly ? 0.25 : 0.5) * fadeOut).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);

    if (!this._titleLayout) {
      const base = u * 0.15 * (TITLE_FONT_FACTOR[fam] || 0.75);
      this._titleLayout = this._fitLines(this._titleText(), fam, base, W * 0.82, 3);
    }
    const L = this._titleLayout;
    const lh = L.size * 1.08;
    const totalH = lh * L.lines.length;
    const top = H * 0.5 - totalH / 2;

    // Kategori-etikett
    const tagA = clamp((t - 0.1) / 0.4) * fadeOut;
    if (tagA > 0 && this.tl.categoryName) {
      const tagSize = u * 0.034;
      ctx.font = this._font(tagSize, 'SG Montserrat Black');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const tag = this.tl.categoryName.toUpperCase().split('').join(' ');
      const tw = ctx.measureText(tag).width;
      const ty = top - tagSize * 1.5 + (1 - easeOutCubic(clamp((t - 0.1) / 0.4))) * u * 0.02;
      ctx.globalAlpha = tagA;
      ctx.fillStyle = this.accent;
      ctx.fillRect(W / 2 - tw / 2 - tagSize * 2.2, ty - 1, tagSize * 1.4, Math.max(2, u * 0.003));
      ctx.fillRect(W / 2 + tw / 2 + tagSize * 0.8, ty - 1, tagSize * 1.4, Math.max(2, u * 0.003));
      this._strokeText(ctx, tag, W / 2, ty, { fill: this.accent, shadow: u * 0.01 });
      ctx.globalAlpha = 1;
    }

    // Tittel
    const k = clamp((t - 0.2) / 0.75);
    if (k > 0) {
      const s = 1.12 - 0.12 * easeOutCubic(k);
      ctx.save();
      ctx.globalAlpha = k * fadeOut;
      ctx.translate(W / 2, H * 0.5);
      ctx.scale(s, s);
      ctx.font = this._font(L.size, fam);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      L.lines.forEach((line, i) => {
        const y = -totalH / 2 + lh * (i + 0.5);
        this._strokeText(ctx, line.text, 0, y, {
          fill: '#ffffff',
          lw: L.size * 0.07,
          stroke: 'rgba(0,0,0,0.85)',
          shadow: L.size * 0.35,
          shadowColor: 'rgba(0,0,0,0.75)',
        });
      });
      ctx.restore();
    }
    // Strek under tittel
    const lk = easeOutCubic(clamp((t - 0.55) / 0.6)) * fadeOut;
    if (lk > 0) {
      const maxLine = Math.max(...L.lines.map((l) => l.w));
      const lw = Math.min(maxLine * 0.55, W * 0.35) * lk;
      ctx.fillStyle = this.accent;
      ctx.globalAlpha = fadeOut;
      ctx.fillRect(W / 2 - lw / 2, top + totalH + u * 0.025, lw, Math.max(3, u * 0.007));
      ctx.globalAlpha = 1;
    }
  }

  _drawShortsTitle(ctx, t) {
    const { W, H, u } = this;
    const fam = this.theme.titleFont;
    if (!this._titleLayout) {
      const base = u * 0.1 * (TITLE_FONT_FACTOR[fam] || 0.75);
      this._titleLayout = this._fitLines(this._titleText(), fam, base, W * 0.8, 3);
    }
    const L = this._titleLayout;
    const k = clamp((t - 0.05) / 0.4);
    if (k <= 0) return;
    // 3D: tittelen vises bare i starten, så den ikke dekker det som skjer.
    const out = this.tl.poly ? 1 - clamp((t - 4.2) / 0.35) : 1;
    if (out <= 0) return;
    const lh = L.size * 1.1;
    const totalH = lh * L.lines.length;
    const padX = u * 0.04;
    const padY = u * 0.025;
    const maxLine = Math.max(...L.lines.map((l) => l.w));
    const boxW = maxLine + padX * 2;
    const boxH = totalH + padY * 2;
    const cy = H * 0.1 + boxH / 2;
    const s = 0.85 + 0.15 * easeOutBack(k);
    ctx.save();
    ctx.globalAlpha = k * out;
    ctx.translate(W / 2, cy);
    ctx.scale(s, s);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    this._roundRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, u * 0.03);
    ctx.fill();
    ctx.fillStyle = this.accent;
    ctx.fillRect(-boxW * 0.2, boxH / 2 - Math.max(3, u * 0.006), boxW * 0.4, Math.max(3, u * 0.006));
    ctx.font = this._font(L.size, fam);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    L.lines.forEach((line, i) => {
      this._strokeText(ctx, line.text, 0, -totalH / 2 + lh * (i + 0.5), {
        fill: '#fff',
        lw: L.size * 0.06,
        stroke: 'rgba(0,0,0,0.8)',
      });
    });
    ctx.restore();
  }

  _drawOnScreenText(ctx, t, si) {
    if (si < 0) return;
    const sc = this.tl.scenes[si];
    if (!sc) return;
    // Nytt kapittel (fra kapittel 2): kapitteltittelen vises i stedet for scenens egen tekst.
    const chap = sc.chapter && sc.chapterNo > 1 ? sc.chapter : '';
    const text = chap || sc.onScreenText;
    if (!text) return;
    const a0 = sc.audioStart + 0.12;
    const a1 = Math.min(sc.audioStart + (chap ? 4.6 : 3.6), sc.end - 0.2);
    if (t < a0 || t > a1) return;
    if (!this.portrait && this.tl.intro && t < this.tl.intro.end + 0.4) return;
    const { W, H, u } = this;
    const fam = this.theme.titleFont;
    const raw = this.theme.titleUpper ? text.toUpperCase() : text;
    let L = this._ostCache.get(si);
    if (!L) {
      const base = u * (this.portrait ? 0.1 : 0.11) * (TITLE_FONT_FACTOR[fam] || 0.75);
      L = this._fitLines(raw, fam, base, this.portrait ? W * 0.8 : W * 0.5, 2);
      this._ostCache.set(si, L);
    }
    const kin = easeOutCubic(clamp((t - a0) / 0.4));
    const kout = clamp((a1 - t) / 0.3);
    const alpha = Math.min(kin, kout);
    const lh = L.size * 1.05;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = this._font(L.size, fam);
    ctx.textBaseline = 'middle';
    const barW = Math.max(4, u * 0.008);
    // Liten «KAPITTEL 3»-linje over kapitteltittelen.
    const kicker = chap ? `${this.texts.chapter || 'CHAPTER'} ${sc.chapterNo}` : '';
    const kSize = L.size * 0.36;
    const drawKicker = (x, y) => {
      ctx.font = this._font(kSize, fam);
      this._strokeText(ctx, kicker, x, y, { fill: this.accent, lw: kSize * 0.14, stroke: 'rgba(0,0,0,0.9)', shadow: kSize * 0.4 });
      ctx.font = this._font(L.size, fam);
    };
    if (this.portrait) {
      ctx.textAlign = 'center';
      const y0 = H * 0.3;
      if (kicker) drawKicker(W / 2, y0 - lh * 0.8 + (1 - kin) * u * 0.03);
      L.lines.forEach((line, i) => {
        this._strokeText(ctx, line.text, W / 2, y0 + lh * i + (1 - kin) * u * 0.03, {
          fill: this.accent,
          lw: L.size * 0.09,
          stroke: 'rgba(0,0,0,0.9)',
          shadow: L.size * 0.3,
        });
      });
    } else {
      ctx.textAlign = 'left';
      const x = W * 0.06 + (1 - kin) * -u * 0.05;
      const y0 = H * 0.16 + (kicker ? lh * 0.3 : 0);
      const top = kicker ? y0 - lh * 1.1 : y0 - lh * 0.45;
      ctx.fillStyle = this.accent;
      ctx.fillRect(x - barW * 2.5, top, barW, (y0 - lh * 0.45 - top + lh * L.lines.length) * kin);
      if (kicker) drawKicker(x, y0 - lh * 0.8);
      L.lines.forEach((line, i) => {
        this._strokeText(ctx, line.text, x, y0 + lh * i, {
          fill: '#fff',
          lw: L.size * 0.08,
          stroke: 'rgba(0,0,0,0.9)',
          shadow: L.size * 0.3,
        });
      });
    }
    ctx.restore();
  }

  _chunkAt(t) {
    const ch = this.chunks;
    if (!ch.length) return -1;
    let i = clamp(this._chunkCache, 0, ch.length - 1);
    if (t < ch[i].showStart) {
      while (i > 0 && t < ch[i].showStart) i--;
    } else {
      while (i < ch.length - 1 && t >= ch[i + 1].showStart) i++;
    }
    this._chunkCache = i;
    const c = ch[i];
    return t >= c.showStart && t < c.showEnd ? i : -1;
  }

  _layoutChunk(i) {
    let L = this._layoutCache.get(i);
    if (L) return L;
    const P = this.capPreset;
    const c = this.chunks[i];
    const m = this._measureCtx;
    const maxW = this.W * (this.portrait ? 0.84 : 0.8);
    let size = this.u * P.size[this.formatKey];
    let lines;
    for (let attempt = 0; attempt < 8; attempt++) {
      m.font = this._font(size, P.font);
      const space = m.measureText(' ').width + size * (P.gap || 0);
      lines = [];
      let cur = { words: [], w: 0 };
      for (const w of c.words) {
        const text = displayWord(w.text, P);
        const ww = m.measureText(text).width;
        if (cur.words.length && cur.w + space + ww > maxW) {
          lines.push(cur);
          cur = { words: [], w: 0 };
        }
        cur.w += (cur.words.length ? space : 0) + ww;
        cur.words.push({ text, w: ww, word: w });
      }
      if (cur.words.length) lines.push(cur);
      const tooWide = lines.some((l) => l.w > maxW);
      if ((lines.length <= P.maxLines && !tooWide) || attempt === 7) {
        // posisjoner
        for (const l of lines) {
          let x = (this.W - l.w) / 2;
          for (const w of l.words) {
            w.x = x + w.w / 2;
            x += w.w + space;
          }
        }
        break;
      }
      size *= 0.9;
    }
    L = { size, lines, lh: size * (this.style.captionStyle === 'clean' ? 1.35 : 1.18) };
    this._layoutCache.set(i, L);
    return L;
  }

  _captionCenterY() {
    const pos = this.style.captionPos;
    const cs = this.style.captionStyle;
    const H = this.H;
    if (pos === 'top') return H * (this.portrait ? 0.32 : 0.16);
    if (pos === 'middle') return H * 0.5;
    if (pos === 'bottom') return H * (this.portrait ? 0.74 : 0.86);
    // Tegnefilm: lavere, så ansiktene ikke dekkes.
    if (this.toon) return H * (this.portrait ? (cs === 'clean' ? 0.82 : 0.8) : cs === 'clean' ? 0.89 : 0.86);
    if (this.portrait) return H * (cs === 'clean' ? 0.72 : 0.64);
    return H * (cs === 'clean' ? 0.87 : 0.82);
  }

  _drawCaptions(ctx, t) {
    if (!this.capPreset) return;
    const i = this._chunkAt(t);
    if (i < 0) return;
    const c = this.chunks[i];
    const L = this._layoutChunk(i);
    const P = this.capPreset;
    const cs = this.style.captionStyle;
    const appear = clamp((t - c.showStart) / 0.12);
    const vanish = clamp((c.showEnd - t) / 0.1);
    const alpha = Math.min(appear, vanish);
    if (alpha <= 0) return;
    const cy = this._captionCenterY();
    const totalH = L.lh * L.lines.length;
    const { u } = this;
    const words = c.words;

    ctx.save();
    ctx.font = this._font(L.size, P.font);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = alpha;

    if (cs === 'clean') {
      L.lines.forEach((line, li) => {
        const y = cy - totalH / 2 + L.lh * (li + 0.5);
        const padX = L.size * 0.45;
        const bh = L.lh * 0.92;
        ctx.fillStyle = 'rgba(0,0,0,0.62)';
        this._roundRect(ctx, (this.W - line.w) / 2 - padX, y - bh / 2, line.w + padX * 2, bh, L.size * 0.25);
        ctx.fill();
      });
    }

    const scaleAll = cs === 'pop' ? 0.82 + 0.18 * easeOutBack(appear) : 1;
    const isActive = (w) => {
      const wi = words.indexOf(w.word);
      const nextStart = wi + 1 < words.length ? words[wi + 1].start : w.word.end + 0.35;
      return t >= w.word.start && t < nextStart;
    };
    L.lines.forEach((line, li) => {
      const y = cy - totalH / 2 + L.lh * (li + 0.5);
      // Pop: det aktive ordet forstørres, og ordene rundt skyves til side så de ikke kolliderer.
      let ai = -1;
      let pop = 1;
      if (cs === 'pop') {
        ai = line.words.findIndex(isActive);
        if (ai >= 0) pop = 1.06 + 0.1 * (1 - clamp((t - line.words[ai].word.start) / 0.14));
      }
      const push = ai >= 0 ? (line.words[ai].w * (pop - 1)) / 2 : 0;
      line.words.forEach((w, k) => {
        const active = ai >= 0 ? k === ai : isActive(w);
        const spoken = t >= w.word.start;
        const x = w.x + (ai < 0 || k === ai ? 0 : k < ai ? -push : push);
        ctx.save();
        ctx.translate(this.W / 2 + (x - this.W / 2) * scaleAll, cy + (y - cy) * scaleAll);
        let s = scaleAll;
        if (cs === 'pop' && active) s *= pop;
        ctx.scale(s, s);
        if (cs === 'pop') {
          this._strokeText(ctx, w.text, 0, 0, {
            fill: active ? this.accent : '#ffffff',
            lw: L.size * 0.2,
            stroke: '#000',
            shadow: L.size * 0.25,
            shadowColor: 'rgba(0,0,0,0.6)',
            shadowY: L.size * 0.04,
          });
        } else if (cs === 'karaoke') {
          this._strokeText(ctx, w.text, 0, 0, { fill: '#fff', lw: L.size * 0.15, stroke: '#000', shadow: L.size * 0.2 });
          const prog = spoken ? clamp((t - w.word.start) / Math.max(0.05, w.word.end - w.word.start)) : 0;
          if (prog > 0) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(-w.w / 2 - 2, -L.size, (w.w + 4) * prog, L.size * 2);
            ctx.clip();
            ctx.fillStyle = this.accent;
            ctx.fillText(w.text, 0, 0);
            ctx.restore();
          }
        } else if (cs === 'clean') {
          ctx.fillStyle = active ? this.accent : '#ffffff';
          ctx.fillText(w.text, 0, 0);
        } else {
          this._strokeText(ctx, w.text, 0, 0, {
            fill: '#fff',
            shadow: L.size * 0.35,
            shadowColor: 'rgba(0,0,0,0.9)',
            shadowY: L.size * 0.03,
          });
        }
        ctx.restore();
      });
    });
    ctx.restore();
    void u;
  }

  _drawOutro(ctx, t) {
    const O = this.tl.outro;
    if (!O || t < O.start) return;
    const { W, H, u } = this;
    const k = clamp((t - O.start) / 0.6);
    ctx.fillStyle = `rgba(0,0,0,${(0.55 * k).toFixed(3)})`;
    ctx.fillRect(0, 0, W, H);
    const fam = this.theme.titleFont;
    const thanks = this.theme.titleUpper ? this.texts.thanks.toUpperCase() : this.texts.thanks;
    const L = this._fitLines(thanks, fam, u * 0.11 * (TITLE_FONT_FACTOR[fam] || 0.75), W * 0.8, 2);
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.globalAlpha = k;
    ctx.font = this._font(L.size, fam);
    const ty = H * (this.portrait ? 0.4 : 0.38) + (1 - easeOutCubic(k)) * u * 0.04;
    L.lines.forEach((line, i) => {
      this._strokeText(ctx, line.text, W / 2, ty + i * L.size * 1.05, {
        fill: '#fff',
        lw: L.size * 0.06,
        stroke: 'rgba(0,0,0,0.85)',
        shadow: L.size * 0.3,
      });
    });
    ctx.restore();

    // Abonner-knapp
    const bk = clamp((t - O.start - 0.45) / 0.5);
    if (bk > 0) {
      const pulse = 1 + 0.035 * Math.sin((t - O.start) * 6);
      const s = easeOutBack(bk) * pulse;
      const bw = u * 0.46;
      const bh = u * 0.115;
      const by = H * (this.portrait ? 0.53 : 0.57);
      ctx.save();
      ctx.translate(W / 2, by);
      ctx.scale(s, s);
      ctx.globalAlpha = clamp(bk * 2);
      ctx.shadowColor = 'rgba(0,0,0,0.5)';
      ctx.shadowBlur = u * 0.03;
      ctx.fillStyle = '#e11d48';
      this._roundRect(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
      ctx.fill();
      ctx.shadowColor = 'rgba(0,0,0,0)';
      ctx.shadowBlur = 0;
      // lite "play"-ikon
      ctx.fillStyle = '#fff';
      const ix = -bw / 2 + bh * 0.62;
      ctx.beginPath();
      ctx.moveTo(ix - bh * 0.13, -bh * 0.17);
      ctx.lineTo(ix + bh * 0.17, 0);
      ctx.lineTo(ix - bh * 0.13, bh * 0.17);
      ctx.closePath();
      ctx.fill();
      const sub = this.texts.subscribe;
      const fs = this._fitLines(sub, 'SG Montserrat Black', bh * 0.42, bw - bh * 1.3, 1).size;
      ctx.font = this._font(fs, 'SG Montserrat Black');
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sub, bh * 0.22, bh * 0.02);
      ctx.restore();

      const mk = clamp((t - O.start - 0.9) / 0.5);
      if (mk > 0) {
        ctx.save();
        ctx.globalAlpha = mk * 0.9;
        ctx.font = this._font(u * 0.032, 'SG Inter Semi');
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        this._strokeText(ctx, this.texts.more, W / 2, by + bh * 0.95, { fill: '#e5e7eb', shadow: u * 0.01 });
        if (this.style.watermark) {
          ctx.font = this._font(u * 0.04, 'SG Montserrat Black');
          this._strokeText(ctx, this.style.watermark, W / 2, by + bh * 1.6, { fill: this.accent, shadow: u * 0.012 });
        }
        ctx.restore();
      }
    }
  }

  _drawWatermark(ctx) {
    const { W, H, u } = this;
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.font = this._font(u * 0.026, 'SG Inter Heavy');
    ctx.textBaseline = 'middle';
    if (this.portrait) {
      ctx.textAlign = 'center';
      this._strokeText(ctx, this.style.watermark, W / 2, H * 0.78, { fill: '#fff', shadow: u * 0.01 });
    } else {
      ctx.textAlign = 'right';
      this._strokeText(ctx, this.style.watermark, W - u * 0.035, u * 0.05, { fill: '#fff', shadow: u * 0.01 });
    }
    ctx.restore();
  }

  _drawProgress(ctx, t) {
    const { W, H, u } = this;
    const h = Math.max(3, u * 0.006);
    const p = clamp(t / Math.max(0.1, this.tl.duration));
    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    const y = this.portrait ? 0 : H - h;
    ctx.fillRect(0, y, W, h);
    ctx.fillStyle = this.accent;
    ctx.fillRect(0, y, W * p, h);
  }
}

// Velger en passende kamerabevegelse per scene (deterministisk).
export function pickMotion(index, seed = 0) {
  const list = ['zoom-in', 'pan-right', 'zoom-out', 'pan-left', 'zoom-in', 'pan-up', 'zoom-out', 'pan-down'];
  return list[(index + (seed % list.length)) % list.length];
}
