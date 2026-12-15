// 2.5D-dybdeeffekt («parallakse»).
// Skjermkortet lager et dybdekart for hvert scenebilde (lyst = nært, mørkt = langt unna).
// Når kameraet beveger seg, flyttes hver piksel litt etter hvor nær den er: forgrunnen glir
// mer enn bakgrunnen, så et stillbilde får dybde som et ekte kameraopptak.
// Brukes både i nettleseren (forhåndsvisning) og på serveren (ferdig video), med samme regnestykke.

// Maks-filter (van Herk / Gil-Werman) langs én akse: hver verdi blir den største innen radius r.
// Utvider nære ting litt inn i bakgrunnen, så kantene på forgrunnen ikke rives opp når den flyttes.
// Raden polstres med 0 på begge sider (dybden er aldri under 0), så vinduet alltid er 2r+1 langt.
function dilate1d(src, dst, n, stride, count, step, r, g, hbuf) {
  const k = 2 * r + 1;
  const m = n + 2 * r;
  for (let c = 0; c < count; c++) {
    const base = c * step;
    // g: maks fra starten av blokken, h: maks fram til slutten av blokken
    for (let j = 0; j < m; j++) {
      const i = j - r;
      const v = i >= 0 && i < n ? src[base + i * stride] : 0;
      g[j] = j % k === 0 ? v : g[j - 1] > v ? g[j - 1] : v;
    }
    for (let j = m - 1; j >= 0; j--) {
      const i = j - r;
      const v = i >= 0 && i < n ? src[base + i * stride] : 0;
      hbuf[j] = j === m - 1 || (j + 1) % k === 0 ? v : hbuf[j + 1] > v ? hbuf[j + 1] : v;
    }
    for (let i = 0; i < n; i++) {
      const a = hbuf[i];
      const b = g[i + 2 * r];
      dst[base + i * stride] = a > b ? a : b;
    }
  }
}

// Boksuskarphet langs én akse (løpende sum); tre runder i hver retning ≈ gaussisk uskarphet.
function box1d(src, dst, n, stride, count, step, r) {
  const inv = 1 / (2 * r + 1);
  for (let c = 0; c < count; c++) {
    const base = c * step;
    let acc = src[base] * (r + 1);
    for (let i = 1; i <= r; i++) acc += src[base + Math.min(n - 1, i) * stride];
    for (let i = 0; i < n; i++) {
      dst[base + i * stride] = acc * inv;
      const add = Math.min(n - 1, i + r + 1);
      const sub = Math.max(0, i - r);
      acc += src[base + add * stride] - src[base + sub * stride];
    }
  }
}

/**
 * Gjør klar dybdedata for ett scenebilde.
 * Dybdekartet bearbeides i lav oppløsning (det er glatt uansett) og skaleres så opp til bildets størrelse.
 * @param {Uint8ClampedArray} rgba  bildets piksler (w*h*4)
 * @param {number} w
 * @param {number} h
 * @param {ArrayLike<number>} depth  dybde 0–255 per piksel (dw*dh), 255 = nærmest
 * @param {number} dw
 * @param {number} dh
 * @param {object} [o]
 * @param {number} [o.reach]  største forflytning (andel av bildebredden) effekten skal tåle
 */
export function prepareDepth(rgba, w, h, depth, dw, dh, { reach = 0.025 } = {}) {
  const n = dw * dh;
  // Fokusplanet: typisk dybde for motivet midt i bildet (her står bildet stille; nærmere og
  // fjernere ting glir hver sin vei, som når kameraet går i en bue rundt motivet).
  const hist = new Uint32Array(256);
  for (let y = Math.floor(dh * 0.2); y < Math.ceil(dh * 0.85); y++) {
    const row = y * dw;
    for (let x = Math.floor(dw * 0.2); x < Math.ceil(dw * 0.8); x++) hist[depth[row + x]]++;
  }
  let total = 0;
  for (let i = 0; i < 256; i++) total += hist[i];
  let acc = 0;
  let focus = 128;
  for (let i = 0; i < 256; i++) {
    acc += hist[i];
    if (acc >= total * 0.6) {
      focus = i;
      break;
    }
  }
  // Utvid nære områder litt, og gjør overgangene myke.
  const r = Math.max(1, Math.round(dw * reach));
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = depth[i];
  const longest = Math.max(dw, dh) + 2 * r;
  const g = new Float32Array(longest);
  const hb = new Float32Array(longest);
  dilate1d(a, b, dw, 1, dh, dw, r, g, hb);
  dilate1d(b, a, dh, dw, dw, 1, r, g, hb);
  const br = Math.max(1, Math.round(r * 0.55));
  for (let k = 0; k < 3; k++) {
    box1d(a, b, dw, 1, dh, dw, br);
    box1d(b, a, dh, dw, dw, 1, br);
  }
  // Bilineær oppskalering til bildets oppløsning.
  const dep = new Uint8Array(w * h);
  const x0s = new Int32Array(w);
  const fxs = new Float32Array(w);
  for (let x = 0; x < w; x++) {
    const sx = Math.min(dw - 1, Math.max(0, ((x + 0.5) * dw) / w - 0.5));
    x0s[x] = Math.min(dw - 2, sx | 0);
    fxs[x] = sx - x0s[x];
  }
  for (let y = 0, i = 0; y < h; y++) {
    const sy = Math.min(dh - 1, Math.max(0, ((y + 0.5) * dh) / h - 0.5));
    const y0 = Math.min(dh - 2, sy | 0);
    const fy = sy - y0;
    const r0 = y0 * dw;
    const r1 = r0 + dw;
    for (let x = 0; x < w; x++, i++) {
      const x0 = x0s[x];
      const fx = fxs[x];
      const top = a[r0 + x0] + (a[r0 + x0 + 1] - a[r0 + x0]) * fx;
      const bot = a[r1 + x0] + (a[r1 + x0 + 1] - a[r1 + x0]) * fx;
      dep[i] = top + (bot - top) * fy + 0.5;
    }
  }
  // Int32 (ikke Uint32): da holder all piksel-regningen seg til raske 32-bits heltall.
  const src = new Int32Array(rgba.buffer, rgba.byteOffset, w * h);
  return { w, h, src, dep, focus: focus / 255, tx: new Int32Array(256), ty: new Int32Array(256), tz: new Int32Array(256) };
}

