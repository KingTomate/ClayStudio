// Zeichnet das App-Symbol (build/icon.png, 512x512) ohne zusätzliche Bibliotheken.
// Aufruf: npm run icon
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const S = 512;
const SS = 4; // Kantenglättung: 4x4 Abtastpunkte pro Pixel
const px = new Float64Array(S * S * 4);

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function inRoundRect(x, y, x0, y0, x1, y1, r) {
  const cx = Math.max(x0 + r, Math.min(x, x1 - r));
  const cy = Math.max(y0 + r, Math.min(y, y1 - r));
  return x >= x0 && x <= x1 && y >= y0 && y <= y1 && (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function inPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Isometrischer Würfel in der Mitte
const c = [256, 268];
const a = 128; // halbe Breite
const h = 74;  // Höhe der Raute oben
const top = [[c[0], c[1] - 2 * h], [c[0] + a, c[1] - h], [c[0], c[1]], [c[0] - a, c[1] - h]];
const left = [[c[0] - a, c[1] - h], [c[0], c[1]], [c[0], c[1] + 2 * h - 4], [c[0] - a, c[1] + h - 4]];
const right = [[c[0] + a, c[1] - h], [c[0], c[1]], [c[0], c[1] + 2 * h - 4], [c[0] + a, c[1] + h - 4]];

const BG1 = hex('#f2a36f'), BG2 = hex('#d9653a');
const TOP = hex('#fff4e8'), LEFT = hex('#f3d9c4'), RIGHT = hex('#e2b89a');

for (let y = 0; y < S; y++) {
  for (let x = 0; x < S; x++) {
    let acc = [0, 0, 0, 0];
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const X = x + (sx + 0.5) / SS, Y = y + (sy + 0.5) / SS;
        let col = null;
        if (inPoly(X, Y, top)) col = TOP;
        else if (inPoly(X, Y, left)) col = LEFT;
        else if (inPoly(X, Y, right)) col = RIGHT;
        else if (inRoundRect(X, Y, 24, 24, S - 24, S - 24, 96)) col = mix(BG1, BG2, (X + Y) / (2 * S));
        if (col) acc = [acc[0] + col[0], acc[1] + col[1], acc[2] + col[2], acc[3] + 1];
      }
    }
    const n = SS * SS, i = (y * S + x) * 4;
    const cover = acc[3] / n;
    px[i] = cover ? acc[0] / acc[3] : 0;
    px[i + 1] = cover ? acc[1] / acc[3] : 0;
    px[i + 2] = cover ? acc[2] / acc[3] : 0;
    px[i + 3] = cover * 255;
  }
}

// --- PNG schreiben ---
function crc32(buf) {
  let c2, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c2 = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c2 = c2 & 1 ? 0xedb88320 ^ (c2 >>> 1) : c2 >>> 1;
    crc = (crc >>> 8) ^ c2;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const raw = Buffer.alloc((S * 4 + 1) * S);
for (let y = 0; y < S; y++) {
  raw[y * (S * 4 + 1)] = 0;
  for (let x = 0; x < S * 4; x++) raw[y * (S * 4 + 1) + 1 + x] = Math.round(px[y * S * 4 + x]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4);
ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk('IHDR', ihdr),
  chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
fs.writeFileSync(path.join(__dirname, 'icon.png'), png);
console.log('build/icon.png geschrieben');
