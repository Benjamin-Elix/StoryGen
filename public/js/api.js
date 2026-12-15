// Kall mot StoryGen-serveren.

export async function api(method, url, body) {
  const opt = { method, headers: {} };
  if (body !== undefined) {
    opt.headers['Content-Type'] = 'application/json';
    opt.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(url, opt);
  } catch {
    throw new Error('Får ikke kontakt med StoryGen-serveren. Kjører den fortsatt? (start.bat)');
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (!res.ok) throw new Error(data?.error || `Serverfeil (${res.status})`);
  return data;
}

export const GET = (url) => api('GET', url);
export const POST = (url, body = {}) => api('POST', url, body);
export const PUT = (url, body = {}) => api('PUT', url, body);
export const DEL = (url) => api('DELETE', url);

let metaPromise = null;
export function getMeta(force = false) {
  if (!metaPromise || force) {
    metaPromise = GET('/api/meta').catch((e) => {
      metaPromise = null;
      throw e;
    });
  }
  return metaPromise;
}

export const fileUrl = (projectId, rel, version) =>
  `/files/${encodeURIComponent(projectId)}/${String(rel)
    .split('/')
    .map(encodeURIComponent)
    .join('/')}${version ? `?v=${encodeURIComponent(version)}` : ''}`;

export const downloadUrl = (projectId, kind) => `/api/projects/${encodeURIComponent(projectId)}/download/${kind}`;
