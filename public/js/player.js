// Forhåndsvisning i nettleseren: samme videomotor som brukes når MP4-en lages,
// tegnet på <canvas> og synkronisert med lydmiksen.
import { VideoRenderer } from '/shared/renderer.js';
import { FONTS } from '/shared/fonts.js';
import { h, clear, fmtTime, ICONS, store } from './ui.js';
import { fileUrl } from './api.js';

let fontsPromise = null;
export function loadVideoFonts() {
  if (!fontsPromise) {
    fontsPromise = Promise.allSettled(
      FONTS.map(async (f) => {
        const face = new FontFace(f.family, `url(/fonts/${f.file})`);
        await face.load();
        document.fonts.add(face);
      }),
    );
  }
  return fontsPromise;
}

function loadImg(src) {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// Med flere scener enn dette (lange videoer) lastes bare bildene rundt avspillingsposisjonen.
const EAGER_MAX = 60;
// Videoen har 30 bilder per sekund (tegnefilm: 24, se timeline.fps) – flere tegninger enn det under
// avspilling er bortkastet.
const PREVIEW_FPS = 30;

const idle = (fn) => (window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 30));

const makeCanvas = (w, hgt) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = hgt;
  return c;
};

export class Player {
  constructor({ onScene, emptyText } = {}) {
    this.onScene = onScene;
    this.emptyText = emptyText || 'Forhåndsvisningen vises her når stemme og bilder er laget.';
    this.key = null;
    this.t = 0;
    this.playing = false;
    this.renderer = null;
    this.audio = null;
    this.duration = 0;
    this.sceneIdx = -1;
    this.dragging = false;
    this.needsDraw = false;
    this.pendingStyle = null;
    this.destroyed = false;
    this.loadToken = 0;

    this.box = h('div', { class: 'player' });
    this.timeEl = h('span', { class: 'time' }, '0:00 / 0:00');
    this.playBtn = h('button', { class: 'ctl', title: 'Spill av / pause (mellomrom)', html: ICONS.play, onClick: () => this.toggle() });
    this.restartBtn = h('button', { class: 'ctl', title: 'Fra start', html: ICONS.restart, onClick: () => this.seek(0) });
    // Lydstyrke: huskes mellom øktene. Glidebryteren går 0–100 %, og lyden følger en kurve som
    // passer øret (halvveis på bryteren låter omtrent halvparten så høyt).
    const savedVol = store('volume');
    this.volume = typeof savedVol === 'number' && savedVol >= 0 && savedVol <= 1 ? savedVol : 1;
    this.muted = store('muted') === true;
    this.muteBtn = h('button', { class: 'ctl', onClick: () => this.toggleMute() });
    this.volEl = h('input', { type: 'range', class: 'vol', min: 0, max: 1, step: 0.01, value: this.volume, 'aria-label': 'Lydstyrke' });
    this.volEl.addEventListener('input', () => this.setVolume(Number(this.volEl.value)));
    this.volEl.addEventListener('change', () => store('volume', this.volume));
    // Musehjul over lydstyrken justerer den i steg på 5 %.
    this.volEl.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.setVolume((this.muted ? 0 : this.volume) + (e.deltaY < 0 ? 0.05 : -0.05));
        store('volume', this.volume);
      },
      { passive: false },
    );
    this.fullBtn = h('button', { class: 'ctl', title: 'Fullskjerm', html: ICONS.full, onClick: () => this.fullscreen() });
    this.scrub = h('input', { type: 'range', min: 0, max: 1, step: 0.01, value: 0, 'aria-label': 'Tidslinje' });
    this.scrub.addEventListener('pointerdown', () => {
      this.dragging = true;
    });
    this.scrub.addEventListener('pointerup', () => {
      this.dragging = false;
    });
    this.scrub.addEventListener('input', () => {
      this.poster = false;
      this.seek(Number(this.scrub.value));
    });
    this.volBox = h('div', { class: 'volume' }, this.muteBtn, this.volEl);
    this.controls = h('div', { class: 'controls' }, this.playBtn, this.restartBtn, this.scrub, this.timeEl, this.volBox, this.fullBtn);
    this.el = h('div', { class: 'player-wrap' }, this.box, this.controls);
    this._syncVolume();
    this._showEmpty(this.emptyText);
    this._tick = this._tick.bind(this);
    this.raf = requestAnimationFrame(this._tick);
  }

  _showEmpty(text, portrait = false) {
    this.box.classList.toggle('portrait', portrait);
    clear(this.box).appendChild(h('div', { class: 'empty' }, h('div', null, text)));
    this.controls.classList.add('hidden');
  }

  /** Laster (eller oppdaterer) forhåndsvisningen fra et prosjekt. */
  async load(project) {
    const portrait = project.format === 'shorts';
    const tl = project.timeline;
    const mix = project.assets?.mix;
    if (!tl || !mix) {
      this._teardown();
      this.key = null;
      this.tlRef = null;
      this._showEmpty(this.emptyText, portrait);
      return;
    }
    // Samme tidslinje-objekt som sist (uendret prosjekt): ingen grunn til å sammenligne innholdet.
    if (tl === this.tlRef && mix === this.mixRef) {
      this.setStyle(project.style || {});
      return;
    }
    const key = `${project.id}|${mix}|${JSON.stringify(tl)}`;
    this.tlRef = tl;
    this.mixRef = mix;
    if (key === this.key) {
      this.setStyle(project.style || {});
      return;
    }
    const sameProject = this.key && this.key.startsWith(`${project.id}|`);
    const keepT = sameProject ? this.t : 0;
    // Før første avspilling vises et «plakatbilde» litt inn i videoen (t=0 er en svart inntoning).
    this.poster = !sameProject || this.poster;
    this.key = key;
    const token = ++this.loadToken;
    this._teardown();
    this.box.classList.toggle('portrait', portrait);
    clear(this.box).appendChild(h('div', { class: 'empty' }, h('div', null, h('span', { class: 'spinner' }), ' Laster forhåndsvisning …')));

    await loadVideoFonts();
    const urls = tl.scenes.map((s) => (s.image ? fileUrl(project.id, s.image) : null));
    // Dybdekart (2.5D-dybdeeffekten) lastes sammen med bildene.
    const depthUrls = tl.scenes.map((s) => (s.image && s.depth ? fileUrl(project.id, s.depth) : null));
    const lazy = urls.length > EAGER_MAX;
    const none = () => new Array(urls.length).fill(null);
    const [images, depths] = lazy
      ? [none(), none()]
      : await Promise.all([Promise.all(urls.map((u) => loadImg(u))), Promise.all(depthUrls.map((u) => loadImg(u)))]);
    if (token !== this.loadToken || this.destroyed) return;
    this.lazy = lazy;
    this.imgUrls = urls;
    this.depthUrls = depthUrls;
    this.images = images;
    this.depths = depths;
    this.imgState = new Map();

    const W = portrait ? 720 : 1280;
    const H = portrait ? 1280 : 720;
    this.canvas = makeCanvas(W, H);
    this.g = this.canvas.getContext('2d');
    this.renderer = new VideoRenderer({ width: W, height: H, timeline: tl, images, depths, createCanvas: makeCanvas, style: project.style || {} });
    this._lastFrame = -1;
    this.duration = tl.duration;
    this.timeline = tl;
    this.scrub.max = String(tl.duration);

    this.audio = new Audio(fileUrl(project.id, mix));
    this.audio.preload = 'auto';
    this._syncVolume();
    this.audio.addEventListener('ended', () => {
      if (this.playing) this._ended();
    });
    this.audioOk = true;
    this.audio.addEventListener('error', () => {
      this.audioOk = false;
    });

    this.bigPlay = h('button', { class: 'bigplay', title: 'Spill av', html: ICONS.play, onClick: () => this.toggle() });
    this.canvas.addEventListener('click', () => this.toggle());
    this.canvas.addEventListener('dblclick', () => this.fullscreen());
    clear(this.box).append(this.canvas, this.bigPlay);
    this.controls.classList.remove('hidden');
    this.sceneIdx = -1;
    this.seek(Math.min(keepT, Math.max(0, tl.duration - 0.05)));
  }

  _teardown() {
    this.playing = false;
    this.box.classList.remove('playing');
    this.playBtn.innerHTML = ICONS.play;
    if (this.audio) {
      try {
        this.audio.pause();
        this.audio.removeAttribute('src');
        this.audio.load();
      } catch {
        /* ignorer */
      }
    }
    this.audio = null;
    this.renderer = null;
  }

  setStyle(style) {
    this.pendingStyle = { ...style };
    this.needsDraw = true;
  }

  /**
   * Tegnefilm: viser endrede figurer, regi og liv i bakgrunnen med en gang, uten ny tidslinje.
   * @param {{cast?:Array, stages?:Array, life?:Array}|null} o
   */
  setCartoon(o) {
    this.pendingCartoon = o;
    this.needsDraw = true;
  }

  toggle() {
    if (!this.renderer) return;
    if (this.playing) this.pause();
    else this.play();
  }

  async play() {
    if (!this.renderer) return;
    this.poster = false;
    if (this.t >= this.duration - 0.05) this.seek(0);
    this.playing = true;
    this.box.classList.add('playing');
    this.playBtn.innerHTML = ICONS.pause;
    this.clockStart = performance.now() - this.t * 1000;
    if (this.audio && this.audioOk) {
      try {
        this.audio.currentTime = this.t;
        await this.audio.play();
      } catch {
        // Kan ikke spille lyd (f.eks. blokkert) – kjør videre uten lyd.
        this.audioOk = false;
        this.clockStart = performance.now() - this.t * 1000;
      }
    }
  }

  pause() {
    this.t = this._time();
    this.playing = false;
    this.box.classList.remove('playing');
    this.playBtn.innerHTML = ICONS.play;
    if (this.audio) this.audio.pause();
    this.needsDraw = true;
  }

  seek(t) {
    this.t = Math.max(0, Math.min(this.duration || 0, Number(t) || 0));
    this.clockStart = performance.now() - this.t * 1000;
    if (this.audio && this.audioOk) {
      try {
        this.audio.currentTime = this.t;
      } catch {
        /* ignorer */
      }
    }
    this._lastAt = null;
    this.needsDraw = true;
  }

  /** Spill av fra starten av scene nr. idx. */
  playScene(idx) {
    const s = this.timeline?.scenes?.[idx];
    if (!s) return false;
    this.poster = false;
    this.seek(Math.max(0, s.start + (idx === 0 ? 0 : 0.05)));
    this.play();
    return true;
  }

  /** Lydstyrke 0–1 (fra glidebryteren). Å dra den opp slår også på lyden igjen. */
  setVolume(v) {
    this.volume = Math.max(0, Math.min(1, Math.round(Number(v) * 100) / 100 || 0));
    this.muted = this.volume === 0;
    store('muted', this.muted);
    this._syncVolume();
  }

  toggleMute() {
    if (this.muted || this.volume === 0) {
      this.muted = false;
      if (this.volume === 0) this.volume = 0.5;
    } else {
      this.muted = true;
    }
    store('muted', this.muted);
    store('volume', this.volume);
    this._syncVolume();
  }

  _syncVolume() {
    const silent = this.muted || this.volume === 0;
    if (this.audio) {
      // Kvadratisk kurve: gir finere kontroll på de lave nivåene, slik øret oppfatter lyd.
      this.audio.volume = this.volume * this.volume;
      this.audio.muted = silent;
    }
    const shown = silent ? 0 : this.volume;
    if (Number(this.volEl.value) !== shown) this.volEl.value = String(shown);
    this.volEl.style.setProperty('--fill', `${Math.round(shown * 100)}%`);
    const pct = `${Math.round(shown * 100)} %`;
    this.volEl.title = `Lydstyrke ${pct}`;
    this.volEl.setAttribute('aria-valuetext', pct);
    this.muteBtn.innerHTML = silent ? ICONS.mute : this.volume < 0.5 ? ICONS.volLow : ICONS.vol;
    this.muteBtn.title = silent ? 'Slå på lyden (M)' : 'Demp lyden (M)';
  }

  fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else this.box.requestFullscreen?.().catch(() => {});
  }

  _time() {
    if (!this.playing) return this.t;
    const now = performance.now();
    if (this.audio && this.audioOk && !this.audio.paused) {
      const at = this.audio.currentTime;
      if (at !== this._lastAt) {
        this._lastAt = at;
        this._lastPerf = now;
        return at;
      }
      return at + Math.min(0.25, (now - this._lastPerf) / 1000);
    }
    return (now - this.clockStart) / 1000;
  }

  _ended() {
    this.t = this.duration;
    this.pause();
  }

  _tick() {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this._tick);
    if (!this.renderer) return;
    if (this.pendingStyle) {
      this.renderer.setStyle(this.pendingStyle);
      this.pendingStyle = null;
    }
    if (this.pendingCartoon !== undefined) {
      this.renderer.setCartoon?.(this.pendingCartoon);
      this.pendingCartoon = undefined;
    }
    if (!this.playing && !this.needsDraw) return;
    let t = this._time();
    if (this.playing) {
      this.t = t;
      if (t >= this.duration) {
        t = this.duration;
        this._ended();
      }
    }
    // Under avspilling tegnes bare nye videobilder (30 per sekund, tegnefilm 24), ikke hver skjermoppdatering.
    const frame = Math.floor(t * (this.timeline.fps || PREVIEW_FPS));
    if (this.playing && !this.needsDraw && frame === this._lastFrame) return;
    this._lastFrame = frame;
    this.needsDraw = false;
    const tl = this.timeline;
    const drawT = this.poster && !this.playing ? Math.min(this.duration * 0.5, tl.intro ? Math.max(1.6, tl.intro.end - 0.8) : (tl.scenes[0]?.audioStart ?? 0) + 1.5) : t;
    if (this.lazy) this._wantImages(drawT);
    try {
      this.renderer.render(this.g, Math.min(drawT, Math.max(0, this.duration - 0.001)));
    } catch (e) {
      console.error('Feil i forhåndsvisning:', e);
    }
    if (!this.dragging) this.scrub.value = String(t);
    this.timeEl.textContent = `${fmtTime(t)} / ${fmtTime(this.duration)}`;
    const scenes = this.timeline.scenes;
    let idx = -1;
    for (let i = 0; i < scenes.length; i++) {
      if (t >= scenes[i].start && t < scenes[i].end) {
        idx = i;
        break;
      }
    }
    if (idx !== this.sceneIdx) {
      this.sceneIdx = idx;
      this.onScene?.(idx, this.timeline.scenes[idx]?.id);
    }
    this._warmNext(idx);
  }

  /**
   * Dybdeeffekten trenger ca. 20–50 ms oppbygging per scene. Gjør det for neste scene mens
   * nettleseren ellers er ledig, så overgangen ikke hakker.
   */
  _warmNext(idx) {
    const r = this.renderer;
    if (!r || this._warming || idx < 0) return;
    const next = idx + 1;
    if (!r.needsWarm(next)) return;
    this._warming = true;
    const token = this.loadToken;
    idle(() => {
      this._warming = false;
      if (token === this.loadToken && this.renderer === r) r.warmDepth(next);
    });
  }

  /** Lange videoer: laster bildene rundt tidspunktet t og slipper dem som er langt unna. */
  _wantImages(t) {
    const sc = this.timeline?.scenes || [];
    if (!sc.length || !this.renderer) return;
    const i = Math.max(0, this.renderer._sceneAt(Math.min(t, Math.max(0, this.duration - 0.001))));
    const token = this.loadToken;
    for (let k = Math.max(0, i - 1); k <= Math.min(sc.length - 1, i + 3); k++) {
      if (this.imgState.has(k) || !this.imgUrls[k]) continue;
      this.imgState.set(k, 'loading');
      const decoded = (u) =>
        loadImg(u).then(async (img) => {
          try {
            await img?.decode();
          } catch {
            /* tegnes uansett */
          }
          return img;
        });
      Promise.all([decoded(this.imgUrls[k]), decoded(this.depthUrls[k])]).then(([img, depth]) => {
        if (!img || token !== this.loadToken || this.imgState.get(k) !== 'loading') return;
        this.images[k] = img;
        this.depths[k] = depth;
        this.imgState.set(k, 'ok');
        this.needsDraw = true;
      });
    }
    for (const k of [...this.imgState.keys()]) {
      if (k < i - 6 || k > i + 10) {
        this.imgState.delete(k);
        this.images[k] = null;
        this.depths[k] = null;
      }
    }
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this._teardown();
    if (document.fullscreenElement === this.box) document.exitFullscreen?.();
  }
}
