// Manusskriving. Leverandører (velges automatisk i denne rekkefølgen):
//   1. Claude (Anthropic API) – beste kvalitet, krever API-nøkkel
//   2. Pollinations – gratis, uten nøkkel (krever internett)
//   3. Offline – enkelt demo-manus fra maler (bør redigeres)
import crypto from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { getCategory, LENGTHS, LANGUAGES, FORMATS, WORDS_PER_LONG_SCENE, FREE_AI_PART_WORDS, scriptSections } from '../../public/shared/categories.js';
import { cleanForSpeech } from './tts.js';
import { MOODS, ACTIONS, SETS, LOOK_OPTIONS, normalizeCast, cleanStage, defaultCast } from '../../public/shared/toon/data.js';
import { cleanSound, normWord } from '../../public/shared/sound.js';

// Markerer et svar som ble kuttet fordi AI-en nådde maks lengde (bare de hele delene er med).
const TRUNCATED = Symbol('truncated');

// Uten nøkkel svarer den gratis AI-en høyst én gang per ca. 45 s per IP-adresse.
const FREE_AI_GAP_MS = 46000;
let freeAiNextAt = 0;

const ScriptSchema = z.object({
  title: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  thumbnailText: z.string(),
  scenes: z.array(
    z.object({
      narration: z.string(),
      imagePrompt: z.string(),
      onScreenText: z.string(),
    }),
  ),
});

// ---------------------------------------------------------------- tegnefilm
// I tegnefilm-modus lager AI-en også figurene (utseende fra faste valg, så de kan tegnes) og
// «regien» for hver scene: hvem som er med (den første snakker), humøret og hva de gjør.

const isToon = (opts) => opts?.animation === 'cartoon';

const LookSchema = z.object(Object.fromEntries(Object.entries(LOOK_OPTIONS).map(([k, v]) => [k, z.enum(v)])));
const CastSchema = z.array(z.object({ id: z.string(), name: z.string(), role: z.enum(['narrator', 'character']), look: LookSchema }));
const StageSchema = z.object({ cast: z.array(z.string()), mood: z.enum(MOODS), action: z.enum(ACTIONS), set: z.enum(SETS) });
const ToonScriptSchema = ScriptSchema.extend({
  cast: CastSchema,
  scenes: z.array(z.object({ narration: z.string(), imagePrompt: z.string(), onScreenText: z.string(), stage: StageSchema })),
});

const LOOK_LINES = Object.entries(LOOK_OPTIONS)
  .map(([k, v]) => `    ${k}: ${v.join(' | ')}`)
  .join('\n');

/** Hvor mange figurer AI-en kan lage (den gratis AI-en har kortere svar). */
const maxCast = (spec, free) => (spec.id === 'short' ? 3 : free ? 4 : 5);

/** Reglene for figurene (rollelisten). */
function castRules(n) {
  return `- cast: 1–${n} characters. The FIRST is the host who narrates the whole video (role "narrator"): a fun, likable presenter who fits the topic (for example a history professor, a scientist, an explorer or a detective). Add the most important people of the story as extra characters (role "character"), but only people who appear in several scenes. Only humans (or a robot) can be drawn – no animals or creatures.
- Every character has a short lowercase id (letters only, e.g. "host", "caesar"), a name, and a look that uses ONLY these values:
${LOOK_LINES}
  Choose looks that make each character instantly recognizable and fit their era and role (a Roman emperor: laurel, toga, purple; a medieval knight: knight-helmet, armor, sword; a scientist: lab-coat, glasses). The characters must look clearly different from each other.`;
}

/** Reglene for regien i hver scene. */
const STAGE_RULES = `- stage (in EVERY scene): who is on screen and how they act.
  - cast: 1–3 character ids. The FIRST id speaks this scene's narration (their mouth moves). Usually that is the host; put a story character first when the line suits them (they describe what they do, feel or decide). Add the people the scene is about as extra ids, so they appear and react.
  - mood: ${MOODS.join(' | ')} – the feeling of the scene.
  - action: ${ACTIONS.join(' | ')} – what the first character does: talk (talks with gestures), point (points at something), walk / run / sneak (enters the scene), cheer (jumps for joy), shrug, think (hand on chin), fight (the first two characters fight – give them weapons in their look), cower (scared), wave, bow, facepalm, read (reads their book, scroll or map), slump (sad), rage (shakes a fist).
  - Match the action to what happens and vary it: a battle → fight, a victory → cheer, bad news → slump or facepalm, a question → shrug or think, a new person appears → walk. Use "talk" in about a third of the scenes.
  - set: ${SETS.join(' | ')} – an object in the scene that the characters use: campfire (they warm their hands at it: camps, nights outdoors), table (they lean on it and slam it when angry: war rooms, meetings, taverns, labs), throne (the first character sits on it: kings, emperors, rulers), rock (the first character sits on it: resting outdoors, telling a story), crates (the first character sits on them, or hides behind them when the action is cower: harbors, markets, ships, warehouses), podium (the first character gives a speech behind it: speeches, lectures, trials). Use a set in about a third of the scenes where it fits the place and the moment; otherwise "none". Never with walk, run, sneak or fight. Do NOT mention the set object in the imagePrompt – it is drawn separately in front of the background.
  - Make it feel alive: pick strong moods at turning points (excited, angry, scared, surprised, sad) instead of neutral. The characters automatically act out vivid words in the narration – suddenly, exploded, shouted, laughed, attacked, ran, jumped, fell, furious, victory, died, idea – so use concrete, vivid verbs where they fit the story naturally.`;

/** Bilderegel for tegnefilm: bare bakgrunnen (figurene tegnes foran). */
const TOON_IMAGE_RULE =
  '- imagePrompt: describe ONLY the background setting of the scene for a flat 2D cartoon background: the place, era, time of day and a few key objects, 8–25 words in English (e.g. "ancient Roman senate hall with marble columns and red curtains, warm daylight"). NEVER describe people, characters, faces, crowds, animals, text or actions – the characters are drawn separately in front of the background. Keep the ground in the foreground open and simple.';

const TOON_INTRO = `VISUAL STYLE: 2D CARTOON WITH TALKING CHARACTERS
The video is animated as a simple 2D cartoon: cartoon characters with thick black outlines act in front of flat cartoon backgrounds, and the character who speaks moves their mouth in sync with the narration.`;

/** Kort beskrivelse av figurene til kapittel-promptene (id-ene brukes i stage.cast). */
function castList(cast) {
  return cast
    .map((c) => {
      const L = c.look || {};
      const bits = [L.age, L.gender, L.outfit, L.color, L.headwear !== 'none' ? L.headwear : '', L.prop !== 'none' ? `holds a ${L.prop}` : ''].filter(Boolean);
      return `- ${c.id}: ${c.name} (${c.role}) – ${bits.join(', ')}`;
    })
    .join('\n');
}

const TOON_STAGE_SHAPE = '"stage": {"cast": string[], "mood": string, "action": string, "set": string}';
const TOON_CAST_SHAPE = '"cast": [{"id": string, "name": string, "role": "narrator" | "character", "look": {"gender": string, "age": string, "body": string, "skin": string, "head": string, "hair": string, "hairColor": string, "facialHair": string, "eyewear": string, "headwear": string, "outfit": string, "color": string, "prop": string}}]';

// Modeller som støtter server-side fallback ved avslag ("fallbacks": "default").
const FALLBACK_MODELS = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5', 'claude-fable-5-2', 'claude-fable-5-1']);

export function lengthSpec(lengthId, format) {
  const L = LENGTHS.find((l) => l.id === lengthId) || LENGTHS[0];
  // Shorts skal være under 60 sekunder.
  if (format === 'shorts' && L.id !== 'short') return LENGTHS[0];
  return L;
}

