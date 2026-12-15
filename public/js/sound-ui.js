// Lydfeltene på et scenekort: bakgrunnslyden (stedet) og lydeffekter som starter på et ord i fortellingen.
// Tegnefilm har i tillegg valget av liv i bakgrunnen (lifeEditor).
// Beskrivelsene er på engelsk, fordi de sendes til lyd-AI-en på skjermkortet.
import { h } from './ui.js';
import { MAX_EFFECTS, normWord } from '/shared/sound.js';
import { LIFE_LABELS } from '/shared/toon/life.js';

/**
 * @param {object} o
 * @param {{ambience:string, effects:{sound:string, word:string}[]}|null|undefined} o.sound  lydplanen (mangler = AI-en lager den)
 * @param {() => string} o.narration  gjeldende fortellertekst (for ordlisten)
 * @param {(sound: object|null) => void} o.onChange  null = la AI-en planlegge lyden på nytt
 */
export function soundEditor({ sound, narration, onChange }) {
  let cur = sound ? { ambience: sound.ambience || '', effects: (sound.effects || []).map((e) => ({ ...e })) } : null;
  const summary = h('summary');
  const body = h('div', { class: 'snd-body' });
  const box = h('details', { class: 'snd' }, summary, body);

  const words = () => {
    const seen = new Set();
    const out = [];
    for (const w of String(narration() || '').split(/\s+/)) {
      const n = normWord(w);
      if (n && !seen.has(n)) {
        seen.add(n);
        out.push(n);
      }
    }
    return out;
  };

  const emit = () => {
    onChange(cur ? { ambience: cur.ambience.trim(), effects: cur.effects.filter((e) => e.sound.trim()).map((e) => ({ sound: e.sound.trim(), word: e.word })) } : null);
    updSummary();
  };

  function updSummary() {
    let text;
    if (!cur) text = 'planlegges automatisk av AI-en';
    else {
      const fx = cur.effects.filter((e) => e.sound.trim()).length;
      text = `${cur.ambience.trim() || 'bare musikk'}${fx ? ` · ${fx} ${fx === 1 ? 'effekt' : 'effekter'}` : ''}`;
    }
    summary.replaceChildren(h('span', { class: 'snd-ico' }, '🔊'), h('span', { class: 'snd-sum' }, `Lyd: ${text}`));
  }

  const ensure = () => {
    if (!cur) cur = { ambience: '', effects: [] };
  };

  function render() {
    const amb = h('input', {
      type: 'text',
      value: cur?.ambience || '',
      maxlength: 160,
      placeholder: cur ? 'Tomt = bare musikk i denne scenen' : 'AI-en velger (f.eks. busy city street, cars passing by)',
      title: 'Lyden av stedet scenen foregår, på engelsk. Like tekster i scener på rad blir ett sammenhengende lydspor.',
    });
    amb.addEventListener('input', () => {
      ensure();
      cur.ambience = amb.value;
      emit();
    });
    const rows = (cur?.effects || []).map((e, k) => {
      const txt = h('input', { type: 'text', value: e.sound, maxlength: 120, placeholder: 'f.eks. a horse neighs', title: 'Kort lyd, på engelsk' });
      txt.addEventListener('input', () => {
        e.sound = txt.value;
        emit();
      });
      const list = words();
      if (e.word && !list.includes(e.word)) list.unshift(e.word);
      const sel = h('select', { title: 'Ordet i fortellingen der lyden starter' }, h('option', { value: '' }, 'start av scenen'), ...list.map((w) => h('option', { value: w, selected: w === e.word }, `ved «${w}»`)));
      sel.addEventListener('change', () => {
        e.word = sel.value;
        emit();
      });
      const del = h('button', { class: 'btn sm icon', type: 'button', title: 'Fjern effekten' }, '✕');
      del.addEventListener('click', () => {
        cur.effects.splice(k, 1);
        emit();
        render();
      });
      return h('div', { class: 'snd-fx' }, txt, sel, del);
    });
    const add = h('button', { class: 'btn sm', type: 'button', disabled: (cur?.effects.length || 0) >= MAX_EFFECTS }, '＋ Lydeffekt');
    add.addEventListener('click', () => {
      ensure();
      cur.effects.push({ sound: '', word: '' });
      emit();
      render();
      const rowsNow = body.querySelectorAll('.snd-fx');
      rowsNow[rowsNow.length - 1]?.querySelector('input')?.focus();
    });
    const reset = h('button', { class: 'btn sm ghost', type: 'button', title: 'Slett lyden her og la AI-en velge på nytt' }, '↺ La AI-en velge');
    reset.addEventListener('click', () => {
      cur = null;
      emit();
      render();
    });
    body.replaceChildren(
      h('label', { class: 'stage-f' }, h('span', null, '🌆 Bakgrunnslyd (stedet)'), amb),
      ...(rows.length ? [h('span', { class: 'stage-f' }, '💥 Lydeffekter'), ...rows] : []),
      h('div', { class: 'row snd-tools' }, add, cur ? reset : null),
    );
  }

  updSummary();
  render();
  // Ordlisten følger fortellerteksten.
  box.addEventListener('toggle', () => box.open && render());
  return box;
}

