// Tegnefilm i nettsiden: små bilder av figurene, redigering av figurene (rollelisten)
// og regien per scene (hvem som er med, humør, handling og ting i scenen).
import { h, clear } from './ui.js';
import { select } from './components.js';
import { drawToon } from '/shared/toon/draw.js';
import { standalonePose } from '/shared/toon/anim.js';
import {
  LOOK_OPTIONS,
  LOOK_FIELD_LABELS,
  LOOK_LABELS,
  MOODS,
  MOOD_LABELS,
  ACTIONS,
  ACTION_LABELS,
  SETS,
  SET_LABELS,
  normalizeLook,
  normalizeCast,
  defaultCast,
} from '/shared/toon/data.js';

/**
 * Tegner en figur på et lerret.
 * @param {HTMLCanvasElement} cv
 * @param {object} look
 * @param {object} [o] { w, h, gesture, mood, face, mouth, dir, close (bare hode og skuldre) }
 */
export function drawCharacter(cv, look, o = {}) {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = o.w || 80;
  const hgt = o.h || 100;
  cv.width = Math.round(w * dpr);
  cv.height = Math.round(hgt * dpr);
  cv.style.width = `${w}px`;
  cv.style.height = `${hgt}px`;
  const g = cv.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hgt);
  try {
    const { prep, pose } = standalonePose(normalizeLook(look), {
      gesture: o.gesture || 'rest',
      mood: o.mood || 'happy',
      face: o.face ?? 0.35,
      mouth: o.mouth,
      dir: o.dir ?? 1,
      t: 0.6,
    });
    const scale = o.close ? hgt * 1.24 : hgt * 0.76;
    const ground = o.close ? hgt * 1.55 : hgt - 5;
    if (!o.close) {
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath();
      g.ellipse(w / 2, ground, scale * 0.22, scale * 0.035, 0, 0, Math.PI * 2);
      g.fill();
    }
    drawToon(g, prep, pose, { x: w / 2, y: ground, scale, line: Math.max(1.3, scale * 0.012), boil: 0 });
  } catch (e) {
    console.error('Kunne ikke tegne figuren:', e);
  }
}

/** Et lerret med en figur (se drawCharacter). */
export function characterCanvas(look, o = {}) {
  const cv = h('canvas', { class: 'toon-cv', 'aria-hidden': 'true' });
  drawCharacter(cv, look, o);
  return cv;
}

/** Rollelisten slik den skal vises: manusets figurer, eller kategoriens programleder. */
export function castOf(script, categoryId) {
  const c = normalizeCast(script?.cast);
  return c.length ? c : defaultCast(categoryId);
}

const LOOK_FIELDS = Object.keys(LOOK_OPTIONS);
const lookOptions = (field) => LOOK_OPTIONS[field].map((v) => ({ id: v, label: LOOK_LABELS[field]?.[v] || v }));

/**
 * Redigering av figurene.
 * @param {object} o
 * @param {Array} o.cast         rollelisten (blir kopiert)
 * @param {(cast:Array)=>void} o.onChange  kalles med den nye listen ved hver endring
 */
