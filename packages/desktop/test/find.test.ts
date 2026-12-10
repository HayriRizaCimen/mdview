import { describe, expect, it } from 'vitest';
import { Finder } from '../src/find.js';

function setup(html: string) {
  const root = document.createElement('article');
  root.innerHTML = html;
  return { root, finder: new Finder(root) };
}

describe('Finder', () => {
  it('highlights all matches case-insensitively, including Turkish İ/ı', () => {
    const { root, finder } = setup('<p>İstanbul ve istanbul</p><p>Başka <b>İSTANBUL</b></p>');
    expect(finder.search('istanbul')).toBe(3);
    expect(root.querySelectorAll('mark.mdv-find')).toHaveLength(3);
    expect(root.querySelector('mark.current')?.textContent).toBe('İstanbul');
  });

  it('navigates with wrap-around', () => {
    const { root, finder } = setup('<p>a a a</p>');
    finder.search('a');
    finder.next();
    finder.next();
    expect(finder.position).toBe(3);
    finder.next();
    expect(finder.position).toBe(1);
    finder.prev();
    expect(finder.position).toBe(3);
    expect(root.querySelectorAll('mark.current')).toHaveLength(1);
  });

  it('clear() restores the original DOM', () => {
    const html = '<p>hello <em>world</em> hello</p>';
    const { root, finder } = setup(html);
    finder.search('hello');
    finder.clear();
    expect(root.innerHTML).toBe(html);
    expect(root.firstChild!.childNodes).toHaveLength(3);
  });

  it('skips copy buttons and heading anchors', () => {
    const { finder } = setup('<h2><a class="header-anchor">#</a> Kopyala</h2><button class="mdv-copy">Kopyala</button>');
    expect(finder.search('kopyala')).toBe(1);
    expect(finder.search('#')).toBe(0);
  });

  it('returns 0 for an empty query', () => {
    const { finder } = setup('<p>x</p>');
    expect(finder.search('')).toBe(0);
  });
});
