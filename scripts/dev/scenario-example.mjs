// Eksempel-scenario for scripts/dev/browser.mjs: åpner biblioteket og innstillingene og tar skjermbilder.
// Bruk: node scripts/dev/browser.mjs scripts/dev/scenario-example.mjs
// Miljø: BASE (standard http://127.0.0.1:3077 = testserveren), OUT (mappe for skjermbilder, standard os.tmpdir()).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const BASE = process.env.BASE || 'http://127.0.0.1:3077';
const OUT = process.env.OUT || path.join(os.tmpdir(), 'storygen-shots');

export default async function (page) {
  fs.mkdirSync(OUT, { recursive: true });
  await page.goto(`${BASE}/`, 3000);
  const projects = await page.eval(`document.querySelectorAll('a[href^="/project/"]').length`);
  console.log('prosjektlenker i biblioteket:', projects);
  await page.shot(path.join(OUT, 'library.png'));
  await page.goto(`${BASE}/settings`, 2500);
  console.log('«Skarpere bilder» finnes:', await page.eval(`[...document.querySelectorAll('label')].some((l) => l.textContent.includes('Skarpere bilder'))`));
  await page.shot(path.join(OUT, 'settings.png'));
}
