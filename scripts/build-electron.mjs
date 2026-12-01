import esbuild from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const sharedOptions = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  external: ['electron'],
  sourcemap: true,
  tsconfig: path.join(rootDir, 'tsconfig.electron.json'),
};

await Promise.all([
  esbuild.build({
    ...sharedOptions,
    entryPoints: [path.join(rootDir, 'electron/main.ts')],
    outfile: path.join(rootDir, 'dist-electron/main.cjs'),
  }),
  esbuild.build({
    ...sharedOptions,
    entryPoints: [path.join(rootDir, 'electron/preload.ts')],
    outfile: path.join(rootDir, 'dist-electron/preload.cjs'),
  }),
]);

console.log('[build-electron] Built main.cjs and preload.cjs');
