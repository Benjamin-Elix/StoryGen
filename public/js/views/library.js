// «Mine videoer»: alle prosjekter.
import { getCategory, CATEGORIES } from '/shared/categories.js';
import { h, clear, toast, fmtTime, fmtDate, confirmBox } from '../ui.js';
import { GET, DEL, fileUrl } from '../api.js';

const STATUS = { draft: 'Utkast', scripted: 'Manus klart', ready: 'Forhåndsvisning', rendered: 'Ferdig video' };

export async function mount(root) {
  let { projects } = await GET('/api/projects');
  let q = '';
  let catFilter = '';

  const grid = h('div', { class: 'lib-grid' });
  const search = h('input', { type: 'text', placeholder: '🔍 Søk i videoene dine …', style: { width: '260px' }, 'aria-label': 'Søk' });
  search.addEventListener('input', () => {
    q = search.value.trim().toLowerCase();
    render();
  });
  const catSel = h(
    'select',
    { style: { width: '200px' }, 'aria-label': 'Kategori' },
    h('option', { value: '' }, 'Alle kategorier'),
    CATEGORIES.map((c) => h('option', { value: c.id }, `${c.emoji} ${c.name}`)),
  );
  catSel.addEventListener('change', () => {
    catFilter = catSel.value;
    render();
  });
  const count = h('span', { class: 'muted small' });

  async function remove(p) {
    if (!confirmBox(`Slette «${p.title}» og alle filene? Dette kan ikke angres.`)) return;
    try {
      await DEL(`/api/projects/${p.id}`);
      projects = projects.filter((x) => x.id !== p.id);
      toast('Slettet.', 'ok');
      render();
    } catch (e) {
      toast(e.message, 'err');
    }
  }

  function card(p) {
    const c = getCategory(p.categoryId);
    const img = h(
      'div',
      { class: 'img', style: p.thumb ? { backgroundImage: `url("${fileUrl(p.id, p.thumb, p.updatedAt)}")` } : { display: 'grid', placeItems: 'center', fontSize: '42px' } },
      p.thumb ? null : c.emoji,
      h('span', { class: 'fmt-b' }, p.format === 'shorts' ? '📱 9:16' : '🖥️ 16:9'),
      p.duration ? h('span', { class: 'dur' }, fmtTime(p.duration)) : null,
    );
    return h(
      'a',
      { class: 'lib-card', href: `/project/${p.id}`, 'data-link': true },
      img,
      h(
        'div',
        { class: 'body' },
        h('div', { class: 't' }, p.title),
        h('div', { class: 'm' }, h('span', null, `${c.emoji} ${c.name}`), h('span', null, '·'), h('span', null, fmtDate(p.updatedAt))),
        h(
          'div',
          { class: 'm', style: { marginTop: 'auto' } },
          h('span', { class: `badge st-${p.status}` }, STATUS[p.status] || p.status),
          h(
            'button',
            {
              class: 'btn sm ghost danger del',
              title: 'Slett',
              onClick: (e) => {
                e.preventDefault();
                e.stopPropagation();
                remove(p);
              },
            },
            '🗑',
          ),
        ),
      ),
    );
  }

  function render() {
    clear(grid);
    const list = projects.filter((p) => (!q || `${p.title} ${p.idea}`.toLowerCase().includes(q)) && (!catFilter || p.categoryId === catFilter));
    count.textContent = `${list.length} av ${projects.length}`;
    if (!projects.length) {
      grid.replaceWith(emptyState);
      return;
    }
    if (!list.length) grid.append(h('div', { class: 'muted', style: { gridColumn: '1 / -1', padding: '30px 0' } }, 'Ingen treff.'));
    for (const p of list) grid.append(card(p));
  }

  const emptyState = h(
    'div',
    { class: 'empty-state' },
    h('div', { class: 'big' }, '🎬'),
    h('h2', { style: { margin: '10px 0 6px' } }, 'Ingen videoer ennå'),
    h('p', null, 'Skriv en idé, så lager StoryGen en ferdig video for deg.'),
    h('a', { class: 'btn primary', href: '/', 'data-link': true }, '✨ Lag din første video'),
  );

  root.append(
    h(
      'div',
      { class: 'lib-head' },
      h('div', null, h('h1', null, 'Mine videoer'), count),
      h('div', { class: 'row' }, search, catSel, h('a', { class: 'btn primary', href: '/', 'data-link': true }, '✨ Ny video')),
    ),
    grid,
  );
  render();
  return null;
}
