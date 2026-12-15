// Lyden i hver scene: bakgrunnslyd (stedet scenen foregår) og korte lydeffekter som starter på et ord
// i fortellingen. Beskrivelsene er på engelsk, fordi de sendes til lyd-AI-en på skjermkortet.
//
//   scene.sound = { ambience: "busy city street, cars passing by", effects: [{ sound: "car horn honks", word: "traffic" }] }
//
// Har en scene ikke feltet `sound`, er lyden ikke planlagt ennå (det gjøres automatisk av AI-en).
// En tom `ambience` betyr at scenen bare har musikk under fortellerstemmen.

export const MAX_EFFECTS = 3;

const str = (v, max) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Gjør et ord fra fortellingen sammenlignbart: små bokstaver, uten tegnsetting. */
export const normWord = (w) =>
  String(w || '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');

/** Rydder en lydplan fra AI-en eller brukeren. Returnerer null hvis den er ubrukelig. */
export function cleanSound(x) {
  if (!x || typeof x !== 'object') return null;
  const ambience = str(x.ambience ?? x.background, 160).replace(/^["']|["']$/g, '');
  const list = Array.isArray(x.effects) ? x.effects : Array.isArray(x.sfx) ? x.sfx : [];
  const effects = [];
  for (const e of list) {
    const sound = str(typeof e === 'string' ? e : (e?.sound ?? e?.text ?? e?.description), 120).replace(/^["']|["']$/g, '');
    if (!sound || effects.some((f) => f.sound.toLowerCase() === sound.toLowerCase())) continue;
    const word = normWord(str(e?.word ?? e?.at, 40).split(/\s+/)[0]);
    effects.push({ sound, word });
    if (effects.length >= MAX_EFFECTS) break;
  }
  return { ambience, effects };
}

/** Finner når et ord fra fortellingen sies i scenen (sekunder i videoen), eller null. */
export function wordTime(scene, word) {
  if (!word) return null;
  const words = scene.words || [];
  for (const w of words) if (normWord(w.text) === word) return w.start;
  // Bøyde former: «horse» / «horses», «gallop» / «galloping».
  if (word.length >= 4) {
    for (const w of words) {
      const t = normWord(w.text);
      if (t.length >= 4 && (t.startsWith(word) || word.startsWith(t))) return w.start;
    }
  }
  return null;
}

/** Når en lydeffekt spilles (sekunder i videoen): på ordet den hører til, ellers rett etter at scenen begynner. */
export const effectTime = (scene, e) => Math.round((wordTime(scene, e.word) ?? scene.audioStart + 0.3) * 1000) / 1000;

/** Har scenen noe lyd å lage? */
export const hasSound = (s) => Boolean(s?.ambience || s?.effects?.length);
