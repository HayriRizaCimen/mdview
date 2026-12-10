// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { standaloneHtml } from '../src/export.js';
import { enhance, prepareForExport } from '../src/client.js';
import { render } from '../src/index.js';

describe('export', () => {
  it('builds a standalone document with inlined CSS', () => {
    const html = standaloneHtml({ title: 'A & <B>', body: '<h1>x</h1>', css: '.a{color:red}', theme: 'dark' });
    expect(html).toMatch(/^<!doctype html>/);
    expect(html).toContain('<title>A &#38; &#60;B&#62;</title>');
    expect(html).toContain('<html lang="tr" data-theme="dark">');
    expect(html).toContain('.a{color:red}');
    expect(html).toContain('<article class="markdown-body">\n<h1>x</h1>');
    expect(html).not.toContain('katex');
  });

  it('links KaTeX CSS only when the document has math, and cannot break out of <style>', () => {
    const html = standaloneHtml({ title: 't', body: '', css: 'x</style><script>alert(1)</script>', math: true, katexVersion: '0.16.11' });
    expect(html).toContain('katex@0.16.11/dist/katex.min.css');
    expect(html).not.toContain('</style><script>');
    expect(html.indexOf('katex.min.css')).toBeGreaterThan(html.indexOf('</style>'));
  });

  it('prepareForExport strips viewer-only UI', async () => {
    const root = document.createElement('article');
    root.innerHTML = (await render('# T\n\n```\ncode\n```\n\nfind <mark class="mdv-find">me</mark>')).html;
    await enhance(root);
    expect(root.querySelector('.mdv-copy')).not.toBeNull();
    const out = prepareForExport(root);
    expect(out).not.toContain('mdv-copy');
    expect(out).not.toContain('mdv-find');
    expect(out).toContain('find me');
    expect(root.querySelector('.mdv-copy')).not.toBeNull(); // original untouched
  });
});
