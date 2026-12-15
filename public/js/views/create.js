// «Ny video»: velg kategori, skriv idé, velg format/stemme/tekst – og trykk lag.
import { CATEGORIES, getCategory, LENGTHS, FORMATS, VOICES, VIDEO_LANGUAGE, defaultVoiceFor, getLength, sceneEstimate, scriptCalls } from '/shared/categories.js';
import { h, clear, toast, store, autosize, fmtDuration } from '../ui.js';
import { GET, POST } from '../api.js';
import { isLocalVoice } from '/shared/voices.js';
import { fixedVoice, initFixedVoice, voicePicker, captionPicker, seg, checkbox, select, stopPreview } from '../components.js';
import { startTour, tourSeen } from '../tour.js';
import { defaultCast } from '/shared/toon/data.js';
import { defaultCast3d } from '/shared/poly/data.js';
import { characterCanvas } from '../toon-ui.js';
import { portraitCanvas } from '../poly-ui.js';

// Animasjonsstil: AI-bilder med kamerabevegelse og dybde, eller tegnefilm med figurer som snakker.
const ANIMATIONS = [
  { id: 'lowpoly', label: '3D-verden (low-poly)', hint: 'Alt er animert i 3D: figur, steder og ting' },
  { id: 'images', label: 'Bilder med 3D-dybde', hint: 'AI-bilder med rolig kamera og dybde' },
  { id: 'cartoon', label: 'Tegnefilm med snakkende figur', hint: 'Tegnede figurer som snakker og beveger seg' },
];

const IMAGE_SOURCES = [
  { id: 'auto', label: 'Automatisk (beste tilgjengelige)' },
  { id: 'local', label: 'Lokal GPU – raskest og best' },
  { id: 'pollinations', label: 'Gratis nett-AI (tregere)' },
  { id: 'procedural', label: 'Generert kunst (offline, lynraskt)' },
];

