// Tegnefilm-scenen: bakgrunnsbildet (med rolig kamera og svak dybde), liv i bakgrunnen (skyer, fugler,
// trafikk, vær – se life.js), figurene, bakkeskyggene og effektene i slåsskamper (fx.js).
// Brukes av VideoRenderer når tidslinjen er i tegnefilm-modus (timeline.cartoon).
import { planScene, scenePoses, shotAt, shotLayout } from './anim.js';
import { drawToon } from './draw.js';
import { drawLife, lifeShake, drawStartle } from './life.js';
import { planShake, planPunch, actorSpots, drawBehind, drawFront } from './fx.js';
import { buildForeground, drawForeground, shotSeed } from './fore.js';
import { drawSet, drawSetLight, setInFront } from './sets.js';
import { normalizeCast, defaultCast, resolveStages } from './data.js';
import { clamp, lerp, hashString, easeInOutSine } from '../rng.js';

const TAU = Math.PI * 2;
const lumRGB = (v) => 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];

/** Temaet tilpasset tegnefilm: rene farger, ingen filmkorn/flimmer, harde klipp. */
export function cartoonTheme(th) {
  return {
    ...th,
    desat: 0,
    grade: th.grade ? { ...th.grade, alpha: (th.grade.alpha || 0) * 0.3 } : th.grade,
    vignette: (th.vignette ?? 0.5) * 0.5,
    grain: 0,
    flicker: 0,
    fog: false,
    leak: false,
    scanlines: false,
    particles: th.particles ? { ...th.particles, count: Math.round((th.particles.count || 0) * 0.5) } : th.particles,
    transition: 'cut',
  };
}

export class ToonStage {
  /**
   * @param {object} o
   * @param {number} o.width
   * @param {number} o.height
   * @param {boolean} o.portrait
   * @param {object} o.timeline
   * @param {(w:number,h:number)=>any} [o.createCanvas]  til lyssettingen av figurene (ellers uten)
   */
  constructor({ width, height, portrait, timeline, createCanvas = null }) {
    this.W = width;
    this.H = height;
    this.u = Math.min(width, height);
    this.portrait = portrait;
    this.tl = timeline;
    this.seed = timeline.seed ?? hashString(timeline.title || 'storygen');
    this.plans = new Map();
    this.boil = 1;
    this.createCanvas = createCanvas;
    this._light = new Map();
    this._tints = new Map();
    this._fores = new Map();
    this.setCartoon(null);
  }

  /**
   * Rolleliste, regi og liv i bakgrunnen. null = det som står i tidslinjen. Fra redigering i nettleseren
   * kan { cast, stages, life } sendes inn, så forhåndsvisningen oppdateres uten ny tidslinje.
   */
  setCartoon(o) {
    const tl = this.tl;
    let cast = normalizeCast(o?.cast || tl.cartoon?.cast || []);
    if (!cast.length) cast = defaultCast(tl.categoryId);
    this.cast = cast;
    const given = o?.stages || tl.scenes.map((s) => s.stage || null);
    const scenes = tl.scenes.map((s, i) => ({
      id: s.id,
      narration: s.narration || (s.words || []).map((w) => w.text).join(' '),
      ...(given[i] ? { stage: given[i] } : {}),
    }));
    this.stages = resolveStages(scenes, cast, this.seed);
    this.lifes = o?.life || tl.scenes.map((s) => s.life || null);
    this.plans.clear();
  }

  plan(idx) {
    let p = this.plans.get(idx);
    if (p) return p;
    const tl = this.tl;
    const sc = tl.scenes[idx];
    const last = idx === tl.scenes.length - 1;
    p = planScene({
      scene: { ...sc, stage: this.stages[idx] },
      cast: this.cast,
      portrait: this.portrait,
      aspect: this.W / this.H,
      seed: this.seed,
      outro: last && tl.outro ? tl.outro : null,
    });
    if (this.plans.size >= 16) this.plans.delete(this.plans.keys().next().value);
    this.plans.set(idx, p);
    return p;
  }

  /** Hvor i bildet figuren står i dette utsnittet (nærbilde: litt mer mot midten). */
  _screenX(x, type, n) {
    return type === 'close' && n === 1 ? lerp(x, 0.5, 0.35) : x;
  }

