import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const assetsDir = path.join(root, 'assets');

// CRC32 table for PNG encoding
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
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

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter: None
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function renderOrbRgba(size, variant = 'idle') {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;
  const radius = size * 0.42;

  // Color themes per variant
  const palette = variant === 'active'
    ? {
        base: [8, 34, 42],
        glow1: [16, 226, 184],
        glow2: [56, 189, 248],
        rim: [110, 250, 215],
      }
    : {
        base: [13, 18, 42],
        glow1: [99, 102, 241],
        glow2: [34, 211, 238],
        rim: [167, 139, 250],
      };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - cx) / radius;
      const dy = (y - cy) / radius;
      const dist = Math.hypot(dx, dy);

      // Soft outer halo
      const halo = Math.exp(-Math.pow(Math.max(0, dist - 0.85) * 3.8, 2)) * 0.45 * (1 - smoothstep(1.0, 1.24, dist));

      // Main sphere alpha with smooth anti-aliasing
      const aa = 1.6 / radius;
      const sphereAlpha = 1 - smoothstep(1.0 - aa, 1.0 + aa, dist);

      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (sphereAlpha > 0.001) {
        // Organic dual nebula lobes inside the sphere
        const l1 = Math.exp(-((dx + 0.28) ** 2 + (dy + 0.24) ** 2) * 1.9);
        const l2 = Math.exp(-((dx - 0.32) ** 2 + (dy - 0.28) ** 2) * 2.1);
        const core = Math.exp(-(dx * dx + dy * dy) * 3.2);
        const rim = Math.pow(clamp01(dist), 2.8) * 0.72;
        const spec = Math.exp(-((dx + 0.36) ** 2 + (dy + 0.38) ** 2) * 12.0) * 0.78;

        r = palette.base[0] + palette.glow1[0] * (l1 * 0.85 + core * 0.35) + palette.glow2[0] * (l2 * 0.78) + palette.rim[0] * rim + 255 * spec;
        g = palette.base[1] + palette.glow1[1] * (l1 * 0.85 + core * 0.35) + palette.glow2[1] * (l2 * 0.78) + palette.rim[1] * rim + 255 * spec;
        b = palette.base[2] + palette.glow1[2] * (l1 * 0.85 + core * 0.35) + palette.glow2[2] * (l2 * 0.78) + palette.rim[2] * rim + 255 * spec;

        // Subtle inner darkening near edge for 3D depth
        const vignette = 1 - 0.22 * smoothstep(0.6, 1.0, dist);
        r *= vignette;
        g *= vignette;
        b *= vignette;
        a = sphereAlpha;
      }

      if (halo > 0.001 && a < 1) {
        const hr = (palette.glow1[0] + palette.glow2[0]) * 0.5;
        const hg = (palette.glow1[1] + palette.glow2[1]) * 0.5;
        const hb = (palette.glow1[2] + palette.glow2[2]) * 0.5;
        const outA = a + halo * (1 - a);
        if (outA > 0) {
          r = (r * a + hr * halo * (1 - a)) / outA;
          g = (g * a + hg * halo * (1 - a)) / outA;
          b = (b * a + hb * halo * (1 - a)) / outA;
          a = outA;
        }
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.min(255, Math.max(0, Math.round(r)));
      rgba[idx + 1] = Math.min(255, Math.max(0, Math.round(g)));
      rgba[idx + 2] = Math.min(255, Math.max(0, Math.round(b)));
      rgba[idx + 3] = Math.min(255, Math.max(0, Math.round(a * 255)));
    }
  }
  return rgba;
}

function encodeIco(pngEntries) {
  const count = pngEntries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(count, 4);

  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  for (let i = 0; i < count; i++) {
    const { size, buffer } = pngEntries[i];
    const entryOffset = i * 16;
    dir[entryOffset] = size >= 256 ? 0 : size;
    dir[entryOffset + 1] = size >= 256 ? 0 : size;
    dir[entryOffset + 2] = 0; // palette
    dir[entryOffset + 3] = 0; // reserved
    dir.writeUInt16LE(1, entryOffset + 4); // planes
    dir.writeUInt16LE(32, entryOffset + 6); // bpp
    dir.writeUInt32LE(buffer.length, entryOffset + 8);
    dir.writeUInt32LE(offset, entryOffset + 12);
    offset += buffer.length;
  }

  return Buffer.concat([header, dir, ...pngEntries.map((e) => e.buffer)]);
}

function main() {
  fs.mkdirSync(assetsDir, { recursive: true });

  const iconSizes = [16, 32, 48, 256];
  const icoEntries = iconSizes.map((size) => ({
    size,
    buffer: encodePng(size, size, renderOrbRgba(size, 'idle')),
  }));

  fs.writeFileSync(path.join(assetsDir, 'icon.ico'), encodeIco(icoEntries));
  // macOS & Linux packagers require at least a 512x512 PNG icon
  fs.writeFileSync(path.join(assetsDir, 'icon.png'), encodePng(512, 512, renderOrbRgba(512, 'idle')));
  fs.writeFileSync(path.join(assetsDir, 'tray-icon.png'), encodePng(32, 32, renderOrbRgba(32, 'idle')));
  fs.writeFileSync(path.join(assetsDir, 'tray-icon-active.png'), encodePng(32, 32, renderOrbRgba(32, 'active')));

  console.log('Generated app & tray icons in assets/.');
}

main();
