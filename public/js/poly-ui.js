// 3D-stilen i nettsiden: små 3D-bilder av figurer og ting, valg av figurer (rollelisten)
// og regien per scene (sted, tid på døgnet, figur, humør, handling og tingene som dukker opp).
import { h, clear, autosize } from './ui.js';
import { select, voicePicker } from './components.js';
import { drawPortrait3d, drawThingIcon } from '/shared/poly/stage.js';
import { BUILDS,
  LOOK3D, LOOK3D_LABELS, PLACES, TIMES, MOODS, ACTIONS3D, EFFECTS3D, FIGHT_MOVES, GEAR, THINGS, normalizeCast3d, normalizeLook3d, defaultCast3d, resolveStages3d, cleanStage3d,
} from '/shared/poly/data.js';
import { MOOD_LABELS } from '/shared/toon/data.js';
import { normWord } from '/shared/sound.js';
import { hashString } from '/shared/rng.js';

const makeCanvas = (w, hgt) => Object.assign(document.createElement('canvas'), { width: w, height: hgt });

function present(cv, src, w, hgt) {
  cv.width = src.width;
  cv.height = src.height;
  cv.style.width = `${w}px`;
  cv.style.height = `${hgt}px`;
  cv.style.imageRendering = 'pixelated';
  cv.getContext('2d').drawImage(src, 0, 0);
}

/** Et lerret med en 3D-figur. */
export function portraitCanvas(look, { w = 96, h: hgt = 120, ...o } = {}) {
  const cv = h('canvas', { class: 'toon-cv', 'aria-hidden': 'true' });
  const draw = (l) => {
    try {
      present(cv, drawPortrait3d(makeCanvas, normalizeLook3d(l), { w: w * 2, h: hgt * 2, ...o }), w, hgt);
    } catch (e) {
      console.error('Kunne ikke tegne figuren:', e);
    }
  };
  draw(look);
  cv.redraw = draw;
  return cv;
}

const icons = new Map();
/** Et lite bilde av en ting (bufres). */
export function thingCanvas(id, custom = null, size = 44) {
  const cv = h('canvas', { class: 'toon-cv thing-cv', 'aria-hidden': 'true' });
  const key = custom ? JSON.stringify(custom) : id;
  try {
    if (!icons.has(key)) icons.set(key, drawThingIcon(makeCanvas, id, { w: 112, h: 112, custom }));
    present(cv, icons.get(key), size, size);
  } catch (e) {
    console.error('Kunne ikke tegne tingen:', e);
  }
  return cv;
}

/** Rollelisten slik den skal vises: manusets figurer, eller kategoriens programleder. */
export function cast3dOf(script, categoryId) {
  const c = normalizeCast3d(script?.cast3d);
  return c.length ? c : defaultCast3d(categoryId);
}

const opts = (o) => Object.entries(o).map(([id, label]) => ({ id, label: Array.isArray(label) ? label[0] : label }));

