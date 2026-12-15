// Gjenbrukbare skjemadeler: stemmevelger, tekststil-velger, segmenterte valg, glidere.
import { VOICES, CAPTION_STYLES } from '/shared/categories.js';
import { h, clear, toast } from './ui.js';
import { GET, PUT } from './api.js';
import { LOCAL_VOICES, isLocalVoice } from '/shared/voices.js';

const voiceCache = new Map();
function extraVoices(lang) {
  if (!voiceCache.has(lang)) {
    voiceCache.set(
      lang,
      GET(`/api/voices?lang=${encodeURIComponent(lang)}`)
        .then((r) => r.all || [])
        .catch(() => {
          voiceCache.delete(lang);
          return [];
        }),
    );
  }
  return voiceCache.get(lang);
}

function prettyVoice(v) {
  const name = String(v.name || v.id)
    .replace(/^Microsoft\s+/, '')
    .replace(/\s+Online.*$/, '')
    .trim();
  const g = v.gender === 'Female' ? 'kvinne' : v.gender === 'Male' ? 'mann' : '';
  return `${name} (${v.locale}${g ? `, ${g}` : ''})`;
}

let previewAudio = null;
export function stopPreview() {
  if (previewAudio) {
    previewAudio.pause();
    previewAudio = null;
  }
}

let fixed = null;
/** Den faste hovedstemmen fra innstillingene ('' = kategorien velger). */
export const fixedVoice = (v) => (v !== undefined ? (fixed = v || '') : fixed || '');
/** Henter valget fra innstillingene første gang siden åpnes. */
export const initFixedVoice = (v) => fixed ?? fixedVoice(v || '');

/** Stemmevelger med «hør»-knapp. */
/**
 * auto: teksten for «velg automatisk» (valget blir ''), med `autoValue()` som sier hvilken stemme det er nå.
 * star: vis knappen «Bruk alltid denne».
 */
export function voicePicker({ lang, value, getRate = () => 0, onChange, auto = null, autoValue = () => '', star = false }) {
  const sel = h('select', { 'aria-label': 'Stemme' });
  let extra = [];
  const fill = () => {
    clear(sel);
    const curated = VOICES.filter((v) => v.lang === lang);
    if (auto) sel.append(h('option', { value: '' }, auto));
    if (lang === 'en') {
      const group = (label, tag) => h('optgroup', { label }, LOCAL_VOICES.filter((v) => v.tag === tag).map((v) => h('option', { value: v.id }, v.label)));
      sel.append(group('🌟 Naturlige stemmer – fortellere', 'narrator'), group('🎭 Naturlige stemmer – figurer', 'character'));
    }
    sel.append(h('optgroup', { label: lang === 'en' ? '🌐 Nettstemmer (Microsoft)' : 'Anbefalte stemmer' }, curated.map((v) => h('option', { value: v.id }, v.label))));
    const others = extra.filter((v) => !curated.some((c) => c.id === v.id));
    if (others.length) sel.append(h('optgroup', { label: `Flere stemmer (${others.length})` }, others.map((v) => h('option', { value: v.id }, prettyVoice(v)))));
    if (value && ![...sel.options].some((o) => o.value === value)) sel.append(h('option', { value }, value));
    sel.value = value || '';
    showStar();
  };
  const starBtn = star ? h('button', { class: 'btn icon', type: 'button' }, '☆') : null;
  function showStar() {
    if (!starBtn) return;
    const on = fixedVoice() === sel.value;
    starBtn.textContent = on ? '★' : '☆';
    starBtn.title = on ? 'Dette er den faste stemmen din. Trykk for å la kategorien velge igjen.' : 'Bruk alltid denne stemmen i nye videoer';
  }
  const load = () => {
    const l = lang;
    extraVoices(l).then((list) => {
      if (l !== lang) return;
      extra = list;
      fill();
    });
  };
  fill();
  load();
  sel.addEventListener('change', () => {
    value = sel.value;
    showStar();
    onChange?.(value);
  });

  starBtn?.addEventListener('click', async () => {
    const v = fixedVoice() === sel.value ? '' : sel.value;
    try {
      await PUT('/api/settings', { defaultVoice: v });
      fixedVoice(v);
      showStar();
      toast(v ? 'Lagret. Denne stemmen brukes i alle nye videoer.' : 'Fast stemme er slått av – kategorien foreslår stemme igjen.', 'ok');
    } catch (e) {
      toast(e.message, 'err');
    }
  });
  const btn = h('button', { class: 'btn icon', type: 'button', title: 'Hør stemmen' }, '▶');
  btn.addEventListener('click', () => {
    if (previewAudio && previewAudio._btn === btn && !previewAudio.paused) {
      stopPreview();
      return;
    }
    stopPreview();
    btn.disabled = true;
    btn.textContent = '…';
    const a = new Audio(`/api/voices/preview?voice=${encodeURIComponent(sel.value || autoValue())}&rate=${Math.round(getRate() || 0)}&lang=${encodeURIComponent(lang)}`);
    a._btn = btn;
    previewAudio = a;
    a.addEventListener('playing', () => {
      btn.disabled = false;
      btn.textContent = '⏸';
    });
    const reset = () => {
      btn.disabled = false;
      btn.textContent = '▶';
    };
    a.addEventListener('ended', reset);
    a.addEventListener('pause', reset);
    a.addEventListener('error', () => {
      reset();
      toast(isLocalVoice(sel.value || autoValue()) ? 'Kunne ikke spille stemmeprøven.' : 'Kunne ikke hente stemmeprøven (nettstemmene krever internett).', 'err');
    });
    a.play().catch(() => {});
  });

  return {
    el: h('div', { class: 'voice-row' }, sel, btn, starBtn),
    setLang(newLang, newValue) {
      lang = newLang;
      value = newValue;
      extra = [];
      fill();
      load();
    },
    setValue(v) {
      value = v;
      fill();
    },
  };
}