export function castEditor({ cast, onChange }) {
  const list = normalizeCast(cast).map((c) => ({ ...c, look: { ...c.look } }));
  const box = h('div', { class: 'cast-list' });
  const emit = () => onChange(list.map((c) => ({ ...c, look: { ...c.look } })));
  const newId = () => {
    let n = list.length + 1;
    while (list.some((c) => c.id === `figur${n}`)) n++;
    return `figur${n}`;
  };

  function item(c, i) {
    const cv = h('canvas', { class: 'toon-cv' });
    const redraw = () => drawCharacter(cv, c.look, { w: 96, h: 132, gesture: c.role === 'narrator' ? 'wave' : 'hips', mood: 'happy' });
    redraw();
    const nameIn = h('input', { type: 'text', value: c.name, maxlength: 40, 'aria-label': 'Navn på figuren', placeholder: 'Navn' });
    nameIn.addEventListener('input', () => {
      c.name = nameIn.value.trim() || c.id;
      emit();
    });
    const roleSel = select(
      [
        { id: 'narrator', label: '🎙️ Forteller' },
        { id: 'character', label: '🎭 Figur i historien' },
      ],
      c.role,
      (v) => {
        // Bare én forteller: den som velges, blir det, og den forrige blir en vanlig figur.
        if (v === 'narrator') for (const x of list) x.role = x === c ? 'narrator' : 'character';
        else {
          c.role = 'character';
          if (!list.some((x) => x.role === 'narrator')) (list.find((x) => x !== c) || c).role = 'narrator';
        }
        emit();
        render();
      },
      { 'aria-label': 'Rolle' },
    );
    const del = h(
      'button',
      {
        type: 'button',
        class: 'btn sm icon danger',
        title: 'Fjern figuren',
        disabled: list.length <= 1,
        onClick: () => {
          list.splice(i, 1);
          if (!list.some((x) => x.role === 'narrator')) list[0].role = 'narrator';
          emit();
          render();
        },
      },
      '🗑',
    );
    const fields = h(
      'div',
      { class: 'look-grid' },
      ...LOOK_FIELDS.map((k) =>
        h(
          'label',
          { class: 'field' },
          LOOK_FIELD_LABELS[k],
          select(lookOptions(k), c.look[k], (v) => {
            c.look[k] = v;
            redraw();
            emit();
          }),
        ),
      ),
    );
    return h(
      'div',
      { class: 'cast-item' },
      cv,
      h(
        'div',
        { class: 'grow stack', style: { gap: '8px', minWidth: 0 } },
        h('div', { class: 'row' }, nameIn, roleSel, del),
        h('details', { class: 'look-box' }, h('summary', { class: 'small muted' }, '✏️ Endre utseende'), fields),
      ),
    );
  }

  const addBtn = h(
    'button',
    {
      type: 'button',
      class: 'btn sm',
      onClick: () => {
        const female = list.filter((x) => x.look.gender === 'female').length < list.length / 2;
        list.push({ id: newId(), name: 'Ny figur', role: 'character', look: normalizeLook({ gender: female ? 'female' : 'male', color: ['red', 'green', 'purple', 'orange', 'teal'][list.length % 5] }) });
        emit();
        render();
      },
    },
    '＋ Legg til figur',
  );

  function render() {
    clear(box);
    list.forEach((c, i) => box.append(item(c, i)));
    addBtn.disabled = list.length >= 6;
    box.append(h('div', { class: 'row' }, addBtn, h('span', { class: 'dim small' }, 'Høyst 6 figurer. Høyst 3 er med i hver scene.')));
  }
  render();
  return { el: box };
}

/**
 * Regien for én scene: hvem som snakker, hvem som er med, humør og handling. Tomt valg = automatisk.
 * @param {object} o
 * @param {Array} o.cast
 * @param {object|null} o.stage
 * @param {(stage:object|null)=>void} o.onChange
 */
export function stagePicker({ cast, stage, onChange }) {
  const ids = new Set(cast.map((c) => c.id));
  const cur = (stage?.cast || []).filter((x) => ids.has(x));
  const extra = cur.slice(2); // en tredje figur fra AI-en beholdes
  const people = (first) => [{ id: '', label: first }, ...cast.map((c) => ({ id: c.id, label: c.name }))];
  const s1 = select(people('Auto'), cur[0] || '', () => emit(), { title: 'Figuren som snakker i scenen (munnen beveger seg)' });
  const s2 = select(people('Ingen'), cur[1] || '', () => emit(), { title: 'En figur til i scenen' });
  const mood = select([{ id: '', label: 'Auto' }, ...MOODS.map((m) => ({ id: m, label: MOOD_LABELS[m] }))], stage?.mood || '', () => emit(), { title: 'Humør' });
  const act = select([{ id: '', label: 'Auto' }, ...ACTIONS.map((a) => ({ id: a, label: ACTION_LABELS[a] }))], stage?.action || '', () => emit(), { title: 'Hva figuren gjør' });
  const thing = select(
    SETS.map((x) => ({ id: x === 'none' ? '' : x, label: SET_LABELS[x] })),
    stage?.set || '',
    () => emit(),
    { title: 'En ting i scenen som figurene bruker (sitter på, lener seg på, varmer seg ved …)' },
  );
  const sync = () => {
    s2.disabled = !s1.value;
    if (!s1.value) s2.value = '';
    if (s2.value && s2.value === s1.value) s2.value = '';
  };
  sync();
  function emit() {
    sync();
    const who = [s1.value, s2.value, ...(s1.value && s2.value ? extra : [])].filter(Boolean);
    const out = {};
    if (who.length) out.cast = [...new Set(who)];
    if (mood.value) out.mood = mood.value;
    if (act.value) out.action = act.value;
    if (thing.value) out.set = thing.value;
    onChange(Object.keys(out).length ? out : null);
  }
  const lab = (text, el) => h('label', { class: 'stage-f' }, h('span', null, text), el);
  return h('div', { class: 'stage-row' }, lab('🗣️ Snakker', s1), lab('👥 Med', s2), lab('🙂 Humør', mood), lab('🎬 Handling', act), lab('🪑 Ting', thing));
}