export function buildPrompts({ idea, categoryId, language, format, length, extra, animation }, { wordFactor = 1, free = false } = {}) {
  const toon = animation === 'cartoon';
  const cat = getCategory(categoryId);
  const lang = LANGUAGES.find((l) => l.id === language) || LANGUAGES[0];
  const fmt = FORMATS.find((f) => f.id === format) || FORMATS[0];
  const spec = lengthSpec(length, format);
  // Ordmålet i selve forespørselen kan justeres per AI (se generateScript); `spec` beholder det egentlige målet.
  const L = { ...spec, words: Math.round((spec.words * wordFactor) / 5) * 5 };
  const [minS, maxS] = L.scenes;
  const perScene = Math.round(L.words / ((minS + maxS) / 2));
  const shorts = fmt.id === 'shorts';

  const imageRule = toon
    ? TOON_IMAGE_RULE
    : `- imagePrompt: a vivid, concrete description of ONE image for an image generator: main subject, setting, action, lighting, mood and camera angle, 15–40 words. Never ask for text, letters, captions, logos or watermarks in the image. If a character appears in several scenes, repeat the same appearance details every time for consistency. ${shorts ? 'Compose for a tall vertical 9:16 frame.' : 'Compose for a wide 16:9 frame.'}`;
  const system = `You are an expert scriptwriter for successful ${toon ? 'animated cartoon explainer' : 'faceless'} YouTube channels. You write narration that is read aloud by a text-to-speech voice ${toon ? 'while simple cartoon characters act it out' : 'over a sequence of AI-generated images'}. Your scripts hook the viewer in the first sentence, keep retention high with curiosity gaps, vivid concrete details and smooth transitions, and sound natural when spoken.

RULES
- Write ALL narration, the title, description, tags and thumbnailText in ${lang.llm}. The creator may describe the idea or extra instructions in another language (for example Norwegian): understand them, but the whole video must be in ${lang.llm}.
- Write every imagePrompt in English (image models understand English best).
- Narration is pure spoken text: no stage directions, no emojis, no markdown, no speaker labels, no sound cues, no hashtags, no URLs.
- Avoid symbols and abbreviations that sound odd when read aloud; write them out (e.g. "percent", "kilometers").
- Total narration length: about ${L.words} words (stay within ±10%).
- Split the narration into ${minS}–${maxS} scenes. Each scene is 1–3 sentences (about ${perScene} words) that belong with ONE ${toon ? 'background' : 'image'}.
- Scene 1 is a powerful hook (a gripping question or a shocking statement). Never start with greetings like "Hello" or "Welcome back".
- ${shorts ? 'This is a vertical YouTube Short under 60 seconds: fast pace, every sentence must earn its place, end with a punchy final line.' : 'End with a satisfying conclusion and one short, natural sentence inviting viewers to comment or subscribe.'}
${imageRule}
- onScreenText: an optional short overlay of at most 5 words that adds value (a year, a number, a place, a list number like "#3", a key term). Use it in roughly a third of the scenes; otherwise use an empty string.
- title: a curiosity-driven YouTube title, max 70 characters, honest (no fake claims).
- description: 2–4 sentences for the YouTube description, followed by a line with 3–5 relevant hashtags.
- tags: 8–15 search tags.
- thumbnailText: 2–4 punchy words for the thumbnail.
- Facts must be accurate. Do not invent quotes, statistics or sources. Clearly separate speculation from fact.
- Keep the content suitable for a general YouTube audience.

${toon ? `${TOON_INTRO}\n${castRules(maxCast(spec, free))}\n${STAGE_RULES}\n\n` : ''}CATEGORY STYLE (${cat.name})
${cat.brief}

Return ONLY a JSON object with this shape:
${
  toon
    ? `{"title": string, "description": string, "tags": string[], "thumbnailText": string, ${TOON_CAST_SHAPE}, "scenes": [{"narration": string, "imagePrompt": string, "onScreenText": string, ${TOON_STAGE_SHAPE}}]}`
    : '{"title": string, "description": string, "tags": string[], "thumbnailText": string, "scenes": [{"narration": string, "imagePrompt": string, "onScreenText": string}]}'
}`;

  const user = `Video idea: ${idea}
Category: ${cat.name}
Format: ${shorts ? 'YouTube Shorts (vertical 9:16, under 60 seconds)' : `regular YouTube video (16:9), about ${Math.max(1, Math.round(L.words / 150))} minutes`}${toon ? ', animated 2D cartoon with talking characters' : ''}
Narration language: ${lang.llm}
Target: about ${L.words} words in ${minS}–${maxS} scenes.${extra ? `\nExtra instructions from the creator: ${extra}` : ''}`;

  return { system, user, spec, cat, toon };
}

// --------------------------------------------------------------- Claude

// Claude brukes med API-nøkkel (Innstillinger eller ANTHROPIC_API_KEY), eller – når brukeren har valgt
// «Claude» uten nøkkel – med innloggingen fra `ant auth login`, som SDK-en finner selv.
export function claudeEnabled(settings) {
  const pref = settings.scriptProvider || 'auto';
  if (pref === 'pollinations' || pref === 'offline') return false;
  return Boolean(settings.anthropicApiKey) || pref === 'claude';
}

function claudeClient(settings) {
  return settings.anthropicApiKey ? new Anthropic({ apiKey: settings.anthropicApiKey }) : new Anthropic();
}

function claudeError(e) {
  if (e instanceof Anthropic.AuthenticationError) return new Error('Claude: innloggingen eller API-nøkkelen er ugyldig. Sjekk Innstillinger.');
  if (e instanceof Anthropic.PermissionDeniedError) return new Error('Claude: kontoen har ikke tilgang til denne modellen.');
  if (e instanceof Anthropic.RateLimitError) return new Error('Claude: for mange forespørsler akkurat nå – prøv igjen om litt.');
  if (e instanceof Anthropic.BadRequestError) return new Error(`Claude: ugyldig forespørsel (${e.message})`);
  if (e instanceof Anthropic.APIError) return new Error(`Claude: API-feil ${e.status ?? ''} ${e.message}`);
  if (/auth|credential|api.?key/i.test(String(e?.message))) {
    return new Error('Claude: fant ingen innlogging. Kjør «ant auth login» i en terminal, eller lim inn en API-nøkkel under Innstillinger.');
  }
  return e;
}

async function claudeScript({ system, user, history, toon }, settings, ctx) {
  return claudeCall({ system, user, history, schema: toon ? ToonScriptSchema : ScriptSchema, label: history ? 'Justerer lengden' : 'Skriver manus' }, settings, ctx);
}

/** Ett strukturert kall til Claude. `schema` er et zod-skjema for svaret. */
async function claudeCall({ system, user, history, schema, label }, settings, ctx) {
  const client = claudeClient(settings);
  const model = settings.anthropicModel || 'claude-opus-5-5';
  ctx?.log(`${label} med Claude (${model}) …`);
  const params = {
    model,
    max_tokens: 16000,
    output_config: { effort: 'medium', format: betaZodOutputFormat(schema) },
    system,
    messages: [{ role: 'user', content: user }, ...(history || [])],
  };
  if (FALLBACK_MODELS.has(model)) {
    params.betas = ['server-side-fallback-2026-07-01'];
    params.fallbacks = 'default';
  }
  let msg;
  try {
    msg = await client.beta.messages.parse(params);
  } catch (e) {
    throw claudeError(e);
  }
  if (msg.stop_reason === 'refusal') {
    throw new Error('Claude ville ikke skrive dette manuset. Prøv å formulere ideen annerledes.');
  }
  if (msg.stop_reason === 'max_tokens') ctx?.log('Advarsel: svaret ble kuttet (max_tokens).');
  let out = msg.parsed_output;
  if (!out) {
    const text = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
    out = parseJsonLoose(text);
  }
  return out;
}

// --------------------------------------------------------------- Pollinations (gratis)

async function pollinationsScript({ system, user, history }, settings, ctx) {
  return pollinationsCall(
    {
      system,
      user,
      history,
      label: history ? 'Justerer lengden' : 'Skriver manus',
      attempts: history ? 2 : 4,
      validate: (p) => (p?.scenes?.length ? null : 'Manuset manglet scener'),
    },
    settings,
    ctx,
  );
}

/**
 * Ett JSON-kall til den gratis AI-en. `validate(svar)` returnerer en feilmelding eller null.
 * Den gratis AI-en svarer med høyst ca. 1500 tokens. Med `salvage` beholdes de hele delene av et
 * svar som ble kuttet (svaret får da merket TRUNCATED); ellers regnes et kuttet svar som feil.
 */
