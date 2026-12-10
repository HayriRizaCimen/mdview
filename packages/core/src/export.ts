/**
 * Standalone HTML export. Pure string building (no DOM), so it can also run in
 * a VS Code extension host. Pair with `prepareForExport` from the client module.
 */
export interface ExportOptions {
  title: string;
  /** Sanitized document HTML, e.g. from `prepareForExport(article)`. */
  body: string;
  /** Viewer CSS (core styles). Inlined so the file works offline. */
  css: string;
  /** Force a theme in the exported file; `auto` follows the reader's OS. */
  theme?: 'auto' | 'light' | 'dark';
  /** Document has math: link KaTeX CSS (fonts) from a CDN, after `css` so its
   *  absolute font URLs win over any relative ones bundled into `css`. */
  math?: boolean;
  katexVersion?: string;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function standaloneHtml(o: ExportOptions): string {
  const theme = o.theme && o.theme !== 'auto' ? ` data-theme="${o.theme}"` : '';
  const katex = o.math
    ? `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@${esc(o.katexVersion ?? '0.16')}/dist/katex.min.css">\n`
    : '';
  // "</style" inside the CSS would end the element early.
  const css = o.css.replace(/<\/style/gi, '<\\/style');
  return `<!doctype html>
<html lang="tr"${theme}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="mdview">
<title>${esc(o.title)}</title>
<style>
${css}
body { margin: 0; background: var(--mdv-bg); }
</style>
${katex}</head>
<body>
<article class="markdown-body">
${o.body}
</article>
</body>
</html>
`;
}
