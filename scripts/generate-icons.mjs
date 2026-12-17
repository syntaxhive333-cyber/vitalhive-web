// Generate PWA PNG icons at build time (pure Node: zlib PNG encoder, no deps).
// Keeps the git repo text-only; Vercel runs this via the prebuild script.
import { deflateSync } from "node:zlib";
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const publicDir = join(dirname(fileURLToPath(import.meta.url)), "..", "public");

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const distToSegment = (px, py, x1, y1, x2, y2) => {
  const dx = x2 - x1, dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
};
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], t)));

function renderIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const top = [20, 195, 142], mid = [11, 107, 92], bot = [6, 78, 67];
  const cx = size / 2, cy = size / 2, r = size * 0.27;
  const hex = Array.from({ length: 6 }, (_, i) => {
    const a = (-90 + 60 * i) * Math.PI / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  });
  const pulse = [
    [cx - r * 0.62, cy], [cx - r * 0.28, cy], [cx - r * 0.08, cy - r * 0.42],
    [cx + r * 0.16, cy + r * 0.42], [cx + r * 0.34, cy], [cx + r * 0.62, cy],
  ];
  const radius = size * 0.28, inset = size * 0.03;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // rounded-rect mask with soft edge
      const qx = Math.max(inset + radius - x, x - (size - inset - radius), 0);
      const qy = Math.max(inset + radius - y, y - (size - inset - radius), 0);
      const cornerDist = Math.hypot(qx, qy);
      const inside = x >= inset && x <= size - inset && y >= inset && y <= size - inset && cornerDist <= radius;
      const alpha = inside ? 255 : Math.max(0, Math.round(255 * (1 - (cornerDist - radius))));
      const t = (x + y) / (2 * size);
      let color = t < 0.5 ? mix(top, mid, t * 2) : mix(mid, bot, (t - 0.5) * 2);
      let hexDist = Infinity;
      for (let i = 0; i < 6; i++) {
        const [x1, y1] = hex[i], [x2, y2] = hex[(i + 1) % 6];
        hexDist = Math.min(hexDist, distToSegment(x, y, x1, y1, x2, y2));
      }
      if (hexDist < size * 0.026) color = mix(color, [255, 255, 255], 0.92);
      let pulseDist = Infinity;
      for (let i = 0; i < pulse.length - 1; i++) {
        pulseDist = Math.min(pulseDist, distToSegment(x, y, ...pulse[i], ...pulse[i + 1]));
      }
      if (pulseDist < size * 0.028) color = [163, 230, 53];
      const o = (y * size + x) * 4;
      rgba[o] = color[0]; rgba[o + 1] = color[1]; rgba[o + 2] = color[2]; rgba[o + 3] = alpha;
    }
  }
  return encodePng(size, rgba);
}

mkdirSync(publicDir, { recursive: true });
for (const [size, name] of [[192, "icon-192.png"], [512, "icon-512.png"], [180, "apple-touch-icon.png"]]) {
  writeFileSync(join(publicDir, name), renderIcon(size));
  console.log(`generated public/${name} (${size}x${size})`);
}
