import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { validVoice } from '../public/shared/voices.js';

const FILE = path.join(DATA_DIR, 'settings.json');

export const DEFAULT_SETTINGS = {
  anthropicApiKey: '',
  anthropicModel: 'claude-opus-5-5',
  pollinationsKey: '',
  scriptProvider: 'auto', // auto | claude | pollinations | offline
  imageProvider: 'auto', // auto | local | pollinations | procedural
  autoStartGpu: true,
  sharpImages: true, // lokal GPU: bildet forstørres 1,5× og modellen tegner inn detaljene (skarpere, ca. 2,5 s mer per bilde)
  channelName: '',
  encoder: 'auto', // auto | nvenc | x264
  resolution: '1080', // 1080 | 720
  fps: 30,
  defaultCaptionStyle: 'pop',
  defaultFormat: 'landscape',
  defaultVoice: '', // fast hovedstemme ('' = forslag ut fra kategorien)
};

let cache = null;

export function getSettings() {
  if (!cache) {
    let saved = {};
    try {
      saved = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    } catch {
      saved = {};
    }
    cache = { ...DEFAULT_SETTINGS, ...saved };
  }
  const s = { ...cache };
  if (!s.anthropicApiKey && process.env.ANTHROPIC_API_KEY) s.anthropicApiKey = process.env.ANTHROPIC_API_KEY;
  if (!s.pollinationsKey && process.env.POLLINATIONS_KEY) s.pollinationsKey = process.env.POLLINATIONS_KEY;
  return s;
}

export function saveSettings(patch) {
  const cur = { ...DEFAULT_SETTINGS, ...(cache || {}) };
  for (const [k, v] of Object.entries(patch || {})) {
    if (!(k in DEFAULT_SETTINGS)) continue;
    // Tomme nøkkelfelt fra skjemaet betyr "ikke endre" – bruk "-" for å slette.
    if ((k === 'anthropicApiKey' || k === 'pollinationsKey') && (v === undefined || v === null || v === '')) continue;
    cur[k] = (k === 'anthropicApiKey' || k === 'pollinationsKey') && v === '-' ? '' : v;
  }
  cur.fps = [24, 25, 30, 60].includes(Number(cur.fps)) ? Number(cur.fps) : 30;
  if (cur.defaultVoice && !validVoice(cur.defaultVoice)) cur.defaultVoice = '';
  cache = cur;
  fs.writeFileSync(FILE, JSON.stringify(cur, null, 2));
  return getSettings();
}

const mask = (k) => (k ? `••••${String(k).slice(-4)}` : '');

export function publicSettings() {
  const s = getSettings();
  return {
    ...s,
    anthropicApiKey: mask(s.anthropicApiKey),
    pollinationsKey: mask(s.pollinationsKey),
    hasAnthropicKey: Boolean(s.anthropicApiKey),
    hasPollinationsKey: Boolean(s.pollinationsKey),
  };
}