async function pollinationsCall({ system, user, history, label, attempts = 4, validate, salvage = false, detail = '' }, settings, ctx) {
  const messages = [{ role: 'system', content: system }, { role: 'user', content: user }, ...(history || [])];
  const endpoints = [];
  if (settings.pollinationsKey) {
    endpoints.push({ url: 'https://gen.pollinations.ai/v1/chat/completions', headers: { Authorization: `Bearer ${settings.pollinationsKey}` } });
  }
  endpoints.push({ url: 'https://text.pollinations.ai/openai', headers: {} });
  let lastErr;
  // Avbryt ventende svar når jobben avbrytes.
  const abort = new AbortController();
  ctx?.onCancel?.(() => abort.abort());
  for (let attempt = 0; attempt < attempts; attempt++) {
    let wait = 2.5 * (attempt + 1);
    for (const ep of endpoints) {
      try {
        if (!ep.headers.Authorization) {
          // Uten nøkkel: vent til det er gått nok tid siden forrige forespørsel, i stedet for å bli avvist.
          const gap = (freeAiNextAt - Date.now()) / 1000;
          if (gap > 1) await waitTurn(gap, ctx, detail); // nedtellingen vises i fremdriften
          freeAiNextAt = Date.now() + FREE_AI_GAP_MS;
        }
        ctx?.log(`${label} med gratis AI${attempt ? ` (forsøk ${attempt + 1})` : ''} …`);
        // Ny «seed» for hvert forsøk: en helt lik forespørsel gir ellers nøyaktig samme (bufrede) svar igjen.
        const body = { model: 'openai', messages, response_format: { type: 'json_object' }, max_tokens: 4000, seed: Math.floor(Math.random() * 1e9) };
        const res = await fetch(ep.url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...ep.headers },
          body: JSON.stringify(body),
          signal: AbortSignal.any([abort.signal, AbortSignal.timeout(240000)]),
        });
        if (!res.ok) throw await httpError(res);
        const j = await res.json();
        const choice = j?.choices?.[0];
        const content = choice?.message?.content;
        if (!content) throw new Error('Tomt svar');
        const reason = choice?.finish_reason;
        let parsed = parseJsonLoose(content);
        let truncated = false;
        if (!parsed && (reason === 'length' || reason == null)) {
          // Svaret ble kuttet ved maks lengde: behold de hele delene.
          parsed = repairTruncatedJson(content);
          if (parsed && !salvage) throw new Error('Svaret ble for langt og ble kuttet');
          truncated = Boolean(parsed);
        }
        const problem = validate ? validate(parsed) : parsed ? null : 'Ugyldig JSON';
        if (problem) throw new Error(problem);
        if (truncated) parsed[TRUNCATED] = true;
        return parsed;
      } catch (e) {
        if (e?.cancelled) throw e;
        ctx?.check?.();
        lastErr = e;
        if (e.retryAfter) {
          // Uten nøkkel svarer den gratis AI-en maks én gang per 45 sekunder per IP-adresse.
          wait = Math.max(wait, Math.min(75, e.retryAfter + 2));
          ctx?.log(`Gratis AI er opptatt (uten nøkkel: ett svar per 45 s) – venter ${Math.round(wait)} s på tur …`);
        } else {
          ctx?.log(`Gratis AI feilet: ${e.message}`);
        }
      }
    }
    if (attempt + 1 < attempts) await waitTurn(wait, ctx, detail);
  }
  throw new Error(`Gratis manus-AI svarte ikke (${lastErr?.message}).`);
}

/** Lager en feil fra et HTTP-svar. Ved fartsgrense (402/429) får feilen `retryAfter` i sekunder. */
async function httpError(res) {
  const text = (await res.text().catch(() => '')).slice(0, 400);
  const err = new Error(`HTTP ${res.status}: ${text.slice(0, 200)}`);
  if (res.status === 402 || res.status === 429 || /FREE_LIMIT|rate.?limit|retry after/i.test(text)) {
    const m = text.match(/retry after (\d+)\s*s/i);
    const header = Number(res.headers.get('retry-after'));
    err.retryAfter = m ? Number(m[1]) : header > 0 ? header : 45;
  }
  return err;
}

/** Venter med nedtelling i jobbvisningen, og kan avbrytes. */
async function waitTurn(seconds, ctx, detail = '') {
  const end = Date.now() + seconds * 1000;
  const show = seconds >= 5;
  while (Date.now() < end) {
    ctx?.check?.();
    const left = Math.ceil((end - Date.now()) / 1000);
    if (show) ctx?.progress?.(undefined, undefined, `${detail ? `${detail} · v` : 'V'}enter på tur hos gratis AI … ${left} s`);
    await new Promise((r) => setTimeout(r, Math.min(1000, end - Date.now())));
  }
  if (show) ctx?.progress?.(undefined, undefined, detail);
}

// --------------------------------------------------------------- lengdekontroll

function rawWords(raw) {
  const scenes = Array.isArray(raw?.scenes) ? raw.scenes : [];
  return scenes.reduce((a, s) => a + String(s?.narration || '').split(/\s+/).filter(Boolean).length, 0);
}

/**
 * Bommer manuset mye på ønsket lengde (mer enn 30 %), ber vi AI-en én gang om å justere.
 * Beholder det utkastet som ligger nærmest målet.
 */
async function fixLength(provider, prompts, raw, settings, ctx) {
  const target = prompts.spec.words;
  const words = rawWords(raw);
  if (!words || (words <= target * 1.3 && words >= target * 0.7)) return raw;
  ctx?.log(`Manuset ble ${words} ord (mål ≈ ${target}) – justerer lengden …`);
  const [minS, maxS] = prompts.spec.scenes;
  const how =
    words > target
      ? 'Cut the weakest sentences and merge or drop scenes, but keep the hook, the key facts and the ending.'
      : 'Add vivid, accurate details and more scenes, but keep the hook and the ending.';
  const history = [
    { role: 'assistant', content: JSON.stringify(raw) },
    {
      role: 'user',
      content: `Your draft has ${words} words of narration, but the target is about ${target} words (±10%). Rewrite it to about ${target} words in ${minS}–${maxS} scenes. ${how} Keep the same language and return ONLY the complete JSON object in the same shape.`,
    },
  ];
  try {
    const run = provider === 'claude' ? claudeScript : pollinationsScript;
    const raw2 = await run({ ...prompts, history }, settings, ctx);
    const w2 = rawWords(raw2);
    if (raw2?.scenes?.length && Math.abs(w2 - target) < Math.abs(words - target)) {
      ctx?.log(`Lengden justert: ${words} → ${w2} ord.`);
      return raw2;
    }
    ctx?.log(`Justeringen ble ikke bedre (${w2} ord) – beholder første utkast.`);
  } catch (e) {
    ctx?.log(`Lengdejustering feilet (${e.message}) – beholder første utkast.`);
  }
  return raw;
}

/**
 * Leser et JSON-svar som ble kuttet midt i (AI-en nådde maks lengde): beholder alle hele elementer
 * og lukker parentesene som står åpne. Returnerer null hvis ingenting kan reddes.
 */
export function repairTruncatedJson(text) {
  if (!text) return null;
  let s = String(text).replace(/^\s*```(?:json)?/i, '');
  const a = s.indexOf('{');
  if (a < 0) return null;
  s = s.slice(a);
  const stack = [];
  let inStr = false;
  let esc = false;
  let cut = -1;
  let cutStack = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') stack.push('}');
    else if (c === '[') stack.push(']');
    else if (c === '}' || c === ']') {
      stack.pop();
      if (!stack.length) {
        try {
          return JSON.parse(s.slice(0, i + 1));
        } catch {
          return null;
        }
      }
      // Rett etter et helt element inne i en liste eller et objekt: her kan svaret kuttes.
      cut = i + 1;
      cutStack = stack.slice();
    }
  }
  if (cut < 0) return null;
  try {
    return JSON.parse(s.slice(0, cut) + cutStack.reverse().join(''));
  } catch {
    return null;
  }
}

export function parseJsonLoose(text) {
  if (!text) return null;
  let s = String(text).trim();
  s = s.replace(/^```(?:json)?/i, '').replace(/```\s*$/, '');
  const a = s.indexOf('{');
  const b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  const body = s.slice(a, b + 1);
  try {
    return JSON.parse(body);
  } catch {
    // Fjern komma før } eller ]
    try {
      return JSON.parse(body.replace(/,\s*([}\]])/g, '$1'));
    } catch {
      return null;
    }
  }
}

// --------------------------------------------------------------- Offline (maler)

function offlineScript({ idea, categoryId, language }) {
  const cat = getCategory(categoryId);
  const topic = String(idea).replace(/[?.!]+$/, '');
  const no = language === 'no';
  const lines = no
    ? [
        `${topic}? Svaret er mer overraskende enn du tror.`,
        'For å forstå det, må vi begynne helt fra starten.',
        'Det hele virker enkelt ved første øyekast, men detaljene forteller en helt annen historie.',
        'Eksperter har studert dette i årevis, og noen av funnene er rett og slett utrolige.',
        'Og det er her ting begynner å bli virkelig interessante.',
        'Konsekvensene sprer seg som ringer i vannet, langt utover det noen hadde forventet.',
        'Til slutt står vi igjen med et bilde som forandrer hvordan vi ser på verden.',
        'Hva tror du? Skriv det i kommentarene, og abonner for flere videoer som dette.',
      ]
    : [
        `${topic}? The answer is more surprising than you might think.`,
        'To understand it, we have to go back to the very beginning.',
        'At first glance it all seems simple, but the details tell a very different story.',
        'Experts have studied this for years, and some of their findings are hard to believe.',
        'And this is where things start to get really interesting.',
        'The consequences ripple outward, far beyond what anyone expected.',
        'In the end, we are left with a picture that changes how we see the world.',
        'What do you think? Let me know in the comments, and subscribe for more videos like this.',
      ];
  const shots = ['wide establishing shot', 'close-up detail', 'dramatic low angle', 'aerial view', 'atmospheric silhouette', 'cinematic medium shot', 'epic panorama', 'symbolic still life'];
  return {
    title: topic.length > 70 ? `${topic.slice(0, 67)}…` : topic,
    description: no
      ? `En video om: ${topic}. Laget med StoryGen Studio.\n#${cat.name.replace(/\W/g, '')} #fakta #historier`
      : `A video about: ${topic}. Made with StoryGen Studio.\n#${cat.name.replace(/\W/g, '')} #facts #stories`,
    tags: [cat.name, topic, ...(no ? ['fakta', 'historie', 'dokumentar'] : ['facts', 'story', 'documentary'])],
    thumbnailText: topic.split(/\s+/).slice(0, 3).join(' '),
    scenes: lines.map((narration, i) => ({
      narration,
      imagePrompt: `${topic}, ${shots[i % shots.length]}`,
      onScreenText: '',
    })),
  };
}

