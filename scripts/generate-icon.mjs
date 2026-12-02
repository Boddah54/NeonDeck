import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function blendPixel(rgba, width, x, y, r, g, b, a) {
  if (x < 0 || y < 0 || x >= width || y >= width || a <= 0) return;
  const idx = (y * width + x) * 4;
  const alpha = Math.min(1, a);
  const inv = 1 - alpha;
  rgba[idx] = Math.round(rgba[idx] * inv + r * alpha);
  rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + g * alpha);
  rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + b * alpha);
  rgba[idx + 3] = Math.min(255, Math.round(rgba[idx + 3] + (255 - rgba[idx + 3]) * alpha));
}

function createSynthwavePng(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const outerR = size * 0.46;
  const innerSunR = size * 0.29;
  const scale = size / 64;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      if (dist <= outerR) {
        const t = y / size;
        const bgR = Math.round(14 + t * 18);
        const bgG = Math.round(6 + t * 4);
        const bgB = Math.round(34 + t * 24);
        const edgeAA = Math.min(1, Math.max(0, outerR - dist + 0.6));
        blendPixel(rgba, size, x, y, bgR, bgG, bgB, edgeAA);
      }

      const ringDist = Math.abs(dist - outerR * 0.92);
      const ringHalf = Math.max(1.2, 2.1 * scale);
      if (ringDist < ringHalf) {
        const ringAlpha = Math.max(0, 1 - ringDist / ringHalf);
        const angleMix = (x + y) / (size * 2);
        const rr = Math.round(0 * (1 - angleMix) + 255 * angleMix);
        const gg = Math.round(240 * (1 - angleMix) + 42 * angleMix);
        const bb = Math.round(255 * (1 - angleMix) + 133 * angleMix);
        blendPixel(rgba, size, x, y, rr, gg, bb, ringAlpha * 0.96);
      }

      if (dist <= innerSunR) {
        const normY = (y - (cy - innerSunR)) / (innerSunR * 2);
        const isCutout =
          normY > 0.54 &&
          ((normY > 0.56 && normY < 0.61) ||
            (normY > 0.66 && normY < 0.72) ||
            (normY > 0.78 && normY < 0.85));

        if (!isCutout) {
          const sunR = 255;
          const sunG = Math.round(210 * (1 - normY) + 42 * normY);
          const sunB = Math.round(45 * (1 - normY) + 133 * normY);
          const aa = Math.min(1, Math.max(0, innerSunR - dist + 0.6));
          blendPixel(rgba, size, x, y, sunR, sunG, sunB, aa);
        }
      }

      const barOffsets = [-6, -2, 2, 6];
      const barHeights = [5, 9, 11, 6];
      for (let i = 0; i < barOffsets.length; i++) {
        const bx = cx + barOffsets[i] * scale;
        const bh = barHeights[i] * scale;
        if (Math.abs(x - bx) <= Math.max(0.7, 1.15 * scale) && Math.abs(y - cy) <= bh * 0.5) {
          blendPixel(rgba, size, x, y, 0, 245, 255, 0.94);
        }
      }
    }
  }

  const rawScanlines = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    rawScanlines[rowStart] = 0;
    rgba.copy(rawScanlines, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(rawScanlines, { level: 9 });
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createIcoFromPngs(entries) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // Reserved
  header.writeUInt16LE(1, 2); // Icon type
  header.writeUInt16LE(entries.length, 4);

  const dirSize = entries.length * 16;
  let offset = 6 + dirSize;
  const dirEntries = [];

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(16);
    dir[0] = size >= 256 ? 0 : size;
    dir[1] = size >= 256 ? 0 : size;
    dir[2] = 0;
    dir[3] = 0;
    dir.writeUInt16LE(1, 4); // Color planes
    dir.writeUInt16LE(32, 6); // Bits per pixel
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirEntries.push(dir);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirEntries, ...entries.map((e) => e.png)]);
}

const buildDir = path.resolve('build');
await fs.mkdir(buildDir, { recursive: true });

const sizes = [16, 32, 48, 64, 256];
const entries = sizes.map((size) => ({ size, png: createSynthwavePng(size) }));
const icoBuffer = createIcoFromPngs(entries);
const png256 = entries[entries.length - 1].png;

await fs.writeFile(path.join(buildDir, 'icon.png'), png256);
await fs.writeFile(path.join(buildDir, 'icon.ico'), icoBuffer);

console.log(`Generated build/icon.png (${png256.length} bytes) and build/icon.ico (${icoBuffer.length} bytes).`);
