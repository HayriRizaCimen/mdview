import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { render, extractFrontmatter, slugify } from '../src/index.js';

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8');

describe('render: kitchen sink', () => {
  it('matches the HTML snapshot', async () => {
    const r = await render(fixture('kitchen-sink.md'), { baseUri: 'file:///C:/notes/report.md' });
    await expect(r.html).toMatchFileSnapshot('./__snapshots__/kitchen-sink.html');
    expect(r.toc).toMatchSnapshot();
    expect(r.frontmatter).toEqual({ title: 'Agent Raporu', tags: ['mdview', 'test'], date: '2026-12-10' });
    expect(r.hasMermaid).toBe(true);
    expect(r.hasMath).toBe(true);
  });
});

describe('render: GFM', () => {
  it('renders tables with alignment inside a scroll wrapper', async () => {
    const { html } = await render('| a | b |\n|:--|--:|\n| 1 | 2 |');
    expect(html).toContain('<div class="table-wrapper"><table>');
    expect(html).toContain('<th style="text-align:left">a</th>');
    expect(html).toContain('<td style="text-align:right">2</td>');
  });

  it('renders task lists as disabled checkboxes', async () => {
    const { html } = await render('- [x] done\n- [ ] todo');
    expect(html).toContain('class="contains-task-list"');
    expect(html).toMatch(/<input[^>]*checked=""[^>]*disabled=""[^>]*type="checkbox"> done/);
    expect(html).toMatch(/<input class="task-list-item-checkbox" disabled="" type="checkbox"> todo/);
  });

  it.each(['NOTE', 'TIP', 'IMPORTANT', 'WARNING', 'CAUTION'])('renders > [!%s] alerts', async (kind) => {
    const { html } = await render(`> [!${kind}]\n> body`);
    expect(html).toContain(`markdown-alert markdown-alert-${kind.toLowerCase()}`);
    expect(html).toContain('<p>body</p>');
  });

  it('renders footnotes', async () => {
    const { html } = await render('Text[^1].\n\n[^1]: Note.');
    expect(html).toContain('class="footnote-ref"');
    expect(html).toContain('class="footnotes"');
  });

  it('autolinks bare URLs', async () => {
    const { html } = await render('see https://example.com/x');
    expect(html).toContain('<a href="https://example.com/x">https://example.com/x</a>');
  });
});

describe('render: headings & TOC', () => {
  it('produces GitHub-style unique slugs, keeping Turkish letters', async () => {
    const { toc, html } = await render('# Başlık\n## Özet & Sonuç\n## Özet & Sonuç\n### `code` head');
    expect(toc).toEqual([
      { level: 1, title: 'Başlık', slug: 'başlık' },
      { level: 2, title: 'Özet & Sonuç', slug: 'özet--sonuç' },
      { level: 2, title: 'Özet & Sonuç', slug: 'özet--sonuç-1' },
      { level: 3, title: 'code head', slug: 'code-head' },
    ]);
    expect(html).toContain('id="özet--sonuç-1"');
  });

  it('resets the TOC between renders', async () => {
    await render('# One');
    const { toc } = await render('# Two');
    expect(toc.map((t) => t.title)).toEqual(['Two']);
  });

  it('slugify matches GitHub rules', () => {
    expect(slugify('Hello, World!')).toBe('hello-world');
    expect(slugify('  Faz 1: `core` (1–2 gün) ')).toBe('faz-1-core-12-gün');
  });
});

describe('render: code', () => {
  it('highlights known languages with dual-theme Shiki output', async () => {
    const { html } = await render('```ts\nconst x: number = 1;\n```');
    expect(html).toContain('class="shiki shiki-themes github-light github-dark"');
    expect(html).toContain('--shiki-dark:');
  });

  it('accepts language aliases (py, cs, sh, yml)', async () => {
    for (const lang of ['py', 'cs', 'sh', 'yml', 'js']) {
      const { html } = await render(`\`\`\`${lang}\nx\n\`\`\``);
      expect(html, lang).toContain('class="shiki');
    }
  });

  it('falls back to escaped plain code for unknown languages', async () => {
    const { html } = await render('```nope\n<b>x</b>\n```');
    expect(html).toBe('<pre><code class="language-nope">&lt;b&gt;x&lt;/b&gt;\n</code></pre>\n');
  });

  it('skips Shiki when highlight: false', async () => {
    const { html } = await render('```ts\nlet a = 1\n```', { highlight: false });
    expect(html).toBe('<pre><code class="language-ts">let a = 1\n</code></pre>\n');
  });

  it('emits mermaid blocks for client-side rendering', async () => {
    const r = await render('```mermaid\ngraph TD; A-->B\n```');
    expect(r.hasMermaid).toBe(true);
    expect(r.html).toBe('<pre class="mermaid">graph TD; A--&gt;B\n</pre>\n');
  });
});

