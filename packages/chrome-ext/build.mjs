import * as esbuild from 'esbuild';
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

const coreSrc = (p) => fileURLToPath(new URL(`../core/src/${p}`, import.meta.url));
const coreFromSource = {
  name: 'core-from-source',
  setup(build) {
    const map = {
      '@mdview/core': coreSrc('index.ts'),
      '@mdview/core/client': coreSrc('client.ts'),
      '@mdview/core/styles.css': coreSrc('styles.css'),
    };
    build.onResolve({ filter: /^@mdview\/core/ }, (args) => (map[args.path] ? { path: map[args.path] } : undefined));
  },
};

rmSync('dist', { recursive: true, force: true });
cpSync('static', 'dist', { recursive: true });

const common = {
  bundle: true,
  minify: production,
  sourcemap: production ? false : 'inline',
  target: ['chrome114'],
  logLevel: 'info',
  plugins: [coreFromSource],
};

const contexts = await Promise.all([
  // Classic scripts: content script, service worker, popup.
  esbuild.context({ ...common, entryPoints: { content: 'src/content.ts', background: 'src/background.ts', popup: 'src/popup.ts' }, outdir: 'dist', format: 'iife' }),
  // The viewer: ESM, code-split so Shiki/KaTeX/Mermaid load only when needed.
  esbuild.context({
    ...common,
    entryPoints: { main: 'src/viewer/main.ts', page: 'src/viewer/page.ts' },
    outdir: 'dist/viewer',
    format: 'esm',
    splitting: true,
    chunkNames: 'chunks/[name]-[hash]',
    assetNames: 'assets/[name]-[hash]',
    loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file' },
  }),
]);

if (watch) await Promise.all(contexts.map((c) => c.watch()));
else {
  await Promise.all(contexts.map((c) => c.rebuild()));
  await Promise.all(contexts.map((c) => c.dispose()));
}
