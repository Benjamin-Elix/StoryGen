// Omvisning: fremhever én del av siden om gangen og forklarer den i en liten boble.
import { h, store } from './ui.js';

let active = null;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Har brukeren sett (eller hoppet over) denne omvisningen? */
export function tourSeen(id) {
  return Boolean((store('tours') || {})[id]);
}

/** Viser omvisningene på nytt neste gang sidene åpnes. */
export function resetTours() {
  store('tours', {});
}

/** Lukker en åpen omvisning (f.eks. når man bytter side). */
export function stopTour() {
  active?.close(null);
}

/**
 * Starter en omvisning.
 * steps: [{ el?: () => Element | Element[], title, body: tekst | Node | liste, done?: tekst på siste knapp }]
 * Et steg uten element (eller der elementet ikke vises) står midt på skjermen.
 * onClose(true) når brukeren fullfører, onClose(false) når den avsluttes før tiden.
 */
export function startTour(id, steps, { onClose } = {}) {
  stopTour();
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const prevFocus = document.activeElement;
  let i = 0;
  let raf = 0;
  let last = '';

  const hole = h('div', { class: 'tour-hole' });
  const count = h('div', { class: 'tour-count' });
  const title = h('h3', { id: 'tour-title' });
  const body = h('div', { class: 'tour-body' });
  const dots = h('div', { class: 'tour-dots', 'aria-hidden': 'true' });
  const back = h('button', { type: 'button', class: 'btn sm ghost', onClick: () => go(i - 1) }, '← Tilbake');
  const next = h('button', { type: 'button', class: 'btn sm primary', onClick: () => (i < steps.length - 1 ? go(i + 1) : close(true)) });
  const quit = h('button', { type: 'button', class: 'tour-x', title: 'Avslutt omvisningen', 'aria-label': 'Avslutt omvisningen', onClick: () => close(false) }, '✕');
  const pop = h(
    'div',
    { class: 'tour-pop', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tour-title' },
    h('div', { class: 'row between' }, count, quit),
    title,
    body,
    h('div', { class: 'tour-foot' }, dots, h('div', { class: 'row', style: { gap: '6px' } }, back, next)),
  );
  const root = h('div', { class: 'tour' }, hole, pop);
  document.body.append(root);

  /** Området som skal fremheves: ett element eller flere (da brukes boksen rundt alle). */
  function target() {
    const s = steps[i];
    const els = [].concat(typeof s.el === 'function' ? s.el() : []).filter((e) => e?.isConnected);
    const rs = els.map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0);
    if (!rs.length) return null;
    const left = Math.min(...rs.map((r) => r.left));
    const top = Math.min(...rs.map((r) => r.top));
    const right = Math.max(...rs.map((r) => r.right));
    const bottom = Math.max(...rs.map((r) => r.bottom));
    return { left, top, right, bottom, width: right - left, height: bottom - top, fixed: Boolean(els[0].closest('.topbar')) };
  }

  /** Ruller slik at elementet og boblen under det får plass mellom toppmenyen og bunnen. */
  function scrollTo(r) {
    if (r.fixed) return;
    const topbar = document.querySelector('.topbar')?.getBoundingClientRect().bottom || 0;
    const room = window.innerHeight - topbar - 16;
    const need = r.height + 16 + 14 + pop.offsetHeight;
    const want = need <= room ? topbar + 8 + (room - need) / 2 : topbar + 16;
    if (Math.abs(r.top - want) < 4) return;
    window.scrollTo({ top: window.scrollY + r.top - want, behavior: reduced ? 'auto' : 'smooth' });
  }

  function go(n) {
    i = clamp(n, 0, steps.length - 1);
    const s = steps[i];
    count.textContent = `Steg ${i + 1} av ${steps.length}`;
    title.textContent = s.title;
    body.replaceChildren(...[].concat(s.body).map((x) => (typeof x === 'string' ? h('p', null, x) : x)));
    back.style.visibility = i === 0 ? 'hidden' : 'visible';
    next.textContent = i < steps.length - 1 ? 'Neste →' : s.done || 'Ferdig';
    dots.replaceChildren(...steps.map((_, k) => h('i', { class: k === i ? 'on' : '' })));
    pop.classList.remove('in');
    void pop.offsetWidth;
    pop.classList.add('in');
    const r = target();
    if (r) scrollTo(r);
    last = '';
    next.focus({ preventScroll: true });
  }

  function place(r) {
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const pw = pop.offsetWidth;
    const ph = pop.offsetHeight;
    const M = 12;
    const G = 14;
    root.classList.toggle('center', !r);
    if (!r) {
      hole.style.opacity = '0';
      pop.style.left = `${Math.max(M, (vw - pw) / 2)}px`;
      pop.style.top = `${Math.max(M, (vh - ph) / 2)}px`;
      return;
    }
    const pad = 8;
    const x = r.left - pad;
    const y = r.top - pad;
    const w = r.width + pad * 2;
    const hh = r.height + pad * 2;
    Object.assign(hole.style, { opacity: '1', left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${hh}px` });
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    let left;
    let top;
    if (vh - (y + hh) >= ph + G + M) [left, top] = [cx - pw / 2, y + hh + G];
    else if (y >= ph + G + M) [left, top] = [cx - pw / 2, y - G - ph];
    else if (vw - (x + w) >= pw + G + M) [left, top] = [x + w + G, cy - ph / 2];
    else if (x >= pw + G + M) [left, top] = [x - G - pw, cy - ph / 2];
    else [left, top] = [cx - pw / 2, vh - ph - M - 8];
    pop.style.left = `${clamp(left, M, vw - pw - M)}px`;
    pop.style.top = `${clamp(top, M, vh - ph - M)}px`;
  }

  // Følger elementet når siden rulles, endrer størrelse eller oppdateres underveis.
  function loop() {
    raf = requestAnimationFrame(loop);
    const r = target();
    const key = `${r ? [r.left, r.top, r.width, r.height].map(Math.round).join(',') : 'c'}|${window.innerWidth}x${window.innerHeight}|${pop.offsetHeight}`;
    if (key === last) return;
    last = key;
    place(r);
  }

  const onKey = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      close(false);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      next.click();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (i > 0) go(i - 1);
    } else if (e.key === 'Tab') {
      // Hold tastaturet inne i boblen mens omvisningen er åpen.
      const f = [...pop.querySelectorAll('button')].filter((b) => getComputedStyle(b).visibility !== 'hidden');
      const at = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(at + (e.shiftKey ? -1 : 1) + f.length) % f.length]?.focus();
    }
  };

  function close(finished) {
    if (active !== api) return;
    active = null;
    cancelAnimationFrame(raf);
    window.removeEventListener('keydown', onKey, true);
    store('tours', { ...(store('tours') || {}), [id]: true });
    root.classList.add('out');
    setTimeout(() => root.remove(), reduced ? 0 : 180);
    if (finished === null) return;
    if (prevFocus?.isConnected) prevFocus.focus?.({ preventScroll: true });
    onClose?.(finished);
  }

  const api = { close };
  active = api;
  window.addEventListener('keydown', onKey, true);
  go(0);
  loop();
  return api;
}