/**
 * Tegner bildet med dybdeforskyvning inn i `out` (Int32Array over RGBA-piksler, w*h).
 * Forflytningen for en piksel med dybde d (0–1) er (d − fokus) · (sx, sy) pluss en «dolly»-skalering
 * rundt (cx, cy): nære ting vokser når kameraet kjører inn. Regnes baklengs med bilineær sampling,
 * i fastkomma med 1/128 piksels presisjon.
 * @param {object} st   fra prepareDepth
 * @param {Int32Array} out
 * @param {{sx:number, sy:number, zoom:number, cx:number, cy:number}} m  sx/sy i piksler, zoom som andel
 * @param {{x0:number, y0:number, x1:number, y1:number}} [rect]  bare denne delen trengs (resten synes ikke)
 */
export function warpDepth(st, out, m, rect) {
  const { w, h, src, dep, focus, tx: TX, ty: TY, tz: TZ } = st;
  for (let v = 0; v < 256; v++) {
    const dd = v / 255 - focus;
    TX[v] = Math.round(m.sx * dd * 128);
    TY[v] = Math.round(m.sy * dd * 128);
    TZ[v] = Math.round(m.zoom * dd * 16384);
  }
  const zoomOn = Math.abs(m.zoom) > 1e-6;
  const xa = rect ? Math.max(0, Math.floor(rect.x0)) : 0;
  const xb = rect ? Math.min(w, Math.ceil(rect.x1)) : w;
  const ya = rect ? Math.max(0, Math.floor(rect.y0)) : 0;
  const yb = rect ? Math.min(h, Math.ceil(rect.y1)) : h;
  // Største lovlige koordinat: x0+1 og y0+1 må være inne i bildet.
  const maxX = ((w - 1) << 7) - 1;
  const maxY = ((h - 1) << 7) - 1;
  const cx = Math.round(m.cx);
  const cy = Math.round(m.cy);
  for (let y = ya; y < yb; y++) {
    const yq = y << 7;
    const ry = y - cy;
    let i = y * w + xa;
    for (let x = xa; x < xb; x++, i++) {
      const v = dep[i];
      let qx = (x << 7) - TX[v];
      let qy = yq - TY[v];
      if (zoomOn) {
        const k = TZ[v];
        qx -= ((x - cx) * k) >> 7;
        qy -= (ry * k) >> 7;
      }
      if (qx < 0) qx = 0;
      else if (qx > maxX) qx = maxX;
      if (qy < 0) qy = 0;
      else if (qy > maxY) qy = maxY;
      const fx = qx & 127;
      const fy = qy & 127;
      const j = (qy >> 7) * w + (qx >> 7);
      const p00 = src[j];
      const p10 = src[j + 1];
      const p01 = src[j + w];
      const p11 = src[j + w + 1];
      const ifx = 128 - fx;
      // to og to kanaler om gangen (R+B og G+A); vektene er 0–128 (+64 for avrunding), så alt holder seg under 2^31
      const rbT = (((p00 & 0xff00ff) * ifx + (p10 & 0xff00ff) * fx + 0x400040) >> 7) & 0xff00ff;
      const gaT = ((((p00 >> 8) & 0xff00ff) * ifx + ((p10 >> 8) & 0xff00ff) * fx + 0x400040) >> 7) & 0xff00ff;
      const rbB = (((p01 & 0xff00ff) * ifx + (p11 & 0xff00ff) * fx + 0x400040) >> 7) & 0xff00ff;
      const gaB = ((((p01 >> 8) & 0xff00ff) * ifx + ((p11 >> 8) & 0xff00ff) * fx + 0x400040) >> 7) & 0xff00ff;
      const ify = 128 - fy;
      out[i] = (((rbT * ify + rbB * fy + 0x400040) >> 7) & 0xff00ff) | ((((gaT * ify + gaB * fy + 0x400040) >> 7) & 0xff00ff) << 8);
    }
  }
}
