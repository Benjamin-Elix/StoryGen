// Prosjektsiden: fremdrift, forhåndsvisning, redigering av manus/stil/stemme, YouTube-tekst og nedlasting.
import { getCategory, getLength, scriptCalls } from '/shared/categories.js';
import { chaptersText, descriptionWithChapters } from '/shared/chapters.js';
import { h, clear, toast, fmtDuration, fmtDate, fmtBytes, copyText, autosize, randomSceneId, wordCount, confirmBox, store } from '../ui.js';
import { GET, POST, PUT, DEL, fileUrl, downloadUrl } from '../api.js';
import { Player } from '../player.js';
import { initFixedVoice, voicePicker, captionPicker, seg, slider, checkbox, select, stopPreview } from '../components.js';
import { startTour, tourSeen } from '../tour.js';
import { castEditor, stagePicker, castOf } from '../toon-ui.js';
import { castVoices } from '/shared/voices.js';
import { castEditor3d, dialogueEditor, stagePicker3d, cast3dOf, resolved3d, thingCanvas } from '../poly-ui.js';
import { soundEditor, lifeEditor } from '../sound-ui.js';
import { deriveLife, sceneLife } from '/shared/toon/life.js';

const MOTIONS = [
  { id: '', label: '🎥 Auto' },
  { id: 'zoom-in', label: 'Zoom inn' },
  { id: 'zoom-out', label: 'Zoom ut' },
  { id: 'pan-left', label: 'Panorer ←' },
  { id: 'pan-right', label: 'Panorer →' },
  { id: 'pan-up', label: 'Panorer ↑' },
  { id: 'pan-down', label: 'Panorer ↓' },
];
const PROVIDER_LABEL = { local: 'GPU', pollinations: 'Nett-AI', procedural: 'Generert' };
const SCRIPT_PROVIDER = { claude: 'Claude', pollinations: 'Gratis AI', offline: 'Mal (offline)' };
const STATUS_LABEL = { draft: 'Utkast', scripted: 'Manus klart', ready: 'Forhåndsvisning klar', rendered: 'Video ferdig' };
const JOB_LABEL = {
  script: 'Skriver manus',
  assets: 'Oppdaterer forhåndsvisning',
  render: 'Lager ferdig video',
  auto: 'Lager video automatisk',
  image: 'Lager nytt bilde',
};
const TABS = [
  { id: 'script', label: '📝 Manus' },
  { id: 'style', label: '🎨 Stil' },
  { id: 'voice', label: '🎙️ Stemme og musikk' },
  { id: 'youtube', label: '▶️ YouTube' },
];

