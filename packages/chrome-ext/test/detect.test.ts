import { describe, expect, it } from 'vitest';
import { hasMarkdownPath, shouldRender } from '../src/detect.js';
import { normalize } from '../src/settings.js';

describe('shouldRender', () => {
  it.each([
    ['file:///C:/notes/README.md', 'text/plain', true],
    ['file:///home/u/a%20b.markdown', 'text/plain', true],
    ['https://raw.githubusercontent.com/o/r/main/docs/guide.md', 'text/plain', true],
    ['https://example.com/README.md?raw=1', 'text/plain', true],
    ['https://example.com/notes', 'text/markdown', true],
    // GitHub blob pages are HTML even though the URL ends in .md
    ['https://github.com/o/r/blob/main/README.md', 'text/html', false],
    ['https://raw.githubusercontent.com/o/r/main/LICENSE', 'text/plain', false],
    ['file:///C:/notes/todo.txt', 'text/plain', false],
    ['https://example.com/a.md', 'application/json', false],
  ])('%s (%s) → %s', (url, type, expected) => {
    expect(shouldRender(url, type)).toBe(expected);
  });

  it('ignores the query string and hash when checking the extension', () => {
    expect(hasMarkdownPath('https://x.dev/a.md#top')).toBe(true);
    expect(hasMarkdownPath('https://x.dev/a.html?f=b.md')).toBe(false);
    expect(hasMarkdownPath('not a url')).toBe(false);
  });
});

describe('settings', () => {
  it('normalizes stored values', () => {
    expect(normalize({})).toEqual({ theme: 'auto', maxWidth: 920, showToc: true });
    expect(normalize({ theme: 'dark', maxWidth: '5000', showToc: false })).toEqual({ theme: 'dark', maxWidth: 2000, showToc: false });
    expect(normalize({ theme: 'neon', maxWidth: 'x', showToc: 'yes' })).toEqual({ theme: 'auto', maxWidth: 920, showToc: true });
  });
});

import { absolutizeCssUrls } from '../src/css-urls.js';

describe('absolutizeCssUrls', () => {
  it('makes relative font URLs absolute and keeps the rest', () => {
    const css = `@font-face{src:url(./assets/K.woff2) format("woff2"),url("assets/K.woff")}a{background:url(data:image/png;base64,AA)}b{mask:url(#m)}c{x:url( 'https://x.dev/a.png' )}`;
    const out = absolutizeCssUrls(css, 'chrome-extension://abc/viewer/');
    expect(out).toContain('url(chrome-extension://abc/viewer/assets/K.woff2)');
    expect(out).toContain('url("chrome-extension://abc/viewer/assets/K.woff")');
    expect(out).toContain('url(data:image/png;base64,AA)');
    expect(out).toContain('url(#m)');
    expect(out).toContain("url( 'https://x.dev/a.png' )");
  });
});
