// Ready-made surface patterns for "texture NAME".
// Every pattern is drawn once into a small square picture that repeats without seams.
// It holds three values per pixel:
//   shade  – how light or dark the surface is there (1 = the shape's own color)
//   height – for the bumps (0 … 1)
//   mask   – 1 where the "second color" goes (mortar, veins, rust …)

const SIZE = 256;

// --- Noise that repeats at the picture's edges ------------------------------

function hash(x, y, s) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

const fade = (t) => t * t * (3 - 2 * t);
const mod = (a, n) => ((a % n) + n) % n;

// Value noise on a grid of `cells` cells that wraps around
function vnoise(u, v, cells, seed = 0) {
  const x = u * cells, y = v * cells;
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = fade(x - xi), fy = fade(y - yi);
  const a = hash(mod(xi, cells), mod(yi, cells), seed), b = hash(mod(xi + 1, cells), mod(yi, cells), seed);
  const c = hash(mod(xi, cells), mod(yi + 1, cells), seed), d = hash(mod(xi + 1, cells), mod(yi + 1, cells), seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

function fbm(u, v, cells, octaves = 4, seed = 0) {
  let sum = 0, amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) {
    sum += vnoise(u, v, cells << o, seed + o * 17) * amp;
    total += amp;
    amp *= 0.5;
  }
  return sum / total;
}

// Cells (Voronoi) that wrap around: distance to the nearest and second nearest point, and the cell's id
function cells(u, v, n, seed = 0, stretch = [1, 1]) {
  const x = u * n, y = v * n;
  const xi = Math.floor(x), yi = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = xi + i, cy = yi + j;
      const px = cx + hash(mod(cx, n), mod(cy, n), seed), py = cy + hash(mod(cx, n), mod(cy, n), seed + 7);
      const dx = (px - x) * stretch[0], dy = (py - y) * stretch[1];
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < d1) { d2 = d1; d1 = d; id = hash(mod(cx, n), mod(cy, n), seed + 3); } else if (d < d2) d2 = d;
    }
  }
  return { d1, d2, edge: d2 - d1, id };
}

const smoothstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const frac = (x) => x - Math.floor(x);

// Distance to the nearest edge of a box grid (0 at the line)
function gridEdge(fx, fy) { return Math.min(fx, 1 - fx, fy, 1 - fy); }

// --- The patterns -----------------------------------------------------------
// Each one returns [shade, height, mask] for u, v in 0 … 1

