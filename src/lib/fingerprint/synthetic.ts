// SYNTHETIC test images for the fingerprint module: seeded value noise plus drawn shapes on a
// gold-ish tint. Not jewellery photos. Used by the vitest suites and by
// `scripts/eval-fingerprint.ts --make-synthetic` so the pipeline can be demonstrated before
// real close-ups exist. Plain TS on purpose: it shares no code with orb.ts / quality.ts, so the
// tests check those modules against an independent image source.

export interface RGBAImage {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

export function mulberry32(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TINT = [1.0, 0.8, 0.35]; // luminance 0..1 → gold-ish RGB

function paint(img: RGBAImage, x: number, y: number, lum: number) {
  if (x < 0 || y < 0 || x >= img.width || y >= img.height) return;
  const i = (y * img.width + x) * 4;
  img.data[i] = 255 * lum * TINT[0];
  img.data[i + 1] = 255 * lum * TINT[1];
  img.data[i + 2] = 255 * lum * TINT[2];
  img.data[i + 3] = 255;
}

function disc(img: RGBAImage, cx: number, cy: number, r: number, lum: number) {
  for (let y = Math.floor(cy - r); y <= cy + r; y++)
    for (let x = Math.floor(cx - r); x <= cx + r; x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) paint(img, x, y, lum);
}

function segment(img: RGBAImage, x0: number, y0: number, x1: number, y1: number, halfWidth: number, lum: number) {
  const len2 = (x1 - x0) ** 2 + (y1 - y0) ** 2 || 1;
  for (let y = Math.floor(Math.min(y0, y1) - halfWidth); y <= Math.max(y0, y1) + halfWidth; y++)
    for (let x = Math.floor(Math.min(x0, x1) - halfWidth); x <= Math.max(x0, x1) + halfWidth; x++) {
      const t = Math.max(0, Math.min(1, ((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / len2));
      if ((x - x0 - t * (x1 - x0)) ** 2 + (y - y0 - t * (y1 - y0)) ** 2 <= halfWidth * halfWidth) paint(img, x, y, lum);
    }
}

/** A square "world" texture (the piece). Views are sampled from it with renderView. */
export function makeTexture(seed: number, size = 1200): RGBAImage {
  const rand = mulberry32(seed);
  const img: RGBAImage = { width: size, height: size, data: new Uint8ClampedArray(size * size * 4) };
  const lum = new Float32Array(size * size).fill(0.45);
  for (const [cell, amp] of [[96, 0.25], [32, 0.12], [8, 0.06]] as const) {
    const g = Math.ceil(size / cell) + 2;
    const grid = Float32Array.from({ length: g * g }, () => rand() * 2 - 1);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const gx = x / cell, gy = y / cell, ix = Math.floor(gx), iy = Math.floor(gy);
        const fx = (gx - ix) ** 2 * (3 - 2 * (gx - ix)), fy = (gy - iy) ** 2 * (3 - 2 * (gy - iy));
        const a = grid[iy * g + ix], b = grid[iy * g + ix + 1], c = grid[(iy + 1) * g + ix], d = grid[(iy + 1) * g + ix + 1];
        lum[y * size + x] += amp * (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy);
      }
  }
  for (let i = 0; i < size * size; i++) paint(img, i % size, Math.floor(i / size), Math.max(0, Math.min(1, lum[i])));
  for (let k = 0; k < 140; k++) {
    const x = rand() * size, y = rand() * size, l = 0.1 + rand() * 0.9, kind = rand();
    if (kind < 0.4) disc(img, x, y, 4 + rand() * 30, l);
    else segment(img, x, y, x + (rand() - 0.5) * 160, y + (rand() - 0.5) * 160, 1 + rand() * 4, l);
  }
  return img;
}

/** Small scratches and dings, as on a worn piece. Returns a copy; the input is untouched. */
export function addWear(src: RGBAImage, seed: number, count = 25): RGBAImage {
  const rand = mulberry32(seed);
  const img = { ...src, data: new Uint8ClampedArray(src.data) };
  const c = src.width / 2, r = src.width * 0.3; // keep marks near the centre, where views look
  for (let k = 0; k < count; k++) {
    const x = c + (rand() - 0.5) * 2 * r, y = c + (rand() - 0.5) * 2 * r, l = rand() < 0.5 ? 0.08 : 0.95;
    if (rand() < 0.5) disc(img, x, y, 2 + rand() * 3, l);
    else segment(img, x, y, x + (rand() - 0.5) * 50, y + (rand() - 0.5) * 50, 0.8, l);
  }
  return img;
}

export interface ViewOptions {
  angleDeg?: number;
  scale?: number; // > 1 = closer
  brightness?: number; // multiplier
  noise?: number; // sensor noise amplitude (0..255 units, uniform ±noise)
  seed?: number; // noise seed
  shiftX?: number; // pixels in the world
  shiftY?: number;
  width?: number;
  height?: number;
}

/** A camera view of the world: rotation and scale about the world centre, bilinear sampling. */
export function renderView(world: RGBAImage, o: ViewOptions = {}): RGBAImage {
  const w = o.width ?? 640, h = o.height ?? 480, s = o.scale ?? 1, br = o.brightness ?? 1, noise = o.noise ?? 0;
  const rand = mulberry32(o.seed ?? 1);
  const a = ((o.angleDeg ?? 0) * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  const cx = world.width / 2 + (o.shiftX ?? 0), cy = world.height / 2 + (o.shiftY ?? 0);
  const out: RGBAImage = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const dx = (x - w / 2) / s, dy = (y - h / 2) / s;
      const wx = Math.min(world.width - 2, Math.max(0, cx + cos * dx - sin * dy));
      const wy = Math.min(world.height - 2, Math.max(0, cy + sin * dx + cos * dy));
      const ix = Math.floor(wx), iy = Math.floor(wy), fx = wx - ix, fy = wy - iy;
      const o0 = (iy * world.width + ix) * 4, o1 = o0 + world.width * 4, p = (y * w + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const v = (world.data[o0 + ch] * (1 - fx) + world.data[o0 + 4 + ch] * fx) * (1 - fy) +
          (world.data[o1 + ch] * (1 - fx) + world.data[o1 + 4 + ch] * fx) * fy;
        out.data[p + ch] = v * br + (noise ? (rand() * 2 - 1) * noise : 0);
      }
      out.data[p + 3] = 255;
    }
  return out;
}

/** Approximate Gaussian blur: three box-blur passes per axis. */
export function blur(src: RGBAImage, radius: number): RGBAImage {
  let cur = new Float32Array(src.data);
  const { width: w, height: h } = src;
  for (let pass = 0; pass < 6; pass++) {
    const horiz = pass % 2 === 0, next = new Float32Array(cur.length);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++)
        for (let ch = 0; ch < 4; ch++) {
          let sum = 0;
          for (let k = -radius; k <= radius; k++) {
            const xx = horiz ? Math.min(w - 1, Math.max(0, x + k)) : x, yy = horiz ? y : Math.min(h - 1, Math.max(0, y + k));
            sum += cur[(yy * w + xx) * 4 + ch];
          }
          next[(y * w + x) * 4 + ch] = sum / (2 * radius + 1);
        }
    cur = next;
  }
  return { width: w, height: h, data: new Uint8ClampedArray(cur) };
}

export function solid(width: number, height: number, grey: number): RGBAImage {
  const data = new Uint8ClampedArray(width * height * 4).fill(grey);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;
  return { width, height, data };
}