/** Redigering av figurene i 3D-stilen. */
export function castEditor3d({ cast, onChange, voices = () => ({}) }) {
  const list = normalizeCast3d(cast);
  const box = h('div', { class: 'cast-list' });
  const emit = () => onChange(normalizeCast3d(list));
  function item(c, i) {
    const cv = portraitCanvas(c.look3d, { w: 104, h: 130, pose: i ? 'hips' : 'present' });
    const nameIn = h('input', { type: 'text', value: c.name, maxlength: 40, 'aria-label': 'Navn på figuren', placeholder: 'Navn' });
    nameIn.addEventListener('input', () => {
      c.name = nameIn.value.trim() || c.id;
      emit();
    });
    const del = h('button', {
      type: 'button', class: 'btn sm icon danger', title: 'Fjern figuren', disabled: list.length <= 1,
      onClick: () => {
        list.splice(i, 1);
        emit();
        render();
      },
    }, '🗑');
    const fields = Object.keys(LOOK3D).map((k) =>
      h('label', { class: 'field' }, LOOK3D_LABELS[k][0], select(opts(LOOK3D_LABELS[k][1]), c.look3d[k], (v) => {
        c.look3d[k] = v;
        cv.redraw(c.look3d);
        emit();
      })),
    );
    // Størrelse: figurene tegnes i riktig målestokk ved siden av hverandre.
    const cm = h('input', { type: 'number', min: 80, max: 260, step: 1, value: c.look3d.height || '', placeholder: 'Vanlig', 'aria-label': 'Høyde i centimeter' });
    cm.addEventListener('change', () => {
      const v = Math.round(Number(cm.value));
      if (v >= 80 && v <= 260) c.look3d.height = v;
      else { delete c.look3d.height; cm.value = ''; }
      emit();
    });
    fields.push(h('label', { class: 'field' }, 'Høyde (cm)', cm));
    fields.push(h('label', { class: 'field' }, 'Kroppsbygning', select(opts(Object.fromEntries(Object.entries(BUILDS).map(([k, v]) => [k, v[0]]))), c.look3d.build || 'normal', (v) => {
      if (v === 'normal') delete c.look3d.build;
      else c.look3d.build = v;
      cv.redraw(c.look3d);
      emit();
    })));
    return h('div', { class: 'cast-item' }, cv, h('div', { class: 'grow stack', style: { gap: '8px', minWidth: 0 } },
      h('div', { class: 'row' }, nameIn, h('span', { class: 'small muted' }, i ? '🎭 Med i historien' : '⭐ Hovedfigur'), del),
      h('div', { class: 'look-grid' }, ...fields),
      h('label', { class: 'field' }, '🎙️ Stemme når figuren snakker i en historie', voicePicker({
        lang: 'en', value: c.voice || '', auto: 'Automatisk (passer til figuren)', autoValue: () => voices()[c.id],
        onChange: (v) => {
          if (v) c.voice = v;
          else delete c.voice;
          emit();
        },
      }).el)));
  }
  const addBtn = h('button', {
    type: 'button', class: 'btn sm',
    onClick: () => {
      let n = list.length + 1;
      while (list.some((c) => c.id === `figur${n}`)) n++;
      list.push({ id: `figur${n}`, name: 'Ny figur', role: 'character', look3d: normalizeLook3d({}, list.length) });
      emit();
      render();
    },
  }, '＋ Legg til figur');
  function render() {
    clear(box);
    list.forEach((c, i) => box.append(item(c, i)));
    addBtn.disabled = list.length >= 5;
    box.append(h('div', { class: 'row' }, addBtn, h('span', { class: 'dim small' }, 'Høyst 5 figurer. Høyst 3 er med i hver scene.')));
  }
  render();
  return { el: box };
}

/**
 * Replikkene i én scene. Uten replikker vises bare en knapp som gjør fortellerteksten om til replikker.
 * onChange(linjer | null, true når antallet endres)
 */
export function dialogueEditor({ scene, cast, onChange }) {
  const box = h('div', { class: 'dialogue' });
  const people = [{ id: 'narrator', label: '🎙️ Forteller' }, ...cast.map((c) => ({ id: c.id, label: c.name }))];
  if (!scene.dialogue?.length) {
    box.append(h('button', { type: 'button', class: 'btn sm ghost', title: 'La flere figurer snakke i denne scenen', onClick: () => {
      const parts = String(scene.narration || '').match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g) || ['…'];
      onChange(parts.map((text, i) => ({ who: cast.length > 1 ? cast[i % cast.length].id : i % 2 ? cast[0].id : 'narrator', text: text.trim() })), true);
    } }, '🎭 Gjør om til replikker'));
    return { el: box };
  }
  const lines = scene.dialogue.map((l) => ({ ...l }));
  const emit = (structure) => onChange(lines.length ? lines.map((l) => ({ ...l })) : null, structure);
  lines.forEach((l, i) => {
    const text = h('textarea', { rows: 1, maxlength: 600, 'aria-label': `Replikk ${i + 1}`, placeholder: 'Hva sier de?' });
    text.value = l.text;
    text.addEventListener('input', () => {
      l.text = text.value;
      emit();
    });
    autosize(text);
    box.append(h('div', { class: `line ${l.who === 'narrator' ? 'nar' : ''}` },
      select(people, people.some((x) => x.id === l.who) ? l.who : 'narrator', (v) => {
        l.who = v;
        emit(true);
      }, { title: 'Hvem som sier replikken' }),
      text,
      l.who === 'narrator' ? null : select([{ id: '', label: '🙂 Auto' }, ...MOODS.map((m) => ({ id: m, label: MOOD_LABELS[m] }))], l.mood || '', (v) => {
        if (v) l.mood = v;
        else delete l.mood;
        emit();
      }, { title: 'Hvordan figuren ser ut når replikken sies' }),
      h('button', { type: 'button', class: 'btn sm icon danger', title: 'Fjern replikken', onClick: () => {
        lines.splice(i, 1);
        emit(true);
      } }, '🗑')));
  });
  box.append(h('div', { class: 'row' },
    h('button', { type: 'button', class: 'btn sm', disabled: lines.length >= 12, onClick: () => {
      const last = lines[lines.length - 1];
      const other = cast.find((c) => c.id !== last?.who) || cast[0];
      lines.push({ who: other.id, text: '…' });
      emit(true);
    } }, '＋ Replikk'),
    h('button', { type: 'button', class: 'btn sm ghost', onClick: () => onChange(null, true) }, '↺ Én fortellertekst')));
  return { el: box };
}