  /**
   * Tegner scenen (bakgrunn + figurer) ved tid t.
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} idx      scenenummer
   * @param {number} t
   * @param {any} img         bakgrunnsbildet (eller null)
   * @param {(ctx)=>void} fallback  tegner en reservebakgrunn
   * @param {object} [depth]   dybdeeffekt: { over, warp({p, side, fx, fy}, rect) → bilde med forskjøvne lag }
   */
  drawScene(ctx, idx, t, img, fallback, depth = null) {
    const sc = this.tl.scenes[idx];
    const plan = this.plan(idx);
    const shot = shotAt(plan, t);
    const L0 = shotLayout(this.portrait, shot.type, plan.n);
    let L = plan.scaleK && plan.scaleK !== 1 ? { ...L0, scale: L0.scale * plan.scaleK } : L0;
    // Den som sitter (trone, stein): kameraet senkes litt i halvnære og nære bilder, så hodet er på samme sted.
    if (plan.sitLift && shot.type !== 'wide') L = { ...L, ground: L.ground - plan.sitLift * L.scale * 0.85 };
    const poses = plan.n ? scenePoses(plan, t, shot.type) : [];
    // Kameraet ser mot den som snakker.
    const lead = poses.find((q) => q.A.talk) || poses[0];
    let zoom;
    let fx;
    let fy = 0.5;
    let u;
    let side;
    if (plan.n) {
      u = clamp((t - shot.t0) / Math.max(0.5, shot.t1 - shot.t0));
      zoom = L.zoom * (1 + 0.03 * easeInOutSine(u));
      fx = lead ? clamp(this._screenX(lead.x, shot.type, plan.n), 0, 1) : 0.5;
      if (plan.duel) {
        // Slåsskamp: kameraet holder begge kjemperne i bildet (midt mellom dem, rolig etter).
        const sc0 = (L.scale * this.H) / this.W;
        const xs = poses.filter((q) => q.A.k < 2).map((q) => q.x + (q.pose.x || 0) * sc0 * 0.5);
        if (xs.length === 2) fx = clamp((xs[0] + xs[1]) / 2, 0.3, 0.7);
      }
      if (shot.type === 'close') fy = 0.42;
      // Dybden glir annenhver vei fra utsnitt til utsnitt.
      side = hashString(`${sc.id}:${Math.round(shot.t0 * 10)}`) & 1 ? 1 : -1;
    } else {
      // Ingen figurer: rolig innzooming over bakgrunnen.
      u = clamp((t - sc.start) / Math.max(0.5, sc.end - sc.start));
      zoom = lerp(1.04, 1.12, easeInOutSine(u));
      fx = 0.5 + (sc.focusX ?? 0) * 0.15;
      fy = 0.5 + (sc.focusY ?? 0) * 0.1;
      side = (sc.focusX ?? 1) < 0 ? -1 : 1;
    }
    const { W, H } = this;
    const life = this.lifes[idx] || null;
    // Eksplosjoner og treff rister kameraet litt (zoomet en anelse inn, så kantene ikke synes).
    const s1 = lifeShake(life, t, H);
    const s2 = plan.n ? planShake(plan, t, H) : null;
    const shake = s1 && s2 ? { x: s1.x + s2.x, y: s1.y + s2.y } : s1 || s2;
    // Rask innzooming på dramatiske øyeblikk (treff, sjokk): hele bildet, mot figurene.
    const punch = plan.n ? planPunch(plan, t) * (this.portrait ? 0.5 : 1) : 0;
    const cam = shake || punch > 0.001;
    if (cam) {
      let px = W / 2;
      let py = H / 2;
      if (punch > 0.001) {
        const who = poses.filter((q) => (plan.duel ? q.A.k < 2 : q.A === lead?.A));
        if (who.length) px = (who.reduce((a, q) => a + this._screenX(q.x, shot.type, plan.n), 0) / who.length) * W;
        py = clamp(L.ground * H - L.scale * H * 0.62, H * 0.3, H * 0.7);
      }
      const k = (shake ? 1.025 : 1) * (1 + punch);
      ctx.save();
      ctx.translate(px + (shake?.x || 0), py + (shake?.y || 0));
      ctx.scale(k, k);
      ctx.translate(-px, -py);
    }
    ctx.globalAlpha = 1;
    let T;
    if (img && img.width) {
      // Dybde: nære ting i bakgrunnen glir litt mer enn fjerne mens kameraet kjører rolig inn.
      const dm = depth ? { p: easeInOutSine(u) - 0.5, side, fx, fy } : null;
      T = this._drawBg(ctx, img, sc, zoom * (depth?.over || 1), fx, fy, depth, dm);
    } else {
      fallback(ctx);
      T = { x: 0, y: 0, w: W, h: H };
    }
    const lo = life ? { life, sc, t, T, W, H, avoid: poses.map((q) => this._screenX(q.x, shot.type, plan.n)) } : null;
    if (lo) {
      drawLife(ctx, 'sky', lo);
      drawLife(ctx, 'mid', lo);
    }
    const lw = this._line(L);
    // Utendørs: fugler i bakgrunnen skvetter og flyr bort når noe smeller.
    const startle = plan.n ? this._startlesOf(plan, sc, life) : null;
    if (startle) drawStartle(ctx, { T, t, lw: lw * 0.8, times: startle, seed: hashString(`${sc.id}:startle`) });
    const fo = poses.length
      ? { plan, t, lw, H, screenX: (x) => this._screenX(x, shot.type, plan.n) * W, spots: actorSpots(poses, (x) => this._screenX(x, shot.type, plan.n) * W, L.ground * H, L.scale * H) }
      : null;
    if (fo) drawBehind(ctx, fo);
    // Tingen i scenen (bål, trone …) bak figurene; bord, talerstol og kasser å gjemme seg bak foran dem.
    const so = plan.set ? { plan, t, S: L.scale * H, gy: L.ground * H, lw, screenX: (x) => this._screenX(x, shot.type, plan.n) * W } : null;
    if (so) drawSet(ctx, 'back', so);
    const light = this._lightOf(idx, img, sc);
    this._drawActors(ctx, poses, L, shot.type, plan.n, light);
    ctx.globalAlpha = 1;
    if (so) {
      drawSet(ctx, 'front', so);
      if (setInFront(plan)) this._armsOnTable(ctx, poses, L, shot.type, plan, light);
      drawSetLight(ctx, so);
    }
    // Forgrunn (ute): gress, busker og steiner foran figurene.
    const fg = this._foreOf(idx, plan, shot, img, sc);
    if (fg) drawForeground(ctx, fg, { W, H, t, pan: T.x + T.w / 2 - W / 2, zoom: plan.n ? zoom / L.zoom : zoom / 1.04, seed: this.seed });
    if (lo) drawLife(ctx, 'near', lo);
    if (fo) {
      drawFront(ctx, fo);
      ctx.globalAlpha = 1;
    }
    if (cam) ctx.restore();
  }

