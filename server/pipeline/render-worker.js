// Arbeidertråd for parallell rendering: tegner de bildene (frames) hovedtråden ber om
// og sender pikslene tilbake. Hver tråd har sin egen canvas og sin egen kopi av videomotoren.
// Scenebildene lastes inn etter behov (bare noen få om gangen), så lange videoer ikke fyller minnet.
import { parentPort, workerData } from 'node:worker_threads';
import { createCanvas } from '@napi-rs/canvas';
import { registerFonts, SceneImages } from './render.js';
import { VideoRenderer } from '../../public/shared/renderer.js';

const { projectDir, timeline, style, width, height, fps } = workerData;

try {
  registerFonts();
  const imgs = new SceneImages(projectDir, timeline, style);
  const canvas = createCanvas(width, height);
  const g = canvas.getContext('2d');
  const renderer = new VideoRenderer({ width, height, timeline, images: imgs.list, depths: imgs.depths, createCanvas, style });
  let canTransfer = true;

  const draw = async (f) => {
    try {
      await imgs.prepare(f / fps);
      renderer.render(g, f / fps);
      const data = canvas.data();
      let ab;
      if (canTransfer && data.byteOffset === 0 && data.byteLength === data.buffer.byteLength) {
        ab = data.buffer;
        try {
          parentPort.postMessage({ type: 'frame', f, buf: ab }, [ab]);
          return;
        } catch {
          canTransfer = false;
        }
      }
      ab = new ArrayBuffer(data.byteLength);
      new Uint8Array(ab).set(data);
      parentPort.postMessage({ type: 'frame', f, buf: ab }, [ab]);
    } catch (e) {
      parentPort.postMessage({ type: 'error', message: e?.message || String(e) });
    }
  };

  // Bildene tegnes ett og ett i rekkefølge (lasting av scenebilder er asynkron).
  let queue = Promise.resolve();
  parentPort.on('message', (m) => {
    if (m.type !== 'frame') return;
    queue = queue.then(() => draw(m.f));
  });
  parentPort.postMessage({ type: 'ready' });
} catch (e) {
  parentPort.postMessage({ type: 'error', message: e?.message || String(e) });
}