// Rekkefølgen valgene vises i (himmel, vær, ild og lys, trafikk).
const LIFE_ORDER = ['clouds', 'birds', 'stars', 'rain', 'snow', 'storm', 'fog', 'leaves', 'smoke', 'embers', 'firelight', 'dust', 'cars', 'carts', 'riders', 'planes'];

/**
 * Tegnefilm: hva som beveger seg i bakgrunnen (skyer, fugler, regn, trafikk …).
 * @param {object} o
 * @param {string[]|undefined} o.life     håndvalgt liste (mangler = automatisk)
 * @param {() => string[]} o.auto        hva som velges automatisk (ut fra bakgrunnslyd og bakgrunn)
 * @param {(life: string[]|null) => void} o.onChange  null = automatisk igjen
 */
export function lifeEditor({ life, auto, onChange }) {
  let cur = Array.isArray(life) ? [...life] : null;
  const summary = h('summary');
  const body = h('div', { class: 'snd-body' });
  const box = h('details', { class: 'snd' }, summary, body);
  const names = (list) => list.map((x) => (LIFE_LABELS[x] || x).replace(/^\S+\s/, '')).join(', ');

  function updSummary() {
    const list = cur || auto();
    const text = list.length ? names(list) : 'ingenting';
    summary.replaceChildren(h('span', { class: 'snd-ico' }, '🌤️'), h('span', { class: 'snd-sum' }, `Liv i bakgrunnen: ${text}${cur ? '' : ' (automatisk)'}`));
  }

  function render() {
    const on = new Set(cur || auto());
    const chips = LIFE_ORDER.map((type) => {
      const b = h('button', { class: `chip sm ${on.has(type) ? 'on' : ''}`, type: 'button' }, LIFE_LABELS[type]);
      b.addEventListener('click', () => {
        if (!cur) cur = auto();
        cur = cur.includes(type) ? cur.filter((x) => x !== type) : [...cur, type];
        onChange([...cur]);
        updSummary();
        render();
      });
      return b;
    });
    const reset = h('button', { class: 'btn sm ghost', type: 'button', title: 'Velg ut fra bakgrunnslyden og bakgrunnsbeskrivelsen' }, '↺ Automatisk');
    reset.addEventListener('click', () => {
      cur = null;
      onChange(null);
      updSummary();
      render();
    });
    body.replaceChildren(
      h('div', { class: 'dim small' }, cur ? 'Valgt for hånd for denne scenen.' : 'Velges ut fra bakgrunnslyden og bakgrunnsbeskrivelsen. Trykk for å velge selv.'),
      h('div', { class: 'chips life-chips' }, ...chips),
      cur ? h('div', { class: 'row snd-tools' }, reset) : null,
    );
  }

  updSummary();
  render();
  // Det automatiske valget følger bakgrunnslyden og bakgrunnsbeskrivelsen.
  box.addEventListener('toggle', () => {
    updSummary();
    if (box.open) render();
  });
  return { el: box, refresh: updSummary };
}
