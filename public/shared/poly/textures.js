// 64-pikslers teksturer tegnet av kode (gress, planker, murstein, pels, lava …). Lages én gang og gjenbrukes.
// Lyse grå teksturer ganges med fargen på materialet, så samme tekstur passer til mange ting.
import { mulberry32, hashString } from '../rng.js';

const S = 64;
const cache = new Map();

const pack = (r, g, b, a = 255) => ((a << 24) | (Math.max(0, Math.min(255, b)) << 16) | (Math.max(0, Math.min(255, g)) << 8) | Math.max(0, Math.min(255, r))) >>> 0;

/** Lager en tekstur med en funksjon som gir [r, g, b] (eller [r, g, b, a]) for hver piksel. */
export function paint(fn, s = S) {
  const d = new Uint32Array(s * s);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) d[y * s + x] = pack(...fn(x, y).map(Math.round));
  let a = 0;
  for (const v of d) a += v & 255;
  return { d, s, avg: a / d.length / 255 };
}

const g3 = (v) => [v, v, v];

// Sømløs, myk støy 0–1.
function noise(seed, cell) {
  const n = S / cell;
  const r = mulberry32(seed);
  const grid = Array.from({ length: n * n }, () => r());
  const at = (x, y) => grid[((y + n) % n) * n + ((x + n) % n)];
  return (x, y) => {
    const fx = x / cell;
    const fy = y / cell;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const u = fx - x0;
    const v = fy - y0;
    return (at(x0, y0) * (1 - u) + at(x0 + 1, y0) * u) * (1 - v) + (at(x0, y0 + 1) * (1 - u) + at(x0 + 1, y0 + 1) * u) * v;
  };
}

