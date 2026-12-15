// StoryGen Studio – enkel ruter og felles toppmeny.
import { getMeta, GET } from './api.js';
import { h, clear } from './ui.js';
import * as createView from './views/create.js';
import * as projectView from './views/project.js';
import * as libraryView from './views/library.js';
import * as settingsView from './views/settings.js';
import * as guideView from './views/guide.js';
import { stopTour } from './tour.js';

const root = document.getElementById('app');
const routes = [
  { re: /^\/$/, view: createView, nav: 'create', title: 'Ny video' },
  { re: /^\/project\/([a-z0-9-]+)$/, view: projectView, nav: null, title: 'Prosjekt' },
  { re: /^\/library$/, view: libraryView, nav: 'library', title: 'Mine videoer' },
  { re: /^\/settings$/, view: settingsView, nav: 'settings', title: 'Innstillinger' },
  { re: /^\/veiledning$/, view: guideView, nav: 'guide', title: 'Veiledning' },
];

let current = null;
let token = 0;

export function navigate(path, { replace = false } = {}) {
  if (path === location.pathname && !replace) return;
  if (replace) history.replaceState(null, '', path);
  else history.pushState(null, '', path);
  route();
}

async function route() {
  const my = ++token;
  const path = location.pathname.replace(/\/+$/, '') || '/';
  const r = routes.find((x) => x.re.test(path));
  stopTour();
  if (current?.unmount) {
    try {
      current.unmount();
    } catch (e) {
      console.error(e);
    }
  }
  current = null;
  document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', Boolean(r) && a.dataset.nav === r.nav));
  clear(root);
  window.scrollTo(0, 0);
  if (!r) {
    root.append(
      h('div', { class: 'empty-state' }, h('div', { class: 'big' }, '🧭'), h('p', null, 'Siden finnes ikke.'), h('a', { href: '/', 'data-link': true, class: 'btn primary' }, 'Til forsiden')),
    );
    return;
  }
  document.title = `${r.title} · StoryGen Studio`;
  try {
    const meta = await getMeta();
    if (my !== token) return;
    const params = path.match(r.re).slice(1);
    const res = await r.view.mount(root, { params, meta, navigate });
    if (my !== token) {
      res?.unmount?.();
      return;
    }
    current = res || null;
  } catch (e) {
    if (my !== token) return;
    console.error(e);
    clear(root).append(
      h(
        'div',
        { class: 'empty-state' },
        h('div', { class: 'big' }, '⚠️'),
        h('p', null, e.message || String(e)),
        h('button', { class: 'btn', onClick: () => route() }, 'Prøv igjen'),
      ),
    );
  }
}

// Interne lenker uten sideinnlasting
document.addEventListener('click', (e) => {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[data-link]');
  if (!a) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  navigate(url.pathname);
});
window.addEventListener('popstate', route);

// ------------------------------------------------------------------ statuslinje
const pills = document.getElementById('status-pills');
async function refreshStatus() {
  try {
    const s = await GET('/api/status');
    const list = [];
    const g = s.gpu || {};
    if (g.health?.ready) list.push(['ok', 'Bilder: GPU klar']);
    else if (g.health || g.running) list.push(['warn', 'Bilder: GPU starter …']);
    else if (g.installed) list.push(['', 'Bilder: GPU (starter ved behov)']);
    else list.push(['', s.pollinationsKey ? 'Bilder: nett-AI (nøkkel)' : 'Bilder: gratis nett-AI']);
    list.push(s.claude ? ['ok', 'Manus: Claude'] : ['', 'Manus: gratis AI']);
    if (!s.ffmpeg) list.push(['err', 'ffmpeg mangler']);
    clear(pills).append(...list.map(([cls, text]) => h('span', { class: `pill ${cls}` }, h('span', { class: 'dot' }), text)));
  } catch {
    clear(pills).append(h('span', { class: 'pill err' }, h('span', { class: 'dot' }), 'Server frakoblet'));
  }
}
refreshStatus();
setInterval(refreshStatus, 12000);
window.addEventListener('storygen:status', refreshStatus);

route();
