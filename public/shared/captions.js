// Undertekster: deler ord (med tidsstempler) opp i korte biter som vises på skjermen,
// og lager .srt-filer for opplasting til YouTube.

// Størrelser er relative til korteste side av videoen (1080 px i både 16:9 og 9:16).
export const CAPTION_PRESETS = {
  pop: {
    upper: true,
    stripPunct: true,
    font: 'SG Montserrat Black',
    size: { landscape: 0.066, shorts: 0.088 },
    gap: 0.14, // ekstra ordmellomrom (andel av skriftstørrelsen) fordi den tykke kanten spiser av mellomrommet
    maxChars: { landscape: 24, shorts: 13 },
    maxWords: { landscape: 5, shorts: 3 },
    maxLines: 2,
  },
  karaoke: {
    upper: false,
    stripPunct: false,
    font: 'SG Montserrat',
    size: { landscape: 0.056, shorts: 0.07 },
    gap: 0.08,
    maxChars: { landscape: 40, shorts: 22 },
    maxWords: { landscape: 8, shorts: 4 },
    maxLines: 2,
  },
  clean: {
    upper: false,
    stripPunct: false,
    font: 'SG Inter Semi',
    size: { landscape: 0.043, shorts: 0.052 },
    maxChars: { landscape: 62, shorts: 30 },
    maxWords: { landscape: 12, shorts: 6 },
    maxLines: 2,
  },
  minimal: {
    upper: false,
    stripPunct: false,
    font: 'SG Inter Heavy',
    size: { landscape: 0.048, shorts: 0.06 },
    maxChars: { landscape: 48, shorts: 24 },
    maxWords: { landscape: 10, shorts: 5 },
    maxLines: 2,
  },
};

const SENTENCE_END = /[.!?…:;]["'”’)\]]*$/;
const SOFT_BREAK = /[,–—]["'”’)\]]*$/;

/**
 * Lager tekstbiter fra en liste ord.
 * @param {Array<{text:string,start:number,end:number,scene?:number}>} words
 * @param {{maxChars:number,maxWords:number,maxGap?:number,breakOnSentence?:boolean}} opt
 */
export function buildChunks(words, opt) {
  const { maxChars, maxWords, maxGap = 0.45, breakOnSentence = true } = opt;
  const chunks = [];
  let cur = [];
  let chars = 0;
  const flush = () => {
    if (cur.length) chunks.push({ words: cur, start: cur[0].start, end: cur[cur.length - 1].end });
    cur = [];
    chars = 0;
  };
  for (const w of words) {
    if (!w || !w.text) continue;
    if (cur.length) {
      const prev = cur[cur.length - 1];
      const nextChars = chars + 1 + w.text.length;
      const gap = w.start - prev.end;
      const sceneChange = w.scene !== undefined && prev.scene !== undefined && w.scene !== prev.scene;
      if (
        sceneChange ||
        (w.who || '') !== (prev.who || '') ||
        nextChars > maxChars ||
        cur.length >= maxWords ||
        gap > maxGap ||
        (breakOnSentence && SENTENCE_END.test(prev.text)) ||
        (SOFT_BREAK.test(prev.text) && cur.length >= Math.max(2, Math.ceil(maxWords / 2)))
      ) {
        flush();
      }
    }
    cur.push(w);
    chars += (cur.length > 1 ? 1 : 0) + w.text.length;
  }
  flush();

  // Slå sammen enslige ord med forrige bit når det passer (unngår "hoppende" enkeltord).
  for (let i = chunks.length - 1; i > 0; i--) {
    const c = chunks[i];
    const p = chunks[i - 1];
    if (c.words.length !== 1) continue;
    const pLast = p.words[p.words.length - 1];
    if (SENTENCE_END.test(pLast.text)) continue;
    if (c.words[0].scene !== pLast.scene || (c.words[0].who || '') !== (pLast.who || '')) continue;
    const total = p.words.reduce((a, w) => a + w.text.length + 1, 0) + c.words[0].text.length;
    if (total <= maxChars + 6 && c.start - p.end < maxGap) {
      p.words.push(c.words[0]);
      p.end = c.end;
      chunks.splice(i, 1);
    }
  }

  // Hold teksten litt etter siste ord, men aldri over neste bit.
  for (let i = 0; i < chunks.length; i++) {
    const next = chunks[i + 1];
    const hold = chunks[i].end + 0.55;
    chunks[i].showEnd = next ? Math.min(hold, next.start - 0.02) : hold;
    chunks[i].showStart = chunks[i].start - 0.04;
  }
  return chunks;
}

export function displayWord(text, preset) {
  let s = text;
  if (preset.stripPunct) s = s.replace(/[.,;:]+(["'”’)\]]*)$/u, '$1');
  if (preset.upper) s = s.toUpperCase();
  return s;
}

// ---------- SRT / VTT ----------

function fmtTime(sec, sep) {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(h)}:${p(m)}:${p(s)}${sep}${p(r, 3)}`;
}

function splitTwoLines(text, max = 42) {
  if (text.length <= max) return text;
  const words = text.split(' ');
  let best = text;
  let bestScore = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const score = Math.abs(a.length - b.length) + (a.length > max || b.length > max ? 100 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = `${a}\n${b}`;
    }
  }
  return best;
}

export function allWords(timeline) {
  const out = [];
  for (const s of timeline.scenes) for (const w of s.words || []) out.push({ ...w, scene: s.index });
  return out;
}

export function toSRT(timeline) {
  const chunks = buildChunks(allWords(timeline), { maxChars: 84, maxWords: 16, maxGap: 0.8 });
  return chunks
    .map((c, i) => {
      const text = splitTwoLines(c.words.map((w) => w.text).join(' '));
      return `${i + 1}\n${fmtTime(c.start, ',')} --> ${fmtTime(Math.max(c.end + 0.25, c.start + 0.8), ',')}\n${text}\n`;
    })
    .join('\n');
}

export function toVTT(timeline) {
  const chunks = buildChunks(allWords(timeline), { maxChars: 84, maxWords: 16, maxGap: 0.8 });
  return (
    'WEBVTT\n\n' +
    chunks
      .map((c) => {
        const text = splitTwoLines(c.words.map((w) => w.text).join(' '));
        return `${fmtTime(c.start, '.')} --> ${fmtTime(Math.max(c.end + 0.25, c.start + 0.8), '.')}\n${text}\n`;
      })
      .join('\n')
  );
}