describe('render: math', () => {
  it('renders inline and block KaTeX', async () => {
    const r = await render('Inline $a^2$.\n\n$$\nx = 1\n$$');
    expect(r.hasMath).toBe(true);
    expect(r.html).toContain('class="katex"');
    expect(r.html).toContain('class="katex-display"');
    expect(r.html).toContain('<annotation encoding="application/x-tex">a^2</annotation>');
  });

  it('does not treat prices as math', async () => {
    const r = await render('It costs $5 and $10.');
    expect(r.hasMath).toBe(false);
    expect(r.html).toBe('<p>It costs $5 and $10.</p>\n');
  });

  it('can be disabled', async () => {
    const r = await render('$a^2$', { math: false });
    expect(r.html).toBe('<p>$a^2$</p>\n');
  });
});

describe('render: security', () => {
  const cases: Array<[string, string]> = [
    ['<script>alert(1)</script>', '<script'],
    ['<img src="x" onerror="alert(1)">', 'onerror'],
    ['[x](javascript:alert(1))', 'href="javascript'],
    ['<a href="javascript:alert(1)">x</a>', 'javascript:'],
    ['<iframe src="https://evil.example"></iframe>', '<iframe'],
    ['<svg><script>alert(1)</script></svg>', '<script'],
    ['<math><mi xlink:href="javascript:alert(1)">x</mi></math>', 'javascript:'],
    ['<style>body{display:none}</style>', '<style'],
    ['<form action="https://evil.example"><input name=q></form>', '<form'],
    ['<div onclick="alert(1)">x</div>', 'onclick'],
  ];

  it.each(cases)('strips %s', async (input, forbidden) => {
    const { html } = await render(input);
    expect(html.toLowerCase()).not.toContain(forbidden);
  });

  it('keeps harmless inline HTML', async () => {
    const { html } = await render('<details><summary>More</summary>\n\nHidden **text**\n\n</details>\n\n<kbd>Ctrl</kbd>');
    expect(html).toContain('<details><summary>More</summary>');
    expect(html).toContain('<strong>text</strong>');
    expect(html).toContain('<kbd>Ctrl</kbd>');
  });
});

describe('render: URLs', () => {
  it('resolves relative links and images against baseUri', async () => {
    const { html } = await render('![a](img/a.png) [b](../b.md#x) <img src="./c.png">', {
      baseUri: 'file:///home/u/notes/doc.md',
    });
    expect(html).toContain('src="file:///home/u/notes/img/a.png"');
    expect(html).toContain('href="file:///home/u/b.md#x"');
    expect(html).toContain('src="file:///home/u/notes/c.png"');
  });

  it('leaves absolute URLs, anchors and data URIs alone', async () => {
    const { html } = await render('[a](https://x.dev) [b](#sec) ![c](data:image/png;base64,AAAA)', {
      baseUri: 'file:///home/u/doc.md',
    });
    expect(html).toContain('href="https://x.dev"');
    expect(html).toContain('href="#sec"');
    expect(html).toContain('src="data:image/png;base64,AAAA"');
  });

  it('uses resolveUrl (e.g. webview.asWebviewUri) when given', async () => {
    const calls: string[] = [];
    const { html } = await render('![a](./a.png) [b](b.md)', {
      resolveUrl: (url, kind) => {
        calls.push(`${kind}:${url}`);
        return kind === 'image' ? `vscode-resource://ws/${url.replace(/^\.\//, '')}` : undefined;
      },
    });
    expect(calls).toEqual(['image:./a.png', 'link:b.md']);
    expect(html).toContain('src="vscode-resource://ws/a.png"');
    expect(html).toContain('href="b.md"');
  });

  it('falls back to baseUri when resolveUrl returns undefined', async () => {
    const { html } = await render('![a](img/a.png) [b](b.md#x)', {
      baseUri: 'file:///C:/notes/doc.md',
      resolveUrl: (url, kind) => (kind === 'image' ? `asset://${url}` : undefined),
    });
    expect(html).toContain('src="asset://img/a.png"');
    expect(html).toContain('href="file:///C:/notes/b.md#x"');
  });
});

describe('frontmatter', () => {
  it('is stripped from the output', async () => {
    const r = await render('---\ntitle: X\n---\n# Body');
    expect(r.frontmatter).toEqual({ title: 'X' });
    expect(r.html).not.toContain('title: X');
  });

  it('handles CRLF line endings (Windows files)', () => {
    const r = extractFrontmatter('---\r\na: 1\r\n---\r\nbody');
    expect(r.frontmatter).toEqual({ a: 1 });
    expect(r.body).toBe('body');
  });

  it('returns null for invalid YAML but still hides it', () => {
    const r = extractFrontmatter('---\na: [1\n---\nbody');
    expect(r.frontmatter).toBeNull();
    expect(r.body).toBe('body');
  });

  it('does not treat a later horizontal rule as frontmatter', () => {
    const src = 'text\n---\nmore';
    expect(extractFrontmatter(src)).toEqual({ body: src, frontmatter: null });
  });
});
