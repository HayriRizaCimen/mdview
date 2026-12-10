// Bundles the extension host (CJS, Node) and the webview (ESM, browser, code-split).
import * as esbuild from 'esbuild';
import { rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Use @mdview/core sources directly (no core build step needed).
const coreSrc = (p) => fileURLToPath(new URL(`../core/src/${p}`, import.meta.url));
const coreFromSource = {
  name: 'core-from-source',
  setup(build) {
    const map = {
      '@mdview/core': coreSrc('index.ts'),
      '@mdview/core/client': coreSrc('client.ts'),
      '@mdview/core/styles.css': coreSrc('styles.css'),
      '@mdview/core/export': coreSrc('export.ts'),
    };
    build.onResolve({ filter: /^@mdview\/core/ }, (args) => (map[args.path] ? { path: map[args.path] } : undefined));
  },
};

const production = process.argv.includes('--production');
const watch = process.argv.includes('--watch');

// Start clean so a production package never ships stale chunks or source maps.
rmSync('dist', { recursive: true, force: true });

const common = { bundle: true, minify: production, sourcemap: !production, logLevel: 'info' };

const host = await esbuild.context({
  ...common,
  entryPoints: ['src/extension.ts'],
  outfile: 'dist/extension.js',
  platform: 'node',
  format: 'cjs',
  target: 'node18',
  external: ['vscode'],
  plugins: [coreFromSource],
});

const webview = await esbuild.context({
  ...common,
  entryPoints: ['src/webview/main.ts'],
  outdir: 'dist/webview',
  platform: 'browser',
  format: 'esm',
  splitting: true, // Shiki languages, KaTeX plugin and Mermaid load only when a document needs them
  target: ['chrome114'],
  loader: { '.woff2': 'file', '.woff': 'file', '.ttf': 'file' },
  chunkNames: 'chunks/[name]-[hash]',
  plugins: [coreFromSource],
  assetNames: 'assets/[name]-[hash]',
});

if (watch) {
  await Promise.all([host.watch(), webview.watch()]);
} else {
  await Promise.all([host.rebuild(), webview.rebuild()]);
  await Promise.all([host.dispose(), webview.dispose()]);
}