const PATTERNS = {
  wood(u, v) {
    const n = fbm(u, v, 4, 4, 1);
    const ring = frac(u * 6 + n * 2.2 + fbm(u, v, 16, 2, 5) * 0.25);
    const grain = Math.pow(ring, 3);
    const fine = vnoise(u * 0.25, v, 64, 9);
    return [0.82 + grain * 0.3 + fine * 0.08, 0.5 + grain * 0.3 + fine * 0.2, 0];
  },
  planks(u, v) {
    const rows = 4;
    const row = Math.floor(v * rows);
    const off = hash(row, 0, 31);
    const uu = frac(u + off);
    const fy = frac(v * rows);
    const gap = Math.min(fy, 1 - fy) * 4 < 0.06 || Math.min(uu, 1 - uu) < 0.006 ? 1 : 0;
    const tone = 0.85 + hash(row, 1, 33) * 0.3;
    const n = fbm(uu, v, 4, 3, row);
    const ring = Math.pow(frac(v * rows * 3 + n * 2), 3);
    const shade = gap ? 0.35 : tone * (0.88 + ring * 0.22);
    return [shade, gap ? 0 : 0.6 + ring * 0.2, 0];
  },
  bark(u, v) {
    const c = cells(u, v, 6, 3, [2.5, 0.4]);
    const crack = 1 - smoothstep(0.02, 0.18, c.edge);
    const n = fbm(u, v, 8, 4, 4);
    return [0.75 + n * 0.45 - crack * 0.45, 1 - crack + n * 0.3, 0];
  },
  marble(u, v) {
    const n = fbm(u, v, 3, 5, 2);
    const s = Math.abs(Math.sin((u * 2 + v + n * 4) * Math.PI));
    const vein = Math.pow(1 - s, 10) + Math.pow(1 - Math.abs(Math.sin((v * 3 + n * 6) * Math.PI)), 30) * 0.6;
    const m = Math.min(1, vein);
    return [0.95 + fbm(u, v, 8, 3, 6) * 0.1 - m * 0.1, 0.5, m];
  },
  stone(u, v) {
    const c = cells(u, v, 5, 11);
    const joint = 1 - smoothstep(0.04, 0.12, c.edge);
    const n = fbm(u, v, 16, 3, 12);
    const tone = 0.78 + c.id * 0.35;
    return [joint ? 0.45 : tone * (0.9 + n * 0.2), (1 - joint) * (0.6 + Math.min(0.4, c.edge) * 0.8 + n * 0.2), joint];
  },
  brick(u, v) {
    const rows = 4, cols = 2;
    const row = Math.floor(v * rows);
    const x = u * cols + (row % 2) * 0.5;
    const bx = Math.floor(x);
    const fx = frac(x), fy = frac(v * rows);
    const mortar = Math.min(fx * 2, (1 - fx) * 2, fy, 1 - fy) < 0.06 ? 1 : 0;
    const tone = 0.8 + hash(mod(bx, cols), row, 21) * 0.35;
    const n = fbm(u, v, 16, 3, 22);
    return [mortar ? 1 : tone * (0.9 + n * 0.2), mortar ? 0.1 : 0.7 + n * 0.3, mortar];
  },
  tiles(u, v) {
    const n = 4;
    const fx = frac(u * n), fy = frac(v * n);
    const grout = gridEdge(fx, fy) < 0.035 ? 1 : 0;
    const tone = 0.94 + hash(Math.floor(u * n), Math.floor(v * n), 41) * 0.12;
    const edge = smoothstep(0.035, 0.09, gridEdge(fx, fy));
    return [grout ? 0.55 : tone, grout ? 0 : 0.5 + edge * 0.5, grout];
  },
  roof(u, v) {
    // Rows of overlapping roof tiles: each one is darker at its lower edge
    const rows = 5, cols = 4;
    const row = Math.floor(v * rows);
    const x = u * cols + (row % 2) * 0.5;
    const fx = frac(x), fy = frac(v * rows);
    const side = Math.min(fx, 1 - fx) < 0.03 ? 1 : 0;
    const tone = 0.85 + hash(mod(Math.floor(x), cols), row, 141) * 0.25;
    const curve = Math.sin(fx * Math.PI) * 0.12;
    const shade = side ? 0.45 : tone * (0.7 + fy * 0.35 + curve);
    return [shade, side ? 0 : fy, 0];
  },
  checker(u, v) {
    const m = (Math.floor(u * 2) + Math.floor(v * 2)) % 2;
    return [m ? 0.55 : 1, 0.5, m];
  },
  stripes(u, v) {
    const m = frac(u * 4) < 0.5 ? 1 : 0;
    return [m ? 0.6 : 1, 0.5, m];
  },
  dots(u, v) {
    const n = 4;
    const fx = frac(u * n) - 0.5, fy = frac(v * n) - 0.5;
    const r = Math.sqrt(fx * fx + fy * fy);
    const m = 1 - smoothstep(0.24, 0.27, r);
    return [1 - m * 0.45, 0.5 + m * 0.2, m];
  },
  grid(u, v) {
    const n = 4;
    const m = gridEdge(frac(u * n), frac(v * n)) < 0.025 ? 1 : 0;
    return [m ? 0.5 : 1, m ? 0.3 : 0.5, m];
  },
  hex(u, v) {
    // Hexagons: two shifted rectangular cell grids, take the nearer center
    const n = 4;
    const sx = 1, sy = Math.sqrt(3);
    const x = u * n * sx * 2, y = v * n * sy;
    const ax = mod(x, 2 * sx) - sx, ay = mod(y, sy) - sy / 2;
    const bx = mod(x - sx, 2 * sx) - sx, by = mod(y - sy / 2, sy) - sy / 2;
    const p = ax * ax + ay * ay < bx * bx + by * by ? [ax, ay] : [bx, by];
    const q = [Math.abs(p[0]), Math.abs(p[1])];
    const d = Math.max(q[0] * 0.5 + q[1] * 0.8660254, q[0]); // distance to the hexagon's edge (1 = edge)
    const m = d > 0.9 ? 1 : 0;
    return [m ? 0.5 : 1 - (d * 0.08), m ? 0.1 : 0.7 - d * 0.2, m];
  },
  scales(u, v) {
    const n = 4;
    const row = Math.floor(v * n * 2);
    const x = u * n + (row % 2) * 0.5;
    const fx = frac(x) - 0.5, fy = frac(v * n * 2);
    const d = Math.sqrt(fx * fx + (fy * 0.5) * (fy * 0.5)) * 2; // 0 in the middle, 1 at the rim of the scale
    const shade = 0.7 + (1 - Math.min(1, d)) * 0.35;
    const m = d > 0.92 && d < 1.05 ? 1 : 0;
    return [m ? 0.5 : shade, 1 - Math.min(1, d) * 0.8, m];
  },
  noise(u, v) {
    const n = fbm(u, v, 4, 5, 51);
    return [0.55 + n * 0.9, n, 0];
  },
  concrete(u, v) {
    const n = fbm(u, v, 8, 5, 61);
    const pit = hash(Math.floor(u * SIZE), Math.floor(v * SIZE), 62) > 0.985 ? 1 : 0;
    return [0.8 + n * 0.4 - pit * 0.35, 0.6 + n * 0.3 - pit * 0.5, 0];
  },
  sand(u, v) {
    const n = fbm(u, v, 4, 3, 71);
    const ripple = Math.sin((v * 8 + n * 1.5) * Math.PI * 2) * 0.5 + 0.5;
    const grain = hash(Math.floor(u * SIZE), Math.floor(v * SIZE), 72);
    return [0.8 + ripple * 0.2 + grain * 0.15, ripple * 0.7 + grain * 0.3, 0];
  },
  grass(u, v) {
    const blades = vnoise(u * 0.15, v, 128, 81) * 0.6 + vnoise(u, v * 0.3, 96, 82) * 0.4;
    const n = fbm(u, v, 4, 3, 83);
    return [0.45 + blades * 0.8 + n * 0.3, blades, 0];
  },
  brushed(u, v) {
    const s = vnoise(u, v * 0.02, 256, 91) * 0.6 + vnoise(u, v * 0.05, 64, 92) * 0.4;
    return [0.9 + s * 0.2, s, 0];
  },
  rust(u, v) {
    const n = fbm(u, v, 4, 5, 101);
    const spots = smoothstep(0.52, 0.62, n);
    const grain = fbm(u, v, 32, 2, 102);
    return [1 - spots * 0.1 + grain * spots * 0.3, 0.5 + spots * (0.2 + grain * 0.4), spots];
  },
  carbon(u, v) {
    const n = 6;
    const cx = Math.floor(u * n), cy = Math.floor(v * n);
    const fx = frac(u * n), fy = frac(v * n);
    const dir = (cx + cy) % 2; // twill: the threads change direction from cell to cell
    const t = dir ? fx : fy;
    const shade = 0.4 + Math.sin(t * Math.PI) * 0.9 + (dir ? 0.25 : 0);
    return [shade, Math.sin(t * Math.PI), 0];
  },
  fabric(u, v) {
    const n = 12;
    const wx = Math.sin(frac(u * n) * Math.PI), wy = Math.sin(frac(v * n) * Math.PI);
    const over = (Math.floor(u * n) + Math.floor(v * n)) % 2 ? wx : wy;
    const n2 = fbm(u, v, 8, 2, 111);
    return [0.65 + over * 0.45 + n2 * 0.1, over, 0];
  },
  leather(u, v) {
    const c = cells(u, v, 16, 121);
    const groove = 1 - smoothstep(0.02, 0.12, c.edge);
    const n = fbm(u, v, 8, 3, 122);
    return [0.9 - groove * 0.4 + n * 0.25, 1 - groove, 0];
  },
  camo(u, v) {
    const a = fbm(u, v, 3, 4, 131), b = fbm(u, v, 3, 4, 132);
    const shade = a > 0.55 ? 0.55 : b > 0.52 ? 1.25 : 0.95;
    return [shade, 0.5, a > 0.55 ? 1 : 0];
  },
};

