/**
 * Renders a markdown file into preview/index.html (+ bundled client JS) so the
 * shared theme can be checked in a real browser.
 *
 *   pnpm preview [file.md]      → then serve packages/core/preview/ over http
 */
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, cpSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { render } from '../src/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const pkg = resolve(here, '..');
const out = resolve(pkg, 'preview');
const input = resolve(process.argv[2] ?? resolve(pkg, 'test/fixtures/kitchen-sink.md'));

mkdirSync(out, { recursive: true });
const md = readFileSync(input, 'utf8');
const result = await render(md, { baseUri: pathToFileURL(input).href });

await build({
  entryPoints: [resolve(here, 'preview-src/main.ts')],
  outdir: out,
  bundle: true,
  format: 'esm',
  splitting: true, // mermaid becomes a separate chunk, loaded only when needed
  minify: true,
  target: 'es2022',
  logLevel: 'warning',
});

copyFileSync(resolve(pkg, 'src/styles.css'), resolve(out, 'styles.css'));
if (result.hasMath) {
  const require = createRequire(import.meta.url);
  const katexDist = dirname(require.resolve('katex/dist/katex.min.css'));
  cpSync(katexDist, resolve(out, 'katex'), { recursive: true, filter: (p) => !p.endsWith('.js') && !p.endsWith('.mjs') });
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fm = result.frontmatter
  ? `<div class="table-wrapper mdv-frontmatter"><table>${Object.entries(result.frontmatter)
      .map(([k, v]) => `<tr><th>${esc(k)}</th><td>${esc(Array.isArray(v) ? v.join(', ') : String(v))}</td></tr>`)
      .join('')}</table></div>`
  : '';
const title = typeof result.frontmatter?.title === 'string' ? result.frontmatter.title : (result.toc[0]?.title ?? 'mdview');

writeFileSync(
  resolve(out, 'index.html'),
  `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: file:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; font-src 'self'">
<title>${esc(title)}</title>
<link rel="stylesheet" href="styles.css">
${result.hasMath ? '<link rel="stylesheet" href="katex/katex.min.css">' : ''}
<style>
  body { margin: 0; background: var(--mdv-bg); color: var(--mdv-fg); }
  .layout { display: grid; grid-template-columns: 240px 1fr; min-height: 100vh; }
  aside { position: sticky; top: 0; height: 100vh; overflow: auto; padding: 16px 8px; border-right: 1px solid var(--mdv-border); box-sizing: border-box; background: var(--mdv-subtle-bg); }
  aside h2 { font: 600 12px var(--mdv-font); text-transform: uppercase; letter-spacing: .04em; color: var(--mdv-muted); margin: 4px 8px 8px; }
  #theme { position: fixed; top: 12px; right: 16px; font: 12px var(--mdv-font); padding: 4px 10px; color: var(--mdv-fg); background: var(--mdv-bg); border: 1px solid var(--mdv-border); border-radius: 6px; cursor: pointer; }
  @media (max-width: 760px) { .layout { grid-template-columns: 1fr; } aside { display: none; } }
</style>
</head>
<body>
<button id="theme" type="button"></button>
<div class="layout">
  <aside><h2>İçindekiler</h2><div id="toc"></div></aside>
  <main><article id="content" class="markdown-body">${fm}${result.html}</article></main>
</div>
<script>window.__MDV__ = ${JSON.stringify({ ...result, html: '' }).replace(/</g, '\\u003c')};</script>
<script type="module" src="main.js"></script>
</body>
</html>
`,
);
console.log(`preview → ${resolve(out, 'index.html')}`);
