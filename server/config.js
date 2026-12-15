import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const FONTS_DIR = path.join(PUBLIC_DIR, 'fonts');
export const DATA_DIR = process.env.STORYGEN_DATA ? path.resolve(process.env.STORYGEN_DATA) : path.join(ROOT, 'data');
export const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
export const CACHE_DIR = path.join(DATA_DIR, 'cache');
export const GPU_DIR = path.join(ROOT, 'gpu');
export const PORT = Number(process.env.PORT || 3000);
export const HOST = process.env.HOST || '127.0.0.1';

for (const d of [DATA_DIR, PROJECTS_DIR, CACHE_DIR]) fs.mkdirSync(d, { recursive: true });
