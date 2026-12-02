import zlib from 'node:zlib';

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function blendPixel(
  rgba: Buffer,
  width: number,
  x: number,
  y: number,
  r: number,
  g: number,
  b: number,
  a: number
): void {
  if (x < 0 || y < 0 || x >= width || y >= width || a <= 0) return;
  const idx = (y * width + x) * 4;
  const alpha = Math.min(1, a);
  const inv = 1 - alpha;
  rgba[idx] = Math.round(rgba[idx] * inv + r * alpha);
  rgba[idx + 1] = Math.round(rgba[idx + 1] * inv + g * alpha);
  rgba[idx + 2] = Math.round(rgba[idx + 2] * inv + b * alpha);
  rgba[idx + 3] = Math.min(255, Math.round(rgba[idx + 3] + (255 - rgba[idx + 3]) * alpha));
}

/**
 * Generates a crisp 64x64 Synthwave neon disc/sunset PNG buffer using pure Node zlib.
 */
export function createAppIconPng(size = 64): Buffer {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const outerR = size * 0.45;
  const innerSunR = size * 0.28;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy);

      // Rounded dark background disc
      if (dist <= outerR) {
        const t = y / size;
        const bgR = Math.round(14 + t * 18);
        const bgG = Math.round(6 + t * 4);
        const bgB = Math.round(34 + t * 24);
        const edgeAA = Math.min(1, Math.max(0, outerR - dist + 0.5));
        blendPixel(rgba, size, x, y, bgR, bgG, bgB, edgeAA);
      }

      // Outer neon cyan/magenta ring
      const ringDist = Math.abs(dist - outerR * 0.92);
      if (ringDist < 2.2) {
        const ringAlpha = Math.max(0, 1 - ringDist / 2.2);
        const angleMix = (x + y) / (size * 2);
        const rr = Math.round(0 * (1 - angleMix) + 255 * angleMix);
        const gg = Math.round(240 * (1 - angleMix) + 42 * angleMix);
        const bb = Math.round(255 * (1 - angleMix) + 133 * angleMix);
        blendPixel(rgba, size, x, y, rr, gg, bb, ringAlpha * 0.95);
      }

      // Inner Synthwave segmented sun
      if (dist <= innerSunR) {
        const normY = (y - (cy - innerSunR)) / (innerSunR * 2);
        // Horizontal outrun cutouts in bottom half
        const isCutout =
          normY > 0.54 &&
          ((normY > 0.56 && normY < 0.61) ||
            (normY > 0.66 && normY < 0.72) ||
            (normY > 0.78 && normY < 0.85));

        if (!isCutout) {
          const sunR = 255;
          const sunG = Math.round(210 * (1 - normY) + 42 * normY);
          const sunB = Math.round(45 * (1 - normY) + 133 * normY);
          const aa = Math.min(1, Math.max(0, innerSunR - dist + 0.5));
          blendPixel(rgba, size, x, y, sunR, sunG, sunB, aa);
        }
      }

      // Center play/waveform accent bars
      const barOffsets = [-6, -2, 2, 6];
      const barHeights = [5, 9, 11, 6];
      for (let i = 0; i < barOffsets.length; i++) {
        const bx = cx + barOffsets[i];
        const bh = barHeights[i] * (size / 64);
        if (Math.abs(x - bx) <= 1.2 && Math.abs(y - cy) <= bh * 0.5) {
          blendPixel(rgba, size, x, y, 0, 245, 255, 0.92);
        }
      }
    }
  }

  // Filter 0 per scanline
  const rawScanlines = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (1 + size * 4);
    rawScanlines[rowStart] = 0;
    rgba.copy(rawScanlines, rowStart + 1, y * size * 4, (y + 1) * size * 4);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const compressed = zlib.deflateSync(rawScanlines);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}
