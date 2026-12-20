import * as esbuild from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const root = path.resolve(__dirname, '..');
const distDir = path.join(root, 'dist');

function copyFileEnsure(src, dest) {
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
}

async function build() {
  fs.mkdirSync(distDir, { recursive: true });

  const common = {
    bundle: true,
    minify: true,
    sourcemap: false,
    logLevel: 'info',
  };

  await Promise.all([
    esbuild.build({
      ...common,
      entryPoints: [path.join(root, 'src/main/index.ts')],
      outfile: path.join(distDir, 'main/index.js'),
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      // Keep electron-updater external so it is lazy-loaded ONLY during update checks,
      // cutting main-process startup bundle size by >10x.
      external: ['electron', 'electron-updater'],
    }),
    esbuild.build({
      ...common,
      entryPoints: [
        path.join(root, 'src/preload/orb-preload.ts'),
        path.join(root, 'src/preload/dot-preload.ts'),
        path.join(root, 'src/preload/settings-preload.ts'),
      ],
      outdir: path.join(distDir, 'preload'),
      platform: 'node',
      format: 'cjs',
      target: 'node20',
      external: ['electron'],
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(root, 'src/renderer/orb/orb.ts')],
      outfile: path.join(distDir, 'renderer/orb/orb.js'),
      platform: 'browser',
      format: 'iife',
      target: 'chrome130',
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(root, 'src/renderer/hud/hud.ts')],
      outfile: path.join(distDir, 'renderer/hud/hud.js'),
      platform: 'browser',
      format: 'iife',
      target: 'chrome130',
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(root, 'src/renderer/settings/settings.ts')],
      outfile: path.join(distDir, 'renderer/settings/settings.js'),
      platform: 'browser',
      format: 'iife',
      target: 'chrome130',
    }),
  ]);

  const staticCopies = [
    ['src/renderer/orb/index.html', 'dist/renderer/orb/index.html'],
    ['src/renderer/orb/styles.css', 'dist/renderer/orb/styles.css'],
    ['src/renderer/hud/index.html', 'dist/renderer/hud/index.html'],
    ['src/renderer/hud/styles.css', 'dist/renderer/hud/styles.css'],
    ['src/renderer/settings/index.html', 'dist/renderer/settings/index.html'],
    ['src/renderer/settings/styles.css', 'dist/renderer/settings/styles.css'],
  ];

  for (const [from, to] of staticCopies) {
    copyFileEnsure(path.join(root, from), path.join(root, to));
  }

  console.log('Build completed successfully.');
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
