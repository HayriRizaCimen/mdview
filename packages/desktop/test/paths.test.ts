import { describe, expect, it } from 'vitest';
import { basename, dirname, fromFileUrl, isMarkdownPath, isWindowsPath, toFileUrl } from '../src/paths.js';

describe('paths', () => {
  it.each([
    ['C:\\Users\\Hayri\\Notlar\\özet dosya.md', 'file:///C:/Users/Hayri/Notlar/%C3%B6zet%20dosya.md', true],
    ['\\\\server\\share\\docs\\a.md', 'file://server/share/docs/a.md', true],
    ['/home/u/notes/a b#1.md', 'file:///home/u/notes/a%20b%231.md', false],
  ])('round-trips %s', (path, url, windows) => {
    expect(isWindowsPath(path)).toBe(windows);
    expect(toFileUrl(path)).toBe(url);
    expect(fromFileUrl(url, windows)).toBe(path);
  });

  it('resolves relative URLs against a Windows file URL', () => {
    const base = toFileUrl('C:\\repo\\docs\\guide.md');
    expect(fromFileUrl(new URL('../img/a.png', base).href, true)).toBe('C:\\repo\\img\\a.png');
  });

  it('basename / dirname work with both separators', () => {
    expect(basename('C:\\a\\b.md')).toBe('b.md');
    expect(basename('/a/b.md')).toBe('b.md');
    expect(dirname('C:\\a\\b.md')).toBe('C:\\a');
    expect(dirname('/a/b.md')).toBe('/a');
    expect(dirname('/b.md')).toBe('/');
  });

  it('recognises markdown extensions', () => {
    expect(isMarkdownPath('x/README.MD')).toBe(true);
    expect(isMarkdownPath('a.markdown')).toBe(true);
    expect(isMarkdownPath('a.pdf')).toBe(false);
  });
});
