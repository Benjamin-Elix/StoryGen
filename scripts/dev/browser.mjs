// Liten testdriver: starter en skjult (headless) Edge, kjører et scenario og samler konsollfeil + skjermbilder.
// Bruk: node scripts/dev/browser.mjs <scenario.mjs>   (se scripts/dev/scenario-example.mjs)
// Scenarioet eksporterer default async (page) => { ... } med page.goto/eval/click/clickText/wait/size/shot/logs.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
const PORT = 9333;
const profile = path.join(os.tmpdir(), 'storygen-edge-profile');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const scenarioFile = process.argv[2];
const scenario = (await import(pathToFileURL(path.resolve(scenarioFile)).href)).default;

const proc = spawn(
  EDGE,
  [
    '--headless=new',
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-sync',
    '--autoplay-policy=no-user-gesture-required',
    '--window-size=1440,1000',
    'about:blank',
  ],
  { stdio: 'ignore' },
);

let ver = null;
for (let i = 0; i < 60 && !ver; i++) {
  try {
    ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json();
  } catch {
    await sleep(250);
  }
}
if (!ver) {
  console.error('Edge startet ikke');
  proc.kill();
  process.exit(1);
}
const targets = await (await fetch(`http://127.0.0.1:${PORT}/json`)).json();
const pageT = targets.find((t) => t.type === 'page');
const ws = new WebSocket(pageT.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let seq = 0;
const pending = new Map();
const logs = [];
const reqUrls = new Map();
ws.addEventListener('message', (m) => {
  const d = JSON.parse(m.data);
  if (d.id && pending.has(d.id)) {
    pending.get(d.id)(d);
    pending.delete(d.id);
    return;
  }
  if (d.method === 'Runtime.consoleAPICalled') {
    const text = d.params.args.map((a) => a.value ?? a.description ?? a.type).join(' ');
    logs.push(`[console.${d.params.type}] ${text}`);
  } else if (d.method === 'Runtime.exceptionThrown') {
    const e = d.params.exceptionDetails;
    logs.push(`[EXCEPTION] ${e.exception?.description || e.text} @ ${e.url || ''}:${e.lineNumber}`);
  } else if (d.method === 'Log.entryAdded') {
    const e = d.params.entry;
    if (e.level === 'error' || e.level === 'warning') logs.push(`[log.${e.level}] ${e.text} ${e.url || ''}`);
  } else if (d.method === 'Network.requestWillBeSent') {
    reqUrls.set(d.params.requestId, d.params.request.url);
  } else if (d.method === 'Network.loadingFailed') {
    logs.push(`[net-fail] ${d.params.errorText} ${d.params.type || ''} ${reqUrls.get(d.params.requestId) || d.params.requestId}`);
  } else if (d.method === 'Network.responseReceived') {
    const r = d.params.response;
    if (r.status >= 400) logs.push(`[http ${r.status}] ${r.url}`);
  }
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, (d) => (d.error ? reject(new Error(`${method}: ${d.error.message}`)) : resolve(d.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });

await send('Runtime.enable');
await send('Log.enable');
await send('Page.enable');
await send('Network.enable');
let W = 1440;
let H = 1000;
await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });

const page = {
  logs,
  send,
  async size(w, h) {
    W = w;
    H = h;
    await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  },
  async goto(url, wait = 1500) {
    await send('Page.navigate', { url });
    await sleep(wait);
  },
  wait: sleep,
  async eval(expr) {
    const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(`eval: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}`);
    return r.result.value;
  },
  async click(sel) {
    return this.eval(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) throw new Error('fant ikke ${sel.replace(/'/g, '')}'); el.click(); return true; })()`);
  },
  async clickText(sel, text) {
    return this.eval(
      `(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(e => e.textContent.includes(${JSON.stringify(text)})); if (!el) throw new Error('fant ikke tekst ${text.replace(/'/g, '')}'); el.click(); return true; })()`,
    );
  },
  async shot(file, { full = false } = {}) {
    if (full) {
      const m = await send('Page.getLayoutMetrics');
      const hh = Math.min(6000, Math.ceil(m.cssContentSize?.height || m.contentSize.height));
      await send('Emulation.setDeviceMetricsOverride', { width: W, height: hh, deviceScaleFactor: 1, mobile: false });
      await sleep(400);
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
      await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    } else {
      const r = await send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    }
    console.log(`skjermbilde: ${file}`);
  },
};

try {
  await scenario(page);
} catch (e) {
  console.error('SCENARIO-FEIL:', e.message);
} finally {
  console.log('--- logg ---');
  console.log(logs.join('\n') || '(ingen feil i konsollen)');
  try {
    await send('Browser.close');
  } catch {
    /* ignorer */
  }
  await sleep(500);
  try {
    proc.kill();
  } catch {
    /* ignorer */
  }
  ws.close();
  process.exit(0);
}
