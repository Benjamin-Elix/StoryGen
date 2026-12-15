// Lagring av prosjekter: data/projects/<id>/project.json + filer (lyd, bilder, video).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { PROJECTS_DIR } from './config.js';

const ID_RE = /^[a-z0-9-]{6,64}$/;

export function newId() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(
    d.getSeconds(),
  )}-${crypto.randomBytes(3).toString('hex')}`;
}

export function validId(id) {
  return typeof id === 'string' && ID_RE.test(id);
}

export function projectDir(id) {
  if (!validId(id)) throw new Error('Ugyldig prosjekt-id');
  return path.join(PROJECTS_DIR, id);
}

export function projectPath(id, ...rel) {
  const base = projectDir(id);
  const full = path.resolve(base, ...rel);
  if (!full.startsWith(base)) throw new Error('Ugyldig filsti');
  return full;
}

export function createProject(data) {
  const id = newId();
  const dir = projectDir(id);
  fs.mkdirSync(path.join(dir, 'audio'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
  const now = new Date().toISOString();
  const p = { id, createdAt: now, updatedAt: now, status: 'draft', ...data };
  saveProject(p);
  return p;
}

export function getProject(id) {
  if (!validId(id)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(projectDir(id), 'project.json'), 'utf8'));
  } catch {
    return null;
  }
}

export function saveProject(p) {
  p.updatedAt = new Date().toISOString();
  const file = path.join(projectDir(p.id), 'project.json');
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(p, null, 2));
  fs.renameSync(tmp, file);
  return p;
}

export function updateProject(id, fn) {
  const p = getProject(id);
  if (!p) throw new Error('Prosjektet finnes ikke');
  const r = fn(p);
  return saveProject(r || p);
}

export function listProjects() {
  let ids = [];
  try {
    ids = fs.readdirSync(PROJECTS_DIR).filter(validId);
  } catch {
    ids = [];
  }
  const out = [];
  for (const id of ids) {
    const p = getProject(id);
    if (!p) continue;
    out.push(summary(p));
  }
  out.sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1));
  return out;
}

export function summary(p) {
  const firstImage = p.assets?.scenes ? Object.values(p.assets.scenes).find((s) => s.image)?.image : null;
  return {
    id: p.id,
    title: p.script?.title || p.idea,
    idea: p.idea,
    categoryId: p.categoryId,
    format: p.format,
    length: p.length,
    language: p.language,
    status: p.status,
    duration: p.timeline?.duration || null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
    thumb: p.outputs?.thumbnail || firstImage || null,
    hasVideo: Boolean(p.outputs?.video),
  };
}

export function deleteProject(id) {
  const dir = projectDir(id);
  fs.rmSync(dir, { recursive: true, force: true });
}

export function slugify(s, max = 60) {
  return (
    String(s || 'video')
      .normalize('NFKD')
      .replace(/[æÆ]/g, 'ae')
      .replace(/[øØ]/g, 'o')
      .replace(/[åÅ]/g, 'a')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase()
      .slice(0, max) || 'video'
  );
}

export function hash(...parts) {
  return crypto.createHash('sha1').update(parts.map((x) => JSON.stringify(x ?? null)).join('|')).digest('hex').slice(0, 16);
}
