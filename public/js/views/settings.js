// Innstillinger: AI-leverandører, GPU, video og standardvalg.
import { FORMATS, CAPTION_STYLES } from '/shared/categories.js';
import { h, fill, toast } from '../ui.js';
import { GET, PUT, POST, getMeta } from '../api.js';
import { checkbox, select } from '../components.js';

const SCRIPT_PROVIDERS = [
  { id: 'auto', label: 'Automatisk – Claude hvis API-nøkkel er lagt inn, ellers gratis AI' },
  { id: 'claude', label: 'Claude (Anthropic) – best kvalitet' },
  { id: 'pollinations', label: 'Gratis AI (Pollinations) – ingen konto' },
  { id: 'offline', label: 'Offline-maler (uten AI – du skriver selv)' },
];
const MODELS = [
  { id: 'claude-opus-5-5', label: 'Claude Opus 5.5 – best (anbefalt)' },
  { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5 – rask og god' },
  { id: 'claude-haiku-5-5', label: 'Claude Haiku 5.5 – raskest og rimeligst' },
];
const IMAGE_PROVIDERS = [
  { id: 'auto', label: 'Automatisk – lokal GPU hvis installert, ellers gratis nett-AI' },
  { id: 'local', label: 'Lokal GPU (ditt NVIDIA-skjermkort)' },
  { id: 'pollinations', label: 'Gratis nett-AI (Pollinations)' },
  { id: 'procedural', label: 'Generert kunst (offline, ingen AI)' },
];

export async function mount(root) {
  const [s0, st0] = await Promise.all([GET('/api/settings'), GET('/api/status').catch(() => null)]);
  let s = s0;
  let status = st0;
  const form = { ...s, anthropicApiKey: '', pollinationsKey: '' };
  let dirty = false;
  const saveBtn = h('button', { class: 'btn primary big', onClick: () => save() }, '💾 Lagre innstillinger');
  const dirtyHint = h('span', { class: 'muted small' });
  const set = (k, v) => {
    form[k] = v;
    dirty = true;
    dirtyHint.textContent = 'Du har ulagrede endringer.';
  };

  async function save() {
    saveBtn.disabled = true;
    try {
      const body = { ...form };
      if (!body.anthropicApiKey) delete body.anthropicApiKey;
      if (!body.pollinationsKey) delete body.pollinationsKey;
      delete body.hasAnthropicKey;
      delete body.hasPollinationsKey;
      s = await PUT('/api/settings', body);
      form.anthropicApiKey = '';
      form.pollinationsKey = '';
      keyIn.value = '';
      pollIn.value = '';
      dirty = false;
      dirtyHint.textContent = '';
      await getMeta(true);
      window.dispatchEvent(new Event('storygen:status'));
      renderKeys();
      toast('Innstillingene er lagret.', 'ok');
    } catch (e) {
      toast(e.message, 'err');
    } finally {
      saveBtn.disabled = false;
    }
  }

  async function removeKey(field) {
    try {
      s = await PUT('/api/settings', { [field]: '-' });
      await getMeta(true);
      window.dispatchEvent(new Event('storygen:status'));
      renderKeys();
      toast('Nøkkelen er fjernet.', 'ok');
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  // ------------------------------------------------------------------ Manus
  const keyIn = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false' });
  keyIn.addEventListener('input', () => set('anthropicApiKey', keyIn.value.trim()));
  const keyState = h('div', { class: 'row' });
  const pollIn = h('input', { type: 'password', autocomplete: 'off', spellcheck: 'false' });
  pollIn.addEventListener('input', () => set('pollinationsKey', pollIn.value.trim()));
  const pollState = h('div', { class: 'row' });

  function renderKeys() {
    keyIn.placeholder = s.hasAnthropicKey ? `Lagret: ${s.anthropicApiKey} (lim inn ny for å bytte)` : 'sk-ant-…';
    fill(
      keyState,
      s.hasAnthropicKey
        ? [h('span', { class: 'pill ok' }, h('span', { class: 'dot' }), 'API-nøkkel lagret'), h('button', { class: 'btn sm ghost danger', onClick: () => removeKey('anthropicApiKey') }, 'Fjern nøkkel')]
        : h('span', { class: 'pill' }, h('span', { class: 'dot' }), 'Ingen API-nøkkel'),
    );
    pollIn.placeholder = s.hasPollinationsKey ? `Lagret: ${s.pollinationsKey}` : 'Valgfritt';
    fill(
      pollState,
      s.hasPollinationsKey
        ? [h('span', { class: 'pill ok' }, h('span', { class: 'dot' }), 'Nøkkel lagret'), h('button', { class: 'btn sm ghost danger', onClick: () => removeKey('pollinationsKey') }, 'Fjern nøkkel')]
        : h('span', { class: 'pill' }, h('span', { class: 'dot' }), 'Uten nøkkel (gratis, tregere)'),
    );
  }
  renderKeys();

  const scriptCard = h(
    'div',
    { class: 'card stack' },
    h('h3', { style: { margin: 0 } }, '✍️ Manus (tekst-AI)'),
    h('label', { class: 'field' }, 'Hvem skal skrive manusene?', select(SCRIPT_PROVIDERS, form.scriptProvider, (v) => set('scriptProvider', v))),
    h('label', { class: 'field' }, 'Claude-modell', select(MODELS, form.anthropicModel, (v) => set('anthropicModel', v))),
    h('label', { class: 'field' }, 'Claude API-nøkkel (valgfritt)', keyIn),
    keyState,
    h(
      'div',
      { class: 'help' },
      h('b', null, 'Slik kobler du til Claude (valgfritt – gratis AI brukes ellers):'),
      h(
        'ol',
        null,
        h('li', null, 'Enklest: åpne en terminal og kjør ', h('code', null, 'ant auth login'), ' (du logger inn i nettleseren – ingen nøkkel å kopiere). Velg så «Claude» øverst her og lagre.'),
        h('li', null, 'Eller: lag en API-nøkkel på ', h('a', { href: 'https://console.anthropic.com/settings/keys', target: '_blank', rel: 'noopener' }, 'console.anthropic.com'), ' og lim den inn over.'),
      ),
      h('div', { class: 'mt-s' }, 'Hvis Claude ikke svarer, faller appen automatisk tilbake til gratis AI, så videoen blir laget uansett.'),
    ),
  );

  // ------------------------------------------------------------------ Bilder + GPU
  const gpuBox = h('div', { class: 'stack' });
  async function gpuAction(path) {
    try {
      await POST(path);
      toast(path.endsWith('start') ? 'Starter lokal GPU … (første gang tar det litt tid)' : 'Lokal GPU er stoppet – skjermkortminnet er frigjort.', 'ok');
      setTimeout(refreshGpu, 1500);
    } catch (e) {
      toast(e.message, 'err');
    }
  }
  function renderGpu() {
    const g = status?.gpu || {};
    const hlt = g.health;
    let state;
    if (!g.installed) state = h('span', { class: 'pill warn' }, h('span', { class: 'dot' }), 'Ikke installert');
    else if (hlt?.ready) state = h('span', { class: 'pill ok' }, h('span', { class: 'dot' }), `Klar – ${hlt.device || 'NVIDIA'}`);
    else if (hlt || g.running) state = h('span', { class: 'pill warn' }, h('span', { class: 'dot' }), hlt?.stage ? `Laster: ${hlt.stage}` : 'Starter …');
    else state = h('span', { class: 'pill' }, h('span', { class: 'dot' }), 'Av (starter automatisk ved behov)');
    fill(
      gpuBox,
      h(
        'div',
        { class: 'row' },
        h('b', null, 'Lokal GPU:'),
        state,
        hlt?.vram_mb ? h('span', { class: 'dim small' }, `VRAM i bruk: ${(hlt.vram_mb / 1024).toFixed(1)} GB`) : null,
        h('span', { class: 'grow' }),
        g.installed && !(hlt || g.running) ? h('button', { class: 'btn sm', onClick: () => gpuAction('/api/gpu/start') }, '▶ Start nå') : null,
        g.running ? h('button', { class: 'btn sm', onClick: () => gpuAction('/api/gpu/stop') }, '■ Stopp (frigjør minne)') : null,
      ),
      g.installed
        ? h('div', { class: 'dim small' }, 'Bildemodell: DreamShaper XL Lightning (SDXL) på ditt eget skjermkort. Ca. 2–4 sekunder per bilde.')
        : h(
            'div',
            { class: 'help' },
            'For raske bilder i høy kvalitet: dobbeltklikk ',
            h('code', null, 'install-gpu.bat'),
            ' i StoryGen-mappen (laster ned ca. 7 GB én gang). Krever et NVIDIA-skjermkort med minst 8 GB minne.',
          ),
      g.log?.length ? h('details', null, h('summary', { class: 'dim small', style: { cursor: 'pointer' } }, 'GPU-logg'), h('div', { class: 'joblog' }, g.log.join('\n'))) : null,
    );
  }
  async function refreshGpu() {
    try {
      status = await GET('/api/status');
      renderGpu();
    } catch {
      /* ignorer */
    }
  }
  renderGpu();
  const gpuTimer = setInterval(refreshGpu, 4000);

  const imageCard = h(
    'div',
    { class: 'card stack' },
    h('h3', { style: { margin: 0 } }, '🖼️ Bilder'),
    h('label', { class: 'field' }, 'Bildekilde', select(IMAGE_PROVIDERS, form.imageProvider, (v) => set('imageProvider', v))),
    checkbox('Start lokal GPU automatisk når det trengs bilder', form.autoStartGpu !== false, (v) => set('autoStartGpu', v)),
    checkbox('Skarpere bilder (lokal GPU): bildet forstørres og modellen tegner inn detaljene – ca. 2–3 sekunder mer per bilde', form.sharpImages !== false, (v) => set('sharpImages', v)),
    gpuBox,
    h('label', { class: 'field' }, 'Pollinations-nøkkel (valgfritt)', pollIn),
    pollState,
    h(
      'div',
      { class: 'dim small' },
      'Uten nøkkel svarer den gratis nett-AI-en omtrent én gang per 45 sekunder – både for bilder og manus. Lager du flere videoer rett etter hverandre, venter StoryGen automatisk på tur. En gratis nøkkel fra ',
      h('a', { href: 'https://enter.pollinations.ai', target: '_blank', rel: 'noopener' }, 'enter.pollinations.ai'),
      ' fjerner ventetiden.',
    ),
  );

  // ------------------------------------------------------------------ Video
  const chanIn = h('input', { type: 'text', value: form.channelName || '', maxlength: 40, placeholder: 'F.eks. @minkanal' });
  chanIn.addEventListener('input', () => set('channelName', chanIn.value));
  const enc = status?.encoders || {};
  const videoCard = h(
    'div',
    { class: 'card stack' },
    h('h3', { style: { margin: 0 } }, '🎬 Video'),
    h(
      'div',
      { class: 'grid3' },
      h(
        'label',
        { class: 'field' },
        'Koding',
        select(
          [
            { id: 'auto', label: 'Automatisk' },
            { id: 'nvenc', label: `NVIDIA NVENC${enc.nvenc ? ' ✓' : ' (ikke funnet)'}` },
            { id: 'x264', label: `CPU / x264${enc.x264 ? ' ✓' : ''}` },
          ],
          form.encoder,
          (v) => set('encoder', v),
        ),
      ),
      h(
        'label',
        { class: 'field' },
        'Oppløsning',
        select(
          [
            { id: '1080', label: '1080p (Full HD)' },
            { id: '720', label: '720p (raskere)' },
          ],
          String(form.resolution),
          (v) => set('resolution', v),
        ),
      ),
      h(
        'label',
        { class: 'field' },
        'Bilder per sekund',
        select(
          ['24', '25', '30', '60'].map((x) => ({ id: x, label: `${x} fps` })),
          String(form.fps),
          (v) => set('fps', Number(v)),
        ),
      ),
    ),
    h('label', { class: 'field' }, 'Kanalnavn (vises som vannmerke og i avslutningen på nye videoer)', chanIn),
  );

  // ------------------------------------------------------------------ Standardvalg
  const defaultsCard = h(
    'div',
    { class: 'card stack' },
    h('h3', { style: { margin: 0 } }, '⭐ Standardvalg for nye videoer'),
    h(
      'div',
      { class: 'grid2' },
      h('label', { class: 'field' }, 'Format', select(FORMATS.map((f) => ({ id: f.id, label: f.label })), form.defaultFormat, (v) => set('defaultFormat', v))),
      h('label', { class: 'field' }, 'Undertekster', select(CAPTION_STYLES.map((c) => ({ id: c.id, label: c.label })), form.defaultCaptionStyle, (v) => set('defaultCaptionStyle', v))),
    ),
    h('div', { class: 'dim small' }, 'Videoene lages alltid på engelsk. Valgene du gjør på «Ny video»-siden huskes også automatisk.'),
  );

  // ------------------------------------------------------------------ System
  const sysCard = h(
    'div',
    { class: 'card' },
    h('h3', null, '🖥️ System'),
    h(
      'div',
      { class: 'kv' },
      h('div', { class: 'k' }, 'ffmpeg'),
      h('div', null, status?.ffmpeg ? '✓ Funnet' : '⚠️ Mangler – installer ffmpeg og start appen på nytt'),
      h('div', { class: 'k' }, 'Videokoding'),
      h('div', null, [enc.nvenc ? 'NVIDIA NVENC' : null, enc.x264 ? 'x264 (CPU)' : null].filter(Boolean).join(', ') || 'mpeg4 (reserve)'),
      h('div', { class: 'k' }, 'Prosjektmappe'),
      h('div', null, h('code', null, status?.dataDir || '–')),
      h('div', { class: 'k' }, 'Stemmer'),
      h('div', null, 'Microsoft Edge nevrale stemmer (gratis, krever internett). Reserve: Windows-stemme.'),
      h('div', { class: 'k' }, 'Musikk'),
      h('div', null, 'Komponeres lokalt av appen – fri for opphavsrett.'),
    ),
  );

  root.append(
    h(
      'div',
      { class: 'settings' },
      h('h1', null, 'Innstillinger'),
      h('p', { class: 'muted', style: { margin: 0 } }, 'Alt fungerer gratis uten kontoer. Her kan du koble til bedre AI og justere kvaliteten.'),
      scriptCard,
      imageCard,
      videoCard,
      defaultsCard,
      sysCard,
      h('div', { class: 'row mt', style: { position: 'sticky', bottom: '16px', justifyContent: 'flex-end' } }, dirtyHint, saveBtn),
    ),
  );

  const onBeforeUnload = (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', onBeforeUnload);
  return {
    unmount() {
      clearInterval(gpuTimer);
      window.removeEventListener('beforeunload', onBeforeUnload);
      if (dirty) toast('Innstillingene ble ikke lagret.', 'err');
    },
  };
}
