import type { HighlighterCore } from '@shikijs/core';

/**
 * Shiki, lazy-loaded with a small language set. Uses the JavaScript regex
 * engine (no WASM), so it also runs under Chrome MV3's extension CSP.
 */
const LANGS = [
  () => import('@shikijs/langs/typescript'),
  () => import('@shikijs/langs/tsx'),
  () => import('@shikijs/langs/javascript'),
  () => import('@shikijs/langs/jsx'),
  () => import('@shikijs/langs/python'),
  () => import('@shikijs/langs/sql'),
  () => import('@shikijs/langs/json'),
  () => import('@shikijs/langs/jsonc'),
  () => import('@shikijs/langs/bash'),
  () => import('@shikijs/langs/powershell'),
  () => import('@shikijs/langs/csharp'),
  () => import('@shikijs/langs/yaml'),
  () => import('@shikijs/langs/html'),
  () => import('@shikijs/langs/css'),
  () => import('@shikijs/langs/diff'),
  () => import('@shikijs/langs/markdown'),
];

export const THEMES = { light: 'github-light', dark: 'github-dark' } as const;

let highlighterPromise: Promise<HighlighterCore> | undefined;

export function loadHighlighter(): Promise<HighlighterCore> {
  highlighterPromise ??= (async () => {
    const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
      import('@shikijs/core'),
      import('@shikijs/engine-javascript'),
    ]);
    return createHighlighterCore({
      themes: [import('@shikijs/themes/github-light'), import('@shikijs/themes/github-dark')],
      langs: LANGS.map((l) => l()),
      engine: createJavaScriptRegexEngine(),
    });
  })();
  return highlighterPromise;
}

/** Returns highlighted `<pre class="shiki">…`, or `undefined` for unknown languages. */
export function highlightCode(h: HighlighterCore, code: string, lang: string): string | undefined {
  const id = lang.toLowerCase();
  const loaded = h.getLoadedLanguages();
  if (!loaded.includes(id)) return undefined;
  return h.codeToHtml(code, {
    lang: id,
    themes: THEMES,
    // Emit only CSS variables (--shiki-light / --shiki-dark); styles.css picks one by theme.
    defaultColor: false,
  });
}