/** Regien StoryGen bruker for hver scene (valgene dine, og resten automatisk) – samme som i videoen. */
export function resolved3d(project) {
  const sc = project.script?.scenes || [];
  return resolveStages3d(
    sc.map((s) => ({ id: s.id, narration: s.narration, speakers: (s.dialogue || []).map((l) => l.who), stage3d: s.stage3d || null })),
    cast3dOf(project.script, project.categoryId),
    { categoryId: project.categoryId, seed: hashString(project.id), title: project.script?.title || '' },
  );
}

/**
 * Regien for én scene i 3D. Tomme valg = automatisk ut fra teksten.
 * @param {object} o { scene, cast, auto() (regien slik den blir i videoen), narration(), onChange(stage3d|null) }
 */
export function stagePicker3d({ scene, cast, auto, narration, onChange, onHold = () => {} }) {
  const st = JSON.parse(JSON.stringify(scene.stage3d || {}));
  const box = h('div', { class: 'stage3d' });
  const emit = () => onChange(cleanStage3d(st, cast));
  const lab = (text, el) => h('label', { class: 'stage-f' }, h('span', null, text), el);
  const none = [{ id: '', label: 'Auto' }];
  const field = (key, options, titleText) =>
    select([...none, ...options], st[key] || '', (v) => {
      if (v) st[key] = v;
      else delete st[key];
      emit();
    }, { title: titleText });

  function thingRow(s, i, isAuto) {
    const words = [...new Set(narration().split(/\s+/).map(normWord).filter((w) => w.length > 1))];
    if (s.word && !words.includes(s.word)) words.unshift(s.word);
    const own = () => {
      // Første endring gjør det automatiske forslaget om til ditt eget valg.
      if (!st.show) st.show = isAuto.map((x) => ({ ...x }));
      return st.show[i];
    };
    const things = opts(THINGS).sort((a, b) => a.label.localeCompare(b.label, 'no'));
    if (s.thing === 'custom') things.unshift({ id: 'custom', label: `★ ${s.custom?.name || 'Egen ting'}` });
    const labelIn = h('input', { type: 'text', value: s.label || '', maxlength: 24, placeholder: 'Lapp (valgfritt)', title: 'Kort tekst over tingen, f.eks. «1600 KM/H»' });
    labelIn.addEventListener('input', () => {
      own().label = labelIn.value;
      emit();
    });
    return h('div', { class: 'thing-row' },
      thingCanvas(s.thing, s.custom || null),
      h('div', { class: 'thing-f' },
      lab('🧊 Ting', select(things, s.thing, (v) => {
        const x = own();
        x.thing = v;
        if (v !== 'custom') delete x.custom;
        emit();
        render();
      })),
      lab('🗣️ På ordet', select([{ id: '', label: 'Med en gang' }, ...words.map((w) => ({ id: w, label: w }))], s.word || '', (v) => {
        own().word = v;
        emit();
      }, { title: 'Tingen dukker opp – eller effekten skjer – når dette ordet sies' })),
      lab('✨ Hva skjer', select(opts(EFFECTS3D), s.effect || 'auto', (v) => {
        const x = own();
        if (v === 'auto') delete x.effect;
        else x.effect = v;
        emit();
      })),
      lab('🏷️ Lapp', labelIn)),
      h('button', { type: 'button', class: 'btn sm icon danger', title: 'Fjern tingen', onClick: () => {
        own();
        st.show.splice(i, 1);
        if (!st.show.length) st.none = true;
        emit();
        render();
      } }, '🗑'));
  }

  function render() {
    clear(box);
    const a = auto() || { place: 'meadow', show: [] };
    const show = st.show || (st.none ? [] : a.show);
    const people = cast.map((c) => ({ id: c.id, label: c.name }));
    const who = select([...none, ...people], st.cast?.[0] || '', (v) => {
      if (v) st.cast = [v, ...(st.cast || []).slice(1).filter((x) => x !== v)];
      else delete st.cast;
      emit();
    }, { title: 'Figuren som snakker' });
    const second = select([{ id: '', label: 'Ingen' }, ...people], st.cast?.[1] || '', (v) => {
      const first = st.cast?.[0] || cast[0].id;
      if (v && v !== first) st.cast = [first, v];
      else if (st.cast) st.cast = [first];
      emit();
    }, { title: 'En figur til i scenen' });
    const gear = (i) => select([{ id: '', label: i ? 'Ikke mer' : 'Auto' }, ...(i ? [] : [{ id: 'none', label: 'Ingenting' }]), ...opts(GEAR)], st.wear ? st.wear[i] || (i ? '' : 'none') : '', (v) => {
      const w = [...(st.wear || [])];
      if (!i && !v) delete st.wear;
      else if (!i && v === 'none') st.wear = [];
      else {
        if (v) w[i] = v;
        else w.splice(i, 1);
        st.wear = w.filter(Boolean);
      }
      emit();
      render();
    }, { title: a.wear?.length ? `Auto = ${a.wear.map((w) => GEAR[w.id]).join(', ')}` : 'Utstyr figuren tar på seg i scenen' });
    box.append(...[
      h('div', { class: 'stage-row' },
        lab('🌍 Sted', field('place', opts(PLACES), `Auto = ${PLACES[a.place]?.[0] || ''}`)),
        lab('🌤️ Tid', field('time', opts(TIMES).filter((x) => x.id !== 'auto'), 'Tid på døgnet og vær')),
        lab('🗣️ Snakker', who),
        cast.length > 1 ? lab('👥 Med', second) : null,
        lab('🙂 Humør', field('mood', MOODS.map((m) => ({ id: m, label: MOOD_LABELS[m] })), 'Humør')),
        lab('🎬 Handling', field('action', opts(ACTIONS3D), 'Hva figuren gjør')),
        lab('🎒 Utstyr', gear(0)),
        st.wear?.length ? lab('🎒 Også', gear(1)) : null),
      // Kamp: trekkene i rekkefølge, hvem som vinner, og ekstra tid uten tale.
      a.action === 'fight' && a.cast?.length > 1
        ? h('div', { class: 'stage-row' },
            ...[0, 1, 2, 3].filter((i) => i <= (st.moves?.length || 0)).map((i) => lab(`⚔️ Trekk ${i + 1}`, select([{ id: '', label: i || st.moves ? '–' : 'Auto' }, ...opts(FIGHT_MOVES)], st.moves?.[i] || '', (v) => {
              const m = [...(st.moves || [])];
              if (v) m[i] = v;
              else m.splice(i, 1);
              if (m.length) st.moves = m;
              else delete st.moves;
              emit();
              render();
            }))),
            lab('🏆 Vinner', select([...none, ...a.cast.slice(0, 2).map((id) => ({ id, label: cast.find((c) => c.id === id)?.name || id }))], st.win || '', (v) => {
              if (v) st.win = v;
              else delete st.win;
              emit();
            })),
            lab('⏱️ Tid uten tale', select([0, 1, 2, 3, 4, 5, 6].map((n) => ({ id: String(n), label: `${n} s` })), String(Math.round(scene.hold || 0)), (v) => onHold(Number(v)), { title: 'Ekstra sekunder etter replikkene, så kampen får plass' })))
        : null,
      ...show.map((s, i) => thingRow(s, i, show)),
      h('div', { class: 'row' },
        h('button', { type: 'button', class: 'btn sm', disabled: show.length >= 3, onClick: () => {
          if (!st.show) st.show = show.map((x) => ({ ...x }));
          delete st.none;
          st.show.push({ thing: 'star', word: '' });
          emit();
          render();
        } }, '＋ Legg til ting'),
        st.show || st.none
          ? h('button', { type: 'button', class: 'btn sm', onClick: () => {
              delete st.show;
              delete st.none;
              emit();
              render();
            } }, '↺ La StoryGen velge')
          : h('span', { class: 'dim small' }, 'Valgt automatisk ut fra teksten. Endre noe for å styre selv.')),
    ].filter(Boolean));
  }
  render();
  return { el: box, refresh: render };
}
