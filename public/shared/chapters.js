// Kapitler i lange videoer. Et kapittel starter på en scene med feltet `chapter` (kapitteltittelen).
// Tidsstemplene brukes i YouTube-beskrivelsen, så YouTube lager kapitler automatisk.

/** Tid slik YouTube vil ha den: 0:00, 4:05, 1:02:03. */
export function ytTime(sec) {
  const s = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`;
}

/**
 * Kapitler fra tidslinjen: [{ title, start }]. Følger YouTubes regler: første kapittel på 0:00,
 * minst tre kapitler, og hvert kapittel minst 10 sekunder langt. Ellers tom liste.
 */
export function timelineChapters(timeline) {
  const list = [];
  for (const s of timeline?.scenes || []) {
    const title = typeof s.chapter === 'string' ? s.chapter.trim() : '';
    if (title) list.push({ title, start: s.start || 0 });
  }
  if (!list.length) return [];
  if (list[0].start > 0) list.unshift({ title: 'Intro', start: 0 });
  list[0].start = 0;
  const out = [];
  for (const c of list) {
    if (out.length && c.start - out[out.length - 1].start < 10) continue;
    out.push(c);
  }
  return out.length >= 3 ? out : [];
}

/** Kapittellisten som tekst, klar til å limes inn nederst i YouTube-beskrivelsen. */
export function chaptersText(timeline) {
  return timelineChapters(timeline)
    .map((c) => `${ytTime(c.start)} ${c.title}`)
    .join('\n');
}

/** Beskrivelsen med kapitlene lagt til nederst (hvis videoen har kapitler). */
export function descriptionWithChapters(description, timeline) {
  const ch = chaptersText(timeline);
  const d = String(description || '').trim();
  if (!ch) return d;
  return `${d}${d ? '\n\n' : ''}Chapters:\n${ch}`;
}
