// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { buildFrontmatterTable, buildToc, enhance, setTheme, currentTheme } from '../src/client.js';
import { render } from '../src/index.js';

describe('client: buildToc', () => {
  it('nests headings by level', () => {
    const nav = buildToc([
      { level: 1, title: 'Title', slug: 'title' },
      { level: 2, title: 'A', slug: 'a' },
      { level: 3, title: 'A.1', slug: 'a1' },
      { level: 2, title: 'B', slug: 'b' },
    ]);
    expect(nav.outerHTML).toBe(
      '<nav class="mdv-toc"><ul><li><a href="#title" data-level="1">Title</a><ul>' +
        '<li><a href="#a" data-level="2">A</a><ul><li><a href="#a1" data-level="3">A.1</a></li></ul></li>' +
        '<li><a href="#b" data-level="2">B</a></li></ul></li></ul></nav>',
    );
  });

  it('encodes non-ASCII slugs in hrefs', () => {
    const nav = buildToc([{ level: 2, title: 'Güvenlik', slug: 'güvenlik' }]);
    expect(nav.querySelector('a')!.getAttribute('href')).toBe('#g%C3%BCvenlik');
  });
});

describe('client: enhance', () => {
  it('wraps code blocks with a copy button (idempotent)', async () => {
    const root = document.createElement('article');
    root.innerHTML = (await render('```ts\nlet a = 1\n```\n\n```\nplain\n```')).html;
    await enhance(root);
    await enhance(root);
    expect(root.querySelectorAll('.mdv-code')).toHaveLength(2);
    expect(root.querySelectorAll('button.mdv-copy')).toHaveLength(2);
  });

  it('copies the code text', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const root = document.createElement('article');
    root.innerHTML = (await render('```\nhello\n```')).html;
    await enhance(root, { labels: { copy: 'Kopyala', copied: 'Kopyalandı' } });
    const btn = root.querySelector<HTMLButtonElement>('.mdv-copy')!;
    expect(btn.textContent).toBe('Kopyala');
    btn.click();
    await vi.waitFor(() => expect(btn.textContent).toBe('Kopyalandı'));
    expect(writeText).toHaveBeenCalledWith('hello\n');
  });

  it('loads mermaid only when the document has diagrams', async () => {
    const run = vi.fn().mockResolvedValue(undefined);
    const initialize = vi.fn();
    const loadMermaid = vi.fn().mockResolvedValue({ default: { initialize, run } });

    const plain = document.createElement('article');
    plain.innerHTML = '<p>no diagrams</p>';
    await enhance(plain, { loadMermaid });
    expect(loadMermaid).not.toHaveBeenCalled();

    const withDiagram = document.createElement('article');
    withDiagram.innerHTML = (await render('```mermaid\ngraph TD; A-->B\n```')).html;
    await enhance(withDiagram, { loadMermaid });
    expect(loadMermaid).toHaveBeenCalledOnce();
    expect(initialize).toHaveBeenCalledWith(expect.objectContaining({ securityLevel: 'strict' }));
    expect(run.mock.calls[0]![0].nodes).toHaveLength(1);
    expect(withDiagram.querySelector('.mdv-copy')).toBeNull();
  });
});

describe('client: theme', () => {
  it('setTheme overrides, auto follows OS', () => {
    window.matchMedia ??= (() => ({ matches: false })) as never;
    setTheme('dark');
    expect(currentTheme()).toBe('dark');
    setTheme('auto');
    expect(document.documentElement.dataset.theme).toBeUndefined();
    expect(currentTheme()).toBe('light');
  });
});

describe('client: buildFrontmatterTable', () => {
  it('renders keys and formatted values as text', () => {
    const el = buildFrontmatterTable({ title: '<b>x</b>', tags: ['a', 'b'], meta: { n: 1 }, date: new Date('2026-12-10T00:00:00Z') });
    expect(el.querySelectorAll('tr')).toHaveLength(4);
    expect(el.querySelector('td')!.textContent).toBe('<b>x</b>');
    expect(el.querySelector('b')).toBeNull();
    expect([...el.querySelectorAll('td')].map((td) => td.textContent)).toEqual(['<b>x</b>', 'a, b', '{"n":1}', '2026-12-10']);
  });
});