const MAKERS = {
  // Bakken: klatter i tre–fire nyanser
  ground: (r) => {
    const a = noise(1, 8);
    const b = noise(2, 4);
    const t = new Float32Array(S * S).fill(0);
    for (let i = 0; i < 90; i++) {
      const x = Math.floor(r() * S);
      const y = Math.floor(r() * S);
      const v = r() < 0.5 ? 26 : -24;
      const w = 1 + Math.floor(r() * 3);
      for (let k = 0; k < w; k++) t[y * S + ((x + k) % S)] = v;
    }
    return (x, y) => g3(206 + (a(x, y) - 0.5) * 34 + (b(x, y) - 0.5) * 22 + t[y * S + x]);
  },
  sand: () => {
    const a = noise(5, 8);
    return (x, y) => g3(222 + Math.sin((y + a(x, y) * 14) * 0.6) * 10 + (a(x, y) - 0.5) * 26);
  },
  stone: (r) => {
    const a = noise(7, 16);
    const b = noise(8, 4);
    const sp = Array.from({ length: S * S }, () => (r() < 0.04 ? -34 : 0));
    return (x, y) => g3(204 + (a(x, y) - 0.5) * 60 + (b(x, y) - 0.5) * 36 + sp[y * S + x]);
  },
  metal: () => {
    const a = noise(9, 8);
    return (x, y) => {
      const edge = x < 2 || y < 2 ? -46 : x > 61 || y > 61 ? 22 : 0;
      const bolt = (x - 7) ** 2 + (y - 7) ** 2 < 5 || (x - 56) ** 2 + (y - 7) ** 2 < 5 || (x - 7) ** 2 + (y - 56) ** 2 < 5 || (x - 56) ** 2 + (y - 56) ** 2 < 5 ? -50 : 0;
      return g3(214 + (a(x, y) - 0.5) * 24 + edge + bolt);
    };
  },
  // Glatt, børstet metall med svake riper og lysere kant øverst
  plate: (r) => {
    const a = noise(31, 16);
    const b = noise(32, 8);
    const t = new Float32Array(S * S);
    for (let i = 0; i < 46; i++) {
      let x = r() * S;
      let y = r() * S;
      const d = (r() - 0.5) * 0.7;
      const v = r() < 0.6 ? 22 : -26;
      const n = 4 + r() * 12;
      for (let k = 0; k < n; k++) { t[(Math.floor(y) & 63) * S + (Math.floor(x) & 63)] = v; x += 1; y += d; }
    }
    return (x, y) => g3(212 + (a(x, y) - 0.5) * 34 + (b(x, y) - 0.5) * 16 + t[y * S + x]);
  },
  planks: (r) => {
    const a = noise(11, 16);
    const tone = [0, 1, 2, 3].map(() => (r() - 0.5) * 34);
    return (x, y) => {
      const k = Math.floor(y / 16);
      const grain = Math.sin((x + k * 23) * 0.22 + a(x, y) * 9) * 9 + (((x * 7 + k * 31) % 13) === 0 ? -8 : 0);
      const gap = y % 16 === 0 ? -80 : y % 16 === 1 ? 18 : 0;
      const nail = y % 16 === 8 && (x === 4 || x === 59) ? -70 : 0;
      return g3(206 + tone[k] + grain + gap + nail);
    };
  },
  bark: () => {
    const a = noise(13, 8);
    return (x, y) => g3(200 + Math.sin(x * 0.9 + a(x, y) * 6) * 26 + (a(x, y) - 0.5) * 40);
  },
  brick: (r) => {
    const tone = Array.from({ length: 64 }, () => (r() - 0.5) * 44);
    return (x, y) => {
      const row = Math.floor(y / 8);
      const xx = (x + (row % 2) * 8) % S;
      const c = Math.floor(xx / 16);
      if (y % 8 === 0 || xx % 16 === 0) return g3(150);
      return g3(212 + tone[row * 4 + c] + (y % 8 === 1 ? 14 : 0));
    };
  },
  blocks: (r) => {
    const tone = Array.from({ length: 64 }, () => (r() - 0.5) * 36);
    return (x, y) => {
      const row = Math.floor(y / 16);
      const xx = (x + (row % 2) * 16) % S;
      const c = Math.floor(xx / 32);
      if (y % 16 === 0 || xx % 32 === 0) return g3(138);
      return g3(212 + tone[row * 2 + c] + ((x * 13 + y * 7) % 11 === 0 ? -14 : 0));
    };
  },
  roof: (r) => {
    const tone = Array.from({ length: 64 }, () => (r() - 0.5) * 50);
    return (x, y) => {
      const row = Math.floor(y / 8);
      const xx = (x + (row % 2) * 4) % S;
      const c = Math.floor(xx / 8);
      return g3(208 + tone[(row * 8 + c) % 64] - (y % 8 > 5 ? 50 : 0) - (xx % 8 === 0 ? 34 : 0));
    };
  },
  leaves: (r) => {
    const t = Array.from({ length: S * S }, () => 0);
    for (let i = 0; i < 260; i++) {
      const x = Math.floor(r() * S);
      const y = Math.floor(r() * S);
      const v = (r() - 0.45) * 80;
      for (let k = 0; k < 4; k++) for (let q = 0; q < 2; q++) t[((y + q) % S) * S + ((x + k) % S)] = v;
    }
    return (x, y) => g3(196 + t[y * S + x]);
  },
  fur: (r) => {
    const t = Array.from({ length: S * S }, () => 0);
    for (let i = 0; i < 170; i++) {
      const x = Math.floor(r() * S);
      const y = Math.floor(r() * S);
      const v = (r() - 0.5) * 42;
      for (let k = 0; k < 5; k++) t[((y + k) % S) * S + x] = v;
    }
    return (x, y) => g3(226 + t[y * S + x]);
  },
  cloth: () => {
    const a = noise(17, 16);
    return (x, y) => g3(228 + (a(x, y) - 0.5) * 26 + ((x + y) % 4 === 0 ? -9 : 0));
  },
  water: () => {
    const a = noise(19, 8);
    const b = noise(20, 16);
    return (x, y) => {
      const v = Math.sin((y + a(x, y) * 16) * 0.45) * 0.5 + b(x, y) * 0.7;
      return g3(188 + v * 40 + (v > 0.93 ? 52 : 0));
    };
  },
  lava: () => {
    const a = noise(21, 8);
    const b = noise(22, 16);
    return (x, y) => {
      const v = a(x, y) * 0.55 + b(x, y) * 0.6;
      return v > 0.66 ? [255, 232, 110] : v > 0.5 ? [255, 158, 40] : v > 0.36 ? [238, 84, 24] : [150, 34, 18];
    };
  },
  asphalt: (r) => {
    const sp = Array.from({ length: S * S }, () => (r() - 0.5) * 30);
    return (x, y) => g3(212 + sp[y * S + x]);
  },
  tiles: () => (x, y) => g3(x % 32 === 0 || y % 32 === 0 ? 160 : (Math.floor(x / 32) + Math.floor(y / 32)) % 2 ? 232 : 206),
  // Vinduer på høyhus (dag og natt)
  windows: (r) => {
    const lit = Array.from({ length: 64 }, () => r());
    return (x, y) => {
      const c = Math.floor(x / 16);
      const q = Math.floor(y / 16);
      const ix = x % 16;
      const iy = y % 16;
      if (ix < 4 || ix > 12 || iy < 3 || iy > 11) return g3(224 - (iy === 12 ? 30 : 0));
      const l = lit[q * 4 + c];
      if (ix === 8 || iy === 7) return [82, 112, 142];
      const v = l > 0.75 ? 34 : l > 0.4 ? 12 : 0;
      return [112 + v - iy * 2, 156 + v - iy * 2, 194 + v];
    };
  },
  windowsNight: (r) => {
    const lit = Array.from({ length: 64 }, () => r());
    return (x, y) => {
      const c = Math.floor(x / 16);
      const q = Math.floor(y / 16);
      const ix = x % 16;
      const iy = y % 16;
      if (ix < 4 || ix > 12 || iy < 3 || iy > 11) return g3(150);
      return lit[q * 4 + c] > 0.45 ? [255, 226, 128] : [58, 62, 92];
    };
  },
  crater: (r) => {
    const a = noise(25, 8);
    const c = Array.from({ length: 9 }, () => [r() * S, r() * S, 3 + r() * 7]);
    return (x, y) => {
      let v = 208 + (a(x, y) - 0.5) * 34;
      for (const [cx, cy, q] of c) {
        const dx = Math.min(Math.abs(x - cx), S - Math.abs(x - cx));
        const dy0 = y - cy;
        const dy = Math.abs(dy0) > S / 2 ? dy0 - Math.sign(dy0) * S : dy0;
        const d = Math.hypot(dx, dy);
        if (d < q - 1.2) v = 168 + dy * 3;
        else if (d < q) v = dy > 0 ? 246 : 140;
      }
      return g3(v);
    };
  },
  ice: () => {
    const a = noise(27, 16);
    return (x, y) => {
      const v = Math.abs(a(x, y) - 0.5);
      return v < 0.02 ? [255, 255, 255] : g3(222 + (a(x, y) - 0.5) * 50);
    };
  },
  circuit: (r) => {
    const t = new Uint8Array(S * S);
    for (let i = 0; i < 16; i++) {
      let x = Math.floor(r() * 16) * 4;
      let y = Math.floor(r() * 16) * 4;
      for (let k = 0; k < 3; k++) {
        const h = r() < 0.5;
        const n = 8 + Math.floor(r() * 16);
        for (let q = 0; q < n; q++) {
          t[y * S + x] = 1;
          if (h) x = (x + 1) % S;
          else y = (y + 1) % S;
        }
      }
    }
    return (x, y) => (t[y * S + x] ? [255, 255, 255] : g3(128));
  },
};