const CAPTION_SAMPLES = {
  pop: () => h('span', { class: 's-pop' }, 'WHAT IF ', h('b', null, 'THE MOON')),
  karaoke: () => h('span', { class: 's-karaoke' }, h('b', null, 'What if '), 'the Moon'),
  clean: () => h('span', { class: 's-clean' }, 'What if the ', h('b', null, 'Moon'), ' vanished?'),
  minimal: () => h('span', { class: 's-minimal' }, 'What if the Moon vanished?'),
  none: () => h('span', { class: 's-none' }, 'kun .srt-fil'),
};

/** Velger for undertekststil med små eksempler. */
export function captionPicker(value, onChange) {
  const wrap = h('div', { class: 'cap-styles', role: 'radiogroup', 'aria-label': 'Undertekststil' });
  const render = () => {
    clear(wrap);
    for (const c of CAPTION_STYLES) {
      wrap.append(
        h(
          'button',
          {
            type: 'button',
            class: `cap ${value === c.id ? 'on' : ''}`,
            role: 'radio',
            'aria-checked': value === c.id ? 'true' : 'false',
            onClick: () => {
              value = c.id;
              render();
              onChange(value);
            },
          },
          h('div', { class: 'sample' }, CAPTION_SAMPLES[c.id] ? CAPTION_SAMPLES[c.id]() : c.label),
          h('div', { class: 'lbl' }, c.label, h('small', null, c.hint)),
        ),
      );
    }
  };
  render();
  return wrap;
}

/** Segmentert valg. options: [{id, label, hint?, disabled?}] */
export function seg(options, value, onChange) {
  const wrap = h('div', { class: 'seg', role: 'radiogroup' });
  const render = () => {
    clear(wrap);
    for (const o of options) {
      wrap.append(
        h(
          'button',
          {
            type: 'button',
            class: value === o.id ? 'on' : '',
            role: 'radio',
            'aria-checked': value === o.id ? 'true' : 'false',
            disabled: Boolean(o.disabled),
            title: o.title || null,
            onClick: () => {
              value = o.id;
              render();
              onChange(value);
            },
          },
          o.label,
          o.hint ? h('small', null, o.hint) : null,
        ),
      );
    }
  };
  render();
  return {
    el: wrap,
    set(v, opts) {
      if (opts) options = opts;
      value = v;
      render();
    },
  };
}

/** Glider med tallvisning. */
export function slider({ label, min, max, step, value, format = (v) => v, onInput }) {
  const out = h('output', null, format(value));
  const input = h('input', { type: 'range', min, max, step, value, 'aria-label': label });
  input.addEventListener('input', () => {
    const v = Number(input.value);
    out.textContent = format(v);
    onInput(v);
  });
  return h('label', { class: 'slider-row' }, h('span', null, label), input, out);
}

export function checkbox(label, checked, onChange, hint) {
  const input = h('input', { type: 'checkbox', checked: Boolean(checked) });
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { class: 'check' }, input, h('span', null, label, hint ? h('span', { class: 'dim small' }, ` – ${hint}`) : null));
}

export function select(options, value, onChange, attrs = {}) {
  const sel = h('select', attrs, options.map((o) => h('option', { value: o.id }, o.label)));
  sel.value = value;
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}
