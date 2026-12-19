import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(tag, data) {
  const tagBuf = Buffer.from(tag, "ascii");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([tagBuf, data])), 0);
  return Buffer.concat([lenBuf, tagBuf, data, crcBuf]);
}

function writePng(filePath, width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc(height * (stride + 1));
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const compressed = zlib.deflateSync(raw, { level: 9 });
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", compressed),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, png);
}

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const lerp = (a, b, t) => a + (b - a) * t;

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function segmentDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  const t = lenSq > 0 ? clamp01((wx * vx + wy * vy) / lenSq) : 0;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

const size = 512;
const buf = Buffer.alloc(size * size * 4);

// Brutalist Signal Orange (#FF5412) tile with crisp #111110 frame and glyph
const ACCENT = [0xff, 0x54, 0x12];
const INK = [0x11, 0x11, 0x10];

const outerHalf = 228;
const outerRadius = 36;
const borderWidth = 20;

for (let y = 0; y < size; y++) {
  for (let x = 0; x < size; x++) {
    const px = x + 0.5;
    const py = y + 0.5;

    const outerD = roundedRectSdf(px, py, 256, 256, outerHalf, outerHalf, outerRadius);
    const outerAlpha = clamp01(0.5 - outerD);
    if (outerAlpha <= 0) continue;

    // Inner fill mask (inside the dark #111110 frame)
    const innerD = roundedRectSdf(
      px,
      py,
      256,
      256,
      outerHalf - borderWidth,
      outerHalf - borderWidth,
      Math.max(8, outerRadius - borderWidth)
    );
    const innerMask = clamp01(0.5 - innerD);

    let r = lerp(INK[0], ACCENT[0], innerMask);
    let g = lerp(INK[1], ACCENT[1], innerMask);
    let b = lerp(INK[2], ACCENT[2], innerMask);

    // Crisp geometric download arrow glyph matching Tabler IconDownload proportions
    const glyphD = Math.min(
      segmentDist(px, py, 256, 134, 256, 294) - 20,
      segmentDist(px, py, 174, 224, 256, 306) - 20,
      segmentDist(px, py, 338, 224, 256, 306) - 20,
      segmentDist(px, py, 146, 366, 366, 366) - 18,
      segmentDist(px, py, 146, 332, 146, 366) - 18,
      segmentDist(px, py, 366, 332, 366, 366) - 18
    );
    const glyphAlpha = clamp01(0.5 - glyphD);

    r = lerp(r, INK[0], glyphAlpha);
    g = lerp(g, INK[1], glyphAlpha);
    b = lerp(b, INK[2], glyphAlpha);

    const idx = (y * size + x) * 4;
    buf[idx] = Math.round(r);
    buf[idx + 1] = Math.round(g);
    buf[idx + 2] = Math.round(b);
    buf[idx + 3] = Math.round(outerAlpha * 255);
  }
}

const outPath = path.resolve("assets/app-icon.png");
writePng(outPath, size, size, buf);
console.log("Generated", outPath);