// --- Pictures ----------------------------------------------------------------

const cache = new Map();

// Returns { shade: canvas (gray), detail: canvas (red = height, green = mask), mean }
export function patternImages(name) {
  if (cache.has(name)) return cache.get(name);
  const fn = PATTERNS[name];
  if (!fn) return null;
  const shade = document.createElement('canvas');
  const detail = document.createElement('canvas');
  shade.width = shade.height = detail.width = detail.height = SIZE;
  const sCtx = shade.getContext('2d'), dCtx = detail.getContext('2d');
  const sImg = sCtx.createImageData(SIZE, SIZE), dImg = dCtx.createImageData(SIZE, SIZE);
  let sum = 0, count = 0;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [s, h, m] = fn((x + 0.5) / SIZE, (y + 0.5) / SIZE);
      const i = (y * SIZE + x) * 4;
      // Shade is stored halved so values up to 2 fit
      const sv = Math.max(0, Math.min(255, Math.round(s * 127.5)));
      sImg.data[i] = sImg.data[i + 1] = sImg.data[i + 2] = sv;
      sImg.data[i + 3] = 255;
      dImg.data[i] = Math.max(0, Math.min(255, Math.round(h * 255)));
      dImg.data[i + 1] = Math.max(0, Math.min(255, Math.round(m * 255)));
      dImg.data[i + 2] = 0;
      dImg.data[i + 3] = 255;
      if (m < 0.5) { sum += s; count++; }
    }
  }
  sCtx.putImageData(sImg, 0, 0);
  dCtx.putImageData(dImg, 0, 0);
  // The shape's color should stay the shape's color on average
  const mean = count ? sum / count : 1;
  const out = { shade, detail, mean };
  cache.set(name, out);
  return out;
}

export const PATTERN_NAMES = Object.keys(PATTERNS);