// --------------------------------------------------------------- normalisering

const sid = () => `s${crypto.randomBytes(4).toString('hex')}`;

function splitLong(scene, maxChars = 420) {
  if (scene.narration.length <= maxChars) return [scene];
  const sentences = scene.narration.match(/[^.!?…]+[.!?…]+["'”’)]*\s*|[^.!?…]+$/g) || [scene.narration];
  const parts = [];
  let cur = '';
  for (const s of sentences) {
    if (cur && (cur + s).length > maxChars * 0.65) {
      parts.push(cur.trim());
      cur = '';
    }
    cur += s;
  }
  if (cur.trim()) parts.push(cur.trim());
  const shots = ['', ', close-up detail', ', wide shot', ', dramatic angle'];
  return parts.map((narration, i) => ({
    ...scene,
    id: i === 0 ? scene.id : sid(),
    narration,
    imagePrompt: scene.imagePrompt + shots[i % shots.length],
    onScreenText: i === 0 ? scene.onScreenText : '',
    chapter: i === 0 ? scene.chapter : '',
    ...(scene.stage && i > 0 ? { stage: continuedStage(scene.stage) } : {}),
  })).map(dropEmptyChapter);
}

// Handlinger som fortsetter når en lang scene deles (de andre – inngang, vinking osv. – skjer bare én gang).
const LASTING = new Set(['talk', 'fight', 'cower', 'read', 'slump', 'think', 'rage']);
function continuedStage(st) {
  return st.action && !LASTING.has(st.action) ? { ...st, action: 'talk' } : st;
}

function dropEmptyChapter(s) {
  if (!s.chapter) delete s.chapter;
  return s;
}

const TAG_STOPWORDS = new Set(
  'a an and are as at be but by can could did do does for from had has have how if in into is it its might of on or so than that the their then there these this those to was were what when where which while who why will with would you your'.split(' '),
);

/** Reservetagger når AI-en ikke laget noen: hashtaggene i beskrivelsen, tittelen og nøkkelord fra tittel og idé. */
function fallbackTags(title, description, idea) {
  const out = [];
  const seen = new Set();
  const add = (t) => {
    const v = String(t || '').replace(/^#/, '').trim();
    if (v.length < 3 || seen.has(v.toLowerCase())) return;
    seen.add(v.toLowerCase());
    out.push(v);
  };
  for (const m of description.match(/#[\p{L}\p{N}_]+/gu) || []) add(m);
  add(title.replace(/[?!.:]+$/, ''));
  for (const w of `${title} ${idea || ''}`.split(/[^\p{L}\p{N}'-]+/u)) if (!TAG_STOPWORDS.has(w.toLowerCase())) add(w);
  return out.slice(0, 12);
}

export function normalizeScript(raw, { idea, animation, categoryId }) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const str = (v, max = 5000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const input = Array.isArray(r.scenes) ? r.scenes : [];
  // Tegnefilm: figurene og regien (ukjente figurer i regien fjernes; manglende regi fylles ut automatisk ved visning).
  const toon = animation === 'cartoon';
  let cast = toon ? normalizeCast(r.cast) : [];
  if (toon && !cast.length) cast = defaultCast(categoryId);
  let scenes = [];
  // Et kapittelmerke på en tom scene flyttes til neste scene, så kapitlet ikke forsvinner.
  let carry = '';
  for (const s of input) {
    const x = {
      id: sid(),
      narration: cleanForSpeech(str(s?.narration || s?.text || s?.voiceover, 2000)),
      imagePrompt: str(s?.imagePrompt || s?.image_prompt || s?.visual, 600),
      onScreenText: str(s?.onScreenText || s?.on_screen_text, 60),
      chapter: str(s?.chapter, 80) || carry,
    };
    const stage = toon ? cleanStage(s?.stage, cast) : null;
    if (stage) x.stage = stage;
    if (x.narration.length > 1) {
      carry = '';
      scenes.push(dropEmptyChapter(x));
    } else carry = x.chapter;
  }
  scenes = scenes.flatMap((s) => splitLong(s));
  for (const s of scenes) {
    if (!s.imagePrompt) s.imagePrompt = s.narration.slice(0, 200);
    if (s.onScreenText.split(/\s+/).length > 6) s.onScreenText = s.onScreenText.split(/\s+/).slice(0, 5).join(' ');
  }
  const title = str(r.title, 100) || str(idea, 100);
  const description = str(r.description, 4000);
  let tags = Array.isArray(r.tags) ? r.tags : typeof r.tags === 'string' ? r.tags.split(',') : [];
  tags = [...new Set(tags.map((t) => String(t).replace(/^#/, '').trim()).filter(Boolean))].slice(0, 20);
  if (!tags.length) tags = fallbackTags(title, description, idea);
  return {
    title,
    description,
    tags,
    thumbnailText: str(r.thumbnailText || r.thumbnail_text, 40) || title.split(/\s+/).slice(0, 3).join(' '),
    ...(toon ? { cast } : {}),
    scenes,
  };
}

// --------------------------------------------------------------- idémyldring

const IdeasSchema = z.object({ ideas: z.array(z.string()) });

/** Foreslår nye videoidéer for en kategori. Faller tilbake til eksempellisten. */
export async function generateIdeas({ categoryId, language = 'en', count = 6, topic = '' }, settings) {
  const cat = getCategory(categoryId);
  const lang = LANGUAGES.find((l) => l.id === language) || LANGUAGES[0];
  const system = `You brainstorm viral video ideas for faceless YouTube channels. Reply with ONLY JSON: {"ideas": string[]}.`;
  const user = `Give ${count} fresh, specific and clickable video ideas for the category "${cat.name}" (${cat.brief}).${
    topic ? ` They should relate to: ${topic}.` : ''
  } Each idea is one short line (max 80 characters) written in ${lang.llm}, phrased like a video title. Avoid the most overused ideas. Vary them.`;
  try {
    if (claudeEnabled(settings)) {
      const client = claudeClient(settings);
      const model = settings.anthropicModel || 'claude-opus-5-5';
      const params = {
        model,
        max_tokens: 4000,
        output_config: { effort: 'low', format: betaZodOutputFormat(IdeasSchema) },
        system,
        messages: [{ role: 'user', content: user }],
      };
      if (FALLBACK_MODELS.has(model)) {
        params.betas = ['server-side-fallback-2026-07-01'];
        params.fallbacks = 'default';
      }
      const msg = await client.beta.messages.parse(params);
      if (msg.stop_reason !== 'refusal' && msg.parsed_output?.ideas?.length) return msg.parsed_output.ideas.slice(0, count);
    }
  } catch (e) {
    console.warn('Idéer med Claude feilet:', e.message);
  }
  try {
    if ((settings.scriptProvider || 'auto') === 'offline') throw new Error('offline valgt');
    const res = await fetch('https://text.pollinations.ai/openai', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: 'openai',
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
        response_format: { type: 'json_object' },
        seed: Math.floor(Math.random() * 1e9),
      }),
      signal: AbortSignal.timeout(60000),
    });
    if (res.ok) {
      const j = await res.json();
      const parsed = parseJsonLoose(j?.choices?.[0]?.message?.content);
      const ideas = (parsed?.ideas || []).map((x) => String(x).trim()).filter(Boolean);
      if (ideas.length) return ideas.slice(0, count);
    }
  } catch (e) {
    console.warn('Idéer med gratis AI feilet:', e.message);
  }
  const list = [...(cat.examples[language] || cat.examples.en)];
  return list.sort(() => Math.random() - 0.5).slice(0, count);
}

// --------------------------------------------------------------- hoved

export async function generateScript(opts, settings, ctx, hooks = {}) {
  const spec = lengthSpec(opts.length, opts.format);
  if (spec.long) {
    const { raw, provider } = await generateLongScript(opts, settings, ctx, hooks);
    const script = normalizeScript(raw, opts);
    if (!script.scenes.length) throw new Error('Manuset ble tomt');
    script.provider = provider;
    const words = script.scenes.reduce((a, s) => a + s.narration.split(/\s+/).length, 0);
    const chapters = script.scenes.filter((s) => s.chapter).length;
    ctx?.log(`Manus klart: «${script.title}» – ${chapters} kapitler, ${script.scenes.length} scener, ${words} ord (${provider}).`);
    return script;
  }
  const prompts = buildPrompts(opts);
  // Den gratis modellen skriver typisk 25–35 % for langt på korte videoer – be om litt færre ord der.
  const freePrompts = buildPrompts(opts, { wordFactor: prompts.spec.id === 'short' ? 0.8 : 1, free: true });
  const pref = settings.scriptProvider || 'auto';
  const order = [];
  if (claudeEnabled(settings)) order.push('claude');
  if (pref !== 'offline') order.push('pollinations');
  order.push('offline');
  let lastErr;
  for (const provider of order) {
    try {
      let raw;
      if (provider === 'offline') {
        ctx?.log('Bruker enkelt offline-manus (rediger gjerne teksten).');
        raw = offlineScript(opts);
      } else if (provider === 'pollinations' && scriptSections(spec)) {
        // Den gratis AI-en svarer med høyst ca. 1500 tokens, så lengre manus skrives i deler.
        raw = (await generateLongScript(opts, settings, ctx, { ...hooks, only: 'pollinations' })).raw;
      } else {
        const pr = provider === 'claude' ? prompts : freePrompts;
        raw = provider === 'claude' ? await claudeScript(pr, settings, ctx) : await pollinationsScript(pr, settings, ctx);
        raw = await fixLength(provider, pr, raw, settings, ctx);
      }
      const script = normalizeScript(raw, opts);
      if (!script.scenes.length) throw new Error('Manuset ble tomt');
      script.provider = provider;
      const words = script.scenes.reduce((a, s) => a + s.narration.split(/\s+/).length, 0);
      ctx?.log(`Manus klart: «${script.title}» – ${script.scenes.length} scener, ${words} ord (${provider}).`);
      return script;
    } catch (e) {
      if (e?.cancelled) throw e;
      lastErr = e;
      ctx?.log(`Manus med ${provider} feilet: ${e.message}`);
    }
  }
  throw lastErr || new Error('Kunne ikke lage manus');
}

// --------------------------------------------------------------- lange videoer (kapittel for kapittel)
//
// En lang video (20 min – 2 timer) er for mye tekst for ett AI-svar. Derfor:
//   1. AI-en lager en kapittelplan (tittel, beskrivelse, tagger og ett sammendrag per kapittel).
//   2. Hvert kapittel skrives for seg, med hele planen og slutten av forrige kapittel som sammenheng.
// Den gratis AI-en svarer med høyst ca. 1500 tokens. Med den skrives hvert kapittel i deler på høyst
// FREE_AI_PART_WORDS ord, der hver del fortsetter der forrige stoppet. Blir et svar likevel kuttet,
// beholdes de hele scenene, og neste del fortsetter derfra. Vanlige videoer på over ca. 2 minutter
// skrives på samme måte med gratis AI (da i noen få avsnitt, uten synlige kapitler).
// Utkastet lagres etter hvert svar (hooks.saveDraft), så en avbrutt jobb fortsetter der den stoppet.

const OutlineSchema = z.object({
  title: z.string(),
  description: z.string(),
  tags: z.array(z.string()),
  thumbnailText: z.string(),
  visualNotes: z.string(),
  chapters: z.array(z.object({ title: z.string(), summary: z.string() })),
});
const ToonOutlineSchema = OutlineSchema.extend({ cast: CastSchema });

const ChapterListSchema = z.object({
  chapters: z.array(z.object({ title: z.string(), summary: z.string() })),
});

const ChapterSchema = z.object({
  scenes: z.array(
    z.object({
      narration: z.string(),
      imagePrompt: z.string(),
      onScreenText: z.string(),
    }),
  ),
});
const ToonChapterSchema = z.object({
  scenes: z.array(z.object({ narration: z.string(), imagePrompt: z.string(), onScreenText: z.string(), stage: StageSchema })),
});

const PROVIDER_NAME = { claude: 'Claude', pollinations: 'gratis AI' };
const clampNum = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
// Høyst så mange ord manus per AI-svar. Claude skriver et helt kapittel i ett svar.
// Tegnefilm: regien tar også plass i svaret, så den gratis AI-en skriver litt kortere deler.
const partWordsFor = (prov, toon) => (prov === 'claude' ? 4000 : Math.round((FREE_AI_PART_WORDS * (toon ? 0.85 : 1)) / 5) * 5);

function outlinePrompts(opts, plan, cat, lang, { free = false } = {}) {
  const toon = isToon(opts);
  const n = plan.chapters;
  const per = Math.round(plan.words / n);
  const what = plan.long ? 'long-form faceless YouTube documentaries' : 'faceless YouTube videos';
  const why = plan.long
    ? 'People watch videos this long for depth: real stories, context, vivid details, people and turning points – never filler or repetition.'
    : 'Viewers want a strong hook, real substance and a satisfying payoff – never filler or repetition. The script is written in a few sections ("chapters") that viewers do not see.';
  const system = `You are an expert researcher and scriptwriter for successful ${what}. You are planning a ${plan.minutes}-minute video that is read aloud by a text-to-speech voice over a sequence of AI-generated images. ${why}

RULES
- Write the title, description, tags, thumbnailText, chapter titles and chapter summaries in ${lang.llm}. The creator may describe the idea or extra instructions in another language (for example Norwegian): understand them, but everything must be in ${lang.llm}.
- Plan exactly ${n} chapters that together tell ONE coherent story with a clear arc. Chapter 1 hooks the viewer and sets up the big question. The middle chapters go deep: background, causes, key events, people, places, numbers, surprising details, different perspectives and consequences. The final chapter ties everything together with a satisfying conclusion.
- Every chapter covers its own distinct part of the story. No two chapters may cover the same facts or events.
- Each chapter becomes about ${per} words of narration (about ${Math.max(1, Math.round(per / 145))} minutes), so give every chapter enough concrete material.
- chapter title: at most 5 words, intriguing, works as a YouTube chapter name. No numbering.
- chapter summary: 3–5 sentences that list the concrete facts, events, people, places, dates and moments the chapter covers.
- visualNotes: brief descriptions of the main recurring ${toon ? 'places, eras and objects (the backgrounds)' : 'characters, places and objects (appearance, clothing, era, colors)'}, so all images in the video stay consistent. Use an empty string if not relevant.
- title: a curiosity-driven YouTube title, max 70 characters, honest (no fake claims).
- description: 2–4 sentences for the YouTube description, followed by a line with 3–5 relevant hashtags. Do not list the chapters (they are added automatically).
- tags: 8–15 search tags.
- thumbnailText: 2–4 punchy words for the thumbnail.
- Facts must be accurate. Do not invent quotes, statistics or sources. Clearly separate speculation from fact.
- Keep the content suitable for a general YouTube audience.
${toon ? `\n${TOON_INTRO}\n${castRules(maxCast(plan, free))}\n` : ''}
CATEGORY STYLE (${cat.name})
${cat.brief}

Return ONLY a JSON object with this shape:
{"title": string, "description": string, "tags": string[], "thumbnailText": string, "visualNotes": string, ${toon ? `${TOON_CAST_SHAPE}, ` : ''}"chapters": [{"title": string, "summary": string}]}`;

  const user = `Video idea: ${opts.idea}
Category: ${cat.name}
Format: ${plan.long ? 'long-form ' : ''}YouTube video (16:9), about ${plan.minutes} minutes (about ${plan.words} words of narration in total)${toon ? ', animated 2D cartoon with talking characters' : ''}
Narration language: ${lang.llm}
Chapters: exactly ${n}${opts.extra ? `\nExtra instructions from the creator: ${opts.extra}` : ''}`;
  return { system, user };
}

/**
 * Prompt for ett kapittel – eller én del av et kapittel når det skrives i flere svar.
 * part: { no, total, soFar } – delnummer (fra 0), antatt antall deler og teksten som er skrevet så langt.
 */
function chapterPrompts(opts, plan, cat, lang, outline, i, target, prevTail, part = { no: 0, total: 1, soFar: '' }) {
  const toon = isToon(opts);
  const n = outline.chapters.length;
  const ch = outline.chapters[i];
  const first = i === 0;
  const last = i === n - 1;
  const multi = part.total > 1;
  const opening = part.no === 0;
  const closing = part.no >= part.total - 1;
  const per = WORDS_PER_LONG_SCENE;
  const minS = Math.max(multi ? 2 : 3, Math.round(target / (per * 1.25)));
  const maxS = Math.max(minS + 2, Math.round(target / (per * 0.8)));
  const unit = multi ? 'part' : 'chapter';
  const what = plan.long ? 'long-form faceless YouTube documentaries' : 'faceless YouTube videos';
  const start = !opening
    ? 'Continue EXACTLY where "THE CHAPTER SO FAR" stops, as if there were no break: do not repeat, summarize or restart anything already written, and never greet the viewer.'
    : first
      ? 'This is the FIRST chapter: scene 1 is a powerful hook (a gripping question or a shocking statement). Never start with greetings like "Hello" or "Welcome back". Then make the viewer curious about the journey ahead.'
      : 'Begin with a natural transition from where the previous chapter ended. Never greet the viewer and never restart the video.';
  const ending = last
    ? 'This is the FINAL chapter: bring the whole story together, end with a satisfying conclusion, and finish with one short, natural sentence inviting viewers to comment or subscribe.'
    : 'End the chapter with a line that makes the viewer want to keep watching. Do not conclude the whole video and do not ask viewers to subscribe.';
  const end = !closing
    ? `Do NOT end the chapter in this part: stop at a natural point – the next part continues from there. This part covers roughly section ${part.no + 1} of ${part.total} of the chapter's material, in order.`
    : multi
      ? `This is the LAST part of the chapter: cover the rest of its material, then end the chapter. ${ending}`
      : ending;
  const system = `You are an expert scriptwriter for successful ${what}. You are writing ${multi ? `PART ${part.no + 1} of ${part.total} of ONE chapter` : 'ONE chapter'} of a ${plan.minutes}-minute video. The narration is read aloud by a text-to-speech voice over a sequence of AI-generated images. Write like a great documentary narrator: concrete, vivid and engaging, with smooth transitions, curiosity and real substance – never filler, and never repeat what other chapters cover.

RULES
- Write ALL narration in ${lang.llm}. Write every imagePrompt in English (image models understand English best).
- Narration is pure spoken text: no stage directions, no emojis, no markdown, no speaker labels, no sound cues, no hashtags, no URLs, no chapter headings.
- Avoid symbols and abbreviations that sound odd when read aloud; write them out (e.g. "percent", "kilometers").
- Length: about ${target} words of narration in this ${unit} (stay within ±10%). The video must reach its full length, so do not write less.
- Split the ${unit} into ${minS}–${maxS} scenes. Each scene is 2–4 sentences (about ${per} words) that belong with ONE image.
- Write only this chapter, following its plan. Do not retell earlier chapters and do not cover what later chapters will cover.
- ${start}
- ${end}
${
    toon
      ? `${TOON_IMAGE_RULE}\n${STAGE_RULES}\n  - Use ONLY the ids from the CAST list.`
      : '- imagePrompt: a vivid, concrete description of ONE image for an image generator: main subject, setting, action, lighting, mood and camera angle, 15–40 words. Never ask for text, letters, captions, logos or watermarks in the image. If a character appears in several scenes, repeat the same appearance details every time. Compose for a wide 16:9 frame.'
  }
- onScreenText: an optional short overlay of at most 5 words that adds value (a year, a number, a place, a key term). Use it in roughly a quarter of the scenes; otherwise use an empty string.
- Facts must be accurate. Do not invent quotes, statistics or sources. Clearly separate speculation from fact.
- Keep the content suitable for a general YouTube audience.

CATEGORY STYLE (${cat.name})
${cat.brief}

Return ONLY a JSON object with this shape:
{"scenes": [{"narration": string, "imagePrompt": string, "onScreenText": string${toon ? `, ${TOON_STAGE_SHAPE}` : ''}}]}`;

  const planText = outline.chapters.map((c, k) => `${k + 1}. ${c.title}${c.summary ? ` – ${c.summary}` : ''}`).join('\n');
  const context =
    !opening && part.soFar
      ? `\nTHE CHAPTER SO FAR (continue directly after its last sentence – do not repeat it):\n"""\n${part.soFar}\n"""\n`
      : prevTail
        ? `\nThe previous chapter ended like this: "${prevTail}"\n`
        : '';
  const user = `Video idea: ${opts.idea}
Video title: ${outline.title}
Narration language: ${lang.llm}${opts.extra ? `\nExtra instructions from the creator: ${opts.extra}` : ''}

CHAPTER PLAN (${n} chapters)
${planText}
${outline.visualNotes ? `\nVISUAL NOTES (keep the images consistent)\n${outline.visualNotes}\n` : ''}${toon && outline.cast?.length ? `\nCAST (use these ids in stage.cast; the first one is the narrator host)\n${castList(outline.cast)}\n` : ''}${context}
Now write ${multi ? `part ${part.no + 1} of ${part.total} of ` : ''}chapter ${i + 1} of ${n}: "${ch.title}".
What this chapter covers: ${ch.summary || ch.title}
Target: about ${target} words of narration in ${minS}–${maxS} scenes.`;
  return { system, user, minS, maxS };
}

function cleanOutline(o, spec) {
  const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  const chapters = (Array.isArray(o?.chapters) ? o.chapters : [])
    .map((c) => ({
      title: str(typeof c === 'string' ? c : c?.title || c?.name, 120)
        .replace(/^(chapter|part|kapittel|del)\s*\d+\s*[:.–—-]\s*/i, '')
        .replace(/^\d+\s*[:.)–—-]\s*/, '')
        .slice(0, 80),
      summary: str(c?.summary || c?.description || c?.content, 1500),
    }))
    .filter((c) => c.title)
    .slice(0, spec.chapters + 4);
  return {
    title: str(o?.title, 100),
    description: str(o?.description, 4000),
    tags: Array.isArray(o?.tags) ? o.tags : typeof o?.tags === 'string' ? o.tags.split(',') : [],
    thumbnailText: str(o?.thumbnailText || o?.thumbnail_text, 40),
    visualNotes: str(typeof o?.visualNotes === 'string' ? o.visualNotes : JSON.stringify(o?.visualNotes || ''), 1500).replace(/^""$/, ''),
    ...(Array.isArray(o?.cast) ? { cast: normalizeCast(o.cast) } : {}),
    chapters,
  };
}

function cleanChapterScenes(raw) {
  const list = Array.isArray(raw?.scenes) ? raw.scenes : [];
  return list
    .filter((s) => s && typeof s.narration === 'string' && cleanForSpeech(s.narration).length > 1)
    .map((s) => ({
      narration: String(s.narration),
      imagePrompt: typeof s.imagePrompt === 'string' ? s.imagePrompt : typeof s.image_prompt === 'string' ? s.image_prompt : '',
      onScreenText: typeof s.onScreenText === 'string' ? s.onScreenText : '',
      ...(s.stage && typeof s.stage === 'object' ? { stage: s.stage } : {}),
    }));
}

/** De siste setningene i et kapittel, så neste kapittel kan fortsette naturlig. */
function chapterTail(scenes, maxChars = 420) {
  let text = '';
  for (let k = scenes.length - 1; k >= 0 && text.length < maxChars; k--) text = `${scenes[k].narration} ${text}`.trim();
  return text.length > maxChars ? `…${text.slice(-maxChars).replace(/^\S*\s/, '')}` : text;
}

async function generateLongScript(opts, settings, ctx, { draft = null, saveDraft = () => {}, only = null } = {}) {
  const spec = lengthSpec(opts.length, opts.format);
  const cat = getCategory(opts.categoryId);
  const lang = LANGUAGES.find((l) => l.id === opts.language) || LANGUAGES[0];
  const toon = isToon(opts);
  const providers = [];
  if (only) providers.push(only);
  else {
    if (claudeEnabled(settings)) providers.push('claude');
    if ((settings.scriptProvider || 'auto') !== 'offline') providers.push('pollinations');
  }
  if (!providers.length) {
    throw new Error('Lange videoer trenger en tekst-AI. Velg «Automatisk» eller «Gratis AI» som manuskilde under Innstillinger.');
  }
  // Lange videoer: kapitlene fra lengdevalget. Vanlige videoer (gratis AI): noen få avsnitt uten synlige kapitler.
  const plan = { ...spec, chapters: spec.long ? spec.chapters : scriptSections(spec) };
  const noun = spec.long ? ['kapittel', 'kapitler'] : ['avsnitt', 'avsnitt'];
  let claudeFails = 0;
  // Prøver AI-ene i rekkefølge. Feiler Claude to ganger, brukes bare gratis AI resten av manuset.
  const call = async (req) => {
    let lastErr;
    for (const prov of [...providers]) {
      try {
        const out = prov === 'claude' ? await claudeCall(req, settings, ctx) : await pollinationsCall({ ...req, salvage: true }, settings, ctx);
        const problem = req.validate(out);
        if (problem) throw new Error(problem);
        return { out, prov, truncated: Boolean(out?.[TRUNCATED]) };
      } catch (e) {
        if (e?.cancelled) throw e;
        ctx?.check?.();
        lastErr = e;
        ctx?.log(`${req.label} med ${PROVIDER_NAME[prov]} feilet: ${e.message}`);
        if (prov === 'claude' && ++claudeFails >= 2 && providers.length > 1) providers.splice(providers.indexOf('claude'), 1);
      }
    }
    throw new Error(
      `${req.label} feilet: ${lastErr?.message || 'ukjent feil'}. Prøv igjen om litt – det som allerede er skrevet, beholdes.`,
    );
  };

  // 1) Plan (kapitler eller avsnitt)
  let d = draft?.outline?.chapters?.length ? { ...draft, chapters: [...(draft.chapters || [])] } : null;
  if (!d) {
    const planLabel = spec.long ? 'Planlegger kapitlene' : 'Planlegger manuset';
    const pr = outlinePrompts(opts, plan, cat, lang, { free: providers[0] !== 'claude' });
    const validate = (o) => (cleanOutline(o, plan).chapters.length >= Math.min(3, plan.chapters) ? null : 'Planen manglet kapitler');
    const planDetail = spec.long ? `${plan.chapters} kapitler` : '';
    ctx?.progress(0.01, `${planLabel} …`, planDetail);
    const outlineSchema = toon ? ToonOutlineSchema : OutlineSchema;
    const first = await call({ ...pr, schema: outlineSchema, validate, label: planLabel, detail: planDetail });
    let outline = cleanOutline(first.out, plan);
    const want = plan.chapters;
    // Ble svaret kuttet (gratis AI), bes det om resten av kapitlene i planen.
    let res = first;
    for (let k = 0; res.truncated && outline.chapters.length < want && k < 3; k++) {
      const have = outline.chapters.length;
      ctx?.log(`Planen ble kuttet etter ${have} av ${want} ${noun[1]} – ber om resten …`);
      const history = [
        { role: 'assistant', content: JSON.stringify(outline) },
        {
          role: 'user',
          content: `Your answer was cut off after chapter ${have}. Continue the same plan: return ONLY a JSON object {"chapters": [{"title": string, "summary": string}]} with the remaining ${want - have} chapters (chapter ${have + 1} to ${want}), following the same story arc and ending with the final chapter. Keep each summary to 2–4 sentences.`,
        },
      ];
      try {
        res = await call({
          ...pr,
          history,
          schema: ChapterListSchema,
          validate: (o) => (cleanOutline(o, plan).chapters.length ? null : 'Planen manglet kapitler'),
          label: `${planLabel} (resten)`,
        });
      } catch (e) {
        if (e?.cancelled) throw e;
        ctx?.log(`Beholder planen med ${have} ${noun[1]}.`);
        break;
      }
      outline.chapters.push(...cleanOutline(res.out, plan).chapters.slice(0, want - have));
    }
    if (!first.truncated && outline.chapters.length < Math.ceil(want * 0.75)) {
      ctx?.log(`Planen fikk ${outline.chapters.length} ${noun[1]} – ber om ${want} …`);
      const history = [
        { role: 'assistant', content: JSON.stringify(first.out) },
        {
          role: 'user',
          content: `You planned ${outline.chapters.length} chapters, but exactly ${want} are required. Return the complete JSON object again with exactly ${want} chapters.`,
        },
      ];
      try {
        const again = await call({ ...pr, history, schema: outlineSchema, validate, label: `${planLabel} (justerer)` });
        const o2 = cleanOutline(again.out, plan);
        if (o2.chapters.length > outline.chapters.length) outline = { ...o2, cast: o2.cast?.length ? o2.cast : outline.cast };
      } catch (e) {
        if (e?.cancelled) throw e;
        ctx?.log(`Beholder planen med ${outline.chapters.length} ${noun[1]}.`);
      }
    }
    if (!outline.title) outline.title = String(opts.idea).slice(0, 100);
    // Tegnefilm uten figurer fra AI-en: kategoriens programleder.
    if (toon && !outline.cast?.length) outline.cast = defaultCast(opts.categoryId);
    d = { outline, chapters: [], provider: first.prov };
    saveDraft(d);
    ctx?.log(
      spec.long
        ? `Kapittelplan klar: «${outline.title}» – ${outline.chapters.length} kapitler.`
        : `Plan klar: «${outline.title}» – skrives i ${outline.chapters.length} avsnitt.`,
    );
  } else {
    ctx?.log(`Fortsetter manuset der det stoppet: ${d.chapters.length} av ${d.outline.chapters.length} ${noun[1]} er skrevet.`);
  }

  // 2) Kapitlene, ett om gangen – med gratis AI i flere deler
  const outline = d.outline;
  if (toon && !outline.cast?.length) outline.cast = defaultCast(opts.categoryId);
  const n = outline.chapters.length;
  const base = spec.words / n;
  const chapterSchema = toon ? ToonChapterSchema : ChapterSchema;
  const words = (scenes) => scenes.reduce((a, s) => a + String(s.narration || '').split(/\s+/).filter(Boolean).length, 0);
  const validate = (o) => (cleanChapterScenes(o).length >= 1 ? null : 'Kapittelet manglet scener');
  for (let i = d.chapters.length; i < n; i++) {
    ctx?.check?.();
    const ch = outline.chapters[i];
    const written = d.chapters.reduce((a, c) => a + words(c.scenes), 0);
    // Ble tidligere kapitler for korte (eller lange), justeres målet for resten.
    const target = Math.round(clampNum((spec.words - written) / (n - i), base * 0.8, base * 1.35) / 5) * 5;
    const prevTail = i > 0 ? chapterTail(d.chapters[i - 1].scenes) : '';
    const name = `${noun[0]} ${i + 1} av ${n}`;
    // Et påbegynt kapittel fra en avbrutt kjøring fortsetter der det stoppet.
    const resume = d.partial?.index === i && Array.isArray(d.partial.scenes);
    let scenes = resume ? [...d.partial.scenes] : [];
    let parts = resume ? d.partial.parts || 1 : 0;
    let ended = false;
    let firstWhole = false; // hele kapitlet kom i ett svar
    let lastPr = null;
    const maxParts = parts + Math.ceil(target / partWordsFor('pollinations', toon)) + 3;
    while (!ended && parts < maxParts) {
      ctx?.check?.();
      const have = words(scenes);
      const left = Math.max(0, target - have);
      const per = partWordsFor(providers[0], toon);
      const remaining = Math.max(1, Math.ceil(left / per));
      // Minst ca. 100 ord, så den siste delen alltid kan avslutte kapitlet ordentlig.
      const partWords = Math.max(100, Math.round(left / remaining / 5) * 5);
      const part = { no: parts, total: parts + remaining, soFar: parts ? scenes.map((s) => s.narration).join(' ') : '' };
      const detail = `«${ch.title}» · ca. ${target} ord${part.total > 1 ? ` · del ${part.no + 1} av ${part.total}` : ''}`;
      ctx?.progress(0.04 + 0.96 * ((i + Math.min(0.95, have / Math.max(1, target))) / n), `Skriver ${name} …`, detail);
      const pr = chapterPrompts(opts, plan, cat, lang, outline, i, partWords, prevTail, part);
      lastPr = pr;
      const label = `Skriver ${name}${part.total > 1 ? ` (del ${part.no + 1} av ${part.total})` : ''}`;
      const res = await call({ ...pr, schema: chapterSchema, validate, label, detail });
      const got = cleanChapterScenes(res.out);
      scenes.push(...got);
      parts++;
      d.provider = res.prov;
      if (parts === 1 && part.total === 1 && !res.truncated) firstWhole = true;
      ended = remaining === 1 && !res.truncated;
      if (res.truncated) ctx?.log(`Svaret ble kuttet ved maks lengde – beholder ${got.length} hele scener og fortsetter der teksten stoppet.`);
      if (!ended) {
        d.partial = { index: i, scenes, parts };
        saveDraft(d);
      }
    }
    if (!ended) ctx?.log(`${name[0].toUpperCase()}${name.slice(1)} fikk ingen tydelig avslutning – beholder teksten som den er.`);
    let w = words(scenes);
    // For kort, og skrevet i ett svar? Be om en lengre versjon én gang (beholder den som er nærmest målet).
    if (firstWhole && w < target * 0.75) {
      ctx?.log(`${name[0].toUpperCase()}${name.slice(1)} ble ${w} ord (mål ≈ ${target}) – ber om en lengre versjon …`);
      const history = [
        { role: 'assistant', content: JSON.stringify({ scenes }) },
        {
          role: 'user',
          content: `Your chapter has ${w} words of narration, but it must be about ${target} words (±10%). Rewrite the COMPLETE chapter to about ${target} words in ${lastPr.minS}–${lastPr.maxS} scenes: add vivid, accurate details, context, examples and more scenes, but keep the same story, opening and ending. Return ONLY the complete JSON object in the same shape.`,
        },
      ];
      try {
        const again = await call({ ...lastPr, history, schema: chapterSchema, validate, label: `Gjør ${name} lengre` });
        const s2 = cleanChapterScenes(again.out);
        const w2 = words(s2);
        if (!again.truncated && Math.abs(w2 - target) < Math.abs(w - target)) {
          scenes = s2;
          w = w2;
        }
      } catch (e) {
        if (e?.cancelled) throw e;
        ctx?.log(`Beholder den korte versjonen av ${name}.`);
      }
    }
    d.chapters.push({ title: ch.title, scenes });
    delete d.partial;
    saveDraft(d);
    ctx?.log(`${name[0].toUpperCase()}${name.slice(1)} ferdig: «${ch.title}» – ${w} ord, ${scenes.length} scener${parts > 1 ? ` (${parts} deler)` : ''}.`);
  }

  // Kapittelmerke på første scene i hvert kapittel (bare lange videoer har synlige kapitler).
  const scenes = [];
  for (const c of d.chapters) c.scenes.forEach((s, k) => scenes.push(k === 0 && spec.long ? { ...s, chapter: c.title } : s));
  return {
    raw: { title: outline.title, description: outline.description, tags: outline.tags, thumbnailText: outline.thumbnailText, ...(toon ? { cast: outline.cast } : {}), scenes },
    provider: d.provider || 'pollinations',
  };
}

// --------------------------------------------------------------- lyddesign (stemningslyd og lydeffekter)
//
// AI-en velger bakgrunnslyd og noen få lydeffekter for hver scene ut fra fortellingen og bildet.
// Beskrivelsene sendes videre til lyd-AI-en på skjermkortet. Planen lages for scener som mangler den,
// i biter (gratis AI: 18 scener per svar), og skjer mens stemmen og bildene lages.

const SoundPlanSchema = z.object({
  scenes: z.array(
    z.object({
      n: z.number().int(),
      ambience: z.string(),
      effects: z.array(z.object({ sound: z.string(), word: z.string() })),
    }),
  ),
});

const SOUND_SYSTEM =
  'You are the sound designer for narrated YouTube videos. For every scene you choose the background sound and a few short sound effects, so the video feels alive. ' +
  'Your descriptions are fed to a text-to-audio AI, so describe concrete, physical sounds in plain English. Reply with ONLY JSON.';

/** Finner ordet i fortellingen som AI-ens ord peker på (eksakt, ellers bøyd form med samme stamme). */
export function matchWord(word, words) {
  const w = normWord(String(word || '').split(/\s+/)[0]);
  if (!w) return '';
  if (words.includes(w)) return w;
  if (w.length >= 4) {
    const stem = w.slice(0, Math.max(4, w.length - 3));
    const hit = words.find((x) => x.length >= 4 && (x.startsWith(stem) || w.startsWith(x.slice(0, Math.max(4, x.length - 3)))));
    if (hit) return hit;
  }
  return '';
}

export function soundPrompt({ title, categoryName, cartoon }, items, prevAmbience) {
  const lines = items.map(({ n, s }) => {
    const parts = [`${n}. Narration: "${String(s.narration).replace(/\s+/g, ' ').slice(0, 420)}"`];
    if (s.imagePrompt) parts.push(`Shown: ${String(s.imagePrompt).replace(/\s+/g, ' ').slice(0, 160)}`);
    if (cartoon && s.stage?.action) parts.push(`Character action: ${s.stage.action}`);
    if (cartoon && s.stage?.set && s.stage.set !== 'none') parts.push(`Object in the scene: ${s.stage.set === 'campfire' ? 'a burning campfire' : s.stage.set}`);
    return parts.join(' | ');
  });
  return `VIDEO: "${title}" (${categoryName})

For each scene choose:
- "ambience": the continuous background sound of the place or situation shown, 5-14 words with concrete sound sources. Examples: "busy city street, cars passing by, distant car horns", "strong wind over open grassland, distant birds", "crackling campfire at night, crickets chirping", "quiet stone hall, faint echoes, torches crackling". Use "" only when a scene has no physical place at all (pure explanation) - then the music carries it.
- Use the EXACT same ambience text for consecutive scenes that stay in the same place, so the sound continues smoothly. Change it when the place changes.
- "effects": 0-2 short sound effects for EVENTS in the narration - something that happens, moves, breaks, burns, falls or makes noise. Example: narration "...the city gates were smashed and Rome burned..." -> {"sound": "heavy wooden gates smashed open", "word": "smashed"}, {"sound": "roaring fire, crackling flames", "word": "burned"}. Other good effects: "a car speeding past", "swords clashing", "a crowd gasps", "a horse neighs"${cartoon ? ', "footsteps on gravel" when a character walks' : ''}. "word" must be ONE word copied exactly from that scene's narration, at the moment the sound should start. No effects for objects that just sit there, and none for abstract sentences.
- Never music, singing or speech with words. Match the time period: no engines, cars or phones before about 1900, no swords in modern scenes.${
    cartoon
      ? '\n- This is a 2D cartoon: what you name in the ambience is also DRAWN moving in the background - weather (rain, snow, thunder, fog, wind), birds, traffic (cars, carts, horses), smoke and fire. So name those when they fit the place, era and time of day, and say "night" for night scenes. Effects with something that moves past (a car, a cart, galloping horses, a plane, birds flying off) or with thunder or an explosion are animated exactly when they sound.'
      : ''
  }
${prevAmbience ? `\nThe scene just before these had the ambience "${prevAmbience}" - reuse it if the place is the same.\n` : ''}
SCENES
${lines.join('\n')}

Reply with JSON: {"scenes": [{"n": number, "ambience": string, "effects": [{"sound": string, "word": string}]}]} - exactly one entry per scene above, with the same n.`;
}

/**
 * Lager lydplaner for scenene. Returnerer Map(scene-id -> {ambience, effects}) for scenene som fikk en plan
 * (kan være færre enn alle hvis AI-en feiler underveis), eller en tom Map uten AI (offline).
 */
export async function planSounds({ scenes, title, categoryId, animation }, settings, ctx) {
  const out = new Map();
  if (!scenes.length) return out;
  const pref = settings.scriptProvider || 'auto';
  const claude = claudeEnabled(settings);
  if (!claude && pref === 'offline') return out;
  const cat = getCategory(categoryId);
  const info = { title: title || '', categoryName: cat.name, cartoon: animation === 'cartoon' };
  const size = claude ? 60 : 18;
  let prevAmbience = '';
  for (let i = 0; i < scenes.length; i += size) {
    ctx?.check();
    const items = scenes.slice(i, i + size).map((s, k) => ({ n: k + 1, s }));
    const user = soundPrompt(info, items, prevAmbience);
    const label = scenes.length > size ? `Planlegger lyd for scene ${i + 1}–${Math.min(scenes.length, i + size)}` : 'Planlegger lyd';
    const validate = (p) => (Array.isArray(p?.scenes) && p.scenes.length ? null : 'Svaret manglet scener');
    let raw = null;
    if (claude) {
      try {
        raw = await claudeCall({ system: SOUND_SYSTEM, user, schema: SoundPlanSchema, label }, settings, ctx);
        if (validate(raw)) raw = null;
      } catch (e) {
        if (e?.cancelled) throw e;
        ctx?.log(`Lydplan med Claude feilet: ${e.message}`);
      }
    }
    if (!raw && pref !== 'offline') {
      raw = await pollinationsCall({ system: SOUND_SYSTEM, user, label, attempts: 3, validate }, settings, ctx);
    }
    const list = raw.scenes;
    for (const it of items) {
      const r = list.find((x) => Number(x?.n) === it.n) ?? list[it.n - 1];
      const snd = cleanSound(r) || { ambience: '', effects: [] };
      // Ordet effekten starter på må finnes i fortellingen (bøyde former godtas, f.eks. «burn» → «burned»);
      // ellers starter den like etter at scenen begynner.
      const words = String(it.s.narration).split(/\s+/).map(normWord).filter(Boolean);
      snd.effects = snd.effects.map((e) => ({ ...e, word: matchWord(e.word, words) }));
      out.set(it.s.id, snd);
      prevAmbience = snd.ambience;
    }
  }
  return out;
}