export async function mount(root, { meta, navigate }) {
  const settings = meta.settings || {};
  const saved = store('create') || {};
  const st = {
    categoryId: getCategory(saved.categoryId || 'what-if').id,
    idea: saved.idea || '',
    extra: saved.extra || '',
    format: saved.format || settings.defaultFormat || 'landscape',
    length: LENGTHS.some((l) => l.id === saved.length) ? saved.length : 'medium',
    voice: saved.voice || null,
    voiceLang: saved.voiceLang || null,
    voiceTouched: Boolean(saved.voiceTouched),
    rate: saved.rate ?? null,
    rateTouched: Boolean(saved.rateTouched),
    captionStyle: saved.captionStyle || settings.defaultCaptionStyle || 'pop',
    imageProvider: saved.imageProvider || 'auto',
    music: saved.music !== false,
    storytelling: saved.storytelling === 'story' ? 'story' : 'host',
    animation: ANIMATIONS.some((a) => a.id === saved.animation) ? saved.animation : 'lowpoly',
  };
  let status = null;
  let busy = false;
  const cat = () => getCategory(st.categoryId);
  const persist = () => store('create', st);

  const LANG = VIDEO_LANGUAGE;
  initFixedVoice(settings.defaultVoice);
  // Første gang etter at de naturlige stemmene kom: gå over til dem.
  if (!saved.voices2) st.voiceTouched = false;
  st.voices2 = true;
  const englishVoice = (v) => isLocalVoice(v) || VOICES.some((x) => x.id === v && x.lang === LANG) || /^en-[A-Z]{2}-\w+Neural$/.test(v || '');
  const fixVoice = () => {
    if (!st.voiceTouched || !englishVoice(st.voice)) {
      st.voice = fixedVoice() || defaultVoiceFor(st.categoryId, LANG);
      st.voiceLang = LANG;
      st.voiceTouched = false;
    }
    if (!st.rateTouched || st.rate === null) st.rate = cat().rate;
  };
  fixVoice();

  // ------------------------------------------------------------------ hero
  const hero = h(
    'div',
    { class: 'hero' },
    h('h1', null, 'Fra idé til ferdig ', h('span', { class: 'grad' }, 'YouTube-video')),
    h(
      'p',
      null,
      'Skriv en idé og velg kategori. StoryGen skriver manus, leser det inn med naturlig stemme, lager bilder, animasjon, musikk og undertekster – og gir deg en ferdig MP4 klar for opplasting.',
    ),
    h(
      'div',
      { class: 'steps-inline' },
      ['💡 Idé', '📝 Manus', '🎙️ Stemme', '🖼️ Bilder', '🎞️ Animasjon + musikk', '💬 Undertekster', '🎬 Ferdig MP4'].map((s) => h('span', null, s)),
    ),
    h('button', { type: 'button', class: 'btn ghost sm tour-cta', onClick: () => runTour() }, '🧭 Ny her? Ta en rask omvisning'),
  );

  // ------------------------------------------------------------------ 1. kategori
  const catGrid = h('div', { class: 'cat-grid', role: 'radiogroup', 'aria-label': 'Kategori' });
  const renderCats = () => {
    clear(catGrid);
    for (const c of CATEGORIES) {
      catGrid.append(
        h(
          'button',
          {
            type: 'button',
            class: `cat ${c.id === st.categoryId ? 'on' : ''}`,
            style: { '--c': c.color },
            role: 'radio',
            'aria-checked': c.id === st.categoryId ? 'true' : 'false',
            onClick: () => {
              st.categoryId = c.id;
              fixVoice();
              renderCats();
              renderExamples();
              renderAnims();
              voice.setValue(st.voice);
              rateInput.value = String(st.rate);
              rateOut.textContent = fmtRate(st.rate);
              persist();
            },
          },
          h('div', { class: 'emoji' }, c.emoji),
          h('div', { class: 'name' }, c.name),
          h('div', { class: 'blurb' }, c.blurb),
        ),
      );
    }
  };
  renderCats();

  // ------------------------------------------------------------------ 2. idé
  const ideaTa = h('textarea', {
    maxlength: 1000,
    rows: 2,
    'aria-label': 'Idé til videoen',
  });
  ideaTa.value = st.idea;
  ideaTa.addEventListener('input', () => {
    st.idea = ideaTa.value;
    persist();
  });
  ideaTa.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) submit('auto');
  });
  autosize(ideaTa);
  const exampleChips = h('div', { class: 'chips' });
  const aiChips = h('div', { class: 'chips' });
  const ideaBtn = h('button', { class: 'btn sm', type: 'button', onClick: () => moreIdeas() }, '🎲 Gi meg idéer');

  function setIdea(text) {
    st.idea = text;
    ideaTa.value = text;
    ideaTa.dispatchEvent(new Event('input'));
    ideaTa.focus();
    persist();
  }

  function renderExamples() {
    const c = cat();
    const ex = c.examples[LANG] || c.examples.en || [];
    ideaTa.placeholder = `F.eks. «${ex[0] || 'Hva om …?'}»`;
    clear(exampleChips).append(
      h('span', { class: 'dim small', style: { alignSelf: 'center' } }, 'Eksempler:'),
      ...ex.slice(0, 6).map((x) => h('button', { type: 'button', class: 'chip', onClick: () => setIdea(x) }, x)),
    );
    clear(aiChips);
  }

  async function moreIdeas() {
    ideaBtn.disabled = true;
    ideaBtn.innerHTML = '';
    ideaBtn.append(h('span', { class: 'spinner' }), ' Tenker …');
    try {
      const r = await POST('/api/ideas', { categoryId: st.categoryId, topic: st.idea.trim().slice(0, 200) });
      clear(aiChips).append(
        h('span', { class: 'dim small', style: { alignSelf: 'center' } }, '✨ Forslag:'),
        ...(r.ideas || []).map((x) => h('button', { type: 'button', class: 'chip', onClick: () => setIdea(x) }, x)),
      );
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      ideaBtn.disabled = false;
      ideaBtn.textContent = '🎲 Gi meg flere idéer';
    }
  }

  const extraTa = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'F.eks. «Ha en morsom tone», «Nevn Norge», «Avslutt med et spørsmål til seerne» …' });
  extraTa.value = st.extra;
  extraTa.addEventListener('input', () => {
    st.extra = extraTa.value;
    persist();
  });
  const extraBox = h(
    'details',
    { class: 'mt-s', open: st.extra ? true : null },
    h('summary', { class: 'muted small', style: { cursor: 'pointer' } }, 'Ekstra ønsker til manuset (valgfritt)'),
    h('div', { class: 'mt-s' }, extraTa),
  );

  // ------------------------------------------------------------------ 3. format + lengde
  const fmtWrap = h('div', { class: 'format-cards' });
  const renderFormats = () => {
    clear(fmtWrap);
    for (const f of FORMATS) {
      const portrait = f.id === 'shorts';
      fmtWrap.append(
        h(
          'button',
          {
            type: 'button',
            class: `fmt ${st.format === f.id ? 'on' : ''}`,
            onClick: () => {
              st.format = f.id;
              renderFormats();
              renderLength();
              updateEstimate();
              persist();
            },
          },
          h('div', { class: 'shape', style: { width: portrait ? '22px' : '40px', height: portrait ? '38px' : '23px' } }),
          h('div', null, h('div', { class: 't' }, f.label), h('div', { class: 'h' }, f.hint)),
        ),
      );
    }
  };
  // To rader med lengder: vanlige videoer (1–10 min) og lange videoer med kapitler (20 min – 2 timer).
  const pickLength = (v) => {
    st.length = v;
    renderLength();
    updateEstimate();
    persist();
  };
  const lengthSeg = seg([], st.length, pickLength);
  const longSeg = seg([], st.length, pickLength);
  const lengthHint = h('div', { class: 'dim small mt-s len-hint' });
  function renderLength() {
    const shorts = st.format === 'shorts';
    const cur = shorts ? 'short' : st.length;
    lengthSeg.set(
      cur,
      LENGTHS.filter((l) => !l.long).map((l) => ({ id: l.id, label: l.label, hint: l.hint, disabled: shorts && l.id !== 'short' })),
    );
    longSeg.set(
      cur,
      LENGTHS.filter((l) => l.long).map((l) => ({ id: l.id, label: l.label, hint: l.hint, disabled: shorts, title: shorts ? 'Shorts er alltid under ett minutt' : null })),
    );
    if (shorts) lengthHint.textContent = 'Shorts holdes under 60 sekunder.';
    else if (getLength(cur).long) {
      lengthHint.textContent =
        'Lange videoer skrives kapittel for kapittel og får kapitler i videoen og på YouTube. De tar lengre tid å lage – du kan bruke PC-en imens, og jobben fortsetter der den stoppet hvis noe avbryter den. YouTube krever at kontoen er bekreftet med telefonnummer for videoer over 15 minutter.';
    } else lengthHint.textContent = 'Lengden er omtrentlig – den avhenger av manuset og stemmetempoet.';
  }
  renderFormats();
  renderLength();

  // ------------------------------------------------------------------ 4. animasjonsstil
  const animWrap = h('div', { class: 'format-cards' });
  const tellSeg = seg(
    [{ id: 'host', label: '🎙️ Programleder forteller' }, { id: 'story', label: '🎭 Historie der figurene snakker sammen' }],
    st.storytelling,
    (v) => {
      st.storytelling = v;
      renderAnims();
      persist();
    },
  );
  const tellBox = h('div', { class: 'mt-s' }, tellSeg.el);
  const animHint = h('div', { class: 'dim small mt-s', style: { maxWidth: '640px' } });
  function renderAnims() {
    clear(animWrap);
    const host = defaultCast(st.categoryId)[0];
    const host3d = defaultCast3d(st.categoryId)[0];
    for (const a of ANIMATIONS) {
      const icon = a.id === 'lowpoly' ? portraitCanvas(host3d.look3d, { w: 46, h: 46, close: true, yaw: 0.35 }) : a.id === 'cartoon' ? characterCanvas(host.look, { w: 46, h: 46, close: true, gesture: 'rest', mood: 'happy', mouth: 'C' }) : h('div', { class: 'ico' }, '🖼️');
      animWrap.append(
        h(
          'button',
          {
            type: 'button',
            class: `fmt ${st.animation === a.id ? 'on' : ''}`,
            onClick: () => {
              st.animation = a.id;
              renderAnims();
              updateEstimate();
              persist();
            },
          },
          icon,
          h('div', null, h('div', { class: 't' }, a.label), h('div', { class: 'h' }, a.hint)),
        ),
      );
    }
    tellBox.style.display = st.animation === 'lowpoly' ? '' : 'none';
    animHint.textContent =
      st.animation === 'lowpoly' && st.storytelling === 'story'
        ? 'En liten animert film: figurene opplever historien og snakker med hverandre, hver med sin egen stemme som passer til hvem de er. Fortelleren (stemmen du velger under) fyller bare inn. Figurene kles ut som det videoen handler om, og du kan bytte stemmer, kostymer og replikker etterpå.'
        : st.animation === 'lowpoly'
        ? `${host3d.name} står i en 3D-verden og forteller. Tingene det snakkes om, dukker opp og snurrer, deles eller eksploderer akkurat på ordet, og kameraet skifter vinkel hele tiden. Ingen bilder trengs, så videoen blir fort ferdig.`
        : st.animation === 'cartoon'
        ? `Enkle tegnede bakgrunner, og en tegnefilmfigur (${host.name}) som forteller, gestikulerer og beveger munnen i takt med stemmen – i 24 bilder i sekundet. AI-en lager også figurene i historien. Du kan endre figurene og hva de gjør etterpå.`
        : 'Et AI-bilde per scene med rolig kamerabevegelse, partikler og dybdeeffekt (forgrunn og bakgrunn glir hver for seg).';
  }
  renderAnims();

  // ------------------------------------------------------------------ 4. stemme, språk, tekst, bilder, musikk
  const voice = voicePicker({
    lang: LANG,
    value: st.voice,
    star: true,
    getRate: () => st.rate,
    onChange: (v) => {
      st.voice = v;
      st.voiceLang = LANG;
      st.voiceTouched = true;
      persist();
    },
  });
  const fmtRate = (v) => `${v > 0 ? '+' : ''}${v} %`;
  const rateOut = h('output', null, fmtRate(st.rate));
  const rateInput = h('input', { type: 'range', min: -30, max: 30, step: 1, value: st.rate, 'aria-label': 'Taletempo' });
  rateInput.addEventListener('input', () => {
    st.rate = Number(rateInput.value);
    st.rateTouched = true;
    rateOut.textContent = fmtRate(st.rate);
    persist();
  });
  // «Automatisk» betyr standardvalget fra Innstillinger – vis hvilket det er.
  const imgDefault = { local: 'lokal GPU', pollinations: 'gratis nett-AI', procedural: 'generert kunst' }[settings.imageProvider];
  const imgSources = IMAGE_SOURCES.map((o) => (o.id === 'auto' && imgDefault ? { ...o, label: `Standard (${imgDefault})` } : o));
  const imgSel = select(imgSources, st.imageProvider, (v) => {
    st.imageProvider = v;
    updateEstimate();
    persist();
  });
  const imgHint = h('div', { class: 'dim small' }, ' ');

  const options = h(
    'div',
    { class: 'options' },
    h(
      'div',
      { class: 'opt-card' },
      h('div', { class: 'lbl' }, '🎙️ Stemme'),
      voice.el,
      h('label', { class: 'slider-row', style: { gridTemplateColumns: '60px 1fr 54px' } }, h('span', { class: 'small muted' }, 'Tempo'), rateInput, rateOut),
    ),
    h('div', { class: 'opt-card' }, h('div', { class: 'lbl' }, '🖼️ Bilder'), imgSel, imgHint),
    h(
      'div',
      { class: 'opt-card' },
      h('div', { class: 'lbl' }, '🎵 Lyd'),
      checkbox('Bakgrunnsmusikk', st.music, (v) => {
        st.music = v;
        persist();
      }),
      h('div', { class: 'dim small' }, 'Musikken komponeres av appen selv for hver video – fri for opphavsrett og Content ID.'),
    ),
    h(
      'div',
      { class: 'opt-card', style: { gridColumn: '1 / -1' } },
      h('div', { class: 'lbl' }, '💬 Undertekster i videoen'),
      captionPicker(st.captionStyle, (v) => {
        st.captionStyle = v;
        persist();
      }),
      h('div', { class: 'dim small' }, 'Du får alltid en .srt-fil i tillegg, som kan lastes opp til YouTube.'),
    ),
  );

  // ------------------------------------------------------------------ lag-knapper
  const autoBtn = h('button', { class: 'btn primary big', type: 'button', onClick: () => submit('auto') }, '✨ Lag video automatisk');
  const scriptBtn = h('button', { class: 'btn big', type: 'button', onClick: () => submit('script') }, '📝 Lag manus først');
  const estimate = h('div', { class: 'cta-hint' });

  function updateEstimate() {
    const L = getLength(st.format === 'shorts' ? 'short' : st.length);
    const scenes = sceneEstimate(L);
    const videoSecs = L.long ? L.minutes * 60 : L.words / 2.5;
    const gpu = status?.gpu?.installed || status?.gpu?.health;
    const src = st.animation === 'lowpoly' ? 'none' : st.imageProvider === 'auto' ? (settings.imageProvider && settings.imageProvider !== 'auto' ? settings.imageProvider : gpu ? 'local' : 'pollinations') : st.imageProvider;
    const perImage = src === 'local' ? 4 : src === 'pollinations' ? (status?.pollinationsKey ? 12 : 47) : 0.2;
    const startup = src === 'local' && !status?.gpu?.health?.ready ? 40 : 0;
    // Manus: ett AI-svar for korte videoer. Lengre manus skrives i flere svar (plan + kapitler/deler);
    // gratis AI uten nøkkel svarer ca. én gang per 45 s.
    const claude = Boolean(status?.claude);
    const calls = scriptCalls(L, { claude });
    const scriptSecs = calls === 1 ? 25 : calls * (claude ? 40 : status?.pollinationsKey ? 35 : 50);
    // Lange videoer: stemme og bilde per scene, og rendering (ca. 4–5 ganger raskere enn sanntid).
    const secs = L.long
      ? scriptSecs + startup + scenes * (perImage + 1.2) + videoSecs * 0.33
      : scriptSecs + startup + scenes * perImage + videoSecs * 0.9;
    const took = fmtDuration(Math.max(1, Math.round(secs / 60)) * 60);
    const videoLen = L.long ? L.label : `${Math.max(1, Math.round(videoSecs / 60))} min`;
    const size = L.long ? ` Filen blir ca. ${((videoSecs * 1e6) / 1024 ** 3).toFixed(1).replace('.', ',')} GB.` : '';
    estimate.textContent = `Anslått tid: ca. ${took} for en video på ca. ${videoLen}.${size}${
      src === 'pollinations' && !status?.pollinationsKey
        ? L.long
          ? ' (Gratis nett-bilder lages ett om gangen, ca. ett i minuttet – for lange videoer tar det mange timer. Lokal GPU anbefales.)'
          : ' (Gratis nett-bilder lages ett om gangen – lokal GPU er mye raskere.)'
        : ''
    }`;
    imgSel.disabled = src === 'none';
    if (src === 'none') imgHint.textContent = '3D-verdenen bygges av StoryGen selv, så denne stilen trenger ingen bilder.';
    else if (src === 'local') {
      imgHint.textContent = !gpu
        ? '⚠️ Lokal GPU er ikke installert – kjør install-gpu.bat først.'
        : status?.gpu?.health?.ready
          ? `✓ Skjermkortet er klart (${status.gpu.health.device || 'NVIDIA'}).`
          : '✓ Skjermkortet ditt brukes – starter automatisk ved behov.';
    } else if (src === 'pollinations') {
      imgHint.textContent = gpu ? 'Bildene lages med gratis nett-AI – tregere enn skjermkortet ditt.' : 'Tips: kjør install-gpu.bat for raske bilder i høy kvalitet på ditt eget skjermkort.';
    } else imgHint.textContent = 'Generert kunst lages lokalt uten AI – lynraskt, men enklere bilder.';
  }

  function setBusy(b) {
    busy = b;
    autoBtn.disabled = b;
    scriptBtn.disabled = b;
  }

  async function submit(mode) {
    if (busy) return;
    const idea = st.idea.trim();
    if (idea.length < 3) {
      toast('Skriv inn en idé først 🙂', 'err');
      ideaTa.focus();
      return;
    }
    setBusy(true);
    stopPreview();
    try {
      const res = await POST('/api/projects', {
        idea,
        extra: st.extra.trim(),
        categoryId: st.categoryId,
        format: st.format,
        length: st.format === 'shorts' ? 'short' : st.length,
        voice: st.voice,
        rate: st.rate,
        captionStyle: st.captionStyle,
        imageProvider: st.imageProvider,
        music: st.music,
        animation: st.animation,
        storytelling: st.storytelling,
        mode,
      });
      st.idea = '';
      st.extra = '';
      persist();
      navigate(`/project/${res.project.id}`);
    } catch (e) {
      toast(e.message, 'err');
      setBusy(false);
    }
  }

  // ------------------------------------------------------------------ sett sammen
  const section = (num, title, ...content) =>
    h('section', null, h('div', { class: 'section-title' }, h('span', { class: 'num' }, String(num)), h('h2', null, title)), ...content);

  const secCat = section(1, 'Velg kategori', catGrid);
  const secIdea = section(
    2,
    'Hva skal videoen handle om?',
    h('div', { class: 'idea-box' }, ideaTa),
    h('div', { class: 'dim small mt-s' }, '🌍 Videoen lages på engelsk – du kan gjerne skrive idéen på norsk.'),
    h('div', { class: 'row mt-s', style: { alignItems: 'flex-start' } }, h('div', { class: 'grow stack', style: { gap: '8px' } }, exampleChips, aiChips), ideaBtn),
    extraBox,
  );
  const secFormat = section(
    3,
    'Format og lengde',
    h(
      'div',
      { class: 'row', style: { gap: '18px', alignItems: 'flex-start' } },
      fmtWrap,
      h('div', { class: 'len-box' }, lengthSeg.el, h('div', { class: 'len-sub' }, '📚 Lange videoer med kapitler'), longSeg.el, lengthHint),
    ),
  );
  const secAnim = section(4, 'Animasjonsstil', animWrap, tellBox, animHint);
  const secOptions = section(5, 'Stemme, tekst og bilder', options);
  const ctaWrap = h(
    'div',
    null,
    h('div', { class: 'cta' }, autoBtn, scriptBtn),
    h('div', { class: 'cta-hint' }, '«Automatisk» lager alt i én operasjon. «Manus først» lar deg lese og redigere teksten før stemme og bilder lages.'),
    estimate,
  );
  root.append(hero, secCat, secIdea, secFormat, secAnim, secOptions, ctaWrap);
  renderExamples();
  updateEstimate();
  if (!st.idea) ideaTa.focus();

  GET('/api/status')
    .then((s) => {
      status = s;
      updateEstimate();
    })
    .catch(() => {});

  // ------------------------------------------------------------------ omvisning
  function runTour() {
    const b = (t) => h('b', null, t);
    window.scrollTo({ top: 0 });
    startTour(
      'create',
      [
        {
          title: '👋 Velkommen til StoryGen Studio!',
          body: [
            'Her blir en idé til en ferdig YouTube-video – med manus, engelsk stemme, bilder, animasjon, musikk og undertekster.',
            'Denne korte omvisningen viser deg hvor alt er. Den tar under ett minutt.',
          ],
        },
        {
          el: () => secCat,
          title: '1. Velg kategori',
          body: 'Kategorien bestemmer tonen i manuset, stemmen og stilen på bildene. «What If» er tenk-om-scenarioer, «History» er historiske hendelser – og det finnes mange flere.',
        },
        {
          el: () => secIdea,
          title: '2. Skriv idéen din',
          body: [h('p', null, 'Skriv hva videoen skal handle om – ', b('gjerne på norsk'), '. Videoen blir alltid på engelsk.'), 'Står du fast? Klikk på et av eksemplene, eller trykk «🎲 Gi meg idéer».'],
        },
        {
          el: () => secFormat,
          title: '3. Format og lengde',
          body: '«YouTube-video» er en vanlig liggende video (16:9). «Shorts / TikTok» er en stående video for mobil, under ett minutt. Velg lengde fra 1 minutt til 2 timer – lange videoer får kapitler. Lengden er omtrentlig.',
        },
        {
          el: () => secAnim,
          title: '4. Animasjonsstil',
          body: [
            h('p', null, b('«Bilder med 3D-dybde»'), ' lager et AI-bilde per scene med rolig kamerabevegelse og dybde.'),
            h('p', null, b('«Tegnefilm med snakkende figur»'), ' gir tegnede figurer som snakker, gestikulerer og beveger seg foran enkle tegnede bakgrunner.'),
          ],
        },
        {
          el: () => secOptions,
          title: '5. Stemme, bilder og undertekster',
          body: [
            'Velg en engelsk stemme og trykk ▶ for å høre den. Med «Tempo» snakker den raskere eller roligere.',
            'Nederst velger du hvordan undertekstene skal se ut. Musikken lager appen selv – fri for opphavsrett.',
          ],
        },
        {
          el: () => ctaWrap,
          title: '6. Lag videoen!',
          body: [
            h('p', null, b('«✨ Lag video automatisk»'), ' lager alt i én operasjon. Anslått tid står under knappene.'),
            h('p', null, b('«📝 Lag manus først»'), ' lar deg lese og endre teksten før stemme og bilder lages.'),
          ],
        },
        {
          el: () => document.querySelector('.nav'),
          title: 'Toppmenyen',
          body: [
            h('p', null, b('🎬 Mine videoer'), ' – alle videoene du har laget. Klikk på en for å se, endre eller laste den ned.'),
            h('p', null, b('⚙️ Innstillinger'), ' – koble til Claude for enda bedre manus, og velg standardvalg.'),
            h('p', null, b('📖 Veiledning'), ' – hele veiledningen, også hvordan du laster opp til YouTube.'),
          ],
          done: 'Kom i gang 🎬',
        },
      ],
      {
        onClose: (finished) => {
          if (!finished) return;
          secIdea.scrollIntoView({ behavior: 'smooth', block: 'center' });
          ideaTa.focus({ preventScroll: true });
        },
      },
    );
  }
  if (!tourSeen('create')) setTimeout(() => secCat.isConnected && runTour(), 450);


  return {
    unmount() {
      stopPreview();
    },
  };
}