/** Henter en tekstur ved navn. */
export function tex(name) {
  let t = cache.get(name);
  if (!t) {
    t = paint(MAKERS[name](mulberry32(hashString(name))));
    cache.set(name, t);
  }
  return t;
}

const mats = new Map();
/** Materiale: farge × tekstur. mat('#8a5a33', 'planks') */
export function mat(c, name, o) {
  const k = `${c}|${name}|${o ? JSON.stringify(o) : ''}`;
  let m = mats.get(k);
  if (!m) {
    m = { c, tex: name ? tex(name) : null, ...(name === 'metal' || name === 'plate' ? { spec: 0.55 } : {}), ...(o || {}) };
    mats.set(k, m);
  }
  return m;
}

// ------------------------------------------------------------------ jordkloden

const LAND = [
  // [lengdegrad, breddegrad, bredde, høyde] – grove klatter som til sammen ligner kontinentene
  [-100, 50, 34, 18], [-95, 38, 24, 12], [-110, 64, 34, 9], [-85, 16, 9, 6], [-60, -8, 19, 14], [-64, -28, 11, 16], [-70, -46, 5, 9], [-42, 72, 14, 9],
  [10, 48, 15, 8], [18, 64, 10, 8], [22, 4, 14, 17], [4, 16, 20, 12], [25, -20, 11, 14], [46, -19, 3, 6], [45, 26, 12, 10], [60, 56, 34, 14], [100, 60, 46, 12], [104, 34, 24, 14],
  [78, 20, 8, 12], [105, 14, 7, 9], [114, -1, 9, 5], [134, -25, 16, 10], [140, 38, 4, 7], [172, -42, 4, 6], [142, -5, 8, 4],
];

/** Kart over jorda: hav, land, ørken, is (u = lengdegrad, v = breddegrad). */
export function earthTex() {
  let t = cache.get('earth');
  if (t) return t;
  const n = noise(41, 8);
  const n2 = noise(42, 4);
  const s = 128;
  t = paint((x, y) => {
    const lon = (((x / s) * 360 + 20) % 360) - 180; // Afrika og Europa vender fram først
    const lat = 90 - (y / s) * 180;
    const w = (n(x % 64, y % 64) - 0.5) * 0.5 + (n2(x % 64, y % 64) - 0.5) * 0.35;
    if (lat > 78 + w * 12 || lat < -70 + w * 12) return [238, 246, 252];
    let land = false;
    for (const [a, b, rw, rh] of LAND) {
      let dx = Math.abs(lon - a);
      if (dx > 180) dx = 360 - dx;
      if ((dx / rw) ** 2 + ((lat - b) / rh) ** 2 < 1 + w) land = true;
    }
    if (!land) return Math.abs(lat) < 40 ? [38, 112, 196] : [30, 92, 172];
    if (Math.abs(lat) > 62) return [206, 222, 214];
    if (lat > 14 && lat < 33 && (lon > -18 || lon < -100) && lon < 62) return [222, 188, 108];
    return w > 0.05 ? [74, 160, 72] : [94, 182, 82];
  }, s);
  cache.set('earth', t);
  return t;
}