export async function mount(root, { params, meta, navigate }) {
  initFixedVoice(meta.settings?.defaultVoice);
  const id = params[0];
  let first;
  try {
    first = await GET(`/api/projects/${id}`);
  } catch (e) {
    root.append(
      h(
        'div',
        { class: 'empty-state' },
        h('div', { class: 'big' }, '🔍'),
        h('p', null, e.message || 'Fant ikke prosjektet.'),
        h('a', { href: '/library', 'data-link': true, class: 'btn' }, 'Til mine videoer'),
      ),
    );
    return null;
  }

  const S = {
    project: first.project,
    job: first.job,
    stale: first.stale,
    caps: first.caps || {}, // hva maskinen kan lage (f.eks. stemningslyd med lyd-AI-en)
    tab: TABS.some((t) => t.id === store('projectTab')) ? store('projectTab') : 'script',
    dirty: new Set(),
    regenScene: null,
    watchJobId: null,
    dismissedJobId: null,
    showLog: false,
    renderedSig: null,
    destroyed: false,
    openGroups: null, // kapitler (grupper) som er åpne i Manus-fanen
  };
  const isRunning = () => Boolean(S.job && (S.job.status === 'running' || S.job.status === 'queued'));
  const scriptJobActive = () => isRunning() && (S.job.kind === 'script' || (S.job.kind === 'auto' && !S.project.script?.scenes?.length));
  const portrait = () => S.project.format === 'shorts';
  // Tegnefilm-modus: figurer som snakker foran tegnede bakgrunner.
  const isToon = () => S.project.animation === 'cartoon';
  // 3D (low-poly): hele scenen bygges og animeres i 3D, uten bilder.
  const isPoly = () => S.project.animation === 'lowpoly';
  let stages3d = null;
  const stage3dOf = (sid) => {
    if (!stages3d || Date.now() - stages3d.at > 250) stages3d = { at: Date.now(), list: resolved3d(S.project) };
    return stages3d.list[(S.project.script?.scenes || []).findIndex((x) => x.id === sid)] || null;
  };
  const sig = () => (S.project.script?.scenes || []).map((s) => s.id).join(',');

  if (isRunning()) S.watchJobId = S.job.id;
  else if (S.job) {
    const recentError = S.job.status === 'error' && Date.now() - (S.job.finishedAt || 0) < 30 * 60 * 1000;
    if (!recentError) S.dismissedJobId = S.job.id;
  }

  // ------------------------------------------------------------------ lagring
  let saveTimer = null;
  let saving = null;
  let saveAgain = false;
  const saveState = h('span', { class: 'saved' });
  const setSaveState = (t) => {
    saveState.textContent = t;
  };
  const pendingEdits = () => Boolean(saveTimer || saving || S.dirty.size);

  function buildBody(parts) {
    const p = S.project;
    const body = {};
    for (const part of parts) {
      if (part === 'script') body.script = p.script;
      if (part === 'style') body.style = p.style;
      if (part === 'voice') body.voice = p.voice;
      if (part === 'imageProvider') body.imageProvider = p.imageProvider;
      if (part === 'animation') body.animation = p.animation || 'images';
      if (part === 'storytelling') body.storytelling = p.storytelling || 'host';
      if (part === 'idea') {
        body.idea = p.idea;
        body.extra = p.extra || '';
      }
    }
    return body;
  }

  function markDirty(part) {
    S.dirty.add(part);
    setSaveState('Ulagrede endringer …');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(doSave, 700);
  }

  async function doSave() {
    saveTimer = null;
    if (saving) {
      saveAgain = true;
      return;
    }
    if (!S.dirty.size) return;
    const parts = [...S.dirty];
    S.dirty.clear();
    setSaveState('Lagrer …');
    saving = (async () => {
      try {
        const d = await PUT(`/api/projects/${id}`, buildBody(parts));
        if (!S.destroyed) applyData(d, { keepLocal: true });
        setSaveState(S.dirty.size ? 'Ulagrede endringer …' : 'Lagret ✓');
      } catch (e) {
        parts.forEach((p) => S.dirty.add(p));
        setSaveState('Kunne ikke lagre');
        toast(`Kunne ikke lagre: ${e.message}`, 'err');
      }
    })();
    await saving;
    saving = null;
    if (saveAgain) {
      saveAgain = false;
      await doSave();
    }
  }

  async function flushSave() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (saving) await saving;
    if (S.dirty.size) await doSave();
  }

  // ------------------------------------------------------------------ oppdatering fra server
  // Redigerbare felter eies av nettleseren (de lagres hit fra serveren via PUT). Serverens manus tas bare inn
  // når et nytt manus er bestilt (S.takeScript) eller vi ikke har noe manus ennå.
  function applyData(d, { keepLocal = false } = {}) {
    const p = d.project;
    const running = Boolean(d.job && (d.job.status === 'running' || d.job.status === 'queued'));
    const takeScript = !keepLocal && !pendingEdits() && (S.takeScript || !S.project.script?.scenes?.length);
    // Lydplanen lages av serveren under jobben: ta den med inn i det lokale manuset der scenen ikke har en ennå.
    let soundsMerged = false;
    if (!takeScript && p.script?.scenes && S.project.script?.scenes) {
      const fromServer = new Map(p.script.scenes.filter((x) => x.sound).map((x) => [x.id, x.sound]));
      for (const x of S.project.script.scenes) {
        if (x.sound === undefined && fromServer.has(x.id)) {
          x.sound = fromServer.get(x.id);
          soundsMerged = true;
        }
      }
    }
    if (!takeScript) p.script = S.project.script;
    else if (!running) S.takeScript = false;
    p.style = S.project.style;
    p.voice = S.project.voice;
    p.imageProvider = S.project.imageProvider;
    p.animation = S.project.animation;
    p.storytelling = S.project.storytelling;
    p.idea = S.project.idea;
    p.extra = S.project.extra;
    const scriptReplaced = p.script !== S.project.script || soundsMerged;
    S.project = p;
    S.job = d.job;
    S.stale = d.stale;
    if (d.caps) S.caps = d.caps;
    handleJobTransition();
    renderAll(scriptReplaced);
  }

  function handleJobTransition() {
    const j = S.job;
    if (!j) return;
    const running = j.status === 'running' || j.status === 'queued';
    if (running) {
      S.watchJobId = j.id;
      return;
    }
    if (S.watchJobId !== j.id) return;
    S.watchJobId = null;
    S.regenScene = null;
    if (j.status === 'done') {
      if (j.kind === 'render' || j.kind === 'auto') toast('Videoen er ferdig! 🎉 Last den ned til venstre.', 'ok', 7000);
      else {
        S.dismissedJobId = j.id;
        if (j.kind === 'script') toast('Manuset er klart! Les gjennom, endre det du vil – og lag video.', 'ok', 6000);
        else if (j.kind === 'assets') toast('Forhåndsvisningen er oppdatert.', 'ok');
        else if (j.kind === 'image') toast('Nytt bilde er laget.', 'ok');
      }
    } else if (j.status === 'error') {
      toast(j.error || 'Noe gikk galt', 'err');
    } else if (j.status === 'cancelled') {
      toast('Jobben ble avbrutt.');
    }
    window.dispatchEvent(new Event('storygen:status'));
  }

  let pollTimer = null;
  function schedulePoll(ms) {
    clearTimeout(pollTimer);
    pollTimer = setTimeout(poll, ms);
  }
  async function poll() {
    if (S.destroyed) return;
    try {
      // Er prosjektet uendret siden sist, svarer serveren bare med jobbstatusen (lange videoer har store prosjekter).
      const since = S.project.updatedAt && !pendingEdits() ? `?since=${encodeURIComponent(S.project.updatedAt)}` : '';
      const d = await GET(`/api/projects/${id}${since}`);
      if (S.destroyed) return;
      if (d.unchanged) applyData({ project: { ...S.project }, job: d.job, stale: S.stale });
      else applyData(d);
    } catch {
      /* prøver igjen */
    }
    if (isRunning()) schedulePoll(900);
  }

  async function runJob(url, { regenScene = null } = {}) {
    await flushSave();
    try {
      const d = await POST(url);
      S.regenScene = regenScene;
      if (d.job) S.watchJobId = d.job.id;
      S.showLog = false;
      applyData(d);
      schedulePoll(500);
    } catch (e) {
      toast(e.message, 'err');
    }
  }
  const runAssets = () => runJob(`/api/projects/${id}/assets`);
  const runRender = () => runJob(`/api/projects/${id}/render`);
  const runScript = ({ fresh = false } = {}) => {
    S.takeScript = true;
    return runJob(`/api/projects/${id}/script${fresh ? '?fresh=1' : ''}`);
  };

  async function cancelJob() {
    try {
      await POST(`/api/projects/${id}/cancel`);
      schedulePoll(200);
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  async function openFolder() {
    try {
      await POST(`/api/projects/${id}/open-folder`);
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  async function deleteProject() {
    if (!confirmBox('Slette dette prosjektet og alle filene (video, bilder, lyd)? Dette kan ikke angres.')) return;
    try {
      await DEL(`/api/projects/${id}`);
      toast('Prosjektet er slettet.', 'ok');
      navigate('/library');
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  // ------------------------------------------------------------------ oppsett av siden
  const headBox = h('div', { class: 'proj-head' });
  const stepper = h('div', { class: 'stepper' });
  const jobBox = h('div');
  const noticeBox = h('div');
  const exportBox = h('div', { class: 'export' });
  const tabsBar = h('div', { class: 'tabs', role: 'tablist' });
  const tabBody = h('div');
  let tabApi = null;

  const player = new Player({
    onScene: (idx, sid) => tabApi?.highlight?.(sid, player.playing),
  });

  const left = h('div', { class: 'sticky' }, player.el, exportBox);
  const right = h('div', null, tabsBar, tabBody);
  const workspace = h('div', { class: 'workspace' }, left, right);
  root.append(headBox, stepper, jobBox, noticeBox, workspace);

  function renderAll(scriptReplaced = false) {
    renderHead();
    renderStepper();
    renderJob();
    renderNotices();
    renderExport();
    workspace.classList.toggle('portrait', portrait());
    player.load(S.project);
    const sigNow = scriptJobActive() ? 'pending' : sig();
    if (scriptReplaced && !pendingEdits()) renderTab();
    else if (S.tab === 'script' && sigNow !== S.renderedSig && !pendingEdits()) renderTab();
    else tabApi?.refresh?.();
  }

  function renderHead() {
    const p = S.project;
    const c = getCategory(p.categoryId);
    const L = p.length ? getLength(p.format === 'shorts' ? 'short' : p.length) : null;
    clear(headBox).append(
      h(
        'div',
        { style: { minWidth: 0, flex: 1 } },
        h('div', { class: 'proj-title' }, p.script?.title || p.idea),
        h(
          'div',
          { class: 'badges' },
          h('span', { class: 'badge c', style: { background: c.color } }, `${c.emoji} ${c.name}`),
          h('span', { class: 'badge' }, p.format === 'shorts' ? '📱 Shorts 9:16' : '🖥️ YouTube 16:9'),
          p.animation === 'cartoon' ? h('span', { class: 'badge' }, '✏️ Tegnefilm') : p.animation === 'lowpoly' ? h('span', { class: 'badge' }, '🧊 3D') : null,
          L ? h('span', { class: 'badge' }, `${L.label} (${L.hint.replace(/\s*\(.*\)/, '')})`) : null,
          p.timeline ? h('span', { class: 'badge' }, `⏱ ${fmtDuration(p.timeline.duration)}`) : null,
          h('span', { class: `badge st-${p.status}` }, STATUS_LABEL[p.status] || p.status),
          p.script?.provider ? h('span', { class: 'badge', title: 'Hvem som skrev manuset' }, `✍️ ${SCRIPT_PROVIDER[p.script.provider] || p.script.provider}`) : null,
        ),
      ),
      h(
        'div',
        { class: 'row' },
        saveState,
        h('button', { class: 'btn ghost sm', onClick: openFolder, title: 'Åpne prosjektmappen i Utforsker' }, '📂 Mappe'),
        h('button', { class: 'btn ghost sm danger', onClick: deleteProject }, '🗑 Slett'),
      ),
    );
  }

  function renderStepper() {
    const p = S.project;
    const st = S.stale || {};
    const s1 = Boolean(p.script?.scenes?.length);
    const s2 = s1 && Boolean(p.timeline) && !st.voice && !st.images && !st.timeline && !st.mix && !st.mouth;
    const s3 = Boolean(p.outputs?.video) && !st.video;
    const steps = [
      ['Manus', s1],
      ['Stemme og bilder', s2],
      ['Ferdig video', s3],
    ];
    const cur = steps.findIndex((x) => !x[1]);
    clear(stepper).append(
      ...steps.map(([label, done], i) =>
        h('div', { class: `st ${done ? 'done' : ''} ${i === cur ? 'cur' : ''}` }, h('span', { class: 'n' }, done ? '✓' : String(i + 1)), label),
      ),
    );
  }

  // Jobbanner bygges én gang og oppdateres på stedet (jevn fremdriftslinje, logg beholder scroll).
  const job = {
    box: h('div', { class: 'job' }),
    stage: h('div', { class: 'stage' }),
    detail: h('div', { class: 'detail' }),
    bar: h('i'),
    pct: h('span'),
    time: h('span'),
    actions: h('div', { class: 'row' }),
    log: h('div', { class: 'joblog' }),
  };
  job.barWrap = h('div', { class: 'bar' }, job.bar);
  job.meta = h('div', { class: 'row between tiny dim' }, job.pct, job.time);
  job.box.append(h('div', { class: 'row between', style: { alignItems: 'flex-start' } }, h('div', { class: 'grow' }, job.stage, job.detail), job.actions), job.barWrap, job.meta, job.log);

  function renderJob() {
    const j = S.job;
    if (!j || (!isRunning() && j.id === S.dismissedJobId)) {
      jobBox.replaceChildren();
      return;
    }
    const running = isRunning();
    const pct = Math.round((j.progress || 0) * 100);
    const elapsed = Math.max(0, ((j.finishedAt || Date.now()) - j.startedAt) / 1000);
    job.box.className = `job ${running ? 'running' : j.status === 'error' ? 'error' : j.status === 'done' ? 'done' : ''}`;
    let stage;
    let detail;
    if (running) {
      stage = j.queued ? '⏳ Venter i kø …' : j.stage || JOB_LABEL[j.kind];
      detail = j.queued ? 'En annen video lages akkurat nå – denne starter rett etterpå.' : j.detail || JOB_LABEL[j.kind] || '';
    } else if (j.status === 'error') {
      stage = '⚠️ Noe gikk galt';
      detail = j.error || '';
    } else if (j.status === 'cancelled') {
      stage = 'Avbrutt';
      detail = '';
    } else {
      stage = j.kind === 'render' || j.kind === 'auto' ? '🎉 Videoen er ferdig!' : 'Ferdig';
      detail = `Tok ${fmtDuration(elapsed)}.`;
    }
    job.stage.replaceChildren(running ? h('span', { class: 'spinner', style: { marginRight: '8px', verticalAlign: '-2px' } }) : '', stage);
    job.detail.textContent = detail;
    job.bar.style.width = `${running ? pct : 100}%`;
    job.barWrap.classList.toggle('hidden', !running);
    job.meta.classList.toggle('hidden', !running);
    job.pct.textContent = `${pct} %`;
    job.time.textContent = `${fmtDuration(elapsed)} brukt`;
    const actions = [];
    if (running) actions.push(h('button', { class: 'btn sm danger', onClick: cancelJob }, 'Avbryt'));
    if (!running && j.status === 'error') {
      const retry = { script: () => runScript(), assets: runAssets, render: runRender, auto: () => runJob(`/api/projects/${id}/auto`) }[j.kind];
      if (retry) actions.push(h('button', { class: 'btn sm', onClick: retry }, '↻ Prøv igjen'));
    }
    if (!running && j.status === 'done' && (j.kind === 'render' || j.kind === 'auto') && S.project.outputs?.video) {
      actions.push(h('a', { class: 'btn sm primary', href: downloadUrl(id, 'video') }, '⬇️ Last ned'));
    }
    actions.push(
      h(
        'button',
        {
          class: 'btn sm ghost',
          onClick: () => {
            S.showLog = !S.showLog;
            renderJob();
          },
        },
        S.showLog ? 'Skjul logg' : 'Logg',
      ),
    );
    if (!running) {
      actions.push(
        h(
          'button',
          {
            class: 'btn sm ghost',
            title: 'Lukk',
            onClick: () => {
              S.dismissedJobId = j.id;
              renderJob();
            },
          },
          '✕',
        ),
      );
    }
    job.actions.replaceChildren(...actions);
    job.log.classList.toggle('hidden', !S.showLog);
    if (S.showLog) {
      const text = (j.log || []).join('\n') || 'Ingen logg ennå.';
      if (job.log.textContent !== text) {
        const atBottom = job.log.scrollTop + job.log.clientHeight >= job.log.scrollHeight - 8;
        job.log.textContent = text;
        if (atBottom) job.log.scrollTop = job.log.scrollHeight;
      }
    }
    if (!jobBox.contains(job.box)) jobBox.replaceChildren(job.box);
  }

  function renderNotices() {
    clear(noticeBox);
    if (isRunning()) return;
    const p = S.project;
    const st = S.stale || {};
    if (!p.script?.scenes?.length) {
      const d = p.scriptDraft;
      if (d?.outline?.chapters?.length) {
        // Et langt manus som ble avbrutt: det som er skrevet, er lagret.
        noticeBox.append(
          h(
            'div',
            { class: 'notice' },
            h(
              'div',
              { class: 'grow' },
              h('b', null, 'Manuset ble ikke ferdig. '),
              `${d.chapters?.length || 0} av ${d.outline.chapters.length} ${getLength(p.length).long ? 'kapitler' : 'avsnitt'} er skrevet og lagret – du kan fortsette der det stoppet.`,
            ),
            h('button', { class: 'btn primary sm', onClick: () => runScript() }, '✍️ Fortsett manuset'),
            h(
              'button',
              {
                class: 'btn sm',
                onClick: () => {
                  if (confirmBox('Starte manuset helt på nytt? Det som er skrevet, blir forkastet.')) runScript({ fresh: true });
                },
              },
              'Start på nytt',
            ),
          ),
        );
        return;
      }
      noticeBox.append(
        h(
          'div',
          { class: 'notice' },
          h('div', { class: 'grow' }, 'Dette prosjektet har ikke noe manus ennå.'),
          h('button', { class: 'btn primary sm', onClick: () => runScript() }, '✍️ Lag manus'),
        ),
      );
      return;
    }
    if (p.script.provider === 'offline') {
      noticeBox.append(
        h(
          'div',
          { class: 'notice' },
          h(
            'div',
            { class: 'grow' },
            h('b', null, 'Dette er bare en enkel mal-tekst. '),
            'Tekst-AI-en svarte ikke da manuset ble laget, så teksten er generell og kan inneholde idéen slik du skrev den. Vent et minutt og skriv manuset på nytt.',
          ),
          h('button', { class: 'btn sm', onClick: rewriteScript }, '✍️ Skriv manus på nytt'),
        ),
      );
    }
    if (!p.timeline) {
      noticeBox.append(
        h(
          'div',
          { class: 'notice info' },
          h('div', { class: 'grow' }, h('b', null, 'Manuset er klart! '), 'Les gjennom og endre det du vil. Lag så en forhåndsvisning – eller gå rett på ferdig video.'),
          h('button', { class: 'btn sm', onClick: runAssets }, '🔄 Lag forhåndsvisning'),
          h('button', { class: 'btn sm primary', onClick: runRender }, '🎬 Lag video'),
        ),
      );
      return;
    }
    if (st.voice || st.images || st.timeline || st.mix || st.depth || st.mouth || st.sound) {
      const bits = [];
      const toon = isToon();
      if (st.voice) bits.push(`${st.voice} ${st.voice === 1 ? 'scene trenger' : 'scener trenger'} ny stemme`);
      if (st.images) bits.push(toon ? `${st.images} ${st.images === 1 ? 'ny bakgrunn' : 'nye bakgrunner'}` : `${st.images} ${st.images === 1 ? 'nytt bilde' : 'nye bilder'}`);
      if (st.mouth) bits.push(`munnbevegelser for ${st.mouth} ${st.mouth === 1 ? 'scene' : 'scener'}`);
      if (!st.voice && !st.images && (st.timeline || st.mix)) bits.push(st.mix ? 'lyd og tidslinje må oppdateres' : toon ? 'tittel/tekst/figurer/regi/liv i bakgrunnen er endret' : 'tittel/tekst/kamera er endret');
      if (st.depth) bits.push(`dybdekart til 3D-effekten for ${st.depth} ${st.depth === 1 ? 'bilde' : 'bilder'} (lages raskt på skjermkortet)`);
      if (st.sound) bits.push('stemningslyd og lydeffekter (lages på skjermkortet)');
      noticeBox.append(
        h(
          'div',
          { class: 'notice' },
          h('div', { class: 'grow' }, h('b', null, 'Endringer som ikke er med i forhåndsvisningen ennå: '), `${bits.join(', ')}.`),
          h('button', { class: 'btn sm', onClick: runAssets }, '🔄 Oppdater forhåndsvisning'),
        ),
      );
    } else if (p.outputs?.video && st.video) {
      noticeBox.append(
        h(
          'div',
          { class: 'notice info' },
          h('div', { class: 'grow' }, 'Du har gjort endringer etter at videoen ble laget. Lag den på nytt for å få dem med.'),
          h('button', { class: 'btn sm primary', onClick: runRender }, '🎬 Lag video på nytt'),
        ),
      );
    }
  }

  function renderExport() {
    const p = S.project;
    const o = p.outputs || {};
    const running = isRunning();
    const card = h('div', { class: 'card' });
    if (o.video) {
      const fresh = !S.stale?.video;
      card.append(
        h(
          'div',
          { class: 'row between' },
          h('h3', { style: { margin: 0 } }, fresh ? '✅ Videoen er klar' : '🎬 Ferdig video (eldre versjon)'),
          h('a', { href: fileUrl(p.id, o.video, o.renderedAt), target: '_blank', rel: 'noopener', class: 'small' }, 'Se MP4-filen ↗'),
        ),
        h(
          'div',
          { class: 'row mt' },
          h('a', { class: 'btn primary grow', href: downloadUrl(p.id, 'video') }, '⬇️ Last ned video (MP4)'),
          fresh ? null : h('button', { class: 'btn', disabled: running, onClick: runRender }, '🎬 Lag på nytt'),
        ),
        h(
          'div',
          { class: 'files' },
          h('a', { class: 'btn sm', href: downloadUrl(p.id, 'thumbnail') }, '🖼️ Miniatyrbilde'),
          h('a', { class: 'btn sm', href: downloadUrl(p.id, 'srt') }, '💬 Undertekster (.srt)'),
          h('a', { class: 'btn sm', href: downloadUrl(p.id, 'meta') }, '📄 Tittel og beskrivelse'),
          h('button', { class: 'btn sm', onClick: openFolder }, '📂 Vis i mappe'),
        ),
        h(
          'div',
          { class: 'meta' },
          [o.width && `${o.width}×${o.height}`, o.fps && `${o.fps} fps`, p.timeline && fmtDuration(p.timeline.duration), fmtBytes(o.size), o.encoder, o.renderedAt && `laget ${fmtDate(o.renderedAt)}`]
            .filter(Boolean)
            .join(' · '),
        ),
      );
    } else {
      card.append(
        h('h3', null, '🎬 Ferdig video'),
        h('p', { class: 'muted small', style: { marginTop: 0 } }, 'Lag en MP4 i full HD med stemme, musikk, animasjon og undertekster – klar for opplasting til YouTube.'),
        h(
          'button',
          { class: 'btn primary big', style: { width: '100%' }, disabled: running || !p.script?.scenes?.length, onClick: runRender },
          running ? 'Jobber …' : '🎬 Lag ferdig video',
        ),
      );
    }
    exportBox.replaceChildren(card);
  }

  // ------------------------------------------------------------------ faner
  function renderTabsBar() {
    clear(tabsBar).append(
      ...TABS.map((t) =>
        h(
          'button',
          {
            role: 'tab',
            class: S.tab === t.id ? 'on' : '',
            'aria-selected': S.tab === t.id ? 'true' : 'false',
            onClick: () => {
              if (S.tab === t.id) return;
              S.tab = t.id;
              store('projectTab', t.id);
              renderTabsBar();
              renderTab();
            },
          },
          t.label,
        ),
      ),
    );
  }

  function renderTab() {
    const build = { script: buildScriptTab, style: buildStyleTab, voice: buildVoiceTab, youtube: buildYoutubeTab }[S.tab];
    tabApi = build();
    tabBody.replaceChildren(tabApi.el);
  }

  // ---------- Manus
  function buildScriptTab() {
    const p = S.project;
    if (scriptJobActive()) {
      S.renderedSig = 'pending';
      const box = h('div', { class: 'empty-state' });
      // Lange manus: viser kapittelplanen og hvor langt skrivingen har kommet.
      const upd = () => {
        const d = S.project.scriptDraft;
        const L = getLength(S.project.length);
        if (d?.outline?.chapters?.length) {
          const n = d.outline.chapters.length;
          const done = d.chapters?.length || 0;
          box.replaceChildren(
            h('div', { class: 'big' }, '✍️'),
            h('p', null, h('b', null, d.outline.title || 'Manuset skrives')),
            h(
              'p',
              { class: 'dim small' },
              `${L.long ? 'Skrives kapittel for kapittel' : `Skrives i ${n} avsnitt`} – ${done} av ${n} er ferdige. Det som er skrevet, lagres underveis.`,
            ),
            h(
              'ol',
              { class: 'draft-chapters' },
              ...d.outline.chapters.map((c, i) => h('li', { class: i < done ? 'done' : i === done ? 'cur' : '' }, c.title)),
            ),
          );
        } else {
          box.replaceChildren(
            h('div', { class: 'big' }, '✍️'),
            h('p', null, L.long ? 'Lager kapittelplanen …' : 'Manuset skrives nå …'),
            h(
              'p',
              { class: 'dim small' },
              L.long
                ? `En video på ${L.label} skrives i ${L.chapters} kapitler, ett om gangen. Med gratis AI tar det ca. ${Math.round((scriptCalls(L) * 50) / 60)} minutter.`
                : L.words > 300
                  ? 'Det tar vanligvis 1–4 minutter (gratis AI skriver lengre manus i flere deler). Du kan redigere alt når det er klart.'
                  : 'Det tar vanligvis 10–60 sekunder. Du kan redigere alt når det er klart.',
            ),
          );
        }
      };
      upd();
      return { el: box, refresh: upd };
    }
    if (!p.script?.scenes?.length) {
      S.renderedSig = '';
      return {
        el: h('div', { class: 'empty-state' }, h('div', { class: 'big' }, '📝'), h('p', null, 'Ingen manus ennå.'), h('button', { class: 'btn primary', onClick: () => runScript() }, '✍️ Lag manus')),
      };
    }
    S.renderedSig = sig();
    const cards = new Map();
    const groupOf = new Map(); // scene-id -> <details> (kapittel)
    const list = h('div');
    const scenes = p.script.scenes;
    const groups = sceneGroups(scenes);
    if (!groups) {
      scenes.forEach((s, i) => {
        const c = sceneCard(s, i, scenes.length);
        cards.set(s.id, c);
        list.append(c.el);
      });
    } else {
      // Lange manus: ett sammenleggbart felt per kapittel. Scenene bygges først når kapitlet åpnes.
      if (!S.openGroups) S.openGroups = new Set([groups[0].key]);
      let chapNo = 0;
      for (const g of groups) {
        const sc = scenes.slice(g.start, g.end);
        const words = sc.reduce((a, x) => a + wordCount(x.narration), 0);
        const no = g.chapter ? ++chapNo : 0;
        const titleEl = h('span', { class: 'chap-title' }, g.title || '(uten tittel)');
        const det = h(
          'details',
          { class: 'chap', dataset: { key: g.key } },
          h(
            'summary',
            null,
            g.chapter ? h('span', { class: 'chap-no' }, `Kapittel ${no}`) : null,
            titleEl,
            h('span', { class: 'chap-meta' }, `${sc.length} ${sc.length === 1 ? 'scene' : 'scener'} · ca. ${fmtDuration(words / 2.5)}`),
          ),
        );
        const body = h('div', { class: 'chap-body' });
        det.append(body);
        sc.forEach((x) => groupOf.set(x.id, det));
        let built = false;
        const build = () => {
          if (built) return;
          built = true;
          if (g.chapter) {
            const tIn = h('input', { type: 'text', value: g.title, maxlength: 80, 'aria-label': `Tittel på kapittel ${no}` });
            tIn.addEventListener('input', () => {
              const first = S.project.script.scenes.find((x) => x.id === g.key);
              if (!first) return;
              first.chapter = tIn.value;
              titleEl.textContent = tIn.value || '(uten tittel)';
              markDirty('script');
            });
            body.append(
              h(
                'label',
                { class: 'field chap-edit' },
                'Kapitteltittel – vises i videoen og som kapittel på YouTube (tøm feltet for å slå kapitlet sammen med forrige)',
                tIn,
              ),
            );
          }
          sc.forEach((x, k) => {
            const c = sceneCard(x, g.start + k, scenes.length);
            cards.set(x.id, c);
            body.append(c.el);
          });
        };
        if (S.openGroups.has(g.key)) {
          det.open = true;
          build();
        }
        det.addEventListener('toggle', () => {
          if (det.open) {
            S.openGroups.add(g.key);
            build();
          } else S.openGroups.delete(g.key);
        });
        list.append(det);
      }
    }

    const titleIn = h('input', { type: 'text', value: p.script.title || '', maxlength: 100, 'aria-label': 'Tittel' });
    titleIn.addEventListener('input', () => {
      S.project.script.title = titleIn.value;
      markDirty('script');
    });
    const ideaIn = h('textarea', { rows: 2, maxlength: 1000 });
    ideaIn.value = p.idea || '';
    ideaIn.addEventListener('input', () => {
      S.project.idea = ideaIn.value;
      markDirty('idea');
    });
    const extraIn = h('textarea', { rows: 2, maxlength: 1000, placeholder: 'Ekstra ønsker til manuset (valgfritt)' });
    extraIn.value = p.extra || '';
    extraIn.addEventListener('input', () => {
      S.project.extra = extraIn.value;
      markDirty('idea');
    });
    const totals = h('span', { class: 'dim small' });
    const updTotals = () => {
      const words = S.project.script.scenes.reduce((a, s) => a + wordCount(s.narration), 0);
      totals.textContent = `${S.project.script.scenes.length} scener · ${words} ord · ca. ${fmtDuration(words / 2.5)} tale`;
    };
    updTotals();

    const el = h(
      'div',
      null,
      h('label', { class: 'field' }, 'Tittel (vises i starten av videoen og på YouTube)', titleIn),
      h(
        'details',
        { class: 'mt-s' },
        h('summary', { class: 'muted small', style: { cursor: 'pointer' } }, 'Idé og ønsker (brukes hvis du lager nytt manus)'),
        h('div', { class: 'stack mt-s' }, ideaIn, extraIn, h('div', null, h('button', { class: 'btn sm', disabled: isRunning(), onClick: rewriteScript }, '✍️ Skriv hele manuset på nytt'))),
      ),
      h('div', { class: 'row between mt', style: { marginBottom: '10px' } }, h('b', null, 'Scener'), totals),
      list,
      h('button', { class: 'add-scene', onClick: () => addScene(null) }, '＋ Legg til scene'),
      h(
        'p',
        { class: 'dim small' },
        'Tips: klikk på et bilde for å spille av fra den scenen. Endringer lagres automatisk – trykk «Oppdater forhåndsvisning» for å høre og se dem.',
      ),
    );
    return {
      el,
      refresh() {
        for (const c of cards.values()) c.refresh();
        updTotals();
      },
      highlight(sid, playing) {
        for (const [k, c] of cards) c.el.classList.toggle('playing', k === sid);
        const g = groupOf.get(sid);
        for (const d of new Set(groupOf.values())) d.classList.toggle('playing', d === g);
        const c = cards.get(sid);
        const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
        if (!playing || typing) return;
        if (c && (!g || g.open)) c.el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        else if (g) g.querySelector('summary')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      },
      updTotals,
    };
  }

  function sceneCard(scene, i, n) {
    const sid = scene.id;
    const get = () => S.project.script?.scenes?.find((x) => x.id === sid);
    const img = h('img', { alt: `Bilde til scene ${i + 1}`, loading: 'lazy' });
    const ph = h('div', { class: 'ph' });
    const prov = h('span', { class: 'prov' });
    const thumb = h('div', { class: 'thumb', title: 'Spill av fra denne scenen', style: { cursor: 'pointer' }, onClick: () => playScene(sid) }, img, ph, h('span', { class: 'no' }, String(i + 1)), prov);

    const narr = h('textarea', { class: 'narr', rows: 2, 'aria-label': `Fortellertekst, scene ${i + 1}`, placeholder: 'Hva skal stemmen si i denne scenen?' });
    narr.value = scene.narration || '';
    const wc = h('span', { class: 'wc' });
    const updWc = () => {
      const w = wordCount(narr.value);
      wc.textContent = `${w} ord · ca. ${Math.max(1, Math.round(w / 2.5))} s`;
    };
    updWc();
    narr.addEventListener('input', () => {
      const s = get();
      if (!s) return;
      s.narration = narr.value;
      updWc();
      tabApi?.updTotals?.();
      markDirty('script');
    });
    autosize(narr);

    const toon = isToon();
    const promptIn = h('input', {
      type: 'text',
      value: scene.imagePrompt || '',
      maxlength: 800,
      placeholder: toon ? 'Bakgrunn (sted, uten personer – engelsk)' : 'Bildebeskrivelse (engelsk gir best resultat)',
      title: toon ? 'Hvor scenen foregår – bare stedet. Figurene tegnes foran bakgrunnen.' : 'Hva bildet skal vise',
    });
    promptIn.addEventListener('input', () => {
      const s = get();
      if (!s) return;
      s.imagePrompt = promptIn.value;
      markDirty('script');
    });
    const ostIn = h('input', { type: 'text', value: scene.onScreenText || '', maxlength: 60, placeholder: 'Tekst på skjermen', title: 'Kort tekst som vises stort i bildet (valgfritt)' });
    ostIn.addEventListener('input', () => {
      const s = get();
      if (!s) return;
      s.onScreenText = ostIn.value;
      markDirty('script');
    });
    const mot = select(
      MOTIONS,
      scene.motion || '',
      (v) => {
        const s = get();
        if (!s) return;
        if (v) s.motion = v;
        else delete s.motion;
        markDirty('script');
      },
      { title: 'Kamerabevegelse' },
    );

    // Tegnefilm: hvem som er med, humør og handling (tomt = automatisk).
    const poly = isPoly();
    const stageRow = poly
      ? stagePicker3d({
          scene,
          cast: cast3dOf(S.project.script, S.project.categoryId),
          auto: () => stage3dOf(sid),
          narration: () => get()?.narration || '',
          onHold: (v) => {
            const s = get();
            if (!s) return;
            if (v) s.hold = v;
            else delete s.hold;
            markDirty('script');
          },
          onChange: (v) => {
            const s = get();
            if (!s) return;
            if (v) s.stage3d = v;
            else delete s.stage3d;
            stages3d = null;
            markDirty('script');
            previewCartoon();
            refresh();
          },
        }).el
      : toon
      ? stagePicker({
          cast: castOf(S.project.script, S.project.categoryId),
          stage: scene.stage || null,
          onChange: (v) => {
            const s = get();
            if (!s) return;
            if (v) s.stage = v;
            else delete s.stage;
            markDirty('script');
            previewCartoon();
          },
        })
      : null;
    // Musikken i denne scenen (tomt = appen leser historien og velger).
    const musicSel = h('label', { class: 'row small muted', style: { gap: '8px' } }, '🎵 Musikk', select(
      [{ id: '', label: 'Auto – følger historien' }, ...(meta.cues || []).map((c) => ({ id: c.id, label: c.label }))],
      scene.music || '',
      (v) => {
        const s = get();
        if (!s) return;
        if (v) s.music = v;
        else delete s.music;
        markDirty('script');
      },
    ));
    // Stemningslyd: bakgrunnslyd og lydeffekter (bare når lyd-AI-en er installert på maskinen).
    const soundRow = S.caps?.sound
      ? soundEditor({
          sound: scene.sound,
          narration: () => get()?.narration || '',
          onChange: (v) => {
            const s = get();
            if (!s) return;
            s.sound = v;
            markDirty('script');
            // Tegnefilm: bakgrunnslyden og effektene styrer også livet i bakgrunnen.
            if (toon) {
              lifeRow?.refresh();
              previewCartoon();
            }
          },
        })
      : null;
    // Tegnefilm: hva som beveger seg i bakgrunnen (skyer, fugler, regn, trafikk …).
    const lifeRow =
      toon && S.project.style?.life !== false
        ? lifeEditor({
            life: scene.life,
            auto: () => {
              const s = get();
              return deriveLife(s?.sound?.ambience, s?.imagePrompt).types;
            },
            onChange: (v) => {
              const s = get();
              if (!s) return;
              if (v) s.life = v;
              else delete s.life;
              markDirty('script');
              previewCartoon();
            },
          })
        : null;
    // Fortelling: replikker med hver sin figur i stedet for ett tekstfelt.
    const dialogBox = h('div');
    const renderDialog = () => {
      const s = get() || scene;
      const on = poly && Boolean(s.dialogue?.length);
      narr.style.display = on ? 'none' : '';
      dialogBox.replaceChildren();
      if (!poly) return;
      dialogBox.append(
        dialogueEditor({
          scene: s,
          cast: cast3dOf(S.project.script, S.project.categoryId),
          onChange: (lines, structure) => {
            const x = get();
            if (!x) return;
            if (lines) {
              x.dialogue = lines;
              x.narration = lines.map((l) => l.text.trim()).filter(Boolean).join(' ');
            } else delete x.dialogue;
            narr.value = x.narration;
            updWc();
            tabApi?.updTotals?.();
            markDirty('script');
            if (structure) renderDialog();
          },
        }).el,
      );
    };
    renderDialog();
    const flags = h('span', { class: 'flag' });
    const regenBtn = h(
      'button',
      { class: 'btn sm', title: toon ? 'Lag en ny bakgrunn for denne scenen' : 'Lag et nytt bilde for denne scenen', onClick: () => regenImage(sid) },
      toon ? '🎨 Ny bakgrunn' : '🎨 Nytt bilde',
    );
    const tools = h(
      'div',
      { class: 'tools' },
      h('button', { class: 'btn sm', title: 'Spill av scenen', onClick: () => playScene(sid) }, '▶'),
      poly ? null : regenBtn,
      h('button', { class: 'btn sm icon', title: 'Flytt opp', disabled: i === 0, onClick: () => moveScene(sid, -1) }, '↑'),
      h('button', { class: 'btn sm icon', title: 'Flytt ned', disabled: i === n - 1, onClick: () => moveScene(sid, 1) }, '↓'),
      h('button', { class: 'btn sm icon', title: 'Ny scene under denne', onClick: () => addScene(sid) }, '＋'),
      h('button', { class: 'btn sm icon danger', title: 'Slett scenen', onClick: () => deleteScene(sid) }, '🗑'),
      flags,
      wc,
    );
    const el = h(
      'div',
      { class: `scene ${portrait() ? 'portrait-s' : ''}`, dataset: { sid } },
      thumb,
      // Tegnefilm har automatisk kamera (helbilde/nærbilde), så kamerabevegelse velges ikke der.
      h('div', null, narr, dialogBox, h('div', { class: `sub ${poly ? 'poly' : toon ? 'toon' : ''}` }, poly ? null : promptIn, ostIn, toon || poly ? null : mot), stageRow, musicSel, soundRow, lifeRow?.el, tools),
    );

    const refresh = () => {
      const a = S.project.assets?.scenes?.[sid];
      const busy = isRunning() && S.regenScene === sid;
      if (poly) {
        // 3D: et lite bilde av tingen som dukker opp i scenen.
        img.style.display = 'none';
        prov.style.display = 'none';
        const st = stage3dOf(sid);
        const first = st?.show?.[0];
        ph.style.background = '';
        ph.replaceChildren(h('div', { class: 'thumb-3d' }, first ? thingCanvas(first.thing, first.custom || null, 72) : '🧊'));
        flags.textContent = S.stale?.voiceIds?.includes(sid) && a?.audio ? 'Ved oppdatering: 🎙 ny stemme' : '';
        return;
      }
      if (a?.image) {
        const src = fileUrl(S.project.id, a.image);
        if (img.getAttribute('src') !== src) img.src = src;
        img.style.display = '';
      } else {
        img.removeAttribute('src');
        img.style.display = 'none';
      }
      if (busy) {
        ph.replaceChildren(h('span', { class: 'spinner' }));
        ph.style.background = 'rgba(0,0,0,.55)';
      } else if (!a?.image) {
        ph.replaceChildren(isRunning() ? 'Bildet lages …' : 'Bildet lages ved oppdatering');
        ph.style.background = '';
      } else {
        ph.replaceChildren();
        ph.style.background = '';
      }
      prov.textContent = a?.imageProvider ? PROVIDER_LABEL[a.imageProvider] || a.imageProvider : '';
      prov.style.display = a?.imageProvider ? '' : 'none';
      const f = [];
      if (S.stale?.voiceIds?.includes(sid) && a?.audio) f.push('🎙 ny stemme');
      if (S.stale?.imageIds?.includes(sid) && a?.image) f.push('🖼 nytt bilde');
      flags.textContent = f.length ? `Ved oppdatering: ${f.join(' + ')}` : '';
      regenBtn.disabled = isRunning();
    };
    refresh();
    return { el, refresh, focus: () => narr.focus() };
  }

  /** Tegnefilm: vis endrede figurer, regi og liv i bakgrunnen i forhåndsvisningen med en gang. */
  function previewCartoon() {
    const tl = S.project.timeline;
    if (!(tl?.cartoon || tl?.poly) || !S.project.script) return;
    const byId = new Map(S.project.script.scenes.map((x) => [x.id, x]));
    if (tl.poly) {
      player.setCartoon({ cast: cast3dOf(S.project.script, S.project.categoryId), stages: tl.scenes.map((ts) => byId.get(ts.id)?.stage3d || null) });
      return;
    }
    player.setCartoon({
      cast: castOf(S.project.script, S.project.categoryId),
      stages: tl.scenes.map((ts) => byId.get(ts.id)?.stage || null),
      life: tl.scenes.map((ts) => sceneLife(byId.get(ts.id), ts, S.project.style)),
    });
  }

  function playScene(sid) {
    const idx = S.project.timeline?.scenes?.findIndex((x) => x.id === sid) ?? -1;
    if (idx < 0 || !player.renderer) {
      toast('Denne scenen er ikke med i forhåndsvisningen ennå – trykk «Oppdater forhåndsvisning».');
      return;
    }
    player.playScene(idx);
  }

  function moveScene(sid, dir) {
    const arr = S.project.script.scenes;
    const i = arr.findIndex((x) => x.id === sid);
    const j = i + dir;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    markDirty('script');
    renderTab();
  }

  function addScene(afterSid) {
    const arr = S.project.script.scenes;
    const i = afterSid ? arr.findIndex((x) => x.id === afterSid) : arr.length - 1;
    const ns = { id: randomSceneId(), narration: '', imagePrompt: '', onScreenText: '' };
    arr.splice(i + 1, 0, ns);
    // Sørg for at kapitlet den nye scenen havner i, er åpent.
    const g = (sceneGroups(arr) || []).find((x) => i + 1 >= x.start && i + 1 < x.end);
    if (g && S.openGroups) S.openGroups.add(g.key);
    markDirty('script');
    renderTab();
    const card = tabBody.querySelector(`[data-sid="${ns.id}"] textarea`);
    if (card) {
      card.focus();
      card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }

  function deleteScene(sid) {
    const arr = S.project.script.scenes;
    if (arr.length <= 1) {
      toast('Videoen må ha minst én scene.', 'err');
      return;
    }
    const i = arr.findIndex((x) => x.id === sid);
    if (i < 0) return;
    if (arr[i].narration.trim() && !confirmBox(`Slette scene ${i + 1}?`)) return;
    // Starter scenen et kapittel, flyttes kapitlet til neste scene.
    const next = arr[i + 1];
    if (arr[i].chapter && next && !next.chapter) {
      next.chapter = arr[i].chapter;
      if (S.openGroups?.has(arr[i].id)) S.openGroups.add(next.id);
    }
    arr.splice(i, 1);
    markDirty('script');
    renderTab();
  }

  function regenImage(sid) {
    runJob(`/api/projects/${id}/scenes/${sid}/image`, { regenScene: sid });
  }

  function rewriteScript() {
    if (!confirmBox('Skrive hele manuset på nytt? Teksten du har nå blir erstattet.')) return;
    runScript({ fresh: true });
  }

  /**
   * Lange manus vises i grupper: ett kapittel per gruppe, eller grupper på 25 scener hvis manuset
   * ikke har kapitler. Korte manus (under 40 scener uten kapitler) vises som én liste (null).
   */
  function sceneGroups(scenes) {
    const hasChapters = scenes.some((x) => x.chapter);
    if (!hasChapters && scenes.length <= 40) return null;
    const groups = [];
    if (hasChapters) {
      scenes.forEach((x, i) => {
        if (i === 0 || x.chapter) groups.push({ key: x.id, title: x.chapter || 'Innledning', chapter: Boolean(x.chapter), start: i, end: i + 1 });
        else groups[groups.length - 1].end = i + 1;
      });
    } else {
      for (let i = 0; i < scenes.length; i += 25) {
        const end = Math.min(scenes.length, i + 25);
        groups.push({ key: `b${i}`, title: `Scene ${i + 1}–${end}`, chapter: false, start: i, end });
      }
    }
    return groups;
  }

  // ---------- Stil
  function buildStyleTab() {
    const p = S.project;
    const st = p.style || (p.style = {});
    const cat = getCategory(p.categoryId);
    const upd = (k, v) => {
      st[k] = v;
      player.setStyle(st);
      markDirty('style');
    };
    const themes = h('div', { class: 'themes' });
    const renderThemes = () => {
      const catTheme = meta.themes.find((t) => t.id === cat.theme);
      const list = [{ id: null, label: `Standard: ${catTheme?.label || cat.theme}`, accent: catTheme?.accent || '#888' }, ...meta.themes];
      clear(themes).append(
        ...list.map((t) =>
          h(
            'button',
            {
              type: 'button',
              class: `theme-btn ${(st.themeId || null) === t.id ? 'on' : ''}`,
              onClick: () => {
                upd('themeId', t.id);
                renderThemes();
              },
            },
            h('i', { style: { background: t.accent } }),
            t.label,
          ),
        ),
      );
    };
    renderThemes();

    const accentIn = h('input', { type: 'color', value: st.accent || meta.themes.find((t) => t.id === (st.themeId || cat.theme))?.accent || '#facc15' });
    const accentChk = h('input', { type: 'checkbox', checked: Boolean(st.accent) });
    const syncAccent = () => upd('accent', accentChk.checked ? accentIn.value : null);
    accentChk.addEventListener('change', syncAccent);
    accentIn.addEventListener('input', () => {
      accentChk.checked = true;
      syncAccent();
    });

    const posSeg = seg(
      [
        { id: 'auto', label: 'Auto' },
        { id: 'top', label: 'Topp' },
        { id: 'middle', label: 'Midten' },
        { id: 'bottom', label: 'Bunn' },
      ],
      st.captionPos || 'auto',
      (v) => upd('captionPos', v),
    );
    const wmIn = h('input', { type: 'text', value: st.watermark || '', maxlength: 40, placeholder: 'F.eks. @minkanal' });
    wmIn.addEventListener('input', () => upd('watermark', wmIn.value));
    const pct = (v) => `${Math.round(v * 100)} %`;
    // Status for dybdekartene (3D-effekten): forgrunn og bakgrunn glir hver for seg når kameraet beveger seg.
    const depthHint = () => {
      const sc = p.timeline?.scenes || [];
      const n = sc.filter((s) => s.image).length;
      const have = sc.filter((s) => s.image && s.depth).length;
      const what = isToon() ? ['bakgrunnene', 'bakgrunner'] : ['bildene', 'bilder'];
      const text =
        n && have === n
          ? `Dybdekart er klare for alle ${n} ${what[0]}: forgrunn og bakgrunn glir hver for seg, som med et ekte kamera.`
          : have
            ? `Dybdekart finnes for ${have} av ${n} ${what[1]}. Resten lages med skjermkortet når du trykker «Oppdater forhåndsvisning».`
            : 'Krever lokal GPU: dybdekart lages automatisk med skjermkortet (et øyeblikk per bilde) når du trykker «Oppdater forhåndsvisning» eller lager videoen.';
      return h('div', { class: 'dim small' }, text);
    };
    const thumbSel = select(
      (p.script?.scenes || []).map((s, i) => ({ id: String(i), label: `Scene ${i + 1}: ${s.narration.slice(0, 40)}…` })),
      String(st.thumbScene || 0),
      (v) => {
        st.thumbScene = Number(v);
        markDirty('style');
      },
    );
    const imgSel = select(
      [
        { id: 'auto', label: 'Automatisk (fra Innstillinger)' },
        { id: 'local', label: 'Lokal GPU' },
        { id: 'pollinations', label: 'Gratis nett-AI' },
        { id: 'procedural', label: 'Generert kunst (offline)' },
      ],
      p.imageProvider || 'auto',
      (v) => {
        S.project.imageProvider = v;
        markDirty('imageProvider');
      },
    );

    // Animasjonsstil (bilder med dybde eller tegnefilm) og figurene i tegnefilm-modus.
    const toon = isToon();
    const poly = isPoly();
    const animSeg = seg(
      [
        { id: 'lowpoly', label: '🧊 3D-verden (low-poly)' },
        { id: 'images', label: '🖼️ Bilder med 3D-dybde' },
        { id: 'cartoon', label: '✏️ Tegnefilm med snakkende figur' },
      ],
      poly ? 'lowpoly' : toon ? 'cartoon' : 'images',
      (v) => {
        if (v === (S.project.animation || 'images')) return;
        S.project.animation = v;
        markDirty('animation');
        renderTab();
        renderHead();
        toast(
          v === 'lowpoly'
            ? '3D-verden valgt. Trykk «Oppdater forhåndsvisning». Tips: skriv manuset på nytt, så AI-en velger steder, ting og effekter som passer til historien.'
            : v === 'cartoon'
            ? 'Tegnefilm valgt. Trykk «Oppdater forhåndsvisning» for å lage tegnede bakgrunner og munnbevegelser. Tips: skriv manuset på nytt for å få figurer og regi laget av AI-en.'
            : 'Bilder med 3D-dybde valgt. Trykk «Oppdater forhåndsvisning» for å lage nye bilder.',
          'ok',
          8000,
        );
      },
    );
    const animCard = h(
      'div',
      { class: 'card stack' },
      h('h3', { style: { margin: 0 } }, '🎬 Animasjonsstil'),
      animSeg.el,
      h(
        'div',
        { class: 'dim small' },
        poly
          ? 'Alt er ekte 3D og beveger seg: figuren, stedet og tingene det snakkes om. De dukker opp, snurrer, deles eller eksploderer på ordet. Ingen bilder trengs, så skjermkortet får fri. Velg sted, ting og effekter på hver scene i Manus-fanen.'
          : toon
          ? 'Tegnede figurer snakker og beveger seg (24 bilder i sekundet) foran enkle tegnede bakgrunner. Munnen følger stemmen. Velg hvem som er med og hva de gjør i hver scene i Manus-fanen.'
          : 'Et AI-bilde per scene med rolig kamerabevegelse, partikler og dybdeeffekt.',
      ),
    );
    const tellCard = poly
      ? h(
          'div',
          { class: 'card stack' },
          h('h3', { style: { margin: 0 } }, '🎭 Hvordan historien fortelles'),
          seg([{ id: 'host', label: '🎙️ Programleder forteller' }, { id: 'story', label: '🎭 Figurene snakker sammen' }], p.storytelling || 'host', (v) => {
            S.project.storytelling = v;
            markDirty('storytelling');
            toast('Lagret. Skriv manuset på nytt for å få det skrevet slik, eller gjør om scenene til replikker selv i Manus-fanen.', 'ok', 7000);
          }).el,
          h('div', { class: 'dim small' }, 'Gjelder neste gang manuset skrives. I Manus-fanen kan du når som helst gjøre en scene om til replikker og velge hvem som sier hva.'),
        )
      : null;
    const castCard = poly
      ? h(
          'div',
          { class: 'card stack' },
          h('h3', { style: { margin: 0 } }, '🦊 Figurer'),
          h('div', { class: 'dim small' }, 'Kostymet kler figuren ut som det videoen handler om – hodet er alltid figurens eget. I en historie har hver figur sin egen stemme. Utseendet vises i forhåndsvisningen med en gang; nye stemmer leses inn når du trykker «Oppdater forhåndsvisning».'),
          castEditor3d({
            cast: cast3dOf(p.script, p.categoryId),
            voices: () => castVoices(cast3dOf(S.project.script, S.project.categoryId), S.project.voice?.id),
            onChange: (cast) => {
              if (!S.project.script) return;
              S.project.script.cast3d = cast;
              markDirty('script');
              previewCartoon();
            },
          }).el,
          h('label', { class: 'field' }, 'Størrelse på pikslene', select([{ id: 'sharp', label: 'Svært små (mest detaljer, tregest)' }, { id: 'fine', label: 'Små' }, { id: 'normal', label: 'Middels' }, { id: 'retro', label: 'Store (som gamle spill)' }], st.pixels || 'fine', (v) => upd('pixels', v))),
          h('div', { class: 'dim small' }, 'Pikselstørrelsen vises når du trykker «Oppdater forhåndsvisning».'),
        )
      : toon
      ? h(
          'div',
          { class: 'card stack' },
          h('h3', { style: { margin: 0 } }, '🧑‍🎨 Figurer'),
          h('div', { class: 'dim small' }, 'Fortelleren er med i de fleste scenene. Figurene i historien er med der manuset (eller du) velger det. Endringer vises i forhåndsvisningen med en gang.'),
          castEditor({
            cast: castOf(p.script, p.categoryId),
            onChange: (cast) => {
              if (!S.project.script) return;
              S.project.script.cast = cast;
              markDirty('script');
              previewCartoon();
            },
          }).el,
        )
      : null;

    const el = h(
      'div',
      { class: 'stack' },
      animCard,
      tellCard,
      castCard,
      h('div', { class: 'card' }, h('h3', null, '🎨 Fargetema og effekter'), themes),
      h(
        'div',
        { class: 'card stack' },
        h('h3', { style: { margin: 0 } }, '💬 Undertekster'),
        captionPicker(st.captionStyle || 'pop', (v) => upd('captionStyle', v)),
        h('div', { class: 'row' }, h('span', { class: 'small muted' }, 'Plassering:'), posSeg.el),
        h('label', { class: 'check' }, accentChk, h('span', null, 'Egen uthevingsfarge'), accentIn),
      ),
      poly ? null : h(
        'div',
        { class: 'card stack' },
        h('h3', { style: { margin: 0 } }, '✨ Effekter'),
        // Tegnefilm har eget kamera og rene farger: kamerabevegelse og filmkorn gjelder bare bilder.
        // Dybden er svakere i tegnefilm-bakgrunnene (nære ting glir litt mer enn fjerne når kameraet kjører inn).
        toon ? null : slider({ label: 'Kamerabevegelse', min: 0, max: 2, step: 0.1, value: st.motion ?? 1, format: pct, onInput: (v) => upd('motion', v) }),
        slider({ label: toon ? 'Dybde i bakgrunnen (3D-effekt)' : 'Dybde (3D-effekt)', min: 0, max: 2, step: 0.1, value: st.depth ?? 1, format: (v) => (v > 0 ? pct(v) : 'Av'), onInput: (v) => upd('depth', v) }),
        depthHint(),
        toon
          ? checkbox('Liv i bakgrunnen: skyer, fugler, regn, snø, røyk, trafikk og lyn – i takt med lydeffektene', st.life !== false, (v) => {
              upd('life', v);
              previewCartoon();
            })
          : null,
        slider({ label: 'Partikler', min: 0, max: 2, step: 0.1, value: st.particles ?? 1, format: pct, onInput: (v) => upd('particles', v) }),
        toon ? null : slider({ label: 'Filmkorn', min: 0, max: 2, step: 0.1, value: st.grain ?? 1, format: pct, onInput: (v) => upd('grain', v) }),
      ),
      h(
        'div',
        { class: 'card stack' },
        h('h3', { style: { margin: 0 } }, '🎬 Start og slutt'),
        checkbox(p.format === 'shorts' ? 'Tittelbanner øverst' : 'Tittel i starten', st.titleCard !== false, (v) => upd('titleCard', v)),
        checkbox('«Abonner»-avslutning', st.outro !== false, (v) => upd('outro', v)),
        checkbox('Fremdriftslinje nederst', Boolean(st.progressBar), (v) => upd('progressBar', v)),
        h('label', { class: 'field' }, 'Kanalnavn / vannmerke', wmIn),
        h('div', { class: 'dim small' }, 'Tittel og avslutning endrer lengden på videoen – trykk «Oppdater forhåndsvisning» etterpå.'),
      ),
      h(
        'div',
        { class: 'card stack' },
        h('h3', { style: { margin: 0 } }, poly ? '🖼️ Miniatyrbilde' : toon ? '🖼️ Bakgrunner' : '🖼️ Bilder'),
        poly ? null : h('label', { class: 'field' }, toon ? 'Bildekilde for nye bakgrunner' : 'Bildekilde for nye bilder', imgSel),
        h('label', { class: 'field' }, poly ? 'Scene i miniatyrbildet' : 'Bakgrunn i miniatyrbildet', thumbSel),
        poly ? null : h('div', { class: 'dim small' }, 'Bruk «🎨 Nytt bilde» på en scene i Manus-fanen for å lage et bilde på nytt.'),
      ),
    );
    return { el };
  }

  // ---------- Stemme og musikk
  function buildVoiceTab() {
    const p = S.project;
    const st = p.style || (p.style = {});
    const vp = voicePicker({
      lang: p.language,
      value: p.voice?.id,
      star: true,
      getRate: () => p.voice?.rate || 0,
      onChange: (v) => {
        S.project.voice.id = v;
        markDirty('voice');
      },
    });
    const sign = (v, unit) => `${v > 0 ? '+' : ''}${v} ${unit}`;
    const moodSel = select(
      [{ id: 'auto', label: '🎬 Følger historien (anbefalt)' }, ...meta.moods.map((m) => ({ id: m.id, label: `Hele videoen: ${m.label}` }))],
      st.musicAuto === false ? st.musicMood || getCategory(p.categoryId).music : 'auto',
      (v) => {
        st.musicAuto = v === 'auto';
        if (v !== 'auto') st.musicMood = v;
        markDirty('style');
      },
    );
    const el = h(
      'div',
      { class: 'stack' },
      h(
        'div',
        { class: 'card stack' },
        h('h3', { style: { margin: 0 } }, p.storytelling === 'story' ? '🎙️ Fortellerstemmen' : '🎙️ Hovedstemmen'),
        h('div', { class: 'small muted' }, 'De naturlige stemmene kjører gratis på din egen PC (modellen på ca. 350 MB lastes ned første gang). Trykk ▶ for å høre, og ☆ for å bruke stemmen i alle nye videoer. Stemmene til de andre figurene velger du i Stil-fanen.'),
        vp.el,
        slider({
          label: 'Tempo',
          min: -30,
          max: 30,
          step: 1,
          value: p.voice?.rate || 0,
          format: (v) => sign(v, '%'),
          onInput: (v) => {
            S.project.voice.rate = v;
            markDirty('voice');
          },
        }),
        slider({
          label: 'Tonehøyde',
          min: -20,
          max: 20,
          step: 1,
          value: p.voice?.pitch || 0,
          format: (v) => sign(v, 'Hz'),
          onInput: (v) => {
            S.project.voice.pitch = v;
            markDirty('voice');
          },
        }),
      ),
      h(
        'div',
        { class: 'card stack' },
        h('h3', { style: { margin: 0 } }, '🎵 Musikk og lydeffekter'),
        checkbox('Bakgrunnsmusikk', st.music !== false, (v) => {
          st.music = v;
          markDirty('style');
        }),
        h('label', { class: 'field' }, 'Stemning', moodSel),
        slider({
          label: 'Musikkvolum',
          min: 0,
          max: 1,
          step: 0.05,
          value: st.musicVolume ?? 0.6,
          format: (v) => `${Math.round(v * 100)} %`,
          onInput: (v) => {
            st.musicVolume = v;
            markDirty('style');
          },
        }),
        checkbox('Lydeffekter ved sceneskift', st.sfx !== false, (v) => {
          st.sfx = v;
          markDirty('style');
        }),
        h('div', { class: 'dim small' }, 'Musikken skrives på nytt for hver video og spilles med ekte innspilte instrumenter. Den følger historien: spenning før det smeller, slag som treffer hendelsene, stillhet og sorg etterpå. Opptakene er frigitt (CC0), så musikken er trygg på YouTube. Vil du styre en scene selv, velger du musikk på scenen i Manus.'),
      ),
      h(
        'div',
        { class: 'card stack' },
        h('h3', { style: { margin: 0 } }, '🔊 Stemningslyd'),
        checkbox('Bakgrunnslyd og lydeffekter som passer til scenene', st.ambience !== false, (v) => {
          st.ambience = v;
          markDirty('style');
        }),
        slider({
          label: 'Volum',
          min: 0,
          max: 2,
          step: 0.05,
          value: st.ambienceVolume ?? 1,
          format: (v) => `${Math.round(v * 100)} %`,
          onInput: (v) => {
            st.ambienceVolume = v;
            markDirty('style');
          },
        }),
        h(
          'div',
          { class: 'dim small' },
          S.caps?.sound
            ? 'AI-en velger lyden av stedet (trafikk, vind, folkemengde …) og korte lydeffekter som starter på riktig ord. Lydene lages på skjermkortet ditt og dempes når stemmen snakker. Du kan endre dem under 🔊 Lyd på hver scene i Manus.'
            : 'Krever lyd-AI-en på skjermkortet: kjør install-gpu.bat på nytt for å installere den (ca. 11 GB).',
        ),
      ),
      h('div', { class: 'dim small' }, 'Endringer i stemme og musikk høres etter «Oppdater forhåndsvisning» – bare det som er endret lages på nytt.'),
    );
    return { el };
  }

  // ---------- YouTube
  function buildYoutubeTab() {
    const p = S.project;
    if (!p.script) {
      return { el: h('div', { class: 'empty-state' }, h('p', null, 'YouTube-tekstene lages sammen med manuset.')) };
    }
    const sc = p.script;
    const counter = (val, max) => h('span', { class: `tiny ${val > max ? '' : 'dim'}`, style: val > max ? { color: '#fca5a5' } : null }, `${val}/${max}`);
    const field = (label, input, getLen, max, copyVal) => {
      const cnt = h('span');
      const upd = () => cnt.replaceChildren(counter(getLen(), max));
      input.addEventListener('input', upd);
      upd();
      return h(
        'div',
        { class: 'stack', style: { gap: '6px' } },
        h('div', { class: 'row between' }, h('span', { class: 'small muted', style: { fontWeight: 600 } }, label), h('div', { class: 'row' }, cnt, h('button', { class: 'btn sm', onClick: () => copyText(copyVal()) }, '📋 Kopier'))),
        input,
      );
    };
    const titleIn = h('input', { type: 'text', value: sc.title || '', maxlength: 100 });
    titleIn.addEventListener('input', () => {
      sc.title = titleIn.value;
      markDirty('script');
    });
    const descIn = h('textarea', { rows: 6, maxlength: 5000 });
    descIn.value = sc.description || '';
    descIn.addEventListener('input', () => {
      sc.description = descIn.value;
      markDirty('script');
    });
    autosize(descIn);
    const tagsIn = h('input', { type: 'text', value: (sc.tags || []).join(', ') });
    tagsIn.addEventListener('input', () => {
      sc.tags = tagsIn.value
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      markDirty('script');
    });
    // Kapitler (lange videoer): legges automatisk nederst i beskrivelsen når den kopieres.
    const hasChapters = (sc.scenes || []).some((x) => x.chapter);
    const chapterBox = h('div');
    const refreshChapters = () => {
      if (!hasChapters) return;
      const text = chaptersText(S.project.timeline);
      chapterBox.replaceChildren(
        h(
          'div',
          { class: 'stack', style: { gap: '6px' } },
          h('span', { class: 'small muted', style: { fontWeight: 600 } }, '📑 Kapitler'),
          text
            ? h('pre', { class: 'chapters-list' }, text)
            : h('div', { class: 'help' }, 'Tidspunktene for kapitlene blir klare når forhåndsvisningen (stemme og bilder) er laget.'),
          h('div', { class: 'dim small' }, 'Kapitlene kommer automatisk med nederst når du kopierer beskrivelsen. Da lager YouTube kapitler i videoen.'),
        ),
      );
    };
    refreshChapters();
    const thumbIn = h('input', { type: 'text', value: sc.thumbnailText || '', maxlength: 60 });
    thumbIn.addEventListener('input', () => {
      sc.thumbnailText = thumbIn.value;
      markDirty('script');
    });
    const thumbBox = h('div');
    const refreshThumb = () => {
      const o = S.project.outputs || {};
      if (o.thumbnail) {
        const src = fileUrl(S.project.id, o.thumbnail, o.renderedAt);
        const cur = thumbBox.querySelector('img');
        if (!cur || cur.getAttribute('src') !== src) {
          thumbBox.replaceChildren(
            h('img', { class: 'yt-thumb', src, alt: 'Miniatyrbilde', style: p.format === 'shorts' ? { maxWidth: '260px' } : null }),
            h('div', { class: 'row mt-s' }, h('a', { class: 'btn sm', href: downloadUrl(S.project.id, 'thumbnail') }, '⬇️ Last ned miniatyrbilde')),
          );
        }
      } else {
        thumbBox.replaceChildren(h('div', { class: 'help' }, 'Miniatyrbildet (1280×720 med stor tekst) lages automatisk sammen med den ferdige videoen.'));
      }
    };
    refreshThumb();
    const el = h(
      'div',
      { class: 'stack' },
      h(
        'div',
        { class: 'card stack' },
        field('Tittel', titleIn, () => titleIn.value.length, 100, () => titleIn.value),
        field(
          'Beskrivelse',
          descIn,
          () => descriptionWithChapters(descIn.value, S.project.timeline).length,
          5000,
          () => descriptionWithChapters(descIn.value, S.project.timeline),
        ),
        chapterBox,
        field('Tagger (skill med komma)', tagsIn, () => (sc.tags || []).join(',').length, 500, () => (sc.tags || []).join(', ')),
        h('label', { class: 'field' }, 'Tekst på miniatyrbildet', thumbIn),
      ),
      h('div', { class: 'card' }, h('h3', null, '🖼️ Miniatyrbilde'), thumbBox),
      h(
        'div',
        { class: 'card' },
        h('h3', null, '📤 Slik laster du opp til YouTube'),
        h(
          'ol',
          { class: 'small muted', style: { margin: 0, paddingLeft: '18px', lineHeight: 1.7 } },
          h('li', null, 'Last ned videoen (MP4) og miniatyrbildet.'),
          h('li', null, 'Gå til ', h('a', { href: 'https://studio.youtube.com', target: '_blank', rel: 'noopener' }, 'studio.youtube.com'), ' → «Opprett» → «Last opp videoer».'),
          h('li', null, 'Lim inn tittel, beskrivelse og tagger herfra (bruk «Kopier»-knappene).'),
          h('li', null, 'Last opp miniatyrbildet. Shorts (9:16 under 3 min) blir automatisk til YouTube Shorts.'),
          h(
            'li',
            null,
            'Videoer over 15 minutter: kontoen må være bekreftet med telefonnummer (',
            h('a', { href: 'https://www.youtube.com/verify', target: '_blank', rel: 'noopener' }, 'youtube.com/verify'),
            '). Store filer tar tid å laste opp – la nettleserfanen stå åpen til opplastingen er ferdig.',
          ),
          h('li', null, 'Valgfritt: last opp .srt-filen under «Undertekster» for søkbare undertekster.'),
          h('li', null, 'Under «Endret eller syntetisk innhold»: svar ja hvis videoen viser realistiske KI-bilder av ekte personer/hendelser.'),
        ),
      ),
    );
    return {
      el,
      refresh() {
        refreshThumb();
        refreshChapters();
      },
    };
  }

  // ------------------------------------------------------------------ omvisning (første gang en video åpnes)
  function runProjectTour() {
    const b = (t) => h('b', null, t);
    startTour('project', [
      {
        el: () => [...stepper.children, ...jobBox.children],
        title: 'Her lages videoen din',
        body: [
          h('p', null, 'StoryGen jobber i tre steg: ', b('Manus → Stemme og bilder → Ferdig video'), '. Mens den jobber, ser du fremdriften her.'),
          'Du kan trygt bytte side eller lage flere videoer imens – alt lagres automatisk.',
        ],
      },
      {
        el: () => player.el,
        title: 'Forhåndsvisning',
        body: 'Her spiller du av videoen så snart stemme og bilder er klare. Klikk på bildet eller trykk mellomrom for å spille av og pause.',
      },
      {
        el: () => exportBox,
        title: 'Last ned',
        body: 'Når videoen er ferdig, laster du den ned her – sammen med miniatyrbilde, undertekster (.srt) og tittel og beskrivelse til YouTube.',
      },
      {
        el: () => tabsBar,
        title: 'Endre videoen',
        body: [
          h('p', null, b('📝 Manus'), ' – endre teksten og lag nye bilder for hver scene.'),
          h('p', null, b('🎨 Stil'), ' og ', b('🎙️ Stemme og musikk'), ' – farger, undertekster, stemme og musikk.'),
          h('p', null, b('▶️ YouTube'), ' – tittel, beskrivelse og tagger, med kopier-knapper.'),
          'Etter endringer trykker du «🔄 Oppdater forhåndsvisning», og så «🎬 Lag video på nytt».',
        ],
        done: 'Skjønner 👍',
      },
    ]);
  }

  // ------------------------------------------------------------------ hurtigtaster og opprydding
  const onKey = (e) => {
    if ((e.code !== 'Space' && e.code !== 'KeyM') || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = document.activeElement?.tagName || '';
    if (/INPUT|TEXTAREA|SELECT|BUTTON|A/.test(tag) || document.activeElement?.isContentEditable) return;
    e.preventDefault();
    if (e.code === 'KeyM') player.toggleMute();
    else player.toggle();
  };
  const onBeforeUnload = () => {
    if (!S.dirty.size) return;
    try {
      fetch(`/api/projects/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buildBody([...S.dirty])),
        keepalive: true,
      });
    } catch {
      /* ignorer */
    }
  };
  document.addEventListener('keydown', onKey);
  window.addEventListener('beforeunload', onBeforeUnload);

  renderTabsBar();
  renderAll();
  if (S.renderedSig === null) renderTab();
  if (isRunning()) schedulePoll(600);
  if (!tourSeen('project')) setTimeout(() => !S.destroyed && runProjectTour(), 700);

  return {
    unmount() {
      S.destroyed = true;
      clearTimeout(pollTimer);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('beforeunload', onBeforeUnload);
      stopPreview();
      player.destroy();
      clearTimeout(saveTimer);
      saveTimer = null;
      if (S.dirty.size) {
        const parts = [...S.dirty];
        S.dirty.clear();
        PUT(`/api/projects/${id}`, buildBody(parts)).catch((e) => toast(`Kunne ikke lagre: ${e.message}`, 'err'));
      }
    },
  };
}