  /**
   * Lyset i bakgrunnsbildet (regnes én gang per bilde): gjennomsnittsfargen rundt figurene, hvor lyst det er,
   * og hvilken side lyset kommer fra. Brukes til å farge figurene så de hører hjemme i bildet.
   */
  _lightOf(idx, img, sc) {
    if (!img || !img.width || !this.createCanvas) return null;
    const hit = this._light.get(idx);
    if (hit && hit.img === img) return hit.L;
    let L = null;
    try {
      const cw = 24;
      const ch = 14;
      const c = this.createCanvas(cw, ch);
      const g = c.getContext('2d');
      const crop = sc.crop || { x: 0, y: 0, w: 1, h: 1 };
      g.drawImage(img, crop.x * img.width, crop.y * img.height, crop.w * img.width, crop.h * img.height, 0, 0, cw, ch);
      const d = g.getImageData(0, 0, cw, ch).data;
      const lumOf = (i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
      let r = 0;
      let gg = 0;
      let b = 0;
      let n = 0;
      let lum = 0;
      let left = 0;
      let right = 0;
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          const i = (y * cw + x) * 4;
          const l = lumOf(i);
          lum += l;
          if (y >= ch * 0.35) {
            r += d[i];
            gg += d[i + 1];
            b += d[i + 2];
            n++;
          }
          if (y < ch * 0.6) {
            if (x < cw * 0.4) left += l;
            else if (x >= cw * 0.6) right += l;
          }
        }
      }
      lum /= cw * ch;
      const side = (right - left) / (cw * ch * 0.6 * 0.4);
      // Fargetonen fra omgivelsene: i lyse bilder bare tonen (samme lysstyrke som figurene),
      // i mørke bilder (kveld, natt) også mørkere.
      const amb = [r / n, gg / n, b / n];
      const al = Math.max(1, 0.2126 * amb[0] + 0.7152 * amb[1] + 0.0722 * amb[2]);
      const target = lerp(al, 200, clamp((lum - 0.22) / 0.3));
      L = {
        amb: amb.map((v) => Math.round(clamp((v * target) / al, 0, 255))),
        lum,
        side: Math.abs(side) > 0.04 ? Math.sign(side) : 0,
        // Mer farge fra omgivelsene jo mørkere bildet er (kveld, natt, inne med levende lys).
        tint: 0.12 + 0.26 * clamp((0.6 - lum) / 0.45),
        dim: clamp((0.42 - lum) / 0.25),
      };
      L.key = `${L.amb.join(',')}|${L.tint.toFixed(3)}|${L.dim.toFixed(2)}`;
    } catch {
      L = null;
    }
    this._light.set(idx, { img, L });
    return L;
  }

  /**
   * Tegner figurene. Med lys: figurenes farger blandes med fargetonen i bildet (regnes én gang per scene
   * og figur, så det koster ingenting per bilde) – øyehvitene og strekene beholdes, så de er lette å lese.
   */
  _drawActors(ctx, poses, L, type, n, light) {
    for (const q of poses) this._drawActor(ctx, q, L, type, n, light ? this._tinted(q.A.P, light) : q.A.P);
  }

  /** Når fuglene skvetter (store treff, slag i bordet, eksplosjoner) – bare utendørs og ikke om natten. */
  _startlesOf(plan, sc, life) {
    if (plan.startles !== undefined) return plan.startles;
    let out = null;
    if (sc.setting === 'outdoor' && !life?.indoor && !life?.types?.includes('stars')) {
      const ts = [];
      for (const f of plan.fx || []) if (f.type === 'big') ts.push(f.t);
      for (const h of plan.setHits || []) ts.push(h);
      for (const s of plan.shakes || []) if (s.amp >= 1) ts.push(s.t);
      for (const p of plan.punches || []) if (p.amp >= 0.05) ts.push(p.t);
      ts.sort((a, b) => a - b);
      const keep = [];
      for (const x of ts) if (!keep.length || x - keep[keep.length - 1] > 4.5) keep.push(x);
      if (keep.length) out = keep;
    }
    plan.startles = out;
    return out;
  }

  /** Hender som ligger på bordet eller talerstolen tegnes på nytt over platen (armene foran, kroppen bak). */
  _armsOnTable(ctx, poses, L, type, plan, light) {
    const { W, H } = this;
    const S = L.scale * H;
    const gy = L.ground * H;
    for (const q of poses) {
      const th = q.A.tableH;
      const p = q.pose;
      if (!th || !p.onTable) continue;
      const sides = ['L', 'R'].filter((side) => p.onTable[side]);
      if (!sides.length) continue;
      const x = this._screenX(q.x, type, plan.n) * W;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, gy - th * S);
      ctx.clip();
      drawToon(ctx, light ? this._tinted(q.A.P, light) : q.A.P, p, { x, y: gy, scale: S, line: this._line(L), boil: this.boil, only: sides });
      ctx.restore();
    }
  }

  _tinted(P, light) {
    const key = `${P.id}|${light.key}`;
    let T = this._tints.get(key);
    if (T) return T;
    const [ar, ag, ab] = light.amb;
    const k = light.tint;
    const mix = (hex) => {
      if (typeof hex !== 'string' || hex[0] !== '#' || (hex.length !== 7 && hex.length !== 4)) return hex;
      const v = hex.length === 4 ? hex.slice(1).split('').map((ch) => parseInt(ch + ch, 16)) : [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
      // Fargetonen fra bildet, men samme lysstyrke som før (svart hår forblir mørkt) – unntatt i mørke
      // bilder, der figurene også blir mørkere.
      let o = [lerp(v[0], ar, k), lerp(v[1], ag, k), lerp(v[2], ab, k)];
      const lv = lumRGB(v);
      const lo = Math.max(1, lumRGB(o));
      const want = lerp(lv, lo, light.dim);
      o = o.map((x) => Math.round(clamp((x * want) / lo, 0, 255)));
      return `#${o.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
    };
    const c = {};
    for (const [name, v] of Object.entries(P.c)) c[name] = mix(v);
    T = { ...P, c, id: key };
    if (this._tints.size > 64) this._tints.clear();
    this._tints.set(key, T);
    return T;
  }

  /** Forgrunnen for dette utsnittet (lages én gang). Bare ute, ikke i nærbilder, og ikke oppå figurene. */
  _foreOf(idx, plan, shot, img, sc) {
    if (sc.setting !== 'outdoor' || !this.createCanvas || !img || !img.width || shot.type === 'close') return null;
    const si = plan.shots.indexOf(shot);
    const key = `${idx}|${si}`;
    const hit = this._fores.get(key);
    if (hit && hit.img === img) return hit.fg;
    // Hvor figurene står i dette utsnittet (også der de går).
    let lo = 1;
    let hi = 0;
    for (const A of plan.actors) {
      const xs = [A.x0, ...A.path.filter((p) => p.t1 > shot.t0 && p.t0 < shot.t1).flatMap((p) => [p.x0, p.x1])];
      for (const x of xs) {
        lo = Math.min(lo, x);
        hi = Math.max(hi, x);
      }
    }
    const edge = this.portrait ? 0.3 : 0.24;
    let fg = null;
    try {
      fg = buildForeground(this.createCanvas, {
        W: this.W,
        H: this.H,
        img,
        crop: sc.crop,
        seed: shotSeed(this.seed, idx, si),
        portrait: this.portrait,
        left: !plan.n || lo > edge,
        right: !plan.n || hi < 1 - edge,
      });
    } catch {
      fg = null;
    }
    if (this._fores.size > 12) this._fores.delete(this._fores.keys().next().value);
    this._fores.set(key, { img, fg });
    return fg;
  }

  /** Tegner bakgrunnen og returnerer hvor bildet havnet på skjermen (livet i bakgrunnen følger det). */
  _drawBg(ctx, img, sc, zoom, fx, fy, depth, dm) {
    const { W, H } = this;
    const crop = sc.crop || { x: 0, y: 0, w: 1, h: 1 };
    const iw = img.width;
    const ih = img.height;
    const sx = crop.x * iw;
    const sy = crop.y * ih;
    const sw = crop.w * iw;
    const sh = crop.h * ih;
    const k = Math.max(W / sw, H / sh) * zoom;
    const dw = sw * k;
    const dh = sh * k;
    const maxX = Math.max(0, (dw - W) / 2);
    const maxY = Math.max(0, (dh - H) / 2);
    const ox = clamp((0.5 - fx) * W * 0.5, -maxX, maxX);
    const oy = clamp((0.5 - fy) * H * 0.5, -maxY, maxY);
    const destX = (W - dw) / 2 + ox;
    const destY = (H - dh) / 2 + oy;
    let src = img;
    if (depth && dm) {
      // Bare den delen av bildet som synes, flyttes (med litt margin).
      const rect = {
        x0: Math.max(sx, sx - destX / k) - 2,
        y0: Math.max(sy, sy - destY / k) - 2,
        x1: Math.min(sx + sw, sx + (W - destX) / k) + 2,
        y1: Math.min(sy + sh, sy + (H - destY) / k) + 2,
      };
      src = depth.warp({ ...dm, cx: sx + sw * fx, cy: sy + sh * fy }, rect) || img;
    }
    if (src !== img) ctx.imageSmoothingQuality = 'low';
    ctx.drawImage(src, sx, sy, sw, sh, destX, destY, dw, dh);
    if (src !== img) ctx.imageSmoothingQuality = 'high';
    return { x: destX, y: destY, w: dw, h: dh };
  }

  _drawActor(ctx, q, L, type, n, P = q.A.P) {
    const { W, H } = this;
    const scale = L.scale * H;
    const x = this._screenX(q.x, type, n) * W;
    const gy = L.ground * H;
    if (x < -scale * 0.9 || x > W + scale * 0.9) return;
    const pose = q.pose;
    // Skygge på bakken (bare når bakken er i bildet).
    if (gy < H + scale * 0.06) {
      const air = clamp((pose.y || 0) / 0.15, 0, 1);
      const w = scale * (0.2 + q.A.m.belly * 0.6) * (1 - air * 0.35);
      ctx.fillStyle = `rgba(20,12,30,${(0.2 * (1 - air * 0.5)).toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(x + (pose.x || 0) * scale, gy + scale * 0.004, w, scale * 0.032, 0, 0, TAU);
      ctx.fill();
    }
    drawToon(ctx, P, pose, { x, y: gy, scale, line: this._line(L), boil: this.boil });
  }

  /** Strektykkelsen for figurene (og effektene rundt dem) i dette utsnittet. */
  _line(L) {
    const k = this.u / 1080;
    return clamp(L.scale * this.H * 0.011, 2.4 * k, 9 * k);
  }

  /** For miniatyrbildet: den som snakker i scenen (og hvor). */
  leadOf(idx) {
    const plan = this.plan(idx);
    return plan.actors[0] || null;
  }
}
