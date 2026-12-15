import { defineConfig, type Plugin } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { deflateSync } from 'node:zlib';

/**
 * PWA install icons are generated at build time (teal tile + white medical
 * cross, matching public/icons/icon.svg) so the repo carries no binary
 * assets. Emits dist/icons/icon-192.png, icon-512.png, maskable-512.png,
 * which public/manifest.webmanifest references.
 */
function crc32(buffer: Buffer): number {
  let table = crc32.table;
  if (!table) {
    table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    crc32.table = table;
  }
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
crc32.table = undefined as Int32Array | undefined;

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function iconPng(size: number, maskable: boolean): Buffer {
  const teal: [number, number, number, number] = [15, 118, 110, 255];
  const white: [number, number, number, number] = [255, 255, 255, 255];
  const clear: [number, number, number, number] = [0, 0, 0, 0];
  const radius = maskable ? 0 : size * 0.1875;
  // Cross geometry mirrors icon.svg (viewBox 512), shrunk into the
  // maskable safe zone when needed.
  const scale = maskable ? 0.72 : 1;
  const offset = (size - size * scale) / 2;
  const u = (value: number) => offset + (value / 512) * size * scale;
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const cx = Math.min(x, size - 1 - x);
      const cy = Math.min(y, size - 1 - y);
      const inRoundedCorner =
        cx < radius && cy < radius &&
        (radius - cx) ** 2 + (radius - cy) ** 2 > radius ** 2;
      const inCross =
        (x >= u(216) && x < u(296) && y >= u(116) && y < u(396)) ||
        (y >= u(216) && y < u(296) && x >= u(116) && x < u(396));
      const pixel = inRoundedCorner ? clear : inCross ? white : teal;
      raw.set(pixel, rowStart + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function pwaIconsPlugin(): Plugin {
  return {
    name: 'dispensary-pwa-icons',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'icons/icon-192.png',
        source: iconPng(192, false),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'icons/icon-512.png',
        source: iconPng(512, false),
      });
      this.emitFile({
        type: 'asset',
        fileName: 'icons/maskable-512.png',
        source: iconPng(512, true),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), pwaIconsPlugin()],
  test: {
    environment: 'node',
    globals: true,
    include: ['src/tests/**/*.test.ts'],
  },
});
