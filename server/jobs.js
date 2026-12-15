// Enkel jobbkø: én jobb om gangen per prosjekt, og tunge jobber (rendering/bilder på GPU)
// kjøres én og én globalt så maskinen ikke overbelastes.
import crypto from 'node:crypto';

const jobs = new Map(); // projectId -> job
const heavyQueue = [];
let heavyRunning = false;

export class CancelledError extends Error {
  constructor() {
    super('Avbrutt');
    this.cancelled = true;
  }
}

function publicJob(j) {
  if (!j) return null;
  return {
    id: j.id,
    kind: j.kind,
    status: j.status,
    progress: j.progress,
    stage: j.stage,
    detail: j.detail,
    log: j.log.slice(-40),
    error: j.error,
    startedAt: j.startedAt,
    finishedAt: j.finishedAt,
    queued: j.queued,
  };
}

export function getJob(projectId) {
  return publicJob(jobs.get(projectId));
}

export function isRunning(projectId) {
  const j = jobs.get(projectId);
  return Boolean(j && (j.status === 'running' || j.status === 'queued'));
}

export function cancelJob(projectId) {
  const j = jobs.get(projectId);
  if (j && (j.status === 'running' || j.status === 'queued')) {
    j.cancelled = true;
    j.stage = 'Avbryter …';
    for (const fn of j.onCancel) {
      try {
        fn();
      } catch {
        /* ignorer */
      }
    }
    return true;
  }
  return false;
}

async function acquireHeavy(job) {
  if (!heavyRunning) {
    heavyRunning = true;
    return;
  }
  job.queued = true;
  job.stage = 'Venter i kø (en annen video lages nå) …';
  await new Promise((resolve) => heavyQueue.push(resolve));
  job.queued = false;
}

function releaseHeavy() {
  const next = heavyQueue.shift();
  if (next) next();
  else heavyRunning = false;
}

/**
 * Starter en jobb. `fn(ctx)` får:
 *  ctx.progress(0..1, stage?, detail?)  ctx.log(msg)  ctx.check()  ctx.onCancel(fn)  ctx.cancelled
 */
export function startJob(projectId, kind, fn, { heavy = true } = {}) {
  if (isRunning(projectId)) throw new Error('Det kjører allerede en jobb for dette prosjektet');
  const job = {
    id: crypto.randomBytes(4).toString('hex'),
    projectId,
    kind,
    status: 'running',
    progress: 0,
    stage: 'Starter …',
    detail: '',
    log: [],
    error: null,
    startedAt: Date.now(),
    finishedAt: null,
    cancelled: false,
    queued: false,
    onCancel: [],
  };
  jobs.set(projectId, job);
  const ctx = {
    progress(p, stage, detail) {
      if (typeof p === 'number' && Number.isFinite(p)) job.progress = Math.max(0, Math.min(1, p));
      if (stage) job.stage = stage;
      if (detail !== undefined) job.detail = detail;
    },
    log(msg) {
      const line = `[${new Date().toLocaleTimeString('nb-NO')}] ${msg}`;
      job.log.push(line);
      if (job.log.length > 300) job.log.shift();
      console.log(`[${projectId}] ${msg}`);
    },
    check() {
      if (job.cancelled) throw new CancelledError();
    },
    onCancel(f) {
      job.onCancel.push(f);
    },
    get cancelled() {
      return job.cancelled;
    },
  };
  (async () => {
    let gotHeavy = false;
    try {
      if (heavy) {
        await acquireHeavy(job);
        gotHeavy = true;
      }
      ctx.check();
      await fn(ctx);
      job.status = 'done';
      job.progress = 1;
      job.stage = 'Ferdig';
    } catch (e) {
      if (e && e.cancelled) {
        job.status = 'cancelled';
        job.stage = 'Avbrutt';
      } else {
        job.status = 'error';
        job.error = e?.message || String(e);
        job.stage = 'Feil';
        console.error(`[${projectId}] Jobb ${kind} feilet:`, e);
      }
    } finally {
      job.finishedAt = Date.now();
      if (gotHeavy) releaseHeavy();
    }
  })();
  return publicJob(job);
}
